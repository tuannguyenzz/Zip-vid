// Mechanical intake guards for a multi-episode screenplay source.
//
// This tool deliberately does not interpret story content. It records exact byte spans once, verifies them
// before every read, exposes one episode at a time, and atomically merges agent-authored episode-map records
// in small batches. The episode map remains the completion truth; a progress checkpoint is only a derived cache.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const USAGE = `Byte-accurate multi-episode screenplay intake guard

node episode-intake.js index <source> --out <index.json> [--source-ref <path>]
node episode-intake.js manual-index <source> <boundaries.jsonl> --out <index.json> [--source-ref <path>]
node episode-intake.js verify <index.json> <source>
node episode-intake.js slice <index.json> <source> <EP001> --out <file>
node episode-intake.js progress <index.json> <source> <episode-map.jsonl> --batch-size <n> [--checkpoint <file>]
node episode-intake.js merge <index.json> <source> <batch.jsonl> <episode-map.jsonl> --out <file> --batch-size <n> [--checkpoint <file>]
node episode-intake.js check-map <episode-map.jsonl> [--novel-index <_index.json>]`;

const SCHEMA_VERSION = '1.0.0';
const NUMERAL = '零〇一二三四五六七八九十百千两';
const SEP = '(?:——|[·：:–—-])';
const TAIL = `(?:[ \\t　]*${SEP}(?:[ \\t　]*\\S[^\\n]*)?|[ \\t　]+\\S[^\\n]*)?`;
const EN_SEP = '(?:——|[·：:–—-]|\\.(?=[ \\t　]|$))';
const EN_TAIL = `(?:[ \\t　]*${EN_SEP}(?:[ \\t　]*\\S[^\\n]*)?|[ \\t　]+\\S[^\\n]*)?`;
const CHINESE_HEADING = new RegExp(`^[ \\t　]*(?:#{1,6}[ \\t　]+)?第\\s*([0-9]+|[${NUMERAL}]+)\\s*集${TAIL}[ \\t　]*$`);
const EP_HEADING = new RegExp('^[ \\t　]*(?:#{1,6}[ \\t　]+)?(?:EPISODE|EP)[ \\t　]*([0-9]+)(?![0-9])'
  + `(?![ \\t　]*${SEP}?[ \\t　]*SC[0-9])`
  + `(?![ \\t　]*[-–—][ \\t　]*(?:(?:EPISODE|EP)[ \\t　]*)?[0-9]+)${EN_TAIL}[ \\t　]*$`, 'i');
const EPISODE_ID = /^EP([0-9]{3}|[1-9][0-9]{3,})$/;
const MAX_HEADING_LENGTH = 80;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;

const TEXT_KEYS = ['title', 'goal', 'hook', 'conflict', 'turn', 'climax', 'ending_hook', 'handoff_state'];
const LIST_KEYS = ['setup_payoff', 'locations', 'characters'];
const CORE_KEYS = ['episode_id', ...TEXT_KEYS, ...LIST_KEYS];
const PLACEHOLDER = '__FILL__';
const SPAN_KEYS = ['source_chapters', 'chapter_range', 'source_chapter_span', 'source_span'];
// A chapter number in Arabic or Chinese numerals, with its optional markers:
// `第三章`, `ch-001`, `Ch 7`, or a bare `12` in a plain list such as `3, 4, 5`.
// \b only knows ASCII, so Chinese text needs explicit word boundaries.
const START = '(?<![\\p{L}\\p{N}_])';
const END = '(?![\\p{L}\\p{N}_])';
const CHAPTER = `(\\d+|[${NUMERAL}]+)`;
const CHAPTER_RANGE = new RegExp(`(?:ch[-\\s]?|第)?\\s*${CHAPTER}\\s*章?\\s*(?:\\.\\.|[-–—~～至到]|${START}to${END})\\s*(?:ch[-\\s]?|第)?\\s*${CHAPTER}\\s*章?`, 'giu');
// A number with no chapter marker next to it -- 「2024年版」 -- is not a chapter.
const MARKED_CHAPTER = new RegExp(`第\\s*${CHAPTER}\\s*章|${START}ch[-\\s]?(\\d+)|(?<![第\\d${NUMERAL}])${CHAPTER}\\s*章`, 'giu');
const PLAIN_CHAPTER_LIST = /^[\d\s,，、;；.\-–—~～至到]+$/;
const MAX_RANGE_EXPANSION = 1000;

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = Number.isSafeInteger;
const unique = (items) => [...new Set(items)];
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const repr = (v) => (v == null ? 'None' : typeof v === 'string' ? `'${v}'` : JSON.stringify(v));

/** 一 / 十五 / 两百零三 / 两零八 / 一千零十五 / 15 -> number, or null if malformed. */
function parseNumeral(text) {
  if (/^[0-9]+$/.test(text)) return Number(text);
  const digit = (c) => (c === '〇' ? 0 : c === '两' ? 2 : '零一二三四五六七八九'.indexOf(c));
  const units = { 十: 10, 百: 100, 千: 1000 };
  const chars = [...text];
  if (!chars.length || chars.some((c) => digit(c) < 0 && !units[c])) return null;
  if (chars.every((c) => digit(c) >= 0)) return chars.slice(1).includes('两') ? null : Number(chars.map(digit).join(''));

  let [total, previous, pending, sawZero] = [0, null, null, false];
  for (const [i, c] of chars.entries()) {
    const weight = units[c];
    if (!weight) {
      if (digit(c) === 0) {
        if (previous === null || pending !== null || sawZero) return null;
        sawZero = true;
      } else {
        if (pending !== null) return null;
        pending = digit(c);
      }
      continue;
    }
    if (pending === null) {
      if (c !== '十' || !((i === 0 && !sawZero) || (sawZero && previous >= 1000))) return null;
      pending = 1;
    }
    if (previous !== null && (weight >= previous || (previous > weight * 10) !== sawZero)) return null;
    total += pending * weight;
    [previous, pending, sawZero] = [weight, null, false];
  }
  if (pending === null) return sawZero ? null : total;
  return (previous > 10) === sawZero ? total + pending : null;
}

/** Strict UTF-8; keeps a BOM so that byte offsets stay honest. */
const decode = (bytes) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
const isBlank = (bytes) => bytes.every((b) => b === 32 || (b >= 9 && b <= 13));

/** Split on \n, \r\n and \r, keeping the line endings. */
function splitLines(bytes) {
  const lines = [];
  let start = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 10 || (bytes[i] === 13 && bytes[i + 1] !== 10)) {
      lines.push(bytes.subarray(start, i + 1));
      start = i + 1;
    }
  }
  if (start < bytes.length) lines.push(bytes.subarray(start));
  return lines;
}

function lineTable(bytes) {
  decode(bytes);
  const lines = splitLines(bytes);
  const offsets = [0];
  for (const line of lines) offsets.push(offsets.at(-1) + line.length);
  return { lines, offsets };
}

const lineText = (bytes) => decode(bytes).replace(/^\uFEFF/, '').replace(/[\r\n]+$/, '');

function fenceOpen(text) {
  const match = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  return match && !(match[1][0] === '`' && match[2].includes('`')) ? match[1] : null;
}

function fenceCloses(text, fence) {
  const marker = text.match(/^ {0,3}([`~]+)[ \t]*$/)?.[1];
  return marker !== undefined && marker.length >= fence.length && marker === fence[0].repeat(marker.length);
}

function headingNumber(raw) {
  const text = raw.replace(HTML_COMMENT, '');
  if (text.includes('<!--') || [...text.trim()].length > MAX_HEADING_LENGTH) return null;
  const match = text.match(CHINESE_HEADING) ?? text.match(EP_HEADING);
  return (match && parseNumeral(match[1])) || null;
}

const episodeId = (number) => `EP${String(number).padStart(3, '0')}`;

/** Number of a well-formed, positive episode id, else null. */
const idNumber = (id) => (typeof id === 'string' && Number(id.match(EPISODE_ID)?.[1])) || null;

function portableRef(value) {
  const bad = typeof value !== 'string' || value.includes('\\') || value.includes('://') || /^[A-Za-z]:/.test(value)
    || value.split('/').some((part) => ['', '.', '..'].includes(part));
  if (bad) throw new Error('source_ref must be a portable project-relative path');
  return value;
}

function structuralProblems(episodes, data, manual = false) {
  const problems = [];
  const numbers = [];
  let previousEnd = 0;
  episodes.forEach((row, i) => {
    const position = i + 1;
    if (!isObject(row)) { problems.push(`episode row ${position} is not an object`); return; }
    const { episode_id: id, byte_start: start, byte_end: end } = row;
    const number = idNumber(id);
    if (!number) { problems.push(`episode row ${position} has an invalid episode_id`); return; }
    numbers.push(number);
    if (row.source_number !== number) problems.push(`${id} source_number does not match episode_id`);
    if ('line_start' in row || 'line_end' in row) {
      const valid = isInt(row.line_start) && isInt(row.line_end) && row.line_start >= 1 && row.line_start <= row.line_end;
      if (!valid) problems.push(`${id} line span does not match its byte span`);
    }
    if (!validSpan(start, end, data)) { problems.push(`episode row ${position} has an invalid byte span`); return; }
    if ('byte_length' in row && row.byte_length !== end - start) problems.push(`${id} byte_length does not match its byte span`);
    if (start < previousEnd) problems.push(`episode row ${position} overlaps or is out of source order`);
    previousEnd = Math.max(previousEnd, end);
    const body = data.subarray(start, end);
    const heading = splitLines(body)[0];
    // With a recognised heading the episode needs something below it.
    const skip = !manual && headingOfBytes(heading) ? heading.length : 0;
    if (isBlank(body.subarray(skip))) problems.push(`empty episode: ${id}`);
  });
  const duplicates = unique(numbers.filter((n, i) => numbers.indexOf(n) !== i));
  if (duplicates.length) problems.push(`duplicate episode numbers: ${duplicates.join(', ')}`);
  if (!numbers.length) problems.push('no episode headings found');
  else if (numbers.some((n, i) => i > 0 && n < numbers[i - 1])) problems.push('episode numbers are out of source order');
  return problems;
}

const validSpan = (start, end, data) => isInt(start) && isInt(end) && start >= 0 && start < end && end <= data.length;

function headingOfBytes(line) {
  try { return headingNumber(lineText(line)); } catch { return null; }
}

function lineNumber(offsets, byteOffset, { end = false } = {}) {
  const index = offsets.indexOf(byteOffset);
  if (index < 0) throw new Error(`byte offset ${byteOffset} is not a line boundary`);
  return end ? index : index + 1;
}

const span = (offsets, start, end) => ({
  line_start: lineNumber(offsets, start), line_end: lineNumber(offsets, end, { end: true }),
  byte_start: start, byte_end: end, byte_length: end - start,
});

/** Locate meaningful source bytes outside episode spans without copying them. */
function unmappedSpans(episodes, data, offsets) {
  const spans = [];
  let cursor = 0;
  const gap = (end) => { if (end > cursor && !isBlank(data.subarray(cursor, end))) spans.push(span(offsets, cursor, end)); };
  for (const row of episodes) {
    if (!isObject(row) || !isInt(row.byte_start) || !isInt(row.byte_end)) continue;
    gap(row.byte_start);
    cursor = Math.max(cursor, row.byte_end);
  }
  gap(data.length);
  return spans;
}

/** Bind episode boundaries to exact source bytes. */
function makeIndex(source, sourceRef, data, offsets, boundaries, manual) {
  const episodes = boundaries.map(({ id, start, end }) => ({ episode_id: id, source_number: idNumber(id), ...span(offsets, start, end) }));
  return {
    schema_version: SCHEMA_VERSION,
    record_type: 'episode_intake_index',
    ...(manual && { boundary_mode: 'manual' }),
    source_name: basename(source),
    source_ref: portableRef(sourceRef ?? basename(source)),
    source_byte_length: data.length,
    episode_count: episodes.length,
    episodes,
    unmapped_spans: unmappedSpans(episodes, data, offsets),
    problems: structuralProblems(episodes, data, manual),
  };
}

function buildIndex(source, sourceRef) {
  const data = readFileSync(source);
  const { lines, offsets } = lineTable(data);
  const headings = [];
  let [inComment, fence] = [false, null];
  lines.forEach((line, i) => {
    let text = lineText(line);
    if (fence) {
      if (fenceCloses(text, fence)) fence = null;
      return;
    }
    if (inComment) {
      const close = text.indexOf('-->');
      if (close < 0) return;
      text = text.slice(close + 3);
      inComment = false;
    }
    const visible = text.replace(HTML_COMMENT, '');
    fence = fenceOpen(text) ?? fenceOpen(visible);
    if (fence) return;
    if (visible.includes('<!--')) { inComment = true; return; }
    const number = headingNumber(visible);
    if (number) headings.push({ id: episodeId(number), line: i });
  });
  const boundaries = headings.map(({ id, line }, i) => ({ id, start: offsets[line], end: offsets[headings[i + 1]?.line ?? lines.length] }));
  return makeIndex(source, sourceRef, data, offsets, boundaries, false);
}

/** The escape hatch for nonstandard headings: the agent chooses one-based line starts, we bind them to bytes. */
function buildManualIndex(source, boundariesPath, sourceRef) {
  const data = readFileSync(source);
  const { lines, offsets } = lineTable(data);
  const rows = readJsonl(boundariesPath);
  if (!rows.length) throw new Error('boundaries JSONL must contain at least one episode');
  const seen = new Set();
  rows.forEach(({ episode_id: id, line_start: start, line_end: end }, i) => {
    if (!idNumber(id)) throw new Error(`boundary ${i + 1} has an invalid episode_id`);
    if (seen.has(id)) throw new Error(`boundaries contain duplicate episode_id ${id}`);
    seen.add(id);
    if (!isInt(start)) throw new Error(`${id} line_start must be an integer`);
    if (end != null && !isInt(end)) throw new Error(`${id} line_end must be an integer`);
  });
  const boundaries = rows.map(({ episode_id: id, line_start: start, line_end: explicitEnd }, i) => {
    if (start < 1 || start > lines.length) throw new Error(`${id} line_start is outside the source`);
    const nextStart = rows[i + 1]?.line_start;
    if (nextStart <= start) throw new Error('boundary line_start values must be strictly increasing');
    const end = explicitEnd ?? (nextStart === undefined ? lines.length : nextStart - 1);
    if (end < start || end > lines.length) throw new Error(`${id} line_end is outside its source span`);
    if (end >= nextStart) throw new Error(`${id} line_end overlaps the next episode`);
    return { id, start: offsets[start - 1], end: offsets[end] };
  });
  return makeIndex(source, sourceRef, data, offsets, boundaries, true);
}

/** JSON with sorted keys, so equal records always give equal bytes. */
function canonical(value) {
  return JSON.stringify(value, (_, v) => (isObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
}

function atomicWrite(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  try {
    const handle = openSync(temporary, 'wx');
    try {
      writeFileSync(handle, content);
      fsyncSync(handle);
    } finally { closeSync(handle); }
    renameSync(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}

const writeJson = (path, document) => atomicWrite(path, `${canonical(document)}\n`);

function readJsonl(path, { absentOk = false } = {}) {
  if (absentOk && !existsSync(path)) return [];
  const records = [];
  splitLines(readFileSync(path)).forEach((raw, i) => {
    let record;
    try {
      const text = decode(raw).replace(i === 0 ? /^\uFEFF/ : /$^/, '');
      if (!text.trim()) return;
      record = JSON.parse(text);
    } catch (error) { throw new Error(`${path}: invalid JSONL line ${i + 1}: ${error.message}`); }
    if (!isObject(record)) throw new Error(`${path}: JSONL line ${i + 1} is not an object`);
    records.push(record);
  });
  return records;
}

function loadIndex(path) {
  const document = JSON.parse(decode(readFileSync(path)));
  if (!isObject(document) || !Array.isArray(document.episodes)) throw new Error('index must be a JSON object containing an episodes list');
  return document;
}

function verifyIndex(indexPath, sourcePath) {
  let [document, data, offsets] = [];
  try {
    document = loadIndex(indexPath);
    data = readFileSync(sourcePath);
    ({ offsets } = lineTable(data));
  } catch (error) { return { verified: false, problems: [error.message] }; }

  const problems = [];
  const { episodes, boundary_mode: mode } = document;
  if (document.schema_version !== SCHEMA_VERSION) problems.push('unsupported schema_version');
  if (document.record_type !== 'episode_intake_index') problems.push('record_type is not episode_intake_index');
  if (mode != null && mode !== 'heading' && mode !== 'manual') problems.push('unsupported boundary_mode');
  if (document.source_byte_length !== data.length) problems.push('source_byte_length does not match');
  try { portableRef(document.source_ref); } catch (error) { problems.push(error.message); }
  if (document.episode_count !== episodes.length) problems.push('episode_count does not match episodes');

  let previousEnd = -1;
  episodes.forEach((row, i) => {
    if (!isObject(row)) { problems.push(`episode row ${i + 1} is not an object`); return; }
    const { episode_id: id = `row ${i + 1}`, byte_start: start, byte_end: end } = row;
    if (!validSpan(start, end, data)) { problems.push(`${id} has an invalid byte span`); return; }
    if (start < previousEnd) problems.push(`${id} overlaps or is out of source order`);
    previousEnd = end;
    try {
      const expected = span(offsets, start, end);
      if (row.line_start !== expected.line_start || row.line_end !== expected.line_end) problems.push(`${id} line span does not match its byte span`);
    } catch (error) { problems.push(`${id}: ${error.message}`); }
    if (row.byte_length !== end - start) problems.push(`${id} byte_length does not match its byte span`);
  });
  problems.push(...structuralProblems(episodes, data, mode === 'manual'));
  if (!problems.some((p) => p.includes('byte span') || p.includes('overlaps'))) {
    try {
      if (canonical(document.unmapped_spans) !== canonical(unmappedSpans(episodes, data, offsets))) {
        problems.push('unmapped_spans do not match bytes outside episode spans');
      }
    } catch { problems.push('unmapped spans cannot be located in the current source'); }
  }
  return { verified: !problems.length, problems: unique(problems) };
}

function requireVerified(indexPath, sourcePath) {
  const { verified, problems } = verifyIndex(indexPath, sourcePath);
  if (!verified) throw new Error(`index verification failed: ${problems.join('; ')}`);
  return loadIndex(indexPath);
}

/** Same key for two spellings of one file: relative, linked, or in another letter case on Windows. */
function fileKey(path) {
  const full = resolve(path);
  const real = existsSync(full) ? realpathSync.native(full)
    : existsSync(dirname(full)) ? join(realpathSync.native(dirname(full)), basename(full)) : full;
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

function mustDiffer(path, inputs, message) {
  if (path !== undefined && inputs.some((input) => fileKey(input) === fileKey(path))) throw new Error(message);
}

function sliceEpisode(indexPath, sourcePath, id, outputPath) {
  mustDiffer(outputPath, [indexPath, sourcePath], 'slice output must not replace its source or index');
  const matches = requireVerified(indexPath, sourcePath).episodes.filter((row) => row.episode_id === id);
  if (matches.length !== 1) throw new Error(`episode_id must identify exactly one span: ${id}`);
  const content = readFileSync(sourcePath).subarray(matches[0].byte_start, matches[0].byte_end);
  atomicWrite(outputPath, content);
  return content.length;
}

/** Map(episode_id -> record); validIds limits the ids when given. */
function recordsById(records, validIds, label) {
  const byId = new Map();
  records.forEach((record, i) => {
    const id = record.episode_id;
    if (validIds && !validIds.includes(id)) throw new Error(`${label} record ${i + 1} has an episode_id outside the index`);
    if (!idNumber(id)) throw new Error(`${label} record ${i + 1} has an invalid episode_id`);
    if (byId.has(id)) throw new Error(`${label} contains duplicate episode_id ${id}`);
    byId.set(id, record);
  });
  return byId;
}

function progress(indexPath, sourcePath, mapPath, checkpointPath, batchSize) {
  if (batchSize <= 0) throw new Error('batch_size must be positive');
  mustDiffer(checkpointPath, [indexPath, sourcePath, mapPath], 'checkpoint must not replace the index, source, or episode-map');
  const ids = requireVerified(indexPath, sourcePath).episodes.map((row) => row.episode_id);
  const done = recordsById(readJsonl(mapPath, { absentOk: true }), null, 'episode-map');
  const pending = ids.filter((id) => !done.has(id));
  const checkpoint = {
    schema_version: SCHEMA_VERSION, record_type: 'episode_intake_progress',
    completed: ids.filter((id) => done.has(id)), pending, next_batch: pending.slice(0, batchSize), complete: !pending.length,
  };
  if (checkpointPath !== undefined) writeJson(checkpointPath, checkpoint);
  return checkpoint;
}

function mergeBatch(indexPath, sourcePath, batchPath, mapPath, outputPath, checkpointPath, batchSize) {
  if (batchSize <= 0) throw new Error('batch_size must be positive');
  const inputs = [indexPath, sourcePath, batchPath];
  mustDiffer(mapPath, inputs, 'current episode-map must not replace an index or source input');
  mustDiffer(outputPath, [...inputs, mapPath], 'merged output must be separate from every input');
  mustDiffer(checkpointPath, [...inputs, mapPath, outputPath], 'checkpoint must not replace an input or merged output');
  const ids = requireVerified(indexPath, sourcePath).episodes.map((row) => row.episode_id);
  const batchRecords = readJsonl(batchPath);
  if (batchRecords.length > batchSize) throw new Error(`batch contains ${batchRecords.length} records; maximum is ${batchSize}`);
  const batch = recordsById(batchRecords, ids, 'batch');
  const merged = recordsById(readJsonl(mapPath, { absentOk: true }), null, 'episode-map');
  const [added, updated] = [new Set(), new Set()];
  for (const [id, record] of batch) {
    if (!merged.has(id)) added.add(id);
    else if (canonical(merged.get(id)) !== canonical(record)) updated.add(id);
    merged.set(id, record);
  }
  const ordered = [...merged].sort(([a], [b]) => idNumber(a) - idNumber(b));
  atomicWrite(outputPath, ordered.map(([, record]) => `${canonical(record)}\n`).join(''));
  return {
    output: outputPath, added: ids.filter((id) => added.has(id)), updated: ids.filter((id) => updated.has(id)),
    progress: progress(indexPath, sourcePath, outputPath, checkpointPath, batchSize),
  };
}

const expandRange = (a, b) => (a <= b && b - a <= MAX_RANGE_EXPANSION ? range(a, b) : [a, b]);

/** Chapter numbers named by an optional source span; null when the value is empty. */
function chapterRefs(value) {
  if (value == null) return null;
  if (isInt(value)) return [value];
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return null;
    const plain = PLAIN_CHAPTER_LIST.test(text);
    const refs = [];
    const covered = [];
    for (const match of text.matchAll(CHAPTER_RANGE)) {
      const [from, to] = [parseNumeral(match[1]), parseNumeral(match[2])];
      if (!from || !to || !(plain || /第|章|ch/i.test(match[0]))) continue;
      covered.push([match.index, match.index + match[0].length]);
      refs.push(...expandRange(from, to));
    }
    for (const match of text.matchAll(plain ? /(\d+)/g : MARKED_CHAPTER)) {
      if (covered.some(([from, to]) => match.index >= from && match.index < to)) continue;
      const number = parseNumeral(match.slice(1).find(Boolean));
      if (number) refs.push(number);
    }
    return refs;
  }
  if (Array.isArray(value)) {
    const filled = value.map(chapterRefs).filter(Boolean);
    return filled.length ? filled.flat() : null;
  }
  if (isObject(value)) {
    if (!Object.keys(value).length) return null;
    for (const [from, to] of [[value.start, value.end], [value.chapter_start, value.chapter_end]]) {
      if (isInt(from) && isInt(to)) return expandRange(from, to);
    }
    if ('chapters' in value) return chapterRefs(value.chapters);
  }
  return [];
}

function novelChapters(path) {
  const document = JSON.parse(decode(readFileSync(path)).replace(/^\uFEFF/, ''));
  if (!isObject(document) || !Array.isArray(document.chapters)) throw new Error('novel index must be a JSON object containing a chapters list');
  return new Set(document.chapters.flatMap((c) => [c?.sequence, c?.source_number]).filter(isInt));
}

/** Validate episode-map.jsonl syntax, ids, core keys and source spans. */
function checkEpisodeMap(mapPath, novelIndexPath) {
  let records = [];
  let known = null;
  const fail = (message) => ({ valid: false, episode_count: records.length, episode_ids: [], problems: [message], warnings: [] });
  try {
    records = readJsonl(mapPath);
    if (novelIndexPath !== undefined) known = novelChapters(novelIndexPath);
  } catch (error) { return fail(error.message); }
  if (!records.length) return fail('episode-map is empty');

  const [problems, warnings, ids, declaredSpans, unlinked] = [[], [], [], new Set(), []];
  records.forEach((record, i) => {
    const id = record.episode_id;
    const label = idNumber(id) ? id : `record ${i + 1}`;
    if (!idNumber(id)) problems.push(`${label}: invalid episode_id ${repr(id)}`);
    else {
      if (ids.includes(id)) problems.push(`duplicate episode_id: ${id}`);
      ids.push(id);
    }
    const missing = CORE_KEYS.filter((key) => !(key in record));
    if (missing.length) problems.push(`${label}: missing required keys: ${missing.join(', ')}`);

    for (const key of TEXT_KEYS.filter((k) => k in record)) {
      const value = record[key];
      if (typeof value !== 'string') problems.push(`${label}: ${key} must be a string`);
      else if (value.trim() === PLACEHOLDER) problems.push(`${label}: ${key} contains unfilled placeholder '${PLACEHOLDER}'`);
      else if (!value.trim()) warnings.push(`${label}: ${key} is empty`);
    }
    for (const key of LIST_KEYS.filter((k) => k in record)) {
      const value = record[key];
      if (!Array.isArray(value)) { problems.push(`${label}: ${key} must be a list`); continue; }
      if (value.some((item) => typeof item === 'string' && item.trim() === PLACEHOLDER)) {
        problems.push(`${label}: ${key} contains unfilled placeholder '${PLACEHOLDER}'`);
      }
      if (key !== 'setup_payoff' && !value.length) warnings.push(`${label}: ${key} is empty`);
    }

    const spans = SPAN_KEYS.filter((key) => key in record);
    if (!spans.length) unlinked.push(label);
    for (const key of spans) {
      declaredSpans.add(key);
      const refs = chapterRefs(record[key]);
      if (!refs) { warnings.push(`${label}: empty source chapter span (${key})`); continue; }
      const strangers = known ? unique(refs.filter((n) => !known.has(n))).sort((a, b) => a - b) : [];
      if (strangers.length) warnings.push(`${label}: source chapter(s) not found in novel index: ${strangers.join(', ')}`);
    }
  });

  ids.slice(1).forEach((id, i) => {
    const step = idNumber(id) - idNumber(ids[i]);
    if (step < 0) problems.push(`episode_id out of order: ${id} follows ${ids[i]}`);
    else if (step > 1) warnings.push(`episode numbering jumps from ${ids[i]} to ${id}`);
  });
  if (known || declaredSpans.size) {
    const reason = known ? 'no source_chapters / chapter_range field' : `other episodes declare ${[...declaredSpans].join(', ')}`;
    for (const label of unlinked) warnings.push(`${label}: unlinked source chapter span (${reason})`);
  }
  return { valid: !problems.length, episode_count: records.length, episode_ids: ids, problems: unique(problems), warnings: unique(warnings) };
}

/** Every command returns [result, exit code]. */
const COMMANDS = {
  index: { args: 1, required: ['out'], run: ([source], { out, 'source-ref': ref }) => saveIndex(out, [source], () => buildIndex(source, ref)) },
  'manual-index': {
    args: 2, required: ['out'],
    run: ([source, boundaries], { out, 'source-ref': ref }) => saveIndex(out, [source, boundaries], () => buildManualIndex(source, boundaries, ref)),
  },
  verify: { args: 2, run: ([index, source]) => { const r = verifyIndex(index, source); return [r, r.verified ? 0 : 1]; } },
  slice: {
    args: 3, required: ['out'],
    run: ([index, source, id], { out }) => [{ output: out, episode_id: id, byte_length: sliceEpisode(index, source, id, out) }, 0],
  },
  progress: { args: 3, required: ['batch-size'], run: ([index, source, map], o) => [progress(index, source, map, o.checkpoint, o['batch-size']), 0] },
  merge: {
    args: 4, required: ['out', 'batch-size'],
    run: ([index, source, batch, map], o) => [mergeBatch(index, source, batch, map, o.out, o.checkpoint, o['batch-size']), 0],
  },
  'check-map': { args: 1, run: ([map], o) => { const r = checkEpisodeMap(map, o['novel-index']); return [r, r.valid ? 0 : 1]; } },
};

function saveIndex(out, inputs, build) {
  mustDiffer(out, inputs, 'index output must not replace its source or boundaries input');
  const document = build();
  writeJson(out, document);
  const { unmapped_spans: unmapped, problems, episode_count } = document;
  return [{
    output: out, episode_count,
    ...(unmapped.length && { warnings: [`${unmapped.length} unmapped span(s) outside episode boundaries; inspect unmapped_spans in the index`] }),
    ...(problems.length && { problems }),
  }, problems.length ? 2 : 0];
}

function parseCommand() {
  const string = { type: 'string' };
  const { values, positionals: [name, ...args] } = parseArgs({
    allowPositionals: true,
    options: { out: string, 'source-ref': string, checkpoint: string, 'batch-size': string, 'novel-index': string, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return { help: true };
  const command = COMMANDS[name === 'status' ? 'progress' : name];
  if (!command) throw new Error(`unknown command: ${name ?? '(none)'}`);
  if (args.length !== command.args) throw new Error(`${name} needs ${command.args} argument(s), got ${args.length}`);
  for (const option of command.required ?? []) if (values[option] === undefined) throw new Error(`${name} needs --${option}`);
  if (values['batch-size'] !== undefined) {
    if (!/^-?\d+$/.test(values['batch-size'])) throw new Error('--batch-size must be an integer');
    values['batch-size'] = Number(values['batch-size']);
  }
  return { command, args, values };
}

let parsed;
try { parsed = parseCommand(); } catch (error) {
  console.error(`${USAGE}\n\n${error.message}`);
  process.exit(2);
}
if (parsed.help) console.log(USAGE);
else {
  try {
    const [result, code] = parsed.command.run(parsed.args, parsed.values);
    // exit code 1 means the input was refused, 2 means an index was written but has problems
    (code === 1 ? console.error : console.log)(canonical(result));
    process.exitCode = code;
  } catch (error) {
    console.error(canonical({ error: error.message }));
    process.exitCode = 1;
  }
}
