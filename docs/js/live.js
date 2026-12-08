// Live preview analysis on a small video frame (~360x480), a dozen times a second.
// Uses the engine's own colour rules, so what the guide sees is what the measurer
// will see. Finds the tray, pennies (with a "clear of her" test) and her outline.
import * as ip from './imgproc.js';

const RECT3 = ip.rectRows(3);

// Connected blobs of a mask: bounding box, pixel sum and count.
function blobs(mask, w, h) {
  const L = ip.label8(ip.open(mask, w, h, RECT3), w, h), box = new Map();
  for (let i = 0; i < w * h; i++) {
    const k = L.lab[i]; if (!k) continue;
    const x = i % w, y = (i - x) / w;
    const b = box.get(k);
    if (!b) box.set(k, { x0: x, x1: x, y0: y, y1: y, sx: x, sy: y, n: 1 });
    else { if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; b.sx += x; b.sy += y; b.n++; }
  }
  return [...box.values()];
}

export function analyzeFrame(img) {
  const { data, width: w, height: h } = img;
  const N = w * h;
  const copper = new Uint8Array(N), snake = new Uint8Array(N), tray = new Uint8Array(N), off = new Uint8Array(N);
  let nTray = 0;
  for (let i = 0, o = 0; i < N; i++, o += 4) {
    const c = ip.classify(data[o], data[o + 1], data[o + 2]);
    copper[i] = c & 1; snake[i] = (c >> 1) & 1; tray[i] = (c >> 2) & 1; off[i] = c >> 3; nTray += tray[i];
  }
  const trayFound = nTray > 0.25 * N;
  const hull = ip.hullMask(ip.open(tray, w, h, RECT3), w, h);
  for (let i = 0; i < N; i++) off[i] &= hull[i];

  // Pennies: round blobs that aren't tray-green. Colour is no test: a shiny penny
  // reflects the light and looks gold or white on video. Copper blobs are added for
  // pennies touching her, which are part of her blob but still worth a warning.
  const maxR = 0.07 * Math.max(w, h);
  const coins = [];
  for (const b of [...blobs(off, w, h), ...blobs(copper, w, h)]) {
    if (b.n < 12) continue;
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
    const fill = b.n / ((Math.PI / 4) * bw * bh), aspect = bw / bh;
    if (fill < 0.75 || fill > 1.25 || aspect < 0.75 || aspect > 1.33) continue;
    const r = Math.sqrt(b.n / Math.PI), x = b.sx / b.n, y = b.sy / b.n;
    if (r > maxR || coins.some((c) => Math.hypot(c.x - x, c.y - y) < c.r)) continue;
    const inFrame = b.x0 > 1 && b.y0 > 1 && b.x1 < w - 2 && b.y1 < h - 2;
    let clear = 0, total = 0;
    for (let a = 0; a < 32; a++) {
      const xx = Math.round(x + 1.5 * r * Math.cos((a * Math.PI) / 16)), yy = Math.round(y + 1.5 * r * Math.sin((a * Math.PI) / 16));
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      total++; clear += tray[yy * w + xx];
    }
    coins.push({ x, y, r, inFrame, clear: inFrame && total > 24 && clear / total > 0.6 });
  }
  // her orange head pattern can form small round blobs: drop anything far smaller
  // than a typical penny in this frame
  const rs = coins.map((c) => c.r).sort((a, b) => a - b);
  const rTyp = rs.length ? rs[Math.floor(rs.length * 0.75)] : 0;
  for (let i = coins.length - 1; i >= 0; i--) if (coins[i].r < 0.6 * rTyp) coins.splice(i, 1);

  // her outline: bright / orange pixels on the tray, minus the pennies
  for (let i = 0; i < N; i++) snake[i] &= hull[i];
  for (const c of coins) {
    const R = Math.ceil(c.r * 1.3);
    for (let y = Math.max(0, Math.floor(c.y - R)); y <= Math.min(h - 1, c.y + R); y++)
      for (let x = Math.max(0, Math.floor(c.x - R)); x <= Math.min(w - 1, c.x + R); x++)
        if ((x - c.x) ** 2 + (y - c.y) ** 2 <= R * R) snake[y * w + x] = 0;
  }
  const sm = ip.open(snake, w, h, RECT3);
  const S = ip.label8(sm, w, h);
  let big = 0;
  for (let k = 1; k <= S.n; k++) if (!big || S.area[k] > S.area[big]) big = k;
  let body = null;
  if (big && S.area[big] > 0.004 * N) {
    let x0 = w, x1 = 0, y0 = h, y1 = 0, sx = 0, sy = 0;
    const grid = new Uint8Array(24 * 32);     // coarse footprint, for "is she moving?"
    for (let i = 0; i < N; i++) if (S.lab[i] === big) {
      const x = i % w, y = (i - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      sx += x; sy += y;
      grid[Math.min(31, ((y * 32) / h) | 0) * 24 + Math.min(23, ((x * 24) / w) | 0)] = 1;
    }
    const m = 2;
    body = { x0, x1, y0, y1, cx: sx / S.area[big], cy: sy / S.area[big], area: S.area[big], grid,
      touches: { left: x0 <= m, right: x1 >= w - 1 - m, top: y0 <= m, bottom: y1 >= h - 1 - m } };
  }
  return { w, h, trayFound, coins, body };
}

// Fraction of the coarse footprint that changed between two frames.
export function footprintChange(a, b) {
  if (!a || !b) return 1;
  let diff = 0, any = 0;
  for (let i = 0; i < a.length; i++) { diff += a[i] !== b[i]; any += a[i] | b[i]; }
  return any ? diff / any : 0;
}
