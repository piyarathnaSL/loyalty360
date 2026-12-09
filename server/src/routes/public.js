// Customer pages, no login needed. Rate limited.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { Customer, Review, Reward, Tenant, Transaction } from '../models/index.js';
import { notify } from '../services/messaging.js';
import {
  addFixedPoints,
  expiringSoon,
  newSpinToken,
  pickSpinPrize,
  tierProgress,
  tierRank,
} from '../services/points.js';
import { HttpError, badRequest, notFound, requireString } from '../utils/http.js';
import { normalizePhone } from '../utils/phone.js';
import { createCustomerWithWelcome } from './customers.js';

const router = Router();

const limiter = (limit) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many tries. Please wait a minute and try again.' },
  });

const publicTenant = (t) => ({
  name: t.name,
  slug: t.slug,
  branding: t.branding,
  luckySpin: t.settings.luckySpin,
  checkinPoints: t.settings.checkinPoints,
  welcomeBonus: t.settings.welcomeBonus,
  tiers: [...t.tiers].sort((a, b) => a.minPoints - b.minPoints),
  address: t.address,
  geofence: t.geofence?.enabled && t.location ? { radiusM: t.geofence.radiusM } : null,
});

const fmtDistance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`);

// Geofence: with $geoNear MongoDB works out how far the phone is from the store
async function assertAtStore(tenant, body) {
  if (!tenant.geofence?.enabled || !tenant.location) return;
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    const err = new HttpError(400, 'Please allow location access so we can check you are at the store.');
    err.code = 'LOCATION_REQUIRED';
    throw err;
  }
  const [hit] = await Tenant.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceM',
        spherical: true,
        query: { _id: tenant._id },
      },
    },
    { $project: { distanceM: 1 } },
  ]);
  const allowed = tenant.geofence.radiusM + Math.min(Number(body.accuracy) || 0, 150);
  if (!hit || hit.distanceM > allowed) {
    throw new HttpError(403, `You need to be at ${tenant.name} to check in. You are about ${fmtDistance(hit?.distanceM ?? 0)} away.`);
  }
}

// Stores near a point, nearest first ($geoNear on the 2dsphere index)
// Reviews that business owners allowed us to show and the admin chose to feature
router.get('/testimonials', limiter(60), async (_req, res) => {
  const items = await Review.aggregate([
    { $match: { featured: true, publicOk: true } },
    { $sort: { updatedAt: -1 } },
    { $limit: 6 },
    { $lookup: { from: 'tenants', localField: 'tenantId', foreignField: '_id', as: 't', pipeline: [{ $project: { name: 1, branding: 1 } }] } },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u', pipeline: [{ $project: { name: 1 } }] } },
    {
      $project: {
        _id: 1, rating: 1, liked: 1,
        business: { $first: '$t.name' },
        branding: { $first: '$t.branding' },
        owner: { $first: { $split: [{ $first: '$u.name' }, ' '] } },
      },
    },
  ]);
  res.json({ items: items.filter((i) => i.liked) });
});

router.get('/nearby', limiter(30), async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw badRequest('Location needed');
  const km = Math.min(Math.max(Number(req.query.km) || 50, 1), 500);
  const stores = await Tenant.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [lng, lat] },
        distanceField: 'distanceM',
        maxDistance: km * 1000,
        spherical: true,
        query: { planStatus: 'active' },
      },
    },
    { $limit: 20 },
    { $project: { _id: 0, name: 1, slug: 1, branding: 1, address: 1, location: 1, distanceM: { $round: ['$distanceM', 0] } } },
  ]);
  res.json({ stores, km });
});

async function activeTenant(filter) {
  const tenant = await Tenant.findOne(filter);
  if (!tenant || tenant.planStatus !== 'active') throw notFound('Business not found');
  return tenant;
}

async function memberCard(tenant, customer) {
  const [rewards, recent, expiring] = await Promise.all([
    Reward.find({ tenantId: tenant._id, active: true }).sort({ pointsCost: 1 }),
    Transaction.find({ tenantId: tenant._id, customerId: customer._id }).sort({ createdAt: -1 }).limit(10)
      .select('type source points note createdAt'),
    expiringSoon(tenant._id, customer._id),
  ]);
  const rank = tierRank(tenant, customer.tier);
  return {
    name: customer.name.split(' ')[0],
    tier: customer.tier,
    points: customer.pointsBalance,
    lifetimePoints: customer.lifetimePoints,
    memberSince: customer.createdAt,
    progress: tierProgress(tenant, customer),
    expiring,
    recent,
    rewards: rewards.map((r) => ({
      _id: r._id,
      name: r.name,
      icon: r.icon,
      description: r.description,
      pointsCost: r.pointsCost,
      minTier: r.minTier,
      inStock: r.stock == null || r.stock > 0,
      canClaim:
        customer.pointsBalance >= r.pointsCost &&
        (r.stock == null || r.stock > 0) &&
        (!r.minTier || rank >= tierRank(tenant, r.minTier)),
    })),
  };
}

router.get('/business/:slug', limiter(60), async (req, res) => {
  const tenant = await activeTenant({ slug: String(req.params.slug).toLowerCase() });
  res.json(publicTenant(tenant));
});

// The points page needs the phone number AND the birthday (day + month), so knowing
// someone's number is not enough to see their points and history.
// Unknown number and wrong birthday give the same answer, so the page cannot be used
// to find out who is a member. 5 wrong birthdays lock that number for 15 minutes.
const LOOKUP_MAX_FAILS = 5;
const LOOKUP_LOCK_MS = 15 * 60_000;
const NO_MATCH =
  "We couldn't match that phone number and birthday. New here? Scan the QR code in store to join. " +
  'Joined without a birthday? Ask the staff to add it.';

router.post('/business/:slug/lookup', limiter(10), async (req, res) => {
  const tenant = await activeTenant({ slug: String(req.params.slug).toLowerCase() });
  const phone = normalizePhone(req.body.phone);
  if (!phone) throw badRequest('Enter a valid phone number');
  const month = Number(req.body.birthday?.month);
  const day = Number(req.body.birthday?.day);
  if (!(Number.isInteger(month) && month >= 1 && month <= 12 && Number.isInteger(day) && day >= 1 && day <= 31)) {
    throw badRequest('Enter your birthday (day and month)');
  }

  const customer = await Customer.findOne({ tenantId: tenant._id, phone });
  if (!customer) throw notFound(NO_MATCH);

  if (customer.lookupGuard?.lockedUntil && customer.lookupGuard.lockedUntil > new Date()) {
    throw new HttpError(429, 'Too many wrong tries for this number. Please try again in 15 minutes, or ask the staff.');
  }

  if (customer.birthday?.month !== month || customer.birthday?.day !== day) {
    // count the failure atomically, then lock the number once it reaches the limit
    const updated = await Customer.findOneAndUpdate(
      { _id: customer._id },
      { $inc: { 'lookupGuard.fails': 1 } },
      { new: true },
    );
    if (updated.lookupGuard.fails >= LOOKUP_MAX_FAILS) {
      await Customer.updateOne(
        { _id: customer._id },
        { $set: { 'lookupGuard.fails': 0, 'lookupGuard.lockedUntil': new Date(Date.now() + LOOKUP_LOCK_MS) } },
      );
    }
    throw notFound(NO_MATCH);
  }

  if (customer.lookupGuard?.fails || customer.lookupGuard?.lockedUntil) {
    await Customer.updateOne({ _id: customer._id }, { $set: { 'lookupGuard.fails': 0, 'lookupGuard.lockedUntil': null } });
  }
  res.json({ business: publicTenant(tenant), member: await memberCard(tenant, customer) });
});

router.get('/checkin/:token', limiter(60), async (req, res) => {
  const tenant = await activeTenant({ qrToken: String(req.params.token) });
  res.json(publicTenant(tenant));
});

router.post('/checkin/:token', limiter(10), async (req, res) => {
  const tenant = await activeTenant({ qrToken: String(req.params.token) });
  await assertAtStore(tenant, req.body);
  const phone = normalizePhone(req.body.phone);
  if (!phone) throw badRequest('Enter a valid phone number');
  let customer = await Customer.findOne({ tenantId: tenant._id, phone });
  let status;
  let points = 0;

  if (!customer) {
    // New member: needs a name, gets the welcome bonus
    if (!req.body.name) return res.json({ status: 'needs_name', business: publicTenant(tenant) });
    const name = requireString(req.body.name, 'Name', { max: 80 });
    let birthday = { month: null, day: null };
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(req.body.birthday || ''));
    if (m) birthday = { month: Number(m[1]), day: Number(m[2]) };
    try {
      customer = await createCustomerWithWelcome(tenant, {
        name, phone, birthday, optIn: req.body.optIn !== false,
      });
    } catch (err) {
      if (err.status === 403) throw new HttpError(403, 'Sorry, this business cannot take new members right now.');
      throw err;
    }
    customer.lastCheckinAt = new Date();
    status = 'joined';
    points = tenant.settings.welcomeBonus;
  } else {
    // Returning member: check-in points, at most once per cooldown
    const gapMs = tenant.settings.checkinCooldownHours * 3600_000;
    const now = new Date();
    const claimed = await Customer.findOneAndUpdate(
      {
        _id: customer._id,
        $or: [{ lastCheckinAt: null }, { lastCheckinAt: { $lte: new Date(now.getTime() - gapMs) } }],
      },
      { $set: { lastCheckinAt: now } },
      { new: true },
    );
    if (!claimed) {
      const nextAt = new Date(customer.lastCheckinAt.getTime() + gapMs);
      return res.status(429).json({
        error: `You already checked in. Come back after ${nextAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Colombo' })}.`,
        nextAt,
      });
    }
    points = tenant.settings.checkinPoints;
    if (points > 0) {
      const result = await addFixedPoints(tenant, customer._id, points, 'checkin', { note: 'QR check-in' });
      customer = result.customer;
      notify(tenant, customer, 'earned', { points, balance: customer.pointsBalance });
      if (result.upgradedTo) notify(tenant, customer, 'upgrade', { tier: result.upgradedTo.name, multiplier: result.upgradedTo.multiplier });
    }
    status = 'checked_in';
  }

  let spinToken = null;
  if (tenant.settings.luckySpin) {
    const spin = newSpinToken();
    customer = await Customer.findByIdAndUpdate(
      customer._id,
      { $set: { pendingSpin: spin, ...(status === 'joined' ? { lastCheckinAt: new Date() } : {}) } },
      { new: true },
    );
    spinToken = spin.token;
  } else if (status === 'joined') {
    await Customer.updateOne({ _id: customer._id }, { $set: { lastCheckinAt: new Date() } });
  }

  res.json({
    status,
    points,
    spinToken,
    business: publicTenant(tenant),
    member: await memberCard(tenant, customer),
  });
});

// Lucky Spin: the prize is decided here on the server; the token works once.
router.post('/spin', limiter(10), async (req, res) => {
  const token = String(req.body.token || '');
  if (!token) throw badRequest('Missing spin');
  const customer = await Customer.findOneAndUpdate(
    { 'pendingSpin.token': token, 'pendingSpin.expiresAt': { $gt: new Date() } },
    { $set: { pendingSpin: { token: null, expiresAt: null } } },
    { new: true },
  );
  if (!customer) throw badRequest('This spin has already been used or has expired');
  const tenant = await activeTenant({ _id: customer.tenantId });
  const prize = pickSpinPrize();
  const result = await addFixedPoints(tenant, customer._id, prize, 'spin', { note: 'Lucky Spin' });
  res.json({ prize, points: result.customer.pointsBalance, tier: result.customer.tier });
});

export default router;
