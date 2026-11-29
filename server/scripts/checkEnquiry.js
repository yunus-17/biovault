// checkEnquiry.js
import { MongoClient } from 'mongodb';
import { env } from '../src/config/env.js';

(async () => {
  const client = new MongoClient(env.mongodbUri, { useNewUrlParser: true, useUnifiedTopology: true });
  try {
    await client.connect();
    const db = client.db();
    const enquiry = await db.collection('enquiries')
      .find()
      .sort({ createdAt: -1 })
      .limit(1)
      .toArray();
    console.log('Latest enquiry:', JSON.stringify(enquiry[0], null, 2));
  } catch (e) {
    console.error('Error:', e);
  } finally {
    await client.close();
  }
})();