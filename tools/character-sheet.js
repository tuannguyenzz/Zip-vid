// Bảng duyệt tạo hình của mọi nhân vật trong một phim, ghi vào output/<film>/previews/:
//   characters/<id>-<style>-<view>.png   xoay, biểu cảm, động tác, đi
//   characters.jpg                       tấm ghép: mỗi nhân vật một hàng, mỗi phong cách một cột
//   node tools/character-sheet.js <film> [--style toon,scifi] [--only id1,id2] [--benchmark]
import fs from 'node:fs';
import path from 'node:path';
import { openPage, sheetUrl, withBrowser } from './browser.js';
import { buildCharacters } from './build-characters.js';
import { STYLES, filmPaths, option, parseStyles, readFilm, relative } from './paths.js';

const VIEWS = ['turnaround', 'expressions', 'poses', 'walk'], STYLE_NAMES = { toon: '2.5D nâng cấp', scifi: 'Sci-Fi Sitcom' };
const [film, ...args] = process.argv.slice(2), styles = parseStyles(option(args, '--style', STYLES.join(','))), only = option(args, '--only')?.split(','), dir = path.join(filmPaths(film).previews, 'characters');
const ids = [...new Set(Object.values(readFilm(film).characters).filter((c) => !c.voiceOnly).map((c) => c.character))].filter((id) => !only || only.includes(id)); fs.mkdirSync(dir, { recursive: true });
buildCharacters(film, styles);
await withBrowser(async (browser, url) => {
  const images = {};
  for (const id of ids) for (const style of styles) for (const view of VIEWS) {
    const page = await openPage(browser, sheetUrl(url, film, id, style, 'view=' + view)), file = path.join(dir, `${id}-${style}-${view}.png`), png = await page.evaluate(() => document.getElementById('c').toDataURL('image/png')), deep = (await page.evaluate('PENETRATION')).filter((x) => x[1] > 0.5);
    images[[id, style, view]] = png; fs.writeFileSync(file, Buffer.from(png.slice(22), 'base64')); console.log('ghi', relative(file), deep.length ? '· lún (mm): ' + deep.map((x) => x.join(' ')).join(', ') : '· không lún', page.warnings.length ? '\nCẢNH BÁO ' + [...new Set(page.warnings)].slice(0, 4).join('\n') : '');
    if (args.includes('--benchmark') && view === VIEWS[0]) console.log('GPU:', await page.evaluate('GPU'), '| 1080p ms/khung:', JSON.stringify(await page.evaluate(() => benchmark(12)))); await page.close();
  }
  const sheet = await browser.newPage(); await sheet.setViewport({ width: 960 * styles.length, height: ids.length * 745 });
  const strip = (key, height) => `<div style="height:${height}px;overflow:hidden"><img src="${images[key]}" style="width:957px"></div>`;
  await sheet.setContent(`<body style="margin:0;background:#fff;font:700 20px sans-serif">${ids.map((id) => `<div style="height:745px;display:grid;grid-template-columns:repeat(${styles.length},1fr);gap:6px">${styles.map((s) => `<div style="overflow:hidden;position:relative">${strip([id, s, 'turnaround'], 237)}${strip([id, s, 'poses'], 260)}${strip([id, s, 'expressions'], 240)}<b style="position:absolute;left:8px;top:6px;background:#fffc;padding:2px 8px">${id} · ${STYLE_NAMES[s]}</b></div>`).join('')}</div>`).join('')}`);
  await new Promise((r) => setTimeout(r, 400)); const file = path.join(dir, '..', 'characters.jpg'); fs.writeFileSync(file, await sheet.screenshot({ type: 'jpeg', quality: 90 })); console.log('ghi', relative(file));
});
