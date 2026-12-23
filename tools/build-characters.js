// Dựng mô hình 3D cho mọi nhân vật của một phim: input/<film>/film.json -> output/<film>/models/<style>/<id>.{json,bin,meta.json}
//   node tools/build-characters.js <film> [--style toon,scifi] [--force]
// Mô tả nhân vật và mã dựng không đổi thì bỏ qua.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildModel, writeModel } from '../engine/character-builder/build.js';
import { buildObject } from '../engine/character-builder/object.js';
import { buildPerson } from '../engine/character-builder/person.js';
import { ROOT, STYLES, filmPaths, findCharacter, isMain, option, parseStyles, readFilm, readJson } from './paths.js';

const BUILDER = path.join(ROOT, 'engine/character-builder'), CODE = fs.readdirSync(BUILDER).sort().map((f) => fs.readFileSync(path.join(BUILDER, f), 'utf8')).join('');

// Sci-Fi Sitcom: đầu và mũi to hơn. Trường "scifi" trong mô tả ghi đè từng số nếu cần.
export function forStyle(character, style) {
  if (style !== 'scifi' || character.type === 'object') return character;
  return { ...character, headCount: (character.headCount ?? 5.2) * 0.86, nose: (character.nose ?? 1) * 1.9, headWidth: (character.headWidth ?? 0.78) * 0.93, ears: 1.15, ...character.scifi };
}

export function buildCharacter(character, style, dir, force = false) {
  const spec = forStyle(character, style), hash = crypto.createHash('sha1').update(JSON.stringify(spec) + CODE).digest('hex'), file = path.join(dir, character.id + '.meta.json');
  if (!force && fs.existsSync(file) && readJson(file).hash === hash) return null;
  const { spec: figure, meta } = (character.type === 'object' ? buildObject : buildPerson)(spec), size = writeModel(buildModel(figure), dir);
  fs.writeFileSync(file, JSON.stringify({ ...meta, character, hash })); return size;
}

export function buildCharacters(film, styles = STYLES, force = false) {
  const { models } = filmPaths(film), ids = new Set(Object.values(readFilm(film).characters).filter((c) => !c.voiceOnly).map((c) => c.character));
  for (const style of styles) for (const id of ids) { const t = Date.now(), size = buildCharacter(findCharacter(id, film), style, path.join(models, style), force); console.log(id, style, size ? `${size.parts} khối, ${size.vertices} đỉnh, ${((Date.now() - t) / 1000).toFixed(1)}s` : 'không đổi'); }
}

if (isMain(import.meta.url)) { const [film, ...args] = process.argv.slice(2); buildCharacters(film, parseStyles(option(args, '--style', STYLES.join(','))), args.includes('--force')); }
