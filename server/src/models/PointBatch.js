import mongoose from 'mongoose';

const { Schema } = mongoose;

// One document per earning. Redemptions use the batches that expire first,
// and the nightly job expires exactly what is left of old batches.
const pointBatchSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
  points: { type: Number, required: true, min: 1 },
  remaining: { type: Number, required: true, min: 0 },
  source: {
    type: String,
    enum: ['purchase', 'checkin', 'welcome', 'birthday', 'campaign', 'spin', 'adjust', 'reverse'],
    required: true,
  },
  earnedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  warned: { type: Boolean, default: false }, // expiry warning message sent
});

pointBatchSchema.index({ tenantId: 1, customerId: 1, expiresAt: 1 });
pointBatchSchema.index({ expiresAt: 1, remaining: 1 });

export default mongoose.model('PointBatch', pointBatchSchema);
