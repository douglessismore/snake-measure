// Photo helpers: smaller copies for the journal, and the annotated copy that goes
// to Google Drive (spine traced nose to tail, pennies circled, length stamped).
import { fmtIn, fmtPlusMinus, fmtDate } from './ui.js';

async function bitmap(blob) { return createImageBitmap(blob); }

export async function resized(blob, maxSide, quality = 0.86) {
  const bmp = await bitmap(blob);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const out = await c.convertToBlob({ type: 'image/jpeg', quality });
  return { blob: out, width: c.width, height: c.height, scale: k, srcWidth: bmp.width, srcHeight: bmp.height };
}

// geometry: { spine:[[x,y]...], coins:[{x,y,r}] } in the given photo's own pixels
export async function annotated(blob, geometry, m, label) {
  const bmp = await bitmap(blob);
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const W = Math.round(bmp.width * k), H = Math.round(bmp.height * k);
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  g.drawImage(bmp, 0, 0, W, H);
  const s = (p) => [p[0] * k, p[1] * k];
  const lw = Math.max(3, W / 300);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = 'rgba(14,21,17,0.55)'; g.lineWidth = lw * 2.4;
  const path = () => { g.beginPath(); geometry.spine.forEach((p, i) => { const [x, y] = s(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); };
  path(); g.stroke();
  g.strokeStyle = '#B8E86A'; g.lineWidth = lw; path(); g.stroke();
  for (const coin of geometry.coins) {
    g.beginPath(); g.arc(coin.x * k, coin.y * k, coin.r * k * 1.25, 0, Math.PI * 2);
    g.strokeStyle = '#B8E86A'; g.lineWidth = lw * 0.6; g.stroke();
  }
  for (const p of [geometry.spine[0], geometry.spine[geometry.spine.length - 1]]) {
    const [x, y] = s(p);
    g.beginPath(); g.arc(x, y, lw * 2.6, 0, Math.PI * 2); g.fillStyle = '#FFFFFF'; g.fill();
    g.lineWidth = lw * 0.8; g.strokeStyle = '#0E1511'; g.stroke();
  }
  const fs = Math.round(W / 22), pad = Math.round(fs * 0.6);
  g.fillStyle = 'rgba(14,21,17,0.82)';
  g.fillRect(0, H - fs * 2.6, W, fs * 2.6);
  g.fillStyle = '#EEF0E6'; g.font = `${fs}px Georgia, serif`; g.textBaseline = 'middle';
  g.fillText(`${fmtIn(m.lengthMM)} in`, pad, H - fs * 1.3);
  g.font = `${Math.round(fs * 0.45)}px system-ui, sans-serif`; g.fillStyle = '#C3CBBE';
  const sub = `${(m.lengthMM / 10).toFixed(1)} cm · ± ${fmtPlusMinus(m.plusMinusMM)} in · ${label} · ${fmtDate(m.takenAt)}`;
  g.fillText(sub, pad + g.measureText('000.0 in').width * 2.3, H - fs * 1.3);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
