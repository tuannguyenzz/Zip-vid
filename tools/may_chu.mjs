// Máy chủ file tĩnh trong repo + mở Chrome headless có GPU. Dùng chung cho mọi công cụ chụp.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import puppeteer from 'puppeteer-core';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOAI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
export async function may_chu() {
  const sv = http.createServer((q, r) => { const p = path.normalize(path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(p.endsWith('favicon.ico') ? 204 : 404); return r.end(); } r.writeHead(200, { 'content-type': LOAI[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(p).pipe(r); });
  await new Promise((r) => sv.listen(0, '127.0.0.1', r)); return { url: `http://127.0.0.1:${sv.address().port}/`, dong: () => sv.close() };
}
export function chrome_o_dau() { const d = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f)); if (!d) throw new Error('Không thấy Chrome hoặc Edge. Đặt biến CHROME trỏ tới file chạy.'); return d; }
// CHROME_ANGLE=swiftshader: vẽ bằng CPU (server không có card đồ hoạ). CHROME_NO_SANDBOX=1: chỉ khi buộc phải chạy bằng root, trong container.
const ANGLE = process.env.CHROME_ANGLE || (process.platform === 'win32' ? 'd3d11' : 'default');
export const mo = () => puppeteer.launch({ executablePath: chrome_o_dau(), headless: true, protocolTimeout: 600000, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=' + ANGLE, ...(ANGLE === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), ...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), '--disable-frame-rate-limit', '--disable-gpu-vsync', '--hide-scrollbars', '--mute-audio', '--no-first-run'] });
// mở một trang theo giao ước READY/render(t); lỗi trang thì ném ra
export async function trang(b, url, vp = { width: 1920, height: 1080 }) {
  const p = await b.newPage(); await p.setViewport(vp); p.loi = []; p.on('pageerror', (e) => p.loi.push(e.message)); p.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/favicon|GPU stall|Automatic fallback/.test(m.text())) p.loi.push(m.text().slice(0, 600)); });
  await p.goto(url, { waitUntil: 'load' }); await p.waitForFunction('window.READY===true||window.LOI', { timeout: 180000 }); const l = await p.evaluate('window.LOI'); if (l) throw new Error('LỖI TRANG: ' + l + '\n' + p.loi.join('\n')); return p;
}
