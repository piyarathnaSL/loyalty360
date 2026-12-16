import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.jsx';
import { ErrorBox, Loading, Logo, useLoader } from '../../components/ui.jsx';
import { date, fmt, money } from '../../utils.js';
import { useConfirm } from '../../components/Confirm.jsx';

export default function AdminTenants() {
  const toast = useToast();
  const confirm = useConfirm();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [jobs, setJobs] = useState(false);

  const load = () => api('/admin/tenants').then(setList).catch(setError);
  useEffect(() => { load(); }, []);

  const update = async (t, body, msg) => {
    try {
      await api(`/admin/tenants/${t._id}`, { method: 'PATCH', body });
      toast(msg);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const runJobs = async () => {
    setJobs(true);
    try {
      const r = await api('/admin/run-jobs', { method: 'POST' });
      toast(`Jobs done: ${r.expired.points} pts expired, ${r.birthdays.customers} birthdays, ${r.warned.customers} warnings`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setJobs(false);
    }
  };

  const loading = useLoader(!list);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;
  const shown = list.filter((t) => `${t.name} ${t.ownerEmail} ${t.slug}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div><h1>Businesses</h1><p className="muted">{list.length} businesses on the platform.</p></div>
        <button className="btn" onClick={runJobs} disabled={jobs}>{jobs ? 'Running…' : <><Play size={15} /> Run daily jobs for everyone</>}</button>
      </div>
      <div className="card tight">
        <div style={{ padding: 14, borderBottom: '1px solid var(--border)' }}>
          <input className="input" style={{ maxWidth: 340 }} placeholder="Search businesses…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Business</th><th>Owner</th><th>Plan</th><th style={{ textAlign: 'right' }}>Customers</th><th style={{ textAlign: 'right' }}>Revenue</th><th>Joined</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t._id}>
                  <td>
                    <div className="row">
                      <Logo branding={t.branding} size={32} />
                      <div><div style={{ fontWeight: 600 }}>{t.name}</div><a className="small" href={`/p/${t.slug}`} target="_blank" rel="noreferrer">/p/{t.slug}</a></div>
                    </div>
                  </td>
                  <td className="small muted">{t.ownerEmail}</td>
                  <td>
                    <select className="input" style={{ width: 120, padding: '6px 8px' }} value={t.plan}
                      onChange={(e) => update(t, { plan: e.target.value }, `${t.name} moved to ${e.target.value}`)}>
                      <option value="free">Free</option><option value="starter">Starter</option><option value="pro">Pro</option><option value="business">Business</option>
                    </select>
                  </td>
                  <td className="num" style={{ textAlign: 'right' }}>{fmt(t.customers)}</td>
                  <td className="num" style={{ textAlign: 'right' }}>{money(t.revenue)}</td>
                  <td className="muted">{date(t.createdAt)}</td>
                  <td><span className={`badge ${t.planStatus === 'active' ? 'green' : 'red'}`}>{t.planStatus}</span></td>
                  <td>
                    {t.planStatus === 'active'
                      ? <button className="btn sm danger" onClick={async () => (await confirm({ title: `Suspend ${t.name}?`, message: "Their staff can't log in and their public pages stop working until you reactivate them.", confirmLabel: 'Suspend', tone: 'danger' })) && update(t, { planStatus: 'suspended' }, `${t.name} suspended`)}>Suspend</button>
                      : <button className="btn sm" onClick={() => update(t, { planStatus: 'active' }, `${t.name} reactivated`)}>Reactivate</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
