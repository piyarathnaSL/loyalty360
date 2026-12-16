// Turns an alpha mask (the brand mark PNG) into closed outlines with holes, ready for
// THREE.Shape / ExtrudeGeometry. Pure functions, no DOM or three.js.
//
// traceAlpha(alpha, w, h) -> [{ outer: [[x, y], ...], holes: [[[x, y], ...], ...] }, ...]
// Coordinates are in pixels; alpha is any indexable list of 0..255 values, row by row.

// Marching squares over a 1-pixel transparent border, so every contour is closed.
function contours(alpha, w, h, threshold) {
  const W = w + 2;
  const H = h + 2;
  const v = (x, y) => (x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1 ? 0 : alpha[(y - 1) * w + (x - 1)]);
  // where the threshold crosses an edge, interpolated for smooth outlines
  const lerp = (a, b) => (threshold - a) / (b - a || 1);
  const pts = new Map(); // edge key -> point
  const links = new Map(); // edge key -> [edge keys it joins]
  const point = (key, x0, y0, x1, y1) => {
    if (!pts.has(key)) {
      const t = lerp(v(x0, y0), v(x1, y1));
      pts.set(key, [x0 + (x1 - x0) * t - 1, y0 + (y1 - y0) * t - 1]);
    }
    return key;
  };
  const join = (a, b) => {
    if (!links.has(a)) links.set(a, []);
    if (!links.has(b)) links.set(b, []);
    links.get(a).push(b);
    links.get(b).push(a);
  };
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const tl = v(x, y) >= threshold;
      const tr = v(x + 1, y) >= threshold;
      const br = v(x + 1, y + 1) >= threshold;
      const bl = v(x, y + 1) >= threshold;
      const c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const top = () => point(`h${x},${y}`, x, y, x + 1, y);
      const bottom = () => point(`h${x},${y + 1}`, x, y + 1, x + 1, y + 1);
      const left = () => point(`v${x},${y}`, x, y, x, y + 1);
      const right = () => point(`v${x + 1},${y}`, x + 1, y, x + 1, y + 1);
      switch (c) {
        case 1: case 14: join(left(), bottom()); break;
        case 2: case 13: join(bottom(), right()); break;
        case 3: case 12: join(left(), right()); break;
        case 4: case 11: join(top(), right()); break;
        case 6: case 9: join(top(), bottom()); break;
        case 7: case 8: join(left(), top()); break;
        case 5: // saddles: decide by the cell centre
        case 10: {
          const centre = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 >= threshold;
          if ((c === 5) === centre) {
            join(left(), top());
            join(bottom(), right());
          } else {
            join(left(), bottom());
            join(top(), right());
          }
          break;
        }
        default:
      }
    }
  }
  // walk the links into loops
  const seen = new Set();
  const loops = [];
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = null;
    let cur = start;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      loop.push(pts.get(cur));
      const next = links.get(cur).find((k) => k !== prev && !seen.has(k));
      prev = cur;
      cur = next;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

const area = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return a / 2;
};

function inside([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// Ramer-Douglas-Peucker on a closed loop
function simplify(p, eps) {
  const dist = (q, a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return Math.abs(dy * q[0] - dx * q[1] + b[0] * a[1] - b[1] * a[0]) / len;
  };
  const rdp = (pts) => {
    if (pts.length < 3) return pts;
    let max = 0;
    let idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = dist(pts[i], pts[0], pts[pts.length - 1]);
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max <= eps) return [pts[0], pts[pts.length - 1]];
    return [...rdp(pts.slice(0, idx + 1)).slice(0, -1), ...rdp(pts.slice(idx))];
  };
  // split the loop at its farthest point so both halves are open paths
  let far = 0;
  let best = 0;
  p.forEach((q, i) => {
    const d = Math.hypot(q[0] - p[0][0], q[1] - p[0][1]);
    if (d > best) {
      best = d;
      far = i;
    }
  });
  const a = rdp(p.slice(0, far + 1));
  const b = rdp([...p.slice(far), p[0]]);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

// One pass of Chaikin smoothing on a closed loop
function smooth(p) {
  const out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return out;
}

export function traceAlpha(alpha, w, h, { threshold = 128, minArea = 24, epsilon = 0.45 } = {}) {
  const loops = contours(alpha, w, h, threshold)
    .filter((l) => Math.abs(area(l)) >= minArea) // drop specks
    .map((l) => smooth(simplify(l, epsilon)))
    .filter((l) => l.length > 3);
  // nesting depth decides outline (even) or hole (odd); a hole belongs to the smallest outline around it
  const info = loops.map((l) => ({ l, a: Math.abs(area(l)), depth: 0, parent: -1 }));
  info.forEach((me, i) => {
    info.forEach((other, j) => {
      if (i === j || other.a <= me.a || !inside(me.l[0], other.l)) return;
      me.depth += 1;
      if (me.parent < 0 || other.a < info[me.parent].a) me.parent = j;
    });
  });
  const shapes = new Map();
  info.forEach((me, i) => {
    if (me.depth % 2 === 0) shapes.set(i, { outer: me.l, holes: [] });
  });
  info.forEach((me) => {
    if (me.depth % 2 === 1 && shapes.has(me.parent)) shapes.get(me.parent).holes.push(me.l);
  });
  return [...shapes.values()];
}
