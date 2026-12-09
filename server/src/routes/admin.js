// Super admin: every business on the platform.
import { Router } from 'express';
import { PLANS, PLAN_ORDER } from '../config.js';
import { Customer, Payment, Review, Tenant } from '../models/index.js';
import { inspectDatabase } from '../services/dbInspect.js';
import { runDailyJobs } from '../services/jobs.js';
import { badRequest, notFound, toObjectId } from '../utils/http.js';

const router = Router();

// Database inside: collection stats, index usage and explain() plans
router.get('/database', async (_req, res) => {
  res.json(await inspectDatabase());
});

router.get('/overview', async (_req, res) => {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const sixMonthsAgo = new Date(monthStart);
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);

  const [tenantStats, plans, customerTotals, revenueThisMonth, revenueByMonth, recentPayments] = await Promise.all([
    Tenant.aggregate([
      { $group: { _id: null, total: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ['$planStatus', 'active'] }, 1, 0] } } } },
    ]),
    Tenant.aggregate([{ $group: { _id: '$plan', count: { $sum: 1 } } }]),
    Customer.aggregate([{ $group: { _id: null, customers: { $sum: 1 }, points: { $sum: '$pointsBalance' } } }]),
    Payment.aggregate([
      { $match: { status: 'paid', createdAt: { $gte: monthStart } } },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]),
    Payment.aggregate([
      { $match: { status: 'paid', createdAt: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Asia/Colombo' } },
          amount: { $sum: '$amount' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Payment.find().sort({ createdAt: -1 }).limit(10).populate('tenantId', 'name slug'),
  ]);

  const planCounts = new Map(plans.map((p) => [p._id, p.count]));
  res.json({
    businesses: tenantStats[0]?.total || 0,
    activeBusinesses: tenantStats[0]?.active || 0,
    monthlyRevenue: revenueThisMonth[0]?.amount || 0,
    customers: customerTotals[0]?.customers || 0,
    points: customerTotals[0]?.points || 0,
    plans: PLAN_ORDER.map((k) => ({ plan: k, name: PLANS[k].name, count: planCounts.get(k) || 0 })),
    revenueByMonth: revenueByMonth.map((r) => ({ month: r._id, amount: r.amount })),
    recentPayments,
  });
});

router.get('/tenants', async (_req, res) => {
  const tenants = await Tenant.aggregate([
    { $sort: { createdAt: -1 } },
    {
      $lookup: {
        from: 'customers',
        let: { tid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$tenantId', '$$tid'] } } },
          { $group: { _id: null, count: { $sum: 1 }, points: { $sum: '$pointsBalance' } } },
        ],
        as: 'customerStats',
      },
    },
    {
      $lookup: {
        from: 'users',
        let: { tid: '$_id' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$tenantId', '$$tid'] }, { $eq: ['$role', 'owner'] }] } } }, { $limit: 1 }],
        as: 'owner',
      },
    },
    {
      $lookup: {
        from: 'payments',
        let: { tid: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$tenantId', '$$tid'] } } },
          { $group: { _id: null, amount: { $sum: '$amount' } } },
        ],
        as: 'revenue',
      },
    },
    {
      $project: {
        name: 1, slug: 1, plan: 1, planStatus: 1, renewsAt: 1, createdAt: 1, 'branding.logo': 1,
        customers: { $ifNull: [{ $first: '$customerStats.count' }, 0] },
        points: { $ifNull: [{ $first: '$customerStats.points' }, 0] },
        ownerEmail: { $first: '$owner.email' },
        revenue: { $ifNull: [{ $first: '$revenue.amount' }, 0] },
      },
    },
  ]);
  res.json(tenants);
});

router.patch('/tenants/:id', async (req, res) => {
  const update = {};
  if (req.body.plan !== undefined) {
    if (!PLANS[req.body.plan]) throw badRequest('Unknown plan');
    update.plan = req.body.plan;
  }
  if (req.body.planStatus !== undefined) {
    if (!['active', 'suspended'].includes(req.body.planStatus)) throw badRequest('Unknown status');
    update.planStatus = req.body.planStatus;
  }
  const tenant = await Tenant.findByIdAndUpdate(toObjectId(req.params.id), { $set: update }, { new: true });
  if (!tenant) throw notFound('Business not found');
  res.json(tenant);
});

// Reviews of Loyalty360 from business owners: one $facet pass gives the summary,
// the star distribution and the list (joined with the business and the reviewer)
export const REVIEWS_PIPELINE = [
  {
    $facet: {
      summary: [
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            average: { $avg: '$rating' },
            publicOk: { $sum: { $cond: ['$publicOk', 1, 0] } },
            featured: { $sum: { $cond: ['$featured', 1, 0] } },
          },
        },
      ],
      stars: [{ $group: { _id: '$rating', count: { $sum: 1 } } }, { $sort: { _id: -1 } }],
      items: [
        { $sort: { updatedAt: -1 } },
        { $limit: 200 },
        { $lookup: { from: 'tenants', localField: 'tenantId', foreignField: '_id', as: 'tenant',
          pipeline: [{ $project: { name: 1, plan: 1, branding: 1 } }] } },
        { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user',
          pipeline: [{ $project: { name: 1, email: 1 } }] } },
        { $set: { tenant: { $first: '$tenant' }, user: { $first: '$user' } } },
      ],
    },
  },
];

router.get('/reviews', async (_req, res) => {
  const [r] = await Review.aggregate(REVIEWS_PIPELINE);
  const summary = r.summary[0] || { count: 0, average: null, publicOk: 0, featured: 0 };
  const stars = [5, 4, 3, 2, 1].map((n) => ({ rating: n, count: r.stars.find((s) => s._id === n)?.count || 0 }));
  res.json({ summary: { ...summary, _id: undefined }, stars, items: r.items });
});

// Show or hide a review on the website (only if the owner allowed it)
router.patch('/reviews/:id', async (req, res) => {
  const review = await Review.findById(toObjectId(req.params.id));
  if (!review) throw notFound('Review not found');
  const featured = Boolean(req.body.featured);
  if (featured && !review.publicOk) throw badRequest('The owner did not allow this review to be shown publicly');
  review.featured = featured;
  await review.save();
  res.json({ ok: true, featured: review.featured });
});

router.post('/run-jobs', async (_req, res) => {
  res.json(await runDailyJobs());
});

export default router;
