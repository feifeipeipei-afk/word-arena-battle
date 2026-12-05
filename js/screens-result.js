/**
 * screens-result.js —— 结算界面（三种）
 * ------------------------------------------------------------------
 *   双人对战：VICTORY 大字 + 双方成绩卡（正确率 / 连击 / 伤害 / 剩余血量 / 要再练的词）
 *   打电脑：  你赢了 / 惜败 + 战绩累计 + 错词
 *   闯关：    胜利 / 惜败 + 星级 + 下一关
 * 没有真实对局数据时（直接打开 #result），会用内置演示数据预览界面。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;
  var onTap = WA.onTap;
  var getHero = WA.getHero;

  var SVG_NS = "http://www.w3.org/2000/svg";
  var processedSummaries = new WeakSet(); // 同一份结算只记一次战绩 / 错词

  function svg(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (key) {
      node.setAttribute(key, attrs[key]);
    });
    return node;
  }

  /** 绿色对勾图标。 */
  function checkIcon() {
    var root = svg("svg", { viewBox: "0 0 32 32", width: "34", height: "34", class: "sc-check" });
    root.appendChild(svg("circle", { cx: "16", cy: "16", r: "15", fill: "#3ddc84" }));
    root.appendChild(
      svg("path", {
        d: "M8.5 16.5 L14 22 L24 10.5",
        fill: "none",
        stroke: "#06210f",
        "stroke-width": "4",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
    );
    return root;
  }

  /** 小喇叭图标。 */
  function speakerIcon() {
    var root = svg("svg", { viewBox: "0 0 32 32", width: "30", height: "30", class: "sc-spk" });
    root.appendChild(svg("path", { d: "M4 12 H10 L18 5 V27 L10 20 H4 Z", fill: "currentColor" }));
    root.appendChild(
      svg("path", {
        d: "M22 11 Q26 16 22 21",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "3",
        "stroke-linecap": "round",
      }),
    );
    root.appendChild(
      svg("path", {
        d: "M25.5 7 Q32 16 25.5 25",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "3",
        "stroke-linecap": "round",
      }),
    );
    return root;
  }

  function pct(v) {
    return Math.round(v * 100) + "%";
  }

  /** 玩家显示名：填了名字用名字，否则用英雄名。 */
  function displayName(side, battle) {
    var name = (battle.names[side] || "").replace(/^\s+|\s+$/g, "");
    return name || getHero(battle.chars[side]).nameZh;
  }

  /** 只在首次结算时返回 true（用来写战绩 / 错词本 / 闯关进度）。 */
  function shouldRecord(summary, isDemo) {
    if (isDemo) return false;
    if (processedSummaries.has(summary)) return false;
    processedSummaries.add(summary);
    return true;
  }

  /* ============================================================
   * 成绩卡（双人对战用）
   * ============================================================ */
  function scoreCard(side, data, isWinner, isDraw, audio) {
    var battle = data.battle;
    var stat = data.summary.players[side];
    var hero = getHero(battle.chars[side]);
    var missed = stat.missedWords || [];
    var recovered = stat.recoveredWords || [];

    function isRecovered(word) {
      for (var i = 0; i < recovered.length; i++) {
        if (recovered[i].en === word.en) return true;
      }
      return false;
    }

    var todoWords = [];
    var okWords = [];
    missed.forEach(function (w) {
      (isRecovered(w) ? okWords : todoWords).push(w);
    });
    var ordered = todoWords.concat(okWords);
    var shown = ordered.slice(0, 8);
    var hidden = ordered.length - shown.length;

    var img = h("img", {
      src: hero.card,
      alt: hero.nameZh,
      draggable: "false",
      class: "sc-score-img",
    });
    var glow = h("div", { class: "sc-score-glow" });
    glow.style.background =
      "radial-gradient(ellipse at 50% 60%, " +
      hero.glow +
      "cc 0%, " +
      hero.color +
      "66 40%, transparent 72%)";

    var accFill = h("div", { class: "sc-acc-fill" });
    accFill.style.width = Math.round(stat.accuracy * 100) + "%";
    accFill.style.background = hero.color;

    var hpFill = h("div", { class: "sc-hp-fill" });
    var maxHp = battle.config.maxHp || 1;
    hpFill.style.width = Math.round((stat.hpLeft / maxHp) * 100) + "%";
    hpFill.style.background = hero.color;

    var missBlocks = [];
    if (!ordered.length) {
      missBlocks.push(h("div", { class: "sc-miss-empty" }, "全对，太强了！"));
    } else {
      var grid = h("div", { class: "sc-miss-grid" });
      shown.forEach(function (word) {
        var ok = isRecovered(word);
        var item = h(
          "div",
          { class: "sc-miss-item " + (ok ? "ok" : "todo") },
          h("span", { class: "sc-miss-mark" }, ok ? checkIcon() : h("i", { class: "sc-dot" })),
          h(
            "span",
            { class: "sc-miss-txt" },
            h("span", { class: "sc-miss-en" }, speakerIcon(), word.en),
            h("span", { class: "sc-miss-zh" }, word.zh),
          ),
          h("span", { class: "sc-miss-state" }, ok ? "后来答对了" : "还没拿下"),
        );
        onTap(item, function () {
          if (audio.canSpeak()) audio.speak(word.en);
        });
        grid.appendChild(item);
      });
      missBlocks.push(grid);
    }

    var moreLabel =
      hidden > 0 ? h("span", { class: "sc-miss-more dim" }, "还有 " + hidden + " 个") : null;

    var card = h(
      "div",
      {
        class:
          "panel sc-score-card" +
          (isWinner && !isDraw ? " sc-score-win" : "") +
          (!isDraw && !isWinner ? " sc-score-lose" : ""),
      },
      isWinner && !isDraw ? h("div", { class: "sc-win-badge display" }, "WIN") : null,
      h(
        "div",
        { class: "sc-score-top" },
        h("div", { class: "sc-score-pose" }, glow, img),
        h(
          "div",
          { class: "sc-score-meta" },
          h(
            "div",
            { class: "sc-score-who" },
            h("span", { class: "sc-score-zh cn-strong" }, hero.nameZh),
            h("span", { class: "sc-score-en display" }, hero.nameEn),
          ),
          h(
            "div",
            { class: "sc-acc-row" },
            h("span", { class: "sc-acc-num display" }, pct(stat.accuracy)),
            h(
              "span",
              { class: "sc-score-name" },
              (battle.names[side] || "").trim() ? displayName(side, battle) : side.toUpperCase(),
            ),
          ),
          h("div", { class: "sc-acc-bar" }, accFill),
          h(
            "div",
            { class: "sc-score-stats" },
            h(
              "div",
              { class: "sc-stat" },
              h("span", { class: "sc-stat-k" }, "答对"),
              h("span", { class: "sc-stat-v" }, stat.correct + " / " + stat.answered),
            ),
            h(
              "div",
              { class: "sc-stat" },
              h("span", { class: "sc-stat-k" }, "连击"),
              h("span", { class: "sc-stat-v" }, String(stat.maxCombo)),
            ),
            h(
              "div",
              { class: "sc-stat" },
              h("span", { class: "sc-stat-k" }, "伤害"),
              h("span", { class: "sc-stat-v" }, String(stat.damageDealt)),
            ),
            h(
              "div",
              { class: "sc-stat" },
              h("span", { class: "sc-stat-k" }, "剩余"),
              h("span", { class: "sc-stat-v" }, String(stat.hpLeft)),
            ),
          ),
          h("div", { class: "sc-hp-bar" }, hpFill),
        ),
      ),
      h(
        "div",
        { class: "sc-miss" },
        h(
          "div",
          { class: "sc-miss-head" },
          h("span", { class: "sc-miss-title" }, "要再练的词"),
          ordered.length
            ? h(
                "span",
                { class: "sc-miss-legend" },
                h("span", { class: "sc-miss-lg ok" }, checkIcon(), "后来答对了"),
                h("span", { class: "sc-miss-lg todo" }, h("i", { class: "sc-dot" }), "还没拿下"),
              )
            : null,
          moreLabel,
        ),
        missBlocks,
      ),
    );

    card.style.boxShadow =
      isWinner && !isDraw
        ? "inset 0 0 0 4px " + hero.color + ", 0 0 40px " + hero.glow
        : "inset 0 0 0 2px var(--line)";
    return card;
  }

  /** 单人模式：错词网格。 */
  function missGrid(words, hiddenCount, audio) {
    if (!words.length) return h("div", { class: "sc-miss-empty" }, "全对，太强了！");
    var grid = h("div", { class: "sc-solo-miss-grid" });
    words.forEach(function (word) {
      var item = h(
        "div",
        { class: "sc-solo-miss" },
        h("span", { class: "sc-solo-miss-en" }, word.en),
        h("span", { class: "sc-solo-miss-zh" }, word.zh),
      );
      onTap(item, function () {
        if (audio.canSpeak()) audio.speak(word.en);
      });
      grid.appendChild(item);
    });
    if (hiddenCount > 0) {
      grid.appendChild(
        h("div", { class: "sc-solo-miss-more dim" }, "还有 " + hiddenCount + " 个"),
      );
    }
    return grid;
  }

  /** 单人模式：三项统计。 */
  function soloStats(data) {
    var p1 = data.summary.players.p1;
    return h(
      "div",
      { class: "sc-solo-stats" },
      h(
        "div",
        { class: "sc-solo-stat" },
        h("span", { class: "sc-solo-k" }, "正确率"),
        h("span", { class: "sc-solo-v display" }, WA.fmtPercent(p1.accuracy)),
      ),
      h(
        "div",
        { class: "sc-solo-stat" },
        h("span", { class: "sc-solo-k" }, "最高连击"),
        h("span", { class: "sc-solo-v display" }, String(p1.maxCombo)),
      ),
      h(
        "div",
        { class: "sc-solo-stat" },
        h("span", { class: "sc-solo-k" }, "用时"),
        h("span", { class: "sc-solo-v display" }, WA.fmtDuration(data.summary.durationMs)),
      ),
    );
  }

  /** 单人模式：英雄立绘 + 名字。 */
  function soloPose(side, battle) {
    var hero = getHero(battle.chars[side]);
    var glow = h("div", { class: "sc-solo-glow" });
    glow.style.background =
      "radial-gradient(ellipse at 50% 60%, " +
      hero.glow +
      "cc 0%, " +
      hero.color +
      "66 40%, transparent 72%)";
    return h(
      "div",
      { class: "sc-solo-pose" },
      glow,
      h("img", { class: "sc-solo-img", src: hero.card, alt: hero.nameZh, draggable: "false" }),
      h("div", { class: "sc-solo-hero-nm cn-strong" }, hero.nameZh),
    );
  }

  function bindButtons(app, items) {
    items.forEach(function (item) {
      onTap(item.el, function () {
        app.audio.play("tap");
        item.go();
      });
    });
  }

  /** 统一处理"语音列表就绪后显示喇叭"：隔一会儿再试两次。 */
  function enableSpeakLater(root, app) {
    var timers = [];
    function apply() {
      if (app.audio.canSpeak()) root.classList.add("sc-speak-on");
    }
    apply();
    timers.push(window.setTimeout(apply, 600));
    timers.push(window.setTimeout(apply, 2000));
    return function () {
      timers.forEach(function (t) {
        window.clearTimeout(t);
      });
    };
  }

  function firstMissed(summary, limit) {
    var all = summary.players.p1.missedWords || [];
    var count = Math.min(all.length, limit === undefined ? 8 : limit);
    return all.slice(0, count);
  }

  /* ============================================================
   * 1. 双人对战结算
   * ============================================================ */
  function renderDuelResult(root, app, data) {
    var winner = data.summary.winner;
    var draw = winner === null;
    app.audio.play("victory");

    var headline = draw
      ? h("div", { class: "sc-result-big cn-strong sc-result-draw" }, "平局")
      : h(
          "div",
          { class: "sc-result-big sc-result-victory" },
          h("span", { class: "sc-vic-layer sc-vic-back display" }, "VICTORY"),
          h("span", { class: "sc-vic-layer sc-vic-front display" }, "VICTORY"),
        );
    var subText = draw
      ? "势均力敌，再来一局！"
      : displayName(winner, data.battle) + " 获胜 · 知识点满，赢下这一局！";

    var againBtn = h(
      "button",
      { class: "btn btn-primary sc-result-again", type: "button" },
      "再来一局",
    );
    var changeBtn = h("button", { class: "btn btn-ghost", type: "button" }, "换词表 / 换人");
    var homeBtn = h("button", { class: "btn btn-ghost", type: "button" }, "回主页");
    onTap(againBtn, function () {
      app.audio.play("tap");
      app.go("battle", data.battle);
    });
    onTap(changeBtn, function () {
      app.audio.play("tap");
      app.go("setup");
    });
    onTap(homeBtn, function () {
      app.audio.play("tap");
      app.go("home");
    });

    root.appendChild(h("div", { class: "sc-result-bg" }));
    root.appendChild(h("div", { class: "sc-win-burst" }));
    root.appendChild(
      h(
        "div",
        { class: "sc-result-head" },
        headline,
        h("div", { class: "sc-result-sub cn-strong" }, subText),
      ),
    );
    root.appendChild(
      h(
        "div",
        { class: "sc-result-cols" },
        scoreCard("p1", data, winner === "p1", draw, app.audio),
        scoreCard("p2", data, winner === "p2", draw, app.audio),
      ),
    );
    root.appendChild(h("div", { class: "sc-result-foot" }, againBtn, changeBtn, homeBtn));

    return enableSpeakLater(root, app);
  }

  /* ============================================================
   * 2. 打电脑结算
   * ============================================================ */
  function renderBotResult(root, app, data, isDemo) {
    var win = data.summary.winner === "p1";
    if (win) app.audio.play("victory");

    var level = WA.getBotLevel(data.battle.solo && data.battle.solo.difficultyId);
    if (shouldRecord(data.summary, isDemo)) {
      WA.saveWrongBook(
        WA.addMissedToWrongBook(WA.loadWrongBook(), data.summary, Date.now()),
      );
      app.updateSettings({
        botRecord: WA.bumpRecord(app.settings.botRecord, level.id, win),
      });
    }

    var hero = getHero(data.battle.chars.p1);
    var missed = data.summary.players.p1.missedWords || [];
    var shown = firstMissed(data.summary);
    var hidden = missed.length - shown.length;
    var record = app.settings.botRecord && app.settings.botRecord[level.id];

    var againBtn = h(
      "button",
      { class: "btn btn-primary sc-result-again", type: "button" },
      "再来一次",
    );
    var levelBtn = h("button", { class: "btn btn-ghost", type: "button" }, "换难度");
    var homeBtn = h("button", { class: "btn btn-ghost", type: "button" }, "回主页");
    bindButtons(app, [
      { el: againBtn, go: function () { app.go("battle", data.battle); } },
      { el: levelBtn, go: function () { app.go("setup", { kind: "bot" }); } },
      { el: homeBtn, go: function () { app.go("home"); } },
    ]);

    root.appendChild(h("div", { class: "sc-result-bg" }));
    root.appendChild(h("div", { class: "sc-win-burst" }));
    root.appendChild(
      h(
        "div",
        { class: "sc-result-head" },
        h(
          "div",
          { class: "sc-result-big cn-strong " + (win ? "sc-solo-win" : "sc-solo-lose") },
          win ? "你赢了" : "惜败",
        ),
        h(
          "div",
          { class: "sc-result-sub cn-strong" },
          hero.nameZh + (win ? " 赢下这一局" : " 再练练就能赢"),
        ),
        h("div", { class: "sc-bot-cumu cn-strong" }, "打" + level.nameZh + "：" + WA.fmtRecord(record)),
      ),
    );
    root.appendChild(
      h(
        "div",
        { class: "sc-solo-cols" },
        h(
          "div",
          { class: "panel sc-solo-main" },
          soloPose("p1", data.battle),
          soloStats(data),
          h(
            "div",
            { class: "sc-solo-miss-wrap" },
            h("div", { class: "sc-miss-title" }, "这局错的词"),
            missGrid(shown, hidden, app.audio),
          ),
        ),
        h(
          "div",
          { class: "panel sc-solo-side" },
          h("div", { class: "sc-solo-side-lab cn-strong" }, data.battle.names.p2 || "电脑"),
          soloPose("p2", data.battle),
        ),
      ),
    );
    root.appendChild(h("div", { class: "sc-result-foot" }, againBtn, levelBtn, homeBtn));
  }

  /* ============================================================
   * 3. 闯关结算
   * ============================================================ */
  function renderCampaignResult(root, app, data, isDemo) {
    var win = data.summary.winner === "p1";
    var level = data.battle.solo && data.battle.solo.level ? data.battle.solo.level : 1;
    var stars = WA.starsFor(data.summary, data.battle.config.maxHp);

    if (win) app.audio.play("victory");
    if (shouldRecord(data.summary, isDemo)) {
      WA.saveCampaign(WA.applyCampaignResult(WA.loadCampaign(), level, stars));
      WA.saveWrongBook(
        WA.addMissedToWrongBook(WA.loadWrongBook(), data.summary, Date.now()),
      );
    }

    var missed = data.summary.players.p1.missedWords || [];
    var shown = firstMissed(data.summary);
    var hidden = missed.length - shown.length;
    var allClear = win && level >= WA.MAX_LEVEL;

    var starRow = h("div", { class: "sc-star-row" });
    for (var i = 0; i < 3; i++) {
      var lit = i < stars;
      var star = h("span", { class: "sc-star" + (lit ? " on" : "") }, "★");
      if (lit) star.style.animationDelay = 0.18 + i * 0.32 + "s";
      starRow.appendChild(star);
    }

    var againBtn = h("button", { class: "btn btn-ghost", type: "button" }, "再来一次");
    var levelsBtn = h("button", { class: "btn btn-ghost", type: "button" }, "回关卡");
    var footButtons = [];
    var actions = [];

    if (win && !allClear) {
      var nextBtn = h(
        "button",
        { class: "btn btn-primary sc-result-again", type: "button" },
        "下一关",
      );
      footButtons.push(nextBtn);
      actions.push({
        el: nextBtn,
        go: function () {
          app.go(
            "battle",
            WA.buildCampaignBattle({
              level: level + 1,
              playerHero: data.battle.chars.p1,
              playerName: data.battle.names.p1 || "",
              lastListId: data.battle.listId,
              config: app.settings.config,
            }),
          );
        },
      });
    }
    if (!win) againBtn.className = "btn btn-primary sc-result-again";
    footButtons.push(againBtn);
    footButtons.push(levelsBtn);
    actions.push({
      el: againBtn,
      go: function () {
        app.go("battle", data.battle);
      },
    });
    actions.push({
      el: levelsBtn,
      go: function () {
        app.go("levels");
      },
    });
    bindButtons(app, actions);

    root.appendChild(h("div", { class: "sc-result-bg" }));
    root.appendChild(h("div", { class: "sc-win-burst" }));
    root.appendChild(
      h(
        "div",
        { class: "sc-result-head sc-camp-head" },
        h(
          "div",
          { class: "sc-result-big cn-strong " + (win ? "sc-solo-win" : "sc-solo-lose") },
          win ? "胜利" : "惜败",
        ),
        h("div", { class: "sc-camp-lv cn-strong" }, "第 " + level + " 关"),
        starRow,
        allClear ? h("div", { class: "sc-allclear cn-strong" }, "全部通关") : null,
      ),
    );
    root.appendChild(
      h(
        "div",
        { class: "panel sc-camp-body" },
        soloPose("p1", data.battle),
        soloStats(data),
        h(
          "div",
          { class: "sc-solo-miss-wrap" },
          h("div", { class: "sc-miss-title" }, "这局错的词"),
          missGrid(shown, hidden, app.audio),
        ),
      ),
    );
    root.appendChild(h("div", { class: "sc-result-foot" }, footButtons));
  }

  /* ============================================================
   * 演示数据（直接打开 #result 时预览界面用）
   * ============================================================ */
  var DEMO = {
    battle: {
      listId: "demo",
      listName: "演示词表",
      words: [
        { en: "always", zh: "总是" },
        { en: "usually", zh: "通常" },
        { en: "often", zh: "经常" },
        { en: "sometimes", zh: "有时" },
      ],
      config: Object.assign({}, WA.DEFAULT_CONFIG),
      chars: { p1: "blaze", p2: "frost" },
      names: { p1: "小明", p2: "小红" },
    },
    summary: {
      winner: "p2",
      durationMs: 98000,
      players: {
        p1: {
          correct: 8,
          wrong: 3,
          timeouts: 1,
          answered: 12,
          accuracy: 8 / 12,
          maxCombo: 4,
          damageDealt: 980,
          hpLeft: 0,
          missedWords: [
            { en: "always", zh: "总是" },
            { en: "hardly ever", zh: "几乎从不" },
            { en: "hurt", zh: "伤害" },
            { en: "look after", zh: "照顾；照看" },
            { en: "rarely", zh: "很少" },
            { en: "never", zh: "从不" },
            { en: "ever", zh: "曾经" },
            { en: "sometimes", zh: "有时" },
            { en: "often", zh: "经常" },
          ],
          recoveredWords: [
            { en: "always", zh: "总是" },
            { en: "hurt", zh: "伤害" },
          ],
        },
        p2: {
          correct: 11,
          wrong: 2,
          timeouts: 0,
          answered: 13,
          accuracy: 11 / 13,
          maxCombo: 6,
          damageDealt: 1500,
          hpLeft: 420,
          missedWords: [
            { en: "seldom", zh: "很少" },
            { en: "once", zh: "曾经；一次" },
          ],
          recoveredWords: [{ en: "seldom", zh: "很少" }],
        },
      },
    },
  };

  /** 把演示结算翻转成"玩家一获胜"，方便预览胜利样式。 */
  function demoSummary(p1Wins) {
    var base = DEMO.summary;
    if (!p1Wins) {
      return JSON.parse(JSON.stringify(base));
    }
    var flipped = JSON.parse(JSON.stringify(base));
    flipped.winner = "p1";
    flipped.players.p1 = Object.assign({}, base.players.p2, {
      accuracy: 0.92,
      maxCombo: 7,
      damageDealt: 1600,
      hpLeft: 1280,
      missedWords: base.players.p1.missedWords.slice(0, 6),
      recoveredWords: base.players.p1.recoveredWords.slice(),
    });
    flipped.players.p2 = Object.assign({}, base.players.p1);
    return flipped;
  }

  function demoBotData(p1Wins) {
    var level = WA.getBotLevel("tongzhuo");
    return {
      battle: {
        listId: DEMO.battle.listId,
        listName: DEMO.battle.listName,
        words: DEMO.battle.words.slice(),
        config: Object.assign({}, WA.DEFAULT_CONFIG),
        chars: { p1: "blaze", p2: "frost" },
        names: { p1: "小明", p2: "电脑 · " + level.nameZh },
        solo: { kind: "bot", profile: level.profile, difficultyId: level.id },
      },
      summary: demoSummary(p1Wins),
    };
  }

  function demoCampaignData(p1Wins) {
    return {
      battle: WA.buildCampaignBattle({
        level: 3,
        playerHero: "blaze",
        playerName: "小明",
        lastListId: DEMO.battle.listId,
        config: WA.DEFAULT_CONFIG,
      }),
      summary: demoSummary(p1Wins),
    };
  }

  /* ============================================================
   * 入口
   * ============================================================ */
  WA.screenResult = function (root, app, params) {
    root.classList.add("sc-result");

    var data = params;
    var isDemo = false;
    if (!(params && params.summary && params.battle)) {
      var query = WA.parseHashQuery(location.hash);
      var p1Wins = query.win !== "0" && query.win !== "lose";
      isDemo = true;
      if (query.solo === "bot") data = demoBotData(p1Wins);
      else if (query.solo === "campaign") data = demoCampaignData(p1Wins);
      else data = { battle: DEMO.battle, summary: demoSummary(p1Wins) };
    }

    var solo = data.battle.solo;
    if (solo && solo.kind === "bot") {
      root.classList.add("sc-result-bot");
      renderBotResult(root, app, data, isDemo);
      return;
    }
    if (solo && solo.kind === "campaign") {
      root.classList.add("sc-result-camp");
      renderCampaignResult(root, app, data, isDemo);
      return;
    }
    return renderDuelResult(root, app, data);
  };
})(window);
