// The snake's own skin and shape, from the photo, for the game: a straight texture
// strip, nose first, that a ribbon then bends along any path.
//   shape: how wide she is at each point, from her outline on both sides of the spine,
//          ignoring dents and bumps that aren't her (a penny touching, a coin cutout)
//   skin:  the photo's pixels inside that shape
// Nothing here knows about colour or species, so it works for any snake.
import { chamfer5, classify } from './imgproc.js';

export const COLS = 2048, ROWS = 128;            // texture size: nose to tail × across
const N = 1024;                                  // points along the body
const PAD = 0.006;                               // clear space past the nose and tail tip, as a share of her length

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const pixels = (g, w, h) => g.getImageData(0, 0, w, h).data;

function gauss(a, sigma) {                       // sigma: a number, or one per point
  return a.map((_, i) => {
    const sg = typeof sigma === 'number' ? sigma : sigma[i], k = Math.ceil(sg * 3);
    const e = a.length - 1;
    let s = 0, n = 0;
    for (let j = i - k; j <= i + k; j++) {        // past an end, mirrored through it: the ends stay exactly where they are
      const v = j < 0 ? 2 * a[0] - a[Math.min(e, -j)] : j > e ? 2 * a[e] - a[Math.max(0, 2 * e - j)] : a[j];
      const w = Math.exp(-0.5 * ((j - i) / sg) ** 2); s += w * v; n += w;
    }
    return s / n;
  });
}
const median = (a) => a.sort((p, q) => p - q)[a.length >> 1];
function fillGaps(a) {                           // NaN → a straight line between its neighbours
  const out = a.slice(), ok = a.map((v, i) => (Number.isFinite(v) ? i : -1)).filter((i) => i >= 0);
  if (!ok.length) return out.fill(0);
  for (let i = 0, k = 0; i < a.length; i++) {
    if (Number.isFinite(a[i])) continue;
    while (k < ok.length && ok[k] < i) k++;
    const hi = ok[k], lo = ok[k - 1];
    out[i] = lo == null ? a[hi] : hi == null ? a[lo] : a[lo] + ((a[hi] - a[lo]) * (i - lo)) / (hi - lo);
  }
  return out;
}
// x sampled at N even steps of the rising values t
function evenly(t, x) {
  const out = [], T = t[t.length - 1];
  for (let i = 0, k = 1; i < N; i++) {
    const v = (T * i) / (N - 1);
    while (k < t.length - 1 && t[k] < v) k++;
    out.push(x[k - 1] + (x[k] - x[k - 1]) * clamp((v - t[k - 1]) / Math.max(1e-9, t[k] - t[k - 1]), 0, 1));
  }
  return out;
}

// spine (nose first), cumMM (mm along the body at each spine point), body (her outline).
// Returns her centre line, half-widths and how much of her outline had to be guessed.
export function bodyShape({ spine, cumMM, radiusPx, body }) {
  let x = evenly(cumMM, spine.map((p) => p[0])), y = evenly(cumMM, spine.map((p) => p[1]));
  const lenMM = cumMM[cumMM.length - 1];
  const R = median(Array.from(radiusPx));         // px, half her usual width
  const k = Math.min(1, 40 / R);                  // the outline as a mask, small enough to be quick
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of body) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  const rim = Math.ceil(0.25 * R * k) + 6, w = Math.ceil((x1 - x0) * k) + 2 * rim, h = Math.ceil((y1 - y0) * k) + 2 * rim;
  const g = canvasOf(w, h).getContext('2d', { willReadFrequently: true });
  g.setTransform(k, 0, 0, k, rim - x0 * k, rim - y0 * k);
  g.beginPath(); body.forEach(([px, py]) => g.lineTo(px, py)); g.closePath(); g.fill();
  const c = Math.max(2, Math.round(0.25 * R * k)), px0 = pixels(g, w, h);     // nicks filled in: shadowed scales can look like tray
  const apart = chamfer5(Uint8Array.from({ length: w * h }, (_, i) => (px0[i * 4 + 3] > 127 ? 0 : 1)), w, h);
  const depth = chamfer5(Uint8Array.from(apart, (v) => (v <= c ? 1 : 0)), w, h), m = Uint8Array.from(depth, (v) => (v > c ? 1 : 0));
  const inside = (px, py) => { const X = Math.round((px - x0) * k + rim), Y = Math.round((py - y0) * k + rim); return X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X] === 1; };

  // everything below counts in points along the body; rp = points in one half-width
  const scale = gauss(x.map((_, i) => { const a = Math.max(0, i - 4), b = Math.min(N - 1, i + 4); return ((b - a) * lenMM) / (N - 1) / Math.max(1e-6, Math.hypot(x[b] - x[a], y[b] - y[a])); }), 40);   // mm per px
  const rp = (R * median([...scale]) * (N - 1)) / lenMM;
  const headEnd = 4 * rp, tailStart = N - 1 - 3 * rp;
  const soft = x.map((_, i) => { const mid = clamp(Math.min((i - 2 * rp) / (2 * rp), (N - 1 - i) / (3 * rp)), 0, 1); return rp * (0.12 + 0.7 * mid); });
  let nx, ny, half, bad = [];
  for (let pass = 0; pass < 2; pass++) {
    x = gauss(x, rp * 0.3); y = gauss(y, rp * 0.3);
    const tx = gauss(x.map((_, i) => x[Math.min(N - 1, i + 2)] - x[Math.max(0, i - 2)]), rp * 0.3), ty = gauss(y.map((_, i) => y[Math.min(N - 1, i + 2)] - y[Math.max(0, i - 2)]), rp * 0.3);
    nx = tx.map((_, i) => -ty[i] / (Math.hypot(tx[i], ty[i]) || 1)); ny = tx.map((_, i) => tx[i] / (Math.hypot(tx[i], ty[i]) || 1));
    const reach = (i, side) => {                  // px from the centre line out to her edge
      if (!inside(x[i], y[i])) return 0;
      for (let d = 0.5; d < R * 2.2; d += 0.5 / k) if (!inside(x[i] + side * nx[i] * d, y[i] + side * ny[i] * d)) return d;
      return NaN;
    };
    const l = x.map((_, i) => reach(i, -1)), r = x.map((_, i) => reach(i, 1));
    // A snake's width changes slowly. Where it jumps, something else is in the way.
    const win = Math.round(4 * rp), wide = l.map((v, i) => (v + r[i]) / 2);
    const usual = wide.map((_, i) => { const v = wide.slice(Math.max(0, i - Math.min(win, i, N - 1 - i)), i + Math.min(win, i, N - 1 - i) + 1).filter(Number.isFinite); return v.length ? median(v) : NaN; });
    const off = wide.map((v, i) => !Number.isFinite(v) || (i > headEnd && i < tailStart && Math.abs(v - usual[i]) > Math.max(2 / k, 0.06 * usual[i])));
    const grow = Math.round(0.5 * rp);
    bad = off.map((_, i) => i > headEnd && i < tailStart ? off.slice(Math.max(0, i - grow), i + grow + 1).some(Boolean) : off[i]);
    half = gauss(fillGaps(wide.map((v, i) => (i === 0 || i === N - 1 ? 0 : bad[i] ? NaN : v))), soft).map((v) => Math.max(0, v));
    const shift = gauss(fillGaps(r.map((v, i) => (bad[i] ? NaN : (v - l[i]) / 2))), rp * 0.5).map((v, i) => v * clamp(Math.min(i, N - 1 - i) / rp, 0, 1));
    x = x.map((v, i) => v + nx[i] * shift[i]); y = y.map((v, i) => v + ny[i] * shift[i]);
    // through trouble, the traced spine leans toward whatever's there: smooth it out
    const lean = gauss(bad.map((v, i) => (v && i > headEnd && i < tailStart ? 1 : 0)), rp * 0.6), sx = gauss(x, rp * 1.2), sy = gauss(y, rp * 1.2);
    x = x.map((v, i) => v + (sx[i] - v) * clamp(lean[i], 0, 1)); y = y.map((v, i) => v + (sy[i] - v) * clamp(lean[i], 0, 1));
  }
  half = half.map((v, i) => Math.min(v, R * 2));
  const halfMM = half.map((v, i) => v * scale[i]), maxMM = Math.max(...halfMM);
  return { x, y, nx, ny, inside, k, halfMM, scale, lenMM, maxMM, trouble: gauss(bad.map((v, i) => (v && i > headEnd && i < tailStart ? 1 : 0)), rp * 0.5), guessed: bad.filter(Boolean).length / N };
}

// Paints the strip. Every column is one slice across her, true to scale.
// Returns { canvas, pad, widthRatio } (widthRatio: the strip's height ÷ her length).
export function skinStrip(photo, shape, coins) {
  const { x, y, nx, ny, inside, halfMM, scale, lenMM, maxMM } = shape, edgeMM = maxMM * 1.08;
  const k = Math.min(1, ROWS / (2 * edgeMM / Math.min(...scale)) * 1.3);    // photo shrunk to about the strip's sharpness
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < N; i++) { x0 = Math.min(x0, x[i]); y0 = Math.min(y0, y[i]); x1 = Math.max(x1, x[i]); y1 = Math.max(y1, y[i]); }
  const m = edgeMM / Math.min(...scale) + 4; x0 -= m; y0 -= m; x1 += m; y1 += m;
  const w = Math.ceil((x1 - x0) * k), h = Math.ceil((y1 - y0) * k), g = canvasOf(w, h).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); g.drawImage(photo, 0, 0);
  const px = pixels(g, w, h);
  const onCoin = (X, Y) => coins.some((c) => Math.hypot(X - c.x, Y - c.y) < c.r * 1.1);

  const canvas = canvasOf(COLS, ROWS), cg = canvas.getContext('2d'), out = cg.createImageData(COLS, ROWS), d = out.data;
  const hole = new Uint8Array(COLS * ROWS), texMM = (2 * edgeMM) / ROWS;
  for (let c = 0; c < COLS; c++) {
    const t = ((c + 0.5) / COLS) * (1 + 2 * PAD) - PAD, f = clamp(t, 0, 1) * (N - 1), a = Math.min(N - 2, Math.floor(f)), u = f - a;
    const mix = (v) => v[a] + (v[a + 1] - v[a]) * u;
    const X = mix(x), Y = mix(y), NX = mix(nx), NY = mix(ny), sc = mix(scale), hw = t < 0 || t > 1 ? 0 : mix(halfMM);
    for (let q = 0; q < ROWS; q++) {
      const v = ((q + 0.5) / ROWS * 2 - 1) * edgeMM, o = q * COLS + c;
      const vIn = clamp(v, -hw * 0.95, hw * 0.95) / sc;           // stay just inside her edge, clear of the tray's green
      const PX = X + NX * vIn, PY = Y + NY * vIn;
      const lip = Math.sign(v) * 2.5 / shape.k;                  // a little margin from the edge of the outline
      if (onCoin(PX, PY) || !inside(PX + NX * lip, PY + NY * lip)) hole[o] = 1;
      const fx = clamp((PX - x0) * k - 0.5, 0, w - 1.001), fy = clamp((PY - y0) * k - 0.5, 0, h - 1.001), ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy, p = (iy * w + ix) * 4;
      const round = 1 - 0.14 * Math.min(1, Math.abs(v) / Math.max(hw, 1e-6)) ** 4;
      for (let z = 0; z < 3; z++) d[o * 4 + z] = round * ((px[p + z] * (1 - ax) + px[p + 4 + z] * ax) * (1 - ay) + (px[p + w * 4 + z] * (1 - ax) + px[p + w * 4 + 4 + z] * ax) * ay);
      d[o * 4 + 3] = 255 * clamp((hw - Math.abs(v)) / (texMM * 2) + 0.5, 0, 1);
    }
  }
  // where her outline looks wrong, penny-coloured patches away from her middle are pennies
  const penny = new Uint8Array(COLS * ROWS);
  for (let c = 0; c < COLS; c++) {
    const i = Math.round(clamp(((c + 0.5) / COLS) * (1 + 2 * PAD) - PAD, 0, 1) * (N - 1));
    if (shape.trouble[i] < 0.05) continue;
    for (let q = 0; q < ROWS; q++) {
      const o = q * COLS + c, z = o * 4, v = Math.abs((q + 0.5) / ROWS * 2 - 1) * edgeMM, light = d[z] + d[z + 1] + d[z + 2];
      if (v > 0.7 * halfMM[i] && (light < 200 || d[z + 1] > 0.38 * light)) penny[o] = 3;       // its shadow, or tray beside it
      if (v > 0.35 * halfMM[i] && (classify(d[z], d[z + 1], d[z + 2]) & 1) && Math.max(d[z], d[z + 1], d[z + 2]) * 0.74 > Math.min(d[z], d[z + 1], d[z + 2])) penny[o] = 1;
    }
  }
  for (let q = 0; q < ROWS; q++) for (let c = 0; c < COLS; c++) {     // patches, not specks; and a little past their rims
    let n = 0;
    for (let a = -5; a <= 5; a++) for (let e = -5; e <= 5; e++) if (q + a >= 0 && q + a < ROWS && c + e >= 0 && c + e < COLS) n += penny[(q + a) * COLS + c + e];
    if (n > 24) hole[q * COLS + c] = 1;
  }
  // not her (a penny on her edge, a sliver of tray): use the skin just inside it, or
  // her other side, or the nearest skin along her
  const copy = (to, from) => { for (let z = 0; z < 3; z++) d[to * 4 + z] = d[from * 4 + z]; };
  for (let q = 0; q < ROWS; q++) for (let c = 0; c < COLS; c++) {
    const o = q * COLS + c, twin = (ROWS - 1 - q) * COLS + c, inward = q < ROWS / 2 ? COLS : -COLS;
    if (!hole[o] || !d[o * 4 + 3]) continue;
    let near = 0;
    for (let s = 1; s <= 10 && !near; s++) if (!hole[o + inward * s]) near = o + inward * s;
    if (near) { copy(o, near); continue; }
    if (!hole[twin]) { copy(o, twin); continue; }
    for (let s = 1; s < COLS; s++) {
      if (c - s >= 0 && !hole[o - s]) { copy(o, o - s); break; }
      if (c + s < COLS && !hole[o + s]) { copy(o, o + s); break; }
    }
  }
  cg.putImageData(out, 0, 0);
  return { canvas, pad: PAD, widthRatio: (2 * edgeMM) / lenMM, girth: (2 * maxMM) / lenMM };
}

// Bends the strip along a path, smoothly (WebGL). Returns draw(points, widths), where
// points run nose → tail and reach PAD of her length past both ends; the result is
// left in `canvas`, the size given, to be drawn wherever it's wanted.
export function createRibbon(strip, W, H, dpr) {
  const canvas = canvasOf(Math.round(W * dpr), Math.round(H * dpr));
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true });
  if (!gl) return null;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, `attribute vec4 a; uniform vec2 size, move; varying vec2 uv;
    void main() { vec2 p = (a.xy + move) / size * 2.0 - 1.0; gl_Position = vec4(p.x, -p.y, 0.0, 1.0); uv = a.zw; }`));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `precision mediump float; varying vec2 uv; uniform sampler2D skin; uniform float shadow;
    void main() { if (shadow > 0.0) gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(skin, uv, 3.0).a * shadow); else gl_FragColor = texture2D(skin, uv, -0.6); }`));
  gl.linkProgram(prog); gl.useProgram(prog);
  const at = (n) => gl.getUniformLocation(prog, n);
  gl.uniform2f(at('size'), W, H);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, strip);
  gl.generateMipmap(gl.TEXTURE_2D);
  for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');   // sharp scales although she's long and thin
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const pass = (n, dx, dy, shadow) => { gl.uniform2f(at('move'), dx, dy); gl.uniform1f(at('shadow'), shadow); gl.drawArrays(gl.TRIANGLE_STRIP, 0, n); };
  const draw = (pts, widths) => {
    const n = pts.length, v = new Float32Array(n * 8);
    for (let j = 0; j < n; j++) {                 // tail first, so her head ends up on top
      const i = n - 1 - j, a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ox = (-(b[1] - a[1]) / d) * widths[i] / 2, oy = ((b[0] - a[0]) / d) * widths[i] / 2, u = i / (n - 1);
      v.set([pts[i][0] - ox, pts[i][1] - oy, u, 0, pts[i][0] + ox, pts[i][1] + oy, u, 1], j * 8);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    pass(n * 2, 2, 4, 0.32); pass(n * 2, 0, 0, 0);
  };
  return { canvas, draw, destroy: () => gl.getExtension('WEBGL_lose_context')?.loseContext() };
}
