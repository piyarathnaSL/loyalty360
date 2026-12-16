import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { ErrorBox, IconBox, Loading, Logo } from '../../components/ui.jsx';
import { date, fmt, formatPhoneInput, timeAgo, txLabel } from '../../utils.js';
import { LoyaltyCard } from '../CustomerDetail.jsx';

// the ring on the card: progress to the cheapest reward still out of reach
function nextRewardRing(member) {
  const next = member.rewards.filter((r) => r.pointsCost > member.points).sort((a, b) => a.pointsCost - b.pointsCost)[0];
  if (next) return { percent: member.points / next.pointsCost, label: `${fmt(next.pointsCost - member.points)} pts to ${next.name}` };
  return member.rewards.length ? { percent: 1, label: 'A reward is ready to claim' } : null;
}

export function MemberView({ business, member }) {
  const p = member.progress;
  return (
    <div className="stack">
      <LoyaltyCard name={member.name} tier={member.tier} points={member.points} tenant={business} ring={nextRewardRing(member)}
        sub={`since ${new Date(member.memberSince).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`} />
      <div className="card stack">
        <div className="row between"><b>Tier progress</b><span className="small muted">{fmt(member.lifetimePoints)} lifetime pts</span></div>
        <div className="progress"><div style={{ width: `${p.percent}%` }} /></div>
        <div className="small muted">
          {p.next ? <>{fmt(p.needed)} more points to <b>{p.next.name}</b> and {p.next.multiplier}× points</> : <>You're at the top tier</>}
        </div>
      </div>
      {member.expiring.points > 0 && (
        <div className="card" style={{ borderColor: 'rgba(251,146,60,.45)' }}>
          <b style={{ color: 'var(--orange)' }}>{fmt(member.expiring.points)} points expire soon</b>
          <div className="small muted">Use them before {date(member.expiring.date)}</div>
        </div>
      )}
      <div className="card stack">
        <b>Rewards</b>
        {member.rewards.map((r) => (
          <div key={r._id} className={`reward-tile ${r.canClaim ? '' : 'locked'}`}>
            <IconBox name={r.icon} />
            <div className="grow">
              <div style={{ fontWeight: 700 }}>{r.name}</div>
              <div className="small muted">{fmt(r.pointsCost)} pts{r.minTier ? ` · ${r.minTier}+` : ''}{!r.inStock ? ' · out of stock' : ''}</div>
            </div>
            {r.canClaim ? <span className="badge green">Ready</span> : <span className="small faint">{member.points < r.pointsCost ? `${fmt(r.pointsCost - member.points)} to go` : 'Locked'}</span>}
          </div>
        ))}
        {!member.rewards.length && <div className="empty">No rewards yet</div>}
        <div className="small faint">Show this screen at the counter to claim a reward.</div>
      </div>
      <div className="card stack">
        <b>Recent activity</b>
        <div className="list">
          {member.recent.map((t) => (
            <div key={t._id} className="list-row">
              <div className="grow"><div>{txLabel(t)}</div><div className="small faint">{timeAgo(t.createdAt)}</div></div>
              <b className={t.points > 0 ? 'pos' : 'neg'}>{t.points > 0 ? '+' : ''}{fmt(t.points)}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BusinessHeader({ business, subtitle }) {
  return (
    <div className="public-head">
      <Logo branding={business.branding} size={64} />
      <h1>{business.name}</h1>
      <p className="muted" style={{ marginTop: 4 }}>{subtitle || business.branding?.tagline}</p>
    </div>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function PublicLookup() {
  const { slug } = useParams();
  const [business, setBusiness] = useState(null);
  const [phone, setPhone] = useState('');
  const [bday, setBday] = useState({ day: '', month: '' });
  const [member, setMember] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api(`/public/business/${slug}`).then(setBusiness).catch(setError); }, [slug]);

  const lookup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api(`/public/business/${slug}/lookup`, { method: 'POST', body: { phone, birthday: { day: Number(bday.day), month: Number(bday.month) } } });
      setMember(r.member);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!business) return <div className="center-screen">{error ? <ErrorBox error={error} /> : <Loading />}</div>;

  return (
    <div className="public-wrap">
      <div className="public">
        <BusinessHeader business={business} subtitle={member ? `Hi ${member.name}!` : 'Check your points'} />
        {!member ? (
          <form className="card stack" onSubmit={lookup}>
            <b>Enter your phone number</b>
            <input className="input" style={{ fontSize: 18, padding: 14 }} inputMode="tel" required autoFocus placeholder="077 123 4567"
              value={phone} onChange={(e) => setPhone(formatPhoneInput(e.target.value))} />
            <b style={{ marginTop: 6 }}>Your birthday</b>
            <div className="row" style={{ gap: 10 }}>
              <select className="input" aria-label="Birthday day" required value={bday.day} onChange={(e) => setBday({ ...bday, day: e.target.value })} style={{ flex: 1, fontSize: 16 }}>
                <option value="">Day</option>
                {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
              </select>
              <select className="input" aria-label="Birthday month" required value={bday.month} onChange={(e) => setBday({ ...bday, month: e.target.value })} style={{ flex: 2, fontSize: 16 }}>
                <option value="">Month</option>
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </div>
            <div className="small faint">We ask for your birthday so only you can see your points.</div>
            <ErrorBox error={error} />
            <button className="btn primary lg block" disabled={busy}>{busy ? 'Looking up…' : 'See my points'}</button>
          </form>
        ) : (
          <>
            <MemberView business={business} member={member} />
            <button className="btn ghost" onClick={() => { setMember(null); setPhone(''); setBday({ day: '', month: '' }); }}>Not you? Look up another number</button>
          </>
        )}
        <p className="small faint" style={{ textAlign: 'center' }}>Powered by Loyalty360</p>
      </div>
    </div>
  );
}
