/**
 * BIOVAULT Module I-B2 — Safe Production Index Migration & Verification Script
 *
 * Manages the explicit creation and verification of idempotency indexes when
 * production Mongoose autoIndex is disabled.
 *
 * Indexes managed:
 *   1. idempotency_records: { key: 1 } -> idx_idempotency_key_unique (unique)
 *   2. idempotency_records: { initRequestId: 1 } -> idx_idempotency_init_request_unique (unique)
 *   3. idempotency_records: { expiresAt: 1 } -> idx_idempotency_expires_ttl (expireAfterSeconds: 0)
 *   4. abandoned_idempotency_keys: { key: 1 } -> idx_abandoned_key_unique (unique)
 *   5. bookings: { idempotencyKey: 1 } -> idx_booking_idempotency_key_sparse (unique, sparse)
 *
 * Usage:
 *   node scripts/migrate_ib2_indexes.mjs --dry-run    (Inspect conflicts & existing indexes only)
 *   node scripts/migrate_ib2_indexes.mjs --apply      (Run duplicate checks & create missing indexes)
 *
 * Safe to rerun (idempotent). Never modifies documents or deletes existing indexes.
 */

import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';

export const IB2_INDEX_SPECS = Object.freeze([
  {
    collection: 'idempotency_records',
    keys: { key: 1 },
    options: { unique: true, name: 'idx_idempotency_key_unique' },
  },
  {
    collection: 'idempotency_records',
    keys: { initRequestId: 1 },
    options: { unique: true, name: 'idx_idempotency_init_request_unique' },
  },
  {
    collection: 'idempotency_records',
    keys: { expiresAt: 1 },
    options: { expireAfterSeconds: 0, name: 'idx_idempotency_expires_ttl' },
  },
  {
    collection: 'abandoned_idempotency_keys',
    keys: { key: 1 },
    options: { unique: true, name: 'idx_abandoned_key_unique' },
  },
  {
    collection: 'bookings',
    keys: { idempotencyKey: 1 },
    options: { unique: true, sparse: true, name: 'idx_booking_idempotency_key_sparse' },
  },
]);

async function checkDuplicateField(db, collectionName, fieldName) {
  const collections = await db.listCollections({ name: collectionName }).toArray();
  if (collections.length === 0) return [];

  return db
    .collection(collectionName)
    .aggregate([
      { $match: { [fieldName]: { $exists: true, $ne: null } } },
      { $group: { _id: `$${fieldName}`, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $limit: 20 },
    ])
    .toArray();
}

export async function runIb2IndexMigration(db, { dryRun = true } = {}) {
  const conflicts = [];

  for (const [collectionName, field] of [
    ['bookings', 'idempotencyKey'],
    ['idempotency_records', 'key'],
    ['idempotency_records', 'initRequestId'],
    ['abandoned_idempotency_keys', 'key'],
  ]) {
    const dupes = await checkDuplicateField(db, collectionName, field);
    if (dupes.length > 0) {
      conflicts.push({ collection: collectionName, field, count: dupes.length });
    }
  }

  if (conflicts.length > 0) {
    return {
      ok: false,
      dryRun,
      conflicts,
      created: [],
      verified: [],
      message: 'Duplicate data conflicts detected. Existing documents were NOT modified.',
    };
  }

  const created = [];
  const verified = [];

  for (const spec of IB2_INDEX_SPECS) {
    const existingCols = await db.listCollections({ name: spec.collection }).toArray();
    if (existingCols.length === 0 && !dryRun) {
      await db.createCollection(spec.collection);
    }

    let existingIndexes = [];
    if (existingCols.length > 0 || !dryRun) {
      existingIndexes = await db.collection(spec.collection).indexes();
    }

    const alreadyPresent = existingIndexes.some((idx) => idx.name === spec.options.name);

    if (!alreadyPresent && !dryRun) {
      await db.collection(spec.collection).createIndex(spec.keys, spec.options);
      created.push(`${spec.collection}.${spec.options.name}`);
      existingIndexes = await db.collection(spec.collection).indexes();
    }

    const nowPresent = existingIndexes.some((idx) => idx.name === spec.options.name);
    verified.push({
      collection: spec.collection,
      name: spec.options.name,
      present: nowPresent,
    });
  }

  return {
    ok: true,
    dryRun,
    conflicts: [],
    created,
    verified,
  };
}

const isMainEntry =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainEntry) {
  const apply = process.argv.includes('--apply');
  const dryRun = !apply;

  console.log(`[migration] BIOVAULT Module I-B2 Index Migration (mode: ${dryRun ? 'DRY-RUN' : 'APPLY'})`);

  const connected = await connectDatabase();
  if (!connected) {
    console.error('[migration] Failed to connect to MongoDB.');
    process.exit(1);
  }

  try {
    const result = await runIb2IndexMigration(mongoose.connection.db, { dryRun });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) {
      process.exitCode = 1;
    }
  } finally {
    await disconnectDatabase();
  }
}
