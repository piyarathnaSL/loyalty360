// Demo data. Runs automatically on an empty database, or with `npm run seed` (wipes and reseeds).
//   Super admin : admin@loyalty360.app / Admin@123
//   Merchant    : merchant@demo.com    / Demo@1234   (Brew & Bean Café, Pro plan)
//   Staff       : staff@demo.com       / Demo@1234
//   Starter plan: starter@demo.com     / Demo@1234   (Spice Garden, Starter plan)
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TIERS, PLANS } from './config.js';
import {
  Campaign, Customer, Message, Payment, PointBatch, Redemption, Reward, Tenant, Transaction, User, WebhookEvent,
} from './models/index.js';
import { localParts } from './utils/dates.js';

const DAY = 864e5;
const now = Date.now();
const ago = (days) => new Date(now - days * DAY);

// Store visits happen in opening hours (Sri Lanka time), busiest at breakfast, lunch and after work.
// Weekends are busier in the afternoon. Used so the Insights heatmap looks like a real business.
const TZ_OFFSET = 5.5 * 3600e3;
const HOURS_WEEKDAY = [[7, 2], [8, 6], [9, 5], [10, 3], [11, 3], [12, 7], [13, 6], [14, 2], [15, 2], [16, 3], [17, 6], [18, 7], [19, 4], [20, 2]];
const HOURS_WEEKEND = [[8, 2], [9, 3], [10, 5], [11, 6], [12, 6], [13, 5], [14, 5], [15, 5], [16, 6], [17, 6], [18, 5], [19, 4], [20, 3]];
function weightedHour(table) {
  const total = table.reduce((t, [, w]) => t + w, 0);
  let r = rand() * total;
  for (const [h, w] of table) if ((r -= w) < 0) return h;
  return table[0][0];
}
function atVisitTime(days) {
  const local = new Date(now - days * DAY + TZ_OFFSET);
  const dow = local.getUTCDay();
  const hour = weightedHour(dow === 0 || dow === 6 ? HOURS_WEEKEND : HOURS_WEEKDAY);
  const t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, between(0, 59)) - TZ_OFFSET;
  return new Date(t > now ? now - between(5, 90) * 60_000 : t);
}

// Small seeded random generator, so every seed gives the same demo data
let seed = 42;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const between = (a, b) => Math.floor(a + rand() * (b - a + 1));
const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];

const FIRST = ['Nimal', 'Kasun', 'Dilani', 'Tharushi', 'Ishara', 'Ruwan', 'Sanduni', 'Chamara', 'Nadeesha', 'Amaya',
  'Hasitha', 'Sewwandi', 'Dinuka', 'Piumi', 'Lahiru', 'Gayani', 'Supun', 'Kavindi', 'Janith', 'Oshadi', 'Ravindu',
  'Nethmi', 'Sahan', 'Imesha', 'Pasan', 'Hiruni', 'Thilina', 'Madhavi', 'Chathura', 'Dulanjali'];
const LAST = ['Perera', 'Fernando', 'Silva', 'Jayasinghe', 'Wickramasinghe', 'Bandara', 'Rajapaksha', 'Gunawardena',
  'Dissanayake', 'Herath', 'Senanayake', 'Kumara', 'Rathnayake', 'Weerasinghe', 'Abeysekara'];

const usedPhones = new Set();
function phone() {
  let p;
  do p = `+947${pickOne(['0', '1', '2', '5', '6', '7', '8'])}${String(between(0, 9999999)).padStart(7, '0')}`;
  while (usedPhones.has(p));
  usedPhones.add(p);
  return p;
}

const tierOf = (lifetime) => [...DEFAULT_TIERS].reverse().find((t) => lifetime >= t.minPoints);

// Simulates a member's history in memory: batches, ledger, redemptions.
function simulateMember(tenant, rewards, opts) {
  const _id = new mongoose.Types.ObjectId();
  const joined = opts.joinedDaysAgo;
  const c = {
    _id, tenantId: tenant._id, name: opts.name, phone: phone(),
    email: rand() < 0.5 ? `${opts.name.split(' ')[0].toLowerCase()}${between(1, 99)}@mail.lk` : '',
    birthday: opts.birthday || { month: between(1, 12), day: between(1, 28) },
    optIn: rand() < 0.9, createdAt: ago(joined), lastCheckinAt: null, lastBirthdayYear: null,
  };
  const batches = [];
  const txns = [];
  const reds = [];
  let balance = 0;
  let lifetime = 0;

  const earn = (when, points, source, extra = {}) => {
    const d = atVisitTime(when);
    batches.push({
      _id: new mongoose.Types.ObjectId(), tenantId: tenant._id, customerId: _id, points, remaining: points, source,
      earnedAt: d, expiresAt: new Date(d.getTime() + 365 * DAY), warned: false,
    });
    txns.push({ tenantId: tenant._id, customerId: _id, type: 'earn', source, points, createdAt: d, ...extra });
    balance += points;
    lifetime += points;
  };
  const spend = (when, reward) => {
    let left = reward.pointsCost;
    const d = atVisitTime(when);
    for (const b of [...batches].sort((x, y) => x.expiresAt - y.expiresAt)) {
      if (b.expiresAt <= d || !b.remaining) continue;
      const take = Math.min(b.remaining, left);
      b.remaining -= take;
      left -= take;
      if (!left) break;
    }
    balance -= reward.pointsCost;
    txns.push({ tenantId: tenant._id, customerId: _id, type: 'redeem', points: -reward.pointsCost, rewardId: reward._id, note: reward.name, createdAt: d });
    reds.push({ tenantId: tenant._id, customerId: _id, rewardId: reward._id, rewardName: reward.name, pointsSpent: reward.pointsCost, status: 'completed', createdAt: d });
  };

  earn(joined, tenant.settings.welcomeBonus, 'welcome', { note: 'Welcome bonus' });
  const visits = opts.visits ?? between(2, 14);
  const days = Array.from({ length: visits }, () => between(0, Math.max(0, joined - 1))).sort((a, b) => b - a);
  for (const day of days) {
    if (rand() < 0.3) {
      earn(day, tenant.settings.checkinPoints, 'checkin', { note: 'QR check-in' });
      c.lastCheckinAt = ago(day);
      continue;
    }
    const amount = between(6, 90) * 100 + pickOne([0, 50]);
    const mult = tierOf(lifetime).multiplier * (opts.bigSpender ? 1.25 : 1);
    const pts = Math.floor(Math.floor(amount / tenant.settings.lkrPerPoint) * mult);
    if (pts > 0) earn(day, pts, 'purchase', { amountLkr: amount, multiplier: mult });
    const affordable = rewards.filter((r) => r.pointsCost <= balance && (!r.minTier || DEFAULT_TIERS.findIndex((t) => t.name === r.minTier) <= DEFAULT_TIERS.indexOf(tierOf(lifetime))));
    if (affordable.length && rand() < 0.3) spend(Math.max(0, day - 1), pickOne(affordable));
  }
  if (opts.extraLifetime) earn(joined - 1, opts.extraLifetime, 'adjust', { type: 'adjust', note: 'Migrated from old card' });

  // Replay every redemption in date order so the batches follow the same FIFO rule as the
  // live app (a batch added late, like the migrated one above, would otherwise be skipped).
  for (const b of batches) b.remaining = b.points;
  for (const r of [...reds].sort((x, y) => x.createdAt - y.createdAt)) {
    let left = r.pointsSpent;
    const byExpiry = [...batches].sort((x, y) => x.expiresAt - y.expiresAt);
    // first pass: batches that existed at the time; second pass covers seed visits that
    // were given random times on the same day, so totals always match the balance
    for (const strict of [true, false]) {
      for (const b of byExpiry) {
        if (!left) break;
        if ((strict && b.earnedAt > r.createdAt) || b.expiresAt <= r.createdAt || !b.remaining) continue;
        const take = Math.min(b.remaining, left);
        b.remaining -= take;
        left -= take;
      }
    }
  }

  c.pointsBalance = balance;
  c.lifetimePoints = lifetime;
  c.tier = tierOf(lifetime).name;
  return { customer: c, batches, txns, reds };
}

async function createTenant({ name, slug, plan, logo, color, tagline, owner, extraUsers = [], status = 'active', createdDaysAgo, at, address = '' }) {
  const tenant = await Tenant.create({
    name, slug, plan, planStatus: status, branding: { logo, color, tagline },
    ...(at ? { location: { type: 'Point', coordinates: [at[1], at[0]] }, address } : {}),
    renewsAt: plan === 'free' ? null : new Date(now + between(5, 28) * DAY), createdAt: ago(createdDaysAgo),
  });
  const hash = await bcrypt.hash('Demo@1234', 10);
  await User.create([
    { tenantId: tenant._id, name: owner.name, email: owner.email, role: 'owner', passwordHash: hash, createdAt: tenant.createdAt },
    ...extraUsers.map((u) => ({ tenantId: tenant._id, name: u.name, email: u.email, role: 'staff', passwordHash: hash })),
  ]);
  // Monthly payments since joining (for revenue charts)
  if (plan !== 'free') {
    const payments = [];
    for (let m = Math.floor(createdDaysAgo / 30); m >= 0; m--) {
      payments.push({
        tenantId: tenant._id, reference: `seed_${slug}_${m}`, plan, amount: PLANS[plan].price * 100,
        currency: 'lkr', source: 'demo', createdAt: ago(m * 30 + between(0, 3)),
      });
    }
    await Payment.insertMany(payments);
  }
  return tenant;
}

async function addMembers(tenant, rewards, count, special = []) {
  const all = { customers: [], batches: [], txns: [], reds: [] };
  const add = (r) => {
    all.customers.push(r.customer);
    all.batches.push(...r.batches);
    all.txns.push(...r.txns);
    all.reds.push(...r.reds);
  };
  special.forEach((opts) => add(simulateMember(tenant, rewards, opts)));
  for (let i = 0; i < count; i++) {
    // Older members bring points from the old paper card, so tiers have a realistic mix
    const joinedDaysAgo = rand() < 0.55 ? between(1, 95) : between(96, 300);
    const r = rand();
    const extraLifetime = joinedDaysAgo < 96 ? 0 : r < 0.18 ? between(4800, 6500) : r < 0.75 ? between(700, 2500) : 0;
    add(simulateMember(tenant, rewards, {
      name: `${pickOne(FIRST)} ${pickOne(LAST)}`,
      joinedDaysAgo,
      bigSpender: rand() < 0.15,
      extraLifetime,
    }));
  }
  await Customer.insertMany(all.customers);
  await PointBatch.insertMany(all.batches);
  await Transaction.insertMany(all.txns);
  await Redemption.insertMany(all.reds);
  return all;
}

export async function seedDatabase({ reset = false } = {}) {
  if (reset) {
    await Promise.all(
      [Campaign, Customer, Message, Payment, PointBatch, Redemption, Reward, Tenant, Transaction, User, WebhookEvent]
        .map((m) => m.deleteMany({})),
    );
  }
  seed = 42;
  usedPhones.clear();

  await User.create({
    name: 'Platform Admin', email: 'admin@loyalty360.app', role: 'superadmin', tenantId: null,
    passwordHash: await bcrypt.hash('Admin@123', 10),
  });

  // ---- Brew & Bean Café (main demo merchant, Pro) ----
  const cafe = await createTenant({
    name: 'Brew & Bean Café', slug: 'brew-and-bean', plan: 'pro', logo: 'coffee', color: '#ca8a04',
    tagline: 'Every cup brings you closer to a free one', createdDaysAgo: 320,
    at: [6.9108, 79.8607], address: '42 Flower Road, Colombo 07',
    owner: { name: 'Nimal Perera', email: 'merchant@demo.com' },
    extraUsers: [{ name: 'Sachini (Cashier)', email: 'staff@demo.com' }],
  });
  const cafeRewards = await Reward.insertMany([
    { tenantId: cafe._id, name: 'Free Coffee', icon: 'coffee', pointsCost: 150, description: 'Any regular hot coffee' },
    { tenantId: cafe._id, name: 'Butter Croissant', icon: 'croissant', pointsCost: 120 },
    { tenantId: cafe._id, name: 'Cake Slice', icon: 'cake', pointsCost: 300, description: 'Chocolate or carrot cake' },
    { tenantId: cafe._id, name: '10% Off Your Bill', icon: 'percent', pointsCost: 400 },
    { tenantId: cafe._id, name: 'Free Lunch Set', icon: 'sandwich', pointsCost: 600, stock: 25 },
    { tenantId: cafe._id, name: 'Brew & Bean Mug', icon: 'gift', pointsCost: 900, stock: 10, minTier: 'Gold' },
    { tenantId: cafe._id, name: 'Barista Masterclass', icon: 'graduation-cap', pointsCost: 2500, stock: 4, minTier: 'Platinum' },
    { tenantId: cafe._id, name: 'Iced Latte (summer)', icon: 'cold', pointsCost: 200, active: false },
  ]);
  const today = localParts();
  const cafeData = await addMembers(cafe, cafeRewards, 46, [
    { name: 'Kasun Jayasinghe', joinedDaysAgo: 290, visits: 40, bigSpender: true, extraLifetime: 4200 },
    { name: 'Dilani Fernando', joinedDaysAgo: 200, visits: 28, bigSpender: true, extraLifetime: 900 },
    // Birthday today: "Run jobs now" in Settings gives her the birthday bonus
    { name: 'Tharushi Silva', joinedDaysAgo: 60, visits: 6, birthday: { month: today.month, day: today.day } },
  ]);

  // Points about to expire / already expired, so the nightly job has work to do
  const k = cafeData.customers[0];
  const expired = { tenantId: cafe._id, customerId: k._id, points: 180, remaining: 180, source: 'purchase', earnedAt: ago(370), expiresAt: ago(5) };
  const expiring = { tenantId: cafe._id, customerId: k._id, points: 120, remaining: 120, source: 'purchase', earnedAt: ago(361), expiresAt: new Date(now + 4 * DAY) };
  await PointBatch.insertMany([expired, expiring]);
  await Transaction.insertMany([
    { tenantId: cafe._id, customerId: k._id, type: 'earn', source: 'purchase', points: 180, amountLkr: 18000, createdAt: ago(370) },
    { tenantId: cafe._id, customerId: k._id, type: 'earn', source: 'purchase', points: 120, amountLkr: 12000, createdAt: ago(361) },
  ]);
  await Customer.updateOne({ _id: k._id }, { $inc: { pointsBalance: 300, lifetimePoints: 300 } });

  await Campaign.insertMany([
    { tenantId: cafe._id, name: 'Double Points Week', type: 'multiplier', multiplier: 2, startsAt: ago(2), endsAt: new Date(now + 5 * DAY), status: 'active', announcedAt: ago(2) },
    { tenantId: cafe._id, name: 'Gold Member Rush', type: 'multiplier', multiplier: 1.5, targetTier: 'Gold', startsAt: new Date(now + 3 * DAY), endsAt: new Date(now + 10 * DAY), status: 'scheduled' },
    { tenantId: cafe._id, name: 'Avurudu Bonus Drop', type: 'bonus', bonusPoints: 200, startsAt: ago(40), status: 'ended', bonusDelivered: true, deliveredCount: 31, announcedAt: ago(40) },
  ]);

  // Message log (demo mode)
  const templates = {
    welcome: (c) => `Welcome to Brew & Bean Café! You've joined our rewards club and got 100 bonus points.`,
    earned: (c, p) => `Brew & Bean Café: You earned ${p} points. Your balance is now ${c.pointsBalance} points.`,
    redeemed: (c) => `Brew & Bean Café: You redeemed "Free Coffee" for 150 points.`,
  };
  const recentTx = cafeData.txns.filter((t) => t.createdAt > ago(20)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 45);
  const byId = new Map(cafeData.customers.map((c) => [String(c._id), c]));
  const msgs = recentTx.map((t) => {
    const c = byId.get(String(t.customerId));
    const tpl = t.source === 'welcome' ? 'welcome' : t.type === 'redeem' ? 'redeemed' : 'earned';
    return {
      tenantId: cafe._id, customerId: c._id, channel: 'whatsapp', to: c.phone, template: tpl,
      body: templates[tpl](c, t.points), status: 'demo', createdAt: t.createdAt,
    };
  });
  await Message.insertMany(msgs);
  const month = new Date().toISOString().slice(0, 7);
  await Tenant.updateOne({ _id: cafe._id }, { $set: { usage: { month, messagesSent: msgs.filter((m) => m.createdAt.toISOString().startsWith(month)).length } } });

  // ---- Spice Garden (Starter plan demo) ----
  const spice = await createTenant({
    name: 'Spice Garden', slug: 'spice-garden', plan: 'starter', logo: 'soup', color: '#ea580c',
    tagline: 'Authentic Sri Lankan flavours', createdDaysAgo: 75,
    at: [7.2936, 80.6413], address: '15 Dalada Veediya, Kandy',
    owner: { name: 'Ruwan Bandara', email: 'starter@demo.com' },
  });
  const spiceRewards = await Reward.insertMany([
    { tenantId: spice._id, name: 'Free Papadam Basket', icon: 'utensils', pointsCost: 80 },
    { tenantId: spice._id, name: 'Watalappan Dessert', icon: 'ice-cream', pointsCost: 250 },
    { tenantId: spice._id, name: 'Rice & Curry for Two', icon: 'soup', pointsCost: 700, stock: 15 },
    { tenantId: spice._id, name: 'Family Feast 20% Off', icon: 'percent', pointsCost: 1200, minTier: 'Gold' },
  ]);
  await addMembers(spice, spiceRewards, 18);
  await Campaign.create({ tenantId: spice._id, name: 'Lunch Hour Triple', type: 'multiplier', multiplier: 3, startsAt: ago(1), endsAt: new Date(now + 2 * DAY), status: 'active' });

  // ---- Other businesses (super admin view) ----
  const others = [
    ['Glow Beauty Salon', 'glow-salon', 'business', 'scissors', '#db2777', 210, 25, 'active', [6.8939, 79.8553], 'Duplication Road, Colombo 03'],
    ['FitZone Gym', 'fitzone-gym', 'pro', 'dumbbell', '#16a34a', 150, 22, 'active', [6.8721, 79.8890], 'High Level Road, Nugegoda'],
    ['Book Nook', 'book-nook', 'free', 'book', '#0891b2', 30, 8, 'active', [6.0329, 80.2168], 'Church Street, Galle Fort'],
    ['Urban Threads', 'urban-threads', 'starter', 'shirt', '#4f46e5', 95, 12, 'active', [6.9022, 79.8536], 'Liberty Plaza, Colombo 03'],
    ['Sunrise Bakery', 'sunrise-bakery', 'pro', 'croissant', '#d97706', 260, 20, 'active', [7.2095, 79.8384], 'Main Street, Negombo'],
    ['Quick Mart Kandy', 'quick-mart', 'starter', 'cart', '#64748b', 120, 6, 'suspended', [7.2906, 80.6337], 'Peradeniya Road, Kandy'],
    ['Lanka Pet Care', 'lanka-pet-care', 'free', 'paw', '#0d9488', 12, 5, 'active', [6.8511, 79.8653], 'Galle Road, Dehiwala'],
  ];
  for (const [name, slug, plan, logo, color, days, members, status, at, address] of others) {
    const t = await createTenant({
      name, slug, plan, logo, color, tagline: '', createdDaysAgo: days, status, at, address,
      owner: { name: `${name} Owner`, email: `owner@${slug}.demo` },
    });
    const rw = await Reward.insertMany([
      { tenantId: t._id, name: 'Loyalty Gift', icon: 'gift', pointsCost: 200 },
      { tenantId: t._id, name: 'VIP Discount', icon: 'tag', pointsCost: 600 },
    ]);
    await addMembers(t, rw, members);
  }

  console.log('Demo data ready. Logins: merchant@demo.com / Demo@1234, starter@demo.com / Demo@1234, admin@loyalty360.app / Admin@123');
}

// CLI: node src/seed.js --reset
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { connectDb } = await import('./db.js');
  await connectDb();
  await seedDatabase({ reset: process.argv.includes('--reset') });
  await mongoose.disconnect();
}
