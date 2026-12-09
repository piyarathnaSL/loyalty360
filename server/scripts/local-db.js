// Starts a local single-node MongoDB replica set for development.
// Replica set = multi-document transactions work, just like on Atlas.
// Skipped automatically when MONGODB_URI is set in server/.env.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

if (process.env.MONGODB_URI) {
  console.log('MONGODB_URI is set, so the local database is not needed.');
  process.exit(0);
}

const { MongoMemoryReplSet } = await import('mongodb-memory-server');

const dbPath = path.resolve('.data/db');
fs.mkdirSync(dbPath, { recursive: true });

const replSet = await MongoMemoryReplSet.create({
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
  instanceOpts: [{ port: 27099, dbPath, storageEngine: 'wiredTiger' }],
});

console.log(`Local MongoDB running at ${replSet.getUri()} (data saved in server/.data)`);

const stop = async () => {
  await replSet.stop({ doCleanup: false });
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
