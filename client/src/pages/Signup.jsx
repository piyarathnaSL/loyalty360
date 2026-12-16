import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';
import { AuthCrest, AuthSwitch } from './Login.jsx';

export default function Signup() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ businessName: '', name: '', email: '', password: '' });
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/app" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const mismatch = confirm.length > 0 && confirm !== form.password;

  const submit = async (e) => {
    e.preventDefault();
    if (confirm !== form.password) {
      setError(new Error('The two passwords do not match'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      signIn(await api('/auth/signup', { method: 'POST', body: form }));
      navigate('/app');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-form" data-lenis-prevent>
      <form className="card stack-lg auth-card wide" onSubmit={submit} data-tilt="3">
        <AuthCrest />
        <AuthSwitch active="signup" />
        <div>
          <h1>Start your loyalty program</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            Your own private workspace and a public link for customers. Free to start.
          </p>
        </div>
        <ErrorBox error={error} />
        <div className="auth-grid">
          <Field label="Your name">
            <input className="input" required value={form.name} onChange={set('name')} autoComplete="name" />
          </Field>
          <Field label="Business name">
            <input className="input" required value={form.businessName} onChange={set('businessName')} placeholder="e.g. Brew & Bean Café" />
          </Field>
          <div className="span-2">
            <Field label="Email">
              <input className="input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" />
            </Field>
          </div>
          <Field label="Password" hint="At least 8 characters">
            <input className="input" type="password" required minLength={8} value={form.password} onChange={set('password')} autoComplete="new-password" />
          </Field>
          <Field label="Confirm password" hint={mismatch ? "Doesn't match yet" : ' '}>
            <input
              className={`input ${mismatch ? 'invalid' : ''}`}
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              aria-invalid={mismatch}
            />
          </Field>
        </div>
        <button className={`btn primary lg block auth-cta ${busy ? 'busy' : ''}`} disabled={busy}>
          {busy ? <span className="auth-cta-spin" aria-hidden="true" /> : null}
          {busy ? 'Creating…' : 'Create workspace'}
          {!busy && <ArrowRight size={17} className="auth-cta-arrow" />}
        </button>
      </form>
    </div>
  );
}
