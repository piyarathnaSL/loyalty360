import { ArrowRight, Crosshair, MapPin, Navigation } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Brand } from '../../components/Layout.jsx';
import { PipelineCode } from '../../components/PipelineView.jsx';
import { ErrorBox, Logo, Seg } from '../../components/ui.jsx';

// Places to try when the visitor would rather not share their location
const PLACES = [
  { id: 'colombo', label: 'Colombo', lat: 6.9271, lng: 79.8612 },
  { id: 'kandy', label: 'Kandy', lat: 7.2906, lng: 80.6337 },
  { id: 'galle', label: 'Galle', lat: 6.0329, lng: 80.2168 },
  { id: 'negombo', label: 'Negombo', lat: 7.2083, lng: 79.8358 },
];

const distance = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

// Compass bearing from one point to another, in radians (0 = north, clockwise)
function bearing(from, to) {
  const r = Math.PI / 180;
  const y = Math.sin((to.lng - from.lng) * r) * Math.cos(to.lat * r);
  const x = Math.cos(from.lat * r) * Math.sin(to.lat * r) - Math.sin(from.lat * r) * Math.cos(to.lat * r) * Math.cos((to.lng - from.lng) * r);
  return Math.atan2(y, x);
}

function Radar({ origin, stores, km, hover, setHover }) {
  const R = 150;
  const C = 170;
  // square-root scale so close stores do not all pile up in the middle
  const scale = (m) => Math.sqrt(Math.min(m, km * 1000) / (km * 1000)) * R;
  return (
    <svg viewBox="0 0 340 340" className="radar">
      <defs>
        <radialGradient id="radarBg">
          <stop offset="0" stopColor="#eab308" stopOpacity="0.14" />
          <stop offset="1" stopColor="#eab308" stopOpacity="0.02" />
        </radialGradient>
        <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#facc15" stopOpacity="0" />
          <stop offset="1" stopColor="#facc15" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <circle cx={C} cy={C} r={R} fill="url(#radarBg)" stroke="var(--gold-line)" />
      {[0.25, 0.5, 0.75].map((f) => (
        <g key={f}>
          <circle cx={C} cy={C} r={R * Math.sqrt(f)} className="radar-ring" />
          <text x={C + 4} y={C - R * Math.sqrt(f) - 3} className="radar-label">{distance(km * 1000 * f)}</text>
        </g>
      ))}
      <line x1={C - R} x2={C + R} y1={C} y2={C} className="radar-ring" />
      <line x1={C} x2={C} y1={C - R} y2={C + R} className="radar-ring" />
      <text x={C} y={C - R - 6} className="radar-n">N</text>
      <g className="radar-sweep" style={{ transformOrigin: `${C}px ${C}px` }}>
        <path d={`M${C},${C} L${C + R},${C} A${R},${R} 0 0,0 ${C + R * Math.cos(-0.7)},${C + R * Math.sin(-0.7)} Z`} fill="url(#sweep)" />
      </g>
      {stores.map((s, i) => {
        const [lng, lat] = s.location.coordinates;
        const b = bearing(origin, { lat, lng });
        const d = scale(s.distanceM);
        const x = C + d * Math.sin(b);
        const y = C - d * Math.cos(b);
        return (
          <g key={s.slug} className={`radar-store ${hover === s.slug ? 'hot' : ''}`} style={{ animationDelay: `${0.3 + i * 0.08}s` }}
            onMouseEnter={() => setHover(s.slug)} onMouseLeave={() => setHover(null)}>
            <circle cx={x} cy={y} r="11" className="radar-halo" />
            <circle cx={x} cy={y} r="5" fill={s.branding?.color || '#eab308'} stroke="#000" strokeWidth="1.5" />
            {(hover === s.slug || i === 0) && <text x={x} y={y - 12} className="radar-name">{s.name}</text>}
          </g>
        );
      })}
      <circle cx={C} cy={C} r="6" className="radar-you" />
      <circle cx={C} cy={C} r="6" className="radar-you-ping" />
    </svg>
  );
}

const PIPELINE = `[
  {
    "$geoNear": {
      "near": { "type": "Point", "coordinates": [<lng>, <lat>] },
      "distanceField": "distanceM",
      "maxDistance": <km> * 1000,
      "spherical": true,
      "query": { "planStatus": "active" }
    }
  },
  { "$limit": 20 }
]`;

export default function Stores() {
  const [origin, setOrigin] = useState(null); // { lat, lng, label }
  const [km, setKm] = useState(25);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [locating, setLocating] = useState(false);
  const [hover, setHover] = useState(null);

  const locate = useCallback(() => {
    if (!navigator.geolocation) return setError(new Error('This browser cannot share its location. Pick a city instead.'));
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude, label: 'You', id: 'me' });
      },
      () => {
        setLocating(false);
        setError(new Error('Location was not shared. Showing stores around Colombo instead.'));
        setOrigin({ ...PLACES[0] });
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
    );
  }, []);

  useEffect(() => {
    if (!origin) return;
    setData(null);
    api('/public/nearby', { query: { lat: origin.lat, lng: origin.lng, km } }).then(setData).catch(setError);
  }, [origin, km]);

  const stores = data?.stores || [];

  return (
    <div className="stores-page">
      <header className="stores-top">
        <Link to="/"><Brand /></Link>
        <Link to="/login" className="btn sm ghost">Business login</Link>
      </header>

      <div className="stores-hero">
        <div className="eyebrow">Stores near me</div>
        <h1>Earn points around the corner</h1>
        <p className="muted">Every Loyalty360 business near you, nearest first. Found by MongoDB with a single $geoNear stage on a 2dsphere index.</p>
        <div className="stores-controls">
          <button type="button" className={`btn ${origin?.id === 'me' ? 'gold' : 'primary'}`} onClick={locate} disabled={locating}>
            <Crosshair size={15} /> {locating ? 'Finding you...' : 'Use my location'}
          </button>
          <span className="faint small">or try</span>
          {PLACES.map((p) => (
            <button key={p.id} type="button" className={`btn sm ${origin?.id === p.id ? 'on-place' : ''}`} onClick={() => { setError(null); setOrigin({ ...p }); }}>{p.label}</button>
          ))}
        </div>
      </div>

      {error && <div className="stores-err"><ErrorBox error={error} /></div>}

      {origin && (
        <div className="stores-body">
          <div className="card stores-radar">
            <div className="card-head">
              <h2>Around {origin.label === 'You' ? 'you' : origin.label}</h2>
              <Seg value={km} onChange={setKm} options={[{ value: 5, label: '5 km' }, { value: 25, label: '25 km' }, { value: 100, label: '100 km' }, { value: 300, label: '300 km' }]} />
            </div>
            <Radar key={`${origin.lat},${origin.lng},${km}`} origin={origin} stores={stores} km={km} hover={hover} setHover={setHover} />
            <details className="stores-pipeline">
              <summary className="small">The query behind this</summary>
              <PipelineCode code={PIPELINE} />
            </details>
          </div>

          <div className="stores-list">
            {!data && <div className="card empty">Searching...</div>}
            {data && !stores.length && <div className="card empty">No stores within {km} km. Try a wider distance.</div>}
            {stores.map((s, i) => {
              const [lng, lat] = s.location.coordinates;
              return (
                <div key={s.slug} className={`store-row ${hover === s.slug ? 'hot' : ''}`} style={{ animationDelay: `${i * 0.06}s` }}
                  onMouseEnter={() => setHover(s.slug)} onMouseLeave={() => setHover(null)}>
                  <span className="store-rank num">{i + 1}</span>
                  <Logo branding={s.branding} size={42} />
                  <div className="grow">
                    <div className="store-name">{s.name}</div>
                    <div className="small faint">{s.address || s.branding?.tagline || ''}</div>
                  </div>
                  <div className="store-dist">
                    <b className="num">{distance(s.distanceM)}</b>
                    <a className="small" href={`https://www.openstreetmap.org/directions?to=${lat},${lng}`} target="_blank" rel="noreferrer"><Navigation size={12} /> Directions</a>
                  </div>
                  <Link to={`/p/${s.slug}`} className="btn sm" title="See rewards and check your points"><MapPin size={14} /> Rewards <ArrowRight size={13} /></Link>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
