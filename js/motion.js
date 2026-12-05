/**
 * motion.js —— 动作系统（多阶段动作 + 11 个动作帧 + 罪恶装备风格特效渲染）
 * ------------------------------------------------------------------
 * 目的：摆脱"两张立绘 + 一个固定位移动画"的僵硬感，并在原有基础上
 * 接入更丰富的格斗要素（反击破招 / 拼刀 / 弹反 / 破绽）。
 *
 * 1) 动作帧：assets/motion/<hero>-<pose>.webp（每个英雄最多 11 个姿态，715×520，
 *    脚底锚点与原作一致）。缺失的高级姿态会回退到语义最接近的已有帧；
 *    帧之间用 70ms 交叉淡入淡出，且只在目标图加载成功后切换，不生硬跳图。
 *    姿态集合：windup（蓄力）/ dash（突进）/ strike（打击）/ heavy（重击）/
 *             launcher（挑空）/ guard（防御）/ parry（弹反）/ hurt（受击）/
 *             knockdown（倒地）/ dodge（闪避）/ victory（胜利）
 * 2) 动作时间线：每个动作由若干段组成（蓄力 → 突进 → 命中 → 收招），每段有
 *    自己的位移 / 旋转 / 压扁拉伸与缓动曲线；冲刺段自动生成残影。
 * 3) 新增战斗要素（与 engine.js 的 counter / clash / justGuard / stagger 对应）：
 *      COUNTER 破招   快速作答打对手破绽：弹反式反击动作 + 定格 + 白闪
 *      CLASH   拼刀   双方同时出招：画面中线对撞定格，胜者把负者弹开
 *      JUST GUARD 弹反 防御判定命中帧内触发：举盾瞬间反色闪光 + 立即反击
 *      STAGGER 破绽   答错/超时后的短暂破绽：踉跄 + 露出破绽判定环
 * 4) 特效素材：assets/fx/*.png 用保留内部白核与黑墨线裂纹的彩色 <img> 渲染，
 *    按英雄元素（fire/ice/thunder/forest/steel）做 hue-rotate + saturate 调色，
 *    不再用纯色 mask-image 抹掉素材本身的渐变层次。
 * 5) 打击停顿：fx-plus.js 冻结画面时会调用 WA.motionSetFrozen(true)，
 *    本系统的时钟一起停，保证"卡肉"时动作也停住。
 * 6) 大招演出：由 motion-super.js 的"大招导演"负责（7 种动作类型、按英雄分配）。
 *    本文件提供它需要的底座：帧尺度补偿（POSE_NORM）、透明度 / 镜像 / 绕身体中心
 *    旋转、地面元素脱离（腾空时影子留在地上）、气场、"大招中不被普通动作打断"的锁。
 *
 * 资源现状：blaze / frost / volt / panda 有完整 11 帧，其余英雄有 6 帧；
 *    不请求已知不存在的文件，后续补齐完整帧时只需更新 FULL_POSE_HEROES。
 *
 * 关于帧尺度：实测每位英雄的 idle 立绘高度统一为 445px，而 windup / guard / hurt /
 *    dodge 这些动作帧只有 idle 的 0.83~0.95 倍（4 位完整帧英雄约 0.93~1.0）。直接切帧
 *    人物会凭空"缩"一圈，旧版大招再叠一个 sy=0.8 的压扁，合计只剩 idle 的 70% 左右。
 *    POSE_NORM 把这些帧按各自比例补偿回 idle 的尺度，大招里的切帧不再有大小跳变。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;

  var HIT_Y = 380;
  var FEET_Y = 585;
  var MID_X = 960;
  var POSE_DIR = "assets/motion/";

  /** 元素 → 调色滤镜（在素材本身的白核/黑墨线基础上整体着色，不抹平明暗层次）。 */
  var ELEMENT_FILTER = {
    fire: "hue-rotate(0deg) saturate(1.3) brightness(1.05)",
    ice: "hue-rotate(155deg) saturate(1.25) brightness(1.1)",
    thunder: "hue-rotate(28deg) saturate(1.5) brightness(1.18)",
    forest: "hue-rotate(72deg) saturate(1.2) brightness(1.02)",
    steel: "hue-rotate(205deg) saturate(1.15) brightness(1.08)",
  };

  /** 特效素材清单：14 张罪恶装备风格 PNG，保留原始色彩渲染。 */
  var FX_FILE = {
    slash: "slash-arc.png",
    slashCross: "slash-cross.png",
    burst: "impact-burst.png",
    counterBurst: "counter-burst.png",
    ring: "ring-shock.png",
    ringRoman: "roman-ring.png",
    ground: "ground-wave.png",
    ribbon: "trail-ribbon.png",
    dust: "dust-puff.png",
    dustDebris: "dust-debris.png",
    spark: "spark.png",
    shield: "shield-hex.png",
    charge: "charge-orb.png",
    lightning: "lightning-arc.png",
  };

  var POSES = [
    "windup", "dash", "strike", "heavy", "launcher",
    "guard", "parry", "hurt", "knockdown", "dodge", "victory",
  ];

  /* 只有这四位角色目前包含完整 11 帧；其余角色复用最接近的已有动作。 */
  var FULL_POSE_HEROES = { blaze: true, frost: true, volt: true, panda: true };
  var POSE_FALLBACK = {
    dash: "windup",
    heavy: "strike",
    parry: "guard",
    knockdown: "hurt",
    victory: "launcher",
  };
  /* 各动作帧相对 idle 的尺度补偿（见文件头"关于帧尺度"）。 */
  var POSE_NORM = { windup: 1.1, guard: 1.12, hurt: 1.05, dodge: 1.08 };
  var POSE_NORM_FULL = { windup: 1.07, guard: 1.07, hurt: 1.03, dodge: 1, parry: 1.04 };
  /* 身体重心相对脚底枢轴的偏移：旋转（翻滚 / 回旋 / 俯冲）绕它转，而不是绕脚底。 */
  var BODY_C = { x: 30, y: -190 };
  var imageLoads = Object.create(null);

  function poseUrl(heroId, pose) {
    if (POSE_FALLBACK[pose] && !FULL_POSE_HEROES[heroId]) pose = POSE_FALLBACK[pose];
    return POSE_DIR + heroId + "-" + pose + ".webp";
  }

  /** 共享图片加载结果：预加载与正式切帧共用，失败时由调用方回退。 */
  function loadImage(src) {
    if (imageLoads[src]) return imageLoads[src];
    imageLoads[src] = new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(src); };
      img.onerror = function () { reject(new Error("图片加载失败: " + src)); };
      img.src = src;
    });
    return imageLoads[src];
  }

  /* ---------- 缓动 ---------- */
  var EASE = {
    linear: function (t) { return t; },
    outQuad: function (t) { return 1 - (1 - t) * (1 - t); },
    inQuad: function (t) { return t * t; },
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    inOutQuad: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    inCubic: function (t) { return t * t * t; },
    outQuart: function (t) { return 1 - Math.pow(1 - t, 4); },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    inBack: function (t) {
      var c = 1.4;
      return (c + 1) * t * t * t - c * t * t;
    },
    outBack: function (t) {
      var c = 1.9;
      return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
    },
    outElastic: function (t) {
      var c = (2 * Math.PI) / 3.2;
      return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -8 * t) * Math.sin((t * 8 - 0.75) * c) + 1;
    },
  };

  /* ---------- 全局时钟：所有角色共用，冻结时整体停 ---------- */
  var liveActors = [];
  var frozenCount = 0;
  var rafId = 0;
  var lastNow = 0;

  function loop(now) {
    // 没有存活角色时停止全局循环，下一局创建角色时会重新启动。
    if (!liveActors.length) {
      rafId = 0;
      lastNow = 0;
      return;
    }
    rafId = requestAnimationFrame(loop);
    if (!lastNow) lastNow = now;
    var dt = now - lastNow;
    lastNow = now;
    // 切后台回来不要一次性补帧；但大招演出（角色上锁）是按命中时刻倒推的时间线，
    // 偶发的几百毫秒卡顿必须如实补上，否则命中时角色还没到位，所以放宽封顶。
    var cap = 50;
    for (var k = 0; k < liveActors.length; k++) {
      if (liveActors[k].lock) {
        cap = 400;
        break;
      }
    }
    if (dt > cap) dt = cap;
    if (frozenCount > 0) return;
    for (var i = 0; i < liveActors.length; i++) liveActors[i].step(dt);
  }

  function ensureLoop() {
    if (!rafId) {
      lastNow = 0;
      rafId = requestAnimationFrame(loop);
    }
  }

  /** 冻结 / 解冻（可叠加：打击停顿、大招定格、游戏暂停分别计数）。 */
  WA.motionSetFrozen = function (on) {
    frozenCount += on ? 1 : -1;
    if (frozenCount < 0) frozenCount = 0;
  };

  /* ============================================================
   * 单个角色
   * ============================================================ */
  function Actor(opts) {
    this.side = opts.side;
    this.hero = opts.hero;
    this.actorEl = opts.actor;
    this.inner = opts.inner;
    this.arena = opts.arena;
    this.effects = opts.effects;
    this.X = opts.X;
    this.DIR = opts.DIR;
    this.timers = opts.timers;

    this.cur = { x: 0, y: 0, rot: 0, sx: 1, sy: 1, a: 1 };
    this.queue = [];
    this.seg = null;
    this.segT = 0;
    this.idleT = Math.random() * 2000;
    this.ghostAcc = 0;
    this.chargeEl = null;
    this.staggerEl = null;
    this.powerEl = null;
    this.destroyed = false;
    this.poseRequest = 0;
    this.posePk = 1;
    this.flickIdx = -1;
    /* 大招演出期间上锁：普通动作（出招 / 受击 / 答错）不会把大招打断，见 play()。
       role 区分"正在放大招（attacker）"与"正在被大招连打（victim）"。 */
    this.lock = false;
    this.role = "";
    this.ground = [];

    var self = this;
    this.imgA = h("img", { class: "wa-frame", src: opts.hero.idle, alt: "", draggable: "false" });
    this.imgB = h("img", { class: "wa-frame", src: opts.hero.idle, alt: "", draggable: "false" });
    // 即使基础立绘意外失效，也只隐藏当前图层，不让浏览器显示破图白框。
    [this.imgA, this.imgB].forEach(function (img) {
      img.addEventListener("error", function () {
        if (img.getAttribute("src") !== self.hero.idle) img.src = self.hero.idle;
        else img.classList.remove("wa-on");
      });
    });
    this.inner.appendChild(this.imgA);
    this.inner.appendChild(this.imgB);
    this.front = this.imgA;
    this.back = this.imgB;
    this.front.classList.add("wa-on");
    this.poseSrc = opts.hero.idle;

    // 地面元素（脚环 / 影子 / 光晕）从 inner 里搬到外层，只跟随水平位移：
    // 角色腾空、旋转时它们留在地面上，不会跟着人物一起飞起来。
    ["bt-actor-ring", "bt-actor-shadow", "bt-actor-aura"].forEach(function (cls) {
      var el = self.inner.querySelector("." + cls);
      if (el) {
        self.ground.push(el);
        self.actorEl.insertBefore(el, self.inner);
      }
    });
    this.actorEl.style.setProperty("--wa-g", opts.hero.glow);
    this.actorEl.style.setProperty("--wa-c", opts.hero.color);
  }

  /**
   * 切帧：目标图加载成功后才做交叉淡入淡出（默认 70ms），避免破图和空帧。
   * pk 是这一帧的尺度补偿（见 POSE_NORM），fade 可覆盖淡入淡出时长。
   */
  Actor.prototype.setPose = function (src, pk, fade) {
    pk = pk || 1;
    if (!src || this.destroyed || (src === this.poseSrc && pk === this.posePk)) return;
    this.poseSrc = src;
    this.posePk = pk;
    var self = this;
    var next = this.back;
    var previous = this.front;
    var request = ++this.poseRequest;

    loadImage(src).then(function () {
      if (self.destroyed || request !== self.poseRequest) return;
      var fadeCss = "opacity " + (fade === undefined ? 70 : fade) + "ms linear";
      next.style.transition = fadeCss;
      previous.style.transition = fadeCss;
      next.src = src;
      next.style.transform = pk === 1 ? "" : "scale(" + pk + ")";
      next.setAttribute("data-pk", String(pk));
      next.classList.add("wa-on");
      previous.classList.remove("wa-on");
      self.front = next;
      self.back = previous;
    }).catch(function () {
      if (self.destroyed || request !== self.poseRequest) return;
      if (src !== self.hero.idle) {
        // 保留旧帧直到兜底立绘就绪；poseSrc 也必须同步，供残影使用。
        self.setPose(self.hero.idle);
      } else {
        self.poseSrc = previous.getAttribute("src") || "";
      }
    });
  };

  Actor.prototype.applyTransform = function () {
    var c = this.cur;
    var tx = c.x;
    var ty = c.y;
    // 旋转绕身体重心而不是脚底：先算出"绕重心转"与"绕脚底转"之间的平移差并补上。
    if (c.rot) {
      var r = (c.rot * Math.PI) / 180;
      var cos = Math.cos(r);
      var sin = Math.sin(r);
      var bx = BODY_C.x * c.sx;
      var by = BODY_C.y * c.sy;
      tx += bx - (cos * bx - sin * by);
      ty += by - (sin * bx + cos * by);
    }
    this.inner.style.transform =
      "translate(" + tx.toFixed(2) + "px," + ty.toFixed(2) + "px) rotate(" +
      c.rot.toFixed(2) + "deg) scale(" + c.sx.toFixed(3) + "," + c.sy.toFixed(3) + ")";
    this.inner.style.opacity = c.a >= 0.999 ? "" : c.a.toFixed(3);

    // 地面元素：只跟随水平位移；人物离地越高，影子越小，隐身时一起隐藏。
    var lift = c.y < 0 ? -c.y : 0;
    var gs = Math.max(0.3, 1 - lift / 560);
    var gt = "translateX(" + c.x.toFixed(2) + "px) scale(" + gs.toFixed(3) + ")";
    var gv = c.a < 0.04 ? "hidden" : "";
    for (var i = 0; i < this.ground.length; i++) {
      this.ground[i].style.transform = gt;
      this.ground[i].style.visibility = gv;
    }
  };

  /** 残影：把当前帧与当前变换原样拍一张快照，留在原地淡出。 */
  Actor.prototype.ghost = function () {
    if (this.cur.a < 0.3) return; // 几乎隐身时不留残影
    // 只复制已经成功显示的图片，不能复制仍在等待或刚加载失败的目标地址。
    var src = (this.front && this.front.getAttribute("src")) || this.hero.idle;
    var pk = parseFloat(this.front && this.front.getAttribute("data-pk")) || 1;
    var img = h("img", { class: "wa-ghostf" + (this.lock ? " wa-lite" : ""), src: src, alt: "", draggable: "false" });
    img.addEventListener("error", function () { img.remove(); });
    img.style.transform = this.inner.style.transform + (pk !== 1 ? " scale(" + pk + ")" : "");
    img.style.transformOrigin = "33.3% 96.9%";
    img.style.setProperty("--c", this.hero.glow);
    this.actorEl.insertBefore(img, this.inner);
    var self = this;
    this.timers.add(function () {
      if (img.parentNode) img.parentNode.removeChild(img);
    }, 320);
  };

  /** 大招气场：脚下光盘 + 光柱 + 旋转光芒，人物帧同时加一圈随脉动的辉光。 */
  Actor.prototype.setPower = function (on) {
    if (on && !this.powerEl) {
      this.powerEl = h(
        "i",
        { class: "wa-aura" },
        h("i", { class: "wa-aura-pillar" }),
        h("i", { class: "wa-aura-floor" }),
      );
      this.actorEl.insertBefore(this.powerEl, this.inner);
      this.actorEl.classList.add("wa-power");
    } else if (!on && this.powerEl) {
      this.powerEl.remove();
      this.powerEl = null;
      this.actorEl.classList.remove("wa-power");
    }
  };

  /** 白闪：把当前帧瞬间变成白色剪影（命中 / 现身 / 变招时的"定格闪光"）。 */
  Actor.prototype.flash = function (ms) {
    var el = this.actorEl;
    el.classList.add("wa-flash");
    this.timers.add(function () {
      el.classList.remove("wa-flash");
    }, ms || 70);
  };

  /** 蓄力球（大招憋满时常驻）。 */
  Actor.prototype.setCharged = function (on) {
    if (on && !this.chargeEl) {
      this.chargeEl = h("i", { class: "wa-charge" });
      this.chargeEl.style.setProperty("--c", this.hero.glow);
      this.chargeEl.style.setProperty("--c2", this.hero.color);
      this.actorEl.appendChild(this.chargeEl);
    } else if (!on && this.chargeEl) {
      this.chargeEl.remove();
      this.chargeEl = null;
    }
  };

  /** 破绽判定环（答错/超时后短暂出现，提示对手此刻可以 COUNTER）。 */
  Actor.prototype.setStagger = function (on) {
    if (on && !this.staggerEl) {
      this.staggerEl = h("i", { class: "wa-stagger-ring" });
      this.actorEl.appendChild(this.staggerEl);
    } else if (!on && this.staggerEl) {
      this.staggerEl.remove();
      this.staggerEl = null;
    }
  };

  /**
   * 播放一段动作时间线。
   * steps: [{ pose, pk, fade, poses, pks, every, dur, to:{x,y,rot,sx,sy,a}, ease, ghost,
   *           shake, warp, snapRot, onEnter }]
   *   pk      该帧的尺度补偿；poses / pks / every  在一段内轮流切换多个姿态（快速连打）
   *   ghost   true 或残影间隔（毫秒，默认 42）
   *   warp    {x,y,rot,sx,sy,a}  进入这一段时先瞬移到该状态（并在原地留下残影）
   *   snapRot 进入这一段时把累计旋转角归一到 ±180°（转了好几圈之后再回正用）
   * interrupt：清掉未播完的动作；force：大招导演专用，无视"大招中"的锁。
   */
  Actor.prototype.play = function (steps, interrupt, force) {
    if (this.lock && !force) return;
    if (interrupt) {
      this.queue = [];
      this.seg = null;
      this.setPower(false);
      if (force) {
        this.lock = false;
        this.role = "";
      }
    }
    for (var i = 0; i < steps.length; i++) this.queue.push(steps[i]);
  };

  /** 一段动作结束时的状态（缺省项按默认值补齐）。 */
  function segEnd(seg) {
    var to = seg.to || {};
    return {
      x: to.x !== undefined ? to.x : 0,
      y: to.y !== undefined ? to.y : 0,
      rot: to.rot !== undefined ? to.rot : 0,
      sx: to.sx !== undefined ? to.sx : 1,
      sy: to.sy !== undefined ? to.sy : 1,
      a: to.a !== undefined ? to.a : 1,
    };
  }

  /**
   * 对齐到带 tag 的那一段：大招的命中由计时器触发，而时间线靠逐帧累加 dt 推进，
   * 一旦出现卡顿丢帧，命中时角色可能还停在半空 / 半路上。这里把"该段之前还没播完的段"
   * 全部作废，并把当前状态直接设成上一段的终点，让这一段从应有的位置开始。
   * 已经播到这一段（或之后）则什么也不做。返回是否发生了快进。
   */
  Actor.prototype.syncTo = function (tag) {
    var idx = -1;
    for (var i = 0; i < this.queue.length; i++) {
      if (this.queue[i].tag === tag) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return false;
    var prev = idx > 0 ? this.queue[idx - 1] : this.seg;
    this.queue = this.queue.slice(idx);
    this.seg = null;
    if (prev) {
      var end = segEnd(prev);
      var c = this.cur;
      c.x = end.x;
      c.y = end.y;
      c.rot = end.rot;
      c.sx = end.sx;
      c.sy = end.sy;
      c.a = end.a;
      if (prev.pose) this.setPose(prev.pose, prev.pk, prev.fade);
      this.applyTransform();
    }
    return true;
  };

  Actor.prototype.startSeg = function (seg) {
    this.seg = seg;
    this.segT = 0;
    this.ghostAcc = 0;
    this.flickIdx = -1;
    var c = this.cur;
    if (seg.warp) {
      this.ghost();
      var w = seg.warp;
      if (w.x !== undefined) c.x = w.x;
      if (w.y !== undefined) c.y = w.y;
      if (w.rot !== undefined) c.rot = w.rot;
      if (w.sx !== undefined) c.sx = w.sx;
      if (w.sy !== undefined) c.sy = w.sy;
      if (w.a !== undefined) c.a = w.a;
    }
    if (seg.snapRot) c.rot -= 360 * Math.round(c.rot / 360);
    this.from = { x: c.x, y: c.y, rot: c.rot, sx: c.sx, sy: c.sy, a: c.a };
    this.to = segEnd(seg);
    if (seg.pose) this.setPose(seg.pose, seg.pk, seg.fade);
    if (seg.onEnter) seg.onEnter(this);
  };

  /** 一段动作的时长（最小 1ms，避免除零）。 */
  function segDur(seg) {
    return seg.dur > 1 ? seg.dur : 1;
  }

  /** 按当前段与 segT 插值出 cur 并写回 DOM（多姿态切换与残影由 step 另行处理）。 */
  Actor.prototype.applySeg = function () {
    var seg = this.seg;
    var k = this.segT / segDur(seg);
    if (k > 1) k = 1;
    var e = (EASE[seg.ease] || EASE.outQuad)(k);
    var f = this.from;
    var t = this.to;
    this.cur.x = f.x + (t.x - f.x) * e;
    this.cur.y = f.y + (t.y - f.y) * e;
    this.cur.rot = f.rot + (t.rot - f.rot) * e;
    this.cur.sx = f.sx + (t.sx - f.sx) * e;
    this.cur.sy = f.sy + (t.sy - f.sy) * e;
    this.cur.a = f.a + (t.a - f.a) * e;
    if (seg.shake) {
      this.cur.x += Math.sin(this.segT / 18) * seg.shake * k;
    }
    this.applyTransform();
  };

  Actor.prototype.step = function (dt) {
    // 没有动作时：呼吸 + 轻微摇摆（蓄满大招时带一点颤动）
    if (!this.seg) {
      if (this.queue.length) {
        this.startSeg(this.queue.shift());
      } else {
        this.lock = false; // 时间线播完，解除"大招中"的锁
        this.role = "";
        this.idleT += dt;
        var breathe = Math.sin(this.idleT / 1000 * Math.PI * 2 / 2.2);
        var tremble = this.chargeEl ? Math.sin(this.idleT / 26) * 2.2 : 0;
        this.cur.x = tremble;
        this.cur.y = 0;
        this.cur.rot = 0;
        this.cur.sx = 1;
        this.cur.sy = 1 + breathe * 0.011;
        this.cur.a = 1;
        this.applyTransform();
        return;
      }
    }

    this.segT += dt;
    // 段结束：把溢出的时间带到下一段。
    // 不带走的话，每段都会丢掉"不到一帧"的时间，段数一多整条时间线就越拖越晚
    // （大招十几段，实测滞后 100ms 左右，命中时只能靠 syncTo 硬拉回来）。
    var guard = 0;
    while (this.queue.length && this.segT >= segDur(this.seg) && guard++ < 16) {
      var over = this.segT - segDur(this.seg);
      this.applySeg(); // 先把本段推到终点，新段从终点状态接上
      this.seg = null;
      this.startSeg(this.queue.shift());
      this.segT = over;
    }

    this.applySeg();

    var seg = this.seg;
    if (seg.poses) {
      var idx = Math.floor(this.segT / (seg.every || 60)) % seg.poses.length;
      if (idx !== this.flickIdx) {
        this.flickIdx = idx;
        this.setPose(seg.poses[idx], seg.pks ? seg.pks[idx] : 1, seg.fade);
      }
    }

    if (seg.ghost) {
      this.ghostAcc += dt;
      // 残影最密 32ms 一张（大招里原先写的 20~26ms 在低端显卡上会拖帧）
      var ghostEvery = seg.ghost === true ? 42 : Math.max(32, seg.ghost);
      if (this.ghostAcc >= ghostEvery) {
        this.ghostAcc = 0;
        this.ghost();
      }
    }

    // 队列已空且本段播完：下一帧回到待机（保留本段终点状态）
    if (this.segT >= segDur(seg)) this.seg = null;
  };

  Actor.prototype.destroy = function () {
    this.destroyed = true;
    this.poseRequest += 1;
    this.queue = [];
    this.seg = null;
    this.lock = false;
    this.setPower(false);
    this.imgA.remove();
    this.imgB.remove();
    if (this.chargeEl) this.chargeEl.remove();
    if (this.staggerEl) this.staggerEl.remove();
    this.inner.style.transform = "";
    this.inner.style.opacity = "";
    // 把地面元素还回 inner，保证退出战斗界面后结构与原来一致。
    var anchor = this.inner.querySelector(".bt-idle-image");
    var inner = this.inner;
    this.ground.forEach(function (el) {
      el.style.transform = "";
      el.style.visibility = "";
      inner.insertBefore(el, anchor);
    });
    this.ground = [];
  };

  /* ============================================================
   * 战斗级控制器
   * ============================================================ */
  WA.createBattleMotion = function (api) {
    var root = api.root;
    var heroes = api.heroes;
    var X = api.ACTOR_X;
    var DIR = api.FACING;
    var effects = api.effects;
    var destroyed = false;
    var timers = new Set();
    var fxNodes = [];
    var pauseFrozen = false;

    function later(fn, ms) {
      var id = window.setTimeout(function () {
        timers.delete(id);
        if (!destroyed) fn();
      }, ms);
      timers.add(id);
    }

    /* ---------- 特效素材：真彩 <img> + 按元素调色，不抹平内部层次 ---------- */
    function sprite(kind, o) {
      var file = FX_FILE[kind];
      if (!file) return null;
      var el = h("i", { class: "wa-fx wa-fx-" + kind });
      var w = o.w || o.size;
      var hh = o.h || o.size;
      el.style.width = w + "px";
      el.style.height = hh + "px";
      el.style.left = o.x + "px";
      el.style.top = o.y + "px";
      var img = h("img", { src: "assets/fx/" + FX_FILE[kind], alt: "", draggable: "false" });
      var filter = ELEMENT_FILTER[o.element] || "";
      if (filter) img.style.filter = filter;
      el.appendChild(img);
      if (o.rot !== undefined) el.style.setProperty("--rot", o.rot + "deg");
      if (o.dx !== undefined) el.style.setProperty("--dx", o.dx + "px");
      if (o.dy !== undefined) el.style.setProperty("--dy", o.dy + "px");
      if (o.delay) el.style.setProperty("--d", o.delay + "ms");
      if (o.z) el.style.zIndex = String(o.z);
      if (o.tint) el.style.setProperty("--tint", o.tint);
      effects.appendChild(el);
      fxNodes.push(el);
      later(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, o.ttl || 800);
      return el;
    }

    function dust(side, dir, count, element) {
      for (var i = 0; i < count; i++) {
        sprite("dust", {
          x: X[side] + (Math.random() * 60 - 30),
          y: FEET_Y,
          size: 130 + Math.random() * 70,
          dx: dir * (40 + Math.random() * 130),
          dy: -20 - Math.random() * 50,
          delay: i * 40,
          ttl: 900,
        });
      }
    }

    function sparks(x, y, element, n, power) {
      for (var i = 0; i < n; i++) {
        var ang = Math.random() * Math.PI * 2;
        var dist = (90 + Math.random() * 200) * power;
        sprite("spark", {
          x: x, y: y,
          size: 30 + Math.random() * 40,
          dx: Math.cos(ang) * dist,
          dy: Math.sin(ang) * dist,
          delay: i * 12,
          element: element,
          ttl: 700,
        });
      }
    }

    /** 命中特效：星芒 + 冲击环 + 斩击弧光 +（重击）地面冲击波。 */
    function impactFx(victim, attacker, tier, isSuper) {
      var hero = heroes[attacker];
      var x = X[victim];
      var power = isSuper ? 4 : tier;
      sprite("burst", { x: x, y: HIT_Y, size: 260 + power * 90, rot: Math.random() * 90, element: hero.element });
      sprite("ring", { x: x, y: HIT_Y, size: 380 + power * 130, element: hero.element });
      var arcs = isSuper ? 4 : tier;
      for (var i = 0; i < arcs; i++) {
        sprite(i % 2 ? "slashCross" : "slash", {
          x: x + (Math.random() * 70 - 35),
          y: HIT_Y + (Math.random() * 70 - 35),
          size: 420 + power * 70,
          rot: Math.random() * 360,
          delay: i * 45,
          element: hero.element,
        });
      }
      if (tier >= 2 || isSuper) {
        sprite("ground", { x: x, y: FEET_Y, w: 560 + power * 90, h: 240, element: hero.element });
        dust(victim, victim === "p2" ? 1 : -1, 4);
      }
      sparks(x, HIT_Y, hero.element, 4 + power * 3, 0.8 + power * 0.25);
    }

    /* ---------- 角色 ---------- */
    function makeActor(side) {
      var view = api.players[side];
      return new Actor({
        side: side,
        hero: heroes[side],
        actor: view.actor,
        inner: view.actor.querySelector(".bt-actor-inner"),
        arena: api.arena,
        effects: effects,
        X: X[side],
        DIR: DIR[side],
        timers: { add: later },
      });
    }

    var actors = { p1: makeActor("p1"), p2: makeActor("p2") };
    root.classList.add("wa-motion");
    liveActors.push(actors.p1, actors.p2);
    ensureLoop();

    /* ---------- 预加载动作帧与特效，避免第一次出招卡图 ---------- */
    ["p1", "p2"].forEach(function (side) {
      var hero = heroes[side];
      POSES.forEach(function (pose) {
        var img = new Image();
        img.src = poseUrl(hero.id, pose);
      });
    });
    Object.keys(FX_FILE).forEach(function (k) {
      var img = new Image();
      img.src = "assets/fx/" + FX_FILE[k];
    });

    function P(side, pose) {
      return poseUrl(heroes[side].id, pose);
    }

    /**
     * 带尺度补偿的姿态 { src, pk }，供大招导演使用（语义名自动选择最合适的帧）：
     * 只有 4 位英雄有 dash / heavy / parry / knockdown / victory 的专属帧，其余英雄
     * 突进用向前伸展的 strike（而不是蹲着的 windup），其他按 POSE_FALLBACK 回退。
     */
    function PP(side, pose) {
      var hero = heroes[side];
      if (pose === "idle") return { src: hero.idle, pk: 1 };
      if (pose === "attack") return { src: hero.attack, pk: 1 };
      var full = !!FULL_POSE_HEROES[hero.id];
      var name = pose;
      if (!full) {
        if (pose === "dash") name = "strike";
        else if (POSE_FALLBACK[pose]) name = POSE_FALLBACK[pose];
      }
      var table = full ? POSE_NORM_FULL : POSE_NORM;
      return { src: POSE_DIR + hero.id + "-" + name + ".webp", pk: table[name] || 1 };
    }

    /* ---------- 大招导演（motion-super.js）：7 种大招动作类型 ---------- */
    var director = null;
    if (typeof WA.createSuperDirector === "function") {
      director = WA.createSuperDirector({
        root: root,
        effects: effects,
        heroes: heroes,
        X: X,
        DIR: DIR,
        HIT_Y: HIT_Y,
        FEET_Y: FEET_Y,
        actors: actors,
        fx: api.fx || null,
        audio: api.audio || null,
        later: later,
        sprite: sprite,
        dust: dust,
        sparks: sparks,
        impactFx: impactFx,
        pose: PP,
      });
    }

    /* ---------- 攻击动作（蓄力 + 突进 = 250ms，与原作命中时机对齐） ---------- */
    function attack(side, tier, quick) {
      var a = actors[side];
      if (a.lock) return; // 大招演出中：不被普通出招打断
      var hero = heroes[side];
      var dir = DIR[side];
      var trail = function () {
        sprite("ribbon", {
          x: X[side] + dir * 300, y: 360, w: 620, h: 170,
          rot: dir > 0 ? 0 : 180, element: hero.element, ttl: 500,
        });
        dust(side, -dir, 4);
      };

      if (quick) {
        // 反击：先后撤闪避，再切入（配合 COUNTER 判定使用更强版本，见 counterAttack）
        a.play([
          { pose: P(side, "dodge"), dur: 90, to: { x: -95, sy: 0.85 }, ease: "outQuad" },
          { pose: P(side, "strike"), dur: 160, to: { x: 235, sy: 1.06 }, ease: "inQuad", ghost: true, onEnter: trail },
          { pose: hero.idle, dur: 230, to: { x: 0 }, ease: "outCubic" },
        ], true);
        return;
      }
      if (tier >= 3) {
        // 挑空：蓄力更久，跳起上挑，空中滞留
        a.play([
          { pose: P(side, "windup"), dur: 140, to: { x: -42, sy: 0.84, rot: -6 }, ease: "outQuad" },
          { pose: P(side, "launcher"), dur: 110, to: { x: 250, y: -34, sy: 1.1, rot: 10 }, ease: "inQuad", ghost: true, onEnter: trail },
          { pose: P(side, "launcher"), dur: 90, to: { x: 250, y: -44, sy: 1.08, rot: 12 }, ease: "outQuad" },
          { pose: hero.idle, dur: 250, to: { x: 0, y: 0, rot: 0, sy: 1 }, ease: "outCubic" },
        ], true);
        return;
      }
      if (tier === 2) {
        a.play([
          { pose: P(side, "windup"), dur: 120, to: { x: -34, sy: 0.86 }, ease: "outQuad" },
          { pose: P(side, "heavy"), dur: 130, to: { x: 215, sy: 1.06, rot: 4 }, ease: "inQuad", ghost: true, onEnter: trail },
          { pose: hero.idle, dur: 240, to: { x: 0, rot: 0 }, ease: "outCubic" },
        ], true);
        return;
      }
      a.play([
        { pose: P(side, "windup"), dur: 80, to: { x: -16, sy: 0.94 }, ease: "outQuad" },
        { pose: P(side, "dash"), dur: 90, to: { x: 60, sy: 0.98 }, ease: "outQuad" },
        { pose: P(side, "strike"), dur: 150, to: { x: 150, sy: 1.03 }, ease: "inQuad", ghost: true, onEnter: trail },
        { pose: hero.idle, dur: 200, to: { x: 0 }, ease: "outCubic" },
      ], true);
    }

    /* ---------- 受击 ---------- */
    function hurt(side, tier, isSuper) {
      var a = actors[side];
      var hero = heroes[side];
      if (isSuper) {
        a.play([
          { pose: P(side, "hurt"), dur: 200, to: { x: -120, y: -46, rot: -16, sy: 0.9 }, ease: "outQuad" },
          { pose: hero.idle, dur: 320, to: { x: 0, y: 0, rot: 0, sy: 1 }, ease: "outCubic" },
        ], true);
        return;
      }
      if (tier >= 2) {
        a.play([
          { pose: P(side, "hurt"), dur: 170, to: { x: -85, y: -16, rot: -10, sy: 0.94 }, ease: "outQuad" },
          { pose: hero.idle, dur: 260, to: { x: 0, y: 0, rot: 0, sy: 1 }, ease: "outCubic" },
        ], true);
        return;
      }
      a.play([
        { pose: P(side, "hurt"), dur: 120, to: { x: -30, sy: 0.94 }, ease: "outQuad" },
        { pose: hero.idle, dur: 200, to: { x: 0, sy: 1 }, ease: "outCubic" },
      ], true);
    }

    /* ---------- 大招：由 motion-super.js 的导演负责（见 director.start） ---------- */

    /* ---------- COUNTER 破招：快速作答抓住对手破绽时的强化反击 ---------- */
    function counterAttack(side) {
      var a = actors[side];
      if (a.lock) return;
      var hero = heroes[side];
      var dir = DIR[side];
      a.play([
        { pose: P(side, "parry"), dur: 70, to: { x: -60, sy: 0.9, rot: -4 }, ease: "outQuad" },
        {
          pose: P(side, "heavy"),
          dur: 130,
          to: { x: 260, sy: 1.14, rot: 8 },
          ease: "inQuad",
          ghost: true,
          onEnter: function () {
            sprite("counterBurst", { x: X[side] + dir * 180, y: HIT_Y, size: 480, element: hero.element, ttl: 520 });
            sprite("lightning", { x: X[side] + dir * 220, y: HIT_Y - 20, size: 420, rot: dir > 0 ? 0 : 180, element: hero.element, ttl: 420 });
          },
        },
        { pose: hero.idle, dur: 260, to: { x: 0, rot: 0, sy: 1 }, ease: "outCubic" },
      ], true);
    }

    /* ---------- CLASH 拼刀：双方同时出招，中线对撞定格后胜者弹开负者 ---------- */
    function clash(winnerSide, loserSide) {
      var winner = actors[winnerSide];
      var loser = actors[loserSide];
      if (winner.lock || loser.lock) return;
      var wHero = heroes[winnerSide];
      var mid = (X.p1 + X.p2) / 2;

      [winnerSide, loserSide].forEach(function (side) {
        actors[side].play([
          { pose: P(side, "heavy"), dur: 160, to: { x: DIR[side] * 180, sy: 1.05 }, ease: "outQuad" },
        ], true);
      });

      later(function () {
        sprite("ringRoman", { x: mid, y: HIT_Y, size: 620, element: wHero.element, ttl: 560 });
        sprite("spark", { x: mid, y: HIT_Y, size: 90, dx: 0, dy: -30, element: wHero.element, ttl: 400 });
        sparks(mid, HIT_Y, wHero.element, 10, 1.1);

        winner.play([
          { pose: P(winnerSide, "strike"), dur: 150, to: { x: DIR[winnerSide] * 260, sy: 1.1 }, ease: "outBack", ghost: true },
          { pose: wHero.idle, dur: 220, to: { x: 0, sy: 1 }, ease: "outCubic" },
        ], true);
        loser.play([
          { pose: P(loserSide, "hurt"), dur: 140, to: { x: -DIR[loserSide] * 160, rot: -DIR[loserSide] * 10, sy: 0.92 }, ease: "outQuad" },
          { pose: heroes[loserSide].idle, dur: 260, to: { x: 0, rot: 0, sy: 1 }, ease: "outCubic" },
        ], true);
      }, 160);
    }

    /* ---------- JUST GUARD 弹反：防御判定命中帧内触发，举盾反色闪光后立即反击 ---------- */
    function justGuard(side) {
      var a = actors[side];
      var hero = heroes[side];
      var dir = DIR[side];
      a.play([
        { pose: P(side, "parry"), dur: 90, to: { x: -36, sy: 0.9 }, ease: "outQuad" },
        {
          pose: P(side, "parry"),
          dur: 120,
          to: { x: -30, sy: 0.92 },
          ease: "inOutQuad",
          onEnter: function () {
            sprite("shield", { x: X[side], y: 330, size: 560, element: hero.element, ttl: 460 });
            sprite("ringRoman", { x: X[side], y: 330, size: 480, element: hero.element, ttl: 480 });
          },
        },
        { pose: P(side, "strike"), dur: 140, to: { x: dir * 200, sy: 1.08 }, ease: "inQuad", ghost: true },
        { pose: hero.idle, dur: 240, to: { x: 0, sy: 1 }, ease: "outCubic" },
      ], true);
    }

    /* ---------- STAGGER 破绽：答错/超时后的短暂踉跄，露出破绽判定环 ---------- */
    function stagger(side, on) {
      var a = actors[side];
      if (on && a.lock) return;
      a.setStagger(on);
      if (on) {
        a.play([
          { pose: P(side, "hurt"), dur: 160, to: { x: -22, rot: -6, sy: 0.95 }, ease: "outQuad" },
          { pose: P(side, "hurt"), dur: 260, to: { x: -14, rot: -4, sy: 0.97 }, ease: "inOutQuad" },
        ], true);
      }
    }

    /* ============================================================
     * 战斗界面钩子
     * ============================================================ */
    return {
      dash: function (o) {
        attack(o.from, o.tier, !!o.quick);
      },
      impact: function (o) {
        if (o.isSuper && director) {
          director.impact(o);
          return;
        }
        // 正在放大招 / 正被大招连打的角色：普通命中只扣血，不再打断演出
        if (actors[o.victim].lock) return;
        hurt(o.victim, o.tier, o.isSuper);
        impactFx(o.victim, o.attacker, o.tier, o.isSuper);
      },
      guard: function (o) {
        var side = o.side;
        var hero = heroes[side];
        var a = actors[side];
        if (a.lock) return;
        a.play([
          { pose: P(side, "guard"), dur: 140, to: { x: -46, sy: 0.88 }, ease: "outQuad" },
          { pose: P(side, "guard"), dur: 160, to: { x: -40, sy: 0.9 }, ease: "inOutQuad" },
          { pose: heroes[side].idle, dur: 240, to: { x: 0, sy: 1 }, ease: "outCubic" },
        ], true);
        sprite("shield", { x: X[side], y: 330, size: 520, element: "ice", ttl: 800 });
        sparks(X[side], 330, "ice", 14, 1.1);
      },
      counter: function (o) {
        counterAttack(o.side);
      },
      clash: function (o) {
        clash(o.winner, o.loser);
      },
      justGuard: function (o) {
        justGuard(o.side);
      },
      stagger: function (o) {
        stagger(o.side, o.on !== false);
      },
      heal: function () {
        /* 回血特效仍由 fx-plus 负责 */
      },
      superStart: function (o) {
        actors[o.from].setCharged(false);
        if (director) director.start(o);
      },
      /** 大招演出的补充信息：光束起点（false = 不放光束）与 K.O. 应等待到的时刻。 */
      superLook: function (from) {
        return director ? director.look(from) : null;
      },
      superBlast: function (o) {
        var hero = heroes[o.from];
        sprite("burst", { x: X[o.to], y: HIT_Y, size: 900, element: hero.element, ttl: 700 });
        sprite("ring", { x: X[o.to], y: HIT_Y, size: 1100, element: hero.element, ttl: 800 });
      },
      ko: function (o) {
        var loser = actors[o.loser];
        var winner = actors[o.winner];
        loser.setCharged(false);
        winner.setCharged(false);
        loser.setStagger(false);
        winner.setStagger(false);
        // 先被击飞，再倒地（冻结解除后才开始，正好接上打击停顿）
        var hurtPose = PP(o.loser, "hurt");
        var downPose = PP(o.loser, "knockdown");
        loser.play([
          // 击飞高度取 -80：50 位英雄里 hurt 帧最高的 turbo 在 rot -26 下最多只能到 -83，再高会被屏幕上沿切掉
          { pose: hurtPose.src, pk: hurtPose.pk, dur: 200, to: { x: -70, y: -80, rot: -26 }, ease: "outQuad", snapRot: true },
          { pose: downPose.src, pk: downPose.pk, dur: 520, to: { x: -30, y: 60, rot: -72 }, ease: "inQuad" },
        ], true, true);
        // 胜者若还停在对手跟前（大招收尾时），先掠回原位，再摆胜利姿势
        var victory = PP(o.winner, "victory");
        var steps = [];
        if (Math.abs(winner.cur.x) > 40 || Math.abs(winner.cur.y) > 30) {
          var back = PP(o.winner, "dodge");
          steps.push({ pose: back.src, pk: back.pk, dur: 320, to: { x: 0, y: 0 }, ease: "outCubic", ghost: true, snapRot: true });
        }
        steps.push(
          { pose: victory.src, pk: victory.pk, dur: 200, to: { x: 0, y: -26, sy: 1.06 }, ease: "outBack", snapRot: true },
          { pose: victory.src, pk: victory.pk, dur: 600, to: { x: 0, y: -10, sy: 1.04 }, ease: "inOutQuad" }
        );
        winner.play(steps, true, true);
      },
      event: function (ev) {
        if (ev.type === "wrong" || ev.type === "timeout") {
          var a = actors[ev.player];
          a.play([
            { pose: P(ev.player, "hurt"), dur: 110, to: { x: -18, sy: 0.96 }, ease: "outQuad" },
            { pose: heroes[ev.player].idle, dur: 170, to: { x: 0, sy: 1 }, ease: "outCubic" },
          ]);
        } else if (ev.type === "charge") {
          actors[ev.player].setCharged(!!ev.ready);
        } else if (ev.type === "pause") {
          WA.motionSetFrozen(true);
        } else if (ev.type === "resume") {
          WA.motionSetFrozen(false);
        } else if (ev.type === "super") {
          actors[ev.from].setCharged(false);
        }
      },
      destroy: function () {
        destroyed = true;
        if (director) director.destroy();
        timers.forEach(function (id) {
          window.clearTimeout(id);
        });
        timers.clear();
        fxNodes.forEach(function (n) {
          if (n.parentNode) n.parentNode.removeChild(n);
        });
        fxNodes = [];
        liveActors = liveActors.filter(function (a) {
          return a !== actors.p1 && a !== actors.p2;
        });
        actors.p1.destroy();
        actors.p2.destroy();
        root.classList.remove("wa-motion");
      },
    };
  };
})(window);
