// Golden test: the JS engine must reproduce the validated Python numbers on the
// four test photos. Run: python3 tools/dump_raw.py (once), then node tools/golden-test.mjs
import { readFileSync } from 'node:fs';
import { measure } from '../docs/js/engine.js';

const ref = JSON.parse(readFileSync('testdata/raw/reference.json', 'utf8'));
const TOL_IN = 0.02;
let fail = 0;
for (const [k, r] of Object.entries(ref)) {
  const data = readFileSync(`testdata/raw/${k}.rgb`);
  const img = { data, width: r.w, height: r.h, channels: 3 };
  const t0 = Date.now();
  const m = measure(img);
  const dIn = (m.lengthMM - r.lengthMM) / 25.4;
  const ok = Math.abs(dIn) <= TOL_IN;
  if (!ok) fail++;
  console.log(`photo ${k}: JS ${(m.lengthMM / 25.4).toFixed(3)} in vs Python ${(r.lengthMM / 25.4).toFixed(3)} in  (diff ${dIn >= 0 ? '+' : ''}${dIn.toFixed(3)})  ` +
    `coins ${m.coins.length}/${r.nCoins}  tilt ${m.plane.tiltDeg.toFixed(2)}/${r.tiltDeg.toFixed(2)}°  d ${m.plane.d.toFixed(1)}/${r.d.toFixed(1)}  ` +
    `head ${m.spine[0].map((v) => v.toFixed(0))}/${r.head.map((v) => v.toFixed(0))}  tail ${m.spine.at(-1).map((v) => v.toFixed(0))}/${r.tail.map((v) => v.toFixed(0))}  ` +
    `${Date.now() - t0} ms  ${ok ? 'PASS' : 'FAIL'}`);
}
process.exit(fail ? 1 : 0);
