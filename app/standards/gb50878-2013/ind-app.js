/* GB/T 50878-2013 绿色工业建筑评价标准（设计阶段）独立前端。
   与 50378 共用 index.html / styles.css 与 preload 接口，仅本文件负责工业规范的界面与交互。 */
(function () {
  'use strict';
  var DATA = window.GB_DATA, IO = window.GB_IND_IO;
  if (!DATA || !IO) return;
  var CTX = window.GBWindowContext || {};
  var STD_ID = CTX.stdId || 'gb50878-2013';
  var META = DATA.meta || {};
  var CHS = DATA.chapters || [];
  var CLAUSES = DATA.clauses || [];
  var BY = {}, CHMAP = {}, ORDER = [];
  CLAUSES.forEach(function (c) { BY[c.id] = c; ORDER.push(c.id); });
  CHS.forEach(function (c) { CHMAP[c.code] = c; });
  var BASIC_LIST = CLAUSES.filter(function (c) { return c.type === 'basic'; });
  var SCORE_CLAUSES = CLAUSES.filter(function (c) { return c.type !== 'basic'; });
  /* 工业模板把 3.1.1～3.1.6 六条基本规定合并为一组评价要点与实际提交材料填写区，
     软件界面、搜索与材料汇总也按一个合并条目呈现；数据与导出仍保留六条原文。 */
  var BASIC_IDS = BASIC_LIST.map(function (c) { return c.id; });
  var BASIC_TARGET_ID = BASIC_IDS[0] || '3.1.1';
  var BASIC_RANGE = BASIC_IDS.length > 1 ? BASIC_IDS[0] + '～' + BASIC_IDS[BASIC_IDS.length - 1] : BASIC_TARGET_ID;
  var SCORE_ORDER = SCORE_CLAUSES.map(function (c) { return c.id; });
  function isBasicId(id) { var c = BY[id]; return !!(c && c.type === 'basic'); }
  var IND_MAT = window.GBIndMaterials({
    esc: esc, getState: S, cs: cs, getBy: BY, getBasicList: BASIC_LIST,
    getBasicRange: BASIC_RANGE, getOrder: ORDER, toast: toast, showExportDone: showExportDone
  });
  var attLines = IND_MAT.attLines, attGet = IND_MAT.attGet, attSet = IND_MAT.attSet;
  var attEffectiveNo = IND_MAT.attEffectiveNo, attMaterializeNos = IND_MAT.attMaterializeNos;
  var attRowCount = IND_MAT.attRowCount, attExplicitRowCount = IND_MAT.attExplicitRowCount;
  var attControlTarget = IND_MAT.attControlTarget, attRowsHtml = IND_MAT.attRowsHtml;
  var attMetaPresent = IND_MAT.attMetaPresent;
  var collectMaterialsInd = IND_MAT.collectMaterialsInd, exportMaterialsInd = IND_MAT.exportMaterialsInd;
  var IND_CHK = window.GBIndCheck({
    getState: S, data: DATA, io: IO, by: BY, scoreClauses: SCORE_CLAUSES,
    fmt: fmt, esc: esc, num: num, openPre: openPre,
    getStarNames: function () { return IND_STAR_NAMES; },
    getSharedChecks: function () { return window.GBSharedChecks; }
  });
  var progressStatsInd = IND_CHK.progressStatsInd;
  var issueListHtml = IND_CHK.issueListHtml, collectIssues = IND_CHK.collectIssues, showCheck = IND_CHK.showCheck;

  var KEY = 'gbrpt_ind_v1__' + STD_ID;
  /* 从其他规范持久窗切到已有工业持久窗的规范：本窗仍在默认 session，但没有工业存档归属。
     临时副窗和 ?fresh=1 同样只用本窗口内存，绝不读写任何本机存档，避免和其他工业窗口互相覆盖。 */
  var FRESH = /[?&]fresh=1(&|$)/.test(location.search || '');
  /* 自动化测试钩子只在测试入口（?__test=1）下暴露；生产页面不挂 GBIndApp / __openUpdateInd */
  var TEST_HOOKS = /[?&]__test=1(&|$)/.test(location.search || '');
  var SHARED_TEMP = !!(window.GBApi && CTX.persist === false && CTX.defaultSession === true);
  var LOCAL_ONLY = !!(SHARED_TEMP || FRESH || (window.GBApi && CTX.persist === false));
  var DOCS = [], ACTIVE = 0, PENDING_EXPORT = null, PENDING_IMPORT_IND = null, PENDING_SCROLL = null;
  var AUTO = window.GBIndAutosave.create({
    io: IO, stdId: STD_ID, key: KEY,
    getDocs: function () { return DOCS; }, getActive: function () { return ACTIVE; },
    isLocalOnly: function () { return LOCAL_ONLY; },
    normalizeState: IO.normalizeState,
    updateSaveTag: updateSaveTag, getToast: function () { return toast; },
    getApi: function () { return window.GBApi; },
    getStorage: function () { return window.localStorage; },
    newDocId: newDocId
  });
  var ensureDocBody = AUTO.ensureDocBody, docStateSig = AUTO.docStateSig, invalidateDocBody = AUTO.invalidateDocBody;
  var sessionJson = AUTO.sessionJson, buildAutosavePatch = AUTO.buildAutosavePatch;
  var scheduleAutosave = AUTO.scheduleAutosave, flushAutosave = AUTO.flushAutosave, retryAutosave = AUTO.retryAutosave;
  var IND_IMP = window.GBIndImport({
    $: $, esc: esc, fmt: fmt, io: IO, data: DATA, baseName: baseName, getState: S, cur: cur,
    getDocs: function () { return DOCS; }, getActive: function () { return ACTIVE; },
    setActive: function (i) { ACTIVE = i; },
    makeDoc: makeDoc, invalidateDocBody: invalidateDocBody, releaseDocFile: releaseDocFile,
    refreshChrome: refreshChrome, route: route, scheduleAutosave: scheduleAutosave, toast: toast,
    getPending: function () { return PENDING_IMPORT_IND; },
    setPending: function (p) { PENDING_IMPORT_IND = p; },
    getApi: function () { return window.GBApi; }
  });
  var indReadWarnList = IND_IMP.indReadWarnList, closeIndImportPreview = IND_IMP.closeIndImportPreview;
  var openIndImportPreview = IND_IMP.openIndImportPreview, applyIndImportChoice = IND_IMP.applyIndImportChoice;
  var bindIndImportPreview = IND_IMP.bindIndImportPreview, importReportDocx = IND_IMP.importReportDocx;
  var IND_STAR_NAMES = ['', '一星级', '二星级', '三星级'];
  var IND_RENDER = window.GBIndRender({
    io: IO, data: DATA, meta: META, chapters: CHS, chmap: CHMAP, by: BY,
    basicList: BASIC_LIST, basicIds: BASIC_IDS, basicTargetId: BASIC_TARGET_ID, basicRange: BASIC_RANGE,
    scoreClauses: SCORE_CLAUSES, scoreOrder: SCORE_ORDER, starNames: IND_STAR_NAMES,
    getState: S, esc: esc, fmt: fmt, num: num,
    progressStatsInd: progressStatsInd, attRowsHtml: attRowsHtml
  });
  var indGradeHintHTML = IND_RENDER.indGradeHintHTML, mfRowsHtml = IND_RENDER.mfRowsHtml;
  var renderHome = IND_RENDER.renderHome, choiceHtml = IND_RENDER.choiceHtml;
  var renderChapter = IND_RENDER.renderChapter, renderBasicClause = IND_RENDER.renderBasicClause;
  var renderClause = IND_RENDER.renderClause, fmtTitleHtml = IND_RENDER.fmtTitleHtml;
  var optionValueText = IND_RENDER.optionValueText, expHtml = IND_RENDER.expHtml;
  var clauseHash = IND_RENDER.clauseHash, openTxView = IND_RENDER.openTxView;
  /* 启动恢复期间主进程可能已经发来新标签/打开文件/关窗确认；事件监听先挂上，依赖文档状态的动作排队到恢复完成 */
  var BOOT_READY = false, BOOT_QUEUE = [], PENDING_CLOSE_ASK = false, askCloseNow = null;
  function whenReady(fn) {
    if (BOOT_READY) { try { fn(); } catch (e) { } return; }
    BOOT_QUEUE.push(fn);
  }
  function flushBootQueue() {
    BOOT_READY = true;
    var q = BOOT_QUEUE.splice(0);
    for (var i = 0; i < q.length; i++) { try { q[i](); } catch (e) { } }
    if (PENDING_CLOSE_ASK) { PENDING_CLOSE_ASK = false; if (askCloseNow) askCloseNow(); }
  }
  /* 切换规范前检查未保存改动：由关闭确认弹层统一接管，切规范入口在 bindClosePrompt 之前绑定，运行时调用 */
  var beforeSwitchGuard = null;
  var EXP_DONE = { dir: '' };
  var EXP_PICK = { items: [], dir: '', parent: '', dirs: [], docx: [], places: [], conflictMode: 'overwrite', reqSeq: 0, loading: false, busy: false };
  var tplState = { kind: 'self', data: null, loading: false, busy: false, error: '' };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normNumText(v) {
    return String(v == null ? '' : v)
      .replace(/[\uFF10-\uFF19]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/\uFF0E/g, '.')
      .replace(/\uFF0D/g, '-');
  }
  function num(v) { var n = parseFloat(normNumText(v)); return isFinite(n) ? n : 0; }
  function fmt(n) {
    n = num(n);
    return String(Math.round(n * 100) / 100);
  }
  function fmt1(n) { return num(n).toFixed(1).replace(/\.0$/, '') || '0'; }
  function baseName(p) { return String(p || '').split(/[\\/]/).pop() || ''; }
  function normPath(p) { return String(p || '').trim().replace(/\//g, '\\').replace(/\\+/g, '\\').toLowerCase(); }
  function findDocByPath(p) {
    var key = normPath(p);
    if (!key) return -1;
    for (var i = 0; i < DOCS.length; i++) if (DOCS[i].file && normPath(DOCS[i].file) === key) return i;
    return -1;
  }
  function releaseDocFile(filePath) {
    if (!filePath || !(window.GBApi && window.GBApi.releaseFile)) return;
    var key = normPath(filePath);
    for (var i = 0; i < DOCS.length; i++) if (DOCS[i].file && normPath(DOCS[i].file) === key) return;
    try { Promise.resolve(window.GBApi.releaseFile(filePath)).catch(function () { }); } catch (e) { }
  }
  function closeTabAt(xi) {
    if (isNaN(xi) || xi < 0 || xi >= DOCS.length || DOCS.length <= 1) return;
    var d = DOCS[xi];
    if (d && d.dirty && !window.confirm('标签“' + docLabel(d) + '”有未保存的更改，确定关闭这个标签吗？')) return;
    DOCS.splice(xi, 1);
    if (ACTIVE >= DOCS.length) ACTIVE = DOCS.length - 1;
    else if (xi < ACTIVE) ACTIVE--;
    releaseDocFile(d && d.file);
    selectDocRender();
  }
  /* “不保存”：把已绑定 .gbr 的改动从原文件重读回来，未绑定文件的草稿标签直接丢弃，再刷新自动存档 */
  function discardUnsaved() {
    var drop = [], reads = [];
    DOCS.forEach(function (d) {
      if (!d.dirty) return;
      if (!d.file) { drop.push(d); return; }
      if (!(window.GBApi && window.GBApi.readTextFile)) { reads.push(Promise.reject(new Error('桌面版才支持读取项目文件'))); return; }
      reads.push(window.GBApi.readTextFile(d.file).then(function (r) {
        if (!r || !r.ok) { drop.push(d); return null; }
        var txt = typeof r.content === 'string' ? r.content : (typeof r.text === 'string' ? r.text : '');
        var pr = IO.parseGbr(txt);
        if (!pr.ok) { drop.push(d); return null; }
        var adopt = (window.GBFileStale && typeof window.GBFileStale.adoptBaseline === 'function')
          ? window.GBFileStale.adoptBaseline(d.file, r)
          : Promise.resolve({ ok: true });
        return Promise.resolve(adopt).then(function (ar) {
          if (!ar || ar.ok === false) { drop.push(d); return null; }
          d.state = pr.state;
          invalidateDocBody(d);
          d.dirty = false;
          return null;
        });
      }, function () {
        drop.push(d);
        return null;
      }));
    });
    return Promise.all(reads).then(function () {
      if (drop.length) {
        var activeDoc = DOCS[ACTIVE];
        DOCS = DOCS.filter(function (d) { return drop.indexOf(d) < 0; });
        if (!DOCS.length) { DOCS = [makeDoc(IO.emptyState(), '')]; ACTIVE = 0; }
        else { ACTIVE = DOCS.indexOf(activeDoc); if (ACTIVE < 0) ACTIVE = 0; }
      }
      drop.forEach(function (d0) { if (d0 && d0.file) releaseDocFile(d0.file); });
      DOCS.forEach(function (d) { d.dirty = false; });
    });
  }
  var toastTimer = null;
  var expProgHold = false;   /* 单份导出目录刷新时保持显示进度提示，导出结束后再收起 */
  function toast(msg, ms) {
    expProgHold = false;
    var el = $('toast');
    if (!el) return;
    el.classList.remove('toast-info');
    el.textContent = String(msg || '');
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2800);
  }
  /* 手填自由文本单字段上限与 normalizeState 保持一致；超长粘贴立即截断并提示。 */
  function clipFieldInput(t) {
    var max = (typeof IO !== 'undefined' && IO && IO.FREE_TEXT_MAX) || 50000;
    var v = String(t && t.value != null ? t.value : '');
    if (v.length > max) {
      v = v.slice(0, max);
      if (t) t.value = v;
      toast('单个字段最多 ' + max + ' 字，超出部分已截断');
    }
    return v;
  }
  function cur() { return DOCS[ACTIVE] || DOCS[0]; }
  function S() { return cur().state; }
  function cs(id, make) {
    var st = S();
    if (!st.c[id] || typeof st.c[id] !== 'object') { if (!make) return {}; st.c[id] = {}; }
    return st.c[id];
  }
  /* 人工改过评价要点/得分/材料后，清掉自动识别来源与按字段的自动标记，后续“只填空格”不再覆盖 */
  function clearAuto(o) {
    if (!o) return;
    delete o.src; delete o.__autoEv; delete o.__autoScore;
  }
  function newDocId() { return 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36); }
  function makeDoc(state, file, forceTab) {
    return {
      id: newDocId(), file: file || '', state: IO.normalizeState(state || IO.emptyState()),
      dirty: false, hash: '#/', scroll: 0, saving: false,
      _body: null, _syncedBody: null, _bodyDirty: true
    };
  }
  function isBlankState(st) {
    if (!st) return true;
    var p = st.project || {};
    if (String(p.name || '').trim() || String(p.builder || '').trim() || String(p.partner || '').trim() || String(p.level || '').trim() || String(p.sceneImg || '').trim()) return false;
    var b = st.basic || {};
    if (String(b.ev || '').trim() || String(b.att || '').trim() || attMetaPresent(b)) return false;
    var cc = st.c || {};
    var ids = Object.keys(cc);
    for (var i = 0; i < ids.length; i++) {
      var x = cc[ids[i]] || {};
      if (x.na || x.score != null || String(x.ev || '').trim() || String(x.att || '').trim() || attMetaPresent(x)) return false;
    }
    return true;
  }
  function isBlankDoc(d) { return d && !String(d.file || '').trim() && !d.dirty && isBlankState(d.state); }
  /* 当前窗口是否只有一个纯净空标签：左上角切换/新建跨规范时交给主进程判断复用窗口或关闭空窗 */
  function isWindowBlank() {
    if (!DOCS || DOCS.length !== 1) return false;
    var d = DOCS[0];
    if (!d) return true;
    if (String(d.file || '').trim()) return false;
    if (d.dirty) return false;
    return isBlankState(d.state);
  }
  function docLabel(d) {
    var p = (d.state && d.state.project) || {};
    return String(p.name || '').trim() || (d.file ? baseName(d.file).replace(/\.gbr$/i, '') : '未命名报告');
  }
  function cloneState(st) {
    try { return JSON.parse(JSON.stringify(st || {})); } catch (e) { return {}; }
  }
  function updateTitleInd() {
    var d = cur();
    if (!d) return;
    var nm = docLabel(d);
    var std = (CTX.standard && CTX.standard.shortName) || META.shortName || 'GB/T 50878';
    document.title = (nm === '未命名报告' ? '绿色工业建筑自评估报告' : nm + ' - 绿色工业建筑自评估报告') +
      ' · ' + std + (d.dirty ? ' *' : '');
  }
  function markDirty() {
    var d = cur();
    if (!d) return;
    invalidateDocBody(d);
    d.dirty = true;
    AUTO.ok = false;
    updateSaveTag();
    updateTitleInd();
    if (typeof renderTabs === 'function') renderTabs();
    scheduleAutosave();
    if (!String(d.file || '')) pushWinLabel();
  }
  function touch() { markDirty(); }

  function updateSaveTag() {
    var el = $('saveTag');
    if (!el) return;
    var d = cur();
    if (!d) { el.textContent = ''; el.title = ''; return; }
    el.classList.remove('dirty', 'warn', 'err');
    if (LOCAL_ONLY) {
      if (d.file) {
        el.textContent = d.dirty ? '尚未保存到文件' : '已保存到项目文件';
        if (d.dirty) el.classList.add('dirty');
        el.title = d.dirty ? '改动还没写进 .gbr 文件，请点「保存」' : '当前内容已保存到 .gbr 项目文件';
      } else {
        el.textContent = '临时窗口·关闭即丢';
        el.classList.add('warn');
        el.title = '当前窗口使用临时内存存档，关闭后不会恢复；需要保留请「保存」为 .gbr 文件';
      }
      return;
    }
    if (d.dirty && (AUTO.err || AUTO.retrying)) {
      el.classList.add('err');
      el.innerHTML = '<span>自动存档失败，请立即手动保存</span>' +
        '<button type="button" class="save-retry" data-auto-retry="1"' + (AUTO.retrying ? ' disabled' : '') + '>' +
        (AUTO.retrying ? '重试中…' : '重试') + '</button>';
      el.title = AUTO.err
        ? '本机自动存档失败：' + AUTO.err + '。请立即点「保存」把报告存成 .gbr 文件，或点「重试」再次自动存档。'
        : '正在重试本机自动存档，请稍候…';
      return;
    }
    if (d.dirty && AUTO.saving) {
      el.textContent = '正在保存';
      el.classList.add('dirty');
      el.title = '正在写入本机自动存档，请稍候…';
      return;
    }
    if (d.dirty) {
      el.textContent = AUTO.ok ? '本地草稿缓存中' : '有未保存更改';
      el.classList.add('dirty');
      el.title = AUTO.ok ? '当前改动已写入本机自动存档草稿，但尚未保存到 .gbr 项目文件' : '改动尚未写入 .gbr 项目文件';
    }
    else if (d.file) { el.textContent = '已保存到项目文件'; el.title = '当前内容已保存到 .gbr 项目文件'; }
    else { el.textContent = '新报告 · 未保存到文件'; el.title = '当前是新报告，还没有对应的 .gbr 文件'; }
  }

  /* ---------- 顶部同步 ---------- */
  function updateTopSummary() {
    var mid = $('topbarMid');
    if (!mid) return;
    var T = IO.totals(S(), DATA);
    var decl = String((S().project && S().project.level) || '').trim();
    var declRank = IO.levelRank(decl);
    var showRank = declRank || T.star || 0;
    var showDisp = decl ? IO.levelStars(decl) : IO.levelStars(T.starLabel);
    var starCls = showRank ? 'gold' : (T.requiredState === 'fail' ? 'red' : (T.requiredState === 'pending' ? 'gold' : 'gray'));
    var reqTitle = '设计阶段参评必达分合计 ' + fmt(T.requiredNeed) + ' 分';
    if (T.requiredState === 'pending') reqTitle += '；待确认：' + T.requiredPending.join('、');
    if (T.requiredState === 'fail') reqTitle += '；低于必达分：' + T.failRequired.join('、');
    var reqPill = T.requiredState === 'pending'
      ? '<span class="pill gold" title="' + esc(reqTitle) + '">必达分待确认 ' + T.requiredPending.length + ' 条</span>'
      : '<span class="pill ' + (T.requiredState === 'fail' ? 'red' : '') + '" title="' + esc(reqTitle) + '">必达分 ' + fmt(T.requiredEarned) + ' / ' + fmt(T.requiredNeed) + '</span>';
    mid.innerHTML =
      '<span class="pill">总得分 <b style="font-size:13px">' + fmt(T.total) + '</b></span>' +
      '<span class="pill ' + starCls + '">' + esc(showDisp) + '</span>' + reqPill;
  }
  function updateStdName() {
    var t = $('stdNameText');
    if (t) t.textContent = (CTX.standard && CTX.standard.name) || META.name || 'GB/T 50878-2013';
  }
  function pushWinLabel() {
    if (!(window.GBApi && window.GBApi.winLabel)) return;
    var d = cur();
    if (!d) return;
    try { window.GBApi.winLabel({ label: docLabel(d), file: d.file || '', blank: isWindowBlank() }); } catch (e) { }
  }
  function tabName(d) { return docLabel(d) + (d.dirty ? ' *' : ''); }
  function renderTabs() {
    var el = $('fileTabs');
    if (!el) return;
    el.innerHTML = DOCS.map(function (d, i) {
      return '<button type="button" class="ftab' + (i === ACTIVE ? ' on' : '') + '" data-tab="' + i + '" title="' + esc(docLabel(d)) + '">' +
        '<span class="dot"></span><span class="ft-nm">' + esc(tabName(d)) + '</span>' +
        (DOCS.length > 1 ? '<span class="ft-x" data-tabx="' + i + '" title="关闭标签">×</span>' : '') + '</button>';
    }).join('') + '<button type="button" class="ftab-add" id="ftabAdd" title="新建空白标签">＋</button>';
  }
  function renderNav() {
    var nav = $('nav');
    if (!nav) return;
    var curCh = '';
    if (CUR.page === 'chapter') curCh = CUR.code;
    else if ((CUR.page === 'clause' || CUR.page === 'exp') && BY[CUR.id]) curCh = BY[CUR.id].ch;
    var items = [{ c: '', n: '总览' }].concat(CHS.map(function (c) { return { c: c.code, n: c.name }; }));
    nav.innerHTML = items.map(function (it) {
      var on = it.c === '' ? !curCh : curCh === it.c;
      return '<a class="' + (on ? 'on' : '') + '" href="' + (it.c ? '#/c/' + it.c : '#/') + '" data-go="' + (it.c ? '#/c/' + it.c : '#/') + '"' +
        (on ? ' aria-current="page"' : '') + '>' +
        (it.c ? '<i>' + it.c + '</i>' : '') + esc(it.n) + '</a>';
    }).join('');
  }
  function refreshChrome() { renderTabs(); updateTopSummary(); updateSaveTag(); updateTitleInd(); pushWinLabel(); }

  /* ---------- 通用弹层（复用 #pre） ---------- */
  function closePre() {
    var pre = $('pre');
    if (pre) pre.hidden = true;
    PENDING_EXPORT = null;
  }
  function openPre(title, html, sum, opts) {
    var o = opts || {};
    var pre = $('pre');
    if (!pre) return;
    $('preTitle').textContent = title || '';
    $('preSum').textContent = sum || '';
    $('preBody').innerHTML = html || '';
    $('preTip').textContent = o.tip || '';
    var show = function (id, on) { var b = $(id); if (b) b.style.display = on ? '' : 'none'; };
    show('preCopy', !!o.copy);
    show('preExport', false);
    show('preGo', !!o.go);
    if ($('preGo')) $('preGo').textContent = o.goLabel || '忽略提醒，仍然导出';
    if ($('preBack')) $('preBack').textContent = o.backLabel || (o.go ? '返回修改' : '关闭');
    PENDING_EXPORT = o.go && o.onGo ? o.onGo : null;
    pre.hidden = false;
  }
  function helpFmtTime(ts) {
    var d = new Date(+ts || 0);
    if (!+ts || isNaN(d.getTime())) return '';
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function helpFmtSize(n) {
    n = +n || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function buildIndHelpHtml() {
    return '<div class="help-grid">' +
      '<section class="help-sec"><h4>① 数据只存在本机</h4>' +
      '<p>自动存档、备份和错误日志都保存在这台电脑，不会上传。换电脑或发给同事前，请用顶部「保存」存成 <b>.gbr</b> 文件。</p></section>' +
      '<section class="help-sec"><h4>② 工业自评估计分</h4>' +
      '<p>第 4～10 章评分项按参评条文折算为 100 分（有“○ 可不参评”或“因项目情况不参评”时从分母扣除）；第 11 章技术进步与创新为附加分，最高 10 分。设计阶段参评必达分条文合计 ' +
      esc(fmt(META.requiredDesign || 9.8)) + ' 分，每一条均不得低于其必达分；未选择得分的按“待确认”处理，全部确认达标前不判定星级。</p></section>' +
      '<section class="help-sec"><h4>③ 导出前先点「体检」</h4>' +
      '<p>自动计分和导入还原仅作辅助。导出前请点顶部「体检」，核对项目基本信息、必达分、星级、评价要点与实际提交材料；低于必达分时不能导出报告。</p></section>' +
      '<section class="help-sec"><h4>④ 导出模板</h4>' +
      '<p>顶部「模板」可上传、切换、删除自评估报告和绿色专篇使用的 Word 模板，也可一键恢复内置模板。启用自定义模板后，导出时按自动识别结果填表，固定文字和格式保持模板原样。</p></section>' +
      '<section class="help-sec"><h4>⑤ 自动备份与恢复</h4>' +
      '<p>覆盖保存 <b>.gbr</b> 前会自动保留上一版（每个项目单独一个子文件夹，最多 3 份；内容未变不重复备份）。下方只列每个文件的最近一份，「打开文件夹」可查看该项目全部备份；「恢复为副本」会另存并在新标签打开，不覆盖原文件或当前报告。备份在所有规范窗口共用，恢复时按文件所属规范自动路由；打开当前报告对应的备份时可用「对比上一份」只读查看条文、得分、材料变化。</p></section>' +
      '<section class="help-sec"><h4>⑥ 出错时怎么排查</h4>' +
      '<p>程序内部错误写入用户数据目录的 <b>logs\\main-error.log</b>（超过 2MB 轮转，保留最近 3 份）；已保存的 .gbr 不会因程序崩溃丢失。</p></section>' +
      '<section class="help-sec"><h4>⑦ 版权与使用条款</h4>' +
      '<p>本软件及源代码、界面、文档的著作权归作者所有，保留所有权利。公开源码仅供学习、评估与协作，<b>并非开源许可</b>；未经书面授权，不得修改源码或安装包后对外分发，不得二次开发、反编译、删除版权标识或冒充官方版本。完整条款见项目根目录 <b>LICENSE</b>。</p></section>' +
      '</div>' +
      '<div class="help-bak"><div class="hb-hd"><b>最近自动备份</b><span id="helpBakTip">读取中…</span>' +
      '<button class="btn sm ghost" id="helpBakRefresh" type="button">刷新</button></div>' +
      '<div id="helpBakList" class="help-bak-list">正在读取备份列表…</div></div>';
  }
  function indSnapAttText(v) {
    var out = [];
    String(v == null ? '' : v).replace(/\r\n?/g, '\n').split('\n').forEach(function (l) {
      var s = l.replace(/\s+/g, ' ').trim();
      if (s) out.push(s);
    });
    return out;
  }
  function indSnapEvText(v) {
    return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
  }
  /* 把一份工业状态归一成可比较快照：不修改当前状态，按当前工业计分规则核算总分/星级 */
  function buildIndBackupSnapshot(st) {
    var copy = IO.normalizeState(JSON.parse(JSON.stringify(st || {})));
    var T = window.GBIndScore.totals(copy, DATA);
    var out = {};
    var bst = copy.basic || {};
    out.basic = {
      title: '基本规定（3.1.1～3.1.6）', type: 'basic', score: null, status: '',
      content: window.GBBackupDiff.canon({ ev: indSnapEvText(bst.ev) }),
      materials: indSnapAttText(bst.att), checked: []
    };
    DATA.clauses.forEach(function (c) {
      if (!c || !c.id || c.type === 'basic') return;
      var stc = (copy.c && copy.c[c.id]) || {};
      var sv = c.preNo ? '—' : window.GBIndScore.clauseValue(c, copy);
      out[c.id] = {
        title: c.title || c.id, type: c.type || 'score', score: sv, status: '',
        content: window.GBBackupDiff.canon({ ev: indSnapEvText(stc.ev) }),
        materials: indSnapAttText(stc.att), checked: []
      };
    });
    return { total: T.total, grade: T.starLabel, clauses: out };
  }
  function compareIndBackup(id, btn) {
    if (!(window.GBApi && window.GBApi.readBackup)) { toast('对比备份需在桌面版中使用'); return; }
    var doc = DOCS[ACTIVE] || {};
    var curFile = String(doc.file || '');
    if (!curFile) { toast('当前报告尚未保存为 .gbr 文件，无法与上一份备份对比'); return; }
    var oldTxt = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '对比中…'; }
    window.GBApi.readBackup({ id: id }).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = oldTxt || '对比上一份'; }
      if (!r || !r.ok) { toast('读取备份失败：' + ((r && r.error) || '未知错误')); return; }
      var it = r.item || {};
      if (it.origPath && !window.GBBackupDiff.samePath(curFile, it.origPath)) { toast('当前打开的报告不是这份备份对应的文件'); return; }
      var oldSnap, curSnap;
      try {
        var pr = IO.parseGbr(String(r.content || ''));
        if (!pr || !pr.ok) throw new Error((pr && pr.error) || '备份文件无法解析');
        oldSnap = buildIndBackupSnapshot(pr.state);
        curSnap = buildIndBackupSnapshot(S());
      } catch (e) {
        toast('对比失败：' + String((e && e.message) || e));
        return;
      }
      var diff = window.GBBackupDiff.diff(oldSnap, curSnap);
      window.GBBackupDiff.open(diff, {
        oldName: it.origName || baseName(it.origPath || '') || '报告.gbr',
        oldTime: helpFmtTime(it.ts),
        curName: String((S().project && S().project.name) || '当前报告') + '（当前，含未保存修改）'
      });
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = oldTxt || '对比上一份'; }
      toast('对比失败：' + String((e && e.message) || e));
    });
  }
  function loadIndBackups() {
    var list = $('helpBakList'), tip = $('helpBakTip');
    if (!list) return;
    if (!(window.GBApi && window.GBApi.backupList)) {
      if (tip) tip.textContent = '仅桌面版支持';
      list.innerHTML = '<div class="help-empty">自动备份与恢复需要在桌面版中使用。</div>';
      return;
    }
    if (tip) tip.textContent = '读取中…';
    window.GBApi.backupList().then(function (r) {
      if (!r || !r.ok) {
        if (tip) tip.textContent = '读取失败';
        list.innerHTML = '<div class="help-empty">读取备份列表失败：' + esc((r && r.error) || '未知错误') + '</div>';
        return;
      }
      var items = r.items || [], seen = {}, latest = [];
      items.forEach(function (it) {
        var k = it.origPath || it.origName || it.id;
        if (seen[k]) return;
        seen[k] = 1;
        latest.push(it);
      });
      if (tip) tip.textContent = latest.length ? ('共 ' + latest.length + ' 个文件 · 每文件保留最近 3 份') : '暂无备份';
      if (!latest.length) {
        list.innerHTML = '<div class="help-empty">还没有自动备份。覆盖保存 .gbr 时会保留上一版。</div>';
        return;
      }
      var curFile = String(((DOCS[ACTIVE] || {}).file) || '');
      list.innerHTML = latest.map(function (it) {
        var canDiff = !!(curFile && window.GBBackupDiff && window.GBBackupDiff.samePath(curFile, it.origPath || '') && (it.stdId || STD_ID) === STD_ID);
        return '<div class="hbak"><div class="hbak-main">' +
          '<div class="hbak-name" title="' + esc(it.origPath || it.origName || '') + '">' + esc(it.origName || '报告.gbr') + '</div>' +
          '<div class="hbak-meta">最近备份于 ' + esc(helpFmtTime(it.ts)) + ' · ' + esc(helpFmtSize(it.size)) + (it.stdName ? ' · 规范 ' + esc(it.stdName) : '') + '</div>' +
          '</div>' +
          (canDiff ? '<button class="btn sm ghost" type="button" data-bak-diff="' + esc(it.id) + '">对比上一份</button>' : '') +
          '<button class="btn sm ghost" type="button" data-bak-dir="' + esc(it.id) + '">打开文件夹</button>' +
          '<button class="btn sm ghost" type="button" data-bak="' + esc(it.id) + '">恢复为副本</button></div>';
      }).join('');
    }).catch(function (e) {
      if (tip) tip.textContent = '读取失败';
      list.innerHTML = '<div class="help-empty">读取备份列表失败：' + esc(String((e && e.message) || e)) + '</div>';
    });
  }
  function openIndBackupDir(id) {
    if (!id || !(window.GBApi && window.GBApi.openBackupDir)) return;
    window.GBApi.openBackupDir(id).then(function (r) {
      if (r && r.ok === false && r.error) toast('打开备份文件夹失败：' + r.error);
    }).catch(function (e) { toast('打开备份文件夹失败：' + ((e && e.message) || e)); });
  }
  function restoreIndBackup(id, btn) {
    if (!id || !(window.GBApi && window.GBApi.restoreBackup)) return;
    var openPaths = [];
    DOCS.forEach(function (x) { if (x && x.file) openPaths.push(x.file); });
    var oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '恢复中…'; }
    window.GBApi.restoreBackup({ id: id, openPaths: openPaths }).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = oldText || '恢复为副本'; }
      if (!r || !r.ok) {
        if (r && r.canceled) return;
        toast('恢复失败：' + ((r && r.error) || '未知错误'));
        return;
      }
      if (r.routed) {
        closeHelpInd();
        toast('备份属于其他规范，已恢复到对应规范窗口：' + (baseName(r.path || '') || '副本'));
        return;
      }
      closeHelpInd();
      if (typeof r.content === 'string') openInto(r.content, r.path || '', true);
      else toast('已恢复备份副本：' + (baseName(r.path || '') || ''));
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = oldText || '恢复为副本'; }
      toast('恢复失败：' + ((e && e.message) || e));
    });
  }
  function closeHelpInd() { var h = $('help'); if (h) h.hidden = true; }
  function showHelp() {
    var root = $('help'), body = $('helpBody');
    if (!root) return;
    if (body) body.innerHTML = buildIndHelpHtml();
    root.hidden = false;
    loadIndBackups();
  }
  function bindHelpUI() {
    var root = $('help'), body = $('helpBody');
    if (!root || root.__indHelpBound) return;
    root.__indHelpBound = true;
    ['helpX', 'helpOk'].forEach(function (id) {
      var b = $(id); if (b) b.addEventListener('click', closeHelpInd);
    });
    root.addEventListener('mousedown', function (ev) { if (ev.target === root) closeHelpInd(); });
    if (body) body.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('#helpBakRefresh')) { loadIndBackups(); return; }
      var df = t.closest('[data-bak-diff]');
      if (df) { if (!df.disabled) compareIndBackup(df.getAttribute('data-bak-diff'), df); return; }
      var db = t.closest('[data-bak-dir]');
      if (db) { openIndBackupDir(db.getAttribute('data-bak-dir')); return; }
      var rb = t.closest('[data-bak]');
      if (rb) { restoreIndBackup(rb.getAttribute('data-bak'), rb); }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !root.hidden) {
        if (window.GBBackupDiff && window.GBBackupDiff.isOpen && window.GBBackupDiff.isOpen()) return;
        closeHelpInd();
      }
    });
  }
  function closeExportDone() { var r = $('expDone'); if (r) r.hidden = true; }
  function expFailNameInd(f) {
    var p = f && f.path ? baseName(f.path) : '';
    if (p) return p;
    if (f && f.kind === 'self') return '绿色工业建筑自评估报告';
    if (f && f.kind === 'shenzhen') return '绿色专篇（工业建筑·设计阶段）';
    return '报告';
  }
  function expFailReasonInd(f) {
    if (!f) return '未完成';
    if (f.canceled) return '已取消导出';
    return String(f.error || '未完成');
  }
  function expFailedFilesInd(r) {
    return ((r && r.files) || []).filter(function (f) { return f && !f.ok; });
  }
  function expFailBriefInd(r) {
    var bad = expFailedFilesInd(r);
    if (bad.length > 1) return bad.map(function (f) { return expFailNameInd(f) + '：' + expFailReasonInd(f); }).join('；');
    return String((r && r.error) || (bad[0] && expFailReasonInd(bad[0])) || '未知错误');
  }
  function expShowAllDoneInd(r, dir) {
    var files = (r && r.files) || [];
    var good = files.filter(function (f) { return f && f.ok && f.path; }).map(function (f) { return f.path; });
    var failed = expFailedFilesInd(r);
    var opts = {};
    if (failed.length) opts.failed = failed;
    var extra = '';
    if (r && r.overwritten && r.overwritten.length) extra = '已覆盖 ' + r.overwritten.length + ' 个旧文件。';
    else if (r && r.renamed && r.renamed.length) extra = '旧文件已保留，部分新文件已自动改名。';
    if (extra) opts.note = extra;
    showExportDone(good, dir || (r && r.dir) || '', opts);
  }
  function showExportDone(pathOrList, dir, opts) {
    expProgHideSticky();
    var o = opts || {};
    var raw = Array.isArray(pathOrList) ? pathOrList : (pathOrList ? [pathOrList] : []);
    var list = [];
    raw.forEach(function (f) {
      if (!f) return;
      if (typeof f === 'string') list.push({ path: f });
      else if (f.ok !== false && f.path) list.push(f);
    });
    var failed = (o.failed || []).filter(function (f) { return f && f.ok === false; });
    if (!list.length && !failed.length) return;
    var root = $('expDone'), body = $('expDoneBody');
    if (!root || !body) {
      var msg = list.length
        ? ('已导出 ' + list.length + ' 份到：' + (dir || '') + (failed.length ? '；另有 ' + failed.length + ' 份未导出' : ''))
        : ('以下报告未导出：' + failed.map(function (f) { return expFailNameInd(f) + '（' + expFailReasonInd(f) + '）'; }).join('；'));
      toast(msg);
      return;
    }
    if (!dir && list[0]) dir = String(list[0].path || '').replace(/[\\/][^\\/]+$/, '');
    EXP_DONE.dir = dir || '';
    var html = '';
    if (dir) html += '<div class="exp-done-dir">导出位置：' + esc(dir) + '</div>';
    if (list.length) {
      html += '<div class="exp-done-list">' + list.map(function (f) {
        var p = String(f.path || ''), nm = baseName(p);
        return '<div class="exp-done-item"><span class="exp-done-ico">DOCX</span>' +
          '<div class="exp-done-info"><b>' + esc(nm) + '</b><span>' + esc(p) + '</span></div>' +
          '<button class="btn sm ghost" type="button" data-exp-open="' + esc(p) + '">直接打开文档</button></div>';
      }).join('') + '</div>';
    }
    if (o.note) html += '<div class="exp-done-note">' + esc(o.note) + '</div>';
    if (failed.length) {
      html += '<div class="exp-done-warn">以下报告未导出：' +
        failed.map(function (f) { return esc(expFailNameInd(f)) + '（' + esc(expFailReasonInd(f)) + '）'; }).join('；') +
        '</div>';
    }
    body.innerHTML = html;
    if ($('expDoneSum')) $('expDoneSum').textContent = failed.length
      ? ('已导出 ' + list.length + ' 份，未导出 ' + failed.length + ' 份')
      : ('已导出 ' + list.length + ' 份');
    if ($('expDoneTip')) $('expDoneTip').textContent = failed.length
      ? ('成功 ' + list.length + ' 份，其余未导出')
      : '文件已保存到本机';
    root.hidden = false;
  }

  /* 全部一起导出（2 份）：应用内选择输出文件夹，检测同名文件并支持覆盖/自动改名 */
  function expProgHideSticky() {
    if (!expProgHold) return;
    expProgHold = false;
    clearTimeout(toastTimer);
    var el = $('toast');
    if (el) el.classList.remove('show');
  }
  function expProgShowSticky(msg) {
    var el = $('toast');
    if (!el) return;
    clearTimeout(toastTimer);
    el.textContent = msg;
    el.classList.add('show');
    expProgHold = true;
  }
  function expProgressTextInd(p) {
    if (!p) return '';
    var pos = p.total > 1 ? ('（第 ' + p.index + '/' + p.total + ' 份' + (p.name ? '：' + p.name : '') + '）') : '';
    if (p.phase === 'toc') return (p.active ? '正在刷新目录页码…' : '正在写入文件…') + pos;
    if (p.phase === 'file') {
      return p.total > 1
        ? ('正在生成第 ' + p.index + '/' + p.total + ' 份报告' + (p.name ? '：' + p.name : '') + '…')
        : '正在生成报告…';
    }
    return '';
  }
  function expProgressHandleInd(p) {
    if (!p) return;
    if (p.phase === 'done') { expProgHideSticky(); return; }
    var msg = expProgressTextInd(p);
    if (!msg) return;
    var root = $('expPick');
    if (root && !root.hidden && EXP_PICK.busy) {
      var tip = $('expTip'), ok = $('expOk');
      if (tip) tip.textContent = msg;
      if (ok) {
        ok.disabled = true;
        ok.textContent = p.total > 1 ? ('正在导出（' + p.index + '/' + p.total + '）…') : '正在导出…';
      }
      return;
    }
    expProgShowSticky(msg);
  }
  function expFmtTimeInd(ms) {
    try { return new Date(ms).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return ''; }
  }
  function expFmtSizeInd(n) {
    n = +n || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  function expTargetNamesInd() {
    var out = {}, arr = [];
    (EXP_PICK.items || []).forEach(function (it) {
      var n = String((it && it.fileName) || '');
      if (!n) return;
      arr.push(n);
      out[n.toLowerCase()] = true;
    });
    return { list: arr, map: out };
  }
  function expConflictMapInd() {
    var t = expTargetNamesInd(), cmap = {}, n = 0;
    (EXP_PICK.docx || []).forEach(function (f) {
      var key = String(f.name || '').toLowerCase();
      if (t.map[key]) { cmap[key] = 1; n++; }
    });
    return { names: t, cmap: cmap, count: n };
  }
  function expRenderTargetInd() {
    var target = $('expTarget'), tip = $('expTip'), ok = $('expOk');
    if (!target || !tip || !ok) return;
    var c = expConflictMapInd();
    if (EXP_PICK.conflictMode !== 'rename') EXP_PICK.conflictMode = 'overwrite';
    var planHtml = c.names.list.map(function (n) {
      var over = !!c.cmap[n.toLowerCase()];
      return '<span><span class="nm" title="' + esc(n) + '">' + esc(n) + '</span>' +
        '<span class="exp-tag ' + (over ? 'over' : 'new') + '">' + (over ? '同名，将覆盖' : '新建') + '</span></span>';
    }).join('');
    var html = '<div><b>本次将生成（' + c.names.list.length + ' 份）：</b></div><div class="exp-plan">' + planHtml + '</div>';
    if (c.count) {
      html += '<div class="exp-conflict" id="expConflict">' +
        '<b>发现 ' + c.count + ' 个同名文件：</b>' +
        '<label><input type="radio" name="expMode" value="overwrite"' + (EXP_PICK.conflictMode !== 'rename' ? ' checked' : '') + '> 覆盖旧文件</label>' +
        '<label><input type="radio" name="expMode" value="rename"' + (EXP_PICK.conflictMode === 'rename' ? ' checked' : '') + '> 保留旧文件，新报告自动加（2）另存</label>' +
        '</div>';
    }
    target.innerHTML = html;
    if (EXP_PICK.busy) {
      ok.disabled = true;
      ok.textContent = '正在导出…';
      tip.textContent = '正在生成报告，请稍候…';
    } else if (EXP_PICK.loading || !EXP_PICK.dir) {
      ok.disabled = true;
      ok.textContent = '导出到当前文件夹';
      tip.textContent = EXP_PICK.loading ? '正在读取文件夹…' : '请选择输出文件夹。';
    } else if (c.count) {
      ok.disabled = false;
      if (EXP_PICK.conflictMode === 'rename') {
        ok.textContent = '自动改名并导出';
        tip.textContent = '旧文件保留，新报告用不重名文件名保存。';
      } else {
        ok.textContent = '覆盖同名文件并导出';
        tip.textContent = '将覆盖 ' + c.count + ' 个同名文件。';
      }
    } else {
      ok.disabled = false;
      ok.textContent = '导出到当前文件夹';
      tip.textContent = '当前文件夹没有同名文件，不会覆盖旧文件。';
    }
  }
  function expRenderInd() {
    var root = $('expPick');
    if (!root) return;
    $('expPath').value = EXP_PICK.dir || '';
    $('expUp').disabled = EXP_PICK.busy || !EXP_PICK.parent;
    $('expSum').textContent = '共 ' + (EXP_PICK.dirs || []).length + ' 个文件夹 · ' + (EXP_PICK.docx || []).length + ' 个 Word 文档';
    var dcur = String(EXP_PICK.dir || '').toLowerCase();
    $('expPlaces').innerHTML = (EXP_PICK.places || []).map(function (p) {
      var on = dcur && String(p.path || '').toLowerCase() === dcur;
      return '<button type="button" class="exp-place' + (on ? ' on' : '') + '" data-exp-place="' + esc(p.path) + '" title="' + esc(p.path) + '">' + esc(p.name) + '</button>';
    }).join('');
    var folders = EXP_PICK.dirs || [];
    $('expFolders').innerHTML = folders.length ? folders.map(function (d) {
      return '<button type="button" class="exp-item" data-exp-dir="' + esc(d.path) + '" title="' + esc(d.path) + '">' +
        '<span class="exp-ico">▸</span><span class="exp-nm">' + esc(d.name) + '</span></button>';
    }).join('') : '<div class="exp-empty">没有子文件夹</div>';
    var files = EXP_PICK.docx || [];
    var cmap = expConflictMapInd().cmap;
    $('expFilesHd').textContent = '已有 Word 文档（' + files.length + '）';
    $('expFiles').innerHTML = files.length ? files.map(function (f) {
      var conf = !!cmap[String(f.name || '').toLowerCase()];
      var meta = [expFmtTimeInd(f.mtime), expFmtSizeInd(f.size)].filter(Boolean).join(' · ');
      return '<div class="exp-item exp-file' + (conf ? ' conflict' : '') + '" title="' + esc(f.path) + '">' +
        '<span class="exp-ico">W</span><span class="exp-nm">' + esc(f.name) + '</span>' +
        (meta ? '<span class="exp-meta">' + esc(meta) + '</span>' : '') +
        (conf ? '<span class="exp-badge">将覆盖</span>' : '') + '</div>';
    }).join('') : '<div class="exp-empty">当前文件夹没有 Word 文档</div>';
    expRenderTargetInd();
  }
  function expShowLoadErrorInd(msg) {
    var folders = $('expFolders'), files = $('expFiles');
    if (folders) folders.innerHTML = '<div class="exp-empty">' + esc(msg) + '</div>';
    if (files) files.innerHTML = '<div class="exp-empty">换一个文件夹试试</div>';
    if (EXP_PICK.dir) expRenderInd(); else expRenderTargetInd();
  }
  function expLoadDirInd(dir) {
    if (!(window.GBApi && window.GBApi.exportListDir)) return;
    var seq = ++EXP_PICK.reqSeq;
    EXP_PICK.loading = true;
    EXP_PICK.busy = false;
    $('expFolders').innerHTML = '<div class="exp-empty">正在读取…</div>';
    $('expFiles').innerHTML = '<div class="exp-empty">正在读取…</div>';
    expRenderTargetInd();
    window.GBApi.exportListDir({ dir: dir || '' }).then(function (r) {
      if (seq !== EXP_PICK.reqSeq) return;
      EXP_PICK.loading = false;
      if (!r || !r.ok) {
        var msg = (r && r.error) || '读取文件夹失败';
        toast('打开文件夹失败：' + msg);
        if (EXP_PICK.dir) expRenderInd(); else expShowLoadErrorInd(msg);
        return;
      }
      EXP_PICK.dir = r.dir || '';
      EXP_PICK.parent = r.parent || '';
      EXP_PICK.dirs = r.dirs || [];
      EXP_PICK.docx = r.docx || [];
      EXP_PICK.places = r.places || [];
      expRenderInd();
    }).catch(function (e) {
      if (seq !== EXP_PICK.reqSeq) return;
      EXP_PICK.loading = false;
      toast('打开文件夹失败：' + ((e && e.message) || e));
      if (EXP_PICK.dir) expRenderInd(); else expShowLoadErrorInd('读取文件夹失败');
    });
  }
  function expClosePickerInd() {
    var root = $('expPick');
    if (root) root.hidden = true;
    EXP_PICK.reqSeq++;
    EXP_PICK.loading = false;
    EXP_PICK.busy = false;
    var nr = $('expNewRow');
    if (nr) nr.hidden = true;
  }
  function expBuildAllItemsInd() {
    var d = cur(), st = d.state;
    var base = String((st.project && st.project.name) || '工业项目').replace(/[\\/:*?"<>|]/g, '').trim() || '工业项目';
    var fills = IO.buildFills(st, DATA);
    var szData = IO.buildShenzhenData(st, DATA);
    var semSelf = IO.buildSemantic(st, DATA, 'self');
    var semSz = IO.buildSemantic(st, DATA, 'shenzhen');
    return [
      { kind: 'self', fileName: base + '-绿色工业建筑自评估报告.docx', fills: fills, semantic: semSelf },
      { kind: 'shenzhen', fileName: base + '-绿色专篇-工业建筑（设计阶段）.docx', data: szData, semantic: semSz }
    ];
  }
  function expOpenPickerInd() {
    var root = $('expPick');
    if (!root || !(window.GBApi && window.GBApi.exportListDir)) return expExportAllLegacyInd();
    var items;
    try { items = expBuildAllItemsInd(); }
    catch (e) { toast('生成导出内容失败：' + ((e && e.message) || e)); return; }
    EXP_PICK.items = items;
    EXP_PICK.dir = '';
    EXP_PICK.parent = '';
    EXP_PICK.dirs = [];
    EXP_PICK.docx = [];
    EXP_PICK.places = [];
    EXP_PICK.conflictMode = 'overwrite';
    EXP_PICK.loading = false;
    EXP_PICK.busy = false;
    var nr = $('expNewRow');
    if (nr) nr.hidden = true;
    root.hidden = false;
    expLoadDirInd('');
  }
  function expConfirmExportInd() {
    if (EXP_PICK.busy || EXP_PICK.loading || !EXP_PICK.dir || !EXP_PICK.items.length) return;
    EXP_PICK.busy = true;
    expRenderTargetInd();
    window.GBApi.exportIndAll({ items: EXP_PICK.items, dir: EXP_PICK.dir, conflictMode: EXP_PICK.conflictMode, knownExisting: (EXP_PICK.docx || []).map(function (f) { return String((f && f.name) || ''); }).filter(Boolean) }).then(function (r) {
      if (!r) { EXP_PICK.busy = false; expRenderTargetInd(); return; }
      if (r.canceled) {
        EXP_PICK.busy = false;
        expRenderTargetInd();
        if (r.files && r.files.length) toast('已取消导出，未生成任何文件');
        return;
      }
      var good = (r.files || []).filter(function (f) { return f && f.ok && f.path; });
      if (!r.ok) {
        if (good.length) {
          expClosePickerInd();
          expShowAllDoneInd(r, r.dir || EXP_PICK.dir);
          return;
        }
        EXP_PICK.busy = false;
        expRenderTargetInd();
        toast('一起导出失败：' + expFailBriefInd(r));
        return;
      }
      var dir = r.dir || EXP_PICK.dir;
      expClosePickerInd();
      expShowAllDoneInd(r, dir);
    }).catch(function (e) {
      EXP_PICK.busy = false;
      expRenderTargetInd();
      toast('一起导出失败：' + ((e && e.message) || e));
    });
  }
  function expExportAllLegacyInd() {
    var items;
    try { items = expBuildAllItemsInd(); }
    catch (e) { toast('生成导出内容失败：' + ((e && e.message) || e)); return; }
    toast('正在生成 2 份报告，请选择输出文件夹…');
    window.GBApi.exportIndAll({ items: items }).then(function (r) {
      if (!r) return;
      if (r.canceled) {
        if (r.files && r.files.length) toast('已取消导出，未生成任何文件');
        return;
      }
      var good = (r.files || []).filter(function (f) { return f && f.ok && f.path; });
      if (!r.ok) {
        if (good.length) { expShowAllDoneInd(r, r.dir || ''); return; }
        toast('一起导出失败：' + expFailBriefInd(r));
        return;
      }
      expShowAllDoneInd(r, r.dir || '');
    }).catch(function (e) {
      toast('一起导出失败：' + ((e && e.message) || e));
    });
  }
  function exportAllInd() {
    if (!(window.GBApi && window.GBApi.exportIndAll)) { toast('一起导出需在桌面版中使用'); return; }
    var r = collectIssues('export');
    if (r.errors.length) {
      openPre('导出前检查：有 ' + r.errors.length + ' 项需要先处理', r.html,
        '阻断 ' + r.errors.length + ' · 提醒 ' + r.warns.length,
        { go: false, backLabel: '返回修改', tip: '阻断问题处理完之前不能导出；请返回修改后再导出。' });
      return;
    }
    if (r.warns.length) {
      openPre('导出前检查：有 ' + r.warns.length + ' 项提醒', r.html,
        '阻断 0 · 提醒 ' + r.warns.length,
        { go: true, onGo: function () { closePre(); expOpenPickerInd(); }, tip: '提醒项不影响导出；确认后可继续导出。' });
      return;
    }
    expOpenPickerInd();
  }

  /* ---------- 导出 ---------- */
  function exportSelf() {
    var r = collectIssues('export');
    if (r.errors.length) {
      /* 阻断项必须先处理：不提供导出按钮，只能返回修改；不能再被“忽略提醒”绕过 */
      openPre('导出前检查：有 ' + r.errors.length + ' 项需要先处理', r.html,
        '阻断 ' + r.errors.length + ' · 提醒 ' + r.warns.length,
        { go: false, backLabel: '返回修改', tip: '阻断问题处理完之前不能导出；请返回修改后再导出。' });
      return;
    }
    if (r.warns.length) {
      /* 仅有提醒时允许确认后继续导出；必达分待确认仍按提醒放行，报告写“星级待确认” */
      openPre('导出前检查：有 ' + r.warns.length + ' 项提醒', r.html,
        '阻断 0 · 提醒 ' + r.warns.length,
        { go: true, onGo: function () { closePre(); performExport(); }, tip: '提醒项不影响导出；确认后可继续导出。' });
      return;
    }
    performExport();
  }
  function performExport() {
    if (!(window.GBApi && window.GBApi.exportInd)) { toast('导出工业自评估报告需在桌面版中使用'); return; }
    var d = cur(), fills, semantic;
    try {
      fills = IO.buildFills(d.state, DATA);
      semantic = IO.buildSemantic(d.state, DATA, 'self');
    }
    catch (e) { toast('生成导出内容失败：' + ((e && e.message) || e)); return; }
    var projName = String(d.state.project.name || '').trim();
    var fileName = projName ? (projName + '-绿色工业建筑自评估报告') : '绿色工业建筑自评估报告';
    toast('正在生成自评估报告…');
    window.GBApi.exportInd({ fills: fills, semantic: semantic, fileName: fileName }).then(function (r) {
      if (r && r.ok) { showExportDone(r.path, r.dir || ''); return; }
      if (r && r.canceled) return;
      toast('导出失败：' + ((r && r.error) || '未知错误'));
    }).catch(function (e) { toast('导出失败：' + ((e && e.message) || e)); });
  }

  /* 绿色专篇（工业建筑·设计阶段）：按工业自评估内容填写附件6模板 */
  function performExportShenzhenInd() {
    if (!(window.GBApi && window.GBApi.exportIndShenzhen)) { toast('导出绿色专篇需在桌面版中使用'); return; }
    var d = cur(), data, semantic;
    try {
      data = IO.buildShenzhenData(d.state, DATA);
      semantic = IO.buildSemantic(d.state, DATA, 'shenzhen');
    }
    catch (e) { toast('生成专篇数据失败：' + ((e && e.message) || e)); return; }
    var projName = String((d.state.project && d.state.project.name) || '').trim();
    var fileName = projName ? (projName + '-绿色专篇-工业建筑（设计阶段）') : '绿色专篇-工业建筑（设计阶段）';
    toast('正在生成绿色专篇…');
    window.GBApi.exportIndShenzhen({ data: data, semantic: semantic, fileName: fileName }).then(function (r) {
      if (r && r.ok) { showExportDone(r.path, r.dir || ''); return; }
      if (r && r.canceled) return;
      toast('导出失败：' + ((r && r.error) || '未知错误'));
    }).catch(function (e) { toast('导出失败：' + ((e && e.message) || e)); });
  }
  function exportShenzhenInd() {
    if (!(window.GBApi && window.GBApi.exportIndShenzhen)) { toast('导出绿色专篇需在桌面版中使用'); return; }
    var r = collectIssues('export');
    if (r.errors.length) {
      openPre('导出前检查：有 ' + r.errors.length + ' 项需要先处理', r.html,
        '阻断 ' + r.errors.length + ' · 提醒 ' + r.warns.length,
        { go: false, backLabel: '返回修改', tip: '阻断问题处理完之前不能导出；请返回修改后再导出。' });
      return;
    }
    if (r.warns.length) {
      openPre('导出前检查：有 ' + r.warns.length + ' 项提醒', r.html,
        '阻断 0 · 提醒 ' + r.warns.length,
        { go: true, onGo: function () { closePre(); performExportShenzhenInd(); }, tip: '提醒项不影响导出；确认后可继续导出。' });
      return;
    }
    performExportShenzhenInd();
  }

  /* ---------- 文件读写 ---------- */
  function loadDocsFromRaw(raw) {
    try {
      var j = JSON.parse(raw);
      if (!j || !Array.isArray(j.docs)) return false;
      var docs = j.docs.map(function (x) {
        var d = makeDoc(x.state || x, x.file || '');
        if (x.id) d.id = String(x.id).slice(0, 40);
        d.hash = /^#\//.test(x.hash || '') ? x.hash : '#/';
        d.scroll = Math.max(0, Math.round(Number(x.scroll) || 0));
        d.dirty = !!x.dirty;
        return d;
      }).filter(Boolean);
      if (!docs.length) return false;
      DOCS = docs;
      ACTIVE = Math.max(0, Math.min(docs.length - 1, parseInt(j.active, 10) || 0));
      return true;
    } catch (e) { return false; }
  }
  function newBlankTab(focusNew) {
    DOCS.push(makeDoc(IO.emptyState(), ''));
    if (focusNew !== false) ACTIVE = DOCS.length - 1;
    location.hash = '#/';
    refreshChrome();
    route();
    scheduleAutosave();
    return DOCS[ACTIVE];
  }
  function openInto(content, filePath, preferNew) {
    var pr = IO.parseGbr(content);
    if (!pr.ok) { toast(pr.error || '无法打开该文件'); return false; }
    var dup = filePath ? findDocByPath(filePath) : -1;
    if (dup >= 0) {
      ACTIVE = dup;
      selectDocRender();
      toast('这份报告已经打开了：' + baseName(filePath));
      return true;
    }
    var d = cur(), useNew = !!preferNew;
    if (!useNew && DOCS.length && isBlankDoc(d)) {
      d.state = pr.state; invalidateDocBody(d); d.file = filePath || ''; d.dirty = false; d.hash = '#/';
    } else {
      DOCS.push(makeDoc(pr.state, filePath || ''));
      ACTIVE = DOCS.length - 1;
    }
    location.hash = '#/';
    refreshChrome();
    route();
    scheduleAutosave();
    toast('已打开：' + baseName(filePath || '项目文件'));
    if (pr.migrations && pr.migrations.length) {
      var migMsg = '旧项目已按新版规则迁移：' + pr.migrations.join('；');
      toast(migMsg, 12000);
      var tEl = $('toast');
      if (tEl) tEl.classList.add('toast-info');
    }
    return true;
  }
  function fileOpen() {
    if (!(window.GBApi && window.GBApi.openProject)) { var fi = $('fileImport'); if (fi) fi.click(); return; }
    window.GBApi.openProject().then(function (r) {
      if (!r || !r.ok) { if (r && !r.canceled && r.error) toast(r.error); return; }
      if (r.routed) return;
      openInto(r.content, r.path || '');
    }).catch(function (e) { toast('打开失败：' + ((e && e.message) || e)); });
  }
  function fileOpenPath(p) {
    if (!p) return Promise.resolve(false);
    if (!(window.GBApi && window.GBApi.readTextFile)) { toast('本机文件打开需在桌面版中使用'); return Promise.resolve(false); }
    return window.GBApi.readTextFile(p).then(function (r) {
      if (r && r.routed) return false; /* 已路由到其他规范窗口，不在当前窗口报错 */
      if (r && r.ok && typeof r.content === 'string') return openInto(r.content, r.path || p);
      if (r && typeof r.text === 'string') return openInto(r.text, r.path || p);
      toast('打开失败：' + ((r && r.error) || '无法读取文件'));
      return false;
    }).catch(function (e) { toast('打开失败：' + ((e && e.message) || e)); return false; });
  }
  function showStaleConflict(d, r) {
    var filePath = (d && d.file) || (r && r.path) || '';
    var fileName = baseName(filePath) || '当前报告';
    function activate() {
      if (!d || DOCS.indexOf(d) < 0) { toast('该报告标签已关闭，无法继续保存'); return false; }
      var di = DOCS.indexOf(d);
      if (ACTIVE !== di) { ACTIVE = di; selectDocRender(); }
      return true;
    }
    if (!window.GBFileStale || typeof window.GBFileStale.show !== 'function') {
      toast((r && r.error) || '文件已被其他程序或窗口修改，为避免覆盖他人改动已取消保存；请重新载入磁盘版本，或使用“另存为”保存到新文件名');
      return;
    }
    window.GBFileStale.show({
      fileName: fileName,
      onReload: function () { reloadDocFromDisk(d); },
      onSaveAs: function () {
        if (!activate()) return;
        fileSave(true);
      }
    });
  }
  /* 只有用户明确选择重新载入并成功解析磁盘正文后，才刷新主进程文件锁基线 */
  function reloadDocFromDisk(d) {
    var di = DOCS.indexOf(d);
    if (di < 0) { toast('该报告标签已关闭，无法重新载入'); return Promise.resolve(false); }
    var filePath = d && d.file;
    if (!filePath) { toast('当前报告还没有对应的项目文件'); return Promise.resolve(false); }
    if (!(window.GBApi && window.GBApi.readTextFile)) { toast('桌面版才支持重新载入文件'); return Promise.resolve(false); }
    if (ACTIVE !== di) { ACTIVE = di; selectDocRender(); }
    return window.GBApi.readTextFile(filePath).then(function (r) {
      if (r && r.routed) { toast('该文件所属规范已变化，无法在当前窗口重新载入'); return false; }
      if (!r || !r.ok) { toast('重新载入失败：' + ((r && r.error) || '读取不到文件')); return false; }
      var txt = typeof r.content === 'string' ? r.content : (typeof r.text === 'string' ? r.text : '');
      var pr = IO.parseGbr(txt);
      if (!pr.ok) { toast('重新载入失败：' + (pr.error || '文件内容无效')); return false; }
      var diskPath = r.path || filePath;
      var adopt = (window.GBFileStale && typeof window.GBFileStale.adoptBaseline === 'function')
        ? window.GBFileStale.adoptBaseline(filePath, r)
        : Promise.resolve({ ok: true });
      return Promise.resolve(adopt).then(function (ar) {
        if (!ar || ar.ok === false) {
          toast('重新载入失败：' + ((ar && ar.error) || '文件校验失败'));
          return false;
        }
        var curDi = DOCS.indexOf(d);
        if (curDi < 0) { toast('该报告标签已关闭，无法重新载入'); return false; }
        if (ACTIVE !== curDi) { ACTIVE = curDi; selectDocRender(); }
        d.state = pr.state;
        invalidateDocBody(d);
        d.file = diskPath;
        d.dirty = false;
        d.hash = '#/';
        d.scroll = 0;
        selectDocRender();
        toast('已重新载入磁盘版本：' + baseName(diskPath));
        return true;
      });
    }).catch(function (e) {
      toast('重新载入失败：' + String((e && e.message) || e));
      return false;
    });
  }
  function fileSave(asNew) {
    var d = cur();
    if (!d || d.saving) return;
    if (!(window.GBApi && window.GBApi.saveProject)) { toast('保存需在桌面版中使用'); return; }
    var openPaths = [];
    DOCS.forEach(function (x) { if (x !== d && x.file) openPaths.push(x.file); });
    var path = (asNew || !d.file) ? null : d.file;
    var content = IO.serializeState(d.state);
    var sigAtSave = docStateSig(d);
    d.saving = true;
    window.GBApi.saveProject({ path: path, content: content, openPaths: openPaths, projectName: String((d.state && d.state.project && d.state.project.name) || '') }).then(function (r) {
      d.saving = false;
      if (r && r.ok) {
        var changedDuringSave = docStateSig(d) !== sigAtSave;
        d.file = r.path || d.file || '';
        d.dirty = changedDuringSave;
        refreshChrome();
        if (changedDuringSave) toast('已保存到：' + d.file + indSaveWarnSuffix(r) + '，但保存期间又有新改动，请再次保存');
        else toast('已保存：' + d.file + indSaveWarnSuffix(r));
        flushAutosave();
        return;
      }
      if (r && r.stale) {
        showStaleConflict(d, r);
        return;
      }
      if (r && r.conflict) { toast(r.error || '该文件已在另一个标签打开，请换一个文件名'); return; }
      if (r && r.canceled) return;
      toast('保存失败：' + ((r && r.error) || '未知错误'));
    }).catch(function (e) { d.saving = false; toast('保存失败：' + ((e && e.message) || e)); });
  }

  /* ---------- 历史报告回读（.docx / .doc / .pdf） ---------- */
  function indSaveWarnSuffix(r) {
    return r && r.backupWarning ? '；⚠ ' + String(r.backupWarning) : '';
  }

  function refreshGradeHint() {
    var box = $('gradeHint');
    if (!box) return;
    box.innerHTML = indGradeHintHTML(IO.totals(S(), DATA));
  }
  /* 选择项目自评等级后就地刷新顶栏、首页大星级、表 1 与提示，不整页重建（避免下拉框失焦） */
  function refreshLevelViewInd() {
    var T = IO.totals(S(), DATA);
    var raw = String((S().project && S().project.level) || '').trim();
    var canon = raw ? IO.canonicalLevel(raw) : '';
    var rk = canon ? IO.levelRank(canon) : 0;
    var declared = !!raw, rank = declared ? rk : (T.star || 0);
    var disp = declared ? IO.levelStars(canon) : IO.levelStars(T.starLabel);
    var cls = rank ? 'gold' : (declared ? 'gray' : (T.requiredState === 'fail' ? 'red' : (T.requiredState === 'pending' ? 'gold' : 'gray')));
    var sr = $('indStarRow');
    if (sr) [].forEach.call(sr.querySelectorAll('.star'), function (el, i) { el.classList.toggle('on', rank >= i + 1); });
    var hp = $('indHomeStarPill'); if (hp) { hp.textContent = disp; hp.className = 'pill ' + cls; }
    var p1 = $('indT1Pill'); if (p1) { p1.textContent = '当前自评 ' + fmt(T.total) + ' 分 · ' + disp; p1.className = 'pill ' + cls; }
    var ts = $('indT1Star'); if (ts) ts.textContent = '自评星级：' + disp;
    refreshGradeHint();
    updateTopSummary();
  }
  function syncDeclaredLevelInd() {
    var T = IO.totals(S(), DATA);
    if (T.requiredState === 'fail') { toast('必达分未满足，不满足评价要求'); return false; }
    if (T.requiredState === 'pending') { toast('必达分待确认，暂不能评定等级'); return false; }
    if (!T.star) { toast('当前得分未达到一星级门槛'); return false; }
    var label = IND_STAR_NAMES[T.star];
    S().project.level = label;
    touch();
    var sel = document.querySelector('#view [data-p="level"]');
    if (sel) sel.value = label;
    refreshLevelViewInd();
    toast('已将项目自评等级设为：' + IO.levelStars(label));
    return true;
  }
  /* ---------- 路由（与 50378 一致：支持 #/c/<ch>/<id> 与 #/c/<ch>/<id>/exp，兼容旧 #/c/<id>） ---------- */
  function autoSize(el) {
    el.style.height = 'auto';
    el.style.height = Math.max(34, el.scrollHeight + 2) + 'px';
  }
  function autoSizeAll(root) {
    (root || document).querySelectorAll('#view textarea').forEach(autoSize);
  }
  var CUR = { page: 'home' };
  var FLASH_ID = null;
  function parseHash() {
    var p = (location.hash || '#/').replace(/^#\/?/, '').split('/').filter(Boolean);
    if (p[0] === 'c' && p[1]) {
      if (p[2] === 'exp') return { page: 'exp', id: decodeURIComponent(p[1]) };
      if (p[3] === 'exp' && p[2]) return { page: 'exp', id: decodeURIComponent(p[2]) };
      var cid = p[2] ? decodeURIComponent(p[2]) : decodeURIComponent(p[1]);
      /* 3.1.1～3.1.6 是同一个合并条目；旧链接/存档里的任一条或 #/c/3 都落到合并页面 */
      if ((!p[2] && cid === '3') || isBasicId(cid)) return { page: 'clause', id: BASIC_TARGET_ID, basic: true };
      if (p[2]) return { page: 'clause', id: cid };
      if (BY[cid]) return { page: 'clause', id: cid };
      return { page: 'chapter', code: cid };
    }
    return { page: 'home' };
  }
  function route() {
    var view = $('view');
    if (!view) return;
    CUR = parseHash();
    var hash = location.hash || '#/';
    var canonHash = false;
    var h = '';
    if (CUR.page === 'exp') {
      h = BY[CUR.id] ? expHtml(CUR.id) : '';
      if (!h) { hash = '#/'; CUR = { page: 'home' }; h = renderHome(); }
    } else if (CUR.page === 'chapter') {
      h = renderChapter(CUR.code) || '';
      if (!h) { hash = '#/'; CUR = { page: 'home' }; h = renderHome(); }
    } else if (CUR.page === 'clause') {
      if (BY[CUR.id]) {
        h = renderClause(CUR.id, false);
        if (isBasicId(CUR.id)) { hash = clauseHash(BY[CUR.id], false); canonHash = true; }
      } else { hash = '#/'; CUR = { page: 'home' }; h = renderHome(); }
    } else {
      h = renderHome();
    }
    view.innerHTML = h;
    autoSizeAll(view);
    if (canonHash && location.hash !== hash) {
      try { history.replaceState(null, '', hash); } catch (eCanon) { }
    }
    if (cur()) cur().hash = hash;
    renderNav();
    updateTopSummary();
    updateSaveTag();
    pushWinLabel();
    /* 渲染后定位滚动：换标签/局部重绘按 PENDING_SCROLL 恢复，普通跳页回顶部 */
    var targetY = 0;
    if (PENDING_SCROLL != null) { targetY = PENDING_SCROLL; PENDING_SCROLL = null; }
    try { window.scrollTo(0, targetY); } catch (eScroll) { }
    if (cur()) cur().scroll = targetY;
    /* 从条文页「回到得分表」跳转后，滚动并高亮该条所在行（与 50378 一致） */
    if (FLASH_ID) {
      var fid = FLASH_ID; FLASH_ID = null;
      var cell = view.querySelector('[data-clause-link="' + fid + '"]');
      var tr = cell && cell.closest('tr');
      if (tr) {
        var ty2 = tr.getBoundingClientRect().top + window.scrollY - 130;
        try { window.scrollTo({ top: ty2 < 0 ? 0 : ty2, behavior: 'smooth' }); }
        catch (eScroll2) { window.scrollTo(0, ty2 < 0 ? 0 : ty2); }
        tr.classList.remove('flash');
        void tr.offsetWidth;
        tr.classList.add('flash');
        setTimeout(function () { tr.classList.remove('flash'); }, 2600);
      }
    }
    if (SEARCH_HIT && CUR.page === 'clause' && SEARCH_HIT.id === CUR.id) focusHit(SEARCH_HIT.kw);
    /* 从基本规定合并页点具体某条“条文说明与细则”进入时，定位到对应条款段落 */
    if (CUR.page === 'exp' && isBasicId(CUR.id) && CUR.id !== BASIC_TARGET_ID) {
      var bsec = document.getElementById('exp-' + CUR.id);
      if (bsec) setTimeout(function () {
        try { bsec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (eBsec) { try { bsec.scrollIntoView(); } catch (eBsec2) { } }
      }, 60);
    }
  }
  function rerenderKeepScroll() {
    PENDING_SCROLL = window.scrollY || window.pageYOffset || 0;
    route();
  }
  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  /* ---------- 图片 ---------- */
  /* 图片异步读取/压缩完成后必须写回发起选择时的文档；原文档已被关闭或丢弃时直接取消，
     不能回退写入当前激活的其他项目（与 50378 applyPickedImage 保持一致）。 */
  function applySceneImage(myDoc, dataUrl) {
    var target = (myDoc && DOCS.indexOf(myDoc) >= 0) ? myDoc : null;
    if (!target) {
      toast('原报告标签已关闭，图片未写入');
      return false;
    }
    target.state.project = target.state.project || {};
    target.state.project.sceneImg = dataUrl;
    invalidateDocBody(target);
    target.dirty = true;
    if (target === cur()) {
      updateSaveTag();
      scheduleAutosave();
      if (!String(target.file || '')) pushWinLabel();
      route();
    } else {
      renderTabs();
      updateSaveTag();
      pushWinLabel();
      scheduleAutosave();
    }
    toast('已更新项目效果图');
    return true;
  }
  function pickSceneImage() {
    var myDoc = cur();
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/webp,image/bmp';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 20 * 1024 * 1024) { toast('图片过大（>20MB），请压缩后重试'); return; }
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var maxW = 1400, maxH = 1000;
            var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            var sc = Math.min(1, maxW / w, maxH / h);
            var cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.round(w * sc));
            cv.height = Math.max(1, Math.round(h * sc));
            var ctx = cv.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.drawImage(img, 0, 0, cv.width, cv.height);
            var dataUrl = cv.toDataURL('image/jpeg', 0.84);
            applySceneImage(myDoc, dataUrl);
          } catch (e) { toast('图片处理失败：' + ((e && e.message) || e)); }
        };
        img.onerror = function () { toast('图片解析失败，请换一张 JPG/PNG 图片'); };
        img.src = String(fr.result || '');
      };
      fr.onerror = function () { toast('读取图片失败'); };
      fr.readAsDataURL(f);
    });
    /* 与 50378 pickImage 一致：不插入隐藏节点，直接触发文件选择 */
    inp.style.position = 'fixed';
    inp.style.left = '-9999px';
    inp.click();
  }

  /* ---------- 顶部规范切换 / 新建 / 导出菜单 ---------- */
  var menuSeqInd = 0;
  function closeTopMenusInd() {
    menuSeqInd++;
    var ids = ['stdMenu', 'newMenu', 'exportMenu'];
    ids.forEach(function (id) { var el = $(id); if (el) el.hidden = true; });
    var btn = $('stdName'); if (btn) btn.setAttribute('aria-expanded', 'false');
    var newPick = $('btnNewPick'); if (newPick) newPick.setAttribute('aria-expanded', 'false');
    var btnRep = $('btnReport'); if (btnRep) btnRep.setAttribute('aria-expanded', 'false');
  }
  async function initStandardMenus() {
    var btn = $('stdName'), menu = $('stdMenu'), newPick = $('btnNewPick'), newMenu = $('newMenu');
    if (!(window.GBApi && window.GBApi.standardList)) return;
    function closeMenus() { closeTopMenusInd(); }
    async function fetchList() {
      try { var r = await window.GBApi.standardList(); return (r && r.standards) || []; }
      catch (e) { return []; }
    }
    if (btn && menu) {
      btn.addEventListener('click', async function (ev) {
        ev.stopPropagation();
        var open = menu.hidden;
        closeMenus();
        if (!open) return;
        var req = ++menuSeqInd;
        var list = await fetchList();
        if (req !== menuSeqInd) return;
        menu.innerHTML = list.map(function (m) {
          return '<button type="button" class="std-item' + (m.current ? ' cur' : '') + '" data-std="' + esc(m.id) + '" role="menuitem">' +
            '<span>' + esc(m.name) + (m.current ? '<i class="std-cur-mark">当前</i>' : '') + '</span>' +
            '<small>' + (m.current ? '当前规范' : '在当前窗口切换') + '</small></button>';
        }).join('');
        menu.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
      });
      menu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var it = ev.target.closest('[data-std]');
        if (!it) return;
        var id = it.getAttribute('data-std');
        closeMenus();
        if (id === STD_ID) return;
        /* 先等自动存档落盘，再让主进程在当前窗口重载到目标规范 */
        function doSwitch() {
          return flushAutosave().catch(function () { }).then(function () {
            return window.GBApi.standardSwitch(id, isWindowBlank());
          }).then(function (r) {
            if (r && r.ok === false && r.error) toast(r.error);
          }).catch(function (e) { toast('切换规范失败：' + ((e && e.message) || e)); });
        }
        /* 保留本窗口和当前未保存内容，目标规范另开独立窗口 */
        function doNewWindow() {
          return flushAutosave().catch(function () { }).then(function () {
            return window.GBApi.standardNew(id, isWindowBlank());
          }).then(function (r) {
            if (r && r.ok === false && r.error) toast(r.error);
            else if (r && r.ok === false) toast('新开窗口失败');
          }).catch(function (e) { toast('新开窗口失败：' + ((e && e.message) || e)); });
        }
        if (beforeSwitchGuard) beforeSwitchGuard(doSwitch, doNewWindow); else doSwitch();
      });
    }
    if (newPick && newMenu) {
      newPick.addEventListener('click', async function (ev) {
        ev.stopPropagation();
        var open = newMenu.hidden;
        closeMenus();
        if (!open) return;
        var req = ++menuSeqInd;
        var list = await fetchList();
        if (req !== menuSeqInd) return;
        newMenu.innerHTML = list.map(function (m) {
          var sub = m.current ? '在当前窗口新建空白标签' : '在新窗口新建';
          return '<button type="button" class="new-item' + (m.current ? ' cur' : '') + '" data-newstd="' + esc(m.id) + '" role="menuitem">' +
            '<span>' + esc(m.name) + '</span><small>' + sub + '</small></button>';
        }).join('');
        newMenu.hidden = false;
        newPick.setAttribute('aria-expanded', 'true');
      });
      newMenu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var it = ev.target.closest('[data-newstd]');
        if (!it) return;
        var id = it.getAttribute('data-newstd');
        closeMenus();
        if (id === STD_ID) { newBlankTab(true); return; }
        flushAutosave().catch(function () { }).then(function () {
          return window.GBApi.standardNew(id, isWindowBlank());
        }).then(function (r) {
          if (r && r.ok === false && r.error) toast(r.error);
        }).catch(function (e) { toast('新建失败：' + ((e && e.message) || e)); });
      });
    }
    document.addEventListener('click', closeMenus);
  }

  /* ---------- 主题 ---------- */
  var THEME_KEY = 'gbrpt_theme';
  function themeRead() {
    try {
      var tv = localStorage.getItem(THEME_KEY);
      if (tv === 'dark' || tv === 'light') return tv;
    } catch (e) { }
    try {
      var sv = (window.GBPrefs && window.GBPrefs.get) ? window.GBPrefs.get('theme') : null;
      if (sv === 'dark' || sv === 'light') return sv;
    } catch (e2) { }
    return 'light';
  }
  function themeApply(t, persist) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    if (persist) {
      try { localStorage.setItem(THEME_KEY, t); } catch (e) { }
      try { if (window.GBPrefs && window.GBPrefs.set) window.GBPrefs.set('theme', t); } catch (eS) { }
    }
    var b = $('btnTheme');
    if (b) {
      var dark = t === 'dark';
      b.textContent = dark ? '☀' : '🌙';
      var tip = dark ? '切换到日间模式' : '切换到夜间模式';
      b.title = tip;
      b.setAttribute('aria-label', tip);
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }
  }

  /* ---------- 搜索（与 50378 同逻辑：多词 AND、命中片段、上下键选择、跳转后定位高亮） ---------- */
  var SEARCH_IDX = null, SR_ROWS = [], SR_ACTIVE = -1, SEARCH_HIT = null;
  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function stripTags(s) { return String(s == null ? '' : s).replace(/<[^>]+>/g, ''); }
  function buildSearchIndex() {
    if (SEARCH_IDX) return SEARCH_IDX;
    function pushClauseSegs(c, segs) {
      segs.push({ k: 'title', s: c.title || '' });
      (c.items || []).forEach(function (x) { if (x) segs.push({ k: 'ev', s: String(x) }); });
      (c.materials || []).forEach(function (x) { if (x) segs.push({ k: 'mt', s: typeof x === 'string' ? x : String(x) }); });
      (c.notes || []).forEach(function (x) { if (x) segs.push({ k: 'ev', s: String(x) }); });
      (c.ex || []).forEach(function (t) { if (t) segs.push({ k: 'ex', s: stripTags(t) }); });
      (c.exTables || []).forEach(function (tb) {
        if (!tb) return;
        if (tb.caption) segs.push({ k: 'ex', s: String(tb.caption) });
        (tb.head || []).forEach(function (row) { (row || []).forEach(function (v) { if (v != null && v !== '') segs.push({ k: 'ex', s: String(v) }); }); });
        (tb.headRows || []).forEach(function (row) { (row || []).forEach(function (v) { if (v != null && v !== '') segs.push({ k: 'ex', s: String(v) }); }); });
        (tb.rows || []).forEach(function (row) { (row || []).forEach(function (v) { if (v != null && v !== '') segs.push({ k: 'ex', s: String(v) }); }); });
        (tb.notes || []).forEach(function (v) { if (v != null && v !== '') segs.push({ k: 'ex', s: String(v) }); });
      });
      (c.exFigures || []).forEach(function (f) { if (f && f.caption) segs.push({ k: 'ex', s: String(f.caption) }); });
      (c.exFormulas || []).forEach(function (f) { if (f && f.html) segs.push({ k: 'ex', s: stripTags(f.html) + (f.no ? ' ' + f.no : '') }); });
      segs.push({ k: 'id', s: c.id });
    }
    var out = [], basicRec = null;
    CLAUSES.forEach(function (c) {
      if (c.type === 'basic') {
        if (!basicRec) {
          basicRec = {
            id: BASIC_RANGE, targetId: BASIC_TARGET_ID, ch: c.ch || '3', name: '基本规定',
            title: '基本规定（' + BASIC_RANGE + '）',
            segs: [{ k: 'title', s: '基本规定（' + BASIC_RANGE + '）' }, { k: 'id', s: BASIC_RANGE }]
          };
          out.push(basicRec);
        }
        pushClauseSegs(c, basicRec.segs);
        return;
      }
      var segs = [];
      pushClauseSegs(c, segs);
      out.push({
        id: c.id, ch: c.ch, name: (CHMAP[c.ch] || {}).name || '基本规定', title: c.title || '', segs: segs
      });
    });
    out.forEach(function (rec) {
      rec.all = rec.segs.map(function (x) { return x.s; }).join(' ').toLowerCase();
    });
    SEARCH_IDX = out;
    return SEARCH_IDX;
  }
  function markSeg(txt, toks) {
    var s = String(txt == null ? '' : txt);
    var list = (toks || []).filter(Boolean).map(String)
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (t) { return escRe(t); });
    if (!list.length) return esc(s);
    var re = new RegExp('(?:' + list.join('|') + ')', 'gi');
    var out = '', last = 0, m;
    while ((m = re.exec(s))) {
      if (!m[0]) { re.lastIndex++; continue; }
      out += esc(s.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }
  function snippetFor(rec, toks) {
    var hits = [];
    rec.segs.forEach(function (sg) {
      var low = sg.s.toLowerCase();
      for (var i = 0; i < toks.length; i++) {
        if (toks[i] && low.indexOf(toks[i]) >= 0) { hits.push(sg); return; }
      }
    });
    var order = { ev: 0, mt: 1, ex: 2, title: 3, id: 4 };
    hits.sort(function (a, b) { return (order[a.k] == null ? 9 : order[a.k]) - (order[b.k] == null ? 9 : order[b.k]); });
    var best = hits[0];
    if (!best) return { txt: rec.title.slice(0, 80), kind: 'title' };
    var s = best.s, p = -1;
    toks.forEach(function (tk) {
      if (!tk) return;
      var q = s.toLowerCase().indexOf(tk);
      if (q >= 0 && (p < 0 || q < p)) p = q;
    });
    if (s.length <= 84) return { txt: s, kind: best.k };
    var a = Math.max(0, p - 26), b = Math.min(s.length, p + 58);
    return { txt: (a > 0 ? '…' : '') + s.slice(a, b) + (b < s.length ? '…' : ''), kind: best.k };
  }
  function doSearch(q) {
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    var res = [];
    buildSearchIndex().forEach(function (rec) {
      var ok = true;
      for (var i = 0; i < toks.length; i++) if (rec.all.indexOf(toks[i]) < 0) { ok = false; break; }
      if (!ok) return;
      var rank = rec.id.toLowerCase().indexOf(toks[0]) === 0 ? 0 : 1;
      res.push({ rec: rec, rank: rank, sn: snippetFor(rec, toks) });
    });
    res.sort(function (a, b) { return a.rank - b.rank; });
    return res;
  }
  function emptyHint() {
    return '<div class="srch-empty">输入条文号、条文内容、证明材料关键词开始搜索<br>' +
      '<span>可搜：条文号（如 5.2.8）、条文原文、评价内容、证明材料、条文说明</span><br>' +
      '<span>多个词用空格分隔，结果需同时包含（如「节能 照明」）</span></div>';
  }
  function openSearch() {
    var box = $('srch');
    if (!box) return;
    box.hidden = false;
    try { document.body.classList.add('srch-open'); } catch (e0) { }
    var inp = $('srchInput');
    if (!inp) return;
    inp.focus(); inp.select();
    if (!inp.value) {
      var list = $('srchList'); if (list) list.innerHTML = emptyHint();
      var cnt = $('srchCount'); if (cnt) cnt.textContent = '';
      SR_ROWS = []; SR_ACTIVE = -1;
    } else renderSearch(inp.value);
  }
  function closeSearch() {
    var b = $('srch'); if (!b || b.hidden) return;
    b.hidden = true;
    try { document.body.classList.remove('srch-open'); } catch (e1) { }
    SR_ACTIVE = -1;
  }
  function renderSearch(q) {
    var list = $('srchList'), cnt = $('srchCount');
    if (!list) return;
    q = String(q || '').trim();
    if (!q) { list.innerHTML = emptyHint(); if (cnt) cnt.textContent = ''; SR_ROWS = []; SR_ACTIVE = -1; return; }
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    var res = doSearch(q);
    SR_ROWS = res.slice(0, 80);
    SR_ACTIVE = SR_ROWS.length ? 0 : -1;
    if (cnt) cnt.textContent = res.length ? res.length + ' 条结果' : '无结果';
    if (!res.length) {
      list.innerHTML = '<div class="srch-empty">未找到「' + esc(q) + '」<br><span>试试更短的关键词，或换用同义说法</span></div>';
      return;
    }
    var kindName = { title: '条文标题', ev: '评价内容', mt: '证明材料', ex: '条文说明' };
    list.innerHTML = SR_ROWS.map(function (r, i) {
      var rec = r.rec;
      return '<a class="sr-i' + (i === 0 ? ' on' : '') + '" data-i="' + i + '">' +
        '<span class="sr-no">' + esc(rec.id) + '</span>' +
        '<span class="sr-tx"><b>' + markSeg(rec.title, toks) + '</b>' +
        '<i>' + esc(rec.name) + ' · ' + (kindName[r.sn.kind] || '条文内容') + '</i>' +
        '<em>' + markSeg(r.sn.txt, toks) + '</em></span>' +
        '<span class="sr-go">↵</span></a>';
    }).join('') + (res.length > 80 ? '<div class="srch-empty">仅显示前 80 条，请输入更精确的关键词</div>' : '');
  }
  function moveActive(d) {
    var items = [].slice.call(document.querySelectorAll('#srchList .sr-i'));
    if (!items.length) return;
    SR_ACTIVE = (SR_ACTIVE + d + items.length) % items.length;
    items.forEach(function (el, i) { el.classList.toggle('on', i === SR_ACTIVE); });
    if (items[SR_ACTIVE]) items[SR_ACTIVE].scrollIntoView({ block: 'nearest' });
  }
  function openHit(i) {
    var row = SR_ROWS[i];
    if (!row) return;
    var inp = $('srchInput');
    var q = inp ? inp.value.trim() : '';
    var kw = q.toLowerCase().split(/\s+/).filter(Boolean)[0] || '';
    var hitId = row.rec.targetId || row.rec.id;
    SEARCH_HIT = { id: hitId, kw: kw };
    closeSearch();
    go(clauseHash(BY[hitId] || { ch: row.rec.ch, id: hitId }, false));
  }
  function focusHit(kw) {
    SEARCH_HIT = null;
    var view = $('view');
    if (!view) return;
    var cand = [].slice.call(view.querySelectorAll('.ind-itemlist li,.opt-i,.ind-exp p,.ev-note'));
    var hit = null;
    for (var i = 0; i < cand.length; i++) {
      var t = (cand[i].textContent || '').toLowerCase();
      if (kw && t.indexOf(kw) >= 0) { hit = cand[i]; break; }
    }
    if (!hit) {
      var card = [].slice.call(view.querySelectorAll('.card')).filter(function (c) {
        var hd = c.querySelector('.card-hd h2');
        return hd && /评价内容|评价要点|得分自评/.test(hd.textContent);
      })[0];
      if (card) {
        try { window.scrollTo({ top: Math.max(0, card.getBoundingClientRect().top + window.scrollY - 90), behavior: 'smooth' }); }
        catch (e2) { }
      }
      if (kw) toast('「' + kw + '」在本条条文说明/得分表中，页面已定位到该条');
      return;
    }
    var y = hit.getBoundingClientRect().top + window.scrollY - 150;
    try { window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); } catch (e3) { }
    hit.classList.add('sr-hit');
    setTimeout(function () { hit.classList.remove('sr-hit'); }, 2600);
  }

  /* ---------- 关闭窗口流程 ---------- */
  function snapshot() {
    return { hash: location.hash || '#/', scroll: Math.round(window.scrollY || 0), file: cur() ? cur().file || '' : '' };
  }
  function bindClosePrompt() {
    var mask = $('cls');
    if (!mask || !(window.GBApi && window.GBApi.closeApp)) return;
    var btnSave = $('clsSave'), btnNo = $('clsNo'), btnCancel = $('clsCancel'), btnNewWin = $('clsNewWin');
    var leaveMode = 'close';
    var pendingSwitch = null;
    var pendingNewWindow = null;
    var saveCloseLabel = btnSave ? btnSave.textContent : '保存并退出';
    function setLeaveMode(mode, action, newWindowAction) {
      leaveMode = mode === 'switch' ? 'switch' : 'close';
      pendingSwitch = (leaveMode === 'switch' && typeof action === 'function') ? action : null;
      pendingNewWindow = (leaveMode === 'switch' && typeof newWindowAction === 'function') ? newWindowAction : null;
      if (btnSave) btnSave.textContent = leaveMode === 'switch' ? '保存并切换' : saveCloseLabel;
      if (btnNewWin) btnNewWin.hidden = !pendingNewWindow;
    }
    function busy(on) { [btnSave, btnNo, btnCancel, btnNewWin].forEach(function (b) { if (b) b.disabled = !!on; }); }
    function closeQuiet() {
      try { if (window.GBApi.ackClose) window.GBApi.ackClose(); } catch (e) { }
      Promise.resolve(flushAutosave()).catch(function () { }).then(function () { try { window.GBApi.closeApp({ remember: true, state: snapshot() }); } catch (e) { } });
    }
    function ask() {
      if (!BOOT_READY) { PENDING_CLOSE_ASK = true; return; }
      setLeaveMode('close');
      var dirty = DOCS.filter(function (d) { return d.dirty; });
      if (!dirty.length) { closeQuiet(); return; }
      if ($('clsTitle')) $('clsTitle').textContent = '关掉前保存这次的改动？';
      if ($('clsDesc')) $('clsDesc').textContent = '有 ' + dirty.length + ' 个标签还有没写进文件的改动。「保存并退出」会逐个写入 .gbr 项目文件；「不保存」会丢弃这些改动。';
      if ($('clsWhere')) $('clsWhere').textContent = (cur().file || docLabel(cur()) || '未命名报告');
      mask.hidden = false;
      busy(false);
      try { if (window.GBApi.ackClose) window.GBApi.ackClose(); } catch (e) { }
      setTimeout(function () { try { btnSave.focus(); } catch (e) { } }, 30);
    }
    function stayOpen() {
      mask.hidden = true; busy(false);
      if (leaveMode === 'switch') { setLeaveMode('close'); return; }
      try { if (window.GBApi.cancelClose) window.GBApi.cancelClose(); } catch (e) { }
    }
    function askSwitch(action, newWindowAction) {
      setLeaveMode('switch', action, newWindowAction);
      var dirty = DOCS.filter(function (d) { return d.dirty; });
      if (!dirty.length) {
        var act0 = pendingSwitch;
        setLeaveMode('close');
        if (act0) act0();
        return;
      }
      if ($('clsTitle')) $('clsTitle').textContent = '切换规范前保存这次的改动？';
      if ($('clsDesc')) $('clsDesc').textContent = dirty.length > 1
        ? ('有 ' + dirty.length + ' 个标签还有没写进文件的改动。「保存并切换」会写入项目文件；「新开独立窗口」保留本窗口内容并另开目标规范窗口；「不保存」会丢弃这些改动。')
        : '「保存并切换」会把改动写入项目文件；「新开独立窗口」保留本窗口内容并另开目标规范窗口；「不保存」会丢弃这次的改动，恢复到上次保存的内容。';
      if ($('clsWhere')) $('clsWhere').textContent = (cur().file || docLabel(cur()) || '未命名报告');
      mask.hidden = false;
      busy(false);
      setTimeout(function () { try { btnSave.focus(); } catch (e) { } }, 30);
    }
    beforeSwitchGuard = askSwitch;
    askCloseNow = ask;
    function finish(payload) {
      busy(true);
      var p = window.GBApi.closeApp(payload || { remember: true, state: snapshot() });
      if (p && p.catch) p.catch(function () { busy(false); });
    }
    function saveAllDirty() {
      var idx = 0;
      function next() {
        while (idx < DOCS.length && !DOCS[idx].dirty) idx++;
        if (idx >= DOCS.length) {
          /* 保存队列期间已保存过的标签也可能又被改动：有遗留就中止关闭，不能带着未保存内容 finish */
          if (DOCS.some(function (d0) { return d0.dirty; })) {
            toast('保存期间内容又有改动，请确认后再保存');
            flushAutosave();
            return Promise.resolve(false);
          }
          return Promise.resolve(flushAutosave()).catch(function () { }).then(function () { return true; });
        }
        var d = DOCS[idx], i = idx; idx++;
        var openPaths = [];
        DOCS.forEach(function (x) { if (x !== d && x.file) openPaths.push(x.file); });
        var content = IO.serializeState(d.state);
        var sigAtSave = docStateSig(d);
        return window.GBApi.saveProject({ path: d.file || null, content: content, openPaths: openPaths, projectName: String((d.state && d.state.project && d.state.project.name) || '') }).then(function (r) {
          if (r && r.ok) {
            var changedDuringSave = docStateSig(d) !== sigAtSave;
            d.file = r.path || d.file || ''; d.dirty = changedDuringSave;
            if (i === ACTIVE) refreshChrome();
            flushAutosave();
            if (r.backupWarning && !window.confirm('项目已保存，但' + String(r.backupWarning) + '。\n\n仍要继续吗？')) return false;
            if (changedDuringSave) {
              toast('保存期间内容又有改动，请再次保存');
              return false;
            }
            return next();
          }
          if (r && r.error) toast('保存失败：' + r.error);
          return false;
        }).catch(function () { return false; });
      }
      return next();
    }
    if (btnSave) btnSave.addEventListener('click', function () {
      if (leaveMode === 'switch') {
        var actSwitch = pendingSwitch;
        if (!actSwitch) return;
        busy(true);
        saveAllDirty().then(function (ok) {
          if (!ok) { busy(false); return; }
          return Promise.resolve(flushAutosave()).catch(function () { }).then(function () {
            var act = pendingSwitch || actSwitch;
            mask.hidden = true;
            busy(false);
            setLeaveMode('close');
            if (act) act();
          });
        }).catch(function () { busy(false); });
        return;
      }
      busy(true);
      saveAllDirty().then(function (ok) { if (ok) finish(); else { busy(false); } });
    });
    if (btnNo) btnNo.addEventListener('click', function () {
      if (leaveMode === 'switch') {
        var actSwitch = pendingSwitch;
        if (!actSwitch) return;
        busy(true);
        discardUnsaved().then(function () {
          return flushAutosave();
        }).then(function () {
          var act = pendingSwitch || actSwitch;
          mask.hidden = true;
          busy(false);
          setLeaveMode('close');
          if (act) act();
        }).catch(function (e) {
          busy(false);
          stayOpen();
          toast('无法丢弃改动：' + ((e && e.message) || e || '读取原文件失败'));
        });
        return;
      }
      busy(true);
      discardUnsaved().then(function () {
        return flushAutosave();
      }).then(function () {
        finish({ save: false, forget: true });
      }).catch(function (e) {
        busy(false);
        toast('无法丢弃改动：' + ((e && e.message) || e || '读取原文件失败'));
      });
    });
    if (btnCancel) btnCancel.addEventListener('click', stayOpen);
    if (btnNewWin) btnNewWin.addEventListener('click', function () {
      if (leaveMode !== 'switch' || !pendingNewWindow) return;
      var actNew = pendingNewWindow;
      mask.hidden = true;
      busy(false);
      setLeaveMode('close');
      actNew();
    });
    if (window.GBApi.onAskClose) window.GBApi.onAskClose(ask);
    /* 关闭/切换确认弹层：Enter 触发主按钮（焦点在其它按钮/控件上时保留原生行为），Esc 等同取消。
       捕获阶段先处理并阻断，避免关闭确认层叠在下层模板/范例库弹窗上时 Esc 穿透关掉下层弹窗。 */
    document.addEventListener('keydown', function (ev) {
      if (mask.hidden) return;
      if (ev.key === 'Escape') {
        ev.preventDefault(); ev.stopImmediatePropagation();
        if (btnCancel) btnCancel.click();
        return;
      }
      if (ev.key === 'Enter' && btnSave && !btnSave.disabled) {
        var t = ev.target;
        if (t && t.closest && t.closest('button,select,input,textarea,a')) return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        btnSave.click();
      }
    }, true);
  }

  /* ---------- 导出模板管理（与国标一致的本地模板库：上传/切换/删除/恢复内置） ---------- */
  function indTplFmtTime(ms) {
    try { return new Date(+ms).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return ''; }
  }
  function indTplFmtSize(n) {
    n = +n || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  function indTplKindData(kind) {
    var ks = (tplState.data && tplState.data.kinds) || [];
    for (var i = 0; i < ks.length; i++) if (ks[i].key === kind) return ks[i];
    return null;
  }
  function indTplErrMsg(e) { return String((e && e.message) || e || '未知错误'); }
  function indTplTabs() { return ['self', 'shenzhen']; }
  function ensureIndTplTabs() {
    var tabs = $('tplTabs');
    if (!tabs) return;
    if (tabs.getAttribute('data-ind-tpl') !== '1') {
      tabs.innerHTML = '<button class="tpl-tab on" type="button" data-tpl-kind="self">自评估模板</button>' +
        '<button class="tpl-tab" type="button" data-tpl-kind="shenzhen">绿色专篇模板</button>';
      tabs.setAttribute('data-ind-tpl', '1');
    }
    tabs.style.display = '';
  }
  function renderIndExportTplNote() {
    var note = $('exportTplNote');
    if (!note) return;
    var ks = (tplState.data && tplState.data.kinds) || [];
    function bit(key, fallback) {
      var k = null;
      for (var i = 0; i < ks.length; i++) if (ks[i].key === key) { k = ks[i]; break; }
      if (!k) return fallback + '：内置模板';
      return esc(k.label || fallback) + '：' + (k.activeId === 'builtin' ? '内置模板' : esc(k.activeName || '自定义模板'));
    }
    note.hidden = false;
    note.innerHTML = '<b>当前导出模板</b><br>' + bit('self', '自评估报告') + '　·　' + bit('shenzhen', '绿色专篇（设计阶段）');
  }
  function renderIndTemplateManager() {
    var root = $('tplMg');
    if (!root || root.hidden) return;
    ensureIndTplTabs();
    var tabs = root.querySelectorAll('.tpl-tab');
    Array.prototype.forEach.call(tabs, function (t) {
      t.classList.toggle('on', t.getAttribute('data-tpl-kind') === tplState.kind);
    });
    var sumEl = $('tplSum'), body = $('tplBody'), aiPane = $('aiPane');
    if (body) body.hidden = false;
    if (aiPane) aiPane.hidden = true;
    var tipEl = $('tplTip');
    if (tipEl) tipEl.textContent = '上传 .docx 后自动扫描可填位置；启用的模板会用于导出报告。';
    if (!body) return;
    var ks = (tplState.data && tplState.data.kinds) || [];
    if (sumEl) {
      var actNum = ks.filter(function (k) { return indTplTabs().indexOf(k.key) >= 0 && k.activeId !== 'builtin'; }).length;
      sumEl.textContent = ks.length ? ('已启用自定义模板 ' + actNum + ' / 2 类') : '按报告类型分别设置';
    }
    if (tplState.loading && !tplState.data) {
      body.innerHTML = '<div class="tpl-loading">正在读取模板列表…</div>';
      return;
    }
    if (tplState.error && !tplState.data) {
      body.innerHTML = '<div class="tpl-empty">读取模板列表失败：' + esc(tplState.error) +
        ' <button class="btn sm ghost" type="button" data-tpl-act="reload">重试</button></div>';
      return;
    }
    var kd = indTplKindData(tplState.kind);
    if (!kd) { body.innerHTML = '<div class="tpl-empty">没有模板信息</div>'; return; }
    var list = kd.templates || [];
    var active = list.filter(function (x) { return x.active; })[0] || list[0] || { id: 'builtin', name: '内置模板', builtin: true };
    var html = '';
    html += '<div class="tpl-cur"><div class="tpl-cur-main"><b>当前导出模板：' + esc(active.name || '内置模板') + '</b>' +
      '<small>' + (active.builtin ? '使用软件内置模板和原有专用导出引擎，版式保持原样。' :
        ('自定义模板 · ' + (active.createdAt ? '上传于 ' + esc(indTplFmtTime(active.createdAt)) : '已上传') +
          (active.size ? ' · ' + esc(indTplFmtSize(active.size)) : '') + '。导出时按自动识别结果填表，固定文字和格式保持模板原样。')) +
      '</small></div>' +
      (active.builtin ? '' : '<button class="btn sm ghost" type="button" data-tpl-act="use-builtin">恢复内置</button>') +
      '</div>';
    html += '<div class="tpl-upload-box"><div class="tpl-upload-row">' +
      '<button class="btn sm primary" type="button" data-tpl-act="upload"' + (tplState.busy ? ' disabled' : '') + '>' +
      (tplState.busy ? '正在识别模板…' : '上传新模板（.docx）') + '</button>' +
      '<span class="tpl-upload-tip">' + esc(kd.label) + '单独使用自己的模板；上传后自动扫描表单字段、条文表和占位符并设为当前使用。</span>' +
      '</div></div>';
    if (tplState.error) html += '<div class="tpl-empty">' + esc(tplState.error) + '</div>';
    html += '<div class="tpl-list">';
    list.forEach(function (t) {
      var isCur = t.id === active.id;
      var a = t.analysis || {}, s = a.summary || {};
      html += '<div class="tpl-card' + (isCur ? ' on' : '') + '" data-tpl-id="' + esc(t.id) + '">';
      html += '<div class="tpl-card-hd"><b>' + esc(t.name || '模板') + '</b>' +
        (t.builtin ? '<span class="tpl-badge builtin">内置</span>' : '') +
        (isCur ? '<span class="tpl-badge cur">当前使用</span>' : '') + '</div>';
      if (t.builtin) {
        html += '<div class="tpl-card-meta">软件自带的原版报告模板，继续使用现有专用引擎填充，已通过全量回归。</div>';
      } else {
        var meta = [];
        if (t.createdAt) meta.push('上传 ' + indTplFmtTime(t.createdAt));
        if (t.size) meta.push(indTplFmtSize(t.size));
        if (t.originalName && t.originalName !== t.name + '.docx') meta.push('原文件：' + t.originalName);
        html += '<div class="tpl-card-meta">' + esc(meta.join(' · ')) + '</div>';
        var sumLine = '<b>识别结果：</b>占位符 ' + (s.placeholders || 0) + ' 个（支持 ' + (s.supportedPlaceholders || 0) + '）' +
          ' · 常见字段 ' + (s.fields || 0) + ' 项 · 条文表 ' + (s.clauseTables || 0) + ' 张' +
          ((s.clauseRows || 0) ? '（' + s.clauseRows + ' 行）' : '');
        html += '<div class="tpl-analysis">' + sumLine;
        if (a.unsupported && a.unsupported.length) {
          html += '<br><span class="warn">模板结构：含' + a.unsupported.map(esc).join('、') + '，暂不能安全填充，导出前会拦截。</span>';
        }
        if (!a.usable) {
          html += '<br><span class="warn">未识别到可自动填写的位置。可在模板里加入 {{项目名称}} 等占位符，或使用带「条文号 / 得分 / 结论」表头的条文表格，再重新上传。</span>';
        } else {
          if (a.placeholders && a.placeholders.length) {
            html += '<br>占位符：' + a.placeholders.map(function (p) {
              return '<code>' + esc('{{' + p.token + '}}') + '</code>' + (p.supported ? '' : ' <span class="warn">未支持</span>');
            }).join(' ');
          }
          if (a.fields && a.fields.length) {
            html += '<br>识别字段：' + a.fields.slice(0, 12).map(function (f) { return esc(f.label); }).join('、') +
              (a.fields.length > 12 ? ' 等' : '');
          }
        }
        html += '</div>';
      }
      html += '<div class="tpl-card-acts">';
      if (!isCur) html += '<button class="btn sm primary" type="button" data-tpl-act="activate" data-id="' + esc(t.id) + '"' + (tplState.busy ? ' disabled' : '') + '>设为当前</button>';
      if (!t.builtin) {
        html += '<button class="btn sm ghost" type="button" data-tpl-act="remove" data-id="' + esc(t.id) + '"' + (tplState.busy ? ' disabled' : '') + '>删除</button>';
      }
      html += '</div></div>';
    });
    html += '</div>';
    var help = (tplState.data && tplState.data.help) || {};
    html += '<div class="tpl-help"><h5>新模板支持填写的位置</h5>';
    if (help.placeholders && help.placeholders.length) {
      html += '<div>占位符写法（模板任意段落或单元格里写均可）：</div><ul>' + help.placeholders.map(function (p) {
        return '<li><code>' + esc(p.token) + '</code> ' + esc(p.desc || '') + '</li>';
      }).join('') + '</ul>';
    }
    if (help.autoRules && help.autoRules.length) {
      var rules = help.autoRules.filter(function (x) { return !/智能识别模型|大模型|模型补漏/.test(String(x || '')); });
      if (rules.length) html += '<ul>' + rules.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    }
    html += '<div style="margin-top:5px;color:var(--ink-3)">仅支持 .docx（.doc 请先在 Word 里另存为 .docx）；扫描件 / 图片模板不支持；暂不支持把自定义模板导出的报告反向导入为历史报告。</div></div>';
    body.innerHTML = html;
  }
  function loadIndTplList(keepMessage) {
    var api = window.GBApi && window.GBApi.templates;
    if (!api || !api.list) {
      tplState.error = '模板管理需在桌面版中使用';
      tplState.loading = false;
      renderIndTemplateManager();
      return;
    }
    tplState.loading = true;
    tplState.error = keepMessage || '';
    renderIndTemplateManager();
    api.list().then(function (r) {
      tplState.loading = false;
      if (!r || !r.ok) tplState.error = (r && r.error) || '读取模板列表失败';
      else tplState.data = r;
      renderIndTemplateManager();
      renderIndExportTplNote();
    }).catch(function (e) {
      tplState.loading = false;
      tplState.error = indTplErrMsg(e);
      renderIndTemplateManager();
    });
  }
  function handleIndTplAction(act, id) {
    var api = window.GBApi && window.GBApi.templates;
    if (!api) return;
    var kind = tplState.kind;
    if (act === 'reload') { loadIndTplList(); return; }
    if (act === 'upload') {
      if (tplState.busy) return;
      tplState.busy = true; tplState.error = ''; renderIndTemplateManager();
      api.upload(kind, null, 'local').then(function (r) {
        if (!r || r.canceled) { tplState.busy = false; renderIndTemplateManager(); return; }
        if (!r.ok) { tplState.busy = false; tplState.error = '上传失败：' + ((r && r.error) || '未知错误'); renderIndTemplateManager(); return; }
        var t = r.template || {};
        return api.setActive(kind, t.id).then(function (ar) {
          tplState.busy = false;
          if (ar && ar.ok) {
            if (ar.templateList) {
              var kd = indTplKindData(kind);
              if (kd) {
                kd.templates = ar.templateList;
                kd.activeId = (ar.active && ar.active.id) || t.id;
                kd.activeName = (ar.active && ar.active.name) || t.name;
              }
            }
            var s = (t.analysis && t.analysis.summary) || {};
            var un = (t.analysis && t.analysis.unsupported) || [];
            toast((r.existed ? '模板已存在，已设为当前使用：' : '模板已上传并设为当前使用：') + (t.name || '') +
              '（占位符 ' + (s.placeholders || 0) + ' · 字段 ' + (s.fields || 0) + ' · 条文表 ' + (s.clauseTables || 0) + '）' +
              (un.length ? '；注意：模板含' + un.join('、') + '，暂不能安全填充' : ''));
            renderIndExportTplNote();
            loadIndTplList();
          } else {
            loadIndTplList('模板已上传，但设为当前失败：' + ((ar && ar.error) || '未知错误'));
          }
        });
      }).catch(function (e) {
        tplState.busy = false; tplState.error = '上传失败：' + indTplErrMsg(e); renderIndTemplateManager();
      });
      return;
    }
    if (act === 'use-builtin') {
      api.setActive(kind, 'builtin').then(function (r) {
        if (!r || !r.ok) { toast('操作失败：' + ((r && r.error) || '未知错误')); return; }
        toast('已恢复使用内置模板');
        loadIndTplList();
      }).catch(function (e) { toast('操作失败：' + indTplErrMsg(e)); });
      return;
    }
    if (act === 'activate') {
      api.setActive(kind, id).then(function (r) {
        if (!r || !r.ok) { toast('设置失败：' + ((r && r.error) || '未知错误')); return; }
        toast('已设为当前导出模板：' + ((r.active && r.active.name) || ''));
        loadIndTplList();
      }).catch(function (e) { toast('设置失败：' + indTplErrMsg(e)); });
      return;
    }
    if (act === 'remove') {
      if (!confirm('删除这个自定义模板？删除后不可恢复，内置模板不受影响。')) return;
      api.remove(kind, id).then(function (r) {
        if (!r || !r.ok) { toast('删除失败：' + ((r && r.error) || '未知错误')); return; }
        toast(r.activeReset ? '模板已删除，已回退使用内置模板' : '模板已删除');
        loadIndTplList();
      }).catch(function (e) { toast('删除失败：' + indTplErrMsg(e)); });
    }
  }
  function closeIndTemplateModal() {
    var root = $('tplMg');
    if (root) root.hidden = true;
  }
  function openIndTemplateModal(kind) {
    var root = $('tplMg');
    if (!root) return;
    if (!(window.GBApi && window.GBApi.templates)) { toast('模板管理需在桌面版中使用'); return; }
    if (kind === 'self' || kind === 'shenzhen') tplState.kind = kind;
    var title = root.querySelector('.pre-hd b');
    if (title) title.textContent = '模板';
    ensureIndTplTabs();
    root.hidden = false;
    tplState.error = '';
    loadIndTplList();
  }
  function bindTopbar() {
    var bind = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', function () { whenReady(fn); }); };
    var saveTagEl = $('saveTag');
    if (saveTagEl) saveTagEl.addEventListener('click', function (ev) {
      var retryBtn = ev.target && ev.target.closest ? ev.target.closest('[data-auto-retry]') : null;
      if (!retryBtn || retryBtn.disabled) return;
      ev.preventDefault();
      ev.stopPropagation();
      whenReady(function () { retryAutosave(); });
    });
    bind('btnNew', function () { newBlankTab(true); });
    bind('btnOpen', function () { fileOpen(); });
    bind('btnSave', function () { fileSave(false); });
    bind('btnCheck', function () { showCheck(); });
    bind('btnTemplate', function () { openIndTemplateModal(); });
    bind('btnHelp', function () { showHelp(); });
    bind('btnTheme', function () {
      var curT = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      themeApply(curT === 'dark' ? 'light' : 'dark', true);
    });
    /* 工业窗口导出菜单：与国标对齐但去掉审查报告，保留自评估、绿色专篇、实际提交材料汇总表和全部一起导出（2 份） */
    var bt = $('btnTemplate');
    if (bt) { bt.textContent = '模板'; bt.title = '上传、切换自评估报告和绿色专篇使用的 Word 模板'; }
    var bs = $('btnSearch'); if (bs) bs.title = '搜索全部工业规范条文（Ctrl+F）';
    var tplNote = $('exportTplNote');
    if (tplNote) {
      tplNote.hidden = false;
      tplNote.innerHTML = '<b>当前导出模板</b><br>自评估报告：内置模板　·　绿色专篇（设计阶段）：内置模板';
    }
    renderIndExportTplNote();
    loadIndTplList();
    var btnRep = $('btnReport'), menu = $('exportMenu');
    if (btnRep && menu) {
      var items = menu.querySelectorAll('[data-export]');
      for (var i = 0; i < items.length; i++) {
        var k = items[i].getAttribute('data-export');
        var sp = items[i].querySelector('span'), sm = items[i].querySelector('small');
        if (k === 'self') {
          if (sp) sp.textContent = '自评估报告';
          if (sm) sm.textContent = 'GB/T 50878-2013 绿色工业建筑自评估模板';
        } else if (k === 'shenzhen') {
          if (sp) sp.textContent = '绿色专篇';
          if (sm) sm.textContent = '工业建筑（设计阶段）专篇模板';
        } else if (k === 'materials') {
          if (sp) sp.textContent = '实际提交材料汇总表';
          if (sm) sm.textContent = '按条文汇总已填写的实际提交材料（Word）';
        } else if (k === 'all') {
          if (sp) sp.textContent = '全部一起导出（2 份）';
          if (sm) sm.textContent = '选择一次文件夹，生成自评估报告和绿色专篇';
        } else {
          items[i].style.display = 'none';
        }
      }
      btnRep.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var open = menu.hidden;
        closeTopMenusInd();
        if (!open) return;
        menu.hidden = false;
        btnRep.setAttribute('aria-expanded', 'true');
      });
      menu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var it = ev.target.closest('[data-export]');
        if (!it) return;
        var k = it.getAttribute('data-export');
        closeTopMenusInd();
        if (k === 'self') exportSelf();
        else if (k === 'shenzhen') exportShenzhenInd();
        else if (k === 'materials') exportMaterialsInd();
        else if (k === 'all') exportAllInd();
      });
      document.addEventListener('click', closeTopMenusInd);
    }
    bind('btnImportReport', function () { importReportDocx(); }); /* 首页按钮在 route 后重新绑定，见 view 点击代理 */
    /* 搜索 */
    bind('btnSearch', function () { openSearch(); });
    bind('srchClose', function () { closeSearch(); });
    var si = $('srchInput');
    if (si) {
      si.addEventListener('input', function () { renderSearch(si.value); });
      si.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown') { ev.preventDefault(); moveActive(1); }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); moveActive(-1); }
        else if (ev.key === 'Enter') {
          ev.preventDefault();
          var act = SR_ACTIVE >= 0 ? SR_ACTIVE : 0;
          if (SR_ROWS.length) openHit(act);
        }
      });
    }
    var sr = $('srch');
    if (sr) sr.addEventListener('click', function (ev) { if (ev.target === sr) closeSearch(); });
    if ($('srchList')) $('srchList').addEventListener('click', function (ev) {
      var it = ev.target.closest('[data-i]');
      if (it) { openHit(Number(it.getAttribute('data-i'))); return; }
      var lg = ev.target.closest('[data-go]');
      if (!lg) return;
      closeSearch();
      go(lg.getAttribute('data-go'));
    });
    /* 模板弹窗：与国标一致的本地模板管理（仅自评估/绿色专篇两类） */
    if ($('tplX')) $('tplX').addEventListener('click', closeIndTemplateModal);
    if ($('tplOk')) $('tplOk').addEventListener('click', closeIndTemplateModal);
    var tplRoot = $('tplMg');
    if (tplRoot) tplRoot.addEventListener('click', function (ev) { if (ev.target === tplRoot) closeIndTemplateModal(); });
    var tplTabsEl = $('tplTabs');
    if (tplTabsEl) tplTabsEl.addEventListener('click', function (ev) {
      var tab = ev.target.closest && ev.target.closest('[data-tpl-kind]');
      if (!tab) return;
      var k = tab.getAttribute('data-tpl-kind');
      if (k !== 'self' && k !== 'shenzhen') return;
      tplState.kind = k;
      tplState.error = '';
      renderIndTemplateManager();
    });
    var tplBodyEl = $('tplBody');
    if (tplBodyEl) tplBodyEl.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-tpl-act]');
      if (!b || b.disabled) return;
      handleIndTplAction(b.getAttribute('data-tpl-act'), b.getAttribute('data-id') || '');
    });
    /* 导出完成弹窗 */
    if ($('expDoneX')) $('expDoneX').addEventListener('click', closeExportDone);
    if ($('expDoneClose')) $('expDoneClose').addEventListener('click', closeExportDone);
    if ($('expDoneDir')) $('expDoneDir').addEventListener('click', function () {
      if (!EXP_DONE.dir) return;
      if (window.GBApi && window.GBApi.exportOpenDir) window.GBApi.exportOpenDir({ dir: EXP_DONE.dir }).then(function (r) { if (!r || !r.ok) toast('打开文件夹失败'); });
    });
    if ($('expDoneBody')) $('expDoneBody').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-exp-open]');
      if (!b) return;
      var p = b.getAttribute('data-exp-open');
      if (window.GBApi && window.GBApi.exportOpenFile) window.GBApi.exportOpenFile({ path: p }).then(function (r) { if (!r || !r.ok) toast('打开文档失败：' + ((r && r.error) || '未知错误')); });
    });
    /* 全部一起导出：应用内选择导出位置（目录浏览 + 同名冲突覆盖/自动改名） */
    (function bindExportPickerInd() {
      var root = $('expPick');
      if (!root) return;
      var pathEl = $('expPath'), newRow = $('expNewRow'), newName = $('expNewName');
      function closeIt() { if (EXP_PICK.busy) return; expClosePickerInd(); }
      function goPath(p) { if (EXP_PICK.busy) return; expLoadDirInd(String(p || '').trim()); }
      function createFolder() {
        var nm = String(newName && newName.value || '').trim();
        if (!nm) { if (newName) newName.focus(); return; }
        if (!(window.GBApi && window.GBApi.exportMkdir)) return;
        window.GBApi.exportMkdir({ dir: EXP_PICK.dir, name: nm }).then(function (r) {
          if (!r || !r.ok) { toast('新建文件夹失败：' + ((r && r.error) || '未知错误')); return; }
          if (newRow) newRow.hidden = true;
          if (newName) newName.value = '';
          expLoadDirInd(r.path || EXP_PICK.dir);
        }).catch(function (e) { toast('新建文件夹失败：' + ((e && e.message) || e)); });
      }
      var bx = $('expX'), bc = $('expCancel'), bok = $('expOk'), bup = $('expUp'), bgo = $('expGo'), bnew = $('expNew');
      var bnewOk = $('expNewOk'), bnewCancel = $('expNewCancel');
      if (bx) bx.addEventListener('click', closeIt);
      if (bc) bc.addEventListener('click', closeIt);
      if (bok) bok.addEventListener('click', expConfirmExportInd);
      if (bup) bup.addEventListener('click', function () { if (EXP_PICK.parent) goPath(EXP_PICK.parent); });
      if (bgo) bgo.addEventListener('click', function () { goPath(pathEl && pathEl.value); });
      if (pathEl) pathEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); goPath(pathEl.value); }
      });
      if (bnew) bnew.addEventListener('click', function () {
        if (EXP_PICK.busy) return;
        if (!newRow) return;
        newRow.hidden = false;
        if (newName) { newName.value = ''; try { newName.focus(); } catch (e) { } }
      });
      if (bnewCancel) bnewCancel.addEventListener('click', function () { if (newRow) newRow.hidden = true; });
      if (bnewOk) bnewOk.addEventListener('click', createFolder);
      if (newName) newName.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); createFolder(); }
        else if (e.key === 'Escape') {
          e.preventDefault(); e.stopPropagation();
          if (newRow) newRow.hidden = true;
        }
      });
      root.addEventListener('click', function (e) {
        if (e.target === root) { closeIt(); return; }
        var pl = e.target.closest && e.target.closest('[data-exp-place]');
        if (pl) { goPath(pl.getAttribute('data-exp-place')); return; }
        var dr = e.target.closest && e.target.closest('[data-exp-dir]');
        if (dr) { goPath(dr.getAttribute('data-exp-dir')); return; }
      });
      root.addEventListener('change', function (e) {
        var t = e.target;
        if (t && t.name === 'expMode') {
          EXP_PICK.conflictMode = t.value === 'rename' ? 'rename' : 'overwrite';
          expRenderTargetInd();
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || root.hidden) return;
        if (newRow && !newRow.hidden) {
          e.preventDefault(); e.stopPropagation();
          newRow.hidden = true;
          return;
        }
        e.preventDefault(); e.stopPropagation();
        closeIt();
      }, true);
    })();
    /* 体检弹层按钮 */
    if ($('preX')) $('preX').addEventListener('click', closePre);
    if ($('preBack')) $('preBack').addEventListener('click', closePre);
    if ($('preGo')) $('preGo').addEventListener('click', function () { var fn = PENDING_EXPORT; if (fn) { closePre(); fn(); } });
    if ($('preCopy')) $('preCopy').addEventListener('click', function () {
      var p = $('preBody');
      if (!p) return;
      try { navigator.clipboard.writeText(p.innerText || p.textContent || '').then(function () { toast('已复制清单'); }).catch(function () { toast('复制失败'); }); }
      catch (e) { toast('复制失败'); }
    });
  }

  function bindViewEvents() {
    /* 章节吸顶导航在 #view 之外，单独绑定点击委托 */
    var navEl = $('nav');
    if (navEl) navEl.addEventListener('click', function (ev) {
      var g = ev.target.closest('[data-go]');
      if (!g) return;
      ev.preventDefault();
      var hash = g.getAttribute('data-go');
      if (hash) go(hash);
    });
    var view = $('view');
    if (!view) return;
    view.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-sync-level]')) {
        ev.preventDefault();
        syncDeclaredLevelInd();
        return;
      }
      var txImg = ev.target.closest ? ev.target.closest('.tx-pg img') : null;
      if (txImg) {
        openTxView(txImg.getAttribute('src'), txImg.getAttribute('data-pg'));
        return;
      }
            /* 条文页操作条：与 50378 同逻辑（btnBack 在评分条设 FLASH_ID，回到本章并高亮该行；基本规定由 data-go 回总览） */
      var backBtn = ev.target.closest('#btnBack,#btnBack2');
      if (backBtn && !backBtn.hasAttribute('data-go')) {
        ev.preventDefault();
        if (CUR.page === 'clause' && BY[CUR.id]) {
          FLASH_ID = CUR.id;
          go('#/c/' + BY[CUR.id].ch);
        }
        return;
      }
      if (ev.target.closest('#btnExp,#btnExp2')) {
        ev.preventDefault();
        if (CUR.page === 'clause' && BY[CUR.id]) go(clauseHash(BY[CUR.id], true));
        return;
      }
      var prevBtn = ev.target.closest('#btnPrev,#btnPrev2');
      if (prevBtn) {
        ev.preventDefault();
        if (CUR.page === 'clause' && BY[CUR.id]) {
          var ci = SCORE_ORDER.indexOf(CUR.id);
          if (ci > 0) go(clauseHash(BY[SCORE_ORDER[ci - 1]], false));
        }
        return;
      }
      var nextBtn = ev.target.closest('#btnNext,#btnNext2');
      if (nextBtn) {
        ev.preventDefault();
        if (CUR.page === 'clause' && BY[CUR.id]) {
          var cj = SCORE_ORDER.indexOf(CUR.id);
          if (cj >= 0 && cj < SCORE_ORDER.length - 1) go(clauseHash(BY[SCORE_ORDER[cj + 1]], false));
        }
        return;
      }
      /* 建设单位名称 / 参与单位名称：加一行、删一行（与国标一致的 mf-list 交互） */
      var mfBtn = ev.target.closest('[data-mf-add],[data-mf-del]');
      if (mfBtn) {
        ev.preventDefault();
        var addK = ev.target.closest('[data-mf-add]') ? ev.target.closest('[data-mf-add]').getAttribute('data-mf-add') : '';
        var delK = ev.target.closest('[data-mf-del]') ? ev.target.closest('[data-mf-del]').getAttribute('data-mf-del') : '';
        var mfKey = addK || delK;
        if (mfKey === 'builder' || mfKey === 'partner') {
          var mfLines = String(S().project[mfKey] || '').split(/\r?\n/);
          if (!mfLines.length) mfLines = [''];
          if (addK) mfLines.push('');
          else {
            var mfRi = parseInt(ev.target.closest('[data-mf-del]').getAttribute('data-mf-ri'), 10) || 0;
            mfLines.splice(mfRi, 1);
            if (!mfLines.length) mfLines = [''];
          }
          S().project[mfKey] = mfLines.join('\n');
          touch();
          var mfBox = document.querySelector('.mf-list[data-mf="' + mfKey + '"]');
          if (mfBox) mfBox.innerHTML = mfRowsHtml(mfKey);
          else rerenderKeepScroll();
          if (addK) {
            var mfIns = mfBox ? mfBox.querySelectorAll('input') : [];
            if (mfIns.length) mfIns[mfIns.length - 1].focus();
          }
          return;
        }
      }
      var addAttBtn = ev.target.closest('.ind-att-add');
      if (addAttBtn) {
        ev.preventDefault();
        var tgtAdd = attControlTarget(addAttBtn);
        if (!tgtAdd) return;
        var curAttN = attRowCount(tgtAdd.obj, tgtAdd.defRows);
        var rowAdd = parseInt(addAttBtn.getAttribute('data-row'), 10);
        if (isNaN(rowAdd) || rowAdd < 0 || rowAdd >= curAttN) rowAdd = curAttN - 1;
        attMaterializeNos(tgtAdd.obj, curAttN);
        var oldNosAdd = tgtAdd.obj.attNos.slice();
        var arrAdd = attLines(tgtAdd.obj.att || '');
        while (arrAdd.length < curAttN) arrAdd.push('');
        arrAdd.splice(rowAdd + 1, 0, '');
        tgtAdd.obj.att = arrAdd.join('\n');
        tgtAdd.obj.attNos.splice(rowAdd + 1, 0, String(rowAdd + 2));
        /* 中间插入后只顺延“原本就等于原行号”的默认顺序号；用户自定义的纯数字编号
           （如 10、20、01）不能按位置重排，A-1/1.1 等非纯数字编号同样保留 */
        for (var oiAdd = rowAdd + 1; oiAdd < oldNosAdd.length; oiAdd++) {
          if (String(oldNosAdd[oiAdd] || '').trim() === String(oiAdd + 1)) tgtAdd.obj.attNos[oiAdd + 1] = String(oiAdd + 2);
        }
        tgtAdd.obj.attCount = curAttN + 1;
        touch();
        rerenderKeepScroll();
        return;
      }
      var delAttBtn = ev.target.closest('.ind-att-del');
      if (delAttBtn) {
        ev.preventDefault();
        var tgtDel = attControlTarget(delAttBtn);
        if (!tgtDel) return;
        var cntDel = attRowCount(tgtDel.obj, tgtDel.defRows);
        if (cntDel <= 1) { toast('至少保留一行'); return; }
        var rowDel = parseInt(delAttBtn.getAttribute('data-row'), 10) || 0;
        if (rowDel < 0 || rowDel >= cntDel) return;
        attMaterializeNos(tgtDel.obj, cntDel);
        var oldNosDel = tgtDel.obj.attNos.slice();
        var arrDel = attLines(tgtDel.obj.att || '');
        while (arrDel.length < cntDel) arrDel.push('');
        arrDel.splice(rowDel, 1);
        tgtDel.obj.att = arrDel.join('\n');
        tgtDel.obj.attNos.splice(rowDel, 1);
        tgtDel.obj.attCount = cntDel - 1;
        if (tgtDel.obj.attNos.length > tgtDel.obj.attCount) tgtDel.obj.attNos.length = tgtDel.obj.attCount;
        /* 删除后只顺延“原本等于原行号”的默认顺序号；自定义纯数字编号不得被改成行号 */
        for (var oiDel = rowDel + 1; oiDel < oldNosDel.length; oiDel++) {
          if (String(oldNosDel[oiDel] || '').trim() === String(oiDel + 1)) tgtDel.obj.attNos[oiDel - 1] = String(oiDel);
        }
        touch();
        rerenderKeepScroll();
        return;
      }
      var g = ev.target.closest('[data-go]');
      if (g) {
        ev.preventDefault();
        var hash = g.getAttribute('data-go');
        if (hash) go(hash);
        return;
      }
      var opt = ev.target.closest('[data-opt]');
      if (opt) {
        var id = opt.getAttribute('data-id'), v = opt.getAttribute('data-opt');
        var c = BY[id]; if (!c) return;
        var o = cs(id, true);
        if (v === '○') { o.na = true; o.score = 0; }
        else { o.na = false; o.score = num(v); }
        clearAuto(o);
        touch();
        rerenderKeepScroll();
        return;
      }
      if (ev.target.closest('#btnImportReport')) { importReportDocx(); return; }
      if (ev.target.closest('#btnPickScene') || ev.target.closest('[data-pick-scene]')) { pickSceneImage(); return; }
      if (ev.target.closest('#btnClearScene')) {
        S().project.sceneImg = '';
        touch(); route(); return;
      }
      var tabx = ev.target.closest('[data-tabx]');
      if (tabx) {
        ev.stopPropagation();
        closeTabAt(parseInt(tabx.getAttribute('data-tabx'), 10));
        return;
      }
      var tab = ev.target.closest('[data-tab]');
      if (tab) {
        var ti = parseInt(tab.getAttribute('data-tab'), 10);
        if (!isNaN(ti) && ti !== ACTIVE && DOCS[ti]) {
          ACTIVE = ti;
          selectDocRender();
        }
        return;
      }
      if (ev.target.closest('#ftabAdd')) { newBlankTab(true); return; }
    });
    view.addEventListener('keydown', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if ((ev.key === 'Enter' || ev.key === ' ') && t.closest('[data-pick-scene]')) { ev.preventDefault(); pickSceneImage(); }
    });
    view.addEventListener('input', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      if (t.tagName === 'TEXTAREA') autoSize(t);
      var mfK = t.getAttribute('data-mf-k');
      if (mfK) {
        var mfBox = document.querySelector('.mf-list[data-mf="' + mfK + '"]');
        var mfVals = mfBox ? [].map.call(mfBox.querySelectorAll('input'), function (x) { return clipFieldInput(x); }) : [clipFieldInput(t)];
        S().project[mfK] = mfVals.join('\n');
        touch();
        return;
      }
      var p = t.getAttribute('data-p');
      if (p) {
        S().project[p] = clipFieldInput(t);
        touch();
        if (p === 'name') { renderTabs(); pushWinLabel(); }
        if (p === 'level') refreshLevelViewInd();
        return;
      }
      var b = t.getAttribute('data-b');
      if (b === 'attno') {
        if (!S().basic) S().basic = { ev: '', att: '' };
        var bno = parseInt(t.getAttribute('data-bno'), 10) || 0;
        var bObj = S().basic;
        if (!Array.isArray(bObj.attNos)) bObj.attNos = [];
        while (bObj.attNos.length <= bno) bObj.attNos.push('');
        bObj.attNos[bno] = String(t.value || '').replace(/[\r\n]+/g, ' ').slice(0, 12);
        touch();
        return;
      }
      if (b) {
        if (!S().basic) S().basic = { ev: '', att: '' };
        var battRow = t.getAttribute('data-batt');
        var basicVal = clipFieldInput(t);
        if (b === 'att' && battRow != null) S().basic.att = attSet(S().basic.att, parseInt(battRow, 10) || 0, basicVal, attExplicitRowCount(S().basic));
        else S().basic[b] = basicVal;
        touch();
        return;
      }
      var cid = t.getAttribute('data-c'), k = t.getAttribute('data-k');
      if (cid && k === 'attno') {
        var oNo = cs(cid, true);
        var ano = parseInt(t.getAttribute('data-attno'), 10) || 0;
        if (!Array.isArray(oNo.attNos)) oNo.attNos = [];
        while (oNo.attNos.length <= ano) oNo.attNos.push('');
        oNo.attNos[ano] = String(t.value || '').replace(/[\r\n]+/g, ' ').slice(0, 12);
        touch();
        return;
      }
      if (cid && k) {
        var o = cs(cid, true);
        var attRow = t.getAttribute('data-att');
        var clauseVal = clipFieldInput(t);
        if (k === 'att' && attRow != null) o.att = attSet(o.att, parseInt(attRow, 10) || 0, clauseVal, attExplicitRowCount(o));
        else o[k] = clauseVal;
        clearAuto(o); /* 人工改过评价要点/材料后，不再当作本地自动识别结果被覆盖 */
        touch();
      }
    });
    view.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var pSel = t.getAttribute('data-p');
      if (pSel && t.tagName === 'SELECT') {
        S().project[pSel] = t.value;
        touch();
        if (pSel === 'level') refreshLevelViewInd();
        return;
      }
      var id = t.getAttribute('data-score');
      if (id && t.tagName === 'SELECT') {
        var c = BY[id]; if (!c) return;
        var val = t.value;
        var o = cs(id, true);
        if (val === '') { delete o.score; delete o.na; clearAuto(o); }
        else if (val === '○') { o.na = true; o.score = 0; clearAuto(o); }
        else { o.na = false; o.score = num(val); clearAuto(o); }
        touch();
        rerenderKeepScroll();
      }
    });
  }

  function bindTabsEvents() {
    var tabs = $('fileTabs');
    if (!tabs) return;
    tabs.addEventListener('click', function (ev) {
      var tabx = ev.target.closest('[data-tabx]');
      if (tabx) {
        ev.stopPropagation();
        closeTabAt(parseInt(tabx.getAttribute('data-tabx'), 10));
        return;
      }
      var tab = ev.target.closest('[data-tab]');
      if (tab) {
        var ti = parseInt(tab.getAttribute('data-tab'), 10);
        if (!isNaN(ti) && ti !== ACTIVE && DOCS[ti]) { ACTIVE = ti; selectDocRender(); }
        return;
      }
      if (ev.target.closest('#ftabAdd')) newBlankTab(true);
    });
  }
  function selectDocRender() {
    refreshChrome();
    var h = cur().hash || '#/';
    PENDING_SCROLL = cur().scroll || 0;
    if (location.hash !== h) location.hash = h;
    else route();
    scheduleAutosave();
  }

  /* ---------- 软件更新（复用 #upd 弹层与主进程 update:* 接口） ---------- */
  var UPD_CUR = { version: '', packaged: false, cfg: null }, UPD_PENDING = null, UPD_BOUND = false;
  function updFmtSize(n) {
    if (!n) return '';
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function updSetState(text, cls) {
    var s = $('updStatus'); if (!s) return;
    s.textContent = text;
    s.className = 'upd-state' + (cls ? ' ' + cls : '');
  }
  function updSetBar(p) { var b = $('updBar'); if (b) b.style.width = Math.max(0, Math.min(100, p || 0)) + '%'; }
  function updSwitchTab(tab) {
    var root = $('upd'); if (!root) return;
    if (UPD_CUR.packaged && tab === 'publish') tab = 'check';
    [['check', 'updPaneCheck'], ['publish', 'updPanePub']].forEach(function (p) {
      var el = $(p[1]); if (el) el.hidden = p[0] !== tab;
    });
    Array.prototype.forEach.call(root.querySelectorAll('.upd-tab'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
  }
  function updFillCfg(c) {
    c = c || {};
    if ($('cfgMode')) $('cfgMode').value = c.mode || 'github';
    if ($('cfgOwner')) $('cfgOwner').value = c.owner || '';
    if ($('cfgRepo')) $('cfgRepo').value = c.repo || '';
    if ($('cfgUrl')) $('cfgUrl').value = c.manifestUrl || '';
    if ($('cfgToken')) $('cfgToken').value = c.hasToken ? '******' : '';
  }
  function closeUpdateInd() { var r = $('upd'); if (r) r.hidden = true; }
  function openUpdateInd(tab) {
    var root = $('upd');
    if (!root || !(window.GBApi && window.GBApi.update)) { toast('当前环境不支持在线更新'); return; }
    initUpdateUI();
    root.hidden = false;
    updSwitchTab(tab || 'check');
    window.GBApi.update.info().then(function (r) {
      if (!r || !r.ok) { updSetState('读取版本信息失败：' + ((r && r.error) || '未知错误'), 'err'); return; }
      UPD_CUR = r;
      var pubTab = root.querySelector('.upd-tab[data-tab="publish"]');
      if (pubTab) pubTab.hidden = !!r.packaged;
      if (r.packaged) updSwitchTab('check');
      if ($('updCur')) $('updCur').textContent = '当前版本 v' + r.version;
      updFillCfg(r.cfg || {});
      var v = String(r.version || '').split('.');
      if ($('pubVer')) $('pubVer').value = v.slice(0, 2).join('.') + '.' + ((parseInt(v[2] || '0', 10) || 0) + 1);
    }).catch(function (e) { updSetState('读取版本信息失败：' + ((e && e.message) || e || '未知错误'), 'err'); });
  }
  function updFillFoundInd(info, current) {
    UPD_PENDING = info;
    updSetState('发现新版本 v' + info.version + '（当前 v' + (current || '') + '）' +
      (info.size ? '\n安装包 ' + updFmtSize(info.size) : '') + '\n将下载整包并自动重启完成更新。', 'ok');
    if ($('updNotes')) $('updNotes').textContent = (info.notes || '').slice(0, 4000) || '（本版本没有填写更新说明）';
    if ($('updGoBtn')) { $('updGoBtn').hidden = false; $('updGoBtn').disabled = false; }
  }
  function updShowFoundInd(info, current, autoStart) {
    var api = window.GBApi && window.GBApi.update;
    var root = $('upd');
    if (!api || !root || !info || !info.version) return false;
    initUpdateUI();
    root.hidden = false;
    updSwitchTab('check');
    if ($('updCur')) $('updCur').textContent = '当前版本 v' + (current || '');
    updFillFoundInd(info, current);
    api.info().then(function (r) {
      if (!r || !r.ok) return;
      UPD_CUR = r;
      var pubTab = root.querySelector('.upd-tab[data-tab="publish"]');
      if (pubTab) pubTab.hidden = !!r.packaged;
      if (r.packaged) updSwitchTab('check');
      updFillCfg(r.cfg || {});
      if (!current && $('updCur')) $('updCur').textContent = '当前版本 v' + r.version;
    }).catch(function () { });
    if (autoStart) updGoInd();
    return true;
  }
  function updCheckInd() {
    var api = window.GBApi && window.GBApi.update;
    if (!api) return;
    UPD_PENDING = null;
    if ($('updGoBtn')) $('updGoBtn').hidden = true;
    if ($('updNotes')) $('updNotes').textContent = '';
    updSetBar(0);
    updSetState('正在检查更新…');
    api.check().then(function (r) {
      if (!r || !r.ok) {
        updSetState('检查失败：' + ((r && r.error) || '网络不可用') + '\n可点“更新源设置”修改更新地址。', 'err');
        return;
      }
      var info = r.info || {};
      if (!info.hasUpdate) { updSetState('已是最新版本（v' + r.current + '）。', 'ok'); return; }
      updFillFoundInd(info, r.current);
    }).catch(function (e) {
      updSetState('检查失败：' + ((e && e.message) || e || '未知错误') + '\n可点“更新源设置”修改更新地址。', 'err');
    });
  }
  function updGoInd() {
    var api = window.GBApi && window.GBApi.update;
    if (!api || !UPD_PENDING) return;
    if ($('updGoBtn')) $('updGoBtn').disabled = true;
    updSetState('正在下载 v' + UPD_PENDING.version + ' … 0%');
    api.download(UPD_PENDING).then(function (r) {
      if (!r || !r.ok) {
        updSetState('下载失败：' + ((r && r.error) || '未知错误'), 'err');
        if ($('updGoBtn')) $('updGoBtn').disabled = false;
        return;
      }
      updSetBar(100);
      updSetState('下载完成，正在保存当前报告并安装…\n安装过程中窗口会消失几秒，随后自动重新打开。', 'ok');
      Promise.resolve().then(function () { return flushAutosave(); }).catch(function () { }).then(function () {
        api.apply({ zipPath: r.file }).then(function (ar) {
          if (ar && ar.ok) return;
          updSetState('安装启动失败：' + ((ar && ar.error) || '未知错误') + '\n可重新点“检查更新”后再试。', 'err');
          if ($('updGoBtn')) $('updGoBtn').disabled = false;
        }).catch(function (e) {
          updSetState('安装启动失败：' + ((e && e.message) || e || '未知错误') + '\n可重新点“检查更新”后再试。', 'err');
          if ($('updGoBtn')) $('updGoBtn').disabled = false;
        });
      });
    }).catch(function (e) {
      updSetState('下载失败：' + ((e && e.message) || e || '未知错误'), 'err');
      if ($('updGoBtn')) $('updGoBtn').disabled = false;
    });
  }
  function initUpdateUI() {
    if (UPD_BOUND) return;
    var root = $('upd');
    if (!root || !(window.GBApi && window.GBApi.update)) return;
    UPD_BOUND = true;
    var api = window.GBApi.update;
    var bind = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); };
    bind('updClose', closeUpdateInd);
    root.addEventListener('mousedown', function (ev) { if (ev.target === root) closeUpdateInd(); });
    Array.prototype.forEach.call(root.querySelectorAll('.upd-tab'), function (b) {
      b.addEventListener('click', function () { updSwitchTab(b.getAttribute('data-tab')); });
    });
    bind('updCheckBtn', updCheckInd);
    bind('updGoBtn', updGoInd);
    bind('updCfgBtn', function () { var c = $('updCfg'); if (c) c.hidden = !c.hidden; });
    bind('cfgSave', function () {
      api.config({
        mode: $('cfgMode').value, owner: $('cfgOwner').value.trim(), repo: $('cfgRepo').value.trim(),
        manifestUrl: $('cfgUrl').value.trim(), token: $('cfgToken').value.trim()
      }).then(function (r) {
        if (r && r.ok) { updFillCfg(r.cfg); updSetState('更新源已保存，可以点“检查更新”了。', 'ok'); }
        else updSetState('更新源保存失败：' + ((r && r.error) || '未知错误'), 'err');
      }).catch(function (e) { updSetState('更新源保存失败：' + ((e && e.message) || e || '未知错误'), 'err'); });
    });
    bind('pubBtn', function () {
      if (!api.publish) return;
      var ver = ($('pubVer').value || '').trim();
      if (!/^\d+\.\d+(\.\d+)?$/.test(ver)) { if ($('pubLog')) $('pubLog').textContent = '版本号格式不对，应形如 1.0.1'; return; }
      if ($('pubBtn')) $('pubBtn').disabled = true;
      if ($('pubLog')) $('pubLog').textContent = '开始发布 v' + ver + ' …';
      api.publish({ version: ver, notes: $('pubNotes').value || '', skipBuild: $('pubSkipBuild').checked })
        .then(function (r) {
          if ($('pubBtn')) $('pubBtn').disabled = false;
          if (!r || !r.ok) { if ($('pubLog')) $('pubLog').textContent += '\n✗ 发布失败：' + ((r && r.error) || '未知错误'); return; }
          if ($('pubLog')) $('pubLog').textContent += '\n✓ 已发布：' + (r.url || r.file);
        }).catch(function (e) {
          if ($('pubBtn')) $('pubBtn').disabled = false;
          if ($('pubLog')) $('pubLog').textContent += '\n✗ 发布失败：' + ((e && e.message) || e || '未知错误');
        });
    });
    if (api.onProgress) api.onProgress(function (p) {
      if (!p || root.hidden) return;
      updSetBar(p.percent);
      updSetState('正在下载 v' + (UPD_PENDING ? UPD_PENDING.version : '') + ' … ' + p.percent + '%  (' +
        updFmtSize(p.received) + (p.total ? ' / ' + updFmtSize(p.total) : '') + ')');
    });
    if (api.onLog) api.onLog(function (line) {
      var box = $('pubLog'); if (!box) return;
      box.textContent += (box.textContent ? '\n' : '') + line;
      box.scrollTop = box.scrollHeight;
    });
    var bu = $('btnUpdate');
    if (bu) bu.addEventListener('click', function () { openUpdateInd('check'); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !root.hidden) closeUpdateInd();
    });
  }
  function silentUpdateCheckInd() {
    function setVerBadgeInd(ver) {
      var vb = $('verBadge');
      if (vb && ver) {
        vb.textContent = '官方版 v' + ver;
        vb.title = '官方发布版本标识；非官方修改版不代表作者';
        vb.hidden = false;
      }
    }
    /* 离线/未配置更新源也先显示本地官方版本号，不依赖联网或 update:info 成功 */
    setVerBadgeInd(window.GBWindowContext && window.GBWindowContext.appVersion);
    if (!(window.GBApi && window.GBApi.update)) return;
    var btn = $('btnUpdate'); if (!btn) return;
    setTimeout(function () {
      window.GBApi.update.info().then(function (info) {
        setVerBadgeInd(info && info.version);
        var c = (info && info.cfg) || {};
        var configured = (c.mode === 'url' && c.manifestUrl) || (c.mode !== 'url' && c.owner && c.repo);
        if (!configured) return;
        return window.GBApi.update.check().then(function (r) {
          if (r && r.ok && r.info && r.info.hasUpdate) {
            btn.textContent = '⟳ 有新版本';
            btn.classList.add('has-new');
            btn.title = '发现新版本 v' + r.info.version + '，点击查看';
            if (window.GBUpdatePrompt) {
              window.GBUpdatePrompt.show(r.info, r.current, function (info, current) {
                updShowFoundInd(info, current, true);
              });
            }
          }
        });
      }).catch(function () { });
    }, 1500);
  }
  if (TEST_HOOKS) window.__openUpdateInd = openUpdateInd;
  function bindGlobalKeys() {
    function hasModalOpen() {
      try {
        if (window.GBModal && typeof window.GBModal.anyOpen === 'function') return window.GBModal.anyOpen();
      } catch (e) { }
      var ids = ['cls', 'pre', 'staleDlg', 'imp', 'impPreview', 'impConflict', 'upd', 'updPrompt', 'help', 'expDone', 'expPick', 'snMask', 'tplMg', 'bakDiff', 'srch'];
      for (var i = 0; i < ids.length; i++) {
        var el = $(ids[i]);
        if (el && !el.hidden) return true;
      }
      var extra = document.querySelectorAll('.ai-mask,.sn-mask,.sn-prompt-mask,.tx-view');
      for (var j = 0; j < extra.length; j++) {
        if (extra[j] && !extra[j].hidden) return true;
      }
      return false;
    }
    document.addEventListener('keydown', function (ev) {
      var mod = ev.ctrlKey || ev.metaKey;
      if (ev.key === 'Escape') {
        var s = $('srch'); if (s && !s.hidden) { closeSearch(); return; }
        var ipv = $('impPreview'); if (ipv && !ipv.hidden) { closeIndImportPreview(); return; }
        var pre = $('pre'); if (pre && !pre.hidden) { closePre(); return; }
        var ed = $('expDone'); if (ed && !ed.hidden) { closeExportDone(); return; }
        var sm = $('stdMenu'), nm = $('newMenu'), em = $('exportMenu');
        var tm = $('tplMg'); if (tm && !tm.hidden) { closeIndTemplateModal(); return; }
        if ((sm && !sm.hidden) || (nm && !nm.hidden) || (em && !em.hidden)) { closeTopMenusInd(); return; }
        return;
      }
      if (hasModalOpen()) {
        if (mod && !ev.altKey) {
          var mk = String(ev.key || '').toLowerCase();
          if (mk === 'f' || mk === 'u' || mk === 's' || mk === 'o' || mk === 'n' || mk === 'w') ev.preventDefault();
        }
        return;
      }
      if (mod && (ev.key === 'f' || ev.key === 'F')) { ev.preventDefault(); openSearch(); return; }
      if (mod && !ev.altKey && !ev.shiftKey && (ev.key === 'u' || ev.key === 'U')) { ev.preventDefault(); openUpdateInd('check'); return; }
      if (mod && (ev.key === 's' || ev.key === 'S')) { ev.preventDefault(); whenReady(function () { fileSave(ev.shiftKey); }); return; }
      if (mod && (ev.key === 'o' || ev.key === 'O')) { ev.preventDefault(); whenReady(fileOpen); return; }
      if (mod && (ev.key === 'n' || ev.key === 'N')) { ev.preventDefault(); whenReady(function () { newBlankTab(true); }); return; }
      if (mod && !ev.altKey && !ev.shiftKey && (ev.key === 'w' || ev.key === 'W')) {
        ev.preventDefault();
        whenReady(function () {
          if (DOCS.length > 1) closeTabAt(ACTIVE);
          else if (window.GBApi && window.GBApi.requestCloseWindow) window.GBApi.requestCloseWindow();
          else window.close();
        });
        return;
      }
    });
  }
  function bindDragDrop() {
    var mask = $('dropMask'), depth = 0;
    if (!mask) return;
    window.addEventListener('dragenter', function (ev) {
      if (!ev.dataTransfer || Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') < 0) return;
      ev.preventDefault();
      depth++;
      mask.hidden = false;
    });
    window.addEventListener('dragover', function (ev) {
      if (!ev.dataTransfer || Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') < 0) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) mask.hidden = true; });
    window.addEventListener('drop', function (ev) {
      if (!ev.dataTransfer || !ev.dataTransfer.files || !ev.dataTransfer.files.length) return;
      depth = 0; mask.hidden = true;
      /* 无论是不是 .gbr 都要阻止默认动作，否则浏览器默认导航会把当前页面带走/看起来像闪退 */
      ev.preventDefault();
      ev.stopPropagation();
      var list = Array.prototype.slice.call(ev.dataTransfer.files || []);
      var f = null;
      for (var i = 0; i < list.length; i++) {
        if (/\.(gbr|json)$/i.test((list[i] && list[i].name) || '')) { f = list[i]; break; }
      }
      if (!f) { toast('请拖入 .gbr 工业项目文件'); return; }
      var p = (window.GBApi && window.GBApi.pathOf) ? (window.GBApi.pathOf(f) || '') : '';
      if (p) { fileOpenPath(p); return; }
      var fr = new FileReader();
      fr.onload = function () { openInto(String(fr.result || ''), '', true); };
      fr.readAsText(f);
    });
  }

  /* ---------- 顶栏高度 → 章节导航吸顶位置（与 50378 一致） ---------- */
  function syncNavTop() {
    var tb = document.querySelector('.topbar');
    if (!tb) return;
    var h = Math.round(tb.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--tb-h', h + 'px');
    var nav = document.querySelector('.nav');
    var nh = nav ? Math.round(nav.getBoundingClientRect().height) : 52;
    if (h > 0) document.documentElement.style.setProperty('--sticky-top', Math.max(0, h + nh - 2) + 'px');
  }
  function bindStickyHeader() {
    syncNavTop();
    var nv = document.getElementById('nav');
    var tb = document.querySelector('.topbar');
    var syncRaf = 0;
    function schedSync() {
      if (syncRaf) return;
      syncRaf = requestAnimationFrame(function () { syncRaf = 0; syncNavTop(); });
    }
    window.addEventListener('resize', schedSync);
    if (window.ResizeObserver && tb) {
      try { new ResizeObserver(schedSync).observe(tb); } catch (e) { }
    }
    var stickyRaf = 0;
    window.addEventListener('scroll', function () {
      if (!nv || !tb || stickyRaf) return;
      stickyRaf = requestAnimationFrame(function () {
        stickyRaf = 0;
        var tbTop = tb.getBoundingClientRect().bottom;
        nv.classList.toggle('stuck', nv.getBoundingClientRect().top <= tbTop + 1 && window.scrollY > 0);
      });
    }, { passive: true });
    setTimeout(syncNavTop, 60);
    setTimeout(syncNavTop, 400);
    setTimeout(syncNavTop, 1200);
  }

  /* ---------- 启动 ---------- */
  async function startup() {
    themeApply(themeRead(), false);
    window.addEventListener('storage', function (e) {
      if (e && e.key === THEME_KEY && e.newValue !== e.oldValue) themeApply(themeRead(), false);
    });
    window.addEventListener('gb-prefs-changed', function (e) {
      if (e && e.detail && Object.prototype.hasOwnProperty.call(e.detail, 'theme')) themeApply(themeRead(), false);
    });
    updateStdName();
    /* 先挂界面与主进程事件监听，再等待自动存档；恢复期间到达的事件排队到启动完成后再执行，避免主进程 did-finish-load 早发丢失 */
    bindTopbar();
    bindIndImportPreview();
    bindViewEvents();
    bindTabsEvents();
    bindClosePrompt();
    bindHelpUI();
    initUpdateUI();
    bindGlobalKeys();
    bindDragDrop();
    bindStickyHeader();
    if (window.GBTextClean && window.GBTextClean.bindTextareaAutoClean) {
      window.GBTextClean.bindTextareaAutoClean(document, function () {
        toast('已自动合并 PDF 断行（Ctrl+Shift+V 可原样粘贴）');
      }, function (changed) {
        toast(changed ? '已整理 PDF 断行' : '当前文本没有需要合并的断行');
      });
    }
    if (window.GBSnippets && window.GBSnippets.mount) {
      function stateToSnippetMaps(st0) {
        var evM = Object.create(null), attM = Object.create(null);
        if (!st0) return { projectName: '', ev: evM, att: attM };
        if (st0.basic) {
          var bev = String(st0.basic.ev || '').trim();
          var batt = attLines(st0.basic.att || '').map(function (x) { return x.trim(); }).filter(Boolean).join('\n');
          if (bev) evM['3.1.1'] = bev;
          if (batt) attM['3.1.1'] = batt;
        }
        Object.keys(st0.c || {}).forEach(function (cid) {
          var cDef = BY[cid];
          if (cDef && cDef.preNo) return; /* 设计阶段不参评条文不进入范例库 */
          var o0 = st0.c[cid] || {};
          var ev0 = String(o0.ev || '').trim();
          var att0 = attLines(o0.att || '').map(function (x) { return x.trim(); }).filter(Boolean).join('\n');
          if (ev0) evM[cid] = ev0;
          if (att0) attM[cid] = att0;
        });
        return { projectName: String((st0.project && st0.project.name) || '').trim(), ev: evM, att: attM };
      }
      function snTargetObj(cid) {
        var st0 = S();
        if (isBasicId(cid)) {
          if (!st0.basic || typeof st0.basic !== 'object') st0.basic = { ev: '', att: '' };
          return { obj: st0.basic, defRows: (BY['3.1.1'] && BY['3.1.1'].attRows) || 13 };
        }
        var c0 = BY[cid];
        return { obj: cs(cid, true), defRows: (c0 && c0.attRows) || 0 };
      }
      window.GBSnippets.mount({
        toast: toast,
        getProjectName: function () { return String((S().project && S().project.name) || '').trim(); },
        validClauseIds: function () {
          var set = new Set(['3.1.1']);
          DATA.clauses.forEach(function (c0) { if (c0 && c0.id) set.add(c0.id); });
          return set;
        },
        chapterTitles: function () {
          var arr = [];
          ((DATA && DATA.chapters) || []).forEach(function (ch0) {
            if (ch0 && ch0.name) arr.push(ch0.name);
            if (ch0 && ch0.tplName) arr.push(ch0.tplName);
          });
          return arr;
        },
        sectionTitles: function () {
          var map = {};
          ((DATA && DATA.clauses) || []).forEach(function (c0) {
            if (c0 && c0.sec && c0.secName && !map[c0.sec]) map[c0.sec] = c0.secName;
          });
          return map;
        },
        getValue: function (cid, kind) {
          var t = snTargetObj(cid);
          if (kind === 'att') return attLines(t.obj.att || '').map(function (x) { return x.trim(); }).filter(Boolean).join('\n');
          return String(t.obj.ev || '');
        },
        snapshot: function (cid, kind) {
          var d0 = cur(), t = snTargetObj(cid);
          return {
            doc: d0, cid: cid, kind: kind,
            ev: t.obj.ev || '',
            att: t.obj.att || '',
            attCount: t.obj.attCount,
            attNos: Array.isArray(t.obj.attNos) ? t.obj.attNos.slice() : null
          };
        },
        restore: function (snap, post) {
          if (!snap) return false;
          var idx0 = DOCS.indexOf(snap.doc);
          if (idx0 < 0) { toast('原报告标签已关闭，无法撤销'); return false; }
          /* 套用后若用户又改过同一条文，旧快照不能把后续修改覆盖掉 */
          if (post) {
            var stD = snap.doc && snap.doc.state;
            var objD = isBasicId(snap.cid)
              ? ((stD && stD.basic && typeof stD.basic === 'object') ? stD.basic : null)
              : ((stD && stD.c && stD.c[snap.cid] && typeof stD.c[snap.cid] === 'object') ? stD.c[snap.cid] : null);
            var same = !!objD;
            if (same && snap.kind === 'att') {
              var curNos = Array.isArray(objD.attNos) ? objD.attNos : null;
              var postNos = Array.isArray(post.attNos) ? post.attNos : null;
              same = String(objD.att || '') === String(post.att || '') &&
                (objD.attCount == null ? null : objD.attCount) === (post.attCount == null ? null : post.attCount) &&
                JSON.stringify(curNos) === JSON.stringify(postNos);
            } else if (same) {
              same = String(objD.ev || '') === String(post.ev || '');
            }
            if (!same) { toast('之后已有其他修改，无法撤销'); return false; }
          }
          if (idx0 !== ACTIVE) ACTIVE = idx0;
          var t = snTargetObj(snap.cid);
          if (snap.kind === 'att') {
            t.obj.att = snap.att;
            if (snap.attCount != null) t.obj.attCount = snap.attCount; else delete t.obj.attCount;
            if (snap.attNos) t.obj.attNos = snap.attNos.slice(); else delete t.obj.attNos;
          } else {
            t.obj.ev = snap.ev;
          }
          touch();
          rerenderKeepScroll();
          return true;
        },
        applyValue: function (cid, kind, text, mode, maxRows) {
          var t = snTargetObj(cid);
          var cap = maxRows || 50;
          if (kind === 'att') {
            var addLines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
            if (!addLines.length) return false;
            var nextLines = [];
            var prevExplicitRows = attExplicitRowCount(t.obj);
            if (mode === 'append') {
              var curLines = attLines(t.obj.att || '').map(function (x) { return x.trim(); });
              while (curLines.length && !curLines[curLines.length - 1]) curLines.pop();
              var seenAtt = Object.create(null);
              curLines.forEach(function (x) { var k = x.replace(/[\s\u3000]+/g, ''); if (k) seenAtt[k] = 1; });
              var merged = curLines.slice();
              addLines.forEach(function (x) {
                var k = x.replace(/[\s\u3000]+/g, '');
                if (!k || seenAtt[k]) return;
                seenAtt[k] = 1;
                merged.push(x);
              });
              if (merged.length === curLines.length) return false; /* 当前已有相同材料，不重复追加 */
              nextLines = merged.slice(0, cap);
              /* 自定义行数（新增空行/手动序号）不能在追加范例后缩水 */
              var keepAppendRows = Math.min(cap, Math.max(prevExplicitRows, nextLines.length));
              while (nextLines.length < keepAppendRows) nextLines.push('');
            } else {
              nextLines = addLines.slice(0, cap);
              delete t.obj.attNos;
            }
            t.obj.att = nextLines.join('\n');
            if (t.defRows > 0) {
              var needRows = Math.min(cap, Math.max(t.defRows, nextLines.length));
              t.obj.attCount = needRows;
              if (Array.isArray(t.obj.attNos) && t.obj.attNos.length > needRows) t.obj.attNos.length = needRows;
            }
          } else {
            var curEv = String(t.obj.ev || '');
            if (mode === 'append' && curEv.trim()) {
              t.obj.ev = curEv.replace(/\s+$/, '') + '\n' + String(text || '');
            } else {
              t.obj.ev = String(text || '');
            }
            delete t.obj.__autoEv;
          }
          touch();
          rerenderKeepScroll();
          return true;
        },
        extractCurrentReport: function () { return stateToSnippetMaps(S()); },
        parseGbrText: function (txt) {
          var pr = IO.parseGbr(txt);
          if (!pr || !pr.ok) return { ok: false, projectName: '', ev: {}, att: {} };
          return Object.assign({ ok: true }, stateToSnippetMaps(pr.state));
        },
        parseDocxXml: function (xml) {
          var pr = IO.parseDocxXml(xml, DATA);
          if (!pr || !pr.ok) return { ok: false, projectName: '', ev: {}, att: {} };
          return Object.assign({ ok: true }, stateToSnippetMaps(pr.state));
        },
        parsePdfText: function (text) {
          var pr = IO.parsePdfText(text, DATA);
          if (!pr || !pr.ok) return { ok: false, projectName: '', ev: {}, att: {} };
          return Object.assign({ ok: true }, stateToSnippetMaps(pr.state));
        }
      });
    }
    try { var pMenus0 = initStandardMenus(); if (pMenus0 && pMenus0.catch) pMenus0.catch(function () { }); } catch (eMenus0) { }
    window.addEventListener('hashchange', function () { if (BOOT_READY) route(); });
    window.addEventListener('scroll', function () {
      var d = cur(); if (d) d.scroll = Math.round(window.scrollY || 0);
    }, { passive: true });
    /* 菜单 / 快捷键 / 新标签 / 外部打开文件 */
    if (window.GBApi) {
      if (window.GBApi.onExportProgress) window.GBApi.onExportProgress(expProgressHandleInd);
      if (window.GBApi.onMenu) {
        window.GBApi.onMenu(function (k) {
          whenReady(function () {
            if (window.GBModal && window.GBModal.anyOpen()) return;
            if (k === 'new') newBlankTab(true);
            else if (k === 'open') fileOpen();
            else if (k === 'save') fileSave(false);
            else if (k === 'saveAs') fileSave(true);
            else if (k === 'importReport') importReportDocx();
            else if (k === 'report') exportSelf();
            else if (k === 'update') openUpdateInd('check');
            else if (k === 'help') showHelp();
          });
        });
      }
      if (window.GBApi.onNewTab) window.GBApi.onNewTab(function () {
        whenReady(function () {
          /* 跨规范“新建”新开的窗口已自带一个纯净空白标签时直接复用，避免重复创建；有旧存档标签时仍追加空白标签 */
          if (isWindowBlank()) return;
          newBlankTab(true);
        });
      });
      if (window.GBApi.onOpenFile) window.GBApi.onOpenFile(function (p) { whenReady(function () { fileOpenPath(p); }); });
    }
    /* 先恢复本机自动存档 */
    var raw = '';
    var recoveryNotice = '';
    if (!LOCAL_ONLY) {
      if (window.GBApi && window.GBApi.autosaveGet) {
        try {
          var ar = await window.GBApi.autosaveGet();
          if (ar && ar.format === 2 && Array.isArray(ar.docs)) {
            var docsV2 = [], parseFailed = [];
            ar.docs.forEach(function (x) {
              if (!x || typeof x.body !== 'string') { if (x && x.id) parseFailed.push(String(x.id)); return; }
              var body = x.body || '', st = null;
              try { var pr = IO.parseGbr(body); if (pr.ok) st = pr.state; } catch (e0) { }
              if (!st) { try { st = IO.normalizeState(JSON.parse(body)); } catch (e1) { st = null; } }
              if (!st) { if (x && x.id) parseFailed.push(String(x.id)); return; }
              var d = makeDoc(st, x.file || '');
              if (x.id) d.id = String(x.id).slice(0, 40).replace(/[^A-Za-z0-9_-]/g, '');
              d.hash = /^#\//.test(x.hash || '') ? x.hash : '#/';
              d.scroll = Math.max(0, Math.round(Number(x.scroll) || 0));
              /* 布尔 dirty 原样采用；主进程/旧数据未给出布尔值时，非空恢复稿按未保存处理，避免损坏清单被静默当成已保存 */
              d.dirty = (typeof x.dirty === 'boolean') ? x.dirty : !isBlankState(st);
              var rawBody = String(x.body || '');
              var normBody = ensureDocBody(d);
              d._syncedBody = (rawBody === normBody) ? rawBody : null;
              docsV2.push(d);
            });
            if (parseFailed.length && window.GBApi.autosaveProtect) {
              try {
                var pp = window.GBApi.autosaveProtect(parseFailed.slice());
                if (pp && pp.catch) pp.catch(function () { });
              } catch (eProt) { }
            }
            var rparts = [];
            if (ar.recoveryError) rparts.push(String(ar.recoveryError));
            if (parseFailed.length) rparts.push('有 ' + parseFailed.length + ' 个自动存档标签内容无法解析，原文件已保留不会删除；可重启软件重试');
            else if (Array.isArray(ar.failed) && ar.failed.length && !ar.recoveryError) rparts.push('有 ' + ar.failed.length + ' 个自动存档标签恢复失败，原文件已保留不会删除；可重启软件重试');
            recoveryNotice = rparts.join('；');
            if (docsV2.length) { DOCS = docsV2; ACTIVE = Math.max(0, Math.min(docsV2.length - 1, parseInt(ar.active, 10) || 0)); }
          } else if (ar && ar.format === 2 && (ar.recoveryError || (Array.isArray(ar.failed) && ar.failed.length))) {
            recoveryNotice = [ar.recoveryError, (Array.isArray(ar.failed) && ar.failed.length && !ar.recoveryError) ? ('有 ' + ar.failed.length + ' 个自动存档标签恢复失败，原文件已保留不会删除；可重启软件重试') : ''].filter(Boolean).join('；');
          } else if (ar && typeof ar.content === 'string' && ar.content) {
            raw = ar.content;
          } else if (ar && ar.ok === false && ar.error) {
            recoveryNotice = '本机自动存档读取失败：' + ar.error + '；已尽量恢复可用内容，请尽快手动保存';
          }
        } catch (e2) { }
      }
      if (!DOCS.length && !raw) { try { raw = localStorage.getItem(KEY) || ''; } catch (e3) { } }
      if (!DOCS.length && raw) loadDocsFromRaw(raw);
    }
    if (!DOCS.length) DOCS = [makeDoc(IO.emptyState(), '')];
    /* 带文件启动（命令行 / 双击 / 跨规范路由到新窗口）：优先打开 query 里的 .gbr，而不是另开空白页 */
    var openArg = '';
    try { openArg = new URLSearchParams(location.search).get('open') || ''; } catch (eOpen0) { openArg = ''; }
    if (openArg) await fileOpenPath(openArg);
    var h0 = cur().hash || '#/';
    if (location.hash && location.hash !== '#' && /^#\//.test(location.hash)) {
      if (location.hash === h0) PENDING_SCROLL = cur().scroll || 0;
      route();
    } else {
      PENDING_SCROLL = cur().scroll || 0;
      if (h0 && h0 !== '#/') location.hash = h0;
      else route();
    }
    flushAutosave();
    refreshChrome();
    flushBootQueue();
    if (recoveryNotice) { try { if (TEST_HOOKS) window.__gbRecoveryNotice = recoveryNotice; toast(recoveryNotice, 12000); } catch (eRN) { } }
    silentUpdateCheckInd();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startup);
  else startup();

  /* 供自动化测试或调试读取；仅测试入口暴露 */
  if (TEST_HOOKS) {
    window.GBIndApp = {
      data: DATA, io: IO, getDocs: function () { return DOCS; }, getActive: function () { return ACTIVE; },
      route: route, isWindowBlank: isWindowBlank, dumpSession: function () { return sessionJson(); },
      tplState: tplState, openIndTemplateModal: openIndTemplateModal, closeIndTemplateModal: closeIndTemplateModal,
      loadIndTplList: loadIndTplList, buildSemantic: function (kind) { return IO.buildSemantic(S(), DATA, kind); },
      checkIssues: function () { return collectIssues(); }, discardUnsaved: discardUnsaved,
      expExportAllLegacyInd: expExportAllLegacyInd,
      buildIndBackupSnapshot: buildIndBackupSnapshot, compareIndBackup: compareIndBackup
    };
  }
})();