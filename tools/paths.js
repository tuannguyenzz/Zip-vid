// Chỗ để file của repo và vài hàm dùng chung cho mọi lệnh.
//   input/<film>/   người viết: script.md|txt, film.json, characters/, recordings/, audio/
//   output/<film>/  máy sinh ra: models/, voice/, previews/, <film>-<style>.mp4, .srt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STYLES = ['toon', 'scifi'];
export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
export const relative = (file) => path.relative(ROOT, file).split(path.sep).join('/');
export const isMain = (url) => !!process.argv[1] && url === pathToFileURL(process.argv[1]).href;

// Tên phim là tên thư mục trong input/, không phải đường dẫn.
export function filmPaths(film) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(film || '')) throw new Error(`tên phim "${film}" phải là kebab-case, ví dụ: sample`);
  const input = path.join(ROOT, 'input', film), output = path.join(ROOT, 'output', film);
  return { film, input, output, filmJson: path.join(input, 'film.json'), models: path.join(output, 'models'), voice: path.join(output, 'voice'), previews: path.join(output, 'previews') };
}

export function readFilm(film) {
  const { filmJson } = filmPaths(film);
  if (!fs.existsSync(filmJson)) throw new Error(`chưa có ${relative(filmJson)}`);
  return readJson(filmJson);
}

const jsonFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(dir, f)) : []);
export const libraryFiles = () => jsonFiles(path.join(ROOT, 'characters'));

// Nhân vật riêng của phim được ưu tiên hơn nhân vật cùng id trong kho.
export function findCharacter(id, film) {
  const files = [...(film ? jsonFiles(path.join(filmPaths(film).input, 'characters')) : []), ...libraryFiles()];
  const file = files.find((f) => path.basename(f, '.json') === id);
  if (!file) throw new Error(`không có nhân vật "${id}". Xem kho: node tools/list-characters.js`);
  const character = readJson(file);
  if (character.id !== id) throw new Error(`${relative(file)}: "id" phải là "${id}"`);
  return character;
}

const AUDIO = ['mp3', 'wav', 'm4a', 'ogg'];
export const findAudio = (dir, name) => AUDIO.map((e) => path.join(dir, `${name}.${e}`)).find((f) => fs.existsSync(f));
// Nhạc ("music") và tiếng động ("sfx"): tìm trong input/<film>/audio trước, rồi tới assets.
export const findSound = (film, kind, name) => findAudio(path.join(filmPaths(film).input, 'audio'), name) || findAudio(path.join(ROOT, 'assets', kind), name);

// Tham số dòng lệnh: option(args, '--style', 'toon')
export const option = (args, name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
export function parseStyles(text) {
  const styles = text.split(',');
  for (const s of styles) if (!STYLES.includes(s)) throw new Error(`không có phong cách "${s}", chỉ có: ${STYLES.join(', ')}`);
  return styles;
}
