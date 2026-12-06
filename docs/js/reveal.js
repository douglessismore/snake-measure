// The string reveal: a full-screen moment after measuring, done the way keepers
// measure by hand. A green string is laid along her spine, nose to tail; the photo
// dims; the string lifts off and pulls straight beside a ruler while the length
// counts up. She stays as she is in the photo. Portrait and free of app chrome,
// so it screen-records cleanly.
import { IN_MM } from './ui.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const phase = (t, [a, b]) => clamp01((t - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// seconds
const T = { photo: [0, 0.4], lay: [0.4, 1.5], dim: [1.5, 2.0], pull: [2.0, 4.0], ruler: [3.6, 4.2], count: [4.1, 5.5], end: 5.7 };
const PAD = { top: 92, bottom: 178, side: 20 };
const STEP_MM = 1;                               // string resolution
const LICHEN = '#B8E86A';

// spine: photo pixels, nose first; cumMM: mm along the body at each spine point;
// lengthMM: the length to land on (the result's headline number).
export async function playReveal({ photoUrl, spine, cumMM, lengthMM, title, sub }) {
  const photo = new Image();
  photo.src = photoUrl;
  await photo.decode();

  // Resample the string every STEP_MM along her body, scaled so it ends exactly at
  // the headline length (the photo shown can differ from the median by a hair).
  const Lp = cumMM[cumMM.length - 1], scale = lengthMM / Lp;
  const n = Math.max(2, Math.round(lengthMM / STEP_MM) + 1);
  const pts = new Float64Array(n * 2);
  for (let c = 0, i = 0; c < n; c++) {
    const s = (c / (n - 1)) * Lp;
    while (i < cumMM.length - 2 && cumMM[i + 1] < s) i++;
    const f = clamp01((s - cumMM[i]) / Math.max(1e-9, cumMM[i + 1] - cumMM[i]));
    pts[2 * c] = spine[i][0] + f * (spine[i + 1][0] - spine[i][0]);
    pts[2 * c + 1] = spine[i][1] + f * (spine[i + 1][1] - spine[i][1]);
  }
  const segMM = lengthMM / (n - 1);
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

  const el = document.createElement('div');
  el.className = 'reveal';
  el.innerHTML = `<canvas></canvas>
    <div class="reveal-title"></div>
    <button class="round glass reveal-x" aria-label="Close">×</button>
    <div class="reveal-foot"><div class="reveal-num"><span data-num>0.0</span><span class="unit">inches</span></div>
      <div class="reveal-sub"></div><button class="btn reveal-replay" hidden>Replay</button></div>`;
  el.querySelector('.reveal-title').textContent = title;
  el.querySelector('.reveal-sub').textContent = sub;
  document.body.appendChild(el);
  const canvas = el.querySelector('canvas'), g = canvas.getContext('2d');
  const num = el.querySelector('[data-num]'), replay = el.querySelector('.reveal-replay');

  let L = null;                                  // layout for the current screen size
  const doLayout = () => {
    const dpr = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const R = { x: PAD.side, y: PAD.top, w: W - 2 * PAD.side, h: H - PAD.top - PAD.bottom };
    // The string keeps its on-screen length as it straightens (the ruler is drawn
    // at the photo's own scale), so the photo is sized for the straight string to fit.
    let pxLen = 0;
    for (let c = 1; c < n; c++) pxLen += Math.hypot(pts[2 * c] - pts[2 * c - 2], pts[2 * c + 1] - pts[2 * c - 1]);
    const P = Math.min(R.w / photo.naturalWidth, R.h / photo.naturalHeight, (R.h * 0.97) / pxLen);
    const ox = R.x + (R.w - photo.naturalWidth * P) / 2, oy = R.y + (R.h - photo.naturalHeight * P) / 2;
    const F = (pxLen * P) / lengthMM;             // screen px per mm: same as on the photo, on average
    // straight string just right of the photo when there's room (wide screens),
    // otherwise over the photo's right side (phones)
    const beside = ox + photo.naturalWidth * P + 46;
    const end = { x: beside <= R.x + R.w - 12 ? beside : R.x + R.w * 0.8, y: R.y + R.h / 2 };
    const p = new Float64Array(n * 2);
    for (let c = 0; c < n; c++) { p[2 * c] = ox + pts[2 * c] * P; p[2 * c + 1] = oy + pts[2 * c + 1] * P; }
    // on-screen length of each segment while it lies on her
    const seg0 = new Float64Array(n - 1);
    for (let c = 0; c < n - 1; c++) seg0[c] = Math.hypot(p[2 * c + 2] - p[2 * c], p[2 * c + 3] - p[2 * c + 1]);
    L = { dpr, W, H, P, ox, oy, F, end, p, seg0, top: end.y - (lengthMM * F) / 2, fix: null };
    L.fix = walk(0, true);
  };

  // String points at progress e: walk from the nose, each segment turned part way
  // to straight and resized part way to its final length, then centred. At e = 0
  // the walk is nudged exactly onto her (fix), and the nudge fades out as e → 1.
  const walk = (e, first = false) => {
    const { F, end, p, seg0 } = L, out = new Float64Array(n * 2);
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
  const dot = (x, y) => { g.beginPath(); g.arc(x, y, 5, 0, 2 * Math.PI); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#0E1511'; g.stroke(); };

  const drawRuler = (alpha, q) => {
    const { F, end, top } = L, x = end.x - 22;
    const inches = Math.ceil(lengthMM / IN_MM - 1e-6);
    g.globalAlpha = alpha;
    g.strokeStyle = 'rgba(238,240,230,0.85)'; g.fillStyle = 'rgba(238,240,230,0.8)';
    g.lineWidth = 1.2; g.font = '500 11px "Inter Tight", system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + inches * IN_MM * F); g.stroke();
    const every = IN_MM * F < 22 ? 2 : 1;
    for (let k = 0; k <= inches * 4; k++) {
      const y = top + (k / 4) * IN_MM * F, len = k % 4 === 0 ? 12 : k % 2 === 0 ? 8 : 5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - len, y); g.stroke();
      if (k % 4 === 0 && (k / 4) % every === 0) g.fillText(String(k / 4), x - 16, y);
    }
    g.globalAlpha = 1;
    if (q > 0) {                                  // count marker sliding nose to tail
      const y = top + q * lengthMM * F;
      g.strokeStyle = LICHEN; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x - 14, y); g.lineTo(end.x + 14, y); g.stroke();
    }
  };

  const frame = (t) => {
    const { dpr, W, H, P, ox, oy } = L;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const e = ease(phase(t, T.pull));
    g.globalAlpha = ease(phase(t, T.photo)) * (1 - 0.6 * ease(phase(t, T.dim))) * (1 - 0.5 * ease(phase(t, T.ruler)));
    g.drawImage(photo, ox, oy, photo.naturalWidth * P, photo.naturalHeight * P);
    g.globalAlpha = 1;
    const lay = phase(t, T.lay);
    if (lay > 0) {
      const s = walk(e), upto = Math.max(2, Math.round(ease(lay) * n));
      const lift = Math.sin(Math.PI * e) * 6;    // the string rises off her mid-pull
      g.save(); g.translate(lift * 0.5, lift); stroke(s, upto, 7, 'rgba(0,0,0,0.45)'); g.restore();
      stroke(s, upto, 4, LICHEN);
      dot(s[0], s[1]);
      if (upto === n) dot(s[2 * n - 2], s[2 * n - 1]);
    }
    const q = ease(phase(t, T.count));
    if (t >= T.ruler[0]) drawRuler(ease(phase(t, T.ruler)), q);
    num.textContent = ((q * lengthMM) / IN_MM).toFixed(1);
    el.classList.toggle('counted', t >= T.count[0]);
  };

  let raf = 0, done = false;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = () => {
    replay.hidden = true; done = false;
    cancelAnimationFrame(raf);
    const start = performance.now() - (reduce ? T.end * 1000 : 0);
    const loop = (now) => {
      const t = (now - start) / 1000;
      frame(Math.min(t, T.end));
      if (t < T.end) raf = requestAnimationFrame(loop);
      else { done = true; replay.hidden = false; }
    };
    raf = requestAnimationFrame(loop);
  };
  const onResize = () => { doLayout(); if (done) frame(T.end); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  let closed;
  const finished = new Promise((r) => { closed = r; });
  const close = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey);
    el.remove(); closed();
  };
  el.querySelector('.reveal-x').addEventListener('click', close);
  replay.addEventListener('click', run);
  window.addEventListener('resize', onResize);
  document.addEventListener('keydown', onKey);
  doLayout();
  run();
  return finished;
}
