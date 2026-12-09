// A gyroscope of three interlocking rings made of gold particles, drawn in 3D on a 2D canvas.
// Used by the intro (particles fly in, form the rings, then shrink around the logo)
// and as the animated background on the login and customer pages.

const RING_TILTS = [
  { rx: 1.2, ry: 0 },
  { rx: 1.2, ry: (Math.PI * 2) / 3 },
  { rx: 1.2, ry: (Math.PI * 4) / 3 },
];
const RING_COLORS = [
  [250, 204, 21],
  [253, 230, 138],
  [234, 179, 8],
];

const rand = (a, b) => a + Math.random() * (b - a);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function createRings(perRing = 650, stars = 140) {
  const parts = [];
  RING_TILTS.forEach((tilt, ring) => {
    for (let i = 0; i < perRing; i++) {
      // Gaussian-ish thickness so each ring has a bright core and a soft edge
      const spread = (Math.random() + Math.random() + Math.random() - 1.5) * 0.06;
      parts.push({
        ring,
        a: Math.random() * Math.PI * 2,
        rr: 1 + spread,
        z: (Math.random() - 0.5) * 0.05,
        size: rand(0.5, 1.7),
        tw: Math.random() * Math.PI * 2,
        // where the particle starts when the rings assemble (a big sphere around the screen)
        sx: rand(-2.6, 2.6),
        sy: rand(-1.8, 1.8),
        sz: rand(-2, 2),
        delay: Math.random() * 0.35,
      });
    }
  });
  const field = Array.from({ length: stars }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.3, 1.2), tw: Math.random() * 6.28 }));
  return { parts, field };
}

// opts: cx, cy, R (ring radius px), t (seconds), assemble (0..1), spin (extra spin speed),
// tiltX / tiltY (mouse parallax in radians), alpha (overall), stars (bool)
export function drawRings(ctx, w, h, model, opts) {
  const { cx, cy, R, t, assemble = 1, spin = 0, tiltX = 0, tiltY = 0, alpha = 1, stars = true } = opts;
  ctx.globalCompositeOperation = 'lighter';

  if (stars) {
    for (const s of model.field) {
      const a = (0.25 + 0.35 * Math.sin(t * 1.3 + s.tw)) * alpha;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(s.x * w, s.y * h, s.s, s.s);
    }
  }

  const gy = t * 0.25 + tiltY; // whole gyroscope turns slowly
  const gx = 0.32 + tiltX;
  const cgy = Math.cos(gy);
  const sgy = Math.sin(gy);
  const cgx = Math.cos(gx);
  const sgx = Math.sin(gx);
  const focal = 2.8;
  const ringSpin = [0.55, -0.42, 0.33];

  for (const p of model.parts) {
    const tilt = RING_TILTS[p.ring];
    const ang = p.a + t * (ringSpin[p.ring] + spin * (p.ring === 1 ? -1 : 1));
    // point on the ring, in the ring's own plane
    let x = Math.cos(ang) * p.rr;
    let y = Math.sin(ang) * p.rr;
    let z = p.z;
    // tilt the ring plane (about X, then about Y)
    const cx1 = Math.cos(tilt.rx);
    const sx1 = Math.sin(tilt.rx);
    let y2 = y * cx1 - z * sx1;
    let z2 = y * sx1 + z * cx1;
    y = y2;
    z = z2;
    const cy1 = Math.cos(tilt.ry);
    const sy1 = Math.sin(tilt.ry);
    let x2 = x * cy1 + z * sy1;
    z2 = -x * sy1 + z * cy1;
    x = x2;
    z = z2;

    // fly in from the scatter position while assembling
    let k = 1;
    if (assemble < 1) {
      k = easeInOut(Math.min(1, Math.max(0, (assemble - p.delay) / (1 - p.delay))));
      x = p.sx + (x - p.sx) * k;
      y = p.sy + (y - p.sy) * k;
      z = p.sz + (z - p.sz) * k;
    }

    // global rotation
    x2 = x * cgy + z * sgy;
    z2 = -x * sgy + z * cgy;
    x = x2;
    z = z2;
    y2 = y * cgx - z * sgx;
    z2 = y * sgx + z * cgx;
    y = y2;
    z = z2;

    const persp = focal / (focal + z);
    const px = cx + x * R * persp;
    const py = cy + y * R * persp;
    if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
    const depth = Math.min(1, Math.max(0.15, (1.6 - z) / 2.2));
    const tw = 0.75 + 0.25 * Math.sin(t * 3 + p.tw);
    const a = depth * tw * alpha * (0.35 + 0.65 * k);
    const size = p.size * persp * (R / 260 + 0.6);
    const [r, g, b] = RING_COLORS[p.ring];
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.globalAlpha = a * 0.16;
    ctx.fillRect(px - size * 2, py - size * 2, size * 4, size * 4);
    ctx.globalAlpha = a;
    ctx.fillRect(px - size / 2, py - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

export function fitCanvas(canvas, ctx) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}
