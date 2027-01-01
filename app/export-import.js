/* 导出/导入基础桥接（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppExportImport = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  function download(name, content, mime) {
    if (window.GBApi && window.GBApi.saveFile) {
      window.GBApi.saveFile({ defaultName: name, content: content, mime: mime || '' }).then(function (r) {
        if (r && r.ok) __app.toast('已保存：' + r.path);
        else if (r && r.error) __app.toast('保存失败：' + r.error);
      });
      return;
    }
    var blob = new Blob([content], { type: mime || 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  /* ================= 导出：按原模板填充（实现见 report-io.js） ================= */
  function reportIOCtx() {
    return {
      S: __app.S, D: __app.D, CH: __app.CH, CS: __app.CS, BY: __app.BY, SPECIAL: __app.SPECIAL, STARNAME: __app.STARNAME,
      totals: __app.totals, r1: __app.r1, chapterStat: __app.chapterStat, cs: __app.cs, ctlVal: __app.ctlVal,
      clauseScore: __app.clauseScore, clauseExportScore: __app.clauseExportScore, tbSeq: __app.tbSeq,
      stTables: __app.stTables, btOK: __app.btOK, bt528Pick: __app.bt528Pick, bt528On: __app.bt528On, num: __app.num,
      clauseCap: __app.clauseCap, clauseExclusive: __app.clauseExclusive, spanSum: __app.spanSum,
      t715On: __app.t715On, rowHid: __app.rowHid, t724Order: __app.t724Order,
      t724TableHasData: __app.t724TableHasData, t724ExportRows: __app.t724ExportRows,
      t728Order: __app.t728Order, t728TableHasData: __app.t728TableHasData, t728BldKey: __app.t728BldKey,
      t728PctKey: __app.t728PctKey, t728ExportRows: __app.t728ExportRows,
      preCondSync: __app.preCondSync, preCondSet: __app.preCondSet,
      cloneInsCells: __app.cloneInsCells,
      normScores: __app.normScores, sanitizeState: __app.sanitizeState, save: __app.save, route: __app.route,
      renderTopMid: __app.renderTopMid, toast: __app.toast, updateTitle: __app.updateTitle, renderTabs: __app.renderTabs,
      refreshSaveTag: __app.refreshSaveTag
    };
  }
  function ioMod() {
    if (!window.GBReportIO || typeof window.GBReportIO.buildFills !== 'function') {
      throw new Error('报告导出/导入模块未加载（report-io.js）');
    }
    return window.GBReportIO;
  }
  function buildFills() { return ioMod().buildFills(reportIOCtx()); }

  /* ================= 导入历史报告（.docx，解析/套用实现见 report-io.js） ================= */
  function parseDocxReport(xml, images) { return ioMod().parseDocxReport(xml, reportIOCtx(), images); }
  function parsePdfReport(text) { return ioMod().parsePdfReport(text, reportIOCtx()); }
  function applyImported(r, full, opts) { return ioMod().applyImported(r, full, opts, reportIOCtx()); }

  

  function importSummary(r, full) { return ioMod().importSummary(r, full, reportIOCtx()); }
  function importDiff(r, full) { return ioMod().importDiff(r, full, reportIOCtx()); }
  function diffCtlText(v) { return v === 'y' ? '达标' : (v === 'n' ? '不达标' : '待确认'); }
  function diffClauseTitle(s) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > 28 ? s.slice(0, 28) + '…' : s;
  }
  function diffScoreText(e) {
    if (e.curCtl != null || e.impCtl != null) {
      if (e.kind === 'add') return '控制项：' + diffCtlText(e.impCtl);
      if (e.kind === 'del') return '控制项：' + diffCtlText(e.curCtl);
      return '控制项：' + diffCtlText(e.curCtl) + ' → ' + diffCtlText(e.impCtl);
    }
    if (e.partial) return '得分保留';
    if (e.kind === 'add') return e.impScore == null ? '新增' : '新增得分 ' + e.impScore + ' 分';
    if (e.kind === 'del') return e.curScore == null ? '删除' : '删除得分 ' + e.curScore + ' 分';
    if (e.curScore != null && e.impScore != null && Math.abs(Number(e.curScore) - Number(e.impScore)) >= 0.01) {
      return '得分 ' + e.curScore + ' → ' + e.impScore;
    }
    return e.curScore == null ? '内容变化' : '内容变化（得分不变 ' + e.curScore + ' 分）';
  }
  function importDiffHTML(d, full) {
    if (!d) return '';
    var n = d.added.length + d.modified.length + d.deleted.length;
    var sum = '新增 ' + d.added.length + ' 条 · 修改 ' + d.modified.length + ' 条 · 删除 ' + d.deleted.length + ' 条';
    var rows = d.entries.map(function (e) {
      var tag = e.kind === 'add' ? '新增' : (e.kind === 'del' ? '删除' : '修改');
      var cls = e.kind === 'add' ? 'add' : (e.kind === 'del' ? 'del' : 'mod');
      return '<tr><td><span class="ipv-d-tag ' + cls + '">' + tag + '</span></td>' +
        '<td><span class="ipv-d-id">' + __app.esc(e.id) + '</span>' +
        (e.title ? '<span class="ipv-d-title">' + __app.esc(diffClauseTitle(e.title)) + '</span>' : '') +
        '</td><td class="ipv-d-score">' + __app.esc(diffScoreText(e)) + '</td></tr>';
    }).join('');
    var inner = n
      ? '<details class="ipv-diff-more"><summary>查看变更条文（' + n + ' 条）</summary>' +
        '<div class="ipv-diff-list"><table class="tbl ipv-tbl ipv-diff-tbl"><tbody>' + rows + '</tbody></table></div></details>'
      : '<div class="ipv-diff-empty">与当前项目逐条比对：没有条文差异</div>';
    return '<div class="ipv-diff"><div class="ipv-diff-hd"><b>与当前项目差异</b><span class="ipv-diff-sum">' +
      __app.esc(sum) + '</span></div>' +
      (full ? '' : '<div class="ipv-diff-note">PDF 部分合并只比较本次命中的控制项和选项组，未命中的内容及原有得分、材料保留。</div>') +
      inner + '</div>';
  }

  /* 把主进程返回的读取/OCR 警告整理成界面提醒列表；不能只依赖 pdfText 而丢掉失败页信息 */
  function readWarnList(r) {
    var out = [], raw = [];
    function add(s) {
      s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
      if (s && out.indexOf(s) < 0) out.push(s);
    }
    var warns = (r && Array.isArray(r.warnings)) ? r.warnings : [];
    warns.forEach(function (w) { raw.push(String(w || '')); add(w); });
    if (r && r.ocrCapped) add('扫描页较多，OCR 已达到本次自动识别上限，部分扫描页未识别');
    if (r && r.pages > 0 && r.read > 0 && r.read < r.pages && !raw.some(function (x) { return /(未完成|失败|没识别|没读|未识别)/.test(x); })) {
      add('PDF 共 ' + r.pages + ' 页，仅读取 ' + r.read + ' 页');
    }
    if (r && Array.isArray(r.ocrFailed) && r.ocrFailed.length && !raw.some(function (x) { return /(未完成|失败|OCR|扫描)/i.test(x); })) {
      add('扫描页有 ' + r.ocrFailed.length + ' 页未完成识别（第 ' + r.ocrFailed.join('、') + ' 页），内容可能缺失，请人工核对');
    }
    return out;
  }

  function openImportPreview(data, full, path, opts) {
    if (full && data && data.valid === false) {
      __app.toast('导入失败：' + (data.error || '这份文件不是本软件导出的报告，当前项目未改动'));
      return;
    }
    var root = document.getElementById('impPreview');
    if (!root) return;
    var sum = importSummary(data, full);
    var hasContent = !!sum.hasContent;
    var diff = null;
    if (hasContent) { try { diff = importDiff(data, full); } catch (eDiff) { diff = null; } }
    __app.PENDING_IMPORT = { data: data, full: full, path: path || '', doc: __app.DOCS[__app.ACTIVE] || null, state: __app.S, hasContent: hasContent, diff: diff };
    var nm = __app.baseName(path) || '（未命名报告）';
    var curP = String((__app.S.project && __app.S.project.name) || '').trim();
    var impP = String((data.project && data.project.name) || '').trim();
    var curType = String((__app.S.project && __app.S.project.type) || '').trim();
    var impType = String((data.project && data.project.type) || '').trim();
    var typeWarn = '';
    if (!full && impType && impType !== curType) {
      typeWarn = '<br><b>建筑类型变化提醒：</b>' + (curType
        ? '当前为“' + __app.esc(curType) + '”，PDF 识别为“' + __app.esc(impType) + '”。选择「合并到当前报告」后会按“' + __app.esc(impType) + '”计分，原“' + __app.esc(curType) + '”下填写并保留的得分不再参与计分，相关条文可能暂计 0 分，请确认后再导入。'
        : '当前未选择建筑类型，PDF 识别为“' + __app.esc(impType) + '”。选择「合并到当前报告」后会按“' + __app.esc(impType) + '”只统计对应建筑类型的评分表，另一侧已填得分不再参与计分，相关条文可能暂计 0 分，请确认后再导入。');
    }
    var rows = [
      ['来源文件', nm],
      ['文件类型', full ? 'Word 完整报告' : 'PDF 文字版（部分合并）'],
      ['当前项目', curP || '（未命名）'],
      ['导入项目名称', impP || '（未识别）'],
      ['识别基本信息', sum.fields + ' 项'],
      ['识别条文', sum.clauses + ' 条'],
      ['控制项', '达标 ' + sum.ctlY + ' 条 / 不达标 ' + sum.ctlN + ' 条' +
        (sum.ctlConflicts && sum.ctlConflicts.length ? ' / 冲突待确认 ' + sum.ctlConflicts.length + ' 条' : '')],
      ['勾选项', sum.ev + ' 处']
    ];
    if (full) rows.push(['得分项', sum.score + ' 项'], ['证明材料', sum.mt + ' 项'], ['附件记录', sum.att + ' 条'], ['效果图', sum.scene ? ('还原 ' + sum.scene + ' 张') : '无（报告中未带有效效果图）'], ['多栋楼分表', '7.2.4 带回 ' + (sum.tb724 || 0) + ' 张 / 7.2.8 带回 ' + (sum.tb728 || 0) + ' 张'], ['界面新增行', (sum.ins || 0) + ' 行']);
    var th = '<div class="scroll-x"><table class="tbl ipv-tbl"><tbody>' + rows.map(function (row) {
      return '<tr><th>' + __app.esc(row[0]) + '</th><td>' + __app.esc(row[1]) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
    var noContentWarn = hasContent ? '' : (full
      ? '<br><b>未识别到可导入的有效内容：</b>这份 Word 只有模板结构或占位文字，没有识别到实际填写的报告内容，已禁止覆盖当前报告；原项目不会改动。'
      : '<br><b>未识别到可合并的有效内容：</b>这份 PDF 没有识别到项目信息、控制项判定或勾选项，已禁止合并到当前报告；原项目不会改动。');
    var warn = full
      ? '<div class="hint ipv-warn"><b>完整覆盖提醒：</b>Word 导入会替换当前报告的基本信息、全部条文勾选、得分、证明材料、附件与效果图（报告里带的有效效果图会还原，没带的会清空当前效果图）；原有的多栋楼分表和界面新增行也会一起被替换。' + '原报告里没有的内容不会保留，智能识别来源记录也会清掉。' +
        (sum.dupName ? '<br><b>有 ' + sum.dupName + ' 张同楼栋名但数据不同的分表，已全部保留，请核对。</b>' : '') +
        (sum.clauses ? '' : '<br><b>没有识别到本软件模板的条文内容，这份文件可能不是本软件导出的报告。</b>') + noContentWarn + '</div>'
      : '<div class="hint ipv-warn"><b>部分合并提醒：</b>PDF 只能按文字层还原项目信息、控制项判定和段落勾选；当前报告的得分、证明材料与附件会保留，导入后请人工核对。' + typeWarn + noContentWarn + '</div>';
    var readWarns = (opts && opts.warnings) || [];
    var readWarn = readWarns.length
      ? '<div class="hint ipv-warn ipv-read-warn"><b>文件读取提醒：</b>' + readWarns.map(function (w) { return __app.esc(w); }).join('；') + '</div>'
      : '';
    var conflictWarn = (sum.ctlConflicts && sum.ctlConflicts.length)
      ? '<div class="hint ipv-warn ipv-ctl-conflict-warn"><b>控制项冲突提醒：</b>以下控制项的“达标”和“不达标”同时勾选，无法判定结论，已按待确认处理，请导入后人工核对：' + __app.esc(sum.ctlConflicts.join('、')) + '</div>'
      : '';
    var body = document.getElementById('ipvBody');
    if (body) body.innerHTML = th + importDiffHTML(diff, full) + readWarn + conflictWarn + warn;
    document.getElementById('ipvSum').textContent = hasContent
      ? (full ? '完整覆盖 · 请确认' : '部分合并 · 请确认')
      : (full ? '无有效内容 · 禁止覆盖' : '无有效内容 · 禁止合并');
    var tip = document.getElementById('ipvTip');
    if (tip) tip.textContent = hasContent
      ? (full
        ? '推荐先「导入到新标签」，不覆盖当前报告；选择覆盖前不会修改任何数据。'
        : '合并前不会修改当前报告；确认后只更新可还原的文字内容。')
      : '未识别到有效内容，已禁止覆盖/合并当前报告；可取消，或选择「导入到新标签」另开空白记录。';
    var btnNew = document.getElementById('ipvNew');
    var btnOk = document.getElementById('ipvOk');
    if (btnNew) {
      btnNew.disabled = false;
      btnNew.className = 'btn ' + (full ? 'primary' : 'ghost');
      btnNew.textContent = full ? '导入到新标签（推荐）' : '导入到新标签';
    }
    if (btnOk) {
      btnOk.className = 'btn ' + (full ? 'danger' : 'primary');
      btnOk.textContent = full ? '覆盖当前报告并导入' : '合并到当前报告';
      btnOk.disabled = !hasContent;
      btnOk.title = hasContent ? '' : '未识别到有效内容，不能覆盖当前报告';
    }
    root.hidden = false;
  }

  function importIntoNewTab(data, full, path) {
    if (full !== false && data && data.valid === false) {
      __app.toast('导入失败：' + (data.error || '这份文件不是本软件导出的报告，当前项目未改动'));
      return;
    }
    __app.flush(); __app.stashDoc();
    __app.cancelSwitchScroll();
    var st = { project: {}, c: {}, tech: {}, scene: {}, file: '' };
    __app.DOCS.push(__app.newDocEntry(st, '', '#/', 0));
    __app.ACTIVE = __app.DOCS.length - 1;
    __app.S = st; __app.sigSaved = '';
    applyImported(data, full, { silent: true, allowEmpty: true });
    __app.markSaved();                 /* 以导入结果为基线：之后任何改动才算未保存 */
    __app.updateTitle(); __app.refreshSaveTag();
    if (typeof __app.renderTabs === 'function') __app.renderTabs();
    __app.gotoHash('#/');
    __app.toast('已导入到新标签：' + (__app.baseName(path) || '历史报告') + '（原项目未改动）');
  }

  function importReport() {
    if (!(window.GBApi && window.GBApi.importReport)) { __app.toast('导入报告需在桌面版中使用'); return; }
    __app.toast('正在选择并解析报告…');
    window.GBApi.importReport().then(function (r) {
      if (!r || !r.ok) { if (r && !r.canceled) __app.toast('导入失败：' + (r.error || '未知错误')); return; }
      var isPdf = typeof r.pdfText === 'string';
      if (isPdf && !r.pdfText.trim()) {
        __app.toast('未从该 PDF 提取到文字（可能是纯扫描件），请先转文字版或人工填写');
        return;
      }
      var data;
      try {
        if (isPdf) data = parsePdfReport(r.pdfText);
        else data = parseDocxReport(r.xml, r.images);
      } catch (e) { __app.toast('解析失败：' + (e && e.message || e)); return; }
      if (!isPdf && data && data.valid === false) {
        __app.toast('导入失败：' + (data.error || '这份文件不是本软件导出的报告，当前项目未改动'));
        return;
      }
      var warns = readWarnList(r);
      openImportPreview(data, !isPdf, r.path || '', { warnings: warns });
      if (warns.length && !document.getElementById('impPreview')) __app.toast('文件读取提醒：' + warns.join('；'));
    }).catch(function (e) { __app.toast('导入失败：' + (e && e.message || e)); });
  }
    return {
      download: download, reportIOCtx: reportIOCtx, ioMod: ioMod, buildFills: buildFills, parseDocxReport: parseDocxReport, parsePdfReport: parsePdfReport,
      applyImported: applyImported, importSummary: importSummary, importDiff: importDiff, openImportPreview: openImportPreview, importIntoNewTab: importIntoNewTab, importReport: importReport
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
