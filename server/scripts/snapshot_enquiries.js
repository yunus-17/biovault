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
  console.log('Connected to MongoDB');

  const db = mongoose.connection.db;
  const collection = db.collection('enquiries');

  const enquiries = await collection.find({}).sort({ createdAt: -1 }).toArray();
  console.log(`Found ${enquiries.length} enquiries in DB.`);

  fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(enquiries, null, 2), 'utf8');
  console.log(`Snapshot safely written to ${SNAPSHOT_PATH}`);

  for (const enq of enquiries) {
    console.log(`- ${enq.enquiryReference}: ${enq.fullName} (${enq.email}) | status in DB: ${enq.status ?? 'MISSING'} | readAt: ${enq.readAt ?? 'MISSING'}`);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
