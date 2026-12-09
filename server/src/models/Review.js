import mongoose from 'mongoose';

const { Schema } = mongoose;

// A business owner's review of Loyalty360 itself (one per business, they can edit it).
// publicOk = the owner agreed it may be shown on the website; featured = the admin chose to show it.
const reviewSchema = new Schema(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    liked: { type: String, default: '', trim: true, maxlength: 1000 },
    missing: { type: String, default: '', trim: true, maxlength: 1000 },
    publicOk: { type: Boolean, default: false },
    featured: { type: Boolean, default: false },
  },
  { timestamps: true },
);

reviewSchema.index({ tenantId: 1 }, { unique: true });
reviewSchema.index({ featured: 1, publicOk: 1, updatedAt: -1 });

export default mongoose.model('Review', reviewSchema);
