import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { INITIAL_SERVICES } from '../src/seed/servicesSeed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function audit() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  const currentServices = await db.collection('services').find({}).sort({ sortOrder: 1, _id: 1 }).toArray();
  console.log(`=== AUDIT: SERVICE INVENTORY ===`);
  console.log(`Total services in MongoDB: ${currentServices.length}`);
  console.log(`Total services in seed: ${INITIAL_SERVICES.length}\n`);

  for (let i = 0; i < currentServices.length; i++) {
    const s = currentServices[i];
    const original = INITIAL_SERVICES.find((orig) => orig.name === s.name);
    console.log(`[Order: ${s.sortOrder}] "${s.name}" (ID: ${s._id})`);
    console.log(`  - Category: ${s.category} | Expected: ${original?.category}`);
    console.log(`  - Slug: ${s.slug}`);
    console.log(`  - Price: ${s.price} | Expected: ${original?.price}`);
    console.log(`  - Price Unit: ${s.priceUnit} | Expected: ${original?.priceUnit}`);
    console.log(`  - Price Status: ${s.priceStatus} | Expected: ${original?.priceStatus}`);
    console.log(`  - Active: ${s.isActive}`);
    console.log(`  - Image: ${s.image || s.images?.[0] || 'NONE'}`);
    console.log(`  - Original Seed sortOrder: ${original?.sortOrder}`);
    if (s.sortOrder !== original?.sortOrder) {
      console.log(`  ⚠️ MISMATCH: current sortOrder is ${s.sortOrder}, seed had ${original?.sortOrder}`);
    }
  }

  await mongoose.disconnect();
}

audit().catch(console.error);
