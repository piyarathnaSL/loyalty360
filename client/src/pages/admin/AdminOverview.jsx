import { Building2, Star, Users, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../api.js';
import { ErrorBox, Loading, useLoader } from '../../components/ui.jsx';
import { dateTime, fmt, lkr, money } from '../../utils.js';

const PLAN_COLORS = { free: '#52525b', starter: '#a1a1aa', pro: '#fde68a', business: '#eab308' };
const tip = { contentStyle: { background: '#0c0c0e', border: '1px solid #27272a', borderRadius: 8 }, itemStyle: { color: '#fafafa' }, cursor: { fill: 'rgba(234,179,8,.06)' } };

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api('/admin/overview').then(setData).catch(setError); }, []);

  const loading = useLoader(!data);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;

  const cards = [
    { label: 'Total businesses', value: fmt(data.businesses), sub: `${data.activeBusinesses} active`, Icon: Building2 },
    { label: 'Revenue this month', value: money(data.monthlyRevenue), sub: 'Polar subscriptions', Icon: Wallet },
    { label: 'Total customers', value: fmt(data.customers), sub: 'across all businesses', Icon: Users },
    { label: 'Points in circulation', value: fmt(data.points), sub: 'unspent balance', Icon: Star },
  ];

  return (
    <div className="stack-lg">
      <div className="page-head"><div><h1>Platform overview</h1><p className="muted">Every business on Loyalty360.</p></div></div>
      <div className="grid g4">
        {cards.map((c) => (
          <div key={c.label} className="card stat">
            <div className="label"><span className="ico"><c.Icon size={15} /></span>{c.label}</div>
            <div className="value">{c.value}</div>
            <div className="small muted">{c.sub}</div>
          </div>
        ))}
      </div>
      <div className="grid g2">
        <div className="card">
          <div className="card-head"><h2>Businesses per plan</h2></div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.plans} margin={{ left: -20 }}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#a1a1aa', fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#71717a', fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip {...tip} />
                <Bar dataKey="count" name="Businesses" radius={[8, 8, 0, 0]}>
                  {data.plans.map((p) => <Cell key={p.plan} fill={PLAN_COLORS[p.plan]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Revenue by month</h2></div>
          <div style={{ height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={data.revenueByMonth.map((r) => ({ ...r, lkr: r.amount / 100 }))} margin={{ left: -10 }}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: '#a1a1aa', fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fill: '#71717a', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                <Tooltip {...tip} formatter={(v) => lkr(v)} />
                <Bar dataKey="lkr" name="Revenue (LKR)" fill="#eab308" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="card tight">
        <div className="card-head" style={{ padding: '16px 16px 0' }}><h2>Recent payments</h2></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Business</th><th>Plan</th><th>Amount</th><th>Source</th></tr></thead>
            <tbody>
              {data.recentPayments.map((p) => (
                <tr key={p._id}>
                  <td className="muted">{dateTime(p.createdAt)}</td>
                  <td style={{ fontWeight: 600 }}>{p.tenantId?.name || '—'}</td>
                  <td style={{ textTransform: 'capitalize' }}>{p.plan}</td>
                  <td className="num">{money(p.amount, p.currency)}</td>
                  <td><span className={`badge ${p.source === 'polar' ? 'violet' : 'gray'}`}>{p.source}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
