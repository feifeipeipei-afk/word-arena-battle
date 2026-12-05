/**
 * screens-levels.js —— 单人闯关（50 关）+ 错词本
 * ------------------------------------------------------------------
 * 每页 10 关，每 10 关一个 Boss；打赢才能解锁下一关，按表现评 1~3 星。
 * 顶部可切换词表、切换英雄、打开错词本。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;
  var onTap = WA.onTap;

  function starsText(n) {
    var out = "";
    for (var i = 0; i < 3; i++) out += i < n ? "★" : "☆";
    return out;
  }

  WA.screenLevels = function (root, app) {
    root.classList.add("sc-levels");
    root.appendChild(h("div", { class: "sc-levels-bg" }));

    var campaign = WA.loadCampaign();
    var page = WA.levelPageOf(campaign.unlocked);
    var hashPage = WA.parseHashQuery(location.hash).page;
    if (hashPage) {
      var parsedPage = parseInt(hashPage, 10);
      if (isFinite(parsedPage) && parsedPage >= 1) page = WA.clampPage(parsedPage - 1);
    }

    var lists = WA.getLists();
    var listId = app.settings.lastListId;
    var hasList = false;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === listId) hasList = true;
    }
    if (!hasList) listId = lists.length ? lists[0].id : null;

    var heroId = WA.getHero(app.settings.chars.p1, "blaze").id;
    var wrongCount = WA.loadWrongBook().length;

    function currentListName() {
      for (var k = 0; k < lists.length; k++) {
        if (lists[k].id === listId) return lists[k].name;
      }
      return "词表";
    }

    function tap() {
      app.audio.play("tap");
    }

    var grid = h("div", { class: "sc-levels-grid" });
    var pageLabel = h("div", { class: "sc-levels-pagelab cn-strong" }, "");
    var prevBtn = h(
      "button",
      { class: "btn btn-ghost sc-levels-prev", type: "button" },
      "上一页",
    );
    var nextBtn = h(
      "button",
      { class: "btn btn-ghost sc-levels-next", type: "button" },
      "下一页",
    );
    var listBtn = h(
      "button",
      { class: "btn btn-ghost sc-levels-list", type: "button" },
      "词表：" + currentListName(),
    );
    var heroAvatar = h("img", {
      class: "sc-levels-hero-av",
      src: "",
      alt: "",
      draggable: "false",
    });
    var heroName = h("div", { class: "sc-levels-hero-nm cn-strong" }, "");

    function refreshHero() {
      var hero = WA.getHero(heroId);
      heroAvatar.src = hero.avatar;
      heroAvatar.alt = hero.nameZh;
      heroName.textContent = hero.nameZh;
    }

    function renderGrid() {
      grid.innerHTML = "";
      pageLabel.textContent = "第 " + (page + 1) + " / " + WA.LEVEL_PAGES + " 页";
      prevBtn.className =
        "btn btn-ghost sc-levels-prev" + (page <= 0 ? " disabled" : "");
      nextBtn.className =
        "btn btn-ghost sc-levels-next" + (page >= WA.LEVEL_PAGES - 1 ? " disabled" : "");

      var heroIds = Object.keys(WA.HEROES);
      WA.levelsOfPage(page).forEach(function (level) {
        var spec = WA.levelSpec(level, heroIds, heroId);
        var opponent = WA.getHero(spec.opponent);
        var unlocked = level <= campaign.unlocked;
        var stars = typeof campaign.stars[level] === "number" ? campaign.stars[level] : 0;
        var boss = WA.isBossLevel(level);

        var card = h(
          "div",
          { class: "sc-lv" + (boss ? " boss" : "") + (unlocked ? "" : " locked") },
          h("div", { class: "sc-lv-n cn-strong" }, "第 " + level + " 关"),
          h("img", {
            class: "sc-lv-av",
            src: opponent.avatar,
            alt: opponent.nameZh,
            draggable: "false",
          }),
          h("div", { class: "sc-lv-nm cn-strong" }, opponent.nameZh),
          h("div", { class: "sc-lv-stars" }, starsText(unlocked ? stars : 0)),
          unlocked
            ? null
            : h("div", { class: "sc-lv-lock" }, h("span", { class: "sc-lv-lock-ico" }, "锁")),
        );

        onTap(card, function () {
          if (!unlocked) {
            app.audio.play("wrong");
            return;
          }
          tap();
          app.go(
            "battle",
            WA.buildCampaignBattle({
              level: level,
              playerHero: heroId,
              playerName: app.settings.names.p1 || "",
              lastListId: listId,
              config: app.settings.config,
            }),
          );
        });
        grid.appendChild(card);
      });
    }

    var backBtn = h("button", { class: "btn btn-ghost sc-levels-back", type: "button" }, "返回");
    onTap(backBtn, function () {
      tap();
      app.go("home");
    });

    onTap(listBtn, function () {
      var next = WA.nextInList(
        listId,
        lists.map(function (l) {
          return l.id;
        }),
      );
      if (!next) return;
      tap();
      listId = next;
      app.updateSettings({ lastListId: next });
      listBtn.textContent = "词表：" + currentListName();
    });

    var swapBtn = h("button", { class: "btn btn-ghost sc-levels-swap", type: "button" }, "换英雄");
    onTap(swapBtn, function () {
      tap();
      heroId = WA.getHero(WA.nextInList(heroId, WA.HERO_ORDER)).id;
      app.updateSettings({ chars: { p1: heroId, p2: app.settings.chars.p2 } });
      refreshHero();
      renderGrid();
    });

    onTap(prevBtn, function () {
      if (page <= 0) return;
      tap();
      page -= 1;
      renderGrid();
    });
    onTap(nextBtn, function () {
      if (page >= WA.LEVEL_PAGES - 1) return;
      tap();
      page += 1;
      renderGrid();
    });

    /* ---------- 错词本弹窗 ---------- */
    var wrongBtn = h(
      "button",
      { class: "sc-levels-wrong cn-strong", type: "button" },
      "错词本 " + wrongCount,
    );
    onTap(wrongBtn, function () {
      tap();
      var PAGE_SIZE = 12;
      var book = WA.loadWrongBook().sort(function (a, b) {
        return b.wrong - a.wrong;
      });
      var totalPages = Math.max(1, Math.ceil(book.length / PAGE_SIZE));
      var pageIdx = 0;

      var listBox = h("div", { class: "sc-wb-grid" });
      var pageText = h("div", { class: "sc-wb-page cn-strong" }, "");
      var prev = h("button", { class: "btn btn-ghost", type: "button" }, "上一页");
      var next = h("button", { class: "btn btn-ghost", type: "button" }, "下一页");
      var close = h("button", { class: "btn btn-primary", type: "button" }, "关闭");

      function renderPage() {
        while (listBox.firstChild) listBox.removeChild(listBox.firstChild);
        if (!book.length) {
          listBox.appendChild(h("div", { class: "sc-wb-empty" }, "还没有错词，继续保持！"));
        }
        book.slice(pageIdx * PAGE_SIZE, pageIdx * PAGE_SIZE + PAGE_SIZE).forEach(function (item) {
          listBox.appendChild(
            h(
              "div",
              { class: "sc-wb-item" },
              h("div", { class: "sc-wb-en" }, item.en),
              h("div", { class: "sc-wb-zh" }, item.zh + " · 错 " + item.wrong + " 次"),
            ),
          );
        });
        pageText.textContent = "第 " + (pageIdx + 1) + " / " + totalPages + " 页";
        prev.classList.toggle("sc-wb-off", pageIdx <= 0);
        next.classList.toggle("sc-wb-off", pageIdx >= totalPages - 1);
      }

      var modal = h(
        "div",
        { class: "modal-mask" },
        h(
          "div",
          { class: "modal sc-wb-modal" },
          h("h2", null, "错词本（" + book.length + " 个）"),
          h("p", null, "打错过的词都记在这里，错得多的排前面。"),
          listBox,
          h("div", { class: "sc-wb-foot" }, prev, pageText, next, close),
        ),
      );

      onTap(prev, function () {
        if (pageIdx > 0) {
          tap();
          pageIdx -= 1;
          renderPage();
        }
      });
      onTap(next, function () {
        if (pageIdx < totalPages - 1) {
          tap();
          pageIdx += 1;
          renderPage();
        }
      });
      onTap(close, function () {
        tap();
        modal.remove();
      });

      renderPage();
      root.appendChild(modal);
    });

    refreshHero();
    renderGrid();

    root.appendChild(
      h(
        "div",
        { class: "sc-levels-top" },
        backBtn,
        listBtn,
        wrongBtn,
        pageLabel,
        h("div", { class: "sc-levels-hero" }, heroAvatar, heroName),
        swapBtn,
      ),
    );
    root.appendChild(prevBtn);
    root.appendChild(nextBtn);
    root.appendChild(grid);
  };
})(window);
