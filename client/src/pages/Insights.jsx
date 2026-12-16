import { ArrowRight, Clock, Database, Megaphone, Repeat, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { PipelinePanel } from '../components/PipelineView.jsx';
import { Avatar, CountUp, ErrorBox, Loading, Seg, TierBadge, useLoader } from '../components/ui.jsx';
import { fmt, lkr } from '../utils.js';

// What each RFM segment means and what to do about it
const SEGMENTS = {
  Champions: { color: '#facc15', text: 'Bought recently and often. Reward them and ask for reviews.', action: 'Send a thank-you bonus' },
  Loyal: { color: '#eab308', text: 'Come back often. Offer an upgrade or a bundle.', action: 'Offer double points' },
  Promising: { color: '#fde68a', text: 'Visited recently, but not often yet. Nudge the next visit.', action: 'Send a second-visit offer' },
  New: { color: '#e4e4e7', text: 'Joined in the last 45 days with one purchase or none.', action: 'Send a welcome offer' },
  'Needs attention': { color: '#a1a1aa', text: 'Middle of the road. A small push keeps them warm.', action: 'Send a reminder' },
  'At risk': { color: '#f87171', text: 'Used to come often, but not lately. Win them back.', action: 'Start a win-back campaign' },
  Hibernating: { color: '#71717a', text: 'Few visits, long ago. A low-cost reactivation offer.', action: 'Send a comeback offer' },
};
const ORDER = ['Champions', 'Loyal', 'Promising', 'New', 'Needs attention', 'At risk', 'Hibernating'];
const DAYS = [[2, 'Mon'], [3, 'Tue'], [4, 'Wed'], [5, 'Thu'], [6, 'Fri'], [7, 'Sat'], [1, 'Sun']]; // $dayOfWeek: 1 = Sunday

const shortDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' });
const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

/* ---------------- RFM segments ---------------- */
function Segments({ rfm, tiers }) {
  const navigate = useNavigate();
  const total = rfm.totals[0]?.members || 1;
  const segs = ORDER.map((name) => rfm.segments.find((s) => s._id === name)).filter(Boolean);
  const [pick, setPick] = useState(segs[0]?._id);
  const cur = segs.find((s) => s._id === pick) || segs[0];
  if (!cur) return <div className="empty">No members yet</div>;
  const meta = SEGMENTS[cur._id];

  return (
    <div className="seg-wrap">
      <div className="seg-bar">
        {segs.map((s) => (
          <button
            key={s._id}
            type="button"
            className={`seg-bar-part ${s._id === cur._id ? 'on' : ''}`}
            style={{ flexGrow: s.members, '--c': SEGMENTS[s._id].color }}
            onClick={() => setPick(s._id)}
            title={`${s._id}: ${s.members} members`}
          />
        ))}
      </div>
      <div className="seg-cards">
        {segs.map((s, i) => (
          <button
            key={s._id}
            type="button"
            className={`seg-card ${s._id === cur._id ? 'on' : ''}`}
            style={{ '--c': SEGMENTS[s._id].color, animationDelay: `${i * 0.05}s` }}
            onClick={() => setPick(s._id)}
          >
            <span className="seg-dot" />
            <span className="seg-name">{s._id}</span>
            <span className="seg-count num">{s.members}</span>
            <span className="seg-pct num">{Math.round((s.members / total) * 100)}%</span>
          </button>
        ))}
      </div>

      <div className="seg-detail" key={cur._id} style={{ '--c': meta.color }}>
        <div className="seg-detail-head">
          <div>
            <h3>{cur._id}</h3>
            <p className="muted">{meta.text}</p>
          </div>
          <Link to="/app/campaigns" className="btn sm"><Megaphone size={14} /> {meta.action}</Link>
        </div>
        <div className="seg-metrics">
          <div><Clock size={14} /><span>Last purchase</span><b className="num">{cur.avgRecency == null ? 'never' : `${Math.round(cur.avgRecency)} days ago`}</b></div>
          <div><Repeat size={14} /><span>Purchases / year</span><b className="num">{cur.avgOrders.toFixed(1)}</b></div>
          <div><Wallet size={14} /><span>Spend / year</span><b className="num">{lkr(Math.round(cur.avgSpend))}</b></div>
          <div><Database size={14} /><span>Points held</span><b className="num">{fmt(cur.points)}</b></div>
        </div>
        <div className="seg-people">
          {cur.top.map((m, i) => (
            <button key={m._id} type="button" className="seg-person" style={{ animationDelay: `${i * 0.04}s` }} onClick={() => navigate(`/app/customers/${m._id}`)}>
              <Avatar name={m.name} tier={m.tier} tiers={tiers} size={34} />
              <div className="grow">
                <div className="seg-person-name">{m.name}</div>
                <div className="small faint">{m.orders} purchases · {m.recencyDays >= 999 ? 'no purchase yet' : m.recencyDays === 0 ? 'today' : `${m.recencyDays}d ago`}</div>
              </div>
              <div className="rfm-score" title="Recency, Frequency, Monetary (1-5)">
                <span>R{m.r}</span><span>F{m.f}</span><span>M{m.m}</span>
              </div>
              <TierBadge tiers={tiers} name={m.tier} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------- RFM grid (recency x frequency) ---------------- */
function RfmGrid({ grid }) {
  const cell = (r, f) => grid.find((g) => g._id.r === r && g._id.f === f)?.members || 0;
  const max = Math.max(1, ...grid.map((g) => g.members));
  return (
    <div className="rfm-grid-wrap">
      <div className="rfm-y">Recency</div>
      <div className="rfm-grid">
        {[5, 4, 3, 2, 1].map((r) => (
          <div key={r} className="rfm-row">
            <span className="rfm-axis num">{r}</span>
            {[1, 2, 3, 4, 5].map((f) => {
              const n = cell(r, f);
              return (
                <div
                  key={f}
                  className={`rfm-cell ${n ? '' : 'zero'}`}
                  style={{ '--a': n ? 0.12 + 0.88 * (n / max) : 0, animationDelay: `${(5 - r + f) * 0.04}s` }}
                  title={`Recency ${r}, frequency ${f}: ${n} members`}
                >
                  {n || ''}
                </div>
              );
            })}
          </div>
        ))}
        <div className="rfm-row">
          <span className="rfm-axis" />
          {[1, 2, 3, 4, 5].map((f) => <span key={f} className="rfm-axis num">{f}</span>)}
        </div>
        <div className="rfm-x">Frequency</div>
      </div>
    </div>
  );
}

/* ---------------- Daily trend ($densify + window functions) ---------------- */
function Trend({ daily }) {
  const [metric, setMetric] = useState('visits');
  const [hover, setHover] = useState(null);
  const W = 900;
  const H = 230;
  const NET_H = 70;
  const pad = { l: 8, r: 8, t: 14 };
  const n = daily.length;
  const key = metric === 'visits' ? 'visits' : 'earned';
  const avgKey = metric === 'visits' ? 'visitsAvg7' : 'earnedAvg7';
  const max = Math.max(1, ...daily.map((d) => d[key]));
  const bw = (W - pad.l - pad.r) / n;
  const x = (i) => pad.l + bw * i + bw / 2;
  const y = (v) => pad.t + (H - pad.t - 6) * (1 - v / max);
  const avgPath = daily.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[avgKey]).toFixed(1)}`).join(' ');

  const nets = daily.map((d) => d.runningNet);
  const nMin = Math.min(0, ...nets);
  const nMax = Math.max(1, ...nets);
  const ny = (v) => 6 + (NET_H - 12) * (1 - (v - nMin) / (nMax - nMin || 1));
  const netLine = daily.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${ny(d.runningNet).toFixed(1)}`).join(' ');
  const netArea = `${netLine} L${x(n - 1)},${NET_H} L${x(0)},${NET_H} Z`;
  const empty = daily.filter((d) => d.visits === 0 && d.earned === 0).length;
  const h = hover != null ? daily[hover] : null;

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - r.left) / r.width) * W / bw - pad.l / bw);
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <>
      <div className="trend-top">
        <Seg value={metric} onChange={setMetric} options={[{ value: 'visits', label: 'Visits' }, { value: 'earned', label: 'Points earned' }]} />
        <div className="trend-legend small">
          <span><i className="lg-bar" /> per day</span>
          <span><i className="lg-line" /> 7-day average</span>
          <span><i className="lg-gap" /> no activity (added by $densify)</span>
        </div>
      </div>
      <div className="trend" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="trend-svg">
          <defs>
            <linearGradient id="trendBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#facc15" stopOpacity="0.9" />
              <stop offset="1" stopColor="#a16207" stopOpacity="0.35" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={W} y1={y(max * g)} y2={y(max * g)} className="trend-grid" />)}
          {daily.map((d, i) => (d[key] > 0 ? (
            <rect
              key={i}
              x={x(i) - bw * 0.34}
              width={bw * 0.68}
              y={y(d[key])}
              height={H - 6 - y(d[key])}
              rx={Math.min(3, bw * 0.2)}
              fill="url(#trendBar)"
              className={`trend-bar ${hover === i ? 'hot' : ''}`}
              style={{ animationDelay: `${i * (0.6 / n)}s` }}
            />
          ) : (
            <circle key={i} cx={x(i)} cy={H - 8} r={Math.min(2.4, bw * 0.3)} className="trend-gap" />
          )))}
          <path d={avgPath} className="trend-avg" />
          {h && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="trend-beam" />}
        </svg>
        <svg viewBox={`0 0 ${W} ${NET_H}`} preserveAspectRatio="none" className="trend-net">
          <defs>
            <linearGradient id="netArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#eab308" stopOpacity="0.28" />
              <stop offset="1" stopColor="#eab308" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={netArea} fill="url(#netArea)" />
          <path d={netLine} className="trend-net-line" />
          {h && <circle cx={x(hover)} cy={ny(h.runningNet)} r="4" className="trend-net-dot" />}
        </svg>
        <div className="trend-net-label small faint">Running net points (earned minus spent and expired), a $sum window over every day so far</div>
        {h && (
          <div className="trend-tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
            <b>{shortDate(h.day)}</b>
            <div><span>Visits</span><b className="num">{h.visits}</b></div>
            <div><span>Earned</span><b className="num">{fmt(h.earned)}</b></div>
            <div><span>Spent</span><b className="num">{fmt(h.spent)}</b></div>
            <div><span>7-day avg</span><b className="num">{h[avgKey]}</b></div>
            <div><span>Running net</span><b className="num">{fmt(h.runningNet)}</b></div>
            {h.visits === 0 && h.earned === 0 && <div className="faint">Filled in by $densify</div>}
          </div>
        )}
      </div>
      <div className="trend-axis small faint">
        <span>{shortDate(daily[0].day)}</span>
        <span>{empty} quiet day{empty === 1 ? '' : 's'} filled with zeros</span>
        <span>{shortDate(daily[n - 1].day)}</span>
      </div>
    </>
  );
}

/* ---------------- Weekday x hour heatmap ---------------- */
function Heatmap({ cells }) {
  const [hover, setHover] = useState(null);
  const hours = cells.map((c) => c.hour);
  const from = hours.length ? Math.min(...hours) : 8;
  const to = hours.length ? Math.max(...hours) : 20;
  const cols = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const get = (dow, h) => cells.find((c) => c.dow === dow && c.hour === h);
  const max = Math.max(1, ...cells.map((c) => c.visits));
  const peak = cells.reduce((a, b) => (b.visits > (a?.visits || 0) ? b : a), null);
  const dayName = (dow) => DAYS.find((d) => d[0] === dow)?.[1];

  return (
    <div className="heat">
      <div className="heat-grid" style={{ gridTemplateColumns: `34px repeat(${cols.length}, 1fr)` }}>
        {DAYS.map(([dow, name], r) => (
          <div key={dow} className="heat-row" style={{ display: 'contents' }}>
            <span className="heat-day">{name}</span>
            {cols.map((h, c) => {
              const v = get(dow, h);
              return (
                <div
                  key={h}
                  className={`heat-cell ${v ? '' : 'zero'} ${peak && v === peak ? 'peak' : ''}`}
                  style={{ '--a': v ? 0.1 + 0.9 * (v.visits / max) : 0, animationDelay: `${(r + c) * 0.015}s` }}
                  onMouseEnter={() => setHover({ dow, h, v })}
                  onMouseLeave={() => setHover(null)}
                />
              );
            })}
          </div>
        ))}
        <span />
        {cols.map((h) => <span key={h} className="heat-hour">{h % 3 === 0 ? hourLabel(h) : ''}</span>)}
      </div>
      <div className="heat-foot small">
        {hover ? (
          <span><b>{dayName(hover.dow)} {hourLabel(hover.h)}</b>: {hover.v ? `${hover.v.visits} visits, ${fmt(hover.v.points)} points` : 'no visits'}</span>
        ) : peak ? (
          <span>Busiest: <b className="text-gold">{dayName(peak.dow)} around {hourLabel(peak.hour)}</b> ({peak.visits} visits). Sri Lanka time, using $dayOfWeek and $hour with a timezone.</span>
        ) : <span className="faint">No visits in this period</span>}
      </div>
    </div>
  );
}

/* ---------------- Balance buckets ---------------- */
function Buckets({ buckets }) {
  const bounds = [0, 100, 250, 500, 1000, 2500, 5000];
  const label = (id) => {
    if (id === 'over') return '5,000+';
    const i = bounds.indexOf(id);
    return `${fmt(id)} - ${fmt(bounds[i + 1] - 1)}`;
  };
  const max = Math.max(1, ...buckets.map((b) => b.members));
  const total = buckets.reduce((s, b) => s + b.members, 0) || 1;
  return (
    <div className="buckets">
      {buckets.map((b, i) => (
        <div key={String(b._id)} className="bucket" style={{ animationDelay: `${i * 0.06}s` }}>
          <span className="bucket-label num">{label(b._id)}</span>
          <div className="bucket-track">
            <div className="bucket-fill" style={{ width: `${(b.members / max) * 100}%`, animationDelay: `${0.2 + i * 0.06}s` }} />
          </div>
          <span className="bucket-n num"><b>{b.members}</b> <span className="faint">{Math.round((b.members / total) * 100)}%</span></span>
          <div className="bucket-more small faint">holding {fmt(b.points)} points · lifetime avg {fmt(Math.round(b.avgLifetime))}</div>
        </div>
      ))}
    </div>
  );
}

export default function Insights() {
  const { tenant } = useAuth();
  const [range, setRange] = useState(90);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(true);
    api('/insights', { query: { range } })
      .then(setData)
      .catch(setError)
      .finally(() => setBusy(false));
  }, [range]);

  const summary = useMemo(() => {
    if (!data) return null;
    const visits = data.daily.reduce((s, d) => s + d.visits, 0);
    const earned = data.daily.reduce((s, d) => s + d.earned, 0);
    const champs = data.rfm.segments.find((s) => s._id === 'Champions')?.members || 0;
    const risk = data.rfm.segments.find((s) => s._id === 'At risk')?.members || 0;
    return { visits, earned, champs, risk };
  }, [data]);

  const loading = useLoader(!data);
  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;

  return (
    <div className={`stack-lg insights ${busy ? 'busy' : ''}`}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Insights</div>
          <h1>Know your members</h1>
          <p className="muted">Four aggregation pipelines run live on MongoDB in <b className="text-gold num">{data.ms} ms</b>. Open any panel's pipeline to see exactly what ran.</p>
        </div>
        <Seg value={range} onChange={setRange} options={[{ value: 30, label: '30 days' }, { value: 90, label: '90 days' }, { value: 180, label: '180 days' }]} />
      </div>

      <div className="ins-kpis">
        <div className="ins-kpi"><span>Visits</span><b className="num"><CountUp value={summary.visits} /></b><small>in {range} days</small></div>
        <div className="ins-kpi"><span>Points earned</span><b className="num"><CountUp value={summary.earned} /></b><small>in {range} days</small></div>
        <div className="ins-kpi"><span>Champions</span><b className="num"><CountUp value={summary.champs} /></b><small>your best members</small></div>
        <div className="ins-kpi warn"><span>At risk</span><b className="num"><CountUp value={summary.risk} /></b><small>worth winning back</small></div>
      </div>

      <PipelinePanel
        title="Member segments (RFM)"
        sub={`Every member scored 1-5 on Recency, Frequency and Monetary value from a year of purchases. ${fmt(data.rfm.totals[0]?.members || 0)} members, ${lkr(data.rfm.totals[0]?.spend || 0)} spent.`}
        code={data.pipelines.rfm}
      >
        <div className="rfm-layout">
          <Segments rfm={data.rfm} tiers={tenant.tiers} />
          <div className="rfm-side">
            <div className="small muted rfm-side-title">How members spread by recency and frequency</div>
            <RfmGrid grid={data.rfm.grid} />
            <div className="small faint">Scores come from $setWindowFields with $documentNumber: each member is ranked, then the rank is turned into a 1-5 score.</div>
          </div>
        </div>
      </PipelinePanel>

      <PipelinePanel
        title="Daily activity"
        sub="Days with no activity are added by $densify and set to zero by $fill. The 7-day average and running total are window functions."
        code={data.pipelines.daily}
      >
        <Trend daily={data.daily} key={range} />
      </PipelinePanel>

      <div className="grid-2 ins-pair">
        <PipelinePanel title="When members visit" sub="Weekday by hour" code={data.pipelines.heatmap}>
          <Heatmap cells={data.heatmap} key={range} />
        </PipelinePanel>
        <PipelinePanel title="Points balances" sub="Members grouped with $bucket" code={data.pipelines.buckets}>
          <Buckets buckets={data.buckets} />
          <Link to="/app/customers" className="small ins-link">See all members <ArrowRight size={13} /></Link>
        </PipelinePanel>
      </div>
    </div>
  );
}
