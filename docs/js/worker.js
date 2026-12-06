// Runs the heavy work off the main thread on one full-resolution photo:
// measuring it, or unrolling her body into a straight strip for the reveal.
import { measure } from './engine.js';
import { unroll } from './unroll.js';

const REVEAL_PX_PER_MM = 4;

async function pixels(blob) {
  const bmp = await createImageBitmap(blob);            // applies the photo's EXIF rotation
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const im = g.getImageData(0, 0, c.width, c.height);
  return { data: im.data, width: im.width, height: im.height, channels: 4 };
}

self.onmessage = async (e) => {
  const { id, blob, unroll: u } = e.data;
  try {
    const img = await pixels(blob);
    if (u) {
      const s = unroll(img, u.result, u.adj, REVEAL_PX_PER_MM);
      const cols = new Float32Array(s.cols.length * 5);   // x, y, tx, ty, px/mm per column
      s.cols.forEach((c, i) => cols.set([c.x, c.y, c.tx, c.ty, c.k], i * 5));
      const strip = { data: s.data, width: s.width, height: s.height, ppm: s.ppm, lengthMM: s.lengthMM, cols };
      self.postMessage({ id, ok: true, strip }, [s.data.buffer, cols.buffer]);
      return;
    }
    self.postMessage({ id, ok: true, result: measure(img) });
  } catch (err) {
    self.postMessage({ id, ok: false, code: err.code || 'error', message: err.code ? err.message : `Couldn’t measure this photo (${err.message}).` });
  }
};
