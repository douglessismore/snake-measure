// Small shared UI helpers: safe HTML templating, icons, number and date formats.
import { SPECIES } from './species.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const fmt = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(fmt).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ESC[c]));
// html`...` escapes every interpolated value unless it is itself html`` or raw().
export const html = (strings, ...vals) => new Safe(strings.reduce((o, s, i) => o + s + (i < vals.length ? fmt(vals[i]) : ''), ''));
export const raw = (s) => new Safe(s);

const ic = (d, size = 20, sw = 2) => raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><g stroke="currentColor" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`);
export const icons = {
  back: () => ic('<path d="M15 5l-7 7 7 7"/>', 18),
  arrow: () => ic('<path d="M5 12h14M13 6l6 6-6 6"/>', 18, 2.2),
  check: (size = 16) => ic('<path d="M5 12l4 4 10-10"/>', size, 2.4),
  book: () => ic('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>', 20, 1.6),
  camera: () => ic('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 20),
  gear: () => ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>', 20, 1.7),
  cloud: () => ic('<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z"/>', 16, 1.8),
  alert: () => ic('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>', 16, 1.8),
  trash: () => ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', 18, 1.8),
  pencil: () => ic('<path d="M4 20l4-1 11-11-3-3L5 16z"/>', 16, 1.8),
  images: () => ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/>', 18, 1.8),
  play: () => ic('<path d="M8 5v14l11-7z"/>', 14, 2),
  penny: () => ic('<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5a3.5 3.5 0 1 0 0 5"/>', 20, 1.9),
  leaf: () => ic('<path d="M4 18c4-1 6-5 8-10 1 4 4 7 8 8"/>', 16, 1.8),
  logo: () => raw('<svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true"><path d="M1 12h24M1 12V5M7 12V8M13 12V3M19 12V8M25 12V5" stroke="#B8E86A" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'),
};

export const IN_MM = 25.4;
export const fmtIn = (mm) => (mm / IN_MM).toFixed(1);
// "give or take" in friendly fractions of an inch
export function fmtPlusMinus(mm) {
  const eighths = Math.max(1, Math.round((mm / IN_MM) * 8));
  const whole = Math.floor(eighths / 8), rest = eighths % 8;
  const frac = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'][rest];
  return whole ? `${whole}${frac}` : frac;
}
export const fmtDate = (iso, opts = { month: 'short', day: 'numeric', year: 'numeric' }) => new Date(iso).toLocaleDateString('en-US', opts);

export function animalName(a) {
  if (a.name) return a.name;
  return { hognose: 'Your hognose', boa: 'Your boa', gecko: 'Your gecko' }[a.species] || 'Your animal';
}
export const speciesOf = (a) => SPECIES[a.species];

export function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, 3200);
}

export function buzz(ms = 25) { try { navigator.vibrate?.(ms); } catch { /* not supported */ } }
