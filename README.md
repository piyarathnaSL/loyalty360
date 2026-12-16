# Loyalty360: SaaS Loyalty and Rewards Platform

A **multi-tenant** loyalty platform built for the NIBM Loyalty360 NoSQL Hackathon.
Any business can sign up, get its own private workspace, and run points, tiers, rewards,
campaigns, a cashier point of sale, QR check-ins and a Lucky Spin, with **WhatsApp/SMS notifications (Twilio)**
and **subscription payments (Polar sandbox)**. Data is stored in **MongoDB**.

**Live demo:** https://loyalty360-server-production.up.railway.app (HTTPS, Railway + MongoDB Atlas).
The first visit after a quiet spell takes a few seconds while the server wakes up.

| Layer | Tech |
|---|---|
| Database | MongoDB Atlas (M0, 3-node replica set) + Mongoose; local replica set for offline work |
| API | Node.js 20+, Express 5, JWT auth, node-cron |
| Web | React 18 + Vite, Recharts, qrcode.react |
| Payments | Polar (sandbox) checkout, subscription changes, signed webhooks |
| Messages | WhatsApp via Meta WhatsApp Cloud API (free test number) or Twilio; SMS via Twilio; demo mode without keys |

---

## Quick start

```bash
npm install          # installs server + client (npm workspaces)
npm run dev          # starts local MongoDB + API (:4000) + web (:5173)
```

Open **http://localhost:5173** and click a demo button on the login page.

* Without `MONGODB_URI`, `npm run dev` starts a local MongoDB replica set (first run downloads MongoDB, ~600 MB).
  Data is kept in `server/.data`.
* On an empty database the API adds demo data automatically. `npm run seed` wipes and re-creates it.

### Demo logins

| Role | Email | Password |
|---|---|---|
| Merchant (Brew & Bean Café, Pro) | `merchant@demo.com` | `Demo@1234` |
| Cashier (staff) of the same café | `staff@demo.com` | `Demo@1234` |
| Starter plan (Spice Garden) | `starter@demo.com` | `Demo@1234` |
| Super admin | `admin@loyalty360.app` | `Admin@123` |

These are demo-only accounts created by `server/src/seed.js`.

### Tests

```bash
npm test
```

20 end-to-end tests start a throwaway in-memory MongoDB replica set, run the real API on it and call it over HTTP
(Atlas is never touched): the points formula, oldest-points-first redeeming, all-or-nothing transactions,
the ledger matching the balance, tenant isolation, cashier/owner roles and the WhatsApp delivery-status webhook.

### Copy the local database to Atlas

Put the Atlas address in `ATLAS_URI` in `server/.env`, then:

```bash
npm run copy-to-atlas -w server              # refuses if Atlas already has the data
npm run copy-to-atlas -w server -- --replace # overwrite
```

It copies every collection, document and index, and never prints the address.

---

## Configuration (`server/.env`)

Copy `server/.env.example` to `server/.env`.

| Variable | What it is |
|---|---|
| `MONGODB_URI` | Atlas connection string, e.g. `mongodb+srv://user:pass@cluster0.xxxx.mongodb.net/loyalty360` |
| `JWT_SECRET` | Long random string (required in production) |
| `APP_URL` | Public URL of the app (Polar success link, links in messages) |
| `POLAR_ACCESS_TOKEN` | Polar **sandbox** organization access token |
| `POLAR_WEBHOOK_SECRET` | Secret of the Polar webhook endpoint |
| `POLAR_PRODUCT_STARTER/PRO/BUSINESS` | Polar product ids for the 3 paid plans |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Twilio credentials |
| `TWILIO_WHATSAPP_FROM` | Sandbox sender, default `whatsapp:+14155238886` |
| `TWILIO_SMS_FROM` | Twilio phone number for SMS |

Everything except MongoDB is optional: without keys, Polar uses a **demo checkout** (test card
`4242 4242 4242 4242`) and messages are **logged in demo mode**.

### MongoDB Atlas
1. Atlas → your cluster → **Connect → Drivers** → copy the `mongodb+srv://…` string.
2. Add `/loyalty360` as the database name and put it in `MONGODB_URI`.
3. **Network Access** → allow your IP (and `0.0.0.0/0` for the hosted app).
Atlas clusters are replica sets, so the multi-document transactions work.

### Polar sandbox
1. Create an organization at **https://sandbox.polar.sh**.
2. **Products** → create 3 *monthly subscription* products: Starter **LKR 1,500**, Pro **LKR 4,500**, Business **LKR 8,500** (currency LKR). Copy each product id into `.env`.
3. **Settings → Developers** → create an access token (scopes: checkouts, subscriptions, products read/write) → `POLAR_ACCESS_TOKEN`.
4. **Settings → Webhooks** → add endpoint `https://<your-app>/api/webhooks/polar`, format *Raw*, events
   `order.paid`, `subscription.created`, `subscription.updated`, `subscription.active`, `subscription.canceled`, `subscription.revoked` → copy the secret into `POLAR_WEBHOOK_SECRET`.
5. Pay with Stripe's test card `4242 4242 4242 4242`, any future date, any CVC.

Webhooks can't reach `localhost`, so after checkout the Subscription page also confirms the
payment directly with the Polar API. Locally the plan still updates; online the webhook does it too
(saved only once thanks to a unique index).

### WhatsApp through Meta (free, recommended in Sri Lanka)
See [`docs/whatsapp-meta-setup.md`](docs/whatsapp-meta-setup.md). Set `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`; the app then sends WhatsApp through Meta instead of Twilio.

### Twilio WhatsApp sandbox (needs a paid account from Sri Lanka)
1. Twilio Console → **Messaging → Try it out → Send a WhatsApp message**.
2. From your phone, send the `join <code>` message to **+1 415 523 8886**.
3. Put the SID and token in `.env`, then in the app: **Settings → WhatsApp/SMS → Live**.
4. **Messages → Send a test message** to your number.

---

## Deploy (Render, one service)

1. Push this repo to GitHub.
2. Render → **New Web Service** → pick the repo.
   * Region: Singapore (closest to the Atlas cluster in Mumbai), instance type Free
   * Build command: `npm install --include=dev && npm run build` (Vite is a dev package; `NODE_ENV=production` would skip it)
   * Start command: `npm start`
   * Environment: `NODE_ENV=production`, `MONGOMS_DISABLE_POSTINSTALL=1` (skips the test database download),
     plus the variables above (`APP_URL` = your Render URL).
   * The free instance sleeps after 15 minutes idle; the first visit then takes about 50 seconds.
3. The API serves the built React app, so one URL does everything.
4. Point the Polar webhook at `https://<app>.onrender.com/api/webhooks/polar`.

---

## Features

**Business dashboard:** live points total with the slot machine (spins when points are added),
Add points / New campaign, 7/30/90-day switch, 4 stat cards with % change, points chart, tier chart,
top members, top rewards, recent activity.

* **Customers:** search, tier filter, sort, pages. New members get the welcome bonus, and phones are normalised to `+94…`.
  Member page has the loyalty card, purchases, tier progress, reward redemption and history. The owner can edit, adjust points, undo redemptions and delete.
* **Rewards:** icon, points cost, stock, minimum tier, on/off.
* **Campaigns:** 1.5×–5× multipliers or one-time bonus drops, all members or one tier, scheduled, pause / announce / delete.
* **Messages:** demo/live mode, channel, monthly usage vs plan limit, last 60 messages, test message.
* **QR Check-in:** printable QR poster, regenerate code, links to public pages.
* **Subscription:** upgrade via Polar checkout, downgrade, usage vs limits, renewal date, payment history.
* **Settings:** branding, WhatsApp/SMS, Lucky Spin, earning rules, tier editor, staff logins, run nightly jobs now.
* **Cashier point of sale (`/app/pos`):** find a member by phone or name, type the bill in LKR and see the points
  worked out live (base x tier x campaign), redeem rewards, add new members, and see this cashier's shift totals
  and last sales, updated live.
* **Roles:** the owner sees everything. A cashier (staff) only gets Point of sale, Customers and QR Check-in;
  the server refuses dashboard, insights, campaigns, messages, reward editing, settings changes and billing (403).

**Super admin:** businesses, monthly revenue, customers, points, businesses-per-plan chart, revenue chart,
recent payments, change any plan, suspend/reactivate, run daily jobs for all.

**Customer pages (no login):** `/p/<business>` points lookup by phone. `/c/<qr-token>` QR check-in
(join with welcome bonus or +20 check-in points, max every 12 h) plus a **Lucky Spin** worth 5–100 points.
The spin result is decided on the server and its token works only once. Public endpoints are rate limited.

**Automatic:**
* **Every night at 00:05 Asia/Colombo:** points expire, expiry warnings go out 7 days ahead, and birthday bonuses are added.
* **Campaigns:** checked every minute to start and stop them.
* **Points and tiers:** tiers upgrade automatically, and the oldest points are spent first.
* **Messages:** sent for welcomes, points earned, redemptions, upgrades, birthdays, expiry and campaigns.
* **Plan limits:** enforced on the server.

**Defaults:** 1 pt / LKR 100 · welcome 100 · birthday 250 · check-in 20 every 12 h · expiry 365 days ·
Silver ×1 · Gold 1,000+ ×1.25 · Platinum 5,000+ ×1.5.

| Plan | Price | Customers | Messages / month | Staff |
|---|---|---|---|---|
| Free | LKR 0 | 20 | 50 | 1 |
| Starter | LKR 1,500 | 50 | 200 | 2 |
| Pro | LKR 4,500 | 1,000 | 2,000 | 5 |
| Business | LKR 8,500 | unlimited | unlimited | unlimited |

---

## MongoDB design

**Multi-tenancy:** one shared database. Every business document carries `tenantId`, and the API takes it
**only from the logged-in user's token** (`server/src/middleware/auth.js`), never from the request.
Every query filters by it, and compound indexes start with `tenantId`.

| Collection | Purpose | Key indexes |
|---|---|---|
| `tenants` | business, plan, settings, **embedded tiers**, QR token, monthly usage | `slug` unique, `qrToken` unique |
| `users` | owner / staff / superadmin logins (bcrypt) | `email` unique, `{tenantId, role}` |
| `customers` | members, balance, lifetime points, tier, birthday, opt-in | `{tenantId, phone}` **unique**, `{tenantId, pointsBalance}`, `{tenantId, tier}`, birthday |
| `pointbatches` | one doc per earning → **oldest-first spending** and exact expiry | `{tenantId, customerId, expiresAt}`, `{expiresAt, remaining}` |
| `transactions` | the **ledger**: balance = sum of transactions | `{tenantId, createdAt}`, `{tenantId, customerId, createdAt}` |
| `rewards` | catalogue with stock and minimum tier | `{tenantId, active, pointsCost}` |
| `redemptions` | redemption history (keeps reward name) | `{tenantId, createdAt}` |
| `campaigns` | multipliers & bonus drops | `{tenantId, status, startsAt, endsAt}` |
| `messages` | WhatsApp/SMS log | `{tenantId, createdAt}`, **TTL 180 days** |
| `payments` | Polar payments | `reference` **unique** (no double counting) |
| `webhookevents` | processed Polar webhook ids | `eventId` unique, TTL 30 days |

**Embed vs reference:** tiers and settings are small and always read with the tenant, so they're embedded.
Transactions, batches and messages grow without limit, so they're separate collections.

**Transactions** (`withTxn` in `server/src/db.js`): earning (batch + ledger + balance + tier),
redeeming (stock + oldest batches + ledger + redemption), cancelling, expiring and deleting a member are all-or-nothing.

**Aggregation pipelines:** dashboard cards (this period vs previous in one `$group`), daily chart
(`$dateToString` in Asia/Colombo), tier split, top rewards (`$group` + `$lookup`), expiring points,
super admin revenue by month and per-business `$lookup` stats.

**Atomic updates for race conditions:**
* Message quota uses `findOneAndUpdate` with `$lt: limit`.
* Reward stock uses `$gt: 0`.
* Check-in cooldown and the single-use spin token are also atomic updates.
* Birthday and bonus drops are claimed once.

---

## Project structure

```
loyalty360/
├─ server/
│  ├─ scripts/local-db.js        local MongoDB replica set for development
│  ├─ scripts/copy-to-atlas.js   copy the database to MongoDB Atlas
│  └─ src/
│     ├─ index.js                Express app, routes, static client, scheduler
│     ├─ config.js               env, plans, default tiers
│     ├─ db.js                   connection + withTxn()
│     ├─ seed.js                 demo data
│     ├─ middleware/auth.js      JWT, tenant loading, roles
│     ├─ models/                 11 Mongoose models
│     ├─ services/               points, messaging (Twilio), polar, jobs, limits
│     └─ routes/                 auth, dashboard, insights, pos, customers, rewards, campaigns,
│                                messages, settings, billing, webhooks, admin, public
└─ client/src/
   ├─ pages/                     Dashboard, Pos, Customers, CustomerDetail, Insights, Rewards, Campaigns,
   │                             Messages, QrCheckin, Subscription, Settings, admin/, public/
   └─ components/                Layout, SlotMachine, AddPointsModal, ui, Toast
```

## API overview

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` |
| Dashboard | `GET /api/dashboard?range=7\|30\|90`, `GET /api/dashboard/live` |
| Point of sale | `GET /api/pos/today` (this cashier's shift, recent sales, live offers) |
| Customers | `GET/POST /api/customers`, `GET/PATCH/DELETE /api/customers/:id`, `POST …/:id/purchase`, `…/:id/redeem`, `…/:id/adjust`, `POST /api/customers/redemptions/:id/cancel` |
| Rewards | `GET/POST /api/rewards`, `PATCH/DELETE /api/rewards/:id` |
| Campaigns | `GET/POST /api/campaigns`, `POST …/:id/pause\|resume\|announce`, `DELETE …/:id` |
| Messages | `GET /api/messages`, `POST /api/messages/test` |
| Settings | `GET/PUT /api/settings`, `POST /api/settings/qr/regenerate`, `POST /api/settings/run-jobs`, `GET/POST/DELETE /api/settings/staff` |
| Billing | `GET /api/billing`, `POST /api/billing/checkout`, `GET /api/billing/confirm`, `POST /api/billing/change`, `POST /api/billing/demo-pay` |
| Webhooks | `POST /api/webhooks/polar` (signature checked), `GET/POST /api/webhooks/whatsapp` (Meta delivery status, signature checked) |
| Admin | `GET /api/admin/overview`, `GET /api/admin/tenants`, `PATCH /api/admin/tenants/:id`, `POST /api/admin/run-jobs` |
| Public | `GET /api/public/business/:slug`, `POST …/:slug/lookup`, `GET/POST /api/public/checkin/:token`, `POST /api/public/spin` |

---

## Docs for the viva

* [`docs/demo-script.md`](docs/demo-script.md): the 5-minute demo, click by click.
* [`docs/code-map.md`](docs/code-map.md): which file and line answers each question.
* [`docs/mongosh-viva.md`](docs/mongosh-viva.md): mongosh commands to run live against Atlas.
* [`docs/viva-questions.md`](docs/viva-questions.md): likely questions with short answers.
* [`docs/whatsapp-meta-setup.md`](docs/whatsapp-meta-setup.md): real WhatsApp messages for free through Meta (Twilio has no free trial in Sri Lanka).

## Fonts

Headings use Playfair Display, accents use Great Vibes, body text uses Inter and the wordmark uses Montserrat,
all free Google Fonts (SIL Open Font License).

## Team

* [@piyarathnaSL](https://github.com/piyarathnaSL)
* [@wethumlansakara](https://github.com/wethumlansakara)
