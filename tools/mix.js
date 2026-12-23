// Trộn tiếng và ghép vào hình: thoại + nhạc (tự nhỏ khi có thoại) + tiếng động, đưa về -14 LUFS, kèm phụ đề .srt.
//   node tools/mix.js <film> [--style toon] [--picture file.mp4] [--out file.mp4] [--from s] [--to s]
// Mặc định lấy output/<film>/previews/picture-<style>.mp4, ghi output/<film>/<film>-<style>.mp4.
// --from/--to: khi file hình chỉ là một đoạn (cảnh mẫu) thì cắt tiếng đúng đoạn đó; --scene <id> tự lấy hai mốc của cảnh.
// Nhạc và tiếng động tìm trong input/<film>/audio/ trước, rồi tới assets/music và assets/sfx.
import fs from 'node:fs';
import path from 'node:path';
import { loadCues } from './cues.js';
import { runFfmpeg } from './ffmpeg.js';
import { ROOT, filmPaths, findSound, isMain, option, parseStyles, readFilm, relative } from './paths.js';

const pad = (n, k = 2) => String(n).padStart(k, '0');
export function srtTime(seconds) { const ms = Math.round(Math.max(0, seconds) * 1000); return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`; }
export const toSrt = (dialogue, from, to) => dialogue.filter((x) => x.end > from && x.start < to).map((x, i) => `${i + 1}\n${srtTime(x.start - from)} --> ${srtTime(x.end - from + 0.2)}\n${x.text}\n`).join('\n');

function soundFile(film, kind, name) {
  const file = findSound(film, kind, name); if (file) return file;
  throw new Error(`không thấy ${kind} "${name}". Có: ${fs.readdirSync(path.join(ROOT, 'assets', kind)).map((f) => path.parse(f).name).sort().join(', ')}`);
}

// Danh sách file vào và bộ lọc FFmpeg cho cả phim; tiếng ra ở nhãn [out].
export function mixGraph(film, cues, from, to) {
  const inputs = [], filters = [], groups = { voice: [], music: [], sfx: [] }; let count = 0;
  const track = (group, args, start, chain) => { const i = count++; inputs.push(...args); filters.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,${chain},adelay=${Math.round(Math.max(0, start) * 1000)}:all=1[t${i}]`); groups[group].push(`[t${i}]`); };
  for (const x of cues.dialogue) track('voice', ['-i', path.join(filmPaths(film).voice, x.id + '.mp3')], x.start, `volume=${x.volume}`);
  for (const x of cues.music) { const d = x.end - x.start; if (d >= 0.3) track('music', ['-stream_loop', '-1', '-ss', String(x.startOffset), '-t', d.toFixed(3), '-i', soundFile(film, 'music', x.name)], x.start, `loudnorm=I=-16:TP=-2,aresample=48000,volume=${x.volume},afade=t=in:d=0.35,afade=t=out:st=${Math.max(0, d - 0.7).toFixed(3)}:d=0.7`); }
  for (const x of cues.sounds) track('sfx', ['-i', soundFile(film, 'sfx', x.name)], x.start, `volume=${x.volume}`);
  for (const [name, list] of Object.entries(groups)) filters.push(`${list.length ? `${list.join('')}amix=inputs=${list.length}:normalize=0:duration=longest` : 'anullsrc=r=48000:cl=stereo'},apad,atrim=0:${cues.duration.toFixed(3)}[${name}]`);
  filters.push('[voice]asplit=2[v][key]', '[music][key]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=450[m]', `[v][m][sfx]amix=inputs=3:normalize=0,atrim=${from}:${to},asetpts=PTS-STARTPTS[out]`);
  return { inputs, graph: filters.join(';') };
}

const loudness = (file) => JSON.parse(runFfmpeg(['-hide_banner', '-i', file, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-vn', '-f', 'null', '-']).stderr.match(/\{[^{}]*input_i[^{}]*\}/g).at(-1));

export function mixFilm(film, { picture, out, from = 0, to }) {
  const cues = loadCues(film); if (cues.missing.length) throw new Error(`thiếu giọng: ${cues.missing.join(', ')}. Chạy node tools/voice.js ${film} trước.`);
  to ??= cues.duration; const base = out.replace(/\.\w+$/, ''), wav = base + '.audio.wav', graphFile = base + '.graph.txt', { inputs, graph } = mixGraph(film, cues, from, to); fs.mkdirSync(path.dirname(out), { recursive: true });
  try {
    // Windows giới hạn dòng lệnh 32.767 ký tự, phim dài sẽ vượt: đọc bộ lọc từ file (cú pháp -/ cần FFmpeg 7+; máy Linux có thể cũ hơn nhưng không bị giới hạn này).
    // shortcut: danh sách file vào vẫn nằm trên dòng lệnh, phim quá khoảng 350 tiếng thì trộn thành từng đoạn
    const windows = process.platform === 'win32'; if (windows) fs.writeFileSync(graphFile, graph);
    runFfmpeg(['-y', '-v', 'error', ...inputs, ...(windows ? ['-/filter_complex', graphFile] : ['-filter_complex', graph]), '-map', '[out]', wav]);
    const d = loudness(wav), level = `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${d.input_i}:measured_TP=${d.input_tp}:measured_LRA=${d.input_lra}:measured_thresh=${d.input_thresh}:offset=${d.target_offset},aresample=48000`;
    runFfmpeg(['-y', '-v', 'error', '-i', picture, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', level, '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]);
  } finally { fs.rmSync(wav, { force: true }); fs.rmSync(graphFile, { force: true }); }
  fs.writeFileSync(base + '.srt', toSrt(cues.dialogue, from, to)); const r = loudness(out); console.log('ghi', relative(out), `· độ to ${r.input_i} LUFS · đỉnh ${r.input_tp} dBTP`);
}

if (isMain(import.meta.url)) {
  const [film, ...args] = process.argv.slice(2);
  try {
    const [style] = parseStyles(option(args, '--style', readFilm(film).style || 'toon')), { output, previews } = filmPaths(film), number = (name) => (args.includes(name) ? +option(args, name) : undefined), id = option(args, '--scene'), scene = id && loadCues(film).scenes.find((s) => s.id === id); if (id && !scene) throw new Error(`không có cảnh "${id}"`);
    mixFilm(film, { picture: path.resolve(option(args, '--picture', path.join(previews, `picture-${style}.mp4`))), out: path.resolve(option(args, '--out', path.join(output, `${film}-${style}.mp4`))), from: scene ? scene.start : number('--from'), to: scene ? scene.start + scene.duration : number('--to') });
  } catch (e) { console.error(e.message); process.exit(1); }
}
