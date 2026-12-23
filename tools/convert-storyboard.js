// Đổi kết quả của bộ skill kịch bản (script.json + staging.json + storyboard.json, shuohao-skills) thành khung input/<film>/film.json.
//   node tools/convert-storyboard.js <film> <script.json> [--staging f] [--storyboard f] [--episode 1] [--backgrounds S01=village,S02=storm]
// Thời lượng trong storyboard chỉ dùng cho nhịp không lời; nhịp có lời lấy theo giọng đọc thật. Việc còn phải làm tay được in ra cuối.
import fs from 'node:fs';
import path from 'node:path';
import { filmPaths, isMain, option, readJson, relative } from './paths.js';

const FACING = { south: 0, southeast: 45, east: 90, northeast: 135, north: 180, northwest: -135, west: -90, southwest: -45 };
const SIZES = { 'extreme-wide': 'wide', wide: 'wide', medium: 'medium', close: 'close', 'extreme-close': 'close' };
const MIN_GAP = 0.62; // mét, để hai người không đứng lồng vào nhau
export const slugify = (s, joiner = '-') => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, joiner).replace(new RegExp(`^${joiner}+|${joiner}+$`, 'g'), '');
const round2 = (v) => +v.toFixed(2);

// Chỗ đứng trên mặt bằng của storyboard (0..1) -> mét trong cảnh
function standAt(place, item) {
  if (!item) return [place.x ?? 0, 0];
  const [west, north, east, south] = item.plan, k = place.along ?? 0.5, alongX = west + (east - west) * k, alongY = north + (south - north) * k;
  const [x, y] = { north: [alongX, north], south: [alongX, south], west: [west, alongY], east: [east, alongY], on: [(west + east) / 2, (north + south) / 2] }[place.side || 'on'];
  return [(x - 0.5) * 4.4, y * 2.2 - 1.6];
}

function shotOf(cut, at, actors) {
  const shot = { at, size: SIZES[cut.size] || 'wide' }, camera = cut.camera || ''; if (actors.length) shot.target = actors.length > 1 ? actors : actors[0];
  if (shot.size === 'close' && actors.length > 1) shot.size = 'two';
  if (/Push In|Zoom In/.test(camera)) shot.pushIn = 0.12; if (/Pull Out|Zoom Out/.test(camera)) shot.pushIn = -0.10; if (/Truck|Pan/.test(camera)) shot.truck = /Left/.test(camera) ? -0.5 : 0.5;
  if (/Tracking/.test(camera)) shot.follow = true; if (/Arc/.test(camera)) shot.orbit = 16; if (/Shake/.test(camera)) shot.shake = 0.02; return shot;
}

export function convertStoryboard(id, script, staging, storyboard, { episode, backgrounds = {} } = {}) {
  episode ??= script.episodes[0].ep; const ep = script.episodes.find((e) => e.ep === episode); if (!ep) throw new Error(`không có tập ${episode}`);
  const names = Object.fromEntries((staging?.scenes || []).flatMap((s) => (s.cast || []).map((c) => [c.id, c.name]))), todo = [], film = { id, title: script.source, style: 'toon', characters: {}, scenes: [], music: [] };
  const visible = new Set(staging ? staging.scenes.flatMap((s) => (s.cast || []).map((c) => c.id)) : ep.scenes.flatMap((s) => s.characters || []));
  const declare = (who) => {
    const key = slugify(names[who] || '', '_') || slugify(who, '_'); if (film.characters[key]) return key;
    if (!visible.has(who)) { film.characters[key] = { voiceOnly: true, voice: 'narratorWoman' }; todo.push(`${key}: chỉ có giọng (lời dẫn), chọn giọng`); return key; }
    film.characters[key] = { character: slugify(names[who] || who), voice: 'youngMan' }; todo.push(`nhân vật ${key} (${names[who] || who}): chọn trong kho hoặc viết characters/people/${film.characters[key].character}.json, và chọn giọng`); return key;
  };
  const segments = (storyboard?.episodes || []).find((e) => e.ep === episode)?.segments || [];
  ep.scenes.forEach((source, i) => {
    const sceneId = `c${i + 1}`, stage = (staging?.scenes || []).find((x) => x.ep === episode && x.scene === i + 1), location = (staging?.locations || []).find((l) => l.sceneId === source.sceneId), background = backgrounds[source.sceneId];
    if (!background) todo.push(`${sceneId}: chọn nền cho ${source.sceneId}${location ? ` (${location.name})` : ''}`);
    const scene = { id: sceneId, background: background || 'village', leadIn: 0.5, leadOut: 0.7, cast: [], dialogue: [], events: [], shots: [] }, cueOf = {}, cuts = segments.filter((d) => d.sceneIndex === i + 1).flatMap((d) => d.cuts);
    // nhịp: câu thoại -> dialogue; cú máy chỉ có hành động -> khoảng lặng dài bằng số giây trong storyboard
    let lines = 0, silences = 0; const hasSpeech = ([a, b]) => source.flow.slice(a - 1, b).some((f) => f.line);
    source.flow.forEach((f, j) => {
      const beat = j + 1;
      if (f.line) { const x = { id: `${sceneId}_${String(++lines).padStart(2, '0')}`, actor: declare(f.speaker), text: f.line }; if (f.delivery) x.delivery = f.delivery; scene.dialogue.push(x); cueOf[beat] = x.id; return; }
      const cut = cuts.find((c) => c.beats[0] === beat && !hasSpeech(c.beats)); if (cut || !cuts.length) { const x = { id: `${sceneId}_s${++silences}`, wait: cut?.seconds ?? 1.5, todo: f.action }; scene.dialogue.push(x); cueOf[beat] = x.id; }
      todo.push(`${sceneId}: diễn "${f.action.slice(0, 60)}" bằng events`);
    });
    for (const place of stage ? stage.places : (source.characters || []).map((id, k, a) => ({ id, present: true, x: (k - (a.length - 1) / 2) * 1.1 }))) {
      const actor = declare(place.id); let [x, z] = standAt(place, location?.items?.find((it) => it.name === place.item));
      if (!place.present) { x = -4.2; todo.push(`${sceneId}: ${actor} vào sau, thêm event "walk" từ ngoài khung`); }
      scene.cast.push({ actor, x: round2(x), z: round2(z), facing: FACING[place.facing] ?? 0 }); if (place.present && place.posture === 'sit') scene.events.push({ at: 0, actor, action: 'sit', duration: 60 });
    }
    scene.cast.sort((a, b) => a.x - b.x); for (let k = 1; k < scene.cast.length; k++) { const [a, b] = [scene.cast[k - 1], scene.cast[k]]; if (b.x - a.x < MIN_GAP && Math.abs(b.z - a.z) < 0.5) b.x = round2(a.x + MIN_GAP); }
    for (const cut of cuts) { let beat = cut.beats[0]; while (beat <= cut.beats[1] && !cueOf[beat]) beat++; if (cueOf[beat]) scene.shots.push(shotOf(cut, scene.shots.length ? `${cueOf[beat]}-0.1` : 0, (cut.characters || []).map(declare))); }
    if (!scene.shots.length) scene.shots.push({ at: 0, size: 'wide' }); film.scenes.push(scene);
  });
  return { film, todo };
}

if (isMain(import.meta.url)) {
  const [slug, scriptFile, ...args] = process.argv.slice(2); if (!slug || !scriptFile) { console.error('cách dùng: xem đầu file tools/convert-storyboard.js'); process.exit(2); }
  const { filmJson } = filmPaths(slug); if (fs.existsSync(filmJson)) { console.error(`${relative(filmJson)} đã có, không ghi đè`); process.exit(1); }
  const load = (name) => { const f = option(args, name); return f ? readJson(f) : null; }, episode = option(args, '--episode');
  const { film, todo } = convertStoryboard(slug, readJson(scriptFile), load('--staging'), load('--storyboard'), { episode: episode ? +episode : undefined, backgrounds: Object.fromEntries(option(args, '--backgrounds', '').split(',').filter(Boolean).map((x) => x.split('='))) });
  fs.mkdirSync(path.dirname(filmJson), { recursive: true }); fs.writeFileSync(filmJson, JSON.stringify(film, null, 1));
  console.log(`ghi ${relative(filmJson)}: ${film.scenes.length} cảnh, ${film.scenes.flatMap((s) => s.dialogue).filter((x) => x.text).length} câu, ${film.scenes.flatMap((s) => s.shots).length} cú máy\nCòn làm tay (${todo.length}):`); for (const x of todo) console.log(' -', x);
}
