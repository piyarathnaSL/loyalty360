// Subscription plans paid through Polar (sandbox).
import crypto from 'node:crypto';
import { Router } from 'express';
import { PLANS, PLAN_ORDER, polarConfigured } from '../config.js';
import { Customer, Payment, User } from '../models/index.js';
import { planOf, tenantView } from '../services/limits.js';
import {
  applyPaidPlan,
  changeSubscriptionProduct,
  createCheckout,
  getCheckout,
  planForProduct,
  revokeSubscription,
} from '../services/polar.js';
import { monthKey } from '../utils/dates.js';
import { badRequest, forbidden } from '../utils/http.js';

const router = Router();

const readPlan = (v) => {
  if (!PLANS[v]) throw badRequest('Unknown plan');
  return v;
};

router.get('/', async (req, res) => {
  const t = req.tenant;
  const month = monthKey();
  const [customers, staff, payments] = await Promise.all([
    Customer.countDocuments({ tenantId: t._id }),
    User.countDocuments({ tenantId: t._id, role: 'staff' }),
    Payment.find({ tenantId: t._id }).sort({ createdAt: -1 }).limit(24),
  ]);
  res.json({
    tenant: tenantView(t),
    plans: PLAN_ORDER.map((k) => PLANS[k]),
    usage: { customers, staff, messages: t.usage.month === month ? t.usage.messagesSent : 0 },
    limits: planOf(t),
    payments,
    polarMode: polarConfigured() ? 'sandbox' : 'demo',
    hasSubscription: Boolean(t.polar.subscriptionId),
  });
});

// Start a Polar checkout (new paid subscription)
router.post('/checkout', async (req, res) => {
  const plan = readPlan(req.body.plan);
  if (plan === 'free') throw badRequest('The Free plan needs no payment');
  if (!polarConfigured()) return res.json({ demo: true, plan });
  const checkout = await createCheckout({ tenant: req.tenant, user: req.user, plan });
  res.json(checkout);
});

// The success page calls this, so the plan updates even before the webhook arrives
// (webhooks can't reach localhost).
router.get('/confirm', async (req, res) => {
  const id = String(req.query.checkout_id || '');
  if (!id || !polarConfigured()) throw badRequest('Missing checkout');
  const checkout = await getCheckout(id);
  if (checkout.metadata?.tenantId !== String(req.tenantId)) throw forbidden('This checkout belongs to another business');
  if (checkout.status !== 'succeeded') return res.json({ status: checkout.status });
  const plan = checkout.metadata?.plan || planForProduct(checkout.product_id);
  const tenant = await applyPaidPlan({
    tenantId: req.tenantId,
    plan,
    reference: checkout.id,
    amount: checkout.total_amount ?? checkout.amount,
    currency: checkout.currency,
    subscriptionId: checkout.subscription_id || null,
    customerId: checkout.customer_id || null,
  });
  res.json({ status: 'succeeded', tenant: tenant && tenantView(tenant) });
});

// Demo checkout (only when Polar keys are not set): simulates a sandbox payment
router.post('/demo-pay', async (req, res) => {
  if (polarConfigured()) throw badRequest('Polar is configured; use the real sandbox checkout');
  const plan = readPlan(req.body.plan);
  const card = String(req.body.card || '').replace(/\s/g, '');
  if (card !== '4242424242424242') throw badRequest('Use the test card 4242 4242 4242 4242');
  const tenant = await applyPaidPlan({
    tenantId: req.tenantId,
    plan,
    reference: `demo_${crypto.randomUUID()}`,
    source: 'demo',
  });
  res.json({ status: 'succeeded', tenant: tenantView(tenant) });
});

// Change plan when a subscription already exists (upgrade/downgrade), or go back to Free
router.post('/change', async (req, res) => {
  const plan = readPlan(req.body.plan);
  const t = req.tenant;
  if (plan === t.plan) throw badRequest('You are already on this plan');

  if (plan === 'free') {
    if (polarConfigured() && t.polar.subscriptionId) await revokeSubscription(t.polar.subscriptionId);
    t.plan = 'free';
    t.renewsAt = null;
    t.cancelAtPeriodEnd = false;
    t.polar.subscriptionId = null;
    await t.save();
    return res.json({ status: 'changed', tenant: tenantView(t) });
  }

  if (polarConfigured()) {
    if (!t.polar.subscriptionId) throw badRequest('Start a checkout first');
    await changeSubscriptionProduct(t.polar.subscriptionId, plan);
  } else if (PLAN_ORDER.indexOf(plan) > PLAN_ORDER.indexOf(t.plan)) {
    return res.json({ demo: true, plan }); // demo upgrades still go through the test card
  }
  t.plan = plan;
  await t.save();
  res.json({ status: 'changed', tenant: tenantView(t) });
});

export default router;
