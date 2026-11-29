import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import AdminUser from '../src/models/AdminUser.js';

dotenv.config({ path: 'd:/biovault/server/.env' });

const ARTIFACT_DIR = 'C:\\Users\\yunus\\.gemini\\antigravity\\brain\\c5fc13f6-3c1a-42bf-917a-f0705af74a10';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_screenshot_profile_dash');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9226',
    `--user-data-dir=${USER_DATA_DIR}`,
    '--window-size=1440,940',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
  ]);
  await sleep(1500);

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 30000 });
  const tempUser = `dash_ui_${Date.now()}`;
  const tempPass = 'DashUiPass123!@#';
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
      headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
      body: JSON.stringify({ username: tempUser, password: tempPass }),
    });
    const setCookie = loginRes.headers.get('set-cookie') || '';
    const cookieValue = setCookie.match(/biovault\.sid=([^;]+)/)[1];

    const versionData = await (await fetch('http://127.0.0.1:9226/json/version')).json();
    const ws = new WebSocket(versionData.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));

    let msgId = 1;
    const callbacks = new Map();
    ws.onmessage = (e) => {
      const d = JSON.parse(e.data);
      if (d.id && callbacks.has(d.id)) {
        callbacks.get(d.id)(d.result);
        callbacks.delete(d.id);
      }
    };
    const send = (method, params = {}) =>
      new Promise((res) => {
        const id = msgId++;
        callbacks.set(id, res);
        ws.send(JSON.stringify({ id, method, params }));
      });

    const newPage = await send('Target.createTarget', { url: 'about:blank' });
    const pageWs = new WebSocket(`ws://127.0.0.1:9226/devtools/page/${newPage.targetId}`);
    await new Promise((r) => (pageWs.onopen = r));

    let pId = 1;
    const pCb = new Map();
    pageWs.onmessage = (e) => {
      const d = JSON.parse(e.data);
      if (d.id && pCb.has(d.id)) {
        pCb.get(d.id)(d.result);
        pCb.delete(d.id);
      }
    };
    const sendPage = (method, params = {}) =>
      new Promise((res) => {
        const id = pId++;
        pCb.set(id, res);
        pageWs.send(JSON.stringify({ id, method, params }));
      });

    await sendPage('Page.enable');
    await sendPage('Network.enable');
    await sendPage('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 940,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sendPage('Network.setCookie', {
      name: 'biovault.sid',
      value: decodeURIComponent(cookieValue),
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    });

    // Desktop screenshot (All Time so charts show full data)
    await sendPage('Page.navigate', { url: 'http://localhost:5173/admin/dashboard' });
    await sleep(3000);
    const desktopShot = await sendPage('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'business-dashboard-desktop.png'),
      Buffer.from(desktopShot.data, 'base64'),
    );

    // Mobile screenshot (390x844)
    await sendPage('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(1000);
    const mobileShot = await sendPage('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'business-dashboard-mobile.png'),
      Buffer.from(mobileShot.data, 'base64'),
    );

    pageWs.close();
    ws.close();
  } finally {
    await AdminUser.deleteOne({ _id: createdAdmin._id });
    await mongoose.disconnect();
    chromeProc.kill();
  }
}

run().catch((err) => {
  console.error('Dashboard screenshot capture failed:', err);
  process.exit(1);
});
