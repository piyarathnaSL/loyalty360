// Scheduled jobs: nightly expiry + birthdays (00:05 Sri Lanka time) and
// campaign start/end checks every minute.
import cron from 'node-cron';
import { config } from '../config.js';
import { withTxn } from '../db.js';
import { Campaign, Customer, PointBatch, Tenant, Transaction } from '../models/index.js';
import { localParts } from '../utils/dates.js';
import { notify } from './messaging.js';
import { creditPoints } from './points.js';

const fmtDate = (d) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: config.timezone });

async function tenantMap(ids) {
  const tenants = await Tenant.find({ _id: { $in: ids }, planStatus: 'active' });
  return new Map(tenants.map((t) => [String(t._id), t]));
}

// 1. Expire what is left of batches past their expiry date.
export async function expirePoints(tenantId) {
  const match = { remaining: { $gt: 0 }, expiresAt: { $lte: new Date() } };
  if (tenantId) match.tenantId = tenantId;
  const groups = await PointBatch.aggregate([
    { $match: match },
    {
      $group: {
        _id: { tenantId: '$tenantId', customerId: '$customerId' },
        points: { $sum: '$remaining' },
        batchIds: { $push: '$_id' },
      },
    },
  ]);
  let expiredPoints = 0;
  for (const g of groups) {
    await withTxn(async (session) => {
      await PointBatch.updateMany({ _id: { $in: g.batchIds } }, { $set: { remaining: 0 } }, { session });
      // pipeline update keeps the balance from going below 0
      await Customer.updateOne(
        { _id: g._id.customerId, tenantId: g._id.tenantId },
        [{ $set: { pointsBalance: { $max: [0, { $subtract: ['$pointsBalance', g.points] }] } } }],
        { session },
      );
      await Transaction.create(
        [{ tenantId: g._id.tenantId, customerId: g._id.customerId, type: 'expire', points: -g.points, note: 'Points expired' }],
        { session },
      );
    });
    expiredPoints += g.points;
  }
  return { customers: groups.length, points: expiredPoints };
}

// 2. Warn customers 7 days before points expire (once per batch).
export async function warnExpiring(tenantId) {
  const now = new Date();
  const match = { remaining: { $gt: 0 }, warned: false, expiresAt: { $gt: now, $lte: new Date(now.getTime() + 7 * 864e5) } };
  if (tenantId) match.tenantId = tenantId;
  const groups = await PointBatch.aggregate([
    { $match: match },
    {
      $group: {
        _id: { tenantId: '$tenantId', customerId: '$customerId' },
        points: { $sum: '$remaining' },
        date: { $min: '$expiresAt' },
        batchIds: { $push: '$_id' },
      },
    },
  ]);
  const tenants = await tenantMap([...new Set(groups.map((g) => String(g._id.tenantId)))]);
  for (const g of groups) {
    await PointBatch.updateMany({ _id: { $in: g.batchIds } }, { $set: { warned: true } });
    const tenant = tenants.get(String(g._id.tenantId));
    const customer = await Customer.findById(g._id.customerId);
    if (tenant && customer) await notify(tenant, customer, 'expiry', { points: g.points, date: fmtDate(g.date) });
  }
  return { customers: groups.length };
}

// 3. Birthday bonus, once per year.
export async function birthdayBonuses(tenantId) {
  const { year, month, day } = localParts();
  const filter = { 'birthday.month': month, 'birthday.day': day, lastBirthdayYear: { $ne: year } };
  if (tenantId) filter.tenantId = tenantId;
  const customers = await Customer.find(filter);
  const tenants = await tenantMap([...new Set(customers.map((c) => String(c.tenantId)))]);
  let count = 0;
  for (const c of customers) {
    const tenant = tenants.get(String(c.tenantId));
    if (!tenant) continue;
    const bonus = tenant.settings.birthdayBonus;
    const claimed = await Customer.updateOne(
      { _id: c._id, lastBirthdayYear: { $ne: year } },
      { $set: { lastBirthdayYear: year } },
    );
    if (!claimed.modifiedCount) continue;
    if (bonus > 0) {
      const result = await withTxn((session) =>
        creditPoints(session, { tenant, customerId: c._id, points: bonus, source: 'birthday', note: 'Birthday bonus' }),
      );
      await notify(tenant, result.customer, 'birthday', { points: bonus });
    }
    count++;
  }
  return { customers: count };
}

export async function runDailyJobs(tenantId = null) {
  const started = Date.now();
  const expired = await expirePoints(tenantId);
  const warned = await warnExpiring(tenantId);
  const birthdays = await birthdayBonuses(tenantId);
  const campaigns = await refreshCampaigns(tenantId);
  return { expired, warned, birthdays, campaigns, ms: Date.now() - started };
}

// ---------- campaigns ----------
const campaignTarget = (c) => ({ tenantId: c.tenantId, ...(c.targetTier ? { tier: c.targetTier } : {}) });

export function campaignText(c) {
  if (c.message) return c.message;
  if (c.type === 'bonus') return `${c.name}: we've added ${c.bonusPoints} bonus points to your card!`;
  const until = c.endsAt ? ` until ${fmtDate(c.endsAt)}` : '';
  return `${c.name}: earn ${c.multiplier}× points on every purchase${until}!`;
}

// One-time bonus drop. The bonusDelivered flag is claimed atomically so it can only run once.
export async function deliverBonus(campaign) {
  const claimed = await Campaign.findOneAndUpdate(
    { _id: campaign._id, type: 'bonus', bonusDelivered: false },
    { $set: { bonusDelivered: true } },
    { new: true },
  );
  if (!claimed) return 0;
  const tenant = await Tenant.findById(claimed.tenantId);
  if (!tenant) return 0;
  const customers = await Customer.find(campaignTarget(claimed)).select('_id');
  let delivered = 0;
  for (const { _id } of customers) {
    const result = await withTxn((session) =>
      creditPoints(session, {
        tenant, customerId: _id, points: claimed.bonusPoints, source: 'campaign', campaignId: claimed._id, note: claimed.name,
      }),
    );
    notify(tenant, result.customer, 'campaign', { text: campaignText(claimed) });
    delivered++;
  }
  await Campaign.updateOne({ _id: claimed._id }, { $set: { deliveredCount: delivered, announcedAt: new Date() } });
  return delivered;
}

export async function announceCampaign(campaign) {
  const tenant = await Tenant.findById(campaign.tenantId);
  const customers = await Customer.find({ ...campaignTarget(campaign), optIn: true });
  let sent = 0;
  for (const c of customers) {
    const msg = await notify(tenant, c, 'campaign', { text: campaignText(campaign) });
    if (msg && msg.status !== 'skipped') sent++;
  }
  await Campaign.updateOne({ _id: campaign._id }, { $set: { announcedAt: new Date() } });
  return { sent, total: customers.length };
}

export async function refreshCampaigns(tenantId = null) {
  const now = new Date();
  const base = tenantId ? { tenantId } : {};
  const ended = await Campaign.updateMany(
    { ...base, status: { $in: ['scheduled', 'active', 'paused'] }, endsAt: { $ne: null, $lte: now } },
    { $set: { status: 'ended' } },
  );
  const due = await Campaign.find({ ...base, status: 'scheduled', startsAt: { $lte: now } });
  for (const c of due) {
    await Campaign.updateOne({ _id: c._id, status: 'scheduled' }, { $set: { status: 'active' } });
    if (c.type === 'bonus') await deliverBonus(c);
  }
  return { started: due.length, ended: ended.modifiedCount };
}

export function startScheduler() {
  cron.schedule('5 0 * * *', () => {
    runDailyJobs()
      .then((r) => console.log('Daily jobs done', JSON.stringify(r)))
      .catch((e) => console.error('Daily jobs failed', e));
  }, { timezone: config.timezone });
  cron.schedule('* * * * *', () => {
    refreshCampaigns().catch((e) => console.error('Campaign check failed', e));
  });
  console.log('Scheduler on: daily jobs at 00:05 Asia/Colombo, campaigns every minute');
}
