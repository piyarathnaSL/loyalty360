import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { Campaign, Transaction } from '../models/index.js';
import { announceCampaign, campaignText, deliverBonus, refreshCampaigns } from '../services/jobs.js';
import { badRequest, notFound, requireString, toInt, toObjectId } from '../utils/http.js';

const router = Router();

function parseDate(v, field) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw badRequest(`${field} is not a valid date`);
  return d;
}

router.get('/', async (req, res) => {
  await refreshCampaigns(req.tenantId);
  const [campaigns, earned] = await Promise.all([
    Campaign.find({ tenantId: req.tenantId }).sort({ createdAt: -1 }),
    Transaction.aggregate([
      { $match: { tenantId: req.tenantId, campaignId: { $ne: null } } },
      { $group: { _id: '$campaignId', points: { $sum: '$points' }, uses: { $sum: 1 } } },
    ]),
  ]);
  const byId = new Map(earned.map((e) => [String(e._id), e]));
  res.json(
    campaigns.map((c) => ({
      ...c.toObject(),
      text: campaignText(c),
      pointsGiven: byId.get(String(c._id))?.points || 0,
      uses: byId.get(String(c._id))?.uses || 0,
    })),
  );
});

router.post('/', async (req, res) => {
  const b = req.body;
  const type = b.type === 'bonus' ? 'bonus' : 'multiplier';
  const data = {
    tenantId: req.tenantId,
    name: requireString(b.name, 'Campaign name', { max: 60 }),
    type,
    message: String(b.message || '').trim().slice(0, 300),
    startsAt: parseDate(b.startsAt, 'Start') || new Date(),
    endsAt: parseDate(b.endsAt, 'End'),
    targetTier: b.targetTier || null,
  };
  if (data.targetTier && !req.tenant.tiers.some((t) => t.name === data.targetTier)) throw badRequest('Unknown tier');
  if (type === 'multiplier') {
    const m = Number(b.multiplier);
    if (!(m >= 1.5 && m <= 5)) throw badRequest('Multiplier must be between 1.5× and 5×');
    data.multiplier = Math.round(m * 100) / 100;
    if (data.endsAt && data.endsAt <= data.startsAt) throw badRequest('End must be after start');
  } else {
    data.bonusPoints = toInt(b.bonusPoints, { min: 1, max: 100_000, field: 'Bonus points' });
    data.endsAt = null;
  }
  data.status = data.startsAt <= new Date() ? 'active' : 'scheduled';

  const campaign = await Campaign.create(data);
  if (campaign.type === 'bonus' && campaign.status === 'active') await deliverBonus(campaign);
  res.status(201).json(await Campaign.findById(campaign._id));
});

async function findCampaign(req) {
  const c = await Campaign.findOne({ _id: toObjectId(req.params.id), tenantId: req.tenantId });
  if (!c) throw notFound('Campaign not found');
  return c;
}

router.post('/:id/pause', async (req, res) => {
  const c = await findCampaign(req);
  if (c.status !== 'active') throw badRequest('Only active campaigns can be paused');
  c.status = 'paused';
  res.json(await c.save());
});

router.post('/:id/resume', async (req, res) => {
  const c = await findCampaign(req);
  if (c.status !== 'paused') throw badRequest('Only paused campaigns can be resumed');
  c.status = c.startsAt > new Date() ? 'scheduled' : 'active';
  res.json(await c.save());
});

router.post('/:id/announce', async (req, res) => {
  const c = await findCampaign(req);
  if (c.status === 'ended') throw badRequest('This campaign has ended');
  res.json(await announceCampaign(c));
});

router.delete('/:id', requireRole('owner'), async (req, res) => {
  const c = await findCampaign(req);
  await c.deleteOne();
  res.json({ ok: true });
});

export default router;
