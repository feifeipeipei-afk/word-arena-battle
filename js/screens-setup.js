/**
 * screens-setup.js —— 备战设置 + 选英雄
 * ------------------------------------------------------------------
 * 第 1 步（备战）：选词表、题型、对局长度、每题时间、是否朗读。
 * 第 2 步（选英雄）：左右两侧各自选学院与英雄，可切换对手是"同学"还是"电脑"；
 *                   打电脑时右侧改成难度卡片。
 * 网址带 #setup?step=heroes 时直接进入第 2 步。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;
  var onTap = WA.onTap;
  var getHero = WA.getHero;

  /* 题型 / 对局长度 / 每题时间 / 朗读 / 词表分类 */
  var MODE_OPTIONS = [
    { value: "picture", label: "看图" },
    { value: "en2zh", label: "看英文选中文" },
    { value: "zh2en", label: "看中文选英文" },
    { value: "mixed", label: "混合" },
  ];
  var LENGTH_OPTIONS = [
    { value: 1200, label: "短局" },
    { value: 2000, label: "标准" },
    { value: 3000, label: "长局" },
  ];
  var TIME_OPTIONS = [
    { value: 5, label: "5 秒" },
    { value: 8, label: "8 秒" },
    { value: 10, label: "10 秒" },
    { value: 15, label: "15 秒" },
    { value: 0, label: "不限时" },
  ];
  var SPEAK_OPTIONS = [
    { value: 0, label: "关" },
    { value: 1, label: "开" },
  ];
  var FX_OPTIONS = [
    { value: 1, label: "华丽" },
    { value: 0, label: "经典" },
  ];
  var LIST_FILTERS = [
    { value: "all", label: "全部" },
    { value: "小学", label: "小学" },
    { value: "初中", label: "初中" },
    { value: "mine", label: "我的" },
  ];

  function listMatchesFilter(list, filter) {
    if (filter === "all") return true;
    if (filter === "mine") return !list.builtin;
    return list.grade === filter;
  }

  WA.screenSetup = function (root, app, params) {
    /* ---------- 对手类型：同学 / 电脑 ----------
     * 优先级：传入参数 > 网址 hash 参数 > 上次保存的设置 */
    var query = WA.parseHashQuery(location.hash);
    var wanted = null;
    if (params && typeof params === "object") {
      if (params.kind === "bot") wanted = "bot";
      else if (params.kind === "duel") wanted = "duel";
    }
    if (!wanted) {
      if (query.kind === "bot") wanted = "bot";
      else if (query.kind === "duel") wanted = "duel";
      else wanted = app.settings.opponent === "bot" ? "bot" : "duel";
    }
    var opponent = wanted === "bot" ? "bot" : "human";

    root.classList.add("sc-setup");
    if (opponent === "bot") root.classList.add("sc-setup-bot");
    root.appendChild(h("div", { class: "sc-setup-bg" }));
    var body = h("div", { class: "sc-setup-body" });
    root.appendChild(body);

    /* ---------- 本页状态 ---------- */
    var lists = WA.getLists();
    var filter = "all";
    var listId = app.settings.lastListId;
    var hasList = false;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === listId) hasList = true;
    }
    if (!hasList) listId = lists.length ? lists[0].id : null;

    var mode = app.settings.config.mode;
    var maxHp = app.settings.config.maxHp;
    if (!LENGTH_OPTIONS.some(function (o) { return o.value === maxHp; })) maxHp = 2000;
    var timePerQuestion = app.settings.config.timePerQuestion;
    var speak = app.settings.config.speakInBattle === true;
    var fxPlus = app.settings.fxPlus !== false;
    var heroP1 = getHero(app.settings.chars.p1, "blaze").id;
    var heroP2 = getHero(app.settings.chars.p2, "frost").id;
    var nameP1 = app.settings.names.p1 || "";
    var nameP2 = app.settings.names.p2 || "";
    var difficulty = WA.getBotLevel(app.settings.botDifficulty || WA.DEFAULT_BOT_ID).id;
    var botHero = WA.pickOther(heroP1, WA.HERO_ORDER);
    var toastTimer = 0;

    function persist() {
      app.updateSettings({
        lastListId: listId,
        chars: { p1: heroP1, p2: heroP2 },
        names: { p1: nameP1, p2: nameP2 },
        opponent: opponent,
        fxPlus: fxPlus,
        config: Object.assign({}, app.settings.config, {
          mode: mode,
          maxHp: maxHp,
          timePerQuestion: timePerQuestion,
          speakInBattle: speak,
        }),
      });
    }
    persist();

    function toast(text) {
      var old = root.querySelector(".toast");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var node = h("div", { class: "toast" }, text);
      root.appendChild(node);
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
        toastTimer = 0;
      }, 2400);
    }

    function tap() {
      app.audio.play("tap");
    }

    function currentList() {
      for (var k = 0; k < lists.length; k++) if (lists[k].id === listId) return lists[k];
      return null;
    }

    /** 校验词表能否开战；不行就弹提示并返回 null。 */
    function requireUsableList() {
      var list = currentList();
      if (!list) {
        toast("请先选一份词表");
        return null;
      }
      var problem = WA.validateWords(list.words);
      if (problem) {
        toast(problem);
        return null;
      }
      return list;
    }

    /* ============================================================
     * 第 1 步：备战
     * ============================================================ */
    function renderStep1() {
      body.innerHTML = "";

      var listGrid = h("div", { class: "sc-list-grid" });
      var picHint = h("div", { class: "sc-pic-hint" });
      var speakHint = h("div", { class: "sc-pic-hint" });
      var fxHint = h(
        "div",
        { class: "sc-pic-hint" },
        fxPlus ? "华丽：停顿 · 冲击帧 · 镜头 · 残影" : "经典：与原版动效一致",
      );

      function refreshSpeakHint() {
        if (app.audio.canSpeak()) {
          speakHint.textContent = speak
            ? "每答完一题，把这个词读一遍"
            : "打开后，每答完一题把这个词读一遍";
          speakHint.className = "sc-pic-hint";
        } else {
          speakHint.textContent = "这台电脑没有英文语音，开了也不出声";
          speakHint.className = "sc-pic-hint warn";
        }
      }

      /** 看图模式下的配图覆盖提示。 */
      function refreshPicHint() {
        if (mode !== "picture") {
          picHint.style.display = "none";
          return;
        }
        picHint.style.display = "block";
        var list = currentList();
        if (!list) {
          picHint.textContent = "先选一份词表";
          picHint.className = "sc-pic-hint";
          return;
        }
        var withPic = 0;
        list.words.forEach(function (w) {
          if (w.pic || WA.picKeyOf(w)) withPic += 1;
        });
        if (withPic < 4) {
          picHint.textContent = "这份词表配图不够，会全部出中文题";
          picHint.className = "sc-pic-hint warn";
        } else if (withPic >= list.words.length) {
          picHint.textContent =
            "这份词表 " + list.words.length + " 个词都有配图，全程不出现中文";
          picHint.className = "sc-pic-hint";
        } else {
          picHint.textContent =
            "这份词表 " +
            list.words.length +
            " 个词，" +
            withPic +
            " 个有配图；没配图的词出中文题";
          picHint.className = "sc-pic-hint";
        }
      }

      function renderListGrid() {
        listGrid.innerHTML = "";
        if (!lists.length) {
          var goAdd = h(
            "button",
            { class: "btn btn-primary btn-sm", type: "button" },
            "去添加词表",
          );
          onTap(goAdd, function () {
            tap();
            app.go("lists");
          });
          listGrid.appendChild(
            h(
              "div",
              { class: "sc-empty" },
              h("div", { class: "sc-empty-msg cn-strong" }, "还没有词表"),
              h("div", { class: "sc-empty-sub dim" }, "先加一份，才能开战"),
              goAdd,
            ),
          );
          return;
        }
        var visible = lists.filter(function (l) {
          return listMatchesFilter(l, filter);
        });
        if (!visible.length) {
          listGrid.appendChild(h("div", { class: "sc-empty-msg" }, "这个分类还没有词表"));
          return;
        }
        visible.forEach(function (list) {
          var card = h(
            "div",
            { class: "sc-list-card" + (list.id === listId ? " on" : "") },
            h("div", { class: "sc-list-name cn-strong" }, list.name),
            h(
              "div",
              { class: "sc-list-meta" },
              h("span", { class: "sc-tag" }, list.grade),
              list.unit ? h("span", { class: "sc-list-unit" }, list.unit) : null,
              h("span", { class: "sc-list-count" }, list.words.length + " 词"),
            ),
          );
          onTap(card, function () {
            tap();
            listId = list.id;
            persist();
            renderListGrid();
            refreshPicHint();
          });
          listGrid.appendChild(card);
        });
      }

      /* 分类筛选 chips */
      var filterRow = h("div", { class: "sc-chip-row" });
      var filterChips = [];
      LIST_FILTERS.forEach(function (item) {
        var chip = h(
          "div",
          { class: "chip" + (filter === item.value ? " on" : "") },
          item.label,
        );
        onTap(chip, function () {
          tap();
          filter = item.value;
          filterChips.forEach(function (c, idx) {
            c.className = "chip" + (LIST_FILTERS[idx].value === filter ? " on" : "");
          });
          renderListGrid();
        });
        filterChips.push(chip);
        filterRow.appendChild(chip);
      });

      var manageBtn = h(
        "button",
        { class: "btn btn-ghost btn-sm sc-manage-btn", type: "button" },
        "管理词表",
      );
      onTap(manageBtn, function () {
        tap();
        app.go("lists");
      });

      var leftPanel = h(
        "div",
        { class: "panel sc-setup-left" },
        h(
          "div",
          { class: "sc-setup-head" },
          h("div", { class: "panel-title" }, "WORD LIST"),
          h("div", { class: "sc-setup-h1 cn-strong" }, "选词表"),
          manageBtn,
        ),
        filterRow,
        listGrid,
      );

      /** 生成一组单选 chips。 */
      function chipGroup(options, getValue, setValue, afterChange) {
        var row = h("div", { class: "sc-chip-row" });
        var chips = [];
        options.forEach(function (opt) {
          var chip = h(
            "div",
            { class: "chip" + (getValue() === opt.value ? " on" : "") },
            opt.label,
          );
          onTap(chip, function () {
            tap();
            setValue(opt.value);
            persist();
            chips.forEach(function (c, idx) {
              c.className = "chip" + (options[idx].value === getValue() ? " on" : "");
            });
            refreshPicHint();
            if (afterChange) afterChange();
          });
          chips.push(chip);
          row.appendChild(chip);
        });
        return row;
      }

      var rightPanel = h(
        "div",
        { class: "panel sc-setup-right" },
        h(
          "div",
          { class: "sc-right-tag display" },
          opponent === "bot" ? "STEP 1 · 打电脑" : "STEP 1 · 备战",
        ),
        h(
          "div",
          { class: "sc-sec" },
          h("div", { class: "sc-sec-title cn-strong" }, "题型"),
          chipGroup(
            MODE_OPTIONS,
            function () {
              return mode;
            },
            function (v) {
              mode = v;
            },
          ),
          picHint,
        ),
        h(
          "div",
          { class: "sc-sec" },
          h("div", { class: "sc-sec-title cn-strong" }, "对局长度"),
          chipGroup(
            LENGTH_OPTIONS,
            function () {
              return maxHp;
            },
            function (v) {
              maxHp = v;
            },
          ),
        ),
        h(
          "div",
          { class: "sc-sec" },
          h("div", { class: "sc-sec-title cn-strong" }, "每题时间"),
          chipGroup(
            TIME_OPTIONS,
            function () {
              return timePerQuestion;
            },
            function (v) {
              timePerQuestion = v;
            },
          ),
        ),
        // 读单词 + 动效 并排一行，省出一整节高度（面板高度固定，超出会被 clip-path 裁掉）
        h(
          "div",
          { class: "sc-sec sc-sec-last" },
          h("div", { class: "sc-sec-title cn-strong" }, "朗读与动效"),
          h(
            "div",
            { class: "sc-inline-row" },
            h(
              "div",
              { class: "sc-inline-item sc-sec-speak" },
              h("span", { class: "sc-inline-label" }, "读单词"),
              chipGroup(
                SPEAK_OPTIONS,
                function () {
                  return speak ? 1 : 0;
                },
                function (v) {
                  speak = v === 1;
                },
              ),
            ),
            h(
              "div",
              { class: "sc-inline-item" },
              h("span", { class: "sc-inline-label" }, "动效"),
              chipGroup(
                FX_OPTIONS,
                function () {
                  return fxPlus ? 1 : 0;
                },
                function (v) {
                  fxPlus = v === 1;
                },
                function () {
                  fxHint.textContent = fxPlus ? "华丽：停顿 · 冲击帧 · 镜头 · 残影" : "经典：与原版动效一致";
                },
              ),
            ),
          ),
          speakHint,
          fxHint,
        ),
      );

      var backBtn = h("button", { class: "btn btn-ghost", type: "button" }, "返回");
      var nextBtn = h(
        "button",
        { class: "btn btn-primary sc-fight-btn", type: "button" },
        "选英雄",
      );
      onTap(backBtn, function () {
        tap();
        app.go("home");
      });
      onTap(nextBtn, function () {
        tap();
        if (requireUsableList()) {
          persist();
          renderStep2();
        }
      });

      renderListGrid();
      refreshPicHint();
      window.setTimeout(refreshSpeakHint, 800);

      body.appendChild(leftPanel);
      body.appendChild(rightPanel);
      body.appendChild(h("div", { class: "sc-setup-foot" }, backBtn, nextBtn));
    }

    /* ============================================================
     * 第 2 步：选英雄
     * ============================================================ */
    function renderStep2() {
      body.innerHTML = "";

      function randomHeroId() {
        return WA.HERO_ORDER[Math.floor(Math.random() * WA.HERO_ORDER.length)];
      }

      function ensureBotHeroDiffers() {
        if (botHero === heroP1) botHero = WA.pickOther(heroP1, WA.HERO_ORDER);
      }

      /** 一侧英雄面板（玩家一 / 玩家二）。 */
      function buildHeroSide(side, onPicked) {
        var isP2 = side === "p2";
        var getCurrent = function () {
          return isP2 ? heroP2 : heroP1;
        };
        var setCurrent = function (id) {
          if (isP2) heroP2 = id;
          else heroP1 = id;
        };

        var schoolId = getHero(getCurrent()).element;
        var heroCard = h("div", { class: "sc-hp" });
        var tabs = h("div", { class: "sc-tabs" });
        var grid = h("div", { class: "sc-hgrid" });

        function renderHeroCard() {
          var hero = getHero(getCurrent());
          heroCard.innerHTML = "";
          heroCard.style.background =
            "linear-gradient(" +
            (isP2 ? "270deg" : "90deg") +
            ", " +
            hero.color +
            "55 0%, " +
            hero.color +
            "14 100%)";
          heroCard.style.boxShadow =
            "inset 0 0 0 4px " + hero.color + ", inset 0 0 40px " + hero.glow + "66";

          var glow = h("div", { class: "sc-hp-glow" });
          glow.style.background =
            "radial-gradient(ellipse at 50% 62%, " +
            hero.glow +
            "cc 0%, " +
            hero.color +
            "55 45%, transparent 72%)";
          var img = h("img", {
            class: "sc-hp-img" + (isP2 ? " flip" : ""),
            src: hero.card,
            alt: hero.nameZh,
            draggable: "false",
          });
          var pose = h("div", { class: "sc-hp-pose" }, glow, img);

          var label = h(
            "div",
            { class: "sc-hp-lab display" },
            opponent === "bot" && !isP2 ? "你" : side.toUpperCase(),
          );
          label.style.color = isP2 ? "var(--p2)" : "var(--p1)";

          var nameZh = h("span", { class: "sc-hp-zh cn-strong" }, hero.nameZh);
          nameZh.style.textShadow = "0 0 24px " + hero.glow;
          var role = h("div", { class: "sc-hp-role cn-strong" }, hero.role);
          role.style.color = hero.glow;
          var superRow = h(
            "div",
            { class: "sc-hp-super" },
            h("span", { class: "sc-hp-super-tag" }, "大招"),
            h("span", { class: "sc-hp-super-zh cn-strong" }, hero.superZh),
          );
          var info = h(
            "div",
            { class: "sc-hp-info" },
            label,
            h(
              "div",
              { class: "sc-hp-nm" },
              nameZh,
              h("span", { class: "sc-hp-en display" }, hero.nameEn),
            ),
            h("div", { class: "sc-hp-title display" }, hero.title),
            role,
            h("div", { class: "sc-hp-line" }, hero.line),
            superRow,
          );

          if (isP2) {
            heroCard.appendChild(pose);
            heroCard.appendChild(info);
          } else {
            heroCard.appendChild(info);
            heroCard.appendChild(pose);
          }
        }

        function renderTabs() {
          tabs.innerHTML = "";
          WA.SCHOOLS.forEach(function (school) {
            var active = school.id === schoolId;
            var tab = h("div", { class: "sc-tab" + (active ? " on" : "") }, school.nameZh);
            tab.style.boxShadow = active
              ? "0 0 20px " + school.glow + "99"
              : "inset 0 0 0 3px " + school.color + "88";
            tab.style.background = active ? school.color : "rgba(255,255,255,0.05)";
            onTap(tab, function () {
              tap();
              schoolId = school.id;
              renderTabs();
              renderGrid();
            });
            tabs.appendChild(tab);
          });
        }

        function renderGrid() {
          grid.innerHTML = "";
          WA.heroesOfSchool(schoolId).forEach(function (hero) {
            var active = hero.id === getCurrent();
            var cell = h(
              "div",
              { class: "sc-hcell" + (active ? " on" : "") },
              h("img", {
                class: "sc-hcell-img",
                src: hero.avatar,
                alt: hero.nameZh,
                draggable: "false",
              }),
              h("div", { class: "sc-hcell-nm cn-strong" }, hero.nameZh),
            );
            cell.style.background = active
              ? "linear-gradient(180deg, " + hero.color + "99 0%, " + hero.color + "33 100%)"
              : "linear-gradient(180deg, " + hero.color + "30 0%, " + hero.color + "0c 100%)";
            cell.style.boxShadow = active
              ? "inset 0 0 0 5px " + hero.color + ", inset 0 0 26px " + hero.glow
              : "inset 0 0 0 2px var(--line)";
            onTap(cell, function () {
              tap();
              choose(hero.id);
            });
            grid.appendChild(cell);
          });
        }

        function choose(heroId) {
          setCurrent(heroId);
          schoolId = getHero(heroId).element;
          persist();
          renderHeroCard();
          renderTabs();
          renderGrid();
          if (onPicked) onPicked();
        }

        var randomBtn = h(
          "button",
          { class: "btn btn-ghost sc-rand-btn", type: "button" },
          "随机",
        );
        onTap(randomBtn, function () {
          tap();
          choose(randomHeroId());
        });

        var nameInput = h("input", {
          class: "sc-name-input",
          maxlength: 8,
          placeholder: "你的名字（可不填）",
          value: isP2 ? nameP2 : nameP1,
          onInput: function (ev) {
            var input = ev.target;
            var val = input.value;
            if (val.length > 8) {
              val = val.slice(0, 8);
              input.value = val;
            }
            if (isP2) nameP2 = val;
            else nameP1 = val;
            persist();
          },
          onBlur: function () {
            persist();
          },
        });

        renderHeroCard();
        renderTabs();
        renderGrid();

        return {
          el: h(
            "div",
            { class: "panel sc-hside " + (isP2 ? "sc-hside-r" : "sc-hside-l") },
            heroCard,
            tabs,
            grid,
            h("div", { class: "sc-hbottom" }, nameInput, randomBtn),
          ),
        };
      }

      /** 电脑一侧：英雄展示 + 难度卡片。 */
      function buildBotSide() {
        var heroCard = h("div", { class: "sc-hp" });

        function renderBotHero() {
          var hero = getHero(botHero);
          heroCard.innerHTML = "";
          heroCard.style.background =
            "linear-gradient(270deg, " + hero.color + "55 0%, " + hero.color + "14 100%)";
          heroCard.style.boxShadow =
            "inset 0 0 0 4px " + hero.color + ", inset 0 0 40px " + hero.glow + "66";

          var glow = h("div", { class: "sc-hp-glow" });
          glow.style.background =
            "radial-gradient(ellipse at 50% 62%, " +
            hero.glow +
            "cc 0%, " +
            hero.color +
            "55 45%, transparent 72%)";
          var img = h("img", {
            class: "sc-hp-img flip",
            src: hero.card,
            alt: hero.nameZh,
            draggable: "false",
          });
          var pose = h("div", { class: "sc-hp-pose" }, glow, img);

          var label = h("div", { class: "sc-hp-lab display" }, "电脑");
          label.style.color = "var(--p2)";
          var nameZh = h("span", { class: "sc-hp-zh cn-strong" }, hero.nameZh);
          nameZh.style.textShadow = "0 0 24px " + hero.glow;
          var role = h("div", { class: "sc-hp-role cn-strong" }, hero.role);
          role.style.color = hero.glow;
          var swapBtn = h(
            "button",
            { class: "btn btn-ghost sc-bot-swap", type: "button" },
            "换一个",
          );
          onTap(swapBtn, function () {
            tap();
            botHero = WA.pickOther(heroP1, WA.HERO_ORDER);
            renderBotHero();
          });

          var info = h(
            "div",
            { class: "sc-hp-info" },
            label,
            h(
              "div",
              { class: "sc-hp-nm" },
              nameZh,
              h("span", { class: "sc-hp-en display" }, hero.nameEn),
            ),
            h("div", { class: "sc-hp-title display" }, hero.title),
            role,
          );

          heroCard.appendChild(pose);
          heroCard.appendChild(info);
          heroCard.appendChild(swapBtn);
        }

        var difficultyCol = h("div", { class: "sc-bot-dcol" });
        var cards = [];
        function refreshDifficultyCards() {
          WA.BOT_LEVELS.forEach(function (lv, idx) {
            cards[idx].className = "sc-bot-dcard" + (lv.id === difficulty ? " on" : "");
          });
        }
        WA.BOT_LEVELS.forEach(function (lv) {
          var record = app.settings.botRecord && app.settings.botRecord[lv.id];
          var card = h(
            "button",
            {
              class: "sc-bot-dcard" + (lv.id === difficulty ? " on" : ""),
              type: "button",
            },
            h("span", { class: "sc-bot-dcard-name cn-strong" }, lv.nameZh),
            h("span", { class: "sc-bot-dcard-desc" }, lv.descZh),
            h("span", { class: "sc-bot-dcard-rec" }, WA.fmtRecord(record)),
          );
          onTap(card, function () {
            tap();
            difficulty = lv.id;
            app.updateSettings({ botDifficulty: lv.id });
            refreshDifficultyCards();
          });
          cards.push(card);
          difficultyCol.appendChild(card);
        });

        renderBotHero();
        return h(
          "div",
          { class: "panel sc-hside sc-hside-r sc-hside-bot" },
          heroCard,
          difficultyCol,
        );
      }

      var renderRightSide = function () {};
      var leftSide = buildHeroSide("p1", function () {
        if (opponent === "bot" && botHero === heroP1) {
          botHero = WA.pickOther(heroP1, WA.HERO_ORDER);
          renderRightSide();
        }
      });
      var rightHost = h("div", { class: "sc-hside-host" });
      renderRightSide = function () {
        rightHost.innerHTML = "";
        if (opponent === "bot") rightHost.appendChild(buildBotSide());
        else rightHost.appendChild(buildHeroSide("p2").el);
      };
      ensureBotHeroDiffers();
      renderRightSide();

      var humanBtn = h(
        "button",
        { class: "sc-opp-btn" + (opponent === "human" ? " on" : ""), type: "button" },
        "同学",
      );
      var botBtn = h(
        "button",
        { class: "sc-opp-btn" + (opponent === "bot" ? " on" : ""), type: "button" },
        "电脑",
      );
      function refreshOpponentButtons() {
        humanBtn.className = "sc-opp-btn" + (opponent === "human" ? " on" : "");
        botBtn.className = "sc-opp-btn" + (opponent === "bot" ? " on" : "");
        if (opponent === "bot") root.classList.add("sc-setup-bot");
        else root.classList.remove("sc-setup-bot");
      }
      function setOpponent(next) {
        if (opponent === next) return;
        opponent = next;
        persist();
        refreshOpponentButtons();
        renderRightSide();
      }
      onTap(humanBtn, function () {
        tap();
        setOpponent("human");
      });
      onTap(botBtn, function () {
        tap();
        setOpponent("bot");
      });

      var backBtn = h(
        "button",
        { class: "btn btn-ghost sc-heroes-back", type: "button" },
        "返回",
      );
      var fightBtn = h(
        "button",
        { class: "btn btn-primary sc-fight-btn sc-heroes-fight", type: "button" },
        "开战",
      );
      onTap(backBtn, function () {
        tap();
        renderStep1();
      });
      onTap(fightBtn, function () {
        tap();
        var list = requireUsableList();
        if (!list) return;
        var config = Object.assign({}, app.settings.config, {
          mode: mode,
          maxHp: maxHp,
          timePerQuestion: timePerQuestion,
          speakInBattle: speak,
        });
        persist();
        var battle = {
          listId: list.id,
          listName: list.name,
          words: list.words,
          config: config,
          chars: { p1: heroP1, p2: opponent === "bot" ? botHero : heroP2 },
          names: { p1: nameP1, p2: nameP2 },
        };
        if (opponent === "bot") {
          var lv = WA.getBotLevel(difficulty);
          app.updateSettings({ botDifficulty: lv.id });
          battle.solo = { kind: "bot", profile: lv.profile, difficultyId: lv.id };
          battle.names = { p1: nameP1, p2: "电脑 · " + lv.nameZh };
        }
        app.go("battle", battle);
      });

      body.appendChild(backBtn);
      body.appendChild(h("div", { class: "sc-heroes-title cn-strong" }, "选英雄"));
      body.appendChild(h("div", { class: "sc-opp-switch" }, humanBtn, botBtn));
      body.appendChild(leftSide.el);
      body.appendChild(
        h("div", { class: "sc-vs" }, h("span", { class: "sc-vs-text display" }, "VS")),
      );
      body.appendChild(rightHost);
      body.appendChild(fightBtn);
    }

    if (location.hash.indexOf("step=heroes") >= 0) renderStep2();
    else renderStep1();

    return function cleanup() {
      if (toastTimer) window.clearTimeout(toastTimer);
    };
  };
})(window);
