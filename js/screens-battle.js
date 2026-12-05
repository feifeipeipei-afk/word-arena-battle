/**
 * screens-battle.js —— 战斗界面
 * ------------------------------------------------------------------
 * 布局（1920×1080 设计稿，整体等比缩放）：
 *   上方左右两条血条 HUD（头像 / 血量 / 护盾 / 能量 / 连击）
 *   中央舞台：左右两位英雄立绘 + 特效画布
 *   下方左右两块答题面板：题干（文字或图片）+ 4 个选项 + 倒计时
 *   中间：VS、题型、暂停按钮；底部一行规则提示
 *
 * 操作：点击选项，或键盘 A/S/D/F（玩家一）、J/K/L/;（玩家二）；
 *       大招键 W / P（攒满后 0.6 秒也会自动释放）；空格或 Esc 暂停。
 * 反馈：答对 → HIT!/DOUBLE!/TRIPLE! 飘字 + 弹道 + 命中爆点 + 掉血数字 + 震屏；
 *       答错 → 选项抖动 + 对手回血；超时同理；护盾触发时显示 GUARD!。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;
  var onTap = WA.onTap;
  var getHero = WA.getHero;
  var restartAnim = WA.restartAnim;

  var PLAYERS = ["p1", "p2"];
  var ACTOR_X = { p1: 470, p2: 1450 }; // 英雄在舞台上的横坐标
  var FACING = { p1: 1, p2: -1 }; // 1 = 朝右，-1 = 朝左
  var OPTION_KEYS = { p1: ["A", "S", "D", "F"], p2: ["J", "K", "L", ";"] };
  var SUPER_KEY = { p1: "w", p2: "p" };
  /** 大招命中时刻（毫秒，自 cut-in 出现起算）。动作系统的大招导演按它倒推整条时间线。 */
  var SUPER_HIT_MS = 1300;
  var ARENA_BG = "assets/arena-q56H_iHY.webp";
  var STAGE_W = 1920;
  var STAGE_H = 1080;

  /* ---------- 兜底对局（直接打开 #battle 时用） ---------- */
  var FALLBACK_WORDS = [
    { en: "always", zh: "总是" },
    { en: "sometimes", zh: "有时" },
    { en: "never", zh: "从不" },
    { en: "often", zh: "常常" },
    { en: "homework", zh: "家庭作业" },
    { en: "weekday", zh: "工作日" },
    { en: "practice", zh: "练习" },
    { en: "together", zh: "一起" },
  ];

  function hashParam(name) {
    var query = location.hash.split("?")[1] || "";
    var m = new RegExp("(?:^|&)" + name + "=([^&]*)").exec(query);
    return m ? decodeURIComponent(m[1]) : "";
  }

  function fallbackBattle() {
    var lists = WA.getLists();
    var wanted = hashParam("list");
    var list =
      (wanted &&
        lists.filter(function (l) {
          return l.id === wanted;
        })[0]) ||
      lists[0];
    var hero = function (key, def) {
      var id = hashParam(key);
      return id && WA.HEROES[id] ? id : def;
    };
    var config = WA.cloneConfig(WA.DEFAULT_CONFIG);
    if (hashParam("speak") === "1") config.speakInBattle = true;
    var soloId = hashParam("solo");
    var botLevel = soloId ? WA.getBotLevel(soloId) : null;
    var battle = {
      listId: list ? list.id : "demo",
      listName: list ? list.name : "课堂热身",
      words: list && list.words.length >= 4 ? list.words : FALLBACK_WORDS,
      config: config,
      chars: { p1: hero("p1", "blaze"), p2: hero("p2", "frost") },
      names: { p1: "", p2: botLevel ? "电脑 · " + botLevel.nameZh : "" },
    };
    if (botLevel) {
      battle.solo = { kind: "bot", profile: botLevel.profile, difficultyId: botLevel.id };
    }
    return battle;
  }

  /* ---------- 小工具 ---------- */

  /** 词表里有多少个不同的配图。 */
  function countDistinctPics(words) {
    var seen = {};
    var count = 0;
    words.forEach(function (w) {
      var key = w.pic || WA.picKeyOf(w);
      if (key && !seen[key]) {
        seen[key] = true;
        count += 1;
      }
    });
    return count;
  }

  /** 中间显示的题型名。 */
  function modeLabel(config, words) {
    if (config.mode === "picture") {
      return countDistinctPics(words) >= 4 ? "看图" : "英 → 中";
    }
    if (config.mode === "zh2en") return "中 → 英";
    if (config.mode === "mixed") return "混合题型";
    return "英 → 中";
  }

  /** 题干字号档位：字越长字号越小。 */
  function promptClass(question) {
    var len = question.prompt.length;
    if (question.mode === "en2pic" || question.mode === "en2zh") {
      return len > 22 ? "bt-prompt-xs" : len > 14 ? "bt-prompt-sm" : "bt-prompt-en";
    }
    return len > 14 ? "bt-prompt-xs" : len > 9 ? "bt-prompt-sm" : "bt-prompt-zh";
  }

  function optionClass(text) {
    return text.length > 18 ? "bt-option-xs" : text.length > 11 ? "bt-option-sm" : "";
  }

  /* ============================================================
   * DOM 构建
   * ============================================================ */

  function buildHud(side, hero, battle) {
    var hpFill = h("div", { class: "bt-hp-fill" });
    var hpTrail = h("div", { class: "bt-hp-trail" });
    var hpText = h("span", { class: "bt-hp-text" }, battle.config.maxHp + " / " + battle.config.maxHp);
    var health = h(
      "div",
      { class: "bt-health" },
      hpTrail,
      hpFill,
      h("div", { class: "bt-hp-stripes" }),
      hpText,
    );

    var identity = h(
      "div",
      { class: "bt-identity" },
      h("strong", { class: "bt-char-zh" }, hero.nameZh),
      h(
        "div",
        { class: "bt-char-copy" },
        h("span", { class: "bt-char-en display" }, hero.nameEn),
        h(
          "small",
          null,
          battle.names[side] ||
            (battle.solo && side === "p1" ? "你" : side === "p1" ? "玩家一" : "玩家二"),
        ),
      ),
    );

    var shields = h("div", { class: "bt-shields" });
    for (var i = 0; i < battle.config.shields; i++) {
      shields.appendChild(h("i", { class: "bt-shield" }, "◆"));
    }
    var charge = h("div", { class: "bt-charge" });
    for (var j = 0; j < battle.config.superCharge; j++) {
      charge.appendChild(h("i", { class: "bt-charge-cell" }));
    }

    var combo = h("div", { class: "bt-combo display" }, "COMBO ×0");
    var resources = h(
      "div",
      { class: "bt-resources" },
      h("span", { class: "bt-resource-label" }, "护盾"),
      shields,
      h("span", { class: "bt-resource-label bt-charge-label" }, "能量"),
      charge,
    );
    var avatar = h("div", { class: "bt-avatar" }, h("img", { src: hero.avatar, alt: "" }));

    var tag = battle.solo
      ? side === "p1"
        ? battle.names.p1 || "你"
        : battle.names.p2 || "电脑"
      : battle.names[side] || side.toUpperCase();

    return {
      hud: h(
        "div",
        { class: "bt-hud bt-hud-" + side },
        avatar,
        h("div", { class: "bt-player-tag display" }, tag),
        health,
        h("div", { class: "bt-hud-meta" }, identity, resources, combo),
      ),
      fill: hpFill,
      trail: hpTrail,
      hpText: hpText,
      combo: combo,
      shields: shields,
      charge: charge,
      health: health,
    };
  }

  function buildActor(side, hero) {
    var idleImg = h("img", {
      class: "bt-character-image bt-idle-image",
      src: hero.idle,
      alt: "",
    });
    var attackImg = h("img", {
      class: "bt-character-image bt-attack-image",
      src: hero.attack,
      alt: "",
    });
    return {
      actor: h(
        "div",
        { class: "bt-actor bt-" + side },
        h(
          "div",
          { class: "bt-actor-inner" },
          h("div", { class: "bt-actor-halo" }),
          h("div", { class: "bt-actor-ring" }),
          h("div", { class: "bt-actor-shadow" }),
          h("div", { class: "bt-actor-aura" }),
          idleImg,
          attackImg,
        ),
      ),
      idle: idleImg,
      attack: attackImg,
    };
  }

  function buildPanel(side, hero, battle) {
    var secs = h(
      "strong",
      { class: "bt-timer-seconds" },
      String(battle.config.timePerQuestion),
    );
    var timerFill = h("i", { class: "bt-timer-fill" });
    var timer = h(
      "div",
      { class: "bt-timer" + (battle.config.timePerQuestion === 0 ? " bt-hidden" : "") },
      secs,
      h("div", { class: "bt-timer-track" }, timerFill),
    );
    var retryTag = h("div", { class: "bt-retry-tag" }, "错词回炉");
    var isBot = !!battle.solo && side === "p2";

    var playerRow = h(
      "div",
      { class: "bt-panel-player" },
      h(
        "span",
        { class: "bt-panel-badge display" },
        isBot ? "电脑" : battle.solo ? battle.names.p1 || "你" : side.toUpperCase(),
      ),
      h(
        "strong",
        null,
        battle.names[side] || (battle.solo && side === "p1" ? "你" : hero.nameZh),
      ),
    );

    var prompt = h("div", { class: "bt-prompt bt-prompt-ready" }, "准备迎战");
    var options = [];
    var optionsBox = h("div", { class: "bt-options" });
    for (var i = 0; i < 4; i++) {
      var btn = h(
        "button",
        { class: "bt-option", type: "button", disabled: true },
        h("span", { class: "bt-key" }, OPTION_KEYS[side][i]),
        h("span", { class: "bt-option-copy" }, "—"),
        h("span", { class: "bt-mark" }),
      );
      options.push(btn);
      optionsBox.appendChild(btn);
    }

    var feedback = h("div", { class: "bt-feedback" });
    var botStatus = isBot ? h("div", { class: "bt-bot-status", "aria-live": "polite" }, "思考中") : undefined;

    var panel = h(
      "section",
      { class: "bt-question-panel panel bt-panel-" + side + (isBot ? " bt-bot-panel" : "") },
      h("div", { class: "bt-panel-glow" }),
      h("div", { class: "bt-panel-head" }, playerRow, retryTag, timer),
      prompt,
      optionsBox,
      feedback,
    );
    if (botStatus) {
      // 电脑一侧不显示题目，只显示状态文字
      retryTag.classList.add("bt-hidden");
      timer.classList.add("bt-hidden");
      prompt.remove();
      optionsBox.remove();
      feedback.remove();
      panel.appendChild(botStatus);
    }

    var superButton = h(
      "button",
      { class: "bt-super-button bt-super-" + side, type: "button", disabled: true },
      h("i", { class: "bt-super-ring" }),
      h("img", { class: "bt-super-face", src: hero.avatar, alt: "" }),
      h("span", { class: "bt-super-main" }, "大招"),
    );

    return {
      panel: panel,
      prompt: prompt,
      options: options,
      timer: timer,
      secs: secs,
      timerFill: timerFill,
      feedback: feedback,
      superButton: superButton,
      retryTag: retryTag,
      botStatus: botStatus,
    };
  }

  function buildBattleDom(root, battle) {
    var heroes = { p1: getHero(battle.chars.p1), p2: getHero(battle.chars.p2) };
    root.className = "screen screen-battle bt-root";
    root.style.setProperty("--p1", heroes.p1.color);
    root.style.setProperty("--p1-glow", heroes.p1.glow);
    root.style.setProperty("--p2", heroes.p2.color);
    root.style.setProperty("--p2-glow", heroes.p2.glow);

    var background = h("div", {
      class: "bt-background",
      style: { backgroundImage: "url(" + ARENA_BG + ")" },
    });
    var arena = h("div", { class: "bt-arena" });
    var effects = h("div", { class: "bt-effects" });
    var overlay = h("div", { class: "bt-overlay" });
    var actorP1 = buildActor("p1", heroes.p1);
    var actorP2 = buildActor("p2", heroes.p2);
    arena.appendChild(actorP1.actor);
    arena.appendChild(actorP2.actor);
    arena.appendChild(effects);

    var hudP1 = buildHud("p1", heroes.p1, battle);
    var hudP2 = buildHud("p2", heroes.p2, battle);
    var pauseButton = h(
      "button",
      { class: "icon-btn bt-pause", type: "button", title: "暂停" },
      "Ⅱ",
    );
    var centerHud = h(
      "div",
      { class: "bt-center-hud" },
      h("div", { class: "bt-vs" }, h("span", { class: "display" }, "VS")),
      h("div", { class: "bt-mode" }, modeLabel(battle.config, battle.words)),
      pauseButton,
    );
    var panelP1 = buildPanel("p1", heroes.p1, battle);
    var panelP2 = buildPanel("p2", heroes.p2, battle);
    var rule = h(
      "div",
      { class: "bt-rule" },
      "连对伤害 " +
        battle.config.damageLadder.join(" → ") +
        " · 答错给对方回血 " +
        battle.config.wrongHeal +
        " · 连对 " +
        battle.config.superCharge +
        " 题攒满大招",
    );

    root.appendChild(background);
    root.appendChild(h("div", { class: "bt-vignette" }));
    root.appendChild(arena);
    root.appendChild(hudP1.hud);
    root.appendChild(hudP2.hud);
    root.appendChild(centerHud);
    root.appendChild(panelP1.panel);
    root.appendChild(panelP2.panel);
    root.appendChild(panelP1.superButton);
    root.appendChild(panelP2.superButton);
    root.appendChild(rule);
    root.appendChild(overlay);

    function viewOf(side, panel, hud, actor) {
      return {
        id: side,
        panel: panel.panel,
        prompt: panel.prompt,
        options: panel.options,
        retryTag: panel.retryTag,
        timer: panel.timer,
        timerSeconds: panel.secs,
        timerFill: panel.timerFill,
        combo: hud.combo,
        hpFill: hud.fill,
        hpTrail: hud.trail,
        hpText: hud.hpText,
        shields: hud.shields,
        charge: hud.charge,
        actor: actor.actor,
        health: hud.health,
        superButton: panel.superButton,
        feedback: panel.feedback,
        locked: true,
        lastTick: -1,
        botStatus: panel.botStatus,
      };
    }

    return {
      root: root,
      arena: arena,
      effects: effects,
      overlay: overlay,
      pauseButton: pauseButton,
      players: {
        p1: viewOf("p1", panelP1, hudP1, actorP1),
        p2: viewOf("p2", panelP2, hudP2, actorP2),
      },
    };
  }

  /* ============================================================
   * 战斗主流程
   * ============================================================ */
  WA.screenBattle = function (root, app, params) {
    var battle =
      params && params.words && params.words.length >= 4 ? params : fallbackBattle();
    var dom = buildBattleDom(root, battle);
    var heroes = { p1: getHero(battle.chars.p1), p2: getHero(battle.chars.p2) };
    var timers = new Set();
    var unbinders = [];
    var disposed = false;
    var paused = false;
    var over = false;
    var rafId = 0;
    var botStatusTimer = 0;
    var fxBusyUntil = 0;

    // 预加载大招立绘，避免释放大招时白屏
    PLAYERS.forEach(function (side) {
      var img = new Image();
      img.src = heroes[side].superArt;
      if (typeof img.decode === "function") img.decode().catch(function () {});
    });

    var bot = battle.solo
      ? WA.createBot(battle.solo.profile, Number(hashParam("seed")) || Date.now())
      : null;
    var engine;

    /* ---------- 延迟执行（离开界面后自动作废） ---------- */
    function later(fn, delay) {
      var id = window.setTimeout(function () {
        timers.delete(id);
        if (!disposed) fn();
      }, delay);
      timers.add(id);
      return id;
    }

    var fx = WA.createFx(dom.root, STAGE_W, STAGE_H);
    fx.canvas.style.zIndex = "10";
    fx.ambient(heroes.p1.color, heroes.p2.color);

    /** 英雄所属元素（fire / ice / thunder / forest / steel），决定特效配色。 */
    function elementOf(hero) {
      return hero.element;
    }

    /* ---------- 「华丽动效」层（可关闭，见 fx-plus.js） ---------- */
    var enhancer = null;
    var motionCtl = null;
    var quickAnswer = { p1: false, p2: false }; // 本题是否"秒答"，用于触发反击动作

    /** 把关键时刻通知给动效增强层与动作系统；未启用时什么都不做。 */
    function emit(name, data) {
      if (enhancer && enhancer[name]) enhancer[name](data);
      if (motionCtl && motionCtl[name]) motionCtl[name](data);
    }

    try {
      engine = WA.createBattle(battle.words, battle.config);
    } catch (err) {
      var message = err instanceof Error ? err.message : String(err);
      dom.overlay.appendChild(
        h(
          "div",
          { class: "bt-engine-wait panel" },
          h("strong", null, "对战引擎加载中"),
          h("span", null, message),
        ),
      );
      return function cleanup() {
        disposed = true;
        fx.destroy();
        app.audio.stopBgm();
      };
    }

    var fxPlusOn =
      typeof WA.createBattleEnhancer === "function" &&
      app.settings.fxPlus !== false &&
      hashParam("fx") !== "classic";
    if (fxPlusOn) {
      enhancer = WA.createBattleEnhancer({
        root: dom.root,
        arena: dom.arena,
        effects: dom.effects,
        overlay: dom.overlay,
        players: dom.players,
        heroes: heroes,
        engine: engine,
        fx: fx,
        ACTOR_X: ACTOR_X,
        FACING: FACING,
        isPaused: function () {
          return paused;
        },
        isOver: function () {
          return over;
        },
      });
      // 动作系统：多阶段动作 + 新动作帧 + 新特效素材
      if (typeof WA.createBattleMotion === "function") {
        motionCtl = WA.createBattleMotion({
          root: dom.root,
          arena: dom.arena,
          effects: dom.effects,
          players: dom.players,
          heroes: heroes,
          ACTOR_X: ACTOR_X,
          FACING: FACING,
          fx: fx,
          audio: app.audio,
        });
      }
    }

    /* ---------- 电脑状态文字 ---------- */
    function setBotStatus(text, revertLater) {
      var node = dom.players.p2.botStatus;
      if (!node) return;
      if (botStatusTimer) window.clearTimeout(botStatusTimer);
      node.textContent = text;
      if (revertLater) {
        botStatusTimer = window.setTimeout(function () {
          botStatusTimer = 0;
          if (disposed) return;
          node.textContent = engine.state.players.p2.superReady ? "要放大招了" : "思考中";
        }, 1050);
      }
    }

    /* ---------- 界面状态刷新 ---------- */
    function setLocked(side, locked) {
      var view = dom.players[side];
      if (locked) view.panel.classList.remove("bt-panel-danger");
      view.locked = locked;
      view.options.forEach(function (btn) {
        btn.disabled = locked;
      });
    }

    function setHp(side, hp, animate) {
      var view = dom.players[side];
      var maxHp = engine.state.players[side].maxHp || battle.config.maxHp;
      var pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
      view.hpFill.style.width = pct + "%";
      view.hpText.textContent = Math.max(0, hp) + " / " + maxHp;
      view.health.classList.toggle("bt-low", pct < 25 && hp > 0);
      var applyTrail = function () {
        view.hpTrail.style.width = pct + "%";
      };
      if (animate === false) applyTrail();
      else later(applyTrail, 350);
    }

    function setCombo(side, combo) {
      var node = dom.players[side].combo;
      node.textContent = "COMBO ×" + combo;
      node.classList.toggle("bt-visible", combo >= 2);
      if (combo >= 2) restartAnim(node, "bt-combo-pop");
    }

    function setCharge(side, charge, ready) {
      var view = dom.players[side];
      Array.prototype.slice
        .call(view.charge.children)
        .forEach(function (cell, idx) {
          cell.classList.toggle("bt-on", idx < charge);
        });
      view.charge.classList.toggle("bt-ready", ready);
      view.superButton.disabled = !ready;
      view.superButton.classList.toggle("bt-ready", ready);
      view.panel.classList.toggle("bt-armed", ready);
    }

    function setShields(side, left) {
      var box = dom.players[side].shields;
      if (box.lastElementChild) {
        var last = box.lastElementChild;
        restartAnim(last, "bt-shatter");
        later(function () {
          last.remove();
          while (box.children.length > left && box.lastElementChild) {
            box.lastElementChild.remove();
          }
        }, 420);
        return;
      }
      box.innerHTML = "";
      for (var i = 0; i < left; i++) {
        box.appendChild(h("i", { class: "bt-shield" }, "◆"));
      }
    }

    function setFeedback(side, text, kind) {
      var node = dom.players[side].feedback;
      node.textContent = text;
      node.className = "bt-feedback bt-feedback-" + kind;
      restartAnim(node, "bt-feedback-show");
    }

    /** 朗读刚答完的单词（需在设置里打开"读单词"）。 */
    var lastWord = { p1: "", p2: "" };
    function speakWord(side) {
      if (battle.config.speakInBattle && lastWord[side]) {
        app.audio.speak(lastWord[side], true);
      }
    }

    /* ---------- 发题 ---------- */
    function renderQuestion(side, question) {
      lastWord[side] = question.word.en;
      var view = dom.players[side];
      view.panel.classList.remove("bt-feedback-hold");

      var promptPic = question.mode === "pic2en" ? WA.picUrl(question.promptPic) : "";
      var optionPicAt = function (idx) {
        return question.mode === "en2pic" && question.optionPics
          ? WA.picUrl(question.optionPics[idx])
          : "";
      };
      var allOptionsHavePics =
        question.mode === "en2pic" && [0, 1, 2, 3].every(function (idx) {
          return !!optionPicAt(idx);
        });

      view.panel.classList.toggle("bt-pic-prompt", !!promptPic);
      view.panel.classList.toggle("bt-pic-options", allOptionsHavePics);

      view.prompt.innerHTML = "";
      if (promptPic) {
        view.prompt.appendChild(
          h("img", { class: "bt-prompt-img", src: promptPic, alt: "", draggable: "false" }),
        );
      } else {
        view.prompt.textContent = question.prompt;
      }
      view.prompt.className = "bt-prompt " + (promptPic ? "bt-prompt-pic" : promptClass(question));
      restartAnim(view.prompt, "bt-question-in");

      view.retryTag.classList.remove("bt-retry-show");
      if (question.retry) restartAnim(view.retryTag, "bt-retry-show");

      view.feedback.className = "bt-feedback";
      view.feedback.textContent = "";
      view.lastTick = -1;

      view.options.forEach(function (btn, idx) {
        var oldImg = btn.querySelector(".bt-option-img");
        if (oldImg) oldImg.remove();
        var pic = optionPicAt(idx);
        var usePic = allOptionsHavePics && !!pic;
        btn.className = "bt-option " + (usePic ? "bt-option-pic" : optionClass(question.options[idx]));
        btn.querySelector(".bt-option-copy").textContent = question.options[idx];
        if (usePic) {
          var img = h("img", {
            class: "bt-option-img",
            src: pic,
            alt: "",
            draggable: "false",
          });
          img.onerror = function () {
            img.remove();
            btn.classList.remove("bt-option-pic");
          };
          btn.insertBefore(img, btn.firstChild);
        }
        btn.querySelector(".bt-mark").textContent = "";
        btn.style.animationDelay = idx * 40 + "ms";
        restartAnim(btn, "bt-option-in");
      });

      setLocked(side, false);
    }

    /* ---------- 答题反馈 ---------- */
    function showComboCall(side, combo) {
      if (combo < 2) return;
      var node = h(
        "div",
        {
          class: "bt-combo-call" + (combo >= 3 ? " bt-gold" : ""),
          style: {
            left: ACTOR_X[side] - 250 + "px",
            fontSize: Math.min(110, 72 + Math.max(0, combo - 2) * 8) + "px",
          },
        },
        combo + " 连击!",
      );
      dom.effects.appendChild(node);
      later(function () {
        node.remove();
      }, 950);
    }

    function onCorrect(side, chosen, combo, tier) {
      var view = dom.players[side];
      view.panel.classList.add("bt-feedback-hold");
      view.options[chosen].classList.add("bt-correct");
      view.options[chosen].querySelector(".bt-mark").textContent = "✓";
      app.audio.play("correct");
      speakWord(side);
      setCombo(side, combo);
      showComboCall(side, combo);

      var callout =
        combo >= 4 ? combo + " COMBO!" : tier === 3 ? "TRIPLE!!" : tier === 2 ? "DOUBLE!" : "HIT!";
      if (combo < 2) {
        var node = h(
          "div",
          { class: "bt-hit-call bt-tier-" + tier + " bt-from-" + side },
          callout,
        );
        dom.effects.appendChild(node);
        later(function () {
          node.remove();
        }, 900);
      }
    }

    function onWrong(side, chosen, answerIndex) {
      var view = dom.players[side];
      view.panel.classList.add("bt-feedback-hold");
      view.options[chosen].classList.add("bt-wrong");
      view.options[answerIndex].classList.add("bt-answer");
      view.options[answerIndex].querySelector(".bt-mark").textContent = "✓";
      restartAnim(view.options[chosen], "bt-wrong-shake");
      setCombo(side, 0);
      setFeedback(side, "答错！对手回血", "wrong");
      app.audio.play("wrong");
      speakWord(side);
    }

    function onTimeout(side, answerIndex) {
      var view = dom.players[side];
      view.panel.classList.add("bt-feedback-hold");
      view.options[answerIndex].classList.add("bt-answer");
      view.options[answerIndex].querySelector(".bt-mark").textContent = "✓";
      setCombo(side, 0);
      setFeedback(side, "超时！", "timeout");
      app.audio.play("timeout");
      speakWord(side);
    }

    /* ---------- 攻击 / 命中 / 护盾 / 回血 / 大招 ---------- */
    function showDamage(side, damage, tier, isSuper) {
      var width = isSuper ? 700 : 420;
      var node = h(
        "div",
        {
          class:
            "bt-damage bt-damage-" +
            side +
            " bt-tier-" +
            tier +
            (isSuper ? " bt-super-damage" : ""),
          style: { left: ACTOR_X[side] - width / 2 + "px", width: width + "px" },
          "data-t": "-" + damage,
        },
        "-" + damage,
      );
      dom.effects.appendChild(node);
      later(function () {
        node.remove();
      }, 1100);
    }

    function applyHit(side, damage, tier, hpAfter, isSuper) {
      var view = dom.players[side];
      var attackerSide = side === "p1" ? "p2" : "p1";
      emit("impact", {
        victim: side,
        attacker: attackerSide,
        tier: tier,
        isSuper: isSuper,
        damage: damage,
      });
      setHp(side, hpAfter);
      restartAnim(view.actor, isSuper ? "bt-super-hit" : "bt-hit");
      if (isSuper) {
        fx.impact(elementOf(heroes[attackerSide]), ACTOR_X[side], 380, 3, FACING[attackerSide]);
      } else {
        fx.impact(elementOf(heroes[attackerSide]), ACTOR_X[side], 380, tier, FACING[attackerSide]);
      }
      showDamage(side, damage, tier, isSuper);
      if (tier === 3 || isSuper) {
        restartAnim(dom.root, isSuper ? "bt-screen-shake-heavy" : "bt-screen-shake");
      } else if (tier === 2) {
        restartAnim(dom.root, "bt-screen-shake-light");
      }
      app.audio.play(isSuper ? "superHit" : tier === 3 ? "hit3" : tier === 2 ? "hit2" : "hit1");
    }

    function playAttack(from, to, damage, tier, hpAfter) {
      emit("dash", { from: from, tier: tier, quick: quickAnswer[from] });
      quickAnswer[from] = false;
      restartAnim(dom.players[from].actor, "bt-attacking");
      fxBusyUntil = Math.max(fxBusyUntil, 280);
      fx.projectile(
        elementOf(heroes[from]),
        ACTOR_X[from] + FACING[from] * 200,
        360,
        ACTOR_X[to],
        380,
        220,
        tier,
      );
      later(function () {
        applyHit(to, damage, tier, hpAfter, false);
      }, 250);
      later(function () {
        dom.players[from].actor.classList.remove("bt-attacking");
      }, 430);
    }

    function playGuard(side, shieldsLeft, hpAfter) {
      emit("guard", { side: side });
      var node = h(
        "div",
        { class: "bt-guard-burst bt-guard-" + side, style: { left: ACTOR_X[side] - 92 + "px" } },
        h("span", { class: "display" }, "GUARD!"),
      );
      dom.effects.appendChild(node);
      setHp(side, hpAfter, false);
      setShields(side, shieldsLeft);
      fx.shieldBreak(ACTOR_X[side], 380);
      app.audio.play("guard");
      later(function () {
        node.remove();
      }, 850);
    }

    function playHeal(side, amount, hpAfter) {
      emit("heal", { side: side, amount: amount });
      var view = dom.players[side];
      setHp(side, hpAfter, false);
      restartAnim(view.hpFill, "bt-hp-heal");
      var node = h(
        "div",
        { class: "bt-heal bt-heal-" + side, style: { left: ACTOR_X[side] - 100 + "px" } },
        "+" + amount,
      );
      dom.effects.appendChild(node);
      fx.heal(ACTOR_X[side], 420);
      app.audio.play("heal");
      later(function () {
        node.remove();
      }, 1000);
    }

    function playSuper(from, to, damage, hpAfter) {
      var hero = heroes[from];
      // 大招不配音（喊招式名与游戏风格不搭，已取消）；出招与破招的配音见 playAttack / counter
      emit("superStart", { from: from, to: to, hitAt: SUPER_HIT_MS });
      // 动作系统的大招导演会告诉我们：光束从哪儿发（近战 / 弹幕类不放远程光束）、
      // K.O. 该等多久（让连击打完再倒人）。没有动作系统（经典动效）时沿用原作的默认值。
      var look = motionCtl && motionCtl.superLook ? motionCtl.superLook(from) : null;
      // 大招特写立绘加载失败时退回基础立绘，避免演出中出现破图白框
      var artImg = h("img", { src: hero.superArt, alt: "", draggable: "false" });
      artImg.addEventListener("error", function () {
        if (artImg.getAttribute("src") !== hero.idle) artImg.src = hero.idle;
        else artImg.style.visibility = "hidden";
      });
      var banner = h(
        "div",
        { class: "bt-super-banner" },
        h("div", { class: "bt-super-speedlines" }),
        h("div", { class: "bt-super-art" }, artImg),
        h(
          "div",
          { class: "bt-super-copy" },
          h("strong", null, hero.superZh),
          h("b", { class: "display" }, hero.superEn),
          h("span", null, hero.superLine),
        ),
      );
      var cutIn = h(
        "div",
        { class: "bt-super-cutin bt-super-cutin-" + from },
        h("div", { class: "bt-super-dim" }),
        banner,
      );
      dom.root.classList.add("bt-super-active");
      dom.overlay.appendChild(cutIn);
      app.audio.play("superStart");
      fxBusyUntil = Math.max(fxBusyUntil, look ? look.koAt : SUPER_HIT_MS + 60);
      restartAnim(dom.root, "bt-super-flash");

      later(function () {
        var flash = h("div", { class: "bt-white-flash" });
        dom.overlay.appendChild(flash);
        later(function () {
          flash.remove();
        }, 120);
        emit("superBlast", { from: from, to: to });
        var beam = look ? look.beam : { x: ACTOR_X[from] + FACING[from] * 200, y: 380 };
        if (beam) fx.superBlast(elementOf(hero), beam.x, beam.y, ACTOR_X[to], 380);
        restartAnim(dom.players[from].actor, "bt-attacking");
        later(function () {
          dom.players[from].actor.classList.remove("bt-attacking");
        }, 430);
        applyHit(to, damage, 3, hpAfter, true);
      }, SUPER_HIT_MS);

      later(function () {
        cutIn.remove();
        if (!dom.overlay.querySelector(".bt-super-cutin")) {
          dom.root.classList.remove("bt-super-active");
        }
      }, SUPER_HIT_MS + 60);
    }

    function playKo(winner, loser) {
      if (over) return;
      over = true;
      emit("ko", { winner: winner, loser: loser });
      app.audio.stopBgm();
      app.audio.play("ko");
      setLocked("p1", true);
      setLocked("p2", true);
      dom.players[winner].actor.classList.remove("bt-attacking", "bt-hit", "bt-super-hit");
      dom.players[loser].actor.classList.remove("bt-attacking", "bt-hit", "bt-super-hit");
      dom.players[winner].actor.classList.add("bt-winner");
      dom.players[loser].actor.classList.add("bt-loser");
      // 华丽动效开启时：先让最后一击的"打击停顿"演完，再倒人
      var poseDelay = enhancer ? 440 : 20;
      later(function () {
        dom.players[winner].actor.classList.add("bt-ko-pose");
        dom.players[loser].actor.classList.add("bt-ko-pose");
      }, poseDelay);
      fx.celebrate(ACTOR_X[winner], 230, heroes[winner].color, heroes[winner].glow);
      restartAnim(dom.root, "bt-screen-shake-heavy");
      dom.overlay.appendChild(h("div", { class: "bt-ko-dim" }));
      dom.overlay.appendChild(h("div", { class: "bt-ko display" }, "K.O."));
      later(function () {
        app.go("result", { battle: battle, summary: engine.summary() });
      }, 2400);
    }

    /* ---------- 引擎事件 → 动画 ---------- */
    function handleEvent(ev) {
      switch (ev.type) {
        case "start":
          break;
        case "question":
          renderQuestion(ev.player, ev.question);
          break;
        case "correct":
          onCorrect(ev.player, ev.chosen, ev.combo, ev.tier);
          if (ev.player === "p2" && bot) setBotStatus("答对了", true);
          break;
        case "wrong":
          onWrong(ev.player, ev.chosen, ev.answerIndex);
          if (ev.player === "p2" && bot) setBotStatus("答错了", true);
          break;
        case "timeout":
          onTimeout(ev.player, ev.answerIndex);
          if (ev.player === "p2" && bot) setBotStatus("超时", true);
          break;
        case "attack":
          playAttack(ev.from, ev.to, ev.damage, ev.tier, ev.hpAfter);
          break;
        case "guard":
          playGuard(ev.player, ev.shieldsLeft, ev.hpAfter);
          break;
        case "heal":
          playHeal(ev.player, ev.amount, ev.hpAfter);
          break;
        case "charge":
          setCharge(ev.player, ev.charge, ev.ready);
          if (ev.player === "p2" && bot && ev.ready) setBotStatus("要放大招了");
          if (ev.ready) app.audio.play("chargeReady");
          break;
        case "stagger":
          emit("stagger", { side: ev.player, on: ev.on !== false });
          break;
        case "counter":
          app.audio.play("counter");
          emit("counter", { side: ev.attacker, victim: ev.victim, damage: ev.damage });
          break;
        case "clash":
          app.audio.play("clash");
          emit("clash", { winner: ev.winner, loser: ev.loser });
          restartAnim(dom.root, "bt-screen-shake");
          break;
        case "justGuard":
          app.audio.play("justGuard");
          emit("justGuard", { side: ev.player, from: ev.from });
          break;
        case "super":
          setCharge(ev.from, 0, false);
          if (ev.from === "p2" && bot) setBotStatus("思考中");
          playSuper(ev.from, ev.to, ev.damage, ev.hpAfter);
          break;
        case "pause":
          paused = true;
          fx.setPaused(true);
          app.audio.stopBgm();
          break;
        case "resume":
          paused = false;
          fx.setPaused(false);
          app.audio.startBgm();
          break;
        case "ko": {
          var wait = fxBusyUntil;
          fxBusyUntil = 0;
          if (wait) later(function () { playKo(ev.winner, ev.loser); }, wait);
          else playKo(ev.winner, ev.loser);
          break;
        }
      }
      // 原作动画播完后，再通知"华丽动效"层（它要在已有节点上做加法）
      emit("event", ev);
    }

    function handleEvents(events) {
      events.forEach(handleEvent);
    }

    /* ---------- 玩家操作 ---------- */
    function pickAnswer(side, index) {
      if ((bot && side === "p2") || dom.players[side].locked || paused || over) return;
      if (engine.state.status !== "fighting") return;
      // 记录"秒答"：用掉的时间不到限时的 35%，本回合用反击动作
      var st = engine.state.players[side];
      var limitSec = battle.config.timePerQuestion;
      quickAnswer[side] = !!(
        st.question &&
        limitSec > 0 &&
        performance.now() - st.questionStartedAt < limitSec * 1000 * 0.35
      );
      setLocked(side, true);
      app.audio.play("select");
      handleEvents(engine.answer(side, index, performance.now()));
    }

    function releaseSuper(side) {
      if ((bot && side === "p2") || paused || over) return;
      if (engine.state.status !== "fighting") return;
      if (!engine.state.players[side].superReady) return;
      handleEvents(engine.releaseSuper(side, performance.now()));
    }

    function closePauseModal() {
      var mask = dom.root.querySelector(".bt-pause-mask");
      if (mask) mask.remove();
    }

    function resumeGame() {
      if (!paused) return;
      closePauseModal();
      handleEvents(engine.resume(performance.now()));
    }

    function pauseGame() {
      if (engine.state.status !== "fighting" || paused || over) return;
      handleEvents(engine.pause(performance.now()));

      var resumeBtn = h("button", { class: "btn btn-primary", type: "button" }, "继续");
      var restartBtn = h("button", { class: "btn btn-ghost", type: "button" }, "重新开始");
      var quitBtn = h(
        "button",
        { class: "btn btn-ghost", type: "button" },
        battle.solo ? "退出对战" : "返回主页",
      );
      var mask = h(
        "div",
        { class: "modal-mask bt-pause-mask" },
        h(
          "div",
          { class: "modal bt-pause-modal" },
          h("div", { class: "bt-pause-kicker display" }, "BATTLE PAUSED"),
          h("h2", null, "对战暂停"),
          h("p", null, "喘口气，准备好就继续。"),
          h("div", { class: "actions" }, resumeBtn, restartBtn, quitBtn),
        ),
      );
      var quit = function () {
        if (!battle.solo) {
          app.go("home");
          return;
        }
        if (battle.solo.kind === "campaign") app.go("levels");
        else app.go("setup", { kind: "bot" });
      };
      dom.root.appendChild(mask);
      unbinders.push(onTap(resumeBtn, resumeGame));
      unbinders.push(
        onTap(restartBtn, function () {
          app.go("battle", battle);
        }),
      );
      unbinders.push(onTap(quitBtn, quit));
    }

    PLAYERS.forEach(function (side) {
      if (bot && side === "p2") return;
      dom.players[side].options.forEach(function (btn, idx) {
        unbinders.push(
          onTap(btn, function () {
            pickAnswer(side, idx);
          }),
        );
      });
      unbinders.push(
        onTap(dom.players[side].superButton, function () {
          releaseSuper(side);
        }),
      );
    });
    unbinders.push(onTap(dom.pauseButton, pauseGame));

    function onKeyDown(ev) {
      if (ev.repeat) return;
      var key = ev.key.toLowerCase();
      if (key === " " || key === "escape") {
        ev.preventDefault();
        if (paused) resumeGame();
        else pauseGame();
        return;
      }
      var idxP1 = ["a", "s", "d", "f"].indexOf(key);
      var idxP2 = ["j", "k", "l", ";"].indexOf(key);
      if (idxP1 >= 0) pickAnswer("p1", idxP1);
      else if (!bot && idxP2 >= 0) pickAnswer("p2", idxP2);
      else if (key === SUPER_KEY.p1) releaseSuper("p1");
      else if (!bot && key === SUPER_KEY.p2) releaseSuper("p2");
    }
    window.addEventListener("keydown", onKeyDown);

    /* ---------- 每帧：倒计时条 ---------- */
    function renderTimers(now) {
      if (paused || battle.config.timePerQuestion === 0) return;
      PLAYERS.forEach(function (side) {
        var state = engine.state.players[side];
        var view = dom.players[side];
        if (!state.question || state.phase !== "answering") return;
        var total = battle.config.timePerQuestion * 1000;
        var left = Math.max(0, total - (now - state.questionStartedAt));
        var secs = Math.max(0, Math.ceil(left / 1000));
        view.timerSeconds.textContent = String(secs);
        view.timerFill.style.width = Math.max(0, Math.min(100, (left / total) * 100)) + "%";
        view.timer.classList.toggle("bt-danger", left <= 3000);
        view.panel.classList.toggle("bt-panel-danger", left <= 3000 && left > 0);
        if (left <= 3000 && secs > 0 && secs !== view.lastTick) {
          view.lastTick = secs;
          restartAnim(view.timerSeconds, "bt-tick");
          app.audio.play("tick");
        }
      });
    }

    /* ---------- 每帧：大招攒满 0.6 秒后自动释放 ---------- */
    var superDeadline = { p1: 0, p2: 0 };
    function autoReleaseSuper(now) {
      PLAYERS.forEach(function (side) {
        if (bot && side === "p2") return;
        if (!engine.state.players[side].superReady) {
          superDeadline[side] = 0;
          return;
        }
        if (paused || over || engine.state.status !== "fighting") return;
        if (superDeadline[side]) {
          if (now >= superDeadline[side]) {
            superDeadline[side] = 0;
            releaseSuper(side);
          }
        } else {
          superDeadline[side] = now + 600;
        }
      });
    }

    function frame(now) {
      if (disposed) return;
      handleEvents(engine.update(now));
      if (bot) handleEvents(bot.update(engine, now));
      autoReleaseSuper(now);
      renderTimers(now);
      emit("frame", now);
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);

    /* ---------- 开场倒计时 ---------- */
    var countdown = h("div", { class: "bt-countdown display" });
    dom.overlay.appendChild(countdown);
    dom.root.classList.add("bt-opening");

    function showCountdown(text, sound) {
      countdown.textContent = text;
      countdown.className = "bt-countdown display" + (text === "FIGHT!" ? " bt-fight" : "");
      restartAnim(countdown, "bt-count-pop");
      app.audio.play(sound);
    }

    var pendingStart = [];
    function onReady(fn, delay) {
      pendingStart.push(function () {
        later(fn, delay);
      });
    }

    // 预加载舞台背景与双方立绘，全部就绪（或最多等 10 秒）后开始倒计时
    var preload = [ARENA_BG];
    PLAYERS.forEach(function (side) {
      preload.push(heroes[side].idle, heroes[side].attack);
    });
    var remaining = preload.length;
    var started = false;
    var loadingHint = h("div", { class: "bt-loading" }, "准备中…");
    var begin = function () {
      if (started || disposed) return;
      started = true;
      loadingHint.remove();
      dom.root.classList.add("bt-opening");
      pendingStart.forEach(function (fn) {
        fn();
      });
    };

    dom.root.classList.remove("bt-opening");
    preload.forEach(function (src) {
      var img = new Image();
      img.onload = img.onerror = function () {
        remaining -= 1;
        if (remaining <= 0) begin();
      };
      img.src = src;
    });
    later(function () {
      if (!started) dom.overlay.appendChild(loadingHint);
    }, 400);
    later(begin, 10000);

    onReady(function () { showCountdown("3", "countdown"); }, 1200);
    onReady(function () { showCountdown("2", "countdown"); }, 1900);
    onReady(function () { showCountdown("1", "countdown"); }, 2600);
    onReady(function () { showCountdown("FIGHT!", "fight"); }, 3300);
    onReady(function () {
      countdown.remove();
      dom.root.classList.remove("bt-opening");
      app.audio.startBgm();
      handleEvents(engine.start(performance.now()));
    }, 3900);

    /* ---------- 演示模式（网址带 demo=auto / demo=show） ---------- */
    var hashQuery = location.hash.split("?")[1] || "";
    if (/(^|&)demo=auto(?:&|$)/.test(hashQuery)) {
      var tick = 0;
      var autoLoop = function () {
        if (disposed || over) return;
        if (!paused && engine.state.status === "fighting") {
          PLAYERS.forEach(function (side) {
            if (bot && side === "p2") return;
            var p = engine.state.players[side];
            if (p.superReady) {
              releaseSuper(side);
            } else if (p.phase === "answering" && p.question && !dom.players[side].locked) {
              var choice =
                side === "p2" && tick % 4 === 2
                  ? (p.question.answerIndex + 1) % 4
                  : p.question.answerIndex;
              pickAnswer(side, choice);
            }
          });
        }
        tick += 1;
        later(autoLoop, 140);
      };
      onReady(autoLoop, 4050);
    }

    if (/(^|&)demo=show(?:&|$)/.test(hashQuery)) {
      var seedMatch = /(?:^|&)seed=(\d+)/.exec(hashQuery);
      var rng = WA.makeRng(seedMatch ? Number(seedMatch[1]) : 20261202);
      var thinkMs = { p1: [1300, 2800], p2: [1350, 2900] };
      var seenQid = { p1: -1, p2: -1 };
      var dueAt = { p1: 0, p2: 0 };
      var superAt = { p1: 0, p2: 0 };
      var accuracyOf = function (side) {
        var diff =
          engine.state.players[side === "p1" ? "p2" : "p1"].hp - engine.state.players[side].hp;
        return 0.78 + (diff > 300 ? 0.14 : 0) - (diff < -500 ? 0.18 : 0);
      };
      var showLoop = function () {
        if (disposed || over) return;
        var now = performance.now();
        if (!paused && engine.state.status === "fighting") {
          PLAYERS.forEach(function (side) {
            if (bot && side === "p2") return;
            var p = engine.state.players[side];
            if (p.superReady) {
              if (superAt[side]) {
                if (now >= superAt[side]) {
                  superAt[side] = 0;
                  releaseSuper(side);
                }
              } else {
                superAt[side] = now + 700 + rng() * 400;
              }
              return;
            }
            if (p.phase !== "answering" || !p.question || dom.players[side].locked) return;
            if (seenQid[side] !== p.question.id) {
              seenQid[side] = p.question.id;
              dueAt[side] =
                now + thinkMs[side][0] + rng() * (thinkMs[side][1] - thinkMs[side][0]);
              return;
            }
            if (now < dueAt[side]) return;
            var q = p.question;
            pickAnswer(
              side,
              rng() < accuracyOf(side)
                ? q.answerIndex
                : (q.answerIndex + 1 + Math.floor(rng() * 3)) % 4,
            );
          });
        }
        later(showLoop, 50);
      };
      onReady(showLoop, 3950);
    }

    /* ---------- 初始状态 ---------- */
    setHp("p1", engine.state.players.p1.hp, false);
    setHp("p2", engine.state.players.p2.hp, false);
    setCharge("p1", engine.state.players.p1.charge, engine.state.players.p1.superReady);
    setCharge("p2", engine.state.players.p2.charge, engine.state.players.p2.superReady);

    return function cleanup() {
      disposed = true;
      cancelAnimationFrame(rafId);
      timers.forEach(function (id) {
        window.clearTimeout(id);
      });
      timers.clear();
      if (botStatusTimer) window.clearTimeout(botStatusTimer);
      if (enhancer) enhancer.destroy();
      // 暂停中离场时，把动作系统的冻结计数解开，避免下一局一直定格
      if (paused && typeof WA.motionSetFrozen === "function") WA.motionSetFrozen(false);
      if (motionCtl) motionCtl.destroy();
      fx.destroy();
      unbinders.forEach(function (off) {
        off();
      });
      window.removeEventListener("keydown", onKeyDown);
      app.audio.stopBgm();
    };
  };
})(window);
