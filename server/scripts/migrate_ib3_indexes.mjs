/**
 * BIOVAULT Module I-B3 — Safe Production Index Migration & Verification Script
 *
 * Manages the explicit creation and verification of EmailOutbox indexes when
 * production Mongoose autoIndex is disabled.
 *
 * Indexes managed on `email_outbox`:
 *   1. { jobId: 1 }                        -> idx_outbox_job_id_unique (unique)
 *   2. { dedupeKey: 1 }                    -> idx_outbox_dedupe_key_unique (unique)
 *   3. { status: 1, nextRetryAt: 1 }       -> idx_outbox_due_poll
 *   4. { status: 1, leaseExpiresAt: 1 }    -> idx_outbox_stale_lease
 *   5. { entityType: 1, entityId: 1 }      -> idx_outbox_entity_lookup
 *
 * Usage:
 *   node scripts/migrate_ib3_indexes.mjs --dry-run    (Inspect conflicts & existing indexes only)
 *   node scripts/migrate_ib3_indexes.mjs --apply      (Run duplicate checks & create missing indexes)
 *
 * Safe to rerun (idempotent). Never modifies documents or deletes existing indexes.
 */

import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';

export const IB3_INDEX_SPECS = Object.freeze([
  {
    collection: 'email_outbox',
    keys: { jobId: 1 },
    options: { unique: true, name: 'idx_outbox_job_id_unique' },
  },
  {
    collection: 'email_outbox',
    keys: { dedupeKey: 1 },
    options: { unique: true, name: 'idx_outbox_dedupe_key_unique' },
  },
  {
    collection: 'email_outbox',
    keys: { status: 1, nextRetryAt: 1 },
    options: { name: 'idx_outbox_due_poll' },
  },
  {
    collection: 'email_outbox',
    keys: { status: 1, leaseExpiresAt: 1 },
    options: { name: 'idx_outbox_stale_lease' },
  },
  {
    collection: 'email_outbox',
    keys: { entityType: 1, entityId: 1 },
    options: { name: 'idx_outbox_entity_lookup' },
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

export async function runIb3IndexMigration(db, { dryRun = true } = {}) {
  const conflicts = [];

  for (const [collectionName, field] of [
    ['email_outbox', 'jobId'],
    ['email_outbox', 'dedupeKey'],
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
      message: 'Duplicate data conflicts detected in email_outbox. Existing documents were NOT modified.',
    };
  }

  const created = [];
  const verified = [];

  for (const spec of IB3_INDEX_SPECS) {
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

  console.log(`[migration] BIOVAULT Module I-B3 Index Migration (mode: ${dryRun ? 'DRY-RUN' : 'APPLY'})`);

  const connected = await connectDatabase();
  if (!connected) {
    console.error('[migration] Failed to connect to MongoDB.');
    process.exit(1);
  }

  try {
    const result = await runIb3IndexMigration(mongoose.connection.db, { dryRun });
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) {
      process.exitCode = 1;
    }
  } finally {
    await disconnectDatabase();
  }
}
