// 各脚本共用：章节区间、读写文件、命令行参数。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

/** '1-3,5,8-9' / [1, '4-6'] / 7 -> [1, 2, 3, 5, 8, 9] */
export function parseRanges(spec) {
  const out = new Set();
  for (const item of Array.isArray(spec) ? spec : [spec ?? '']) {
    if (Array.isArray(item)) { parseRanges(item).forEach((n) => out.add(n)); continue; }
    for (const raw of String(item).split(/[,，]/)) {
      const part = raw.trim().toLowerCase().replaceAll('ch', '');
      if (!part) continue;
      const m = part.match(/^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/);
      if (!m) throw new Error(`章节区间格式不对：${raw}`);
      const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])];
      for (let n = Math.min(a, b); n <= Math.max(a, b); n++) out.add(n);
    }
  }
  return sorted(out);
}

export function formatRanges(nums) {
  const all = sorted(new Set(nums));
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const start = all[i];
    while (all[i + 1] === all[i] + 1) i++;
    out.push(start === all[i] ? `${start}` : `${start}-${all[i]}`);
  }
  return out.join(',') || '—';
}

export const sorted = (nums) => [...nums].sort((a, b) => a - b);
export const two = (n) => String(n).padStart(2, '0');
export const cut = (text, n) => [...text].slice(0, n).join('');
export const count = (regex, text) => (text.match(regex) ?? []).length;
export const list = (items) => `[${[...items].map((x) => (typeof x === 'string' ? `'${x}'` : x)).join(', ')}]`;
export const show = (value) => (value == null ? 'None' : typeof value === 'string' ? `'${value}'` : String(value));
/** 四舍六入五成双 */
export function round(x) {
  const low = Math.floor(x);
  return x - low === 0.5 ? low + (low % 2) : Math.round(x);
}
export const percent = (x) => `${round(x * 100)}%`;

export const readText = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
export const readJson = (path) => JSON.parse(readText(path));
export const writeText = (path, lines) => writeFileSync(path, lines.join('\n') + '\n');

/** 文件原样返回；目录则列出匹配的文件 */
export function expand(path, pattern) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).filter((name) => pattern.test(name)).sort().map((name) => join(path, name));
}

/** 打印 ❌ / ⚠ 清单 */
export function report(errors, warnings, indent = '') {
  for (const x of errors) console.log(`${indent}❌ ${x}`);
  for (const x of warnings) console.log(`${indent}⚠  ${x}`);
}

/** choices: { 参数名: [可选值] }；required: 至少几个位置参数 */
export function cli(usage, options, { choices = {}, required = 1 } = {}) {
  try {
    const parsed = parseArgs({ options: { ...options, help: { type: 'boolean', short: 'h' } }, allowPositionals: true });
    if (parsed.values.help) { console.log(usage); process.exit(0); }
    if (parsed.positionals.length < required) throw new Error('缺少参数');
    for (const [name, allowed] of Object.entries(choices)) {
      const value = parsed.values[name];
      if (value !== undefined && !allowed.includes(value)) throw new Error(`--${name} 只能是 ${allowed.join(' / ')}`);
    }
    return parsed;
  } catch (error) {
    console.error(`${usage}\n\n❌ ${error.message}`);
    process.exit(2);
  }
}

export function wholeNumber(name, value) {
  if (/^\d+$/.test(value)) return Number(value);
  console.error(`❌ --${name} 要是整数`);
  process.exit(2);
}
