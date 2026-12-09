import mongoose from 'mongoose';

const { Schema } = mongoose;

const redemptionSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
  rewardId: { type: Schema.Types.ObjectId, ref: 'Reward', required: true },
  rewardName: { type: String, required: true }, // copy, so history survives reward deletion
  pointsSpent: { type: Number, required: true },
  status: { type: String, enum: ['completed', 'cancelled'], default: 'completed' },
  staffUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  createdAt: { type: Date, default: Date.now },
});

redemptionSchema.index({ tenantId: 1, createdAt: -1 });
redemptionSchema.index({ tenantId: 1, customerId: 1, createdAt: -1 });

export default mongoose.model('Redemption', redemptionSchema);
