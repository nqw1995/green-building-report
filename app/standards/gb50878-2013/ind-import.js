/* GB/T 50878-2013 工业自评估：历史报告回读、预览确认与套用（由 ind-app 注入界面与标签页操作） */
(function (root) {
  'use strict';
  root.GBIndImport = function (deps) {
    deps = deps || {};
    var $ = deps.$;
    var esc = deps.esc || function (s) { return String(s == null ? '' : s); };
    var fmt = deps.fmt || function (n) { return String(n); };
    var IO = deps.io;
    var DATA = deps.data;
    var baseName = deps.baseName || function (p) { return String(p || '').split(/[\\/]/).pop(); };
    var S = deps.getState;
    var cur = deps.cur;
    var getDocs = deps.getDocs;
    var getActive = deps.getActive;
    var setActive = deps.setActive || function () { };
    var makeDoc = deps.makeDoc;
    var invalidateDocBody = deps.invalidateDocBody || function () { };
    var releaseDocFile = deps.releaseDocFile || function () { };
    var refreshChrome = deps.refreshChrome || function () { };
    var route = deps.route || function () { };
    var scheduleAutosave = deps.scheduleAutosave || function () { };
    var toast = deps.toast || function () { };
    var getPending = deps.getPending || function () { return null; };
    var setPending = deps.setPending || function () { };
    var getApi = deps.getApi || function () { return root.GBApi; };

    function indReadWarnList(r) {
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
    /* 空白工业模板回读出来的空条文对象、占位字和自动默认值都不算有效内容 */
    function indStateHasContent(st) {
      if (!st || typeof st !== 'object') return false;
      function hasText(v) {
        var s = String(v == null ? '' : v).trim();
        if (!s) return false;
        var k = s.replace(/[\s\u3000]/g, '');
        if (!k || /^(?:点击填写|单击填写|输入|选择一项[。.]?)$/.test(k)) return false;
        if (/^(?:\d+\s*)?(?:单击|点击)(?:或点击)?此处(?:输入文字|粘贴图片|输入名称)[。.]?$/.test(k)) return false;
        return true;
      }
      function hasAttNos(o) {
        if (!o || !o.attNos || typeof o.attNos !== 'object') return false;
        return Object.keys(o.attNos).some(function (k) { return hasText(o.attNos[k]); });
      }
      var p = st.project || {};
      if (hasText(p.name) || hasText(p.builder) || hasText(p.partner) || hasText(p.level)) return true;
      if (String(p.sceneImg || '').trim()) return true;
      var b = st.basic || {};
      if (hasText(b.ev) || hasText(b.att) || hasAttNos(b)) return true;
      var cmap = st.c || {};
      var ids = Object.keys(cmap);
      for (var i = 0; i < ids.length; i++) {
        var o = cmap[ids[i]] || {};
        if (o.na) return true;
        if (o.score != null && o.score !== '' && isFinite(Number(o.score))) return true;
        if (hasText(o.ev) || hasText(o.att) || hasAttNos(o)) return true;
      }
      return false;
    }
    /* 工业自评估导入前差异：只比较当前项目与待回读状态，不修改任何数据 */
    function indDiffText(v) {
      var s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t\u00A0\u3000]+/g, ' ').replace(/^\s+|\s+$/g, '');
      if (!s) return '';
      var k = s.replace(/[\s\u3000]/g, '');
      if (!k || /^(?:点击填写|单击填写|输入|选择一项[。.]?)$/.test(k)) return '';
      if (/^(?:\d+\s*)?(?:单击|点击)(?:或点击)?此处(?:输入文字|粘贴图片|输入名称)[。.]?$/.test(k)) return '';
      return s;
    }
    function indClauseSig(x) {
      if (!x || typeof x !== 'object') return '';
      var o = {};
      if (x.na) o.na = true;
      if (x.score != null && x.score !== '' && isFinite(Number(x.score))) o.score = String(Number(x.score));
      else if (x.score != null && x.score !== '') {
        var ts = indDiffText(x.score);
        if (ts) o.score = ts;
      }
      var ev = indDiffText(x.ev);
      if (ev) o.ev = ev;
      var att = indDiffText(x.att);
      if (att) o.att = att;
      if (Array.isArray(x.attNos)) {
        var nos = x.attNos.map(function (z) { return indDiffText(z); });
        while (nos.length && !nos[nos.length - 1]) nos.pop();
        if (nos.length) o.attNos = nos;
      }
      return Object.keys(o).length ? JSON.stringify(o) : '';
    }
    function indClauseScore(c, state) {
      if (!c || c.type === 'basic' || c.preNo) return null;
      var SC = root.GBIndScore;
      if (SC && typeof SC.clauseNum === 'function') {
        try { return SC.clauseNum(c, state || {}); } catch (e) { }
      }
      var x = state && state.c && state.c[c.id];
      if (x && x.score != null && x.score !== '' && isFinite(Number(x.score))) return Number(x.score);
      return 0;
    }
    function indClauseDiff(inSt, curSt) {
      var out = { added: [], modified: [], deleted: [], entries: [] };
      var clauses = (DATA && Array.isArray(DATA.clauses)) ? DATA.clauses : [];
      function push(kind, c, curScore, impScore) {
        var e = { kind: kind, id: c.id, title: c.title || '', curScore: curScore, impScore: impScore };
        if (kind === 'add') out.added.push(e);
        else if (kind === 'del') out.deleted.push(e);
        else out.modified.push(e);
      }
      clauses.forEach(function (c) {
        if (!c || !c.id) return;
        var imp = inSt && inSt.c ? inSt.c[c.id] : null;
        var cur = curSt && curSt.c ? curSt.c[c.id] : null;
        var impSig = indClauseSig(imp), curSig = indClauseSig(cur);
        var impHas = !!impSig, curHas = !!curSig;
        if (!impHas && !curHas) return;
        var impSc = indClauseScore(c, inSt), curSc = indClauseScore(c, curSt);
        if (impHas && !curHas) { push('add', c, curSc, impSc); return; }
        if (curHas && !impHas) { push('del', c, curSc, null); return; }
        var scoreChanged = curSc != null && impSc != null && Math.abs(Number(curSc) - Number(impSc)) >= 0.01;
        if (impSig !== curSig || scoreChanged) push('mod', c, curSc, impSc);
      });
      out.entries = out.added.concat(out.modified, out.deleted);
      return out;
    }
    function indDiffTitle(s) {
      s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
      return s.length > 28 ? s.slice(0, 28) + '…' : s;
    }
    function indDiffScoreText(e) {
      if (e.kind === 'add') return e.impScore == null ? '新增' : '新增得分 ' + fmt(e.impScore) + ' 分';
      if (e.kind === 'del') return e.curScore == null ? '删除' : '删除得分 ' + fmt(e.curScore) + ' 分';
      if (e.curScore != null && e.impScore != null && Math.abs(Number(e.curScore) - Number(e.impScore)) >= 0.01) {
        return '得分 ' + fmt(e.curScore) + ' → ' + fmt(e.impScore);
      }
      return e.curScore == null ? '内容变化' : '内容变化（得分不变 ' + fmt(e.curScore) + ' 分）';
    }
    function indDiffHtml(d) {
      if (!d) return '';
      var n = d.added.length + d.modified.length + d.deleted.length;
      var sum = '新增 ' + d.added.length + ' 条 · 修改 ' + d.modified.length + ' 条 · 删除 ' + d.deleted.length + ' 条';
      var rows = d.entries.map(function (e) {
        var tag = e.kind === 'add' ? '新增' : (e.kind === 'del' ? '删除' : '修改');
        var cls = e.kind === 'add' ? 'add' : (e.kind === 'del' ? 'del' : 'mod');
        return '<tr><td><span class="ipv-d-tag ' + cls + '">' + tag + '</span></td>' +
          '<td><span class="ipv-d-id">' + esc(e.id) + '</span>' +
          (e.title ? '<span class="ipv-d-title">' + esc(indDiffTitle(e.title)) + '</span>' : '') +
          '</td><td class="ipv-d-score">' + esc(indDiffScoreText(e)) + '</td></tr>';
      }).join('');
      var inner = n
        ? '<details class="ipv-diff-more"><summary>查看变更条文（' + n + ' 条）</summary>' +
          '<div class="ipv-diff-list"><table class="tbl ipv-tbl ipv-diff-tbl"><tbody>' + rows + '</tbody></table></div></details>'
        : '<div class="ipv-diff-empty">与当前项目逐条比对：没有条文差异</div>';
      return '<div class="ipv-diff"><div class="ipv-diff-hd"><b>与当前项目差异</b><span class="ipv-diff-sum">' +
        esc(sum) + '</span></div>' + inner + '</div>';
    }
    function closeIndImportPreview() {
      var el = $('impPreview');
      if (el) el.hidden = true;
      setPending(null);
    }
    function openIndImportPreview(st, pr, r, warns) {
      var rootEl = $('impPreview');
      var hasContent = indStateHasContent(st);
      if (!rootEl) {
        if (!hasContent) { toast('无法导入：未识别到可回读的有效内容，当前项目未改动'); return; }
        applyIndImportChoice('replace', { st: st, pr: pr, r: r, warns: warns, doc: cur(), state: cur().state, hasContent: hasContent });
        return;
      }
      var target = cur();
      var diff = hasContent ? indClauseDiff(st, target && target.state) : null;
      setPending({ st: st, pr: pr, r: r, warns: warns || [], doc: target, state: target && target.state, hasContent: hasContent, diff: diff });
      var curP = String((S().project && S().project.name) || '').trim();
      var impP = String((st.project && st.project.name) || '').trim();
      var rows = [
        ['来源文件', baseName(r && r.path) || '（未命名报告）'],
        ['文件类型', (r && r.xml) ? 'Word 完整报告回读' : 'PDF 文字版回读'],
        ['当前项目', curP || '（未命名）'],
        ['导入项目名称', impP || '（未识别）'],
        ['回读结果', '总分 ' + fmt(pr.summary && pr.summary.total) + ' · ' + IO.levelStars(pr.summary && pr.summary.starLabel)]
      ];
      if ((warns || []).length) rows.push(['文件读取提醒', warns.join('；')]);
      var th = '<div class="scroll-x"><table class="tbl ipv-tbl"><tbody>' + rows.map(function (row) {
        return '<tr><th>' + esc(row[0]) + '</th><td>' + esc(row[1]) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
      var body = $('ipvBody');
      if (body) body.innerHTML = th + indDiffHtml(diff) +
        '<div class="hint ipv-warn"><b>完整覆盖提醒：</b>回读结果尚未保存为 .gbr 文件；选择「覆盖当前报告并导入」会替换当前标签的基本信息、全部条文得分、评价要点与实际提交材料，并解除原 .gbr 文件关联；推荐先「导入到新标签」。选择确认前不会修改任何数据。</div>' +
        (hasContent ? '' : '<div class="hint ipv-warn"><b>未识别到可回读的有效内容：</b>报告只有模板结构或占位文字，没有识别到实际填写的项目信息、得分、评价要点或材料，已禁止覆盖当前报告；原项目不会改动。</div>');
      if ($('ipvSum')) $('ipvSum').textContent = hasContent ? '工业自评估报告回读 · 请确认' : '无有效内容 · 禁止覆盖';
      if ($('ipvTip')) $('ipvTip').textContent = hasContent
        ? '推荐先「导入到新标签」，不覆盖当前报告；确认前不会修改任何数据。'
        : '未识别到有效内容，已禁止覆盖当前报告；可取消，或选择「导入到新标签」另开空白记录。';
      var btnNew = $('ipvNew'), btnOk = $('ipvOk');
      if (btnNew) { btnNew.disabled = false; btnNew.className = 'btn primary'; btnNew.textContent = '导入到新标签（推荐）'; }
      if (btnOk) {
        btnOk.className = 'btn danger'; btnOk.textContent = '覆盖当前报告并导入';
        btnOk.disabled = !hasContent;
        btnOk.title = hasContent ? '' : '未识别到有效内容，不能覆盖当前报告';
      }
      rootEl.hidden = false;
    }
    function applyIndImportChoice(mode, pjOverride) {
      var pj = pjOverride || getPending();
      if (!pj) return;
      var m = mode === 'new' ? 'new' : 'replace';
      var hasContent = pj.hasContent;
      if (hasContent == null) hasContent = indStateHasContent(pj.st);
      if (m === 'replace' && hasContent === false) {
        toast('无法导入：未识别到可回读的有效内容，不能覆盖当前报告，当前项目未改动');
        return;
      }
      if (!pjOverride) closeIndImportPreview();
      var target = pj.doc || cur();
      var DOCS = getDocs();
      var ACTIVE = getActive();
      if (m === 'replace') {
        /* 覆盖必须落在打开预览时的那份报告上；期间切了标签或原标签被替换则拒绝，避免套错报告 */
        if (!target || DOCS.indexOf(target) < 0 || (pj.state && target.state !== pj.state)) {
          toast('原报告内容已更换，无法覆盖导入；请重新选择文件并导入');
          return;
        }
        var ti = DOCS.indexOf(target);
        if (ti >= 0 && ti !== ACTIVE) { ACTIVE = ti; setActive(ti); }
      }
      var st = pj.st, d = target;
      if (m === 'new') {
        var nd = makeDoc(st, '');
        nd.dirty = true; nd.hash = '#/'; nd.scroll = 0;
        DOCS.push(nd); ACTIVE = DOCS.length - 1; setActive(ACTIVE); d = nd;
      } else {
        var oldFile = d.file;
        d.state = st; invalidateDocBody(d); d.file = ''; d.dirty = true; d.hash = '#/'; d.scroll = 0;
        if (oldFile) releaseDocFile(oldFile);
      }
      if (root.location) root.location.hash = '#/';
      refreshChrome();
      route();
      scheduleAutosave();
      var msg = '已回读工业自评估报告（' + (m === 'new' ? '新标签' : '当前标签') + '）：总分 ' +
        fmt(pj.pr.summary && pj.pr.summary.total) + ' · ' + IO.levelStars(pj.pr.summary && pj.pr.summary.starLabel);
      if ((pj.warns || []).length) msg += '；提醒：' + pj.warns.join('；');
      toast(msg);
    }
    function bindIndImportPreview() {
      var el = $('impPreview');
      if (!el) return;
      if ($('ipvX')) $('ipvX').addEventListener('click', closeIndImportPreview);
      if ($('ipvCancel')) $('ipvCancel').addEventListener('click', closeIndImportPreview);
      if ($('ipvNew')) $('ipvNew').addEventListener('click', function () { applyIndImportChoice('new'); });
      if ($('ipvOk')) $('ipvOk').addEventListener('click', function () { applyIndImportChoice('replace'); });
      el.addEventListener('click', function (ev) { if (ev.target === el) closeIndImportPreview(); });
    }
    function importReportDocx() {
      var api = getApi();
      if (!(api && api.importReport)) { toast('导入历史报告需在桌面版中使用'); return; }
      api.importReport().then(function (r) {
        if (!r || !r.ok) { if (r && !r.canceled && r.error) toast(r.error); return; }
        var textIn = r.pdfText || r.docText || r.text || '';
        if (!r.xml && !textIn) { toast('请选择 .docx / .doc / .pdf 格式的工业自评估报告'); return; }
        var pr;
        try {
          pr = r.xml ? IO.parseDocxXml(r.xml, DATA) : IO.parsePdfText(textIn, DATA);
        }
        catch (e) { toast('回读失败：' + ((e && e.message) || e)); return; }
        if (!pr || !pr.ok) { toast((pr && pr.error) || '回读失败'); return; }
        var st = pr.state;
        if (!String(st.project.sceneImg || '').trim() && r.images) {
          var im = r.images.img1 || r.images[Object.keys(r.images)[0]];
          var data = im && (typeof im === 'string' ? im : im.data);
          if (data && /^data:image\//i.test(data)) st.project.sceneImg = data;
        }
        var warns = indReadWarnList(r), seenW = warns.slice();
        (pr.warnings || []).forEach(function (w) {
          w = String(w == null ? '' : w).trim();
          if (w && seenW.indexOf(w) < 0) { seenW.push(w); warns.push(w); }
        });
        openIndImportPreview(st, pr, r, warns);
      }).catch(function (e) { toast('回读失败：' + ((e && e.message) || e)); });
    }

    return {
      indReadWarnList: indReadWarnList,
      indStateHasContent: indStateHasContent,
      indClauseDiff: indClauseDiff,
      closeIndImportPreview: closeIndImportPreview,
      openIndImportPreview: openIndImportPreview,
      applyIndImportChoice: applyIndImportChoice,
      bindIndImportPreview: bindIndImportPreview,
      importReportDocx: importReportDocx
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GBIndImport;
})(typeof window !== 'undefined' ? window : globalThis);