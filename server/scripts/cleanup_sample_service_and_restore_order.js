import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  // 1. Check bookings for sampple-service-1
  const bookingCount = await db.collection('bookings').countDocuments({
    $or: [
      { 'services.serviceSlug': 'sampple-service-1' },
      { serviceSlug: 'sampple-service-1' },
    ],
  });
  console.log(`Bookings referencing "sampple-service-1": ${bookingCount}`);

  // 2. Delete test fixture "sampple service 1"
  const delRes = await db.collection('services').deleteOne({ slug: 'sampple-service-1' });
  console.log(`Deleted test fixture "sampple-service-1" (count: ${delRes.deletedCount})`);

  // 3. Restore Glycerol Stocking Service sortOrder back to 16
  const updateRes = await db.collection('services').updateOne(
    { slug: 'glycerol-stocking-service' },
    { $set: { sortOrder: 16 } }
  );
  console.log(`Updated "glycerol-stocking-service" sortOrder to 16 (matched: ${updateRes.matchedCount}, modified: ${updateRes.modifiedCount})`);

  // 4. Verify all 16 services and their sortOrder
  const allServices = await db.collection('services').find({}).sort({ sortOrder: 1 }).toArray();
  console.log(`\nVerified Total Services: ${allServices.length}`);
  for (const s of allServices) {
    console.log(`[Order: ${s.sortOrder}] "${s.name}" | price: ${s.price} (${s.priceUnit || 'no unit'}) | status: ${s.priceStatus}`);
  }

  await mongoose.disconnect();
}

main().catch(console.error);
