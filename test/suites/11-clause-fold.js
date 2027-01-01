'use strict';
/* 小窗口条文顶部折叠：方案 1 固定展开 / 方案 2 滚动折叠（默认）
   验证：打开条文先展开、往下滑才折叠；操作按钮保留；手动展开/收起；模式切换与持久化；50378/50878 共用。 */
module.exports = async function (ctx) {
  const { BrowserWindow, path, ROOT, mocks, report } = ctx;
  const indStd = {
    id: 'gb50878-2013',
    name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段',
    shortName: 'GB/T 50878',
    title: '绿色工业建筑评价标准',
    scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
    main: 'standards/gb50878-2013/ind-app.js'
  };
  const std50378 = {
    id: 'gb50378-2024',
    name: 'GB/T 50378-2019（2024年版）· 预评价',
    shortName: 'GB/T 50378',
    title: '绿色建筑评价标准',
    scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js']
  };
  const wins = [];
  async function openSmall(winCtx, partition, width, height) {
    mocks.winContextMock = () => winCtx;
    const win = new BrowserWindow({
      show: false, width: width || 1081, height: height || 681, useContentSize: true,
      webPreferences: {
        preload: path.join(ROOT, 'desktop', 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition
      }
    });
    wins.push(win);
    await win.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1300));
    return win;
  }
  function snapJs() {
    const card = document.querySelector('.clause-top');
    const foot = document.querySelector('.clause-foot');
    const r = function (el) {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) };
    };
    const t = document.querySelector('[data-clause-fold-toggle]');
    const m = document.querySelector('[data-clause-fold-mode]');
    const compact = document.querySelector('.clause-compact-title');
    const full = document.querySelector('.clause-top .clause-title');
    const btns = ['btnExp', 'btnPrev', 'btnBack', 'btnNext'].map(function (id) {
      const e = document.getElementById(id);
      if (!e) return { id, ok: false };
      const b = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      return { id, ok: cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 && b.height > 0 };
    });
    const cb = card ? card.getBoundingClientRect() : null;
    const fb = foot ? foot.getBoundingClientRect() : null;
    const row = document.querySelector('.clause-top .row-flex');
    const rb = row ? row.getBoundingClientRect() : null;
    const xb = compact ? compact.getBoundingClientRect() : null;
    return {
      hash: location.hash,
      y: Math.round(window.scrollY),
      small: document.documentElement.classList.contains('clause-small'),
      folded: !!(card && card.classList.contains('folded')),
      cardTop: card ? Math.round(cb.top) : 0,
      nextDocTop: card && card.nextElementSibling ? Math.round(card.nextElementSibling.getBoundingClientRect().top + window.scrollY) : null,
      cardH: card ? Math.round(cb.height) : 0,
      cardW: card ? Math.round(cb.width) : 0,
      compactW: xb ? Math.round(xb.width) : 0,
      compactBottom: xb ? Math.round(xb.bottom) : 0,
      rowTop: rb ? Math.round(rb.top) : 0,
      rowH: rb ? Math.round(rb.height) : 0,
      compactOverflow: compact ? (compact.scrollWidth > compact.clientWidth + 1) : false,
      gap: cb && fb ? Math.round(fb.top - cb.bottom) : null,
      fullDisplay: full ? getComputedStyle(full).display : '',
      compactDisplay: compact ? getComputedStyle(compact).display : '',
      toggleText: t ? t.textContent : '',
      toggleDisplay: t ? getComputedStyle(t).display : '',
      modeText: m ? m.textContent : '',
      modeDisplay: m ? getComputedStyle(m).display : '',
      compactTitle: compact ? compact.textContent : '',
      btns: btns,
      state: window.GBClauseFold ? window.GBClauseFold.getState() : null,
      stdId: (window.GBWindowContext && window.GBWindowContext.stdId) || 'gb50378-2024',
      lsMode: localStorage.getItem('gbrpt_clause_small_mode:' + ((window.GBWindowContext && window.GBWindowContext.stdId) || 'gb50378-2024')),
      lsLegacyMode: localStorage.getItem('gbrpt_clause_small_mode')
    };
  }
  const snap = (win) => win.webContents.executeJavaScript('(' + snapJs.toString() + ')()', true);
  const exec = (win, code) => win.webContents.executeJavaScript(code, true);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  try {
    /* 1. 工业版：方案 2（默认）滚动折叠与方案 1 固定展开（用当前常见窗口 1065×929 验证放宽后的阈值） */
    const indWin = await openSmall({
      stdId: 'gb50878-2013', wid: 9911, persist: false, defaultSession: false, standard: indStd
    }, 'gb-regress-11-ind', 1065, 929);
    let execInd = (code) => exec(indWin, code);
    await execInd("location.hash='#/c/5/5.1.2'; window.dispatchEvent(new HashChangeEvent('hashchange')); true");
    await wait(320);
    const open = await snap(indWin);
    const openOk = open.small && !open.folded && open.cardH >= 250 &&
      open.toggleText === '收起条文' && open.modeText === '小窗：滚动折叠' &&
      open.toggleDisplay !== 'none' && open.modeDisplay !== 'none' &&
      open.fullDisplay !== 'none' && open.compactDisplay === 'none' &&
      open.state && open.state.mode === '2' && open.state.folded === false && open.state.manual === '' &&
      open.state.foldAt > 100 && open.btns.every(b => b.ok) && /5\.1\.2/.test(open.compactTitle);
    /* 只滚约 56px 时不应折叠，且展开态卡片必须随页面自然上滚（不能先吸顶固定） */
    await execInd('window.scrollTo(0, 56); true');
    await wait(160);
    const at56 = await snap(indWin);
    const at56Ok = !at56.folded && at56.fullDisplay !== 'none' &&
      Math.abs(at56.cardTop - (open.cardTop - 56)) <= 2;
    const foldTarget = open.state.foldAt + 40;
    await execInd('window.scrollTo(0, ' + foldTarget + '); true');
    await wait(240);
    const folded = await snap(indWin);
    const foldedTwoRows = folded.compactBottom <= folded.rowTop - 4 &&
      folded.compactW >= folded.cardW - 60 && folded.rowH <= 42;
    const foldedOk = folded.folded && folded.cardH <= 110 && folded.fullDisplay === 'none' && folded.compactDisplay !== 'none' &&
      folded.toggleText === '展开条文' && folded.btns.every(b => b.ok) && folded.gap >= 250 &&
      foldedTwoRows && folded.state && folded.state.folded === true &&
      folded.nextDocTop !== null && Math.abs(folded.nextDocTop - open.nextDocTop) <= 1;
    /* 手动展开后继续滚动不应被自动折叠 */
    await execInd("document.querySelector('[data-clause-fold-toggle]').click(); true");
    await wait(100);
    const manualExp = await snap(indWin);
    await execInd('window.scrollTo(0, 600); true');
    await wait(180);
    const manualExpScroll = await snap(indWin);
    const manualExpOk = !manualExp.folded && manualExp.state.manual === 'expanded' &&
      !manualExpScroll.folded && manualExpScroll.cardH >= 250 && manualExpScroll.fullDisplay !== 'none';
    /* 手动收起在顶部也应保持收起 */
    await execInd('window.scrollTo(0, 0); true');
    await wait(180);
    await execInd("document.querySelector('[data-clause-fold-toggle]').click(); true");
    await wait(240);
    const manualFoldTop = await snap(indWin);
    const manualFoldOk = manualFoldTop.folded && manualFoldTop.cardH <= 110 && manualFoldTop.state.manual === 'collapsed';
    /* 切到方案 3：顶部默认完整展开并自然滚动，往下滚折叠；悬停展开、移出折叠；点击条文固定后移出保持展开，再点取消固定；滑回顶部自动展开 */
    await execInd("document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(100);
    const mode3Init = await snap(indWin);
    await execInd('window.scrollTo(0, 400); true');
    await wait(180);
    const mode3Scroll = await snap(indWin);
    await execInd("document.querySelector('.clause-compact-title').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); true");
    await wait(240);
    const mode3Hover = await snap(indWin);
    await execInd("document.querySelector('.clause-top .card-bd').dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); true");
    await wait(240);
    const mode3Out = await snap(indWin);
    await execInd("document.querySelector('.clause-compact-title').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); true");
    await wait(120);
    await execInd("document.querySelector('.clause-title').click(); true");
    await wait(80);
    const mode3Pinned = await snap(indWin);
    await execInd("document.querySelector('.clause-top .card-bd').dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); true");
    await wait(80);
    const mode3PinnedOut = await snap(indWin);
    await execInd("document.querySelector('.clause-title').click(); true");
    await wait(120);
    const mode3Unpinned = await snap(indWin);
    await execInd('window.scrollTo(0, 0); true');
    await wait(240);
    const mode3Top = await snap(indWin);
    const mode3Ok = mode3Init.modeText === '小窗：悬停展开' && mode3Init.state.mode === '3' && mode3Init.lsMode === '3' &&
      !mode3Init.folded && mode3Init.cardH >= 250 && mode3Init.fullDisplay !== 'none' && mode3Init.toggleText === '固定条文' &&
      mode3Scroll.folded && mode3Scroll.cardH <= 110 &&
      mode3Hover.state.hovered === true && !mode3Hover.folded && mode3Hover.cardH >= 250 &&
      mode3Hover.fullDisplay !== 'none' && mode3Hover.toggleText === '固定条文' &&
      mode3Out.state.hovered === false && mode3Out.folded && mode3Out.cardH <= 110 &&
      mode3Pinned.state.pinned === true && mode3Pinned.state.hovered === true && !mode3Pinned.folded &&
      mode3Pinned.state.folded === false && mode3Pinned.toggleText === '取消固定' &&
      mode3PinnedOut.state.pinned === true && mode3PinnedOut.state.hovered === false && !mode3PinnedOut.folded &&
      mode3PinnedOut.cardH >= 250 && mode3PinnedOut.toggleText === '取消固定' &&
      mode3Unpinned.state.pinned === false && mode3Unpinned.folded && mode3Unpinned.cardH <= 110 &&
      mode3Unpinned.toggleText === '固定条文' &&
      !mode3Top.folded && mode3Top.cardH >= 250 && mode3Top.fullDisplay !== 'none' && mode3Top.toggleText === '固定条文';

    /* 切到方案 1：固定展开，滚动不折叠；可手动收起/展开 */
    await execInd("document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(100);
    const mode1 = await snap(indWin);
    await execInd('window.scrollTo(0, 400); true');
    await wait(180);
    const mode1Scroll = await snap(indWin);
    await execInd("document.querySelector('[data-clause-fold-toggle]').click(); true");
    await wait(240);
    const mode1ManualFold = await snap(indWin);
    await execInd("document.querySelector('[data-clause-fold-toggle]').click(); true");
    await wait(240);
    const mode1ManualExpand = await snap(indWin);
    const mode1Ok = mode1.modeText === '小窗：固定展开' && mode1.state.mode === '1' && mode1.lsMode === '1' && !mode1.folded &&
      mode1.toggleText === '收起条文' && !mode1Scroll.folded && mode1Scroll.cardH >= 250 &&
      mode1ManualFold.folded && mode1ManualFold.cardH <= 110 && mode1ManualFold.toggleText === '展开条文' &&
      !mode1ManualExpand.folded && mode1ManualExpand.cardH >= 250;
    /* 切回方案 2：滚动位置已超过阈值应折叠；回到顶部自动展开 */
    await execInd("document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(120);
    const mode2Back = await snap(indWin);
    await execInd('window.scrollTo(0, 0); true');
    await wait(240);
    const mode2Top = await snap(indWin);
    const mode2Ok = mode2Back.modeText === '小窗：滚动折叠' && mode2Back.state.mode === '2' && mode2Back.lsMode === '2' &&
      mode2Back.folded && !mode2Top.folded && mode2Top.cardH >= 250;
    /* 新打开一条条文：即使之前滚动折叠，刚打开时必须展开 */
    await execInd('window.scrollTo(0, 300); true');
    await wait(160);
    await execInd("location.hash='#/c/4/4.1.1'; true");
    await wait(300);
    const newClause = await snap(indWin);
    const newClauseOk = newClause.hash === '#/c/4/4.1.1' && !newClause.folded && newClause.cardH >= 90 &&
      newClause.fullDisplay !== 'none' && newClause.state.manual === '';
    /* 5.2.2：滚到条文说明按钮行附近才折叠，折叠后条文标题独占一行且不被按钮挤压，操作栏另起一行保持单行 */
    await execInd("location.hash='#/c/5/5.2.2'; true");
    await wait(300);
    await execInd('window.scrollTo(0, 56); true');
    await wait(160);
    const c522Early = await snap(indWin);
    const c522EarlyOk = !c522Early.folded && c522Early.state.foldAt > 56;
    await execInd('window.scrollTo(0, 300); true');
    await wait(240);
    const c522 = await snap(indWin);
    const c522Ok = c522.folded && !c522.compactOverflow &&
      c522.compactBottom <= c522.rowTop - 4 && c522.cardH <= 110 && c522.rowH <= 42 &&
      c522.btns.every(b => b.ok);
    /* 方案 3 下新打开条文：顶部默认完整展开 */
    await execInd("document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(100);
    await execInd("location.hash='#/c/4/4.1.1'; true");
    await wait(300);
    const mode3New = await snap(indWin);
    const mode3NewOk = mode3New.state.mode === '3' && !mode3New.folded &&
      mode3New.cardH >= 90 && mode3New.fullDisplay !== 'none' &&
      mode3New.toggleText === '固定条文' && mode3New.btns.every(b => b.ok);
    report('小窗口条文折叠（50878）：默认方案2/方案3顶部完整展开并自然滚动，滚到条文说明按钮行附近才折叠为两行紧凑栏（条文独占一行、操作栏一行）且保留全部操作按钮；方案1固定展开、方案3滚回顶部自动展开/悬停展开/点击固定与偏好持久化',
      openOk && at56Ok && foldedOk && manualExpOk && manualFoldOk && mode3Ok && mode1Ok && mode2Ok && newClauseOk && c522EarlyOk && c522Ok && mode3NewOk,
      JSON.stringify({ openOk, at56Ok, foldedOk, manualExpOk, manualFoldOk, mode3Ok, mode1Ok, mode2Ok, newClauseOk, c522EarlyOk, c522Ok, mode3NewOk,
        open: { h: open.cardH, top: open.cardTop, tog: open.toggleText, mode: open.modeText, foldAt: open.state.foldAt },
        at56: { folded: at56.folded, y: at56.y, top: at56.cardTop },
        folded: { h: folded.cardH, gap: folded.gap, nextDocTop: folded.nextDocTop, rowH: folded.rowH, compactW: folded.compactW, cardW: folded.cardW, btns: folded.btns },
        c522: { h: c522.cardH, rowH: c522.rowH, overflow: c522.compactOverflow, foldAt: c522.state.foldAt },
        mode3Init: { folded: mode3Init.folded, h: mode3Init.cardH, tog: mode3Init.toggleText },
        mode3Scroll: { folded: mode3Scroll.folded, h: mode3Scroll.cardH },
        mode3Hover: { folded: mode3Hover.folded, h: mode3Hover.cardH },
        mode3Top: { folded: mode3Top.folded, h: mode3Top.cardH },
        mode3PinnedOut: { folded: mode3PinnedOut.folded, h: mode3PinnedOut.cardH, state: mode3PinnedOut.state },
        newClause: { hash: newClause.hash, folded: newClause.folded, h: newClause.cardH },
        mode3New: { folded: mode3New.folded, h: mode3New.cardH } }));

    /* 2. 国标 50378 共用同一套折叠控件与行为 */
    const win503 = await openSmall({
      stdId: 'gb50378-2024', wid: 9912, persist: false, defaultSession: false, standard: std50378
    }, 'gb-regress-11-50378');
    await exec(win503, "location.hash='#/c/5/5.1.1'; true");
    await wait(360);
    const o503 = await snap(win503);
    await exec(win503, 'window.scrollTo(0, 300); true');
    await wait(240);
    const f503 = await snap(win503);
    await exec(win503, 'window.scrollTo(0, 0); true');
    await wait(240);
    const t503 = await snap(win503);
    const ok503 = o503.small && !o503.folded && o503.cardH >= 100 && o503.btns.every(b => b.ok) &&
      o503.modeText === '小窗：滚动折叠' && f503.folded && f503.cardH <= 110 && f503.btns.every(b => b.ok) &&
      f503.compactBottom <= f503.rowTop - 4 && f503.rowH <= 42 && !t503.folded && t503.cardH >= 100;
    report('小窗口条文折叠（50378）：与工业版共用控件和默认滚动折叠行为，打开展开、下滑折叠、回顶展开且按钮保留',
      ok503, JSON.stringify({ o503: { h: o503.cardH, folded: o503.folded, mode: o503.modeText },
        f503: { h: f503.cardH, folded: f503.folded, btns: f503.btns }, t503: { folded: t503.folded } }));

    /* 4. 共享同一 session 分区（模拟多个默认分区持久窗口）时，不同规范的折叠偏好命名空间互不影响 */
    const sharedPart = 'gb-regress-11-shared-fold';
    const shareA = await openSmall({
      stdId: 'gb50878-2013', wid: 9921, persist: true, defaultSession: true, standard: indStd
    }, sharedPart, 1081, 681);
    const shareB = await openSmall({
      stdId: 'gb50378-2024', wid: 9922, persist: true, defaultSession: true, standard: std50378
    }, sharedPart, 1081, 681);
    await exec(shareA, "location.hash='#/c/5/5.1.2'; true");
    await exec(shareB, "location.hash='#/c/5/5.1.1'; true");
    await wait(360);
    const isoStartA = await snap(shareA), isoStartB = await snap(shareB);
    await exec(shareA, "document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(120);
    const isoA3 = await snap(shareA), isoA3B = await snap(shareB);
    await exec(shareB, "document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(100);
    await exec(shareB, "document.querySelector('[data-clause-fold-mode]').click(); true");
    await wait(100);
    const isoB1 = await snap(shareB), isoB1A = await snap(shareA);
    const isoOk = isoStartA.stdId === 'gb50878-2013' && isoStartB.stdId === 'gb50378-2024' &&
      isoStartA.state && isoStartA.state.mode === '2' && isoStartB.state && isoStartB.state.mode === '2' &&
      isoA3.state.mode === '3' && isoA3.lsMode === '3' && isoA3.lsLegacyMode === null &&
      isoA3B.state.mode === '2' && isoA3B.modeText === '小窗：滚动折叠' && isoA3B.lsMode === null &&
      isoB1.state.mode === '1' && isoB1.lsMode === '1' &&
      isoB1A.state.mode === '3' && isoB1A.lsMode === '3' && isoB1A.lsLegacyMode === null;
    report('小窗口条文折叠偏好按规范命名空间隔离：共享同一 session 分区的两个窗口互不覆盖模式',
      isoOk, JSON.stringify({
        isoStartA: { std: isoStartA.stdId, mode: isoStartA.state && isoStartA.state.mode, ls: isoStartA.lsMode },
        isoStartB: { std: isoStartB.stdId, mode: isoStartB.state && isoStartB.state.mode, ls: isoStartB.lsMode },
        isoA3: { mode: isoA3.state && isoA3.state.mode, ls: isoA3.lsMode },
        isoA3B: { mode: isoA3B.state && isoA3B.state.mode, text: isoA3B.modeText, ls: isoA3B.lsMode },
        isoB1: { mode: isoB1.state && isoB1.state.mode, ls: isoB1.lsMode },
        isoB1A: { mode: isoB1A.state && isoB1A.state.mode, ls: isoB1A.lsMode }
      }));

    /* 3. 普通窗口/更窄窗口下，50378/50878 全部条文表格均不得横向截断（5.1.1 七列、5.1.6 十二列必须完整显示） */
    const auditFit = async (win, width) => {
      win.setContentSize(width || 1024, 768);
      await wait(220);
      return exec(win, `(async function(){
        var clauses = (window.GB_DATA && window.GB_DATA.clauses) || [];
        var bad = [], checked = 0;
        for (var i = 0; i < clauses.length; i++) {
          var c = clauses[i];
          location.hash = '#/c/' + (c.ch || '3') + '/' + c.id;
          await new Promise(function(r){ setTimeout(r, 30); });
          checked++;
          var de = document.documentElement;
          if (de.scrollWidth > de.clientWidth + 1) bad.push(c.id + ':page');
          var wraps = document.querySelectorAll('.scroll-x');
          for (var j = 0; j < wraps.length; j++) {
            if (wraps[j].scrollWidth > wraps[j].clientWidth + 1) bad.push(c.id + ':wrap');
          }
        }
        return { checked: checked, nbad: bad.length, bad: bad.slice(0, 8) };
      })()`);
    };
    const tableFitInfo = (id) => `(function(){
      var w = document.querySelector('.scroll-x'), tb = w ? w.querySelector('table') : null;
      if (!w || !tb) return null;
      var wr = w.getBoundingClientRect();
      var ths = Array.prototype.slice.call(tb.querySelectorAll('tr.ev-head th'));
      var cols = 0; ths.forEach(function(th){ cols += (th.colSpan || 1); });
      var badCell = 0;
      tb.querySelectorAll('th,td,textarea').forEach(function(el){ if (el.scrollWidth > el.clientWidth + 2) badCell++; });
      return {
        id: '${id || ''}', cols: cols, sw: w.scrollWidth, cw: w.clientWidth, tableW: Math.round(tb.getBoundingClientRect().width),
        allInside: ths.every(function(th){ var r = th.getBoundingClientRect(); return r.left >= wr.left - 1 && r.right <= wr.right + 1; }),
        badCell: badCell
      };
    })()`;
    const fit503 = await auditFit(win503, 1024);
    await exec(win503, "location.hash='#/c/5/5.1.1'; true");
    await wait(160);
    const c511 = await exec(win503, tableFitInfo('5.1.1'));
    const fitInd = await auditFit(indWin, 1024);
    const fit503narrow = await auditFit(win503, 960);
    await exec(win503, "location.hash='#/c/5/5.1.6'; true");
    await wait(160);
    const c516 = await exec(win503, tableFitInfo('5.1.6'));
    const fitIndNarrow = await auditFit(indWin, 900);
    const fitOk = fit503 && fit503.checked === 117 && fit503.nbad === 0 &&
      c511 && c511.cols === 7 && c511.sw <= c511.cw + 1 && c511.allInside && c511.badCell === 0 &&
      fitInd && fitInd.checked === 122 && fitInd.nbad === 0 &&
      fit503narrow && fit503narrow.checked === 117 && fit503narrow.nbad === 0 &&
      c516 && c516.cols === 12 && c516.sw <= c516.cw + 1 && c516.allInside && c516.badCell === 0 &&
      fitIndNarrow && fitIndNarrow.checked === 122 && fitIndNarrow.nbad === 0;
    report('窗口模式表格自适应：1024/960px 窗口下 50378（117 条）与 50878（122 条）全部条文页表格无横向溢出，5.1.1 七列、5.1.6 十二列完整显示',
      !!(fitOk), JSON.stringify({ fit503: fit503, c511: c511, fitInd: fitInd, fit503narrow: fit503narrow, c516: c516, fitIndNarrow: fitIndNarrow }));
  } catch (e) {
    report('小窗口条文折叠回归', false, String(e && e.stack || e));
  } finally {
    mocks.winContextMock = null;
    wins.forEach(w => { try { if (!w.isDestroyed()) w.destroy(); } catch (e0) { } });
  }
};