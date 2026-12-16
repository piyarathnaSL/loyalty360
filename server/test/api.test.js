// End-to-end tests: a throwaway in-memory MongoDB replica set (so transactions work),
// the real API server on top of it, and real HTTP calls. Atlas is never touched.
// Run: npm test   (from the project root or the server folder)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4100 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}/api`;

let replSet;
let server;
let db;
const tokens = {};

async function call(method, url, { token, body } = {}) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function login(email, password = 'Demo@1234') {
  const r = await call('POST', '/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.data)}`);
  return r.data.token;
}

before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uri = replSet.getUri('loyalty360_test');

  // Empty keys = no real WhatsApp, SMS or Polar calls during tests (dotenv never overrides these)
  server = spawn(process.execPath, ['src/index.js'], {
    cwd: serverDir,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      MONGODB_URI: uri,
      API_PORT: String(PORT),
      JWT_SECRET: 'test-secret',
      WHATSAPP_TOKEN: '', WHATSAPP_PHONE_NUMBER_ID: '', WHATSAPP_APP_SECRET: '',
      TWILIO_ACCOUNT_SID: '', TWILIO_AUTH_TOKEN: '',
      POLAR_ACCESS_TOKEN: '', POLAR_WEBHOOK_SECRET: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });

  // The server seeds the demo data on an empty database, then starts listening
  const deadline = Date.now() + 180_000;
  for (;;) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) break;
    } catch {}
    if (Date.now() > deadline || server.exitCode != null) throw new Error(`Server did not start:\n${log}`);
    await new Promise((r) => setTimeout(r, 500));
  }

  await mongoose.connect(uri);
  db = mongoose.connection.db;
  tokens.owner = await login('merchant@demo.com');
  tokens.staff = await login('staff@demo.com');
  tokens.otherOwner = await login('starter@demo.com');
});

after(async () => {
  await mongoose.disconnect().catch(() => {});
  server?.kill();
  await replSet?.stop();
});

// Helper: a fresh member at Brew & Bean, added by the cashier
let phoneSeq = 1000;
async function newMember(name = 'Test Member') {
  phoneSeq += 1;
  const r = await call('POST', '/customers', { token: tokens.staff, body: { name, phone: `07100${phoneSeq}0`.slice(0, 10), optIn: true } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
}

describe('points formula', () => {
  test('a new member gets the welcome bonus', async () => {
    const m = await newMember();
    const tenant = await db.collection('tenants').findOne({ slug: 'brew-and-bean' });
    assert.equal(m.pointsBalance, tenant.settings.welcomeBonus);
  });

  test('purchase points = floor(floor(LKR / rate) x tier x campaign)', async () => {
    const m = await newMember();
    const { data: today } = await call('GET', '/pos/today', { token: tokens.staff });
    const tenant = await db.collection('tenants').findOne({ slug: 'brew-and-bean' });
    const tierMult = tenant.tiers.find((t) => t.name === m.tier).multiplier;
    const camp = today.campaigns.find((c) => !c.targetTier || c.targetTier === m.tier);
    const mult = Math.round(tierMult * (camp?.multiplier || 1) * 100) / 100;
    const expected = Math.floor(Math.floor(2500 / tenant.settings.lkrPerPoint) * mult);

    const r = await call('POST', `/customers/${m._id}/purchase`, { token: tokens.staff, body: { amountLkr: 2500 } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.points, expected);
    assert.equal(r.data.customer.pointsBalance, m.pointsBalance + expected);
  });

  test('a bill too small to earn a point is refused', async () => {
    const m = await newMember();
    const r = await call('POST', `/customers/${m._id}/purchase`, { token: tokens.staff, body: { amountLkr: 50 } });
    assert.equal(r.status, 400);
  });
});

describe('redeeming: oldest points first, all-or-nothing', () => {
  test('redeeming spends the batch that expires first', async () => {
    const m = await newMember(); // welcome batch first
    await call('POST', `/customers/${m._id}/purchase`, { token: tokens.staff, body: { amountLkr: 20000 } });
    const { data: rewards } = await call('GET', '/rewards', { token: tokens.staff });
    const reward = rewards.filter((r) => r.active && !r.minTier && (r.stock == null || r.stock > 0)).sort((a, b) => a.pointsCost - b.pointsCost)[0];
    assert.ok(reward, 'needs an open reward');

    const r = await call('POST', `/customers/${m._id}/redeem`, { token: tokens.staff, body: { rewardId: reward._id } });
    assert.equal(r.status, 200, JSON.stringify(r.data));

    const batches = await db.collection('pointbatches').find({ customerId: new mongoose.Types.ObjectId(m._id) }).sort({ expiresAt: 1 }).toArray();
    const welcome = batches[0];
    const purchase = batches[1];
    const fromWelcome = Math.min(welcome.points, reward.pointsCost);
    assert.equal(welcome.remaining, welcome.points - fromWelcome, 'oldest batch is used first');
    assert.equal(purchase.remaining, purchase.points - (reward.pointsCost - fromWelcome));
  });

  test('not enough points: refused, and nothing changes', async () => {
    const m = await newMember();
    const { data: rewards } = await call('GET', '/rewards', { token: tokens.staff });
    const tooDear = rewards.find((r) => r.active && !r.minTier && r.pointsCost > m.pointsBalance);
    const before = await db.collection('transactions').countDocuments({ customerId: new mongoose.Types.ObjectId(m._id) });

    const r = await call('POST', `/customers/${m._id}/redeem`, { token: tokens.staff, body: { rewardId: tooDear._id } });
    assert.equal(r.status, 400);
    const c = await db.collection('customers').findOne({ _id: new mongoose.Types.ObjectId(m._id) });
    assert.equal(c.pointsBalance, m.pointsBalance);
    assert.equal(await db.collection('transactions').countDocuments({ customerId: c._id }), before);
  });

  test('the ledger always adds up to the balance', async () => {
    const m = await newMember();
    await call('POST', `/customers/${m._id}/purchase`, { token: tokens.staff, body: { amountLkr: 7300 } });
    const id = new mongoose.Types.ObjectId(m._id);
    const [sum] = await db.collection('transactions').aggregate([{ $match: { customerId: id } }, { $group: { _id: null, total: { $sum: '$points' } } }]).toArray();
    const c = await db.collection('customers').findOne({ _id: id });
    assert.equal(sum.total, c.pointsBalance);
  });
});

describe('multi-tenant isolation', () => {
  test('another business cannot read our member', async () => {
    const m = await newMember('Private Member');
    const r = await call('GET', `/customers/${m._id}`, { token: tokens.otherOwner });
    assert.equal(r.status, 404);
  });

  test('another business cannot add points to our member', async () => {
    const m = await newMember();
    const r = await call('POST', `/customers/${m._id}/purchase`, { token: tokens.otherOwner, body: { amountLkr: 5000 } });
    assert.equal(r.status, 404);
    const c = await db.collection('customers').findOne({ _id: new mongoose.Types.ObjectId(m._id) });
    assert.equal(c.pointsBalance, m.pointsBalance);
  });

  test("another business's search never shows our members", async () => {
    await newMember('Zyxwv Unique');
    const r = await call('GET', '/customers?q=Zyxwv', { token: tokens.otherOwner });
    assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 0);
  });

  test('a tenantId sent in the request is ignored', async () => {
    const other = await db.collection('tenants').findOne({ slug: { $ne: 'brew-and-bean' } });
    const r = await call('POST', '/customers', { token: tokens.staff, body: { name: 'Sneaky', phone: '0719998887', tenantId: String(other._id) } });
    assert.equal(r.status, 201);
    const brew = await db.collection('tenants').findOne({ slug: 'brew-and-bean' });
    assert.equal(String(r.data.tenantId), String(brew._id));
  });
});

describe('roles', () => {
  test('no token: 401', async () => {
    assert.equal((await call('GET', '/customers')).status, 401);
  });

  for (const url of ['/dashboard', '/insights', '/campaigns', '/messages']) {
    test(`cashier is refused ${url}`, async () => {
      assert.equal((await call('GET', url, { token: tokens.staff })).status, 403);
    });
  }

  test('cashier cannot create rewards', async () => {
    const r = await call('POST', '/rewards', { token: tokens.staff, body: { name: 'Free cake', pointsCost: 10 } });
    assert.equal(r.status, 403);
  });

  test('owner can open the dashboard; cashier can open the till', async () => {
    assert.equal((await call('GET', '/dashboard', { token: tokens.owner })).status, 200);
    assert.equal((await call('GET', '/pos/today', { token: tokens.staff })).status, 200);
  });
});

describe('WhatsApp delivery-status webhook', () => {
  async function sendStatus(id, status, extra = {}) {
    return call('POST', '/webhooks/whatsapp', { body: { entry: [{ changes: [{ value: { statuses: [{ id, status, ...extra }] } }] }] } });
  }

  test('statuses only move forward: sent -> delivered -> read', async () => {
    const tenant = await db.collection('tenants').findOne({ slug: 'brew-and-bean' });
    const { insertedId } = await db.collection('messages').insertOne({
      tenantId: tenant._id, channel: 'whatsapp', to: '+94771234567', template: 'earned', body: 'x',
      status: 'sent', provider: 'meta', providerId: 'wamid.TEST1', createdAt: new Date(),
    });
    const status = async () => (await db.collection('messages').findOne({ _id: insertedId })).status;
    await sendStatus('wamid.TEST1', 'delivered');
    assert.equal(await status(), 'delivered');
    await sendStatus('wamid.TEST1', 'read');
    assert.equal(await status(), 'read');
    await sendStatus('wamid.TEST1', 'delivered'); // arrives late
    assert.equal(await status(), 'read');
  });

  test('a failed delivery stores a readable reason', async () => {
    const tenant = await db.collection('tenants').findOne({ slug: 'brew-and-bean' });
    const { insertedId } = await db.collection('messages').insertOne({
      tenantId: tenant._id, channel: 'whatsapp', to: '+94771234567', template: 'earned', body: 'x',
      status: 'sent', provider: 'meta', providerId: 'wamid.TEST2', createdAt: new Date(),
    });
    await sendStatus('wamid.TEST2', 'failed', { errors: [{ code: 131047 }] });
    const m = await db.collection('messages').findOne({ _id: insertedId });
    assert.equal(m.status, 'failed');
    assert.match(m.error, /24-hour window/);
  });

  test('the verification check refuses a wrong token', async () => {
    const r = await fetch(`${BASE}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`);
    assert.equal(r.status, 403);
  });
});
