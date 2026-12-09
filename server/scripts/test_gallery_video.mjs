/**
 * BIOVAULT — Optional Video Upload in Admin Gallery & HeroVideoDialog Verification Suite
 *
 * Strictly isolated:
 *   - Uses mocked Supabase Storage client (`setMockSupabaseClient`) -> ZERO live Supabase calls.
 *   - Uses isolated test DB (`biovault_gallery_video_isolated_test`, dropped in finally) -> ZERO prod writes.
 *   - Tests production `client/dist` via real headless Chrome CDP -> desktop & mobile.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import mongoose from 'mongoose';

import { env } from '../src/config/env.js';
import AuditLog from '../src/models/AuditLog.js';
import GalleryItem from '../src/models/GalleryItem.js';
import adminGalleryRouter from '../src/routes/adminGallery.routes.js';
import { getPublicGalleryItems } from '../src/controllers/gallery.controller.js';
import { setMockSupabaseClient } from '../src/services/storage/mediaStorage.js';
import {
  MAX_VIDEO_FILE_SIZE_BYTES,
  validateVideoUpload,
} from '../src/services/storage/videoProcessor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.resolve(__dirname, '../../client');
const DIST_DIR = path.join(CLIENT_DIR, 'dist');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8DwHwMQMAIAFADmAgL90n48AAAAAElFTkSuQmCC',
  'base64',
);

// Minimal valid MP4 header ('ftypisom') & WebM EBML header
function makeValidMp4Buffer(size = 2048) {
  const buf = Buffer.alloc(size);
  buf.writeUInt32BE(24, 0);
  buf.write('ftyp', 4, 'ascii');
  buf.write('isom', 8, 'ascii');
  buf.writeUInt32BE(512, 12);
  buf.write('isomiso2mp41', 16, 'ascii');
  return buf;
}

function makeValidWebmBuffer(size = 2048) {
  const buf = Buffer.alloc(size);
  buf[0] = 0x1a;
  buf[1] = 0x45;
  buf[2] = 0xdf;
  buf[3] = 0xa3;
  return buf;
}

function createInMemorySupabaseMock({ failUpload = false } = {}) {
  const objects = new Map();
  const uploadedKeys = [];
  const deletedKeys = [];

  return {
    objects,
    uploadedKeys,
    deletedKeys,
    client: {
      storage: {
        from(bucket) {
          return {
            async upload(storageKey, buffer, options) {
              if (failUpload) {
                return { error: { message: 'Simulated Supabase video upload error' } };
              }
              uploadedKeys.push(storageKey);
              objects.set(`${bucket}/${storageKey}`, {
                buffer,
                contentType: options?.contentType,
                cacheControl: options?.cacheControl,
              });
              return { error: null };
            },
            getPublicUrl(storageKey) {
              return {
                data: {
                  publicUrl: `https://mock-supabase.local/storage/v1/object/public/${bucket}/${storageKey}`,
                },
              };
            },
            async remove(keys) {
              for (const k of keys) {
                deletedKeys.push(k);
                objects.delete(`${bucket}/${k}`);
              }
              return { error: null };
            },
          };
        },
      },
    },
  };
}

let passes = 0;
let failures = 0;

async function testCase(label, fn) {
  try {
    await fn();
    console.log(`[PASS] ${label}`);
    passes++;
  } catch (err) {
    console.error(`[FAIL] ${label}`);
    console.error(`  ${err?.stack || err}`);
    failures++;
  }
}

// ---------------------------------------------------------------------------
// PART A — Unit Video Validation Tests
// ---------------------------------------------------------------------------
await testCase('A1. Valid MP4 & WebM magic bytes, extensions & MIMEs pass validation', async () => {
  const mp4 = validateVideoUpload({
    buffer: makeValidMp4Buffer(4096),
    originalName: 'culture-prep.mp4',
    declaredMime: 'video/mp4',
  });
  assert.equal(mp4.ext, '.mp4');
  assert.equal(mp4.mime, 'video/mp4');
  assert.equal(mp4.size, 4096);

  const webm = validateVideoUpload({
    buffer: makeValidWebmBuffer(3072),
    originalName: 'microscope.WEBM',
    declaredMime: 'video/webm',
  });
  assert.equal(webm.ext, '.webm');
  assert.equal(webm.mime, 'video/webm');
  assert.equal(webm.size, 3072);
});

await testCase('A2. Invalid format, extension, mismatched header, empty, & oversized rejected', async () => {
  assert.throws(
    () =>
      validateVideoUpload({
        buffer: makeValidMp4Buffer(512),
        originalName: 'clip.mov',
        declaredMime: 'video/mp4',
      }),
    (err) => err.code === 'INVALID_VIDEO_EXTENSION',
  );

  assert.throws(
    () =>
      validateVideoUpload({
        buffer: makeValidMp4Buffer(512),
        originalName: 'clip.mp4',
        declaredMime: 'video/quicktime',
      }),
    (err) => err.code === 'INVALID_VIDEO_FORMAT',
  );

  assert.throws(
    () =>
      validateVideoUpload({
        buffer: Buffer.from('NOT_A_VIDEO_FILE_PAYLOAD'),
        originalName: 'fake.mp4',
        declaredMime: 'video/mp4',
      }),
    (err) => err.code === 'INVALID_VIDEO_CONTENT',
  );

  assert.throws(
    () =>
      validateVideoUpload({
        buffer: makeValidMp4Buffer(512),
        originalName: 'wrong.webm',
        declaredMime: 'video/webm',
      }),
    (err) => err.code === 'MISMATCHED_VIDEO_FORMAT',
  );

  assert.throws(
    () =>
      validateVideoUpload({
        buffer: Buffer.alloc(0),
        originalName: 'empty.mp4',
        declaredMime: 'video/mp4',
      }),
    (err) => err.code === 'EMPTY_VIDEO_UPLOAD',
  );

  assert.throws(
    () =>
      validateVideoUpload({
        buffer: makeValidMp4Buffer(MAX_VIDEO_FILE_SIZE_BYTES + 1),
        originalName: 'huge.mp4',
        declaredMime: 'video/mp4',
      }),
    (err) => err.code === 'FILE_TOO_LARGE',
  );
});

// ---------------------------------------------------------------------------
// PART B — Isolated MongoDB Replica-Set + Express Gallery Video API Tests
// ---------------------------------------------------------------------------
// Ensure deterministic Supabase storage provider under mock client before checking env
const originalMongoUri = env.mongoUri;
const isoDbUri = originalMongoUri
  ? originalMongoUri.replace(/\/([^/?]+)(\?|$)/, '/biovault_gallery_video_isolated_test$2')
  : 'mongodb://127.0.0.1:27017/biovault_gallery_video_isolated_test';

const supabaseMock = createInMemorySupabaseMock();
setMockSupabaseClient(supabaseMock.client);

const testAdminId = new mongoose.Types.ObjectId();
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.admin = { _id: testAdminId, username: 'testadmin' };
  next();
});
app.use('/api/admin/gallery', adminGalleryRouter);
app.get('/api/gallery', getPublicGalleryItems);

let apiServer;
let apiBaseUrl = '';

try {
  await mongoose.connect(isoDbUri, { serverSelectionTimeoutMS: 8000 });
  await Promise.all([GalleryItem.deleteMany({}), AuditLog.deleteMany({})]);

  apiServer = http.createServer(app);
  await new Promise((res) => apiServer.listen(0, '127.0.0.1', res));
  const { port } = apiServer.address();
  apiBaseUrl = `http://127.0.0.1:${port}`;

  // Helper to upload video via real multipart FormData
  async function uploadVideoMultipart(buf, filename, mimeType) {
    const fd = new FormData();
    fd.append('video', new Blob([buf], { type: mimeType }), filename);
    const resp = await fetch(`${apiBaseUrl}/api/admin/gallery/upload-video`, {
      method: 'POST',
      body: fd,
    });
    const data = await resp.json();
    return { status: resp.status, data };
  }

  let imageOnlyId = null;
  let videoItemId = null;
  const bucket = env.supabaseGalleryBucket || 'biovault-gallery';

  await testCase('B1. Upload-video endpoint stores valid MP4 in gallery-videos/ & rejects bad uploads', async () => {
    const badRes = await uploadVideoMultipart(Buffer.from('bad'), 'evil.mp4', 'video/mp4');
    assert.equal(badRes.status, 400);
    assert.equal(badRes.data.error?.code, 'INVALID_VIDEO_CONTENT');

    const okRes = await uploadVideoMultipart(makeValidMp4Buffer(4096), 'lab-clip.mp4', 'video/mp4');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.data.success, true);
    assert.ok(okRes.data.videoStorageKey.startsWith('gallery-videos/gal_vid_'));
    assert.equal(okRes.data.videoMimeType, 'video/mp4');
    assert.equal(okRes.data.videoFileSize, 4096);
    assert.ok(supabaseMock.objects.has(`${bucket}/${okRes.data.videoStorageKey}`));
  });

  await testCase('B2. Image-only create works cleanly and public gallery excludes video/storage keys', async () => {
    const res = await fetch(`${apiBaseUrl}/api/admin/gallery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Clean Bench Photograph',
        description: 'Pure photography without video attachment',
        category: 'Lab',
        imageUrl: `https://mock-supabase.local/storage/v1/object/public/${bucket}/gallery/img-only.webp`,
        storageProvider: 'supabase',
        storageKey: 'gallery/img-only.webp',
        isActive: true,
      }),
    });
    const body = await res.json();
    assert.equal(res.status, 201);
    imageOnlyId = body.item._id;
    assert.equal(body.item.videoUrl, '');

    const pubRes = await fetch(`${apiBaseUrl}/api/gallery`);
    const pubBody = await pubRes.json();
    const pubItem = pubBody.items.find((i) => i._id === imageOnlyId);
    assert.ok(pubItem);
    assert.equal(pubItem.videoUrl, '');
    assert.equal(pubItem.storageKey, undefined);
    assert.equal(pubItem.videoStorageKey, undefined);
    assert.equal(pubItem.videoStorageProvider, undefined);
  });

  await testCase('B3. Create gallery item with uploaded video & duplicate submission idempotency guard', async () => {
    const up = await uploadVideoMultipart(makeValidWebmBuffer(3072), 'tour.webm', 'video/webm');
    assert.equal(up.status, 200);

    // Seed an image key in mock storage too
    supabaseMock.objects.set(`${bucket}/gallery/tour-thumb.webp`, { buffer: TINY_PNG_BYTES });

    const payload = {
      title: 'Cryogenic Vault Tour',
      description: 'Video walkthrough of ultra-low storage.',
      category: 'Equipment',
      imageUrl: `https://mock-supabase.local/storage/v1/object/public/${bucket}/gallery/tour-thumb.webp`,
      storageProvider: 'supabase',
      storageKey: 'gallery/tour-thumb.webp',
      videoUrl: up.data.videoUrl,
      videoStorageProvider: up.data.videoStorageProvider,
      videoStorageKey: up.data.videoStorageKey,
      videoMimeType: up.data.videoMimeType,
      videoFileSize: up.data.videoFileSize,
      isActive: true,
    };

    const idemKey = 'idem-create-video-001';
    const [r1, r2] = await Promise.all([
      fetch(`${apiBaseUrl}/api/admin/gallery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': idemKey },
        body: JSON.stringify(payload),
      }),
      fetch(`${apiBaseUrl}/api/admin/gallery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': idemKey },
        body: JSON.stringify(payload),
      }),
    ]);

    const b1 = await r1.json();
    const b2 = await r2.json();
    // Wait for both: one returns 201, rapid concurrent one returns 409 in-progress or 200 duplicate
    const createdBody = r1.status === 201 ? b1 : b2;
    assert.ok(createdBody.item?._id);
    videoItemId = createdBody.item._id;

    // Sequential retry with same idempotency key returns same item cleanly
    const r3 = await fetch(`${apiBaseUrl}/api/admin/gallery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Idempotency-Key': idemKey },
      body: JSON.stringify(payload),
    });
    const b3 = await r3.json();
    assert.equal(r3.status, 200);
    assert.equal(b3.duplicate, true);
    assert.equal(b3.item._id, videoItemId);

    const allWithTitle = await GalleryItem.find({ title: 'Cryogenic Vault Tour' });
    assert.equal(allWithTitle.length, 1);

    // Public API returns videoUrl & videoMimeType WITHOUT storage keys
    const pub = await (await fetch(`${apiBaseUrl}/api/gallery`)).json();
    const pubVid = pub.items.find((i) => i._id === videoItemId);
    assert.equal(pubVid.videoUrl, up.data.videoUrl);
    assert.equal(pubVid.videoMimeType, 'video/webm');
    assert.equal(pubVid.videoStorageKey, undefined);
    assert.equal(pubVid.storageKey, undefined);
  });

  await testCase('B4. Edit image-only item to add video -> image object untouched', async () => {
    supabaseMock.objects.set(`${bucket}/gallery/img-only.webp`, { buffer: TINY_PNG_BYTES });
    const up = await uploadVideoMultipart(makeValidMp4Buffer(2500), 'added.mp4', 'video/mp4');
    assert.equal(up.status, 200);

    const res = await fetch(`${apiBaseUrl}/api/admin/gallery/${imageOnlyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoUrl: up.data.videoUrl,
        videoStorageProvider: up.data.videoStorageProvider,
        videoStorageKey: up.data.videoStorageKey,
        videoMimeType: up.data.videoMimeType,
        videoFileSize: up.data.videoFileSize,
      }),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.item.videoUrl, up.data.videoUrl);
    assert.ok(supabaseMock.objects.has(`${bucket}/gallery/img-only.webp`));
  });

  await testCase('B5. Replace video -> old video removed after DB save, image object untouched', async () => {
    const beforeDoc = await GalleryItem.findById(imageOnlyId).lean();
    const oldVideoKey = beforeDoc.videoStorageKey;
    const up2 = await uploadVideoMultipart(makeValidWebmBuffer(3200), 'replaced.webm', 'video/webm');
    assert.equal(up2.status, 200);

    const res = await fetch(`${apiBaseUrl}/api/admin/gallery/${imageOnlyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoUrl: up2.data.videoUrl,
        videoStorageProvider: up2.data.videoStorageProvider,
        videoStorageKey: up2.data.videoStorageKey,
        videoMimeType: up2.data.videoMimeType,
        videoFileSize: up2.data.videoFileSize,
      }),
    });
    assert.equal(res.status, 200);
    assert.ok(!supabaseMock.objects.has(`${bucket}/${oldVideoKey}`), 'Old replaced video must be deleted');
    assert.ok(supabaseMock.objects.has(`${bucket}/${up2.data.videoStorageKey}`), 'New video must remain');
    assert.ok(supabaseMock.objects.has(`${bucket}/gallery/img-only.webp`), 'Image must remain untouched');
  });

  await testCase('B6. DB failure on create/update rolls back newly uploaded video while preserving existing data', async () => {
    const badCreateVid = await uploadVideoMultipart(makeValidMp4Buffer(2000), 'rollback1.mp4', 'video/mp4');
    const badCreateRes = await fetch(`${apiBaseUrl}/api/admin/gallery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Invalid Category Item',
        category: 'NotARealCategory',
        imageUrl: `https://mock-supabase.local/storage/v1/object/public/${bucket}/gallery/rollback-img.webp`,
        storageProvider: 'supabase',
        storageKey: 'gallery/rollback-img.webp',
        videoUrl: badCreateVid.data.videoUrl,
        videoStorageProvider: 'supabase',
        videoStorageKey: badCreateVid.data.videoStorageKey,
      }),
    });
    assert.equal(badCreateRes.status, 400);
    assert.ok(!supabaseMock.objects.has(`${bucket}/${badCreateVid.data.videoStorageKey}`), 'Create failure must clean up video');

    // Update failure (empty title) rolls back incoming video without deleting existing video/image
    const existingDoc = await GalleryItem.findById(imageOnlyId).lean();
    const badUpdateVid = await uploadVideoMultipart(makeValidMp4Buffer(2000), 'rollback2.mp4', 'video/mp4');
    const badUpdateRes = await fetch(`${apiBaseUrl}/api/admin/gallery/${imageOnlyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '',
        videoUrl: badUpdateVid.data.videoUrl,
        videoStorageProvider: 'supabase',
        videoStorageKey: badUpdateVid.data.videoStorageKey,
      }),
    });
    assert.equal(badUpdateRes.status, 400);
    assert.ok(!supabaseMock.objects.has(`${bucket}/${badUpdateVid.data.videoStorageKey}`), 'Failed update must clean up new video');
    assert.ok(supabaseMock.objects.has(`${bucket}/${existingDoc.videoStorageKey}`), 'Existing video must remain intact');
    assert.ok(supabaseMock.objects.has(`${bucket}/${existingDoc.storageKey}`), 'Existing image must remain intact');
  });

  await testCase('B7. Remove video clears DB video metadata & deletes stored video while keeping image', async () => {
    const beforeDoc = await GalleryItem.findById(imageOnlyId).lean();
    const removedVideoKey = beforeDoc.videoStorageKey;

    const res = await fetch(`${apiBaseUrl}/api/admin/gallery/${imageOnlyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeVideo: true, videoUrl: '' }),
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.item.videoUrl, '');
    assert.equal(body.item.videoStorageKey, '');
    assert.ok(!supabaseMock.objects.has(`${bucket}/${removedVideoKey}`), 'Removed video should be deleted');
    assert.ok(supabaseMock.objects.has(`${bucket}/gallery/img-only.webp`), 'Item image must remain intact');
  });

  await testCase('B8. Delete gallery item removes DB record first and cleans up image & video + writes AuditLog', async () => {
    const beforeDoc = await GalleryItem.findById(videoItemId).lean();
    assert.ok(beforeDoc.videoStorageKey);
    assert.ok(supabaseMock.objects.has(`${bucket}/${beforeDoc.videoStorageKey}`));
    assert.ok(supabaseMock.objects.has(`${bucket}/${beforeDoc.storageKey}`));

    const delRes = await fetch(`${apiBaseUrl}/api/admin/gallery/${videoItemId}`, {
      method: 'DELETE',
    });
    const delBody = await delRes.json();
    assert.equal(delRes.status, 200);
    assert.equal(delBody.deletedId, videoItemId);

    const checkGone = await GalleryItem.findById(videoItemId);
    assert.equal(checkGone, null);
    assert.ok(!supabaseMock.objects.has(`${bucket}/${beforeDoc.videoStorageKey}`), 'Deleted item video must be cleaned up');
    assert.ok(!supabaseMock.objects.has(`${bucket}/${beforeDoc.storageKey}`), 'Deleted item image must be cleaned up');

    const audit = await AuditLog.findOne({ action: 'GALLERY_ITEM_DELETED', resourceId: videoItemId }).lean();
    assert.ok(audit, 'AuditLog entry must record GALLERY_ITEM_DELETED');
  });
} finally {
  if (apiServer) await new Promise((res) => apiServer.close(res));
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  setMockSupabaseClient(null);
}

// ---------------------------------------------------------------------------
// PART C — Headless Chrome CDP UI Tests (Production client/dist)
// ---------------------------------------------------------------------------
if (!fs.existsSync(CHROME_PATH) || !fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.warn('[SKIP][PART C] Chrome or client/dist unavailable.');
} else {
  const distServer = express();
  distServer.use(express.static(DIST_DIR));
  distServer.use((_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));

  const spaServer = http.createServer(distServer);
  await new Promise((res) => spaServer.listen(0, '127.0.0.1', res));
  const spaPort = spaServer.address().port;
  const SPA_ORIGIN = `http://127.0.0.1:${spaPort}`;

  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `bv_gallery_vid_cdp_${Date.now()}`);
  const chromeProc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-background-timer-throttling',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let cdp = null;
  try {
    const wsDebuggerUrl = await new Promise((resolve, reject) => {
      let buf = '';
      const t = setTimeout(() => reject(new Error(`Chrome startup timeout: ${buf}`)), 15000);
      chromeProc.stderr.on('data', (d) => {
        buf += d.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(t);
          resolve(m[1]);
        }
      });
    });

    const targets = await (
      await fetch(wsDebuggerUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json/list'))
    ).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];

    class Cdp {
      constructor(wsUrl) {
        this.ws = new WebSocket(wsUrl);
        this.seq = 0;
        this.pending = new Map();
        this.listeners = new Map();
        this.ready = new Promise((res, rej) => {
          this.ws.addEventListener('open', res);
          this.ws.addEventListener('error', rej);
        });
        this.ws.addEventListener('message', (evt) => {
          const msg = JSON.parse(evt.data);
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve, reject } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          } else if (msg.method && this.listeners.has(msg.method)) {
            for (const fn of this.listeners.get(msg.method)) fn(msg.params);
          }
        });
      }
      on(method, fn) {
        if (!this.listeners.has(method)) this.listeners.set(method, []);
        this.listeners.get(method).push(fn);
      }
      async send(method, params = {}) {
        await this.ready;
        const id = ++this.seq;
        return new Promise((resolve, reject) => {
          this.pending.set(id, { resolve, reject });
          this.ws.send(JSON.stringify({ id, method, params }));
        });
      }
      async eval(expr) {
        const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result?.value;
      }
      close() {
        this.ws.close();
      }
    }

    cdp = new Cdp(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Fetch.enable', {
      patterns: [
        { urlPattern: 'http://localhost:5000/*', requestStage: 'Request' },
        { urlPattern: 'https://mock-media.local/*', requestStage: 'Request' },
        { urlPattern: 'https://fonts.googleapis.com/*', requestStage: 'Request' },
      ],
    });

    const pageErrors = [];
    cdp.on('Runtime.exceptionThrown', (ev) => {
      pageErrors.push(ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text || 'error');
    });

    const cdpAdminItems = [
      {
        _id: '7a0000000000000000000001',
        title: 'Editorial Clean Room Photo',
        description: 'Pure image card without video.',
        category: 'Lab',
        imageUrl: 'https://mock-media.local/photo1.png',
        imageAlt: 'Clean room workstation',
        videoUrl: '',
        isActive: true,
        sortOrder: 1,
      },
      {
        _id: '7a0000000000000000000002',
        title: 'Bioreactor Fermentation Walk-Through',
        description: 'Optional demonstration clip inside HeroVideoDialog.',
        category: 'Equipment',
        imageUrl: 'https://mock-media.local/photo2.png',
        imageAlt: 'Bioreactor thumbnail',
        videoUrl: 'https://mock-media.local/demo.mp4',
        videoMimeType: 'video/mp4',
        videoStorageProvider: 'supabase',
        videoStorageKey: 'gallery-videos/demo.mp4',
        isActive: true,
        sortOrder: 2,
      },
    ];
    let uploadVideoCalls = 0;
    let createCalls = 0;
    let deleteCalls = 0;

    cdp.on('Fetch.requestPaused', async (ev) => {
      const url = ev.request.url;
      const method = ev.request.method;
      const headers = [
        { name: 'Access-Control-Allow-Origin', value: SPA_ORIGIN },
        { name: 'Access-Control-Allow-Credentials', value: 'true' },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type, Accept, X-Requested-With, x-csrf-token, X-CSRF-Token, X-Idempotency-Key' },
        { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
      ];
      try {
        if (url.startsWith('https://fonts.googleapis.com/')) {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [{ name: 'Content-Type', value: 'text/css' }],
            body: Buffer.from('').toString('base64'),
          });
          return;
        }
        if (method === 'OPTIONS') {
          await cdp.send('Fetch.fulfillRequest', { requestId: ev.requestId, responseCode: 204, responseHeaders: headers });
          return;
        }
        if (url === 'https://mock-media.local/photo1.png' || url === 'https://mock-media.local/photo2.png') {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'image/png' }],
            body: TINY_PNG_BYTES.toString('base64'),
          });
          return;
        }
        if (url === 'https://mock-media.local/demo.mp4') {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'video/mp4' }],
            body: makeValidMp4Buffer(2048).toString('base64'),
          });
          return;
        }
        if (url.startsWith('http://localhost:5000/api/admin/auth/me') || url.startsWith('http://localhost:5000/api/auth/session')) {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ authenticated: true, csrfToken: 'mock-csrf-token', admin: { username: 'qaadmin', role: 'super_admin' } })).toString('base64'),
          });
          return;
        }
        if (url.startsWith('http://localhost:5000/api/auth/csrf-token')) {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ csrfToken: 'mock-csrf-token' })).toString('base64'),
          });
          return;
        }
        if (url.startsWith('http://localhost:5000/api/gallery')) {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ success: true, items: cdpAdminItems.filter((i) => i.isActive) })).toString('base64'),
          });
          return;
        }
        if (url.startsWith('http://localhost:5000/api/admin/gallery/upload-video') && method === 'POST') {
          uploadVideoCalls++;
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({
              success: true,
              videoUrl: 'https://mock-media.local/demo.mp4',
              videoStorageProvider: 'supabase',
              videoStorageKey: 'gallery-videos/gal_vid_uploaded.mp4',
              videoMimeType: 'video/mp4',
              videoFileSize: 2048,
            })).toString('base64'),
          });
          return;
        }
        if (url.startsWith('http://localhost:5000/api/admin/gallery') && method === 'GET') {
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({
              success: true,
              items: cdpAdminItems,
              counts: { all: cdpAdminItems.length, active: cdpAdminItems.length, inactive: 0, byCategory: { Lab: 1, Equipment: cdpAdminItems.length - 1 } },
              storageProvider: 'supabase',
            })).toString('base64'),
          });
          return;
        }
        if (url === 'http://localhost:5000/api/admin/gallery' && method === 'POST') {
          createCalls++;
          const parsed = ev.request.postData ? JSON.parse(ev.request.postData) : {};
          const created = {
            _id: `7a000000000000000000009${createCalls}`,
            ...parsed,
            sortOrder: cdpAdminItems.length + 1,
          };
          cdpAdminItems.push(created);
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 201,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ success: true, item: created })).toString('base64'),
          });
          return;
        }
        if (url.startsWith('http://localhost:5000/api/admin/gallery/') && method === 'DELETE') {
          deleteCalls++;
          const targetId = decodeURIComponent(url.split('/').pop());
          const idx = cdpAdminItems.findIndex((i) => i._id === targetId);
          if (idx >= 0) cdpAdminItems.splice(idx, 1);
          await cdp.send('Fetch.fulfillRequest', {
            requestId: ev.requestId,
            responseCode: 200,
            responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ success: true, deletedId: targetId })).toString('base64'),
          });
          return;
        }
        await cdp.send('Fetch.fulfillRequest', {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: [...headers, { name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from('{}').toString('base64'),
        });
      } catch {
        // Ignore paused teardown race
      }
    });

    async function waitForSelector(selector, timeoutMs = 15000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const found = await cdp.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
        if (found) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      const diag = await cdp.eval(`({ href: location.href, text: document.body.innerText.slice(0, 300) })`).catch(() => ({}));
      throw new Error(`Timeout waiting for selector: ${selector} | diag=${JSON.stringify(diag)} | errors=${JSON.stringify(pageErrors)}`);
    }

    async function waitForFn(expr, timeoutMs = 15000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (await cdp.eval(expr)) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      const diag = await cdp.eval(`({ href: location.href, text: document.body.innerText.slice(0, 300) })`).catch(() => ({}));
      throw new Error(`Timeout waiting for condition: ${expr} | diag=${JSON.stringify(diag)} | errors=${JSON.stringify(pageErrors)}`);
    }

    await testCase('C1. Public Gallery renders non-video image card cleanly & opens HeroVideoDialog for video card (Desktop + Mobile)', async () => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
      await cdp.send('Page.navigate', { url: `${SPA_ORIGIN}/gallery` });
      await waitForSelector('[data-gallery-card-id="7a0000000000000000000001"]');

      const cardAudit = await cdp.eval(`(() => {
        const imgCard = document.querySelector('[data-gallery-card-id="7a0000000000000000000001"]');
        const vidCard = document.querySelector('[data-gallery-card-id="7a0000000000000000000002"]');
        return {
          imgCardText: imgCard.innerText,
          imgCardHasVideoTag: Boolean(imgCard.querySelector('video')),
          vidCardHasPlayHint: vidCard.innerText.includes('Watch Video'),
          vidCardThumbImgCount: vidCard.querySelectorAll('img').length,
          vidCardInlineVideoTag: Boolean(vidCard.querySelector('video')),
        };
      })()`);
      assert.ok(cardAudit.imgCardText.includes('Expand'));
      assert.equal(cardAudit.imgCardHasVideoTag, false);
      assert.equal(cardAudit.vidCardHasPlayHint, true);
      assert.ok(cardAudit.vidCardThumbImgCount >= 1, 'Video card must keep image thumbnail');
      assert.equal(cardAudit.vidCardInlineVideoTag, false, 'Video card must NOT render background/inline <video>');

      // Click image-only card -> opens regular GalleryLightbox (no HeroVideoDialog)
      await cdp.eval(`document.querySelector('[data-gallery-card-id="7a0000000000000000000001"] button').click()`);
      await waitForSelector('[aria-label="Close lightbox"]');
      assert.equal(await cdp.eval(`Boolean(document.querySelector('[data-testid="hero-video-dialog"]'))`), false);
      await cdp.eval(`document.querySelector('[aria-label="Close lightbox"]').click()`);

      // Click video card -> opens HeroVideoDialog
      await cdp.eval(`document.querySelector('[data-gallery-card-id="7a0000000000000000000002"] button').click()`);
      await waitForSelector('[data-testid="hero-video-dialog"]');
      const dlgInfo = await cdp.eval(`(() => {
        const dlg = document.querySelector('[data-testid="hero-video-dialog"]');
        const vid = dlg.querySelector('video');
        return {
          controls: vid.controls,
          muted: vid.muted,
          src: vid.getAttribute('src'),
          rectWidth: dlg.getBoundingClientRect().width,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
        };
      })()`);
      assert.equal(dlgInfo.controls, true);
      assert.equal(dlgInfo.muted, true);
      assert.equal(dlgInfo.src, 'https://mock-media.local/demo.mp4');
      assert.equal(dlgInfo.overflowX, false);

      // Mobile check while dialog open & Escape close
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await new Promise((r) => setTimeout(r, 150));
      const mobileOverflow = await cdp.eval(`document.documentElement.scrollWidth > window.innerWidth`);
      assert.equal(mobileOverflow, false, 'HeroVideoDialog must fit mobile viewport cleanly');

      await cdp.eval(`document.querySelector('[aria-label="Close video dialog"]').click()`);
      await new Promise((r) => setTimeout(r, 150));
      assert.equal(await cdp.eval(`Boolean(document.querySelector('[data-testid="hero-video-dialog"]'))`), false);
    });

    await testCase('C2. Admin Gallery Modal supports optional video upload, filename display, preview, save & delete', async () => {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
      await cdp.send('Page.navigate', { url: `${SPA_ORIGIN}/admin/gallery` });
      await waitForFn(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Add Gallery Image'))`);

      // Open Create Modal
      await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Add Gallery Image')).click()`);
      await waitForSelector('#gallery-video-upload');

      const labelText = await cdp.eval(`document.querySelector('label[for="gallery-video-upload"]').textContent`);
      assert.ok(labelText.includes('Upload Video (Optional)'));

      // Write temp sample MP4 for DOM file input
      const tempVidPath = path.join(userDataDir, 'sample-clip.mp4');
      fs.writeFileSync(tempVidPath, makeValidMp4Buffer(2048));
      const docNode = await cdp.send('DOM.getDocument');
      const vidInput = await cdp.send('DOM.querySelector', {
        nodeId: docNode.root.nodeId,
        selector: '#gallery-video-upload',
      });
      await cdp.send('DOM.setFileInputFiles', { nodeId: vidInput.nodeId, files: [tempVidPath] });
      await waitForSelector('[data-testid="selected-video-filename"]');

      const previewState = await cdp.eval(`(() => {
        const fname = document.querySelector('[data-testid="selected-video-filename"]').textContent;
        const modal = document.querySelector('[role="dialog"]');
        const videoPreview = modal.querySelector('video');
        return {
          fname,
          hasVideoPreview: Boolean(videoPreview),
          previewControls: Boolean(videoPreview?.controls),
        };
      })()`);
      assert.equal(previewState.fname.trim(), 'sample-clip.mp4');
      assert.equal(previewState.hasVideoPreview, true);
      assert.equal(previewState.previewControls, true);

      // Fill required Title & Image URL and submit form
      await cdp.eval(`(() => {
        const modal = document.querySelector('[role="dialog"]');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        const imgInput = modal.querySelector('input[placeholder*="https://"]');
        setter.call(imgInput, 'https://mock-media.local/photo1.png');
        imgInput.dispatchEvent(new Event('input', { bubbles: true }));
        const titleInput = modal.querySelector('input[placeholder*="Laminar"]');
        setter.call(titleInput, 'Admin Video Item');
        titleInput.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await new Promise((r) => setTimeout(r, 100));
      await cdp.eval(`document.querySelector('[role="dialog"] button[type="submit"]').click()`);
      await new Promise((r) => setTimeout(r, 400));

      assert.equal(uploadVideoCalls, 1, 'Submitting with video must call /upload-video once');
      assert.equal(createCalls, 1, 'Submitting must create gallery item once');

      // Delete first item from Admin Gallery card
      await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Delete').click()`);
      await waitForSelector('button');
      await cdp.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Delete Permanently').click()`);
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(deleteCalls, 1, 'Confirming delete must call DELETE /api/admin/gallery/:id');
    });
  } finally {
    if (cdp) cdp.close();
    chromeProc.kill();
    await new Promise((res) => spaServer.close(res));
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore transient Windows Chrome lockfile teardown
    }
  }
}

console.log(`\nGallery Video Suite Summary: ${passes} passed, ${failures} failed`);
process.exit(failures > 0 ? 1 : 0);
