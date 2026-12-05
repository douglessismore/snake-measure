// Copy saved measurements to the user's Google Sheet through their own Apps Script
// web app (docs/google/Code.gs). The URL and token live only in this phone's storage.
import * as store from './store.js';
import { SPECIES } from './species.js';
import { blobToBase64, annotated } from './photos.js';
import { animalName } from './ui.js';

const IN = 25.4;
let running = null;
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

export function configured() {
  const s = store.settings();
  return Boolean(s.scriptUrl && s.token);
}

async function post(body) {
  const { scriptUrl } = store.settings();
  // text/plain keeps this a "simple" request (no CORS preflight, which Apps Script can't answer)
  const res = await fetch(scriptUrl, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  const text = await res.text();
  let out;
  try { out = JSON.parse(text); } catch { throw new Error('Google didn’t answer as expected. Check the web-app URL and that access is set to “Anyone”.'); }
  if (!out.ok) throw new Error(out.error || 'Google said no.');
  return out;
}

export async function ping(scriptUrl, token) {
  store.saveSettings({ scriptUrl: scriptUrl.trim(), token: token.trim() });
  const out = await post({ action: 'ping', token: token.trim() });
  store.saveSettings({ sheetUrl: out.sheetUrl });
  return out;
}

async function payload(m, animal) {
  const sp = SPECIES[animal.species];
  const images = [];
  const disp = await store.getBlob(`${m.id}:display`);
  const ann = disp ? await annotated(disp, m.photo, m, animalName(animal)) : null;
  const orig = await store.getBlob(`${m.id}:original`);
  const stamp = m.takenAt.slice(0, 16).replace(/[:T]/g, '-');
  if (ann) images.push({ kind: 'annotated', name: `${animalName(animal)} ${stamp} measured.jpg`, b64: await blobToBase64(ann) });
  if (orig) images.push({ kind: 'original', name: `${animalName(animal)} ${stamp} original.jpg`, b64: await blobToBase64(orig) });
  return {
    action: 'log', token: store.settings().token, id: m.id, takenAt: m.takenAt,
    animal: animalName(animal), species: `${sp.common} (${sp.latin})`, measured: m.measuredLabel,
    lengthIn: +(m.lengthMM / IN).toFixed(2), lengthCm: +(m.lengthMM / 10).toFixed(1),
    plusMinusIn: +(m.plusMinusMM / IN).toFixed(2), photos: m.nPhotos, spreadIn: +(m.spreadMM / IN).toFixed(2),
    perPhotoIn: m.perPhotoMM.map((v) => (v / IN).toFixed(2)).join(', '), tiltDeg: +m.tiltDeg.toFixed(1),
    pennies: m.nPennies, method: m.method, images,
  };
}

// Send every unsynced measurement, oldest first. Safe to call any time; one run at once.
export function syncPending() {
  if (running) return running;
  running = (async () => {
    if (!configured() || !navigator.onLine) return;
    const animals = Object.fromEntries((await store.animals()).map((a) => [a.id, a]));
    for (const m of await store.measurements()) {
      if (m.synced) continue;
      try {
        const out = await post(await payload(m, animals[m.animalId]));
        m.synced = true; m.syncError = null; m.sheetRow = out.row;
        await store.putMeasurement(m);
        // Drive has the full-size photos now; keep only the journal copies here
        await store.deleteBlob(`${m.id}:original`);
      } catch (err) {
        m.syncError = err.message; await store.putMeasurement(m);
        break;
      } finally { emit(); }
    }
  })().finally(() => { running = null; emit(); });
  return running;
}

window.addEventListener('online', () => syncPending());
