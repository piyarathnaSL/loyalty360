// Insights: advanced aggregation pipelines. Every response also carries the pipelines
// themselves, so the Insights page can show exactly what MongoDB ran.
import { Router } from 'express';
import { config } from '../config.js';
import { Customer, Transaction } from '../models/index.js';

const router = Router();
const TZ = config.timezone;
const DAY = 864e5;
const TZ_OFFSET = 5.5 * 3600e3; // Asia/Colombo, no daylight saving

// Local midnight (Colombo) of today, as a UTC instant. Matches $dateTrunc with the same timezone.
function todayStart() {
  const local = new Date(Date.now() + TZ_OFFSET);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - TZ_OFFSET);
}

// Pretty-print a pipeline for the UI (tenant id and dates shown in shell style)
function show(pipeline) {
  return JSON.stringify(
    pipeline,
    (key, value) => {
      // ObjectIds and Dates have already been turned into strings by toJSON here
      if (typeof value === 'string' && /^[0-9a-f]{24}$/.test(value)) return '__OID__';
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return `__DATE__${value.slice(0, 10)}`;
      return value;
    },
    2,
  )
    .replace(/"__OID__"/g, 'ObjectId("<your business>")')
    .replace(/"__DATE__([\d-]+)"/g, 'ISODate("$1")');
}

// 1. Daily activity with gaps filled in MongoDB, then moving averages and a running total
export function dailyPipeline(tenantId, days) {
  const end = new Date(todayStart().getTime() + DAY);
  const start = new Date(end.getTime() - days * DAY);
  return [
    { $match: { tenantId, createdAt: { $gte: start } } },
    {
      $group: {
        _id: { $dateTrunc: { date: '$createdAt', unit: 'day', timezone: TZ } },
        earned: { $sum: { $cond: [{ $gt: ['$points', 0] }, '$points', 0] } },
        spent: { $sum: { $cond: [{ $eq: ['$type', 'redeem'] }, { $abs: '$points' }, 0] } },
        expired: { $sum: { $cond: [{ $eq: ['$type', 'expire'] }, { $abs: '$points' }, 0] } },
        visits: { $sum: { $cond: [{ $in: ['$source', ['purchase', 'checkin']] }, 1, 0] } },
      },
    },
    { $set: { day: '$_id' } },
    // add the days with no activity at all...
    { $densify: { field: 'day', range: { step: 1, unit: 'day', bounds: [start, end] } } },
    // ...and give them zeros
    { $fill: { output: { earned: { value: 0 }, spent: { value: 0 }, expired: { value: 0 }, visits: { value: 0 } } } },
    { $set: { net: { $subtract: ['$earned', { $add: ['$spent', '$expired'] }] } } },
    {
      $setWindowFields: {
        sortBy: { day: 1 },
        output: {
          earnedAvg7: { $avg: '$earned', window: { documents: [-6, 0] } },
          visitsAvg7: { $avg: '$visits', window: { documents: [-6, 0] } },
          runningNet: { $sum: '$net', window: { documents: ['unbounded', 'current'] } },
        },
      },
    },
    {
      $project: {
        _id: 0, day: 1, earned: 1, spent: 1, visits: 1, net: 1, runningNet: 1,
        earnedAvg7: { $round: ['$earnedAvg7', 1] }, visitsAvg7: { $round: ['$visitsAvg7', 2] },
      },
    },
  ];
}

// 2. When are members active? Weekday x hour, in Sri Lanka time
export function heatmapPipeline(tenantId, days) {
  return [
    { $match: { tenantId, type: 'earn', source: { $in: ['purchase', 'checkin'] }, createdAt: { $gte: new Date(Date.now() - days * DAY) } } },
    {
      $group: {
        _id: { dow: { $dayOfWeek: { date: '$createdAt', timezone: TZ } }, hour: { $hour: { date: '$createdAt', timezone: TZ } } },
        visits: { $sum: 1 },
        points: { $sum: '$points' },
      },
    },
    { $project: { _id: 0, dow: '$_id.dow', hour: '$_id.hour', visits: 1, points: 1 } },
  ];
}

// 3. How points balances are spread across members
export function bucketPipeline(tenantId) {
  return [
    { $match: { tenantId } },
    {
      $bucket: {
        groupBy: '$pointsBalance',
        boundaries: [0, 100, 250, 500, 1000, 2500, 5000],
        default: 'over',
        output: { members: { $sum: 1 }, points: { $sum: '$pointsBalance' }, avgLifetime: { $avg: '$lifetimePoints' } },
      },
    },
  ];
}

// 4. RFM segmentation: Recency, Frequency, Monetary scores (1-5) from purchase history
export function rfmPipeline(tenantId) {
  const now = new Date();
  const since = new Date(now.getTime() - 365 * DAY);
  const score = (pos) => ({ $ceil: { $multiply: [{ $divide: [pos, '$total'] }, 5] } });
  return [
    { $match: { tenantId } },
    {
      $lookup: {
        from: 'transactions',
        let: { cid: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: { $and: [{ $eq: ['$tenantId', tenantId] }, { $eq: ['$customerId', '$$cid'] }] },
              type: 'earn',
              source: 'purchase',
              createdAt: { $gte: since },
            },
          },
          { $group: { _id: null, last: { $max: '$createdAt' }, orders: { $sum: 1 }, spend: { $sum: '$amountLkr' } } },
        ],
        as: 'history',
      },
    },
    { $set: { history: { $first: '$history' } } },
    {
      $set: {
        recencyDays: { $ifNull: [{ $dateDiff: { startDate: '$history.last', endDate: now, unit: 'day' } }, 999] },
        frequency: { $ifNull: ['$history.orders', 0] },
        monetary: { $ifNull: ['$history.spend', 0] },
      },
    },
    // rank every member on each measure, then turn the rank into a 1-5 score
    { $setWindowFields: { sortBy: { recencyDays: -1 }, output: { rPos: { $documentNumber: {} }, total: { $count: {}, window: { documents: ['unbounded', 'unbounded'] } } } } },
    { $setWindowFields: { sortBy: { frequency: 1 }, output: { fPos: { $documentNumber: {} } } } },
    { $setWindowFields: { sortBy: { monetary: 1 }, output: { mPos: { $documentNumber: {} } } } },
    {
      $set: {
        r: { $cond: [{ $eq: ['$frequency', 0] }, 1, score('$rPos')] },
        f: { $cond: [{ $eq: ['$frequency', 0] }, 1, score('$fPos')] },
        m: { $cond: [{ $eq: ['$monetary', 0] }, 1, score('$mPos')] },
      },
    },
    {
      $set: {
        segment: {
          $switch: {
            branches: [
              { case: { $and: [{ $lte: ['$frequency', 1] }, { $gte: ['$createdAt', new Date(now.getTime() - 45 * DAY)] }] }, then: 'New' },
              { case: { $and: [{ $gte: ['$r', 4] }, { $gte: ['$f', 4] }] }, then: 'Champions' },
              { case: { $and: [{ $lte: ['$r', 2] }, { $gte: ['$f', 3] }] }, then: 'At risk' },
              { case: { $gte: ['$f', 3] }, then: 'Loyal' },
              { case: { $gte: ['$r', 4] }, then: 'Promising' },
              { case: { $lte: ['$r', 2] }, then: 'Hibernating' },
            ],
            default: 'Needs attention',
          },
        },
      },
    },
    {
      $facet: {
        segments: [
          {
            $group: {
              _id: '$segment',
              members: { $sum: 1 },
              avgSpend: { $avg: '$monetary' },
              avgOrders: { $avg: '$frequency' },
              avgRecency: { $avg: { $cond: [{ $eq: ['$recencyDays', 999] }, null, '$recencyDays'] } },
              points: { $sum: '$pointsBalance' },
              top: {
                $topN: {
                  n: 6,
                  sortBy: { monetary: -1, pointsBalance: -1 },
                  output: {
                    _id: '$_id', name: '$name', tier: '$tier', points: '$pointsBalance',
                    recencyDays: '$recencyDays', orders: '$frequency', spend: '$monetary', r: '$r', f: '$f', m: '$m',
                  },
                },
              },
            },
          },
          { $sort: { members: -1 } },
        ],
        grid: [{ $group: { _id: { r: '$r', f: '$f' }, members: { $sum: 1 } } }],
        totals: [{ $group: { _id: null, members: { $sum: 1 }, spend: { $sum: '$monetary' } } }],
      },
    },
  ];
}

router.get('/', async (req, res) => {
  const tenantId = req.tenantId;
  const days = [30, 90, 180].includes(Number(req.query.range)) ? Number(req.query.range) : 90;
  const p = {
    daily: dailyPipeline(tenantId, days),
    heatmap: heatmapPipeline(tenantId, days),
    buckets: bucketPipeline(tenantId),
    rfm: rfmPipeline(tenantId),
  };
  const t0 = Date.now();
  const [daily, heatmap, buckets, [rfm]] = await Promise.all([
    Transaction.aggregate(p.daily),
    Transaction.aggregate(p.heatmap),
    Customer.aggregate(p.buckets),
    Customer.aggregate(p.rfm),
  ]);
  res.json({
    range: days,
    ms: Date.now() - t0,
    daily,
    heatmap,
    buckets,
    rfm,
    pipelines: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, show(v)])),
  });
});

export default router;
