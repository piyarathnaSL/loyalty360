// "Database inside": what MongoDB is doing under the hood, for the super admin page.
// Collection sizes ($collStats), index usage ($indexStats), and explain() plans for the
// app's most important queries, each compared with a forced full collection scan.
import mongoose from 'mongoose';
import {
  Campaign, Customer, Message, Payment, PointBatch, Redemption, Reward, Tenant, Transaction, User,
} from '../models/index.js';
import { realtimeStats, changeStreamPipeline } from './realtime.js';

const MODELS = [Tenant, User, Customer, Transaction, PointBatch, Reward, Redemption, Campaign, Message, Payment];

async function serverInfo() {
  const admin = mongoose.connection.db.admin();
  const out = { database: mongoose.connection.db.databaseName };
  try {
    const b = await admin.command({ buildInfo: 1 });
    out.version = b.version;
  } catch { /* not allowed on some shared tiers */ }
  try {
    const h = await admin.command({ hello: 1 });
    out.replicaSet = h.setName || null;
    out.members = h.hosts?.length || 1;
    out.primary = h.isWritablePrimary ?? null;
  } catch { /* ignore */ }
  try {
    const s = await admin.command({ serverStatus: 1, repl: 0, metrics: 0, locks: 0 });
    out.uptimeSec = s.uptime;
    out.connections = s.connections?.current;
    out.storageEngine = s.storageEngine?.name;
  } catch { /* ignore */ }
  return out;
}

async function collectionInfo(Model) {
  const coll = Model.collection;
  const info = { name: coll.collectionName, count: 0, size: 0, storageSize: 0, indexSize: 0, indexes: [] };
  try {
    const [st] = await coll.aggregate([{ $collStats: { storageStats: {} } }]).toArray();
    const s = st.storageStats;
    Object.assign(info, { count: s.count, size: s.size, storageSize: s.storageSize, indexSize: s.totalIndexSize, avgObjSize: s.avgObjSize || 0 });
    info.indexSizes = s.indexSizes;
  } catch {
    info.count = await coll.estimatedDocumentCount();
  }
  const defs = await coll.indexes();
  let usage = [];
  try {
    usage = await coll.aggregate([{ $indexStats: {} }]).toArray();
  } catch { /* $indexStats not available on every tier */ }
  info.indexes = defs.map((d) => {
    const u = usage.find((x) => x.name === d.name);
    return {
      name: d.name,
      key: d.key,
      unique: Boolean(d.unique),
      sparse: Boolean(d.sparse),
      ttlSeconds: d.expireAfterSeconds ?? null,
      size: info.indexSizes?.[d.name] ?? null,
      ops: u ? Number(u.accesses.ops) : null,
      since: u?.accesses.since ?? null,
    };
  });
  delete info.indexSizes;
  return info;
}

// Walk an explain plan into a list of stage names (outermost first)
function stages(plan) {
  const out = [];
  let node = plan?.queryPlan || plan;
  let indexName = null;
  while (node) {
    out.push(node.stage);
    if (node.indexName) indexName = node.indexName;
    node = node.inputStage || node.inputStages?.[0];
  }
  return { stages: out, indexName };
}

function summarize(explain) {
  const wp = explain.queryPlanner?.winningPlan;
  const { stages: st, indexName } = stages(wp);
  const ex = explain.executionStats || {};
  return {
    stages: st,
    index: indexName,
    nReturned: ex.nReturned ?? 0,
    keysExamined: ex.totalKeysExamined ?? 0,
    docsExamined: ex.totalDocsExamined ?? 0,
    ms: ex.executionTimeMillis ?? 0,
  };
}

async function explainBoth(build) {
  const indexed = summarize(await build().explain('executionStats'));
  const scan = summarize(await build().hint({ $natural: 1 }).explain('executionStats'));
  return { indexed, scan };
}

async function queryPlans() {
  const tenant = (await Tenant.findOne({ slug: 'brew-and-bean' })) || (await Tenant.findOne());
  if (!tenant) return [];
  const tenantId = tenant._id;
  const member = await Customer.findOne({ tenantId }).sort({ pointsBalance: -1 });
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const since30 = new Date(Date.now() - 30 * 864e5);

  const plans = [
    {
      id: 'phone',
      title: 'QR check-in: find the member by phone',
      why: 'Runs on every scan. The unique { tenantId, phone } index also stops duplicate members.',
      code: `customers.find({ tenantId, phone: "${member?.phone}" })`,
      build: () => Customer.find({ tenantId, phone: member?.phone }),
    },
    {
      id: 'leaderboard',
      title: 'Dashboard leaderboard: top 5 by points',
      why: 'The { tenantId, pointsBalance: -1 } index returns members already sorted, so no in-memory sort.',
      code: 'customers.find({ tenantId }).sort({ pointsBalance: -1 }).limit(5)',
      build: () => Customer.find({ tenantId }).sort({ pointsBalance: -1 }).limit(5),
    },
    {
      id: 'ledger',
      title: 'Member page: latest 20 ledger entries',
      why: 'The { tenantId, customerId, createdAt: -1 } index finds one member and reads newest first.',
      code: 'transactions.find({ tenantId, customerId }).sort({ createdAt: -1 }).limit(20)',
      build: () => Transaction.find({ tenantId, customerId: member?._id }).sort({ createdAt: -1 }).limit(20),
    },
    {
      id: 'range',
      title: 'Dashboard: last 30 days of transactions',
      why: 'Range scan on { tenantId, createdAt: -1 }: only this business and only the dates asked for.',
      code: 'transactions.find({ tenantId, createdAt: { $gte: <30 days ago> } })',
      build: () => Transaction.find({ tenantId, createdAt: { $gte: since30 } }),
    },
    {
      id: 'expiry',
      title: 'Nightly job: point batches that have expired',
      why: 'The { expiresAt: 1, remaining: 1 } index lets the job jump straight to old, unspent points.',
      code: 'pointbatches.find({ expiresAt: { $lte: now }, remaining: { $gt: 0 } })',
      build: () => PointBatch.find({ expiresAt: { $lte: new Date() }, remaining: { $gt: 0 } }),
    },
    {
      id: 'quota',
      title: 'Message quota: messages sent this month',
      why: 'Counts this month for one business using { tenantId, createdAt: -1 }.',
      code: 'messages.find({ tenantId, createdAt: { $gte: <1st of month> } })',
      build: () => Message.find({ tenantId, createdAt: { $gte: monthStart } }),
    },
  ];

  return Promise.all(
    plans.map(async ({ build, ...p }) => {
      try {
        return { ...p, ...(await explainBoth(build)) };
      } catch (err) {
        return { ...p, error: err.message };
      }
    }),
  );
}

export async function inspectDatabase() {
  const t0 = Date.now();
  const [server, collections, plans] = await Promise.all([
    serverInfo(),
    Promise.all(MODELS.map(collectionInfo)),
    queryPlans(),
  ]);
  return {
    server,
    collections: collections.sort((a, b) => b.count - a.count),
    plans,
    realtime: { ...realtimeStats(), pipeline: JSON.stringify(changeStreamPipeline, null, 2) },
    ms: Date.now() - t0,
  };
}
