/**
 * 静态一致性审计（不需要浏览器）：
 *   · 50 位英雄的大招类型 / 出招距离表是否齐全、有无多余键
 *   · 动作帧素材是否齐全（按 motion.js 的回退规则）、有无多余文件
 *   · 特效素材、data.js 里的素材引用是否都存在
 *   · 脚本里用到的 CSS 类名是否都有定义
 *
 * 用法：node audit.js
 */
const fs = require("fs");
const path = require("path");

const P = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(P, f), "utf8");

const data = read("js/data.js");
const sup = read("js/motion-super.js");
const mot = read("js/motion.js");

// 英雄：WA.HEROES 的键
const heroBlock = data.slice(data.indexOf("WA.HEROES = {"));
const heroes = {};
for (const m of heroBlock.matchAll(/"([a-z0-9]+)":\s*\{"id":"([a-z0-9]+)","nameZh":"[^"]*".*?"element":"([a-z]+)"/g)) {
  heroes[m[1]] = { id: m[2], element: m[3] };
}
const ids = Object.keys(heroes);
let problems = 0;
const bad = (msg) => { problems++; console.log("  ! " + msg); };

console.log("== 英雄: " + ids.length + "  元素分布: " +
  JSON.stringify(ids.reduce((a, i) => { a[heroes[i].element] = (a[heroes[i].element] || 0) + 1; return a; }, {})));

function table(name) {
  const s = sup.indexOf("var " + name + " = {");
  if (s < 0) return {};
  const e = sup.indexOf("};", s);
  const blk = sup.slice(s, e);
  const o = {};
  for (const m of blk.matchAll(/([a-z][a-z0-9]*):\s*("[a-z]+"|-?[0-9.]+|true)/g)) o[m[1]] = m[2];
  return o;
}
const STYLE = table("STYLE");
const REACH = table("REACH");
for (const [name, tbl] of [["STYLE", STYLE], ["REACH", REACH]]) {
  const miss = ids.filter((i) => tbl[i] === undefined);
  const extra = Object.keys(tbl).filter((k) => !heroes[k]);
  console.log("== " + name + " 覆盖 " + Object.keys(tbl).length + "/" + ids.length);
  if (miss.length) bad(name + " 缺: " + miss.join(","));
  if (extra.length) bad(name + " 多余: " + extra.join(","));
}
console.log("   大招类型分布: " + JSON.stringify(Object.values(STYLE).reduce((a, v) => { a[v] = (a[v] || 0) + 1; return a; }, {})));

// 限高表：只校验"键是不是已知英雄"，逐项是否安全由 lift-table.js 负责
const liftBlock = sup.slice(sup.indexOf("var LIFT = {"), sup.indexOf("\n  };", sup.indexOf("var LIFT = {")));
const liftKinds = {};
for (const m of liftBlock.matchAll(/(\w+):\s*\{([^}]*)\}/g)) {
  liftKinds[m[1]] = [...m[2].matchAll(/([a-z0-9]+):\s*(-?\d+)/g)].map((kv) => [kv[1], +kv[2]]);
}
console.log("== LIFT 限高表: " + Object.keys(liftKinds).map((k) => k + "×" + liftKinds[k].length).join("  "));
for (const [kind, list] of Object.entries(liftKinds)) {
  if (!list.length) bad("LIFT." + kind + " 是空的");
  list.forEach(([h]) => { if (!heroes[h]) bad("LIFT." + kind + " 里有未知英雄: " + h); });
}

// 动作帧素材
const FULL = ["blaze", "frost", "volt", "panda"];
const POSES = ["windup", "dash", "strike", "heavy", "launcher", "guard", "parry", "hurt", "knockdown", "dodge", "victory"];
const FALLBACK = { dash: "windup", heavy: "strike", parry: "guard", knockdown: "hurt", victory: "launcher" };
const motionDir = path.join(P, "assets/motion");
const have = new Set(fs.readdirSync(motionDir));
const missing = [];
ids.forEach((id) => POSES.forEach((pose) => {
  const name = FULL.includes(id) ? pose : (FALLBACK[pose] || pose);
  const f = id + "-" + name + ".webp";
  if (!have.has(f)) missing.push(f);
}));
console.log("== 动作帧: 目录 " + have.size + " 个，期望 " + (4 * 11 + (ids.length - 4) * 6));
if (missing.length) bad("动作帧缺失: " + missing.join(","));
const orphan = [...have].filter((f) => {
  const [id, pose] = f.replace(".webp", "").split("-");
  return !heroes[id] || !POSES.includes(pose);
});
if (orphan.length) bad("motion 目录多余文件: " + orphan.join(","));

// 特效素材
const fxBlock = mot.slice(mot.indexOf("var FX_FILE = {"), mot.indexOf("};", mot.indexOf("var FX_FILE = {")));
const fxFiles = [...fxBlock.matchAll(/"([a-z-]+\.png)"/g)].map((m) => m[1]);
const fxHave = new Set(fs.readdirSync(path.join(P, "assets/fx")));
console.log("== 特效素材: 引用 " + fxFiles.length + " / 目录 " + fxHave.size);
fxFiles.filter((f) => !fxHave.has(f)).forEach((f) => bad("特效缺失: " + f));
[...fxHave].filter((f) => !fxFiles.includes(f)).forEach((f) => bad("特效目录多余: " + f));

// data.js 素材引用
const refs = [...data.matchAll(/"(assets\/[^"]+)"/g)].map((m) => m[1]);
const missRef = refs.filter((r) => !fs.existsSync(path.join(P, r)));
console.log("== data.js 素材引用: " + refs.length);
if (missRef.length) bad("素材缺失: " + missRef.slice(0, 10).join(","));

// CSS 类名
const css = ["css/style.css", "css/fx-plus.css", "css/motion.css"].map(read).join("\n");
const used = new Set();
for (const src of [mot, sup]) {
  for (const m of src.matchAll(/class:\s*"([^"]+)"/g)) m[1].split(/\s+/).filter(Boolean).forEach((c) => used.add(c));
  for (const m of src.matchAll(/classList\.(?:add|remove|toggle)\("([^"]+)"\)/g)) used.add(m[1]);
}
const missCss = [...used].filter((c) => !c.endsWith("-") && !new RegExp("\\." + c + "(?![a-zA-Z0-9_-])").test(css));
console.log("== 脚本用到的 class: " + used.size);
if (missCss.length) bad("CSS 未定义: " + missCss.join(","));

// index.html 引用的脚本 / 样式是否都存在
const html = read("index.html");
for (const m of html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)) {
  if (!fs.existsSync(path.join(P, m[1]))) bad("index.html 引用了不存在的文件: " + m[1]);
}

console.log("\n" + (problems ? "发现 " + problems + " 个问题" : "全部通过"));
process.exit(problems ? 1 : 0);
