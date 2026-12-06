// Unroll: straighten her body into a flat strip of her real skin.
// Walks the traced spine and samples the photo straight across her body at each
// step. Columns are spaced evenly in real millimetres (the same 3-D geometry as
// the length), so the strip lies true against a ruler: strip width = her length.
// (Demo branch only: the "looks like a dead snake" version, kept for the video.)
import { gauss1d } from './imgproc.js';
import { camera, lengthMM, adjustSpine, arclen } from './engine.js';

export const STRIP_PX_PER_MM = 2;

// img: { data, width, height, channels }; result: one photo's measure() result;
// adj: the user's moved ends, if any. Returns RGBA pixels plus what the reveal
// needs to place each column back on the photo.
export function unroll(img, result, adj = null, ppm = STRIP_PX_PER_MM) {
  const { spine, radiusPx } = adj ? adjustSpine(result.spine, result.radiusPx, adj.nose, adj.tail) : result;
  const n = spine.length;
  const cam = camera(result.width, result.height, result.focalPx);
  const { L, cum } = lengthMM(cam, result.plane, spine, radiusPx);

  // Directions across the body come from a smoother copy of the spine, so the
  // cross-cuts don't fan out and cross each other on the inside of a bend.
  const rMed = [...radiusPx].sort((a, b) => a - b)[n >> 1];
  const sig = Math.max(4, rMed);
  const sx = gauss1d(spine.map((p) => p[0]), sig), sy = gauss1d(spine.map((p) => p[1]), sig);
  const pa = arclen(spine);
  const pxPerMM = gauss1d(Array.from(cum, (_, i) => {
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
    return (pa[b] - pa[a]) / Math.max(1e-6, cum[b] - cum[a]);
  }), 8);
  // Her half-width, with sudden bulges capped: a penny touching her can merge into
  // her outline, and would otherwise show as a copper bump on the strip.
  const rawHalf = Array.from(radiusPx, (r, i) => r / pxPerMM[i]);
  // (window spans well over a penny's width; every 4th point is plenty for a median)
  const win = Math.round(8 * rMed);
  const capped = rawHalf.map((v, i) => {
    const w = [];
    for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j += 4) w.push(rawHalf[j]);
    w.sort((a, b) => a - b);
    return Math.min(v, 1.06 * w[w.length >> 1]);
  });
  const halfMM = gauss1d(capped, 3);

  const W = Math.max(1, Math.round(L * ppm));
  const H = Math.ceil(2 * Math.max(...halfMM) * 1.08 * ppm) | 1;
  const out = new Uint8ClampedArray(W * H * 4);
  const cols = new Array(W);                   // per column: photo point, direction, px/mm
  const { data, width: iw, height: ih } = img, ch = img.channels || 4;

  let i = 0;
  for (let c = 0; c < W; c++) {
    const s = ((c + 0.5) / W) * L;             // mm from the nose
    while (i < n - 2 && cum[i + 1] < s) i++;
    const f = Math.min(1, Math.max(0, (s - cum[i]) / Math.max(1e-9, cum[i + 1] - cum[i])));
    const lerp = (a) => a[i] + f * (a[i + 1] - a[i]);
    const x = spine[i][0] + f * (spine[i + 1][0] - spine[i][0]);
    const y = spine[i][1] + f * (spine[i + 1][1] - spine[i][1]);
    const j0 = Math.max(0, i - 2), j1 = Math.min(n - 1, i + 3);
    let tx = sx[j1] - sx[j0], ty = sy[j1] - sy[j0];
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const k = lerp(pxPerMM), hw = lerp(halfMM);
    cols[c] = { x, y, tx, ty, k };
    for (let r = 0; r < H; r++) {
      const t = (r + 0.5 - H / 2) / ppm;        // mm across the body (+ = her right side)
      const a = Math.min(1, Math.max(0, (hw - Math.abs(t)) * ppm + 0.5));
      if (a <= 0) continue;
      const px = x - ty * t * k, py = y + tx * t * k;
      const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
      if (x0 < 0 || y0 < 0 || x0 + 1 >= iw || y0 + 1 >= ih) continue;
      const o00 = (y0 * iw + x0) * ch, o10 = o00 + ch, o01 = o00 + iw * ch, o11 = o01 + ch;
      const o = (r * W + c) * 4;
      for (let q = 0; q < 3; q++)
        out[o + q] = (1 - fy) * ((1 - fx) * data[o00 + q] + fx * data[o10 + q]) + fy * ((1 - fx) * data[o01 + q] + fx * data[o11 + q]);
      out[o + 3] = a * 255;
    }
  }
  return { data: out, width: W, height: H, ppm, lengthMM: L, cols };
}
