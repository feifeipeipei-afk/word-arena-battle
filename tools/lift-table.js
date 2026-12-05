/**
 * 限高表求解器：重新计算 js/motion-super.js 里 LIFT 表的每一项，并与文件里的值比对。
 *
 * 原理：角色在屏幕上的最高点 = 角色容器 top(94) + 脚底枢轴(504) + 旋转/缩放后的偏移 + y，
 * 与 motion.js 的 Actor.applyTransform 完全一致。逐项二分求出"最高点仍 >= 余量(14px)"
 * 时 y 能取到的最负值；y=0 都不安全时返回 null（说明必须缩小或换姿态）。
 *
 * 用法：
 *   node lift-table.js            # 打印重新计算的表 + 与 motion-super.js 现有值的差异
 *   node lift-table.js --write    # 直接把算出的值写回 motion-super.js 的 LIFT 表
 *
 * 什么时候需要重跑：改了 PLAN.* 里那些"会离开地面"的姿态（leap 上升/滞空、spin 旋转、
 * blink 头顶现身/终结技、beam 悬浮、dive 连击/收招跳回、受击者挑飞）的旋转、缩放或姿态帧之后。
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const PROJECT = path.join(__dirname, "..");
const MOTION_DIR = path.join(PROJECT, "assets/motion");
const SRC = path.join(PROJECT, "js/motion-super.js");

const O = { x: 238.095, y: 503.88 }; // .bt-actor-inner / .wa-frame 的 transform-origin（33.3% / 96.9%）
const ACTOR_TOP = 94;                // .bt-actor { top: 94px }
const BODY_C = { x: 30, y: -190 };   // motion.js 的 BODY_C（旋转补偿用）
const MARGIN = 14;

// 与 motion.js 一致的姿态回退与尺度补偿
const FULL = ["blaze", "frost", "volt", "panda"];
const FALLBACK = { dash: "windup", heavy: "strike", parry: "guard", knockdown: "hurt", victory: "launcher" };
const POSE_NORM = { windup: 1.1, guard: 1.12, hurt: 1.05, dodge: 1.08 };
const POSE_NORM_FULL = { windup: 1.07, guard: 1.07, hurt: 1.03, dodge: 1, parry: 1.04 };

const cache = new Map();
async function box(hero, pose) {
  const full = FULL.includes(hero);
  const name = full ? pose : (pose === "dash" ? "strike" : (FALLBACK[pose] || pose));
  const key = hero + "-" + name;
  if (cache.has(key)) return cache.get(key);
  const f = path.join(MOTION_DIR, key + ".webp");
  const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  let top = h, bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * ch + 3] > 24) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  const kx = 715 / w, ky = 520 / h;
  const table = full ? POSE_NORM_FULL : POSE_NORM;
  const b = { top: top * ky, bottom: bottom * ky, left: left * kx, right: right * kx, pk: table[name] || 1, name };
  cache.set(key, b);
  return b;
}

/** 角色不透明像素在屏幕上的最高点（与 Actor.applyTransform 同一套数学） */
function screenTop(b, st) {
  const sx = st.sx === undefined ? 1 : st.sx;
  const sy = st.sy === undefined ? 1 : st.sy;
  const rot = st.rot || 0;
  const r = (rot * Math.PI) / 180;
  const cos = Math.cos(r), sin = Math.sin(r);
  const bx = BODY_C.x * sx, by = BODY_C.y * sy;
  let ty = st.y || 0;
  if (rot) ty += by - (sin * bx + cos * by);
  let minY = Infinity;
  for (const [px, py] of [[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]]) {
    const ix = O.x + (px - O.x) * b.pk, iy = O.y + (py - O.y) * b.pk; // 帧自身的尺度补偿
    const qx = (ix - O.x) * sx, qy = (iy - O.y) * sy;
    const y = O.y + (sin * qx + cos * qy) + ty + ACTOR_TOP;
    if (y < minY) minY = y;
  }
  return minY;
}

function range(a, b, step) {
  const out = [];
  const n = Math.max(1, Math.round(Math.abs(b - a) / step));
  for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
  return out;
}

/** 最负的安全 y；y=0 都不安全时返回 null */
function safeY(b, states) {
  const worst = (y) => {
    let w = Infinity;
    states.forEach((s) => {
      const rots = Array.isArray(s.rot) ? range(s.rot[0], s.rot[1], 5) : [s.rot || 0];
      rots.forEach((rot) => { w = Math.min(w, screenTop(b, Object.assign({}, s, { y, rot }))); });
    });
    return w;
  };
  if (worst(0) < MARGIN) return null;
  let lo = -700, hi = 0;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (worst(mid) >= MARGIN) hi = mid; else lo = mid;
  }
  return Math.round(hi);
}

/**
 * 各类型的"状态"定义——必须与 motion-super.js 的 PLAN.* 保持一致。
 * 改了 PLAN 里的旋转 / 缩放 / 姿态，这里也要同步改。
 */
const KINDS = {
  // PLAN.leap：上升 / 滞空（launcher，rot -4）
  leap: { pose: "launcher", states: [{ rot: -4, sx: 1, sy: 1 }], heroes: ["dunk", "smash", "hammer", "zap", "mushroom"] },
  // PLAN.spin：冲撞式旋转体（skate/turtle/panda，sx=sy=1.04，rot 0→2160）
  // 原地旋转（diver/gear/leaf）不在表里：它们用 kSpin=0.85 且不离地，见文件末尾的"附加检查"
  spin: {
    pose: "launcher", states: [{ rot: [0, 2160], sx: 1.04, sy: 1.04 }],
    heroes: ["skate", "turtle", "panda"], poseOf: { turtle: "strike" },
  },
  // PLAN.blink：头顶现身（strike，rot 38）与终结技（heavy，rot 20）
  blinkAbove: { pose: "strike", states: [{ rot: 38, sx: 1.05 }], heroes: ["fox", "volt", "ping", "dash"] },
  blinkFin: { pose: "heavy", states: [{ rot: 20, sx: 1.05 }], heroes: ["fox", "volt", "ping", "dash"] },
  // PLAN.beam：悬浮聚气（launcher rot -6 是瓶颈，windup rot -10 更宽松）
  beam: { pose: "launcher", states: [{ rot: -6, sx: 1.04, sy: 1.04 }], also: { pose: "windup", states: [{ rot: -10, sx: 1.08, sy: 1.04 }] }, heroes: ["frost", "splash", "spark", "robo", "magnet", "titan", "rock", "drum", "flute", "pepper", "dragon"] },
  // PLAN.dive：命中后的连击（launcher rot -6 / -8）与收招跳回（launcher rot -10）
  diveBeat: { pose: "launcher", states: [{ rot: -6 }, { rot: -8 }], heroes: ["rocket", "nova", "boom", "phoenix", "owl"] },
  diveBack: { pose: "launcher", states: [{ rot: -10, sx: 1, sy: 1 }], heroes: ["rocket", "nova", "boom", "phoenix", "owl"] },
  // 受击者被挑飞（hurt，rot -26）：全部 50 位英雄
  hurt: { pose: "hurt", states: [{ rot: -26 }], heroes: null },
};

/** 从 motion-super.js 里读出当前 LIFT 表 */
function readShipped() {
  const src = fs.readFileSync(SRC, "utf8");
  const s = src.indexOf("var LIFT = {");
  const e = src.indexOf("\n  };", s);
  const blk = src.slice(s, e);
  const out = {};
  const re = /(\w+):\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(blk))) {
    const kind = m[1];
    out[kind] = {};
    for (const kv of m[2].matchAll(/([a-z0-9]+):\s*(-?\d+)/g)) out[kind][kv[1]] = +kv[2];
  }
  return out;
}

(async () => {
  const allHeroes = [...new Set(fs.readdirSync(MOTION_DIR).map((f) => f.split("-")[0]))];
  const shipped = readShipped();
  const computed = {};
  const problems = [];

  for (const [kind, def] of Object.entries(KINDS)) {
    computed[kind] = {};
    const heroes = def.heroes || allHeroes;
    for (const h of heroes) {
      const pose = (def.poseOf && def.poseOf[h]) || def.pose;
      const b = await box(h, pose);
      let v = safeY(b, def.states);
      if (def.also) {
        const b2 = await box(h, def.also.pose);
        const v2 = safeY(b2, def.also.states);
        v = (v === null || v2 === null) ? null : Math.max(v, v2);
      }
      computed[kind][h] = v;
      if (v === null) {
        problems.push(kind + "." + h + "：y=0 时最高点就已超出屏幕，必须缩小或换姿态（表里应写 0 并另想办法）");
        continue;
      }
      const cur = shipped[kind] ? shipped[kind][h] : undefined;
      if (cur === undefined) {
        problems.push(kind + "." + h + "：LIFT 表里缺这一项");
      } else if (cur < v) {
        problems.push(kind + "." + h + "：表里 " + cur + " 比安全值 " + v + " 更激进（会裁切）");
      } else if (cur > v + 12) {
        problems.push(kind + "." + h + "：表里 " + cur + " 比安全值 " + v + " 保守太多（白白浪费高度）");
      }
    }
  }

  for (const [kind, tbl] of Object.entries(computed)) {
    console.log("  " + kind + ": " + JSON.stringify(tbl));
  }

  // 附加检查：原地旋转（diver / gear / leaf）靠 kSpin=0.85 + 不离地保证留在画面内，
  // 它们的旋转体在转满两圈时伸出去的那一端会甩到屏幕上方，改了 kSpin 就要看这里。
  console.log("\n原地旋转（y=0，kSpin=0.85，rot 0→2160 全程最差最高点）：");
  for (const h of ["diver", "gear", "leaf"]) {
    const b1 = await box(h, "launcher");
    const b2 = await box(h, "strike"); // 终结拍换成 strike
    let worst = Infinity, pose = "";
    for (const [b, name] of [[b1, "launcher"], [b2, "strike"]]) {
      for (let rot = 0; rot <= 2160; rot += 5) {
        const t = screenTop(b, { y: 0, rot, sx: 0.85, sy: 0.85 });
        if (t < worst) { worst = t; pose = name; }
      }
    }
    console.log("  " + h.padEnd(7) + " 最差 " + Math.round(worst) + "px（" + pose + "）" + (worst < 0 ? "  ← 会被裁切" : ""));
    if (worst < 0) problems.push("spin(原地)." + h + "：kSpin=0.85 时最差 " + Math.round(worst) + "px，会被屏幕上沿裁切");
  }

  console.log("\n与 motion-super.js 现有 LIFT 表的差异：");
  if (!problems.length) console.log("  无（表现有值都在安全范围内）");
  else problems.forEach((p) => console.log("  ! " + p));

  if (process.argv.includes("--write")) {
    const src = fs.readFileSync(SRC, "utf8");
    const s = src.indexOf("var LIFT = {");
    const e = src.indexOf("\n  };", s);
    const lines = Object.entries(computed).map(([kind, tbl]) => {
      const body = Object.entries(tbl)
        .map(([h, v]) => h + ": " + (v === null ? 0 : v))
        .join(", ");
      return "    " + kind + ": { " + body + " },";
    });
    const next = src.slice(0, s) + "var LIFT = {\n" + lines.join("\n") + src.slice(e);
    fs.writeFileSync(SRC, next);
    console.log("\n已写回 " + SRC + "（注意：注释与排版需要手工整理）");
  }
})().catch((e) => { console.error(e); process.exit(1); });
