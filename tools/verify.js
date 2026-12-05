/**
 * 功能回归：7 种大招类型 + p2（右侧镜像）放大招 + 大招直接 K.O.，共 10 个场景。
 * 逐帧探针（不截图），检查：页面错误 / 资源错误 / 破图 / 命中瞬间是否到位 / 姿态切换时刻。
 *
 * 用法：
 *   npm install            （首次）
 *   node verify.js                       # 全部场景
 *   node verify.js --only=leap-dunk,ko-blaze
 *
 * 结果写入 ./out/<场景>.json，终端打印每个场景的摘要。
 */
const fs = require("fs");
const path = require("path");
const { captureSuper } = require("./harness");

const OUT = path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

function arg(name, def) {
  const m = process.argv.find((a) => a.startsWith("--" + name + "="));
  return m ? m.split("=").slice(1).join("=") : def;
}

const CASES = [
  { tag: "rush-blaze", p1: "blaze", p2: "frost" },
  { tag: "leap-dunk", p1: "dunk", p2: "frost" },
  { tag: "spin-turtle", p1: "turtle", p2: "frost" },
  { tag: "spin-diver", p1: "diver", p2: "frost" },
  { tag: "blink-fox", p1: "fox", p2: "frost" },
  { tag: "dive-rocket", p1: "rocket", p2: "frost" },
  { tag: "beam-frost", p1: "frost", p2: "blaze" },
  { tag: "volley-snow", p1: "snow", p2: "frost" },
  { tag: "p2-fox", p1: "frost", p2: "fox", side: "p2" },
  { tag: "ko-blaze", p1: "blaze", p2: "frost", cfg: { maxHp: 300 }, afterMs: 4200 },
];

function num(tf) {
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(tf || "");
  return m ? { x: +m[1], y: +m[2] } : { x: 0, y: 0 };
}

function report(res, side) {
  const A = side === "p2" ? "p2" : "p1";
  const V = A === "p1" ? "p2" : "p1";
  const rows = res.probe;
  const near = (t) => rows.reduce((b, r) => (Math.abs(r.t - t) < Math.abs(b.t - t) ? r : b), rows[0]);
  const hit = near(1300);
  const settle = near(1450);
  const hA = num(hit[A].tf), sA = num(settle[A].tf);
  const broken = rows.filter((r) => r[A].src === null).length;
  console.log("[" + res.tag + "] frames=" + rows.length +
    " errors=" + res.errors.length +
    " 无姿态帧=" + broken +
    " events=" + JSON.stringify(res.events.map((e) => e.name + "@" + e.t)));
  console.log("   命中(1300) 攻击者 x=" + hA.x.toFixed(1) + " y=" + hA.y.toFixed(1) +
    " | 停顿中(1450) x=" + sA.x.toFixed(1) + " y=" + sA.y.toFixed(1));
  console.log("   受击者 1300 帧=" + (hit[V].src || "").split("/").pop() +
    "  1700 帧=" + (near(1700)[V].src || "").split("/").pop());
  if (res.errors.length) console.log("   !! " + res.errors.slice(0, 6).join(" | "));
}

(async () => {
  const only = arg("only", "");
  const cases = CASES.filter((c) => !only || only.split(",").includes(c.tag));
  let bad = 0;
  for (const c of cases) {
    const hash = `#battle?p1=${c.p1}&p2=${c.p2}&demo=show&seed=${c.seed || 20261202}`;
    let res;
    try {
      res = await captureSuper({
        hash,
        side: c.side || "p1",
        preMs: 300,
        afterMs: c.afterMs || 3600,
        noScreencast: true,
        cfg: c.cfg,
      });
    } catch (e) {
      console.log("[" + c.tag + "] 失败：" + e.message);
      bad++;
      continue;
    }
    res.tag = c.tag;
    report(res, c.side || "p1");
    if (res.errors.length) bad++;
    fs.writeFileSync(path.join(OUT, c.tag + ".json"), JSON.stringify(res));
  }
  console.log("\n完成 " + cases.length + " 个场景，异常 " + bad + " 个");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
