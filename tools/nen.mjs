// Bối cảnh 2 lớp (sau / trước nhân vật), 1920x1080, mặt đất y = 900, 1 mét = 296 px, cho hai phong cách:
//   assets/nen/toon/<ten>-back.svg, -front.svg     và     assets/nen/scifi/... (viền mực dày, mảng phẳng)
//   node tools/nen.mjs
// Thêm bối cảnh: viết một khối { seed(n); ... save("<ten>-back", b); save("<ten>-front", f); } ở phần "bối cảnh".
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "assets", "nen");
for (const p of ["toon", "scifi"]) fs.mkdirSync(path.join(OUT, p), { recursive: true });

const W = 1920, H = 1080, G = 900, INK = "#2a2228";
let rnd;
const seed = (a) => { rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const R = (a, b) => a + (b - a) * rnd();
const n = (v) => Math.round(v * 10) / 10;
const pick = (a) => a[Math.floor(rnd() * a.length)];

const svg = (body, w = W, h = H) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`;
const ghi = (p, name, s) => fs.writeFileSync(path.join(OUT, p, name + ".svg"), s);
// bản Sci-Fi: thêm viền mực cho mọi mảng màu đặc (trừ vệt sáng tối trong lòng thân tre, quầng sáng), trời chia băng phẳng
const KHONG_VIEN = () => new Set([TRE, TRE_XA, DEM, DEM_XA, VANG].flatMap((p) => [p.light, p.dark]).concat(["#fff0a8", "#000"]));
function vien_day(b) {
  const bo = KHONG_VIEN(); let n = 0;
  b = b.replace(/<linearGradient id="s"[^>]*>(.*?)<\/linearGradient>/, (_, x) => { const st = [...x.matchAll(/offset="([\d.]+)" stop-color="(#\w+)"/g)].map((m) => [+m[1], m[2]]), tron = (a, c, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(c.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join(""), mau = (t) => { for (let i = 1; i < st.length; i++) if (t <= st[i][0]) return tron(st[i - 1][1], st[i][1], (t - st[i - 1][0]) / (st[i][0] - st[i - 1][0])); return st.at(-1)[1]; }; let o = ""; for (let i = 0; i < 5; i++) { const c = mau((i + 0.5) / 5); o += `<stop offset="${i / 5}" stop-color="${c}"/><stop offset="${(i + 1) / 5}" stop-color="${c}"/>`; } return `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${o}</linearGradient>`; });
  return b.replace(/<(path|rect|circle|ellipse)\b([^>]*?)\/>/g, (m, t, a) => { const f = a.match(/fill="(#\w{3,6})"/); if (!f || /stroke=|opacity="\.|opacity="0?\.[0-3]/.test(a) || bo.has(f[1])) return m; const la = /transform="translate\([^)]*\) rotate/.test(a), nho = /r="[1-9](\.\d+)?"/.test(a); if (nho) return m; n++; return `<${t}${a} stroke="#1a1220" stroke-width="${la ? 2.6 : 5}" stroke-linejoin="round"/>`; });
}
const save = (name, body, w, h) => { ghi("toon", name, svg(body, w, h)); ghi("scifi", name, svg(vien_day(body), w, h)); };
const grad = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
const radial = (id, c, a = 1) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${a}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;

// ---------- mảnh ghép ----------
function hill(y, amp, len, col, phase = 0) {
  let d = `M0 ${H}L0 ${n(y)}`;
  for (let x = 0; x <= W; x += 40) d += `L${x} ${n(y - amp * Math.sin(x / len + phase) - amp * 0.35 * Math.sin(x / (len * 0.37) + phase * 2))}`;
  return `<path d="${d}L${W} ${H}Z" fill="${col}"/>`;
}
function cloud(x, y, s, col, op = 1) {
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})" fill="${col}" opacity="${op}"><path d="M-110 30C-150 30 -150 -22 -106 -24C-104 -66 -46 -78 -24 -48C4 -92 78 -78 78 -30C124 -36 134 30 92 30Z"/></g>`;
}
function leaf(x, y, len, ang, col) {
  return `<path transform="translate(${n(x)} ${n(y)}) rotate(${n(ang)})" d="M0 0C${n(len * 0.25)} ${n(-len * 0.13)} ${n(len * 0.7)} ${n(-len * 0.1)} ${n(len)} 0C${n(len * 0.7)} ${n(len * 0.09)} ${n(len * 0.25)} ${n(len * 0.11)} 0 0Z" fill="${col}"/>`;
}
function spray(x, y, len, dir, cols, k = 5) {
  let o = "";
  for (let i = 0; i < k; i++) o += leaf(x, y, len * R(0.7, 1.1), (dir > 0 ? 0 : 180) + dir * (-35 + i * (95 / k)) + R(-8, 8), pick(cols));
  return o;
}
// Một thân tre từ mặt đất lên quá mép trên
function stalk(x, base, top, w, pal, lean = 0, leaves = true) {
  const seg = w * 3.6, k = Math.ceil((base - top) / seg);
  let back = "", o = "";
  for (let i = 0; i < k; i++) {
    const y1 = base - i * seg, y0 = Math.max(top, y1 - seg + w * 0.12), dx = lean * i * i * 0.6, dx2 = lean * (i + 1) * (i + 1) * 0.6;
    const a = x + dx, b = x + dx2, h = w / 2;
    o += `<path d="M${n(a - h)} ${n(y1)}L${n(b - h * 0.94)} ${n(y0)}L${n(b + h * 0.94)} ${n(y0)}L${n(a + h)} ${n(y1)}Z" fill="${pal.body}"/>`;
    o += `<path d="M${n(a - h * 0.62)} ${n(y1 - w * 0.2)}L${n(b - h * 0.6)} ${n(y0 + w * 0.2)}L${n(b - h * 0.25)} ${n(y0 + w * 0.2)}L${n(a - h * 0.25)} ${n(y1 - w * 0.2)}Z" fill="${pal.light}"/>`;
    o += `<path d="M${n(a + h * 0.45)} ${n(y1)}L${n(b + h * 0.42)} ${n(y0)}L${n(b + h * 0.94)} ${n(y0)}L${n(a + h)} ${n(y1)}Z" fill="${pal.dark}"/>`;
    o += `<rect x="${n(b - h * 1.12)}" y="${n(y0 - w * 0.13)}" width="${n(w * 1.12)}" height="${n(w * 0.26)}" rx="${n(w * 0.13)}" fill="${pal.node}"/>`;
    if (leaves && i > 1 && rnd() < 0.62) back += spray(b, y0, w * R(3, 4.6), rnd() < 0.5 ? -1 : 1, pal.leaf);
  }
  return back + o;
}
const TRE = { body: "#6fae4a", light: "#a6d672", dark: "#4b8537", node: "#3f7431", leaf: ["#4f9440", "#69ad4b", "#3c7d3a"] };
const TRE_XA = { body: "#8fc48a", light: "#a9d6a0", dark: "#7db57d", node: "#74ab76", leaf: ["#86bd82", "#79b27a"] };
const DEM = { body: "#2f6560", light: "#4b8b80", dark: "#1e4a4c", node: "#1a4046", leaf: ["#24565a", "#1d494f", "#2f6a66"] };
const DEM_XA = { body: "#234a5e", light: "#2b566a", dark: "#1f4356", node: "#1b3d50", leaf: ["#214759", "#1d4052"] };
const VANG = { body: "#8fc04a", light: "#d3ea7e", dark: "#639a36", node: "#4f8230", leaf: ["#6cae42", "#8cc653", "#4f9440"] };

function forest(count, pal, wMin, wMax, base, gapL = 0, gapR = 0) {
  let o = "";
  for (let i = 0; i < count; i++) {
    const x = (i + R(0.15, 0.85)) * (W / count);
    if (x > gapL && x < gapR) continue;
    o += stalk(x, base + R(-8, 14), -40, R(wMin, wMax), pal, R(-0.7, 0.7));
  }
  return o;
}
function tufts(count, y0, y1, cols, s = 1) {
  let o = "";
  for (let i = 0; i < count; i++) {
    const x = R(0, W), y = R(y0, y1), h = R(14, 32) * s;
    o += `<path d="M${n(x - 12 * s)} ${n(y)}Q${n(x - 14 * s)} ${n(y - h * 0.6)} ${n(x - 18 * s)} ${n(y - h * 0.8)}Q${n(x - 4 * s)} ${n(y - h * 0.5)} ${n(x)} ${n(y - h)}Q${n(x + 4 * s)} ${n(y - h * 0.5)} ${n(x + 17 * s)} ${n(y - h * 0.75)}Q${n(x + 12 * s)} ${n(y - h * 0.4)} ${n(x + 12 * s)} ${n(y)}Z" fill="${pick(cols)}"/>`;
  }
  return o;
}
function flowers(count, y0, y1, cols) {
  let o = "";
  for (let i = 0; i < count; i++) {
    const x = R(0, W), y = R(y0, y1), r = R(4, 7), c = pick(cols);
    for (let k = 0; k < 5; k++) o += `<circle cx="${n(x + r * Math.cos(k * 1.257))}" cy="${n(y + r * Math.sin(k * 1.257))}" r="${n(r * 0.75)}" fill="${c}"/>`;
    o += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.6)}" fill="#ffe27a"/>`;
  }
  return o;
}
function house(x, y, s) {
  let straw = "";
  for (let i = 0; i <= 22; i++) straw += `M${n(-150 + i * 13.6)} -262L${n(-226 + i * 20.5)} -128`;
  return `<g transform="translate(${x} ${y}) scale(${s})">
<ellipse cx="0" cy="4" rx="250" ry="16" fill="#000" opacity=".14"/>
<rect x="-180" y="-150" width="360" height="150" fill="#e9c48d"/><rect x="-180" y="-150" width="360" height="26" fill="#b98a55"/>
<path d="M-180 -20h360v20h-360z" fill="#c99e68"/>
<rect x="-42" y="-116" width="84" height="116" fill="#6b4126"/><path d="M0 -116V0M-42 -58H42" stroke="#4a2a18" stroke-width="5"/>
<g fill="#7a4d2c"><rect x="-150" y="-104" width="74" height="58" rx="4"/><rect x="76" y="-104" width="74" height="58" rx="4"/></g>
<path d="M-132 -104V-46M-113 -104V-46M-94 -104V-46M94 -104V-46M113 -104V-46M132 -104V-46" stroke="#e9c48d" stroke-width="5"/>
<path d="M-180 -150V0M180 -150V0" stroke="#8a5a34" stroke-width="13"/>
<path d="M-150 -268Q0 -286 150 -268L240 -120Q0 -146 -240 -120Z" fill="#c78f45"/>
<path d="${straw}" stroke="#a06d2f" stroke-width="4" opacity=".65"/>
<path d="M-160 -262Q0 -290 160 -262L164 -244Q0 -268 -164 -244Z" fill="#8d5e28"/>
<path d="M-240 -120Q0 -146 240 -120L236 -108Q0 -134 -236 -108Z" fill="#93642c"/></g>`;
}
function palm(x, y, h, s = 1) {
  let o = `<path d="M${x - 9 * s} ${y}Q${x + 6} ${y - h * 0.5} ${x + 8} ${y - h}L${x + 20 * s} ${y - h}Q${x + 20 * s} ${y - h * 0.5} ${x + 11 * s} ${y}Z" fill="#b59a78"/>`;
  for (let i = 1; i < 12; i++) o += `<path d="M${n(x - 6 * s + i * 1.3)} ${n(y - (h * i) / 12)}h${n(17 * s)}" stroke="#927a5c" stroke-width="4"/>`;
  const cx = x + 13, cy = y - h;
  for (const a of [-170, -146, -120, -60, -34, -10]) {
    const r = 150 * s, ex = cx + r * Math.cos((a * Math.PI) / 180), ey = cy + r * Math.sin((a * Math.PI) / 180) + 62 * s * Math.abs(Math.cos((a * Math.PI) / 180));
    const mx = (cx + ex) / 2, my = Math.min(cy, ey) - 42 * s;
    o += `<path d="M${n(cx)} ${n(cy)}Q${n(mx)} ${n(my)} ${n(ex)} ${n(ey)}Q${n(mx + 4)} ${n(my + 52 * s)} ${n(cx)} ${n(cy)}Z" fill="${a % 4 ? "#4c9a45" : "#3b8240"}"/>`;
  }
  return o;
}
function haystack(x, y, s) {
  let l = "";
  for (let i = 0; i < 18; i++) l += `M${n(R(-70, 70))} ${n(R(-120, -20))}l${n(R(-8, 8))} ${n(R(14, 30))}`;
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-104 0C-112 -92 -58 -176 0 -194C58 -176 112 -92 104 0Z" fill="#edc04f"/><path d="M36 -178C76 -132 88 -70 78 0L104 0C112 -92 74 -160 36 -178Z" fill="#cf9d36"/><path d="${l}" stroke="#b9862a" stroke-width="4" stroke-linecap="round"/><path d="M0 -232V-186" stroke="#7a4d2c" stroke-width="9"/></g>`;
}
function rainbow(cx, cy, r, w = 26, op = 0.85) {
  return ["#ff6f7d", "#ffa45c", "#ffe071", "#8be08c", "#72c7f5", "#b79af0"].map((c, i) => `<circle cx="${cx}" cy="${cy}" r="${r - i * w}" fill="none" stroke="${c}" stroke-width="${w + 1}" opacity="${op}"/>`).join("");
}
function lantern(x, y, s, col = "#e3262f") {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -300V-62" stroke="#f3c04a" stroke-width="4"/><ellipse cx="0" cy="0" rx="62" ry="54" fill="${col}"/><path d="M0 -54V54M-32 -46Q-52 0 -32 46M32 -46Q52 0 32 46" stroke="#a5131f" stroke-width="4" fill="none"/><ellipse cx="-24" cy="-16" rx="12" ry="20" fill="#ff8b7d" opacity=".7"/><rect x="-28" y="-64" width="56" height="13" rx="5" fill="#f3c04a"/><rect x="-28" y="51" width="56" height="13" rx="5" fill="#f3c04a"/><path d="M-14 64V112M0 64V122M14 64V112" stroke="#f3c04a" stroke-width="5" stroke-linecap="round"/></g>`;
}
const ground = (c1, c2, id) => `<defs>${grad(id, [[0, c1], [1, c2]])}</defs><path d="M0 850Q480 826 960 846T1920 838V1080H0Z" fill="url(#${id})"/>`;

// ---------- bối cảnh ----------
seed(11); { // làng quê NTQ, ban ngày
  let b = `<defs>${grad("s", [[0, "#7fd0f3"], [0.62, "#dff4ee"], [1, "#fdf0c9"]])}${radial("sun", "#fff3b0", 0.95)}</defs><rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="1560" cy="190" r="260" fill="url(#sun)"/><circle cx="1560" cy="190" r="74" fill="#ffe58a"/>`;
  b += cloud(320, 170, 1.3, "#fff") + cloud(860, 110, 0.9, "#fff", 0.9) + cloud(1240, 260, 0.8, "#fff", 0.85);
  b += hill(640, 62, 260, "#a9d8c4", 0.6) + hill(700, 44, 190, "#8bc99b", 2.1);
  b += `<path d="M0 740Q960 700 1920 744V860H0Z" fill="#b9d95d"/>`;
  for (let i = 0; i < 9; i++) b += `<path d="M0 ${748 + i * 11}Q960 ${712 + i * 14} 1920 ${752 + i * 11}" stroke="${i % 2 ? "#9cc548" : "#d3e97c"}" stroke-width="4" fill="none"/>`;
  for (const [x, w] of [[60, 24], [118, 30], [190, 22], [1720, 24], [1790, 32], [1862, 26]]) b += stalk(x, 858, -40, w, TRE, R(-0.5, 0.5));
  b += palm(330, 850, 430, 1.05) + palm(1500, 846, 350, 0.9) + house(610, 858, 1.12) + haystack(1290, 860, 0.95);
  b += ground("#8dc654", "#5c9a3c", "g") + `<path d="M0 930Q700 880 1920 926V1000Q800 950 0 1010Z" fill="#e3c88d" opacity=".75"/>` + tufts(34, 868, 900, ["#6fae43", "#5c9a3c"]);
  save("lang-back", b);
  save("lang-front", tufts(26, 1086, 1112, ["#3f7d33", "#4f9440", "#356b2d"], 2.4) + flowers(12, 1000, 1060, ["#ff8fa3", "#ffffff", "#ffb84d"]));
}
seed(22); { // sân nhà Phú Ông hồng mơ màng
  let b = `<defs>${grad("s", [[0, "#ff9ecb"], [0.55, "#ffd3e2"], [1, "#fff1d6"]])}${radial("gl", "#fff", 0.9)}</defs><rect width="${W}" height="${H}" fill="url(#s)"/>` + rainbow(960, 900, 800, 30) + `<circle cx="960" cy="560" r="480" fill="url(#gl)" opacity=".7"/>`;
  b += cloud(210, 760, 2.3, "#fff", 0.95) + cloud(1710, 760, 2.4, "#fff", 0.95) + cloud(420, 210, 1, "#fff", 0.8) + cloud(1500, 170, 1.1, "#fff", 0.8);
  // cổng ngói
  b += `<g transform="translate(960 860)"><rect x="-330" y="-330" width="46" height="330" fill="#c23a4b"/><rect x="284" y="-330" width="46" height="330" fill="#c23a4b"/><rect x="-345" y="-28" width="76" height="28" fill="#8d2434"/><rect x="269" y="-28" width="76" height="28" fill="#8d2434"/><rect x="-370" y="-372" width="740" height="48" fill="#f2b632"/><path d="M-470 -368C-400 -396 -330 -470 -270 -486H270C330 -470 400 -396 470 -368C480 -350 430 -356 400 -360H-400C-430 -356 -480 -350 -470 -368Z" fill="#a83246"/>`;
  for (let i = -8; i <= 8; i++) b += `<path d="M${i * 31} -482L${i * 45} -364" stroke="#7f2033" stroke-width="7"/>`;
  b += `<rect x="-290" y="-502" width="580" height="24" rx="10" fill="#7f2033"/></g>`;
  b += lantern(720, 640, 0.85, "#ff5d73") + lantern(1200, 640, 0.85, "#ff5d73");
  b += ground("#ffc9a8", "#f29a9a", "g");
  for (let i = 0; i < 8; i++) b += `<path d="M${960 + (i - 3.5) * 130} 862L${960 + (i - 3.5) * 330} 1080" stroke="#e98a8f" stroke-width="5" opacity=".7"/>`;
  save("hong-back", b);
  let f = "";
  for (let i = 0; i < 26; i++) { const x = R(0, W), y = R(60, 1000), s = R(8, 22); f += `<path d="M${n(x)} ${n(y - s)}Q${n(x)} ${n(y)} ${n(x + s)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y + s)}Q${n(x)} ${n(y)} ${n(x - s)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y - s)}Z" fill="#fff" opacity="${n(R(0.5, 0.95))}"/>`; }
  save("hong-front", f + cloud(60, 1070, 2, "#fff", 0.95) + cloud(1860, 1075, 2.1, "#fff", 0.95));
}
seed(33); { // giông bão thị trường
  let b = `<defs>${grad("s", [[0, "#20243d"], [0.6, "#4a4f70"], [1, "#7c7390"]])}</defs><rect width="${W}" height="${H}" fill="url(#s)"/>`;
  b += hill(690, 70, 240, "#3c4160", 0.9) + hill(760, 40, 170, "#31354f", 2.6);
  b += `<path d="M1180 270L1090 470H1170L1080 690L1290 410H1200L1290 270Z" fill="#ffe071"/><path d="M420 250L370 370H420L350 520L490 335H432L486 250Z" fill="#ffe071" opacity=".75"/>`;
  for (let i = 0; i < 9; i++) b += cloud(i * 235 + R(-30, 30), R(70, 210), R(1.6, 2.5), i % 2 ? "#2c3050" : "#383d60");
  for (let i = 0; i < 8; i++) b += cloud(i * 270 + R(-30, 30), R(10, 50), R(1.9, 2.5), "#1c1f36");
  // biểu đồ thị trường lao dốc
  b += `<path d="M560 520L700 470L800 540L930 500L1050 610L1180 590L1330 730L1480 800" stroke="#ff5b61" stroke-width="16" fill="none" stroke-linejoin="round" stroke-linecap="round" opacity=".85"/><path d="M1500 812L1420 806L1482 744Z" fill="#ff5b61" opacity=".85"/>`;
  b += ground("#565a72", "#34374e", "g") + tufts(24, 868, 900, ["#454963", "#3b3f58"]);
  save("giong-back", b);
  let f = "";
  for (let i = 0; i < 90; i++) { const x = R(-60, W), y = R(-40, H), l = R(30, 70); f += `M${n(x)} ${n(y)}l${n(-l * 0.3)} ${n(l)}`; }
  save("giong-front", `<path d="${f}" stroke="#b9c4e6" stroke-width="3" opacity=".38" stroke-linecap="round"/>`);
}
function rungTre(name, s, night) {
  seed(s);
  const near = night ? DEM : TRE, far = night ? DEM_XA : TRE_XA;
  let b = `<defs>${grad("s", night ? [[0, "#0f2038"], [0.7, "#24506a"], [1, "#3f7a80"]] : [[0, "#d9f2c4"], [0.6, "#f0f8d2"], [1, "#fff6cf"]])}${radial("m", night ? "#dff3ff" : "#fffbd0", 0.75)}</defs><rect width="${W}" height="${H}" fill="url(#s)"/>`;
  b += `<circle cx="1230" cy="240" r="330" fill="url(#m)"/>`;
  if (night) { b += `<circle cx="1230" cy="240" r="82" fill="#f6f8e4"/><circle cx="1206" cy="222" r="15" fill="#dfe5cc"/><circle cx="1258" cy="264" r="21" fill="#dfe5cc"/>`; for (let i = 0; i < 40; i++) b += `<circle cx="${n(R(0, W))}" cy="${n(R(0, 420))}" r="${n(R(1.5, 3.6))}" fill="#eaf6ff" opacity="${n(R(0.4, 0.9))}"/>`; }
  b += forest(17, far, 16, 24, 850) + `<rect y="560" width="${W}" height="320" fill="${night ? "#2f6673" : "#f0f8d2"}" opacity=".32"/>`;
  b += forest(13, near, 32, 46, 866, 560, 1420);
  b += night ? ground("#2b6157", "#173d42", "g") + tufts(46, 862, 902, ["#24564f", "#1c4a48"]) : ground("#94c65a", "#5c963d", "g") + tufts(46, 862, 902, ["#6fae43", "#5a943a"]);
  for (let i = 0; i < 30; i++) b += leaf(R(0, W), R(900, 1040), R(26, 50), R(-30, 30), pick(night ? ["#3a7468", "#1f5150"] : ["#c9b45a", "#a9c65f", "#7fae48"]));
  save(name + "-back", b);
  const c = night ? ["#0d2a33", "#123640", "#0a222b"] : ["#2f6b2f", "#3c7d3a", "#275a29"];
  let f = "";
  for (const [x, y, d] of [[-20, 40, 1], [-30, 210, 1], [1940, 30, -1], [1950, 190, -1]]) f += spray(x, y, 270, d, c, 8);
  save(name + "-front", f + tufts(24, 1090, 1116, c, 2.7));
}
rungTre("rungngay", 44, false);
rungTre("rungdem", 45, true);
seed(55); { // đám cưới + rung chuông
  let b = `<defs>${grad("s", [[0, "#b3121f"], [0.6, "#e2323a"], [1, "#ff7a55"]])}${radial("gl", "#ffe59a", 0.85)}</defs><rect width="${W}" height="${H}" fill="url(#s)"/>`;
  for (let i = 0; i < 24; i++) b += `<path d="M960 520L${n(960 + 1500 * Math.cos((i * Math.PI) / 12))} ${n(520 + 1500 * Math.sin((i * Math.PI) / 12))}L${n(960 + 1500 * Math.cos(((i + 0.5) * Math.PI) / 12))} ${n(520 + 1500 * Math.sin(((i + 0.5) * Math.PI) / 12))}Z" fill="#ffcf5a" opacity=".17"/>`;
  b += `<circle cx="960" cy="520" r="560" fill="url(#gl)"/>`;
  b += `<path d="M0 0H1920V96Q1760 210 1600 96Q1440 210 1280 96Q1120 210 960 96Q800 210 640 96Q480 210 320 96Q160 210 0 96Z" fill="#8c0e1b"/><path d="M0 96Q160 210 320 96Q480 210 640 96Q800 210 960 96Q1120 210 1280 96Q1440 210 1600 96Q1760 210 1920 96" stroke="#f7c23c" stroke-width="12" fill="none"/>`;
  for (const [x, y, s] of [[160, 330, 1.1], [420, 270, 0.85], [1500, 270, 0.85], [1760, 330, 1.1]]) b += lantern(x, y, s);
  for (const x of [70, 1850]) b += stalk(x, 858, 300, 40, VANG, 0, true);
  b += ground("#c4212c", "#7d0f1a", "g") + `<path d="M620 846H1300L1560 1080H360Z" fill="#f7c23c" opacity=".9"/><path d="M660 846H1260L1490 1080H430Z" fill="#e2323a"/>`;
  save("cuoi-back", b);
  let f = "";
  for (let i = 0; i < 60; i++) f += `<rect x="${n(R(0, W))}" y="${n(R(0, H))}" width="${n(R(10, 20))}" height="${n(R(6, 12))}" rx="2" transform="rotate(${n(R(0, 90))} 960 540)" fill="${pick(["#ffd84d", "#fff", "#ff8fa3", "#7fe0a0", "#7cc9ff"])}"/>`;
  save("cuoi-front", f);
}
seed(66); { // rừng tre 2027, bình minh
  let b = `<defs>${grad("s", [[0, "#57b9e8"], [0.5, "#ffe5a6"], [1, "#ffc38a"]])}${radial("gl", "#fff4bf", 1)}</defs><rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="960" cy="640" r="620" fill="url(#gl)"/><circle cx="960" cy="640" r="150" fill="#fff0a8"/>`;
  b += cloud(300, 190, 1.2, "#fff", 0.9) + cloud(1580, 150, 1.4, "#fff", 0.9) + hill(730, 46, 230, "#a5d58a", 1.1) + hill(790, 30, 170, "#8cc66c", 2.8);
  b += forest(18, { ...TRE_XA, body: "#a8d17a", light: "#c5e596", dark: "#8fbd66", node: "#83b05c", leaf: ["#93c46b", "#a5d17c"] }, 15, 22, 850, 640, 1280) + forest(15, VANG, 30, 44, 866, 470, 1450);
  b += ground("#a7d65a", "#5fa03c", "g") + tufts(46, 862, 902, ["#7dbb45", "#5fa03c"]) + flowers(26, 905, 1040, ["#ff8fa3", "#fff", "#ffb84d"]);
  save("rung2027-back", b);
  save("rung2027-front", tufts(26, 1088, 1114, ["#3f8a33", "#57a53f"], 2.5) + flowers(9, 1030, 1066, ["#ff8fa3", "#fff"]));
}

console.log("nền:", fs.readdirSync(path.join(OUT, "toon")).length, "lớp x 2 phong cách");
