// Quét mọi cử chỉ của một hay nhiều nhân vật, báo chỗ tay lún vào thân hoặc đầu quá 3 mm.
//   node tools/kiem_dang.mjs <thư mục mô hình> <mota.json...> [--pc toon,scifi]
import fs from 'node:fs'; import path from 'node:path'; import { ROOT, may_chu, mo, trang } from './may_chu.mjs';
const a = process.argv.slice(2), i = a.indexOf('--pc'), pcs = i < 0 ? ['toon', 'scifi'] : a.splice(i, 2)[1].split(','), [mh, ...ds] = a, rel = (p) => path.relative(ROOT, path.resolve(p)).split(path.sep).join('/'), s = await may_chu(), b = await mo(); let loi = 0;
try { for (const f of ds) for (const pc of pcs) { const ten = JSON.parse(fs.readFileSync(f)).ten, p = await trang(b, `${s.url}engine/bang.html?mota=/${rel(f)}&nv=/${rel(mh)}/${pc}/${ten}&pc=${pc}&loai=bieu_cam&it=1`), o = await p.evaluate(() => quet()), xau = o.filter((x) => x[1] > 3); loi += xau.length; console.log(ten, pc, xau.length ? 'LỖI ' + xau.map((x) => `${x[0]} ${x[1]}mm lúc ${x[2]}s`).join(', ') : 'đạt', o.length - xau.length ? `(dưới 3 mm: ${o.filter((x) => x[1] <= 3).map((x) => x[0] + ' ' + x[1]).join(', ')})` : ''); await p.close(); } } finally { await b.close(); s.dong(); }
process.exit(loi ? 1 : 0);
