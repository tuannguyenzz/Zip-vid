// Lồng tiếng cho một phim: film.json -> output/<film>/voice/<id>.mp3 và visemes.json (thời lượng + khẩu hình 24 khung/giây).
//   node tools/voice.js <film>                          tạo giọng còn thiếu, câu không đổi thì bỏ qua
//   node tools/voice.js <film> --redo c1_02,c1_03       tạo lại vài câu
//   node tools/voice.js --try "Câu nghe thử" youngMan output/try.mp3
//
// Giọng của mỗi nhân vật: "voice": "<tên trong VOICES>" hoặc { "base": "youngMan", "pitch": -2, "tempo": 1.05, "effect": "echo" }.
// Có bản thu thật thì đặt vào input/<film>/recordings/<id>.wav (mp3, m4a, ogg cũng được): file đó được dùng thay cho giọng máy.
//
// Giọng máy lấy từ TikTok qua máy chủ công cộng của bên thứ ba (ottsy.weilbyte.dev, dự án Weilbyte/tiktok-tts, MIT), không cần
// tài khoản. LỜI THOẠI ĐƯỢC GỬI RA NGOÀI, nên film.json phải có "allowExternalTts": true (đã hỏi người dùng). API không chính
// thức: gọi lần lượt, có nghỉ, gặp lỗi thì dừng để chạy lại sau.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runFfmpeg } from './ffmpeg.js';
import { filmPaths, findAudio, isMain, option, readFilm, readJson } from './paths.js';

const TTS_URL = 'https://ottsy.weilbyte.dev/api/generation', PAUSE_MS = 3000, SAMPLE_RATE = 24000, MAX_BYTES = 300;
const MAN = 'BV075_streaming', WOMAN = 'BV074_streaming';
// tên: [mã giọng TikTok, cao độ theo nửa cung, tốc độ, hiệu ứng thêm]. Chỉ có 2 giọng Việt gốc, vai khác nhau nhờ chỉnh.
export const VOICES = {
  youngMan: [MAN, 0, 1.05, ''], deepMan: [MAN, -3, 1, ''], oldMan: [MAN, -2, 1, 'hoarse'], wiseElder: [MAN, -4.5, 0.98, 'echo'],
  narratorWoman: [WOMAN, -1, 1.06, ''], youngWoman: [WOMAN, 3, 1, ''], oldWoman: [WOMAN, -3.5, 0.95, 'hoarse'], boy: [MAN, 9, 1.08, ''], girl: [WOMAN, 6, 1.10, ''],
  mischievous: [MAN, 11, 1.12, ''], robot: [MAN, -1, 1, 'robot'],
  japaneseMan: ['jp_006', 0, 1, ''], japaneseWoman: ['jp_003', 0, 1, ''], koreanMan: ['kr_002', 0, 1, ''], americanMan: ['en_us_006', 0, 1, ''], britishMan: ['en_uk_001', 0, 1, ''],
};
const EFFECTS = { '': '', echo: ',aecho=0.8:0.6:60|130:0.28|0.16', robot: ',aecho=0.8:0.7:12:0.5,tremolo=f=60:d=0.35' };

export function voiceSettings(voice) {
  const base = typeof voice === 'object' && voice ? voice.base : voice;
  if (!Object.hasOwn(VOICES, base)) throw new Error(`không có giọng "${base}". Có: ${Object.keys(VOICES).join(', ')}`);
  const [code, pitch, tempo, effect] = VOICES[base], o = typeof voice === 'object' ? voice : {}, out = { code, pitch: o.pitch ?? pitch, tempo: o.tempo ?? tempo, effect: o.effect ?? effect };
  if (out.effect !== 'hoarse' && !(out.effect in EFFECTS)) throw new Error(`không có hiệu ứng giọng "${out.effect}"`);
  return out;
}

function voiceFilter({ pitch, tempo, effect }) {
  const start = '[0:a]aresample=44100,aformat=channel_layouts=mono,' + (pitch || tempo !== 1 ? `rubberband=pitch=${(2 ** (pitch / 12)).toFixed(5)}:tempo=${tempo}:formant=shifted` : 'anull');
  if (effect !== 'hoarse') return start + EFFECTS[effect];
  // khàn: lớp rè bám theo giọng cộng lớp hơi thở
  return start + ',vibrato=f=5.5:d=0.1,asplit=3[a][b][k];[b]tremolo=f=38:d=0.6,highpass=f=300,volume=8dB,asoftclip=type=tanh,volume=-6dB[r];anoisesrc=c=pink:r=44100:a=0.5:d=30,highpass=f=1200,lowpass=f=6500[n];[k]lowpass=f=3000,volume=6dB[kk];[n][kk]amultiply,volume=1.5[br];[a][r][br]amix=inputs=3:duration=first:normalize=0,highpass=f=90';
}
const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse';
function processVoice(source, target, settings) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  runFfmpeg(['-y', '-v', 'error', '-i', source, '-filter_complex', `${voiceFilter(settings)},${TRIM},loudnorm=I=-16:TP=-1.5,apad=pad_dur=0.06`, '-ar', '44100', '-ac', '1', '-b:a', '128k', target]);
}

async function requestSpeech(code, text, target) {
  const bytes = Buffer.byteLength(text); if (bytes > MAX_BYTES) throw new Error(`câu dài ${bytes} byte, tối đa ${MAX_BYTES}: tách thành hai câu`);
  const res = await fetch(TTS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, voice: code }), signal: AbortSignal.timeout(30000) }), body = await res.text();
  let json; try { json = JSON.parse(body); } catch { throw new Error(`HTTP ${res.status}, không phải JSON`); }
  if (!json.success || !json.data) throw new Error(`HTTP ${res.status}: ${body.slice(0, 160)}`);
  fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, Buffer.from(json.data, 'base64'));
}

// ---- khẩu hình: miệng mở theo độ to, bè hay tròn theo nguyên âm chính của từng âm tiết
const WIDTH = { i: 1, y: 1, e: 0.8, a: 0.6, o: 0.2, u: 0 };
export function vowelWidths(text) {
  const words = text.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/\p{L}+/gu) || [];
  const out = words.map((w) => { const v = w.replace(/^(qu|gi(?=[aeou]))/, '').match(/[aeiouy]+/)?.[0]; return v ? WIDTH[v.length > 1 && 'iu'.includes(v[0]) ? v[1] : v[0]] : 0.5; });
  return out.length ? out : [0.5];
}
const clamp01 = (v) => Math.min(1, Math.max(0, v)), round2 = (v) => Math.round(v * 100) / 100;
function percentile(values, q) { const s = [...values].sort((a, b) => a - b), at = (s.length - 1) * q, i = Math.floor(at); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (at - i); }

// samples: Int16Array mono, SAMPLE_RATE Hz
export function visemesOf(samples, text) {
  const n = SAMPLE_RATE / 24, frames = Math.max(1, Math.ceil(samples.length / n));
  const loud = Array.from({ length: frames }, (_, f) => { let s = 0; for (let i = f * n; i < Math.min(samples.length, (f + 1) * n); i++) s += (samples[i] / 32768) ** 2; return Math.sqrt(s / n); }), top = percentile(loud, 0.92) || 1;
  const shape = loud.map((e) => clamp01((e / top - 0.10) / 0.90) ** 0.8), open = shape.map((m, i) => clamp01(0.75 * m + 0.25 * (shape[i + 1] ?? 0))); // miệng mở sớm hơn tiếng một chút
  let wide = loud.map(() => 0.5); const first = loud.findIndex((e) => e > 0.10 * top);
  if (first >= 0) {
    const vowels = vowelWidths(text), end = loud.findLastIndex((e) => e > 0.10 * top) + 1, raw = loud.map((_, i) => vowels[Math.min(vowels.length - 1, Math.max(0, Math.trunc((i - first) / Math.max(1, end - first) * vowels.length)))]);
    wide = raw.map((v, i) => 0.25 * (raw[i - 1] ?? v) + 0.5 * v + 0.25 * (raw[i + 1] ?? v));
  }
  return { duration: Math.round(samples.length / SAMPLE_RATE * 1000) / 1000, open: open.map(round2), wide: wide.map(round2) };
}
function measure(file, text) {
  const pcm = runFfmpeg(['-v', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', String(SAMPLE_RATE), '-']).stdout;
  return visemesOf(new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1))), text);
}

const sha = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
export const rawFileName = (code, text) => sha(`${code}|${text}`) + '.mp3';

export async function makeVoices(film, redo = new Set()) {
  const { input, voice: dir } = filmPaths(film), script = readFilm(film), indexFile = path.join(dir, 'visemes.json'), index = fs.existsSync(indexFile) ? readJson(indexFile) : {}, ids = []; let fresh = 0, called = false;
  fs.mkdirSync(dir, { recursive: true }); const save = () => fs.writeFileSync(indexFile, JSON.stringify(index));
  for (const x of script.scenes.flatMap((s) => s.dialogue || [])) {
    if (!x.text) continue; const { id } = x, text = x.spokenText || x.text, target = path.join(dir, id + '.mp3'), recording = findAudio(path.join(input, 'recordings'), id); ids.push(id);
    let settings = recording ? { pitch: 0, tempo: 1, effect: '' } : voiceSettings(x.voice || script.characters[x.actor]?.voice), source = recording;
    const hash = sha(`${recording ? fs.statSync(recording).mtimeMs : JSON.stringify(settings)}|${text}`); if (index[id]?.hash === hash && fs.existsSync(target) && !redo.has(id)) continue;
    if (!recording) {
      source = path.join(dir, 'raw', rawFileName(settings.code, text));
      if (!fs.existsSync(source) || redo.has(id)) {
        if (script.allowExternalTts !== true) throw new Error('DỪNG: cần người dùng đồng ý gửi lời thoại tới máy chủ TTS bên thứ ba, rồi đặt "allowExternalTts": true trong film.json (hoặc dùng bản thu ở input/<film>/recordings/).');
        if (called) await new Promise((r) => setTimeout(r, PAUSE_MS)); called = true;
        try { await requestSpeech(settings.code, text, source); } catch (e) { throw new Error(`LỖI TTS ở câu ${id}: ${e.message}\nĐã xong ${fresh} câu mới; chạy lại lệnh này để làm tiếp.`); }
      }
    }
    processVoice(source, target, settings); index[id] = { ...measure(target, text), hash }; save(); fresh++; console.log(id, x.actor, index[id].duration.toFixed(2) + 's');
  }
  for (const id of Object.keys(index)) if (!ids.includes(id)) delete index[id]; save();
  console.log(`giọng: ${ids.length} câu, mới ${fresh}, tổng ${ids.reduce((s, id) => s + index[id].duration, 0).toFixed(1)}s`);
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    if (args[0] === '--try') { const [, text, voice, out] = args, settings = voiceSettings(voice), raw = out.replace(/\.\w+$/, '') + '.raw.mp3'; await requestSpeech(settings.code, text, raw); processVoice(raw, out, settings); console.log('ghi', out); }
    else await makeVoices(args[0], new Set(option(args, '--redo', '').split(',').filter(Boolean)));
  } catch (e) { console.error(e.message); process.exit(1); }
}
