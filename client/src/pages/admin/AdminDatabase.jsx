import { Activity, Clock, Cpu, Database, HardDrive, Layers, Plug, RefreshCw, Server, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { PipelinePanel } from '../../components/PipelineView.jsx';
import { ErrorBox, Loading, useLoader } from '../../components/ui.jsx';
import { fmt, timeAgo } from '../../utils.js';

const bytes = (n) => {
  if (n == null) return '-';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(2)} MB`;
};
const uptime = (s) => {
  if (s == null) return '-';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} days`;
};
const keyText = (key) => `{ ${Object.entries(key).map(([k, v]) => `${k}: ${v}`).join(', ')} }`;

function StageChain({ stages, scan }) {
  return (
    <div className="stage-chain">
      {[...stages].reverse().map((s, i) => (
        <span key={i} className={`stage ${s === 'COLLSCAN' ? 'bad' : s === 'IXSCAN' ? 'good' : ''} ${scan ? 'scan' : ''}`}>{s}</span>
      ))}
    </div>
  );
}

function Side({ label, plan, max, scan }) {
  const docsPct = max ? Math.max(1.5, (plan.docsExamined / max) * 100) : 0;
  const keysPct = max ? Math.max(plan.keysExamined ? 1.5 : 0, (plan.keysExamined / max) * 100) : 0;
  return (
    <div className={`plan-side ${scan ? 'scan' : 'idx'}`}>
      <div className="plan-side-head">
        <span>{label}</span>
        {plan.index ? <code>{plan.index}</code> : <code className="bad">no index</code>}
      </div>
      <StageChain stages={plan.stages} scan={scan} />
      <div className="plan-meter">
        <div className="plan-meter-row"><span>Documents read</span><b className="num">{fmt(plan.docsExamined)}</b></div>
        <div className="plan-bar"><div style={{ width: `${docsPct}%` }} /></div>
        <div className="plan-meter-row"><span>Index keys read</span><b className="num">{fmt(plan.keysExamined)}</b></div>
        <div className="plan-bar keys"><div style={{ width: `${keysPct}%` }} /></div>
      </div>
      <div className="plan-foot small">
        <span>Returned <b className="num">{fmt(plan.nReturned)}</b></span>
        <span>Time <b className="num">{plan.ms} ms</b></span>
      </div>
    </div>
  );
}

function PlanCard({ p, i }) {
  if (p.error) {
    return <div className="card plan-card"><h3>{p.title}</h3><div className="small" style={{ color: 'var(--red)' }}>{p.error}</div></div>;
  }
  const max = Math.max(p.scan.docsExamined, p.indexed.docsExamined, p.indexed.keysExamined, 1);
  const saved = p.indexed.docsExamined ? p.scan.docsExamined / p.indexed.docsExamined : p.scan.docsExamined;
  const sortAvoided = p.scan.stages.includes('SORT') && !p.indexed.stages.includes('SORT');
  return (
    <div className="card plan-card" style={{ animationDelay: `${i * 0.07}s` }}>
      <div className="plan-head">
        <div>
          <h3>{p.title}</h3>
          <p className="small muted">{p.why}</p>
        </div>
        <div className={`plan-win ${saved >= 2 ? '' : 'even'}`}>
          <b className="num">{saved >= 2 ? `${saved >= 10 ? Math.round(saved) : saved.toFixed(1)}x` : 'same'}</b>
          <span>{saved >= 2 ? 'fewer documents read' : 'docs read (small or exact match)'}</span>
          {sortAvoided && <em>no in-memory sort</em>}
        </div>
      </div>
      <pre className="plan-code">{p.code}</pre>
      <div className="plan-compare">
        <Side label="With the index" plan={p.indexed} max={max} />
        <div className="plan-vs">vs</div>
        <Side label="Forced full scan" plan={p.scan} max={max} scan />
      </div>
    </div>
  );
}

export default function AdminDatabase() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true);
    api('/admin/database')
      .then((d) => { setData(d); setError(null); })
      .catch(setError)
      .finally(() => setBusy(false));
  }, []);
  useEffect(load, [load]);

  const loading = useLoader(!data);
  if (error && !data) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;

  const { server, realtime, collections, plans } = data;
  const totals = collections.reduce((t, c) => ({ docs: t.docs + c.count, size: t.size + c.size, index: t.index + c.indexSize, n: t.n + c.indexes.length }), { docs: 0, size: 0, index: 0, n: 0 });
  const maxSize = Math.max(1, ...collections.map((c) => c.size + c.indexSize));

  const facts = [
    { Icon: Server, label: 'MongoDB', value: server.version || '-' },
    { Icon: Layers, label: 'Replica set', value: server.replicaSet ? `${server.replicaSet} (${server.members})` : 'standalone' },
    { Icon: HardDrive, label: 'Storage engine', value: server.storageEngine || '-' },
    { Icon: Clock, label: 'Uptime', value: uptime(server.uptimeSec) },
    { Icon: Plug, label: 'Connections', value: server.connections ?? '-' },
    { Icon: Database, label: 'Data + indexes', value: bytes(totals.size + totals.index) },
  ];

  return (
    <div className="stack-lg dbx">
      <div className="page-head">
        <div>
          <div className="eyebrow">Database inside</div>
          <h1>What MongoDB is doing</h1>
          <p className="muted">Live from <code className="text-gold">{server.database}</code>: {fmt(totals.docs)} documents in {collections.length} collections, {totals.n} indexes. Inspected in <b className="text-gold num">{data.ms} ms</b>.</p>
        </div>
        <button type="button" className="btn" onClick={load} disabled={busy}><RefreshCw size={15} className={busy ? 'spin' : ''} /> Refresh</button>
      </div>

      <div className="db-facts">
        {facts.map((f, i) => (
          <div key={f.label} className="db-fact" style={{ animationDelay: `${i * 0.05}s` }}>
            <f.Icon size={16} />
            <span>{f.label}</span>
            <b className="num">{f.value}</b>
          </div>
        ))}
      </div>

      <PipelinePanel
        title="Real-time: change stream on transactions"
        sub="One change stream watches every new ledger entry and pushes it to the right business dashboard over Server-Sent Events. Needs a replica set."
        code={realtime.pipeline}
        className="db-stream"
      >
        <div className="stream-row">
          <div className={`stream-state ${realtime.running ? 'on' : 'off'}`}>
            <span className="stream-orb"><Zap size={18} /></span>
            <div>
              <b>{realtime.running ? 'Watching' : 'Not running'}</b>
              <div className="small faint">{realtime.startedAt ? `since ${timeAgo(realtime.startedAt)}` : ''}{realtime.error ? ` · ${realtime.error}` : ''}</div>
            </div>
          </div>
          <div className="stream-stat"><span>Events seen</span><b className="num">{fmt(realtime.events)}</b></div>
          <div className="stream-stat"><span>Pushed to dashboards</span><b className="num">{fmt(realtime.delivered)}</b></div>
          <div className="stream-stat"><span>Dashboards connected</span><b className="num">{fmt(realtime.clients)}</b></div>
          <div className="stream-stat"><span>Restarts</span><b className="num">{fmt(realtime.restarts)}</b></div>
          <div className="stream-stat"><span>Last event</span><b>{realtime.lastEventAt ? timeAgo(realtime.lastEventAt) : 'none yet'}</b></div>
        </div>
      </PipelinePanel>

      <div>
        <div className="section-title">
          <h2><Activity size={17} /> Query plans: index vs full collection scan</h2>
          <p className="small muted">Each query is run twice with explain("executionStats"): once as the app runs it, and once forced to scan the whole collection with hint({'{'} $natural: 1 {'}'}).</p>
        </div>
        <div className="plans">
          {plans.map((p, i) => <PlanCard key={p.id} p={p} i={i} />)}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h2><Cpu size={16} style={{ verticalAlign: -2 }} /> Collections and index usage</h2>
            <div className="small faint">Sizes from $collStats. Index use from $indexStats (counted since the server started).</div>
          </div>
        </div>
        <div className="coll-list">
          {collections.map((c, i) => (
            <div key={c.name} className="coll" style={{ animationDelay: `${i * 0.04}s` }}>
              <div className="coll-main">
                <code className="coll-name">{c.name}</code>
                <span className="num coll-count">{fmt(c.count)} docs</span>
                <span className="small faint num">avg {bytes(c.avgObjSize)}</span>
                <div className="coll-size" title={`data ${bytes(c.size)}, indexes ${bytes(c.indexSize)}`}>
                  <div className="coll-size-data" style={{ width: `${(c.size / maxSize) * 100}%` }} />
                  <div className="coll-size-idx" style={{ width: `${(c.indexSize / maxSize) * 100}%` }} />
                </div>
                <span className="small num coll-bytes">{bytes(c.size)} <span className="faint">+ {bytes(c.indexSize)} idx</span></span>
              </div>
              <div className="coll-idx">
                {c.indexes.map((ix) => (
                  <span key={ix.name} className={`ix ${ix.ops === 0 && ix.name !== '_id_' ? 'idle' : ''}`} title={`${keyText(ix.key)}${ix.unique ? ' unique' : ''}${ix.ttlSeconds != null ? ` TTL ${ix.ttlSeconds}s` : ''}`}>
                    <span className="ix-key">{keyText(ix.key)}</span>
                    {ix.unique && <i>unique</i>}
                    {ix.sparse && <i>sparse</i>}
                    {ix.ttlSeconds != null && <i>TTL</i>}
                    {Object.values(ix.key).includes('2dsphere') && <i>geo</i>}
                    <b className="num">{ix.ops == null ? '-' : `${fmt(ix.ops)} uses`}</b>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="small faint" style={{ marginTop: 12 }}>
          <span className="legend-dot data" /> data <span className="legend-dot idx" /> indexes · Indexes with no uses yet are dimmed.
        </div>
      </div>
    </div>
  );
}
