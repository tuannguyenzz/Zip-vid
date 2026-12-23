import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cli, formatRanges, list, parseRanges, percent, readJson, two, writeText } from './adapt-common.js';

const USAGE = `L3 集数预算：按"章节数 × 卷的角色权重"把总集数分给每一卷（最大余数法取整），
检查付费墙、中点、至暗时刻、高潮是否落在规定区间，输出 budget.json 和 budget.md。

arcs.json 格式见 templates/adaptation/arcs.example.json：
  total_episodes  目标集数；max_episodes 上限（默认 60）；free_episodes 免费集数
  cut_chapters    不进正剧的章节（例 "132-137"）
  fixed           {"卷名": 集数} 手动钉死某卷集数，其余自动重分
  arcs[]          {"name", "chapters": "1-18", "role": opening|build|midpoint|sweet|crisis|climax|resolution, "weight"(可选覆盖)}

用法：node scripts/episode-budget.js adaptation/arcs.json [--chapters adaptation/chapters.json]`;

const WEIGHTS = { opening: 1.25, build: 1, midpoint: 1.25, sweet: 0.8, crisis: 1.25, climax: 1.2, resolution: 1 };
const ROLE_CN = { opening: '开局', build: '推进', midpoint: '中点', sweet: '甜宠/喘息', crisis: '危机', climax: '高潮', resolution: '收尾' };
// 角色所在卷的"结尾集"应落在全剧的哪个比例区间
const ZONES = {
  midpoint: [0.42, 0.60, '中点大反转应在 45–55% 附近'],
  crisis: [0.65, 0.88, '至暗时刻应在 70–83% 附近'],
  climax: [0.80, 0.97, '高潮应在 83–95% 附近'],
};

/** 返回 Map(卷名 -> 集数) */
function allocate(arcs, total, fixed) {
  const freeTotal = total - Object.values(fixed).reduce((a, b) => a + b, 0);
  const pool = arcs.filter((a) => !(a.name in fixed)).map((a) => ({ ...a, score: a.chapters.length * a.weight }));
  const sum = pool.reduce((s, a) => s + a.score, 0) || 1;
  for (const a of pool) {
    a.raw = (a.score / sum) * freeTotal;
    a.episodes = Math.max(1, Math.trunc(a.raw));
  }
  let rest = freeTotal - pool.reduce((s, a) => s + a.episodes, 0);
  const remainder = (a) => a.raw - Math.trunc(a.raw);
  for (const a of [...pool].sort((x, y) => remainder(y) - remainder(x))) {
    if (rest <= 0) break;
    a.episodes++;
    rest--;
  }
  for (; rest < 0; rest++) { // 每卷至少 1 集导致超额时，从压缩比最低的卷扣
    const shrinkable = pool.filter((a) => a.episodes > 1);
    if (!shrinkable.length) throw new Error('集数不够每卷 1 集：调高 total_episodes 或减少 fixed');
    const density = (a) => a.chapters.length / a.episodes;
    shrinkable.reduce((best, a) => (density(a) < density(best) ? a : best)).episodes--;
  }
  return new Map([...pool.map((a) => [a.name, a.episodes]), ...Object.entries(fixed)]);
}

const { values, positionals: [configPath] } = cli(USAGE, { chapters: { type: 'string' } });
const config = readJson(configPath);
const total = Number(config.total_episodes ?? 60);
const cap = Number(config.max_episodes ?? 60);
const free = Number(config.free_episodes ?? 10);
const removed = new Set(parseRanges(config.cut_chapters));
const fixed = config.fixed ?? {};
const [errors, warnings] = [[], []];

const arcs = config.arcs.map(({ name, chapters, role = 'build', weight }) => {
  if (!(role in WEIGHTS)) errors.push(`卷「${name}」role=${role} 不认识（可选：${Object.keys(WEIGHTS).join(', ')}）`);
  return { name, role, chapters: parseRanges(chapters).filter((c) => !removed.has(c)), weight: Number(weight ?? WEIGHTS[role] ?? 1) };
});
if (total > cap) errors.push(`total_episodes=${total} 超过上限 ${cap}`);
const unknown = Object.keys(fixed).filter((name) => !arcs.some((a) => a.name === name)).sort();
if (unknown.length) errors.push(`fixed 里的卷名不存在：${list(unknown)}`);

const covered = arcs.flatMap((a) => a.chapters);
const duplicated = covered.filter((c, i) => covered.indexOf(c) !== i);
if (duplicated.length) errors.push(`章节被多个卷重复包含：${formatRanges(duplicated)}`);
if (values.chapters) {
  const lost = readJson(values.chapters).chapters.map((c) => c.ch).filter((c) => !covered.includes(c) && !removed.has(c));
  if (lost.length) errors.push(`这些章节既不在任何卷里、也不在 cut_chapters：${formatRanges(lost)}`);
}
let allocation;
try { if (!errors.length) allocation = allocate(arcs, total, fixed); } catch (error) { errors.push(error.message); }
if (errors.length) {
  console.log(errors.map((e) => `❌ ${e}`).join('\n'));
  process.exit(1);
}

const overall = covered.length / total;
let next = 1;
const rows = arcs.map(({ name, role, chapters }) => {
  const episodes = allocation.get(name);
  const [first, last] = [next, next + episodes - 1];
  next += episodes;
  const density = chapters.length / episodes;
  if (density > 3.5) warnings.push(`「${name}」压缩比 ${density.toFixed(1)}：超压缩，先砍支线/整段蒙太奇`);
  else if (density < 1) warnings.push(`「${name}」压缩比 ${density.toFixed(1)}：一章拆多集，注意注水`);
  const zone = ZONES[role];
  if (zone && !(zone[0] <= last / total && last / total <= zone[1])) {
    warnings.push(`「${name}」结束于 E${last}（${percent(last / total)}）：${zone[2]}`);
  }
  return {
    name, role, chapters: formatRanges(chapters), n_chapters: chapters.length, episodes,
    range: `E${two(first)}–E${two(last)}`, first, last, ratio: Number(density.toFixed(2)),
  };
});
const opening = rows.find((r) => r.role === 'opening');
if (opening && Math.abs(opening.last - free) > 2) {
  warnings.push(`开局卷结束于 E${opening.last}，付费墙在 E${free}：两者最好对齐（±2 集），让开局卷的大钩子当付费墙`);
}
if (overall > 3.5) warnings.push(`全书压缩比 ${overall.toFixed(1)}：建议增加 cut_chapters 或分两季`);

const beside = (name) => join(dirname(configPath), name);
writeFileSync(beside('budget.json'), JSON.stringify({
  total_episodes: total, chapters_in: covered.length, chapters_cut: formatRanges(removed),
  ratio: Number(overall.toFixed(2)), arcs: rows, warnings,
}, null, 2));
const md = [
  '# 集数预算（L3）', '',
  `- 目标 ${total} 集（上限 ${cap}）；进入正剧 ${covered.length} 章，删除 ${formatRanges(removed)}；全书压缩比 **${overall.toFixed(2)} 章/集**`,
  `- 付费墙：前 ${free} 集免费`, '',
  '| 卷 | 作用 | 章节 | 章数 | 集数 | 集号 | 章/集 |', '| :-- | :-- | :-- | --: | --: | :-- | --: |',
  ...rows.map((r) => `| ${r.name} | ${ROLE_CN[r.role]} | ${r.chapters} | ${r.n_chapters} | ${r.episodes} | ${r.range} | ${r.ratio} |`),
  '', '## 提醒', ...(warnings.length ? warnings.map((w) => `- ⚠ ${w}`) : ['- 无']),
  '', '想改某卷集数：在 arcs.json 的 `fixed` 里写 `{"卷名": 集数}`，再跑一遍。',
];
writeText(beside('budget.md'), md);
console.log(md.slice(2).join('\n'));
