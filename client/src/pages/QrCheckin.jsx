import { Printer, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { Loading, Logo, useLoader } from '../components/ui.jsx';
import { useConfirm } from '../components/Confirm.jsx';

export default function QrCheckin() {
  const { tenant, user, setTenant } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const origin = window.location.origin;
  const checkinUrl = `${origin}/c/${tenant.qrToken}`;
  const lookupUrl = `${origin}/p/${tenant.slug}`;

  const regenerate = async () => {
    if (!(await confirm({ title: 'Make a new QR code?', message: 'Any poster with the old code will stop working, so you will need to print the new one.', confirmLabel: 'Make new code', tone: 'danger' }))) return;
    try {
      const { qrToken } = await api('/settings/qr/regenerate', { method: 'POST' });
      setTenant({ ...tenant, qrToken });
      toast('New QR code ready. Print it again!');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const copy = (text) => {
    navigator.clipboard?.writeText(text).then(() => toast('Link copied'));
  };

  // the code is drawn in the browser, so nothing to wait for; the section still opens with its loader
  const loading = useLoader(false, { hold: true });
  if (loading) return <Loading state={loading} />;

  return (
    <div className="stack-lg">
      <style>{`@media print { .sidebar, .no-print, .topbar-mobile { display: none !important; } .main { padding: 0 !important; } body { background: #fff !important; } .print-card { background: #fff !important; color: #111 !important; border: 0 !important; box-shadow: none !important; } .print-card .muted { color: #444 !important; } }`}</style>
      <div className="page-head no-print">
        <div><h1>QR Check-in</h1><p className="muted">Customers scan this in store to join or earn check-in points, plus a Lucky Spin.</p></div>
        <div className="row">
          <button className="btn primary" onClick={() => window.print()}><Printer size={16} /> Print</button>
          {user.role === 'owner' && <button className="btn" onClick={regenerate}><RefreshCw size={16} /> New code</button>}
        </div>
      </div>

      <div className="grid g2">
        <div className="card print-card" style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><Logo branding={tenant.branding} size={56} /></div>
          <h1 style={{ fontSize: 28 }}>{tenant.name}</h1>
          <p className="muted" style={{ margin: '6px 0 22px' }}>Scan to collect your points</p>
          <div style={{ background: '#fff', padding: 18, borderRadius: 18, display: 'inline-block' }}>
            <QRCodeSVG value={checkinUrl} size={240} level="M" fgColor="#09090b" />
          </div>
          <p style={{ marginTop: 20, fontWeight: 700 }}>
            New? Get <span style={{ color: 'var(--gold)' }}>{tenant.settings.welcomeBonus} points</span> free.
            {' '}Back again? <span style={{ color: 'var(--gold)' }}>+{tenant.settings.checkinPoints}</span>
            {tenant.settings.luckySpin && <> and a Lucky Spin!</>}
          </p>
        </div>

        <div className="stack no-print">
          <div className="card stack">
            <h3>Check-in link (behind the QR code)</h3>
            <div className="row"><code className="kbd grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{checkinUrl}</code>
              <button className="btn sm" onClick={() => copy(checkinUrl)}>Copy</button>
              <a className="btn sm" href={checkinUrl} target="_blank" rel="noreferrer">Open</a></div>
          </div>
          <div className="card stack">
            <h3>Points lookup page</h3>
            <p className="small muted">Customers enter their phone number to see their card, rewards and points about to expire.</p>
            <div className="row"><code className="kbd grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{lookupUrl}</code>
              <button className="btn sm" onClick={() => copy(lookupUrl)}>Copy</button>
              <a className="btn sm" href={lookupUrl} target="_blank" rel="noreferrer">Open</a></div>
          </div>
          <div className="card stack small muted">
            <h3 style={{ color: 'var(--text)' }}>How it works</h3>
            <div>1. A new customer scans, enters their name and phone and gets the welcome bonus.</div>
            <div>2. A returning customer scans and gets {tenant.settings.checkinPoints} points, at most every {tenant.settings.checkinCooldownHours} hours.</div>
            <div>3. {tenant.settings.luckySpin ? 'Every check-in unlocks a Lucky Spin worth 5 to 100 points.' : 'Lucky Spin is off (turn it on in Settings).'}</div>
            <div>4. They receive a WhatsApp / SMS with their new balance.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
