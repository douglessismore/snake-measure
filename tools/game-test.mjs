// Rules of "Feed her pennies". Run: node tools/game-test.mjs
import { createGame, PENNY_IN } from '../docs/js/game.js';

let fail = 0;
const check = (name, ok, detail = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const seeded = (s) => () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
const make = (o = {}) => createGame({ w: 372, h: 560, startIn: 20, rand: seeded(7), ...o });
const run = (g, secs, steer) => { for (let t = 0; t < secs && !g.over; t += 1 / 60) { steer?.(g, t); g.tick(1 / 60); } };

{ const g = make(), xs = g.trail.map((p) => p[0]), ys = g.trail.map((p) => p[1]);
  check('starts at her measured length', g.inches() === 20);
  check('starts fully on the tray', Math.min(...xs) > 10 && Math.max(...xs) < 362 && Math.min(...ys) > 10 && Math.max(...ys) < 550); }
{ const g = make(); run(g, 20); check('reaching the rim ends the round', g.over === 'rim'); }
{ const g = make(); g.lengthPx = 400; run(g, 20, (q) => { q.pennies = []; q.steer(q.heading + 1.5); }); check('biting herself ends the round', g.over === 'self', g.over); }
{ const g = make(); run(g, 1.2, (q) => q.steer(Math.PI / 2)); check('turning right around is safe', !g.over || g.over === null, String(g.over)); }
{ const g = make(); const [x, y] = g.head(), len = g.lengthPx, v = g.speed(); let told = 0; g.onEat = () => told++;
  g.pennies[0] = { x, y: y - 40, face: 0 }; run(g, 0.5);
  check('a penny adds 3/4 inch', g.eaten === 1 && g.inches() === 20 + PENNY_IN && told === 1);
  check('she gets longer and faster', g.lengthPx > len && g.speed() > v);
  check('the penny is replaced', g.pennies.length === 3); }
{ let bad = 0; for (let s = 1; s <= 300; s++) { const g = make({ rand: seeded(s) });
    for (const p of g.pennies) { const d = Math.min(...g.trail.map((q) => Math.hypot(q[0] - p.x, q[1] - p.y)));
      if (p.x < 20 || p.y < 20 || p.x > 352 || p.y > 540 || d < g.pennyR + g.bodyW / 2) bad++; } }
  check('pennies land on the tray, clear of her (300 rounds)', bad === 0, `${bad} bad`); }
{ const g = make(); const y0 = g.head()[1]; g.tick(30); check('a long pause does not make her jump', y0 - g.head()[1] < 20); }
{ // a simple player that chases the nearest penny, steering off the rim
  let total = 0; for (let s = 1; s <= 20; s++) { const g = make({ rand: seeded(s * 31) });
    run(g, 60, (q) => { const [x, y] = q.head(); const p = [...q.pennies].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]; q.steer(Math.atan2(p.y - y, p.x - x)); });
    total += g.eaten; }
  check('playable: a naive player eats a few pennies a round', total / 20 >= 4, `${(total / 20).toFixed(1)} on average`); }
console.log(fail ? `${fail} FAILED` : 'all passed');
process.exit(fail ? 1 : 0);
