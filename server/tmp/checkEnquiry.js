const mongoose = require('mongoose');
const uri = process.env.MONGODB_URI.trim();
(async () => {
  try {
    await mongoose.connect(uri, { dbName: 'test' });
    const doc = await mongoose.connection.db.collection('enquiries').findOne({ fullName: 'Alice Test' });
    console.log('found:', doc ? doc.enquiryReference : null);
    await mongoose.disconnect();
  } catch (e) { console.error('err', e); }
})();
