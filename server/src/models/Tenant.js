import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { DEFAULT_TIERS } from '../config.js';

const { Schema } = mongoose;

export const newQrToken = () => crypto.randomBytes(9).toString('base64url');

// Tiers are embedded: small, few, and always needed together with the tenant.
const tierSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    minPoints: { type: Number, required: true, min: 0 },
    multiplier: { type: Number, required: true, min: 1, max: 5 },
  },
  { _id: false },
);

// GeoJSON point. Stored as [longitude, latitude], the order MongoDB expects.
const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: { validator: (c) => c.length === 2 && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90, message: 'Invalid location' },
    },
  },
  { _id: false },
);

const tenantSchema = new Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  branding: {
    logo: { type: String, default: 'store' },
    color: { type: String, default: '#ca8a04' },
    tagline: { type: String, default: 'Earn points every visit' },
  },
  plan: { type: String, enum: ['free', 'starter', 'pro', 'business'], default: 'free' },
  planStatus: { type: String, enum: ['active', 'suspended'], default: 'active' },
  renewsAt: { type: Date, default: null },
  cancelAtPeriodEnd: { type: Boolean, default: false },
  polar: {
    customerId: { type: String, default: null },
    subscriptionId: { type: String, default: null },
  },
  settings: {
    lkrPerPoint: { type: Number, default: 100, min: 1 }, // 1 point per LKR 100
    welcomeBonus: { type: Number, default: 100, min: 0 },
    birthdayBonus: { type: Number, default: 250, min: 0 },
    checkinPoints: { type: Number, default: 20, min: 0 },
    checkinCooldownHours: { type: Number, default: 12, min: 0 },
    expiryDays: { type: Number, default: 365, min: 1 },
    luckySpin: { type: Boolean, default: true },
    channel: { type: String, enum: ['whatsapp', 'sms'], default: 'whatsapp' },
    messageMode: { type: String, enum: ['demo', 'live'], default: 'demo' },
  },
  tiers: { type: [tierSchema], default: () => DEFAULT_TIERS.map((t) => ({ ...t })) },
  qrToken: { type: String, unique: true, default: newQrToken },
  usage: {
    month: { type: String, default: '' },
    messagesSent: { type: Number, default: 0 },
  },
  // Store location for the "near me" page and the check-in geofence
  location: { type: pointSchema, default: undefined },
  address: { type: String, default: '', trim: true },
  geofence: {
    enabled: { type: Boolean, default: false }, // QR check-ins only count near the store
    radiusM: { type: Number, default: 200, min: 50, max: 5000 },
  },
  createdAt: { type: Date, default: Date.now },
});

tenantSchema.index({ 'polar.subscriptionId': 1 }, { sparse: true });
tenantSchema.index({ location: '2dsphere' }); // $geoNear: nearest stores, geofenced check-ins

export default mongoose.model('Tenant', tenantSchema);
