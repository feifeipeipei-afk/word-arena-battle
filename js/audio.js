/**
 * audio.js —— 音效 / 背景音乐 / 英文朗读
 * ------------------------------------------------------------------
 * 全部用 Web Audio API 现场合成，不依赖任何音频文件，离线可用。
 * 对外接口（WA.createAudio() 返回值）：
 *   unlock()            首次用户点击后解锁音频（浏览器自动播放策略要求）
 *   play(name)          播放一个音效：tap / select / correct / wrong / timeout /
 *                       hit1 / hit2 / hit3 / heal / guard / chargeReady /
 *                       superStart / superHit / countdown / fight / tick / ko / victory
 *   startBgm()          开始循环背景音乐
 *   stopBgm()           停止背景音乐
 *   setMuted(bool)      全局静音
 *   setBgmEnabled(bool) 背景音乐开关
 *   canSpeak()          这台设备是否支持英文朗读
 *   speak(text, fast)   朗读英文单词
 *
 * 说明：本模块由原作打包文件按原样移植（保留全部合成参数），仅补上模块包装与注释。
 */
(function (global) {
  "use strict";

const Mr = 0.8,
  it = 0.32,
  Rt = 1,
  Ir = 0.03,
  Vt = 0.2,
  xr = 40,
  Dr = 0.12,
  Br = 25,
  Or = 150,
  zr = 60 / Or / 4,
  It = 16,
  zn = 4,
  Nr = It * zn,
  Pr = 2;
function qr() {
  const t = window;
  return t.AudioContext || t.webkitAudioContext || null;
}
function _r(t) {
  return t < 1e-4 ? 1e-4 : t > 1 ? 1 : t;
}
function Kt(t) {
  const n = new Float32Array(441),
    r = t;
  for (let s = 0; s < 441; s++) {
    const i = (s * 2) / 441 - 1;
    n[s] = Math.tanh(i * r);
  }
  return n;
}
function Zr(t) {
  const e = Math.max(1, Math.floor(t.sampleRate * Pr)),
    n = t.createBuffer(1, e, t.sampleRate),
    r = n.getChannelData(0);
  for (let s = 0; s < e; s++) r[s] = Math.random() * 2 - 1;
  return n;
}
function Qt(t, e) {
  try {
    const n = t.gain.value;
    if (typeof n == "number" && isFinite(n)) return n;
  } catch (n) {}
  return e;
}
function Wr(t, e, n, r) {
  const s = Math.max(0, (n - r.currentTime) * 1e3) + 80;
  window.setTimeout(function () {
    for (let i = 0; i < e.length; i++)
      try {
        e[i].stop();
      } catch (c) {}
    for (let i = 0; i < t.length; i++)
      try {
        t[i].disconnect();
      } catch (c) {}
  }, s);
}
function ge(t) {
  const e = [],
    n = [];
  return {
    nodes: e,
    sources: n,
    add: function (r) {
      return (e.push(r), r);
    },
    src: function (r) {
      return (n.push(r), e.push(r), r);
    },
    done: function (r) {
      Wr(e, n, r, t);
    },
  };
}
function Nn(t, e, n, r, s, i) {
  const c = _r(n),
    f = Math.max(0.001, r),
    w = i != null ? Math.max(0.001, i) : Math.max(0.001, s - f),
    g = e + Math.max(f, s - w);
  (t.gain.cancelScheduledValues(e),
    t.gain.setValueAtTime(1e-4, e),
    t.gain.exponentialRampToValueAtTime(c, e + f),
    g > e + f + 0.001 && t.gain.setValueAtTime(c, g),
    t.gain.exponentialRampToValueAtTime(1e-4, e + s));
}
function Pn(t, e, n, r, s) {
  const i = e.add(t.createBiquadFilter());
  return (
    (i.type = s.type),
    i.frequency.setValueAtTime(Math.max(20, s.freq), s.t),
    s.freqEnd != null &&
      i.frequency.exponentialRampToValueAtTime(
        Math.max(20, s.freqEnd),
        s.t + s.dur,
      ),
    s.Q != null && i.Q.setValueAtTime(s.Q, s.t),
    n.connect(i),
    i.connect(r),
    i
  );
}
function te(t, e, n, r) {
  const s = r || ge(t),
    i = s.src(t.createOscillator()),
    c = s.add(t.createGain());
  return (
    (i.type = n.type),
    i.frequency.setValueAtTime(Math.max(20, n.freq), n.t),
    n.freqEnd != null &&
      i.frequency.exponentialRampToValueAtTime(
        Math.max(20, n.freqEnd),
        n.t + n.dur,
      ),
    Nn(c, n.t, n.peak, n.attack != null ? n.attack : 0.006, n.dur, n.release),
    i.connect(c),
    n.filter
      ? Pn(t, s, c, e, {
          type: n.filter.type,
          freq: n.filter.freq,
          freqEnd: n.filter.freqEnd,
          Q: n.filter.Q,
          t: n.t,
          dur: n.dur,
        })
      : c.connect(e),
    i.start(n.t),
    i.stop(n.t + n.dur + 0.03),
    r || s.done(n.t + n.dur + 0.05),
    s
  );
}
function xe(t, e, n, r, s) {
  const i = s || ge(t),
    c = i.src(t.createBufferSource()),
    f = i.add(t.createGain());
  ((c.buffer = n),
    (c.loop = !!r.loop),
    Nn(f, r.t, r.peak, r.attack != null ? r.attack : 0.004, r.dur, r.release));
  let w = c;
  if (r.distort) {
    const g = i.add(t.createWaveShaper());
    ((g.curve = r.distort), (g.oversample = "2x"), w.connect(g), (w = g));
  }
  return (
    w.connect(f),
    r.filter
      ? Pn(t, i, f, e, {
          type: r.filter.type,
          freq: r.filter.freq,
          freqEnd: r.filter.freqEnd,
          Q: r.filter.Q,
          t: r.t,
          dur: r.dur,
        })
      : f.connect(e),
    c.start(r.t),
    c.stop(r.t + r.dur + 0.02),
    s || i.done(r.t + r.dur + 0.05),
    i
  );
}
function Te(t, e) {
  t.done(e);
}
function Pt(t) {
  return String(t || "")
    .toLowerCase()
    .split("_")
    .join("-");
}
function Hr(t) {
  const e = Pt(t);
  return e === "en" || e.indexOf("en-") === 0;
}
function Fr(t) {
  const e = Pt(t);
  return e === "en-us" || e.indexOf("en-us") === 0;
}
function jr(t) {
  const e = Pt(t);
  return e === "en-gb" || e.indexOf("en-gb") === 0;
}
function Gr(t) {
  if (!Hr(t.lang)) return 99;
  const e = t.localService === !0 ? 0 : 1;
  let n = 2;
  return (Fr(t.lang) ? (n = 0) : jr(t.lang) && (n = 1), n * 2 + e);
}
function Vr(t) {
  let e = null,
    n = 99;
  for (let r = 0; r < t.length; r++) {
    const s = Gr(t[r]);
    if (s < n && ((e = t[r]), (n = s), s === 0)) return e;
  }
  return n < 99 ? e : null;
}
function Ct() {
  try {
    return !!(
      window.speechSynthesis &&
      typeof window.SpeechSynthesisUtterance == "function"
    );
  } catch (t) {
    return !1;
  }
}
function Kr(t) {
  let e = null,
    n = null,
    r = null,
    s = null,
    i = null,
    c = null,
    f = null,
    w = null,
    g = !0,
    v = !1,
    C = !1,
    S = !0,
    E = !1,
    B = !1,
    P = 0,
    I = 0,
    D = 0,
    W = 0;
  const x = {},
    _ = [];
  let ne = null,
    G = 0,
    ae = 0;
  function ye() {}
  function J() {
    try {
      if (!Ct()) return;
      const p = window.speechSynthesis.getVoices();
      if (!p || !p.length) return;
      const m = Vr(p);
      m && (ne = m);
    } catch (p) {}
  }
  function re() {
    try {
      if (!Ct()) return;
      J();
      const p = window.speechSynthesis,
        m = function () {
          J();
        };
      typeof p.addEventListener == "function"
        ? p.addEventListener("voiceschanged", m)
        : (p.onvoiceschanged = m);
    } catch (p) {}
  }
  function q() {
    try {
      return Ct() ? (ne || J(), !!ne) : !1;
    } catch (p) {
      return !1;
    }
  }
  function z() {
    try {
      (G && (window.clearTimeout(G), (G = 0)),
        window.speechSynthesis && window.speechSynthesis.cancel());
    } catch (p) {}
  }
  function se(p) {
    const m = window.SpeechSynthesisUtterance,
      y = new m(p);
    return (
      ne && (y.voice = ne),
      (y.lang = (ne && ne.lang) || "en-US"),
      (y.rate = 0.85),
      (y.pitch = 1),
      (y.volume = 1),
      y
    );
  }
  function ce(p, m) {
    try {
      if (C || !q()) return;
      const y = p ? String(p).replace(/^\s+|\s+$/g, "") : "";
      if (!y) return;
      const N = window.speechSynthesis;
      if (!N || !ne) return;
      if (m) {
        if (G) return;
        const ue = Date.now(),
          Pe = N.pending && ue - ae >= 6e3;
        if (N.pending && !Pe) return;
        if (((ae = ue), !Pe)) {
          if (N.paused && typeof N.resume == "function")
            try {
              N.resume();
            } catch (Ve) {}
          N.speak(se(y));
          return;
        }
      }
      if (
        (G && (window.clearTimeout(G), (G = 0)),
        N.cancel(),
        N.paused && typeof N.resume == "function")
      )
        try {
          N.resume();
        } catch (ue) {}
      const ee = se(y);
      G = window.setTimeout(function () {
        G = 0;
        try {
          if (C) return;
          N.speak(ee);
        } catch (ue) {}
      }, 60);
    } catch (y) {}
  }
  re();
  function Y() {
    return r;
  }
  function he() {
    return s;
  }
  function de(p) {
    if (!e || !n) return;
    const m = e.currentTime,
      y = C ? 0 : Rt;
    try {
      (n.gain.cancelScheduledValues(m),
        n.gain.setValueAtTime(Qt(n, C ? 0 : Rt), m),
        n.gain.linearRampToValueAtTime(y, m + p));
    } catch (N) {}
  }
  function me() {
    if (e && n && r && s && c) return !0;
    try {
      if (!t) {
        const p = qr();
        if (!p) return ((g = !1), !1);
        e = new p();
      }
      ((n = e.createGain()),
        n.gain.setValueAtTime(C ? 0 : Rt, e.currentTime),
        (r = e.createGain()),
        r.gain.setValueAtTime(Mr, e.currentTime),
        (s = e.createGain()),
        s.gain.setValueAtTime(it, e.currentTime));
      try {
        ((i = e.createDynamicsCompressor()),
          i.threshold.setValueAtTime(-16, e.currentTime),
          i.knee.setValueAtTime(12, e.currentTime),
          i.ratio.setValueAtTime(6, e.currentTime),
          i.attack.setValueAtTime(0.004, e.currentTime),
          i.release.setValueAtTime(0.18, e.currentTime),
          r.connect(n),
          s.connect(n),
          n.connect(i),
          i.connect(e.destination));
      } catch (p) {
        ((i = null), r.connect(n), s.connect(n), n.connect(e.destination));
      }
      return ((c = Zr(e)), (f = Kt(6)), (w = Kt(14)), !0);
    } catch (p) {
      return (
        (g = !1),
        (e = null),
        (n = null),
        (r = null),
        (s = null),
        (i = null),
        (c = null),
        !1
      );
    }
  }
  function be() {
    if (e)
      try {
        if (e.state === "suspended" && e.resume) {
          const p = e.resume();
          p && typeof p.then == "function" && p.then(ye, ye);
        }
      } catch (p) {}
  }
  function Ie() {
    for (let p = 0; p < _.length; p++) {
      const m = _[p];
      for (let y = 0; y < m.sources.length; y++)
        try {
          m.sources[y].stop();
        } catch (N) {}
      for (let y = 0; y < m.nodes.length; y++)
        try {
          m.nodes[y].disconnect();
        } catch (N) {}
    }
    _.length = 0;
  }
  function Ae(p) {
    I += 1;
    const m = I;
    if (((B = !1), P && (window.clearInterval(P), (P = 0)), !e || !s)) return;
    const y = e.currentTime;
    try {
      (s.gain.cancelScheduledValues(y),
        s.gain.setValueAtTime(Math.max(1e-4, Qt(s, it)), y),
        s.gain.linearRampToValueAtTime(1e-4, y + p));
    } catch (N) {}
    window.setTimeout(
      function () {
        if (m === I && (Ie(), !(!e || !s)))
          try {
            (s.gain.cancelScheduledValues(e.currentTime),
              s.gain.setValueAtTime(it, e.currentTime));
          } catch (N) {}
      },
      p * 1e3 + 40,
    );
  }
  function Ee(p, m) {
    (_.push(p), p.done(m), _.length > 80 && _.splice(0, _.length - 40));
  }
  function Re(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = he();
    (te(
      e,
      y,
      {
        type: "sine",
        freq: 92,
        freqEnd: 48,
        t: p,
        dur: 0.12,
        peak: 0.62,
        attack: 0.003,
        filter: { type: "lowpass", freq: 220 },
      },
      m,
    ),
      xe(
        e,
        y,
        c,
        {
          t: p,
          dur: 0.03,
          peak: 0.12,
          attack: 0.001,
          filter: { type: "highpass", freq: 400, Q: 0.7 },
        },
        m,
      ),
      Ee(m, p + 0.16));
  }
  function oe(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = he();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.09,
        peak: 0.22,
        attack: 0.002,
        filter: { type: "bandpass", freq: 1800, Q: 0.9 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 185,
          freqEnd: 120,
          t: p,
          dur: 0.05,
          peak: 0.1,
          attack: 0.002,
        },
        m,
      ),
      Ee(m, p + 0.12));
  }
  function F(p, m) {
    if (!e || !c) return;
    const y = ge(e);
    (xe(
      e,
      he(),
      c,
      {
        t: p,
        dur: m ? 0.035 : 0.025,
        peak: m ? 0.035 : 0.02,
        attack: 0.001,
        filter: { type: "highpass", freq: 5500, Q: 0.6 },
      },
      y,
    ),
      Ee(y, p + 0.05));
  }
  function H(p, m) {
    if (!e) return;
    const y = ge(e);
    (te(
      e,
      he(),
      {
        type: "sawtooth",
        freq: m,
        t: p,
        dur: 0.088,
        peak: 0.2,
        attack: 0.008,
        release: 0.05,
        filter: { type: "lowpass", freq: 380, Q: 0.8 },
      },
      y,
    ),
      Ee(y, p + 0.12));
  }
  function X(p, m) {
    if (!e) return;
    const y = ge(e),
      N = he();
    for (let ee = 0; ee < m.length; ee++)
      te(
        e,
        N,
        {
          type: "sawtooth",
          freq: m[ee],
          t: p,
          dur: 0.14,
          peak: 0.07,
          attack: 0.006,
          filter: { type: "lowpass", freq: 900, Q: 0.7 },
        },
        y,
      );
    Ee(y, p + 0.18);
  }
  const fe = [
    110, 110, 130.81, 110, 164.81, 130.81, 110, 98, 87.31, 87.31, 110, 87.31,
    130.81, 110, 87.31, 98, 73.42, 73.42, 87.31, 73.42, 110, 87.31, 73.42,
    82.41, 82.41, 82.41, 98, 82.41, 123.47, 98, 82.41, 82.41,
  ];
  function o(p, m) {
    const y = p % It,
      N = Math.floor(p / It) % zn;
    if (
      (y % 4 === 0 && Re(m),
      (y === 4 || y === 12) && oe(m),
      y % 2 === 0 && F(m, y % 4 === 0),
      y % 2 === 0)
    ) {
      const ee = N * 8 + (y >> 1);
      H(m, fe[ee]);
    }
    y === 0 &&
      (N === 0 || N === 2) &&
      (N === 0 ? X(m, [220, 261.63, 329.63]) : X(m, [146.83, 174.61, 220]));
  }
  function l() {
    if (!e || !B) return;
    const p = e.currentTime + Dr;
    for (; D < p;) (o(W, D), (D += zr), (W = (W + 1) % Nr));
  }
  function u() {
    if (!(!e || !s || !v || !S || !E) && !B) {
      ((I += 1), Ie(), (B = !0));
      try {
        const p = e.currentTime;
        (s.gain.cancelScheduledValues(p), s.gain.setValueAtTime(it, p));
      } catch (p) {}
      ((D = e.currentTime + 0.05),
        (W = 0),
        l(),
        (P = window.setInterval(function () {
          try {
            l();
          } catch (p) {}
        }, Br)));
    }
  }
  function R(p) {
    e &&
      te(e, Y(), {
        type: "square",
        freq: 720,
        t: p,
        dur: 0.05,
        peak: 0.18,
        attack: 0.002,
        filter: { type: "lowpass", freq: 1800 },
      });
  }
  function k(p) {
    if (!e) return;
    const m = ge(e);
    (te(
      e,
      Y(),
      {
        type: "square",
        freq: 980,
        t: p,
        dur: 0.055,
        peak: 0.16,
        attack: 0.002,
        filter: { type: "lowpass", freq: 2400 },
      },
      m,
    ),
      te(
        e,
        Y(),
        {
          type: "triangle",
          freq: 1470,
          t: p,
          dur: 0.04,
          peak: 0.08,
          attack: 0.002,
        },
        m,
      ),
      Te(m, p + 0.07));
  }
  function b(p) {
    if (!e) return;
    const m = ge(e),
      y = Y();
    (te(
      e,
      y,
      {
        type: "triangle",
        freq: 659.25,
        t: p,
        dur: 0.1,
        peak: 0.22,
        attack: 0.006,
        filter: { type: "lowpass", freq: 3200 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "triangle",
          freq: 987.77,
          t: p + 0.07,
          dur: 0.14,
          peak: 0.2,
          attack: 0.006,
          filter: { type: "lowpass", freq: 3400 },
        },
        m,
      ),
      Te(m, p + 0.22));
  }
  function A(p) {
    e &&
      te(e, Y(), {
        type: "sawtooth",
        freq: 220,
        freqEnd: 110,
        t: p,
        dur: 0.35,
        peak: 0.28,
        attack: 0.012,
        filter: { type: "lowpass", freq: 420, Q: 0.8 },
      });
  }
  function T(p) {
    if (!e) return;
    const m = ge(e),
      y = Y();
    (te(
      e,
      y,
      {
        type: "square",
        freq: 164.81,
        t: p,
        dur: 0.09,
        peak: 0.2,
        attack: 0.006,
        filter: { type: "lowpass", freq: 700 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "square",
          freq: 146.83,
          t: p + 0.14,
          dur: 0.1,
          peak: 0.2,
          attack: 0.006,
          filter: { type: "lowpass", freq: 700 },
        },
        m,
      ),
      Te(m, p + 0.26));
  }
  function Q(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.09,
        peak: 0.28,
        attack: 0.002,
        filter: { type: "bandpass", freq: 1200, Q: 1.4 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 120,
          freqEnd: 50,
          t: p,
          dur: 0.2,
          peak: 0.5,
          attack: 0.004,
          filter: { type: "lowpass", freq: 280 },
        },
        m,
      ),
      Te(m, p + 0.22));
  }
  function Z(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.16,
        peak: 0.32,
        attack: 0.002,
        filter: { type: "bandpass", freq: 1100, Q: 1.2 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 120,
          freqEnd: 48,
          t: p,
          dur: 0.22,
          peak: 0.52,
          attack: 0.004,
          filter: { type: "lowpass", freq: 260 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 68,
          freqEnd: 32,
          t: p,
          dur: 0.28,
          peak: 0.38,
          attack: 0.006,
          filter: { type: "lowpass", freq: 180 },
        },
        m,
      ),
      Te(m, p + 0.3));
  }
  function V(p) {
    if (!e || !c || !f) return;
    const m = ge(e),
      y = Y();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.18,
        peak: 0.3,
        attack: 0.002,
        filter: { type: "bandpass", freq: 1100, Q: 1.1 },
      },
      m,
    ),
      xe(
        e,
        y,
        c,
        {
          t: p,
          dur: 0.16,
          peak: 0.26,
          attack: 0.002,
          distort: f,
          filter: { type: "lowpass", freq: 1800, freqEnd: 700 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 120,
          freqEnd: 46,
          t: p,
          dur: 0.24,
          peak: 0.5,
          attack: 0.004,
          filter: { type: "lowpass", freq: 260 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 62,
          freqEnd: 30,
          t: p,
          dur: 0.3,
          peak: 0.4,
          attack: 0.006,
          filter: { type: "lowpass", freq: 170 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "triangle",
          freq: 2400,
          t: p + 0.01,
          dur: 0.04,
          peak: 0.07,
          attack: 0.001,
        },
        m,
      ),
      Te(m, p + 0.34));
  }
  function O(p) {
    if (!e) return;
    const m = ge(e),
      y = Y(),
      N = [523.25, 659.25, 783.99, 1046.5];
    for (let ee = 0; ee < N.length; ee++) {
      const ue = p + ee * 0.11;
      (te(
        e,
        y,
        {
          type: "sine",
          freq: N[ee],
          t: ue,
          dur: 0.16,
          peak: 0.16,
          attack: 0.008,
          filter: { type: "lowpass", freq: 2800 },
        },
        m,
      ),
        te(
          e,
          y,
          {
            type: "triangle",
            freq: N[ee],
            t: ue,
            dur: 0.14,
            peak: 0.09,
            attack: 0.008,
          },
          m,
        ));
    }
    Te(m, p + 0.5);
  }
  function K(p) {
    if (!e) return;
    const m = ge(e),
      y = Y(),
      N = [647, 891, 1213, 1789],
      ee = [0.16, 0.13, 0.09, 0.06];
    for (let ue = 0; ue < N.length; ue++)
      te(
        e,
        y,
        {
          type: "sine",
          freq: N[ue],
          t: p,
          dur: 0.22,
          peak: ee[ue],
          attack: 0.002,
          release: 0.18,
        },
        m,
      );
    (c &&
      xe(
        e,
        y,
        c,
        {
          t: p,
          dur: 0.04,
          peak: 0.1,
          attack: 0.001,
          filter: { type: "bandpass", freq: 2200, Q: 4 },
        },
        m,
      ),
      Te(m, p + 0.25));
  }
  function j(p) {
    if (!e) return;
    const m = ge(e),
      y = Y();
    (te(
      e,
      y,
      {
        type: "sawtooth",
        freq: 140,
        freqEnd: 380,
        t: p,
        dur: 0.32,
        peak: 0.2,
        attack: 0.04,
        filter: { type: "lowpass", freq: 700, freqEnd: 1600, Q: 0.9 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 1568,
          t: p + 0.3,
          dur: 0.12,
          peak: 0.16,
          attack: 0.004,
          filter: { type: "lowpass", freq: 3200 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "triangle",
          freq: 3136,
          t: p + 0.3,
          dur: 0.08,
          peak: 0.04,
          attack: 0.003,
        },
        m,
      ),
      Te(m, p + 0.42));
  }
  /** COUNTER 破招：短促高频撞击 + 低频一记重锤，比 hit3 更"脆"更"硬"。 */
  function ctr(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e, y, c,
      { t: p, dur: 0.05, peak: 0.34, attack: 0.001, filter: { type: "bandpass", freq: 2600, Q: 3.2 } },
      m,
    ),
      te(
        e, y,
        { type: "square", freq: 1400, freqEnd: 420, t: p, dur: 0.09, peak: 0.22, attack: 0.001, filter: { type: "lowpass", freq: 3200 } },
        m,
      ),
      te(
        e, y,
        { type: "sine", freq: 150, freqEnd: 46, t: p + 0.03, dur: 0.18, peak: 0.42, attack: 0.004, filter: { type: "lowpass", freq: 260 } },
        m,
      ),
      Te(m, p + 0.22));
  }
  /** CLASH 拼刀：两记金属碰撞声叠在一起，带一点火花高频。 */
  function clh(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e, y, c,
      { t: p, dur: 0.07, peak: 0.3, attack: 0.001, filter: { type: "bandpass", freq: 3200, Q: 4.5 } },
      m,
    ),
      xe(
        e, y, c,
        { t: p + 0.015, dur: 0.06, peak: 0.24, attack: 0.001, filter: { type: "bandpass", freq: 2100, Q: 5 } },
        m,
      ),
      te(
        e, y,
        { type: "triangle", freq: 2800, t: p, dur: 0.05, peak: 0.1, attack: 0.001 },
        m,
      ),
      te(
        e, y,
        { type: "sine", freq: 95, freqEnd: 40, t: p + 0.01, dur: 0.22, peak: 0.4, attack: 0.004, filter: { type: "lowpass", freq: 240 } },
        m,
      ),
      Te(m, p + 0.26));
  }
  /** JUST GUARD 弹反：清脆的"叮"一声，像挡刀后立刻弹开。 */
  function jgd(p) {
    if (!e) return;
    const m = ge(e),
      y = Y();
    (te(
      e, y,
      { type: "triangle", freq: 1760, t: p, dur: 0.1, peak: 0.26, attack: 0.002, filter: { type: "lowpass", freq: 3600 } },
      m,
    ),
      te(
        e, y,
        { type: "sine", freq: 2637, t: p + 0.02, dur: 0.14, peak: 0.14, attack: 0.002 },
        m,
      ),
      te(
        e, y,
        { type: "square", freq: 220, freqEnd: 110, t: p, dur: 0.06, peak: 0.12, attack: 0.001, filter: { type: "lowpass", freq: 700 } },
        m,
      ),
      Te(m, p + 0.18));
  }
  /** 挑空出招（launcher）：上挑的呼啸声，频率快速上扬。 */
  function lau(p) {
    if (!e) return;
    const m = ge(e),
      y = Y();
    (te(
      e, y,
      { type: "sawtooth", freq: 180, freqEnd: 720, t: p, dur: 0.22, peak: 0.2, attack: 0.01, filter: { type: "lowpass", freq: 900, freqEnd: 2200, Q: 0.8 } },
      m,
    ),
      te(
        e, y,
        { type: "sine", freq: 520, freqEnd: 980, t: p + 0.04, dur: 0.16, peak: 0.12, attack: 0.004 },
        m,
      ),
      Te(m, p + 0.28));
  }
  function ie(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.85,
        peak: 0.22,
        attack: 0.05,
        release: 0.25,
        loop: !0,
        filter: { type: "bandpass", freq: 280, freqEnd: 2400, Q: 3.2 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 96,
          freqEnd: 40,
          t: p + 0.58,
          dur: 0.38,
          peak: 0.55,
          attack: 0.008,
          filter: { type: "lowpass", freq: 240 },
        },
        m,
      ),
      xe(
        e,
        y,
        c,
        {
          t: p + 0.58,
          dur: 0.14,
          peak: 0.22,
          attack: 0.003,
          filter: { type: "lowpass", freq: 900 },
        },
        m,
      ),
      Te(m, p + 1.02));
  }
  function pe(p) {
    if (!e || !c || !w) return;
    const m = ge(e),
      y = Y();
    (te(
      e,
      y,
      {
        type: "sine",
        freq: 80,
        freqEnd: 30,
        t: p,
        dur: 0.7,
        peak: 0.62,
        attack: 0.008,
        filter: { type: "lowpass", freq: 220 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 46,
          freqEnd: 22,
          t: p,
          dur: 0.55,
          peak: 0.35,
          attack: 0.01,
          filter: { type: "lowpass", freq: 120 },
        },
        m,
      ),
      xe(
        e,
        y,
        c,
        {
          t: p,
          dur: 0.9,
          peak: 0.38,
          attack: 0.004,
          release: 0.55,
          distort: w,
          filter: { type: "lowpass", freq: 1600, freqEnd: 380, Q: 0.7 },
        },
        m,
      ),
      xe(
        e,
        y,
        c,
        {
          t: p,
          dur: 0.35,
          peak: 0.2,
          attack: 0.002,
          filter: { type: "bandpass", freq: 900, Q: 0.8 },
        },
        m,
      ),
      Te(m, p + 0.95));
  }
  function Se(p) {
    e &&
      te(e, Y(), {
        type: "sine",
        freq: 659.25,
        t: p,
        dur: 0.1,
        peak: 0.22,
        attack: 0.004,
        filter: { type: "lowpass", freq: 2200 },
      });
  }
  function Be(p) {
    if (!e) return;
    const m = ge(e),
      y = Y();
    (te(
      e,
      y,
      {
        type: "triangle",
        freq: 1318.5,
        t: p,
        dur: 0.28,
        peak: 0.16,
        attack: 0.008,
        filter: { type: "lowpass", freq: 2400 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 659.25,
          t: p,
          dur: 0.3,
          peak: 0.14,
          attack: 0.01,
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 987.77,
          t: p,
          dur: 0.26,
          peak: 0.1,
          attack: 0.01,
        },
        m,
      ),
      Te(m, p + 0.32));
  }
  function d(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.03,
        peak: 0.08,
        attack: 0.001,
        filter: { type: "bandpass", freq: 980, Q: 7 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 1100,
          t: p,
          dur: 0.035,
          peak: 0.06,
          attack: 0.001,
        },
        m,
      ),
      Te(m, p + 0.05));
  }
  function L(p) {
    if (!e || !c) return;
    const m = ge(e),
      y = Y();
    (xe(
      e,
      y,
      c,
      {
        t: p,
        dur: 0.18,
        peak: 0.32,
        attack: 0.003,
        filter: { type: "lowpass", freq: 700, freqEnd: 220 },
      },
      m,
    ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 100,
          freqEnd: 38,
          t: p,
          dur: 0.4,
          peak: 0.55,
          attack: 0.008,
          filter: { type: "lowpass", freq: 220 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "sawtooth",
          freq: 196,
          freqEnd: 73,
          t: p + 0.12,
          dur: 1,
          peak: 0.22,
          attack: 0.04,
          filter: { type: "lowpass", freq: 420, freqEnd: 180 },
        },
        m,
      ),
      te(
        e,
        y,
        {
          type: "sine",
          freq: 58,
          freqEnd: 28,
          t: p + 0.35,
          dur: 0.7,
          peak: 0.28,
          attack: 0.02,
          filter: { type: "lowpass", freq: 140 },
        },
        m,
      ),
      Te(m, p + 1.22));
  }
  function U(p) {
    if (!e) return;
    const m = ge(e),
      y = Y(),
      N = function (ee, ue, Pe, Ve) {
        te(
          e,
          y,
          {
            type: "sawtooth",
            freq: ee,
            t: ue,
            dur: Pe,
            peak: Ve,
            attack: 0.02,
            filter: { type: "lowpass", freq: 1600, Q: 0.6 },
          },
          m,
        );
      };
    (N(261.63, p + 0, 0.24, 0.14),
      N(329.63, p + 0, 0.24, 0.12),
      N(392, p + 0, 0.24, 0.1),
      N(329.63, p + 0.26, 0.22, 0.13),
      N(392, p + 0.26, 0.22, 0.12),
      N(523.25, p + 0.26, 0.22, 0.12),
      N(392, p + 0.5, 0.24, 0.12),
      N(523.25, p + 0.5, 0.24, 0.13),
      N(659.25, p + 0.5, 0.24, 0.11),
      N(523.25, p + 0.78, 0.55, 0.14),
      N(659.25, p + 0.78, 0.55, 0.12),
      N(783.99, p + 0.78, 0.55, 0.1),
      N(261.63, p + 1.28, 0.7, 0.12),
      N(392, p + 1.28, 0.7, 0.11),
      N(523.25, p + 1.28, 0.7, 0.13),
      N(659.25, p + 1.28, 0.7, 0.09),
      Te(m, p + 2.02));
  }
  const M = {
    tap: R,
    select: k,
    correct: b,
    wrong: A,
    timeout: T,
    hit1: Q,
    hit2: Z,
    hit3: V,
    heal: O,
    guard: K,
    chargeReady: j,
    superStart: ie,
    superHit: pe,
    countdown: Se,
    fight: Be,
    tick: d,
    ko: L,
    victory: U,
    counter: ctr,
    clash: clh,
    justGuard: jgd,
    launcher: lau,
  };
  return {
    unlock: function () {
      if (g)
        try {
          if (!me()) return;
          (be(), (v = !0), de(0.001), E && S && u());
        } catch (p) {
          g = !1;
        }
    },
    play: function (p) {
      if (!(!g || !v || !e || !r || !c))
        try {
          e.state === "suspended" && be();
          const m =
              typeof performance != "undefined"
                ? performance.now()
                : Date.now(),
            y = x[p] || 0;
          if (m - y < xr) return;
          x[p] = m;
          const N = M[p];
          if (!N) return;
          N(e.currentTime + 0.006);
        } catch (m) {}
    },
    startBgm: function () {
      if (g) {
        E = !0;
        try {
          v && S && u();
        } catch (p) {}
      }
    },
    stopBgm: function () {
      E = !1;
      try {
        Ae(Vt);
      } catch (p) {}
    },
    setMuted: function (p) {
      C = !!p;
      try {
        de(Ir);
      } catch (m) {}
      C && z();
    },
    setBgmEnabled: function (p) {
      S = !!p;
      try {
        S ? E && v && u() : Ae(Vt);
      } catch (m) {}
    },
    canSpeak: q,
    speak: ce,
  };
}

  global.WA = global.WA || {};
  global.WA.createAudio = Kr;
})(window);
