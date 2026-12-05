/**
 * screens-home.js —— 首页
 * ------------------------------------------------------------------
 * 背景 + Logo + 三个入口：对战 / 单人闯关 / 词表管理，右上角静音与全屏。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;
  var onTap = WA.onTap;

  WA.screenHome = function (root, app) {
    root.classList.add("sc-home");

    var muteBtn = h(
      "button",
      { class: "icon-btn", type: "button", title: "静音" },
      app.settings.muted ? "🔇" : "🔊",
    );
    var fullBtn = h("button", { class: "icon-btn", type: "button", title: "全屏" }, "⛶");

    onTap(muteBtn, function () {
      var nextMuted = !app.settings.muted;
      if (nextMuted) app.audio.play("tap");
      app.updateSettings({ muted: nextMuted });
      if (!nextMuted) app.audio.play("tap");
      muteBtn.textContent = nextMuted ? "🔇" : "🔊";
    });
    onTap(fullBtn, function () {
      app.audio.play("tap");
      app.toggleFullscreen();
    });

    var startBtn = h(
      "button",
      { class: "btn btn-primary sc-home-start", type: "button" },
      "对战",
    );
    var campaignBtn = h(
      "button",
      { class: "btn btn-ghost sc-home-campaign", type: "button" },
      "单人闯关",
    );
    var listsBtn = h(
      "button",
      { class: "btn btn-ghost sc-home-lists", type: "button" },
      "词表管理",
    );

    onTap(startBtn, function () {
      app.audio.play("tap");
      app.go("setup");
    });
    onTap(campaignBtn, function () {
      app.audio.play("tap");
      app.go("levels");
    });
    onTap(listsBtn, function () {
      app.audio.play("tap");
      app.go("lists");
    });

    root.appendChild(h("div", { class: "sc-home-bg" }));
    root.appendChild(h("div", { class: "sc-home-shade" }));
    root.appendChild(h("div", { class: "sc-home-tools" }, muteBtn, fullBtn));
    root.appendChild(
      h(
        "div",
        { class: "sc-home-logo" },
        h("img", {
          class: "sc-home-logo-img",
          src: "assets/logo-DpH5kBK1.webp",
          alt: "单词擂台 WORD ARENA",
          draggable: "false",
        }),
      ),
    );
    // 版本标识：这是基于另一位博主的开源项目改出来的版本，和原版区分开
    root.appendChild(
      h(
        "div",
        { class: "sc-home-mod" },
        h("span", { class: "sc-home-mod-badge cn-strong" }, "橘改版"),
      ),
    );
    root.appendChild(
      h(
        "div",
        { class: "sc-home-actions" },
        h("div", { class: "sc-home-modes" }, startBtn, campaignBtn),
        listsBtn,
      ),
    );
    root.appendChild(
      h("div", { class: "sc-home-pitch cn-strong" }, "5 大学院 · 50 位英雄 · 看图学单词"),
    );
    root.appendChild(
      h("div", { class: "sc-home-note" }, "双人同屏 · 打电脑 · 单人闯关"),
    );
  };
})(window);
