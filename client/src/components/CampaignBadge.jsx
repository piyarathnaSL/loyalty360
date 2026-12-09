// Campaign emblems: a "boost" dial with the multiplier for points multipliers, and a gift on a
// parachute for one-time bonus drops. Drawn in the same gold two-tone style as reward icons.

function MultiplierArt({ multiplier }) {
  const label = `${Number(multiplier)}×`;
  return (
    <>
      <path className="ln thin" d="M7.5 33 A17 17 0 0 1 40.5 33" opacity="0.55" />
      <path className="dl thin" d="M10.5 22.5 l2 1.2 M16.5 15.5 l1.2 2 M31.5 15.5 l-1.2 2 M37.5 22.5 l-2 1.2" />
      <path className="s" d="M24 11.5 l6.4 6.4 h-4 l-2.4 -2.4 -2.4 2.4 h-4 z" />
      <path className="w" d="M24 4.5 l6.4 6.4 h-4 l-2.4 -2.4 -2.4 2.4 h-4 z" />
      <text x="24" y="42" textAnchor="middle" className="w camp-num" fontSize={label.length > 3 ? 16.5 : 20}>{label}</text>
    </>
  );
}

function BonusArt() {
  return (
    <>
      <path className="w" d="M6 19.5 a18 13.5 0 0 1 36 0 q-4.5 -3.2 -9 0 q-4.5 -3.2 -9 0 q-4.5 -3.2 -9 0 q-4.5 -3.2 -9 0 z" />
      <path className="dl thin" d="M15 18.6 Q16 10.5 24 6.5 M33 18.6 Q32 10.5 24 6.5 M24 6.5 V18.6" />
      <path className="ln thin" d="M7 20 L18.5 31.5 M41 20 L29.5 31.5 M24 19.5 V31" />
      <rect className="w" x="17.5" y="31" width="13" height="12" rx="1.6" />
      <rect className="d" x="22.8" y="31" width="2.4" height="12" opacity="0.75" />
      <path className="dl thin" d="M17.5 34.6 H30.5" />
      <circle className="s" cx="9" cy="36" r="2.4" />
      <circle className="s" cx="39.5" cy="38.5" r="1.9" />
      <circle className="s" cx="35" cy="44" r="1.3" />
    </>
  );
}

export default function CampaignBadge({ campaign, size = 50 }) {
  const { type, multiplier, status } = campaign;
  return (
    <div className={`ico-box camp-badge ${type} ${status}`} style={{ width: size, height: size, borderRadius: size * 0.28 }}>
      <svg viewBox="0 0 48 48" width={size * 0.8} height={size * 0.8} className="glyph rglyph ico-box-ico" aria-hidden="true">
        {type === 'bonus' ? <BonusArt /> : <MultiplierArt multiplier={multiplier} />}
      </svg>
    </div>
  );
}
