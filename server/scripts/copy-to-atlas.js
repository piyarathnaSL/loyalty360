// Copies the local Loyalty360 database to MongoDB Atlas: every collection, every
// document and every index (TTL and unique included), so Atlas looks exactly like local.
//
//   1. Put the Atlas connection string in server/.env as ATLAS_URI=...
//   2. npm run copy-to-atlas            (stops if Atlas already has Loyalty360 data)
//      npm run copy-to-atlas -- --replace   (wipes the Atlas copy first, then copies again)
//
// The connection string is never printed.
import 'dotenv/config';
import mongoose from 'mongoose';

const { MongoClient } = mongoose.mongo;
const SOURCE = process.env.COPY_SOURCE_URI || 'mongodb://127.0.0.1:27099/loyalty360?replicaSet=rs0&directConnection=true';
const TARGET = process.env.ATLAS_URI;
const DB = process.env.COPY_DB_NAME || 'loyalty360';
const TARGET_DB = process.env.COPY_TARGET_DB || DB;
const replace = process.argv.includes('--replace');

if (!TARGET) {
  console.error('ATLAS_URI is empty. Add your Atlas connection string to server/.env first.');
  process.exit(1);
}

const src = new MongoClient(SOURCE);
const dst = new MongoClient(TARGET);

try {
  await src.connect();
  await dst.connect();
  const from = src.db(DB);
  const to = dst.db(TARGET_DB);

  const names = (await from.listCollections({ type: 'collection' }).toArray()).map((c) => c.name).sort();
  const existing = (await to.listCollections().toArray()).map((c) => c.name);
  const clash = names.filter((n) => existing.includes(n));
  if (clash.length && !replace) {
    console.error(`Atlas already has ${clash.length} of these collections. Run again with --replace to overwrite them.`);
    process.exit(1);
  }

  for (const name of names) {
    if (clash.includes(name)) await to.collection(name).drop();
    const docs = await from.collection(name).find().toArray();
    if (docs.length) await to.collection(name).insertMany(docs, { ordered: false });
    else await to.createCollection(name);

    const indexes = (await from.collection(name).indexes()).filter((i) => i.name !== '_id_');
    for (const { key, v, ns, ...options } of indexes) await to.collection(name).createIndex(key, options);

    const copied = await to.collection(name).countDocuments();
    console.log(`${name.padEnd(14)} ${String(copied).padStart(5)} documents, ${indexes.length + 1} indexes ${copied === docs.length ? 'ok' : 'MISMATCH'}`);
  }
  console.log(`Done: ${names.length} collections copied to the "${TARGET_DB}" database.`);
} catch (err) {
  console.error('Copy failed:', err.message);
  process.exitCode = 1;
} finally {
  await src.close();
  await dst.close();
}
