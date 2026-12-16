import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { config, metaConfigured, polarConfigured, twilioConfigured } from './config.js';
import { connectDb } from './db.js';
import { requireAuth, requireRole, requireTenant } from './middleware/auth.js';
import { User } from './models/index.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import billingRoutes from './routes/billing.js';
import campaignRoutes from './routes/campaigns.js';
import customerRoutes from './routes/customers.js';
import dashboardRoutes from './routes/dashboard.js';
import insightsRoutes from './routes/insights.js';
import messageRoutes from './routes/messages.js';
import posRoutes from './routes/pos.js';
import publicRoutes from './routes/public.js';
import reviewRoutes from './routes/reviews.js';
import rewardRoutes from './routes/rewards.js';
import settingsRoutes from './routes/settings.js';
import webhookRoutes from './routes/webhooks.js';
import { startScheduler } from './services/jobs.js';
import { startChangeStream, streamHandler } from './services/realtime.js';
import { seedDatabase } from './seed.js';

const app = express();
app.set('trust proxy', 1); // behind Render/Railway proxy: correct client IP for rate limits
app.use(cors());

// Webhooks need the raw body for the signature check, so they come before express.json()
app.use('/api/webhooks', express.raw({ type: '*/*', limit: '1mb' }), webhookRoutes);
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (_req, res) =>
  res.json({ ok: true, polar: polarConfigured() ? 'sandbox' : 'demo', twilio: twilioConfigured() ? 'live' : 'demo', whatsappMeta: metaConfigured() ? 'live' : 'demo' }),
);
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);

// Business workspace: logged in + tenant loaded from the token
const tenantApi = [requireAuth, requireTenant];
// Owner-only areas: a cashier (staff) works at the till, not in the business analytics
const ownerApi = [...tenantApi, requireRole('owner')];
app.use('/api/dashboard', ownerApi, dashboardRoutes);
app.use('/api/insights', ownerApi, insightsRoutes);
// Live feed (Server-Sent Events). EventSource cannot send headers, so the token comes in the query string.
const tokenFromQuery = (req, _res, next) => {
  if (!req.headers.authorization && req.query.token) req.headers.authorization = `Bearer ${req.query.token}`;
  next();
};
app.get('/api/realtime/stream', tokenFromQuery, ...tenantApi, streamHandler);
// Cashier and owner: the till (find or add a member, record a purchase, redeem a reward)
app.use('/api/pos', tenantApi, posRoutes);
app.use('/api/customers', tenantApi, customerRoutes);
app.use('/api/rewards', tenantApi, rewardRoutes);
app.use('/api/campaigns', ownerApi, campaignRoutes);
app.use('/api/messages', ownerApi, messageRoutes);
app.use('/api/settings', tenantApi, settingsRoutes);
app.use('/api/billing', tenantApi, requireRole('owner'), billingRoutes);
app.use('/api/reviews', tenantApi, requireRole('owner'), reviewRoutes);
app.use('/api/admin', requireAuth, requireRole('superadmin'), adminRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Production: serve the built React app from client/dist
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Errors -> JSON
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: Object.values(err.errors)[0]?.message || 'Invalid data' });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && config.isProd ? 'Something went wrong' : err.message, ...(err.code && status < 500 ? { code: err.code } : {}) });
});

await connectDb();
if (!(await User.exists({}))) {
  console.log('Empty database: adding demo data...');
  await seedDatabase();
}
startScheduler();
startChangeStream();
app.listen(config.port, () => {
  console.log(`Loyalty360 API on http://localhost:${config.port}`);
  console.log(`Polar: ${polarConfigured() ? 'sandbox' : 'demo checkout'} | Twilio: ${twilioConfigured() ? 'configured' : 'demo mode'} | WhatsApp (Meta): ${metaConfigured() ? 'configured' : 'demo mode'}`);
});
