// What the device can handle. Every effect checks these so phones, old laptops and
// people who asked for less motion still get a fast, calm page.

let webgl;
export function canWebGL() {
  if (webgl !== undefined) return webgl;
  try {
    const c = document.createElement('canvas');
    webgl = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    webgl = false;
  }
  return webgl;
}

export const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Mouse or trackpad (hover effects, tilt, magnetic buttons)
export const finePointer = () => Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);

// Phones and low-end machines: fewer particles, lower resolution, no post-processing
export function lowPower() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  return window.innerWidth < 760 || cores <= 4 || mem <= 4;
}

// Device pixel ratio range for WebGL canvases
export const dprRange = () => (lowPower() ? [1, 1.25] : [1, 1.75]);
