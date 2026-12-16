import { ArrowRight, Check, Clock, Coins, Gift, Receipt, Search, Sparkles, UserPlus, Users, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useConfirm } from '../components/Confirm.jsx';
import { useToast } from '../components/Toast.jsx';
import { Avatar, CoinRain, ErrorBox, IconBox, Loading, TierBadge, useLoader } from '../components/ui.jsx';
import { posBurst } from '../fx/spatial.js';
import { useRealtime } from '../realtime.js';
import { displayPhone, fmt, lkr, tierColor, timeAgo, txLabel } from '../utils.js';
import { LoyaltyCard } from './CustomerDetail.jsx';
import { CustomerForm } from './Customers.jsx';

const QUICK_AMOUNTS = [500, 1000, 2500, 5000];

// The cashier's counter: find (or add) a member, record the bill, or redeem a reward.
// Points are always calculated on the server; the estimate here is only a preview.
export default function Pos() {
  const { tenant, user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const searchRef = useRef(null);

  const [today, setToday] = useState(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [member, setMember] = useState(null); // { customer, progress, rewards, expiring }
  const [mode, setMode] = useState('purchase');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null); // last success, shown as a receipt
  const [rain, setRain] = useState(false);
  const [adding, setAdding] = useState(false);

  const loadToday = useCallback(() => api('/pos/today').then(setToday).catch(() => {}), []);
  useEffect(() => { loadToday(); }, [loadToday]);
  // Other tills and QR check-ins also update the shift panel live (Change Stream -> SSE)
  const live = useRealtime(() => loadToday());

  // Member search as you type
  useEffect(() => {
    if (member || q.trim().length < 2) return setResults(null);
    const t = setTimeout(() => {
      api('/customers', { query: { q, limit: 6 } }).then((r) => setResults(r.items)).catch(() => setResults([]));
    }, 220);
    return () => clearTimeout(t);
  }, [q, member]);

  const openMember = async (id) => {
    setError(null);
    try {
      const d = await api(`/customers/${id}`);
      setMember(d);
      setResults(null);
    } catch (err) {
      setError(err);
    }
  };

  const reset = () => {
    setMember(null);
    setQ('');
    setAmount('');
    setMode('purchase');
    setError(null);
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  const celebrate = () => {
    setRain(true);
    setTimeout(() => setRain(false), 2600);
  };

  // ---- purchase ----
  const c = member?.customer;
  const rate = tenant?.settings?.lkrPerPoint || 100;
  const tier = tenant?.tiers?.find((t) => t.name === c?.tier);
  const tierMult = tier?.multiplier || 1;
  const campaign = (today?.campaigns || []).find((k) => !k.targetTier || k.targetTier === c?.tier);
  const campMult = campaign?.multiplier || 1;
  const mult = Math.round(tierMult * campMult * 100) / 100;
  const base = Math.floor((Number(amount) || 0) / rate);
  const estimate = Math.floor(base * mult);

  const givePoints = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api(`/customers/${c._id}/purchase`, { method: 'POST', body: { amountLkr: Number(amount) } });
      setDone({ at: Date.now(), kind: 'purchase', name: c.name, points: r.points, amount: Number(amount), balance: r.customer.pointsBalance, upgradedTo: r.upgradedTo, campaign: r.campaign });
      posBurst();
      celebrate();
      reset();
      loadToday();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  // ---- redeem ----
  const redeem = async (reward) => {
    const ok = await confirm({
      title: 'Redeem this reward?',
      icon: Gift,
      confirmLabel: 'Redeem',
      body: (
        <>
          <div className="cfm-item">
            <IconBox name={reward.icon} size={46} />
            <div className="grow"><b>{reward.name}</b><span>for {c.name}</span></div>
            <span className="cfm-cost num">-{fmt(reward.pointsCost)}<small>pts</small></span>
          </div>
          <div className="cfm-balance">
            <span>Points balance</span>
            <b className="num">{fmt(c.pointsBalance)}</b>
            <ArrowRight size={14} />
            <b className="num text-gold">{fmt(c.pointsBalance - reward.pointsCost)}</b>
          </div>
        </>
      ),
    });
    if (!ok) return;
    try {
      const r = await api(`/customers/${c._id}/redeem`, { method: 'POST', body: { rewardId: reward._id } });
      setDone({ at: Date.now(), kind: 'redeem', name: c.name, reward: reward.name, points: reward.pointsCost, balance: r.customer.pointsBalance });
      posBurst();
      celebrate();
      reset();
      loadToday();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const addMember = async (form) => {
    const created = await api('/customers', { method: 'POST', body: form });
    setAdding(false);
    toast(`${created.name} joined with ${fmt(created.pointsBalance)} welcome points`);
    await openMember(created._id);
    loadToday();
  };

  // the till opens at once, but still shows its own loader on arrival (its lists load meanwhile)
  const loading = useLoader(!tenant, { hold: true });
  if (loading) return <Loading state={loading} />;
  const shift = today?.shift;

  return (
    <div className="pos-page">
      {rain && <CoinRain />}

      <div className="page-head">
        <div>
          <div className="eyebrow">Cashier counter</div>
          <h1>Point of sale</h1>
          <p className="muted">{tenant.name} · {user.name}</p>
        </div>
        <div className="row wrap">
          {(today?.campaigns || []).map((k) => (
            <span key={k._id} className="pos-offer" title={k.targetTier ? `${k.targetTier} members only` : 'All members'}>
              <Zap size={14} /> {k.multiplier}× {k.name}{k.targetTier ? ` · ${k.targetTier}` : ''}
            </span>
          ))}
          <button className="btn" onClick={() => setAdding(true)}><UserPlus size={16} /> New member</button>
        </div>
      </div>

      <div className="pos-grid">
        <section className="stack">
          {done && (
            // keyed per transaction, so the coin burst (and tier-up pulse) replays for every sale
            <div key={done.at} className={`pos-receipt ${done.kind} ${done.upgradedTo ? 'tier-up' : ''}`}>
              <div className="pos-receipt-ico">
                <Check size={22} strokeWidth={2.6} />
                <span className="pos-burst" aria-hidden="true">
                  <span className="pos-burst-ring" />
                  {Array.from({ length: 10 }, (_, i) => <i key={i} style={{ '--a': `${i * 36}deg`, '--d': `${(i % 3) * 40}ms` }} />)}
                </span>
              </div>
              <div className="grow">
                {done.kind === 'purchase' ? (
                  <>
                    <div className="pos-receipt-title"><span className="num">+{fmt(done.points)}</span> points for {done.name}</div>
                    <div className="small muted">
                      Bill {lkr(done.amount)}{done.campaign ? ` · ${done.campaign.name} ${done.campaign.multiplier}×` : ''} · new balance <b className="text-gold num">{fmt(done.balance)}</b>
                    </div>
                    {done.upgradedTo && <div className="pos-upgrade"><Sparkles size={14} /> Upgraded to {done.upgradedTo.name}. Tell them!</div>}
                  </>
                ) : (
                  <>
                    <div className="pos-receipt-title">{done.reward} redeemed for {done.name}</div>
                    <div className="small muted"><span className="num">-{fmt(done.points)}</span> points · balance left <b className="text-gold num">{fmt(done.balance)}</b></div>
                  </>
                )}
              </div>
              <button className="btn ghost sm" onClick={() => setDone(null)} aria-label="Close"><X size={16} /></button>
            </div>
          )}

          {!member ? (
            <div className="card pos-search">
              <div className="pos-step">1 · Find the member</div>
              <div className="pos-search-box">
                <Search size={20} />
                <input ref={searchRef} autoFocus value={q} onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && results?.length === 1) openMember(results[0]._id); }}
                  placeholder="Phone number or name" inputMode="search" aria-label="Find member" />
                {q && <button className="btn ghost sm" onClick={() => setQ('')} aria-label="Clear"><X size={15} /></button>}
              </div>
              <ErrorBox error={error} />
              {results && (
                <div className="pos-results">
                  {results.map((m) => (
                    <button key={m._id} className="pos-result" onClick={() => openMember(m._id)}>
                      <Avatar name={m.name} tier={m.tier} tiers={tenant.tiers} />
                      <div className="grow">
                        <div className="pos-result-name">{m.name}</div>
                        <div className="small faint">{displayPhone(m.phone)}</div>
                      </div>
                      <TierBadge tiers={tenant.tiers} name={m.tier} />
                      <span className="pos-result-pts num">{fmt(m.pointsBalance)}<small>pts</small></span>
                    </button>
                  ))}
                  {!results.length && (
                    <div className="empty">
                      No member found.{' '}
                      <button className="btn sm primary" onClick={() => setAdding(true)}><UserPlus size={14} /> Add them now</button>
                    </div>
                  )}
                </div>
              )}
              {!results && (
                <div className="pos-hint small faint">
                  Type at least 2 characters. Press <span className="kbd">Enter</span> when there is one match.
                </div>
              )}
            </div>
          ) : (
            <div className="card pos-member">
              <div className="row between">
                <div className="pos-step">2 · {c.name.split(' ')[0]} is at the counter</div>
                <button className="btn ghost sm" onClick={reset}><X size={15} /> Next customer</button>
              </div>

              <div className="pos-member-top">
                <LoyaltyCard name={c.name} tier={c.tier} points={c.pointsBalance} tenant={tenant} sub={displayPhone(c.phone)} />
                <div className="stack pos-member-facts">
                  <div>
                    <div className="row between small"><span className="muted">Tier progress</span><TierBadge tiers={tenant.tiers} name={c.tier} /></div>
                    <div className="progress" style={{ marginTop: 8 }}><div style={{ width: `${member.progress.percent}%` }} /></div>
                    <div className="small muted" style={{ marginTop: 6 }}>
                      {member.progress.next
                        ? <>{fmt(member.progress.needed)} to <b style={{ color: tierColor(tenant.tiers, member.progress.next.name) }}>{member.progress.next.name}</b></>
                        : <>Top tier · earns {member.progress.current.multiplier}×</>}
                    </div>
                  </div>
                  <div className="pos-fact"><span>Earning rate</span><b className="num">{mult}×</b></div>
                  <div className="pos-fact"><span>Lifetime</span><b className="num">{fmt(c.lifetimePoints)}</b></div>
                  {member.expiring.points > 0 && (
                    <div className="pos-fact warn"><span><Clock size={13} /> Expiring soon</span><b className="num">{fmt(member.expiring.points)}</b></div>
                  )}
                </div>
              </div>

              <div className="pos-tabs" role="tablist">
                <button role="tab" className={mode === 'purchase' ? 'on' : ''} onClick={() => setMode('purchase')}><Receipt size={16} /> Add purchase</button>
                <button role="tab" className={mode === 'redeem' ? 'on' : ''} onClick={() => setMode('redeem')}>
                  <Gift size={16} /> Redeem reward
                  <span className="pos-tab-n">{member.rewards.filter((r) => r.canRedeem).length}</span>
                </button>
              </div>

              <ErrorBox error={error} />

              {mode === 'purchase' ? (
                <form className="stack" onSubmit={givePoints}>
                  <label className="pos-amount">
                    <span className="pos-amount-cur">LKR</span>
                    <input type="number" min="1" step="any" autoFocus required value={amount} placeholder="0" onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => setAmount(e.target.value)} aria-label="Bill amount in LKR" />
                  </label>
                  <div className="pos-chips">
                    {QUICK_AMOUNTS.map((a) => (
                      <button type="button" key={a} className={Number(amount) === a ? 'on' : ''} onClick={() => setAmount(String(a))}>{fmt(a)}</button>
                    ))}
                  </div>
                  <div className="pos-calc">
                    <div><span>Base</span><b className="num">{fmt(base)}</b><small>1 pt / LKR {rate}</small></div>
                    <div><span>{c.tier}</span><b className="num">{tierMult}×</b><small>tier</small></div>
                    <div className={campaign ? 'hot' : ''}><span>Campaign</span><b className="num">{campMult}×</b><small>{campaign ? campaign.name : 'none today'}</small></div>
                    <div className="total"><span>Points</span><b className="num">{fmt(estimate)}</b><small>to give</small></div>
                  </div>
                  <button className="btn primary pos-go" disabled={busy || !(Number(amount) > 0) || estimate <= 0}>
                    <Coins size={18} /> {busy ? 'Saving…' : estimate > 0 ? `Give ${fmt(estimate)} points for LKR ${fmt(Number(amount))}` : `Bills under LKR ${rate} earn no points`}
                  </button>
                </form>
              ) : (
                <div className="pos-rewards">
                  {member.rewards.map((r) => (
                    <button key={r._id} className={`pos-reward ${r.canRedeem ? '' : 'locked'}`} disabled={!r.canRedeem} onClick={() => redeem(r)}>
                      <IconBox name={r.icon} size={44} />
                      <div className="grow">
                        <div className="pos-reward-name">{r.name}</div>
                        <div className="small muted">
                          {!r.tierOk ? `Needs ${r.minTier}` : !r.inStock ? 'Out of stock' : r.canRedeem ? (r.stock != null ? `${r.stock} left` : 'Ready') : `${fmt(r.pointsCost - c.pointsBalance)} more needed`}
                        </div>
                      </div>
                      <span className="pos-reward-cost num">{fmt(r.pointsCost)}<small>pts</small></span>
                    </button>
                  ))}
                  {!member.rewards.length && <div className="empty">No active rewards yet. Ask the owner to add some.</div>}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="stack">
          <div className="card pos-shift">
            <div className="row between">
              <h2>Your shift today</h2>
              <span className={`live-pill ${live ? '' : 'off'}`}><span className="dot-live" /> {live ? 'Live' : 'Offline'}</span>
            </div>
            <div className="pos-shift-grid">
              <div><span>Sales</span><b className="num">{lkr(shift?.sales)}</b></div>
              <div><span>Points given</span><b className="num">{fmt(shift?.pointsGiven)}</b></div>
              <div><span>Purchases</span><b className="num">{fmt(shift?.purchases)}</b></div>
              <div><span>Rewards</span><b className="num">{fmt(shift?.redemptions)}</b></div>
            </div>
            <div className="small faint row" style={{ gap: 6 }}><Users size={13} /> {fmt(shift?.members)} members served</div>
          </div>

          <div className="card">
            <h2 style={{ marginBottom: 10 }}>At this till</h2>
            <div className="pos-recent">
              {(today?.recent || []).map((t) => (
                <div key={t._id} className="pos-recent-row">
                  <Avatar name={t.customer?.name || '?'} tier={t.customer?.tier} tiers={tenant.tiers} size={28} />
                  <div className="grow">
                    <div className="pos-recent-name">{t.customer?.name || 'Member'}</div>
                    <div className="small faint">{txLabel(t)}{t.amountLkr ? ` · ${lkr(t.amountLkr)}` : ''} · {timeAgo(t.createdAt)}</div>
                  </div>
                  <b className={`num ${t.points > 0 ? 'pos-plus' : 'pos-minus'}`}>{t.points > 0 ? '+' : ''}{fmt(t.points)}</b>
                </div>
              ))}
              {today && !today.recent.length && <div className="empty small">Nothing yet today. Your first sale shows here.</div>}
            </div>
          </div>
        </aside>
      </div>

      {adding && (
        <CustomerForm title="New member" submitLabel={`Add member (+${tenant.settings.welcomeBonus} pts)`}
          initial={/^[\d\s+]+$/.test(q) ? { phone: q } : { name: q }} onSubmit={addMember} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}
