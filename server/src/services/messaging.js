// WhatsApp / SMS notifications.
// WhatsApp goes through Meta's WhatsApp Cloud API when its keys are set, otherwise Twilio.
// SMS goes through Twilio. "demo" mode (or no keys) logs the message without sending it.
import { config, providerFor } from '../config.js';
import { Message, Tenant } from '../models/index.js';
import { monthKey } from '../utils/dates.js';
import { planOf } from './limits.js';

const fmt = (n) => Number(n).toLocaleString('en-US');

const TEMPLATES = {
  welcome: (v) =>
    `Welcome to ${v.business}! You've joined our rewards club and got ${fmt(v.points)} bonus points. Check your points anytime: ${v.link}`,
  earned: (v) => `${v.business}: You earned ${fmt(v.points)} points. Your balance is now ${fmt(v.balance)} points.`,
  redeemed: (v) =>
    `${v.business}: You redeemed "${v.reward}" for ${fmt(v.points)} points. Remaining balance: ${fmt(v.balance)} points.`,
  upgrade: (v) =>
    `Congratulations! You're now a ${v.tier} member at ${v.business}. You earn ${v.multiplier}× points on every purchase.`,
  birthday: (v) => `Happy birthday from ${v.business}! We've added ${fmt(v.points)} bonus points to your card.`,
  expiry: (v) => `${v.business}: ${fmt(v.points)} of your points expire on ${v.date}. Visit us soon to use them!`,
  campaign: (v) => `${v.business}: ${v.text}`,
  test: (v) => `${v.business}: This is a test message from Loyalty360.`,
};

export const templateNames = Object.keys(TEMPLATES);

export const publicLink = (tenant) => `${config.appUrl}/p/${tenant.slug}`;

async function sendViaTwilio(channel, to, body) {
  const { accountSid, authToken, smsFrom, whatsappFrom } = config.twilio;
  const params = new URLSearchParams({
    To: channel === 'whatsapp' ? `whatsapp:${to}` : to,
    From: channel === 'whatsapp' ? whatsappFrom : smsFrom,
    Body: body,
  });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `Twilio error ${res.status}`);
  return json.sid;
}

// Meta WhatsApp Cloud API. Phone numbers go without the leading +.
// Free-form text only reaches people who messaged the business number in the last 24 hours;
// a pre-approved template (used for the test message) reaches registered phones at any time.
export async function sendViaMeta(to, body, { template } = {}) {
  const { token, phoneNumberId, apiVersion } = config.meta;
  const payload = template
    ? { messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'template', template: { name: template.name, language: { code: template.lang } } }
    : { messaging_product: 'whatsapp', to: to.replace(/^\+/, ''), type: 'text', text: { body, preview_url: false } };
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(metaError(json.error) || `WhatsApp error ${res.status}`);
  return json.messages?.[0]?.id;
}

// Turns Meta error codes into something a shop owner understands
export function metaError(e) {
  if (!e) return null;
  const code = Number(e.code);
  if (code === 131047) return 'Outside the 24-hour window: the customer must send a WhatsApp message to the business number first';
  if (code === 131030) return 'This phone is not on the test number\'s allowed list (add it in Meta > WhatsApp > API Setup)';
  if (code === 190) return 'WhatsApp access token expired: create a new one in Meta and update WHATSAPP_TOKEN';
  return [e.title || e.message, e.error_data?.details].filter(Boolean).join(': ');
}

// Counts the message against the plan's monthly limit (atomic, so two messages
// at the same time can't both squeeze past the limit).
async function reserveQuota(tenant) {
  const month = monthKey();
  await Tenant.updateOne(
    { _id: tenant._id, 'usage.month': { $ne: month } },
    { $set: { usage: { month, messagesSent: 0 } } },
  );
  const limit = planOf(tenant).messages;
  const filter = { _id: tenant._id, 'usage.month': month };
  if (limit != null) filter['usage.messagesSent'] = { $lt: limit };
  const updated = await Tenant.findOneAndUpdate(filter, { $inc: { 'usage.messagesSent': 1 } });
  return Boolean(updated);
}

// Never throws: a failed message must not break a purchase or redemption.
export async function notify(tenant, customer, template, vars = {}, { force = false } = {}) {
  try {
    if (!customer?.phone) return null;
    if (!customer.optIn && !force) return null;
    const channel = tenant.settings.channel;
    const body = TEMPLATES[template]({
      business: tenant.name,
      link: publicLink(tenant),
      ...vars,
    });
    const base = { tenantId: tenant._id, customerId: customer._id || null, channel, to: customer.phone, template, body };

    if (!(await reserveQuota(tenant))) {
      return Message.create({ ...base, status: 'skipped', error: 'Monthly message limit reached for this plan' });
    }
    const provider = providerFor(channel);
    if (tenant.settings.messageMode !== 'live' || !provider) {
      return Message.create({ ...base, status: 'demo' });
    }
    try {
      const useTemplate = provider === 'meta' && template === 'test';
      if (useTemplate) base.body = `WhatsApp template "${config.meta.testTemplate}" (test message)`;
      const id =
        provider === 'meta'
          ? await sendViaMeta(customer.phone, body, useTemplate ? { template: { name: config.meta.testTemplate, lang: config.meta.testTemplateLang } } : {})
          : await sendViaTwilio(channel, customer.phone, body);
      return Message.create({ ...base, provider, status: 'sent', providerId: id, statusAt: new Date() });
    } catch (err) {
      return Message.create({ ...base, provider, status: 'failed', error: err.message, statusAt: new Date() });
    }
  } catch (err) {
    console.error('notify failed:', err.message);
    return null;
  }
}
