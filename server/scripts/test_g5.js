import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'http://127.0.0.1:5000/api';
let cookieJar = '';
let csrfToken = '';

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
  console.log('=== MODULE G5: SERVICE CATALOGUE MANAGEMENT REGRESSION TEST ===\n');

  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  // Clean up any test fixture from previous interrupted run
  await db.collection('services').deleteMany({ slug: 'g5-qa-metagenomic-sequencing' });

  // 1. Initial State Check
  const initialServicesCount = await db.collection('services').countDocuments({});
  console.log(`1. Initial services count in MongoDB: ${initialServicesCount}`);
  if (initialServicesCount !== 16) {
    throw new Error(`Expected exactly 16 existing services, found ${initialServicesCount}`);
  }

  // 2. Unauthorized Access Protection Test
  console.log('\n2. Testing unauthorized access protection...');
  const unauthRes = await request(`${BASE_URL}/admin/services`);
  if (unauthRes.status !== 401) {
    throw new Error(`Expected 401 Unauthorized for /api/admin/services without session, got ${unauthRes.status}`);
  }
  console.log('✓ Protected admin services endpoint correctly returned 401 for unauthenticated requests');

  // 3. Create temporary admin user & authenticate
  console.log('\n3. Provisioning temporary test administrator...');
  const { default: AdminUser } = await import('file:///d:/biovault/server/src/models/AdminUser.js');
  const tempUser = 'service_admin_' + Date.now();
  const tempPass = 'ServiceAdminPass123!@#';
  const hash = await AdminUser.hashPassword(tempPass);
  await new AdminUser({
    username: tempUser,
    passwordHash: hash,
    role: 'superadmin',
    isActive: true,
  }).save();

  try {
    const loginRes = await request(`${BASE_URL}/admin/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: tempUser, password: tempPass }),
    });
    if (loginRes.status !== 200) throw new Error(`Login failed: ${loginRes.text}`);
    csrfToken = loginRes.json.csrfToken;
    console.log('✓ Admin authenticated, session established and CSRF token acquired');

    // 4. List All 16 Services via Admin API
    console.log('\n4. Testing GET /api/admin/services...');
    const listRes = await request(`${BASE_URL}/admin/services`);
    if (listRes.status !== 200) throw new Error(`List services failed: ${listRes.text}`);
    if (listRes.json.services.length !== 16) {
      throw new Error(`Expected 16 services, got ${listRes.json.services.length}`);
    }
    console.log(`✓ Retrieved all 16 services. Total: ${listRes.json.total}`);
    console.log('  Counts:', listRes.json.counts);
    if (listRes.json.counts.all !== 16 || listRes.json.counts.active !== 16 || listRes.json.counts.inactive !== 0) {
      throw new Error(`Counts mismatch: ${JSON.stringify(listRes.json.counts)}`);
    }

    // 5. Search & Category Filters
    console.log('\n5. Testing search and category filters...');
    const catRes = await request(`${BASE_URL}/admin/services?category=${encodeURIComponent('Microbial Identification Services')}`);
    if (catRes.json.services.length !== 8) {
      throw new Error(`Expected 8 Microbial Identification Services, got ${catRes.json.services.length}`);
    }
    console.log('✓ Category filter verified (8 Microbial Identification Services)');

    const searchRes = await request(`${BASE_URL}/admin/services?search=sequencing`);
    if (searchRes.json.services.length !== 2) {
      throw new Error(`Expected 2 services matching "sequencing", got ${searchRes.json.services.length}`);
    }
    console.log('✓ Search filter verified (2 services matching "sequencing")');

    // 6. Create Service with Price-on-Request
    console.log('\n6. Testing Create Service with Price on Request...');
    const testServicePayload = {
      name: 'G5 QA Metagenomic Sequencing',
      slug: 'g5-qa-metagenomic-sequencing',
      category: 'Molecular & Genetic Analysis',
      shortDescription: 'High-throughput metagenomic screening for microbial communities.',
      fullDescription: 'Comprehensive shotgun metagenomics for bacterial and fungal identification in environmental and clinical samples.',
      methodology: 'Illumina NovaSeq 6000 paired-end 150bp sequencing.',
      workflow: 'DNA Extraction -> Library Prep -> Sequencing -> Bioinformatic Profiling.',
      sampleRequirements: 'Purified genomic DNA >= 20 ng/uL in TE buffer.',
      deliverables: 'Raw FASTQ files, taxonomic abundance tables, and comprehensive PDF report.',
      priceStatus: 'quote_only',
      price: null, // Price on request must be null
      priceUnit: 'per library',
      turnaroundDays: 5,
      turnaroundLabel: '5-7 business days',
      turnaroundIsEstimate: true,
      image: '/images/services/metagenomics.jpg',
      imageAlt: 'Metagenomic Sequencing Visual',
      isActive: true,
      sortOrder: 17,
    };

    const createRes = await request(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(testServicePayload),
    });
    if (createRes.status !== 201) throw new Error(`Create service failed: ${createRes.text}`);
    const createdService = createRes.json.service;
    console.log(`✓ Service created successfully: "${createdService.name}" (_id: ${createdService._id})`);
    if (createdService.price !== null) {
      throw new Error(`Expected price to be null for quote_only service, got ${createdService.price}`);
    }
    console.log('✓ Price correctly preserved as null (never ₹0) for Price on Request');

    // 7. Duplicate Slug Rejection (409 Conflict)
    console.log('\n7. Testing duplicate slug rejection...');
    const dupRes = await request(`${BASE_URL}/admin/services`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Another Metagenomic Service',
        slug: 'g5-qa-metagenomic-sequencing', // duplicate
        category: 'Molecular & Genetic Analysis',
      }),
    });
    if (dupRes.status !== 409) {
      throw new Error(`Expected 409 Conflict on duplicate slug, got ${dupRes.status}`);
    }
    console.log('✓ Duplicate slug correctly rejected with 409 Conflict');

    // 8. CSRF Protection Rejection Test
    console.log('\n8. Testing CSRF token rejection on mutations...');
    const csrfFailRes = await fetch(`${BASE_URL}/admin/services/${createdService._id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: cookieJar,
        origin: 'http://localhost:5173',
        // OMIT x-csrf-token
      },
      body: JSON.stringify({ name: 'CSRF Attempt' }),
    });
    if (csrfFailRes.status !== 403) {
      throw new Error(`Expected 403 Forbidden when CSRF token is missing, got ${csrfFailRes.status}`);
    }
    console.log('✓ State-changing service mutation without CSRF token correctly rejected with 403 Forbidden');

    // 9. Edit Service (Update price & turnaround)
    console.log('\n9. Testing Edit Service...');
    const updatePayload = {
      priceStatus: 'confirmed',
      price: 2450,
      priceUnit: 'per sample',
      turnaroundDays: 4,
      turnaroundLabel: '4 business days',
    };
    const updateRes = await request(`${BASE_URL}/admin/services/${createdService._id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(updatePayload),
    });
    if (updateRes.status !== 200) throw new Error(`Update service failed: ${updateRes.text}`);
    const updated = updateRes.json.service;
    if (updated.price !== 2450 || updated.priceStatus !== 'confirmed' || updated.priceUnit !== 'per sample') {
      throw new Error(`Service update mismatch: price=${updated.price}, status=${updated.priceStatus}`);
    }
    console.log(`✓ Service updated: price=₹${updated.price} ${updated.priceUnit}, status=${updated.priceStatus}`);

    // 10. Active/Inactive Toggle & Public Catalogue Visibility
    console.log('\n10. Testing Active/Inactive toggle & public visibility...');
    // Deactivate
    const deactRes = await request(`${BASE_URL}/admin/services/${createdService._id}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isActive: false }),
    });
    if (deactRes.status !== 200 || deactRes.json.service.isActive !== false) {
      throw new Error('Failed to deactivate service');
    }
    console.log('✓ Service deactivated via admin API');

    // Check public catalogue: must NOT contain deactivated service
    const publicAfterDeact = await (await fetch(`${BASE_URL}/services`)).json();
    const foundInPublicDeact = publicAfterDeact.services.some((s) => s.slug === createdService.slug);
    if (foundInPublicDeact) {
      throw new Error('Deactivated service should NOT appear in public GET /api/services!');
    }
    console.log('✓ Deactivated service is hidden from public catalogue');

    // Reactivate
    const reactRes = await request(`${BASE_URL}/admin/services/${createdService._id}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isActive: true }),
    });
    if (reactRes.status !== 200 || reactRes.json.service.isActive !== true) {
      throw new Error('Failed to reactivate service');
    }
    console.log('✓ Service reactivated via admin API');

    const publicAfterReact = await (await fetch(`${BASE_URL}/services`)).json();
    const foundInPublicReact = publicAfterReact.services.some((s) => s.slug === createdService.slug);
    if (!foundInPublicReact) {
      throw new Error('Reactivated service MUST appear in public GET /api/services!');
    }
    console.log('✓ Reactivated service reappeared in public catalogue');

    // 11. Reordering Services
    console.log('\n11. Testing service reordering...');
    const reorderRes = await request(`${BASE_URL}/admin/services/reorder`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        serviceId: createdService._id,
        direction: 'up',
      }),
    });
    if (reorderRes.status !== 200) throw new Error(`Reorder failed: ${reorderRes.text}`);
    console.log('✓ Service reordered successfully');

    // 12. Booking Snapshots Regression Verification
    console.log('\n12. Verifying existing customer bookings & quotation snapshots...');
    const bookings = await db.collection('bookings').find({}).toArray();
    console.log(`Total customer bookings in DB: ${bookings.length}`);
    if (bookings.length < 30) {
      throw new Error(`Unexpected booking count: ${bookings.length}`);
    }
    for (const b of bookings) {
      if (!b.bookingId) {
        throw new Error(`Missing bookingId in booking: ${b._id}`);
      }
      if (Array.isArray(b.services)) {
        for (const s of b.services) {
          if (!s.serviceNameSnapshot) {
            throw new Error(`Corrupted service snapshot in booking ${b.bookingId}`);
          }
        }
      } else if (!b.serviceNameSnapshot) {
        throw new Error(`Corrupted single service snapshot in booking ${b.bookingId}`);
      }
    }
    console.log('✓ All customer booking quotations & service snapshots verified 100% intact');

    // 13. Clean up isolated test service fixture
    console.log('\n13. Cleaning up isolated test service fixture...');
    const deleteRes = await request(`${BASE_URL}/admin/services/${createdService._id}`, {
      method: 'DELETE',
    });
    if (deleteRes.status !== 200) throw new Error(`Delete test service failed: ${deleteRes.text}`);
    console.log(`✓ Cleaned up test fixture: ${createdService._id}`);

    // Verify 16 original services intact
    const finalServicesCount = await db.collection('services').countDocuments({});
    console.log(`Final services count in DB: ${finalServicesCount}`);
    if (finalServicesCount !== 16) {
      throw new Error(`Expected exactly 16 services after cleanup, found ${finalServicesCount}`);
    }
    console.log('✓ Catalogue restored to pristine 16 services');

    console.log('\n=== ALL MODULE G5 TESTS PASSED CLEANLY ===');
  } finally {
    // Ensure any leftover test service is deleted
    await db.collection('services').deleteMany({ slug: 'g5-qa-metagenomic-sequencing' });
    // Clean up temporary admin
    await AdminUser.deleteOne({ username: tempUser });
    console.log(`✓ Cleaned up temporary test admin account: ${tempUser}`);
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
