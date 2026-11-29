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
  const list = await db.collection('services').find({}).sort({ sortOrder: 1, _id: 1 }).toArray();
  console.log(`Total services in DB: ${list.length}`);
  for (const s of list) {
    console.log(`- [order:${s.sortOrder}] "${s.name}" | slug:${s.slug} | cat:${s.category} | price:${s.price} (${s.priceUnit || 'no unit'}) | status:${s.priceStatus} | active:${s.isActive}`);
  }
  await mongoose.disconnect();
}

main().catch(console.error);
