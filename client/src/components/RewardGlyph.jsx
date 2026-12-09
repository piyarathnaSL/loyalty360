// Custom reward icons, drawn bolder than the business logos so they stay clear at small
// sizes (the Reward race tokens are about 26 px). Same classes as BrandGlyph:
// w = main tone, s = soft tone, d = dark cut-out, ln = main line, dl = dark line.
import { GLYPHS } from './BrandGlyph.jsx';

const REWARD_ONLY = {
  gift: (
    <>
      <path className="w" d="M24 15 c-3 -8.5 -13.5 -9.5 -12.5 -3 c.8 4.2 8 3.4 12.5 3 z" />
      <path className="w" d="M24 15 c3 -8.5 13.5 -9.5 12.5 -3 c-.8 4.2 -8 3.4 -12.5 3 z" />
      <rect className="w" x="4.5" y="15" width="39" height="8.5" rx="2" />
      <rect className="w" x="7.5" y="23" width="33" height="20" rx="2.5" />
      <rect className="d" x="21.4" y="15" width="5.2" height="28" opacity="0.75" />
      <path className="dl" d="M7.5 23.5 H40.5" />
    </>
  ),
  cookie: (
    <>
      <circle className="w" cx="23" cy="25" r="18.5" />
      <circle className="cut" cx="40.5" cy="11" r="7" />
      <circle className="cut" cx="44" cy="19" r="4.2" />
      <circle className="d" cx="16" cy="18" r="2.8" />
      <circle className="d" cx="26.5" cy="15.5" r="2.3" />
      <circle className="d" cx="19" cy="29.5" r="2.6" />
      <circle className="d" cx="30.5" cy="28" r="3" />
      <circle className="d" cx="25" cy="37" r="2.1" />
      <circle className="d" cx="11.5" cy="26" r="1.7" />
    </>
  ),
  sandwich: (
    <>
      <path className="w" d="M6 18.5 Q24 3.5 42 18.5 V21.5 H6 Z" />
      <path className="s" d="M4.5 21.5 q3 3.4 6.5 0 t6.5 0 t6.5 0 t6.5 0 t6.5 0 t6.5 0 v3.6 H4.5 z" />
      <path className="w" d="M6 25 H42 V28.2 H31.5 q-1.8 4.4 -3.6 0 H6 Z" opacity="0.9" />
      <rect className="d" x="7" y="28.2" width="34" height="2.4" opacity="0.45" />
      <rect className="w" x="6" y="31" width="36" height="8" rx="3.2" />
      <path className="dl thin" d="M16 11.5 l1.5 1.4 M23 9 l1.5 1.4 M30 11 l1.5 1.4" />
    </>
  ),
  utensils: (
    <>
      <rect className="w" x="8.5" y="4" width="2.8" height="13" rx="1.4" />
      <rect className="w" x="13.3" y="4" width="2.8" height="13" rx="1.4" />
      <rect className="w" x="18.1" y="4" width="2.8" height="13" rx="1.4" />
      <path className="w" d="M8.5 15.5 H20.9 V19 a6 6 0 0 1 -4.2 5.7 V42 a2 2 0 0 1 -4 0 V24.7 a6 6 0 0 1 -4.2 -5.7 z" />
      <path className="w" d="M35.2 4.6 c-6.2 3.4 -7.6 13 -6.4 19.6 h3.4 V42 a2 2 0 0 0 4 0 V5.6 c0 -.9 -.6 -1.3 -1 -1 z" />
      <path className="dl thin" d="M33.4 9 c-2 3 -2.6 7.4 -2.4 11" opacity="0.6" />
    </>
  ),
  drink: (
    <>
      <path className="ln" d="M26.5 11 L30.5 2.5 H36" />
      <rect className="w" x="9.5" y="10" width="29" height="5.4" rx="2.2" />
      <path className="w" d="M12 15 H36 L32.8 44 H15.2 Z" />
      <path className="d" d="M13.1 24.5 H34.9 L34.2 31 H13.8 Z" opacity="0.55" />
      <path className="w" d="M24 26.2 l.7 1.6 1.7 .3 -1.2 1.2 .3 1.7 -1.5 -.8 -1.5 .8 .3 -1.7 -1.2 -1.2 1.7 -.3 z" />
    </>
  ),
  'ice-cream': (
    <>
      <path className="s" d="M13.5 22 H34.5 L24 45.5 Z" />
      <path className="dl thin" d="M18 26 L28.5 36.5 M23 23 L31.2 31.2 M30 25.5 L20.5 35 M25.5 23 L17 31.5" />
      <circle className="w" cx="24" cy="15.5" r="10" />
      <path className="w" d="M13.4 18 q2.6 4.6 5.3 1.2 q2.6 4.2 5.3 .2 q2.6 4.2 5.3 -.2 q2.7 3.4 5.3 -1.2 V15 H13.4 z" />
      <circle className="d" cx="24" cy="4.6" r="3.2" />
      <path className="dl thin" d="M24 4 q1.5 -3 4 -3.5" />
      <path className="dl thin" d="M18.5 11 q2 -2.5 5 -2.6" opacity="0.6" />
    </>
  ),
  wine: (
    <>
      <path className="w" d="M13.5 4.5 H34.5 C34.8 18 30.6 25.5 24 25.5 C17.4 25.5 13.2 18 13.5 4.5 Z" />
      <path className="s" d="M13.5 4.5 H34.5 C34.6 7.6 34.4 10.4 34 13 H14 C13.6 10.4 13.4 7.6 13.5 4.5 Z" />
      <path className="dl thin" d="M14 13 H34" />
      <rect className="w" x="22.4" y="25" width="3.2" height="13.5" rx="1" />
      <ellipse className="w" cx="24" cy="41" rx="9.5" ry="2.8" />
      <path className="dl thin" d="M29.5 16.5 c-.5 3 -2 5.6 -4 6.8" opacity="0.6" />
    </>
  ),
  cold: (
    <>
      <path className="s" d="M10.5 11 H37.5 L34.2 44.5 H13.8 Z" />
      <path className="ln" d="M31.5 2.5 L27 38" />
      <path className="w" d="M12 21.5 H36 L34.2 44.5 H13.8 Z" />
      <rect className="w seg" x="15" y="15.5" width="8" height="8" rx="1.8" transform="rotate(-14 19 19.5)" />
      <rect className="w seg" x="25" y="17.5" width="7.5" height="7.5" rx="1.8" transform="rotate(12 28.75 21.25)" />
      <path className="dl thin" d="M15.5 28 q8.5 2.6 17 0" opacity="0.55" />
      <circle className="d" cx="19" cy="35" r="1.4" opacity="0.6" />
      <circle className="d" cx="28" cy="38" r="1.1" opacity="0.6" />
    </>
  ),
  percent: (
    <>
      <path className="w" d="M24 4 L28.4 7.6 L34 6.7 L36 12 L41.3 14 L40.4 19.6 L44 24 L40.4 28.4 L41.3 34 L36 36 L34 41.3 L28.4 40.4 L24 44 L19.6 40.4 L14 41.3 L12 36 L6.7 34 L7.6 28.4 L4 24 L7.6 19.6 L6.7 14 L12 12 L14 6.7 L19.6 7.6 Z" strokeLinejoin="round" />
      <circle className="d" cx="18" cy="18" r="3.6" />
      <circle className="d" cx="30" cy="30" r="3.6" />
      <path className="dl thick" d="M31 16.5 L17 31.5" />
    </>
  ),
  tag: (
    <>
      <path className="w" d="M5.5 8.5 a3 3 0 0 1 3 -3 h13.2 a3 3 0 0 1 2.1 .9 l18.4 18.4 a3 3 0 0 1 0 4.2 l-13.2 13.2 a3 3 0 0 1 -4.2 0 l-18.4 -18.4 a3 3 0 0 1 -.9 -2.1 z" />
      <circle className="d" cx="14" cy="14" r="3.2" />
      <path className="ln thin" d="M14 14 c-5 -4 -10 -6 -11 -11" />
      <path className="dl" d="M21.5 27.5 l7 -7 M25.5 31.5 l7 -7" />
    </>
  ),
  ticket: (
    <g transform="rotate(-14 24 24)">
      <path className="w" d="M5 14 H43 V20 a4 4 0 0 0 0 8 V34 H5 V28 a4 4 0 0 0 0 -8 Z" />
      <path className="dl" d="M32 15.5 V32.5" strokeDasharray="2 3" />
      <path className="d" d="M18.5 18 l1.9 3.9 4.3 .6 -3.1 3 .7 4.3 -3.8 -2 -3.8 2 .7 -4.3 -3.1 -3 4.3 -.6 z" />
      <path className="dl thin" d="M36 20 v8" opacity="0.6" />
    </g>
  ),
  trophy: (
    <>
      <path className="ln" d="M13 9.5 H8 V13 a6.5 6.5 0 0 0 6.5 6.5 M35 9.5 H40 V13 a6.5 6.5 0 0 1 -6.5 6.5" />
      <path className="w" d="M12.5 5.5 H35.5 V15.5 a11.5 11.5 0 0 1 -23 0 Z" />
      <rect className="s" x="21.3" y="26.5" width="5.4" height="8" />
      <rect className="w" x="14" y="34" width="20" height="4.2" rx="1.2" />
      <rect className="w" x="10.5" y="38" width="27" height="5.5" rx="1.6" />
      <path className="d" d="M24 9.5 l1.7 3.4 3.8 .5 -2.7 2.7 .6 3.7 -3.4 -1.8 -3.4 1.8 .6 -3.7 -2.7 -2.7 3.8 -.5 z" />
    </>
  ),
  award: (
    <>
      <path className="s" d="M14 3.5 H22 L28 19 H20 Z" />
      <path className="w" d="M34 3.5 H26 L20 19 H28 Z" />
      <circle className="w" cx="24" cy="31" r="12.5" />
      <circle className="dl" cx="24" cy="31" r="8.6" />
      <path className="d" d="M24 25 l1.9 3.8 4.2 .6 -3 3 .7 4.2 -3.8 -2 -3.8 2 .7 -4.2 -3 -3 4.2 -.6 z" />
    </>
  ),
  'graduation-cap': (
    <>
      <path className="s" d="M12 21.5 V30.5 c0 4 5.4 7 12 7 s12 -3 12 -7 V21.5 L24 26.8 Z" />
      <path className="w" d="M24 7.5 L45 17 L24 26.5 L3 17 Z" strokeLinejoin="round" />
      <circle className="d" cx="24" cy="17" r="1.9" />
      <path className="ln thin" d="M24 17 L40 21 V31" />
      <rect className="w" x="38.4" y="30" width="3.2" height="7" rx="1.2" />
    </>
  ),
  bag: (
    <>
      <path className="ln" d="M16.5 17 V12.5 a7.5 7.5 0 0 1 15 0 V17" />
      <path className="w" d="M8 15.5 H40 L38 43.5 H10 Z" strokeLinejoin="round" />
      <circle className="d" cx="16.5" cy="21" r="1.7" />
      <circle className="d" cx="31.5" cy="21" r="1.7" />
      <path className="d" d="M24 36 c-1.6 -1.7 -5 -3.6 -5 -6.2 c0 -2.6 3.4 -3.6 5 -1.3 c1.6 -2.3 5 -1.3 5 1.3 c0 2.6 -3.4 4.5 -5 6.2 z" opacity="0.8" />
    </>
  ),
  car: (
    <>
      <path className="w" d="M3.5 31 v-5.5 a3 3 0 0 1 2.1 -2.9 l4.6 -1.4 l5 -7.2 a4 4 0 0 1 3.3 -1.7 H30 a4 4 0 0 1 3.1 1.5 l5.9 7.4 l4.3 1.1 a3 3 0 0 1 2.2 2.9 V31 a2 2 0 0 1 -2 2 H5.5 a2 2 0 0 1 -2 -2 Z" />
      <path className="d" d="M17 15 H23 V21.2 H12.7 Z" />
      <path className="d" d="M26 15 H30 L35 21.2 H26 Z" />
      <circle className="d" cx="13" cy="33" r="5.4" />
      <circle className="w" cx="13" cy="33" r="2.4" />
      <circle className="d" cx="35" cy="33" r="5.4" />
      <circle className="w" cx="35" cy="33" r="2.4" />
      <rect className="d" x="40" y="24.5" width="3.4" height="2.2" rx="1" opacity="0.6" />
    </>
  ),
};

export const REWARD_GLYPHS = { ...GLYPHS, ...REWARD_ONLY };

export default function RewardGlyph({ name, size = 24, className = '' }) {
  const art = REWARD_GLYPHS[name] || REWARD_GLYPHS.gift;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`glyph rglyph ${className}`} aria-hidden="true">
      {art}
    </svg>
  );
}
