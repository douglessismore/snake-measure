// Runs the measuring engine off the main thread on one full-resolution photo.
import { measure } from './engine.js';

self.onmessage = async (e) => {
  const { id, blob } = e.data;
  try {
    const bmp = await createImageBitmap(blob);          // applies the photo's EXIF rotation
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    bmp.close();
    const im = g.getImageData(0, 0, c.width, c.height);
    const result = measure({ data: im.data, width: im.width, height: im.height, channels: 4 });
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, code: err.code || 'error', message: err.code ? err.message : `Couldn’t measure this photo (${err.message}).` });
  }
};
