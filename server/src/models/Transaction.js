import mongoose from 'mongoose';

const { Schema } = mongoose;

// The points ledger. A customer's pointsBalance always equals the sum of their transactions.
const transactionSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
  type: { type: String, enum: ['earn', 'redeem', 'expire', 'adjust', 'reverse'], required: true },
  source: { type: String, default: null }, // purchase, checkin, welcome, birthday, campaign, spin
  points: { type: Number, required: true }, // + earned, - spent
  amountLkr: { type: Number, default: null },
  multiplier: { type: Number, default: null },
  rewardId: { type: Schema.Types.ObjectId, ref: 'Reward', default: null },
  campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
  staffUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  note: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

transactionSchema.index({ tenantId: 1, createdAt: -1 });
transactionSchema.index({ tenantId: 1, customerId: 1, createdAt: -1 });
transactionSchema.index({ tenantId: 1, campaignId: 1 }, { sparse: true });

export default mongoose.model('Transaction', transactionSchema);
