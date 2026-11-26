import mongoose from 'mongoose';
import { connectDatabase } from '../config/db.js';
import { ensureSeededServices } from './servicesSeed.js';

async function run() {
  const connected = await connectDatabase();
  if (!connected) {
    console.error('[seed] Aborted: unable to connect to MongoDB.');
    process.exitCode = 1;
    return;
  }

  try {
    const summary = await ensureSeededServices();
    console.log(
      `[seed] Complete. Inserted: ${summary.inserted}, Preserved existing: ${summary.skipped}, Total defined: ${summary.totalDefined}`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

run();
