'use strict';
/* 自动存档恢复、preload 缓冲与工业导出检查（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 96. 50878 自动存档 v2：启动读回 file/dirty，未改动标签不重写正文，编辑只 patch 变更标签；主进程 meta 保留 file/dirty */
  let w96 = null;
  const prev96 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  const patches96 = [], legacy96 = [];
  try {
    const IO96 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const st96a = IO96.emptyState();
    st96a.project.name = '工业自动存档A';
    st96a.project.builder = '单位A';
    st96a.project.sceneImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    st96a.c['4.1.1'] = { score: 0.7 };
    const st96b = IO96.emptyState();
    st96b.project.name = '工业自动存档B';
    const bodyA96 = JSON.stringify(IO96.normalizeState(st96a));
    const bodyB96 = JSON.stringify(IO96.normalizeState(st96b));
    mocks.autoGetMock = async () => ({
      ok: true, format: 2, active: 0,
      docs: [
        { id: 'dA', body: bodyA96, sig: '', hash: '#/c/4', scroll: 12, file: 'C:/tmp/A.gbr', dirty: true },
        { id: 'dB', body: bodyB96, sig: '', hash: '#/', scroll: 0, file: '', dirty: false }
      ]
    });
    mocks.autoPatchMock = async (e, patch) => { patches96.push(JSON.parse(JSON.stringify(patch))); return { ok: true }; };
    mocks.autoSetMock = async (e, raw) => { legacy96.push(raw); return { ok: true }; };
    const indStd96 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9601, persist: true, defaultSession: true, standard: indStd96 });
    w96 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-96-autosave-v2' }
    });
    await w96.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1300));
    const pre96 = await w96.webContents.executeJavaScript(`(function(){
      var ds = window.GBIndApp.getDocs();
      return { n: ds.length, name: ds[0].state.project.name, file: ds[0].file, dirty: ds[0].dirty, scroll: ds[0].scroll,
        nameB: ds[1].state.project.name, active: window.GBIndApp.getActive(),
        localKey: localStorage.getItem('gbrpt_ind_v1__gb50878-2013') };
    })()`, true);
    await w96.webContents.executeJavaScript("location.hash='#/'; true", true);
    await new Promise(r => setTimeout(r, 200));
    const edit96 = await w96.webContents.executeJavaScript(`(function(){
      var inp = document.querySelector('[data-p="name"]');
      if (!inp) return { noInput: true };
      inp.value = '工业自动存档A改';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return { ok: true };
    })()`, true);
    await new Promise(r => setTimeout(r, 650));

    const firstPatch96 = patches96[0];
    const editPatch96 = patches96.slice().reverse().find(function (p) {
      return (p.changed || []).some(function (c) { return String(c.body || '').indexOf('工业自动存档A改') >= 0; });
    });
    const startupOk96 = !!(pre96 && pre96.n === 2 && pre96.name === '工业自动存档A' && pre96.nameB === '工业自动存档B' &&
      pre96.file === 'C:/tmp/A.gbr' && pre96.dirty === true && pre96.scroll === 12 && pre96.active === 0 &&
      pre96.localKey == null && legacy96.length === 0);
    const startupPatchOk96 = !!(firstPatch96 && Array.isArray(firstPatch96.changed) && firstPatch96.changed.length === 0 &&
      firstPatch96.order.join(',') === 'dA,dB' && firstPatch96.meta.dA.file === 'C:/tmp/A.gbr' &&
      firstPatch96.meta.dA.dirty === true && firstPatch96.meta.dB.dirty === false);
    const incOk96 = !!(edit96 && edit96.ok && editPatch96 && editPatch96.changed.length === 1 &&
      editPatch96.changed[0].id === 'dA' && String(editPatch96.changed[0].body).indexOf('工业自动存档A改') >= 0 &&
      editPatch96.meta.dA.file === 'C:/tmp/A.gbr' && editPatch96.meta.dA.dirty === true &&
      editPatch96.meta.dB && editPatch96.meta.dB.file === '' && editPatch96.meta.dB.dirty === false &&
      editPatch96.meta.dA.hash === '#/');
    const main96 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const readV296 = main96.slice(main96.indexOf('function readAutosaveV2('), main96.indexOf("ipcMain.handle('autosave:get'"));
    const patchMain96 = main96.slice(main96.indexOf("ipcMain.handle('autosave:patch'"), main96.indexOf("ipcMain.handle('autosave:set'"));
    const mainMetaOk96 = srcRe(readV296, /file:\s*typeof mi\.file === 'string'/) && srcRe(readV296, /dirty:\s*typeof mi\.dirty === 'boolean'\s*\?\s*mi\.dirty\s*:\s*true/) &&
      srcRe(readV296, /rawMi && typeof rawMi === 'object' && !Array\.isArray\(rawMi\)/) &&
      srcRe(patchMain96, /fileOut\s*=\s*typeof mi\.file === 'string'/) && srcRe(patchMain96, /file:\s*fileOut/) &&
      srcHas(patchMain96, "PATH_CAP.hasFile(fileOut)") && srcRe(patchMain96, /dirty:\s*typeof mi\.dirty === 'boolean'/);
    const boot96 = fs.readFileSync(path.join(ROOT, 'app', 'boot.js'), 'utf8');
    const bootClean96 = !srcHas(boot96, "if (mainScript === 'app.js')") && srcHas(boot96, "loadOne(mainScript, function (err)");

    report('50878 自动存档 v2：启动读回多标签与 file/dirty、未改标签不重写、编辑只 patch 变更标签且保留 meta，boot 无重复分支',
      !!(startupOk96 && startupPatchOk96 && incOk96 && mainMetaOk96 && bootClean96),
      JSON.stringify({ startupOk96, startupPatchOk96, incOk96, mainMetaOk96, bootClean96, pre96, edit96, editPatch96 }));
  } catch (e96) {
    report('50878 自动存档 v2 增量迁移回归', false, String(e96 && e96.stack || e96));
  } finally {
    mocks.autoGetMock = prev96.get; mocks.autoPatchMock = prev96.patch; mocks.autoSetMock = prev96.set;
    mocks.winContextMock = null;
    try { if (w96 && !w96.isDestroyed()) w96.destroy(); } catch (e0) { }
  }

  /* 97. preload 缓冲：页面尚未订阅时主进程早发的新标签/打开文件/关窗确认不丢，订阅后按原顺序回放 */
  let w97 = null;
  const tmp97 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-pre97-'));
  try {
    const page97 = path.join(tmp97, 'preload-buffer.html');
    fs.writeFileSync(page97, '<!doctype html><html><head><meta charset="utf-8"></head><body><script>\n' +
      'window.__ev97 = [];\n' +
      'setTimeout(function () {\n' +
      '  window.GBApi.onNewTab(function () { window.__ev97.push("tab"); });\n' +
      '  window.GBApi.onOpenFile(function (p) { window.__ev97.push("open:" + p); });\n' +
      '  window.GBApi.onAskClose(function (info) { window.__ev97.push("ask:" + ((info || {}).stdId || "")); });\n' +
      '}, 260);\n' +
      '<\/script></body></html>', 'utf8');
    w97 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-97-preload' }
    });
    const sent97 = new Promise(function (resolve) {
      w97.webContents.once('did-finish-load', function () {
        w97.webContents.send('win:open-file', 'C:/tmp/pre97.gbr');
        w97.webContents.send('win:new-tab');
        w97.webContents.send('app:ask-close', { stdId: 'gb50878-2013' });
        resolve();
      });
    });
    await w97.loadFile(page97);
    await sent97;
    await new Promise(r => setTimeout(r, 450));
    const ev97 = await w97.webContents.executeJavaScript('window.__ev97', true);
    await w97.webContents.executeJavaScript("window.__late97 = []; window.GBApi.onNewTab(function () { window.__late97.push('late-tab'); }); true", true);
    w97.webContents.send('win:new-tab');
    await new Promise(r => setTimeout(r, 150));
    const lateGot97 = await w97.webContents.executeJavaScript('window.__late97 || []', true);
    const bufferedOk97 = Array.isArray(ev97) && ev97.length === 3 &&
      ev97[0] === 'tab' && ev97[1] === 'open:C:/tmp/pre97.gbr' && ev97[2] === 'ask:gb50878-2013' &&
      Array.isArray(lateGot97) && lateGot97.indexOf('late-tab') >= 0;
    report('preload 在主进程早发事件未订阅时先缓冲，页面注册监听后按顺序回放（新标签/打开文件/关窗确认）',
      !!bufferedOk97, JSON.stringify({ ev97, lateGot97 }));
  } catch (e97) {
    report('preload 早发事件缓冲回归', false, String(e97 && e97.stack || e97));
  } finally {
    try { if (w97 && !w97.isDestroyed()) w97.destroy(); } catch (e0) { }
    try { fs.rmSync(tmp97, { recursive: true, force: true }); } catch (e0) { }
  }

  /* 98. 50878 启动监听：恢复自动存档期间收到打开文件/新标签/关窗确认，恢复完成后全部执行且不覆盖恢复的标签 */
  let w98 = null;
  const prev98 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  let fileRead98 = null;
  try {
    const IO98 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const st98a = IO98.emptyState();
    st98a.project.name = '工业启动恢复A';
    const body98a = JSON.stringify(IO98.normalizeState(st98a));
    const st98b = IO98.emptyState();
    st98b.project.name = '工业外部打开B';
    const content98b = IO98.serializeState(st98b);
    fileRead98 = async (e, filePath) => ({ ok: true, path: filePath, content: content98b });
    ipcMain.handle('file:read', fileRead98);
    mocks.autoGetMock = async () => {
      await new Promise(r => setTimeout(r, 360));
      return {
        ok: true, format: 2, active: 0,
        docs: [{ id: 'd98a', body: body98a, sig: '', hash: '#/', scroll: 0, file: 'C:/tmp/98A.gbr', dirty: true }]
      };
    };
    mocks.autoPatchMock = async () => ({ ok: true });
    mocks.autoSetMock = async () => ({ ok: true });
    const indStd98 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9801, persist: true, defaultSession: true, standard: indStd98 });
    w98 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-98-events' }
    });
    const sent98 = new Promise(function (resolve) {
      w98.webContents.once('did-finish-load', function () {
        w98.webContents.send('win:open-file', 'C:/tmp/98B.gbr');
        w98.webContents.send('win:new-tab');
        w98.webContents.send('app:ask-close', { persist: true, stdId: 'gb50878-2013' });
        resolve();
      });
    });
    await w98.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await sent98;
    await new Promise(r => setTimeout(r, 1300));
    const r98 = await w98.webContents.executeJavaScript(`(function () {
      var ds = window.GBIndApp ? window.GBIndApp.getDocs() : [];
      var cls = document.getElementById('cls');
      return {
        names: ds.map(function (d) { return (d.state.project && d.state.project.name) || ''; }),
        dirty: ds.map(function (d) { return !!d.dirty; }),
        clsHidden: cls ? cls.hidden : true,
        clsDesc: (document.getElementById('clsDesc') || {}).textContent || ''
      };
    })()`, true);
    const names98 = (r98 && r98.names) || [];
    const startupOk98 = names98.indexOf('工业启动恢复A') >= 0 && names98.indexOf('工业外部打开B') >= 0 &&
      r98 && r98.clsHidden === false && /1 个标签/.test(r98.clsDesc || '') &&
      Array.isArray(r98.dirty) && r98.dirty.indexOf(true) >= 0;
    report('50878 启动等待存档期间早发事件不丢：恢复文档保留、打开文件与新标签生效、关窗确认在恢复后才询问',
      !!startupOk98, JSON.stringify({ r98, sent98Resolved: true }));
  } catch (e98) {
    report('50878 启动监听时序回归', false, String(e98 && e98.stack || e98));
  } finally {
    mocks.autoGetMock = prev98.get; mocks.autoPatchMock = prev98.patch; mocks.autoSetMock = prev98.set;
    mocks.winContextMock = null;
    if (fileRead98) { try { ipcMain.removeHandler('file:read'); } catch (e0) { } }
    try { if (w98 && !w98.isDestroyed()) w98.destroy(); } catch (e0) { }
  }

  /* 99. 50878 保存竞态：另存为/写盘期间继续编辑不能误清 dirty；关窗保存期间又有改动必须中止关闭 */
  let w99 = null;
  let closeCalls99 = 0;
  try {
    const indStd99 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9901, persist: false, defaultSession: true, standard: indStd99 });
    let resolveSave99 = null, saveMode99 = 'defer';
    const saveCalls99 = [];
    mocks.saveProjectMock = function (payload) {
      saveCalls99.push(JSON.parse(JSON.stringify(payload)));
      if (saveMode99 === 'defer') return new Promise(function (resolve) { resolveSave99 = resolve; });
      return Promise.resolve({ ok: true, path: 'C:/tmp/工业竞态A.gbr' });
    };
    ipcMain.handle('app:close', async () => { closeCalls99++; return { ok: true }; });
    w99 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-99-save-race' }
    });
    await w99.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 950));
    const editStart99 = await w99.webContents.executeJavaScript(`(function () {
      var inp = document.querySelector('[data-p="name"]');
      if (!inp) return { noInput: true };
      inp.value = '工业竞态A'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      return { ok: true, dirty: window.GBIndApp.getDocs()[0].dirty };
    })()`, true);
    await w99.webContents.executeJavaScript("document.getElementById('btnSave').click(); true", true);
    await new Promise(r => setTimeout(r, 120));
    const pending99 = saveCalls99.length;
    await w99.webContents.executeJavaScript(`(function () {
      var inp = document.querySelector('[data-p="name"]');
      inp.value = '工业竞态B'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`, true);
    await new Promise(r => setTimeout(r, 40));
    if (resolveSave99) resolveSave99({ ok: true, path: 'C:/tmp/工业竞态A.gbr' });
    await new Promise(r => setTimeout(r, 220));
    const afterRace99 = await w99.webContents.executeJavaScript(`(function () {
      var d = window.GBIndApp.getDocs()[0];
      return { dirty: d.dirty, file: d.file, name: d.state.project.name, saving: !!d.saving };
    })()`, true);
    saveMode99 = 'immediate';
    await w99.webContents.executeJavaScript("document.getElementById('btnSave').click(); true", true);
    await new Promise(r => setTimeout(r, 220));
    const afterClean99 = await w99.webContents.executeJavaScript(`(function () {
      var d = window.GBIndApp.getDocs()[0];
      return { dirty: d.dirty, file: d.file, name: d.state.project.name };
    })()`, true);

    await w99.webContents.executeJavaScript(`(function () {
      var inp = document.querySelector('[data-p="name"]');
      inp.value = '工业关闭保存C'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`, true);
    await new Promise(r => setTimeout(r, 40));
    w99.webContents.send('app:ask-close', { persist: true, stdId: 'gb50878-2013' });
    await new Promise(r => setTimeout(r, 150));
    const modalBefore99 = await w99.webContents.executeJavaScript("document.getElementById('cls').hidden === false", true);
    saveMode99 = 'defer';
    await w99.webContents.executeJavaScript("document.getElementById('clsSave').click(); true", true);
    await new Promise(r => setTimeout(r, 120));
    const closeSaveStarted99 = saveCalls99.length;
    await w99.webContents.executeJavaScript(`(function () {
      var inp = document.querySelector('[data-p="name"]');
      inp.value = '工业关闭保存D'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`, true);
    await new Promise(r => setTimeout(r, 40));
    if (resolveSave99) resolveSave99({ ok: true, path: 'C:/tmp/工业竞态A.gbr' });
    await new Promise(r => setTimeout(r, 260));
    const afterRaceClose99 = await w99.webContents.executeJavaScript(`(function () {
      var d = window.GBIndApp.getDocs()[0];
      var cls = document.getElementById('cls');
      return { dirty: d.dirty, name: d.state.project.name, clsHidden: cls.hidden, saveDisabled: document.getElementById('clsSave').disabled };
    })()`, true);
    const raceOk99 = !!(editStart99 && editStart99.ok && pending99 === 1 &&
      afterRace99.dirty === true && afterRace99.file === 'C:/tmp/工业竞态A.gbr' && afterRace99.name === '工业竞态B' && afterRace99.saving === false &&
      afterClean99.dirty === false && afterClean99.file === 'C:/tmp/工业竞态A.gbr' &&
      modalBefore99 === true && closeSaveStarted99 === 3 &&
      afterRaceClose99.dirty === true && afterRaceClose99.name === '工业关闭保存D' &&
      afterRaceClose99.clsHidden === false && afterRaceClose99.saveDisabled === false &&
      closeCalls99 === 0 &&
      String(saveCalls99[2] && saveCalls99[2].content || '').indexOf('工业关闭保存C') >= 0);
    report('50878 保存竞态：保存期间继续编辑保留 dirty 并提示；关窗逐个保存期间又有改动时中止关闭且不误标已保存',
      !!raceOk99, JSON.stringify({ editStart99, pending99, afterRace99, afterClean99, modalBefore99, closeSaveStarted99, afterRaceClose99, closeCalls99 }));
  } catch (e99) {
    report('50878 保存竞态回归', false, String(e99 && e99.stack || e99));
  } finally {
    mocks.winContextMock = null;
    mocks.saveProjectMock = null;
    try { ipcMain.removeHandler('app:close'); } catch (e0) { }
    try { if (w99 && !w99.isDestroyed()) w99.destroy(); } catch (e0) { }
  }

  /* 100. 50378 启动恢复期间收到新标签事件也不丢失：恢复文档后执行事件动作，不被 restoreDocs 覆盖 */
  let w100 = null;
  const prev100 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  try {
    mocks.autoGetMock = async () => {
      await new Promise(r => setTimeout(r, 360));
      return {
        ok: true, format: 2, active: 0,
        docs: [{ id: 'd100', body: JSON.stringify({ project: { name: '启动恢复A50378' }, c: {} }), sig: '', hash: '#/', scroll: 0 }]
      };
    };
    mocks.autoPatchMock = async () => ({ ok: true });
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.winContextMock = null;
    w100 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-100-50378-events' }
    });
    const sent100 = new Promise(function (resolve) {
      w100.webContents.once('did-finish-load', function () {
        w100.webContents.send('win:new-tab');
        resolve();
      });
    });
    await w100.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await sent100;
    await new Promise(r => setTimeout(r, 1300));
    const r100 = await w100.webContents.executeJavaScript(`(function () {
      var list = window.__gbTest && window.__gbTest.docList ? window.__gbTest.docList() : [];
      return { n: list.length, names: list.map(function (d) { return d.name; }), active: list.filter(function (d) { return d.active; }).length };
    })()`, true);
    const ok100 = r100 && r100.n === 2 && (r100.names || []).some(function (n) { return /启动恢复A50378/.test(n); }) && r100.active === 1;
    report('50378 启动恢复期间收到新标签事件排队到恢复完成后执行，恢复文档与新建标签共存',
      !!ok100, JSON.stringify({ r100 }));
  } catch (e100) {
    report('50378 启动事件排队回归', false, String(e100 && e100.stack || e100));
  } finally {
    mocks.autoGetMock = prev100.get; mocks.autoPatchMock = prev100.patch; mocks.autoSetMock = prev100.set;
    mocks.winContextMock = null;
    try { if (w100 && !w100.isDestroyed()) w100.destroy(); } catch (e0) { }
  }

  /* 101. 50378 首次编辑立即上报 blank=false：副窗口/本地模式不依赖自动存档成功或 updateTitle */
  let w101 = null;
  const prev101 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  const labels101 = [], patches101 = [];
  const onLabel101 = (e, p) => { try { if (e && e.sender === w101.webContents) labels101.push(p || {}); } catch (err) { } };
  try {
    mocks.autoGetMock = async () => ({ ok: false, local: true });
    mocks.autoPatchMock = async (e, p) => { patches101.push(p); return { ok: true }; };
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.winContextMock = null;
    w101 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-101-blank-sync' }
    });
    ipcMain.on('win:label', onLabel101);
    await w101.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1100));
    const before101 = await w101.webContents.executeJavaScript(`(function(){
      var l = window.__gbTest.docList();
      return { n: l.length, name: (l[0] && l[0].name) || '' };
    })()`, true).catch(() => ({}));
    const beforeLabel101 = labels101.length ? labels101[labels101.length - 1] : null;
    await w101.webContents.executeJavaScript(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      if (!el) return false;
      el.value = '空窗标记即时同步';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`, true);
    await new Promise(r => setTimeout(r, 60));
    const afterLabel101 = labels101.length ? labels101[labels101.length - 1] : null;
    await new Promise(r => setTimeout(r, 360));
    const lastLabel101 = labels101.length ? labels101[labels101.length - 1] : null;
    const docsNow101 = await w101.webContents.executeJavaScript(`(function(){
      var l = window.__gbTest.docList();
      return { n: l.length, name: (l[0] && l[0].name) || '' };
    })()`, true).catch(() => ({}));
    const ok101 = !!(beforeLabel101 && beforeLabel101.blank === true &&
      afterLabel101 && afterLabel101.blank === false &&
      afterLabel101.label === '空窗标记即时同步' &&
      patches101.length === 0 && lastLabel101 && lastLabel101.blank === false &&
      docsNow101 && docsNow101.name === '空窗标记即时同步');
    report('50378 空窗标记即时同步：副窗口/本地模式下首次编辑即上报 blank=false，不依赖自动存档成功',
      ok101, JSON.stringify({ before101, beforeLabel101, afterLabel101, lastLabel101, patches101: patches101.length, docsNow101 }));
  } catch (e101) {
    report('50378 空窗标记即时同步回归', false, String(e101 && e101.stack || e101));
  } finally {
    try { ipcMain.removeListener('win:label', onLabel101); } catch (e0) { }
    mocks.autoGetMock = prev101.get; mocks.autoPatchMock = prev101.patch; mocks.autoSetMock = prev101.set;
    mocks.winContextMock = null;
    try { if (w101 && !w101.isDestroyed()) w101.destroy(); } catch (e0) { }
  }

  /* 102. 自动存档带规范/加载世代标识：主进程拒绝旧页面卸载迟到请求，preload 附带加载时的 stdId/loadGen */
  let w102 = null;
  const prev102 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  const metaHtml102 = path.join(PROFILE, 'meta-test.html');
  const metaPatches102 = [], metaSets102 = [];
  try {
    fs.writeFileSync(metaHtml102, '<!doctype html><html><head><meta charset="utf-8"><title>meta</title></head><body></body></html>', 'utf8');
    mocks.autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    mocks.autoPatchMock = async (e, p) => { metaPatches102.push(JSON.parse(JSON.stringify(p))); return { ok: true }; };
    mocks.autoSetMock = async (e, raw) => { metaSets102.push(raw); return { ok: true }; };
    const std102 = { id: 'gb50878-2013', name: 'GB/T 50878-2013', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准', scripts: [] };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10201, loadGen: 77, persist: true, defaultSession: true, standard: std102 });
    w102 = new BrowserWindow({
      show: false, width: 400, height: 300,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-102-autosave-meta' }
    });
    await w102.loadFile(metaHtml102);
    const r102 = await w102.webContents.executeJavaScript(`(async function(){
      var ctx = window.GBWindowContext || {};
      var r1 = await window.GBApi.autosavePatch({ active: 0, order: ['a'], meta: {}, changed: [{ id: 'a', body: '{}' }] });
      var r2 = await window.GBApi.autosaveSet('raw-legacy');
      return { stdId: ctx.stdId, loadGen: ctx.loadGen, r1: r1, r2: r2 };
    })()`, true);
    const AG102 = require(path.join(ROOT, 'desktop', 'autosave-guard.js'));
    const wCur102 = { __stdId: 'gb50878-2013', __loadGen: 8, isDestroyed: function () { return false; } };
    const errOldStd102 = AG102.autosaveContextError(wCur102, { stdId: 'gb50378-2024', loadGen: 7 });
    const errOldGen102 = AG102.autosaveContextError(wCur102, { stdId: 'gb50878-2013', loadGen: 7 });
    const errMissing102 = AG102.autosaveContextError(wCur102, { active: 0 });
    const okCur102 = AG102.autosaveContextError(wCur102, { stdId: 'gb50878-2013', loadGen: 8 }) === '';
    const main102 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const pre102 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const patchBlk102 = main102.slice(main102.indexOf("ipcMain.handle('autosave:patch'"), main102.indexOf("ipcMain.handle('autosave:set'"));
    const setBlk102 = main102.slice(main102.indexOf("ipcMain.handle('autosave:set'"), main102.indexOf("ipcMain.handle('autosave:set'") + 1400);
    const ctxPatch102 = patchBlk102.indexOf('autosaveContextError(w, patch)');
    const writePatch102 = patchBlk102.indexOf('writeFileAtomic(autosaveV2DocPath');
    const ctxSet102 = setBlk102.indexOf('autosaveContextError(w, env)');
    const writeSet102 = setBlk102.indexOf('writeFileAtomic(autosavePath');
    const mainGuard102 = ctxPatch102 >= 0 && writePatch102 > ctxPatch102 &&
      srcRe(patchBlk102, /autosaveContextError\(w, patch\)[\s\S]{0,120}return \{ ok: false, stale: true, error: ctxErr \}/) &&
      ctxSet102 >= 0 && writeSet102 > ctxSet102 &&
      srcRe(setBlk102, /autosaveContextError\(w, env\)[\s\S]{0,120}return \{ ok: false, stale: true, error: ctxErr \}/);
    const createFn102 = (srcMatch(main102, /function createWindow\([\s\S]*?\n\}/) || [''])[0];
    const reuseFn102 = (srcMatch(main102, /function reuseWindowForStd\([\s\S]*?\n\}/) || [''])[0];
    const routeFn102 = (srcMatch(main102, /function routeOpenReport\([\s\S]*?\n\}/) || [''])[0];
    const genMain102 = srcHas(main102, "let loadGenSeq = 0;") &&
      srcHas(createFn102, "w.__loadGen = ++loadGenSeq;") &&
      srcHas(reuseFn102, "w.__loadGen = ++loadGenSeq;") &&
      srcHas(routeFn102, "sw.__loadGen = ++loadGenSeq;") &&
      srcHas(main102, "loadGen: Number((w && w.__loadGen) || 0)");
    const preMeta102 = srcHas(pre102, "function autosaveMeta()") &&
      srcHas(pre102, "Object.assign({}, patch || {}, autosaveMeta())") &&
      srcHas(pre102, "Object.assign({ content:");
    const ok102 = !!(r102 && r102.stdId === 'gb50878-2013' && r102.loadGen === 77 &&
      r102.r1 && r102.r1.ok === true && r102.r2 && r102.r2.ok === true &&
      metaPatches102.length === 1 && metaPatches102[0].stdId === 'gb50878-2013' && metaPatches102[0].loadGen === 77 &&
      metaPatches102[0].active === 0 && Array.isArray(metaPatches102[0].order) && metaPatches102[0].order.join(',') === 'a' &&
      metaSets102.length === 1 && metaSets102[0] && metaSets102[0].content === 'raw-legacy' &&
      metaSets102[0].stdId === 'gb50878-2013' && metaSets102[0].loadGen === 77 &&
      errOldStd102 && srcHas(errOldStd102, "规范") && errOldGen102 && srcHas(errOldGen102, "重新加载") &&
      errMissing102 && okCur102 && mainGuard102 && genMain102 && preMeta102);
    report('自动存档世代校验：切换规范/重载后旧页面迟到存档被拒绝，preload 请求携带 stdId 与 loadGen',
      ok102, JSON.stringify({ r102, metaPatches102, metaSets102, errOldStd102, errOldGen102, errMissing102, okCur102, mainGuard102, genMain102, preMeta102 }));
  } catch (e102) {
    report('自动存档世代校验回归', false, String(e102 && e102.stack || e102));
  } finally {
    mocks.autoGetMock = prev102.get; mocks.autoPatchMock = prev102.patch; mocks.autoSetMock = prev102.set;
    mocks.winContextMock = null;
    try { if (w102 && !w102.isDestroyed()) w102.destroy(); } catch (e0) { }
    try { fs.rmSync(metaHtml102, { force: true }); } catch (e0) { }
  }

  /* 103. 跨规范“新建”不重复空白标签：目标规范无旧存档时保持一个空白标签；有旧存档时恢复旧标签并追加一个空白标签 */
  let w103a = null, w103b = null, w103c = null;
  const prev103 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  try {
    mocks.autoPatchMock = async () => ({ ok: true });
    mocks.autoSetMock = async () => ({ ok: true });
    const indStd103 = { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js' };

    mocks.autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    mocks.winContextMock = null;
    w103a = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-103-50378-fresh' }
    });
    const sent103a = new Promise(function (resolve) {
      w103a.webContents.once('did-finish-load', function () { w103a.webContents.send('win:new-tab'); resolve(); });
    });
    await w103a.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await sent103a;
    await new Promise(r => setTimeout(r, 1200));
    const r103a = await w103a.webContents.executeJavaScript(`(function(){
      var l = window.__gbTest.docList();
      return { n: l.length, active: l.filter(function(d){return d.active;}).length, names: l.map(function(d){return d.name||'';}) };
    })()`, true).catch(e => ({ err: String(e && e.message || e) }));

    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10302, loadGen: 1, persist: true, defaultSession: true, standard: indStd103 });
    w103b = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-103-50878-fresh' }
    });
    const sent103b = new Promise(function (resolve) {
      w103b.webContents.once('did-finish-load', function () { w103b.webContents.send('win:new-tab'); resolve(); });
    });
    await w103b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await sent103b;
    await new Promise(r => setTimeout(r, 1250));
    const r103b = await w103b.webContents.executeJavaScript(`(function(){
      var ds = window.GBIndApp.getDocs();
      return { n: ds.length, active: window.GBIndApp.getActive(), blank: window.GBIndApp.isWindowBlank(),
        names: ds.map(function(d){ return (d.state && d.state.project && d.state.project.name) || ''; }) };
    })()`, true).catch(e => ({ err: String(e && e.message || e) }));

    mocks.autoGetMock = async () => ({
      ok: true, format: 2, active: 0,
      docs: [{ id: 'd103', body: JSON.stringify({ project: { name: '旧工业存档' }, c: {} }), sig: '', hash: '#/', scroll: 0, file: '', dirty: false }]
    });
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10303, loadGen: 2, persist: true, defaultSession: true, standard: indStd103 });
    w103c = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-103-50878-restore' }
    });
    const sent103c = new Promise(function (resolve) {
      w103c.webContents.once('did-finish-load', function () { w103c.webContents.send('win:new-tab'); resolve(); });
    });
    await w103c.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await sent103c;
    await new Promise(r => setTimeout(r, 1300));
    const r103c = await w103c.webContents.executeJavaScript(`(function(){
      var ds = window.GBIndApp.getDocs();
      return { n: ds.length, active: window.GBIndApp.getActive(),
        names: ds.map(function(d){ return (d.state && d.state.project && d.state.project.name) || ''; }) };
    })()`, true).catch(e => ({ err: String(e && e.message || e) }));

    const ok103 = !!(r103a && r103a.n === 1 && r103a.active === 1 &&
      r103b && r103b.n === 1 && r103b.active === 0 && r103b.blank === true &&
      r103c && r103c.n === 2 && r103c.active === 1 &&
      r103c.names && r103c.names[0] === '旧工业存档' && r103c.names[1] === '');
    report('跨规范新建不重复空白标签：无旧存档保持单个空白标签，有旧存档恢复后只追加一个空白标签',
      ok103, JSON.stringify({ r103a, r103b, r103c }));
  } catch (e103) {
    report('跨规范新建标签去重回归', false, String(e103 && e103.stack || e103));
  } finally {
    mocks.autoGetMock = prev103.get; mocks.autoPatchMock = prev103.patch; mocks.autoSetMock = prev103.set;
    mocks.winContextMock = null;
    try { if (w103a && !w103a.isDestroyed()) w103a.destroy(); } catch (e0) { }
    try { if (w103b && !w103b.isDestroyed()) w103b.destroy(); } catch (e0) { }
    try { if (w103c && !w103c.isDestroyed()) w103c.destroy(); } catch (e0) { }
  }

  /* 104. 工业导出前检查：阻断项（项目名称为空/必达分低于要求）不显示导出按钮；仅提醒（必达分待确认/未选项目自评等级）可确认后导出，
     未选项目自评等级时封面/表 1 星级留空，不再用核算结果“星级待确认”兜底 */
  let w104 = null;
  const prev104 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock, exp: mocks.exportIndMock };
  const expCalls104 = [];
  try {
    mocks.autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    mocks.autoPatchMock = async () => ({ ok: true });
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.exportIndMock = (payload) => { expCalls104.push(payload); return { ok: false, canceled: true }; };
    const indStd104 = { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js' };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10401, loadGen: 1, persist: true, defaultSession: true, standard: indStd104 });
    w104 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-104-ind-precheck' }
    });
    await w104.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1250));
    const exec104 = code => w104.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    await exec104(`(function(){ var b=document.querySelector('#exportMenu [data-export="self"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 220));
    const blockName104 = await exec104(`(function(){
      var pre=document.getElementById('pre'), go=document.getElementById('preGo'), back=document.getElementById('preBack');
      return { hidden: !pre || pre.hidden, title: (document.getElementById('preTitle')||{}).textContent||'',
        body: (document.getElementById('preBody')||{}).innerText||'', tip: (document.getElementById('preTip')||{}).textContent||'',
        goDisplay: go ? go.style.display : 'missing', goText: (go||{}).textContent||'', backText: (back||{}).textContent||'' };
    })()`);
    const afterNameBlockN104 = expCalls104.length;
    await exec104(`document.getElementById('preBack').click(); true`);
    await new Promise(r => setTimeout(r, 80));

    await exec104(`(function(){
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      st.project.name='工业导出提醒测试';
      window.GBIndApp.route();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 120));
    await exec104(`(function(){ var b=document.querySelector('#exportMenu [data-export="self"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 220));
    const warn104 = await exec104(`(function(){
      var pre=document.getElementById('pre'), go=document.getElementById('preGo'), back=document.getElementById('preBack');
      return { hidden: !pre || pre.hidden, title: (document.getElementById('preTitle')||{}).textContent||'',
        body: (document.getElementById('preBody')||{}).innerText||'', tip: (document.getElementById('preTip')||{}).textContent||'',
        goDisplay: go ? go.style.display : 'missing', goText: (go||{}).textContent||'', backText: (back||{}).textContent||'' };
    })()`);
    const beforeGoN104 = expCalls104.length;
    await exec104(`(function(){ var b=document.getElementById('preGo'); if(b) b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 260));
    const afterWarn104 = await exec104(`({ hidden: document.getElementById('pre').hidden })`);
    const warnFills104 = expCalls104[0] && expCalls104[0].fills || [];
    const starBlank104 = warnFills104.some(function (f) { return f && f.t === 'paraByText' && f.v === '自评星级：'; }) &&
      !warnFills104.some(function (f) { return f && /星级待确认/.test(String(f.v || '')); });

    await exec104(`(function(){
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      st.c['4.1.1']={ score: 0.2 };
      window.GBIndApp.route();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 120));
    await exec104(`(function(){ var b=document.querySelector('#exportMenu [data-export="self"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 220));
    const blockFail104 = await exec104(`(function(){
      var pre=document.getElementById('pre'), go=document.getElementById('preGo'), back=document.getElementById('preBack');
      return { hidden: !pre || pre.hidden, title: (document.getElementById('preTitle')||{}).textContent||'',
        body: (document.getElementById('preBody')||{}).innerText||'', tip: (document.getElementById('preTip')||{}).textContent||'',
        goDisplay: go ? go.style.display : 'missing', backText: (back||{}).textContent||'' };
    })()`);
    const ok104 = !!(blockName104 && blockName104.hidden === false &&
      /需要先处理/.test(blockName104.title || '') && /阻断/.test(blockName104.body || '') &&
      /项目名称未填写/.test(blockName104.body || '') && blockName104.goDisplay === 'none' &&
      blockName104.backText === '返回修改' && /不能导出/.test(blockName104.tip || '') && afterNameBlockN104 === 0 &&
      warn104 && warn104.hidden === false && /有 \d+ 项提醒/.test(warn104.title || '') &&
      /提醒/.test(warn104.body || '') && /待确认/.test(warn104.body || '') && /尚未选择项目自评等级/.test(warn104.body || '') && warn104.goDisplay !== 'none' &&
      warn104.goText === '忽略提醒，仍然导出' && warn104.backText === '返回修改' && beforeGoN104 === 0 &&
      afterWarn104 && afterWarn104.hidden === true && expCalls104.length === 1 &&
      starBlank104 &&
      blockFail104 && blockFail104.hidden === false && /需要先处理/.test(blockFail104.title || '') &&
      /阻断/.test(blockFail104.body || '') && /必达分条文 4\.1\.1/.test(blockFail104.body || '') &&
      blockFail104.goDisplay === 'none' && blockFail104.backText === '返回修改' &&
      /不能导出/.test(blockFail104.tip || '') && expCalls104.length === 1);
    report('工业导出自评估前检查：阻断项不显示导出按钮，提醒项可确认导出且未选项目自评等级时封面/表1星级留空',
      ok104, JSON.stringify({ blockName104, afterNameBlockN104, warn104, beforeGoN104, afterWarn104, expN104: expCalls104.length, starBlank104, blockFail104 }));
  } catch (e104) {
    report('工业导出前检查阻断回归', false, String(e104 && e104.stack || e104));
  } finally {
    mocks.autoGetMock = prev104.get; mocks.autoPatchMock = prev104.patch; mocks.autoSetMock = prev104.set; mocks.exportIndMock = prev104.exp;
    mocks.winContextMock = null;
    try { if (w104 && !w104.isDestroyed()) w104.destroy(); } catch (e0) { }
  }

  /* 105. 工业材料汇总表口径、Word 特征泛词修正、未知规范拒绝与关闭中窗口排除 */
  try {
    const ME105 = require(path.join(ROOT, 'desktop', 'materials-export.js'));
    const xmlInd105 = ME105.buildMaterialsXml({
      stdId: 'gb50878-2013', projectName: '工业汇总测试', generatedAt: '2026-12-20', matCount: 0, attCount: 2,
      rows: [{ id: '6.1.4', title: '自行车停放设施', materials: '', attachments: '• 废水计算书\n• 环评批复' }]
    });
    const xml503105 = ME105.buildMaterialsXml({
      projectName: '公建汇总测试', generatedAt: '2026-12-20', matCount: 0, attCount: 0, rows: []
    });
    const matModeOk105 = srcHas(xmlInd105, "绿色工业建筑自评估报告 · 实际提交材料汇总表") &&
      srcHas(xmlInd105, "实际提交材料") && !srcHas(xmlInd105, "已勾选证明材料") && !srcHas(xmlInd105, "附件记录") &&
      srcHas(xmlInd105, "共 1 条条文，实际提交材料 2 条") && srcHas(xmlInd105, "废水计算书") &&
      srcHas(xml503105, "绿色建筑自评估报告 · 证明材料汇总表") && srcHas(xml503105, "尚未勾选证明材料");

    const STDA105 = require(path.join(ROOT, 'desktop', 'standards.js'));
    const realApp105 = path.join(ROOT, 'app');
    const man508105 = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'manifest.json'), 'utf8'));
    const detPhrase105 = STDA105.detectDocStandard('项目概况：绿色工业建筑改造项目，位于工业园区。\n本报告依据 GB/T 50378-2019 绿色建筑评价标准编制。', realApp105);
    const detNumPrio105 = STDA105.detectDocStandard('本项目参照绿色工业建筑评价标准的相关要求。\n封面：GB/T 50378-2019 绿色建筑评价标准', realApp105);
    const detIndCode105 = STDA105.detectDocStandard('封面：GB/T 50878-2013 绿色工业建筑评价标准', realApp105);
    const sigOk105 = man508105.docSignatures && man508105.docSignatures.indexOf('绿色工业建筑') < 0 &&
      detPhrase105.stdId === 'gb50378-2024' && detNumPrio105.stdId === 'gb50378-2024' &&
      detIndCode105.stdId === 'gb50878-2013';

    const WP105 = require(path.join(ROOT, 'desktop', 'win-policy.js'));
    const wCur105 = { __stdId: 'gb50378-2024', __persist: false };
    const wClosingP105 = { __stdId: 'gb50878-2013', __persist: true, __closing: true };
    const wClosingF105 = { __stdId: 'gb50878-2013', __persist: true, __forceClose: true };
    const closePolicyOk105 = WP105.isLiveWindow(wClosingP105) === false && WP105.isLiveWindow(wClosingF105) === false &&
      WP105.nextPersistOnSwitch(wCur105, 'gb50878-2013', [wCur105, wClosingP105]) === true &&
      WP105.nextPersistOnSwitch(wCur105, 'gb50878-2013', [wCur105, wClosingF105]) === true;
    const main105 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const swFn105 = (srcMatch(main105, /function switchStandardForWindow[\s\S]*?\n\}/) || [''])[0];
    const nwFn105 = (srcMatch(main105, /function newStandardWindow[\s\S]*?\n\}/) || [''])[0];
    const ruFn105 = (srcMatch(main105, /function reuseWindowForStd[\s\S]*?\n\}/) || [''])[0];
    const lvFn105 = (srcMatch(main105, /function liveWinsOfStd[\s\S]*?\n\}/) || [''])[0];
    const unknownStdOk105 = srcHas(swFn105, "const target = STANDARDS.get(APP_DIR, p.stdId);") &&
      srcHas(swFn105, "没有安装这个规范包") && !srcHas(swFn105, "manifestOf(p.stdId)") &&
      srcHas(nwFn105, "const target = STANDARDS.get(APP_DIR, p.stdId);") &&
      srcHas(nwFn105, "没有安装这个规范包") && !srcHas(nwFn105, "manifestOf(p.stdId)") &&
      srcHas(ruFn105, "const sd = STANDARDS.get(APP_DIR, stdId);") &&
      srcHas(lvFn105, "WIN_POLICY.isLiveWindow(w)");
    const ok105 = !!(matModeOk105 && sigOk105 && closePolicyOk105 && unknownStdOk105);
    report('工业材料汇总表口径、Word 特征编号优先、未知规范拒绝、关闭中窗口排除',
      ok105, JSON.stringify({ matModeOk105, sigOk105, closePolicyOk105, unknownStdOk105, detPhrase105, detNumPrio105, detIndCode105 }));
  } catch (e105) {
    report('本轮四项修复回归', false, String(e105 && e105.stack || e105));
  }

  /* 106. 临时窗不升级假持久窗；默认文件名按规范+项目名；打开/路由异步读取；双入口菜单异步竞态 */
  let w106a = null, w106b = null;
  const prev106 = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock };
  try {
    const STDA106 = require(path.join(ROOT, 'desktop', 'standards.js'));
    const main106 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const app106 = readAppSource();
    const ind106 = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const stdSrc106 = fs.readFileSync(path.join(ROOT, 'desktop', 'standards.js'), 'utf8');

    const reuseFn106 = (srcMatch(main106, /function reuseWindowForStd[\s\S]*?\n\}/) || [''])[0];
    const swFn106 = (srcMatch(main106, /function switchStandardForWindow[\s\S]*?\n\}/) || [''])[0];
    const reuseOk106 = srcHas(reuseFn106, "const persistNext = WIN_POLICY.nextPersistOnSwitch(w, sd.id, Array.from(wins));") &&
      srcHas(reuseFn106, "if (persistNext && !w.__defaultSession) {") &&
      srcHas(reuseFn106, "createWindow({ stdId: sd.id, persist: true, bounds: cloneBounds(w, false, { keepMax: true }) })") &&
      srcHas(reuseFn106, "return nw;") && !srcHas(reuseFn106, "w.__persist = true") &&
      srcHas(swFn106, "if (sw !== w) return { ok: true, reloaded: false, sameWindow: false, newWindow: true, targetStdId: target.id };");

    const nameOk106 = STDA106.defaultReportFileName('gb50378-2024', '测试项目') === '测试项目-绿色建筑自评估.gbr' &&
      STDA106.defaultReportFileName('gb50878-2013', '测试/项目:*?') === '测试 项目-绿色工业建筑自评估.gbr' &&
      STDA106.defaultReportFileName('gb50378-2024', '') === '绿色建筑自评估.gbr' &&
      STDA106.defaultReportFileName('gb50878-2013', '  ..CON... ') === '绿色工业建筑自评估.gbr' &&
      STDA106.defaultReportFileName('gb50878-2013', '工业项目') === '工业项目-绿色工业建筑自评估.gbr';
    const saveBlk106 = main106.slice(main106.indexOf("ipcMain.handle('save-project'"), main106.indexOf("ipcMain.handle('file:release'"));
    const saveDefaultOk106 = srcHas(saveBlk106, "STANDARDS.defaultReportFileName(wSave && wSave.__stdId, payload && payload.projectName)") &&
      !srcHas(saveBlk106, "defaultPath: path.join(app.getPath('documents'), '绿色建筑自评估.gbr')");
    const payloadOk106 = srcRe(app106, /projectName:\s*String\(\(myDoc && myDoc\.S && myDoc\.S\.project && myDoc\.S\.project\.name\)/) &&
      srcRe(app106, /projectName:\s*String\(\(stt && stt\.project && stt\.project\.name\)/) &&
      (srcMatch(ind106, /projectName:\s*String\(\(d\.state && d\.state\.project/g) || []).length === 2;

    const readFn106 = (srcMatch(main106, /async function readReportFileChecked[\s\S]*?\n\}/) || [''])[0];
    const asyncOk106 = srcHas(readFn106, "async function readReportFileChecked") &&
      srcHas(readFn106, "await fs.promises.stat(abs)") &&
      srcHas(readFn106, "await fs.promises.readFile(abs, 'utf8')") &&
      !srcHas(readFn106, "readFileSync") &&
      srcHas(main106, "async function routeOpenReport") &&
      srcHas(main106, "try { rd = await readReportFileChecked(abs); }") &&
      srcHas(main106, "const rt = await routeOpenReport(target, wSrc, {})") &&
      (srcMatch(main106, /const rt = await routeOpenReport\(abs, w, \{\}\)/g) || []).length === 2 &&
      srcHas(main106, "return await routeOpenReport(fp, null, {})") &&
      main106.includes('const r = await readReportFileChecked(fp);') &&
      main106.includes('const rd = await readReportFileChecked(startupFile);');

    const menuStaticOk106 = app106.includes('var menuReqSeq = 0;') &&
      app106.includes('if (req !== menuReqSeq) return;') &&
      ind106.includes('var menuSeqInd = 0;') && ind106.includes('menuSeqInd++;') &&
      (srcMatch(ind106, /if \(req !== menuSeqInd\) return;/g) || []).length === 2;
    const commentOk106 = stdSrc106.includes('当前内置 GB/T 50378-2019（2024 年版）与 GB/T 50878-2013') &&
      !stdSrc106.includes('阶段 1 只内置');

    let listResolvers106 = [];
    try { ipcMain.removeHandler('standard:list'); } catch (eL0) { }
    ipcMain.handle('standard:list', () => new Promise(function (resolve) { listResolvers106.push(resolve); }));
    const list106 = {
      ok: true, current: 'gb50378-2024', standards: [
        { id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', shortName: 'GB/T 50378', current: true, open: true },
        { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）', shortName: 'GB/T 50878', current: false, open: false }
      ]
    };
    async function raceMenu106(win) {
      listResolvers106 = [];
      await win.webContents.executeJavaScript("document.getElementById('stdName').click(); document.getElementById('btnNewPick').click(); true", true);
      for (let i = 0; i < 60 && listResolvers106.length < 2; i++) await new Promise(r => setTimeout(r, 20));
      if (listResolvers106.length < 2) return { err: 'resolvers=' + listResolvers106.length };
      listResolvers106[0](list106);
      await new Promise(r => setTimeout(r, 60));
      const afterFirst = await win.webContents.executeJavaScript("({stdHidden: document.getElementById('stdMenu').hidden, newHidden: document.getElementById('newMenu').hidden})", true);
      listResolvers106[1](list106);
      await new Promise(r => setTimeout(r, 80));
      const vis = await win.webContents.executeJavaScript("({stdHidden: document.getElementById('stdMenu').hidden, newHidden: document.getElementById('newMenu').hidden})", true);
      await win.webContents.executeJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true", true);
      await new Promise(r => setTimeout(r, 40));
      const hid = await win.webContents.executeJavaScript("({stdHidden: document.getElementById('stdMenu').hidden, newHidden: document.getElementById('newMenu').hidden})", true);
      return { afterFirst: afterFirst, vis: vis, hid: hid };
    }
    mocks.autoGetMock = async () => ({ ok: false, local: true });
    mocks.autoPatchMock = async () => ({ ok: false, local: true });
    mocks.autoSetMock = async () => ({ ok: false, local: true });
    w106a = new BrowserWindow({
      show: false, width: 900, height: 600,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-106-menu-a' }
    });
    await w106a.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1100));
    const race503106 = await raceMenu106(w106a);

    const indStd106 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10602, loadGen: 1, persist: true, defaultSession: true, standard: indStd106 });
    w106b = new BrowserWindow({
      show: false, width: 900, height: 600,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-106-menu-b' }
    });
    await w106b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1300));
    const raceInd106 = await raceMenu106(w106b);
    const raceOk106 = !!(race503106 && race503106.afterFirst && race503106.afterFirst.stdHidden === true && race503106.afterFirst.newHidden === true &&
      race503106.vis && race503106.vis.stdHidden === true && race503106.vis.newHidden === false &&
      race503106.hid && race503106.hid.stdHidden === true && race503106.hid.newHidden === true &&
      raceInd106 && raceInd106.afterFirst && raceInd106.afterFirst.stdHidden === true && raceInd106.afterFirst.newHidden === true &&
      raceInd106.vis && raceInd106.vis.stdHidden === true && raceInd106.vis.newHidden === false &&
      raceInd106.hid && raceInd106.hid.stdHidden === true && raceInd106.hid.newHidden === true);
    const ok106 = !!(reuseOk106 && nameOk106 && saveDefaultOk106 && payloadOk106 && asyncOk106 && menuStaticOk106 && commentOk106 && raceOk106);
    report('临时窗不升级假持久窗、默认文件名按规范+项目名、打开/路由异步读取、双入口菜单异步竞态',
      ok106, JSON.stringify({ reuseOk106, nameOk106, saveDefaultOk106, payloadOk106, asyncOk106, menuStaticOk106, commentOk106, raceOk106, race503106, raceInd106 }));
  } catch (e106) {
    report('临时窗/默认文件名/异步读取/菜单竞态回归', false, String(e106 && e106.stack || e106));
  } finally {
    try { ipcMain.removeHandler('standard:list'); } catch (eL1) { }
    mocks.autoGetMock = prev106.get; mocks.autoPatchMock = prev106.patch; mocks.autoSetMock = prev106.set;
    mocks.winContextMock = null;
    try { if (w106a && !w106a.isDestroyed()) w106a.destroy(); } catch (e0) { }
    try { if (w106b && !w106b.isDestroyed()) w106b.destroy(); } catch (e0) { }
  }

  /* 107. 工业 3.1.1～3.1.6 基本规定按模板合并：总览/详情/导航/搜索/材料汇总单条呈现，旧链接兼容 */
  let w107 = null;
  let capMat107 = null, capSz107 = null;
  try {
    const indStd107 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10701, loadGen: 1, persist: true, defaultSession: true, standard: indStd107 });
    w107 = new BrowserWindow({
      show: false, width: 1180, height: 860,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-107-basic-merge' }
    });
    await w107.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1400));
    const exec107 = (code) => w107.webContents.executeJavaScript(code, true);

    const home107 = await exec107(`(function(){
      var items=[].slice.call(document.querySelectorAll('#view .ind-basic-item'));
      return { n: items.length, go: items[0] ? items[0].getAttribute('data-go') : '', txt: items[0] ? items[0].innerText : '',
        hasSeparate: items.some(function(a){ return /#\\/c\\/3\\/3\\.1\\.[2-6]$/.test(a.getAttribute('data-go') || ''); }) };
    })()`);
    const homeOk107 = home107.n === 1 && home107.go === '#/c/3/3.1.1' &&
      /3\.1\.1～3\.1\.6/.test(home107.txt || '') && /六条合并填写/.test(home107.txt || '') && home107.hasSeparate === false;

    await exec107(`(function(){ var a=document.querySelector('#view .ind-basic-merged'); if(a) a.click(); return !!a; })()`);
    await new Promise(r => setTimeout(r, 200));
    const merged107 = await exec107(`(function(){
      var ta=document.querySelector('textarea[data-b="ev"]');
      var ai=[].slice.call(document.querySelectorAll('.ind-att-list input[data-batt]'));
      if(ta){ ta.value='合并要点107'; ta.dispatchEvent(new Event('input',{bubbles:true})); }
      if(ai.length){ ai[0].value='合并材料107'; ai[0].dispatchEvent(new Event('input',{bubbles:true})); }
      var ids=[].slice.call(document.querySelectorAll('#view .ind-itemlist li')).map(function(li){
        var b=li.querySelector('b'); return b ? b.textContent : '';
      });
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      var mats=[].slice.call(document.querySelectorAll('#view .ind-matlist li')).map(function(li){ return li.textContent; });
      var hds=[].slice.call(document.querySelectorAll('#view .card-hd h2')).map(function(x){ return x.textContent; });
      return { hash:location.hash, no:(document.querySelector('.clause-top .no')||{}).textContent||'',
        title:(document.querySelector('.clause-title')||{}).innerText||'', ids:ids, n:ai.length, ta:!!ta,
        prev:!!document.getElementById('btnPrev'), next:!!document.getElementById('btnNext'),
        back:!!document.querySelector('#btnBack[data-go="#/"]'),
        expBtn:!!document.getElementById('btnExp') && !!document.getElementById('btnExp2'),
        expLinks:[].slice.call(document.querySelectorAll('#view .ind-itemlist a[data-go$="/exp"]')).map(function(a){return a.textContent;}).join('|'),
        mats:mats, hds:hds,
        basic:st.basic||{} };
    })()`);
    const mergedOk107 = merged107.hash === '#/c/3/3.1.1' && merged107.no === '3.1.1～3.1.6' &&
      /六条合并/.test(merged107.title || '') && merged107.ids.join(',') === '3.1.1,3.1.2,3.1.3,3.1.4,3.1.5,3.1.6' &&
      merged107.n === 13 && merged107.ta && !merged107.prev && !merged107.next && merged107.back &&
      merged107.basic.ev === '合并要点107' && merged107.basic.att === '合并材料107' &&
      merged107.hds.indexOf('1 评价要点：') >= 0 && merged107.hds.indexOf('2 证明材料：') >= 0 &&
      merged107.hds.indexOf('3 实际提交材料：') >= 0 && merged107.mats.length === 12 &&
      /项目建设用地规划许可证/.test(merged107.mats[0] || '') && /控制性详细规划文件/.test(merged107.mats[11] || '') &&
      merged107.expBtn === true && merged107.expLinks === '条文说明与细则|条文说明与细则|条文说明与细则|条文说明与细则|条文说明与细则|条文说明与细则';

    await exec107(`(function(){ var b=document.getElementById('btnExp2'); if(b) b.click(); return !!b; })()`);
    await new Promise(r => setTimeout(r, 220));
    const expBtn107 = await exec107(`(function(){
      var img=document.querySelector('.exp-wrap .tx-pg img');
      var txt=(document.querySelector('.exp-wrap')||{}).innerText||'';
      var secs=[].slice.call(document.querySelectorAll('.exp-basic-sec')).map(function(x){return x.getAttribute('data-bid');});
      var toc=[].slice.call(document.querySelectorAll('.exp-basic-jump')).map(function(x){return x.getAttribute('data-exp-jump');});
      return { hash:location.hash, id:(document.querySelector('.exp-id')||{}).textContent||'',
        src:img?(img.getAttribute('src')||''):'', hasTx:!!img, secs:secs.join(','),
        hasEx:/条文原文/.test(txt) && /技术细则/.test(txt) && txt.length > 200 && /3\.1\.6/.test(txt),
        mid:((document.querySelector('.exp-nav.mid')||{}).textContent||'') };
    })()`);
    const expBtnOk107 = expBtn107.hash === '#/c/3/3.1.1/exp' && expBtn107.id === '3.1.1～3.1.6' &&
      expBtn107.hasTx && /tx\/gb50878\/c\/3\.1\.1_1\.webp/.test(expBtn107.src || '') && expBtn107.hasEx &&
      expBtn107.secs === '3.1.1,3.1.2,3.1.3,3.1.4,3.1.5,3.1.6' &&
      /返回基本规定\s*3\.1\.1～3\.1\.6/.test(expBtn107.mid || '');

    await exec107(`location.hash='#/c/3/3.1.6'; true`);
    await new Promise(r => setTimeout(r, 180));
    const legacyA107 = await exec107(`({ hash:location.hash, no:(document.querySelector('.clause-top .no')||{}).textContent||'',
      ev:(document.querySelector('textarea[data-b="ev"]')||{}).value||'',
      att:(document.querySelector('.ind-att-list input[data-batt="0"]')||{}).value||'' })`);
    await exec107(`location.hash='#/c/3.1.2'; true`);
    await new Promise(r => setTimeout(r, 180));
    const legacyB107 = await exec107(`({ hash:location.hash, no:(document.querySelector('.clause-top .no')||{}).textContent||'',
      ev:(document.querySelector('textarea[data-b="ev"]')||{}).value||'' })`);
    const legacyOk107 = legacyA107.hash === '#/c/3/3.1.1' && legacyA107.no === '3.1.1～3.1.6' &&
      legacyA107.ev === '合并要点107' && legacyA107.att === '合并材料107' &&
      legacyB107.hash === '#/c/3/3.1.1' && legacyB107.no === '3.1.1～3.1.6' && legacyB107.ev === '合并要点107';

    await exec107(`(function(){ var a=[].slice.call(document.querySelectorAll('#view .ind-itemlist a[data-go]')).filter(function(x){ return /3\\.1\\.6\\/exp$/.test(x.getAttribute('data-go')||''); })[0]; if(a) a.click(); return !!a; })()`);
    await new Promise(r => setTimeout(r, 220));
    const exp107 = await exec107(`(function(){ var mid=document.querySelector('.exp-nav.mid'); return {
      hash:location.hash, id:(document.querySelector('.exp-id')||{}).textContent||'',
      secs:document.querySelectorAll('.exp-basic-sec').length,
      badges:document.querySelectorAll('.exp-basic-hd,.exp-basic-no').length,
      mid:(mid||{}).textContent||'', midGo:(mid && mid.getAttribute('data-go'))||'' }; })()`);
    const expOk107 = exp107.hash === '#/c/3/3.1.6/exp' && exp107.id === '3.1.1～3.1.6' && exp107.secs === 6 && exp107.badges === 0 &&
      /返回基本规定\s*3\.1\.1～3\.1\.6/.test(exp107.mid || '') && exp107.midGo === '#/c/3/3.1.1';
    await exec107(`(function(){ var b=document.querySelector('.exp-nav.mid'); if(b) b.click(); return !!b; })()`);
    await new Promise(r => setTimeout(r, 180));
    const expBack107 = await exec107(`location.hash`);

    await exec107(`(function(){ location.hash='#/'; var b=document.getElementById('btnSearch'); if(b) b.click();
      var inp=document.getElementById('srchInput'); inp.value='3.1.6'; inp.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    await new Promise(r => setTimeout(r, 120));
    const search107 = await exec107(`(function(){ var items=[].slice.call(document.querySelectorAll('#srchList .sr-i'));
      return { n:items.length, no:(items[0] && items[0].querySelector('.sr-no')||{}).textContent||'', tx:items[0] ? items[0].innerText : '' }; })()`);
    const searchOk107 = search107.n === 1 && search107.no === '3.1.1～3.1.6' && /基本规定/.test(search107.tx || '');
    await exec107(`(function(){ var inp=document.getElementById('srchInput'); inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return true; })()`);
    await new Promise(r => setTimeout(r, 220));
    const searchNav107 = await exec107(`({ hash:location.hash, no:(document.querySelector('.clause-top .no')||{}).textContent||'',
      closed:(document.getElementById('srch')||{}).hidden, ev:(document.querySelector('textarea[data-b="ev"]')||{}).value||'' })`);
    const searchNavOk107 = searchNav107.hash === '#/c/3/3.1.1' && searchNav107.no === '3.1.1～3.1.6' &&
      searchNav107.closed === true && searchNav107.ev === '合并要点107';

    mocks.exportIndShenzhenMock = (payload) => { capSz107 = payload || {}; return { ok: false, canceled: true }; };
    await exec107(`(function(){ var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      st.project.name='合并测试项目'; st.c['4.1.1']={ score: 6, ev: '合并测试要点', att:'设计图纸' }; window.GBIndApp.route(); return true; })()`);
    await new Promise(r => setTimeout(r, 120));
    await exec107(`(function(){ var b=document.getElementById('btnReport'); if(b) b.click();
      var m=document.querySelector('#exportMenu [data-export="shenzhen"]'); if(m) m.click(); return !!(m && m.style.display !== 'none'); })()`);
    await new Promise(r => setTimeout(r, 220));
    await exec107(`(function(){ var pre=document.getElementById('pre'), go=document.getElementById('preGo'); if(pre && !pre.hidden && go && go.style.display !== 'none'){ go.click(); return true; } return false; })()`);
    await new Promise(r => setTimeout(r, 260));
    const matOk107 = !!(capSz107 && capSz107.data && capSz107.data.clauses && capSz107.data.clauses['4.1.1'] &&
      capSz107.data.clauses['4.1.1'].measure === '合并测试要点' &&
      Array.isArray(capSz107.data.clauses['4.1.1'].materials) && capSz107.data.clauses['4.1.1'].materials.indexOf('设计图纸') >= 0);

    const ok107 = !!(homeOk107 && mergedOk107 && expBtnOk107 && legacyOk107 && expOk107 && expBack107 === '#/c/3/3.1.1' &&
      searchOk107 && searchNavOk107 && matOk107);
    report('GB/T 50878 基本规定 3.1.1～3.1.6 按模板合并为单条目（总览/详情/条文说明与细则/旧链接/搜索/专篇导出）',
      ok107, JSON.stringify({ homeOk107, home107, mergedOk107, merged107, expBtnOk107, expBtn107, legacyA107, legacyB107, exp107, expBack107,
        searchOk107, search107, searchNavOk107, matOk107, capSz107: capSz107 && capSz107.data && capSz107.data.clauses }));
  } catch (e107) {
    report('GB/T 50878 基本规定合并条目回归', false, String(e107 && e107.stack || e107));
  } finally {
    mocks.exportIndMaterialsMock = null;
    mocks.exportIndShenzhenMock = null;
    mocks.winContextMock = null;
    try { if (w107 && !w107.isDestroyed()) w107.destroy(); } catch (e0) { }
  }

  /* 108. 工业实际提交材料行支持增减行、序号可编辑，且状态/导出保留自定义编号 */
  let w108 = null;
  try {
    const vm108 = require('vm');
    const ctx108 = { window: {} };
    vm108.createContext(ctx108);
    vm108.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'), ctx108);
    const D108 = ctx108.window.GB_DATA;
    const I108 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const indStd108 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10801, loadGen: 1, persist: true, defaultSession: true, standard: indStd108 });
    w108 = new BrowserWindow({
      show: false, width: 1180, height: 860,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-108-att-rows' }
    });
    await w108.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1400));
    const exec108 = (code) => w108.webContents.executeJavaScript(code, true);

    await exec108(`location.hash='#/c/4/4.1.1'; true`);
    await new Promise(r => setTimeout(r, 180));
    const before108 = await exec108(`(function(){
      var nos=[].slice.call(document.querySelectorAll('.ind-att-list .ind-att-no-in')).map(function(x){return x.value;});
      var ins=[].slice.call(document.querySelectorAll('.ind-att-list input[data-att]'));
      var ops=[].slice.call(document.querySelectorAll('.ind-att-del')).map(function(x){return x.textContent;});
      var adds=[].slice.call(document.querySelectorAll('.ind-att-add')).map(function(x){return x.textContent;});
      return { n:ins.length, nos:nos.join(','), adds:adds.join(''), ops:ops.join(''),
        tbl:!!document.querySelector('table.tbl.ev-tbl.ind-att-tbl'),
        th:[].slice.call(document.querySelectorAll('.ind-att-tbl thead th')).map(function(x){return x.textContent;}).join('|') };
    })()`);
    const beforeOk108 = before108.n === 7 && before108.nos === '1,2,3,4,5,6,7' &&
      before108.adds === '＋＋＋＋＋＋＋' && before108.ops === '✕✕✕✕✕✕✕' &&
      before108.tbl === true && before108.th === '序号|实际提交材料';

    await exec108(`(function(){
      var nos=[].slice.call(document.querySelectorAll('.ind-att-no-in'));
      var ins=[].slice.call(document.querySelectorAll('.ind-att-list input[data-att]'));
      nos[0].value='1.1'; nos[0].dispatchEvent(new Event('input',{bubbles:true}));
      nos[1].value='2.1'; nos[1].dispatchEvent(new Event('input',{bubbles:true}));
      ins[0].value='设计说明'; ins[0].dispatchEvent(new Event('input',{bubbles:true}));
      ins[1].value='规划许可证'; ins[1].dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('.ind-att-add[data-row="1"]').click();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 180));
    const afterAdd108 = await exec108(`(function(){
      var ins=[].slice.call(document.querySelectorAll('.ind-att-list input[data-att]'));
      if (ins[2]) { ins[2].value='新增材料'; ins[2].dispatchEvent(new Event('input',{bubbles:true})); }
      var nos=[].slice.call(document.querySelectorAll('.ind-att-no-in')).map(function(x){return x.value;});
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.c['4.1.1'];
      return { n:ins.length, nos:nos.join(','), att:st.att, attCount:st.attCount, attNos:(st.attNos||[]).slice() };
    })()`);
    const addOk108 = afterAdd108.n === 8 && afterAdd108.attCount === 8 &&
      afterAdd108.nos === '1.1,2.1,3,4,5,6,7,8' && afterAdd108.attNos.join(',') === '1.1,2.1,3,4,5,6,7,8' &&
      afterAdd108.att.split('\n')[2] === '新增材料';

    await exec108(`(function(){ var dels=[].slice.call(document.querySelectorAll('.ind-att-del')); if(dels[1]) dels[1].click(); return true; })()`);
    await new Promise(r => setTimeout(r, 180));
    const afterDel108 = await exec108(`(function(){
      var ins=[].slice.call(document.querySelectorAll('.ind-att-list input[data-att]'));
      var nos=[].slice.call(document.querySelectorAll('.ind-att-no-in')).map(function(x){return x.value;});
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      return { n:ins.length, nos:nos.join(','), row0:ins[0]?ins[0].value:'', row1:ins[1]?ins[1].value:'',
        att:st.c['4.1.1'].att, attCount:st.c['4.1.1'].attCount, attNos:(st.c['4.1.1'].attNos||[]).slice(), state:JSON.parse(JSON.stringify(st)) };
    })()`);
    const delOk108 = afterDel108.n === 7 && afterDel108.attCount === 7 &&
      afterDel108.nos === '1.1,2,3,4,5,6,7' && afterDel108.attNos.join(',') === '1.1,2,3,4,5,6,7' &&
      afterDel108.row0 === '设计说明' && afterDel108.row1 === '新增材料';

    const loc411att108 = D108.meta.loc.clauses['4.1.1'].att;
    const fill411_108 = I108.buildFills(afterDel108.state, D108).find(function (f) { return f.t === 'cellAttRows' && f.l === loc411att108; }) || {};
    const rows411_108 = Array.isArray(fill411_108.rows) ? fill411_108.rows : [];
    const norm108 = I108.normalizeState(afterDel108.state);
    const pg108 = I108.parseGbr(I108.serializeState(afterDel108.state));
    const persist108 = rows411_108.length === 7 && rows411_108[0] === '1.1 设计说明' && rows411_108[1] === '2 新增材料' &&
      norm108.c['4.1.1'].attCount === 7 && norm108.c['4.1.1'].attNos.join(',') === '1.1,2,3,4,5,6,7' &&
      pg108.ok && pg108.state.c['4.1.1'].attCount === 7 && pg108.state.c['4.1.1'].attNos[1] === '2';

    await exec108(`location.hash='#/c/3/3.1.1'; true`);
    await new Promise(r => setTimeout(r, 180));
    const basicBefore108 = await exec108(`(function(){
      var nos=[].slice.call(document.querySelectorAll('.ind-att-no-in')).map(function(x){return x.value;});
      return { n:nos.length, last:nos[nos.length-1]||'', dels:document.querySelectorAll('.ind-att-del').length, add:!!document.querySelector('.ind-att-add') };
    })()`);
    await exec108(`(function(){ document.querySelector('.ind-att-add[data-row="12"]').click(); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const basicAdd108 = await exec108(`(function(){
      var nos=[].slice.call(document.querySelectorAll('.ind-att-no-in')).map(function(x){return x.value;});
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.basic;
      return { n:nos.length, last:nos[nos.length-1]||'', attCount:st.attCount, attNos:(st.attNos||[]).slice() };
    })()`);
    await exec108(`(function(){ var b=document.querySelector('.ind-att-del[data-row="13"]'); if(b) b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const basicDel108 = await exec108(`(function(){
      var nos=[].slice.call(document.querySelectorAll('.ind-att-no-in')).map(function(x){return x.value;});
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.basic;
      return { n:nos.length, last:nos[nos.length-1]||'', attCount:st.attCount };
    })()`);
    const basicOk108 = basicBefore108.n === 13 && basicBefore108.last === '13' && basicBefore108.dels === 13 && basicBefore108.add &&
      basicAdd108.n === 14 && basicAdd108.last === '14' && basicAdd108.attCount === 14 && basicAdd108.attNos[13] === '14' &&
      basicDel108.n === 13 && basicDel108.last === '13' && basicDel108.attCount === 13;

    const ok108 = !!(beforeOk108 && addOk108 && delOk108 && persist108 && basicOk108);
    report('GB/T 50878 实际提交材料行支持增减行与序号可编辑（条文/基本规定/保存/导出）', ok108,
      JSON.stringify({ beforeOk108, before108, addOk108, afterAdd108, delOk108, afterDel108: Object.assign({}, afterDel108, { state: undefined }),
        fill411_108, persist108, basicOk108, basicBefore108, basicAdd108, basicDel108 }));
  } catch (e108) {
    report('GB/T 50878 实际提交材料增减行/可编辑序号回归', false, String(e108 && e108.stack || e108));
  } finally {
    mocks.winContextMock = null;
    try { if (w108 && !w108.isDestroyed()) w108.destroy(); } catch (e0) { }
  }

  /* 109. GB/T 50878 表 1 导出修复、数据完整度、每款分值与 4.4.6 设计阶段识别 */
  try {
    const sb109 = { window: {} };
    new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'))(sb109.window);
    const D109 = sb109.window.GB_DATA;
    const I109 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const R109 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'rules.js'));
    const by109 = Object.create(null);
    D109.clauses.forEach(c => { by109[c.id] = c; });
    const st109 = I109.emptyState();
    st109.project.name = '赛意法微电子厂房';
    st109.c['5.2.10'] = { na: true }; /* 第 5 章项目不参评 0.6 分 */
    const fills109 = I109.buildFills(st109, D109);
    const t1TitleFill = fills109.find(f => f.t === 'paraByText' && /表1/.test(f.old) && /赛意法微电子厂房/.test(f.v));
    const tc44Fill = fills109.find(f => f.t === 'text' && f.l === 44);
    const tc53Fill = fills109.find(f => f.t === 'text' && f.l === 53);
    const grayTcs = [39, 42, 46, 48, 50, 51, 52];
    const grayWritten = grayTcs.filter(tc => fills109.some(f => f.t === 'text' && f.l === tc));
    const T109 = I109.totals(st109, D109);
    const t1FixOk = !!t1TitleFill && !/单击此处输入文字/.test(t1TitleFill.v) &&
      !!tc44Fill && Number(tc44Fill.v) === Number((T109.designNA + T109.projectNA).toFixed(1)) &&
      !tc53Fill && grayWritten.length === 0;

    const rangeClauses109 = D109.clauses.filter(c => c.type !== 'basic' && !c.preNo && c.scoreMin != null && c.scoreMax != null && c.scoreMin !== c.scoreMax);
    const itemScoresOk = rangeClauses109.length === 35 && rangeClauses109.every(c => Array.isArray(c.itemScores) && Array.isArray(c.items) && c.itemScores.length === c.items.length);
    const subLinesCnt = D109.clauses.filter(c => String(c.title || '').indexOf('\n') >= 0).length;
    const dataCompleteOk = by109['4.4.6'].materials.length === 2 &&
      by109['5.1.1'].materials.length === 5 &&
      by109['5.2.4'].materials.length === 2 &&
      by109['9.1.5'].materials.length === 3 &&
      ['10.3.1', '10.3.2', '10.3.3'].every(id => Array.isArray(by109[id].ex) && by109[id].ex.length >= 1) &&
      subLinesCnt >= 26 && by109['4.1.2'].title.indexOf('的的') < 0 &&
      itemScoresOk && Array.isArray(by109['4.3.3'].notes) && by109['4.3.3'].notes.some(n => /第1款/.test(n)) &&
      by109['4.3.3'].options.join('/') === '0/0.5/0.7' &&
      by109['4.2.2'].itemScores[0] === '基本要求' && by109['5.2.5'].itemScores[0] === '基本要求' && by109['5.2.7'].itemScores[0] === '基本要求';

    const r446Design = R109.recognize('场地景观设计采用乔木、灌木、草坪相结合的复层绿化方式。', D109);
    const r446DesignWithLiveWord = R109.recognize('场地采用乔木、灌木、草坪复层绿化，应保证苗木成活率。', D109);
    const r446DupGrass = R109.recognize('场地绿化采用乔木、草地和草坪，绿植成活率95%。', D109);
    const r446Neg = R109.recognize('场地未采用乔木、灌木、草坪复层绿化。', D109);
    const r446Split = R109.recognize('场地种植乔木。\n道路两侧配置灌木。\n空地铺设草坪。', D109);
    const r636Neg = R109.recognize('生产用水采用非传统水源比例不足30%。', D109);
    const r637Neg = R109.recognize('绿化用水非传统水源利用率低于50%。', D109);
    const r636Cross = R109.recognize('生产用水100%采用非传统水源。景观用水未全部采用非传统水源。', D109);
    const r811Neg = R109.recognize('尚未取得本项目环境影响报告书的批复。', D109);
    const rProj109 = R109.extractProject('项目名称：待填\n项目名称：赛意法智能厂房');
    const r446Ok = !!(r446Design.updates['4.4.6'] && r446Design.updates['4.4.6'].score === 0.5) &&
      !!(r446DesignWithLiveWord.updates['4.4.6'] && r446DesignWithLiveWord.updates['4.4.6'].score === 0.5) &&
      !!(r446DupGrass.updates['4.4.6'] && r446DupGrass.updates['4.4.6'].score == null) &&
      !r446Neg.updates['4.4.6'] && !r446Split.updates['4.4.6'] &&
      !!(r636Neg.updates['6.3.6'] && r636Neg.updates['6.3.6'].score === 0) &&
      !!(r637Neg.updates['6.3.7'] && r637Neg.updates['6.3.7'].score === 0) &&
      !!(r636Cross.updates['6.3.6'] && r636Cross.updates['6.3.6'].score === 0.6) &&
      !r811Neg.updates['8.1.1'] &&
      rProj109.name === '赛意法智能厂房';

    report('GB/T 50878 表 1 导出修复、数据完整度（子款/每款分值/材料/说明）与 4.4.6 设计阶段规则',
      !!(t1FixOk && dataCompleteOk && r446Ok),
      JSON.stringify({ t1FixOk, tc44Fill, tc53Fill, grayWritten, dataCompleteOk, subLinesCnt, itemScoresOk, r446Ok, r446Design: r446Design.updates['4.4.6'] }));
  } catch (e109) {
    report('GB/T 50878 表 1 导出与数据完整度回归', false, String(e109 && e109.stack || e109));
  }

  /* 110. 双规范 PDF 复制粘贴智能合并断行（A 自动 + B 手动按钮） */
  try {
    const TC110 = require(path.join(ROOT, 'app', 'text-clean.js'));
    const pdfRaw110 = [
      '项目概况：深圳赛意法微电子有限公司改扩建项目位于广东省深圳市福田区桃花林 16 号；总建筑面',
      '积:87272.53 平方米,已建规定建筑面积:35839.69 平方米。',
      '产业政策：福田保税区的功能定位为：以国际贸易为龙头、仓储物流为基础，大力',
      '发展先进工业。',
      '1. 本次申报建筑面积为 51432.53 ㎡，计容积率建',
      '筑面积 37750.35 ㎡。',
      '',
      '工业综合能耗：本项目工业单位产值能耗为 0.163kgce/千个引脚。'
    ].join('\n');
    const merged110 = TC110.mergePdfLineBreaks(pdfRaw110);
    const lines110 = merged110.split('\n');
    const indent110 = TC110.mergePdfLineBreaks('  第一段空两格，总建筑面\n积约\n12500 m2，投资\n1.25 万元，面积\n51432.53 ㎡，能耗\n0.163 kgce。\n4.2 节地与室外环境\n4.1.1 符合规划。\n　　第二段全角空两格：“采用雨水回用。”\n  第三段空两格。');
    const indentLines110 = indent110.split('\n');
    const indentOk110 = indentLines110.length === 5 &&
      indentLines110[0] === '  第一段空两格，总建筑面积约12500 m2，投资1.25 万元，面积51432.53 ㎡，能耗0.163 kgce。' &&
      indentLines110[1] === '4.2 节地与室外环境' &&
      indentLines110[2] === '4.1.1 符合规划。' &&
      indentLines110[3] === '　　第二段全角空两格：“采用雨水回用。”' &&
      indentLines110[4] === '  第三段空两格。';
    const list110 = '建筑设计总说明\n绿色建筑专篇\n节能计算书';
    const checkList110 = '项目概况：测试。\n□ 消防通道及救援场地满足要求\n☑ 绿色建筑专篇已编制\n√ 节能计算书已提供';
    const proseGuardOk = TC110.mergePdfLineBreaks(list110) === list110 && TC110.looksLikePdfWrap(list110) === false &&
      TC110.mergePdfLineBreaks(checkList110) === checkList110 && TC110.looksLikePdfWrap(checkList110) === false;
    const label110 = TC110.mergePdfLineBreaks('2）铝单板 3mm＋空气层 200mm＋水泥砂浆 15mm＋加气混凝土、泡沫混凝土(ρ=700) 200mm＋水\n泥砂浆 15mm\n外窗采用\n普通铝合金框 6mm 中透光 Low-E+12mm 空气+6 透明。');
    const labelLines110 = label110.split('\n');
    const labelOk110 = labelLines110.length === 3 && /泥砂浆 15mm$/.test(labelLines110[0]) &&
      labelLines110[1] === '外窗采用' && /^普通铝合金框 6mm 中透光 Low-E\+12mm/.test(labelLines110[2]);
    const item110 = TC110.mergePdfLineBreaks('本项目对上述电源满足以下要求:\n1 电压允许偏差满足要求。\n2 频率偏差满足要求。\n3 三相不平衡度满足要求\n4 谐波满足要求。\n5 电压波动满足要求。');
    const itemLines110 = item110.split('\n');
    const itemOk110 = itemLines110.length === 6 && itemLines110[1] === '1 电压允许偏差满足要求。' &&
      itemLines110[2] === '2 频率偏差满足要求。' && itemLines110[3] === '3 三相不平衡度满足要求' &&
      itemLines110[4] === '4 谐波满足要求。' && itemLines110[5] === '5 电压波动满足要求。';
    const numLabel110 = TC110.mergePdfLineBreaks('19 号厂房地下室开挖土方：8262x11.9=98318m3\n19 号厂房地下室回填土方：8262x11.2-7447x11.2=9128m3\n1 层 1007 办公室 0.014 0.000 0.112 达标');
    const numLabelLines110 = numLabel110.split('\n');
    const numLabelOk110 = numLabelLines110.length === 3 && /^19 号厂房地下室回填土方/.test(numLabelLines110[1]) &&
      /^1 层 1007 办公室/.test(numLabelLines110[2]);
    const calcList110 = TC110.mergePdfLineBreaks([
      '本项目场地内不存在名木古树。',
      '土方开挖回填计算',
      '19 号厂房地下室外轮廓（不含管沟）面积：7447m2',
      '考虑承台外伸尺寸及必要的施工空间，地下室外壁外扩 1.5m 为开挖空间。',
      '22 号废水站地下室回填土方：1804x6.9-1505x6.9=2063m3',
      '管沟 1 开挖：65x5.4=351m3',
      '管沟 1 回填：65x5.4-31x4.7=205m3',
      '管沟 2(连廊)开挖：128x7.1=909m3',
      '管沟 2(连廊)回填：128x7.1-71x5.2=540m3',
      '室外氮气设备区开挖：450x1.6=720m3',
      '室外氮气设备区回填：720-367x1.6=133m3'
    ].join('\n'));
    const calcListLines110 = calcList110.split('\n');
    const calcListOk110 = calcListLines110.length === 11 &&
      calcListLines110[2] === '19 号厂房地下室外轮廓（不含管沟）面积：7447m2' &&
      calcListLines110[3] === '考虑承台外伸尺寸及必要的施工空间，地下室外壁外扩 1.5m 为开挖空间。' &&
      calcListLines110[5] === '管沟 1 开挖：65x5.4=351m3' &&
      calcListLines110[7] === '管沟 2(连廊)开挖：128x7.1=909m3' &&
      calcListLines110[9] === '室外氮气设备区开挖：450x1.6=720m3' &&
      calcListLines110[10] === '室外氮气设备区回填：720-367x1.6=133m3';
    const tableRow110 = TC110.mergePdfLineBreaks([
      '本项目本次申报占地面积 6493.05 平方米。',
      '投资强度（万元/公顷） ≥3885 24193.55 是',
      '容积率 ≥1.1 1.981 是',
      '建筑系数 ≥40% 58.12% 是',
      '绿地率 ≤20% 7% 是',
      '综上，本项目投资强度、容积率、建筑密度、绿地率均满足要求。',
      '洁净生产车间 22℃ 40~65℃ 22℃ 40~65℃ 30',
      '变配电室、气动柜等设备间 <35 / <35 / /',
      '更衣室 <26 / <26 / 30'
    ].join('\n'));
    const tableRowLines110 = tableRow110.split('\n');
    const tableRowOk110 = tableRowLines110.length === 9 &&
      tableRowLines110[1] === '投资强度（万元/公顷） ≥3885 24193.55 是' &&
      tableRowLines110[2] === '容积率 ≥1.1 1.981 是' &&
      tableRowLines110[5] === '综上，本项目投资强度、容积率、建筑密度、绿地率均满足要求。' &&
      tableRowLines110[6] === '洁净生产车间 22℃ 40~65℃ 22℃ 40~65℃ 30' &&
      tableRowLines110[8] === '更衣室 <26 / <26 / 30';
    const proseColon110 = TC110.mergePdfLineBreaks(
      '生活给水系统:本次项目生产厂房用水定额 40L/(人班),办公区用水定额 50L/(人 d),生活水泵组(3 台 Q=20m3/h,H=70m,N=7.5kW 中水变频供水泵,二用一备),加压后给厂区卫生间\n' +
      '冲厕及室外绿化灌溉、道路冲洗等使用);其中本次\n' +
      '新建建筑生活日用水量:112.64m3/d，最大小时用水量 11.81m3/d。'
    );
    const proseColonOk110 = proseColon110.indexOf('\n') < 0 &&
      /卫生间冲厕及室外绿化灌溉、道路冲洗等使用\);其中本次新建建筑生活日用水量:112\.64m3\/d/.test(proseColon110);
    const cleanLogicOk = TC110.looksLikePdfWrap(pdfRaw110) === true &&
      !TC110.looksLikePdfWrap('第一段完整结束。\n第二段完整结束。') &&
      indentOk110 && proseGuardOk && labelOk110 && itemOk110 && numLabelOk110 &&
      calcListOk110 && tableRowOk110 && proseColonOk110 &&
      lines110.length === 5 &&
      /总建筑面积:87272\.53/.test(lines110[0]) &&
      /^产业政策：.*大力发展先进工业。$/.test(lines110[1]) &&
      /^1\. 本次申报.*计容积率建筑面积 37750\.35 ㎡。$/.test(lines110[2]) &&
      lines110[3] === '' &&
      /^工业综合能耗：/.test(lines110[4]);

    const uiClean50378 = await run(`(function(){
      location.hash='#/';
      var ta = document.querySelector('textarea[data-p="brief"]');
      var btn = document.querySelector('.brief-box [data-clean-ta]');
      if (!ta || !btn) return { ok:false, hasTa:!!ta, hasBtn:!!btn };
      ta.value = '本项目为工业厂房，总建筑面\\n积为 3.2 万㎡。\\n1. 地上 12 层，建筑高\\n度 49.5m。';
      ta.dispatchEvent(new Event('input', { bubbles:true }));
      btn.click();
      return { ok:true, val: ta.value, hasGlobal: !!(window.GBTextClean && window.GBTextClean.mergePdfLineBreaks) };
    })()`);
    const ui50378Ok = !!(uiClean50378 && uiClean50378.ok && uiClean50378.hasGlobal &&
      uiClean50378.val === '本项目为工业厂房，总建筑面积为 3.2 万㎡。\n1. 地上 12 层，建筑高度 49.5m。');

    report('双规范 PDF 复制粘贴智能合并断行（算法 + 50378 整理断行按钮）',
      !!(cleanLogicOk && ui50378Ok),
      JSON.stringify({ cleanLogicOk, proseGuardOk, lines110, list110, checkList110, ui50378Ok, uiClean50378 }));
  } catch (e110) {
    report('PDF 智能合并断行回归', false, String(e110 && e110.stack || e110));
  }

  /* 自动存档恢复失败提示与保护上报：坏标签跳过不崩、保留好标签、toast 警告，并把坏标签 id 上报主进程保护 */
  let wRec50378 = null, wRecInd = null;
  const prevRec = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock, protect: mocks.autoProtectMock };
  try {
    const protectCalls50378 = [], protectCallsInd = [];
    mocks.autoPatchMock = async () => ({ ok: true });
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.autoGetMock = async () => ({
      ok: true, format: 2, active: 0,
      docs: [
        { id: 'good50378', body: JSON.stringify({ project: { name: '恢复正常标签50378' }, c: {} }), sig: '', hash: '#/', scroll: 0 },
        { id: 'bad50378', body: '{bad json', sig: '', hash: '#/', scroll: 0 }
      ]
    });
    mocks.autoProtectMock = async (e, ids) => { protectCalls50378.push(ids.slice()); return { ok: true, kept: ids.slice() }; };
    mocks.winContextMock = null;
    wRec50378 = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-rec-50378' }
    });
    await wRec50378.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1400));
    const rec50378 = await wRec50378.webContents.executeJavaScript(`(function () {
      var list = window.__gbTest && window.__gbTest.docList ? window.__gbTest.docList() : [];
      var toastEl = document.getElementById('toast');
      return { n: list.length, names: list.map(function (d) { return d.name; }), notice: window.__gbRecoveryNotice || '',
        toast: toastEl ? toastEl.textContent : '', toastShow: toastEl ? toastEl.classList.contains('show') : false };
    })()`, true);
    const rec50378Ok = !!(rec50378 && rec50378.n === 1 && (rec50378.names || []).some(function (n) { return /恢复正常标签50378/.test(n); }) &&
      /无法解析/.test(rec50378.notice) && /原文件已保留/.test(rec50378.notice) && /无法解析/.test(rec50378.toast || '') && rec50378.toastShow &&
      protectCalls50378.some(function (a) { return a.indexOf('bad50378') >= 0; }));

    const IOrec = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const stRec = IOrec.emptyState();
    stRec.project.name = '恢复正常标签工业';
    mocks.autoGetMock = async () => ({
      ok: true, format: 2, active: 0,
      docs: [
        { id: 'goodInd', body: JSON.stringify(IOrec.normalizeState(stRec)), sig: '', hash: '#/', scroll: 0 },
        { id: 'badInd', body: '{bad json', sig: '', hash: '#/', scroll: 0 }
      ]
    });
    mocks.autoProtectMock = async (e, ids) => { protectCallsInd.push(ids.slice()); return { ok: true, kept: ids.slice() }; };
    const indStdRec = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 10801, persist: true, defaultSession: true, standard: indStdRec });
    wRecInd = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-rec-ind' }
    });
    await wRecInd.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1400));
    const recInd = await wRecInd.webContents.executeJavaScript(`(function () {
      var ds = window.GBIndApp ? window.GBIndApp.getDocs() : [];
      var toastEl = document.getElementById('toast');
      return { n: ds.length, names: ds.map(function (d) { return (d.state.project && d.state.project.name) || ''; }),
        notice: window.__gbRecoveryNotice || '', toast: toastEl ? toastEl.textContent : '', toastShow: toastEl ? toastEl.classList.contains('show') : false };
    })()`, true);
    const recIndOk = !!(recInd && recInd.n === 1 && (recInd.names || []).some(function (n) { return /恢复正常标签工业/.test(n); }) &&
      /无法解析/.test(recInd.notice) && /原文件已保留/.test(recInd.notice) && /无法解析/.test(recInd.toast || '') && recInd.toastShow &&
      protectCallsInd.some(function (a) { return a.indexOf('badInd') >= 0; }));
    const preRec = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const preRecOk = srcHas(preRec, "autosaveProtect:") && (srcHas(preRec, "invoke('autosave:protect'") || srcHas(preRec, "ipcRenderer.invoke('autosave:protect'"));
    report('自动存档恢复失败不静默：坏标签跳过不崩、保留好标签并 toast 警告，坏标签 id 上报主进程保护（50378+工业）',
      !!(rec50378Ok && recIndOk && preRecOk), JSON.stringify({ rec50378Ok, rec50378, recIndOk, recInd, protectCalls50378, protectCallsInd, preRecOk }));
  } catch (eRec) {
    report('自动存档恢复失败提示与保护上报回归', false, String(eRec && eRec.stack || eRec));
  } finally {
    mocks.autoGetMock = prevRec.get; mocks.autoPatchMock = prevRec.patch; mocks.autoSetMock = prevRec.set; mocks.autoProtectMock = prevRec.protect;
    mocks.winContextMock = null;
    try { if (wRec50378 && !wRec50378.isDestroyed()) wRec50378.destroy(); } catch (e0) { }
    try { if (wRecInd && !wRecInd.isDestroyed()) wRecInd.destroy(); } catch (e0) { }
  }

/* 恢复草稿保存授权回归：50378 自动存档 meta 必须带 .gbr 路径，重启后主进程能重新登记能力；
     旧清单缺 file 时用清单路径补回；旧草稿直接保存被拒时自动转「另存为」让用户重新授权一次。 */
  let wAuth = null;
  const prevAuth = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock, save: mocks.saveProjectMock };
  const patchesAuth = [], savesAuth = [];
  try {
    const bodyAuth1 = JSON.stringify({ project: { name: '恢复草稿A' }, file: 'C:/tmp/恢复草稿A.gbr', c: {}, tech: {} });
    const bodyAuth2 = JSON.stringify({ project: { name: '恢复草稿B' }, c: {}, tech: {} });
    mocks.autoGetMock = async () => ({
      ok: true, format: 2, active: 0,
      docs: [
        { id: 'dAuthA', body: bodyAuth1, sig: '', hash: '#/', scroll: 0, file: 'C:/tmp/恢复草稿A.gbr', dirty: true },
        { id: 'dAuthB', body: bodyAuth2, sig: '', hash: '#/', scroll: 0, file: 'C:/tmp/仅清单草稿B.gbr', dirty: true }
      ]
    });
    mocks.autoPatchMock = async (e, patch) => { patchesAuth.push(JSON.parse(JSON.stringify(patch))); return { ok: true }; };
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.saveProjectMock = async function (payload) {
      savesAuth.push(JSON.parse(JSON.stringify(payload || {})));
      if (savesAuth.length === 1) return { ok: false, error: '未授权的保存路径：请通过“保存/另存为”对话框选择' };
      return { ok: true, path: 'C:/tmp/另存草稿A.gbr' };
    };
    wAuth = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-autosave-file-auth' }
    });
    await wAuth.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1300));
    const recAuth = await wAuth.webContents.executeJavaScript(`(function(){
      var T = window.__gbTest;
      var ds = T.docList();
      T.docSave(false);
      return ds;
    })()`, true);
    await new Promise(r => setTimeout(r, 950));
    const afterAuth = await wAuth.webContents.executeJavaScript(`(function(){
      return { docs: window.__gbTest.docList(), toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`, true);
    const lastPatchAuth = patchesAuth[patchesAuth.length - 1] || { meta: {} };
    const docRecOk = !!(recAuth && recAuth.length === 2 && recAuth[0].file === 'C:/tmp/恢复草稿A.gbr' &&
      recAuth[1].file === 'C:/tmp/仅清单草稿B.gbr');
    const saveAsOk = savesAuth.length >= 2 && savesAuth[0].path === 'C:/tmp/恢复草稿A.gbr' &&
      savesAuth[1].path == null &&
      afterAuth && afterAuth.docs && afterAuth.docs[0].file === 'C:/tmp/另存草稿A.gbr';
    const metaFileOk = lastPatchAuth.meta && lastPatchAuth.meta.dAuthA && lastPatchAuth.meta.dAuthA.file === 'C:/tmp/另存草稿A.gbr' &&
      lastPatchAuth.meta.dAuthB && lastPatchAuth.meta.dAuthB.file === 'C:/tmp/仅清单草稿B.gbr';
    report('恢复草稿保存授权：50378 自动存档 meta 带原 .gbr 路径、旧存档从清单补回路径，未授权保存自动转另存为并记住新路径',
      !!(docRecOk && saveAsOk && metaFileOk),
      JSON.stringify({ docRecOk, saveAsOk, metaFileOk, recAuth, afterAuth, savesAuth, lastMeta: lastPatchAuth.meta }));
  } catch (eAuth) {
    report('恢复草稿保存授权回归', false, String(eAuth && eAuth.stack || eAuth));
  } finally {
    mocks.autoGetMock = prevAuth.get; mocks.autoPatchMock = prevAuth.patch; mocks.autoSetMock = prevAuth.set; mocks.saveProjectMock = prevAuth.save;
    mocks.winContextMock = null;
    try { if (wAuth && !wAuth.isDestroyed()) wAuth.destroy(); } catch (e0) { }
  }

  /* 恢复强制未保存（forcedDirty）：50378 清单缺失/损坏后主进程返回 sig:''、dirty:true，
     渲染层必须按标签保留未保存状态：启动不被记成已保存；关闭标签、退出/切换规范提示；切换并继续编辑仍为未保存；
     自动存档 meta 持久化 dirty；明确保存后才清除该标签的 forcedDirty。 */
  let wForce = null;
  let hRealForce = null;
  const prevForce = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock, save: mocks.saveProjectMock };
  const patchesForce = [], savesForce = [], closeCallsForce = [];
  let closeCallsBeforeDiscard = -1;
  try {
    const { makeAutosaveHarness } = require('../helpers/autosave-vm.js');
    const bodyForceA = JSON.stringify({ project: { name: '恢复强制未保存A' }, file: 'C:/tmp/恢复强制A.gbr', c: {}, tech: {} });
    const bodyForceB = JSON.stringify({ project: { name: '恢复强制未保存B' }, file: 'C:/tmp/恢复强制B.gbr', c: {}, tech: {} });
    /* 故障注入：先用真实自动存档 handler 落盘两个标签，再把 manifest 写坏，
       经真实 autosave:get 恢复结果喂给渲染层，验证 dirty 不被吞掉且关闭/保存/放弃完整闭环。 */
    hRealForce = makeAutosaveHarness();
    await hRealForce.call('autosave:patch', {
      active: 0, order: ['dForceA', 'dForceB'],
      meta: {
        dForceA: { sig: 'sa', hash: '#/', scroll: 0, file: 'C:/tmp/恢复强制A.gbr', dirty: true },
        dForceB: { sig: 'sb', hash: '#/', scroll: 0, file: 'C:/tmp/恢复强制B.gbr', dirty: true }
      },
      changed: [{ id: 'dForceA', body: bodyForceA }, { id: 'dForceB', body: bodyForceB }]
    });
    fs.writeFileSync(path.join(hRealForce.root, 'autosave-v2', 'manifest.json'), '{broken', 'utf8');
    const gcForce = await hRealForce.call('autosave:get');
    const corruptRealOk = !!(gcForce && gcForce.ok === true && gcForce.docs && gcForce.docs.length === 2 &&
      /清单损坏/.test(gcForce.recoveryError || '') &&
      gcForce.docs.every(function (d) { return d.dirty === true; }));
    mocks.autoGetMock = async () => gcForce;
    mocks.autoPatchMock = async (e, patch) => { patchesForce.push(JSON.parse(JSON.stringify(patch))); return { ok: true }; };
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.saveProjectMock = async function (payload) {
      savesForce.push(JSON.parse(JSON.stringify(payload || {})));
      return { ok: true, path: payload.path };
    };
    ipcMain.handle('app:close', async (e, payload) => { closeCallsForce.push(JSON.parse(JSON.stringify(payload || {}))); return { ok: true }; });
    ipcMain.handle('file:read', async () => ({ ok: false, error: '测试中按读取失败丢弃恢复草稿' }));
    mocks.winContextMock = null;
    wForce = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-forced-dirty' }
    });
    await wForce.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1300));
    const preForce = await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      var list = T.docList();
      var tag = document.getElementById('saveTag');
      window.__forceConfirmCalls = 0;
      window.confirm = function () { window.__forceConfirmCalls++; return false; };
      return { list: list, hasUnsaved: T.hasUnsaved(), tagCls: tag ? tag.className : '', tagText: tag ? tag.textContent : '', tagTitle: tag ? tag.title : '' };
    })()`, true);
    await wForce.webContents.executeJavaScript('window.__gbTest.flush()', true);
    const firstMetaForce = (patchesForce[patchesForce.length - 1] || {}).meta || {};
    const closeForce = await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      window.__forceConfirmCalls = 0;
      T.docClose(1);
      var afterNon = { calls: window.__forceConfirmCalls, n: T.docList().length };
      T.docClose(0);
      var afterAct = { calls: window.__forceConfirmCalls, n: T.docList().length };
      return { afterNon: afterNon, afterAct: afterAct };
    })()`, true);
    wForce.webContents.send('app:ask-close', { persist: true });
    await new Promise(r => setTimeout(r, 180));
    const askForce = await wForce.webContents.executeJavaScript(`(function () {
      var cls = document.getElementById('cls');
      var out = { hidden: cls ? cls.hidden : true, title: (document.getElementById('clsTitle') || {}).textContent || '', desc: (document.getElementById('clsDesc') || {}).textContent || '' };
      var cancel = document.getElementById('clsCancel');
      if (cancel) cancel.click();
      return out;
    })()`, true);
    await new Promise(r => setTimeout(r, 120));
    const editForce = await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      T.docSwitch(1);
      var inp = document.querySelector('#view [data-p="name"]');
      if (inp) { inp.value = '恢复强制未保存B改'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      return { switched: T.docList()[1] && T.docList()[1].active, edited: !!inp };
    })()`, true);
    await new Promise(r => setTimeout(r, 450));
    const afterEditForce = await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      var list = T.docList();
      return { list: list, dirtyB: T.docDirty(1), active: list[1] && list[1].active };
    })()`, true);
    await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      T.docSave(false);
      return true;
    })()`, true);
    await new Promise(r => setTimeout(r, 420));
    const afterSaveForce = await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      var list = T.docList();
      var tag = document.getElementById('saveTag');
      return { list: list, dirtyA: T.docDirty(0), dirtyB: T.docDirty(1), tagCls: tag ? tag.className : '', tagText: tag ? tag.textContent : '' };
    })()`, true);
    const lastMetaForce = (patchesForce[patchesForce.length - 1] || {}).meta || {};
    /* 放弃：只剩 A 脏，关闭窗口确认层取消后再选「不保存」，A 被丢弃且 closeApp 收到 save:false/forget:true */
    wForce.webContents.send('app:ask-close', { persist: true });
    await new Promise(r => setTimeout(r, 180));
    const discardAskForce = await wForce.webContents.executeJavaScript(`(function () {
      var cls = document.getElementById('cls');
      var out = { hidden: cls ? cls.hidden : true, desc: (document.getElementById('clsDesc') || {}).textContent || '' };
      var cancel = document.getElementById('clsCancel');
      if (cancel) cancel.click();
      return out;
    })()`, true);
    await new Promise(r => setTimeout(r, 140));
    const discardCancelForce = await wForce.webContents.executeJavaScript(`(function () {
      var cls = document.getElementById('cls');
      return { hidden: cls ? cls.hidden : true, dirtyA: window.__gbTest.docDirty(0), dirtyB: window.__gbTest.docDirty(1), n: window.__gbTest.docList().length };
    })()`, true);
    closeCallsBeforeDiscard = closeCallsForce.length;
    wForce.webContents.send('app:ask-close', { persist: true });
    await new Promise(r => setTimeout(r, 180));
    await wForce.webContents.executeJavaScript("document.getElementById('clsNo').click(); true", true);
    await new Promise(r => setTimeout(r, 520));
    const afterDiscardForce = await wForce.webContents.executeJavaScript(`(function () {
      var T = window.__gbTest;
      return { list: T.docList(), hasUnsaved: T.hasUnsaved() };
    })()`, true);
    const lastPatchAfterDiscard = patchesForce[patchesForce.length - 1] || {};
    const tagDirtyOk = /dirty/.test(preForce && preForce.tagCls || '') &&
      !/已保存到项目文件/.test(preForce && preForce.tagText || '') &&
      /dirty/.test(afterSaveForce && afterSaveForce.tagCls || '') === false;
    const listPreForce = (preForce && preForce.list) || [];
    const forcedStartOk = !!(listPreForce.length === 2 && listPreForce[0].dirty === true && listPreForce[0].forcedDirty === true &&
      listPreForce[1].dirty === true && listPreForce[1].forcedDirty === true && preForce.hasUnsaved === true);
    const metaBootOk = !!(firstMetaForce.dForceA && firstMetaForce.dForceA.dirty === true && firstMetaForce.dForceA.sig === '' &&
      firstMetaForce.dForceB && firstMetaForce.dForceB.dirty === true && firstMetaForce.dForceB.sig === '');
    const closeOk = !!(closeForce.afterNon.calls === 1 && closeForce.afterNon.n === 2 &&
      closeForce.afterAct.calls === 2 && closeForce.afterAct.n === 2);
    const exitOk = !!(askForce.hidden === false && /2 个标签/.test(askForce.desc || ''));
    const editOk = !!(editForce.switched && editForce.edited && afterEditForce.dirtyB === true &&
      afterEditForce.list[1] && afterEditForce.list[1].dirty === true && afterEditForce.list[1].forcedDirty === true);
    const saveOk = !!(savesForce.length >= 1 && savesForce[0].path === 'C:/tmp/恢复强制B.gbr' &&
      afterSaveForce.list[1] && afterSaveForce.list[1].dirty === false && afterSaveForce.list[1].forcedDirty === false &&
      afterSaveForce.dirtyB === false && afterSaveForce.dirtyA === true && afterSaveForce.list[0].forcedDirty === true &&
      lastMetaForce.dForceB && lastMetaForce.dForceB.dirty === false &&
      lastMetaForce.dForceA && lastMetaForce.dForceA.dirty === true);
    const discardAskOk = !!(discardAskForce.hidden === false && /「不保存」会丢弃这次的改动/.test(discardAskForce.desc || '') &&
      discardCancelForce.hidden === true && discardCancelForce.dirtyA === true && discardCancelForce.dirtyB === false &&
      discardCancelForce.n === 2 && closeCallsBeforeDiscard === 0);
    const discardOk = !!(afterDiscardForce && afterDiscardForce.list &&
      afterDiscardForce.list.length === 1 && afterDiscardForce.list[0].dirty === false && afterDiscardForce.hasUnsaved === false &&
      lastPatchAfterDiscard && Array.isArray(lastPatchAfterDiscard.order) &&
      lastPatchAfterDiscard.order.indexOf('dForceA') < 0 &&
      closeCallsForce.length === 1 && closeCallsForce[0] && closeCallsForce[0].save === false && closeCallsForce[0].forget === true);
    const forcedOk = !!(corruptRealOk && tagDirtyOk && forcedStartOk && metaBootOk && closeOk && exitOk && editOk && saveOk && discardAskOk && discardOk);
    report('50378 损坏 manifest 故障注入：真实 handler 恢复 dirty 不丢；关闭/退出/切换提示，保存仅清白标签，不保存丢弃并关闭',
      forcedOk, JSON.stringify({ corruptRealOk, gcForce: gcForce && { ok: gcForce.ok, recoveryError: gcForce.recoveryError, docs: gcForce.docs && gcForce.docs.map(function (d) { return { id: d.id, dirty: d.dirty }; }) }, preForce, firstMetaForce, closeForce, askForce, editForce, afterEditForce, afterSaveForce, lastMetaForce, savesForce, discardAskForce, discardCancelForce, afterDiscardForce, closeCallsForce, lastPatchAfterDiscard, forcedOk }));
  } catch (eForce) {
    report('50378 恢复 forcedDirty 回归', false, String(eForce && eForce.stack || eForce));
  } finally {
    mocks.autoGetMock = prevForce.get; mocks.autoPatchMock = prevForce.patch; mocks.autoSetMock = prevForce.set; mocks.saveProjectMock = prevForce.save;
    mocks.winContextMock = null;
    try { ipcMain.removeHandler('app:close'); } catch (e0) { }
    try { ipcMain.removeHandler('file:read'); } catch (e0) { }
    try { if (hRealForce && hRealForce.root) fs.rmSync(hRealForce.root, { recursive: true, force: true }); } catch (e0) { }
    try { if (wForce && !wForce.isDestroyed()) wForce.destroy(); } catch (e0) { }
  }

  /* 50878 损坏 manifest 故障注入：真实自动存档 handler 恢复两个 dirty 标签，关闭标签/窗口确认、保存单标签清 dirty、不保存放弃 */
  let wIndCorrupt = null;
  let hIndCorrupt = null;
  const prevIndCorrupt = { get: mocks.autoGetMock, patch: mocks.autoPatchMock, set: mocks.autoSetMock, save: mocks.saveProjectMock };
  const patchesIndCorrupt = [], savesIndCorrupt = [], closeCallsIndCorrupt = [];
  let closeCallsBeforeDiscardInd = -1;
  try {
    const { makeAutosaveHarness } = require('../helpers/autosave-vm.js');
    const indStdCI = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    const IOIndCI = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const stCIa = IOIndCI.emptyState();
    stCIa.project.name = '工业损坏恢复A';
    const stCIb = IOIndCI.emptyState();
    stCIb.project.name = '工业损坏恢复B';
    const bodyCIa = JSON.stringify(IOIndCI.normalizeState(stCIa));
    const bodyCIb = JSON.stringify(IOIndCI.normalizeState(stCIb));
    hIndCorrupt = makeAutosaveHarness({ stdId: 'gb50878-2013' });
    await hIndCorrupt.call('autosave:patch', {
      active: 0, order: ['dIndA', 'dIndB'],
      meta: {
        dIndA: { sig: '', hash: '#/', scroll: 0, file: 'C:/tmp/工业损坏恢复A.gbr', dirty: true },
        dIndB: { sig: '', hash: '#/', scroll: 0, file: 'C:/tmp/工业损坏恢复B.gbr', dirty: true }
      },
      changed: [{ id: 'dIndA', body: bodyCIa }, { id: 'dIndB', body: bodyCIb }]
    });
    fs.writeFileSync(path.join(hIndCorrupt.root, 'standards', 'gb50878-2013', 'autosave-v2', 'manifest.json'), '{broken', 'utf8');
    const gcIndCorrupt = await hIndCorrupt.call('autosave:get');
    const corruptIndReadOk = !!(gcIndCorrupt && gcIndCorrupt.ok === true && gcIndCorrupt.docs && gcIndCorrupt.docs.length === 2 &&
      /清单损坏/.test(gcIndCorrupt.recoveryError || '') && gcIndCorrupt.docs.every(function (d) { return d.dirty === true; }));
    mocks.autoGetMock = async () => gcIndCorrupt;
    mocks.autoPatchMock = async (e, patch) => { patchesIndCorrupt.push(JSON.parse(JSON.stringify(patch))); return { ok: true }; };
    mocks.autoSetMock = async () => ({ ok: true });
    mocks.saveProjectMock = async function (payload) {
      savesIndCorrupt.push(JSON.parse(JSON.stringify(payload || {})));
      return { ok: true, path: payload.path };
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9801, persist: true, defaultSession: true, standard: indStdCI });
    ipcMain.handle('app:close', async (e, payload) => { closeCallsIndCorrupt.push(JSON.parse(JSON.stringify(payload || {}))); return { ok: true }; });
    ipcMain.handle('file:read', async () => ({ ok: false, error: '测试中按读取失败丢弃恢复草稿' }));
    wIndCorrupt = new BrowserWindow({
      show: false, width: 1200, height: 800,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-corrupt-ind' }
    });
    await wIndCorrupt.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1500));
    const startIndCI = await wIndCorrupt.webContents.executeJavaScript(`(function () {
      var docs = window.GBIndApp.getDocs();
      window.__indCIConfirmCalls = 0;
      window.confirm = function () { window.__indCIConfirmCalls++; return false; };
      var out = { docs: docs.map(function (d) { return { name: (d.state && d.state.project && d.state.project.name) || '', dirty: !!d.dirty, file: d.file || '' }; }) };
      var x1 = document.querySelector('.ft-x[data-tabx="1"]');
      var x0 = document.querySelector('.ft-x[data-tabx="0"]');
      if (x1) x1.click();
      if (x0) x0.click();
      out.calls = window.__indCIConfirmCalls;
      out.n = window.GBIndApp.getDocs().length;
      return out;
    })()`, true);
    await wIndCorrupt.webContents.executeJavaScript("document.getElementById('btnSave').click(); true", true);
    await new Promise(r => setTimeout(r, 450));
    const afterSaveIndCI = await wIndCorrupt.webContents.executeJavaScript(`(function () {
      var docs = window.GBIndApp.getDocs();
      var tag = document.getElementById('saveTag');
      return { docs: docs.map(function (d) { return { name: (d.state && d.state.project && d.state.project.name) || '', dirty: !!d.dirty, file: d.file || '' }; }), tagText: tag ? tag.textContent : '' };
    })()`, true);
    const lastMetaIndCI = (patchesIndCorrupt[patchesIndCorrupt.length - 1] || {}).meta || {};
    wIndCorrupt.webContents.send('app:ask-close', { persist: true, stdId: 'gb50878-2013' });
    await new Promise(r => setTimeout(r, 200));
    const askIndCI = await wIndCorrupt.webContents.executeJavaScript(`(function () {
      var cls = document.getElementById('cls');
      var out = { hidden: cls ? cls.hidden : true, desc: (document.getElementById('clsDesc') || {}).textContent || '' };
      var cancel = document.getElementById('clsCancel');
      if (cancel) cancel.click();
      return out;
    })()`, true);
    await new Promise(r => setTimeout(r, 150));
    const cancelIndCI = await wIndCorrupt.webContents.executeJavaScript(`(function () {
      var cls = document.getElementById('cls');
      var docs = window.GBIndApp.getDocs();
      return { hidden: cls ? cls.hidden : true, dirtyA: !!(docs[0] && docs[0].dirty), dirtyB: !!(docs[1] && docs[1].dirty), n: docs.length };
    })()`, true);
    closeCallsBeforeDiscardInd = closeCallsIndCorrupt.length;
    wIndCorrupt.webContents.send('app:ask-close', { persist: true, stdId: 'gb50878-2013' });
    await new Promise(r => setTimeout(r, 200));
    await wIndCorrupt.webContents.executeJavaScript("document.getElementById('clsNo').click(); true", true);
    await new Promise(r => setTimeout(r, 600));
    const afterDiscardIndCI = await wIndCorrupt.webContents.executeJavaScript(`(function () {
      var docs = window.GBIndApp.getDocs();
      return { docs: docs.map(function (d) { return { name: (d.state && d.state.project && d.state.project.name) || '', dirty: !!d.dirty, file: d.file || '' }; }) };
    })()`, true);
    const lastPatchIndCI = patchesIndCorrupt[patchesIndCorrupt.length - 1] || {};
    const indStartOk = !!(corruptIndReadOk && startIndCI.docs.length === 2 &&
      startIndCI.docs[0].name === '工业损坏恢复A' && startIndCI.docs[0].dirty === true && startIndCI.docs[0].file === '' &&
      startIndCI.docs[1].name === '工业损坏恢复B' && startIndCI.docs[1].dirty === true && startIndCI.docs[1].file === '' &&
      startIndCI.calls === 2 && startIndCI.n === 2);
    /* 清单损坏后原 .gbr 路径元数据随清单丢失，保存走另存为（真实环境弹保存对话框选新路径）；这里用桩返回无路径即可验证只清白标签 */
    const indSaveOk = !!(savesIndCorrupt.length === 1 && savesIndCorrupt[0].path == null &&
      savesIndCorrupt[0].projectName === '工业损坏恢复A' &&
      afterSaveIndCI.docs[0] && afterSaveIndCI.docs[0].dirty === false &&
      afterSaveIndCI.docs[1] && afterSaveIndCI.docs[1].dirty === true &&
      lastMetaIndCI.dIndA && lastMetaIndCI.dIndA.dirty === false &&
      lastMetaIndCI.dIndB && lastMetaIndCI.dIndB.dirty === true);
    const indDiscardOk = !!(askIndCI.hidden === false && /1 个标签/.test(askIndCI.desc || '') &&
      cancelIndCI.hidden === true && cancelIndCI.dirtyB === true && cancelIndCI.n === 2 && closeCallsBeforeDiscardInd === 0 &&
      afterDiscardIndCI.docs.length === 1 && afterDiscardIndCI.docs[0].name === '工业损坏恢复A' && afterDiscardIndCI.docs[0].dirty === false &&
      Array.isArray(lastPatchIndCI.order) && lastPatchIndCI.order.indexOf('dIndB') < 0 &&
      closeCallsIndCorrupt.length === 1 && closeCallsIndCorrupt[0] && closeCallsIndCorrupt[0].save === false && closeCallsIndCorrupt[0].forget === true);
    report('50878 损坏 manifest 故障注入：真实 handler 恢复 dirty 不丢；非活动/活动标签关闭确认、保存仅清白标签、不保存放弃',
      !!(indStartOk && indSaveOk && indDiscardOk), JSON.stringify({ corruptIndReadOk, gcIndCorrupt: gcIndCorrupt && { ok: gcIndCorrupt.ok, recoveryError: gcIndCorrupt.recoveryError, docs: gcIndCorrupt.docs && gcIndCorrupt.docs.map(function (d) { return { id: d.id, dirty: d.dirty }; }) }, startIndCI, afterSaveIndCI, lastMetaIndCI, savesIndCorrupt, askIndCI, cancelIndCI, afterDiscardIndCI, lastPatchIndCI, closeCallsIndCorrupt }));
  } catch (eIndCI) {
    report('50878 损坏 manifest 恢复回归', false, String(eIndCI && eIndCI.stack || eIndCI));
  } finally {
    mocks.autoGetMock = prevIndCorrupt.get; mocks.autoPatchMock = prevIndCorrupt.patch; mocks.autoSetMock = prevIndCorrupt.set; mocks.saveProjectMock = prevIndCorrupt.save;
    mocks.winContextMock = null;
    try { ipcMain.removeHandler('app:close'); } catch (e0) { }
    try { ipcMain.removeHandler('file:read'); } catch (e0) { }
    try { if (hIndCorrupt && hIndCorrupt.root) fs.rmSync(hIndCorrupt.root, { recursive: true, force: true }); } catch (e0) { }
    try { if (wIndCorrupt && !wIndCorrupt.isDestroyed()) wIndCorrupt.destroy(); } catch (e0) { }
  }

};
