# Where the code is (for the viva)

When the lecturer says "show me where you do X", open the file in VS Code and jump to the line:
- `Ctrl+P` and type the file name to open it.
- `Ctrl+G` and type the line number to jump to it.

All server paths start at `loyalty360/server/src/`. Client paths start at `loyalty360/client/src/`.

Tip: open VS Code on the `loyalty360` folder before the viva starts. If two of you are answering, one talks while the other opens the file.

---

## Multi-tenancy and security

| He asks | Open | Line | What to point at |
|---|---|---|---|
| How do you keep shops apart? | `middleware/auth.js` | 11 | `requireAuth`: reads the user from the database, then sets `req.tenantId` (line 34) from the user record, never from the request |
| Where is that applied? | `index.js` | 42-58 | `tenantApi = [requireAuth, requireTenant]` on every business route |
| A query scoped to the tenant | `routes/customers.js` | 77 | `Customer.findOne({ _id, tenantId: req.tenantId })`: another shop's id gives 404 |
| Roles | `middleware/auth.js` | 44 | `requireRole`, used in `index.js` lines 56-58 (owner, superadmin) |
| Login token | `middleware/auth.js` | 6-7 | `jwt.sign(..., { expiresIn: '7d' })` |
| Passwords | `routes/auth.js` | 53, 67 | `bcrypt.hash` on sign-up, `bcrypt.compare` on login |
| Customer points page check | `routes/public.js` | 160-205 | Phone + birthday, same message for both failures, lock after 5 wrong tries |
| Cashier can't see analytics | `index.js` | 43-58 | `ownerApi = [...tenantApi, requireRole('owner')]` on dashboard, insights, campaigns, messages |
| Cashier POS: shift totals | `routes/pos.js` | 12-40 | `$match` on this cashier's transactions today, `$group` with `$cond` and `$addToSet` |
| Plan limits (e.g. Free = 20 customers) | `services/limits.js` | 7 | `assertCanAddCustomer`, prices and limits in `config.js` line 49 (`PLANS`) |

## Data model and indexes

| He asks | Open | Line | What to point at |
|---|---|---|---|
| Show a schema | `models/Customer.js` | 5 | Fields, the embedded `birthday`, `tier`, `pointsBalance` |
| Indexes | `models/Customer.js` | 33-39 | `{tenantId, phone}` unique, `{tenantId, pointsBalance: -1}` for the leaderboard |
| Embedding | `models/Tenant.js` | 9, 44-59 | Comment on why tiers are embedded; `polar`, `settings`, `tiers` inside the tenant |
| TTL index | `models/Message.js` | 20 | `expireAfterSeconds: 180 days` |
| Idempotent webhooks | `models/WebhookEvent.js` | 5, 10 | `eventId` unique, TTL 30 days |
| All models in one place | `models/index.js` | | The 12 collections |

## Points, transactions, concurrency

| He asks | Open | Line | What to point at |
|---|---|---|---|
| Where is the transaction? | `db.js` | 15-25 | `withTxn`: `startSession` + `withTransaction`; all or nothing |
| Earning points | `services/points.js` | 74, 173 | `creditPoints`, `recordPurchase` (runs inside `withTxn`, line 175) |
| Two cashiers at once | `services/points.js` | 130-132 | `findOneAndUpdate({ ..., pointsBalance: { $gte: points } }, { $inc: ... })` |
| Oldest points spent first | `services/points.js` | 140-154 | Batches `.sort({ expiresAt: 1 })` |
| Redeeming a reward | `services/points.js` | 224 | `redeemReward` |
| Tier and multiplier | `services/points.js` | 19, 57 | `tierFor`, `activeMultiplierCampaign` |

## Real-time and aggregations

| He asks | Open | Line | What to point at |
|---|---|---|---|
| Change Stream | `services/realtime.js` | 13-28, 75-98 | The `$match` + `$project` pipeline; `Transaction.watch(...)` with `resumeAfter`; retry after 5 s |
| Live push to the dashboard | `services/realtime.js` | 40, 108 | `addClient`, `streamHandler` (Server-Sent Events, per tenant) |
| RFM pipeline | `routes/insights.js` | 112-170 | `$lookup`, three `$setWindowFields` (138-140), `$switch` (151), `$facet` (166) |
| Gap-free daily chart | `routes/insights.js` | 51-56 | `$densify` then `$setWindowFields` |
| Geospatial | `routes/public.js` | 43-60, 91-98 | `$geoNear` for the check-in geofence and nearest stores |
| explain() with and without index | `services/dbInspect.js` | 94-96 | `.explain('executionStats')` vs `.hint({ $natural: 1 })` |

## Integrations and jobs

| He asks | Open | Line | What to point at |
|---|---|---|---|
| Polar checkout | `services/polar.js` | 38 | `createCheckout` |
| Webhook signature | `services/polar.js` | 91-108 | HMAC-SHA256, 300 s window, `timingSafeEqual` |
| Webhook route | `routes/webhooks.js` | 23-32 | Rejects bad signatures with 403; `11000` duplicate gives 202 |
| Raw body for the signature | `index.js` | 32 | `express.raw(...)` on `/api/webhooks` |
| WhatsApp / SMS | `services/messaging.js` | 64-88 | `notify`: opt-in check (67), never throws (try/catch) |
| Message quota per plan | `services/messaging.js` | 50-59 | `reserveQuota`: atomic `$inc` |
| Scheduled jobs | `services/jobs.js` | 20, 54, 80, 178 | Expire points, expiry warnings, birthdays, `startScheduler` |
| Bonus paid only once | `services/jobs.js` | 126-130 | `bonusDelivered` claimed with `findOneAndUpdate` |

## Front end (if asked)

| He asks | Open |
|---|---|
| Charts with "show pipeline" | `client/src/pages/Insights.jsx` |
| Admin database page (explain, index usage) | `client/src/pages/admin/AdminDatabase.jsx` |
| Cashier point of sale | `client/src/pages/Pos.jsx` |
| Customer points page | `client/src/pages/public/PublicLookup.jsx` |
| QR check-in page | `client/src/pages/public/PublicCheckin.jsx` |
| Subscription and Polar upgrade | `client/src/pages/Subscription.jsx` |

---

## The three ways to show it

1. **The code:** this sheet and VS Code.
2. **The data:** MongoDB Atlas, Data Explorer → Cluster0 → `loyalty360` → a collection → Documents, Indexes, Aggregations.
3. **The queries:** [mongosh-viva.md](mongosh-viva.md), which you can paste into mongosh or into Atlas's built-in shell.

Line numbers are correct as of 9 Dec 2026. If the code changes, check them again.

## WhatsApp (Meta) and delivery status

| Question | File | What to point at |
|---|---|---|
| Which service sends a message? | `server/src/config.js` | `providerFor(channel)`: Meta for WhatsApp, then Twilio, else demo |
| How is it sent? | `server/src/services/messaging.js` | `sendViaMeta()` posts to `graph.facebook.com/.../messages` |
| Why did a message fail? | `server/src/services/messaging.js` | `metaError()` turns Meta codes (131047, 131030, 190) into plain English |
| How do we know it was delivered or read? | `server/src/routes/webhooks.js` | `/whatsapp`: HMAC signature check, `STATUS_RANK` so statuses only move forward |

