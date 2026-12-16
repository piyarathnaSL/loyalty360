import { ArrowLeft, ArrowRight, Gift, Hourglass, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import AddPointsModal from '../components/AddPointsModal.jsx';
import { useToast } from '../components/Toast.jsx';
import { CoinRain, ErrorBox, Field, IconBox, Loading, Modal, TierBadge, useLoader } from '../components/ui.jsx';
import { date, dateTime, displayPhone, fmt, lkr, tierColor, txLabel } from '../utils.js';
import { CustomerForm } from './Customers.jsx';
import { useConfirm } from '../components/Confirm.jsx';
import { finePointer, reducedMotion } from '../fx/env.js';

// Tilts the card towards the pointer, or with the phone's own tilt on touch screens, and moves
// the foil and glare with it (CSS vars --rx/--ry/--gx/--gy, fx.css). Off with reduced motion.
function useHoloTilt() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return undefined;
    let raf = 0;
    let at = { x: 0, y: 0 };
    const apply = () => {
      raf = 0;
      el.style.setProperty('--rx', `${(-at.y * 14).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${(at.x * 18).toFixed(2)}deg`);
      el.style.setProperty('--gx', `${(50 + at.x * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${(50 + at.y * 100).toFixed(1)}%`);
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      at = { x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 };
      el.classList.add('tilting');
      queue();
    };
    const onLeave = () => {
      at = { x: 0, y: 0 };
      el.classList.remove('tilting');
      queue();
    };
    const clamp = (v) => Math.max(-0.5, Math.min(0.5, v));
    // phone held at ~45° is level; Android sends this freely (iOS needs a permission we don't ask for)
    const onTilt = (e) => {
      if (e.beta == null) return;
      at = { x: clamp((e.gamma || 0) / 40), y: clamp((e.beta - 45) / 40) };
      queue();
    };
    const gyro = !finePointer() && 'DeviceOrientationEvent' in window;
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    if (gyro) window.addEventListener('deviceorientation', onTilt);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      if (gyro) window.removeEventListener('deviceorientation', onTilt);
    };
  }, []);
  return ref;
}

// circular progress towards the next reward, drawn in from empty
function PointsRing({ percent, label }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, percent));
  return (
    <div className="lc-ring" title={label}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle className="lc-ring-track" cx="28" cy="28" r={r} />
        <circle className="lc-ring-fill" cx="28" cy="28" r={r} strokeDasharray={c} style={{ '--c': c, '--off': c * (1 - p) }} />
      </svg>
      <b>{Math.round(p * 100)}%</b>
    </div>
  );
}

// The member's card: a holographic obsidian-and-gold VIP pass. `ring` ({ percent, label })
// adds the progress ring to the next reward (the customer's own pages).
export function LoyaltyCard({ name, tier, points, tenant, sub, ring }) {
  const color = tenant.branding?.color || '#ca8a04';
  const tilt = useHoloTilt();
  return (
    <div className="lc-stage">
      <div ref={tilt} className="loyalty-card holo" style={{ background: `radial-gradient(circle at 0% 0%, ${color}66, transparent 60%), linear-gradient(135deg, #1c1917, #0a0a0a 70%)` }}>
        <span className="lc-foil" aria-hidden="true" />
        <span className="lc-glare" aria-hidden="true" />
        <div className="row between chip">
          <div style={{ fontWeight: 800 }}>{tenant.name}</div>
          <span className="badge lc-tier" style={{ background: 'rgba(0,0,0,.35)', color: tierColor(tenant.tiers, tier), border: '1px solid currentColor' }}>
            {tier}
          </span>
        </div>
        <div className="row between chip" style={{ alignItems: 'flex-end' }}>
          <div>
            <div className="small" style={{ opacity: 0.8 }}>Points balance</div>
            <div className="pts">{fmt(points)}</div>
          </div>
          {ring && (
            <div className="lc-next">
              <PointsRing percent={ring.percent} label={ring.label} />
              <span>{ring.label}</span>
            </div>
          )}
        </div>
        <div className="row between chip small" style={{ opacity: 0.9 }}>
          <span style={{ fontWeight: 700 }}>{name}</span>
          <span>{sub}</span>
        </div>
      </div>
    </div>
  );
}

export default function CustomerDetail() {
  const { id } = useParams();
  const { tenant, user } = useAuth();
  const isOwner = user.role === 'owner';
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null);
  const [rain, setRain] = useState(false);

  const load = useCallback(() => api(`/customers/${id}`).then(setData).catch(setError), [id]);
  useEffect(() => { load(); }, [load]);

  const celebrate = () => {
    setRain(true);
    setTimeout(() => setRain(false), 3000);
  };

  const redeem = async (reward) => {
    const balance = data.customer.pointsBalance;
    const ok = await confirm({
      title: 'Redeem this reward?',
      icon: Gift,
      confirmLabel: 'Redeem',
      body: (
        <>
          <div className="cfm-item">
            <IconBox name={reward.icon} size={46} />
            <div className="grow"><b>{reward.name}</b><span>for {data.customer.name}</span></div>
            <span className="cfm-cost num">-{fmt(reward.pointsCost)}<small>pts</small></span>
          </div>
          <div className="cfm-balance">
            <span>Points balance</span>
            <b className="num">{fmt(balance)}</b>
            <ArrowRight size={14} />
            <b className="num text-gold">{fmt(balance - reward.pointsCost)}</b>
          </div>
        </>
      ),
    });
    if (!ok) return;
    try {
      await api(`/customers/${id}/redeem`, { method: 'POST', body: { rewardId: reward._id } });
      toast(`${reward.name} redeemed`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const cancelRedemption = async (r) => {
    if (!(await confirm({ title: 'Cancel this redemption?', message: `"${r.rewardName}" will be cancelled and ${fmt(r.pointsSpent)} points go back to the member.`, confirmLabel: 'Cancel redemption', cancelLabel: 'Keep it', tone: 'danger' }))) return;
    try {
      await api(`/customers/redemptions/${r._id}/cancel`, { method: 'POST' });
      toast('Redemption cancelled and points returned');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: `Delete ${data.customer.name}?`, message: 'All their points, visits and history will be removed. This cannot be undone.', confirmLabel: 'Delete member', tone: 'danger' }))) return;
    try {
      await api(`/customers/${id}`, { method: 'DELETE' });
      toast('Member deleted');
      navigate('/app/customers');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const loading = useLoader(!data);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;
  const { customer: c, progress, history, redemptions, rewards, expiring } = data;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <Link to="/app/customers" className="small row" style={{ gap: 4 }}><ArrowLeft size={14} /> Customers</Link>
          <h1 style={{ marginTop: 6 }}>{c.name}</h1>
          <p className="muted">{displayPhone(c.phone)}{c.email ? ` · ${c.email}` : ''} · member since {date(c.createdAt)}</p>
        </div>
        <div className="row wrap">
          <button className="btn primary" onClick={() => setModal('purchase')}><Plus size={16} /> Add purchase</button>
          {isOwner && <button className="btn" onClick={() => setModal('adjust')}>Adjust points</button>}
          {isOwner && <button className="btn" onClick={() => setModal('edit')}>Edit</button>}
          {isOwner && <button className="btn danger" onClick={remove}>Delete</button>}
        </div>
      </div>

      <div className="grid g3">
        <div className="stack">
          <LoyaltyCard name={c.name} tier={c.tier} points={c.pointsBalance} tenant={tenant} sub={`${fmt(c.lifetimePoints)} lifetime`} />
          <div className="card stack">
            <div className="row between">
              <h3>Tier progress</h3>
              <TierBadge tiers={tenant.tiers} name={c.tier} />
            </div>
            <div className="progress"><div style={{ width: `${progress.percent}%` }} /></div>
            <div className="small muted">
              {progress.next
                ? <>{fmt(progress.needed)} more lifetime points to reach <b style={{ color: tierColor(tenant.tiers, progress.next.name) }}>{progress.next.name}</b> ({progress.next.multiplier}× points)</>
                : <>Top tier reached. Earning {progress.current.multiplier}× points</>}
            </div>
          </div>
          {expiring.points > 0 && (
            <div className="card" style={{ borderColor: 'rgba(251,146,60,.4)' }}>
              <div className="row" style={{ fontWeight: 700, color: 'var(--orange)', gap: 6 }}><Hourglass size={16} /> {fmt(expiring.points)} points expiring soon</div>
              <div className="small muted">First batch expires on {date(expiring.date)}</div>
            </div>
          )}
          <div className="card small stack" style={{ gap: 6 }}>
            <div className="row between"><span className="muted">Birthday</span><span>{c.birthday?.month ? new Date(2000, c.birthday.month - 1, c.birthday.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '—'}</span></div>
            <div className="row between"><span className="muted">Messages</span><span>{c.optIn ? `On (${tenant.settings.channel === 'sms' ? 'SMS' : 'WhatsApp'})` : 'Opted out'}</span></div>
            <div className="row between"><span className="muted">Last check-in</span><span>{c.lastCheckinAt ? dateTime(c.lastCheckinAt) : '—'}</span></div>
          </div>
        </div>

        <div className="card span2">
          <div className="card-head"><h2>Redeem a reward</h2><span className="muted small">{fmt(c.pointsBalance)} points available</span></div>
          <div className="grid g2">
            {rewards.map((r) => (
              <div key={r._id} className={`reward-tile ${r.canRedeem ? '' : 'locked'}`}>
                <IconBox name={r.icon} />
                <div className="grow">
                  <div style={{ fontWeight: 700 }}>{r.name}</div>
                  <div className="small muted">
                    {fmt(r.pointsCost)} pts
                    {r.minTier && <> · {r.minTier}+</>}
                    {r.stock != null && <> · {r.stock} left</>}
                  </div>
                  {!r.tierOk && <div className="small" style={{ color: 'var(--orange)' }}>Needs {r.minTier}</div>}
                  {r.tierOk && !r.inStock && <div className="small neg">Out of stock</div>}
                  {r.tierOk && r.inStock && !r.canRedeem && <div className="small faint">Needs {fmt(r.pointsCost - c.pointsBalance)} more</div>}
                </div>
                <button className="btn sm primary" disabled={!r.canRedeem} onClick={() => redeem(r)}>Redeem</button>
              </div>
            ))}
            {!rewards.length && <div className="empty">No active rewards. <Link to="/app/rewards">Create one</Link></div>}
          </div>
        </div>
      </div>

      <div className="grid g3">
        <div className="card tight span2">
          <div className="card-head" style={{ padding: '16px 16px 0' }}><h2>Points history</h2></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Activity</th><th>Details</th><th style={{ textAlign: 'right' }}>Points</th></tr></thead>
              <tbody>
                {history.map((t) => (
                  <tr key={t._id}>
                    <td className="muted">{dateTime(t.createdAt)}</td>
                    <td>{txLabel(t)}</td>
                    <td className="small muted">
                      {t.amountLkr ? lkr(t.amountLkr) : ''}
                      {t.multiplier && t.multiplier !== 1 ? ` · ${t.multiplier}×` : ''}
                      {t.note && t.type !== 'redeem' && t.type !== 'adjust' ? ` · ${t.note}` : ''}
                    </td>
                    <td className={`num ${t.points > 0 ? 'pos' : 'neg'}`} style={{ textAlign: 'right', fontWeight: 700 }}>
                      {t.points > 0 ? '+' : ''}{fmt(t.points)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Redemptions</h2></div>
          <div className="list">
            {redemptions.map((r) => (
              <div key={r._id} className="list-row">
                <div className="grow">
                  <div style={{ fontWeight: 600, textDecoration: r.status === 'cancelled' ? 'line-through' : 'none' }}>{r.rewardName}</div>
                  <div className="small faint">{dateTime(r.createdAt)} · {fmt(r.pointsSpent)} pts</div>
                </div>
                {r.status === 'cancelled'
                  ? <span className="badge gray">Cancelled</span>
                  : isOwner && <button className="btn sm ghost" onClick={() => cancelRedemption(r)}>Undo</button>}
              </div>
            ))}
            {!redemptions.length && <div className="empty">No redemptions yet</div>}
          </div>
        </div>
      </div>

      {modal === 'purchase' && (
        <AddPointsModal customer={c} onClose={() => setModal(null)} onDone={(r) => {
          setModal(null);
          toast(`+${fmt(r.points)} points${r.campaign ? ` (${r.campaign.name})` : ''}`);
          if (r.upgradedTo) toast(`Upgraded to ${r.upgradedTo.name}!`);
          celebrate();
          load();
        }} />
      )}
      {modal === 'edit' && (
        <CustomerForm title="Edit member" submitLabel="Save" initial={c} onClose={() => setModal(null)}
          onSubmit={async (form) => {
            await api(`/customers/${id}`, { method: 'PATCH', body: form });
            toast('Member updated');
            setModal(null);
            load();
          }} />
      )}
      {modal === 'adjust' && <AdjustModal id={id} onClose={() => setModal(null)} onDone={() => { setModal(null); toast('Points adjusted'); load(); }} />}
      {rain && <CoinRain />}
    </div>
  );
}

function AdjustModal({ id, onClose, onDone }) {
  const [points, setPoints] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api(`/customers/${id}/adjust`, { method: 'POST', body: { points: Number(points), note } });
      onDone();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <Modal title="Adjust points" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label="Points" hint="Use a minus sign to remove points, e.g. -50">
          <input className="input" type="number" step="1" required autoFocus value={points} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setPoints(e.target.value)} />
        </Field>
        <Field label="Reason">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Compensation for late order" />
        </Field>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
