// Polar webhooks. Mounted with express.raw() so the signature can be checked on the exact bytes.
import { Router } from 'express';
import { Tenant, WebhookEvent } from '../models/index.js';
import { applyPaidPlan, planForProduct, verifyWebhook } from '../services/polar.js';

const router = Router();

async function findTenant(data) {
  const tenantId = data.metadata?.tenantId || data.customer?.external_id;
  if (tenantId && /^[a-f0-9]{24}$/i.test(tenantId)) {
    const t = await Tenant.findById(tenantId);
    if (t) return t;
  }
  const subId = data.subscription_id || (data.object === 'subscription' ? data.id : null) || data.id;
  if (subId) {
    const t = await Tenant.findOne({ 'polar.subscriptionId': subId });
    if (t) return t;
  }
  if (data.customer_id) return Tenant.findOne({ 'polar.customerId': data.customer_id });
  return null;
}

router.post('/polar', async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!verifyWebhook(raw, req.headers)) return res.status(403).json({ error: 'Invalid signature' });

  const event = JSON.parse(raw);
  const eventId = req.headers['webhook-id'];
  try {
    await WebhookEvent.create({ eventId, type: event.type });
  } catch (err) {
    if (err.code === 11000) return res.status(202).json({ duplicate: true });
    throw err;
  }

  const data = event.data || {};
  const tenant = await findTenant(data);
  if (!tenant) return res.status(202).json({ ignored: 'tenant not found' });

  switch (event.type) {
    case 'order.paid':
    case 'order.created': {
      if (event.type === 'order.created' && data.status && data.status !== 'paid') break;
      const plan = data.metadata?.plan || planForProduct(data.product_id || data.product?.id);
      await applyPaidPlan({
        tenantId: tenant._id,
        plan,
        reference: data.checkout_id || data.id,
        orderId: data.id,
        amount: data.total_amount ?? data.amount,
        currency: data.currency,
        subscriptionId: data.subscription_id,
        customerId: data.customer_id,
        renewsAt: data.subscription?.current_period_end,
      });
      break;
    }
    case 'subscription.created':
    case 'subscription.active':
    case 'subscription.updated': {
      tenant.polar.subscriptionId = data.id;
      if (data.customer_id) tenant.polar.customerId = data.customer_id;
      if (data.current_period_end) tenant.renewsAt = new Date(data.current_period_end);
      tenant.cancelAtPeriodEnd = Boolean(data.cancel_at_period_end);
      const plan = planForProduct(data.product_id || data.product?.id);
      if (plan && data.status === 'active') tenant.plan = plan;
      await tenant.save();
      break;
    }
    case 'subscription.canceled':
      tenant.cancelAtPeriodEnd = true;
      await tenant.save();
      break;
    case 'subscription.revoked':
      tenant.plan = 'free';
      tenant.polar.subscriptionId = null;
      tenant.renewsAt = null;
      tenant.cancelAtPeriodEnd = false;
      await tenant.save();
      break;
    default:
      break;
  }
  res.status(202).json({ ok: true });
});

export default router;
