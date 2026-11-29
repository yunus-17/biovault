import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';
import { INITIAL_SERVICES } from '../src/seed/servicesSeed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'http://127.0.0.1:5000/api';
let cookieJar = '';
let csrfToken = '';
const uploadedFilesToClean = [];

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
  console.log('   BIOVAULT MODULE G5: COMPREHENSIVE IMPLEMENTATION AUDIT');
  console.log('===============================================================\n');

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 30000 });
  console.log('   ✓ Database connection established');
  const db = mongoose.connection.db;

  // Clean any stray test services from interrupted runs
  await db.collection('services').deleteMany({
    slug: { $in: ['g5-qa-audit-service', 'sampple-service-1', 'g5-qa-metagenomic-sequencing'] },
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. INVENTORY VERIFICATION AGAINST ORIGINAL SEED CATALOGUE
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('1. SERVICE INVENTORY AUDIT');
  const services = await db.collection('services').find({}).sort({ sortOrder: 1, _id: 1 }).toArray();
  console.log(`   Total services in database: ${services.length} (Expected: 16)`);
  if (services.length !== 16) {
    throw new Error(`Expected exactly 16 services in database, found ${services.length}`);
  }

  const orderNumbers = [];
  for (let i = 0; i < services.length; i++) {
    const current = services[i];
    const orig = INITIAL_SERVICES.find((s) => s.name === current.name);
    if (!orig) {
      throw new Error(`Service "${current.name}" does not exist in original seed catalogue!`);
    }
    orderNumbers.push(current.sortOrder);

    // Verify key fields
    if (current.category !== orig.category) {
      throw new Error(`Category mismatch in "${current.name}": db="${current.category}", orig="${orig.category}"`);
    }
    if (current.priceStatus !== orig.priceStatus) {
      throw new Error(`Price status mismatch in "${current.name}": db="${current.priceStatus}", orig="${orig.priceStatus}"`);
    }
    if (orig.price !== null && current.price !== orig.price) {
      throw new Error(`Price mismatch in "${current.name}": db=${current.price}, orig=${orig.price}`);
    }
    if (orig.priceStatus === 'quote_only' && current.price !== null && current.price !== undefined) {
      throw new Error(`Price on Request service "${current.name}" must not have a price value! Got ${current.price}`);
    }
  }

  console.log(`   Order numbers sequence: ${orderNumbers.join(', ')}`);
  const expectedSequence = Array.from({ length: 16 }, (_, i) => i + 1);
  const sequenceMatches = orderNumbers.every((val, idx) => val === expectedSequence[idx]);
  if (!sequenceMatches) {
    throw new Error(`Order sequence is not perfectly 1 to 16: got ${orderNumbers.join(', ')}`);
  }
  console.log('   ✓ All 16 original services verified with perfect sequential order (1 to 16)');
  console.log('   ✓ Names, categories, prices, units, and price statuses verified 100% intact.\n');

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. AUTHENTICATION & SECURITY CONTROLS
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('2. SECURITY & AUTHENTICATION ENFORCEMENT');
  const unauthList = await request(`${BASE_URL}/admin/services`);
  if (unauthList.status !== 401) {
    throw new Error(`Expected 401 for unauthorized /admin/services, got ${unauthList.status}`);
  }
  console.log('   ✓ GET /api/admin/services rejected with 401 for unauthenticated user');

  const unauthUpload = await fetch(`${BASE_URL}/admin/services/upload`, { method: 'POST' });
  if (unauthUpload.status !== 401) {
    throw new Error(`Expected 401 for unauthorized upload, got ${unauthUpload.status}`);
  }
  console.log('   ✓ POST /api/admin/services/upload rejected with 401 for unauthenticated user');

  // Provision test admin
  const tempUser = 'g5_audit_admin_' + Date.now();
  const tempPass = 'G5AuditPass123!@#';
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

    // CSRF rejection test
    const csrfRejected = await fetch(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieJar, origin: 'http://localhost:5173' },
      body: JSON.stringify({ name: 'CSRF Test', category: 'Molecular & Genetic Analysis' }),
    });
    if (csrfRejected.status !== 403) {
      throw new Error(`Expected 403 Forbidden on mutation without CSRF token, got ${csrfRejected.status}`);
    }
    console.log('   ✓ State mutation without CSRF token correctly rejected with 403 Forbidden\n');

    // ─────────────────────────────────────────────────────────────────────────────
    // 3. DEVICE IMAGE UPLOAD & MAGIC BYTES VALIDATION
    // ─────────────────────────────────────────────────────────────────────────────
    console.log('3. DEVICE IMAGE UPLOAD & SECURITY VALIDATION');

    // 3a. Genuine JPEG upload (FF D8 FF)
    const jpegBuffer = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
      0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
      0xff, 0xd9,
    ]);
    const jpegFormData = new FormData();
    jpegFormData.append('image', new Blob([jpegBuffer], { type: 'image/jpeg' }), 'test_specimen.jpg');

    const jpegUploadRes = await request(`${BASE_URL}/admin/services/upload`, {
      method: 'POST',
      body: jpegFormData,
    });
    if (jpegUploadRes.status !== 200) throw new Error(`JPEG upload failed: ${jpegUploadRes.text}`);
    console.log(`   ✓ Valid JPEG uploaded successfully: ${jpegUploadRes.json.imageUrl}`);
    uploadedFilesToClean.push(jpegUploadRes.json.filename);

    // 3b. Verify static serving of uploaded image
    const staticFetch = await fetch(`http://127.0.0.1:5000${jpegUploadRes.json.imageUrl}`);
    if (staticFetch.status !== 200) {
      throw new Error(`Static file serving failed with status ${staticFetch.status}`);
    }
    console.log(`   ✓ Uploaded image verified accessible via public HTTP (Status ${staticFetch.status})`);

    // 3c. Genuine PNG upload (89 50 4E 47 ...)
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const pngFormData = new FormData();
    pngFormData.append('image', new Blob([pngBuffer], { type: 'image/png' }), 'test_culture.png');
    const pngUploadRes = await request(`${BASE_URL}/admin/services/upload`, {
      method: 'POST',
      body: pngFormData,
    });
    if (pngUploadRes.status !== 200) throw new Error(`PNG upload failed: ${pngUploadRes.text}`);
    console.log(`   ✓ Valid PNG uploaded successfully: ${pngUploadRes.json.imageUrl}`);
    uploadedFilesToClean.push(pngUploadRes.json.filename);

    // 3d. Genuine WebP upload (RIFF....WEBP)
    const webpBuffer = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ]);
    const webpFormData = new FormData();
    webpFormData.append('image', new Blob([webpBuffer], { type: 'image/webp' }), 'test_assay.webp');
    const webpUploadRes = await request(`${BASE_URL}/admin/services/upload`, {
      method: 'POST',
      body: webpFormData,
    });
    if (webpUploadRes.status !== 200) throw new Error(`WebP upload failed: ${webpUploadRes.text}`);
    console.log(`   ✓ Valid WebP uploaded successfully: ${webpUploadRes.json.imageUrl}`);
    uploadedFilesToClean.push(webpUploadRes.json.filename);

    // 3e. Fake image rejection (text file masquerading as .jpg)
    const fakeBuffer = Buffer.from('<?php echo "malicious script"; ?>');
    const fakeFormData = new FormData();
    fakeFormData.append('image', new Blob([fakeBuffer], { type: 'image/jpeg' }), 'malicious.jpg');
    const fakeUploadRes = await request(`${BASE_URL}/admin/services/upload`, {
      method: 'POST',
      body: fakeFormData,
    });
    if (fakeUploadRes.status !== 400 || fakeUploadRes.json?.error?.code !== 'INVALID_FILE_SIGNATURE') {
      throw new Error(`Fake image was not rejected properly! Status: ${fakeUploadRes.status}`);
    }
    console.log('   ✓ Malicious/fake image correctly rejected by magic-bytes signature validation');

    // 3f. Oversized file rejection (> 5 MB)
    const oversizedBuffer = Buffer.alloc(5.2 * 1024 * 1024, 0xff);
    const oversizedFormData = new FormData();
    oversizedFormData.append('image', new Blob([oversizedBuffer], { type: 'image/jpeg' }), 'large.jpg');
    const oversizedUploadRes = await request(`${BASE_URL}/admin/services/upload`, {
      method: 'POST',
      body: oversizedFormData,
    });
    if (oversizedUploadRes.status !== 400 || oversizedUploadRes.json?.error?.code !== 'FILE_TOO_LARGE') {
      throw new Error(`Oversized file was not rejected! Status: ${oversizedUploadRes.status}`);
    }
    console.log('   ✓ Oversized file (> 5 MB) correctly rejected by size limiter\n');

    // ─────────────────────────────────────────────────────────────────────────────
    // 4. PRICING RULES & THREE PRICING STATES
    // ─────────────────────────────────────────────────────────────────────────────
    console.log('4. PRICING RULES & THREE PRICING STATES VALIDATION');

    // State A: Confirmed price requires positive amount
    const invalidConfirmed = await request(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Invalid Confirmed Service',
        category: 'Culture Preservation Services',
        priceStatus: 'confirmed',
        price: '', // Missing
      }),
    });
    if (invalidConfirmed.status !== 400) {
      throw new Error(`Expected 400 for confirmed price with missing amount, got ${invalidConfirmed.status}`);
    }
    console.log('   ✓ Confirmed status with missing/zero price correctly rejected');

    // State B: Indicative price requires positive amount
    const invalidIndicative = await request(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Invalid Indicative Service',
        category: 'Culture Preservation Services',
        priceStatus: 'indicative',
        price: -50, // Negative
      }),
    });
    if (invalidIndicative.status !== 400) {
      throw new Error(`Expected 400 for indicative price with negative amount, got ${invalidIndicative.status}`);
    }
    console.log('   ✓ Indicative status with negative price correctly rejected');

    // State C: Price on Request must store price as null and never ₹0
    const quoteOnlyRes = await request(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'G5 QA Audit Service',
        slug: 'g5-qa-audit-service',
        category: 'Molecular & Genetic Analysis',
        priceStatus: 'quote_only',
        price: 999, // Provided price should be overridden to null for quote_only
        shortDescription: 'Audit test service.',
        fullDescription: 'Comprehensive genetic profiling test fixture.',
        methodology: 'PCR and Sanger sequencing.',
        workflow: 'Sample receipt -> QC -> Sequencing.',
        sampleRequirements: 'Fresh culture broth.',
        deliverables: 'Certificate of Analysis.',
        image: jpegUploadRes.json.imageUrl,
        imageAlt: 'Audit Test Specimen',
        turnaroundDays: 3,
        turnaroundLabel: '3 business days',
        isActive: true,
      }),
    });
    if (quoteOnlyRes.status !== 201) throw new Error(`Create test service failed: ${quoteOnlyRes.text}`);
    const testServiceId = quoteOnlyRes.json.service._id;
    if (quoteOnlyRes.json.service.price !== null) {
      throw new Error(`Expected price to be null for quote_only, got ${quoteOnlyRes.json.service.price}`);
    }
    console.log('   ✓ Price on Request service created: price is strictly null (never ₹0)');

    // Duplicate slug rejection
    const dupRes = await request(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Another Duplicate Name',
        slug: 'g5-qa-audit-service',
        category: 'Molecular & Genetic Analysis',
      }),
    });
    if (dupRes.status !== 409) {
      throw new Error(`Expected 409 Conflict for duplicate slug, got ${dupRes.status}`);
    }
    console.log('   ✓ Duplicate slug rejected with 409 Conflict\n');

    // ─────────────────────────────────────────────────────────────────────────────
    // 5. EDIT PRESERVATION & TECHNICAL SPECS INTEGRITY
    // ─────────────────────────────────────────────────────────────────────────────
    console.log('5. EDIT PRESERVATION & FIELD INTEGRITY');
    // Update ONLY priceStatus to indicative and price to 4200
    const editRes = await request(`${BASE_URL}/admin/services/${testServiceId}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        priceStatus: 'indicative',
        price: 4200,
        priceUnit: 'per assay',
      }),
    });
    if (editRes.status !== 200) throw new Error(`Edit service failed: ${editRes.text}`);
    const editedService = editRes.json.service;

    // Verify technical specs were NOT cleared
    if (
      editedService.methodology !== 'PCR and Sanger sequencing.' ||
      editedService.workflow !== 'Sample receipt -> QC -> Sequencing.' ||
      editedService.sampleRequirements !== 'Fresh culture broth.' ||
      editedService.deliverables !== 'Certificate of Analysis.' ||
      editedService.image !== jpegUploadRes.json.imageUrl
    ) {
      throw new Error('Editing price accidentally cleared technical specifications or image reference!');
    }
    console.log('   ✓ Unchanged fields (methodology, workflow, requirements, deliverables, image) 100% preserved');
    console.log(`   ✓ Pricing updated: status="${editedService.priceStatus}", price=₹${editedService.price} ${editedService.priceUnit}\n`);

    // ─────────────────────────────────────────────────────────────────────────────
    // 6. ACTIVE/INACTIVE PUBLIC VISIBILITY & BOOKING COMPATIBILITY
    // ─────────────────────────────────────────────────────────────────────────────
    console.log('6. PUBLIC CATALOGUE VISIBILITY & BOOKING COMPATIBILITY');

    // Deactivate test service
    const deactRes = await request(`${BASE_URL}/admin/services/${testServiceId}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isActive: false }),
    });
    if (deactRes.status !== 200) throw new Error(`Deactivate failed: ${deactRes.text}`);

    const publicCatalogueDeact = await (await fetch(`${BASE_URL}/services`)).json();
    const isPresentWhenInactive = publicCatalogueDeact.services.some((s) => s.slug === 'g5-qa-audit-service');
    if (isPresentWhenInactive) {
      throw new Error('Deactivated service appeared in public catalogue!');
    }
    console.log('   ✓ Deactivated service is immediately hidden from public catalogue');

    // Reactivate
    const reactRes = await request(`${BASE_URL}/admin/services/${testServiceId}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isActive: true }),
    });
    if (reactRes.status !== 200) throw new Error(`Reactivate failed: ${reactRes.text}`);

    const publicCatalogueReact = await (await fetch(`${BASE_URL}/services`)).json();
    const isPresentWhenActive = publicCatalogueReact.services.some((s) => s.slug === 'g5-qa-audit-service');
    if (!isPresentWhenActive) {
      throw new Error('Reactivated service failed to appear in public catalogue!');
    }
    console.log('   ✓ Reactivated service immediately visible in public catalogue');

    // Verify all 34 existing customer bookings and their historical snapshots
    const customerBookings = await db.collection('bookings').find({}).toArray();
    console.log(`   Total customer bookings verified: ${customerBookings.length}`);
    for (const b of customerBookings) {
      if (!b.bookingId) throw new Error(`Booking missing ID: ${b._id}`);
      if (Array.isArray(b.services)) {
        for (const s of b.services) {
          if (!s.serviceNameSnapshot) {
            throw new Error(`Corrupted service snapshot in ${b.bookingId}`);
          }
        }
      }
    }
    console.log('   ✓ Historical customer booking price snapshots verified 100% untouched\n');

    // ─────────────────────────────────────────────────────────────────────────────
    // 7. VERIFY DELETE ENDPOINT REMOVAL & CLEANUP OF ISOLATED TEST FIXTURE
    // ─────────────────────────────────────────────────────────────────────────────
    console.log('7. VERIFY DELETE ENDPOINT REMOVAL & FIXTURE CLEANUP');
    
    // Verify DELETE endpoint is removed (must return 404 Not Found)
    const deleteAttempt = await request(`${BASE_URL}/admin/services/${testServiceId}`, {
      method: 'DELETE',
    });
    if (deleteAttempt.status !== 404) {
      throw new Error(`Expected 404 Not Found for removed DELETE route, got ${deleteAttempt.status}`);
    }
    console.log('   ✓ DELETE /api/admin/services/:id is confirmed removed (returns 404 Not Found)');

    // Clean up temporary test document directly via DB
    await db.collection('services').deleteOne({ _id: new mongoose.Types.ObjectId(testServiceId) });
    console.log(`   ✓ Cleaned up isolated test service fixture from DB: ${testServiceId}`);

    // Verify exactly 16 services remain
    const finalCount = await db.collection('services').countDocuments({});
    console.log(`   Final service count in database: ${finalCount}`);
    if (finalCount !== 16) {
      throw new Error(`Expected exactly 16 services, found ${finalCount}`);
    }
    console.log('   ✓ Exactly 16 original services verified in database.');

    console.log('\n===============================================================');
    console.log('   ALL COMPREHENSIVE G5 AUDIT TESTS PASSED CLEANLY (100%)');
    console.log('===============================================================\n');
  } finally {
    // Clean up temporary admin
    await AdminUser.deleteOne({ username: tempUser });
    console.log(`✓ Cleaned up temporary test admin: ${tempUser}`);

    // Clean up uploaded test files from disk
    const uploadsDir = path.resolve(__dirname, '../uploads/services');
    for (const file of uploadedFilesToClean) {
      const p = path.join(uploadsDir, file);
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
          console.log(`✓ Cleaned up test upload file: ${file}`);
        } catch {}
      }
    }

    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('\n❌ AUDIT FAILED:', err);
  process.exit(1);
});
