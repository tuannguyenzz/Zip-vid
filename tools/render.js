// Dựng hình của một phim (chưa có tiếng) hoặc chụp ảnh xem trước. Mô hình thiếu hay cũ thì tự dựng trước.
//   node tools/render.js <film> video  [--style toon] [--size 1920x1080] [--from s] [--to s] [--scene id] [--out file.mp4]
//   node tools/render.js <film> stills <t1,t2,... | even:N> [--style toon] [--columns 4] [--out file.jpg]
//   node tools/render.js <film> models [--style toon,scifi]
// File ra mặc định: output/<film>/previews/{picture,stills}-<style>.{mp4,jpg}
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { filmUrl, openPage, withBrowser } from './browser.js';
import { buildCharacters } from './build-characters.js';
import { ffmpeg } from './ffmpeg.js';
import { STYLES, filmPaths, option, parseStyles, readFilm, relative } from './paths.js';

const [film, job, ...args] = process.argv.slice(2);
if (!film || !['video', 'stills', 'models'].includes(job)) { console.error('cách dùng: xem đầu file tools/render.js'); process.exit(2); }
if (job === 'models') { buildCharacters(film, parseStyles(option(args, '--style', STYLES.join(',')))); process.exit(0); }

const FPS = readFilm(film).fps ?? 24, { previews } = filmPaths(film), [style] = parseStyles(option(args, '--style', readFilm(film).style || 'toon'));
const outFile = (name) => { const f = path.resolve(option(args, '--out', path.join(previews, name))); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
buildCharacters(film, [style]);

async function stills(browser, page, duration) {
  const list = args[0] || 'even:16', n = list.startsWith('even:') ? +list.slice(5) : 0, times = n ? Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * duration) : list.split(',').map(Number), columns = +option(args, '--columns', 4), images = [];
  if (!times.length || times.some(Number.isNaN)) throw new Error(`mốc ảnh "${list}": viết 1,8,17 hoặc even:16`);
  for (const t of times) images.push([t, await page.evaluate((t) => grab(t, 640, 360), t)]);
  const sheet = await browser.newPage(); await sheet.setViewport({ width: columns * 644, height: Math.ceil(images.length / columns) * 364 });
  await sheet.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${columns},640px);gap:4px;font:700 16px sans-serif;color:#fff">${images.map(([t, x]) => `<div style="position:relative;height:360px"><img src="data:image/jpeg;base64,${x}"><i style="position:absolute;right:6px;top:4px;background:#0009;padding:0 6px">${t.toFixed(1)}s</i></div>`).join('')}`);
  const file = outFile(`stills-${style}.jpg`); fs.writeFileSync(file, await sheet.screenshot({ type: 'jpeg', quality: 90 })); console.log('ghi', relative(file));
}

async function video(page, info) {
  const [w, h] = option(args, '--size', '1920x1080').split('x').map(Number), id = option(args, '--scene'), scene = info.scenes.find((s) => s.id === id); if (id && !scene) throw new Error(`không có cảnh "${id}"`);
  const first = Math.round((scene ? scene.start : +option(args, '--from', 0)) * FPS), last = Math.round((scene ? scene.start + scene.duration : +option(args, '--to', info.duration)) * FPS), file = outFile(`picture-${style}.mp4`);
  const encoder = spawn(ffmpeg(), ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', w >= 1900 ? '17' : '21', '-preset', 'veryfast', '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => { encoder.on('error', reject); encoder.stdin.on('error', reject); encoder.on('exit', (code) => (code ? reject(new Error('ffmpeg lỗi ' + code)) : resolve())); }); done.catch(() => {});
  const started = Date.now();
  for (let i = first; i < last; i++) {
    if (!encoder.stdin.write(Buffer.from(await page.evaluate((t, w, h) => grab(t, w, h), i / FPS, w, h), 'base64'))) await Promise.race([done, new Promise((r) => encoder.stdin.once('drain', r))]);
    if ((i - first) % 120 === 119) console.log(`${i - first + 1}/${last - first} khung · ${((Date.now() - started) / (i - first + 1)).toFixed(0)} ms/khung`);
  }
  encoder.stdin.end(); await done; console.log('ghi', relative(file), last - first, 'khung');
}

await withBrowser(async (browser, url) => {
  const page = await openPage(browser, filmUrl(url, film, style)), info = await page.evaluate('INFO');
  console.log('dài', info.duration.toFixed(2), 's ·', info.scenes.map((s) => `${s.id} ${s.start.toFixed(1)}+${s.duration.toFixed(1)}${s.estimated ? ' (chưa đủ giọng, ước lượng)' : ''}`).join(' · '));
  if (job === 'stills') await stills(browser, page, info.duration); else await video(page, info);
  if (page.warnings.length) { console.log('CẢNH BÁO TRANG:', [...new Set(page.warnings)].slice(0, 5).join('\n')); process.exitCode = 1; }
});
