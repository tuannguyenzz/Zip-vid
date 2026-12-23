import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, parse, resolve } from 'node:path';
import { cli, count, cut, list, percent, readJson, writeText } from './adapt-common.js';

const CHAPTER = '^(?:ch(?:apter)?[_ \\-]?0*(\\d+)|第0*(\\d+)章)';
const CARD = '(?:walkthrough|复盘|card|summary|摘要)[_ \\-]?0*(\\d+)';
const USAGE = `L1 章节索引：扫描小说正文目录，给每章算字数、对白量、对白占比，抽出章尾段落，
配对复盘卡/摘要文件，生成 adaptation/chapters.json（节拍卡骨架）和 01_章节索引.md。

再次运行时保留 Agent 已填写的字段（summary / beats / function / keep / emotion /
hook_strength / info_changes / props / notes），只刷新客观数据。

用法：
  node scripts/chapter-index.js <正文目录> [--out <小说目录>/adaptation]
       [--chapter-re REGEX] [--card-re REGEX]   （正则不区分大小写）`;

const FILL_FIELDS = {
  summary: '', beats: [], function: '', keep: '', emotion: null,
  hook_strength: null, info_changes: [], props: [], notes: '',
};
const EN_WORD = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;
const CJK = /[一-鿿]/g;
const QUOTE = /[“"]([^”"\n]+)[”"]|「([^」\n]+)」/g;
// 聊天/短信行：**Name:** message 或 Name：message
const CHAT = /^\s*(?:\*\*[^*\n]{1,40}[:：]\*\*|[A-Za-z][A-Za-z .]{0,30}[:：]|[一-鿿]{1,6}[:：])\s*(.+)$/gm;

const firstNumber = (match) => Number(match.slice(1).find(Boolean));
const ratio = (part, whole) => (whole ? Number((part / whole).toFixed(3)) : 0);

function measure(text) {
  const body = text.replace(/^#.*$/gm, '');
  const [en, cjk] = [count(EN_WORD, body), count(CJK, body)];
  const chinese = cjk > en;
  const size = (s) => count(chinese ? CJK : EN_WORD, s);
  const chat = [...body.matchAll(CHAT)].map((m) => m[1]);
  const quotes = [...body.replace(CHAT, '').matchAll(QUOTE)].map((m) => m[1] || m[2]);
  return { chinese, words: chinese ? cjk : en, dialogue: size(quotes.join(' ')), texting: size(chat.join(' ')) };
}

function tailOf(text, limit = 320) {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim())
    .filter((p) => p && !p.startsWith('#') && !['---', '***', '* * *'].includes(p));
  let out = '';
  for (const p of paragraphs.reverse()) {
    out = p + (out && `\n${out}`);
    if (out.length >= limit / 2) break;
  }
  return out.slice(-limit);
}

const { values, positionals } = cli(USAGE, {
  out: { type: 'string' }, 'chapter-re': { type: 'string', default: CHAPTER }, 'card-re': { type: 'string', default: CARD },
});
const source = resolve(positionals[0]);
const out = values.out ?? join(dirname(source), 'adaptation');
const pattern = (text) => new RegExp(text.replace(/^\(\?i\)/, ''), 'i');
const [chapterRe, cardRe] = [pattern(values['chapter-re']), pattern(values['card-re'])];

const [chapters, cards] = [new Map(), new Map()];
for (const name of readdirSync(source).sort()) {
  if (!['.md', '.txt'].includes(extname(name).toLowerCase())) continue;
  const [card, chapter] = [name.match(cardRe), name.match(chapterRe)];
  if (card) cards.set(firstNumber(card), join(source, name));
  else if (chapter) chapters.set(firstNumber(chapter), join(source, name));
}
if (!chapters.size) {
  console.error(`❌ ${source} 里没找到章节文件（文件名需匹配 ${values['chapter-re']}）`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
const jsonPath = join(out, 'chapters.json');
const old = new Map(existsSync(jsonPath) ? (readJson(jsonPath).chapters ?? []).map((c) => [c.ch, c]) : []);

const numbers = [...chapters.keys()].sort((a, b) => a - b);
let allChinese = true;
const rows = numbers.map((ch) => {
  const file = chapters.get(ch);
  // 无效字节直接丢掉，不让一章坏文件挡住整本
  const text = readFileSync(file, 'utf8').replace(/[\uFEFF\uFFFD]/g, '').replace(/\r\n?/g, '\n');
  const { chinese, words, dialogue, texting } = measure(text);
  allChinese &&= chinese;
  const row = {
    ch, file, title: text.match(/^#\s*(.+)$/m)?.[1].trim() ?? parse(file).name,
    words, dialogue_words: dialogue, dialogue_ratio: ratio(dialogue, words),
    texting_words: texting, spoken_ratio: ratio(dialogue + texting, words),
    tail: tailOf(text), card: cards.get(ch) ?? '',
  };
  for (const [key, empty] of Object.entries(FILL_FIELDS)) row[key] = old.get(ch)?.[key] ?? empty;
  return row;
});

const [first, last] = [numbers[0], numbers.at(-1)];
const gaps = Array.from({ length: last - first + 1 }, (_, i) => first + i).filter((n) => !chapters.has(n));
const missing = gaps.length ? list(gaps) : '无';
const unit = allChinese ? '字' : '词';
const total = rows.reduce((sum, r) => sum + r.words, 0);
const comma = (n) => n.toLocaleString('en-US');
writeFileSync(jsonPath, JSON.stringify({ source, unit, total_words: total, chapters: rows }, null, 2));

const filled = rows.filter((r) => r.summary && r.keep && r.hook_strength).length;
const indexPath = join(out, '01_章节索引.md');
writeText(indexPath, [
  '# 01 章节索引（L1）', '',
  `- 来源：\`${source}\``,
  `- 章节：${rows.length}（Ch${first}–Ch${last}）；复盘卡/摘要：${cards.size}；缺号：${missing}`,
  `- 总量：${comma(total)} ${unit}；平均每章 ${comma(Math.floor(total / rows.length))} ${unit}`,
  `- 节拍卡已填：${filled}/${rows.length}`,
  '', '| 章 | 标题 | 字数 | 对白占比 | 短信词数 | function | keep | 情绪 | 钩子 | 一句话 |',
  '| :-- | :-- | --: | --: | --: | :-- | :-- | :-: | :-: | :-- |',
  ...rows.map((r) => `| ${r.ch} | ${cut(r.title, 40)} | ${comma(r.words)} | ${percent(r.dialogue_ratio)}${r.spoken_ratio < 0.15 ? ' ⚠' : ''} | `
    + `${r.texting_words} | ${r.function} | ${r.keep} | ${r.emotion || ''} | ${r.hook_strength || ''} | ${r.summary} |`),
  '', '⚠ = 对白 + 短信 < 全章 15%：内心/叙述为主，优先考虑浓缩或外化。短信多的章适合用手机屏幕外化。',
]);

console.log(`✅ ${rows.length} 章，${comma(total)} ${unit}；复盘卡 ${cards.size}；缺号 ${missing}`);
console.log(`   节拍卡已填 ${filled}/${rows.length} → ${jsonPath}`);
console.log(`   索引 → ${indexPath}`);
