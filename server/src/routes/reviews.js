// Business owners review Loyalty360 itself (the product), not their own customers.
import { Router } from 'express';
import { Review, Transaction } from '../models/index.js';
import { badRequest, toInt } from '../utils/http.js';

const router = Router();

const view = (r) =>
  r && {
    _id: r._id,
    rating: r.rating,
    liked: r.liked,
    missing: r.missing,
    publicOk: r.publicOk,
    featured: r.featured,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };

const text = (v, field) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length > 1000) throw badRequest(`${field} is too long (1000 characters max)`);
  return s;
};

// The business's own review (or null), and whether they have used the app yet
router.get('/', async (req, res) => {
  const [review, used] = await Promise.all([
    Review.findOne({ tenantId: req.tenant._id }).lean(),
    Transaction.exists({ tenantId: req.tenant._id, staffUserId: { $ne: null } }),
  ]);
  res.json({ review: view(review), hasUsedApp: Boolean(used) });
});

// Create or update the review (one per business)
router.put('/', async (req, res) => {
  const rating = toInt(req.body.rating, { min: 1, max: 5, field: 'Rating' });
  const liked = text(req.body.liked, 'What you liked');
  const missing = text(req.body.missing, 'What is missing');
  if (!liked && !missing) throw badRequest('Please write a few words in at least one of the boxes');
  const publicOk = Boolean(req.body.publicOk);
  const update = { userId: req.user._id, rating, liked, missing, publicOk };
  // taking back permission also takes the review off the website
  if (!publicOk) update.featured = false;
  const review = await Review.findOneAndUpdate(
    { tenantId: req.tenant._id },
    { $set: update, $setOnInsert: { tenantId: req.tenant._id } },
    { upsert: true, new: true, runValidators: true },
  ).lean();
  res.json({ review: view(review) });
});

export default router;
