// Kiểm tra một phim trước khi dựng bản cuối: node tools/check-film.js <film> [--style toon] [--quick] [--mp4 file]
//   --quick: chỉ kiểm film.json và âm thanh, không mở trình duyệt. --mp4: soi thêm file thành phẩm bằng ffprobe.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setNames } from '../engine/sets.js';
import { filmUrl, openPage, withBrowser } from './browser.js';
import { buildCharacters } from './build-characters.js';
import { loadCues } from './cues.js';
import { ffprobe, runFfmpeg } from './ffmpeg.js';
import { ROOT, findCharacter, findSound, option, parseStyles, readFilm } from './paths.js';

const [slug, ...args] = process.argv.slice(2), film = readFilm(slug), [style] = parseStyles(option(args, '--style', film.style || 'toon')), errors = [], notes = [], cues = loadCues(slug);
const PENETRATION_MM = 3, SLIDE_PERCENT = 1, TOE_ON_GROUND = 0.0185, MAX_TTS_BYTES = 300;

// ---- film.json và âm thanh
if (film.id !== slug) errors.push(`"id" trong film.json là "${film.id}", phải trùng tên thư mục "${slug}"`);
for (const [actor, c] of Object.entries(film.characters)) if (!c.voiceOnly) try { findCharacter(c.character, slug); } catch (e) { errors.push(`${actor}: ${e.message}`); }
for (const id of cues.missing) errors.push(`thiếu giọng: ${id}`);
for (const scene of film.scenes) {
  if (film.backgroundStyle === '3d' ? !setNames.includes(scene.background) : !fs.existsSync(path.join(ROOT, `assets/backgrounds/${film.backgroundStyle || style}/${scene.background}-back.svg`))) errors.push(`${scene.id}: không có nền "${scene.background}" cho ${film.backgroundStyle || style}`);
  for (const x of scene.dialogue || []) { if (x.text && !film.characters[x.actor]) errors.push(`${x.id}: nhân vật "${x.actor}" chưa khai báo`); if (x.text && Buffer.byteLength(x.spokenText || x.text) > MAX_TTS_BYTES) errors.push(`${x.id}: câu quá dài cho máy đọc, tách làm hai`); }
}
for (const x of cues.sounds) if (!findSound(slug, 'sfx', x.name)) errors.push(`không có tiếng động "${x.name}"`);
for (const x of cues.music) if (!findSound(slug, 'music', x.name)) errors.push(`không có nhạc "${x.name}"`);
for (const x of cues.dialogue) { const rate = x.text.length / Math.max(1.3, x.end - x.start + 0.25); if (rate > 21) notes.push(`${x.id}: phụ đề ${rate.toFixed(0)} chữ cái/giây, khó đọc kịp`); if (x.text.length > 110) notes.push(`${x.id}: phụ đề ${x.text.length} chữ cái, nên tách câu`); }
if (cues.music.length && !JSON.stringify(film.scenes.map((s) => s.titles || [])).includes('MacLeod')) notes.push('chưa có dòng ghi nguồn nhạc Kevin MacLeod (CC BY 4.0) trên hình; bản cuối bắt buộc phải có');

// ---- đo trên hình
if (!args.includes('--quick') && !errors.length) {
  buildCharacters(slug, [style]);
  await withBrowser(async (browser, url) => {
    const page = await openPage(browser, filmUrl(url, slug, style)), measure = (t) => page.evaluate((t) => measureFrame(t), t), count = Math.min(300, Math.ceil(cues.duration * 3)), offscreen = new Set(); let deepest = [0];
    for (let i = 0; i < count; i++) {
      const o = await measure(((i + 0.5) / count) * cues.duration); for (const [actor, mm] of Object.entries(o.penetration)) if (mm > deepest[0]) deepest = [mm, actor, o.t.toFixed(2)];
      if (o.offscreen.length) offscreen.add(`${o.scene} ${o.t.toFixed(1)}s: ${o.offscreen.join(', ')} đang nói mà ở ngoài khung`);
    }
    console.log(`đo ${count} khung · tay lún sâu nhất ${deepest[0]} mm ${deepest[1] ? `(${deepest[1]} lúc ${deepest[2]}s)` : ''}`); if (deepest[0] > PENETRATION_MM) errors.push(`tay ${deepest[1]} lún ${deepest[0]} mm lúc ${deepest[2]}s (cho phép ${PENETRATION_MM})`); notes.push(...offscreen);
    // trượt chân: khi đang đi, mũi bàn chân trụ (sát đất ở cả hai hình liên tiếp) phải đứng yên
    let slide = [0], before = null;
    for (let i = 0; i < Math.min(cues.duration * 12, 720); i++) {
      const o = await measure((i + 0.5) / 12); if (!o.walking.length) { before = null; continue; }
      if (before?.scene === o.scene) for (const n of o.walking) if (before.toes[n]) for (const k of [0, 1]) { const a = before.toes[n][k], b = o.toes[n][k]; if (a[1] < TOE_ON_GROUND && b[1] < TOE_ON_GROUND) { const d = Math.hypot(b[0] - a[0], b[2] - a[2]) / o.heights[n] * 100; if (d > slide[0]) slide = [d, n, o.t.toFixed(2)]; } }
      before = o;
    }
    console.log(`trượt chân nhiều nhất ${slide[0].toFixed(2)}% chiều cao${slide[1] ? ` (${slide[1]} lúc ${slide[2]}s)` : ''}`); if (slide[0] > SLIDE_PERCENT) notes.push(`chân ${slide[1]} trượt ${slide[0].toFixed(2)}% chiều cao lúc ${slide[2]}s`);
    // render(t) phải là hàm của t: tua xuôi và tua ngược ra cùng một ảnh
    const hash = async (t) => crypto.createHash('md5').update(await page.evaluate((t) => grab(t, 640, 360), t)).digest('hex'), times = [0.2, 0.45, 0.7, 0.93].map((k) => k * cues.duration), forward = [], backward = [];
    for (const t of times) forward.push(await hash(t)); for (const t of [...times].reverse()) backward.unshift(await hash(t)); const differ = times.filter((_, i) => forward[i] !== backward[i]);
    console.log('tua xuôi/ngược:', differ.length ? 'KHÁC ở ' + differ.map((t) => t.toFixed(1)) : 'giống hệt'); if (differ.length) errors.push('hình phụ thuộc thứ tự tua'); errors.push(...new Set(page.warnings));
  });
}

// ---- file thành phẩm
const mp4 = option(args, '--mp4');
if (mp4) {
  const { streams } = JSON.parse(runFfmpeg(['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,duration', '-of', 'json', mp4], ffprobe()).stdout), video = streams.find((s) => s.codec_type === 'video'), audio = streams.find((s) => s.codec_type === 'audio');
  console.log(`mp4: ${video.width}x${video.height} · ${video.r_frame_rate} · hình ${(+video.duration).toFixed(2)}s · tiếng ${audio ? (+audio.duration).toFixed(2) + 's' : 'KHÔNG CÓ'}`);
  if (!audio) errors.push('file không có tiếng'); if (video.r_frame_rate !== `${film.fps ?? 24}/1`) errors.push(`không phải ${film.fps ?? 24} khung/giây`); if (Math.abs(+video.duration - cues.duration) > 0.1) notes.push(`file dài ${(+video.duration).toFixed(2)}s, phim ${cues.duration.toFixed(2)}s`);
}
console.log(`dài ${cues.duration.toFixed(1)}s · ${cues.dialogue.length} câu · ${film.scenes.length} cảnh`); for (const x of notes) console.log('NHẮC ', x); for (const x of errors) console.log('LỖI  ', x);
console.log(errors.length ? `KHÔNG ĐẠT (${errors.length} lỗi)` : 'ĐẠT'); process.exitCode = errors.length ? 1 : 0;
