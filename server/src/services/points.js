// Core loyalty logic. Every change to points goes through creditPoints / debitPoints,
// inside a MongoDB transaction, so the batches, the ledger and the balance never disagree.
import crypto from 'node:crypto';
import { withTxn } from '../db.js';
import {
  Campaign,
  Customer,
  PointBatch,
  Redemption,
  Reward,
  Transaction,
} from '../models/index.js';
import { HttpError, badRequest, notFound } from '../utils/http.js';
import { notify } from './messaging.js';

// ---------- tiers ----------
export const sortedTiers = (tenant) => [...tenant.tiers].sort((a, b) => a.minPoints - b.minPoints);

export function tierFor(tenant, lifetimePoints) {
  const tiers = sortedTiers(tenant);
  let tier = tiers[0];
  for (const t of tiers) if (lifetimePoints >= t.minPoints) tier = t;
  return tier;
}

export const tierRank = (tenant, name) => sortedTiers(tenant).findIndex((t) => t.name === name);

export function tierProgress(tenant, customer) {
  const tiers = sortedTiers(tenant);
  const idx = Math.max(0, tiers.findIndex((t) => t.name === customer.tier));
  const current = tiers[idx];
  const next = tiers[idx + 1] || null;
  if (!next) return { current, next: null, needed: 0, percent: 100 };
  const span = next.minPoints - current.minPoints;
  const done = customer.lifetimePoints - current.minPoints;
  return {
    current,
    next,
    needed: Math.max(0, next.minPoints - customer.lifetimePoints),
    percent: Math.min(100, Math.max(0, Math.round((done / span) * 100))),
  };
}

// Recalculates every customer's tier after the tier editor changes the thresholds.
export async function recalcAllTiers(tenant) {
  const tiers = sortedTiers(tenant);
  await Customer.updateMany({ tenantId: tenant._id }, { $set: { tier: tiers[0].name } });
  for (const t of tiers.slice(1)) {
    await Customer.updateMany(
      { tenantId: tenant._id, lifetimePoints: { $gte: t.minPoints } },
      { $set: { tier: t.name } },
    );
  }
}

// ---------- campaigns ----------
export async function activeMultiplierCampaign(tenantId, tierName, session) {
  const now = new Date();
  return Campaign.findOne({
    tenantId,
    type: 'multiplier',
    status: 'active',
    startsAt: { $lte: now },
    $and: [
      { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
      { $or: [{ targetTier: null }, { targetTier: tierName }] },
    ],
  })
    .sort({ multiplier: -1 })
    .session(session || null);
}

// ---------- low level (call inside withTxn) ----------
export async function creditPoints(
  session,
  { tenant, customerId, points, source, amountLkr = null, multiplier = null, staffUserId = null, note = '', campaignId = null, countLifetime = true },
) {
  points = Math.floor(points);
  if (points <= 0) throw badRequest('Points must be more than 0');
  const now = new Date();

  await PointBatch.create(
    [{
      tenantId: tenant._id,
      customerId,
      points,
      remaining: points,
      source,
      earnedAt: now,
      expiresAt: new Date(now.getTime() + tenant.settings.expiryDays * 864e5),
    }],
    { session },
  );

  const type = source === 'adjust' ? 'adjust' : source === 'reverse' ? 'reverse' : 'earn';
  await Transaction.create(
    [{ tenantId: tenant._id, customerId, type, source, points, amountLkr, multiplier, staffUserId, note, campaignId }],
    { session },
  );

  const inc = { pointsBalance: points };
  if (countLifetime) inc.lifetimePoints = points;
  const customer = await Customer.findOneAndUpdate(
    { _id: customerId, tenantId: tenant._id },
    { $inc: inc },
    { new: true, session },
  );
  if (!customer) throw notFound('Customer not found');

  // Automatic tier upgrade
  const newTier = tierFor(tenant, customer.lifetimePoints);
  let upgradedTo = null;
  if (newTier.name !== customer.tier) {
    if (tierRank(tenant, newTier.name) > tierRank(tenant, customer.tier)) upgradedTo = newTier;
    customer.tier = newTier.name;
    await customer.save({ session });
  }
  return { customer, points, upgradedTo };
}

// Spends points from the batches that expire first ("oldest points used first").
export async function debitPoints(
  session,
  { tenant, customerId, points, type, rewardId = null, staffUserId = null, note = '' },
) {
  points = Math.floor(points);
  if (points <= 0) throw badRequest('Points must be more than 0');
  const now = new Date();

  const customer = await Customer.findOneAndUpdate(
    { _id: customerId, tenantId: tenant._id, pointsBalance: { $gte: points } },
    { $inc: { pointsBalance: -points } },
    { new: true, session },
  );
  if (!customer) {
    const exists = await Customer.exists({ _id: customerId, tenantId: tenant._id }).session(session);
    throw exists ? badRequest('Not enough points') : notFound('Customer not found');
  }

  let left = points;
  const batches = await PointBatch.find({
    tenantId: tenant._id,
    customerId,
    remaining: { $gt: 0 },
    expiresAt: { $gt: now },
  })
    .sort({ expiresAt: 1 })
    .session(session);
  for (const b of batches) {
    const take = Math.min(b.remaining, left);
    b.remaining -= take;
    left -= take;
    await b.save({ session });
    if (left === 0) break;
  }
  if (left > 0) throw badRequest('Not enough points (some points have expired)');

  await Transaction.create(
    [{ tenantId: tenant._id, customerId, type, points: -points, rewardId, staffUserId, note }],
    { session },
  );
  return { customer, points };
}

// ---------- notifications after commit ----------
function afterEarn(tenant, result, template = 'earned') {
  const { customer, points, upgradedTo } = result;
  notify(tenant, customer, template, { points, balance: customer.pointsBalance });
  if (upgradedTo) notify(tenant, customer, 'upgrade', { tier: upgradedTo.name, multiplier: upgradedTo.multiplier });
}

// ---------- business operations ----------
export async function recordPurchase(tenant, customerId, amountLkr, staffUserId) {
  if (!(amountLkr > 0) || amountLkr > 10_000_000) throw badRequest('Enter a valid purchase amount');
  const result = await withTxn(async (session) => {
    const customer = await Customer.findOne({ _id: customerId, tenantId: tenant._id }).session(session);
    if (!customer) throw notFound('Customer not found');
    const base = Math.floor(amountLkr / tenant.settings.lkrPerPoint);
    const tier = tenant.tiers.find((t) => t.name === customer.tier);
    const tierMult = tier ? tier.multiplier : 1;
    const campaign = await activeMultiplierCampaign(tenant._id, customer.tier, session);
    const campMult = campaign ? campaign.multiplier : 1;
    const multiplier = Math.round(tierMult * campMult * 100) / 100;
    const points = Math.floor(base * multiplier);
    if (points <= 0) {
      throw badRequest(`Purchases under LKR ${tenant.settings.lkrPerPoint} do not earn points`);
    }
    const note = campaign ? `${campaign.name} (${campMult}×)` : '';
    return {
      ...(await creditPoints(session, {
        tenant, customerId, points, source: 'purchase', amountLkr, multiplier, staffUserId, note,
        campaignId: campaign?._id || null,
      })),
      base,
      multiplier,
      campaign: campaign ? { name: campaign.name, multiplier: campMult } : null,
    };
  });
  afterEarn(tenant, result);
  return result;
}

export async function addFixedPoints(tenant, customerId, points, source, extra = {}) {
  const result = await withTxn((session) =>
    creditPoints(session, { tenant, customerId, points, source, ...extra }),
  );
  return result;
}

export async function adjustPoints(tenant, customerId, points, note, staffUserId) {
  if (!Number.isInteger(points) || points === 0) throw badRequest('Enter a whole number of points (not 0)');
  if (points > 0) {
    const result = await withTxn((session) =>
      creditPoints(session, { tenant, customerId, points, source: 'adjust', note, staffUserId }),
    );
    if (result.upgradedTo) notify(tenant, result.customer, 'upgrade', { tier: result.upgradedTo.name, multiplier: result.upgradedTo.multiplier });
    return result;
  }
  return withTxn((session) =>
    debitPoints(session, { tenant, customerId, points: -points, type: 'adjust', note, staffUserId }),
  );
}

export async function redeemReward(tenant, customerId, rewardId, staffUserId) {
  const result = await withTxn(async (session) => {
    const customer = await Customer.findOne({ _id: customerId, tenantId: tenant._id }).session(session);
    if (!customer) throw notFound('Customer not found');
    const reward = await Reward.findOne({ _id: rewardId, tenantId: tenant._id }).session(session);
    if (!reward || !reward.active) throw notFound('This reward is not available');
    if (reward.minTier && tierRank(tenant, customer.tier) < tierRank(tenant, reward.minTier)) {
      throw badRequest(`This reward is only for ${reward.minTier} members and above`);
    }
    if (customer.pointsBalance < reward.pointsCost) {
      throw badRequest(`Not enough points: needs ${reward.pointsCost}, has ${customer.pointsBalance}`);
    }
    if (reward.stock != null) {
      const updated = await Reward.findOneAndUpdate(
        { _id: reward._id, stock: { $gt: 0 } },
        { $inc: { stock: -1 } },
        { session },
      );
      if (!updated) throw badRequest('Sorry, this reward is out of stock');
    }
    const debit = await debitPoints(session, {
      tenant, customerId, points: reward.pointsCost, type: 'redeem', rewardId: reward._id, staffUserId,
      note: reward.name,
    });
    const [redemption] = await Redemption.create(
      [{
        tenantId: tenant._id, customerId, rewardId: reward._id, rewardName: reward.name,
        pointsSpent: reward.pointsCost, staffUserId,
      }],
      { session },
    );
    return { customer: debit.customer, reward, redemption };
  });
  notify(tenant, result.customer, 'redeemed', {
    reward: result.reward.name, points: result.reward.pointsCost, balance: result.customer.pointsBalance,
  });
  return result;
}

export async function cancelRedemption(tenant, redemptionId, staffUserId) {
  return withTxn(async (session) => {
    const redemption = await Redemption.findOneAndUpdate(
      { _id: redemptionId, tenantId: tenant._id, status: 'completed' },
      { $set: { status: 'cancelled' } },
      { new: true, session },
    );
    if (!redemption) throw notFound('Redemption not found or already cancelled');
    await Reward.updateOne(
      { _id: redemption.rewardId, tenantId: tenant._id, stock: { $ne: null } },
      { $inc: { stock: 1 } },
      { session },
    );
    const credit = await creditPoints(session, {
      tenant, customerId: redemption.customerId, points: redemption.pointsSpent, source: 'reverse',
      staffUserId, note: `Cancelled: ${redemption.rewardName}`, countLifetime: false,
    });
    return { redemption, customer: credit.customer };
  });
}

// ---------- lucky spin ----------
const SPIN_PRIZES = [
  { points: 5, weight: 30 },
  { points: 10, weight: 28 },
  { points: 20, weight: 20 },
  { points: 30, weight: 12 },
  { points: 50, weight: 7 },
  { points: 100, weight: 3 },
];

export function newSpinToken() {
  return { token: crypto.randomBytes(16).toString('base64url'), expiresAt: new Date(Date.now() + 15 * 60_000) };
}

export function pickSpinPrize() {
  const total = SPIN_PRIZES.reduce((s, p) => s + p.weight, 0);
  let r = crypto.randomInt(total);
  for (const p of SPIN_PRIZES) {
    if (r < p.weight) return p.points;
    r -= p.weight;
  }
  return 5;
}

// ---------- expiring soon ----------
export async function expiringSoon(tenantId, customerId, days = 30) {
  const now = new Date();
  const [row] = await PointBatch.aggregate([
    {
      $match: {
        tenantId, customerId, remaining: { $gt: 0 },
        expiresAt: { $gt: now, $lte: new Date(now.getTime() + days * 864e5) },
      },
    },
    { $group: { _id: null, points: { $sum: '$remaining' }, firstDate: { $min: '$expiresAt' } } },
  ]);
  return row ? { points: row.points, date: row.firstDate } : { points: 0, date: null };
}

export { HttpError };
