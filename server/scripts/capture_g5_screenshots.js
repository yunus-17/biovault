import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';

dotenv.config({ path: 'd:/biovault/server/.env' });

const ARTIFACT_DIR = 'C:\\Users\\yunus\\.gemini\\antigravity\\brain\\c5fc13f6-3c1a-42bf-917a-f0705af74a10';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_screenshot_profile_g5_audited');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log('1. Starting headless Chrome with remote debugging on port 9222...');
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${USER_DATA_DIR}`,
    '--window-size=1440,940',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
  ]);

  chromeProc.on('error', (err) => console.error('Chrome spawn error:', err));
  await sleep(1500);

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 30000 });
  console.log('   ✓ Database connection established');

  const tempUser = 'screenshot_admin_' + Date.now();
  const tempPass = 'CapturePass123!@#';
  const hash = await AdminUser.hashPassword(tempPass);
  await new AdminUser({ username: tempUser, passwordHash: hash, role: 'superadmin', isActive: true }).save();
  console.log('2. Created temporary screenshot admin account.');

  try {
    console.log('3. Logging in via API to obtain session cookie...');
    const loginRes = await fetch('http://127.0.0.1:5000/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ username: tempUser, password: tempPass }),
    });

    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [loginRes.headers.get('set-cookie')];
    const sidCookie = setCookies.find((c) => c && c.startsWith('biovault.sid='));
    const cookieValue = sidCookie ? sidCookie.split(';')[0].split('=')[1] : null;
    console.log('   Cookie obtained:', Boolean(cookieValue));

    console.log('4. Connecting to Chrome via CDP...');
    const versionRes = await fetch('http://127.0.0.1:9222/json/version');
    const versionData = await versionRes.json();
    const wsUrl = versionData.webSocketDebuggerUrl;

    const ws = new WebSocket(wsUrl);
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
    const targetWsUrl = `ws://127.0.0.1:9222/devtools/page/${newPage.targetId}`;

    const pageWs = new WebSocket(targetWsUrl);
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

    await sendPageCommand('Page.enable');
    await sendPageCommand('Network.enable');

    console.log('5. Injecting session cookie into browser context...');
    await sendPageCommand('Network.setCookie', {
      name: 'biovault.sid',
      value: decodeURIComponent(cookieValue),
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    });

    console.log('6. Navigating to http://localhost:5173/admin/services...');
    await sendPageCommand('Page.navigate', { url: 'http://localhost:5173/admin/services' });
    await sleep(3000);

    // 1. Capture Service List Screenshot
    console.log('7. Capturing Service List screenshot...');
    const listScreenshot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    const listPath = path.join(ARTIFACT_DIR, 'service-list-screenshot.png');
    fs.writeFileSync(listPath, Buffer.from(listScreenshot.data, 'base64'));
    console.log('   Saved service list screenshot to:', listPath);

    // 2. Open Create Service Modal
    console.log('8. Opening Create Service modal...');
    await sendPageCommand('Runtime.evaluate', {
      expression: `
        const addBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Add Service'));
        if (addBtn) addBtn.click();
      `,
    });
    await sleep(2000);

    console.log('9. Capturing Create Service modal screenshot...');
    const createScreenshot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    const createPath = path.join(ARTIFACT_DIR, 'service-create-modal-screenshot.png');
    fs.writeFileSync(createPath, Buffer.from(createScreenshot.data, 'base64'));
    console.log('   Saved create service modal screenshot to:', createPath);

    // Switch to Imagery Tab (Tab 4) in the modal to showcase enhanced device upload
    console.log('10. Switching to Imagery Tab in modal...');
    await sendPageCommand('Runtime.evaluate', {
      expression: `
        const mediaTabBtn = Array.from(document.querySelectorAll('form button, div button')).find(b => b.textContent.includes('Imagery'));
        if (mediaTabBtn) mediaTabBtn.click();
      `,
    });
    await sleep(1500);

    console.log('11. Capturing Service Imagery Step screenshot...');
    const imageryScreenshot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    const imageryPath = path.join(ARTIFACT_DIR, 'service-imagery-step-screenshot.png');
    fs.writeFileSync(imageryPath, Buffer.from(imageryScreenshot.data, 'base64'));
    console.log('   Saved service imagery step screenshot to:', imageryPath);

    // Close create modal
    console.log('12. Closing create modal...');
    await sendPageCommand('Runtime.evaluate', {
      expression: `
        const closeBtn = document.querySelector('button[aria-label="Close dialog"]');
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(1500);

    // 3. Open Edit Service Modal (on Bacterial species Identification service, row 3)
    console.log('13. Opening Edit Service modal on row 3...');
    await sendPageCommand('Runtime.evaluate', {
      expression: `
        const editButtons = Array.from(document.querySelectorAll('tbody tr button')).filter(b => b.textContent.trim() === 'Edit');
        if (editButtons.length > 2) {
          editButtons[2].click();
        } else if (editButtons.length > 0) {
          editButtons[0].click();
        }
      `,
    });
    await sleep(2000);

    console.log('14. Capturing Edit Service modal screenshot...');
    const editScreenshot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    const editPath = path.join(ARTIFACT_DIR, 'service-edit-modal-screenshot.png');
    fs.writeFileSync(editPath, Buffer.from(editScreenshot.data, 'base64'));
    console.log('   Saved edit service modal screenshot to:', editPath);

    pageWs.close();
    ws.close();
  } finally {
    await AdminUser.deleteOne({ username: tempUser });
    console.log('15. Cleaned up temporary screenshot admin account.');
    await mongoose.disconnect();
    chromeProc.kill();
    console.log('16. Closed Chrome process.');
  }
}

run().catch((err) => console.error('Capture failed:', err));
