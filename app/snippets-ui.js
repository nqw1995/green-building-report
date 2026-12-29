/* 轻量级「条文常用话术 / 历史范例库」公共模块（纯离线，双规范通用底座，首期接入 GB/T 50878-2013）：
   - 支持从历史项目（.gbr / 外部 .docx / 文字版 .pdf）及当前报告离线提取「评价要点」与「实际提交材料」；
   - 支持按条文查阅、搜索、删除、导出/导入 .json 范例包；项目改名统一在总览里按项目进行；
   - 套用支持空框直填 / 非空追加或替换、【项目名称】自动替换，以及 8 秒内存级单步撤销。 */
(function (root) {
  'use strict';

  var MAX_ATT_ROWS = 50;
  var ADAPTER = null;
  var CACHE = { ev: {}, att: {} };
  var LOADED = false;
  var UNDO_STATE = null;
  var UNDO_SEQ = 0;
  var UNDO_TIMER = 0;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function stripExt(name) {
    return String(name || '').replace(/\.[^.]+$/, '').trim();
  }

  /* 建筑类型分类（仅对提供 getBuildingType 的规范启用，如 GB/T 50378；工业规范保持原样不分类） */
  var BT_LABEL = { r: '住宅建筑', p: '公共建筑', m: '住宅+公建混合', '': '未分类' };
  var BT_ORDER = { r: 0, p: 1, m: 2, '': 3 };
  function normBt(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase();
    if (s === 'r' || s === 'res' || s === '住宅' || s === '住宅建筑' || s === '居住建筑' || s === '居建') return 'r';
    if (s === 'p' || s === 'pub' || s === '公建' || s === '公共建筑') return 'p';
    if (s === 'm' || s === 'mix' || s === '混合' || s.indexOf('混合') >= 0 ||
      ((s.indexOf('住宅') >= 0 || s.indexOf('居住') >= 0) && (s.indexOf('公共') >= 0 || s.indexOf('公建') >= 0))) return 'm';
    return '';
  }
  function btModeOn() {
    return !!(ADAPTER && typeof ADAPTER.getBuildingType === 'function');
  }
  function curProjectBt() {
    if (!btModeOn()) return '';
    try { return normBt(ADAPTER.getBuildingType()); } catch (e) { return ''; }
  }
  function itemBt(it) {
    return btModeOn() ? normBt(it && it.bt) : '';
  }
  /* 当前住宅只引用住宅、公共只引用公共；“未分类”旧数据暂时两类都显示（可重新归类）；
     住宅+公建混合或当前未选择类型时两类都可引用。 */
  function btVisible(btVal, want) {
    if (!btModeOn()) return true;
    var b = normBt(btVal);
    if (!want) return true;
    if (want === 'r') return b === 'r' || b === '';
    if (want === 'p') return b === 'p' || b === '';
    if (want === 'm') return true;
    return true;
  }
  function btTagHtml(btVal, attrs) {
    if (!btModeOn()) return '';
    var b = normBt(btVal);
    return '<span class="sn-tag sn-bt-tag bt-' + (b || 'u') + '"' + (attrs ? ' ' + attrs : '') + '>' + esc(BT_LABEL[b] || BT_LABEL['']) + '</span>';
  }
  function btOptionsHtml(cur, emptyLabel) {
    var opts = [['r', BT_LABEL.r], ['p', BT_LABEL.p], ['m', BT_LABEL.m], ['', emptyLabel || BT_LABEL['']]];
    var c = normBt(cur);
    return opts.map(function (o) {
      return '<option value="' + o[0] + '"' + (c === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
  }
  function guessBuildingType(text) {
    var head = String(text || '').slice(0, 6000);
    var m = /(?:建筑类型|项目类型)\s*[:：]?\s*([^\n\r]{0,80})/.exec(head);
    if (!m) return '';
    var seg = String(m[1] || '').replace(/(?:项目自评等级|自评等级|建设单位名称|申报单位|项目名称)\s*[:：].*$/, '').trim();
    if (!seg) return '';
    if (/[☑✓√]/.test(seg)) {
      if (/[☑✓√]\s*(?:住宅\s*[+＋]\s*公建|住宅\+公建|住宅建筑\s*[+＋]\s*公共建筑|混合)/.test(seg)) return 'm';
      if (/[☑✓√]\s*住宅/.test(seg)) return 'r';
      if (/[☑✓√]\s*公共/.test(seg)) return 'p';
    }
    return normBt(seg);
  }
  function projGroupKey(title) {
    return String(title == null ? '' : title).replace(/\s+/g, ' ').trim() || '未命名';
  }

  async function changeSnippetBt(kind, cid, id, bt) {
    if (!hasApi() || !root.GBApi.snippets.setBt) return;
    try {
      var rr = await root.GBApi.snippets.setBt(kind, cid, id, bt);
      if (rr && rr.ok && rr.data) CACHE = { ev: rr.data.ev || {}, att: rr.data.att || {} };
      else if (rr && rr.error) snToast('修改分类失败：' + rr.error);
      else if (rr && rr.ok === false) snToast('修改分类失败：未找到该范例');
    } catch (eBt) { snToast('修改分类失败：' + ipcErrText(eBt)); }
    renderModal();
  }

  function isPlaceholder(s) {
    var t = String(s || '').replace(/[\s\u3000]/g, '');
    if (!t) return true;
    if (/^(?:\d{1,2}[.、．]?)?(?:点击填写|单击填写)$/.test(t)) return true;
    if (/^(?:\d{1,2}[.、．]?)?(?:单击|点击)(?:或点击)?此处输入文字[。.]?$/.test(t)) return true;
    /* PDF 表格里相邻的多个空白占位格可能被拼成一行（如“2 单击此处输入文字。单击此处输入文字。”） */
    var rest = t.replace(/(?:\d{1,2}[.、．]?)?(?:单击|点击)(?:或点击)?此处输入文字[。.]?/g, '');
    return !rest;
  }

  /* PDF 抽取器会在每页正文末尾追加【表格还原】表格，它和正文是同一份内容的两种排版。
     提取范例时只认正文，避免同一批实际提交材料被重复收两遍。 */
  function stripTableRestore(text) {
    var ls = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    for (var i = 0; i < ls.length; i++) {
      if (/^\s*【表格还原】\s*$/.test(ls[i])) break;
      out.push(ls[i]);
    }
    return out.join('\n');
  }

  /* 清理 PDF 页眉/页脚与目录行，避免目录里的 “4.1.1 …… 12” 误切进正文 */
  function cleanPdfPages(text, pageTexts) {
    var raw = '';
    if (Array.isArray(pageTexts) && pageTexts.length >= 3) {
      var pages = pageTexts.map(function (pg) { return stripTableRestore(pg || ''); });
      var headCnt = Object.create(null), footCnt = Object.create(null);
      pages.forEach(function (pg) {
        var ls = pg.replace(/\r\n?/g, '\n').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
        if (!ls.length) return;
        var h = ls[0], f = ls[ls.length - 1];
        if (h.length <= 50) headCnt[h] = (headCnt[h] || 0) + 1;
        if (f.length <= 50) footCnt[f] = (footCnt[f] || 0) + 1;
      });
      var minRep = Math.max(3, Math.floor(pageTexts.length * 0.25));
      raw = pages.map(function (pg) {
        var ls = pg.split('\n');
        var out = [];
        for (var i = 0; i < ls.length; i++) {
          var tr = ls[i].trim();
          if (i === 0 && headCnt[tr] >= minRep) continue;
          if (i === ls.length - 1 && footCnt[tr] >= minRep) continue;
          out.push(ls[i]);
        }
        return out.join('\n');
      }).join('\n');
    } else {
      raw = stripTableRestore(text || '').replace(/\r\n?/g, '\n');
    }
    var lines = raw.split('\n');
    var kept = [];
    for (var j = 0; j < lines.length; j++) {
      var l = lines[j];
      var tr2 = l.trim();
      if (!tr2) { kept.push(''); continue; }
      /* 纯页码行 */
      if (/^[-—–]?\s*\d{1,4}\s*[-—–]?$/.test(tr2)) continue;
      if (/^第?\s*\d{1,4}\s*页(?:\s*[/／共]\s*\d+\s*页?)?$/.test(tr2)) continue;
      /* 目录引导点行（如 “4.1.1 …… 15” 或 “第四章 ...... 20”） */
      if (/(?:\.{4,}|…{2,}|·{4,})\s*\d{1,4}\s*$/.test(tr2)) continue;
      kept.push(l);
    }
    return kept.join('\n');
  }

  /* 剥离材料行默认编号，输出每行一条、不带编号的干净清单 */
  function cleanAttLines(raw) {
    var UNIT_HEAD_RE = /^(?:kV|kW|MW|MVA|kVA|Hz|mm|cm|km|㎡|m²|m³|m2|m3|kg|dB|℃|%|万|亿|千|百|年|月|日|层|栋|套|台|个|[VAmthL](?![A-Za-z]))/i;
    var lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/[\s\u3000]+/g, ' ').trim();
      if (/^【表格还原】$/.test(l)) break; /* 表格还原段是正文表格的重复排版，不纳入材料清单 */
      if (!l || isPlaceholder(l)) continue;
      if (/^\d{1,2}$/.test(l)) continue; /* 空白占位编号行如单独的 "1"、"2" */
      var m = /^(\d{1,2})([.、．])?\s+(.+)$/.exec(l);
      if (m && !( !m[2] && UNIT_HEAD_RE.test(m[3].trim()) )) {
        l = m[3].trim();
      } else {
        var m2 = /^[（(]\d{1,2}[）)]\s*(.+)$/.exec(l);
        if (m2) l = m2[1].trim();
      }
      if (!l || isPlaceholder(l)) continue;
      out.push(l);
      if (out.length >= MAX_ATT_ROWS) break;
    }
    return out.join('\n');
  }

  function guessProjectName(text) {
    var head = String(text || '').slice(0, 4000);
    var re = /(?:申报项目名称|项目名称|工程名称)\s*[:：]\s*([^\n\r]{2,60})/g, m;
    while ((m = re.exec(head)) !== null) {
      var v = m[1].replace(/[ \t\u3000]+/g, ' ').trim().replace(/[，,；;。].*$/, '').trim();
      if (v && v.length >= 2 && !/^(单击|点击|请|无|待填|项目名称)/.test(v)) return v;
    }
    return '';
  }

  /* 从纯文本（PDF 文字层或非标 Word 降级文本）按条文号与小节标题切分出 ev / att */
  function extractFromPlainText(text, validIdSet, opts) {
    opts = opts || {};
    var cleaned = opts.isPdf ? cleanPdfPages(text, opts.pageTexts) : String(text || '').replace(/\r\n?/g, '\n');
    var projName = guessProjectName(cleaned);
    var lines = cleaned.split('\n');
    var chapterTitleSet = Object.create(null);
    var sectionTitleSet = Object.create(null);
    var hasSectionTitles = false;
    var validChapters = Object.create(null);
    validIdSet.forEach(function (id) {
      var mCh = /^(\d{1,2})\./.exec(String(id || ''));
      if (mCh) validChapters[mCh[1]] = 1;
    });
    (opts.chapterTitles || []).forEach(function (t) {
      var k = String(t || '').replace(/\s+/g, '');
      if (k) chapterTitleSet[k] = 1;
    });
    if (opts.sectionTitles && typeof opts.sectionTitles === 'object') {
      Object.keys(opts.sectionTitles).forEach(function (k) {
        var v = String(opts.sectionTitles[k] || '').replace(/\s+/g, '');
        if (k && v) { sectionTitleSet[String(k).replace(/\s+/g, '')] = v; hasSectionTitles = true; }
      });
    }
    function isStructuralBoundary(tr) {
      /* 节标题（4.3 物流与交通运输）、章标题（4  可持续发展的建设场地 / 第4章）及附录 */
      var mSec = /^(\d{1,2})\.(\d{1,2})(?:[.、．])?\s+(\S.*)$/.exec(tr);
      if (mSec && validChapters[mSec[1]]) {
        /* 有标准节标题表时按精确节号和节名匹配，避免正文里“4.2 ……”或数值表格行截断条文 */
        var secRest = mSec[3].trim();
        var secNorm = secRest.replace(/\s+/g, '');
        if (hasSectionTitles) {
          var wantSec = sectionTitleSet[mSec[1] + '.' + mSec[2]];
          if (wantSec) return secNorm === wantSec;
          return false;
        }
        /* 无节标题表时的兜底：章节标题应为中文标题；排除“3.5 1.7 100 104  支架…”这类以小数开头的表格数据行 */
        if (/^[\u4e00-\u9fa5]/.test(secRest) && !/[\t\d]/.test(secRest) && secRest.length <= 24) return true;
      }
      var mChHead = /^(\d{1,2})\s{2,}(\S.*)$/.exec(tr);
      if (mChHead && validChapters[mChHead[1]]) {
        var chHeadRest = mChHead[2].trim();
        if (/^[\u4e00-\u9fa5]/.test(chHeadRest) && !/[\t\d]/.test(chHeadRest) && chHeadRest.length <= 24) return true;
      }
      /* PDF 抽取后章节标题通常只剩一个空格（如“5 节能与能源利用”），需按章名识别，
         否则上一章末尾条文会把下一章总览表整段吞进“实际提交材料” */
      var mChNum = /^(\d{1,2})[.、．]?\s+(\S.*)$/.exec(tr);
      if (mChNum && validChapters[mChNum[1]]) {
        var chRest = mChNum[2].replace(/\s+/g, '');
        if (chapterTitleSet[chRest]) return true;
      }
      /* 排除正文里以“第三章……：”开头的政策引文，只把短章节标题当边界 */
      var mChap = /^第[一二三四五六七八九十百零〇\d]+章\s*(.*)$/.exec(tr);
      if (mChap) {
        var chapRest = mChap[1].trim();
        if (chapRest.length <= 24 && !/[:：，。；;]/.test(chapRest)) return true;
      }
      if (/^(?:[一二三四五六七八九十百零〇\d]+[、.．]\s*)?附录(?:\s|$|[A-Za-z0-9\u4e00-\u9fa5])/.test(tr)) return true;
      if (chapterTitleSet[tr.replace(/\s+/g, '')]) return true;
      return false;
    }
    /* 找所有合法条文号起始行，并记录会截断当前条文块的结构标题行（避免把下一条节/章标题吞进本条） */
    var anchors = [];
    var boundaries = [];
    for (var i = 0; i < lines.length; i++) {
      var tr = lines[i].trim();
      if (!tr) continue;
      /* 兼容 3.1.1～3.1.6 基本规定合并头 */
      var mBasic = /^(3\.1\.1)\s*[～~—\-]+\s*3\.1\.6\b/.exec(tr);
      if (mBasic && validIdSet.has('3.1.1')) {
        anchors.push({ id: '3.1.1', line: i });
        boundaries.push(i);
        continue;
      }
      var m = /^(\d{1,2}\.\d{1,2}\.\d{1,2})(?!\d)(?!\.\d)[.、．]?(?=\s|$|[\u4e00-\u9fa5])/.exec(tr);
      if (m && validIdSet.has(m[1])) {
        /* 工业模板把 3.1.1～3.1.6 六条基本规定合并共用一组“评价要点/实际提交材料”，
           PDF 中六条原文各自成行，不能把 3.1.2～3.1.6 当新条文起点，否则整块内容会被记到 3.1.6，
           界面按合并条目 3.1.1 读取时为空白。只保留 3.1.1 一个锚点。 */
        if (/^3\.1\.[2-6]$/.test(m[1]) && validIdSet.has('3.1.1')) continue;
        anchors.push({ id: m[1], line: i });
        boundaries.push(i);
        continue;
      }
      if (isStructuralBoundary(tr)) boundaries.push(i);
    }
    var evMap = Object.create(null);
    var attMap = Object.create(null);
    var cleanLineBreaks = (root.GBTextClean && root.GBTextClean.mergePdfLineBreaks)
      ? root.GBTextClean.mergePdfLineBreaks
      : function (x) { return x; };

    for (var a = 0; a < anchors.length; a++) {
      var cid = anchors[a].id;
      var from = anchors[a].line;
      var to = lines.length;
      for (var bi = 0; bi < boundaries.length; bi++) {
        if (boundaries[bi] > from) { to = boundaries[bi]; break; }
      }
      var block = lines.slice(from, to).join('\n');
      /* 必须含“评价要点”或“实际提交材料”才是逐条自评页，跳过前面章节得分表里的条文行 */
      var hasEvHd = /(?:^|\n)\s*(?:1\s*[.、．]?\s*)?评价要点\s*[:：]?/.test(block);
      var hasAttHd = /(?:^|\n)\s*(?:[34]\s*[.、．]?\s*)?实际提交材料/.test(block);
      if (!hasEvHd && !hasAttHd) continue;

      if (hasEvHd) {
        var mEv = /(?:^|\n)\s*(?:1\s*[.、．]?\s*)?评价要点\s*[:：]?\s*\n([\s\S]*?)(?=(?:\n\s*(?:2\s*[.、．]?\s*得分\s*情况|2\s*[.、．]?\s*证明材料|3\s*[.、．]?\s*证明材料|3\s*[.、．]?\s*实际提交材料|4\s*[.、．]?\s*实际提交材料|得分自评)|$))/.exec(block);
        if (mEv) {
          var evRaw = mEv[1].trim();
          /* 评价要点为空时，紧随其后的“2 得分情况”会占据首行，须按小标题剔除 */
          if (/^(?:2\s*[.、．]?\s*得分\s*情况|2\s*[.、．]?\s*证明材料|3\s*[.、．]?\s*证明材料|3\s*[.、．]?\s*实际提交材料|4\s*[.、．]?\s*实际提交材料|得分自评)/.test(evRaw)) evRaw = '';
          var evLines = evRaw.split('\n').filter(function (x) { return !isPlaceholder(x) && !isStructuralBoundary(x.trim()); });
          var evTxt = evLines.join('\n').trim();
          if (opts.isPdf && evTxt) evTxt = cleanLineBreaks(evTxt).trim();
          if (evTxt && !isPlaceholder(evTxt) && evTxt.length >= 4) {
            if (!evMap[cid] || evTxt.length > evMap[cid].length) evMap[cid] = evTxt;
          }
        }
      }
      if (hasAttHd) {
        var mAtt = /(?:^|\n)\s*(?:[34]\s*[.、．]?\s*)?实际提交材料[^\n]*\n([\s\S]*)$/.exec(block);
        if (mAtt) {
          var attRawLines = mAtt[1].split('\n').filter(function (x) { return !isStructuralBoundary(x.trim()); });
          var attTxt = cleanAttLines(attRawLines.join('\n'));
          if (attTxt && (!attMap[cid] || attTxt.length > attMap[cid].length)) attMap[cid] = attTxt;
        }
      }
    }
    return { projectName: projName, buildingType: guessBuildingType(cleaned), ev: evMap, att: attMap };
  }

  /* PDF 范例提取：正文/材料优先走 extractFromPlainText，parsePdfText 的结构化结果只补充正文缺失的条文，
     不能因为只命中几个勾选项就跳过整份 PDF 的要点正文与提交材料提取。 */
  function mergePdfParsed(plain, structured) {
    var p = plain || {};
    var s = (structured && structured.ok) ? structured : {};
    var pEv = p.ev || {}, pAtt = p.att || {}, sEv = s.ev || {}, sAtt = s.att || {};
    var ev = {}, att = {}, stats = { plainEv: 0, plainAtt: 0, structEv: 0, structAtt: 0 };
    Object.keys(pEv).forEach(function (cid) {
      if (String(pEv[cid] || '').trim()) { ev[cid] = pEv[cid]; stats.plainEv++; }
    });
    Object.keys(sEv).forEach(function (cid) {
      if (!ev[cid] && String(sEv[cid] || '').trim()) { ev[cid] = sEv[cid]; stats.structEv++; }
    });
    Object.keys(pAtt).forEach(function (cid) {
      if (String(pAtt[cid] || '').trim()) { att[cid] = pAtt[cid]; stats.plainAtt++; }
    });
    Object.keys(sAtt).forEach(function (cid) {
      if (!att[cid] && String(sAtt[cid] || '').trim()) { att[cid] = sAtt[cid]; stats.structAtt++; }
    });
    return {
      projectName: String(p.projectName || s.projectName || '').trim(),
      buildingType: normBt(p.buildingType || s.buildingType || ''),
      ev: ev, att: att, stats: stats
    };
  }

  function extractFromPdf(text, validIdSet, opts) {
    opts = opts || {};
    var plain = extractFromPlainText(text, validIdSet, {
      isPdf: true,
      pageTexts: opts.pageTexts,
      chapterTitles: opts.chapterTitles,
      sectionTitles: opts.sectionTitles
    });
    var structured = null;
    if (ADAPTER && typeof ADAPTER.parsePdfText === 'function') {
      try { structured = ADAPTER.parsePdfText(text); } catch (ePdf) { structured = null; }
    }
    var merged = mergePdfParsed(plain, structured);
    var plainCnt = merged.stats.plainEv + merged.stats.plainAtt;
    var structCnt = merged.stats.structEv + merged.stats.structAtt;
    var modeNote = '';
    if (plainCnt && structCnt) modeNote = 'PDF 正文/材料 + 勾选项补充';
    else if (plainCnt) modeNote = 'PDF 去断行 + 按条文号切分';
    else if (structCnt) modeNote = 'PDF 标准化提取';
    return {
      ok: true,
      projectName: merged.projectName,
      buildingType: merged.buildingType || guessBuildingType(text),
      ev: merged.ev,
      att: merged.att,
      modeNote: modeNote,
      plainCnt: plainCnt,
      structCnt: structCnt
    };
  }

  /* 8 秒带「撤销」按钮的独立轻提示（不侵入各规范内部 toast 逻辑） */
  var undoToastEl = null;
  function showUndoToast(msg, onUndo) {
    if (!undoToastEl) {
      undoToastEl = document.createElement('div');
      undoToastEl.className = 'sn-undo-toast';
      undoToastEl.hidden = true;
      document.body.appendChild(undoToastEl);
    }
    if (UNDO_TIMER) { clearTimeout(UNDO_TIMER); UNDO_TIMER = 0; }
    var seq = ++UNDO_SEQ;
    UNDO_STATE = { seq: seq, undo: onUndo };
    undoToastEl.innerHTML = '<span>' + esc(msg) + '</span>' +
      '<button type="button" class="btn sm ghost sn-undo-btn">撤销</button>';
    undoToastEl.hidden = false;
    var btn = undoToastEl.querySelector('.sn-undo-btn');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!UNDO_STATE || UNDO_STATE.seq !== seq) return;
        var fn = UNDO_STATE.undo;
        UNDO_STATE = null;
        if (UNDO_TIMER) { clearTimeout(UNDO_TIMER); UNDO_TIMER = 0; }
        undoToastEl.hidden = true;
        var res = true;
        if (typeof fn === 'function') res = fn();
        if (res !== false && ADAPTER && ADAPTER.toast) ADAPTER.toast('已撤销本次范例套用');
      });
    }
    UNDO_TIMER = setTimeout(function () {
      if (UNDO_STATE && UNDO_STATE.seq === seq) UNDO_STATE = null;
      if (undoToastEl) undoToastEl.hidden = true;
    }, 8000);
  }

  function hasApi() {
    return !!(root.GBApi && root.GBApi.snippets);
  }
  function snToast(msg) { try { if (ADAPTER && ADAPTER.toast) ADAPTER.toast(msg); } catch (eT) { } }
  function ipcErrText(e) { return String((e && e.message) || e || '未知错误'); }
  /* 自绘输入弹窗：Electron 不支持 window.prompt（点保存会直接静默返回），
     统一用页面内输入框，支持回车确认 / Esc 取消。 */
  function snPrompt(message, defVal) {
    return new Promise(function (resolve) {
      var old = document.querySelector('.sn-prompt-mask');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var mask = document.createElement('div');
      mask.className = 'sn-prompt-mask';
      var box = document.createElement('div');
      box.className = 'sn-prompt-box';
      var title = document.createElement('div');
      title.className = 'sn-prompt-title';
      title.textContent = String(message == null ? '' : message);
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'sn-prompt-in';
      inp.value = defVal == null ? '' : String(defVal);
      var ops = document.createElement('div');
      ops.className = 'sn-prompt-ops';
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button'; cancelBtn.className = 'btn sm ghost'; cancelBtn.textContent = '取消';
      var okBtn = document.createElement('button');
      okBtn.type = 'button'; okBtn.className = 'btn sm primary'; okBtn.textContent = '确定';
      ops.appendChild(cancelBtn); ops.appendChild(okBtn);
      box.appendChild(title); box.appendChild(inp); box.appendChild(ops);
      mask.appendChild(box);
      var done = false;
      function finish(val) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey, true);
        if (mask.parentNode) mask.parentNode.removeChild(mask);
        resolve(val);
      }
      function onKey(e) {
        /* 中文输入法组词时按 Enter 只上屏，不当作确认，避免把未输完的名称直接保存 */
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === 'Enter') {
          /* 焦点在“取消/确定”按钮上时交还原生点击行为，避免在“取消”上按回车反而保存 */
          if (e.target && e.target.closest && e.target.closest('button')) { e.stopPropagation(); return; }
          e.preventDefault(); e.stopPropagation(); finish(inp.value);
        }
      }
      cancelBtn.addEventListener('click', function () { finish(null); });
      okBtn.addEventListener('click', function () { finish(inp.value); });
      mask.addEventListener('mousedown', function (e) { if (e.target === mask) finish(null); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(mask);
      setTimeout(function () {
        try { inp.focus(); inp.select(); } catch (eFocus) { }
      }, 0);
    });
  }

  async function refreshCache() {
    if (!hasApi()) return CACHE;
    try {
      var r = await root.GBApi.snippets.list();
      if (r && r.ok && r.data) {
        CACHE = { ev: r.data.ev || {}, att: r.data.att || {} };
        LOADED = true;
      } else if (r && r.error) {
        snToast('读取范例库失败：' + r.error);
      }
    } catch (e) { snToast('读取范例库失败：' + ipcErrText(e)); }
    return CACHE;
  }

  function applyPlaceholders(text) {
    var proj = (ADAPTER && ADAPTER.getProjectName) ? String(ADAPTER.getProjectName() || '').trim() : '';
    if (!proj) return text;
    return String(text || '').replace(/【项目名称】/g, function () { return proj; });
  }
  function addResultText(res) {
    var added = Number(res && res.added) || 0;
    var skipped = Number(res && res.skipped) || 0;
    var oversized = Number(res && res.oversized) || 0;
    var s = '新增 ' + added + ' 条';
    if (skipped) s += '，跳过 ' + skipped + ' 条';
    if (oversized) s += '（其中内容过大 ' + oversized + ' 条）';
    return s;
  }

  /* 规范可选提供 displayText：评价要点等结构化内容在库里保存为机器可读格式时，
     界面展示/搜索统一走这个钩子，避免把内部编码直接亮给用户。 */
  function snippetDisplay(kind, cid, text) {
    if (ADAPTER && typeof ADAPTER.displayText === 'function') {
      try { return String(ADAPTER.displayText(kind, cid, String(text || '')) || ''); } catch (e) { }
    }
    return String(text || '');
  }

  /* ---------- 模态弹窗 UI ---------- */
  var maskEl = null;
  var curCtx = { clauseId: '', kind: 'ev', tab: 'clause', kw: '' };
  var previewState = null; /* 导入预览待入库数据 */
  var activePickJobId = '';

  function cancelActivePickJob() {
    var jid = activePickJobId;
    activePickJobId = '';
    if (!jid || !hasApi() || !root.GBApi.snippets || !root.GBApi.snippets.cancelPickSources) return;
    try { root.GBApi.snippets.cancelPickSources(jid); } catch (e) { }
  }

  function ensureModal() {
    if (maskEl) return maskEl;
    maskEl = document.createElement('div');
    maskEl.className = 'sn-mask';
    maskEl.id = 'snMask';
    maskEl.hidden = true;
    maskEl.innerHTML =
      '<div class="sn-box" role="dialog" aria-modal="true" aria-label="条文范例库">' +
        '<div class="sn-hd">' +
          '<b id="snTitle">条文范例库</b>' +
          '<span class="sn-sub" id="snSub"></span>' +
          '<button type="button" class="btn sm ghost" id="snClose">关闭</button>' +
        '</div>' +
        '<div class="sn-tabs">' +
          '<button type="button" class="sn-tab on" data-sn-tab="clause">本条范例</button>' +
          '<button type="button" class="sn-tab" data-sn-tab="manage">导入历史项目与管理</button>' +
        '</div>' +
        '<div class="sn-body" id="snBody"></div>' +
      '</div>';
    document.body.appendChild(maskEl);
    maskEl.addEventListener('mousedown', function (e) { if (e.target === maskEl) closeModal(); });
    maskEl.querySelector('#snClose').addEventListener('click', closeModal);
    maskEl.querySelectorAll('[data-sn-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        cancelActivePickJob();
        previewState = null;
        curCtx.tab = b.getAttribute('data-sn-tab');
        renderModal();
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && maskEl && !maskEl.hidden) { e.stopPropagation(); closeModal(); }
    });
    return maskEl;
  }

  function closeModal() {
    cancelActivePickJob();
    if (maskEl) {
      maskEl.hidden = true;
      var bodyClose = maskEl.querySelector('#snBody');
      if (bodyClose) {
        bodyClose.removeAttribute('data-sn-ready');
        bodyClose.scrollTop = 0;
      }
    }
    previewState = null;
  }

  function bucketCount(kind, cid) {
    var m = (CACHE && CACHE[kind]) || {};
    var arr = m[cid];
    if (!Array.isArray(arr)) return 0;
    if (!btModeOn()) return arr.length;
    var want = curProjectBt();
    return arr.filter(function (it) { return btVisible(itemBt(it), want); }).length;
  }

  function totalCount() {
    var evN = 0, attN = 0;
    Object.keys(CACHE.ev || {}).forEach(function (k) { evN += (CACHE.ev[k] || []).length; });
    Object.keys(CACHE.att || {}).forEach(function (k) { attN += (CACHE.att[k] || []).length; });
    return { ev: evN, att: attN };
  }

  function renderModal() {
    ensureModal();
    var bodyPrev = maskEl.querySelector('#snBody');
    var keepView = !maskEl.hidden && !!bodyPrev && bodyPrev.getAttribute('data-sn-ready') === '1';
    var keepScroll = keepView ? bodyPrev.scrollTop : 0;
    var focusSel = '';
    var activeEl = document.activeElement;
    if (keepView && activeEl && bodyPrev.contains(activeEl)) {
      if (activeEl.id) focusSel = '#' + activeEl.id;
      else {
        var focusAttrs = ['data-sn-btview', 'data-sn-kind', 'data-sn-setbt', 'data-sn-mbt', 'data-sn-gsetbt'];
        for (var fai = 0; fai < focusAttrs.length; fai++) {
          if (activeEl.hasAttribute && activeEl.hasAttribute(focusAttrs[fai])) {
            var fav = String(activeEl.getAttribute(focusAttrs[fai]) || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
            focusSel = '[' + focusAttrs[fai] + '="' + fav + '"]';
            break;
          }
        }
      }
    }
    var cid = curCtx.clauseId;
    var isGlobal = !cid;
    if (isGlobal && curCtx.tab === 'clause') curCtx.tab = 'manage';
    maskEl.querySelectorAll('[data-sn-tab]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-sn-tab') === curCtx.tab);
    });
    var clauseTabBtn = maskEl.querySelector('[data-sn-tab="clause"]');
    var manageTabBtn = maskEl.querySelector('[data-sn-tab="manage"]');
    if (clauseTabBtn) clauseTabBtn.style.display = isGlobal ? 'none' : '';
    if (manageTabBtn) manageTabBtn.textContent = isGlobal ? '总上传与删除' : '导入历史项目与管理';
    var kindLabel = curCtx.kind === 'att' ? '实际提交材料' : '评价要点';
    maskEl.querySelector('#snTitle').textContent = isGlobal
      ? '范例库上传与删除'
      : (curCtx.tab === 'clause' ? ('条文 ' + cid + ' · ' + kindLabel + '范例') : ('条文 ' + cid + ' · 范例库导入与管理'));
    var tot = totalCount();
    maskEl.querySelector('#snSub').textContent = '当前规范已存：评价要点 ' + tot.ev + ' 条 · 实际提交材料 ' + tot.att + ' 条';
    var body = maskEl.querySelector('#snBody');
    if (previewState) {
      renderImportPreview(body);
    } else if (curCtx.tab === 'clause') {
      renderClauseTab(body);
    } else {
      renderManageTab(body);
    }
    var bodyNext = maskEl.querySelector('#snBody');
    if (bodyNext) bodyNext.setAttribute('data-sn-ready', '1');
    if (focusSel) {
      var focusEl = null;
      try { focusEl = maskEl.querySelector(focusSel); } catch (eFocus) { }
      if (focusEl && focusEl.focus) {
        try { focusEl.focus({ preventScroll: true }); }
        catch (eFocus2) { try { focusEl.focus(); } catch (eFocus3) { } }
      }
    }
    if (bodyNext && keepView) bodyNext.scrollTop = keepScroll;
  }

  function renderClauseTab(body) {
    var cid = curCtx.clauseId, kind = curCtx.kind;
    var btOn = btModeOn();
    var want = curProjectBt();
    var rawList = ((CACHE[kind] && CACHE[kind][cid]) || []).slice();
    var baseList = btOn ? rawList.filter(function (it) { return btVisible(itemBt(it), want); }) : rawList;
    if (btOn) {
      baseList.sort(function (a, b) {
        return (BT_ORDER[itemBt(a)] || 0) - (BT_ORDER[itemBt(b)] || 0);
      });
    }
    var btView = btOn ? (curCtx.btView == null ? 'all' : String(curCtx.btView)) : 'all';
    var allList = baseList;
    if (btOn && want !== 'r' && want !== 'p' && btView !== 'all') {
      allList = baseList.filter(function (it) { return itemBt(it) === btView; });
    }
    var kw = String(curCtx.kw || '').trim().toLowerCase();
    var curVal = (ADAPTER && ADAPTER.getValue) ? String(ADAPTER.getValue(cid, kind) || '').trim() : '';
    var hasCur = !!curVal;
    var h = '<div class="sn-bar">' +
      '<div class="sn-kind-sw">' +
        '<button type="button" class="btn sm ' + (kind === 'ev' ? 'primary' : 'ghost') + '" data-sn-kind="ev">评价要点 (' + bucketCount('ev', cid) + ')</button>' +
        '<button type="button" class="btn sm ' + (kind === 'att' ? 'primary' : 'ghost') + '" data-sn-kind="att">实际提交材料 (' + bucketCount('att', cid) + ')</button>' +
      '</div>' +
      '<input class="sn-search" id="snSearch" placeholder="按项目名或关键词过滤…" value="' + esc(curCtx.kw) + '">' +
      '</div>';

    if (btOn) {
      if (want === 'r' || want === 'p') {
        var legacyN = rawList.filter(function (it) { return itemBt(it) === ''; }).length;
        h += '<div class="sn-bt-hint">当前项目为「' + esc(BT_LABEL[want]) + '」，仅显示' + esc(BT_LABEL[want]) +
          '范例' + (legacyN ? ('；另有 ' + legacyN + ' 条未分类旧范例一并显示，可在「导入历史项目与管理」重新归类') : '') + '。</div>';
      } else if (want === 'm') {
        h += '<div class="sn-bt-hint">当前项目为「住宅+公建混合」：住宅建筑范例用于住宅部分，公共建筑范例用于公建部分，套用时只更新对应部分、不影响另一类内容。</div>';
      } else {
        h += '<div class="sn-bt-hint">当前项目尚未选择建筑类型：住宅建筑与公共建筑范例均会显示，可按下方类型筛选。</div>';
      }
      if (want !== 'r' && want !== 'p') {
        var btCounts = { all: baseList.length, r: 0, p: 0, m: 0, '': 0 };
        baseList.forEach(function (it) { var b0 = itemBt(it); btCounts[b0] = (btCounts[b0] || 0) + 1; });
        var btOpts = [['all', '全部'], ['r', BT_LABEL.r], ['p', BT_LABEL.p], ['m', BT_LABEL.m], ['', BT_LABEL['']]];
        h += '<div class="sn-bt-bar">' + btOpts.map(function (o) {
          if (o[0] !== 'all' && !btCounts[o[0]]) return '';
          return '<button type="button" class="btn sm ' + (btView === o[0] ? 'primary' : 'ghost') +
            '" data-sn-btview="' + o[0] + '">' + esc(o[1]) + ' (' + btCounts[o[0]] + ')</button>';
        }).join('') + '</div>';
      }
    }

    var searchHayList = [];
    if (allList.length) {
      h += '<div class="sn-list" id="snClauseList">' + allList.map(function (it) {
        var b0 = itemBt(it);
        var preview = snippetDisplay(kind, cid, it.text || '');
        var shortTxt = preview;
        var searchHay = (btOn ? (BT_LABEL[b0] + '\n') : '') + String(it.title || '') + '\n' + String(it.text || '') + '\n' + preview;
        searchHayList.push(searchHay.toLowerCase().replace(/\s+/g, ' '));
        var scopeTip = (want === 'm' && (b0 === 'r' || b0 === 'p'))
          ? ' title="仅套用到' + BT_LABEL[b0] + '部分，另一类内容保持不变"' : '';
        var btSel = btOn
          ? '<select class="sn-bt-sel" data-sn-setbt="' + esc(it.id) + '" title="适用建筑类型（修改后按类型归档）">' + btOptionsHtml(b0) + '</select>'
          : '';
        return '<div class="sn-item" data-sn-id="' + esc(it.id) + '">' +
          '<div class="sn-item-hd">' +
            '<div class="sn-item-hd-l">' + btSel + '<b class="sn-item-title">' + esc(it.title) + '</b></div>' +
            '<div class="sn-item-ops">' +
              (hasCur
                ? '<button type="button" class="btn sm primary" data-sn-act="append"' + scopeTip + '>追加</button>' +
                  '<button type="button" class="btn sm ghost" data-sn-act="replace"' + scopeTip + '>替换</button>'
                : '<button type="button" class="btn sm primary" data-sn-act="replace"' + scopeTip + '>填入</button>') +
              '<button type="button" class="btn sm ghost" data-sn-act="edit" title="修改这条范例的正文（不会改动当前报告）">编辑</button>' +
              '<button type="button" class="btn sm ghost" data-sn-act="del">删除</button>' +
            '</div>' +
          '</div>' +
          '<pre class="sn-item-txt">' + esc(shortTxt) + '</pre>' +
        '</div>';
      }).join('') + '</div>';
    }
    var scopeLabel = btOn ? (want === 'r' ? BT_LABEL.r : want === 'p' ? BT_LABEL.p : '') : '';
    var noSavedMsg = '本条暂未保存' + (scopeLabel || '') + (kind === 'att' ? '实际提交材料' : '评价要点') + '范例。';
    var emptyMsg = allList.length ? '没有匹配的范例。' : (baseList.length ? '当前分类下没有范例。' : noSavedMsg);
    h += '<div class="sn-empty" id="snSearchEmpty"' + (allList.length ? ' hidden' : '') + '>' +
      '<span class="sn-empty-msg">' + esc(kw ? '没有匹配的范例。' : emptyMsg) + '</span>' +
      '<div style="margin-top:10px">' +
        '<button type="button" class="btn sm primary" id="snGoImport">从历史项目导入（.gbr / .docx / .pdf）</button>' +
      '</div></div>';
    body.innerHTML = h;

    body.querySelectorAll('[data-sn-kind]').forEach(function (b) {
      b.addEventListener('click', function () {
        curCtx.kind = b.getAttribute('data-sn-kind');
        renderModal();
      });
    });
    body.querySelectorAll('[data-sn-btview]').forEach(function (b) {
      b.addEventListener('click', function () {
        var vBv = b.getAttribute('data-sn-btview');
        curCtx.btView = vBv == null ? 'all' : vBv;
        renderModal();
      });
    });
    var si = body.querySelector('#snSearch');
    var searchCardEls = body.querySelectorAll('.sn-item[data-sn-id]');
    function applyClauseFilter() {
      var q = String((si ? si.value : curCtx.kw) || '').trim().toLowerCase();
      var shownN = 0;
      for (var fi = 0; fi < searchCardEls.length; fi++) {
        var el = searchCardEls[fi];
        var hit = !q || String(searchHayList[fi] || '').indexOf(q) >= 0;
        el.hidden = !hit;
        if (hit) shownN++;
      }
      var emptyEl = body.querySelector('#snSearchEmpty');
      if (emptyEl) {
        emptyEl.hidden = shownN > 0;
        var msgEl = emptyEl.querySelector('.sn-empty-msg');
        if (msgEl) msgEl.textContent = (!allList.length && !q) ? emptyMsg : '没有匹配的范例。';
      }
    }
    if (si) {
      var composing = false;
      si.addEventListener('compositionstart', function () { composing = true; });
      si.addEventListener('compositionend', function () {
        composing = false;
        curCtx.kw = si.value;
        applyClauseFilter();
      });
      si.addEventListener('input', function (e) {
        if (composing || (e && e.isComposing)) return;
        curCtx.kw = si.value;
        applyClauseFilter();
      });
      applyClauseFilter();
    }
    var goImp = body.querySelector('#snGoImport');
    if (goImp) goImp.addEventListener('click', function () { curCtx.tab = 'manage'; renderModal(); });

    body.querySelectorAll('[data-sn-setbt]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var itemEl = sel.closest('[data-sn-id]');
        var id0 = itemEl && itemEl.getAttribute('data-sn-id');
        if (id0) changeSnippetBt(kind, cid, id0, sel.value);
      });
    });
    body.querySelectorAll('[data-sn-act]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var itemEl = btn.closest('[data-sn-id]');
        var id = itemEl && itemEl.getAttribute('data-sn-id');
        var act = btn.getAttribute('data-sn-act');
        var arr = (CACHE[kind] && CACHE[kind][cid]) || [];
        var rec = arr.find(function (x) { return x.id === id; });
        if (!rec) return;
        if (act === 'append' || act === 'replace') {
          doApplySnippet(cid, kind, rec, act);
          closeModal();
        } else if (act === 'edit') {
          openSnippetEditor(itemEl, kind, cid, id, rec);
        } else if (act === 'del') {
          if (!window.confirm('确认删除这条范例「' + rec.title + '」？')) return;
          try {
            var rd = await root.GBApi.snippets.remove(kind, cid, id);
            if (rd && rd.ok && rd.data) CACHE = { ev: rd.data.ev || {}, att: rd.data.att || {} };
            else if (rd && rd.error) snToast('删除失败：' + rd.error);
          } catch (eDl) { snToast('删除失败：' + ipcErrText(eDl)); }
          renderModal();
        }
      });
    });
  }

  function doApplySnippet(cid, kind, rec, mode) {
    if (!ADAPTER || !ADAPTER.applyValue || !ADAPTER.snapshot || !ADAPTER.restore) return;
    var snap = ADAPTER.snapshot(cid, kind);
    /* 兼容旧版范例库里已存入的重复材料：套用时再清洗一次；50378 等结构化规范可自定义清洗 */
    var rawText = (ADAPTER && typeof ADAPTER.cleanSnippetText === 'function')
      ? ADAPTER.cleanSnippetText(kind, rec.text)
      : (kind === 'ev' ? rec.text : cleanAttLines(rec.text));
    var text = applyPlaceholders(rawText);
    if (kind === 'att' && mode === 'append' && ADAPTER.getValue) {
      var have = Object.create(null);
      String(ADAPTER.getValue(cid, 'att') || '').split('\n').forEach(function (x) { var k = x.replace(/[\s\u3000]+/g, ''); if (k) have[k] = 1; });
      var incoming = String(text || '').split('\n').filter(function (x) { return x && x.replace(/[\s\u3000]+/g, ''); });
      if (incoming.length && incoming.every(function (x) { return have[x.replace(/[\s\u3000]+/g, '')]; })) {
        if (ADAPTER.toast) ADAPTER.toast('当前已有相同材料，未重复追加');
        return;
      }
    }
    var applied = ADAPTER.applyValue(cid, kind, text, mode, MAX_ATT_ROWS, { bt: btModeOn() ? itemBt(rec) : '' });
    if (!applied) return;
    var postSnap = ADAPTER.snapshot(cid, kind);
    var modeTxt = mode === 'append' ? '已追加' : '已填入';
    showUndoToast(modeTxt + (kind === 'att' ? '材料范例' : '评价要点范例') + '「' + rec.title + '」', function () {
      return ADAPTER.restore(snap, postSnap);
    });
  }

  /* 在范例卡片内直接改正文：工业规范纯文本、50378 非结构化纯文本都可改；
     50378 结构化 JSON 范例不允许改成普通文本，避免破坏字段/表格结构。 */
  function isStructuredSnippet(text) {
    var s = String(text == null ? '' : text).trim();
    return s.indexOf('@@GB50378_EV@@') === 0 || s.indexOf('@@GB50378_ATT@@') === 0;
  }
  function openSnippetEditor(itemEl, kind, cid, id, rec) {
    if (!itemEl || !rec) return;
    if (itemEl.querySelector('.sn-edit-wrap')) return;
    var raw = String(rec.text || '');
    if (isStructuredSnippet(raw)) {
      snToast('这是 50378 结构化范例，不能直接改原文；请套用到报告改好后，用「存为范例」重新保存');
      return;
    }
    var pre = itemEl.querySelector('.sn-item-txt');
    if (!pre) return;
    pre.hidden = true;
    var wrap = document.createElement('div');
    wrap.className = 'sn-edit-wrap';
    var ta = document.createElement('textarea');
    ta.className = 'sn-edit-ta';
    ta.spellcheck = false;
    ta.value = raw;
    var ops = document.createElement('div');
    ops.className = 'sn-edit-ops';
    ops.innerHTML = '<span class="sn-edit-hint">只修改这条范例的正文，不会改动当前报告</span>' +
      '<button type="button" class="btn sm ghost" data-sn-edit-cancel="1">取消</button>' +
      '<button type="button" class="btn sm primary" data-sn-edit-save="1">保存</button>';
    wrap.appendChild(ta);
    wrap.appendChild(ops);
    if (pre.parentNode) pre.parentNode.insertBefore(wrap, pre.nextSibling);
    function fit() {
      try {
        ta.style.height = 'auto';
        ta.style.height = Math.max(120, Math.min(560, ta.scrollHeight + 4)) + 'px';
      } catch (eFit) { }
    }
    ta.addEventListener('input', fit);
    fit();
    try { ta.focus(); } catch (eFocus) { }
    ops.querySelector('[data-sn-edit-cancel]').addEventListener('click', function () { renderModal(); });
    var saveBtn = ops.querySelector('[data-sn-edit-save]');
    saveBtn.addEventListener('click', async function () {
      var next = String(ta.value || '').replace(/\r\n?/g, '\n').trim();
      if (!next) { snToast('范例内容不能为空'); try { ta.focus(); } catch (eF) { } return; }
      if (next === raw.trim()) { snToast('内容没有变化'); return; }
      saveBtn.disabled = true;
      try {
        var r = await root.GBApi.snippets.update(kind, cid, id, { text: next });
        if (r && r.ok) {
          if (r.data) CACHE = { ev: r.data.ev || {}, att: r.data.att || {} };
          snToast('范例正文已保存');
          renderModal();
        } else {
          saveBtn.disabled = false;
          snToast('保存失败：' + ((r && r.error) || '未知错误'));
        }
      } catch (eUp) {
        saveBtn.disabled = false;
        snToast('保存失败：' + ipcErrText(eUp));
      }
    });
  }

  function renderManageTab(body) {
    var onlyCid = String(curCtx.clauseId || '').trim();
    var scopeTip = onlyCid ? ('当前为条文 <b>' + esc(onlyCid) + '</b> 的范例库，上传/导入只提取并入库本条文的内容，不会带入其它条文。') : '';
    var h = '<div class="sn-manage">' +
      '<div class="sn-mcard">' +
        '<h4>1. 从历史项目批量上传（纯离线）</h4>' +
        (scopeTip ? '<p>' + scopeTip + '</p>' :
          '<p>支持多选历史 <b>.gbr</b> 项目文件、外部手工写的 <b>.docx</b> 自评估报告、以及文字版 <b>.pdf</b> 报告；解析后可自由勾选只导「评价要点」或「实际提交材料」，自动跳过重复内容，不会改动当前正在写的报告。</p>') +
        '<div class="sn-mbtns">' +
          '<button type="button" class="btn primary" id="snPickSources">选择历史文件上传（.gbr / .docx / .pdf）' + (onlyCid ? '（仅 ' + esc(onlyCid) + '）' : '') + '</button>' +
          '<button type="button" class="btn ghost" id="snFromCurrent">从当前打开的报告沉淀' + (onlyCid ? '（仅 ' + esc(onlyCid) + '）' : '') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="sn-mcard">' +
        '<h4>2. 本机保存与分享（范例包 .json）</h4>' +
        (onlyCid ? '<p>范例库只保存在本机，不上传云端、不自动同步。仅导入范例包中条文 <b>' + esc(onlyCid) + '</b> 的范例，同一条文按正文自动去重合并。</p>' :
          '<p>范例库只保存在本机，不上传云端、不自动同步。要分享给同事：点「导出范例包 (.json)」发给对方，对方用「导入范例包 (.json)」合并到自己的本机范例库；导入时按同条文正文自动去重，不会覆盖已有范例。</p>') +
        '<div class="sn-mbtns">' +
          '<button type="button" class="btn ghost" id="snExportPack">导出范例包 (.json)</button>' +
          '<button type="button" class="btn ghost" id="snImportPack">导入范例包 (.json)' + (onlyCid ? '（仅 ' + esc(onlyCid) + '）' : '') + '</button>' +
        '</div>' +
      '</div>';

    var allRows = [];
    if (!curCtx.clauseId) {
      var btOnM = btModeOn();
      ['ev', 'att'].forEach(function (kind) {
        Object.keys(CACHE[kind] || {}).forEach(function (cid0) {
          var arr = CACHE[kind][cid0];
          if (!Array.isArray(arr)) return;
          arr.forEach(function (it) {
            if (it) allRows.push({ kind: kind, cid: cid0, id: it.id, title: it.title || '未命名', text: String(it.text || ''), bt: itemBt(it) });
          });
        });
      });
      allRows.sort(function (a, b) {
        var cxm = String(a.cid).localeCompare(String(b.cid), 'zh-CN', { numeric: true });
        if (cxm) return cxm;
        if (a.kind !== b.kind) return a.kind === 'ev' ? -1 : 1;
        return String(a.title).localeCompare(String(b.title), 'zh-CN');
      });
      var manageBt = btOnM ? (curCtx.manageBt == null ? 'all' : String(curCtx.manageBt)) : 'all';
      var visibleRows = (btOnM && manageBt !== 'all')
        ? allRows.filter(function (x) { return x.bt === manageBt; })
        : allRows;
      /* 按项目分组：同一入库项目的评价要点/实际提交材料放在同一组，可单独删除整个项目 */
      var groupMap = Object.create(null), groups = [], allProjMap = Object.create(null);
      allRows.forEach(function (it) { allProjMap[projGroupKey(it.title)] = 1; });
      visibleRows.forEach(function (it) {
        var key = projGroupKey(it.title);
        if (!groupMap[key]) {
          groupMap[key] = { key: key, title: key, rows: [] };
          groups.push(groupMap[key]);
        }
        groupMap[key].rows.push(it);
      });
      groups.sort(function (a, b) { return String(a.title).localeCompare(String(b.title), 'zh-CN'); });
      groups.forEach(function (g) {
        var byKey = Object.create(null), evN = 0, attN = 0;
        allRows.forEach(function (it) {
          if (projGroupKey(it.title) !== g.key) return;
          byKey[it.cid] = 1;
          if (it.kind === 'att') attN++; else evN++;
        });
        g.totalN = evN + attN;
        g.evN = evN;
        g.attN = attN;
        g.cidN = Object.keys(byKey).length;
      });
      var manageProj = (curCtx.manageProj == null || curCtx.manageProj === '') ? 'all' : String(curCtx.manageProj);
      var projIdx = -1;
      for (var pi0 = 0; pi0 < groups.length; pi0++) if (groups[pi0].key === manageProj) { projIdx = pi0; break; }
      if (manageProj !== 'all' && projIdx < 0) { manageProj = 'all'; curCtx.manageProj = 'all'; }
      var shownGroups = manageProj === 'all' ? groups : groups.filter(function (g) { return g.key === manageProj; });
      var rowsHtmlOf = function (list) {
        return list.map(function (it) {
          var shown = snippetDisplay(it.kind, it.cid, it.text);
          var shortTxt = shown;
          return '<div class="sn-item" data-sn-gitem="1" data-sn-gkind="' + esc(it.kind) + '" data-sn-gcid="' + esc(it.cid) + '" data-sn-gid="' + esc(it.id) + '">' +
            '<div class="sn-item-hd">' +
              '<b class="sn-item-title"><span class="sn-tag ' + it.kind + '">' + (it.kind === 'att' ? '实际提交材料' : '评价要点') + '</span>　' + esc(it.cid) + ' · ' + esc(it.title) + '</b>' +
              '<div class="sn-item-ops">' +
                (btOnM ? '<select class="sn-bt-sel" data-sn-gsetbt="' + esc(it.id) + '" title="适用建筑类型（修改后按类型归档）">' + btOptionsHtml(it.bt) + '</select>' : '') +
                '<button type="button" class="btn sm ghost" data-sn-ga="edit" title="修改这条范例的正文（不会改动当前报告）">编辑</button>' +
                '<button type="button" class="btn sm ghost sn-del-one" data-sn-ga="del">删除</button>' +
              '</div>' +
            '</div>' +
            '<pre class="sn-item-txt">' + esc(shortTxt) + '</pre>' +
          '</div>';
        }).join('');
      };
      var groupsHtml = shownGroups.map(function (g) {
        var totalN = g.totalN, cidN = g.cidN, evN = g.evN, attN = g.attN;
        return '<div class="sn-proj" data-sn-proj="1" data-sn-ptitle="' + esc(g.title) + '">' +
          '<div class="sn-proj-hd">' +
            '<div class="sn-proj-hd-l"><b class="sn-proj-title">' + esc(g.title) + '</b>' +
              '<span class="sn-proj-meta">共 ' + totalN + ' 条 · ' + cidN + ' 个条文（评价要点 ' + evN + ' 条 / 实际提交材料 ' + attN + ' 条）' +
              (g.rows.length !== totalN ? ' · 当前筛选显示 ' + g.rows.length + ' 条' : '') + '</span></div>' +
            '<div class="sn-item-ops">' +
              '<button type="button" class="btn sm ghost sn-rename-proj" data-sn-renameproj="1" title="修改项目名称，该项目下所有条文的范例一起改名">项目改名</button>' +
              '<button type="button" class="btn sm ghost sn-del-proj" data-sn-delproj="1">删除该项目</button>' +
            '</div>' +
          '</div>' +
          '<div class="sn-list">' + rowsHtmlOf(g.rows) + '</div>' +
        '</div>';
      }).join('');
      /* 项目选择栏：长列表无需一路往下滚，可直接选项目或按上一/下一项目快速切换 */
      var projBar = '';
      if (groups.length) {
        var pOpts = '<option value="all"' + (manageProj === 'all' ? ' selected' : '') + '>全部项目（' + groups.length + ' 个项目 · ' + visibleRows.length + ' 条）</option>' +
          groups.map(function (g) {
            return '<option value="' + esc(g.key) + '"' + (manageProj === g.key ? ' selected' : '') + '>' +
              esc(g.title) + '（' + g.totalN + ' 条）</option>';
          }).join('');
        var posTxt = manageProj === 'all' ? ('共 ' + groups.length + ' 个项目') : ((projIdx + 1) + ' / ' + groups.length + ' 个项目');
        var prevOn = projIdx > 0;
        var nextOn = manageProj === 'all' ? groups.length > 1 : (projIdx >= 0 && projIdx < groups.length - 1);
        projBar = '<div class="sn-proj-bar">' +
          '<label for="snProjSel">项目选择</label>' +
          '<select id="snProjSel" class="sn-proj-sel" aria-label="选择要查看的范例项目">' + pOpts + '</select>' +
          '<button type="button" class="btn sm ghost" id="snProjPrev"' + (prevOn ? '' : ' disabled') + '>上一项目</button>' +
          '<button type="button" class="btn sm ghost" id="snProjNext"' + (nextOn ? '' : ' disabled') + '>下一项目</button>' +
          '<span class="sn-proj-pos">' + esc(posTxt) + '</span>' +
          '</div>';
      }
      var mBtBar = '';
      if (btOnM) {
        var mCounts = { r: 0, p: 0, m: 0, '': 0 };
        allRows.forEach(function (x) { mCounts[x.bt] = (mCounts[x.bt] || 0) + 1; });
        var mOpts = [['all', '全部'], ['r', BT_LABEL.r], ['p', BT_LABEL.p], ['m', BT_LABEL.m], ['', BT_LABEL['']]];
        mBtBar = '<div class="sn-bt-bar">' + mOpts.map(function (o) {
          if (o[0] !== 'all' && !mCounts[o[0]]) return '';
          var n0 = o[0] === 'all' ? allRows.length : mCounts[o[0]];
          return '<button type="button" class="btn sm ' + (manageBt === o[0] ? 'primary' : 'ghost') +
            '" data-sn-mbt="' + o[0] + '">' + esc(o[1]) + ' (' + n0 + ')</button>';
        }).join('') + '</div>';
      }
      var projTotal = Object.keys(allProjMap).length;
      var manageEmptyMsg = allRows.length ? '当前分类下暂无范例。' : '当前范例库为空，可从上方选择历史文件上传。';
      h += '<div class="sn-mcard">' +
        '<div class="sn-mcard-hd">' +
          '<h4>3. 已入库范例总览（' + allRows.length + ' 条 · ' + projTotal + ' 个项目）</h4>' +
          (allRows.length ? '<button type="button" class="btn sm ghost sn-del-all" id="snClearAll">清空全部</button>' : '') +
        '</div>' +
        '<p>按来源项目分组，可从上方项目栏直接切换项目，可按项目改名（该项目下所有条文一起改），或只删除某个项目的全部范例，不影响其他项目；' +
          (btOnM ? '住宅建筑与公共建筑范例分开归档，可按类型筛选、逐条重新归类或删除；' : '') +
          '删除后不可恢复。</p>' +
        projBar + mBtBar +
        (allRows.length
          ? (visibleRows.length ? '<div class="sn-projs">' + groupsHtml + '</div>' : '<div class="sn-empty">' + esc(manageEmptyMsg) + '</div>')
          : '<div class="sn-empty">当前范例库为空，可从上方选择历史文件上传。</div>') +
      '</div>';
    }

    h += '</div>';
    body.innerHTML = h;

    body.querySelector('#snPickSources').addEventListener('click', handlePickSources);
    body.querySelector('#snFromCurrent').addEventListener('click', handleFromCurrent);
    body.querySelector('#snExportPack').addEventListener('click', async function () {
      try {
        var r = await root.GBApi.snippets.exportPack();
        if (r && r.ok) snToast('已导出范例包：' + r.path);
        else if (r && !r.canceled) snToast('导出失败：' + (r.error || '未知错误'));
      } catch (eEx) { snToast('导出失败：' + ipcErrText(eEx)); }
    });
    body.querySelector('#snImportPack').addEventListener('click', async function () {
      var onlyCid = String(curCtx.clauseId || '').trim();
      try {
        var r = await root.GBApi.snippets.importPack(onlyCid);
        if (r && r.ok) {
          if (r.data) CACHE = { ev: r.data.ev || {}, att: r.data.att || {} };
          snToast('范例包导入完成' + (onlyCid ? '（仅条文 ' + onlyCid + '）' : '') + '：' + addResultText(r));
          renderModal();
        } else if (r && !r.canceled) {
          snToast('导入失败：' + (r.error || '未知错误'));
        }
      } catch (eIm) { snToast('导入失败：' + ipcErrText(eIm)); }
    });
    body.querySelectorAll('[data-sn-mbt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var vMb = btn.getAttribute('data-sn-mbt');
        curCtx.manageBt = vMb == null ? 'all' : vMb;
        renderModal();
      });
    });
    var projSel = body.querySelector('#snProjSel');
    if (projSel) projSel.addEventListener('change', function () {
      curCtx.manageProj = projSel.value || 'all';
      renderModal();
      var sb = document.querySelector('#snBody');
      if (sb) sb.scrollTop = 0;
    });
    var projPrev = body.querySelector('#snProjPrev');
    var projNext = body.querySelector('#snProjNext');
    function stepProj(dir) {
      if (!groups.length) return;
      var curKey = (curCtx.manageProj == null || curCtx.manageProj === '') ? 'all' : String(curCtx.manageProj);
      var idx = -1;
      for (var si = 0; si < groups.length; si++) if (groups[si].key === curKey) { idx = si; break; }
      var nextIdx;
      if (idx < 0) nextIdx = dir > 0 ? 0 : groups.length - 1;
      else {
        nextIdx = idx + dir;
        if (nextIdx < 0) nextIdx = 0;
        if (nextIdx >= groups.length) nextIdx = groups.length - 1;
      }
      if (nextIdx === idx) return;
      curCtx.manageProj = groups[nextIdx].key;
      renderModal();
      var sb = document.querySelector('#snBody');
      if (sb) sb.scrollTop = 0;
    }
    if (projPrev) projPrev.addEventListener('click', function () { stepProj(-1); });
    if (projNext) projNext.addEventListener('click', function () { stepProj(1); });
    body.querySelectorAll('[data-sn-gsetbt]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var itemEl = sel.closest('[data-sn-gitem]');
        if (!itemEl) return;
        changeSnippetBt(itemEl.getAttribute('data-sn-gkind') || 'ev', itemEl.getAttribute('data-sn-gcid') || '',
          itemEl.getAttribute('data-sn-gid') || '', sel.value);
      });
    });
    body.querySelectorAll('[data-sn-ga="edit"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var itemEl = btn.closest('[data-sn-gitem]');
        if (!itemEl) return;
        var kind = itemEl.getAttribute('data-sn-gkind') || 'ev';
        var cid0 = itemEl.getAttribute('data-sn-gcid') || '';
        var id0 = itemEl.getAttribute('data-sn-gid') || '';
        var arr = (CACHE[kind] && CACHE[kind][cid0]) || [];
        var rec = arr.find(function (x) { return x.id === id0; });
        if (rec) openSnippetEditor(itemEl, kind, cid0, id0, rec);
      });
    });
    body.querySelectorAll('[data-sn-renameproj="1"]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var card = btn.closest('[data-sn-proj]');
        if (!card) return;
        var oldTitle = card.getAttribute('data-sn-ptitle') || '';
        var nextTitle = await snPrompt('修改项目名称（该项目下所有条文的范例会一起改名）：', oldTitle);
        if (nextTitle == null) return;
        nextTitle = String(nextTitle).replace(/\s+/g, ' ').trim();
        if (!nextTitle) { snToast('项目名称不能为空'); return; }
        if (nextTitle === projGroupKey(oldTitle)) return;
        try {
          var rp = await root.GBApi.snippets.renameProject(oldTitle, nextTitle);
          if (rp && rp.ok) {
            if (rp.data) CACHE = { ev: rp.data.ev || {}, att: rp.data.att || {} };
            else await refreshCache();
            var renamedTitle = rp.title || nextTitle;
            if (curCtx.manageProj && curCtx.manageProj === oldTitle) curCtx.manageProj = renamedTitle;
            snToast('已修改项目名称');
            renderModal();
          } else {
            snToast('改名失败：' + ((rp && rp.error) || '未知错误'));
          }
        } catch (eRn) { snToast('改名失败：' + ipcErrText(eRn)); }
      });
    });
    body.querySelectorAll('[data-sn-ga="del"]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var itemEl = btn.closest('[data-sn-gitem]');
        if (!itemEl) return;
        var kind = itemEl.getAttribute('data-sn-gkind') || 'ev';
        var cid0 = itemEl.getAttribute('data-sn-gcid') || '';
        var id0 = itemEl.getAttribute('data-sn-gid') || '';
        var label = kind === 'att' ? '实际提交材料' : '评价要点';
        if (!window.confirm('确认删除条文 ' + cid0 + ' 的这条' + label + '范例？')) return;
        try {
          var rd = await root.GBApi.snippets.remove(kind, cid0, id0);
          if (rd && rd.ok && rd.data) CACHE = { ev: rd.data.ev || {}, att: rd.data.att || {} };
          else if (rd && rd.error) snToast('删除失败：' + rd.error);
        } catch (eDl2) { snToast('删除失败：' + ipcErrText(eDl2)); }
        renderModal();
      });
    });
    body.querySelectorAll('[data-sn-delproj="1"]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var card = btn.closest('[data-sn-proj]');
        if (!card) return;
        var title = card.getAttribute('data-sn-ptitle') || '';
        var key = projGroupKey(title);
        var total = 0, evN = 0, attN = 0;
        ['ev', 'att'].forEach(function (kind) {
          Object.keys(CACHE[kind] || {}).forEach(function (cid0) {
            (CACHE[kind][cid0] || []).forEach(function (it) {
              if (it && projGroupKey(it.title) === key) {
                total++;
                if (kind === 'ev') evN++; else attN++;
              }
            });
          });
        });
        if (!total) { renderModal(); return; }
        if (!window.confirm('确认删除项目「' + title + '」的全部范例？共 ' + total + ' 条（评价要点 ' + evN + ' 条、实际提交材料 ' + attN + ' 条），其他项目不受影响，删除后不可恢复。')) return;
        try {
          var rp = await root.GBApi.snippets.deleteProject(title);
          if (rp && rp.ok) {
            if (rp.data) CACHE = { ev: rp.data.ev || {}, att: rp.data.att || {} };
            else await refreshCache();
            if (rp.removed > 0) snToast('已删除项目「' + title + '」的 ' + rp.removed + ' 条范例');
            else snToast('该项目下已没有范例');
          } else {
            snToast('删除失败：' + ((rp && rp.error) || '未知错误'));
          }
        } catch (eDp) { snToast('删除失败：' + ipcErrText(eDp)); }
        renderModal();
      });
    });
    var clearBtn = body.querySelector('#snClearAll');
    if (clearBtn) clearBtn.addEventListener('click', async function () {
      var snapRows = [];
      ['ev', 'att'].forEach(function (kind) {
        Object.keys(CACHE[kind] || {}).forEach(function (cid0) {
          (CACHE[kind][cid0] || []).forEach(function (it) {
            if (it && it.id) snapRows.push({ kind: kind, cid: cid0, id: it.id });
          });
        });
      });
      if (!snapRows.length) return;
      if (!window.confirm('确认清空当前规范的全部范例？共 ' + snapRows.length + ' 条，删除后不可恢复。')) return;
      try {
        var rc = await root.GBApi.snippets.clear();
        if (rc && rc.ok) {
          if (rc.data) CACHE = { ev: rc.data.ev || {}, att: rc.data.att || {} };
          else await refreshCache();
          snToast('已清空范例库');
        } else {
          snToast('清空失败：' + ((rc && rc.error) || '未知错误'));
        }
      } catch (eCl) { snToast('清空失败：' + ipcErrText(eCl)); }
      renderModal();
    });
  }

  function handleFromCurrent() {
    if (!ADAPTER || !ADAPTER.extractCurrentReport) return;
    var parsed = ADAPTER.extractCurrentReport();
    var onlyCid = String(curCtx.clauseId || '').trim();
    var evObj = parsed.ev || {}, attObj = parsed.att || {};
    if (onlyCid) {
      var evOne = {}, attOne = {};
      if (evObj[onlyCid]) evOne[onlyCid] = evObj[onlyCid];
      if (attObj[onlyCid]) attOne[onlyCid] = attObj[onlyCid];
      evObj = evOne; attObj = attOne;
    }
    var curBtParsed = btModeOn() ? normBt(parsed.buildingType) : '';
    var curBt0 = curBtParsed || curProjectBt();
    var items = buildPreviewItems([{
      name: onlyCid ? '当前报告（仅 ' + onlyCid + '）' : '当前报告',
      title: parsed.projectName || '当前项目',
      bt: curBt0,
      btAuto: !!curBtParsed,
      status: 'ok',
      ev: evObj,
      att: attObj
    }]);
    if (!items.items.length) {
      if (ADAPTER.toast) ADAPTER.toast(onlyCid ? ('当前报告的本条文（' + onlyCid + '）还没有已填的评价要点或实际提交材料') : '当前报告还没有已填的评价要点或实际提交材料');
      return;
    }
    previewState = items;
    renderModal();
  }

  var PICK_JOB_SEQ = 0;
  async function handlePickSources() {
    if (!hasApi() || !ADAPTER) return;
    cancelActivePickJob();
    var jobId = 'sn' + Date.now() + '_' + (++PICK_JOB_SEQ);
    activePickJobId = jobId;
    var jobCtx = curCtx;
    var pickBtn = root.document ? root.document.querySelector('#snPickSources') : null;
    var pickBtnOrig = pickBtn ? pickBtn.textContent : '';
    var cancelBtn = null, cancelPending = false, offProgress = null;
    function setPickText(txt) {
      if (!pickBtn) return;
      txt = String(txt || '');
      if (txt.length > 48) txt = txt.slice(0, 47) + '…';
      pickBtn.textContent = txt;
    }
    function jobStillOpen() {
      return curCtx === jobCtx && !!curCtx && curCtx.tab === 'manage' && !!maskEl && !maskEl.hidden;
    }
    function clearPickBusy() {
      if (activePickJobId === jobId) activePickJobId = '';
      if (offProgress) { try { offProgress(); } catch (eOff) { } offProgress = null; }
      if (pickBtn) { pickBtn.disabled = false; pickBtn.textContent = pickBtnOrig; }
      if (cancelBtn && cancelBtn.parentNode) cancelBtn.parentNode.removeChild(cancelBtn);
      cancelBtn = null;
    }
    if (pickBtn) { pickBtn.disabled = true; pickBtn.textContent = '正在读取历史文件…'; }
    if (pickBtn && pickBtn.parentNode) {
      cancelBtn = root.document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.id = 'snCancelPick';
      cancelBtn.className = 'btn ghost';
      cancelBtn.textContent = '取消读取';
      cancelBtn.addEventListener('click', function () {
        if (cancelPending) return;
        cancelPending = true;
        cancelBtn.disabled = true;
        cancelBtn.textContent = '正在取消…';
        if (activePickJobId === jobId) activePickJobId = '';
        try { if (root.GBApi.snippets.cancelPickSources) root.GBApi.snippets.cancelPickSources(jobId); } catch (eC) { }
      });
      pickBtn.parentNode.insertBefore(cancelBtn, pickBtn.nextSibling);
    }
    try {
      if (root.GBApi.snippets.onPickProgress) {
        offProgress = root.GBApi.snippets.onPickProgress(function (p) {
          if (!p || p.jobId !== jobId || !pickBtn) return;
          var done = Number(p.done) || 0, total = Number(p.total) || 1;
          var txt;
          if (p.phase === 'done' || done >= total) txt = '正在汇总解析结果…';
          else {
            txt = '正在读取（' + Math.min(done + 1, total) + '/' + total + '）';
            if (p.name) txt += '：' + p.name;
            if (p.phase === 'page' && p.page) txt += '（第 ' + p.page + '/' + (p.pages || '?') + ' 页）';
            if (txt.length > 48) txt = txt.slice(0, 47) + '…';
          }
          pickBtn.textContent = txt;
        });
      }
    } catch (eOn) { }
    if (ADAPTER.toast) ADAPTER.toast('正在读取并解析所选历史文件…');
    var r;
    try {
      r = await root.GBApi.snippets.pickSources(jobId);
    } catch (ePick) {
      clearPickBusy();
      if (ADAPTER.toast) ADAPTER.toast('读取失败：' + ((ePick && ePick.message) || ePick));
      return;
    }
    if (!r || !r.ok) {
      clearPickBusy();
      if (r && r.canceled) { if (jobStillOpen() && ADAPTER.toast) ADAPTER.toast('已取消读取历史文件'); return; }
      if (ADAPTER.toast) ADAPTER.toast('读取失败：' + ((r && r.error) || '未知错误'));
      return;
    }
    if (cancelPending) {
      clearPickBusy();
      if (jobStillOpen() && ADAPTER.toast) ADAPTER.toast('已取消读取历史文件');
      return;
    }
    if (!jobStillOpen()) { clearPickBusy(); return; }
    var onlyCid = String(jobCtx.clauseId || '').trim();
    var validSet = ADAPTER.validClauseIds();
    var chapterTitles = ADAPTER.chapterTitles ? ADAPTER.chapterTitles() : [];
    var sectionTitles = ADAPTER.sectionTitles ? ADAPTER.sectionTitles() : null;
    var files = r.files || [];
    var sources = [];
    try {
      for (var i = 0; i < files.length; i++) {
        if (cancelPending) {
          if (ADAPTER.toast) ADAPTER.toast('已取消解析历史文件');
          return;
        }
        if (!jobStillOpen()) return;
        var f = files[i];
        setPickText('正在解析（' + (i + 1) + '/' + files.length + '）' + (f && f.name ? ('：' + f.name) : ''));
        await new Promise(function (resolve) { setTimeout(resolve, 0); });
        if (cancelPending) {
          if (ADAPTER.toast) ADAPTER.toast('已取消解析历史文件');
          return;
        }
        if (!jobStillOpen()) return;
        if (f.status !== 'ok') {
          sources.push({ name: f.name, status: f.status, error: f.error || '无法读取' });
          continue;
        }
        if (f.unknownStd) {
          var goUnknown = window.confirm('文件「' + f.name + '」未检测到明确规范编号。\n\n是否按当前窗口规范解析并提取条文？');
          if (!goUnknown) {
            sources.push({ name: f.name, status: 'skipped', error: '用户取消（未检测到规范编号）' });
            continue;
          }
        }
        var parsed = null, modeNote = '', rawFull = '';
        if (f.ext === '.gbr' && f.gbrText) {
          parsed = ADAPTER.parseGbrText(f.gbrText);
          rawFull = f.gbrText || '';
          modeNote = '项目文件精准提取';
        } else if (f.ext === '.docx' && f.xml) {
          parsed = ADAPTER.parseDocxXml(f.xml);
          rawFull = f.plainText || '';
          var tplCnt = Object.keys((parsed && parsed.ev) || {}).length + Object.keys((parsed && parsed.att) || {}).length;
          if (!parsed || !parsed.ok || tplCnt === 0) {
            parsed = extractFromPlainText(f.plainText || '', validSet, { isPdf: false, chapterTitles: chapterTitles, sectionTitles: sectionTitles });
            modeNote = '非标模板自动降级按条文号切分';
          } else {
            modeNote = '标准模板精准提取';
          }
        } else if (f.ext === '.pdf' && (f.pdfText || (f.pageTexts && f.pageTexts.length))) {
          var pdfFull = f.pdfText || (f.pageTexts || []).join('\n\n');
          rawFull = pdfFull;
          parsed = extractFromPdf(pdfFull, validSet, { pageTexts: f.pageTexts, chapterTitles: chapterTitles, sectionTitles: sectionTitles });
          modeNote = (parsed && parsed.modeNote) || 'PDF 去断行 + 按条文号切分';
        }
        var evObj = (parsed && parsed.ev) || {};
        var attObj = (parsed && parsed.att) || {};
        if (onlyCid) {
          var evOne = {}, attOne = {};
          if (evObj[onlyCid]) evOne[onlyCid] = evObj[onlyCid];
          if (attObj[onlyCid]) attOne[onlyCid] = attObj[onlyCid];
          evObj = evOne; attObj = attOne;
          modeNote += ' · 仅提取本条文 ' + onlyCid;
        }
        var evN = Object.keys(evObj).length, attN = Object.keys(attObj).length;
        if (!evN && !attN) {
          sources.push({ name: f.name, status: 'empty', error: onlyCid ? ('未解析出本条文 ' + onlyCid + ' 的评价要点或实际提交材料') : '未解析出有效的评价要点或实际提交材料' });
        } else {
          var detBt = btModeOn() ? normBt(parsed && parsed.buildingType) : '';
          if (btModeOn() && !detBt) detBt = guessBuildingType(rawFull);
          var srcBt = btModeOn() ? (detBt || curProjectBt()) : '';
          sources.push({
            name: f.name,
            title: (parsed && parsed.projectName) || stripExt(f.name) || '历史项目',
            bt: srcBt,
            btAuto: !!detBt,
            status: 'ok',
            note: modeNote,
            ev: evObj,
            att: attObj
          });
        }
      }
      if (!jobStillOpen()) return;
      setPickText('正在汇总解析结果…');
      await new Promise(function (resolve) { setTimeout(resolve, 0); });
      if (cancelPending) {
        if (ADAPTER.toast) ADAPTER.toast('已取消解析历史文件');
        return;
      }
      if (!jobStillOpen()) return;
      previewState = buildPreviewItems(sources);
      renderModal();
    } catch (eParse) {
      if (ADAPTER.toast) ADAPTER.toast('解析历史文件失败：' + ((eParse && eParse.message) || eParse));
    } finally {
      clearPickBusy();
    }
  }

  function buildPreviewItems(sources) {
    var items = [];
    sources.forEach(function (src, si) {
      if (src.status !== 'ok') return;
      Object.keys(src.ev || {}).forEach(function (cid) {
        var t = String(src.ev[cid] || '').trim();
        if (t) items.push({ key: si + ':ev:' + cid, srcIdx: si, kind: 'ev', clauseId: cid, text: t, on: true });
      });
      Object.keys(src.att || {}).forEach(function (cid) {
        var t = String(src.att[cid] || '').trim();
        if (t) items.push({ key: si + ':att:' + cid, srcIdx: si, kind: 'att', clauseId: cid, text: t, on: true });
      });
    });
    return { sources: sources, items: items, incEv: true, incAtt: true };
  }

  function renderImportPreview(body) {
    var ps = previewState;
    var evTotal = ps.items.filter(function (x) { return x.kind === 'ev'; }).length;
    var attTotal = ps.items.filter(function (x) { return x.kind === 'att'; }).length;
    var checkedN = ps.items.filter(function (x) {
      return x.on && ((x.kind === 'ev' && ps.incEv) || (x.kind === 'att' && ps.incAtt));
    }).length;

    var h = '<div class="sn-prev-hd">' +
      '<label class="sn-chk"><input type="checkbox" id="snIncEv"' + (ps.incEv ? ' checked' : '') + '> 导入「评价要点」（' + evTotal + ' 条）</label>' +
      '<label class="sn-chk"><input type="checkbox" id="snIncAtt"' + (ps.incAtt ? ' checked' : '') + '> 导入「实际提交材料」（' + attTotal + ' 条）</label>' +
      '<span class="spacer"></span>' +
      '<span class="sn-stat">将入库 <b>' + checkedN + '</b> 条</span>' +
    '</div>';

    h += '<div class="sn-srcs">' + ps.sources.map(function (s, idx) {
      if (s.status !== 'ok') {
        return '<div class="sn-src err"><b>' + esc(s.name) + '</b><span>' + esc(s.error) + '</span></div>';
      }
      var eN = Object.keys(s.ev || {}).length, aN = Object.keys(s.att || {}).length;
      var btRow = '';
      if (btModeOn()) {
        var curSbt = normBt(s.bt);
        var btStatus = s.btAuto ? '已从报告自动识别' : (curSbt ? '按当前项目类型预选，可修改' : '未识别到建筑类型，请选择');
        btRow = '<div class="sn-src-row"><label>适用建筑类型：</label>' +
          '<select class="sn-bt-sel" data-sn-src-bt="' + idx + '">' + btOptionsHtml(curSbt, '未分类（暂不区分）') + '</select>' +
          '<span class="sn-bt-note">' + esc(btStatus) + '</span></div>';
      }
      return '<div class="sn-src ok">' +
        '<div class="sn-src-row"><b>' + esc(s.name) + '</b><span class="sn-note">' + esc(s.note || '') + ' · 要点 ' + eN + ' / 材料 ' + aN + '</span></div>' +
        btRow +
        '<div class="sn-src-row"><label>分组标签：</label><input class="sn-title-in" data-sn-src-title="' + idx + '" value="' + esc(s.title) + '" placeholder="输入项目名或公司标签"></div>' +
      '</div>';
    }).join('') + '</div>';

    var visibleN = ps.items.filter(function (x) { return (x.kind === 'ev' && ps.incEv) || (x.kind === 'att' && ps.incAtt); }).length;
    if (ps.items.length) {
      h += '<div class="sn-prev-list" id="snPrevList">' + ps.items.map(function (it) {
        var shown = snippetDisplay(it.kind, it.clauseId, it.text);
        var fullText = String(shown || '').trim();
        var kindOn = (it.kind === 'ev' && ps.incEv) || (it.kind === 'att' && ps.incAtt);
        var src0 = ps.sources[it.srcIdx];
        var prevBt = btModeOn() ? btTagHtml(src0 && src0.bt, 'data-sn-prev-bt="' + it.srcIdx + '"') : '';
        return '<label class="sn-prev-row" data-sn-prev-key="' + esc(it.key) + '" data-sn-prev-kind="' + esc(it.kind) + '"' + (kindOn ? '' : ' hidden') + '>' +
          '<input type="checkbox" data-sn-pick="' + esc(it.key) + '"' + (it.on ? ' checked' : '') + '>' +
          '<span class="sn-tag ' + it.kind + '">' + (it.kind === 'att' ? '材料' : '要点') + '</span>' +
          prevBt +
          '<b class="sn-cid">' + esc(it.clauseId) + '</b>' +
          '<span class="sn-snip" title="' + esc(fullText) + '">' + esc(fullText) + '</span>' +
        '</label>';
      }).join('') + '</div>';
    }
    h += '<div class="sn-empty" id="snPrevEmpty"' + (visibleN > 0 ? ' hidden' : '') + '>当前筛选下没有可入库的条目。</div>';

    h += '<div class="sn-prev-ft">' +
      '<button type="button" class="btn ghost" id="snPrevBack">返回</button>' +
      '<button type="button" class="btn primary" id="snPrevGo"' + (!checkedN ? ' disabled' : '') + '>确认入库（' + checkedN + ' 条）</button>' +
    '</div>';

    body.innerHTML = h;

    function updatePreviewUi() {
      var ps0 = previewState;
      if (!ps0) return;
      var checked0 = 0, visible0 = 0;
      body.querySelectorAll('.sn-prev-row[data-sn-prev-key]').forEach(function (row) {
        var key = row.getAttribute('data-sn-prev-key');
        var it = ps0.items.find(function (x) { return x.key === key; });
        if (!it) return;
        var kindOn = (it.kind === 'ev' && ps0.incEv) || (it.kind === 'att' && ps0.incAtt);
        row.hidden = !kindOn;
        if (kindOn) {
          visible0++;
          if (it.on) checked0++;
        }
        var chk = row.querySelector('input[data-sn-pick]');
        if (chk) chk.checked = !!it.on;
      });
      var emptyEl = body.querySelector('#snPrevEmpty');
      if (emptyEl) emptyEl.hidden = visible0 > 0;
      var statB = body.querySelector('.sn-stat b');
      if (statB) statB.textContent = String(checked0);
      var go = body.querySelector('#snPrevGo');
      if (go) {
        go.disabled = !checked0;
        go.textContent = '确认入库（' + checked0 + ' 条）';
      }
    }

    body.querySelector('#snIncEv').addEventListener('change', function (e) { ps.incEv = !!e.target.checked; updatePreviewUi(); });
    body.querySelector('#snIncAtt').addEventListener('change', function (e) { ps.incAtt = !!e.target.checked; updatePreviewUi(); });
    body.querySelectorAll('[data-sn-src-title]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var idx = parseInt(inp.getAttribute('data-sn-src-title'), 10);
        if (ps.sources[idx]) ps.sources[idx].title = inp.value;
      });
    });
    body.querySelectorAll('[data-sn-src-bt]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var idx = parseInt(sel.getAttribute('data-sn-src-bt'), 10);
        var nb = normBt(sel.value);
        if (ps.sources[idx]) {
          ps.sources[idx].bt = nb;
          ps.sources[idx].btAuto = false;
        }
        var srcBox = sel.closest('.sn-src');
        var noteEl = srcBox && srcBox.querySelector('.sn-bt-note');
        if (noteEl) noteEl.textContent = nb ? '已手动修改，将按所选建筑类型入库' : '未分类（暂不区分建筑类型）';
        body.querySelectorAll('[data-sn-prev-bt="' + idx + '"]').forEach(function (tagEl) {
          tagEl.className = 'sn-tag sn-bt-tag bt-' + (nb || 'u');
          tagEl.textContent = BT_LABEL[nb] || BT_LABEL[''];
        });
      });
    });
    body.querySelectorAll('[data-sn-pick]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var k = chk.getAttribute('data-sn-pick');
        var f = ps.items.find(function (x) { return x.key === k; });
        if (f) f.on = !!chk.checked;
        updatePreviewUi();
      });
    });
    body.querySelector('#snPrevBack').addEventListener('click', function () { previewState = null; renderModal(); });
    body.querySelector('#snPrevGo').addEventListener('click', async function () {
      var payload = [];
      ps.items.forEach(function (it) {
        if (!it.on) return;
        if (it.kind === 'ev' && !ps.incEv) return;
        if (it.kind === 'att' && !ps.incAtt) return;
        var src = ps.sources[it.srcIdx];
        payload.push({
          kind: it.kind,
          clauseId: it.clauseId,
          title: (src && src.title && src.title.trim()) || (src && stripExt(src.name)) || '历史范例',
          text: it.text,
          bt: src ? normBt(src.bt) : ''
        });
      });
      if (!payload.length) return;
      try {
        var res = await root.GBApi.snippets.add(payload);
        if (res && res.ok) {
          if (res.data) CACHE = { ev: res.data.ev || {}, att: res.data.att || {} };
          previewState = null;
          snToast('入库完成：' + addResultText(res));
          curCtx.tab = 'clause';
          renderModal();
        } else {
          snToast('入库失败：' + ((res && res.error) || '未知错误'));
        }
      } catch (eAdd) { snToast('入库失败：' + ipcErrText(eAdd)); }
    });
  }

  async function openDrawer(clauseId, kind) {
    if (!hasApi()) {
      if (ADAPTER && ADAPTER.toast) ADAPTER.toast('范例库需在桌面版中使用');
      return;
    }
    await refreshCache();
    curCtx = { clauseId: String(clauseId || ''), kind: kind === 'att' ? 'att' : 'ev', tab: clauseId ? 'clause' : 'manage', kw: '', btView: 'all', manageBt: 'all', manageProj: 'all' };
    previewState = null;
    ensureModal();
    maskEl.hidden = false;
    renderModal();
  }

  async function saveCurrent(clauseId, kind) {
    if (!hasApi()) {
      if (ADAPTER && ADAPTER.toast) ADAPTER.toast('范例库需在桌面版中使用');
      return;
    }
    var cid = String(clauseId || '');
    var k = kind === 'att' ? 'att' : 'ev';
    var val = (ADAPTER && ADAPTER.getValue) ? String(ADAPTER.getValue(cid, k) || '').trim() : '';
    if (!val) {
      if (ADAPTER && ADAPTER.toast) ADAPTER.toast('当前内容为空，填写后再存为范例');
      return;
    }
    var projName = (ADAPTER && ADAPTER.getProjectName) ? String(ADAPTER.getProjectName() || '').trim() : '';
    var defTitle = projName || (cid + (k === 'att' ? ' 材料范例' : ' 要点范例'));
    var title = await snPrompt('保存为范例：' + (projName ? '已预填本项目名称，可直接修改' : '请输入项目名称'), defTitle);
    if (title == null) return;
    var finalTitle = String(title).replace(/\s+/g, ' ').trim() || defTitle;
    try {
      var res = await root.GBApi.snippets.add([{ kind: k, clauseId: cid, title: finalTitle, text: val, bt: btModeOn() ? curProjectBt() : '' }]);
      if (res && res.ok) {
        if (res.data) CACHE = { ev: res.data.ev || {}, att: res.data.att || {} };
        var ovSaved = Number(res.oversized) || 0;
        if (res.added) snToast('保存成功，已写入范例库：' + finalTitle);
        else if (ovSaved) snToast('保存失败：内容过大（超过约 1MB），未保存');
        else snToast('范例库中已有完全相同的内容');
      } else {
        snToast('保存失败：' + ((res && res.error) || '未知错误'));
      }
    } catch (eSv) { snToast('保存失败：' + ipcErrText(eSv)); }
  }

  function mount(adapter) {
    ADAPTER = adapter;
    if (!document.__gbSnippetsBound) {
      document.__gbSnippetsBound = true;
      document.addEventListener('click', function (e) {
        var openBtn = e.target && e.target.closest ? e.target.closest('[data-sn-open]') : null;
        if (openBtn) {
          e.preventDefault();
          openDrawer(openBtn.getAttribute('data-sn-cid') || '', openBtn.getAttribute('data-sn-open') || 'ev');
          return;
        }
        var saveBtn = e.target && e.target.closest ? e.target.closest('[data-sn-save]') : null;
        if (saveBtn) {
          e.preventDefault();
          saveCurrent(saveBtn.getAttribute('data-sn-cid') || '', saveBtn.getAttribute('data-sn-save') || 'ev');
        }
      });
    }
    if (!LOADED && hasApi()) refreshCache();
  }

  var api = {
    mount: mount,
    openDrawer: openDrawer,
    saveCurrent: saveCurrent,
    extractFromPlainText: extractFromPlainText,
    extractFromPdf: extractFromPdf,
    mergePdfParsed: mergePdfParsed,
    cleanPdfPages: cleanPdfPages,
    cleanAttLines: cleanAttLines,
    MAX_ATT_ROWS: MAX_ATT_ROWS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBSnippets = api;
})(typeof window !== 'undefined' ? window : globalThis);
