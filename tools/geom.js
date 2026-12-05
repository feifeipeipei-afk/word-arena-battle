/**
 * 几何 / 裁切探针：把"当前可见姿态帧的不透明像素包围盒"经完整变换链映射到屏幕坐标，
 * 得到角色真实的屏幕最高点，用来判断大招演出里人物有没有被屏幕顶部裁切。
 *
 * 页面内自检：用同一套矩阵预测帧框（715×520）四个角的 AABB，与浏览器实际 rect 对比，
 * 偏差应为 0.00px；偏差不为 0 说明变换链算错了，结论不可信。
 *
 * 用法：
 *   node geom.js --p1=dunk --p2=frost [--side=p1] [--tag=leap-dunk] [--after=2200]
 *
 * 覆盖全部类型可参考 verify.js 里的 CASES 列表。
 */
const fs = require("fs");
const path = require("path");
const { launch, watchErrors, fileUrl } = require("./harness");

const OUT = path.join(__dirname, "out");
fs.mkdirSync(OUT, { recursive: true });

function arg(name, def) {
  const m = process.argv.find((a) => a.startsWith("--" + name + "="));
  return m ? m.split("=").slice(1).join("=") : def;
}

/** 注入页面的探针：返回每帧两位角色的屏幕包围盒 + 自检偏差 */
function installProbe() {
  const bboxCache = new Map();
  function opaqueBox(img) {
    const src = img.getAttribute("src");
    if (!src) return null;
    if (bboxCache.has(src)) return bboxCache.get(src);
    let box = null;
    try {
      const w = img.naturalWidth || 715, hh = img.naturalHeight || 520;
      const c = document.createElement("canvas");
      c.width = w; c.height = hh;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, w, hh);
      const d = g.getImageData(0, 0, w, hh).data;
      let top = hh, bottom = -1, left = w, right = -1;
      for (let y = 0; y < hh; y++) {
        for (let x = 0; x < w; x++) {
          if (d[(y * w + x) * 4 + 3] > 24) {
            if (y < top) top = y;
            if (y > bottom) bottom = y;
            if (x < left) left = x;
            if (x > right) right = x;
          }
        }
      }
      if (bottom >= 0) {
        const kx = 715 / w, ky = 520 / hh;
        box = { top: top * ky, bottom: bottom * ky, left: left * kx, right: right * kx };
      }
    } catch (e) {
      box = null; // 跨源时 getImageData 会抛错；file:// 需带 --allow-file-access-from-files
    }
    bboxCache.set(src, box);
    return box;
  }

  function mat(el) {
    const t = getComputedStyle(el).transform;
    if (!t || t === "none") return new DOMMatrix();
    return new DOMMatrix(t);
  }
  function withOrigin(m, el) {
    const cs = getComputedStyle(el);
    const w = el.offsetWidth || 715, h = el.offsetHeight || 520;
    const parts = cs.transformOrigin.split(" ");
    const conv = (v, size) => {
      v = v.trim();
      if (v.endsWith("%")) return (parseFloat(v) / 100) * size;
      return parseFloat(v) || 0; // 计算样式里通常已解析成 px
    };
    const ox = conv(parts[0], w), oy = conv(parts[1], h);
    return new DOMMatrix().translate(ox, oy).multiply(m).translate(-ox, -oy);
  }
  // 三个 0x0 锚点还原"actor 本地 → 屏幕"的仿射映射（p2 的 scaleX(-1)、镜头抖动、舞台缩放都包含）
  function baseMatrixOf(actorEl) {
    const pts = [[0, 0], [100, 0], [0, 100]];
    const rects = pts.map(([x, y]) => {
      let m = actorEl.querySelector(".__probe-anchor-" + x + "-" + y);
      if (!m) {
        m = document.createElement("i");
        m.className = "__probe-anchor-" + x + "-" + y;
        m.style.cssText = "position:absolute;left:" + x + "px;top:" + y + "px;width:0;height:0;pointer-events:none;";
        actorEl.appendChild(m);
      }
      const r = m.getBoundingClientRect();
      return { x: r.left, y: r.top };
    });
    const o = rects[0];
    const ux = { x: (rects[1].x - o.x) / 100, y: (rects[1].y - o.y) / 100 };
    const uy = { x: (rects[2].x - o.x) / 100, y: (rects[2].y - o.y) / 100 };
    return new DOMMatrix([ux.x, ux.y, uy.x, uy.y, o.x, o.y]);
  }

  window.__probe = [];
  window.__hud = null;
  window.__maxDev = 0;
  window.__devSample = null;
  const rec = () => {
    const actors = document.querySelectorAll(".bt-actor");
    if (actors.length === 2) {
      if (!window.__hud) {
        const hud = document.querySelector(".bt-hud");
        window.__hud = { hudTop: hud ? hud.getBoundingClientRect().top : null, hudBottom: hud ? hud.getBoundingClientRect().bottom : null };
      }
      const row = { t: Date.now() };
      ["p1", "p2"].forEach((s, i) => {
        const actorEl = actors[i];
        const inner = actorEl.querySelector(".bt-actor-inner");
        const imgs = Array.from(actorEl.querySelectorAll(".wa-frame.wa-on"));
        const base = baseMatrixOf(actorEl);
        let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity, src = null;
        imgs.forEach((img) => {
          const box = opaqueBox(img);
          if (!box) return;
          src = img.getAttribute("src");
          const M = base.multiply(withOrigin(mat(inner), inner)).multiply(withOrigin(mat(img), img));
          // 自检：帧框四角 AABB vs 浏览器实际 rect
          const c4 = [[0, 0], [715, 0], [0, 520], [715, 520]].map(([x, y]) => M.transformPoint({ x, y }));
          const minX = Math.min(...c4.map((p) => p.x)), maxX = Math.max(...c4.map((p) => p.x));
          const minY = Math.min(...c4.map((p) => p.y)), maxY = Math.max(...c4.map((p) => p.y));
          const rr = img.getBoundingClientRect();
          const dev = Math.max(Math.abs(minX - rr.left), Math.abs(minY - rr.top), Math.abs(maxX - rr.right), Math.abs(maxY - rr.bottom));
          if (dev > window.__maxDev) {
            window.__maxDev = dev;
            window.__devSample = { dev: Math.round(dev), src: src.split("/").pop(), pred: [minX, minY, maxX, maxY].map(Math.round), rect: [rr.left, rr.top, rr.right, rr.bottom].map(Math.round) };
          }
          [[box.left, box.top], [box.right, box.top], [box.left, box.bottom], [box.right, box.bottom]].forEach(([x, y]) => {
            const p = M.transformPoint({ x, y });
            if (p.y < top) top = p.y;
            if (p.y > bottom) bottom = p.y;
            if (p.x < left) left = p.x;
            if (p.x > right) right = p.x;
          });
        });
        row[s] = {
          top: top === Infinity ? null : Math.round(top),
          bottom: bottom === -Infinity ? null : Math.round(bottom),
          left: left === Infinity ? null : Math.round(left),
          right: right === -Infinity ? null : Math.round(right),
          src: src ? src.split("/").pop() : null,
        };
      });
      window.__probe.push(row);
    }
    requestAnimationFrame(rec);
  };
  window.addEventListener("DOMContentLoaded", () => requestAnimationFrame(rec));
  window.addEventListener("DOMContentLoaded", () => {
    new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) {
        if (n.nodeType === 1 && n.classList && n.classList.contains("bt-super-cutin")) {
          window.__mark("cutin+" + (n.classList.contains("bt-super-cutin-p2") ? "p2" : "p1"), Date.now());
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
}

(async () => {
  const p1 = arg("p1", "dunk"), p2 = arg("p2", "frost");
  const side = arg("side", "p1"), tag = arg("tag", p1);
  const afterMs = +arg("after", "2200");

  const { browser, page } = await launch();
  const { errors } = watchErrors(page);
  const marks = [];
  await page.exposeFunction("__mark", (name, ts) => marks.push({ name, ts }));
  await page.evaluateOnNewDocument(installProbe);
  await page.goto(fileUrl(`#battle?p1=${p1}&p2=${p2}&demo=show&seed=${arg("seed", "20261202")}`), { waitUntil: "load" });

  const t0 = Date.now();
  let cutinAt = 0;
  while (Date.now() - t0 < 90000) {
    const m = marks.find((x) => x.name === "cutin+" + side);
    if (m) { cutinAt = m.ts; break; }
    await new Promise((r) => setTimeout(r, 15));
  }
  if (!cutinAt) { console.log("没等到大招 cut-in", errors.slice(0, 3)); await browser.close(); process.exit(1); }
  await new Promise((r) => setTimeout(r, afterMs));
  const doneAt = Date.now();
  const probe = await page.evaluate(() => window.__probe);
  const hud = await page.evaluate(() => window.__hud);
  const dev = await page.evaluate(() => ({ max: window.__maxDev || 0, sample: window.__devSample }));
  await browser.close();

  const A = side, V = A === "p1" ? "p2" : "p1";
  const rows = probe
    .filter((r) => r.t >= cutinAt - 200 && r.t <= doneAt)
    .map((r) => ({ t: Math.round(r.t - cutinAt), a: r[A], v: r[V] }));

  console.log("[" + tag + "] 自检最大偏差 = " + dev.max.toFixed(2) + "px" + (dev.max > 1 ? "  ← 偏差过大，结论不可信：" + JSON.stringify(dev.sample) : ""));
  console.log("  HUD: " + JSON.stringify(hud));

  const valid = rows.filter((r) => r.a.top !== null);
  const minA = valid.reduce((b, r) => (r.a.top < b.a.top ? r : b), valid[0]);
  const clipA = valid.filter((r) => r.a.top < 0);
  console.log("  攻击者屏幕最高点 = " + minA.a.top + "px @t=" + minA.t + " (" + minA.a.src + ")" +
    "  被屏幕上沿裁切的帧 = " + clipA.length + "/" + valid.length +
    (clipA.length ? "  时间范围 " + clipA[0].t + "~" + clipA[clipA.length - 1].t : ""));

  const validV = rows.filter((r) => r.v.top !== null);
  if (validV.length) {
    const minV = validV.reduce((b, r) => (r.v.top < b.v.top ? r : b), validV[0]);
    const clipV = validV.filter((r) => r.v.top < 0);
    console.log("  受击者屏幕最高点 = " + minV.v.top + "px @t=" + minV.t + " (" + minV.v.src + ")" +
      "  被裁切的帧 = " + clipV.length + "/" + validV.length);
  }

  const near = (t) => rows.reduce((b, r) => (Math.abs(r.t - t) < Math.abs(b.t - t) ? r : b), rows[0]);
  const hit = near(1320);
  console.log("  命中瞬间 t=" + hit.t + "  攻击者 right=" + hit.a.right + "  受击者 left=" + hit.v.left +
    "  重叠=" + (hit.a.right - hit.v.left) + "px（近战类应为正，远程类为负）");
  if (errors.length) console.log("  !! " + errors.slice(0, 4).join(" | "));

  fs.writeFileSync(path.join(OUT, tag + "-geom.json"), JSON.stringify({ hud, dev, rows }));
})().catch((e) => { console.error(e); process.exit(1); });
