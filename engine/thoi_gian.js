// Mốc thời gian của phim, dùng chung cho trình duyệt (dựng hình) và Node (trộn âm, kiểm tra). Giọng đọc là đồng hồ:
// mỗi câu bắt đầu sau câu trước `nghi` giây và dài đúng bằng file giọng (dur[id]); chưa có giọng thì ước lượng.
//
// Mốc trong phim.json ("luc", "den") viết được: 1.5 (giây trong cảnh) · "c1_02" (đầu câu) · "c1_02+0.4" ·
// "c1_02.het-0.2" (cuối câu) · "het" (cuối cảnh) · "het-1".
export const uoc_luong = (loi) => Math.max(0.7, String(loi).trim().split(/\s+/).length / 3.9 + (String(loi).match(/[,.!?…:]/g) || []).length * 0.16);

export function tinh(phim, dur = {}) {
  let dong_ho = 0; const canh = [];
  for (const c of phim.canh) {
    const M = {}; let t = c.dau ?? 0.4;
    for (const x of c.thoai || []) {
      const id = x.id; if (!id) throw new Error(`${c.id}: một câu thoại thiếu id`); if (M[id]) throw new Error(`${c.id}: trùng id ${id}`);
      t += x.nghi ?? 0.25; const d = x.cho ?? dur[id] ?? uoc_luong(x.doc || x.loi); M[id] = { tu: t, dai: d, den: t + d, uoc: x.cho == null && dur[id] == null }; t += d;
    }
    const dai = Math.round((c.dai ?? t + (c.cuoi ?? 0.6)) * 24) / 24;
    const moc = (v, mac = 0) => {
      if (v == null) return mac; if (typeof v === 'number') return v;
      const m = String(v).trim().match(/^([A-Za-z_][\w]*)(\.het)?\s*([+-]\s*[\d.]+)?$/); if (!m) { if (!isNaN(+v)) return +v; throw new Error(`${c.id}: mốc "${v}" không hiểu được`); }
      const cong = m[3] ? +m[3].replace(/\s/g, '') : 0; if (m[1] === 'het') return dai + cong; const k = M[m[1]]; if (!k) throw new Error(`${c.id}: mốc "${v}" trỏ tới câu không có trong cảnh`); return (m[2] ? k.den : k.tu) + cong;
    };
    canh.push({ id: c.id, tu: dong_ho, dai, M, moc, canh: c }); dong_ho += dai;
  }
  return { canh, dai: dong_ho };
}
