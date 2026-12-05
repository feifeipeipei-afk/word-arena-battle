/**
 * fx-plus.js —— 「华丽动效」层（格斗游戏风格的演出加法）
 * ------------------------------------------------------------------
 * 借鉴拳皇 / 街霸 / 罪恶装备的常见手法，在原作动效之上再叠一层：
 *
 *   打击停顿 hitstop   命中瞬间双方定格，受击者高频抖动 —— "卡肉感"的来源
 *   冲击帧             整屏反色闪白两帧（动画式打击的标志性镜头）
 *   镜头               推近命中点 + 顺着打击方向顶一下，再弹回
 *   斩击线 / 冲击环 / 星芒   命中点的动画式特效
 *   突进残影 + 尘土    出招时身后拖出残影，脚下扬起尘土
 *   超必杀定格         速度线铺满全场 + 斜向光带横扫 + 角色停住
 *   连击评价           在"N 连击!"下挂评价词与本轮伤害
 *   播报横幅           先手 / 完胜（满血）/ 逆转（残血翻盘）
 *   危险提示           血量低于 25% 时该侧泛红脉动 + DANGER
 *
 * 与原作的关系：这一层只做"加法"，不改动任何原作逻辑与样式。
 * 关闭方式：设置里的「动效」选「经典」，或网址加 #battle?fx=classic。
 *
 * 接入方式：战斗界面在关键时刻调用 createBattleEnhancer() 返回对象的
 *   impact / dash / guard / heal / superStart / superBlast / ko / event / frame
 *   方法，本模块据此播放对应演出；destroy() 时清理全部节点与定时器。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;

  var STAGE_W = 1920;
  var STAGE_H = 1080;
  var HIT_Y = 380; // 命中点高度（与原作特效一致）
  var FEET_Y = 585; // 脚下高度

  /** 连击评价词。 */
  function rankWord(combo) {
    if (combo >= 9) return "无双!";
    if (combo >= 6) return "超神!";
    if (combo >= 4) return "华丽!";
    if (combo === 3) return "漂亮!";
    return "连击!";
  }

  /** 打击停顿时长（毫秒）：越重停得越久。 */
  function hitstopMs(tier, isSuper) {
    if (isSuper) return 240;
    return tier === 3 ? 150 : tier === 2 ? 100 : 60;
  }

  function createEnhancer(api) {
    var root = api.root;
    var arena = api.arena;
    var effects = api.effects;
    var overlay = api.overlay;
    var heroes = api.heroes;
    var engine = api.engine;
    var fx = api.fx;
    var X = api.ACTOR_X;
    var DIR = api.FACING;

    var timers = [];
    var created = [];
    var destroyed = false;
    var hitstopTimer = 0;
    var freezeTimer = 0;
    var cameraAnim = null;
    var comboDamage = { p1: 0, p2: 0 };
    var lastCombo = { p1: 0, p2: 0 };
    var lowState = { p1: false, p2: false };
    var firstAttackDone = false;

    /* ---------- 镜头容器：背景 / 暗角 / 舞台 / 特效画布一起推拉 ---------- */
    var camera = h("div", { class: "wa-camera" });
    var background = root.querySelector(".bt-background");
    var vignette = root.querySelector(".bt-vignette");
    root.insertBefore(camera, background);
    camera.appendChild(background);
    if (vignette) camera.appendChild(vignette);
    camera.appendChild(arena);
    if (fx && fx.canvas) camera.appendChild(fx.canvas);

    /* ---------- 基础工具 ---------- */
    /** 动作系统是否接管了角色动作与命中特效（避免两层重复绘制）。 */
    function motionOn() {
      return root.classList.contains("wa-motion");
    }

    function later(fn, ms) {
      var id = window.setTimeout(function () {
        timers.splice(timers.indexOf(id), 1);
        if (!destroyed) fn();
      }, ms);
      timers.push(id);
      return id;
    }

    /** 挂一个临时节点，到时间自动移除。 */
    function spawn(node, parent, ttl) {
      created.push(node);
      parent.appendChild(node);
      if (ttl) {
        later(function () {
          if (node.parentNode) node.parentNode.removeChild(node);
        }, ttl);
      }
      return node;
    }

    function rand(a, b) {
      return a + Math.random() * (b - a);
    }

    function restart(el, cls) {
      WA.restartAnim(el, cls);
    }

    /* ---------- 打击停顿 ---------- */
    // 动作系统（motion.js）由 rAF 驱动，CSS 的 animation-play-state 管不到它，
    // 所以这里单独通知它也一起停住，保证"卡肉"时角色动作也定格。
    var hitstopFrozen = false;
    var freezeFrozen = false;

    function freezeMotion() {
      if (typeof WA.motionSetFrozen === "function") WA.motionSetFrozen(true);
    }

    function thawMotion() {
      if (typeof WA.motionSetFrozen === "function") WA.motionSetFrozen(false);
    }

    function hitstop(ms, vibrateSide) {
      root.classList.add("wa-hitstop");
      if (vibrateSide) {
        var actor = api.players[vibrateSide].actor;
        actor.classList.add("wa-vibrate-" + vibrateSide);
        later(function () {
          actor.classList.remove("wa-vibrate-p1", "wa-vibrate-p2");
        }, ms);
      }
      if (fx && fx.setPaused) fx.setPaused(true);
      if (!hitstopFrozen) {
        hitstopFrozen = true;
        freezeMotion();
      }
      if (hitstopTimer) window.clearTimeout(hitstopTimer);
      hitstopTimer = window.setTimeout(function () {
        hitstopTimer = 0;
        root.classList.remove("wa-hitstop");
        if (hitstopFrozen) {
          hitstopFrozen = false;
          thawMotion();
        }
        if (!destroyed && !api.isPaused() && fx && fx.setPaused) fx.setPaused(false);
      }, ms);
    }

    /**
     * 超必杀定格：只冻住角色，特写照常播放。
     * keepActors = true 时角色时钟不冻（动作系统开启时：大招的蓄力 / 发动本身就是一条
     * 按命中时刻倒推的时间线，冻住它会让攻击晚 900ms 才出现，见 motion-super.js）。
     */
    function superFreeze(ms, keepActors) {
      root.classList.add("wa-super-freeze");
      if (fx && fx.setPaused) fx.setPaused(true);
      if (!keepActors && !freezeFrozen) {
        freezeFrozen = true;
        freezeMotion();
      }
      if (freezeTimer) window.clearTimeout(freezeTimer);
      freezeTimer = window.setTimeout(function () {
        freezeTimer = 0;
        root.classList.remove("wa-super-freeze");
        if (freezeFrozen) {
          freezeFrozen = false;
          thawMotion();
        }
        if (!destroyed && !api.isPaused() && fx && fx.setPaused) fx.setPaused(false);
      }, ms);
    }

    /* ---------- 冲击帧 ---------- */
    function impactFrame(dark) {
      spawn(
        h("div", { class: "wa-impact-frame" + (dark ? " wa-dark" : "") }),
        overlay,
        140,
      );
    }

    /* ---------- 镜头 ---------- */
    function moveCamera(o) {
      if (!camera.animate) return;
      camera.style.transformOrigin =
        (o.x / STAGE_W) * 100 + "% " + (o.y / STAGE_H) * 100 + "%";
      if (cameraAnim) cameraAnim.cancel();
      var from = "translate(" + o.kx + "px," + o.ky + "px) scale(" + o.scale + ")";
      var mid =
        "translate(" +
        o.kx * 0.35 +
        "px," +
        o.ky * 0.35 +
        "px) scale(" +
        (1 + (o.scale - 1) * 0.45) +
        ")";
      var keyframes = o.hold
        ? [{ transform: from }, { transform: mid, offset: 0.3 }]
        : [{ transform: from }, { transform: mid, offset: 0.4 }, { transform: "translate(0,0) scale(1)" }];
      cameraAnim = camera.animate(keyframes, {
        duration: o.duration,
        easing: "cubic-bezier(.15,.85,.25,1)",
        fill: o.hold ? "forwards" : "none",
      });
    }

    /* ---------- 命中特效 ---------- */
    function slash(x, y, color, count, power) {
      var box = h("div", { class: "wa-slash", style: { left: x + "px", top: y + "px" } });
      for (var i = 0; i < count; i++) {
        box.appendChild(
          h("i", {
            style: {
              "--rot": Math.round(rand(0, 360)) + "deg",
              "--len": Math.round(rand(180, 340) * (0.8 + power * 0.15)) + "px",
              "--dist": Math.round(rand(40, 150) * (0.8 + power * 0.2)) + "px",
              "--w": Math.round(rand(8, 16) + power * 3) + "px",
              "--c": color,
              "--d": Math.round(i * 16) + "ms",
            },
          }),
        );
      }
      spawn(box, effects, 720);
    }

    function ring(x, y, color, flat, width) {
      var box = h("div", {
        class: "wa-ring" + (flat ? " wa-flat" : ""),
        style: { left: x + "px", top: y + "px" },
      });
      box.appendChild(h("i", { style: { "--c": color, "--bw": (width || 12) + "px" } }));
      spawn(box, effects, 820);
    }

    function star(x, y, color) {
      var box = h("div", { class: "wa-star", style: { left: x + "px", top: y + "px" } });
      box.appendChild(h("i", { style: { "--c": color } }));
      spawn(box, effects, 600);
    }

    function dust(x, y, dir, count) {
      var box = h("div", { class: "wa-dust", style: { left: x + "px", top: y + "px" } });
      var n = count || 6;
      for (var i = 0; i < n; i++) {
        box.appendChild(
          h("i", {
            style: {
              "--s": Math.round(rand(40, 90)) + "px",
              "--dx": Math.round(dir * rand(40, 170)) + "px",
              "--dy": Math.round(rand(-60, -10)) + "px",
              "--d": Math.round(i * 30) + "ms",
            },
          }),
        );
      }
      spawn(box, effects, 940);
    }

    /** 突进残影：把出招者的立绘克隆几份，沿冲刺方向拖在身后。 */
    function ghosts(side, tier) {
      var actor = api.players[side].actor;
      var hero = heroes[side];
      var n = tier >= 3 ? 4 : 3;
      for (var i = 0; i < n; i++) {
        var ghost = actor.cloneNode(true);
        ghost.classList.add("wa-ghost");
        ghost.style.setProperty("--c", hero.glow);
        ghost.style.setProperty("--from", -70 - i * 42 + "px");
        ghost.style.setProperty("--to", 30 + i * 48 + "px");
        ghost.style.setProperty("--d", i * 40 + "ms");
        spawn(ghost, arena, 560);
      }
    }

    /* ---------- 播报横幅 ---------- */
    function banner(text, sub, opts) {
      opts = opts || {};
      var node = h(
        "div",
        {
          class: "wa-banner" + (opts.gold ? " wa-gold" : "") + (opts.low ? " wa-low" : ""),
        },
        text,
        sub ? h("small", null, sub) : null,
      );
      spawn(node, overlay, 1250);
    }

    /* ---------- 速度线 / 光带 ---------- */
    function speedlines(ttl) {
      spawn(h("div", { class: "wa-speedlines" }), overlay, ttl || 1400);
    }

    function band(color) {
      var node = h("div", { class: "wa-band" });
      node.style.setProperty("--wa-color", color);
      spawn(node, overlay, 620);
    }

    /* ---------- 血条抖动 / 危险提示 ---------- */
    function barShake(side) {
      restart(api.players[side].health, "wa-bar-shake");
    }

    function setLow(side, on) {
      if (lowState[side] === on) return;
      lowState[side] = on;
      var cls = "wa-low-" + side;
      if (on) root.classList.add(cls);
      else root.classList.remove(cls);
      var hud = api.players[side].health.parentNode;
      var tag = hud.querySelector(".wa-danger-tag");
      if (on && !tag) {
        var node = h("div", { class: "wa-danger-tag" }, "DANGER");
        created.push(node);
        hud.appendChild(node);
      } else if (!on && tag) {
        tag.remove();
      }
    }

    /* ============================================================
     * 钩子：命中
     * ============================================================ */
    function impact(o) {
      var victim = o.victim;
      var attacker = o.attacker;
      var hero = heroes[attacker];
      var x = X[victim];
      var tier = o.isSuper ? 3 : o.tier;
      var pushDir = victim === "p2" ? 1 : -1;

      hitstop(hitstopMs(o.tier, o.isSuper), victim);
      // 冲击帧只在重击（3 连击以上）、大招、护盾、K.O. 时出现，避免频繁整屏闪白
      if (tier >= 3) impactFrame(o.isSuper);

      moveCamera({
        x: x,
        y: 430,
        scale: o.isSuper ? 1.16 : tier === 3 ? 1.1 : tier === 2 ? 1.06 : 1.03,
        kx: pushDir * tier * 10,
        ky: 0,
        duration: o.isSuper ? 520 : 280,
      });

      // 斩击线 / 冲击环 / 星芒 交给动作系统（motion.js 用新绘制的素材做），这里不重复画
      if (!motionOn()) {
        slash(x, HIT_Y, hero.glow, 4 + tier * 2, tier);
        ring(x, HIT_Y, hero.color, false, 8 + tier * 3);
        if (tier >= 2) {
          star(x, HIT_Y, hero.glow);
          dust(x, FEET_Y, pushDir, 5);
        }
      }
      barShake(victim);
      comboDamage[attacker] += o.damage || 0;
    }

    /* ---------- 钩子：出招突进 ---------- */
    function dash(o) {
      // 残影、拖尾光带、起脚尘土由动作系统负责
      if (motionOn()) return;
      var side = o.from;
      ghosts(side, o.tier);
      dust(X[side] - DIR[side] * 60, FEET_Y, -DIR[side], 6);
    }

    /* ---------- 钩子：护盾挡下致命一击 ---------- */
    function guard(o) {
      var x = X[o.side];
      hitstop(190, o.side);
      impactFrame(false);
      if (!motionOn()) {
        ring(x, HIT_Y, "#4ec8ff", false, 20);
        ring(x, FEET_Y, "#b8f1ff", true, 14);
      }
      moveCamera({ x: x, y: 430, scale: 1.1, kx: (o.side === "p2" ? 1 : -1) * 16, ky: 0, duration: 340 });
      barShake(o.side);
    }

    /* ---------- 钩子：回血 ---------- */
    function heal(o) {
      var x = X[o.side];
      var box = h("div", { class: "wa-plus", style: { left: x + "px", top: FEET_Y + "px" } });
      for (var i = 0; i < 7; i++) {
        box.appendChild(
          h("i", {
            style: {
              "--dx": Math.round(rand(-120, 120)) + "px",
              "--d": Math.round(i * 55) + "ms",
            },
          }),
        );
      }
      spawn(box, effects, 1200);
      ring(x, FEET_Y, "#5dffb0", true, 10);
    }

    /* ---------- 钩子：大招特写开始 ---------- */
    function superStart(o) {
      var hero = heroes[o.from];
      superFreeze(900, motionOn());
      speedlines(1350);
      band(hero.color);
      impactFrame(true);
    }

    /* ---------- 钩子：大招命中 ---------- */
    function superBlast(o) {
      var victim = o.to;
      var hero = heroes[o.from];
      var x = X[victim];
      var pushDir = victim === "p2" ? 1 : -1;

      moveCamera({ x: x, y: 430, scale: 1.2, kx: pushDir * 20, ky: 0, duration: 640 });
      if (!motionOn()) {
        ring(x, HIT_Y, hero.color, false, 24);
        ring(x, FEET_Y, hero.glow, true, 18);
        star(x, HIT_Y, "#ffffff");
        dust(x, FEET_Y, pushDir, 8);
      }

      // 多段打击：连续三次追加爆点 + 逐步加重的震屏。
      // 动作系统开启时，连击由 motion-super.js 的节拍表负责（每一拍对应攻击者的一个动作），这里不再重复。
      if (motionOn()) return;
      for (var i = 0; i < 3; i++) {
        (function (idx) {
          later(function () {
            var px = x + rand(-70, 70);
            var py = HIT_Y + rand(-80, 80);
            if (fx && fx.impact) {
              fx.impact(hero.element, px, py, 3, DIR[victim]);
            }
            if (!motionOn()) slash(px, py, hero.glow, 5, 3);
            restart(root, idx === 2 ? "bt-screen-shake-heavy" : "bt-screen-shake");
          }, 280 + idx * 130);
        })(i);
      }
    }

    /* ---------- 钩子：K.O. ---------- */
    function ko(o) {
      var loser = o.loser;
      var winner = o.winner;
      var x = X[loser];
      var w = engine.state.players[winner];

      hitstop(420, loser);
      impactFrame(false);
      root.classList.add("wa-ko-desat");
      moveCamera({ x: x, y: 430, scale: 1.22, kx: 0, ky: 0, duration: 700, hold: true });
      var flash = h("div", { class: "wa-ko-flash" });
      flash.style.setProperty("--x", (x / STAGE_W) * 100 + "%");
      spawn(flash, overlay, 600);

      later(function () {
        if (w.hp >= w.maxHp) banner("PERFECT", "完胜 · 满血收场", { gold: true, low: true });
        else if (w.hp / w.maxHp <= 0.25) banner("CLUTCH", "逆转 · 残血翻盘", { gold: true, low: true });
        else banner("K.O.", "干净利落", { low: true });
      }, 850);
    }

    /* ---------- 钩子：COUNTER 破招 ---------- */
    function counter(o) {
      var x = X[o.victim];
      hitstop(220, o.victim);
      impactFrame(true);
      moveCamera({ x: x, y: 430, scale: 1.14, kx: (o.victim === "p2" ? 1 : -1) * 14, ky: 0, duration: 360 });
      if (!motionOn()) {
        slash(x, HIT_Y, "#ffffff", 8, 3);
        ring(x, HIT_Y, "#ff4b4b", false, 18);
        star(x, HIT_Y, "#ffffff");
      }
      barShake(o.victim);
      banner("COUNTER!", "破招 · 反击 " + (o.damage || ""), { gold: true });
    }

    /* ---------- 钩子：CLASH 拼刀 ---------- */
    function clash(o) {
      var mid = (X.p1 + X.p2) / 2;
      superFreeze(260);
      impactFrame(true);
      moveCamera({ x: mid, y: 430, scale: 1.12, kx: 0, ky: 0, duration: 420 });
      if (!motionOn()) {
        ring(mid, HIT_Y, "#ffd23f", false, 22);
        star(mid, HIT_Y, "#ffffff");
      }
      restart(root, "bt-screen-shake");
      banner("CLASH!", "拼刀 · " + (o.winner === "p2" ? "右方" : "左方") + "占优", { gold: true });
    }

    /* ---------- 钩子：JUST GUARD 弹反 ---------- */
    function justGuard(o) {
      var x = X[o.side];
      hitstop(240, o.side);
      impactFrame(false);
      if (!motionOn()) {
        ring(x, 330, "#ffffff", false, 26);
        ring(x, FEET_Y, "#b8f1ff", true, 16);
        star(x, 330, "#ffffff");
      }
      moveCamera({ x: x, y: 430, scale: 1.16, kx: (o.side === "p2" ? 1 : -1) * 18, ky: 0, duration: 420 });
      barShake(o.side);
      banner("JUST GUARD!", "完美弹反 · 零伤害反击", { gold: true });
    }

    /* ---------- 钩子：STAGGER 破绽 ---------- */
    function stagger(o) {
      if (o.on === false) return; // 解除时不额外演出，避免太吵
      var x = X[o.side];
      if (!motionOn()) {
        ring(x, HIT_Y, "#ff4b4b", true, 10);
      }
    }

    /* ---------- 钩子：引擎事件（战斗界面已播完原作动画后调用） ---------- */
    function event(ev) {
      if (ev.type === "start") {
        comboDamage = { p1: 0, p2: 0 };
        lastCombo = { p1: 0, p2: 0 };
        firstAttackDone = false;
        return;
      }
      if (ev.type !== "correct") return;

      // 先手播报：全场第一次答对
      if (!firstAttackDone) {
        firstAttackDone = true;
        banner("FIRST ATTACK", "先手!", { gold: false });
      }

      // 连击评价：原作的"N 连击!"已经挂上去了，这里给它加料
      if (ev.combo >= 2) {
        var node = effects.lastElementChild;
        if (node && node.classList.contains("bt-combo-call")) {
          node.classList.add("wa-hot");
          if (ev.combo >= 4) node.classList.add("wa-fire");
          node.appendChild(
            h(
              "span",
              { class: "wa-rank" },
              rankWord(ev.combo) + " · 伤害 " + comboDamage[ev.player],
            ),
          );
        }
      }
    }

    /* ---------- 钩子：每帧（只做很轻的状态巡检） ---------- */
    function frame() {
      var players = engine.state.players;
      for (var i = 0; i < 2; i++) {
        var side = i === 0 ? "p1" : "p2";
        var p = players[side];
        // 连击断了 → 本轮累计伤害清零
        if (p.combo < lastCombo[side]) comboDamage[side] = 0;
        lastCombo[side] = p.combo;
        // 濒死提示
        setLow(side, p.hp > 0 && p.hp / p.maxHp < 0.25);
      }
    }

    function destroy() {
      destroyed = true;
      timers.forEach(function (id) {
        window.clearTimeout(id);
      });
      timers = [];
      if (hitstopTimer) window.clearTimeout(hitstopTimer);
      if (freezeTimer) window.clearTimeout(freezeTimer);
      // 若离开界面时画面还处于定格状态，记得把动作系统的时钟解开
      if (hitstopFrozen) {
        hitstopFrozen = false;
        thawMotion();
      }
      if (freezeFrozen) {
        freezeFrozen = false;
        thawMotion();
      }
      if (cameraAnim) {
        try {
          cameraAnim.cancel();
        } catch (e) {
          /* ignore */
        }
      }
      created.forEach(function (node) {
        if (node.parentNode) node.parentNode.removeChild(node);
      });
      created = [];
      root.classList.remove(
        "wa-hitstop",
        "wa-super-freeze",
        "wa-ko-desat",
        "wa-low-p1",
        "wa-low-p2",
      );
      // 把节点还回原位，保证 destroy 后结构干净
      if (camera.parentNode) {
        root.insertBefore(background, camera);
        if (vignette) root.insertBefore(vignette, background.nextSibling);
        root.insertBefore(arena, vignette ? vignette.nextSibling : background.nextSibling);
        if (fx && fx.canvas && fx.canvas.parentNode === camera) {
          root.insertBefore(fx.canvas, arena.nextSibling);
        }
        camera.remove();
      }
    }

    return {
      impact: impact,
      dash: dash,
      guard: guard,
      counter: counter,
      clash: clash,
      justGuard: justGuard,
      stagger: stagger,
      heal: heal,
      superStart: superStart,
      superBlast: superBlast,
      ko: ko,
      event: event,
      frame: frame,
      destroy: destroy,
    };
  }

  WA.createBattleEnhancer = createEnhancer;
})(window);
