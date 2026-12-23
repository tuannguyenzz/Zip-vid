// Máy chủ file tĩnh trong repo + mở Chrome headless có GPU. Dùng chung cho mọi công cụ chụp.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { ROOT } from './paths.js';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

async function startServer() {
  const server = http.createServer((req, res) => {
    let file; try { file = path.normalize(path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname))); } catch { res.writeHead(400); return res.end(); }
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(file.endsWith('favicon.ico') ? 204 : 404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

function findChrome() {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f));
  if (!exe) throw new Error('Không thấy Chrome hoặc Edge. Đặt biến CHROME trỏ tới file chạy.');
  return exe;
}

// CHROME_ANGLE=swiftshader: vẽ bằng CPU (server không có card đồ hoạ). CHROME_NO_SANDBOX=1: chỉ khi buộc phải chạy bằng root, trong container.
const ANGLE = process.env.CHROME_ANGLE || (process.platform === 'win32' ? 'd3d11' : 'default');
const launch = () => puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 600000, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=' + ANGLE, ...(ANGLE === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), ...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), '--disable-frame-rate-limit', '--disable-gpu-vsync', '--hide-scrollbars', '--mute-audio', '--no-first-run'] });

// Mở máy chủ và Chrome, chạy work(browser, url gốc), rồi luôn đóng cả hai.
export async function withBrowser(work) {
  const server = await startServer(); let browser;
  try { browser = await launch(); return await work(browser, `http://127.0.0.1:${server.address().port}/`); } finally { await browser?.close(); server.close(); }
}

// Mở một trang theo giao ước READY/render(t); trang báo lỗi thì ném ra. Cảnh báo gom ở page.warnings.
export async function openPage(browser, url) {
  const page = await browser.newPage(); await page.setViewport({ width: 1920, height: 1080 });
  page.warnings = [];
  page.on('pageerror', (e) => page.warnings.push(e.message));
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/favicon|GPU stall|Automatic fallback/.test(m.text()) && !/-(wind|near|front)\.svg$/.test(m.location()?.url || '')) page.warnings.push(m.text().slice(0, 600)); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction('window.READY===true||window.ERROR', { timeout: 180000 });
  const error = await page.evaluate('window.ERROR');
  if (error) throw new Error('LỖI TRANG: ' + error + '\n' + page.warnings.join('\n'));
  return page;
}

export const filmUrl = (base, film, style) => `${base}engine/film.html?film=${film}&style=${style}`;
export const sheetUrl = (base, film, id, style, query) => `${base}engine/sheet.html?model=/output/${film}/models/${style}/${id}&style=${style}&${query}`;
