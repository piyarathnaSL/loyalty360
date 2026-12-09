# Loyalty360 viva: likely questions and short answers

The viva has no slides. The lecturer asks, you answer, and you show it live where that helps:
- **Atlas website:** Data Explorer shows the collections, documents and indexes.
- **mongosh:** [mongosh-viva.md](mongosh-viva.md) has tested commands for every topic below.
- **The app:** the Database page runs `explain()`, and every Insights chart shows its pipeline.

Keep each answer to 2 or 3 sentences, then offer to show it.

---

## Data model

**Why don't your collections match the reference diagram exactly?**
MongoDB is designed around how data is read. A loyalty account is one balance per member that is always shown with the member, so it is embedded in `customers` and a separate collection would only add a join. A subscription is one per business, so it lives inside the tenant (`tenants.polar`). Things that grow without limit, such as transactions, point batches and payments, stay in their own collections. The reference has 11 boxes; we have 12 collections.

| Reference | Ours | Why |
|---|---|---|
| businesses | `tenants` | Name only: the usual SaaS word |
| loyalty_accounts | `customers` + `pointbatches` | Balance embedded; batches grow, so separate |
| subscriptions | `tenants.polar` + `payments` | One per business, embedded; payments are history |
| notifications | `messages` | TTL index, deleted after 180 days |
| webhook_events | `webhookevents` | Unique `eventId`, TTL 30 days |
| (not in diagram) | `campaigns`, `reviews` | Extra features |

**When do you embed and when do you reference?**
Embed what is small and always read together: a tenant's tiers, branding and settings. Reference what grows without limit: a busy customer can have thousands of transactions, so they live in `transactions` pointing at the customer.

**Why keep `lifetimePoints` separate from `pointsBalance`?**
Tiers depend on everything a customer ever earned, not what is left after redeeming. Spending points should never drop someone's tier.

---

## Multi-tenancy and security

**Could a user change the tenantId in a request to see another shop's data?**
No. The tenantId is never read from the request body or URL. It comes from the user record the login token points to. A member id from another shop fails the `{ _id, tenantId }` filter and returns 404.

**Why one shared database instead of one database per shop?**
It is cheaper to run, simpler to migrate, and it still shards cleanly by `tenantId` later.

**How do you protect the customer points page?**
It needs the phone number and the birthday. A wrong birthday and an unknown number give the same message, so the page can't be used to find out who is a member. 5 wrong tries lock that number for 15 minutes, plus 10 lookups a minute per device. A one-time WhatsApp code would be stronger, and that is the next step once Twilio is live.

**Other security?**
- Passwords are bcrypt hashes.
- Login tokens are signed JWTs with a 7-day expiry.
- Roles (owner, staff, superadmin) are checked per route.
- Public pages are rate limited.
- Input is validated on the server.
- Webhooks are HMAC-verified.
- Secrets live in `.env`, which is not committed.

---

## Indexes

**Why do your compound indexes start with tenantId?**
Every query from a business starts with its tenantId. Equality on the first field narrows the search to that shop, then the second field (`phone`, `createdAt`, `pointsBalance`) serves the filter or sort. That follows the ESR rule: Equality, Sort, Range.

**How many indexes do you have?**
32 that we defined, across 12 collections (44 if you count the automatic `_id` index on each collection). In Atlas, each collection's Indexes tab lists them; in mongosh, `db.customers.getIndexes()`.

**Prove the indexes matter.**
Finding a member by phone reads 1 document with the index and 165 without it. Show it with `explain("executionStats")` and `.hint({ $natural: 1 })` (sheet section 4), or on the app's Database page.

**What is a TTL index?**
An index with `expireAfterSeconds`. MongoDB deletes documents once they are older than that. We use it for messages (180 days) and webhook events (30 days).

---

## Points, transactions and concurrency

**What if two cashiers redeem for the same customer at the same moment?**
The update has the condition `pointsBalance >= cost`, and checking and subtracting happen as one atomic step. If the balance can't cover both redemptions, only one succeeds. The batch updates and the ledger entry run in one transaction, so if anything fails, everything rolls back. (Sheet section 7 shows both.)

**How does points expiry work?**
Every earn creates a batch with an expiry date one year later. Redeeming spends the batch that expires first (FIFO). A nightly job expires old batches and warns customers 7 days before.

**How are points calculated?**
`floor(amount / lkrPerPoint)` multiplied by the tier multiplier (Gold ×1.25, Platinum ×1.5) and any active campaign multiplier.

---

## Real-time and aggregation

**Why do Change Streams need a replica set?**
They read the oplog, which only exists on replica sets. That's why we run MongoDB locally as a single-node replica set. Atlas clusters are replica sets by default.

**How does the live dashboard update?**
The server watches inserts on `transactions` and pushes each one over Server-Sent Events, only to that shop's dashboards. If the connection drops, the stream resumes from its last token.

**Explain your RFM pipeline.**
1. `$match` this shop's customers.
2. `$lookup` the last year of purchases.
3. Compute recency, frequency and spend.
4. Rank everyone three times with `$setWindowFields`.
5. Turn the ranks into scores of 1 to 5.
6. `$switch` the scores into segments (Champions, At risk, and so on).
7. `$facet` returns the stats and top members in one result.

**Why do analytics in MongoDB and not in JavaScript?**
The data never leaves the database: one round trip, the server stays light, and the indexes are used.

---

## Integrations

**How do you know a webhook really came from Polar?**
We recompute the HMAC-SHA256 signature over the id, timestamp and exact raw body using our secret, and compare in constant time. Timestamps older than 5 minutes are rejected, to stop replays.

**What if Polar sends the same event twice?**
`eventId` has a unique index, so the second insert fails with duplicate-key error 11000 and we skip it.

**What if Twilio is down during a purchase?**
The points commit first. The message is sent afterwards in a try/catch and logged as failed. The customer still gets their points.

**How is messaging limited per plan?**
Each plan has a monthly message quota, reserved with one atomic `findOneAndUpdate`. Customers must have opted in.

---

## Jobs

**What runs on a schedule?**
- Daily at 00:05 Sri Lanka time: expire batches, send expiry warnings, give birthday bonuses.
- Every minute: start and end campaigns.

**What stops a bonus being paid twice if two servers run the job?**
The `bonusDelivered` flag is claimed with an atomic `findOneAndUpdate`, so only the first claim wins.

---

## Why MongoDB and scaling

**Why MongoDB and not SQL?**
- Points need ACID, and MongoDB gives multi-document transactions on replica sets, which we use.
- What MongoDB adds is the flexible tenant document (each shop's tiers and settings differ), Change Streams for live updates without a message broker, and rich aggregations without a separate analytics tool.

**How would it scale?**
- Atlas dedicated cluster.
- Read-heavy charts can use secondaries.
- Shard key `{ tenantId: 1, _id: 1 }`: every query already includes tenantId, so it goes to one shard.
- The API is stateless (JWT), so you can add more instances.

---

## Honest limitations (say them before they find them)

- **No automated test suite yet.** Isolation, limits and redemption were tested by hand.
- **Polar and Twilio run in sandbox.** The Twilio delivery-status webhook from the reference is not built yet.
- **The points page uses a birthday, not a one-time code.**
- **Live updates (SSE) are built for one server.** Several servers behind a load balancer need sticky connections.
