# Loyalty360 in the MongoDB shell (viva sheet)

Type or paste these into `mongosh` to show the lecturer how the data really works.
Every command is read-only except section 7, which runs a transaction and then
**aborts** it, so nothing changes.

Each block is short enough to type live. Run them top to bottom: later blocks use
the `t` and `c` variables from section 1.

---

## 0. Connect

Local (this laptop):

```
mongosh "mongodb://127.0.0.1:27099/loyalty360?replicaSet=rs0&directConnection=true"
```

Atlas (asks for the password, so it never shows on screen):

```
mongosh "mongodb+srv://cluster0.ftk4lfv.mongodb.net/" --username <your Atlas user>
```

Then pick the database, exactly like in class:

```
use loyalty360
```

```js
show dbs
use loyalty360
show collections
db.customers.countDocuments()
rs.status().set
```

Say: "12 collections. It is a replica set (`rs0`), which is what allows transactions and Change Streams."

---

## 1. One database, many businesses (multi-tenant)

```js
db.tenants.find({}, { name: 1, slug: 1, plan: 1, _id: 0 })
```

```js
const t = db.tenants.findOne({ slug: "brew-and-bean" })._id
const c = db.customers.findOne({ tenantId: t, phone: "+94788071082" })
c
```

Customers per business. Every document carries its `tenantId`:

```js
db.customers.aggregate([
  { $group: { _id: "$tenantId", members: { $sum: 1 } } },
  { $lookup: { from: "tenants", localField: "_id", foreignField: "_id", as: "shop" } },
  { $project: { _id: 0, shop: { $first: "$shop.name" }, members: 1 } },
  { $sort: { members: -1 } }
])
```

Say: "The API never trusts the browser for `tenantId`. It takes it from the logged-in user, and every query includes it."

---

## 2. Queries: filter, projection, sort, limit

The leaderboard (top 5 members of one shop):

```js
db.customers.find(
  { tenantId: t },
  { name: 1, tier: 1, pointsBalance: 1, _id: 0 }
).sort({ pointsBalance: -1 }).limit(5)
```

Gold and above with more than 2,000 points:

```js
db.customers.find(
  { tenantId: t, tier: { $in: ["Gold", "Platinum"] }, pointsBalance: { $gt: 2000 } },
  { name: 1, tier: 1, pointsBalance: 1, _id: 0 }
)
```

---

## 3. Embedding vs referencing

Embedded: the tiers live inside the tenant, because they are small and always read together.

```js
db.tenants.findOne({ _id: t }, { name: 1, tiers: 1, "settings.lkrPerPoint": 1 })
```

Referenced: transactions point to the customer, because they grow without limit.

```js
db.transactions.find({ tenantId: t, customerId: c._id }, { type: 1, points: 1, note: 1, createdAt: 1, _id: 0 }).sort({ createdAt: -1 }).limit(5)
```

---

## 4. Indexes and `explain()`

```js
db.customers.getIndexes()
```

With the index (reads 1 document):

```js
db.customers.find({ tenantId: t, phone: "+94788071082" }).explain("executionStats").executionStats.totalDocsExamined
```

Forced full collection scan (reads every customer):

```js
db.customers.find({ tenantId: t, phone: "+94788071082" }).hint({ $natural: 1 }).explain("executionStats").executionStats.totalDocsExamined
```

Which plan was used:

```js
db.customers.find({ tenantId: t, phone: "+94788071082" }).explain().queryPlanner.winningPlan
```

Say: "1 document read with the index, 165 without it (every customer of every shop). IXSCAN on `{tenantId, phone}`, which is also unique, so one phone number cannot join the same shop twice."

---

## 5. Aggregation pipelines

Members per tier:

```js
db.customers.aggregate([
  { $match: { tenantId: t } },
  { $group: { _id: "$tier", members: { $sum: 1 }, avgPoints: { $avg: "$pointsBalance" } } },
  { $sort: { members: -1 } }
])
```

Points earned per day, last 7 days:

```js
db.transactions.aggregate([
  { $match: { tenantId: t, type: "earn", createdAt: { $gte: new Date(Date.now() - 7 * 864e5) } } },
  { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Colombo" } }, points: { $sum: "$points" }, visits: { $sum: 1 } } },
  { $sort: { _id: 1 } }
])
```

Ranking with a window function (`$setWindowFields`), as used for RFM:

```js
db.customers.aggregate([
  { $match: { tenantId: t } },
  { $setWindowFields: { sortBy: { lifetimePoints: -1 }, output: { rank: { $rank: {} } } } },
  { $project: { _id: 0, name: 1, tier: 1, lifetimePoints: 1, rank: 1 } },
  { $limit: 5 }
])
```

Top rewards, joined with `$lookup`:

```js
db.redemptions.aggregate([
  { $match: { tenantId: t } },
  { $group: { _id: "$rewardId", times: { $sum: 1 } } },
  { $sort: { times: -1 } }, { $limit: 3 },
  { $lookup: { from: "rewards", localField: "_id", foreignField: "_id", as: "reward" } },
  { $project: { _id: 0, reward: { $first: "$reward.name" }, times: 1 } }
])
```

---

## 6. Points expiry (FIFO batches)

Points come in batches that each expire after a year. Redeeming always spends the batch that expires first:

```js
db.pointbatches.find({ tenantId: t, customerId: c._id, remaining: { $gt: 0 } },
  { points: 1, remaining: 1, expiresAt: 1, _id: 0 }).sort({ expiresAt: 1 })
```

---

## 7. Transaction with the `$gte` guard (aborted, nothing changes)

```js
const s = db.getMongo().startSession()
const sdb = s.getDatabase("loyalty360")
s.startTransaction()
sdb.customers.updateOne(
  { _id: c._id, pointsBalance: { $gte: 100 } },
  { $inc: { pointsBalance: -100 } }
)
sdb.transactions.insertOne({ tenantId: t, customerId: c._id, type: "redeem", points: -100, note: "viva demo", createdAt: new Date() })
sdb.customers.findOne({ _id: c._id }).pointsBalance
s.abortTransaction()
db.customers.findOne({ _id: c._id }).pointsBalance
```

Say: "Inside the transaction the balance dropped by 100. After abort, it is back, and the transaction record is gone too. Both writes happen, or neither."

The guard: try to take more points than the customer has.

```js
db.customers.updateOne(
  { _id: c._id, pointsBalance: { $gte: 99999999 } },
  { $inc: { pointsBalance: -99999999 } }
)
```

Say: "`matchedCount: 0`. The filter and the update are one atomic step, so two cashiers at once can never push a balance below zero."

---

## 8. TTL indexes (data that deletes itself)

```js
db.messages.getIndexes().filter(i => i.expireAfterSeconds)
db.webhookevents.getIndexes()
```

Say: "Messages delete after 180 days (15,552,000 s), webhook events after 30. `eventId` is unique, so a repeated Polar webhook is ignored."

---

## 9. Geospatial (nearest shop)

```js
db.tenants.aggregate([
  { $geoNear: { near: { type: "Point", coordinates: [79.8612, 6.9271] }, distanceField: "metres", spherical: true } },
  { $project: { _id: 0, name: 1, address: 1, metres: { $round: ["$metres", 0] } } },
  { $limit: 3 }
])
```

---

## 10. Change Stream (live)

Open the stream, then do a QR check-in or a purchase in the app. The new transaction appears here:

```js
const cs = db.transactions.watch([{ $match: { operationType: "insert" } }])
while (!cs.isClosed()) { const e = cs.tryNext(); if (e) { printjson(e.fullDocument); break } }
```

Say: "This is what the server listens to. It pushes each insert to that shop's dashboard over SSE, and the tree reacts." Press Ctrl+C to stop if needed.

---

## If they ask you to write one yourself

Useful patterns to remember:

| Need | Shape |
|---|---|
| Find with conditions | `db.x.find({ field: { $gt: 5 } }, { field: 1, _id: 0 })` |
| Count | `db.x.countDocuments({ ... })` |
| Group and sum | `db.x.aggregate([{ $match }, { $group: { _id: "$f", n: { $sum: 1 } } }])` |
| Join | `{ $lookup: { from, localField, foreignField, as } }` |
| Index check | `.explain("executionStats").executionStats.totalDocsExamined` |
| Atomic update | `updateOne({ _id, balance: { $gte: n } }, { $inc: { balance: -n } })` |
