// Mốc thời gian của phim (giây tính từ đầu phim) cho phần trộn âm và phụ đề. In ra JSON: node tools/cues.js <film>
import fs from 'node:fs';
import path from 'node:path';
import { buildTimeline } from '../engine/timeline.js';
import { filmPaths, isMain, readFilm, readJson } from './paths.js';

export function filmCues(film, durations = {}) {
  const timeline = buildTimeline(film, durations), byId = Object.fromEntries(timeline.scenes.map((s) => [s.id, s]));
  const out = { id: film.id, title: film.title, duration: timeline.duration, scenes: [], dialogue: [], sounds: [], music: [], missing: [] };
  for (const s of timeline.scenes) {
    out.scenes.push({ id: s.id, start: s.start, duration: s.duration });
    for (const x of s.scene.dialogue || []) {
      if (!x.text) continue;
      const line = s.lines[x.id]; if (line.estimated) out.missing.push(x.id);
      out.dialogue.push({ id: x.id, actor: x.actor, text: x.text, start: s.start + line.start, end: s.start + line.end, volume: x.volume ?? 1 });
    }
    for (const x of s.scene.sounds || []) out.sounds.push({ name: x.name, start: s.start + s.resolve(x.at), volume: x.volume ?? 0.5 });
  }
  // nhạc: "from" là "<cảnh>" hoặc "<cảnh>:<mốc>"; chạy tới bài sau, hoặc tới "until", hoặc hết phim. name = null là im lặng. layer: true = tiếng nền (dế, gió), chạy chồng dưới nhạc
  const at = (v) => {
    if (typeof v === 'number') return v;
    const [id, cue] = String(v).split(':'); if (!byId[id]) throw new Error('nhạc: không có cảnh ' + id);
    return byId[id].start + (cue ? byId[id].resolve(cue) : 0);
  };
  const music = (film.music || []).map((m) => ({ ...m, start: at(m.from), stop: m.until != null ? at(m.until) : timeline.duration })).sort((a, b) => a.start - b.start);
  music.forEach((m, i) => { if (m.name) out.music.push({ name: m.name, start: m.start, end: Math.min(m.stop, (!m.layer && music.slice(i + 1).find((x) => !x.layer)?.start) || timeline.duration), volume: m.volume ?? 0.18, startOffset: m.startOffset ?? 0 }); });
  return out;
}

export function loadCues(film) {
  const file = path.join(filmPaths(film).voice, 'visemes.json');
  const visemes = fs.existsSync(file) ? readJson(file) : {};
  return filmCues(readFilm(film), Object.fromEntries(Object.entries(visemes).map(([id, v]) => [id, v.duration])));
}

if (isMain(import.meta.url)) console.log(JSON.stringify(loadCues(process.argv[2])));
