import { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { reducedMotion } from '../fx/env.js';
import { spatialOf } from '../fx/spatial.js';

// Loading states for every section: an obsidian-and-gold HUD (a turning dashed ring with corner
// brackets) around an animated emblem for that section, a status line and a shimmering
// progress bar. The variant comes from the route (fx/spatial.js) unless one is passed.
// All motion is CSS (fx.css, `.cl-*`), so it runs on the compositor while the page loads.

const MIN_MS = 450; // shown at least this long, so a fast response doesn't flash it
const EXIT_MS = 240; // then it fades out before the content builds in

// Gate for a page's loading state: `pending` is true while its data is missing. Returns
// 'on' while loading (and for at least MIN_MS), 'out' while the loader fades away, then false.
// Pages render `if (loading) return <Loading state={loading} />` with it.
// `hold`: show it on arrival even with nothing to wait for (pages that open instantly), so every
// section opens with its own loader. Not with reduced motion.
export function useLoader(pending, { hold = false } = {}) {
  const still = reducedMotion();
  const start = pending || (hold && !still);
  const [phase, setPhase] = useState(start ? 'on' : false);
  const since = useRef(start ? performance.now() : null);
  useEffect(() => {
    if (pending) {
      since.current ??= performance.now();
      setPhase('on');
      return undefined;
    }
    if (since.current === null) return undefined;
    const wait = still ? 0 : Math.max(0, MIN_MS - (performance.now() - since.current));
    const exit = still ? 0 : EXIT_MS;
    const a = setTimeout(() => setPhase('out'), wait);
    const b = setTimeout(() => {
      since.current = null;
      setPhase(false);
    }, wait + exit);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [pending, still]);
  return phase;
}

// ---------- emblems (120 x 120) ----------
function Gold({ id }) {
  return (
    <defs>
      <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff3c4" />
        <stop offset="0.45" stopColor="#facc15" />
        <stop offset="1" stopColor="#a16207" />
      </linearGradient>
      <linearGradient id={`${id}d`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ca8a04" />
        <stop offset="1" stopColor="#5b3a05" />
      </linearGradient>
    </defs>
  );
}
const G = (id) => `url(#${id}g)`;
const D = (id) => `url(#${id}d)`;

function Tree({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <path d="M38 100 H82" stroke={G(id)} strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      <g className="cl-grow">
        <path d="M60 100 V62 M60 80 L45 66 M60 72 L75 59" stroke={G(id)} strokeWidth="4" strokeLinecap="round" fill="none" />
        <circle className="cl-pulse" cx="60" cy="54" r="15" fill={G(id)} />
        <circle className="cl-pulse" style={{ '--i': 1 }} cx="42" cy="62" r="9" fill={G(id)} opacity="0.85" />
        <circle className="cl-pulse" style={{ '--i': 2 }} cx="78" cy="57" r="10" fill={G(id)} opacity="0.85" />
      </g>
      <path className="cl-crown" d="M49 36 L52 24 L57.5 31 L60 20 L62.5 31 L68 24 L71 36 Z" fill={G(id)} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <circle key={i} className="cl-rise" style={{ '--i': i }} cx={36 + i * 9.6} cy="98" r="1.7" fill="#fde68a" />
      ))}
    </svg>
  );
}

function Vault({ id }) {
  const coin = (cy) => (
    <>
      <rect x="34" y={cy} width="52" height="6" fill={D(id)} />
      <ellipse cx="60" cy={cy + 6} rx="26" ry="7" fill={D(id)} />
      <ellipse cx="60" cy={cy} rx="26" ry="7" fill={G(id)} />
    </>
  );
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <rect x="18" y="22" width="84" height="84" rx="10" fill="none" stroke={G(id)} strokeWidth="1.5" opacity="0.45" />
      {[0, 1, 2].map((i) => <g key={i}>{coin(88 - i * 10)}</g>)}
      <g className="cl-flip">{coin(50)}</g>
      <rect className="cl-laser" x="22" y="30" width="76" height="2" rx="1" fill="#fff3c4" />
    </svg>
  );
}

function Orbits() {
  return (
    <div className="cl-orbits">
      <span className="cl-core" />
      {[0, 1, 2].map((i) => (
        <span key={i} className="cl-ring" style={{ '--i': i }}><b /></span>
      ))}
    </div>
  );
}

function Bars({ id }) {
  const bar = (i) => {
    const x = 28 + i * 16;
    const y = 100 - i * 7;
    const H = 36;
    return (
      <g key={i} className="cl-eq" style={{ '--i': i }}>
        <polygon points={`${x - 9},${y - 4.5} ${x},${y} ${x},${y - H} ${x - 9},${y - 4.5 - H}`} fill={D(id)} />
        <polygon points={`${x},${y} ${x + 9},${y - 4.5} ${x + 9},${y - 4.5 - H} ${x},${y - H}`} fill={G(id)} />
        <polygon points={`${x},${y - H} ${x - 9},${y - 4.5 - H} ${x},${y - 9 - H} ${x + 9},${y - 4.5 - H}`} fill="#fff3c4" />
      </g>
    );
  };
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      {[0, 1, 2, 3, 4].map(bar)}
      <path className="cl-flow" d="M12 34 Q 27 18 42 34 T 72 34 T 102 34" fill="none" stroke={G(id)} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function Prism({ id }) {
  const gem = '42,36 78,36 96,52 60,98 24,52';
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <defs>
        <clipPath id={`${id}c`}><polygon points={gem} /></clipPath>
        <linearGradient id={`${id}s`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse className="cl-shadow" cx="60" cy="110" rx="22" ry="3.5" fill="#eab308" opacity="0.35" />
      <g className="cl-levitate">
        <polygon points={gem} fill={G(id)} fillOpacity="0.28" stroke={G(id)} strokeWidth="2" strokeLinejoin="round" />
        <path d="M24 52 H96 M42 36 L50 52 L60 36 L70 52 L78 36 M50 52 L60 98 L70 52 M36 52 L60 98 L84 52" fill="none" stroke={G(id)} strokeWidth="1.1" opacity="0.8" />
        <g clipPath={`url(#${id}c)`}>
          <rect className="cl-sweep" x="-40" y="20" width="34" height="90" fill={`url(#${id}s)`} transform="skewX(-18)" />
        </g>
      </g>
    </svg>
  );
}

function Shock({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      {[0, 1, 2].map((i) => (
        <circle key={i} className="cl-wave" style={{ '--i': i }} cx="60" cy="60" r="15" fill="none" stroke={G(id)} strokeWidth="2" />
      ))}
      <circle cx="60" cy="60" r="17" fill="#0b0a07" stroke={G(id)} strokeWidth="2" />
      <text className="cl-mult" x="60" y="66.5" textAnchor="middle" fontSize="18" fontWeight="800" fill={G(id)}>2×</text>
      {/* the lightning spark that charges the multiplier */}
      <path className="cl-zap" d="M80 20 L70 37 L77 37 L70 52 L88 31 L80 31 L86 20 Z" fill="#fff3c4" stroke={G(id)} strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}

function Signal({ id }) {
  const arc = (r, side) => {
    const a = Math.PI / 4;
    const s = side;
    const x1 = 60 + s * r * Math.cos(a);
    const x2 = x1;
    return `M${x1} ${58 - r * Math.sin(a)} A${r} ${r} 0 0 ${s > 0 ? 1 : 0} ${x2} ${58 + r * Math.sin(a)}`;
  };
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      {/* radar: a sweeping wedge over a range ring, behind the mast */}
      <circle cx="60" cy="58" r="44" fill="none" stroke={G(id)} strokeWidth="0.8" strokeDasharray="2 4" opacity="0.5" />
      <path className="cl-radar" d="M60 58 L104 58 A44 44 0 0 0 91.11 26.89 Z" fill={G(id)} opacity="0.2" />
      <path d="M60 60 L49 102 M60 60 L71 102 M52 90 H68" stroke={G(id)} strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.75" />
      <circle className="cl-pulse" cx="60" cy="58" r="5.5" fill={G(id)} />
      {[14, 25, 36].map((r, i) =>
        [-1, 1].map((s) => (
          <path key={`${r}${s}`} className="cl-beam" style={{ '--i': i }} d={arc(r, s)} fill="none" stroke={G(id)} strokeWidth="3" strokeLinecap="round" />
        )),
      )}
    </svg>
  );
}

// a fixed QR-like matrix: three finder squares and a sprinkle of data cells
const QR_BITS = '101101001011100110100101101011010010110110100110101101001';
function Reticle({ id }) {
  const cells = [];
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      const finder = (x < 3 && y < 3) || (x > 5 && y < 3) || (x < 3 && y > 5);
      if (finder || QR_BITS[(y * 9 + x) % QR_BITS.length] !== '1') continue;
      cells.push(<rect key={`${x}-${y}`} className="cl-bit" style={{ '--i': (x * 7 + y * 3) % 6 }} x={33 + x * 6} y={33 + y * 6} width="5" height="5" rx="1" fill={G(id)} />);
    }
  }
  const finder = (x, y) => (
    <g key={`${x}${y}`}>
      <rect x={x + 0.5} y={y + 0.5} width="16" height="16" rx="2.5" fill="none" stroke={G(id)} strokeWidth="2.2" />
      <rect x={x + 5} y={y + 5} width="7" height="7" rx="1" fill={G(id)} />
    </g>
  );
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      {finder(33, 33)}
      {finder(69, 33)}
      {finder(33, 69)}
      {cells}
      <g className="cl-reticle" fill="none" stroke="#fde68a" strokeWidth="2.5" strokeLinecap="round">
        <path d="M24 36 V24 H36 M84 24 H96 V36 M96 84 V96 H84 M36 96 H24 V84" />
      </g>
      <rect className="cl-laser" x="26" y="30" width="68" height="2" rx="1" fill="#fff3c4" />
    </svg>
  );
}

// subscription: an obsidian VIP membership card with a gold rim, chip and a shine sweeping over it
function VipCard({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <defs>
        <clipPath id={`${id}k`}><rect x="16" y="33" width="88" height="56" rx="7" /></clipPath>
        <linearGradient id={`${id}s`} x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.7" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse className="cl-shadow" cx="60" cy="108" rx="30" ry="3.5" fill="#eab308" opacity="0.35" />
      <g className="cl-levitate">
        <rect x="16" y="33" width="88" height="56" rx="7" fill="#0b0a07" stroke={G(id)} strokeWidth="2" />
        <path d="M16 72 H104" stroke={G(id)} strokeWidth="0.8" opacity="0.4" />
        <rect x="26" y="48" width="15" height="12" rx="2" fill={G(id)} />
        <path d="M26 54 H41 M33.5 48 V60" stroke="#5b3a05" strokeWidth="0.9" />
        <path d="M47 50 a6 6 0 0 1 0 8 M51 47 a10 10 0 0 1 0 14" fill="none" stroke={G(id)} strokeWidth="1.4" strokeLinecap="round" />
        <text x="96" y="50" textAnchor="end" fontSize="10" fontWeight="800" letterSpacing="1.5" fill={G(id)}>VIP</text>
        <text x="26" y="82" fontSize="6.5" fontWeight="700" letterSpacing="1.2" fill={G(id)} opacity="0.85">LOYALTY 360</text>
        <g clipPath={`url(#${id}k)`}>
          <rect className="cl-sweep" x="-40" y="20" width="30" height="90" fill={`url(#${id}s)`} transform="skewX(-18)" />
        </g>
      </g>
    </svg>
  );
}

// settings: two precision gears that mesh. `phase` turns the teeth so they interlock, and the
// small one turns 12/8 times as fast the other way (fx.css)
function gearPath(teeth, R, r, cx, cy, phase = 0) {
  const pts = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = phase + i * step;
    [[a - step * 0.24, r], [a - step * 0.13, R], [a + step * 0.13, R], [a + step * 0.24, r]].forEach(([t, rad]) =>
      pts.push(`${(cx + Math.cos(t) * rad).toFixed(2)},${(cy + Math.sin(t) * rad).toFixed(2)}`),
    );
  }
  return `M${pts.join(' L')} Z`;
}
// centres 44.4 apart along -35.8°: a tooth of the big gear meets a gap of the small one there
const GEAR_A = gearPath(12, 31, 25, 46, 66, -0.625);
const GEAR_B = gearPath(8, 20, 14.5, 82, 40, 2.124);
function Gears({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <g className="cl-gear-a">
        <path d={GEAR_A} fill={D(id)} stroke={G(id)} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="46" cy="66" r="15" fill="#0b0a07" stroke={G(id)} strokeWidth="1.4" />
        <path d="M46 53 V79 M33 66 H59" stroke={G(id)} strokeWidth="2.2" opacity="0.8" />
        <circle cx="46" cy="66" r="5" fill={G(id)} />
      </g>
      <g className="cl-gear-b">
        <path d={GEAR_B} fill={D(id)} stroke={G(id)} strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="82" cy="40" r="8" fill="#0b0a07" stroke={G(id)} strokeWidth="1.2" />
        <circle cx="82" cy="40" r="3" fill={G(id)} />
      </g>
    </svg>
  );
}

// feedback: a glowing heart crest with five gold stars orbiting it
const HEART = 'M60 80 C42 69 35 58 41 48 C46 40 56 41 60 49 C64 41 74 40 79 48 C85 58 78 69 60 80 Z';
function HeartCrest({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <circle cx="60" cy="60" r="27" fill="#eab308" opacity="0.08" />
      <g className="cl-turn orbit">
        <ellipse cx="60" cy="60" rx="44" ry="44" fill="none" stroke={G(id)} strokeWidth="0.9" opacity="0.45" />
        {[0, 1, 2, 3, 4].map((i) => {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
          return <path key={i} className="cl-twinkle" style={{ '--i': i }} d={starPath(60 + Math.cos(a) * 44, 60 + Math.sin(a) * 44, 7.5, 3.2)} fill={G(id)} />;
        })}
      </g>
      <path className="cl-beat" d={HEART} fill={G(id)} stroke="#fff3c4" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M50 52 C52 48 55 47 57 49" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

function Globe({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <g fill="none" stroke={G(id)}>
        <circle cx="60" cy="60" r="30" strokeWidth="2" />
        <ellipse cx="60" cy="60" rx="30" ry="9" strokeWidth="1" opacity="0.7" />
        <ellipse cx="60" cy="46" rx="25" ry="6" strokeWidth="0.9" opacity="0.5" />
        <ellipse cx="60" cy="74" rx="25" ry="6" strokeWidth="0.9" opacity="0.5" />
        {[0, 1, 2].map((i) => <ellipse key={i} className="cl-meridian" style={{ '--i': i }} cx="60" cy="60" rx="30" ry="30" strokeWidth="1" />)}
        <ellipse className="cl-dash" cx="60" cy="60" rx="52" ry="15" strokeWidth="1.4" strokeDasharray="3 6" transform="rotate(-18 60 60)" />
        <ellipse className="cl-dash rev" cx="60" cy="60" rx="46" ry="12" strokeWidth="1.2" strokeDasharray="10 8" transform="rotate(24 60 60)" opacity="0.7" />
      </g>
      <circle className="cl-pulse" cx="96" cy="44" r="3" fill="#fff3c4" />
      <circle className="cl-pulse" style={{ '--i': 2 }} cx="22" cy="72" r="2.5" fill="#fff3c4" />
    </svg>
  );
}

const NODES = [[60, 60], [28, 34], [92, 30], [98, 78], [62, 100], [22, 84], [60, 22]];
const LINKS = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [6, 2], [2, 3], [4, 5], [1, 5], [3, 4]];
function Network({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      {LINKS.map(([a, b], i) => (
        <g key={i}>
          <line x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} stroke={G(id)} strokeWidth="1" opacity="0.35" />
          <line className="cl-packet" style={{ '--i': i % 5 }} x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} stroke="#fff3c4" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
      {NODES.map(([x, y], i) => (
        <circle key={i} className="cl-pulse" style={{ '--i': i % 4 }} cx={x} cy={y} r={i ? 4.5 : 8} fill={i ? G(id) : '#0b0a07'} stroke={G(id)} strokeWidth="2" />
      ))}
    </svg>
  );
}

const starPath = (cx, cy, R, r) =>
  `M${Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r : R;
    return `${(cx + Math.cos(a) * rad).toFixed(2)},${(cy + Math.sin(a) * rad).toFixed(2)}`;
  }).join(' L')} Z`;
function Stars({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <g className="cl-turn slow">
        <circle cx="60" cy="60" r="36" fill="none" stroke={G(id)} strokeWidth="0.8" strokeDasharray="1 5" opacity="0.6" />
        {[0, 1, 2, 3, 4].map((i) => {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
          return <path key={i} className="cl-twinkle" style={{ '--i': i }} d={starPath(60 + Math.cos(a) * 36, 60 + Math.sin(a) * 36, 7, 3)} fill={G(id)} />;
        })}
      </g>
      <path className="cl-pulse" d={starPath(60, 60, 18, 7.5)} fill={G(id)} />
    </svg>
  );
}

function Pipeline({ id }) {
  return (
    <svg viewBox="0 0 120 120">
      <Gold id={id} />
      <path d="M56 66 H74 Q84 66 84 56 V44 H102" fill="none" stroke="#2a2418" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path className="cl-stream" d="M56 66 H74 Q84 66 84 56 V44 H102" fill="none" stroke="#fde68a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <g>
        <path d="M20 46 V84 A18 6 0 0 0 56 84 V46" fill={D(id)} />
        {[58, 70].map((y) => <path key={y} d={`M20 ${y} A18 6 0 0 0 56 ${y}`} fill="none" stroke="#fde68a" strokeWidth="1.2" opacity="0.7" />)}
        <ellipse cx="38" cy="46" rx="18" ry="6" fill={G(id)} />
      </g>
      {[0, 1, 2].map((i) => (
        <g key={i} className="cl-index" style={{ '--i': i }}>
          <polygon points={`${78},${100 - i * 9} ${92},${93 - i * 9} ${106},${100 - i * 9} ${92},${107 - i * 9}`} fill={i === 1 ? G(id) : D(id)} stroke="#fde68a" strokeWidth="0.8" />
        </g>
      ))}
      <rect className="cl-scanx" x="76" y="74" width="2" height="36" rx="1" fill="#fff3c4" />
    </svg>
  );
}

function Emblem() {
  return <span className="cl-coin" />;
}

const LOADERS = {
  tree: [Tree, 'Growing your Loyalty Tree & live KPIs…'],
  vault: [Vault, 'Initializing Checkout Terminal & Vault…'],
  orbit: [Orbits, 'Mapping Member Tier Galaxy…'],
  bars: [Bars, 'Computing RFM Segments & Revenue Velocity…'],
  prism: [Prism, 'Unlocking VIP Reward Vault…'],
  shock: [Shock, 'Charging Bonus Multiplier Campaigns…'],
  signal: [Signal, 'Syncing WhatsApp & SMS Dispatch Channels…'],
  reticle: [Reticle, 'Calibrating Instant QR Check-in Portal…'],
  card: [VipCard, 'Loading Plan & Billing Telemetry…'],
  gears: [Gears, 'Configuring Workspace & Rule Engine…'],
  heart: [HeartCrest, 'Opening Merchant Feedback Portal…'],
  globe: [Globe, 'Aggregating Global Platform Telemetry…'],
  network: [Network, 'Indexing Active Business Workspaces…'],
  stars: [Stars, 'Loading Verified Merchant Reviews…'],
  pipeline: [Pipeline, 'Streaming Live Change Events & Index Metrics…'],
  emblem: [Emblem, 'Loading…'],
};

// `state`: 'on' or 'out' (from useLoader); `compact` for a loader inside a card;
// `screen` to fill the viewport (the app's own start-up check)
export default function CategoryLoader({ variant, state = 'on', compact = false, screen = false, label }) {
  const { pathname } = useLocation();
  const key = variant || spatialOf(pathname).loader;
  const [Art, text] = LOADERS[key] || LOADERS.emblem;
  const id = `cl${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <div
      className={`cl cl-${key} ${state === 'out' ? 'out' : ''} ${compact ? 'compact' : ''} ${screen ? 'screen' : ''}`}
      role="status"
      aria-live="polite"
      data-no-reveal
    >
      <div className="cl-stage" aria-hidden="true">
        <svg className="cl-hud" viewBox="0 0 120 120">
          <circle className="cl-hud-ring" cx="60" cy="60" r="56" fill="none" stroke="#eab308" strokeWidth="0.8" strokeDasharray="2 6" />
          <path d="M4 18 V4 H18 M102 4 H116 V18 M116 102 V116 H102 M18 116 H4 V102" fill="none" stroke="#eab308" strokeWidth="1.4" opacity="0.7" />
        </svg>
        <div className="cl-emblem"><Art id={id} /></div>
        <span className="cl-floor" />
      </div>
      <div className="cl-text">{label || text}</div>
      <div className="cl-bar" aria-hidden="true"><span /></div>
    </div>
  );
}
