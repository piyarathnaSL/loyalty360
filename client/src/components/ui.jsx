import { ArrowDownRight, ArrowUpRight, Award, Crown, Gem, Minus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fmt, tierColor } from '../utils.js';
import BrandGlyph, { GLYPHS } from './BrandGlyph.jsx';
import CategoryLoader, { useLoader } from './CategoryLoader.jsx';
import Icon, { ICONS } from './Icon.jsx';
import RewardGlyph from './RewardGlyph.jsx';

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      {label}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, label }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

export function Seg({ value, options, onChange }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} type="button" className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Metallic tier pill: silver, gold, then platinum for the third tier and above
const TIER_KINDS = ['silver', 'gold', 'platinum'];
const TIER_ICONS = { silver: Award, gold: Crown, platinum: Gem };
export function tierKind(tiers, name) {
  const i = Math.max(0, (tiers || []).findIndex((t) => t.name === name));
  return TIER_KINDS[Math.min(i, TIER_KINDS.length - 1)];
}

export function TierBadge({ tiers, name }) {
  const kind = tierKind(tiers, name);
  const TierIcon = TIER_ICONS[kind];
  return (
    <span className={`tier-pill ${kind}`}>
      <TierIcon size={11} strokeWidth={2.5} /> {name}
    </span>
  );
}

const AVATAR_GRADIENTS = [
  ['#facc15', '#a16207'],
  ['#71717a', '#27272a'],
  ['#fb923c', '#7c2d12'],
  ['#d4d4d8', '#52525b'],
  ['#fde68a', '#854d0e'],
  ['#a8a29e', '#292524'],
  ['#eab308', '#422006'],
];
// Initials avatar. Pass tiers + tier to add a ring in the member's tier colour.
export function Avatar({ name = '?', tier, tiers, size }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const [a, b] = AVATAR_GRADIENTS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_GRADIENTS.length];
  const style = { background: `linear-gradient(135deg, ${a}, ${b})` };
  if (size) Object.assign(style, { width: size, height: size, fontSize: size * 0.36 });
  if (tier) style['--ring'] = tierColor(tiers, tier);
  return <div className={`avatar ${tier ? `ringed ${tierKind(tiers, tier)}` : ''}`} style={style}>{initials}</div>;
}

export function Change({ value }) {
  const cls = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  const Arrow = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span className={`change ${cls}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
      <Arrow size={12} strokeWidth={2.5} /> {Math.abs(value)}%
    </span>
  );
}

// The section's own loading animation (components/CategoryLoader.jsx); pages gate it with
// useLoader so it shows for a moment and fades out instead of flashing
export function Loading(props) {
  return <CategoryLoader {...props} />;
}
export { useLoader };

export function ErrorBox({ error }) {
  if (!error) return null;
  return <div className="error-box">{error.message || String(error)}</div>;
}

// Animated number that rolls to its new value
export function CountUp({ value, duration = 900 }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const from = shown;
    if (from === value) return;
    const start = performance.now();
    let raf;
    const tick = (t) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (value - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <>{fmt(shown)}</>;
}

// Business logo: an image URL, or one of the icon names from Icon.jsx
// Mix a hex colour with white (amt > 0) or black (amt < 0)
function shade(hex, amt) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
  if (!m) return hex;
  const t = amt < 0 ? 0 : 255;
  const a = Math.abs(amt);
  return `#${m.slice(1).map((h) => Math.round(parseInt(h, 16) * (1 - a) + t * a).toString(16).padStart(2, '0')).join('')}`;
}

// Business logo: a glossy emblem in the brand colour with a two-tone icon
export function Logo({ branding, size = 34 }) {
  const logo = branding?.logo || 'store';
  const isUrl = /^https?:\/\//.test(logo);
  const c = branding?.color || '#ca8a04';
  const style = {
    width: size,
    height: size,
    borderRadius: size * 0.3,
    '--c': c,
    '--c-hi': shade(c, 0.35),
    '--c-lo': shade(c, -0.45),
  };
  return (
    <div className={`logo tenant-logo ${size >= 48 ? 'big' : ''}`} style={style}>
      {isUrl ? <img src={logo} alt="" /> : GLYPHS[logo] ? (
        <BrandGlyph name={logo} size={Math.round(size * 0.66)} className="logo-ico" />
      ) : (
        <Icon name={ICONS[logo] ? logo : 'store'} size={Math.round(size * 0.54)} strokeWidth={size >= 48 ? 1.7 : 1.9} fill="rgba(255,255,255,0.22)" className="logo-ico" />
      )}
    </div>
  );
}

// Reward / stat tile: dark glass with a gold rim and a gold two-tone icon
export function IconBox({ name, icon: Cmp, size = 40 }) {
  const s = Math.round(size * 0.5);
  const props = { size: s, strokeWidth: 1.8, stroke: 'url(#l360-gold)', fill: 'rgba(234,179,8,0.16)', className: 'ico-box-ico' };
  return (
    <div className="ico-box" style={{ width: size, height: size, borderRadius: Math.max(8, size * 0.28) }}>
      {Cmp ? <Cmp {...props} /> : <RewardGlyph name={name} size={Math.round(size * (size <= 34 ? 0.78 : 0.68))} className="ico-box-ico" />}
    </div>
  );
}

export function CoinRain({ count = 28 }) {
  const coins = Array.from({ length: count }, () => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.8,
    dur: 1.6 + Math.random() * 1.4,
    scale: 0.6 + Math.random() * 0.7,
  }));
  return (
    <div className="coins" aria-hidden="true">
      {coins.map((c, i) => (
        <span key={i} className="coin"
          style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, width: 26 * c.scale, height: 26 * c.scale }} />
      ))}
    </div>
  );
}
