import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { displayPhone, fmt } from '../utils.js';
import { Avatar, ErrorBox, Field, Modal, TierBadge } from './ui.jsx';

// Record a purchase: find the member, enter the bill amount, points are calculated on the server.
export default function AddPointsModal({ onClose, onDone, customer: preset = null }) {
  const { tenant } = useAuth();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [customer, setCustomer] = useState(preset);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (customer || q.trim().length < 2) return setResults([]);
    const t = setTimeout(() => {
      api('/customers', { query: { q, limit: 6 } }).then((r) => setResults(r.items)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [q, customer]);

  const rate = tenant?.settings?.lkrPerPoint || 100;
  const tier = tenant?.tiers?.find((t) => t.name === customer?.tier);
  const estimate = Math.floor(Math.floor((Number(amount) || 0) / rate) * (tier?.multiplier || 1));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api(`/customers/${customer._id}/purchase`, { method: 'POST', body: { amountLkr: Number(amount) } });
      onDone(r);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title="Add points" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <ErrorBox error={error} />
        {!customer ? (
          <>
            <Field label="Find member" hint="Search by name or phone number">
              <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="077 123 4567 or Kasun" />
            </Field>
            <div className="list">
              {results.map((c) => (
                <button type="button" key={c._id} className="list-row btn ghost" style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                  onClick={() => setCustomer(c)}>
                  <Avatar name={c.name} />
                  <div className="grow">
                    <div style={{ color: 'var(--text)' }}>{c.name}</div>
                    <div className="small faint">{displayPhone(c.phone)}</div>
                  </div>
                  <span className="num">{fmt(c.pointsBalance)} pts</span>
                </button>
              ))}
              {q.trim().length >= 2 && !results.length && <div className="empty">No members found</div>}
            </div>
          </>
        ) : (
          <>
            <div className="row card" style={{ padding: 12 }}>
              <Avatar name={customer.name} />
              <div className="grow">
                <div style={{ fontWeight: 700 }}>{customer.name}</div>
                <div className="small muted">{displayPhone(customer.phone)} · {fmt(customer.pointsBalance)} pts</div>
              </div>
              <TierBadge tiers={tenant?.tiers} name={customer.tier} />
              {!preset && <button type="button" className="btn ghost sm" onClick={() => setCustomer(null)}>Change</button>}
            </div>
            <Field label="Bill amount (LKR)" hint={`1 point per LKR ${rate}${tier?.multiplier > 1 ? ` · ${tier.name} earns ${tier.multiplier}×` : ''}. Active campaigns are added automatically.`}>
              <input className="input" type="number" min="1" step="any" autoFocus required value={amount} onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 2500" />
            </Field>
            {estimate > 0 && <div className="info-box">About <b>{fmt(estimate)}</b> points (before campaign bonus)</div>}
          </>
        )}
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!customer || !amount || busy}>{busy ? 'Adding…' : 'Add points'}</button>
        </div>
      </form>
    </Modal>
  );
}
