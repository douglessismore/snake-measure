// Live-guide test: run the preview analyser on the four test photos (shrunk to
// preview size) and check the checks and instructions the guide gives. Then the
// same checks on the measured full photos, and the margin of error.
// Run: python3 tools/dump_raw.py (once), then node tools/guide-test.mjs
import { readFileSync } from 'node:fs';
import { analyzeFrame } from '../docs/js/live.js';
import { evaluate, nextHold, photoChecks, MIN_SPREAD } from '../docs/js/guide.js';
import { measure, combine, photoPennyErrMM } from '../docs/js/engine.js';

const ref = JSON.parse(readFileSync('testdata/raw/reference.json', 'utf8'));
const LEVEL = { gx: 0, gy: 0.02, gz: 1, tiltDeg: 1.1 };
const TILTED = { gx: 0, gy: 0.12, gz: 0.99, tiltDeg: 6.9 };
let fail = 0;
const check = (name, ok, detail = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

// box-filter a raw RGB photo down to preview size (RGBA, like a canvas frame)
function preview(k, r, s = 8.5, src = readFileSync(`testdata/raw/${k}.rgb`)) {
  const W = r.w, H = r.h;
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

// auto-capture countdown: frames 80 ms apart, some of them not green
const secsToSnap = (isGood) => { let h = 0; for (let i = 0; i < 250; i++) { h = nextHold(h, isGood(i), 80); if (h >= 1) return (i * 80) / 1000; } return Infinity; };
check('auto-capture: steady green snaps in about a second', secsToSnap(() => true) < 1.1);
check('auto-capture: a flicker every few frames still snaps', secsToSnap((i) => i % 4 !== 0) < 3, `${secsToSnap((i) => i % 4 !== 0).toFixed(1)} s`);
check('auto-capture: mostly not green never snaps', secsToSnap((i) => i % 3 === 0) === Infinity);

// full photos: every check passes; the margin tightens with more photos and
// widens when the pennies are bunched
const IN = 25.4, photos = [];
for (const [k, r] of Object.entries(ref)) {
  const res = measure({ data: readFileSync(`testdata/raw/${k}.rgb`), width: r.w, height: r.h, channels: 3 });
  const checks = photoChecks(res);
  check(`photo ${k}: all photo checks pass`, checks.every((c) => c.ok), checks.filter((c) => !c.ok).map((c) => c.text).join('; '));
  photos.push({ lengthMM: res.lengthMM, pennyErrMM: photoPennyErrMM(res) });
  // keep the 3 pennies closest together
  const cs = res.coins;
  let best = null;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) for (let m = j + 1; m < cs.length; m++) {
    const t3 = [cs[i], cs[j], cs[m]], area = Math.abs((t3[1].x - t3[0].x) * (t3[2].y - t3[0].y) - (t3[2].x - t3[0].x) * (t3[1].y - t3[0].y));
    if (!best || area < best.area) best = { t3, area };
  }
  const bunched = { ...res, coins: best.t3 };
  const one = combine([photos.at(-1)]).plusMinusMM, worse = combine([{ lengthMM: res.lengthMM, pennyErrMM: photoPennyErrMM(bunched) }]).plusMinusMM;
  check(`photo ${k}: 3 bunched pennies → amber pennies check, wider margin`, !photoChecks(bunched)[0].ok && worse > 1.5 * one,
    `one photo ±${(one / IN).toFixed(2)} in, bunched ±${(worse / IN).toFixed(2)} in`);
}
const four = combine(photos), single = combine(photos.slice(0, 1));
check('4 photos → tighter margin than 1', four.plusMinusMM < single.plusMinusMM,
  `4 photos ±${(four.plusMinusMM / IN).toFixed(2)} in (pennies ${(four.penniesMM / IN).toFixed(2)}, posture ${(four.postureMM / IN).toFixed(2)}), 1 photo ±${(single.plusMinusMM / IN).toFixed(2)} in`);

// shiny pennies: the light bouncing off them turns copper into pale gold. Repaint
// every penny that way; the guide and the measurer must still find them.
for (const [k, r] of Object.entries(ref)) {
  const src = readFileSync(`testdata/raw/${k}.rgb`), plain = measure({ data: src, width: r.w, height: r.h, channels: 3 });

  for (const c of plain.coins) for (let y = Math.floor(c.y - c.r); y <= c.y + c.r; y++) for (let x = Math.floor(c.x - c.r); x <= c.x + c.r; x++) {
    if ((x - c.x) ** 2 + (y - c.y) ** 2 > c.r * c.r) continue;
    const o = (y * r.w + x) * 3;
    [235, 222, 185].forEach((v, i) => { src[o + i] = 0.15 * src[o + i] + 0.85 * v; });
  }
  const after = analyzeFrame(preview(k, r, 8.5, src)).coins.filter((c) => c.clear).length;
  check(`photo ${k}: shiny pennies → live guide still finds them`, after >= plain.coins.length, `${after} found, ${plain.coins.length} repainted`);
  let shiny = null, why = '';
  try { shiny = measure({ data: src, width: r.w, height: r.h, channels: 3 }); } catch (e) { why = e.message; }
  check(`photo ${k}: shiny pennies → same length`, shiny && Math.abs(shiny.lengthMM - plain.lengthMM) < 0.25 * IN,
    shiny ? `${(shiny.lengthMM / IN).toFixed(2)} vs ${(plain.lengthMM / IN).toFixed(2)} in, ${shiny.coins.length} pennies` : why);
}
process.exit(fail ? 1 : 0);
