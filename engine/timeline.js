// Mốc thời gian của phim, dùng chung cho trình duyệt (dựng hình) và Node (trộn âm, kiểm tra). Giọng đọc là đồng hồ:
// mỗi câu bắt đầu sau câu trước `pauseBefore` giây và dài đúng bằng file giọng (durations[id]); chưa có giọng thì ước lượng.
//
// Mốc trong film.json ("at", "until") viết được: 1.5 (giây trong cảnh) · "c1_02" (đầu câu) · "c1_02+0.4" ·
// "c1_02.end-0.2" (cuối câu) · "end" (cuối cảnh) · "end-1".
export const estimateDuration = (text) => Math.max(0.7, String(text).trim().split(/\s+/).length / 3.9 + (String(text).match(/[,.!?…:]/g) || []).length * 0.16);

export function buildTimeline(film, durations = {}) {
  let clock = 0; const scenes = [];
  for (const scene of film.scenes) {
    const lines = {}; let t = scene.leadIn ?? 0.4;
    for (const x of scene.dialogue || []) {
      if (!x.id) throw new Error(`${scene.id}: một câu thoại thiếu id`);
      if (lines[x.id]) throw new Error(`${scene.id}: trùng id ${x.id}`);
      t += x.pauseBefore ?? 0.25;
      const duration = x.wait ?? durations[x.id] ?? estimateDuration(x.spokenText || x.text);
      lines[x.id] = { start: t, duration, end: t + duration, estimated: x.wait == null && durations[x.id] == null };
      t += duration;
    }
    const duration = Math.round((scene.duration ?? t + (scene.leadOut ?? 0.6)) * 24) / 24;
    const resolve = (cue, fallback = 0) => {
      if (cue == null) return fallback;
      if (typeof cue === 'number') return cue;
      const m = String(cue).trim().match(/^([A-Za-z_][\w]*)(\.end)?\s*([+-]\s*[\d.]+)?$/);
      if (!m) { if (!isNaN(+cue)) return +cue; throw new Error(`${scene.id}: mốc "${cue}" không hiểu được`); }
      const offset = m[3] ? +m[3].replace(/\s/g, '') : 0;
      if (m[1] === 'end') return duration + offset;
      const line = lines[m[1]]; if (!line) throw new Error(`${scene.id}: mốc "${cue}" trỏ tới câu không có trong cảnh`);
      return (m[2] ? line.end : line.start) + offset;
    };
    scenes.push({ id: scene.id, start: clock, duration, lines, resolve, scene }); clock += duration;
  }
  return { scenes, duration: clock };
}
