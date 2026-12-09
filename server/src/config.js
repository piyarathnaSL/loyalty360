import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

const whatsappFrom = process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886';

export const config = {
  isProd,
  // Production hosts (Render) set PORT. In development the API always uses 4000 (or API_PORT),
  // because the Vite proxy expects it and some tools set PORT for the web server.
  port: isProd ? Number(process.env.PORT) || 4000 : Number(process.env.API_PORT) || 4000,
  // Development falls back to the local replica set started by `npm run db`.
  mongoUri:
    process.env.MONGODB_URI ||
    (isProd ? '' : 'mongodb://127.0.0.1:27099/loyalty360?replicaSet=rs0&directConnection=true'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  timezone: 'Asia/Colombo',
  polar: {
    accessToken: process.env.POLAR_ACCESS_TOKEN || '',
    webhookSecret: process.env.POLAR_WEBHOOK_SECRET || '',
    apiBase:
      process.env.POLAR_SERVER === 'production'
        ? 'https://api.polar.sh/v1'
        : 'https://sandbox-api.polar.sh/v1',
    products: {
      starter: process.env.POLAR_PRODUCT_STARTER || '',
      pro: process.env.POLAR_PRODUCT_PRO || '',
      business: process.env.POLAR_PRODUCT_BUSINESS || '',
    },
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    smsFrom: process.env.TWILIO_SMS_FROM || '',
    whatsappFrom: whatsappFrom.startsWith('whatsapp:') ? whatsappFrom : `whatsapp:${whatsappFrom}`,
  },
};

export const polarConfigured = () => Boolean(config.polar.accessToken);
export const twilioConfigured = () => Boolean(config.twilio.accountSid && config.twilio.authToken);

// Plan limits. null = unlimited. price is LKR per month (must match the Polar products).
export const CURRENCY = 'lkr';
export const PLANS = {
  free: { key: 'free', name: 'Free', price: 0, customers: 20, messages: 50, staff: 1 },
  starter: { key: 'starter', name: 'Starter', price: 1500, customers: 50, messages: 200, staff: 2 },
  pro: { key: 'pro', name: 'Pro', price: 4500, customers: 1000, messages: 2000, staff: 5 },
  business: { key: 'business', name: 'Business', price: 8500, customers: null, messages: null, staff: null },
};
export const PLAN_ORDER = ['free', 'starter', 'pro', 'business'];

export const DEFAULT_TIERS = [
  { name: 'Silver', minPoints: 0, multiplier: 1 },
  { name: 'Gold', minPoints: 1000, multiplier: 1.25 },
  { name: 'Platinum', minPoints: 5000, multiplier: 1.5 },
];
