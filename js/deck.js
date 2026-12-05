/**
 * deck.js —— 出题器
 * ------------------------------------------------------------------
 * 每位玩家各有一副"牌堆"：词表洗乱后依次发题；答错的词会在 2~4 题之后
 * 重新出现（错词回炉），直到答对为止（每词最多回炉 2 次）。
 *
 * 四种题型：
 *   en2zh   看英文选中文
 *   zh2en   看中文选英文
 *   en2pic  看英文选图片
 *   pic2en  看图片选英文
 */
(function (global) {
  "use strict";

  var WA = global.WA;

  /** 文字比较：英文不区分大小写，中文区分。 */
  function sameText(a, b, ignoreCase) {
    return ignoreCase ? a.toLowerCase() === b.toLowerCase() : a === b;
  }

  function QuestionDeck(words, mode, rng, opts) {
    this.queue = [];
    this.lastEn = null;
    this.pending = []; // 等待回炉的错词：{ word, skip }
    this.retryDealt = {}; // 每个词已经回炉过几次

    var problem = WA.validateWords(words);
    if (problem) throw new Error(problem);

    this.words = words.slice();
    this.mode = mode;
    this.rng = rng || Math.random;
    this.retryWrong = !opts || opts.retryWrong !== false;

    // 看图模式：至少要有 4 个不同的配图，否则整副牌都退化成"看英文选中文"
    this.picsReady = false;
    if (mode === "picture") {
      var seen = {};
      var count = 0;
      for (var i = 0; i < this.words.length; i++) {
        var key = WA.picKeyOf(this.words[i]);
        if (key && !seen[key]) {
          seen[key] = true;
          count += 1;
        }
      }
      this.picsReady = count >= 4;
    }
    this.refill();
  }

  /** 发一道题。avoidEn：尽量避开对方正在答的那个词。 */
  QuestionDeck.prototype.next = function (avoidEn, id) {
    var picked = this.takeNext(avoidEn);
    var word = picked.word;
    var mode = this.chooseMode(word);
    var built = this.pickOptions(word, mode);
    var question = {
      id: id,
      mode: mode,
      prompt: mode === "en2zh" || mode === "en2pic" ? word.en : word.zh,
      options: built.options,
      answerIndex: built.answerIndex,
      word: word,
    };
    if (picked.retry) question.retry = true;
    if (built.promptPic) question.promptPic = built.promptPic;
    if (built.optionPics) question.optionPics = built.optionPics;
    return question;
  };

  /** 反馈答题结果：答对则从回炉队列移除，答错则排队回炉。 */
  QuestionDeck.prototype.report = function (en, correct) {
    if (!this.retryWrong) return;
    var key = en.toLowerCase();
    if (correct) {
      this.removePending(key);
      return;
    }
    if (this.isPending(key) || (this.retryDealt[key] || 0) >= 2) return;
    var word = this.findWord(key);
    if (!word) return;
    var skip = Math.floor(this.rng() * 3) + 2; // 隔 2~4 题再出现
    if (skip < 2) skip = 2;
    if (skip > 4) skip = 4;
    this.pending.push({ word: word, skip: skip });
  };

  QuestionDeck.prototype.chooseMode = function (word) {
    if (this.mode === "en2zh" || this.mode === "zh2en") return this.mode;
    if (this.mode === "mixed") return this.rng() < 0.5 ? "en2zh" : "zh2en";
    if (!this.picsReady || !WA.picKeyOf(word)) return "en2zh";
    return this.rng() < 0.5 ? "en2pic" : "pic2en";
  };

  /** 重新洗一副牌堆，并保证第一张不是上一轮的最后一张。 */
  QuestionDeck.prototype.refill = function () {
    var deck = WA.shuffle(this.words, this.rng);
    if (this.lastEn && deck.length > 1 && deck[0].en === this.lastEn) {
      for (var i = 1; i < deck.length; i++) {
        if (deck[i].en !== this.lastEn) {
          var tmp = deck[0];
          deck[0] = deck[i];
          deck[i] = tmp;
          break;
        }
      }
    }
    this.queue = deck;
  };

  QuestionDeck.prototype.hasOtherEn = function (en) {
    for (var i = 0; i < this.words.length; i++) {
      if (this.words[i].en !== en) return true;
    }
    return false;
  };

  QuestionDeck.prototype.pendingKeySet = function () {
    var set = {};
    for (var i = 0; i < this.pending.length; i++) {
      set[this.pending[i].word.en.toLowerCase()] = true;
    }
    return set;
  };

  /** 从牌堆取一张：优先避开 avoidEn 和正在排队的回炉词。 */
  QuestionDeck.prototype.takeFromQueue = function (avoidEn) {
    if (this.queue.length === 0) return null;
    var queue = this.queue;
    var pendingKeys = this.pendingKeySet();
    var avoid = avoidEn && this.hasOtherEn(avoidEn) ? avoidEn : undefined;
    var scan = function (skipPending) {
      for (var i = 0; i < queue.length; i++) {
        var w = queue[i];
        if (avoid && w.en === avoid) continue;
        if (skipPending && pendingKeys[w.en.toLowerCase()]) continue;
        return queue.splice(i, 1)[0];
      }
      return null;
    };
    return scan(true) || scan(false);
  };

  QuestionDeck.prototype.firstDue = function () {
    for (var i = 0; i < this.pending.length; i++) {
      if (this.pending[i].skip <= 0) return i;
    }
    return -1;
  };

  QuestionDeck.prototype.tickPending = function () {
    for (var i = 0; i < this.pending.length; i++) {
      if (this.pending[i].skip > 0) this.pending[i].skip -= 1;
    }
  };

  QuestionDeck.prototype.takeNext = function (avoidEn) {
    // 1) 到期的回炉词优先
    var due = this.firstDue();
    if (due >= 0) {
      var item = this.pending[due];
      var sameAsAvoid = avoidEn && item.word.en === avoidEn && this.hasOtherEn(avoidEn);
      if (!sameAsAvoid) {
        this.pending.splice(due, 1);
        var key = item.word.en.toLowerCase();
        this.retryDealt[key] = (this.retryDealt[key] || 0) + 1;
        this.lastEn = item.word.en;
        this.tickPending();
        return { word: item.word, retry: true };
      }
    }
    // 2) 牌堆空了重新洗
    if (this.queue.length === 0) this.refill();
    var word = this.takeFromQueue(avoidEn);
    if (!word) {
      this.refill();
      word = this.takeFromQueue(avoidEn);
    }
    if (!word) word = this.queue.length ? this.queue.shift() : this.words[0];
    this.lastEn = word.en;
    this.tickPending();
    return { word: word, retry: false };
  };

  QuestionDeck.prototype.findWord = function (enLower) {
    for (var i = 0; i < this.words.length; i++) {
      if (this.words[i].en.toLowerCase() === enLower) return this.words[i];
    }
    return null;
  };

  QuestionDeck.prototype.isPending = function (enLower) {
    for (var i = 0; i < this.pending.length; i++) {
      if (this.pending[i].word.en.toLowerCase() === enLower) return true;
    }
    return false;
  };

  QuestionDeck.prototype.removePending = function (enLower) {
    for (var i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].word.en.toLowerCase() === enLower) this.pending.splice(i, 1);
    }
  };

  /** 生成 4 个选项（1 个正确答案 + 3 个不重复的干扰项，位置随机）。 */
  QuestionDeck.prototype.pickOptions = function (word, mode) {
    if (mode === "en2pic") return this.pickEn2Pic(word);
    if (mode === "pic2en") return this.pickPic2En(word);

    var ignoreCase = mode === "zh2en";
    var answer = mode === "en2zh" ? word.zh : word.en;
    var selfKey = word.en.toLowerCase();
    var pool = [];
    for (var i = 0; i < this.words.length; i++) {
      if (this.words[i].en.toLowerCase() !== selfKey) pool.push(this.words[i]);
    }
    var shuffled = WA.shuffle(pool, this.rng);
    var distractors = [];
    for (var j = 0; j < shuffled.length && distractors.length < 3; j++) {
      var candidate = mode === "en2zh" ? shuffled[j].zh : shuffled[j].en;
      if (sameText(candidate, answer, ignoreCase)) continue;
      var dup = false;
      for (var k = 0; k < distractors.length; k++) {
        if (sameText(candidate, distractors[k], ignoreCase)) {
          dup = true;
          break;
        }
      }
      if (!dup) distractors.push(candidate);
    }
    return this.placeCorrect(distractors, answer);
  };

  /** 看英文选图片：干扰项要有图、中文不能和正确答案重复。 */
  QuestionDeck.prototype.pickEn2Pic = function (word) {
    var answerPic = WA.picKeyOf(word);
    var used = {};
    used[answerPic] = true;
    var candidates = [];
    for (var i = 0; i < this.words.length; i++) {
      var other = this.words[i];
      var pic = WA.picKeyOf(other);
      if (!pic || used[pic]) continue;
      used[pic] = true;
      var dupZh = false;
      for (var j = 0; j < candidates.length; j++) {
        if (candidates[j].zh === other.zh) {
          dupZh = true;
          break;
        }
      }
      if (dupZh || other.zh === word.zh) continue;
      candidates.push({ pic: pic, zh: other.zh });
    }
    var shuffled = WA.shuffle(candidates, this.rng);
    var pics = [];
    var labels = [];
    for (var m = 0; m < shuffled.length && pics.length < 3; m++) {
      pics.push(shuffled[m].pic);
      labels.push(shuffled[m].zh);
    }
    var slot = this.randomIndex();
    pics.splice(slot, 0, answerPic);
    labels.splice(slot, 0, word.zh);
    return { options: labels, answerIndex: slot, optionPics: pics };
  };

  /** 看图片选英文：干扰项的配图不能和题干图片相同。 */
  QuestionDeck.prototype.pickPic2En = function (word) {
    var answerPic = WA.picKeyOf(word);
    var selfKey = word.en.toLowerCase();
    var pool = [];
    for (var i = 0; i < this.words.length; i++) {
      var other = this.words[i];
      if (other.en.toLowerCase() === selfKey) continue;
      var pic = WA.picKeyOf(other);
      if (pic && pic === answerPic) continue;
      pool.push(other);
    }
    var shuffled = WA.shuffle(pool, this.rng);
    var distractors = [];
    for (var j = 0; j < shuffled.length && distractors.length < 3; j++) {
      var candidate = shuffled[j].en;
      if (sameText(candidate, word.en, true)) continue;
      var dup = false;
      for (var k = 0; k < distractors.length; k++) {
        if (sameText(candidate, distractors[k], true)) {
          dup = true;
          break;
        }
      }
      if (!dup) distractors.push(candidate);
    }
    var placed = this.placeCorrect(distractors, word.en);
    return {
      options: placed.options,
      answerIndex: placed.answerIndex,
      promptPic: answerPic,
    };
  };

  QuestionDeck.prototype.randomIndex = function () {
    var idx = Math.floor(this.rng() * 4);
    if (idx < 0) idx = 0;
    if (idx > 3) idx = 3;
    return idx;
  };

  /** 把正确答案插到随机位置。 */
  QuestionDeck.prototype.placeCorrect = function (distractors, answer) {
    var slot = this.randomIndex();
    var options = distractors.slice(0, 3);
    options.splice(slot, 0, answer);
    return { options: options, answerIndex: slot };
  };

  WA.QuestionDeck = QuestionDeck;
})(window);
