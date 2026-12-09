import { Bell, Cherry, Citrus, Gem, MapPin, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { CoinRain, ErrorBox, Field, Loading } from '../../components/ui.jsx';
import { fmt, formatPhoneInput } from '../../utils.js';
import { BusinessHeader, MemberView } from './PublicLookup.jsx';

const SYMBOLS = ['cherry', 'lemon', 'star', 'bell', 'gem', 'seven'];
const PRIZE_FACE = { 100: ['seven', 'seven', 'seven'], 50: ['gem', 'gem', 'gem'], 30: ['bell', 'bell', 'bell'], 20: ['star', 'star', 'star'], 10: ['lemon', 'lemon', 'cherry'], 5: ['cherry', 'lemon', 'star'] };
const SYMBOL_ICON = { cherry: Cherry, lemon: Citrus, star: Star, bell: Bell, gem: Gem };
const ReelSymbol = ({ s }) => {
  if (s === 'seven') return <span>7</span>;
  const Cmp = SYMBOL_ICON[s];
  return <Cmp />;
};

// Where is the phone? Resolves with { lat, lng, accuracy } or rejects with a friendly message.
function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot share its location, so you cannot check in here.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (err) => reject(new Error(err.code === 1
        ? 'Location is blocked. Allow location for this page in your browser settings, then try again.'
        : 'We could not find your location. Move near a window or turn on GPS and try again.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}

// Lucky Spin: three reels that stop one after another on the prize the server picked.
function LuckySpin({ token, onDone }) {
  const [state, setState] = useState('ready'); // ready | spinning | done
  const [stopped, setStopped] = useState([false, false, false]);
  const [face, setFace] = useState(['seven', 'gem', 'star']);
  const [prize, setPrize] = useState(null);
  const [error, setError] = useState(null);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const spin = async () => {
    setState('spinning');
    setStopped([false, false, false]);
    try {
      const [r] = await Promise.all([api('/public/spin', { method: 'POST', body: { token } }), new Promise((ok) => setTimeout(ok, 900))]);
      setFace(PRIZE_FACE[r.prize] || PRIZE_FACE[5]);
      [0, 1, 2].forEach((i) => {
        timers.current.push(setTimeout(() => setStopped((s) => s.map((v, j) => (j === i ? true : v))), 500 + i * 550));
      });
      timers.current.push(setTimeout(() => {
        setPrize(r.prize);
        setState('done');
        onDone(r);
      }, 500 + 3 * 550));
    } catch (err) {
      setError(err);
      setState('done');
    }
  };

  const strip = [...SYMBOLS, ...SYMBOLS];
  return (
    <div className="card stack" style={{ textAlign: 'center' }}>
      <h2>Lucky Spin</h2>
      <p className="small muted">Win 5 to 100 bonus points!</p>
      <div className="reels-machine">
        <div className="reels">
          {[0, 1, 2].map((i) => (
            <div key={i} className="reel">
              {state === 'spinning' && !stopped[i] ? (
                <div className="reel-strip spinning" style={{ animationDuration: `${0.16 + i * 0.03}s` }}>
                  {strip.map((s, k) => <div key={k}><ReelSymbol s={s} /></div>)}
                </div>
              ) : (
                <div className="reel-strip"><div><ReelSymbol s={face[i]} /></div></div>
              )}
            </div>
          ))}
        </div>
      </div>
      <ErrorBox error={error} />
      {prize != null && <div className="spin-result">+{prize} points!</div>}
      {state === 'ready' && <button className="btn gold lg block" onClick={spin}>Pull the lever</button>}
      {prize != null && <CoinRain count={prize >= 50 ? 40 : 20} />}
    </div>
  );
}

export default function PublicCheckin() {
  const { token } = useParams();
  const [business, setBusiness] = useState(null);
  const [form, setForm] = useState({ phone: '', name: '', birthday: '', optIn: true });
  const [needsName, setNeedsName] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(''); // what the button says while busy

  useEffect(() => { api(`/public/checkin/${token}`).then(setBusiness).catch(setError); }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { phone: form.phone, ...(needsName ? { name: form.name, birthday: form.birthday || null, optIn: form.optIn } : {}) };
      if (business.geofence) {
        // the store only accepts check-ins from people who are actually there
        setStep('Checking you are at the store...');
        Object.assign(body, await getPosition());
      }
      setStep('');
      const r = await api(`/public/checkin/${token}`, { method: 'POST', body });
      if (r.status === 'needs_name') setNeedsName(true);
      else setResult(r);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setStep('');
    }
  };

  const onSpinDone = (r) => setResult((res) => ({ ...res, member: { ...res.member, points: r.points, tier: r.tier } }));

  if (!business) return <div className="center-screen">{error ? <ErrorBox error={error} /> : <Loading />}</div>;

  return (
    <div className="public-wrap">
      <div className="public">
        <BusinessHeader business={business}
          subtitle={result ? (result.status === 'joined' ? `Welcome to the club, ${result.member.name}!` : `Welcome back, ${result.member.name}!`) : 'Check in to earn points'} />

        {!result ? (
          <form className="card stack" onSubmit={submit}>
            <Field label="Phone number">
              <input className="input" style={{ fontSize: 18, padding: 14 }} inputMode="tel" required autoFocus placeholder="077 123 4567"
                value={form.phone} disabled={needsName} onChange={(e) => setForm({ ...form, phone: formatPhoneInput(e.target.value) })} />
            </Field>
            {needsName && (
              <>
                <div className="info-box small">New here! Join now and get <b>{business.welcomeBonus} points</b> free.</div>
                <Field label="Your name"><input className="input" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                <Field label="Birthday (optional)" hint="Get a birthday bonus every year. You also need it to check your points online.">
                  <input className="input" type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} />
                </Field>
                <label className="row small muted" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.optIn} onChange={(e) => setForm({ ...form, optIn: e.target.checked })} />
                  Send me WhatsApp / SMS updates about my points
                </label>
              </>
            )}
            {business.geofence && (
              <div className="geo-note small">
                <MapPin size={15} />
                <span>Check-ins only work at the store. Your phone will ask to share your location once, to confirm you are within {business.geofence.radiusM} m.{business.address ? ` (${business.address})` : ''}</span>
              </div>
            )}
            <ErrorBox error={error} />
            <button className="btn primary lg block" disabled={busy}>{busy ? (step || 'Please wait…') : needsName ? 'Join & get points' : 'Check in'}</button>
          </form>
        ) : (
          <>
            <div className="card" style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 34, fontWeight: 800, color: 'var(--gold)' }}>+{fmt(result.points)} points</div>
              <div className="muted">{result.status === 'joined' ? 'Welcome bonus added' : 'Check-in points added'}</div>
            </div>
            {result.spinToken && <LuckySpin token={result.spinToken} onDone={onSpinDone} />}
            <MemberView business={business} member={result.member} />
          </>
        )}
        <p className="small faint" style={{ textAlign: 'center' }}>Powered by Loyalty360</p>
      </div>
    </div>
  );
}
