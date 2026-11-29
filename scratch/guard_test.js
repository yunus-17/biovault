// guard_test.js – validates atomic guard behavior
// Uses native fetch (Node >=18) and the Guard Mongoose model directly.
import fetch from 'node-fetch';

async function getFirstService() {
  const res = await fetch('http://localhost:5000/api/services');
  const data = await res.json();
  if (!data?.services?.length) throw new Error('No services available');
  const svc = data.services[0];
  return { serviceId: svc._id, serviceSlug: svc.slug };
}

import mongoose from '../server/node_modules/mongoose/index.js';
import Guard from '../server/src/models/Guard.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// MongoDB connection (same as app's config)
const MONGODB_URI = process.env.MONGODB_URI?.trim();
if (!MONGODB_URI) {
  console.error('MONGODB_URI not set');
  process.exit(1);
}
await mongoose.connect(MONGODB_URI);

async function send(payload) {
  const res = await fetch('http://localhost:5000/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function makePayload() {
  return {
    customerName: 'Test User',
    email: 'guardtest@example.com',
    phone: '+911234567890',
    organisation: 'Test Org',
    location: 'Test City',
    // placeholders – will be overridden in main()
    serviceId: '',
    serviceSlug: '',
    sampleType: 'Blood',
    sampleDescription: '',
    quantity: 1,
    additionalRequirements: '',
    preferredDate: null,
    website: '',
    emailConsent: true,
    whatsappConsent: false,
  };
}

function computeDuplicateKey(payload) {
  if (!Array.isArray(payload.services)) return '';
  const parts = payload.services.map(it => {
    const identifier = it.serviceId && it.serviceId.length ? it.serviceId : it.serviceSlug;
    return `${identifier}:${it.quantity}`;
  }).sort();
  return parts.join('|');
}

async function main() {
  const payload = makePayload();
  const dupKey = computeDuplicateKey(payload);
  const email = payload.email.toLowerCase();

  console.log('=== First submission (should be 201)');
  console.log(await send(payload));

  console.log('=== Immediate duplicate (should be 409)');
  console.log(await send(payload));

  // Force guard expiry by setting expiresAt in the past
  await Guard.updateOne({ email, duplicateKey: dupKey }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  console.log('=== After manual expiry (should be 201)');
  console.log(await send(payload));

  // Concurrent requests – only one should succeed
  console.log('=== Concurrent duplicate requests');
  const [r1, r2] = await Promise.all([send(payload), send(payload)]);
  console.log('Req1', r1.status);
  console.log('Req2', r2.status);

  // Failure after guard acquisition – omit required field
  const badPayload = { ...payload, customerName: '' }; // triggers validation error
  console.log('=== Bad payload (should be 400)');
  console.log(await send(badPayload));

  // Clean up: remove any guards for this email
  await Guard.deleteMany({ email });
  await mongoose.disconnect();
}

main().catch(err => { console.error(err); process.exit(1); });
