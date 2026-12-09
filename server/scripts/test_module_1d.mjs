/**
 * BIOVAULT — Module I-D: SEO, Responsive Design & Accessibility Verification Suite
 *
 * Part A — Static & Unit Checks (No browser required; robots.txt, sitemap.xml, index.html,
 *          dynamic SEO route resolution, configurable domain canonicals, noindex on admin/receipt).
 * Part B — Real Headless Chrome CDP Verification across all 7 required viewports
 *          (360, 390, 430, 768, 1024, 1366, 1920) against `vite preview` (production dist)
 *          with mocked `/api/*` fixture interception (ZERO main DB writes, ZERO real emails).
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { PUBLIC_INDEXABLE_ROUTES, resolveRouteSeo } from '../../client/src/utils/seo.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.resolve(__dirname, '../../client');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

let partAPass = 0;
let partAFail = 0;
let partBPass = 0;
let partBFail = 0;

function testA(name, fn) {
  try {
    fn();
    console.log(`[PASS][STATIC/UNIT] ${name}`);
    partAPass++;
  } catch (err) {
    console.error(`[FAIL][STATIC/UNIT] ${name}: ${err.stack || err.message}`);
    partAFail++;
  }
}

async function testB(name, fn) {
  try {
    await fn();
    console.log(`[PASS][BROWSER-CDP] ${name}`);
    partBPass++;
  } catch (err) {
    console.error(`[FAIL][BROWSER-CDP] ${name}: ${err.stack || err.message}`);
    partBFail++;
  }
}

console.log('='.repeat(78));
console.log('BIOVAULT Module I-D: SEO, Responsive Design & Accessibility Suite');
console.log('='.repeat(78));
console.log('\n=== PART A: Static SEO, Robots, Sitemap & Route Meta Unit Checks ===');

testA('S01. index.html includes viewport, description, robots, Open Graph, Twitter cards & favicon', () => {
  const html = fs.readFileSync(path.join(CLIENT_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes('name="viewport"'));
  assert.ok(html.includes('name="description"'));
  assert.ok(html.includes('property="og:title"'));
  assert.ok(html.includes('property="og:description"'));
  assert.ok(html.includes('name="twitter:card"'));
  assert.ok(html.includes('rel="icon"'));
  assert.ok(!html.includes('example.com'), 'Must never publish invented placeholder domain');
});

testA('S02. robots.txt allows public routes and disallows /admin, /api/, and /order/receipt', () => {
  const robots = fs.readFileSync(path.join(CLIENT_DIR, 'public/robots.txt'), 'utf8');
  assert.ok(/User-agent:\s*\*/.test(robots));
  assert.ok(/Allow:\s*\//.test(robots));
  assert.ok(/Disallow:\s*\/admin/.test(robots));
  assert.ok(/Disallow:\s*\/api\//.test(robots));
  assert.ok(/Disallow:\s*\/order\/receipt/.test(robots));
});

testA('S03. sitemap.xml contains strictly public indexable routes and omits private/admin/API routes', () => {
  const sitemap = fs.readFileSync(path.join(CLIENT_DIR, 'public/sitemap.xml'), 'utf8');
  const locs = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
  assert.deepStrictEqual(locs, PUBLIC_INDEXABLE_ROUTES);
  assert.ok(!sitemap.includes('/admin'));
  assert.ok(!sitemap.includes('/receipt'));
  assert.ok(!sitemap.includes('/api'));
  assert.ok(!sitemap.includes('example.com'));
});

testA('S04. Route SEO metadata is unique across public routes and marks /admin, /order/receipt & 404 as noindex', () => {
  const titles = new Set();
  for (const r of [...PUBLIC_INDEXABLE_ROUTES, '/order']) {
    const meta = resolveRouteSeo(r);
    assert.ok(meta.title && meta.description);
    assert.strictEqual(meta.robots, 'index, follow');
    assert.ok(!titles.has(meta.title), `Duplicate title on ${r}`);
    titles.add(meta.title);
  }
  assert.strictEqual(resolveRouteSeo('/admin/dashboard').robots, 'noindex, nofollow');
  assert.strictEqual(resolveRouteSeo('/admin/login').robots, 'noindex, nofollow');
  assert.strictEqual(resolveRouteSeo('/order/receipt/BV-20261201-AAA').robots, 'noindex, nofollow');
  assert.strictEqual(resolveRouteSeo('/unknown-page-xyz').robots, 'noindex, nofollow');
});

console.log('\n=== PART B: Real Headless Chrome CDP Verification (Production Dist Preview) ===');

const MOCK_SERVICES = [
  {
    _id: '6b072df6481d773db6070de0',
    name: 'Fungal Identification Service',
    slug: 'fungal-identification-service',
    category: 'Microbial Identification Services',
    shortDescription: 'Microscopic and morphological fungal strain identification.',
    priceStatus: 'confirmed',
    price: 2500,
    currency: 'INR',
    priceUnit: 'per strain',
    turnaroundLabel: '5 working days',
    image: '/images/services/fungal.svg',
    isActive: true,
    sortOrder: 1,
  },
];

const MOCK_GALLERY = [
  {
    _id: 'gal1',
    title: 'Class-II Biosafety Workspace',
    description: 'Sterile laminar flow cabinet workflow.',
    category: 'Lab',
    imageUrl: '/images/services/bacterial.svg',
    imageAlt: 'Biosafety workspace illustration',
    isActive: true,
    sortOrder: 1,
  },
];

const MOCK_BOOKINGS = [
  {
    _id: 'bk1',
    bookingId: 'BV-20261201-AAA111',
    customerName: 'Dr. Kavya Rao',
    email: 'kavya@genomics.org',
    phone: '9876543210',
    organisation: 'National Lab',
    services: [{ serviceNameSnapshot: 'Fungal Identification Service', quantity: 2, lineTotal: 5000 }],
    estimatedTotal: 5000,
    status: 'pending',
    emailNotificationStatus: 'sent',
    createdAt: '2026-12-01T08:00:00.000Z',
  },
];

const MOCK_ENQUIRIES = [
  {
    _id: 'enq1',
    enquiryReference: 'ENQ-20261201-XYZ',
    fullName: 'Dr. Aarav Menon',
    email: 'aarav@institute.org',
    phone: '9876543210',
    institution: 'Bio Institute',
    subject: 'Custom Culture Quote',
    message: 'Requesting institutional pricing.',
    status: 'new',
    notificationStatus: 'sent',
    createdAt: '2026-12-01T08:00:00.000Z',
  },
];

let mockAuthenticated = true;

function mockApiResponse(urlStr) {
  const url = new URL(urlStr);
  const p = url.pathname;
  if (p === '/api/health') return { status: 200, body: { process: 'online', ready: true } };
  if (p === '/api/admin/auth/me' || p === '/api/admin/auth/session') {
    if (!mockAuthenticated) {
      return { status: 200, body: { authenticated: false, admin: null } };
    }
    return { status: 200, body: { authenticated: true, admin: { id: 'a1', username: 'qa_admin', role: 'superadmin' }, csrfToken: 'mock-csrf' } };
  }
  if (p === '/api/admin/dashboard') {
    return {
      status: 200,
      body: {
        kpis: { totalBookings: 40, pendingBookings: 12, reviewedBookings: 3, confirmedBookings: 15, totalEnquiries: 10, unreadEnquiries: 3, uniqueCustomers: 28, activeServices: 17 },
        meta: { timezone: 'Asia/Kolkata' },
        attentionRequired: { oldestPendingBooking: null, pendingCount: 0, unreadEnquiriesCount: 0 },
        bookings: { trend: [{ date: '2026-12-01', count: 4 }], statusBreakdown: { pending: 12, reviewed: 3, confirmed: 15, cancelled: 0 }, granularity: 'daily' },
        enquiries: { trend: [{ date: '2026-12-01', count: 2 }], statusBreakdown: { new: 3, read: 4, resolved: 3 } },
        services: { inactiveCount: 0, topRequested: [{ name: 'Fungal ID', bookingCount: 5 }] },
        customers: { repeatCount: 6 },
        gallery: { latestItems: MOCK_GALLERY },
        recentActivity: { bookings: MOCK_BOOKINGS, enquiries: MOCK_ENQUIRIES },
      },
    };
  }
  if (p === '/api/services' || p === '/api/admin/services') {
    return {
      status: 200,
      body: {
        services: MOCK_SERVICES,
        total: 1,
        counts: { all: 1, active: 1, inactive: 0, byCategory: { 'Microbial Identification Services': 1 } },
        categories: ['Microbial Identification Services'],
      },
    };
  }
  if (p === '/api/gallery' || p === '/api/admin/gallery') {
    return { status: 200, body: { success: true, items: MOCK_GALLERY, counts: { all: 1, active: 1, inactive: 0, byCategory: { Lab: 1 } } } };
  }
  if (p === '/api/admin/bookings') {
    return { status: 200, body: { bookings: MOCK_BOOKINGS, total: 1, counts: { all: 1, pending: 1, reviewed: 0, confirmed: 0, completed: 0, cancelled: 0 }, pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } } };
  }
  if (p === '/api/admin/enquiries') {
    return { status: 200, body: { enquiries: MOCK_ENQUIRIES, total: 1, counts: { all: 1, new: 1, read: 0, replied: 0, archived: 0 }, pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } } };
  }
  if (p === '/api/admin/customers') {
    return { status: 200, body: { customers: [{ _id: 'c1', email: 'kavya@genomics.org', customerName: 'Dr. Kavya Rao', phone: '9876543210', organisation: 'National Lab', bookingCount: 2, totalEstimatedValue: 10000, lastActivityAt: '2026-12-01T08:00:00.000Z' }], total: 1, counts: { all: 1, bookingsOnly: 1, enquiriesOnly: 0, both: 0 }, pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } } };
  }
  if (p === '/api/admin/audit-logs') {
    return { status: 200, body: { logs: [{ _id: 'log1', adminUsername: 'qa_admin', action: 'LOGIN', resourceType: 'auth', summary: 'Admin login.', success: true, createdAt: '2026-12-01T08:00:00.000Z' }], pagination: { page: 1, limit: 25, total: 1, totalPages: 1, hasNext: false, hasPrev: false } } };
  }
  if (p === '/api/admin/settings') {
    return { status: 200, body: { admin: { username: 'qa_admin', role: 'superadmin' }, activeSessionCount: 1 } };
  }
  if (p === '/api/admin/email-outbox') {
    return { status: 200, body: { jobs: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 1 }, summary: { byStatus: {}, byJobType: {} } } };
  }
  return { status: 200, body: {} };
}

// Serve production `client/dist` directly in-process (matching Vercel static + SPA rewrite)
const DIST_DIR = path.join(CLIENT_DIR, 'dist');
assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'client/dist must be built before running test_module_1d');

const distApp = express();
distApp.use(express.static(DIST_DIR));
distApp.use('/api', (req, res) => {
  const mock = mockApiResponse(`http://127.0.0.1${req.originalUrl}`);
  res.status(mock.status).json(mock.body);
});
distApp.use((_req, res) => {
  res.sendFile(path.join(DIST_DIR, 'index.html'));
});

const distServer = http.createServer(distApp);
await new Promise((resolve) => distServer.listen(0, '127.0.0.1', resolve));
const BASE_URL = `http://127.0.0.1:${distServer.address().port}`;

const USER_DATA_DIR = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_biovault_ibd_verify');
const chromeProc = spawn(CHROME_PATH, [
  '--headless=new',
  '--remote-debugging-port=9233',
  `--user-data-dir=${USER_DATA_DIR}`,
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
]);

await new Promise((r) => setTimeout(r, 1500));

const VIEWPORTS = [
  { name: '360', width: 360, height: 800, mobile: true },
  { name: '390', width: 390, height: 844, mobile: true },
  { name: '430', width: 430, height: 932, mobile: true },
  { name: '768', width: 768, height: 1024, mobile: true },
  { name: '1024', width: 1024, height: 768, mobile: false },
  { name: '1366', width: 1366, height: 768, mobile: false },
  { name: '1920', width: 1920, height: 1080, mobile: false },
];

const PUBLIC_ROUTES = ['/', '/about', '/services', '/gallery', '/contact', '/order', '/order/receipt/BV-TEST-1'];
const ADMIN_ROUTES = [
  '/admin/dashboard',
  '/admin/bookings',
  '/admin/enquiries',
  '/admin/services',
  '/admin/customers',
  '/admin/gallery',
  '/admin/audit-logs',
  '/admin/settings',
];

try {
  const versionRes = await fetch('http://127.0.0.1:9233/json/version');
  const { webSocketDebuggerUrl } = await versionRes.json();
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let browserId = 1;
  const bCbs = new Map();
  ws.onmessage = (ev) => {
    const d = JSON.parse(ev.data);
    if (d.id && bCbs.has(d.id)) {
      bCbs.get(d.id)(d.result);
      bCbs.delete(d.id);
    }
  };
  const bSend = (method, params = {}) => new Promise((res) => {
    const id = browserId++;
    bCbs.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });

  const { targetId } = await bSend('Target.createTarget', { url: 'about:blank' });
  const pageWs = new WebSocket(`ws://127.0.0.1:9233/devtools/page/${targetId}`);
  await new Promise((res) => (pageWs.onopen = res));

  let pageMsgId = 1;
  const pCbs = new Map();
  const pSend = (method, params = {}) => new Promise((res) => {
    const id = pageMsgId++;
    pCbs.set(id, res);
    pageWs.send(JSON.stringify({ id, method, params }));
  });

  pageWs.onmessage = async (ev) => {
    const d = JSON.parse(ev.data);
    if (d.id && pCbs.has(d.id)) {
      pCbs.get(d.id)(d.result);
      pCbs.delete(d.id);
      return;
    }
    if (d.method === 'Fetch.requestPaused') {
      const { requestId, request } = d.params;
      if (request.url.includes('/api/')) {
        const corsHeaders = [
          { name: 'Access-Control-Allow-Origin', value: BASE_URL },
          { name: 'Access-Control-Allow-Credentials', value: 'true' },
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
          {
            name: 'Access-Control-Allow-Headers',
            value:
              'Content-Type, Accept, Authorization, X-Requested-With, x-csrf-token, x-receipt-token, Idempotency-Key, X-Init-Request-Id, X-Recovery-Token',
          },
        ];

        if (request.method === 'OPTIONS') {
          await pSend('Fetch.fulfillRequest', {
            requestId,
            responseCode: 204,
            responseHeaders: corsHeaders,
            body: '',
          });
          return;
        }

        const mock = mockApiResponse(request.url);
        const raw = Buffer.from(JSON.stringify(mock.body)).toString('base64');
        await pSend('Fetch.fulfillRequest', {
          requestId,
          responseCode: mock.status,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            ...corsHeaders,
          ],
          body: raw,
        });
      } else {
        await pSend('Fetch.continueRequest', { requestId });
      }
    }
  };

  await pSend('Page.enable');
  await pSend('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });

  async function waitForMainRender(expectedRoute, extraSelector = '') {
    const deadline = Date.now() + 7000;
    while (Date.now() < deadline) {
      const ready = await pSend('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const pathOk = !${JSON.stringify(expectedRoute)} || window.location.pathname === ${JSON.stringify(expectedRoute)};
          const hasH1 = Boolean(document.querySelector('h1'));
          const mainOk = document.querySelectorAll('main').length === 1;
          const extraOk = !${JSON.stringify(extraSelector)} || Boolean(document.querySelector(${JSON.stringify(extraSelector)}));
          const notLoading = !document.body.innerText.includes('Loading service') && !document.body.innerText.includes('Verifying session');
          return pathOk && hasH1 && mainOk && extraOk && notLoading;
        })()`,
      });
      if (ready?.result?.value) return;
      await new Promise((r) => setTimeout(r, 40));
    }
    throw new Error(`Timed out waiting for route '${expectedRoute}' to render`);
  }

  for (const vp of VIEWPORTS) {
    await testB(`V-${vp.name}: All 15 public & admin routes pass overflow, heading, landmark, SEO meta, alt & label checks`, async () => {
      await pSend('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.mobile,
      });

      const seenTitles = new Set();
      for (const route of [...PUBLIC_ROUTES, ...ADMIN_ROUTES]) {
        await pSend('Page.navigate', { url: `${BASE_URL}${route}` });
        await waitForMainRender(route);
        await new Promise((r) => setTimeout(r, 30));

        const check = await pSend('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const path = window.location.pathname;
            const overflowPx = document.documentElement.scrollWidth - document.documentElement.clientWidth;
            const mainCount = document.querySelectorAll('main').length;
            const h1Count = document.querySelectorAll('h1').length;
            const title = document.title;
            const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
            const robots = document.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
            const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
            const imgsNoAlt = Array.from(document.querySelectorAll('img')).filter(i => i.getAttribute('alt') === null).length;
            const iconBtnsNoLabel = Array.from(document.querySelectorAll('button')).filter(b => !b.textContent.trim() && !b.getAttribute('aria-label')).length;
            return { path, overflowPx, mainCount, h1Count, title, hasDesc: Boolean(desc), robots, hasOg: Boolean(ogTitle), imgsNoAlt, iconBtnsNoLabel };
          })()`,
        });

        const v = check?.result?.value;
        assert.ok(v, `No DOM evaluation result on ${route} @ ${vp.name}px`);
        assert.strictEqual(v.path, route, `Unexpected redirect from ${route} to ${v.path} @ ${vp.name}px`);
        assert.ok(v.overflowPx <= 0, `Horizontal overflow on ${route} @ ${vp.name}px: ${v.overflowPx}px`);
        assert.strictEqual(v.mainCount, 1, `Expected 1 <main> landmark on ${route}, got ${v.mainCount}`);
        assert.ok(v.h1Count >= 1, `Missing <h1> on ${route} @ ${vp.name}px`);
        assert.ok(v.hasDesc && v.hasOg, `Missing SEO meta tags on ${route}`);
        assert.strictEqual(v.imgsNoAlt, 0, `Found <img> missing alt on ${route}`);
        assert.strictEqual(v.iconBtnsNoLabel, 0, `Found icon button without aria-label on ${route}`);

        if (route.startsWith('/admin') || route.startsWith('/order/receipt')) {
          assert.strictEqual(v.robots, 'noindex, nofollow', `Private route ${route} must be noindex`);
        } else {
          assert.strictEqual(v.robots, 'index, follow', `Public route ${route} must be index, follow`);
          seenTitles.add(v.title);
        }
      }
      assert.strictEqual(seenTitles.size, PUBLIC_ROUTES.length - 1, 'Each distinct public route must have a unique <title>');
    });
  }

  await testB('INT-01. Interactive checks: Mobile drawer toggle + Service detail modal Escape close + Gallery lightbox + Static robots/sitemap fetch', async () => {
    await pSend('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    // Check robots.txt & sitemap.xml served cleanly on preview
    const rRes = await fetch(`${BASE_URL}/robots.txt`);
    assert.strictEqual(rRes.status, 200);
    assert.ok((await rRes.text()).includes('Disallow: /admin'));

    const sRes = await fetch(`${BASE_URL}/sitemap.xml`);
    assert.strictEqual(sRes.status, 200);
    assert.ok((await sRes.text()).includes('<loc>/services</loc>'));

    // Services modal open & Escape close
    await pSend('Page.navigate', { url: `${BASE_URL}/services` });
    await waitForMainRender('/services');

    // Wait up to 4s for service card button (`Read more ...`) to render after fetchServices()
    let readMoreFound = false;
    const svcDeadline = Date.now() + 4000;
    while (Date.now() < svcDeadline) {
      const checkBtn = await pSend('Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('aria-label')?.startsWith('Read more')))`,
      });
      if (checkBtn?.result?.value) {
        readMoreFound = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    assert.strictEqual(readMoreFound, true, 'Service card Read More button must render on /services');

    await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('aria-label')?.startsWith('Read more')).click()`,
    });
    await new Promise((r) => setTimeout(r, 150));

    const opened = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `Boolean(document.querySelector('[role="dialog"]'))`,
    });
    assert.strictEqual(opened?.result?.value, true, 'Service detail dialog must open cleanly');

    await pSend('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await new Promise((r) => setTimeout(r, 150));
    const closed = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `Boolean(document.querySelector('[role="dialog"]'))`,
    });
    assert.strictEqual(closed?.result?.value, false, 'Escape key must close service detail dialog');

    // Public header mobile drawer toggle check @ 390px
    const hdrToggle = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const btn = document.querySelector('button.home-header__menu-toggle');
        if (!btn) return null;
        btn.click();
        return btn.getAttribute('aria-expanded');
      })()`,
    });
    await new Promise((r) => setTimeout(r, 80));
    const hdrExpanded = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.querySelector('button.home-header__menu-toggle')?.getAttribute('aria-expanded')`,
    });
    assert.strictEqual(hdrExpanded?.result?.value || hdrToggle?.result?.value, 'true', 'Public mobile navigation toggle must open cleanly');

    // Admin mobile drawer open & aria-expanded check + Escape close at 360px
    await pSend('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
    await pSend('Page.navigate', { url: `${BASE_URL}/admin/dashboard` });
    await waitForMainRender('/admin/dashboard', 'button[aria-controls="admin-navigation-drawer"]');
    await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.querySelector('button[aria-controls="admin-navigation-drawer"]').click()`,
    });
    await new Promise((r) => setTimeout(r, 100));
    const menuOk = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.querySelector('button[aria-controls="admin-navigation-drawer"]')?.getAttribute('aria-expanded')`,
    });
    assert.strictEqual(menuOk?.result?.value, 'true', 'Admin mobile navigation drawer must toggle aria-expanded=true');

    await pSend('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await new Promise((r) => setTimeout(r, 100));
    const menuClosed = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.querySelector('button[aria-controls="admin-navigation-drawer"]')?.getAttribute('aria-expanded')`,
    });
    assert.strictEqual(menuClosed?.result?.value, 'false', 'Escape key must close admin mobile drawer');

    // Gallery lightbox open & Escape close check
    await pSend('Page.navigate', { url: `${BASE_URL}/gallery` });
    await waitForMainRender('/gallery', '[data-gallery-card-id]');
    await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.querySelector('[data-gallery-card-id] button')?.click() || document.querySelector('[data-gallery-card-id]')?.click()`,
    });
    await new Promise((r) => setTimeout(r, 150));
    const lbOpen = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `Boolean(document.querySelector('[role="dialog"]'))`,
    });
    assert.strictEqual(lbOpen?.result?.value, true, 'Gallery lightbox must open cleanly');
    await pSend('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await new Promise((r) => setTimeout(r, 120));
    const lbClosed = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `Boolean(document.querySelector('[role="dialog"]'))`,
    });
    assert.strictEqual(lbClosed?.result?.value, false, 'Escape key must close gallery lightbox');

    // Contact form validation feedback check
    await pSend('Page.navigate', { url: `${BASE_URL}/contact` });
    await waitForMainRender('/contact', 'form button[type="submit"]');
    await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.querySelector('form button[type="submit"]').click()`,
    });
    await new Promise((r) => setTimeout(r, 120));
    const formFeedback = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `document.body.innerText.includes('Full Name is required.')`,
    });
    assert.strictEqual(formFeedback?.result?.value, true, 'Contact form must display accessible validation feedback');

    // Route protection check: unauthenticated visit to /admin/dashboard redirects to /admin/login with noindex + accessible toggle
    mockAuthenticated = false;
    await pSend('Page.navigate', { url: `${BASE_URL}/admin/dashboard` });
    await waitForMainRender('/admin/login', 'button[aria-label="Show password"]');
    const loginCheck = await pSend('Runtime.evaluate', {
      returnByValue: true,
      expression: `({ path: window.location.pathname, robots: document.querySelector('meta[name="robots"]')?.getAttribute('content'), mains: document.querySelectorAll('main').length, overflowPx: document.documentElement.scrollWidth - document.documentElement.clientWidth })`,
    });
    assert.strictEqual(loginCheck?.result?.value?.path, '/admin/login');
    assert.strictEqual(loginCheck?.result?.value?.robots, 'noindex, nofollow');
    assert.strictEqual(loginCheck?.result?.value?.mains, 1);
    assert.ok(loginCheck?.result?.value?.overflowPx <= 0);
  });

  ws.close();
} finally {
  chromeProc.kill();
  distServer.close();
}

console.log('\n' + '='.repeat(78));
console.log(`STATIC/UNIT CHECKS : ${partAPass} passed, ${partAFail} failed`);
console.log(`CHROME CDP CHECKS  : ${partBPass} passed, ${partBFail} failed`);
console.log('='.repeat(78));

if (partAFail > 0 || partBFail > 0) {
  process.exit(1);
}
process.exit(0);
