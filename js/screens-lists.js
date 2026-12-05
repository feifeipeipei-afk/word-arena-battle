/**
 * screens-lists.js —— 词表管理
 * ------------------------------------------------------------------
 * 浏览：按"全部 / 小学 / 初中 / 我的"筛选，卡片点进去编辑。
 * 编辑：左边粘贴文本，右边实时识别；可保存、删除、复制内置词表、导入导出 JSON。
 * 每行格式：英文 + 中文（空格 / 逗号 / Tab 分隔都行，可从 Excel 两列直接粘贴）。
 */
(function (global) {
  "use strict";

  var WA = global.WA;
  var h = WA.h;
  var onTap = WA.onTap;

  var FILTERS = ["全部", "小学", "初中", "我的"];
  var GRADES = ["小学", "初中", "高中", "其他"];
  var PLACEHOLDER = "hurt 伤害\noften,常常；时常\nhardly ever\t几乎从不";
  var SPEAK_SVG =
    '<svg class="ls-speak-svg" viewBox="0 0 40 40" width="36" height="36" aria-hidden="true" focusable="false"><path fill="currentColor" d="M5 15h8l10-8v26l-10-8H5z"/><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M27 14c2.4 2.2 3.8 5.2 3.8 8.5s-1.4 6.3-3.8 8.5"/><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M32 9.5c4 3.6 6.4 8.4 6.4 13s-2.4 9.4-6.4 13"/></svg>';

  /** 朗读小喇叭按钮（内容为空时置灰）。 */
  function speakButton(text) {
    var empty = !String(text).replace(/^\s+|\s+$/g, "");
    return h("button", {
      type: "button",
      class: "ls-speak" + (empty ? " is-off" : ""),
      html: SPEAK_SVG,
      dataset: { en: text },
      "aria-label": "读一下",
    });
  }

  function listMatchesFilter(list, filter) {
    if (filter === "全部") return true;
    if (filter === "我的") return !list.builtin;
    return list.grade === filter;
  }

  function hashParams() {
    var hash = location.hash.charAt(0) === "#" ? location.hash.slice(1) : location.hash;
    var q = hash.indexOf("?");
    return new URLSearchParams(q >= 0 ? hash.slice(q + 1) : "");
  }

  /** 把编辑器状态同步到网址（刷新后还能停在原地）。 */
  function syncHash(query) {
    var next = query ? "#lists?" + query : "#lists";
    if (location.hash === next) return;
    try {
      history.replaceState(null, "", next);
    } catch (e) {
      location.hash = next;
    }
  }

  function emptyParse() {
    return { words: [], errors: [], duplicates: [] };
  }

  WA.screenLists = function (root, app) {
    var alive = true;
    var view = "browse";
    var filter = "全部";
    var editor = null; // 当前编辑的词表
    var parsed = emptyParse();
    var battleWarn = null;
    var parseTimer;
    var toastTimer;
    var toastNode = null;
    var modalNode = null;
    var refreshPreview = null;
    var unbinders = [];
    var bootTimer1;
    var bootTimer2;

    var wrap = h("div", { class: "ls-root bg-stripes" });
    var page = h("div", { class: "ls-page" });
    var fileInput = h("input", {
      class: "ls-file",
      type: "file",
      accept: ".json,application/json",
    });
    wrap.appendChild(page);
    wrap.appendChild(fileInput);
    root.appendChild(wrap);

    function bind(el, fn) {
      unbinders.push(onTap(el, fn));
    }

    function clearPage() {
      unbinders.forEach(function (off) {
        off();
      });
      unbinders = [];
      page.innerHTML = "";
    }

    function toast(text) {
      if (!alive) return;
      if (toastNode && toastNode.parentNode) toastNode.parentNode.removeChild(toastNode);
      if (toastTimer !== undefined) window.clearTimeout(toastTimer);
      toastNode = h("div", { class: "toast" }, text);
      wrap.appendChild(toastNode);
      toastTimer = window.setTimeout(function () {
        if (toastNode && toastNode.parentNode) toastNode.parentNode.removeChild(toastNode);
        toastNode = null;
        toastTimer = undefined;
      }, 2400);
    }

    function closeModal() {
      if (modalNode && modalNode.parentNode) modalNode.parentNode.removeChild(modalNode);
      modalNode = null;
    }

    /** 二次确认弹窗。 */
    function confirmDialog(opts) {
      closeModal();
      var okBtn = h("button", { type: "button", class: "btn " + opts.okClass }, opts.ok);
      var cancelBtn = h("button", { type: "button", class: "btn btn-ghost" }, "取消");
      var mask = h(
        "div",
        { class: "modal-mask" },
        h(
          "div",
          { class: "modal" },
          h("h2", null, opts.title),
          h("p", null, opts.body),
          h("div", { class: "actions" }, cancelBtn, okBtn),
        ),
      );
      modalNode = mask;
      var offOk = onTap(okBtn, function () {
        offOk();
        offCancel();
        offMask();
        closeModal();
        opts.onOk();
      });
      var offCancel = onTap(cancelBtn, function () {
        offOk();
        offCancel();
        offMask();
        closeModal();
      });
      var offMask = onTap(mask, function (ev) {
        if (ev.target !== mask) return;
        offOk();
        offCancel();
        offMask();
        closeModal();
      });
      wrap.appendChild(mask);
    }

    function isDirty() {
      if (!editor) return false;
      return (
        editor.name !== editor.snapName ||
        editor.grade !== editor.snapGrade ||
        editor.unit !== editor.snapUnit ||
        editor.text !== editor.snapText
      );
    }

    function canSave() {
      if (!editor || editor.builtin) return false;
      return editor.name.trim().length > 0 && parsed.words.length > 0;
    }

    function reparse() {
      if (!alive || !editor) return;
      try {
        parsed = WA.parseWordText(editor.text);
      } catch (e) {
        parsed = { words: [], errors: [{ line: 1, text: "", reason: "解析失败" }], duplicates: [] };
      }
      try {
        battleWarn = WA.validateWords(parsed.words);
      } catch (e) {
        battleWarn = "这份词表还不能用来对战";
      }
    }

    function reparseNow() {
      if (parseTimer !== undefined) {
        window.clearTimeout(parseTimer);
        parseTimer = undefined;
      }
      reparse();
    }

    function scheduleReparse(after) {
      if (parseTimer !== undefined) window.clearTimeout(parseTimer);
      parseTimer = window.setTimeout(function () {
        parseTimer = undefined;
        reparse();
        after();
      }, 200);
    }

    function snapshot(list) {
      list.snapName = list.name;
      list.snapGrade = list.grade;
      list.snapUnit = list.unit;
      list.snapText = list.text;
    }

    function gotoBrowse() {
      view = "browse";
      editor = null;
      parsed = emptyParse();
      battleWarn = null;
      if (parseTimer !== undefined) {
        window.clearTimeout(parseTimer);
        parseTimer = undefined;
      }
      syncHash("");
      renderBrowse();
    }

    function leaveEditor() {
      if (isDirty()) {
        confirmDialog({
          title: "放弃修改？",
          body: "还没保存，离开后改动会丢掉。",
          ok: "放弃",
          okClass: "btn-danger",
          onOk: gotoBrowse,
        });
        return;
      }
      gotoBrowse();
    }

    function startNew() {
      var draft = {
        mode: "new",
        id: WA.uid("list-"),
        name: "",
        grade: "小学",
        unit: "",
        text: "",
        builtin: false,
        createdAt: Date.now(),
        snapName: "",
        snapGrade: "小学",
        snapUnit: "",
        snapText: "",
      };
      snapshot(draft);
      editor = draft;
      view = "editor";
      parsed = emptyParse();
      try {
        battleWarn = WA.validateWords([]);
      } catch (e) {
        battleWarn = "这份词表还不能用来对战";
      }
      syncHash("new=1");
      renderEditor();
    }

    function openList(id) {
      var list = WA.getListById(id);
      if (!list) {
        toast("找不到这份词表");
        gotoBrowse();
        return;
      }
      var text = "";
      try {
        text = WA.wordsToText(list.words);
      } catch (e) {
        text = list.words
          .map(function (w) {
            return w.en + "\t" + w.zh;
          })
          .join("\n");
      }
      editor = {
        mode: "edit",
        id: list.id,
        name: list.name,
        grade: list.grade,
        unit: list.unit || "",
        text: text,
        builtin: list.builtin,
        createdAt: list.createdAt,
        snapName: list.name,
        snapGrade: list.grade,
        snapUnit: list.unit || "",
        snapText: text,
      };
      view = "editor";
      syncHash("edit=" + encodeURIComponent(list.id));
      reparseNow();
      renderEditor();
    }

    function saveCurrent() {
      if (!editor || editor.builtin) return;
      reparseNow();
      if (!canSave()) return;
      var now = Date.now();
      WA.saveList({
        id: editor.id,
        name: editor.name.trim(),
        grade: editor.grade,
        unit: editor.unit.trim(),
        words: parsed.words.slice(),
        builtin: false,
        createdAt: editor.mode === "new" ? now : editor.createdAt,
        updatedAt: now,
      });
      toast("已保存");
      gotoBrowse();
    }

    function askDelete() {
      if (!editor || editor.builtin || editor.mode !== "edit") return;
      var id = editor.id;
      var name = editor.name.trim() || "这份词表";
      confirmDialog({
        title: "删除『" + name + "』？",
        body: "删除后找不回来",
        ok: "删除",
        okClass: "btn-danger",
        onOk: function () {
          WA.deleteList(id);
          toast("已删除");
          gotoBrowse();
        },
      });
    }

    /** 内置词表不能改：复制一份出来改。 */
    function duplicateBuiltin() {
      if (!editor || !editor.builtin) return;
      editor.mode = "new";
      editor.id = WA.uid("list-");
      editor.builtin = false;
      editor.name = editor.name + "（副本）";
      editor.createdAt = Date.now();
      snapshot(editor);
      syncHash("new=1");
      reparseNow();
      renderEditor();
    }

    function exportAll() {
      var mine = WA.getLists().filter(function (l) {
        return !l.builtin;
      });
      if (!mine.length) {
        toast("没有可导出的用户词表");
        return;
      }
      var text = "";
      try {
        text = WA.exportLists(mine);
      } catch (e) {
        toast("导出失败");
        return;
      }
      var blob = new Blob([text], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var link = h("a", {
        href: url,
        download: "单词擂台词表-" + WA.fmtDate() + ".json",
        style: { display: "none" },
      });
      document.body.appendChild(link);
      link.click();
      if (link.parentNode) link.parentNode.removeChild(link);
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1500);
      toast("已导出 " + mine.length + " 份");
    }

    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        if (!alive) return;
        var result;
        try {
          result = WA.importLists(String(reader.result || ""));
        } catch (e) {
          toast("导入失败");
          return;
        }
        if (result.error) {
          toast(result.error);
          return;
        }
        toast("导入 " + result.added + " 份，跳过 " + result.skipped + " 份");
        if (view === "browse") renderBrowse();
      };
      reader.onerror = function () {
        toast("读取文件失败");
      };
      reader.readAsText(file, "utf-8");
    });

    /* ============================================================
     * 浏览视图
     * ============================================================ */
    function renderBrowse() {
      refreshPreview = null;
      clearPage();

      var visible = WA.getLists().filter(function (l) {
        return listMatchesFilter(l, filter);
      });

      var backBtn = h("button", { type: "button", class: "btn btn-ghost ls-back" }, "← 返回");
      bind(backBtn, function () {
        app.go("home");
      });

      var filterChips = FILTERS.map(function (name) {
        var chip = h(
          "div",
          { class: "chip" + (filter === name ? " on" : ""), dataset: { filter: name } },
          name,
        );
        bind(chip, function () {
          if (filter !== name) {
            filter = name;
            renderBrowse();
          }
        });
        return chip;
      });

      var cards = visible.map(function (list) {
        var card = h(
          "div",
          { class: "panel ls-card", dataset: { id: list.id } },
          list.builtin ? h("div", { class: "ls-badge" }, "内置") : null,
          h("div", { class: "ls-card-name" }, list.name),
          h(
            "div",
            { class: "ls-card-meta" },
            h("span", { class: "ls-tag" }, list.grade),
            list.unit ? h("span", { class: "ls-unit" }, list.unit) : null,
          ),
          h("div", { class: "ls-count" }, String(list.words.length) + " 词"),
        );
        bind(card, function () {
          openList(list.id);
        });
        return card;
      });

      var empty = h(
        "div",
        { class: "ls-empty" },
        WA.getLists().length === 0
          ? "还没有词表，点下面「＋ 新建词表」开始。"
          : "这个分类还没有词表",
      );

      var newBtn = h("button", { type: "button", class: "btn btn-primary" }, "＋ 新建词表");
      var exportBtn = h("button", { type: "button", class: "btn btn-ghost" }, "导出全部");
      var importBtn = h("button", { type: "button", class: "btn btn-ghost" }, "导入");
      bind(newBtn, startNew);
      bind(exportBtn, exportAll);
      bind(importBtn, function () {
        fileInput.click();
      });

      page.appendChild(
        h(
          "div",
          { class: "ls-col" },
          h("div", { class: "ls-head" }, backBtn, h("div", { class: "ls-title" }, "词表管理")),
          h("div", { class: "ls-filters" }, filterChips),
          h(
            "div",
            { class: "ls-grid-wrap ls-scroll" },
            h("div", { class: "ls-grid" }, cards.length ? cards : empty),
          ),
          h("div", { class: "ls-foot" }, newBtn, exportBtn, importBtn),
        ),
      );
    }

    /* ============================================================
     * 编辑视图
     * ============================================================ */
    function renderEditor() {
      clearPage();
      var list = editor;
      if (!list) return;

      var readonly = list.builtin;
      var title = list.builtin ? "内置词表" : list.mode === "new" ? "新建词表" : "编辑词表";

      var nameInput = h("input", {
        class: "ls-input ls-name",
        type: "text",
        placeholder: "给这份词表起个名",
        maxlength: "48",
      });
      nameInput.value = list.name;
      nameInput.readOnly = readonly;

      var unitInput = h("input", {
        class: "ls-input ls-unit-input",
        type: "text",
        placeholder: "例：三上 Unit 2",
        maxlength: "40",
      });
      unitInput.value = list.unit;
      unitInput.readOnly = readonly;

      var gradeChips = [];
      GRADES.forEach(function (grade) {
        var chip = h(
          "div",
          {
            class:
              "chip" + (list.grade === grade ? " on" : "") + (readonly ? " ls-chip-lock" : ""),
            dataset: { grade: grade },
          },
          grade,
        );
        if (!readonly) {
          bind(chip, function () {
            if (!editor) return;
            editor.grade = grade;
            gradeChips.forEach(function (c) {
              if (c.getAttribute("data-grade") === grade) c.classList.add("on");
              else c.classList.remove("on");
            });
          });
        }
        gradeChips.push(chip);
      });

      var textarea = h("textarea", {
        class: "ls-textarea" + (readonly ? " ls-textarea-ro" : ""),
        placeholder: PLACEHOLDER,
        spellcheck: false,
      });
      textarea.value = list.text;
      textarea.readOnly = readonly;

      var statOk = h("div", { class: "ls-stat ls-stat-ok" }, "");
      var statBad = h("div", { class: "ls-stat ls-stat-bad" }, "");
      var statDup = h("div", { class: "ls-stat ls-stat-dup" }, "");
      var previewList = h("div", { class: "ls-preview-list ls-scroll" });
      var errList = h("div", { class: "ls-err-list ls-scroll" });
      var warnBox = h("div", { class: "ls-battle-warn" });

      var saveBtn = h("button", { type: "button", class: "btn btn-primary" }, "保存");
      var cancelBtn = h("button", { type: "button", class: "btn btn-ghost" }, "取消");
      var deleteBtn = h("button", { type: "button", class: "btn btn-danger" }, "删除");
      var copyBtn = h("button", { type: "button", class: "btn btn-primary" }, "复制一份来改");

      function refreshSaveButton() {
        var ok = canSave();
        saveBtn.disabled = !ok;
        if (ok) saveBtn.classList.remove("disabled");
        else saveBtn.classList.add("disabled");
      }

      function refreshPreview() {
        statOk.textContent = "识别 " + parsed.words.length + " 个词";
        if (parsed.errors.length) {
          statBad.style.display = "";
          statBad.textContent = parsed.errors.length + " 行有问题";
        } else {
          statBad.style.display = "none";
        }
        if (parsed.duplicates.length) {
          statDup.style.display = "";
          statDup.textContent = parsed.duplicates.length + " 个重复已合并";
        } else {
          statDup.style.display = "none";
        }

        previewList.innerHTML = "";
        var canSpeak = app.audio.canSpeak();
        if (!parsed.words.length) {
          previewList.appendChild(
            h("div", { class: "ls-preview-empty" }, "左边写词，这里会立刻出现。"),
          );
        } else {
          parsed.words.forEach(function (word) {
            previewList.appendChild(
              h(
                "div",
                { class: "ls-word-row" + (canSpeak ? " ls-has-speak" : "") },
                h("span", { class: "ls-en" }, word.en),
                h("span", { class: "ls-zh" }, word.zh),
                canSpeak ? speakButton(word.en) : null,
              ),
            );
          });
        }

        errList.innerHTML = "";
        if (parsed.errors.length) {
          errList.style.display = "";
          errList.appendChild(h("div", { class: "ls-preview-label" }, "问题行"));
          parsed.errors.forEach(function (err) {
            errList.appendChild(
              h(
                "div",
                { class: "ls-err-item" },
                "第 " + err.line + " 行：" + err.text + " —— " + err.reason,
              ),
            );
          });
        } else {
          errList.style.display = "none";
        }

        if (battleWarn) {
          warnBox.style.display = "";
          warnBox.textContent = battleWarn;
        } else {
          warnBox.style.display = "none";
        }
        refreshSaveButton();
      }

      nameInput.addEventListener("input", function () {
        if (editor) {
          editor.name = nameInput.value;
          refreshSaveButton();
        }
      });
      unitInput.addEventListener("input", function () {
        if (editor) editor.unit = unitInput.value;
      });
      textarea.addEventListener("input", function () {
        if (editor) {
          editor.text = textarea.value;
          scheduleReparse(refreshPreview);
        }
      });

      refreshPreview = refreshPreview;

      bind(previewList, function (ev) {
        var node = ev.target;
        while (node && node !== previewList) {
          if (node.classList.contains("ls-speak")) {
            if (node.classList.contains("is-off")) return;
            app.audio.speak(node.getAttribute("data-en") || "");
            return;
          }
          node = node.parentElement;
        }
      });
      bind(saveBtn, saveCurrent);
      bind(cancelBtn, leaveEditor);
      bind(deleteBtn, askDelete);
      bind(copyBtn, duplicateBuiltin);

      var footButtons = readonly
        ? [copyBtn, cancelBtn]
        : list.mode === "edit"
          ? [saveBtn, cancelBtn, deleteBtn]
          : [saveBtn, cancelBtn];

      page.appendChild(
        h(
          "div",
          { class: "ls-col" },
          h("div", { class: "ls-head" }, h("div", { class: "ls-title" }, title)),
          readonly ? h("div", { class: "ls-banner" }, "内置词表不能直接改") : null,
          h(
            "div",
            { class: "ls-fields" },
            h("div", { class: "ls-field" }, h("div", { class: "ls-label" }, "名称"), nameInput),
            h(
              "div",
              { class: "ls-field ls-field-grades" },
              h("div", { class: "ls-label" }, "学段"),
              h("div", { class: "ls-grades" }, gradeChips),
            ),
            h("div", { class: "ls-field" }, h("div", { class: "ls-label" }, "单元"), unitInput),
          ),
          h(
            "div",
            { class: "ls-hint" },
            "每行一个：英文 + 中文，中间空格、逗号、Tab 都行。可以从 Excel 两列直接复制粘贴。",
          ),
          h(
            "div",
            { class: "ls-body" },
            h("div", { class: "ls-editor-col panel" }, textarea),
            h(
              "div",
              { class: "panel ls-preview" },
              h("div", { class: "ls-preview-stats" }, statOk, statBad, statDup),
              h("div", { class: "ls-preview-label" }, "识别结果"),
              previewList,
              errList,
              warnBox,
            ),
          ),
          h("div", { class: "ls-foot" }, footButtons),
        ),
      );

      refreshPreview();
      if (!readonly) {
        window.setTimeout(function () {
          if (alive) (list.name ? textarea : nameInput).focus();
        }, 40);
      }
    }

    /* ---------- 入口：按网址参数决定打开哪个视图 ---------- */
    var params = hashParams();
    var editId = params.get("edit") || "";
    if (params.get("new") === "1" || params.get("new") === "true") startNew();
    else if (editId) openList(editId);
    else renderBrowse();

    /** 语音列表异步就绪后，补刷新一次朗读按钮。 */
    function refreshSpeakButtons() {
      if (alive && app.audio.canSpeak() && refreshPreview) refreshPreview();
    }
    bootTimer1 = window.setTimeout(refreshSpeakButtons, 600);
    bootTimer2 = window.setTimeout(refreshSpeakButtons, 2000);

    return function cleanup() {
      alive = false;
      if (parseTimer !== undefined) window.clearTimeout(parseTimer);
      if (toastTimer !== undefined) window.clearTimeout(toastTimer);
      if (bootTimer1 !== undefined) window.clearTimeout(bootTimer1);
      if (bootTimer2 !== undefined) window.clearTimeout(bootTimer2);
      unbinders.forEach(function (off) {
        off();
      });
      unbinders = [];
      closeModal();
    };
  };
})(window);
