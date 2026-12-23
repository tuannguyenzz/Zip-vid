// Đọc kịch bản .txt/.md và in vài con số để phân loại: số chữ, các chỗ còn bỏ trống kiểu [điền ...], ước lượng thời lượng khi đọc.
//   node tools/read-script.js <kịch bản.txt|.md>
//   node tools/read-script.js <truyện dài.txt> --chapters <thư mục>    tách mỗi chương một file ch01.md...
import fs from 'node:fs';
import path from 'node:path';
import { isMain, option } from './paths.js';

const WORDS_PER_SECOND = 3.9;
export const countWords = (text) => text.split(/\s+/).filter(Boolean).length;
export const minutes = (words) => words / WORDS_PER_SECOND / 60;
export const findBlanks = (text) => text.match(/\[[^\]\n]*(?:điền|TODO|\?\?|…|\.\.\.)[^\]\n]*\]/gi) || [];
export function splitChapters(text) {
  const heads = [...text.matchAll(/^#*[ \t]*(?:chương|hồi|phần|chapter)[ \t]+(?:\d+|[ivxlc]+)(?![\p{L}\p{N}_]).*$/gimu)];
  return { preface: heads.length ? text.slice(0, heads[0].index).trim() : '', chapters: heads.map((h, i) => ({ title: h[0].replace(/^[# \t]+/, '').trim(), body: text.slice(h.index + h[0].length, heads[i + 1]?.index).trim() })) };
}

if (isMain(import.meta.url)) {
  const [file, ...args] = process.argv.slice(2); if (!/\.(txt|md)$/i.test(file || '')) { console.error('chỉ đọc .txt và .md; file khác thì lưu lại thành văn bản trước'); process.exit(2); }
  const text = fs.readFileSync(file, 'utf8').replace(/^\ufeff/, ''), dir = option(args, '--chapters');
  if (dir) {
    const { preface, chapters } = splitChapters(text); if (!chapters.length) { console.error("không thấy dòng nào dạng 'Chương 1'; tự chia file rồi chạy lại"); process.exit(1); }
    fs.mkdirSync(dir, { recursive: true }); if (preface) console.log('lời mở đầu trước chương 1:', countWords(preface), 'chữ, không ghi vào chương nào');
    chapters.forEach(({ title, body }, i) => { const id = 'ch' + String(i + 1).padStart(2, '0'), n = countWords(body); fs.writeFileSync(path.join(dir, id + '.md'), `# ${title}\n\n${body}\n`); console.log(`${id}  ${String(n).padStart(6)} chữ  ${minutes(n).toFixed(1).padStart(5)} phút nếu đọc hết  ${title}`); });
  } else { const n = countWords(text), blanks = findBlanks(text); console.log(`${n} chữ · nếu đọc thành tiếng cả chỉ dẫn thì khoảng ${minutes(n).toFixed(1)} phút · chỗ còn trống: ${blanks.length}${blanks.slice(0, 20).map((b) => '\n    ' + b).join('')}`); }
}
