'use strict';
/* Word 回导与 9.2.3 连续分档（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, run50378DataInContext, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 9.2.3 连续分档可选 6~19；Word 回导 6.1.3/6.1.4 不再串值或被用户正文里的「）」截断 */
  try {
    const r923 = await run(`(async function(){
      var T = window.__gbTest;
      T.docNew();
      var set = (T.clauseScoreSet('9.2.3') || []).map(String);
      location.hash = '#/c/9/9.2.3';
      await new Promise(function (r) { setTimeout(r, 280); });
      var sel = document.querySelector('#view .score-sel[data-i="0"]');
      var opts = sel ? Array.prototype.map.call(sel.options, function (o) { return o.value; }) : [];
      var hint = Array.prototype.map.call(document.querySelectorAll('#view .hint'), function (x) { return x.textContent || ''; }).join(' | ');
      if (sel) { sel.value = '7'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      var st = window.__gbSt('9.2.3');
      var selNow = document.querySelector('#view .score-sel[data-i="0"]');
      return { set: set.join(','), has6: opts.indexOf('6') >= 0, has19: opts.indexOf('19') >= 0,
        has1: opts.indexOf('1') >= 0, hint: hint, s0: st.s && st.s[0],
        score: T.clauseScore('9.2.3'), ui: selNow ? selNow.value : '' };
    })()`);
    const ok923 = !!(r923 && r923.set === '0,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20' &&
      r923.has6 && r923.has19 && !r923.has1 && r923.s0 === 7 && r923.score === 7 && r923.ui === '7' &&
      /达到 5%/.test(r923.hint || '') && /最高 20 分/.test(r923.hint || ''));

    const rtFills = await run(`(function(){
      var T = window.__gbTest, out = {};
      function grab(ev3, ev4) {
        T.docNew();
        var s3 = window.__gbSt('6.1.3'), s4 = window.__gbSt('6.1.4');
        s3.ev = ev3 || {}; s4.ev = ev4 || {};
        return window.__gbFills().filter(function (f) { return f.scope === '6.1.3' || f.scope === '6.1.4'; });
      }
      out.mixTrue = grab({ mc5_0: true, m5_0: '原因含，逗号' }, {});
      out.mixNo = grab({ mc5_1: true, m5_0: '原因含，逗号' }, {});
      out.only7 = grab({ o7_0: true }, {});
      out.reason = grab({}, { mc1_0: true, m1_0: '原因（示例）后续' });
      out.units = grab({}, { m4_0: '120个', m5_0: '100个', m5_1: '80个' });
      return out;
    })()`);
    const engRT = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZipRT = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const vmRT = require('vm');
    const sbRT = { window: {} }; sbRT.window = sbRT; vmRT.createContext(sbRT);
    run50378DataInContext(sbRT);
    vmRT.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sbRT);
    const DRT = sbRT.GB_DATA, BYRT = {};
    DRT.clauses.forEach(function (c) { BYRT[c.id] = c; });
    const CSRT = DRT.clauses.filter(function (c) { return c.id === '6.1.3' || c.id === '6.1.4'; });
    const roundtrip = async function (name, fills) {
      const f = path.join(PROFILE, 'rt-' + name + '.docx');
      await engRT.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills || [], f);
      const z = await JSZipRT.loadAsync(fs.readFileSync(f));
      const xml = await z.file('word/document.xml').async('string');
      const res = sbRT.GBReportIO.parseDocxReport(xml, { D: DRT, CS: CSRT, BY: BYRT, stTables: function () { return []; } }, {});
      return { e3: (res.c['6.1.3'] || {}).ev || {}, e4: (res.c['6.1.4'] || {}).ev || {} };
    };
    const rtMixTrue = await roundtrip('mix-true', rtFills && rtFills.mixTrue);
    const rtMixNo = await roundtrip('mix-no', rtFills && rtFills.mixNo);
    const rtOnly7 = await roundtrip('only7', rtFills && rtFills.only7);
    const rtReason = await roundtrip('reason', rtFills && rtFills.reason);
    const rtUnits = await roundtrip('units', rtFills && rtFills.units);
    const okRT = !!(rtMixTrue.e3.mc5_0 === true && rtMixTrue.e3.m5_0 === '原因含，逗号' && !rtMixTrue.e3.o2_0 &&
      rtMixNo.e3.mc5_1 === true && rtMixNo.e3.m5_0 === '原因含，逗号' && !rtMixNo.e3.o2_0 &&
      rtOnly7.e3.o7_0 === true && !rtOnly7.e3.o2_0 &&
      rtReason.e4.mc1_0 === true && rtReason.e4.m1_0 === '原因（示例）后续' &&
      rtUnits.e4.m4_0 === '120个' && rtUnits.e4.m5_0 === '100个' && rtUnits.e4.m5_1 === '80个');
    report('9.2.3 连续分档可选 0/5~20 分；Word 真实模板填充回导：6.1.3 选项与混排段不串位、6.1.4 含括号原因及带单位数值不截断',
      !!(ok923 && okRT),
      JSON.stringify({ r923: r923, ok923: ok923, okRT: okRT, rtMixTrue: rtMixTrue.e3, rtMixNo: rtMixNo.e3,
        rtOnly7: rtOnly7.e3, rtReason: rtReason.e4, rtUnits: rtUnits.e4 }));
  } catch (e923rt) {
    report('9.2.3 连续分档与 Word 回导串值截断回归', false, String(e923rt && e923rt.stack || e923rt));
  }

  /* 本轮修复：批量导出改名避开同批占用、跨窗口导出串行与排队新冲突改名、撤销快照版本校验、导入预览绑定与退出 Enter */
  try {
    const lockMod = require(path.join(ROOT, 'desktop', 'export-lock.js'));
    const utilMod = require(path.join(ROOT, 'desktop', 'export-util.js'));
    const dir9 = path.join(PROFILE, 'export-concurrency-9');
    fs.mkdirSync(dir9, { recursive: true });
    fs.writeFileSync(path.join(dir9, '报告.docx'), 'OLD');
    fs.writeFileSync(path.join(dir9, '~$报告.docx'), 'LOCK');
    const plans9 = utilMod.planTargets(dir9, [
      { kind: 'self', fileName: '报告.docx' },
      { kind: 'shenzhen', fileName: '报告.docx' }
    ], { self: { label: '自评估报告' }, shenzhen: { label: '绿色专篇' } });
    const used9 = new Set(plans9.map(p => p.name.toLowerCase()));
    const promptRename9 = async () => 'rename';
    const writeRaw9 = (p, b) => fs.writeFileSync(p, b);
    const p9a = await lockMod.writeWithOccupancyPrompt(plans9[0].path, Buffer.from('FIRST'), { prompt: promptRename9, used: used9, write: writeRaw9 });
    const p9b = await lockMod.writeWithOccupancyPrompt(plans9[1].path, Buffer.from('SECOND'), { prompt: promptRename9, used: used9, write: writeRaw9 });
    const okBatchRename9 = !!(p9a.ok && p9b.ok &&
      path.basename(p9a.path) === '报告（3）.docx' && path.basename(p9b.path) === '报告（2）.docx' &&
      fs.readFileSync(p9a.path, 'utf8') === 'FIRST' && fs.readFileSync(p9b.path, 'utf8') === 'SECOND');

    fs.writeFileSync(path.join(dir9, '项目A-自评估报告.docx'), 'OTHER-WINDOW');
    fs.writeFileSync(path.join(dir9, '项目A-绿色专篇.docx'), 'EXISTING');
    const known9 = new Set(['项目a-绿色专篇.docx']);
    const used9b = new Set(['项目a-自评估报告.docx', '项目a-绿色专篇.docx']);
    const newName9 = utilMod.batchNewConflictName(dir9, '项目A-自评估报告.docx', known9, used9b);
    const knownName9 = utilMod.batchNewConflictName(dir9, '项目A-绿色专篇.docx', known9, used9b);
    const legacyName9 = utilMod.batchNewConflictName(dir9, '项目A-绿色专篇.docx', null, used9b);
    const okNewConflict9 = newName9 === '项目A-自评估报告（2）.docx' && knownName9 === '' && legacyName9 === '';

    const order9 = [];
    const q1 = lockMod.runExportExclusive(async () => { order9.push('a-start'); await new Promise(r => setTimeout(r, 35)); order9.push('a-end'); return 'A'; });
    const q2 = lockMod.runExportExclusive(async () => { order9.push('b-start'); return 'B'; });
    const q3 = lockMod.runExportExclusive(async () => { order9.push('c-start'); throw new Error('boom9'); });
    const q4 = lockMod.runExportExclusive(async () => { order9.push('d-start'); return 'D'; });
    const qr = await Promise.all([q1, q2]);
    const q3e = await q3.then(() => '', e => String((e && e.message) || e));
    const q4r = await q4;
    const okQueue9 = qr[0] === 'A' && qr[1] === 'B' && q3e === 'boom9' && q4r === 'D' &&
      order9.join(',') === 'a-start,a-end,b-start,c-start,d-start';

    const main9 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const app9 = readAppSource();
    const ind9 = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const okWire9 = srcRe(main9, /ipcMain\.handle\('export-all'[\s\S]{0,350}runExportExclusive[\s\S]{0,180}handleExportAll/) &&
      srcRe(main9, /ipcMain\.handle\('export-ind-all'[\s\S]{0,200}runExportExclusive[\s\S]{0,160}handleExportIndAll/) &&
      (srcMatch(main9, /EXPORT_UTIL\.batchNewConflictName\(/g) || []).length === 2 &&
      (srcMatch(main9, /preflightExportTarget\(e, outPath, true, usedLower\)/g) || []).length === 2 &&
      (srcMatch(main9, /used: usedLower/g) || []).length === 2 &&
      srcHas(app9, "knownExisting: (expPick.docx || [])") &&
      srcHas(ind9, "knownExisting: (EXP_PICK.docx || [])") &&
      srcHas(app9, "if ((k === 'new' || k === 'open' || k === 'importReport') && importPreviewVisible())") &&
      srcRe(app9, /if \(e\.key === 'Enter' && !btnSave\.disabled\)[\s\S]{0,220}closest\('button,select,input,textarea,a'\)/) &&
      srcHas(app9, "之后已有其他修改，无法撤销本次导入") &&
      srcHas(app9, "IMP.postSnapshot = snapshotClauses");
    report('导出锁与批量导出：自动改名避开同批文件名、排队后新出现同名自动另存、所有导出入口跨窗口串行且渲染层带已知文件清单',
      !!(okBatchRename9 && okNewConflict9 && okQueue9 && okWire9),
      JSON.stringify({ okBatchRename9, okNewConflict9, okQueue9, okWire9, p9a: p9a.path, p9b: p9b.path, newName9, knownName9, order9 }));

    const undoStale9 = await run(`(async function(){
      var T = window.__gbTest, out = {}, origConfirm = window.confirm;
      try {
        window.confirm = function(){ return true; };
        T.docNew();
        var s716 = window.__gbSt('7.1.6');
        s716.ev = { t2_0_1_1: '乘客电梯', n4: '原备注' };
        location.hash = '#/c/7/7.1.6';
        await new Promise(function(r){ setTimeout(r, 240); });
        document.getElementById('evClear').click();
        out.cleared = JSON.stringify(s716.ev);
        s716.ev = { t2_0_1_1: '新填电梯', n4: '后续修改' };
        T.touch();
        var act = document.querySelector('.toast-act');
        out.hasAct = !!act;
        if (act) act.click();
        out.afterUndoBlocked = JSON.stringify(window.__gbSt('7.1.6').ev);
        out.staleToast = document.getElementById('toast').textContent || '';

        T.docNew();
        var s728 = window.__gbSt('7.2.8');
        s728.tb728 = ['main', 'g1'];
        s728.ev = { g728_g1_name: '2栋', g728_g1_pct: '12' };
        location.hash = '#/c/7/7.2.8';
        await new Promise(function(r){ setTimeout(r, 240); });
        var del = document.querySelector('.tb728-del');
        out.hasDel = !!del;
        if (del) del.click();
        s728.tb728 = ['main', 'g1'];
        s728.ev = { g728_g1_name: '新2栋', g728_g1_pct: '15' };
        T.touch();
        var act2 = document.querySelector('.toast-act');
        if (act2) act2.click();
        out.delAfterBlocked = JSON.stringify({ tb: window.__gbSt('7.2.8').tb728, ev: window.__gbSt('7.2.8').ev });
        out.delStaleToast = document.getElementById('toast').textContent || '';

        T.docNew();
        var st4 = window.__gbSt('4.1.1');
        st4.ev = { n4: '之前' };
        var pre4 = T.sn503.snapshot('4.1.1', 'ev');
        st4.ev = { n4: '套用后' };
        var post4 = T.sn503.snapshot('4.1.1', 'ev');
        st4.ev = { n4: '后续修改' };
        T.touch();
        out.snipStaleRet = T.sn503.restore(pre4, post4);
        out.snipStaleEv = JSON.stringify(window.__gbSt('4.1.1').ev);
        out.snipStaleToast = document.getElementById('toast').textContent || '';

        st4.ev = { n4: '之前2' };
        var pre5 = T.sn503.snapshot('4.1.1', 'ev');
        st4.ev = { n4: '套用后2' };
        var post5 = T.sn503.snapshot('4.1.1', 'ev');
        out.snipFreshRet = T.sn503.restore(pre5, post5);
        out.snipFreshEv = JSON.stringify(window.__gbSt('4.1.1').ev);
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
      finally { window.confirm = origConfirm; }
    })()`);
    const us = undoStale9 || {};
    const okUndoStale9 = !!(undoStale9 && !undoStale9.__err &&
      us.cleared === '{}' && us.hasAct &&
      us.afterUndoBlocked === JSON.stringify({ t2_0_1_1: '新填电梯', n4: '后续修改' }) &&
      /无法撤销/.test(us.staleToast || '') &&
      us.hasDel && us.delAfterBlocked === JSON.stringify({ tb: ['main', 'g1'], ev: { g728_g1_name: '新2栋', g728_g1_pct: '15' } }) &&
      /无法撤销/.test(us.delStaleToast || '') &&
      us.snipStaleRet === false && us.snipStaleEv === JSON.stringify({ n4: '后续修改' }) &&
      /无法撤销/.test(us.snipStaleToast || '') &&
      us.snipFreshRet === true && us.snipFreshEv === JSON.stringify({ n4: '之前2' }));
    report('撤销快照版本校验：清空表格/删楼栋表/范例套用后若又改过同一条文，旧撤销拒绝执行并保留后续修改',
      okUndoStale9, JSON.stringify(undoStale9));

    const impBind9 = await run(`(async function(){
      var T = window.__gbTest, out = {};
      try {
        T.docNew(); T.rvSetProj({ name: '原A' });
        var aIdx = T.docList().filter(function(d){ return d.active; })[0].i;
        T.docNew(); T.rvSetProj({ name: '原B' });
        var bIdx = T.docList().filter(function(d){ return d.active; })[0].i;
        T.docSwitch(aIdx);
        T.openImportPreview({ project: { name: '预览来源' }, c: {} }, false, 'peek.pdf');
        out.open = !document.getElementById('impPreview').hidden;
        var evO = new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, bubbles: true, cancelable: true });
        document.dispatchEvent(evO);
        out.ctrlPrevented = evO.defaultPrevented;
        out.ctrlToast = document.getElementById('toast').textContent || '';
        var docsBefore = T.docList().length;
        T.docSwitch(bIdx);
        document.getElementById('ipvOk').click();
        await new Promise(function(r){ setTimeout(r, 260); });
        out.docsSame = T.docList().length === docsBefore;
        out.activeAfter = T.docList().filter(function(d){ return d.active; })[0].i;
        out.aIdx = aIdx; out.bIdx = bIdx;
        out.aProj = T.rvSetProj({}).project.name || '';
        T.docSwitch(bIdx);
        out.bProj = T.rvSetProj({}).project.name || '';
        out.previewHidden = document.getElementById('impPreview').hidden;
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ib = impBind9 || {};
    const okImpBind9 = !!(impBind9 && !impBind9.__err && ib.open && ib.ctrlPrevented &&
      /请先确认或取消导入预览/.test(ib.ctrlToast || '') && ib.docsSame &&
      ib.activeAfter === ib.aIdx && ib.aProj === '预览来源' && ib.bProj === '原B' && ib.previewHidden);
    report('导入预览绑定原报告：预览期间拦截 Ctrl+O，切标签后确认会切回原报告套用，不覆盖另一份报告',
      okImpBind9, JSON.stringify(impBind9));

    const exitEnter9 = await run(`(function(){
      var mask = document.getElementById('cls');
      var bSave = document.getElementById('clsSave'), bNo = document.getElementById('clsNo'), bCancel = document.getElementById('clsCancel');
      var tplRoot = document.getElementById('tplMg');
      var oldHidden = mask.hidden, oldDisabled = bSave.disabled, oldTplHidden = tplRoot ? tplRoot.hidden : false;
      var oldSave = bSave.click, oldNo = bNo.click, oldCancel = bCancel.click;
      var cnt = { save: 0, no: 0, cancel: 0 };
      try {
        bSave.disabled = false;
        bSave.click = function(){ cnt.save++; };
        bNo.click = function(){ cnt.no++; };
        bCancel.click = function(){ cnt.cancel++; };
        mask.hidden = false;
        function fire(target){
          var ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
          target.dispatchEvent(ev);
          return ev.defaultPrevented;
        }
        var pNo = fire(bNo), pCancel = fire(bCancel), pBody = fire(document.body);
        var enterCancel = cnt.cancel;
        /* 关闭确认层叠在模板管理弹窗上时，Esc 只取消确认层，不能顺手把下层模板弹窗也关掉 */
        var tplOpened = false, escPrevented = false, escUnderClosed = null, escCancelDelta = 0;
        if (tplRoot && window.__gbTest && typeof window.__gbTest.openTemplateManager === 'function') {
          window.__gbTest.openTemplateManager('self');
          tplOpened = !tplRoot.hidden;
          mask.hidden = false;
          var beforeCancel = cnt.cancel;
          var evEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
          bCancel.dispatchEvent(evEsc);
          escPrevented = evEsc.defaultPrevented;
          escUnderClosed = tplRoot.hidden;
          escCancelDelta = cnt.cancel - beforeCancel;
        }
        return { noPrevented: pNo, cancelPrevented: pCancel, bodyPrevented: pBody, save: cnt.save, no: cnt.no, enterCancel: enterCancel,
          tplOpened: tplOpened, escPrevented: escPrevented, escUnderClosed: escUnderClosed, escCancelDelta: escCancelDelta };
      } finally {
        bSave.click = oldSave; bNo.click = oldNo; bCancel.click = oldCancel;
        bSave.disabled = oldDisabled; mask.hidden = oldHidden;
        if (tplRoot) tplRoot.hidden = oldTplHidden;
      }
    })()`);
    const ee = exitEnter9 || {};
    const okExitEnter9 = !!(exitEnter9 && !exitEnter9.__err && ee.noPrevented === false && ee.cancelPrevented === false &&
      ee.bodyPrevented === true && ee.save === 1 && ee.no === 0 && ee.enterCancel === 0 &&
      ee.tplOpened === true && ee.escPrevented === true && ee.escUnderClosed === false && ee.escCancelDelta === 1);
    report('退出确认 Enter/Esc 键：焦点在按钮上保留原生行为，Esc 只关确认层且不穿透下层模板弹窗',
      okExitEnter9, JSON.stringify(exitEnter9));
  } catch (e9fix) {
    report('本轮导出竞态/撤销失效/导入预览绑定/退出 Enter 回归', false, String(e9fix && e9fix.stack || e9fix));
  }

  /* 本轮审查回归：备份索引自愈、回导多行/负降低幅度、自定义模板保格式与不覆盖已有文本、自动存档事务 */
  try {
    const STAB = require('../../desktop/stability.js');
    const bdir = path.join(PROFILE, 'backup-corrupt-recover');
    fs.rmSync(bdir, { recursive: true, force: true });
    fs.mkdirSync(bdir, { recursive: true });
    const bsrc = path.join(PROFILE, '备份索引测试项目.gbr');
    fs.writeFileSync(bsrc, 'A');
    const cb1 = STAB.createBackup(bdir, bsrc, { perFile: 3 });
    fs.writeFileSync(bsrc, 'B');
    const cb2 = STAB.createBackup(bdir, bsrc, { perFile: 3 });
    fs.writeFileSync(path.join(bdir, 'index.json'), '{broken json', 'utf8');
    const afterCorrupt = STAB.listBackups(bdir);
    const cb1Read = cb1 ? STAB.readBackup(bdir, cb1.id) : { ok: false, content: '' };
    const badPreserved = fs.readdirSync(bdir).filter(function (n) { return /^index\.json\.corrupt-.*\.bak$/.test(n); });
    fs.writeFileSync(bsrc, 'C');
    const cb3 = STAB.createBackup(bdir, bsrc, { perFile: 3 });
    const afterC = STAB.listBackups(bdir);
    fs.writeFileSync(bsrc, 'C');
    const dupC = STAB.createBackup(bdir, bsrc, { perFile: 3 });
    fs.rmSync(path.join(bdir, 'index.json'), { force: true });
    const afterMissingIndex = STAB.listBackups(bdir);
    const bdirOk = !!(cb1 && cb2 && afterCorrupt.length === 2 &&
      afterCorrupt.some(function (x) { return x.id === cb1.id; }) &&
      afterCorrupt.some(function (x) { return x.id === cb2.id; }) &&
      cb1Read.ok && cb1Read.content === 'A' && badPreserved.length === 1 &&
      cb3 && afterC.length === 3 && dupC === null && afterMissingIndex.length === 3);
    report('备份索引损坏/丢失时扫描磁盘 .gbr 恢复历史备份并保留坏索引副本，之后新增备份不覆盖旧记录',
      bdirOk, JSON.stringify({ bdirOk, afterCorrupt: afterCorrupt.map(function (x) { return x.id; }), badPreserved: badPreserved.length,
        cb1Read: cb1Read.ok ? cb1Read.content : cb1Read.error, afterC: afterC.length, dupC: dupC && dupC.id, afterMissingIndex: afterMissingIndex.length }));
  } catch (e) {
    report('备份索引损坏自愈回归', false, String(e && e.stack || e));
  }

  try {
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const TPL = require('../../desktop/template-engine.js');
    const fmtXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' +
      '<w:p><w:pPr><w:jc w:val="left"/></w:pPr><w:bookmarkStart w:id="1" w:name="_TocFmt1"/>' +
      '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">项目名称：</w:t></w:r>' +
      '<w:r><w:rPr><w:u w:val="single"/><w:color w:val="FF0000"/></w:rPr><w:t>{{项目</w:t></w:r>' +
      '<w:r><w:rPr><w:i/></w:rPr><w:t>名称}}</w:t></w:r>' +
      '<w:hyperlink w:anchor="x"><w:r><w:t>固定链接</w:t></w:r></w:hyperlink>' +
      '<w:r><w:tab/><w:t>尾部</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p>' +
      '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">建设单位：</w:t></w:r>' +
      '<w:r><w:rPr><w:color w:val="00AA00"/></w:rPr><w:t>______</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>项目名称：已有名称</w:t></w:r></w:p>' +
      '<w:p><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>审图单位：____</w:t></w:r></w:p>' +
      '<w:tbl>' +
      '<w:tr><w:tc><w:p><w:r><w:t>建筑类型</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>住宅建筑</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>项目地址</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>____</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>自评等级</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>点击填写</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>建设单位</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr>' +
      '</w:tbl></w:body></w:document>';
    const zFmt = new JSZip();
    zFmt.file('word/document.xml', fmtXml);
    const bufFmt = await zFmt.generateAsync({ type: 'nodebuffer' });
    const semFmt = {
      project: { name: '格式化项目', builder: '新建设单位', type: '公共建筑', addr: '深圳市南山区', level: '三星级', reviewUnit: '新审图单位' },
      summary: {}, clauses: {}
    };
    const frFmt = await TPL.fillBuffer(bufFmt, 'self', semFmt);
    const outFmt = await (await JSZip.loadAsync(frFmt.buf)).file('word/document.xml').async('string');
    const fmtTbl = (srcMatch(outFmt, /<w:tbl>[\s\S]*?<\/w:tbl>/) || [''])[0];
    const fmtGrid = TPL._internals.tableGrid(fmtTbl);
    const fmtOk = !!(outFmt.indexOf('<w:bookmarkStart w:id="1" w:name="_TocFmt1"/>') >= 0 &&
      outFmt.indexOf('<w:bookmarkEnd w:id="1"/>') >= 0 &&
      srcRe(outFmt, /<w:hyperlink[^>]*><w:r><w:t>固定链接<\/w:t><\/w:r><\/w:hyperlink>/) &&
      srcHas(outFmt, "<w:tab/>") && srcHas(outFmt, "<w:b/>") && srcHas(outFmt, "<w:i/>") &&
      srcHas(outFmt, "<w:u w:val=\"single\"/><w:color w:val=\"FF0000\"/>") &&
      outFmt.indexOf('{{项目') < 0 && outFmt.indexOf('格式化项目') >= 0 &&
      srcRe(outFmt, /<w:b\/><\/w:rPr><w:t[^>]*>建设单位：<\/w:t>[\s\S]{0,120}00AA00[\s\S]{0,120}>新建设单位</) &&
      outFmt.indexOf('项目名称：已有名称') >= 0 && outFmt.indexOf('公共建筑') < 0 &&
      srcRe(outFmt, /<w:u w:val="single"\/><\/w:rPr><w:t[^>]*>审图单位：新审图单位</) &&
      fmtGrid.length === 4 && fmtGrid[0][1] === '住宅建筑' && fmtGrid[1][1] === '深圳市南山区' &&
      fmtGrid[2][1] === '三星级' && fmtGrid[3][1] === '新建设单位');
    report('自定义模板替换保留书签/超链接/制表符/多 run 格式，自动字段只填空/下划线/占位提示不覆盖已有短文本',
      fmtOk, JSON.stringify({ fmtOk, grid: fmtGrid, stats: frFmt.stats, hasBookmark: srcHas(outFmt, "_TocFmt1"), hasLink: srcHas(outFmt, "固定链接"), hasOld: srcHas(outFmt, "已有名称") }));
  } catch (e) {
    report('自定义模板保格式与不覆盖已有文本回归', false, String(e && e.stack || e));
  }

  try {
    const engRT = require('../../desktop/docx-engine.js');
    const JSZipRT = require('../../desktop/lib/jszip.min.js');
    const tplRT = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const outRT = path.join(PROFILE, 'roundtrip-brief-neg.docx');
    const setupRT = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      T.rvSetProj({ name: '回导细节测试', brief: '第一段简要说明\\n第二段简要说明' });
      var s8 = window.__gbSt('7.2.8');
      s8.ev = s8.ev || {};
      s8.tb728 = ['main', 'g1']; s8.g728 = 1;
      s8.ev['m1_0'] = '15'; s8.ev['t2_name'] = '1#楼';
      s8.ev['t2_0_2_1'] = '1000'; s8.ev['t2_0_3_1'] = '850';
      s8.ev['g728_g1_name'] = '2#楼'; s8.ev['g728_g1_pct'] = '-5';
      s8.ev['g728_g1_0_2_1'] = '2000'; s8.ev['g728_g1_0_3_1'] = '2100';
      return window.__gbFills();
    })()`);
    if (!Array.isArray(setupRT)) throw new Error('生成回导测试填充指令失败：' + JSON.stringify(setupRT).slice(0, 200));
    await engRT.fillTemplate(tplRT, setupRT, outRT);
    const zRT = await JSZipRT.loadAsync(fs.readFileSync(outRT));
    const xmlRT = await zRT.file('word/document.xml').async('string');
    const impRT = await run(`window.__gbImportReport(${JSON.stringify(xmlRT)})`);
    const c8rt = impRT && impRT.c && impRT.c['7.2.8'];
    const briefRT = impRT && impRT.project && impRT.project.brief || '';
    const rtOk = !!(c8rt && briefRT.indexOf('第一段简要说明\n第二段简要说明') >= 0 &&
      String(c8rt.ev && c8rt.ev['g728_g1_name']) === '2#楼' &&
      String(c8rt.ev && c8rt.ev['g728_g1_pct']) === '-5' &&
      JSON.stringify(c8rt.tb728) === JSON.stringify(['main', 'g1']));
    report('Word 回导保留项目简介多行换行，并正确读回 7.2.8 额外分表负降低幅度 -5%',
      rtOk, JSON.stringify({ rtOk, briefRT: briefRT, pct: c8rt && c8rt.ev && c8rt.ev['g728_g1_pct'], tb: c8rt && c8rt.tb728 }));
  } catch (e) {
    report('Word 回导多行简介与负降低幅度回归', false, String(e && e.stack || e));
  }

  try {
    const { makeAutosaveHarness } = require('../helpers/autosave-vm.js');
    const h = await makeAutosaveHarness();
    const r1 = await h.call('autosave:patch', {
      active: 0, order: ['a', 'b'],
      meta: { a: { sig: 's1', hash: '#/c/4', scroll: 12, file: 'C:/tmp/a.gbr', dirty: true }, b: { sig: 's2', hash: '#/', scroll: 0, file: '', dirty: false } },
      changed: [{ id: 'a', body: 'A1' }, { id: 'b', body: 'B1' }]
    });
    const g1 = await h.call('autosave:get');
    h.prod.failWriteMatch = 'manifest.json';
    const r2 = await h.call('autosave:patch', {
      active: 1, order: ['a', 'b'],
      meta: { a: { sig: 's1x', hash: '#/', scroll: 1, file: 'C:/tmp/a.gbr', dirty: false }, b: { sig: 's2x', hash: '#/c/7', scroll: 2, file: '', dirty: true } },
      changed: [{ id: 'a', body: 'A2' }, { id: 'b', body: 'B2' }]
    });
    h.prod.failWriteMatch = '';
    const g2 = await h.call('autosave:get');
    h.prod.failOp = { fn: 'unlinkSync', match: 'b.json' };
    const r3 = await h.call('autosave:patch', {
      active: 0, order: ['a'], meta: { a: { sig: 's1y', hash: '#/', scroll: 3, file: 'C:/tmp/a.gbr', dirty: false } },
      changed: [{ id: 'a', body: 'A3' }]
    });
    h.prod.failOp = null;
    const g3 = await h.call('autosave:get');
    const rSet1 = await h.call('autosave:set', { content: 'V1-ONE' });
    const gSet1 = await h.call('autosave:get');
    const rPatch2 = await h.call('autosave:patch', {
      active: 0, order: ['a'], meta: { a: { sig: 's1z', hash: '#/c/8', scroll: 0, file: '', dirty: true } },
      changed: [{ id: 'a', body: 'V2-OLD' }]
    });
    h.prod.failOp = { fn: 'renameSync', match: 'autosave-v2' };
    const rSetFail = await h.call('autosave:set', { content: 'V1-TWO' });
    h.prod.failOp = null;
    const gAfterSetFail = await h.call('autosave:get');
    h.prod.failOp = { fn: 'rmSync', match: '.old-' };
    const rSetCleanFail = await h.call('autosave:set', { content: 'V1-THREE' });
    h.prod.failOp = null;
    const gAfterSetCleanFail = await h.call('autosave:get');
    const hClear = await makeAutosaveHarness();
    const rClearPre = await hClear.call('autosave:patch', {
      active: 0, order: ['x'], meta: { x: { sig: 'sx', hash: '#/', scroll: 0 } },
      changed: [{ id: 'x', body: 'X1' }]
    });
    hClear.prod.failOp = { fn: 'rmSync', match: 'autosave-v2' };
    const rClearFail = await hClear.call('autosave:clear');
    hClear.prod.failOp = null;
    const gClearStill = await hClear.call('autosave:get');
    const rClearOk = await hClear.call('autosave:clear');
    const gClearOk = await hClear.call('autosave:get');
    const txOk = !!(r1 && r1.ok === true && g1 && g1.format === 2 &&
      g1.docs.length === 2 && g1.docs[0].body === 'A1' && g1.docs[1].body === 'B1' &&
      r2 && r2.ok === false && /自动存档写入失败/.test(r2.error || '') &&
      g2 && g2.docs[0].body === 'A1' && g2.docs[1].body === 'B1' && g2.active === 0 &&
      r3 && r3.ok === false && r3.committed === true && /清理旧文件失败/.test(r3.error || '') &&
      g3 && g3.docs.length === 1 && g3.docs[0].body === 'A3' &&
      rSet1 && rSet1.ok === true && gSet1 && gSet1.format === 1 && gSet1.content === 'V1-ONE' &&
      rPatch2 && rPatch2.ok === true && rSetFail && rSetFail.ok === false &&
      gAfterSetFail && gAfterSetFail.format === 2 && gAfterSetFail.docs[0].body === 'V2-OLD' &&
      rSetCleanFail && rSetCleanFail.ok === false && rSetCleanFail.committed === true &&
      gAfterSetCleanFail && gAfterSetCleanFail.format === 1 && gAfterSetCleanFail.content === 'V1-THREE' &&
      rClearPre && rClearPre.ok === true && rClearFail && rClearFail.ok === false &&
      gClearStill && gClearStill.format === 2 && rClearOk && rClearOk.ok === true &&
      gClearOk && gClearOk.format === 1 && gClearOk.content === '');
    try { fs.rmSync(h.root, { recursive: true, force: true }); } catch (e0) { }
    try { fs.rmSync(hClear.root, { recursive: true, force: true }); } catch (e0) { }
    report('自动存档 v2 事务：正文/manifest 写入失败整体回滚；旧文件清理失败返回失败；set 切换 v1/v2 失败回滚且清理失败不假成功；clear 不吞删除异常',
      txOk, JSON.stringify({ txOk, r1, g1: g1 && { fmt: g1.format, docs: g1.docs && g1.docs.map(function (d) { return d.body; }) },
        r2: r2 && { ok: r2.ok, error: r2.error }, g2: g2 && g2.docs && g2.docs.map(function (d) { return d.body; }),
        r3: r3 && { ok: r3.ok, committed: r3.committed, error: r3.error }, g3: g3 && g3.docs && g3.docs.map(function (d) { return d.body; }),
        rSet1, gSet1: gSet1 && { fmt: gSet1.format, content: gSet1.content },
        rSetFail: rSetFail && { ok: rSetFail.ok, error: rSetFail.error }, gAfterSetFail: gAfterSetFail && { fmt: gAfterSetFail.format, docs: gAfterSetFail.docs && gAfterSetFail.docs.map(function (d) { return d.body; }) },
        rSetCleanFail: rSetCleanFail && { ok: rSetCleanFail.ok, committed: rSetCleanFail.committed }, gAfterSetCleanFail: gAfterSetCleanFail && { fmt: gAfterSetCleanFail.format, content: gAfterSetCleanFail.content },
        rClearFail, gClearStill: gClearStill && gClearStill.format, rClearOk, gClearOk: gClearOk && { fmt: gClearOk.format, content: gClearOk.content } }));

    /* 自动存档异常标签保护：单个正文读取失败/清单损坏/渲染解析失败上报时不得被后续清理删掉 */
    const hKeep = await makeAutosaveHarness();
    const rk1 = await hKeep.call('autosave:patch', {
      active: 0, order: ['a', 'b'],
      meta: { a: { sig: 'sa', hash: '#/', scroll: 0, file: '', dirty: true }, b: { sig: 'sb', hash: '#/', scroll: 0, file: '', dirty: true } },
      changed: [{ id: 'a', body: 'A-OK' }, { id: 'b', body: 'B-BROKEN' }]
    });
    hKeep.prod.failOp = { fn: 'readFileSync', match: 'b.json' };
    const gkFail = await hKeep.call('autosave:get');
    hKeep.prod.failOp = null;
    const keepFile = path.join(hKeep.root, 'autosave-v2', 'keep.json');
    const keepAfterFail = fs.existsSync(keepFile) ? JSON.parse(fs.readFileSync(keepFile, 'utf8')) : null;
    const rkPatch = await hKeep.call('autosave:patch', {
      active: 0, order: ['a'], meta: { a: { sig: 'sa2', hash: '#/', scroll: 1, file: '', dirty: true } },
      changed: [{ id: 'a', body: 'A-OK2' }]
    });
    const keepBFile = path.join(hKeep.root, 'autosave-v2', 'docs', 'b.json');
    const bStillAfterPatch = fs.existsSync(keepBFile);
    const gkRecover = await hKeep.call('autosave:get');
    const rkDone = await hKeep.call('autosave:patch', {
      active: 0, order: ['a', 'b'],
      meta: { a: { sig: 'sa3', hash: '#/', scroll: 0, file: '', dirty: false }, b: { sig: 'sb3', hash: '#/', scroll: 0, file: '', dirty: false } },
      changed: []
    });
    const keepAfterRecover = fs.existsSync(keepFile) ? fs.readFileSync(keepFile, 'utf8') : '';

    const hCorrupt = await makeAutosaveHarness();
    await hCorrupt.call('autosave:patch', {
      active: 0, order: ['a', 'b'],
      meta: { a: { sig: 'sa', hash: '#/', scroll: 0, file: '', dirty: true }, b: { sig: 'sb', hash: '#/', scroll: 0, file: '', dirty: true } },
      changed: [{ id: 'a', body: 'CA' }, { id: 'b', body: 'CB' }]
    });
    fs.writeFileSync(path.join(hCorrupt.root, 'autosave-v2', 'manifest.json'), '{broken', 'utf8');
    const gcCorrupt = await hCorrupt.call('autosave:get');
    const rcCorrupt = await hCorrupt.call('autosave:patch', {
      active: 0, order: ['a'], meta: { a: { sig: 'sa2', hash: '#/', scroll: 0, file: '', dirty: false } },
      changed: []
    });
    const cBStill = fs.existsSync(path.join(hCorrupt.root, 'autosave-v2', 'docs', 'b.json'));
    const corruptDirtyOk = !!(gcCorrupt && gcCorrupt.docs && gcCorrupt.docs.length === 2 &&
      gcCorrupt.docs.every(function (d) { return d.dirty === true; }));

    /* 合法 JSON 但 meta 条目缺失、非对象、dirty 非布尔/缺失：不能静默当已保存；显式 false 仍保持 clean */
    const hPartial = await makeAutosaveHarness();
    await hPartial.call('autosave:patch', {
      active: 0, order: ['a', 'b', 'c', 'd'],
      meta: {
        a: { sig: 'sa', hash: '#/', scroll: 0, file: '', dirty: true },
        b: { sig: 'sb', hash: '#/', scroll: 0, file: '', dirty: true },
        c: { sig: 'sc', hash: '#/', scroll: 0, file: '', dirty: true },
        d: { sig: 'sd', hash: '#/', scroll: 0, file: '', dirty: true }
      },
      changed: [{ id: 'a', body: 'PA1' }, { id: 'b', body: 'PB1' }, { id: 'c', body: 'PC1' }, { id: 'd', body: 'PD1' }]
    });
    fs.writeFileSync(path.join(hPartial.root, 'autosave-v2', 'manifest.json'), JSON.stringify({
      v: 2, active: 0, order: ['a', 'b', 'c', 'd'],
      meta: {
        a: { sig: 'sa', hash: '#/', scroll: 0, file: '' },
        b: null,
        c: { sig: 'sc', hash: '#/', scroll: 0, file: '', dirty: 'false' },
        d: { sig: 'sd', hash: '#/', scroll: 0, file: '', dirty: false }
      }
    }), 'utf8');
    const gcPartial = await hPartial.call('autosave:get');
    const partialDirty = {};
    (gcPartial && gcPartial.docs || []).forEach(function (d) { partialDirty[d.id] = d.dirty; });
    const partialDirtyOk = !!(gcPartial && gcPartial.ok === true && gcPartial.docs && gcPartial.docs.length === 4 &&
      partialDirty.a === true && partialDirty.b === true && partialDirty.c === true && partialDirty.d === false &&
      gcPartial.docs[0].body === 'PA1' && gcPartial.docs[1].body === 'PB1' && gcPartial.docs[2].body === 'PC1' &&
      gcPartial.docs[3].body === 'PD1');

    const hProt = await makeAutosaveHarness();
    await hProt.call('autosave:patch', {
      active: 0, order: ['a', 'b'],
      meta: { a: { sig: 'sa', hash: '#/', scroll: 0, file: '', dirty: true }, b: { sig: 'sb', hash: '#/', scroll: 0, file: '', dirty: true } },
      changed: [{ id: 'a', body: 'PA' }, { id: 'b', body: 'PB' }]
    });
    const rProt = await hProt.call('autosave:protect', ['b', 'not-valid!']);
    const rProtPatch = await hProt.call('autosave:patch', {
      active: 0, order: ['a'], meta: { a: { sig: 'sa2', hash: '#/', scroll: 0, file: '', dirty: false } },
      changed: []
    });
    const pBStill = fs.existsSync(path.join(hProt.root, 'autosave-v2', 'docs', 'b.json'));
    const pKeepFile = path.join(hProt.root, 'autosave-v2', 'keep.json');
    const pKeepTxt = fs.existsSync(pKeepFile) ? fs.readFileSync(pKeepFile, 'utf8') : '';

    const keepOk = !!(rk1 && rk1.ok && gkFail && gkFail.ok === true && Array.isArray(gkFail.failed) &&
      gkFail.failed.length === 1 && gkFail.failed[0].id === 'b' && /未能读取/.test(gkFail.recoveryError || '') &&
      gkFail.docs.length === 1 && gkFail.docs[0].body === 'A-OK' &&
      keepAfterFail && Array.isArray(keepAfterFail.items) && keepAfterFail.items.some(function (x) { return x.id === 'b'; }) &&
      rkPatch && rkPatch.ok === true && bStillAfterPatch &&
      gkRecover && gkRecover.ok === true && gkRecover.docs.length === 2 && gkRecover.docs.some(function (d) { return d.id === 'b' && d.body === 'B-BROKEN'; }) &&
      rkDone && rkDone.ok === true && keepAfterRecover.indexOf('"b"') < 0 &&
      gcCorrupt && gcCorrupt.ok === true && gcCorrupt.docs.length === 2 && /清单损坏/.test(gcCorrupt.recoveryError || '') &&
      corruptDirtyOk && partialDirtyOk &&
      rcCorrupt && rcCorrupt.ok === true && cBStill &&
      rProt && rProt.ok === true && rProt.kept && rProt.kept.length === 1 && rProt.kept[0] === 'b' &&
      rProtPatch && rProtPatch.ok === true && pBStill && pKeepTxt.indexOf('解析失败') >= 0);
    try { fs.rmSync(hKeep.root, { recursive: true, force: true }); } catch (e0) { }
    try { fs.rmSync(hCorrupt.root, { recursive: true, force: true }); } catch (e0) { }
    try { fs.rmSync(hPartial.root, { recursive: true, force: true }); } catch (e0) { }
    try { fs.rmSync(hProt.root, { recursive: true, force: true }); } catch (e0) { }
    report('自动存档异常标签保护：正文读取失败/清单损坏不删旧正文，损坏或残缺元信息恢复为 dirty 不静默当已保存',
      keepOk, JSON.stringify({ keepOk, corruptDirtyOk, partialDirtyOk, partialDirty, partialDocs: gcPartial && gcPartial.docs && gcPartial.docs.map(function (d) { return { id: d.id, dirty: d.dirty }; }), rk1, gkFail: gkFail && { ok: gkFail.ok, failed: gkFail.failed, recoveryError: gkFail.recoveryError, docs: gkFail.docs && gkFail.docs.map(function (d) { return d.id; }) },
        keepAfterFail, rkPatch: rkPatch && { ok: rkPatch.ok, error: rkPatch.error }, bStillAfterPatch, gkRecover: gkRecover && gkRecover.docs && gkRecover.docs.map(function (d) { return d.id; }),
        rkDone: rkDone && { ok: rkDone.ok, error: rkDone.error }, keepAfterRecover, gcCorrupt: gcCorrupt && { ok: gcCorrupt.ok, recoveryError: gcCorrupt.recoveryError, docs: gcCorrupt.docs && gcCorrupt.docs.map(function (d) { return { id: d.id, dirty: d.dirty }; }) },
        rcCorrupt: rcCorrupt && { ok: rcCorrupt.ok, error: rcCorrupt.error }, cBStill, rProt, rProtPatch: rProtPatch && { ok: rProtPatch.ok, error: rProtPatch.error }, pBStill, pKeepTxt }));
  } catch (e) {
    report('自动存档 v2 事务与清理失败处理回归', false, String(e && e.stack || e));
  }

  /* 本轮修复：深圳专篇材料匹配泛化键、发布跳过打包、SHA256SUMS 复数匹配、Windows 带点保留设备名 */
  try {
    const szM = require('../../desktop/shenzhen-engine.js')._test;
    const indM = require('../../desktop/ind-shenzhen-engine.js')._test;
    const enginesM = [szM, indM];
    const matCases = [
      ['主要建筑构件隔声性能分析报告', ['室内空气质量预评估分析报告'], false],
      ['主要建筑构件隔声性能分析报告', ['建筑全寿命期碳排放分析报告'], false],
      ['主要建筑构件隔声性能分析报告', ['主要建筑构件隔声性能分析报告'], true],
      ['主要建筑构件隔声性能分析报告', ['建筑构件隔声性能分析报告'], true],
      ['建筑构件隔声性能的实验室检验报告', ['土壤氡浓度检测报告'], false],
      ['建筑构件隔声性能的实验室检验报告', ['建筑构件隔声性能的实验室检验报告'], true],
      ['建筑构件隔声性能的实验室检验报告', ['构件隔声性能检测报告'], true],
      ['暖通空调及照明能耗模拟计算书', ['建筑暖通空调系统能耗节能率分析报告'], false],
      ['暖通空调及照明能耗模拟计算书', ['暖通空调及照明能耗模拟计算书'], true]
    ];
    const matBad = [];
    enginesM.forEach(function (M, ei) {
      matCases.forEach(function (c) {
        const got = !!M.matchMaterial(c[0], c[1]);
        if (got !== c[2]) matBad.push({ engine: ei, item: c[0], mat: c[1], got: got, want: c[2] });
      });
    });
    const proofXmlM = '<w:p><w:r><w:t>□主要建筑构件隔声性能分析报告</w:t></w:r></w:p>';
    const proofChecks = enginesM.map(function (M) {
      return {
        air: M.tickProofPara(proofXmlM, ['室内空气质量预评估分析报告']).ticks,
        noise: M.tickProofPara(proofXmlM, ['隔声性能分析报告']).ticks
      };
    });
    const matOk = matBad.length === 0 && proofChecks.every(function (x) { return x.air === 0 && x.noise === 1; });
    report('深圳专篇材料匹配去除泛化“分析报告/检测报告/能耗”键：空气质量等报告不再误勾隔声报告，具体隔声分析/实验室检验报告仍正常勾选（民用+工业引擎）',
      matOk, JSON.stringify({ matOk, matBad: matBad, proofChecks: proofChecks }));
  } catch (eM) {
    report('深圳专篇材料匹配消歧回归', false, String(eM && eM.stack || eM));
  }

  try {
    const updM = require('../../desktop/update.js');
    const sideNames = ['SHA256SUMS', 'SHA256SUMS.txt', 'SHA256SUM', 'SHA256SUM.txt',
      'app-2.0.0-win32-x64.zip.sha256', 'app-2.0.0-win32-x64.zip.sha256sums'];
    const sideBad = [];
    sideNames.forEach(function (n) {
      const a = updM._pickSidecar([{ name: n, browser_download_url: 'https://example.com/' + n }], 'app-2.0.0-win32-x64.zip');
      if (!a || a.name !== n) sideBad.push(n);
    });
    const sideReject = updM._pickSidecar([{ name: 'SHA256SUMS.sig', browser_download_url: 'https://example.com/x' }], 'app-2.0.0-win32-x64.zip') === null;
    const sideOk = sideBad.length === 0 && sideReject;

    const cryptoM = require('crypto');
    let pubSkipRes = null, pubSkipErr = '';
    const skipTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-regress-skip-'));
    const skipVer = '0.' + String(Date.now()).slice(-7);
    const skipZip = path.join(os.tmpdir(), 'gbr-' + skipVer + '.zip');
    try {
      const skipDesk = path.join(skipTmp, 'desktop');
      const skipDist = path.join(skipTmp, 'dist', '绿色建筑自评估报告-win32-x64');
      fs.mkdirSync(skipDesk, { recursive: true });
      fs.mkdirSync(skipDist, { recursive: true });
      fs.writeFileSync(path.join(skipDist, 'dummy.txt'), 'skip-build-ok', 'utf8');
      const pem = cryptoM.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
      pubSkipRes = await updM.publishUpdate({ mode: 'url', signingKey: pem },
        { version: skipVer, notes: '', skipBuild: true, desktopDir: skipDesk }, null);
    } catch (ePub) {
      pubSkipErr = String(ePub && (ePub.stack || ePub.message) || ePub);
    } finally {
      [skipZip, skipZip + '.sha256', skipZip + '.sig'].forEach(function (f) { try { fs.rmSync(f, { force: true }); } catch (e0) { } });
      try { fs.rmSync(skipTmp, { recursive: true, force: true }); } catch (e0) { }
    }
    const skipOk = !!pubSkipRes && pubSkipRes.uploaded === false && pubSkipRes.file === skipZip &&
      !pubSkipErr && pubSkipRes.size > 0;
    report('更新发布：pickSidecar 支持 SHA256SUMS/SHA256SUMS.txt 复数汇总文件；一键发布跳过打包复用现有 dist 目录，不再报找不到打包目录 undefined',
      !!(sideOk && skipOk),
      JSON.stringify({ sideOk: sideOk, sideBad: sideBad, sideReject: sideReject, skipOk: skipOk, pubSkipErr: pubSkipErr.slice(0, 300),
        pubSkipRes: pubSkipRes && { uploaded: pubSkipRes.uploaded, file: pubSkipRes.file, size: pubSkipRes.size } }));
  } catch (eU) {
    report('更新发布跳过打包与 SHA256SUMS 匹配回归', false, String(eU && eU.stack || eU));
  }

  try {
    const euM = require('../../desktop/export-util.js');
    const dotCases = {
      conDot: euM.safeDocxName('CON.foo', 'x.docx'),
      comDot: euM.safeDocxName('COM1.bar', 'x.docx'),
      lptDot: euM.safeDocxName('LPT9.a.b', 'x.docx'),
      conMulti: euM.safeDocxName('CON..secret', 'x.docx'),
      safe: euM.safeDocxName('CONSOLE.foo', 'x.docx'),
      conPlain: euM.safeDocxName('CON', 'x.docx')
    };
    const dotOk = dotCases.conDot === '_CON.foo.docx' && dotCases.comDot === '_COM1.bar.docx' &&
      dotCases.lptDot === '_LPT9.a.b.docx' && dotCases.conMulti === '_CON..secret.docx' &&
      dotCases.safe === 'CONSOLE.foo.docx' && dotCases.conPlain === '_CON.docx';
    report('Windows 保留设备名带点写法（CON.foo / COM1.bar / LPT9.a.b）也会加下划线转义，普通 CONSOLE.foo 不受影响',
      dotOk, JSON.stringify({ dotOk: dotOk, dotCases: dotCases }));
  } catch (eD) {
    report('Windows 保留设备名带点绕过回归', false, String(eD && eD.stack || eD));
  }

  /* 发布链路修复：read-docx-pages 解包与运行路径、解包文件校验、dist 临时目录切换与失败恢复 */
  try {
    const bcFix = require('../../desktop/build-check.js');
    const tocFix = require('../../desktop/toc-update.js');
    const buildFix = require('../../desktop/build.js');
    const buildFixSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const tocFixSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'toc-update.js'), 'utf8');

    const hasReadReq = bcFix.REQUIRED_ASAR.indexOf('lib/read-docx-pages.ps1') >= 0;
    const hasReadUnp = bcFix.REQUIRED_UNPACKED.indexOf('lib/read-docx-pages.ps1') >= 0;
    const missReadAsar = bcFix.findMissingRequiredAsar(['main.js']).indexOf('lib/read-docx-pages.ps1') >= 0;
    const fakeRes = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-unpacked-check-'));
    const fakeUnpacked = path.join(fakeRes, 'app.asar.unpacked');
    const missAllUnp = bcFix.findMissingUnpackedFiles(fakeRes);
    bcFix.REQUIRED_UNPACKED.forEach(function (rel) {
      const f = path.join(fakeUnpacked, ...rel.split('/'));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, 'ok', 'utf8');
    });
    const missNoneUnp = bcFix.findMissingUnpackedFiles(fakeRes);
    fs.rmSync(path.join(fakeUnpacked, 'lib', 'read-docx-pages.ps1'), { force: true });
    const missOneUnp = bcFix.findMissingUnpackedFiles(fakeRes);
    fs.rmSync(fakeRes, { recursive: true, force: true });
    const bcFixOk = hasReadReq && hasReadUnp && missReadAsar &&
      missAllUnp.length === bcFix.REQUIRED_UNPACKED.length && missNoneUnp.length === 0 &&
      missOneUnp.length === 1 && missOneUnp[0] === 'lib/read-docx-pages.ps1';

    const devScriptFix = tocFix.resolveScriptPath(path.join(ROOT, 'desktop'), path.join('lib', 'read-docx-pages.ps1'));
    const fakePackedRoot = path.join('C:\\temp', 'resources', 'app.asar');
    const packedScriptFix = tocFix.resolveScriptPath(fakePackedRoot, path.join('lib', 'read-docx-pages.ps1'));
    const tocPathFixOk = devScriptFix === path.join(ROOT, 'desktop', 'lib', 'read-docx-pages.ps1') &&
      packedScriptFix === path.join('C:\\temp', 'resources', 'app.asar.unpacked', 'lib', 'read-docx-pages.ps1') &&
      srcHas(tocFixSrc, "resolveScriptPath(__dirname, path.join('lib', 'read-docx-pages.ps1'))");

    const buildWireOk = srcHas(buildFixSrc, "**/lib/read-docx-pages.ps1") &&
      srcHas(buildFixSrc, "buildCheck.findMissingUnpackedFiles(path.join(appRoot, 'resources'))") &&
      srcHas(buildFixSrc, ".dist-staging-") && srcHas(buildFixSrc, "swapOutput(stageOut, finalOut, backupOut)");

    const swapRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-dist-swap-'));
    const finalDir = path.join(swapRoot, 'dist');
    const stageDir = path.join(swapRoot, '.dist-staging-1');
    const backupDir = path.join(swapRoot, '.dist-backup-1');
    fs.mkdirSync(finalDir, { recursive: true });
    fs.writeFileSync(path.join(finalDir, 'old.txt'), 'OLD', 'utf8');
    fs.mkdirSync(stageDir, { recursive: true });
    fs.writeFileSync(path.join(stageDir, 'new.txt'), 'NEW', 'utf8');
    buildFix.swapOutput(stageDir, finalDir, backupDir);
    const swapOkFix = fs.existsSync(path.join(finalDir, 'new.txt')) &&
      !fs.existsSync(path.join(finalDir, 'old.txt')) && !fs.existsSync(stageDir) && !fs.existsSync(backupDir);

    fs.rmSync(finalDir, { recursive: true, force: true });
    fs.mkdirSync(finalDir, { recursive: true });
    fs.writeFileSync(path.join(finalDir, 'keep.txt'), 'KEEP', 'utf8');
    let swapErrFix = '';
    try {
      buildFix.swapOutput(path.join(swapRoot, 'missing-stage'), finalDir, backupDir);
    } catch (eSwap) { swapErrFix = String(eSwap && eSwap.message || eSwap); }
    const rollbackOkFix = !!swapErrFix && fs.existsSync(path.join(finalDir, 'keep.txt')) && !fs.existsSync(backupDir);
    fs.rmSync(swapRoot, { recursive: true, force: true });

    report('发布链路修复：read-docx-pages.ps1 加入 asar 解包与关键清单；打包路径映射到 app.asar.unpacked；解包文件缺失可拦截；dist 经临时目录验证后切换且失败可恢复',
      !!(bcFixOk && tocPathFixOk && buildWireOk && swapOkFix && rollbackOkFix),
      JSON.stringify({ bcFixOk, tocPathFixOk, buildWireOk, swapOkFix, rollbackOkFix, swapErrFix }));
  } catch (eFixPub) {
    report('发布链路修复回归', false, String(eFixPub && eFixPub.stack || eFixPub));
  }

  /* 四 bug 修复回归：错误 Word 拦截、手选分回导、9.2.3 非法得分文本、4.2.1 第 10 行材料 */
  try {
    const wrongXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>项目名称：随便一份无关 Word</w:t></w:r></w:p>' +
      '<w:p><w:r><w:t>这里没有本软件的标准条文结构。</w:t></w:r></w:p>' +
      '</w:body></w:document>';
    await run(`window.__gbTest.docNew(); location.hash = '#/';`);
    await new Promise(r => setTimeout(r, 300));
    await run(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      if (el) { el.value = '不能被清空项目'; el.dispatchEvent(new Event('input', { bubbles: true })); }
      var s = window.__gbSt('4.1.1'); s.v = 'y';
    })()`);
    mocks.pickReportMock = async () => ({ ok: true, path: 'C:/tmp/wrong.docx', xml: wrongXml });
    await run(`document.getElementById('btnImportReport').click()`);
    await new Promise(r => setTimeout(r, 500));
    const badUi = await run(`(function(){
      var root = document.getElementById('impPreview');
      var toast = document.getElementById('toast');
      return { previewHidden: root ? root.hidden : true, toast: toast ? toast.textContent : '',
        name: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        v: window.__gbSt('4.1.1').v };
    })()`);
    mocks.pickReportMock = null;
    const badGuard = await run(`(function(){
      var r = window.__gbImportReport(${JSON.stringify(wrongXml)});
      var ret = window.__gbApplyImported(r, true, { silent: true });
      return { valid: r.valid, cCount: Object.keys(r.c || {}).length, error: r.error || '',
        retError: ret && ret.error || '', name: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        v: window.__gbSt('4.1.1').v };
    })()`);
    const badWordOk = !!(badUi && badUi.previewHidden === true && /导入失败/.test(badUi.toast) &&
      /不是本软件导出/.test(badUi.toast) && /当前项目未改动/.test(badUi.toast) &&
      badUi.name === '不能被清空项目' && badUi.v === 'y' &&
      badGuard.valid === false && badGuard.cCount === 0 && /不是本软件导出/.test(badGuard.error) &&
      /invalid|不是本软件|未找到/.test(badGuard.retError) &&
      badGuard.name === '不能被清空项目' && badGuard.v === 'y');
    report('导入错误 Word：解析判无效且不弹预览、不清空当前项目；直接套用入口同样拦截',
      badWordOk, JSON.stringify({ badUi, badGuard }));
  } catch (eBadWord) {
    mocks.pickReportMock = null;
    report('错误 Word 导入拦截回归', false, String(eBadWord && eBadWord.stack || eBadWord));
  }

  try {
    const engRT2 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZipRT2 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tplRT2 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const vmB = require('vm');
    const sbB = { window: {} }; sbB.window = sbB; vmB.createContext(sbB);
    run50378DataInContext(sbB);
    const BY_B = {};
    sbB.GB_DATA.clauses.forEach(function (c) { BY_B[c.id] = c; });
    const scoreLoc923 = BY_B['9.2.3'].st.r[0][BY_B['9.2.3'].st.r[0].length - 1].loc;
    const scoreTotLoc923 = BY_B['9.2.3'].st.tloc;
    const scoreCTloc923 = BY_B['9.2.3'].tloc;
    const coverNameLoc923 = ((sbB.GB_DATA.meta.loc.cover || []).filter(function (f) { return f.key === 'name'; })[0] || {}).loc;

    /* 手选分与明细不一致：导出统一按实际明细写（明细 10 分、手选 12 分 → 导出 10 分） */
    const qSetup = await run(`(function(){
      var T = window.__gbTest; T.docNew(); T.rvSetProj({ name: '手选分回导测试' });
      var s = window.__gbSt('9.2.3'); s.s = [10]; s.q = '12'; s.ql = 'q';
      return { before: T.clauseScore('9.2.3'), exp: T.clauseExportScore('9.2.3'), fills: window.__gbFills() };
    })()`);
    if (!qSetup || !Array.isArray(qSetup.fills)) throw new Error('生成手选分测试填充指令失败');
    const qTotFill = qSetup.fills.filter(function (f) { return f.t === 'text' && f.l === scoreTotLoc923; })[0] || {};
    const qHeadFill = qSetup.fills.filter(function (f) { return f.t === 'text' && f.l === scoreCTloc923; })[0] || {};
    const qDoc = path.join(PROFILE, 'rt-manual-q.docx');
    await engRT2.fillTemplate(tplRT2, qSetup.fills, qDoc);
    const qXml = await (await JSZipRT2.loadAsync(fs.readFileSync(qDoc))).file('word/document.xml').async('string');
    const qRes = await run(`(function(){
      var r = window.__gbImportReport(${JSON.stringify(qXml)});
      window.__gbApplyImported(r, true, { silent: true });
      var st = window.__gbSt('9.2.3');
      return { valid: r.valid, gotS0: (r.c['9.2.3'] || {}).s && r.c['9.2.3'].s[0],
        gotTot: (r.c['9.2.3'] || {}).tot, q: st.q, ql: st.ql, s0: st.s[0],
        score: window.__gbTest.clauseScore('9.2.3'), before: ${JSON.stringify(qSetup.before)} };
    })()`);
    const qOk = !!(qSetup.before === 12 && qSetup.exp === 10 && qTotFill.v === '10' && qHeadFill.v === '10' &&
      qRes && qRes.valid === true && qRes.gotS0 === 10 && qRes.gotTot === 10 &&
      qRes.s0 === 10 && qRes.score === 10);
    report('Word 导出按实际明细写分：9.2.3 明细 10 分、得分表手选 12 分时导出合计写 10，回导后为 10',
      qOk, JSON.stringify({ exp: qSetup.exp, qTotFill: qTotFill, qHeadFill: qHeadFill, qRes: qRes }));

    /* 旧版 Word 报告仍可能把得分表手选分写进合计格：回导时保留手选覆盖，不退回明细 */
    const qLegacyFills = JSON.parse(JSON.stringify(qSetup.fills)).map(function (f) {
      if (f.t === 'text' && (f.l === scoreTotLoc923 || f.l === scoreCTloc923)) f.v = '12';
      return f;
    });
    const qLegacyDoc = path.join(PROFILE, 'rt-manual-q-legacy.docx');
    await engRT2.fillTemplate(tplRT2, qLegacyFills, qLegacyDoc);
    const qLegacyXml = await (await JSZipRT2.loadAsync(fs.readFileSync(qLegacyDoc))).file('word/document.xml').async('string');
    const qLegacyRes = await run(`(function(){
      var r = window.__gbImportReport(${JSON.stringify(qLegacyXml)});
      window.__gbApplyImported(r, true, { silent: true });
      var st = window.__gbSt('9.2.3');
      return { valid: r.valid, gotS0: (r.c['9.2.3'] || {}).s && r.c['9.2.3'].s[0],
        gotTot: (r.c['9.2.3'] || {}).tot, q: st.q, ql: st.ql, s0: st.s[0],
        score: window.__gbTest.clauseScore('9.2.3') };
    })()`);
    const qLegacyOk = !!(qLegacyRes && qLegacyRes.valid === true && qLegacyRes.gotS0 === 10 && qLegacyRes.gotTot === 12 &&
      String(qLegacyRes.q) === '12' && qLegacyRes.ql === 'q' && qLegacyRes.s0 === 10 && qLegacyRes.score === 12);
    report('旧版 Word 回导保留章节得分表手选分：明细 10 分、合计格 12 分，回导后仍为 12 分',
      qLegacyOk, JSON.stringify(qLegacyRes));

    /* 9.2.3 非法得分文本不能被“洗干净”成合法数字 */
    const scoreCases = {};
    for (const val of ['-5', '5/20', '520', '7']) {
      const f = path.join(PROFILE, 'rt-923-' + val.replace(/[^0-9a-z]/gi, '_') + '.docx');
      const fills923 = [{ t: 'cellAll', l: scoreLoc923, v: val }];
      /* 套用入口现在会拦截“没有任何有效内容的报告”，这里补一个项目名让 -5 用例能走到分数回导校验 */
      if (val === '-5' && coverNameLoc923 != null) fills923.unshift({ t: 'text', l: coverNameLoc923, v: '非法得分回导测试', ph: '单击或点击此处输入文字。', k: 0 });
      await engRT2.fillTemplate(tplRT2, fills923, f);
      const xmlV = await (await JSZipRT2.loadAsync(fs.readFileSync(f))).file('word/document.xml').async('string');
      const gotV = await run(`(function(){
        var r = window.__gbImportReport(${JSON.stringify(xmlV)});
        var out = { valid: r.valid, s0: ((r.c['9.2.3'] || {}).s || [])[0], tot: (r.c['9.2.3'] || {}).tot };
        if (${JSON.stringify(val)} === '-5') {
          window.__gbApplyImported(r, true, { silent: true });
          out.score = window.__gbTest.clauseScore('9.2.3');
        }
        return out;
      })()`);
      scoreCases[val] = gotV;
    }
    const scoreOk = !!(scoreCases['-5'] && scoreCases['-5'].valid === true && scoreCases['-5'].s0 === undefined &&
      scoreCases['-5'].tot === undefined && scoreCases['-5'].score === 0 &&
      scoreCases['5/20'] && scoreCases['5/20'].s0 === undefined &&
      scoreCases['520'] && scoreCases['520'].s0 === undefined &&
      scoreCases['7'] && scoreCases['7'].s0 === 7);
    report('9.2.3 非法得分文本（-5 / 5/20 / 520）不再误解析为合法分数或满分，合法 7 分正常读回',
      scoreOk, JSON.stringify(scoreCases));

    /* 4.2.1 实际提交材料第 10 行：导出克隆行、回导读回；即使 Word 剥掉隐藏标记也能读回且不串后面条文 */
    const attSetup = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var s41 = window.__gbSt('4.2.1');
      s41.att = (s41.att || []).slice();
      while (s41.att.length < 9) s41.att.push(['', '', '']);
      s41.att.push(['04 节能与能源利用/计算书', '材料名称10', 'JN-10']);
      var s42 = window.__gbSt('4.2.2');
      s42.att = (s42.att || []);
      s42.att[0] = ['04 节能与能源利用/后续条文', '后续材料', 'JN-20'];
      return window.__gbFills();
    })()`);
    const attDoc = path.join(PROFILE, 'rt-att-row10.docx');
    await engRT2.fillTemplate(tplRT2, attSetup, attDoc);
    const attXml = await (await JSZipRT2.loadAsync(fs.readFileSync(attDoc))).file('word/document.xml').async('string');
    const attXmlStripped = attXml.replace(/<!--gb_dup-->/g, '')
      .replace(/<w:bookmarkStart\b[^>]*w:name="_gb_[^"]*"[^>]*\/>/g, '');
    const attRes = await run(`(function(){
      var r1 = window.__gbImportReport(${JSON.stringify(attXml)});
      var r2 = window.__gbImportReport(${JSON.stringify(attXmlStripped)});
      function info(r) {
        var a41 = r.c['4.2.1'] && r.c['4.2.1'].att || [];
        var a42 = r.c['4.2.2'] && r.c['4.2.2'].att || [];
        return { valid: r.valid, n41: a41.length, row0: a41[0] || [], row10: a41[9] || [], row42: a42[0] || [] };
      }
      var out = { normal: info(r1), stripped: info(r2) };
      window.__gbApplyImported(r1, true, { silent: true });
      var s41 = window.__gbSt('4.2.1'), s42 = window.__gbSt('4.2.2');
      out.applied = { n41: (s41.att || []).length, row10: (s41.att || [])[9] || [], row42: (s42.att || [])[0] || [] };
      return out;
    })()`);
    const row10 = ['04 节能与能源利用/计算书', '材料名称10', 'JN-10'];
    const row42 = ['04 节能与能源利用/后续条文', '后续材料', 'JN-20'];
    const sameRow = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
    const attOk = !!(attXml.indexOf('材料名称10') >= 0 && attXml.indexOf('JN-10') >= 0 &&
      attRes && attRes.normal.valid === true && attRes.normal.n41 === 10 &&
      sameRow(attRes.normal.row0, ['', '', '']) && sameRow(attRes.normal.row10, row10) && sameRow(attRes.normal.row42, row42) &&
      attRes.stripped.valid === true && attRes.stripped.n41 === 10 &&
      sameRow(attRes.stripped.row10, row10) && sameRow(attRes.stripped.row42, row42) &&
      attRes.applied.n41 === 10 && sameRow(attRes.applied.row10, row10) && sameRow(attRes.applied.row42, row42));
    report('4.2.1 实际提交材料第 10 行导出到自评估报告并能回读；Word 剥掉克隆标记后行序与后续条文仍对齐',
      attOk, JSON.stringify(attRes));
  } catch (eFourFix) {
    report('手选分/9.2.3 非法得分/4.2.1 第 10 行材料回归', false, String(eFourFix && eFourFix.stack || eFourFix));
  }

  /* 表格增删/回导四 bug 回归：删模板原有行不报错、删首行后新增行仍导出、7.2.15 结构勾选回导、混合表自动合计回导 */
  try {
    const delRes = await run(`(async function(){
      var T = window.__gbTest, out = {}, ids = ['5.1.1', '5.2.1', '5.2.2', '6.2.1'];
      try {
        T.docNew();
        for (var ii = 0; ii < ids.length; ii++) {
          var id = ids[ii];
          location.hash = '#/c/' + id.charAt(0) + '/' + id;
          await new Promise(function (r) { setTimeout(r, 300); });
          window.__gbErrs = [];
          var btn = null, rk = '';
          Array.prototype.slice.call(document.querySelectorAll('#view .rc-del')).forEach(function (b) {
            var k = b.getAttribute('data-rk') || '';
            if (!btn && /^b[0-9]+$/.test(k) && +k.slice(1) > 0) { btn = b; rk = k; }
          });
          var tb = btn ? btn.closest('table') : null;
          var bi = tb ? +tb.getAttribute('data-bi') : -1;
          if (btn) btn.click();
          await new Promise(function (r) { setTimeout(r, 220); });
          var st = window.__gbSt(id);
          out[id] = { bi: bi, rk: rk, errs: (window.__gbErrs || []).slice(),
            del: JSON.parse(JSON.stringify(st.del || {})) };
          if (id === '5.1.1') {
            var s521 = window.__gbSt('5.2.1');
            out.link = { del521: JSON.parse(JSON.stringify(s521.del || {})) };
          }
        }
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const delOk5 = !!(delRes && !delRes.__err && delRes['5.1.1'] && delRes['5.2.1'] &&
      delRes['5.2.2'] && delRes['6.2.1'] &&
      ['5.1.1', '5.2.1', '5.2.2', '6.2.1'].every(function (id) {
        var r = delRes[id];
        return r && r.errs.length === 0 && r.rk && r.bi >= 0 && Object.keys(r.del[String(r.bi)] || {}).length >= 1;
      }) &&
      delRes.link && Object.keys(delRes.link.del521['2'] || {}).length >= 1);
    report('删除模板原有行：5.1.1 / 5.2.1 / 5.2.2 / 6.2.1 不再因 st.ins 未初始化抛错，5.1.1 联动删除同步到 5.2.1',
      delOk5, JSON.stringify(delRes));

    const engRow = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZipRow = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tplRow = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const addDel6 = await run(`(async function(){
      var T = window.__gbTest;
      try {
        T.docNew(); window.__gbErrs = [];
        location.hash = '#/c/6/6.2.1';
        await new Promise(function (r) { setTimeout(r, 320); });
        function findBus() {
          var found = null;
          Array.prototype.slice.call(document.querySelectorAll('#view table')).forEach(function (t) {
            if (!found && (t.textContent || '').indexOf('公交站名称') >= 0) found = t;
          });
          return found;
        }
        var tb = findBus();
        var bi = tb ? +tb.getAttribute('data-bi') : -1;
        var add = tb ? tb.querySelector('.rc-add') : null;
        if (add) add.click();
        await new Promise(function (r) { setTimeout(r, 140); });
        var st = window.__gbSt('6.2.1');
        var ins = (st.ins && st.ins[bi]) || [];
        var addId = ins.length ? ins[ins.length - 1].id : '';
        for (var ci = 0; ci < 4; ci++) st.ev['t' + bi + '_' + addId + '_' + ci + '_1'] = '新增站' + ci;
        tb = findBus();
        var del = tb ? tb.querySelector('.rc-del[data-rk="b0"]') : null;
        if (del) del.click();
        await new Promise(function (r) { setTimeout(r, 220); });
        tb = findBus();
        var hasDomVal = false;
        if (tb) Array.prototype.slice.call(tb.querySelectorAll('input,textarea')).forEach(function (inp) {
          if (inp.value === '新增站0') hasDomVal = true;
        });
        var st2 = window.__gbSt('6.2.1');
        var rowDup = window.__gbFills().filter(function (f) {
          return f.t === 'rowDup' && String(f.tag || '').indexOf('row_6_2_1_') === 0;
        }).map(function (f) { return { tag: f.tag, rows: f.rows }; });
        return { bi: bi, addId: addId, errs: (window.__gbErrs || []).slice(),
          insAfterDel: JSON.parse(JSON.stringify((st2.ins || {})[bi] || [])),
          del: JSON.parse(JSON.stringify((st2.del || {})[bi] || {})),
          hasDomVal: hasDomVal, rowDup: rowDup };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    let addDelExportOk = false, addDelParse = null, addDelXml = '';
    if (addDel6 && !addDel6.__err && addDel6.rowDup.length) {
      const fills6 = await run(`window.__gbFills()`);
      const doc6 = path.join(PROFILE, 'rt-add-del-621.docx');
      await engRow.fillTemplate(tplRow, fills6, doc6);
      addDelXml = await (await JSZipRow.loadAsync(fs.readFileSync(doc6))).file('word/document.xml').async('string');
      addDelParse = await run(`(function(){
        var r = window.__gbImportReport(${JSON.stringify(addDelXml)});
        window.__gbApplyImported(r, true, { silent: true });
        var st = window.__gbSt('6.2.1');
        var ins = st.ins && st.ins[6] ? st.ins[6] : [];
        var vals = Object.keys(st.ev || {}).filter(function (k) {
          return /^t6_a[0-9]+_/.test(k) && String(st.ev[k]).indexOf('新增站') >= 0;
        }).map(function (k) { return st.ev[k]; });
        return { valid: r.valid, insN: ins.length, vals: vals, after: ins.length ? ins[0].after : '' };
      })()`);
      addDelExportOk = !!(addDelXml.indexOf('新增站0') >= 0 && addDelXml.indexOf('新增站3') >= 0 &&
        addDelParse && addDelParse.valid === true && addDelParse.insN >= 1 &&
        addDelParse.vals.indexOf('新增站0') >= 0 && addDelParse.vals.indexOf('新增站3') >= 0);
    }
    const addDelOk6 = !!(addDel6 && !addDel6.__err && addDel6.addId && addDel6.errs.length === 0 &&
      addDel6.del['0'] === 1 && addDel6.insAfterDel.length === 1 &&
      addDel6.insAfterDel[0].after === 'b0' && addDel6.hasDomVal &&
      addDel6.rowDup.length === 1 && addDel6.rowDup[0].tag === 'row_6_2_1_6_b0' &&
      addDel6.rowDup[0].rows && addDel6.rowDup[0].rows[0].indexOf('新增站0') >= 0 &&
      addDelExportOk);
    report('6.2.1 新增行挂在首行后：删除模板首行后界面仍显示、导出 Word 保留新增行且回导可读回',
      addDelOk6, JSON.stringify({ addDel6, addDelExportOk, addDelParse }));

    const setup715 = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      var st = window.__gbSt('7.2.15');
      st.ev = { bt715_0: true, bt715_2: true };
      st.s = ['5', '4', '2', '', '2', '', '8', '6', ''];
      st.q = ''; st.ql = 's';
      return { fills: window.__gbFills(), raw: T.clauseRaw('7.2.15'), score: T.clauseScore('7.2.15') };
    })()`);
    const doc715 = path.join(PROFILE, 'rt-715-mix.docx');
    await engRow.fillTemplate(tplRow, setup715.fills, doc715);
    const xml715 = await (await JSZipRow.loadAsync(fs.readFileSync(doc715))).file('word/document.xml').async('string');
    const res715 = await run(`(async function(){
      var T = window.__gbTest;
      try {
        var r = window.__gbImportReport(${JSON.stringify(xml715)});
        var cc = r.c['7.2.15'] || {};
        var parsed = JSON.parse(JSON.stringify({ valid: r.valid, ev: cc.ev || {}, s: cc.s || [], tot: cc.tot }));
        window.__gbApplyImported(r, true, { silent: true });
        var st = window.__gbSt('7.2.15');
        var after = JSON.parse(JSON.stringify({ ev: st.ev || {}, s: (st.s || []).slice(),
          raw: T.clauseRaw('7.2.15'), score: T.clauseScore('7.2.15') }));
        st.s[6] = '2'; st.s[7] = '4';
        var edited = JSON.parse(JSON.stringify({ s: (st.s || []).slice(),
          raw: T.clauseRaw('7.2.15'), score: T.clauseScore('7.2.15') }));
        var xmlAll = ${JSON.stringify(xml715)}.replace(/□((?:<[^>]+>)*)钢结构/g, '√$1钢结构');
        var rAll = window.__gbImportReport(xmlAll);
        var evAll = (rAll.c['7.2.15'] || {}).ev || {};
        return { parsed: parsed, after: after, edited: edited, evAll: JSON.parse(JSON.stringify(evAll)) };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    /* 勾选混合结构时只按混合结构表合计（两部分取平均）计分，不再与混凝土/钢结构三表合并取平均 */
    const ok715 = !!(res715 && !res715.__err && res715.parsed.valid === true &&
      res715.parsed.ev.mc0_0 === true && res715.parsed.ev.mc13_0 === true && !res715.parsed.ev.mc8_0 &&
      (res715.parsed.s[8] === '' || res715.parsed.s[8] == null) &&
      res715.after.ev.bt715_0 === true && res715.after.ev.bt715_2 === true && !res715.after.ev.bt715_1 &&
      res715.after.raw === 7 && res715.after.score === 7 &&
      (res715.after.s[8] === '' || res715.after.s[8] == null) &&
      res715.edited.raw === 3 && res715.edited.score === 3 &&
      res715.evAll.mc0_0 === true && res715.evAll.mc8_0 === true && res715.evAll.mc13_0 === true);
    report('7.2.15 Word 回导：混凝土/钢/混合结构勾选都按段落独立还原；自动平均合计不固化成手填值，改两部分后平均分随之更新',
      ok715, JSON.stringify(res715));

    const setup715m = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var st = window.__gbSt('7.2.15');
      st.ev = { bt715_2: true };
      st.s = ['', '', '', '', '', '', '8', '6', '9'];
      st.q = ''; st.ql = 's';
      return { fills: window.__gbFills(), score: T.clauseScore('7.2.15') };
    })()`);
    const doc715m = path.join(PROFILE, 'rt-715-manual.docx');
    await engRow.fillTemplate(tplRow, setup715m.fills, doc715m);
    const xml715m = await (await JSZipRow.loadAsync(fs.readFileSync(doc715m))).file('word/document.xml').async('string');
    const res715m = await run(`(function(){
      var T = window.__gbTest;
      var r = window.__gbImportReport(${JSON.stringify(xml715m)});
      window.__gbApplyImported(r, true, { silent: true });
      var st = window.__gbSt('7.2.15');
      var after = JSON.parse(JSON.stringify({ s8: (st.s || [])[8], score: T.clauseScore('7.2.15') }));
      st.s[6] = '2'; st.s[7] = '4';
      var edited = JSON.parse(JSON.stringify({ s8: (st.s || [])[8], score: T.clauseScore('7.2.15') }));
      return { valid: r.valid, after: after, edited: edited };
    })()`);
    const ok715m = !!(setup715m.score === 9 && res715m && res715m.valid === true &&
      res715m.after.s8 === 9 && res715m.after.score === 9 &&
      res715m.edited.s8 === 9 && res715m.edited.score === 9);
    report('7.2.15 手填混合表合计与两部分平均值不同（8/6→手填 9）时回导保留覆盖值，不误当自动合计',
      ok715m, JSON.stringify({ setupScore: setup715m.score, res715m }));

    /* #9 空 att 兜底：4.2.1 实际提交材料为空数组时仍补最小空行，界面有输入框和「＋」按钮 */
    const fix9R = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      location.hash = '#/c/4/4.2.1'; await new Promise(function (r) { setTimeout(r, 320); });
      var st = window.__gbSt('4.2.1'); st.att = [];
      location.hash = '#/c/4/4.2.2'; await new Promise(function (r) { setTimeout(r, 120); });
      location.hash = '#/c/4/4.2.1'; await new Promise(function (r) { setTimeout(r, 320); });
      var st2 = window.__gbSt('4.2.1');
      return { attLen: (st2.att || []).length,
        inputs: document.querySelectorAll('.att-table input').length,
        adds: document.querySelectorAll('.att-table .att-row-add').length,
        dels: document.querySelectorAll('.att-table .att-row-del').length };
    })()`);
    const fix9Ok = !!(fix9R && fix9R.attLen >= 1 && fix9R.inputs === fix9R.attLen * 3 &&
      fix9R.adds === fix9R.attLen && fix9R.dels === fix9R.attLen);
    report('#9 4.2.1 实际提交材料 att=[] 时自动补最小空行，界面仍有输入框和新增/删除按钮',
      fix9Ok, JSON.stringify(fix9R));

    /* #10 导出按实际明细得分：明细 5 分、得分表手选 15 分 → 导出各处写 5；明细全空才回退手选 15 */
    const fix10R = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var st = window.__gbSt('4.2.2'); st.s = ['5', '', '']; st.q = '15'; st.ql = 'q';
      var fills = window.__gbFills();
      function vAt(l) { var x = fills.filter(function (f) { return f.t === 'text' && f.l === l; })[0]; return x ? x.v : null; }
      var out = { score: T.clauseScore('4.2.2'), exp: T.clauseExportScore('4.2.2'),
        total: vAt(608), cTloc: vAt(141),
        szScore: T.szData().scores['4.2.2'], rvScore: T.rvData().clauses['4.2.2'].score };
      st.s = ['', '', '']; st.q = '15'; st.ql = 'q';
      var fills2 = window.__gbFills();
      var x2 = fills2.filter(function (f) { return f.t === 'text' && f.l === 608; })[0];
      out.emptyExp = T.clauseExportScore('4.2.2');
      out.emptyTotal = x2 ? x2.v : null;
      return out;
    })()`);
    const fix10Ok = !!(fix10R && fix10R.score === 15 && fix10R.exp === 5 &&
      fix10R.total === '5' && fix10R.cTloc === '5' &&
      fix10R.szScore === 5 && fix10R.rvScore === 5 &&
      fix10R.emptyExp === 15 && fix10R.emptyTotal === '15');
    report('#10 导出按实际明细写分：4.2.2 明细 5 分、手选 15 分时自评估/深圳/审查导出均为 5；明细全空回退手选 15',
      fix10Ok, JSON.stringify(fix10R));

    /* #11 新增行导出顺序按界面 tbSeq 顺序：在 b0 后加 a1、a2，再在 a1 后加 a3，Word 顺序应为 a1,a3,a2 */
    const fix11R = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      location.hash = '#/c/5/5.2.2'; await new Promise(function (r) { setTimeout(r, 350); });
      function tbl() {
        var tbs = document.querySelectorAll('#view table.ev-tbl');
        for (var i = 0; i < tbs.length; i++) if (tbs[i].querySelector('tr[data-rk="b0"] .rc-add')) return tbs[i];
        return null;
      }
      function add(rk) {
        var tb = tbl(), b = tb && tb.querySelector('tr[data-rk="' + rk + '"] .rc-add');
        if (!b) return false; b.click(); return true;
      }
      try {
        add('b0'); await new Promise(function (r) { setTimeout(r, 150); });
        add('b0'); await new Promise(function (r) { setTimeout(r, 150); });
        add('a1'); await new Promise(function (r) { setTimeout(r, 150); });
        var st = window.__gbSt('5.2.2'), ev = st.ev || (st.ev = {});
        ev['t4_a1_1_1'] = 'NEW_A'; ev['t4_a1_2_1'] = 'AH';
        ev['t4_a2_1_1'] = 'NEW_B'; ev['t4_a2_2_1'] = 'BH';
        ev['t4_a3_1_1'] = 'NEW_C'; ev['t4_a3_2_1'] = 'CH';
        var tb = tbl(), dom = [];
        Array.prototype.forEach.call(tb.querySelectorAll('tr[data-rk]'), function (tr) {
          var cells = tr.querySelectorAll('td');
          dom.push({ rk: tr.getAttribute('data-rk'), seq: cells[0] ? cells[0].textContent.trim() : '' });
        });
        return { ins: JSON.parse(JSON.stringify(st.ins && st.ins[4] || [])), dom: dom, fills: window.__gbFills() };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    let fix11Ok = false, fix11Info = { fix11R: fix11R && { ins: fix11R.ins, dom: fix11R.dom } };
    if (fix11R && !fix11R.__err && Array.isArray(fix11R.fills)) {
      const doc11 = path.join(PROFILE, 'rt-fix11-order.docx');
      await engRow.fillTemplate(tplRow, fix11R.fills, doc11);
      const xml11 = await (await JSZipRow.loadAsync(fs.readFileSync(doc11))).file('word/document.xml').async('string');
      const posA = xml11.indexOf('NEW_A'), posB = xml11.indexOf('NEW_B'), posC = xml11.indexOf('NEW_C');
      const uiOrder = (fix11R.dom || []).map(function (x) { return x.rk; }).filter(function (k) { return /^a[0-9]+$/.test(k); }).join(',');
      fix11Info.pos = { A: posA, B: posB, C: posC };
      fix11Info.uiOrder = uiOrder;
      fix11Ok = posA >= 0 && posB >= 0 && posC >= 0 && posA < posC && posC < posB &&
        uiOrder === 'a1,a3,a2';
    }
    report('#11 新增表格行 Word 导出顺序与界面一致：b0 后加 a1/a2、a1 后加 a3，导出顺序为 a1→a3→a2',
      fix11Ok, JSON.stringify(fix11Info));

    /* #12 5.2.2 新增行与后续模板行序号连续：b0 后插入 a1，导出序号为 1,2,3,4,5 且回导新增行首格为 2 */
    const fix12R = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      location.hash = '#/c/5/5.2.2'; await new Promise(function (r) { setTimeout(r, 350); });
      function tbl() {
        var tbs = document.querySelectorAll('#view table.ev-tbl');
        for (var i = 0; i < tbs.length; i++) if (tbs[i].querySelector('tr[data-rk="b0"] .rc-add')) return tbs[i];
        return null;
      }
      try {
        tbl().querySelector('tr[data-rk="b0"] .rc-add').click(); await new Promise(function (r) { setTimeout(r, 150); });
        var st = window.__gbSt('5.2.2'), ev = st.ev || (st.ev = {});
        ev['t4_a1_1_1'] = 'NEW_X'; ev['t4_a1_2_1'] = 'HX';
        var tb = tbl(), dom = [];
        Array.prototype.forEach.call(tb.querySelectorAll('tr[data-rk]'), function (tr) {
          dom.push({ rk: tr.getAttribute('data-rk'), seq: ((tr.querySelector('td') || {}).textContent || '').trim() });
        });
        return { dom: dom, fills: window.__gbFills() };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    let fix12Ok = false, fix12Info = { fix12R: fix12R && fix12R.dom };
    if (fix12R && !fix12R.__err && Array.isArray(fix12R.fills)) {
      const doc12 = path.join(PROFILE, 'rt-fix12-seq.docx');
      await engRow.fillTemplate(tplRow, fix12R.fills, doc12);
      const xml12 = await (await JSZipRow.loadAsync(fs.readFileSync(doc12))).file('word/document.xml').async('string');
      const p12 = await run(`(function(){
        var r = window.__gbImportReport(${JSON.stringify(xml12)});
        return { valid: r.valid, ev: JSON.parse(JSON.stringify((r.c['5.2.2'] || {}).ev || {})) };
      })()`);
      fix12Info.parse = p12;
      fix12Ok = !!(p12 && p12.valid === true && p12.ev.t4_0_0_1 === '1' &&
        p12.ev.t4_a1_0_1 === '2' && p12.ev.t4_1_0_1 === '3' &&
        p12.ev.t4_2_0_1 === '4' && p12.ev.t4_3_0_1 === '5' &&
        p12.ev.t4_a1_1_1 === 'NEW_X' && p12.ev.t4_a1_2_1 === 'HX');
    }
    report('#12 5.2.2 新增行导出自动序号且后续模板行顺延：b0 后插入行序号为 2，导出回读为 1,2,3,4,5',
      fix12Ok, JSON.stringify(fix12Info));

    /* #14 PDF 部分合并建筑类型变化提醒：类型变化时预览明确提醒，同类型/完整 Word 不误报 */
    const fix14R = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      T.rvSetProj({ name: '类型提醒回归', type: '住宅建筑' });
      function preview(type, full, path) {
        T.openImportPreview({ project: { name: '类型提醒回归', type: type }, c: {} }, full, path);
        var txt = (document.getElementById('ipvBody') || {}).textContent || '';
        var cb = document.getElementById('ipvCancel'); if (cb) cb.click();
        return txt;
      }
      var changed = preview('公共建筑', false, '类型变化.pdf');
      var same = preview('住宅建筑', false, '同类型.pdf');
      var word = preview('公共建筑', true, '完整.docx');
      return { changed: changed, same: same, word: word };
    })()`);
    const fix14Ok = !!(fix14R &&
      /建筑类型变化提醒/.test(fix14R.changed) && /当前为“住宅建筑”/.test(fix14R.changed) &&
      /PDF 识别为“公共建筑”/.test(fix14R.changed) && /不再参与计分/.test(fix14R.changed) &&
      /暂计 0 分/.test(fix14R.changed) &&
      !/建筑类型变化提醒/.test(fix14R.same) && !/建筑类型变化提醒/.test(fix14R.word));
    report('#14 PDF 部分导入建筑类型变化提醒：类型变化时预览提示原得分不参与计分/可能暂计0分，同类型和完整Word不误报',
      fix14Ok, JSON.stringify({ changed: fix14R && fix14R.changed, same: fix14R && fix14R.same, word: fix14R && fix14R.word }));

    /* #16 Word 导入预览与套用提示统计：勾选项按识别项计，附件按有效材料行计（9行×3字段=9条） */
    const fix16R = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var att = [], i;
      for (i = 0; i < 9; i++) att.push(['区' + (i + 1), '材料' + (i + 1), '编号' + (i + 1)]);
      var r = { valid: true, project: { name: '统计回归' },
        c: { '4.2.1': { ev: { o2_0: true, o2_1: true }, s: [], att: att } }, tech: {}, scene: {} };
      T.openImportPreview(r, true, '附件预览.docx');
      var body = (document.getElementById('ipvBody') || {}).textContent || '';
      var cb = document.getElementById('ipvCancel'); if (cb) cb.click();
      var ret = window.__gbApplyImported(r, true, { silent: false });
      var toast = (document.getElementById('toast') || {}).textContent || '';
      T.docNew();
      return { body: body, ret: ret, toast: toast };
    })()`);
    const fix16Ok = !!(fix16R && fix16R.ret &&
      /勾选项\s*2\s*处/.test(fix16R.body) && /附件记录\s*9\s*条/.test(fix16R.body) &&
      fix16R.ret.ev === 2 && fix16R.ret.att === 9 &&
      /勾选\s*2\s*处/.test(fix16R.toast) && /附件记录\s*9\s*条/.test(fix16R.toast) &&
      !/附件记录\s*27\s*条/.test(fix16R.toast));
    report('#16 Word 导入预览/套用统计：勾选项 2 处不再为 0，9 行×3 字段附件记录按行计 9 条而非 27 条',
      fix16Ok, JSON.stringify(fix16R));

    /* 导入保护：空白模板 Word / 0 命中 PDF 不得覆盖或合并当前报告；有实际内容的报告仍可正常导入 */
    let fixImp17Ok = false, fixImp17Info = {};
    try {
      const blankExp17 = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        var fills = window.__gbFills();
        return { isArr: Array.isArray(fills), n: (fills || []).length, fills: fills };
      })()`);
      if (!blankExp17 || !blankExp17.isArr) throw new Error('生成空白模板 fills 失败');
      const blankDoc17 = path.join(PROFILE, 'rt-import-empty-word.docx');
      await engRow.fillTemplate(tplRow, blankExp17.fills, blankDoc17);
      const blankXml17 = await (await JSZipRow.loadAsync(fs.readFileSync(blankDoc17))).file('word/document.xml').async('string');
      const fixImp17R = await run(`(function(){
        var T = window.__gbTest, out = {};
        try {
          var by = {}; window.GB_DATA.clauses.forEach(function(c){ by[c.id] = c; });
          T.docNew();
          T.rvSetProj({ name: '原项目不能丢', type: '住宅建筑' });
          window.__gbSt('4.1.1').v = 'y';
          var r = window.__gbImportReport(${JSON.stringify(blankXml17)});
          var sum = window.GBReportIO.importSummary(r, true, { BY: by });
          out.valid = r.valid;
          out.sum = { fields: sum.fields, tech: sum.tech, clauses: sum.clauses, hasContent: sum.hasContent, score: sum.score, ev: sum.ev, att: sum.att };
          T.openImportPreview(r, true, '空白模板.docx');
          var root = document.getElementById('impPreview');
          var body = document.getElementById('ipvBody');
          var ok = document.getElementById('ipvOk');
          var nu = document.getElementById('ipvNew');
          out.previewOpen = !root.hidden;
          out.okDisabled = !!(ok && ok.disabled);
          out.newDisabled = !!(nu && nu.disabled);
          out.body = (body && body.textContent) || '';
          out.sumTxt = (document.getElementById('ipvSum') || {}).textContent || '';
          if (ok) ok.click();
          out.afterClickName = T.rvSetProj({}).project.name || '';
          out.afterClickV = window.__gbSt('4.1.1').v;
          var ret = window.__gbApplyImported(r, true, { silent: true });
          out.retError = (ret && ret.error) || '';
          out.afterApplyName = T.rvSetProj({}).project.name || '';
          out.afterApplyV = window.__gbSt('4.1.1').v;
          var x = document.getElementById('ipvCancel'); if (x) x.click();

          var rp = window.__gbParsePdf('这份 PDF 只有一段普通说明文字，没有条文和项目信息。');
          var sump = window.GBReportIO.importSummary(rp, false, { BY: by });
          T.openImportPreview(rp, false, '空命中.pdf');
          var okp = document.getElementById('ipvOk');
          out.pdf = {
            sum: { fields: sump.fields, clauses: sump.clauses, hasContent: sump.hasContent },
            okDisabled: !!(okp && okp.disabled),
            body: (document.getElementById('ipvBody') || {}).textContent || '',
            sumTxt: (document.getElementById('ipvSum') || {}).textContent || ''
          };
          if (okp) okp.click();
          out.pdfAfterClickName = T.rvSetProj({}).project.name || '';
          out.pdfAfterClickV = window.__gbSt('4.1.1').v;
          var retp = window.__gbApplyImported(rp, false, { silent: true });
          out.pdfRetError = (retp && retp.error) || '';
          out.pdfAfterApplyName = T.rvSetProj({}).project.name || '';
          out.pdfAfterApplyV = window.__gbSt('4.1.1').v;
          var xp = document.getElementById('ipvCancel'); if (xp) xp.click();

          T.openImportPreview({ project: { name: '正常报告' }, c: {} }, false, '正常.pdf');
          var okn = document.getElementById('ipvOk');
          out.normalOkDisabled = !!(okn && okn.disabled);
          var xn = document.getElementById('ipvCancel'); if (xn) xn.click();

          var docsBeforeNew = T.docList().length;
          T.openImportPreview(r, true, '空白模板.docx');
          var un = document.getElementById('ipvNew');
          if (un) un.click();
          out.blankNewTabAdded = T.docList().length === docsBeforeNew + 1;
          out.blankNewTabName = T.rvSetProj({}).project.name || '';
          return out;
        } catch (e) { return { __err: String(e && e.stack || e) }; }
      })()`);
      fixImp17Info = { blankSum: fixImp17R && fixImp17R.sum, pdf: fixImp17R && fixImp17R.pdf,
        okDisabled: fixImp17R && fixImp17R.okDisabled, newDisabled: fixImp17R && fixImp17R.newDisabled,
        afterClick: [fixImp17R && fixImp17R.afterClickName, fixImp17R && fixImp17R.afterClickV],
        afterApply: [fixImp17R && fixImp17R.afterApplyName, fixImp17R && fixImp17R.afterApplyV],
        pdfAfter: [fixImp17R && fixImp17R.pdfAfterApplyName, fixImp17R && fixImp17R.pdfAfterApplyV],
        normalOkDisabled: fixImp17R && fixImp17R.normalOkDisabled,
        err: (fixImp17R && fixImp17R.__err) || fixImp17R.retError || fixImp17R.pdfRetError };
      fixImp17Ok = !!(fixImp17R && !fixImp17R.__err && fixImp17R.valid === true &&
        fixImp17R.sum && fixImp17R.sum.hasContent === false && fixImp17R.sum.clauses === 0 && fixImp17R.sum.fields === 0 &&
        fixImp17R.previewOpen === true && fixImp17R.okDisabled === true && fixImp17R.newDisabled === false &&
        /未识别到可导入的有效内容/.test(fixImp17R.body || '') && /禁止覆盖/.test(fixImp17R.sumTxt || '') &&
        fixImp17R.afterClickName === '原项目不能丢' && fixImp17R.afterClickV === 'y' &&
        /未识别到可导入的有效内容/.test(fixImp17R.retError || '') &&
        fixImp17R.afterApplyName === '原项目不能丢' && fixImp17R.afterApplyV === 'y' &&
        fixImp17R.pdf && fixImp17R.pdf.sum.hasContent === false && fixImp17R.pdf.sum.clauses === 0 &&
        fixImp17R.pdf.okDisabled === true && /未识别到可合并的有效内容/.test(fixImp17R.pdf.body || '') &&
        /禁止合并/.test(fixImp17R.pdf.sumTxt || '') &&
        fixImp17R.pdfAfterClickName === '原项目不能丢' && fixImp17R.pdfAfterClickV === 'y' &&
        /未识别到可合并的有效内容/.test(fixImp17R.pdfRetError || '') &&
        fixImp17R.pdfAfterApplyName === '原项目不能丢' && fixImp17R.pdfAfterApplyV === 'y' &&
        fixImp17R.normalOkDisabled === false &&
        fixImp17R.blankNewTabAdded === true && fixImp17R.blankNewTabName === '');
    } catch (eImp17) { fixImp17Info = { error: String(eImp17 && eImp17.stack || eImp17) }; }
    report('导入保护：空白模板 Word 与 0 命中 PDF 不覆盖/合并当前报告且按钮禁用，仅项目信息/条文真实内容可正常导入',
      fixImp17Ok, JSON.stringify(fixImp17Info));

    /* #18 完整流程端到端：填数据 → 导出 Word → 回导套用 → 界面改分并改项目/材料 → 再次计分 → 再次导出回读 */
    let e2eOk = false, e2eInfo = {};
    try {
      const e2eSetup = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        T.rvSetProj({ name: '端到端流程回归A', type: '住宅建筑', builder: '端到端建设单位' });
        var s923 = window.__gbSt('9.2.3');
        s923.s = [7]; s923.q = ''; s923.ql = '';
        var s421 = window.__gbSt('4.2.1');
        s421.att = s421.att || [];
        if (!s421.att.length) s421.att.push(['', '', '']);
        s421.att[0] = ['04 节能与能源利用/计算书', '端到端材料', 'E2E-01'];
        return { fills: window.__gbFills(), score: T.clauseScore('9.2.3') };
      })()`);
      if (!e2eSetup || !Array.isArray(e2eSetup.fills)) throw new Error('生成端到端导出指令失败');
      const e2eDoc1 = path.join(PROFILE, 'rt-e2e-flow-1.docx');
      await engRow.fillTemplate(tplRow, e2eSetup.fills, e2eDoc1);
      const e2eXml1 = await (await JSZipRow.loadAsync(fs.readFileSync(e2eDoc1))).file('word/document.xml').async('string');
      const e2eImp1 = await run(`(function(){
        var T = window.__gbTest;
        var r = window.__gbImportReport(${JSON.stringify(e2eXml1)});
        T.docNew();
        var ret = window.__gbApplyImported(r, true, { silent: true });
        var p = T.rvSetProj({}).project;
        var st923 = window.__gbSt('9.2.3');
        var st421 = window.__gbSt('4.2.1');
        return { valid: r.valid, ret: !!ret, name: p.name || '', type: p.type || '', builder: p.builder || '',
          s0: st923.s && st923.s[0], score: T.clauseScore('9.2.3'), att0: (st421.att || [])[0] || [] };
      })()`);
      const e2eEdit = await run(`(async function(){
        var T = window.__gbTest;
        location.hash = '#/c/9/9.2.3';
        await new Promise(function (r) { setTimeout(r, 320); });
        var sel = document.querySelector('#view .score-sel[data-i="0"]');
        if (sel) {
          sel.value = '12';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        await new Promise(function (r) { setTimeout(r, 80); });
        T.rvSetProj({ name: '端到端流程回归B' });
        var s421 = window.__gbSt('4.2.1');
        s421.att[0] = ['04 节能与能源利用/计算书', '端到端材料（修改后）', 'E2E-02'];
        return { selFound: !!sel, uiVal: sel ? sel.value : '',
          s0: window.__gbSt('9.2.3').s && window.__gbSt('9.2.3').s[0],
          score: T.clauseScore('9.2.3'), fills: window.__gbFills(), name: T.rvSetProj({}).project.name || '' };
      })()`);
      if (!e2eEdit || !Array.isArray(e2eEdit.fills)) throw new Error('导入后编辑再导出失败');
      const e2eDoc2 = path.join(PROFILE, 'rt-e2e-flow-2.docx');
      await engRow.fillTemplate(tplRow, e2eEdit.fills, e2eDoc2);
      const e2eXml2 = await (await JSZipRow.loadAsync(fs.readFileSync(e2eDoc2))).file('word/document.xml').async('string');
      const e2eImp2 = await run(`(function(){
        var T = window.__gbTest;
        var r = window.__gbImportReport(${JSON.stringify(e2eXml2)});
        T.docNew();
        window.__gbApplyImported(r, true, { silent: true });
        var p = T.rvSetProj({}).project;
        var st923 = window.__gbSt('9.2.3');
        var st421 = window.__gbSt('4.2.1');
        return { valid: r.valid, name: p.name || '', score: T.clauseScore('9.2.3'),
          s0: st923.s && st923.s[0], att0: (st421.att || [])[0] || [] };
      })()`);
      e2eInfo = { setup: e2eSetup.score, imp1: e2eImp1,
        edit: { selFound: e2eEdit.selFound, uiVal: e2eEdit.uiVal, s0: e2eEdit.s0, score: e2eEdit.score, name: e2eEdit.name },
        imp2: e2eImp2 };
      e2eOk = !!(e2eSetup.score === 7 &&
        e2eImp1.valid === true && e2eImp1.ret === true && e2eImp1.name === '端到端流程回归A' &&
        e2eImp1.type === '住宅建筑' && e2eImp1.builder === '端到端建设单位' &&
        e2eImp1.s0 === 7 && e2eImp1.score === 7 &&
        e2eImp1.att0[1] === '端到端材料' && e2eImp1.att0[2] === 'E2E-01' &&
        e2eEdit.selFound === true && e2eEdit.uiVal === '12' && e2eEdit.s0 === 12 &&
        e2eEdit.score === 12 && e2eEdit.name === '端到端流程回归B' &&
        e2eImp2.valid === true && e2eImp2.name === '端到端流程回归B' &&
        e2eImp2.score === 12 && e2eImp2.s0 === 12 &&
        e2eImp2.att0[1] === '端到端材料（修改后）' && e2eImp2.att0[2] === 'E2E-02');
    } catch (eE2E) { e2eInfo = { error: String(eE2E && eE2E.stack || eE2E) }; }
    report('#18 完整链路端到端：导出 Word→回导套用→界面改分并改项目/材料→再次计分→再次导出回读，内容与得分保留一致',
      e2eOk, JSON.stringify(e2eInfo));

    /* #19 导入预览差异：套用前展示与当前项目的新增/修改/删除条文和得分变化，取消不改当前项目 */
    let diffOk = false, diffInfo = {};
    try {
      const diffR = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        T.rvSetProj({ name: '当前对比项目' });
        window.__gbSt('9.2.3').s = [7];
        window.__gbSt('4.2.2').s = ['5', '', ''];
        var curAtt = window.__gbSt('4.2.1');
        curAtt.att = curAtt.att || [];
        if (!curAtt.att.length) curAtt.att.push(['', '', '']);
        curAtt.att[0] = ['04 节能与能源利用/计算书', '保持材料', 'D-01'];
        var incoming = { project: { name: '待导入对比项目' }, c: {
          '4.1.1': { v: 'y', ev: {}, s: [], att: [] },
          '9.2.3': { s: [12], ev: {}, att: [] },
          '4.2.1': { att: [['04 节能与能源利用/计算书', '保持材料', 'D-01']], ev: {}, s: [] }
        } };
        T.openImportPreview(incoming, true, '差异对比.docx');
        var box = document.querySelector('.ipv-diff');
        var full = {
          body: (document.getElementById('ipvBody') || {}).textContent || '',
          summary: box && box.querySelector('.ipv-diff-sum') ? box.querySelector('.ipv-diff-sum').textContent : '',
          details: !!(box && box.querySelector('details.ipv-diff-more')),
          rows: box ? box.querySelectorAll('.ipv-diff-tbl tr').length : 0,
          hasDiff: !!box
        };
        var cancel = document.getElementById('ipvCancel'); if (cancel) cancel.click();
        full.afterName = T.rvSetProj({}).project.name || '';
        full.afterScore = T.clauseScore('9.2.3');
        full.modalHidden = !!(document.getElementById('impPreview') || {}).hidden;

        var pdfIn = { project: {}, c: {
          '4.1.1': { v: 'n', ev: {}, s: [], __hit: { ctl: true, groups: {} } },
          '9.2.3': { v: '', ev: { o0_1: true }, s: [], __hit: { ctl: false, groups: { '0': true } } }
        } };
        T.openImportPreview(pdfIn, false, '差异对比.pdf');
        var pbox = document.querySelector('.ipv-diff');
        var pdf = {
          summary: pbox && pbox.querySelector('.ipv-diff-sum') ? pbox.querySelector('.ipv-diff-sum').textContent : '',
          text: pbox ? pbox.textContent : '',
          hasNote: !!(pbox && pbox.querySelector('.ipv-diff-note')),
          rows: pbox ? pbox.querySelectorAll('.ipv-diff-tbl tr').length : 0
        };
        var c2 = document.getElementById('ipvCancel'); if (c2) c2.click();
        return { full: full, pdf: pdf };
      })()`);
      diffInfo = diffR || {};
      const f = diffR && diffR.full || {}, p = diffR && diffR.pdf || {};
      diffOk = !!(f.hasDiff && f.details && f.summary === '新增 1 条 · 修改 1 条 · 删除 1 条' && f.rows === 3 &&
        /9\.2\.3/.test(f.body) && /得分 7 → 12/.test(f.body) &&
        /4\.1\.1/.test(f.body) && /控制项：达标/.test(f.body) &&
        /4\.2\.2/.test(f.body) && /删除得分 5 分/.test(f.body) &&
        f.afterName === '当前对比项目' && f.afterScore === 7 && f.modalHidden === true &&
        p.summary === '新增 1 条 · 修改 1 条 · 删除 0 条' && p.rows === 2 &&
        p.hasNote && /得分保留/.test(p.text));
    } catch (eDiffTest) { diffInfo = { error: String(eDiffTest && eDiffTest.stack || eDiffTest) }; }
    report('#19 导入预览差异对比：完整 Word 显示新增/修改/删除条文及得分变化，PDF 部分合并只显示命中项且不改当前项目',
      diffOk, JSON.stringify(diffInfo));

    /* #20 国标 5.1.9 评价要点输入框：模板占位是「单击此处输入文字。」，导出统一按输入占位匹配，
       不能把用户正文插到占位前；同类不同写法的 5.1.7/5.2.2/8.1.2/8.1.3 一并覆盖 */
    let ph519Ok = false, ph519Info = {};
    try {
      const p519 = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        var st = window.__gbSt('5.1.9');
        st.ev = st.ev || {};
        st.ev.n6 = '本项目无地下车库。';
        var f = window.__gbFills().filter(function(x){ return x.t === 'text' && x.l === 1962; })[0] || null;
        return { fill: f };
      })()`);
      const p519Doc = path.join(PROFILE, 'rt-519-placeholder.docx');
      await engRow.fillTemplate(tplRow, (p519 && p519.fill) ? [p519.fill] : [], p519Doc);
      const p519Xml = await (await JSZipRow.loadAsync(fs.readFileSync(p519Doc))).file('word/document.xml').async('string');
      const p519Cells = engRow.indexCells(p519Xml);
      const p519Txt = p519Cells[1962]
        ? p519Xml.slice(p519Cells[1962][0], p519Cells[1962][1]).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
        : '[NO_CELL]';
      const auditLocs = [1804, 1825, 1826, 1861, 1962, 2221, 7711, 7763];
      const auditFills = auditLocs.map(function (loc, i) {
        return { t: 'text', l: loc, v: '占位测试' + (i + 1), ph: '单击或点击此处输入文字。', k: 0, hanging: 0, splitLines: true };
      });
      const auditDoc = path.join(PROFILE, 'rt-input-placeholders-audit.docx');
      await engRow.fillTemplate(tplRow, auditFills, auditDoc);
      const auditXml = await (await JSZipRow.loadAsync(fs.readFileSync(auditDoc))).file('word/document.xml').async('string');
      const auditCells = engRow.indexCells(auditXml);
      const auditBad = [];
      auditLocs.forEach(function (loc, i) {
        const got = auditCells[loc]
          ? auditXml.slice(auditCells[loc][0], auditCells[loc][1]).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
          : '[NO_CELL]';
        if (got !== '占位测试' + (i + 1) || /单击/.test(got)) auditBad.push(loc + ':' + got);
      });
      ph519Info = { fill: p519 && p519.fill ? { l: p519.fill.l, ph: p519.fill.ph, splitLines: !!p519.fill.splitLines } : null,
        text: p519Txt, auditBad: auditBad };
      ph519Ok = !!(p519 && p519.fill && p519.fill.ph === '单击或点击此处输入文字。' && p519.fill.splitLines === true &&
        p519Txt === '本项目无地下车库。' && !/单击/.test(p519Txt) && auditBad.length === 0);
    } catch (ePh519) { ph519Info = { error: String(ePh519 && ePh519.stack || ePh519) }; }
    report('#20 国标5.1.9评价要点输入占位：导出只保留用户正文不再残留「单击此处输入文字。」；5.1.7/5.2.2/8.1.2/8.1.3 同类占位写法一并替换正确',
      ph519Ok, JSON.stringify(ph519Info));

    /* #21 选项/证明材料/表格复选框统一为带方框的 ☑（未勾选仍 □）；得分表控制项按模板用无框 √；
       回导同时兼容 ☑ 与旧版 √，覆盖控制项、选项、证明材料、表格复选框、7.2.15 结构类型以及旧报告 PDF 回导 */
    let chk9521Ok = false, chk9521Info = {};
    try {
      const chkR = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        var s411 = window.__gbSt('4.1.1'); s411.v = 'y'; s411.ev = { o2_0: '√', o2_7: '√' }; s411.mt = [true, false, true, false];
        var s412 = window.__gbSt('4.1.2'); s412.v = 'n';
        var s413 = window.__gbSt('4.1.3'); s413.v = '';
        var s427 = window.__gbSt('4.2.7'); s427.ev = { t0_0_1_1_0: '√', t0_0_1_1_2: '√' };
        var s715 = window.__gbSt('7.2.15'); s715.ev = { bt715_0: true, bt715_1: true };
        var fills = window.__gbFills();
        var pick = function (fn) { return fills.filter(fn); };
        var ctl411 = pick(function (f) { return f.t === 'paraCtl' && f.scope === '4.1.1'; })[0] || null;
        var ctl412 = pick(function (f) { return f.t === 'paraCtl' && f.scope === '4.1.2'; })[0] || null;
        var ctlLocs = {}, ctlCount = 0;
        (window.GB_DATA.clauses || []).forEach(function (c) {
          if (c.type === 'control' && c.tloc != null) { ctlLocs[c.tloc] = true; ctlCount++; }
        });
        var t411 = pick(function (f) { return f.t === 'text' && f.l === 91; })[0] || null;
        var ctlMarks = pick(function (f) { return f.t === 'text' && ctlLocs[f.l] === true; })
          .map(function (f) { return f.l + ':' + f.v; });
        var ctlBad = fills.filter(function (f) {
          return f.t === 'text' && ctlLocs[f.l] === true && f.v !== '√' && f.v !== '□';
        }).length + (ctlMarks.length !== ctlCount ? 1 : 0);
        var mt = pick(function (f) { return f.t === 'text' && [186, 189, 192, 195].indexOf(f.l) >= 0; })
          .map(function (f) { return f.l + ':' + f.v; });
        var opts = pick(function (f) { return f.t === 'paraByText' && f.scope === '4.1.1'; })
          .map(function (f) { return String(f.v || ''); });
        var cell = pick(function (f) { return f.t === 'cellChecks' && f.l === 945; })[0] || null;
        var p715 = pick(function (f) { return f.t === 'paraByText' && f.scope === '7.2.15'; })
          .map(function (f) { return String(f.v || ''); });
        var bad = fills.filter(function (f) {
          if (typeof f.v !== 'string' || f.v.indexOf('√') < 0) return false;
          return !(f.t === 'text' && ctlLocs[f.l] === true);
        }).map(function (f) { return f.t + ':' + (f.l || f.scope || '') + ':' + f.v.slice(0, 40); });
        var rtFills = fills.filter(function (f) {
          if (f.scope === '4.1.1' || f.scope === '4.1.2' || f.scope === '7.2.15') return true;
          if (f.t === 'text' && [91, 96, 101, 186, 189, 192, 195].indexOf(f.l) >= 0) return true;
          if ((f.t === 'cellAll' || f.t === 'cellChecks') && f.l === 945) return true;
          return false;
        });
        var pdf = window.__gbParsePdf('4.1.1 控制项一\\n☑达标 □不达标\\n4.1.2 控制项二\\n□达标 ☑不达标\\n4.1.3 控制项三\\n□达标 □不达标');
        return { ctl411: ctl411, ctl412: ctl412, t411: t411, mt: mt, opts: opts, cell: cell,
          p715: p715, bad: bad, rtFills: rtFills, ctlCount: ctlCount, ctlBad: ctlBad,
          pdf: { a: (pdf.c['4.1.1'] || {}).v, b: (pdf.c['4.1.2'] || {}).v, c: (pdf.c['4.1.3'] || {}).v } };
      })()`);
      const engChk = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
      const JSZipChk = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
      const vmChk = require('vm');
      const sbChk = { window: {} }; sbChk.window = sbChk; vmChk.createContext(sbChk);
      run50378DataInContext(sbChk);
      vmChk.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sbChk);
      const DChk = sbChk.GB_DATA, BYChk = {};
      DChk.clauses.forEach(function (c) { BYChk[c.id] = c; });
      const idsChk = ['4.1.1', '4.1.2', '4.2.7', '7.2.15'];
      const CSChk = DChk.clauses.filter(function (c) { return idsChk.indexOf(c.id) >= 0; });
      const chkDoc = path.join(PROFILE, 'rt-checkbox-boxed.docx');
      const fillResChk = await engChk.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'),
        chkR && chkR.rtFills || [], chkDoc);
      const chkXml = await (await JSZipChk.loadAsync(fs.readFileSync(chkDoc))).file('word/document.xml').async('string');
      const xmlRowOf = function (txt) {
        const k = chkXml.indexOf(txt);
        if (k < 0) return '';
        const a = chkXml.lastIndexOf('<w:tr', k), b = chkXml.indexOf('</w:tr>', k);
        return a >= 0 && b > a ? chkXml.slice(a, b + 7) : '';
      };
      const row411Xml = xmlRowOf('场地应避开滑坡、泥石流');
      const row412Xml = xmlRowOf('建筑结构应满足承载力和建筑使用功能要求');
      const xmlCtlScoreOk = /<w:t>√<\/w:t>/.test(row411Xml) && !/[☑□]/.test(row411Xml) &&
        /<w:t>□<\/w:t>/.test(row412Xml) && !/[√☑]/.test(row412Xml);
      /* 达标自评那一行：原生复选框内容控件 w14:checkbox（可点击切换），
         已勾/未勾用 MS Gothic 同字族 ☑(2611)/☐(2610)，方框同尺寸；段落 pPr 行距 288 与
         模板控件 run 的加粗 12pt rPr 均保持；状态数量与 45 条控制项一致、w:id 全篇唯一。 */
      const ctlParaList21 = chkXml.match(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w14:checkbox\b(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g) || [];
      const ctlStates21 = function (p) {
        return (p.match(/<w14:checked\b[^>]*\bw14:val="([^"]*)"/g) || []).map(function (s) {
          return (/w14:val="([^"]*)"/.exec(s) || [])[1] || '';
        }).join(',');
      };
      const pY21 = ctlParaList21.filter(function (p) { return ctlStates21(p) === '1,0'; });
      const pN21 = ctlParaList21.filter(function (p) { return ctlStates21(p) === '0,1'; });
      const pU21 = ctlParaList21.filter(function (p) { return ctlStates21(p) === '0,0'; });
      const pYx21 = pY21[0] || '', pNx21 = pN21[0] || '', pUx21 = pU21[0] || '';
      const plainCtl21 = function (p) { return p.replace(/<[^>]+>/g, ''); };
      const ctlIds21 = (chkXml.match(/<w:sdt><w:sdtPr>[\s\S]*?<w:id w:val="(\d+)"\/><w14:checkbox>/g) || []).map(function (s) {
        return (/<w:id w:val="(\d+)"\/>/.exec(s) || [])[1] || '';
      });
      const xmlCtlLineOk = ctlParaList21.length === 2 &&
        pY21.length === 1 && pN21.length === 1 && pU21.length === 0 &&
        plainCtl21(pYx21) === '☑ 达标　☐ 不达标' &&
        plainCtl21(pNx21) === '☐ 达标　☑ 不达标' &&
        /<w:pPr>[\s\S]*?<w:spacing w:line="288" w:lineRule="auto"\/>[\s\S]*?<\/w:pPr>/.test(pYx21) &&
        /<w:rPr><w:rFonts w:ascii="MS Gothic"[^>]*\/><w:b\/>(?:(?!<\/w:rPr>)[\s\S])*<w:sz w:val="24"\/>/.test(pYx21) &&
        /<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<w:b\/>(?:(?!<\/w:rPr>)[\s\S])*<w:sz w:val="24"\/>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr><w:t xml:space="preserve"> 达标　<\/w:t>/.test(pYx21) &&
        (pYx21.match(/w14:checkedState w14:val="2611" w14:font="MS Gothic"/g) || []).length === 2 &&
        (pYx21.match(/w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/g) || []).length === 2 &&
        (pYx21.match(/<w14:checkbox>/g) || []).length === 2 && !/<w:control\b/.test(pYx21) &&
        !/<w:control\b/.test(chkXml) &&
        ctlIds21.length === 4 && new Set(ctlIds21).size === 4;
      const parsedChk = sbChk.GBReportIO.parseDocxReport(chkXml,
        { D: DChk, CS: CSChk, BY: BYChk, stTables: function () { return []; } }, {});
      const p411 = (parsedChk.c && parsedChk.c['4.1.1']) || {};
      const p412 = (parsedChk.c && parsedChk.c['4.1.2']) || {};
      const p427 = (parsedChk.c && parsedChk.c['4.2.7']) || {};
      const p715 = (parsedChk.c && parsedChk.c['7.2.15']) || {};
      const e411 = p411.ev || {}, e427 = p427.ev || {}, e715 = p715.ev || {};
      const optTxt = (chkR.opts || []).join(' | ');
      const cellTxt = String((chkR.cell || {}).fallback || '');
      chk9521Info = { ctl411: chkR.ctl411 && chkR.ctl411.v, ctl412: chkR.ctl412 && chkR.ctl412.v,
        t411: chkR.t411 && chkR.t411.v, mt: chkR.mt, cell: cellTxt, p715: chkR.p715,
        ctlCount: chkR.ctlCount, ctlBad: chkR.ctlBad, xmlCtlScoreOk: xmlCtlScoreOk, xmlCtlLineOk: xmlCtlLineOk,
        bad: chkR.bad, pdf: chkR.pdf, skipped: fillResChk && fillResChk.skipped,
        parsed: { v411: p411.v, v412: p412.v, e411: e411, mt411: p411.mt,
          e427: { a: e427.t0_0_1_1_0, b: e427.t0_0_1_1_1, c: e427.t0_0_1_1_2 },
          e715: { a: e715.mc0_0, b: e715.mc8_0, c: e715.mc13_0 } } };
      chk9521Ok = !!(chkR &&
        chkR.ctl411 && chkR.ctl411.v === '☑ 达标　☐ 不达标' &&
        chkR.ctl412 && chkR.ctl412.v === '☐ 达标　☑ 不达标' &&
        chkR.t411 && chkR.t411.v === '√' &&
        chkR.ctlCount > 0 && chkR.ctlBad === 0 && xmlCtlScoreOk && xmlCtlLineOk &&
        chkR.mt && chkR.mt.join('|') === '186:☑|189:□|192:☑|195:□' &&
        /☑滑坡/.test(optTxt) && /☑以上皆无/.test(optTxt) && /□泥石流/.test(optTxt) && optTxt.indexOf('√') < 0 &&
        /☑耐腐蚀\s*□抗老化\s*☑耐久性能好/.test(cellTxt) &&
        (chkR.p715 || []).join('|') === '☑混凝土结构|☑钢结构|□混合结构' &&
        chkR.bad && chkR.bad.length === 0 &&
        chkR.pdf && chkR.pdf.a === 'y' && chkR.pdf.b === 'n' && chkR.pdf.c === '' &&
        p411.v === 'y' && p412.v === 'n' &&
        e411.o2_0 === true && e411.o2_7 === true && !e411.o2_1 &&
        p411.mt && p411.mt[0] === true && !p411.mt[1] && p411.mt[2] === true && !p411.mt[3] &&
        e427.t0_0_1_1_0 === true && !e427.t0_0_1_1_1 && e427.t0_0_1_1_2 === true &&
        e715.mc0_0 === true && e715.mc8_0 === true && !e715.mc13_0 &&
        fillResChk && fillResChk.skipped === 0);
    } catch (eChk9521) { chk9521Info = { error: String(eChk9521 && eChk9521.stack || eChk9521) }; }
    report('#21 输出报告选项/证明材料/表格复选框统一为带方框 ☑（未勾仍 □），得分表控制项按模板用无框 √，控制项达标自评为原生复选框内容控件；控制项/选项/证明材料/表格复选框/7.2.15 全量生效且 Word/PDF 回导兼容',
      chk9521Ok, JSON.stringify(chk9521Info));

    /* #22 5.2.7 / 8.2.9 高分档自评得分格：界面上合为一格，模板与导出 Word 也必须纵向合并 */
    let mg9522Ok = false, mg9522Info = {};
    try {
      const engMg = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
      const JSZipMg = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
      const tplMg = path.join(ROOT, 'desktop', 'assets', 'template.docx');
      const zMg = await JSZipMg.loadAsync(fs.readFileSync(tplMg));
      const tplXmlMg = await zMg.file('word/document.xml').async('string');
      const tplCellsMg = engMg.indexCells(tplXmlMg);
      const rawMg = require(path.join(ROOT, 'desktop', 'standards.js')).get(path.join(ROOT, 'app'), 'gb50378-2024');
      const segOfMg = function (loc, x, cs) { return loc == null || !cs[loc] ? '' : x.slice(cs[loc][0], cs[loc][1]); };
      const isContMg = function (s) { return /<w:vMerge(?:\s+w:val="(?:continue)")?\s*\/>/.test(s) && !/<w:vMerge\s+w:val="restart"/.test(s); };
      const isRestartMg = function (s) { return /<w:vMerge\s+w:val="restart"\s*\/>/.test(s); };
      const missMg = [];
      (rawMg.clauses || []).forEach(function (c) {
        if (!c.st || !c.st.r) return;
        const rows = c.st.r;
        rows.forEach(function (row, ri) {
          const lc = row && row[row.length - 1];
          if (!lc || !lc.hid || lc.loc == null) return;
          if (!isContMg(segOfMg(lc.loc, tplXmlMg, tplCellsMg))) missMg.push(c.id + '#' + ri + ':cont');
          let hi = ri;
          while (hi > 0) {
            const up = rows[hi - 1] && rows[hi - 1][rows[hi - 1].length - 1];
            if (!up || !up.hid) break;
            hi--;
          }
          const hc = rows[hi] && rows[hi][rows[hi].length - 1];
          if (hc && !hc.hid && !isRestartMg(segOfMg(hc.loc, tplXmlMg, tplCellsMg))) missMg.push(c.id + '#' + hi + ':restart');
        });
      });
      const mgRun = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        var a = window.__gbSt('5.2.7'); a.s = a.s || []; a.s[3] = '2'; a.s[8] = '4';
        var b = window.__gbSt('8.2.9'); b.s = b.s || []; b.s[0] = '3';
        var fills = window.__gbFills();
        var locs = [2509, 2514, 2536, 2541, 8900, 8905];
        var only = fills.filter(function (f) { return f.t === 'text' && locs.indexOf(f.l) >= 0; });
        return { only: only, vals: only.map(function (f) { return f.l + ':' + f.v; }) };
      })()`);
      const mgDoc = path.join(PROFILE, 'rt-merged-score.docx');
      const mgFill = await engMg.fillTemplate(tplMg, (mgRun && mgRun.only) || [], mgDoc);
      const mgOutBuf = fs.readFileSync(mgDoc);
      const mgOutZip = await JSZipMg.loadAsync(mgOutBuf);
      const mgOutXml = await mgOutZip.file('word/document.xml').async('string');
      const mgOutCells = engMg.indexCells(mgOutXml);
      const txtOfMg = function (seg) {
        return (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
          .map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').trim();
      };
      const wantMg = [[2509, '2', 'restart'], [2514, '', 'continue'], [2536, '4', 'restart'], [2541, '', 'continue'], [8900, '3', 'restart'], [8905, '', 'continue']];
      const badCellsMg = [];
      wantMg.forEach(function (w) {
        const seg = segOfMg(w[0], mgOutXml, mgOutCells);
        const txt = txtOfMg(seg);
        const mgOkTag = w[2] === 'restart' ? isRestartMg(seg) : isContMg(seg);
        if (!mgOkTag || txt !== w[1]) badCellsMg.push({ loc: w[0], txt: txt, tag: mgOkTag });
      });
      const verMg = await engMg.verifyDocx(mgOutBuf);
      const vmMg = require('vm');
      const sbMg = { window: {} }; sbMg.window = sbMg; vmMg.createContext(sbMg);
      run50378DataInContext(sbMg);
      vmMg.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sbMg);
      const DMg = sbMg.GB_DATA, BYMg = {};
      DMg.clauses.forEach(function (c) { BYMg[c.id] = c; });
      const CSMg = DMg.clauses.filter(function (c) { return ['5.2.7', '8.2.9'].indexOf(c.id) >= 0; });
      const stTablesMg = function (c) { const a = []; if (c.st) a.push(c.st); if (c.st && c.st.more) c.st.more.forEach(function (t) { a.push(t); }); return a; };
      const parsedMg = sbMg.GBReportIO.parseDocxReport(mgOutXml,
        { D: DMg, CS: CSMg, BY: BYMg, stTables: stTablesMg }, {});
      const s527Mg = (parsedMg.c && parsedMg.c['5.2.7'] && parsedMg.c['5.2.7'].s) || [];
      const s829Mg = (parsedMg.c && parsedMg.c['8.2.9'] && parsedMg.c['8.2.9'].s) || [];
      mg9522Info = { miss: missMg, fills: mgRun && mgRun.vals, badCells: badCellsMg, verify: verMg,
        read: { s527: s527Mg, s829: s829Mg }, skipped: mgFill && mgFill.skipped };
      mg9522Ok = !!(missMg.length === 0 && mgRun && mgRun.only && mgRun.only.length === 6 &&
        badCellsMg.length === 0 && verMg && verMg.ok &&
        s527Mg[3] === 2 && s527Mg[8] === 4 && s829Mg[0] === 3);
    } catch (eMg9522) { mg9522Info = { error: String(eMg9522 && eMg9522.stack || eMg9522) }; }
    report('#22 5.2.7（住宅/公建楼板撞击声）与 8.2.9 高分档自评得分：模板及导出 Word 两格纵向合并为一格，回导得分保留',
      mg9522Ok, JSON.stringify(mg9522Info));

    /* #23 5.2.7 建筑类别前的 Wingdings 方框：按总览「建筑类型」自动勾选（导出 Word 与界面同步） */
    let bt9523Ok = false, bt9523Info = {};
    try {
      const btRun = await run(`(function(){
        var T = window.__gbTest; T.docNew();
        var types = ['公共建筑', '住宅建筑', '住宅+公建混合', ''];
        var out = {};
        types.forEach(function (tp) {
          T.rvSetProj({ type: tp });
          var fills = window.__gbFills();
          out[tp || 'empty'] = fills.filter(function (f) {
            return f.t === 'sym' && [2488, 2515, 2550, 2568].indexOf(f.l) >= 0;
          }).map(function (f) { return f.l + ':' + f.ch; }).sort();
        });
        return out;
      })()`);
      const publicFills9523 = await run(`(function(){
        var T = window.__gbTest; T.docNew(); T.rvSetProj({ type: '公共建筑' });
        return window.__gbFills().filter(function (f) {
          return f.t === 'sym' && [2488, 2515, 2550, 2568].indexOf(f.l) >= 0;
        });
      })()`);
      const engBt = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
      const JSZipBt = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
      const tplBt = path.join(ROOT, 'desktop', 'assets', 'template.docx');
      const btDoc = path.join(PROFILE, 'rt-bt-symbol.docx');
      const btFill = await engBt.fillTemplate(tplBt, publicFills9523 || [], btDoc);
      const btBuf = fs.readFileSync(btDoc);
      const btXml = await (await JSZipBt.loadAsync(btBuf)).file('word/document.xml').async('string');
      const btCells = engBt.indexCells(btXml);
      const symOf = function (loc) {
        const seg = btXml.slice(btCells[loc][0], btCells[loc][1]);
        const m = /<w:sym\b[^>]*w:char="([^"]+)"/.exec(seg);
        const txt = (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
          .map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').trim();
        return { ch: m ? m[1] : '', txt: txt };
      };
      const btCellsOut = { r1: symOf(2488), p1: symOf(2515), r2: symOf(2550), p2: symOf(2568) };
      const btVer = await engBt.verifyDocx(btBuf);
      const uiBt = await run(`(async function(){
        var T = window.__gbTest;
        T.docNew(); location.hash = '#/'; await new Promise(function(r){ setTimeout(r, 60); });
        T.rvSetProj({ type: '公共建筑' });
        location.hash = '#/c/5/5.2.7'; await new Promise(function(r){ setTimeout(r, 100); });
        var htmlPub = document.querySelector('#view').innerHTML;
        var tblPub = document.querySelector('table.score-tbl');
        var trsPub = tblPub ? Array.prototype.slice.call(tblPub.querySelectorAll('tbody tr')).filter(function (tr) {
          return !tr.classList.contains('total');
        }) : [];
        var thPub = tblPub ? Array.prototype.slice.call(tblPub.querySelectorAll('thead th')) : [];
        var firstPub = trsPub[0], secondPub = trsPub[1];
        var pubCol0Span = firstPub && firstPub.cells[0] ? firstPub.cells[0].rowSpan : 0;
        var pubSecondLeft = secondPub && secondPub.cells[0] ? secondPub.cells[0].getBoundingClientRect().left : -1;
        var pubCol1Left = thPub[1] ? thPub[1].getBoundingClientRect().left : -2;
        var pubCol0NoWrap = firstPub && firstPub.cells[0] ? getComputedStyle(firstPub.cells[0]).whiteSpace : '';
        location.hash = '#/'; await new Promise(function(r){ setTimeout(r, 60); });
        T.rvSetProj({ type: '住宅+公建混合' });
        location.hash = '#/c/5/5.2.7'; await new Promise(function(r){ setTimeout(r, 100); });
        var htmlMix = document.querySelector('#view').innerHTML;
        location.hash = '#/'; await new Promise(function(r){ setTimeout(r, 60); });
        T.rvSetProj({ type: '' });
        location.hash = '#/c/5/5.2.7'; await new Promise(function(r){ setTimeout(r, 100); });
        var htmlEmpty = document.querySelector('#view').innerHTML;
        T.docNew();
        return {
          pubChecked: /☑\\s*公共建筑/.test(htmlPub), resCheckedPub: /☑\\s*住宅建筑/.test(htmlPub),
          mixRes: /☑\\s*住宅建筑/.test(htmlMix), mixPub: /☑\\s*公共建筑/.test(htmlMix),
          emptyRes: /□\\s*住宅建筑/.test(htmlEmpty), emptyPub: /□\\s*公共建筑/.test(htmlEmpty),
          emptyHasTick: /☑\\s*(住宅建筑|公共建筑)/.test(htmlEmpty),
          pubCol0Span: pubCol0Span, pubSecondLeft: pubSecondLeft, pubCol1Left: pubCol1Left,
          pubCol0NoWrap: pubCol0NoWrap
        };
      })()`);
      bt9523Info = { fills: btRun, cells: btCellsOut, verify: btVer, skipped: btFill && btFill.skipped, ui: uiBt };
      const exp9523 = {
        '公共建筑': ['2488:00A8', '2515:F0FE', '2550:00A8', '2568:F0FE'],
        '住宅建筑': ['2488:F0FE', '2515:00A8', '2550:F0FE', '2568:00A8'],
        '住宅+公建混合': ['2488:F0FE', '2515:F0FE', '2550:F0FE', '2568:F0FE'],
        'empty': ['2488:00A8', '2515:00A8', '2550:00A8', '2568:00A8']
      };
      bt9523Ok = !!(btRun && Object.keys(exp9523).every(function (k) {
        return JSON.stringify(btRun[k]) === JSON.stringify(exp9523[k]);
      }) &&
        btCellsOut.r1.ch === '00A8' && /住宅建筑/.test(btCellsOut.r1.txt) &&
        btCellsOut.p1.ch === 'F0FE' && /公共建筑/.test(btCellsOut.p1.txt) &&
        btCellsOut.r2.ch === '00A8' && btCellsOut.p2.ch === 'F0FE' &&
        btVer && btVer.ok && uiBt &&
        uiBt.pubChecked && !uiBt.resCheckedPub && uiBt.mixRes && uiBt.mixPub &&
        uiBt.emptyRes && uiBt.emptyPub && !uiBt.emptyHasTick &&
        uiBt.pubCol0Span === 5 && Math.abs(uiBt.pubSecondLeft - uiBt.pubCol1Left) <= 1 &&
        uiBt.pubCol0NoWrap === 'nowrap');
    } catch (eBt9523) { bt9523Info = { error: String(eBt9523 && eBt9523.stack || eBt9523) }; }
    report('#23 5.2.7 建筑类别（住宅建筑/公共建筑）方框按总览「建筑类型」自动勾选：导出 Word 符号与界面显示同步',
      bt9523Ok, JSON.stringify(bt9523Info));
  } catch (eFiveFix) {
    report('删行/新增行导出/7.2.15 勾选与平均分回导回归', false, String(eFiveFix && eFiveFix.stack || eFiveFix));
  }

  /* #24 其他所有含「住宅建筑 / 公共建筑」标题方框的条文（得分自评 + 评价要点）：
     导出 Word 的 Wingdings 符号与 ActiveX 复选框统一按总览「建筑类型」自动勾选，界面同步显示 */
  try {
    const btClauses24 = ['5.2.8', '5.2.10', '6.2.3', '7.2.1', '7.2.2', '7.2.3', '7.2.14', '8.1.1', '8.1.3', '8.2.3'];
    const btTypes24 = ['公共建筑', '住宅建筑', '住宅+公建混合', ''];
    const btKeys24 = ['公共建筑', '住宅建筑', '住宅+公建混合', 'empty'];
    const btExpect24 = { '公共建筑': [0, 16], '住宅建筑': [16, 0], '住宅+公建混合': [16, 16], 'empty': [0, 0] };
    const fills24 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var types = ${JSON.stringify(btTypes24)};
      var out = {};
      types.forEach(function (tp) {
        T.rvSetProj({ type: tp });
        var F = window.__gbFills();
        out[tp || 'empty'] = {
          all: F.filter(function (f) { return f.t === 'paraCheck' || f.t === 'scoreCheck'; }),
          pc: F.filter(function (f) { return f.t === 'paraCheck'; }).length,
          sc: F.filter(function (f) { return f.t === 'scoreCheck'; }).length,
          t715: F.filter(function (f) { return f.t === 'scoreCheck' && f.scope === '7.2.15'; }).length
        };
      });
      T.docNew();
      return out;
    })()`);
    const eng24 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip24 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl24 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const btCheck24 = {};
    let btExpOk24 = true;
    for (const key of btKeys24) {
      const info = fills24 && fills24[key];
      if (!info || info.pc !== 18 || info.sc !== 14 || info.t715 !== 0) { btExpOk24 = false; btCheck24[key] = { fills: info && { pc: info.pc, sc: info.sc, t715: info.t715 } }; continue; }
      const outPath = path.join(PROFILE, 'rt-btall-' + key + '.docx');
      const fres = await eng24.fillTemplate(tpl24, info.all, outPath);
      const buf = fs.readFileSync(outPath);
      const zip = await JSZip24.loadAsync(buf);
      const xml = await zip.file('word/document.xml').async('string');
      const paras = eng24.indexParas(xml);
      const tblRe = /<w:tbl(?=[\s>])|<\/w:tbl>/g;
      let mt, depth = 0, ts = -1;
      const tabs = [];
      while ((mt = tblRe.exec(xml)) !== null) {
        if (mt[0].charAt(1) === '/') { if (depth > 0) { depth--; if (depth === 0) tabs.push([ts, mt.index + mt[0].length]); } }
        else if (!/\/>$/.test(mt[0])) { if (depth === 0) ts = mt.index; depth++; }
      }
      const inTab = function (pos) {
        let lo = 0, hi = tabs.length - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (tabs[mid][0] <= pos) { if (pos < tabs[mid][1]) return true; lo = mid + 1; }
          else hi = mid - 1;
        }
        return false;
      };
      const heads = [];
      for (let i = 0; i < paras.length; i++) {
        const p = paras[i];
        if (inTab(p[0])) continue;
        const seg = xml.slice(p[0], p[1]);
        const t = (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').replace(/\s+/g, '');
        const core = t.replace(/^[☑□]\s*/, '');
        if (core !== '住宅建筑' && core !== '公共建筑') continue;
        const sm = /<w:sym\b[^>]*w:char="([^"]+)"/.exec(seg);
        heads.push({ core: core, mark: t.slice(0, 1), sym: sm ? sm[1] : '', ctl: /<w:control\b/.test(seg), obj: /<w:object\b/.test(seg) });
      }
      const exp = btExpect24[key];
      const rT = heads.filter(function (h) { return h.core === '住宅建筑' && (h.mark === '☑' || h.sym === 'F0FE'); }).length;
      const pT = heads.filter(function (h) { return h.core === '公共建筑' && (h.mark === '☑' || h.sym === 'F0FE'); }).length;
      const bad = heads.filter(function (h) { return h.ctl || h.obj || (!h.sym && !/[☑□]/.test(h.mark)); }).length;
      const ver = await eng24.verifyDocx(buf);
      btCheck24[key] = {
        n: heads.length,
        r: heads.filter(function (h) { return h.core === '住宅建筑'; }).length,
        p: heads.filter(function (h) { return h.core === '公共建筑'; }).length,
        rT: rT, pT: pT, bad: bad,
        miss: (fres && fres.missPara || []).length,
        conflicts: (fres && fres.conflicts || []).length,
        verify: !!(ver && ver.ok)
      };
      if (!(heads.length === 32 && btCheck24[key].r === 16 && btCheck24[key].p === 16 &&
        rT === exp[0] && pT === exp[1] && bad === 0 && !btCheck24[key].miss &&
        !btCheck24[key].conflicts && btCheck24[key].verify)) btExpOk24 = false;
    }
    const ui24 = await run(`(async function(){
      var T = window.__gbTest;
      var ids = ${JSON.stringify(btClauses24)};
      var types = ${JSON.stringify(btTypes24)};
      var out = {};
      for (var ti = 0; ti < types.length; ti++) {
        var tp = types[ti], key = tp || 'empty';
        T.docNew(); T.rvSetProj({ type: tp });
        out[key] = {};
        for (var ci = 0; ci < ids.length; ci++) {
          var id = ids[ci], ch = id.split('.')[0];
          location.hash = '#/'; await new Promise(function (r) { setTimeout(r, 25); });
          location.hash = '#/c/' + ch + '/' + id; await new Promise(function (r) { setTimeout(r, 70); });
          var html = document.querySelector('#view').innerHTML;
          out[key][id] = {
            rT: /☑\\s*住宅建筑/.test(html), pT: /☑\\s*公共建筑/.test(html),
            rB: /□\\s*住宅建筑/.test(html), pB: /□\\s*公共建筑/.test(html)
          };
        }
      }
      T.docNew();
      return out;
    })()`);
    let uiOk24 = true;
    for (const key of btKeys24) {
      for (const id of btClauses24) {
        const u = ui24 && ui24[key] && ui24[key][id];
        if (!u) { uiOk24 = false; continue; }
        if (key === '公共建筑') {
          if (!(u.pT && !u.rT && (id !== '5.2.8' || u.rB))) uiOk24 = false;
        } else if (key === '住宅建筑') {
          if (!(u.rT && !u.pT && (id !== '5.2.8' || u.pB))) uiOk24 = false;
        } else if (key === '住宅+公建混合') {
          if (!(u.rT && u.pT)) uiOk24 = false;
        } else if (!(u.rB && u.pB && !u.rT && !u.pT)) uiOk24 = false;
      }
    }
    report('#24 其余 10 条含住宅/公共建筑标题方框的条文：导出 Word 32 处方框按建筑类型自动勾选，界面同步显示',
      !!(btExpOk24 && uiOk24), JSON.stringify({ exp: btExpOk24, ui: uiOk24, export: btCheck24, vis: ui24 && ui24['公共建筑'] && ui24['公共建筑']['7.2.1'] }));
  } catch (eBtAll) {
    report('#24 其余 10 条含住宅/公共建筑标题方框的条文：导出 Word 32 处方框按建筑类型自动勾选，界面同步显示',
      false, String(eBtAll && eBtAll.stack || eBtAll));
  }

  /* #25 模板所有「点击填写」窗体域格：导出后去掉 FORMTEXT 窗体代码与下划线，5.2.1 等自评得分/合计居中 */
  let phClean25Ok = false, phClean25Info = {};
  try {
    const eng25 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip25 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl25 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const z25 = await JSZip25.loadAsync(fs.readFileSync(tpl25));
    const x25 = await z25.file('word/document.xml').async('string');
    const cs25 = eng25.indexCells(x25);
    const fillsAll25 = [];
    for (let i25 = 0; i25 < cs25.length; i25++) {
      const seg25 = x25.slice(cs25[i25][0], cs25[i25][1]);
      if (/<w:t(?:\s[^>]*)?>点击填写<\/w:t>/.test(seg25)) fillsAll25.push({ t: 'text', l: i25, v: 'X', ph: '点击填写' });
    }
    const outAll25 = path.join(PROFILE, 'ph-clean-all-25.docx');
    const resAll25 = await eng25.fillTemplate(tpl25, fillsAll25, outAll25);
    const zo25 = await JSZip25.loadAsync(fs.readFileSync(outAll25));
    const xo25 = await zo25.file('word/document.xml').async('string');
    const cs25o = eng25.indexCells(xo25);
    let filled25 = 0, badField25 = 0, badU25 = 0, leftPH25 = 0;
    for (let i25 = 0; i25 < cs25o.length; i25++) {
      const seg25 = xo25.slice(cs25o[i25][0], cs25o[i25][1]);
      if (/<w:t(?:\s[^>]*)?>点击填写<\/w:t>/.test(seg25)) leftPH25++;
      if (/<w:t(?:\s[^>]*)?>X<\/w:t>/.test(seg25)) {
        filled25++;
        if (/<w:fldChar\b|<w:instrText\b/.test(seg25)) badField25++;
        if (/<w:u\b/.test(seg25)) badU25++;
      }
    }
    const f521 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var F = window.__gbFills();
      var want = ['2037','2042','2046','2049'];
      return F.filter(function(f){ return f && want.indexOf(String(f.l)) >= 0; });
    })()`);
    const byLoc25 = {};
    (f521 || []).forEach(function (f) { byLoc25[String(f.l)] = Object.assign({}, f); });
    ['2037', '2046', '2049'].forEach(function (l) { if (byLoc25[l]) byLoc25[l].v = l === '2049' ? '12' : '6'; });
    const f521Use = Object.keys(byLoc25).map(function (k) { return byLoc25[k]; });
    const out521 = path.join(PROFILE, 'ph-clean-521-25.docx');
    const res521 = await eng25.fillTemplate(tpl25, f521Use, out521);
    const z521 = await JSZip25.loadAsync(fs.readFileSync(out521));
    const x521 = await z521.file('word/document.xml').async('string');
    const cs521 = eng25.indexCells(x521);
    const check521 = {};
    [2037, 2046, 2049].forEach(function (loc) {
      const seg = x521.slice(cs521[loc][0], cs521[loc][1]);
      const txt521 = (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join('');
      check521[loc] = {
        v: txt521,
        fld: /<w:fldChar\b|<w:instrText\b/.test(seg),
        u: /<w:u\b/.test(seg),
        center: /<w:jc\s+w:val="center"\s*\/>/.test(seg)
      };
    });
    const ver25 = await eng25.verifyDocx(fs.readFileSync(out521));
    phClean25Ok = !!(
      fillsAll25.length === 1605 && resAll25.skipped === 0 && leftPH25 === 0 && filled25 === 1605 &&
      badField25 === 0 && badU25 === 0 &&
      f521 && f521.length === 4 &&
      ['2037', '2046', '2049'].every(function (l) {
        return byLoc25[l] && byLoc25[l].align === 'center' && byLoc25[l].vAlign === 'center' &&
          check521[l] && check521[l].v === (l === '2049' ? '12' : '6') &&
          !check521[l].fld && !check521[l].u && check521[l].center;
      }) &&
      res521.skipped <= 1 && ver25.ok
    );
    phClean25Info = { total: fillsAll25.length, filled: filled25, leftPH: leftPH25, badField: badField25, badU: badU25, f521: f521, check521: check521, skipAll: resAll25.skipped, skip521: res521.skipped, verify: ver25.ok };
  } catch (e25) { phClean25Info = { error: String(e25 && e25.stack || e25) }; }
  report('#25 所有「点击填写」窗体域导出清理（无 FORMTEXT/下划线），5.2.1 自评得分与合计居中',
    phClean25Ok, JSON.stringify(phClean25Info));

  /* #26 表格勾选格按模板保留原有段落/对齐（5.2.1 的 10%、20% 各占一行） */
  let cc26Ok = false, cc26Info = {};
  try {
    const eng26 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip26 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl26 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const state26 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var st = window.__gbSt('5.2.1'); st.ev = st.ev || {};
      st.ev['t2_1_2_1_0'] = false; st.ev['t2_1_2_1_1'] = false;
      st.ev['t2_1_4_1_0'] = false; st.ev['t2_1_4_1_1'] = true;
      st.ev['t2_1_6_1_0'] = false; st.ev['t2_1_6_1_1'] = true;
      var F = window.__gbFills();
      return {
        count: F.filter(function(f){ return f.t === 'cellChecks'; }).length,
        c: F.filter(function(f){ return f.t === 'cellChecks' && [2069, 2071, 2073].indexOf(f.l) >= 0; })
      };
    })()`);
    const fills26 = (state26 && state26.c || []).concat([
      { t: 'cellChecks', l: 945, marks: ['☑', '□', '☑'], fallback: '☑耐腐蚀□抗老化☑耐久性能好' }
    ]);
    const out26 = path.join(PROFILE, 'cc-layout-26.docx');
    const res26 = await eng26.fillTemplate(tpl26, fills26, out26);
    const z26 = await JSZip26.loadAsync(fs.readFileSync(out26));
    const x26 = await z26.file('word/document.xml').async('string');
    const cs26 = eng26.indexCells(x26);
    function cell26(loc) {
      const seg = x26.slice(cs26[loc][0], cs26[loc][1]);
      const ps = seg.split(/<w:p\b/).slice(1);
      return {
        seg: seg,
        nP: ps.length,
        ctl: /<w:control\b|<w:object\b/.test(seg),
        rows: ps.map(function (p) {
          return {
            t: (p.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join(''),
            center: /<w:jc\s+w:val="center"\s*\/>/.test(p)
          };
        })
      };
    }
    const c69 = cell26(2069), c71 = cell26(2071), c73 = cell26(2073), c945 = cell26(945);
    const marks521 = {};
    (state26 && state26.c || []).forEach(function (f) { marks521[f.l] = f.marks; });
    const allFills26 = await run(`(function(){ var T = window.__gbTest; T.docNew();
      return window.__gbFills().filter(function(f){ return f.t === 'cellChecks'; }); })()`);
    const outAll26 = path.join(PROFILE, 'cc-layout-all-26.docx');
    const resAll26 = await eng26.fillTemplate(tpl26, allFills26, outAll26);
    const zAll26 = await JSZip26.loadAsync(fs.readFileSync(outAll26));
    const xAll26 = await zAll26.file('word/document.xml').async('string');
    const csAll26 = eng26.indexCells(xAll26);
    let bad26 = 0;
    allFills26.forEach(function (f) {
      const seg = xAll26.slice(csAll26[f.l][0], csAll26[f.l][1]);
      if (/<w:control\b|<w:object\b/.test(seg)) bad26++;
    });
    const ver26 = await eng26.verifyDocx(fs.readFileSync(outAll26));
    cc26Ok = !!(
      state26 && state26.count >= 78 &&
      JSON.stringify(marks521[2069]) === '["□","□"]' &&
      JSON.stringify(marks521[2071]) === '["□","☑"]' &&
      JSON.stringify(marks521[2073]) === '["□","☑"]' &&
      c69.nP === 2 && c69.rows[0].t === '□10%' && c69.rows[1].t === '□20%' && !c69.ctl &&
      c71.nP === 2 && c71.rows[0].t === '□10%' && c71.rows[1].t === '☑20%' &&
      c71.rows[0].center && c71.rows[1].center && !c71.ctl &&
      c73.nP === 2 && c73.rows[0].t === '□10%' && c73.rows[1].t === '☑20%' &&
      c73.rows[0].center && c73.rows[1].center && !c73.ctl &&
      c945.nP === 1 && !c945.ctl && c945.rows[0].t.replace(/\s+/g, '') === '☑耐腐蚀□抗老化☑耐久性能好' &&
      bad26 === 0 && resAll26.skipped === 0 && ver26.ok
    );
    cc26Info = { count: state26 && state26.count, marks521: marks521, c69: c69.rows, c71: c71.rows, c73: c73.rows, c945: c945.rows, bad: bad26, skip: resAll26.skipped, verify: ver26.ok };
  } catch (e26) { cc26Info = { error: String(e26 && e26.stack || e26) }; }
  report('#26 表格勾选格按模板保留原有段落与对齐：5.2.1 的 10%、20% 分两行且勾选状态正确',
    cc26Ok, JSON.stringify(cc26Info));

  /* #27 所有缺显式字号的占位格导出后继承模板字号：5.2.6 自评得分与评价分值字号一致 */
  let fmt27Ok = false, fmt27Info = {};
  try {
    const eng27 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip27 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpls27 = [
      ['50378', path.join(ROOT, 'desktop', 'assets', 'template.docx')],
      ['50878', path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx')]
    ];
    const info27 = {};
    let ok27 = true;
    for (const pair27 of tpls27) {
      const nm = pair27[0], tpl = pair27[1];
      const x = await (await JSZip27.loadAsync(fs.readFileSync(tpl))).file('word/document.xml').async('string');
      const cs = eng27.indexCells(x);
      const fills = [], expect = {};
      for (let l = 1; l < cs.length; l++) {
        if (!cs[l]) continue;
        const seg = x.slice(cs[l][0], cs[l][1]);
        const runs = seg.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
        const phRun = runs.find(function (r) {
          const m = r.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/);
          return m && /^(?:点击填写|单击填写|单击此处输入文字[。.]?|单击或点击此处输入文字[。.]?)$/.test(m[1].trim());
        });
        if (!phRun) continue;
        const rp = (phRun.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
        if (/<w:sz\s+w:val="\d+"\s*\/>/.test(rp)) continue;
        const phTxt = (phRun.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/) || ['', ''])[1].trim();
        const pprM = seg.match(/<w:pPr>[\s\S]*?<\/w:pPr>/);
        const markM = pprM && pprM[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
        let sz = '';
        if (markM && /<w:sz\s+w:val="(\d+)"\s*\/>/.test(markM[0])) sz = /<w:sz\s+w:val="(\d+)"\s*\/>/.exec(markM[0])[1];
        if (!sz) {
          const sib = runs.find(function (r) {
            if (r === phRun) return false;
            if (!/<w:t(?:\s[^>]*)?>[^<]+<\/w:t>/.test(r)) return false;
            return /<w:sz\s+w:val="\d+"\s*\/>/.test((r.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0]);
          });
          if (sib) sz = /<w:sz\s+w:val="(\d+)"\s*\/>/.exec(sib.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)[0])[1];
        }
        if (!sz) continue;
        expect[l] = sz;
        fills.push({ t: 'text', l: l, v: l === 2444 ? '4' : 'X', ph: phTxt });
      }
      let bad = 0, skip = 0, verify = true;
      if (fills.length) {
        const out = path.join(PROFILE, 'ph-font-27-' + nm + '.docx');
        const res = await eng27.fillTemplate(tpl, fills, out);
        skip = res.skipped || 0;
        const ox = await (await JSZip27.loadAsync(fs.readFileSync(out))).file('word/document.xml').async('string');
        const cs2 = eng27.indexCells(ox);
        Object.keys(expect).forEach(function (l) {
          const seg = ox.slice(cs2[l][0], cs2[l][1]);
          const want = (nm === '50378' && String(l) === '2444') ? '4' : 'X';
          const run = (seg.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || []).find(function (r) { return new RegExp('<w:t(?:\\s[^>]*)?>' + want + '</w:t>').test(r); });
          if (!run || !new RegExp('<w:sz\\s+w:val="' + expect[l] + '"\\s*/>').test(run)) bad++;
        });
        const ver = await eng27.verifyDocx(fs.readFileSync(out));
        verify = !!(ver && ver.ok);
        if (nm === '50378') {
          const seg43 = ox.slice(cs2[2443][0], cs2[2443][1]);
          const seg44 = ox.slice(cs2[2444][0], cs2[2444][1]);
          const r43 = (seg43.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || []).find(function (r) { return /<w:t(?:\s[^>]*)?>4<\/w:t>/.test(r); }) || '';
          const r44 = (seg44.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || []).find(function (r) { return /<w:t(?:\s[^>]*)?>4<\/w:t>/.test(r); }) || '';
          info27.sz43 = (/<w:sz\s+w:val="(\d+)"/.exec(r43) || [])[1] || '';
          info27.sz44 = (/<w:sz\s+w:val="(\d+)"/.exec(r44) || [])[1] || '';
          if (!(info27.sz43 === '22' && info27.sz44 === '22')) ok27 = false;
        }
      }
      info27[nm] = { n: fills.length, bad: bad, skip: skip, verify: verify };
      if (bad || skip || !verify) ok27 = false;
    }
    fmt27Ok = ok27;
    fmt27Info = info27;
  } catch (e27) { fmt27Info = { error: String(e27 && e27.stack || e27) }; }
  report('#27 所有缺显式字号的占位格导出后继承模板字号（5.2.6 自评得分与评价分值同为 11pt）',
    fmt27Ok, JSON.stringify(fmt27Info));

  /* #28 四种建筑类型实际导出后不得残留「点击填写 / 选择一项」等模板占位文字 */
  let resid28Ok = false, resid28Info = {};
  try {
    const eng28 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip28 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl28 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const types28 = ['', '住宅建筑', '公共建筑', '住宅+公建混合'];
    let ok28 = true;
    for (let i28 = 0; i28 < types28.length; i28++) {
      const tp28 = types28[i28];
      const fills28 = await run(`(function(){ var T=window.__gbTest; T.docNew(); T.rvSetProj({ type: ${JSON.stringify(tp28)} }); return window.__gbFills(); })()`);
      const out28 = path.join(PROFILE, 'resid-28-' + i28 + '.docx');
      const res28 = await eng28.fillTemplate(tpl28, fills28, out28);
      const ox28 = await (await JSZip28.loadAsync(fs.readFileSync(out28))).file('word/document.xml').async('string');
      const runs28 = (ox28.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); });
      const all28 = runs28.join('');
      const nHits28 = (all28.match(/点击填写|单击填写|单击此处|单击或点击此处|点击或单击此处|选择一项|粘贴图片/g) || []).length;
      const nIn28 = runs28.filter(function (t) { return t.replace(/\s/g, '') === '输入'; }).length;
      const nDef28 = (ox28.match(/<w:default\b[^>]*\/>/g) || []).filter(function (s) {
        const mv = /\bw:val="([^"]*)"/.exec(s);
        const v = mv ? mv[1].replace(/\s/g, '').replace(/[。.]+$/, '') : '';
        return /^(?:点击填写|单击填写|单击此处输入文字|单击或点击此处输入文字|点击或单击此处输入文字|单击此处输入名称|单击此处粘贴图片|选择一项|输入)$/.test(v);
      }).length;
      const nBad28 = nHits28 + nIn28 + nDef28;
      const item28 = { n: nHits28, nin: nIn28, ndef: nDef28, skip: res28.skipped || 0 };
      if (tp28 === '公共建筑') {
        const fl28 = {};
        fills28.forEach(function (f) { if (f && f.t === 'text') fl28[f.l] = f; });
        item28.f2492 = !!fl28[2492] && fl28[2492].v === '';
        item28.f3892 = !!fl28[3892] && fl28[3892].v === '';
        item28.f8763 = !!fl28[8763] && fl28[8763].v === '';
        if (!(item28.f2492 && item28.f3892 && item28.f8763)) ok28 = false;
      }
      resid28Info[tp28 || '空'] = item28;
      if (nBad28) ok28 = false;
    }
    await run(`(function(){ window.__gbTest.docNew(); return 1; })()`);
    resid28Ok = ok28;
  } catch (e28) { resid28Info = { error: String(e28 && e28.stack || e28) }; }
  report('#28 四种建筑类型实际导出均无「点击填写 / 选择一项」占位残留（5.2.7 非适用行清空、6.2.3 下拉、8.2.7 格）',
    resid28Ok, JSON.stringify(resid28Info));

  /* #29 5.2.8 特殊情况：宿舍按公建立项、按住宅评价，本条住宅建筑 / 公共建筑可单独选一项，
       也可两类都选（不互斥）；界面勾选、计分口径、导出 Word 勾选/明细/合计同步 */
  let bt528Ok = false, bt528Info = {};
  try {
    const s29 = await run(`(async function(){
      var T = window.__gbTest;
      T.docNew(); T.rvSetProj({ type: '公共建筑' });
      var st = window.__gbSt('5.2.8');
      st.s = ['12', '4', '0', '0']; st.q = ''; st.ql = 's';
      location.hash = '#/'; await new Promise(function (r) { setTimeout(r, 25); });
      location.hash = '#/c/5/5.2.8'; await new Promise(function (r) { setTimeout(r, 90); });
      function heads() {
        return Array.prototype.slice.call(document.querySelectorAll('#view .bt528')).map(function (el) {
          return {
            bt: el.getAttribute('data-bt') || '',
            txt: String(el.textContent || '').replace(/\\s+/g, ' ').trim(),
            on: el.classList.contains('on'),
            role: el.getAttribute('role') || '',
            tab: el.getAttribute('tabindex') || '',
            aria: el.getAttribute('aria-checked') || ''
          };
        });
      }
      function snap() {
        return { pick: String(st.btPick || ''), raw: T.clauseRaw('5.2.8'), score: T.clauseScore('5.2.8'), heads: heads() };
      }
      function expSnap() {
        var F = window.__gbFills(), sc = [], tx = {};
        F.forEach(function (f) {
          if (f && f.t === 'scoreCheck' && f.scope === '5.2.8') sc.push({ bt: f.bt, on: !!f.on });
          if (f && f.t === 'text' && [2632, 2643, 2647, 2651, 2635, 2654].indexOf(f.l) >= 0) tx[f.l] = f.v;
        });
        return { sc: sc, tx: tx };
      }
      async function clickBt(bt) {
        var el = document.querySelector('#view .bt528[data-bt="' + bt + '"]');
        if (el) el.click();
        await new Promise(function (r) { setTimeout(r, 80); });
      }
      var d0 = snap(), f0 = expSnap();
      await clickBt('r');          /* 默认公建 → 再勾住宅：两类都勾 */
      var dBoth = snap(), fBoth = expSnap();
      await clickBt('r');          /* 两类都勾时取消住宅：保留公建单类 */
      var dP = snap(), fP = expSnap();
      await clickBt('p');          /* 只剩公建时再点公建：至少保留一项 */
      var dPStay = snap();
      await clickBt('r');          /* 重新勾上住宅：两类都勾 */
      await clickBt('p');          /* 取消公建：只保留住宅单类 */
      var dR = snap(), fR = expSnap();
      T.docNew();
      return { d0: d0, dBoth: dBoth, dP: dP, dPStay: dPStay, dR: dR, f0: f0, fBoth: fBoth, fP: fP, fR: fR };
    })()`);
    const headOn29 = (h, bt) => (h || []).some(function (x) {
      return x.bt === bt && x.on && x.txt === '☑ ' + (bt === 'r' ? '住宅建筑' : '公共建筑');
    });
    const headOff29 = (h, bt) => (h || []).some(function (x) {
      return x.bt === bt && !x.on && x.txt === '□ ' + (bt === 'r' ? '住宅建筑' : '公共建筑');
    });
    const scOnOnly29 = (sc, bt) => (sc || []).length === 2 && sc.some(function (x) { return x.bt === bt && x.on; }) &&
      sc.some(function (x) { return x.bt !== bt && !x.on; });
    const scBothOn29 = (sc) => (sc || []).length === 2 && sc.every(function (x) { return x.on; });
    const tx29 = (f, l) => (f && f.tx && Object.prototype.hasOwnProperty.call(f.tx, l)) ? f.tx[l] : null;
    const d0 = s29 && s29.d0, dBoth = s29 && s29.dBoth, dP = s29 && s29.dP, dPStay = s29 && s29.dPStay, dR = s29 && s29.dR;
    const f0 = s29 && s29.f0, fBoth = s29 && s29.fBoth, fP = s29 && s29.fP, fR = s29 && s29.fR;
    bt528Ok = !!(
      d0 && d0.heads.length === 2 && headOn29(d0.heads, 'p') && headOff29(d0.heads, 'r') &&
      d0.heads.every(function (h) { return h.role === 'checkbox' && h.tab === '0'; }) &&
      d0.raw === 8 && f0 && scOnOnly29(f0.sc, 'p') &&
      dBoth && dBoth.pick === 'rp' && dBoth.raw === 8 && dBoth.score === 8 &&
      headOn29(dBoth.heads, 'r') && headOn29(dBoth.heads, 'p') &&
      fBoth && scBothOn29(fBoth.sc) && tx29(fBoth, 2632) === '12' && tx29(fBoth, 2643) === '4' && tx29(fBoth, 2647) === '0' &&
      tx29(fBoth, 2635) === '12' && tx29(fBoth, 2654) === '4' &&
      dP && dP.pick === 'p' && dP.raw === 4 && dP.score === 4 &&
      headOn29(dP.heads, 'p') && headOff29(dP.heads, 'r') &&
      fP && scOnOnly29(fP.sc, 'p') &&
      tx29(fP, 2632) === '' && tx29(fP, 2643) === '4' && tx29(fP, 2647) === '0' && tx29(fP, 2651) === '0' &&
      tx29(fP, 2635) === '' && tx29(fP, 2654) === '4' &&
      dPStay && dPStay.pick === 'p' && headOn29(dPStay.heads, 'p') && headOff29(dPStay.heads, 'r') &&
      dR && dR.pick === 'r' && dR.raw === 12 && dR.score === 12 &&
      headOn29(dR.heads, 'r') && headOff29(dR.heads, 'p') &&
      fR && scOnOnly29(fR.sc, 'r') &&
      tx29(fR, 2632) === '12' && tx29(fR, 2643) === '' && tx29(fR, 2647) === '' && tx29(fR, 2651) === '' &&
      tx29(fR, 2635) === '12' && tx29(fR, 2654) === ''
    );
    bt528Info = { ok: bt528Ok, d0: d0 && { pick: d0.pick, raw: d0.raw, heads: d0.heads }, dBoth: dBoth && { pick: dBoth.pick, raw: dBoth.raw, score: dBoth.score, heads: dBoth.heads }, dP: dP && { pick: dP.pick, raw: dP.raw, score: dP.score, heads: dP.heads }, dPStay: dPStay && { pick: dPStay.pick, heads: dPStay.heads }, dR: dR && { pick: dR.pick, raw: dR.raw, score: dR.score, heads: dR.heads }, fP: fP, fR: fR, fBoth: fBoth };
  } catch (e29) { bt528Info = { error: String(e29 && e29.stack || e29) }; }
  report('#29 5.2.8 特殊情况：住宅建筑/公共建筑可单选或都选，界面勾选、计分与导出标题/明细/合计同步',
    bt528Ok, JSON.stringify(bt528Info));

  /* #30 6.1.2 未填距离等空输入格导出不得残留「点击填写 / 输入」等占位，也不得留在 FF 窗体域默认值里被 Word/WPS 再次显示 */
  let ph30Ok = false, ph30Info = {};
  try {
    const eng30 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip30 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const st612 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var st = window.__gbSt('6.1.2');
      st.v = 'y';
      st.ev = { o2_1: true, o6_1: true, m3_0: '132' };
      return window.__gbFills();
    })()`);
    const out612 = path.join(PROFILE, 'ph-30-612.docx');
    const res612 = await eng30.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), st612 || [], out612);
    const z612 = await JSZip30.loadAsync(fs.readFileSync(out612));
    const x612 = await z612.file('word/document.xml').async('string');
    const runs612 = (x612.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); });
    const all612 = runs612.join('');
    const paras612 = x612.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
    const paraText30 = function (needle) {
      for (const par of paras612) {
        const tx = (par.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join('');
        if (tx.indexOf(needle) >= 0) return tx;
      }
      return '';
    };
    const pShuttle30 = paraText30('联系公共交通站点的专用接驳车的距离');
    const pBus30 = paraText30('到公共交通站点的距离');
    const bad612 = (all612.match(/点击填写|单击填写|单击此处|单击或点击此处|点击或单击此处|选择一项|粘贴图片/g) || []).length +
      runs612.filter(function (t) { return t.replace(/\s/g, '') === '输入'; }).length;
    const defBad612 = (x612.match(/<w:default\b[^>]*\/>/g) || []).filter(function (s) {
      return /点击填写|单击填写|单击此处|选择一项|输入/.test(s);
    }).length;
    const indOut30 = path.join(PROFILE, 'ph-30-ind.docx');
    const indRes30 = await eng30.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), [], indOut30);
    const indX30 = await (await JSZip30.loadAsync(fs.readFileSync(indOut30))).file('word/document.xml').async('string');
    const indRuns30 = (indX30.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (t) { return t.replace(/<[^>]+>/g, ''); });
    const indAll30 = indRuns30.join('');
    const indBad30 = (indAll30.match(/点击填写|单击填写|单击此处|单击或点击此处|点击或单击此处|选择一项|粘贴图片/g) || []).length +
      indRuns30.filter(function (t) { return t.replace(/\s/g, '') === '输入'; }).length;
    ph30Ok = !!(
      st612 && st612.length > 0 &&
      pBus30.indexOf('132') >= 0 && pShuttle30.indexOf('132') < 0 &&
      pShuttle30.indexOf('点击填写') < 0 && pShuttle30.replace(/\s/g, '').indexOf('：m') >= 0 &&
      bad612 === 0 && defBad612 === 0 &&
      indRes30.skipped === 0 && indBad30 === 0
    );
    ph30Info = { pBus30: pBus30.slice(0, 80), pShuttle30: pShuttle30.slice(0, 80), bad612: bad612, defBad612: defBad612, indBad30: indBad30, skip612: res612.skipped, skipInd: indRes30.skipped };
  } catch (e30) { ph30Info = { error: String(e30 && e30.stack || e30) }; }
  report('#30 6.1.2 空距离格等导出不再残留「点击填写 / 输入」占位与窗体默认值；50378/50878 模板全量清理占位',
    ph30Ok, JSON.stringify(ph30Info));

  /* #31 导出报告行距/字号严格按模板：ActiveX 复选框改写成 ☑/□ 时按模板方框高度设字号
       （13.5pt→27 / 12pt→24），不再把 1.5 倍行距的选项行压扁；cellAll 重写「点击填写」格
       保留模板首段 spacing 与首个文本 run 字号；全模板所有被改写的勾选段落逐一核对 */
  let sp31Ok = false, sp31Info = {};
  try {
    const eng31 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip31 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl31 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const zt31 = await JSZip31.loadAsync(fs.readFileSync(tpl31));
    const xt31 = await zt31.file('word/document.xml').async('string');
    const paraText31 = function (p) {
      return (p.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('');
    };
    const ctlSzOf31 = function (p) {
      const blocks = p.match(/<w:object\b[\s\S]*?<\/w:object>/g) || [];
      let mx = 0;
      for (const b of blocks) {
        if (!/<w:control\b/.test(b)) continue;
        const st = (b.match(/style="([^"]*)"/) || [])[1] || '';
        const hm = /height\s*:\s*([0-9.]+)/.exec(st);
        const pt = hm ? parseFloat(hm[1]) : 13.5;
        if (!(pt >= 8 && pt <= 15)) return 0;
        mx = Math.max(mx, Math.round(pt * 2));
      }
      return mx;
    };
    const fills31Blank = await run(`(function(){ var T=window.__gbTest; T.docNew(); return window.__gbFills(); })()`);
    const out31Blank = path.join(PROFILE, 'spacing-31-blank.docx');
    await eng31.fillTemplate(tpl31, fills31Blank, out31Blank);
    const x31Blank = await (await JSZip31.loadAsync(fs.readFileSync(out31Blank))).file('word/document.xml').async('string');
    /* 导出后处理会删掉条文/标题前的空过渡段，全篇段落下标会整体偏移；
       因此按表格单元格序号 + 格内段落序号把模板与导出段落一一对齐，
       既保留对每处 ActiveX 复选框段落的行距/字号校验，又不受顶层空段增删影响。 */
    const cs31T = eng31.indexCells(xt31);
    const cs31E = eng31.indexCells(x31Blank);
    const cellOfOffset31 = function (cs, off) {
      let lo = 1, hi = cs.length - 1, ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (!cs[mid]) { lo = mid + 1; continue; }
        if (cs[mid][0] <= off && off < cs[mid][1]) { ans = mid; break; }
        if (cs[mid][0] > off) hi = mid - 1; else lo = mid + 1;
      }
      return ans;
    };
    const parasWithPos31 = function (seg) {
      const arr = [], re = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
      let m;
      while ((m = re.exec(seg))) arr.push({ s: m.index, x: m[0] });
      return arr;
    };
    let checked31 = 0, badGlyphSz31 = 0, badSpacing31 = 0, badCtl31 = 0, badCellSp31 = 0;
    const pRe31T = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
    let pm31T;
    while ((pm31T = pRe31T.exec(xt31))) {
      const pT31 = pm31T[0];
      const szCtl = ctlSzOf31(pT31);
      if (!szCtl) continue;
      const ci31 = cellOfOffset31(cs31T, pm31T.index);
      if (ci31 < 0) continue;               /* 正文顶层段落里的控件保持原 ActiveX 不变，不在本项校验范围 */
      const off31 = pm31T.index - cs31T[ci31][0];
      const tSeg31 = xt31.slice(cs31T[ci31][0], cs31T[ci31][1]);
      const ord31 = parasWithPos31(tSeg31).findIndex(function (q) { return q.s === off31; });
      if (ord31 < 0) continue;
      const eSeg31 = cs31E[ci31] ? x31Blank.slice(cs31E[ci31][0], cs31E[ci31][1]) : '';
      const eParas31 = parasWithPos31(eSeg31);
      const e31 = eParas31[ord31] ? eParas31[ord31].x : '';
      if (!e31) { badCellSp31++; continue; }
      const eTxt = paraText31(e31);
      if (!/[☑□☐]/.test(eTxt)) continue;
      checked31++;
      if (/<w:control\b/.test(e31)) badCtl31++;
      const spT = (/<w:spacing\b[^>]*\/>/.exec(pT31) || [''])[0];
      const spE = (/<w:spacing\b[^>]*\/>/.exec(e31) || [''])[0];
      if (spT !== spE) badSpacing31++;
      const runs31 = e31.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
      runs31.forEach(function (r) {
        if (!/[☑□☐]/.test(paraText31(r))) return;
        const rsz = (/<w:sz w:val="(\d+)"/.exec(r) || [])[1];
        if (!rsz || parseInt(rsz, 10) < szCtl) badGlyphSz31++;
      });
    }
    /* 6.1.6 实填样张：题干 10.5pt、标签沿用模板、勾选符号 13.5pt，段落 spacing 不动 */
    const fills31_616 = await run(`(function(){
      var T=window.__gbTest; T.docNew();
      var st=window.__gbSt('6.1.6'); st.v='y';
      st.ev={ o2_0:true, o5_0:true, o10_0:true, m6_0:true, m6_1:true, m7_0:true, m7_1:'' };
      return window.__gbFills();
    })()`);
    const out31_616 = path.join(PROFILE, 'spacing-31-616.docx');
    await eng31.fillTemplate(tpl31, fills31_616, out31_616);
    const x31_616 = await (await JSZip31.loadAsync(fs.readFileSync(out31_616))).file('word/document.xml').async('string');
    const p616_31 = (x31_616.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || []).find(function (p) { return paraText31(p).indexOf('设置物业管理信息系统：') >= 0; }) || '';
    const p616Runs31 = p616_31.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
    const p616_ok = /<w:spacing w:line="288" w:lineRule="auto"\/>/.test(p616_31) && !/<w:control\b/.test(p616_31) &&
      p616Runs31.some(function (r) { return paraText31(r) === '项目是否设置物业管理信息系统：' && /<w:sz w:val="21"\/>/.test(r); }) &&
      p616Runs31.some(function (r) { return paraText31(r) === '☑' && /<w:sz w:val="27"\/>/.test(r); });
    /* cellAll 重写「点击填写」格：挑一个模板里带 1.5 倍行距（line=288）和显式 10.5pt（sz=21）的占位格 */
    const cs31 = eng31.indexCells(xt31);
    let loc31 = -1;
    for (let l31 = 1; l31 < cs31.length; l31++) {
      if (!cs31[l31]) continue;
      const seg31 = xt31.slice(cs31[l31][0], cs31[l31][1]);
      if (!/<w:spacing\b[^>]*w:line="288"[^>]*\/>/.test(seg31)) continue;
      const shot31 = (seg31.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || []).find(function (r) {
        return /<w:t(?:\s[^>]*)?>点击填写<\/w:t>/.test(r);
      });
      const srp31 = shot31 ? (shot31.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0] : '';
      if (srp31 && /<w:sz w:val="21"\s*\/>/.test(srp31)) { loc31 = l31; break; }
    }
    let cell31Ok = false, cell31Info = {};
    if (loc31 > 0) {
      const out31Cell = path.join(PROFILE, 'spacing-31-cell.docx');
      await eng31.fillTemplate(tpl31, [{ t: 'cellAll', l: loc31, v: '1' }], out31Cell);
      const x31c = await (await JSZip31.loadAsync(fs.readFileSync(out31Cell))).file('word/document.xml').async('string');
      const cs31o = eng31.indexCells(x31c);
      const seg31o = x31c.slice(cs31o[loc31][0], cs31o[loc31][1]);
      cell31Ok = /<w:spacing\b[^>]*w:line="288"[^>]*\/>/.test(seg31o) &&
        /<w:sz w:val="21"\s*\/>/.test(seg31o) && paraText31(seg31o).trim() === '1';
      cell31Info = { loc: loc31, text: paraText31(seg31o).trim(), sz21: /<w:sz w:val="21"\s*\/>/.test(seg31o), sp288: /<w:spacing\b[^>]*w:line="288"[^>]*\/>/.test(seg31o) };
    }
    /* 5.2.1 的小方框控件（模板高 12pt）：写回 ☑/□ 用 sz=24 */
    const out31Ctl = path.join(PROFILE, 'spacing-31-ctl.docx');
    await eng31.fillTemplate(tpl31, [{ t: 'cellChecks', l: 2069, marks: ['☑', '□'], fallback: '☑10%□20%' }], out31Ctl);
    const x31ctl = await (await JSZip31.loadAsync(fs.readFileSync(out31Ctl))).file('word/document.xml').async('string');
    const cs31ctl = eng31.indexCells(x31ctl);
    const seg31ctl = x31ctl.slice(cs31ctl[2069][0], cs31ctl[2069][1]);
    const ctlRuns31 = (seg31ctl.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || []).filter(function (r) { return /[☑□]/.test(paraText31(r)); });
    const ctl24ok31 = ctlRuns31.length === 2 && ctlRuns31.every(function (r) { return /<w:sz w:val="24"\/>/.test(r); });
    sp31Ok = !!(
      checked31 > 500 && badGlyphSz31 === 0 && badSpacing31 === 0 && badCtl31 === 0 && badCellSp31 === 0 &&
      p616_ok && cell31Ok && ctl24ok31
    );
    sp31Info = { checked: checked31, badGlyphSz: badGlyphSz31, badSpacing: badSpacing31, badCtl: badCtl31, badCellSp: badCellSp31, p616: p616_ok, cell: cell31Info, ctl24: ctl24ok31 };
  } catch (e31) { sp31Info = { error: String(e31 && e31.stack || e31) }; }
  report('#31 报告行距/字号按模板：ActiveX 方框改 ☑/□ 按模板方框高度设字号、段落 spacing 不变，cellAll 保留模板行距与字号',
    sp31Ok, JSON.stringify(sp31Info));

  /* #32 强制分页不能落到标题和条文之间：条文紧随章节/分组标题时，分页符应在标题栈顶部或复用标题已有分页。
     分页要按模板顶层全部条文补齐，不能只按带 scope 的 fills 遍历（如 5.2.6 只有普通单元格填充，会整条漏掉）。 */
  try {
    const eng32 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip32 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const scan32 = async function (tpl32, outName, skipPageIds) {
      /* 故意不放任何真实条文的 scope 填充：模拟 5.2.6 这类只有普通单元格文本的条文 */
      const fills32 = [{ t: 'paraAll', old: '__no_such_para__', v: '', scope: '__none__' }];
      const out32 = path.join(PROFILE, outName);
      await eng32.fillTemplate(tpl32, fills32, out32);
      const x32 = await (await JSZip32.loadAsync(fs.readFileSync(out32))).file('word/document.xml').async('string');
      const rawP32 = [];
      const pre32 = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>|<w:p(?:\s[^>]*)?\/>/g;
      let mp32;
      while ((mp32 = pre32.exec(x32)) !== null) {
        if (rawP32.length && mp32.index < rawP32[rawP32.length - 1].e) continue;
        rawP32.push({ s: mp32.index, e: mp32.index + mp32[0].length, raw: mp32[0] });
      }
      const tblRanges32 = [];
      const tre32 = /<w:tbl(?=[\s>])|<\/w:tbl>/g;
      let tm32, dep32 = 0, tst32 = -1;
      while ((tm32 = tre32.exec(x32)) !== null) {
        if (tm32[0].charAt(1) === '/') {
          if (dep32 > 0) { dep32--; if (dep32 === 0) tblRanges32.push([tst32, tm32.index + tm32[0].length]); }
        } else if (!/\/>$/.test(tm32[0])) {
          if (dep32 === 0) tst32 = tm32.index;
          dep32++;
        }
      }
      const inTbl32 = function (pos) { return tblRanges32.some(function (r) { return r[0] <= pos && pos < r[1]; }); };
      const info32 = rawP32.map(function (pp, i) {
        const t32 = (pp.raw.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
        const pPr32 = (pp.raw.match(/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/) || [''])[0];
        return {
          i: i, s: pp.s, top: !inTbl32(pp.s),
          t: t32.replace(/[\s\u3000]/g, ''),
          st: (/<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(pPr32) || [])[1] || '',
          pb: /<w:pageBreakBefore\b/.test(pPr32),
          brk: /<w:br[^>]*w:type="page"/.test(pp.raw),
          raw: pp.raw
        };
      });
      const starts32 = info32.filter(function (q) { return q.top && /^\d+\.\d+\.\d+(?!\d)/.test(q.t); });
      /* 与模板一致合排的条文（9.1.1/9.1.2、6.2.10~6.2.13）：模板里与前一条同页，不强制另起页 */
      const keepIds32 = ['9.1.2', '6.2.11', '6.2.12', '6.2.13'];
      const isKeep32 = function (q) { return keepIds32.some(function (id) { return q.t.indexOf(id) === 0; }); };
      const isHead32 = function (q) {
        if (!q || /^\d+\.\d+\.\d+/.test(q.t)) return false;
        if (/^[2-5]$/.test(q.st)) return true;
        return /控制项|评分项|一般规定|加分项/.test(q.t) || /^[IVXⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[\s\u3000]*\S/.test(q.t);
      };
      const startNewPage32 = function (q) {
        if (q.pb || q.brk) return true;
        const prev = info32[q.i - 1];
        if (prev && prev.brk) return true;
        let top = q.i;
        while (top - 1 >= 0 && isHead32(info32[top - 1])) top--;
        if (top < q.i) {
          for (let k = Math.max(0, top - 1); k < q.i; k++) if (info32[k].pb || info32[k].brk) return true;
        }
        return false;
      };
      const skipPage32 = function (q) { return (skipPageIds || []).some(function (id) { return q.t.indexOf(id) === 0; }); };
      const uncovered32 = starts32.filter(function (q) { return !isKeep32(q) && !skipPage32(q) && !startNewPage32(q); }).map(function (q) { return q.t.slice(0, 10); });
      let orphan32 = 0;
      starts32.forEach(function (q) {
        if (!q.pb || q.i <= 0) return;
        const prev32 = info32[q.i - 1];
        if (/^[2-5]$/.test(prev32.st) && !/^\d+\.\d+\.\d+/.test(prev32.t) && !prev32.pb && !prev32.brk) orphan32++;
      });
      const find32 = function (prefix) { return info32.find(function (q) { return q.top && q.st && q.st !== '22' && q.t.indexOf(prefix) === 0; }); };
      const clause32 = function (id) { return starts32.find(function (q) { return q.t.indexOf(id) === 0; }); };
      const keepTogetherOk = keepIds32.every(function (id) {
        const q = clause32(id);
        return q && !startNewPage32(q);
      });
      return { info32, starts32, uncovered32, orphan32, find32, clause32, keepTogetherOk, startNewPage32 };
    };
    const r32gb = await scan32(path.join(ROOT, 'desktop', 'assets', 'template.docx'), 'break-32-gb.docx');
    const gbClausesNoPb32 = ['6.2.1', '7.2.1', '7.2.10', '7.2.14', '8.2.6', '5.2.6'].every(function (id) {
      const q = r32gb.clause32(id);
      return q && !q.pb;
    });
    const gbGroupPb32 = ['IV节材与绿色建材', 'III声环境与光环境'].every(function (p) {
      const q = r32gb.find32(p);
      return q && q.pb;
    });
    const gb526Head32 = r32gb.find32('III声环境与光环境');
    const gb526Body32 = r32gb.clause32('5.2.6');
    const gb526Ok32 = !!(gb526Head32 && gb526Head32.pb && gb526Body32 && !gb526Body32.pb);
    const title62 = r32gb.find32('6.2评分项') || {};
    const gbNoDup32 = title62.raw && !/<w:br[^>]*w:type="page"/.test(title62.raw) && /<w:pageBreakBefore\b/.test(title62.raw);
    const indBasicIds32 = ['3.1.1', '3.1.2', '3.1.3', '3.1.4', '3.1.5', '3.1.6'];
    const r32ind = await scan32(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), 'break-32-ind.docx', indBasicIds32);
    const indHeads = ['5.3能量回收', '5.4可再生能源利用', '7.1节材', '8.1环境影响', '9.1室内环境', '10.1管理体系'];
    /* 工业 3.1.1~3.1.6 是模板里的连续基本规定列表，必须同页连续排，不能各自另起一页 */
    const indBasicOk32 = indBasicIds32.every(function (id) {
      const q = r32ind.clause32(id);
      return !!q && !q.pb && !q.brk && !r32ind.startNewPage32(q);
    }) && indBasicIds32.every(function (id, k) {
      const a = r32ind.clause32(id), b = r32ind.clause32(indBasicIds32[k - 1]);
      return !k || (a && b && a.i === b.i + 1);
    });
    const indOk32 = indHeads.every(function (p) { const q = r32ind.find32(p); return q && q.pb; }) &&
      r32ind.orphan32 === 0 && r32ind.uncovered32.length === 0 && r32ind.starts32.length === 122 && indBasicOk32;
      const gbAllOk32 = r32gb.orphan32 === 0 && r32gb.uncovered32.length === 0 && r32gb.starts32.length === 117;
      /* 合排条文必须与前一条同页（不另起页），与模板一致 */
      const gbKeepTogether32 = !!r32gb.keepTogetherOk;
      const ok32 = gbAllOk32 && gbClausesNoPb32 && gbGroupPb32 && gb526Ok32 && gbNoDup32 && indOk32 && gbKeepTogether32;
    report('#32 导出分页符不落在章节/分组标题与条文之间：两套模板除合排条文/基本规定连续列表外逐条起新页、标题栈已有分页不重复、5.2.6 另起一页且不出现标题孤页',
      ok32, JSON.stringify({ gbOrphan: r32gb.orphan32, gbUncovered: r32gb.uncovered32.slice(0, 10), gbCount: r32gb.starts32.length, gbClausesNoPb: gbClausesNoPb32, gbGroupPb: gbGroupPb32, gb526: gb526Ok32, gbNoDup: !!gbNoDup32, gbKeepTogether: gbKeepTogether32, indOrphan: r32ind.orphan32, indUncovered: r32ind.uncovered32.slice(0, 10), indCount: r32ind.starts32.length, indHeads: indOk32, indBasicOk: indBasicOk32 }));
  } catch (e32) {
    report('#32 导出分页符不落在章节/分组标题与条文之间', false, String(e32 && e32.stack || e32));
  }

  /* #33 多选项复选框表格按模板分行：模板里拆成多段/段内换行的单元格，导出必须逐项保留分段和换行，
     控件数量对不上走兜底时也不能挤成一行；全量审计 5 个内置模板。 */
  try {
    const eng33 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip33 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const count33 = function (seg) {
      return {
        ctl: (seg.match(/<w:control\b/g) || []).length,
        br: (seg.match(/<w:br\b/g) || []).length,
        p: (seg.match(/<w:p\b/g) || []).length
      };
    };
    const audit33 = async function (tplRel, tag) {
      const tplPath = path.join(ROOT, 'desktop', 'assets', tplRel);
      const zt = await JSZip33.loadAsync(fs.readFileSync(tplPath));
      const xt = await zt.file('word/document.xml').async('string');
      const cs = eng33.indexCells(xt);
      const rows = [];
      for (let l = 1; l < cs.length; l++) {
        if (!cs[l]) continue;
        const seg = xt.slice(cs[l][0], cs[l][1]);
        const c = count33(seg);
        if (c.ctl >= 2 && (c.br > 0 || c.p > 1)) rows.push({ l: l, c: c });
      }
      if (!rows.length) return { tag: tag, total: 0, bad: 0 };
      const ops = rows.map(function (r) {
        return { t: 'cellChecks', l: r.l, marks: new Array(r.c.ctl).fill('☑'), fallback: '' };
      });
      const out = path.join(PROFILE, 'checklines-33-' + tag + '.docx');
      await eng33.fillTemplate(tplPath, ops, out);
      const xo = await (await JSZip33.loadAsync(fs.readFileSync(out))).file('word/document.xml').async('string');
      const co = eng33.indexCells(xo);
      let bad = 0, sample = [];
      rows.forEach(function (r) {
        const seg = xo.slice(co[r.l][0], co[r.l][1]);
        const c = count33(seg);
        const marks = seg.match(/[☑□]/g) || [];
        if (c.ctl !== 0 || c.br !== r.c.br || c.p !== r.c.p || marks.length !== r.c.ctl) {
          bad++;
          if (sample.length < 3) sample.push({ l: r.l, tpl: r.c, out: c, marks: marks.length });
        }
      });
      return { tag: tag, total: rows.length, bad: bad, sample: sample };
    };
    const audits33 = [];
    audits33.push(await audit33('template.docx', 'gb50378'));
    audits33.push(await audit33('gb50878/template.docx', 'gb50878'));
    audits33.push(await audit33('green-review-report.docx', 'review'));
    audits33.push(await audit33('shenzhen-zhuangpian.docx', 'sz'));
    audits33.push(await audit33('gb50878/zhuangpian.docx', 'indzp'));
    const gbAudit33 = audits33[0];
    /* 6.2.3 公共建筑实际填值：5 项全勾选时仍是 1 段 4 个换行、5 个勾 */
    const fills33 = await run(`(function(){
      var T=window.__gbTest; T.docNew();
      var st=window.__gbSt('6.2.3'); st.ev=st.ev||{};
      for(var i=0;i<5;i++) st.ev['s3843_'+i]='√';
      return window.__gbFills();
    })()`);
    const out33real = path.join(PROFILE, 'checklines-33-623.docx');
    await eng33.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills33, out33real);
    const x33real = await (await JSZip33.loadAsync(fs.readFileSync(out33real))).file('word/document.xml').async('string');
    const c33real = eng33.indexCells(x33real);
    const seg33real = x33real.slice(c33real[3843][0], c33real[3843][1]);
    const real623Ok33 = count33(seg33real).p === 1 && count33(seg33real).br === 4 &&
      (seg33real.match(/[☑□]/g) || []).length === 5 && (seg33real.match(/☑/g) || []).length === 5;
    /* 兜底路径（控件数与数据条数不一致）：6.2.3 与 5.2.1 都要保持模板分行 */
    const out33fb = path.join(PROFILE, 'checklines-33-fallback.docx');
    await eng33.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), [
      { t: 'cellChecks', l: 3843, marks: ['☑', '□'], fallback: '☑甲；□乙；☑丙；□丁；☑戊' },
      { t: 'cellChecks', l: 2069, marks: ['☑'], fallback: '☑10%□20%' }
    ], out33fb);
    const x33fb = await (await JSZip33.loadAsync(fs.readFileSync(out33fb))).file('word/document.xml').async('string');
    const c33fb = eng33.indexCells(x33fb);
    const seg33fb1 = x33fb.slice(c33fb[3843][0], c33fb[3843][1]);
    const seg33fb2 = x33fb.slice(c33fb[2069][0], c33fb[2069][1]);
    const fbOk33 = count33(seg33fb1).p === 1 && count33(seg33fb1).br >= 4 &&
      (seg33fb1.match(/[☑□]/g) || []).length === 5 &&
      count33(seg33fb2).p >= 2 && (seg33fb2.match(/[☑□]/g) || []).length === 2;
    const ok33 = gbAudit33.total > 0 && audits33.every(function (a) { return a.bad === 0; }) &&
      real623Ok33 && fbOk33;
    report('#33 多选项复选框表格按模板分段/换行导出（6.2.3 公共建筑 5 项及全量 5 模板同类单元格），兜底重写也不挤成一行',
      ok33, JSON.stringify({ audits: audits33, real623Ok: real623Ok33, fallbackOk: fbOk33 }));
  } catch (e33) {
    report('#33 多选项复选框表格按模板分段/换行导出', false, String(e33 && e33.stack || e33));
  }

  /* #34 6.2.3 公共空间的「是否免费」下拉占位：导出只留 是/否 或空白，不能残留「选择一项。」；
     全量 5 个内置模板空导出也不能残留该占位。 */
  try {
    const eng34 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip34 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const text34 = function (seg) {
      return (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
        .map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
    };
    const fills34 = await run(`(function(){
      var T=window.__gbTest; T.docNew();
      var st=window.__gbSt('6.2.3'); st.ev=st.ev||{};
      st.ev['t15_0_4_1']='是'; st.ev['t15_1_4_1']='是'; st.ev['t15_2_4_1']='是'; st.ev['t15_3_4_1']='否';
      return window.__gbFills();
    })()`);
    const out34 = path.join(PROFILE, 'dropdown-34-623.docx');
    await eng34.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills34, out34);
    const x34 = await (await JSZip34.loadAsync(fs.readFileSync(out34))).file('word/document.xml').async('string');
    const c34 = eng34.indexCells(x34);
    const get34 = function (l) { return text34(x34.slice(c34[l][0], c34[l][1])).trim(); };
    const vals34 = [get34(3892), get34(3897), get34(3902), get34(3907), get34(3912)];
    const docTxt34 = text34(x34);
    const tpls34 = ['template.docx', 'gb50878/template.docx', 'green-review-report.docx',
      'shenzhen-zhuangpian.docx', 'gb50878/zhuangpian.docx'];
    let left34 = 0;
    for (let i34 = 0; i34 < tpls34.length; i34++) {
      const outT34 = path.join(PROFILE, 'dropdown-34-empty-' + i34 + '.docx');
      await eng34.fillTemplate(path.join(ROOT, 'desktop', 'assets', tpls34[i34]), [], outT34);
      const xT34 = await (await JSZip34.loadAsync(fs.readFileSync(outT34))).file('word/document.xml').async('string');
      if (/选择一项/.test(text34(xT34))) left34++;
    }
    const ok34 = vals34[0] === '是' && vals34[1] === '是' && vals34[2] === '是' &&
      vals34[3] === '否' && vals34[4] === '' &&
      docTxt34.indexOf('选择一项') < 0 && docTxt34.indexOf('点击填写') < 0 && left34 === 0;
    report('#34 6.2.3 是否免费下拉导出只保留是/否或空白，无「选择一项。」残留；5 个模板空导出同类占位全清',
      ok34, JSON.stringify({ vals: vals34, leftTpl: left34 }));
  } catch (e34) {
    report('#34 6.2.3 是否免费下拉导出只保留是/否或空白', false, String(e34 && e34.stack || e34));
  }

  /* #35 6.2.7 评价要点段落：data 用 Unicode 下标（PM₁₀/PM₂.₅/CO₂），模板用普通数字加
     字体下标（PM10/PM2.5/CO2），段落匹配必须归一化上下标，否则勾选项不会写进导出报告。 */
  try {
    const eng35 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip35 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const fills35 = await run(`(function(){
      var T=window.__gbTest; T.docNew();
      var st=window.__gbSt('6.2.7'); st.ev=st.ev||{};
      st.ev['mc0_0']=true; st.ev['mc0_1']=true; st.ev['mc0_2']=true;
      st.ev['mc1_0']=true;
      return window.__gbFills();
    })()`);
    const out35 = path.join(PROFILE, 'subscript-35-627.docx');
    await eng35.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills35, out35);
    const x35 = await (await JSZip35.loadAsync(fs.readFileSync(out35))).file('word/document.xml').async('string');
    const ps35 = x35.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
    const txt35 = function (p) {
      return (p.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
        .map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
    };
    const pSet35 = ps35.find(function (p) { return txt35(p).indexOf('设置的室内空气质量监测系统') >= 0; }) || '';
    const pFn35 = ps35.find(function (p) { return txt35(p).indexOf('监控系统能够实现') >= 0; }) || '';
    const pInt35 = ps35.find(function (p) { return txt35(p).indexOf('读数时间间隔') >= 0; }) || '';
    const setT35 = txt35(pSet35), fnT35 = txt35(pFn35), intT35 = txt35(pInt35);
    const docT35 = txt35(x35);
    const ok35 = !!pSet35 && !!pFn35 && !!pInt35 &&
      (setT35.match(/☑/g) || []).length === 3 && (setT35.match(/□/g) || []).length === 1 &&
      setT35.indexOf('点击填写') < 0 && !/<w:control\b/.test(pSet35) &&
      (fnT35.match(/☑/g) || []).length === 1 && (fnT35.match(/□/g) || []).length === 4 &&
      !/<w:control\b/.test(pFn35) &&
      intT35.indexOf('点击填写') < 0 && docT35.indexOf('点击填写') < 0;
    report('#35 6.2.7 评价要点按勾选导出：PM₁₀/PM₂.₅/CO₂ 与连续测量正确打勾，未选项留 □，占位清空（上下标归一化匹配）',
      ok35, JSON.stringify({ set: setT35, fn: fnT35, intr: intT35.slice(-20) }));
  } catch (e35) {
    report('#35 6.2.7 评价要点按勾选导出', false, String(e35 && e35.stack || e35));
  }

  /* #36 段内行内输入位（6.1.4 原因/数量、6.2.7 其他/时间间隔、6.1.3 原因等）：
     清空占位后必须保留等宽空白与模板单下划线，不能只剩零宽空串；已填值仍按模板下划线，
     勾选+输入混排段（paraAll）和连续输入段（paraFill）两条导出路径都要覆盖；
     同时全量核对 50378 模板所有顶层带下划线占位段在空导出后均保留空白下划线。 */
  let blankU36Ok = false, blankU36Info = {};
  try {
    const eng36 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip36 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl36 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const B4 = '\u3000\u3000\u3000\u3000';
    const states36 = await run(`(function(){
      var T=window.__gbTest;
      T.docNew(); var blank=window.__gbFills();
      T.docNew(); var s=window.__gbSt('6.1.4'); s.ev=s.ev||{};
      s.ev.m4_0='139'; s.ev.m5_1='139'; var user=window.__gbFills();
      T.docNew(); var s2=window.__gbSt('6.1.4'); s2.ev=s2.ev||{};
      s2.ev.mc1_0=true; s2.ev.m1_0='方便';
      s2.ev.m4_0='139'; s2.ev.m5_0='100'; s2.ev.m5_1='139';
      var filled=window.__gbFills();
      return { blank: blank, user: user, filled: filled };
    })()`);
    const fill36 = async function (tag, fills) {
      const out = path.join(PROFILE, 'inline-blank-36-' + tag + '.docx');
      const res = await eng36.fillTemplate(tpl36, fills, out);
      const buf = fs.readFileSync(out);
      const x = await (await JSZip36.loadAsync(buf)).file('word/document.xml').async('string');
      return { x: x, res: res, ver: (await eng36.verifyDocx(buf)).ok };
    };
    const blank36 = await fill36('blank', states36.blank);
    const user36 = await fill36('user', states36.user);
    const filled36 = await fill36('filled', states36.filled);

    const text36 = function (seg) {
      return (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
        .map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
    };
    const paraList36 = function (xml) {
      const out = [];
      const re = /<w:p(?:\s[^>]*)?>(?:(?!<w:p(?=[\s>]))[\s\S])*?<\/w:p>/g;
      let m;
      while ((m = re.exec(xml)) !== null) out.push({ s: m.index, e: m.index + m[0].length, x: m[0] });
      return out;
    };
    const cellRanges36 = function (xml) {
      const raw = [];
      const re = /<w:tc(?=[\s>])|<\/w:tc>/g;
      let m, st = [];
      while ((m = re.exec(xml)) !== null) {
        if (m[0].charAt(1) === '/') { const s = st.pop(); if (s != null) raw.push([s, m.index + m[0].length]); }
        else st.push(m.index);
      }
      raw.sort(function (a, b) { return a[0] - b[0]; });
      const out = [];
      raw.forEach(function (r) {
        const n = out.length;
        if (n && r[0] <= out[n - 1][1]) { if (r[1] > out[n - 1][1]) out[n - 1][1] = r[1]; }
        else out.push([r[0], r[1]]);
      });
      return out;
    };
    const topParas36 = function (xml) {
      const cr = cellRanges36(xml);
      return paraList36(xml).filter(function (p) {
        return !cr.some(function (r) { return r[0] <= p.s && p.e <= r[1]; });
      });
    };
    const runs36 = function (p) { return p.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || []; };
    const blankURuns36 = function (p) {
      return runs36(p).filter(function (r) {
        return /<w:u\b/.test(r) && /^[\u3000\s]+$/.test(text36(r));
      }).length;
    };
    const paraOf36 = function (x, needle) {
      return topParas36(x).map(function (p) { return p.x; }).find(function (p) { return text36(p).indexOf(needle) >= 0; }) || '';
    };
    const PH_SRC36 = '点击填写|单击填写|单击此处输入文字|单击或点击此处输入文字|点击或单击此处输入文字|单击此处输入名称|单击此处粘贴图片|选择一项';
    const PH_RE36 = new RegExp(PH_SRC36, 'g');
    const PH_T36 = new RegExp(PH_SRC36);
    const key36 = function (s) { return s.replace(PH_RE36, '').replace(/[☑□☐]/g, '').replace(/[\s\u3000]/g, '').replace(/^_+/, ''); };

    const zt36 = await JSZip36.loadAsync(fs.readFileSync(tpl36));
    const xt36 = await zt36.file('word/document.xml').async('string');
    const tplTop36 = topParas36(xt36).map(function (p) { return p.x; });
    const outTop36 = topParas36(blank36.x).map(function (p) { return p.x; });
    const outMap36 = new Map();
    outTop36.forEach(function (p) {
      const k = key36(text36(p));
      if (!outMap36.has(k)) outMap36.set(k, []);
      outMap36.get(k).push(p);
    });
    let tplPh36 = 0, tplUPh36 = 0, badUPh36 = 0;
    tplTop36.forEach(function (p) {
      const t = text36(p);
      if (!PH_T36.test(t)) return;
      tplPh36++;
      const uCnt = runs36(p).filter(function (r) {
        return PH_T36.test(text36(r)) && /<w:u\b/.test(r);
      }).length;
      if (!uCnt) return;
      tplUPh36++;
      const cands = outMap36.get(key36(t)) || [];
      const got = cands.reduce(function (n, q) { return n + blankURuns36(q); }, 0);
      if (got < uCnt) badUPh36++;
    });

    const blankBike = paraOf36(blank36.x, '适宜采用自行车作为交通工具');
    const blankPlan = paraOf36(blank36.x, '规划条件中要求的数量');
    const blankMistime = paraOf36(blank36.x, '采用错时停车方式向社会开放');
    const blankOther = paraOf36(blank36.x, '设置的室内空气质量监测系统');
    const blankInterval = paraOf36(blank36.x, '监控系统对污染物浓度的读数时间间隔为');
    const userBike = paraOf36(user36.x, '适宜采用自行车作为交通工具');
    const userPlan = paraOf36(user36.x, '规划条件中要求的数量');
    const filledBike = paraOf36(filled36.x, '适宜采用自行车作为交通工具');
    const filledPlan = paraOf36(filled36.x, '规划条件中要求的数量');
    const blankEnergy = paraOf36(blank36.x, '建筑能耗降低幅度');
    const reasonRunU36 = function (p, val) {
      return runs36(p).some(function (r) { return text36(r) === val && /<w:u\b/.test(r); });
    };
    const ok36 = !!(states36 && blank36.ver && user36.ver && filled36.ver &&
      text36(blankBike) === '适宜采用自行车作为交通工具：□是、□否（原因' + B4 + '）' &&
      blankURuns36(blankBike) === 1 &&
      text36(blankPlan) === '规划条件中要求的数量' + B4 + '个，设计数量' + B4 + '个' &&
      blankURuns36(blankPlan) === 2 &&
      text36(blankMistime).indexOf('原因' + B4 + '）') >= 0 && blankURuns36(blankMistime) === 1 &&
      text36(blankOther).slice(-4) === B4 && blankURuns36(blankOther) >= 1 &&
      text36(blankInterval).slice(-4) === B4 && blankURuns36(blankInterval) === 1 &&
      text36(userBike) === '适宜采用自行车作为交通工具：□是、□否（原因' + B4 + '）' &&
      blankURuns36(userBike) === 1 &&
      text36(userPlan) === '规划条件中要求的数量' + B4 + '个，设计数量139个' &&
      blankURuns36(userPlan) === 1 && reasonRunU36(userPlan, '139') &&
      text36(filledBike) === '适宜采用自行车作为交通工具：☑是、□否（原因方便）' &&
      reasonRunU36(filledBike, '方便') && !/<w:control\b/.test(filledBike) &&
      text36(filledPlan) === '规划条件中要求的数量100个，设计数量139个' &&
      reasonRunU36(filledPlan, '100') && reasonRunU36(filledPlan, '139') &&
      text36(blankEnergy).indexOf('建筑能耗降低幅度：' + B4 + ' %') >= 0 &&
      blankURuns36(blankEnergy) >= 1 &&
      tplPh36 >= 150 && tplUPh36 >= 150 && badUPh36 === 0);
    blankU36Info = {
      blankBike: text36(blankBike), blankPlan: text36(blankPlan), blankOtherTail: text36(blankOther).slice(-8),
      userPlan: text36(userPlan), filledBike: text36(filledBike), tplPh36: tplPh36, tplUPh36: tplUPh36,
      badUPh36: badUPh36, ver: [blank36.ver, user36.ver, filled36.ver]
    };
    report('#36 段内行内输入位清空后保留等宽空白与模板下划线（6.1.4 原因/数量、6.2.7 其他/间隔等），全量 50378 顶层下划线占位段验证',
      ok36, JSON.stringify(blankU36Info));
  } catch (e36) {
    report('#36 段内行内输入位保留空白与下划线', false, String(e36 && e36.stack || e36));
  }

  /* #37 表格中表头为「是否…」「是/否」的短值列（7.1.8 两张不规则类型判定表、5.2.1 污染物浓度
     是否超标列、6.2.3 是否免费列等）导出时统一水平+垂直居中；模板未设 w:jc 的单元格也必须居中，
     不能只修 7.1.8 单处。 */
  try {
    const eng37 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip37 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const fills37 = await run(`(function(){
      var T=window.__gbTest; T.docNew();
      var s=window.__gbSt('7.1.8'); s.ev=s.ev||{};
      s.ev['t3_0_2_1']='是'; s.ev['t3_1_2_1']='否'; s.ev['t3_2_2_1']='是';
      s.ev['t5_0_2_1']='否'; s.ev['t5_1_2_1']='是'; s.ev['t5_2_2_1']='否';
      var s5=window.__gbSt('5.2.1'); s5.ev=s5.ev||{};
      s5.ev['t3_1_3_1']='否';
      var s6=window.__gbSt('6.2.3'); s6.ev=s6.ev||{};
      s6.ev['t15_0_4_1']='是'; s6.ev['t15_1_4_1']='否';
      return window.__gbFills();
    })()`);
    const out37 = path.join(PROFILE, 'yn-center-37.docx');
    await eng37.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills37, out37);
    const x37 = await (await JSZip37.loadAsync(fs.readFileSync(out37))).file('word/document.xml').async('string');
    const c37 = eng37.indexCells(x37);
    const text37 = function (seg) {
      return (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
        .map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
    };
    const seg37 = function (l) { return x37.slice(c37[l][0], c37[l][1]); };
    const centered37 = function (l) {
      if (c37[l] == null) return false;
      const s = seg37(l);
      return /<w:jc\b[^>]*w:val="center"/.test(s) && /<w:vAlign\b[^>]*w:val="center"/.test(s);
    };
    const fill37 = {};
    (fills37 || []).forEach(function (f) { if (f && f.t === 'text' && f.l != null) fill37[f.l] = f; });
    const locs718 = [5161, 5164, 5167, 5173, 5176, 5179];
    const vals718 = ['是', '否', '是', '否', '是', '否'];
    const ok718 = locs718.every(function (l, i) {
      const f = fill37[l];
      return centered37(l) && text37(seg37(l)).trim() === vals718[i] &&
        f && f.align === 'center' && f.vAlign === 'center';
    });
    const ok521 = centered37(2133) && text37(seg37(2133)).trim() === '否' &&
      fill37[2133] && fill37[2133].align === 'center' && fill37[2133].vAlign === 'center';
    const ok623 = centered37(3892) && text37(seg37(3892)).trim() === '是' &&
      centered37(3897) && text37(seg37(3897)).trim() === '否' &&
      fill37[3892] && fill37[3892].align === 'center' && fill37[3892].vAlign === 'center';
    report('#37 表头为「是否… / 是/否」的短值列导出水平+垂直居中（7.1.8 两表 6 格、5.2.1 超标列、6.2.3 是否免费列）',
      !!(ok718 && ok521 && ok623), JSON.stringify({ ok718: ok718, ok521: ok521, ok623: ok623 }));
  } catch (e37) {
    report('#37 是否类短值列导出居中', false, String(e37 && e37.stack || e37));
  }

  /* #38 7.2.1 / 7.2.2 / 8.1.3 的住宅段与公建段存在文字完全相同的填空段；
     项目只选公共建筑时，软件只填公建字段，导出必须写到公建段，不能顶到前面的住宅段。
     同时验证这 3 个条文的 Word 回导读回对应公建键、不串到住宅键。 */
  try {
    const eng38 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip38 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const vm38 = require('vm');
    const fills38 = await run(`(function(){
      var T=window.__gbTest; T.docNew(); T.rvSetProj({ type: '公共建筑' });
      var s1=window.__gbSt('7.2.1'); s1.ev=s1.ev||{}; s1.ev.m16_0='10306.49'; s1.ev.m17_0='13910'; s1.ev.m18_0='135';
      var s2=window.__gbSt('7.2.2'); s2.ev=s2.ev||{}; s2.ev.m11_0='地下商业';
      var s3=window.__gbSt('8.1.3'); s3.ev=s3.ev||{};
      s3.ev.m23_0='1.5'; s3.ev.o18_5=true; s3.ev.o20_0=true; s3.ev.o22_0=true;
      return window.__gbFills();
    })()`);
    const out38 = path.join(PROFILE, 'dup-para-38.docx');
    const r38 = await eng38.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills38, out38);
    const xml38 = await (await JSZip38.loadAsync(fs.readFileSync(out38))).file('word/document.xml').async('string');
    const p38 = eng38.indexParas(xml38);
    const plain38 = function (r) {
      const seg = xml38.slice(r[0], r[1]);
      const hits = (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []);
      return hits.map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').replace(/[\s\u3000]/g, '');
    };
    const allP38 = p38.map(plain38);
    let start721 = -1;
    for (let i = 0; i < allP38.length; i++) {
      if (/^7\.2\.1(?!\d)/.test(allP38[i])) start721 = i;
    }
    const sliceClause38 = function (startIdx, endRe) {
      const out = [];
      for (let i = startIdx + 1; i < allP38.length; i++) {
        if (endRe.test(allP38[i])) break;
        out.push(allP38[i]);
      }
      return out;
    };
    const c721p = sliceClause38(start721, /^7\.2\.2(?!\d)/);
    let s722 = -1, s813 = -1;
    for (let i = 0; i < allP38.length; i++) {
      if (/^7\.2\.2(?!\d)/.test(allP38[i])) s722 = i;
      if (/^8\.1\.3(?!\d)/.test(allP38[i])) s813 = i;
    }
    const c722p = sliceClause38(s722, /^7\.2\.3(?!\d)/);
    const c813p = sliceClause38(s813, /^8\.2\.1(?!\d)/);
    const idxPlan38 = c721p.indexOf('规划用地面积：10306.49m2');
    const idxArea38 = c721p.indexOf('地上总建筑面积：13910m2');
    const idxRatio38 = c721p.indexOf('容积率：135%');
    const idxRatioBlank38 = c721p.indexOf('容积率：%');
    const ok721p38 = idxPlan38 >= 0 && idxArea38 >= 0 && idxRatio38 > idxArea38 &&
      idxRatioBlank38 >= 0 && idxRatioBlank38 < idxPlan38;
    const idxUndBlank38 = c722p.indexOf('地下空间主要功能为：');
    const idxUndVal38 = c722p.indexOf('地下空间主要功能为：地下商业');
    const ok722p38 = idxUndBlank38 >= 0 && idxUndVal38 > idxUndBlank38;
    const coverHead38 = '如绿化植物种植在地下车库顶板上，则种植区域覆土深度：';
    let idxCovBlank38 = -1, idxCovVal38 = -1;
    c813p.forEach(function (t, i) {
      if (t === coverHead38 + 'm') idxCovBlank38 = i;
      if (t === coverHead38 + '1.5m') idxCovVal38 = i;
    });
    const idxPub813 = c813p.findIndex(function (t) { return /公共建筑/.test(t); });
    const res813 = idxPub813 > 0 ? c813p.slice(0, idxPub813) : c813p;
    const pub813 = idxPub813 > 0 ? c813p.slice(idxPub813) : [];
    const res813Txt = res813.join('|'), pub813Txt = pub813.join('|');
    const ok813p38 = idxCovBlank38 >= 0 && idxCovVal38 > idxCovBlank38 &&
      idxPub813 > 0 && pub813Txt.indexOf('☑华南') >= 0 &&
      pub813Txt.indexOf('绿化物种是否主要选用适宜当地气候和土壤条件的乡土植物：☑是、□否') >= 0 &&
      pub813Txt.indexOf('是否采用包含乔、灌木的复层绿化：☑是、□否') >= 0 &&
      pub813Txt.indexOf(coverHead38 + '1.5m') >= 0 &&
      res813Txt.indexOf('☑') < 0 && res813Txt.indexOf('1.5') < 0;
    const miss38 = (r38.missPara || []).filter(function (m) { return /^(7\.2\.1|7\.2\.2|8\.1\.3)$/.test(m.scope || ''); });
    const sb38 = { window: {} }; sb38.window = sb38; vm38.createContext(sb38);
    run50378DataInContext(sb38);
    vm38.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sb38);
    const D38 = sb38.GB_DATA, BY38 = {};
    D38.clauses.forEach(function (c) { BY38[c.id] = c; });
    const CS38 = D38.clauses.filter(function (c) { return ['7.2.1', '7.2.2', '8.1.3'].indexOf(c.id) >= 0; });
    const parsed38 = sb38.GBReportIO.parseDocxReport(xml38, { D: D38, CS: CS38, BY: BY38, stTables: function () { return []; } }, {});
    const ev721i = (parsed38.c['7.2.1'] || {}).ev || {};
    const ev722i = (parsed38.c['7.2.2'] || {}).ev || {};
    const ev813i = (parsed38.c['8.1.3'] || {}).ev || {};
    const okParse38 = !!(ev721i.m18_0 === '135' && !ev721i.m12_0 &&
      ev722i.m11_0 === '地下商业' && !ev722i.m6_0 &&
      ev813i.m23_0 === '1.5' && !ev813i.m8_0 &&
      ev813i.o18_5 === true && ev813i.o20_0 === true && ev813i.o22_0 === true &&
      !ev813i.o3_5 && !ev813i.o5_0 && !ev813i.o7_0);
    report('#38 只填公共建筑时 7.2.1 容积率 / 7.2.2 地下空间功能 / 8.1.3 覆土深度与三个选项都写入公建段（不串住宅段），回导键位对应',
      !!(ok721p38 && ok722p38 && ok813p38 && !miss38.length && okParse38),
      JSON.stringify({ ok721p38: ok721p38, ok722p38: ok722p38, ok813p38: ok813p38, miss38: miss38, okParse38: okParse38,
        e721: { m12_0: ev721i.m12_0, m18_0: ev721i.m18_0 }, e722: { m6_0: ev722i.m6_0, m11_0: ev722i.m11_0 },
        e813: { m8_0: ev813i.m8_0, m23_0: ev813i.m23_0, o3_5: ev813i.o3_5, o18_5: ev813i.o18_5,
          o5_0: ev813i.o5_0, o20_0: ev813i.o20_0, o7_0: ev813i.o7_0, o22_0: ev813i.o22_0 } }));
  } catch (e38) {
    report('#38 公建重复填空段导出与回导', false, String(e38 && e38.stack || e38));
  }

  /* #39 导出空白页治理：实际提交材料空行不压缩但保留表格行/单元格数量（避免回导单元格序号错位），
     条文/标题栈只留一个 pageBreakBefore 分页入口，表格后不再插过渡段，防止表格排满页底时
     过渡段被顶到新页、下一段再分页而出现整页只有页眉页脚的纯空白页。 */
  try {
    const eng39 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip39 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const readXml39 = async function (file) {
      return (await JSZip39.loadAsync(fs.readFileSync(file))).file('word/document.xml').async('string');
    };
    const parseBlocks39 = function (xml) {
      const bs = xml.indexOf('<w:body>') + 8, be = xml.lastIndexOf('</w:body>'), body = xml.slice(bs, be);
      const re = /<(\/?)w:(p|tbl)(?=[\s>\/])[^>]*>/g;
      let m, stack = [], cur = 0, ct = '', blocks = [];
      while ((m = re.exec(body))) {
        const cl = m[1] === '/', tag = m[2];
        if (cl) {
          if (stack.length) { stack.pop(); if (!stack.length) { blocks.push({ tag: ct || tag, x: body.slice(cur, re.lastIndex) }); cur = re.lastIndex; ct = ''; } }
          continue;
        }
        const self = /\/>$/.test(m[0]);
        if (!stack.length) { if (m.index > cur) blocks.push({ tag: 'raw', x: body.slice(cur, m.index) }); cur = m.index; ct = tag; }
        if (self) { if (!stack.length) { blocks.push({ tag, x: body.slice(cur, re.lastIndex) }); cur = re.lastIndex; ct = ''; } }
        else stack.push(tag);
      }
      if (cur < body.length) blocks.push({ tag: 'raw', x: body.slice(cur) });
      return blocks;
    };
    const plain39 = function (x) {
      const hits = x.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [];
      return hits.map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('').replace(/[\s\u3000]/g, '');
    };
    const st39 = function (x) { return (/<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(x) || [])[1] || ''; };
    const isBmRaw39 = function (b) { return b && b.tag === 'raw' && /^(?:\s*<w:bookmark(?:Start|End)\b[^>]*\/>\s*)+$/.test(b.x); };
    const isClause39 = function (b) { return b && b.tag === 'p' && /^\d+\.\d+\.\d+(?!\d)/.test(plain39(b.x)); };
    const isHead39 = function (b) {
      if (!b || b.tag !== 'p') return false;
      const t = plain39(b.x);
      if (!t || /^\d+\.\d+\.\d+(?!\d)/.test(t)) return false;
      const sid = st39(b.x);
      return /^[2-5]$/.test(sid) || /控制项|评分项|一般规定|加分项/.test(t) || /^[IVXⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[\s\u3000]*\S/.test(t);
    };
    const hasPbb39 = function (x) { return /<w:pageBreakBefore\b/.test(x); };
    const hasBr39 = function (x) { return /<w:br\b[^>]*w:type="page"/.test(x); };
    const countTag39 = function (xml, tag) { return (xml.match(new RegExp('<w:' + tag + '(?=[\\s>/])', 'g')) || []).length; };
    const analyze39 = function (xml, tagName) {
      const blocks = parseBlocks39(xml);
      const clauses = [];
      const badStart = [], badBr = [], badPrev = [];
      /* 与模板一致合排的条文（9.1.1/9.1.2、6.2.10~6.2.13）：模板里与前一条同页，不强制另起页 */
      const keepIds39 = ['9.1.2', '6.2.11', '6.2.12', '6.2.13'];
      const isKeep39 = function (cid) { return keepIds39.indexOf(cid) >= 0; };
      for (let i = 0; i < blocks.length; i++) {
        if (!isClause39(blocks[i])) continue;
        const cid = (plain39(blocks[i].x).match(/^(\d+\.\d+\.\d+)/) || [])[1];
        const keep39 = isKeep39(cid);
        /* 工业 3.1.1~3.1.6 是模板自带连续基本规定列表，不要求各自另起页 */
        const basicInd39 = tagName === 'ind' && /^3\.1\.[1-6]$/.test(cid);
        clauses.push({ id: cid, idx: i });
        let top = i, hj = i - 1;
        while (hj >= 0) {
          if (isBmRaw39(blocks[hj])) { hj--; continue; }
          if (isHead39(blocks[hj])) { top = hj; hj--; continue; }
          break;
        }
        const topX = blocks[top].x;
        if (!keep39 && !basicInd39 && (!hasPbb39(topX) || hasBr39(topX))) badStart.push(cid);
        for (let k = top; k <= i; k++) {
          if (blocks[k].tag !== 'p') continue;
          if (hasBr39(blocks[k].x)) badBr.push(cid);
        }
        if (!keep39 && !basicInd39) {
          let pj = top - 1;
          while (pj >= 0 && isBmRaw39(blocks[pj])) pj--;
          const pv = blocks[pj];
          if (pv && pv.tag === 'p' && !plain39(pv.x)) {
            if (!/<w:sectPr\b|<w:drawing\b|<w:pict\b|<w:object\b/.test(pv.x)) badPrev.push(cid + ':blank');
          }
        }
      }
      const stack39 = function (cid) {
        const c = clauses.find(function (q) { return q.id === cid; });
        if (!c) return null;
        let top = c.idx, hj = c.idx - 1;
        const inner = [];
        while (hj >= 0) {
          if (isBmRaw39(blocks[hj])) { hj--; continue; }
          if (isHead39(blocks[hj])) { inner.unshift(blocks[hj]); top = hj; hj--; continue; }
          break;
        }
        return { top: blocks[top], inner: inner.slice(1), clause: blocks[c.idx], topIdx: top, c: c };
      };
      const checkSingleBreakAtTop = function (cid) {
        const s = stack39(cid);
        if (!s) return false;
        const topOk = hasPbb39(s.top.x) && !hasBr39(s.top.x);
        const innerOk = s.inner.every(function (b) { return !hasBr39(b.x) && !hasPbb39(b.x); });
        const clauseOk = !hasBr39(s.clause.x) && !hasPbb39(s.clause.x);
        return topOk && innerOk && clauseOk;
      };
      const isCompressedRow39 = function (r) {
        return /<w:trHeight\b[^>]*w:val="20"[^>]*w:hRule="exact"[^>]*\/>/.test(r) || /<w:hidden\b/.test(r);
      };
      /* 实际提交材料表必须保持模板原样：模板预留的空白行、行高、边框全部保留，
         不能为了压空白页把空行改成 1pt/隐藏行，也不能压工业模板编号段落行距 */
      let matTables = 0;
      const badMat = [];
      for (let bi = 0; bi < blocks.length; bi++) {
        const b = blocks[bi];
        if (b.tag !== 'tbl') continue;
        let pj = bi - 1;
        while (pj >= 0 && (blocks[pj].tag === 'raw' && (!blocks[pj].x.trim() || isBmRaw39(blocks[pj])))) pj--;
        const pv = blocks[pj];
        if (!pv || pv.tag !== 'p') continue;
        const lab = plain39(pv.x);
        if (lab.indexOf('实际提交材料') < 0 || lab.length > 40) continue;
        matTables++;
        const rows = b.x.match(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g) || [];
        if (rows.some(isCompressedRow39)) badMat.push(tagName + ':compressed-row');
        if (rows.length === 1) {
          const ps = rows[0].match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || [];
          if (ps.some(function (q) { return /<w:spacing\b[^>]*w:line="20"[^>]*w:lineRule="exact"/.test(q); })) badMat.push(tagName + ':ind-squeezed');
        }
      }
      return { blocks: blocks, clauses: clauses, badStart: badStart, badBr: badBr, badPrev: badPrev,
        badMat: badMat, matTables: matTables,
        anchorCnt: (xml.match(/<w:snapToGrid w:val="0"\/><w:rPr><w:sz w:val="2"\/><w:szCs w:val="2"\/><\/w:rPr><\/w:pPr><\/w:p>/g) || []).length,
        checkSingleBreakAtTop: checkSingleBreakAtTop, stack39: stack39 };
    };
    const tplGb39 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const tplInd39 = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const outGb39 = path.join(PROFILE, 'blank-39-gb.docx');
    const outInd39 = path.join(PROFILE, 'blank-39-ind.docx');
    const dummy39 = [{ t: 'paraAll', old: '__no_such_para_39__', v: '', scope: '__none__' }];
    await eng39.fillTemplate(tplGb39, dummy39, outGb39);
    await eng39.fillTemplate(tplInd39, dummy39, outInd39);
    const xmlGb39 = await readXml39(outGb39), xmlInd39 = await readXml39(outInd39);
    const tplGbXml39 = await readXml39(tplGb39), tplIndXml39 = await readXml39(tplInd39);
    const aGb39 = analyze39(xmlGb39, 'gb'), aInd39 = analyze39(xmlInd39, 'ind');
    const keepStructGb39 = countTag39(xmlGb39, 'tr') === countTag39(tplGbXml39, 'tr') && countTag39(xmlGb39, 'tc') === countTag39(tplGbXml39, 'tc');
    const keepStructInd39 = countTag39(xmlInd39, 'tr') === countTag39(tplIndXml39, 'tr') && countTag39(xmlInd39, 'tc') === countTag39(tplIndXml39, 'tc');
    const checkClause39 = function (a, id) {
      const c = a.clauses.find(function (q) { return q.id === id; });
      if (!c) return false;
      const s = a.stack39(id);
      const topOk = hasPbb39(s.top.x) && !hasBr39(s.top.x);
      const clauseInline = hasBr39(s.clause.x);
      return !!topOk && !clauseInline && a.badPrev.indexOf(id + ':blank') < 0;
    };
    const keyClauses39 = ['5.2.8', '7.2.4', '7.2.7', '7.2.15', '8.1.4', '9.2.4', '9.2.5', '9.2.6'];
    const keyOk39 = keyClauses39.every(function (id) { return checkClause39(aGb39, id); });
    const c528 = aGb39.stack39('5.2.8');
    const c528ok39 = !!(c528 && hasPbb39(c528.clause.x) && !hasBr39(c528.clause.x));
    const c42ok39 = aGb39.checkSingleBreakAtTop('4.2.1');
    const c62ok39 = aGb39.checkSingleBreakAtTop('6.2.1');
    const keepIds39b = ['9.1.2', '6.2.11', '6.2.12', '6.2.13'];
    const keepOk39 = keepIds39b.every(function (id) {
      const s = aGb39.stack39(id);
      return !!(s && !hasPbb39(s.clause.x) && !hasBr39(s.clause.x) && !hasPbb39(s.top.x) && !hasBr39(s.top.x));
    });
    const basicIds39 = ['3.1.1', '3.1.2', '3.1.3', '3.1.4', '3.1.5', '3.1.6'];
    const basicOkInd39 = basicIds39.every(function (id, k) {
      const c = aInd39.clauses.find(function (q) { return q.id === id; });
      if (!c) return false;
      const b = aInd39.blocks[c.idx];
      const prevC = aInd39.clauses.find(function (q) { return q.id === basicIds39[k - 1]; });
      return !hasPbb39(b.x) && !hasBr39(b.x) && (!k || (prevC && c.idx === prevC.idx + 1));
    });
    const ok39 = keepStructGb39 && keepStructInd39 &&
      aGb39.clauses.length === 117 && aInd39.clauses.length === 122 &&
      aGb39.badStart.length === 0 && aInd39.badStart.length === 0 &&
      aGb39.badBr.length === 0 && aInd39.badBr.length === 0 &&
      aGb39.badPrev.length === 0 && aInd39.badPrev.length === 0 &&
      aGb39.badMat.length === 0 && aInd39.badMat.length === 0 &&
      aGb39.matTables >= 100 && aInd39.matTables >= 100 &&
      aGb39.anchorCnt === 0 && aInd39.anchorCnt === 0 &&
      keyOk39 && c528ok39 && c42ok39 && c62ok39 && keepOk39 && basicOkInd39;
    report('#39 导出空白页治理：实际提交材料保持模板原行高/边框/空白行，条文分页前无空白过渡段、表格后不插过渡段、章节/条文统一 pageBreakBefore（无内嵌分页）',
      ok39, JSON.stringify({ structGb: keepStructGb39, structInd: keepStructInd39,
        countGb: aGb39.clauses.length, countInd: aInd39.clauses.length,
        badStartGb: aGb39.badStart.slice(0, 10), badStartInd: aInd39.badStart.slice(0, 10),
        badBrGb: aGb39.badBr.slice(0, 10), badBrInd: aInd39.badBr.slice(0, 10),
        badPrevGb: aGb39.badPrev.slice(0, 10), badPrevInd: aInd39.badPrev.slice(0, 10),
        badMatGb: aGb39.badMat.slice(0, 10), badMatInd: aInd39.badMat.slice(0, 10),
        matTables: [aGb39.matTables, aInd39.matTables], anchorCnt: [aGb39.anchorCnt, aInd39.anchorCnt],
        keyOk39: keyOk39, c528ok39: c528ok39,
        c42ok39: c42ok39, c62ok39: c62ok39, keepOk39: keepOk39, basicOkInd39: basicOkInd39 }));
  } catch (e39) {
    report('#39 导出空白页治理回归', false, String(e39 && e39.stack || e39));
  }

  /* #40 8.2.3 选项「是」已选导出仍空框 + 两套标准全部选项/表格勾选全量审计 */
  try {
    const eng40 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip40 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl40 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const norm40 = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ''); };
    const ptext40 = function (seg) {
      const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/>/g;
      let out = '', m;
      while ((m = re.exec(seg))) out += (m[0].indexOf('<w:br') >= 0 ? '\n' : m[1]);
      return out;
    };
    const readParas40 = async function (file) {
      const zip = await JSZip40.loadAsync(fs.readFileSync(file));
      const xml = await zip.file('word/document.xml').async('string');
      const ps = eng40.indexParas(xml);
      return {
        xml: xml,
        raw: ps.map(function (p) { return xml.slice(p[0], p[1]); }),
        paras: ps.map(function (p) { return ptext40(xml.slice(p[0], p[1])); })
      };
    };
    // A. 8.2.3 界面勾选“是/幼儿园”后导出必须落在 8.2.3 段落，不能落成空框或串改 6.1.3 表格「是 否」
    const fill823 = await run(`(async function () {
      var T = window.__gbTest; T.docNew();
      location.hash = '#/c/8/8.2.3';
      await new Promise(function (r) { setTimeout(r, 300); });
      var yes = document.querySelector('#view .opt-i[data-opts="o17_0"]'); if (yes) yes.click();
      var kid = document.querySelector('#view .opt-i[data-opts="mc15_0"]'); if (kid) kid.click();
      await new Promise(function (r) { setTimeout(r, 100); });
      var st = window.__gbSt('8.2.3');
      return { fills: window.__gbFills(), yes: !!(st.ev && st.ev.o17_0), kid: !!(st.ev && st.ev.mc15_0) };
    })()`);
    const out823 = path.join(PROFILE, 'opt-audit-823-40.docx');
    const res823 = await eng40.fillTemplate(tpl40, fill823.fills, out823);
    const rd823 = await readParas40(out823);
    const hit823 = rd823.paras.filter(function (t) { return t.indexOf('☑是、□否') >= 0; });
    const hitIdx823 = rd823.paras.map(function (t, i) { return t.indexOf('☑是、□否') >= 0 ? i : -1; }).filter(function (i) { return i >= 0; });
    const seg823 = hitIdx823.length === 1 ? rd823.raw[hitIdx823[0]] : '';
    const f823 = (fill823.fills || []).filter(function (f) { return f.scope === '8.2.3' && f.t === 'paraByText' && /项目绿地是否向社会公众开放/.test(f.v || ''); });
    const ok823 = !!(fill823.yes && fill823.kid && f823.length === 1 &&
      hitIdx823.length === 1 && rd823.paras[hitIdx823[0]].indexOf('项目绿地是否向社会公众开放：☑是、□否') >= 0 &&
      !/<w:control\b/.test(seg823) &&
      rd823.paras.filter(function (t) { return norm40(t) === '☑是、□否'; }).length === 0);
    // B. 全量 117 条：110 个评价要点选项段 + 53 个带勾选段 + 82 个表格勾选格 + 7.2.15 结构勾选 + 证明材料勾选
    const all40 = await run(`(function () {
      var D = window.GB_DATA, T = window.__gbTest; T.docNew();
      var nOpts = 0, nMix = 0, nCells = 0;
      function spanSum(a) { var n = 0; for (var i = 0; i < a.length; i++) n += (a[i] && a[i].s) || 1; return n; }
      D.clauses.forEach(function (c) {
        var st = window.__gbSt(c.id); if (!st) return;
        st.ev = st.ev || {};
        if (c.id === '5.2.8') st.btPick = 'rp';
        if (c.id === '7.2.15') { st.ev.bt715_0 = true; st.ev.bt715_1 = true; st.ev.bt715_2 = true; }
        if (c.mt && c.mt.length) st.mt = c.mt.map(function () { return 1; });
        var lastP = '';
        (c.ev || []).forEach(function (b, bi) {
          if (b.t === 'p' && typeof b.v === 'string') lastP = b.v;
          if (b.t === 'opts' && b.raw) {
            nOpts++;
            var items = b.items || [];
            var yn = items.length === 2 && items.indexOf('是') >= 0 && items.indexOf('否') >= 0;
            items.forEach(function (it, ii) {
              var on = yn ? (ii === 0) : true;
              if (on) st.ev['o' + bi + '_' + ii] = true;
              if (/^其他/.test(String(it))) {
                if (!on) { st.ev['o' + bi + '_' + ii] = true; }
                st.ev['o' + bi + '_' + ii + '_t'] = '补充说明';
              }
            });
          }
          if (b.t === 'mix' && b.parts) {
            var hasCb = b.parts.some(function (x) { return x.cb; });
            var btRaw = String(b.raw || b.v || '').replace(/[\\s\\u3000]/g, '');
            var isBtHead = (b.bt === 'r' || b.bt === 'p') && (btRaw === '住宅建筑' || btRaw === '公共建筑');
            if (c.id === '7.2.15' && (bi === 0 || bi === 8 || bi === 13)) return;
            if (hasCb && !isBtHead) {
              nMix++;
              var ci = 0, mi = 0;
              b.parts.forEach(function (pt) {
                if (pt.cb) st.ev['mc' + bi + '_' + (ci++)] = true;
                else if (pt.v == null && !pt.br) st.ev['m' + bi + '_' + (mi++)] = 'X';
              });
            }
          }
          if (b.t === 'tb' && b.r) {
            var ncol = spanSum(b.h || []);
            b.r.forEach(function (row, ri) {
              if (!row) return;
              var pad = Math.max(0, ncol - spanSum(row)), pos = pad;
              row.forEach(function (cell) {
                if (!cell) return;
                var sp = cell.s || 1, col = pos; pos += sp;
                if (cell.loc == null || cell.hid) return;
                var base = 't' + bi + '_' + ri + '_' + col + '_' + sp, cbN = 0;
                if (cell.items && cell.items.length) {
                  (cell.parts || []).forEach(function (pt) { if (pt.cb) cbN++; });
                  if (!cbN) cbN = cell.items.length;
                } else if (cell.cb1) cbN = 1;
                if (cbN) {
                  nCells++;
                  for (var k = 0; k < cbN; k++) {
                    if (cell.cb1 && !cell.items) { if (k === 0) st.ev[base] = true; }
                    else st.ev[base + '_' + k] = true;
                  }
                }
                if (cell.parts && cell.parts.length) {
                  var xi = 0;
                  cell.parts.forEach(function (pt) {
                    if (!pt.cb && pt.v == null && pt.in) st.ev[base + '_x' + (xi++)] = 'V';
                  });
                }
              });
            });
          }
        });
        if (c.st) {
          var scan = function (rows) {
            (rows || []).forEach(function (row) {
              (row || []).forEach(function (cl2) {
                if (!cl2 || cl2.loc == null) return;
                var rk = 's' + cl2.loc, cbN = 0;
                if (cl2.items && cl2.items.length) {
                  (cl2.parts || []).forEach(function (pt) { if (pt.cb) cbN++; });
                  if (!cbN) cbN = cl2.items.length;
                } else if (cl2.cb1) cbN = 1;
                if (cbN) {
                  nCells++;
                  for (var k = 0; k < cbN; k++) {
                    if (cl2.cb1 && !cl2.items) { if (k === 0) st.ev[rk] = true; }
                    else st.ev[rk + '_' + k] = true;
                  }
                }
              });
            });
          };
          scan(c.st.r); (c.st.more || []).forEach(function (t) { scan(t.r); });
        }
      });
      return { fills: window.__gbFills(), nOpts: nOpts, nMix: nMix, nCells: nCells };
    })()`);
    const out40 = path.join(PROFILE, 'opt-audit-all-40.docx');
    const res40 = await eng40.fillTemplate(tpl40, all40.fills, out40);
    const rd40 = await readParas40(out40);
    const optF40 = all40.fills.filter(function (f) { return f.t === 'paraByText' && Object.prototype.hasOwnProperty.call(f, 'vOpts'); });
    const mixF40 = all40.fills.filter(function (f) { return f.t === 'paraAll' && Array.isArray(f.segs) && !(f.scope === '7.2.8' && /建筑能耗降低幅度/.test(String(f.old))); });
    const cellF40 = all40.fills.filter(function (f) { return f.t === 'cellChecks'; });
    const outNorm40 = rd40.paras.map(norm40);
    const missingOpt40 = optF40.filter(function (f) {
      const key = norm40(f.vOpts);
      return !outNorm40.some(function (t) { return t === key || t.slice(-key.length) === key; });
    }).length;
    const missingMix40 = mixF40.filter(function (f) {
      const key = norm40(f.v);
      return !outNorm40.some(function (t) { return t === key || t.indexOf(key) >= 0; });
    }).length;
    const badCell40 = cellF40.filter(function (f) {
      return !(f.marks && f.marks.length && f.marks.every(function (x) { return x === '☑'; }));
    }).length;
    const all40Ok = !!(all40.nOpts === 110 && all40.nMix === 53 && all40.nCells === 82 &&
      optF40.length === 110 && mixF40.length === 53 && cellF40.length === 82 &&
      missingOpt40 === 0 && missingMix40 === 0 && badCell40 === 0 &&
      res40.missPara.length === 0 && res40.conflicts.length === 0 &&
      (rd40.xml.match(/<w:control\b/g) || []).length === 0 &&
      (all40.fills.filter(function (f) { return f.t === 'paraByText' && f.scope === '7.2.15' && /^☑/.test(String(f.v)); }).length === 3));
    report('#40 8.2.3「是」勾选导出写入正确段落且不串改 6.1.3 表格；国标全部 110 条选项/53 勾选段/82 表格勾选格与 7.2.15 结构勾选全量逐项导出',
      !!(ok823 && all40Ok),
      JSON.stringify({ ok823: ok823, ev: fill823 && { yes: fill823.yes, kid: fill823.kid }, hit823: hit823.length,
        n: { opts: all40.nOpts, mix: all40.nMix, cells: all40.nCells },
        f: { opts: optF40.length, mix: mixF40.length, cells: cellF40.length },
        missingOpt: missingOpt40, missingMix: missingMix40, badCell: badCell40,
        miss: res40.missPara.length, conflicts: res40.conflicts.length,
        ctl: (rd40.xml.match(/<w:control\b/g) || []).length }));
  } catch (e40) {
    report('#40 8.2.3 与国标选项全量勾选导出回归', false, String(e40 && e40.stack || e40));
  }

  /* #41 9.2.6 / 9.2.7 得分表模板宽度 8381 超出版心且左对齐，导出需收敛到版心宽度并水平居中 */
  try {
    const eng41 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip41 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl41 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out41 = path.join(PROFILE, 'fit-tbl-926-41.docx');
    await eng41.fillTemplate(tpl41, [{ t: 'paraAll', old: '__no_such_para_41__', v: '', scope: '__none__' }], out41);
    const x41 = await (await JSZip41.loadAsync(fs.readFileSync(out41))).file('word/document.xml').async('string');
    const pgSz41 = /<w:pgSz\b[^>]*\bw:w="(\d+)"/.exec(x41);
    const pgMar41 = /<w:pgMar\b[^>]*>/.exec(x41);
    const ml41 = /\bleft="(\d+)"/.exec(pgMar41[0])[1], mr41 = /\bright="(\d+)"/.exec(pgMar41[0])[1];
    const target41 = (+pgSz41[1]) - (+ml41) - (+mr41);
    const tbls41 = [];
    const re41 = /<w:tbl>([\s\S]*?)<\/w:tbl>/g;
    let m41;
    while ((m41 = re41.exec(x41)) !== null) {
      const tb41 = m41[1];
      if (!/评价内容/.test(tb41) || !/自评得分/.test(tb41)) continue;
      const before41 = x41.slice(Math.max(0, m41.index - 8000), m41.index);
      const ids41 = before41.match(/\d+\.\d+\.\d+/g) || [];
      const id41 = ids41[ids41.length - 1] || '';
      if (id41 !== '9.2.6' && id41 !== '9.2.7') continue;
      const pr41 = (tb41.match(/<w:tblPr>[\s\S]*?<\/w:tblPr>/) || [''])[0];
      const w41 = (pr41.match(/<w:tblW w:w="(\d+)"/) || [])[1];
      const jc41 = (pr41.match(/<w:jc w:val="(\w+)"/) || [])[1];
      const grid41 = (tb41.match(/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/) || [''])[0];
      const gs41 = (grid41.match(/w:w="(\d+)"/g) || []).reduce(function (a, s) { return a + (+s.replace(/\D/g, '')); }, 0);
      tbls41.push({ id: id41, w: +w41, jc: jc41, gs: gs41 });
    }
    const ok41 = tbls41.length === 2 && tbls41.every(function (q) { return q.w === target41 && q.gs === target41 && q.jc === 'center'; });
    report('#41 9.2.6/9.2.7 得分表导出宽度收敛到版心并水平居中', ok41, JSON.stringify({ target: target41, tbls: tbls41 }));
  } catch (e41) {
    report('#41 9.2.6/9.2.7 得分表导出宽度收敛到版心并水平居中', false, String(e41 && e41.stack || e41));
  }

  /* #42 7.2.15 勾选混合结构自动填入两部分得分并取平均；计分只按混合结构表，不三表合并平均 */
  try {
    const r42 = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      location.hash = '#/c/7/7.2.15';
      await new Promise(function(r){ setTimeout(r, 350); });
      var st = window.__gbSt('7.2.15');
      st.s = [5, 0, 4, '', '', ''];
      st.ev = {}; st.q = ''; st.ql = 's';
      var cb2 = document.querySelector('#view .bt715[data-i="2"]');
      if (cb2) cb2.click();
      await new Promise(function(r){ setTimeout(r, 250); });
      var s1 = window.__gbSt('7.2.15');
      var step1 = { s: s1.s.slice(0, 9), raw: T.clauseRaw('7.2.15') };
      var chip = document.querySelector('#view .opt-chip[data-i="1"][data-v="5"]');
      if (chip) chip.click();
      await new Promise(function(r){ setTimeout(r, 250); });
      var s2 = window.__gbSt('7.2.15');
      var step2 = { s: s2.s.slice(0, 9), raw: T.clauseRaw('7.2.15') };
      var cb0 = document.querySelector('#view .bt715[data-i="0"]');
      if (cb0) cb0.click();
      await new Promise(function(r){ setTimeout(r, 200); });
      var cb1 = document.querySelector('#view .bt715[data-i="1"]');
      if (cb1) cb1.click();
      await new Promise(function(r){ setTimeout(r, 200); });
      var step3a = { raw: T.clauseRaw('7.2.15'), ev: JSON.parse(JSON.stringify(window.__gbSt('7.2.15').ev)) };
      var sel = document.querySelector('#view .score-sel[data-i="8"]');
      if (sel) { sel.value = '9'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      await new Promise(function(r){ setTimeout(r, 200); });
      var step3 = { s: window.__gbSt('7.2.15').s.slice(0, 9), raw: T.clauseRaw('7.2.15') };
      var cb2b = document.querySelector('#view .bt715[data-i="2"]');
      if (cb2b) cb2b.click();
      await new Promise(function(r){ setTimeout(r, 200); });
      var step4 = { raw: T.clauseRaw('7.2.15') };
      return { step1: step1, step2: step2, step3a: step3a, step3: step3, step4: step4 };
    })()`);
    const ok42 = !!(r42 && r42.step1.s[6] === 5 && r42.step1.s[7] === 4 && r42.step1.s[8] === 5 && r42.step1.raw === 5 &&
      r42.step2.s[6] === 10 && r42.step2.s[7] === 4 && r42.step2.s[8] === 7 && r42.step2.raw === 7 &&
      r42.step3a.raw === 7 && r42.step3.s[8] === 9 && r42.step3.raw === 9 && r42.step4.raw === 7);
    report('#42 7.2.15 勾选混合结构自动填入混凝土/钢结构部分得分并取平均，计分只按混合结构表不再三表合并平均',
      ok42, JSON.stringify(r42));
  } catch (e42) {
    report('#42 7.2.15 混合结构自动填值与计分口径', false, String(e42 && e42.stack || e42));
  }

  /* #43 8.1.1 气候区改为行内下划线「点击填写」样式下拉（Ⅰ~Ⅵ 气候区，无Ⅶ），旧手填值保留显示，导出写回段落 */
  try {
    const r43 = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      location.hash = '#/c/8/8.1.1';
      await new Promise(function(r){ setTimeout(r, 350); });
      var sel = document.querySelector('#view select.ev-sel-811');
      var opts = sel ? Array.prototype.map.call(sel.options, function(o){ return o.value; }) : [];
      var optTexts = sel ? Array.prototype.map.call(sel.options, function(o){ return o.textContent; }) : [];
      var phText = sel && sel.options[0] ? sel.options[0].textContent : '';
      var initCls = sel ? sel.className : '';
      var initPh = !!(sel && sel.classList.contains('is-ph'));
      var rect0 = sel ? sel.getBoundingClientRect() : null;
      var parentW = sel && sel.parentElement ? sel.parentElement.getBoundingClientRect().width : 0;
      var cs = sel ? getComputedStyle(sel) : null;
      var borderBottom0 = cs ? cs.borderBottomStyle : '';
      if (sel) { sel.value = 'Ⅵ气候区'; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
      await new Promise(function(r){ setTimeout(r, 200); });
      var st = window.__gbSt('8.1.1');
      var m2sel = (st.ev || {}).m2_0;
      var fills = window.__gbFills().filter(function(f){ return f.scope === '8.1.1' && f.t === 'paraFill'; });
      var sel2 = document.querySelector('#view select.ev-sel-811');
      var clsAfter = sel2 ? sel2.className : '';
      /* 旧手填值兼容：改为旧值后重新进入条文，下拉仍显示原值 */
      st.ev.m2_0 = '夏热冬暖';
      location.hash = '#/c/8/8.1.2';
      await new Promise(function(r){ setTimeout(r, 200); });
      location.hash = '#/c/8/8.1.1';
      await new Promise(function(r){ setTimeout(r, 350); });
      var selOld = document.querySelector('#view select.ev-sel-811');
      var oldVal = selOld ? selOld.value : null;
      var oldOpts = selOld ? Array.prototype.map.call(selOld.options, function(o){ return o.value; }) : [];
      return { hasSel: !!sel, opts: opts, optTexts: optTexts, phText: phText, initCls: initCls,
        initPh: initPh, width: rect0 ? rect0.width : 0, parentW: parentW, borderBottom: borderBottom0,
        m2: m2sel, fills: fills, sel2Value: sel2 ? sel2.value : null, clsAfter: clsAfter,
        oldVal: oldVal, oldOpts: oldOpts };
    })()`);
    const ok43 = !!(r43 && r43.hasSel &&
      r43.opts.join('|') === '|Ⅰ气候区|Ⅱ气候区|Ⅲ气候区|Ⅳ气候区|Ⅴ气候区|Ⅵ气候区' &&
      r43.optTexts.join('|') === '点击填写|Ⅰ气候区|Ⅱ气候区|Ⅲ气候区|Ⅳ气候区|Ⅴ气候区|Ⅵ气候区' &&
      r43.opts.indexOf('Ⅶ气候区') < 0 && r43.phText === '点击填写' &&
      /fill-in/.test(r43.initCls) && !/ev-sel(\s|$)/.test(r43.initCls) && r43.initPh &&
      r43.width > 0 && r43.width < r43.parentW * 0.8 && r43.borderBottom === 'solid' &&
      r43.m2 === 'Ⅵ气候区' && r43.fills && r43.fills.length === 1 && r43.fills[0].vals && r43.fills[0].vals[0] === 'Ⅵ气候区' &&
      r43.sel2Value === 'Ⅵ气候区' && !/is-ph/.test(r43.clsAfter) &&
      r43.oldVal === '夏热冬暖' && r43.oldOpts.indexOf('夏热冬暖') >= 0);
    report('#43 8.1.1 气候区改为行内下划线「点击填写」下拉（Ⅰ~Ⅵ 气候区，无Ⅶ），导出写回段落', ok43, JSON.stringify(r43));
  } catch (e43) {
    report('#43 8.1.1 行内气候区下拉', false, String(e43 && e43.stack || e43));
  }

  /* #44 7.2.1 顶部「评价条件」气候区划/楼层数与模板导出同源：界面选Ⅶ必须导出☑Ⅶ（不能再输出旧值Ⅳ）；
     评价要点不再重复渲染一套 mc1_/mc2_ 勾选；旧项目 pc* 与 mc* 冲突时以顶部可见选择为准，只有 mc* 时迁移回顶部 */
  try {
    const r44 = await run(`(async function(){
      var T = window.__gbTest; T.docNew();
      T.rvSetProj({ type: '住宅+公建混合' });
      function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
      location.hash = '#/c/7/7.2.1'; await sleep(380);
      var dup = document.querySelectorAll('#view .opt-i[data-opts^="mc1_"], #view .opt-i[data-opts^="mc2_"]').length;
      var pcC = document.querySelector('#view .pc-opt[data-pc="pc_7.2.1_climate_6"]');
      var pcF = document.querySelector('#view .pc-opt[data-pc="pc_7.2.1_floor_4"]');
      if (pcC) pcC.click(); if (pcF) pcF.click(); await sleep(150);
      var st = window.__gbSt('7.2.1');
      function fills721(){ return window.__gbFills().filter(function(f){ return f.scope === '7.2.1' && f.t === 'paraAll' && /建筑气候|楼层数/.test(f.old || ''); }); }
      var click = { dup: dup, ev: JSON.parse(JSON.stringify(st.ev)), fills: fills721(),
        on: Array.prototype.map.call(document.querySelectorAll('#view .pc-opt.on'), function(e){ return e.getAttribute('data-pc'); }) };
      /* 旧数据冲突：pc 选Ⅶ、mc 还是Ⅳ → 重进条文后 pc 胜出并同步 mc */
      st.ev = { 'pc_7.2.1_climate_6': true, mc1_3: true, mc2_4: true };
      location.hash = '#/c/7/7.2.2'; await sleep(240);
      location.hash = '#/c/7/7.2.1'; await sleep(360);
      var st2 = window.__gbSt('7.2.1');
      var migPc = { ev: JSON.parse(JSON.stringify(st2.ev)),
        on: Array.prototype.map.call(document.querySelectorAll('#view .pc-opt.on'), function(e){ return e.getAttribute('data-pc'); }),
        fills: fills721() };
      /* 只有旧 mc（无 pc）→ 自动迁移出顶部勾选 */
      st2.ev = { mc1_3: true, mc2_4: true };
      location.hash = '#/c/7/7.2.2'; await sleep(240);
      location.hash = '#/c/7/7.2.1'; await sleep(360);
      var st3 = window.__gbSt('7.2.1');
      var migMc = { ev: JSON.parse(JSON.stringify(st3.ev)),
        on: Array.prototype.map.call(document.querySelectorAll('#view .pc-opt.on'), function(e){ return e.getAttribute('data-pc'); }),
        fills: fills721() };
      return { click: click, migPc: migPc, migMc: migMc };
    })()`);
    const eng44 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip44 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl44 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out44 = path.join(PROFILE, 'pc721-44.docx');
    await eng44.fillTemplate(tpl44, r44.click.fills, out44);
    const xml44 = await (await JSZip44.loadAsync(fs.readFileSync(out44))).file('word/document.xml').async('string');
    const paras44 = (xml44.match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || []).map(function (p) {
      return (p.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('').replace(/[\s\u3000]/g, '');
    });
    const fv44 = function (fills, re) { var x = (fills || []).filter(function (f) { return re.test(f.old || ''); })[0]; return x ? String(x.v || '').replace(/[\s\u3000]/g, '') : ''; };
    const c44 = r44.click;
    const ok44 = !!(c44 && c44.dup === 0 && c44.ev.mc1_6 === true && c44.ev.mc2_4 === true && !c44.ev.mc1_3 &&
      c44.on.join(',') === 'pc_7.2.1_climate_6,pc_7.2.1_floor_4' &&
      paras44.filter(function (t) { return t === '建筑气候区划：□Ⅰ□Ⅱ□Ⅲ□Ⅳ□Ⅴ□Ⅵ☑Ⅶ'; }).length === 1 &&
      paras44.filter(function (t) { return t === '楼层数：□3层及以下□4~6层□7~12层□13~18层☑19层及以上'; }).length === 1 &&
      r44.migPc.ev['pc_7.2.1_climate_6'] === true && r44.migPc.ev.mc1_6 === true && !r44.migPc.ev.mc1_3 &&
      r44.migPc.on.join(',') === 'pc_7.2.1_climate_6,pc_7.2.1_floor_4' &&
      /建筑气候区划：.*☑Ⅶ$/.test(fv44(r44.migPc.fills, /建筑气候区划/)) &&
      r44.migMc.ev['pc_7.2.1_climate_3'] === true && r44.migMc.ev.mc1_3 === true &&
      r44.migMc.on.join(',') === 'pc_7.2.1_climate_3,pc_7.2.1_floor_4' &&
      /建筑气候区划：.*☑Ⅳ.*□Ⅶ/.test(fv44(r44.migMc.fills, /建筑气候区划/)));
    report('#44 7.2.1 顶部评价条件气候区/楼层勾选与 Word 导出同源（选Ⅶ导☑Ⅶ），旧数据冲突以顶部为准并双向同步',
      ok44, JSON.stringify({ dup: r44.click && r44.click.dup, clickEv: r44.click && r44.click.ev,
        clickOn: r44.click && r44.click.on, paras: paras44.filter(function (t) { return /^(建筑气候区划|楼层数)：/.test(t); }),
        migPc: r44.migPc && { ev: r44.migPc.ev, on: r44.migPc.on, v: fv44(r44.migPc.fills, /建筑气候区划/) },
        migMc: r44.migMc && { ev: r44.migMc.ev, on: r44.migMc.on, v: fv44(r44.migMc.fills, /建筑气候区划/) } }));
  } catch (e44) {
    report('#44 7.2.1 顶部评价条件与导出同源', false, String(e44 && e44.stack || e44));
  }

  /* #45 得分表合计/单元格 loc 全量审计与 7.2.3 / 8.2.3 公建合计导出修复：
     7.2.3、8.2.3 的 tlocs.p 原来错指向「评价分值」合计格，导出会把总分拼在原 8/16 后面变成 88/1616，
     真正的「自评得分」合计格反而空着；全量核对所有得分表 loc 必须位于模板行最右格且模板为空白占位，
     tlocs 必须位于「合计」行最右格；同时把模板中落后的 5.1.1 标准值、7.2.4 传热系数K 标签按界面数据导出 */
  try {
    const eng45 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip45 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl45 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const xmlTpl45 = await (await JSZip45.loadAsync(fs.readFileSync(tpl45))).file('word/document.xml').async('string');
    const crTpl45 = eng45.indexCells(xmlTpl45);
    const cellTxt45 = function (x, s, e) {
      return (x.slice(s, e).match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
        .map(function (t) { return t.replace(/<[^>]+>/g, ''); }).join('').replace(/[\s\u3000]+/g, '');
    };
    const ph45 = function (t) {
      const n = String(t || '').replace(/[\s\u3000]+/g, '');
      return n === '' || n.indexOf('点击填写') >= 0 || n.indexOf('单击') >= 0 || ['输入', '√', '□', '—', '-', '/'].indexOf(n) >= 0;
    };
    const tplCell45 = function (loc) {
      if (!(loc >= 0 && loc < crTpl45.length)) return null;
      const st = crTpl45[loc][0], en = crTpl45[loc][1];
      const trA = xmlTpl45.lastIndexOf('<w:tr>', st), trB = xmlTpl45.lastIndexOf('<w:tr ', st);
      const trS = Math.max(trA, trB), trE = xmlTpl45.indexOf('</w:tr>', en);
      const tr = trS >= 0 && trE > trS ? xmlTpl45.slice(trS, trE) : '';
      const rc = tr ? eng45.indexCells(tr) : [];
      const right = !!(rc.length && (trS + rc[rc.length - 1][0]) === st);
      return { text: cellTxt45(xmlTpl45, st, en), right: right, rowText: tr.replace(/<[^>]+>/g, '') };
    };
    const clauses45 = await run(`(function () {
      return (window.GB_DATA.clauses || []).map(function (c) {
        var st = c.st;
        return {
          id: c.id, tloc: c.tloc,
          st: st ? {
            tloc: st.tloc, tlocs: st.tlocs || null,
            tables: [st].concat(st.more || []).map(function (t) {
              return t && (t.r || t.tloc != null) ? {
                tloc: t.tloc,
                r: (t.r || []).map(function (row) { return (row || []).map(function (x) { return x && x.loc != null ? x.loc : null; }); })
              } : null;
            }).filter(Boolean)
          } : null
        };
      });
    })()`);
    const issues45 = [];
    clauses45.forEach(function (c) {
      if (c.st) {
        c.st.tables.forEach(function (tb) {
          (tb.r || []).forEach(function (row, ri) {
            const last = row[row.length - 1];
            const ci = tplCell45(last);
            if (!ci || !ci.right || !ph45(ci.text)) issues45.push(c.id + ' 行' + ri + ' 末格loc=' + last + ' 非最右或非占位');
          });
          if (tb.tloc != null) {
            const ci = tplCell45(tb.tloc);
            if (!ci || !ci.right || ci.rowText.indexOf('合计') < 0 || !ph45(ci.text)) issues45.push(c.id + ' 合计tloc=' + tb.tloc + ' 错位');
          }
        });
        if (c.st.tlocs) Object.keys(c.st.tlocs).forEach(function (k) {
          const loc = c.st.tlocs[k], ci = tplCell45(loc);
          if (!ci || !ci.right || ci.rowText.indexOf('合计') < 0 || !ph45(ci.text)) issues45.push(c.id + ' tlocs.' + k + '=' + loc + ' 错位');
        });
      }
      if (c.tloc != null) {
        const ci = tplCell45(c.tloc);
        if (!ci || !ci.right || ci.rowText.indexOf(c.id) < 0 || !ph45(ci.text)) issues45.push(c.id + ' 汇总tloc=' + c.tloc + ' 错位');
      }
    });
    /* 7.2.3 / 8.2.3 公建合计导出到正确的自评得分合计格，评价分值合计格不再被拼成 88/1616 */
    const r45 = await run(`(async function () {
      var T = window.__gbTest; T.docNew();
      T.rvSetProj({ type: '住宅+公建混合' });
      var s723 = window.__gbSt('7.2.3'); s723.s = [8, 8]; s723.ql = 's'; s723.q = '';
      var s823 = window.__gbSt('8.2.3'); s823.s = []; s823.s[0] = 10; s823.s[7] = 10; s823.s[8] = 6; s823.ql = 's'; s823.q = '';
      await new Promise(function (r) { setTimeout(r, 180); });
      return { fills: window.__gbFills(), tlocs723: window.GB_DATA.clauses.filter(function (c) { return c.id === '7.2.3'; })[0].st.tlocs,
        tlocs823: window.GB_DATA.clauses.filter(function (c) { return c.id === '8.2.3'; })[0].st.tlocs };
    })()`);
    const out45 = path.join(PROFILE, 'loc-audit-45.docx');
    const res45 = await eng45.fillTemplate(tpl45, r45.fills, out45);
    const xml45 = await (await JSZip45.loadAsync(fs.readFileSync(out45))).file('word/document.xml').async('string');
    const cr45 = eng45.indexCells(xml45);
    const outCell45 = function (loc) { return cr45[loc] ? cellTxt45(xml45, cr45[loc][0], cr45[loc][1]) : ''; };
    const p723 = r45.tlocs723.p, p823 = r45.tlocs823.p;
    const okCells45 = !!(outCell45(p723 - 1) === '8' && outCell45(p723) === '8' && outCell45(p723).indexOf('88') < 0 &&
      outCell45(p823 - 1) === '16' && outCell45(p823) === '16' &&
      outCell45(1287) === '标准值≤0.08' && outCell45(1288) === '标准值≤0.03' && outCell45(1290) === '标准值≤300' &&
      outCell45(5822) === '传热系数K' && outCell45(5824) === 'W/(m2·K)');
    report('#45 全量得分表/汇总 loc 与模板映射审计通过；7.2.3/8.2.3 公建合计写入自评得分列不再拼出88/16+16；5.1.1标准值、7.2.4传热系数K标签按界面数据导出',
      issues45.length === 0 && okCells45 && res45.missPara.length === 0 && res45.conflicts.length === 0,
      JSON.stringify({ issues: issues45.slice(0, 8), p723: p723, p823: p823,
        out: { v723: outCell45(p723 - 1), s723: outCell45(p723), v823: outCell45(p823 - 1), s823: outCell45(p823),
          v511: [outCell45(1287), outCell45(1288), outCell45(1290)], lab724: outCell45(5822), unit724: outCell45(5824) },
        miss: res45.missPara.length, conflicts: res45.conflicts.length }));
  } catch (e45) {
    report('#45 全量得分表 loc 审计与 7.2.3/8.2.3 合计导出', false, String(e45 && e45.stack || e45));
  }

  /* #46 同一款并列选项（7.2.11 第一款两项各 6 分、4.2.8 两项各 10 分、8.2.1 三项各 10 分）：
     可同时勾选并保持钉住，共用该款一个自评得分格且只按最高分计一次，不能点第二个把前一个分数点没 */
  try {
    const r46 = await run(`(async function(){
      var T = window.__gbTest;
      function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
      function snap(cid){
        var st = window.__gbSt(cid);
        return {
          s: (st.s || []).slice(),
          ev: JSON.parse(JSON.stringify(st.ev || {})),
          raw: T.clauseRaw(cid),
          pill: (document.getElementById('clausePill') || {}).textContent || '',
          chips: Array.prototype.map.call(document.querySelectorAll('#view .opt-chip'), function(e){
            return { r: e.dataset.r || '', par: e.dataset.par || '', v: e.dataset.v || '', on: e.classList.contains('on') };
          })
        };
      }
      T.docNew(); location.hash = '#/c/7/7.2.11'; await sleep(350);
      var st = window.__gbSt('7.2.11'); st.s = []; st.ev = {}; st.q = ''; st.ql = '';
      location.hash = '#/c/7/7.2.11'; await sleep(300);
      var init = snap('7.2.11');
      var r0 = document.querySelector('#view .opt-chip[data-r="0"]'); if (r0) r0.click(); await sleep(150);
      var a = snap('7.2.11');
      var r1 = document.querySelector('#view .opt-chip[data-r="1"]'); if (r1) r1.click(); await sleep(150);
      var b = snap('7.2.11');
      var g2 = document.querySelector('#view .opt-chip[data-i="2"][data-v="6"]'); if (g2) g2.click(); await sleep(150);
      var c = snap('7.2.11');
      location.hash = '#/c/7/7.2.11'; await sleep(300);
      var re = snap('7.2.11');
      var d0 = document.querySelector('#view .opt-chip[data-r="0"]'); if (d0) d0.click(); await sleep(150);
      var d = snap('7.2.11');
      var d1 = document.querySelector('#view .opt-chip[data-r="1"]'); if (d1) d1.click(); await sleep(150);
      var e = snap('7.2.11');
      async function parTest(cid, hash, rlist){
        T.docNew(); location.hash = hash; await sleep(350);
        var s0 = window.__gbSt(cid); s0.s = []; s0.ev = {}; s0.q = ''; s0.ql = '';
        location.hash = hash; await sleep(300);
        rlist.forEach(function(rr){
          var el = document.querySelector('#view .opt-chip[data-r="' + rr + '"]'); if (el) el.click();
        });
        await sleep(200);
        return snap(cid);
      }
      var t428 = await parTest('4.2.8', '#/c/4/4.2.8', ['0','1']);
      var t821 = await parTest('8.2.1', '#/c/8/8.2.1', ['0','1','2']);
      return { init: init, a: a, b: b, c: c, re: re, d: d, e: e, t428: t428, t821: t821 };
    })()`);
    const chips46 = function (v, list) {
      const m = {};
      (v.chips || []).forEach(function (x) { if (x.r !== '') m[x.r] = x; });
      return list.every(function (r) { return !!(m[r] && m[r].on) === true; });
    };
    const par0 = r46.init.chips.filter(function (x) { return x.par === '1' && x.r !== ''; });
    const ok46 = !!(par0.length === 2 && par0.every(function (x) { return !x.on; }) &&
      r46.a.s[0] === 6 && r46.a.raw === 6 && chips46(r46.a, ['0']) && !chips46(r46.a, ['1']) && r46.a.ev.mpick_0 === 1 && !r46.a.ev.mpick_1 &&
      r46.b.s[0] === 6 && r46.b.raw === 6 && chips46(r46.b, ['0', '1']) && r46.b.ev.mpick_0 === 1 && r46.b.ev.mpick_1 === 1 &&
      r46.c.s[0] === 6 && r46.c.s[2] === 6 && r46.c.raw === 12 && r46.c.pill.indexOf('12 / 12') >= 0 &&
      r46.re.s[0] === 6 && r46.re.raw === 12 && chips46(r46.re, ['0', '1']) &&
      r46.d.s[0] === 6 && r46.d.raw === 12 && !chips46(r46.d, ['0']) && chips46(r46.d, ['1']) &&
      (r46.e.s[0] === '' || r46.e.s[0] == null) && r46.e.raw === 6 && !chips46(r46.e, ['0']) && !chips46(r46.e, ['1']) &&
      r46.t428.s[0] === 10 && r46.t428.raw === 10 && chips46(r46.t428, ['0', '1']) &&
      r46.t821.s[0] === 10 && r46.t821.raw === 10 && chips46(r46.t821, ['0', '1', '2']));
    report('#46 7.2.11 第一款并列选项可同时勾选且仍按 6 分计一次；4.2.8、8.2.1 同类同款并列选项一并修复',
      ok46, JSON.stringify({ init: par0, a: r46.a, b: r46.b, c: r46.c, re: r46.re, d: r46.d, e: r46.e,
        t428: { s: r46.t428.s, raw: r46.t428.raw, chips: r46.t428.chips }, t821: { s: r46.t821.s, raw: r46.t821.raw, chips: r46.t821.chips } }));
  } catch (e46) {
    report('#46 7.2.11 第一款并列选项同时勾选且最高 6 分', false, String(e46 && e46.stack || e46));
  }

  /* #47 7.2.18 绿色建材用量：模板段 P1391 的 FORMTEXT 域可见结果是 5 个 U+2002 空白而非「点击填写」，
     旧 fillParaFields 只识别字面「点击填写」，导致界面已填 12 t 导出仍为空白；同时验证同条其余两个
     混排填空（绿色建筑类型、应用比例）及回导不受影响，且全量模板不存在第二个同类空白域段 */
  try {
    const eng47 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip47 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl47 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const xmlTpl47 = await (await JSZip47.loadAsync(fs.readFileSync(tpl47))).file('word/document.xml').async('string');
    const field47Count = (xmlTpl47.match(/FORMTEXT/g) || []).length;
    const r47 = await run(`(async function(){
      var T = window.__gbTest;
      function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
      T.docNew(); location.hash = '#/c/7/7.2.18'; await sleep(350);
      var opt = document.querySelector('#view .opt-i[data-opts="o2_0"]'); if (opt) opt.click();
      await sleep(100);
      var got = {};
      ['m3_0', 'm4_0', 'm5_0'].forEach(function (k, i) {
        var el = document.querySelector('#view [data-ek="' + k + '"]');
        got[k] = !!el;
        if (el) { el.value = ['2', '12', '2'][i]; el.dispatchEvent(new Event('input', { bubbles: true })); }
      });
      await sleep(180);
      var st = window.__gbSt('7.2.18');
      return { got: got, ev: JSON.parse(JSON.stringify(st.ev || {})),
        fills: window.__gbFills().filter(function (f) { return f.scope === '7.2.18'; }) };
    })()`);
    const out47 = path.join(PROFILE, 'fix-7218-47.docx');
    const res47 = await eng47.fillTemplate(tpl47, r47.fills, out47);
    const xml47 = await (await JSZip47.loadAsync(fs.readFileSync(out47))).file('word/document.xml').async('string');
    const paraOf47 = function (label) {
      const all = xml47.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
      for (let i = 0; i < all.length; i++) {
        const t = (all[i].match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
          .map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('');
        if (t.indexOf(label) >= 0) return { text: t, raw: t.replace(/[\u2002\u2003\u00a0]/g, ' ').replace(/[\s\u3000]+/g, ' ') };
      }
      return null;
    };
    const u47 = paraOf47('绿色建材用量：'), t47 = paraOf47('绿色建筑类型：'), p47 = paraOf47('绿色建材应用比例：');
    const sb47 = { window: {} }; sb47.window = sb47;
    require('vm').createContext(sb47);
    run50378DataInContext(sb47);
    require('vm').runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sb47);
    const D47 = sb47.GB_DATA, C47 = D47.clauses.filter(function (c) { return c.id === '7.2.18'; });
    const B47 = {}; D47.clauses.forEach(function (c) { B47[c.id] = c; });
    const imp47 = sb47.GBReportIO.parseDocxReport(xml47, { D: D47, CS: C47, BY: B47, stTables: function () { return []; } }, {});
    const ev47 = (imp47.c['7.2.18'] || {}).ev || {};
    const ok47 = !!(r47.got.m3_0 && r47.got.m4_0 && r47.got.m5_0 &&
      r47.ev.m4_0 === '12' && r47.ev.m3_0 === '2' && r47.ev.m5_0 === '2' &&
      u47 && u47.text.indexOf('点击填写') < 0 && u47.raw.indexOf('绿色建材用量：12 t') >= 0 &&
      t47 && t47.raw.indexOf('绿色建筑类型：2') >= 0 &&
      p47 && p47.raw.indexOf('绿色建材应用比例：2%') >= 0 &&
      !res47.missPara.some(function (m) { return (m.scope || '') === '7.2.18'; }) &&
      res47.conflicts.length === 0 &&
      ev47.o2_0 === true && ev47.m3_0 === '2' && ev47.m4_0 === '12' && ev47.m5_0 === '2');
    report('#47 7.2.18 绿色建材用量模板空白 FORMTEXT 域可写入 12 t，绿色建筑类型/应用比例同步导出，回导一致',
      ok47, JSON.stringify({ got: r47.got, ev: r47.ev, usage: u47 && u47.raw, type: t47 && t47.raw, ratio: p47 && p47.raw,
        fieldCount: field47Count, miss: res47.missPara.filter(function (m) { return (m.scope || '') === '7.2.18'; }),
        conflicts: res47.conflicts.length, imp: ev47 }));
  } catch (e47) {
    report('#47 7.2.18 绿色建材用量空白表单域导出', false, String(e47 && e47.stack || e47));
  }

  /* #48 8.1.6「场地内是否有以下建筑或设施」被模板拆成连续两个 opts 块：
     前块 餐饮类建筑/锅炉房/垃圾运转站，后块 其他…/以上皆无。
     勾选「以上皆无」必须跨块清掉前面所有勾选（含「其他…」手填值）；反向勾前面任一项也要取消「以上皆无」 */
  try {
    const r48 = await run(`(async function(){
      var T = window.__gbTest;
      function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
      T.docNew(); location.hash = '#/c/8/8.1.6'; await sleep(350);
      var q = function(sel){ return document.querySelector('#view ' + sel); };
      var groups = Array.prototype.map.call(document.querySelectorAll('#view .ev-opts'), function(g){
        return g.getAttribute('data-og');
      });
      q('.opt-i[data-opts="o2_0"]').click(); await sleep(60);
      q('.opt-i[data-opts="o2_1"]').click(); await sleep(60);
      var oth = q('.opt-i[data-opts="o3_0"]'); if (oth) oth.click();
      var inp = q('[data-ek="o3_0_t"]');
      if (inp) { inp.value = '备餐间'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      await sleep(120);
      var before = JSON.parse(JSON.stringify(window.__gbSt('8.1.6').ev || {}));
      q('.opt-i[data-opts="o3_1"]').click(); await sleep(150);
      var st1 = JSON.parse(JSON.stringify(window.__gbSt('8.1.6').ev || {}));
      var ui1 = {};
      ['o2_0','o2_1','o2_2','o3_0','o3_1'].forEach(function(k){
        var el = q('.opt-i[data-opts="' + k + '"]'); ui1[k] = el ? el.classList.contains('on') : null;
      });
      var inp1 = q('[data-ek="o3_0_t"]');
      q('.opt-i[data-opts="o2_2"]').click(); await sleep(150);
      var st2 = JSON.parse(JSON.stringify(window.__gbSt('8.1.6').ev || {}));
      var ui2 = {};
      ['o2_0','o2_1','o2_2','o3_0','o3_1'].forEach(function(k){
        var el = q('.opt-i[data-opts="' + k + '"]'); ui2[k] = el ? el.classList.contains('on') : null;
      });
      return { groups: groups, before: before, st1: st1, ui1: ui1, inp1: inp1 ? inp1.value : null,
        st2: st2, ui2: ui2 };
    })()`);
    const ok48 = !!(r48.groups.length === 2 && r48.groups[0] && r48.groups[0] === r48.groups[1] &&
      r48.before.o2_0 === true && r48.before.o2_1 === true && r48.before.o3_0 === true && r48.before.o3_0_t === '备餐间' &&
      r48.st1.o2_0 === undefined && r48.st1.o2_1 === undefined && r48.st1.o2_2 === undefined &&
      r48.st1.o3_0 === undefined && r48.st1.o3_0_t === undefined && r48.st1.o3_1 === true &&
      r48.ui1.o2_0 === false && r48.ui1.o2_1 === false && r48.ui1.o2_2 === false &&
      r48.ui1.o3_0 === false && r48.ui1.o3_1 === true && r48.inp1 === '' &&
      r48.st2.o2_2 === true && r48.st2.o3_1 === undefined && r48.ui2.o2_2 === true && r48.ui2.o3_1 === false);
    report('#48 8.1.6 拆块选项「以上皆无」跨块清空前面勾选及「其他…」手填值，反向勾选也取消「以上皆无」',
      ok48, JSON.stringify(r48));
  } catch (e48) {
    report('#48 8.1.6 拆块选项「以上皆无」跨块互斥', false, String(e48 && e48.stack || e48));
  }

  /* #49 9.2.5 钢结构/木结构/混凝土结构不互斥，可同时勾选（以上皆无仍排他）；
     得分自评两款可同时填写，取平均值并四舍五入，界面、合计、Word 导出与回导一致 */
  try {
    const r49 = await run(`(async function(){
      var T = window.__gbTest;
      function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
      T.docNew(); location.hash = '#/c/9/9.2.5'; await sleep(350);
      var q = function(sel){ return document.querySelector('#view ' + sel); };
      function clickOpt(k){ var el = q('.opt-i[data-opts="' + k + '"]'); if (el) el.click(); }
      function optOn(k){ var el = q('.opt-i[data-opts="' + k + '"]'); return !!(el && el.classList.contains('on')); }
      var opts = q('.ev-opts');
      var single = opts ? opts.getAttribute('data-single') : 'missing';
      clickOpt('o0_0'); await sleep(60);
      clickOpt('o0_1'); await sleep(60);
      clickOpt('o0_2'); await sleep(150);
      var allOn = { o0_0: optOn('o0_0'), o0_1: optOn('o0_1'), o0_2: optOn('o0_2') };
      var evAll = JSON.parse(JSON.stringify(window.__gbSt('9.2.5').ev || {}));
      clickOpt('o0_3'); await sleep(150);
      var exclOn = { o0_0: optOn('o0_0'), o0_1: optOn('o0_1'), o0_2: optOn('o0_2'), o0_3: optOn('o0_3') };
      var evExcl = JSON.parse(JSON.stringify(window.__gbSt('9.2.5').ev || {}));
      clickOpt('o0_0'); await sleep(150);
      var backOn = { o0_0: optOn('o0_0'), o0_3: optOn('o0_3') };
      function clickChip(i, v){ var el = q('.opt-chip[data-i="' + i + '"][data-v="' + v + '"]'); if (el) el.click(); }
      clickChip(0, 10); await sleep(120);
      clickChip(1, 5); await sleep(180);
      var st1 = window.__gbSt('9.2.5');
      var both1 = {
        s: st1.s.slice(0, 3), raw: T.clauseRaw('9.2.5'), score: T.clauseScore('9.2.5'),
        pill: (document.getElementById('clausePill') || {}).textContent || '',
        tot: (q('.tot-score') || {}).textContent || ''
      };
      clickChip(1, 10); await sleep(180);
      var st2 = window.__gbSt('9.2.5');
      var both2 = { s: st2.s.slice(0, 3), raw: T.clauseRaw('9.2.5'), score: T.clauseScore('9.2.5') };
      clickChip(1, 5); await sleep(180);
      var stF = window.__gbSt('9.2.5');
      var c = window.GB_DATA.clauses.filter(function(x){ return x.id === '9.2.5'; })[0];
      var locs = { r0: c.st.r[0][c.st.r[0].length - 1].loc,
        r1: c.st.r[1][c.st.r[1].length - 1].loc, total: c.st.tloc, sum: c.tloc };
      var fills = window.__gbFills().filter(function(f){
        return f.t === 'text' && (f.l === locs.r0 || f.l === locs.r1 || f.l === locs.total || f.l === locs.sum);
      });
      var hint = (document.querySelector('#view .hint') || {}).textContent || '';
      return { single: single, allOn: allOn, evAll: evAll, exclOn: exclOn, evExcl: evExcl,
        backOn: backOn, both1: both1, both2: both2, stF: stF.s.slice(0, 3),
        rawF: T.clauseRaw('9.2.5'), scoreF: T.clauseScore('9.2.5'), expF: T.clauseExportScore('9.2.5'),
        locs: locs, fills: fills, hint: hint };
    })()`);
    const fillVal49 = function (loc) {
      const f49 = (r49.fills || []).filter(function (x) { return x.l === loc; })[0];
      return f49 ? String(f49.v) : null;
    };
    const eng49 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip49 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl49 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out49 = path.join(PROFILE, 'fix-925-49.docx');
    const res49 = await eng49.fillTemplate(tpl49, r49.fills, out49);
    const xml49 = await (await JSZip49.loadAsync(fs.readFileSync(out49))).file('word/document.xml').async('string');
    const sb49 = { window: {} }; sb49.window = sb49;
    require('vm').createContext(sb49);
    run50378DataInContext(sb49);
    require('vm').runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sb49);
    const D49 = sb49.GB_DATA, C49 = D49.clauses.filter(function (c) { return c.id === '9.2.5'; });
    const B49 = {}; D49.clauses.forEach(function (c) { B49[c.id] = c; });
    const imp49 = sb49.GBReportIO.parseDocxReport(xml49, { D: D49, CS: C49, BY: B49, stTables: function (cc) { return cc && cc.st ? [cc.st] : []; } }, {});
    const c49 = imp49.c['9.2.5'] || {};
    const ok49 = !!(r49.single === null &&
      r49.allOn.o0_0 && r49.allOn.o0_1 && r49.allOn.o0_2 &&
      r49.evAll.o0_0 === true && r49.evAll.o0_1 === true && r49.evAll.o0_2 === true && !r49.evAll.o0_3 &&
      !r49.exclOn.o0_0 && !r49.exclOn.o0_1 && !r49.exclOn.o0_2 && r49.exclOn.o0_3 &&
      !r49.evExcl.o0_0 && !r49.evExcl.o0_1 && !r49.evExcl.o0_2 && r49.evExcl.o0_3 === true &&
      r49.backOn.o0_0 === true && r49.backOn.o0_3 === false &&
      r49.both1.s[0] === 10 && r49.both1.s[1] === 5 && r49.both1.raw === 8 && r49.both1.score === 8 &&
      r49.both1.pill.indexOf('8 / 10') >= 0 && r49.both1.tot.trim() === '8' &&
      r49.both2.s[0] === 10 && r49.both2.s[1] === 10 && r49.both2.raw === 10 && r49.both2.score === 10 &&
      r49.stF[0] === 10 && r49.stF[1] === 5 && r49.rawF === 8 && r49.scoreF === 8 && r49.expF === 8 &&
      fillVal49(r49.locs.r0) === '10' && fillVal49(r49.locs.r1) === '5' &&
      fillVal49(r49.locs.total) === '8' && fillVal49(r49.locs.sum) === '8' &&
      r49.hint.indexOf('第 1、2 款可以同时填写') >= 0 && r49.hint.indexOf('取平均值') >= 0 &&
      !res49.missPara.some(function (m) { return (m.scope || '') === '9.2.5'; }) &&
      res49.conflicts.length === 0 &&
      c49.s && c49.s[0] === 10 && c49.s[1] === 5 && c49.tot === 8);
    report('#49 9.2.5 钢结构/木结构/混凝土结构可同时勾选，两款得分同填取平均值，导出与回导一致',
      ok49, JSON.stringify({ single: r49.single, allOn: r49.allOn, exclOn: r49.exclOn,
        backOn: r49.backOn, both1: r49.both1, both2: r49.both2, stF: r49.stF, rawF: r49.rawF,
        scoreF: r49.scoreF, expF: r49.expF, fills: r49.fills, imp: { s: c49.s, tot: c49.tot },
        hint: r49.hint.slice(0, 200), miss: res49.missPara.filter(function (m) { return (m.scope || '') === '9.2.5'; }),
        conflicts: res49.conflicts.length }));
  } catch (e49) {
    report('#49 9.2.5 结构选项不互斥与两款平均计分', false, String(e49 && e49.stack || e49));
  }

  /* #50 9.2.6 / 9.2.7 得分格居中：模板占位格是「全角空格 + 点击填写 + 全角空格」，
     且部分段落带 firstLineChars=100 首行缩进。导出居中时必须同时清掉残留空白 run 和首行缩进，
     否则数字虽带 jc=center 仍会被推偏。全表所有纯数字格逐一核对：文本无前后空白、居中、无缩进。 */
  try {
    const r50 = await run(`(async function(){
      var T = window.__gbTest;
      function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
      T.docNew();
      location.hash = '#/c/9/9.2.6'; await sleep(350);
      var s6 = document.querySelector('#view .score-sel[data-i="0"]');
      if (!s6) return { err: 'no-score-sel-926' };
      s6.value = '10'; s6.dispatchEvent(new Event('change', { bubbles: true })); await sleep(120);
      location.hash = '#/c/9/9.2.7'; await sleep(350);
      var s7 = document.querySelector('#view .score-sel[data-i="0"]');
      if (s7) { s7.value = '10'; s7.dispatchEvent(new Event('change', { bubbles: true })); }
      else {
        var n7 = document.querySelector('#view .score-num[data-i="0"]');
        if (!n7) return { err: 'no-score-input-927' };
        n7.value = '10'; n7.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await sleep(150);
      var c6 = window.GB_DATA.clauses.filter(function(c){ return c.id === '9.2.6'; })[0];
      var c7 = window.GB_DATA.clauses.filter(function(c){ return c.id === '9.2.7'; })[0];
      var lastLoc = function(c){ var row = c.st.r[0]; return row[row.length - 1].loc; };
      return { fills: window.__gbFills(), s926: T.clauseScore('9.2.6'), s927: T.clauseScore('9.2.7'),
        locs: { r926: lastLoc(c6), t926: c6.st.tloc, r927: lastLoc(c7), t927: c7.st.tloc } };
    })()`);
    const eng50 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip50 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const out50 = path.join(PROFILE, 'fix-926-927-center-50.docx');
    const res50 = await eng50.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), r50.fills || [], out50);
    const xml50 = await (await JSZip50.loadAsync(fs.readFileSync(out50))).file('word/document.xml').async('string');
    const tbls50 = xml50.match(/<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>/g) || [];
    const plain50 = function (s) {
      return (s.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('');
    };
    const audit50 = function (marker) {
      const tb = tbls50.filter(function (t) { return plain50(t).indexOf(marker) >= 0; })[0];
      if (!tb) return { found: false, bad: [] };
      const tcs = tb.match(/<w:tc(?:\s[^>]*)?>[\s\S]*?<\/w:tc>/g) || [];
      const bad = [];
      let numeric = 0;
      tcs.forEach(function (tc, i) {
        const txt = plain50(tc);
        const trim = txt.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
        if (!/^[0-9]+(?:\.[0-9]+)?$/.test(trim)) return;
        numeric++;
        const pprs = tc.match(/<w:pPr>[\s\S]*?<\/w:pPr>/g) || [];
        const centered = pprs.length > 0 && pprs.every(function (p) { return /<w:jc\b[^>]*w:val="center"\s*\/>/.test(p); });
        const noIndent = !pprs.some(function (p) {
          return (p.match(/<w:ind\b[^>]*\/>/g) || []).some(function (ind) {
            const rest = ind.replace(/\bw:(?:firstLine|firstLineChars|hanging|hangingChars|left|leftChars|right|rightChars|start|end)="0"/g, '');
            return /\bw:(?:firstLine|firstLineChars|hanging|hangingChars|left|leftChars|right|rightChars|start|end)=/.test(rest);
          });
        });
        const exact = txt === trim;
        if (!centered || !noIndent || !exact) bad.push({ i: i, text: txt, centered: centered, noIndent: noIndent });
      });
      return { found: true, numeric: numeric, bad: bad };
    };
    const a926 = audit50('三个阶段应用');
    const a927 = audit50('再降低1%');
    const ok50 = !r50.err && r50.s926 === 10 && r50.s927 === 10 &&
      res50.conflicts.length === 0 && !res50.missPara.some(function (m) { return (m.scope || '') === '9.2.6' || (m.scope || '') === '9.2.7'; }) &&
      a926.found && a926.numeric > 0 && a926.bad.length === 0 &&
      a927.found && a927.numeric > 0 && a927.bad.length === 0;
    report('#50 9.2.6/9.2.7 得分格与合计格导出居中：无残留全角空格、无首行缩进，所有数字格水平居中',
      ok50, JSON.stringify({ err: r50.err, s926: r50.s926, s927: r50.s927, locs: r50.locs,
        a926: a926, a927: a927, conflicts: res50.conflicts.length }));
  } catch (e50) {
    report('#50 9.2.6/9.2.7 得分格导出居中', false, String(e50 && e50.stack || e50));
  }

  /* #51 导出收口清理残留 ActiveX：未命中业务填充的选项段落不再原样带出可点击控件，
     统一原位转普通 □ 文字（按控件高度设字号、段落 spacing 不变），内置模板与自定义模板都覆盖。 */
  try {
    const eng51 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip51 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tplEng51 = require(path.join(ROOT, 'desktop', 'template-engine.js'));
    const tpl51 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out51 = path.join(PROFILE, 'activex-residual-51.docx');
    await eng51.fillTemplate(tpl51, [], out51);
    const xt51 = await (await JSZip51.loadAsync(fs.readFileSync(tpl51))).file('word/document.xml').async('string');
    const xe51 = await (await JSZip51.loadAsync(fs.readFileSync(out51))).file('word/document.xml').async('string');
    const txt51 = function (p) {
      return (p.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('');
    };
    const spacing51 = function (p) { return (/<w:spacing\b[^>]*\/>/.exec(p) || [''])[0]; };
    const paras51 = function (x) { return x.match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || []; };
    const tplPs51 = paras51(xt51), expPs51 = paras51(xe51);
    const rows51 = [
      ['墙高超过一定高度与长度即设腰梁及构造柱', 1],
      ['是否存在可变换功能的室内空间', 2],
      ['项目设集中供暖系统', 2],
      ['是否种植无需永久灌溉植物', 2],
      ['景观水体补水来源', 4],
      ['项目场地内是否有湿地', 4],
      ['项目场地内是否有植被', 4],
      ['距离建筑出入口、新风进气口', 3]
    ];
    const bad51 = [];
    rows51.forEach(function (row) {
      const mark = row[0], nBox = row[1];
      const ep = expPs51.find(function (p) { return txt51(p).indexOf(mark) >= 0; }) || '';
      const tp = tplPs51.find(function (p) { return txt51(p).indexOf(mark) >= 0; }) || '';
      const nGlyph = (txt51(ep).match(/□/g) || []).length;
      const szOk = /<w:sz w:val="27"\/>/.test(ep);
      const spOk = !!ep && !!tp && spacing51(ep) === spacing51(tp);
      if (!ep || /<w:control\b|<w:object\b/.test(ep) || nGlyph !== nBox || !szOk || !spOk) {
        bad51.push({ mark: mark, nGlyph: nGlyph, szOk: szOk, spOk: spOk });
      }
    });
    const ctlTpl51 = (xt51.match(/<w:control\b/g) || []).length;
    const ctlExp51 = (xe51.match(/<w:control\b/g) || []).length;
    const objExp51 = (xe51.match(/<w:object\b/g) || []).length;
    const z51 = new JSZip51();
    z51.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>项目名称：{{项目名称}}</w:t></w:r></w:p><w:p><w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>是否：</w:t><w:object><v:shape xmlns:v="urn:schemas-microsoft-com:vml" style="height:13.5pt;width:11.25pt;"/><w:control xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:name="CheckBox1"/></w:object></w:r></w:p></w:body></w:document>');
    const buf51 = await z51.generateAsync({ type: 'nodebuffer' });
    const tr51 = await tplEng51.fillBuffer(buf51, 'self', { project: { name: '自定义模板测试' } });
    const tx51 = await (await JSZip51.loadAsync(tr51.buf)).file('word/document.xml').async('string');
    const customOk51 = !/<w:control\b|<w:object\b/.test(tx51) && tx51.indexOf('自定义模板测试') >= 0 &&
      /<w:t>□<\/w:t>/.test(tx51) && /<w:sz w:val="27"\/>/.test(tx51);
    const ok51 = ctlTpl51 > 0 && ctlExp51 === 0 && objExp51 === 0 && bad51.length === 0 && customOk51;
    report('#51 导出收口清理残留 ActiveX：未填充复选框原位转 □、字号/行距保持，内置与自定义模板均无控件残留',
      ok51, JSON.stringify({ ctlTpl: ctlTpl51, ctlExp: ctlExp51, objExp: objExp51, bad: bad51, customOk: customOk51 }));
  } catch (e51) {
    report('#51 导出收口清理残留 ActiveX', false, String(e51 && e51.stack || e51));
  }

  /* #52 表格分页正式化：行不跨页拆、表头跨页重复、中小表整表同页、大表首尾绑定，
     模板显式 keepNext/keepLines/tblHeader="0" 要改为打开，独立分页空段并到下一段且不出空白页 */
  try {
    const eng52 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip52 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const fix52 = eng52._fixTablePageFlow;
    const mkRow52 = function (cells, trPr) {
      return '<w:tr>' + (trPr || '') + cells.map(function (t) {
        return '<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:keepNext w:val="0"/><w:keepLines w:val="0"/></w:pPr><w:r><w:t>' + t + '</w:t></w:r></w:p></w:tc>';
      }).join('') + '</w:tr>';
    };
    const head52 = '<w:tbl><w:tblPr><w:tblW w:w="7200" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/></w:tblGrid>';
    const small52 = '<w:document><w:body>' +
      '<w:p><w:pPr><w:keepNext w:val="0"/></w:pPr><w:r><w:t>表前导语</w:t></w:r></w:p>' +
      head52 + mkRow52(['序号', '评价内容', '自评得分'], '<w:trPr><w:tblHeader w:val="0"/></w:trPr>') +
      mkRow52(['1', '内容一', '5']) + mkRow52(['2', '内容二', '5']) + '</w:tbl>' +
      '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' +
      '<w:p><w:r><w:t>二、项目效果图</w:t></w:r></w:p></w:body></w:document>';
    const out52 = fix52(small52);
    const rows52 = out52.match(/<w:tr>[\s\S]*?<\/w:tr>/g) || [];
    const countIn52 = function (s, re) { return (s.match(re) || []).length; };
    const smallOk52 = rows52.length === 3 && rows52.every(function (r) { return /<w:cantSplit\/>/.test(r); }) &&
      /<w:tblHeader\/>/.test(rows52[0]) && !/<w:tblHeader w:val="0"/.test(out52) &&
      (rows52[0].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (rows52[1].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (rows52[2].match(/<w:keepNext\/>/g) || []).length === 0 &&
      (rows52[1].match(/<w:keepLines\/>/g) || []).length === 3 && !/<w:keepLines w:val="0"/.test(out52) &&
      /<w:keepNext\/>/.test((out52.match(/<w:p>[\s\S]*?<\/w:p>/) || [''])[0]) &&
      !/<w:br\b[^>]*w:type="page"/.test(out52) && /<w:pageBreakBefore\/>/.test(out52) &&
      /<w:pPr><w:pageBreakBefore\/><w:spacing w:before="0"\/><\/w:pPr>/.test(out52);
    /* 多级表头：首行有合并分组、第二行是继续纵向合并的短列名子表头时，两行都要标 tblHeader，
       跨页续表才会同时重复两级表头 */
    const tc52 = function (inner, tcPr) {
      return '<w:tc>' + (tcPr || '') + '<w:p><w:r><w:t>' + inner + '</w:t></w:r></w:p></w:tc>';
    };
    const subHead52 = '<w:tbl><w:tblPr><w:tblW w:w="7200" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="1800"/><w:gridCol w:w="1800"/><w:gridCol w:w="1800"/><w:gridCol w:w="1800"/></w:tblGrid>' +
      '<w:tr>' + tc52('房间或场所', '<w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="restart"/></w:tcPr>') +
      tc52('照明功率密度', '<w:tcPr><w:gridSpan w:val="2"/></w:tcPr>') + '</w:tr>' +
      '<w:tr>' + tc52('', '<w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="continue"/></w:tcPr>') +
      tc52('实际值') + tc52('标准值') + tc52('目标值') + '</w:tr>';
    let subRows52 = '';
    for (let si52 = 0; si52 < 12; si52++) subRows52 += '<w:tr>' + tc52('房间' + si52) + tc52('300') + tc52('6.5') + tc52('/') + '</w:tr>';
    const subOut52 = fix52('<w:document><w:body>' + subHead52 + subRows52 + '</w:tbl></w:body></w:document>');
    const subRowsXml52 = subOut52.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    const subOk52 = subRowsXml52.length === 14 &&
      /<w:tblHeader\/>/.test(subRowsXml52[0]) && /<w:tblHeader\/>/.test(subRowsXml52[1]) &&
      !/<w:tblHeader/.test(subRowsXml52[2]) && /<w:keepNext\/>/.test(subRowsXml52[1]);
    let bigRows52 = mkRow52(['序号', '评价内容', '自评得分']);
    for (let i52 = 0; i52 < 21; i52++) bigRows52 += mkRow52([String(i52 + 1), '大表内容' + i52, '5']);
    const big52 = fix52('<w:document><w:body>' + head52 + bigRows52 + '</w:tbl></w:body></w:document>');
    const brows52 = big52.match(/<w:tr>[\s\S]*?<\/w:tr>/g) || [];
    const bigOk52 = brows52.length === 22 && brows52.every(function (r) { return /<w:cantSplit\/>/.test(r); }) &&
      /<w:tblHeader\/>/.test(brows52[0]) && (brows52[0].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (brows52[1].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (brows52[20].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (brows52[10].match(/<w:keepNext\/>/g) || []).length === 0;
    /* 较高表（行数不多但高度超过版心约 1/3）不能再整表同页，否则会顶到下一页留大片空白：
       应允许跨页，只保留表首两行与表尾倒数第二行 keepNext。 */
    let midRows52 = mkRow52(['序号', '评价内容', '自评得分']);
    for (let i52 = 0; i52 < 5; i52++) midRows52 += mkRow52([String(i52 + 1), i52 === 0 ? '长内容'.repeat(30) : '内容' + i52, '5']);
    const midOut52 = fix52('<w:document><w:body>' + head52 + midRows52 + '</w:tbl></w:body></w:document>');
    const midRowsXml52 = midOut52.match(/<w:tr>[\s\S]*?<\/w:tr>/g) || [];
    const midOk52 = midRowsXml52.length === 6 &&
      (midRowsXml52[1].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (midRowsXml52[2].match(/<w:keepNext\/>/g) || []).length === 0 &&
      (midRowsXml52[4].match(/<w:keepNext\/>/g) || []).length === 3 &&
      (midRowsXml52[5].match(/<w:keepNext\/>/g) || []).length === 0;
    const outTpl52 = path.join(PROFILE, 'tableflow-52.docx');
    await eng52.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), [], outTpl52);
    const x52 = await (await JSZip52.loadAsync(fs.readFileSync(outTpl52))).file('word/document.xml').async('string');
    const trs52 = x52.match(/<w:tr(?=[\s>])[^>]*>/g) || [];
    const rowXml52 = x52.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    const cellCount52 = function (r) { return (r.match(/<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g) || []).length; };
    const multiRows52 = rowXml52.filter(function (r) { return cellCount52(r) >= 2; });
    const oneCellBoxRows52 = function (docXml) {
      const tbls = docXml.match(/<w:tbl(?=[\s>])[^>]*>[\s\S]*?<\/w:tbl>/g) || [];
      const out = [];
      tbls.forEach(function (t) {
        const rs = t.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
        if (rs.length === 1 && cellCount52(rs[0]) === 1) out.push(rs[0]);
      });
      return out;
    };
    const boxRows52 = oneCellBoxRows52(x52);
    const multiCants52 = multiRows52.filter(function (r) { return /<w:cantSplit\/>/.test(r); }).length;
    const oneCellCants52 = boxRows52.filter(function (r) { return /<w:cantSplit\/>/.test(r); }).length;
    const tplXml52 = await (await JSZip52.loadAsync(fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'template.docx')))).file('word/document.xml').async('string');
    const tplOneCellCants52 = oneCellBoxRows52(tplXml52).filter(function (r) { return /<w:cantSplit\/>/.test(r); }).length;
    const effPs52 = x52.match(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g) || [];
    const effP52 = effPs52.filter(function (p) { return p.indexOf('二、项目效果图') >= 0 && /<w:pageBreakBefore\/>/.test(p); })[0] || '';
    const effPbb52 = !!effP52;
    /* 手动分页过渡段并入 pageBreakBefore 后，效果图标题的继承段前距要归零，才能和模板一样
       与总平面图同页；同时 7.2.7 照明功率密度表的两级表头都要 tblHeader。 */
    const effBeforeZero52 = !!effP52 && /<w:spacing\b[^>]*\bw:before="0"/.test(effP52);
    const tbls52 = x52.match(/<w:tbl(?=[\s>])[^>]*>[\s\S]*?<\/w:tbl>/g) || [];
    const lightTbl52 = tbls52.filter(function (t) { return t.indexOf('照明功率密度') >= 0 && t.indexOf('实际值') >= 0; })[0] || '';
    const lightRows52 = lightTbl52.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    const lightHdrOk52 = lightRows52.length > 2 && /<w:tblHeader\/>/.test(lightRows52[0]) && /<w:tblHeader\/>/.test(lightRows52[1]);
    const tplOk52 = trs52.length > 300 && multiRows52.length > 300 &&
      multiCants52 === multiRows52.length &&
      boxRows52.length > 0 && oneCellCants52 === tplOneCellCants52 && effPbb52 && effBeforeZero52 && lightHdrOk52;
    report('#52 表格分页正式化：行不拆、表头重复（含多级子表头）、小表同页、较高/大表可跨页且首尾绑定，独立分页空段并给下一段并清继承段前距',
      smallOk52 && subOk52 && midOk52 && bigOk52 && tplOk52, JSON.stringify({ smallOk52, subOk52, midOk52, bigOk52, tplOk52, rows: rows52.length, subRows: subRowsXml52.length, midRows: midRowsXml52.length, brows: brows52.length,
        trs: trs52.length, multiRows: multiRows52.length, multiCants: multiCants52, boxRows: boxRows52.length, boxCants: oneCellCants52, tplBoxCants: tplOneCellCants52, effPbb: effPbb52, effBeforeZero: effBeforeZero52, lightHdrOk: lightHdrOk52 }) );
  } catch (e52) {
    report('#52 表格分页正式化', false, String(e52 && e52.stack || e52));
  }

  /* #53 分节符段落去重分页：Word 中 <w:sectPr> 默认 nextPage 已自带分页，模板同段再带
     <w:br w:type="page"/> / pageBreakBefore 会连续分两次页，表格排满页底时在文末生成
     纯空白页（WPS 会折叠，需按 Word 口径验证）。导出收口须清掉重复分页，同时保留
     sectPr、书签与正文；continuous/nextColumn 分节符的显式分页不能误删。 */
  try {
    const eng53 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip53 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const fix53 = eng53._fixTablePageFlow;
    const synth53 = '<w:document><w:body>' +
      '<w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t>8.2.9</w:t></w:r></w:p>' +
      '<w:p><w:pPr><w:pageBreakBefore/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:pPr>' +
      '<w:r><w:br w:type="page"/></w:r><w:bookmarkStart w:id="80" w:name="_Toc428800985"/></w:p>' +
      '<w:p><w:pPr><w:keepNext/></w:pPr><w:r><w:t>9 提高与创新</w:t></w:r></w:p>' +
      '<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:pPr>' +
      '<w:r><w:br w:type="page"/></w:r></w:p>' +
      '<w:p><w:r><w:t>end</w:t></w:r></w:p></w:body></w:document>';
    const out53 = fix53(synth53);
    const p53 = out53.match(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g) || [];
    const sec53 = p53.filter(function (p) { return /<w:sectPr\b/.test(p); });
    const secNext53 = sec53.filter(function (p) { return !/<w:type\b[^>]*\bw:val="continuous"/.test(p); })[0] || '';
    const secCont53 = sec53.filter(function (p) { return /<w:type\b[^>]*\bw:val="continuous"/.test(p); })[0] || '';
    const synthOk53 = sec53.length === 2 &&
      !!secNext53 && !/<w:br\b[^>]*w:type="page"/.test(secNext53) && !/<w:pageBreakBefore\b/.test(secNext53) &&
      /<w:sectPr>/.test(secNext53) && /_Toc428800985/.test(secNext53) &&
      !!secCont53 && /<w:br\b[^>]*w:type="page"/.test(secCont53) && /<w:sectPr>/.test(secCont53);

    const badSect53 = function (xml) {
      let cnt = 0, at = 0;
      while ((at = xml.indexOf('<w:sectPr', at)) >= 0) {
        const p1 = Math.max(xml.lastIndexOf('<w:p ', at), xml.lastIndexOf('<w:p>', at));
        const p2 = xml.indexOf('</w:p>', at);
        const seg = p1 >= 0 && p2 > at ? xml.slice(p1, p2) : '';
        if (/<w:br\b[^>]*w:type="page"|<w:pageBreakBefore\b/.test(seg)) cnt++;
        at += 8;
      }
      return cnt;
    };
    let gbOk53 = false, indOk53 = false;
    {
      const outGb53 = path.join(PROFILE, 'sectflow-53-gb.docx');
      await eng53.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), [], outGb53);
      const xGb53 = await (await JSZip53.loadAsync(fs.readFileSync(outGb53))).file('word/document.xml').async('string');
      gbOk53 = (xGb53.match(/<w:sectPr\b/g) || []).length > 0 && badSect53(xGb53) === 0;
    }
    {
      const outInd53 = path.join(PROFILE, 'sectflow-53-ind.docx');
      await eng53.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), [], outInd53);
      const xInd53 = await (await JSZip53.loadAsync(fs.readFileSync(outInd53))).file('word/document.xml').async('string');
      indOk53 = (xInd53.match(/<w:sectPr\b/g) || []).length > 0 && badSect53(xInd53) === 0;
    }
    report('#53 分节符段落去重分页：清掉 sectPr 同段重复的分页符/pageBreakBefore，保留书签与连续分节符',
      synthOk53 && gbOk53 && indOk53, JSON.stringify({ synthOk53, gbOk53, indOk53, secs: sec53.length }));
  } catch (e53) {
    report('#53 分节符段落去重分页', false, String(e53 && e53.stack || e53));
  }

  /* #54 页底孤立小标题治理：表格前连续小标题/导语链条一起 keepNext（如
     「2、评价要点」→「空气污染物浓度：」→表前检测结果标题→表格，
     「证明材料」→「建议提交材料及技术要求：」→表格）；不接表格的字段名/小标题
     与其下一段正文绑定（如「住区人均居住用地指标：」→「住宅层数…」）；
     新条文/pageBreakBefore 边界不跨段绑定。 */
  try {
    const eng54 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const fix54 = eng54._fixTablePageFlow;
    const mkP54 = function (t, ppr) {
      return '<w:p><w:pPr>' + (ppr || '') + '</w:pPr><w:r><w:t>' + t + '</w:t></w:r></w:p>';
    };
    const tbl54 = '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>材料名称</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>是否提供</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>附件</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>☑</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
    const pFind54 = function (out, text) {
      const ps = out.match(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g) || [];
      return ps.filter(function (p) { return p.indexOf(text) >= 0; })[0] || '';
    };
    const hasKeep54 = function (p) { return /<w:keepNext\b/.test(p); };
    const out54a = fix54('<w:document><w:body>' +
      mkP54('2、评价要点') + mkP54('空气污染物浓度：') + mkP54('主要功能房间污染物浓度检测结果：') + tbl54 +
      '</w:body></w:document>');
    const chainOk54 = hasKeep54(pFind54(out54a, '2、评价要点')) &&
      hasKeep54(pFind54(out54a, '空气污染物浓度：')) &&
      hasKeep54(pFind54(out54a, '主要功能房间污染物浓度检测结果：'));
    const out54b = fix54('<w:document><w:body>' +
      mkP54('证明材料') + mkP54('建议提交材料及技术要求：') + tbl54 +
      '</w:body></w:document>');
    const proofOk54 = hasKeep54(pFind54(out54b, '证明材料')) &&
      hasKeep54(pFind54(out54b, '建议提交材料及技术要求：'));
    const out54c = fix54('<w:document><w:body>' +
      mkP54('住区人均居住用地指标：') + mkP54('住宅层数：□低层、□多层、□中高层、☑高层') + mkP54('建筑高度：334 m。') +
      '</w:body></w:document>');
    const labelOk54 = hasKeep54(pFind54(out54c, '住区人均居住用地指标：')) &&
      !hasKeep54(pFind54(out54c, '住宅层数：')) && !hasKeep54(pFind54(out54c, '建筑高度：'));
    const out54d = fix54('<w:document><w:body>' +
      mkP54('住区人均居住用地指标：') + mkP54('7.2.2 合理开发利用地下空间。（总分12分）', '<w:pageBreakBefore/>') +
      '</w:body></w:document>');
    const boundaryOk54 = !hasKeep54(pFind54(out54d, '住区人均居住用地指标：'));
    report('#54 页底孤立小标题治理：表格前连续小标题整链 keepNext、字段名绑定下一段、不跨新条文边界',
      chainOk54 && proofOk54 && labelOk54 && boundaryOk54,
      JSON.stringify({ chainOk54, proofOk54, labelOk54, boundaryOk54 }));
  } catch (e54) {
    report('#54 页底孤立小标题治理', false, String(e54 && e54.stack || e54));
  }

  /* #55 第 9 章汇总表「合计（不得超过100分）」：模板该格是 FORMTEXT「输入」占位符，
     meta.loc.chTotal 必须以第 9 章代码 "9" 登记该格索引；否则导出时合计不生成填充项，
     被残留占位清理函数清成空白（第 4~8 章正常、仅第 9 章合计为空）。按第 9 章实际明细/得分
     汇总写入，并与封面表 2 的 QA 口径一致。 */
  try {
    const eng55 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip55 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl55 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const r55 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var qs = { '9.2.1': '30', '9.2.2': '30', '9.2.3': '20', '9.2.4': '5', '9.2.5': '10' };
      Object.keys(qs).forEach(function (id) {
        var s = window.__gbSt(id); s.q = qs[id]; s.ql = 'q';
      });
      return { loc: (window.GB_DATA.meta.loc.chTotal || {})['9'], fills: window.__gbFills() };
    })()`);
    const out55 = path.join(PROFILE, 'ch9-summary-total-55.docx');
    const res55 = await eng55.fillTemplate(tpl55, r55.fills || [], out55);
    const xml55 = await (await JSZip55.loadAsync(fs.readFileSync(out55))).file('word/document.xml').async('string');
    const cells55 = eng55.indexCells(xml55);
    const cellText55 = function (n) {
      if (n == null || !cells55[n]) return null;
      return xml55.slice(cells55[n][0], cells55[n][1]).replace(/<w:tab\b[^>]*\/>/g, '')
        .replace(/<w:br\b[^>]*\/>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, '').replace(/\u3000/g, '').trim();
    };
    const fill55 = (r55.fills || []).filter(function (f) { return f.l === r55.loc; })[0] || {};
    const txt55 = cellText55(r55.loc);
    const ok55 = r55.loc === 9082 && String(fill55.v) === '95' && txt55 === '95' &&
      res55.conflicts.length === 0 && !/<w:instrText\b[^>]*>\s*FORMTEXT/i.test((xml55.match(/<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g) || []).filter(function (tc) {
        return tc.indexOf('合计') >= 0 && tc.indexOf('不得超过') >= 0;
      }).join(''));
    report('#55 第 9 章汇总表合计写入：meta.loc.chTotal 登记 "9" 后，导出第 9 章合计格按明细合计写 95，不再是空白',
      ok55, JSON.stringify({ loc: r55.loc, fill: fill55, cellText: txt55, conflicts: res55.conflicts.length }));
  } catch (e55) {
    report('#55 第 9 章汇总表合计写入', false, String(e55 && e55.stack || e55));
  }

  /* #56 控制项「达标自评」导出为 Word/WPS 原生复选框内容控件（w14:checkbox）：
     - 45 条控制项各 2 个方框，已勾/未勾都用 MS Gothic ☑/☐（同字号同方框大小），
       标签与字形均沿用模板控件 run 的加粗 12pt rPr、pPr 行距 288 auto；
     - 点击方框切换后回导按 w14:checked 读取三态（达标/不达标/待确认），旧的静态文字报告仍兼容；
     - 导出的报告再当自定义模板重新导出时，复选框行不能被漏认成普通空段导致重复/丢失。 */
  try {
    const eng56 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip56 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const vm56 = require('vm');
    const tpl56 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const r56 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var s1 = window.__gbSt('4.1.1'); s1.v = 'y';
      var s2 = window.__gbSt('4.1.2'); s2.v = 'n';
      var s3 = window.__gbSt('4.1.3'); s3.v = '';
      return { fills: window.__gbFills() };
    })()`);
    const out56 = path.join(PROFILE, 'dabiao-checkbox-cc-56.docx');
    const res56 = await eng56.fillTemplate(tpl56, (r56 && r56.fills) || [], out56);
    const xml56 = await (await JSZip56.loadAsync(fs.readFileSync(out56))).file('word/document.xml').async('string');
    const ver56 = await eng56.verifyDocx(fs.readFileSync(out56));
    const ps56 = xml56.match(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w14:checkbox\b(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g) || [];
    const states56 = function (p) {
      return (p.match(/<w14:checked\b[^>]*\bw14:val="([^"]*)"/g) || []).map(function (s) {
        return (/w14:val="([^"]*)"/.exec(s) || [])[1] || '';
      }).join(',');
    };
    const pY56 = ps56.filter(function (p) { return states56(p) === '1,0'; });
    const pN56 = ps56.filter(function (p) { return states56(p) === '0,1'; });
    const pU56 = ps56.filter(function (p) { return states56(p) === '0,0'; });
    const fmtOk56 = ps56.every(function (p) {
      return /<w:pPr>[\s\S]*?<w:spacing w:line="288" w:lineRule="auto"\/>[\s\S]*?<\/w:pPr>/.test(p) &&
        /<w:rPr><w:rFonts w:ascii="MS Gothic"[^>]*\/><w:b\/>[\s\S]*?<w:sz w:val="24"\/>/.test(p) &&
        /<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<w:b\/>(?:(?!<\/w:rPr>)[\s\S])*<w:sz w:val="24"\/>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr><w:t xml:space="preserve"> 达标　<\/w:t>/.test(p) &&
        (p.match(/w14:checkedState w14:val="2611" w14:font="MS Gothic"/g) || []).length === 2 &&
        (p.match(/w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/g) || []).length === 2;
    });
    const ids56 = (xml56.match(/<w:sdt><w:sdtPr>[\s\S]*?<w:id w:val="(\d+)"\/><w14:checkbox>/g) || []).map(function (s) {
      return (/<w:id w:val="(\d+)"\/>/.exec(s) || [])[1] || '';
    });
    const sb56 = { window: {} }; sb56.window = sb56; vm56.createContext(sb56);
    run50378DataInContext(sb56);
    vm56.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sb56);
    const D56 = sb56.GB_DATA, BY56 = {};
    D56.clauses.forEach(function (c) { BY56[c.id] = c; });
    const CS56 = D56.clauses.filter(function (c) { return ['4.1.1', '4.1.2', '4.1.3'].indexOf(c.id) >= 0; });
    const ctx56 = { D: D56, CS: CS56, BY: BY56, stTables: function () { return []; } };
    const parsed56 = sb56.GBReportIO.parseDocxReport(xml56, ctx56, {});
    const c56 = parsed56.c || {};
    const parsedOk56 = !!(c56['4.1.1'] && c56['4.1.1'].v === 'y' &&
      c56['4.1.2'] && c56['4.1.2'].v === 'n' &&
      c56['4.1.3'] && c56['4.1.3'].v === '');
    /* 模拟用户在 Word/WPS 里点击 4.1.1「不达标」方框：checked 状态切换后回导应为 n；
       即使只改 w14:checked、没刷新缓存字形，也按内容控件状态读取 */
    let tgState56 = pY56[0] || '', gi56 = 0;
    const tgOnlyChecked56 = tgState56.replace(/<w14:checked\b([^>]*?)w14:val="[01]"\/>/g, function (all) {
      gi56++;
      return '<w14:checked w14:val="' + (gi56 === 1 ? '0' : '1') + '"/>';
    });
    const parsedToggle56 = sb56.GBReportIO.parseDocxReport(xml56.replace(tgState56, tgOnlyChecked56), ctx56, {});
    const toggleOk56 = !!((parsedToggle56.c || {})['4.1.1'] && parsedToggle56.c['4.1.1'].v === 'n' &&
      parsedToggle56.c['4.1.2'] && parsedToggle56.c['4.1.2'].v === 'n');
    /* 旧版静态文字报告（☐ 达标　☑ 不达标）回导仍按 n */
    const legacyP56 = '<w:p><w:r><w:t>☐ 达标　☑ 不达标</w:t></w:r></w:p>';
    const parsedLegacy56 = sb56.GBReportIO.parseDocxReport(xml56.replace(tgState56 || '__none__', legacyP56), ctx56, {});
    const legacyOk56 = !!((parsedLegacy56.c || {})['4.1.1'] && parsedLegacy56.c['4.1.1'].v === 'n');
    /* 同一控制项“达标”“不达标”两个方框同时勾选：不能因达标排在前面被判成达标，统一按待确认并标记冲突。
       覆盖新版 w14:checkbox 双勾（即使字形未刷新）、旧版静态文字双勾（两种顺序）、PDF 文字层双勾。 */
    let giBoth56 = 0;
    const tgBoth56 = tgState56.replace(/<w14:checked\b([^>]*?)w14:val="[01]"\/>/g, function (all) {
      giBoth56++;
      return '<w14:checked w14:val="1"/>';
    });
    const parsedBoth56 = sb56.GBReportIO.parseDocxReport(xml56.replace(tgState56, tgBoth56), ctx56, {});
    const bothOk56 = !!((parsedBoth56.c || {})['4.1.1'] && parsedBoth56.c['4.1.1'].v === '' &&
      parsedBoth56.c['4.1.1'].vc === true && parsedBoth56.c['4.1.2'] && parsedBoth56.c['4.1.2'].v === 'n');
    const sumBoth56 = sb56.GBReportIO.importSummary(parsedBoth56, true, { BY: BY56 });
    const sumBothOk56 = !!(sumBoth56 && sumBoth56.ctlY === 0 && sumBoth56.ctlN === 1 &&
      JSON.stringify(sumBoth56.ctlConflicts) === JSON.stringify(['4.1.1']) && sumBoth56.hasContent === true);
    const legacyBoth56 = '<w:p><w:r><w:t>☑ 达标　☑ 不达标</w:t></w:r></w:p>';
    const parsedLegacyBoth56 = sb56.GBReportIO.parseDocxReport(xml56.replace(tgState56 || '__none__', legacyBoth56), ctx56, {});
    const legacyBothRev56 = '<w:p><w:r><w:t>☑ 不达标　☑ 达标</w:t></w:r></w:p>';
    const parsedLegacyBothRev56 = sb56.GBReportIO.parseDocxReport(xml56.replace(tgState56 || '__none__', legacyBothRev56), ctx56, {});
    const legacyBothOk56 = !!((parsedLegacyBoth56.c || {})['4.1.1'] && parsedLegacyBoth56.c['4.1.1'].v === '' &&
      parsedLegacyBoth56.c['4.1.1'].vc === true &&
      parsedLegacyBothRev56.c && parsedLegacyBothRev56.c['4.1.1'] && parsedLegacyBothRev56.c['4.1.1'].v === '' &&
      parsedLegacyBothRev56.c['4.1.1'].vc === true);
    const pdfBoth56 = sb56.GBReportIO.parsePdfReport('4.1.1 控制项一\n√达标 √不达标\n4.1.2 控制项二\n□达标 √不达标', { CS: CS56, BY: BY56 });
    const pdfBothGot56 = (pdfBoth56.c || {})['4.1.1'] || {};
    const pdfBothOk56 = !!(pdfBothGot56.v === '' && pdfBothGot56.vc === true && ((pdfBoth56.c || {})['4.1.2'] || {}).v === 'n');
    /* 把导出报告当自定义模板重新导出：复选框行必须被正确识别并原位替换，不能重复或变成普通文字 */
    const sub56 = ((r56 && r56.fills) || []).filter(function (f) {
      return f.t === 'paraCtl' && ['4.1.1', '4.1.2', '4.1.3'].indexOf(f.scope) >= 0;
    });
    const out56b = path.join(PROFILE, 'dabiao-checkbox-cc-reexport-56.docx');
    const res56b = await eng56.fillTemplate(out56, sub56, out56b);
    const xml56b = await (await JSZip56.loadAsync(fs.readFileSync(out56b))).file('word/document.xml').async('string');
    const ps56b = xml56b.match(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w14:checkbox\b(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g) || [];
    const ver56b = await eng56.verifyDocx(fs.readFileSync(out56b));
    const parsed56b = sb56.GBReportIO.parseDocxReport(xml56b, ctx56, {});
    const cb56 = parsed56b.c || {};
    const reexportOk56 = !!(ps56b.length === 45 && ver56b.ok && res56b.conflicts.length === 0 &&
      ps56b.filter(function (p) { return states56(p) === '1,0'; }).length === 1 &&
      ps56b.filter(function (p) { return states56(p) === '0,1'; }).length === 1 &&
      cb56['4.1.1'] && cb56['4.1.1'].v === 'y' && cb56['4.1.2'] && cb56['4.1.2'].v === 'n');
    report('#56 控制项达标自评改为原生复选框内容控件（☑/☐同尺寸可点击、模板加粗12pt/行距288不变、点击切换可回导、旧静态报告兼容、双勾按待确认并提示冲突、当模板再导出不重复）',
      !!(ps56.length === 45 && pY56.length === 1 && pN56.length === 1 && pU56.length === 43 &&
        fmtOk56 && ids56.length === 90 && new Set(ids56).size === 90 &&
        (xml56.match(/<w14:checkbox>/g) || []).length === 90 && !/<w:control\b/.test(xml56) &&
        ver56.ok && res56.conflicts.length === 0 && parsedOk56 && toggleOk56 && legacyOk56 && reexportOk56 &&
        bothOk56 && sumBothOk56 && legacyBothOk56 && pdfBothOk56),
      JSON.stringify({ ctlParas: ps56.length, y: pY56.length, n: pN56.length, u: pU56.length, fmtOk56: fmtOk56,
        ids: ids56.length, uniq: new Set(ids56).size, ver56: ver56.ok, conflicts: res56.conflicts.length,
        skipped: res56.skipped, parsedOk56: parsedOk56, toggleOk56: toggleOk56, legacyOk56: legacyOk56,
        bothOk56: bothOk56, sumBothOk56: sumBothOk56, legacyBothOk56: legacyBothOk56, pdfBothOk56: pdfBothOk56,
        reexport: { paras: ps56b.length, ok: reexportOk56, ver: ver56b.ok, conflicts: res56b.conflicts.length } }));
  } catch (e56) {
    report('#56 控制项达标自评原生复选框内容控件', false, String(e56 && e56.stack || e56));
  }

  /* #56b 控制项“达标/不达标”同时勾选的冲突导入：预览提示冲突条文，完整导入与 PDF 部分合并都落到待确认 */
  try {
    const conflict56b = await run(`(function(){
      var T = window.__gbTest, out = {};
      function byMap(){ var by = {}; window.GB_DATA.clauses.forEach(function (c) { by[c.id] = c; }); return by; }
      T.docNew();
      T.rvSetProj({ name: '冲突导入测试' });
      window.__gbSt('4.1.1').v = 'y';
      var bad = { valid: true, project: { name: '冲突导入测试' }, c: {
        '4.1.1': { v: '', vc: true, ev: {}, s: [], att: [] }
      }, tech: {}, scene: {} };
      var sumW = window.GBReportIO.importSummary(bad, true, { BY: byMap() });
      out.sumW = { clauses: sumW.clauses, ctlY: sumW.ctlY, ctlN: sumW.ctlN, ctlConflicts: sumW.ctlConflicts, hasContent: sumW.hasContent };
      T.openImportPreview(bad, true, '双勾选冲突.docx');
      var body = (document.getElementById('ipvBody') || {}).textContent || '';
      out.preview = { warn: /控制项冲突提醒/.test(body), id: /4\\.1\\.1/.test(body), count: /冲突待确认 1 条/.test(body) };
      var cancel = document.getElementById('ipvCancel'); if (cancel) cancel.click();
      var ret = window.__gbApplyImported(bad, true, { silent: false });
      out.full = { v: window.__gbSt('4.1.1').v, ret: ret && ret.ctlConflict, toast: (document.getElementById('toast') || {}).textContent || '' };
      T.docNew();
      T.rvSetProj({ name: 'PDF冲突合并测试' });
      window.__gbSt('4.1.1').v = 'y';
      var pdfBad = window.__gbParsePdf('4.1.1 控制项一\\n√达标 √不达标');
      var sumP = window.GBReportIO.importSummary(pdfBad, false, { BY: byMap() });
      out.sumP = { clauses: sumP.clauses, ctlConflicts: sumP.ctlConflicts, hasContent: sumP.hasContent };
      T.openImportPreview(pdfBad, false, '双勾选冲突.pdf');
      var pbody = (document.getElementById('ipvBody') || {}).textContent || '';
      out.pdfPreview = { warn: /控制项冲突提醒/.test(pbody), count: /冲突待确认 1 条/.test(pbody) };
      var c2 = document.getElementById('ipvCancel'); if (c2) c2.click();
      var retP = window.__gbApplyImported(pdfBad, false, { silent: true });
      out.pdf = { v: window.__gbSt('4.1.1').v, ret: retP && retP.ctlConflict };
      return out;
    })()`);
    const c56b = conflict56b || {};
    const ok56b = !!(c56b.sumW && c56b.sumW.hasContent === true && c56b.sumW.clauses === 1 &&
      c56b.sumW.ctlY === 0 && JSON.stringify(c56b.sumW.ctlConflicts) === JSON.stringify(['4.1.1']) &&
      c56b.preview && c56b.preview.warn && c56b.preview.id && c56b.preview.count &&
      c56b.full && c56b.full.v === '' && c56b.full.ret === 1 && /冲突待确认 1 条/.test(c56b.full.toast || '') &&
      c56b.sumP && c56b.sumP.hasContent === true && JSON.stringify(c56b.sumP.ctlConflicts) === JSON.stringify(['4.1.1']) &&
      c56b.pdfPreview && c56b.pdfPreview.warn && c56b.pdfPreview.count &&
      c56b.pdf && c56b.pdf.v === '' && c56b.pdf.ret === 1);
    report('#56b 控制项达标/不达标同时勾选：导入预览提示冲突、完整导入和 PDF 部分合并均按待确认处理并计数', ok56b, JSON.stringify(c56b));
  } catch (e56b) {
    report('#56b 控制项双勾选冲突导入回归', false, String(e56b && e56b.stack || e56b));
  }

  /* #57 用户「增加一行」克隆出的新增行：模板占位行里的旧 FORMTEXT 窗体域/下划线必须清掉，
     空值行不能留下短下划线；7.1.6 多选项新增行要沿用模板原有分段逐项换行，不能挤成一段。 */
  try {
    const eng57 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip57 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl57 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const rowOps57 = [
      { t: 'rowDup', l: 1320, rows: [['教室A', '/', '0.00063', '0.00045', '0.1', '/', '未超标']],
        alls: [[false, false, false, false, false, false, false]], tag: 'row_5_1_1_2_b5' },
      { t: 'rowDup', l: 1488, rows: [[null, '', '', '', '']],
        alls: [[false, false, false, false, false]], tag: 'row_5_1_4_2_b4' },
      { t: 'rowDup', l: 1630, rows: [['网络中心、安防控制室', '500', '500', '19', '19', '0.6', '0.6', '80', '80']],
        alls: [[false, false, false, false, false, false, false, false, false]], tag: 'row_5_1_5_1_b8' },
      { t: 'rowDup', l: 1752, rows: [['食堂', '0.9', '26', '26', '/', '/', '60', '60', '/', '/', '25', '25']],
        alls: [[false, false, false, false, false, false, false, false, false, false, false, false]], tag: 'row_5_1_6_3_b6' },
      { t: 'rowDup', l: 2676, rows: [[null, '2', '980.47', '986.56', '99.4%']],
        alls: [[false, false, false, false, false]], tag: 'row_5_2_8_1_b3' },
      { t: 'rowDup', l: 3708, rows: [['公交首末站', '329', 'B953路', '已建']],
        alls: [[false, false, false, false]], tag: 'row_6_2_1_6_b1' },
      { t: 'rowDup', l: 5035, rows: [[null, '货梯 1-HT1～1-HT2', '2',
        '☑采取变频调速拖动方式□采取能量再生回馈技术',
        '☑电梯并联或群控控制□扶梯感应启停□轿厢无人自动关灯技术□驱动器休眠技术□群控楼宇智能管理技术']],
        alls: [[false, false, false, true, true]], tag: 'row_7_1_6_2_b1' },
      { t: 'rowDup', l: 6469, rows: [[null, '餐厅', '200', '200', '4.00', '6.0']],
        alls: [[false, false, false, false, false, false]], tag: 'row_7_2_7_6_b4' }
    ];
    const out57 = path.join(PROFILE, 'rowdup-format-57.docx');
    const res57 = await eng57.fillTemplate(tpl57, rowOps57, out57);
    const xml57 = await (await JSZip57.loadAsync(fs.readFileSync(out57))).file('word/document.xml').async('string');
    const trs57 = xml57.match(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g) || [];
    const ins57 = trs57.filter(function (r) { return /_gb_row_/.test(r); });
    const insFT57 = ins57.reduce(function (n, r) { return n + (r.match(/FORMTEXT/g) || []).length; }, 0);
    const insU57 = ins57.reduce(function (n, r) { return n + (r.match(/<w:u\b/g) || []).length; }, 0);
    const insCtl57 = ins57.reduce(function (n, r) { return n + (r.match(/<w:control\b/g) || []).length; }, 0);
    const cellTxt57 = function (seg) {
      return (seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (t) {
        return t.replace(/<[^>]+>/g, '');
      }).join('');
    };
    const blankRow57 = ins57.filter(function (r) { return r.indexOf('row_5_1_4_2_b4') >= 0; })[0] || '';
    const blankCells57 = (blankRow57.match(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g) || []).slice(1);
    const blankClean57 = blankCells57.length === 4 && blankCells57.every(function (c) {
      return !cellTxt57(c).replace(/[\s\u3000]/g, '') && !/<w:u\b/.test(c);
    });
    const row716_57 = ins57.filter(function (r) { return r.indexOf('row_7_1_6_2_b1') >= 0; })[0] || '';
    const tcs716_57 = row716_57.match(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g) || [];
    const paras716_57 = tcs716_57.slice(3, 5).map(function (c) {
      return (c.match(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g) || []).map(function (p) {
        return cellTxt57(p).trim();
      });
    });
    const opt57Ok = paras716_57.length === 2 &&
      paras716_57[0].join('|') === '☑采取变频调速拖动方式|□采取能量再生回馈技术' &&
      paras716_57[1].join('|') === '☑电梯并联或群控控制|□扶梯感应启停|□轿厢无人自动关灯技术|□驱动器休眠技术|□群控楼宇智能管理技术';
    const val57Ok = cellTxt57(ins57.filter(function (r) { return r.indexOf('row_5_1_1_2_b5') >= 0; })[0] || '')
      .indexOf('教室A') >= 0;
    /* 模板里没有任何数据映射的纯占位格（如 7.2.1 合计行空占位）清空后也不能留下
       旧 FORMTEXT 域或下划线；带前缀标签的混合输入格不在此列。 */
    const tcs57 = xml57.match(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g) || [];
    const emptyFtCells57 = tcs57.filter(function (c) {
      return /FORMTEXT/.test(c) && !cellTxt57(c).replace(/[\s\u3000]/g, '');
    }).length;
    const ver57 = await eng57.verifyDocx(fs.readFileSync(out57));
    const ok57 = ins57.length === 8 && insFT57 === 0 && insU57 === 0 && insCtl57 === 0 &&
      blankClean57 && opt57Ok && val57Ok && emptyFtCells57 === 0 &&
      res57.conflicts.length === 0 && ver57.ok;
    report('#57 新增行导出清理旧 FORMTEXT/下划线、空行无短下划线、7.1.6 多选项沿用模板逐项分段（全量 8 条同类模板）',
      ok57, JSON.stringify({ rows: ins57.length, insFT57: insFT57, insU57: insU57, insCtl57: insCtl57,
        blankClean57: blankClean57, opt57Ok: opt57Ok, paras716_57: paras716_57, val57Ok: val57Ok,
        emptyFtCells57: emptyFtCells57, conflicts: res57.conflicts.length, verify: ver57.ok }));
  } catch (e57) {
    report('#57 新增行导出格式清理', false, String(e57 && e57.stack || e57));
  }

  /* #58 封面字段行距保持模板 1.5 倍（w:line=288）：同一格里的建设单位 1 行 + 参与单位 2 家
     共 3 行，不等于“3 家参与单位”，不得误触发行距收紧；协会署名行继续用页面固定框架钉在模板位置。 */
  try {
    const eng58 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip58 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl58 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const locs58 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      return (window.GB_DATA.meta.loc.cover || []).map(function (f) {
        return { key: f.key, loc: f.loc, ph: f.ph, k: f.k || 0 };
      });
    })()`);
    const byKey58 = {};
    (locs58 || []).forEach(function (f) { byKey58[f.key] = f; });
    const vals58 = {
      name: '万丈坡片区（暂定名）幼儿园及托育机构建设工程',
      builder: '深圳市光明区建筑工务署',
      partner: '中国建筑标准设计研究院有限公司\n深圳机械院建筑设计有限公司'
    };
    const fills58 = ['name', 'builder', 'partner'].map(function (k) {
      const f = byKey58[k] || {};
      return {
        t: 'text', l: f.loc, v: vals58[k], ph: f.ph, k: f.k || 0,
        hanging: (k === 'builder' || k === 'partner') ? 1960 : 0
      };
    });
    const out58 = path.join(PROFILE, 'cover-spacing-58.docx');
    const res58 = await eng58.fillTemplate(tpl58, fills58, out58);
    const xml58 = await (await JSZip58.loadAsync(fs.readFileSync(out58))).file('word/document.xml').async('string');
    const tbls58 = xml58.match(/<w:tbl(?=[\s>])[\s\S]*?<\/w:tbl>/g) || [];
    const coverTbl58 = tbls58.filter(function (t) {
      const tx = (t.match(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g) || []).map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
      return tx.indexOf('项目名称') >= 0 && tx.indexOf('参与单位名称') >= 0;
    })[0] || '';
    const lineOk58 = /w:line="288"/.test(coverTbl58) && !/w:line="240"/.test(coverTbl58) &&
      !/<w:snapToGrid\b/.test(coverTbl58);
    const paras58 = xml58.split(/<\/w:p>/).map(function (p) { return p + '</w:p>'; });
    const assoc58 = paras58.filter(function (p) { return p.indexOf('绿色建筑协会') >= 0 && p.indexOf('编制') >= 0; })[0] || '';
    const frame58 = (assoc58.match(/<w:framePr\b[^>]*\/>/) || [''])[0];
    const pinOk58 = /w:vAnchor="page"/.test(frame58) && /w:y="14380"/.test(frame58) &&
      /w:xAlign="center"/.test(frame58);
    const ver58 = await eng58.verifyDocx(fs.readFileSync(out58));
    const ok58 = !!coverTbl58 && lineOk58 && pinOk58 && res58.conflicts.length === 0 && ver58.ok;
    report('#58 封面行距保持模板 w:line=288（建设单位1行+参与单位2家不误判为3家而收紧），协会署名行固定框架位置不变',
      ok58, JSON.stringify({ lineOk58: lineOk58, pinOk58: pinOk58, frame58: frame58,
        conflicts: res58.conflicts.length, verify: ver58.ok }));
  } catch (e58) {
    report('#58 封面行距与协会署名固定位置', false, String(e58 && e58.stack || e58));
  }

  /* #59 封面项目名称过长时按括号/语义边界换行，不把“机构”拆到两行；续行用 5 个全角字
     （“项目名称：”宽 70pt = 1400 twips）悬挂缩进对齐首字；超过两行时继续循环折成三行及以上，
     不让 Word 对最后一段再硬折；回导时去掉导出软换行还原原名。 */
  try {
    const name59 = '万丈坡片区（暂定名）幼儿园及托育机构建设工程';
    const expectName59 = '万丈坡片区（暂定名）\n幼儿园及托育机构建设工程';
    const longName59 = '某市某区某街道某片区（暂定名）幼儿园及托育机构建设工程配套道路给排水管线迁改工程总承包';
    const expectLong59 = '某市某区某街道某片区（暂定名）\n幼儿园及托育机构建设工程配套道路\n给排水管线迁改工程总承包';
    const f59 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      T.rvSetProj({ name: '万丈坡片区（暂定名）幼儿园及托育机构建设工程' });
      var lc = (window.GB_DATA.meta.loc.cover || []).filter(function (f) { return f.key === 'name'; })[0] || {};
      var f = window.__gbFills().filter(function (x) { return x.t === 'text' && x.l === lc.loc; })[0] || {};
      T.rvSetProj({ name: ${JSON.stringify(longName59)} });
      var lf = window.__gbFills().filter(function (x) { return x.t === 'text' && x.l === lc.loc; })[0] || {};
      T.rvSetProj({ name: '短项目名称' });
      var shortF = window.__gbFills().filter(function (x) { return x.t === 'text' && x.l === lc.loc; })[0] || {};
      return { loc: lc.loc, ph: lc.ph || null, k: lc.k || 0, v: f.v, hanging: f.hanging,
        longV: lf.v, longHanging: lf.hanging, shortV: shortF.v };
    })()`);
    const eng59 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip59 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl59 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out59 = path.join(PROFILE, 'cover-name-wrap-59.docx');
    const res59 = await eng59.fillTemplate(tpl59, [{
      t: 'text', l: f59.loc, v: f59.v, ph: f59.ph, k: f59.k, hanging: f59.hanging
    }], out59);
    const xml59 = await (await JSZip59.loadAsync(fs.readFileSync(out59))).file('word/document.xml').async('string');
    const tbls59 = xml59.match(/<w:tbl(?=[\s>])[\s\S]*?<\/w:tbl>/g) || [];
    const coverTbl59 = tbls59.filter(function (t) {
      const tx = (t.match(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g) || []).map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
      return tx.indexOf('项目名称') >= 0 && tx.indexOf('参与单位名称') >= 0;
    })[0] || '';
    const namePara59 = (coverTbl59.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [])
      .filter(function (p) { return p.indexOf('项目名称') >= 0; })[0] || '';
    const nameTxt59 = namePara59.replace(/<w:br\b[^>]*\/?>/g, '\n')
      .replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g, '$1').replace(/<[^>]+>/g, '')
      .replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
    const indOk59 = /<w:ind\b[^>]*w:left="1400"[^>]*w:hanging="1400"/.test(namePara59);
    const brOk59 = nameTxt59 === '项目名称：' + expectName59;
    const vm59 = require('vm');
    const sb59 = { window: {} }; sb59.window = sb59; vm59.createContext(sb59);
    run50378DataInContext(sb59);
    vm59.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8'), sb59);
    const D59 = sb59.GB_DATA, BY59 = {};
    D59.clauses.forEach(function (c) { BY59[c.id] = c; });
    const parsed59 = sb59.GBReportIO.parseDocxReport(xml59, {
      D: D59, CS: D59.clauses, BY: BY59, stTables: function () { return []; }
    }, {});
    /* 超过两行的超长项目名（43 个全角字）应循环折成 3 行，且每行宽度不超过首行 17 / 续行 16，
       不能只插一个软换行把后半段再交给 Word 硬折 */
    const out59b = path.join(PROFILE, 'cover-name-wrap-59b.docx');
    const res59b = await eng59.fillTemplate(tpl59, [{
      t: 'text', l: f59.loc, v: f59.longV, ph: f59.ph, k: f59.k, hanging: f59.longHanging
    }], out59b);
    const xml59b = await (await JSZip59.loadAsync(fs.readFileSync(out59b))).file('word/document.xml').async('string');
    const tbls59b = xml59b.match(/<w:tbl(?=[\s>])[\s\S]*?<\/w:tbl>/g) || [];
    const coverTbl59b = tbls59b.filter(function (t) {
      const tx = (t.match(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g) || []).map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
      return tx.indexOf('项目名称') >= 0 && tx.indexOf('参与单位名称') >= 0;
    })[0] || '';
    const namePara59b = (coverTbl59b.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [])
      .filter(function (p) { return p.indexOf('项目名称') >= 0; })[0] || '';
    const nameTxt59b = namePara59b.replace(/<w:br\b[^>]*\/?>/g, '\n')
      .replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g, '$1').replace(/<[^>]+>/g, '')
      .replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
    const parsed59b = sb59.GBReportIO.parseDocxReport(xml59b, {
      D: D59, CS: D59.clauses, BY: BY59, stTables: function () { return []; }
    }, {});
    const widthOf59 = function (s) {
      let u = 0;
      for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); u += c >= 128 ? 1 : (s.charAt(i) === ' ' ? 0.3 : 0.55); }
      return u;
    };
    const lines59 = String(f59.longV || '').split('\n');
    const widths59 = lines59.map(widthOf59);
    const longOk59 = lines59.length === 3 && lines59.join('') === longName59 &&
      lines59[0].indexOf('暂定名') >= 0 && lines59[0].charAt(lines59[0].length - 1) === '）' &&
      widths59[0] <= 17 + 1e-9 && widths59[1] <= 16 + 1e-9 && widths59[2] <= 16 + 1e-9 &&
      nameTxt59b === '项目名称：' + expectLong59 &&
      parsed59b.project && parsed59b.project.name === longName59 && res59b.conflicts.length === 0;
    const ok59 = f59.v === expectName59 && f59.hanging === 1400 && f59.shortV === '短项目名称' &&
      indOk59 && brOk59 && parsed59.project && parsed59.project.name === name59 &&
      res59.conflicts.length === 0 && longOk59;
    report('#59 封面长项目名称循环折行（不拆词、括号后换行）+ 第二行悬挂缩进 1400 twips，3 行超长名回导还原原名',
      ok59, JSON.stringify({ v: f59.v, hanging: f59.hanging, shortV: f59.shortV,
        indOk59: indOk59, brOk59: brOk59, nameTxt59: nameTxt59,
        parsedName: parsed59.project && parsed59.project.name, conflicts: res59.conflicts.length,
        longV: f59.longV, widths59: widths59, nameTxt59b: nameTxt59b,
        parsedName59b: parsed59b.project && parsed59b.project.name, conflicts59b: res59b.conflicts.length }));
  } catch (e59) {
    report('#59 封面长项目名称不拆词与悬挂缩进', false, String(e59 && e59.stack || e59));
  }

  /* #60 单行单格内容框允许跨页：模板未给 1×1 评价要点/实际提交材料框加 cantSplit，
     导出不能强加，否则超长内容框整体被推到下一页、前页只剩“1 评价要点：”标题；
     多行表格仍逐行 cantSplit（行不拆），模板显式 cantSplit 的 1×1 行保持原状。 */
  try {
    const eng60 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip60 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const fix60 = eng60._fixTablePageFlow;
    const longTxt60 = '评价要点内容。'.repeat(400);
    const mkBox60 = function (txt, trPr) {
      return '<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="9600"/></w:tblGrid>' +
        '<w:tr>' + (trPr || '') + '<w:tc><w:tcPr><w:tcW w:w="9600" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>' + txt + '</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
    };
    const multiTbl60 = '<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4800"/><w:gridCol w:w="4800"/></w:tblGrid>' +
      '<w:tr><w:tc><w:tcPr><w:tcW w:w="4800" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>材料名称</w:t></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="4800" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>是否提供</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:tcPr><w:tcW w:w="4800" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>材料一</w:t></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="4800" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>☑</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
    const out60 = fix60('<w:document><w:body>' +
      '<w:p><w:pPr><w:pStyle w:val="61"/></w:pPr><w:r><w:t>1 评价要点：</w:t></w:r></w:p>' +
      mkBox60(longTxt60, '<w:trPr><w:trHeight w:val="13900"/></w:trPr>') +
      multiTbl60 +
      mkBox60('模板显式锁定内容框', '<w:trPr><w:cantSplit/></w:trPr>') +
      '</w:body></w:document>');
    const rows60 = out60.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    const box60 = rows60.filter(function (r) { return r.indexOf('评价要点内容') >= 0; })[0] || '';
    const multi60 = rows60.filter(function (r) { return r.indexOf('材料名称') >= 0; })[0] || '';
    const locked60 = rows60.filter(function (r) { return r.indexOf('模板显式锁定内容框') >= 0; })[0] || '';
    const head60 = (out60.match(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g) || []).filter(function (p) { return p.indexOf('1 评价要点：') >= 0; })[0] || '';
    const synthOk60 = !!box60 && !/<w:cantSplit\b/.test(box60) && /<w:keepNext\b/.test(head60) &&
      !!multi60 && /<w:cantSplit\/>/.test(multi60) &&
      !!locked60 && /<w:cantSplit\/>/.test(locked60);

    const out60ind = path.join(PROFILE, 'onecell-flow-60-ind.docx');
    await eng60.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), [], out60ind);
    const x60ind = await (await JSZip60.loadAsync(fs.readFileSync(out60ind))).file('word/document.xml').async('string');
    const rows60ind = x60ind.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
    const cc60 = function (r) { return (r.match(/<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g) || []).length; };
    const one60 = rows60ind.filter(function (r) { return cc60(r) === 1; });
    const multi60ind = rows60ind.filter(function (r) { return cc60(r) >= 2; });
    const indOk60 = one60.length >= 200 && one60.every(function (r) { return !/<w:cantSplit\b/.test(r); }) &&
      multi60ind.length > 300 && multi60ind.every(function (r) { return /<w:cantSplit\/>/.test(r); });
    report('#60 单行单格内容框允许跨页：超长评价框不强加 cantSplit、标题与框首同页；多行表仍行不拆，模板显式设置保留',
      synthOk60 && indOk60, JSON.stringify({ synthOk60, indOk60, one: one60.length, oneCant: one60.filter(function (r) { return /<w:cantSplit\b/.test(r); }).length,
        multi: multi60ind.length, multiCant: multi60ind.filter(function (r) { return /<w:cantSplit\/>/.test(r); }).length }));
  } catch (e60) {
    report('#60 单行单格内容框允许跨页', false, String(e60 && e60.stack || e60));
  }

};
