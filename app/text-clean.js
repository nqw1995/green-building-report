/* PDF 复制粘贴智能合并断行工具（50378 与 50878 共用）：
   - A 方式：在多行 textarea 粘贴（Ctrl+V）时自动识别疑似 PDF 句中断行并合并，保留自然分段；Ctrl+Shift+V 原样粘贴。
   - B 方式：提供「整理断行」按钮一键清理已有文本。 */
(function (root) {
  'use strict';

  /* 常见新段落/条目/小标题起始标记（命中则保留前面换行，不与上一行合并）：
     - 3段及以上点分条文号（如 4.1.1 ）直接视为新段落；
     - 2段点分章节号仅认 1~2 位非 0 开头且后不跟计量单位（避免把 1.25 万元、51432.53 ㎡、0.163 kgce 误判为条文号） */
  var NEW_PARA_RE = /^\s*(?:\d{1,2}\.\d{1,2}\.\d{1,2}(?:\.\d{1,2})*(?:\s|$)|[1-9]\d?\.\d{1,2}(?=\s+(?!(?:万|亿|千|百|元|㎡|m²|m³|m2|m3|kg|kW|MW|kWh|%|℃|mm|cm|km|dB|年|月|日|倍|层|栋|个|项|套|台|h\b|m\b|t\b|L\b)))|\d+(?:\.(?!\d)|[、．）)])|\d{1,2}\s+(?![\d万亿千百元米年月日倍次遍种℃%]|个|项|套|台)[\u4e00-\u9fa5]|\d{1,3}[#＃]|[（(][一二三四五六七八九十\d]+[）)]|[①-⑳]|[一二三四五六七八九十]+、|第[一二三四五六七八九十\d]+[章条节款项]|[-•●▪◆■]\s+|表\s*\d|图\s*\d|注\s*[:：]|[□☐☑✓√])/;
  /* 中文段首缩进（全角空格或 2 个及以上半角空格/制表符）也视为新段落开头；单个半角空格不算（PDF 断行常带 1 个前导空格） */
  var INDENT_PARA_RE = /^(?:\u3000+|[ \t]{2,}|\t)/;
  /* 句末标点（兼容后跟右引号/右括号，如 。” 。） ） */
  var END_PUNCT_RE = /[。！？；.!?;][”’"'》」』）)]*[ \t]*$/;
  /* 短小标题以冒号结尾时保留换行，避免把“项目概况：\n正文”强行合并 */
  var SHORT_COLON_RE = /[:：][ \t]*$/;
  /* 无冒号短标签（如“外窗采用”“屋面做法”）也应作为新段落，避免被并入上一行构造描述 */
  var SHORT_LABEL_RE = /^[\u4e00-\u9fa5]{2,8}(?:采用|做法|选型|构造|方案|要求)$/;

  /* 行首“标签：内容”条目：在原有 2~8 个汉字短标签之外，补充两类容易漏拆的清单条目：
     1）“管沟 1 开挖：”“管沟 2(连廊)开挖：”（中文短前缀 + 编号 + 少量标签字）；
     2）更长的纯中文数据标签（如“室外氮气设备区开挖：”），仅限明确的结构/数据类词尾，避免把正文断行里碰巧带冒号的句子误拆开。 */
  function isLabelColonLine(tr) {
    var s = String(tr || '').trim();
    if (!s) return false;
    var m = /^([\u4e00-\u9fa5]{2,16})[:：]/.exec(s);
    if (m) {
      if (m[1].length <= 8) return true;
      return /(?:开挖|回填|土方|合计|小计|总计|面积|长度|宽度|高度|厚度|体积|用量|定额|做法|构造|选型|方案|要求|采用|型号|规格|参数|计算|说明|概况|情况|配置|数量|指标|标准|限值|得分)$/.test(m[1]);
    }
    return /^[\u4e00-\u9fa5]{1,8}\s*\d+(?:\.\d+)?(?:[（(][^）)\n]{1,12}[）)])?\s*[\u4e00-\u9fa5]{0,8}[:：]/.test(s);
  }

  /* “标签：纯数值/算式”型独立数据行（如“19 号厂房…面积：7447m2”“…=2063m3”）：
     它本身已经写完一条数据，后面另起一行的“考虑承台…”“管沟 1 开挖：…”不能吸进这一行。 */
  function isDataValueLine(line) {
    var s = String(line || '').trim();
    if (!s || END_PUNCT_RE.test(s)) return false;
    var idx = Math.max(s.lastIndexOf('：'), s.lastIndexOf(':'));
    if (idx >= 0) {
      var tail = s.slice(idx + 1).trim();
      if (!tail || !/\d/.test(tail)) return false;
      if (/[，,；;。！？!?]/.test(tail)) return false;
      var rest = tail.replace(/(?:平方米|立方米|m[²³23]?|㎡|kgce|kWh|kVA|MVA|MW|kW|kg|tce|kV|mm|cm|km|dB|℃|%|％|万|亿|千|百|元|吨|升|个|项|套|台|层|栋|小时|天|年|人|次|t|g|L|h|a|A|W|V)/gi, '');
      if (/[\u4e00-\u9fa5]/.test(rest)) return false;
      return /^[\s\d+\-−±().,xX×*/=<>≤≥（）\[\]／/]*$/.test(rest);
    }
    return /=[-+]?\d[\d.,]*\s*(?:m[²³23]?|㎡|%|t|kg|kWh)?$/i.test(s) && !/[，。；;]/.test(s);
  }

  /* 表格数据行（如“容积率 ≥1.1 1.981 是”“变配电室、气动柜等设备间 <35 / <35 / /”）：
     行内以空格/Tab 分隔多个数值列，原 PDF 一行就是一条记录；不能因为没有句末标点就上下粘成一行。 */
  function looksLikeTableRow(raw) {
    var s = String(raw || '').trim();
    if (!s || s.length > 180) return false;
    if (/[，,。；;！？!?]/.test(s)) return false;
    if (/^[≥≤<>＜＞]\s*[\d.]/.test(s)) return true;
    var parts = s.split(/\s+/);
    if (parts.length < 3) return false;
    var dataRe = /^(?:[≥≤<>＜＞]?\s*[-+]?[\d.]+(?:[~～\-—][\d.]+)?(?:%|％|℃|m[²³23]?|㎡|mm|cm|km|m|L|h|kW|kWh|Pa|dB|W|V|A|次|人|年|天)?|\/|[√✓×]|是|否|达标)$/;
    var dataCnt = 0;
    for (var i = 0; i < parts.length; i++) if (dataRe.test(parts[i])) dataCnt++;
    if (dataCnt < 2) return false;
    var nonData = parts.length - dataCnt;
    return dataCnt / parts.length >= 0.5 && nonData <= Math.max(2, Math.floor(parts.length * 0.4));
  }

  function joinTwoLines(a, b) {
    var left = a.replace(/[ \t]+$/, '');
    var right = b.replace(/^[ \t]+/, '');
    if (!left) return right;
    if (!right) return left;
    /* 英文断词连字符：如 "build-\ning" -> "building" */
    if (/[A-Za-z]-$/.test(left) && /^[a-z]/.test(right)) {
      return left.slice(0, -1) + right;
    }
    /* 英文/数字交界补空格，中文或中文标点交界直接拼 */
    if (/[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)) {
      return left + ' ' + right;
    }
    return left + right;
  }

  function mergePdfLineBreaks(text) {
    var s = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    if (s.indexOf('\n') < 0) return s;
    /* 按空行切分为自然段，空行本身保留 */
    var paras = s.split(/\n[ \t]*\n+/);
    var outParas = paras.map(function (para) {
      var lines = para.split('\n');
      if (lines.length <= 1) return para;
      /* 只有带句末标点或段首缩进的段落才像被 PDF 折断的正文；
         连续的无标点短行（如“建筑设计总说明 / 绿色建筑专篇 / 节能计算书”）按清单原样保留。 */
      var hasIndentLine = lines.some(function (l) { return INDENT_PARA_RE.test(l); });
      var hasEndPunct = lines.some(function (l) { return END_PUNCT_RE.test(l.replace(/[ \t]+$/, '')); });
      var paragraphProse = hasIndentLine || hasEndPunct;
      var merged = [lines[0].replace(/[ \t]+$/, '')];
      for (var i = 1; i < lines.length; i++) {
        var prev = merged[merged.length - 1];
        var next = lines[i].replace(/[ \t]+$/, '');
        var prevTrim = prev.replace(/[ \t]+$/, '');
        var nextTrim = next.replace(/^[ \t\u3000]+/, '');
        if (!prevTrim || !nextTrim) {
          merged.push(next);
          continue;
        }
        var prevIndented = INDENT_PARA_RE.test(prev) || /^[ \t\u3000]/.test(prev);
        var prevLen = prevTrim.replace(/[\s\u3000]/g, '').length;
        var canWrap = paragraphProse && (prevIndented || prevLen >= 10);
        var keepBreak = !canWrap ||
          END_PUNCT_RE.test(prevTrim) ||
          (prevTrim.length <= 24 && SHORT_COLON_RE.test(prevTrim)) ||
          SHORT_LABEL_RE.test(nextTrim) ||
          INDENT_PARA_RE.test(next) ||
          isLabelColonLine(nextTrim) ||
          isDataValueLine(prevTrim) ||
          looksLikeTableRow(prevTrim) ||
          looksLikeTableRow(next) ||
          NEW_PARA_RE.test(nextTrim);
        /* 保留新段落原有行首缩进（如每段前空两格），仅在句中假断行合并时去前导空白 */
        if (keepBreak) merged.push(next);
        else merged[merged.length - 1] = joinTwoLines(prevTrim, nextTrim);
      }
      return merged.join('\n');
    });
    return outParas.join('\n\n');
  }

  function looksLikePdfWrap(text) {
    var norm = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    if (norm.indexOf('\n') < 0) return false;
    return mergePdfLineBreaks(norm) !== norm;
  }

  function dispatchInput(el) {
    try { el.dispatchEvent(new Event('input', { bubbles: true })); }
    catch (e) {
      try {
        var ev = document.createEvent('Event');
        ev.initEvent('input', true, true);
        el.dispatchEvent(ev);
      } catch (e2) { }
    }
  }

  function insertTextAtCursor(ta, text) {
    var start = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length;
    var end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : start;
    var expected = ta.value.slice(0, start) + text + ta.value.slice(end);
    var usedExec = false;
    try {
      ta.focus();
      if (typeof document.execCommand === 'function') {
        usedExec = !!document.execCommand('insertText', false, text) && ta.value === expected;
      }
    } catch (e) { usedExec = false; }
    if (!usedExec) {
      if (typeof ta.setRangeText === 'function') {
        ta.setRangeText(text, start, end, 'end');
      } else {
        ta.value = expected;
        try { ta.selectionStart = ta.selectionEnd = start + text.length; } catch (e2) { }
      }
      dispatchInput(ta);
    }
  }

  function cleanTextarea(ta) {
    if (!ta || ta.readOnly || ta.disabled) return false;
    var raw = String(ta.value || '');
    var cleaned = mergePdfLineBreaks(raw);
    if (cleaned === raw.replace(/\r\n?/g, '\n')) return false;
    var usedExec = false;
    try {
      ta.focus();
      ta.select();
      if (typeof document.execCommand === 'function') {
        usedExec = !!document.execCommand('insertText', false, cleaned) && ta.value === cleaned;
      }
    } catch (e) { usedExec = false; }
    if (!usedExec) {
      ta.value = cleaned;
      dispatchInput(ta);
    }
    return true;
  }

  function bindTextareaAutoClean(doc, onAutoClean, onBtnResult) {
    var target = doc || document;
    if (!target || target.__gbTextCleanBound) return;
    target.__gbTextCleanBound = true;
    var rawPasteUntil = 0;

    target.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && String(e.key || '').toLowerCase() === 'v') {
        rawPasteUntil = Date.now() + 700;
      }
    }, true);

    target.addEventListener('paste', function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'TEXTAREA' || el.readOnly || el.disabled) return;
      if (Date.now() < rawPasteUntil) { rawPasteUntil = 0; return; }
      var cd = e.clipboardData || window.clipboardData;
      if (!cd || typeof cd.getData !== 'function') return;
      var raw = cd.getData('text/plain');
      if (!raw || !looksLikePdfWrap(raw)) return;
      var cleaned = mergePdfLineBreaks(raw);
      e.preventDefault();
      insertTextAtCursor(el, cleaned);
      if (typeof onAutoClean === 'function') onAutoClean(el);
    }, true);

    target.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-clean-ta]') : null;
      if (!btn) return;
      e.preventDefault();
      var sel = btn.getAttribute('data-clean-ta') || '';
      var ta = null;
      var scope = btn.closest('.brief-box, .ta-clean-wrap, .field, .card') || target;
      if (sel && sel !== '1') {
        ta = scope.querySelector(sel) || target.querySelector(sel);
      } else {
        ta = scope.querySelector('textarea');
      }
      if (!ta) return;
      var changed = cleanTextarea(ta);
      if (typeof onBtnResult === 'function') onBtnResult(changed, ta);
    });
  }

  var api = {
    mergePdfLineBreaks: mergePdfLineBreaks,
    looksLikePdfWrap: looksLikePdfWrap,
    cleanTextarea: cleanTextarea,
    bindTextareaAutoClean: bindTextareaAutoClean
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBTextClean = api;
})(typeof window !== 'undefined' ? window : globalThis);
