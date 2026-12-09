// Dashboard numbers come from MongoDB aggregation pipelines.
import { Router } from 'express';
import { config } from '../config.js';
import { Customer, Redemption, Transaction } from '../models/index.js';
import { localDateKey } from '../utils/dates.js';
import { pctChange } from '../utils/http.js';

const router = Router();
const TZ = config.timezone;

async function liveTotals(tenantId) {
  const [row] = await Customer.aggregate([
    { $match: { tenantId } },
    { $group: { _id: null, points: { $sum: '$pointsBalance' }, members: { $sum: 1 } } },
  ]);
  return { totalPoints: row?.points || 0, members: row?.members || 0 };
}

router.get('/live', async (req, res) => {
  res.json(await liveTotals(req.tenantId));
});

router.get('/', async (req, res) => {
  const tenantId = req.tenantId;
  const days = [7, 30, 90].includes(Number(req.query.range)) ? Number(req.query.range) : 30;
  const now = new Date();
  const start = new Date(now.getTime() - days * 864e5);
  const prevStart = new Date(start.getTime() - days * 864e5);

  const [txPeriods, memberPeriods, chartRows, joinRows, tierRows, topMembers, topRewards, recent, live, galaxy] = await Promise.all([
    // Stat cards: this period vs the previous one, in one pass
    Transaction.aggregate([
      { $match: { tenantId, createdAt: { $gte: prevStart } } },
      {
        $group: {
          _id: { $cond: [{ $gte: ['$createdAt', start] }, 'cur', 'prev'] },
          issued: { $sum: { $cond: [{ $and: [{ $in: ['$type', ['earn', 'adjust']] }, { $gt: ['$points', 0] }] }, '$points', 0] } },
          redeemed: { $sum: { $cond: [{ $eq: ['$type', 'redeem'] }, { $abs: '$points' }, 0] } },
          redemptions: { $sum: { $cond: [{ $eq: ['$type', 'redeem'] }, 1, 0] } },
        },
      },
    ]),
    Customer.aggregate([
      { $match: { tenantId, createdAt: { $gte: prevStart } } },
      { $group: { _id: { $cond: [{ $gte: ['$createdAt', start] }, 'cur', 'prev'] }, count: { $sum: 1 } } },
    ]),
    // Points chart: issued vs redeemed per day (Sri Lanka time)
    Transaction.aggregate([
      { $match: { tenantId, createdAt: { $gte: start } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } },
          issued: { $sum: { $cond: [{ $gt: ['$points', 0] }, '$points', 0] } },
          redeemed: { $sum: { $cond: [{ $eq: ['$type', 'redeem'] }, { $abs: '$points' }, 0] } },
          redemptions: { $sum: { $cond: [{ $eq: ['$type', 'redeem'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    // New members per day, for the sparkline
    Customer.aggregate([
      { $match: { tenantId, createdAt: { $gte: start } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, count: { $sum: 1 } } },
    ]),
    Customer.aggregate([{ $match: { tenantId } }, { $group: { _id: '$tier', count: { $sum: 1 } } }]),
    Customer.find({ tenantId }).sort({ pointsBalance: -1 }).limit(5).select('name phone tier pointsBalance lifetimePoints createdAt'),
    Redemption.aggregate([
      { $match: { tenantId, status: 'completed', createdAt: { $gte: start } } },
      { $group: { _id: '$rewardId', name: { $last: '$rewardName' }, count: { $sum: 1 }, points: { $sum: '$pointsSpent' } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'rewards', localField: '_id', foreignField: '_id', as: 'reward' } },
      { $project: { name: 1, count: 1, points: 1, icon: { $ifNull: [{ $first: '$reward.icon' }, 'gift'] } } },
    ]),
    Transaction.find({ tenantId })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('customerId', 'name tier'),
    liveTotals(tenantId),
    // Members drawn as orbiting dots on the dashboard hero (biggest balances first)
    Customer.find({ tenantId }).sort({ pointsBalance: -1 }).limit(60).select('name tier pointsBalance').lean(),
  ]);

  const period = (rows, key) => rows.find((r) => r._id === key) || {};
  const cur = period(txPeriods, 'cur');
  const prev = period(txPeriods, 'prev');
  const mCur = period(memberPeriods, 'cur').count || 0;
  const mPrev = period(memberPeriods, 'prev').count || 0;
  const stat = (value = 0, before = 0) => ({ value, prev: before, change: pctChange(value, before) });

  // Fill days with no activity so the chart has no gaps
  const byDay = new Map(chartRows.map((r) => [r._id, r]));
  const joinsByDay = new Map(joinRows.map((r) => [r._id, r.count]));
  const chart = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = localDateKey(new Date(now.getTime() - i * 864e5));
    const row = byDay.get(key);
    chart.push({ date: key, issued: row?.issued || 0, redeemed: row?.redeemed || 0, redemptions: row?.redemptions || 0, joins: joinsByDay.get(key) || 0 });
  }

  const tierCounts = new Map(tierRows.map((r) => [r._id, r.count]));
  const tiers = [...req.tenant.tiers]
    .sort((a, b) => a.minPoints - b.minPoints)
    .map((t) => ({ name: t.name, count: tierCounts.get(t.name) || 0 }));

  res.json({
    range: days,
    live,
    stats: {
      pointsIssued: stat(cur.issued, prev.issued),
      pointsRedeemed: stat(cur.redeemed, prev.redeemed),
      newMembers: stat(mCur, mPrev),
      redemptions: stat(cur.redemptions, prev.redemptions),
    },
    chart,
    tiers,
    topMembers,
    topRewards,
    galaxy: galaxy.map((c) => ({ _id: c._id, name: c.name, tier: c.tier, points: c.pointsBalance })),
    recent: recent.map((t) => ({
      _id: t._id,
      type: t.type,
      source: t.source,
      points: t.points,
      note: t.note,
      createdAt: t.createdAt,
      customer: t.customerId ? { _id: t.customerId._id, name: t.customerId.name, tier: t.customerId.tier } : null,
    })),
  });
});

export default router;
