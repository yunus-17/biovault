import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const SNAPSHOT_PATH = 'C:/Users/yunus/.gemini/antigravity/brain/c5fc13f6-3c1a-42bf-917a-f0705af74a10/scratch/enquiries_pre_migration_snapshot.json';

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB Atlas');

  const db = mongoose.connection.db;
  const collection = db.collection('enquiries');

  // Verify snapshot exists
  if (!fs.existsSync(SNAPSHOT_PATH)) {
    throw new Error(`Snapshot not found at ${SNAPSHOT_PATH}`);
  }
  const snapshotData = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
  console.log(`Verified pre-migration snapshot with ${snapshotData.length} records.`);

  // Check pre-migration state
  const totalBefore = await collection.countDocuments({});
  console.log(`Current enquiries count in DB before migration: ${totalBefore}`);
  if (totalBefore !== 9) {
    throw new Error(`Expected 9 enquiries before migration, found ${totalBefore}`);
  }

  // Safe migration: target only missing, null, or empty status fields
  const filter = {
    $or: [
      { status: { $exists: false } },
      { status: null },
      { status: '' },
    ],
  };

  const update = {
    $set: {
      status: 'new',
      adminNotes: '',
      readAt: null,
      resolvedAt: null,
      statusUpdatedAt: null,
      statusUpdatedBy: '',
    },
  };

  console.log('Executing safe backfill migration...');
  const result = await collection.updateMany(filter, update);

  console.log(`Migration result:`);
  console.log(`- Matched Count: ${result.matchedCount}`);
  console.log(`- Modified Count: ${result.modifiedCount}`);
  console.log(`- Acknowledged: ${result.acknowledged}`);

  // Post-migration verification
  const enquiriesAfter = await collection.find({}).sort({ createdAt: -1 }).toArray();
  console.log(`Total enquiries after migration: ${enquiriesAfter.length}`);
  if (enquiriesAfter.length !== 9) {
    throw new Error(`Document count mismatch after migration: expected 9, got ${enquiriesAfter.length}`);
  }

  // Count by status
  const countAll = await collection.countDocuments({});
  const countNew = await collection.countDocuments({ status: 'new' });
  const countRead = await collection.countDocuments({ status: 'read' });
  const countInProgress = await collection.countDocuments({ status: 'in_progress' });
  const countResolved = await collection.countDocuments({ status: 'resolved' });

  console.log(`\nPost-migration status counts:`);
  console.log(`- All: ${countAll}`);
  console.log(`- New: ${countNew}`);
  console.log(`- Read: ${countRead}`);
  console.log(`- In Progress: ${countInProgress}`);
  console.log(`- Resolved: ${countResolved}`);

  // Validate customer data integrity against pre-migration snapshot
  console.log(`\nVerifying customer data integrity against snapshot:`);
  for (const snap of snapshotData) {
    const after = enquiriesAfter.find((e) => e._id.toString() === snap._id.toString());
    if (!after) {
      throw new Error(`Enquiry missing after migration: ${snap.enquiryReference}`);
    }

    const fieldsToVerify = ['enquiryReference', 'fullName', 'email', 'phone', 'institution', 'subject', 'message'];
    for (const f of fieldsToVerify) {
      if (after[f] !== snap[f]) {
        throw new Error(`Data corruption detected in ${snap.enquiryReference} field ${f}: was "${snap[f]}", now "${after[f]}"`);
      }
    }
    // Verify createdAt timestamp preserved
    if (new Date(after.createdAt).getTime() !== new Date(snap.createdAt).getTime()) {
      throw new Error(`Timestamp altered in ${snap.enquiryReference}!`);
    }

    console.log(`✓ ${after.enquiryReference}: Verified pristine integrity. Status is now "${after.status}", adminNotes: "${after.adminNotes}"`);
  }

  console.log('\nAll 9 enquiries verified intact with zero customer data modification.');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
