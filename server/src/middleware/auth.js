import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { Tenant, User } from '../models/index.js';
import { HttpError } from '../utils/http.js';

export const signToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role }, config.jwtSecret, { expiresIn: '7d' });

// Loads the user from the token. For business users it also loads their tenant;
// req.tenantId ALWAYS comes from here, never from the request body or URL.
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Please log in');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'Your session has expired. Please log in again.');
  }

  const user = await User.findById(payload.sub);
  if (!user) throw new HttpError(401, 'Please log in');
  req.user = user;

  if (user.role !== 'superadmin') {
    const tenant = await Tenant.findById(user.tenantId);
    if (!tenant) throw new HttpError(401, 'Business not found');
    if (tenant.planStatus === 'suspended') {
      throw new HttpError(403, 'This business has been suspended. Please contact support.');
    }
    req.tenant = tenant;
    req.tenantId = tenant._id;
  }
  next();
}

export function requireTenant(req, _res, next) {
  if (!req.tenant) throw new HttpError(403, 'This page is for business accounts');
  next();
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new HttpError(403, roles.includes('owner') ? 'Only the business owner can do this' : 'Not allowed');
    }
    next();
  };
