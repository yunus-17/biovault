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
  const s = await db.collection('services').findOne({ slug: 'sampple-service-1' });
  console.log(JSON.stringify(s, null, 2));
  await mongoose.disconnect();
}

main().catch(console.error);
