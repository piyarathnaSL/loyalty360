import { MessageCircle, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { ErrorBox, Loading } from '../components/ui.jsx';
import { dateTime, displayPhone, fmt, formatPhoneInput } from '../utils.js';

const STATUS = { sent: 'green', demo: 'cyan', failed: 'red', skipped: 'amber' };
const TEMPLATE = {
  welcome: 'Welcome', earned: 'Points earned', redeemed: 'Redeemed', upgrade: 'Tier upgrade',
  birthday: 'Birthday', expiry: 'Expiry warning', campaign: 'Campaign', test: 'Test',
};

export default function Messages() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [phone, setPhone] = useState('');

  const load = () => api('/messages').then(setData).catch(setError);
  useEffect(() => { load(); }, []);

  const sendTest = async (e) => {
    e.preventDefault();
    try {
      const m = await api('/messages/test', { method: 'POST', body: { phone } });
      toast(m.status === 'failed' ? `Failed: ${m.error}` : `Test message ${m.status}`, m.status === 'failed' ? 'error' : 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const { usage } = data;
  const pct = usage.limit ? Math.min(100, Math.round((usage.sent / usage.limit) * 100)) : 0;

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div><h1>Messages</h1><p className="muted">Automatic WhatsApp / SMS updates sent to your members.</p></div>
      </div>

      <div className="grid g3">
        <div className="card stack">
          <div className="muted small" style={{ fontWeight: 600 }}>Mode</div>
          <div className="row">
            <span className={`badge ${data.mode === 'live' && data.twilioConfigured ? 'green' : 'cyan'}`} style={{ fontSize: 14, padding: '4px 12px' }}>
              {data.mode === 'live' && data.twilioConfigured ? 'Live' : 'Demo'}
            </span>
            <span className="row" style={{ fontWeight: 700, gap: 6 }}>{data.channel === 'sms' ? <><Smartphone size={16} /> SMS</> : <><MessageCircle size={16} /> WhatsApp</>}</span>
          </div>
          <div className="small muted">
            {data.mode === 'live' && !data.twilioConfigured && 'Live mode is on, but Twilio keys are missing on the server, so messages are logged only. '}
            {data.mode === 'demo' && 'Messages are logged here but not sent. '}
            {user.role === 'owner' && <Link to="/app/settings">Change in Settings</Link>}
          </div>
        </div>
        <div className="card stack">
          <div className="muted small" style={{ fontWeight: 600 }}>This month ({usage.month})</div>
          <div style={{ fontSize: 26, fontWeight: 800 }} className="num">
            {fmt(usage.sent)} <span className="muted" style={{ fontSize: 15 }}>/ {usage.limit == null ? '∞' : fmt(usage.limit)}</span>
          </div>
          {usage.limit != null && <div className={`progress ${pct > 85 ? 'warn' : ''}`}><div style={{ width: `${pct}%` }} /></div>}
          <div className="small muted">{usage.limit == null ? 'Unlimited on your plan' : `${fmt(Math.max(0, usage.limit - usage.sent))} left on your plan`}</div>
        </div>
        <form className="card stack" onSubmit={sendTest}>
          <div className="muted small" style={{ fontWeight: 600 }}>Send a test message</div>
          <input className="input" required inputMode="tel" placeholder="077 123 4567" value={phone} onChange={(e) => setPhone(formatPhoneInput(e.target.value))} />
          <button className="btn">Send test</button>
          <div className="small faint">For WhatsApp, the phone must first join your Twilio sandbox.</div>
        </form>
      </div>

      <div className="card tight">
        <div className="card-head" style={{ padding: '16px 16px 0' }}>
          <h2>Last 60 messages</h2>
          <div className="row small muted">
            {Object.entries(data.last30Days).map(([s, n]) => <span key={s} className={`badge ${STATUS[s]}`}>{s}: {n}</span>)}
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>To</th><th>Type</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>
              {data.items.map((m) => (
                <tr key={m._id}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{dateTime(m.createdAt)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 600 }}>{m.customerId?.name || '—'}</div>
                    <div className="small faint">{m.channel === 'sms' ? 'SMS' : 'WhatsApp'} · {displayPhone(m.to)}</div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{TEMPLATE[m.template] || m.template}</td>
                  <td className="small" style={{ maxWidth: 420 }}>{m.body}{m.error && <div className="neg">{m.error}</div>}</td>
                  <td><span className={`badge ${STATUS[m.status]}`}>{m.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.items.length && <div className="empty">No messages yet</div>}
        </div>
      </div>
    </div>
  );
}
