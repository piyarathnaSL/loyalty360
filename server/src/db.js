import mongoose from 'mongoose';
import { config } from './config.js';

export async function connectDb() {
  if (!config.mongoUri) throw new Error('MONGODB_URI is required in production');
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 60000 });
  // Create collections and build indexes up front (unique indexes protect tenant data).
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
  const host = mongoose.connection.host;
  console.log(`MongoDB connected (${host === '127.0.0.1' ? 'local' : host})`);
}

// Runs fn inside a multi-document transaction. Everything succeeds or nothing is saved.
export async function withTxn(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
