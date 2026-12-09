import mongoose from 'mongoose';

const { Schema } = mongoose;

const messageSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
  channel: { type: String, enum: ['whatsapp', 'sms'], required: true },
  to: { type: String, required: true },
  template: { type: String, required: true },
  body: { type: String, required: true },
  status: { type: String, enum: ['sent', 'failed', 'demo', 'skipped'], required: true },
  providerId: { type: String, default: null },
  error: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

messageSchema.index({ tenantId: 1, createdAt: -1 });
// Keep the log small: MongoDB deletes messages older than 180 days automatically.
messageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 3600 });

export default mongoose.model('Message', messageSchema);
