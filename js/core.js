/**
 * core.js —— 基础设施：DOM 小工具 / 本地存储 / 词表 / 闯关 / 错词本 / 文本解析
 * ------------------------------------------------------------------
 * 全局命名空间 WA（window.WA），所有模块都挂在它下面，按 index.html 中的
 * 脚本顺序依次加载，无需构建工具，双击 index.html 即可运行。
 */
(function (global) {
  "use strict";

  var WA = (global.WA = global.WA || {});

  /* ============================================================
   * 1. DOM 小工具
   * ============================================================ */

  /**
   * h("div", { class: "x", onclick: fn }, child1, child2)
   * 极简 hyperscript：创建元素、设置属性、挂子节点。
   */
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (key) {
        var val = props[key];
        if (val == null || val === false) return;
        if (key === "class") {
          el.className = val;
        } else if (key === "style" && typeof val === "object") {
          Object.assign(el.style, val);
        } else if (key === "dataset") {
          Object.assign(el.dataset, val);
        } else if (key === "html") {
          el.innerHTML = val;
        } else if (key.indexOf("on") === 0 && typeof val === "function") {
          el.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (key in el && typeof val !== "string") {
          el[key] = val;
        } else {
          el.setAttribute(key, val === true ? "" : String(val));
        }
      });
    }
    appendChildren(el, Array.prototype.slice.call(arguments, 2));
    return el;
  }

  function appendChildren(el, list) {
    list.forEach(function (child) {
      if (child == null || child === false) return;
      if (Array.isArray(child)) {
        appendChildren(el, child);
      } else {
        el.appendChild(
          typeof child === "object" ? child : document.createTextNode(String(child)),
        );
      }
    });
  }

  /** 绑定"点一下"：用 pointerdown 响应更快（触屏大屏场景），并做 250ms 防连点。 */
  function onTap(el, fn) {
    var last = 0;
    function handler(ev) {
      if (ev.button !== undefined && ev.button > 0) return; // 只认左键 / 触摸
      var now = performance.now();
      if (now - last < 250) return;
      last = now;
      fn(ev);
    }
    el.addEventListener("pointerdown", handler);
    return function () {
      el.removeEventListener("pointerdown", handler);
    };
  }

  /** 重新触发一次 CSS 动画：先摘 class、强制回流、再加回去。 */
  function restartAnim(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function uid(prefix) {
    return (
      (prefix || "") + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
    );
  }

  /* ============================================================
   * 2. 通用数学 / 随机
   * ============================================================ */

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  /** 可复现的伪随机数（mulberry32 变体），用于电脑 AI 与演示模式。 */
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 1831565813) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Fisher-Yates 洗牌，返回新数组。 */
  function shuffle(list, rng) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      if (j < 0) j = 0;
      if (j > i) j = i;
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function otherPlayer(id) {
    return id === "p1" ? "p2" : "p1";
  }

  /** 在数组里随机挑一个"不是 exclude"的值。 */
  function pickOther(exclude, list) {
    var pool = [];
    for (var i = 0; i < list.length; i++) if (list[i] !== exclude) pool.push(list[i]);
    if (!pool.length) return exclude;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** 循环取下一个（下标 +1，超出回到开头）。 */
  function nextInList(current, list) {
    if (!list || !list.length) return current;
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === current) {
        idx = i;
        break;
      }
    }
    return list[(idx + 1) % list.length];
  }

  /* ============================================================
   * 3. 英雄 / 学院 / 配图查询
   * ============================================================ */

  /** 取英雄对象；id 无效时退回 fallback，再退回第一位英雄。 */
  function getHero(id, fallback) {
    return (
      (id && WA.HEROES[id]) ||
      WA.HEROES[fallback || "blaze"] ||
      WA.HEROES[WA.HERO_ORDER[0]]
    );
  }

  /** 按学院（元素）筛英雄。 */
  function heroesOfSchool(schoolId) {
    var out = [];
    WA.HERO_ORDER.forEach(function (id) {
      var hero = WA.HEROES[id];
      if (hero && hero.element === schoolId) out.push(hero);
    });
    return out;
  }

  /** 英雄 id 合法性：1~20 位，小写字母开头，只含小写字母和数字。 */
  function isHeroId(id) {
    if (typeof id !== "string" || id.length < 1 || id.length > 20) return false;
    var first = id.charAt(0);
    if (first < "a" || first > "z") return false;
    for (var i = 0; i < id.length; i++) {
      var c = id.charAt(i);
      var isLower = c >= "a" && c <= "z";
      var isDigit = c >= "0" && c <= "9";
      if (!isLower && !isDigit) return false;
    }
    return true;
  }

  /** 单词对应的配图 key：优先用词表里写的 pic，其次按英文单词自动匹配。 */
  function picKeyOf(word) {
    if (word.pic) return word.pic;
    var en = String(word.en || "").toLowerCase();
    return WA.PICS[en] ? en : null;
  }

  /** 配图 key → 图片地址（没有则空串）。 */
  function picUrl(key) {
    return (key && WA.PICS[key]) || "";
  }

  /* ============================================================
   * 4. 本地存储（localStorage，带内存兜底）
   * ============================================================ */

  var KEY_LISTS = "wordarena.lists.v1";
  var KEY_SETTINGS = "wordarena.settings.v1";
  var KEY_CAMPAIGN = "wa.campaign.v1";
  var KEY_WRONGBOOK = "wa.wrongbook.v1";
  var memoryStore = {};

  function storage() {
    try {
      if (typeof localStorage !== "undefined") return localStorage;
    } catch (e) {
      /* 隐私模式等场景：走内存兜底 */
    }
    return null;
  }

  function readRaw(key) {
    try {
      var ls = storage();
      if (ls && typeof ls.getItem === "function") return ls.getItem(key);
    } catch (e) {
      /* ignore */
    }
    return Object.prototype.hasOwnProperty.call(memoryStore, key)
      ? memoryStore[key]
      : null;
  }

  function writeRaw(key, value) {
    memoryStore[key] = value;
    try {
      var ls = storage();
      if (ls && typeof ls.setItem === "function") ls.setItem(key, value);
    } catch (e) {
      /* ignore */
    }
  }

  /* ============================================================
   * 5. 词表（内置 9 份 + 用户自建）
   * ============================================================ */

  function cleanWord(w) {
    var out = { en: w.en, zh: w.zh };
    if (typeof w.pic === "string" && w.pic !== "") out.pic = w.pic;
    return out;
  }

  function normalizeList(list) {
    return {
      id: list.id,
      name: list.name,
      grade: list.grade,
      unit: list.unit,
      builtin: list.builtin,
      createdAt: list.createdAt,
      updatedAt: list.updatedAt,
      words: list.words.map(cleanWord),
    };
  }

  function isBuiltinId(id) {
    return id.indexOf("builtin-") === 0;
  }

  function normalizeGrade(grade) {
    return grade === "小学" || grade === "初中" || grade === "高中" || grade === "其他"
      ? grade
      : "其他";
  }

  /** 读用户词表（做一遍合法性清洗）。 */
  function loadUserLists() {
    var raw = readRaw(KEY_LISTS);
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var out = [];
      parsed.forEach(function (item) {
        if (!item || typeof item !== "object") return;
        if (typeof item.id !== "string" || typeof item.name !== "string") return;
        if (!Array.isArray(item.words)) return;
        out.push({
          id: item.id,
          name: item.name,
          grade: normalizeGrade(item.grade),
          unit: typeof item.unit === "string" ? item.unit : "",
          words: item.words
            .filter(function (w) {
              return w && typeof w.en === "string" && typeof w.zh === "string";
            })
            .map(cleanWord),
          builtin: false,
          createdAt: typeof item.createdAt === "number" ? item.createdAt : 0,
          updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : 0,
        });
      });
      return out;
    } catch (e) {
      return [];
    }
  }

  function saveUserLists(lists) {
    writeRaw(KEY_LISTS, JSON.stringify(lists));
  }

  /** 全部词表：内置在前，用户词表按最近修改时间倒序。 */
  function getLists() {
    var builtin = WA.BUILTIN_LISTS.map(function (list) {
      var copy = normalizeList(list);
      copy.builtin = true;
      copy.unit = list.unit || "示例词表";
      copy.createdAt = 0;
      copy.updatedAt = 0;
      return copy;
    });
    var mine = loadUserLists().slice();
    mine.sort(function (a, b) {
      return b.updatedAt - a.updatedAt;
    });
    return builtin.concat(mine);
  }

  function getListById(id) {
    var all = getLists();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function makeListId(taken) {
    var id;
    do {
      id =
        "wl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    } while (taken.has(id));
    return id;
  }

  /** 新增或覆盖一份用户词表（内置词表不可改）。 */
  function saveList(list) {
    if (list.builtin || isBuiltinId(list.id)) return;
    var mine = loadUserLists();
    var now = Date.now();
    var record = normalizeList(list);
    record.builtin = false;
    record.updatedAt = now;
    if (!record.id) {
      var taken = new Set(
        getLists().map(function (l) {
          return l.id;
        }),
      );
      record.id = makeListId(taken);
    }
    var replaced = false;
    for (var i = 0; i < mine.length; i++) {
      if (mine[i].id === record.id) {
        mine[i] = record;
        replaced = true;
        break;
      }
    }
    if (!replaced) mine.push(record);
    saveUserLists(mine);
  }

  function deleteList(id) {
    if (isBuiltinId(id)) return;
    saveUserLists(
      loadUserLists().filter(function (l) {
        return l.id !== id;
      }),
    );
  }

  /** 导出用户词表为 JSON 文本。 */
  function exportLists(lists) {
    return JSON.stringify({
      app: "word-arena",
      version: 1,
      exportedAt: Date.now(),
      lists: lists.map(function (l) {
        var copy = normalizeList(l);
        copy.builtin = false;
        return copy;
      }),
    });
  }

  /** 导入 JSON 文本，返回 { added, skipped, error }。 */
  function importLists(text) {
    var data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return { added: 0, skipped: 0, error: "词表数据不是有效的 JSON" };
    }
    var raw;
    if (Array.isArray(data)) raw = data;
    else if (data && typeof data === "object" && Array.isArray(data.lists)) raw = data.lists;
    else return { added: 0, skipped: 0, error: "词表数据格式不对" };

    var taken = new Set(
      getLists().map(function (l) {
        return l.id;
      }),
    );
    var mine = loadUserLists();
    var added = 0;
    var skipped = 0;
    var now = Date.now();

    raw.forEach(function (item) {
      var list = sanitizeImportedList(item, taken, now);
      if (!list) {
        skipped += 1;
        return;
      }
      taken.add(list.id);
      mine.push(list);
      added += 1;
    });
    saveUserLists(mine);
    return { added: added, skipped: skipped, error: null };
  }

  function sanitizeImportedList(item, taken, now) {
    if (!item || typeof item !== "object") return null;
    if (typeof item.name !== "string" || item.name.trim() === "") return null;
    if (!Array.isArray(item.words)) return null;
    var words = [];
    for (var i = 0; i < item.words.length; i++) {
      var w = item.words[i];
      if (!w || typeof w.en !== "string" || typeof w.zh !== "string") return null;
      if (w.en.trim() === "" || w.zh.trim() === "") return null;
      words.push(cleanWord(w));
    }
    var id = typeof item.id === "string" && item.id.trim() !== "" ? item.id : makeListId(taken);
    if (taken.has(id)) id = makeListId(taken);
    return {
      id: id,
      name: item.name,
      grade: normalizeGrade(item.grade),
      unit: typeof item.unit === "string" ? item.unit : "",
      words: words,
      builtin: false,
      createdAt: typeof item.createdAt === "number" ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : now,
    };
  }

  /** 出 4 选 1 至少需要 4 个不同的英文和 4 个不同的中文。 */
  function validateWords(words) {
    var en = new Set();
    var zh = new Set();
    words.forEach(function (w) {
      en.add(w.en.toLowerCase());
      zh.add(w.zh);
    });
    return en.size < 4 || zh.size < 4 ? "至少要 4 个不同的词才能出 4 选 1" : null;
  }

  /** 词表是否可用于开战（至少 4 个词）。 */
  function isListUsable(list) {
    return !!(list && list.words && list.words.length >= 4);
  }

  /** 选一份能用的词表：优先指定 id，其次内置，最后任意。 */
  function resolveList(preferredId) {
    var all = getLists();
    var i;
    if (preferredId) {
      for (i = 0; i < all.length; i++) {
        if (all[i].id === preferredId && isListUsable(all[i])) return all[i];
      }
    }
    for (i = 0; i < all.length; i++) {
      if (all[i].builtin && isListUsable(all[i])) return all[i];
    }
    for (i = 0; i < all.length; i++) {
      if (isListUsable(all[i])) return all[i];
    }
    return all[0];
  }

  /* ============================================================
   * 6. 词表文本解析（粘贴 Excel 两列也能识别）
   * ============================================================ */

  var CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff]/;
  var SEPARATORS = ",，:：-—=、/";

  function isSeparator(ch) {
    return SEPARATORS.indexOf(ch) >= 0 || /\s/.test(ch);
  }

  function trimTail(t) {
    var end = t.length;
    while (end > 0 && isSeparator(t.charAt(end - 1))) end -= 1;
    return t.slice(0, end);
  }

  function trimHead(t) {
    var start = 0;
    while (start < t.length && isSeparator(t.charAt(start))) start += 1;
    return t.slice(start);
  }

  function isCjk(ch) {
    var code = ch.charCodeAt(0);
    return (code >= 19968 && code <= 40959) || (code >= 13312 && code <= 19903);
  }

  function isLatinLetter(ch) {
    return (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z");
  }

  function firstNonSpace(t) {
    for (var i = 0; i < t.length; i++) if (!/\s/.test(t.charAt(i))) return i;
    return -1;
  }

  function firstCjk(t) {
    for (var i = 0; i < t.length; i++) if (isCjk(t.charAt(i))) return i;
    return -1;
  }

  function firstLatin(t) {
    for (var i = 0; i < t.length; i++) if (isLatinLetter(t.charAt(i))) return i;
    return -1;
  }

  function normalizeEn(t) {
    return trimTail(t).replace(/\s+/g, " ").trim();
  }

  function normalizeZh(t) {
    return trimHead(t).trim();
  }

  /** 一行里既有英文又有中文时，自动切出 { en, zh }。 */
  function splitLine(line) {
    var first = firstNonSpace(line);
    if (first < 0) return { en: "", zh: "" };
    if (isCjk(line.charAt(first))) {
      // 中文开头：找第一个英文字母作为分界
      var latin = firstLatin(line);
      if (latin < 0) return { en: "", zh: normalizeZh(line) };
      return { en: line.slice(latin), zh: line.slice(0, latin) };
    }
    // 英文开头：找第一个中文字符；若中文字符落在某个英文单词中间，则回退到该单词开头
    var cjk = firstCjk(line);
    if (cjk < 0) return { en: line, zh: "" };
    var cut = cjk;
    var back = cjk;
    while (back > 0 && isLatinLetter(line.charAt(back - 1))) back--;
    if (back < cjk) {
      var prefix = line.slice(0, back);
      if (normalizeEn(prefix) !== "") cut = back;
    }
    return { en: line.slice(0, cut), zh: line.slice(cut) };
  }

  function splitByTab(line) {
    var idx = line.indexOf("\t");
    return idx >= 0
      ? { en: line.slice(0, idx), zh: line.slice(idx + 1) }
      : splitLine(line);
  }

  /**
   * 解析词表文本。
   * 返回 { words, errors, duplicates }：
   *   words      识别成功的词
   *   errors     有问题的行（缺英文 / 缺中文 / 英文里混了中文）
   *   duplicates 被合并掉的重复英文
   */
  function parseWordText(text) {
    var words = [];
    var errors = [];
    var duplicates = [];
    var seen = new Set();
    var lines = String(text)
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n");

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var trimmed = raw.trim();
      if (trimmed === "" || trimmed.charAt(0) === "#") continue;
      var parts = splitByTab(raw);
      var en = normalizeEn(parts.en);
      var zh = normalizeZh(parts.zh);
      if (en === "") {
        errors.push({ line: i + 1, text: raw, reason: "缺英文" });
        continue;
      }
      if (zh === "") {
        errors.push({ line: i + 1, text: raw, reason: "缺中文" });
        continue;
      }
      if (CJK_RE.test(en)) {
        errors.push({ line: i + 1, text: raw, reason: "英文里有中文" });
        continue;
      }
      var key = en.toLowerCase();
      if (seen.has(key)) {
        duplicates.push(en);
        continue;
      }
      seen.add(key);
      words.push({ en: en, zh: zh });
    }
    return { words: words, errors: errors, duplicates: duplicates };
  }

  /** 词表 → 可编辑文本（英文 + Tab + 中文）。 */
  function wordsToText(words) {
    return words
      .map(function (w) {
        return w.en + "\t" + w.zh;
      })
      .join("\n");
  }

  /* ============================================================
   * 7. 设置（规则数值 / 英雄 / 名字 / 音量 / 电脑难度）
   * ============================================================ */

  function defaultSettings() {
    return {
      config: Object.assign({}, WA.DEFAULT_CONFIG, {
        damageLadder: WA.DEFAULT_CONFIG.damageLadder.slice(),
      }),
      lastListId: null,
      chars: { p1: "blaze", p2: "frost" },
      names: { p1: "", p2: "" },
      muted: false,
      bgm: true,
      fxPlus: true, // 「华丽动效」层开关（关闭后与原作动效完全一致）
      rev: 3,
    };
  }

  function loadSettings() {
    var s = defaultSettings();
    var raw = readRaw(KEY_SETTINGS);
    if (!raw) return s;
    try {
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return s;

      if (typeof saved.muted === "boolean") s.muted = saved.muted;
      if (typeof saved.bgm === "boolean") s.bgm = saved.bgm;
      if (typeof saved.fxPlus === "boolean") s.fxPlus = saved.fxPlus;
      if (typeof saved.botDifficulty === "string") s.botDifficulty = saved.botDifficulty;
      if (saved.opponent === "human" || saved.opponent === "bot") {
        s.opponent = saved.opponent;
      }
      if (saved.botRecord && typeof saved.botRecord === "object") {
        var record = {};
        Object.keys(saved.botRecord)
          .slice(0, 20)
          .forEach(function (key) {
            var r = saved.botRecord[key];
            if (!r || typeof r.win !== "number" || typeof r.lose !== "number") return;
            record[key] = {
              win: Math.max(0, Math.floor(r.win)),
              lose: Math.max(0, Math.floor(r.lose)),
            };
          });
        s.botRecord = record;
      }

      if (saved.lastListId === null || typeof saved.lastListId === "string") {
        s.lastListId = saved.lastListId;
      }
      if (saved.names && typeof saved.names === "object") {
        if (typeof saved.names.p1 === "string") s.names.p1 = saved.names.p1;
        if (typeof saved.names.p2 === "string") s.names.p2 = saved.names.p2;
      }
      if (saved.chars && typeof saved.chars === "object") {
        s.chars.p1 = isHeroId(saved.chars.p1) ? saved.chars.p1 : "blaze";
        s.chars.p2 = isHeroId(saved.chars.p2) ? saved.chars.p2 : "frost";
      }
      if (saved.config && typeof saved.config === "object") {
        var c = saved.config;
        if (typeof c.maxHp === "number") s.config.maxHp = c.maxHp;
        if (typeof c.timePerQuestion === "number") {
          s.config.timePerQuestion = c.timePerQuestion;
        }
        if (Array.isArray(c.damageLadder) && c.damageLadder.length > 0) {
          var ladder = [];
          c.damageLadder.forEach(function (v) {
            if (typeof v === "number") ladder.push(v);
          });
          if (ladder.length > 0) s.config.damageLadder = ladder;
        }
        if (typeof c.wrongHeal === "number") s.config.wrongHeal = c.wrongHeal;
        if (typeof c.superCharge === "number") s.config.superCharge = c.superCharge;
        if (typeof c.superDamage === "number") s.config.superDamage = c.superDamage;
        if (typeof c.shields === "number") s.config.shields = c.shields;
        if (typeof c.feedbackMs === "number") s.config.feedbackMs = c.feedbackMs;
        if (
          c.mode === "en2zh" ||
          c.mode === "zh2en" ||
          c.mode === "mixed" ||
          c.mode === "picture"
        ) {
          s.config.mode = c.mode;
        }
        if (typeof c.retryWrong === "boolean") s.config.retryWrong = c.retryWrong;
        if (typeof c.speakInBattle === "boolean") {
          s.config.speakInBattle = c.speakInBattle;
        }
      }

      if (typeof saved.rev === "number") s.rev = saved.rev;
      // 旧版本存档：强制回到"看图"题型
      if (typeof saved.rev !== "number" || saved.rev < 3) {
        s.config.mode = "picture";
        s.rev = 3;
      }
      return s;
    } catch (e) {
      return defaultSettings();
    }
  }

  function saveSettings(settings) {
    try {
      writeRaw(KEY_SETTINGS, JSON.stringify(settings));
    } catch (e) {
      /* ignore */
    }
  }

  /** 复制一份规则配置（数组要深拷贝）。 */
  function cloneConfig(config, speakInBattle) {
    return {
      maxHp: config.maxHp,
      timePerQuestion: config.timePerQuestion,
      damageLadder: config.damageLadder.slice(),
      wrongHeal: config.wrongHeal,
      superCharge: config.superCharge,
      superDamage: config.superDamage,
      shields: config.shields,
      feedbackMs: config.feedbackMs,
      mode: config.mode,
      retryWrong: config.retryWrong,
      speakInBattle:
        speakInBattle !== undefined ? speakInBattle : config.speakInBattle,
      // 新增战斗要素数值：缺省时让 engine.js 的兜底逻辑去补默认值
      staggerMs: config.staggerMs,
      counterMultiplier: config.counterMultiplier,
      clashWindowMs: config.clashWindowMs,
      justGuardWindow: config.justGuardWindow,
      justGuardDamage: config.justGuardDamage,
    };
  }

  /* ============================================================
   * 8. 电脑对手难度
   * ============================================================ */

  var BOT_LEVELS = [
    {
      id: "xuezha",
      nameZh: "学渣",
      descZh: "答得慢，错一半",
      profile: { accuracy: 0.45, minMs: 3500, maxMs: 6000, superDelayMs: 800 },
    },
    {
      id: "xuedi",
      nameZh: "学弟",
      descZh: "偶尔蒙对",
      profile: { accuracy: 0.6, minMs: 2800, maxMs: 5000, superDelayMs: 650 },
    },
    {
      id: "tongzhuo",
      nameZh: "同桌",
      descZh: "和你差不多",
      profile: { accuracy: 0.72, minMs: 2200, maxMs: 4000, superDelayMs: 520 },
    },
    {
      id: "kedaibiao",
      nameZh: "课代表",
      descZh: "很少出错",
      profile: { accuracy: 0.85, minMs: 1600, maxMs: 3000, superDelayMs: 400 },
    },
    {
      id: "xueba",
      nameZh: "学霸",
      descZh: "又快又准",
      profile: { accuracy: 0.95, minMs: 1200, maxMs: 2200, superDelayMs: 280 },
    },
  ];
  var DEFAULT_BOT_ID = "tongzhuo";

  function getBotLevel(id) {
    for (var i = 0; i < BOT_LEVELS.length; i++) {
      if (BOT_LEVELS[i].id === id) return BOT_LEVELS[i];
    }
    for (var j = 0; j < BOT_LEVELS.length; j++) {
      if (BOT_LEVELS[j].id === DEFAULT_BOT_ID) return BOT_LEVELS[j];
    }
    return BOT_LEVELS[0];
  }

  /* ============================================================
   * 9. 单人闯关（50 关，难度随关卡线性上升，每 10 关一个 Boss）
   * ============================================================ */

  var MAX_LEVEL = 50;
  var LEVELS_PER_PAGE = 10;
  var LEVEL_PAGES = 5;

  function clampLevel(level) {
    if (level < 1) return 1;
    if (level > MAX_LEVEL) return MAX_LEVEL;
    return Math.floor(level);
  }

  /** 按关卡轮流安排对手（避免和玩家选同一个英雄）。 */
  function pickOpponent(level, heroIds, playerHeroId) {
    var lv = clampLevel(level);
    if (!heroIds || !heroIds.length) return playerHeroId;
    var slot = (lv - 1) % heroIds.length;
    var pick = heroIds[slot];
    if (pick !== playerHeroId) return pick;
    var alt = heroIds[(slot + Math.floor(heroIds.length / 2)) % heroIds.length];
    return alt !== playerHeroId
      ? alt
      : heroIds[(slot + 1) % heroIds.length];
  }

  /** 生成某一关的参数：对手、是否 Boss、电脑的准确率 / 答题耗时 / 放大招延迟。 */
  function levelSpec(level, heroIds, playerHeroId) {
    var lv = clampLevel(level);
    var t = (lv - 1) / (MAX_LEVEL - 1);
    var boss = lv % 10 === 0;
    var accuracy = lerp(0.45, 0.95, t);
    var minMs = lerp(3500, 1200, t);
    var maxMs = lerp(6000, 2200, t);
    var superDelayMs = lerp(800, 280, t);
    if (boss && lv < MAX_LEVEL) {
      accuracy = Math.min(0.99, accuracy + 0.08);
      minMs *= 0.75;
      maxMs *= 0.75;
      superDelayMs *= 0.55;
    }
    return {
      level: lv,
      opponent: pickOpponent(lv, heroIds, playerHeroId),
      boss: boss,
      profile: {
        accuracy: accuracy,
        minMs: Math.round(minMs),
        maxMs: Math.round(maxMs),
        superDelayMs: Math.round(superDelayMs),
      },
    };
  }

  /** 过关评星：赢 + 正确率 ≥90% 且剩余血量 ≥一半 → 3 星；≥80% → 2 星；否则 1 星。 */
  function starsFor(summary, maxHp) {
    if (summary.winner !== "p1") return 0;
    var p1 = summary.players.p1;
    var half = (maxHp && maxHp > 0 ? maxHp : WA.DEFAULT_CONFIG.maxHp) / 2;
    if (p1.accuracy >= 0.9 && p1.hpLeft >= half) return 3;
    if (p1.accuracy >= 0.8) return 2;
    return 1;
  }

  function emptyCampaign() {
    return { unlocked: 1, stars: {} };
  }

  function loadCampaign() {
    var data = emptyCampaign();
    var raw = readRaw(KEY_CAMPAIGN);
    if (!raw) return data;
    try {
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return data;
      if (typeof saved.unlocked === "number" && saved.unlocked >= 1) {
        data.unlocked = Math.min(MAX_LEVEL, Math.floor(saved.unlocked));
      }
      if (saved.stars && typeof saved.stars === "object") {
        Object.keys(saved.stars).forEach(function (key) {
          var lv = +key;
          var stars = saved.stars[key];
          if (lv !== (lv | 0) || lv < 1 || lv > MAX_LEVEL) return;
          if (typeof stars !== "number") return;
          data.stars[lv] = clamp(Math.floor(stars), 0, 3);
        });
      }
      return data;
    } catch (e) {
      return emptyCampaign();
    }
  }

  function saveCampaign(campaign) {
    try {
      var stars = {};
      Object.keys(campaign.stars).forEach(function (key) {
        var lv = +key;
        var v = campaign.stars[key];
        if (lv >= 1 && lv <= MAX_LEVEL && typeof v === "number") stars[lv] = v;
      });
      writeRaw(KEY_CAMPAIGN, JSON.stringify({ unlocked: campaign.unlocked, stars: stars }));
    } catch (e) {
      /* ignore */
    }
  }

  /** 记录一次闯关结果：更新最高星级并解锁下一关。 */
  function applyCampaignResult(campaign, level, stars) {
    var next = { unlocked: campaign.unlocked, stars: Object.assign({}, campaign.stars) };
    if (level < 1 || level > MAX_LEVEL || level > next.unlocked) return next;
    var s = clamp(Math.floor(stars), 0, 3);
    var old = typeof next.stars[level] === "number" ? next.stars[level] : 0;
    if (s > old) next.stars[level] = s;
    if (s > 0) {
      var unlockTo = level >= MAX_LEVEL ? MAX_LEVEL : level + 1;
      if (unlockTo > next.unlocked) next.unlocked = unlockTo;
    }
    return next;
  }

  function levelPageOf(level) {
    var lv = clampLevel(level);
    return Math.floor((lv - 1) / LEVELS_PER_PAGE);
  }

  function clampPage(page) {
    if (page < 0) return 0;
    if (page > LEVEL_PAGES - 1) return LEVEL_PAGES - 1;
    return page;
  }

  function levelsOfPage(page) {
    var first = clampPage(page) * LEVELS_PER_PAGE + 1;
    var out = [];
    for (var i = 0; i < LEVELS_PER_PAGE; i++) {
      var lv = first + i;
      if (lv <= MAX_LEVEL) out.push(lv);
    }
    return out;
  }

  function isBossLevel(level) {
    return level > 0 && level % 10 === 0;
  }

  /** 组装一场闯关对局所需的全部参数。 */
  function buildCampaignBattle(opts) {
    var heroIds = Object.keys(WA.HEROES);
    var playerHero = getHero(opts.playerHero).id;
    var spec = levelSpec(opts.level, heroIds, playerHero);
    var list = resolveList(opts.lastListId);
    var opponent = getHero(spec.opponent);
    return {
      solo: { kind: "campaign", profile: spec.profile, level: spec.level },
      listId: list.id,
      listName: list.name,
      words: list.words.map(cleanWord),
      config: cloneConfig(opts.config, false),
      chars: { p1: playerHero, p2: spec.opponent },
      names: {
        p1: opts.playerName || "",
        p2: "第 " + spec.level + " 关 · " + opponent.nameZh,
      },
    };
  }

  /* ============================================================
   * 10. 错词本（最多 500 条，按错误次数排序展示）
   * ============================================================ */

  var WRONGBOOK_MAX = 500;

  function cleanWrongEntry(entry) {
    var out = {
      en: entry.en,
      zh: entry.zh,
      box: entry.box,
      dueAt: entry.dueAt,
      wrong: entry.wrong,
    };
    if (typeof entry.pic === "string" && entry.pic !== "") out.pic = entry.pic;
    return out;
  }

  function loadWrongBook() {
    var raw = readRaw(KEY_WRONGBOOK);
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var out = [];
      for (var i = 0; i < parsed.length; i++) {
        var item = parsed[i];
        if (!item || typeof item !== "object") continue;
        if (typeof item.en !== "string" || item.en.trim() === "") continue;
        if (typeof item.zh !== "string") continue;
        if (typeof item.box !== "number") continue;
        if (typeof item.dueAt !== "number") continue;
        if (typeof item.wrong !== "number") continue;
        out.push({
          en: item.en,
          zh: item.zh,
          box: clamp(Math.floor(item.box), 0, 4),
          dueAt: item.dueAt,
          wrong: Math.max(0, Math.floor(item.wrong)),
          pic: typeof item.pic === "string" && item.pic !== "" ? item.pic : undefined,
        });
        if (out.length >= WRONGBOOK_MAX) break;
      }
      return out;
    } catch (e) {
      return [];
    }
  }

  function saveWrongBook(book) {
    try {
      var list = book.map(cleanWrongEntry);
      while (list.length > WRONGBOOK_MAX) list.shift();
      writeRaw(KEY_WRONGBOOK, JSON.stringify(list));
    } catch (e) {
      /* ignore */
    }
  }

  function findWordIndex(book, en) {
    var key = en.toLowerCase();
    for (var i = 0; i < book.length; i++) {
      if (book[i].en.toLowerCase() === key) return i;
    }
    return -1;
  }

  /** 把一局里 p1 答错的词并入错词本（已有则错误次数 +1）。 */
  function addMissedToWrongBook(book, summary, now) {
    var missed = summary.players.p1.missedWords;
    if (!missed || !missed.length) return book;
    var next = book.map(cleanWrongEntry);
    missed.forEach(function (word) {
      var idx = findWordIndex(next, word.en);
      if (idx < 0) {
        var entry = { en: word.en, zh: word.zh, box: 0, dueAt: now, wrong: 1 };
        if (typeof word.pic === "string" && word.pic !== "") entry.pic = word.pic;
        next.push(entry);
        return;
      }
      var old = next[idx];
      old.box = 0;
      old.dueAt = now;
      old.wrong += 1;
      old.zh = word.zh;
      if (typeof word.pic === "string" && word.pic !== "") old.pic = word.pic;
    });
    while (next.length > WRONGBOOK_MAX) next.shift();
    return next;
  }

  /* ============================================================
   * 11. 展示用格式化
   * ============================================================ */

  function fmtPercent(v) {
    if (!isFinite(v) || v < 0) return "0%";
    return Math.round(v * 100) + "%";
  }

  function fmtDuration(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var min = Math.floor(total / 60);
    var sec = total % 60;
    return min <= 0 ? sec + " 秒" : min + " 分 " + sec + " 秒";
  }

  function fmtDate(d) {
    var pad = function (n) {
      return (n < 10 ? "0" : "") + n;
    };
    var date = d || new Date();
    return (
      String(date.getFullYear()) +
      pad(date.getMonth() + 1) +
      pad(date.getDate())
    );
  }

  function fmtRecord(record) {
    return record ? "胜 " + record.win + " · 负 " + record.lose : "还没打过";
  }

  /** 累计战绩 +1（win 为 true 记胜，否则记负）。 */
  function bumpRecord(record, difficultyId, win) {
    var next = {};
    if (record) {
      Object.keys(record).forEach(function (key) {
        next[key] = { win: record[key].win, lose: record[key].lose };
      });
    }
    var cur = next[difficultyId] || { win: 0, lose: 0 };
    next[difficultyId] = {
      win: cur.win + (win ? 1 : 0),
      lose: cur.lose + (win ? 0 : 1),
    };
    return next;
  }

  /** 解析 URL hash 里的查询参数，如 #battle?list=x&solo=bot。 */
  function parseHashQuery(hash) {
    var out = {};
    var text = hash || "";
    var q = text.indexOf("?");
    if (q < 0) return out;
    text
      .slice(q + 1)
      .split("&")
      .forEach(function (pair) {
        if (!pair) return;
        var eq = pair.indexOf("=");
        var key = pair;
        var val = "";
        if (eq >= 0) {
          key = pair.slice(0, eq);
          val = pair.slice(eq + 1);
        }
        try {
          key = decodeURIComponent(key);
        } catch (e) {
          /* ignore */
        }
        try {
          val = decodeURIComponent(val);
        } catch (e) {
          /* ignore */
        }
        out[key] = val;
      });
    return out;
  }

  /* ============================================================
   * 导出
   * ============================================================ */

  Object.assign(WA, {
    // DOM
    h: h,
    onTap: onTap,
    restartAnim: restartAnim,
    uid: uid,
    // 工具
    lerp: lerp,
    clamp: clamp,
    makeRng: makeRng,
    shuffle: shuffle,
    otherPlayer: otherPlayer,
    pickOther: pickOther,
    nextInList: nextInList,
    // 英雄与配图
    getHero: getHero,
    heroesOfSchool: heroesOfSchool,
    isHeroId: isHeroId,
    picKeyOf: picKeyOf,
    picUrl: picUrl,
    // 词表
    getLists: getLists,
    getListById: getListById,
    saveList: saveList,
    deleteList: deleteList,
    exportLists: exportLists,
    importLists: importLists,
    validateWords: validateWords,
    isListUsable: isListUsable,
    resolveList: resolveList,
    parseWordText: parseWordText,
    wordsToText: wordsToText,
    // 设置
    defaultSettings: defaultSettings,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    cloneConfig: cloneConfig,
    // 电脑
    BOT_LEVELS: BOT_LEVELS,
    DEFAULT_BOT_ID: DEFAULT_BOT_ID,
    getBotLevel: getBotLevel,
    // 闯关
    MAX_LEVEL: MAX_LEVEL,
    LEVELS_PER_PAGE: LEVELS_PER_PAGE,
    LEVEL_PAGES: LEVEL_PAGES,
    clampLevel: clampLevel,
    levelSpec: levelSpec,
    starsFor: starsFor,
    loadCampaign: loadCampaign,
    saveCampaign: saveCampaign,
    applyCampaignResult: applyCampaignResult,
    levelPageOf: levelPageOf,
    clampPage: clampPage,
    levelsOfPage: levelsOfPage,
    isBossLevel: isBossLevel,
    buildCampaignBattle: buildCampaignBattle,
    // 错词本
    loadWrongBook: loadWrongBook,
    saveWrongBook: saveWrongBook,
    addMissedToWrongBook: addMissedToWrongBook,
    // 格式化
    fmtPercent: fmtPercent,
    fmtDuration: fmtDuration,
    fmtDate: fmtDate,
    fmtRecord: fmtRecord,
    bumpRecord: bumpRecord,
    parseHashQuery: parseHashQuery,
  });
})(window);
