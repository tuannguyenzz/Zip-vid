// Bảng duyệt nhân vật: node tools/bang_nv.mjs <mota.json> <thư mục mô hình> <thư mục ra> [--pc toon,scifi] [--loai xoay,bieu_cam,dang,di] [--toc-do]
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, may_chu, mo, trang } from './may_chu.mjs';
const [mota, nv, ra, ...o] = process.argv.slice(2), lay = (k, d) => (o.includes(k) ? o[o.indexOf(k) + 1] : d).split(','), rel = (p) => path.relative(ROOT, path.resolve(p)).split(path.sep).join('/');
const ten = JSON.parse(fs.readFileSync(mota)).ten, s = await may_chu(), b = await mo(); fs.mkdirSync(ra, { recursive: true });
try { for (const pc of lay('--pc', 'toon,scifi')) for (const l of lay('--loai', 'xoay,bieu_cam,dang,di')) {
  const p = await trang(b, `${s.url}engine/bang.html?mota=/${rel(mota)}&nv=/${rel(nv)}/${pc}/${ten}&pc=${pc}&loai=${l}`), f = path.join(ra, `${ten}-${pc}-${l}.png`);
  fs.writeFileSync(f, Buffer.from((await p.evaluate(() => document.getElementById('c').toDataURL('image/png'))).slice(22), 'base64')); const lun = (await p.evaluate('LUN')).filter((x) => x[1] > 0.5);
  console.log('ghi', rel(f), lun.length ? '· lún (mm): ' + lun.map((x) => x.join(' ')).join(', ') : '· không lún', p.loi.length ? '\nCẢNH BÁO ' + [...new Set(p.loi)].slice(0, 4).join('\n') : '');
  if (o.includes('--toc-do')) console.log('GPU:', await p.evaluate('GPU'), '| 1080p ms/khung:', JSON.stringify(await p.evaluate(() => toc_do(12)))); await p.close(); } } finally { await b.close(); s.dong(); }
