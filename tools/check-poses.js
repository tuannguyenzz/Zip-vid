// Quét mọi động tác của mọi nhân vật trong một phim, báo chỗ tay lún vào thân hoặc đầu quá 3 mm.
//   node tools/check-poses.js <film> [--style toon,scifi]
import { openPage, sheetUrl, withBrowser } from './browser.js';
import { buildCharacters } from './build-characters.js';
import { STYLES, option, parseStyles, readFilm } from './paths.js';

const LIMIT_MM = 3, [film, ...args] = process.argv.slice(2), styles = parseStyles(option(args, '--style', STYLES.join(','))), ids = [...new Set(Object.values(readFilm(film).characters).filter((c) => !c.voiceOnly).map((c) => c.character))]; let failed = 0;
buildCharacters(film, styles);
await withBrowser(async (browser, url) => {
  for (const id of ids) for (const style of styles) {
    const page = await openPage(browser, sheetUrl(url, film, id, style, 'view=expressions&brief=1')), found = await page.evaluate(() => sweepPoses()), bad = found.filter((x) => x[1] > LIMIT_MM), small = found.filter((x) => x[1] <= LIMIT_MM); failed += bad.length;
    console.log(id, style, bad.length ? 'LỖI ' + bad.map(([action, mm, t]) => `${action} ${mm}mm lúc ${t}s`).join(', ') : 'đạt', small.length ? `(dưới ${LIMIT_MM} mm: ${small.map((x) => x[0] + ' ' + x[1]).join(', ')})` : ''); await page.close();
  }
});
process.exitCode = failed ? 1 : 0;
