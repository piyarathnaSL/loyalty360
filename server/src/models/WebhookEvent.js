import mongoose from 'mongoose';

// Remembers Polar webhook ids so a repeated delivery is ignored.
const webhookEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true },
  type: { type: String, required: true },
  receivedAt: { type: Date, default: Date.now },
});

webhookEventSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });

export default mongoose.model('WebhookEvent', webhookEventSchema);
