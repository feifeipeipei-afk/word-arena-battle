/**
 * engine.js —— 对战规则引擎（纯逻辑，不碰 DOM）+ 电脑 AI
 * ------------------------------------------------------------------
 * 规则一览（数值可在设置里改）：
 *   血量       maxHp（默认 2000），先归零者输
 *   每题限时   timePerQuestion 秒（0 = 不限时），超时按答错处理
 *   连击伤害   damageLadder = [100, 150, 220]：连对第 1/2/3 题及以后
 *   答错惩罚   对手回血 wrongHeal（默认 100），自己连击清零
 *   大招       连对 superCharge（3）题憋满，手动释放，固定伤害 superDamage（300）
 *   护盾       shields（1）个：致命一击时锁 1 点血并消耗一面护盾
 *   反馈时长   feedbackMs（650ms）：答题后展示对错，再发下一题
 *
 * 新增战斗要素（罪恶装备式的格斗要素）：
 *   STAGGER 破绽   答错/超时后进入 staggerMs（1800ms）破绽状态，
 *                 这段时间被对手命中会触发 COUNTER。
 *   COUNTER 破招   攻击命中时若对方正处于破绽状态：伤害 ×counterMultiplier（1.5），
 *                 清除对方破绽，产生 counter 事件（供演出层播 COUNTER! + 定格）。
 *   CLASH   拼刀   双方在 clashWindowMs（220ms）内都答对且都要出拳：
 *                 比较本次伤害，大的一方获胜并把对方的攻击"弹开"
 *                 （败方伤害减半，不触发对方的 attack 事件），产生 clash 事件。
 *   JUST GUARD 弹反 本该被致命一击 "锁血" 的那一次，如果玩家是在限时的
 *                 最后 25% 内答对（反应够快/够冷静），升级为完美弹反：
 *                 完全免伤（不锁 1 点血、不消耗护盾）且立即反击一次固定伤害，
 *                 产生 justGuard 事件。
 *
 * 引擎只产出"事件"（question / correct / wrong / timeout / attack / guard /
 * justGuard / counter / clash / stagger / heal / charge / super / ko /
 * pause / resume），由战斗界面负责播动画。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var PLAYERS = ["p1", "p2"];

  function createPlayer(id, config) {
    return {
      id: id,
      hp: config.maxHp,
      maxHp: config.maxHp,
      combo: 0,
      maxCombo: 0,
      charge: 0,
      superReady: false,
      shields: config.shields,
      correct: 0,
      wrong: 0,
      timeouts: 0,
      damageDealt: 0,
      phase: "answering", // answering | feedback
      question: null,
      questionStartedAt: 0,
      feedbackUntil: 0,
      missedWords: [],
      recoveredWords: [],
      // --- 新增战斗要素状态 ---
      staggered: false,
      staggerUntil: 0,
      lastCorrectAt: -Infinity,
      lastAnswerSpanMs: 0, // 本次作答用时相对限时的占比用，CLASH/JUST GUARD 判定要用
      counterCount: 0,
      clashWins: 0,
      justGuards: 0,
    };
  }

  function plainWord(word) {
    return { en: word.en, zh: word.zh };
  }

  function markMissed(player, word) {
    var key = word.en.toLowerCase();
    for (var i = 0; i < player.missedWords.length; i++) {
      if (player.missedWords[i].en.toLowerCase() === key) return;
    }
    player.missedWords.push(plainWord(word));
  }

  /** 之前错过的词这次答对了 → 记入"后来答对了"。 */
  function markRecovered(player, word) {
    var key = word.en.toLowerCase();
    var wasMissed = false;
    var i;
    for (i = 0; i < player.missedWords.length; i++) {
      if (player.missedWords[i].en.toLowerCase() === key) {
        wasMissed = true;
        break;
      }
    }
    if (!wasMissed) return;
    for (i = 0; i < player.recoveredWords.length; i++) {
      if (player.recoveredWords[i].en.toLowerCase() === key) return;
    }
    player.recoveredWords.push(plainWord(word));
  }

  /** 又错了一次 → 从"后来答对了"里移除。 */
  function unmarkRecovered(player, word) {
    var key = word.en.toLowerCase();
    for (var i = 0; i < player.recoveredWords.length; i++) {
      if (player.recoveredWords[i].en.toLowerCase() === key) {
        player.recoveredWords.splice(i, 1);
        return;
      }
    }
  }

  function BattleEngine(words, config, rng) {
    this.qid = 1;
    this.lastNow = 0;
    this.pausedAt = 0;
    this.pausedTotal = 0;

    var problem = WA.validateWords(words);
    if (problem) throw new Error(problem);

    var cfg = WA.cloneConfig(config);
    // 新战斗要素数值：若配置里没写就用默认值，不影响旧存档/旧配置
    if (typeof cfg.staggerMs !== "number") cfg.staggerMs = 1800;
    if (typeof cfg.counterMultiplier !== "number") cfg.counterMultiplier = 1.5;
    if (typeof cfg.clashWindowMs !== "number") cfg.clashWindowMs = 220;
    if (typeof cfg.justGuardWindow !== "number") cfg.justGuardWindow = 0.25; // 限时剩余比例
    if (typeof cfg.justGuardDamage !== "number") cfg.justGuardDamage = 140;

    this.state = {
      status: "ready", // ready | fighting | paused | ko
      startedAt: 0,
      endedAt: null,
      winner: null,
      players: { p1: createPlayer("p1", cfg), p2: createPlayer("p2", cfg) },
      config: cfg,
    };
    this.decks = {
      p1: new WA.QuestionDeck(words, cfg.mode, rng, { retryWrong: cfg.retryWrong }),
      p2: new WA.QuestionDeck(words, cfg.mode, rng, { retryWrong: cfg.retryWrong }),
    };
    // 拼刀用：记录"刚答对、尚未真正结算攻击"的一方（极短窗口内的待处理攻击）
    this._pendingHit = null; // { player, damage, tier, at }
  }

  /** 开战：双方同时发第一题（后手尽量避开先手的词）。 */
  BattleEngine.prototype.start = function (now) {
    this.lastNow = now;
    if (this.state.status !== "ready") return [];
    this.state.status = "fighting";
    this.state.startedAt = now;
    var events = [{ type: "start" }];
    events.push(this.dealQuestion("p1", now, undefined));
    var avoid = this.state.players.p1.question
      ? this.state.players.p1.question.word.en
      : undefined;
    events.push(this.dealQuestion("p2", now, avoid));
    return events;
  };

  /** 玩家选了第 index 个选项。 */
  BattleEngine.prototype.answer = function (playerId, index, now) {
    this.lastNow = now;
    if (this.state.status !== "fighting") return [];
    var player = this.state.players[playerId];
    if (player.phase !== "answering") return [];
    if (index < 0 || index > 3) return [];
    var question = player.question;
    if (!question) return [];

    var events = [];
    if (index === question.answerIndex) {
      this.onCorrect(playerId, index, now, events);
    } else {
      this.onWrong(playerId, index, now, events);
    }
    player.phase = "feedback";
    player.feedbackUntil = now + this.state.config.feedbackMs;
    return events;
  };

  /** 释放大招：无视护盾，直接扣固定伤害。 */
  BattleEngine.prototype.releaseSuper = function (playerId, now) {
    this.lastNow = now;
    if (this.state.status !== "fighting") return [];
    var me = this.state.players[playerId];
    if (!me.superReady) return [];
    var target = this.state.players[WA.otherPlayer(playerId)];
    me.charge = 0;
    me.superReady = false;
    var before = target.hp;
    target.hp = Math.max(0, target.hp - this.state.config.superDamage);
    var damage = before - target.hp;
    me.damageDealt += damage;
    var events = [
      { type: "super", from: playerId, to: target.id, damage: damage, hpAfter: target.hp },
    ];
    if (target.hp <= 0) this.applyKo(playerId, now, events);
    return events;
  };

  /** 每帧调用：处理超时、反馈结束后的下一题、破绽状态到期。 */
  BattleEngine.prototype.update = function (now) {
    this.lastNow = now;
    if (this.state.status !== "fighting") return [];
    var events = [];
    var limit = this.state.config.timePerQuestion;
    for (var i = 0; i < PLAYERS.length && this.state.status === "fighting"; i++) {
      var id = PLAYERS[i];
      var player = this.state.players[id];
      if (
        player.phase === "answering" &&
        limit > 0 &&
        now - player.questionStartedAt >= limit * 1000
      ) {
        this.onTimeout(id, now, events);
      }
      if (player.phase === "feedback" && now >= player.feedbackUntil) {
        var rival = this.state.players[WA.otherPlayer(id)];
        var avoid = rival.question ? rival.question.word.en : undefined;
        events.push(this.dealQuestion(id, now, avoid));
      }
      // 破绽状态到期自动解除
      if (player.staggered && now >= player.staggerUntil) {
        player.staggered = false;
        events.push({ type: "stagger", player: id, on: false });
      }
    }
    return events;
  };

  BattleEngine.prototype.pause = function (now) {
    this.lastNow = now;
    if (this.state.status !== "fighting") return [];
    this.state.status = "paused";
    this.pausedAt = now;
    return [{ type: "pause" }];
  };

  /** 继续：把暂停时长补偿到各自的计时上。 */
  BattleEngine.prototype.resume = function (now) {
    this.lastNow = now;
    if (this.state.status !== "paused") return [];
    var paused = now - this.pausedAt;
    this.pausedTotal += paused;
    PLAYERS.forEach(function (id) {
      var p = this.state.players[id];
      p.questionStartedAt += paused;
      p.feedbackUntil += paused;
      if (p.staggered) p.staggerUntil += paused;
    }, this);
    this.state.status = "fighting";
    return [{ type: "resume" }];
  };

  /** 结算数据：胜负、用时、双方统计、错词与"后来答对了"的词。 */
  BattleEngine.prototype.summary = function () {
    var duration =
      (this.state.endedAt !== null ? this.state.endedAt : this.lastNow) -
      this.state.startedAt -
      this.pausedTotal;
    return {
      winner: this.state.winner,
      durationMs: duration < 0 ? 0 : duration,
      players: {
        p1: this.summarizePlayer(this.state.players.p1),
        p2: this.summarizePlayer(this.state.players.p2),
      },
    };
  };

  BattleEngine.prototype.summarizePlayer = function (p) {
    var answered = p.correct + p.wrong + p.timeouts;
    return {
      correct: p.correct,
      wrong: p.wrong,
      timeouts: p.timeouts,
      answered: answered,
      accuracy: answered === 0 ? 0 : p.correct / answered,
      maxCombo: p.maxCombo,
      damageDealt: p.damageDealt,
      hpLeft: p.hp,
      missedWords: p.missedWords.map(plainWord),
      recoveredWords: p.recoveredWords.map(plainWord),
      counterCount: p.counterCount,
      clashWins: p.clashWins,
      justGuards: p.justGuards,
    };
  };

  BattleEngine.prototype.dealQuestion = function (playerId, now, avoidEn) {
    var player = this.state.players[playerId];
    var question = this.decks[playerId].next(avoidEn, this.qid);
    this.qid += 1;
    player.question = question;
    player.phase = "answering";
    player.questionStartedAt = now;
    return { type: "question", player: playerId, question: question };
  };

  BattleEngine.prototype.onCorrect = function (playerId, chosen, now, events) {
    var me = this.state.players[playerId];
    var rival = this.state.players[WA.otherPlayer(playerId)];
    var word = me.question.word;
    var cfg = this.state.config;

    this.decks[playerId].report(word.en, true);
    markRecovered(me, word);
    me.combo += 1;
    if (me.combo > me.maxCombo) me.maxCombo = me.combo;
    me.correct += 1;

    var ladder = cfg.damageLadder;
    var ladderIdx = Math.min(me.combo, ladder.length) - 1;
    var damage = ladder[ladderIdx < 0 ? 0 : ladderIdx];
    var tier = Math.min(me.combo, 3); // 1 / 2 / 3 决定特效强度

    // 本次作答用时（毫秒），JUST GUARD 判定要用；CLASH 判定用下面的时间戳。
    me.lastAnswerSpanMs = now - me.questionStartedAt;

    events.push({ type: "correct", player: playerId, chosen: chosen, combo: me.combo, tier: tier });

    // ---------- CLASH 拼刀判定：对手是否刚好也在拼刀窗口内答对了 ----------
    // 双方的攻击各自正常结算（事件引擎不做"撤销已发生的伤害"），
    // CLASH 只追加演出与奖励：伤害更高的一方视为"拼刀赢家"，
    // 额外获得一点真实伤害加成；输家本次伤害打八折（当场扣回去，不影响已播的命中）。
    var pending = this._pendingHit;
    var isClash = pending && pending.player === rival.id && now - pending.at <= cfg.clashWindowMs;
    this._pendingHit = { player: playerId, damage: damage, tier: tier, at: now };

    if (isClash) {
      this.resolveClash(playerId, rival.id, damage, pending.damage, tier, now, events);
      me.charge = Math.min(me.charge + 1, cfg.superCharge);
      if (me.charge >= cfg.superCharge) me.superReady = true;
      events.push({ type: "charge", player: playerId, charge: me.charge, ready: me.superReady });
      return;
    }

    // ---------- COUNTER 破招判定：目标是否处于破绽状态 ----------
    if (rival.staggered) {
      rival.staggered = false;
      events.push({ type: "stagger", player: rival.id, on: false });
      var counterDamage = Math.round(damage * cfg.counterMultiplier);
      me.counterCount += 1;
      this.applyAttack(playerId, rival, counterDamage, tier, events, { counter: true });
      events.push({ type: "counter", attacker: playerId, victim: rival.id, damage: counterDamage });
    } else {
      this.applyAttack(playerId, rival, damage, tier, events, {});
    }

    me.charge = Math.min(me.charge + 1, cfg.superCharge);
    if (me.charge >= cfg.superCharge) me.superReady = true;
    events.push({ type: "charge", player: playerId, charge: me.charge, ready: me.superReady });

    if (rival.hp <= 0) this.applyKo(playerId, now, events);
  };

  /**
   * 拼刀结算：双方几乎同时出拳对撞。伤害更高的一方是赢家：
   * 赢家这次改吃一份"拼刀加成伤害"（固定值，制造爽感），输家这次的伤害打八折。
   * 两人的攻击仍各自命中对方（不回滚已发生的事），只是在伤害数字上做加成/削减。
   */
  BattleEngine.prototype.resolveClash = function (aId, bId, aDamage, bDamage, tier, now, events) {
    var a = this.state.players[aId];
    var b = this.state.players[bId];
    var cfg = this.state.config;
    var winnerId = aDamage >= bDamage ? aId : bId;
    var loserId = winnerId === aId ? bId : aId;
    var winner = this.state.players[winnerId];
    var loser = this.state.players[loserId];
    var winDamage = (winnerId === aId ? aDamage : bDamage) + cfg.justGuardDamage;
    var loseDamage = Math.round((winnerId === aId ? bDamage : aDamage) * 0.8);

    winner.clashWins += 1;
    events.push({
      type: "clash",
      winner: winnerId,
      loser: loserId,
      winnerDamage: winDamage,
      loserDamage: loseDamage,
    });
    this.applyAttack(winnerId, loser, winDamage, tier, events, { clash: true });
    this.applyAttack(loserId, winner, loseDamage, 1, events, { clash: true });
    if (loser.hp <= 0) this.applyKo(winnerId, now, events);
    else if (winner.hp <= 0) this.applyKo(loserId, now, events);
  };

  /**
   * 结算一次普通攻击；致命时若对方有护盾，锁血 1 点并消耗一面护盾——
   * 除非这次命中满足 JUST GUARD（限时最后一段内答对，视为精准防反）：
   * 那样完全免伤、不消耗护盾，并立即反击一次。
   */
  BattleEngine.prototype.applyAttack = function (attackerId, target, damage, tier, events, opts) {
    opts = opts || {};
    var attacker = this.state.players[attackerId];
    var cfg = this.state.config;
    var wouldBeFatal = target.hp - damage <= 0;

    if (wouldBeFatal && target.shields > 0) {
      var limitMs = cfg.timePerQuestion > 0 ? cfg.timePerQuestion * 1000 : 0;
      var spanRatio = limitMs > 0 && target.lastAnswerSpanMs > 0
        ? target.lastAnswerSpanMs / limitMs
        : 1; // 不限时场景下不触发 JUST GUARD，走普通护盾锁血
      var justGuardHit = !opts.clash && !opts.counter && spanRatio >= (1 - cfg.justGuardWindow) && spanRatio <= 1;

      if (justGuardHit) {
        // 完美弹反：不掉血、不耗护盾，立即反击一次
        target.justGuards += 1;
        events.push({
          type: "justGuard",
          player: target.id,
          from: attackerId,
          hpAfter: target.hp,
        });
        var before = attacker.hp;
        attacker.hp = Math.max(0, attacker.hp - cfg.justGuardDamage);
        var dealt = before - attacker.hp;
        target.damageDealt += dealt;
        events.push({
          type: "attack",
          from: target.id,
          to: attackerId,
          damage: dealt,
          tier: 2,
          hpAfter: attacker.hp,
          justGuard: true,
        });
        if (attacker.hp <= 0) this.applyKo(target.id, this.lastNow, events);
        return;
      }

      var dealt2 = target.hp - 1;
      target.hp = 1;
      target.shields -= 1;
      attacker.damageDealt += dealt2;
      events.push({
        type: "attack",
        from: attackerId,
        to: target.id,
        damage: dealt2,
        tier: tier,
        hpAfter: 1,
      });
      events.push({
        type: "guard",
        player: target.id,
        from: attackerId,
        hpAfter: 1,
        shieldsLeft: target.shields,
      });
      return;
    }
    var before2 = target.hp;
    target.hp = Math.max(0, target.hp - damage);
    var real = before2 - target.hp;
    attacker.damageDealt += real;
    events.push({
      type: "attack",
      from: attackerId,
      to: target.id,
      damage: real,
      tier: tier,
      hpAfter: target.hp,
      counter: !!opts.counter,
      clash: !!opts.clash,
    });
  };

  BattleEngine.prototype.onWrong = function (playerId, chosen, now, events) {
    var me = this.state.players[playerId];
    var word = me.question.word;
    this.decks[playerId].report(word.en, false);
    me.combo = 0;
    me.wrong += 1;
    markMissed(me, word);
    unmarkRecovered(me, word);
    events.push({
      type: "wrong",
      player: playerId,
      chosen: chosen,
      answerIndex: me.question.answerIndex,
    });
    this.enterStagger(me, now, events);
    this.healOpponent(playerId, events);
  };

  BattleEngine.prototype.onTimeout = function (playerId, now, events) {
    var me = this.state.players[playerId];
    var question = me.question;
    me.combo = 0;
    me.timeouts += 1;
    if (question) {
      this.decks[playerId].report(question.word.en, false);
      markMissed(me, question.word);
      unmarkRecovered(me, question.word);
    }
    events.push({
      type: "timeout",
      player: playerId,
      answerIndex: question ? question.answerIndex : 0,
    });
    this.enterStagger(me, now, events);
    this.healOpponent(playerId, events);
    me.phase = "feedback";
    me.feedbackUntil = now + this.state.config.feedbackMs;
  };

  /** 进入破绽状态：答错/超时后的短暂空窗，期间被命中会触发 COUNTER。 */
  BattleEngine.prototype.enterStagger = function (player, now, events) {
    player.staggered = true;
    player.staggerUntil = now + this.state.config.staggerMs;
    events.push({ type: "stagger", player: player.id, on: true });
  };

  /** 答错 / 超时 → 对手回血（不超过上限）。 */
  BattleEngine.prototype.healOpponent = function (playerId, events) {
    var rival = this.state.players[WA.otherPlayer(playerId)];
    var amount = Math.min(this.state.config.wrongHeal, rival.maxHp - rival.hp);
    if (amount > 0) {
      rival.hp += amount;
      events.push({ type: "heal", player: rival.id, amount: amount, hpAfter: rival.hp });
    }
  };

  BattleEngine.prototype.applyKo = function (winnerId, now, events) {
    if (this.state.status === "ko") return;
    this.state.status = "ko";
    this.state.endedAt = now;
    this.state.winner = winnerId;
    events.push({ type: "ko", winner: winnerId, loser: WA.otherPlayer(winnerId) });
  };

  function createBattle(words, config, rng) {
    return new BattleEngine(words, config, rng);
  }

  /* ============================================================
   * 电脑 AI
   * ============================================================ */

  function normalizeProfile(profile) {
    var minMs = profile.minMs;
    var maxMs = profile.maxMs;
    if (minMs > maxMs) {
      var t = minMs;
      minMs = maxMs;
      maxMs = t;
    }
    if (minMs < 0) minMs = 0;
    if (maxMs < 0) maxMs = 0;
    var accuracy = profile.accuracy;
    if (accuracy < 0) accuracy = 0;
    if (accuracy > 1) accuracy = 1;
    var superDelayMs = profile.superDelayMs;
    if (superDelayMs < 0) superDelayMs = 0;
    return { accuracy: accuracy, minMs: minMs, maxMs: maxMs, superDelayMs: superDelayMs };
  }

  /** 从"非正确项"里随机挑一个作为错误答案。 */
  function pickWrongIndex(answerIndex, rng) {
    var nth = Math.floor(rng() * 3);
    if (nth < 0) nth = 0;
    if (nth > 2) nth = 2;
    var seen = 0;
    for (var i = 0; i < 4; i++) {
      if (i === answerIndex) continue;
      if (seen === nth) return i;
      seen += 1;
    }
    return answerIndex === 0 ? 1 : 0;
  }

  /**
   * 电脑对手：按 profile 的准确率与耗时作答；
   * 大招憋满后延迟 superDelayMs 释放。
   */
  function createBot(profile, seed) {
    var rng = WA.makeRng(seed);
    var p = normalizeProfile(profile);
    var currentQid = null;
    var answerAt = null;
    var chosen = null;
    var superCountdown = null;
    var lastTick = null;

    function planQuestion(question) {
      currentQid = question.id;
      var span = p.maxMs - p.minMs;
      answerAt = span <= 0 ? p.minMs : p.minMs + Math.floor(rng() * (span + 1));
      chosen =
        rng() < p.accuracy ? question.answerIndex : pickWrongIndex(question.answerIndex, rng);
    }

    return {
      /** 每帧调用，返回这一帧产生的事件。 */
      update: function (engine, now) {
        var state = engine.state;
        if (state.status !== "fighting") {
          lastTick = now;
          return [];
        }
        var delta = lastTick === null ? 0 : now - lastTick;
        if (delta < 0 || delta > 1000) delta = 0; // 切后台回来：不要一下子把计时跑完
        lastTick = now;

        var events = [];
        var botPlayer = state.players.p2;
        if (botPlayer.phase === "answering" && botPlayer.question) {
          if (currentQid !== botPlayer.question.id) planQuestion(botPlayer.question);
          if (
            answerAt !== null &&
            chosen !== null &&
            now >= botPlayer.questionStartedAt + answerAt
          ) {
            var produced = engine.answer("p2", chosen, now);
            answerAt = null;
            chosen = null;
            for (var i = 0; i < produced.length; i++) events.push(produced[i]);
          }
        }
        if (engine.state.status !== "fighting") return events;

        if (engine.state.players.p2.superReady) {
          if (superCountdown === null) superCountdown = p.superDelayMs;
          else superCountdown -= delta;
          if (superCountdown <= 0) {
            var superEvents = engine.releaseSuper("p2", now);
            superCountdown = null;
            for (var j = 0; j < superEvents.length; j++) events.push(superEvents[j]);
          }
        } else {
          superCountdown = null;
        }
        return events;
      },
    };
  }

  WA.createBattle = createBattle;
  WA.createBot = createBot;
})(window);
