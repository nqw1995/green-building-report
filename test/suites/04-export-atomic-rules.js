'use strict';
/* 原子导出、体检清单、专题导出与规则修复（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 62. 导出写盘统一原子化（临时文件改名 + 占用时留 .bak）；专篇/审查单独导出共用项目名称、面积、控制项检查 */
  try {
    const aw = require('../../desktop/atomic-write.js');
    const awTarget = path.join(PROFILE, 'atomic-test.docx');
    const awDir = path.dirname(awTarget);
    const leftovers = () => fs.readdirSync(awDir).filter(n => /^atomic-test\.docx\..*\.tmp$/.test(n));
    fs.writeFileSync(awTarget, 'old-1');
    aw.writeFileAtomicSync(awTarget, 'new-1');
    const awNormal = fs.readFileSync(awTarget, 'utf8') === 'new-1' && leftovers().length === 0 && !fs.existsSync(awTarget + '.bak');

    fs.writeFileSync(awTarget, 'old-2');
    const origRename = fs.renameSync;
    let seenTemp = '';
    fs.renameSync = function (from, to) {
      if (to === awTarget) { seenTemp = from; const er = new Error('locked'); er.code = 'EPERM'; throw er; }
      return origRename.apply(fs, arguments);
    };
    let awFallbackErr = '';
    try { aw.writeFileAtomicSync(awTarget, 'new-2'); } catch (e) { awFallbackErr = String(e && e.message || e); }
    fs.renameSync = origRename;
    const awFallback = !!awFallbackErr && /占用|保存失败/.test(awFallbackErr) && fs.readFileSync(awTarget, 'utf8') === 'old-2' &&
      !fs.existsSync(awTarget + '.bak') && /\.tmp$/.test(seenTemp) && leftovers().length === 0;
    const engFiles62 = ['shenzhen-engine.js', 'review-engine.js', 'template-engine.js', 'docx-engine.js'];
    const engAtomic = engFiles62.every(fn => {
      const s = fs.readFileSync(path.join(ROOT, 'desktop', fn), 'utf8');
      return srcHas(s, "writeFileAtomicSync") && !srcRe(s, /writeFileSync\(outPath|writeFile\(outPath|renameSync\(tmpOut/);
    });

    let szCalls62 = 0, rvCalls62 = 0;
    mocks.szExportMock = async () => { szCalls62++; return { ok: true, path: path.join(PROFILE, '绿色专篇检查.docx'), stats: {} }; };
    mocks.rvExportMock = async () => { rvCalls62++; return { ok: true, path: path.join(PROFILE, '审查报告检查.docx'), stats: {} }; };
    await run(`(function(){
      var T = window.__gbTest; T.docNew();
      document.getElementById('btnReport').click();
      var it = document.querySelector('#exportMenu [data-export="shenzhen"]');
      if (it) it.click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 200));
    const preBlock62 = await run(`(function(){
      var pre = document.getElementById('pre'), go = document.getElementById('preGo');
      return { open: pre && !pre.hidden, body: pre ? pre.textContent : '', goHidden: !!(go && go.hidden) };
    })()`);
    await run(`document.getElementById('preX').click(); true`);
    await run(`(function(){
      var T = window.__gbTest;
      T.rvSetProj({ name: '导出检查测试项目', type: '公共建筑', level: '基本级' });
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      document.getElementById('btnReport').click();
      var it = document.querySelector('#exportMenu [data-export="shenzhen"]');
      if (it) it.click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 200));
    const preWarn62 = await run(`(function(){
      var pre = document.getElementById('pre'), go = document.getElementById('preGo');
      return { open: pre && !pre.hidden, body: pre ? pre.textContent : '', goHidden: !!(go && go.hidden),
        goText: go ? go.textContent : '' };
    })()`);
    const szBeforeGo62 = szCalls62;
    await run(`document.getElementById('preGo').click(); true`);
    await new Promise(r => setTimeout(r, 250));
    const szAfterGo62 = szCalls62;
    const preClosed62 = await run(`document.getElementById('pre').hidden`);
    await run(`(function(){
      var T = window.__gbTest; T.szZ().areaAbove = '30000';
      document.getElementById('btnReport').click();
      var it = document.querySelector('#exportMenu [data-export="review"]');
      if (it) it.click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 250));
    const rvAfter62 = { calls: rvCalls62, preHidden: await run(`document.getElementById('pre').hidden`) };
    mocks.szExportMock = null; mocks.rvExportMock = null;
    const ok62 = !!(awNormal && awFallback && engAtomic &&
      preBlock62 && preBlock62.open && /项目名称未填写/.test(preBlock62.body) && /4\.1\.1 控制项待确认/.test(preBlock62.body) &&
      preBlock62.goHidden === true &&
      preWarn62 && preWarn62.open && /建筑面积未填写/.test(preWarn62.body) && preWarn62.goHidden === false &&
      szBeforeGo62 === 0 && szAfterGo62 === 1 && preClosed62 === true &&
      rvAfter62.calls === 1 && rvAfter62.preHidden === true);
    report('导出写盘统一原子化（临时文件改名、占用留 .bak）；专篇/审查导出前共用项目名称、面积、控制项检查并可忽略提醒继续导出',
      ok62, JSON.stringify({ awNormal, awFallback, engAtomic, preBlock62: preBlock62 && { open: preBlock62.open, goHidden: preBlock62.goHidden, hasName: /项目名称未填写/.test(preBlock62.body), hasCtl: /4\.1\.1 控制项待确认/.test(preBlock62.body) }, preWarn62: preWarn62 && { open: preWarn62.open, goHidden: preWarn62.goHidden, hasArea: /建筑面积未填写/.test(preWarn62.body) }, szBeforeGo62, szAfterGo62, preClosed62, rvAfter62 }));
  } catch (e) { report('导出写盘与单独导出前置检查回归', false, String(e && e.stack || e)); }

  /* 63. 体检清单：生成可转发的 Word 表格清单 + 弹层复制清单 / 导出体检清单 */
  try {
    const ce = require('../../desktop/checklist-export.js');
    const JSZip63 = require('../../desktop/lib/jszip.min.js');
    const buf63 = await ce.buildChecklistDocx({
      projectName: '清单测试项目', generatedAt: '2026-12-18 10:00', mode: 'check',
      items: [
        { level: 'error', cat: '控制项', id: '4.1.1', title: '4.1.1 控制项待确认', detail: '尚未确认，面积<10 & 未填' },
        { level: 'warn', cat: '申报星级', id: '', title: '未选择项目自评等级', detail: '项目自评等级为空' }
      ]
    });
    const zip63 = await JSZip63.loadAsync(buf63);
    const xml63 = await zip63.file('word/document.xml').async('string');
    const names63 = Object.keys(zip63.files);
    const docOk63 = names63.indexOf('[Content_Types].xml') >= 0 && names63.indexOf('word/document.xml') >= 0 &&
      srcHas(xml63, "清单测试项目") && srcHas(xml63, "2026-12-18 10:00") && srcHas(xml63, "需处理") && srcHas(xml63, "提醒") &&
      srcHas(xml63, "4.1.1 控制项待确认") && srcHas(xml63, "面积&lt;10 &amp; 未填") && srcHas(xml63, "修改记录") &&
      srcHas(xml63, "w:orient=\"landscape\"");
    const xmlEmpty63 = ce.buildDocumentXml({ projectName: '空报告', mode: 'export', items: [] });
    const emptyOk63 = srcHas(xmlEmpty63, "未发现问题") && !srcHas(xmlEmpty63, "<w:tbl>");

    await run(`(function(){
      var T = window.__gbTest; T.docNew(); T.rvSetProj({ name: '清单导出测试项目' });
      document.getElementById('btnCheck').click(); return true;
    })()`);
    await new Promise(r => setTimeout(r, 220));
    const ui63 = await run(`(function(){
      var pre = document.getElementById('pre');
      return { open: pre && !pre.hidden,
        copy: (document.getElementById('preCopy') || {}).textContent || '',
        exp: (document.getElementById('preExport') || {}).textContent || '' };
    })()`);
    await run(`(function(){
      window.__copied63 = '';
      try { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); } catch (e) { }
      document.execCommand = function () {
        var ta = document.querySelector('textarea[readonly]');
        window.__copied63 = ta ? ta.value : '';
        return true;
      };
      document.getElementById('preCopy').click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 150));
    const copied63 = await run(`window.__copied63 || ''`);
    let cap63 = null;
    mocks.checklistExportMock = async (p) => { cap63 = p; return { ok: true, path: 'C:\\tmp\\清单导出测试项目-体检清单.docx', dir: 'C:\\tmp' }; };
    await run(`document.getElementById('preExport').click(); true`);
    await new Promise(r => setTimeout(r, 220));
    const done63 = await run(`(function(){
      var r = document.getElementById('expDone');
      return { open: !r.hidden, sum: document.getElementById('expDoneSum').textContent,
        body: document.getElementById('expDoneBody').textContent,
        hasBtn: !!r.querySelector('[data-exp-open]'),
        dirBtn: document.getElementById('expDoneDir').textContent,
        copyBtn: (document.getElementById('expDoneCopy') || {}).textContent || '' };
    })()`);
    const copyDone63 = await run(`(function(){
      window.__copiedPaths63 = '';
      document.execCommand = function () {
        var ta = document.querySelector('textarea[readonly]');
        window.__copiedPaths63 = ta ? ta.value : '';
        return true;
      };
      var b = document.getElementById('expDoneCopy');
      if (b) b.click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 150));
    const copiedPaths63 = await run(`window.__copiedPaths63 || ''`);
    const pre66 = await run(`(function(){ document.getElementById('expDoneClose').click(); document.getElementById('preX').click(); return true; })()`);
    mocks.checklistExportMock = null;
    const listOk63 = ui63 && ui63.open && ui63.copy === '复制清单' && ui63.exp === '导出体检清单' &&
      /绿色建筑自评估报告 · 全报告体检清单/.test(copied63) && /项目名称：清单导出测试项目/.test(copied63) &&
      /4\.1\.1 控制项待确认/.test(copied63) && /\[需处理\]/.test(copied63) &&
      cap63 && cap63.fileName === '清单导出测试项目-体检清单.docx' &&
      cap63.data && cap63.data.mode === 'check' && cap63.data.projectName === '清单导出测试项目' &&
      Array.isArray(cap63.data.items) && cap63.data.items.length > 0 &&
      cap63.data.items.some(function (x) { return x && x.id === '4.1.1' && x.title === '4.1.1 控制项待确认'; }) &&
      done63.open && /已导出 1 份/.test(done63.sum) && /清单导出测试项目-体检清单\.docx/.test(done63.body) &&
      done63.hasBtn && done63.dirBtn === '打开文件夹' &&
      done63.copyBtn === '复制导出路径' && copiedPaths63 === 'C:\\tmp\\清单导出测试项目-体检清单.docx';
    report('体检结果可导出：生成含项目/时间/等级/条文/说明/修改记录的 Word 清单，弹层可复制清单并导出 .docx',
      !!(docOk63 && emptyOk63 && listOk63),
      JSON.stringify({ docOk63, emptyOk63, ui63, copyLen: copied63.length, done63, payload: cap63 && { fileName: cap63.fileName, mode: cap63.data.mode, n: cap63.data.items.length } }));
  } catch (e) { report('体检清单导出回归', false, String(e && e.stack || e)); }

  /* 64. 导出数据构建异常统一兜底：自评估/专篇/审查/全部导出都不再点击后无提示 */
  try {
    let rv64 = 0;
    mocks.rvExportMock = async () => { rv64++; return { ok: true, path: 'C:\\tmp\\不该调用.docx', stats: {} }; };
    await run(`(function(){
      var T = window.__gbTest; T.docNew(); T.rvSetProj({ name: '异常导出测试', type: '公共建筑' });
      window.__errs64 = [];
      window.addEventListener('error', function (ev) {
        window.__errs64.push(String(ev.message || '') + ' @' + ev.lineno + ':' + ev.colno);
      });
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      T.szZ().areaAbove = '30000';
      T.rvSetProj({ level: '基本级', builder: { toString: function () { throw new Error('模拟字段异常'); } } });
      document.getElementById('btnReport').click();
      var it = document.querySelector('#exportMenu [data-export="review"]');
      if (it) it.click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 260));
    const err64 = await run(`(function(){ var t = document.getElementById('toast'); return { text: t.textContent, shown: t.classList.contains('show') }; })()`);
    const preOpen64 = await run(`!document.getElementById('pre').hidden`);
    const errs64 = await run(`window.__errs64 || []`);
    await run(`window.__gbTest.rvSetProj({ builder: '测试单位' }); window.__gbTest.docNew(); true`);
    mocks.rvExportMock = null;
    const appSrc64 = readAppSource();
    const wrappers64 = (srcMatch(appSrc64, /safeExportBuild\(/g) || []).length;
    const staticOk64 = wrappers64 >= 5 &&
      srcRe(appSrc64, /function doExportDocx[\s\S]{0,600}safeExportBuild/) &&
      srcRe(appSrc64, /function doExportShenzhen[\s\S]{0,600}safeExportBuild/) &&
      srcRe(appSrc64, /function doExportReview[\s\S]{0,600}safeExportBuild/) &&
      srcRe(appSrc64, /function exportShenzhen[\s\S]{0,400}safeExportPrecheck/) &&
      srcRe(appSrc64, /function exportReview[\s\S]{0,400}safeExportPrecheck/);
    const ok64 = rv64 === 0 && preOpen64 === false && errs64 && errs64.length === 0 && err64 && err64.shown &&
      /生成审查报告数据失败：模拟字段异常/.test(err64.text) && /请检查当前项目数据/.test(err64.text) && staticOk64;
    report('导出数据构建异常兜底：异常结构抛错时显示明确失败提示、不继续调用导出，四条导出路径统一纳入',
      ok64, JSON.stringify({ rv64, preOpen64, err64, errs64, wrappers64, staticOk64 }));
  } catch (e) { report('导出数据构建异常兜底回归', false, String(e && e.stack || e)); }

  /* 65. 空白 ?fresh=1 窗口不继承上次 .gbr 路径；Word 导出未填得分不补 0、待确认控制项可正确回读 */
  try {
    let savedPath65 = 'unset';
    mocks.saveProjectMock = async (payload) => { savedPath65 = payload && payload.path; return { ok: true, path: 'C:\\tmp\\另存新报告.gbr' }; };
    const w65 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-65' }
    });
    await w65.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 650));
    await w65.webContents.executeJavaScript(`(function(){
      localStorage.setItem('gbrpt_last', 'C:\\\\tmp\\\\上次项目.gbr');
      localStorage.removeItem('gbrpt_docs_v1');
      localStorage.removeItem('gbrpt_gb50378_2024_v1');
      return true;
    })()`, true);
    await w65.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1', fresh: '1' } });
    await new Promise(r => setTimeout(r, 750));
    const run65 = code => w65.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const fresh65 = await run65(`(function(){
      var d = window.__gbTest.docList()[0] || {};
      var e = document.getElementById('saveTag');
      window.__gbTest.docSave(false);
      return { file: d.file || '', tag: e ? e.textContent : '' };
    })()`);
    await new Promise(r => setTimeout(r, 400));
    const freshAfter65 = await run65(`(function(){
      var d = window.__gbTest.docList()[0] || {};
      var e = document.getElementById('saveTag');
      return { file: d.file || '', tag: e ? e.textContent : '' };
    })()`);
    mocks.saveProjectMock = null;

    const fills65 = await run65(`(function(){
      var T = window.__gbTest;
      T.docNew();
      window.__gbSt('4.1.1').v = '';
      window.__gbSt('4.1.2').v = 'n';
      window.__gbSt('4.1.3').v = 'y';
      var s725 = window.__gbSt('7.2.5'); s725.s = ['', '5', '']; s725.q = ''; s725.ql = 's';
      var s724 = window.__gbSt('7.2.4'); s724.s = []; s724.s[0] = '6'; s724.q = ''; s724.ql = 's';
      var s529 = window.__gbSt('5.2.9'); s529.s = []; s529.s[7] = '10'; s529.q = ''; s529.ql = 's';
      var s528 = window.__gbSt('5.2.8'); s528.s = []; s528.q = ''; s528.ql = 's';
      var s715 = window.__gbSt('7.2.15'); s715.s = []; s715.q = ''; s715.ql = 's';
      return window.__gbFills();
    })()`);
    const out65 = path.join(PROFILE, 'roundtrip-65.docx');
    if (!Array.isArray(fills65)) throw new Error('__gbFills 返回异常：' + JSON.stringify(fills65).slice(0, 400));
    const eng65 = require('../../desktop/docx-engine.js');
    const fill65 = await eng65.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills65, out65);
    const JSZip65 = require('../../desktop/lib/jszip.min.js');
    const zip65 = await JSZip65.loadAsync(fs.readFileSync(out65));
    const xml65 = await zip65.file('word/document.xml').async('string');
    const xml65b64 = Buffer.from(xml65, 'utf8').toString('base64');
    const parsed65 = await run65(`(function(){
      var b = atob(${JSON.stringify(xml65b64)});
      var u = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      var p = window.__gbImportReport(new TextDecoder('utf-8').decode(u));
      function gap(a, i){ return a[i] == null; }
      return {
        ctl411: p.c['4.1.1'].v, ctl412: p.c['4.1.2'].v, ctl413: p.c['4.1.3'].v,
        s725_1: p.c['7.2.5'].s[1], s725_0: gap(p.c['7.2.5'].s, 0), s725_2: gap(p.c['7.2.5'].s, 2),
        s724_0: p.c['7.2.4'].s[0], s724_6: gap(p.c['7.2.4'].s, 6),
        s529_7: p.c['5.2.9'].s[7], s529_0: gap(p.c['5.2.9'].s, 0), s529_11: gap(p.c['5.2.9'].s, 11),
        s528Empty: (p.c['5.2.8'].s || []).every(function(v){ return v == null; }),
        s715Empty: (p.c['7.2.15'].s || []).every(function(v){ return v == null; }),
        zeroTexts: window.__gbFills().filter(function(x){ return x.t === 'text' && x.v === '0'; }).length
      };
    })()`);
    await run65(`window.__gbTest.docNew(); true`);
    w65.destroy();
    const ok65a = !!(fresh65 && fresh65.file === '' && fresh65.tag === '临时窗口·关闭即丢' &&
      freshAfter65 && /另存新报告\.gbr$/.test(freshAfter65.file) && freshAfter65.tag === '已保存到项目文件' &&
      savedPath65 === null);
    const ok65b = !!(fill65 && fill65.filled > 0 && parsed65 &&
      parsed65.ctl411 === '' && parsed65.ctl412 === 'n' && parsed65.ctl413 === 'y' &&
      parsed65.s725_1 === 5 && parsed65.s725_0 === true && parsed65.s725_2 === true &&
      parsed65.s724_0 === 6 && parsed65.s724_6 === true &&
      parsed65.s529_7 === 10 && parsed65.s529_0 === true && parsed65.s529_11 === true &&
      parsed65.s528Empty === true && parsed65.s715Empty === true);
    report('空白 ?fresh=1 窗口不继承上次 .gbr 路径（Ctrl+S 走另存为新文件）',
      ok65a, JSON.stringify({ fresh65, freshAfter65, savedPath65 }));
    report('Word 往返：未填得分保持空白不再回读成 0，待确认控制项保持待确认、达标/不达标正确还原',
      ok65b, JSON.stringify({ skipped: fill65 && fill65.skipped, parsed65 }));
    report('7.1.2 导出按原模板：不再包含程序追加的「SCOP 设计值 / SCOP 限值」段落',
      !!(xml65.indexOf('SCOP 设计值') < 0 && xml65.indexOf('SCOP 限值') < 0 && !(fill65 && fill65.missPara && fill65.missPara.length)),
      JSON.stringify({ missPara: fill65 && fill65.missPara, hasScop: xml65.indexOf('SCOP 设计值') >= 0 }));
  } catch (e) { report('空白窗口路径隔离与 Word 导出回读回归', false, String(e && e.stack || e)); }

  /* 66. 未保存判定补全控制项达标/证明材料；深圳专篇 5.2.1 房间列与 PM2.5 单位；三个引擎过滤非法 XML 字符 */
  try {
    const st66 = await run(`(function(){
      var T = window.__gbTest;
      function mk(c) { return { project: { type: '住宅建筑' }, c: c, tech: {}, file: '' }; }
      return {
        empty: T.stateTouched(mk({ '4.1.1': { v: '', ev: {}, att: [], mt: {} } })),
        ctlY: T.stateTouched(mk({ '4.1.1': { v: 'y' } })),
        ctlN: T.stateTouched(mk({ '4.1.1': { v: 'n' } })),
        mt: T.stateTouched(mk({ '4.1.1': { v: '', mt: { 0: true } } })),
        mtArr: T.stateTouched(mk({ '4.1.1': { v: '', mt: [true] } }))
      };
    })()`);
    const stOk66 = !!(st66 && st66.empty === false && st66.ctlY === true && st66.ctlN === true &&
      st66.mt === true && st66.mtArr === true);

    const szEng66 = require('../../desktop/shenzhen-engine.js');
    const rvEng66 = require('../../desktop/review-engine.js');
    const tplEng66 = require('../../desktop/template-engine.js');
    const JSZip66 = require('../../desktop/lib/jszip.min.js');
    const badRe66 = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/;
    const dirty66 = 'A\u000BB\u000CC\u0000D&<>"E\rF';
    const expected66 = 'ABCD&amp;&lt;&gt;&quot;EF';
    const esc66 = [szEng66._test.escXml, rvEng66._test.escXml, tplEng66._internals.escXml].map(function (fn) { return fn(dirty66); });
    const escOk66 = esc66.every(function (x) { return x === expected66 && !badRe66.test(x); });

    const z66 = new JSZip66();
    z66.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t xml:space="preserve">{{项目名称}}</w:t></w:r></w:p></w:body></w:document>');
    const tpl66 = await z66.generateAsync({ type: 'nodebuffer' });
    const fr66 = await tplEng66.fillBuffer(tpl66, 'self', { project: { name: dirty66 }, summary: {}, clauses: {} });
    const xml66 = await (await JSZip66.loadAsync(fr66.buf)).file('word/document.xml').async('string');
    const tplOut66 = !badRe66.test(xml66) && xml66.indexOf(expected66) >= 0;

    const rvTpl66 = fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'green-review-report.docx'));
    const rvRes66 = await rvEng66.fillBuffer(rvTpl66, {
      cover: { name: dirty66, builder: '建设\u000B单位', partners: '设计\n咨询', reviewUnit: '审图', star: 2 },
      project: { name: dirty66 }, summary: { q: 80, base: 400, bonus: 0, finalStar: 2 },
      chapters: {}, scores: {}, clauses: {}, effectImage: ''
    });
    const rvXml66 = await (await JSZip66.loadAsync(rvRes66.buf)).file('word/document.xml').async('string');
    const rvOut66 = !badRe66.test(rvXml66) && rvXml66.indexOf('ABCD') >= 0;

    const szData66 = {
      project: {}, basic: {}, summary: { q: 0, finalStar: 0, allCtl: true, ctlN: 0, ctlPending: 0 }, hasData: true,
      chapters: {}, scores: {}, clauses: { '4.1.1': { measure: '场地\u000B安全\u000C措施', materials: [] } },
      basicMeasures: {}, pollutantRow: []
    };
    const szTpl66 = fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'shenzhen-zhuangpian.docx'));
    const szRes66 = await szEng66.fillBuffer(szTpl66, szData66);
    const szXml66 = await (await JSZip66.loadAsync(szRes66.buf)).file('word/document.xml').async('string');
    const szOut66 = !badRe66.test(szXml66) && szXml66.indexOf('场地安全措施') >= 0;
    const zSz66 = await JSZip66.loadAsync(szTpl66);
    const szSetTpl66 = await zSz66.file('word/settings.xml').async('string');
    zSz66.file('word/settings.xml', szSetTpl66.replace(/(<w:settings\b[^>]*>)/, '$1<w:trackRevisions w:val="1"/>'));
    const szResRev66 = await szEng66.fillBuffer(await zSz66.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }), szData66);
    const szSetOut66 = await (await JSZip66.loadAsync(szResRev66.buf)).file('word/settings.xml').async('string');
    const szNoRev66 = !srcHas(szSetTpl66, "trackRevisions") && !srcHas(szSetOut66, "trackRevisions");

    report('未保存判定覆盖控制项达标与证明材料；三个导出引擎剔除非法 XML 控制字符并转义双引号，含脏字符导出不再生成损坏 docx；专篇导出关闭修订模式',
      !!(stOk66 && escOk66 && tplOut66 && rvOut66 && szOut66 && szNoRev66),
      JSON.stringify({ st66, esc66, tplOut66, rvOut66, szOut66, szNoRev66 }));
  } catch (e) { report('未保存判定/XML 转义补充回归', false, String(e && e.stack || e)); }

  /* 67. 切换建筑类型后旧类型分数不污染当前图表与 30% 门槛；5.2.8 住宅模式下章节下拉可选公建 4/8 分档 */
  try {
    const fix67 = await run(`(async function(){
      try {
        var T = window.__gbTest;
        function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
        async function go(h){ location.hash = h; await sleep(220); }
        function change(el, val){ el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); }
        T.docNew(); T.rvSetProj({ type: '住宅建筑' });
        var s721 = window.__gbSt('7.2.1');
        s721.s = []; s721.s[1] = '20'; s721.q = ''; s721.ql = 's';
        s721.ev = s721.ev || {}; s721.ev['pc_7.2.1_climate_0'] = true;
        T.rvSetProj({ type: '公共建筑' });
        location.hash = '#/'; await sleep(120);
        await go('#/c/7');
        var selP = document.querySelector('#view .row-sel[data-cl="7.2.1"]');
        var totP = document.querySelector('#view tr.total');
        var sw = {
          raw: T.clauseRaw('7.2.1'),
          chHas: T.chHas('7'),
          val: selP ? selP.value : null,
          cls: selP ? selP.className : null,
          totCls: totP ? totP.className : null,
          totTxt: totP ? totP.textContent : ''
        };
        /* 切回住宅：旧住宅分仍在，应恢复自动显示 20 */
        T.rvSetProj({ type: '住宅建筑' });
        location.hash = '#/'; await sleep(120);
        await go('#/c/7');
        var selR = document.querySelector('#view .row-sel[data-cl="7.2.1"]');
        var back = {
          raw: T.clauseRaw('7.2.1'),
          chHas: T.chHas('7'),
          val: selR ? selR.value : null,
          cls: selR ? selR.className : null,
          keep: s721.s[1]
        };
        /* 5.2.8：住宅模式下填公建 4 分，章节下拉应有 0/4/8/12 且可手选 8 */
        T.docNew(); T.rvSetProj({ type: '住宅建筑' });
        var s528 = window.__gbSt('5.2.8');
        s528.s = []; s528.s[1] = '4'; s528.q = ''; s528.ql = 's';
        await go('#/c/5');
        var sel528 = document.querySelector('#view .row-sel[data-cl="5.2.8"]');
        var set528 = T.clauseScoreSet('5.2.8');
        var o528a = {
          set: set528,
          raw: T.clauseRaw('5.2.8'),
          val: sel528 ? sel528.value : null,
          opts: sel528 ? Array.prototype.map.call(sel528.options, function(o){ return o.value; }).join(',') : ''
        };
        if (sel528) change(sel528, '8');
        await sleep(80);
        var o528b = { score: T.clauseScore('5.2.8'), raw: T.clauseRaw('5.2.8'), q: String(s528.q), ql: s528.ql };
        return { sw: sw, back: back, a: o528a, b: o528b };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const okSw67 = !!(fix67 && !fix67.__err &&
      fix67.sw.raw === 0 && fix67.sw.chHas === false && fix67.sw.val === '' &&
      fix67.sw.cls.indexOf('auto') < 0 && fix67.sw.totCls.indexOf('tot-low') < 0 &&
      fix67.sw.totTxt.indexOf('低于满分 30%') < 0 &&
      fix67.back.raw === 20 && fix67.back.chHas === true && fix67.back.val === '20' &&
      /auto/.test(fix67.back.cls) && fix67.back.keep === '20');
    const ok52867 = !!(fix67 && !fix67.__err &&
      fix67.a.set.join(',') === '0,4,8,12' && fix67.a.raw === 4 && fix67.a.val === '4' &&
      fix67.a.opts === ',0,4,8,12' && fix67.b.score === 8 && fix67.b.raw === 4 &&
      fix67.b.q === '8' && fix67.b.ql === 'q');
    report('切换建筑类型后旧类型分数不显示为 0 分自动、不误触整章 30% 标红；切回后旧数据保留',
      okSw67, JSON.stringify(fix67));
    report('5.2.8 住宅模式章节下拉保留公建 4/8 分档，可手选并计分',
      ok52867, JSON.stringify(fix67));
  } catch (e) { report('建筑类型切换旧分污染与 5.2.8 下拉档位回归', false, String(e && e.stack || e)); }

  /* 68. rules.js 解析/计分修复回归：fillEmpty 计数、7.2.8 负节能率、6.2.3 标准段误判、PKPM 超标/0 值、5.2.8 多文件低分清除 */
  try {
    const fix68 = await run(`(async function(){
      try {
        var T = window.__gbTest, out = {};
        function hasKey(ev, pred) { return Object.keys(ev || {}).some(pred); }
        function hasVal(ev, val) { return hasKey(ev, function(k){ return String(ev[k]) === String(val); }); }

        T.docNew();
        var r529cnt = window.__gbApplyClauseImport('5.2.9', '自然通风或复合通风工况下，运行时间为4小时，时间比例为50%，得4分', 'c529.txt', { kind:'txt' }, { replace:false, fillEmpty:true, quiet:true });
        out.cnt = { n: r529cnt && r529cnt.n, lastN: (T.lastImp() || {}).n };

        T.docNew();
        window.__gbApplyClauseImport('7.2.8', '第 1 页\\n1 栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 −5.0 %', 'neg728.txt', { kind:'txt' }, { quiet:true });
        var s728 = window.__gbSt('7.2.8');
        out.neg728 = { rate: T.evGet('7.2.8','t2_3_3_1'), main: T.evGet('7.2.8','m1_0'), s0: String((s728.s||[])[0]||''), q: String(s728.q||''), ql: s728.ql||'' };

        T.docNew();
        var s623 = window.__gbSt('6.2.3');
        s623.ev = s623.ev || {}; s623.s = ['', '', '10']; s623.q = 'q'; s623.ql = 'q';
        var txt623 = '2.评价标准\\n满足下列要求之一得10分：第1项 兼容2种功能；第2项 提供公共活动空间；第3项 充电桩10%；第4项 社会公共停车场；第5项 场地不封闭。\\n项目概况\\n本项目为住宅建筑，周边有小学距离300m。\\n结论：满足4项，得5分';
        window.__gbApplyClauseImport('6.2.3', txt623, 'r623.txt', { kind:'txt' }, { replace:true, quiet:true });
        out.c623 = { s0:String((s623.s||[])[0]||''), s2:String((s623.s||[])[2]||''), mc0:T.evGet('6.2.3','mc0_0'), mc9:T.evGet('6.2.3','mc9_0'), q:String(s623.q||''), ql:s623.ql||'' };

        T.docNew();
        var s623n = window.__gbSt('6.2.3');
        s623n.ev = { m2_0:'300', mc0_0:'√' }; s623n.s = ['', '', '5']; s623n.q = '5'; s623n.ql = 'q';
        window.__gbApplyClauseImport('6.2.3', '建筑类型 公共建筑\\n本文件为节能计算稿，与配套设施无关。结论：满足第1项，得5分。', 'no623.txt', { kind:'txt' }, { replace:false, fillEmpty:true, quiet:true });
        out.c623none = { s0:String((s623n.s||[])[0]||''), s2:String((s623n.s||[])[2]||''), q:String(s623n.q||''), ql:s623n.ql||'', mc0:T.evGet('6.2.3','mc0_0'), mc9:T.evGet('6.2.3','mc9_0') };

        T.docNew();
        var s623ai = window.__gbSt('6.2.3');
        s623ai.ev = {}; s623ai.s = ['5']; s623ai.q = '5'; s623ai.ql = 'q';
        var p623 = T.aiApplyProbe({ clause:'6.2.3', fields:{}, tables:[{ rows:[{ '功能或类型':'会议设施', '数量':1 }] }] });
        out.c623ai = { s0:String((s623ai.s||[])[0]||''), q:String(s623ai.q||''), ql:s623ai.ql||'', mc0:T.evGet('6.2.3','mc0_0'), mc9:T.evGet('6.2.3','mc9_0'), n:p623 && p623.res && p623.res.n };

        T.docNew();
        var pk = 'PKPM预评估分析报告 131.50.09000（限值0.00000（限值0.00000（限值≤0.60 满足 RM02005普通教室 0.00000（限值0.00000（限值0.00000（限值≤0.60 满足 RM02006教室';
        window.__gbApplyClauseImport('5.1.1', pk, 'pk.txt', { kind:'txt' }, { quiet:true });
        var e511 = (window.__gbSt('5.1.1').ev || {});
        out.pk1 = { has009: hasVal(e511,'0.09'), hasZero: hasVal(e511,'0'), over: hasVal(e511,'是'), ok: hasVal(e511,'否'), oldOver: hasVal(e511,'超标'), oldOk: hasVal(e511,'未超标'), room: hasKey(e511,function(k){ return String(e511[k]).indexOf('RM02005')>=0; }) };

        T.docNew();
        var pkpm = 'PKPM预评估分析报告 普通教室 131.56 0.00（限值≤25.00) 60.00（限值≤50.00) 满足 RM02005';
        window.__gbApplyClauseImport('5.2.1', pkpm, 'pkpm.txt', { kind:'txt' }, { quiet:true });
        var e521 = (window.__gbSt('5.2.1').ev || {});
        out.pkpm = { zero: hasVal(e521,'0.00'), over: hasVal(e521,'60.00'), bad: hasVal(e521,'是'), oldBad: hasVal(e521,'超标'), oldOk: hasVal(e521,'未超标') };

        T.docNew();
        var pkok = 'PKPM预评估分析报告 普通教室 9.98（限值≤25.00) 16.01（限值≤50.00) 满足 RM01002 托小班 11.14（限值≤25.00) 17.88（限值≤50.00) 满足 3楼';
        window.__gbApplyClauseImport('5.2.1', pkok, 'pkok.txt', { kind:'txt' }, { quiet:true });
        var e521ok = (window.__gbSt('5.2.1').ev || {});
        out.pkok = { ok: hasVal(e521ok,'否'), oldOk: hasVal(e521ok,'未超标'), isVal: hasVal(e521ok,'是') };

        T.docNew();
        T.aiApplyProbe({ clause:'5.1.1', rooms:[
          { name:'普通教室', ammonia:0.1, formaldehyde:0.05, benzene:0.02, tvoc:0.2, radon:100 },
          { name:'超标房间', ammonia:0.5, formaldehyde:0.2, benzene:0.05, tvoc:0.8, radon:500 }
        ] });
        var e511ai = (window.__gbSt('5.1.1').ev || {});
        out.ai511 = { ok: hasVal(e511ai,'否'), bad: hasVal(e511ai,'是'), oldOk: hasVal(e511ai,'未超标'), oldBad: hasVal(e511ai,'超标') };

        T.docNew();
        var f1 = '住宅建筑主要功能空间采光\\n分析区域 达标面积 总面积 达标比例\\n房间1 600 1000 60';
        var f2 = '住宅建筑主要功能空间采光\\n分析区域 达标面积 总面积 达标比例\\n房间2 100 1000 10';
        window.__gbApplyClauseImport('5.2.8', f1, 'd1.txt', { kind:'txt' }, { replace:true, quiet:true });
        var s528a = window.__gbSt('5.2.8'), scoreA = String((s528a.s||[])[0]||'');
        window.__gbApplyClauseImport('5.2.8', f2, 'd2.txt', { kind:'txt' }, { replace:false, quiet:true });
        var s528b = window.__gbSt('5.2.8');
        out.d528 = { scoreA: scoreA, scoreB: String((s528b.s||[])[0]||''), q: String(s528b.q||''), ql: s528b.ql||'',
          totA1: T.evGet('5.2.8','t1_4_2_1'), totA2: T.evGet('5.2.8','t1_4_3_1'), totP: T.evGet('5.2.8','t1_4_4_1') };

        /* 自动得分只按识别到有实际内容的数据重算；只识别到一款或无实际数值时保留另一款/原得分 */
        T.docNew();
        var s621p = window.__gbSt('6.2.1');
        s621p.ev = { m1_0:'450', m2_0:'900', m4_0:'3' }; s621p.s = ['2','','9']; s621p.q = 'q'; s621p.ql = 'q';
        window.__gbApplyClauseImport('6.2.1', '公交站统计表\\n市民中心站 300 已建', 'p621.txt', { kind:'txt' }, { replace:false, fillEmpty:true, quiet:true });
        out.c621part = { s0:String((s621p.s||[])[0]||''), s2:String((s621p.s||[])[2]||''), m4:T.evGet('6.2.1','m4_0'), q:String(s621p.q||''), ql:s621p.ql||'' };

        T.docNew();
        var s624p = window.__gbSt('6.2.4');
        s624p.ev = {}; s624p.s = ['5','2']; s624p.q = 'q'; s624p.ql = 'q';
        window.__gbApplyClauseImport('6.2.4', '城市公共开敞空间 步行距离 280 m', 'p624.txt', { kind:'txt' }, { replace:false, quiet:true });
        out.c624part = { s0:String((s624p.s||[])[0]||''), s1:String((s624p.s||[])[1]||''), q:String(s624p.q||''), ql:s624p.ql||'' };

        T.docNew();
        var s624c = window.__gbSt('6.2.4');
        s624c.ev = {}; s624c.s = ['8','7']; s624c.q = 'q'; s624c.ql = 'q';
        window.__gbApplyClauseImport('6.2.4', '6.2.4 得 3 分', 'c624.txt', { kind:'txt' }, { replace:false, quiet:true });
        out.c624concl = { s0:String((s624c.s||[])[0]||''), s1:String((s624c.s||[])[1]||''), q:String(s624c.q||''), ql:s624c.ql||'' };

        T.docNew();
        var s724h = window.__gbSt('7.2.4');
        s724h.ev = {}; s724h.s = ['10']; s724h.q = ''; s724h.ql = 's';
        T.rules724('夏热冬暖\\n屋面传热系数K 0.35\\n参照建筑\\n屋面传热系数K 0.40', { replace:true, col:5 });
        out.h724keep = { score:String((s724h.s||[])[0]||''), q:String(s724h.q||''), ql:s724h.ql||'' };

        T.docNew();
        var s724ai = window.__gbSt('7.2.4');
        s724ai.ev = {}; s724ai.s = ['10']; s724ai.ai724Score1 = '10'; s724ai.q = ''; s724ai.ql = 's';
        await T.aiApplyProbe({ clause:'7.2.4', tables:[{ rows:[{'热工参数':'屋面传热系数K','类型':'Ⅰ','参评建筑':0.35,'参照建筑':0.40}] }] }, null, '夏热冬暖');
        out.h724aiKeep = { score:String((s724ai.s||[])[0]||''), q:String(s724ai.q||''), ql:s724ai.ql||'' };
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok68 = !!(fix68 && !fix68.__err &&
      fix68.cnt && fix68.cnt.n > 0 && fix68.cnt.lastN > 0 &&
      fix68.neg728 && fix68.neg728.rate === '-5' && fix68.neg728.main === '-5' && fix68.neg728.s0 === '0' && fix68.neg728.q === '' && fix68.neg728.ql === 's' &&
      fix68.c623 && fix68.c623.s0 === '5' && fix68.c623.s2 === '' && fix68.c623.mc0 === '√' && !fix68.c623.mc9 && fix68.c623.q === '' && fix68.c623.ql === 's' &&
      fix68.c623none && fix68.c623none.s0 === '' && fix68.c623none.s2 === '5' && fix68.c623none.q === '5' && fix68.c623none.ql === 'q' && fix68.c623none.mc0 === '√' && !fix68.c623none.mc9 &&
      fix68.c623ai && fix68.c623ai.s0 === '5' && fix68.c623ai.q === '5' && fix68.c623ai.ql === 'q' && !fix68.c623ai.mc0 && !fix68.c623ai.mc9 &&
      fix68.pk1 && fix68.pk1.has009 && fix68.pk1.hasZero && fix68.pk1.over && fix68.pk1.ok && !fix68.pk1.oldOver && !fix68.pk1.oldOk && fix68.pk1.room &&
      fix68.pkpm && fix68.pkpm.zero && fix68.pkpm.over && fix68.pkpm.bad && !fix68.pkpm.oldBad && !fix68.pkpm.oldOk &&
      fix68.pkok && fix68.pkok.ok && !fix68.pkok.oldOk && !fix68.pkok.isVal &&
      fix68.ai511 && fix68.ai511.ok && fix68.ai511.bad && !fix68.ai511.oldOk && !fix68.ai511.oldBad &&
      fix68.d528 && fix68.d528.scoreA === '12' && fix68.d528.scoreB === '' && fix68.d528.q === '' && fix68.d528.ql === 's' &&
      fix68.d528.totA1 === '700' && fix68.d528.totA2 === '2000' && fix68.d528.totP === '35%' &&
      fix68.c621part && fix68.c621part.s0 === '4' && fix68.c621part.s2 === '9' && fix68.c621part.m4 === '3' && fix68.c621part.q === '' && fix68.c621part.ql === 's' &&
      fix68.c624part && fix68.c624part.s0 === '3' && fix68.c624part.s1 === '2' && fix68.c624part.q === '' && fix68.c624part.ql === 's' &&
      fix68.c624concl && fix68.c624concl.s0 === '3' && fix68.c624concl.s1 === '7' && fix68.c624concl.q === '' && fix68.c624concl.ql === 's' &&
      fix68.h724keep && fix68.h724keep.score === '10' && fix68.h724keep.q === '' && fix68.h724keep.ql === 's' &&
      fix68.h724aiKeep && fix68.h724aiKeep.score === '10' && fix68.h724aiKeep.q === '' && fix68.h724aiKeep.ql === 's');
    report('rules.js 修复：fillEmpty 直写计数、7.2.8 负节能率、6.2.3 住宅不误判公建、PKPM 是否超标列按「是/否」入表、5.2.8 合并低分清除',
      ok68, JSON.stringify(fix68));
  } catch (e) { report('rules.js 解析/计分修复回归（一）', false, String(e && e.stack || e)); }

  /* 69. 7.1.2 两张设备表都读取、制热量不误当制冷量、单位大小写兼容 */
  try {
    const fix69 = await run(`(function(){
      try {
        var T = window.__gbTest, out = {};
        T.docNew();
        var txtA = '建筑气候区：夏热冬暖\\n设备表1\\n设备编号\\t设备类型\\t台数\\t额定制冷量\\t额定制热量\\t性能系数\\t限值\\nL-1\\t水冷螺杆式冷水机组\\t1\\t1200Kw\\t1450kw\\t6.10\\t\\n设备表2 多联机\\n设备编号\\t设备型号\\t台数\\t制冷量\\t制热量\\tAPF\\t限值\\nL-2\\t变频多联机室外机\\t2\\t100Kw\\t\\t4.5\\t';
        window.__gbApplyClauseImport('7.1.2', txtA, 'h712a.txt', { kind:'txt' }, { quiet:true });
        out.tab = { t15cool: T.evGet('7.1.2','t15_1_3_1'), t15heat: T.evGet('7.1.2','t15_1_4_1'), t17cool: T.evGet('7.1.2','t17_1_3_1'), t17name: T.evGet('7.1.2','t17_1_1_1'),
                    t15p5: T.evGet('7.1.2','t15_1_5_1'), t15p6: T.evGet('7.1.2','t15_1_6_1'), t17p5: T.evGet('7.1.2','t17_1_5_1'), t17p6: T.evGet('7.1.2','t17_1_6_1') };

        T.docNew();
        var txtB = '建筑气候区 夏热冬暖\\n多联机室外机 台2\\n制冷量 120Kw 制热量 140Kw APF=4.5\\n热泵机组\\n制热量 Q=85Kw';
        window.__gbApplyClauseImport('7.1.2', txtB, 'h712b.txt', { kind:'txt' }, { quiet:true });
        out.mach = { t17cool: T.evGet('7.1.2','t17_1_3_1'), t17heat: T.evGet('7.1.2','t17_1_4_1'), t15heat: T.evGet('7.1.2','t15_1_4_1'),
                     t17p5: T.evGet('7.1.2','t17_1_5_1'), t17p6: T.evGet('7.1.2','t17_1_6_1') };
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok69 = !!(fix69 && !fix69.__err &&
      fix69.tab && fix69.tab.t15cool === '1200' && fix69.tab.t15heat === '1450' && fix69.tab.t17cool === '100' && /多联机/.test(fix69.tab.t17name || '') &&
      (fix69.tab.t15p5 || '') === '' && (fix69.tab.t15p6 || '') === '' && (fix69.tab.t17p5 || '') === '' && (fix69.tab.t17p6 || '') === '' &&
      fix69.mach && fix69.mach.t17cool === '120' && fix69.mach.t17heat === '140' && fix69.mach.t15heat === '85' &&
      (fix69.mach.t17p5 || '') === '' && (fix69.mach.t17p6 || '') === '');
    report('7.1.2 修复：第二张设备表、制热量与制冷量区分、Kw 大小写兼容、仅制热行保留、性能系数列不识别不填', ok69, JSON.stringify(fix69));
  } catch (e) { report('7.1.2 设备表解析修复回归', false, String(e && e.stack || e)); }

  /* 69b. 7.1.2 只识别 SCOP 与设备基础参数：性能系数列不填，SCOP 限值按 GB 50189-2015 表 4.2.12 且多类型按冷量加权 */
  try {
    const fix69b = await run(`(function(){
      try {
        var T = window.__gbTest, out = {};
        T.docNew();
        var txt = '建筑气候区：夏热冬暖\\n电冷源综合制冷性能系数（SCOP）设计值：4.6\\n设备编号\\t设备类型\\t台数\\t制冷量\\t制热量\\t部分负荷性能系数\\nCH-1\\t水冷螺杆式冷水机组\\t1\\t600\\t650\\t7.2\\nCH-2\\t水冷离心式冷水机组\\t1\\t1400\\t1900\\t7.9';
        window.__gbApplyClauseImport('7.1.2', txt, 'h712c.txt', { kind:'txt' }, { quiet:true });
        out.w = { perf1:T.evGet('7.1.2','t15_1_5_1'), lim1:T.evGet('7.1.2','t15_1_6_1'), perf2:T.evGet('7.1.2','t15_2_5_1'), lim2:T.evGet('7.1.2','t15_2_6_1'),
                  cool1:T.evGet('7.1.2','t15_1_3_1'), cool2:T.evGet('7.1.2','t15_2_3_1'), scop:T.evGet('7.1.2','m22_1'), scopD:T.evGet('7.1.2','m22_0') };

        T.docNew();
        var txt2 = '建筑气候区：夏热冬暖\\n设备编号\\t设备类型\\t台数\\t制冷量\\t制热量\\t部分负荷性能系数\\nCH-3\\t变频水冷离心式冷水机组\\t1\\t1800\\t1900\\t7.9';
        window.__gbApplyClauseImport('7.1.2', txt2, 'h712d.txt', { kind:'txt' }, { quiet:true });
        out.inv = { perf:T.evGet('7.1.2','t15_1_5_1'), lim:T.evGet('7.1.2','t15_1_6_1'), scop:T.evGet('7.1.2','m22_1') };

        T.docNew();
        var txt3 = '建筑气候区：夏热冬暖\\nSCOP 不应低于限值 4.5 \\n设备编号\\t设备类型\\t台数\\t制冷量\\t制热量\\t部分负荷性能系数\\nCH-4\\t水冷螺杆式冷水机组\\t1\\t600\\t650\\t7.2';
        window.__gbApplyClauseImport('7.1.2', txt3, 'h712e.txt', { kind:'txt' }, { quiet:true });
        out.noPick = { perf:T.evGet('7.1.2','t15_1_5_1'), lim:T.evGet('7.1.2','t15_1_6_1'), scopD:T.evGet('7.1.2','m22_0'), scop:T.evGet('7.1.2','m22_1') };
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok69b = !!(fix69b && !fix69b.__err && fix69b.w && fix69b.inv && fix69b.noPick &&
      fix69b.w.cool1 === '600' && fix69b.w.cool2 === '1400' &&
      (fix69b.w.perf1 || '') === '' && (fix69b.w.lim1 || '') === '' && (fix69b.w.perf2 || '') === '' && (fix69b.w.lim2 || '') === '' &&
      fix69b.w.scop === '4.41' && fix69b.w.scopD === '4.6' &&
      (fix69b.inv.perf || '') === '' && (fix69b.inv.lim || '') === '' && fix69b.inv.scop !== '' &&
      (fix69b.noPick.perf || '') === '' && (fix69b.noPick.lim || '') === '' && (fix69b.noPick.scopD || '') === '' && fix69b.noPick.scop === '4.2');
    report('7.1.2 只识别 SCOP：设备表只填基础参数不填性能系数列，SCOP 按 GB 50189-2015 表4.2.12 分档并按名义制冷量加权，SCOP 设计值不误取规范限值句',
      ok69b, JSON.stringify(fix69b));
  } catch (e) { report('7.1.2 SCOP 识别回归', false, String(e && e.stack || e)); }

  /* 70. 5.2.11 逐时平均优先与旧分清空；5.2.9 零运行时间无 NaN；照度查表顺序与纠偏去重；清空/覆盖旧状态 */
  try {
    const fix70 = await run(`(function(){
      try {
        var T = window.__gbTest, out = {};
        function findRow(st, pre, nameCol, nameVal) {
          var ev = st.ev || {}, keys = Object.keys(ev), re = new RegExp('^' + pre + '_(\\\\d+)_' + nameCol + '_1$');
          for (var i = 0; i < keys.length; i++) { var m = keys[i].match(re); if (m && String(ev[keys[i]]).trim() === nameVal) return m[1]; }
          return '';
        }

        T.docNew();
        var s5211 = window.__gbSt('5.2.11');
        s5211.ev = s5211.ev || {}; s5211.ev.m2_1 = '50'; s5211.s = ['9']; s5211.q = ''; s5211.ql = 's';
        var txt5211 = '有阳光直射的外窗和幕墙透明部分面积 100 ㎡，其中可控遮阳措施面积 50 ㎡，可调节遮阳面积比例 50%。\\n大暑日逐时可调节遮阳面积比例计算表\\n09:00 100 10 10% 1.0 10%\\n10:00 100 10 10% 1.0 10%';
        window.__gbApplyClauseImport('5.2.11', txt5211, 'sh11.txt', { kind:'txt' }, { replace:true, quiet:true });
        var st11 = window.__gbSt('5.2.11');
        out.t5211 = { pct: T.evGet('5.2.11','m2_1'), sEmpty: (st11.s || []).slice(0,4).every(function(v){ return !v; }), q:String(st11.q||''), ql:st11.ql||'' };

        T.docNew();
        window.__gbApplyClauseImport('5.2.9', '自然通风或复合通风工况下，运行时间为0小时，时间比例为0%，得0分\\n供暖、空调工况下，运行时间为0小时，面积比例为0%，得0分', 'n0.txt', { kind:'txt' }, { quiet:true });
        var s529 = window.__gbSt('5.2.9');
        out.t529 = { nanDoc: JSON.stringify(T.lastImp()||{}).indexOf('NaN') >= 0, nanState: JSON.stringify({ ev: s529.ev, s: s529.s }).indexOf('NaN') >= 0, s11: String((s529.s||[])[11]||'') };

        T.docNew();
        var txtLux = '房间类别：客房走廊，照度要求值：100，目标值：2.0\\n房间名称：客房走廊\\n计算照度：75\\n实际功率密度：1.8\\n房间类别：办公室卫生间，照度要求值：100，目标值：2.0\\n房间名称：办公室卫生间\\n计算照度：75\\n实际功率密度：1.8';
        window.__gbApplyClauseImport('5.1.5', txtLux, 'lux.txt', { kind:'txt' }, { quiet:true });
        var st515 = window.__gbSt('5.1.5'), st727 = window.__gbSt('7.2.7');
        var id515a = findRow(st515,'t1',0,'客房走廊'), id515b = findRow(st515,'t1',0,'办公室卫生间');
        var id727a = findRow(st727,'t6',1,'客房走廊'), id727b = findRow(st727,'t6',1,'办公室卫生间');
        var note = String((T.lastImp()||{}).note || '');
        out.lux = {
          stdCorr: id515a ? T.evGet('5.1.5','t1_' + id515a + '_2_1') : '',
          stdWc: id515b ? T.evGet('5.1.5','t1_' + id515b + '_2_1') : '',
          tgtCorr: id727a ? T.evGet('7.2.7','t6_' + id727a + '_5_1') : '',
          tgtWc: id727b ? T.evGet('7.2.7','t6_' + id727b + '_5_1') : '',
          fixCorr: note.split('客房走廊 照度标准值').length - 1,
          fixWc: note.split('办公室卫生间 照度标准值').length - 1
        };

        T.docNew();
        var c528 = window.__gbSt('5.2.8'); c528.q = 'x'; c528.ql = 'q'; c528.s = ['12']; c528.ev = { t1_0_1_1: '房间1' };
        var c5211 = window.__gbSt('5.2.11'); c5211.q = 'q'; c5211.ql = 'q'; c5211.s = ['9']; c5211.ev = { t4_0_0_1: 'W1', m2_1: '50' };
        window.__gbClearIA('5.2.8'); window.__gbClearIA('5.2.11');
        out.clr = { q528:String(c528.q||''), ql528:c528.ql||'', s11Empty:(c5211.s||[]).every(function(v){ return !v; }), q11:String(c5211.q||''), ql11:c5211.ql||'' };

        T.docNew();
        var s728 = window.__gbSt('7.2.8');
        s728.ev = { m0_0: '严寒', m1_0: '10', g728_old_pct: '20', t2_9_3_1: '20' };
        s728.s = ['8', '', '', '3']; s728.q = 'q'; s728.ql = 'q'; s728.imp728 = { old: 1 };
        window.__gbApplyClauseImport('7.2.8', '第 1 页\\n1 栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 −5.0 %', 'r728.txt', { kind:'txt' }, { replace:true, quiet:true });
        out.ow728 = { m1: T.evGet('7.2.8','m1_0'), gOld: T.evGet('7.2.8','g728_old_pct'), tOld: T.evGet('7.2.8','t2_9_3_1'), s0:String((s728.s||[])[0]||''), s3:String((s728.s||[])[3]||''), q:String(s728.q||''), ql:s728.ql||'' };

        T.docNew();
        var s5210 = window.__gbSt('5.2.10');
        s5210.ev = { mc0_0: '√', mc6_0: '√', m1_0: '广州' }; s5210.s = ['1']; s5210.q = 'q'; s5210.ql = 'q';
        window.__gbApplyClauseImport('5.2.10', '项目所在地气候分区：夏热冬暖', 'r5210.txt', { kind:'txt' }, { replace:true, quiet:true });
        out.ow5210 = { mc0:T.evGet('5.2.10','mc0_0'), mc6:T.evGet('5.2.10','mc6_0'), sEmpty:(s5210.s||[]).every(function(v){ return !v; }), q:String(s5210.q||''), ql:s5210.ql||'' };

        T.docNew();
        var s624 = window.__gbSt('6.2.4');
        s624.ev = { o1_0: '√', o3_0: '√', m2_0: '200' }; s624.s = ['5']; s624.q = ''; s624.ql = 's';
        window.__gbApplyClauseImport('6.2.4', '本页无相关内容', 'r624.txt', { kind:'txt' }, { replace:true, quiet:true });
        out.ow624 = { o1:T.evGet('6.2.4','o1_0'), o3:T.evGet('6.2.4','o3_0'), sEmpty:(s624.s||[]).every(function(v){ return !v; }), q:String(s624.q||''), ql:s624.ql||'' };

        T.docNew();
        var s727 = window.__gbSt('7.2.7');
        s727.ev = { t6_1_1_1: '办公室', t8_1_1_1: '旧变压器', t10_1_1_1: '旧水泵' };
        s727.s = ['5', '', '3']; s727.q = ''; s727.ql = 's'; s727.imp727 = { old: 1 };
        window.__gbApplyClauseImport('7.2.7', '本页无电气设备内容', 'aux727.txt', {}, { replace:true, scope:'aux', quiet:true });
        out.ow727 = { t6:T.evGet('7.2.7','t6_1_1_1'), t8:T.evGet('7.2.7','t8_1_1_1'), t10:T.evGet('7.2.7','t10_1_1_1'), s0:String((s727.s||[])[0]||''), s2:String((s727.s||[])[2]||''), q:String(s727.q||''), ql:s727.ql||'' };
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok70 = !!(fix70 && !fix70.__err &&
      fix70.t5211 && fix70.t5211.pct === '10' && fix70.t5211.sEmpty && fix70.t5211.q === '' && fix70.t5211.ql === 's' &&
      fix70.t529 && !fix70.t529.nanDoc && !fix70.t529.nanState && fix70.t529.s11 === '' &&
      fix70.lux && fix70.lux.stdCorr === '50' && fix70.lux.stdWc === '150' && fix70.lux.tgtCorr === '1.5' && fix70.lux.tgtWc === '2.0' &&
      fix70.lux.fixCorr === 1 && fix70.lux.fixWc === 1 &&
      fix70.clr && fix70.clr.q528 === '' && fix70.clr.ql528 === '' && fix70.clr.s11Empty && fix70.clr.q11 === '' && fix70.clr.ql11 === '' &&
      fix70.ow728 && fix70.ow728.m1 === '-5' && !fix70.ow728.gOld && !fix70.ow728.tOld && fix70.ow728.s0 === '0' && fix70.ow728.s3 === '' && fix70.ow728.q === '' && fix70.ow728.ql === 's' &&
      fix70.ow5210 && !fix70.ow5210.mc0 && !fix70.ow5210.mc6 && fix70.ow5210.sEmpty && fix70.ow5210.q === '' && fix70.ow5210.ql === '' &&
      fix70.ow624 && !fix70.ow624.o1 && !fix70.ow624.o3 && fix70.ow624.sEmpty && fix70.ow624.q === '' && fix70.ow624.ql === '' &&
      fix70.ow727 && fix70.ow727.t6 === '办公室' && !fix70.ow727.t8 && !fix70.ow727.t10 && fix70.ow727.s0 === '5' && fix70.ow727.s2 === '' && fix70.ow727.q === '' && fix70.ow727.ql === '');
    report('rules.js 修复：5.2.11 逐时平均优先并清旧分、5.2.9 零时长无 NaN、照度查表顺序与纠偏去重、清空/覆盖旧状态清理',
      ok70, JSON.stringify(fix70));
  } catch (e) { report('rules.js 解析/计分修复回归（二）', false, String(e && e.stack || e)); }

  /* 70b. 识别规则补盲：5.1.4 / 5.1.7 / 7.1.6 / 8.2.2 本地文本识别正例与越界/0 值边界 */
  try {
    const fix70b = await run(`(function(){
      try {
        var T = window.__gbTest, out = {};
        function keysWith(st, re) { return Object.keys((st && st.ev) || {}).filter(function(k){ return re.test(k); }); }

        T.docNew();
        var txt514 = '构件隔声性能分析报告\\n建筑类型：公共建筑\\n外墙 46.40 ≥45 达标\\n隔墙 47.00 ≥45 达标\\n外窗 32.00 ≥30 达标\\n户门 31.00 ≥30 达标\\n楼板 48.00 ≥45 达标\\n楼板 62.00 ≤75 达标';
        window.__gbApplyClauseImport('5.1.4', txt514, 'r514.txt', { kind:'txt' }, { quiet:true });
        out.t514 = { name: T.evGet('5.1.4','t2_0_2_1'), air: T.evGet('5.1.4','t2_0_3_1'), lim: T.evGet('5.1.4','t2_0_4_1'),
          win: T.evGet('5.1.4','t2_2_3_1'), impactName: T.evGet('5.1.4','t2_6_2_1'), impact: T.evGet('5.1.4','t2_6_3_1'),
          impactLim: T.evGet('5.1.4','t2_6_4_1'), miss: (T.lastImp() || {}).miss || [] };
        T.docNew();
        window.__gbApplyClauseImport('5.1.4', '构件隔声性能分析报告\\n外墙 150 ≥45 达标\\n隔墙 47 ≥150 达标\\n外窗 2 ≥30 达标', 'r514b.txt', { kind:'txt' }, { quiet:true });
        out.t514b = { n: (T.lastImp() || {}).n, keys: keysWith(window.__gbSt('5.1.4'), /^t2_/) };
        T.docNew();
        var rEmpty514 = window.__gbApplyClauseImport('5.1.4', '', 'r514e.txt', { kind:'txt' }, { quiet:true });
        out.t514e = { n: rEmpty514 && rEmpty514.n, keys: keysWith(window.__gbSt('5.1.4'), /^t2_/) };

        T.docNew();
        var txt517 = '自然通风条件下屋顶和东西外墙的内表面温度计算列表\\n屋顶\\t自然通风房间\\t26.97\\t28.50\\t符合\\n东外墙\\t自然通风房间\\t27.84\\t28.00\\t符合\\n西外墙\\t自然通风房间\\t29.10\\t28.50\\t不符合';
        window.__gbApplyClauseImport('5.1.7', txt517, 'r517.txt', { kind:'txt' }, { quiet:true });
        out.t517 = { roof: T.evGet('5.1.7','t13_0_2_1'), roofLim: T.evGet('5.1.7','t13_0_3_1'), roofPass: T.evGet('5.1.7','t13_0_4_1'),
          east: T.evGet('5.1.7','t13_2_2_1'), eastPass: T.evGet('5.1.7','t13_2_4_1'),
          west: T.evGet('5.1.7','t13_4_2_1'), westPass: T.evGet('5.1.7','t13_4_4_1'),
          pad: T.evGet('5.1.7','t13_1_2_1') };
        T.docNew();
        window.__gbApplyClauseImport('5.1.7', '自然通风条件下屋顶和东西外墙的内表面温度计算列表\\n屋顶\\t自然通风房间\\t120\\t90\\t符合\\n东外墙\\t自然通风房间\\t-50\\t-90\\t符合', 'r517b.txt', { kind:'txt' }, { quiet:true });
        out.t517b = { n: (T.lastImp() || {}).n, keys: keysWith(window.__gbSt('5.1.7'), /^t13_/) };

        T.docNew();
        var txt716 = '电梯、自动扶梯统计表\\n设备类型\\t台数\\t载重\\t速度\\t型号\\t备注\\n乘客电梯\\t3\\t1000kg\\t1.75m/s\\tKONE-1000\\t变频调速、群控、无人自动关灯\\n自动扶梯\\t2\\t\\t\\tF-200\\t变频感应启动、休眠、楼宇智能';
        window.__gbApplyClauseImport('7.1.6', txt716, 'r716.txt', { kind:'txt' }, { quiet:true });
        out.t716 = { elevType: T.evGet('7.1.6','t2_0_1_1'), elevQty: T.evGet('7.1.6','t2_0_2_1'),
          elevVari: T.evGet('7.1.6','t2_0_3_1_0'), elevGroup: T.evGet('7.1.6','t2_0_4_1_0'), elevLight: T.evGet('7.1.6','t2_0_4_1_2'),
          escType: T.evGet('7.1.6','t2_2_1_1'), escQty: T.evGet('7.1.6','t2_2_2_1'),
          escSleep: T.evGet('7.1.6','t2_2_4_1_2'), escVfd: T.evGet('7.1.6','t2_2_4_1_3'), escSmart: T.evGet('7.1.6','t2_2_4_1_4'),
          note: String(T.evGet('7.1.6','n4') || '') };
        T.docNew();
        window.__gbApplyClauseImport('7.1.6', '电梯、自动扶梯统计表\\n设备类型\\t台数\\t型号\\n乘客电梯\\t0\\tX-1\\n自动扶梯\\t99\\tF-1', 'r716b.txt', { kind:'txt' }, { quiet:true });
        out.t716b = { n: (T.lastImp() || {}).n, keys: keysWith(window.__gbSt('7.1.6'), /^(?:t2_|n4$)/) };

        T.docNew();
        var txt822 = '年径流总量控制率计算书\\n本项目年径流总量控制率取 70%，目标控制雨量 33.1mm，汇水总面积 12000 m2，目标控制外排量 795 m3。\\n表8 项目汇水区域径流系数及控制外排量计算表\\n汇水区域类型\\t面积(m2)\\t目标控制雨量(mm)\\t径流系数\\t可实现控制外排量(m3)\\n第一汇水分区\\t8000\\t33.1\\t0.35\\t420\\n第二汇水分区\\t4000\\t33.1\\t0.45\\t375\\n合计\\t12000\\t\\t\\t795\\n表10 项目雨水调蓄回用设施规模及控制外排量计算表\\n设施类型\\t规模：调蓄容积(m3)或回用量（m3/d）\\t可实现控制外排量(m3)\\n雨水调蓄池\\t500\\t500\\n雨水花园\\t295\\t295\\n合计\\t\\t795';
        window.__gbApplyClauseImport('8.2.2', txt822, 'r822.txt', { kind:'txt' }, { quiet:true });
        var st822 = window.__gbSt('8.2.2');
        out.t822 = { rate: T.evGet('8.2.2','m2_0'), rain: T.evGet('8.2.2','m3_0'), area: T.evGet('8.2.2','m4_0'),
          outT: T.evGet('8.2.2','m5_0'), sum: T.evGet('8.2.2','m11_0'),
          zone: T.evGet('8.2.2','t8_0_0_1'), zoneOut: T.evGet('8.2.2','t8_0_4_1'), total8: T.evGet('8.2.2','t8_10_4_1'),
          fac: T.evGet('8.2.2','t10_0_0_1'), facSize: T.evGet('8.2.2','t10_0_1_1'),
          score: String((st822.s || [])[0] || '') };
        T.docNew();
        window.__gbApplyClauseImport('8.2.2', '年径流总量控制率计算书\\n年径流总量控制率 5%，设计控制雨量 500mm，汇水总面积 5 m2，目标控制外排量 0 m3', 'r822b.txt', { kind:'txt' }, { quiet:true });
        out.t822b = { n: (T.lastImp() || {}).n, keys: keysWith(window.__gbSt('8.2.2'), /^(?:m[2-5]_0$|m11_0$|t8_|t10_)/), s: window.__gbSt('8.2.2').s || [] };
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok70b = !!(fix70b && !fix70b.__err &&
      fix70b.t514 && fix70b.t514.name === '外墙' && fix70b.t514.air === '46.40' && fix70b.t514.lim === '45' &&
      fix70b.t514.win === '32.00' && fix70b.t514.impactName === '楼板' && fix70b.t514.impact === '62.00' &&
      fix70b.t514.impactLim === '75' && fix70b.t514.miss.length === 0 &&
      fix70b.t514b && fix70b.t514b.n === 0 && fix70b.t514b.keys.length === 0 &&
      fix70b.t514e && !fix70b.t514e.n && fix70b.t514e.keys.length === 0 &&
      fix70b.t517 && fix70b.t517.roof === '26.97' && fix70b.t517.roofLim === '28.50' && fix70b.t517.roofPass === '符合' &&
      fix70b.t517.east === '27.84' && fix70b.t517.eastPass === '符合' &&
      fix70b.t517.west === '29.10' && fix70b.t517.westPass === '不符合' && fix70b.t517.pad === '/' &&
      fix70b.t517b && fix70b.t517b.n === 0 && fix70b.t517b.keys.length === 0 &&
      fix70b.t716 && fix70b.t716.elevType === '乘客电梯 KONE-1000' && fix70b.t716.elevQty === '3' &&
      fix70b.t716.elevVari === true && fix70b.t716.elevGroup === true && fix70b.t716.elevLight === true &&
      fix70b.t716.escType === '自动扶梯 F-200' && fix70b.t716.escQty === '2' &&
      fix70b.t716.escSleep === true && fix70b.t716.escVfd === true && fix70b.t716.escSmart === true &&
      fix70b.t716.note.indexOf('垂直电梯 3 台') >= 0 && fix70b.t716.note.indexOf('自动扶梯 2 台') >= 0 &&
      fix70b.t716b && fix70b.t716b.n === 0 && fix70b.t716b.keys.length === 0 &&
      fix70b.t822 && fix70b.t822.rate === '70' && fix70b.t822.rain === '33.1' && fix70b.t822.area === '12000' &&
      fix70b.t822.outT === '795' && fix70b.t822.sum === '795' && fix70b.t822.zone === '第一汇水分区' &&
      fix70b.t822.zoneOut === '420' && fix70b.t822.total8 === '795' && fix70b.t822.fac === '雨水调蓄池' &&
      fix70b.t822.facSize === '500' && fix70b.t822.score === '10' &&
      fix70b.t822b && fix70b.t822b.n === 0 && fix70b.t822b.keys.length === 0 &&
      fix70b.t822b.s.every(function(v){ return !v; }));
    report('识别规则补盲：5.1.4 / 5.1.7 / 7.1.6 / 8.2.2 本地文本识别正例与越界/0 值边界',
      ok70b, JSON.stringify(fix70b));
  } catch (e) { report('识别规则补盲回归', false, String(e && e.stack || e)); }

  /* 70c. 25 条识别规则清空表格批量回归：识别字段、自动加行、得分清掉，无关内容保留 */
  try {
    const fix70c = await run(`(function(){
      try {
        var T = window.__gbTest, out = { checked:0, fails:[], errors:[] };
        function seed(id, ev, opt) {
          opt = opt || {};
          var st = window.__gbSt(id);
          st.ev = Object.assign({ keep_me: 'keep' }, ev || {});
          if (opt.s === true) st.s = ['9']; else if (Array.isArray(opt.s)) st.s = opt.s;
          if (opt.q) { st.q = 'q'; st.ql = 'q'; }
          if (opt.ins) { st.ins = st.ins || {}; opt.ins.forEach(function(bi){ st.ins[bi] = [{ id:'x1', after:'b0' }]; }); }
          return st;
        }
        function seedPb(){
          seed('6.1.2',{o2_0:'1',m3_0:'1',o6_0:'1',m7_0:'1'},{});
          var st = seed('6.2.1',{t6_0_0_1:'x',t8_0_0_1:'x',m1_0:'1',m2_0:'1',m4_0:'1',n11:'1'},{s:['9'],q:true});
          st.ins = st.ins || {}; st.ins[6] = [{ id:'x1' }]; st.ins[8] = [{ id:'x2' }];
        }
        function checkPb(){
          var e = [], a = window.__gbSt('6.1.2'), b = window.__gbSt('6.2.1');
          ['o2_0','m3_0','o6_0','m7_0'].forEach(function(k){ if (k in (a.ev||{})) e.push('612.'+k); });
          if (a.v !== 'y') e.push('612.v');
          ['t6_0_0_1','t8_0_0_1','m1_0','m2_0','m4_0','n11'].forEach(function(k){ if (k in (b.ev||{})) e.push('621.'+k); });
          if ((b.ev||{}).keep_me !== 'keep') e.push('621.keep');
          if ((b.s||[]).some(function(v){ return v!==''&&v!=null; })) e.push('621.s');
          if (String(b.q||'')!=='' || String(b.ql||'')!=='') e.push('621.q');
          if (b.ins && ((b.ins[6]||[]).length || (b.ins[8]||[]).length)) e.push('621.ins');
          return e.join(',');
        }
        function seedAbPair(){ seed('5.1.1',{t2_0_0_1:'x'},{}); seed('5.2.1',{t2_0_0_1:'x',t3_0_0_1:'x'},{}); }
        function checkAbPair(){
          var e = [];
          ['5.1.1','5.2.1'].forEach(function(id){
            var st = window.__gbSt(id), ev = st.ev || {};
            ['t2_0_0_1','t3_0_0_1'].forEach(function(k){ if (k in ev) e.push(id+'.'+k); });
            if (ev.keep_me !== 'keep') e.push(id+'.keep');
          });
          return e.join(',');
        }
        function seedSnd(){
          seed('5.1.4',{t2_0_1_1:'x'},{});
          seed('5.2.6',{}, {s:['4','4'], q:true});
          seed('5.2.7',{t3_4_4_1:'x'}, {s:['2'], q:true});
        }
        function checkSnd(){
          var e = [];
          ['5.1.4','5.2.7'].forEach(function(id){
            var st = window.__gbSt(id), ev = st.ev || {};
            if (id === '5.1.4' && ('t2_0_1_1' in ev)) e.push('514.t2');
            if (id === '5.2.7' && ('t3_4_4_1' in ev)) e.push('527.t3');
            if (ev.keep_me !== 'keep') e.push(id+'.keep');
            if ((st.s||[]).some(function(v){ return v!==''&&v!=null; })) e.push(id+'.s');
            if (String(st.q||'')!=='' || String(st.ql||'')!=='') e.push(id+'.q');
          });
          var st526 = window.__gbSt('5.2.6');
          if ((st526.s||[]).some(function(v){ return v!==''&&v!=null; })) e.push('526.s');
          if (String(st526.q||'')!=='' || String(st526.ql||'')!=='') e.push('526.q');
          return e.join(',');
        }
        function seedLux(){
          seed('5.1.5',{t1_0_0_1:'x'},{q:true});
          var st = seed('7.2.7',{t6_0_0_1:'x',t8_0_0_1:'aux'},{q:true});
          st.s = ['9','','3']; st.ins = st.ins || {}; st.ins[6] = [{ id:'x1' },{ id:'x2' }]; st.luxIns = ['x1'];
        }
        function checkLux(){
          var e = [], a = window.__gbSt('5.1.5'), b = window.__gbSt('7.2.7');
          if ('t1_0_0_1' in (a.ev||{})) e.push('515.t1');
          if ('t6_0_0_1' in (b.ev||{})) e.push('727.t6');
          if (!(b.ev && b.ev.t8_0_0_1 === 'aux')) e.push('727.t8');
          if (String(a.q||'')!=='' || String(a.ql||'')!=='') e.push('515.q');
          if (String(b.q||'')!=='' || String(b.ql||'')!=='') e.push('727.q');
          if ((b.s||[])[0]) e.push('727.s0');
          if ((b.s||[])[2] !== '3') e.push('727.s2');
          if (!(b.ins && (b.ins[6]||[]).length === 1 && b.ins[6][0].id === 'x2')) e.push('727.ins6');
          if ((b.luxIns||[]).length) e.push('727.luxIns');
          return e.join(',');
        }
        var cases = [
          { id:'5.2.10', ev:{ t3_0_0_1:'x', t8_0_0_1:'x', mc0_0:'√', mc6_0:'√' }, ins:[3,8], s:true, q:true },
          { id:'5.2.11', ev:{ t4_0_0_1:'x', t6_0_0_1:'x', m1_0:'1', m2_0:'2', m2_1:'3' }, ins:[4,6], s:true, q:true },
          { id:'6.1.2', ev:{ o2_0:'1', m3_0:'1', o6_0:'1', m7_0:'1' }, pre:seedPb, check:checkPb },
          { id:'6.2.1', ev:{ t6_0_0_1:'x', t8_0_0_1:'x', m1_0:'1', m2_0:'1', m4_0:'1', n11:'1' }, s:true, q:true, pre:seedPb, check:checkPb },
          { id:'6.1.3', ev:{ t8_0_0_1:'x', o2_0:'1', o2_1:'1', o4_0:'1', mc5_0:'1', m5_0:'1', o7_0:'1', n10:'1' }, ins:[8] },
          { id:'6.1.4', ev:{ mc1_0:'1', mc1_1:'1', m1_0:'1', o3_0:'1', o3_1:'1', m4_0:'1', m5_0:'1', m5_1:'1', n7:'1' } },
          { id:'6.2.3', ev:{ m2_0:'1', mc0_0:'√', mc9_0:'√', m10_0:'1', mc10_0:'1', m10_1:'1', mc10_1:'1', mc11_0:'1', s3826_0:'1', t13_0_0_1:'x', t15_0_0_1:'x' }, ins:[13,15], s:true, q:true },
          { id:'6.2.4', ev:{ o1_0:'1', o1_1:'1', o3_0:'1', o3_1:'1', t4_0_0_1:'x' }, s:true, q:true },
          { id:'7.2.4', ev:{ t1_0_0_1:'x' }, ins:[1], s:true, q:true,
            pre:function(){ var st = window.__gbSt('7.2.4'); st.ev.t3_0_0_1 = 't3keep'; st.impc = { old:1 }; st.ai724Score = 'x'; st.aiThermalType = 'x'; st.ai724Score1 = 'x'; },
            check:function(st){ var e = []; if (st.ev.t3_0_0_1 !== 't3keep') e.push('t3'); ['impc','ai724Score','aiThermalType','ai724Score1'].forEach(function(k){ if (k in st) e.push(k); }); return e.join(','); } },
          { id:'7.2.6', ev:{ t4_0_0_1:'x', t6_0_0_1:'x', t8_0_0_1:'x', t11_0_0_1:'x', t13_0_0_1:'x', o2_0:'1', m9_0:'1' }, ins:[4,6,8,11,13], s:true, q:true,
            pre:function(){ var st = window.__gbSt('7.2.6'); st.s = ['9','8']; st.auto726 = { x:1 }; st.imp726 = { x:1 }; },
            check:function(st){ var e = []; ['auto726','imp726'].forEach(function(k){ if (k in st) e.push(k); }); return e.join(','); } },
          { id:'7.2.8', ev:{ t2_0_0_1:'x', g728_old:'1', m1_0:'1', m0_0:'1' }, s:true, q:true,
            pre:function(){ var st = window.__gbSt('7.2.8'); st.s = ['9','','','3']; st.imp728 = { x:1 }; st.ai728File = 'x'; st.ai728Score = 1; },
            check:function(st){ var e = []; if (st.imp728 && Object.keys(st.imp728).length) e.push('imp728'); ['ai728File','ai728Score'].forEach(function(k){ if (k in st) e.push(k); }); return e.join(','); } },
          { id:'7.1.1', ev:{ m1_0:'1', m2_0:'1', m3_0:'1', t4_0_0_1:'x' },
            pre:function(){ var st = window.__gbSt('7.1.1'); st.impc = { old:1 }; st.aiThermalType = 'x'; },
            check:function(st){ var e = []; if (st.v !== 'y') e.push('v'); ['impc','aiThermalType'].forEach(function(k){ if (k in st) e.push(k); }); return e.join(','); } },
          { id:'7.1.2', ev:{ o2_0:'1', o4_0:'1', o8_0:'1', o10_0:'1', m12_0:'1', m13_0:'1', t15_0_0_1:'x', t17_0_0_1:'x', m22_0:'1', m22_1:'1', n6:'1', n20:'1' }, ins:[15,17,6,20] },
          { id:'7.1.6', ev:{ t2_0_1_1:'x', t2_a1_1_1:'x', n4:'x' }, ins:[2] },
          { id:'5.1.1', ev:{ t2_0_0_1:'x' }, pre:seedAbPair, check:checkAbPair },
          { id:'5.2.1', ev:{ t2_0_0_1:'x', t3_0_0_1:'x' }, pre:seedAbPair, check:checkAbPair },
          { id:'5.1.4', ev:{ t2_0_1_1:'x' }, pre:seedSnd, check:checkSnd },
          { id:'5.2.7', ev:{ t3_4_4_1:'x' }, pre:seedSnd, check:checkSnd },
          { id:'5.1.5', ev:{ t1_0_0_1:'x' }, q:true, pre:seedLux, check:checkLux },
          { id:'7.2.7', ev:{ t6_0_0_1:'x' }, pre:seedLux, check:checkLux },
          { id:'5.1.6', ev:{ t3_0_0_1:'x' },
            pre:function(){ var st = window.__gbSt('5.1.6'); st.ins = { 3:[{ id:'x1' },{ id:'x2' }] }; st.luxIns = ['x1']; },
            check:function(st){ var e = []; if (!(st.ins && (st.ins[3]||[]).length === 1 && st.ins[3][0].id === 'x2')) e.push('ins3'); if ((st.luxIns||[]).length) e.push('luxIns'); return e.join(','); } },
          { id:'5.1.7', ev:{ t13_0_2_1:'x', t13_1_2_1:'/' } },
          { id:'5.2.8', ev:{ t1_0_0_1:'x' }, ins:[1], s:true, q:true },
          { id:'5.2.9', ev:{ t3_0_0_1:'x', t5_0_0_1:'x' }, ins:[3,5], s:true, q:true },
          { id:'5.2.6', ev:{}, s:['4','4'], q:true },
          { id:'7.2.10', ev:{ t10_0_0_1:'坐便器', t10_0_1_1:'10', t10_0_4_1:'1级', o3_0:'√', o5_0:'√', o8_0:'√', o13_0:'√', n15:'x' }, ins:[10], s:true, q:true },
          { id:'8.2.2', ev:{ t8_0_0_1:'x', t10_0_0_1:'x', m2_0:'70', m11_0:'795' }, ins:[8,10], s:true, q:true },
          { id:'8.1.4', ev:{ o1_0:'1', o1_1:'1', m5_0:'1', m6_0:'1', m7_0:'1', t9_0_2_1:'x' }, ins:[9],
            pre:function(){ var st = window.__gbSt('8.1.4'); st.v = 'y'; st.ev.n3 = '说明保留'; },
            check:function(st){ var e = []; if (st.v !== 'y') e.push('v'); if ((st.ev||{}).n3 !== '说明保留') e.push('n3'); return e.join(','); } },
          { id:'8.2.5', ev:{ m1_0:'1', m2_0:'1', m3_0:'1', m10_0:'1', m11_0:'1', m12_0:'1', t5_0_2_1:'x', t14_2_2_1:'x' }, ins:[5,14], q:true,
            pre:function(){ var st = window.__gbSt('8.2.5'); st.s = ['5','3','4','0']; st.ev.n8 = '屋面说明'; st.ev.n16 = '顶板说明'; },
            check:function(st){ var e = []; if (st.s[0] !== '' || st.s[3] !== '') e.push('s04'); if (st.s[1] !== '3' || st.s[2] !== '4') e.push('s123'); if ((st.ev||{}).n8 !== '屋面说明' || (st.ev||{}).n16 !== '顶板说明') e.push('n'); return e.join(','); } },
          { id:'9.2.1', ev:{ t2_0_2_1:'x', t2_1_2_1:'x', t2_2_2_1:'x', t2_3_2_1:'x', t2_4_2_1:'/', t2_4_3_1:'25', m0_0:'深圳', m0_1:'夏热冬暖', m0_2:'GB 55015-2021' }, s:true, q:true,
            pre:function(){ var st = window.__gbSt('9.2.1'); st.s = ['0']; st.ev.n4 = '说明保留'; st.ai921Score = '0'; },
            check:function(st){ var e = []; if ((st.ev||{}).n4 !== '说明保留') e.push('n4'); if ('ai921Score' in st) e.push('ai921Score'); return e.join(','); } }
        ];
        cases.forEach(function(c){
          out.checked++;
          T.docNew();
          seed(c.id, c.ev, { s:c.s, q:c.q, ins:c.ins });
          if (c.pre) c.pre();
          try { window.__gbClearIA(c.id); } catch (e) { out.errors.push(c.id + ': ' + String(e && e.stack || e)); return; }
          var st = window.__gbSt(c.id), ev = st.ev || {}, bad = [];
          Object.keys(c.ev || {}).forEach(function(k){ if (k in ev) bad.push(k); });
          if (c.ins) c.ins.forEach(function(bi){ if (st.ins && (st.ins[bi]||[]).length) bad.push('ins' + bi); });
          if (c.s && (st.s||[]).some(function(v){ return v!=='' && v!=null; })) bad.push('s');
          if (c.q && (String(st.q||'')!=='' || String(st.ql||'')!=='')) bad.push('q');
          if (ev.keep_me !== 'keep') bad.push('keep');
          if (c.check) { var m = c.check(st); if (m) bad.push(m); }
          if (bad.length) out.fails.push(c.id + ': ' + bad.join(','));
        });
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok70c = !!(fix70c && !fix70c.__err && fix70c.checked === 30 && fix70c.fails.length === 0 && fix70c.errors.length === 0);
    report('识别规则补盲：30 条条文清空表格批量回归（清识别字段/自动加行/得分，保留无关内容）',
      ok70c, JSON.stringify(fix70c));
  } catch (e) { report('30 条规则清空表格批量回归', false, String(e && e.stack || e)); }

  /* 70c2. 新增识别条文：5.2.6 独立识别入口 + 7.2.10 卫生器具表（本地表格/加行/三档判分、AI 标签直填+收尾） */
  try {
    const r70c2 = await run(`(function(){
      try {
        var T = window.__gbTest, out = { fails: [] };
        function ev(id){ var st = window.__gbSt(id); return (st && st.ev) || {}; }
        function fail(m){ out.fails.push(m); }

        /* 5.2.6：单独导室内背景噪声报告，两款得分写入 */
        T.docNew();
        var r526 = window.__gbApplyClauseImport('5.2.6', '室内背景噪声计算分析报告\\n第1款 建筑物外部噪声源传播至主要功能房间的室内噪声级低于限值3dB以上，得4分\\n第2款 建筑物内部建筑设备噪声传播至主要功能房间的室内噪声级低于限值3dB以上，得4分', 'noise.docx', {}, { quiet: true });
        var s526 = (window.__gbSt('5.2.6') && window.__gbSt('5.2.6').s) || [];
        if (!(r526 && r526.n === 2)) fail('526.n=' + (r526 && r526.n));
        if (String(s526[0]) !== '4' || String(s526[1]) !== '4') fail('526.s=' + JSON.stringify(s526));

        /* 7.2.10 本地：7 行器具自动加 2 行；1级数量 20/29 超过 50% 得 12 分 */
        T.docNew();
        var txt7210 = '卫生器具统计表\\n用水器具名称\\t用水器具数量\\t节水器具参数及特点\\t节水器具数量\\t水效等级\\n' +
          '坐便器\\t8\\t4.5L\\t8\\t2级\\n蹲便器\\t2\\t4L\\t2\\t1级\\n小便器\\t3\\t3L\\t3\\t1级\\n水嘴\\t8\\t0.1\\t8\\t1级\\n' +
          '淋浴器\\t5\\t0.1\\t5\\t1级\\n浴缸\\t1\\t10L\\t1\\t2级\\n洗涤盆\\t2\\t0.1\\t2\\t1级';
        var r7210 = window.__gbApplyClauseImport('7.2.10', txt7210, 'wc.docx', {}, { quiet: true, replace: true });
        var st10 = window.__gbSt('7.2.10'), e10 = ev('7.2.10');
        if (!(r7210 && r7210.n === 7)) fail('7210.n=' + (r7210 && r7210.n));
        if (!st10 || !(st10.ins && st10.ins[10] && st10.ins[10].length === 2)) fail('7210.ins=' + JSON.stringify(st10 && st10.ins));
        if (String((st10.s || [])[0]) !== '12') fail('7210.s12=' + JSON.stringify(st10 && st10.s));
        if (e10['t10_0_0_1'] !== '坐便器' || e10['t10_0_4_1'] !== '2级' || e10['t10_a1_0_1'] !== '浴缸' || e10['t10_a2_4_1'] !== '1级') fail('7210.cells=' + JSON.stringify(e10));
        if (!e10.o5_0 || !e10.o5_1 || !e10.o5_2 || !e10.o5_3 || !e10.o5_4 || !e10.o8_0) fail('7210.opts');

        /* 7.2.10 本地：全部 2 级得 8 分；有 3 级得 0 分 */
        T.docNew();
        window.__gbApplyClauseImport('7.2.10', '卫生器具统计表\\n用水器具名称\\t用水器具数量\\t节水器具参数及特点\\t节水器具数量\\t水效等级\\n坐便器\\t10\\t4.5L\\t10\\t2级\\n水嘴\\t5\\t0.1\\t5\\t2级', 'wc8.docx', {}, { quiet: true, replace: true });
        if (String(window.__gbSt('7.2.10').s[0]) !== '8') fail('7210.s8=' + JSON.stringify(window.__gbSt('7.2.10').s));
        T.docNew();
        window.__gbApplyClauseImport('7.2.10', '卫生器具统计表\\n用水器具名称\\t用水器具数量\\t节水器具参数及特点\\t节水器具数量\\t水效等级\\n坐便器\\t10\\t4.5L\\t10\\t2级\\n水嘴\\t2\\t0.1\\t2\\t3级', 'wc0.docx', {}, { quiet: true, replace: true });
        if (String(window.__gbSt('7.2.10').s[0]) !== '0') fail('7210.s0=' + JSON.stringify(window.__gbSt('7.2.10').s));

        /* 7.2.10 AI：报告标签直填 + 表格直填，收尾归一等级、补节水数量、勾类型/采用节水器具、判 15 分 */
        T.docNew();
        var probe = T.aiApplyProbe([{ clause: '7.2.10',
          fields: { '土建工程与装修工程一体化设计项目：': '是', '主要器具类型有：': ['龙头', '大便器'], '采用节水器具：': '是' },
          tables: [{ rows: [
            { '用水器具名称': '坐便器', '用水器具数量': 10, '节水器具参数及特点': '4.5L', '水效等级': '一级' },
            { '用水器具名称': '水嘴', '用水器具数量': 6, '节水器具参数及特点': '0.1L/s', '水效等级': '1级' }
          ] }] }]);
        var a10 = ev('7.2.10'), as10 = window.__gbSt('7.2.10');
        if (!probe || probe.err) fail('ai.err=' + (probe && probe.err));
        if (!probe || !probe.res || !(probe.res.n >= 4)) fail('ai.n=' + JSON.stringify(probe && probe.res && probe.res.n));
        if (a10['t10_0_0_1'] !== '坐便器' || a10['t10_0_3_1'] !== '10' || a10['t10_0_4_1'] !== '1级' || a10['t10_1_0_1'] !== '水嘴' || a10['t10_1_3_1'] !== '6') fail('ai.cells=' + JSON.stringify(a10));
        if (!a10.o3_0 || !a10.o5_0 || !a10.o5_1 || !a10.o8_0) fail('ai.opts=' + JSON.stringify(a10));
        if (String(as10 && as10.s && as10.s[0]) !== '15') fail('ai.s=' + JSON.stringify(as10 && as10.s));
        var pr = window.__gbAIPrompt('卫生器具 水效等级 坐便器', 'wc.docx', 'gpt-4o', null, null, null);
        if (pr.indexOf('7.2.10：') < 0 || pr.indexOf('水效等级只写“1级”“2级”或“3级”') < 0) fail('prompt.7210');
        if (pr.indexOf('5.2.6 采取措施优化主要功能房间的室内声环境') < 0) fail('prompt.526');
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok70c2 = !!(r70c2 && !r70c2.__err && r70c2.fails.length === 0);
    report('识别新条文：5.2.6 独立噪声报告识别 + 7.2.10 卫生器具表本地/加行/8·12·15·0 分三档与 AI 标签直填', ok70c2, JSON.stringify(r70c2));
  } catch (e) { report('5.2.6 / 7.2.10 识别回归', false, String(e && e.stack || e)); }

  /* 70c3. 新增识别条文：8.1.4 / 8.2.5 海绵城市设计文件识别（本地文字与表格、AI 标签/表格直填、第 1/4 款判分） */
  try {
    const r70c3 = await run(`(function(){
      try {
        var T = window.__gbTest, out = { fails: [] };
        function ev(id){ var st = window.__gbSt(id); return (st && st.ev) || {}; }
        function fail(m){ out.fails.push(m); }
        function eq(a, b, label){ if (String(a) !== String(b)) fail(label + '=' + JSON.stringify(a) + ' want ' + JSON.stringify(b)); }
        var hmTxt = '一、项目概况\\n开发建设用地面积为25299.02㎡。\\n' +
          '四、海绵城市技术措施\\n面源污染削减措施\\n' +
          '序号\\t技术措施\\t汇水面积（m2）\\t污染物去除率（%）\\n' +
          '下沉绿地\\t2399.70\\t75\\n雨水花园\\t4002.67\\t85\\t60.14\\n' +
          '雨水花园及下沉绿地汇水面积6402.37m2。\\n' +
          '引导性指标要求：绿地下沉比例不低于60%，透水铺装比例不低于90%。\\n' +
          '本项目设置雨水花园面积为652.10m2、下沉式绿地面积为720.86m2、植草沟面积为11.79m2。\\n' +
          '场地绿地面积为4673.86m2，有调蓄雨水功能的绿地和水体面积之和占绿地面积的比例为29.63%。\\n' +
          '本项目设置透水铺装面积为4478.31m2，其中透水混凝土面积115.38m2，透水地砖面积2214.84m2。\\n' +
          '硬质铺装地面面积为9125.41m2，硬质铺装地面中透水铺装面积的比例为49.08%。';

        /* 8.1.4 本地：设施面积、汇总行、用地状态；污染物表与引导值不能误抓；n3 / st.v 保留 */
        T.docNew();
        var st814 = window.__gbSt('8.1.4');
        if (st814) { st814.v = 'y'; if (!st814.ev) st814.ev = {}; st814.ev.n3 = '说明保留'; }
        var r814 = window.__gbApplyClauseImport('8.1.4', hmTxt, '海绵城市设计说明.dwg', {}, { quiet: true, replace: true });
        var e814 = ev('8.1.4'), o814 = window.__gbSt('8.1.4') || {};
        if (!r814 || !(r814.n >= 10)) fail('814.n=' + (r814 && r814.n));
        eq(e814.o1_1, '√', '814.o1_1');
        eq(e814.m5_0, '1384.75', '814.m5_0');
        eq(e814.m6_0, '4673.86', '814.m6_0');
        eq(e814.m7_0, '29.63', '814.m7_0');
        eq(e814.t9_0_2_1, '652.1', '814.t9_0');
        eq(e814.t9_1_2_1, '720.86', '814.t9_1');
        eq(e814.t9_2_2_1, '11.79', '814.t9_2');
        eq(e814.t9_10_2_1, '1384.75', '814.t9_10');
        eq(e814.t9_11_2_1, '4673.86', '814.t9_11');
        eq(e814.t9_12_2_1, '29.63', '814.t9_12');
        if (e814.m5_0 === '6402.37' || e814.t9_0_2_1 === '4002.67') fail('814.trap=' + JSON.stringify(e814));
        eq(e814.n3, '说明保留', '814.n3');
        eq(o814.v, 'y', '814.v');

        /* 8.2.5 本地：两张表 + 汇总 + 第 1/4 款判 0；第 2/3 款人工分与说明保留 */
        T.docNew();
        var st825 = window.__gbSt('8.2.5');
        if (st825) { st825.s = ['', '3', '4', '']; if (!st825.ev) st825.ev = {}; st825.ev.n8 = '屋面说明'; st825.ev.n16 = '顶板说明'; }
        var r825 = window.__gbApplyClauseImport('8.2.5', hmTxt, '海绵城市设计说明.dwg', {}, { quiet: true, replace: true });
        var e825 = ev('8.2.5'), o825 = window.__gbSt('8.2.5') || {};
        if (!r825 || !(r825.n >= 16)) fail('825.n=' + (r825 && r825.n));
        eq(e825.m1_0, '1384.75', '825.m1');
        eq(e825.m2_0, '4673.86', '825.m2');
        eq(e825.m3_0, '29.63', '825.m3');
        eq(e825.m10_0, '4478.31', '825.m10');
        eq(e825.m11_0, '9125.41', '825.m11');
        eq(e825.m12_0, '49.08', '825.m12');
        eq(e825.t5_0_2_1, '652.1', '825.t5_0');
        eq(e825.t5_1_2_1, '720.86', '825.t5_1');
        eq(e825.t5_2_2_1, '11.79', '825.t5_2');
        eq(e825.t14_2_2_1, '115.38', '825.t14_2');
        eq(e825.t14_3_2_1, '2214.84', '825.t14_3');
        eq(e825.t5_10_2_1, '1384.75', '825.t5_10');
        eq(e825.t5_11_2_1, '4673.86', '825.t5_11');
        eq(e825.t5_12_2_1, '29.63', '825.t5_12');
        eq(e825.t14_7_2_1, '9125.41', '825.t14_7');
        eq(e825.t14_8_2_1, '49.08', '825.t14_8');
        eq((o825.s || [])[0], '0', '825.s1');
        eq((o825.s || [])[1], '3', '825.s2');
        eq((o825.s || [])[2], '4', '825.s3');
        eq((o825.s || [])[3], '0', '825.s4');
        eq(e825.n8, '屋面说明', '825.n8');
        eq(e825.n16, '顶板说明', '825.n16');

        /* 8.2.5 本地：达标样例 60% / 60% 得第 1 款 5 分、第 4 款 3 分；规划目标值 70% 不覆盖实测值 */
        T.docNew();
        var passTxt = '有调蓄雨水功能的绿地和水体的面积之和为1800m2，场地绿地面积为3000m2，有调蓄雨水功能的绿地和水体面积之和占绿地面积的比例为60%。透水铺装面积为900m2，硬质铺装地面面积为1500m2，硬质铺装地面中透水铺装面积的比例为60%。规划要求透水铺装比例不低于70%，绿地下沉比例不低于60%。';
        window.__gbApplyClauseImport('8.2.5', passTxt, '海绵城市达标段.docx', {}, { quiet: true, replace: true });
        var eP = ev('8.2.5'), oP = window.__gbSt('8.2.5') || {};
        eq(eP.m1_0, '1800', '825p.m1');
        eq(eP.m2_0, '3000', '825p.m2');
        eq(eP.m3_0, '60', '825p.m3');
        eq(eP.m10_0, '900', '825p.m10');
        eq(eP.m11_0, '1500', '825p.m11');
        eq(eP.m12_0, '60', '825p.m12');
        eq((oP.s || [])[0], '5', '825p.s1');
        eq((oP.s || [])[3], '3', '825p.s4');

        /* 8.2.5 本地：纯 Word 表格汇总行（无 m2 单位）也能读；合计 200 / 绿地 400 / 50% 得 3 分，透水 120 / 硬质 200 / 60% 得 3 分 */
        T.docNew();
        var tblTxt = '绿色雨水基础设施统计表\\n序号\\t绿色雨水基础设施类型\\t面积（m2）\\n1\\t雨水花园\\t120\\n2\\t下沉式绿地\\t80\\n合计\\t200\\n场地绿地面积\\t400\\n比例\\t50\\n' +
          '透水铺装面积统计\\n序号\\t透水铺装类型\\t面积（m2）\\n1\\t透水砖\\t90\\n2\\t透水混凝土\\t30\\n硬质铺装总面积\\t200\\n硬质铺装地面中透水铺装面积的比例（%）\\t60';
        window.__gbApplyClauseImport('8.2.5', tblTxt, '海绵城市表格.docx', {}, { quiet: true, replace: true });
        var eT = ev('8.2.5'), oT = window.__gbSt('8.2.5') || {};
        eq(eT.t5_0_2_1, '120', '825t.t5_0');
        eq(eT.t5_1_2_1, '80', '825t.t5_1');
        eq(eT.t5_10_2_1, '200', '825t.t5_10');
        eq(eT.t5_11_2_1, '400', '825t.t5_11');
        eq(eT.t5_12_2_1, '50', '825t.t5_12');
        eq(eT.t14_2_2_1, '30', '825t.t14_2');
        eq(eT.t14_3_2_1, '90', '825t.t14_3');
        eq(eT.t14_7_2_1, '200', '825t.t14_7');
        eq(eT.t14_8_2_1, '60', '825t.t14_8');
        eq(eT.m10_0, '120', '825t.m10');
        eq(eT.m11_0, '200', '825t.m11');
        eq(eT.m12_0, '60', '825t.m12');
        eq((oT.s || [])[0], '3', '825t.s1');
        eq((oT.s || [])[3], '3', '825t.s4');

        /* 8.2.5 AI：报告标签 + 两张表直填，按第二列类型名对行，汇总与判分自动补齐，第 2/3 款人工分保留 */
        T.docNew();
        var stAI = window.__gbSt('8.2.5');
        if (stAI) { stAI.s = ['', '3', '4', '']; }
        var probe = T.aiApplyProbe([{ clause: '8.2.5',
          fields: {
            '有调蓄雨水功能的绿地和水体的面积之和：': 1800,
            '场地绿地面积：': 3000,
            '有调蓄雨水功能的绿地和水体的面积之和占绿地面积的比例：': 60,
            '透水铺装面积之和：': 900,
            '硬质铺装地面面积：': 1500,
            '硬质铺装地面中透水铺装面积的比例：': 60
          },
          tables: [
            { rows: [
              { '绿色雨水基础设施类型': '雨水花园', '面积（m2）': 1000 },
              { '绿色雨水基础设施类型': '下沉绿地', '面积（m2）': 500 },
              { '绿色雨水基础设施类型': '植草沟', '面积（m2）': 300 }
            ] },
            { rows: [
              { '透水铺装类型': '透水砖', '面积（m2）': 600 },
              { '透水铺装类型': '透水混凝土', '面积（m2）': 300 }
            ] }
          ] }]);
        var eA = ev('8.2.5'), oA = window.__gbSt('8.2.5') || {};
        if (!probe || probe.err) fail('ai.err=' + (probe && probe.err));
        if (!probe || !probe.res || !(probe.res.n >= 11)) fail('ai.n=' + JSON.stringify(probe && probe.res && probe.res.n));
        eq(eA.m1_0, '1800', 'ai.m1');
        eq(eA.m2_0, '3000', 'ai.m2');
        eq(eA.m3_0, '60', 'ai.m3');
        eq(eA.m10_0, '900', 'ai.m10');
        eq(eA.m11_0, '1500', 'ai.m11');
        eq(eA.m12_0, '60', 'ai.m12');
        eq(eA.t5_0_2_1, '1000', 'ai.t5_0');
        eq(eA.t5_1_2_1, '500', 'ai.t5_1');
        eq(eA.t5_2_2_1, '300', 'ai.t5_2');
        eq(eA.t14_2_2_1, '300', 'ai.t14_2');
        eq(eA.t14_3_2_1, '600', 'ai.t14_3');
        eq(eA.t5_10_2_1, '1800', 'ai.t5_10');
        eq(eA.t5_11_2_1, '3000', 'ai.t5_11');
        eq(eA.t5_12_2_1, '60', 'ai.t5_12');
        eq(eA.t14_7_2_1, '1500', 'ai.t14_7');
        eq(eA.t14_8_2_1, '60', 'ai.t14_8');
        eq((oA.s || [])[0], '5', 'ai.s1');
        eq((oA.s || [])[1], '3', 'ai.s2');
        eq((oA.s || [])[2], '4', 'ai.s3');
        eq((oA.s || [])[3], '3', 'ai.s4');
        var pr = window.__gbAIPrompt('海绵城市 透水铺装 绿色雨水基础设施 场地绿地面积', '海绵城市设计说明.dwg', 'gpt-4o', null, null, null);
        if (pr.indexOf('8.1.4 / 8.2.5 海绵城市：') < 0 || pr.indexOf('第 2、3 款不要猜分') < 0) fail('prompt.hm');
        if (pr.indexOf('绿色雨水基础设施类型') < 0 || pr.indexOf('透水铺装类型') < 0) fail('prompt.hm.headers');
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok70c3 = !!(r70c3 && !r70c3.__err && r70c3.fails.length === 0);
    report('识别新条文：8.1.4 / 8.2.5 海绵城市（本地文字/纯表格汇总行/陷阱过滤、第 1/4 款判分、AI 标签与两表直填）', ok70c3, JSON.stringify(r70c3));
  } catch (e) { report('8.1.4 / 8.2.5 识别回归', false, String(e && e.stack || e)); }

  /* 70c4. 新增识别条文：9.2.1 供暖空调能耗（复用 7.2.8 计算书，只取供暖空调分项，按参评面积折算年 kWh，按 2024 版 20/30/40/50/60% 判分） */
  try {
    const r70c4 = await run(`(function(){
      try {
        var T = window.__gbTest, out = { fails: [] };
        function ev(id){ var st = window.__gbSt(id); return (st && st.ev) || {}; }
        function fail(m){ out.fails.push(m); }
        function eq(a, b, label){ if (String(a) !== String(b)) fail(label + '=' + JSON.stringify(a) + ' want ' + JSON.stringify(b)); }
        var besi = '工程地点： 深圳市南山区高新科技园南区\\n' +
          '总建筑面积 173242.36 ㎡，本次参评范围为二期产业研发中心及地下室，二期产品研发中心建筑面积 86132.82 ㎡。\\n' +
          '设计建筑\\t参照建筑\\t节能率\\n(kWh/㎡)\\t(kWh/㎡)\\t（%）\\n' +
          '供暖需求(kWh/㎡) 0.00 0.00 0.00 0.00 0.00 0.00\\n供暖 0.00 －\\n供暖合计 0.00 0.00\\n' +
          '供冷需求(kWh/㎡) 11.72 36.45 6.48 31.30 -1.32 84.63\\n供冷 1.32 －\\n供冷电耗 20.46%\\n供冷合计 18.46 23.22\\n' +
          '风机盘管 3.91 5.25\\n风机合计 7.64 8.72\\n采暖空调电耗 25.84 31.93 19.07%\\n' +
          '照明 10.64 12.13\\n建筑综合 35.16 44.06 20.20%\\n9.2.1 降低 40% 得 10 分';

        /* 9.2.1 本地：BESI 明细“设计建筑 / 参照建筑”倒列，按 86132.82㎡ 折年 kWh；照明/需求/盘管/旧版 40% 结论均不取 */
        T.docNew();
        var r921 = window.__gbApplyClauseImport('9.2.1', besi, '7.2.8节能率计算书.pdf', {}, { quiet: true, replace: true });
        var e = ev('9.2.1'), st = window.__gbSt('9.2.1') || {};
        if (!r921 || !(r921.n >= 7)) fail('921.n=' + (r921 && r921.n));
        eq(e.m0_0, '深圳', '921.city');
        eq(e.m0_1, '夏热冬暖', '921.zone');
        eq(e.t2_0_2_1, '0', '921.r0ref');
        eq(e.t2_0_3_1, '0', '921.r0act');
        eq(e.t2_1_2_1, '2000004.08', '921.r1ref');
        eq(e.t2_1_3_1, '1590011.86', '921.r1act');
        eq(e.t2_2_2_1, '751078.19', '921.r2ref');
        eq(e.t2_2_3_1, '658054.74', '921.r2act');
        eq(e.t2_3_2_1, '2750220.94', '921.r3ref');
        eq(e.t2_3_3_1, '2225672.07', '921.r3act');
        eq(e.t2_4_2_1, '/', '921.r4ref');
        eq(e.t2_4_3_1, '19.07', '921.rate');
        eq((st.s || [])[0], '0', '921.s0');
        if (e.t2_3_3_1 === '35.16' || e.t2_3_2_1 === '44.06' || e.t2_3_3_1 === '44.06') fail('921.lighting=' + JSON.stringify(e));

        /* 9.2.1 本地：直接 9.2.1 表（参照/实际列）与元信息；25% 得 10 分，旧版 7.2.8 档位不干扰 */
        T.docNew();
        var direct = '建筑所处城市：深圳；建筑热工气候分区：夏热冬暖；执行的建筑节能标准：GB 55015-2021。\\n' +
          '用能类别\\t单位\\t参照建筑（限值）\\t实际建筑\\n供暖\\tkWh\\t0\\t0\\n供冷\\tkWh\\t2000000\\t1500000\\n风机\\tkWh\\t800000\\t600000\\n' +
          '总能耗\\tkWh\\t2800000\\t2100000\\n能耗降低幅度\\t%\\t/\\t25.0';
        window.__gbApplyClauseImport('9.2.1', direct, '9.2.1已填表.docx', {}, { quiet: true, replace: true });
        var e2 = ev('9.2.1'), st2 = window.__gbSt('9.2.1') || {};
        eq(e2.m0_2, 'GB 55015-2021', '921d.std');
        eq(e2.t2_1_2_1, '2000000', '921d.r1ref');
        eq(e2.t2_1_3_1, '1500000', '921d.r1act');
        eq(e2.t2_3_2_1, '2800000', '921d.r3ref');
        eq(e2.t2_4_3_1, '25', '921d.rate');
        eq((st2.s || [])[0], '10', '921d.s0');

        /* 9.2.1 判分档独立核对：20/30/40/50/60% → 10/15/20/25/30，19.9% → 0 */
        var cases = [[19.9, 0], [20, 10], [30, 15], [40, 20], [50, 25], [60, 30]];
        cases.forEach(function(c){
          T.docNew();
          var txt = '用能类别\\t单位\\t参照建筑（限值）\\t实际建筑\\n总能耗\\tkWh\\t100\\t' + (100 - c[0]) + '\\n能耗降低幅度\\t%\\t/\\t' + c[0];
          window.__gbApplyClauseImport('9.2.1', txt, '阈值.docx', {}, { quiet: true, replace: true });
          var s = (window.__gbSt('9.2.1') || {}).s || [];
          eq(s[0], String(c[1]), '921.阈值' + c[0]);
        });

        /* 9.2.1 无参评面积：7.2.8 表仅有每平米值与 20% 降幅，不硬折 kWh，只填降幅并落 10 分；照明/单位面积总能耗不填 */
        T.docNew();
        var noArea = '工程地点：北京市海淀区\\n建筑分项能耗\\t单位\\t能耗约束值\\t实际能耗\\n' +
          '供暖空调系统能耗\\tkWh/(m2˙a)\\t30\\t24\\n照明系统能耗\\tkWh/(m2˙a)\\t12\\t11\\n单位面积全年总能耗\\tkWh/(m2˙a)\\t42\\t35\\n能耗降低幅度\\t%\\t/\\t20.0';
        var rNo = window.__gbApplyClauseImport('9.2.1', noArea, '7.2.8表.docx', {}, { quiet: true, replace: true });
        var e3 = ev('9.2.1'), st3 = window.__gbSt('9.2.1') || {};
        if (!rNo || !(rNo.n >= 1)) fail('921no.n=' + (rNo && rNo.n));
        if (e3.t2_3_2_1 || e3.t2_3_3_1 || e3.t2_1_2_1) fail('921no.absolute=' + JSON.stringify(e3));
        eq(e3.t2_4_3_1, '20', '921no.rate');
        eq((st3.s || [])[0], '10', '921no.s0');
        if (!rNo || !(rNo.miss || []).some(function(x){ return /参评建筑/.test(x); })) fail('921no.miss=' + JSON.stringify(rNo && rNo.miss));

        /* 9.2.1 AI 直填：模型给源值 + 源单位 kWh/(㎡·a) + 参评面积，自动折算写入两列并判分 */
        T.docNew();
        var probeA = T.aiApplyProbe([{ clause: '9.2.1',
          fields: { '建筑所处城市：': '深圳', '建筑热工气候分区：': '夏热冬暖' },
          tables: [{ '源单位': 'kWh/(㎡·a)', '参评面积': 86132.82, rows: [
            { '用能类别': '供暖', '参照建筑（限值）': 0, '实际建筑': 0 },
            { '用能类别': '供冷', '参照建筑（限值）': 23.22, '实际建筑': 18.46 },
            { '用能类别': '风机', '参照建筑（限值）': 8.72, '实际建筑': 7.64 },
            { '用能类别': '总能耗', '参照建筑（限值）': 31.93, '实际建筑': 25.84 },
            { '用能类别': '能耗降低幅度', '实际建筑': 19.07 }
          ] }] }]);
        var eA = ev('9.2.1'), stA = window.__gbSt('9.2.1') || {};
        if (!probeA || probeA.err) fail('921ai.err=' + (probeA && probeA.err));
        if (!probeA || !probeA.res || !(probeA.res.n >= 4)) fail('921ai.n=' + JSON.stringify(probeA && probeA.res && probeA.res.n));
        eq(eA.t2_1_2_1, '2000004.08', '921ai.r1ref');
        eq(eA.t2_1_3_1, '1590011.86', '921ai.r1act');
        eq(eA.t2_2_2_1, '751078.19', '921ai.r2ref');
        eq(eA.t2_2_3_1, '658054.74', '921ai.r2act');
        eq(eA.t2_3_2_1, '2750220.94', '921ai.r3ref');
        eq(eA.t2_3_3_1, '2225672.07', '921ai.r3act');
        eq(eA.t2_4_2_1, '/', '921ai.r4ref');
        eq(eA.t2_4_3_1, '19.07', '921ai.rate');
        eq(eA.m0_0, '深圳', '921ai.city');
        eq(eA.m0_1, '夏热冬暖', '921ai.zone');
        eq((stA.s || [])[0], '0', '921ai.s0');

        /* 9.2.1 AI 无面积：只给每平米值与 25% 降幅时，不写 kWh，只落降幅并判 10 分，提示缺参评面积 */
        T.docNew();
        var probeB = T.aiApplyProbe([{ clause: '9.2.1', tables: [{ '源单位': 'kWh/(㎡·a)', rows: [
          { '用能类别': '总能耗', '参照建筑（限值）': 30, '实际建筑': 22.5 },
          { '用能类别': '能耗降低幅度', '实际建筑': 25 }
        ] }] }]);
        var eB = ev('9.2.1'), stB = window.__gbSt('9.2.1') || {};
        if (!probeB || probeB.err) fail('921aib.err=' + (probeB && probeB.err));
        if (eB.t2_3_2_1 || eB.t2_3_3_1) fail('921aib.absolute=' + JSON.stringify(eB));
        eq(eB.t2_4_3_1, '25', '921aib.rate');
        eq((stB.s || [])[0], '10', '921aib.s0');
        if (!probeB || !(probeB.res.miss || []).some(function(x){ return /参评面积/.test(x); })) fail('921aib.miss=' + JSON.stringify(probeB && probeB.res && probeB.res.miss));

        /* 提示词：9.2.1 进 C 组、专项口径存在，Excel/计算书命中 7.2.8 和 9.2.1 两条表单 */
        var pr = window.__gbAIPrompt('节能率计算书 建筑能耗 供暖空调系统能耗 采暖空调电耗', '7.2.8节能率计算书.pdf', 'gpt-4o', null, null, null);
        if (pr.indexOf('C 报告标签直填（15 条）') < 0) fail('prompt.c15');
        if (pr.indexOf('9.2.1 供暖空调能耗：') < 0 || pr.indexOf('"源单位"') < 0 || pr.indexOf('参评面积') < 0) fail('prompt.921');
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok70c4 = !!(r70c4 && !r70c4.__err && r70c4.fails.length === 0);
    report('识别新条文：9.2.1 供暖空调能耗（BESI 倒列/7.2.8 表、参评面积折年 kWh、无面积只填降幅、2024 版五档判分、AI 表直填）', ok70c4, JSON.stringify(r70c4));
  } catch (e) { report('9.2.1 识别回归', false, String(e && e.stack || e)); }

  /* 70d. 证明材料汇总表：module 生成 docx 校验 + 菜单导出 payload + 无数据不弹保存框 */
  try {
    const me70 = require('../../desktop/materials-export.js');
    const JSZip70d = require('../../desktop/lib/jszip.min.js');
    const mData70 = {
      projectName: '材料<汇总>&项目', generatedAt: '2026-12-19 10:00',
      matCount: 1, attCount: 1,
      rows: [{ id: '4.1.6', title: '防水<防潮>', materials: '• 建筑设计总说明\n技术要求：A&B', attachments: '• 路径：02/施工图；图号：JS-01' }]
    };
    const mxml70 = me70.buildMaterialsXml(mData70);
    const mbuf70 = await me70.buildMaterialsDocx(mData70);
    const mzip70 = await JSZip70d.loadAsync(mbuf70);
    const mnames70 = Object.keys(mzip70.files);
    const mdoc70 = await mzip70.file('word/document.xml').async('string');
    const mmodOk = mnames70.indexOf('[Content_Types].xml') >= 0 && mnames70.indexOf('word/document.xml') >= 0 &&
      srcHas(mdoc70, "证明材料汇总表") && srcHas(mdoc70, "材料&lt;汇总&gt;&amp;项目") &&
      srcHas(mxml70, "材料<汇总>") === false && srcHas(mdoc70, "4.1.6") && srcHas(mdoc70, "防水&lt;防潮&gt;") &&
      srcHas(mdoc70, "建筑设计总说明") && srcHas(mdoc70, "A&amp;B") && srcHas(mdoc70, "JS-01") &&
      srcHas(mdoc70, "共 1 条条文") && srcHas(mdoc70, "已勾选证明材料 1 项") && srcHas(mdoc70, "附件记录 1 条") &&
      srcHas(mdoc70, "w:orient=\"landscape\"") && srcHas(mdoc70, "<w:tbl>");
    const mxmlEmpty70 = me70.buildMaterialsXml({ projectName: '空项目', rows: [], matCount: 0, attCount: 0 });
    const memptyOk70 = srcHas(mxmlEmpty70, "尚未勾选证明材料") && !srcHas(mxmlEmpty70, "<w:tbl>");

    let mcap70 = null, mcapN70 = 0;
    mocks.materialsExportMock = async payload => { mcap70 = payload; mcapN70++; return { ok: true, path: 'C:\\tmp\\' + payload.fileName, dir: 'C:\\tmp' }; };
    const uiM70 = await run(`(async function(){
      try {
        var T = window.__gbTest; T.docNew(); T.rvSetProj({ name: '材料<汇总>&测试项目' });
        var st = window.__gbSt('4.1.6');
        st.mt = { 0: true, 1: false };
        st.att = [['02 建筑设计/施工图', '建筑设计总说明', 'JS-A-01'], ['   ', '', '']];
        var summary = T.materialsData();
        document.querySelector('[data-export="materials"]').click();
        await new Promise(function(r){ setTimeout(r, 220); });
        var dm = document.getElementById('expDone');
        var out = { summary: summary, doneOpen: !dm.hidden, doneSum: document.getElementById('expDoneSum').textContent,
          doneBody: document.getElementById('expDoneBody').textContent, doneDir: document.getElementById('expDoneDir').textContent };
        document.getElementById('expDoneClose').click();
        T.docNew(); T.rvSetProj({ name: '空项目' });
        T.exportMaterials();
        await new Promise(function(r){ setTimeout(r, 80); });
        out.toast2 = document.getElementById('toast').textContent;
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const mok70d = !!(mmodOk && memptyOk70 && uiM70 && !uiM70.__err &&
      uiM70.summary && uiM70.summary.matCount === 1 && uiM70.summary.attCount === 1 &&
      uiM70.summary.rows.length === 1 && uiM70.summary.rows[0].id === '4.1.6' &&
      /建筑设计总说明/.test(uiM70.summary.rows[0].materials) && /技术要求/.test(uiM70.summary.rows[0].materials) &&
      /路径：02 建筑设计\/施工图；文件名：建筑设计总说明；图号：JS-A-01/.test(uiM70.summary.rows[0].attachments) &&
      mcapN70 === 1 && mcap70 && mcap70.fileName === '材料汇总&测试项目-证明材料汇总表.docx' &&
      mcap70.data && mcap70.data.projectName === '材料<汇总>&测试项目' && mcap70.data.rows.length === 1 &&
      mcap70.data.rows[0].attachments.indexOf('   ') < 0 &&
      uiM70.doneOpen && /已导出 1 份/.test(uiM70.doneSum || '') &&
      /材料汇总&测试项目-证明材料汇总表\.docx/.test(uiM70.doneBody || '') && uiM70.doneDir === '打开文件夹' &&
      /没有已勾选的证明材料或附件记录/.test(uiM70.toast2 || ''));
    report('证明材料汇总表：Word 生成转义/横向/统计 + 菜单按条文汇总已勾选材料和附件行 + 无数据不弹保存框',
      mok70d, JSON.stringify({ mmodOk, memptyOk70, uiM70, mcap70, mcapN70 }));
  } catch (e) { report('证明材料汇总表导出', false, String(e && e.stack || e)); }
  finally { mocks.materialsExportMock = null; }

  /* 70e. 清空表格/删除楼栋表：确认取消不生效；确认后 Toast 撤销恢复状态（含联动条文） */
  try {
    const ui70e = await run(`(async function(){
      var T = window.__gbTest, out = {}, origConfirm = window.confirm;
      try {
        T.docNew();
        location.hash = '#/c/7/7.1.6';
        await new Promise(function(r){ setTimeout(r, 260); });
        var btn = document.getElementById('evClear');
        out.btn = !!btn;
        if (!btn) return out;
        var ans = false, msgs = [];
        window.confirm = function(m){ msgs.push(String(m || '')); return ans; };
        btn.click();
        out.cancelSame = JSON.stringify(window.__gbSt('7.1.6').ev) === '{}';
        out.cancelAct = !!document.querySelector('.toast-act');
        var st0 = window.__gbSt('7.1.6');
        st0.ev = { t2_0_1_1: '乘客电梯', t2_0_2_1: '3', n4: '垂直电梯 3 台' };
        ans = true; btn.click();
        out.cleared = JSON.stringify(window.__gbSt('7.1.6').ev);
        var act = document.querySelector('.toast-act');
        out.actText = act ? act.textContent : '';
        if (act) act.click();
        out.undo = JSON.stringify(window.__gbSt('7.1.6').ev);
        out.toastUndo = document.getElementById('toast').textContent;
        out.confirmMsgs = msgs;

        T.docNew();
        var s612 = window.__gbSt('6.1.2'), s621 = window.__gbSt('6.2.1');
        s612.ev = { o2_0: '1', m3_0: '2' }; s621.ev = { t6_0_0_1: 'x' };
        location.hash = '#/c/6/6.1.2';
        await new Promise(function(r){ setTimeout(r, 260); });
        window.confirm = function(){ return true; };
        document.getElementById('evClear').click();
        out.linkCleared = (JSON.stringify(window.__gbSt('6.1.2').ev) === '{}' && JSON.stringify(window.__gbSt('6.2.1').ev) === '{}');
        var act2 = document.querySelector('.toast-act'); if (act2) act2.click();
        out.linkUndo = { a: JSON.stringify(window.__gbSt('6.1.2').ev), b: JSON.stringify(window.__gbSt('6.2.1').ev) };

        T.docNew();
        var s728 = window.__gbSt('7.2.8');
        s728.tb728 = ['main', 'g1'];
        s728.ev = { g728_g1_name: '2栋', g728_g1_pct: '12' };
        location.hash = '#/c/7/7.2.8';
        await new Promise(function(r){ setTimeout(r, 260); });
        var del = document.querySelector('.tb728-del');
        out.del728 = !!del;
        window.confirm = function(){ return ans; };
        ans = false; if (del) del.click();
        out.del728Cancel = JSON.stringify(window.__gbSt('7.2.8').tb728);
        ans = true; if (del) del.click();
        out.del728Gone = JSON.stringify(window.__gbSt('7.2.8').tb728) + '|' + ('g728_g1_name' in (window.__gbSt('7.2.8').ev || {}));
        var act3 = document.querySelector('.toast-act'); if (act3) act3.click();
        out.del728Undo = JSON.stringify(window.__gbSt('7.2.8').tb728) + '|' + ((window.__gbSt('7.2.8').ev || {}).g728_g1_name || '');

        T.docNew();
        var s724 = window.__gbSt('7.2.4');
        s724.tb724 = ['main', 'g1'];
        s724.ev = { g724_g1_name: '2栋', g724_g1_0_2_1: '0.45' };
        location.hash = '#/c/7/7.2.4';
        await new Promise(function(r){ setTimeout(r, 260); });
        var del4 = document.querySelector('.tb724-del');
        out.del724 = !!del4;
        ans = true; if (del4) del4.click();
        out.del724Gone = JSON.stringify(window.__gbSt('7.2.4').tb724) + '|' + ('g724_g1_name' in (window.__gbSt('7.2.4').ev || {}));
        var act4 = document.querySelector('.toast-act'); if (act4) act4.click();
        out.del724Undo = JSON.stringify(window.__gbSt('7.2.4').tb724) + '|' + ((window.__gbSt('7.2.4').ev || {}).g724_g1_name || '');
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
      finally { window.confirm = origConfirm; }
    })()`);
    const u = ui70e || {};
    const ok70e = !!(ui70e && !ui70e.__err && u.btn && u.cancelSame && !u.cancelAct &&
      u.cleared === '{}' && u.actText === '撤销' && u.undo === JSON.stringify({ t2_0_1_1: '乘客电梯', t2_0_2_1: '3', n4: '垂直电梯 3 台' }) &&
      /已撤销/.test(u.toastUndo || '') && u.confirmMsgs && /确定清空/.test(u.confirmMsgs[0] || '') && /撤销/.test(u.confirmMsgs[0] || '') &&
      u.linkCleared && u.linkUndo && u.linkUndo.a === JSON.stringify({ o2_0: '1', m3_0: '2' }) && u.linkUndo.b === JSON.stringify({ t6_0_0_1: 'x' }) &&
      u.del728 && u.del728Cancel === '["main","g1"]' && u.del728Gone === '["main"]|false' && u.del728Undo === '["main","g1"]|2栋' &&
      u.del724 && u.del724Gone === '["main"]|false' && u.del724Undo === '["main","g1"]|2栋');
    report('清空表格/删楼栋表：确认取消不动数据 + 确认后 8 秒 Toast 撤销恢复表格/楼栋表/联动条文',
      ok70e, JSON.stringify(ui70e));
  } catch (e) { report('清空表格确认与单步撤销', false, String(e && e.stack || e)); }

  /* 70f. 单步撤销绑定原报告标签：切到别的报告后点撤销不得覆盖当前数据 */
  try {
    const undoCross = await run(`(async function(){
      var T = window.__gbTest, out = {}, origConfirm = window.confirm;
      try {
        T.docNew();
        var iA = T.docList().filter(function(d){ return d.active; })[0].i;
        window.__gbSt('7.1.6').ev = { t2_0_1_1: '电梯A', n4: 'A备注' };
        T.docNew();
        var iB = T.docList().filter(function(d){ return d.active; })[0].i;
        window.__gbSt('7.1.6').ev = { t2_0_1_1: '电梯B', n4: 'B备注' };
        var msgs = [], ans = true;
        window.confirm = function(m){ msgs.push(String(m || '')); return ans; };
        T.docSwitch(iA);
        location.hash = '#/c/7/7.1.6';
        await new Promise(function(r){ setTimeout(r, 240); });
        document.getElementById('evClear').click();
        out.aCleared = JSON.stringify(window.__gbSt('7.1.6').ev);
        T.docSwitch(iB);
        var bBefore = JSON.stringify(window.__gbSt('7.1.6').ev);
        ans = false;
        var act = document.querySelector('.toast-act');
        out.hasAct = !!act;
        if (act) act.click();
        out.cancelMsg = msgs[msgs.length - 1] || '';
        out.bAfterCancel = JSON.stringify(window.__gbSt('7.1.6').ev);
        out.bCancelSame = bBefore === out.bAfterCancel;

        T.docSwitch(iA);
        location.hash = '#/c/7/7.1.6';
        await new Promise(function(r){ setTimeout(r, 240); });
        window.__gbSt('7.1.6').ev = { t2_0_1_1: '电梯A2', n4: 'A2备注' };
        ans = true;
        document.getElementById('evClear').click();
        T.docSwitch(iB);
        window.__gbSt('7.1.6').ev = { t2_0_1_1: '电梯B2', n4: 'B2备注' };
        var act2 = document.querySelector('.toast-act');
        if (act2) act2.click();
        out.afterSwitchIdx = T.docList().filter(function(d){ return d.active; })[0].i;
        out.expectIdx = iA;
        out.aRestored = JSON.stringify(window.__gbSt('7.1.6').ev);
        T.docSwitch(iB);
        out.bAfterSwitchUndo = JSON.stringify(window.__gbSt('7.1.6').ev);
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
      finally { window.confirm = origConfirm; }
    })()`);
    const ux = undoCross || {};
    const okUndoCross = !!(undoCross && !undoCross.__err && ux.aCleared === '{}' && ux.hasAct &&
      ux.bCancelSame && /另一份报告/.test(ux.cancelMsg || '') &&
      ux.afterSwitchIdx === ux.expectIdx && ux.aRestored === JSON.stringify({ t2_0_1_1: '电梯A2', n4: 'A2备注' }) &&
      ux.bAfterSwitchUndo === JSON.stringify({ t2_0_1_1: '电梯B2', n4: 'B2备注' }));
    report('单步撤销绑定原报告标签：跨标签点撤销不会覆盖当前报告，确认后切回原报告才恢复',
      okUndoCross, JSON.stringify(undoCross));
  } catch (e) { report('单步撤销跨标签隔离回归', false, String(e && e.stack || e)); }

  /* 70g. PDF 局部导入：未解析条文/选项组保留原数据，命中未勾选组才清空，缺条文不向后借用 */
  try {
    const pdfPart = await run(`(function(){
      var T = window.__gbTest, out = {};
      try {
        T.docNew();
        var s611 = window.__gbSt('6.1.1'), s612 = window.__gbSt('6.1.2'), s621 = window.__gbSt('6.2.1');
        s611.ev = { o2_0: '1', o4_0: '1', keep: 'x' };
        s611.recSnap = { d: 's611', s: '' }; s611.recProv = [{ bid: 'p611' }]; s611.recField = { o2_0: { b: 'p611', v: '1' } };
        s612.ev = { o2_0: '1', o2_1: '1', o6_0: '1', keep: 'y' };
        s612.recSnap = { d: 's612', s: '' }; s612.recProv = [{ bid: 'p612' }]; s612.recField = { o2_0: { b: 'p612', v: '1' } };
        s621.ev = { o2_0: '1', keep: 'z' };
        s621.recSnap = { d: 's621', s: '' }; s621.recProv = [{ bid: 'p621' }]; s621.recField = { keep: { b: 'p621', v: 'z' } };
        var pdf = ['6.1.1 控制项', '□是 □否', '6.1.2 控制项', '√是 □否'].join('\\n');
        var r = window.__gbParsePdf(pdf);
        var by = {}, m = {};
        window.GB_DATA.clauses.forEach(function(c){ by[c.id] = c; });
        var sum = window.GBReportIO.importSummary(r, false, { BY: by });
        window.__gbApplyImported(r, false, { silent: true });
        out.after611 = window.__gbSt('6.1.1');
        out.after612 = window.__gbSt('6.1.2');
        out.after621 = window.__gbSt('6.2.1');
        out.sum = sum;
        var pdf2 = ['6.1.1 控制项', '□是 □否', '6.2.2 评分项', '√是 □否'].join('\\n');
        var r2 = window.__gbParsePdf(pdf2);
        out.miss612 = r2.c['6.1.2'] || {};
        out.miss622 = r2.c['6.2.2'] || {};
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const pp = pdfPart || {};
    const e611 = pp.after611 && pp.after611.ev || {};
    const e612 = pp.after612 && pp.after612.ev || {};
    const e621 = pp.after621 && pp.after621.ev || {};
    const okPdfPart = !!(pdfPart && !pdfPart.__err &&
      e611.o4_0 === '1' && e611.keep === 'x' && !('o2_0' in e611) && !('o2_1' in e611) &&
      !pp.after611.recSnap && !pp.after611.recProv && !pp.after611.recField &&
      e612.o2_0 === true && !('o2_1' in e612) && e612.o6_0 === '1' && e612.keep === 'y' &&
      !pp.after612.recSnap && !pp.after612.recProv && !pp.after612.recField &&
      e621.o2_0 === '1' && e621.keep === 'z' && !!(pp.after621.recSnap && pp.after621.recProv && pp.after621.recField) &&
      pp.sum && pp.sum.clauses === 2 && pp.sum.ev === 1 &&
      !(pp.miss612.ev && pp.miss612.ev.o2_0) && !!(pp.miss622.ev && pp.miss622.ev.o1_0 === true));
    report('PDF 部分导入只覆盖命中项：未解析条文/选项组保留旧勾选和识别来源，命中未勾选组才清空，缺条文不吞后一条选项',
      okPdfPart, JSON.stringify(pdfPart));
  } catch (e) { report('PDF 局部导入只覆盖命中项回归', false, String(e && e.stack || e)); }

  /* 70h. 7.2.4 / 7.2.8 手工填写与重新计算不得伪造识别快照；真正识别后修改数据仍要提醒 */
  try {
    const manual724 = await run(`(function(){
      var T = window.__gbTest, out = {};
      T.docNew();
      var s724 = window.__gbSt('7.2.4');
      s724.ev = { t3_2_2_1: '100', t3_2_3_1: '80' };
      T.t724RescoreLoad(s724);
      out.snap724a = !!s724.recSnap;
      s724.ev.t3_2_3_1 = '85';
      T.t724RescoreLoad(s724);
      out.snap724b = !!s724.recSnap;
      out.score724 = s724.s && s724.s[6];
      var s728 = window.__gbSt('7.2.8');
      s728.ev = { t2_2_2_1: '100', t2_2_3_1: '80' };
      T.t728Rescore(s728);
      out.snap728a = !!s728.recSnap;
      s728.ev.t2_2_3_1 = '85';
      T.t728Rescore(s728);
      out.snap728b = !!s728.recSnap;
      out.score728 = s728.s && s728.s[0];
      var chk0 = T.exportPrecheck('self');
      out.staleManual = (chk0.items || []).filter(function(x){ return /7\\.2\\.[48] 识别后修改了数据/.test(x.title || ''); }).map(function(x){ return x.title; });
      var before724 = T.recSnapBefore(['7.2.4']);
      s724.ev.t3_2_3_1 = '80';
      T.t724RescoreLoad(s724);
      T.recSnapAfter(['7.2.4'], before724);
      out.snapAfterRec = !!s724.recSnap;
      s724.ev.t3_2_3_1 = '82';
      T.t724RescoreLoad(s724);
      var chk1 = T.exportPrecheck('self');
      out.staleAfterRec = (chk1.items || []).filter(function(x){ return /7\\.2\\.4 识别后修改了数据/.test(x.title || ''); }).map(function(x){ return x.title; });
      T.docNew();
      return out;
    })()`);
    const okManual724 = !!(manual724 && !manual724.__err &&
      manual724.snap724a === false && manual724.snap724b === false && manual724.score724 === '10' &&
      manual724.snap728a === false && manual724.snap728b === false && manual724.score728 === '10' &&
      manual724.staleManual && manual724.staleManual.length === 0 &&
      manual724.snapAfterRec === true &&
      manual724.staleAfterRec && manual724.staleAfterRec.length === 1 &&
      /7\.2\.4 识别后修改了数据，得分未更新/.test(manual724.staleAfterRec[0]));
    report('7.2.4 / 7.2.8 手工填写重算不产生“识别后修改了数据”误报，真实识别后修改仍提醒',
      okManual724, JSON.stringify(manual724));
  } catch (e) { report('7.2.4 / 7.2.8 手工填写识别快照回归', false, String(e && e.stack || e)); }

  /* 70i. 保存前大小上限与自动备份失败提示：超 120MB 不写盘；备份失败必须返回 backupWarning 并展示 */
  try {
    const PS70i = require('../../desktop/project-save.js');
    const EXT70i = require('../../desktop/extract.js');
    const over70i = PS70i.checkProjectContent('abcd', 3);
    const eq70i = PS70i.checkProjectContent('项目', 6);
    const overUtf70i = PS70i.checkProjectContent('项目x', 6);
    const bakMsg70i = PS70i.backupFailureText(Object.assign(new Error('文件超过备份大小上限'), { code: 'GB_BACKUP_TOO_LARGE' }));
    const bakMsg270i = PS70i.backupFailureText(new Error('EACCES: permission denied'));
    const wf70i = EXT70i.warningFields({ warnings: ['扫描页有 2 页未完成识别（第 3、5 页）'], ocrFailed: [3, 5], pages: 5, read: 3, ocrCapped: true });
    const mainSrc70i = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const mainOk70i = srcHas(mainSrc70i, 'PROJECT_SAVE.checkProjectContent(content, MAX_TEXT_FILE)') &&
      srcHas(mainSrc70i, 'backupWarning = PROJECT_SAVE.backupFailureText(errBak)') &&
      srcHas(mainSrc70i, 'backupWarning: backupWarning') &&
      srcHas(mainSrc70i, 'warningFields(r)') &&
      srcHas(mainSrc70i, 'warningFields(rr)');
    mocks.saveProjectMock = async () => ({ ok: true, path: 'C:/tmp/备份提示.gbr', backupWarning: '旧版本自动备份失败：磁盘已满' });
    const saveWarn70i = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      var s = window.__gbSt('7.1.1'); s.ev = s.ev || {}; s.ev.__save_warn = '1'; T.touch();
      T.docSave(false);
      await new Promise(function(r){ setTimeout(r, 180); });
      return { toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    mocks.saveProjectMock = null;
    const ok70i = !!(over70i && over70i.ok === false && over70i.bytes === 4 &&
      eq70i && eq70i.ok === true && eq70i.bytes === 6 &&
      overUtf70i && overUtf70i.ok === false && overUtf70i.bytes === 7 &&
      /自动备份大小上限/.test(bakMsg70i) && /自动备份失败：EACCES/.test(bakMsg270i) &&
      wf70i.warnings.length === 1 && wf70i.ocrFailed.join(',') === '3,5' && wf70i.pages === 5 && wf70i.read === 3 && wf70i.ocrCapped === true &&
      mainOk70i && saveWarn70i && /已保存/.test(saveWarn70i.toast) && /旧版本自动备份失败：磁盘已满/.test(saveWarn70i.toast));
    report('保存前校验 120MB 上限并透传自动备份失败提醒（主进程 helper + 50378 保存提示）',
      ok70i, JSON.stringify({ over70i, eq70i, overUtf70i, bakMsg70i, bakMsg270i, wf70i, mainOk70i, saveWarn70i }));
  } catch (e70i) { report('保存大小上限与备份提醒回归', false, String(e70i && e70i.stack || e70i)); }

  /* 70j. 50378 导入历史报告：主进程返回的读取/OCR 警告必须显示在导入预览 */
  try {
    mocks.pickReportMock = async () => ({
      ok: true, path: 'C:/tmp/扫描提醒.pdf',
      pdfText: '项目名称：扫描提醒项目\n建设单位：测试建设单位\n绿色建筑自评价报告',
      warnings: ['扫描页有 2 页未完成识别（第 3、5 页），内容可能缺失'],
      ocrFailed: [3, 5], pages: 5, read: 3, ocrCapped: false
    });
    const prev70j = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      location.hash = '#/';
      await new Promise(function(r){ setTimeout(r, 220); });
      var b = document.getElementById('btnImportReport');
      if (b) b.click();
      await new Promise(function(r){ setTimeout(r, 260); });
      var root = document.getElementById('impPreview'), body = document.getElementById('ipvBody');
      var out = { hidden: root ? root.hidden : null, hasWarn: !!document.querySelector('#ipvBody .ipv-read-warn'),
        text: body ? body.textContent : '' };
      var x = document.getElementById('ipvX'); if (x) x.click();
      return out;
    })()`);
    mocks.pickReportMock = null;
    report('50378 导入 PDF 预览显示扫描页未完成识别等读取提醒',
      !!(prev70j && prev70j.hidden === false && prev70j.hasWarn &&
        /文件读取提醒/.test(prev70j.text) && /第 3、5 页/.test(prev70j.text)),
      JSON.stringify(prev70j));
  } catch (e70j) { mocks.pickReportMock = null; report('导入预览读取提醒回归', false, String(e70j && e70j.stack || e70j)); }

  /* 71. 深圳专篇技术措施：7.2.14 公建装修部位、9.2.9 承保范围、除零与缺省值、withUnit 全角/中文单位 */
  try {
    const fix71 = await run(`(function(){
      try {
        var T = window.__gbTest, out = {};
        T.docNew();
        function build(id, ev, bt) {
          T.szApplyDesc({ type: bt === 'r' ? '住宅建筑' : '公共建筑' });
          var st = window.__gbSt(id);
          st.ev = ev || {};
          return T.szNarrative(id) || '';
        }
        out.p7214 = build('7.2.14', { mc3_0: '1', mc3_1: '1', m4_0: '10000', m4_1: '5000', m4_2: '50' }, 'p');
        out.i929 = build('9.2.9', { o1_0: '1', o7_0: '1', m8_0: '地基基础工程、主体结构工程' }, 'p');
        out.z518a = build('5.1.8', { m5_0: '0', m6_0: '0' }, 'p');
        out.z518b = build('5.1.8', { m5_0: '0', m6_0: '5' }, 'p');
        out.z5211a = build('5.2.11', { m1_0: '0', m2_0: '0' }, 'p');
        out.z5211b = build('5.2.11', { m1_0: '0', m2_0: '5' }, 'p');
        out.n518 = build('5.1.8', { m5_0: '100', m6_0: '50', m7_0: '50％' }, 'p');
        out.u7215 = build('7.2.15', { m2_0: '100' }, 'p');
        out.u813 = build('8.1.3', { m29_2: '30' }, 'p');
        out.u7216 = build('7.2.16', { m3_0: '3种' }, 'p');
        out.u811 = build('8.1.1', { m4_0: '2小时' }, 'r');
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok71 = !!(fix71 && !fix71.__err &&
      /所有部位、公共部位/.test(fix71.p7214 || '') &&
      /绿色建筑性能保险承保范围包括地基基础工程、主体结构工程/.test(fix71.i929 || '') && !/赔偿金额|万元/.test(fix71.i929 || '') &&
      !/NaN|Infinity/.test(fix71.z518a || '') && !/NaN|Infinity/.test(fix71.z518b || '') &&
      !/NaN|Infinity/.test(fix71.z5211a || '') && !/NaN|Infinity/.test(fix71.z5211b || '') &&
      /比例为50％/.test(fix71.n518 || '') && !/50％%/.test(fix71.n518 || '') &&
      !/—%/.test(fix71.u7215 || '') && /占比为—/.test(fix71.u7215 || '') &&
      !/—㎡/.test(fix71.u813 || '') && /屋顶可绿化面积为—，屋顶绿化面积为—，屋顶绿化比例为30%/.test(fix71.u813 || '') &&
      /3种/.test(fix71.u7216 || '') && !/3种种/.test(fix71.u7216 || '') &&
      /2小时/.test(fix71.u811 || '') && !/2小时小时/.test(fix71.u811 || ''));
    report('深圳专篇技术措施修复：7.2.14 公建装修部位、9.2.9 承保范围文案、除零 NaN/Infinity、缺省值与中文/全角单位不重复',
      ok71, JSON.stringify(fix71));
  } catch (e) { report('深圳专篇技术措施修复回归', false, String(e && e.stack || e)); }

  /* 72. 模板引擎/模板库/导出排版：驼峰占位符、AI 合并列偏移、meta 损坏回退、keepNext 隔空段、封面多行累加、自闭合段落、WebP/EXIF、孤立图片 */
  try {
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const TPL = require('../../desktop/template-engine.js');
    const STORE = require('../../desktop/template-store.js');
    const DOCX = require('../../desktop/docx-engine.js');
    const RV = require('../../desktop/review-engine.js');
    function xp72(t) { return '<w:p><w:r><w:t xml:space="preserve">' + String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</w:t></w:r></w:p>'; }
    function xc72(t) { return '<w:tc>' + xp72(t) + '</w:tc>'; }
    function xr72(cells) { return '<w:tr>' + cells.map(xc72).join('') + '</w:tr>'; }

    /* 驼峰 project.* 占位符：分析支持、解析取值与 fillBuffer 输出 */
    const xmlPh = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      xp72('面积：{{project.areaTotal}}；审图：{{project.reviewUnit}}；层数：{{project.floorsAbove}}；单位：{{建设单位}}') +
      '</w:body></w:document>';
    const zipPh = new JSZip(); zipPh.file('word/document.xml', xmlPh);
    const bufPh = await zipPh.generateAsync({ type: 'nodebuffer' });
    const tplPhFile = path.join(PROFILE, 'tpl72-ph.docx'); fs.writeFileSync(tplPhFile, bufPh);
    const sem72 = { project: { name: '测试项目', areaTotal: '36000', reviewUnit: '审图单位A', floorsAbove: '16', builder: '建设单位B' }, summary: {}, clauses: { '5.1.1': { kind: 'score', score: 12, title: '室内空气', measure: '采用环保措施', materials: ['检测报告'] } } };
    const anPh = await TPL.analyzeBuffer(bufPh);
    const frPh = await TPL.fillBuffer(bufPh, 'self', sem72);
    const zPh = await JSZip.loadAsync(frPh.buf);
    const outPh = await zPh.file('word/document.xml').async('string');
    const valsPh = TPL._internals.makeValues('self', sem72);
    const tokPh = { area: TPL._internals.resolveToken('project.areaTotal', valsPh), unit: TPL._internals.resolveToken('project.reviewUnit', valsPh), floors: TPL._internals.resolveToken('project.floorsAbove', valsPh) };
    const phOk = anPh.summary.placeholders === 4 && anPh.summary.supportedPlaceholders === 4 &&
      tokPh.area === '36000' && tokPh.unit === '审图单位A' && tokPh.floors === '16' &&
      srcHas(outPh, "面积：36000") && srcHas(outPh, "审图：审图单位A") && srcHas(outPh, "层数：16") && srcHas(outPh, "单位：建设单位B");

    /* AI 映射条文表：表头 4 列、数据行只有 3 个单元格（首列纵向合并），按右对齐偏移写入 */
    const tbl72 = '<w:tbl>' + xr72(['序号', '条文号', '得分', '技术措施']) + xr72(['5.1.1', '', '']) + '</w:tbl>';
    const stats72 = { aiTables: 0, aiClauseRows: 0, clauseRows: 0, clauseCells: 0 };
    const mapped72 = TPL._internals.editClauseTableMapped(tbl72, valsPh, { mode: 'row', headerRow: 0, clauseCol: 1, columns: { score: 2, measure: 3 } }, stats72, null);
    const grid72 = TPL._internals.tableGrid(mapped72).map(function (r) { return r.join('|'); });
    const mapOk = grid72[1] === '5.1.1|12|采用环保措施' && stats72.aiTables === 1;

    /* 损坏 meta.json：列表显示与 getActiveTemplate 都必须回退内置模板 */
    const corruptDir = path.join(PROFILE, 'tpl72-corrupt');
    const added72 = await STORE.addTemplate(corruptDir, 'self', tplPhFile, '损坏测试模板');
    STORE.setActive(corruptDir, 'self', added72.template.id);
    fs.writeFileSync(path.join(corruptDir, 'docx-templates', 'self', added72.template.id, 'meta.json'), '{broken', 'utf8');
    const l72 = STORE.listTemplates(corruptDir, 'self');
    const actList72 = l72.filter(function (x) { return x.active; })[0] || {};
    const actGet72 = STORE.getActiveTemplate(corruptDir, 'self');
    const store72Ok = added72.ok && actList72.id === 'builtin' && actGet72.builtin === true && actGet72.id === 'builtin';

    /* 效果图 keepNext：图注与图片表格之间隔一个空段时，图注和空段都要加 keepNext */
    const imgTbl72 = '<w:tbl><w:tr><w:tc><w:p><w:r><w:drawing><wp:inline><wp:extent cx="3600000" cy="2400000"/><wp:docPr id="1" name="image_gb_1.png"/></wp:inline></w:drawing></w:r></w:p></w:tc></w:tr></w:tbl>';
    const xmlImg72 = '<w:document><w:body>' + xp72('图1 项目效果图') + '<w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr></w:p>' + imgTbl72 + '</w:body></w:document>';
    const outImg72 = DOCX._fixImageBlocks(xmlImg72);
    const parasImg72 = DOCX.indexParas(outImg72).map(function (r) { return outImg72.slice(r[0], r[1]); });
    const keepOk = /<w:keepNext\b/.test(parasImg72[0] || '') && /<w:keepLines\b/.test(parasImg72[0] || '') && /<w:keepNext\b/.test(parasImg72[1] || '') && /<w:keepNext\b/.test(parasImg72[2] || '') === false;
    /* 效果图框行高：模板预留行高（工业 6333twips）大于图片时保持模板高度，不得压扁；图片更高时才用 atLeast 撑高 */
    const boxTpl72 = function (h) { return '<w:tbl><w:tr><w:trPr><w:trHeight w:val="' + h + '"/></w:trPr><w:tc><w:p><w:r><w:drawing><wp:inline><wp:extent cx="3600000" cy="2400000"/><wp:docPr id="1" name="image_gb_1.png"/></wp:inline></w:drawing></w:r></w:p></w:tc></w:tr></w:tbl>'; };
    const outImgBoxKeep72 = DOCX._fixImageBlocks('<w:document><w:body>' + boxTpl72(6333) + '</w:body></w:document>');
    const outImgBoxGrow72 = DOCX._fixImageBlocks('<w:document><w:body>' + boxTpl72(2000) + '</w:body></w:document>');
    const imgBoxOk = srcHas(outImgBoxKeep72, '<w:trHeight w:val="6333"/>') && !/w:val="3960"/.test(outImgBoxKeep72) &&
      srcHas(outImgBoxGrow72, '<w:trHeight w:val="3960" w:hRule="atLeast"/>');
    /* 封面参与单位多行（<w:br/> 软换行或多段落）时标签行顶对齐，单行字段保持模板居中 */
    const tc72 = function (txt) { return '<w:tc><w:tcPr><w:tcW w:w="6364" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>' + txt + '</w:tc>'; };
    const p72 = function (inner) { return '<w:p><w:r><w:t>' + inner + '</w:t></w:r></w:p>'; };
    const coverVaXml72 = '<w:document><w:body><w:tbl>' +
      '<w:tr>' + tc72(p72('参与单位名称：')) + tc72('<w:p><w:r><w:t>单位甲</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>单位乙</w:t></w:r></w:p>') + '</w:tr>' +
      '<w:tr>' + tc72(p72('申报单位名称：')) + tc72(p72('单位甲')) + '</w:tr>' +
      '<w:tr>' + tc72(p72('项目名称：')) + tc72(p72('项目甲') + p72('项目乙')) + '</w:tr>' +
      '</w:tbl></w:body></w:document>';
    const outCoverVa72 = DOCX._fixCoverVAlign(coverVaXml72);
    const vaRows72 = (outCoverVa72.match(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g) || []);
    const coverVaOk = vaRows72.length === 3 &&
      (vaRows72[0].match(/<w:vAlign w:val="top"\/>/g) || []).length === 2 &&
      (vaRows72[1].match(/<w:vAlign w:val="center"\/>/g) || []).length === 2 &&
      (vaRows72[2].match(/<w:vAlign w:val="top"\/>/g) || []).length === 2;

    /* 封面多行估算：同一单元格 4 个段落应累加为 4 行（旧逻辑取最大值只得 1 行，不会触发行距收紧） */
    function cpara72(t) { return '<w:p><w:pPr><w:spacing w:line="288" w:lineRule="auto"/></w:pPr><w:r><w:t>' + t + '</w:t></w:r></w:p>'; }
    function crow72(n) { return '<w:tr><w:tc>' + cpara72('参与单位') + '</w:tc><w:tc>' + Array.from({ length: n }).map(function () { return cpara72('单位名称'); }).join('') + '</w:tc></w:tr>'; }
    const coverXml72 = '<w:document><w:body><w:tbl>' + crow72(1) + crow72(1) + crow72(4) + '</w:tbl>' +
      '<w:p></w:p><w:p></w:p><w:p></w:p><w:p></w:p>' + xp72('深圳市绿色建筑协会 编制 V5.0') + '</w:body></w:document>';
    const outCover72 = DOCX._fitCover(coverXml72, coverXml72);
    const coverOk = srcHas(outCover72, "<w:snapToGrid w:val=\"0\"/>");

    /* 自闭合 <w:p .../>：内容必须写进段落内部，不能落在标签外 */
    const scCell72 = DOCX.setCellText('<w:tc><w:p w:rsidR="1"/></w:tc>', '测试值');
    const scPpr72 = DOCX._pprEnsureInPara('<w:p w:rsidR="1"/>', ['<w:keepNext/>']);
    const scRep72 = DOCX._replaceParaText('<w:p w:rsidR="1"/>', '替换值');
    const scAll72 = DOCX._paraAllText('<w:p w:rsidR="1"/>', '整段值');
    const scOk = srcHas(scCell72, "<w:p w:rsidR=\"1\"><w:r>") && srcHas(scCell72, "</w:t></w:r></w:p></w:tc>") && !srcHas(scCell72, "/><w:r>") &&
      srcRe(scPpr72, /<w:p w:rsidR="1"><w:pPr><w:keepNext\/><\/w:pPr><\/w:p>$/) &&
      srcHas(scRep72, "<w:p w:rsidR=\"1\"><w:r>") && !srcHas(scRep72, "/><w:r>") &&
      srcHas(scAll72, "<w:p w:rsidR=\"1\"><w:r>") && srcRe(scAll72, /<\/w:p>$/) && !srcHas(scAll72, "/><w:r>");

    /* 审查报告图片尺寸：WebP 三种格式解析，JPEG 按 EXIF orientation=6 交换宽高 */
    const isz = RV._test.imageSize;
    const wpX = Buffer.alloc(30); wpX.write('RIFF', 0, 'ascii'); wpX.writeUInt32LE(22, 4); wpX.write('WEBP', 8, 'ascii'); wpX.write('VP8X', 12, 'ascii'); wpX.writeUInt32LE(10, 16);
    let wm = 800 - 1, hm = 600 - 1; wpX[24] = wm & 255; wpX[25] = (wm >> 8) & 255; wpX[26] = (wm >> 16) & 255; wpX[27] = hm & 255; wpX[28] = (hm >> 8) & 255; wpX[29] = (hm >> 16) & 255;
    const wpL = Buffer.alloc(25); wpL.write('RIFF', 0, 'ascii'); wpL.writeUInt32LE(17, 4); wpL.write('WEBP', 8, 'ascii'); wpL.write('VP8L', 12, 'ascii'); wpL.writeUInt32LE(5, 16); wpL[20] = 0x2f;
    wpL.writeUInt32LE(((1024 - 1) | ((768 - 1) << 14)) >>> 0, 21);
    const wpY = Buffer.alloc(30); wpY.write('RIFF', 0, 'ascii'); wpY.writeUInt32LE(22, 4); wpY.write('WEBP', 8, 'ascii'); wpY.write('VP8 ', 12, 'ascii'); wpY.writeUInt32LE(10, 16);
    wpY[23] = 0x9d; wpY[24] = 0x01; wpY[25] = 0x2a; wpY.writeUInt16LE(640, 26); wpY.writeUInt16LE(480, 28);
    function jpg72(ori, w, h) {
      const app1 = Buffer.alloc(36);
      app1[0] = 0xFF; app1[1] = 0xE1; app1.writeUInt16BE(34, 2); app1.write('Exif\0\0', 4, 'ascii');
      const t = 10;
      app1[t] = 0x49; app1[t + 1] = 0x49; app1[t + 2] = 0x2A; app1[t + 3] = 0; app1.writeUInt32LE(8, t + 4); app1.writeUInt16LE(1, t + 8);
      const e = t + 10; app1.writeUInt16LE(0x0112, e); app1.writeUInt16LE(3, e + 2); app1.writeUInt32LE(1, e + 4); app1.writeUInt16LE(ori, e + 8);
      const sof = Buffer.alloc(19); sof[0] = 0xFF; sof[1] = 0xC0; sof.writeUInt16BE(17, 2); sof[4] = 8; sof.writeUInt16BE(h, 5); sof.writeUInt16BE(w, 7); sof[9] = 3;
      return Buffer.concat([Buffer.from([0xFF, 0xD8]), app1, sof]);
    }
    const szX = isz(wpX), szL = isz(wpL), szY = isz(wpY), szJ6 = isz(jpg72(6, 600, 400)), szJ1 = isz(jpg72(1, 600, 400));
    const imgSizeOk = szX.w === 800 && szX.h === 600 && szL.w === 1024 && szL.h === 768 && szY.w === 640 && szY.h === 480 &&
      szJ6.w === 400 && szJ6.h === 600 && szJ1.w === 600 && szJ1.h === 400;

    /* 未命中效果图表：不写入孤立图片、不新增图片关系项 */
    const zipRv = new JSZip();
    zipRv.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>无效果图表</w:t></w:r></w:p></w:body></w:document>');
    zipRv.file('word/_rels/document.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>');
    zipRv.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    const rvTpl72 = await zipRv.generateAsync({ type: 'nodebuffer' });
    const tinyPng = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).toString('base64');
    const rvRes72 = await RV.fillBuffer(rvTpl72, { effectImage: tinyPng });
    const zRv72 = await JSZip.loadAsync(rvRes72.buf);
    const mediaRv72 = Object.keys(zRv72.files).filter(function (n) { return n.indexOf('word/media/') === 0; });
    const relsRv72 = await zRv72.file('word/_rels/document.xml.rels').async('string');
    const orphanOk = rvRes72.stats.effectImage === false && mediaRv72.length === 0 && relsRv72.indexOf('media/review_effect_') < 0 && zRv72.file('[Content_Types].xml') !== null;

    report('模板与导出修复：驼峰 project.* 占位符、AI 合并列偏移、损坏 meta 回退内置、效果图 keepNext/模板框高保留、封面多行累加与多行单位标签顶对齐、自闭合段落、WebP/EXIF、孤立图片',
      !!(phOk && mapOk && store72Ok && keepOk && imgBoxOk && coverVaOk && coverOk && scOk && imgSizeOk && orphanOk),
      JSON.stringify({ phOk, mapOk, store72Ok, keepOk, imgBoxOk, coverVaOk, coverOk, scOk, imgSizeOk, orphanOk, an: anPh.summary, tokPh, grid72, actList: actList72.id, actGet: actGet72.id, parasImg: parasImg72.length, outImgBoxKeep: outImgBoxKeep72.slice(0, 240), outImgBoxGrow: outImgBoxGrow72.slice(0, 240), vaRows: vaRows72.length, szX, szL, szY, szJ6, szJ1, scCell: scCell72, scPpr: scPpr72, mediaRv: mediaRv72 }));
  } catch (e) { report('模板引擎与文档引擎修复回归', false, String(e && e.stack || e)); }

};
