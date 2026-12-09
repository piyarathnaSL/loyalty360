// Custom logo artwork for each business type, drawn on a 48 x 48 grid.
// Classes: w = solid white, s = soft white, d = dark brand tone (cut-outs), ln = white line, dl = dark line.
// The dark tone comes from --c-lo, set by the <Logo> emblem around it.

const steam = (xs, y = 4) => xs.map((x) => <path key={x} className="ln thin" d={`M${x} ${y + 9} c-2.5 -2.5 2.5 -4.5 0 -7.5 c-1.6 -1.9 0 -3.2 0.6 -3.8`} />);

export const GLYPHS = {
  coffee: (
    <>
      {steam([17, 23, 29], 1)}
      <path className="ln" d="M35 22 h2.5 a5.5 5.5 0 0 1 0 11 h-3.5" />
      <path className="w" d="M9 18.5 h27 v9.5 a11 11 0 0 1 -11 11 h-5 a11 11 0 0 1 -11 -11 z" />
      <ellipse className="d" cx="22.5" cy="19.2" rx="12.2" ry="2" opacity="0.55" />
      <rect className="s" x="5" y="41" width="35" height="3.2" rx="1.6" />
    </>
  ),
  soup: (
    <>
      {steam([18, 24], 0)}
      <path className="s" d="M29 15.5 c3 -7 9 -8.5 13 -8 c0.3 4.2 -3.2 9.6 -13 8 z" />
      <path className="dl thin" d="M31 14.5 c3 -2.6 6 -4.3 9.5 -5.6" />
      <rect className="w" x="4.5" y="20" width="39" height="4.2" rx="2.1" />
      <path className="w" d="M6.5 24 h35 a17.5 15 0 0 1 -35 0 z" />
      <path className="dl" d="M11 30 q3.2 -2.4 6.4 0 t6.4 0 t6.4 0 t6.4 0" />
      <rect className="s" x="17" y="39.5" width="14" height="3.4" rx="1.7" />
    </>
  ),
  pizza: (
    <>
      <path className="w" d="M7.5 11 Q24 4 40.5 11 L24 44 Z" strokeLinejoin="round" />
      <path className="s" d="M7.5 11 Q24 4 40.5 11 L38.6 15 Q24 9 9.4 15 Z" />
      <circle className="d" cx="19.5" cy="19.5" r="3.2" />
      <circle className="d" cx="28.6" cy="21" r="2.7" />
      <circle className="d" cx="23.4" cy="28.5" r="2.5" />
      <circle className="d" cx="24.6" cy="36" r="1.6" />
      <path className="dl thin" d="M14.5 15.5 l1.5 2 M32 15.8 l-1 2.2 M18 27 l1.2 1" />
    </>
  ),
  cake: (
    <>
      <path className="w" d="M24 2.5 c3.2 3 3.2 6.2 0 7.6 c-3.2 -1.4 -3.2 -4.6 0 -7.6 z" />
      <rect className="s" x="22.5" y="10.5" width="3" height="7.5" rx="1" />
      <rect className="w" x="13" y="17.5" width="22" height="10" rx="3" />
      <rect className="w" x="8" y="27" width="32" height="12.5" rx="3" />
      <path className="dl" d="M13.5 21.5 q2.75 2.6 5.5 0 t5.5 0 t5.5 0 t5.5 0" />
      <path className="dl" d="M8.5 31.5 q3 2.8 6 0 t6 0 t6 0 t6 0 t6.5 0" />
      <rect className="s" x="4.5" y="40.5" width="39" height="3.2" rx="1.6" />
    </>
  ),
  croissant: (
    <>
      {/* rolled lobes fanned along a crescent (arc centred below the glyph) */}
      <g transform="rotate(-62 6.6 34.4)">
        <ellipse className="s" cx="6.6" cy="34.4" rx="3.6" ry="5.8" />
      </g>
      <g transform="rotate(62 41.4 34.4)">
        <ellipse className="s" cx="41.4" cy="34.4" rx="3.6" ry="5.8" />
      </g>
      <g transform="rotate(-32 13.6 27.2)">
        <ellipse className="w seg" cx="13.6" cy="27.2" rx="5.4" ry="8.2" opacity="0.9" />
        <path className="dl thin" d="M9.2 27.6 q4.4 1.6 8.8 0" />
      </g>
      <g transform="rotate(32 34.4 27.2)">
        <ellipse className="w seg" cx="34.4" cy="27.2" rx="5.4" ry="8.2" opacity="0.9" />
        <path className="dl thin" d="M30 27.6 q4.4 1.6 8.8 0" />
      </g>
      <ellipse className="w seg" cx="24" cy="22.5" rx="6.6" ry="10.4" />
      <path className="dl" d="M18.6 19 q5.4 2 10.8 0 M18.4 26 q5.6 2 11.2 0" />
    </>
  ),
  scissors: (
    <>
      <path className="s" d="M30.5 31 L11 6.5 L8.8 8.4 L26.6 33.4 Z" />
      <path className="w" d="M17.5 31 L37 6.5 L39.2 8.4 L21.4 33.4 Z" />
      <circle className="ln thick" cx="14" cy="37" r="5.6" />
      <circle className="ln thick" cx="34" cy="37" r="5.6" />
      <circle className="d" cx="24" cy="21.6" r="2" />
      <path className="w" d="M42 17 l1 3 3 1 -3 1 -1 3 -1 -3 -3 -1 3 -1 z" opacity="0.8" />
      <path className="w" d="M6 19 l.7 2 2 .7 -2 .7 -.7 2 -.7 -2 -2 -.7 2 -.7 z" opacity="0.6" />
    </>
  ),
  dumbbell: (
    <>
      <rect className="s" x="12" y="21.5" width="24" height="5" rx="2.5" />
      <rect className="w" x="8.5" y="12" width="7" height="24" rx="2.4" />
      <rect className="w" x="32.5" y="12" width="7" height="24" rx="2.4" />
      <rect className="w" x="3" y="16.5" width="5.5" height="15" rx="2" opacity="0.85" />
      <rect className="w" x="39.5" y="16.5" width="5.5" height="15" rx="2" opacity="0.85" />
      <path className="dl thin" d="M11 15 v18 M35 15 v18" opacity="0.6" />
      <path className="dl thin" d="M20 22.5 v3 M23 22.5 v3 M26 22.5 v3 M29 22.5 v3" />
    </>
  ),
  book: (
    <>
      <path className="w" d="M24 12.5 C18.5 8.5 10.5 8 4.5 10 V38.5 C10.5 36.5 18.5 37 24 41 Z" />
      <path className="s" d="M24 12.5 C29.5 8.5 37.5 8 43.5 10 V38.5 C37.5 36.5 29.5 37 24 41 Z" />
      <path className="dl thin" d="M8.5 16 q6 -1.4 11.5 1 M8.5 21.5 q6 -1.4 11.5 1 M8.5 27 q6 -1.4 11.5 1 M8.5 32.5 q4 -1 7.5 .4" />
      <path className="dl thin" d="M28 17 q5.5 -2.4 11.5 -1 M28 22.5 q5.5 -2.4 11.5 -1 M28 28 q5.5 -2.4 11.5 -1" opacity="0.7" />
      <path className="d" d="M35 8.6 V20 l2.6 -2.2 2.6 2.2 V8.8 z" />
    </>
  ),
  shirt: (
    <>
      <path className="w" d="M16.5 6 L8 10 L3 20.5 L10.2 24.5 L12.5 21 V42 H35.5 V21 L37.8 24.5 L45 20.5 L40 10 L31.5 6 C30.5 10 27.6 12.2 24 12.2 C20.4 12.2 17.5 10 16.5 6 Z" strokeLinejoin="round" />
      <path className="dl" d="M16.5 6 C17.5 10 20.4 12.2 24 12.2 C27.6 12.2 30.5 10 31.5 6" />
      <path className="dl thin" d="M12.5 21 L10.4 14.5 M35.5 21 L37.6 14.5" opacity="0.6" />
      <rect className="dl thin" x="28" y="19.5" width="5" height="6" rx="1" />
      <path className="dl thin" d="M24 12.5 V38" strokeDasharray="0.1 3.4" />
    </>
  ),
  cart: (
    <>
      <circle className="s" cx="20" cy="10.5" r="4.4" />
      <rect className="s" x="27" y="4.5" width="6" height="10" rx="1.6" />
      <path className="ln" d="M3.5 7.5 H8.5 L15.5 34.5 H38" />
      <path className="w" d="M10.2 14 H43 L38.6 30.5 H14.6 Z" strokeLinejoin="round" />
      <path className="dl thin" d="M21.5 14 L22.5 30.5 M30.5 14 L30.3 30.5 M12 22.2 H41" />
      <circle className="w" cx="18.5" cy="40.5" r="3.4" />
      <circle className="w" cx="35" cy="40.5" r="3.4" />
    </>
  ),
  paw: (
    <>
      <ellipse className="w" cx="11.5" cy="21" rx="3.8" ry="5" transform="rotate(-22 11.5 21)" />
      <ellipse className="w" cx="19.5" cy="12.5" rx="4" ry="5.4" transform="rotate(-6 19.5 12.5)" />
      <ellipse className="w" cx="28.5" cy="12.5" rx="4" ry="5.4" transform="rotate(6 28.5 12.5)" />
      <ellipse className="w" cx="36.5" cy="21" rx="3.8" ry="5" transform="rotate(22 36.5 21)" />
      <path className="w" d="M24 25.5 c-6.4 0 -12.6 7.4 -12.6 12.4 c0 4.4 4.2 5.4 7.4 4.3 c2 -.7 3.6 -1.2 5.2 -1.2 s3.2 .5 5.2 1.2 c3.2 1.1 7.4 .1 7.4 -4.3 c0 -5 -6.2 -12.4 -12.6 -12.4 z" />
      <path className="d" d="M24 36.5 c-1.6 -1.6 -4.4 -.4 -3.4 1.8 c.6 1.3 3.4 3 3.4 3 s2.8 -1.7 3.4 -3 c1 -2.2 -1.8 -3.4 -3.4 -1.8 z" />
    </>
  ),
  flower: (
    <>
      <path className="ln" d="M24 30 V45" opacity="0.7" />
      <path className="s" d="M24 39 c-6.5 -.6 -10 -4.6 -10.4 -8.6 c5.6 -.2 9.2 3 10.4 8.6 z" />
      <path className="s" d="M24 42 c5.5 -.6 8.4 -4 8.8 -7.4 c-4.8 -.2 -7.8 2.6 -8.8 7.4 z" />
      {[0, 72, 144, 216, 288].map((a, i) => (
        <ellipse key={a} className="w" cx="24" cy="10.5" rx="5.2" ry="8.4" transform={`rotate(${a} 24 19.5)`} opacity={i % 2 ? 0.82 : 1} />
      ))}
      <circle className="d" cx="24" cy="19.5" r="5" />
      <circle className="w" cx="24" cy="19.5" r="2.6" opacity="0.9" />
    </>
  ),
  gem: (
    <>
      <path className="w" d="M14 8 H34 L43.5 18.5 L24 42.5 L4.5 18.5 Z" strokeLinejoin="round" />
      <path className="d" d="M30 18.5 H43.5 L24 42.5 Z" opacity="0.28" />
      <path className="d" d="M14 8 L18 18.5 L4.5 18.5 Z" opacity="0.14" />
      <path className="dl" d="M4.5 18.5 H43.5 M14 8 L18 18.5 L24 8 L30 18.5 L34 8 M18 18.5 L24 42.5 L30 18.5" />
      <path className="w" d="M40 4 l.8 2.4 2.4 .8 -2.4 .8 -.8 2.4 -.8 -2.4 -2.4 -.8 2.4 -.8 z" opacity="0.8" />
    </>
  ),
  star: (
    <>
      <path className="w" d="M24 5 L29.6 16.6 L42.4 18.4 L33.1 27.4 L35.3 40.1 L24 34.1 L12.7 40.1 L14.9 27.4 L5.6 18.4 L18.4 16.6 Z" strokeLinejoin="round" stroke="currentColor" strokeWidth="2.4" />
      <path className="d" d="M24 5 V34.1 L35.3 40.1 L33.1 27.4 L42.4 18.4 L29.6 16.6 Z" opacity="0.22" />
      <circle className="d" cx="24" cy="23" r="3" opacity="0.4" />
      <path className="w" d="M41 31 l.8 2.4 2.4 .8 -2.4 .8 -.8 2.4 -.8 -2.4 -2.4 -.8 2.4 -.8 z" opacity="0.75" />
    </>
  ),
  crown: (
    <>
      <path className="w" d="M6 16 L14.5 27 L24 10.5 L33.5 27 L42 16 L38.5 36 H9.5 Z" strokeLinejoin="round" />
      <circle className="w" cx="6" cy="14.5" r="3" />
      <circle className="w" cx="24" cy="8.5" r="3.3" />
      <circle className="w" cx="42" cy="14.5" r="3" />
      <rect className="s" x="9" y="36.5" width="30" height="5.5" rx="1.8" />
      <circle className="d" cx="17" cy="39.2" r="1.6" />
      <circle className="d" cx="24" cy="39.2" r="1.6" />
      <circle className="d" cx="31" cy="39.2" r="1.6" />
      <path className="d" d="M24 22 l2.6 4.2 -2.6 4.2 -2.6 -4.2 z" opacity="0.6" />
    </>
  ),
  store: (
    <>
      <rect className="s" x="8" y="22" width="32" height="21" rx="1.5" />
      <rect className="d" x="13" y="28" width="9" height="15" rx="1.2" />
      <rect className="d" x="26" y="28" width="10" height="8" rx="1.2" opacity="0.7" />
      <path className="dl thin" d="M31 28 v8" opacity="0.6" />
      <rect className="w" x="5" y="5" width="38" height="4" rx="1.6" />
      <path className="w" d="M5 10.5 H43 V17.5 a3.8 3.8 0 0 1 -7.6 0 a3.8 3.8 0 0 1 -7.6 0 a3.8 3.8 0 0 1 -7.6 0 a3.8 3.8 0 0 1 -7.6 0 a3.8 3.8 0 0 1 -7.6 0 Z" />
      <path className="dl thin" d="M12.6 10.5 v7 M27.8 10.5 v7 M20.2 10.5 v7 M35.4 10.5 v7" opacity="0.55" />
      <circle className="w" cx="20" cy="36" r="0.9" />
    </>
  ),
};

export const GLYPH_NAMES = Object.keys(GLYPHS);

export default function BrandGlyph({ name, size = 24, className = '' }) {
  const art = GLYPHS[name];
  if (!art) return null;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={`glyph ${className}`} aria-hidden="true">
      {art}
    </svg>
  );
}
