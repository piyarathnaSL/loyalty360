import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field } from '../components/ui.jsx';
import { AuthHero } from './Login.jsx';

export default function Signup() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ businessName: '', name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/app" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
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
    <div className="auth-wrap">
      <AuthHero />
      <div className="auth-form">
        <form className="card stack-lg" onSubmit={submit}>
          <div>
            <h1>Start your loyalty program</h1>
            <p className="muted" style={{ marginTop: 6 }}>
              Your business gets its own private workspace and a public link for customers. Free to start.
            </p>
          </div>
          <ErrorBox error={error} />
          <Field label="Business name">
            <input className="input" required value={form.businessName} onChange={set('businessName')} placeholder="e.g. Brew & Bean Café" />
          </Field>
          <Field label="Your name">
            <input className="input" required value={form.name} onChange={set('name')} autoComplete="name" />
          </Field>
          <Field label="Email">
            <input className="input" type="email" required value={form.email} onChange={set('email')} autoComplete="email" />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <input className="input" type="password" required minLength={8} value={form.password} onChange={set('password')} autoComplete="new-password" />
          </Field>
          <button className="btn primary lg block" disabled={busy}>{busy ? 'Creating…' : 'Create workspace'}</button>
          <p className="muted" style={{ textAlign: 'center' }}>
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
