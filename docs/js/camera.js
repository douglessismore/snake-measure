// Camera, motion sensor, and full-resolution capture.
import { tiltFromGravity } from './guide.js';

export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t open the camera. Use Chrome on the phone, over https.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 }, aspectRatio: { ideal: 4 / 3 } },
  });
  video.srcObject = stream;
  video.muted = true; video.playsInline = true;
  await video.play();
  const track = stream.getVideoTracks()[0];
  const ic = 'ImageCapture' in window ? new window.ImageCapture(track) : null;
  let wake = null;
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
  return {
    video, stream, track, ic,
    stop() { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; wake?.release?.().catch(() => {}); },
  };
}

// A still that never arrives would lock up the shutter: give up and use a video frame.
const within = (ms, p) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('timeout')), ms); })]);

// Full-resolution still (ImageCapture), else the best video frame we can grab.
export async function takePhoto(cam) {
  if (cam.ic) {
    try {
      const caps = await within(2000, cam.ic.getPhotoCapabilities());
      const opts = {};
      if (caps.imageWidth?.max) { opts.imageWidth = caps.imageWidth.max; opts.imageHeight = caps.imageHeight.max; }
      if (caps.fillLightMode?.includes('off')) opts.fillLightMode = 'off';
      return await within(5000, cam.ic.takePhoto(opts));
    } catch (err) {
      if (err.message !== 'timeout') try { return await within(5000, cam.ic.takePhoto()); } catch { /* fall through to a video frame */ }
    }
  }
  const v = cam.video, c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.95));
}

// Smoothed gravity + how much the phone is moving. Calls back on every event.
export function watchMotion(cb) {
  let g = null, spin = 0, seen = false;
  const onMotion = (e) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    seen = true;
    const k = 0.25;
    g = g ? { x: g.x + k * (a.x - g.x), y: g.y + k * (a.y - g.y), z: g.z + k * (a.z - g.z) } : { x: a.x, y: a.y, z: a.z };
    const r = e.rotationRate;
    const s = r ? Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0) : 0;
    spin = spin + 0.3 * (s - spin);                // deg/s, smoothed
    cb({ ...tiltFromGravity(g.x, g.y, g.z), spin });
  };
  window.addEventListener('devicemotion', onMotion);
  // no events within a second = no sensor (desktop): report that once
  const t = setTimeout(() => { if (!seen) cb(null); }, 1000);
  return () => { clearTimeout(t); window.removeEventListener('devicemotion', onMotion); };
}
