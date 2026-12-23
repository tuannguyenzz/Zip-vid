import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { cli, cut, expand, formatRanges, parseRanges, readJson, readText, report, show, two, writeText } from './adapt-common.js';

const USAGE = `制作圣经校验：人物 / 造型 / 道具 / 场景 / 声线（adaptation/bible.json，格式见 templates/adaptation/bible.example.json）。

  node scripts/bible-check.js adaptation/bible.json
      校验字段完整性、ID 唯一、别名冲突、引用关系、集号区间。
  node scripts/bible-check.js adaptation/bible.json --scripts adaptation/scripts/
      再与剧本交叉核对（说话人、**出场人物**、**造型**、**核心道具**、场次地点），
      并生成 05_分集资产表.md（每集用到的资产 + 每个资产出现几集 → 生图优先级）。
  node scripts/bible-check.js adaptation/bible.json --export-h3 <目录>
      导出 h3-drama-kit 资产库骨架：cast.json / props.json / scenes.json / acting.json / voices.json
      + asset_prompts.md（每个资产的参考图生成提示词）。
退出码：有 ❌ 时为 1。`;

const REQUIRED = {
  lead: ['role', 'want', 'need', 'misbelief', 'contradiction', 'first_entrance',
    'voice_sheet.rhythm', 'voice_sheet.catchphrases', 'voice_sheet.never_says',
    'visual.face', 'visual.hair', 'visual.signature', 'wardrobe', 'voice_casting.timbre'],
  support: ['role', 'want', 'visual.signature', 'wardrobe', 'voice_casting.timbre'],
  guest: ['role', 'wardrobe'],
};
const SPEAKER = /^\*\*([^*【]+?)\*\*\s*$/;
const FIELD = /^\*\*(出场人物|造型|核心道具)\*\*\s*[:：]\s*(.+)$/;
const SCENE = /^###\s*场\s*(\d+)\s*[.．、:：]?\s*(.*)$/;
const CROWD = /们|群|众|路人|服务生|保安|宾客|crowd|guests/i;
const prefix = (title) => `Create a clean production reference image sheet for the live-action short drama "${title}". `
  + 'Use premium grounded live-action realism, natural skin and fabric texture with visible pores, physically '
  + 'plausible materials, and a neutral professional art-department presentation. This is a static reference sheet, '
  + 'not a video frame: no motion blur, no dialogue, no subtitles, no story action, no camera movement. '
  + 'Preserve the exact identity, age, proportions, wardrobe logic, spatial topology, material and state described '
  + 'below. Do not invent a logo, brand, readable text, readable number, signature, watermark or graphic interface. '
  + 'Leave documents, screens, labels and signs blank for post-production.';
const NEGATIVE = 'Negative constraints: no readable text, no random letters or numbers, no logos, no watermark, no subtitles, '
  + 'no duplicated limbs, no extra fingers, no mirrored geography, no identity drift, no age drift, no costume change, '
  + 'no glamour fashion styling, no film grain or cinematic colour grade on character sheets, no unexplained prop, no extra people.';

const get = (object, dotted) => dotted.split('.').reduce((o, key) => o?.[key], object);
const isEmpty = (v) => v == null || v === '' || (typeof v === 'object' && !Object.keys(v).length);
const normalize = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const splitItems = (s) => s.split(/[,，、;；]/).map((x) => x.trim()).filter(Boolean);
const joined = (...parts) => parts.filter(Boolean).join(', ');

function check(bible, errors, warnings) {
  const { characters = [], wardrobe = [], props = [], locations = [] } = bible;
  const [ids, owners] = [new Map(), new Map()];
  const registerId = (id, kind) => {
    if (!id) errors.push(`${kind} 缺 id`);
    else if (ids.has(id)) errors.push(`ID 重复：${id}（${ids.get(id)} 与 ${kind}）`);
    else ids.set(id, kind);
  };
  const registerNames = (names, owner) => {
    for (const name of names) {
      const key = normalize(name);
      if (!key) continue;
      if (owners.has(key) && owners.get(key) !== owner) errors.push(`名字/别名 "${name}" 同时属于 ${owners.get(key)} 和 ${owner}`);
      owners.set(key, owner);
    }
  };

  for (const c of characters) {
    registerId(c.id, `人物 ${c.name}`);
    const tier = c.tier ?? 'support';
    if (!Object.hasOwn(REQUIRED, tier)) { errors.push(`${c.id} tier=${show(tier)} 应为 lead/support/guest`); continue; }
    for (const field of REQUIRED[tier]) {
      if (isEmpty(get(c, field))) (tier === 'lead' ? errors : warnings).push(`${c.id} ${c.name}（${tier}）缺 ${field}`);
    }
    const phrases = get(c, 'voice_sheet.catchphrases')?.length ?? 0;
    if (phrases > 3) warnings.push(`${c.id} 口头禅 ${phrases} 条，建议 ≤3`);
    const signs = get(c, 'visual.signature')?.length ?? 0;
    if (tier === 'lead' && signs > 2) warnings.push(`${c.id} 标志性视觉符号 ${signs} 个，建议 1–2 个（太多观众记不住，AI 也锁不住）`);
    registerNames([c.name, ...(c.aliases ?? [])], c.id);
  }

  const characterIds = new Set(characters.map((c) => c.id).filter(Boolean));
  const wardrobeIds = new Set(wardrobe.map((w) => w.id));
  for (const w of wardrobe) {
    registerId(w.id, '造型');
    if (!characterIds.has(w.character)) errors.push(`造型 ${w.id} 的 character=${w.character} 不存在`);
    if (!w.look_en) errors.push(`造型 ${w.id} 缺 look_en（参考图上看得见的样子）`);
    if (w.variant_of && !wardrobeIds.has(w.variant_of)) errors.push(`造型 ${w.id} 的 variant_of=${w.variant_of} 不存在`);
    try { parseRanges(w.episodes); } catch { errors.push(`造型 ${w.id} episodes 格式不对：${w.episodes}`); }
  }
  for (const c of characters) {
    const own = c.wardrobe ?? [];
    for (const id of own) if (!wardrobeIds.has(id)) errors.push(`${c.id} 引用了不存在的造型 ${id}`);
    if (c.tier === 'lead' && own.length > 12) warnings.push(`${c.id} 有 ${own.length} 套造型：每套都是一张参考图，建议主角 6–10 套`);
  }
  for (const p of props) {
    registerId(p.id, `道具 ${p.name_cn}`);
    if (!p.look_en) errors.push(`道具 ${p.id} 缺 look_en`);
    if (p.owner && !characterIds.has(p.owner)) errors.push(`道具 ${p.id} owner=${p.owner} 不存在`);
    registerNames([p.name_cn, ...(p.aliases ?? [])], p.id);
    if (p.first_ep && p.payoff_ep && p.payoff_ep < p.first_ep) errors.push(`道具 ${p.id} 回收集早于首次出现`);
    if (p.owner && !p.position && /bracelet|ring|watch|cord/i.test(p.look_en ?? '')) {
      warnings.push(`道具 ${p.id} 是佩戴物，写上 position（哪只手/哪个位置），AI 最容易左右颠倒`);
    }
  }
  for (const l of locations) {
    registerId(l.id, `场景 ${l.name_cn}`);
    if (!l.look_en) errors.push(`场景 ${l.id} 缺 look_en`);
    if (!l.anchors_en) warnings.push(`场景 ${l.id} 缺 anchors_en（空间锚点在画面左/右）`);
    if (!l.light_en) warnings.push(`场景 ${l.id} 缺 light_en（单一主光源）`);
    registerNames([l.name_cn, ...(l.aliases ?? [])], l.id);
  }
  if (locations.length > 14) warnings.push(`场景资产 ${locations.length} 个，主场景建议 8–14 个`);
  return { owners, wardrobeIds };
}

/** 返回 { perEpisode: Map(集 -> {characters, wardrobe, props, locations}), usage: Map(资产 -> Set(集)), files } */
function crossCheck(bible, { owners, wardrobeIds }, paths, errors, warnings) {
  const characterIds = new Set((bible.characters ?? []).map((c) => c.id));
  const locations = bible.locations ?? [];
  const [usage, perEpisode, unknownProps] = [new Map(), new Map(), new Map()];
  const remember = (map, key, episode) => map.set(key, (map.get(key) ?? new Set()).add(episode));
  const files = paths.flatMap((p) => expand(p, /^E.*\.md$/i));
  for (const file of files) {
    const name = basename(file);
    const number = name.match(/E(\d+)/)?.[1];
    if (!number) continue;
    const episode = Number(number);
    const used = { characters: new Set(), wardrobe: new Set(), props: new Set(), locations: new Set() };
    const readField = (kind, item) => {
      if (kind === '造型') {
        const id = item.slice(item.indexOf('=') + 1).trim();
        if (wardrobeIds.has(id)) used.wardrobe.add(id);
        else errors.push(`${name}: 造型 "${item}" 不存在`);
        return;
      }
      const id = owners.get(normalize(item));
      if (kind === '出场人物') {
        if (characterIds.has(id)) used.characters.add(id);
        else if (!CROWD.test(item)) warnings.push(`${name}: 出场人物 "${item}" 不在圣经里（群演请写"宾客们"等）`);
      } else if (id?.startsWith('P')) used.props.add(id);
      else remember(unknownProps, item, episode);
    };
    for (const raw of readText(file).split('\n')) {
      const line = raw.trim();
      const [speaker, field, scene] = [line.match(SPEAKER), line.match(FIELD), line.match(SCENE)];
      if (speaker) {
        const who = speaker[1].replace(/\s*\((V\.O\.|O\.S\.|O\.C\.)\)\s*$/, '').trim();
        const id = owners.get(normalize(who));
        if (characterIds.has(id)) used.characters.add(id);
        else errors.push(`${name}: 说话人 **${who}** 不在圣经里`);
      } else if (field) {
        for (const item of splitItems(field[2])) readField(field[1], item);
      } else if (scene) {
        const heading = normalize(scene[2]);
        const hit = locations.find((l) => [l.name_cn, ...(l.aliases ?? [])].some((a) => a && heading.includes(normalize(a))));
        if (hit) used.locations.add(hit.id);
        else warnings.push(`${name}: 场次 "${cut(scene[2], 24)}" 匹配不到场景资产（在 locations.aliases 里补地点名）`);
      }
    }
    perEpisode.set(episode, used);
    for (const ids of Object.values(used)) for (const id of ids) remember(usage, id, episode);
  }
  for (const [item, episodes] of unknownProps) {
    warnings.push(`未登记道具 "${item}"（E${formatRanges(episodes)}）：关键道具补进 props，陈设可忽略`);
  }
  return { perEpisode, usage, files };
}

function writeBreakdown(bible, perEpisode, usage, out) {
  const { characters = [], wardrobe = [], props = [], locations = [] } = bible;
  const names = new Map([...characters.map((c) => [c.id, c.name]), ...[...wardrobe, ...props, ...locations].map((x) => [x.id, x.name_cn])]);
  const cell = (ids) => [...ids].sort().join('、');
  const byUse = [...usage].sort(([a, x], [b, y]) => y.size - x.size || (a < b ? -1 : 1));
  const unused = [...wardrobe, ...props, ...locations].map((x) => x.id).filter((id) => !usage.has(id)).sort();
  writeText(out, [
    `# 05 分集资产表 · ${bible.title ?? ''}`, '',
    '由 `bible-check.js --scripts` 生成。造型只统计剧本里写了 `**造型**` 行的场次。', '',
    '## 一、每集用到的资产', '', '| 集 | 人物 | 造型 | 道具 | 场景 |', '| :-- | :-- | :-- | :-- | :-- |',
    ...[...perEpisode].sort(([a], [b]) => a - b)
      .map(([ep, u]) => `| E${two(ep)} | ${cell(u.characters)} | ${cell(u.wardrobe)} | ${cell(u.props)} | ${cell(u.locations)} |`),
    '', '## 二、资产出现频次（生图优先级：出现集数越多越先做、越要锁死）', '',
    '| 资产 | 名称 | 出现集数 | 首次 | 集号 |', '| :-- | :-- | --: | :-- | :-- |',
    ...byUse.map(([id, eps]) => `| ${id} | ${names.get(id) ?? ''} | ${eps.size} | E${two(Math.min(...eps))} | ${formatRanges(eps)} |`),
    '', '## 三、圣经里登记了但剧本还没用到', '', unused.join('、') || '无',
  ]);
}

function exportH3(bible, dir) {
  mkdirSync(dir, { recursive: true });
  const title = bible.title ?? '';
  const characters = new Map((bible.characters ?? []).map((c) => [c.id, c]));
  const [cast, acting, props, scenes, voices] = [{}, {}, {}, {}, []];
  const prompts = [`# 资产参考图提示词 · ${title}`, ''];
  const addPrompt = (heading, layout, description) => prompts.push(
    `## ${heading}`, '```', prefix(title), '', layout, '', description, '', NEGATIVE, '```', '');

  for (const w of bible.wardrobe ?? []) {
    const c = characters.get(w.character) ?? {};
    const v = c.visual ?? {};
    const [name, look, age] = [c.name ?? '', w.look_en ?? '', v.age ?? ''];
    const [noun, pronoun] = { female: ['woman', 'her'], male: ['man', 'his'] }[c.gender] ?? ['person', 'their'];
    cast[w.id] = {
      name, name_cn: `${name}（${w.name_cn ?? ''}）`, kind: 'character',
      base_en: `the ${c.age ?? ''}-year-old ${noun} shown in {P}; ${pronoun} face, hair and build match {P} exactly; ${pronoun} skin is clean, smooth and evenly toned`,
      base_cn: `${age}，${v.face ?? ''}，${v.hair ?? ''}，${v.build ?? ''}；严格以 {P} 为准`,
      wear_en: look, wear_cn: w.look_cn ?? '',
      voice_en: get(c, 'voice_casting.en') || get(c, 'voice_casting.timbre') || '',
      aliases: c.aliases ?? [], episodes: w.episodes ?? '',
      _todo: '核对 base_en 与参考图一致；voice_id 有声线资产后再填',
    };
    addPrompt(`${w.id} ${name} · ${w.name_cn ?? ''}`,
      'Layout (three panels side by side on a flat neutral mid-grey studio backdrop with soft even light): LEFT, a large three-quarter close-up portrait of the face and shoulders, eyes with small natural catchlights; MIDDLE, a full-body front view with the head cropped out of frame at the top edge; RIGHT, a full-body back view. Same real person and identical wardrobe in all three panels. Plain and unstyled: no cinematic lighting, no colour grade.',
      `Character: ${name}, ${v.en || joined(age, v.build, v.face, v.hair, v.skin)}. Signature: ${(v.signature ?? []).join('; ')}. Wardrobe: ${look}. All characters are adults.`);
  }
  for (const [id, c] of characters) {
    const [a, voice, name] = [c.acting, c.voice_casting, c.name ?? id];
    if (!isEmpty(a)) {
      acting[name] = {
        ids: c.wardrobe ?? [], engine_cn: a.engine ?? '', body_en: a.body ?? '', eyes_en: a.eyes ?? '',
        tics: Object.fromEntries((a.tics ?? []).map((t, i) => [`t${i + 1}`, { en: t.en ?? '', cn: t.cn ?? '', trigger_cn: t.trigger ?? '' }])),
      };
    }
    if (!isEmpty(voice)) {
      voices.push({
        character: c.name ?? '', voice_id: `VOICE-${name.toUpperCase().replaceAll(' ', '')}-v1`,
        tier: voice.tier ?? 'prompt', status: 'candidate', age_anchor: voice.age_anchor ?? '',
        control_prompt: voice.en || joined(voice.timbre, voice.pitch, voice.pace, voice.accent),
        reference: voice.reference ?? '',
      });
    }
  }
  for (const p of bible.props ?? []) {
    const [name, look] = [p.name_cn ?? '', p.look_en ?? ''];
    props[p.id] = {
      name_cn: name, en: `the ${name} shown in {P}: ${look}`, cn: p.look_cn ?? '',
      match: (p.aliases ?? []).filter((a) => /^[A-Za-z]/.test(a)), position: p.position ?? '', states: p.states ?? [],
    };
    addPrompt(`${p.id} ${name}`,
      'Layout: 2x2 product-photo sheet on a neutral warm-grey surface with soft directional light from one side and a small contact shadow: hero three-quarter view, side view, top view, and a close detail; identical object, scale and wear in all four panels.',
      `Prop: ${look}. Screens, labels and documents are blank.`);
  }
  for (const l of bible.locations ?? []) {
    const [name, look, anchors, light] = [l.name_cn ?? '', l.look_en ?? '', l.anchors_en ?? '', l.light_en ?? ''];
    scenes[l.id] = {
      name: l.id, name_cn: name, en: `the ${name} shown in {P}: ${look}`,
      layout_en: `Layout, fixed in every shot: ${anchors}`, cn: l.look_cn ?? '', light_en: light,
    };
    addPrompt(`${l.id} ${name}`,
      'Layout: one single image, a high-angle three-quarter wide view of the empty location, camera high in one corner looking diagonally down at about 45 degrees; one single light source with one consistent shadow direction; no people. Every door, lamp, screen and curtain is shown in its state BEFORE any story action.',
      `Location: ${look}. Anchor: ${anchors}. Light: ${light}.`);
  }

  const dump = (name, note, data) => writeFileSync(join(dir, name), JSON.stringify({ _说明: note, ...data }, null, 1));
  dump('cast.json', '由 write-screenplay bible-check.js 导出的骨架：每个造型一个 ID、一张参考图。核对 _todo 后并入 h3-drama-kit 项目 library/。', cast);
  dump('props.json', '道具骨架。完整/损坏/带血是不同资产；屏幕标签留空。', props);
  dump('scenes.json', '场景骨架。白天/夜晚/雨天是不同资产；可变物体画动作之前。', scenes);
  dump('acting.json', '表演档案骨架。', acting);
  dump('voices.json', '声线候选：用户试听确认前一律 candidate。', { voices });
  writeText(join(dir, 'asset_prompts.md'), prompts);
  return `造型 ${Object.keys(cast).length} · 道具 ${Object.keys(props).length} · 场景 ${Object.keys(scenes).length} · 声线 ${voices.length}`;
}

const { values, positionals: [path, ...moreScripts] } = cli(USAGE, { scripts: { type: 'string' }, 'export-h3': { type: 'string' } });
const bible = readJson(path);
const [errors, warnings] = [[], []];
const known = check(bible, errors, warnings);
const { characters = [], wardrobe = [], props = [], locations = [] } = bible;
console.log(`圣经：人物 ${characters.length}（主角 ${characters.filter((c) => c.tier === 'lead').length}）· 造型 ${wardrobe.length} · `
  + `道具 ${props.length} · 场景 ${locations.length}`);
if (values.scripts) {
  const { perEpisode, usage, files } = crossCheck(bible, known, [values.scripts, ...moreScripts], errors, warnings);
  const out = join(dirname(path), '05_分集资产表.md');
  writeBreakdown(bible, perEpisode, usage, out);
  console.log(`剧本 ${files.length} 集 → ${out}`);
}
if (values['export-h3']) {
  console.log(`导出 h3 骨架：${exportH3(bible, values['export-h3'])} → ${values['export-h3']}（含 asset_prompts.md）`);
}
report(errors, warnings);
console.log(`${errors.length ? '❌' : '✅'} ❌ ${errors.length} / ⚠ ${warnings.length}`);
process.exit(errors.length ? 1 : 0);
