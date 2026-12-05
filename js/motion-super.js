/**
 * motion-super.js —— 大招演出导演
 * ------------------------------------------------------------------
 * 旧版大招的问题（实测）：
 *   1) 蓄力用的是 guard 蹲姿，又叠了 sy=0.8 的压扁，人物缩到 idle 的 70% 左右；
 *   2) 大招开始时 fx-plus 把角色时钟冻住 900ms，真正的突进要到命中后 800ms 才出现，
 *      画面上是"敌人先挨打，攻击者还蹲在原地"；
 *   3) 全员同一套动作（蹲 → 冲 → 回），完全看不出是谁的大招。
 *
 * 新版按"命中时刻"倒推整条时间线（命中固定在 superStart 后 HIT=1300ms）：
 *
 *   0 ───────── 800 ───── 1100 ── 1300 ─────────── ~1900 ───── ~2800
 *   │ cut-in 横幅盖住画面  │ 横幅沿出招方向扫出 │ 命中 │  连击 / 余震   │ 收招返回
 *   │ 角色在下面蓄力(气场)  │ 露出"正在发动"的角色│ 定格 │ 受击者同步受击 │
 *
 *   · 蓄力阶段：不再缩，所有姿态帧按 POSE_NORM 补偿回 idle 的尺度；
 *   · 发动阶段：在横幅扫出的同时发动（突进 / 腾空 / 回旋 / 隐身 / 俯冲 / 蓄力放射 / 连发），
 *     保证角色在被揭开时就已经在"动"；
 *   · 连击阶段：攻击者与受击者共用一张"节拍表"（beats），每一拍一个姿态 + 一次命中特效，
 *     两边的动作逐拍对齐；打击停顿时两边的时钟一起停，所以永远不会错拍；
 *   · 收招阶段：掠回 / 跳回 / 回旋回 / 现身回 / 飞回原位，落地带烟尘。
 *
 * 7 种动作类型（STYLE 表按英雄的招式名与姿势分配，50 位英雄各归其类）：
 *   rush   突进连击   冲过去一套连打，最后一击把对手挑飞
 *   leap   腾空重砸   跳起 → 滞空 → 俯冲砸地，冲击波 + 余震
 *   spin   回旋冲撞   一边旋转一边撞过去 / 原地旋转放招，打完反向旋转退回
 *   blink  瞬身连斩   隐身掠过，正面 / 头顶 / 背后连续现身斩击
 *   dive   空袭俯冲   冲出画面，从高空斜着砸下来，砸出坑后再补两下
 *   beam   蓄力放射   悬浮聚气，后仰一收一放，持续输出光束
 *   volley 连发弹幕   摆好架势连续投掷 / 发射，弹丸逐发命中
 *
 * 与其他模块的关系：
 *   · 由 motion.js 的 createBattleMotion 创建（传入 kit：角色、特效素材、姿态表等）；
 *   · 暴露 start / impact / look / destroy 四个入口，由战斗界面的钩子调用；
 *   · 大招期间角色会"上锁"（Actor.lock）：普通出招 / 受击 / 答错动画不会把大招打断。
 */
(function (global) {
  "use strict";

  var WA = global.WA;

  /** 命中时刻（自 superStart 起算，毫秒）——必须与 screens-battle.js 的 SUPER_HIT_MS 一致。 */
  var HIT = 1300;
  /** 命中瞬间的打击停顿（fx-plus.js：大招 240ms）。停顿时角色时钟冻结，K.O. 的等待要把它算进去。 */
  var HITSTOP = 240;

  /* ============================================================
   * 数据：英雄 → 大招类型、出招距离
   * ============================================================ */

  var STYLE = {
    // 突进连击：拳 / 板 / 车 / 滑行 / 机甲重拳
    blaze: "rush", mecha: "rush", turbo: "rush", penguin: "rush", surf: "rush", puck: "rush",
    // 腾空重砸：扣篮 / 扣杀 / 锤 / 滑板腾空 / 蘑菇弹跳
    dunk: "leap", smash: "leap", hammer: "leap", zap: "leap", mushroom: "leap",
    // 回旋冲撞：滑冰 / 龟壳 / 竹竿（冲撞式）；潜水 / 发条 / 飞叶（原地旋转放招）
    skate: "spin", turtle: "spin", panda: "spin", diver: "spin", gear: "spin", leaf: "spin",
    // 瞬身连斩：狐火 / 雷光 / 乒乓 / 闪电冲线
    fox: "blink", volt: "blink", ping: "blink", dash: "blink",
    // 空袭俯冲：喷气 / 星际 / 烟花升空 / 凤凰 / 夜枭
    rocket: "dive", nova: "dive", boom: "dive", phoenix: "dive", owl: "dive",
    // 蓄力放射：枪 / 水龙 / 电 / 光波 / 磁 / 重炮 / 乐器 / 喷火
    frost: "beam", splash: "beam", spark: "beam", robo: "beam", magnet: "beam", titan: "beam",
    rock: "beam", drum: "beam", flute: "beam", pepper: "beam", dragon: "beam",
    // 连发弹幕：投掷 / 发射类
    snow: "volley", cone: "volley", acorn: "volley", brick: "volley", star: "volley", honey: "volley",
    kite: "volley", lantern: "volley", drone: "volley", bubble: "volley", blossom: "volley",
    express: "volley", pixel: "volley",
  };
  var ELEMENT_STYLE = { fire: "beam", ice: "beam", thunder: "blink", forest: "volley", steel: "beam" };
  /** 回旋类里"冲撞过去"的英雄；其余在原地旋转放招。 */
  var SPIN_TRAVEL = { skate: 1, turtle: 1, panda: 1 };
  /** 回旋时最适合当"旋转体"的姿态（龟壳的 strike 本身就是蜷成一团的翻滚）。 */
  var SPIN_POSE = { turtle: "strike", skate: "launcher" };

  /**
   * 各英雄 strike / launcher 帧向右伸出的最远距离（相对脚底枢轴，px，取自帧的不透明像素包围盒；
   * 477 表示该帧在画布右缘被裁切）。突进 / 腾空 / 俯冲类用它算停在哪儿，让拳头 / 武器刚好够到对手。
   */
  var REACH = {
    blaze: 292, pepper: 347, boom: 477, fox: 400, phoenix: 443, dragon: 467, rocket: 477, dunk: 477,
    hammer: 315, lantern: 477, snow: 388, skate: 307, bubble: 447, penguin: 331, splash: 366, frost: 448,
    surf: 356, puck: 444, cone: 406, diver: 441, rock: 321, dash: 477, drum: 265, star: 418, smash: 471,
    volt: 304, zap: 272, spark: 388, drone: 377, ping: 331, titan: 476, nova: 477, turbo: 305, pixel: 355,
    gear: 437, mecha: 372, magnet: 433, brick: 430, robo: 369, express: 370, leaf: 450, blossom: 460,
    honey: 461, mushroom: 315, kite: 472, panda: 246, acorn: 427, turtle: 221, flute: 400, owl: 444,
  };

  /**
   * 限高表：那些"会离开地面"的姿态，y 最多能取到多负，才能保证角色不透明像素的最高点
   * 仍然留在屏幕内（留 14px 余量）。数值按"帧的不透明像素包围盒 + motion.js 的 applyTransform
   * 同一套变换数学"离线求得：屏幕最高点 = 94（角色容器 top）+ 504（脚底枢轴）+ 旋转缩放偏移 + y。
   *
   * 必须按英雄给值：launcher 帧的高度差异极大（dunk 477px、diver 只有 359px），
   * 再叠上旋转带来的抬升，固定高度一定有人被屏幕顶部裁掉、有人白白浪费高度。
   * 表里没有的英雄按同类型里最保守的值兜底。
   */
  var LIFT = {
    // 腾空重砸：上升 / 滞空（launcher，rot -4）
    leap: { dunk: -92, smash: -50, hammer: -149, zap: -207, mushroom: -145 },
    // 回旋：整个旋转过程（launcher / strike，rot 0→2160 全程扫描，sx=sy=1.04）
    spin: { diver: 0, gear: 0, leaf: 0, skate: -22, turtle: -38, panda: -19 },
    // 瞬身：头顶现身（strike，rot 38）与终结技（heavy，rot 20）
    blinkAbove: { fox: -108, volt: -134, ping: -66, dash: -249 },
    blinkFin: { fox: -112, volt: -204, ping: -79, dash: -236 },
    // 蓄力放射：悬浮聚气（launcher rot -6 是瓶颈，windup rot -10 更宽松，取两者里更保守的）
    beam: {
      frost: -49, splash: -67, spark: -48, robo: -60, magnet: -50, titan: -69,
      rock: -78, drum: -44, flute: -37, pepper: -75, dragon: -116,
    },
    // 空袭俯冲：命中后的连击（launcher rot -6 / -8）与收招跳回（launcher rot -10）
    diveBeat: { rocket: -191, nova: -87, boom: -111, phoenix: -50, owl: -36 },
    diveBack: { rocket: -177, nova: -73, boom: -97, phoenix: -37, owl: -24 },
    // 受击者被挑飞（hurt，rot -26）：连击最后一拍把对手打上半空，帧高的英雄会被屏幕上沿切掉
    hurt: { acorn: -129, blaze: -124, blossom: -119, boom: -139, brick: -143, bubble: -120,
      cone: -120, dash: -123, diver: -139, dragon: -136, drone: -143, drum: -123, dunk: -133,
      express: -151, flute: -147, fox: -232, frost: -94, gear: -119, hammer: -124, honey: -109,
      kite: -154, lantern: -123, leaf: -113, magnet: -135, mecha: -104, mushroom: -138,
      nova: -100, owl: -135, panda: -158, penguin: -114, pepper: -140, phoenix: -116,
      ping: -99, pixel: -147, puck: -131, robo: -121, rock: -135, rocket: -143, skate: -113,
      smash: -124, snow: -149, spark: -116, splash: -133, star: -137, surf: -122, titan: -128,
      turbo: -83, turtle: -146, volt: -226, zap: -141 },
  };
  /** 同类型里最保守的兜底值（表里查不到时用）。 */
  var LIFT_FALLBACK = {
    leap: -50, spin: 0, blinkAbove: -66, blinkFin: -79, beam: -37, diveBeat: -36, diveBack: -24,
    hurt: -83,
  };

  /** 想要的高度（负数）与限高表取更保守的那个：返回"既能离地、又不会被屏幕顶部裁掉"的 y。 */
  function lift(kind, heroId, want) {
    var table = LIFT[kind];
    var lim = (table && table[heroId] !== undefined) ? table[heroId] : LIFT_FALLBACK[kind];
    if (lim === undefined) return want;
    return want < lim ? lim : want;
  }

  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  WA.SUPER_STYLE = STYLE;

  /* ============================================================
   * 导演
   * ============================================================ */
  WA.createSuperDirector = function (kit) {
    var heroes = kit.heroes;
    var X = kit.X;
    var DIR = kit.DIR;
    var actors = kit.actors;
    var HIT_Y = kit.HIT_Y;
    var FEET_Y = kit.FEET_Y;
    var DIST = Math.abs(X.p2 - X.p1);
    var runs = { p1: null, p2: null };
    var destroyed = false;

    function sfx(name) {
      if (name && kit.audio && kit.audio.play) kit.audio.play(name);
    }

    function shake(cls) {
      WA.restartAnim(kit.root, cls);
    }

    /** 画布粒子冲击（fx.js 的 impact）：命中点的火花 / 碎屑。 */
    function cvImpact(run, tier, dx, dy) {
      if (kit.fx && kit.fx.impact) {
        kit.fx.impact(
          run.element,
          run.vx + (dx !== undefined ? dx : rnd(-60, 60)),
          HIT_Y + (dy !== undefined ? dy : rnd(-60, 40)),
          tier,
          DIR[run.side]
        );
      }
    }

    /** 攻击者当前在舞台上的横坐标 / 纵坐标（用于从"手上"发射弹丸、在身边放特效）。 */
    function atkX(run) {
      return X[run.side] + run.dir * run.actor.cur.x;
    }

    function atkY(run) {
      return HIT_Y - 20 + run.actor.cur.y;
    }

    /* ---------- 一段动作 ---------- */
    function seg(side, poseName, dur, to, o) {
      var p = kit.pose(side, poseName);
      var s = { pose: p.src, pk: p.pk, dur: dur, to: to || {}, ease: "outQuad" };
      if (o) {
        for (var k in o) {
          if (Object.prototype.hasOwnProperty.call(o, k)) s[k] = o[k];
        }
      }
      return s;
    }

    /** 蓄力段吃掉"命中时刻"之前所有剩余时间，保证突进正好在 hitAt 命中。 */
    function withPower(run, power, rest) {
      var sum = 0;
      for (var i = 0; i < rest.length; i++) sum += rest[i].dur;
      power.dur = Math.max(160, run.hitAt - sum);
      return [power].concat(rest);
    }

    /* ============================================================
     * 特效零件（全部基于 assets/fx 的素材，按英雄元素调色）
     * ============================================================ */

    /** 斩击弧光：落在对手身上，角度随机。 */
    function fxSlash(run, size) {
      kit.sprite(Math.random() < 0.5 ? "slash" : "slashCross", {
        x: run.vx + rnd(-50, 50),
        y: HIT_Y + rnd(-60, 50),
        size: size || 440,
        rot: rnd(0, 360),
        element: run.element,
        ttl: 420,
      });
    }

    /** 一般连击点：1~2 道弧光 + 星芒 + 火花 + 画布粒子。power 1 轻 / 2 中。 */
    function fxHit(run, power) {
      fxSlash(run, 360 + power * 70);
      if (power >= 2) fxSlash(run, 480);
      kit.sprite("burst", {
        x: run.vx + rnd(-40, 40),
        y: HIT_Y + rnd(-50, 40),
        size: 200 + power * 70,
        rot: rnd(0, 90),
        element: run.element,
        ttl: 400,
      });
      kit.sparks(run.vx, HIT_Y, run.element, 3 + power * 2, 0.7 + power * 0.2);
      cvImpact(run, 2);
      shake("bt-screen-shake-light");
    }

    /** 地面冲击：双层地波 + 碎石 + 烟尘（落地 / 砸地 / 余震用）。 */
    function fxGround(run, size, debris) {
      kit.sprite("ground", { x: run.vx, y: FEET_Y, w: size, h: size * 0.34, element: run.element, ttl: 700 });
      kit.sprite("ground", { x: run.vx, y: FEET_Y, w: size * 0.64, h: size * 0.22, element: run.element, ttl: 600, delay: 90 });
      var n = debris === undefined ? 5 : debris;
      for (var i = 0; i < n; i++) {
        kit.sprite("dustDebris", {
          x: run.vx + rnd(-100, 100),
          y: FEET_Y - 30,
          size: rnd(70, 130),
          dx: rnd(-190, 190),
          dy: -rnd(120, 280),
          delay: i * 20,
          ttl: 800,
        });
      }
      kit.dust(run.victim, run.dir, 4);
    }

    /** 终结技：星芒 + 双环 + 大地波 + 多重弧光 + 火花 + 画布冲击 + 重震屏。 */
    function fxBig(run) {
      var x = run.vx;
      kit.sprite("burst", { x: x, y: HIT_Y, size: 760, rot: rnd(0, 90), element: run.element, ttl: 600 });
      kit.sprite("ring", { x: x, y: HIT_Y, size: 980, element: run.element, ttl: 700 });
      kit.sprite("ringRoman", { x: x, y: HIT_Y, size: 700, element: run.element, ttl: 650, delay: 60 });
      kit.sprite("ground", { x: x, y: FEET_Y, w: 980, h: 280, element: run.element, ttl: 700 });
      for (var i = 0; i < 4; i++) {
        kit.sprite(i % 2 ? "slashCross" : "slash", {
          x: x + rnd(-60, 60),
          y: HIT_Y + rnd(-70, 60),
          size: rnd(480, 640),
          rot: rnd(0, 360),
          delay: i * 40,
          element: run.element,
          ttl: 460,
        });
      }
      kit.dust(run.victim, run.dir, 5);
      kit.sparks(x, HIT_Y, run.element, 16, 1.4);
      cvImpact(run, 3, -30, -20);
      cvImpact(run, 3, 40, 30);
      shake("bt-screen-shake-heavy");
    }

    function hitFx(power) {
      return function (run) {
        fxHit(run, power);
      };
    }

    /** 出招者身后的拖尾光带 + 脚下烟尘（突进 / 俯冲 / 腾空起跳）。 */
    function fxTrail(run, w, rot) {
      kit.sprite("ribbon", {
        x: atkX(run) + run.dir * 260,
        y: atkY(run) - 20,
        w: w || 900,
        h: 240,
        rot: rot !== undefined ? rot : run.dir > 0 ? 0 : 180,
        element: run.element,
        ttl: 560,
      });
      kit.dust(run.side, -run.dir, 4);
    }

    /** 蓄力：脚下不断冒出向上飘的火花，节奏由 hitAt 决定。 */
    function fxPower(run) {
      var n = Math.max(4, Math.floor((run.hitAt - 520) / 70));
      (function pulse(i) {
        if (i >= n || run.dead) return;
        kit.sprite("spark", {
          x: X[run.side] + run.dir * run.actor.cur.x + rnd(-110, 110),
          y: FEET_Y - rnd(0, 50),
          size: rnd(26, 50),
          dx: rnd(-30, 30),
          dy: -rnd(160, 340),
          element: run.element,
          ttl: 760,
        });
        kit.later(function () {
          pulse(i + 1);
        }, 70);
      })(0);
      // 脚下一圈地波，表示"气场展开"
      kit.sprite("ground", { x: X[run.side], y: FEET_Y, w: 700, h: 200, element: run.element, ttl: 640, delay: 120 });
    }

    /** 蓄力球：在身前聚拢（beam / volley 的"手上聚气"）。 */
    function fxOrb(run, size) {
      kit.sprite("charge", {
        x: atkX(run) + run.dir * (run.reach * 0.8),
        y: atkY(run) - 30,
        size: size || 280,
        element: run.element,
        ttl: 700,
      });
    }

    /** 回旋：围着攻击者当前位置甩出几道弧光，像一圈旋风。 */
    function fxWhirl(run) {
      var ax = atkX(run);
      var ay = atkY(run);
      for (var k = 0; k < 3; k++) {
        kit.sprite(k % 2 ? "slashCross" : "slash", {
          x: ax + rnd(-40, 40),
          y: ay + rnd(-70, 50),
          size: rnd(360, 480),
          rot: rnd(0, 360),
          delay: k * 45,
          element: run.element,
          ttl: 380,
        });
      }
    }

    /** 从攻击者"手上"向对手发射一枚弹丸（画布弹道，飞行 flight 毫秒后正好命中）。 */
    function fire(run, flight) {
      if (!kit.fx || !kit.fx.projectile) return;
      kit.fx.projectile(
        run.element,
        atkX(run) + run.dir * run.reach * 0.8,
        atkY(run) - 10,
        run.vx,
        HIT_Y + rnd(-40, 40),
        flight,
        2
      );
    }

    /* ============================================================
     * 节拍表 → 攻击者 / 受击者两条时间线
     * ============================================================
     * beat: { d 时长, pose 攻击者姿态, a 攻击者目标 {x(相对站位),ax(绝对),y,rot,sx,sy},
     *         v 受击者目标 {x,y,rot}, vp 受击者姿态, fx 特效函数, sfx 音效, flash 白闪,
     *         ghost, shake, warp(run) 瞬移起点, ease }
     */
    function buildBeats(run, beats) {
      var atk = [];
      var vic = [];
      beats.forEach(function (b, i) {
        var a = b.a || {};
        var to = {
          x: a.ax !== undefined ? a.ax : run.stand + (a.x || 0),
          y: a.y || 0,
          rot: a.rot || 0,
          sx: a.sx || 1,
          sy: a.sy || 1,
        };
        var o = {
          ease: b.ease || "outQuad",
          ghost: b.ghost,
          shake: b.shake,
          snapRot: b.snapRot,
          // 第一拍打上 tag：命中瞬间 impact() 会把攻击者对齐到这里（见 Actor.syncTo）
          tag: i === 0 ? "beat0" : undefined,
          onEnter: function (actor) {
            if (run.dead) return;
            if (b.flash) actor.flash(60);
            if (b.fx) b.fx(run, i);
            sfx(b.sfx);
          },
        };
        if (b.warp) o.warp = b.warp(run);
        atk.push(seg(run.side, b.pose, b.d, to, o));

        var v = b.v || {};
        vic.push(
          seg(run.victim, b.vp || "hurt", b.d, {
            x: v.x || 0,
            // 被挑飞的高度按受击者英雄限高（turbo / frost / ping 这几位的 hurt 帧偏高）
            y: lift("hurt", heroes[run.victim].id, v.y || 0),
            rot: v.rot || 0,
          }, {
            ease: b.vease || "outQuad",
            shake: b.vshake,
          })
        );
      });
      return { atk: atk, vic: vic };
    }

    /** 受击者的常规收尾：落地 → 起身回位。 */
    function victimTail(run, landX, landRot) {
      return [
        seg(run.victim, "hurt", 220, { x: landX === undefined ? -170 : landX, y: 0, rot: landRot === undefined ? -14 : landRot }, {
          ease: "inQuad",
          onEnter: function () {
            if (!run.dead) kit.dust(run.victim, run.dir, 3);
          },
        }),
        seg(run.victim, "idle", 380, { x: 0, y: 0, rot: 0 }, { ease: "outCubic" }),
      ];
    }

    function powerOff(run) {
      return function () {
        run.actor.setPower(false);
      };
    }

    /* ============================================================
     * 7 种动作类型
     * ============================================================ */
    var PLAN = {};

    /* ---------- rush 突进连击 ---------- */
    PLAN.rush = function (run) {
      var s = run.side;
      var cx = run.stand;
      var pre = withPower(run, seg(s, "windup", 0, { x: -14, y: -4, sx: 1.03, sy: 1.03 }, { shake: 2 }), [
        seg(s, "windup", 260, { x: -66, y: 0, rot: -6, sx: 1.05 }, { ease: "inOutQuad" }),
        seg(s, "dash", 440, { x: cx, y: 0, rot: 3, sx: 1.08 }, {
          ease: "inQuad",
          ghost: 26,
          onEnter: function () {
            fxTrail(run, 980);
            kit.later(function () { fxTrail(run, 760); }, 140);
            kit.later(function () { fxTrail(run, 600); }, 280);
          },
        }),
      ]);
      var beats = [
        { d: 80, pose: "strike", a: { x: 22 }, v: { x: -60, y: -8, rot: -8 }, fx: function (r) { fxSlash(r, 520); }, sfx: "hit2", flash: true },
        { d: 110, pose: "launcher", a: { x: 8, y: -18, rot: -3 }, v: { x: -48, y: -34, rot: -6 }, fx: hitFx(2), sfx: "hit1" },
        { d: 110, pose: "attack", a: { x: 34 }, v: { x: -76, y: -10, rot: -11 }, fx: hitFx(2), sfx: "hit2" },
        { d: 110, pose: "launcher", a: { x: 14, y: -26, rot: -4 }, v: { x: -58, y: -44, rot: -7 }, fx: hitFx(2), sfx: "hit1" },
        { d: 170, pose: "heavy", a: { x: 62, rot: 6, sx: 1.1 }, v: { x: -210, y: -130, rot: -26 }, fx: fxBig, sfx: "hit3", flash: true },
      ];
      var post = [
        seg(s, "heavy", 90, { x: cx + 62, rot: 4, sx: 1.08 }, { onEnter: powerOff(run) }),
        seg(s, "dodge", 430, { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, { ease: "outCubic", ghost: 40 }),
        seg(s, "idle", 170, { x: 0 }, { onEnter: function () { kit.dust(s, -run.dir, 3); } }),
      ];
      return { pre: pre, beats: beats, post: post, vicTail: victimTail(run) };
    };

    /* ---------- leap 腾空重砸 ---------- */
    PLAN.leap = function (run) {
      var s = run.side;
      var cx = run.stand;
      // 滞空高度按英雄限高（帧高的差异 + 旋转抬升，固定 220 会让 dunk / smash 的头被屏幕顶部裁掉）
      var hoverY = lift("leap", run.hero.id, -238);
      var H = -hoverY - 18; // 上升段比滞空段低一点
      var pre = withPower(run, seg(s, "windup", 0, { x: -12, y: -6, sx: 1.03, sy: 1.03 }, { shake: 2 }), [
        seg(s, "windup", 200, { x: -26, y: 4, rot: -3, sx: 1.08, sy: 0.97 }),
        // 上升与滞空用同一个倾角（原先上升段 rot -10 + sy 1.04 会把伸出去的手再抬高一截）
        seg(s, "launcher", 270, { x: cx * 0.45, y: -H, rot: -4, sx: 1, sy: 1 }, {
          ease: "outCubic",
          ghost: 34,
          onEnter: function () {
            kit.sprite("ground", { x: X[s], y: FEET_Y, w: 760, h: 220, element: run.element, ttl: 640 });
            kit.dust(s, -run.dir, 6);
            kit.sprite("ribbon", { x: atkX(run), y: 360, w: 520, h: 220, rot: 270, element: run.element, ttl: 520 });
          },
        }),
        seg(s, "launcher", 110, { x: cx * 0.62, y: hoverY, rot: -4 }, { ease: "inOutQuad" }),
        seg(s, "strike", 170, { x: cx, y: 0, rot: 22, sx: 1.08, sy: 1.05 }, {
          ease: "inCubic",
          ghost: 22,
          onEnter: function () {
            fxTrail(run, 700, run.dir > 0 ? 62 : 118);
          },
        }),
      ]);
      var beats = [
        { d: 140, pose: "strike", a: { x: 10, rot: 6, sx: 1.06, sy: 0.97 }, v: { x: -95, y: -12, rot: -9 },
          fx: function (r) { fxGround(r, 1000, 7); }, sfx: "hit3", flash: true },
        { d: 150, pose: "launcher", a: { x: 10, y: -22, rot: -4 }, v: { x: -70, y: -70, rot: -6 },
          fx: function (r) { fxGround(r, 640, 3); cvImpact(r, 2); }, sfx: "hit1" },
        { d: 150, pose: "strike", a: { x: 12, rot: 3, sy: 0.98 }, v: { x: -100, y: -8, rot: -10 },
          fx: function (r) { fxGround(r, 760, 4); cvImpact(r, 2); shake("bt-screen-shake"); }, sfx: "hit2" },
        { d: 170, pose: "launcher", a: { x: 16, y: -34, rot: -6 }, v: { x: -60, y: -60, rot: -5 },
          fx: function (r) { kit.sparks(r.vx, HIT_Y, r.element, 8, 1); } },
        { d: 150, pose: "strike", a: { x: 22, rot: 10, sx: 1.1 }, v: { x: -200, y: -110, rot: -24 }, fx: fxBig, sfx: "hit3", flash: true },
      ];
      var post = [
        seg(s, "strike", 110, { x: cx + 22, rot: 8, sx: 1.06 }, { onEnter: powerOff(run) }),
        seg(s, "launcher", 260, { x: cx * 0.5, y: lift("leap", run.hero.id, -120), rot: -8 }, { ghost: 40 }),
        seg(s, "windup", 220, { x: 0, y: 0, rot: 0, sx: 1.04 }, { ease: "inQuad" }),
        seg(s, "idle", 170, { x: 0 }, { onEnter: function () { kit.dust(s, -run.dir, 4); } }),
      ];
      return { pre: pre, beats: beats, post: post, vicTail: victimTail(run) };
    };

    /* ---------- spin 回旋冲撞（冲撞式 / 原地旋转放招） ---------- */
    PLAN.spin = function (run) {
      var s = run.side;
      var travel = !!SPIN_TRAVEL[run.hero.id];
      var sp = SPIN_POSE[run.hero.id] || "launcher";
      var R = 720;
      var cx = run.stand;
      var home = travel ? 0 : 30; // 原地旋转时站位
      // 原地旋转（diver / gear / leaf）的旋转体是"向前伸出去"的姿态，绕身体中心转满两圈时
      // 伸出去的那一端会甩到屏幕上方：实测即使不离地（y=0）也会超出 60~120px。
      // 所以原地旋转不抬离地面，并把旋转体收到 0.85（转起来的"团身"感），保证全程留在画面内。
      var kSpin = travel ? 1.04 : 0.85;
      var rise = lift("spin", run.hero.id, travel ? -20 : 0);
      var pre = withPower(run, seg(s, "windup", 0, { x: -12, y: travel ? -8 : -30, rot: -6, sx: 1.03, sy: 1.03 }, { shake: 2 }), [
        seg(s, "windup", 300, { x: travel ? -50 : -20, y: travel ? 0 : -34, rot: -40, sx: 1.05 }, { ease: "inOutQuad" }),
        seg(s, sp, 440, { x: travel ? cx : home, y: rise, rot: R, sx: kSpin, sy: kSpin }, {
          ease: "inQuad",
          ghost: 24,
          // 原地旋转起手：先把身子收到 kSpin 并落回地面，再开始转。
          // 否则"蓄力后仰（rot -40、离地 34px、1.05 倍）"到"旋转体"的中间状态会把伸出去的那一端甩出屏幕上沿。
          warp: travel ? undefined : { y: 0, sx: kSpin, sy: kSpin },
          onEnter: function () {
            fxWhirl(run);
            kit.later(function () { fxWhirl(run); }, 150);
            kit.later(function () { fxWhirl(run); }, 300);
            if (travel) fxTrail(run, 760);
          },
        }),
      ]);
      var base = travel ? cx : home;
      var yHit = lift("spin", run.hero.id, travel ? -14 : 0);
      var beats = [];
      var wob = [10, -14, 22, -8];
      for (var i = 0; i < 4; i++) {
        beats.push({
          d: 130,
          pose: sp,
          a: {
            ax: base + (travel ? wob[i] : (i % 2 ? -6 : 8)),
            y: lift("spin", run.hero.id, yHit - (i % 2 ? 8 : 0)),
            rot: R + 300 * (i + 1),
            sx: kSpin,
            sy: kSpin,
          },
          v: { x: -50 - (i % 2) * 22, y: -8 - (i % 2) * 28, rot: -6 - (i % 2) * 3 },
          fx: function (r, idx) { fxWhirl(r); fxHit(r, 2); if (!travel) cvImpact(r, 3); },
          sfx: i % 2 ? "hit1" : "hit2",
          flash: i === 0,
        });
      }
      beats.push({
        d: 190,
        pose: "strike",
        a: {
          ax: base + (travel ? 60 : 50),
          y: 0, // 终结拍放大到 1.1，再离地就会顶出屏幕上沿
          rot: R + 1440,
          sx: travel ? 1.1 : kSpin,
        },
        v: { x: -210, y: -130, rot: -26 },
        fx: fxBig,
        sfx: "hit3",
        flash: true,
      });
      var post = [
        seg(s, "strike", 90, { x: base + (travel ? 60 : 50), y: 0, rot: R + 1440, sx: travel ? 1.08 : kSpin }, { onEnter: powerOff(run) }),
        seg(s, sp, 460, { x: 0, y: lift("spin", run.hero.id, travel ? -10 : 0), rot: -720, sx: travel ? 1.02 : kSpin, sy: travel ? 1.02 : kSpin }, { ease: "outCubic", ghost: 30, snapRot: true }),
        seg(s, "idle", 200, { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, {
          snapRot: true,
          onEnter: function () { kit.dust(s, -run.dir, 4); },
        }),
      ];
      var out = { pre: pre, beats: beats, post: post, vicTail: victimTail(run) };
      if (!travel) out.beam = { x: X[s] + run.dir * (home + run.reach * 0.6), y: 330 };
      return out;
    };

    /* ---------- blink 瞬身连斩 ---------- */
    PLAN.blink = function (run) {
      var s = run.side;
      var cx = run.stand;
      var pre = withPower(run, seg(s, "windup", 0, { x: -12, y: -4, sx: 1.03, sy: 1.03 }, { shake: 3 }), [
        seg(s, "windup", 230, { x: -30, y: 2, rot: -4, sx: 1.06 }, {
          onEnter: function (a) {
            a.flash(80);
            kit.sprite("lightning", { x: atkX(run) + run.dir * 80, y: 360, w: 520, h: 260, rot: run.dir > 0 ? 0 : 180, element: run.element, ttl: 420 });
          },
        }),
        // 隐身：身体淡出，原地留下一圈烟与残影
        seg(s, "windup", 170, { x: -10, y: -6, sx: 1.04, a: 0 }, {
          ease: "inQuad",
          ghost: 40,
          onEnter: function () {
            kit.dust(s, -run.dir, 5);
            kit.sprite("ringRoman", { x: X[s], y: 360, size: 520, element: run.element, ttl: 520 });
          },
        }),
        // 隐身赶路：只在半空留下一道道光带，指向对手
        seg(s, "strike", 330, { x: cx - 120, y: 0, a: 0 }, {
          ease: "linear",
          onEnter: function () {
            for (var k = 0; k < 4; k++) {
              (function (kk) {
                kit.later(function () {
                  kit.sprite(kk % 2 ? "lightning" : "ribbon", {
                    x: X[s] + run.dir * (200 + kk * 220),
                    y: 340 + rnd(-30, 30),
                    w: 800,
                    h: kk % 2 ? 300 : 200,
                    rot: run.dir > 0 ? 0 : 180,
                    element: run.element,
                    ttl: 420,
                  });
                }, kk * 70);
              })(k);
            }
          },
        }),
        // 现身：在对手面前"啪"地出现——白闪 + 身后一圈烟，不放星芒（星芒是"命中"的语言，会和命中点混淆）
        seg(s, "strike", 100, { x: cx, y: 0, rot: 2, sx: 1.08, a: 1 }, {
          ease: "outCubic",
          ghost: 32,
          warp: { x: cx - 90, y: 0, rot: 0, sx: 1.04, sy: 1, a: 1 },
          onEnter: function (a) {
            a.flash(70);
            kit.dust(s, -run.dir, 4);
            kit.sprite("ringRoman", { x: atkX(run), y: 360, size: 460, element: run.element, ttl: 480 });
          },
        }),
      ]);
      // 每次换位都是"瞬间现身"：alpha 直接拉满（不做半透明淡入），靠白闪 + 原地残影表达位移
      var above = function (r) { return { x: cx + 70, y: lift("blinkAbove", r.hero.id, -230), rot: 38, sx: 1.05, a: 1 }; };
      var behind = function (r) { return { x: DIST + 130, y: 0, rot: 0, sx: -1, a: 1 }; };
      var low = function (r) { return { x: cx - 60, y: 0, rot: -3, sx: 1, a: 1 }; };
      var fin = function (r) { return { x: cx + 20, y: lift("blinkFin", r.hero.id, -140), rot: 20, sx: 1.05, a: 1 }; };
      var beats = [
        { d: 120, pose: "strike", a: { x: 16 }, v: { x: -60, y: -8, rot: -8 }, fx: function (r) { fxSlash(r, 560); cvImpact(r, 2); }, sfx: "hit2" },
        { d: 120, pose: "strike", warp: above, a: { x: 90, y: -60, rot: 30 }, v: { x: -60, y: -40, rot: -8 }, fx: hitFx(2), sfx: "hit1", flash: true },
        { d: 120, pose: "strike", warp: behind, a: { ax: DIST + 110, sx: -1 }, v: { x: 46, y: 0, rot: 8 }, fx: hitFx(2), sfx: "hit2", flash: true },
        { d: 120, pose: "launcher", warp: low, a: { x: -24, y: -24, rot: -6 }, v: { x: -80, y: -30, rot: -9 }, fx: hitFx(2), sfx: "hit1", flash: true },
        { d: 170, pose: "heavy", warp: fin, a: { x: 50, rot: 8, sx: 1.1 }, v: { x: -210, y: -130, rot: -26 }, fx: fxBig, sfx: "hit3", flash: true },
      ];
      var post = [
        seg(s, "heavy", 60, { x: cx + 50, y: 0, rot: 8, sx: 1.08, a: 0 }, { ease: "inQuad", onEnter: powerOff(run) }),
        // 收招：在原地"啪"地现身（先瞬移回家，再淡入 + 白闪）
        seg(s, "idle", 230, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, a: 1 }, {
          warp: { x: 0, y: 0, rot: 0, sx: 1, sy: 1, a: 0 },
          ease: "outCubic",
          onEnter: function (a) {
            a.flash(70);
            kit.dust(s, -run.dir, 4);
            kit.sprite("ringRoman", { x: X[s], y: 360, size: 520, element: run.element, ttl: 520 });
          },
        }),
      ];
      return { pre: pre, beats: beats, post: post, vicTail: victimTail(run) };
    };

    /* ---------- dive 空袭俯冲 ---------- */
    PLAN.dive = function (run) {
      var s = run.side;
      var cx = run.stand;
      var UP = -640; // 冲出画面上沿
      var pre = withPower(run, seg(s, "windup", 0, { x: -10, y: -6, sx: 1.03, sy: 1.03 }, { shake: 3 }), [
        seg(s, "windup", 170, { x: -22, y: 4, sx: 1.08, sy: 0.97 }),
        seg(s, "launcher", 230, { x: 50, y: UP, rot: -14, sx: 1, sy: 1.06 }, {
          ease: "inQuad",
          ghost: 26,
          onEnter: function () {
            kit.sprite("burst", { x: X[s], y: FEET_Y - 40, size: 560, element: run.element, ttl: 500 });
            kit.sprite("ground", { x: X[s], y: FEET_Y, w: 800, h: 230, element: run.element, ttl: 640 });
            kit.dust(s, -run.dir, 6);
            kit.sprite("ribbon", { x: atkX(run), y: 330, w: 760, h: 240, rot: 270, element: run.element, ttl: 560 });
          },
        }),
        // 在画面外盘旋，同时在对手脚下标出落点
        seg(s, "launcher", 170, { x: cx * 0.7, y: UP - 60, rot: 0 }, {
          ease: "linear",
          onEnter: function () {
            kit.sprite("ground", { x: run.vx, y: FEET_Y, w: 820, h: 240, element: run.element, ttl: 520 });
            kit.sprite("ringRoman", { x: run.vx, y: FEET_Y - 10, size: 560, element: run.element, ttl: 620, delay: 80 });
          },
        }),
        seg(s, "strike", 260, { x: cx, y: 0, rot: 40, sx: 1.08 }, {
          ease: "inCubic",
          ghost: 20,
          onEnter: function () {
            fxTrail(run, 900, run.dir > 0 ? 78 : 102);
            kit.sprite("lightning", { x: run.vx - run.dir * 80, y: 220, w: 700, h: 320, rot: run.dir > 0 ? 70 : 110, element: run.element, ttl: 420 });
          },
        }),
      ]);
      var beats = [
        { d: 150, pose: "strike", a: { x: 8, y: 4, rot: 22, sx: 1.04, sy: 0.98 }, v: { x: -110, y: -14, rot: -10 },
          fx: function (r) { fxGround(r, 1100, 8); }, sfx: "hit3", flash: true },
        { d: 130, pose: "launcher", a: { x: 8, y: lift("diveBeat", run.hero.id, -70), rot: -6 }, v: { x: -70, y: -50, rot: -6 }, fx: function (r) { kit.sparks(r.vx, FEET_Y, r.element, 8, 1.1); } },
        { d: 120, pose: "strike", a: { x: 12, rot: 14 }, v: { x: -104, y: -8, rot: -10 },
          fx: function (r) { fxGround(r, 800, 4); cvImpact(r, 2); shake("bt-screen-shake"); }, sfx: "hit2" },
        { d: 130, pose: "launcher", a: { x: 14, y: lift("diveBeat", run.hero.id, -80), rot: -8 }, v: { x: -64, y: -52, rot: -6 }, fx: function (r) { kit.sparks(r.vx, FEET_Y, r.element, 8, 1.1); } },
        { d: 140, pose: "heavy", a: { x: 20, rot: 10, sx: 1.1 }, v: { x: -210, y: -120, rot: -26 }, fx: fxBig, sfx: "hit3", flash: true },
      ];
      var post = [
        seg(s, "heavy", 80, { x: cx + 20, rot: 8, sx: 1.06 }, { onEnter: powerOff(run) }),
        seg(s, "launcher", 260, { x: cx * 0.6, y: lift("diveBack", run.hero.id, -300), rot: -10 }, { ghost: 40 }),
        seg(s, "launcher", 320, { x: 0, y: 0, rot: 0, sx: 1.02, sy: 1.02 }, { ease: "inQuad", ghost: 40 }),
        seg(s, "idle", 160, { x: 0 }, {
          onEnter: function () {
            kit.dust(s, -run.dir, 5);
            kit.sprite("ground", { x: X[s], y: FEET_Y, w: 640, h: 190, element: run.element, ttl: 560 });
          },
        }),
      ];
      return { pre: pre, beats: beats, post: post, vicTail: victimTail(run) };
    };

    /* ---------- beam 蓄力放射 ---------- */
    PLAN.beam = function (run) {
      var s = run.side;
      // 悬浮聚气的高度按英雄限高（flute / drum / spark / frost 这几位帧偏高，原先的 -52 / -58 会顶到屏幕上沿）
      var hoverY = lift("beam", run.hero.id, -52);
      var pre = withPower(run, seg(s, "windup", 0, { x: -18, y: -30, rot: -3, sx: 1.05, sy: 1.05 }, { shake: 2 }), [
        seg(s, "launcher", 300, { x: -30, y: hoverY, rot: -6, sx: 1.04, sy: 1.04 }, {
          ease: "inOutQuad",
          shake: 3,
          onEnter: function () { fxOrb(run, 300); },
        }),
        seg(s, "windup", 320, { x: -62, y: lift("beam", run.hero.id, hoverY - 6), rot: -10, sx: 1.08, sy: 1.04 }, {
          ease: "inOutQuad",
          shake: 5,
          onEnter: function () {
            kit.sprite("ringRoman", { x: atkX(run) + run.dir * 120, y: 340, size: 560, element: run.element, ttl: 620 });
          },
        }),
        seg(s, "strike", 120, { x: run.stand, y: -14, rot: 5, sx: 1.12, sy: 1.02 }, {
          ease: "outBack",
          ghost: 30,
          onEnter: function (a) {
            a.flash(60);
            kit.sprite("counterBurst", { x: atkX(run) + run.dir * run.reach * 0.7, y: 340, size: 420, element: run.element, ttl: 460 });
          },
        }),
      ]);
      var beatHit = [
        { x: 8, vx: -60, vy: -6, vr: -6, p: 2 },
        { x: -4, vx: -46, vy: -20, vr: -4, p: 1 },
        { x: 10, vx: -72, vy: -8, vr: -8, p: 2 },
        { x: -2, vx: -52, vy: -22, vr: -5, p: 1 },
      ];
      var beats = beatHit.map(function (b, i) {
        return {
          d: 130,
          pose: "strike",
          a: { x: b.x },
          v: { x: b.vx, y: b.vy, rot: b.vr },
          shake: 4,
          fx: function (r) { fxHit(r, b.p); },
          sfx: i % 2 ? "hit1" : "hit2",
        };
      });
      beats.push({
        d: 170, pose: "launcher", a: { x: 36, y: -26, rot: 8, sx: 1.1 }, v: { x: -190, y: -100, rot: -22 },
        fx: fxBig, sfx: "hit3", flash: true,
      });
      var post = [
        seg(s, "launcher", 100, { x: run.stand + 36, y: -26, rot: 6, sx: 1.06 }, { onEnter: powerOff(run) }),
        seg(s, "windup", 380, { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, { ease: "outCubic" }),
        seg(s, "idle", 170, { x: 0 }, { onEnter: function () { kit.dust(s, -run.dir, 3); } }),
      ];
      return { pre: pre, beats: beats, post: post, vicTail: victimTail(run, -150, -12), beam: { x: X[s] + run.dir * (run.stand + run.reach * 0.85), y: 332 } };
    };

    /* ---------- volley 连发弹幕 ---------- */
    PLAN.volley = function (run) {
      var s = run.side;
      var pre = withPower(run, seg(s, "windup", 0, { x: -12, y: -10, sx: 1.04, sy: 1.04 }, { shake: 2 }), [
        seg(s, "launcher", 260, { x: -24, y: -22, rot: -5, sx: 1.04, sy: 1.04 }, {
          onEnter: function () { fxOrb(run, 260); },
        }),
        seg(s, "windup", 190, { x: -46, y: -14, rot: -9, sx: 1.07 }, { ease: "inOutQuad" }),
        // 第一发在命中前 230ms 出手，正好在 hitAt 命中
        seg(s, "strike", 230, { x: run.stand, y: -10, rot: 4, sx: 1.1 }, {
          ease: "outBack",
          onEnter: function (a) {
            a.flash(50);
            fire(run, 230);
          },
        }),
      ]);
      var poses = ["launcher", "strike", "launcher", "strike", "launcher"];
      var beats = [];
      for (var i = 0; i < 5; i++) {
        (function (idx) {
          beats.push({
            d: 130,
            pose: poses[idx],
            a: { x: idx % 2 ? 6 : -6, y: idx % 2 ? -10 : -18, rot: idx % 2 ? 3 : -3 },
            v: { x: -52 - (idx % 2) * 20, y: -10 - (idx % 2) * 26, rot: -6 - (idx % 2) * 3 },
            fx: function (r) {
              if (idx > 0) fxHit(r, 2); // 上一发在这一拍开头落地
              fire(r, 130); // 这一发飞行 130ms，正好在下一拍开头落地
            },
            sfx: idx % 2 ? "hit1" : "hit2",
          });
        })(i);
      }
      beats.push({
        d: 180, pose: "heavy", a: { x: 30, y: -18, rot: 6, sx: 1.1 }, v: { x: -200, y: -110, rot: -24 },
        fx: function (r) { fxHit(r, 2); fxBig(r); }, sfx: "hit3", flash: true,
      });
      var post = [
        seg(s, "heavy", 100, { x: run.stand + 30, y: -18, rot: 6, sx: 1.06 }, { onEnter: powerOff(run) }),
        seg(s, "windup", 380, { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, { ease: "outCubic" }),
        seg(s, "idle", 170, { x: 0 }, { onEnter: function () { kit.dust(s, -run.dir, 3); } }),
      ];
      return { pre: pre, beats: beats, post: post, vicTail: victimTail(run, -150, -12) };
    };

    /* ============================================================
     * 入口
     * ============================================================ */

    function makeRun(o) {
      var hero = heroes[o.from];
      var style = STYLE[hero.id] || ELEMENT_STYLE[hero.element] || "beam";
      var reach = REACH[hero.id] || 380;
      var run = {
        side: o.from,
        victim: o.to,
        hero: hero,
        element: hero.element,
        style: style,
        reach: reach,
        dir: DIR[o.from],
        hitAt: o.hitAt || HIT,
        vx: X[o.to],
        actor: actors[o.from],
        victimActor: actors[o.to],
        dead: false,
        plan: null,
        vicSegs: null,
        koAt: 0,
        beam: false,
      };
      // 近战类停在"拳头刚好够到对手"的位置；远程类原地站定（stand 为出手时的前探量）
      var melee = style === "rush" || style === "leap" || style === "dive" || style === "blink" ||
        (style === "spin" && !!SPIN_TRAVEL[hero.id]);
      run.stand = melee ? clamp(DIST - 170 - reach, 250, 640) : style === "beam" ? 96 : style === "volley" ? 40 : 30;
      return run;
    }

    /** 大招开始（t = 0）：生成并播放攻击者的完整时间线，受击者那条在命中时才开始。 */
    function start(o) {
      if (destroyed) return;
      var old = runs[o.from];
      if (old) old.dead = true;
      var run = makeRun(o);
      runs[o.from] = run;

      var plan = PLAN[run.style](run);
      var built = buildBeats(run, plan.beats);
      var beatTotal = 0;
      plan.beats.forEach(function (b) {
        beatTotal += b.d;
      });
      run.plan = plan;
      run.vicSegs = built.vic.concat(plan.vicTail);
      run.beam = plan.beam || false;
      run.koAt = run.hitAt + HITSTOP + beatTotal + 40;

      var a = run.actor;
      a.play(plan.pre.concat(built.atk, plan.post), true, true);
      a.lock = true;
      a.role = "attacker";
      a.setPower(true);
      fxPower(run);
    }

    /** 大招命中（t = hitAt）：首击的大号特效 + 攻击者对齐到接触姿态 + 受击者开始逐拍受击。 */
    function impact(o) {
      var run = runs[o.attacker];
      kit.impactFx(o.victim, o.attacker, 3, true);
      var v = actors[o.victim];
      // 命中时间线由计时器触发、角色动作由逐帧时钟推进：卡顿丢帧时角色可能还在半路上，
      // 这里把它直接对齐到"第一击的接触姿态"，保证命中的那一帧一定是出拳到位的画面。
      if (run && !run.dead) run.actor.syncTo("beat0");
      // 对手此刻正在放自己的大招（两人几乎同时放）：互相命中，各演各的，不去打断对方的动作
      if (v.lock && v.role === "attacker") return;
      if (!run || run.dead || run.victim !== o.victim || !run.vicSegs) {
        v.play([
          { pose: kit.pose(o.victim, "hurt").src, pk: kit.pose(o.victim, "hurt").pk, dur: 200, to: { x: -120, y: -46, rot: -16 }, ease: "outQuad" },
          { pose: heroes[o.victim].idle, dur: 320, to: { x: 0, y: 0, rot: 0 }, ease: "outCubic" },
        ], true, true);
        return;
      }
      v.play(run.vicSegs, true, true);
      v.lock = true;
      v.role = "victim";
    }

    /** 给战斗界面的补充信息：光束起点（false = 不放光束）与 K.O. 该等到的时刻（毫秒）。 */
    function look(from) {
      var run = runs[from];
      if (!run) return null;
      return { beam: run.beam, koAt: run.koAt };
    }

    function destroy() {
      destroyed = true;
      ["p1", "p2"].forEach(function (side) {
        if (runs[side]) runs[side].dead = true;
        runs[side] = null;
      });
    }

    return { start: start, impact: impact, look: look, destroy: destroy };
  };
})(window);
