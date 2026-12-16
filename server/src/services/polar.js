// Polar (sandbox) payment gateway: checkout, subscription changes, webhooks.
// Without POLAR_ACCESS_TOKEN the app uses a built-in demo checkout instead.
import crypto from 'node:crypto';
import { config, PLANS } from '../config.js';
import { Payment, Tenant } from '../models/index.js';
import { HttpError } from '../utils/http.js';
import { daysFromNow } from '../utils/dates.js';

async function polarApi(method, path, body) {
  const res = await fetch(`${config.polar.apiBase}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.polar.accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(json.detail) ? json.detail.map((d) => d.msg).join(', ') : json.detail;
    throw new HttpError(502, `Polar: ${detail || json.error || res.statusText}`);
  }
  return json;
}

export function productFor(plan) {
  const id = config.polar.products[plan];
  if (!id) throw new HttpError(500, `POLAR_PRODUCT_${plan.toUpperCase()} is not set in server/.env`);
  return id;
}

export function planForProduct(productId) {
  return Object.entries(config.polar.products).find(([, id]) => id && id === productId)?.[0] || null;
}

export async function createCheckout({ tenant, user, plan }) {
  const checkout = await polarApi('POST', '/checkouts/', {
    products: [productFor(plan)],
    success_url: `${config.appUrl}/app/subscription?checkout_id={CHECKOUT_ID}`,
    customer_email: user.email,
    customer_name: tenant.name,
    external_customer_id: String(tenant._id),
    metadata: { tenantId: String(tenant._id), plan },
  });
  return { id: checkout.id, url: checkout.url };
}

export const getCheckout = (id) => polarApi('GET', `/checkouts/${encodeURIComponent(id)}`);

export const changeSubscriptionProduct = (subscriptionId, plan) =>
  polarApi('PATCH', `/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    product_id: productFor(plan),
    proration_behavior: 'prorate',
  });

export const revokeSubscription = (subscriptionId) =>
  polarApi('DELETE', `/subscriptions/${encodeURIComponent(subscriptionId)}`);

// Saves the payment (once, thanks to the unique reference) and switches the plan.
export async function applyPaidPlan({
  tenantId, plan, reference, orderId = null, amount, currency = 'lkr', subscriptionId, customerId, renewsAt, source = 'polar',
}) {
  if (!PLANS[plan] || plan === 'free') return null;
  const tenant = await Tenant.findById(tenantId);
  if (!tenant) return null;

  let isNew = true;
  try {
    await Payment.create({
      tenantId: tenant._id, reference, polarOrderId: orderId, plan,
      amount: amount ?? PLANS[plan].price * 100, currency, source,
    });
  } catch (err) {
    if (err.code !== 11000) throw err;
    isNew = false; // already recorded by the webhook or the success page
  }

  tenant.plan = plan;
  if (renewsAt) tenant.renewsAt = new Date(renewsAt);
  else if (isNew || !tenant.renewsAt) tenant.renewsAt = daysFromNow(30);
  tenant.cancelAtPeriodEnd = false;
  if (subscriptionId) tenant.polar.subscriptionId = subscriptionId;
  if (customerId) tenant.polar.customerId = customerId;
  await tenant.save();
  return tenant;
}

// Standard Webhooks signature check (what Polar uses).
export function verifyWebhook(rawBody, headers) {
  const secret = config.polar.webhookSecret;
  if (!secret) return false;
  const id = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const signatures = headers['webhook-signature'];
  if (!id || !timestamp || !signatures) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;

  // Two key formats are in use:
  // 1. Polar's SDK: the HMAC key is the secret's UTF-8 bytes, as shown in the dashboard.
  // 2. Standard Webhooks "whsec_<base64>": the key is the base64 part, decoded.
  // Accept a signature made with either key.
  const keys = [Buffer.from(secret, 'utf8')];
  if (secret.startsWith('whsec_')) keys.push(Buffer.from(secret.slice(6), 'base64'));
  const signed = `${id}.${timestamp}.${rawBody}`;
  const expected = keys.map((key) => crypto.createHmac('sha256', key).update(signed).digest());
  return signatures.split(' ').some((part) => {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) return false;
    const given = Buffer.from(sig, 'base64');
    return expected.some((e) => given.length === e.length && crypto.timingSafeEqual(given, e));
  });
}
