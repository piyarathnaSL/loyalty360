import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { CoinRain, ErrorBox, Field, Loading, Modal, useLoader } from '../components/ui.jsx';
import { date, dateTime, fmt, lkr, money } from '../utils.js';
import { useConfirm } from '../components/Confirm.jsx';

const FEATURES = {
  free: ['Up to 20 customers', '50 messages / month', '1 staff login', 'QR check-in & Lucky Spin'],
  starter: ['Up to 50 customers', '200 messages / month', '2 staff logins', 'Campaigns & rewards'],
  pro: ['Up to 1,000 customers', '2,000 messages / month', '5 staff logins', 'Tier editor & analytics'],
  business: ['Unlimited customers', 'Unlimited messages', 'Unlimited staff', 'Priority support'],
};
const ORDER = ['free', 'starter', 'pro', 'business'];

// Shown only when Polar keys are not set: simulates the sandbox checkout.
function DemoCheckout({ plan, onClose, onPaid }) {
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const pay = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      onPaid(await api('/billing/demo-pay', { method: 'POST', body: { plan: plan.key, card } }));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <Modal title={`Polar checkout · ${plan.name}`} onClose={onClose}>
      <form className="stack" onSubmit={pay}>
        <div className="info-box small">
          Demo checkout: Polar keys are not set on the server. Add <span className="kbd">POLAR_ACCESS_TOKEN</span> to use the real Polar sandbox.
        </div>
        <ErrorBox error={error} />
        <div className="row between card" style={{ padding: 14 }}>
          <div><b>Loyalty360 {plan.name}</b><div className="small muted">Monthly subscription</div></div>
          <b style={{ fontSize: 20 }}>{lkr(plan.price)}</b>
        </div>
        <Field label="Card number" hint="Test card: 4242 4242 4242 4242, any future date, any CVC">
          <input className="input" value={card} onChange={(e) => setCard(e.target.value)} inputMode="numeric" />
        </Field>
        <div className="grid g2">
          <Field label="Expiry"><input className="input" defaultValue="12 / 30" /></Field>
          <Field label="CVC"><input className="input" defaultValue="123" /></Field>
        </div>
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Processing…' : `Pay ${lkr(plan.price)}`}</button>
      </form>
    </Modal>
  );
}

export default function Subscription() {
  const { setTenant } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [demoPlan, setDemoPlan] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [rain, setRain] = useState(false);
  const checkedRef = useRef(false);

  const load = useCallback(() => api('/billing').then((d) => {
    setData(d);
    setTenant(d.tenant);
  }).catch(setError), [setTenant]);

  useEffect(() => { load(); }, [load]);

  const celebrate = (tenant) => {
    toast(`You're now on ${tenant.limits.name}!`);
    setRain(true);
    setTimeout(() => setRain(false), 3000);
    load();
  };

  // Back from Polar: confirm the checkout (works even when webhooks can't reach localhost)
  useEffect(() => {
    const id = params.get('checkout_id');
    if (!id || checkedRef.current) return;
    checkedRef.current = true;
    setConfirming(true);
    let tries = 0;
    const check = async () => {
      try {
        const r = await api('/billing/confirm', { query: { checkout_id: id } });
        if (r.status === 'succeeded') {
          setConfirming(false);
          setParams({});
          celebrate(r.tenant);
        } else if (++tries < 10) setTimeout(check, 2000);
        else {
          setConfirming(false);
          toast(`Payment status: ${r.status}`, 'error');
        }
      } catch (err) {
        setConfirming(false);
        toast(err.message, 'error');
      }
    };
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const choose = async (plan) => {
    const current = data.tenant.plan;
    const isDowngrade = ORDER.indexOf(plan.key) < ORDER.indexOf(current);
    if (isDowngrade && !(await confirm({ title: `Downgrade to ${plan.name}?`, message: 'Your limits will drop right away.', confirmLabel: 'Downgrade', tone: 'danger' }))) return;
    setBusy(plan.key);
    try {
      const useChange = plan.key === 'free' || isDowngrade || data.hasSubscription;
      const r = useChange
        ? await api('/billing/change', { method: 'POST', body: { plan: plan.key } })
        : await api('/billing/checkout', { method: 'POST', body: { plan: plan.key } });
      if (r.demo) setDemoPlan(plan);
      else if (r.url) window.location.href = r.url;
      else if (r.tenant) {
        toast(`Plan changed to ${plan.name}`);
        load();
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const loading = useLoader(!data);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;
  const { tenant, usage, limits, payments } = data;

  const meter = (label, used, limit) => {
    const pct = limit == null ? 0 : Math.min(100, Math.round((used / limit) * 100));
    return (
      <div className="stack" style={{ gap: 6 }}>
        <div className="row between small"><span className="muted">{label}</span><b className="num">{fmt(used)} / {limit == null ? '∞' : fmt(limit)}</b></div>
        <div className={`progress ${pct > 85 ? 'warn' : ''}`}><div style={{ width: `${limit == null ? 3 : pct}%` }} /></div>
      </div>
    );
  };

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div><h1>Subscription</h1><p className="muted">Payments by Polar ({data.polarMode === 'sandbox' ? 'sandbox' : 'demo checkout'}).</p></div>
      </div>
      {confirming && <div className="info-box">Confirming your payment with Polar…</div>}

      <div className="grid g3">
        <div className="card stack">
          <div className="muted small" style={{ fontWeight: 600 }}>Current plan</div>
          <div style={{ fontSize: 30, fontWeight: 800 }}>{limits.name}</div>
          <div className="small muted">
            {tenant.plan === 'free' ? 'Free forever' : <>{lkr(limits.price)}/month · {tenant.cancelAtPeriodEnd ? 'ends' : 'renews'} {date(tenant.renewsAt)}</>}
          </div>
        </div>
        <div className="card stack span2">
          <div className="muted small" style={{ fontWeight: 600 }}>Usage</div>
          <div className="grid g3">
            {meter('Customers', usage.customers, limits.customers)}
            {meter('Messages this month', usage.messages, limits.messages)}
            {meter('Staff logins', usage.staff, limits.staff)}
          </div>
        </div>
      </div>

      <div className="grid g4">
        {data.plans.map((p) => {
          const current = p.key === tenant.plan;
          const up = ORDER.indexOf(p.key) > ORDER.indexOf(tenant.plan);
          return (
            <div key={p.key} className="card stack" style={current ? { borderColor: 'var(--primary)', boxShadow: '0 0 0 1px var(--primary), 0 10px 40px rgba(234,179,8,.18)' } : {}}>
              <div className="row between"><h2>{p.name}</h2>{current && <span className="badge violet">Current</span>}{p.key === 'pro' && !current && <span className="badge amber">Popular</span>}</div>
              <div><span style={{ fontSize: 32, fontWeight: 800 }}>{p.price ? lkr(p.price) : 'Free'}</span>{p.price > 0 && <span className="muted">/month</span>}</div>
              <div className="stack small" style={{ gap: 6, flex: 1 }}>
                {FEATURES[p.key].map((f) => <div key={f} className="row" style={{ gap: 8 }}><Check size={15} color="var(--green)" /> {f}</div>)}
              </div>
              <button className={`btn block ${up ? 'primary' : ''}`} disabled={current || busy} onClick={() => choose(p)}>
                {busy === p.key ? 'Please wait…' : current ? 'Your plan' : up ? `Upgrade to ${p.name}` : `Downgrade`}
              </button>
            </div>
          );
        })}
      </div>

      <div className="card tight">
        <div className="card-head" style={{ padding: '16px 16px 0' }}><h2>Payment history</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Reference</th><th>Status</th></tr></thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p._id}>
                  <td>{dateTime(p.createdAt)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{p.plan}</td>
                  <td className="num">{money(p.amount, p.currency)}</td>
                  <td className="small faint">{p.reference.slice(0, 22)}{p.source === 'demo' ? ' (demo)' : ''}</td>
                  <td><span className="badge green">{p.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!payments.length && <div className="empty">No payments yet</div>}
        </div>
      </div>

      {demoPlan && (
        <DemoCheckout plan={demoPlan} onClose={() => setDemoPlan(null)} onPaid={(r) => { setDemoPlan(null); celebrate(r.tenant); }} />
      )}
      {rain && <CoinRain />}
    </div>
  );
}
