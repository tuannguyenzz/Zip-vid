// Tải phần cần dùng của moodreel ở đúng một commit, đối chiếu mã băm git từng file. Chạy lại được: file đúng thì bỏ qua.
//   node tools/fetch-vendor.js
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.js';

const REPO = 'gnipbao/moodreel', COMMIT = 'b76990331edf805b7038fa02c09c2de5c1d1158c', OUT = path.join(ROOT, 'vendor/moodreel');
const wanted = (p) => /^(LICENSE|NOTICE|README\.md)$/.test(p) || (p.startsWith('kit/') && !p.startsWith('kit/3dcv/')) || p.startsWith('render/') || /^skills\/moodreel\/(SKILL\.md|references\/(produce\/(drawing|delivery|brief-and-treatment)|primitives)\.md)/.test(p) || p.startsWith('styles/scifi-toon/');
async function download(url) {
  for (let i = 1; ; i++) try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (i >= 5) throw new Error(url + ': ' + e.message); await new Promise((r) => setTimeout(r, 800 * i)); }
}
const gitHash = (b) => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');

const tree = JSON.parse(await download(`https://api.github.com/repos/${REPO}/git/trees/${COMMIT}?recursive=1`)); if (tree.truncated) throw new Error('danh sách file bị cắt');
const files = tree.tree.filter((x) => x.type === 'blob' && wanted(x.path)); let fresh = 0, next = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (next < files.length) {
    const x = files[next++], file = path.join(OUT, x.path); if (fs.existsSync(file) && gitHash(fs.readFileSync(file)) === x.sha) continue;
    const data = await download(`https://raw.githubusercontent.com/${REPO}/${COMMIT}/${x.path}`); if (gitHash(data) !== x.sha) throw new Error('sai mã băm: ' + x.path);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); fresh++;
  }
}));
fs.writeFileSync(path.join(OUT, 'SOURCE.txt'), `https://github.com/${REPO}\ncommit ${COMMIT}\nChỉ lấy phần cần dùng (tools/fetch-vendor.js). Không sửa file trong thư mục này.\n`);
// three.js mà kit/three.js nạp, chép từ node_modules
const from = path.join(ROOT, 'node_modules/three/build'), to = path.join(OUT, 'kit/vendor/three');
if (fs.existsSync(from)) { fs.mkdirSync(to, { recursive: true }); for (const f of ['three.module.js', 'three.core.js']) fs.copyFileSync(path.join(from, f), path.join(to, f)); console.log('three.js: đã chép'); } else console.log('CHƯA có node_modules/three: chạy npm install rồi chạy lại');
console.log(`moodreel: ${files.length} file, tải mới ${fresh}`);
