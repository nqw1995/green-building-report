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
        var xmlAll = ${JSON.stringify(xml715)}.replace(/□((?:<[^>]+>)*)钢结构/g, '√$1钢结构');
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

    /* #21 输出报告勾选符号统一为带方框的 ☑（未勾选仍 □）；回导同时兼容 ☑ 与旧版 √，覆盖控制项、选项、
       证明材料、表格复选框、7.2.15 结构类型以及旧报告 PDF 回导 */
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
        var t411 = pick(function (f) { return f.t === 'text' && f.l === 91; })[0] || null;
        var mt = pick(function (f) { return f.t === 'text' && [186, 189, 192, 195].indexOf(f.l) >= 0; })
          .map(function (f) { return f.l + ':' + f.v; });
        var opts = pick(function (f) { return f.t === 'paraByText' && f.scope === '4.1.1'; })
          .map(function (f) { return String(f.v || ''); });
        var cell = pick(function (f) { return f.t === 'cellChecks' && f.l === 945; })[0] || null;
        var p715 = pick(function (f) { return f.t === 'paraByText' && f.scope === '7.2.15'; })
          .map(function (f) { return String(f.v || ''); });
        var bad = fills.filter(function (f) { return typeof f.v === 'string' && f.v.indexOf('√') >= 0; })
          .map(function (f) { return f.t + ':' + (f.l || f.scope || '') + ':' + f.v.slice(0, 40); });
        var rtFills = fills.filter(function (f) {
          if (f.scope === '4.1.1' || f.scope === '4.1.2' || f.scope === '7.2.15') return true;
          if (f.t === 'text' && [91, 96, 101, 186, 189, 192, 195].indexOf(f.l) >= 0) return true;
          if ((f.t === 'cellAll' || f.t === 'cellChecks') && f.l === 945) return true;
          return false;
        });
        var pdf = window.__gbParsePdf('4.1.1 控制项一\\n☑达标 □不达标\\n4.1.2 控制项二\\n□达标 ☑不达标\\n4.1.3 控制项三\\n□达标 □不达标');
        return { ctl411: ctl411, ctl412: ctl412, t411: t411, mt: mt, opts: opts, cell: cell,
          p715: p715, bad: bad, rtFills: rtFills,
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
        bad: chkR.bad, pdf: chkR.pdf, skipped: fillResChk && fillResChk.skipped,
        parsed: { v411: p411.v, v412: p412.v, e411: e411, mt411: p411.mt,
          e427: { a: e427.t0_0_1_1_0, b: e427.t0_0_1_1_1, c: e427.t0_0_1_1_2 },
          e715: { a: e715.mc0_0, b: e715.mc8_0, c: e715.mc13_0 } } };
      chk9521Ok = !!(chkR &&
        chkR.ctl411 && chkR.ctl411.v === '☑ 达标　□ 不达标' &&
        chkR.ctl412 && chkR.ctl412.v === '□ 达标　☑ 不达标' &&
        chkR.t411 && chkR.t411.v === '☑' &&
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
    report('#21 输出报告勾选符号统一为带方框 ☑（未勾仍 □），控制项/选项/证明材料/表格复选框/7.2.15 全量生效且 Word/PDF 回导兼容 ☑ 与旧版 √',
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

  /* #29 5.2.8 特殊情况：宿舍按公建立项、按住宅评价，用户可在本条直接点击选择住宅建筑 / 公共建筑，
       选择后界面勾选、计分口径、导出 Word 标题勾选与非所选表得分/合计清空同步 */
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
      var d0 = snap(), f0 = expSnap();
      var hr = document.querySelector('#view .bt528[data-bt=\"r\"]');
      if (hr) hr.click();
      await new Promise(function (r) { setTimeout(r, 80); });
      var dR = snap(), fR = expSnap();
      var hp = document.querySelector('#view .bt528[data-bt=\"p\"]');
      if (hp) hp.click();
      await new Promise(function (r) { setTimeout(r, 80); });
      var dP = snap(), fP = expSnap();
      T.docNew();
      return { d0: d0, dR: dR, dP: dP, f0: f0, fR: fR, fP: fP };
    })()`);
    const headOn29 = (h, bt) => (h || []).some(function (x) {
      return x.bt === bt && x.on && x.txt === '☑ ' + (bt === 'r' ? '住宅建筑' : '公共建筑');
    });
    const headOff29 = (h, bt) => (h || []).some(function (x) {
      return x.bt === bt && !x.on && x.txt === '□ ' + (bt === 'r' ? '住宅建筑' : '公共建筑');
    });
    const scOn29 = (sc, bt) => (sc || []).length === 2 && sc.some(function (x) { return x.bt === bt && x.on; }) &&
      sc.some(function (x) { return x.bt !== bt && !x.on; });
    const tx29 = (f, l) => (f && f.tx && Object.prototype.hasOwnProperty.call(f.tx, l)) ? f.tx[l] : null;
    const d0 = s29 && s29.d0, dR = s29 && s29.dR, dP = s29 && s29.dP;
    const f0 = s29 && s29.f0, fR = s29 && s29.fR, fP = s29 && s29.fP;
    bt528Ok = !!(
      d0 && d0.heads.length === 2 && headOn29(d0.heads, 'p') && headOff29(d0.heads, 'r') &&
      d0.heads.every(function (h) { return h.role === 'checkbox' && h.tab === '0'; }) &&
      d0.raw === 8 &&
      dR && dR.pick === 'r' && dR.raw === 12 && dR.score === 12 &&
      headOn29(dR.heads, 'r') && headOff29(dR.heads, 'p') &&
      fR && scOn29(fR.sc, 'r') &&
      tx29(fR, 2632) === '12' && tx29(fR, 2643) === '' && tx29(fR, 2647) === '' && tx29(fR, 2651) === '' &&
      tx29(fR, 2635) === '12' && tx29(fR, 2654) === '' &&
      dP && dP.pick === 'p' && dP.raw === 4 && dP.score === 4 &&
      headOn29(dP.heads, 'p') && headOff29(dP.heads, 'r') &&
      fP && scOn29(fP.sc, 'p') &&
      tx29(fP, 2632) === '' && tx29(fP, 2643) === '4' && tx29(fP, 2647) === '0' && tx29(fP, 2651) === '0' &&
      tx29(fP, 2635) === '' && tx29(fP, 2654) === '4' &&
      f0 && scOn29(f0.sc, 'p')
    );
    bt528Info = { ok: bt528Ok, d0: d0 && { pick: d0.pick, raw: d0.raw, heads: d0.heads }, dR: dR && { pick: dR.pick, raw: dR.raw, score: dR.score, heads: dR.heads }, dP: dP && { pick: dP.pick, raw: dP.raw, score: dP.score, heads: dP.heads }, fR: fR, fP: fP };
  } catch (e29) { bt528Info = { error: String(e29 && e29.stack || e29) }; }
  report('#29 5.2.8 特殊情况：本条住宅建筑/公共建筑可直接点击选择，界面勾选、计分与导出标题/明细/合计同步',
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
    const pt31 = xt31.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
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
    const pe31 = x31Blank.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
    let checked31 = 0, badGlyphSz31 = 0, badSpacing31 = 0, badCtl31 = 0, badCellSp31 = 0;
    for (let i31 = 0; i31 < pt31.length; i31++) {
      const szCtl = ctlSzOf31(pt31[i31]);
      if (!szCtl) continue;
      const e31 = pe31[i31] || '';
      const eTxt = paraText31(e31);
      if (!/[☑□☐]/.test(eTxt)) continue;
      checked31++;
      if (/<w:control\b/.test(e31)) badCtl31++;
      const spT = (/<w:spacing\b[^>]*\/>/.exec(pt31[i31]) || [''])[0];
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
      checked31 > 500 && badGlyphSz31 === 0 && badSpacing31 === 0 && badCtl31 === 0 &&
      p616_ok && cell31Ok && ctl24ok31
    );
    sp31Info = { checked: checked31, badGlyphSz: badGlyphSz31, badSpacing: badSpacing31, badCtl: badCtl31, p616: p616_ok, cell: cell31Info, ctl24: ctl24ok31 };
  } catch (e31) { sp31Info = { error: String(e31 && e31.stack || e31) }; }
  report('#31 报告行距/字号按模板：ActiveX 方框改 ☑/□ 按模板方框高度设字号、段落 spacing 不变，cellAll 保留模板行距与字号',
    sp31Ok, JSON.stringify(sp31Info));

  /* #32 强制分页不能落到标题和条文之间：条文紧随章节/分组标题时，分页符应在标题栈顶部或复用标题已有分页 */
  try {
    const eng32 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip32 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const scan32 = async function (tpl32, scopeIds32, outName) {
      const fills32 = scopeIds32.map(id => ({ t: 'paraAll', old: '__no_such_para__', v: '', scope: id }));
      const out32 = path.join(PROFILE, outName);
      await eng32.fillTemplate(tpl32, fills32, out32);
      const x32 = await (await JSZip32.loadAsync(fs.readFileSync(out32))).file('word/document.xml').async('string');
      const ps32 = x32.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
      const info32 = ps32.map(function (pp) {
        const t32 = (pp.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
        const pPr32 = (pp.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
        return { t: t32.replace(/[\s\u3000]/g, ''), st: (/<w:pStyle w:val="([^"]+)"/.exec(pPr32) || [])[1] || '', pb: /<w:pageBreakBefore\b/.test(pPr32), raw: pp };
      });
      let orphan32 = 0;
      info32.forEach(function (q, i) {
        if (!/^\d+\.\d+\.\d+/.test(q.t) || !q.pb || i <= 0) return;
        const prev32 = info32[i - 1];
        if (/^[2-5]$/.test(prev32.st) && !/^\d+\.\d+\.\d+/.test(prev32.t)) orphan32++;
      });
      const find32 = function (prefix) { return info32.find(function (q) { return q.st && q.st !== '22' && q.t.indexOf(prefix) === 0; }); };
      return { info32, orphan32, find32 };
    };
    const r32gb = await scan32(path.join(ROOT, 'desktop', 'assets', 'template.docx'),
      ['6.2.1', '7.2.1', '7.2.10', '7.2.14', '8.2.6', '5.2.6', '7.1.1'], 'break-32-gb.docx');
    const gbClausesNoPb32 = ['6.2.1', '7.2.1', '7.2.10', '7.2.14', '8.2.6', '5.2.6'].every(function (id) {
      const q = r32gb.info32.find(function (x) { return x.st !== '22' && x.t.indexOf(id) === 0; });
      return q && !q.pb;
    });
    const gbGroupPb32 = ['IV节材与绿色建材', 'III声环境与光环境'].every(function (p) {
      const q = r32gb.find32(p);
      return q && q.pb;
    });
    const title62 = r32gb.find32('6.2评分项') || {};
    const gbNoDup32 = title62.raw && /<w:br[^>]*w:type="page"/.test(title62.raw) && !/<w:pageBreakBefore\b/.test(title62.raw);
    const r32ind = await scan32(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'),
      ['5.3.1', '5.4.1', '7.1.1', '8.1.1', '9.1.1', '10.1.1'], 'break-32-ind.docx');
    const indHeads = ['5.3能量回收', '5.4可再生能源利用', '7.1节材', '8.1环境影响', '9.1室内环境', '10.1管理体系'];
    const indOk32 = indHeads.every(function (p) { const q = r32ind.find32(p); return q && q.pb; }) &&
      r32ind.orphan32 === 0;
    const ok32 = r32gb.orphan32 === 0 && gbClausesNoPb32 && gbGroupPb32 && gbNoDup32 && indOk32;
    report('#32 导出分页符不落在章节/分组标题与条文之间：标题栈已有分页不重复、无分页则加到标题，国标/工业模板同类条文均不再出现标题孤页',
      ok32, JSON.stringify({ gbOrphan: r32gb.orphan32, gbClausesNoPb: gbClausesNoPb32, gbGroupPb: gbGroupPb32, gbNoDup: !!gbNoDup32, indOrphan: r32ind.orphan32, indHeads: indOk32 }));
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

};
