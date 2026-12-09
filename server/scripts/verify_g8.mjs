import assert from 'assert';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';
import AuditLog from '../src/models/AuditLog.js';
import { sanitizeAuditMetadata } from '../src/services/audit/auditLogger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = 'http://127.0.0.1:5000/api';
const ORIGIN = 'http://localhost:5173';

function createClient() {
  let cookie = '';
  let csrf = '';

  return {
    getCookie: () => cookie,
    getCsrf: () => csrf,
    async req(urlPath, options = {}) {
      const method = (options.method || 'GET').toUpperCase();
      const headers = {
        origin: ORIGIN,
        ...(options.headers || {}),
      };
      if (cookie && !options.omitCookie) {
        headers.cookie = cookie;
      }
      if (csrf && !options.omitCsrf && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        headers['x-csrf-token'] = csrf;
      }
      if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
        headers['content-type'] = 'application/json';
      }

      const res = await fetch(`${BASE_URL}${urlPath}`, {
        method,
        headers,
        body:
          options.body && typeof options.body === 'object' && !(options.body instanceof FormData)
            ? JSON.stringify(options.body)
            : options.body,
      });

      const setCookies = res.headers.getSetCookie
        ? res.headers.getSetCookie()
        : [res.headers.get('set-cookie')].filter(Boolean);
      if (setCookies.length > 0) {
        for (const raw of setCookies) {
          const match = raw.match(/biovault\.sid=[^;]+/);
          if (match) cookie = match[0];
        }
      }

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (data?.csrfToken) {
        csrf = data.csrfToken;
      }

      return { status: res.status, data };
    },
  };
}

async function run() {
  console.log('=== BIOVAULT G8 VERIFICATION SUITE ===');
  await mongoose.connect(process.env.MONGODB_URI);

  // 1. Unit check: sanitizeAuditMetadata allowlist
  const sanitizedMeta = sanitizeAuditMetadata({
    fromStatus: 'pending',
    toStatus: 'confirmed',
    password: 'secret-value',
    csrfToken: 'secret-token',
    customerMessage: 'sensitive PII',
  });
  assert.deepStrictEqual(sanitizedMeta, { fromStatus: 'pending', toStatus: 'confirmed' });
  console.log('1. [PASS] sanitizeAuditMetadata strips disallowed keys');

  // 2. Check AuditLog indexes (must NOT have TTL expireAfterSeconds)
  await AuditLog.init();
  const indexes = await AuditLog.collection.indexes();
  const ttlIndex = indexes.find((idx) => idx.expireAfterSeconds !== undefined);
  assert.strictEqual(ttlIndex, undefined, 'AuditLog must NOT have a TTL deletion index');
  console.log('2. [PASS] AuditLog has no TTL deletion index (365+ day retention preserved)');

  // Provision temporary QA admin
  const tempUser = `g8_qa_admin_${Date.now()}`;
  const tempPass = 'G8AuditPass123!@#';
  const passwordHash = await AdminUser.hashPassword(tempPass);
  const createdAdmin = await AdminUser.create({
    username: tempUser,
    passwordHash,
    role: 'superadmin',
    isActive: true,
  });

  const client1 = createClient();
  const client2 = createClient();

  try {
    // 3. Unauthenticated guards
    const unauthSettings = await client1.req('/admin/settings');
    assert.strictEqual(unauthSettings.status, 401);
    const unauthAudit = await client1.req('/admin/audit-logs');
    assert.strictEqual(unauthAudit.status, 401);
    console.log('3. [PASS] Unauthenticated requests to Settings and Audit Logs return 401');

    // 4. Failed login attempt creates LOGIN_FAILED audit record
    const failedLogin = await client1.req('/admin/auth/login', {
      method: 'POST',
      body: { username: tempUser, password: 'WrongPassword123!' },
    });
    assert.strictEqual(failedLogin.status, 401);
    console.log('4. [PASS] Failed login rejected with 401');

    // 5. Valid login for client1 and client2
    const login1 = await client1.req('/admin/auth/login', {
      method: 'POST',
      body: { username: tempUser, password: tempPass },
    });
    assert.strictEqual(login1.status, 200);
    assert.ok(login1.data?.csrfToken);

    const login2 = await client2.req('/admin/auth/login', {
      method: 'POST',
      body: { username: tempUser, password: tempPass },
    });
    assert.strictEqual(login2.status, 200);
    console.log('5. [PASS] Dual admin sessions established');

    // 6. CSRF check on Settings mutation
    const csrfFail = await client1.req('/admin/settings/password', {
      method: 'PATCH',
      omitCsrf: true,
      body: {
        currentPassword: tempPass,
        newPassword: 'TempPassword123!',
        confirmPassword: 'TempPassword123!',
      },
    });
    assert.strictEqual(csrfFail.status, 403);
    console.log('6. [PASS] Missing CSRF token on Settings mutation rejected with 403');

    // 7. GET /api/admin/settings (no secrets or passwordHash)
    const settingsRes = await client1.req('/admin/settings');
    assert.strictEqual(settingsRes.status, 200);
    assert.strictEqual(settingsRes.data?.profile?.username, tempUser);
    assert.strictEqual(settingsRes.data?.profile?.passwordHash, undefined);
    assert.ok(settingsRes.data?.session?.activeSessionCount >= 2);
    assert.ok(settingsRes.data?.session?.otherSessionCount >= 1);
    assert.strictEqual(settingsRes.data?.system?.auditRetentionPolicy, 'retain_minimum_365_days_no_ttl');
    console.log('7. [PASS] GET /api/admin/settings returns safe profile, session counts, and retention policy');

    // 8. Password validation checks
    const wrongCurrent = await client1.req('/admin/settings/password', {
      method: 'PATCH',
      body: {
        currentPassword: 'WrongCurrentPassword',
        newPassword: 'TempPassword123!',
        confirmPassword: 'TempPassword123!',
      },
    });
    assert.strictEqual(wrongCurrent.status, 401);

    const weakNew = await client1.req('/admin/settings/password', {
      method: 'PATCH',
      body: {
        currentPassword: tempPass,
        newPassword: 'short',
        confirmPassword: 'short',
      },
    });
    assert.strictEqual(weakNew.status, 400);
    console.log('8. [PASS] Password validation rejects wrong current password and weak new password');

    // 9. Password change, session regeneration, CSRF rotation, and other-session revocation
    const NEW_PASS = `${tempPass}_New`;
    const oldCsrf1 = client1.getCsrf();
    const changeRes = await client1.req('/admin/settings/password', {
      method: 'PATCH',
      body: {
        currentPassword: tempPass,
        newPassword: NEW_PASS,
        confirmPassword: NEW_PASS,
      },
    });
    assert.strictEqual(changeRes.status, 200);
    assert.ok(changeRes.data?.csrfToken);
    assert.notStrictEqual(changeRes.data.csrfToken, oldCsrf1, 'CSRF token must rotate on password change');
    assert.ok(changeRes.data.revokedOtherSessions >= 1, 'Other sessions must be revoked');

    // client2 should now be unauthorized
    const client2Me = await client2.req('/admin/auth/me');
    assert.strictEqual(client2Me.status, 401, 'Other session must be invalidated after password change');

    // client1 should still be authenticated with rotated session
    const client1SettingsAfter = await client1.req('/admin/settings');
    assert.strictEqual(client1SettingsAfter.status, 200, 'Current session must stay active after password change');
    console.log('9. [PASS] Password change rotated CSRF/session, kept current session, and revoked other sessions');

    // 10. Audit logs API: pagination, filtering, and append-only enforcement
    const auditAll = await client1.req('/admin/audit-logs?page=1&limit=5');
    assert.strictEqual(auditAll.status, 200);
    assert.ok(Array.isArray(auditAll.data?.logs) && auditAll.data.logs.length > 0);
    assert.ok(auditAll.data.logs.length <= 5);
    assert.ok(auditAll.data.counts?.all >= 4);
    assert.ok(auditAll.data.counts?.failed >= 1);

    const auditFailed = await client1.req('/admin/audit-logs?action=LOGIN_FAILED&success=false');
    assert.strictEqual(auditFailed.status, 200);
    assert.ok(auditFailed.data.logs.some((l) => l.action === 'LOGIN_FAILED' && l.success === false));

    const auditPut = await client1.req('/admin/audit-logs/000000000000000000000000', { method: 'PUT' });
    assert.strictEqual(auditPut.status, 404);
    const auditDel = await client1.req('/admin/audit-logs/000000000000000000000000', { method: 'DELETE' });
    assert.strictEqual(auditDel.status, 404);
    console.log('10. [PASS] Audit logs pagination, filtering, and append-only (no PUT/DELETE) verified');

    // 11. G1-G7 Regression checks
    const publicChecks = await Promise.all([
      fetch(`${BASE_URL}/health`),
      fetch(`${BASE_URL}/services`),
      fetch(`${BASE_URL}/gallery`),
    ]);
    for (const r of publicChecks) {
      assert.strictEqual(r.status, 200);
    }

    const adminChecks = await Promise.all([
      client1.req('/admin/bookings'),
      client1.req('/admin/enquiries'),
      client1.req('/admin/services'),
      client1.req('/admin/customers'),
      client1.req('/admin/gallery'),
    ]);
    for (const r of adminChecks) {
      assert.strictEqual(r.status, 200);
    }
    console.log('11. [PASS] Public & Admin G1-G7 endpoints return 200');

    // Logout test session
    await client1.req('/admin/auth/logout', { method: 'POST' });
  } finally {
    await AdminUser.deleteOne({ _id: createdAdmin._id });
    console.log('   [CLEANUP] Temporary QA admin removed');
  }

  // 12. Database preservation counts
  const db = mongoose.connection.db;
  const [bookingsCount, enquiriesCount, servicesCount, galleryCount, adminsCount, samle2] = await Promise.all([
    db.collection('bookings').countDocuments(),
    db.collection('enquiries').countDocuments(),
    db.collection('services').countDocuments(),
    db.collection('galleryitems').countDocuments(),
    db.collection('adminusers').countDocuments(),
    db.collection('services').findOne({ slug: 'samle-2' }),
  ]);

  assert.strictEqual(bookingsCount, 35, `Expected 35 bookings, got ${bookingsCount}`);
  assert.strictEqual(enquiriesCount, 9, `Expected 9 enquiries, got ${enquiriesCount}`);
  assert.strictEqual(servicesCount, 17, `Expected 17 services, got ${servicesCount}`);
  assert.strictEqual(galleryCount, 10, `Expected 10 gallery items, got ${galleryCount}`);
  assert.strictEqual(adminsCount, 1, `Expected 1 admin user, got ${adminsCount}`);
  assert.ok(samle2, 'samle 2 test service must be preserved');
  console.log('12. [PASS] DB preservation verified: 35 bookings, 9 enquiries, 17 services (incl. samle 2), 10 gallery items, 1 admin');

  await mongoose.disconnect();
  console.log('=== ALL G8 VERIFICATION CHECKS PASSED ===');
}

run().catch(async (err) => {
  console.error('G8 VERIFICATION FAILED:', err);
  try {
    await mongoose.disconnect();
  } catch {
    // ignore
  }
  process.exit(1);
});
