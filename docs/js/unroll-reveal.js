// The unroll reveal (demo branch only: the "dead snake" version, kept for the
// video). Her photo dims, her body lifts off the tray and uncurls into a straight
// strip of her real skin, a ruler appears beside her and the length counts up.
import { IN_MM } from './ui.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const phase = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// seconds
const T = { dim: [0.6, 1.3], unroll: [1.3, 3.9], ruler: [3.5, 4.1], count: [4.0, 5.4], end: 5.6 };
const CHUNK = 2;                                 // strip columns per drawn slice
const PAD = { top: 92, bottom: 178, side: 20 };

// strip: from unroll() via the worker; photoUrl: her full photo.
export async function playUnroll({ photoUrl, strip, title, sub }) {
  const photo = new Image();
  photo.src = photoUrl;
  await photo.decode();
  const skin = document.createElement('canvas');
  skin.width = strip.width; skin.height = strip.height;
  skin.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(strip.data), strip.width, strip.height), 0, 0);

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

  // Per strip column: where it sits on the photo, its direction there, its scale.
  const { cols, ppm, lengthMM: L } = strip, n = strip.width;
  const theta = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    let a = Math.atan2(cols[c * 5 + 3], cols[c * 5 + 2]);
    if (c) { while (a - theta[c - 1] > Math.PI) a -= 2 * Math.PI; while (a - theta[c - 1] < -Math.PI) a += 2 * Math.PI; }
    theta[c] = a;
  }
  // straight down, head at the top: pick the turn nearest her overall direction
  const mean = theta.reduce((s, a) => s + a, 0) / n;
  const target = Math.PI / 2 + 2 * Math.PI * Math.round((mean - Math.PI / 2) / (2 * Math.PI));
  const halfMax = strip.height / 2 / ppm;        // mm, half the strip's height

  let layout = null;
  const doLayout = () => {
    const dpr = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const R = { x: PAD.side, y: PAD.top, w: W - 2 * PAD.side, h: H - PAD.top - PAD.bottom };
    const P = Math.min(R.w / photo.naturalWidth, R.h / photo.naturalHeight);
    const ox = R.x + (R.w - photo.naturalWidth * P) / 2, oy = R.y + (R.h - photo.naturalHeight * P) / 2;
    const F = (R.h * 0.97) / L;                   // screen px per mm once straight
    const end = { x: R.x + R.w / 2 + 16, y: R.y + R.h / 2 };
    const p = new Float64Array(n * 2);
    for (let c = 0; c < n; c++) { p[2 * c] = ox + cols[c * 5] * P; p[2 * c + 1] = oy + cols[c * 5 + 1] * P; }
    layout = { dpr, W, H, P, ox, oy, F, end, p, top: end.y - (L * F) / 2 };
    layout.d0 = path(0);
  };

  // Column centres at progress e: walk the body from the nose, each column turned
  // part way to straight and scaled part way to the final size, then centred.
  const path = (e) => {
    const { P, F, end, p } = layout;
    const out = new Float64Array(n * 2), sc = new Float64Array(n);
    let x = 0, y = 0, mx = 0, my = 0, px = 0, py = 0;
    for (let c = 0; c < n; c++) {
      const s = ((1 - e) * cols[c * 5 + 4] * P + e * F) / ppm, a = theta[c] + e * (target - theta[c]);
      const dx = Math.cos(a) * s, dy = Math.sin(a) * s;
      out[2 * c] = x + dx / 2; out[2 * c + 1] = y + dy / 2; sc[c] = s;
      x += dx; y += dy; mx += out[2 * c]; my += out[2 * c + 1]; px += p[2 * c]; py += p[2 * c + 1];
    }
    mx /= n; my /= n; px /= n; py /= n;
    const cx = px + e * (end.x - px), cy = py + e * (end.y - py);
    for (let c = 0; c < n; c++) {
      out[2 * c] += cx - mx; out[2 * c + 1] += cy - my;
      if (layout.d0) { out[2 * c] += (1 - e) * layout.d0.fix[2 * c]; out[2 * c + 1] += (1 - e) * layout.d0.fix[2 * c + 1]; }
    }
    if (!layout.d0) {                             // first call: how far the walk is off the photo
      const fix = new Float64Array(n * 2);
      for (let i = 0; i < 2 * n; i++) fix[i] = p[i] - out[i];
      return { fix };
    }
    return { out, sc, a: (c) => theta[c] + e * (target - theta[c]) };
  };

  const drawRuler = (alpha, q) => {
    const { F, end, top } = layout, x = end.x - halfMax * F - 14;
    const inches = Math.ceil(L / IN_MM - 1e-6);
    g.globalAlpha = alpha;
    g.strokeStyle = 'rgba(238,240,230,0.85)'; g.fillStyle = 'rgba(238,240,230,0.75)';
    g.lineWidth = 1.2; g.font = '500 11px "Inter Tight", system-ui, sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + inches * IN_MM * F); g.stroke();
    const every = IN_MM * F < 22 ? 2 : 1;
    for (let k = 0; k <= inches * 4; k++) {
      const y = top + (k / 4) * IN_MM * F, len = k % 4 === 0 ? 12 : k % 2 === 0 ? 8 : 5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - len, y); g.stroke();
      if (k % 4 === 0 && (k / 4) % every === 0) g.fillText(String(k / 4), x - 16, y);
    }
    if (q > 0) {                                  // the count marker sliding nose to tail
      const y = top + q * L * F;
      g.globalAlpha = 1; g.strokeStyle = '#B8E86A'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(x, top); g.lineTo(x, y); g.stroke();
      g.beginPath(); g.moveTo(x - 14, y); g.lineTo(end.x + halfMax * F + 10, y); g.stroke();
    }
    g.globalAlpha = 1;
  };

  const frame = (t) => {
    const { dpr, W, H, P, ox, oy } = layout;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const dim = ease(phase(t, ...T.dim)), e = ease(phase(t, ...T.unroll));
    g.globalAlpha = Math.max(0, 1 - 0.8 * dim - 0.2 * e);
    if (g.globalAlpha > 0) g.drawImage(photo, ox, oy, photo.naturalWidth * P, photo.naturalHeight * P);
    g.globalAlpha = 1;
    const { out, sc, a } = path(e);
    for (let c0 = 0; c0 < n; c0 += CHUNK) {
      const c = Math.min(n - 1, c0 + (CHUNK >> 1)), w = Math.min(CHUNK, n - c0);
      const s = sc[c], cs = Math.cos(a(c)) * s, sn = Math.sin(a(c)) * s;
      // centre of this slice = column c's centre, shifted back to the slice's middle
      const off = c0 + w / 2 - (c + 0.5);
      g.setTransform(dpr * cs, dpr * sn, -dpr * sn, dpr * cs, dpr * (out[2 * c] + cs * off), dpr * (out[2 * c + 1] + sn * off));
      g.drawImage(skin, c0, 0, w, strip.height, -w / 2 - 0.35, -strip.height / 2, w + 0.7, strip.height);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const q = ease(phase(t, ...T.count));
    if (t >= T.ruler[0]) drawRuler(ease(phase(t, ...T.ruler)), q);
    num.textContent = ((q * L) / IN_MM).toFixed(1);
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
