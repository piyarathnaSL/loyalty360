import { Router } from 'express';
import { providerFor } from '../config.js';
import { Message } from '../models/index.js';
import { planOf } from '../services/limits.js';
import { notify } from '../services/messaging.js';
import { monthKey } from '../utils/dates.js';
import { badRequest } from '../utils/http.js';
import { normalizePhone } from '../utils/phone.js';

const router = Router();

router.get('/', async (req, res) => {
  const t = req.tenant;
  const month = monthKey();
  const [items, statusCounts] = await Promise.all([
    Message.find({ tenantId: t._id }).sort({ createdAt: -1 }).limit(60).populate('customerId', 'name'),
    Message.aggregate([
      { $match: { tenantId: t._id, createdAt: { $gte: new Date(Date.now() - 30 * 864e5) } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);
  res.json({
    mode: t.settings.messageMode,
    channel: t.settings.channel,
    // which service delivers on the chosen channel: 'meta', 'twilio' or null (logged only)
    provider: providerFor(t.settings.channel),
    usage: {
      month,
      sent: t.usage.month === month ? t.usage.messagesSent : 0,
      limit: planOf(t).messages,
    },
    last30Days: Object.fromEntries(statusCounts.map((s) => [s._id, s.count])),
    items,
  });
});

// Send a test message to any number (e.g. your own phone joined to the Twilio WhatsApp sandbox)
router.post('/test', async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) throw badRequest('Enter a valid phone number');
  const msg = await notify(req.tenant, { _id: null, phone, optIn: true }, 'test', {}, { force: true });
  res.json(msg);
});

export default router;
