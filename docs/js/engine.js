// The measuring engine: pennies -> tilted tray plane -> snake outline -> spine ->
// 3-D length. A line-by-line port of reference/python (coins.py, spine.py), which
// was validated on four real photos (leave-one-penny-out RMS 1.8%).
//
// Geometry: pinhole camera at the origin looking down +Z. Pixel (x, y) maps to the
// ray r = ((x-cx)/f, (y-cy)/f, 1). A plane n.X = d is hit at X = d * r / (n.r).
import * as ip from './imgproc.js';

export const PENNY_D_MM = 19.05;
export const PENNY_R_MM = PENNY_D_MM / 2;
export const PENNY_THICK_MM = 1.52;
// Pixel 10 Pro main camera: 24 mm-equivalent lens across the full 4:3 frame.
export const focalPx = (w, h, eq35 = 24) => (eq35 / 43.267) * Math.hypot(w, h);

const RECT7 = ip.rectRows(7), RECT11 = ip.rectRows(11), ELL7 = ip.ellipseRows(7);

// ---------------------------------------------------------------- pixel classes
function classifyImage(img) {
  const { data, width: w, height: h } = img, ch = img.channels || 4;
  const copper = new Uint8Array(w * h), snake = new Uint8Array(w * h), tray = new Uint8Array(w * h), off = new Uint8Array(w * h);
  for (let i = 0, o = 0; i < w * h; i++, o += ch) {
    const c = ip.classify(data[o], data[o + 1], data[o + 2]);
    copper[i] = c & 1; snake[i] = (c >> 1) & 1; tray[i] = (c >> 2) & 1; off[i] = c >> 3;
  }
  // only what lies on the tray counts as snake
  const hull = ip.hullMask(ip.open(tray, w, h, RECT7), w, h);
  for (let i = 0; i < w * h; i++) { snake[i] &= hull[i]; off[i] &= hull[i]; }
  return { copper, snake, off };
}

// ---------------------------------------------------------------- pennies
// Penny area limits were set on 4080x3072 photos (radius ~50-138 px); they scale
// with resolution so a smaller photo still works.
const REF_PIXELS = 4080 * 3072;
function coinCandidates(copper, w, h) {
  let m = ip.open(copper, w, h, RECT7);
  m = ip.close(m, w, h, RECT11);
  const k2 = (w * h) / REF_PIXELS, aMin = 8000 * k2, aMax = 60000 * k2;
  const L = ip.label8(m, w, h), out = [];
  for (let k = 1; k <= L.n; k++) {
    if (L.area[k] < aMin || L.area[k] > aMax * 1.2) continue;   // pixel area brackets contour area
    const pts = ip.traceContour((i) => L.lab[i] === k, w, h, L.first[k]);
    const a = ip.contourArea(pts);
    if (a < aMin || a > aMax) continue;
    const per = ip.arcLengthClosed(pts);
    const mec = ip.minEnclosingCircle(pts);
    out.push({ x: mec.x, y: mec.y, r: Math.sqrt(a / Math.PI), circ: (4 * Math.PI * a) / (per * per),
      area_ratio: a / (Math.PI * mec.r * mec.r) });
  }
  return out;
}

// Share of green, G/(R+G+B+3), blurred (sigma 1): a coin's shadow darkens the tray but
// leaves this share unchanged, so shadows can't pull the edge outward.
function greenWindow(img, x0, y0, x1, y1) {
  const { data, width: w, height: h } = img, ch = img.channels || 4;
  const val = (x, y) => {
    const o = (y * w + x) * ch;
    return data[o + 1] / (data[o] + data[o + 1] + data[o + 2] + 3);
  };
  return ip.blurWindow(val, w, h, 1.0, x0, y0, x1, y1);
}

function subpixelEdges(img, coin, nRays = 360) {
  const { x: cx, y: cy, r: r0 } = coin;
  const pad = 3, W = img.width, H = img.height;
  const x0 = Math.max(0, Math.floor(cx - 1.4 * r0) - pad), x1 = Math.min(W, Math.ceil(cx + 1.4 * r0) + pad);
  const y0 = Math.max(0, Math.floor(cy - 1.4 * r0) - pad), y1 = Math.min(H, Math.ceil(cy + 1.4 * r0) + pad);
  const g = greenWindow(img, x0, y0, x1, y1);
  const t = [];
  for (let i = 0, n = Math.ceil((0.8 * r0) / 0.25); i < n; i++) t.push(0.6 * r0 + i * 0.25);
  const n = t.length, pts = [];
  const prof = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < nRays; i++) {
    const a = (2 * Math.PI * i) / nRays, ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j < n; j++) prof[j] = ip.bilinear(g, cx + ca * t[j], cy + sa * t[j]);
    d[0] = prof[1] - prof[0]; d[n - 1] = prof[n - 1] - prof[n - 2];
    for (let j = 1; j < n - 1; j++) d[j] = (prof[j + 1] - prof[j - 1]) / 2;
    let k = 0;
    for (let j = 1; j < n; j++) if (d[j] > d[k]) k = j;
    if (k < 2 || k > n - 3) continue;
    let outside = 0, inside = 0;
    for (let j = 0; j < 8; j++) { outside += prof[n - 8 + j]; inside += prof[j]; }
    outside /= 8; inside /= 8;
    if (outside < 0.44 || inside > 0.40) continue;   // outside must be clear tray, inside copper
    const ya = d[k - 1], yb = d[k], yc = d[k + 1], den = ya - 2 * yb + yc;
    const off = den !== 0 ? (0.5 * (ya - yc)) / den : 0;
    const tk = t[k] + off * 0.25;
    pts.push([cx + tk * ca, cy + tk * sa]);
  }
  return pts;
}

const isRound = (c) => c.circ >= 0.75 && c.area_ratio >= 0.8;   // not an overlapping pair or a half-hidden coin
// A shiny penny reflects the light and isn't copper-coloured in the photo, so also
// look for round things that simply aren't tray-green.
function shinyCandidates(off, w, h, copperOnes) {
  return coinCandidates(off, w, h).filter((c) => isRound(c)
    && !copperOnes.some((k) => isRound(k) && Math.hypot(k.x - c.x, k.y - c.y) < c.r));
}
// Pennies are all one size: drop anything far from the typical one.
function pennySized(coins) {
  const rs = coins.map((c) => c.r).sort((a, b) => a - b), typ = rs[rs.length >> 1];
  return coins.filter((c) => c.r > 0.75 * typ && c.r < 1.33 * typ);
}

export function findPennies(img, candidates) {
  const coins = [];
  for (const c of candidates) {
    if (!isRound(c)) continue;
    const edge = subpixelEdges(img, c);
    if (edge.length < 200) continue;                      // most of the rim must border clear tray
    coins.push({ ...c, edge });
  }
  return coins;
}

// ---------------------------------------------------------------- camera & plane
export function camera(w, h, f) { return { w, h, f, cx: (w - 1) / 2, cy: (h - 1) / 2 }; }
const ray = (cam, x, y) => [(x - cam.cx) / cam.f, (y - cam.cy) / cam.f, 1];
export function planeNormal(tx, ty) { const L = Math.hypot(tx, ty, 1); return [tx / L, ty / L, 1 / L]; }
function backproject(cam, x, y, n, d) {
  const r = ray(cam, x, y), s = d / (r[0] * n[0] + r[1] * n[1] + r[2] * n[2]);
  return [r[0] * s, r[1] * s, r[2] * s];
}

// Keep rim points facing away from the image centre: there the rim seen is the
// coin's top face, not its side wall.
function outwardHalf(cam, coin) {
  let rx = coin.x - cam.cx, ry = coin.y - cam.cy;
  const nr = Math.hypot(rx, ry);
  if (nr < 1e-6) return coin.edge;
  rx /= nr; ry /= nr;
  return coin.edge.filter(([x, y]) => {
    const dx = x - coin.x, dy = y - coin.y, L = Math.hypot(dx, dy);
    return (dx * rx + dy * ry) / L > -0.1;
  });
}

// Solve a small dense linear system (Gaussian elimination, partial pivoting).
function solveLinear(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-300) return null;
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// Robust (soft-L1, scale 0.1 mm) Levenberg-Marquardt: the same objective scipy's
// least_squares(loss='soft_l1', f_scale=0.1) minimises.
function robustLM(resid, x0, fScale = 0.1, maxIter = 200) {
  const cost = (r) => r.reduce((s, v) => s + 2 * fScale * fScale * (Math.sqrt(1 + (v / fScale) ** 2) - 1), 0);
  let x = x0.slice(), r = resid(x), c = cost(r), lambda = 1e-3;
  const np = x.length;
  for (let it = 0; it < maxIter; it++) {
    const J = [];
    for (let j = 0; j < np; j++) {
      const h = 1e-6 * Math.max(1, Math.abs(x[j]));
      const xp = x.slice(), xm = x.slice(); xp[j] += h; xm[j] -= h;
      const rp = resid(xp), rm = resid(xm);
      J.push(rp.map((v, i) => (v - rm[i]) / (2 * h)));
    }
    const w = r.map((v) => 1 / Math.sqrt(1 + (v / fScale) ** 2));
    const A = Array.from({ length: np }, () => new Array(np).fill(0)), g = new Array(np).fill(0);
    for (let i = 0; i < r.length; i++) {
      for (let a = 0; a < np; a++) {
        const ja = J[a][i] * w[i];
        if (ja === 0) continue;
        g[a] -= ja * r[i];
        for (let b = a; b < np; b++) A[a][b] += ja * J[b][i];
      }
    }
    for (let a = 0; a < np; a++) for (let b = 0; b < a; b++) A[a][b] = A[b][a];
    let improved = false;
    for (let tries = 0; tries < 20; tries++) {
      const Ad = A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)));
      const dx = solveLinear(Ad, g);
      if (!dx) { lambda *= 10; continue; }
      const xn = x.map((v, i) => v + dx[i]), rn = resid(xn), cn = cost(rn);
      if (cn < c) {
        const rel = (c - cn) / c, step = Math.hypot(...dx);
        x = xn; r = rn; c = cn; lambda = Math.max(lambda / 10, 1e-12); improved = true;
        if (rel < 1e-14 || step < 1e-11) return { x, r };
        break;
      }
      lambda *= 10;
    }
    if (!improved) break;
  }
  return { x, r };
}

export function solvePlane(cam, coins) {
  const edges = coins.map((c) => outwardHalf(cam, c));
  const rMean = coins.reduce((s, c) => s + c.r, 0) / coins.length;
  const x0 = [0, 0, (cam.f * PENNY_R_MM) / rMean];
  for (const c of coins) x0.push(c.x, c.y);
  const resid = (p) => {
    const n = planeNormal(p[0], p[1]), d = p[2], out = [];
    edges.forEach((e, i) => {
      const C = backproject(cam, p[3 + 2 * i], p[4 + 2 * i], n, d);
      for (const [x, y] of e) {
        const P = backproject(cam, x, y, n, d);
        out.push(Math.hypot(P[0] - C[0], P[1] - C[1], P[2] - C[2]) - PENNY_R_MM);
      }
    });
    return out;
  };
  const { x, r } = robustLM(resid, x0);
  const n = planeNormal(x[0], x[1]);
  let k = 0;
  const perCoin = edges.map((e) => { const s = r.slice(k, k + e.length); k += e.length; return ip.percentile(s, 50); });
  return {
    n, d: x[2],
    tiltDeg: (Math.acos(n[2]) * 180) / Math.PI,
    rmsMM: Math.sqrt(r.reduce((s, v) => s + v * v, 0) / r.length),
    coinRadiusErrMM: perCoin,
  };
}

// ---------------------------------------------------------------- snake outline
function bbox(m, w, h, pad) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  return { x0: Math.max(0, x0 - pad), y0: Math.max(0, y0 - pad), x1: Math.min(w, x1 + pad + 1), y1: Math.min(h, y1 + pad + 1) };
}

function fillCircle(m, w, h, cx, cy, r) {
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
    for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) m[y * w + x] = 0;
}

// Returns the snake mask cropped to its bounding box (with padding), plus the offset.
export function snakeMask(snakePx, candidates, w, h) {
  const m = snakePx.slice();
  // remove round coins (only round blobs, so her orange head is never cut)
  for (const c of candidates)
    if (c.circ > 0.6 && c.area_ratio > 0.7) fillCircle(m, w, h, Math.trunc(c.x), Math.trunc(c.y), Math.trunc(c.r * 1.12));
  const o = ip.open(m, w, h, ELL7);
  const L = ip.label8(o, w, h);
  if (L.n === 0) return null;
  let big = 1;
  for (let k = 2; k <= L.n; k++) if (L.area[k] > L.area[big]) big = k;
  const one = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) one[i] = L.lab[i] === big ? 1 : 0;
  const filled = ip.fillHoles(one, w, h);
  const bb = bbox(filled, w, h, 24);
  const cw = bb.x1 - bb.x0, chh = bb.y1 - bb.y0;
  return { mask: ip.crop(filled, w, bb.x0, bb.y0, bb.x1, bb.y1), w: cw, h: chh, ox: bb.x0, oy: bb.y0,
    touchesEdge: bb.x0 === 0 || bb.y0 === 0 || bb.x1 === w || bb.y1 === h, areaPx: L.area[big] };
}

// ---------------------------------------------------------------- spine
function longestSkeletonPath(mask, w, h) {
  const sk = ip.skeletonize(mask, w, h);
  const idx = new Int32Array(w * h).fill(-1), xs = [], ys = [];
  for (let i = 0; i < w * h; i++) if (sk[i]) { idx[i] = xs.length; xs.push(i % w); ys.push((i / w) | 0); }
  const N = xs.length;
  const nbrs = (u, cb) => {
    const x = xs[u], y = ys[u];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = idx[yy * w + xx];
      if (j >= 0) cb(j, dx && dy ? Math.SQRT2 : 1);
    }
  };
  const dijkstra = (src) => {
    const dist = new Float64Array(N).fill(Infinity), pred = new Int32Array(N).fill(-1);
    const heap = [[0, src]]; dist[src] = 0;
    const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [du, u] = pop();
      if (du > dist[u]) continue;
      nbrs(u, (v, wgt) => { if (du + wgt < dist[v]) { dist[v] = du + wgt; pred[v] = u; push([dist[v], v]); } });
    }
    return { dist, pred };
  };
  const argmaxFinite = (d) => { let k = 0, best = -1; for (let i = 0; i < d.length; i++) { const v = isFinite(d[i]) ? d[i] : -1; if (v > best) { best = v; k = i; } } return k; };
  const a = argmaxFinite(dijkstra(0).dist);
  const { dist, pred } = dijkstra(a);
  const b = argmaxFinite(dist);
  const path = [b];
  while (path[path.length - 1] !== a) path.push(pred[path[path.length - 1]]);
  path.reverse();
  return path.map((u) => [xs[u], ys[u]]);
}

export function arclen(p) {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return s;
}
function interp(t, s, v) {   // numpy.interp for increasing s; t increasing
  const out = new Float64Array(t.length);
  let j = 0;
  for (let i = 0; i < t.length; i++) {
    while (j < s.length - 2 && s[j + 1] < t[i]) j++;
    const ds = s[j + 1] - s[j];
    out[i] = ds > 0 ? v[j] + ((t[i] - s[j]) / ds) * (v[j + 1] - v[j]) : v[j];
  }
  return out;
}
export function resample(p, step = 1) {
  const s = arclen(p), t = [];
  for (let i = 0, n = Math.ceil(s[s.length - 1] / step); i < n; i++) t.push(i * step);
  const x = interp(t, s, p.map((q) => q[0])), y = interp(t, s, p.map((q) => q[1]));
  return t.map((_, i) => [x[i], y[i]]);
}
const searchsorted = (s, v) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < v) lo = m + 1; else hi = m; } return lo; };
const sampleGrid = (g, p) => ip.bilinear(g, p[0], p[1]);

// Skeletons stop about one body-radius short of a rounded end. Trim the ragged
// last radius, take the body's direction just before it, and walk outward to the
// sub-pixel outline (0.5 crossing of the blurred mask).
function extendToTip(p, dt, soft, trim = 1.0) {
  const s = arclen(p), L = s[s.length - 1];
  let R = Math.max(sampleGrid(dt, p[p.length - 1]), 3);
  const kIn = Math.min(searchsorted(s, L - 2 * R), p.length - 1);
  R = Math.max(sampleGrid(dt, p[kIn]), 3);
  let kTrim = Math.max(searchsorted(s, L - trim * R), 1);
  kTrim = Math.min(kTrim, p.length - 1);
  const kDir = Math.min(Math.max(searchsorted(s, L - (trim + 2) * R), 0), kTrim - 1);
  const base = p[kTrim];
  let ux = base[0] - p[kDir][0], uy = base[1] - p[kDir][1];
  const un = Math.hypot(ux, uy); ux /= un; uy /= un;
  let prev = null, tip = null;
  for (let t = 0; t < 6 * R + 50; t += 0.25) {
    const q = [base[0] + t * ux, base[1] + t * uy], v = soft(q[0], q[1]);
    if (v < 0.5) {
      if (!prev) tip = base;
      else { const f = (prev.v - 0.5) / (prev.v - v); tip = [prev.q[0] + f * (q[0] - prev.q[0]), prev.q[1] + f * (q[1] - prev.q[1])]; }
      break;
    }
    prev = { q, v };
  }
  if (!tip) return { p, tip: null };
  const seg = [];
  for (let t = 0, D = Math.hypot(tip[0] - base[0], tip[1] - base[1]); t < D; t += 1) seg.push([base[0] + t * ux, base[1] + t * uy]);
  return { p: [...p.slice(0, kTrim), ...seg, tip], tip };
}

function endRadius(p, dt, n = 500) {
  return ip.percentile(p.slice(0, n).map((q) => sampleGrid(dt, q)), 90);
}

// p runs tail...head. The snout tip is the outline point farthest ahead of a neck
// point ~4 head-radii back (skeletons fork inside a wide head, so their ends can't
// be trusted). The outline used has thin protrusions (a flicking tongue) removed.
function snoutTip(p, contour, softO, R) {
  const s = arclen(p), L = s[s.length - 1];
  const kBase = searchsorted(s, L - 4 * R), kBack = searchsorted(s, L - 7 * R);
  const base = p[kBase];
  let ux = base[0] - p[kBack][0], uy = base[1] - p[kBack][1];
  const un = Math.hypot(ux, uy); ux /= un; uy /= un;
  let far = null, best = -1;
  for (const q of contour) {
    const rx = q[0] - base[0], ry = q[1] - base[1], dist = Math.hypot(rx, ry);
    if (dist < 8 * R && rx * ux + ry * uy > 0.5 * dist && dist > best) { best = dist; far = q; }
  }
  if (!far) return { p, tip: p[p.length - 1] };
  let vx = far[0] - base[0], vy = far[1] - base[1];
  const D = Math.hypot(vx, vy); vx /= D; vy /= D;
  let prev = null, tip = far;
  for (let t = 0; t < D + 20; t += 0.25) {
    const q = [base[0] + t * vx, base[1] + t * vy], v = softO(q[0], q[1]);
    if (v < 0.5 && prev) { const f = (prev.v - 0.5) / (prev.v - v); tip = [prev.q[0] + f * (q[0] - prev.q[0]), prev.q[1] + f * (q[1] - prev.q[1])]; break; }
    prev = { q, v };
  }
  const seg = [];
  for (let t = 0, Dt = Math.hypot(tip[0] - base[0], tip[1] - base[1]); t < Dt; t += 1) seg.push([base[0] + t * vx, base[1] + t * vy]);
  return { p: [...p.slice(0, kBase), ...seg, tip], tip };
}

export function traceSpine(sm, smoothPx = 6.0, tonguePx = 31) {
  const { mask, w, h, ox, oy } = sm;
  const raw = longestSkeletonPath(mask, w, h);
  const dt = { data: ip.chamfer5(mask, w, h), w, h };
  const soft = ip.softMask(mask, w, h, 1.0);
  const opened = ip.open(mask, w, h, ip.ellipseRows(tonguePx));
  const softO = ip.softMask(opened, w, h, 1.0);
  const OL = ip.label8(opened, w, h);
  let contour = [], bestA = -1;
  for (let k = 1; k <= OL.n; k++) {
    if (OL.area[k] < 50) continue;
    const c = ip.traceContour((i) => OL.lab[i] === k, w, h, OL.first[k]);
    const a = ip.contourArea(c);
    if (a > bestA) { bestA = a; contour = c; }
  }

  let p = resample(raw, 1);
  const sx = ip.gauss1d(p.map((q) => q[0]), smoothPx), sy = ip.gauss1d(p.map((q) => q[1]), smoothPx);
  p = p.map((_, i) => [sx[i], sy[i]]);
  if (endRadius(p, dt) > endRadius([...p].reverse(), dt)) p.reverse();   // now tail ... head
  const RHead = endRadius([...p].reverse(), dt);
  const head = snoutTip(p, contour, softO, RHead);
  const tail = extendToTip([...head.p].reverse(), dt, soft, 1.0);        // head ... tail
  p = resample(tail.p, 1);
  const radius = p.map((q) => sampleGrid(dt, q));
  const shift = (q) => [q[0] + ox, q[1] + oy];
  // her whole outline, thin tail tip included (the one above loses anything thinner than a tongue)
  const ML = ip.label8(mask, w, h);
  let whole = 1;
  for (let k = 2; k <= ML.n; k++) if (ML.area[k] > ML.area[whole]) whole = k;
  const body = ip.traceContour((i) => ML.lab[i] === whole, w, h, ML.first[whole]);
  return { spine: p.map(shift), radiusPx: radius, raw: raw.map(shift), RHead,
    outline: contour.map(shift), body: body.map(shift) };
}

// ---------------------------------------------------------------- length
// 3-D length of the spine. The fitted plane is the coins' top faces; the tray
// floor is one penny-thickness farther; the spine sits one body-radius above the
// floor (round cross-section) when height === 'round'.
export function lengthMM(cam, plane, spine, radiusPx, height = 'round') {
  const { n } = plane, dTray = plane.d + PENNY_THICK_MM;
  const rays = spine.map(([x, y]) => ray(cam, x, y));
  const rn = rays.map((r) => r[0] * n[0] + r[1] * n[1] + r[2] * n[2]);
  let hgt = new Float64Array(spine.length);
  if (height === 'round') {
    for (let it = 0; it < 3; it++) {
      const raw = rays.map((r, i) => (radiusPx[i] * ((dTray - hgt[i]) / rn[i])) / cam.f);
      hgt = ip.gauss1d(raw, 20);
    }
  }
  let L = 0, prev = null;
  const cum = new Float64Array(spine.length);     // mm along the body to each spine point
  for (let i = 0; i < spine.length; i++) {
    const s = (dTray - hgt[i]) / rn[i], X = [rays[i][0] * s, rays[i][1] * s, rays[i][2] * s];
    if (prev) L += Math.hypot(X[0] - prev[0], X[1] - prev[1], X[2] - prev[2]);
    cum[i] = L;
    prev = X;
  }
  return { L, cum, maxHeightMM: Math.max(...hgt) };
}

// Move the nose / tail ends to user-placed points: trim the spine to the nearest
// spine point, then join straight to the new end (extends or shortens).
export function adjustSpine(spine, radiusPx, nose, tail) {
  const nearestIdx = (q) => { let k = 0, b = Infinity; spine.forEach((s, i) => { const d = (s[0] - q[0]) ** 2 + (s[1] - q[1]) ** 2; if (d < b) { b = d; k = i; } }); return k; };
  let a = nose ? nearestIdx(nose) : 0, b = tail ? nearestIdx(tail) : spine.length - 1;
  if (a > b) [a, b] = [b, a];
  const p = [...(nose ? [nose] : []), ...spine.slice(a, b + 1), ...(tail ? [tail] : [])];
  const r = [...(nose ? [radiusPx[a]] : []), ...radiusPx.slice(a, b + 1), ...(tail ? [radiusPx[b]] : [])];
  return { spine: p, radiusPx: r };
}

// ---------------------------------------------------------------- one photo
export class MeasureError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export function measure(img, opts = {}) {
  const { width: w, height: h } = img;
  const f = opts.focalPx || focalPx(w, h);
  const cam = camera(w, h, f);
  const t0 = Date.now();
  const { copper, snake, off } = classifyImage(img);
  const candidates = coinCandidates(copper, w, h);
  let coins = findPennies(img, candidates);
  // too few, or bunched in one spot: bring in the shiny ones
  if (coins.length < 4 || pennyOutline(coins, w, h).spread < 0.10) {
    const shiny = findPennies(img, shinyCandidates(off, w, h, candidates));
    coins = pennySized([...coins, ...shiny]);
    candidates.push(...shiny.filter((c) => coins.includes(c)));   // so they aren't taken for part of her
  }
  if (coins.length < 3)
    throw new MeasureError('pennies', `Found ${coins.length} clear ${coins.length === 1 ? 'penny' : 'pennies'}. Need at least 3, flat and not touching her.`);
  const plane = solvePlane(cam, coins);
  // Pale and orange scales give the cleanest outline. If they're only part of the
  // animal (a dark or patterned one), take everything on the tray that isn't green.
  let sm = snakeMask(snake, candidates, w, h);
  const whole = snakeMask(off, candidates, w, h);
  if (whole && !whole.touchesEdge && whole.areaPx > 1.35 * (sm ? sm.areaPx : 0)) sm = whole;
  if (!sm || sm.areaPx < 20000 * ((w * h) / REF_PIXELS)) throw new MeasureError('snake', 'Couldn’t find her on the tray.');
  const sp = traceSpine(sm);
  const { L, maxHeightMM } = lengthMM(cam, plane, sp.spine, sp.radiusPx);
  return {
    lengthMM: L, maxHeightMM,
    width: w, height: h, focalPx: f,
    coins: coins.map(({ x, y, r, edge }) => ({ x, y, r, nEdge: edge.length })),
    plane: { n: plane.n, d: plane.d, tiltDeg: plane.tiltDeg, rmsMM: plane.rmsMM, coinRadiusErrMM: plane.coinRadiusErrMM },
    spine: sp.spine, radiusPx: sp.radiusPx, outline: sp.outline, body: sp.body,
    touchesEdge: sm.touchesEdge, ms: Date.now() - t0,
  };
}

// Recompute a photo's length after the user moves the nose / tail markers.
export function remeasure(result, nose, tail) {
  const cam = camera(result.width, result.height, result.focalPx);
  const a = adjustSpine(result.spine, result.radiusPx, nose, tail);
  return lengthMM(cam, result.plane, a.spine, a.radiusPx).L;
}

// ---------------------------------------------------------------- how sure
// The outline the pennies make, and the share of the photo inside it ("spread").
export function pennyOutline(coins, w, h) {
  const hull = ip.hull(coins.map((c) => [c.x, c.y]));
  return { hull, spread: coins.length >= 3 ? ip.polygonArea(hull) / (w * h) : 0 };
}

// Typical error from the pennies alone (the tilt solve), for one photo. Fitted to
// 138 penny subsets of the four test photos, re-solving the tilt with 3 to 5 of
// each photo's pennies: typical change = 0.020 in x pennies^-0.27 x spread^-0.79.
// Spread matters far more than count. Gives ~0.04 in for 6 pennies over 25% of
// the photo, ~0.24 in for 3 pennies bunched into 3%. Below 2% spread there was
// no data, so the estimate stops growing there (the guide flags it anyway).
export function pennyErrMM(nPennies, spread) {
  return 0.508 * nPennies ** -0.27 * Math.max(spread, 0.02) ** -0.79;
}
export const photoPennyErrMM = (r) => pennyErrMM(r.coins.length, pennyOutline(r.coins, r.width, r.height).spread);

// Her length also changes as she moves: across the four test photos (one session)
// it varied with a standard deviation of 3.5 mm (0.14 in).
const POSTURE_SD_MM = 3.5;
const Z90 = 1.645, TYPICAL_TO_SD = 1 / 0.674;   // "give or take" covers ~90%

// Several photos: median length. "Give or take" combines the pennies' error (the
// photos share one setup, so it doesn't average away) with her posture: the
// photos' own half-range when there are several, the expected spread for one.
// photos: [{ lengthMM, pennyErrMM }]
export function combine(photos) {
  const s = photos.map((p) => p.lengthMM).sort((a, b) => a - b), n = s.length;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const e = photos.map((p) => p.pennyErrMM).sort((a, b) => a - b);
  const pennies = Z90 * TYPICAL_TO_SD * e[Math.floor((n - 1) / 2)];
  const posture = n > 1 ? (s[n - 1] - s[0]) / 2 : Z90 * POSTURE_SD_MM;
  return { lengthMM: median, plusMinusMM: Math.hypot(pennies, posture), penniesMM: pennies, postureMM: posture, spreadMM: s[n - 1] - s[0], n };
}
