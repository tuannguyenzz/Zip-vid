import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { cli, expand, list, readJson } from './adapt-common.js';

const FUNCTIONS = ['trigger', 'escalate', 'reveal', 'twist', 'romance', 'payoff', 'setup', 'breather', 'filler'];
const KEEPS = ['core', 'merge', 'montage', 'cut'];
const USAGE = `L1 节拍卡合并：把 Agent 分卷写好的节拍卡合并写回 chapters.json。
分卷写、分批合并，避免一次性写 100+ 章的 JSON 出错；chapter-index.js 重跑时已填字段会保留。

卡片文件（adaptation/cards/*.json）是一个数组：
  [{ "ch": 章号, "summary": "一句话", "function": "…", "keep": "…", "emotion": 1-5, "hook_strength": 1-5,
     "beats": ["节拍", …], "info_changes": ["信息差变化", …], "props": ["道具", …] }]
  function ∈ ${FUNCTIONS.join('/')}
  keep     ∈ ${KEEPS.join('/')}

用法：node scripts/merge-cards.js adaptation/chapters.json adaptation/cards/`;

const { positionals: [chaptersPath, cardsDir] } = cli(USAGE, {}, { required: 2 });
const data = readJson(chaptersPath);
const byNumber = new Map(data.chapters.map((c) => [c.ch, c]));
const inRange = (n) => n >= 1 && n <= 5;
const bad = [];
let merged = 0;
for (const file of expand(cardsDir, /\.json$/i)) {
  for (const { ch, summary, function: fn, keep, emotion, hook_strength, beats, info_changes, props } of readJson(file)) {
    const where = `${basename(file)}: Ch${ch}`;
    const chapter = byNumber.get(ch);
    if (!chapter) { bad.push(`${where} 不存在`); continue; }
    if (!FUNCTIONS.includes(fn) || !KEEPS.includes(keep)) bad.push(`${where} function/keep 非法 ${fn}/${keep}`);
    if (!inRange(emotion) || !inRange(hook_strength)) bad.push(`${where} 情绪/钩子强度应为 1–5`);
    Object.assign(chapter, { summary, function: fn, keep, emotion, hook_strength, beats, info_changes, props });
    merged++;
  }
}
const missing = data.chapters.filter((c) => !c.summary).map((c) => c.ch);
writeFileSync(chaptersPath, JSON.stringify(data, null, 2));
console.log(`已合并 ${merged} 张；未填：${missing.length ? list(missing) : '无'}`);
if (bad.length) {
  console.log(bad.map((b) => `❌ ${b}`).join('\n'));
  process.exit(1);
}
