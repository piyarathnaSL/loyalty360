import { ArrowDownRight, ArrowUpRight, ChevronDown, Crown, MessageSquareHeart, X, Gift, Megaphone, Plus, QrCode, Receipt, ScanLine, Star, UserPlus, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import AddPointsModal from '../components/AddPointsModal.jsx';
import MemberTree from '../components/MemberTree.jsx';
import PointsFlow, { FlowGauge } from '../components/PointsFlow.jsx';
import { useToast } from '../components/Toast.jsx';
import { useRealtime } from '../realtime.js';
import { Avatar, Change, CountUp, ErrorBox, IconBox, Loading, Seg, TierBadge, useLoader } from '../components/ui.jsx';
import { date, fmt, tierColor, timeAgo, txLabel } from '../utils.js';

const STATS = [
  { key: 'pointsIssued', series: 'issued', label: 'Points issued', Icon: Star },
  { key: 'pointsRedeemed', series: 'redeemed', label: 'Points redeemed', Icon: Gift },
  { key: 'newMembers', series: 'joins', label: 'New members', Icon: Users },
  { key: 'redemptions', series: 'redemptions', label: 'Redemptions', Icon: Receipt },
];

const dayLabel = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Small area sparkline in plain SVG
function Spark({ values, id }) {
  const max = Math.max(1, ...values);
  const n = Math.max(1, values.length - 1);
  const pts = values.map((v, i) => [(i / n) * 100, 34 - (v / max) * 30]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eab308" stopOpacity="0.45" />
          <stop offset="1" stopColor="#eab308" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100,36 L0,36 Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="#facc15" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Podium({ members, tiers }) {
  const top = members.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  const place = [2, 1, 3];
  return (
    <div className="podium">
      {order.map((c, i) => c ? (
        <Link key={c._id} to={`/app/customers/${c._id}`} className={`podium-col p${place[i]}`}>
          {place[i] === 1 && <Crown className="podium-crown" size={22} />}
          <div className="podium-avatar" style={{ '--ring': tierColor(tiers, c.tier) }}><Avatar name={c.name} /></div>
          <div className="podium-name">{c.name.split(' ')[0]}</div>
          <div className="podium-pts num">{fmt(c.pointsBalance)}</div>
          <div className="podium-block"><span>{place[i]}</span></div>
          <div className="podium-card">
            <div className="podium-card-name">{c.name}</div>
            <TierBadge tiers={tiers} name={c.tier} />
            <div className="podium-card-row"><span>Balance</span><b>{fmt(c.pointsBalance)}</b></div>
            <div className="podium-card-row"><span>Lifetime</span><b>{fmt(c.lifetimePoints || c.pointsBalance)}</b></div>
            {c.createdAt && <div className="podium-card-row"><span>Joined</span><b>{date(c.createdAt)}</b></div>}
          </div>
        </Link>
      ) : <div key={i} className={`podium-col p${place[i]} empty-col`} />)}
    </div>
  );
}

/* ---------- Reward race: lanes with the reward riding at the front of its bar ---------- */
function RewardRace({ rewards }) {
  if (!rewards.length) return <div className="empty">No redemptions in this period</div>;
  const max = Math.max(1, ...rewards.map((r) => r.count));
  const total = rewards.reduce((sum, r) => sum + r.count, 0) || 1;
  return (
    <div className="race">
      {rewards.map((r, i) => (
        <div key={r._id} className={`race-lane ${i === 0 ? 'lead' : ''}`} style={{ '--d': `${i * 0.12}s`, '--w': `${Math.max(8, (r.count / max) * 100)}%` }}>
          <span className={`race-pos p${i + 1}`}>{i + 1}</span>
          <div className="grow">
            <div className="race-top">
              <b className="race-name">{r.name}</b>
              {i === 0 && <span className="race-lead" title="Most claimed"><Crown size={11} /></span>}
              <span className="race-count num"><CountUp value={r.count} duration={1200} /><small>claimed</small></span>
            </div>
            <div className="race-track2">
              <div className="race-fill">
                <span className="race-token"><IconBox name={r.icon} size={32} /></span>
              </div>
              <span className="race-finish" />
            </div>
            <div className="race-meta">
              <span>{Math.round((r.count / total) * 100)}% of claims</span>
              <span>{fmt(r.points)} pts spent</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Live feed: who just earned or spent, pushed by the change stream ---------- */
const FEED_KINDS = {
  in: { label: 'Earned', Icon: Plus },
  out: { label: 'Redeemed', Icon: Gift },
  scan: { label: 'Check-ins', Icon: ScanLine },
};
const feedKind = (t) => (t.points < 0 ? 'out' : t.source === 'checkin' || t.source === 'spin' ? 'scan' : 'in');

function LiveFeed({ items, fresh, tiers, connected }) {
  const [filter, setFilter] = useState('all');
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000); // keep "x min ago" current
    return () => clearInterval(t);
  }, []);

  const counts = { all: items.length, in: 0, out: 0, scan: 0 };
  items.forEach((t) => { counts[feedKind(t)] += 1; });
  const earned = items.filter((t) => t.points > 0).reduce((sum, t) => sum + t.points, 0);
  const spent = items.filter((t) => t.points < 0).reduce((sum, t) => sum - t.points, 0);
  const inPct = earned + spent ? (earned / (earned + spent)) * 100 : 50;
  const shown = items.filter((t) => filter === 'all' || feedKind(t) === filter);

  return (
    <div className="card span2 live-card">
      <div className="card-head">
        <div className="row" style={{ gap: 12 }}>
          <h2>Live feed</h2>
          <span className={`live-pill ${connected ? '' : 'off'}`} title={connected ? 'Pushed by a MongoDB change stream on the transactions collection' : 'Reconnecting...'}>
            <span className="dot-live" /> {connected ? 'Live via Change Streams' : 'Reconnecting'}
          </span>
        </div>
        <div className="feed-filters">
          {['all', 'in', 'out', 'scan'].map((k) => (
            <button key={k} type="button" className={`${filter === k ? 'on' : ''} ${k}`} onClick={() => setFilter(k)}>
              {k === 'all' ? 'All' : FEED_KINDS[k].label} <b className="num">{counts[k]}</b>
            </button>
          ))}
        </div>
      </div>

      <div className="feed-flow">
        <span className="ff-in num">+{fmt(earned)} <small>earned</small></span>
        <div className="ff-bar"><div className="ff-in-bar" style={{ width: `${inPct}%` }} /><div className="ff-out-bar" /></div>
        <span className="ff-out num">-{fmt(spent)} <small>spent</small></span>
      </div>

      <div className="fx-list">
        {shown.map((t, i) => {
          const kind = feedKind(t);
          const K = FEED_KINDS[kind];
          const isNew = fresh.has(t._id);
          const body = (
            <>
              <div className="fx-av">
                <Avatar name={t.customer?.name || '?'} tier={t.customer?.tier} tiers={tiers} size={40} />
                <span className="fx-badge"><K.Icon size={11} strokeWidth={2.6} /></span>
              </div>
              <div className="grow fx-mid">
                <div className="fx-name">
                  {t.customer?.name || 'Deleted member'}
                  {isNew && <span className="fx-new">NEW</span>}
                </div>
                <div className="fx-what">
                  <span className="fx-chip">{txLabel(t)}</span>
                  <span className="fx-time">{timeAgo(t.createdAt)}</span>
                </div>
              </div>
              <div className="fx-pts num">
                <b>{t.points > 0 ? '+' : ''}{fmt(t.points)}</b>
                <small>pts</small>
              </div>
            </>
          );
          const props = { className: `fx ${kind} ${isNew ? 'fresh' : ''}`, style: { animationDelay: `${i * 0.05}s` } };
          return t.customer
            ? <Link key={t._id} to={`/app/customers/${t.customer._id}`} {...props}>{body}</Link>
            : <div key={t._id} {...props}>{body}</div>;
        })}
        {!shown.length && <div className="empty">Nothing here yet</div>}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { tenant, user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const tree = useRef(null); // the Loyalty Tree hero
  const [range, setRange] = useState(30);
  const [data, setData] = useState(null);
  const [live, setLive] = useState({ totalPoints: 0, members: 0 });
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    api('/dashboard', { query: { range } })
      .then((d) => {
        setData(d);
        setLive(d.live);
      })
      .catch(setError);
  }, [range]);

  useEffect(load, [load]);

  // Live updates: the server watches the transactions collection with a MongoDB change
  // stream and pushes every new ledger entry here (QR check-ins, other staff, Lucky Spin).
  const [fresh, setFresh] = useState(() => new Set());
  const localAddAt = useRef(0);
  const reloadTimer = useRef(null);
  const connected = useRealtime((tx) => {
    setData((d) => (d && !d.recent.some((r) => r._id === tx._id)
      ? { ...d, recent: [tx, ...d.recent].slice(0, Math.max(8, d.recent.length)) }
      : d));
    setLive((l) => ({ ...l, totalPoints: l.totalPoints + tx.points, members: l.members + (tx.source === 'welcome' ? 1 : 0) }));
    setFresh((f) => new Set(f).add(tx._id));
    if (tx.points > 0) tree.current?.play(tx.customer?._id, tx.points);
    const mine = Date.now() - localAddAt.current < 4000;
    if (!mine && tx.customer && tx.source !== 'welcome') {
      toast(`${tx.customer.name}: ${txLabel(tx)} ${tx.points > 0 ? '+' : ''}${fmt(tx.points)} pts`);
    }
    // refresh the KPIs and charts once a burst of events has settled
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(load, 1500);
  });
  useEffect(() => () => clearTimeout(reloadTimer.current), []);

  // Fallback if the stream is down: check the live total once a minute
  useEffect(() => {
    if (connected) return undefined;
    const t = setInterval(() => {
      api('/dashboard/live').then((l) => setLive(l)).catch(() => {});
    }, 60000);
    return () => clearInterval(t);
  }, [connected]);

  // Tree intro: on arrival the tree card covers the whole home page. Scrolling shrinks it into
  // its place under the greeting; scrolling back to the top makes it cover the page again.
  // A spacer at the top gives the scroll room, so when the intro ends the page looks normal.
  const dashRoot = useRef(null);
  const introSpace = useRef(null);
  const dockWrap = useRef(null);
  const heroCard = useRef(null);
  // the loader stays up a moment after the data arrives (useLoader), so the hero is only in
  // the page, and measurable, once that's done
  const loading = useLoader(!data);
  const ready = Boolean(data) && !loading;
  useEffect(() => {
    const root = dashRoot.current;
    const space = introSpace.current;
    const wrap = dockWrap.current;
    const card = heroCard.current;
    if (!ready || !root || !space || !wrap || !card) return undefined;
    const DOCK = 470;
    const MARGIN = 14;
    const narrow = window.matchMedia('(max-width: 820px)');
    let on = false;
    let sEnd = 1; // scroll position where the card is docked
    let homeTop = 0; // the card's screen top when docked (as if there were no intro)
    let docTop = 0; // the wrapper's document top with the spacer in place
    const ease = (x) => x * x * (3 - 2 * x);
    const update = () => {
      if (!on) return;
      const sc = window.scrollY;
      const p = Math.min(1, Math.max(0, sc / sEnd));
      const e = ease(p);
      const vh = window.innerHeight;
      const big = vh - MARGIN * 2;
      const hgt = big + (DOCK - big) * e;
      const screenTop = MARGIN + (homeTop - MARGIN) * e;
      card.style.height = `${hgt}px`;
      // once docked the card simply scrolls with the page
      card.style.top = sc >= sEnd ? '0px' : `${screenTop - (docTop - sc)}px`;
      card.style.setProperty('--dock', p.toFixed(3));
      root.style.setProperty('--intro', p.toFixed(3));
      card.classList.toggle('dock-intro', p < 0.55);
      tree.current?.setDock?.(e);
    };
    const reset = () => {
      on = false;
      space.style.height = '0px';
      wrap.style.height = '';
      root.style.removeProperty('--intro');
      card.classList.remove('docking', 'dock-intro');
      card.style.height = '';
      card.style.top = '';
      card.style.removeProperty('--dock');
      tree.current?.setDock?.(1);
    };
    const measure = () => {
      reset();
      if (narrow.matches || window.innerHeight < 560) return;
      // where the card sits with no intro
      const sc = window.scrollY;
      const naturalDoc = wrap.getBoundingClientRect().top + sc;
      homeTop = naturalDoc; // docked screen top when scrolled to sEnd
      // enough scroll room that the shrinking card never overlaps the tiles below
      const room = Math.max(320, window.innerHeight - homeTop - DOCK + 80);
      space.style.height = `${room}px`;
      docTop = wrap.getBoundingClientRect().top + sc;
      sEnd = docTop - naturalDoc;
      on = true;
      wrap.style.height = `${DOCK}px`;
      card.classList.add('docking');
      update();
    };
    measure();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', measure);
      reset();
    };
  }, [ready]);

  // Ask the owner (once they have used the app) to review Loyalty360. "Later" hides it for 7 days.
  const [askReview, setAskReview] = useState(false);
  useEffect(() => {
    if (user.role !== 'owner') return;
    let snooze = null;
    try { snooze = localStorage.getItem('l360_review_nudge'); } catch { /* private mode */ }
    if (snooze === 'done' || (snooze && Number(snooze) > Date.now())) return;
    api('/reviews').then((d) => setAskReview(!d.review && d.hasUsedApp)).catch(() => {});
  }, [user.role]);
  const snoozeReview = () => {
    setAskReview(false);
    try { localStorage.setItem('l360_review_nudge', String(Date.now() + 7 * 864e5)); } catch { /* private mode */ }
  };

  const colorFor = useCallback((name) => tierColor(tenant.tiers, name), [tenant.tiers]);
  const openMember = useCallback((id) => navigate(`/app/customers/${id}`), [navigate]);

  const onPointsAdded = (r) => {
    setAdding(false);
    localAddAt.current = Date.now(); // the change stream will deliver it to the feed and the tree

    toast(`${r.customer.name} earned ${fmt(r.points)} points${r.campaign ? ` (${r.campaign.name})` : ''}`);
    if (r.upgradedTo) toast(`${r.customer.name} is now ${r.upgradedTo.name}!`);
  };

  if (error) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;

  const totalTier = data.tiers.reduce((s, t) => s + t.count, 0) || 1;
  const inSum = data.chart.reduce((s, d) => s + d.issued, 0);
  const outSum = data.chart.reduce((s, d) => s + d.redeemed, 0);
  const hour = new Date().getHours();

  return (
    <div className="stack-lg dash" ref={dashRoot}>
      <div className="intro-space" ref={introSpace} aria-hidden="true" />
      <div className="page-head">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {user.name.split(' ')[0]}</h1>
        </div>
        <Seg value={range} onChange={setRange} options={[{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }]} />
      </div>

      {/* Hero: the Loyalty Tree */}
      <div className="hero-dock" ref={dockWrap}>
      <section ref={heroCard} className="card universe view-tree">
        <MemberTree ref={tree} members={data.galaxy} colorFor={colorFor} onOpen={openMember} />
        <div className="universe-info">
          <div className="live-label"><span className="dot-live" /> Live points in circulation</div>
          <div className="big-total"><CountUp value={live.totalPoints} duration={2200} /></div>
          <div className="muted">held by <b className="text-gold">{fmt(live.members)}</b> members of {tenant.name}</div>
          <div className="tier-chips">
            {[...data.tiers].reverse().map((t) => (
              <div key={t.name} className="tier-chip">
                <i style={{ background: colorFor(t.name), boxShadow: `0 0 10px ${colorFor(t.name)}` }} />
                <span>{t.name}</span>
                <b className="num">{fmt(t.count)}</b>
                <small>{Math.round((t.count / totalTier) * 100)}%</small>
              </div>
            ))}
          </div>
          <div className="universe-actions">
            <button className="ua primary" onClick={() => setAdding(true)}><Plus size={17} /> Add points</button>
            <button className="ua" onClick={() => navigate('/app/customers?new=1')}><UserPlus size={16} /> New member</button>
            <button className="ua" onClick={() => navigate('/app/campaigns?new=1')}><Megaphone size={16} /> Campaign</button>
            <button className="ua" onClick={() => navigate('/app/qr')}><QrCode size={16} /> QR check-in</button>
          </div>
          <div className="faint small">Your business is the tree and every leaf is a member, numbered by rank: the higher the leaf, the more points. Top three are golden fruit; live points rise as sap. Click the tree to shake loose some blossoms.</div>
        </div>
        <div className="dock-cue" aria-hidden="true">
          <div><b>{tenant.name}</b> is growing: {fmt(live.members)} members, {fmt(live.totalPoints)} points</div>
          <em>Tip: click the tree to shake it</em>
          <span>Scroll to explore <ChevronDown size={14} /></span>
        </div>
      </section>
      </div>

      {askReview && (
        <div className="card rv-nudge">
          <div className="rv-nudge-ico"><MessageSquareHeart size={22} /></div>
          <div className="grow">
            <b>How is Loyalty360 working for {tenant.name}?</b>
            <div className="small muted">This is an early prototype. A one-minute review tells us what to build next.</div>
          </div>
          <button type="button" className="btn gold" onClick={() => navigate('/app/feedback')}>Leave a review</button>
          <button type="button" className="btn ghost sm" onClick={snoozeReview} aria-label="Remind me later"><X size={15} /> Later</button>
        </div>
      )}

      {/* KPI tiles: the hovered one opens up with more detail */}
      <div className="kpi-row">
        {STATS.map((s) => {
          const st = data.stats[s.key];
          const series = data.chart.map((d) => d[s.series] || 0);
          const best = series.reduce((bi, v, i) => (v > series[bi] ? i : bi), 0);
          const avg = series.reduce((a, v) => a + v, 0) / Math.max(1, series.length);
          return (
            <div key={s.key} className="card kpi" tabIndex={0}>
              <div className="kpi-top">
                <span className="kpi-ico"><s.Icon size={15} /></span>
                <span className="kpi-label">{s.label}</span>
                <Change value={st.change} />
              </div>
              <div className="kpi-value num">{fmt(st.value)}</div>
              <div className="kpi-sub">last {range} days</div>
              <div className="kpi-more">
                <div><span>Previous {range} days</span><b className="num">{fmt(st.prev || 0)}</b></div>
                <div><span>Daily average</span><b className="num">{avg >= 10 ? fmt(Math.round(avg)) : avg.toFixed(1)}</b></div>
                <div><span>Best day</span><b className="num">{fmt(series[best] || 0)} <small>{series[best] ? dayLabel(data.chart[best].date) : '-'}</small></b></div>
              </div>
              <Spark id={`sp-${s.key}`} values={series} />
            </div>
          );
        })}
      </div>

      <div className="grid g3">
        {/* Points flow: in above the line, out below */}
        <div className="card span2 flow-card">
          <div className="card-head">
            <div>
              <h2>Points flow</h2>
              <p className="small muted" style={{ marginTop: 4 }}>Earned above the line, spent below</p>
            </div>
            <div className="flow-sum">
              <div><span className="small muted"><ArrowUpRight size={13} /> Earned</span><b className="num text-gold">+<CountUp value={inSum} duration={1400} /></b></div>
              <div><span className="small muted"><ArrowDownRight size={13} /> Spent</span><b className="num">-<CountUp value={outSum} duration={1400} /></b></div>
              <FlowGauge pct={inSum ? Math.round((outSum / inSum) * 100) : 0} />
            </div>
          </div>
          <PointsFlow chart={data.chart} />
          <div className="flow-legend">
            <span><i className="lg-in" /> Earned</span>
            <span><i className="lg-out" /> Spent</span>
            <span><i className="lg-net" /> Running net balance</span>
          </div>
        </div>

        {/* Leaderboard podium */}
        <div className="card leaderboard">
          <div className="card-head"><h2>Leaderboard</h2><Link to="/app/customers?sort=points" className="small">View all</Link></div>
          {data.topMembers.length ? (
            <>
              <Podium members={data.topMembers} tiers={tenant.tiers} />
              <div className="list">
                {data.topMembers.slice(3).map((c, i) => (
                  <Link key={c._id} to={`/app/customers/${c._id}`} className="list-row lb-row" style={{ color: 'inherit', textDecoration: 'none' }}>
                    <span className="faint num" style={{ width: 16 }}>{i + 4}</span>
                    <Avatar name={c.name} tier={c.tier} tiers={tenant.tiers} />
                    <div className="grow"><div style={{ fontWeight: 600 }}>{c.name}</div><div className="lb-extra"><TierBadge tiers={tenant.tiers} name={c.tier} /></div></div>
                    <b className="num">{fmt(c.pointsBalance)}</b>
                  </Link>
                ))}
              </div>
            </>
          ) : <div className="empty">No members yet</div>}
        </div>
      </div>

      <div className="grid g3">
        <div className="card race-card">
          <div className="card-head">
            <div>
              <h2>Reward race</h2>
              <div className="small faint">Most claimed rewards this period</div>
            </div>
            <Link to="/app/rewards" className="small">Manage</Link>
          </div>
          <RewardRace rewards={data.topRewards} />
        </div>

        <LiveFeed items={data.recent} fresh={fresh} tiers={tenant.tiers} connected={connected} />
      </div>

      {adding && <AddPointsModal onClose={() => setAdding(false)} onDone={onPointsAdded} />}
    </div>
  );
}
