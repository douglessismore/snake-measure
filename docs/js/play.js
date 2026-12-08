// Draws and steers The snake game (rules in game.js). Everything on the tray
// comes from the photo just measured: her own skin, wrapped along the path she
// takes; the actual pennies; the tray's colour.
import { createGame } from './game.js';
import { bodyShape, skinStrip, createRibbon } from './skin.js';

const END_S = 0.6;                               // seconds between her bump and the score
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function pennySprites(photo, coins) {
  return coins.map(({ x, y, r }) => {
    const c = canvasOf(96, 96), g = c.getContext('2d');
    g.beginPath(); g.arc(48, 48, 47, 0, 2 * Math.PI); g.clip();
    g.drawImage(photo, x - r * 0.95, y - r * 0.95, 1.9 * r, 1.9 * r, 0, 0, 96, 96);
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
// onOver(game): a moment after the round ends. Returns { restart, destroy }.
// shots: the photos measured, each { photoUrl, spine, cumMM, radiusPx, body, coins }.
export async function mountGame(canvas, { shots, startIn, onStart, onChange, onOver }) {
  // her skin comes from the photo that shows her outline best
  const { shot, shape } = shots.map((q) => ({ shot: q, shape: bodyShape(q) })).reduce((a, b) => (b.shape.guessed < a.shape.guessed ? b : a));
  const { coins } = shot, photo = new Image();
  photo.src = shot.photoUrl;
  await photo.decode();
  const skin = skinStrip(photo, shape, coins), sprites = pennySprites(photo, coins), tray = trayColour(photo, coins);
  const dpr = Math.min(3, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d'), ribbon = createRibbon(skin.canvas, W, H, dpr);
  if (!ribbon) throw new Error('This browser can’t draw her.');
  const shade = (f) => `rgb(${tray.map((v) => Math.round(Math.min(255, v * f))).join(',')})`;
  const floor = ctx.createRadialGradient(W * 0.45, H * 0.35, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
  floor.addColorStop(0, shade(0.95)); floor.addColorStop(1, shade(0.6));

  let game, running, gulps, endedAt, told, clock = 0;
  const reset = () => {
    game = createGame({ w: W, h: H, startIn, girth: skin.girth });
    running = false; gulps = []; endedAt = null; told = false;
    game.onEat = () => { gulps.push(0); try { navigator.vibrate?.(18); } catch { /* not supported */ } onChange?.(game); };
    game.onOver = () => { endedAt = clock; try { navigator.vibrate?.([40, 60, 120]); } catch { /* not supported */ } };
    onChange?.(game);
  };

  const drawBody = () => {
    const { trail, step, lengthPx, bodyW } = game, last = trail.length - 1;
    // d px behind her nose; a little beyond either end carries straight on
    const frac = running && !game.over ? game.acc / step : 1;       // glide between simulation steps
    const at = (d) => {
      const f = last - d / step - (1 - frac), i = Math.min(last - 1, Math.max(0, Math.floor(f))), u = f - i;
      return [trail[i][0] + (trail[i + 1][0] - trail[i][0]) * u, trail[i][1] + (trail[i + 1][1] - trail[i][1]) * u];
    };
    const n = Math.round((lengthPx * (1 + 2 * skin.pad)) / 1.5), raw = [], widths = [];
    for (let i = 0; i < n; i++) {
      const d = lengthPx * ((i / (n - 1)) * (1 + 2 * skin.pad) - skin.pad);
      let fat = 1;
      for (const q of gulps) fat += 0.22 * Math.exp(-(((d - q) / (bodyW * 0.6)) ** 2));   // a penny going down
      raw.push(at(d)); widths.push(skin.widthRatio * lengthPx * fat);
    }
    const k = Math.round((bodyW * 0.35) / 1.5);   // a body can't kink: round off tight turns
    const pts = raw.map((_, i) => { const m = Math.min(k, i, n - 1 - i); let x = 0, y = 0; for (let j = i - m; j <= i + m; j++) { x += raw[j][0]; y += raw[j][1]; } return [x / (2 * m + 1), y / (2 * m + 1)]; });
    ribbon.draw(pts, widths);
    ctx.drawImage(ribbon.canvas, 0, 0, W, H);
  };
  const drawTongue = () => {
    if (clock % 2.2 > 0.35) return;
    const t = game.trail, [x, y] = game.head(), q = t[t.length - 4], a = Math.atan2(y - q[1], x - q[0]) + 0.12 * Math.sin(clock * 50), len = 11;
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
    if (endedAt != null && !told && clock - endedAt > END_S) { told = true; onOver?.(game); }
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
  return { restart: reset, destroy: () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); ribbon.destroy(); } };
}
