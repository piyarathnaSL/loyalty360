import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { Tenant, User } from '../models/index.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { tenantView } from '../services/limits.js';
import { HttpError, badRequest, requireString } from '../utils/http.js';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function slugify(name) {
  return (
    name
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'business'
  );
}

async function uniqueSlug(name) {
  const base = slugify(name);
  let slug = base;
  for (let i = 0; await Tenant.exists({ slug }); i++) {
    slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    if (i > 10) throw new HttpError(500, 'Could not create a link for this business');
  }
  return slug;
}

const session = (user, tenant) => ({
  token: signToken(user),
  user,
  tenant: tenant ? tenantView(tenant) : null,
});

// Sign up a new business: creates its own workspace (tenant) and the owner login.
router.post('/signup', async (req, res) => {
  const businessName = requireString(req.body.businessName, 'Business name', { max: 60 });
  const name = requireString(req.body.name, 'Your name', { max: 60 });
  const email = requireString(req.body.email, 'Email').toLowerCase();
  const password = String(req.body.password || '');
  if (!EMAIL_RE.test(email)) throw badRequest('Enter a valid email address');
  if (password.length < 8) throw badRequest('Password must be at least 8 characters');
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');

  const tenant = await Tenant.create({ name: businessName, slug: await uniqueSlug(businessName) });
  let user;
  try {
    user = await User.create({
      tenantId: tenant._id, name, email, role: 'owner', passwordHash: await bcrypt.hash(password, 10),
    });
  } catch (err) {
    await Tenant.deleteOne({ _id: tenant._id });
    if (err.code === 11000) throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
  res.status(201).json(session(user, tenant));
});

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Wrong email or password');
  }
  let tenant = null;
  if (user.role !== 'superadmin') {
    tenant = await Tenant.findById(user.tenantId);
    if (!tenant) throw new HttpError(401, 'Business not found');
    if (tenant.planStatus === 'suspended') {
      throw new HttpError(403, 'This business has been suspended. Please contact support.');
    }
  }
  res.json(session(user, tenant));
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user, tenant: req.tenant ? tenantView(req.tenant) : null });
});

export default router;
