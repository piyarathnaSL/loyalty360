import mongoose from 'mongoose';

const { Schema } = mongoose;

const rewardSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  icon: { type: String, default: 'gift' },
  pointsCost: { type: Number, required: true, min: 1 },
  stock: { type: Number, default: null, min: 0 }, // null = unlimited
  minTier: { type: String, default: null }, // null = every tier
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

rewardSchema.index({ tenantId: 1, active: 1, pointsCost: 1 });

export default mongoose.model('Reward', rewardSchema);
