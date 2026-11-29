import mongoose from 'mongoose';
import { readFileSync } from 'fs';

// Parse .env manually
const envText = readFileSync('d:/biovault/server/.env', 'utf8');
const envVars = {};
for (const line of envText.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf('=');
  if (idx === -1) continue;
  envVars[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
}

const uri = envVars['MONGODB_URI'];
if (!uri) throw new Error('MONGODB_URI not found in .env');

await mongoose.connect(uri);
const db = mongoose.connection.db;

const cols = await db.listCollections().toArray();
console.log('\n=== DB COLLECTIONS ===');
for (const c of cols) {
  const count = await db.collection(c.name).countDocuments();
  console.log(`  ${c.name}: ${count} docs`);
}

// Check AdminUser fields
const adminUserSample = await db.collection('adminusers').findOne({}, { projection: { passwordHash: 0 } });
console.log('\n=== ADMIN USER (sample, no hash) ===');
console.log(JSON.stringify(adminUserSample, null, 2));

// Check if AuditLog collection exists
const hasAuditLog = cols.some(c => c.name === 'auditlogs' || c.name === 'audit_logs');
console.log('\n=== AUDIT LOG COLLECTION EXISTS? ===', hasAuditLog);

// Guard collection sample
const guardSample = await db.collection('guards').findOne({});
console.log('\n=== GUARD SAMPLE ===');
console.log(JSON.stringify(guardSample, null, 2));

await mongoose.disconnect();
console.log('\nDone.');
