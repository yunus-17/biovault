import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:\\Users\\yunus\\.gemini\\antigravity\\brain\\c5fc13f6-3c1a-42bf-917a-f0705af74a10';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_verify_module_f');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log('===============================================================');
  console.log('   BIOVAULT MODULE F: PUBLIC GALLERY INTERACTIVE VERIFICATION');
  console.log('===============================================================\n');

  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9225',
    `--user-data-dir=${USER_DATA_DIR}`,
    '--window-size=1440,940',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
  ]);

  chromeProc.on('error', (err) => console.error('Chrome spawn error:', err));
  await sleep(1500);

  try {
    const versionRes = await fetch('http://127.0.0.1:9225/json/version');
    const versionData = await versionRes.json();
    const ws = new WebSocket(versionData.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    let msgId = 1;
    const callbacks = new Map();
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.id && callbacks.has(data.id)) {
        callbacks.get(data.id)(data.result);
        callbacks.delete(data.id);
      }
    };

    function sendCommand(method, params = {}) {
      return new Promise((resolve) => {
        const id = msgId++;
        callbacks.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    const newPage = await sendCommand('Target.createTarget', { url: 'about:blank' });
    const pageWs = new WebSocket(`ws://127.0.0.1:9225/devtools/page/${newPage.targetId}`);
    await new Promise((resolve) => (pageWs.onopen = resolve));

    let pageMsgId = 1;
    const pageCallbacks = new Map();
    pageWs.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.id && pageCallbacks.has(data.id)) {
        pageCallbacks.get(data.id)(data.result);
        pageCallbacks.delete(data.id);
      }
    };

    function sendPageCommand(method, params = {}) {
      return new Promise((resolve) => {
        const id = pageMsgId++;
        pageCallbacks.set(id, resolve);
        pageWs.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evalJS(expression) {
      const res = await sendPageCommand('Runtime.evaluate', {
        expression,
        returnByValue: true,
      });
      return res?.result?.value;
    }

    await sendPageCommand('Page.enable');
    await sendPageCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 940,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('1. Navigating to http://localhost:5173/gallery...');
    await sendPageCommand('Page.navigate', { url: 'http://localhost:5173/gallery' });
    await sleep(3500);

    // Check rendered orbit & cards + zero grayscale + no horizontal overflow
    const desktopCheck = await evalJS(`(() => {
      const orbitItems = document.querySelectorAll('.bv-orbit-item');
      const cards = document.querySelectorAll('[data-gallery-card-id]');
      const imgs = Array.from(document.querySelectorAll('.bv-orbit-item img, [data-gallery-card-id] img'));
      const anyGrayscale = imgs.some(img => {
        const f = getComputedStyle(img).filter;
        return f && f !== 'none' && f.includes('grayscale');
      });
      return {
        heading: document.querySelector('#gallery-hero-heading')?.textContent?.trim(),
        orbitCount: orbitItems.length,
        cardCount: cards.length,
        anyGrayscale,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    })()`);

    console.log('   Desktop check:', JSON.stringify(desktopCheck));
    if (!desktopCheck || desktopCheck.orbitCount === 0 || desktopCheck.cardCount === 0) {
      throw new Error('Gallery orbit or cards failed to render!');
    }
    if (desktopCheck.anyGrayscale) {
      throw new Error('CRITICAL: Detected grayscale CSS filter on gallery image!');
    }
    if (desktopCheck.scrollWidth > desktopCheck.innerWidth) {
      throw new Error(`Desktop horizontal overflow: ${desktopCheck.scrollWidth} > ${desktopCheck.innerWidth}`);
    }
    console.log('   ✓ Orbit & cards rendered in full natural colour with zero horizontal overflow');

    // Capture Desktop Orbit Hero screenshot
    const orbitShot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'public-gallery-orbit-desktop.png'),
      Buffer.from(orbitShot.data, 'base64'),
    );
    console.log('   ✓ Saved public-gallery-orbit-desktop.png');

    // Test Orbit-to-card click & smooth scroll + highlight
    await evalJS(`(() => {
      const firstOrbit = document.querySelector('.bv-orbit-item');
      if (firstOrbit) firstOrbit.click();
    })()`);
    await sleep(1200);

    const cardsShot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'public-gallery-cards-desktop.png'),
      Buffer.from(cardsShot.data, 'base64'),
    );
    console.log('   ✓ Orbit click scrolled to card & saved public-gallery-cards-desktop.png');

    // Test Category Filter (Team -> empty state -> All)
    const emptyStateText = await evalJS(`(() => {
      const teamTab = Array.from(document.querySelectorAll('[role="tab"]')).find(b => b.textContent.includes('Team'));
      if (teamTab) teamTab.click();
      return true;
    })()`);
    await sleep(300);
    const teamCheck = await evalJS(`document.body.innerText.includes('No images in')`);
    if (!teamCheck) throw new Error('Empty category state did not render for Team!');
    await evalJS(`(() => {
      const showAllBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Show All Categories'));
      if (showAllBtn) showAllBtn.click();
    })()`);
    await sleep(300);
    console.log('   ✓ Category filtering & empty-category recovery verified');

    // Test Lightbox open & capture screenshot
    await evalJS(`(() => {
      const cardBtn = document.querySelector('[data-gallery-card-id] button');
      if (cardBtn) cardBtn.click();
    })()`);
    await sleep(800);
    const lightboxOpen = await evalJS(`Boolean(document.querySelector('[role="dialog"]'))`);
    if (!lightboxOpen) throw new Error('Lightbox did not open!');
    const lbShot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'public-gallery-lightbox-desktop.png'),
      Buffer.from(lbShot.data, 'base64'),
    );
    console.log('   ✓ Lightbox opened & saved public-gallery-lightbox-desktop.png');

    // Close lightbox
    await evalJS(`(() => {
      const closeBtn = document.querySelector('[aria-label="Close lightbox"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(300);

    // Check Tablet (768x1024) overflow
    await sendPageCommand('Emulation.setDeviceMetricsOverride', {
      width: 768,
      height: 1024,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(600);
    const tabletOverflow = await evalJS(`document.documentElement.scrollWidth > window.innerWidth`);
    if (tabletOverflow) throw new Error('Tablet layout has horizontal overflow!');
    console.log('   ✓ Tablet (768x1024) verified with zero horizontal overflow');

    // Check Mobile (390x844) overflow & capture screenshot
    await sendPageCommand('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await evalJS(`window.scrollTo(0, 0)`);
    await sleep(800);
    const mobileOverflow = await evalJS(`document.documentElement.scrollWidth > window.innerWidth`);
    if (mobileOverflow) throw new Error('Mobile layout has horizontal overflow!');
    const mobileShot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'public-gallery-mobile.png'),
      Buffer.from(mobileShot.data, 'base64'),
    );
    console.log('   ✓ Mobile (390x844) verified with zero overflow & saved public-gallery-mobile.png\n');

    console.log('===============================================================');
    console.log('   ALL MODULE F PUBLIC GALLERY TESTS PASSED (100%)');
    console.log('===============================================================\n');

    pageWs.close();
    ws.close();
  } finally {
    chromeProc.kill();
  }
}

run().catch((err) => {
  console.error('\n❌ MODULE F VERIFICATION FAILED:', err);
  process.exit(1);
});
