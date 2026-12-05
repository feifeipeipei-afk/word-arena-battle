/**
 * 公共测试脚手架：启动无头 Chrome（file:// 直开 index.html），抓取大招过程的真实时间序列。
 *
 * 用法（需先在本目录执行 npm install）：
 *   const { launch, captureSuper } = require("./harness");
 *
 * 环境变量：
 *   WA_CHROME   浏览器可执行文件路径（默认按 Chrome / Edge 的常见安装位置依次尝试）
 *   WA_GPUFLAGS 设为 1 时附加 GPU 相关启动参数
 */
const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer-core");

const PROJECT = path.join(__dirname, "..");

function findBrowser() {
  const candidates = [
    process.env.WA_CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  const hit = candidates.find((p) => fs.existsSync(p));
  if (!hit) throw new Error("找不到 Chrome / Edge，请用环境变量 WA_CHROME 指定可执行文件路径");
  return hit;
}

function fileUrl(hash) {
  return "file:///" + PROJECT.replace(/\\/g, "/") + "/index.html" + (hash || "");
}

async function launch(extra = {}) {
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: "new",
    defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
    args: [
      "--allow-file-access-from-files",
      "--autoplay-policy=no-user-gesture-required",
      "--hide-scrollbars",
      "--window-size=1920,1080",
      "--force-device-scale-factor=1",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      ...(process.env.WA_GPUFLAGS ? ["--use-angle=d3d11", "--enable-gpu-rasterization", "--ignore-gpu-blocklist", "--enable-zero-copy"] : []),
      ...(extra.args || []),
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  return { browser, page };
}

/** 收集页面错误 / 控制台错误 / 资源加载失败 */
function watchErrors(page) {
  const errors = [];
  const logs = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    const type = m.type();
    if (type === "error" || type === "warning") errors.push("console." + type + ": " + m.text());
    else logs.push(m.text());
  });
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push("http " + r.status() + ": " + r.url());
  });
  return { errors, logs };
}

/**
 * 抓一次大招：等 .bt-super-cutin 出现（= playSuper 开始），之后连续录制 afterMs 毫秒。
 * 返回 { frames: [{t, file}], probe, events, errors, logs }，t 为相对 cut-in 出现时刻的毫秒。
 *
 * opts:
 *   hash        路由，如 "#battle?p1=fox&p2=frost&demo=show&seed=20261202"
 *   outDir      帧输出目录（会先清掉旧的 f*.jpg/png）
 *   side        等待哪一方放大招（"p1" / "p2"）
 *   preMs       cut-in 之前保留多少毫秒的帧
 *   afterMs     cut-in 之后录制多少毫秒
 *   cfg         覆盖 WA.DEFAULT_CONFIG（例如 { maxHp: 300 } 用来触发"大招直接 K.O."）
 *   noScreencast 不录屏（只要探针数据时用，快很多）
 */
async function captureSuper(opts) {
  const {
    hash,
    outDir,
    preMs = 500,
    afterMs = 3200,
    timeoutMs = 60000,
    quality = 88,
    startHook,
  } = opts;
  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    for (const f of fs.readdirSync(outDir)) {
      if (/^f\d+\.(jpg|png)$/.test(f)) fs.unlinkSync(path.join(outDir, f));
    }
  }

  const { browser, page } = await launch();
  const { errors, logs } = watchErrors(page);

  const marks = [];
  await page.exposeFunction("__mark", (name, ts) => marks.push({ name, ts }));
  if (opts.cfg) {
    // 在页面脚本运行之前接管 WA.DEFAULT_CONFIG 的赋值，覆盖血量 / 大招伤害等
    await page.evaluateOnNewDocument((cfg) => {
      let stored;
      window.WA = window.WA || {};
      Object.defineProperty(window.WA, "DEFAULT_CONFIG", {
        configurable: true,
        enumerable: true,
        get() { return stored; },
        set(v) { stored = Object.assign({}, v, cfg); },
      });
    }, opts.cfg);
  }
  await page.evaluateOnNewDocument(() => {
    // 逐帧记录两位角色的 transform / 透明度 / 当前姿态帧 / 是否上锁
    window.__probe = [];
    const rec = () => {
      const a = document.querySelectorAll(".bt-actor");
      if (a.length === 2) {
        const row = { t: Date.now() };
        ["p1", "p2"].forEach((s, i) => {
          const el = a[i];
          const inner = el.querySelector(".bt-actor-inner");
          const on = el.querySelector(".wa-frame.wa-on");
          row[s] = {
            tf: inner ? inner.style.transform : "",
            op: inner ? inner.style.opacity : "",
            src: on ? on.getAttribute("src") : null,
            pk: on ? on.getAttribute("data-pk") : null,
            power: el.classList.contains("wa-power"),
          };
        });
        window.__probe.push(row);
      }
      requestAnimationFrame(rec);
    };
    window.addEventListener("DOMContentLoaded", () => requestAnimationFrame(rec));
  });
  await page.evaluateOnNewDocument(() => {
    window.addEventListener("DOMContentLoaded", () => {
      const obs = new MutationObserver((list) => {
        for (const m of list) {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 && n.classList && n.classList.contains("bt-super-cutin")) {
              window.__mark("cutin+" + (n.classList.contains("bt-super-cutin-p2") ? "p2" : "p1"), Date.now());
            }
          }
          for (const n of m.removedNodes) {
            if (n.nodeType === 1 && n.classList && n.classList.contains("bt-super-cutin")) {
              window.__mark("cutin-", Date.now());
            }
          }
        }
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    });
  });

  const client = await page.createCDPSession();
  const frames = [];
  let armed = false;
  client.on("Page.screencastFrame", async (ev) => {
    const ts = ev.metadata.timestamp * 1000;
    frames.push({ ts, data: ev.data });
    if (!armed) {
      const cutoff = ts - (preMs + 1500);
      while (frames.length && frames[0].ts < cutoff) frames.shift();
    }
    try {
      await client.send("Page.screencastFrameAck", { sessionId: ev.sessionId });
    } catch (e) {
      /* 页面已关闭 */
    }
  });

  await page.goto(fileUrl(hash), { waitUntil: "load" });
  if (startHook) await startHook(page);
  const useScreencast = !opts.noScreencast && !!outDir;
  if (useScreencast) {
    await client.send("Page.startScreencast", {
      format: "jpeg", quality, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1,
    });
  }

  const t0 = Date.now();
  let cutinAt = 0;
  const wantSide = opts.side || "p1";
  while (Date.now() - t0 < timeoutMs) {
    const m = marks.find((x) => x.name === "cutin+" + wantSide);
    if (m) {
      cutinAt = m.ts;
      armed = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  if (!cutinAt) {
    if (useScreencast) await client.send("Page.stopScreencast");
    await browser.close();
    throw new Error("超时：没有等到大招 cut-in。errors=" + JSON.stringify(errors.slice(0, 5)));
  }
  await new Promise((r) => setTimeout(r, afterMs));
  if (useScreencast) await client.send("Page.stopScreencast");
  const doneAt = Date.now();
  let probe = [];
  try {
    probe = await page.evaluate(() => window.__probe);
  } catch (e) {
    /* ignore */
  }
  probe = probe
    .filter((r) => r.t >= cutinAt - preMs && r.t <= doneAt)
    .map((r) => ({ t: Math.round(r.t - cutinAt), p1: r.p1, p2: r.p2 }));

  const kept = frames.filter((f) => f.ts >= cutinAt - preMs && f.ts <= doneAt);
  const result = [];
  if (outDir) {
    kept.forEach((f, i) => {
      const t = Math.round(f.ts - cutinAt);
      const file = path.join(outDir, "f" + String(i).padStart(4, "0") + ".jpg");
      fs.writeFileSync(file, Buffer.from(f.data, "base64"));
      result.push({ t, file });
    });
  }
  await browser.close();
  return {
    frames: result,
    probe,
    events: marks.map((m) => ({ name: m.name, t: m.ts - cutinAt })),
    errors,
    logs,
  };
}

module.exports = { launch, captureSuper, watchErrors, fileUrl, findBrowser, PROJECT };
