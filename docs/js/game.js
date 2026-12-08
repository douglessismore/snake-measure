// The snake game: the rules, with no drawing, so they can be tested without a
// screen. She glides freely and steers toward a heading; her body follows the exact
// path her head took. Each penny adds its own width, 3/4 inch, to her real length.
// Touching the tray's rim or her own body ends the round.
export const PENNY_IN = 0.75;
const STEP = 2;                       // px moved per simulation step = spacing of trail points
const TURN_R = 26;                    // px, tightest turn
const SLITHER = 0.55, SLITHER_PX = 19; // sway either side of her heading (radians), and how far apart the sways are
const SPEED0 = 105, SPEED_UP = 1.025, SPEED_MAX = 210;   // px/s; faster with each penny
const PENNIES = 3;                    // on the tray at once

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// w, h: tray size in px. girth: her width ÷ her length. startIn: her measured length.
export function createGame({ w, h, girth = 0.05, pennyR = 13, startIn, rand = Math.random }) {
  const startPx = Math.min(480, 0.72 * h), pxPerIn = startPx / startIn;
  // trail: where her head has been, oldest first; the head is the last point.
  // Starts as a lazy S below the middle of the tray, heading up.
  const trail = [[0, 0]];
  const n0 = Math.round(startPx / STEP);
  for (let i = 1; i <= n0; i++) {
    const a = -Math.PI / 2 + (0.4 + 0.8 * Math.min(1, ((n0 - i) * STEP) / 200)) * Math.sin(((i - n0) * STEP) / 34), [x, y] = trail[i - 1];
    trail.push([x + Math.cos(a) * STEP, y + Math.sin(a) * STEP]);
  }
  const dx = w / 2 - trail[n0][0], dy = h * 0.24 - trail[n0][1];
  for (const p of trail) { p[0] += dx; p[1] += dy; }

  const g = { w, h, pennyR, trail, heading: -Math.PI / 2, target: -Math.PI / 2, lengthPx: startPx, eaten: 0, over: null, pennies: [], acc: 0, travel: 0 };
  // she keeps her own proportions as she grows: width and turning circle grow with her
  Object.defineProperty(g, 'bodyW', { get: () => g.lengthPx * girth });
  g.inches = () => startIn + g.eaten * PENNY_IN;
  g.speed = () => Math.min(SPEED_MAX, SPEED0 * SPEED_UP ** g.eaten);
  g.head = () => trail[trail.length - 1];
  // how many of the newest trail points her body covers
  g.bodyCount = () => Math.min(trail.length, Math.round(g.lengthPx / STEP) + 1);
  g.step = STEP;

  const spawn = () => {
    const m = pennyR + 16, clear = pennyR + g.bodyW;
    let best = null, bestD = -1;
    for (let k = 0; k < 40; k++) {     // take the first clear spot, or else the clearest one tried
      const x = m + rand() * (w - 2 * m), y = m + rand() * (h - 2 * m);
      let d = Infinity;
      for (let i = trail.length - g.bodyCount(); i < trail.length; i++) d = Math.min(d, Math.hypot(trail[i][0] - x, trail[i][1] - y));
      for (const p of g.pennies) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - pennyR);
      if (d > bestD) { bestD = d; best = { x, y }; }
      if (d >= clear) break;
    }
    g.pennies.push({ ...best, face: Math.floor(rand() * 1e6) });
  };
  while (g.pennies.length < PENNIES) spawn();

  const advance = () => {
    const turn = wrap(g.target - g.heading), max = STEP / (TURN_R * Math.sqrt(g.lengthPx / startPx)), bodyW = g.bodyW;
    g.heading = wrap(g.heading + Math.max(-max, Math.min(max, turn)));
    g.travel += STEP;
    const a = g.heading + SLITHER * Math.sin(g.travel / SLITHER_PX);
    const [x, y] = g.head(), hx = x + Math.cos(a) * STEP, hy = y + Math.sin(a) * STEP;
    trail.push([hx, hy]);
    const keep = g.bodyCount() + 2000;                  // trim old trail now and then
    if (trail.length > keep + 2000) trail.splice(0, trail.length - keep);
    const ate = g.pennies.findIndex((p) => Math.hypot(p.x - hx, p.y - hy) < pennyR + bodyW * 0.45);
    if (ate >= 0) { g.pennies.splice(ate, 1); g.eaten++; g.lengthPx += PENNY_IN * pxPerIn; spawn(); g.onEat?.(); }
    const rim = bodyW * 0.4;
    if (hx < rim || hy < rim || hx > w - rim || hy > h - rim) g.over = 'rim';
    // her own body, past the neck (which is always near her head)
    const neck = Math.round((bodyW * 3) / STEP);
    for (let i = trail.length - 1 - neck; i >= trail.length - g.bodyCount() && !g.over; i--)
      if (Math.hypot(trail[i][0] - hx, trail[i][1] - hy) < bodyW * 0.6) g.over = 'self';
    if (g.over) g.onOver?.(g.over);
  };
  g.steer = (angle) => { g.target = angle; };
  g.tick = (dt) => {                   // dt in seconds; long pauses don't make her jump
    if (g.over) return;
    g.acc += Math.min(dt, 0.1) * g.speed();
    while (g.acc >= STEP && !g.over) { g.acc -= STEP; advance(); }
  };
  return g;
}
