// Polar webhooks. Mounted with express.raw() so the signature can be checked on the exact bytes.
import crypto from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { Message, Tenant, WebhookEvent } from '../models/index.js';
import { metaError } from '../services/messaging.js';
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

// ---------- WhatsApp (Meta) delivery status ----------
// Meta checks the URL once with a GET and the verify token we chose.
router.get('/whatsapp', (req, res) => {
  const ok = req.query['hub.mode'] === 'subscribe' && config.meta.verifyToken && req.query['hub.verify_token'] === config.meta.verifyToken;
  if (!ok) return res.sendStatus(403);
  res.type('text/plain').send(String(req.query['hub.challenge'] || ''));
});

// Order of delivery states: a late "delivered" must never overwrite "read".
const STATUS_RANK = { sent: 1, delivered: 2, read: 3 };

function validMetaSignature(raw, header) {
  if (!config.meta.appSecret) return !config.isProd; // allowed without a secret only in development
  if (!header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', config.meta.appSecret).update(raw).digest('hex');
  const given = header.slice(7);
  return given.length === expected.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

router.post('/whatsapp', async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!validMetaSignature(raw, req.headers['x-hub-signature-256'])) return res.status(403).json({ error: 'Invalid signature' });

  let body;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Bad JSON' });
  }
  let updated = 0;
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      for (const st of change.value?.statuses || []) {
        if (!st.id) continue;
        const at = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date();
        if (st.status === 'failed') {
          const r = await Message.updateOne(
            { providerId: st.id, provider: 'meta' },
            { $set: { status: 'failed', error: metaError(st.errors?.[0]) || 'Not delivered', statusAt: at } },
          );
          updated += r.modifiedCount;
        } else if (STATUS_RANK[st.status]) {
          // Only move forward: sent -> delivered -> read
          const lower = Object.keys(STATUS_RANK).filter((k) => STATUS_RANK[k] < STATUS_RANK[st.status]);
          const r = await Message.updateOne(
            { providerId: st.id, provider: 'meta', status: { $in: lower } },
            { $set: { status: st.status, statusAt: at } },
          );
          updated += r.modifiedCount;
        }
      }
    }
  }
  res.json({ ok: true, updated });
});

export default router;
