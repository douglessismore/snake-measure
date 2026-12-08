// Draws and steers "Feed her pennies" (rules in game.js). Everything on the tray
// comes from the photo just measured: her own skin, wrapped along the path she
// takes; the actual pennies; the tray's colour.
import { createGame } from './game.js';

const COLS = 1200, ROWS = 64;                    // skin texture: nose to tail × across
const HEAD = 5;                                  // her head and neck, in body half-widths: kept in true proportion
const DEAD_S = 1.1;                              // seconds to roll over when the round ends
const smooth = (a, k) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(a.length - 1, i + k); j++) { s += a[j]; n++; } return s / n; });
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Her skin as a straight strip (never shown straight: it's only drawn along curves).
// Nose at x = 0. Transparent outside her outline.
function skinStrip(photo, spine, radiusPx, outline) {
  // a penny touching her can bulge the outline: no wider than her usual width nearby
  const r0s = Array.from(radiusPx), win = Math.round(r0s.length * 0.05);
  const usual = r0s.map((_, i) => { const a = r0s.slice(Math.max(0, i - win), i + win + 1).sort((p, q) => p - q); return a[a.length >> 1]; });
  const rad = smooth(r0s.map((r, i) => Math.min(r, usual[i] * 1.06)), 6), rMax = Math.max(...rad);
  const k = Math.min(1, ROWS / (2 * rMax));      // shrink the photo to the strip's resolution
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of spine) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 -= 2 * rMax; y0 -= 2 * rMax; x1 += 2 * rMax; y1 += 2 * rMax;
  const w = Math.ceil((x1 - x0) * k), h = Math.ceil((y1 - y0) * k);
  const src = canvasOf(w, h), sg = src.getContext('2d', { willReadFrequently: true });
  sg.imageSmoothingQuality = 'high';
  sg.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  sg.drawImage(photo, 0, 0);
  sg.globalCompositeOperation = 'destination-in';  // cut her out along the outline that measured her
  sg.beginPath(); outline.forEach(([x, y]) => sg.lineTo(x, y)); sg.closePath(); sg.fill();
  sg.globalCompositeOperation = 'destination-out'; // and shave the green fringe
  sg.lineWidth = 2 / k; sg.stroke();
  const px = sg.getImageData(0, 0, w, h).data;

  const cum = [0];
  for (let i = 1; i < spine.length; i++) cum.push(cum[i - 1] + Math.hypot(spine[i][0] - spine[i - 1][0], spine[i][1] - spine[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = (s) => {                            // [x, y, radius] at s px along the spine
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const f = Math.min(1, Math.max(0, (s - cum[lo]) / Math.max(1e-9, cum[hi] - cum[lo])));
    return [spine[lo][0] + f * (spine[hi][0] - spine[lo][0]), spine[lo][1] + f * (spine[hi][1] - spine[lo][1]), rad[lo] + f * (rad[hi] - rad[lo])];
  };
  const strip = canvasOf(COLS, ROWS), g = strip.getContext('2d'), out = g.createImageData(COLS, ROWS);
  for (let c = 0; c < COLS; c++) {
    const s = (c / (COLS - 1)) * L, [x, y, r0] = at(s);
    const a = at(Math.max(0, s - rMax)), b = at(Math.min(L, s + rMax));
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
    const r = s < HEAD * rMax ? rMax : r0 * 1.1;   // her head is wider than the spine's inner radius says
    for (let q = 0; q < ROWS; q++) {
      const v = ((q + 0.5) / ROWS * 2 - 1) * rMax, o = (q * COLS + c) * 4;
      const X = Math.min(w - 1, Math.max(0, Math.round((x + nx * v - x0) * k))), Y = Math.min(h - 1, Math.max(0, Math.round((y + ny * v - y0) * k))), i = (Y * w + X) * 4;
      out.data[o] = px[i]; out.data[o + 1] = px[i + 1]; out.data[o + 2] = px[i + 2];
      out.data[o + 3] = px[i + 3] * Math.min(1, Math.max(0, (r - Math.abs(v)) / (rMax * 0.08)));
    }
  }
  g.putImageData(out, 0, 0);
  return { strip, headCols: Math.min(0.4, (HEAD * rMax) / L) * COLS };
}
// The same strip belly up: pale, with the wide belly scales.
function bellyStrip(strip) {
  const c = canvasOf(COLS, ROWS), g = c.getContext('2d');
  g.drawImage(strip, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(246,232,214,0.88)'; g.fillRect(0, 0, COLS, ROWS);
  g.fillStyle = 'rgba(120,92,78,0.45)';
  for (let x = 40; x < COLS; x += 15) g.fillRect(x, 0, 3, ROWS);
  return c;
}
function pennySprites(photo, coins) {
  return coins.map(({ x, y, r }) => {
    const c = canvasOf(96, 96), g = c.getContext('2d');
    g.beginPath(); g.arc(48, 48, 47, 0, 2 * Math.PI); g.clip();
    g.drawImage(photo, x - r, y - r, 2 * r, 2 * r, 0, 0, 96, 96);
    return c;
  });
}
// The tray's colour, from a ring just outside each penny.
function trayColour(photo, coins) {
  const c = canvasOf(1, 1), g = c.getContext('2d', { willReadFrequently: true }), px = [];
  for (const { x, y, r } of coins) for (let k = 0; k < 8; k++) {
    g.drawImage(photo, x + Math.cos(k * 0.785) * r * 2, y + Math.sin(k * 0.785) * r * 2, 4, 4, 0, 0, 1, 1);
    px.push([...g.getImageData(0, 0, 1, 1).data]);
  }
  return [0, 1, 2].map((i) => px.map((p) => p[i]).sort((a, b) => a - b)[px.length >> 1]);
}

// canvas: sized by CSS. onChange(game): after each penny and at the start.
// onOver(game): once she has finished rolling over. Returns { restart, destroy }.
export async function mountGame(canvas, { photoUrl, spine, radiusPx, outline, coins, startIn, onStart, onChange, onOver }) {
  const photo = new Image();
  photo.src = photoUrl;
  await photo.decode();
  const { strip: skin, headCols } = skinStrip(photo, spine, radiusPx, outline), belly = bellyStrip(skin), sprites = pennySprites(photo, coins), tray = trayColour(photo, coins);
  const dpr = Math.min(3, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d');
  const shade = (f) => `rgb(${tray.map((v) => Math.round(Math.min(255, v * f))).join(',')})`;
  const floor = ctx.createRadialGradient(W * 0.45, H * 0.35, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
  floor.addColorStop(0, shade(0.95)); floor.addColorStop(1, shade(0.6));

  let game, running, gulps, deadAt, told, clock = 0;
  const reset = () => {
    game = createGame({ w: W, h: H, startIn });
    running = false; gulps = []; deadAt = null; told = false;
    game.onEat = () => { gulps.push(0); try { navigator.vibrate?.(18); } catch { /* not supported */ } onChange?.(game); };
    game.onOver = () => { deadAt = clock; try { navigator.vibrate?.([40, 60, 120]); } catch { /* not supported */ } };
    onChange?.(game);
  };

  const drawBody = () => {
    const { trail, bodyW } = game, n = game.bodyCount(), last = trail.length - 1;
    ctx.beginPath();                              // soft shadow
    for (let i = 0; i < n; i += 3) ctx.lineTo(trail[last - i][0] + 2, trail[last - i][1] + 4);
    ctx.lineWidth = bodyW * 0.75; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.stroke();
    // skin column at i steps behind her nose: head true to life, the rest stretched to fit
    const headN = Math.min(n * 0.4, (HEAD * bodyW * 0.62) / game.step);
    const col = (i) => (i < headN ? (i / headN) * headCols : headCols + ((i - headN) / (n - headN)) * (COLS - headCols));
    for (let i = n - 1; i >= 0; i--) {            // tail first, so her head ends up on top
      const p = trail[last - i], f = trail[Math.min(last, last - i + 2)], b = trail[Math.max(0, last - i - 2)];
      const d = Math.hypot(b[0] - f[0], b[1] - f[1]) || 1, ux = (b[0] - f[0]) / d, uy = (b[1] - f[1]) / d;   // toward her tail
      let fat = 1;
      for (const q of gulps) fat += 0.45 * Math.exp(-(((i * game.step - q) / 11) ** 2));   // a penny going down
      let tex = skin;
      if (deadAt != null) {                       // rolling over, head first
        const u = Math.min(1, Math.max(0, (clock - deadAt) / DEAD_S * 2 - i / n));
        fat *= Math.max(0.12, Math.abs(Math.cos(Math.PI * u)));
        if (u > 0.5) tex = belly;
      }
      ctx.setTransform(ux * dpr, uy * dpr, -uy * dpr, ux * dpr, p[0] * dpr, p[1] * dpr);
      const hh = bodyW * 0.62 * fat, c0 = Math.min(COLS - 2, col(i));
      ctx.drawImage(tex, c0, 0, Math.max(1, Math.min((col(i + 1) - c0) * 1.6, COLS - c0)), ROWS, -game.step / 2, -hh, game.step * 1.9, 2 * hh);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const drawTongue = () => {
    const dead = deadAt != null && clock - deadAt > 0.5;
    if (!dead && clock % 2.2 > 0.35) return;
    const t = game.trail, [x, y] = game.head(), q = t[t.length - 4], a = Math.atan2(y - q[1], x - q[0]) + (dead ? 0.7 : 0.12 * Math.sin(clock * 50)), len = 11;
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey);
    for (const s of [-0.5, 0.5]) { ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(a + s) * 5, ey + Math.sin(a + s) * 5); }
    ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.strokeStyle = '#3A1620'; ctx.stroke();
  };
  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = floor; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = shade(1.25); ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(3, 3, W - 6, H - 6, 17); ctx.stroke();      // the tray's rim
    for (const p of game.pennies) {
      const r = game.pennyR;
      ctx.beginPath(); ctx.arc(p.x + 1.5, p.y + 2.5, r, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
      ctx.drawImage(sprites[p.face % sprites.length], p.x - r, p.y - r, 2 * r, 2 * r);
    }
    drawTongue();
    drawBody();
  };

  let raf = 0, prev = null;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = prev == null ? 0 : Math.min(0.1, (now - prev) / 1000);
    prev = now; clock += dt;
    if (running) game.tick(dt);
    gulps = gulps.map((q) => q + 230 * dt).filter((q) => q < game.lengthPx);
    draw();
    if (deadAt != null && !told && clock - deadAt > DEAD_S) { told = true; onOver?.(game); }
  };
  const steer = (a) => { if (game.over) return; if (!running) { running = true; onStart?.(); } game.steer(a); };

  // Drag anywhere: she heads the way the finger is moving. The anchor trails the
  // finger, so changing direction never needs a long swipe or lifting off.
  let anchor = null;
  const down = (e) => { anchor = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!anchor) return;
    const dx = e.clientX - anchor[0], dy = e.clientY - anchor[1], d = Math.hypot(dx, dy);
    if (d < 10) return;
    steer(Math.atan2(dy, dx));
    if (d > 36) anchor = [e.clientX - (dx / d) * 36, e.clientY - (dy / d) * 36];
  };
  const up = () => { anchor = null; };
  const KEYS = { ArrowUp: -Math.PI / 2, ArrowDown: Math.PI / 2, ArrowLeft: Math.PI, ArrowRight: 0, w: -Math.PI / 2, s: Math.PI / 2, a: Math.PI, d: 0 };
  const key = (e) => { if (e.metaKey || e.ctrlKey || e.altKey || !(e.key in KEYS)) return; e.preventDefault(); steer(KEYS[e.key]); };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  window.addEventListener('keydown', key);

  reset();
  raf = requestAnimationFrame(loop);
  return { restart: reset, destroy: () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); } };
}
