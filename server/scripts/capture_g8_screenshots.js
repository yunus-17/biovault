import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';

dotenv.config({ path: 'd:/biovault/server/.env' });

const ARTIFACT_DIR = 'C:\\Users\\yunus\\.gemini\\antigravity\\brain\\c5fc13f6-3c1a-42bf-917a-f0705af74a10';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_screenshot_profile_g8');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log('1. Starting headless Chrome with remote debugging on port 9225...');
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

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 30000 });

  const tempUser = `g8_ui_${Date.now()}`;
  const tempPass = 'G8UiPass123!@#';
  const hash = await AdminUser.hashPassword(tempPass);
  const createdAdmin = await AdminUser.create({
    username: tempUser,
    passwordHash: hash,
    role: 'superadmin',
    isActive: true,
  });

  try {
    const loginRes = await fetch('http://127.0.0.1:5000/api/admin/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:5173',
      },
      body: JSON.stringify({ username: tempUser, password: tempPass }),
    });

    const setCookie = loginRes.headers.get('set-cookie');
    if (!setCookie) throw new Error('No set-cookie returned from login');
    const cookieMatch = setCookie.match(/biovault\.sid=([^;]+)/);
    if (!cookieMatch) throw new Error('No biovault.sid cookie found');
    const cookieValue = cookieMatch[1];

    const versionRes = await fetch('http://127.0.0.1:9225/json/version');
    const versionData = await versionRes.json();
    const ws = new WebSocket(versionData.webSocketDebuggerUrl);
    await new Promise((resolve) => (ws.onopen = resolve));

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

    await sendPageCommand('Page.enable');
    await sendPageCommand('Network.enable');

    await sendPageCommand('Network.setCookie', {
      name: 'biovault.sid',
      value: decodeURIComponent(cookieValue),
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    });

    // 1. Settings Screenshot
    console.log('2. Navigating to http://localhost:5173/admin/settings...');
    await sendPageCommand('Page.navigate', { url: 'http://localhost:5173/admin/settings' });
    await sleep(2500);
    const settingsShot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    const settingsPath = path.join(ARTIFACT_DIR, 'g8-settings-screenshot.png');
    fs.writeFileSync(settingsPath, Buffer.from(settingsShot.data, 'base64'));
    console.log('   ✓ Saved', settingsPath);

    // 2. Audit Logs Screenshot
    console.log('3. Navigating to http://localhost:5173/admin/audit-logs...');
    await sendPageCommand('Page.navigate', { url: 'http://localhost:5173/admin/audit-logs' });
    await sleep(2500);
    const auditShot = await sendPageCommand('Page.captureScreenshot', { format: 'png' });
    const auditPath = path.join(ARTIFACT_DIR, 'g8-audit-logs-screenshot.png');
    fs.writeFileSync(auditPath, Buffer.from(auditShot.data, 'base64'));
    console.log('   ✓ Saved', auditPath);

    pageWs.close();
    ws.close();
  } finally {
    await AdminUser.deleteOne({ _id: createdAdmin._id });
    await mongoose.disconnect();
    chromeProc.kill();
  }
}

run().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
