// Đổi kết quả của bộ skill kịch bản (script.json + staging.json + storyboard.json, shuohao-skills) thành khung phim.json.
//   node tools/chuyen.mjs <script.json> --ra phim/<ten>/phim.json [--staging f] [--storyboard f] [--tap 1] [--nen S01=lang,S02=hong]
// Thời lượng trong storyboard chỉ dùng cho nhịp không lời; nhịp có lời lấy theo giọng đọc thật. Việc còn phải làm tay được in ra cuối.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const HUONG = { south: 0, southeast: 45, east: 90, northeast: 135, north: 180, northwest: -135, west: -90, southwest: -45 };
const CO = { 'extreme-wide': 'rong', wide: 'rong', medium: 'trung', close: 'can', 'extreme-close': 'can' };
export const ma = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
export function chuyen(script, staging, board, o = {}) {
  const tap = o.tap ?? script.episodes[0].ep, ep = script.episodes.find((e) => e.ep === tap); if (!ep) throw new Error(`không có tập ${tap}`);
  const ten = {}; for (const s of staging?.scenes || []) for (const c of s.cast || []) ten[c.id] = c.name; const nv = (id) => ma(ten[id] || '') || ma(id), VIEC = [], P = { ten: ma(script.source) || 'phim', tieu_de: script.source, phong_cach: 'toon', nhan_vat: {}, canh: [], nhac: [] };
  const co_hinh = new Set((staging ? staging.scenes.flatMap((s) => s.cast) : ep.scenes.flatMap((s) => (s.characters || []).map((id) => ({ id })))).map((c) => c.id));
  const khai = (id) => { const k = nv(id); if (!P.nhan_vat[k] && !co_hinh.has(id)) { P.nhan_vat[k] = { chi_giong: true, giong: 'nu_ke' }; VIEC.push(`${k}: chỉ có giọng (lời dẫn), chọn giọng`); } if (!P.nhan_vat[k]) { P.nhan_vat[k] = { mota: `nhan_vat/${k}.json`, giong: 'nam_tre', ten_day_du: ten[id] || id }; VIEC.push(`nhân vật ${k} (${ten[id] || id}): viết nhan_vat/${k}.json và chọn giọng`); } return k; };
  const doan = (board?.episodes || []).find((e) => e.ep === tap)?.segments || [];
  ep.scenes.forEach((s, i) => {
    const id = `c${i + 1}`, st = (staging?.scenes || []).find((x) => x.ep === tap && x.scene === i + 1), loc = (staging?.locations || []).find((l) => l.sceneId === s.sceneId), nen = o.nen?.[s.sceneId]; if (!nen) VIEC.push(`${id}: chọn nền cho ${s.sceneId}${loc ? ` (${loc.name})` : ''}`);
    const C = { id, nen: nen || 'lang', dau: 0.5, cuoi: 0.7, dien: [], thoai: [], su_kien: [], may: [] }, moc = {}, cuts = doan.filter((d) => d.sceneIndex === i + 1).flatMap((d) => d.cuts);
    // nhịp: câu thoại -> thoai; cú máy chỉ có hành động -> khoảng lặng dài bằng số giây trong storyboard
    let n = 0, lang = 0; const co_loi = (a, b) => s.flow.slice(a - 1, b).some((f) => f.line);
    s.flow.forEach((f, j) => { const b = j + 1; if (f.line) { const x = { id: `${id}_${String(++n).padStart(2, '0')}`, nv: khai(f.speaker), loi: f.line }; if (f.delivery) x.dien_xuat = f.delivery; C.thoai.push(x); moc[b] = x.id; } else { const c = cuts.find((c) => c.beats[0] === b && !co_loi(c.beats[0], c.beats[1])); if (c || !cuts.length) { const x = { id: `${id}_l${++lang}`, cho: c?.seconds ?? 1.5, viec: f.action }; C.thoai.push(x); moc[b] = x.id; } VIEC.push(`${id}: diễn "${f.action.slice(0, 60)}" bằng su_kien`); } });
    const canh_nv = st ? st.places : (s.characters || []).map((c, k, a) => ({ id: c, present: true, x: (k - (a.length - 1) / 2) * 1.1 }));
    for (const p of canh_nv) {
      const k = khai(p.id), it = loc?.items?.find((x) => x.name === p.item); let x = p.x ?? 0, z = 0;
      if (it) { const [w, nn, e, ss] = it.plan, al = p.along ?? 0.5; const q = { north: [w + (e - w) * al, nn], south: [w + (e - w) * al, ss], west: [w, nn + (ss - nn) * al], east: [e, nn + (ss - nn) * al], on: [(w + e) / 2, (nn + ss) / 2] }[p.side || 'on']; x = (q[0] - 0.5) * 4.4; z = q[1] * 2.2 - 1.6; }
      if (!p.present) { x = -4.2; VIEC.push(`${id}: ${k} vào sau, thêm su_kien "di" từ ngoài khung`); } C.dien.push({ nv: k, x: +x.toFixed(2), z: +z.toFixed(2), huong: HUONG[p.facing] ?? 0 }); if (p.present && p.posture === 'sit') C.su_kien.push({ luc: 0, nv: k, lam: 'ngoi', dai: 60 });
    }
    C.dien.sort((a, b) => a.x - b.x); for (let k = 1; k < C.dien.length; k++) if (C.dien[k].x - C.dien[k - 1].x < 0.62 && Math.abs(C.dien[k].z - C.dien[k - 1].z) < 0.5) C.dien[k].x = +(C.dien[k - 1].x + 0.62).toFixed(2); // không đứng lồng vào nhau
    for (const c of cuts) { let b = c.beats[0]; while (b <= c.beats[1] && !moc[b]) b++; if (!moc[b]) continue; const m = { luc: C.may.length ? `${moc[b]}-0.1` : 0, co: CO[c.size] || 'rong' }, ai = (c.characters || []).map(khai); if (ai.length) m.ai = ai.length > 1 ? ai : ai[0]; if (m.co === 'can' && ai.length > 1) m.co = 'doi'; if (/Push In|Zoom In/.test(c.camera)) m.day = 0.12; if (/Pull Out|Zoom Out/.test(c.camera)) m.day = -0.10; if (/Truck|Pan/.test(c.camera)) m.truot = /Left/.test(c.camera) ? -0.5 : 0.5; if (/Tracking/.test(c.camera)) m.theo = true; if (/Arc/.test(c.camera)) m.quet = 16; if (/Shake/.test(c.camera)) m.rung = 0.02; C.may.push(m); }
    if (!C.may.length) C.may.push({ luc: 0, co: 'rong' }); P.canh.push(C);
  });
  return { phim: P, viec: VIEC };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [f, ...a] = process.argv.slice(2), lay = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null), J = (p) => (p ? JSON.parse(fs.readFileSync(p, 'utf8')) : null), ra = lay('--ra'); if (!f || !ra) { console.error('cách dùng: xem đầu file tools/chuyen.mjs'); process.exit(2); } if (fs.existsSync(ra)) { console.error(`${ra} đã có, không ghi đè`); process.exit(1); }
  const { phim, viec } = chuyen(J(f), J(lay('--staging')), J(lay('--storyboard')), { tap: lay('--tap') ? +lay('--tap') : undefined, nen: Object.fromEntries((lay('--nen') || '').split(',').filter(Boolean).map((x) => x.split('='))) });
  fs.mkdirSync(path.dirname(ra), { recursive: true }); fs.writeFileSync(ra, JSON.stringify(phim, null, 1)); console.log(`ghi ${ra}: ${phim.canh.length} cảnh, ${phim.canh.flatMap((c) => c.thoai).filter((t) => t.loi).length} câu, ${phim.canh.flatMap((c) => c.may).length} cú máy\nCòn làm tay (${viec.length}):`); for (const v of viec) console.log(' -', v);
}
