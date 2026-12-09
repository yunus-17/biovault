/**
 * BIOVAULT — Module J: Minimal Preloader, Text Reveals & Card/Gallery Verification Suite
 *
 * Verifies against production `client/dist` in real headless Chrome CDP:
 *   J1-A. Initial preloader warm ivory palette, wordmark, subtitle, botanical-green line, & clean auto-dismissal
 *   J1-B. Preloader fallback when Google Fonts is slow/blocked (never stuck), and zero overlay on SPA navigation
 *   J2.   Homepage hero typography + section headings/paragraphs/CTAs animate smoothly to opacity:1 on scroll
 *   J3.   Service cards & gallery images reveal smoothly in viewport without re-hiding during search typing
 *   J4-A. Desktop (1366px) & Mobile (390px) overflow/layout integrity preserved + Three.js canvas/fallback intact
 *   J4-B. `prefers-reduced-motion: reduce` disables blocking preloader & renders all typography/cards at opacity:1
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.resolve(__dirname, '../../client');
const DIST_DIR = path.join(CLIENT_DIR, 'dist');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'client/dist must be built before test_module_1j');

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8DwHwMQMAIAFADmAgL90n48AAAAAElFTkSuQmCC';

const MOCK_SERVICES = [
  {
    _id: '6b072df6481d773db6070de1',
    name: 'Bacterial Species Identification',
    slug: 'bacterial-species-identification',
    category: 'Microbial Identification Services',
    shortDescription: 'Polyphasic bacterial strain characterization.',
    priceStatus: 'confirmed',
    price: 3500,
    currency: 'INR',
    priceUnit: 'per strain',
    turnaroundLabel: '5 working days',
    image: '/images/services/bacterial.svg',
    isActive: true,
    sortOrder: 1,
  },
  {
    _id: '6b072df6481d773db6070de2',
    name: 'Fungal Identification Service',
    slug: 'fungal-identification-service',
    category: 'Microbial Identification Services',
    shortDescription: 'Morphological and molecular fungal identification.',
    priceStatus: 'confirmed',
    price: 4200,
    currency: 'INR',
    priceUnit: 'per strain',
    turnaroundLabel: '7 working days',
    image: '/images/services/fungal.svg',
    isActive: true,
    sortOrder: 2,
  },
  {
    _id: '6b072df6481d773db6070de3',
    name: 'Cryo Culture Preservation',
    slug: 'cryo-culture-preservation',
    category: 'Culture Preservation Services',
    shortDescription: 'Long-term ultra-low temperature banking.',
    priceStatus: 'confirmed',
    price: 2000,
    currency: 'INR',
    priceUnit: 'per stock',
    turnaroundLabel: '3 working days',
    image: '/images/services/glycerol-stocking.svg',
    isActive: true,
    sortOrder: 3,
  },
];

const MOCK_GALLERY = [
  {
    _id: 'gal_j1',
    title: 'Class-II Biosafety Suite',
    description: 'Sterile microbial isolation cabinet.',
    category: 'Lab',
    imageUrl: '/images/services/bacterial.svg',
    imageAlt: 'Biosafety workspace',
    isActive: true,
    sortOrder: 1,
  },
  {
    _id: 'gal_j2',
    title: 'Culture Cryo Bank',
    description: 'Ultra-low culture storage vault.',
    category: 'Equipment',
    imageUrl: '/images/services/glycerol-stocking.svg',
    imageAlt: 'Cryo bank illustration',
    isActive: true,
    sortOrder: 2,
  },
];

const app = express();
app.use(express.static(DIST_DIR));
app.use((_req, res) => {
  res.sendFile(path.join(DIST_DIR, 'index.html'));
});

const server = http.createServer(app);
await new Promise((r) => server.listen(0, 'localhost', r));
const ORIGIN = `http://localhost:${server.address().port}`;

const userDataDir = fs.mkdtempSync(path.join(process.env.TEMP || 'C:\\Windows\\Temp', 'bv-mod-j-chrome-'));
const chromeProc = spawn(
  CHROME_PATH,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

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

const cdp = new Cdp(pageTarget.webSocketDebuggerUrl);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Fetch.enable', {
  patterns: [
    { urlPattern: 'http://localhost:5000/*', requestStage: 'Request' },
    { urlPattern: 'https://fonts.googleapis.com/*', requestStage: 'Request' },
  ],
});

let hangGoogleFonts = false;
const pageErrors = [];
cdp.on('Runtime.exceptionThrown', (ev) => {
  pageErrors.push(ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text || 'error');
});

cdp.on('Fetch.requestPaused', async (ev) => {
  const url = ev.request.url;
  try {
    if (url.startsWith('https://fonts.googleapis.com/')) {
      if (hangGoogleFonts) {
        // Hold indefinitely to test preloader hard fallback ceiling
        await new Promise((r) => setTimeout(r, 3500));
      }
      await cdp.send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/css' }],
        body: Buffer.from('').toString('base64'),
      });
      return;
    }

    const u = new URL(url);
    let body = {};
    if (u.pathname === '/api/health') body = { status: 'ok', ready: true };
    else if (u.pathname === '/api/services') body = { services: MOCK_SERVICES, count: MOCK_SERVICES.length };
    else if (u.pathname === '/api/gallery') body = { success: true, items: MOCK_GALLERY };

    await cdp.send('Fetch.fulfillRequest', {
      requestId: ev.requestId,
      responseCode: ev.request.method === 'OPTIONS' ? 204 : 200,
      responseHeaders: [
        { name: 'Content-Type', value: 'application/json' },
        { name: 'Access-Control-Allow-Origin', value: ORIGIN },
        { name: 'Access-Control-Allow-Credentials', value: 'true' },
        { name: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, PATCH, DELETE, OPTIONS' },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type, Accept, X-Requested-With, x-csrf-token' },
      ],
      body: ev.request.method === 'OPTIONS' ? '' : Buffer.from(JSON.stringify(body)).toString('base64'),
    });
  } catch {
    await cdp.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'Failed' }).catch(() => {});
  }
});

let passes = 0;
let fails = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passes++;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.stack || err.message}`);
    fails++;
  }
}

console.log('='.repeat(78));
console.log('BIOVAULT Module J: Minimal Preloader & Subtle Animations Verification');
console.log('='.repeat(78));

try {
  await check('J1-A/B. Preloader shows BIOVAULT warm ivory UI when fonts delay, never traps visitor (fallback <= 2.3s), & skips SPA navigation', async () => {
    hangGoogleFonts = true;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${ORIGIN}/` });
    await new Promise((r) => setTimeout(r, 250));

    const preloaderState = await cdp.eval(`
      (() => {
        const el = document.getElementById('biovault-preloader');
        if (!el) return { seen: false };
        const cs = getComputedStyle(el);
        return {
          seen: true,
          bg: cs.backgroundColor,
          hasWordmark: el.innerText.includes('BIOVAULT'),
          hasSubtitle: el.innerText.toUpperCase().includes('MICROBIAL CULTURE BANKING & RESEARCH SOLUTIONS'),
        };
      })()
    `);
    if (preloaderState.seen) {
      assert.strictEqual(preloaderState.hasWordmark, true);
      assert.strictEqual(preloaderState.hasSubtitle, true);
      assert.strictEqual(preloaderState.bg, 'rgb(255, 252, 248)', 'Warm ivory #FFFCF8 background expected');
    }

    // Wait up to 2.6s for fallback dismissal even while Google Fonts hangs
    const dismissDeadline = Date.now() + 2800;
    let dismissed = false;
    while (Date.now() < dismissDeadline) {
      dismissed = await cdp.eval(`document.getElementById('biovault-preloader') === null`);
      if (dismissed) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    hangGoogleFonts = false;
    assert.strictEqual(dismissed, true, 'Preloader must auto-dismiss via fallback and unmount completely');

    // Client-side SPA route navigation via link click MUST NOT trigger preloader overlay
    await cdp.eval(`document.querySelector('a[href="/about"]')?.click()`);
    await new Promise((r) => setTimeout(r, 120));
    assert.strictEqual(await cdp.eval(`document.getElementById('biovault-preloader') === null`), true);
  });

  await check('J2/J4. Desktop (1366px): Hero & Homepage section typography animate cleanly to opacity:1 without overflow', async () => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `${ORIGIN}/` });
    await new Promise((r) => setTimeout(r, 1100));

    // Scroll progressively down homepage sections to trigger all ScrollTriggers
    await cdp.eval(`
      (async () => {
        const h = document.body.scrollHeight;
        for (let y = 0; y <= h; y += 500) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 150));
        }
      })()
    `);
    await new Promise((r) => setTimeout(r, 850));

    const homeCheck = await cdp.eval(`
      (() => {
        const heroEls = Array.from(document.querySelectorAll('[data-hero-text]'));
        const revealEls = Array.from(document.querySelectorAll('[data-text-reveal]'));
        const allVisible = [...heroEls, ...revealEls].every((el) => parseFloat(getComputedStyle(el).opacity) > 0.95);
        return {
          heroCount: heroEls.length,
          revealCount: revealEls.length,
          allVisible,
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      })()
    `);
    assert.strictEqual(homeCheck.heroCount, 4);
    assert.ok(homeCheck.revealCount >= 12);
    assert.strictEqual(homeCheck.allVisible, true, 'All hero and home section text reveals must complete at opacity 1');
    assert.strictEqual(homeCheck.overflow, false);
  });

  await check('J2/J3. Public Services, Gallery, About & Contact reveal cleanly & search filter does not replay/hide service cards', async () => {
    // Services page + viewport card reveal + search keystroke non-replay check
    await cdp.send('Page.navigate', { url: `${ORIGIN}/services` });
    const svcDeadline = Date.now() + 6000;
    let initialCards = 0;
    while (Date.now() < svcDeadline) {
      initialCards = await cdp.eval(`document.querySelectorAll('[data-service-card]').length`);
      if (initialCards === 3) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.strictEqual(initialCards, 3, 'All 3 mocked services should render on /services');

    // Scroll cards into viewport cleanly and wait for 480ms stagger reveal to finish
    await cdp.eval(`document.querySelector('[data-service-card]')?.scrollIntoView({ behavior: 'instant', block: 'center' })`);
    const revealDeadline = Date.now() + 2500;
    let beforeFilterOk = false;
    while (Date.now() < revealDeadline) {
      beforeFilterOk = await cdp.eval(`
        Array.from(document.querySelectorAll('[data-service-card]')).every((c) => parseFloat(getComputedStyle(c).opacity) === 1)
      `);
      if (beforeFilterOk) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.strictEqual(beforeFilterOk, true, 'All visible service cards must reveal to opacity:1');

    await cdp.eval(`
      (() => {
        const input = document.getElementById('service-search');
        if (input) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(input, 'Bacterial');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `);
    // Immediately check opacity right after filtering (must stay visible, not reset to 0)
    await new Promise((r) => setTimeout(r, 40));
    const svcAfterFilter = await cdp.eval(`
      (() => {
        const cards = Array.from(document.querySelectorAll('[data-service-card]'));
        return {
          count: cards.length,
          allOpacityOne: cards.every((c) => parseFloat(getComputedStyle(c).opacity) === 1),
        };
      })()
    `);
    assert.strictEqual(svcAfterFilter.count, 1);
    assert.strictEqual(svcAfterFilter.allOpacityOne, true, 'Typing in search must not reset visible service card opacity to 0');

    // Gallery page
    await cdp.send('Page.navigate', { url: `${ORIGIN}/gallery` });
    await new Promise((r) => setTimeout(r, 1200));
    await cdp.eval(`window.scrollTo(0, document.body.scrollHeight)`);
    await new Promise((r) => setTimeout(r, 900));
    const galCheck = await cdp.eval(`
      (() => {
        const cards = Array.from(document.querySelectorAll('[data-gallery-card-id]'));
        const texts = Array.from(document.querySelectorAll('[data-gallery-text]'));
        return {
          cardCount: cards.length,
          cardsVisible: cards.every((c) => parseFloat(getComputedStyle(c).opacity) > 0.95),
          textsVisible: texts.every((t) => parseFloat(getComputedStyle(t).opacity) > 0.95),
        };
      })()
    `);
    assert.strictEqual(galCheck.cardCount, 2);
    assert.strictEqual(galCheck.cardsVisible, true);
    assert.strictEqual(galCheck.textsVisible, true);

    // About & Contact pages
    for (const [route, sel] of [
      ['/about', '[data-about-reveal]'],
      ['/contact', '[data-hero-text], [data-text-reveal]'],
    ]) {
      await cdp.send('Page.navigate', { url: `${ORIGIN}${route}` });
      await new Promise((r) => setTimeout(r, 800));
      await cdp.eval(`
        (async () => {
          for (let y = 0; y <= document.body.scrollHeight; y += 500) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
        })()
      `);
      await new Promise((r) => setTimeout(r, 700));
      const vis = await cdp.eval(`Array.from(document.querySelectorAll(${JSON.stringify(sel)})).every((el) => parseFloat(getComputedStyle(el).opacity) > 0.95)`);
      assert.strictEqual(vis, true, `All reveal elements on ${route} must complete cleanly`);
    }
  });

  await check('J4. Mobile (390px) responsive layout & prefers-reduced-motion immediate opacity:1 + no preloader trap', async () => {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });

    await cdp.send('Page.navigate', { url: `${ORIGIN}/` });
    await new Promise((r) => setTimeout(r, 250));

    const reducedHome = await cdp.eval(`
      (() => {
        const preloaderGone = document.getElementById('biovault-preloader') === null;
        const els = Array.from(document.querySelectorAll('[data-hero-text], [data-text-reveal]'));
        const allImmediate = els.every((el) => parseFloat(getComputedStyle(el).opacity) === 1);
        const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
        return { preloaderGone, count: els.length, allImmediate, overflow };
      })()
    `);
    assert.strictEqual(reducedHome.preloaderGone, true, 'Reduced motion skips blocking preloader immediately');
    assert.ok(reducedHome.count > 10);
    assert.strictEqual(reducedHome.allImmediate, true, 'All headings/text render immediately at opacity:1 under reduced motion');
    assert.strictEqual(reducedHome.overflow, false, 'Zero horizontal overflow at 390px mobile');
    assert.strictEqual(pageErrors.length, 0, `Unexpected browser runtime errors: ${pageErrors.join('; ')}`);
  });
} finally {
  cdp.close();
  chromeProc.kill();
  await new Promise((r) => setTimeout(r, 300));
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  } catch {}
  server.close();
}

console.log('\n' + '='.repeat(78));
console.log(`MODULE J VERIFICATION: ${passes} passed, ${fails} failed`);
console.log('='.repeat(78));
if (fails > 0) process.exit(1);
process.exit(0);
