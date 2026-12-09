import mongoose from 'mongoose';

const { Schema } = mongoose;

const customerSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true }, // E.164, e.g. +94771234567
  email: { type: String, default: '', lowercase: true, trim: true },
  birthday: {
    month: { type: Number, min: 1, max: 12, default: null },
    day: { type: Number, min: 1, max: 31, default: null },
  },
  tier: { type: String, default: 'Silver' },
  pointsBalance: { type: Number, default: 0, min: 0 },
  lifetimePoints: { type: Number, default: 0, min: 0 }, // decides the tier
  optIn: { type: Boolean, default: true }, // agreed to WhatsApp/SMS messages
  lastCheckinAt: { type: Date, default: null },
  lastBirthdayYear: { type: Number, default: null },
  // Public points page: wrong-birthday counter and temporary lock (stops guessing)
  lookupGuard: {
    fails: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  pendingSpin: {
    token: { type: String, default: null },
    expiresAt: { type: Date, default: null },
  },
  createdAt: { type: Date, default: Date.now },
});

// One phone number per business; the same person can join many businesses.
customerSchema.index({ tenantId: 1, phone: 1 }, { unique: true });
customerSchema.index({ tenantId: 1, tier: 1 });
customerSchema.index({ tenantId: 1, pointsBalance: -1 });
customerSchema.index({ tenantId: 1, createdAt: -1 });
customerSchema.index({ tenantId: 1, name: 1 });
customerSchema.index({ 'birthday.month': 1, 'birthday.day': 1 });
customerSchema.index({ 'pendingSpin.token': 1 }, { sparse: true });

export default mongoose.model('Customer', customerSchema);
