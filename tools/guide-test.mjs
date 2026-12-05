// Live-guide test: run the preview analyser on the four test photos (shrunk to
// preview size) and check the checks and instructions the guide gives.
// Run: python3 tools/dump_raw.py (once), then node tools/guide-test.mjs
import { readFileSync } from 'node:fs';
import { analyzeFrame } from '../docs/js/live.js';
import { evaluate, MIN_SPREAD } from '../docs/js/guide.js';

const ref = JSON.parse(readFileSync('testdata/raw/reference.json', 'utf8'));
const LEVEL = { gx: 0, gy: 0.02, gz: 1, tiltDeg: 1.1 };
const TILTED = { gx: 0, gy: 0.12, gz: 0.99, tiltDeg: 6.9 };
let fail = 0;
const check = (name, ok, detail = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

// box-filter a raw RGB photo down to preview size (RGBA, like a canvas frame)
function preview(k, r, s = 8.5) {
  const src = readFileSync(`testdata/raw/${k}.rgb`), W = r.w, H = r.h;
  const w = Math.round(W / s), h = Math.round(H / s), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let R = 0, G = 0, B = 0, n = 0;
    for (let yy = Math.floor(y * s); yy < Math.min(H, Math.floor((y + 1) * s)); yy++)
      for (let xx = Math.floor(x * s); xx < Math.min(W, Math.floor((x + 1) * s)); xx++) { const o = (yy * W + xx) * 3; R += src[o]; G += src[o + 1]; B += src[o + 2]; n++; }
    const o = (y * w + x) * 4; data[o] = R / n; data[o + 1] = G / n; data[o + 2] = B / n; data[o + 3] = 255;
  }
  return { data, width: w, height: h };
}

for (const [k, r] of Object.entries(ref)) {
  const a = analyzeFrame(preview(k, r));
  const ev = evaluate(a, LEVEL);
  check(`photo ${k}: level and framed → all green, "Hold still"`, ev.allOk && ev.tip.kind === 'good',
    `${ev.nOk}/4, spread ${(ev.spread * 100).toFixed(0)}%, tip "${ev.tip.title}"`);
  check(`photo ${k}: tilted → "Tilt the top of the phone down"`, evaluate(a, TILTED).tip.title === 'Tilt the top of the phone down');

  // keep only the 3 clear pennies closest together: the guide must ask to spread them
  const clear = a.coins.filter((c) => c.clear);
  let best = null;
  for (let i = 0; i < clear.length; i++) for (let j = i + 1; j < clear.length; j++) for (let m = j + 1; m < clear.length; m++) {
    const t = [clear[i], clear[j], clear[m]];
    const area = Math.abs((t[1].x - t[0].x) * (t[2].y - t[0].y) - (t[2].x - t[0].x) * (t[1].y - t[0].y)) / 2;
    if (!best || area < best.area) best = { t, area };
  }
  const bunched = evaluate({ ...a, coins: best.t }, LEVEL);
  check(`photo ${k}: 3 bunched pennies → "Spread the pennies out", no auto-capture`,
    bunched.bunched && !bunched.allOk && bunched.tip.title === 'Spread the pennies out',
    `spread ${(bunched.spread * 100).toFixed(1)}% < ${MIN_SPREAD * 100}%`);
}
process.exit(fail ? 1 : 0);
