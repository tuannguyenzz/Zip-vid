import { dirname, join } from 'node:path';
import { cli, formatRanges, list, parseRanges, percent, readJson, report, show, two, wholeNumber, writeText } from './adapt-common.js';

const USAGE = `L4 分集大纲校验：检查 episodes.json 的集数上限、章节覆盖、开场回钩、集尾钩子
（类型轮换 / 强度阶梯 / 付费墙）、场次数量，并生成可读的 04_分集大纲.md。

格式见 templates/adaptation/episodes.example.json。
用法：node scripts/outline-check.js adaptation/episodes.json [--chapters adaptation/chapters.json] [--budget adaptation/budget.json]
  --mode adaptation|original   adaptation=长篇小说改编（核对来源章节）；original=原创/世界观设定集直出（免章节号核对）
  --max-scenes 4
退出码：有 ❌ 时为 1。`;

const HOOKS = {
  reveal: '揭示', threat: '危机迫近', choice: '抉择', reversal: '反转',
  almost: '情感临界', line: '金句', question: '悬问', arrival: '闯入', ending: '结局',
};
const LEVELS = { small: 1, mid: 2, big: 3 };
const LEVEL_CN = { small: '小', mid: '中', big: '大' };
const ORIGINAL_SOURCE = /^(orig|lore|unit|原创|设定)/i;

const { values, positionals: [path] } = cli(USAGE, {
  chapters: { type: 'string' }, budget: { type: 'string' },
  mode: { type: 'string', default: 'adaptation' }, 'max-scenes': { type: 'string', default: '4' },
}, { choices: { mode: ['adaptation', 'original'] } });
const maxScenes = wholeNumber('max-scenes', values['max-scenes']);
const config = readJson(path);
const original = values.mode === 'original' || ['original', 'lore'].includes(String(config.mode ?? '').toLowerCase());
const episodes = [...(config.episodes ?? [])].sort((a, b) => (a.ep ?? 0) - (b.ep ?? 0));
const cap = Number(config.max_episodes ?? 60);
const paywall = config.paywall_after;
const [errors, warnings] = [[], []];
const label = (e) => (Number.isInteger(e.ep) ? `E${two(e.ep)}` : 'E??');
/** 原创模式下 source 可以是文字说明，不是章节号 */
const sourceOf = (e) => (original && ORIGINAL_SOURCE.test(String(e.source ?? '').trim()) ? [] : parseRanges(e.source));

// 集号
if (episodes.length > cap) errors.push(`共 ${episodes.length} 集，超过上限 ${cap}`);
if (episodes.some((e, i) => e.ep !== i + 1)) {
  const numbers = episodes.map((e) => e.ep ?? 'None');
  errors.push(`集号不连续或有重复：${list(numbers.slice(0, 10))}${numbers.length > 10 ? '…' : ''}`);
}

// 章节覆盖
const removed = new Set();
for (const c of config.cut ?? []) {
  if (!c.reason) errors.push(`cut ${c.chapters} 没写删除理由`);
  parseRanges(c.chapters).forEach((n) => removed.add(n));
}
const used = new Map();
let lastMax = 0;
for (const e of episodes) {
  const source = sourceOf(e);
  if (!source.length) {
    if (!original) errors.push(`${label(e)} 没写来源章节 source（原创/设定集模式请加 --mode original 或在 JSON 顶层设 "mode": "original"）`);
    continue;
  }
  source.forEach((n) => used.set(n, (used.get(n) ?? 0) + 1));
  if (source[0] < lastMax - 3 && !e.chapters_note) {
    warnings.push(`${label(e)} 来源 Ch${formatRanges(source)} 比前面的集早 >3 章（倒叙/前移请在 chapters_note 说明）`);
  }
  lastMax = Math.max(lastMax, source.at(-1));
  const bad = source.filter((n) => removed.has(n));
  if (bad.length) errors.push(`${label(e)} 用到了已删除的章节 Ch${formatRanges(bad)}`);
}
if (values.chapters) {
  const lost = readJson(values.chapters).chapters.map((c) => c.ch).filter((n) => !used.has(n) && !removed.has(n));
  if (lost.length) errors.push(`这些章节没被任何一集覆盖、也不在 cut：Ch${formatRanges(lost)}`);
}
const spread = [...used].filter(([, n]) => n > 2).map(([ch]) => ch);
if (spread.length) warnings.push(`这些章节被 3 集以上引用（可能拆得太碎）：Ch${formatRanges(spread)}`);

// 逐集字段与钩子
const types = [];
let sinceBig = 0;
episodes.forEach((e, i) => {
  const tag = label(e);
  const next = episodes[i + 1];
  for (const key of ['title', 'goal', 'turn']) if (!e[key]) errors.push(`${tag} 缺 ${key}`);
  if (i > 0 && !e.open_payoff) errors.push(`${tag} 缺 open_payoff（前 10 秒怎么接住上一集的钩子）`);
  const sceneCount = e.scenes?.length ?? 0;
  if (!sceneCount) errors.push(`${tag} 没有场次`);
  else if (sceneCount > maxScenes) warnings.push(`${tag} 有 ${sceneCount} 场，2 分钟的戏建议 ≤${maxScenes} 场`);

  const { type, level, text } = e.end_hook ?? {};
  if (!Object.hasOwn(HOOKS, type)) errors.push(`${tag} end_hook.type=${show(type)} 不在 ${list(Object.keys(HOOKS))}`);
  if (!Object.hasOwn(LEVELS, level)) errors.push(`${tag} end_hook.level=${show(level)} 应为 small/mid/big`);
  if ([...(text ?? '').trim()].length < 8) errors.push(`${tag} end_hook.text 太短：要写成具体画面或台词`);
  if (type === 'ending' && next) errors.push(`${tag} 不是最后一集，不能用 ending 钩子`);
  if (type && types.at(-1) === type && types.at(-2) === type) errors.push(`${tag} 钩子类型 ${type} 已连续 3 集，换一种`);
  types.push(type);
  sinceBig = level === 'big' ? 0 : sinceBig + 1;
  if (sinceBig >= 10) {
    warnings.push(`${tag} 已连续 10 集没有 big 钩子`);
    sinceBig = 0;
  }
  if (paywall && e.ep === paywall && level !== 'big') errors.push(`${tag} 是付费墙（paywall_after=${paywall}），集尾钩子必须是 big`);
  if (next && e.arc && next.arc && next.arc !== e.arc && (LEVELS[level] ?? 0) < 2) {
    warnings.push(`${tag} 是「${e.arc}」的最后一集，钩子建议 ≥ mid`);
  }
  if (!('info_state' in e)) warnings.push(`${tag} 没写 info_state（信息差状态），戏剧反讽类故事必填`);
});

const typeCount = new Map();
for (const type of types) if (Object.hasOwn(HOOKS, type)) typeCount.set(type, (typeCount.get(type) ?? 0) + 1);
const ranking = [...typeCount].sort((a, b) => b[1] - a[1]);
if (episodes.length >= 20) {
  const unused = Object.keys(HOOKS).filter((k) => k !== 'ending' && !typeCount.has(k));
  if (unused.length) warnings.push(`全剧没用过这些钩子类型：${unused.join(', ')}`);
  if (ranking.length && ranking[0][1] / episodes.length > 0.35) {
    warnings.push(`钩子类型 ${ranking[0][0]} 占 ${percent(ranking[0][1] / episodes.length)}，太单一`);
  }
}
if (values.budget) {
  for (const arc of readJson(values.budget).arcs) {
    const written = episodes.filter((e) => e.arc === arc.name).length;
    if (written && written !== arc.episodes) warnings.push(`「${arc.name}」预算 ${arc.episodes} 集，大纲写了 ${written} 集`);
  }
}

const md = [
  `# 04 分集大纲（L4）· ${config.title ?? ''}`, '',
  `- 共 ${episodes.length} 集（上限 ${cap}）；删除章节：${formatRanges(removed)}${paywall ? `；付费墙：E${paywall}` : ''}`,
  `- 钩子分布：${ranking.map(([k, n]) => `${HOOKS[k]} ${n}`).join('、')}`, '',
];
let arc = null;
for (const e of episodes) {
  if ((e.arc ?? null) !== arc) {
    arc = e.arc ?? null;
    md.push(`## ${arc}`, '');
  }
  const hook = e.end_hook ?? {};
  md.push(`### ${label(e)} ${e.title ?? ''}　〔Ch${formatRanges(sourceOf(e))}〕${paywall && e.ep === paywall ? '　💰付费墙' : ''}`);
  if (e.open_payoff) md.push(`- **回钩**：${e.open_payoff}`);
  md.push(`- **目标**：${e.goal ?? ''}`, `- **转折**：${e.turn ?? ''}`);
  (e.scenes ?? []).forEach((s, i) => md.push(`- 场${two(i + 1)} ${s.place ?? ''}：${s.summary ?? ''}`));
  md.push(`- **集尾钩子**〔${HOOKS[hook.type] ?? hook.type ?? '未填'}·${LEVEL_CN[hook.level] ?? hook.level ?? '未填'}〕${hook.text ?? ''}`);
  if (e.info_state) md.push(`- 信息差：${e.info_state}`);
  md.push('');
}
md.push('## 校验结果', '', ...errors.map((x) => `- ❌ ${x}`), ...warnings.map((x) => `- ⚠ ${x}`));
if (!errors.length && !warnings.length) md.push('- ✅ 全部通过');
const out = join(dirname(path), '04_分集大纲.md');
writeText(out, md);

report(errors, warnings);
console.log(`${errors.length ? '❌' : '✅'} ${episodes.length} 集，❌ ${errors.length} / ⚠ ${warnings.length} → ${out}`);
process.exit(errors.length ? 1 : 0);
