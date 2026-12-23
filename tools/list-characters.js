// Tìm nhân vật trong kho (characters/): node tools/list-characters.js [từ khóa...]
// Khớp không phân biệt hoa thường và dấu, trong id, tên, mô tả, loại và nhãn; nhiều từ khóa thì phải khớp hết.
import path from 'node:path';
import { ROOT, isMain, libraryFiles, readJson } from './paths.js';

const plain = (s) => s.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const loadLibrary = () => libraryFiles().map((file) => ({ file, character: readJson(file) }));
export const searchLibrary = (library, words) => library.filter(({ character: c }) => { const text = plain([c.id, c.name, c.description, c.category, ...(c.tags || [])].join(' ')); return words.every((w) => text.includes(plain(w))); });

if (isMain(import.meta.url)) {
  const found = searchLibrary(loadLibrary(), process.argv.slice(2));
  for (const { file, character: c } of found) console.log(`${c.id}  ·  ${c.name}  ·  ${c.description}\n    ${(c.tags || []).join(', ')}  ·  ${path.relative(ROOT, file).split(path.sep).join('/')}`);
  if (!found.length) console.log('không có nhân vật nào khớp');
}
