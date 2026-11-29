import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';
import GalleryItem from '../src/models/GalleryItem.js';
import { removeGalleryObject } from '../src/services/storage/galleryStorage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'http://127.0.0.1:5000/api';
let cookieJar = '';
let csrfToken = '';

const createdTestItemIds = [];
const uploadedObjectsToClean = [];

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(url, options = {}) {
  const headers = { ...options.headers };
  if (cookieJar) headers['cookie'] = cookieJar;
  if (csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(options.method)) {
    headers['x-csrf-token'] = csrfToken;
  }
  headers['origin'] = 'http://localhost:5173';

  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { ...options, headers });
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
      if (setCookies && setCookies.length > 0 && setCookies[0]) {
        const parts = setCookies.map((s) => s.split(';')[0].trim());
        cookieJar = parts.join('; ');
      }
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {}
      return { status: res.status, headers: res.headers, text, json };
    } catch (err) {
      lastError = err;
      await sleep(1000);
    }
  }
  throw lastError;
}

async function run() {
  console.log('===============================================================');
  console.log('   BIOVAULT MODULE G7: SUPABASE STORAGE & GALLERY AUDIT TESTS');
  console.log('===============================================================\n');

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 30000 });
  const db = mongoose.connection.db;
  console.log('   ✓ Database connection established');

  // Record baseline counts of existing collections
  const preBookings = await db.collection('bookings').countDocuments({});
  const preEnquiries = await db.collection('enquiries').countDocuments({});
  const preServices = await db.collection('services').countDocuments({});
  console.log(`   Baseline: ${preBookings} bookings, ${preEnquiries} enquiries, ${preServices} services\n`);

  // 1. UNAUTHORIZED ACCESS REJECTION
  console.log('1. AUTHENTICATION ENFORCEMENT');
  const unauthList = await request(`${BASE_URL}/admin/gallery`);
  if (unauthList.status !== 401) {
    throw new Error(`Expected 401 for unauth GET /admin/gallery, got ${unauthList.status}`);
  }
  const unauthUpload = await fetch(`${BASE_URL}/admin/gallery/upload`, { method: 'POST' });
  if (unauthUpload.status !== 401) {
    throw new Error(`Expected 401 for unauth POST /admin/gallery/upload, got ${unauthUpload.status}`);
  }
  console.log('   ✓ Unauthorized gallery list & upload rejected with 401\n');

  // Provision temporary admin
  const tempUser = 'g7_qa_admin_' + Date.now();
  const tempPass = 'G7AuditPass123!@#';
  const hash = await AdminUser.hashPassword(tempPass);
  await new AdminUser({ username: tempUser, passwordHash: hash, role: 'superadmin', isActive: true }).save();

  try {
    const loginRes = await request(`${BASE_URL}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: tempUser, password: tempPass }),
    });
    if (loginRes.status !== 200) throw new Error(`Login failed: ${loginRes.text}`);
    csrfToken = loginRes.json.csrfToken;
    console.log(`   ✓ Admin authenticated: ${tempUser}, CSRF token acquired`);

    // 2. CSRF PROTECTION
    console.log('\n2. CSRF PROTECTION VERIFICATION');
    const csrfReject = await fetch(`${BASE_URL}/admin/gallery`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieJar, origin: 'http://localhost:5173' },
      body: JSON.stringify({ title: 'CSRF Test', category: 'Lab', imageUrl: 'https://example.com/a.jpg' }),
    });
    if (csrfReject.status !== 403) {
      throw new Error(`Expected 403 Forbidden without CSRF token, got ${csrfReject.status}`);
    }
    console.log('   ✓ Mutation without X-CSRF-Token rejected with 403 Forbidden');

    // 3. FILE VALIDATION (INVALID TYPE & > 5 MB)
    console.log('\n3. FILE SIGNATURE & SIZE VALIDATION');
    const fakeBuffer = Buffer.from('<?php echo "not an image"; ?>', 'utf8');
    const fakeForm = new FormData();
    fakeForm.append('image', new Blob([fakeBuffer], { type: 'image/jpeg' }), 'fake.jpg');
    const fakeRes = await request(`${BASE_URL}/admin/gallery/upload`, {
      method: 'POST',
      body: fakeForm,
    });
    if (fakeRes.status !== 400) {
      throw new Error(`Expected 400 for disguised non-image file, got ${fakeRes.status}`);
    }
    console.log('   ✓ Disguised non-image rejected by magic-byte validation (400)');

    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0xff);
    oversizedBuffer[0] = 0xff;
    oversizedBuffer[1] = 0xd8;
    oversizedBuffer[2] = 0xff;
    const bigForm = new FormData();
    bigForm.append('image', new Blob([oversizedBuffer], { type: 'image/jpeg' }), 'huge.jpg');
    const bigRes = await request(`${BASE_URL}/admin/gallery/upload`, {
      method: 'POST',
      body: bigForm,
    });
    if (bigRes.status !== 400) {
      throw new Error(`Expected 400 for > 5 MB file, got ${bigRes.status}`);
    }
    console.log('   ✓ Oversized (> 5 MB) file rejected (400)');

    // 4. SUPABASE STORAGE UPLOAD & PUBLIC URL ACCESSIBILITY
    console.log('\n4. SUPABASE STORAGE UPLOAD & PUBLIC ACCESSIBILITY');
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
      0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
      0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01,
      0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00,
      0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    const pngForm = new FormData();
    pngForm.append('image', new Blob([pngBuffer], { type: 'image/png' }), 'g7_test_lab.png');

    const uploadRes1 = await request(`${BASE_URL}/admin/gallery/upload`, {
      method: 'POST',
      body: pngForm,
    });
    if (uploadRes1.status !== 200 || !uploadRes1.json?.imageUrl) {
      throw new Error(`Upload 1 failed (${uploadRes1.status}): ${uploadRes1.text}`);
    }
    const up1 = uploadRes1.json;
    uploadedObjectsToClean.push({ storageProvider: up1.storageProvider, storageKey: up1.storageKey });
    console.log(`   ✓ Uploaded PNG via provider="${up1.storageProvider}"`);

    if (up1.storageProvider !== 'supabase') {
      throw new Error(`Expected storageProvider="supabase", got "${up1.storageProvider}"`);
    }

    const publicFetch1 = await fetch(up1.imageUrl);
    if (publicFetch1.status !== 200) {
      throw new Error(`Public Supabase URL returned HTTP ${publicFetch1.status}`);
    }
    console.log('   ✓ Uploaded Supabase image URL verified publicly accessible (HTTP 200)');

    // 5. CREATE GALLERY ITEMS IN MONGODB
    console.log('\n5. MONGODB METADATA CREATION & LISTING');
    const createRes1 = await request(`${BASE_URL}/admin/gallery`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'G7 QA Test Equipment Alpha',
        description: 'Temporary test gallery record for G7 verification.',
        category: 'Equipment',
        imageUrl: up1.imageUrl,
        imageAlt: 'G7 QA Test Equipment Alpha alt',
        storageProvider: up1.storageProvider,
        storageKey: up1.storageKey,
        mimeType: up1.mimeType,
        fileSize: up1.fileSize,
        isActive: true,
      }),
    });
    if (createRes1.status !== 201) throw new Error(`Create 1 failed: ${createRes1.text}`);
    const item1 = createRes1.json.item;
    createdTestItemIds.push(item1._id);

    // Upload a second JPEG for reorder & replacement testing
    const jpegBuffer = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
      0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
      0xff, 0xd9,
    ]);
    const jpegForm = new FormData();
    jpegForm.append('image', new Blob([jpegBuffer], { type: 'image/jpeg' }), 'g7_test_team.jpg');
    const uploadRes2 = await request(`${BASE_URL}/admin/gallery/upload`, { method: 'POST', body: jpegForm });
    if (uploadRes2.status !== 200) throw new Error(`Upload 2 failed: ${uploadRes2.text}`);
    const up2 = uploadRes2.json;
    uploadedObjectsToClean.push({ storageProvider: up2.storageProvider, storageKey: up2.storageKey });

    const createRes2 = await request(`${BASE_URL}/admin/gallery`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'G7 QA Test Team Beta',
        description: 'Second temporary test record.',
        category: 'Team',
        imageUrl: up2.imageUrl,
        imageAlt: 'G7 QA Test Team Beta alt',
        storageProvider: up2.storageProvider,
        storageKey: up2.storageKey,
        mimeType: up2.mimeType,
        fileSize: up2.fileSize,
        isActive: true,
      }),
    });
    if (createRes2.status !== 201) throw new Error(`Create 2 failed: ${createRes2.text}`);
    const item2 = createRes2.json.item;
    createdTestItemIds.push(item2._id);
    console.log(`   ✓ Created 2 test gallery items in MongoDB (orders ${item1.sortOrder}, ${item2.sortOrder})`);

    // 6. EDIT, SAFE IMAGE REPLACEMENT & REORDER
    console.log('\n6. EDIT, SAFE IMAGE REPLACEMENT & REORDERING');
    const webpBuffer = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x20, 0x0e, 0x00, 0x00, 0x00, 0x30, 0x01, 0x00, 0x9d,
      0x01, 0x2a, 0x01, 0x00, 0x01, 0x00, 0x02, 0x00, 0x34, 0x25,
    ]);
    const webpForm = new FormData();
    webpForm.append('image', new Blob([webpBuffer], { type: 'image/webp' }), 'g7_test_replace.webp');
    const uploadRes3 = await request(`${BASE_URL}/admin/gallery/upload`, { method: 'POST', body: webpForm });
    if (uploadRes3.status !== 200) throw new Error(`Upload 3 failed: ${uploadRes3.text}`);
    const up3 = uploadRes3.json;
    uploadedObjectsToClean.push({ storageProvider: up3.storageProvider, storageKey: up3.storageKey });

    const editRes = await request(`${BASE_URL}/admin/gallery/${item1._id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'G7 QA Test Equipment Alpha Updated',
        imageUrl: up3.imageUrl,
        storageProvider: up3.storageProvider,
        storageKey: up3.storageKey,
        mimeType: up3.mimeType,
        fileSize: up3.fileSize,
      }),
    });
    if (editRes.status !== 200 || editRes.json.item.title !== 'G7 QA Test Equipment Alpha Updated') {
      throw new Error(`Edit failed: ${editRes.text}`);
    }
    const publicFetch3 = await fetch(up3.imageUrl);
    if (publicFetch3.status !== 200) throw new Error('Replacement image URL not accessible');
    console.log('   ✓ Edited title & safely replaced image in Supabase + MongoDB');

    // Reorder item2 up
    const reorderRes = await request(`${BASE_URL}/admin/gallery/reorder`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemId: item2._id, direction: 'up' }),
    });
    if (reorderRes.status !== 200) throw new Error(`Reorder failed: ${reorderRes.text}`);
    console.log('   ✓ Gallery reorder succeeded');

    // 7. DEACTIVATION & PUBLIC API (GET /api/gallery)
    console.log('\n7. PUBLIC API & DEACTIVATION FILTERING');
    const pubBefore = await (await fetch(`${BASE_URL}/gallery`)).json();
    const item1Public = pubBefore.items.find((i) => i._id === item1._id);
    if (!item1Public) throw new Error('Active item1 missing from public GET /api/gallery');
    if (item1Public.storageKey !== undefined || item1Public.storageProvider !== undefined) {
      throw new Error('Public GET /api/gallery exposed internal storageKey or storageProvider!');
    }
    console.log('   ✓ Public GET /api/gallery returns active items without internal storage keys');

    // Deactivate item1
    const deactRes = await request(`${BASE_URL}/admin/gallery/${item1._id}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isActive: false }),
    });
    if (deactRes.status !== 200) throw new Error(`Deactivate failed: ${deactRes.text}`);

    const pubAfter = await (await fetch(`${BASE_URL}/gallery`)).json();
    if (pubAfter.items.some((i) => i._id === item1._id)) {
      throw new Error('Deactivated gallery item appeared in public GET /api/gallery!');
    }
    console.log('   ✓ Deactivated item excluded from public GET /api/gallery');

    // Confirm DELETE endpoint does not exist
    const delRes = await request(`${BASE_URL}/admin/gallery/${item1._id}`, { method: 'DELETE' });
    if (delRes.status !== 404) {
      throw new Error(`Expected 404 for removed DELETE route, got ${delRes.status}`);
    }
    console.log('   ✓ No DELETE endpoint exists (404 Not Found)');

    // 8. EXISTING SERVICES, BOOKINGS & ENQUIRIES INTEGRITY
    console.log('\n8. EXISTING DATA & SERVICE API PRESERVATION');
    const pubServices = await fetch(`${BASE_URL}/services`);
    if (pubServices.status !== 200) throw new Error(`Public /api/services returned ${pubServices.status}`);
    const postBookings = await db.collection('bookings').countDocuments({});
    const postEnquiries = await db.collection('enquiries').countDocuments({});
    const postServices = await db.collection('services').countDocuments({});
    if (postBookings !== preBookings || postEnquiries !== preEnquiries || postServices !== preServices) {
      throw new Error('Existing bookings, enquiries, or services count changed!');
    }
    console.log(`   ✓ Preserved: ${postBookings} bookings, ${postEnquiries} enquiries, ${postServices} services`);
    console.log('   ✓ Public /api/services verified 200 OK\n');

    console.log('===============================================================');
    console.log('   ALL MODULE G7 SUPABASE & GALLERY TESTS PASSED (100%)');
    console.log('===============================================================\n');
  } finally {
    // Clean up ONLY test gallery records and test storage objects created during this run
    if (createdTestItemIds.length > 0) {
      await GalleryItem.deleteMany({ _id: { $in: createdTestItemIds } });
      console.log(`✓ Cleaned up ${createdTestItemIds.length} test GalleryItem document(s) from MongoDB`);
    }
    for (const obj of uploadedObjectsToClean) {
      await removeGalleryObject(obj);
    }
    console.log(`✓ Cleaned up test upload object(s) from storage`);

    await AdminUser.deleteOne({ username: tempUser });
    console.log(`✓ Cleaned up temporary test admin: ${tempUser}`);
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('\n❌ G7 AUDIT FAILED:', err);
  process.exit(1);
});
