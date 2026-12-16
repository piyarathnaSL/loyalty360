import { ArrowRight, Clapperboard, Quote, Rocket, ShieldCheck, Star, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { REPLAY_INTRO_EVENT } from '../components/Intro.jsx';
import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field, Logo } from '../components/ui.jsx';

const DEMOS = [
  { label: 'Merchant', Icon: Store, email: 'merchant@demo.com', password: 'Demo@1234' },
  { label: 'Starter plan', Icon: Rocket, email: 'starter@demo.com', password: 'Demo@1234' },
  { label: 'Super admin', Icon: ShieldCheck, email: 'admin@loyalty360.app', password: 'Admin@123' },
];

// Reviews that business owners allowed us to share (chosen by the admin). Rotates every 7 s.
function Testimonials() {
  const [items, setItems] = useState([]);
  const [i, setI] = useState(0);
  useEffect(() => {
    api('/public/testimonials').then((d) => setItems(d.items || [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (items.length < 2) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 7000);
    return () => clearInterval(t);
  }, [items.length]);
  if (!items.length) return null;
  const r = items[i % items.length];
  return (
    <figure className="testimonial" key={r._id}>
      <Quote size={22} className="testimonial-q" />
      <blockquote>{r.liked.length > 220 ? `${r.liked.slice(0, 217)}...` : r.liked}</blockquote>
      <figcaption>
        <Logo branding={r.branding} size={32} />
        <div>
          <b>{r.owner}</b>, {r.business}
          <div className="testimonial-stars">
            {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={12} className={n <= r.rating ? 'on' : ''} />)}
          </div>
        </div>
      </figcaption>
      {items.length > 1 && (
        <div className="testimonial-dots">
          {items.map((it, k) => <button key={it._id} type="button" className={k === i % items.length ? 'on' : ''} onClick={() => setI(k)} aria-label={`Review ${k + 1}`} />)}
        </div>
      )}
    </figure>
  );
}

// Gold-edged glass pill in the top-right corner that plays the intro again (components/Intro.jsx)
const replayStyle = (lit) => ({
  position: 'absolute',
  top: 20,
  right: 20,
  zIndex: 5,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  padding: '8px 16px',
  borderRadius: 999,
  font: 'inherit',
  fontSize: 12.5,
  fontWeight: 600,
  letterSpacing: '0.04em',
  color: lit ? '#fff3c4' : '#e9d9a8',
  cursor: 'pointer',
  background: lit
    ? 'linear-gradient(180deg, rgba(234, 179, 8, 0.2), rgba(24, 24, 27, 0.55))'
    : 'linear-gradient(180deg, rgba(255, 255, 255, 0.07), rgba(24, 24, 27, 0.45))',
  border: `1px solid ${lit ? 'rgba(250, 204, 21, 0.6)' : 'rgba(234, 179, 8, 0.28)'}`,
  boxShadow: lit
    ? 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 10px 28px -12px rgba(234, 179, 8, 0.7)'
    : 'inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 24px -14px rgba(0, 0, 0, 0.9)',
  backdropFilter: 'blur(12px) saturate(1.3)',
  WebkitBackdropFilter: 'blur(12px) saturate(1.3)',
  transform: lit ? 'translateY(-1px)' : 'none',
  transition: 'color 0.25s, background 0.3s, border-color 0.3s, box-shadow 0.3s, transform 0.3s',
});

export function ReplayIntroButton() {
  const [lit, setLit] = useState(false);
  return (
    <button
      type="button"
      style={replayStyle(lit)}
      onMouseEnter={() => setLit(true)}
      onMouseLeave={() => setLit(false)}
      onFocus={() => setLit(true)}
      onBlur={() => setLit(false)}
      onClick={() => window.dispatchEvent(new Event(REPLAY_INTRO_EVENT))}
    >
      <Clapperboard size={15} color="#facc15" />
      Replay 3D Intro
    </button>
  );
}

// Floating emblem crest above the auth card
export function AuthCrest() {
  return (
    <div className="auth-crest" aria-hidden="true">
      <span className="auth-crest-ring" />
      <img src="/brand/logo-mark.png" alt="" />
    </div>
  );
}

// Segmented "Log in | Create account" pill at the top of both auth cards. The gold thumb
// slides across when you switch (it remembers which tab you came from).
let lastAuthTab = null;
export function AuthSwitch({ active }) {
  const [from] = useState(() => lastAuthTab);
  useEffect(() => {
    lastAuthTab = active;
  }, [active]);
  const slide = from && from !== active;
  return (
    <nav className={`auth-switch ${slide ? 'slide' : ''}`} data-on={active} aria-label="Log in or create an account">
      <span className="auth-switch-thumb" aria-hidden="true" />
      <Link to="/login" className={active === 'login' ? 'on' : ''} aria-current={active === 'login' ? 'page' : undefined}>
        Log in
      </Link>
      <Link to="/signup" className={active === 'signup' ? 'on' : ''} aria-current={active === 'signup' ? 'page' : undefined}>
        Create account
      </Link>
    </nav>
  );
}

// The shared frame for /login and /signup (a layout route in App.jsx): the Replay button and the
// left hero stay mounted while you switch tabs, and only the form column (the <Outlet />) swaps.
// The 3D vortex lives in Backdrop.jsx, outside the routes, so it keeps spinning throughout.
export function AuthLayout() {
  return (
    <div className="auth-wrap" style={{ position: 'relative' }}>
      <ReplayIntroButton />
      <AuthHero />
      <Outlet />
    </div>
  );
}

export function AuthHero() {
  return (
    <div className="auth-hero">
      {/* typographic wordmark only: the 3D emblem in the vortex is the hero mark */}
      <div className="auth-wordmark" aria-label="Loyalty360">
        <span aria-hidden="true">LOYALTY</span>
        <b aria-hidden="true">360</b>
      </div>
      <div>
        <h1>
          Turn every visit into <span>a reason to return.</span>
        </h1>
        <p className="muted" style={{ marginTop: 14, fontSize: 16, maxWidth: 460 }}>
          Points, tiers, rewards and campaigns for your business, with WhatsApp & SMS updates and QR check-ins.
        </p>
        <p className="faint small" style={{ marginTop: 22 }}>Built with MongoDB · Polar · WhatsApp</p>
        <Testimonials />
      </div>
    </div>
  );
}

export default function Login() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={user.role === 'superadmin' ? '/admin' : '/app'} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api('/auth/login', { method: 'POST', body: form });
      signIn(data);
      navigate(data.user.role === 'superadmin' ? '/admin' : '/app');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-form" data-lenis-prevent>
      <form className="card stack-lg auth-card" onSubmit={submit} data-tilt="4">
        <AuthCrest />
        <AuthSwitch active="login" />
        <div>
          <h1>Welcome back</h1>
          <p className="muted" style={{ marginTop: 6 }}>Log in to your loyalty dashboard.</p>
        </div>
        <div>
          <div className="small muted" style={{ marginBottom: 8, fontWeight: 600 }}>Try a demo account</div>
          <div className="demo-btns">
            {DEMOS.map((d) => (
              <button
                key={d.email}
                type="button"
                className={`btn ${form.email === d.email ? 'on' : ''}`}
                aria-pressed={form.email === d.email}
                onClick={() => setForm({ email: d.email, password: d.password })}
              >
                <d.Icon size={18} />
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <ErrorBox error={error} />
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button className={`btn primary lg block auth-cta ${busy ? 'busy' : ''}`} disabled={busy}>
          {busy ? <span className="auth-cta-spin" aria-hidden="true" /> : null}
          {busy ? 'Logging in…' : 'Log in'}
          {!busy && <ArrowRight size={17} className="auth-cta-arrow" />}
        </button>
        <p className="small faint" style={{ textAlign: 'center' }}>
          Collecting points? <Link to="/stores">Find stores near you</Link>
        </p>
      </form>
    </div>
  );
}
