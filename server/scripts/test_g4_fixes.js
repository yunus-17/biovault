import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'http://localhost:5000/api';
let cookieJar = '';
let csrfToken = '';

async function request(url, options = {}) {
  const headers = { ...options.headers };
  if (cookieJar) headers['cookie'] = cookieJar;
  if (csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(options.method)) {
    headers['x-csrf-token'] = csrfToken;
  }
  headers['origin'] = 'http://localhost:5173';

  const res = await fetch(url, { ...options, headers });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const parts = setCookie.split(',').map((s) => s.split(';')[0].trim());
    cookieJar = parts.join('; ');
  }
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

async function run() {
  console.log('=== G4 FIXES REGRESSION TEST SUITE ===');

  await mongoose.connect(process.env.MONGODB_URI);
  const { default: AdminUser } = await import('file:///d:/biovault/server/src/models/AdminUser.js');

  const tempUser = 'test_admin_' + Date.now();
  const tempPass = 'TestAdminPass123!@#';
  const hash = await AdminUser.hashPassword(tempPass);
  await new AdminUser({
    username: tempUser,
    passwordHash: hash,
    role: 'superadmin',
    isActive: true,
  }).save();
  console.log(`✓ Temporary test admin created: ${tempUser}`);

  try {
    // 1. Admin Login
    const loginRes = await request(`${BASE_URL}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: tempUser,
        password: tempPass,
      }),
    });
    if (loginRes.status !== 200) throw new Error(`Login failed: ${loginRes.text}`);
    csrfToken = loginRes.json.csrfToken;
    console.log('✓ Admin authenticated successfully, CSRF token acquired');

  // 3. List enquiries & verify status counters
  const listRes = await request(`${BASE_URL}/admin/enquiries`);
  if (listRes.status !== 200) throw new Error(`List enquiries failed: ${listRes.text}`);
  console.log('✓ GET /api/admin/enquiries returned 200');
  console.log('  Counts:', listRes.json.counts);
  if (listRes.json.counts.all !== 9) throw new Error(`Expected all=9, got ${listRes.json.counts.all}`);
  if (listRes.json.counts.new !== 9) throw new Error(`Expected new=9, got ${listRes.json.counts.new}`);
  if (listRes.json.counts.read !== 0) throw new Error(`Expected read=0, got ${listRes.json.counts.read}`);

  // Verify status filtering works for 'new'
  const filterNewRes = await request(`${BASE_URL}/admin/enquiries?status=new`);
  if (filterNewRes.json.enquiries.length !== 9) {
    throw new Error(`Expected 9 enquiries with status=new filter, got ${filterNewRes.json.enquiries.length}`);
  }
  console.log('✓ Status filter "new" correctly returned 9 enquiries');

  // Verify every returned enquiry has a valid status badge string
  for (const enq of listRes.json.enquiries) {
    if (!enq.status || enq.status !== 'new') {
      throw new Error(`Enquiry ${enq.enquiryReference} has invalid status: ${enq.status}`);
    }
  }
  console.log('✓ All 9 enquiries have valid normalized status="new"');

  // 4. Test Public Contact Form submission (verifies public integration remains intact)
  console.log('\nTesting public contact form submission...');
  const testContactPayload = {
    fullName: 'G4 Test Investigator',
    email: 'test.investigator@biovault-testing.org',
    phone: '9876543210',
    institution: 'Biotechnology Quality Assurance Lab',
    subject: 'Automated G4 Status Workflow Verification',
    message: 'Testing auto-read transition, notes persistence, and public compatibility.',
  };

  const contactRes = await request(`${BASE_URL}/enquiries`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(testContactPayload),
  });
  if (contactRes.status !== 201) throw new Error(`Public contact submit failed: ${contactRes.text}`);
  const createdRef = contactRes.json.enquiryReference;
  console.log(`✓ Public contact form submitted successfully: ${createdRef}`);

  // 5. Verify status counter increments for 'new'
  const listAfterSubmit = await request(`${BASE_URL}/admin/enquiries`);
  if (listAfterSubmit.json.counts.new !== 10) {
    throw new Error(`Expected new=10 after test submit, got ${listAfterSubmit.json.counts.new}`);
  }
  console.log('✓ Status counters updated: new=10, all=10');

  // 6. Test Detail fetch -> Auto-read transition & readAt recording
  console.log('\nTesting detail fetch & auto-read transition...');
  const detailRes1 = await request(`${BASE_URL}/admin/enquiries/${createdRef}`);
  if (detailRes1.status !== 200) throw new Error(`Detail fetch failed: ${detailRes1.text}`);
  const enqDetail1 = detailRes1.json.enquiry;
  if (enqDetail1.status !== 'read') {
    throw new Error(`Expected auto-read status='read', got '${enqDetail1.status}'`);
  }
  if (!enqDetail1.readAt) {
    throw new Error(`Expected readAt timestamp to be recorded, got '${enqDetail1.readAt}'`);
  }
  const firstReadAt = enqDetail1.readAt;
  console.log(`✓ Enquiry auto-transitioned from "new" to "read" upon detail inspection.`);
  console.log(`  readAt timestamp recorded: ${firstReadAt}`);

  // 7. Verify opening enquiry second time does NOT change readAt timestamp
  const detailRes2 = await request(`${BASE_URL}/admin/enquiries/${createdRef}`);
  const enqDetail2 = detailRes2.json.enquiry;
  if (enqDetail2.readAt !== firstReadAt) {
    throw new Error(`readAt changed on subsequent inspection! Initial: ${firstReadAt}, Second: ${enqDetail2.readAt}`);
  }
  console.log('✓ Opening enquiry second time preserved original readAt timestamp (recorded only once)');

  // 8. Test Admin Notes update & persistence
  console.log('\nTesting admin notes update & persistence...');
  const notePayload = 'Verified by QA test suite. Follow up required next Tuesday.';
  const notesRes = await request(`${BASE_URL}/admin/enquiries/${createdRef}/notes`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ adminNotes: notePayload }),
  });
  if (notesRes.status !== 200) throw new Error(`Update notes failed: ${notesRes.text}`);
  console.log('✓ Admin notes saved successfully');

  // Re-fetch to ensure persistence
  const detailRes3 = await request(`${BASE_URL}/admin/enquiries/${createdRef}`);
  if (detailRes3.json.enquiry.adminNotes !== notePayload) {
    throw new Error(`Notes did not persist! Expected "${notePayload}", got "${detailRes3.json.enquiry.adminNotes}"`);
  }
  console.log('✓ Admin notes persisted upon re-fetching');

  // 9. Test Status Workflow Transitions (In Progress -> Resolved)
  console.log('\nTesting status transitions (In Progress -> Resolved)...');
  const patchProgRes = await request(`${BASE_URL}/admin/enquiries/${createdRef}/status`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'in_progress' }),
  });
  if (patchProgRes.status !== 200) throw new Error(`Transition to in_progress failed: ${patchProgRes.text}`);
  if (patchProgRes.json.enquiry.status !== 'in_progress') throw new Error('Status not in_progress');
  console.log('✓ Status transition to "in_progress" verified');

  const patchResolvedRes = await request(`${BASE_URL}/admin/enquiries/${createdRef}/status`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'resolved' }),
  });
  if (patchResolvedRes.status !== 200) throw new Error(`Transition to resolved failed: ${patchResolvedRes.text}`);
  if (patchResolvedRes.json.enquiry.status !== 'resolved') throw new Error('Status not resolved');
  if (!patchResolvedRes.json.enquiry.resolvedAt) throw new Error('resolvedAt timestamp missing');
  console.log(`✓ Status transition to "resolved" verified with resolvedAt: ${patchResolvedRes.json.enquiry.resolvedAt}`);

    // 10. Clean up isolated test fixture directly from DB
    console.log('\nCleaning up isolated test fixture...');
    const db = mongoose.connection.db;
    const deleteResult = await db.collection('enquiries').deleteOne({ enquiryReference: createdRef });
    console.log(`✓ Cleaned up test fixture ${createdRef} (deletedCount: ${deleteResult.deletedCount})`);

    // 11. Final verification of original 9 customer enquiries
    const finalCount = await db.collection('enquiries').countDocuments({});
    console.log(`Final enquiry count in database: ${finalCount}`);
    if (finalCount !== 9) {
      throw new Error(`Expected exactly 9 customer enquiries, got ${finalCount}`);
    }
    const statusSummary = await db.collection('enquiries').aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]).toArray();
    console.log('Final database status summary:', statusSummary);

    console.log('\n=== ALL REGRESSION TESTS PASSED CLEANLY ===');
  } finally {
    const { default: AdminUser } = await import('file:///d:/biovault/server/src/models/AdminUser.js');
    await AdminUser.deleteOne({ username: tempUser });
    console.log(`✓ Cleaned up temporary test admin: ${tempUser}`);
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
