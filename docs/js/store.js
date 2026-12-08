// On-device storage (IndexedDB): animals, measurements, and photo blobs.
// Everything is saved here first, then copied to Google (see sync.js), so a
// measurement is never lost to a bad connection.
// Test copies (/snake-measure-beta/, /snake-measure-unroll/, …) share the
// github.io origin with the real app (/snake-measure/), so each keeps its own
// journal and settings, named after its folder: snake-measure-beta, …
const SITE = location.pathname.split('/')[1] || '';
const NS = SITE.startsWith('snake-measure-') ? SITE.slice('snake-measure'.length) : '';
export const IS_BETA = NS !== '';
const DB_NAME = `snake-measure${NS}`, VERSION = 1;
let dbp = null;

function db() {
  if (!dbp) dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('animals', { keyPath: 'id' });
      const m = d.createObjectStore('measurements', { keyPath: 'id' });
      m.createIndex('animalId', 'animalId');
      d.createObjectStore('blobs');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : r);
    t.onerror = () => reject(t.error);
  });
}

const DEFAULT_ANIMALS = [
  { id: 'hognose', species: 'hognose', name: '', sex: 'female', order: 0 },
  { id: 'boa', species: 'boa', name: '', sex: '', order: 1 },
  { id: 'gecko', species: 'gecko', name: '', sex: '', order: 2 },
];

export async function animals() {
  let list = await tx('animals', 'readonly', (s) => s.getAll());
  if (!list.length) {
    await tx('animals', 'readwrite', (s) => DEFAULT_ANIMALS.forEach((a) => s.put(a)));
    list = DEFAULT_ANIMALS.map((a) => ({ ...a }));
  }
  return list.sort((a, b) => a.order - b.order);
}
export const putAnimal = (a) => tx('animals', 'readwrite', (s) => s.put(a));

export async function measurements(animalId) {
  const all = await tx('measurements', 'readonly', (s) => (animalId ? s.index('animalId').getAll(animalId) : s.getAll()));
  return all.sort((a, b) => a.takenAt.localeCompare(b.takenAt));
}
export const getMeasurement = (id) => tx('measurements', 'readonly', (s) => s.get(id));
export const putMeasurement = (m) => tx('measurements', 'readwrite', (s) => s.put(m));
export async function deleteMeasurement(id) {
  await tx('measurements', 'readwrite', (s) => s.delete(id));
  await tx('blobs', 'readwrite', (s) => ['display', 'thumb', 'original', 'annotated'].forEach((k) => s.delete(`${id}:${k}`)));
}

export const putBlob = (key, blob) => tx('blobs', 'readwrite', (s) => s.put(blob, key));
export const getBlob = (key) => tx('blobs', 'readonly', (s) => s.get(key));
export const deleteBlob = (key) => tx('blobs', 'readwrite', (s) => s.delete(key));

// ---------------------------------------------------------------- settings
const SETTINGS_KEY = `snake-measure${NS}-settings`;
export function settings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; }
}
export function saveSettings(patch) {
  const s = { ...settings(), ...patch };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  return s;
}

// ---------------------------------------------------------------- game scores
// Each animal's best round, in pennies eaten. Kept on this phone.
export const bestScore = (animalId) => settings().bestScores?.[animalId] || 0;
// Returns true if this round beat the best so far.
export function recordScore(animalId, pennies) {
  if (pennies <= bestScore(animalId)) return false;
  saveSettings({ bestScores: { ...settings().bestScores, [animalId]: pennies } });
  return true;
}
