import { Router } from 'express';
import { withTxn } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { Customer, PointBatch, Redemption, Reward, Transaction } from '../models/index.js';
import { assertCanAddCustomer } from '../services/limits.js';
import { notify } from '../services/messaging.js';
import {
  adjustPoints,
  cancelRedemption,
  creditPoints,
  expiringSoon,
  recordPurchase,
  redeemReward,
  tierFor,
  tierProgress,
  tierRank,
} from '../services/points.js';
import { HttpError, badRequest, escapeRegex, notFound, requireString, toInt, toObjectId } from '../utils/http.js';
import { normalizePhone } from '../utils/phone.js';

const router = Router();
const ownerOnly = requireRole('owner');

function parseBirthday(value) {
  if (!value) return { month: null, day: null };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value)) || /^(\d{2})-(\d{2})$/.exec(String(value));
  if (!m) throw badRequest('Birthday must be a date');
  const [month, day] = m.length === 4 ? [Number(m[2]), Number(m[3])] : [Number(m[1]), Number(m[2])];
  if (month < 1 || month > 12 || day < 1 || day > 31) throw badRequest('Birthday is not a valid date');
  return { month, day };
}

function readCustomerInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.name !== undefined) out.name = requireString(body.name, 'Name', { max: 80 });
  if (!partial || body.phone !== undefined) {
    out.phone = normalizePhone(body.phone);
    if (!out.phone) throw badRequest('Enter a valid phone number, e.g. 077 123 4567');
  }
  if (body.email !== undefined) {
    const email = String(body.email || '').trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('Enter a valid email address');
    out.email = email;
  }
  if (body.birthday !== undefined) out.birthday = parseBirthday(body.birthday);
  if (body.optIn !== undefined) out.optIn = Boolean(body.optIn);
  return out;
}

// Creates a member and gives the welcome bonus in one transaction. Also used by QR check-in.
export async function createCustomerWithWelcome(tenant, input, staffUserId = null) {
  await assertCanAddCustomer(tenant);
  const firstTier = tierFor(tenant, 0).name;
  try {
    const result = await withTxn(async (session) => {
      const [customer] = await Customer.create(
        [{ ...input, tenantId: tenant._id, tier: firstTier }],
        { session },
      );
      const bonus = tenant.settings.welcomeBonus;
      if (bonus > 0) {
        return creditPoints(session, {
          tenant, customerId: customer._id, points: bonus, source: 'welcome', staffUserId, note: 'Welcome bonus',
        });
      }
      return { customer, points: 0, upgradedTo: null };
    });
    notify(tenant, result.customer, 'welcome', { points: result.points });
    return result.customer;
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'A member with this phone number already exists');
    throw err;
  }
}

async function findCustomer(req) {
  const customer = await Customer.findOne({ _id: toObjectId(req.params.id), tenantId: req.tenantId });
  if (!customer) throw notFound('Customer not found');
  return customer;
}

// List: search, filter by tier, sort, pages
router.get('/', async (req, res) => {
  const filter = { tenantId: req.tenantId };
  const q = String(req.query.q || '').trim();
  if (q) {
    const or = [{ name: { $regex: escapeRegex(q), $options: 'i' } }, { email: { $regex: escapeRegex(q), $options: 'i' } }];
    const digits = q.replace(/\D/g, '');
    if (digits.length >= 3) or.push({ phone: { $regex: escapeRegex(digits.replace(/^0/, '')) } });
    filter.$or = or;
  }
  if (req.query.tier) filter.tier = String(req.query.tier);
  const sorts = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    points: { pointsBalance: -1 },
    lifetime: { lifetimePoints: -1 },
    name: { name: 1 },
  };
  const sort = sorts[req.query.sort] || sorts.newest;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);
  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).select('-pendingSpin'),
    Customer.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

router.post('/', async (req, res) => {
  const input = readCustomerInput(req.body);
  const customer = await createCustomerWithWelcome(req.tenant, input, req.user._id);
  res.status(201).json(customer);
});

// Member page: card, history, tier progress, rewards they can redeem
router.get('/:id', async (req, res) => {
  const customer = await findCustomer(req);
  const [history, redemptions, rewards, expiring] = await Promise.all([
    Transaction.find({ tenantId: req.tenantId, customerId: customer._id }).sort({ createdAt: -1 }).limit(50),
    Redemption.find({ tenantId: req.tenantId, customerId: customer._id }).sort({ createdAt: -1 }).limit(20),
    Reward.find({ tenantId: req.tenantId, active: true }).sort({ pointsCost: 1 }),
    expiringSoon(req.tenantId, customer._id),
  ]);
  const rank = tierRank(req.tenant, customer.tier);
  res.json({
    customer,
    progress: tierProgress(req.tenant, customer),
    expiring,
    history,
    redemptions,
    rewards: rewards.map((r) => {
      const tierOk = !r.minTier || rank >= tierRank(req.tenant, r.minTier);
      const inStock = r.stock == null || r.stock > 0;
      return { ...r.toObject(), tierOk, inStock, canRedeem: tierOk && inStock && customer.pointsBalance >= r.pointsCost };
    }),
  });
});

router.patch('/:id', ownerOnly, async (req, res) => {
  const customer = await findCustomer(req);
  Object.assign(customer, readCustomerInput(req.body, { partial: true }));
  try {
    await customer.save();
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'A member with this phone number already exists');
    throw err;
  }
  res.json(customer);
});

router.delete('/:id', ownerOnly, async (req, res) => {
  const customer = await findCustomer(req);
  await withTxn(async (session) => {
    const q = { tenantId: req.tenantId, customerId: customer._id };
    // sequential: operations inside one transaction must not run in parallel
    await PointBatch.deleteMany(q, { session });
    await Transaction.deleteMany(q, { session });
    await Redemption.deleteMany(q, { session });
    await Customer.deleteOne({ _id: customer._id, tenantId: req.tenantId }, { session });
  });
  res.json({ ok: true });
});

router.post('/:id/purchase', async (req, res) => {
  const customer = await findCustomer(req);
  const amount = Number(req.body.amountLkr);
  const result = await recordPurchase(req.tenant, customer._id, amount, req.user._id);
  res.json({
    customer: result.customer,
    points: result.points,
    multiplier: result.multiplier,
    campaign: result.campaign,
    upgradedTo: result.upgradedTo,
  });
});

router.post('/:id/adjust', ownerOnly, async (req, res) => {
  const customer = await findCustomer(req);
  const points = toInt(req.body.points, { min: -1_000_000, max: 1_000_000, field: 'Points' });
  const note = String(req.body.note || '').slice(0, 140) || 'Manual adjustment';
  const result = await adjustPoints(req.tenant, customer._id, points, note, req.user._id);
  res.json({ customer: result.customer });
});

router.post('/:id/redeem', async (req, res) => {
  const customer = await findCustomer(req);
  const result = await redeemReward(req.tenant, customer._id, toObjectId(req.body.rewardId), req.user._id);
  res.json({ customer: result.customer, redemption: result.redemption });
});

router.post('/redemptions/:rid/cancel', ownerOnly, async (req, res) => {
  const result = await cancelRedemption(req.tenant, toObjectId(req.params.rid), req.user._id);
  res.json(result);
});

export default router;
