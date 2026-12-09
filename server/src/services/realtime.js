// Real-time updates with MongoDB Change Streams.
// One change stream watches the transactions collection for inserts. Every new ledger
// entry (purchase, check-in, redemption, Lucky Spin...) is pushed straight to the
// dashboards of that business over Server-Sent Events. Change streams need a replica
// set, which Atlas always is (and the local dev database runs as one too).
import { Customer, Transaction } from '../models/index.js';

const clients = new Set(); // { tenantId: string, res }
const stats = { startedAt: null, events: 0, delivered: 0, restarts: 0, lastEventAt: null, error: null };
let stream = null;
let resumeToken = null;

const PIPELINE = [
  { $match: { operationType: 'insert' } },
  {
    $project: {
      operationType: 1,
      'fullDocument._id': 1,
      'fullDocument.tenantId': 1,
      'fullDocument.customerId': 1,
      'fullDocument.type': 1,
      'fullDocument.source': 1,
      'fullDocument.points': 1,
      'fullDocument.note': 1,
      'fullDocument.createdAt': 1,
    },
  },
];

export const changeStreamPipeline = PIPELINE;

export function realtimeStats() {
  return { ...stats, running: Boolean(stream), clients: clients.size };
}

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function addClient(tenantId, res) {
  const client = { tenantId: String(tenantId), res };
  clients.add(client);
  return () => clients.delete(client);
}

async function onChange(change) {
  // collection dropped or renamed (e.g. a reseed): the stream ends, start a fresh one
  if (change.operationType === 'invalidate') {
    resumeToken = null;
    return;
  }
  resumeToken = change._id;
  stats.events += 1;
  stats.lastEventAt = new Date();
  const tx = change.fullDocument;
  if (!tx) return;
  const targets = [...clients].filter((c) => c.tenantId === String(tx.tenantId));
  if (!targets.length) return;
  const customer = await Customer.findById(tx.customerId).select('name tier pointsBalance').lean();
  const payload = {
    _id: tx._id,
    type: tx.type,
    source: tx.source,
    points: tx.points,
    note: tx.note,
    createdAt: tx.createdAt,
    customer: customer ? { _id: customer._id, name: customer.name, tier: customer.tier, points: customer.pointsBalance } : null,
  };
  for (const c of targets) {
    send(c.res, 'tx', payload);
    stats.delivered += 1;
  }
}

export function startChangeStream() {
  const open = () => {
    try {
      stream = Transaction.watch(PIPELINE, resumeToken ? { resumeAfter: resumeToken } : {});
    } catch (err) {
      stats.error = err.message;
      setTimeout(open, 5000);
      return;
    }
    stats.startedAt ||= new Date();
    stats.error = null;
    stream.on('change', (change) => onChange(change).catch((err) => console.error('Realtime push failed:', err.message)));
    const current = stream;
    const reopen = (reason) => {
      if (stream !== current) return; // already handled
      stream = null;
      stats.restarts += 1;
      if (reason) stats.error = reason;
      current.close().catch(() => {});
      setTimeout(open, 2000);
    };
    stream.on('error', (err) => {
      console.error('Change stream error, reopening:', err.message);
      resumeToken = null;
      reopen(err.message);
    });
    stream.on('close', () => reopen(null));
  };
  open();
  console.log('Change stream watching transactions');
}

// Express handler for GET /api/realtime/stream (Server-Sent Events)
export function streamHandler(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  send(res, 'hello', { ok: true, via: 'MongoDB Change Streams' });
  const remove = addClient(req.tenantId, res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(ping);
    remove();
  });
}
