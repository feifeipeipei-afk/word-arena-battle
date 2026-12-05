/**
 * fx.js —— 战斗特效画布（粒子 / 弹道 / 大招 / 护盾 / 回血 / 庆祝）
 * ------------------------------------------------------------------
 * 在 1920×1080 的画布上用 Canvas 2D 实时绘制：
 *   projectile(element, x1, y1, x2, y2, duration, tier)  攻击弹道
 *   impact(element, x, y, tier, dir)                      命中爆点
 *   superBlast(element, x1, y1, x2, y2)                   大招光束
 *   heal(x, y)                                            回血十字
 *   shieldBreak(x, y)                                     护盾破碎
 *   celebrate(x, y, color, glow)                          胜利彩带
 *   ambient(color1, color2)                               场内漂浮微粒
 *   setPaused(bool) / destroy()
 *
 * 说明：本模块由原作打包文件按原样移植（保留全部绘制参数），仅补上模块包装与注释。
 */
(function (global) {
  "use strict";

const nr = "assets/arena-q56H_iHY.webp",
  Le = Math.PI * 2,
  pn = 400,
  Tu = 26,
  un = 150,
  dn = 50,
  qe = 0.0016,
  Mu = 960,
  fn = 130,
  hn = 600,
  Iu = "#5dffb0",
  xu = "#b8f1ff",
  Du = "#ffd23f",
  le = "#ffffff";
function h(t, e) {
  return t + Math.random() * (e - t);
}
function we(t, e, n) {
  return t + (e - t) * n;
}
function Xe(t, e, n) {
  return t < e ? e : t > n ? n : t;
}
function ve(t) {
  return t[(Math.random() * t.length) | 0];
}
function mn(t) {
  const e = Math.sin(t * 127.1 + 311.7) * 43758.5453;
  return e - Math.floor(e);
}
function ft(t) {
  return t === "fire"
    ? { main: "#ff5a36", glow: "#ffb03a", hot: "#ffd23f", deep: "#ff2a00" }
    : t === "ice"
      ? { main: "#2fc8ff", glow: "#b8f1ff", hot: "#ffffff", deep: "#7ef0ff" }
      : t === "thunder"
        ? { main: "#ffd23f", glow: "#fff3a8", hot: "#ffffff", deep: "#ffe566" }
        : t === "forest"
          ? {
              main: "#4cd964",
              glow: "#c9ffb8",
              hot: "#f6ff8a",
              deep: "#2fbf55",
            }
          : {
              main: "#a78bff",
              glow: "#e2d8ff",
              hot: "#ffffff",
              deep: "#7c5cff",
            };
}
function Bu(t) {
  return t === 1 ? 22 : t === 2 ? 28 : 36;
}
function Ou(t) {
  return t === 1 ? 18 : t === 2 ? 28 : 40;
}
function _e(t) {
  return t === "fire"
    ? ["#ffb03a", "#ff5a36", "#ffd23f", "#ff2a14"]
    : t === "ice"
      ? ["#b8f1ff", "#ffffff", "#7ef0ff", "#2fc8ff"]
      : t === "thunder"
        ? ["#fff3a8", "#ffd23f", "#ffffff", "#ffe566"]
        : t === "forest"
          ? ["#4cd964", "#c9ffb8", "#f6ff8a", "#ffffff"]
          : ["#e2d8ff", "#a78bff", "#ffffff", "#7c5cff"];
}
function zu(t) {
  return t === 1 ? 34 : t === 2 ? 44 : 56;
}
function Ge(t, e, n, r) {
  r <= 0 || (t.beginPath(), t.arc(e, n, r, 0, Le), t.fill());
}
function ht(t, e, n, r, s, i, c) {
  const f = Math.max(0.5, r),
    w = Math.max(0.5, s);
  ((t.lineWidth = Math.max(0.5, c)),
    t.beginPath(),
    t.ellipse(e, n, f, w, i, 0, Le),
    t.stroke());
}
function Ut(t, e, n, r, s, i) {
  (t.save(),
    t.translate(e, n),
    t.rotate(i),
    t.beginPath(),
    t.moveTo(0, -s),
    t.lineTo(r, 0),
    t.lineTo(0, s),
    t.lineTo(-r, 0),
    t.closePath(),
    t.fill(),
    t.restore());
}
function Nu(t, e, n, r, s, i) {
  (t.save(),
    t.translate(e, n),
    t.rotate(i),
    t.beginPath(),
    t.moveTo(0, -s * 0.78),
    t.lineTo(r * 0.12, -s * 0.1),
    t.lineTo(0, s * 0.35),
    (t.lineWidth = Math.max(1.2, r * 0.18)),
    (t.lineCap = "round"),
    t.stroke(),
    t.restore());
}
function Pu(t, e, n, r) {
  const s = r * 0.22;
  (t.fillRect(e - s, n - r, s * 2, r * 2),
    t.fillRect(e - r, n - s, r * 2, s * 2));
}
function qu(t, e, n, r, s) {
  (t.save(),
    t.translate(e, n),
    t.rotate(s),
    t.beginPath(),
    t.moveTo(0, -r),
    t.lineTo(r * 0.78, r * 0.62),
    t.lineTo(-r * 0.78, r * 0.62),
    t.closePath(),
    t.fill(),
    t.restore());
}
function _u(t, e, n, r, s) {
  (t.save(),
    t.translate(e, n),
    t.rotate(s),
    t.beginPath(),
    t.moveTo(0, -r),
    t.bezierCurveTo(r * 0.72, -r * 0.15, r * 0.55, r * 0.55, 0, r * 0.62),
    t.bezierCurveTo(-r * 0.55, r * 0.55, -r * 0.72, -r * 0.15, 0, -r),
    t.fill(),
    t.restore());
}
function bn(t, e, n, r, s, i, c) {
  const f = Math.max(3, r) * 0.5,
    w = Math.max(2, r * 0.22);
  (t.save(), t.translate(e, n), t.rotate(s), (t.globalAlpha = c));
  const g = t.createLinearGradient(-f, 0, f, 0);
  (g.addColorStop(0, i),
    g.addColorStop(0.45, "#4cd964"),
    g.addColorStop(1, "#f6ff8a"),
    (t.fillStyle = g),
    t.beginPath(),
    t.moveTo(-f, 0),
    t.quadraticCurveTo(0, -w, f, 0),
    t.quadraticCurveTo(0, w, -f, 0),
    t.closePath(),
    t.fill(),
    (t.strokeStyle = "#c9ffb8"),
    (t.globalAlpha = c * 0.95),
    (t.lineWidth = Math.max(1, r * 0.045)),
    (t.lineCap = "round"),
    t.beginPath(),
    t.moveTo(-f * 0.72, 0),
    t.lineTo(f * 0.7, 0),
    t.stroke(),
    t.restore());
}
function Zu(t, e, n, r, s, i) {
  const c = r * 0.5;
  (t.save(),
    t.translate(e, n),
    t.rotate(s),
    (t.lineWidth = Math.max(1, i)),
    (t.lineCap = "round"),
    (t.lineJoin = "round"),
    t.beginPath(),
    t.moveTo(-c, 0),
    t.lineTo(-c * 0.28, -r * 0.22),
    t.lineTo(c * 0.22, r * 0.2),
    t.lineTo(c, 0),
    t.stroke(),
    t.restore());
}
function gn(t, e, n, r, s, i, c) {
  const f = [t, e],
    w = n - t,
    g = r - e,
    v = Math.hypot(w, g) || 1,
    C = -g / v,
    S = w / v,
    E = Xe(s | 0, 3, 14);
  for (let B = 1; B < E; B += 1) {
    const P = B / E,
      I = Math.sin(P * Math.PI),
      D = mn(c + B * 19.17),
      W = mn(c * 0.37 + B * 3.1),
      x = (D * 2 - 1) * i * I,
      _ = (W * 2 - 1) * i * 0.12 * I;
    f.push(t + w * P + C * x + (w / v) * _, e + g * P + S * x + (g / v) * _);
  }
  return (f.push(n, r), f);
}
function wn(t, e) {
  if (!(e.length < 4)) {
    (t.beginPath(), t.moveTo(e[0], e[1]));
    for (let n = 2; n < e.length; n += 2) t.lineTo(e[n], e[n + 1]);
    t.stroke();
  }
}
function St(t, e, n, r, s, i, c) {
  ((t.lineJoin = "round"),
    (t.lineCap = "round"),
    (t.globalAlpha = c),
    (t.strokeStyle = s),
    (t.lineWidth = n),
    wn(t, e),
    (t.globalAlpha = Math.min(1, c + 0.15)),
    (t.strokeStyle = i),
    (t.lineWidth = r),
    wn(t, e));
}
function Wu(t, e, n, r, s) {
  const i = Math.max(2, r),
    c = t.createRadialGradient(e, n, i * 0.06, e, n, i);
  (c.addColorStop(0, le),
    c.addColorStop(0.22, "#fff4c2"),
    c.addColorStop(0.52, "#ffb03a"),
    c.addColorStop(1, "#ff5a36"),
    (t.globalAlpha = s),
    (t.fillStyle = c),
    Ge(t, e, n, i),
    (t.globalAlpha = s * 0.9),
    (t.fillStyle = le),
    Ge(t, e, n, i * 0.26));
}
function Hu(t, e, n, r, s) {
  const i = Math.max(2, r),
    c = t.createRadialGradient(e - i * 0.25, n - i * 0.25, i * 0.05, e, n, i);
  (c.addColorStop(0, le),
    c.addColorStop(0.28, "#e2d8ff"),
    c.addColorStop(0.62, "#a78bff"),
    c.addColorStop(1, "#5a32c8"),
    (t.globalAlpha = s),
    (t.fillStyle = c),
    Ge(t, e, n, i));
}
function wt(t, e, n, r, s) {
  const i = Math.max(2, r),
    c = t.createRadialGradient(e, n, 0, e, n, i);
  (c.addColorStop(0, "rgba(255,255,255,1)"),
    c.addColorStop(0.2, "rgba(255,250,224,0.92)"),
    c.addColorStop(0.52, "rgba(255,232,160,0.36)"),
    c.addColorStop(1, "rgba(255,232,160,0)"),
    (t.globalAlpha = s),
    (t.fillStyle = c),
    Ge(t, e, n, i));
}
function mt(t, e) {
  const n = t.charAt(0) === "#" ? t.slice(1) : t,
    r = parseInt(n, 16);
  return (
    "rgba(" +
    ((r >> 16) & 255) +
    "," +
    ((r >> 8) & 255) +
    "," +
    (r & 255) +
    "," +
    e +
    ")"
  );
}
function Fu(t, e, n, r, s, i, c, f) {
  const w = r - e,
    g = s - n,
    v = Math.hypot(w, g);
  if (v < 1 || i < 1) return;
  const C = Math.atan2(g, w),
    S = i * 0.5;
  (t.save(), t.translate(e, n), t.rotate(C));
  const E = t.createLinearGradient(0, -S, 0, S);
  (E.addColorStop(0, mt(c, 0)),
    E.addColorStop(0.3, mt(c, 0.6)),
    E.addColorStop(0.44, "rgba(255,244,194,0.95)"),
    E.addColorStop(0.5, "rgba(255,255,255,1)"),
    E.addColorStop(0.56, "rgba(255,244,194,0.95)"),
    E.addColorStop(0.7, mt(c, 0.6)),
    E.addColorStop(1, mt(c, 0)),
    (t.globalAlpha = f),
    (t.fillStyle = E),
    t.fillRect(0, -S, v, i),
    t.restore(),
    wt(t, e, n, i * 0.8, f * 0.9),
    wt(t, r, s, i * 1.1, f));
}
function De(t, e, n, r) {
  const s = n - t,
    i = r - e,
    c = Math.hypot(s, i) || 1,
    f = s / c,
    w = i / c;
  return { ux: f, uy: w, px: -w, py: f, len: c, ang: Math.atan2(i, s) };
}
function ju(t, e, n, r, s, i, c, f, w) {
  const g = De(e, n, r, s),
    v = we(90, 140, i),
    C = Math.max(0.05, i),
    S = 8,
    E = 22;
  for (let B = 0; B < S; B += 1) {
    const P = B / (S - 1),
      I = v * 0.5 * (0.18 + P * 0.82),
      D = c * 0.011 + B * 0.85 + f,
      W = B < 2;
    ((t.strokeStyle = W ? le : B % 2 === 0 ? "#c9ffb8" : "#4cd964"),
      (t.lineCap = "round"),
      (t.lineJoin = "round"));
    for (let x = 0; x < E; x += 1) {
      const _ = (x / E) * C,
        ne = ((x + 1) / E) * C,
        G = Math.sin(_ * 16 + D) * I,
        ae = Math.sin(ne * 16 + D) * I,
        ye = we(e, r, _) + g.px * G,
        J = we(n, s, _) + g.py * G,
        re = we(e, r, ne) + g.px * ae,
        q = we(n, s, ne) + g.py * ae,
        z = 0.38 + 0.62 * (x / E);
      ((t.globalAlpha = w * z * (W ? 0.95 : 0.52)),
        (t.lineWidth = W ? 3.6 : 1.55),
        t.beginPath(),
        t.moveTo(ye, J),
        t.lineTo(re, q),
        t.stroke());
    }
  }
  wt(t, we(e, r, i), we(n, s, i), v * 0.22, w * 0.75);
}
function Gu(t, e, n, r, s, i, c) {
  const f = we(16, 86, 1 - (1 - r) * (1 - r));
  for (let w = 0; w < 2; w += 1) {
    const g = s * 0.008 + w * Math.PI + i;
    ((t.strokeStyle = w === 0 ? "#c9ffb8" : le),
      (t.lineCap = "round"),
      (t.lineJoin = "round"),
      (t.globalAlpha = c * (w === 0 ? 0.9 : 0.7)),
      (t.lineWidth = w === 0 ? 2.6 : 1.8),
      t.beginPath());
    const v = 28;
    for (let C = 0; C <= v; C += 1) {
      const S = C / v,
        E = f * S,
        B = g + S * Le * 1.75,
        P = e + Math.cos(B) * E,
        I = n + Math.sin(B) * E * 0.72;
      C === 0 ? t.moveTo(P, I) : t.lineTo(P, I);
    }
    t.stroke();
  }
}
function Vu(t, e, n) {
  const r = document.createElement("canvas");
  ((r.className = "fx-canvas"),
    (r.width = e),
    (r.height = n),
    (r.style.cssText = `position:absolute;left:0;top:0;width:${e}px;height:${n}px;pointer-events:none;`),
    t.appendChild(r));
  const s = r.getContext("2d"),
    i = [],
    c = [],
    f = [];
  let w = 1,
    g = 0,
    v = 0,
    C = !1,
    S = !1,
    E = "#ffffff",
    B = "#ffffff",
    P = !1;
  function I(o) {
    var l, u, R, k, b, A, T, Q, Z, V, O, K, j;
    (i.length >= pn && i.shift(),
      i.push({
        seq: w++,
        kind: o.kind,
        x: o.x,
        y: o.y,
        vx: (l = o.vx) != null ? l : 0,
        vy: (u = o.vy) != null ? u : 0,
        ax: (R = o.ax) != null ? R : 0,
        ay: (k = o.ay) != null ? k : 0,
        drag: (b = o.drag) != null ? b : 0,
        life: o.life,
        maxLife: o.life,
        size: o.size,
        sizeEnd: (A = o.sizeEnd) != null ? A : o.size,
        w: (T = o.w) != null ? T : o.size,
        h: (Q = o.h) != null ? Q : o.size,
        rot: (Z = o.rot) != null ? Z : 0,
        rotVel: (V = o.rotVel) != null ? V : 0,
        color: o.color,
        alpha0: (O = o.alpha0) != null ? O : 1,
        alpha1: (K = o.alpha1) != null ? K : 0,
        lineW: (j = o.lineW) != null ? j : 2,
      }));
  }
  function D(o) {
    var l, u, R, k, b, A, T, Q, Z, V, O;
    c.push({
      kind: o.kind,
      t: 0,
      wait: (l = o.wait) != null ? l : 0,
      duration: Math.max(1, o.duration),
      x: (u = o.x) != null ? u : 0,
      y: (R = o.y) != null ? R : 0,
      x2: (k = o.x2) != null ? k : 0,
      y2: (b = o.y2) != null ? b : 0,
      element: (A = o.element) != null ? A : "fire",
      tier: (T = o.tier) != null ? T : 1,
      color: (Q = o.color) != null ? Q : le,
      glow: (Z = o.glow) != null ? Z : le,
      acc: 0,
      spawned: 0,
      seed: (V = o.seed) != null ? V : h(1, 9999),
      width: (O = o.width) != null ? O : 0,
      dead: !1,
    });
  }
  function W() {
    return i.length > 0 || c.length > 0 || P;
  }
  function x() {
    S || C || g !== 0 || (W() && ((v = 0), (g = requestAnimationFrame(be))));
  }
  function _() {
    (g !== 0 && (cancelAnimationFrame(g), (g = 0)), (v = 0));
  }
  function ne(o, l, u, R, k, b, A) {
    const T = _e(o),
      Q = k === 1 ? 0 : Math.PI;
    for (let Z = 0; Z < R; Z += 1) {
      const O = Math.random() < A ? Q + h(-Math.PI / 3, Math.PI / 3) : h(0, Le),
        K = h(0.18, 0.78) * b,
        j = h(300, 600);
      I(
        o === "fire"
          ? {
              kind: "dot",
              x: l,
              y: u,
              vx: Math.cos(O) * K,
              vy: Math.sin(O) * K,
              ay: qe,
              drag: 6e-4,
              life: j,
              size: h(3.5, 8),
              sizeEnd: 0.6,
              color: ve(T),
            }
          : o === "ice"
            ? {
                kind: "diamond",
                x: l,
                y: u,
                vx: Math.cos(O) * K,
                vy: Math.sin(O) * K,
                ay: qe * 0.85,
                drag: 4e-4,
                life: j,
                size: h(5, 11),
                sizeEnd: 2,
                w: h(4, 8),
                h: h(8, 14),
                rot: h(0, Le),
                rotVel: h(-0.012, 0.012),
                color: ve(T),
              }
            : o === "thunder"
              ? {
                  kind: "bolt",
                  x: l,
                  y: u,
                  vx: Math.cos(O) * K * 1.15,
                  vy: Math.sin(O) * K * 1.15,
                  ay: qe * 0.4,
                  drag: 8e-4,
                  life: j * 0.75,
                  size: h(10, 22),
                  sizeEnd: 4,
                  rot: O,
                  rotVel: h(-0.004, 0.004),
                  color: ve(T),
                  lineW: h(1.6, 3.2),
                }
              : o === "forest"
                ? {
                    kind: "leaf",
                    x: l,
                    y: u,
                    vx: Math.cos(O) * K,
                    vy: Math.sin(O) * K - h(0.12, 0.28),
                    ay: qe,
                    drag: 45e-5,
                    life: j,
                    size: h(11, 20),
                    sizeEnd: 5,
                    rot: h(0, Le),
                    rotVel: h(-0.02, 0.02),
                    color: ve(T),
                  }
                : {
                    kind: "square",
                    x: l,
                    y: u,
                    vx: Math.cos(O) * K,
                    vy: Math.sin(O) * K,
                    ay: qe * 1.1,
                    drag: 35e-5,
                    life: j,
                    size: h(4, 9),
                    sizeEnd: 2,
                    rot: h(0, Le),
                    rotVel: h(-0.014, 0.014),
                    color: ve(T),
                  },
      );
    }
  }
  function G(o, l, u, R, k) {
    const b = k;
    for (let A = 0; A < b; A += 1)
      I({
        kind: Math.random() < 0.55 ? "flame" : "dot",
        x: o - u * h(6, 22) + h(-6, 6),
        y: l - R * h(6, 18) + h(-5, 5),
        vx: -u * h(0.04, 0.16) + h(-0.04, 0.04),
        vy: -R * h(0.02, 0.1) - h(0.04, 0.14),
        ay: -25e-5,
        drag: 0.0012,
        life: h(140, 280),
        size: h(5, 11) * (0.7 + k * 0.18),
        sizeEnd: 0.4,
        rot: h(-0.4, 0.4),
        rotVel: h(-0.004, 0.004),
        color: ve(_e("fire")),
        alpha0: 0.95,
        alpha1: 0,
      });
  }
  function ae(o, l, u, R, k) {
    const b = 1 + (k > 1 ? 1 : 0);
    for (let A = 0; A < b; A += 1) {
      const T = Math.random() < 0.55;
      I({
        kind: T ? "dot" : "diamond",
        x: o - u * h(4, 16) + h(-8, 8),
        y: l - R * h(4, 14) + h(-8, 8),
        vx: -u * h(0.02, 0.1) + h(-0.05, 0.05),
        vy: h(-0.03, 0.06),
        ay: 2e-4,
        life: h(180, 360),
        size: T ? h(1.4, 3.4) : h(2.5, 5),
        sizeEnd: 0.4,
        w: 2.2,
        h: 4.2,
        rot: h(0, Le),
        rotVel: h(-0.008, 0.008),
        color: T ? le : ve(_e("ice")),
        alpha0: T ? 0.85 : 0.95,
      });
    }
  }
  function ye(o, l, u, R, k, b, A) {
    const T = 2 + A;
    for (let Q = 0; Q < T; Q += 1) {
      const Z = (Q - (T - 1) / 2) * (7 + A * 2);
      I({
        kind: "line",
        x: o - u * h(18, 48) + k * Z,
        y: l - R * h(18, 48) + b * Z,
        vx: -u * h(0.05, 0.18),
        vy: -R * h(0.05, 0.18),
        life: h(80, 160),
        size: h(16, 34) + A * 4,
        sizeEnd: 6,
        rot: Math.atan2(R, u),
        color: ve(_e("steel")),
        lineW: h(1.5, 3.2),
        alpha0: 0.85,
      });
    }
  }
  function J(o, l, u, R, k, b, A) {
    const T = A;
    for (let Q = 0; Q < T; Q += 1) {
      const Z = h(-12, 12);
      I({
        kind: "leaf",
        x: o - u * h(8, 26) + k * Z,
        y: l - R * h(8, 26) + b * Z,
        vx: -u * h(0.03, 0.12) + h(-0.04, 0.04),
        vy: -R * h(0.02, 0.08) + h(-0.05, 0.03),
        ay: qe * 0.35,
        drag: 8e-4,
        life: h(160, 300),
        size: h(8, 14) * (0.75 + A * 0.12),
        sizeEnd: 3,
        rot: h(0, Le),
        rotVel: h(-0.016, 0.016),
        color: ve(_e("forest")),
        alpha0: 0.9,
        alpha1: 0,
      });
    }
  }
  function re(o, l, u) {
    const R = 3 + u;
    for (let k = 0; k < R; k += 1)
      I({
        kind: "flame",
        x: o + h(-10, 10),
        y: l + h(-8, 8),
        vx: h(-0.06, 0.06),
        vy: h(-0.28, -0.12),
        ay: -15e-5,
        life: h(260, 480),
        size: h(10, 18),
        sizeEnd: 3,
        rot: h(-0.25, 0.25),
        color: ve(["#ffd23f", "#ffb03a", "#ff5a36"]),
      });
  }
  function q(o, l, u) {
    const R = ft(o);
    if (
      (D({
        kind: "flash",
        duration: 180,
        x: l,
        y: u,
        width: 40,
        color: le,
        element: o,
        glow: "super",
      }),
      D({
        kind: "ring",
        duration: 340,
        x: l,
        y: u,
        element: o,
        color: R.main,
        width: 14,
        glow: "280",
      }),
      D({
        kind: "ring",
        duration: 420,
        x: l,
        y: u,
        wait: 40,
        element: o,
        color: R.glow,
        width: 9,
        glow: "340",
      }),
      ne(o, l, u, 88, 1, 1.35, 0.45),
      o === "fire" && re(l, u, 3),
      o === "thunder" &&
        (D({
          kind: "mini-bolt",
          duration: 180,
          x: l,
          y: u,
          x2: l + h(-90, 90),
          y2: u + h(-70, 70),
          element: o,
          seed: h(1, 99),
        }),
        D({
          kind: "mini-bolt",
          duration: 180,
          x: l,
          y: u,
          x2: l + h(-90, 90),
          y2: u + h(-70, 70),
          element: o,
          seed: h(1, 99),
        })),
      o === "forest")
    )
      for (let k = 0; k < 36; k += 1) {
        const b = h(0, Le),
          A = h(0.18, 0.72);
        I({
          kind: "dot",
          x: l,
          y: u,
          vx: Math.cos(b) * A,
          vy: Math.sin(b) * A,
          ay: qe * 0.5,
          drag: 4e-4,
          life: h(280, 520),
          size: h(2.5, 5.5),
          sizeEnd: 0.4,
          color: ve(["#f6ff8a", le, "#c9ffb8"]),
        });
      }
  }
  function z(o, l) {
    return { x: we(o.x, o.x2, l), y: we(o.y, o.y2, l) };
  }
  function se(o, l) {
    if (o.wait > 0) {
      if (((o.wait -= l), o.wait > 0)) return;
      ((l = -o.wait), (o.wait = 0));
    }
    o.t += l;
    const u = Xe(o.t / o.duration, 0, 1),
      R = ft(o.element);
    if (o.kind === "proj-fire") {
      const k = z(o, u),
        b = De(o.x, o.y, o.x2, o.y2);
      o.acc += l;
      const A = 16 / o.tier;
      for (; o.acc >= A;) ((o.acc -= A), G(k.x, k.y, b.ux, b.uy, o.tier));
    } else if (o.kind === "proj-ice") {
      const k = z(o, u),
        b = De(o.x, o.y, o.x2, o.y2);
      o.acc += l;
      const A = 18 / o.tier;
      for (; o.acc >= A;) {
        o.acc -= A;
        for (let T = -1; T <= 1; T += 1)
          ae(k.x + b.px * T * 22, k.y + b.py * T * 22, b.ux, b.uy, o.tier);
      }
    } else if (o.kind === "proj-thunder")
      for (o.acc += l; o.acc >= 28;) {
        o.acc -= 28;
        const k = h(0.08, 0.92),
          b = z(o, k);
        I({
          kind: "dot",
          x: b.x + h(-8, 8),
          y: b.y + h(-8, 8),
          vx: h(-0.08, 0.08),
          vy: h(-0.12, 0.04),
          life: h(80, 180),
          size: h(2, 4.5),
          sizeEnd: 0.4,
          color: ve(_e("thunder")),
        });
      }
    else if (o.kind === "proj-steel") {
      const k = z(o, u),
        b = De(o.x, o.y, o.x2, o.y2);
      for (o.acc += l; o.acc >= 22;)
        ((o.acc -= 22), ye(k.x, k.y, b.ux, b.uy, b.px, b.py, o.tier));
    } else if (o.kind === "proj-forest") {
      const k = z(o, u),
        b = De(o.x, o.y, o.x2, o.y2);
      o.acc += l;
      const A = 22 / o.tier;
      for (; o.acc >= A;)
        ((o.acc -= A), J(k.x, k.y, b.ux, b.uy, b.px, b.py, o.tier));
    } else if (o.kind === "tornado") {
      const k = De(o.x, o.y, o.x2, o.y2);
      for (o.acc += l; o.acc >= 12;) {
        o.acc -= 12;
        const b = Xe(u + h(-0.1, 0.02), 0, 1),
          A = z(o, b),
          T = h(-55, 55);
        (I({
          kind: "leaf",
          x: A.x + k.px * T,
          y: A.y + k.py * T,
          vx: k.ux * h(0.22, 0.52),
          vy: k.uy * h(0.22, 0.52) + h(-0.08, 0.04),
          rot: h(0, Le),
          rotVel: h(-0.022, 0.022),
          life: h(180, 340),
          size: h(12, 22),
          sizeEnd: 5,
          color: ve(_e("forest")),
          alpha0: 0.95,
          alpha1: 0,
        }),
          I({
            kind: "leaf",
            x: A.x + k.px * h(-40, 40),
            y: A.y + k.py * h(-40, 40),
            vx: k.ux * h(0.18, 0.42),
            vy: k.uy * h(0.18, 0.42) + h(-0.06, 0.05),
            rot: h(0, Le),
            rotVel: h(-0.02, 0.02),
            life: h(160, 300),
            size: h(9, 16),
            sizeEnd: 3,
            color: ve(_e("forest")),
            alpha0: 0.85,
            alpha1: 0,
          }));
      }
    } else if (o.kind === "beam")
      for (o.acc += l; o.acc >= 22;) {
        o.acc -= 22;
        const k = h(0.05, 0.95),
          b = z(o, k);
        I({
          kind: "dot",
          x: b.x + h(-18, 18),
          y: b.y + h(-18, 18),
          vx: h(-0.06, 0.06),
          vy: h(-0.14, 0.04),
          life: h(120, 260),
          size: h(3, 8),
          sizeEnd: 0.5,
          color: ve([R.main, R.glow, le, R.hot]),
        });
      }
    else if (o.kind === "ice-lance") {
      const k = z(o, u),
        b = De(o.x, o.y, o.x2, o.y2);
      for (o.acc += l; o.acc >= 18;)
        ((o.acc -= 18), ae(k.x, k.y, b.ux, b.uy, 2));
    } else if (o.kind === "cannon") {
      const k = z(o, u),
        b = De(o.x, o.y, o.x2, o.y2);
      for (o.acc += l; o.acc >= 12;)
        ((o.acc -= 12),
          I({
            kind: Math.random() < 0.5 ? "flame" : "dot",
            x: k.x - b.ux * h(10, 36) + h(-8, 8),
            y: k.y - b.uy * h(10, 36) + h(-8, 8),
            vx: -b.ux * h(0.08, 0.22),
            vy: -b.uy * h(0.04, 0.12) - h(0.02, 0.08),
            life: h(140, 280),
            size: h(8, 16),
            sizeEnd: 1,
            rot: b.ang + Math.PI,
            color: ve(_e("steel")),
          }));
    } else if (o.kind === "sky-bolt")
      for (o.acc += l; o.acc >= 24;) {
        o.acc -= 24;
        const k = h(0.1, 0.95),
          b = z(o, k);
        I({
          kind: Math.random() < 0.5 ? "dot" : "bolt",
          x: b.x + h(-12, 12),
          y: b.y + h(-12, 12),
          vx: h(-0.12, 0.12),
          vy: h(0.05, 0.28),
          life: h(90, 200),
          size: h(3, 14),
          sizeEnd: 1,
          rot: h(-0.8, 0.8),
          color: ve(_e("thunder")),
          lineW: 2,
        });
      }
    else if (o.kind === "boom")
      o.spawned === 0 && ((o.spawned = 1), q(o.element, o.x, o.y));
    else if (o.kind === "celebrate" && o.t <= 2e3 && o.spawned < un) {
      o.acc += l;
      const k = 14;
      for (; o.acc >= k && o.spawned < un;) {
        ((o.acc -= k), (o.spawned += 1));
        const b = [o.color, o.glow, le, Du];
        Math.random() < 0.72
          ? I({
              kind: "rect",
              x: o.x + h(-18, 18),
              y: o.y + h(-8, 8),
              vx: h(-0.28, 0.28),
              vy: h(-0.95, -0.38),
              ay: qe * 1.15,
              drag: 15e-5,
              life: h(700, 1600),
              size: 8,
              w: h(6, 14),
              h: h(3, 6),
              rot: h(0, Le),
              rotVel: h(-0.012, 0.012),
              color: ve(b),
              alpha0: 1,
              alpha1: 0,
            })
          : I({
              kind: "dot",
              x: o.x + h(-22, 22),
              y: o.y + h(-10, 10),
              vx: h(-0.18, 0.18),
              vy: h(-0.7, -0.22),
              ay: qe * 0.7,
              life: h(500, 1100),
              size: h(2, 4.5),
              sizeEnd: 0.4,
              color: ve(b),
            });
      }
    }
    o.t >= o.duration && (o.dead = !0);
  }
  function ce(o, l) {
    if (l.wait > 0 || l.dead) return;
    const u = Xe(l.t / l.duration, 0, 1),
      R = u > 0.82 ? (1 - u) / 0.18 : 1,
      k = ft(l.element);
    if (l.kind === "proj-fire") {
      const b = z(l, u);
      Wu(o, b.x, b.y, Bu(l.tier), R);
    } else if (l.kind === "proj-ice") {
      const b = z(l, u),
        A = De(l.x, l.y, l.x2, l.y2),
        T = l.tier === 1 ? 14 : l.tier === 2 ? 18 : 24;
      for (let Q = -1; Q <= 1; Q += 1) {
        const Z = b.x + A.px * Q * (20 + l.tier * 4),
          V = b.y + A.py * Q * (20 + l.tier * 4);
        ((o.globalAlpha = R),
          (o.fillStyle = k.glow),
          Ut(o, Z, V, T * 0.55, T, A.ang + Math.PI / 2),
          (o.fillStyle = le),
          (o.globalAlpha = R * 0.85),
          Ut(o, Z, V, T * 0.22, T * 0.55, A.ang + Math.PI / 2),
          (o.strokeStyle = le),
          (o.globalAlpha = R),
          Nu(o, Z, V, T * 0.55, T, A.ang + Math.PI / 2));
      }
    } else if (l.kind === "proj-thunder") {
      const b = 7 + (((l.seed + l.t / 16) | 0) % 3),
        A = 18 + l.tier * 8,
        T = gn(l.x, l.y, l.x2, l.y2, b, A, l.seed + l.t * 0.37),
        Q = 5 + l.tier * 2.4;
      St(o, T, Q, Math.max(1.6, Q * 0.32), "#ffe566", le, R);
      const Z = z(l, 0.5);
      ((o.globalAlpha = R * 0.7),
        (o.fillStyle = le),
        Ge(o, Z.x, Z.y, 4 + l.tier));
    } else if (l.kind === "proj-steel") {
      const b = z(l, u),
        A = De(l.x, l.y, l.x2, l.y2),
        T = we(16, 58, u) * (0.85 + l.tier * 0.12),
        Q = T * 0.72,
        Z = we(10, 3, u);
      (o.save(),
        o.translate(b.x, b.y),
        o.rotate(A.ang),
        (o.globalAlpha = R),
        (o.strokeStyle = k.main),
        ht(o, 0, 0, T * 0.28, Q, 0, Z),
        (o.strokeStyle = le),
        (o.globalAlpha = R * 0.8),
        ht(o, 0, 0, T * 0.28, Q * 0.72, 0, Math.max(1.2, Z * 0.35)),
        (o.strokeStyle = k.glow),
        (o.globalAlpha = R * 0.75));
      const V = 3 + l.tier;
      for (let O = 0; O < V; O += 1) {
        const K = (O - (V - 1) / 2) * (9 + l.tier),
          j = 22 + O * 11;
        ((o.lineWidth = 2.2),
          o.beginPath(),
          o.moveTo(-j, K),
          o.lineTo(-j - 28 - l.tier * 6, K),
          o.stroke());
      }
      o.restore();
    } else if (l.kind === "proj-forest") {
      const b = z(l, u),
        A = De(l.x, l.y, l.x2, l.y2),
        T = zu(l.tier),
        Q = l.tier === 1 ? 2 : l.tier === 2 ? 3 : 4,
        Z = 52 + l.tier * 16;
      for (let V = 0; V < Q; V += 1) {
        const O = V % 2 === 0 ? 1 : -1,
          K = (11 + l.tier * 4) * (0.75 + (V % 3) * 0.18),
          j = l.t * 0.012 + V * 1.25,
          ie = 10;
        for (let pe = 0; pe < ie; pe += 1) {
          const Se = pe / ie,
            Be = (pe + 1) / ie,
            d = Se * Z,
            L = Be * Z,
            U = Math.sin(Se * Math.PI * 1.2 + j) * K * O,
            M = Math.sin(Be * Math.PI * 1.2 + j) * K * O;
          ((o.globalAlpha = R * (1 - Se) * 0.72),
            (o.strokeStyle = V % 2 === 0 ? "#c9ffb8" : le),
            (o.lineWidth = 1.35 + (1 - Se) * 0.8),
            (o.lineCap = "round"),
            o.beginPath(),
            o.moveTo(b.x - A.ux * d + A.px * U, b.y - A.uy * d + A.py * U),
            o.lineTo(b.x - A.ux * L + A.px * M, b.y - A.uy * L + A.py * M),
            o.stroke());
        }
      }
      for (let V = 0; V < 3; V += 1) {
        const O = V * (T * 0.5),
          K = b.x - A.ux * O,
          j = b.y - A.uy * O,
          ie = V === 1 ? -1 : 1,
          pe = l.t * 0.014 * ie + V * (Le / 3),
          Se = T * (1 - V * 0.1);
        bn(o, K, j, Se, pe, V === 1 ? "#c9ffb8" : "#4cd964", R);
      }
    } else if (l.kind === "tornado")
      ju(o, l.x, l.y, l.x2, l.y2, u, l.t, l.seed, R);
    else if (l.kind === "wind-spiral") Gu(o, l.x, l.y, u, l.t, l.seed, R);
    else if (l.kind === "flash") {
      const b = l.width > 0 ? l.width : 20,
        A = l.glow === "super" ? 320 : 110,
        T = we(b, A, Math.min(1, l.t / Math.min(l.duration, 90))),
        Q = (1 - u) * (l.glow === "super" ? 1 : 0.95);
      wt(o, l.x, l.y, T, Q);
    } else if (l.kind === "ring") {
      const b = Number(l.glow) || 160,
        A = we(18, b, 1 - (1 - u) * (1 - u)),
        T = we(l.width || 8, 1.6, u);
      ((o.globalAlpha = R * 0.95),
        (o.strokeStyle = l.color),
        ht(o, l.x, l.y, A, A * 0.72, 0, T),
        (o.strokeStyle = le),
        (o.globalAlpha = R * 0.45),
        ht(o, l.x, l.y, A * 0.92, A * 0.66, 0, Math.max(1, T * 0.4)));
    } else if (l.kind === "rays") {
      const b = we(36, 230, 1 - (1 - u) * (1 - u));
      ((o.strokeStyle = le), (o.lineCap = "round"));
      for (let A = 0; A < 6; A += 1) {
        const T = (A / 6) * Le + 0.18;
        ((o.globalAlpha = (1 - u) * 0.9),
          (o.lineWidth = we(4.5, 1, u)),
          o.beginPath(),
          o.moveTo(l.x, l.y),
          o.lineTo(l.x + Math.cos(T) * b, l.y + Math.sin(T) * b),
          o.stroke());
      }
    } else if (l.kind === "beam") {
      const b = we(90, 140, u);
      Fu(o, l.x, l.y, l.x2, l.y2, b, k.main, R * (u < 0.12 ? u / 0.12 : 1));
    } else if (l.kind === "ice-lance") {
      const b = z(l, u),
        A = De(l.x, l.y, l.x2, l.y2);
      (o.save(),
        o.translate(b.x, b.y),
        o.rotate(A.ang),
        (o.globalAlpha = R),
        (o.fillStyle = k.glow),
        o.beginPath(),
        o.moveTo(42, 0),
        o.lineTo(-10, 11),
        o.lineTo(-36, 0),
        o.lineTo(-10, -11),
        o.closePath(),
        o.fill(),
        (o.fillStyle = le),
        (o.globalAlpha = R * 0.9),
        o.beginPath(),
        o.moveTo(30, 0),
        o.lineTo(-6, 4),
        o.lineTo(-20, 0),
        o.lineTo(-6, -4),
        o.closePath(),
        o.fill(),
        o.restore());
    } else if (l.kind === "cannon") {
      const b = z(l, u);
      Hu(o, b.x, b.y, 38, R);
      const A = De(l.x, l.y, l.x2, l.y2);
      (o.save(),
        o.translate(b.x, b.y),
        o.rotate(A.ang),
        (o.globalAlpha = R * 0.7),
        (o.fillStyle = k.main),
        o.fillRect(-70, -10, 40, 20),
        (o.fillStyle = le),
        (o.globalAlpha = R * 0.5),
        o.fillRect(-58, -4, 28, 8),
        o.restore());
    } else if (l.kind === "sky-bolt" || l.kind === "mini-bolt") {
      const b = l.kind === "sky-bolt" ? 9 : 6,
        A = l.kind === "sky-bolt" ? 42 : 16,
        T = gn(l.x, l.y, l.x2, l.y2, b, A, l.seed + l.t * 0.51);
      l.kind === "sky-bolt"
        ? St(o, T, 16, 5, "#ffe566", le, R)
        : St(o, T, 5, 1.8, "#ffe566", le, R);
    }
  }
  function Y(o, l) {
    if (l.life <= 0 || l.maxLife <= 0) return;
    const u = 1 - l.life / l.maxLife,
      R = we(l.alpha0, l.alpha1, u);
    if (R <= 0.01) return;
    const k = we(l.size, l.sizeEnd, u);
    if (
      ((o.globalAlpha = R),
      (o.fillStyle = l.color),
      (o.strokeStyle = l.color),
      l.kind === "dot")
    )
      Ge(o, l.x, l.y, Math.max(0.4, k));
    else if (l.kind === "rect")
      (o.save(),
        o.translate(l.x, l.y),
        o.rotate(l.rot),
        o.fillRect(-l.w * 0.5, -l.h * 0.5, l.w, l.h),
        o.restore());
    else if (l.kind === "diamond") {
      const b = Math.max(1, we(l.w, l.w * 0.3, u)),
        A = Math.max(1, we(l.h, l.h * 0.3, u));
      Ut(o, l.x, l.y, b, A, l.rot);
    } else if (l.kind === "cross") Pu(o, l.x, l.y, Math.max(1, k));
    else if (l.kind === "tri") qu(o, l.x, l.y, Math.max(1, k), l.rot);
    else if (l.kind === "square") {
      (o.save(), o.translate(l.x, l.y), o.rotate(l.rot));
      const b = Math.max(1, k);
      (o.fillRect(-b * 0.5, -b * 0.5, b, b), o.restore());
    } else if (l.kind === "flame") _u(o, l.x, l.y, Math.max(1, k), l.rot);
    else if (l.kind === "bolt") Zu(o, l.x, l.y, Math.max(4, k), l.rot, l.lineW);
    else if (l.kind === "line") {
      const b = Math.max(2, k) * 0.5;
      (o.save(),
        o.translate(l.x, l.y),
        o.rotate(l.rot),
        (o.lineWidth = Math.max(1, l.lineW)),
        (o.lineCap = "round"),
        o.beginPath(),
        o.moveTo(-b, 0),
        o.lineTo(b, 0),
        o.stroke(),
        o.restore());
    } else
      l.kind === "leaf" && bn(o, l.x, l.y, Math.max(4, k), l.rot, l.color, R);
  }
  function he(o) {
    for (let l = 0; l < i.length; l += 1) {
      const u = i[l];
      if (((u.life -= o), !(u.life <= 0))) {
        if (((u.vx += u.ax * o), (u.vy += u.ay * o), u.drag > 0)) {
          const R = Math.max(0, 1 - u.drag * o);
          ((u.vx *= R), (u.vy *= R));
        }
        ((u.x += u.vx * o), (u.y += u.vy * o), (u.rot += u.rotVel * o));
      }
    }
    for (let l = 0; l < c.length; l += 1) se(c[l], o);
    if (P)
      for (let l = 0; l < f.length; l += 1) {
        const u = f[l];
        ((u.y += u.vy * o),
          (u.x = u.baseX + Math.sin(u.phase + u.y * 0.012) * u.sway),
          u.y < fn &&
            ((u.y = hn - h(0, 40)),
            (u.baseX = Xe(u.baseX + h(-30, 30), 40, e - 40)),
            (u.phase = h(0, Le))));
      }
  }
  function de() {
    let o = 0;
    for (let l = 0; l < i.length; l += 1)
      i[l].life > 0 && ((i[o] = i[l]), (o += 1));
    for (i.length = o; i.length > pn;) i.shift();
    o = 0;
    for (let l = 0; l < c.length; l += 1)
      c[l].dead || ((c[o] = c[l]), (o += 1));
    c.length = o;
  }
  function me() {
    if (s) {
      if (
        (s.setTransform(1, 0, 0, 1, 0, 0),
        (s.globalCompositeOperation = "source-over"),
        (s.globalAlpha = 1),
        s.clearRect(0, 0, e, n),
        P)
      )
        for (let o = 0; o < f.length; o += 1) {
          const l = f[o];
          ((s.globalAlpha = l.alpha),
            (s.fillStyle = l.x < Mu ? E : B),
            Ge(s, l.x, l.y, l.r));
        }
      s.globalCompositeOperation = "lighter";
      for (let o = 0; o < c.length; o += 1) ce(s, c[o]);
      for (let o = 0; o < i.length; o += 1) Y(s, i[o]);
      ((s.globalCompositeOperation = "source-over"), (s.globalAlpha = 1));
    }
  }
  function be(o) {
    if (((g = 0), S || C)) return;
    v === 0 && (v = o);
    let l = o - v;
    if (((v = o), l > dn && (l = dn), l < 0 && (l = 0), he(l), de(), !W())) {
      (s &&
        (s.setTransform(1, 0, 0, 1, 0, 0),
        (s.globalCompositeOperation = "source-over"),
        (s.globalAlpha = 1),
        s.clearRect(0, 0, e, n)),
        (v = 0));
      return;
    }
    (me(), !S && !C && (g = requestAnimationFrame(be)));
  }
  function Ie(o, l, u, R, k, b, A) {
    if (S) return;
    const T = Math.max(1, b);
    (D(
      o === "fire"
        ? {
            kind: "proj-fire",
            duration: T,
            x: l,
            y: u,
            x2: R,
            y2: k,
            element: o,
            tier: A,
          }
        : o === "ice"
          ? {
              kind: "proj-ice",
              duration: T,
              x: l,
              y: u,
              x2: R,
              y2: k,
              element: o,
              tier: A,
            }
          : o === "thunder"
            ? {
                kind: "proj-thunder",
                duration: T,
                x: l,
                y: u,
                x2: R,
                y2: k,
                element: o,
                tier: A,
                seed: h(1, 999),
              }
            : o === "forest"
              ? {
                  kind: "proj-forest",
                  duration: T,
                  x: l,
                  y: u,
                  x2: R,
                  y2: k,
                  element: o,
                  tier: A,
                }
              : {
                  kind: "proj-steel",
                  duration: T,
                  x: l,
                  y: u,
                  x2: R,
                  y2: k,
                  element: o,
                  tier: A,
                },
    ),
      x());
  }
  function Ae(o, l, u, R, k) {
    if (S) return;
    const b = ft(o);
    (D({
      kind: "flash",
      duration: 60,
      x: l,
      y: u,
      width: 20,
      element: o,
      color: le,
    }),
      D({
        kind: "ring",
        duration: 280,
        x: l,
        y: u,
        element: o,
        color: b.main,
        width: 8,
        glow: "160",
      }),
      ne(o, l, u, Ou(R), k, 1, 0.7),
      o === "fire" && re(l, u, R),
      o === "thunder" &&
        (D({
          kind: "mini-bolt",
          duration: 140,
          x: l,
          y: u,
          x2: l + k * h(50, 110),
          y2: u + h(-70, 40),
          element: o,
          seed: h(1, 99),
        }),
        D({
          kind: "mini-bolt",
          duration: 140,
          x: l,
          y: u,
          x2: l + k * h(40, 100),
          y2: u + h(-40, 80),
          element: o,
          seed: h(1, 99),
        })),
      o === "steel" &&
        D({
          kind: "ring",
          duration: 320,
          x: l,
          y: u,
          wait: 30,
          element: o,
          color: b.deep,
          width: 6,
          glow: "200",
        }),
      o === "forest" &&
        D({
          kind: "wind-spiral",
          duration: 420,
          x: l,
          y: u,
          element: o,
          seed: h(1, 99),
        }),
      R === 3 &&
        D({ kind: "rays", duration: 160, x: l, y: u, element: o, color: le }),
      x());
  }
  function Ee(o, l, u, R, k) {
    if (!S) {
      if (o === "fire") {
        D({
          kind: "beam",
          duration: 500,
          x: l,
          y: u,
          x2: R,
          y2: k,
          element: o,
        });
        for (let b = 0; b < 5; b += 1)
          D({
            kind: "proj-fire",
            duration: 210,
            wait: b * 85,
            x: l,
            y: u,
            x2: R,
            y2: k,
            element: o,
            tier: 3,
          });
      } else if (o === "ice")
        for (let b = 0; b < 8; b += 1) {
          const A = (b - 3.5) * 18;
          D({
            kind: "ice-lance",
            duration: 240,
            wait: b * 42,
            x: l,
            y: u + A,
            x2: R,
            y2: k + A * 0.28,
            element: o,
            tier: 3,
          });
        }
      else if (o === "thunder")
        for (let b = 0; b < 3; b += 1)
          D({
            kind: "sky-bolt",
            duration: 500,
            x: R + (b - 1) * 110,
            y: 0,
            x2: R,
            y2: k,
            element: o,
            seed: h(1, 999),
          });
      else
        o === "forest"
          ? D({
              kind: "tornado",
              duration: 500,
              x: l,
              y: u,
              x2: R,
              y2: k,
              element: o,
              seed: h(1, 999),
            })
          : (D({
              kind: "beam",
              duration: 420,
              x: l,
              y: u,
              x2: R,
              y2: k,
              element: o,
            }),
            D({
              kind: "cannon",
              duration: 480,
              x: l,
              y: u,
              x2: R,
              y2: k,
              element: o,
              tier: 3,
            }));
      (D({ kind: "boom", duration: 16, wait: 500, x: R, y: k, element: o }),
        x());
    }
  }
  function Re(o, l) {
    if (!S) {
      for (let u = 0; u < 16; u += 1)
        I({
          kind: "cross",
          x: o + h(-80, 80),
          y: l + h(-80, 80),
          vx: h(-0.02, 0.02),
          vy: -120 / 900 + h(-0.02, 0.01),
          life: 900 + h(-80, 80),
          size: h(6, 12),
          sizeEnd: 3,
          color: Iu,
          alpha0: 0.95,
          alpha1: 0,
        });
      x();
    }
  }
  function oe(o, l) {
    if (!S) {
      D({
        kind: "ring",
        duration: 700,
        x: o,
        y: l,
        element: "ice",
        color: "#4ec8ff",
        width: 7,
        glow: "150",
      });
      for (let u = 0; u < 14; u += 1) {
        const R = (u / 14) * Le + h(-0.12, 0.12),
          k = h(0.22, 0.55);
        I({
          kind: "tri",
          x: o,
          y: l,
          vx: Math.cos(R) * k,
          vy: Math.sin(R) * k,
          ay: qe,
          drag: 4e-4,
          life: 700 + h(-60, 60),
          size: h(8, 14),
          sizeEnd: 4,
          rot: h(0, Le),
          rotVel: h(-0.016, 0.016),
          color: xu,
        });
      }
      x();
    }
  }
  function F(o, l, u, R) {
    S ||
      (D({ kind: "celebrate", duration: 2e3, x: o, y: l, color: u, glow: R }),
      x());
  }
  function H(o, l) {
    if (!S) {
      ((E = o), (B = l), (P = !0), (f.length = 0));
      for (let u = 0; u < Tu; u += 1) {
        const R = h(50, e - 50);
        f.push({
          baseX: R,
          x: R,
          y: h(fn, hn),
          r: h(2, 5),
          alpha: h(0.15, 0.5),
          vy: -h(0.008, 0.022),
          phase: h(0, Le),
          sway: h(8, 18),
        });
      }
      x();
    }
  }
  function X(o) {
    S || (C !== o && ((C = o), C ? _() : ((v = 0), x())));
  }
  function fe() {
    S ||
      ((S = !0),
      (C = !1),
      (P = !1),
      _(),
      (i.length = 0),
      (c.length = 0),
      (f.length = 0),
      r.parentNode && r.parentNode.removeChild(r));
  }
  return {
    canvas: r,
    projectile: Ie,
    impact: Ae,
    superBlast: Ee,
    heal: Re,
    shieldBreak: oe,
    celebrate: F,
    ambient: H,
    setPaused: X,
    destroy: fe,
  };
}

  global.WA = global.WA || {};
  global.WA.createFx = Vu;
})(window);
