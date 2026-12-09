import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { User } from '../models/index.js';
import { newQrToken } from '../models/Tenant.js';
import { runDailyJobs } from '../services/jobs.js';
import { assertCanAddStaff, tenantView } from '../services/limits.js';
import { recalcAllTiers } from '../services/points.js';
import { HttpError, badRequest, notFound, requireString, toObjectId } from '../utils/http.js';

const router = Router();
const ownerOnly = requireRole('owner');

router.get('/', (req, res) => res.json(tenantView(req.tenant)));

function num(v, field, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`${field} must be between ${min} and ${max}`);
  return n;
}

function readTiers(tiers) {
  if (!Array.isArray(tiers) || tiers.length < 1 || tiers.length > 6) throw badRequest('Add between 1 and 6 tiers');
  const clean = tiers
    .map((t) => ({
      name: requireString(t.name, 'Tier name', { max: 20 }),
      minPoints: Math.floor(num(t.minPoints, 'Tier points', 0, 10_000_000)),
      multiplier: Math.round(num(t.multiplier, 'Tier multiplier', 1, 5) * 100) / 100,
    }))
    .sort((a, b) => a.minPoints - b.minPoints);
  if (clean[0].minPoints !== 0) throw badRequest('The first tier must start at 0 points');
  if (new Set(clean.map((t) => t.name.toLowerCase())).size !== clean.length) throw badRequest('Tier names must be different');
  if (new Set(clean.map((t) => t.minPoints)).size !== clean.length) throw badRequest('Each tier needs a different points level');
  return clean;
}

router.put('/', ownerOnly, async (req, res) => {
  const t = req.tenant;
  const b = req.body;
  if (b.name !== undefined) t.name = requireString(b.name, 'Business name', { max: 60 });
  if (b.branding) {
    if (b.branding.logo !== undefined) t.branding.logo = String(b.branding.logo || 'store').slice(0, 300);
    if (b.branding.color !== undefined) {
      if (!/^#[0-9a-f]{6}$/i.test(b.branding.color)) throw badRequest('Colour must look like #ca8a04');
      t.branding.color = b.branding.color;
    }
    if (b.branding.tagline !== undefined) t.branding.tagline = String(b.branding.tagline).slice(0, 80);
  }
  const s = b.settings || {};
  if (s.lkrPerPoint !== undefined) t.settings.lkrPerPoint = num(s.lkrPerPoint, 'LKR per point', 1, 100_000);
  if (s.welcomeBonus !== undefined) t.settings.welcomeBonus = Math.floor(num(s.welcomeBonus, 'Welcome bonus', 0, 100_000));
  if (s.birthdayBonus !== undefined) t.settings.birthdayBonus = Math.floor(num(s.birthdayBonus, 'Birthday bonus', 0, 100_000));
  if (s.checkinPoints !== undefined) t.settings.checkinPoints = Math.floor(num(s.checkinPoints, 'Check-in points', 0, 10_000));
  if (s.checkinCooldownHours !== undefined) t.settings.checkinCooldownHours = num(s.checkinCooldownHours, 'Check-in gap', 0, 168);
  if (s.expiryDays !== undefined) t.settings.expiryDays = Math.floor(num(s.expiryDays, 'Expiry days', 1, 3650));
  if (s.luckySpin !== undefined) t.settings.luckySpin = Boolean(s.luckySpin);
  if (s.channel !== undefined) {
    if (!['whatsapp', 'sms'].includes(s.channel)) throw badRequest('Channel must be WhatsApp or SMS');
    t.settings.channel = s.channel;
  }
  if (s.messageMode !== undefined) {
    if (!['demo', 'live'].includes(s.messageMode)) throw badRequest('Mode must be demo or live');
    t.settings.messageMode = s.messageMode;
  }
  if (b.location !== undefined) {
    if (b.location === null) t.location = undefined;
    else {
      const lat = num(b.location.lat, 'Latitude', -90, 90);
      const lng = num(b.location.lng, 'Longitude', -180, 180);
      t.location = { type: 'Point', coordinates: [lng, lat] };
    }
  }
  if (b.address !== undefined) t.address = String(b.address).slice(0, 160);
  if (b.geofence) {
    if (b.geofence.enabled !== undefined) t.geofence.enabled = Boolean(b.geofence.enabled);
    if (b.geofence.radiusM !== undefined) t.geofence.radiusM = Math.round(num(b.geofence.radiusM, 'Check-in radius', 50, 5000));
  }
  if (t.geofence.enabled && !t.location) throw badRequest('Set your store location before turning on the check-in geofence');
  let tiersChanged = false;
  if (b.tiers !== undefined) {
    t.tiers = readTiers(b.tiers);
    tiersChanged = true;
  }
  await t.save();
  if (tiersChanged) await recalcAllTiers(t);
  res.json(tenantView(t));
});

router.post('/qr/regenerate', ownerOnly, async (req, res) => {
  req.tenant.qrToken = newQrToken();
  await req.tenant.save();
  res.json({ qrToken: req.tenant.qrToken });
});

router.post('/run-jobs', ownerOnly, async (req, res) => {
  res.json(await runDailyJobs(req.tenantId));
});

// ---- staff logins ----
router.get('/staff', ownerOnly, async (req, res) => {
  res.json(await User.find({ tenantId: req.tenantId }).sort({ role: 1, createdAt: 1 }));
});

router.post('/staff', ownerOnly, async (req, res) => {
  await assertCanAddStaff(req.tenant);
  const name = requireString(req.body.name, 'Name', { max: 60 });
  const email = requireString(req.body.email, 'Email').toLowerCase();
  const password = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('Enter a valid email address');
  if (password.length < 8) throw badRequest('Password must be at least 8 characters');
  try {
    const user = await User.create({
      tenantId: req.tenantId, name, email, role: 'staff', passwordHash: await bcrypt.hash(password, 10),
    });
    res.status(201).json(user);
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
});

router.delete('/staff/:id', ownerOnly, async (req, res) => {
  const result = await User.deleteOne({ _id: toObjectId(req.params.id), tenantId: req.tenantId, role: 'staff' });
  if (!result.deletedCount) throw notFound('Staff login not found');
  res.json({ ok: true });
});

export default router;
