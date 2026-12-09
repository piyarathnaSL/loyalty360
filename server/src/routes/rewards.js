import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { Redemption, Reward } from '../models/index.js';
import { badRequest, notFound, requireString, toInt, toObjectId } from '../utils/http.js';

const router = Router();

function readReward(body, tenant, { partial = false } = {}) {
  const out = {};
  const has = (k) => !partial || body[k] !== undefined;
  if (has('name')) out.name = requireString(body.name, 'Reward name', { max: 60 });
  if (body.description !== undefined) out.description = String(body.description || '').trim().slice(0, 200);
  if (body.icon !== undefined) out.icon = String(body.icon || 'gift').slice(0, 30);
  if (has('pointsCost')) out.pointsCost = toInt(body.pointsCost, { min: 1, max: 1_000_000, field: 'Points cost' });
  if (body.stock !== undefined) {
    out.stock = body.stock === null || body.stock === '' ? null : toInt(body.stock, { min: 0, max: 1_000_000, field: 'Stock' });
  }
  if (body.minTier !== undefined) {
    const tier = body.minTier || null;
    if (tier && !tenant.tiers.some((t) => t.name === tier)) throw badRequest('Unknown tier');
    out.minTier = tier;
  }
  if (body.active !== undefined) out.active = Boolean(body.active);
  return out;
}

router.get('/', async (req, res) => {
  const [rewards, counts] = await Promise.all([
    Reward.find({ tenantId: req.tenantId }).sort({ active: -1, pointsCost: 1 }),
    Redemption.aggregate([
      { $match: { tenantId: req.tenantId, status: 'completed' } },
      { $group: { _id: '$rewardId', count: { $sum: 1 } } },
    ]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json(rewards.map((r) => ({ ...r.toObject(), redeemedCount: byId.get(String(r._id)) || 0 })));
});

router.post('/', requireRole('owner'), async (req, res) => {
  const reward = await Reward.create({ ...readReward(req.body, req.tenant), tenantId: req.tenantId });
  res.status(201).json(reward);
});

router.patch('/:id', requireRole('owner'), async (req, res) => {
  const reward = await Reward.findOneAndUpdate(
    { _id: toObjectId(req.params.id), tenantId: req.tenantId },
    { $set: readReward(req.body, req.tenant, { partial: true }) },
    { new: true, runValidators: true },
  );
  if (!reward) throw notFound('Reward not found');
  res.json(reward);
});

router.delete('/:id', requireRole('owner'), async (req, res) => {
  const result = await Reward.deleteOne({ _id: toObjectId(req.params.id), tenantId: req.tenantId });
  if (!result.deletedCount) throw notFound('Reward not found');
  res.json({ ok: true });
});

export default router;
