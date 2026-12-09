import mongoose from 'mongoose';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (msg) => new HttpError(400, msg);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const forbidden = (msg = 'You do not have permission to do this') => new HttpError(403, msg);

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function toObjectId(id) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  return new mongoose.Types.ObjectId(String(id));
}

export function toInt(value, { min = -Infinity, max = Infinity, field = 'Value' } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw badRequest(`${field} must be a whole number`);
  if (n < min || n > max) throw badRequest(`${field} must be between ${min} and ${max}`);
  return n;
}

export function requireString(value, field, { max = 120 } = {}) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) throw badRequest(`${field} is required`);
  if (s.length > max) throw badRequest(`${field} is too long`);
  return s;
}

export const pctChange = (cur, prev) =>
  prev === 0 ? (cur > 0 ? 100 : 0) : Math.round(((cur - prev) / prev) * 100);
