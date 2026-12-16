import { CheckCircle2, MessageSquareHeart, Pencil, Send, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field, Loading, Switch, useLoader } from '../components/ui.jsx';
import { useToast } from '../components/Toast.jsx';
import { date } from '../utils.js';

export const RATING_WORDS = ['', 'Needs a lot of work', 'Okay, but not there yet', 'Good', 'Really good', 'Love it'];

export function Stars({ value, size = 16 }) {
  return (
    <span className="rv-stars" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className={n <= value ? 'on' : ''} strokeWidth={1.8} />
      ))}
    </span>
  );
}

function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="rv-picker">
      <div className="rv-picker-stars" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n > 1 ? 's' : ''}`}
            className={`rv-star ${n <= shown ? 'on' : ''} ${n === value ? 'picked' : ''}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
          >
            <Star size={34} strokeWidth={1.6} />
          </button>
        ))}
      </div>
      <div className={`rv-word ${shown ? 'on' : ''}`}>{shown ? RATING_WORDS[shown] : 'Tap a star to rate'}</div>
    </div>
  );
}

const EMPTY = { rating: 0, liked: '', missing: '', publicOk: false };

export default function Feedback() {
  const { tenant, user } = useAuth();
  const toast = useToast();
  const [state, setState] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/reviews')
      .then((d) => {
        setState(d);
        if (d.review) setForm({ rating: d.review.rating, liked: d.review.liked, missing: d.review.missing, publicOk: d.review.publicOk });
        else setEditing(true);
      })
      .catch(setError);
  }, []);

  const loading = useLoader(!state);
  if (error && !state) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;

  const submit = async (e) => {
    e.preventDefault();
    if (!form.rating) {
      setError(new Error('Please pick a star rating first'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const d = await api('/reviews', { method: 'PUT', body: form });
      setState((s) => ({ ...s, review: d.review }));
      setEditing(false);
      try { localStorage.setItem('l360_review_nudge', 'done'); } catch { /* private mode */ }
      toast(state.review ? 'Your review was updated. Thank you!' : 'Thank you for your review!');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const r = state.review;

  return (
    <div className="stack-lg rv-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Your voice</div>
          <h1>Review Loyalty360</h1>
          <p className="muted">Tell us how Loyalty360 works for {tenant.name}. It takes about a minute.</p>
        </div>
      </div>

      <div className="rv-grid">
        {editing ? (
          <form className="card rv-form stack-lg" onSubmit={submit}>
            <div>
              <h2>How would you rate Loyalty360 so far?</h2>
              <p className="small faint" style={{ marginTop: 4 }}>Be honest: low ratings help us just as much as high ones.</p>
            </div>
            <StarPicker value={form.rating} onChange={(rating) => setForm({ ...form, rating })} />
            <Field label="What did you like?" hint="For example: the points dashboard, QR check-ins, the WhatsApp messages...">
              <textarea className="input" rows={4} maxLength={1000} value={form.liked}
                onChange={(e) => setForm({ ...form, liked: e.target.value })} placeholder="The part I liked most was..." />
            </Field>
            <Field label="What is missing or confusing?" hint="Anything that would stop you using it in your shop">
              <textarea className="input" rows={4} maxLength={1000} value={form.missing}
                onChange={(e) => setForm({ ...form, missing: e.target.value })} placeholder="I would use it more if..." />
            </Field>
            <div className="rv-consent">
              <Switch checked={form.publicOk} onChange={(v) => setForm({ ...form, publicOk: v })} label="Allow showing my review" />
              <div>
                <b>Loyalty360 may show my review on its website</b>
                <div className="small faint">Only your first name ({user.name.split(' ')[0]}), your business name, the stars and what you liked. You can change this any time.</div>
              </div>
            </div>
            <ErrorBox error={error} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              {r && <button type="button" className="btn" onClick={() => { setEditing(false); setError(null); }}>Cancel</button>}
              <button className="btn gold" disabled={busy}><Send size={15} /> {busy ? 'Sending...' : r ? 'Save changes' : 'Send review'}</button>
            </div>
          </form>
        ) : (
          <div className="card rv-thanks stack-lg">
            <div className="rv-thanks-head">
              <div className="rv-thanks-ico"><CheckCircle2 size={26} /></div>
              <div>
                <h2>Thank you, {user.name.split(' ')[0]}!</h2>
                <div className="small faint">Sent {date(r.createdAt)}{r.updatedAt !== r.createdAt ? `, updated ${date(r.updatedAt)}` : ''}</div>
              </div>
            </div>
            <div className="rv-quote">
              <Stars value={r.rating} size={20} />
              <div className="rv-word on">{RATING_WORDS[r.rating]}</div>
              {r.liked && <div><div className="rv-label">Liked</div><p>{r.liked}</p></div>}
              {r.missing && <div><div className="rv-label">Missing or confusing</div><p>{r.missing}</p></div>}
            </div>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span className={`badge ${r.publicOk ? 'amber' : 'gray'}`}>
                {r.featured ? 'Shown on the Loyalty360 website' : r.publicOk ? 'You allowed it to be shown publicly' : 'Private: only the Loyalty360 team sees it'}
              </span>
              <button type="button" className="btn" onClick={() => setEditing(true)}><Pencil size={14} /> Edit review</button>
            </div>
          </div>
        )}

        <aside className="card rv-side">
          <div className="rv-side-ico"><MessageSquareHeart size={22} /></div>
          <h3>Why we ask</h3>
          <p className="small muted">Loyalty360 is an early prototype. You can try nearly everything: customers, points, rewards, campaigns and QR check-ins.</p>
          <p className="small muted">Your review goes straight to the people building it and decides what we improve next.</p>
          <ul className="rv-points small">
            <li>One review per business, and you can edit it later</li>
            <li>Private unless you switch on sharing</li>
            <li>Not shown to your customers</li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
