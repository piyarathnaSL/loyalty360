import { ChevronLeft, ChevronRight, LayoutGrid, List, MessageSquareOff, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { Avatar, ErrorBox, Field, Loading, Modal, Switch, TierBadge, tierKind, useLoader } from '../components/ui.jsx';
import { date, displayPhone, fmt, formatPhoneInput } from '../utils.js';

export function CustomerForm({ initial = {}, onSubmit, onClose, title, submitLabel }) {
  const [form, setForm] = useState({
    name: initial.name || '',
    phone: initial.phone ? displayPhone(initial.phone) : '',
    email: initial.email || '',
    birthday: initial.birthday?.month
      ? `2000-${String(initial.birthday.month).padStart(2, '0')}-${String(initial.birthday.day).padStart(2, '0')}`
      : '',
    optIn: initial.optIn ?? true,
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ ...form, birthday: form.birthday || null });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label="Full name">
          <input className="input" required autoFocus value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Phone number" hint="Sri Lankan numbers are saved as +94 automatically">
          <input className="input" required inputMode="tel" value={form.phone} placeholder="077 123 4567"
            onChange={(e) => setForm({ ...form, phone: formatPhoneInput(e.target.value) })} />
        </Field>
        <div className="grid g2">
          <Field label="Email (optional)">
            <input className="input" type="email" value={form.email} onChange={set('email')} />
          </Field>
          <Field label="Birthday (optional)">
            <input className="input" type="date" value={form.birthday} onChange={set('birthday')} />
          </Field>
        </div>
        <div className="row between card" style={{ padding: 12 }}>
          <div>
            <div style={{ fontWeight: 600 }}>WhatsApp / SMS updates</div>
            <div className="small muted">The member agreed to receive messages</div>
          </div>
          <Switch checked={form.optIn} onChange={(v) => setForm({ ...form, optIn: v })} label="Messages" />
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

// How far a member is towards the next tier, from lifetime points
function tierProgress(tiers, lifetime) {
  const sorted = [...tiers].sort((a, b) => a.minPoints - b.minPoints);
  const next = sorted.find((t) => t.minPoints > lifetime);
  if (!next) return { pct: 100, label: 'Top tier' };
  const cur = [...sorted].reverse().find((t) => t.minPoints <= lifetime) || sorted[0];
  const pct = Math.round(((lifetime - cur.minPoints) / Math.max(1, next.minPoints - cur.minPoints)) * 100);
  return { pct, label: `${fmt(next.minPoints - lifetime)} to ${next.name}` };
}

function RankMark({ rank }) {
  if (!rank) return null;
  return <span className={`rank-mark ${rank <= 3 ? `r${rank}` : ''}`}>{rank}</span>;
}

// Member card with a 3D tilt and a light that follows the cursor
function MemberCard({ c, tiers, rank, index, onOpen }) {
  const ref = useRef(null);
  const prog = tierProgress(tiers, c.lifetimePoints);
  const onMove = (e) => {
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${(0.5 - y) * 10}deg`);
    el.style.setProperty('--ry', `${(x - 0.5) * 12}deg`);
    el.style.setProperty('--mx', `${x * 100}%`);
    el.style.setProperty('--my', `${y * 100}%`);
  };
  const onLeave = () => {
    ref.current.style.setProperty('--rx', '0deg');
    ref.current.style.setProperty('--ry', '0deg');
  };
  return (
    <button ref={ref} className={`member-card ${tierKind(tiers, c.tier)}`} style={{ animationDelay: `${index * 0.04}s` }}
      onMouseMove={onMove} onMouseLeave={onLeave} onClick={onOpen}>
      <div className="mc-top">
        <Avatar name={c.name} tier={c.tier} tiers={tiers} size={46} />
        <RankMark rank={rank} />
      </div>
      <div className="mc-name">{c.name}</div>
      <div className="mc-phone num">{displayPhone(c.phone)}</div>
      <TierBadge tiers={tiers} name={c.tier} />
      <div className="mc-points num">{fmt(c.pointsBalance)}<small>pts</small></div>
      <div className="mc-progress"><div style={{ width: `${prog.pct}%` }} /></div>
      <div className="mc-foot"><span>{prog.label}</span><span>since {date(c.createdAt)}</span></div>
    </button>
  );
}

export default function Customers() {
  const { tenant } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [tier, setTier] = useState('');
  const [sort, setSort] = useState(params.get('sort') || 'newest');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(params.get('new') === '1');
  const [view, setView] = useState(() => localStorage.getItem('l360_members_view') || 'list');
  const changeView = (v) => {
    setView(v);
    localStorage.setItem('l360_members_view', v);
  };

  useEffect(() => {
    const t = setTimeout(() => {
      api('/customers', { query: { q, tier, sort, page } }).then(setData).catch(setError);
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, tier, sort, page]);

  const create = async (form) => {
    const c = await api('/customers', { method: 'POST', body: form });
    toast(`${c.name} joined with ${fmt(c.pointsBalance)} welcome points`);
    setAdding(false);
    navigate(`/app/customers/${c._id}`);
  };

  const limit = tenant.limits.customers;
  const ranked = sort === 'points' || sort === 'lifetime';

  const loading = useLoader(!data);
  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="muted">
            {data ? `${fmt(data.total)} ${q || tier ? 'matching' : ''} members` : ' '}
            {limit != null && !q && !tier && data ? ` · plan limit ${fmt(limit)}` : ''}
          </p>
        </div>
        <button className="btn primary" onClick={() => setAdding(true)}><UserPlus size={16} /> New member</button>
      </div>

      <div className="card tight">
        <div className="row wrap" style={{ padding: 14, borderBottom: '1px solid var(--border)' }}>
          <input className="input grow" style={{ maxWidth: 340 }} placeholder="Search name, phone or email…" value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <select className="input" style={{ width: 150 }} value={tier} onChange={(e) => { setTier(e.target.value); setPage(1); }}>
            <option value="">All tiers</option>
            {tenant.tiers.map((t) => <option key={t.name}>{t.name}</option>)}
          </select>
          <select className="input" style={{ width: 170 }} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); setParams({}); }}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="points">Most points</option>
            <option value="lifetime">Most lifetime points</option>
            <option value="name">Name A–Z</option>
          </select>
          <div className="seg view-toggle" style={{ marginLeft: 'auto' }}>
            <button className={view === 'list' ? 'on' : ''} onClick={() => changeView('list')} aria-label="List view"><List size={15} /></button>
            <button className={view === 'cards' ? 'on' : ''} onClick={() => changeView('cards')} aria-label="Card view"><LayoutGrid size={15} /></button>
          </div>
        </div>
        <ErrorBox error={error} />
        {loading ? <Loading state={loading} /> : (
          <>
            {view === 'cards' ? (
              <div className="member-grid" key={`g${page}${sort}${tier}`}>
                {data.items.map((c, i) => (
                  <MemberCard key={c._id} c={c} tiers={tenant.tiers} index={i} rank={ranked ? (data.page - 1) * 20 + i + 1 : null}
                    onOpen={() => navigate(`/app/customers/${c._id}`)} />
                ))}
              </div>
            ) : (
              <div className="member-list" key={`l${page}${sort}${tier}`}>
                <div className="ml-head">
                  <span>Member</span><span>Phone</span><span>Tier</span><span>Progress</span><span style={{ textAlign: 'right' }}>Points</span><span>Joined</span>
                </div>
                {data.items.map((c, i) => {
                  const prog = tierProgress(tenant.tiers, c.lifetimePoints);
                  const rank = ranked ? (data.page - 1) * 20 + i + 1 : null;
                  return (
                    <div key={c._id} className={`ml-row ${tierKind(tenant.tiers, c.tier)}`} style={{ animationDelay: `${i * 0.03}s` }}
                      role="button" tabIndex={0} onClick={() => navigate(`/app/customers/${c._id}`)}
                      onKeyDown={(e) => e.key === 'Enter' && navigate(`/app/customers/${c._id}`)}>
                      <div className="ml-member">
                        <RankMark rank={rank} />
                        <Avatar name={c.name} tier={c.tier} tiers={tenant.tiers} size={38} />
                        <div style={{ minWidth: 0 }}>
                          <div className="ml-name">{c.name}</div>
                          <div className="small faint ml-email">{c.email || 'No email'}</div>
                        </div>
                      </div>
                      <div className="num">
                        {displayPhone(c.phone)}
                        {!c.optIn && <span className="ml-nomsg" title="Opted out of messages"><MessageSquareOff size={13} /></span>}
                      </div>
                      <div><TierBadge tiers={tenant.tiers} name={c.tier} /></div>
                      <div className="ml-prog">
                        <div className="mc-progress"><div style={{ width: `${prog.pct}%` }} /></div>
                        <span className="small faint">{prog.label}</span>
                      </div>
                      <div className="ml-points num">{fmt(c.pointsBalance)}<small>{fmt(c.lifetimePoints)} lifetime</small></div>
                      <div className="muted small">{date(c.createdAt)}</div>
                    </div>
                  );
                })}
              </div>
            )}
            {!data.items.length && <div className="empty">No members found</div>}
            <div className="pager">
              <span className="muted small">Page {data.page} of {data.pages}</span>
              <div className="row">
                <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /> Previous</button>
                <button className="btn sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={15} /></button>
              </div>
            </div>
          </>
        )}
      </div>

      {adding && (
        <CustomerForm title="New member" submitLabel={`Add member (+${tenant.settings.welcomeBonus} pts)`}
          onClose={() => { setAdding(false); setParams({}); }} onSubmit={create} />
      )}
    </div>
  );
}
