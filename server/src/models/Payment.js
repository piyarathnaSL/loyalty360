import mongoose from 'mongoose';

const { Schema } = mongoose;

const paymentSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  reference: { type: String, required: true }, // Polar checkout id; unique so a payment is never counted twice
  polarOrderId: { type: String, default: null },
  plan: { type: String, required: true },
  amount: { type: Number, required: true }, // minor units (cents), as Polar sends them
  currency: { type: String, default: 'lkr' },
  status: { type: String, enum: ['paid', 'refunded'], default: 'paid' },
  source: { type: String, enum: ['polar', 'demo'], default: 'polar' },
  createdAt: { type: Date, default: Date.now },
});

paymentSchema.index({ reference: 1 }, { unique: true });
paymentSchema.index({ tenantId: 1, createdAt: -1 });
paymentSchema.index({ createdAt: -1 });

export default mongoose.model('Payment', paymentSchema);
