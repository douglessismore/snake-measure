// The string reveal, drawn in the result screen's photo box, the way keepers
// measure by hand: a green string is laid along her spine, nose to tail; the photo
// dims; the string lifts off and pulls straight beside a ruler. She stays as she
// is in the photo, with a faint trace of the curve the string came from.
// The ruler is drawn at the photo's own scale, so the string is the same length on
// screen laid along her and pulled straight.
import { IN_MM } from './ui.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const phase = (t, [a, b]) => clamp01((t - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// seconds
const T = { lay: [0.2, 1.3], dim: [1.3, 1.8], pull: [1.8, 3.8], ruler: [3.4, 4.0], count: [3.9, 5.1], end: 5.2 };
const PAD = 10, GAP = 22, RULER_ROOM = 52;       // px: box padding, photo-to-string gap, string + ruler + labels
const STEP_MM = 1;                               // string resolution
const LICHEN = '#B8E86A';

let photoCache = { url: null, img: null };       // decoding a 12 MP photo again on every screen redraw is slow
async function loadPhoto(url) {
  if (photoCache.url !== url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    photoCache = { url, img };
  }
  return photoCache.img;
}

// canvas: the element to draw in (sized by CSS). spine: photo pixels, nose first;
// cumMM: mm along the body at each spine point; lengthMM: the length to land on
// (the result's headline number). animate: play now, or show the finished frame.
// Returns { replay, destroy }.
export async function mountReveal(canvas, { photoUrl, spine, cumMM, lengthMM, animate }) {
  const photo = await loadPhoto(photoUrl);
  const g = canvas.getContext('2d');

  // Resample the string every STEP_MM along her body. Each segment stands for an
  // equal share of the headline length (the photo shown can differ from the
  // median by a hair).
  const Lp = cumMM[cumMM.length - 1];
  const n = Math.max(2, Math.round(lengthMM / STEP_MM) + 1);
  const pts = new Float64Array(n * 2);
  for (let c = 0, i = 0; c < n; c++) {
    const s = (c / (n - 1)) * Lp;
    while (i < cumMM.length - 2 && cumMM[i + 1] < s) i++;
    const f = clamp01((s - cumMM[i]) / Math.max(1e-9, cumMM[i + 1] - cumMM[i]));
    pts[2 * c] = spine[i][0] + f * (spine[i + 1][0] - spine[i][0]);
    pts[2 * c + 1] = spine[i][1] + f * (spine[i + 1][1] - spine[i][1]);
  }
  let pxLen = 0;
  for (let c = 1; c < n; c++) pxLen += Math.hypot(pts[2 * c] - pts[2 * c - 2], pts[2 * c + 1] - pts[2 * c - 1]);
  // each segment's direction, unwrapped so neighbours never differ by a full turn
  const theta = new Float64Array(n - 1);
  for (let c = 0; c < n - 1; c++) {
    let a = Math.atan2(pts[2 * c + 3] - pts[2 * c + 1], pts[2 * c + 2] - pts[2 * c]);
    if (c) { while (a - theta[c - 1] > Math.PI) a -= 2 * Math.PI; while (a - theta[c - 1] < -Math.PI) a += 2 * Math.PI; }
    theta[c] = a;
  }
  // straight down, nose at the top: the turn nearest her overall direction
  const mean = theta.reduce((s, a) => s + a, 0) / theta.length;
  const target = Math.PI / 2 + 2 * Math.PI * Math.round((mean - Math.PI / 2) / (2 * Math.PI));

  let L = null;                                  // layout for the box's current size
  const doLayout = () => {
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const iw = photo.naturalWidth, ih = photo.naturalHeight;
    // the photo on the left, sized so the straight string fits the box's height
    const P = Math.min((W - 2 * PAD - GAP - RULER_ROOM) / iw, (H - 2 * PAD) / ih, ((H - 2 * PAD) * 0.96) / pxLen);
    const pw = iw * P, ph = ih * P;
    const ox = (W - (pw + GAP + RULER_ROOM)) / 2, oy = (H - ph) / 2;
    const F = (pxLen * P) / lengthMM;            // screen px per mm: as on the photo, on average
    const end = { x: ox + pw + GAP, y: H / 2 };
    const p = new Float64Array(n * 2), seg0 = new Float64Array(n - 1);
    for (let c = 0; c < n; c++) { p[2 * c] = ox + pts[2 * c] * P; p[2 * c + 1] = oy + pts[2 * c + 1] * P; }
    for (let c = 0; c < n - 1; c++) seg0[c] = Math.hypot(p[2 * c + 2] - p[2 * c], p[2 * c + 3] - p[2 * c + 1]);
    L = { dpr, W, H, P, ox, oy, pw, ph, F, end, p, seg0, top: end.y - (lengthMM * F) / 2, fix: null };
    L.fix = walk(0, true);
  };

  // String points at progress e: walk from the nose, each segment turned part way
  // to straight and resized part way to its final length, then centred. At e = 0
  // the walk is nudged exactly onto her (fix), and the nudge fades out as e → 1.
  const walk = (e, first = false) => {
    const { F, end, p, seg0 } = L, out = new Float64Array(n * 2), segMM = lengthMM / (n - 1);
    let x = 0, y = 0, mx = 0, my = 0, px = 0, py = 0;
    for (let c = 0; c < n; c++) {
      out[2 * c] = x; out[2 * c + 1] = y; mx += x; my += y; px += p[2 * c]; py += p[2 * c + 1];
      if (c < n - 1) {
        const s = (1 - e) * seg0[c] + e * segMM * F, a = theta[c] + e * (target - theta[c]);
        x += Math.cos(a) * s; y += Math.sin(a) * s;
      }
    }
    mx /= n; my /= n; px /= n; py /= n;
    const cx = px + e * (end.x - px), cy = py + e * (end.y - py);
    for (let c = 0; c < n; c++) { out[2 * c] += cx - mx; out[2 * c + 1] += cy - my; }
    if (first) { for (let i = 0; i < 2 * n; i++) out[i] = p[i] - out[i]; return out; }
    for (let i = 0; i < 2 * n; i++) out[i] += (1 - e) * L.fix[i];
    return out;
  };

  const stroke = (pts2, upto, width, color) => {
    g.beginPath(); g.moveTo(pts2[0], pts2[1]);
    for (let c = 1; c < upto; c++) g.lineTo(pts2[2 * c], pts2[2 * c + 1]);
    g.lineWidth = width; g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
  };
  const dot = (x, y) => { g.beginPath(); g.arc(x, y, 4, 0, 2 * Math.PI); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#0E1511'; g.stroke(); };

  // ruler on the string's right, inch labels beyond it
  const drawRuler = (alpha, q) => {
    const { F, end, top } = L, x = end.x + 9;
    const inches = Math.ceil(lengthMM / IN_MM - 1e-6), perInch = IN_MM * F;
    const every = perInch < 12 ? 5 : perInch < 20 ? 2 : 1;
    g.globalAlpha = alpha;
    g.strokeStyle = 'rgba(238,240,230,0.8)'; g.fillStyle = 'rgba(238,240,230,0.8)';
    g.lineWidth = 1; g.font = '500 10px "Inter Tight", system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + inches * perInch); g.stroke();
    for (let k = 0; k <= inches * 4; k++) {
      if (perInch < 12 && k % 4) continue;       // too tight for quarter ticks
      const y = top + (k / 4) * perInch, len = k % 4 === 0 ? 9 : k % 2 === 0 ? 6 : 3;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      if (k % 4 === 0 && (k / 4) % every === 0) g.fillText(String(k / 4), x + 12, y);
    }
    g.globalAlpha = 1;
    if (q > 0) {                                  // count marker sliding nose to tail
      const y = top + q * lengthMM * F;
      g.strokeStyle = LICHEN; g.lineWidth = 2;
      g.beginPath(); g.moveTo(end.x - 8, y); g.lineTo(x + 10, y); g.stroke();
    }
  };

  const frame = (t) => {
    const { dpr, W, H, ox, oy, pw, ph, p } = L;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const e = ease(phase(t, T.pull));
    g.globalAlpha = 1 - 0.45 * ease(phase(t, T.dim));
    g.drawImage(photo, ox, oy, pw, ph);
    g.globalAlpha = 1;
    if (e > 0) stroke(p, n, 2, `rgba(184,232,106,${(0.4 * e).toFixed(3)})`);   // where it came from
    const lay = phase(t, T.lay);
    if (lay > 0) {
      const s = walk(e), upto = Math.max(2, Math.round(ease(lay) * n));
      const lift = Math.sin(Math.PI * e) * 4;    // the string rises off her mid-pull
      g.save(); g.translate(lift * 0.5, lift); stroke(s, upto, 5, 'rgba(0,0,0,0.45)'); g.restore();
      stroke(s, upto, 3, LICHEN);
      dot(s[0], s[1]);
      if (upto === n) dot(s[2 * n - 2], s[2 * n - 1]);
    }
    if (t >= T.ruler[0]) drawRuler(ease(phase(t, T.ruler)), ease(phase(t, T.count)));
  };

  let raf = 0, t0 = null, shown = animate ? 0 : T.end;   // seconds into the animation on screen
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const replay = () => {
    cancelAnimationFrame(raf);
    if (reduce) { shown = T.end; frame(shown); return; }
    t0 = null;
    const loop = (now) => {
      if (t0 == null) t0 = now;
      shown = Math.min((now - t0) / 1000, T.end);
      frame(shown);
      if (shown < T.end) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  };
  const ro = new ResizeObserver(() => { doLayout(); frame(shown); });
  doLayout();
  ro.observe(canvas);
  if (animate) replay(); else frame(T.end);
  return { replay, destroy: () => { cancelAnimationFrame(raf); ro.disconnect(); } };
}
