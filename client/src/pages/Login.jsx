import { Quote, Rocket, ShieldCheck, Star, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Brand } from '../components/Layout.jsx';
import { Link, Navigate, useNavigate } from 'react-router-dom';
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

export function AuthHero() {
  return (
    <div className="auth-hero">
      <Brand style={{ padding: 0 }} />
      <div>
        <h1>
          Turn every visit into <span>a reason to return.</span>
        </h1>
        <p className="muted" style={{ marginTop: 14, fontSize: 16, maxWidth: 460 }}>
          Points, tiers, rewards and campaigns for your business, with WhatsApp & SMS updates and QR check-ins.
        </p>
        <p className="faint small" style={{ marginTop: 22 }}>Built with MongoDB · Polar · Twilio</p>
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
    <div className="auth-wrap">
      <AuthHero />
      <div className="auth-form">
        <form className="card stack-lg" onSubmit={submit}>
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
                  className="btn"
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
          <button className="btn primary lg block" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
          <p className="muted" style={{ textAlign: 'center' }}>
            New business? <Link to="/signup">Create your free workspace</Link>
          </p>
          <p className="small faint" style={{ textAlign: 'center', marginTop: -6 }}>
            Collecting points? <Link to="/stores">Find stores near you</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
