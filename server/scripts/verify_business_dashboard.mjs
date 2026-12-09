import assert from 'assert';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'http://127.0.0.1:5000/api';
const ORIGIN = 'http://localhost:5173';

async function run() {
  console.log('=== BIOVAULT BUSINESS DASHBOARD VERIFICATION ===');
  await mongoose.connect(process.env.MONGODB_URI);

  // 1. Unauthenticated guard
  const unauthRes = await fetch(`${BASE_URL}/admin/dashboard/overview`);
  assert.strictEqual(unauthRes.status, 401, 'Unauthenticated dashboard overview must return 401');
  console.log('1. [PASS] Unauthenticated request rejected with 401');

  const tempUser = `dash_qa_${Date.now()}`;
  const tempPass = 'DashQaPass123!@#';
  const hash = await AdminUser.hashPassword(tempPass);
  const createdAdmin = await AdminUser.create({
    username: tempUser,
    passwordHash: hash,
    role: 'superadmin',
    isActive: true,
  });

  let cookie = '';
  try {
    const loginRes = await fetch(`${BASE_URL}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ username: tempUser, password: tempPass }),
    });
    assert.strictEqual(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie') || '';
    const match = setCookie.match(/biovault\.sid=[^;]+/);
    assert.ok(match, 'Session cookie must be issued');
    cookie = match[0];
    const loginJson = await loginRes.json();
    const csrfToken = loginJson.csrfToken;

    const authedGet = async (urlPath) => {
      const res = await fetch(`${BASE_URL}${urlPath}`, {
        headers: { cookie, origin: ORIGIN },
      });
      return { status: res.status, data: await res.json() };
    };

    // 2. Test all 4 date ranges
    const r7 = await authedGet('/admin/dashboard/overview?range=7d');
    const r30 = await authedGet('/admin/dashboard/overview?range=30d');
    const r90 = await authedGet('/admin/dashboard/overview?range=90d');
    const rAll = await authedGet('/admin/dashboard/overview?range=all');

    for (const r of [r7, r30, r90, rAll]) {
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.data.meta.timezone, 'Asia/Kolkata');
    }

    assert.strictEqual(r7.data.meta.granularity, 'daily');
    assert.strictEqual(r7.data.bookings.overTime.length, 7);
    assert.strictEqual(r30.data.meta.granularity, 'daily');
    assert.strictEqual(r30.data.bookings.overTime.length, 30);
    assert.strictEqual(r90.data.meta.granularity, 'weekly');
    assert.ok(r90.data.bookings.overTime.length >= 13);
    assert.strictEqual(rAll.data.meta.granularity, 'monthly');
    console.log('2. [PASS] Date filters (7d, 30d, 90d, all) and Asia/Kolkata buckets verified');

    // 3. Verify all-time KPIs & Attention Required against MongoDB
    const all = rAll.data;
    assert.strictEqual(all.kpis.totalBookings, 35);
    assert.strictEqual(all.kpis.totalEnquiries, 9);
    assert.strictEqual(all.kpis.activeServices, 16);
    assert.strictEqual(all.services.inactiveCount, 1);
    assert.strictEqual(all.gallery.activeCount, 10);

    // Attention Required must be identical across 7d and all
    assert.deepStrictEqual(r7.data.attentionRequired, all.attentionRequired);
    assert.strictEqual(all.attentionRequired.pendingBookings, 34);
    assert.strictEqual(all.attentionRequired.unreadEnquiries, 8);
    assert.strictEqual(all.attentionRequired.failedBookingNotifications, 6);
    assert.strictEqual(all.attentionRequired.failedEnquiryNotifications, 0);
    console.log('3. [PASS] KPIs, catalogue snapshots, and range-independent Attention Required verified');

    // 4. Verify unique customer count matches G6 normalized email logic
    const db = mongoose.connection.db;
    const [bEmails, eEmails] = await Promise.all([
      db.collection('bookings').distinct('email'),
      db.collection('enquiries').distinct('email'),
    ]);
    const uniqueSet = new Set(
      [...bEmails, ...eEmails]
        .map((e) => (typeof e === 'string' ? e.trim().toLowerCase() : ''))
        .filter(Boolean),
    );
    assert.strictEqual(all.kpis.uniqueCustomers, uniqueSet.size);
    console.log(`4. [PASS] Unique customers (${all.kpis.uniqueCustomers}) matches normalized email identity`);

    // 5. Verify no PII / secrets in dashboard response
    for (const b of all.recentActivity.bookings) {
      assert.strictEqual(b.email, undefined);
      assert.strictEqual(b.phone, undefined);
      assert.strictEqual(b.receiptTokenHash, undefined);
      assert.strictEqual(b.duplicateKey, undefined);
    }
    for (const e of all.recentActivity.enquiries) {
      assert.strictEqual(e.email, undefined);
      assert.strictEqual(e.phone, undefined);
    }
    console.log('5. [PASS] No customer email, phone, or internal secrets exposed in dashboard response');

    // 6. Verify DB preservation
    const [bCount, eCount, sCount, gCount, samle2] = await Promise.all([
      db.collection('bookings').countDocuments(),
      db.collection('enquiries').countDocuments(),
      db.collection('services').countDocuments(),
      db.collection('galleryitems').countDocuments(),
      db.collection('services').findOne({ slug: 'samle-2' }),
    ]);
    assert.strictEqual(bCount, 35);
    assert.strictEqual(eCount, 9);
    assert.strictEqual(sCount, 17);
    assert.strictEqual(gCount, 10);
    assert.strictEqual(samle2?.isActive, false);
    console.log('6. [PASS] DB preservation verified (35 bookings, 9 enquiries, 17 services, samle 2 inactive, 10 gallery)');

    // Logout test session
    await fetch(`${BASE_URL}/admin/auth/logout`, {
      method: 'POST',
      headers: { cookie, origin: ORIGIN, 'x-csrf-token': csrfToken },
    });
  } finally {
    await AdminUser.deleteOne({ _id: createdAdmin._id });
    await mongoose.disconnect();
    console.log('   [CLEANUP] Temporary QA admin removed');
  }

  console.log('=== ALL BUSINESS DASHBOARD CHECKS PASSED ===');
}

run().catch(async (err) => {
  console.error('DASHBOARD VERIFICATION FAILED:', err);
  try {
    await mongoose.disconnect();
  } catch {
    // ignore
  }
  process.exit(1);
});
