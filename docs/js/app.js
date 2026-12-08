// Snake Measure: screens and flow. Home → Set up → Line it up (live guide, auto
// capture) → Result (adjust, save) → Field journal → Natural history. Settings
// connects the Google Sheet.
import { html, raw, icons, fmtIn, fmtPlusMinus, fmtDate, animalName, speciesOf, toast, buzz, IN_MM } from './ui.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { SPECIES } from './species.js';
import { analyzeFrame, footprintChange } from './live.js';
import { evaluate, nextHold, photoChecks, PHOTO_LONG_SIDE } from './guide.js';
import { openCamera, takePhoto, watchMotion } from './camera.js';
import { combine, remeasure, adjustSpine, camera, lengthMM, photoPennyErrMM } from './engine.js';
import { resized } from './photos.js';
import { mountReveal } from './reveal.js';
import { mountGame } from './play.js';

const app = document.getElementById('app');
const state = { animals: [], current: 'hognose', session: null };
const TARGET_PHOTOS = 4, MAX_ATTEMPTS = 8;

// ---------------------------------------------------------------- measuring workers
const pool = (() => {
  const big = (navigator.hardwareConcurrency || 2) >= 6 && (navigator.deviceMemory || 4) >= 6;
  const workers = Array.from({ length: big ? 2 : 1 }, () => ({ w: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), busy: false }));
  const queue = [], pending = new Map();
  let seq = 0;
  const next = () => {
    const free = workers.find((x) => !x.busy);
    if (!free || !queue.length) return;
    const job = queue.shift();
    free.busy = true;
    pending.set(job.id, { ...job, worker: free });
    free.w.postMessage({ id: job.id, blob: job.blob });
  };
  workers.forEach((x) => { x.w.onmessage = (e) => { const job = pending.get(e.data.id); pending.delete(e.data.id); x.busy = false; job.resolve(e.data); next(); }; });
  return { run: (blob) => new Promise((resolve) => { queue.push({ id: ++seq, blob, resolve }); next(); }) };
})();

// ---------------------------------------------------------------- session (one measuring run)
function newSession(method) {
  if (state.session) state.session.shots.forEach((s) => URL.revokeObjectURL(s.url));
  // snout-to-vent animals start in Adjust: the tail marker has to be moved to the vent
  state.session = { animalId: state.current, method, shots: [], view: 0, adjust: SPECIES[animal().species].measure === 'svl' };
  return state.session;
}
function addShot(blob) {
  const s = state.session;
  const shot = { blob, url: URL.createObjectURL(blob), status: 'processing', result: null, error: '', adj: null, included: true };
  s.shots.push(shot);
  pool.run(blob).then((r) => {
    if (r.ok) { shot.status = 'ok'; shot.result = r.result; shot.lengthMM = r.result.lengthMM; }
    else { shot.status = 'fail'; shot.error = r.message; }
    sessionChanged();
  });
  sessionChanged();
  return shot;
}
const goodShots = (s = state.session) => (s ? s.shots.filter((x) => x.status === 'ok') : []);
const usedShots = (s = state.session) => goodShots(s).filter((x) => x.included);
let sessionListener = null;
function sessionChanged() { sessionListener?.(); }

function sessionSummary(s = state.session) {
  const used = usedShots(s);
  if (!used.length) return null;
  const c = combine(used.map((x) => ({ lengthMM: x.lengthMM, pennyErrMM: photoPennyErrMM(x.result) })));
  const tilts = used.map((x) => x.result.plane.tiltDeg).sort((a, b) => a - b);
  // the photo shown is the one closest to the combined value
  const best = used.reduce((b, x) => (Math.abs(x.lengthMM - c.lengthMM) < Math.abs(b.lengthMM - c.lengthMM) ? x : b));
  return { ...c, tiltDeg: tilts[Math.floor(tilts.length / 2)], best, nPennies: best.result.coins.length };
}

// ---------------------------------------------------------------- routing
let unmount = null;
async function route() {
  if (unmount) { const u = unmount; unmount = null; u(); }
  sessionListener = null;
  const [name, arg] = location.hash.slice(1).split('/');
  const screen = SCREENS[name] || SCREENS.home;
  const out = await screen(arg);
  if (!out) return;
  app.innerHTML = String(out.html);
  app.dataset.screen = name || 'home';
  window.scrollTo(0, 0);
  if (out.mount) unmount = out.mount() || null;
}
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

const animal = (id = state.current) => state.animals.find((a) => a.id === id);
const isHer = (a) => a.species === 'hognose' && a.sex === 'female';
const them = (a) => (isHer(a) ? 'her' : a.name || 'them');
const topBar = (back, title, right = '') => html`
  <header class="bar">
    <a class="round" href="${back}" aria-label="Back">${icons.back()}</a>
    <div class="bar-title">${title}</div>${right}
  </header>`;
const steps = (n, label) => html`
  <div class="steps"><div class="steps-label">Step ${n} of 3${label ? html` · ${label}` : ''}</div>
  <div class="steps-bars">${[1, 2, 3].map((i) => html`<i class="${i <= n ? 'on' : ''}"></i>`)}</div></div>`;

// ---------------------------------------------------------------- photo helpers
const urlCache = new Map();
async function blobUrl(key) {
  if (urlCache.has(key)) return urlCache.get(key);
  const b = await store.getBlob(key);
  const u = b ? URL.createObjectURL(b) : null;
  urlCache.set(key, u);
  return u;
}
// Crop a photo so a point (e.g. her head) lands at `anchor` (fractions of the box),
// without ever showing past the photo's edge. img sits in an overflow:hidden box.
function cropImg(url, w, h, pt, zoom, boxAspect, alt = '', anchor = [0.5, 0.5]) {
  const fx0 = pt[0] / w, fy0 = pt[1] / h, [ax, ay] = anchor;
  const zy = zoom * boxAspect * (h / w);              // image height / box height
  const fx = Math.min(Math.max(fx0, ax / zoom), 1 - (1 - ax) / zoom);
  const fy = zy > 1 ? Math.min(Math.max(fy0, ay / zy), 1 - (1 - ay) / zy) : 0.5;
  const style = `left:${ax * 100}%;top:${ay * 100}%;width:${zoom * 100}%;transform:translate(-${fx * 100}%,-${fy * 100}%)`;
  const at = [ax * 100 + (fx0 - fx) * zoom * 100, ay * 100 + (fy0 - fy) * zy * 100];   // where the point lands, % of box
  return { img: html`<img class="crop" src="${url}" alt="${alt}" style="${style}">`, at };
}
// Her head: a little way down the spine from the nose tip (the tip itself sits on the outline).
const headPoint = (photo) => photo.spine[Math.min(photo.spine.length - 1, Math.round(photo.spine.length * 0.025))];
async function latestPhoto(a) {
  const ms = await store.measurements(a.id);
  const m = ms[ms.length - 1];
  if (!m) return null;
  return { m, url: await blobUrl(`${m.id}:display`) };
}
const illustration = (sp) => html`<div class="illus">${raw(`<svg viewBox="0 0 350 132" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${sp.habitat.svg}</svg>`)}</div>`;

// ================================================================= HOME
async function homeScreen() {
  state.animals = await store.animals();
  const a = animal(), sp = speciesOf(a);
  const lp = await latestPhoto(a);
  const crop = lp && lp.url ? cropImg(lp.url, lp.m.photo.w, lp.m.photo.h, headPoint(lp.m.photo), 2.6, 350 / 210, `${animalName(a)} on the tray`) : null;
  const others = state.animals.filter((x) => x.id !== a.id);
  const pending = (await store.measurements()).filter((m) => !m.synced).length;
  const syncLine = sync.configured()
    ? html`${icons.check()} Every measurement is saved to your Google Sheet, “Snake log”${pending ? html` <span class="warn">· ${pending} waiting</span>` : ''}`
    : html`${icons.cloud()} <a href="#settings">Connect your Google Sheet</a> to keep a durable log`;
  return {
    html: html`
    <main class="screen home">
      <header class="brand">
        <div class="brand-l">${icons.logo()}<span>Snake Measure</span></div>
        <div class="brand-r">
          <a class="round" href="#settings" aria-label="Settings">${icons.gear()}</a>
          <a class="round" href="#journal/${a.id}" aria-label="Open field journal">${icons.book()}</a>
        </div>
      </header>
      <h1 class="h-hero">Who are we measuring today?</h1>
      <section class="card feature">
        <div class="feature-img">${crop ? crop.img : illustration(sp)}
          <span class="pill ok">${lp ? 'Ready to measure' : 'First measurement'}</span></div>
        <div class="feature-body">
          <div>
            <div class="name-row"><span class="name">${animalName(a)}</span>
              <button class="link small" data-act="rename">${icons.pencil()} ${a.name ? 'Rename' : isHer(a) ? 'Add her name' : 'Add a name'}</button></div>
            <div class="dim">${sp.common} · <i class="latin">${sp.latin}</i></div>
          </div>
          <div class="stat-pair">
            <div class="stat"><div class="dim s">${sp.measure === 'svl' ? 'Last snout–vent' : 'Last length'}</div>
              <div class="num">${lp ? html`${fmtIn(lp.m.lengthMM)} <small>in</small>` : '—'}</div></div>
            <div class="stat"><div class="dim s">Measured</div>
              <div class="num">${lp ? fmtDate(lp.m.takenAt, { month: 'short', day: 'numeric' }) : 'Not yet'}</div></div>
          </div>
          <a class="btn primary" href="#setup">Measure ${them(a)} ${icons.arrow()}</a>
        </div>
      </section>
      <section class="others">
        <div class="dim s">Your other animals</div>
        ${others.map((o) => { const os = speciesOf(o); return html`
          <button class="row-card" data-act="pick" data-id="${o.id}">
            <span class="avatar">${raw(`<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">${os.icon}</svg>`)}</span>
            <span class="grow"><span class="row-title">${animalName(o)}</span><span class="latin dim">${os.common} · ${os.latin}</span></span>
            <span class="tag">${os.measure === 'svl' ? 'Snout-to-vent' : os.id === 'boa' ? 'Big-tray setup' : ''}</span>
          </button>`; })}
      </section>
      <footer class="foot-note">${syncLine}</footer>
    </main>`,
    mount() {
      const onClick = async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'pick') { state.current = b.dataset.id; store.saveSettings({ current: state.current }); route(); }
        if (b.dataset.act === 'rename') {
          const n = prompt(`Name for your ${speciesOf(a).common.toLowerCase()}`, a.name || '');
          if (n != null) { a.name = n.trim(); await store.putAnimal(a); route(); }
        }
      };
      app.addEventListener('click', onClick);
      return () => app.removeEventListener('click', onClick);
    },
  };
}

// ================================================================= SETUP
async function setupScreen(id) {
  if (id && animal(id)) { state.current = id; store.saveSettings({ current: id }); }   // #setup/hognose picks the animal
  const a = animal(), sp = speciesOf(a);
  return {
    html: html`
    <main class="screen setup">
      <header class="bar"><a class="round" href="#home" aria-label="Back">${icons.back()}</a>${steps(1)}</header>
      <div class="intro"><h1>Set up the tray</h1>
        <p class="dim">About 30 seconds. Set it up once, then measure as many times as you like.</p></div>
      <section class="card diagram">
        ${raw(`<svg viewBox="0 0 350 254" role="img" aria-label="Top-down view of the tray: pennies spread near the edges and corners, the animal in the middle with space around it">
          <rect x="10" y="8" width="330" height="238" rx="24" fill="#1B6E4C"/><rect x="22" y="20" width="306" height="214" rx="16" fill="#238A60"/>
          <rect x="66" y="58" width="218" height="138" rx="14" fill="none" stroke="#D9F2C2" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="5 6"/>
          <text x="175" y="214" text-anchor="middle" font-family="Inter Tight, system-ui, sans-serif" font-size="12" fill="#E8F6DA" fill-opacity="0.85">${isHer(a) ? 'her' : 'their'} space: no pennies inside</text>
          <path d="M104 86 C 150 64, 196 96, 168 124 S 150 176, 244 170" stroke="#0F3B28" stroke-opacity="0.35" stroke-width="20" fill="none" stroke-linecap="round" transform="translate(2 4)"/>
          <path d="M104 86 C 150 64, 196 96, 168 124 S 150 176, 244 170" stroke="#F1EBDD" stroke-width="18" fill="none" stroke-linecap="round"/>
          <path d="M104 86 C 150 64, 196 96, 168 124 S 150 176, 244 170" stroke="#E3A86A" stroke-opacity="0.7" stroke-width="2" fill="none" stroke-linecap="round"/>
          <ellipse cx="98" cy="88" rx="13" ry="10" fill="#EBC79B"/>
          <g fill="#B8734A" stroke="#7E4A2B" stroke-width="1.5"><circle cx="44" cy="40" r="10"/><circle cx="175" cy="36" r="10"/><circle cx="306" cy="42" r="10"/><circle cx="40" cy="128" r="10"/><circle cx="310" cy="128" r="10"/><circle cx="46" cy="214" r="10"/><circle cx="306" cy="214" r="10"/></g>
          <g fill="#F7E2C9" fill-opacity="0.35"><circle cx="41" cy="37" r="3"/><circle cx="172" cy="33" r="3"/><circle cx="303" cy="39" r="3"/><circle cx="37" cy="125" r="3"/><circle cx="307" cy="125" r="3"/><circle cx="43" cy="211" r="3"/><circle cx="303" cy="211" r="3"/></g>
        </svg>`)}
        <div class="dim s center">Seen from above. Pennies hug the edges and corners.</div>
      </section>
      ${sp.setupNote ? html`<p class="note">${sp.setupNote}</p>` : ''}
      <ol class="checklist">
        <li><b>A plain green tray or mat</b><span>A plain colour gives ${isHer(a) ? 'her' : 'them'} a crisp outline.</span></li>
        <li><b>6 to 8 pennies, spread wide</b><span>Out toward the corners, flat, not touching ${isHer(a) ? 'her' : 'them'}.</span></li>
        <li><b>Bright, even light</b><span>Indoor daylight is best. No direct sun, no flash.</span></li>
      </ol>
      <div class="actions">
        <a class="btn primary" href="#camera">${icons.camera()} I’m set up. Open the camera</a>
        <label class="link center">${icons.images()} Measure photos from my gallery instead
          <input type="file" accept="image/*" multiple hidden data-upload></label>
      </div>
    </main>`,
    mount() {
      const input = app.querySelector('[data-upload]');
      input.addEventListener('change', async () => {
        // read them now: phones can stop sharing a gallery photo moments after it's picked
        const files = await Promise.all([...input.files].slice(0, 8).map(async (f) => new Blob([await f.arrayBuffer()], { type: f.type })));
        if (!files.length) return;
        newSession('upload');
        files.forEach((f) => addShot(f));
        go('#result');
      });
    },
  };
}

// ================================================================= CAMERA (line it up + auto capture)
async function cameraScreen() {
  const a = animal();
  const s = state.session && state.session.method === 'auto' && state.session.animalId === a.id && goodShots().length < TARGET_PHOTOS
    ? state.session : newSession('auto');
  return {
    html: html`
    <main class="screen cam">
      <div class="viewport">
        <video playsinline muted></video>
        <canvas class="overlay"></canvas>
        <div class="flash"></div>
        <div class="cam-top">
          <a class="round glass" href="#setup" aria-label="Back to setup">${icons.back()}</a>
          <span class="pill glass">Step 2 of 3 · Line it up</span>
          <span class="pill glass ok" data-count hidden></span>
        </div>
        <div class="tip glass">
          <div class="tip-icon" data-tip-icon></div>
          <div><div class="tip-title" data-tip-title>Opening the camera…</div><div class="tip-sub" data-tip-sub></div></div>
        </div>
        <span class="tilt-badge glass" data-tilt hidden></span>
        <button class="shutter" data-act="shutter" aria-label="Take a photo now" disabled></button>
        <a class="btn primary cam-done" href="#result" data-done hidden></a>
      </div>
      <section class="cam-panel">
        <div class="cam-head"><div class="cam-ready" data-ready>Getting ready</div><div class="dim s">snaps when all green, or tap the button</div></div>
        <div class="meter" data-meter>${[0, 1, 2, 3].map(() => html`<i></i>`)}</div>
        <div class="checks" data-checks></div>
        <div class="shots" data-shots></div>
      </section>
    </main>`,
    mount() {
      const video = app.querySelector('video'), canvas = app.querySelector('.overlay');
      const $ = (sel) => app.querySelector(sel);
      let cam = null, stopMotion = null, raf = 0, alive = true;
      let motion = undefined, lastAnalysis = 0, prevGrid = null, hold = 0;
      let capturing = false, lastCapture = 0, ev = null, a0 = null;
      const work = document.createElement('canvas');
      const wctx = work.getContext('2d', { willReadFrequently: true });

      const renderShots = () => {
        const shots = s.shots;
        const ok = goodShots(s).length;
        $('[data-count]').hidden = !shots.length;
        $('[data-count]').textContent = `Photo ${Math.min(ok + 1, TARGET_PHOTOS)} of ${TARGET_PHOTOS}`;
        const slots = [];
        for (let i = 0; i < Math.max(TARGET_PHOTOS, shots.length); i++) {
          const x = shots[i];
          if (!x) slots.push(html`<div class="slot empty"></div>`);
          else slots.push(html`<div class="slot ${x.status}" style="background-image:url('${x.url}')" ${x.status === 'fail' ? raw(`data-why="${i}"`) : ''}>
            <button class="slot-x" data-remove="${i}" aria-label="Remove this photo">×</button>
            <span>${x.status === 'processing' ? 'measuring…' : x.status === 'ok' ? html`${fmtIn(x.lengthMM)}″` : 'failed · why?'}</span></div>`);
        }
        $('[data-shots]').innerHTML = String(html`${slots}`);
        $('[data-done]').hidden = !ok;
        $('[data-done]').textContent = `Done (${ok})`;
        if (ok >= TARGET_PHOTOS && alive) { buzz([30, 60, 30]); go('#result'); }
      };
      sessionListener = () => {
        renderShots();
        const last = s.shots[s.shots.length - 1];
        if (last && last.status === 'fail' && !last.toasted) { last.toasted = true; toast(last.error, 'warn'); }
      };

      const capture = async () => {
        if (capturing || !cam) return;
        if (s.shots.length >= MAX_ATTEMPTS) { toast('Lots of retakes. Check the pennies and the light, then try again.', 'warn'); return; }
        capturing = true; hold = 0; $('.shutter').disabled = true;
        $('.flash').classList.remove('go'); void $('.flash').offsetWidth; $('.flash').classList.add('go');
        buzz(30);
        try { addShot(await takePhoto(cam)); } catch (err) { toast(`Couldn’t take the photo: ${err.message}`, 'warn'); }
        lastCapture = performance.now(); capturing = false;
        if (alive) $('.shutter').disabled = false;
      };

      const draw = (now) => {
        const dpr = window.devicePixelRatio || 1;
        const cw = canvas.clientWidth, ch = canvas.clientHeight;
        if (canvas.width !== Math.round(cw * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
        const g = canvas.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, cw, ch);
        if (!a0 || !ev) return;
        // displayed video rect (object-fit: contain)
        const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(cw / vw, ch / vh);
        const dw = vw * k, dh = vh * k, ox = (cw - dw) / 2, oy = (ch - dh) / 2, sx = dw / a0.w;
        const LICHEN = '#B8E86A', AMBER = '#F5A453';
        for (const c of a0.coins) {
          g.beginPath(); g.arc(ox + c.x * sx, oy + c.y * sx, c.r * sx * 1.45, 0, Math.PI * 2);
          g.lineWidth = 2.5; g.strokeStyle = c.clear ? LICHEN : AMBER; g.setLineDash(c.clear ? [] : [4, 4]); g.stroke();
        }
        g.setLineDash([]);
        // pennies bunched up: show the small patch they cover
        if (ev.bunched && ev.pennyHull.length >= 3) {
          g.beginPath();
          ev.pennyHull.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, ox + x * sx, oy + y * sx));
          g.closePath();
          g.fillStyle = 'rgba(245,164,83,0.12)'; g.fill();
          g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeStyle = AMBER; g.stroke(); g.setLineDash([]);
        }
        // frame corners
        const L = 28, m = 14;
        g.strokeStyle = ev.allOk ? LICHEN : 'rgba(255,255,255,0.92)'; g.lineWidth = ev.allOk ? 3.5 : 3; g.lineCap = 'round';
        g.beginPath();
        [[ox + m, oy + m, 1, 1], [ox + dw - m, oy + m, -1, 1], [ox + m, oy + dh - m, 1, -1], [ox + dw - m, oy + dh - m, -1, -1]].forEach(([x, y, dx, dy]) => {
          g.moveTo(x, y + dy * L); g.lineTo(x, y); g.lineTo(x + dx * L, y);
        });
        g.stroke();
        // level target in the middle
        const cx = ox + dw / 2, cy = oy + dh / 2;
        g.beginPath(); g.arc(cx, cy, 40, 0, Math.PI * 2); g.fillStyle = 'rgba(14,21,17,0.28)'; g.fill();
        g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.stroke();
        g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.strokeStyle = '#fff'; g.stroke();
        if (hold > 0) {
          g.beginPath(); g.arc(cx, cy, 40, -Math.PI / 2, -Math.PI / 2 + hold * Math.PI * 2);
          g.lineWidth = 5; g.strokeStyle = LICHEN; g.stroke();
        }
        if (motion) {
          const s10 = Math.sin((10 * Math.PI) / 180);
          let dx = (motion.gx / s10) * 40, dy = (-motion.gy / s10) * 40;
          const r = Math.hypot(dx, dy); if (r > 48) { dx *= 48 / r; dy *= 48 / r; }
          g.beginPath(); g.arc(cx + dx, cy + dy, ev.checks.level.ok ? 8 : 9, 0, Math.PI * 2);
          g.fillStyle = ev.checks.level.ok ? LICHEN : AMBER; g.fill();
        }
        // slide arrow
        const arw = ev.tip.arrow;
        if (Array.isArray(arw)) {
          const n = Math.hypot(arw[0], arw[1]), ux = arw[0] / n, uy = arw[1] / n;
          const bob = 6 * Math.sin(now / 180);
          const x0 = cx + ux * (60 + bob), y0 = cy + uy * (60 + bob), x1 = cx + ux * (110 + bob), y1 = cy + uy * (110 + bob);
          g.strokeStyle = AMBER; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
          g.moveTo(x1 - ux * 18 - uy * 14, y1 - uy * 18 + ux * 14); g.lineTo(x1, y1); g.lineTo(x1 - ux * 18 + uy * 14, y1 - uy * 18 - ux * 14);
          g.stroke();
        }
      };

      const TIP_ICONS = {
        good: icons.check(24), find: icons.camera(),
        level: raw('<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9a8 8 0 0 1 14 0M19 9V4M19 9h-5M12 13v7M8 16l4 4 4-4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
        up: raw('<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M6 11l6-6 6 6M5 21h14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
        down: raw('<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M6 13l6 6 6-6M5 3h14" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'),
        move: icons.arrow(),
      };
      let lastTipKey = '';
      const renderPanel = () => {
        const t = ev.tip;
        const key = t.title + t.sub;
        if (key !== lastTipKey) {
          lastTipKey = key;
          $('[data-tip-title]').textContent = t.title;
          $('[data-tip-sub]').textContent = t.sub;
          const iconKey = t.kind === 'good' ? 'good' : t.kind === 'find' ? 'find' : t.level ? 'level' : t.arrow === 'up' ? 'up' : t.arrow === 'down' ? 'down' : 'move';
          const el = $('[data-tip-icon]');
          el.innerHTML = String(TIP_ICONS[iconKey]);
          el.className = `tip-icon ${t.kind === 'good' ? 'ok' : t.kind === 'find' ? 'neutral' : 'adjust'}`;
          el.style.transform = Array.isArray(t.arrow) ? `rotate(${(Math.atan2(t.arrow[1], t.arrow[0]) * 180) / Math.PI}deg)` : '';
        }
        $('[data-ready]').textContent = ev.allOk ? 'All 4 checks green' : `${ev.nOk} of 4 checks ready`;
        $('[data-ready]').classList.toggle('ok', ev.allOk);
        app.querySelectorAll('[data-meter] i').forEach((el, i) => { el.className = i < ev.nOk ? 'on' : ''; });
        const C = ev.checks;
        $('[data-checks]').innerHTML = String(html`${[['Level', C.level], ['Pennies', C.pennies], ['Whole body', C.body], ['Height', C.height]].map(([n, c]) => html`
          <div class="check ${c.ok ? 'ok' : 'adjust'}"><b>${n}</b><span>${c.text}</span></div>`)}`);
        const tb = $('[data-tilt]');
        tb.hidden = !(motion && !C.level.ok);
        if (motion) tb.textContent = `${motion.tiltDeg.toFixed(1)}° from level`;
      };

      const loop = (now) => {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        if (!cam || !video.videoWidth) return;
        if (now - lastAnalysis > 80) {
          const dt = Math.min(250, now - lastAnalysis);
          lastAnalysis = now;
          const vw = video.videoWidth, vh = video.videoHeight;
          const aw = vw >= vh ? 480 : 360, ah = Math.round((aw * vh) / vw);
          if (work.width !== aw) { work.width = aw; work.height = ah; }
          wctx.drawImage(video, 0, 0, aw, ah);
          a0 = analyzeFrame(wctx.getImageData(0, 0, aw, ah));
          ev = evaluate(a0, motion, PHOTO_LONG_SIDE);
          // "still" = her footprint and the phone both steady
          const change = a0.body ? footprintChange(prevGrid, a0.body.grid) : 1;
          prevGrid = a0.body ? a0.body.grid : null;
          const good = ev.allOk && change < 0.1 && (!motion || motion.spin < 12);
          const wanted = goodShots(s).length + s.shots.filter((x) => x.status === 'processing').length < TARGET_PHOTOS;
          hold = wanted && !capturing && now - lastCapture > 1400 ? nextHold(hold, good, dt) : 0;
          if (hold >= 1 && good) capture();
          if (ev.allOk && !capturing && s.shots.length && now - lastCapture < 1400) ev.tip = { ...ev.tip, title: 'Got it. Hold for the next one.', sub: 'Four photos as she shifts, then the middle value wins.' };
          renderPanel();
        }
        draw(now);
      };

      (async () => {
        try {
          cam = await openCamera(video);
          if (!alive) { cam.stop(); return; }
          stopMotion = watchMotion((m) => { motion = m; });
          $('.shutter').disabled = false;
          raf = requestAnimationFrame(loop);
        } catch (err) {
          $('[data-tip-title]').textContent = 'The camera didn’t open';
          $('[data-tip-sub]').textContent = err.name === 'NotAllowedError' ? 'Allow camera access for this site in Chrome, then come back.' : err.message;
        }
      })();
      // × removes a photo; tapping a failed one says why it failed
      $('[data-shots]').addEventListener('click', (e) => {
        const rm = e.target.closest('[data-remove]'), why = e.target.closest('[data-why]');
        if (rm) { const [x] = s.shots.splice(+rm.dataset.remove, 1); URL.revokeObjectURL(x.url); renderShots(); }
        else if (why) toast(s.shots[+why.dataset.why].error, 'warn');
      });
      $('.shutter').addEventListener('click', capture);
      renderShots();
      return () => { alive = false; cancelAnimationFrame(raf); stopMotion?.(); cam?.stop(); };
    },
  };
}

// ================================================================= RESULT
function shotGeometry(x) {
  const r = x.result;
  if (!x.adj) return { spine: r.spine, radiusPx: r.radiusPx };
  return adjustSpine(r.spine, r.radiusPx, x.adj.nose, x.adj.tail);
}
function viewBoxFor(points, W, H, aspect, pad = 0.12) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  let w = (x1 - x0) * (1 + 2 * pad), h = (y1 - y0) * (1 + 2 * pad);
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  w = Math.min(w, W); h = Math.min(h, H);
  const cx = Math.min(Math.max((x0 + x1) / 2, w / 2), W - w / 2), cy = Math.min(Math.max((y0 + y1) / 2, h / 2), H - h / 2);
  return [cx - w / 2, cy - h / 2, w, h];
}
const polyline = (pts, step = 4) => pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

// The photo, zoomed to the animal, with the measured line and the end markers.
// The box takes the crop's own shape (within limits), so nothing is ever cut off.
function photoFigure({ url, w, h, spine, frame = spine, coins, adjustable }) {
  const vb = viewBoxFor(frame, w, h, 1.1);
  const u = Math.max(vb[2], vb[3]) / 380;         // ~one screen px, in photo px
  const nose = spine[0], tail = spine[spine.length - 1];
  return html`<svg class="photo-fig${adjustable ? ' adjusting' : ''}" style="aspect-ratio:${(vb[2] / vb[3]).toFixed(3)}" viewBox="${vb.map((v) => v.toFixed(1)).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Photo with the measured line traced from nose to tail tip">
    <image href="${url}" x="0" y="0" width="${w}" height="${h}"/>
    ${coins.map((c) => html`<circle cx="${c.x}" cy="${c.y}" r="${c.r * 1.3}" fill="none" stroke="#B8E86A" stroke-width="${2 * u}" stroke-opacity="0.8"/>`)}
    <polyline points="${polyline(spine)}" fill="none" stroke="rgba(14,21,17,0.55)" stroke-width="${7 * u}" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="${polyline(spine)}" fill="none" stroke="#B8E86A" stroke-width="${3.2 * u}" stroke-linecap="round" stroke-linejoin="round"/>
    ${[['nose', nose], ['tail', tail]].map(([k, p]) => html`
      <g class="marker" data-marker="${k}" transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})">
        ${adjustable ? html`<circle r="${22 * u}" fill="rgba(184,232,106,0.18)" stroke="#B8E86A" stroke-width="${2 * u}"/>` : ''}
        <circle r="${6 * u}" fill="#fff" stroke="#0E1511" stroke-width="${2 * u}"/>
      </g>`)}
  </svg>`;
}

async function resultScreen() {
  const s = state.session;
  if (!s) { go('#home'); return null; }
  const a = state.animals.find((x) => x.id === s.animalId), sp = speciesOf(a);
  const processing = s.shots.filter((x) => x.status === 'processing').length;
  const fails = s.shots.filter((x) => x.status === 'fail');
  const sum = sessionSummary(s);
  const title = sp.measure === 'svl' ? 'Snout to vent' : isHer(a) ? 'Her length' : 'Length';
  const back = s.method === 'upload' ? '#setup' : '#camera';   // back to where the photos came from
  if (!sum) {
    return {
      html: html`
      <main class="screen result">
        <header class="bar"><a class="round" href="${back}" aria-label="Back">${icons.back()}</a>${steps(3, title)}</header>
        ${processing ? html`<div class="measuring"><div class="spinner"></div><h1>Measuring…</h1>
          <p class="dim">Finding the pennies, correcting the tilt, tracing ${them(a)} spine. A few seconds per photo.</p></div>`
        : html`<div class="measuring"><h1>Couldn’t measure these photos</h1>
          ${fails.map((f, i) => html`<p class="dim">Photo ${i + 1}: ${f.error}</p>`)}
          <a class="btn primary" href="#camera">${icons.camera()} Try again with the camera</a></div>`}
      </main>`,
      mount() { sessionListener = () => route(); },
    };
  }
  const view = goodShots(s).includes(s.viewShot) ? s.viewShot : sum.best;
  const geo = shotGeometry(view);
  const ok = goodShots(s);
  const svl = sp.measure === 'svl';
  return {
    html: html`
    <main class="screen result">
      <header class="bar">${s.adjust
        ? html`<a class="round" href="#result" data-act="adjust" aria-label="Done adjusting">${icons.back()}</a>`
        : html`<a class="round" href="${back}" aria-label="Back">${icons.back()}</a>`}${steps(3, title)}</header>
      <div class="big-num">
        <h1><span class="num" data-len>${fmtIn(sum.lengthMM)}</span><span class="unit">inches</span></h1>
        <div class="dim" data-sub>${(sum.lengthMM / 10).toFixed(1)} cm · give or take ${fmtPlusMinus(sum.plusMinusMM)} inch</div>
      </div>
      <div class="figure">${s.adjust
        ? photoFigure({ url: view.url, w: view.result.width, h: view.result.height, spine: geo.spine, frame: view.result.spine, coins: view.result.coins, adjustable: true })
        : html`<canvas class="reveal-canvas" role="img" aria-label="A string laid along ${them(a)} spine, pulled straight beside a ruler"></canvas>`}
      </div>
      <div class="fig-cap ${s.adjust ? 'ok' : 'dim'}">${s.adjust ? html`${svl ? 'Drag the tail marker to the vent.' : 'Drag a marker onto the nose or the tail tip.'} <button class="link" data-act="adjust">Done</button>` : html`Measured along the spine, ${sp.measureLabel}. <button class="link reveal-btn" data-act="reveal" aria-label="Replay the measuring string">${icons.play()} Replay</button>`}</div>
      ${ok.length > 1 ? html`<div class="shot-strip">${ok.map((x, i) => html`
        <button class="shot ${x === view ? 'on' : ''} ${x.included ? '' : 'out'}" data-shot="${i}" style="background-image:url('${x.url}')">
          <span>${x.included ? html`${fmtIn(x.lengthMM)}″` : 'left out'}</span></button>`)}</div>` : ''}
      ${!svl && !s.adjust && !processing ? html`<a class="btn play-btn" href="#play">${icons.penny()} Play Snake with your actual snake</a>` : ''}
      <section class="card sure">
        <div class="dim s">How sure is this?</div>
        ${sum.n === 1 ? html`<div class="sure-row warn">${icons.alert()} Measured from 1 photo. 3 or 4 photos as ${isHer(a) ? 'she shifts' : `${a.name || 'it'} moves`} narrow the margin.</div>`
          : sum.spreadMM <= 0.5 * IN_MM ? html`<div class="sure-row">${icons.check()} ${sum.n} photos agreed within ${fmtPlusMinus(Math.max(sum.spreadMM, 0.1))} inch</div>`
          : html`<div class="sure-row warn">${icons.alert()} ${sum.n} photos varied by ${fmtPlusMinus(sum.spreadMM)} inch. Check each one’s ends.</div>`}
        ${photoChecks(view.result, isHer(a) ? 'her' : 'it').map((c) => html`<div class="sure-row ${c.ok ? '' : 'warn'}">${c.ok ? icons.check() : icons.alert()} ${c.text}</div>`)}
        <div class="sure-row">${icons.check()} <span class="grow">${s.adjust ? 'Adjusting this photo' : view.adj ? 'Ends adjusted by you' : 'Nose and tail tip found'}</span>
          <button class="link" data-act="adjust">${s.adjust ? 'Done' : 'Adjust'}</button></div>
        ${ok.length > 1 ? html`<div class="sure-row dim">${icons.images()} <span class="grow">Showing photo ${ok.indexOf(view) + 1} of ${ok.length}</span>
          <button class="link" data-act="toggle">${view.included ? 'Leave it out' : 'Use it'}</button></div>` : ''}
        ${fails.length ? html`<div class="sure-row warn">${icons.alert()} ${fails.length} photo${fails.length > 1 ? 's' : ''} couldn’t be measured and ${fails.length > 1 ? 'were' : 'was'} skipped</div>` : ''}
        ${processing ? html`<div class="sure-row dim">Still measuring ${processing} more…</div>` : ''}
      </section>
      <div class="actions two">
        <a class="btn" href="#camera" data-act="retake">Retake</a>
        <button class="btn primary" data-act="save" ${processing ? 'disabled' : ''}>${icons.book()} Save to journal</button>
      </div>
    </main>`,
    mount() {
      sessionListener = () => route();
      const svg = app.querySelector('.photo-fig');
      // The string reveal fills the photo box (except while adjusting). It plays on
      // its own once per measurement, when every photo is in; otherwise it shows
      // the finished frame.
      let reveal = null, alive = true;
      const canvas = app.querySelector('.reveal-canvas');
      if (canvas) {
        const cam = camera(view.result.width, view.result.height, view.result.focalPx);
        const { cum } = lengthMM(cam, view.result.plane, geo.spine, geo.radiusPx);
        const animate = !s.revealed && !processing;
        if (animate) s.revealed = true;
        mountReveal(canvas, { photoUrl: view.url, spine: geo.spine, cumMM: cum, lengthMM: sum.lengthMM, animate })
          .then((r) => { if (alive) reveal = r; else r.destroy(); });
      }
      const onClick = async (e) => {
        const b = e.target.closest('[data-act],[data-shot]');
        if (!b) return;
        if (b.dataset.shot != null) { s.viewShot = ok[+b.dataset.shot]; s.adjust = false; route(); }
        else if (b.dataset.act === 'adjust') { e.preventDefault(); s.adjust = !s.adjust; s.viewShot = view; route(); }
        else if (b.dataset.act === 'toggle') {
          if (view.included && usedShots(s).length === 1) { toast('Keep at least one photo.'); return; }
          view.included = !view.included; s.viewShot = view; route();
        } else if (b.dataset.act === 'retake') { e.preventDefault(); newSession('auto'); go('#camera'); }
        else if (b.dataset.act === 'save') { b.disabled = true; b.textContent = 'Saving…'; await saveSession(); }
        else if (b.dataset.act === 'reveal') reveal?.replay();
      };
      app.addEventListener('click', onClick);
      const cleanup = () => { alive = false; reveal?.destroy(); app.removeEventListener('click', onClick); };
      if (!svg) return cleanup;
      // drag the nose / tail markers
      let drag = null;
      const toPhoto = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y]; };
      const onDown = (e) => {
        const m = e.target.closest('[data-marker]');
        if (!s.adjust || !m) return;
        drag = m; svg.setPointerCapture(e.pointerId); e.preventDefault();
      };
      const onMove = (e) => {
        if (!drag) return;
        const [x, y] = toPhoto(e);
        drag.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        drag.dataset.x = x; drag.dataset.y = y;
      };
      const onUp = () => {
        if (!drag) return;
        const k = drag.dataset.marker, pt = [+drag.dataset.x, +drag.dataset.y];
        drag = null;
        if (!Number.isFinite(pt[0])) return;
        const cur = shotGeometry(view);
        view.adj = { nose: k === 'nose' ? pt : cur.spine[0], tail: k === 'tail' ? pt : cur.spine[cur.spine.length - 1] };
        view.lengthMM = remeasure(view.result, view.adj.nose, view.adj.tail);
        s.viewShot = view; route();
      };
      svg.addEventListener('pointerdown', onDown);
      svg.addEventListener('pointermove', onMove);
      svg.addEventListener('pointerup', onUp);
      svg.addEventListener('pointercancel', onUp);
      return cleanup;
    },
  };
}

// ================================================================= PLAY
// The snake game, opened from the result: the snake just measured eats the pennies
// that measured it. Back returns to the result, which is untouched.
async function playScreen() {
  const s = state.session, sum = s && sessionSummary(s);
  if (!sum) { go('#home'); return null; }
  const a = state.animals.find((x) => x.id === s.animalId);
  return {
    html: html`
    <main class="screen play">
      ${topBar('#result', 'Snake, with your actual snake')}
      <div class="play-score"><span><span class="num" data-in></span> <span class="dim">inches</span></span><span class="dim" data-n></span></div>
      <div class="play-box">
        <canvas class="play-canvas" role="img" aria-label="Game: steer the snake to the pennies"></canvas>
        <div class="play-hint glass" data-hint>Drag anywhere to steer.<br>Each penny adds ¾ inch.</div>
        <div class="play-over" data-over hidden>
          <div class="serif play-over-title">Bonk.</div><div>${isHer(a) ? 'She’s' : 'Your snake is'} fine.</div>
          <div class="dim" data-final></div><div data-best></div>
          <button class="btn primary" data-again>Play again</button>
        </div>
      </div>
    </main>`,
    mount() {
      const q = (sel) => app.querySelector(sel);
      const pennies = (n) => `${n} ${n === 1 ? 'penny' : 'pennies'}`;
      let game = null, alive = true;
      mountGame(q('.play-canvas'), {
        shots: usedShots(s).map((x) => {
          const r = x.result, g = shotGeometry(x);
          return { photoUrl: x.url, ...g, cumMM: lengthMM(camera(r.width, r.height, r.focalPx), r.plane, g.spine, g.radiusPx).cum, body: r.body || r.outline, coins: r.coins };
        }),
        startIn: +fmtIn(sum.lengthMM),
        onStart: () => { q('[data-hint]').hidden = true; },
        onChange: (g) => { if (!alive) return; q('[data-in]').textContent = g.inches().toFixed(1); const best = store.bestScore(s.animalId); q('[data-n]').textContent = pennies(g.eaten) + (best ? ` · best ${best}` : ''); },
        onOver: (g) => {
          const isBest = store.recordScore(s.animalId, g.eaten);
          q('[data-final]').textContent = `${g.inches().toFixed(1)} inches, ${pennies(g.eaten)} eaten`;
          q('[data-best]').textContent = isBest ? 'New best score!' : `Best: ${pennies(store.bestScore(s.animalId))}`;
          q('[data-over]').hidden = false;
        },
      }).then((g) => { if (alive) game = g; else g.destroy(); }, (err) => { if (alive) toast(`Couldn’t start the game: ${err.message}`, 'warn'); });
      q('[data-again]').addEventListener('click', () => { q('[data-over]').hidden = true; q('[data-hint]').hidden = false; game?.restart(); });
      return () => { alive = false; game?.destroy(); };
    },
  };
}

async function saveSession() {
  const s = state.session, a = state.animals.find((x) => x.id === s.animalId), sp = speciesOf(a);
  const sum = sessionSummary(s);
  const best = sum.best, geo = shotGeometry(best);
  const id = (crypto.randomUUID && crypto.randomUUID()) || `m${Date.now()}`;
  const disp = await resized(best.blob, 2048);
  const thumb = await resized(best.blob, 360, 0.8);
  const k = disp.scale;
  const sc = (p) => [+(p[0] * k).toFixed(1), +(p[1] * k).toFixed(1)];
  const m = {
    id, animalId: a.id, takenAt: new Date().toISOString(),
    lengthMM: sum.lengthMM, plusMinusMM: sum.plusMinusMM, spreadMM: sum.spreadMM, nPhotos: sum.n,
    perPhotoMM: usedShots(s).map((x) => x.lengthMM), tiltDeg: sum.tiltDeg, nPennies: sum.nPennies,
    method: (s.method === 'upload' ? 'gallery photos' : 'live camera') + (usedShots(s).some((x) => x.adj) ? ', ends adjusted' : ''),
    measuredLabel: sp.measureLabel,
    photo: { w: disp.width, h: disp.height, spine: geo.spine.filter((_, i) => i % 6 === 0 || i === geo.spine.length - 1).map(sc),
      coins: best.result.coins.map((c) => ({ x: +(c.x * k).toFixed(1), y: +(c.y * k).toFixed(1), r: +(c.r * k).toFixed(1) })) },
    synced: false,
  };
  await store.putBlob(`${id}:display`, disp.blob);
  await store.putBlob(`${id}:thumb`, thumb.blob);
  if (sync.configured()) await store.putBlob(`${id}:original`, best.blob);
  await store.putMeasurement(m);
  newSession('auto');
  state.session = null;
  buzz(20);
  toast(sync.configured() ? 'Saved. Sending to your Google Sheet…' : 'Saved to your journal.');
  sync.syncPending();
  go(`#journal/${a.id}`);
}

// ================================================================= JOURNAL
function growthChart(ms, sp) {
  const W = 326, H = 132, L = 34, R = 318, T = 14, B = 104;
  const vals = ms.map((m) => m.lengthMM / IN_MM);
  let lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1);
  if (hi - lo < 4) { const c = (hi + lo) / 2; lo = Math.floor(c - 2); hi = Math.ceil(c + 2); }
  const t0 = new Date(ms[0].takenAt).getTime();
  const tEnd = Math.max(new Date(ms[ms.length - 1].takenAt).getTime(), t0 + 90 * 864e5);   // at least ~3 months wide
  const x = (t) => L + 16 + ((t - t0) / (tEnd - t0)) * (R - L - 24);
  const y = (v) => B - ((v - lo) / (hi - lo)) * (B - T);
  const ticks = [lo, (lo + hi) / 2, hi];
  const months = [];
  const d = new Date(t0); d.setDate(1);
  while (d.getTime() <= tEnd) { if (d.getTime() >= t0 - 31 * 864e5) months.push(new Date(d)); d.setMonth(d.getMonth() + 1); }
  const step = Math.ceil(months.length / 5);
  const pts = ms.map((m) => [x(new Date(m.takenAt).getTime()), y(m.lengthMM / IN_MM), m]);
  const last = pts[pts.length - 1];
  return html`<svg width="100%" viewBox="0 0 ${W} ${H}" role="img" aria-label="Growth chart: ${ms.map((m) => `${fmtIn(m.lengthMM)} inches on ${fmtDate(m.takenAt)}`).join('; ')}">
    <g stroke="#2A3830" stroke-width="1">${ticks.map((v) => html`<path d="M${L} ${y(v)}H${R + 4}"/>`)}</g>
    <g font-family="Inter Tight, system-ui, sans-serif" font-size="12" fill="#A9B3A4">
      ${ticks.map((v) => html`<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(1)}</text>`)}
      ${months.filter((_, i) => i % step === 0).map((mo) => html`<text x="${Math.max(L + 10, x(mo.getTime()))}" y="${H - 6}" text-anchor="middle">${mo.toLocaleDateString('en-US', { month: 'short' })}</text>`)}
    </g>
    ${pts.length > 1 ? html`<path d="M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}" stroke="#B8E86A" stroke-width="2" fill="none"/>`
      : html`<path d="M${last[0]} ${last[1]}L${x(t0 + 60 * 864e5)} ${last[1] - 7}" stroke="#B8E86A" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="4 5" fill="none"/>
             <circle cx="${x(t0 + 60 * 864e5)}" cy="${last[1] - 7}" r="7" fill="none" stroke="#B8E86A" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="3 3"/>`}
    ${pts.map(([px, py, m]) => { const e = ((m.plusMinusMM / IN_MM) / (hi - lo)) * (B - T); return html`<path d="M${px} ${(py - e).toFixed(1)}v${(2 * e).toFixed(1)}" stroke="#B8E86A" stroke-width="2"/><circle cx="${px}" cy="${py}" r="${m === last[2] ? 6 : 4.5}" fill="#B8E86A"/>`; })}
    <text x="${Math.min(last[0] + 10, R - 30)}" y="${last[1] - 12}" font-family="Newsreader, Georgia, serif" font-size="15" fill="#EEF0E6">${fmtIn(last[2].lengthMM)}</text>
  </svg>`;
}

function syncChip(ms) {
  if (!sync.configured()) return html`<a class="chip" href="#settings">${icons.cloud()} Connect Sheet</a>`;
  const pending = ms.filter((m) => !m.synced);
  if (!pending.length) return html`<span class="chip ok">${icons.check(14)} Synced to Sheet</span>`;
  if (pending.some((m) => m.syncError)) return html`<a class="chip warn" href="#settings">${icons.alert()} Sync problem</a>`;
  return html`<span class="chip">${icons.cloud()} ${pending.length} sending…</span>`;
}

async function journalScreen(id) {
  state.animals = await store.animals();
  const a = animal(id || state.current) || animal('hognose');
  state.current = a.id;
  const sp = speciesOf(a);
  const ms = await store.measurements(a.id);
  const latest = ms[ms.length - 1];
  const heroUrl = latest ? await blobUrl(`${latest.id}:display`) : null;
  const heroCrop = heroUrl ? cropImg(heroUrl, latest.photo.w, latest.photo.h, headPoint(latest.photo), 2.4, 350 / 112, '', [0.74, 0.5]) : null;
  const hero = heroCrop ? heroCrop.img : illustration(sp);
  const heroFlip = heroCrop && heroCrop.at[0] < 50;     // her head is on the left: put the words on the right
  const thumbs = await Promise.all(ms.map((m) => blobUrl(`${m.id}:thumb`)));
  return {
    html: html`
    <main class="screen journal">
      ${topBar('#home', 'Field journal', html`<span data-sync>${syncChip(ms)}</span>`)}
      <section class="hero${heroFlip ? ' flip' : ''}">${hero}<div class="hero-shade"></div>
        <div class="hero-text"><h1>${animalName(a)}</h1>
          <div>${sp.common}${a.sex ? ` · ${a.sex}` : ''}</div><div class="latin">${sp.latin}</div></div></section>
      ${ms.length ? html`
      <section class="card chart">
        <div class="card-head"><b>${sp.measure === 'svl' ? 'Snout–vent over time' : 'Length over time'}</b><span class="dim s">inches</span></div>
        ${growthChart(ms, sp)}
        <div class="dim s pad">${ms.length === 1 ? `One measurement so far. Measure again in a few weeks and ${isHer(a) ? 'her' : 'the'} growth curve starts drawing itself.`
          : `${ms.length} measurements. ${(() => { const d = (ms[ms.length - 1].lengthMM - ms[0].lengthMM) / IN_MM; return Math.abs(d) < 0.2 ? 'Holding steady.' : d > 0 ? `Up ${d.toFixed(1)} in since ${fmtDate(ms[0].takenAt, { month: 'short', day: 'numeric' })}.` : `Down ${(-d).toFixed(1)} in since the first, within the measuring wobble.`; })()}`}</div>
      </section>
      <section class="entries">${[...ms].reverse().map((m) => html`
        <a class="entry" href="#entry/${m.id}">
          ${thumbs[ms.indexOf(m)] ? html`<img src="${thumbs[ms.indexOf(m)]}" alt="">` : html`<span class="thumb-ph"></span>`}
          <span class="grow"><b>${fmtDate(m.takenAt)}</b><span class="dim s">${m.nPhotos} photo${m.nPhotos > 1 ? 's' : ''} · tilt corrected${m.synced || !sync.configured() ? '' : ' · not synced yet'}</span></span>
          <span class="entry-num"><span class="num">${fmtIn(m.lengthMM)} in</span><span class="dim s">± ${fmtPlusMinus(m.plusMinusMM)} in</span></span>
        </a>`)}</section>`
      : html`<section class="card empty-state"><b>No measurements yet</b><p class="dim">The first one takes about a minute.</p>
        <a class="btn primary" href="#setup">Measure ${them(a)} ${icons.arrow()}</a></section>`}
      <section class="notes"><h2 class="serif">Field notes</h2>
        ${sp.notes.map((n) => html`<div class="note-row">${icons.leaf()}<span>${n}</span></div>`)}</section>
      <a class="row-card link-card" href="#species/${sp.id}">
        <span class="avatar">${raw(`<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">${sp.icon}</svg>`)}</span>
        <span class="grow"><span class="row-title">Natural history</span><span class="latin dim">${sp.latin}</span></span>${icons.arrow()}</a>
    </main>`,
    mount() {
      const off = sync.onChange(async () => {
        const el = app.querySelector('[data-sync]');
        if (el) el.innerHTML = String(syncChip(await store.measurements(a.id)));
      });
      return off;
    },
  };
}

// ================================================================= ENTRY (one saved measurement)
async function entryScreen(id) {
  const m = await store.getMeasurement(id);
  if (!m) { go('#home'); return null; }
  state.animals = await store.animals();
  const a = animal(m.animalId), sp = speciesOf(a);
  const url = await blobUrl(`${m.id}:display`);
  const sheetUrl = store.settings().sheetUrl;
  return {
    html: html`
    <main class="screen result">
      ${topBar(`#journal/${a.id}`, fmtDate(m.takenAt, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}
      <div class="big-num"><h1><span class="num">${fmtIn(m.lengthMM)}</span><span class="unit">inches</span></h1>
        <div class="dim">${(m.lengthMM / 10).toFixed(1)} cm · give or take ${fmtPlusMinus(m.plusMinusMM)} inch · ${m.measuredLabel}</div></div>
      ${url ? html`<div class="figure">${photoFigure({ url, w: m.photo.w, h: m.photo.h, spine: m.photo.spine, coins: m.photo.coins })}</div>` : ''}
      <section class="card sure">
        <div class="sure-row">${icons.images()} ${m.nPhotos} photo${m.nPhotos > 1 ? 's' : ''}: ${m.perPhotoMM.map((v) => `${fmtIn(v)}″`).join(' · ')}</div>
        <div class="sure-row">${icons.check()} Tilt of ${m.tiltDeg.toFixed(0)}° corrected using ${m.nPennies} pennies</div>
        <div class="sure-row">${icons.camera()} ${m.method[0].toUpperCase() + m.method.slice(1)}</div>
        <div class="sure-row ${m.synced ? '' : 'warn'}">${m.synced ? icons.check() : icons.cloud()}
          <span class="grow">${m.synced ? `In your Google Sheet${m.sheetRow ? `, row ${m.sheetRow}` : ''}` : m.syncError ? `Not synced: ${m.syncError}` : sync.configured() ? 'Waiting to sync' : 'Only on this phone'}</span>
          ${m.synced && sheetUrl ? html`<a class="link" href="${sheetUrl}" target="_blank" rel="noopener">Open</a>` : ''}</div>
      </section>
      <button class="btn danger" data-act="delete">${icons.trash()} Delete from this phone</button>
    </main>`,
    mount() {
      app.querySelector('[data-act="delete"]').addEventListener('click', async () => {
        const msg = m.synced ? 'Delete this measurement from the phone? The row in your Google Sheet stays.' : 'Delete this measurement? It hasn’t reached your Google Sheet, so it will be gone for good.';
        if (!confirm(msg)) return;
        await store.deleteMeasurement(m.id);
        toast('Deleted.');
        go(`#journal/${a.id}`);
      });
    },
  };
}

// ================================================================= SPECIES PLATE
function sizeRuler(sp, mine) {
  const W = 322, X = (v) => 1 + (v / sp.size.max) * (W - 2);
  const rows = [28, 52];
  return html`<svg width="100%" viewBox="0 0 ${W} 104" role="img" aria-label="Ruler from 0 to ${sp.size.max} inches. ${sp.size.bands.map((b) => `${b.label} about ${b.from} to ${b.to} inches`).join('. ')}.${mine ? ` Yours: ${mine.toFixed(1)} inches.` : ''}">
    ${mine ? html`<path d="M${X(Math.min(mine, sp.size.max))} 14V84" stroke="#B8E86A" stroke-width="2"/><circle cx="${X(Math.min(mine, sp.size.max))}" cy="84" r="4.5" fill="#B8E86A"/>
      <text x="${X(Math.min(mine, sp.size.max)) + (mine > sp.size.max / 2 ? -6 : 6)}" y="12" text-anchor="${mine > sp.size.max / 2 ? 'end' : 'start'}" font-family="Newsreader, Georgia, serif" font-size="15" fill="#B8E86A">yours, ${mine.toFixed(1)} in</text>` : ''}
    ${sp.size.bands.map((b, i) => html`<rect x="${X(b.from)}" y="${rows[i % 2]}" width="${X(b.to) - X(b.from)}" height="20" rx="10" fill="${i ? '#4A5C3A' : '#33473A'}"/>
      <text x="${(X(b.from) + X(b.to)) / 2}" y="${rows[i % 2] + 14}" text-anchor="middle" font-family="Inter Tight, system-ui, sans-serif" font-size="11" fill="#EEF0E6">${b.label}</text>`)}
    <path d="M0 84H${W}" stroke="#5E6B5B" stroke-width="1.5"/>
    <g stroke="#5E6B5B" stroke-width="1.5">${sp.size.ticks.map((t) => html`<path d="M${X(t)} 84v-8"/>`)}</g>
    <g font-family="Inter Tight, system-ui, sans-serif" font-size="11" fill="#A9B3A4">${sp.size.ticks.map((t, i) => html`<text x="${X(t)}" y="100" text-anchor="${i === 0 ? 'start' : i === sp.size.ticks.length - 1 ? 'end' : 'middle'}">${t}${i === sp.size.ticks.length - 1 ? ' in' : ''}</text>`)}</g>
  </svg>`;
}

async function speciesScreen(id) {
  const sp = SPECIES[id] || SPECIES.hognose;
  state.animals = await store.animals();
  const a = state.animals.find((x) => x.species === sp.id);
  const lp = a ? await latestPhoto(a) : null;
  const fig = (n, title) => html`<div class="fig-head"><span class="fig-n">Fig. ${n}</span><h2>${title}</h2></div>`;
  let hero = illustration(sp), callout = '';
  if (lp && lp.url) {
    const c = cropImg(lp.url, lp.m.photo.w, lp.m.photo.h, lp.m.photo.spine[0], 2.6, 350 / 250, `${animalName(a)}, photographed from above`);
    hero = c.img;
    callout = html`<span class="callout-dot" style="left:${c.at[0]}%;top:${c.at[1]}%"></span><span class="callout" style="left:${Math.min(c.at[0] + 6, 62)}%;top:${Math.max(c.at[1] - 22, 4)}%">${sp.callout}</span>`;
  }
  return {
    html: html`
    <main class="screen species">
      ${topBar(a ? `#journal/${a.id}` : '#home', 'Natural history')}
      <section class="plate-head">
        <div class="plate-hero">${hero}${callout}</div>
        <div><h1 class="latin-title">${sp.latin}</h1><div class="dim s">${sp.author}</div></div>
        <div class="facts"><div><span class="dim s">Common name</span><b>${sp.common}</b></div>
          <div><span class="dim s">Family</span><b>${sp.family}</b></div><div><span class="dim s">Status</span><b>${sp.status}</b></div></div>
      </section>
      <section class="plate">${fig(1, sp.measure === 'svl' ? 'Snout to vent, in context' : `${a && isHer(a) ? 'Her' : 'Their'} size, in context`)}
        <div class="card">${sizeRuler(sp, lp ? lp.m.lengthMM / IN_MM : null)}</div><p>${sp.size.note}</p></section>
      <section class="plate">${fig(2, sp.habitat.title)}
        ${raw(`<svg class="scene" viewBox="0 0 350 132" role="img" aria-label="${sp.habitat.title}">${sp.habitat.svg}</svg>`)}<p>${sp.habitat.text}</p></section>
      <section class="plate">${fig(3, sp.behaviour.title)}
        <div class="behaviour">${sp.behaviour.steps.map((b, i) => html`<div class="card b-card">
          ${raw(`<svg width="48" height="40" viewBox="0 0 48 40" aria-hidden="true">${b.svg}</svg>`)}
          <b>${i + 1} · ${b.name}</b><span class="dim s">${b.text}</span></div>`)}</div></section>
      <section class="plate">${fig(4, sp.anatomy.title)}
        ${raw(`<svg class="scene bare" viewBox="0 0 350 96" role="img" aria-label="${sp.anatomy.title}">${sp.anatomy.svg}</svg>`)}<p>${sp.anatomy.text}</p></section>
      <section class="stat-pair big">${sp.stats.map((st) => html`<div class="card"><span class="dim s">${st.label}</span><div class="num">${st.value}</div><span class="dim s">${st.text}</span></div>`)}</section>
    </main>`,
  };
}

// ================================================================= SETTINGS
async function settingsScreen() {
  state.animals = await store.animals();
  const st = store.settings();
  const pending = (await store.measurements()).filter((m) => !m.synced);
  return {
    html: html`
    <main class="screen settings">
      ${topBar('#home', 'Settings')}
      <section class="card form">
        <h2 class="serif">Google Sheet</h2>
        <p class="dim s">Each measurement becomes a row in a Sheet called “Snake log” in your Google Drive, with its photos in a “Snake log photos” folder. It runs through a small script in your own Google account; the link and the secret below are stored only on this phone.</p>
        <label>Web-app URL<input data-url type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" value="${st.scriptUrl || ''}"></label>
        <label>Secret token<input data-token type="password" autocomplete="off" placeholder="from the script’s Execution log" value="${st.token || ''}"></label>
        <div class="row-btns"><button class="btn primary" data-act="test">Test and save</button>
          ${st.sheetUrl ? html`<a class="btn" href="${st.sheetUrl}" target="_blank" rel="noopener">Open Sheet</a>` : ''}</div>
        <div class="status" data-status>${sync.configured() ? (pending.length ? `${pending.length} measurement${pending.length > 1 ? 's' : ''} waiting to sync.` : 'Connected. Everything is synced.') : 'Not connected yet.'}
          ${pending.some((m) => m.syncError) ? html`<br><span class="warn">Last error: ${pending.find((m) => m.syncError).syncError}</span>` : ''}</div>
        ${pending.length && sync.configured() ? html`<button class="btn" data-act="sync">Sync now</button>` : ''}
      </section>
      <section class="card form">
        <h2 class="serif">Connect it, once</h2>
        <ol class="howto">
          <li>Tap <b>Copy the script</b>, then open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a> (new project) and paste it over the sample code.</li>
          <li>Pick <b>setup</b> in the toolbar and press <b>Run</b>. Approve access; it’s your own script. The log shows your secret token.</li>
          <li><b>Deploy → New deployment → Web app</b>. Execute as <b>Me</b>, access <b>Anyone</b>. Copy the URL.</li>
          <li>Paste the URL and token above and tap <b>Test and save</b>.</li>
        </ol>
        <button class="btn" data-act="copy">Copy the script</button>
        <p class="dim s">Easiest on a computer: open this same page there, or copy the script from the project’s google folder on GitHub.</p>
      </section>
      <section class="card form">
        <h2 class="serif">Your animals</h2>
        ${state.animals.map((x) => html`<label>${speciesOf(x).common}<input data-name="${x.id}" value="${x.name}" placeholder="${animalName(x)}"></label>`)}
        <button class="btn" data-act="names">Save names</button>
      </section>
      <section class="card form">
        <h2 class="serif">How accurate is it?</h2>
        <p class="dim s">The pennies are the ruler: each is exactly 19.05 mm across. From their slightly oval outlines the app works out how the phone was tilted and corrects for it, then measures along the middle of the body in 3-D, allowing for the body’s height above the tray. On the first test photos, four photos agreed within ¼ inch, and checks that hid one penny at a time moved single-photo results by about 1–2%. A string-and-tape check is the honest final test.</p>
      </section>
    </main>`,
    mount() {
      const $ = (s) => app.querySelector(s);
      const status = (t, cls = '') => { $('[data-status]').innerHTML = String(html`<span class="${cls}">${t}</span>`); };
      const onClick = async (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'test') {
          const url = $('[data-url]').value.trim(), token = $('[data-token]').value.trim();
          if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { status('That doesn’t look like an Apps Script web-app URL (it starts with https://script.google.com/macros/…).', 'warn'); return; }
          if (!token) { status('Paste the secret token too.', 'warn'); return; }
          status('Testing…');
          try { await sync.ping(url, token); status('Connected. Your Sheet is ready.', 'ok'); sync.syncPending(); }
          catch (err) { status(`Didn’t work: ${err.message}`, 'warn'); }
        }
        if (b.dataset.act === 'sync') { status('Syncing…'); await sync.syncPending(); route(); }
        if (b.dataset.act === 'copy') {
          try { const code = await (await fetch('google/Code.gs')).text(); await navigator.clipboard.writeText(code); toast('Script copied.'); }
          catch { toast('Couldn’t copy here. Open google/Code.gs from the project on GitHub.', 'warn'); }
        }
        if (b.dataset.act === 'names') {
          for (const x of state.animals) { x.name = app.querySelector(`[data-name="${x.id}"]`).value.trim(); await store.putAnimal(x); }
          toast('Names saved.');
        }
      };
      app.addEventListener('click', onClick);
      return () => app.removeEventListener('click', onClick);
    },
  };
}

const SCREENS = { home: homeScreen, setup: setupScreen, camera: cameraScreen, result: resultScreen, play: playScreen, journal: journalScreen, entry: entryScreen, species: speciesScreen, settings: settingsScreen };

// ---------------------------------------------------------------- start
(async () => {
  if (store.IS_BETA) { document.body.classList.add('beta'); document.title = 'Snake Measure (test)'; }
  state.current = store.settings().current || 'hognose';
  state.animals = await store.animals();
  if (!animal()) state.current = 'hognose';
  window.addEventListener('hashchange', route);
  await route();
  sync.syncPending();
})();
