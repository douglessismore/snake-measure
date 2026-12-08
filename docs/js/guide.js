// Turns one live analysis (+ the phone's tilt) into the four checks and the single
// most useful instruction, in priority order: tray, level, find her, framing,
// height, pennies. Pure, so it can be tested without a camera.
import { pennyOutline } from './engine.js';

export const LEVEL_OK_DEG = 3;          // the pennies correct the rest of the tilt exactly
// Penny radius in a full-resolution (4080 px) photo. The engine measures penny
// edges best between these; it rejects pennies smaller than ~50 px.
export const PENNY_R_MIN = 58, PENNY_R_MAX = 125;
export const PHOTO_LONG_SIDE = 4080;
// Pennies must cover at least this share of the frame (the area of the shape they
// outline). On the test photos, length error grew steadily as pennies bunched up:
// typical 0.04 in when they spanned >20% of the frame, 0.10 in at 8-12%, 0.23 in
// under 4%. Real setups with pennies near the edges spanned 22-29%.
export const MIN_SPREAD = 0.10;

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const SIDE_WORD = { top: 'forward', bottom: 'back toward you', left: 'left', right: 'right' };
const SIDE_ARROW = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };

export function evaluate(a, motion, photoLong = PHOTO_LONG_SIDE) {
  const scale = photoLong / Math.max(a.w, a.h);
  const clear = a.coins.filter((c) => c.clear);
  const blocked = a.coins.length - clear.length;
  const rPhoto = clear.length ? median(clear.map((c) => c.r)) * scale : null;
  const { hull: pennyHull, spread } = pennyOutline(clear, a.w, a.h);
  const bunched = clear.length >= 3 && spread < MIN_SPREAD;
  const tilt = motion && motion.tiltDeg != null ? motion.tiltDeg : null;
  const body = a.body;
  const touching = body ? Object.keys(body.touches).filter((k) => body.touches[k]) : [];

  const checks = {
    level: { ok: tilt == null || tilt <= LEVEL_OK_DEG,
      text: tilt == null ? 'No tilt sensor' : tilt <= LEVEL_OK_DEG ? `Level (${tilt.toFixed(1)}°)` : `Tilted ${tilt.toFixed(1)}°` },
    pennies: { ok: clear.length >= 3 && !bunched,
      text: !clear.length ? 'None found yet' : bunched ? `${clear.length} locked, bunched up` : `${clear.length} locked${blocked ? `, ${blocked} blocked` : ''}` },
    body: { ok: Boolean(body) && touching.length === 0,
      text: !body ? 'Not found yet' : touching.length ? `Cut off at the ${touching.join(' & ')}` : 'Nose and tail in frame' },
    height: { ok: rPhoto != null && rPhoto >= PENNY_R_MIN && rPhoto <= PENNY_R_MAX,
      text: rPhoto == null ? 'Needs pennies' : rPhoto < PENNY_R_MIN ? 'A bit too high' : rPhoto > PENNY_R_MAX ? 'A bit too close' : 'Good distance' },
  };
  const nOk = Object.values(checks).filter((c) => c.ok).length;
  const say = (title, sub, extra = {}) => ({ title, sub, kind: 'adjust', arrow: null, ...extra });

  let tip;
  if (!a.trayFound) tip = say('Point the camera at the tray', 'Hold the phone flat, screen up, over the middle of the tray.', { kind: 'find' });
  else if (!checks.level.ok) {
    const { gx, gy } = motion;
    const top = Math.abs(gy) >= Math.abs(gx);
    const title = top ? (gy > 0 ? 'Tilt the top of the phone down' : 'Tilt the bottom of the phone down')
      : (gx > 0 ? 'Tilt the right side down' : 'Tilt the left side down');
    tip = say(title, 'Just a little. Slide the orange dot into the ring.', { level: true });
  } else if (!body) tip = say('Find her on the tray', 'She should be on the plain mat, inside the ring of pennies.', { kind: 'find' });
  else if (touching.length) {
    const opposite = (touching.includes('left') && touching.includes('right')) || (touching.includes('top') && touching.includes('bottom'));
    const tooBig = (body.x1 - body.x0) > 0.9 * a.w || (body.y1 - body.y0) > 0.9 * a.h;
    if (opposite || tooBig || touching.length > 2) tip = say('Raise the phone', 'Her whole body needs to fit, nose to tail.', { arrow: 'up' });
    else {
      const v = touching.reduce((s, k) => [s[0] + SIDE_ARROW[k][0], s[1] + SIDE_ARROW[k][1]], [0, 0]);
      tip = say(`Slide the phone ${touching.map((k) => SIDE_WORD[k]).join(' and ')}`, `Her body is cut off at the ${touching.join(' and ')} of the screen.`, { arrow: v });
    }
  } else if (rPhoto != null && rPhoto > PENNY_R_MAX) tip = say('Raise the phone a little', 'A little higher keeps every penny sharp and in view.', { arrow: 'up' });
  else if (rPhoto != null && rPhoto < PENNY_R_MIN) tip = say('Lower the phone a little', 'Closer gives crisper penny edges, so a truer length.', { arrow: 'down' });
  else if (bunched) tip = say('Spread the pennies out', 'Move a few toward the corners. Wider spread, truer length.', { bunched: true });
  else if (!checks.pennies.ok) tip = say('Show at least 3 pennies', blocked ? 'Some pennies are touching her or cut off. Nudge them clear.' : 'Flat, fully in view, and not touching her.');
  else tip = say('Perfect. Hold still.', 'It snaps on its own, or tap the button.', { kind: 'good' });

  return { checks, nOk, allOk: nOk === 4 && a.trayFound, tip, rPhoto, tilt, spread, bunched, pennyHull };
}

// Auto-capture countdown, 0 to 1. Fills while everything is green and still, and
// drains (rather than starting over) when it isn't: held in the hand, a check
// flickers for a frame or two all the time.
export const nextHold = (hold, good, dtMs) => Math.min(1, Math.max(0, hold + (good ? dtMs / 900 : -dtMs / 1200)));

// The same checks on a finished photo (camera or gallery), from its measure()
// result, for the "How sure is this?" card. Same limits as the live guide.
// The test photos were tilted 7-8 degrees; the pennies correct any tilt, but
// steeper shots haven't been tested.
export const TILT_TESTED_DEG = 15;
export function photoChecks(r, who = 'her') {
  const n = r.coins.length, { spread } = pennyOutline(r.coins, r.width, r.height);
  const rMed = median(r.coins.map((c) => c.r)), pct = Math.round(spread * 100), tilt = Math.round(r.plane.tiltDeg);
  return [
    spread >= MIN_SPREAD
      ? { ok: true, text: `${n} pennies, spread over ${pct}% of the photo` }
      : { ok: false, text: `${n} pennies, bunched into ${pct}% of the photo. Spread them toward the corners.` },
    rMed >= PENNY_R_MIN
      ? { ok: true, text: 'Pennies big and sharp enough' }
      : { ok: false, text: 'Pennies are small in this photo. Shoot a little closer, at full resolution.' },
    r.touchesEdge
      ? { ok: false, text: `${who === 'her' ? 'Her' : 'The'} body touches the photo’s edge. If ${who === 'her' ? 'she’s' : 'it’s'} cut off, the length is short.` }
      : { ok: true, text: 'Nose and tail inside the photo' },
    tilt <= TILT_TESTED_DEG
      ? { ok: true, text: `Phone tilt of ${tilt}° corrected` }
      : { ok: false, text: `Steep angle (${tilt}°). Corrected, but hold the phone flatter next time.` },
  ];
}

// Phone tilt from gravity. Screen up = camera straight down = level.
export function tiltFromGravity(x, y, z) {
  const g = Math.hypot(x, y, z) || 1;
  return { gx: x / g, gy: y / g, gz: z / g, tiltDeg: (Math.acos(Math.min(1, Math.abs(z) / g)) * 180) / Math.PI };
}
