// Tải phần cần dùng của moodreel ở đúng một commit, đối chiếu mã băm git từng file. Chạy lại được: file đúng thì bỏ qua.
//   node tools/lay_vendor.mjs
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SHA = 'b76990331edf805b7038fa02c09c2de5c1d1158c', REPO = 'gnipbao/moodreel', OUT = path.join(ROOT, 'vendor/moodreel');
const can = (p) => /^(LICENSE|NOTICE|README\.md|pyproject\.toml)$/.test(p) || (p.startsWith('kit/') && !p.startsWith('kit/3dcv/')) || p.startsWith('render/') || /^moodreel\/(__init__\.py|model3d\/)/.test(p) || /^skills\/moodreel\/(SKILL\.md|references\/(produce\/(drawing|delivery|brief-and-treatment)|primitives)\.md)/.test(p) || p.startsWith('styles/scifi-toon/');
const lay = async (u, n = 5) => { for (let i = 1; ; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (i >= n) throw new Error(u + ': ' + e.message); await new Promise((r) => setTimeout(r, 800 * i)); } } };
const bam = (b) => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const cay = JSON.parse(await lay(`https://api.github.com/repos/${REPO}/git/trees/${SHA}?recursive=1`)); if (cay.truncated) throw new Error('danh sách file bị cắt');
const ds = cay.tree.filter((x) => x.type === 'blob' && can(x.path)); let moi = 0, i = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (i < ds.length) { const x = ds[i++], f = path.join(OUT, x.path); if (fs.existsSync(f) && bam(fs.readFileSync(f)) === x.sha) continue; const b = await lay(`https://raw.githubusercontent.com/${REPO}/${SHA}/${x.path}`); if (bam(b) !== x.sha) throw new Error('sai mã băm: ' + x.path); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); moi++; } }));
fs.writeFileSync(path.join(OUT, 'NGUON.txt'), `https://github.com/${REPO}\ncommit ${SHA}\nChỉ lấy phần cần dùng (tools/lay_vendor.mjs). Không sửa file trong thư mục này.\n`);
// three.js mà kit/three.js nạp, chép từ node_modules
const T = path.join(ROOT, 'node_modules/three/build'), D = path.join(OUT, 'kit/vendor/three'); if (fs.existsSync(T)) { fs.mkdirSync(D, { recursive: true }); for (const f of ['three.module.js', 'three.core.js']) fs.copyFileSync(path.join(T, f), path.join(D, f)); console.log('three.js: đã chép'); } else console.log('CHƯA có node_modules/three: chạy npm install rồi chạy lại');
console.log(`moodreel: ${ds.length} file, tải mới ${moi}`);
