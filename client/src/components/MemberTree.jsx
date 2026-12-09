import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { fitCanvas } from '../lib/goldRings.js';
import { fmt } from '../utils.js';

// The Loyalty Tree: the business is a living tree and every member is a leaf on it.
// The higher a leaf sits in the canopy, the more points that member holds; the top three
// are golden fruit. Platinum members bloom as blossoms, gold as gold leaves, silver as silver.
// play(memberId, points) sends glowing sap from the roots up the branches to that member.

const MAX_DEPTH = 6;
const UP = -Math.PI / 2;
const MEDAL = ['#facc15', '#e4e4e7', '#f97316'];
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeBack = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const hexToRgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0xeab308;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;

// small seeded random so the tree keeps the same shape on every visit
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTree(seed) {
  const rand = rng(seed);
  const nodes = [];
  const make = (depth, rel, len, thick, parent, restAbs) => {
    const node = { depth, angle: rel, len, thick, parent, phase: rand() * 6.28, bend: (rand() - 0.5) * 0.3, children: [] };
    node.restAbs = restAbs;
    nodes.push(node);
    if (depth < MAX_DEPTH) {
      const n = depth < 2 ? 3 : 2;
      const spread = depth === 0 ? 0.78 : 0.46 + rand() * 0.18;
      for (let i = 0; i < n; i++) {
        let a = -spread + (2 * spread * i) / (n - 1) + (rand() - 0.5) * 0.2;
        // pull every branch gently back towards the sky
        a += (UP - (restAbs + a)) * 0.1;
        const childLen = len * (depth === 0 ? 0.62 : 0.76 + rand() * 0.1);
        node.children.push(make(depth + 1, a, childLen, thick * 0.66, node, restAbs + a));
      }
    }
    return node;
  };
  const root = make(0, 0, 0.85, 1, null, UP);
  // rest positions (no wind) to size the tree and rank the branch tips by height
  const place = (node, x, y) => {
    node.rx0 = x;
    node.ry0 = y;
    node.rx1 = x + Math.cos(node.restAbs) * node.len;
    node.ry1 = y + Math.sin(node.restAbs) * node.len;
    node.children.forEach((c) => place(c, node.rx1, node.ry1));
  };
  place(root, 0, 0);
  const tips = nodes.filter((n) => n.depth === MAX_DEPTH);
  return { root, nodes, tips };
}

const MemberTree = forwardRef(function MemberTree({ members, colorFor, onOpen }, ref) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const tree = useRef(null);
  if (!tree.current) tree.current = buildTree(360);
  const grown = useRef(false); // only play the growing intro once per visit
  const state = useRef({ leaves: [], sap: [], sparks: [], floaters: [], hover: -1, dock: 1 });
  const [tip, setTip] = useState(null);

  useImperativeHandle(ref, () => ({
    // 0 = big intro (tree centred over the whole card), 1 = docked beside the numbers panel
    setDock(p) {
      state.current.dock = clamp01(p);
    },
    play(memberId, points) {
      const s = state.current;
      if (!s.leaves.length) return;
      let leaf = s.leaves.find((l) => l.m && String(l.m._id) === String(memberId));
      if (!leaf) leaf = s.leaves[Math.floor(Math.random() * Math.min(s.leaves.length, members.length || 1))];
      // path from the root up to this leaf
      const chain = [];
      for (let n = leaf.node; n; n = n.parent) chain.unshift(n);
      s.sap.push({ chain, leaf, t0: performance.now(), points });
    },
  }));

  useEffect(() => {
    const c = canvas.current;
    const ctx = c.getContext('2d');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const s = state.current;
    const { root, nodes, tips } = tree.current;
    let size = fitCanvas(c, ctx);
    let raf = 0;
    const start = performance.now() - (grown.current || reduce ? 10000 : 0);
    grown.current = true;

    // highest tips first; the richest members take the top of the canopy
    const ranked = [...members].sort((a, b) => b.points - a.points);
    const maxPts = Math.max(1, ranked[0]?.points || 1);
    // tips from the top of the dome down; members are spread evenly through the whole crown
    // in rank order (leader highest), and the tips in between grow buds
    const order = [...tips].sort((a, b) => a.ry1 - b.ry1 || Math.abs(a.rx1) - Math.abs(b.rx1));
    const shown = ranked.slice(0, order.length);
    const memberAt = new Map();
    // the three golden fruit get their own spots: leader at the crown, #2 high left, #3 high right
    const spanX = Math.max(...tips.map((n) => n.rx1)) - Math.min(...tips.map((n) => n.rx1));
    const lead = order[0];
    const podium = [lead,
      order.find((n) => n.rx1 < lead.rx1 - spanX * 0.17),
      order.find((n) => n.rx1 > lead.rx1 + spanX * 0.17)];
    podium.forEach((n, i) => { if (n && shown[i]) memberAt.set(n, i); });
    const rest = order.filter((n) => !memberAt.has(n));
    const restStep = shown.length > 3 ? rest.length / (shown.length - 3) : 1;
    shown.slice(3).forEach((m, j) => memberAt.set(rest[Math.min(rest.length - 1, Math.floor(j * restStep))], j + 3));
    s.leaves = order.map((node) => {
      const i = memberAt.get(node);
      const m = i == null ? null : shown[i];
      return {
        node,
        m,
        rank: m ? i : 999,
        col: m ? hexToRgb(colorFor(m.tier)) : [161, 120, 30],
        kind: m ? tierKindOf(m.tier) : 'bud',
        size: m ? 6.5 + 8 * Math.sqrt(m.points / maxPts) : 3.6 + Math.random() * 2,
        delay: m ? Math.min(i, 50) * 0.018 : 0.4 + Math.random() * 0.6,
        flash: 0,
      };
    }).sort((x, y) => x.rank - y.rank);
    function tierKindOf(name) {
      const sorted = [...new Set(members.map((x) => x.tier))];
      const rankOf = (t) => {
        const ms = members.filter((x) => x.tier === t);
        return ms.reduce((a, b) => a + b.points, 0) / Math.max(1, ms.length);
      };
      sorted.sort((a, b) => rankOf(a) - rankOf(b));
      const idx = sorted.indexOf(name);
      return idx === sorted.length - 1 && sorted.length > 2 ? 'bloom' : idx >= sorted.length - 2 && sorted.length > 1 ? 'gold' : 'silver';
    }

    // tree size in "unit" space
    let minX = 0;
    let maxX = 0;
    let minY = 0;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.rx1);
      maxX = Math.max(maxX, n.rx1);
      minY = Math.min(minY, n.ry1);
    });

    const fireflies = Array.from({ length: 22 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6.28, sp: 0.4 + Math.random() * 0.6 }));
    // falling blossoms: an opening shower, a gentle steady drift, bursts on live points,
    // and a shake when the tree is clicked
    const petals = [];
    let lastNow = 0;
    let nextDrift = 0;
    let showered = false;
    let shakeAt = -1e9;
    const spawn = (x, y, now, o = {}) => {
      if (petals.length > 180) return;
      petals.push({
        x, y,
        vx: o.vx ?? (Math.random() - 0.5) * 24,
        vy: o.vy ?? 8 + Math.random() * 16,
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 2.6,
        flip: Math.random() * 6.28,
        vf: 1.4 + Math.random() * 2.6,
        r: 3.8 + Math.random() * 3.4,
        sway: Math.random() * 6.28,
        loose: Math.random() < 0.35, // single loose petal instead of a whole blossom
        at: now + (o.delay || 0),
        landed: 0,
        rest: Math.random() * 10,
      });
    };
    const memberLeaves = () => s.leaves.filter((L) => L.x != null);
    const drawBlossom = (pt, r, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.scale(1, pt.landed ? 0.45 : 0.3 + 0.7 * Math.abs(Math.cos(pt.flip)));
      if (pt.loose) {
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.5, r * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffaf0';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.12, r * 0.3, r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let k = 0; k < 5; k++) {
          ctx.rotate((Math.PI * 2) / 5);
          ctx.fillStyle = '#fde68a';
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.55, r * 0.38, r * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fffaf0';
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.62, r * 0.24, r * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const falling = Array.from({ length: 4 }, () => ({ t0: Math.random() * 9, dur: 7 + Math.random() * 5, tip: Math.floor(Math.random() * tips.length), drift: (Math.random() - 0.5) * 80 }));

    const geometry = () => {
      const { w, h } = size;
      const info = wrap.current?.parentElement?.querySelector('.universe-info');
      const floating = info && getComputedStyle(info).position === 'absolute';
      const dock = easeOut(s.dock);
      const left = (floating ? info.offsetLeft + info.offsetWidth : 0) * dock;
      const x0 = left + 20;
      const x1 = w - 64; // room for the points scale on the right
      const ground = h - 34;
      const top = 96;
      const S = Math.min(((x1 - x0) * 0.88) / (maxX - minX), (ground - top) / -minY);
      const bx = (x0 + x1) / 2 - ((minX + maxX) / 2) * S;
      // leaves grow with the tree when the card is in its big intro size
      const ls = Math.max(1, Math.min(1.8, Math.min((ground - top) / 340, (x1 - x0) / 520)));
      return { w, h, x0, x1, ground, top, S, bx, ls };
    };

    // positions for this frame, with a soft breeze
    let shakeAmp = 0;
    const layout = (node, x, y, parentAbs, t, S) => {
      const sway = reduce ? 0 : Math.sin(t * 0.8 + node.phase) * 0.011 * node.depth + Math.sin(t * 0.33) * 0.006 * node.depth
        + shakeAmp * Math.sin(t * 22 + node.phase) * 0.012 * node.depth;
      const a = parentAbs + node.angle + sway;
      node.x0 = x;
      node.y0 = y;
      node.abs = a;
      node.x1 = x + Math.cos(a) * node.len * S;
      node.y1 = y + Math.sin(a) * node.len * S;
      node.children.forEach((ch) => layout(ch, node.x1, node.y1, a, t, S));
    };

    const branchColour = (depth) => {
      const k = depth / MAX_DEPTH;
      return [Math.round(70 + 120 * k), Math.round(48 + 92 * k), Math.round(14 + 10 * k)];
    };

    const drawLeaf = (L, scale, now, ls) => {
      const { node } = L;
      const x = node.x1 + Math.cos(node.abs) * 2;
      const y = node.y1 + Math.sin(node.abs) * 2;
      L.x = x;
      L.y = y;
      const flash = L.flash ? Math.max(0, 1 - (now - L.flash) / 1800) : 0;
      const hot = s.hover === L.rank;
      const r = L.size * ls * scale * (1 + flash * 0.6 + (hot ? 0.35 : 0));
      L.r = L.size * ls;
      if (r <= 0.2) return;
      if (flash || hot || (L.m && L.rank < 3)) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
        g.addColorStop(0, `rgba(250, 204, 21, ${0.35 + flash * 0.5})`);
        g.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (L.m && L.rank < 3) {
        // golden fruit for the top three
        const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r * 1.25);
        g.addColorStop(0, '#fffbeb');
        g.addColorStop(0.35, MEDAL[L.rank]);
        g.addColorStop(1, rgba(hexToRgb(MEDAL[L.rank]).map((v) => v * 0.45), 1));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(80, 52, 10, 0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, y - r * 1.1);
        ctx.quadraticCurveTo(x + 2, y - r * 1.6, x + 4, y - r * 1.8);
        ctx.stroke();
        ctx.fillStyle = '#0b0b0c';
        ctx.font = `800 ${Math.max(9, r * 0.95)}px Montserrat, Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(L.rank + 1), x, y + 0.5);
        return;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(node.abs + Math.PI / 2 + Math.sin(now / 900 + node.phase) * 0.12);
      if (L.kind === 'bloom') {
        // five-petal blossom
        for (let k = 0; k < 5; k++) {
          ctx.rotate((Math.PI * 2) / 5);
          const g = ctx.createLinearGradient(0, 0, 0, -r);
          g.addColorStop(0, 'rgba(253, 230, 138, 0.95)');
          g.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.55, r * 0.36, r * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const base = L.kind === 'gold' ? [234, 179, 8] : L.kind === 'silver' ? [196, 200, 190] : [150, 112, 34];
        const g = ctx.createLinearGradient(-r, 0, r, 0);
        g.addColorStop(0, rgba(base.map((v) => Math.min(255, v + 50)), L.m ? 0.98 : 0.7));
        g.addColorStop(1, rgba(base.map((v) => v * 0.55), L.m ? 0.98 : 0.5));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, r);
        ctx.bezierCurveTo(r * 0.9, r * 0.35, r * 0.7, -r * 0.6, 0, -r * 1.15);
        ctx.bezierCurveTo(-r * 0.7, -r * 0.6, -r * 0.9, r * 0.35, 0, r);
        ctx.fill();
        if (L.m && r > 4 && r < 9) {
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(0, r * 0.85);
          ctx.lineTo(0, -r * 0.9);
          ctx.stroke();
        }
      }
      ctx.restore();
      // rank number on the leaf, so the order up the tree can be read
      if (L.m && r >= 9 && scale > 0.9) {
        ctx.fillStyle = L.kind === 'bloom' ? '#3b2604' : 'rgba(12, 9, 2, 0.92)';
        ctx.font = `800 ${Math.max(7.5, r * 0.74)}px Montserrat, Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(L.rank + 1), x, y + (L.kind === 'bloom' ? 0.5 : 1));
      }
    };

    const pointOnChain = (chain, p) => {
      // walk the branches by length
      const lens = chain.map((n) => Math.hypot(n.x1 - n.x0, n.y1 - n.y0));
      const total = lens.reduce((a, b) => a + b, 0);
      let d = p * total;
      for (let i = 0; i < chain.length; i++) {
        if (d <= lens[i]) {
          const k = lens[i] ? d / lens[i] : 0;
          return [chain[i].x0 + (chain[i].x1 - chain[i].x0) * k, chain[i].y0 + (chain[i].y1 - chain[i].y0) * k];
        }
        d -= lens[i];
      }
      const last = chain[chain.length - 1];
      return [last.x1, last.y1];
    };

    const frame = (now) => {
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0.016);
      lastNow = now;
      shakeAmp = Math.max(0, 1 - (now - shakeAt) / 1400);
      const G = reduce ? 1 : clamp01(t / 2.6); // tree growth 0..1
      const g = geometry();
      const { w, h, ground, S, bx } = g;
      if (!(w > 40 && h > 120 && Number.isFinite(S) && S > 0)) {
        // the card is hidden or mid-resize: wait for a usable size
        raf = requestAnimationFrame(frame);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      layout(root, bx, ground, UP, now / 1000, S);

      // warm halo behind the canopy
      const cy = ground + (minY * S) / 1.8;
      const halo = ctx.createRadialGradient(bx, cy, 10, bx, cy, (maxX - minX) * S * 0.62);
      halo.addColorStop(0, `rgba(250, 204, 21, ${0.16 * G})`);
      halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);

      // ground glow and roots
      const gg = ctx.createRadialGradient(bx, ground + 6, 4, bx, ground + 6, 230);
      gg.addColorStop(0, 'rgba(234, 179, 8, 0.28)');
      gg.addColorStop(1, 'rgba(234, 179, 8, 0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.ellipse(bx, ground + 6, 240, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      const trunkW = Math.max(9, S * 0.11);
      const roots = [[-1, 0.55], [-0.55, 0.9], [0, 1], [0.6, 0.85], [1, 0.5]];
      roots.forEach(([dir, depth], i) => {
        const ex = bx + dir * 120 * G;
        const ey = ground + 22 * depth * G;
        ctx.strokeStyle = 'rgba(120, 84, 20, 0.8)';
        ctx.lineWidth = trunkW * 0.32;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx + dir * trunkW * 0.3, ground - 2);
        ctx.quadraticCurveTo(bx + dir * 40 * G, ground + 4, ex, ey);
        ctx.stroke();
        // points flowing up the roots into the tree
        if (!reduce) {
          const p = ((now / 2600 + i * 0.21) % 1);
          const q = 1 - p;
          const px = (1 - q) ** 2 * ex + 2 * (1 - q) * q * (bx + dir * 40) + q * q * (bx + dir * trunkW * 0.3);
          const py = (1 - q) ** 2 * ey + 2 * (1 - q) * q * (ground + 4) + q * q * (ground - 2);
          ctx.fillStyle = `rgba(253, 230, 138, ${0.8 * Math.sin(p * Math.PI)})`;
          ctx.beginPath();
          ctx.arc(px, py, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // branches, trunk first; each level grows after the one below it
      for (const n of nodes) {
        const f = clamp01(G * (MAX_DEPTH + 1) - n.depth);
        if (f <= 0) continue;
        const ex = n.x0 + (n.x1 - n.x0) * easeOut(f);
        const ey = n.y0 + (n.y1 - n.y0) * easeOut(f);
        const lw = Math.max(0.7, trunkW * n.thick);
        const mx = (n.x0 + ex) / 2 - (ey - n.y0) * n.bend * 0.5;
        const my = (n.y0 + ey) / 2 + (ex - n.x0) * n.bend * 0.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = rgba(branchColour(n.depth), 1);
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(n.x0, n.y0);
        ctx.quadraticCurveTo(mx, my, ex, ey);
        ctx.stroke();
        // gold rim light on the left of each branch
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.18 + 0.25 * (n.depth / MAX_DEPTH)})`;
        ctx.lineWidth = Math.max(0.5, lw * 0.28);
        ctx.beginPath();
        ctx.moveTo(n.x0 - lw * 0.25, n.y0);
        ctx.quadraticCurveTo(mx - lw * 0.25, my, ex - lw * 0.25, ey);
        ctx.stroke();
      }

      // soft foliage so the crown reads as a full canopy
      const FG = clamp01((t - 1.8) / 1.2);
      if (FG > 0) {
        for (const n of nodes) {
          if (n.depth < MAX_DEPTH - 1) continue;
          ctx.fillStyle = `rgba(202, 138, 4, ${(n.depth === MAX_DEPTH ? 0.07 : 0.05) * FG})`;
          ctx.beginPath();
          ctx.arc(n.x1, n.y1, n.depth === MAX_DEPTH ? 17 : 26, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // sap climbing to a member when points arrive
      s.sap = s.sap.filter((sp) => {
        const p = (now - sp.t0) / 1400;
        if (p >= 1) {
          if (!sp.done) {
            sp.done = true;
            sp.leaf.flash = now;
            if (!reduce) {
              for (let k = 0; k < 9; k++) {
                const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
                const v = 40 + Math.random() * 60;
                spawn(sp.leaf.x, sp.leaf.y, now, { vx: Math.cos(a) * v, vy: Math.sin(a) * v });
              }
            }
            for (let k = 0; k < 14; k++) {
              const a = Math.random() * Math.PI * 2;
              const v = 20 + Math.random() * 40;
              s.sparks.push({ x: sp.leaf.x, y: sp.leaf.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, t0: now });
            }
            if (sp.points) s.floaters.push({ leaf: sp.leaf, t0: now, text: `${sp.points > 0 ? '+' : ''}${fmt(sp.points)}` });
          }
          return false;
        }
        for (let j = 0; j < 9; j++) {
          const pp = Math.max(0, easeOut(p) - j * 0.012);
          const [x, y] = pointOnChain(sp.chain, pp);
          ctx.fillStyle = `rgba(253, 230, 138, ${0.95 * (1 - j / 9)})`;
          ctx.beginPath();
          ctx.arc(x, y, 3.4 * (1 - j / 11), 0, Math.PI * 2);
          ctx.fill();
        }
        return true;
      });

      // leaves and fruit pop in once the branches are there
      const leafT = t - 2.1;
      for (let i = s.leaves.length - 1; i >= 0; i--) {
        const L = s.leaves[i];
        const sc = reduce ? 1 : easeBack(clamp01((leafT - L.delay) / 0.45));
        drawLeaf(L, sc, now, g.ls);
      }

      // points scale on the right: ticks at the height of rank #1, #10, #20 ...
      const ms = s.leaves.filter((L) => L.m && L.y != null);
      if (ms.length > 3 && leafT > 0.4) {
        ctx.globalAlpha = reduce ? 1 : clamp01((leafT - 0.4) / 0.6);
        const sx = w - 30;
        const yTop = Math.min(...ms.map((L) => L.y));
        const yBot = Math.max(...ms.map((L) => L.y));
        const bar = ctx.createLinearGradient(0, yTop, 0, yBot);
        bar.addColorStop(0, 'rgba(250, 204, 21, 0.95)');
        bar.addColorStop(1, 'rgba(250, 204, 21, 0.12)');
        ctx.strokeStyle = bar;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, yBot);
        ctx.lineTo(sx, yTop);
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(sx, yTop - 9);
        ctx.lineTo(sx - 4.5, yTop - 1);
        ctx.lineTo(sx + 4.5, yTop - 1);
        ctx.closePath();
        ctx.fill();
        ctx.font = '700 9px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = 'rgba(253, 230, 138, 0.9)';
        ctx.fillText('MORE', sx, yTop - 22);
        ctx.fillText('POINTS', sx, yTop - 12);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.textBaseline = 'top';
        ctx.fillText('FEWER', sx, yBot + 8);
        const marks = [0];
        for (let k = 9; k < ms.length - 1; k += 10) marks.push(k);
        marks.push(ms.length - 1);
        let lastY = -1e9;
        ctx.font = '700 10px Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        marks.forEach((k) => {
          const L = ms[k];
          const y = Math.max(yTop, Math.min(yBot, L.y));
          if (y - lastY < 15) return;
          lastY = y;
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.6)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx - 4, y);
          ctx.lineTo(sx + 4, y);
          ctx.stroke();
          ctx.fillStyle = k === 0 ? '#fde68a' : 'rgba(255, 255, 255, 0.6)';
          ctx.fillText(`#${L.rank + 1}`, sx - 8, y);
        });
        ctx.globalAlpha = 1;
      }

      // blossoms: opening shower, steady drift, physics, landing and fading on the ground
      if (!reduce) {
        const src = memberLeaves();
        if (!showered && leafT > 1 && src.length) {
          showered = true;
          for (let k = 0; k < 52; k++) {
            const L = src[Math.floor(Math.random() * src.length)];
            spawn(L.x, L.y, now, { delay: Math.random() * 2200 });
          }
        }
        if (showered && now > nextDrift && src.length) {
          const L = src[Math.floor(Math.random() * src.length)];
          spawn(L.x, L.y, now);
          nextDrift = now + 450 + Math.random() * 1000;
        }
        const wind = 16 * Math.sin(now / 3200) + 8 * Math.sin(now / 1100);
        for (let k = petals.length - 1; k >= 0; k--) {
          const pt = petals[k];
          if (now < pt.at) continue;
          const r = pt.r * g.ls;
          if (!pt.landed) {
            pt.vy += (46 - pt.vy) * dt * 1.6;
            pt.vx += (wind - pt.vx) * dt * 0.8;
            pt.x += (pt.vx + Math.sin(now / 650 + pt.sway) * 26) * dt;
            pt.y += pt.vy * dt;
            pt.rot += pt.vr * dt;
            pt.flip += pt.vf * dt;
            if (pt.y >= ground + pt.rest) {
              pt.y = ground + pt.rest;
              pt.landed = now;
            }
            if (pt.x < -20 || pt.x > w + 20) {
              petals.splice(k, 1);
              continue;
            }
            drawBlossom(pt, r, Math.min(1, (now - pt.at) / 300) * 0.95);
          } else {
            const age = (now - pt.landed) / 1000;
            if (age > 4) {
              petals.splice(k, 1);
              continue;
            }
            drawBlossom(pt, r, 0.85 * Math.min(1, (4 - age) / 1.5));
          }
        }
      }

      // drifting leaves and fireflies
      if (!reduce) {
        falling.forEach((fl) => {
          const tip0 = tips[fl.tip];
          const p = ((now / 1000 + fl.t0) % fl.dur) / fl.dur;
          const x = tip0.x1 + fl.drift * p + Math.sin(p * 12) * 10;
          const y = tip0.y1 + (ground - tip0.y1) * p;
          ctx.save();
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.7 * G;
          ctx.translate(x, y);
          ctx.rotate(p * 9);
          ctx.fillStyle = '#ca8a04';
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.2, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
        fireflies.forEach((ff) => {
          const x = g.x0 + (g.x1 - g.x0) * (ff.x + 0.04 * Math.sin(now / 1700 * ff.sp + ff.p));
          const y = g.top + (ground - g.top) * (ff.y * 0.85 + 0.04 * Math.cos(now / 1300 * ff.sp + ff.p));
          ctx.fillStyle = `rgba(253, 230, 138, ${(0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now / 500 + ff.p))) * G})`;
          ctx.beginPath();
          ctx.arc(x, y, 1.4, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // sparks from a leaf that just received points
      s.sparks = s.sparks.filter((sp) => {
        const p = (now - sp.t0) / 900;
        if (p > 1) return false;
        ctx.fillStyle = `rgba(250, 204, 21, ${1 - p})`;
        ctx.beginPath();
        ctx.arc(sp.x + sp.vx * p, sp.y + sp.vy * p + 30 * p * p, 1.8, 0, Math.PI * 2);
        ctx.fill();
        return true;
      });
      s.floaters = s.floaters.filter((f) => {
        const p = (now - f.t0) / 2200;
        if (p > 1) return false;
        ctx.globalAlpha = p < 0.15 ? p / 0.15 : 1 - Math.max(0, (p - 0.6) / 0.4);
        ctx.fillStyle = '#4ade80';
        ctx.font = '800 15px Montserrat, Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(f.text, f.leaf.x, f.leaf.y - 18 - p * 28);
        ctx.globalAlpha = 1;
        return true;
      });

      // name tags for the golden fruit: leader above, #2 to the left, #3 to the right
      if (leafT > 0.6 || reduce) {
        const top3 = s.leaves.slice(0, 3).filter((L) => L.m && L.x != null);
        ctx.font = '700 12px Inter, sans-serif';
        const tags = top3.map((L) => {
          const label = `${L.rank + 1}  ${L.m.name.split(' ')[0]}  ${fmt(L.m.points)}`;
          return { L, label, w: ctx.measureText(label).width + 20 };
        });
        if (tags.length) {
          const rowY = Math.max(g.top - 34, Math.min(...tags.map((tg) => tg.L.y)) - 52);
          const lead = tags[0];
          lead.x = lead.L.x - lead.w / 2;
          if (tags[1]) tags[1].x = Math.min(tags[1].L.x - tags[1].w / 2, lead.x - 10 - tags[1].w);
          if (tags[2]) tags[2].x = Math.max(tags[2].L.x - tags[2].w / 2, lead.x + lead.w + 10);
          // keep the row inside the tree area
          const minL = Math.min(...tags.map((tg) => tg.x));
          const maxR = Math.max(...tags.map((tg) => tg.x + tg.w));
          const shift = minL < g.x0 - 10 ? g.x0 - 10 - minL : maxR > w - 56 ? w - 56 - maxR : 0;
          ctx.globalAlpha = reduce ? 1 : clamp01((leafT - 0.6) / 0.5);
          tags.forEach((tg, i) => {
            const lx = tg.x + shift;
            const ly = i === 0 ? rowY - 6 : rowY + 4;
            ctx.strokeStyle = i === 0 ? 'rgba(250, 204, 21, 0.55)' : 'rgba(255, 255, 255, 0.22)';
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(lx + tg.w / 2, ly + 22);
            ctx.lineTo(tg.L.x, tg.L.y - (tg.L.r || tg.L.size) - 4);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
            ctx.strokeStyle = i === 0 ? 'rgba(250, 204, 21, 0.8)' : 'rgba(255, 255, 255, 0.22)';
            ctx.beginPath();
            ctx.roundRect(lx, ly, tg.w, 22, 11);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = i === 0 ? '#fde68a' : '#fafafa';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(tg.label, lx + 10, ly + 11.5);
          });
          ctx.globalAlpha = 1;
        }
      }

      raf = requestAnimationFrame(frame);
    };

    const hit = (e) => {
      const rect = c.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      let best = null;
      let bestD = 14;
      s.leaves.forEach((L) => {
        if (!L.m || L.x == null) return;
        const d = Math.hypot(L.x - x, L.y - y) - (L.r || L.size);
        if (d < bestD) {
          bestD = d;
          best = L;
        }
      });
      return best;
    };
    const onMove = (e) => {
      const L = hit(e);
      s.hover = L ? L.rank : -1;
      c.style.cursor = L ? 'pointer' : 'default';
      setTip(L ? { x: L.x, y: L.y - (L.r || L.size) - 6, m: L.m, rank: L.rank + 1 } : null);
    };
    const onLeave = () => {
      s.hover = -1;
      setTip(null);
    };
    const onClick = (e) => {
      const L = hit(e);
      if (L) {
        onOpen(L.m._id);
        return;
      }
      if (reduce) return;
      // shake the tree: blossoms near the click come loose
      const rect = c.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const src = memberLeaves();
      if (!src.length) return;
      const g = geometry();
      if (cx < g.x0 - 20) return; // clicks on the numbers panel side
      shakeAt = performance.now();
      const near = src.filter((Q) => Math.hypot(Q.x - cx, Q.y - cy) < 160);
      const pool = near.length > 4 ? near : src;
      for (let k = 0; k < 18; k++) {
        const Q = pool[Math.floor(Math.random() * pool.length)];
        spawn(Q.x, Q.y, shakeAt, { delay: Math.random() * 500, vx: (Math.random() - 0.5) * 70, vy: -20 + Math.random() * 30 });
      }
    };
    const onResize = () => (size = fitCanvas(c, ctx));
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    c.addEventListener('mousemove', onMove);
    c.addEventListener('mouseleave', onLeave);
    c.addEventListener('click', onClick);
    document.addEventListener('visibilitychange', onVisibility);
    const ro = new ResizeObserver(onResize);
    ro.observe(wrap.current);
    return () => {
      cancelAnimationFrame(raf);
      c.removeEventListener('mousemove', onMove);
      c.removeEventListener('mouseleave', onLeave);
      c.removeEventListener('click', onClick);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
    };
  }, [members, colorFor, onOpen]);

  return (
    <div className="galaxy member-tree" ref={wrap}>
      <canvas ref={canvas} />
      {tip && (
        <div className="galaxy-tip" style={{ left: tip.x, top: tip.y }}>
          <b>#{tip.rank} {tip.m.name}</b>
          <span><span style={{ color: colorFor(tip.m.tier) }}>{tip.m.tier}</span> · {fmt(tip.m.points)} pts</span>
        </div>
      )}
    </div>
  );
});

export default MemberTree;
