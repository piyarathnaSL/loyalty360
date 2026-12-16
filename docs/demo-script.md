# Demo script (about 5 minutes)

The viva has no slides, so the demo is the story. Each step says **what to click** and **what to say**.
Keep [`code-map.md`](code-map.md) and [`mongosh-viva.md`](mongosh-viva.md) open for the questions afterwards.

## Before the viva (10 minutes before your slot)

- [ ] Laptop on WiFi (the database is on MongoDB Atlas).
- [ ] Start the app: in PowerShell, `cd ...\loyalty360`, then `npm run dev`. Wait for `WhatsApp (Meta): configured`.
- [ ] Browser tabs, in this order:
  1. http://localhost:5173/app/pos, logged in as **staff@demo.com** / Demo@1234
  2. http://localhost:5173/app, logged in as **merchant@demo.com** / Demo@1234 (use a second browser or a private window)
  3. https://web.whatsapp.com, linked to the demo phone **076 967 9857**
  4. MongoDB Atlas → Cluster0 → Browse Collections → `loyalty360`
  5. http://localhost:5173/p/brew-and-bean (customer page, no login)
- [ ] From the demo phone, send **"hi"** to the Meta test number (opens the 24-hour WhatsApp window).
- [ ] Run `npm test` once and leave the green result on screen in a terminal.
- [ ] Phone screenshots of the WhatsApp messages, as a backup if the WiFi fails.

## 1. The problem (20 s, no clicking)

> "Small shops in Sri Lanka use paper stamp cards. They get lost, and the owner learns nothing about
> customers. Loyalty360 is a SaaS: any business signs up, gets its own private workspace, and runs
> points, tiers, rewards and WhatsApp updates. Everything is stored in MongoDB."

## 2. The cashier sale and the WhatsApp message (90 s, the highlight)

**Tab 1 (till) next to tab 3 (WhatsApp Web).**

1. Type `0769679857`, press Enter, and **G.R.Piyarathna** opens.
   > "The cashier only sees the till. Analytics are owner-only, and the server refuses them with 403."
2. Click **2,500** and point at the breakdown (**Base × Tier × Campaign = Points**).
   > "This is only a preview. The server works out the points again inside a MongoDB transaction."
3. Click **Give N points**. The gold receipt appears and **WhatsApp buzzes** with "You earned N points…".
   > "One transaction writes three things: a point batch, a ledger entry and the new balance. Then
   > the WhatsApp message goes out through Meta's WhatsApp Cloud API."
4. **Redeem reward** tab: show the tiles and the dimmed ones ("N more needed"). Optionally redeem one and the phone buzzes again.

## 3. Live dashboard (45 s)

**Tab 2 (owner).**

1. The dashboard number moved by itself.
   > "That's a MongoDB Change Stream: the database pushes new transactions to the browser."
2. Point at the chart and the tier split.
   > "These are aggregation pipelines: `$group`, `$dateToString` in Colombo time, and `$lookup` for top rewards."
3. **Insights**: RFM segments.
   > "`$setWindowFields` ranks customers, so the owner sees who is about to leave."

## 4. The data in MongoDB (60 s)

**Tab 4 (Atlas).**

1. `transactions`: the newest document (the sale you just made).
   > "Every document carries `tenantId`. The API takes it only from the login token, never from the request."
2. `pointbatches`: this member's batches.
   > "Each earning is its own batch with its own expiry date. Redeeming spends the batch that expires first."
3. `messages`: the newest one shows `status: "sent"`, `provider: "meta"`.
   > "TTL index: MongoDB deletes messages after 180 days by itself."
4. Optional, mongosh: section 5 of `mongosh-viva.md`, the `explain()` that reads **1 document with the index vs 165 without**.

## 5. Customer side (30 s)

**Tab 5.** Phone number and birthday show the customer their points.
> "No login for customers. The birthday stops strangers checking someone else's number, and 5 wrong
> tries lock the number for 15 minutes."

## 6. Proof it works (20 s)

**Terminal with `npm test`.**
> "20 automated tests run the real server on a throwaway database: the points formula, oldest-points-first,
> all-or-nothing redeeming, tenant isolation, roles and the WhatsApp webhook."

## If something goes wrong

| Problem | What to do |
|---|---|
| WhatsApp message doesn't arrive | Messages page: if it says "Outside the 24-hour window", send "hi" again. Otherwise show the backup screenshots. Say: "The message is saved in MongoDB with its status." |
| No internet | Atlas and WhatsApp need WiFi. Use phone hotspot. |
| Page shows an error right after starting | The API takes a few seconds to start. Refresh. |
| Forgot a login | merchant@demo.com, staff@demo.com, starter@demo.com: all `Demo@1234`. Super admin: admin@loyalty360.app / `Admin@123` |
