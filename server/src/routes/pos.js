// Cashier point of sale: this cashier's shift today, and what is on offer right now.
// Open to staff and owners. Everything is scoped to the tenant from the login token.
import { Router } from 'express';
import { Campaign, Transaction } from '../models/index.js';
import { localDateKey } from '../utils/dates.js';

const router = Router();

// Midnight in Sri Lanka (UTC+05:30, no daylight saving)
const startOfToday = () => new Date(`${localDateKey()}T00:00:00+05:30`);

router.get('/today', async (req, res) => {
  const tenantId = req.tenantId;
  const since = startOfToday();
  const now = new Date();
  const mine = { tenantId, staffUserId: req.user._id, createdAt: { $gte: since } };

  const [[shift], recent, campaigns] = await Promise.all([
    // One pass over this cashier's transactions today ({tenantId, createdAt} index)
    Transaction.aggregate([
      { $match: mine },
      {
        $group: {
          _id: null,
          sales: { $sum: { $cond: [{ $eq: ['$type', 'earn'] }, { $ifNull: ['$amountLkr', 0] }, 0] } },
          pointsGiven: { $sum: { $cond: [{ $gt: ['$points', 0] }, '$points', 0] } },
          purchases: { $sum: { $cond: [{ $eq: ['$source', 'purchase'] }, 1, 0] } },
          redemptions: { $sum: { $cond: [{ $eq: ['$type', 'redeem'] }, 1, 0] } },
          members: { $addToSet: '$customerId' },
        },
      },
      { $project: { _id: 0, sales: 1, pointsGiven: 1, purchases: 1, redemptions: 1, members: { $size: '$members' } } },
    ]),
    Transaction.find(mine)
      .sort({ createdAt: -1 })
      .limit(6)
      .populate('customerId', 'name tier')
      .select('type source points amountLkr note createdAt customerId'),
    Campaign.find({
      tenantId,
      status: 'active',
      type: 'multiplier',
      startsAt: { $lte: now },
      $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
    })
      .sort({ multiplier: -1 })
      .select('name multiplier targetTier endsAt'),
  ]);

  res.json({
    shift: shift || { sales: 0, pointsGiven: 0, purchases: 0, redemptions: 0, members: 0 },
    recent: recent.map((t) => ({
      _id: t._id,
      type: t.type,
      source: t.source,
      points: t.points,
      amountLkr: t.amountLkr,
      note: t.note,
      createdAt: t.createdAt,
      customer: t.customerId ? { _id: t.customerId._id, name: t.customerId.name, tier: t.customerId.tier } : null,
    })),
    campaigns,
  });
});

export default router;
