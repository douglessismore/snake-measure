// Image-processing primitives, written to behave like the OpenCV / SciPy calls
// in reference/python so the JS engine reproduces the validated Python numbers.
// Masks are Uint8Array (0/1), row-major, with explicit width/height.

// ---------------------------------------------------------------- colour
// OpenCV 8-bit RGB->HSV (H 0..179, S/V 0..255), same fixed-point maths.
const SDIV = new Int32Array(256), HDIV = new Int32Array(256);
for (let i = 1; i < 256; i++) {
  SDIV[i] = Math.round((255 << 12) / i);
  HDIV[i] = Math.round((180 << 12) / (6 * i));
}
export function hsv(r, g, b, out) {
  let v = b, vmin = b;
  if (g > v) v = g; if (r > v) v = r;
  if (g < vmin) vmin = g; if (r < vmin) vmin = r;
  const diff = v - vmin;
  const vr = v === r ? -1 : 0, vg = v === g ? -1 : 0;
  const s = (diff * SDIV[v] + 2048) >> 12;
  let h = (vr & (g - b)) + (~vr & ((vg & (b - r + 2 * diff)) + (~vg & (r - g + 4 * diff))));
  h = (h * HDIV[diff] + 2048) >> 12;
  if (h < 0) h += 180;
  out[0] = h; out[1] = s; out[2] = v;
  return out;
}

// The colour rules, shared by the full-resolution engine and the live preview.
const _h = [0, 0, 0];
export function classify(r, g, b) {
  hsv(r, g, b, _h);
  const h = _h[0], s = _h[1], v = _h[2];
  const copper = (h < 25 || h > 160) && s > 60 && v > 30;           // penny candidate
  const ng = g / (r + g + b + 1);                                     // share of green
  const pale = v > 130 && ng < 0.42;                                  // her cream scales
  const orange = h < 25 && s > 60 && v > 90;                          // head pattern, stripe
  const tray = ng > 0.44 && v > 40;                                   // the green mat
  const offTray = ng < 0.42;                                          // anything that isn't green: her, or a penny however shiny
  return (copper ? 1 : 0) | (pale || orange ? 2 : 0) | (tray ? 4 : 0) | (offTray ? 8 : 0);
}

// Convex hull (monotone chain) of [x, y] points, and its area.
export function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
export function polygonArea(poly) {
  let A = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; A += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(A) / 2;
}

// Convex hull of a mask (from each row's leftmost/rightmost pixel), filled. Used to
// keep only what lies on the tray, so a bright floor or a hand at the edge of the
// frame can't be mistaken for her.
export function hullMask(m, w, h) {
  const pts = [];
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (m[o + x]) { a = x; break; }
    if (a < 0) continue;
    for (let x = w - 1; x >= a; x--) if (m[o + x]) { b = x; break; }
    pts.push([a, y], [b, y]);
  }
  const out = new Uint8Array(w * h);
  if (pts.length < 6) return out;
  const poly = hull(pts);
  // scanline fill (pixel centres), inclusive of the hull's own pixels
  for (let y = 0; y < h; y++) {
    let xmin = Infinity, xmax = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      if ((p[1] <= y && q[1] >= y) || (q[1] <= y && p[1] >= y)) {
        if (p[1] === q[1]) { xmin = Math.min(xmin, p[0], q[0]); xmax = Math.max(xmax, p[0], q[0]); }
        else { const x = p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]); xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
      }
    }
    if (xmin > xmax) continue;
    out.fill(1, y * w + Math.max(0, Math.floor(xmin)), y * w + Math.min(w, Math.ceil(xmax) + 1));
  }
  return out;
}

// ---------------------------------------------------------------- morphology
// OpenCV getStructuringElement(MORPH_ELLIPSE, (k,k)) as per-row half-widths.
export function ellipseRows(k) {
  const r = Math.floor(k / 2), c = r, rows = [];
  for (let i = 0; i < k; i++) {
    const dy = i - r;
    const dx = Math.round(c * Math.sqrt((r * r - dy * dy) / (r * r)));
    rows.push({ dy, hw: dx });
  }
  return rows;
}
export function rectRows(k) {
  const r = Math.floor(k / 2), rows = [];
  for (let dy = -r; dy <= r; dy++) rows.push({ dy, hw: r });
  return rows;
}

// Horizontal erode/dilate with half-width hw, run by run (masks are mostly empty).
// Erode treats outside the image as 1, dilate as 0 (OpenCV's defaults).
function hpass(m, w, h, hw, erode) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let x = 0;
    while (x < w) {
      while (x < w && !m[o + x]) x++;
      if (x >= w) break;
      const a = x;
      while (x < w && m[o + x]) x++;
      const b = x;                                    // run [a, b)
      if (erode) {
        const s = a === 0 ? 0 : a + hw, e = b === w ? w : b - hw;
        if (e > s) out.fill(1, o + s, o + e);
      } else {
        out.fill(1, o + Math.max(0, a - hw), o + Math.min(w, b + hw));
      }
    }
  }
  return out;
}

// Erode/dilate with a kernel given as rows {dy, hw}: combine shifted rows of the
// horizontal passes. Rows are combined four pixels at a time when aligned.
export function morph(m, w, h, rows, erode) {
  const cache = new Map();
  for (const { hw } of rows) if (!cache.has(hw)) cache.set(hw, hpass(m, w, h, hw, erode));
  const out = new Uint8Array(w * h).fill(erode ? 1 : 0);
  const fast = w % 4 === 0 && m.byteOffset % 4 === 0;
  const out32 = fast ? new Uint32Array(out.buffer) : null, w4 = w >> 2;
  for (const { dy, hw } of rows) {
    const H = cache.get(hw), H32 = fast ? new Uint32Array(H.buffer) : null;
    for (let y = 0; y < h; y++) {
      const ys = y + dy;
      if (ys < 0 || ys >= h) continue;   // outside rows: neutral for both ops
      if (fast) {
        const o = y * w4, os = ys * w4;
        if (erode) { for (let x = 0; x < w4; x++) out32[o + x] &= H32[os + x]; }
        else { for (let x = 0; x < w4; x++) out32[o + x] |= H32[os + x]; }
      } else {
        const o = y * w, os = ys * w;
        if (erode) { for (let x = 0; x < w; x++) out[o + x] &= H[os + x]; }
        else { for (let x = 0; x < w; x++) out[o + x] |= H[os + x]; }
      }
    }
  }
  return out;
}
export const open = (m, w, h, rows) => morph(morph(m, w, h, rows, true), w, h, rows, false);
export const close = (m, w, h, rows) => morph(morph(m, w, h, rows, false), w, h, rows, true);

// ---------------------------------------------------------------- regions
// 8-connected labelling. Returns labels (0 = background), area per label, and the
// first pixel of each label in raster order (where outer-contour tracing starts).
export function label8(m, w, h) {
  const lab = new Int32Array(w * h);
  const area = [0], first = [-1];
  const q = new Int32Array(w * h);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (!m[i] || lab[i]) continue;
    n++; lab[i] = n; let qh = 0, qt = 0; q[qt++] = i; let a = 0;
    while (qh < qt) {
      const p = q[qh++]; a++;
      const x = p % w, y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (m[j] && !lab[j]) { lab[j] = n; q[qt++] = j; }
        }
      }
    }
    area.push(a); first.push(i);
  }
  return { lab, area, first, n };
}

// scipy binary_fill_holes: background not 4-connected to the border becomes 1.
export function fillHoles(m, w, h) {
  const seen = new Uint8Array(w * h), q = new Int32Array(w * h);
  let qt = 0;
  const push = (i) => { if (!m[i] && !seen[i]) { seen[i] = 1; q[qt++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  for (let qh = 0; qh < qt; qh++) {
    const p = q[qh], x = p % w;
    if (x > 0) push(p - 1); if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w); if (p < (h - 1) * w) push(p + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = m[i] || !seen[i] ? 1 : 0;
  return out;
}

// Outer boundary of the 8-connected blob containing `start` (its first raster
// pixel), as a closed list of pixel centres, like cv2.findContours(..., NONE).
const DIRS = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]]; // W NW N NE E SE S SW (clockwise)
const DIR_OF = (dx, dy) => DIRS.findIndex((d) => d[0] === dx && d[1] === dy);
export function traceContour(isOn, w, h, start) {
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && isOn(y * w + x);
  const x0 = start % w, y0 = (start - x0) / w;
  const pts = [[x0, y0]];
  let bx = x0, by = y0, c = 0;            // backtrack neighbour starts west (background)
  let firstMove = null;
  for (let guard = 0; guard < 4 * w * h; guard++) {
    let found = -1;
    for (let k = 0; k < 8; k++) {
      const j = (c + k) % 8;
      if (on(bx + DIRS[j][0], by + DIRS[j][1])) { found = j; break; }
    }
    if (found < 0) break;                 // isolated pixel
    const prev = (found + 7) % 8;
    const nx = bx + DIRS[found][0], ny = by + DIRS[found][1];
    // new backtrack = previously checked background neighbour, relative to new pixel
    c = DIR_OF(bx + DIRS[prev][0] - nx, by + DIRS[prev][1] - ny);
    if (firstMove === null) firstMove = [nx, ny];
    else if (bx === x0 && by === y0 && nx === firstMove[0] && ny === firstMove[1]) break;
    bx = nx; by = ny;
    if (bx === x0 && by === y0) {
      // keep going one step to apply Jacob's stopping criterion
    } else pts.push([bx, by]);
  }
  return pts;
}
export function contourArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}
export function arcLengthClosed(pts) {
  let L = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    L += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  return L;
}

// Smallest enclosing circle (Welzl, iterative, deterministic shuffle).
export function minEnclosingCircle(pts) {
  const P = pts.slice();
  let seed = 12345;
  for (let i = P.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const j = seed % (i + 1); [P[i], P[j]] = [P[j], P[i]];
  }
  const inside = (c, p) => Math.hypot(p[0] - c.x, p[1] - c.y) <= c.r * (1 + 1e-9) + 1e-7;
  const two = (a, b) => ({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, r: Math.hypot(a[0] - b[0], a[1] - b[1]) / 2 });
  const three = (a, b, c) => {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-12) {
      const cs = [two(a, b), two(a, c), two(b, c)];
      return cs.reduce((m, x) => (x.r > m.r ? x : m));
    }
    const A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, C = c[0] ** 2 + c[1] ** 2;
    const x = (A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d;
    const y = (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d;
    return { x, y, r: Math.hypot(a[0] - x, a[1] - y) };
  };
  let c = { x: P[0][0], y: P[0][1], r: 0 };
  for (let i = 1; i < P.length; i++) {
    if (inside(c, P[i])) continue;
    c = { x: P[i][0], y: P[i][1], r: 0 };
    for (let j = 0; j < i; j++) {
      if (inside(c, P[j])) continue;
      c = two(P[i], P[j]);
      for (let k = 0; k < j; k++) if (!inside(c, P[k])) c = three(P[i], P[j], P[k]);
    }
  }
  return c;
}

// ---------------------------------------------------------------- distance
// OpenCV distanceTransform(DIST_L2, 5): 5x5 chamfer, a=1, b=1.4, c=2.1969.
// Outside the image counts as far away (not as background).
export function chamfer5(m, w, h) {
  const A = 1, B = 1.4, C = 2.1969, INF = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = m[i] ? INF : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? INF : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!d[i]) continue;
    let v = d[i];
    v = Math.min(v, at(x - 1, y - 2) + C, at(x + 1, y - 2) + C,
      at(x - 2, y - 1) + C, at(x - 1, y - 1) + B, at(x, y - 1) + A, at(x + 1, y - 1) + B, at(x + 2, y - 1) + C,
      at(x - 1, y) + A);
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; if (!d[i]) continue;
    let v = d[i];
    v = Math.min(v, at(x - 1, y + 2) + C, at(x + 1, y + 2) + C,
      at(x - 2, y + 1) + C, at(x - 1, y + 1) + B, at(x, y + 1) + A, at(x + 1, y + 1) + B, at(x + 2, y + 1) + C,
      at(x + 1, y) + A);
    d[i] = v;
  }
  return d;
}

// ---------------------------------------------------------------- thinning
// Zhang-Suen thinning (what skimage.skeletonize uses for 2-D), via lookup tables
// over the 8-neighbour code. Pixels on the image border are never deleted.
const ZS = [0, 1].map((pass) => {
  const lut = new Uint8Array(256);
  for (let c = 0; c < 256; c++) {
    // bit order: p2 N, p3 NE, p4 E, p5 SE, p6 S, p7 SW, p8 W, p9 NW
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (c >> k) & 1);
    const [p2, p3, p4, p5, p6, p7, p8, p9] = p;
    const B = p.reduce((x, y) => x + y, 0);
    let A = 0;
    for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
    const ok = B >= 2 && B <= 6 && A === 1 &&
      (pass === 0 ? !(p2 && p4 && p6) && !(p4 && p6 && p8) : !(p2 && p4 && p8) && !(p2 && p6 && p8));
    lut[c] = ok ? 1 : 0;
  }
  return lut;
});
export function skeletonize(m, w, h) {
  const s = m.slice();
  let n = 0, list = new Int32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (s[y * w + x]) list[n++] = y * w + x;
  const del = new Int32Array(n);
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const lut = ZS[pass];
      let nd = 0;
      for (let k = 0; k < n; k++) {
        const i = list[k];
        const c = s[i - w] | (s[i - w + 1] << 1) | (s[i + 1] << 2) | (s[i + w + 1] << 3) |
          (s[i + w] << 4) | (s[i + w - 1] << 5) | (s[i - 1] << 6) | (s[i - w - 1] << 7);
        if (lut[c]) del[nd++] = i;
      }
      if (nd) { changed = true; for (let k = 0; k < nd; k++) s[del[k]] = 0; }
    }
    let j = 0;
    for (let k = 0; k < n; k++) if (s[list[k]]) list[j++] = list[k];
    n = j;
  }
  return s;
}

// ---------------------------------------------------------------- smoothing
// scipy Gaussian kernel (truncate = 4).
export function gaussKernel(sigma) {
  const r = Math.floor(4 * sigma + 0.5), k = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-0.5 * (i * i) / (sigma * sigma)); sum += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return { k, r };
}
// scipy index modes
export const reflect = (i, n) => {
  if (n === 1) return 0;
  const p = 2 * n;
  i = ((i % p) + p) % p;
  return i < n ? i : p - 1 - i;
};
export const nearest = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i);

// gaussian_filter1d(mode='nearest') on a plain array
export function gauss1d(a, sigma) {
  const { k, r } = gaussKernel(sigma), n = a.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += k[j + r] * a[nearest(i + j, n)];
    out[i] = s;
  }
  return out;
}

// gaussian_filter(field, sigma, mode='reflect') evaluated on a window [x0,x1)x[y0,y1)
// of a full-size field given by value(x, y). Returns a sampler grid for that window.
export function blurWindow(value, W, H, sigma, x0, y0, x1, y1) {
  const { k, r } = gaussKernel(sigma);
  const ww = x1 - x0, wh = y1 - y0, eh = wh + 2 * r;
  const tmp = new Float64Array(ww * eh);   // rows y0-r .. y1+r, blurred along x
  for (let yy = 0; yy < eh; yy++) {
    const y = reflect(y0 - r + yy, H);
    for (let xx = 0; xx < ww; xx++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += k[j + r] * value(reflect(x0 + xx + j, W), y);
      tmp[yy * ww + xx] = s;
    }
  }
  const out = new Float32Array(ww * wh);
  for (let yy = 0; yy < wh; yy++) for (let xx = 0; xx < ww; xx++) {
    let s = 0;
    for (let j = 0; j <= 2 * r; j++) s += k[j] * tmp[(yy + j) * ww + xx];
    out[yy * ww + xx] = s;
  }
  return { data: out, x0, y0, w: ww, h: wh };
}

// map_coordinates(order=1, mode='constant', cval=0) on a full grid or a window.
export function bilinear(g, x, y) {
  const { data, w, h } = g, ox = g.x0 || 0, oy = g.y0 || 0;
  x -= ox; y -= oy;
  const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf;
  const v = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : data[yy * w + xx]);
  return (1 - fy) * ((1 - fx) * v(xf, yf) + fx * v(xf + 1, yf)) + fy * ((1 - fx) * v(xf, yf + 1) + fx * v(xf + 1, yf + 1));
}

// Lazily blurred binary mask (gaussian sigma, reflect), sampled bilinearly.
export function softMask(m, w, h, sigma) {
  const { k, r } = gaussKernel(sigma), cache = new Map();
  const at = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0;
    const key = y * w + x;
    let v = cache.get(key);
    if (v !== undefined) return v;
    v = 0;
    for (let j = -r; j <= r; j++) {
      const yy = reflect(y + j, h) * w;
      let row = 0;
      for (let i = -r; i <= r; i++) row += k[i + r] * m[yy + reflect(x + i, w)];
      v += k[j + r] * row;
    }
    cache.set(key, v);
    return v;
  };
  return (x, y) => {
    const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf;
    return (1 - fy) * ((1 - fx) * at(xf, yf) + fx * at(xf + 1, yf)) + fy * ((1 - fx) * at(xf, yf + 1) + fx * at(xf + 1, yf + 1));
  };
}

// numpy-style percentile (linear interpolation)
export function percentile(a, q) {
  const s = Float64Array.from(a).sort(), pos = (q / 100) * (s.length - 1), i = Math.floor(pos);
  return i + 1 < s.length ? s[i] + (pos - i) * (s[i + 1] - s[i]) : s[i];
}

// Crop a mask to a window; and paste back.
export function crop(m, w, x0, y0, x1, y1) {
  const cw = x1 - x0, ch = y1 - y0, out = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) out.set(m.subarray((y0 + y) * w + x0, (y0 + y) * w + x1), y * cw);
  return out;
}
