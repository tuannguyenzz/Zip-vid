// In mốc thời gian của phim ra JSON (giây tính từ đầu phim) cho phần trộn âm và phụ đề: node tools/moc.mjs <phim/ten>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { tinh } from '../engine/thoi_gian.js';
export function moc(dir) {
  const phim = JSON.parse(fs.readFileSync(path.join(dir, 'phim.json'), 'utf8')), fk = path.join(dir, 'giong/khau_hinh.json'), dur = {};
  if (fs.existsSync(fk)) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(fk, 'utf8')))) dur[k] = v.dai;
  const T = tinh(phim, dur), o = { ten: phim.ten, tieu_de: phim.tieu_de, dai: T.dai, canh: [], thoai: [], am: [], nhac: [], thieu: [] };
  const canh = Object.fromEntries(T.canh.map((c) => [c.id, c]));
  for (const c of T.canh) {
    o.canh.push({ id: c.id, tu: c.tu, dai: c.dai });
    for (const x of c.canh.thoai || []) if (x.loi) { const m = c.M[x.id]; if (m.uoc) o.thieu.push(x.id); o.thoai.push({ id: x.id, nv: x.nv, loi: x.loi, tu: c.tu + m.tu, den: c.tu + m.den, to: x.to ?? 1 }); }
    for (const x of c.canh.am || []) o.am.push({ ten: x.ten, tu: c.tu + c.moc(x.luc), to: x.to ?? 0.5 });
  }
  // nhạc: "tu" là "<cảnh>" hoặc "<cảnh>:<mốc>"; chạy tới bài sau, hoặc tới "den", hoặc hết phim. ten = null là im lặng
  const luc = (v) => { if (typeof v === 'number') return v; const [a, b] = String(v).split(':'); if (!canh[a]) throw new Error('nhạc: không có cảnh ' + a); return canh[a].tu + (b ? canh[a].moc(b) : 0); };
  const ds = (phim.nhac || []).map((n) => ({ ...n, tu: luc(n.tu), den: n.den != null ? luc(n.den) : null })).sort((a, b) => a.tu - b.tu);
  ds.forEach((n, i) => { const den = Math.min(n.den ?? T.dai, ds[i + 1]?.tu ?? T.dai); if (n.ten) o.nhac.push({ ten: n.ten, tu: n.tu, den, to: n.to ?? 0.18, bat_dau: n.bat_dau ?? 0 }); });
  return o;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(moc(process.argv[2])));
