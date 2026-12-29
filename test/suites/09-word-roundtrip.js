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
    const vm = require('vm');
    const atomic = require('../../desktop/atomic-write.js').writeFileAtomicSync;
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const aStart = mainSrc.indexOf('const AUTOSAVE_MAX');
    const aEnd = mainSrc.indexOf('/* ===== 多窗口');
    const snippet = mainSrc.slice(aStart, aEnd);
    async function makeAutosaveHarness() {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-autosave-tx-'));
      const handlers = {};
      const prod = { failOp: null, failWriteMatch: '' };
      const fsP = {};
      ['existsSync', 'statSync', 'readFileSync', 'mkdirSync', 'copyFileSync', 'renameSync', 'rmSync', 'unlinkSync', 'readdirSync'].forEach(function (fnName) {
        fsP[fnName] = function () {
          const args = Array.prototype.slice.call(arguments);
          if (prod.failOp && prod.failOp.fn === fnName &&
            (!prod.failOp.match || args.some(function (a) { return String(a).indexOf(prod.failOp.match) >= 0; }))) {
            throw new Error('injected ' + fnName + ' failure');
          }
          return fs[fnName].apply(fs, args);
        };
      });
      const wf = function (target, data, enc) {
        if (prod.failWriteMatch && String(target).indexOf(prod.failWriteMatch) >= 0) throw new Error('injected write failure');
        return atomic(target, data, enc);
      };
      const fakeIpc = { handle: function (name, fn) { handlers[name] = fn; } };
      const ctx = vm.createContext({
        ipcMain: fakeIpc, app: { getPath: function () { return root; } },
        path: path, fs: fsP, crypto: crypto, Buffer: Buffer, process: process, console: console,
        writeFileAtomic: wf, winOf: function (e) { return (e && e.__win) || null; },
        APP_DIR: ROOT, DEFAULT_STD_ID: 'gb50378-2024',
        STANDARDS: { normalizeId: function (dir, id) { return id || 'gb50378-2024'; } },
        AUTOSAVE_GUARD: { autosaveContextError: function () { return ''; } },
        PATH_CAP: { hasFile: function () { return true; }, grantFile: function () { } },
        grantFileCap: function () { },
        normPathKey: function (p) { return String(p || '').toLowerCase(); }
      });
      vm.runInContext(snippet, ctx);
      const win = { __persist: true, __stdId: 'gb50378-2024', isDestroyed: function () { return false; } };
      const call = function (name, arg) { return handlers[name]({ __win: win }, arg); };
      return { root: root, handlers: handlers, prod: prod, call: call, win: win };
    }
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
      rcCorrupt && rcCorrupt.ok === true && cBStill &&
      rProt && rProt.ok === true && rProt.kept && rProt.kept.length === 1 && rProt.kept[0] === 'b' &&
      rProtPatch && rProtPatch.ok === true && pBStill && pKeepTxt.indexOf('解析失败') >= 0);
    try { fs.rmSync(hKeep.root, { recursive: true, force: true }); } catch (e0) { }
    try { fs.rmSync(hCorrupt.root, { recursive: true, force: true }); } catch (e0) { }
    try { fs.rmSync(hProt.root, { recursive: true, force: true }); } catch (e0) { }
    report('自动存档异常标签保护：正文读取失败/清单损坏不删旧正文，恢复成功或解析失败上报后才解除保护',
      keepOk, JSON.stringify({ keepOk, rk1, gkFail: gkFail && { ok: gkFail.ok, failed: gkFail.failed, recoveryError: gkFail.recoveryError, docs: gkFail.docs && gkFail.docs.map(function (d) { return d.id; }) },
        keepAfterFail, rkPatch: rkPatch && { ok: rkPatch.ok, error: rkPatch.error }, bStillAfterPatch, gkRecover: gkRecover && gkRecover.docs && gkRecover.docs.map(function (d) { return d.id; }),
        rkDone: rkDone && { ok: rkDone.ok, error: rkDone.error }, keepAfterRecover, gcCorrupt: gcCorrupt && { ok: gcCorrupt.ok, recoveryError: gcCorrupt.recoveryError, docs: gcCorrupt.docs && gcCorrupt.docs.map(function (d) { return d.id; }) },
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
        var xmlAll = ${JSON.stringify(xml715)}.replace(/□钢结构/g, '√钢结构');
        var rAll = window.__gbImportReport(xmlAll);
        var evAll = (rAll.c['7.2.15'] || {}).ev || {};
        return { parsed: parsed, after: after, edited: edited, evAll: JSON.parse(JSON.stringify(evAll)) };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok715 = !!(res715 && !res715.__err && res715.parsed.valid === true &&
      res715.parsed.ev.mc0_0 === true && res715.parsed.ev.mc13_0 === true && !res715.parsed.ev.mc8_0 &&
      (res715.parsed.s[8] === '' || res715.parsed.s[8] == null) &&
      res715.after.ev.bt715_0 === true && res715.after.ev.bt715_2 === true && !res715.after.ev.bt715_1 &&
      res715.after.raw === 8 && res715.after.score === 8 &&
      (res715.after.s[8] === '' || res715.after.s[8] == null) &&
      res715.edited.raw === 6 && res715.edited.score === 6 &&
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
  } catch (eFiveFix) {
    report('删行/新增行导出/7.2.15 勾选与平均分回导回归', false, String(eFiveFix && eFiveFix.stack || eFiveFix));
  }

};
