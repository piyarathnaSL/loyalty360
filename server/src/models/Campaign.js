import mongoose from 'mongoose';

const { Schema } = mongoose;

const campaignSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true, trim: true },
  type: { type: String, enum: ['multiplier', 'bonus'], required: true },
  multiplier: { type: Number, default: null, min: 1.5, max: 5 },
  bonusPoints: { type: Number, default: null, min: 1 },
  targetTier: { type: String, default: null }, // null = all members
  message: { type: String, default: '' },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, default: null },
  status: { type: String, enum: ['scheduled', 'active', 'paused', 'ended'], default: 'scheduled' },
  bonusDelivered: { type: Boolean, default: false },
  deliveredCount: { type: Number, default: 0 },
  announcedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

campaignSchema.index({ tenantId: 1, status: 1, startsAt: 1, endsAt: 1 });
campaignSchema.index({ status: 1, startsAt: 1 });

export default mongoose.model('Campaign', campaignSchema);
