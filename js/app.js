/**
 * app.js —— 应用外壳：舞台缩放、路由、音量与设置
 * ------------------------------------------------------------------
 * 舞台固定为 1920×1080 的设计稿尺寸，按窗口大小整体等比缩放，
 * 所以无论投影、白板还是电脑显示器，画面比例都和原作一致。
 *
 * 路由（写在网址 hash 上，刷新后仍在原界面）：
 *   #home            首页
 *   #setup           备战设置（#setup?step=heroes 直接进选英雄）
 *   #lists           词表管理
 *   #levels          单人闯关
 *   #battle          战斗（#battle?solo=xueba&demo=auto 等参数可调试）
 *   #result          结算（无数据时显示演示结算）
 */
(function (global) {
  "use strict";

  var WA = global.WA;

  var STAGE_W = 1920;
  var STAGE_H = 1080;

  var SCREENS = {
    home: WA.screenHome,
    setup: WA.screenSetup,
    lists: WA.screenLists,
    result: WA.screenResult,
    levels: WA.screenLevels,
    battle: WA.screenBattle,
  };

  function boot(mount) {
    mount.innerHTML = "";
    var viewport = document.createElement("div");
    viewport.id = "viewport";
    var stage = document.createElement("div");
    stage.id = "stage";
    viewport.appendChild(stage);
    mount.appendChild(viewport);

    /** 窗口变化时重新计算缩放比例。 */
    function fit() {
      var scale = Math.min(
        global.innerWidth / STAGE_W,
        global.innerHeight / STAGE_H,
      );
      stage.style.transform = "translate(-50%, -50%) scale(" + scale + ")";
    }
    global.addEventListener("resize", fit);
    fit();

    // 课堂大屏：禁掉右键菜单、拖拽、双指缩放，避免误触
    document.addEventListener("contextmenu", function (ev) {
      ev.preventDefault();
    });
    document.addEventListener("gesturestart", function (ev) {
      ev.preventDefault();
    });
    document.addEventListener("dragstart", function (ev) {
      ev.preventDefault();
    });
    document.addEventListener(
      "touchmove",
      function (ev) {
        if (ev.touches.length > 1) ev.preventDefault();
      },
      { passive: false },
    );

    var settings = WA.loadSettings();
    var audio = WA.createAudio();
    audio.setMuted(settings.muted);
    audio.setBgmEnabled(settings.bgm);
    // 浏览器要求用户先有一次点击才能出声
    document.addEventListener(
      "pointerdown",
      function () {
        audio.unlock();
      },
      { capture: true },
    );

    var cleanup;

    var app = {
      /** 切换界面；params 会传给对应界面。 */
      go: function (name, params) {
        try {
          if (cleanup) cleanup();
        } catch (err) {
          console.error("卸载界面出错", err);
        }
        cleanup = undefined;
        stage.innerHTML = "";
        stage.className = "screen-" + name;
        var screen = document.createElement("div");
        screen.className = "screen screen-" + name;
        stage.appendChild(screen);
        cleanup = SCREENS[name](screen, app, params);
      },
      audio: audio,
      get settings() {
        return settings;
      },
      /** 合并并保存设置；音量相关改动会立刻生效。 */
      updateSettings: function (patch) {
        settings = Object.assign({}, settings, patch);
        WA.saveSettings(settings);
        if (patch.muted !== undefined) audio.setMuted(settings.muted);
        if (patch.bgm !== undefined) audio.setBgmEnabled(settings.bgm);
      },
      toggleFullscreen: function () {
        var doc = document;
        var el = document.documentElement;
        if (doc.fullscreenElement || doc.webkitFullscreenElement) {
          (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
        } else {
          var request = el.requestFullscreen || el.webkitRequestFullscreen;
          if (request) request.call(el);
        }
      },
      isFullscreen: function () {
        var doc = document;
        return !!(doc.fullscreenElement || doc.webkitFullscreenElement);
      },
    };

    var route = location.hash.slice(1).split("?")[0];
    app.go(SCREENS[route] ? route : "home");
    return app;
  }

  WA.boot = boot;
  boot(document.getElementById("app"));
})(window);
