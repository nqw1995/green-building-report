'use strict';
/* 多规范底座与 GB/T 50878 工业标准包（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 80. 阶段 1：标准包注册表、.gbr 顶层 stdId 解析、Word/PDF 规范特征识别 */
  try {
    const STDA = require('../../desktop/standards.js');
    const tmpApp80 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-std-'));
    const writeStd80 = (id, obj) => {
      const d80 = path.join(tmpApp80, 'standards', id);
      fs.mkdirSync(d80, { recursive: true });
      fs.writeFileSync(path.join(d80, 'manifest.json'), JSON.stringify(obj));
    };
    writeStd80('gb50378-2024', { id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', shortName: 'GB/T 50378', scripts: ['data.js'],
      dataParts: ['data/meta.js'], ruleParts: ['rules/05-lighting.js'], appParts: ['pages.js'], industrialParts: ['../bad.js', 'standards/gb50878-2013/ind-score.js'] });
    writeStd80('gb50878-2013', { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）', shortName: 'GB/T 50878',
      scripts: ['standards/gb50878-2013/data.js', '../bad.js', '/abs.js', 'bad.txt', 'standards\\x\\rules.js'] });
    writeStd80('bad id!', { id: 'gb99999-2020', name: '不应被加载' });
    const list80 = STDA.list(tmpApp80);
    const m50880 = STDA.get(tmpApp80, 'gb50878-2013');
    const m50380 = STDA.get(tmpApp80, 'gb50378-2024');
    const scriptsOk80 = m50880 && m50880.scripts.length === 2 &&
      m50880.scripts.indexOf('standards/gb50878-2013/data.js') >= 0 && m50880.scripts.indexOf('standards/x/rules.js') >= 0 &&
      m50380 && ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'].every(x => m50380.scripts.indexOf(x) >= 0);
    const listOk80 = list80.length === 2 && list80[0].id === 'gb50378-2024' && list80[1].id === 'gb50878-2013' &&
      STDA.normalizeId(tmpApp80, 'nope') === 'gb50378-2024' && STDA.normalizeId(tmpApp80, '../x') === 'gb50378-2024';
    const partsOk80 = m50380.dataParts.join(',') === 'data/meta.js' && m50380.ruleParts.join(',') === 'rules/05-lighting.js' &&
      m50380.appParts.join(',') === 'pages.js' && m50380.industrialParts.join(',') === 'standards/gb50878-2013/ind-score.js' &&
      list80[0].dataParts.join(',') === 'data/meta.js' && list80[0].ruleParts.join(',') === 'rules/05-lighting.js' &&
      list80[0].appParts.join(',') === 'pages.js' && list80[0].industrialParts.join(',') === 'standards/gb50878-2013/ind-score.js';
    const riLegacy80 = STDA.reportInfo(JSON.stringify({ app: 'gbrpt', c: {} }), tmpApp80);
    const ri50880 = STDA.reportInfo(JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', c: {} }), tmpApp80);
    const riUnknown80 = STDA.reportInfo(JSON.stringify({ app: 'gbrpt', stdId: 'gb99999-2020' }), tmpApp80);
    const riBad80 = STDA.reportInfo(JSON.stringify({ app: 'gbrpt', stdId: '../x' }), tmpApp80);
    const riErr80 = STDA.reportInfo('{bad json', tmpApp80);
    const riWrongApp80 = STDA.reportInfo(JSON.stringify({ app: 'other' }), tmpApp80);
    const riOk80 = riLegacy80.ok && riLegacy80.stdId === 'gb50378-2024' &&
      ri50880.ok && ri50880.stdId === 'gb50878-2013' &&
      !riUnknown80.ok && /尚未安装/.test(riUnknown80.error || '') &&
      !riBad80.ok && /无效/.test(riBad80.error || '') && !riErr80.ok && !riWrongApp80.ok;
    const peek80 = STDA.peekStdIdFromText('{"app":"gbrpt","stdId":"gb50878-2013","v":1}') === 'gb50878-2013' &&
      STDA.peekStdIdFromText('{"app":"gbrpt","v":1}') === 'gb50378-2024';
    const det508 = STDA.detectDocStandard('封面：GB/T 50878-2013 绿色工业建筑评价标准\n正文……', tmpApp80);
    const det503 = STDA.detectDocStandard('GB/T 50378-2019（2024年版） 绿色建筑评价标准\n正文引用了其他标准编号', tmpApp80);
    const detOrder = STDA.detectDocStandard('GB/T 50878-2013 绿色工业建筑评价标准\n本报告依据 GB/T 50378-2019 编写', tmpApp80);
    const detNone = STDA.detectDocStandard('某项目自评估报告，未出现标准编号或名称', tmpApp80);
    const detFar = STDA.detectDocStandard('前言文字'.repeat(1500) + '\n附：GB/T 50878-2013 绿色工业建筑评价标准', tmpApp80);
    const detPhrase80 = STDA.detectDocStandard('项目概况：绿色工业建筑改造项目\n本报告依据 GB/T 50378-2019 绿色建筑评价标准编制', tmpApp80);
    const detNumPrio80 = STDA.detectDocStandard('本项目参考绿色工业建筑评价标准。\n封面：GB/T 50378-2019 绿色建筑评价标准', tmpApp80);
    const detOk80 = det508.stdId === 'gb50878-2013' && det508.known === true && det508.installed === true &&
      det503.stdId === 'gb50378-2024' && detOrder.stdId === 'gb50878-2013' &&
      detPhrase80.stdId === 'gb50378-2024' && detNumPrio80.stdId === 'gb50378-2024' &&
      detNone.stdId === '' && detNone.known === false && detFar.stdId === 'gb50878-2013';
    const manReal80 = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50378-2024', 'manifest.json'), 'utf8'));
    const realOk80 = manReal80.id === 'gb50378-2024' && manReal80.shortName === 'GB/T 50378' &&
      ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'].every(x => manReal80.scripts.indexOf(x) >= 0) &&
      Array.isArray(manReal80.dataParts) && manReal80.dataParts.length === 7 && manReal80.dataParts.every(x => fs.existsSync(path.join(ROOT, 'app', x))) &&
      manReal80.scripts.every(x => fs.existsSync(path.join(ROOT, 'app', x)));
    fs.rmSync(tmpApp80, { recursive: true, force: true });
    report('阶段1：标准包注册表（manifest 规范化、脚本白名单）、.gbr stdId 解析（缺省 50378/未知规范报错）与 Word/PDF 规范特征识别',
      !!(scriptsOk80 && listOk80 && partsOk80 && riOk80 && peek80 && detOk80 && realOk80),
      JSON.stringify({ scriptsOk80, listOk80, partsOk80, riOk80, peek80, det508, det503, detOrder, detNone, detFar, realOk80 }));
    /* 窗口上下文必须把 manifest 的拆分清单原样（安全副本）传给 boot.js，不能只传脚本名 */
    const vmStd80 = require('vm');
    const mainSrcStd80 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const pubStart80 = mainSrcStd80.indexOf('function publicStandard(m)');
    const pubEnd80 = mainSrcStd80.indexOf('function windowContext(w)', pubStart80);
    const pubFn80 = pubStart80 >= 0 && pubEnd80 > pubStart80
      ? new vmStd80.Script('(' + mainSrcStd80.slice(pubStart80, pubEnd80).trim() + ')').runInNewContext() : null;
    const sampleStd80 = { id: 'gb50378-2024', name: 'n', shortName: 's', title: 't', scripts: ['data.js'],
      dataParts: ['data/meta.js'], ruleParts: ['rules/05-lighting.js'], appParts: ['pages.js'], industrialParts: ['ind.js'], main: '' };
    const pubStd80 = pubFn80 ? pubFn80(sampleStd80) : null;
    const copiesOk80 = !!pubStd80 && pubStd80.dataParts !== sampleStd80.dataParts && pubStd80.ruleParts !== sampleStd80.ruleParts &&
      pubStd80.appParts !== sampleStd80.appParts && pubStd80.industrialParts !== sampleStd80.industrialParts &&
      pubStd80.scripts !== sampleStd80.scripts;
    const pubPartsOk80 = !!pubStd80 && pubStd80.dataParts.join(',') === 'data/meta.js' &&
      pubStd80.ruleParts.join(',') === 'rules/05-lighting.js' && pubStd80.appParts.join(',') === 'pages.js' &&
      pubStd80.industrialParts.join(',') === 'ind.js' && srcHas(mainSrcStd80, 'standard: publicStandard(m)');
    report('规范拆分清单透传窗口上下文：publicStandard 保留 dataParts/ruleParts/appParts/industrialParts 副本，standards 规范化并透传 industrialParts',
      !!(pubPartsOk80 && copiesOk80), JSON.stringify({ pubPartsOk80, copiesOk80, pubStd80 }));
  } catch (e) { report('阶段1：标准包注册表与规范特征识别回归', false, String(e && e.stack || e)); }

  /* 81. 阶段 1：win:context 同步上下文驱动 boot.js 加载、50878 窗口数据键隔离、.gbr stdId 读写与跨规范拦截 */
  let w81 = null, w82 = null;
  try {
    const ctx81 = {
      stdId: 'gb50878-2013', wid: 8101, persist: true,
      standard: { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）', shortName: 'GB/T 50878',
        title: '绿色工业建筑评价标准', scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'] }
    };
    mocks.winContextMock = () => ctx81;
    w81 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-p1-50878' }
    });
    await w81.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1200));
    const r81a = await w81.webContents.executeJavaScript(`(function(){
      var T = window.__gbTest;
      T.docNew(); T.rvSetProj({ name: '隔离测试' });
      var ser = JSON.parse(window.GBReportIO.serializeOf({ project: { name: 'x' }, c: {}, tech: {}, scene: {} }, { hash: '#/' }));
      var rej = '', legRej = '', acc = null;
      try { window.GBReportIO.parseReport(JSON.stringify({ app: 'gbrpt', stdId: 'gb50378-2024', project: {}, c: {} })); } catch (e) { rej = e.message || String(e); }
      try { window.GBReportIO.parseReport(JSON.stringify({ app: 'gbrpt', project: {}, c: {} })); } catch (e) { legRej = e.message || String(e); }
      try { acc = window.GBReportIO.parseReport(JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', project: { name: 'ok' }, c: {}, tech: {}, scene: {} })); } catch (e) { }
      return { std: window.GB_STD_ID, ctxStd: window.GBWindowContext && window.GBWindowContext.stdId,
        ctxPersist: window.GBWindowContext && window.GBWindowContext.persist,
        title: document.title, nameText: (document.getElementById('stdNameText') || {}).textContent || '',
        hasTest: !!T, serStd: ser.stdId, rej: rej, legRej: legRej, accName: acc && acc.project && acc.project.name };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    await w81.webContents.executeJavaScript(`(function(){
      localStorage.setItem('gbrpt_legacy_v1__gb50878-2013', JSON.stringify({ project: { name: '隔离保存' }, c: {} }));
      localStorage.setItem('gbrpt_gb50378_2024_v1', JSON.stringify({ project: { name: '污染50378' }, c: {} }));
      localStorage.setItem('gbrpt_docs_v1__gb50878-2013', JSON.stringify({ active: 0, docs: [{ S: { project: { name: '隔离文档' }, c: {}, tech: {}, scene: {} }, sig: '', hash: '#/', scroll: 0 }] }));
      localStorage.setItem('gbrpt_docs_v1', JSON.stringify({ active: 0, docs: [{ S: { project: { name: '污染文档' }, c: {}, tech: {}, scene: {} }, sig: '', hash: '#/', scroll: 0 }] }));
      return true;
    })()`, true);
    await w81.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1200));
    const r81b = await w81.webContents.executeJavaScript(`(function(){
      var T = window.__gbTest, docs = T.docList();
      return { n: docs.length, name: docs[0] && docs[0].name, title: document.title,
        pollute: localStorage.getItem('gbrpt_gb50378_2024_v1') || '' };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    w81.destroy(); w81 = null;
    const ok81 = !(r81a && r81a.__err) && !(r81b && r81b.__err) &&
      r81a.std === 'gb50878-2013' && r81a.ctxStd === 'gb50878-2013' && r81a.ctxPersist === true &&
      /GB\/T 50878/.test(r81a.title || '') && /GB\/T 50878/.test(r81a.nameText || '') && r81a.hasTest === true &&
      r81a.serStd === 'gb50878-2013' && /gb50378-2024|规范/.test(r81a.rej || '') && /规范/.test(r81a.legRej || '') &&
      r81a.accName === 'ok' &&
      r81b.n === 1 && r81b.name === '隔离文档' && /GB\/T 50878/.test(r81b.title || '') &&
      /污染50378/.test(r81b.pollute || '');
    report('阶段1：同步 win:context 驱动 boot.js 加载 50878 上下文；报告键按 stdId 隔离；.gbr 写 stdId 且拒绝跨规范/老文件误读',
      ok81, JSON.stringify({ r81a, r81b }));
  } catch (e) { report('阶段1：50878 上下文与数据隔离回归', false, String(e && e.stack || e)); }
  finally { try { if (w81 && !w81.isDestroyed()) w81.destroy(); } catch (e) { } mocks.winContextMock = null; }

  /* 82. 阶段 1：manifest.scripts 加载失败必须显示错误页，不能回退按 50378 启动 */
  try {
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 8201, persist: true,
      standard: { id: 'gb50878-2013', name: '测试工业规范包', shortName: 'GB/T 50878', scripts: ['missing-p1-script.js'] } });
    w82 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-p1-bootfail' }
    });
    await w82.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 600));
    const r82 = await w82.webContents.executeJavaScript(`({
      text: document.body ? document.body.textContent : '',
      hasTest: typeof window.__gbTest !== 'undefined',
      hasData: typeof window.GB_DATA !== 'undefined',
      std: window.GB_STD_ID || ''
    })`, true).catch(e => ({ __err: String(e && e.message || e) }));
    w82.destroy(); w82 = null; mocks.winContextMock = null;
    const ok82 = !r82.__err && /规范包加载失败/.test(r82.text || '') && /missing-p1-script\.js/.test(r82.text || '') &&
      r82.hasTest === false && r82.hasData === false && r82.std === 'gb50878-2013';
    report('阶段1：标准包脚本加载失败显示「规范包加载失败」错误页且不回退 50378', ok82, JSON.stringify(r82));
  } catch (e) { report('阶段1：标准包加载失败错误页回归', false, String(e && e.stack || e)); mocks.winContextMock = null; }
  finally { try { if (w82 && !w82.isDestroyed()) w82.destroy(); } catch (e) { } mocks.winContextMock = null; }

  /* 83. 阶段 1：双入口（左上角规范 ▾ / 新建分割 ▾）语义与副标题；onNewTab；备份列表标所属规范 */
  let w83 = null;
  try {
    let stdList83 = [
      { id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', shortName: 'GB/T 50378', current: true, open: true },
      { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）', shortName: 'GB/T 50878', current: false, open: false }
    ];
    const stdSw83 = [], stdNew83 = [];
    try { ipcMain.removeHandler('standard:list'); } catch (e) { }
    try { ipcMain.removeHandler('standard:switch'); } catch (e) { }
    try { ipcMain.removeHandler('standard:new'); } catch (e) { }
    ipcMain.handle('standard:list', async () => ({ ok: true, current: 'gb50378-2024', standards: stdList83 }));
    ipcMain.handle('standard:switch', async (_e, p) => { stdSw83.push(p); return { ok: true }; });
    ipcMain.handle('standard:new', async (_e, p) => { stdNew83.push(p); return { ok: true }; });
    const oldBak83 = null;
    try { ipcMain.removeHandler('backup:list'); } catch (e) { }
    ipcMain.handle('backup:list', async () => ({ ok: true, dir: 'C:/tmp/bak', items: [
      { id: 'p1bak', origName: '工业示例.gbr', origPath: 'C:/tmp/工业示例.gbr', ts: Date.now(), size: 100, stdId: 'gb50878-2013', stdName: 'GB/T 50878' }
    ] }));
    w83 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-p1-ui' }
    });
    await w83.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1000));
    const run83 = code => w83.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const name83 = await run83(`({ name: (document.getElementById('stdNameText')||{}).textContent || '',
      caret: (document.querySelector('#stdName .std-caret')||{}).textContent || '',
      hasPick: !!document.getElementById('btnNewPick'), hasNewMenu: !!document.getElementById('newMenu') })`);
    await run83(`document.getElementById('btnNewPick').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const newMenuBlank83 = await run83(`(function(){
      return Array.prototype.map.call(document.querySelectorAll('#newMenu [data-std]'), function(b){
        return { id: b.getAttribute('data-std'), text: b.textContent || '', sub: (b.querySelector('small')||{}).textContent || '' };
      });
    })()`);
    await run83(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
    await run83(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const stdMenuBlank83 = await run83(`(function(){
      return { hidden: document.getElementById('stdMenu').hidden,
        items: Array.prototype.map.call(document.querySelectorAll('#stdMenu [data-std]'), function(b){
          return { id: b.getAttribute('data-std'), sub: (b.querySelector('small')||{}).textContent || '' };
        }) };
    })()`);
    await run83(`document.querySelector('#stdMenu [data-std="gb50378-2024"]').click(); true`);
    await new Promise(r => setTimeout(r, 80));
    const noop83 = stdSw83.length === 0;
    await run83(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    await run83(`document.querySelector('#stdMenu [data-std="gb50878-2013"]').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    await run83(`window.__gbTest.rvSetProj({ name: '非空项目' }); true`);
    await run83(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    const stdMenuBusy83 = await run83(`(function(){
      var b = document.querySelector('#stdMenu [data-std="gb50878-2013"]');
      return b ? (b.querySelector('small')||{}).textContent || '' : '';
    })()`);
    await run83(`document.querySelector('#stdMenu [data-std="gb50878-2013"]').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const swModal83 = await run83(`({
      hidden: document.getElementById('cls').hidden,
      title: document.getElementById('clsTitle').textContent,
      save: document.getElementById('clsSave').textContent,
      desc: document.getElementById('clsDesc').textContent,
      newWinHidden: document.getElementById('clsNewWin').hidden,
      newWinText: document.getElementById('clsNewWin').textContent
    })`);
    const swStayN83 = stdSw83.length;
    await run83(`document.getElementById('clsCancel').click(); true`);
    await new Promise(r => setTimeout(r, 80));
    const swCancel83 = await run83(`({ hidden: document.getElementById('cls').hidden, save: (document.getElementById('clsSave') || {}).textContent || '', newWinHidden: document.getElementById('clsNewWin').hidden })`);
    await run83(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    await run83(`document.querySelector('#stdMenu [data-std="gb50878-2013"]').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    await run83(`document.getElementById('clsNewWin').click(); true`);
    await new Promise(r => setTimeout(r, 350));
    const swNewWin83 = await run83(`({ clsHidden: document.getElementById('cls').hidden, newWinHidden: document.getElementById('clsNewWin').hidden, save: (document.getElementById('clsSave') || {}).textContent || '' })`);
    const swAfterNewWin83 = { stdNewN: stdNew83.length, stdNewLast: stdNew83.length ? stdNew83[stdNew83.length - 1] : null, stdSwN: stdSw83.length };
    await run83(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    await run83(`document.querySelector('#stdMenu [data-std="gb50878-2013"]').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const saveMockCalls83 = [];
    mocks.saveProjectMock = (payload) => { saveMockCalls83.push(payload || {}); return { ok: true, path: 'C:/tmp/切换前保存.gbr' }; };
    await run83(`document.getElementById('clsSave').click(); true`);
    await new Promise(r => setTimeout(r, 500));
    mocks.saveProjectMock = null;
    stdList83[1].open = true;
    await run83(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    const stdMenuOpen83 = await run83(`(function(){
      var b = document.querySelector('#stdMenu [data-std="gb50878-2013"]');
      return b ? (b.querySelector('small')||{}).textContent || '' : '';
    })()`);
    await run83(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
    stdList83[1].open = false;
    const beforeNew83 = await run83(`window.__gbTest.docList().length`);
    await run83(`document.getElementById('btnNewPick').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const newMenuBusy83 = await run83(`(function(){
      var b = document.querySelector('#newMenu [data-std="gb50878-2013"]');
      var c = document.querySelector('#newMenu [data-std="gb50378-2024"]');
      return { other: b ? (b.querySelector('small')||{}).textContent || '' : '', cur: c ? (c.querySelector('small')||{}).textContent || '' : '' };
    })()`);
    await run83(`document.querySelector('#newMenu [data-std="gb50378-2024"]').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    const afterCurNew83 = await run83(`window.__gbTest.docList().length`);
    await run83(`document.getElementById('btnNewPick').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    await run83(`document.querySelector('#newMenu [data-std="gb50878-2013"]').click(); true`);
    await new Promise(r => setTimeout(r, 120));
    stdList83[1].open = true;
    await run83(`document.getElementById('btnNewPick').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const newMenuOpen83 = await run83(`(function(){
      var b = document.querySelector('#newMenu [data-std="gb50878-2013"]');
      return b ? (b.querySelector('small')||{}).textContent || '' : '';
    })()`);
    await run83(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
    const beforeTab83 = await run83(`window.__gbTest.docList().length`);
    w83.webContents.send('win:new-tab');
    await new Promise(r => setTimeout(r, 150));
    const afterTab83 = await run83(`window.__gbTest.docList().length`);
    await run83(`window.__gbTest.openHelp(); true`);
    await new Promise(r => setTimeout(r, 300));
    const helpBakTxt83 = await run83(`(document.getElementById('helpBakList') || {}).textContent || ''`);
    await run83(`window.__gbTest.closeHelp(); true`);
    w83.destroy(); w83 = null;
    try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); ipcMain.removeHandler('backup:list'); } catch (e) { }
    const ok83 = !(name83 && name83.__err) && /GB\/T 50378-2019/.test(name83.name || '') && /\u25be/.test(name83.caret || '') && name83.hasPick && name83.hasNewMenu &&
      newMenuBlank83.length === 2 &&
      newMenuBlank83[0].sub === '在当前窗口新建空白标签' && newMenuBlank83[1].sub === '在新窗口新建' &&
      stdMenuBlank83.hidden === false && stdMenuBlank83.items.length === 2 &&
      stdMenuBlank83.items[0].sub === '当前规范' && stdMenuBlank83.items[1].sub === '在当前窗口切换' &&
      noop83 && stdSw83.length === 2 && stdSw83[0].stdId === 'gb50878-2013' && stdSw83[0].blank === true &&
      swModal83 && swModal83.hidden === false && /切换规范前保存/.test(swModal83.title || '') && swModal83.save === '保存并切换' && /写入项目文件/.test(swModal83.desc || '') && /新开独立窗口/.test(swModal83.desc || '') &&
      swModal83.newWinHidden === false && swModal83.newWinText === '新开独立窗口' &&
      swStayN83 === 1 && swCancel83 && swCancel83.hidden === true && swCancel83.save === '保存并退出' && swCancel83.newWinHidden === true &&
      swNewWin83 && swNewWin83.clsHidden === true && swNewWin83.newWinHidden === true && swNewWin83.save === '保存并退出' &&
      swAfterNewWin83.stdNewN === 1 && swAfterNewWin83.stdNewLast && swAfterNewWin83.stdNewLast.stdId === 'gb50878-2013' && swAfterNewWin83.stdSwN === 1 &&
      saveMockCalls83.length === 1 && stdSw83[1].stdId === 'gb50878-2013' && stdSw83[1].blank === false &&
      stdMenuBusy83 === '在当前窗口切换' &&
      stdMenuOpen83 === '在当前窗口切换' &&
      newMenuBusy83.cur === '在当前窗口新建空白标签' && newMenuBusy83.other === '在新窗口新建' &&
      afterCurNew83 === beforeNew83 + 1 && stdNew83.length === 2 && stdNew83[1].stdId === 'gb50878-2013' && stdNew83[1].blank === false &&
      newMenuOpen83 === '在新窗口新建' &&
      afterTab83 === beforeTab83 + 1 &&
      /规范 GB\/T 50878/.test(helpBakTxt83 || '');
    report('阶段1：左上角规范 ▾ 与新建分割 ▾ 双入口语义/副标题/切换前保存未保存改动/当前规范无操作/onNewTab 建标签，备份列表标所属规范',
      ok83, JSON.stringify({ name83, newMenuBlank83, stdMenuBlank83, noop83, stdSw83, swModal83, swStayN83, swCancel83, swNewWin83, swAfterNewWin83, saveCalls: saveMockCalls83.length, stdMenuBusy83, stdMenuOpen83,
        newMenuBusy83, beforeNew83, afterCurNew83, stdNew83, newMenuOpen83, beforeTab83, afterTab83, helpBakTxt83 }));
  } catch (e) { report('阶段1：双入口 UI 行为回归', false, String(e && e.stack || e)); }
  finally {
    mocks.saveProjectMock = null;
    try { if (w83 && !w83.isDestroyed()) w83.destroy(); } catch (e) { }
    try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); ipcMain.removeHandler('backup:list'); } catch (e) { }
  }

  /* 84. 阶段 1：50378 老键保持兼容（旧 KEY / KEY_DOCS），新窗口仍按 50378 正常加载 */
  let w84 = null;
  try {
    mocks.winContextMock = null;
    w84 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-p1-legacy' }
    });
    await w84.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    await w84.webContents.executeJavaScript(`(function(){
      localStorage.setItem('gbrpt_gb50378_2024_v1', JSON.stringify({ project: { name: '老键报告' }, c: {} }));
      localStorage.setItem('gbrpt_docs_v1', JSON.stringify({ active: 0, docs: [{ S: { project: { name: '老键文档' }, c: {}, tech: {}, scene: {} }, sig: '', hash: '#/', scroll: 0 }] }));
      return true;
    })()`, true);
    await w84.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1100));
    const r84 = await w84.webContents.executeJavaScript(`(function(){
      var T = window.__gbTest, ser = JSON.parse(window.GBReportIO.serializeOf({ project: {}, c: {}, tech: {}, scene: {} }, { hash: '#/' }));
      var legOk = false, otherRej = '';
      try { window.GBReportIO.parseReport(JSON.stringify({ app: 'gbrpt', project: { name: '旧档' }, c: {} })); legOk = true; } catch (e) { }
      try { window.GBReportIO.parseReport(JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', project: {}, c: {} })); } catch (e) { otherRej = e.message || String(e); }
      return { std: window.GB_STD_ID, title: document.title, docs: T.docList().length, name: (T.docList()[0] || {}).name || '',
        serStd: ser.stdId, legOk: legOk, otherRej: otherRej };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    w84.destroy(); w84 = null;
    const ok84 = !r84.__err && r84.std === 'gb50378-2024' && /GB\/T 50378/.test(r84.title || '') &&
      r84.docs === 1 && r84.name === '老键文档' && r84.serStd === 'gb50378-2024' && r84.legOk === true && /规范/.test(r84.otherRej || '');
    report('阶段1：50378 保留原 KEY / KEY_DOCS / 老 .gbr 无 stdId 兼容，新窗口仍正常读取老数据',
      ok84, JSON.stringify(r84));
  } catch (e) { report('阶段1：50378 老键兼容回归', false, String(e && e.stack || e)); }
  finally { try { if (w84 && !w84.isDestroyed()) w84.destroy(); } catch (e) { } mocks.winContextMock = null; }

  /* 85. 阶段 1：主进程/预加载/启动链/渲染层关键底座静态约束（共享默认分区、按 stdId 存档、无全局主窗假设、安全校验） */
  try {
    const main85 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const app85 = readAppSource();
    const pre85 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const boot85 = fs.readFileSync(path.join(ROOT, 'app', 'boot.js'), 'utf8');
    const html85 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const io85 = fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8');
    const scriptSrcs85 = Array.from(html85.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)).map(m => m[1]);
    const htmlOk85 = scriptSrcs85.length === 1 && scriptSrcs85[0] === 'boot.js' &&
      srcHas(html85, "id=\"stdName\"") && srcHas(html85, "id=\"stdNameText\"") && srcHas(html85, "id=\"stdMenu\"") &&
      srcHas(html85, "id=\"btnNewPick\"") && srcHas(html85, "id=\"newMenu\"") && srcHas(html85, "class=\"new-wrap\"");
    const switchFn85 = (srcMatch(main85, /function switchStandardForWindow[\s\S]*?\n\}/) || [''])[0];
    const newStdFn85 = (srcMatch(main85, /function newStandardWindow[\s\S]*?\n\}/) || [''])[0];
    const mainArchOk85 = !srcRe(main85, /primaryAssigned|__rememberUi|__isPrimary/) &&
      srcRe(main85, /w\.__stdId\s*=\s*stdId/) && srcRe(main85, /w\.__persist\s*=\s*!!persist/) &&
      srcHas(main85, "function liveWinsOfStd") && srcHas(main85, "function hasPersistWindow") &&
      srcHas(main85, "const partition = persist ? '' :") && srcHas(main85, "...(partition ? { partition: partition } : {})") &&
      !srcHas(main85, "persist:std-") &&
      srcHas(main85, "rawIpcMain.on('win:context'") && srcHas(main85, "function windowContext") &&
      srcHas(main85, "function routeOpenReport") && srcHas(main85, "function reuseWindowForStd") &&
      srcHas(main85, "function sendOpenPathToWindow") && srcHas(main85, "function sendNewTabToWindow") &&
      srcHas(main85, "if (target.webContents.isLoading())") &&
      srcHas(main85, "ipcMain.handle('standard:switch'") && srcHas(main85, "ipcMain.handle('standard:new'") &&
      srcHas(main85, "function switchStandardForWindow") && srcHas(main85, "function newStandardWindow") &&
      srcHas(switchFn85, "reuseWindowForStd(w, target.id)") && !srcHas(switchFn85, "createWindow(") && !srcHas(switchFn85, "closeBlankWindow") &&
      srcHas(newStdFn85, "target.id === curStd") && srcHas(newStdFn85, "sendNewTabToWindow(w)") &&
      srcHas(newStdFn85, "createWindow({ stdId: target.id, persist: !hasPersistWindow(target.id), bounds: cloneBounds(w, true), newTab: true })") &&
      !srcRe(newStdFn85, /reuseWindowForStd|closeBlankWindow/) &&
      srcHas(main85, "w.__pendingNewTab = !!opts.newTab") && !srcHas(main85, "wantNewTab") &&
      srcHas(main85, "function stdDataRoot(stdId)") && srcHas(main85, "sid === DEFAULT_STD_ID ? base : path.join(base, 'standards', sid)") &&
      srcHas(main85, "function autosaveBaseDir(stdId)") && srcHas(main85, "autosaveV2Dir(sid)") &&
      srcHas(main85, "if (!w || !w.__persist) return { ok: false, error: '仅持久窗口可以清理本机自动存档' };") &&
      srcHas(main85, "fs.rmSync(autosaveV2Dir(sid), { recursive: true, force: true })") &&
      srcHas(main85, "fs.existsSync(autosavePath(sid))") &&
      srcHas(main85, "lastStdId") && srcHas(main85, "stdUi") && !srcHas(main85, "prefs.json") &&
      srcHas(main85, "function gateReportStandard") && srcHas(main85, "STANDARDS.detectDocStandard") &&
      srcHas(main85, "gateReportStandard(winOf(e), docxXmlPlainHead(xml, 60000))") &&
      srcHas(main85, "gateReportStandard(winOf(e), pdfText.slice(0, 60000))") &&
      srcHas(main85, "peekBackupStdId") && srcHas(main85, "stdName:") &&
      srcHas(main85, "const startupFile = pickOpenFileArg(process.argv, process.cwd()) || pendingOpenFile;") &&
      srcHas(main85, "createWindow({ stdId: sid, persist: true, file: startupFile })") &&
      srcHas(main85, "STANDARDS.normalizeId(APP_DIR, us.lastStdId)");
    const rendererOk85 = srcHas(app85, "function stdKey(k)") &&
      srcHas(app85, "var KEY = STD_DEFAULT ? 'gbrpt_gb50378_2024_v1' : ('gbrpt_legacy_v1__' + STD_ID)") &&
      srcHas(app85, "var LAST_KEY = stdKey('gbrpt_last')") && srcHas(app85, "var KEY_DOCS = stdKey('gbrpt_docs_v1')") &&
      srcHas(app85, "addEventListener('storage'") && srcHas(app85, "THEME_KEY") &&
      srcHas(app85, "function isWindowBlank()") && srcHas(app85, "function bindStandardUI()") &&
      srcHas(app85, "standardSwitch(id, isWindowBlank())") && srcHas(app85, "standardNew(id, isWindowBlank())") &&
      srcHas(app85, "nameEl.title = '切换规范：在当前窗口直接切换'") && srcHas(app85, "return '在新窗口新建'") && !srcRe(app85, /在当前窗口切换并新建|切换到已打开窗口/) &&
      srcHas(app85, "var beforeSwitchGuard = null") && srcHas(app85, "beforeSwitchGuard = askSwitch") &&
      srcHas(app85, "切换规范前保存这次的改动？") && srcHas(app85, "「保存并切换」") && srcHas(app85, "function askSwitch(action, newWindowAction)") &&
      srcHas(app85, "clsNewWin") && srcHas(app85, "beforeSwitchGuard(doSwitch, doNewWindow)") && srcHas(app85, "function doNewWindow") && srcHas(app85, "pendingNewWindow") &&
      srcHas(app85, "'绿色建筑自评估报告 - ' + STD_SHORT") && srcHas(app85, "it.stdName") &&
      srcHas(app85, "if (r.routed) return;");
    const preloadOk85 = srcHas(pre85, "ipcRenderer.sendSync('win:context')") &&
      srcHas(pre85, "exposeInMainWorld('GBWindowContext'") &&
      srcHas(pre85, "standardList:") && srcHas(pre85, "standardSwitch:") && srcHas(pre85, "standardNew:") &&
      srcHas(pre85, "onNewTab:") && srcHas(pre85, "onOpenFile:");
    const bootOk85 = srcHas(boot85, "window.GBWindowContext") && srcHas(boot85, "manifest.scripts") &&
      srcHas(boot85, "loadOne(mainScript,") && srcRe(boot85, /:\s*'app\.js'/) && srcHas(boot85, "规范包加载失败") &&
      !srcHas(boot85, "if (mainScript === 'app.js')") &&
      !srcRe(boot85, /scripts\s*=\s*\[[^\]]*data\.js[^\]]*\]\s*;[\s\S]{0,200}onerror[\s\S]{0,120}next\(/);
    const ioOk85 = srcHas(io85, "stdId: currentStdId()") && srcHas(io85, "d.stdId") &&
      srcHas(io85, "不能在当前规范窗口") && srcHas(io85, "function currentStdId()");
    report('阶段1：底座静态约束（共享 default 持久分区、无全局主窗假设、按 stdId 存档/清档校验、IPC 信 sender、boot/预加载/双入口/回导拦截）',
      !!(htmlOk85 && mainArchOk85 && rendererOk85 && preloadOk85 && bootOk85 && ioOk85),
      JSON.stringify({ htmlOk85, mainArchOk85, rendererOk85, preloadOk85, bootOk85, ioOk85, scriptSrcs85 }));
  } catch (e) { report('阶段1：底座静态约束回归', false, String(e && e.stack || e)); }

  /* 85b. 同规范单持久窗约束 + 降级共享分区临时窗不读写同规范 localStorage */
  try {
    const WP85b = require('../../desktop/win-policy.js');
    const wA85b = { __stdId: 'gb50378-2024', __persist: true };
    const wB85b = { __stdId: 'gb50878-2013', __persist: true };
    const wT85b = { __stdId: 'gb50378-2024', __persist: false };
    const wTb85b = { __stdId: 'gb50878-2013', __persist: false };
    const live85b = [wA85b, wB85b, wT85b, wTb85b];
    const wClosing85b = { __stdId: 'gb50878-2013', __persist: true, __closing: true };
    const policyOk85b = WP85b.nextPersistOnSwitch(wA85b, 'gb50878-2013', live85b) === false &&
      WP85b.nextPersistOnSwitch(wT85b, 'gb50878-2013', live85b) === false &&
      WP85b.nextPersistOnSwitch(wT85b, 'gb50878-2013', [wT85b]) === true &&
      WP85b.nextPersistOnSwitch(wT85b, 'gb50878-2013', [wT85b, wTb85b]) === true &&
      WP85b.nextPersistOnSwitch(wA85b, 'gb50878-2013', [wA85b, wTb85b]) === true &&
      WP85b.nextPersistOnSwitch(wT85b, 'gb50878-2013', [wT85b, wClosing85b]) === true &&
      WP85b.isLiveWindow(wClosing85b) === false &&
      WP85b.isLiveWindow({ __stdId: 'gb50878-2013', __persist: true, __forceClose: true }) === false;
    const main85b = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const app85b = readAppSource();
    const ind85b = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const reuse85b = (srcMatch(main85b, /function reuseWindowForStd[\s\S]*?\n\}/) || [''])[0];
    const pushLabel85b = (srcMatch(ind85b, /function pushWinLabel\(\)[\s\S]*?\n  \}/) || [''])[0];
    const mainOk85b = main85b.includes('defaultSession: !!(w && w.__defaultSession)') &&
      main85b.includes('w.__defaultSession = !!persist;') &&
      reuse85b.includes('WIN_POLICY.nextPersistOnSwitch(w, sd.id, Array.from(wins))') &&
      reuse85b.includes('w.setTitle(stdWindowTitle(sd))') &&
      main85b.includes('const WIN_POLICY = require(\'./win-policy.js\');');
    const appOk85b = app85b.includes('window.GBWindowContext.persist === false && window.GBWindowContext.defaultSession === true') &&
      app85b.includes('localOnly: SHARED_TEMP') && app85b.includes('if (FRESH || SHARED_TEMP) return null;') &&
      app85b.includes('if (FRESH || SHARED_TEMP) return;') && app85b.includes('if (!SHARED_TEMP) { try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_DOCS); } catch (err) { } }') &&
      app85b.includes('var last = SHARED_TEMP ? \'\' : localStorage.getItem(LAST_KEY);');
    const indOk85b = ind85b.includes('CTX.persist === false && CTX.defaultSession === true') &&
      ind85b.includes('var LOCAL_ONLY = !!(SHARED_TEMP || FRESH || (window.GBApi && CTX.persist === false));') &&
      ind85b.includes('if (LOCAL_ONLY) {') && ind85b.includes('if (!LOCAL_ONLY) {') &&
      srcRe(ind85b, /function pushWinLabel\(\)[\s\S]*?blank: isWindowBlank\(\)[\s\S]*?\n  \}/) &&
      !srcRe(ind85b, /function pushWinLabel\(\)[\s\S]*?blank: isBlankDoc\(d\)[\s\S]*?\n  \}/);
    report('规范切换持久窗唯一性：目标已有持久窗则降级临时、空闲则接管；共享默认分区临时窗屏蔽报告 localStorage 读写；工业空白标志改按整窗判定',
      !!(policyOk85b && mainOk85b && appOk85b && indOk85b),
      JSON.stringify({ policyOk85b, mainOk85b, appOk85b, indOk85b, reuse85b: reuse85b.slice(0, 160), pushLabel85b }));
  } catch (e) { report('规范切换持久窗唯一性回归', false, String(e && e.stack || e)); }

  /* 86. GB/T 50878-2013 标准包：数据完整性、计分口径、本地识别规则（Node 纯函数层） */
  try {
    const vm = require('vm');
    const indDir = path.join(ROOT, 'app', 'standards', 'gb50878-2013');
    const man86 = JSON.parse(fs.readFileSync(path.join(indDir, 'manifest.json'), 'utf8'));
    const files86 = ['data.js', 'ind-score.js', 'ind-state.js', 'report-io-ind.js', 'rules.js', 'ind-app.js'].every(f => fs.existsSync(path.join(indDir, f)));
    const manOk86 = man86.id === 'gb50878-2013' && man86.shortName === 'GB/T 50878' &&
      Array.isArray(man86.scripts) && man86.scripts.length === 5 &&
      man86.scripts.every(s => fs.existsSync(path.join(ROOT, 'app', s))) &&
      man86.main === 'standards/gb50878-2013/ind-app.js' && fs.existsSync(path.join(ROOT, 'app', man86.main)) && files86;
    const tpl86 = fs.existsSync(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'));
    const sb86 = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(indDir, 'data.js'), 'utf8'), sb86);
    const D86 = sb86.window.GB_DATA;
    const I86 = require(path.join(indDir, 'report-io-ind.js'));
    const ST86 = require(path.join(indDir, 'ind-state.js'));
    const R86 = require(path.join(indDir, 'rules.js'));
    const cs86 = D86.clauses;
    const basic86 = cs86.filter(c => c.type === 'basic');
    const score86 = cs86.filter(c => c.type !== 'basic');
    const pre86 = cs86.filter(c => c.preNo);
    const optNA86 = cs86.filter(c => c.optionalNA);
    const req86 = cs86.filter(c => c.required != null);
    const fullSum86 = D86.chapters.filter(c => c.code !== '11').reduce((s, c) => s + c.full, 0);
    const naSum86 = D86.chapters.filter(c => c.code !== '11').reduce((s, c) => s + c.designNA, 0);
    const effSum86 = D86.chapters.filter(c => c.code !== '11').reduce((s, c) => s + c.eff, 0);
    const bonus86 = D86.chapters.find(c => c.code === '11');
    let optBad86 = [];
    cs86.forEach(c => {
      if (c.type === 'basic' || c.preNo) return;
      const opts = c.options || [];
      const nums = opts.filter(o => o !== '○').map(Number);
      const ok0 = opts.indexOf('0') >= 0;
      const asc = nums.every((v, i) => !i || v > nums[i - 1]);
      const maxOk = Math.abs(Math.max.apply(null, nums) - Number(c.scoreMax)) < 1e-9;
      const naOk = c.optionalNA ? opts.indexOf('○') >= 0 : opts.indexOf('○') < 0;
      const reqOk = c.required == null || nums.some(v => Math.abs(v - Number(c.required)) < 1e-9);
      if (!(opts.length >= 2 && ok0 && asc && maxOk && naOk && reqOk)) optBad86.push(c.id);
    });
    const exEmpty86 = cs86.filter(c => !Array.isArray(c.ex) || !c.ex.length || !c.ex.join('').trim()).map(c => c.id);
    const locCl86 = Object.keys((D86.meta.loc && D86.meta.loc.clauses) || {}).length;
    const dataOk86 = cs86.length === 122 && basic86.length === 6 && score86.length === 116 &&
      pre86.length === 12 && optNA86.length === 5 && req86.length === 13 &&
      Math.abs(fullSum86 - 100) < 1e-9 && Math.abs(naSum86 - 8.4) < 1e-9 && Math.abs(effSum86 - 91.6) < 1e-9 &&
      bonus86 && Math.abs(bonus86.full - 10) < 1e-9 && Math.abs(D86.meta.requiredTotal - 11) < 1e-9 &&
      Math.abs(D86.meta.requiredDesign - 9.8) < 1e-9 && !optBad86.length && exEmpty86.length === 0 && locCl86 >= 101 &&
      pre86.every(c => Array.isArray(c.materials) && c.materials.length > 0);
    const tplOk86 = tpl86 && D86.meta.loc && D86.meta.loc.cover && D86.meta.loc.cover.name === 1 &&
      D86.meta.loc.t1 && D86.meta.loc.t1.selfTotal === 35 && D86.meta.loc.clauses['4.1.1'] &&
      D86.meta.loc.clauses['4.1.1'].ev === 187 && D86.meta.loc.clauses['4.1.1'].score === 195 &&
      D86.meta.loc.clauses['4.1.1'].att === 196 &&
      cs86.filter(c => c.attRows > 0).length === 110 &&
      cs86.find(c => c.id === '4.1.1').attRows === 7 && cs86.find(c => c.id === '5.2.8').attRows === 4 &&
      cs86.find(c => c.id === '3.1.1').attRows === 13 && cs86.find(c => c.id === '4.1.2').attRows === 11 &&
      cs86.filter(c => c.preNo && c.attRows == null).length === 12;
    /* 计分：空报告 / 满分 / 必达分不足 / 选择○ */
    const s0 = I86.emptyState();
    const T0 = I86.totals(s0, D86);
    const emptyScoreOk = Math.abs(T0.denom - 91.6) < 1e-9 && Math.abs(T0.designNA - 8.4) < 1e-9 &&
      T0.total === 0 && T0.star === 0 && T0.starLabel === '星级待确认' &&
      T0.requiredState === 'pending' && T0.requiredPending.length === 11 && T0.failRequired.length === 0 &&
      T0.requiredOk === false && Math.abs(T0.requiredNeed - 9.8) < 1e-9;
    const sPart86 = I86.emptyState(); sPart86.c['4.1.1'] = { score: 0.7 };
    const TPart86 = I86.totals(sPart86, D86);
    const pendingPartialOk = TPart86.requiredState === 'pending' && TPart86.requiredPending.length === 10 &&
      TPart86.failRequired.length === 0 && TPart86.starLabel === '星级待确认' && TPart86.star === 0 &&
      Math.abs(TPart86.requiredEarned - 0.7) < 1e-9 && I86.clauseChosen(cs86.find(c => c.id === '4.1.1'), sPart86) === true &&
      I86.clauseChosen(cs86.find(c => c.id === '4.1.2'), sPart86) === false;
    function fullState86() {
      const st = I86.emptyState();
      cs86.forEach(c => {
        if (c.type === 'basic' || c.preNo) return;
        st.c[c.id] = { score: Number(c.scoreMax) };
      });
      return st;
    }
    const sFull = fullState86();
    const TFull = I86.totals(sFull, D86);
    const fullOk = Math.abs(TFull.earned - 91.6) < 1e-9 && Math.abs(TFull.denom - 91.6) < 1e-9 &&
      TFull.converted === 100 && Math.abs(TFull.tech - 10) < 1e-9 && TFull.total === 110 &&
      TFull.star === 3 && TFull.starLabel === '三星级' && TFull.requiredOk === true &&
      Math.abs(TFull.requiredEarned - 9.8) < 1e-9 && Math.abs(TFull.requiredNeed - 9.8) < 1e-9;
    const sLow = fullState86(); sLow.c['4.1.1'] = { score: 0.3 };
    const TLow = I86.totals(sLow, D86);
    const lowOk = I86.clauseValue(cs86.find(c => c.id === '4.1.1'), sLow) === 0 &&
      TLow.failRequired.indexOf('4.1.1') >= 0 && Math.abs(TLow.requiredEarned - 9.1) < 1e-9;
    const sFail = fullState86(); sFail.c['4.1.1'] = { score: 0 };
    const TFail = I86.totals(sFail, D86);
    const failOk = TFail.failRequired.indexOf('4.1.1') >= 0 && TFail.requiredOk === false && TFail.star === 0 &&
      TFail.starLabel === '不满足评价要求' && Math.abs(TFail.requiredEarned - 9.1) < 1e-9;
    const sNA = fullState86(); sNA.c['5.2.10'] = { na: true, score: 0 };
    const TNA = I86.totals(sNA, D86);
    const naOk = I86.clauseValue(cs86.find(c => c.id === '5.2.10'), sNA) === '○' &&
      Math.abs(TNA.denom - 90.5) < 1e-9 && Math.abs(TNA.projectNA - 1.1) < 1e-9 && TNA.converted === 100 &&
      I86.clauseValue(cs86.find(c => c.id === '4.4.1'), s0) === '—';
    const ch10 = I86.chapterStat(s0, D86, '10');
    const ch10Ok = Math.abs(ch10.designNA - 5.8) < 1e-9 && Math.abs(ch10.eff - 4.2) < 1e-9;
    /* 本地识别规则 */
    const sample86 = '项目名称：测试工业项目\n建设单位：某工业有限公司\n参与单位：某设计院\n绿植成活率95%，采用乔木、灌木、草地复层绿化。\n生产用水采用非传统水源比例为40%。\n景观绿化用水非传统水源利用率60%。\n环境影响报告书已获批复。\n厂界噪声监测达标。\n绿地率20%。';
    const rec86 = R86.recognize(sample86, D86);
    const recOk86 = rec86.project.name === '测试工业项目' && rec86.project.builder === '某工业有限公司' &&
      rec86.updates['4.4.6'] && rec86.updates['4.4.6'].score === 0.5 &&
      rec86.updates['6.3.6'] && rec86.updates['6.3.6'].score === 0.4 &&
      rec86.updates['6.3.7'] && rec86.updates['6.3.7'].score === 0.8 &&
      rec86.updates['8.1.1'] && rec86.updates['8.1.1'].score === 0.6 &&
      rec86.updates['8.3.1'] && rec86.updates['8.3.1'].score === 1.1 &&
      rec86.updates['4.4.5'] && rec86.updates['4.4.5'].score == null && /绿地率/.test(rec86.updates['4.4.5'].ev);
    const stApply86 = I86.emptyState();
    stApply86.c['4.4.6'] = { score: 0, ev: '人工填写' };
    const ap1 = R86.apply(rec86.updates, stApply86, { overwrite: false });
    const ap2 = R86.apply(rec86.updates, stApply86, { overwrite: true });
    const applyOk86 = stApply86.c['4.4.6'].score === 0 && stApply86.c['4.4.6'].ev === '人工填写' ||
      (stApply86.c['4.4.6'].score === 0.5 && stApply86.c['4.4.6'].ev === rec86.updates['4.4.6'].ev);
    const sk86 = I86.emptyState();
    sk86.c['4.4.6'] = { score: 0.2, ev: '人工填写' };
    const ap3 = R86.apply(rec86.updates, sk86, { overwrite: false });
    const fillOnlyOk86 = sk86.c['4.4.6'].score === 0.2 && sk86.c['4.4.6'].ev === '人工填写' &&
      ap3.skipped.indexOf('4.4.6') >= 0 && ap3.changed.indexOf('6.3.6') >= 0 && sk86.c['6.3.6'].score === 0.4;
    /* .gbr 序列化协议 */
    const ser86 = I86.serializeState(sFull);
    const pg86 = I86.parseGbr(ser86);
    const cross86 = I86.parseGbr(JSON.stringify({ app: 'gbrpt', stdId: 'gb50378-2024', state: {} }));
    const legacyGbr86 = I86.parseGbr(JSON.stringify({ app: 'gbrpt', version: 1, project: { name: '老版50378' }, c: {} }));
    const protoOk86 = pg86.ok && pg86.state && pg86.state.c['4.1.1'].score === 0.7 &&
      /"stdId":"gb50878-2013"/.test(ser86) && cross86.ok === false && /规范/.test(cross86.error || '') &&
      legacyGbr86.ok === false && /规范/.test(legacyGbr86.error || '');
    const sLv86 = fullState86(); sLv86.project.level = '二星级';
    const fillsLv86 = I86.buildFills(sLv86, D86);
    const szLv86 = I86.buildShenzhenData(sLv86, D86);
    const semLv86 = I86.buildSemantic(sLv86, D86, 'self');
    const sLvStarIn86 = fullState86(); sLvStarIn86.project.level = '★★';
    const sLvAuto86 = fullState86(); sLvAuto86.project.level = '';
    const fillsLvAuto86 = I86.buildFills(sLvAuto86, D86);
    /* 导出星级一律以项目自评等级 project.level 为准（与国标导出口径一致）；
       未选择时星级留空，不拿核算结果兜底；手选三星级即使 0 分/必达分待确认也按 ★★★ 导出 */
    const sZeroTarget86 = I86.emptyState(); sZeroTarget86.project.level = '三星级';
    const fillsZeroT86 = I86.buildFills(sZeroTarget86, D86);
    const szZeroT86 = I86.buildShenzhenData(sZeroTarget86, D86);
    const semZeroT86 = I86.buildSemantic(sZeroTarget86, D86, 'self');
    const lvFillOk86 = I86.levelStars('一星级') === '★' && I86.levelStars('二星级') === '★★' && I86.levelStars('三星级') === '★★★' &&
      I86.normalizeState(sLv86).project.level === '二星级' &&
      I86.normalizeState(sLvStarIn86).project.level === '二星级' &&
      I86.parseGbr(I86.serializeState(sLv86)).state.project.level === '二星级' &&
      fillsLv86.some(f => f.t === 'paraByText' && f.v === '自评星级：★★') &&
      fillsLv86.some(f => f.t === 'text' && f.l === D86.meta.loc.t1.star && f.v === '★★') &&
      szLv86.project.targetRank === 2 && szLv86.project.starText === '★★' && szLv86.summary.starText === '★★' &&
      semLv86.project.level === '二星级' && semLv86.summary.starLabel === '二星级' && semLv86.summary.finalStar === 2 &&
      fillsLvAuto86.some(f => f.t === 'paraByText' && f.v === '自评星级：') &&
      fillsLvAuto86.some(f => f.t === 'text' && f.l === D86.meta.loc.t1.star && f.v === '') &&
      !fillsLvAuto86.some(f => /[★]|星级待确认|三星级/.test(String(f.v || ''))) &&
      fillsZeroT86.some(f => f.t === 'paraByText' && f.v === '自评星级：★★★') &&
      fillsZeroT86.some(f => f.t === 'text' && f.l === D86.meta.loc.t1.star && f.v === '★★★') &&
      !fillsZeroT86.some(f => /星级待确认/.test(String(f.v || ''))) &&
      szZeroT86.project.targetRank === 3 && szZeroT86.project.starText === '★★★' && szZeroT86.summary.starText === '★★★' &&
      semZeroT86.project.level === '三星级' && semZeroT86.summary.starLabel === '三星级' && semZeroT86.summary.finalStar === 3;
    const sAtt86 = fullState86(); sAtt86.c['6.1.4'] = { att: '废水计算书\n环评批复' };
    const fillsAtt86 = I86.buildFills(sAtt86, D86);
    const activeAttMiss86 = D86.clauses.filter(c => c.type !== 'basic' && !c.preNo && ((c.materials && c.materials.length) || c.attRows))
      .filter(c => !D86.meta.loc.clauses[c.id] || D86.meta.loc.clauses[c.id].att == null).map(c => c.id);
    const fillAtt86 = fillsAtt86.find(f => f.t === 'cellAttRows' && f.l === 960) || {};
    const attFillOk86 = D86.meta.loc.clauses['6.1.4'].att === 960 && activeAttMiss86.length === 0 &&
      Array.isArray(fillAtt86.rows) && fillAtt86.rows.join('\n') === '1 废水计算书\n2 环评批复';
    const sAttGap86 = fullState86(); sAttGap86.c['6.1.4'] = { att: '2025 年检测报告\n\n废水计算书' };
    const fillAttGap86 = I86.buildFills(sAttGap86, D86).find(f => f.t === 'cellAttRows' && f.l === 960) || {};
    const attGapOk86 = Array.isArray(fillAttGap86.rows) && fillAttGap86.rows.join('\n') === '1 2025 年检测报告\n2\n3 废水计算书';
    const sBonus86 = I86.emptyState(); sBonus86.c['11.0.1'] = { score: 4 };
    const c11b86 = I86.chapterStat(sBonus86, D86, '11'); const TBonus86 = I86.totals(sBonus86, D86);
    const bonusChOk = Math.abs(c11b86.earned - 4) < 1e-9 && Math.abs(c11b86.bonus - 4) < 1e-9 &&
      TBonus86.chSelf['11'] === 4 && TBonus86.tech === 4;
    const fBlank86 = I86.buildFills(I86.emptyState(), D86);
    const loc411s = D86.meta.loc.clauses['4.1.1'].score, loc413s = D86.meta.loc.clauses['4.1.3'].score;
    const fBlank413_86 = fBlank86.filter(x => x.l === loc413s || x.l === D86.meta.loc.clauses['4.1.3'].ov);
    const sZeroOpt86 = I86.emptyState(); sZeroOpt86.c['4.1.3'] = { score: 0 };
    const fZero413_86 = I86.buildFills(sZeroOpt86, D86).filter(x => x.l === loc413s || x.l === D86.meta.loc.clauses['4.1.3'].ov);
    const sBasicF = I86.emptyState(); sBasicF.basic = { ev: 'EV86', att: 'AT86' };
    const fBasic86 = I86.buildFills(sBasicF, D86);
    const fillAttBasic86 = fBasic86.find(x => x.l === 64) || {};
    const pendingFillOk = fBlank86.some(x => x.l === loc411s && x.v === '待确认') &&
      fBlank413_86.length === 2 && fBlank413_86.every(x => x.v === '') &&
      fZero413_86.length === 2 && fZero413_86.every(x => x.v === '0') &&
      fBasic86.filter(x => x.l === 63).length === 1 && fBasic86.filter(x => x.l === 64).length === 1 &&
      (fBasic86.find(x => x.l === 63) || {}).v === 'EV86' &&
      Array.isArray(fillAttBasic86.rows) && fillAttBasic86.rows.join('\n') === '1 AT86';
    const rL86 = R86.recognize('景观绿化用水非传统水源利用率60%。', D86);
    const rP86 = R86.recognize('生产用水采用非传统水源利用率90%。', D86);
    const rN1 = R86.recognize('厂界环境噪声达标，未超标。', D86);
    const rN2 = R86.recognize('厂界环境噪声未达标，存在超标。', D86);
    const noise831Ok = !!(rN1.updates['8.3.1'] && rN1.updates['8.3.1'].score === 1.1) && !rN2.updates['8.3.1'];
    const stAuto86 = I86.emptyState();
    R86.apply(R86.recognize('生产用水采用非传统水源比例为40%。', D86).updates, stAuto86, { overwrite: false });
    R86.apply(R86.recognize('生产用水采用非传统水源比例为60%。', D86).updates, stAuto86, { overwrite: false });
    /* 第 12 条：6.3.6 否定词误判、8.1.1/8.3.1 同句临近、apply 按字段保护人工内容 */
    const rAllNeg = R86.recognize('生产用水未全部采用非传统水源，非传统水源利用率100%。', D86);
    const rEiaNeg = R86.recognize('环境影响报告书未获批准。', D86);
    const rEiaCross = R86.recognize('环境影响报告书已编制完成，项目立项已批准。', D86);
    const rEiaPending = R86.recognize('环境影响报告书已编制完成待批准。', D86);
    const rEiaOk = R86.recognize('环境影响报告书已获批复。', D86);
    const rNoiseCross = R86.recognize('厂界环境噪声监测点位已布设，项目符合规划。', D86);
    const rNoiseComma = R86.recognize('厂界噪声监测结果：昼间65dB、夜间55dB，均符合GB 12348要求。', D86);
    const rNoiseLaterNeg = R86.recognize('厂界噪声达标，但存在超标。', D86);
    const stField86 = I86.emptyState();
    stField86.c['6.3.6'] = { ev: '人工填写要点' };
    R86.apply(R86.recognize('生产用水采用非传统水源比例为40%。', D86).updates, stField86, { overwrite: false });
    const fieldMid86 = { ev: stField86.c['6.3.6'].ev, score: stField86.c['6.3.6'].score, aEv: !!stField86.c['6.3.6'].__autoEv, aScore: !!stField86.c['6.3.6'].__autoScore };
    R86.apply(R86.recognize('生产用水采用非传统水源比例100%，全部采用非传统水源。', D86).updates, stField86, { overwrite: false });
    const fieldEnd86 = { ev: stField86.c['6.3.6'].ev, score: stField86.c['6.3.6'].score, aEv: !!stField86.c['6.3.6'].__autoEv, aScore: !!stField86.c['6.3.6'].__autoScore };
    const fieldNorm86 = I86.normalizeState(stField86).c['6.3.6'];
    const ruleFix13Ok = rAllNeg.updates['6.3.6'] && rAllNeg.updates['6.3.6'].score === 0.4 &&
      !rEiaNeg.updates['8.1.1'] && !rEiaCross.updates['8.1.1'] && !rEiaPending.updates['8.1.1'] && rEiaOk.updates['8.1.1'] && rEiaOk.updates['8.1.1'].score === 0.6 &&
      !rNoiseCross.updates['8.3.1'] && rNoiseComma.updates['8.3.1'] && rNoiseComma.updates['8.3.1'].score === 1.1 && !rNoiseLaterNeg.updates['8.3.1'] &&
      fieldMid86.ev === '人工填写要点' && fieldMid86.score === 0.4 && fieldMid86.aEv === false && fieldMid86.aScore === true &&
      fieldEnd86.ev === '人工填写要点' && fieldEnd86.score === 0.6 && fieldEnd86.aEv === false && fieldEnd86.aScore === true &&
      !!(fieldNorm86 && fieldNorm86.__autoScore === true && fieldNorm86.__autoEv !== true);
    const r636pct86 = R86.recognize('生产用水 100% 采用非传统水源。', D86);
    const r636half86 = R86.recognize('生产用水 50% 采用非传统水源。', D86);
    const r637pct86 = R86.recognize('绿化用水 50% 采用非传统水源。', D86);
    const r637low86 = R86.recognize('绿化用水 20% 采用非传统水源。', D86);
    const r446cross86 = R86.recognize('场地保留原有乔木。\n建筑周边采用灌木、草坪绿化。\n绿植成活率95%。', D86);
    const ruleNew86Ok = !!(r636pct86.updates['6.3.6'] && r636pct86.updates['6.3.6'].score === 0.6 && /100%/.test(r636pct86.updates['6.3.6'].ev) &&
      r636half86.updates['6.3.6'] && r636half86.updates['6.3.6'].score === 0.4 && /50%/.test(r636half86.updates['6.3.6'].ev) &&
      r637pct86.updates['6.3.7'] && r637pct86.updates['6.3.7'].score === 0.8 && /50%/.test(r637pct86.updates['6.3.7'].ev) &&
      r637low86.updates['6.3.7'] && r637low86.updates['6.3.7'].score === 0 &&
      r446cross86.updates['4.4.6'] && r446cross86.updates['4.4.6'].score == null);
    const ruleSepOk = !rL86.updates['6.3.6'] && rL86.updates['6.3.7'] && rL86.updates['6.3.7'].score === 0.8 &&
      !rP86.updates['6.3.7'] && rP86.updates['6.3.6'] && rP86.updates['6.3.6'].score === 0.4 &&
      /60%/.test(stAuto86.c['6.3.6'].ev) && stAuto86.c['6.3.6'].score === 0.4 && noise831Ok && ruleFix13Ok && ruleNew86Ok;
    report('GB/T 50878 标准包：122 条数据/分值口径/选项一致性/计分与必达分/本地识别规则/压缩包协议',
      !!(manOk86 && tplOk86 && dataOk86 && emptyScoreOk && pendingPartialOk && fullOk && lowOk && failOk && naOk && ch10Ok && recOk86 && fillOnlyOk86 && protoOk86 && lvFillOk86 && attFillOk86 && attGapOk86 && bonusChOk && pendingFillOk && ruleSepOk),
      JSON.stringify({ manOk86, tplOk86, dataOk86, emptyScoreOk, pendingPartialOk, fullOk, lowOk, failOk, naOk, ch10Ok, recOk86, fillOnlyOk86, protoOk86, lvFillOk86, attFillOk86, attGapOk86, activeAttMiss86, bonusChOk, pendingFillOk, ruleSepOk, ruleFix13Ok, fieldMid86, fieldEnd86, optBad86: optBad86.slice(0, 6), exEmpty86: exEmpty86.slice(0, 6), locCl86, T0: T0.total, TPart86: TPart86.requiredPending.length, TFull: TFull.total }));
    /* 手填自由文本单字段上限：与国标一致 50000 字，项目字段/基本规定/条文评价及材料落盘裁剪；
       项目效果图 data URL 不属于手填文本，不能被截断 */
    const capMax86 = ST86.FREE_TEXT_MAX;
    const capBig86 = new Array(capMax86 + 124).join('字');
    const capScene86 = 'data:image/jpeg;base64,' + new Array(capMax86 + 200).join('A');
    const capSrc86 = { project: { name: capBig86, builder: capBig86, partner: capBig86, level: '一星级', sceneImg: capScene86 },
      basic: { ev: capBig86, att: capBig86 },
      c: { '6.1.4': { ev: capBig86, att: capBig86, src: capBig86 } } };
    const capSt86 = ST86.normalizeState(capSrc86, D86);
    const capSt61486 = capSt86.c['6.1.4'];
    const capBase86Ok = capMax86 === 50000 && capSt86.project.name.length === capMax86 &&
      capSt86.project.builder.length === capMax86 && capSt86.project.partner.length === capMax86 &&
      capSt86.project.sceneImg === capScene86 && capSt86.basic.ev.length === capMax86 && capSt86.basic.att.length === capMax86 &&
      capSt61486.ev.length === capMax86 && capSt61486.att.length === capMax86 && capSt61486.src.length === capMax86;
    report('GB/T 50878 手填自由文本单字段上限 50000 字：项目/基本规定/条文落盘裁剪，效果图 data URL 保持完整',
      capBase86Ok, JSON.stringify({ max: capMax86, name: capSt86.project.name.length, sceneLen: capSt86.project.sceneImg.length,
        basicEv: capSt86.basic.ev.length, basicAtt: capSt86.basic.att.length, cEv: capSt61486.ev.length, cAtt: capSt61486.att.length, cSrc: capSt61486.src.length }));
  } catch (e) { report('GB/T 50878 标准包数据/计分/规则回归', false, String(e && e.stack || e)); }

  /* 86b. 工业星级阈值等值边界：恰好 40/55/70 达级，低于 0.1 不提前升档（用最小合成数据直测 totals） */
  try {
    const SC86B = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const data86b = { clauses: [
      { id: 'req', ch: '4', type: 'score', scoreMax: 10, options: ['0', '10'], required: 10 },
      { id: 'flex', ch: '4', type: 'score', scoreMax: 90, options: ['0', '29.9', '30', '44.9', '45', '59.9', '60', '90'] },
      { id: 'bonus', ch: '11', type: 'bonus', scoreMax: 10, options: ['0', '10'] }
    ] };
    const mkState86b = function (flexScore) {
      const st = SC86B.emptyState();
      st.c.req = { score: 10 };
      st.c.flex = { score: flexScore };
      return st;
    };
    const cases86b = [
      { flex: 29.9, total: 39.9, star: 0, label: '未达星级' },
      { flex: 30, total: 40, star: 1, label: '一星级' },
      { flex: 44.9, total: 54.9, star: 1, label: '一星级' },
      { flex: 45, total: 55, star: 2, label: '二星级' },
      { flex: 59.9, total: 69.9, star: 2, label: '二星级' },
      { flex: 60, total: 70, star: 3, label: '三星级' }
    ];
    const got86b = cases86b.map(function (c) {
      const t = SC86B.totals(mkState86b(c.flex), data86b);
      return { flex: c.flex, total: t.total, star: t.star, label: t.starLabel, reqOk: t.requiredOk };
    });
    const boundary86bOk = got86b.every(function (g, i) {
      const c = cases86b[i];
      return g.reqOk === true && g.total === c.total && g.star === c.star && g.label === c.label;
    });
    report('GB/T 50878 星级阈值等值边界：恰好 40/55/70 分达一/二/三星级，低 0.1 分不提前升档',
      boundary86bOk, JSON.stringify(got86b));
  } catch (e) { report('GB/T 50878 星级阈值边界回归', false, String(e && e.stack || e)); }

  /* 87-88. 工业规范窗口：界面渲染/得分选择/条文说明/导出填充 + 模板实际填充后回读往返 */
  let w86 = null;
  try {
    const indStd86 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 8601, persist: true, defaultSession: true, standard: indStd86 });
    w86 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-86-ind' }
    });
    await w86.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1500));
    const exec86 = (code) => w86.webContents.executeJavaScript(code, true);
    const home86 = await exec86(`({
      std: window.GB_STD_ID || '',
      hasData: !!(window.GB_DATA && window.GB_DATA.clauses && window.GB_DATA.clauses.length === 122),
      hasApp: !!(window.GBIndApp && window.GBIndApp.route),
      stdText: (document.getElementById('stdNameText') || {}).textContent || '',
      tplBtn: (document.getElementById('btnTemplate') || {}).textContent || '',
      undoGoneInit: !document.getElementById('btnUndoInd'),
      tplNoteHidden: (function () { var e = document.getElementById('exportTplNote'); return !!(e && e.hidden); })(),
      tplNoteText: ((document.getElementById('exportTplNote') || {}).textContent || ''),
      viewText: (document.getElementById('view') || {}).innerText || '',
      navCount: document.querySelectorAll('#nav a').length,
      selfVisible: (function () { var e = document.querySelector('#exportMenu [data-export="self"]'); return !!(e && e.style.display !== 'none'); })(),
      shenzhenVisible: (function () { var e = document.querySelector('#exportMenu [data-export="shenzhen"]'); return !!(e && e.style.display !== 'none'); })(),
      shenzhenText: ((document.querySelector('#exportMenu [data-export="shenzhen"]') || {}).innerText || ''),
      materialsVisible: (function () { var e = document.querySelector('#exportMenu [data-export="materials"]'); return !!(e && e.style.display !== 'none'); })(),
      materialsText: ((document.querySelector('#exportMenu [data-export="materials"]') || {}).innerText || ''),
      allVisible: (function () { var e = document.querySelector('#exportMenu [data-export="all"]'); return !!(e && e.style.display !== 'none'); })(),
      allText: ((document.querySelector('#exportMenu [data-export="all"]') || {}).innerText || ''),
      reviewHidden: (function () { var e = document.querySelector('#exportMenu [data-export="review"]'); return !!(e && e.style.display === 'none'); })(),
      otherHidden: ['review'].every(function (k) { var e = document.querySelector('#exportMenu [data-export="' + k + '"]'); return e && e.style.display === 'none'; }),
      topMid: (document.getElementById('topbarMid') || {}).innerText || '',
      saveTag: (document.getElementById('saveTag') || {}).textContent || '',
      tbH: document.documentElement.style.getPropertyValue('--tb-h') || '',
      tbReal: Math.round((document.querySelector('.topbar') || { getBoundingClientRect: function () { return { height: 0 }; } }).getBoundingClientRect().height),
      blank0: window.GBIndApp.isWindowBlank(),
      caretFont: (function () { var e = document.querySelector('#btnNewPick .new-caret'); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; })(),
      pickW: (function () { var e = document.getElementById('btnNewPick'); return e ? Math.round(e.getBoundingClientRect().width) : 0; })(),
      pickH: (function () { var e = document.getElementById('btnNewPick'); return e ? Math.round(e.getBoundingClientRect().height) : 0; })(),
      newH: (function () { var e = document.getElementById('btnNew'); return e ? Math.round(e.getBoundingClientRect().height) : 0; })(),
      themeTxt: (document.getElementById('btnTheme') || {}).textContent || '',
      navWrap: (function () { var n = document.getElementById('nav'); return n ? getComputedStyle(n).flexWrap : ''; })(),
      t1: (function () {
        var t = document.querySelector('table.ind-t1-tbl'); if (!t) return null;
        var th = t.querySelector('thead th'), td = t.querySelector('tbody tr td');
        return {
          cols: t.querySelectorAll('thead th').length,
          firstW: th ? Math.round(th.getBoundingClientRect().width) : 0,
          rowH: td ? Math.round(td.getBoundingClientRect().height) : 0,
          thWrap: th ? th.scrollWidth <= th.clientWidth + 1 : false,
          codeN: t.querySelectorAll('thead th .t1-code').length
        };
      })(),
      navClip: (function () { var n = document.getElementById('nav'); return n ? (n.scrollWidth > n.clientWidth + 1) : true; })(),
      navLastIn: (function () { var n = document.getElementById('nav'), as = n ? n.querySelectorAll('a') : [], a = as[as.length - 1]; if (!a) return false; var r = a.getBoundingClientRect(), nr = n.getBoundingClientRect(); return r.right <= nr.right + 1 && r.bottom <= nr.bottom + 1; })(),
      localKeys: Object.keys(localStorage)
    })`);
    const pickScene86 = await exec86(`(function(){ var hit=null, orig=HTMLInputElement.prototype.click; HTMLInputElement.prototype.click=function(){ hit={type:this.type,accept:this.accept}; }; var el=document.querySelector('[data-pick-scene]'); if(el) el.click(); HTMLInputElement.prototype.click=orig; return hit; })()`);
    const homeOk86 = home86.std === 'gb50878-2013' && home86.hasData && home86.hasApp &&
      /50878/.test(home86.stdText) && home86.tplBtn === '模板' && home86.undoGoneInit === true &&
      home86.tplNoteHidden === false && /当前导出模板/.test(home86.tplNoteText || '') &&
      /自评估报告：内置模板/.test(home86.tplNoteText || '') && /绿色专篇（设计阶段）：内置模板/.test(home86.tplNoteText || '') &&
      !/审查报告/.test(home86.tplNoteText || '') &&
      /项目基本信息/.test(home86.viewText) && /表 1/.test(home86.viewText) && /基本规定/.test(home86.viewText) &&
      !/总得分 Q/.test(home86.viewText) && home86.navCount === 9 && home86.selfVisible && home86.shenzhenVisible && home86.materialsVisible && home86.allVisible && home86.reviewHidden && home86.otherHidden &&
      /绿色专篇/.test(home86.shenzhenText || '') &&
      /实际提交材料汇总表/.test(home86.materialsText || '') && /全部一起导出（2 份）/.test(home86.allText || '') &&
      /总得分/.test(home86.topMid) && /必达分/.test(home86.topMid) && /星级待确认/.test(home86.topMid) && /必达分待确认/.test(home86.topMid) &&
      /星级待确认/.test(home86.viewText) && /必达分待确认/.test(home86.viewText) &&
      home86.tbH && Math.abs(parseFloat(home86.tbH) - home86.tbReal) < 2 && home86.caretFont > 0 && home86.caretFont <= 9.5 &&
      home86.pickW >= 19 && home86.pickW <= 21 && home86.newH >= 28 && Math.abs(home86.pickH - home86.newH) <= 1 && home86.themeTxt === '🌙' &&
      home86.navWrap === 'wrap' && home86.navClip === false && home86.navLastIn === true &&
      home86.t1 && home86.t1.cols === 9 && home86.t1.firstW >= 125 && home86.t1.rowH > 0 && home86.t1.rowH <= 55 && home86.t1.thWrap === true && home86.t1.codeN === 8 &&
      home86.blank0 === true && pickScene86 && pickScene86.type === 'file' &&
      home86.localKeys.indexOf('gbrpt_ind_v1__gb50878-2013') >= 0;
    /* 参与单位名称：与国标一致的 mf-list 多行交互（一行一个单位、＋加行、✕删行） */
    const partnerUi86 = await exec86(`(function(){
      var box=document.querySelector('.mf-list[data-mf="partner"]');
      if(!box) return { ok:false, reason:'no partner mf-list' };
      var ins=box.querySelectorAll('input');
      if(!ins.length) return { ok:false, reason:'no input' };
      ins[0].value='参与单位甲'; ins[0].dispatchEvent(new Event('input',{bubbles:true}));
      var add=box.querySelector('[data-mf-add="partner"]'); if(add) add.click();
      var box2=document.querySelector('.mf-list[data-mf="partner"]'); var ins2=box2 ? box2.querySelectorAll('input') : [];
      if(ins2.length===2){ ins2[1].value='参与单位乙'; ins2[1].dispatchEvent(new Event('input',{bubbles:true})); }
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      var state2=st.project.partner;
      var del=box2 ? box2.querySelector('[data-mf-del="partner"]') : null; if(del) del.click();
      var box3=document.querySelector('.mf-list[data-mf="partner"]'); var ins3=box3 ? box3.querySelectorAll('input') : [];
      var state3=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.project.partner;
      st.project.partner='';
      return { ok: ins2.length===2 && state2==='参与单位甲\\n参与单位乙' && ins3.length===1 && state3==='参与单位乙', addN:ins2.length, state2:state2, delN:ins3.length, state3:state3 };
    })()`);
    report('GB/T 50878 项目基本信息：参与单位名称改为与国标一致的多行列表（＋加行/✕删行、状态按行保存）',
      !!(partnerUi86 && partnerUi86.ok), JSON.stringify(partnerUi86));
    /* 建设单位名称：标签与国标一致，同样改为 mf-list 多行列表（一行一个单位、＋加行、✕删行） */
    const builderUi86 = await exec86(`(function(){
      var box=document.querySelector('.mf-list[data-mf="builder"]');
      if(!box) return { ok:false, reason:'no builder mf-list' };
      var labelEl=box.closest('.field') ? box.closest('.field').querySelector('label') : null;
      var labelTxt=labelEl ? String(labelEl.textContent||'').trim() : '';
      var ins=box.querySelectorAll('input');
      if(!ins.length) return { ok:false, reason:'no builder input', labelTxt:labelTxt };
      ins[0].value='建设单位甲'; ins[0].dispatchEvent(new Event('input',{bubbles:true}));
      var add=box.querySelector('[data-mf-add="builder"]'); if(add) add.click();
      var box2=document.querySelector('.mf-list[data-mf="builder"]'); var ins2=box2 ? box2.querySelectorAll('input') : [];
      if(ins2.length===2){ ins2[1].value='建设单位乙'; ins2[1].dispatchEvent(new Event('input',{bubbles:true})); }
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      var state2=st.project.builder;
      var del=box2 ? box2.querySelector('[data-mf-del="builder"]') : null; if(del) del.click();
      var box3=document.querySelector('.mf-list[data-mf="builder"]'); var ins3=box3 ? box3.querySelectorAll('input') : [];
      var state3=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.project.builder;
      var oldSingle=!!document.querySelector('#view input[data-p="builder"]');
      st.project.builder='';
      return { ok: labelTxt==='建设单位名称' && !oldSingle && ins2.length===2 && state2==='建设单位甲\\n建设单位乙' && ins3.length===1 && state3==='建设单位乙',
        labelTxt:labelTxt, oldSingle:oldSingle, addN:ins2.length, state2:state2, delN:ins3.length, state3:state3 };
    })()`);
    report('GB/T 50878 项目基本信息：建设单位名称对齐国标标签与多行列表（＋加行/✕删行、状态按行保存）',
      !!(builderUi86 && builderUi86.ok), JSON.stringify(builderUi86));
    /* 手填字段超长输入：多行参与单位输入框粘贴超 50000 字应截断并提示，不撑大状态 */
    const capUi86 = await exec86(`(function(){
      var ST = window.GBIndState;
      var max = ST.FREE_TEXT_MAX;
      var big = new Array(max + 124).join('字');
      var el = document.querySelector('.mf-list[data-mf="partner"] input');
      if (!el) return { err: 'no partner input', max: max };
      el.value = big; el.dispatchEvent(new Event('input', { bubbles: true }));
      var st = window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      var out = { max: max, ui: el.value.length, stored: String(st.project.partner || '').length,
        toast: (document.getElementById('toast') || {}).textContent || '' };
      el.value = '参与单位甲'; el.dispatchEvent(new Event('input', { bubbles: true }));
      return out;
    })()`);
    report('GB/T 50878 参与单位超长粘贴截断到 50000 字并提示，状态与界面同步',
      !!(capUi86 && !capUi86.err && capUi86.max === 50000 && capUi86.ui === 50000 && capUi86.stored === 50000 &&
        /50000/.test(capUi86.toast || '') && /截断/.test(capUi86.toast || '')), JSON.stringify(capUi86));
    /* 章节页：表内选择 4.1.1 得分 */
    await exec86(`(function(){ var el=document.querySelector('[data-p="name"]'); el.value='测试工业项目'; el.dispatchEvent(new Event('input',{bubbles:true})); location.hash='#/c/4'; return true; })()`);
    await new Promise(r => setTimeout(r, 180));
    const ch86 = await exec86(`({
      head: (document.querySelector('.ch-head h2') || {}).textContent || '',
      has411: !!document.querySelector('select[data-score="4.1.1"]'),
      has414: !!document.querySelector('select[data-score="4.1.4"]'),
      totalTxt: (document.querySelector('tr.total') || {}).innerText || '',
      navOn: (document.querySelector('#nav a.on') || {}).textContent || '',
      blankAfter: window.GBIndApp.isWindowBlank(),
      dirtySess: JSON.parse(window.GBIndApp.dumpSession()).docs[0].dirty === true,
      opt411: (document.querySelector('select[data-score="4.1.1"] option[value=""]') || {}).textContent || '',
      opt414: (document.querySelector('select[data-score="4.1.4"] option[value=""]') || {}).textContent || '',
      noUnselLabel: (document.querySelector('.sub-tbl') || {}).innerText ? !/未选（/.test(document.querySelector('.sub-tbl').innerText) : false,
      headNoTpl: !/模板章名/.test((document.querySelector('.ch-head') || {}).innerText || '') &&
        !document.querySelector('.ch-head .right') && !document.querySelector('.ch-head a[data-go="#/"]'),
      tpl: (function(){
        var t=document.querySelector('table.ind-score-tbl'); if(!t) return null;
        var ths=[].slice.call(t.querySelectorAll('thead th')).map(function(x){ return x.textContent.trim(); });
        var r1=t.querySelector('tr[data-cid="4.1.1"]'), r2=t.querySelector('tr[data-cid="4.1.2"]');
        var sec=r1 && r1.querySelector('td.ind-sec-cell');
        return { ths:ths.join('|'), sec:sec?sec.textContent.trim():'', span:sec?sec.getAttribute('rowspan'):'',
          r1:r1?r1.children.length:0, r2:r2?r2.children.length:0, r2sec:!!(r2 && r2.querySelector('.ind-sec-cell')) };
      })()
    })`);
    const chOk86 = /第 4 章/.test(ch86.head) && ch86.has411 && ch86.has414 && /0/.test(ch86.totalTxt) && /4/.test(ch86.navOn) &&
      ch86.blankAfter === false && ch86.dirtySess === true &&
      ch86.opt411 === '—' && ch86.opt414 === '—' && ch86.noUnselLabel === true && ch86.headNoTpl === true &&
      ch86.tpl && ch86.tpl.ths === '名称|编号|标准条文|分值范围|必达分|自评得分' &&
      ch86.tpl.sec === '4.1 总体规划与厂址选择' && ch86.tpl.span === '4' &&
      ch86.tpl.r1 === 6 && ch86.tpl.r2 === 5 && ch86.tpl.r2sec === false;
    /* 吸顶章节导航真实点击：应跳到第 5 章，再点回第 4 章 */
    await exec86(`(function(){ var a=document.querySelector('#nav a[data-go="#/c/5"]'); if(a) a.click(); return !!a; })()`);
    await new Promise(r => setTimeout(r, 180));
    const navClick86 = await exec86(`({ hash: location.hash, head: (document.querySelector('.ch-head h2') || {}).textContent || '', on: (document.querySelector('#nav a.on') || {}).getAttribute ? (document.querySelector('#nav a.on') || {}).getAttribute('data-go') : '' })`);
    await exec86(`(function(){ var a=document.querySelector('#nav a[data-go="#/c/4"]'); if(a) a.click(); return !!a; })()`);
    await new Promise(r => setTimeout(r, 180));
    const navBack86 = await exec86(`({ hash: location.hash, head: (document.querySelector('.ch-head h2') || {}).textContent || '' })`);
    const navClickOk86 = navClick86.hash === '#/c/5' && /第 5 章/.test(navClick86.head) && navClick86.on === '#/c/5' && navBack86.hash === '#/c/4' && /第 4 章/.test(navBack86.head);
    await exec86(`(function(){ var sel=document.querySelector('select[data-score="4.1.1"]'); sel.value='0.7'; sel.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const afterSel86 = await exec86(`({ score: window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.c['4.1.1'].score, total: (document.querySelector('tr.total') || {}).innerText || '' })`);
    const selOk86 = afterSel86.score === 0.7 && /0\.7/.test(afterSel86.total);
    /* 条文详情：按钮选择、基本规定共享、○ 可选、条文说明 */
    await exec86(`location.hash='#/c/4.1.1'; true`);
    await new Promise(r => setTimeout(r, 160));
    const det86 = await exec86(`(function(){
      var tb=document.querySelector('#selfCard table.ind-score-detail-tbl');
      var sel=tb?tb.querySelector('select[data-score="4.1.1"]'):null;
      var tds=tb?[].slice.call(tb.querySelectorAll('tbody td')):[];
      var order=[].slice.call(document.querySelectorAll('#view .card-hd h2')).map(function(x){return x.textContent.trim();}).join('|');
      return { opts: sel?sel.options.length:0, hasSel:!!sel, noBtns:document.querySelectorAll('.ind-opt').length,
        order: order,
        ths: tb?[].slice.call(tb.querySelectorAll('thead th')).map(function(x){return x.textContent.trim();}).join('|'):'',
        vals: tds.map(function(x){return x.textContent.trim();}).join('|'),
        pill: (document.getElementById('clausePill') || {}).textContent || '', title: (document.querySelector('.clause-top .clause-title') || {}).innerText || '', mats: (document.getElementById('view') || {}).innerText || '' };
    })()`);
    const detOk86 = det86.opts >= 2 && det86.hasSel && det86.noBtns === 0 &&
      /^1 评价要点：\|2 得分情况：\|3 证明材料：\|4 实际提交材料/.test(det86.order || '') &&
      det86.ths === '评价内容|分值|分值范围|自评得分' && /^申请评价的项目建设时应符合/.test(det86.vals) &&
      /\|0\.7\|0\.7\|/.test(det86.vals) && /0\.7/.test(det86.pill) && /4\.1\.1/.test(det86.title) &&
      /1 评价要点：/.test(det86.mats) && /2 得分情况：/.test(det86.mats) &&
      /3 证明材料：/.test(det86.mats) && /建议提交清单：/.test(det86.mats) &&
      /4 实际提交材料\(路径应与“3 证明材料”相对应）：/.test(det86.mats);
    /* 实际提交材料按工业模板编号行渲染（4.1.1 模板 7 行），序号可编辑、可增减行，逐行输入写回换行字符串 */
    const attUi86 = await exec86(`(function(){
      var inputs=[].slice.call(document.querySelectorAll('.ind-att-list input[data-att]'));
      if (inputs.length !== 7) return { n: inputs.length };
      var nos=[].slice.call(document.querySelectorAll('.ind-att-list .ind-att-no-in')).map(function(x){return x.value;});
      inputs[0].value='设计说明及图纸'; inputs[0].dispatchEvent(new Event('input',{bubbles:true}));
      inputs[1].value='规划许可证'; inputs[1].dispatchEvent(new Event('input',{bubbles:true}));
      inputs[1].value='规划许可证（已修改）'; inputs[1].dispatchEvent(new Event('input',{bubbles:true}));
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      return { n: inputs.length, nos: nos.join(''), att: st.c['4.1.1'].att, row0: inputs[0].value, row1: inputs[1].value,
        add: !!document.querySelector('.ind-att-add'), del: document.querySelectorAll('.ind-att-del').length };
    })()`);
    const attUiOk86 = attUi86.n === 7 && attUi86.nos === '1234567' && attUi86.att === '设计说明及图纸\n规划许可证（已修改）' && attUi86.row0 === '设计说明及图纸' && attUi86.row1 === '规划许可证（已修改）' && attUi86.add && attUi86.del === 7;
    await exec86(`(function(){ var s=document.querySelector('#selfCard select[data-score="4.1.1"]'); s.value='0'; s.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const zero86 = await exec86(`window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.c['4.1.1'].score`);
    await exec86(`(function(){ var s=document.querySelector('#selfCard select[data-score="4.1.1"]'); s.value='0.7'; s.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const detOptOk86 = zero86 === 0;
    await exec86(`location.hash='#/c/3.1.1'; true`);
    await new Promise(r => setTimeout(r, 150));
    const basic86 = await exec86(`(function(){ var ta=document.querySelector('textarea[data-b="ev"]'); ta.value='基本规定共享要点'; ta.dispatchEvent(new Event('input',{bubbles:true})); var ai=[].slice.call(document.querySelectorAll('.ind-att-list input[data-batt]')); if(ai.length){ ai[0].value='基本规定材料'; ai[0].dispatchEvent(new Event('input',{bubbles:true})); } var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state; return { ok: !!ta, n: ai.length, att: (st.basic||{}).att||'' }; })()`);
    await exec86(`location.hash='#/c/3.1.2'; true`);
    await new Promise(r => setTimeout(r, 150));
    const basicShare86 = await exec86(`(document.querySelector('textarea[data-b="ev"]') || {}).value || ''`);
    const basicAttShare86 = await exec86(`(document.querySelector('.ind-att-list input[data-batt="0"]') || {}).value || ''`);
    await exec86(`location.hash='#/c/5.2.10'; true`);
    await new Promise(r => setTimeout(r, 150));
    const na86a = await exec86(`(function(){ var s=document.querySelector('#selfCard select[data-score="5.2.10"]'); if(!s) return {no:true}; s.value='○'; s.dispatchEvent(new Event('change',{bubbles:true})); return {ok:true}; })()`);
    await new Promise(r => setTimeout(r, 150));
    const na86b = await exec86(`({ na: !!window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.c['5.2.10'].na, pill: (document.getElementById('clausePill') || {}).textContent || '' })`);
    const naOptOk86 = na86a.ok === true && na86b.na === true && /○/.test(na86b.pill);
    await exec86(`location.hash='#/'; true`);
    await new Promise(r => setTimeout(r, 160));
    const naHome86 = await exec86(`(function(){ var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state; var T=window.GB_IND_IO.totals(st, window.GB_DATA); var text=(document.querySelector('#view table.tbl')||{}).innerText||''; return { eff5:T.chEff['5'], text:text }; })()`);
    const naEffOk86 = Math.abs(naHome86.eff5 - 24.3) < 1e-9 && naHome86.text.indexOf('24.3') >= 0 && naHome86.text.indexOf('25.4') < 0;
    await exec86(`location.hash='#/c/4.1.1'; true`);
    await new Promise(r => setTimeout(r, 150));
    const expClick86 = await exec86(`(function(){ var b=document.getElementById('btnExp'); if(!b) return null; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 240));
    const exp86 = await exec86(`(function(){ var v=document.getElementById('view')||{}; var imgs=v.querySelectorAll? v.querySelectorAll('.tx-pg img'):[]; var first=imgs[0]||null; return { text:v.innerText||'', hash:location.hash, imgN:imgs.length, imgSrc:first?first.getAttribute('src'):'', hasCard:!!document.getElementById('indExpCard'), hasCollapse:!!document.getElementById('btnCollapseExp') }; })()`);
    const expImgClick86 = await exec86(`(function(){ var im=document.querySelector('.tx-pg img'); if(!im) return false; im.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 150));
    const expOverlay86 = await exec86(`({ has:!!document.querySelector('.tx-view'), src:(document.querySelector('.tx-view img')||{}).getAttribute? (document.querySelector('.tx-view img')||{}).getAttribute('src'):'' })`);
    await exec86(`(function(){ var v=document.querySelector('.tx-view'); if(!v) return false; v.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 120));
    const expOverlayGone86 = await exec86(`!document.querySelector('.tx-view')`);
    const expBackClick86 = await exec86(`(function(){ var b=document.querySelector('.exp-nav.mid'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 200));
    const expAfter86 = await exec86(`({ hash: location.hash, hasExp: !!document.querySelector('.exp-wrap'), btn: (document.getElementById('btnExp') || {}).textContent || '' })`);
    await exec86(`location.hash='#/c/7.2.6/exp'; true`);
    await new Promise(r => setTimeout(r, 220));
    const exp72686 = await exec86(`({ hasTable: !!document.querySelector('.exp-table'), text: (document.getElementById('view') || {}).innerText || '', img: (document.querySelector('.tx-pg img') || {}).getAttribute ? (document.querySelector('.tx-pg img') || {}).getAttribute('src') : '' })`);
    const expData86 = await exec86(`(function(){ var D=window.GB_DATA; var c311=D.clauses.find(c=>c.id==='3.1.1'), c411=D.clauses.find(c=>c.id==='4.1.1'); return { noOld: !('scope' in c311) && !('stage' in c311), ex311: (c311.ex[0]||'').slice(0,24), pg311: c311.pg, txp311: c311.txp, txc311: c311.txc[0], pg411: c411.pg, txc411: c411.txc[0], empty103: D.clauses.filter(c=>/^10\\.3\\.[123]$/.test(c.id) && c.ex.length===0).length }; })()`);
    /* 与 50378 对齐的小交互：条文页底部操作条、回到得分表定位高亮、章节返回总览、搜索多词与键盘选择 */
    await exec86(`location.hash='#/c/5/5.2.8'; true`);
    await new Promise(r => setTimeout(r, 200));
    const clauseUi86 = await exec86(`({ hash: location.hash, foot: !!document.querySelector('.clause-foot'), exp2: !!document.getElementById('btnExp2'), back2: !!document.getElementById('btnBack2'), prev2: !!document.getElementById('btnPrev2'), next2: !!document.getElementById('btnNext2'), backTop: (document.getElementById('btnBack') || {}).textContent || '' })`);
    const backClick86 = await exec86(`(function(){ var b=document.getElementById('btnBack2'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 300));
    const backGlow86 = await exec86(`(function(){ var a=document.querySelector('[data-clause-link="5.2.8"]'); var tr=a && a.closest('tr'); return { hash: location.hash, flash: !!(tr && tr.classList.contains('flash')), hasReturn: !!document.querySelector('.crumb a[data-go="#/"]'), noHeadBtn: !document.querySelector('.ch-head [data-go="#/"]'), linked: !!a }; })()`);
    const clauseUiOk86 = clauseUi86.foot && clauseUi86.exp2 && clauseUi86.back2 && clauseUi86.prev2 && clauseUi86.next2 && /回到得分表/.test(clauseUi86.backTop) &&
      backClick86 === true && backGlow86.hash === '#/c/5' && backGlow86.flash === true && backGlow86.hasReturn === true && backGlow86.noHeadBtn === true && backGlow86.linked === true;
    const srchOpen86 = await exec86(`(function(){ location.hash='#/'; var b=document.getElementById('btnSearch'); if(b) b.click(); var inp=document.getElementById('srchInput'); inp.value='节能 照明'; inp.dispatchEvent(new Event('input',{bubbles:true})); var items=[].slice.call(document.querySelectorAll('#srchList .sr-i')); return { hidden: (document.getElementById('srch') || {}).hidden, n: items.length, cnt: (document.getElementById('srchCount') || {}).textContent || '', dataI: !!(items[0] && items[0].hasAttribute('data-i')) }; })()`);
    await exec86(`(function(){ var inp=document.getElementById('srchInput'); inp.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})); return true; })()`);
    const srchKey86 = await exec86(`(function(){ var items=[].slice.call(document.querySelectorAll('#srchList .sr-i')); return { active: items.findIndex(function(el){ return el.classList.contains('on'); }) }; })()`);
    await exec86(`(function(){ var inp=document.getElementById('srchInput'); inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return true; })()`);
    await new Promise(r => setTimeout(r, 240));
    const srchNav86 = await exec86(`({ hash: location.hash, clause: !!document.querySelector('.clause-top'), closed: (document.getElementById('srch') || {}).hidden })`);
    const srchUiOk86 = srchOpen86.hidden === false && srchOpen86.n >= 2 && /条结果/.test(srchOpen86.cnt) && srchOpen86.dataI && srchKey86.active === 1 &&
      /^#\/c\/5\/5\.2\.[79]$/.test(srchNav86.hash) && srchNav86.clause === true && srchNav86.closed === true;
    const expOk86 = expClick86 === true && exp86.hash === '#/c/4/4.1.1/exp' &&
      /条文说明/.test(exp86.text) && /建设项目的性质、组成、规模/.test(exp86.text) && /标准 PDF 第 59 页/.test(exp86.text) &&
      /绿色工业建筑评价技术细则/.test(exp86.text) && exp86.imgN >= 1 && /tx\/gb50878\/c\/4\.1\.1_1\.webp/.test(exp86.imgSrc) &&
      exp86.hasCard === false && exp86.hasCollapse === false &&
      expImgClick86 === true && expOverlay86.has && /tx\/gb50878\/c\/4\.1\.1_1\.webp/.test(expOverlay86.src || '') && expOverlayGone86 === true &&
      expBackClick86 === true && expAfter86.hash === '#/c/4/4.1.1' && expAfter86.hasExp === false && /^📖 条文说明/.test(expAfter86.btn) &&
      exp72686.hasTable && /铁路运输距离/.test(exp72686.text) && /tx\/gb50878\/c\/7\.2\.6_1\.webp/.test(exp72686.img || '') &&
      expData86.noOld && expData86.ex311.indexOf('区域和产业发展规划是指') === 0 && expData86.pg311 === 55 &&
      expData86.txp311[0] === 7 && expData86.txc311 === 'gb50878/c/3.1.1_1.webp' && expData86.pg411 === 59 && expData86.empty103 === 0;
    /* 第 11 章附加分：章节页自评得分/合计/进度条应显示实际附加分而不是 0 */
    await exec86(`(function(){ var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state; st.c['11.0.1']={score:4}; location.hash='#/c/11'; return true; })()`);
    await new Promise(r => setTimeout(r, 180));
    const ch11ui86 = await exec86(`({ meta:(document.querySelector('.ch-head .meta')||{}).innerText||'', pill:(document.querySelector('.card-hd .pill')||{}).innerText||'', total:(document.querySelector('tr.total')||{}).innerText||'',
      th11:[].slice.call(document.querySelectorAll('table.ind-score-tbl thead th')).map(function(x){return x.textContent.trim();}).join('|'),
      badge11:!!document.querySelector('table.ind-score-tbl .badge') })`);
    const ch11UiOk86 = /自评得分\s*4/.test(ch11ui86.meta) && /合计\s*4\s*\/\s*10/.test(ch11ui86.pill) && !/4\s*\/\s*0/.test(ch11ui86.pill) && /4/.test(ch11ui86.total) &&
      ch11ui86.th11 === '编号|标准条文|分值范围|必达分|自评得分' && ch11ui86.badge11 === false;
    await exec86(`location.hash='#/c/4'; true`);
    await new Promise(r => setTimeout(r, 180));
    const preNoUi86 = await exec86(`(function(){ var tr=document.querySelector('tr[data-cid="4.4.1"]'); if(!tr) return { no:true }; var cell=tr.querySelector('.ind-self-cell'); return { txt:(cell||{}).textContent||'', select:!!(cell && cell.querySelector('select')) }; })()`);
    const preNoUiOk86 = preNoUi86.no !== true && /设计阶段不参评/.test(preNoUi86.txt || '') && preNoUi86.select === false;
    await exec86(`location.hash='#/c/4.4.1'; true`);
    await new Promise(r => setTimeout(r, 180));
    const preNoMat86 = await exec86(`(function(){ var hd=[].slice.call(document.querySelectorAll('#view .card-hd h2')).map(function(x){return x.textContent.trim();}).join('|'); var li=[].slice.call(document.querySelectorAll('#view .ind-matlist li')).map(function(x){return x.textContent.trim();}); var ctrl=document.querySelectorAll('#view .card textarea, #view .card [data-sn-open], #view .card [data-sn-save], #view .card [data-clean-ta]').length; var hints=[].slice.call(document.querySelectorAll('#view .card .hint')).map(function(x){return x.textContent.trim();}).filter(function(x){return x==='设计阶段不参评';}).length; return { hd:hd, li:li, has3:!!document.querySelector('#view .ind-matlist'), ctrl:ctrl, hints:hints }; })()`);
    const preNoMatOk86 = /1 评价要点：\|2 得分情况：\|3 证明材料：\|4 实际提交材料/.test(preNoMat86.hd || '') && preNoMat86.has3 === true && preNoMat86.li.length === 3 && preNoMat86.li[1] === '土地复垦项目验收报告' && preNoMat86.ctrl === 0 && preNoMat86.hints === 3;
    /* 导出点击：填满全部评分项，截获 export-ind 的 fills */
    const fills86 = await exec86(`(function(){
      var D=window.GB_DATA, st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      D.clauses.forEach(function(c){ if(c.type==='basic'||c.preNo) return; st.c[c.id]={score:Number(c.scoreMax)}; });
      st.project.name='2025 智能工厂';
      st.c['4.1.1'].ev='1 满足要求';
      st.c['4.1.1'].att='2025 设计说明及图纸\\n规划许可证（已修改）';
      st.c['6.1.4'].att='废水计算书\\n\\n2025 年检测报告\\n环评批复';
      st.basic={ev:'1 基本规定评价要点', att:'2025 基本规定材料'};
      st.c['4.4.1']={ev:'不应导出的评价要点', att:'不应导出的材料', score:0.5};
      st.project.builder='申报单位甲'; st.project.partner='参与单位乙\\n参与单位丙';
      location.hash='#/'; window.GBIndApp.route();
      return window.GB_IND_IO.buildFills(st, D);
    })()`);
    const lvUi86 = await exec86(`(function(){
      var sel=document.querySelector('#view select[data-p="level"]');
      var opts=sel?Array.prototype.map.call(sel.options,function(o){return o.value;}):[];
      var optTexts=sel?Array.prototype.map.call(sel.options,function(o){return o.textContent;}).join('|'):'';
      var fld=sel && sel.closest('.field');
      var label=fld && fld.querySelector('label') ? fld.querySelector('label').textContent : '';
      if (sel) {
        sel.value='二星级';
        sel.dispatchEvent(new Event('input',{bubbles:true}));
        sel.dispatchEvent(new Event('change',{bubbles:true}));
      }
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      var lv1=st.project.level;
      var hint1=(document.getElementById('gradeHint')||{}).textContent||'';
      var sync=document.querySelector('[data-sync-level]');
      var syncText=sync?sync.textContent:'';
      var hasSync=!!sync;
      var topTxt=(document.getElementById('topbarMid')||{}).textContent||'';
      var t1Txt=(document.querySelector('#view .ind-t1-tbl')||{}).textContent||'';
      if (sync) sync.click();
      var st2=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      return { has:!!sel, label:label||'', opts:opts, optTexts:optTexts, lv1:lv1, hint1:hint1, syncText:syncText, topTxt:topTxt, t1Txt:t1Txt, hasSync:hasSync, lv2:st2.project.level, hint2:(document.getElementById('gradeHint')||{}).textContent||'', selVal:sel?sel.value:'' };
    })()`);
    const lvUiOk86 = lvUi86.has && lvUi86.label === '项目自评等级' && lvUi86.opts.join('|') === '|一星级|二星级|三星级' &&
      lvUi86.optTexts === '— 请选择 —|★|★★|★★★' &&
      lvUi86.lv1 === '二星级' && /项目自评等级「★★」与按当前数据核算结果「★★★」不一致/.test(lvUi86.hint1 || '') && /导出将按所选项目自评等级「★★」填写/.test(lvUi86.hint1 || '') && lvUi86.hasSync === true &&
      lvUi86.syncText === '采用★★★' && /★★/.test(lvUi86.topTxt || '') && !/★★★/.test(lvUi86.topTxt || '') && /自评星级：★★/.test(lvUi86.t1Txt || '') &&
      lvUi86.lv2 === '三星级' && lvUi86.selVal === '三星级' && /项目自评等级：★★★（与核算结果一致）/.test(lvUi86.hint2 || '');
    let cap86 = null;
    mocks.exportIndMock = (payload) => { cap86 = payload; return { ok: false, canceled: true }; };
    await new Promise(r => setTimeout(r, 100));
    await exec86(`(function(){ var b=document.querySelector('#exportMenu [data-export="self"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 220));
    const pre86 = await exec86(`(function(){
      var pre=document.getElementById('pre'), go=document.getElementById('preGo');
      return { hidden: !pre || pre.hidden, title: (document.getElementById('preTitle')||{}).textContent||'',
        goText: (go||{}).textContent||'', goHidden: !go || go.style.display === 'none',
        backText: (document.getElementById('preBack')||{}).textContent||'' };
    })()`);
    if (pre86 && pre86.hidden === false) {
      await exec86(`(function(){ var b=document.getElementById('preGo'); if(b) b.click(); return true; })()`);
      await new Promise(r => setTimeout(r, 260));
    }
    mocks.exportIndMock = null;
    function hasFill86(l, v) { return !!(cap86 && cap86.fills || []).some(f => f && ((f.t === 'text' || f.t === 'cellAll') && f.l === l && String(f.v) === String(v) || f.t === 'cellAttRows' && f.l === l && Array.isArray(f.rows) && f.rows.join('\n') === String(v))); }
    const fillsOk86 = !!(cap86 && cap86.fills && cap86.fills.length > 100) &&
      pre86 && pre86.hidden === false && /提醒/.test(pre86.title || '') && pre86.goHidden === false &&
      pre86.goText === '忽略提醒，仍然导出' && pre86.backText === '返回修改' &&
      hasFill86(1, '2025 智能工厂') && hasFill86(3, '申报单位甲') && hasFill86(5, '参与单位乙\n参与单位丙') &&
      hasFill86(35, '91.6') && hasFill86(55, '100.0') && hasFill86(57, '10.0') && hasFill86(59, '110.0') &&
      hasFill86(61, '★★★') && hasFill86(142, '—') && hasFill86(195, '0.7') && hasFill86(187, '1 满足要求') &&
      hasFill86(63, '1 基本规定评价要点') && hasFill86(64, '1 2025 基本规定材料') &&
      hasFill86(196, '1 2025 设计说明及图纸\n2 规划许可证（已修改）') &&
      hasFill86(960, '1 废水计算书\n2\n3 2025 年检测报告\n4 环评批复') &&
      !(cap86.fills || []).some(f => f && /不应导出/.test(String(f.v || ''))) &&
      (cap86.fills || []).some(f => f && f.t === 'paraByText' && f.v === '自评星级：★★★') &&
      !(cap86.fills || []).some(f => f && f.t === 'paraByText' && /三星级/.test(String(f.v || '')));
    report('GB/T 50878 界面：独立前端加载、总览/自评星级/章节/条文详情、得分选择、基本规定共享、○可不参评、实际提交材料编号行、条文说明与导出 fills',
      !!(homeOk86 && chOk86 && navClickOk86 && selOk86 && detOk86 && detOptOk86 && attUiOk86 && basic86.ok && basic86.n === 13 && basic86.att === '基本规定材料' && basicShare86 === '基本规定共享要点' && basicAttShare86 === '基本规定材料' && naOptOk86 && naEffOk86 && expOk86 && clauseUiOk86 && srchUiOk86 && ch11UiOk86 && preNoUiOk86 && preNoMatOk86 && lvUiOk86 && fillsOk86),
      JSON.stringify({ homeOk86, chOk86, navClickOk86, navClick86, navBack86, selOk86, detOk86, detOptOk86, attUiOk86, basic86, basicShare86, basicAttShare86, naOptOk86, naEffOk86, expOk86, exp86: { hash: exp86.hash, imgN: exp86.imgN, imgSrc: exp86.imgSrc, hasCard: exp86.hasCard }, expAfter86, exp72686: { hasTable: exp72686.hasTable, img: exp72686.img }, expData86, expImgClick86, expOverlay86, expOverlayGone86, expBackClick86, clauseUiOk86, clauseUi86, backClick86, backGlow86, srchUiOk86, srchOpen86, srchKey86, srchNav86, ch11UiOk86, preNoUiOk86, preNoUi86, preNoMatOk86, preNoMat86, lvUiOk86, lvUi86, pre86, fillsOk86, pickScene86, home86: Object.assign({}, home86, { viewText: String(home86.viewText || '').slice(0, 120), localKeys: undefined }), ch86, naHome86: { eff5: naHome86.eff5 }, ch11ui86, det86, detOk86 }));

    /* 88. 用 docx-engine 实际填充工业模板，再用 GB_IND_IO.parseDocxXml 回读整份报告 */
    let rtOk = false, rtDetail = {};
    if (fillsOk86) {
      const tmp88 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-ind-docx-'));
      const out88 = path.join(tmp88, 'out.docx');
      try {
        const tplPath88 = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
        const de88 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
        const fillRes88 = await de88.fillTemplate(tplPath88, cap86.fills, out88);
        const zipSafe88 = require(path.join(ROOT, 'desktop', 'zip-safe.js'));
        const zip88 = await zipSafe88.loadZipSafe(fs.readFileSync(out88), zipSafe88.LIMITS.REPORT);
        const xml88 = await zip88.file('word/document.xml').async('string');
        const parsed88 = await exec86(`(function(xml){
          var r = window.GB_IND_IO.parseDocxXml(xml, window.GB_DATA);
          if (!r.ok) return { ok:false, error:r.error };
          var s = r.state;
          return { ok:true, warnings:r.warnings||[], summary:r.summary, name:s.project.name, builder:s.project.builder, partner:s.project.partner, level:s.project.level,
            basic:s.basic, c411:s.c['4.1.1'], c411ev:s.c['4.1.1'].ev, c411att:s.c['4.1.1'].att, c614att:(s.c['6.1.4']||{}).att || '', c5210:s.c['5.2.10'], c111:s.c['11.0.1'],
            filled: Object.keys(s.c).filter(function(k){ return s.c[k] && (s.c[k].score!=null || s.c[k].na); }).length };
        })(${JSON.stringify(xml88)})`);
        const crossXml88 = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>GB/T 50378-2019 绿色建筑评价标准 自评估报告</w:t></w:r></w:p></w:body></w:document>';
        const crossRes88 = await exec86(`window.GB_IND_IO.parseDocxXml(${JSON.stringify(crossXml88)}, window.GB_DATA)`);
        const stateFull86 = await exec86(`(function(){ var D=window.GB_DATA, st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state; var ev='',att=''; var out={}; D.clauses.forEach(function(c){ if(c.type==='basic'||c.preNo) return; var s=st.c[c.id]||{}; out[c.id]=s.score; }); return {scores:out, c411ev:s_ev(st)}; function s_ev(s){ return (s.c['4.1.1']||{}).ev||''; } })()`).catch(() => null);
        rtDetail = { fillRes88: fillRes88 && { filled: fillRes88.filled, skipped: fillRes88.skipped }, parsed88: Object.assign({}, parsed88, { c411ev: String(parsed88.c411ev || '').slice(0, 30) }), crossErr: crossRes88 && crossRes88.error, xmlLen: xml88.length };
        rtOk = !!(fillRes88 && fillRes88.filled > 100) && parsed88.ok === true &&
          parsed88.name === '2025 智能工厂' && parsed88.builder === '申报单位甲' && parsed88.partner === '参与单位乙\n参与单位丙' &&
          parsed88.level === '三星级' && parsed88.c614att === '废水计算书\n2025 年检测报告\n环评批复' &&
          parsed88.basic.ev === '1 基本规定评价要点' && parsed88.basic.att === '2025 基本规定材料' &&
          parsed88.c411 && parsed88.c411.score === 0.7 && parsed88.c411att === '2025 设计说明及图纸\n规划许可证（已修改）' &&
          parsed88.c411ev === '1 满足要求' &&
          /4\.1\.1/.test(parsed88.c411ev || '') === false &&
          parsed88.summary && parsed88.summary.total === 110 && parsed88.summary.starLabel === '三星级' &&
          parsed88.warnings.every(function (w) { return !/50878|标准标识/.test(w); }) &&
          crossRes88 && crossRes88.ok === false && /50378/.test(crossRes88.error || '');
      } catch (err88) { rtDetail = { error: String(err88 && err88.stack || err88) }; }
      finally { try { fs.rmSync(tmp88, { recursive: true, force: true }); } catch (e) { } }
    }
    report('GB/T 50878 Word 往返：docx-engine 填充工业模板 → parseDocxXml 回读封面/表1/逐条得分与评价要点，跨规范 50378 报告拦截',
      rtOk, JSON.stringify(rtDetail));
    /* 88b. 工业 PDF / .doc 纯文本回读：总览表得分、区间分值、可不参评、设计阶段不参评、折行合并、表格还原去重、附录不串入 */
    let pdfRtOk = false, pdfRtDetail = {};
    try {
      const ext88b = require(path.join(ROOT, 'desktop', 'extract.js'));
      const tplTxt88b = await ext88b.readDocxText(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'));
      const tplParsed88b = await exec86(`(function(text){
        var r = window.GB_IND_IO.parsePdfText(text, window.GB_DATA);
        if (!r.ok) return { ok:false, error:r.error };
        var n = 0; Object.keys(r.state.c).forEach(function(k){ var o=r.state.c[k]||{}; if (o.score!=null || o.na) n++; });
        return { ok:true, warnings:r.warnings||[], n:n, c411:(r.state.c['4.1.1']||{}).score, c422:(r.state.c['4.2.2']||{}).score };
      })(${JSON.stringify(tplTxt88b)})`);
      const pdfFixture88b = [
        '第 1 页', '绿色工业建筑设计标识申报', '申报项目名称：PDF 测试工业项目', '申报单位名称：PDF 测试单位有限公司',
        '参与单位名称：PDF 测试设计院有限公司', 'PDF 测试咨询有限公司', '自评星级：★', '第 2 页', '表 1 PDF 测试工业项目 规划设计阶段得分情况',
        '项目总得分 70.0 自评星级 ★', '第 3 页', '3 基本规定',
        '3.1.1 测试一', '3.1.2 测试二', '3.1.3 测试三', '3.1.4 测试四', '3.1.5 测试五', '3.1.6 测试六',
        '1 评价要点：', '基本规定评价内容',
        '2 证明材料：', '建议提交清单：', '3 实际提交材料：',
        '1 基本规定材料：1、基本材料\\土地证', '2 单击此处输入文字。单击此处输入文字。',
        '第 4 页', '4 可持续发展的建设场地', '分值范 必达 自评', '名称 编号 标准条文', '围 分 得分',
        '4.1.1 0.7 0.7 0.7', '4.1.4 0.5～0.7 — 0.5', '5.2.12 0.8 — ○', '4.4.1 0.5 — —', '总分 9.4',
        '第 5 页', '4.1.1 申请评价测试条文', '1 评价要点：', '第一行要点', '第二行要点',
        '2 得分情况：', '1 测试项 0.7 0.7 0.7', '3 证明材料：', '建议提交清单：', '1 不存在的清单',
        '4 实际提交材料(路径应与“3 证明材料”相对应）：', '材料一：1、基本材料\\土地证', '材料二：2、规划设计\\规划设',
        '第 6 页', '计\\总平面图', '6', '【表格还原】', '1 不存在的清单', '材料一：1、基本材料\\土地证', '',
        '第 7 页', '4.1.4 测试区间条文', '1 评价要点：', '区间要点', '2 得分情况：', '0.5', '1 测试项 0.5',
        '3 证明材料：', '建议提交清单：', '4 实际提交材料：', '1 总平面施工图', '2 环境影响评价报告书（表）及批复', '3 单击此处输入文字。',
        '第 8 页', '4.2.3 不参评测试', '1 评价要点：', '本项目不参评', '4.4.1 设计阶段测试', '设计阶段不参评。',
        '第 9 页', '四 附录', '附录 A 测试附录', '4.2.3 附录内容'
      ].join('\n');
      const sample88b = await exec86(`(function(text){
        var r = window.GB_IND_IO.parsePdfText(text, window.GB_DATA);
        if (!r.ok) return { ok:false, error:r.error };
        var s = r.state, a = s.c['4.1.1'] || {}, b = s.c['4.1.4'] || {}, n = s.c['5.2.12'] || {}, p = s.c['4.2.3'] || {}, q = s.c['4.4.1'] || {};
        return { ok:true, warnings:r.warnings||[], name:s.project.name, builder:s.project.builder, partner:s.project.partner, level:s.project.level,
          basicEv:s.basic.ev, basicAtt:s.basic.att, ev411:a.ev, att411:a.att, score411:a.score,
          ev414:b.ev, att414:b.att || '', score414:b.score, na512:!!n.na, score512:n.score, ev423:p.ev, att423:p.att || '', has441:(q.score!=null || !!q.ev) };
      })(${JSON.stringify(pdfFixture88b)})`);
      const pdfNewLabel88b = [
        '绿色工业建筑设计自评估报告', '申报项目名称：新标签工业项目',
        '建设单位名称：新标签建设单位甲有限公司', '新标签建设单位乙有限公司',
        '参与单位名称：新标签设计院有限公司', '自评星级：二星级'
      ].join('\n');
      const newLabel88b = await exec86(`(function(text){
        var r = window.GB_IND_IO.parsePdfText(text, window.GB_DATA);
        if (!r.ok) return { ok:false, error:r.error };
        return { ok:true, name:r.state.project.name, builder:r.state.project.builder, partner:r.state.project.partner, level:r.state.project.level };
      })(${JSON.stringify(pdfNewLabel88b)})`);
      const srcMain88b = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
      const srcExt88b = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
      const srcIo88b = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'), 'utf8');
      const srcInd88b = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
      const srcImp88b = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-import.js'), 'utf8');
      pdfRtDetail = {
        tpl: tplParsed88b, sample: Object.assign({}, sample88b, { basicAtt: String(sample88b.basicAtt || '').slice(0, 40), att411: String(sample88b.att411 || '') }),
        newLabel: newLabel88b,
        staticOk: srcRe(srcMain88b, /extensions:\s*\['docx',\s*'doc',\s*'pdf'\]/) && !srcHas(srcMain88b, "PDF 不支持回读") &&
          srcRe(srcExt88b, /convertDocToDocx:\s*convertDocToDocx/) && srcRe(srcIo88b, /parsePdfText:\s*parsePdfText/) &&
          srcHas(srcImp88b, "IO.parsePdfText(textIn, DATA)")
      };
      pdfRtOk = !!(tplParsed88b.ok && tplParsed88b.n === 104 && tplParsed88b.warnings.length === 0 && tplParsed88b.c411 === 0 && tplParsed88b.c422 === 0 &&
        sample88b.ok && sample88b.name === 'PDF 测试工业项目' && sample88b.builder === 'PDF 测试单位有限公司' && sample88b.partner === 'PDF 测试设计院有限公司\nPDF 测试咨询有限公司' && sample88b.level === '一星级' &&
        sample88b.basicEv === '基本规定评价内容' && sample88b.basicAtt === '基本规定材料：1、基本材料\\土地证' &&
        sample88b.score411 === 0.7 && sample88b.ev411 === '第一行要点第二行要点' &&
        String(sample88b.att411) === '材料一：1、基本材料\\土地证\n材料二：2、规划设计\\规划设计\\总平面图' &&
        sample88b.score414 === 0.5 && sample88b.ev414 === '区间要点' &&
        sample88b.att414 === '总平面施工图\n环境影响评价报告书（表）及批复' &&
        sample88b.na512 === true && sample88b.score512 === 0 &&
        sample88b.ev423 === '本项目不参评' && sample88b.att423 === '' && sample88b.has441 === false && sample88b.warnings.some(function (w) { return /未从报告中识别到自评得分/.test(w); }) &&
        (sample88b.warnings || []).every(function (w) { return !/附录|不存在/.test(w); }) &&
        newLabel88b.ok && newLabel88b.name === '新标签工业项目' &&
        newLabel88b.builder === '新标签建设单位甲有限公司\n新标签建设单位乙有限公司' &&
        newLabel88b.partner === '新标签设计院有限公司' && newLabel88b.level === '二星级' &&
        pdfRtDetail.staticOk);
    } catch (err88b) { pdfRtDetail = { error: String(err88b && err88b.stack || err88b) }; }
    report('GB/T 50878 PDF/.doc 文本回读：章节总览表得分/区间分值/可不参评/设计阶段不参评/材料折行合并/表格还原去重/附录不串入，主进程放开 PDF 与 .doc',
      pdfRtOk, JSON.stringify(pdfRtDetail));
    /* 88c. 工业 Word 回读封面新标签「建设单位名称」及多行建设单位（兼容旧「申报单位名称」） */
    let newDocxOk88c = false, newDocxDetail88c = {};
    try {
      const newDocxXml = '<?xml version="1.0" encoding="UTF-8"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        '<w:p><w:r><w:t>绿色工业建筑自评估报告</w:t></w:r></w:p>' +
        '<w:tbl>' +
          '<w:tr><w:tc><w:p><w:r><w:t>申报项目名称：</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>新标签工业项目</w:t></w:r></w:p></w:tc></w:tr>' +
          '<w:tr><w:tc><w:p><w:r><w:t>建设单位名称：</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>建设单位甲有限公司</w:t></w:r></w:p><w:p><w:r><w:t>建设单位乙有限公司</w:t></w:r></w:p></w:tc></w:tr>' +
          '<w:tr><w:tc><w:p><w:r><w:t>参与单位名称：</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>设计院甲有限公司</w:t></w:r></w:p></w:tc></w:tr>' +
        '</w:tbl></w:body></w:document>';
      newDocxDetail88c = await exec86(`(function(xml){
        var r = window.GB_IND_IO.parseDocxXml(xml, window.GB_DATA);
        if (!r || !r.ok) return { ok:false, error:(r && r.error) || 'parse failed' };
        return { ok:true, name:r.state.project.name, builder:r.state.project.builder, partner:r.state.project.partner };
      })(${JSON.stringify(newDocxXml)})`);
      newDocxOk88c = !!(newDocxDetail88c && newDocxDetail88c.ok && newDocxDetail88c.name === '新标签工业项目' &&
        newDocxDetail88c.builder === '建设单位甲有限公司\n建设单位乙有限公司' && newDocxDetail88c.partner === '设计院甲有限公司');
    } catch (err88c) { newDocxDetail88c = { error: String(err88c && err88c.stack || err88c) }; }
    report('GB/T 50878 Word 回读封面：「建设单位名称」新标签及多行建设单位正常回读，兼容旧「申报单位名称」',
      newDocxOk88c, JSON.stringify(newDocxDetail88c));
    /* 静态核对本轮修复的入口接线：空白标志、query.open、routed、回读不写 .docx 路径、文件锁释放、关闭不保存 */
    const srcIndFix = ['ind-app.js', 'ind-autosave.js', 'ind-state.js']
      .map(f => fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', f), 'utf8')).join('\n');
    const fixSrcOk86 = srcRe(srcIndFix, /standardSwitch\(id,\s*isWindowBlank\(\)\)/) && srcRe(srcIndFix, /standardNew\(id,\s*isWindowBlank\(\)\)/) &&
      srcHas(srcIndFix, "URLSearchParams(location.search).get('open')") && srcRe(srcIndFix, /if \(r && r\.routed\)\s*return false/) &&
      !srcRe(srcIndFix, /d\.file = r\.path \|\| '';\s*d\.dirty = !d\.file/) && !srcHas(srcIndFix, "makeDoc(st, r.path") &&
      srcHas(srcIndFix, "function closeTabAt") && srcHas(srcIndFix, "releaseDocFile") && srcHas(srcIndFix, "discardUnsaved") &&
      srcHas(srcIndFix, "navEl.addEventListener('click'") && srcHas(srcIndFix, "href=\"' + (it.c ? '#/c/' + it.c : '#/') + '\" data-go=\"") &&
      srcHas(srcIndFix, "m.current ? '当前规范' : '在当前窗口切换'") &&
      srcHas(srcIndFix, "m.current ? '在当前窗口新建空白标签' : '在新窗口新建'") &&
      !srcRe(srcIndFix, /切换到已打开窗口|在当前窗口切换并新建|在已打开窗口新开标签/) &&
      srcHas(srcIndFix, "flushAutosave().catch") &&
      srcHas(srcIndFix, "var beforeSwitchGuard = null") && srcHas(srcIndFix, "beforeSwitchGuard = askSwitch") &&
      srcHas(srcIndFix, "切换规范前保存这次的改动？") && srcHas(srcIndFix, "「保存并切换」") && srcHas(srcIndFix, "function askSwitch(action, newWindowAction)") &&
      srcHas(srcIndFix, "clsNewWin") && srcHas(srcIndFix, "beforeSwitchGuard(doSwitch, doNewWindow)") && srcHas(srcIndFix, "function doNewWindow") && srcHas(srcIndFix, "pendingNewWindow") &&
      srcHas(srcIndFix, "dirty: !!d.dirty") && srcHas(srcIndFix, "d.dirty = !!x.dirty");
    report('GB/T 50878 入口接线修复核对：空白标志/query.open/routed/回读路径/文件锁/关闭不保存/自动存档 dirty',
      fixSrcOk86, JSON.stringify({ fixSrcOk86 }));
    /* 工业窗口左上角切换规范：有未保存改动先弹保存确认，取消不切换，保存并切换写入 .gbr 后调用 standardSwitch */
    const sw86 = [], saveCalls86 = [], stdNew86 = [];
    try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); } catch (e) { }
    ipcMain.handle('standard:list', async () => ({ ok: true, current: 'gb50878-2013', standards: [
      { id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）', current: true, open: true },
      { id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', current: false, open: false }
    ] }));
    ipcMain.handle('standard:switch', async (_e, p) => { sw86.push(p); return { ok: true }; });
    ipcMain.handle('standard:new', async (_e, p) => { stdNew86.push(p); return { ok: true }; });
    await exec86(`(function(){ var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()]; d.dirty=true; document.getElementById('stdName').click(); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const indSwMenu86 = await exec86(`(function(){ var b=document.querySelector('#stdMenu [data-std="gb50378-2024"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 160));
    const swModal86 = await exec86(`({ hidden: document.getElementById('cls').hidden, title: document.getElementById('clsTitle').textContent, save: document.getElementById('clsSave').textContent, desc: document.getElementById('clsDesc').textContent, newWinHidden: document.getElementById('clsNewWin').hidden, newWinText: document.getElementById('clsNewWin').textContent })`);
    await exec86(`document.getElementById('clsNewWin').click(); true`);
    await new Promise(r => setTimeout(r, 350));
    const swNewWin86 = await exec86(`({ hidden: document.getElementById('cls').hidden, newWinHidden: document.getElementById('clsNewWin').hidden, save: (document.getElementById('clsSave') || {}).textContent || '' })`);
    const swAfterNewWin86 = { stdNewN: stdNew86.length, stdNewLast: stdNew86.length ? stdNew86[stdNew86.length - 1] : null, swN: sw86.length };
    await exec86(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 140));
    await exec86(`(function(){ var b=document.querySelector('#stdMenu [data-std="gb50378-2024"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 140));
    await exec86(`document.getElementById('clsCancel').click(); true`);
    await new Promise(r => setTimeout(r, 80));
    const swCancel86 = await exec86(`({ hidden: document.getElementById('cls').hidden, save: (document.getElementById('clsSave') || {}).textContent || '', newWinHidden: document.getElementById('clsNewWin').hidden })`);
    const swAfterCancel86 = sw86.length;
    await exec86(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 140));
    await exec86(`(function(){ var b=document.querySelector('#stdMenu [data-std="gb50378-2024"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 140));
    const swEsc86 = await exec86(`(function(){ document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return { hidden: document.getElementById('cls').hidden, save: document.getElementById('clsSave').textContent, newWinHidden: document.getElementById('clsNewWin').hidden }; })()`);
    const swAfterEsc86 = sw86.length;
    await exec86(`document.getElementById('stdName').click(); true`);
    await new Promise(r => setTimeout(r, 140));
    await exec86(`(function(){ var b=document.querySelector('#stdMenu [data-std="gb50378-2024"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 140));
    mocks.saveProjectMock = (payload) => { saveCalls86.push(payload || {}); return { ok: true, path: 'C:/tmp/工业切换保存.gbr' }; };
    await exec86(`document.getElementById('clsSave').click(); true`);
    await new Promise(r => setTimeout(r, 500));
    mocks.saveProjectMock = null;
    try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); } catch (e) { }
    const swOk86 = indSwMenu86 === true && swModal86 && swModal86.hidden === false && /切换规范前保存/.test(swModal86.title || '') &&
      swModal86.save === '保存并切换' && /写入项目文件/.test(swModal86.desc || '') && /新开独立窗口/.test(swModal86.desc || '') &&
      swModal86.newWinHidden === false && swModal86.newWinText === '新开独立窗口' &&
      swNewWin86 && swNewWin86.hidden === true && swNewWin86.newWinHidden === true && swNewWin86.save === '保存并退出' &&
      swAfterNewWin86.stdNewN === 1 && swAfterNewWin86.stdNewLast && swAfterNewWin86.stdNewLast.stdId === 'gb50378-2024' && swAfterNewWin86.swN === 0 &&
      swCancel86 && swCancel86.hidden === true && swCancel86.save === '保存并退出' && swCancel86.newWinHidden === true && swAfterCancel86 === 0 &&
      swEsc86 && swEsc86.hidden === true && swEsc86.save === '保存并退出' && swEsc86.newWinHidden === true && swAfterEsc86 === 0 &&
      saveCalls86.length === 1 && sw86.length === 1 && sw86[0].stdId === 'gb50378-2024' && sw86[0].blank === false;
    report('GB/T 50878 切换规范前保存确认：有未保存改动弹「保存并切换 / 新开独立窗口」、取消/Esc不改动、保存后写入 .gbr 再切换',
      swOk86, JSON.stringify({ indSwMenu86, swModal86, swNewWin86, swAfterNewWin86, swCancel86, swAfterCancel86, swEsc86, swAfterEsc86, sw86, saveCalls: saveCalls86.length }));
    const indKeyAt86 = srcIndFix.indexOf('关闭/切换确认弹层');
    const indKeyBlk86 = indKeyAt86 >= 0 ? srcIndFix.slice(indKeyAt86, indKeyAt86 + 900) : '';
    const indEscSrcOk86 = srcHas(indKeyBlk86, "document.addEventListener('keydown', function (ev)") &&
      srcHas(indKeyBlk86, "if (ev.key === 'Escape')") &&
      !srcHas(indKeyBlk86.slice(0, indKeyBlk86.indexOf('Escape')), 'btnSave.disabled) return') &&
      srcHas(indKeyBlk86, 'ev.stopImmediatePropagation()') && srcHas(indKeyBlk86, '}, true);');
    report('GB/T 50878 关闭确认层 Esc 与国标一致：捕获阶段先阻断，主按钮禁用时也不穿透下层弹窗',
      indEscSrcOk86, JSON.stringify({ indEscSrcOk86 }));
    /* 多标签窗口：标签 1 有未保存内容、标签 2 激活且为空白时，窗口 blank 必须是 false，不能把整窗当空窗强关 */
    const labels86 = [];
    const onLabel86 = (e, p) => { try { if (e && e.sender === w86.webContents) labels86.push(p || {}); } catch (err) { } };
    ipcMain.on('win:label', onLabel86);
    let tabBlankOk86 = false, tabBlank86 = null, lastLabel86 = null;
    try {
      await exec86(`(function(){ var docs=window.GBIndApp.getDocs(); if(docs[0]) docs[0].dirty=true; var b=document.getElementById('ftabAdd'); if(!b) return false; b.click(); return true; })()`);
      await new Promise(r => setTimeout(r, 220));
      tabBlank86 = await exec86(`(function(){ var docs=window.GBIndApp.getDocs(), a=window.GBIndApp.getActive(), d=docs[a]; var hasData=d && d.state && Object.keys(d.state.c||{}).some(function(k){ var x=d.state.c[k]||{}; return x.score!=null || x.na || String(x.ev||'').trim() || String(x.att||'').trim(); }); var pname=d && d.state && d.state.project && d.state.project.name ? String(d.state.project.name).trim() : ''; return { n: docs.length, active: a, curBlank: !!(d && !String(d.file||'').trim() && !hasData && !pname), winBlank: window.GBIndApp.isWindowBlank(), firstDirty: !!(docs[0] && docs[0].dirty), firstScore: docs[0] && docs[0].state && docs[0].state.c['4.1.1'] ? docs[0].state.c['4.1.1'].score : null }; })()`);
      lastLabel86 = labels86.length ? labels86[labels86.length - 1] : {};
      tabBlankOk86 = !!(tabBlank86 && tabBlank86.n >= 2 && tabBlank86.curBlank === true && tabBlank86.winBlank === false && tabBlank86.firstDirty === true && lastLabel86 && lastLabel86.blank === false);
    } finally { try { ipcMain.removeListener('win:label', onLabel86); } catch (eLbl) { } }
    report('GB/T 50878 多标签空白判定：旧标签有未保存内容时，新开激活的空标签仍上报 blank=false（避免跨规范打开文件误关窗口）',
      tabBlankOk86, JSON.stringify({ tabBlank86, lastLabel86 }));

    /* 89. 第 13 条修复回归：Word 回读 ○ 可选/负数/超满分、菜单互斥/Esc、确认弹层键盘、clearAuto、session 字段、等级体检 */
    try {
      const p13 = (t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>';
      const tc13 = (t) => '<w:tc>' + p13(t) + '</w:tc>';
      const tr13 = (cells) => '<w:tr>' + cells.map(tc13).join('') + '</w:tr>';
      const tbl13 = (rows) => '<w:tbl>' + rows.map(tr13).join('') + '</w:tbl>';
      const xmlFix13 = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        p13('GB/T 50878-2013 绿色工业建筑评价标准') +
        tbl13([['编号', '必达分', '自评得分'], ['4.1.3', '0.7', '-3'], ['5.2.11', '1.1', '999'], ['7.2.1', '0.7', '○']]) +
        p13('4.1.1 条文内容') + p13('2 得分情况') + tbl13([['评价内容', '得分'], ['x', '-5']]) +
        p13('5.2.9 条文内容') + p13('2 得分情况') + tbl13([['评价内容', '得分'], ['x', '○']]) +
        p13('5.2.10 条文内容') + p13('2 得分情况') + tbl13([['评价内容', '得分'], ['x', '○']]) +
        p13('11.0.1 条文内容') + p13('2 得分情况') + tbl13([['评价内容', '得分'], ['x', '99']]) +
        '</w:body></w:document>';
      const rb13 = await exec86(`(function(){
        var r = window.GB_IND_IO.parseDocxXml(${JSON.stringify(xmlFix13)}, window.GB_DATA);
        if (!r.ok) return { ok: false, error: r.error };
        var s = r.state, w = r.warnings || [];
        return { ok: true, s411: s.c['4.1.1'], s529: s.c['5.2.9'], s5210: s.c['5.2.10'], s111: s.c['11.0.1'], s413: s.c['4.1.3'], s5211: s.c['5.2.11'], s721: s.c['7.2.1'], warnings: w };
      })()`);
      const readFix13Ok = !!(rb13 && rb13.ok && rb13.s411 && rb13.s411.score === 0 &&
        rb13.s111 && rb13.s111.score === 4 &&
        rb13.s5210 && rb13.s5210.na === true && rb13.s5210.score === 0 &&
        rb13.s529 && rb13.s529.score == null &&
        rb13.s413 && rb13.s413.score === 0 &&
        rb13.s5211 && rb13.s5211.score === 1.1 &&
        rb13.s721 && rb13.s721.score == null &&
        rb13.warnings.some(w => /4\.1\.1（明细表）.*负数/.test(w)) &&
        rb13.warnings.some(w => /5\.2\.9（明细表）.*不允许/.test(w)) &&
        rb13.warnings.some(w => /11\.0\.1（明细表）.*超过满分/.test(w)) &&
        rb13.warnings.some(w => /4\.1\.3（总览表）.*负数/.test(w)) &&
        rb13.warnings.some(w => /5\.2\.11（总览表）.*超过满分/.test(w)) &&
        rb13.warnings.some(w => /7\.2\.1（总览表）.*不允许/.test(w)));
      /* 菜单互斥 + Esc 关闭 */
      const stdList13 = [
        { id: 'gb50878-2013', name: 'GB/T 50878-2013', current: true, open: true },
        { id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）', current: false, open: false }
      ];
      const calls13 = { sw: [], save: [] };
      try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); } catch (e) { }
      ipcMain.handle('standard:list', async () => ({ ok: true, current: 'gb50878-2013', standards: stdList13 }));
      ipcMain.handle('standard:switch', async (_e, p) => { calls13.sw.push(p || {}); return { ok: true }; });
      ipcMain.handle('standard:new', async () => ({ ok: true }));
      const menu13 = await exec86(`(async function(){
        var std=document.getElementById('stdName'), stdM=document.getElementById('stdMenu'), expBtn=document.getElementById('btnReport'), expM=document.getElementById('exportMenu');
        std.click(); await new Promise(function(r){ setTimeout(r, 90); });
        var a = { stdHidden: stdM.hidden, stdAria: std.getAttribute('aria-expanded') };
        expBtn.click();
        var b = { stdHidden: stdM.hidden, expHidden: expM.hidden, stdAria: std.getAttribute('aria-expanded'), expAria: expBtn.getAttribute('aria-expanded') };
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        var c = { expHidden: expM.hidden, expAria: expBtn.getAttribute('aria-expanded') };
        var newPick=document.getElementById('btnNewPick'), newM=document.getElementById('newMenu');
        newPick.click(); await new Promise(function(r){ setTimeout(r, 90); });
        var d = { newHidden: newM.hidden, stdHidden: stdM.hidden, expHidden: expM.hidden, newAria: newPick.getAttribute('aria-expanded') };
        expBtn.click();
        var e = { newHidden: newM.hidden, expHidden: expM.hidden, newAria: newPick.getAttribute('aria-expanded') };
        document.body.click();
        var f = { expHidden: expM.hidden, expAria: expBtn.getAttribute('aria-expanded') };
        return { a: a, b: b, c: c, d: d, e: e, f: f };
      })()`);
      const menu13Ok = menu13 && menu13.a.stdHidden === false && menu13.a.stdAria === 'true' &&
        menu13.b.stdHidden === true && menu13.b.expHidden === false && menu13.b.stdAria === 'false' && menu13.b.expAria === 'true' &&
        menu13.c.expHidden === true && menu13.c.expAria === 'false' &&
        menu13.d.newHidden === false && menu13.d.stdHidden === true && menu13.d.expHidden === true && menu13.d.newAria === 'true' &&
        menu13.e.newHidden === true && menu13.e.expHidden === false && menu13.e.newAria === 'false' &&
        menu13.f.expHidden === true && menu13.f.expAria === 'false';
      /* 确认弹层：Esc 取消；Enter 在非按钮焦点触发主按钮保存并切换 */
      await exec86(`(function(){ var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()]; d.dirty=true; return true; })()`);
      await exec86(`document.getElementById('stdName').click(); true`);
      await new Promise(r => setTimeout(r, 110));
      await exec86(`(function(){ var b=document.querySelector('#stdMenu [data-std="gb50378-2024"]'); if(!b) return false; b.click(); return true; })()`);
      await new Promise(r => setTimeout(r, 140));
      const modalEsc13 = await exec86(`(function(){
        var before = document.getElementById('cls').hidden;
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return { before: before, after: document.getElementById('cls').hidden };
      })()`);
      const swAfterEsc13 = calls13.sw.length;
      await exec86(`document.getElementById('stdName').click(); true`);
      await new Promise(r => setTimeout(r, 110));
      await exec86(`(function(){ var b=document.querySelector('#stdMenu [data-std="gb50378-2024"]'); if(!b) return false; b.click(); return true; })()`);
      await new Promise(r => setTimeout(r, 140));
      mocks.saveProjectMock = (payload) => { calls13.save.push(payload || {}); return { ok: true, path: 'C:/tmp/工业键盘保存.gbr' }; };
      await exec86(`(function(){
        var before = document.getElementById('cls').hidden;
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        return { before: before };
      })()`);
      await new Promise(r => setTimeout(r, 750));
      mocks.saveProjectMock = null;
      const modalEnter13 = await exec86(`({ hidden: document.getElementById('cls').hidden, save: document.getElementById('clsSave').textContent })`);
      try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); } catch (e) { }
      const modal13Ok = modalEsc13 && modalEsc13.before === false && modalEsc13.after === true && swAfterEsc13 === 0 &&
        modalEnter13 && modalEnter13.hidden === true && calls13.save.length >= 1 && calls13.sw.length === 1 && calls13.sw[0].stdId === 'gb50378-2024';
      /* 人工输入/选择得分清掉自动标记；会话保存 hash/scroll 与 normalizeState 保留自动来源 */
      await exec86(`location.hash='#/c/4.1.1'; true`);
      await new Promise(r => setTimeout(r, 180));
      const clear13 = await exec86(`(function(){
        var docs=window.GBIndApp.getDocs(), a=window.GBIndApp.getActive(), d=docs[a];
        d.state.c['4.1.1'] = { ev: '自动要点', score: 0.7, src: 'local-411', __autoEv: true, __autoScore: true };
        window.GBIndApp.route();
        var sessAuto = JSON.parse(window.GBIndApp.dumpSession());
        var ta=document.querySelector('textarea[data-c="4.1.1"][data-k="ev"]');
        if(!ta) return { noTa: true, html: (document.getElementById('view')||{}).innerText.slice(0,120) };
        ta.value='人工要点'; ta.dispatchEvent(new Event('input',{bubbles:true}));
        var o=d.state.c['4.1.1'];
        var afterInput={ src:o.src, aEv:!!o.__autoEv, aScore:!!o.__autoScore, ev:o.ev };
        d.scroll=137; d.hash='#/c/4.1.1';
        var sess2 = JSON.parse(window.GBIndApp.dumpSession());
        return { afterInput: afterInput, autoKept: !!(sessAuto.docs[a].state.c['4.1.1'].__autoEv && sessAuto.docs[a].state.c['4.1.1'].__autoScore), sessHash: sess2.docs[a].hash, sessScroll: sess2.docs[a].scroll };
      })()`);
      const clear13Ok = clear13 && clear13.afterInput && clear13.afterInput.ev === '人工要点' && clear13.afterInput.src == null && clear13.afterInput.aEv === false && clear13.afterInput.aScore === false &&
        clear13.autoKept === true && clear13.sessHash === '#/c/4.1.1' && clear13.sessScroll === 137;
      /* 项目自评等级与核算结果不一致时只提醒，不阻断导出；导出仍按所选等级 */
      const grade13 = await exec86(`(function(){
        var docs=window.GBIndApp.getDocs(), a=window.GBIndApp.getActive(), d=docs[a];
        d.state=JSON.parse(JSON.stringify(docs[0].state));
        d.state.project.name='等级测试'; d.state.project.level='二星级';
        location.hash='#/'; window.GBIndApp.route();
        document.getElementById('btnCheck').click();
        var pre=document.getElementById('pre');
        var lowTxt=pre?pre.innerText:'';
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        var D=window.GB_DATA;
        D.clauses.forEach(function(c){ if(c.type==='basic'||c.preNo) return; if(c.required==null) d.state.c[c.id]={score:0}; });
        d.state.project.level='三星级';
        window.GBIndApp.route();
        document.getElementById('btnCheck').click();
        var highTxt=pre?pre.innerText:'';
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return { low: /项目自评等级「★★」与按当前数据核算结果「★★★」不一致/.test(lowTxt), high: /项目自评等级「★★★」与按当前数据核算结果「/.test(highTxt) };
      })()`);
      const grade13Ok = grade13 && grade13.low === true && grade13.high === true;
      const src13 = ['ind-app.js', 'ind-import.js']
        .map(f => fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', f), 'utf8')).join('\n');
      const src13Ok = srcRe(src13, /function isBlankState[\s\S]{0,500}String\(p\.level \|\| ''\)\.trim\(\)/) &&
        srcHas(src13, "var fileName = projName ? (projName + '-绿色工业建筑自评估报告') : '绿色工业建筑自评估报告'") &&
        srcHas(src13, "function clearAuto(o)") && srcHas(src13, "function closeTopMenusInd") &&
        srcHas(src13, "d.hash = '#/'; d.scroll = 0") && srcRe(src13, /hasOwn|__autoEv/);
      report('GB/T 50878 第13条修复：回读 ○ 可选/负数/超满分、菜单互斥/Esc、确认弹层 Enter/Esc、人工编辑清自动标记、会话 hash/scroll、声明星级体检、导出文件名',
        !!(readFix13Ok && menu13Ok && modal13Ok && clear13Ok && grade13Ok && src13Ok),
        JSON.stringify({ readFix13Ok, read13: { s411: rb13.s411, s111: rb13.s111, s529: rb13.s529, s5210: rb13.s5210, s413: rb13.s413, s5211: rb13.s5211, s721: rb13.s721, warnings: rb13.warnings }, menu13Ok, menu13, modal13Ok, modalEsc13, swAfterEsc13, modalEnter13, saveN: calls13.save.length, sw: calls13.sw, clear13Ok, clear13, grade13Ok, grade13, src13Ok }));
    } catch (e13) { report('GB/T 50878 第13条修复回归', false, String(e13 && e13.stack || e13)); }

    /* 89b 工业历史报告回读计分 bug 回归：
       总览表必达分/分值范围不得冒充自评得分；待确认/空白留空；正整数自评得分可识别；
       固定分值明细兜底不能误猜；不在允许档位（如 6.1.1 的 1.3）告警且不计入总分 */
    try {
      const pdfHead14 = [
        '绿色工业建筑设计标识申报', '申报项目名称：回读计分回归', '自评星级：待确认',
        '第 4 页', '4 可持续发展的建设场地', '分值范 必达 自评', '名称 编号 标准条文', '围 分 得分'
      ];
      const pdfInline14 = pdfHead14.concat([
        '4.1.1 0.7 0.7 待确认',
        '5.1.1 2.0～4.0 2.0 待确认',
        '6.1.1 1.0～2.0 1.0 待确认',
        '8.2.4 0.6～1.2 0.6 待确认',
        '总分 0'
      ]).join('\n');
      const pdfVert14 = pdfHead14.concat([
        '4.1.1', '申请评价的项目建设时应符合...', '0.7', '0.7', '待确认',
        '5.1.1', '工业建筑能耗...', '2.0～4.0', '2.0', '待确认',
        '6.1.1', '单位产品取水量...', '1.0～2.0', '1.0', '2',
        '5.1.2', '设备的能效值...', '0.2～1.5', '—', '1',
        '8.2.4', '末端处理前...', '0.6～1.2', '0.6', '待确认',
        '总分 3.0'
      ]).join('\n');
      const pdfBad14 = pdfHead14.concat(['6.1.1 1.0～2.0 1.0 1.3', '总分 0']).join('\n');
      const pdfSummaryPendingDetail14 = pdfHead14.concat([
        '4.1.1 0.7 0.7 待确认', '总分 0',
        '4.1.1 条文内容', '2 得分情况：', '评价内容', '分值', '分值范围', '自评', '得分',
        '申请评价的项目建设时应符合...', '0.7', '0.7', '0.7', '注：本条必达分为0.7分。'
      ]).join('\n');
      const pdfDetailPending14 = [
        '绿色工业建筑设计标识申报', '申报项目名称：回读计分回归', '自评星级：待确认',
        '4.1.1 条文内容', '2 得分情况：', '评价内容', '分值', '分值范围', '自评', '得分',
        '申请评价的项目建设时应符合...', '0.7', '0.7', '待确认', '注：本条必达分为0.7分。'
      ].join('\n');
      const pdfDetailZero14 = [
        '绿色工业建筑设计标识申报', '申报项目名称：回读计分回归', '自评星级：待确认',
        '4.1.1 条文内容', '2 得分情况：', '评价内容', '分值', '分值范围', '自评', '得分',
        '申请评价的项目建设时应符合...', '0.7', '0.7', '0', '注：本条必达分为0.7分。'
      ].join('\n');
      const p14 = (t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>';
      const tc14 = (t) => '<w:tc>' + p14(t) + '</w:tc>';
      const tr14 = (cells) => '<w:tr>' + cells.map(tc14).join('') + '</w:tr>';
      const tbl14 = (rows) => '<w:tbl>' + rows.map(tr14).join('') + '</w:tbl>';
      const xml14 = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        p14('GB/T 50878-2013 绿色工业建筑评价标准') +
        tbl14([
          ['编号', '标准条文', '分值范围', '必达分', '自评得分'],
          ['4.1.1', '条文内容', '0.7', '0.7', '待确认'],
          ['5.1.1', '条文内容', '2.0～4.0', '2.0', '2'],
          ['5.1.2', '条文内容', '0.2～1.5', '—', '1'],
          ['6.1.1', '条文内容', '1.0～2.0', '1.0', '1.3']
        ]) + '</w:body></w:document>';
      const rb14 = await exec86(`(function(){
        var IO=window.GB_IND_IO, D=window.GB_DATA;
        function run(t){ var r=IO.parsePdfText(t, D); return { ok:!!(r&&r.ok), c:(r&&r.state&&r.state.c)||{}, warnings:(r&&r.warnings)||[], earned:(r&&r.summary&&r.summary.earned)||0, total:(r&&r.summary&&r.summary.total)||0 }; }
        var inline=run(${JSON.stringify(pdfInline14)});
        var vert=run(${JSON.stringify(pdfVert14)});
        var bad=run(${JSON.stringify(pdfBad14)});
        var spd=run(${JSON.stringify(pdfSummaryPendingDetail14)});
        var dpd=run(${JSON.stringify(pdfDetailPending14)});
        var dzero=run(${JSON.stringify(pdfDetailZero14)});
        var xr=IO.parseDocxXml(${JSON.stringify(xml14)}, D);
        return { inline:inline, vert:vert, bad:bad, spd:spd, dpd:dpd, dzero:dzero,
          xok:!!(xr&&xr.ok), xc:(xr&&xr.state&&xr.state.c)||{}, xw:(xr&&xr.warnings)||[] };
      })()`);
      const noScore14 = (o) => !o || o.score == null;
      const inlineOk14 = rb14.inline.ok && noScore14(rb14.inline.c['4.1.1']) && noScore14(rb14.inline.c['5.1.1']) &&
        noScore14(rb14.inline.c['6.1.1']) && noScore14(rb14.inline.c['8.2.4']) &&
        rb14.inline.earned === 0 && rb14.inline.warnings.some(w => /未从报告中识别到自评得分/.test(w));
      const vertOk14 = rb14.vert.ok && noScore14(rb14.vert.c['4.1.1']) && noScore14(rb14.vert.c['5.1.1']) &&
        noScore14(rb14.vert.c['8.2.4']) &&
        rb14.vert.c['6.1.1'] && rb14.vert.c['6.1.1'].score === 2 &&
        rb14.vert.c['5.1.2'] && rb14.vert.c['5.1.2'].score === 1 &&
        rb14.vert.earned === 3;
      const badOk14 = rb14.bad.ok && noScore14(rb14.bad.c['6.1.1']) &&
        rb14.bad.warnings.some(w => /6\.1\.1（总览表）/.test(w) && /不在允许分值档位/.test(w)) &&
        rb14.bad.earned === 0;
      const spdOk14 = noScore14(rb14.spd.c['4.1.1']);
      const dpdOk14 = noScore14(rb14.dpd.c['4.1.1']);
      const dzeroOk14 = rb14.dzero.c['4.1.1'] && rb14.dzero.c['4.1.1'].score === 0;
      const xc14 = rb14.xc || {};
      const xmlOk14 = rb14.xok && noScore14(xc14['4.1.1']) &&
        xc14['5.1.1'] && xc14['5.1.1'].score === 2 &&
        xc14['5.1.2'] && xc14['5.1.2'].score === 1 &&
        noScore14(xc14['6.1.1']) &&
        rb14.xw.some(w => /6\.1\.1（总览表）/.test(w) && /不在允许分值档位/.test(w));
      report('GB/T 50878 历史报告回读计分：待确认不取必达分、正整数自评得分识别、固定分值兜底不误猜、非法档位告警不留分',
        !!(inlineOk14 && vertOk14 && badOk14 && spdOk14 && dpdOk14 && dzeroOk14 && xmlOk14),
        JSON.stringify({ inlineOk14, vertOk14, badOk14, spdOk14, dpdOk14, dzeroOk14, xmlOk14,
          inline: rb14.inline, vert: rb14.vert, bad: rb14.bad, spd: rb14.spd, dpd: rb14.dpd, dzero: rb14.dzero,
          xml: { xok: rb14.xok, c: xc14, warnings: rb14.xw } }));
    } catch (e14) { report('GB/T 50878 历史报告回读计分 bug 回归', false, String(e14 && e14.stack || e14)); }

    /* 89c 工业版同名材料保护：不同编号的同名证明材料在保存、去重校验、回读、导出 Word、
       绿色专篇及语义数据中必须保留全部行与 attNos 对齐，不能在 normalizeState 时被静默删行 */
    try {
      const rb15 = await exec86(`(function(){
        try {
        var IO=window.GB_IND_IO, D=window.GB_DATA;
        var att='总平面图\\n总平面图\\n首层平面图\\n屋面平面图\\n设计说明';
        var nos=['A-01','B-02','A1','B1','C-01'];
        var st=IO.emptyState();
        st.project.name='同名材料回归';
        st.basic.att=att; st.basic.attNos=nos.slice(); st.basic.attCount=5;
        st.c['4.1.1']={score:0.7, att:att, attNos:nos.slice(), attCount:5};
        var basicId=''; D.clauses.forEach(function(c){ if(c && c.type==='basic') basicId=c.id; });
        var norm=IO.normalizeState(st);
        var ser=IO.serializeState(st);
        var pg=IO.parseGbr(ser);
        var fills=IO.buildFills(st,D);
        var sem=IO.buildSemantic(st,D,'self');
        var semSz=IO.buildSemantic(st,D,'shenzhen');
        var sz=IO.buildShenzhenData(st,D);
        function attFill(list){ var out=[]; (list||[]).forEach(function(f){ if(f&&f.t==='cellAttRows'&&f.rows&&/总平面图/.test(f.rows.join('\\n'))) out.push(f.rows.join('\\n')); }); return out; }
        var stAdd=IO.emptyState();
        stAdd.basic.att='已有材料\\n'; stAdd.basic.attCount=2; stAdd.basic.attNos=['1','2'];
        var nAdd=IO.normalizeState(stAdd);
        return {
          normBasic: norm.basic, normClause: norm.c['4.1.1'],
          pgOk: !!(pg&&pg.ok), pgBasic: pg&&pg.state&&pg.state.basic, pgClause: pg&&pg.state&&pg.state.c['4.1.1'],
          fills: attFill(fills),
          semBasic: basicId && sem.clauses[basicId] ? sem.clauses[basicId].materials : [],
          semClause: sem.clauses['4.1.1'] ? sem.clauses['4.1.1'].materials : [],
          szBasic: sz.clauses['4.1.1'] ? sz.clauses['4.1.1'].materials : [],
          szSem: semSz.clauses['4.1.1'] ? semSz.clauses['4.1.1'].materials : [],
          addBasic: nAdd.basic
        };
        } catch (e15in) { return { __err: String(e15in && e15in.stack || e15in) }; }
      })()`);
      const att15 = ['总平面图', '总平面图', '首层平面图', '屋面平面图', '设计说明'];
      const nos15 = ['A-01', 'B-02', 'A1', 'B1', 'C-01'];
      const expFill15 = 'A-01 总平面图\nB-02 总平面图\nA1 首层平面图\nB1 屋面平面图\nC-01 设计说明';
      const sameArr15 = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
      const sameState15 = (o) => !!(o && o.att === att15.join('\n') && o.attCount === 5 && sameArr15(o.attNos, nos15));
      const sameMats15 = (a) => Array.isArray(a) && a.length === 5 && a[0] === '总平面图' && a[1] === '总平面图' && a[2] === '首层平面图';
      const sameFill15 = (a) => Array.isArray(a) && a.length === 2 && a[0] === expFill15 && a[1] === expFill15;
      const attPreserveOk15 = !!(rb15 && !rb15.__err && sameState15(rb15.normBasic) && sameState15(rb15.normClause) &&
        rb15.pgOk && sameState15(rb15.pgBasic) && sameState15(rb15.pgClause) &&
        sameFill15(rb15.fills) && sameMats15(rb15.semBasic) && sameMats15(rb15.semClause) &&
        sameMats15(rb15.szBasic) && sameMats15(rb15.szSem) &&
        rb15.addBasic && rb15.addBasic.att === '已有材料\n' && rb15.addBasic.attCount === 2 && rb15.addBasic.attNos.length === 2);
      report('GB/T 50878 同名证明材料保护：不同编号的同行材料在保存/回读/自评估导出/绿色专篇/语义数据中全部保留且 attNos 对齐',
        !!attPreserveOk15,
        JSON.stringify({ attPreserveOk15, err: rb15 && rb15.__err, normBasic: rb15.normBasic, pgBasic: rb15.pgBasic, fills: rb15.fills,
          semBasic: rb15.semBasic, szBasic: rb15.szBasic, addBasic: rb15.addBasic }));
    } catch (e15) { report('GB/T 50878 同名证明材料保护回归', false, String(e15 && e15.stack || e15)); }

    /* 第14条：工业 6.1.1 分值档位校验统一：旧档非法 1.2 不计分、不导出为1.2，载入时清空并提示 */
    try {
      const rb13score = await exec86(`(function(){
        var IO=window.GB_IND_IO, D=window.GB_DATA;
        var c=D.clauses.filter(function(x){return x.id==='6.1.1';})[0];
        var loc=D.meta.loc.clauses['6.1.1'].ov;
        function one(sv){
          var st=IO.emptyState(); st.project.name='异常档位回归'; st.c['6.1.1']={score:sv};
          var fills=IO.buildFills(st,D);
          var f=fills.filter(function(x){return x.t==='text'&&x.l===loc;})[0]||{};
          var T=IO.totals(st,D);
          return {chosen:IO.clauseChosen(c,st), val:IO.clauseValue(c,st), earned:T.earned,
            pending:T.requiredPending.indexOf('6.1.1')>=0, fail:T.failRequired.indexOf('6.1.1')>=0, v:f.v};
        }
        var raw={app:'gbrpt',version:2,stdId:'gb50878-2013',state:{project:{name:'异常档位回归'},basic:{ev:'',att:''},c:{'6.1.1':{score:1.2}}}};
        var pg=IO.parseGbr(JSON.stringify(raw));
        var pgSt=pg&&pg.state;
        var pgCell=(pgSt&&pgSt.c&&pgSt.c['6.1.1'])||{};
        var pgFill=IO.buildFills(pgSt,D).filter(function(x){return x.t==='text'&&x.l===loc;})[0]||{};
        return {bad:one(1.2), good:one(1.5), pgHasScore:Object.prototype.hasOwnProperty.call(pgCell,'score'),
          pgMigrations:pg.migrations||[], pgV:pgFill.v};
      })()`);
      const ok13score = !!(rb13score &&
        rb13score.bad && rb13score.bad.chosen===false && rb13score.bad.val===0 && rb13score.bad.earned===0 &&
        rb13score.bad.pending===true && rb13score.bad.fail===false && rb13score.bad.v==='待确认' &&
        rb13score.good && rb13score.good.chosen===true && rb13score.good.val===1.5 && rb13score.good.earned===1.5 &&
        rb13score.good.pending===false && rb13score.good.v==='1.5' &&
        rb13score.pgHasScore===false && rb13score.pgV==='待确认' &&
        rb13score.pgMigrations.some(function(w){ return /6\.1\.1/.test(w) && /不在允许分值档位/.test(w); }));
      report('GB/T 50878 6.1.1 分值档位校验统一：旧档 1.2 不计分且导出为待确认，载入清空并提示；合法档位 1.5 正常计分导出',
        ok13score, JSON.stringify(rb13score));
    } catch (e13score) { report('GB/T 50878 分值档位一致性回归', false, String(e13score && e13score.stack || e13score)); }

    /* 89d 工业版效果图异步写入：原报告标签关闭后图片处理完成，必须取消写入并提示，
       不能回退写入当前激活的另一份报告；仅切换标签（原报告仍在）时仍应写回原报告 */
    try {
      const rb16 = await exec86(`(async function(){
        var T=window.GBIndApp;
        function sleep(ms){ return new Promise(function(r){ setTimeout(r,ms); }); }
        async function makeTwo(){
          document.getElementById('ftabAdd').click();
          document.getElementById('ftabAdd').click();
          await sleep(120);
          var ds=T.getDocs(), aI=ds.length-2, bI=ds.length-1;
          var docA=ds[aI], docB=ds[bI];
          var tabA=document.querySelector('.ftab[data-tab="'+aI+'"]');
          if(tabA){ tabA.click(); await sleep(100); }
          return { aI:aI, bI:bI, docA:docA, docB:docB };
        }
        function pickForActive(){
          var orig=HTMLInputElement.prototype.click, inp=null;
          HTMLInputElement.prototype.click=function(){ inp=this; };
          try {
            var btn=document.getElementById('btnPickScene')||document.querySelector('[data-pick-scene]');
            if(!btn) return { err:'no pick button' };
            btn.click();
          } finally { HTMLInputElement.prototype.click=orig; }
          if(!inp) return { err:'no file input' };
          var raw=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nK0AAAAASUVORK5CYII=');
          var bytes=new Uint8Array(raw.length);
          for(var i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
          var dt=new DataTransfer();
          dt.items.add(new File([bytes],'scene-test.png',{type:'image/png'}));
          inp.files=dt.files;
          inp.dispatchEvent(new Event('change',{bubbles:true}));
          return { ok:true };
        }
        var out={};
        /* 场景 1：A 选图后立即关闭 A，B 保持当前且不应被写入/标脏 */
        var s1=await makeTwo();
        var beforeToast=(document.getElementById('toast')||{}).textContent||'';
        var pk1=pickForActive();
        out.pk1=pk1;
        var closeA=document.querySelector('[data-tabx="'+s1.aI+'"]');
        if(closeA) closeA.click();
        for(var w1=0;w1<70;w1++){
          await sleep(30);
          var tx1=(document.getElementById('toast')||{}).textContent||'';
          if(tx1 && tx1!==beforeToast && /图片未写入|已更新项目效果图/.test(tx1)) break;
        }
        await sleep(150);
        out.gone1=T.getDocs().indexOf(s1.docA)<0;
        out.bIdx1=s1.aI;
        out.active1=T.getActive();
        out.bScene1=String((s1.docB.state.project&&s1.docB.state.project.sceneImg)||'');
        out.bDirty1=!!s1.docB.dirty;
        out.toast1=(document.getElementById('toast')||{}).textContent||'';
        /* 场景 2：A 选图后切到 B（不关闭 A），图片必须仍写回 A，B 不受影响 */
        var s2=await makeTwo();
        var pk2=pickForActive();
        out.pk2=pk2;
        var tabB2=document.querySelector('.ftab[data-tab="'+s2.bI+'"]');
        if(tabB2) tabB2.click();
        await sleep(700);
        out.active2=T.getDocs().indexOf(s2.docB);
        out.bIdx2=s2.bI;
        out.aScene2=String((s2.docA.state.project&&s2.docA.state.project.sceneImg)||'');
        out.bScene2=String((s2.docB.state.project&&s2.docB.state.project.sceneImg)||'');
        out.bDirty2=!!s2.docB.dirty;
        return out;
      })()`);
      const pickClosedOk16 = !!(rb16 && rb16.pk1 && rb16.pk1.ok && rb16.gone1 === true &&
        rb16.active1 === rb16.bIdx1 && rb16.bScene1 === '' && rb16.bDirty1 === false && /图片未写入/.test(rb16.toast1 || ''));
      const pickSwitchOk16 = !!(rb16 && rb16.pk2 && rb16.pk2.ok && rb16.active2 === rb16.bIdx2 &&
        /^data:image\//.test(String(rb16.aScene2 || '')) && rb16.bScene2 === '' && rb16.bDirty2 === false);
      report('GB/T 50878 效果图异步写入：原报告标签关闭后取消写入且不串到当前项目；仅切换标签时仍写回原报告',
        !!(pickClosedOk16 && pickSwitchOk16),
        JSON.stringify({ pickClosedOk16, pickSwitchOk16, rb16 }));
    } catch (e16) { report('GB/T 50878 效果图异步写入保护回归', false, String(e16 && e16.stack || e16)); }

    /* 89e 工业版导出等级以项目自评等级优先（与国标一致）：项目 0 分、11 条必达分待确认时
       手选“三星级”也必须按 ★★★/三星级导出封面、表 1、绿色专篇汇总、自定义模板；
       按当前数据核算出的“星级待确认”只作界面/导出前检查提示，不覆盖用户选择 */
    const tmp89e = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-ind-level89e-'));
    try {
      const vm89e = require('vm');
      const ctx89e = { window: {} };
      vm89e.createContext(ctx89e);
      vm89e.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'), ctx89e);
      const D89e = ctx89e.window.GB_DATA;
      const I89e = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
      const DE89e = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
      const TPL89e = require(path.join(ROOT, 'desktop', 'template-engine.js'));
      const JSZip89e = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
      const st89e = I89e.emptyState();
      st89e.project.name = '手填等级回归项目';
      st89e.project.level = '三星级';
      const T89e = I89e.totals(st89e, D89e);
      const fills89e = I89e.buildFills(st89e, D89e);
      const sz89e = I89e.buildShenzhenData(st89e, D89e);
      const semSelf89e = I89e.buildSemantic(st89e, D89e, 'self');
      const semSz89e = I89e.buildSemantic(st89e, D89e, 'shenzhen');
      const fillsOk89e = T89e.total === 0 && T89e.requiredState === 'pending' && T89e.requiredPending.length === 11 &&
        T89e.star === 0 && T89e.starLabel === '星级待确认' &&
        fills89e.some(f => f.t === 'paraByText' && f.v === '自评星级：★★★') &&
        fills89e.some(f => f.t === 'text' && f.l === D89e.meta.loc.t1.star && f.v === '★★★') &&
        !fills89e.some(f => /星级待确认/.test(String(f.v || '')));
      const dataOk89e = sz89e.project.targetRank === 3 && sz89e.project.starText === '★★★' &&
        sz89e.summary.starText === '★★★' &&
        semSelf89e.project.level === '三星级' && semSelf89e.summary.starLabel === '三星级' && semSelf89e.summary.finalStar === 3 &&
        semSz89e.project.level === '三星级' && semSz89e.summary.starLabel === '三星级' && semSz89e.summary.finalStar === 3;
      const outOfficial89e = path.join(tmp89e, 'ind-level-official.docx');
      const fillRes89e = await DE89e.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), fills89e, outOfficial89e);
      const zip89e = await JSZip89e.loadAsync(fs.readFileSync(outOfficial89e));
      const xmlOfficial89e = await zip89e.file('word/document.xml').async('string');
      const docText89e = (xmlOfficial89e.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || []).map(s => s.replace(/<[^>]+>/g, '')).join('');
      const officialWordOk89e = fillRes89e && fillRes89e.filled > 100 &&
        docText89e.indexOf('自评星级：★★★') >= 0 && docText89e.indexOf('自评星级：星级待确认') < 0;
      const tplXml89e = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        '<w:p><w:r><w:t xml:space="preserve">自评星级：{{自评星级}}</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t xml:space="preserve">星级：{{星级}}</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t xml:space="preserve">项目总得分：{{总得分}}</w:t></w:r></w:p>' +
        '</w:body></w:document>';
      const zipTpl89e = new JSZip89e();
      zipTpl89e.file('word/document.xml', tplXml89e);
      const tplBuf89e = await zipTpl89e.generateAsync({ type: 'nodebuffer' });
      const customRes89e = await TPL89e.fillBuffer(tplBuf89e, 'self', semSelf89e);
      const zipOut89e = await JSZip89e.loadAsync(customRes89e.buf);
      const xmlCustom89e = await zipOut89e.file('word/document.xml').async('string');
      const customText89e = (xmlCustom89e.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || []).map(s => s.replace(/<[^>]+>/g, '')).join('');
      const customTplOk89e = customRes89e.stats.placeholders === 3 && customText89e.indexOf('自评星级：三星级') >= 0 &&
        customText89e.indexOf('星级：三星级') >= 0 && customText89e.indexOf('星级待确认') < 0;
      /* 历史报告写着 ★★★ 且分数为空/待确认时，回读仍保留报告上写的项目自评等级“三星级”，不拿核算结果覆盖 */
      const prPdf89e = I89e.parsePdfText('绿色工业建筑设计标识申报\n申报项目名称：手填等级回归项目\n自评星级：★★★\n总分 0', D89e);
      const xml89e = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        '<w:p><w:r><w:t>申报项目名称：手填等级回归项目</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>自评星级：★★★</w:t></w:r></w:p></w:body></w:document>';
      const prDocx89e = await exec86(`(function(xml){
        var r=window.GB_IND_IO.parseDocxXml(xml, window.GB_DATA);
        return { ok:!!(r&&r.ok), level:r&&r.state&&r.state.project&&r.state.project.level, star:r&&r.summary&&r.summary.starLabel };
      })(${JSON.stringify(xml89e)})`);
      const readbackOk89e = !!(prPdf89e && prPdf89e.ok && prPdf89e.state.project.level === '三星级' && prPdf89e.summary.starLabel === '三星级' &&
        prDocx89e && prDocx89e.ok && prDocx89e.level === '三星级' && prDocx89e.star === '三星级');
      report('GB/T 50878 导出等级以项目自评等级为准：0 分且必达分待确认时手选三星级在封面/表1/绿色专篇/自定义模板/回读均按三星级',
        !!(fillsOk89e && dataOk89e && officialWordOk89e && customTplOk89e && readbackOk89e),
        JSON.stringify({ fillsOk89e, dataOk89e, officialWordOk89e, customTplOk89e, readbackOk89e, T: { total: T89e.total, starLabel: T89e.starLabel, requiredState: T89e.requiredState },
          sz: { targetRank: sz89e.project.targetRank, starText: sz89e.project.starText, sumStar: sz89e.summary.starText },
          sem: { level: semSelf89e.project.level, starLabel: semSelf89e.summary.starLabel, finalStar: semSelf89e.summary.finalStar },
          officialText: docText89e.slice(0, 300), customText: customText89e, prDocx89e }));
    } catch (e17) { report('GB/T 50878 项目自评等级导出优先回归', false, String(e17 && e17.stack || e17)); }
    finally { try { fs.rmSync(tmp89e, { recursive: true, force: true }); } catch (e0) { } }

    /* 89g 工业版材料新增/删除空行：界面行数、att 文本行数、attCount 与 attNos 必须一致，
       不能在新增空行后编辑前部行时被 attSet 裁掉末尾空行；序列化/回读也保持行数 */
    try {
      const rows89g = await exec86(`(async function(){
        document.getElementById('btnNew').click();
        await new Promise(function(r){ setTimeout(r, 180); });
        location.hash='#/c/4.1.1';
        await new Promise(function(r){ setTimeout(r, 180); });
        var IO=window.GB_IND_IO;
        var initN=document.querySelectorAll('.ind-att-list .ind-att-in').length;
        var add=document.querySelector('.ind-att-add');
        if(add) add.click();
        await new Promise(function(r){ setTimeout(r, 60); });
        var got8=document.querySelectorAll('.ind-att-list .ind-att-in').length;
        var ins=document.querySelectorAll('.ind-att-list .ind-att-in');
        if(ins.length===8){ ins[0].value='材料甲'; ins[0].dispatchEvent(new Event('input',{bubbles:true})); }
        await new Promise(function(r){ setTimeout(r, 60); });
        var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var o=(d.state.c['4.1.1'])||{};
        var ser=JSON.parse(IO.serializeState(d.state));
        var pg=IO.parseGbr(IO.serializeState(d.state));
        var first={ uiN:document.querySelectorAll('.ind-att-list .ind-att-in').length,
          attN:String(o.att||'').split('\\n').length, att:String(o.att||''), attCount:o.attCount, nos:(o.attNos||[]).length,
          serN:String(ser.state.c['4.1.1'].att||'').split('\\n').length,
          pgN:String(pg.state.c['4.1.1'].att||'').split('\\n').length };
        var stLegacy=IO.emptyState();
        stLegacy.c['4.1.1']={att:'材料甲',attCount:8,attNos:['1','2','3','4','5','6','7','8']};
        var nLegacy=IO.normalizeState(stLegacy);
        var legacyPadN=String(nLegacy.c['4.1.1'].att||'').split('\\n').length;
        var del=document.querySelector('.ind-att-del[data-row="7"]');
        if(del) del.click();
        await new Promise(function(r){ setTimeout(r, 60); });
        var o2=(window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.c['4.1.1'])||{};
        var ser2=JSON.parse(IO.serializeState(window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state));
        var afterDel={ uiN:document.querySelectorAll('.ind-att-list .ind-att-in').length,
          attN:String(o2.att||'').split('\\n').length, att:String(o2.att||''), attCount:o2.attCount, nos:(o2.attNos||[]).length,
          serN:String(ser2.state.c['4.1.1'].att||'').split('\\n').length };
        return { initN:initN, got8:got8, first:first, legacyPadN:legacyPadN, afterDel:afterDel };
      })()`);
      const first89g = rows89g && rows89g.first || {};
      const del89g = rows89g && rows89g.afterDel || {};
      const rowsOk89g = !!(rows89g && rows89g.initN === 7 && rows89g.got8 === 8 &&
        first89g.uiN === 8 && first89g.attN === 8 && first89g.attCount === 8 && first89g.nos === 8 &&
        first89g.serN === 8 && first89g.pgN === 8 && first89g.att.indexOf('材料甲') === 0 &&
        rows89g.legacyPadN === 8 &&
        del89g.uiN === 7 && del89g.attN === 7 && del89g.attCount === 7 && del89g.nos === 7 && del89g.serN === 7 &&
        del89g.att.indexOf('材料甲') === 0);
      report('GB/T 50878 材料新增空行保存行数：新增到 8 行后填写首行，界面/att 文本/attCount/attNos/序列化均保持 8 行，删除末行后保持 7 行',
        rowsOk89g, JSON.stringify(rows89g));
    } catch (e89g) { report('GB/T 50878 材料新增空行保存行数回归', false, String(e89g && e89g.stack || e89g)); }

    /* 89g2 工业版材料纯数字自定义编号：中间插入/删除行时只顺延默认行号（1/2/3...），
       用户自定义的纯数字编号（10/20/30...）必须原样保留，不得被重排 */
    try {
      const rows89g2 = await exec86(`(async function(){
        document.getElementById('btnNew').click();
        await new Promise(function(r){ setTimeout(r, 180); });
        location.hash = '#/c/4.1.1';
        await new Promise(function(r){ setTimeout(r, 180); });
        var nos = document.querySelectorAll('.ind-att-no-in');
        Array.prototype.forEach.call(nos, function(el, i){
          el.value = String((i + 1) * 10);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await new Promise(function(r){ setTimeout(r, 80); });
        function curNos(){ var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()]; return (d.state.c['4.1.1'] && d.state.c['4.1.1'].attNos || []).slice(); }
        var before = curNos();
        var add = document.querySelector('.ind-att-add[data-row="0"]');
        if (add) add.click();
        await new Promise(function(r){ setTimeout(r, 80); });
        var afterAdd = curNos(), addRows = document.querySelectorAll('.ind-att-list .ind-att-in').length;
        var del = document.querySelector('.ind-att-del[data-row="0"]');
        if (del) del.click();
        await new Promise(function(r){ setTimeout(r, 80); });
        var afterDel = curNos(), delRows = document.querySelectorAll('.ind-att-list .ind-att-in').length;
        return { before: before, afterAdd: afterAdd, afterDel: afterDel, addRows: addRows, delRows: delRows };
      })()`);
      const ok89g2 = !!(rows89g2 && rows89g2.before.join(',') === '10,20,30,40,50,60,70' &&
        rows89g2.afterAdd.join(',') === '10,2,20,30,40,50,60,70' && rows89g2.addRows === 8 &&
        rows89g2.afterDel.join(',') === '1,20,30,40,50,60,70' && rows89g2.delRows === 7);
      report('GB/T 50878 纯数字自定义材料编号增删行不被自动重编号',
        ok89g2, JSON.stringify(rows89g2));
    } catch (e89g2) { report('GB/T 50878 纯数字自定义材料编号增删行回归', false, String(e89g2 && e89g2.stack || e89g2)); }

    /* 89h 工业版实际提交材料编号 A1/B2：Word/PDF 回读剥离自定义编号并保留 attNos，再导出不叠加默认序号；
       “B1 级防火…”等普通正文不能误判为序号 */
    try {
      const wState89h = await exec86(`(function(){
        var IO=window.GB_IND_IO, D=window.GB_DATA, st=IO.emptyState();
        st.project.name='材料编号回归项目';
        st.c['6.1.4']={att:'废水计算书\\n环评批复\\n验收报告', attNos:['1','A1','B2']};
        var fills=IO.buildFills(st,D), target=null;
        (fills||[]).forEach(function(f){ if(f&&f.t==='cellAttRows'&&/A1 环评批复/.test((f.rows||[]).join('\\n'))) target=(f.rows||[]).join('\\n'); });
        return { fills:fills, target:target };
      })()`);
      const tmp89h = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-attno-'));
      let parsedWord89h = {};
      try {
        const out89h = path.join(tmp89h, 'attno.docx');
        const de89h = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
        const fillWrap89h = await de89h.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), wState89h.fills, out89h);
        const zipSafe89h = require(path.join(ROOT, 'desktop', 'zip-safe.js'));
        const zip89h = await zipSafe89h.loadZipSafe(fs.readFileSync(out89h), zipSafe89h.LIMITS.REPORT);
        const xml89h = await zip89h.file('word/document.xml').async('string');
        parsedWord89h = await exec86(`(function(xml){
          var IO=window.GB_IND_IO, D=window.GB_DATA;
          var r=IO.parseDocxXml(xml,D);
          if(!r||!r.ok) return {ok:false,error:r&&r.error};
          var a=r.state.c['6.1.4']||{};
          var fills2=IO.buildFills(r.state,D), re=null;
          (fills2||[]).forEach(function(f){ if(f&&f.t==='cellAttRows'&&/环评批复/.test((f.rows||[]).join('\\n'))) re=(f.rows||[]).join('\\n'); });
          return {ok:true, filled:${Number(fillWrap89h && fillWrap89h.filled || 0)}, att:a.att||'', nos:a.attNos||[], re:re, warn:(r.warnings||[]).slice(0,2)};
        })(${JSON.stringify(xml89h)})`);
      } finally { try { fs.rmSync(tmp89h, { recursive: true, force: true }); } catch (e0) { } }
      const pdfText89h = [
        '绿色工业建筑设计标识申报', '申报项目名称：PDF编号回读回归项目',
        '4.1.1 0.7 0.7 0.7',
        '4 可持续发展的建设场地', '4.1.1 编号材料测试条文',
        '1 评价要点：', '测试要点',
        '2 得分情况：', '1 测试项 0.7 0.7 0.7',
        '3 证明材料：',
        '4 实际提交材料：',
        'B1 级防火材料说明', 'A1 环评批复', '批复附件清单', 'B2 验收报告', 'A-01 设计图纸',
        '第 5 页'
      ].join('\n');
      const parsedPdf89h = await exec86(`(function(text){
        var IO=window.GB_IND_IO, D=window.GB_DATA;
        var r=IO.parsePdfText(text,D);
        if(!r||!r.ok) return {ok:false,error:r&&r.error};
        var o=r.state.c['4.1.1']||{};
        var fills=IO.buildFills(r.state,D), re=null;
        (fills||[]).forEach(function(f){ if(f&&f.t==='cellAttRows'&&/环评批复/.test((f.rows||[]).join('\\n'))) re=(f.rows||[]).join('\\n'); });
        return {ok:true, att:o.att||'', nos:o.attNos||[], score:o.score, re:re, warn:(r.warnings||[]).slice(0,2)};
      })(${JSON.stringify(pdfText89h)})`);
      const expWord89h = '1 废水计算书\nA1 环评批复\nB2 验收报告';
      const expPdfAtt89h = 'B1 级防火材料说明\n环评批复批复附件清单\n验收报告\n设计图纸';
      const expPdfRe89h = '1 B1 级防火材料说明\nA1 环评批复批复附件清单\nB2 验收报告\nA-01 设计图纸';
      const wordOk89h = !!(wState89h && wState89h.target === expWord89h &&
        parsedWord89h && parsedWord89h.ok && parsedWord89h.att === '废水计算书\n环评批复\n验收报告' &&
        JSON.stringify(parsedWord89h.nos) === JSON.stringify(['1','A1','B2']) && parsedWord89h.re === expWord89h);
      const pdfOk89h = !!(parsedPdf89h && parsedPdf89h.ok && parsedPdf89h.score === 0.7 &&
        parsedPdf89h.att === expPdfAtt89h &&
        JSON.stringify(parsedPdf89h.nos) === JSON.stringify(['1','A1','B2','A-01']) &&
        parsedPdf89h.re === expPdfRe89h);
      report('GB/T 50878 材料编号 A1/B2 回读：Word/PDF 剥离自定义编号并保留 attNos，再导出不出现“2 A1 / 3 B2”，B1 级正文不误判',
        !!(wordOk89h && pdfOk89h),
        JSON.stringify({ wordOk89h, pdfOk89h, target: wState89h && wState89h.target, parsedWord89h, parsedPdf89h }));
    } catch (e89h) { report('GB/T 50878 材料编号 A1/B2 回读回归', false, String(e89h && e89h.stack || e89h)); }

    /* 89i 工业版实际提交材料汇总表保留自定义编号：attNos 与内容一起输出为“编号 内容”，
       跳过空行但保持与 attNos 下标对齐；未设自定义序号时按行号默认编号，不再统一替换成圆点 */
    try {
      let capMat89i = null;
      mocks.exportIndMaterialsMock = (payload) => {
        capMat89i = payload || {};
        return { ok: true, path: 'C:/tmp/材料汇总编号回归-实际提交材料汇总表.docx', dir: 'C:/tmp' };
      };
      try {
        await exec86(`(async function(){
          document.getElementById('btnNew').click();
          await new Promise(function(r){ setTimeout(r, 180); });
          var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
          var st=d.state;
          st.project.name='材料汇总编号回归';
          st.basic.att='基本材料甲\\n\\n基本材料乙';
          st.basic.attNos=['J-01','J-02','J-03'];
          st.basic.attCount=3;
          st.c['4.1.1']={ score:0.7, att:'总平面图\\n总平面图\\n\\n首层平面图', attNos:['A-01','B-02','B-03','C-03'], attCount:4 };
          st.c['6.1.4']={ score:3, att:'废水检测报告' };
          d.state=window.GB_IND_IO.normalizeState(JSON.parse(JSON.stringify(st)));
          window.GBIndApp.route();
          document.getElementById('btnReport').click();
          var m=document.querySelector('#exportMenu [data-export="materials"]');
          if(m) m.click();
          await new Promise(function(r){ setTimeout(r, 220); });
          return true;
        })()`);
      } finally { mocks.exportIndMaterialsMock = null; }
      const rows89i = {};
      ((capMat89i && capMat89i.data && capMat89i.data.rows) || []).forEach(function (r) { rows89i[r.id] = r.attachments; });
      const zipSafe89i = require(path.join(ROOT, 'desktop', 'zip-safe.js'));
      let matXmlOk89i = false;
      if (capMat89i && capMat89i.data) {
        const { buildMaterialsDocx } = require(path.join(ROOT, 'desktop', 'materials-export.js'));
        const matBuf89i = await buildMaterialsDocx(capMat89i.data);
        const mZip89i = await zipSafe89i.loadZipSafe(matBuf89i, zipSafe89i.LIMITS.REPORT);
        const mXml89i = await mZip89i.file('word/document.xml').async('string');
        matXmlOk89i = srcHas(mXml89i, 'A-01 总平面图') && srcHas(mXml89i, 'B-02 总平面图') &&
          srcHas(mXml89i, 'C-03 首层平面图') && srcHas(mXml89i, 'J-01 基本材料甲') &&
          srcHas(mXml89i, 'J-03 基本材料乙') && srcHas(mXml89i, '1 废水检测报告') &&
          !srcHas(mXml89i, '• 总平面图');
      }
      const ok89i = !!(capMat89i && capMat89i.data && capMat89i.data.attCount === 6 &&
        rows89i['3.1.1～3.1.6'] === 'J-01 基本材料甲\nJ-03 基本材料乙' &&
        rows89i['4.1.1'] === 'A-01 总平面图\nB-02 总平面图\nC-03 首层平面图' &&
        rows89i['6.1.4'] === '1 废水检测报告' && matXmlOk89i);
      report('GB/T 50878 实际提交材料汇总表保留自定义编号：A-01 等编号与内容一起输出且跳过空行对齐，默认行号仍为 1 2，不再被圆点替换',
        ok89i, JSON.stringify({ ok89i, attCount: capMat89i && capMat89i.data && capMat89i.data.attCount, rows89i, matXmlOk89i }));
    } catch (e89i) { report('GB/T 50878 实际提交材料汇总自定义编号回归', false, String(e89i && e89i.stack || e89i)); }

    /* 89j. 覆盖回读/不保存丢弃时先移除当前标签再释放 .gbr 文件占用，避免其他窗口无法重新打开原项目 */
    const xml89j = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>绿色工业建筑自评估报告</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>申报项目名称：</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:t>历史覆盖回读项目</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>建设单位名称：</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:t>历史回读建设单位</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      '</w:body></w:document>';
    const rel89j = [];
    mocks.releaseFileMock = function (fp) { rel89j.push(fp); return { ok: true }; };
    mocks.pickReportMock = function () { return { ok: true, path: 'C:/tmp/工业历史回读.docx', xml: xml89j, images: {} }; };
    try { ipcMain.removeHandler('file:read'); } catch (e) { }
    ipcMain.handle('file:read', async () => ({ ok: false, error: '原项目文件损坏' }));
    let out89j = null, outDrop89j = null, out89k = null;
    try {
      out89j = await exec86(`(async function(){
        document.getElementById('btnNew').click();
        await new Promise(function(r){ setTimeout(r, 160); });
        var beforeDocs = window.GBIndApp.getDocs().length;
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        d.state = window.GB_IND_IO.emptyState();
        d.state.project.name = '覆盖前项目';
        d.file = 'C:/tmp/工业覆盖原项目.gbr';
        d.dirty = true;
        location.hash = '#/';
        window.GBIndApp.route();
        await new Promise(function(r){ setTimeout(r, 140); });
        var btn = document.getElementById('btnImportReport');
        if (!btn) return { err: 'no btnImportReport' };
        btn.click();
        await new Promise(function(r){ setTimeout(r, 430); });
        var modal = document.getElementById('impPreview');
        var modalInfo = {
          hidden: modal ? modal.hidden : true,
          text: modal ? (modal.textContent || '') : '',
          newTxt: (document.getElementById('ipvNew') || {}).textContent || '',
          okTxt: (document.getElementById('ipvOk') || {}).textContent || '',
          cancelTxt: (document.getElementById('ipvCancel') || {}).textContent || ''
        };
        var cancelBtn = document.getElementById('ipvCancel');
        if (cancelBtn) cancelBtn.click();
        await new Promise(function(r){ setTimeout(r, 120); });
        var afterCancelDoc = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var afterCancel = { hidden: modal ? modal.hidden : true, name: afterCancelDoc.state.project.name || '',
          file: afterCancelDoc.file || '', docs: window.GBIndApp.getDocs().length };
        btn.click();
        await new Promise(function(r){ setTimeout(r, 430); });
        var okBtn = document.getElementById('ipvOk');
        if (okBtn) okBtn.click();
        await new Promise(function(r){ setTimeout(r, 220); });
        var act = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        return { docsBefore: beforeDocs, modalInfo: modalInfo, afterCancel: afterCancel,
          fileAfter: act.file || '', nameAfter: (act.state && act.state.project && act.state.project.name) || '',
          dirty: !!act.dirty, docs: window.GBIndApp.getDocs().length };
      })()`);
      outDrop89j = await exec86(`(async function(){
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        d.file = 'C:/tmp/工业丢弃原项目.gbr';
        d.dirty = true;
        await window.GBIndApp.discardUnsaved();
        await new Promise(function(r){ setTimeout(r, 120); });
        var after = window.GBIndApp.getDocs();
        return { n: after.length, files: after.map(function(x){ return x.file || ''; }) };
      })()`);
      out89k = await exec86(`(function(){
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        d.state = window.GB_IND_IO.emptyState();
        d.state.project.name = '体检待确认回归';
        d.state.c['4.1.1'] = { score: 0 };
        d.dirty = true;
        var r = window.GBIndApp.checkIssues();
        return { failReq: r.T.failRequired || [], pendReq: r.T.requiredPending || [],
          errors: r.errors || [], warns: r.warns || [] };
      })()`);
    } finally {
      mocks.releaseFileMock = null;
      mocks.pickReportMock = null;
      try { ipcMain.removeHandler('file:read'); } catch (e) { }
    }
    const ok89j = !!(out89j && !out89j.err && out89j.modalInfo && out89j.modalInfo.hidden === false &&
      /取消/.test(out89j.modalInfo.cancelTxt) && /导入到新标签/.test(out89j.modalInfo.newTxt) && /覆盖当前报告并导入/.test(out89j.modalInfo.okTxt) &&
      /完整覆盖提醒/.test(out89j.modalInfo.text) && out89j.afterCancel && out89j.afterCancel.hidden === true &&
      out89j.afterCancel.name === '覆盖前项目' && out89j.afterCancel.file === 'C:/tmp/工业覆盖原项目.gbr' &&
      out89j.afterCancel.docs === out89j.docsBefore &&
      out89j.fileAfter === '' && out89j.nameAfter === '历史覆盖回读项目' &&
      out89j.dirty === true && out89j.docs === out89j.docsBefore &&
      outDrop89j && outDrop89j.n >= 1 && outDrop89j.files.indexOf('C:/tmp/工业丢弃原项目.gbr') < 0 &&
      rel89j.indexOf('C:/tmp/工业覆盖原项目.gbr') >= 0 && rel89j.indexOf('C:/tmp/工业丢弃原项目.gbr') >= 0 && rel89j.length === 2);
    report('GB/T 50878 导入历史报告三按钮确认：取消不改当前报告，覆盖当前后解除原文件关联，丢弃时释放原 .gbr',
      ok89j, JSON.stringify({ out89j, outDrop89j, rel89j }));

    /* 89j2. 空白工业模板只含标题和空封面字段：回读结构有效但无实际内容，禁止覆盖当前工业项目 */
    const blankXml89j2 = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>绿色工业建筑自评估报告</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>申报项目名称：</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>建设单位名称：</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:t></w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      '</w:body></w:document>';
    mocks.pickReportMock = function () { return { ok: true, path: 'C:/tmp/工业空白模板.docx', xml: blankXml89j2, images: {} }; };
    let out89j2 = null;
    try {
      out89j2 = await exec86(`(async function(){
        document.getElementById('btnNew').click();
        await new Promise(function(r){ setTimeout(r, 160); });
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        d.state = window.GB_IND_IO.emptyState();
        d.state.project.name = '工业原项目不能丢';
        d.file = 'C:/tmp/工业空白保护原项目.gbr';
        d.dirty = true;
        location.hash = '#/';
        window.GBIndApp.route();
        await new Promise(function(r){ setTimeout(r, 160); });
        var docsBefore = window.GBIndApp.getDocs().length;
        var btn = document.getElementById('btnImportReport'); if (!btn) return { err: 'no btnImportReport' };
        btn.click();
        await new Promise(function(r){ setTimeout(r, 430); });
        var modal = document.getElementById('impPreview');
        var ok = document.getElementById('ipvOk'), nu = document.getElementById('ipvNew');
        var info = {
          hidden: modal ? modal.hidden : true,
          okDisabled: !!(ok && ok.disabled),
          newDisabled: !!(nu && nu.disabled),
          body: (document.getElementById('ipvBody') || {}).textContent || '',
          sumTxt: (document.getElementById('ipvSum') || {}).textContent || ''
        };
        if (ok) ok.click();
        await new Promise(function(r){ setTimeout(r, 120); });
        var cur = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var after = {
          name: (cur.state && cur.state.project && cur.state.project.name) || '',
          file: cur.file || '',
          docs: window.GBIndApp.getDocs().length
        };
        var cb = document.getElementById('ipvCancel'); if (cb) cb.click();
        return { docsBefore: docsBefore, info: info, after: after };
      })()`);
    } finally { mocks.pickReportMock = null; }
    const ok89j2 = !!(out89j2 && !out89j2.err && out89j2.info && out89j2.info.hidden === false &&
      out89j2.info.okDisabled === true && out89j2.info.newDisabled === false &&
      /未识别到可回读的有效内容/.test(out89j2.info.body || '') && /禁止覆盖/.test(out89j2.info.sumTxt || '') &&
      out89j2.after.name === '工业原项目不能丢' && out89j2.after.file === 'C:/tmp/工业空白保护原项目.gbr' &&
      out89j2.after.docs === out89j2.docsBefore);
    report('GB/T 50878 导入保护：只含标题/空封面字段的空白模板不识别为有效内容，禁止覆盖当前工业项目',
      ok89j2, JSON.stringify(out89j2));

    /* 89j3. 工业导入预览差异：显示新增/修改/删除条文与得分变化，取消不改当前项目 */
    const eng89j3 = require('../../desktop/docx-engine.js');
    const JSZip89j3 = require('../../desktop/lib/jszip.min.js');
    const sb89j3 = { window: {} };
    new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'))(sb89j3.window);
    const D89j3 = sb89j3.window.GB_DATA;
    const I89j3 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const stIn89j3 = I89j3.emptyState();
    stIn89j3.project.name = '工业差异导入';
    stIn89j3.c['6.1.1'] = { score: 2.0 };
    stIn89j3.c['6.1.2'] = { score: 1.5 };
    const docx89j3 = path.join(PROFILE, 'ind-diff-import.docx');
    await eng89j3.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), I89j3.buildFills(stIn89j3, D89j3), docx89j3);
    const z89j3 = await JSZip89j3.loadAsync(fs.readFileSync(docx89j3));
    const xml89j3 = await z89j3.file('word/document.xml').async('string');
    mocks.pickReportMock = function () { return { ok: true, path: 'C:/tmp/工业差异对比.docx', xml: xml89j3, images: {} }; };
    let out89j3 = null;
    try {
      out89j3 = await exec86(`(async function(){
        document.getElementById('btnNew').click();
        await new Promise(function(r){ setTimeout(r, 160); });
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        d.state = window.GB_IND_IO.emptyState();
        d.state.project.name = '工业当前项目';
        d.state.c['6.1.1'] = { score: 1.0 };
        d.state.c['4.1.3'] = { score: 0.7 };
        d.file = 'C:/tmp/工业差异当前项目.gbr';
        d.dirty = true;
        location.hash = '#/';
        window.GBIndApp.route();
        await new Promise(function(r){ setTimeout(r, 160); });
        var docsBefore = window.GBIndApp.getDocs().length;
        var btn = document.getElementById('btnImportReport'); if (!btn) return { err: 'no btnImportReport' };
        btn.click();
        await new Promise(function(r){ setTimeout(r, 520); });
        var modal = document.getElementById('impPreview');
        var box = document.querySelector('.ipv-diff');
        var info = {
          hidden: modal ? modal.hidden : true,
          hasDiff: !!box,
          summary: box && box.querySelector('.ipv-diff-sum') ? box.querySelector('.ipv-diff-sum').textContent : '',
          details: !!(box && box.querySelector('details.ipv-diff-more')),
          rows: box ? box.querySelectorAll('.ipv-diff-tbl tr').length : 0,
          text: (document.getElementById('ipvBody') || {}).textContent || '',
          body: box ? box.textContent : ''
        };
        var cb = document.getElementById('ipvCancel'); if (cb) cb.click();
        await new Promise(function(r){ setTimeout(r, 120); });
        var cur = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var after = {
          hidden: modal ? modal.hidden : true,
          name: (cur.state && cur.state.project && cur.state.project.name) || '',
          score611: cur.state.c['6.1.1'] ? cur.state.c['6.1.1'].score : null,
          score413: cur.state.c['4.1.3'] ? cur.state.c['4.1.3'].score : null,
          file: cur.file || '',
          docs: window.GBIndApp.getDocs().length
        };
        return { docsBefore: docsBefore, info: info, after: after };
      })()`);
    } finally { mocks.pickReportMock = null; }
    const ok89j3 = !!(out89j3 && !out89j3.err && out89j3.info && out89j3.info.hidden === false &&
      out89j3.info.hasDiff && out89j3.info.details &&
      out89j3.info.summary === '新增 1 条 · 修改 1 条 · 删除 1 条' && out89j3.info.rows === 3 &&
      /6\.1\.1/.test(out89j3.info.body) && /得分 1 → 2/.test(out89j3.info.body) &&
      /6\.1\.2/.test(out89j3.info.body) && /新增得分 1\.5 分/.test(out89j3.info.body) &&
      /4\.1\.3/.test(out89j3.info.body) && /删除得分 0\.7 分/.test(out89j3.info.body) &&
      out89j3.after && out89j3.after.hidden === true && out89j3.after.name === '工业当前项目' &&
      out89j3.after.score611 === 1 && out89j3.after.score413 === 0.7 &&
      out89j3.after.file === 'C:/tmp/工业差异当前项目.gbr' && out89j3.after.docs === out89j3.docsBefore);
    report('GB/T 50878 导入预览差异对比：完整 Word 显示新增/修改/删除条文及得分变化，取消不改当前项目',
      ok89j3, JSON.stringify({ ok89j3, info: out89j3 && out89j3.info, after: out89j3 && out89j3.after }));
    const errTxt89k = ((out89k && out89k.errors) || []).join('|');
    const warnTxt89k = ((out89k && out89k.warns) || []).join('|');
    const ok89k = !!(out89k && out89k.failReq.indexOf('4.1.1') >= 0 && out89k.pendReq.length === 10 &&
      /必达分条文 4\.1\.1 已选择低于必达分/.test(errTxt89k) &&
      !/参评必达分条文合计/.test(errTxt89k) &&
      /10 条必达分条文尚未选择得分（待确认）/.test(warnTxt89k) && /4\.1\.2/.test(warnTxt89k));
    report('GB/T 50878 全报告体检同时列出必达分不满足与待确认条文，不再互相吞掉',
      ok89k, JSON.stringify(out89k));

    /* 89m 工业版历史报告回读读取/OCR 警告展示 + 保存自动备份失败提示 */
    mocks.pickReportMock = function () {
      return { ok: true, path: 'C:/tmp/工业扫描提醒.pdf',
        pdfText: '绿色工业建筑自评估报告\n项目名称：PDF警示测试项目\n建设单位：警示测试单位\n评估阶段：设计阶段',
        warnings: ['扫描页有 2 页未完成识别（第 3、5 页），内容可能缺失'],
        ocrFailed: [3, 5], pages: 5, read: 3, ocrCapped: false };
    };
    mocks.saveProjectMock = function () { return { ok: true, path: 'C:/tmp/工业备份提示.gbr', backupWarning: '旧版本自动备份失败：磁盘已满' }; };
    let out89m = null;
    try {
      out89m = await exec86(`(async function(){
        document.getElementById('btnNew').click();
        await new Promise(function(r){ setTimeout(r, 180); });
        location.hash = '#/';
        window.GBIndApp.route();
        await new Promise(function(r){ setTimeout(r, 120); });
        var imp = document.getElementById('btnImportReport');
        if (imp) imp.click();
        await new Promise(function(r){ setTimeout(r, 420); });
        var modal = document.getElementById('impPreview');
        var modalText = modal ? (modal.textContent || '') : '';
        var modalHidden = modal ? modal.hidden : true;
        var okBtn = document.getElementById('ipvOk');
        if (okBtn) okBtn.click();
        await new Promise(function(r){ setTimeout(r, 220); });
        var importToast = (document.getElementById('toast') || {}).textContent || '';
        var saveBtn = document.getElementById('btnSave');
        if (saveBtn) saveBtn.click();
        await new Promise(function(r){ setTimeout(r, 220); });
        var saveToast = (document.getElementById('toast') || {}).textContent || '';
        var docsBeforeNew = window.GBIndApp.getDocs().length;
        var curBeforeNew = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var curNameBeforeNew = (curBeforeNew.state && curBeforeNew.state.project && curBeforeNew.state.project.name) || '';
        var imp2 = document.getElementById('btnImportReport');
        if (imp2) imp2.click();
        await new Promise(function(r){ setTimeout(r, 420); });
        var newBtn = document.getElementById('ipvNew');
        if (newBtn) newBtn.click();
        await new Promise(function(r){ setTimeout(r, 220); });
        var docsAfterNew = window.GBIndApp.getDocs().length;
        var activeAfterNew = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var newName = (activeAfterNew.state && activeAfterNew.state.project && activeAfterNew.state.project.name) || '';
        var newToast = (document.getElementById('toast') || {}).textContent || '';
        return { modalHidden: modalHidden, modalText: modalText, importToast: importToast, saveToast: saveToast,
          docsBeforeNew: docsBeforeNew, docsAfterNew: docsAfterNew, curNameBeforeNew: curNameBeforeNew, newName: newName, newToast: newToast };
      })()`);
      mocks.pickReportMock = null;
      mocks.saveProjectMock = null;
    } finally {
      mocks.pickReportMock = null;
      mocks.saveProjectMock = null;
    }
    const ok89m = !!(out89m && out89m.modalHidden === false && /文件读取提醒/.test(out89m.modalText) &&
      /扫描页有 2 页未完成识别（第 3、5 页）/.test(out89m.modalText) &&
      /已回读工业自评估报告/.test(out89m.importToast) &&
      /提醒：/.test(out89m.importToast) && /扫描页有 2 页未完成识别（第 3、5 页）/.test(out89m.importToast) &&
      /已保存/.test(out89m.saveToast) && /旧版本自动备份失败：磁盘已满/.test(out89m.saveToast) &&
      out89m.docsAfterNew === out89m.docsBeforeNew + 1 && out89m.curNameBeforeNew === 'PDF警示测试项目' &&
      out89m.newName === 'PDF警示测试项目' && /已回读工业自评估报告（新标签）/.test(out89m.newToast));
    report('GB/T 50878 导入历史报告预览显示读取/OCR 警告，确认后回读提示带警告；新标签导入保留原标签；保存透传自动备份失败提示',
      ok89m, JSON.stringify(out89m));
  } catch (e) {
    report('GB/T 50878 界面/Word 往返回归', false, String(e && e.stack || e));
  } finally {
    mocks.saveProjectMock = null;
    try { ipcMain.removeHandler('standard:list'); ipcMain.removeHandler('standard:switch'); ipcMain.removeHandler('standard:new'); } catch (e) { }
    try { if (w86 && !w86.isDestroyed()) w86.destroy(); } catch (e) { }
    mocks.winContextMock = null;
  }

  /* 89f 工业版空白报告保护：仅填写材料序号（attNos）或仅新增空行（attCount）后不能再判为空白报告；
     打开其他项目必须新开标签，不能直接覆盖原标签 */
  let w89f = null;
  try {
    const indStd89f = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 8961, persist: true, defaultSession: true, standard: indStd89f });
    w89f = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-89f-ind' }
    });
    await w89f.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1200));
    const exec89f = (code) => w89f.webContents.executeJavaScript(code, true);
    const blankFresh89f = await exec89f(`({ blank: window.GBIndApp.isWindowBlank(), docs: window.GBIndApp.getDocs().length })`);
    const openGbr89f = await exec89f(`(function(){ var IO=window.GB_IND_IO, st=IO.emptyState(); st.project.name='打开的其他项目'; return IO.serializeState(st); })()`);
    const start89f = await exec89f(`(async function(){
      location.hash='#/c/4.1.1';
      await new Promise(function(r){ setTimeout(r, 180); });
      var noIns=document.querySelectorAll('.ind-att-list .ind-att-no-in');
      if(!noIns.length) return {ok:false,reason:'no seq input'};
      noIns[0].value='A1'; noIns[0].dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(function(r){ setTimeout(r, 60); });
      var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
      var o=(d.state.c['4.1.1'])||{};
      return {ok:true, blankAfterNo:window.GBIndApp.isWindowBlank(), dirty:!!d.dirty, docs:window.GBIndApp.getDocs().length,
        nos:o.attNos||[], att:String(o.att||''), attCount:o.attCount};
    })()`);
    try { ipcMain.removeHandler('open-project'); } catch (e) { }
    ipcMain.handle('open-project', async () => ({ ok: true, content: openGbr89f, path: 'C:/tmp/其他项目.gbr' }));
    let afterOpen89f = null;
    try {
      afterOpen89f = await exec89f(`(async function(){
        document.getElementById('btnOpen').click();
        await new Promise(function(r){ setTimeout(r, 360); });
        var docs=window.GBIndApp.getDocs();
        var act=docs[window.GBIndApp.getActive()];
        var kept=null;
        docs.forEach(function(d){
          var o=(d.state&&d.state.c&&d.state.c['4.1.1'])||{};
          if(o.attNos && o.attNos[0]==='A1') kept={ file:d.file||'', dirty:!!d.dirty, nos:o.attNos.slice() };
        });
        return { n:docs.length, activeName:(act&&act.state&&act.state.project&&act.state.project.name)||'', kept:kept, blank:window.GBIndApp.isWindowBlank() };
      })()`);
    } finally { try { ipcMain.removeHandler('open-project'); } catch (e) { } }
    const guardOk89f = !!(blankFresh89f && blankFresh89f.blank === true && blankFresh89f.docs === 1 &&
      start89f && start89f.ok && start89f.blankAfterNo === false && start89f.dirty === true && start89f.docs === 1 &&
      start89f.nos[0] === 'A1' &&
      afterOpen89f && afterOpen89f.n === 2 && afterOpen89f.activeName === '打开的其他项目' &&
      afterOpen89f.kept && afterOpen89f.kept.nos[0] === 'A1');
    report('GB/T 50878 空白报告保护：仅填写材料序号后不再判空白，打开其他项目新开标签不覆盖且原编号保留',
      guardOk89f, JSON.stringify({ blankFresh89f, start89f, afterOpen89f }));
  } catch (e89f) { report('GB/T 50878 空白报告保护回归', false, String(e89f && e89f.stack || e89f)); }
  finally { mocks.winContextMock = null; try { if (w89f && !w89f.isDestroyed()) w89f.destroy(); } catch (e) { } }

  /* 86b. 共享默认分区临时窗（切到已有持久窗的规范）：不读/不写同规范 localStorage 草稿，保持内存会话 */
  let ws86b = null, wi86b = null;
  try {
    const std50386b = { id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', shortName: 'GB/T 50378', scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'] };
    mocks.winContextMock = () => ({ stdId: 'gb50378-2024', wid: 9101, persist: false, defaultSession: true, standard: std50386b });
    ws86b = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-shared-temp-503' }
    });
    await ws86b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 700));
    await ws86b.webContents.executeJavaScript(`(function(){
      localStorage.setItem('gbrpt_docs_v1', JSON.stringify({ active: 0, docs: [{ S: { project: { name: '别窗草稿' }, c: {}, tech: {}, scene: {} }, sig: '', hash: '#/', scroll: 0 }] }));
      localStorage.setItem('gbrpt_gb50378_2024_v1', JSON.stringify({ project: { name: '别窗旧档' }, c: {} }));
      localStorage.setItem('gbrpt_last', 'C:/别窗.gbr');
      return true;
    })()`, true);
    await ws86b.reload();
    await new Promise(r => setTimeout(r, 800));
    const r503b = await ws86b.webContents.executeJavaScript(`(function(){
      var T = window.__gbTest, initial = T.docList(), d0 = initial[0] || {};
      var before = localStorage.getItem('gbrpt_docs_v1'), legacyBefore = localStorage.getItem('gbrpt_gb50378_2024_v1'), lastBefore = localStorage.getItem('gbrpt_last');
      T.docNew(); T.rvSetProj({ name: '共享临时修改' }); T.flush();
      return new Promise(function (res) {
        setTimeout(function () {
          var docs = T.docList(), act = docs.filter(function (x) { return x.active; })[0] || {};
          res({ firstName: d0.name || '', firstFile: d0.file || '', initialN: initial.length, n: docs.length,
            afterName: act.name || '', localOnly: !!T.autoSnap().localOnly,
            sameDocs: localStorage.getItem('gbrpt_docs_v1') === before,
            sameLegacy: localStorage.getItem('gbrpt_gb50378_2024_v1') === legacyBefore,
            sameLast: localStorage.getItem('gbrpt_last') === lastBefore });
        }, 480);
      });
    })()`, true);
    const ok503b = r503b.initialN === 1 && r503b.firstName.indexOf('别窗') < 0 && r503b.firstFile === '' &&
      r503b.n === 2 && r503b.afterName === '共享临时修改' && r503b.localOnly === true &&
      r503b.sameDocs === true && r503b.sameLegacy === true && r503b.sameLast === true;

    const indStd86b = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9102, persist: false, defaultSession: true, standard: indStd86b });
    wi86b = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-shared-temp-ind' }
    });
    await wi86b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    await wi86b.webContents.executeJavaScript(`(function(){
      localStorage.setItem('gbrpt_ind_v1__gb50878-2013', JSON.stringify({ v: 1, stdId: 'gb50878-2013', active: 0, docs: [{ id: 'dshared', file: '', dirty: false, state: { project: { name: '别窗工业草稿' }, c: {}, tech: {}, scene: {} } }] }));
      return true;
    })()`, true);
    await wi86b.reload();
    await new Promise(r => setTimeout(r, 1000));
    const rIndb = await wi86b.webContents.executeJavaScript(`(function(){
      var before = localStorage.getItem('gbrpt_ind_v1__gb50878-2013');
      var docs = window.GBIndApp.getDocs();
      var initialName = (docs[0] && docs[0].state && docs[0].state.project && docs[0].state.project.name) || '';
      var el = document.querySelector('[data-p="name"]');
      el.value = '共享临时修改'; el.dispatchEvent(new Event('input', { bubbles: true }));
      return new Promise(function (res) {
        setTimeout(function () {
          var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
          res({ initialN: docs.length, initialName: initialName, afterName: (d.state.project || {}).name || '',
            sameKey: localStorage.getItem('gbrpt_ind_v1__gb50878-2013') === before,
            keyHasOld: (localStorage.getItem('gbrpt_ind_v1__gb50878-2013') || '').indexOf('别窗工业草稿') >= 0,
            saveTag: (document.getElementById('saveTag') || {}).textContent || '' });
        }, 480);
      });
    })()`, true);
    const okIndb = rIndb.initialN === 1 && rIndb.initialName.indexOf('别窗') < 0 && rIndb.afterName === '共享临时修改' &&
      rIndb.sameKey === true && rIndb.keyHasOld === true && rIndb.saveTag === '临时窗口·关闭即丢';
    report('共享默认分区临时窗隔离：切到已有持久窗的规范后不继承也不覆盖同规范 localStorage 草稿，只在本窗内存修改',
      !!(ok503b && okIndb), JSON.stringify({ ok503b, r503b, okIndb, rIndb }));
  } catch (e) {
    report('共享默认分区临时窗隔离回归', false, String(e && e.stack || e));
  } finally {
    mocks.winContextMock = null;
    try { if (ws86b && !ws86b.isDestroyed()) ws86b.destroy(); } catch (e) { }
    try { if (wi86b && !wi86b.isDestroyed()) wi86b.destroy(); } catch (e) { }
  }

  /* 86c. 工业独立分区临时副窗 / ?fresh=1：不继承不写本机草稿，顶栏统一显示临时窗口；无调用的新窗口内容 IPC 已清理 */
  let wc86 = null, wd86 = null;
  try {
    const indStd86c = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    const indKey86c = 'gbrpt_ind_v1__gb50878-2013';
    const seedDraft86c = JSON.stringify({ v: 1, stdId: 'gb50878-2013', active: 0, docs: [{ id: 'dother', file: '', dirty: false, state: { project: { name: '别窗工业草稿' }, c: {}, tech: {}, scene: {} } }] });
    const keyLit86c = JSON.stringify(indKey86c), seedLit86c = JSON.stringify(seedDraft86c);
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9201, persist: false, defaultSession: false, standard: indStd86c });
    wc86 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-ind-temp-86c' }
    });
    await wc86.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 800));
    await wc86.webContents.executeJavaScript(`localStorage.setItem(${keyLit86c}, ${seedLit86c}); true`, true);
    await wc86.reload();
    await new Promise(r => setTimeout(r, 950));
    const rTemp86c = await wc86.webContents.executeJavaScript(`(function(){
      var KEY = ${keyLit86c};
      var before = localStorage.getItem(KEY) || '';
      var docs = window.GBIndApp.getDocs();
      var initialName = (docs[0] && docs[0].state && docs[0].state.project && docs[0].state.project.name) || '';
      var el = document.querySelector('[data-p="name"]');
      el.value = '临时窗口修改'; el.dispatchEvent(new Event('input', { bubbles: true }));
      return new Promise(function (res) {
        setTimeout(function () {
          var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
          res({ n: docs.length, initialName: initialName, afterName: (d.state.project || {}).name || '',
            sameKey: (localStorage.getItem(KEY) || '') === before, keyHasOld: before.indexOf('别窗工业草稿') >= 0,
            saveTag: (document.getElementById('saveTag') || {}).textContent || '' });
        }, 460);
      });
    })()`, true);
    const okTemp86c = rTemp86c.n === 1 && rTemp86c.initialName === '' && rTemp86c.afterName === '临时窗口修改' &&
      rTemp86c.sameKey === true && rTemp86c.keyHasOld === true && rTemp86c.saveTag === '临时窗口·关闭即丢';

    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9202, persist: true, defaultSession: true, standard: indStd86c });
    wd86 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-ind-fresh-86c' }
    });
    await wd86.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 800));
    await wd86.webContents.executeJavaScript(`localStorage.setItem(${keyLit86c}, ${seedLit86c}); true`, true);
    await wd86.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1', fresh: '1' } });
    await new Promise(r => setTimeout(r, 950));
    const rFresh86c = await wd86.webContents.executeJavaScript(`(function(){
      var KEY = ${keyLit86c};
      var before = localStorage.getItem(KEY) || '';
      var docs = window.GBIndApp.getDocs();
      var initialName = (docs[0] && docs[0].state && docs[0].state.project && docs[0].state.project.name) || '';
      var el = document.querySelector('[data-p="name"]');
      el.value = '全新窗口修改'; el.dispatchEvent(new Event('input', { bubbles: true }));
      return new Promise(function (res) {
        setTimeout(function () {
          var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
          res({ n: docs.length, initialName: initialName, afterName: (d.state.project || {}).name || '',
            sameKey: (localStorage.getItem(KEY) || '') === before, keyHasOld: before.indexOf('别窗工业草稿') >= 0,
            saveTag: (document.getElementById('saveTag') || {}).textContent || '' });
        }, 460);
      });
    })()`, true);
    const okFresh86c = rFresh86c.n === 1 && rFresh86c.initialName === '' && rFresh86c.afterName === '全新窗口修改' &&
      rFresh86c.sameKey === true && rFresh86c.keyHasOld === true && rFresh86c.saveTag === '临时窗口·关闭即丢';

    const mainSrc86c = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preloadSrc86c = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const appSrc86c = readAppSource();
    const indSrc86c = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const deadOk86c = !srcRe(mainSrc86c, /win:open-new|win:open-new-content|win:bootstrap|pendingContent/) &&
      !srcRe(preloadSrc86c, /winNew|winNewContent|bootstrap/) &&
      !srcRe(appSrc86c, /GBApi\.bootstrap|window\.GBApi\.bootstrap/) &&
      !srcRe(indSrc86c, /GBApi\.bootstrap|window\.GBApi\.bootstrap/);
    report('GB/T 50878 独立临时副窗与 ?fresh=1：不继承、不写本机草稿，顶栏统一显示“临时窗口·关闭即丢”；清理无调用的新窗口内容 IPC',
      !!(okTemp86c && okFresh86c && deadOk86c), JSON.stringify({ okTemp86c, rTemp86c, okFresh86c, rFresh86c, deadOk86c }));
  } catch (e) {
    report('GB/T 50878 临时副窗/?fresh=1 隔离回归', false, String(e && e.stack || e));
  } finally {
    mocks.winContextMock = null;
    try { if (wc86 && !wc86.isDestroyed()) wc86.destroy(); } catch (e) { }
    try { if (wd86 && !wd86.isDestroyed()) wd86.destroy(); } catch (e) { }
  }

  /* 86d. 工业版自动存档失败状态：失败/异常/旧版失败时不能显示“本地草稿缓存中”，
     应显示“自动存档失败，请立即手动保存”和重试按钮；重试成功清除错误并同步正文 */
  let we86 = null;
  try {
    const indStd86d = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    const key86d = 'gbrpt_ind_v1__gb50878-2013';
    const patchCalls86d = [], plan86d = [], setCalls86d = [];
    let legacyMode86d = false;
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9301, persist: true, defaultSession: true, standard: indStd86d });
    mocks.autoGetMock = () => ({ ok: false, local: true });
    mocks.autoSetMock = (e, raw) => {
      setCalls86d.push(raw);
      return legacyMode86d ? { ok: false, error: '旧版自动存档写入失败' } : { ok: false, local: true };
    };
    mocks.autoPatchMock = (e, p) => {
      patchCalls86d.push(p || {});
      if (legacyMode86d) return { ok: false, local: true };
      if (plan86d.length) {
        const next = plan86d.shift();
        return typeof next === 'function' ? next(p || {}) : next;
      }
      return { ok: true };
    };
    we86 = new BrowserWindow({
      show: false, width: 960, height: 680,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-ind-autosave-86d' }
    });
    await we86.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1000));
    const exec86d = (code) => we86.webContents.executeJavaScript(code, true);
    const editAndWait86d = (name, waitMs) => exec86d(`(function(){
      var el = document.querySelector('[data-p="name"]');
      el.value = ${JSON.stringify(name)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return new Promise(function(res){ setTimeout(function(){
        var tag = document.getElementById('saveTag');
        var btn = tag.querySelector('[data-auto-retry]');
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        var rect = btn ? btn.getBoundingClientRect() : null;
        res({ text: tag.textContent || '', html: tag.innerHTML || '', cls: tag.className || '', title: tag.title || '',
          retry: !!btn, retryDisabled: !!(btn && btn.disabled),
          retryW: rect ? Math.round(rect.width) : 0, retryH: rect ? Math.round(rect.height) : 0,
          dirty: !!(d && d.dirty), synced: !!(d && d._body && d._syncedBody === d._body),
          cache: localStorage.getItem(${JSON.stringify(key86d)}) });
      }, ${waitMs}); });
    })()`);
    const clickRetry86d = (waitMs) => exec86d(`(function(){
      var b = document.querySelector('#saveTag [data-auto-retry]');
      if (!b) return Promise.resolve({ noBtn: true });
      b.click();
      return new Promise(function(res){ setTimeout(function(){
        var tag = document.getElementById('saveTag');
        var btn = tag.querySelector('[data-auto-retry]');
        var d = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
        res({ text: tag.textContent || '', html: tag.innerHTML || '', cls: tag.className || '', title: tag.title || '',
          retry: !!btn, retryDisabled: !!(btn && btn.disabled),
          dirty: !!(d && d.dirty), synced: !!(d && d._body && d._syncedBody === d._body),
          cache: localStorage.getItem(${JSON.stringify(key86d)}) });
      }, ${waitMs}); });
    })()`);

    plan86d.push(() => ({ ok: false, error: '模拟自动存档写入失败' }));
    const fail1_86d = await editAndWait86d('自动存档失败测试项目', 480);
    const fail1Patch86d = patchCalls86d[patchCalls86d.length - 1] || {};
    const fail1PatchOk86d = Array.isArray(fail1Patch86d.changed) &&
      fail1Patch86d.changed.some(x => /自动存档失败测试项目/.test(String((x && x.body) || '')));
    const fail1Ok86d = !!(fail1_86d.dirty && !fail1_86d.synced &&
      fail1_86d.text.indexOf('自动存档失败，请立即手动保存') >= 0 && fail1_86d.text.indexOf('本地草稿缓存中') < 0 &&
      /\berr\b/.test(fail1_86d.cls) && fail1_86d.title.indexOf('模拟自动存档写入失败') >= 0 &&
      fail1_86d.retry && !fail1_86d.retryDisabled && fail1_86d.retryW > 0 && fail1_86d.retryH > 0 &&
      !fail1_86d.cache && fail1PatchOk86d);

    plan86d.push(() => ({ ok: false, error: '重试仍失败' }));
    const retryFail86d = await clickRetry86d(260);
    const retryFailOk86d = !!(retryFail86d && retryFail86d.text.indexOf('自动存档失败，请立即手动保存') >= 0 &&
      retryFail86d.text.indexOf('本地草稿缓存中') < 0 && /\berr\b/.test(retryFail86d.cls) &&
      retryFail86d.title.indexOf('重试仍失败') >= 0 && retryFail86d.retry && !retryFail86d.retryDisabled);

    plan86d.push(() => ({ ok: true }));
    const retryOk86d = await clickRetry86d(300);
    const retryOkOk86d = !!(retryOk86d && retryOk86d.text === '本地草稿缓存中' &&
      !/\berr\b/.test(retryOk86d.cls) && /\bdirty\b/.test(retryOk86d.cls) &&
      !retryOk86d.retry && retryOk86d.dirty && retryOk86d.synced && !retryOk86d.cache);

    plan86d.push(() => Promise.reject(new Error('IPC 自动存档异常')));
    const reject86d = await editAndWait86d('异常场景项目', 480);
    const rejectOk86d = !!(reject86d && reject86d.dirty && !reject86d.synced &&
      reject86d.text.indexOf('自动存档失败，请立即手动保存') >= 0 && reject86d.text.indexOf('本地草稿缓存中') < 0 &&
      /\berr\b/.test(reject86d.cls) && reject86d.title.indexOf('IPC 自动存档异常') >= 0 &&
      reject86d.retry && !reject86d.retryDisabled && !reject86d.cache);

    plan86d.push(() => ({ ok: true }));
    const rejectRetry86d = await clickRetry86d(300);
    const rejectRetryOk86d = !!(rejectRetry86d && rejectRetry86d.text === '本地草稿缓存中' &&
      !/\berr\b/.test(rejectRetry86d.cls) && !rejectRetry86d.retry && rejectRetry86d.synced);

    legacyMode86d = true;
    const legacyFail86d = await editAndWait86d('旧版失败场景项目', 480);
    const legacyFailOk86d = !!(legacyFail86d && legacyFail86d.dirty &&
      legacyFail86d.text.indexOf('自动存档失败，请立即手动保存') >= 0 && legacyFail86d.text.indexOf('本地草稿缓存中') < 0 &&
      /\berr\b/.test(legacyFail86d.cls) && legacyFail86d.title.indexOf('旧版自动存档写入失败') >= 0 &&
      legacyFail86d.retry && !legacyFail86d.retryDisabled);

    legacyMode86d = false;
    plan86d.push(() => ({ ok: true }));
    const legacyRetry86d = await clickRetry86d(300);
    const legacyRetryOk86d = !!(legacyRetry86d && legacyRetry86d.text === '本地草稿缓存中' &&
      !/\berr\b/.test(legacyRetry86d.cls) && !legacyRetry86d.retry && legacyRetry86d.synced && !legacyRetry86d.cache);

    const autoFailOk86d = !!(fail1Ok86d && retryFailOk86d && retryOkOk86d && rejectOk86d && rejectRetryOk86d && legacyFailOk86d && legacyRetryOk86d);
    report('GB/T 50878 自动存档失败状态：失败/异常/旧版失败均显示“自动存档失败，请立即手动保存”与重试按钮，不误报“本地草稿缓存中”，重试成功后恢复正常',
      autoFailOk86d, JSON.stringify({ fail1Ok86d, retryFailOk86d, retryOkOk86d, rejectOk86d, rejectRetryOk86d, legacyFailOk86d, legacyRetryOk86d,
        fail1: fail1_86d, retryFail: retryFail86d, retryOk: retryOk86d, reject: reject86d, rejectRetry: rejectRetry86d,
        legacyFail: legacyFail86d, legacyRetry: legacyRetry86d, patchCalls: patchCalls86d.length, setCalls: setCalls86d.length }));

    const out86e = await exec86d(`(async function(){
      document.getElementById('btnNew').click();
      await new Promise(function(r){ setTimeout(r, 180); });
      location.hash = '#/'; window.GBIndApp.route();
      await new Promise(function(r){ setTimeout(r, 150); });
      var A = window.GBIndApp, st = A.getDocs()[A.getActive()].state;
      var list = A.data.clauses.filter(function(c){ return c.type !== 'basic'; });
      var preNoN = list.filter(function(c){ return !!c.preNo; }).length;
      var total = list.length - preNoN;
      var first = list.filter(function(c){ return !c.preNo; })[0];
      var second = list.filter(function(c){ return !c.preNo && c.id !== first.id; })[0];
      var opt = list.filter(function(c){ return !c.preNo && c.optionalNA; })[0];
      var blankText = (document.getElementById('progStats') || {}).textContent || '';
      st.c[first.id] = { score: 1 };
      st.c[second.id] = { score: 0 };
      if (opt) st.c[opt.id] = { na: true };
      A.route();
      await new Promise(function(r){ setTimeout(r, 120); });
      var text = (document.getElementById('progStats') || {}).textContent || '';
      return { preNoN: preNoN, total: total, blankText: blankText, text: text,
        hasOpt: !!opt, unfilled: total - 2 - (opt ? 1 : 0), naAll: preNoN + (opt ? 1 : 0) };
    })()`);
    const ok86e = !!(out86e && new RegExp('已得分\\s*0\\s*条').test(out86e.blankText) &&
      new RegExp('未填写\\s*' + out86e.total + '\\s*条').test(out86e.blankText) &&
      new RegExp('不参评\\s*' + out86e.preNoN + '\\s*条').test(out86e.blankText) &&
      /已得分\s*1\s*条/.test(out86e.text) && /已评价 0 分\s*1\s*条/.test(out86e.text) &&
      new RegExp('未填写\\s*' + out86e.unfilled + '\\s*条').test(out86e.text) &&
      new RegExp('不参评\\s*' + out86e.naAll + '\\s*条').test(out86e.text) &&
      /项目情况\s*1\s*条/.test(out86e.text));
    report('GB/T 50878 首页填写进度细分已得分/已评价 0 分/未填写/不参评（含项目情况不参评）',
      ok86e, JSON.stringify(out86e));
  } catch (e) {
    report('GB/T 50878 自动存档失败状态回归', false, String(e && e.stack || e));
  } finally {
    mocks.autoGetMock = null;
    mocks.autoSetMock = null;
    mocks.autoPatchMock = null;
    mocks.winContextMock = null;
    try { if (we86 && !we86.isDestroyed()) we86.destroy(); } catch (e) { }
  }

  /* 87. 主进程规范守卫与备份恢复顺序：坏备份不得先写盘，50378 专用导出/模板 IPC 不得被工业窗口调用 */
  try {
    const mainSrc87 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const blockOf87 = function (name) {
      const start = mainSrc87.indexOf("ipcMain.handle('" + name + "'");
      if (start < 0) return '';
      const next = mainSrc87.indexOf("ipcMain.handle('", start + 10);
      return mainSrc87.slice(start, next > 0 ? next : mainSrc87.length);
    };
    const bBlock87 = blockOf87('backup:restore');
    const pRead87 = bBlock87.indexOf('STABILITY.readBackup');
    const pInfo87 = bBlock87.indexOf('STANDARDS.reportInfo(rd.content, APP_DIR)');
    const pDialog87 = bBlock87.indexOf('dialog.showSaveDialog');
    const pWrite87 = bBlock87.search(/writeFileAtomic(?:Async)?\(target/);
    const backupOrder87 = pRead87 >= 0 && pInfo87 > pRead87 && pInfo87 < pDialog87 && pDialog87 < pWrite87 &&
      !srcRe(bBlock87, /restInfo\.ok\s*\?\s*restInfo\.stdId\s*:\s*DEFAULT_STD_ID/) &&
      srcHas(bBlock87, "备份文件无法恢复");
    const helper87 = srcRe(mainSrc87, /function defaultStdDenied\(w\)[\s\S]{0,320}STANDARDS\.get\(APP_DIR, w\.__stdId\)[\s\S]{0,160}m\.id !== DEFAULT_STD_ID/);
    const tplNames87 = ['tpl:list', 'tpl:upload', 'tpl:remap', 'tpl:set-active', 'tpl:remove'];
    const badTplGuards87 = tplNames87.filter(function (nm) {
      const blk = blockOf87(nm);
      return !blk || blk.indexOf('const deny = templateStdDenied(w); if (deny) return deny;') < 0 ||
        srcHas(blk, "winOf(e).__stdId");
    });
    const guardNames87 = ['export-docx', 'export-shenzhen', 'export-review', 'export-checklist', 'export-materials', 'export-all'];
    const badGuards87 = guardNames87.filter(function (nm) {
      const blk = blockOf87(nm);
      return !blk || blk.indexOf('const deny = defaultStdDenied(w); if (deny) return deny;') < 0 ||
        srcHas(blk, "winOf(e).__stdId");
    });
    const indGuard87 = blockOf87('export-ind').indexOf("!== 'gb50878-2013'") >= 0 &&
      blockOf87('export-ind-materials').indexOf("!== 'gb50878-2013'") >= 0 &&
      blockOf87('export-ind-shenzhen').indexOf("!== 'gb50878-2013'") >= 0 &&
      srcRe(mainSrc87, /function templateStdDenied\(w\)[\s\S]{0,260}STANDARDS\.get\(APP_DIR, w\.__stdId\)/);
    report('备份恢复先校验内容再选路径写盘，不回退成 50378；50378 专用导出 IPC 校验规范，模板库按窗口规范独立存储并允许工业上传',
      !!(backupOrder87 && helper87 && indGuard87 && badGuards87.length === 0 && badTplGuards87.length === 0),
      JSON.stringify({ backupOrder87, helper87, indGuard87, badGuards87, badTplGuards87 }));
  } catch (e) {
    report('主进程规范守卫与备份恢复顺序回归', false, String(e && e.stack || e));
  }

  /* 88. 50878 封面格保留原字号且不带占位灰样式；工业回读图片不误跳过 image6；窗口首次上报前按非空处理 */
  try {
    const eng88 = require('../../desktop/docx-engine.js');
    const JSZip88 = require('../../desktop/lib/jszip.min.js');
    const tplInd88 = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const outInd88 = path.join(PROFILE, 'ind-cover-font.docx');
    await eng88.fillTemplate(tplInd88, [
      { t: 'cellAll', l: 1, v: '测试工业项目', keepPPr: true },
      { t: 'cellAll', l: 3, v: '测试申报单位', keepPPr: true },
      { t: 'cellAll', l: 5, v: '测试参与单位', keepPPr: true }
    ], outInd88);
    const z88 = await JSZip88.loadAsync(fs.readFileSync(outInd88));
    const xml88 = await z88.file('word/document.xml').async('string');
    const cells88 = eng88.indexCells(xml88);
    const coverOk88 = [1, 3, 5].every(function (i) {
      const r = cells88[i];
      const s = r ? xml88.slice(r[0], r[1]) : '';
      return srcHas(s, "<w:sz w:val=\"28\"/>") && srcHas(s, "<w:szCs w:val=\"28\"/>") && !srcRe(s, /w:rStyle\b/) && srcRe(s, /<w:t[^>]*>[^<]+/);
    });
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    const zMod = await JSZip88.loadAsync(fs.readFileSync(tplInd88));
    let xmlMod = await zMod.file('word/document.xml').async('string');
    const c62 = eng88.indexCells(xmlMod)[62];
    const c62seg = xmlMod.slice(c62[0], c62[1]);
    const tcHead = (srcMatch(c62seg, /^<w:tc(?:\s[^>]*)?>\s*<w:tcPr>[\s\S]*?<\/w:tcPr>/) || ['<w:tc>'])[0];
    const fakeDraw = '<w:p><w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rIdFakeImg6"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    xmlMod = xmlMod.slice(0, c62[0]) + tcHead + fakeDraw + '</w:tc>' + xmlMod.slice(c62[1]);
    zMod.file('word/document.xml', xmlMod);
    let relsMod = await zMod.file('word/_rels/document.xml.rels').async('string');
    relsMod = relsMod.replace('</Relationships>', '<Relationship Id="rIdFakeImg6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image6.png"/></Relationships>');
    zMod.file('word/_rels/document.xml.rels', relsMod);
    zMod.file('word/media/image6.png', Buffer.from(pngB64, 'base64'));
    const imgInd88 = await eng88.extractReportImages(xmlMod, zMod, { locs: { img1: 62 }, skipPlaceholder: false });
    const imgDef88 = await eng88.extractReportImages(xmlMod, zMod, { locs: { img1: 62 } });
    const imgOk88 = !!(imgInd88 && imgInd88.img1 && imgInd88.img1.data === 'data:image/png;base64,' + pngB64) && !(imgDef88 && imgDef88.img1);
    const mainSrc88 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const blankOk88 = (srcMatch(mainSrc88, /__blank\s*=\s*false/g) || []).length >= 3 &&
      !srcRe(mainSrc88, /__blank\s*=\s*true/) && srcRe(mainSrc88, /skipPlaceholder:\s*false/);
    report('50878 封面格保留原字号且不带占位灰样式；工业回读图片不误跳过 image6；窗口首次上报前按非空处理',
      !!(coverOk88 && imgOk88 && blankOk88),
      JSON.stringify({ coverOk88, imgOk88, blankOk88 }));
  } catch (e) {
    report('50878 封面格式与回读图片、窗口空态初始化回归', false, String(e && e.stack || e));
  }

  /* 88b. 50878 实际提交材料/评价要点导出：模板首段无 pPr 的单元格按左对齐写，不回落成居中（第 5/8/9/10/11 章同类一次修） */
  try {
    const eng88b = require('../../desktop/docx-engine.js');
    const JSZip88b = require('../../desktop/lib/jszip.min.js');
    const sb88b = { window: {} };
    new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'))(sb88b.window);
    const D88b = sb88b.window.GB_DATA;
    const I88b = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const st88b = I88b.emptyState();
    st88b.project.name = '对齐测试项目';
    Object.keys(D88b.meta.loc.clauses || {}).forEach(function (cid) {
      st88b.c[cid] = st88b.c[cid] || {};
      st88b.c[cid].ev = '评价要点第一行\n第二行';
      st88b.c[cid].att = '材料一\n材料二';
    });
    st88b.basic = { ev: '基本规定评价\n第二行', att: '基本材料一\n基本材料二' };
    const tpl88b = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const out88b = path.join(PROFILE, 'ind-att-align.docx');
    await eng88b.fillTemplate(tpl88b, I88b.buildFills(st88b, D88b), out88b);
    const z88b = await JSZip88b.loadAsync(fs.readFileSync(out88b));
    const xml88b = await z88b.file('word/document.xml').async('string');
    const cells88b = eng88b.indexCells(xml88b);
    const seg88b = function (i) { const r = cells88b[i]; return r ? xml88b.slice(r[0], r[1]) : ''; };
    const cell560_88b = seg88b(560);
    const att521Ok88b = srcHas(cell560_88b, "<w:jc w:val=\"left\"/>") && !srcHas(cell560_88b, "<w:jc w:val=\"center\"/>") &&
      srcHas(cell560_88b, "1 材料一") && srcHas(cell560_88b, "2 材料二") && srcHas(cell560_88b, "<w:tcBorders>");
    const centered88b = [];
    Object.keys(D88b.meta.loc.clauses || {}).forEach(function (cid) {
      const l = D88b.meta.loc.clauses[cid] || {};
      if (l.ev != null && /<w:jc w:val="center"\/>/.test(seg88b(l.ev))) centered88b.push(cid + '.ev');
      if (l.att != null && /<w:jc w:val="center"\/>/.test(seg88b(l.att))) centered88b.push(cid + '.att');
    });
    ['ev', 'att'].forEach(function (k) {
      const i = D88b.meta.loc.basic && D88b.meta.loc.basic[k];
      if (i != null && /<w:jc w:val="center"\/>/.test(seg88b(i))) centered88b.push('basic.' + k);
    });
    report('50878 实际提交材料/评价要点导出按模板左对齐（无 pPr 的 5/8/9/10/11 章单元格不回落居中）',
      !!(att521Ok88b && centered88b.length === 0),
      JSON.stringify({ att521Ok88b, centered88b: centered88b.slice(0, 10), centerCount: centered88b.length }));
  } catch (e88b) {
    report('50878 实际提交材料/评价要点导出对齐回归', false, String(e88b && e88b.stack || e88b));
  }

  /* 88c. 50878 实际提交材料框保留模板预留段/行高/边框：空行保留模板序号，超模板只克隆有内容的行，
     软件多出来的空白占位行不追加；回读不把仅有序号的空行当材料 */
  try {
    const eng88c = require('../../desktop/docx-engine.js');
    const JSZip88c = require('../../desktop/lib/jszip.min.js');
    const sb88c = { window: {} };
    new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'))(sb88c.window);
    const D88c = sb88c.window.GB_DATA;
    const I88c = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const st88c = I88c.emptyState();
    st88c.project.name = '材料框模板保留回归';
    st88c.basic = { att: '基本材料一\n\n基本材料三\n第四项\n第五项\n第六项\n第七项\n第八项', attCount: 15 };
    st88c.c['4.4.4'] = {};
    st88c.c['4.4.7'] = { att: '光伏报告\n节能报告\n地勘报告\n\n', attCount: 5 };
    st88c.c['4.1.1'] = { att: Array.from({ length: 10 }, function (_, i) { return '材料' + (i + 1); }).join('\n') };
    const tpl88c = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const out88c = path.join(PROFILE, 'ind-att-rows.docx');
    await eng88c.fillTemplate(tpl88c, I88c.buildFills(st88c, D88c), out88c);
    const zo88c = await JSZip88c.loadAsync(fs.readFileSync(out88c));
    const ox88c = await zo88c.file('word/document.xml').async('string');
    const zt88c = await JSZip88c.loadAsync(fs.readFileSync(tpl88c));
    const tx88c = await zt88c.file('word/document.xml').async('string');
    const tc88c = eng88c.indexCells(tx88c);
    const oc88c = eng88c.indexCells(ox88c);
    function cellInfo88c(xml, cells, loc) {
      const r = cells[loc]; const cell = r ? xml.slice(r[0], r[1]) : '';
      const ps = cell.match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || [];
      const texts = ps.map(function (p) { return p.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); });
      const rs = cell ? xml.lastIndexOf('<w:tr', r[0]) : -1;
      const trSeg = rs >= 0 ? xml.slice(rs, r[0]) : '';
      return { n: ps.length, texts: texts, sdt: /<w:sdt\b/.test(cell), ph: /单击此处|点击填写/.test(cell),
        border: /<w:tcBorders>/.test(cell), trPr: (trSeg.match(/<w:trPr>[\s\S]*?<\/w:trPr>/) || [''])[0] };
    }
    const b88c = cellInfo88c(ox88c, oc88c, D88c.meta.loc.basic.att);
    const c444_88c = cellInfo88c(ox88c, oc88c, D88c.meta.loc.clauses['4.4.4'].att);
    const c447_88c = cellInfo88c(ox88c, oc88c, D88c.meta.loc.clauses['4.4.7'].att);
    const c411_88c = cellInfo88c(ox88c, oc88c, D88c.meta.loc.clauses['4.1.1'].att);
    const tb88c = cellInfo88c(tx88c, tc88c, D88c.meta.loc.basic.att);
    const ok88c = b88c.n === 13 && b88c.border && !b88c.sdt && !b88c.ph &&
      b88c.texts.join('|') === ['1 基本材料一', '2', '3 基本材料三', '4 第四项', '5 第五项', '6 第六项', '7 第七项', '8 第八项', '9', '10', '11', '12', '13'].join('|') &&
      b88c.trPr === tb88c.trPr &&
      c444_88c.n === 6 && c444_88c.texts.join('|') === '1|2|3|4|5|6' && c444_88c.border && !c444_88c.sdt &&
      c447_88c.n === 5 && c447_88c.texts.join('|') === '1 光伏报告|2 节能报告|3 地勘报告|4|5' &&
      c411_88c.n === 10 && c411_88c.texts[9] === '10 材料10';
    report('50878 实际提交材料框保留模板预留段/行高/边框：空行保留模板序号、软件多余空白行不追加、超模板只克隆有内容行',
      !!ok88c,
      JSON.stringify({ ok88c, basic: b88c, c444: c444_88c, c447: c447_88c, c411: c411_88c }));
  } catch (e88c) {
    report('50878 实际提交材料框模板预留段回归', false, String(e88c && e88c.stack || e88c));
  }

  /* 90. 50878 配套能力：说明自动备份恢复、更新入口/标题/版本徽标、证明材料汇总表、识别预览/进度/冲突/撤销 */
  let w90 = null;
  try {
    const indStd90 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9301, persist: false, defaultSession: true, standard: indStd90 });
    let backups90 = [
      { id: 'b2', origName: '工业A.gbr', origPath: 'C:/tmp/工业A.gbr', ts: 1700000100000, size: 2048, stdId: 'gb50878-2013', stdName: 'GB/T 50878' },
      { id: 'b1', origName: '工业A.gbr', origPath: 'C:/tmp/工业A.gbr', ts: 1700000000000, size: 1024, stdId: 'gb50878-2013', stdName: 'GB/T 50878' },
      { id: 'b3', origName: '住宅B.gbr', origPath: 'C:/tmp/住宅B.gbr', ts: 1699999000000, size: 3072, stdId: 'gb50378-2024', stdName: 'GB/T 50378' }
    ];
    let openDirPayload90 = null, restorePayload90 = null, restoreResp90 = null, cmpRead90 = null, cmpOld90 = '';
    let pickDocs90 = { ok: true, paths: ['/tmp/a.txt', '/tmp/b.txt'] };
    let capMat90 = null, capSz90 = null;
    const readText90 = '项目名称：识别项目\n建设单位：申报单位甲\n绿地率：40%\n生产用水采用非传统水源比例 35%。';
    const readHandler90 = async (e, paths) => {
      try { e.sender.send('read-docs:progress', { phase: 'start', done: 0, total: (paths || []).length, index: 0, name: 'a.txt' }); } catch (er) { }
      await new Promise(r => setTimeout(r, 260));
      const files = (paths || []).map(function (p, i) {
        return { ok: true, name: i === 0 ? 'a.txt' : 'b.txt', text: readText90 };
      });
      try { e.sender.send('read-docs:progress', { phase: 'done', done: (paths || []).length, total: (paths || []).length, index: Math.max(0, (paths || []).length - 1), name: 'b.txt' }); } catch (er) { }
      return { ok: true, files: files };
    };
    for (const ch of ['backup:list', 'backup:restore', 'backup:open-dir', 'backup:read', 'pick-docs', 'read-docs']) {
      try { ipcMain.removeHandler(ch); } catch (e0) { }
    }
    ipcMain.handle('backup:list', async () => ({ ok: true, dir: 'C:/tmp/bak', items: backups90 }));
    ipcMain.handle('backup:open-dir', async (_e, p) => { openDirPayload90 = p || {}; return { ok: true }; });
    ipcMain.handle('backup:restore', async (_e, p) => { restorePayload90 = p || {}; return restoreResp90 || { ok: false, canceled: true }; });
    ipcMain.handle('backup:read', async (_e, p) => { cmpRead90 = p || {}; return { ok: true, item: backups90[0], content: cmpOld90 }; });
    ipcMain.handle('pick-docs', async () => pickDocs90);
    ipcMain.handle('read-docs', readHandler90);
    mocks.exportIndMaterialsMock = (payload) => { capMat90 = payload || {}; return { ok: true, path: 'C:/tmp/测试工业项目-实际提交材料汇总表.docx', dir: 'C:/tmp' }; };
    mocks.exportIndShenzhenMock = (payload) => { capSz90 = payload || {}; return { ok: true, path: 'C:/tmp/测试工业项目-绿色专篇-工业建筑（设计阶段）.docx', dir: 'C:/tmp', stats: { clausesFilled: 2, proofsTicked: 1 } }; };
    /* 本用例固定使用 v1.0.0 / 已打包的更新信息桩，不依赖前一个套件遗留的 handler */
    try { ipcMain.removeHandler('update:info'); } catch (e91i) { }
    ipcMain.handle('update:info', async () => ({ ok: true, version: '1.0.0', packaged: true, cfg: { mode: 'github', owner: '', repo: '' } }));

    w90 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-90-ind' }
    });
    await w90.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    const exec90 = (code) => w90.webContents.executeJavaScript(code, true);
    await new Promise(r => setTimeout(r, 1750));

    const base90 = await exec90(`(function(){
      var b=document.getElementById('btnUpdate'), vb=document.getElementById('verBadge');
      var sz=document.querySelector('#exportMenu [data-export="shenzhen"]');
      var mat=document.querySelector('#exportMenu [data-export="materials"]');
      var al=document.querySelector('#exportMenu [data-export="all"]');
      var rv=document.querySelector('#exportMenu [data-export="review"]');
      var undo=document.getElementById('btnUndoInd');
      return { title: document.title, badgeHidden: !!(vb && vb.hidden), badgeText: (vb && vb.textContent) || '',
        updateDisplay: b ? getComputedStyle(b).display : 'none', updateText: (b && b.textContent) || '',
        szVisible: !!(sz && sz.style.display !== 'none'), szText: (sz && sz.innerText) || '',
        materialsVisible: !!(mat && mat.style.display !== 'none'), matText: (mat && mat.innerText) || '',
        allVisible: !!(al && al.style.display !== 'none'), allText: (al && al.innerText) || '',
        reviewHidden: !!(rv && rv.style.display === 'none'),
        undoGone: !undo, helpHidden: document.getElementById('help').hidden, updHidden: document.getElementById('upd').hidden };
    })()`);
    await exec90(`document.getElementById('btnUpdate').click(); true`);
    await new Promise(r => setTimeout(r, 200));
    const updOpen90 = await exec90(`({ hidden: document.getElementById('upd').hidden, cur: (document.getElementById('updCur') || {}).textContent || '', tabCheck: !document.getElementById('updPaneCheck').hidden })`);
    await exec90(`document.getElementById('updClose').click(); true`);
    await exec90(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true, cancelable: true })); true`);
    await new Promise(r => setTimeout(r, 180));
    const updCtrl90 = await exec90(`({ hidden: document.getElementById('upd').hidden, cur: (document.getElementById('updCur') || {}).textContent || '' })`);
    await exec90(`document.getElementById('updClose').click(); true`);
    w90.webContents.send('menu:update');
    await new Promise(r => setTimeout(r, 200));
    const updMenu90 = await exec90(`({ hidden: document.getElementById('upd').hidden })`);
    await exec90(`document.getElementById('updClose').click(); true`);

    await exec90(`(function(){ var el=document.querySelector('[data-p="name"]'); if(!el) return false; el.value='测试工业项目'; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await new Promise(r => setTimeout(r, 120));
    const titleAfter90 = await exec90(`({ title: document.title })`);

    /* 说明：自动备份恢复（每文件只列最近一份、打开文件夹、同规范恢复为副本、跨规范 routed） */
    await exec90(`document.getElementById('btnHelp').click(); true`);
    await new Promise(r => setTimeout(r, 180));
    const help90 = await exec90(`(function(){
      var root=document.getElementById('help'), list=document.getElementById('helpBakList');
      var rows=list ? list.querySelectorAll('.hbak') : [];
      var first=rows[0];
      return { open: !root.hidden, rows: rows.length, text: (list && list.innerText) || '',
        firstBak: first && first.querySelector('[data-bak]') ? first.querySelector('[data-bak]').getAttribute('data-bak') : '',
        firstDir: first && first.querySelector('[data-bak-dir]') ? first.querySelector('[data-bak-dir]').getAttribute('data-bak-dir') : '',
        bodyText: (document.getElementById('helpBody') || {}).innerText || '' };
    })()`);
    await exec90(`(function(){ var b=document.querySelector('#helpBakList [data-bak-dir]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 120));
    const restoreContent90 = await exec90(`(function(){
      var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
      var st=JSON.parse(JSON.stringify(d.state)); st.project.name='恢复项目';
      return window.GB_IND_IO.serializeState(st);
    })()`);
    /* 90b. 工业版当前报告 vs 上一份自动备份只读对比 */
    cmpOld90 = await exec90(`(function(){
      var docs=window.GBIndApp.getDocs(), d=docs[window.GBIndApp.getActive()];
      d.file='C:/tmp/工业A.gbr';
      d.state.project.name='工业对比测试';
      d.state.c['5.1.1']={ score: 4, ev: '新评价要点', att: '2 新图纸' };
      var old=JSON.parse(JSON.stringify(d.state));
      old.c['5.1.1']={ score: 2, ev: '旧评价要点', att: '1 旧图纸' };
      return window.GB_IND_IO.serializeState(old);
    })()`);
    await exec90(`document.getElementById('helpBakRefresh').click(); true`);
    await new Promise(r => setTimeout(r, 180));
    const cmpBtn90 = await exec90(`!!document.querySelector('#helpBakList [data-bak-diff="b2"]')`);
    await exec90(`(function(){ var b=document.querySelector('#helpBakList [data-bak-diff="b2"]'); if(b) b.click(); return !!b; })()`);
    await new Promise(r => setTimeout(r, 200));
    const cmpUi90 = await exec90(`(function(){
      var root=document.getElementById('bakDiff'), body=document.getElementById('bakDiffBody');
      return { open: !!(root && !root.hidden), text: (body && body.innerText) || '',
        scoreAfter: window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state.c['5.1.1'].score };
    })()`);
    await exec90(`document.getElementById('bakDiffOk').click(); true`);
    const cmpClosed90 = await exec90(`({ diffHidden: document.getElementById('bakDiff').hidden, helpHidden: document.getElementById('help').hidden })`);
    const cmpOk90 = !!(cmpBtn90 && cmpRead90 && cmpRead90.id === 'b2' && cmpUi90.open &&
      /5\.1\.1/.test(cmpUi90.text) && /2 → 4（\+2）/.test(cmpUi90.text) &&
      /条文评价要点 \/ 填写内容已修改/.test(cmpUi90.text) &&
      /新增：[^\n]*2 新图纸/.test(cmpUi90.text) && /删除：[^\n]*1 旧图纸/.test(cmpUi90.text) &&
      /总分/.test(cmpUi90.text) && /核算星级/.test(cmpUi90.text) &&
      cmpUi90.scoreAfter === 4 && cmpClosed90.diffHidden && !cmpClosed90.helpHidden);
    report('GB/T 50878 当前报告 vs 上一份自动备份：只读弹窗列出条文得分、评价要点、材料增删与总分/星级，不修改当前报告',
      cmpOk90, JSON.stringify({ cmpBtn90, cmpRead90, cmpUi90, cmpClosed90 }));
    restoreResp90 = { ok: true, path: 'C:/tmp/工业A-恢复副本.gbr', content: restoreContent90 };
    await exec90(`(function(){ var b=document.querySelector('#helpBakList .hbak [data-bak]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 320));
    const restored90 = await exec90(`(function(){
      var docs=window.GBIndApp.getDocs(), a=window.GBIndApp.getActive(), d=docs[a];
      return { n: docs.length, active: a, name: (d.state.project || {}).name || '', file: d.file || '',
        helpHidden: document.getElementById('help').hidden, toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    await exec90(`document.getElementById('btnHelp').click(); true`);
    await new Promise(r => setTimeout(r, 160));
    restoreResp90 = { ok: true, routed: true, path: 'C:/tmp/住宅B-恢复副本.gbr', stdId: 'gb50378-2024' };
    await exec90(`(function(){ var b=document.querySelector('#helpBakList [data-bak="b3"]'); if(!b) return false; b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 220));
    const routed90 = await exec90(`(function(){
      var docs=window.GBIndApp.getDocs(), a=window.GBIndApp.getActive(), d=docs[a];
      return { n: docs.length, active: a, file: d.file || '', helpHidden: document.getElementById('help').hidden, toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);

    /* 绿色专篇（工业建筑·设计阶段）：按工业自评估内容生成并调用导出 */
    await exec90(`(function(){
      var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
      var st=d.state;
      st.project.name='测试工业项目';
      st.project.builder='工业建设单位';
      st.project.partner='工业参与单位A'+String.fromCharCode(10)+'工业参与单位B';
      st.project.level='二星级';
      st.basic.att='1 基本材料A'+String.fromCharCode(10)+'2 基本材料B';
      st.basic.ev='基本规定共享评价要点';
      st.c['4.1.1']={ score: 6, ev: '项目位于规划工业园区。', att: '1 规划管理部门提供的标准地块规划现状图'+String.fromCharCode(10)+'2 设计图纸（总平面图 A-01）', attNos: ['1','2'] };
      st.c['6.1.4']={ score: 3, ev: '设置废水回收利用系统。', att: '废水检测报告' };
      window.GBIndApp.route(); return true;
    })()`);
    await new Promise(r => setTimeout(r, 150));
    const sem90 = await exec90(`(function(){
      var st=window.GBIndApp.getDocs()[window.GBIndApp.getActive()].state;
      var a=window.GBIndApp.buildSemantic('self'), b=window.GBIndApp.buildSemantic('shenzhen');
      var sz=window.GB_IND_IO.buildShenzhenData(st, window.GB_DATA);
      var bonus=window.GBIndApp.data.clauses.filter(function(c){return c.type==='bonus';})[0]||{};
      var pre=window.GBIndApp.data.clauses.filter(function(c){return c.preNo;})[0]||{};
      var bc=window.GBIndApp.data.clauses.filter(function(c){return c.type==='basic';});
      return { name:a.project.name, builder:a.project.builder, partners:a.project.partners, level:a.project.level, q:a.summary.q,
        sumStar:a.summary.starLabel, sumFinal:a.summary.finalStar,
        szTarget:sz.project.targetRank, szStar:sz.project.starText, szSumStar:sz.summary.starText,
        stage:a.project.stage, szStage:b.summary.stage, m:a.clauses['4.1.1'].measure,
        mats:a.clauses['4.1.1'].materials, sc:a.clauses['4.1.1'].score,
        basicN:bc.length, basicM:bc[0]?a.clauses[bc[0].id].measure:'', basicMats:bc[bc.length-1]?a.clauses[bc[bc.length-1].id].materials:'',
        bonusKind:bonus.id?(a.clauses[bonus.id]||{}).kind:'', preNoKind:pre.id?(a.clauses[pre.id]||{}).kind:'' };
    })()`);
    /* 绿色专篇（工业建筑·设计阶段）：语义等级/绿色专篇星级按项目自评等级 project.level 输出 */
    const semOk90 = !!(sem90 && sem90.name === '测试工业项目' && sem90.builder === '工业建设单位' &&
      sem90.partners === '工业参与单位A\n工业参与单位B' && sem90.level === '二星级' && sem90.sumStar === '二星级' && sem90.sumFinal === 2 &&
      sem90.szTarget === 2 && sem90.szStar === '★★' && sem90.szSumStar === '★★' && sem90.q > 0 &&
      sem90.stage === '设计阶段' && sem90.szStage === '设计阶段' && sem90.m === '项目位于规划工业园区。' &&
      Array.isArray(sem90.mats) && sem90.mats[0] === '规划管理部门提供的标准地块规划现状图' && sem90.sc === '0.7' &&
      sem90.basicN === 6 && sem90.basicM === '基本规定共享评价要点' &&
      Array.isArray(sem90.basicMats) && sem90.basicMats.join('|') === '基本材料A|基本材料B' &&
      sem90.bonusKind === 'bonus' && sem90.preNoKind === 'preNo');

    await exec90(`(function(){
      document.getElementById('btnReport').click();
      var m=document.querySelector('#exportMenu [data-export="shenzhen"]');
      if(m) m.click();
      return !!(m && m.style.display !== 'none');
    })()`);
    await new Promise(r => setTimeout(r, 220));
    await exec90(`(function(){ var pre=document.getElementById('pre'), go=document.getElementById('preGo'); if(pre && !pre.hidden && go && go.style.display !== 'none'){ go.click(); return true; } return false; })()`);
    await new Promise(r => setTimeout(r, 320));
    const expDone90 = await exec90(`(function(){
      var r=document.getElementById('expDone');
      return { open: !!(r && !r.hidden), body: (document.getElementById('expDoneBody') || {}).innerText || '' };
    })()`);
    await exec90(`(function(){ var b=document.getElementById('expDoneClose'); if(b) b.click(); return true; })()`);
    const szClauses90 = (capSz90 && capSz90.data && capSz90.data.clauses) || {};
    const szOk90 = !!(capSz90 && capSz90.fileName === '测试工业项目-绿色专篇-工业建筑（设计阶段）' && capSz90.data &&
      capSz90.data.project && capSz90.data.project.name === '测试工业项目' &&
      capSz90.data.project.starText === capSz90.data.summary.starText && !!capSz90.data.project.starText &&
      capSz90.data.chapters && capSz90.data.chapters['4'] && capSz90.data.chapters['4'].earned === 0.7 &&
      capSz90.data.summary && capSz90.data.summary.total > 0 &&
      szClauses90['4.1.1'] && szClauses90['4.1.1'].measure === '项目位于规划工业园区。' &&
      Array.isArray(szClauses90['4.1.1'].materials) && szClauses90['4.1.1'].materials[0] === '规划管理部门提供的标准地块规划现状图' &&
      szClauses90['6.1.4'] && szClauses90['6.1.4'].measure === '设置废水回收利用系统。' &&
      expDone90.open && /测试工业项目-绿色专篇-工业建筑（设计阶段）\.docx/.test(expDone90.body));

    /* 全部一起导出（2 份）：应用内选择导出位置，列出两份目标与同名冲突，导出后完成弹窗列出两份 */
    let capAll90 = null, resolveAll90 = null;
    const outDirAll90 = path.join(PROFILE, 'ind-all-out');
    mocks.exportListMock = async () => ({
      ok: true, dir: outDirAll90, parent: PROFILE, root: path.parse(outDirAll90).root,
      dirs: [{ name: '子目录', path: path.join(outDirAll90, '子目录') }],
      docx: [
        { name: '测试工业项目-绿色工业建筑自评估报告.docx', path: path.join(outDirAll90, '测试工业项目-绿色工业建筑自评估报告.docx'), mtime: Date.now(), size: 23456 },
        { name: '旧的其他报告.docx', path: path.join(outDirAll90, '旧的其他报告.docx'), mtime: Date.now() - 86400000, size: 1234 }
      ],
      places: [{ name: '文档', path: PROFILE }]
    });
    mocks.exportIndAllMock = (payload) => {
      capAll90 = payload || {};
      return new Promise(function (resolve) {
        resolveAll90 = function () {
          resolve({
            ok: true, dir: (payload && payload.dir) || outDirAll90,
            files: ((payload && payload.items) || []).map(function (it) { return { kind: it.kind, ok: true, path: path.join((payload && payload.dir) || outDirAll90, it.fileName || '') }; })
          });
        };
      });
    };
    await exec90(`(function(){ document.getElementById('btnReport').click(); var m=document.querySelector('#exportMenu [data-export="all"]'); if(m) m.click(); return !!(m && m.style.display !== 'none'); })()`);
    await new Promise(r => setTimeout(r, 220));
    await exec90(`(function(){ var pre=document.getElementById('pre'), go=document.getElementById('preGo'); if(pre && !pre.hidden && go && go.style.display !== 'none'){ go.click(); return true; } return false; })()`);
    await new Promise(r => setTimeout(r, 320));
    const allPick90 = await exec90(`(function(){
      var root=document.getElementById('expPick'), files=document.getElementById('expFiles'), target=document.getElementById('expTarget'), ok=document.getElementById('expOk');
      var before = { open: !!(root && !root.hidden), files: (files && files.innerText) || '', target: (target && target.innerText) || '', okText: (ok && ok.textContent) || '', conflictN: document.querySelectorAll('#expFiles .exp-file.conflict').length };
      var r=document.querySelector('input[name="expMode"][value="rename"]');
      if(r){ r.checked=true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      var afterRename = { okText: (ok && ok.textContent) || '' };
      if(ok) ok.click();
      return { before: before, afterRename: afterRename };
    })()`);
    await new Promise(r => setTimeout(r, 80));
    for (let w90Wait = 0; w90Wait < 30 && !resolveAll90; w90Wait++) await new Promise(r => setTimeout(r, 20));
    let progressAll90 = null;
    if (resolveAll90 && capAll90) {
      w90.webContents.send('export:progress', { phase: 'toc', active: true, index: 2, total: 2, name: '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx' });
      await new Promise(r => setTimeout(r, 80));
      progressAll90 = await exec90(`({ tip: document.getElementById('expTip').textContent || '', okText: document.getElementById('expOk').textContent || '', disabled: document.getElementById('expOk').disabled })`);
      w90.webContents.send('export:progress', { phase: 'done', active: false });
      resolveAll90();
    }
    await new Promise(r => setTimeout(r, 340));
    const allDone90 = await exec90(`(function(){
      var p=document.getElementById('expPick'), d=document.getElementById('expDone');
      return { pickHidden: !!(p && p.hidden), doneOpen: !!(d && !d.hidden), body: (document.getElementById('expDoneBody') || {}).innerText || '', sum: (document.getElementById('expDoneSum') || {}).textContent || '', tip: (document.getElementById('expDoneTip') || {}).textContent || '' };
    })()`);
    await exec90(`(function(){ var b=document.getElementById('expDoneClose'); if(b) b.click(); return true; })()`);

    /* 工业一起导出部分成功：完成面板必须同时列出成功文件与未完成文件及原因，且只能打开成功文件 */
    async function runAllIndCase90(makeRes) {
      mocks.exportIndAllMock = (payload) => Promise.resolve(typeof makeRes === 'function' ? makeRes(payload) : makeRes);
      await exec90(`(function(){ document.getElementById('btnReport').click(); var m=document.querySelector('#exportMenu [data-export="all"]'); if(m) m.click(); return !!(m && m.style.display !== 'none'); })()`);
      await new Promise(r => setTimeout(r, 220));
      await exec90(`(function(){ var pre=document.getElementById('pre'), go=document.getElementById('preGo'); if(pre && !pre.hidden && go && go.style.display !== 'none'){ go.click(); return true; } return false; })()`);
      await new Promise(r => setTimeout(r, 360));
      const clicked = await exec90(`(function(){ var ok=document.getElementById('expOk'); if(ok && !ok.disabled){ ok.click(); return true; } return false; })()`);
      await new Promise(r => setTimeout(r, 320));
      const view = await exec90(`(function(){
        var p=document.getElementById('expPick'), d=document.getElementById('expDone'), body=document.getElementById('expDoneBody');
        return { pickHidden: !!(p && p.hidden), doneOpen: !!(d && !d.hidden), body: (body && body.innerText) || '',
          sum: (document.getElementById('expDoneSum') || {}).textContent || '',
          tip: (document.getElementById('expDoneTip') || {}).textContent || '',
          toast: (document.getElementById('toast') || {}).textContent || '',
          openBtns: Array.prototype.map.call(document.querySelectorAll('#expDoneBody [data-exp-open]'), function(b){ return b.getAttribute('data-exp-open') || ''; }),
          warn: ((document.querySelector('#expDoneBody .exp-done-warn') || {}).innerText) || '' };
      })()`);
      return Object.assign({ clicked: clicked }, view);
    }
    const partialFail90 = await runAllIndCase90(function (payload) {
      var d = payload.dir || outDirAll90;
      return { ok: false, partial: true, dir: d, error: '文件被占用，无法写入', files: [
        { kind: 'self', ok: true, path: path.join(d, '测试工业项目-绿色工业建筑自评估报告.docx') },
        { kind: 'shenzhen', ok: false, path: path.join(d, '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx'), error: '文件被占用，无法写入' }
      ] };
    });
    await exec90(`(function(){ var b=document.getElementById('expDoneClose'); if(b) b.click(); return true; })()`);
    const partialCancel90 = await runAllIndCase90(function (payload) {
      var d = payload.dir || outDirAll90;
      return { ok: false, partial: true, dir: d, error: '已取消导出', files: [
        { kind: 'self', ok: true, path: path.join(d, '测试工业项目-绿色工业建筑自评估报告.docx') },
        { kind: 'shenzhen', ok: false, canceled: true, path: path.join(d, '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx'), error: '已取消导出' }
      ] };
    });
    await exec90(`(function(){ var b=document.getElementById('expDoneClose'); if(b) b.click(); return true; })()`);
    const allFail90 = await runAllIndCase90(function (payload) {
      var d = payload.dir || outDirAll90;
      return { ok: false, dir: d, error: '文件被占用，无法写入', files: [
        { kind: 'self', ok: false, path: path.join(d, '测试工业项目-绿色工业建筑自评估报告.docx'), error: '文件被占用，无法写入' },
        { kind: 'shenzhen', ok: false, path: path.join(d, '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx'), error: '模板写入失败' }
      ] };
    });
    await exec90(`(function(){ var b=document.getElementById('expCancel'); if(b) b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 100));
    const allCancel90 = await runAllIndCase90(function (payload) {
      var d = payload.dir || outDirAll90;
      return { ok: false, canceled: true, dir: d, files: [
        { kind: 'self', ok: false, canceled: true, path: path.join(d, '测试工业项目-绿色工业建筑自评估报告.docx'), error: '已取消导出' },
        { kind: 'shenzhen', ok: false, canceled: true, path: path.join(d, '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx'), error: '已取消导出' }
      ] };
    });
    await exec90(`(function(){ var b=document.getElementById('expCancel'); if(b) b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 100));
    /* 旧版无目录选择器的回退导出同样要展示未完成项 */
    mocks.exportIndAllMock = function () {
      return Promise.resolve({ ok: false, partial: true, dir: outDirAll90, error: '旧路径写入失败', files: [
        { kind: 'self', ok: true, path: path.join(outDirAll90, '旧路径-自评估报告.docx') },
        { kind: 'shenzhen', ok: false, path: path.join(outDirAll90, '旧路径-绿色专篇.docx'), error: '旧路径写入失败' }
      ] });
    };
    await exec90(`(function(){ window.GBIndApp.expExportAllLegacyInd(); return true; })()`);
    await new Promise(r => setTimeout(r, 260));
    const legacyPartial90 = await exec90(`(function(){
      var d=document.getElementById('expDone'), body=document.getElementById('expDoneBody');
      return { doneOpen: !!(d && !d.hidden), body: (body && body.innerText) || '',
        sum: (document.getElementById('expDoneSum') || {}).textContent || '',
        tip: (document.getElementById('expDoneTip') || {}).textContent || '',
        openBtns: Array.prototype.map.call(document.querySelectorAll('#expDoneBody [data-exp-open]'), function(b){ return b.getAttribute('data-exp-open') || ''; }),
        warn: ((document.querySelector('#expDoneBody .exp-done-warn') || {}).innerText) || '' };
    })()`);
    await exec90(`(function(){ var b=document.getElementById('expDoneClose'); if(b) b.click(); return true; })()`);
    mocks.exportListMock = null; mocks.exportIndAllMock = null;
    const allItems90 = (capAll90 && capAll90.items) || [];
    const allOk90 = !!(allPick90 && allPick90.before.open &&
      /测试工业项目-绿色工业建筑自评估报告\.docx/.test(allPick90.before.files || '') &&
      /旧的其他报告\.docx/.test(allPick90.before.files || '') &&
      allPick90.before.conflictN === 1 && /同名，将覆盖/.test(allPick90.before.target || '') &&
      allPick90.before.okText === '覆盖同名文件并导出' && allPick90.afterRename.okText === '自动改名并导出' &&
      progressAll90 && /正在刷新目录页码/.test(progressAll90.tip) && /第 2\/2 份/.test(progressAll90.tip) &&
      progressAll90.okText === '正在导出（2/2）…' && progressAll90.disabled === true &&
      capAll90 && capAll90.dir === outDirAll90 && capAll90.conflictMode === 'rename' &&
      allItems90.length === 2 && allItems90[0].kind === 'self' && allItems90[1].kind === 'shenzhen' &&
      Array.isArray(allItems90[0].fills) && allItems90[0].fileName === '测试工业项目-绿色工业建筑自评估报告.docx' &&
      allItems90[1].data && allItems90[1].data.project && allItems90[1].data.project.name === '测试工业项目' &&
      allItems90[1].fileName === '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx' &&
      allDone90 && allDone90.pickHidden === true && allDone90.doneOpen === true && allDone90.sum === '已导出 2 份' &&
      allDone90.tip === '文件已保存到本机' &&
      /测试工业项目-绿色工业建筑自评估报告\.docx/.test(allDone90.body || '') &&
      /测试工业项目-绿色专篇-工业建筑（设计阶段）\.docx/.test(allDone90.body || ''));
    const expectSelfPath90 = path.join(outDirAll90, '测试工业项目-绿色工业建筑自评估报告.docx');
    const expectSzPath90 = path.join(outDirAll90, '测试工业项目-绿色专篇-工业建筑（设计阶段）.docx');
    const partialFailOk90 = !!(partialFail90 && partialFail90.clicked && partialFail90.pickHidden && partialFail90.doneOpen &&
      partialFail90.sum === '已导出 1 份，未导出 1 份' && partialFail90.tip === '成功 1 份，其余未导出' &&
      partialFail90.openBtns && partialFail90.openBtns.length === 1 && partialFail90.openBtns[0] === expectSelfPath90 &&
      partialFail90.openBtns.indexOf(expectSzPath90) < 0 &&
      /测试工业项目-绿色专篇-工业建筑（设计阶段）\.docx/.test(partialFail90.warn || '') &&
      /文件被占用，无法写入/.test(partialFail90.warn || '') &&
      /测试工业项目-绿色工业建筑自评估报告\.docx/.test(partialFail90.body || ''));
    const partialCancelOk90 = !!(partialCancel90 && partialCancel90.clicked && partialCancel90.pickHidden && partialCancel90.doneOpen &&
      partialCancel90.sum === '已导出 1 份，未导出 1 份' && partialCancel90.tip === '成功 1 份，其余未导出' &&
      partialCancel90.openBtns && partialCancel90.openBtns.length === 1 && partialCancel90.openBtns[0] === expectSelfPath90 &&
      partialCancel90.openBtns.indexOf(expectSzPath90) < 0 &&
      /测试工业项目-绿色专篇-工业建筑（设计阶段）\.docx/.test(partialCancel90.warn || '') &&
      /已取消导出/.test(partialCancel90.warn || ''));
    const allFailOk90 = !!(allFail90 && allFail90.clicked && allFail90.pickHidden === false && allFail90.doneOpen === false &&
      /一起导出失败/.test(allFail90.toast || '') && /文件被占用，无法写入/.test(allFail90.toast || '') &&
      /模板写入失败/.test(allFail90.toast || '') &&
      /测试工业项目-绿色工业建筑自评估报告\.docx/.test(allFail90.toast || '') &&
      /测试工业项目-绿色专篇-工业建筑（设计阶段）\.docx/.test(allFail90.toast || ''));
    const allCancelOk90 = !!(allCancel90 && allCancel90.clicked && allCancel90.pickHidden === false && allCancel90.doneOpen === false &&
      /已取消导出，未生成任何文件/.test(allCancel90.toast || ''));
    const legacyPartialOk90 = !!(legacyPartial90 && legacyPartial90.doneOpen && legacyPartial90.sum === '已导出 1 份，未导出 1 份' &&
      legacyPartial90.tip === '成功 1 份，其余未导出' &&
      legacyPartial90.openBtns && legacyPartial90.openBtns.length === 1 &&
      legacyPartial90.openBtns[0] === path.join(outDirAll90, '旧路径-自评估报告.docx') &&
      /旧路径-绿色专篇\.docx/.test(legacyPartial90.warn || '') && /旧路径写入失败/.test(legacyPartial90.warn || '') &&
      /旧路径-自评估报告\.docx/.test(legacyPartial90.body || ''));
    const partialAllOk90 = !!(partialFailOk90 && partialCancelOk90 && allFailOk90 && allCancelOk90 && legacyPartialOk90);

    /* 工业窗口顶栏「模板」：与国标一致的模板库弹窗，可上传/切换/删除，不再触发识别文件 */
    await exec90(`document.getElementById('btnNew').click(); true`);
    await new Promise(r => setTimeout(r, 150));
    const modal90 = await exec90(`(function(){
      document.getElementById('btnTemplate').click();
      var root=document.getElementById('tplMg'), tabs=document.getElementById('tplTabs'), body=document.getElementById('tplBody'), ai=document.getElementById('aiPane');
      var pre=document.getElementById('pre');
      var tabEls=tabs?tabs.querySelectorAll('.tpl-tab'):[];
      var up=body?body.querySelector('[data-tpl-act="upload"]'):null;
      return {
        btnText: (document.getElementById('btnTemplate') || {}).textContent || '',
        open: !!(root && !root.hidden),
        title: (root && root.querySelector('.pre-hd b') ? root.querySelector('.pre-hd b').textContent : ''),
        tabsDisplay: tabs ? getComputedStyle(tabs).display : '',
        tabsN: tabEls.length,
        tabTexts: Array.prototype.map.call(tabEls, function(t){return t.textContent;}).join('|'),
        hasUpload: !!up,
        uploadText: up ? up.textContent : '',
        body: (body && body.innerText) || '',
        aiHidden: !!(ai && ai.hidden),
        sum: (document.getElementById('tplSum') || {}).textContent || '',
        tip: (document.getElementById('tplTip') || {}).textContent || '',
        preHidden: !!(pre && pre.hidden),
        undoGone: !document.getElementById('btnUndoInd')
      };
    })()`);
    mocks.tplUploadPayload = null;
    await exec90(`(function(){ var b=document.querySelector('#tplBody [data-tpl-act="upload"]'); if(b) b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 180));
    const upSelf90 = mocks.tplUploadPayload ? { kind: mocks.tplUploadPayload.kind, aiChoice: mocks.tplUploadPayload.aiChoice } : null;
    const szTab90 = await exec90(`(function(){
      var t=document.querySelector('#tplTabs [data-tpl-kind="shenzhen"]'); if(t) t.click();
      var body=document.getElementById('tplBody'), cur=document.querySelector('#tplBody .tpl-cur b');
      return { onTin: !!document.querySelector('#tplTabs [data-tpl-kind="shenzhen"].on'), cur:(cur&&cur.textContent)||'', body:(body&&body.innerText)||'' };
    })()`);
    mocks.tplUploadPayload = null;
    await exec90(`(function(){ var b=document.querySelector('#tplBody [data-tpl-act="upload"]'); if(b) b.click(); return true; })()`);
    await new Promise(r => setTimeout(r, 180));
    const upSz90 = mocks.tplUploadPayload ? { kind: mocks.tplUploadPayload.kind, aiChoice: mocks.tplUploadPayload.aiChoice } : null;
    await exec90(`(function(){ var b=document.getElementById('tplX'); if(b) b.click(); return true; })()`);
    const modalClosed90 = await exec90(`document.getElementById('tplMg').hidden`);

    /* 工业版主导航与无 href 面包屑：键盘可聚焦、Enter 生效并同步 aria-current */
    await exec90(`location.hash='#/'; true`);
    await new Promise(r => setTimeout(r, 300));
    const indNavA11y90 = await exec90(`(function(){
      var nav=document.getElementById('nav'), links=Array.prototype.slice.call(nav.querySelectorAll('a')), on=nav.querySelector('a.on');
      return { n:links.length, allHref: links.length>0 && links.every(function(a){ return !!a.getAttribute('href') && a.getAttribute('href') === a.getAttribute('data-go') && a.tabIndex >= 0; }),
        activeCurrent: on ? on.getAttribute('aria-current') : '', activeGo: on ? on.getAttribute('data-go') : '' };
    })()`);
    const indNavFocus90 = await exec90(`(function(){
      var a=document.querySelector('#nav a[data-go="#/c/4"]');
      if(!a) return { ok:false };
      a.focus();
      return { ok:document.activeElement===a, href:a.getAttribute('href'), ti:a.tabIndex };
    })()`);
    w90.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
    w90.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
    await new Promise(r => setTimeout(r, 320));
    const indNavEnter90 = await exec90(`(function(){
      var on=document.querySelector('#nav a.on');
      return { hash:location.hash, activeGo:on?on.getAttribute('data-go'):'', activeCurrent:on?on.getAttribute('aria-current'):'' };
    })()`);
    const indCrumbA11y90 = await exec90(`(function(){
      var a=document.querySelector('.crumb a[data-go="#/"]');
      if(!a) return { ok:false };
      a.focus();
      var ev=new KeyboardEvent('keydown',{ key:'Enter', bubbles:true, cancelable:true });
      a.dispatchEvent(ev);
      return { ok:true, ti:a.getAttribute('tabindex'), role:a.getAttribute('role'), focused:document.activeElement===a, prevented:ev.defaultPrevented };
    })()`);
    await new Promise(r => setTimeout(r, 280));
    const indCrumbAfter90 = await exec90(`(function(){
      var on=document.querySelector('#nav a.on');
      return { hash:location.hash, activeGo:on?on.getAttribute('data-go'):'', activeCurrent:on?on.getAttribute('aria-current'):'' };
    })()`);
    const indNavA11yOk90 = !!(indNavA11y90 && indNavA11y90.n > 0 && indNavA11y90.allHref === true &&
      indNavA11y90.activeCurrent === 'page' && indNavA11y90.activeGo === '#/' &&
      indNavFocus90 && indNavFocus90.ok === true && indNavFocus90.href === '#/c/4' && indNavFocus90.ti >= 0 &&
      indNavEnter90 && indNavEnter90.hash === '#/c/4' && indNavEnter90.activeGo === '#/c/4' && indNavEnter90.activeCurrent === 'page' &&
      indCrumbA11y90 && indCrumbA11y90.ok === true && indCrumbA11y90.ti === '0' && indCrumbA11y90.role === 'link' &&
      indCrumbA11y90.focused === true && indCrumbA11y90.prevented === true &&
      indCrumbAfter90 && indCrumbAfter90.hash === '#/' && indCrumbAfter90.activeGo === '#/' && indCrumbAfter90.activeCurrent === 'page');
    report('GB/T 50878 主导航与面包屑键盘可达：导航 href 可聚焦、Enter 切章并同步 aria-current，无 href 面包屑补 tabindex/链接语义/Enter 触发',
      indNavA11yOk90, JSON.stringify({ indNavA11y90, indNavFocus90, indNavEnter90, indCrumbA11y90, indCrumbAfter90 }));

    const mainSrc90 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preloadSrc90 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const indSrc90 = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const indMat90 = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-materials.js'), 'utf8');
    const html90 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const mStart90 = mainSrc90.indexOf("ipcMain.handle('export-ind-materials'");
    const mEnd90 = mStart90 >= 0 ? mainSrc90.indexOf('ipcMain.handle(', mStart90 + 10) : -1;
    const mBlock90 = mStart90 >= 0 ? mainSrc90.slice(mStart90, mEnd90 > 0 ? mEnd90 : mainSrc90.length) : '';
    const zsStart90 = mainSrc90.indexOf("ipcMain.handle('export-ind-shenzhen'");
    const zsEnd90 = zsStart90 >= 0 ? mainSrc90.indexOf('ipcMain.handle(', zsStart90 + 10) : -1;
    const zsBlock90 = zsStart90 >= 0 ? mainSrc90.slice(zsStart90, zsEnd90 > 0 ? zsEnd90 : mainSrc90.length) : '';
    const iaStart90 = mainSrc90.indexOf('async function handleExportIndAll(');
    const iaEnd90 = iaStart90 >= 0 ? mainSrc90.indexOf("ipcMain.handle('export-ind-all'", iaStart90 + 10) : -1;
    const iaBlock90 = iaStart90 >= 0 ? mainSrc90.slice(iaStart90, iaEnd90 > 0 ? iaEnd90 : mainSrc90.length) : '';
    const staticOk90 = !!(mBlock90 && mBlock90.indexOf("!== 'gb50878-2013'") >= 0 && srcHas(mBlock90, "buildMaterialsDocx") &&
      zsBlock90 && zsBlock90.indexOf("!== 'gb50878-2013'") >= 0 && srcHas(zsBlock90, "ind-shenzhen-engine.js") &&
      srcRe(zsBlock90, /assets',\s*'gb50878',\s*'zhuangpian\.docx'/) &&
      srcHas(zsBlock90, "template-engine.js") && srcHas(zsBlock90, "activeExportTemplate('shenzhen'") && srcHas(zsBlock90, "semantic || {}") &&
      iaBlock90 && iaBlock90.indexOf("!== 'gb50878-2013'") >= 0 && srcHas(iaBlock90, "ind-shenzhen-engine.js") &&
      srcHas(iaBlock90, "docx-engine.js") && srcHas(iaBlock90, "refreshExportToc") &&
      srcHas(iaBlock90, "template-engine.js") && srcHas(iaBlock90, "activeExportTemplate('self'") && srcHas(iaBlock90, "it.semantic || it.data || {}") &&
      srcRe(preloadSrc90, /exportIndAll:\s*\(payload\)\s*=>\s*(?:ipcRenderer\.)?invoke\('export-ind-all'/) &&
      fs.existsSync(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'zhuangpian.docx')) &&
      fs.existsSync(path.join(ROOT, 'desktop', 'ind-shenzhen-engine.js')) &&
      srcRe(preloadSrc90, /exportIndMaterials:\s*\(payload\)\s*=>\s*(?:ipcRenderer\.)?invoke\('export-ind-materials'/) &&
      srcRe(preloadSrc90, /exportIndShenzhen:\s*\(payload\)\s*=>\s*(?:ipcRenderer\.)?invoke\('export-ind-shenzhen'/) &&
      srcHas(indSrc90, "if (TEST_HOOKS) window.__openUpdateInd = openUpdateInd") && srcHas(indSrc90, "function buildIndHelpHtml") &&
      srcHas(indSrc90, "GBApi.backupList") && srcHas(indSrc90, "data-bak") && srcHas(indMat90, "exportIndMaterials") &&
      srcHas(indSrc90, "exportIndShenzhen") && srcHas(indSrc90, "buildShenzhenData") &&
      srcHas(indSrc90, "function exportAllInd") && srcHas(indSrc90, "function expOpenPickerInd") &&
      srcHas(indSrc90, "function openIndTemplateModal") && srcHas(indSrc90, "bt.textContent = '模板'") && srcHas(indSrc90, "exportTplNote") &&
      srcHas(indSrc90, "function renderIndTemplateManager") && srcHas(indSrc90, "function handleIndTplAction") &&
      /function buildSemantic/.test(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'), 'utf8')) &&
      !srcRe(indSrc90, /recognizeFiles|recPreviewData|applyRecognitionSelection|undoRecognitionInd|btnUndoInd|data-rec-clause/) && !srcHas(html90, "btnUndoInd"));

    const updOk90 = !!(base90 && base90.badgeHidden === false && base90.badgeText === '官方版 v1.0.0' &&
      /绿色工业建筑自评估报告 · GB\/T 50878$/.test(base90.title || '') &&
      base90.updateDisplay !== 'none' && base90.szVisible === true && /专篇/.test(base90.szText || '') &&
      base90.materialsVisible === true && /实际提交材料汇总表/.test(base90.matText || '') &&
      base90.allVisible === true && /全部一起导出（2 份）/.test(base90.allText || '') && base90.reviewHidden === true &&
      base90.undoGone === true && base90.helpHidden === true && base90.updHidden === true &&
      updOpen90 && updOpen90.hidden === false && updOpen90.cur === '当前版本 v1.0.0' && updOpen90.tabCheck === true &&
      updCtrl90 && updCtrl90.hidden === false &&
      updMenu90 && updMenu90.hidden === false &&
      titleAfter90 && /测试工业项目 - 绿色工业建筑自评估报告 · GB\/T 50878 \*$/.test(titleAfter90.title || ''));
    const helpOk90 = !!(help90 && help90.open === true && help90.rows === 2 &&
      /GB\/T 50878/.test(help90.text) && /GB\/T 50378/.test(help90.text) &&
      help90.firstBak === 'b2' && help90.firstDir === 'b2' &&
      openDirPayload90 && openDirPayload90.id === 'b2' &&
      restored90 && restored90.n === 2 && restored90.name === '恢复项目' &&
      restored90.file === 'C:/tmp/工业A-恢复副本.gbr' && restored90.helpHidden === true &&
      restorePayload90 && restorePayload90.id === 'b3' && /对应规范窗口/.test(routed90.toast || '') &&
      routed90 && routed90.n === 2 && routed90.helpHidden === true);
    const recOk90 = !!(modal90 && modal90.btnText === '模板' && modal90.open === true && modal90.title === '模板' &&
      modal90.tabsDisplay !== 'none' && modal90.tabsN === 2 && modal90.tabTexts === '自评估模板|绿色专篇模板' &&
      modal90.hasUpload === true && /上传新模板（\.docx）/.test(modal90.uploadText || '') && modal90.aiHidden === true &&
      /当前导出模板：内置自评估模板/.test(modal90.body || '') && /设置|自评估报告/.test(modal90.body || '') &&
      /内置/.test(modal90.body || '') && !/审查报告/.test(modal90.body || '') &&
      /已启用自定义模板 0 \/ 2 类/.test(modal90.sum || '') && /上传 \.docx 后自动扫描/.test(modal90.tip || '') &&
      modal90.preHidden === true && modal90.undoGone === true && modalClosed90 === true &&
      upSelf90 && upSelf90.kind === 'self' && upSelf90.aiChoice === 'local' &&
      szTab90 && szTab90.onTin === true && /内置绿色专篇模板/.test(szTab90.cur || '') &&
      /当前导出模板：内置绿色专篇模板/.test(szTab90.body || '') && /绿色专篇（设计阶段）/.test(szTab90.body || '') &&
      upSz90 && upSz90.kind === 'shenzhen' && upSz90.aiChoice === 'local');

    report('GB/T 50878 配套能力：说明自动备份恢复、更新入口/菜单/标题/版本徽标、工业绿色专篇与一起导出（2 份）、模板库上传切换',
      !!(staticOk90 && updOk90 && helpOk90 && szOk90 && allOk90 && partialAllOk90 && semOk90 && recOk90),
      JSON.stringify({ staticOk90, updOk90, base90, updOpen90, updCtrl90, updMenu90, titleAfter90,
        helpOk90, help90: help90 && { open: help90.open, rows: help90.rows, firstBak: help90.firstBak, firstDir: help90.firstDir, text: (help90.text || '').slice(0, 160) },
        openDirPayload90, restored90, restorePayload90: restorePayload90 && { id: restorePayload90.id, openPaths: restorePayload90.openPaths }, routed90,
        szOk90, capSz90: capSz90 && { fileName: capSz90.fileName, data: capSz90.data && { project: capSz90.data.project, summary: capSz90.data.summary, clauses: capSz90.data.clauses } }, expDone90,
        allOk90, allPick90, allDone90, allItems90: allItems90.map(function (x) { return { kind: x.kind, fileName: x.fileName, hasFills: !!(x.fills && x.fills.length), hasData: !!(x.data && x.data.project) }; }), capAll90: capAll90 && { dir: capAll90.dir, conflictMode: capAll90.conflictMode },
        partialAllOk90, partialFailOk90, partialCancelOk90, allFailOk90, allCancelOk90, legacyPartialOk90,
        partialFail90, partialCancel90, allFail90, allCancel90, legacyPartial90,
        semOk90, sem90, recOk90, modal90, szTab90, upSelf90, upSz90, modalClosed90 }));
  } catch (e90) {
    report('GB/T 50878 配套能力回归', false, String(e90 && e90.stack || e90));
  } finally {
    mocks.exportIndMaterialsMock = null;
    mocks.exportIndShenzhenMock = null;
    mocks.exportIndAllMock = null;
    mocks.winContextMock = null;
    for (const ch of ['backup:list', 'backup:restore', 'backup:open-dir', 'backup:read', 'pick-docs', 'read-docs']) {
      try { ipcMain.removeHandler(ch); } catch (e0) { }
    }
    try { if (w90 && !w90.isDestroyed()) w90.destroy(); } catch (e0) { }
  }

  /* 91. 多规范底座收口：manifest 动态识别、系统入口失败提示、临时空窗最大化继承、错误页快速关闭、菜单/关于文案去 50378 硬编码 */
  let wb91 = null;
  const tmp91Dirs = [];
  try {
    const STDA91 = require('../../desktop/standards.js');
    const tmpApp91 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-std91-'));
    tmp91Dirs.push(tmpApp91);
    const writeStd91 = (base, id, obj) => {
      const d = path.join(base, 'standards', id);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(obj));
    };
    const man50391 = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50378-2024', 'manifest.json'), 'utf8'));
    const man50891 = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'manifest.json'), 'utf8'));
    delete man50891.docSignatures; /* 模拟老 manifest 未写签名，应回退 KNOWN_EXTRA 且名称取已安装 manifest */
    const manNew91 = {
      id: 'gb51234-2020', name: 'GB/T 51234-2020（测试新建规范）· 设计阶段', shortName: 'GB/T 51234', title: '测试新建标准',
      scripts: ['standards/gb51234-2020/x.js'],
      docSignatures: ['GB/T 51234-2020', '51234-2020', '测试新建标准']
    };
    writeStd91(tmpApp91, 'gb50378-2024', man50391);
    writeStd91(tmpApp91, 'gb50878-2013', man50891);
    writeStd91(tmpApp91, 'gb51234-2020', manNew91);
    const detNew91 = STDA91.detectDocStandard('封面：GB/T 51234-2020 测试新建标准\n正文……', tmpApp91);
    const detNewSp91 = STDA91.detectDocStandard('封面：GB／T 51234—2020\n正文……', tmpApp91);
    const detNewFar91 = STDA91.detectDocStandard('前言文字'.repeat(1500) + '\n附：GB/T 51234-2020', tmpApp91);
    const det503_91 = STDA91.detectDocStandard('GB/T 50378-2019（2024年版） 绿色建筑评价标准', tmpApp91);
    const det508_91 = STDA91.detectDocStandard('封面：GB/T 50878-2013 绿色工业建筑评价标准\n正文……', tmpApp91);
    const det508Far91 = STDA91.detectDocStandard('前言文字'.repeat(1500) + '\n附：GB/T 50878-2013 绿色工业建筑', tmpApp91);
    const detBoth91 = STDA91.detectDocStandard('前言文字'.repeat(1500) + '\n普通说明文字，正文同时引用 GB/T 50878-2013 与 GB/T 50378-2019', tmpApp91);
    const m508_91 = STDA91.get(tmpApp91, 'gb50878-2013');
    const detOk91 = detNew91.stdId === 'gb51234-2020' && detNew91.known === true && detNew91.installed === true && detNew91.name === manNew91.name &&
      detNewSp91.stdId === 'gb51234-2020' &&
      detNewFar91.stdId === 'gb51234-2020' && detNewFar91.installed === true &&
      det503_91.stdId === 'gb50378-2024' && det503_91.installed === true &&
      det508_91.stdId === 'gb50878-2013' && det508_91.installed === true && det508_91.name === m508_91.name &&
      det508Far91.stdId === 'gb50878-2013' && det508Far91.name === m508_91.name && det508Far91.installed === true &&
      detBoth91.stdId === '';

    const tmpApp91b = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-std91b-'));
    tmp91Dirs.push(tmpApp91b);
    writeStd91(tmpApp91b, 'gb50378-2024', man50391);
    const detUninst91 = STDA91.detectDocStandard('封面：GB/T 50878-2013 绿色工业建筑评价标准', tmpApp91b);
    const detUninstOk91 = detUninst91.stdId === 'gb50878-2013' && detUninst91.known === true && detUninst91.installed === false;

    /* boot.js 错误页：点关闭应回执 ackClose 并 closeApp({remember:false})，不再等主进程 4 秒强关 */
    const tmpBoot91 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-boot91-'));
    tmp91Dirs.push(tmpBoot91);
    const bootUrl91 = require('url').pathToFileURL(path.join(ROOT, 'app', 'boot.js')).href;
    const bootHtml91 = '<!doctype html><html><head><meta charset="utf-8"></head><body><script>\n' +
      'window.GBWindowContext={stdId:"gb50378-2024",standard:{id:"gb50378-2024",name:"测试规范",scripts:["__missing__91.js"]}};\n' +
      'window.__ask91=null;window.__ack91=false;window.__closed91=null;\n' +
      'window.GBApi={onAskClose:function(fn){window.__ask91=fn;return function(){};},ackClose:function(){window.__ack91=true;},closeApp:function(p){window.__closed91=p||{};return Promise.resolve({ok:true});}};\n' +
      '<\/script><script src="' + bootUrl91 + '"><\/script></body></html>';
    fs.writeFileSync(path.join(tmpBoot91, 'boot-test.html'), bootHtml91, 'utf8');
    wb91 = new BrowserWindow({
      show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true }
    });
    await wb91.loadFile(path.join(tmpBoot91, 'boot-test.html'));
    await new Promise(r => setTimeout(r, 350));
    const bootState91 = await wb91.webContents.executeJavaScript(
      "[(document.querySelector('h2') || {}).textContent || '', typeof window.__ask91, document.body.innerText || '']");
    await wb91.webContents.executeJavaScript("window.__ask91 && window.__ask91({ persist: true, stdId: 'gb50378-2024' }); true");
    const bootClose91 = await wb91.webContents.executeJavaScript("({ acked: window.__ack91, closed: window.__closed91 || null })");
    const bootOk91 = Array.isArray(bootState91) && bootState91[0] === '规范包加载失败' && bootState91[1] === 'function' &&
      bootClose91 && bootClose91.acked === true && bootClose91.closed && bootClose91.closed.remember === false;

    const mainSrc91 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preloadSrc91 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const menuAboutOk91 = !srcHas(mainSrc91, "导出报告…（自评估") && !srcHas(mainSrc91, "117 条条文全覆盖") &&
      !srcHas(mainSrc91, "依据《绿色建筑评价标准》GB/T 50378-2019") &&
      srcHas(mainSrc91, "label: '导出报告…'") && srcHas(mainSrc91, "label: '导入历史报告…'") &&
      srcHas(mainSrc91, "manifestOf(aboutW && aboutW.__stdId)") &&
      srcHas(mainSrc91, "detail: '当前规范：' + (aboutStd.name || aboutStd.shortName || '')");
    const deadIpcOk91 = !srcHas(mainSrc91, "ipcMain.handle('open-backup'") && !srcHas(preloadSrc91, "openBackup:") &&
      !srcHas(mainSrc91, "ipcMain.handle('pick-pdf'") && !srcHas(preloadSrc91, "pickPdf:");
    const secondOk91 = srcHas(mainSrc91, "function notifyOpenReportFailed") && srcHas(mainSrc91, "无法打开这份 .gbr 文件") &&
      srcHas(mainSrc91, "function openReportFromSystemWithFeedback") &&
      srcRe(mainSrc91, /function handleOpenFileEvent[\s\S]{0,620}openReportFromSystemWithFeedback\(fp\)/) &&
      srcRe(mainSrc91, /app\.on\('second-instance'[\s\S]{0,620}openReportFromSystemWithFeedback\(fp\)/);
    const cloneOk91 = srcRe(mainSrc91, /function cloneBounds\(w, offset, opts\)[\s\S]{0,700}opts && opts\.keepMax[\s\S]{0,200}isMaximized\(\)[\s\S]{0,120}maximized: maximized, noMax: !maximized/) &&
      srcRe(mainSrc91, /const wantMax =[\s\S]{0,320}opts\.bounds\.maximized[\s\S]{0,200}saved\.maximized/) &&
      srcHas(mainSrc91, "if (persist && wantMax)") &&
      srcHas(mainSrc91, "cloneBounds(sw, false, { keepMax: true })");

    report('多规范底座收口：manifest 动态特征识别、打开失败提示、空副窗最大化继承、错误页快速关闭、菜单/关于去 50378 硬编码',
      !!(detOk91 && detUninstOk91 && bootOk91 && menuAboutOk91 && deadIpcOk91 && secondOk91 && cloneOk91),
      JSON.stringify({ detOk91, detNew91, detNewFar91, det508_91, det508Far91, detBoth91, detUninst91, detUninstOk91,
        bootState91, bootClose91, bootOk91, menuAboutOk91, deadIpcOk91, secondOk91, cloneOk91 }));
  } catch (e91) {
    report('多规范底座收口回归', false, String(e91 && e91.stack || e91));
  } finally {
    try { if (wb91 && !wb91.isDestroyed()) wb91.destroy(); } catch (e0) { }
    tmp91Dirs.forEach(function (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e0) { } });
  }

  /* 92. 自动存档 v1 写成功后清残留 v2 目录；50878 的 3.1.1～3.1.6 共用同一张条文说明截图并已删除重复副本 */
  try {
    const mainSrc92 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const start92 = mainSrc92.indexOf("ipcMain.handle('autosave:set'");
    const end92 = start92 >= 0 ? mainSrc92.indexOf("ipcMain.handle('", start92 + 10) : -1;
    const blk92 = start92 >= 0 ? mainSrc92.slice(start92, end92 > 0 ? end92 : mainSrc92.length) : '';
    const wi92 = blk92.indexOf("writeFileAtomic(autosavePath(sid), s, 'utf8')");
    const ri92 = blk92.indexOf('fs.rmSync(autosaveV2Dir(sid), { recursive: true, force: true })');
    const setCleanOk92 = wi92 >= 0 && ri92 > wi92;

    const vm92 = require('vm');
    const ctx92 = { window: {} };
    vm92.createContext(ctx92);
    vm92.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'), ctx92);
    const data92 = ctx92.window.GB_DATA;
    const sec311_92 = (data92.clauses || []).filter(function (c) { return /^3\.1\.[1-6]$/.test(c.id); });
    const refOk92 = sec311_92.length === 6 && sec311_92.every(function (c) {
      return Array.isArray(c.txc) && c.txc.length === 1 && c.txc[0] === 'gb50878/c/3.1.1_1.webp';
    });
    const txRoot92 = path.join(ROOT, 'app', 'tx');
    const missingRefs92 = [];
    (data92.clauses || []).forEach(function (c) {
      (Array.isArray(c.txc) ? c.txc : []).forEach(function (t) {
        if (!fs.existsSync(path.join(txRoot92, String(t).replace(/\\/g, '/')))) missingRefs92.push(c.id + ':' + t);
      });
    });
    const dupGone92 = [2, 3, 4, 5, 6].every(function (n) {
      return !fs.existsSync(path.join(txRoot92, 'gb50878', 'c', '3.1.' + n + '_1.webp'));
    });
    const imgDir92 = path.join(txRoot92, 'gb50878', 'c');
    const imgFiles92 = fs.readdirSync(imgDir92).filter(function (f) { return /\.(webp|jpg|jpeg|png)$/i.test(f); });
    const seenHash92 = new Set(), dupImgs92 = [];
    imgFiles92.forEach(function (f) {
      const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(imgDir92, f))).digest('hex');
      if (seenHash92.has(h)) dupImgs92.push(f);
      seenHash92.add(h);
    });
    const imgOk92 = imgFiles92.length === 117 && dupGone92 && missingRefs92.length === 0 && dupImgs92.length === 0;

    report('自动存档 v1 写成功后清残留 v2 目录；50878 条文说明截图 3.1.1～3.1.6 共用一图、重复副本已删除且所有 txc 引用存在',
      !!(setCleanOk92 && refOk92 && imgOk92),
      JSON.stringify({ setCleanOk92, refOk92, imgOk92, imgCount: imgFiles92.length, dupGone92,
        missingRefs92: missingRefs92.slice(0, 10), dupImgs92: dupImgs92.slice(0, 10) }));
  } catch (e92) {
    report('自动存档 v1/v2 互斥清理与 50878 截图文案去重回归', false, String(e92 && e92.stack || e92));
  }

  /* 93. 50878 Word 往返扩展：效果图 62 格导出/回读、必达分待确认、○ 不参评、6.1.4 实际提交材料与汇总表 */
  let w93 = null;
  const tmp93 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-ind-rt93-'));
  try {
    const vm93 = require('vm');
    const ctx93 = { window: {} };
    vm93.createContext(ctx93);
    vm93.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'), ctx93);
    const D93 = ctx93.window.GB_DATA;
    const I93 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const de93 = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const zipSafe93 = require(path.join(ROOT, 'desktop', 'zip-safe.js'));

    const pngB64_93 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    const sceneData93 = 'data:image/png;base64,' + pngB64_93;
    const st93 = I93.emptyState();
    st93.project.name = '2025 智能工厂';
    st93.project.builder = '申报单位甲';
    st93.project.sceneImg = sceneData93;
    st93.basic.att = '基本材料A\n基本材料B';
    /* 4.1.1 为必达分条文，留空应导出“待确认”；5.2.10 允许 ○ 不参评；6.1.4 填多行实际提交材料 */
    st93.c['4.1.1'] = {};
    st93.c['4.1.4'] = { score: 0 };
    st93.c['5.2.10'] = { na: true, score: 0 };
    st93.c['6.1.4'] = { att: '废水计算书\n环评批复', attNos: ['1.1', '2'] };

    const fills93 = I93.buildFills(st93, D93);
    const loc413_93 = D93.meta.loc.clauses['4.1.3'].score;
    const loc414_93 = D93.meta.loc.clauses['4.1.4'].score;
    const fillsOk93 = Array.isArray(fills93) &&
      fills93.some(function (f) { return f && f.t === 'img' && f.l === 62 && f.data === sceneData93; }) &&
      fills93.some(function (f) { return f && f.t === 'text' && f.v === '待确认'; }) &&
      fills93.some(function (f) { return f && f.t === 'text' && f.v === '○'; }) &&
      fills93.some(function (f) { return f && f.l === loc413_93 && f.v === ''; }) &&
      fills93.some(function (f) { return f && f.l === loc414_93 && f.v === '0'; }) &&
      fills93.some(function (f) { return f && f.t === 'cellAttRows' && Array.isArray(f.rows) && f.rows.join('\n') === '1.1 废水计算书\n2 环评批复'; });

    const tpl93 = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const out93 = path.join(tmp93, 'out93.docx');
    const fillRes93 = await de93.fillTemplate(tpl93, fills93, out93);
    const zip93 = await zipSafe93.loadZipSafe(fs.readFileSync(out93), zipSafe93.LIMITS.REPORT);
    const xml93 = await zip93.file('word/document.xml').async('string');
    const imgs93 = await de93.extractReportImages(xml93, zip93, { locs: { img1: 62 }, skipPlaceholder: false });
    const imgOk93 = !!(imgs93 && imgs93.img1 && imgs93.img1.data === sceneData93);

    /* 用最小页面加载 data.js + report-io-ind.js，提供 DOMParser 执行 parseDocxXml */
    fs.copyFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), path.join(tmp93, 'data.js'));
    fs.copyFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-score.js'), path.join(tmp93, 'ind-score.js'));
    fs.copyFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-state.js'), path.join(tmp93, 'ind-state.js'));
    fs.copyFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'), path.join(tmp93, 'report-io-ind.js'));
    const parseHtml93 = path.join(tmp93, 'parse.html');
    fs.writeFileSync(parseHtml93, '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
      '<script src="data.js"></script><script src="ind-score.js"></script><script src="ind-state.js"></script><script src="report-io-ind.js"></script></body></html>', 'utf8');
    w93 = new BrowserWindow({
      show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true }
    });
    await w93.loadFile(parseHtml93);
    const parsed93 = await w93.webContents.executeJavaScript(`(function(xml){
      var r = window.GB_IND_IO.parseDocxXml(xml, window.GB_DATA);
      if (!r.ok) return { ok: false, error: r.error };
      var s = r.state;
      return { ok: true, warnings: r.warnings || [], name: s.project.name, builder: s.project.builder,
        c411: s.c['4.1.1'] || null, c413: s.c['4.1.3'] || null, c414: s.c['4.1.4'] || null, c5210: s.c['5.2.10'] || null,
        c614att: (s.c['6.1.4'] || {}).att || '', c614nos: (s.c['6.1.4'] || {}).attNos || [], basicAtt: s.basic.att || '', summary: r.summary };
    })(${JSON.stringify(xml93)})`, true);
    const rtOk93 = !!(fillRes93 && fillRes93.filled > 100 && parsed93 && parsed93.ok === true &&
      parsed93.name === '2025 智能工厂' && parsed93.builder === '申报单位甲' &&
      (!parsed93.c411 || (parsed93.c411.score == null && !parsed93.c411.na)) &&
      (!parsed93.c413 || parsed93.c413.score == null) &&
      parsed93.c414 && parsed93.c414.score === 0 &&
      parsed93.c5210 && parsed93.c5210.na === true && parsed93.c5210.score === 0 &&
      parsed93.c614att === '废水计算书\n环评批复' &&
      Array.isArray(parsed93.c614nos) && parsed93.c614nos[0] === '1.1' && parsed93.c614nos[1] === '2' &&
      parsed93.basicAtt === '基本材料A\n基本材料B');

    /* 真实生成证明材料汇总表 docx，核对 6.1.4 实际提交材料进入文档表格 */
    const { buildMaterialsDocx } = require(path.join(ROOT, 'desktop', 'materials-export.js'));
    const matBuf93 = await buildMaterialsDocx({
      stdId: 'gb50878-2013',
      projectName: '2025 智能工厂', generatedAt: '2026-12-20', matCount: 0, attCount: 4,
      rows: [
        { id: '3.1.1～3.1.6', title: '基本规定', materials: '', attachments: '• 基本材料A\n• 基本材料B' },
        { id: '6.1.4', title: '自行车停放设施', materials: '', attachments: '• 废水计算书\n• 环评批复' }
      ]
    });
    const mZip93 = await zipSafe93.loadZipSafe(matBuf93, zipSafe93.LIMITS.REPORT);
    const mXml93 = await mZip93.file('word/document.xml').async('string');
    const matOk93 = srcHas(mXml93, "绿色工业建筑自评估报告 · 实际提交材料汇总表") && srcHas(mXml93, "实际提交材料") &&
      !srcHas(mXml93, "已勾选证明材料") && !srcHas(mXml93, "附件记录") &&
      srcHas(mXml93, "2025 智能工厂") && srcHas(mXml93, "6.1.4") &&
      srcHas(mXml93, "废水计算书") && srcHas(mXml93, "环评批复") &&
      srcHas(mXml93, "共 2 条条文，实际提交材料 4 条");

    report('GB/T 50878 Word 往返扩展：62 格效果图导出与回读、必达分待确认、空白评分项不回读成 0 分且真实 0 分保留、○ 不参评、6.1.4 材料导出与证明材料汇总表实际 docx',
      !!(fillsOk93 && imgOk93 && rtOk93 && matOk93),
      JSON.stringify({ fillsOk93, imgOk93, rtOk93, matOk93, parsed93, fillRes93: fillRes93 && { filled: fillRes93.filled, skipped: fillRes93.skipped } }));
  } catch (e93) {
    report('GB/T 50878 效果图/非满分/材料 Word 往返扩展回归', false, String(e93 && e93.stack || e93));
  } finally {
    try { if (w93 && !w93.isDestroyed()) w93.destroy(); } catch (e0) { }
    try { fs.rmSync(tmp93, { recursive: true, force: true }); } catch (e0) { }
  }

  /* 93b. 50878 绿色专篇（工业建筑·设计阶段）：自评估数据 → 附件6 模板填充 */
  const tmp93b = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-ind-zp93b-'));
  try {
    const vm93b = require('vm');
    const ctx93b = { window: {} };
    vm93b.createContext(ctx93b);
    vm93b.runInContext(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'), ctx93b);
    const D93b = ctx93b.window.GB_DATA;
    const I93b = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const E93b = require(path.join(ROOT, 'desktop', 'ind-shenzhen-engine.js'));
    const Z93b = require(path.join(ROOT, 'desktop', 'zip-safe.js'));
    const tpl93b = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'zhuangpian.docx');
    const st93b = I93b.emptyState();
    st93b.project.name = '工业专篇回归项目';
    st93b.project.level = '二星级';
    st93b.c['4.1.1'] = { score: 6, ev: '位于规划工业园区，符合产业规划。', att: '1 规划管理部门提供的标准地块规划现状图\n2 设计图纸（总平面图 A-01）', attNos: ['1', '2'] };
    st93b.c['5.2.1'] = { score: 5, ev: '围护结构热工参数满足要求。', att: '设计图纸（建筑施工图 J-01）' };
    st93b.c['6.2.6'] = { score: 3, ev: '设置雨水收集回用系统。', att: '雨水利用量计算书\n设计图纸（雨水回用图 PW-D-307）' };
    const data93b = I93b.buildShenzhenData(st93b, D93b);
    const T93b = I93b.totals(st93b, D93b);
    const out93b = path.join(tmp93b, 'zp93b.docx');
    const stats93b = await E93b.fillTemplate(tpl93b, data93b, out93b);
    const zip93b = await Z93b.loadZipSafe(fs.readFileSync(out93b), Z93b.LIMITS.REPORT);
    const set93b = await zip93b.file('word/settings.xml').async('string');
    const revTpl93b = await (async function () {
      const Z93 = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
      const z = await Z93.loadAsync(fs.readFileSync(tpl93b));
      const sx = await z.file('word/settings.xml').async('string');
      z.file('word/settings.xml', sx.replace(/(<w:settings\b[^>]*>)/, '$1<w:trackRevisions w:val="1"/>'));
      const tplBuf = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      const res = await E93b.fillBuffer(tplBuf, data93b);
      const zout = await Z93b.loadZipSafe(res.buf, Z93b.LIMITS.REPORT);
      const so = await zout.file('word/settings.xml').async('string');
      return !srcHas(so, "trackRevisions");
    })();
    const revOk93b = !srcHas(set93b, "trackRevisions") && revTpl93b === true;
    const xml93b = await zip93b.file('word/document.xml').async('string');
    const text93b = E93b._test.segText(xml93b);
    const ps93b = srcMatch(xml93b, /<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || [];
    const goalP93b = ps93b.filter(function (p) { return E93b._test.segText(p).indexOf('9.绿色工业建筑建设目标') >= 0; })[0] || '';
    const goalSyms93b = (srcMatch(goalP93b, /w:char="F0(?:A3|FE)"/g) || []).map(function (s) { return srcHas(s, "F0FE") ? 'F0FE' : 'F0A3'; });
    const tbls93b = srcMatch(xml93b, /<w:tbl>[\s\S]*?<\/w:tbl>/g) || [];
    let scoreGrid93b = null;
    tbls93b.forEach(function (t) {
      const g = E93b._test.tableGrid(t);
      if (g.some(function (r) { return r[0] === '自评得分'; })) scoreGrid93b = g;
    });
    const fmt93b = function (n) { return String(Math.round((Number(n) || 0) * 100) / 100).replace(/\.0+$/, ''); };
    const row93b = function (label) {
      return (scoreGrid93b || []).filter(function (r) { return r[0] === label; })[0] || [];
    };
    const codes93b = ['4', '5', '6', '7', '8', '9', '10'];
    const rowSelf93b = row93b('自评得分');
    const rowDesign93b = row93b('设计阶段不参评分');
    const rowProj93b = row93b('项目情况不参评分');
    const rowConv93b = (scoreGrid93b || []).filter(function (r) { return r.indexOf('折算后得分') >= 0; })[0] || [];
    const rowTotal93b = (scoreGrid93b || []).filter(function (r) { return r.indexOf('项目总得分') >= 0; })[0] || [];
    const scoreOk93b = !!(scoreGrid93b &&
      codes93b.every(function (ch, i) {
        return rowSelf93b[1 + i] === fmt93b(T93b.chSelf[ch]) && rowDesign93b[1 + i] === fmt93b(T93b.chDesignNA[ch]) &&
          rowProj93b[1 + i] === fmt93b(T93b.chProjectNA[ch]);
      }) &&
      rowSelf93b[8] === fmt93b(T93b.earned) && rowDesign93b[8] === fmt93b(T93b.designNA) && rowProj93b[8] === fmt93b(T93b.projectNA) &&
      rowConv93b[1] === fmt93b(T93b.converted) && rowConv93b[3] === fmt93b(T93b.tech) &&
      rowTotal93b[1] === fmt93b(T93b.total) && rowTotal93b[3] === '★★');
    const projOk93b = data93b.project.name === '工业专篇回归项目' && data93b.project.targetRank === 2 &&
      data93b.project.starText === '★★' && data93b.summary.starText === '★★' &&
      Array.isArray(data93b.clauses['4.1.1'].materials) && data93b.clauses['4.1.1'].materials[0] === '规划管理部门提供的标准地块规划现状图' &&
      /^1\.项目名称：工业专篇回归项目$/.test((ps93b.filter(function (p) { return /^1\.项目名称/.test(E93b._test.segText(p).trim()); })[0] ? E93b._test.segText(ps93b.filter(function (p) { return /^1\.项目名称/.test(E93b._test.segText(p).trim()); })[0]).trim() : ''));
    const fillOk93b = !!(stats93b && stats93b.project === 2 && stats93b.scoreTable === true && stats93b.clausesFilled === 3 &&
      stats93b.proofParas === 3 && stats93b.proofsTicked === 4 &&
      goalSyms93b.length === 3 && goalSyms93b[1] === 'F0FE' && goalSyms93b[0] === 'F0A3' && goalSyms93b[2] === 'F0A3' &&
      text93b.indexOf('技术措施说明：位于规划工业园区，符合产业规划。') >= 0 &&
      text93b.indexOf('技术措施说明：围护结构热工参数满足要求。') >= 0 &&
      text93b.indexOf('技术措施说明：设置雨水收集回用系统。') >= 0 &&
      text93b.indexOf('☑规划管理部门提供的标准地块规划现状图') >= 0 &&
      text93b.indexOf('☑设计图纸（建筑施工图 J-01）') >= 0 &&
      text93b.indexOf('☑雨水利用量计算书') >= 0 &&
      text93b.indexOf('☑设计图纸（雨水回用图 PW-D-307）') >= 0 &&
      text93b.indexOf('技术措施说明：（应说明外门、外窗、幕墙气密性及开启方式）') >= 0 &&
      text93b.indexOf('3.1.1 说明工业企业的建设区位应符合国家批准的区域发展规划和产业发展规划要求。') >= 0 &&
      text93b.indexOf('（一）一般规定') >= 0);
    /* 未填写星级/得分时不应误勾选建设目标，专篇星级留空 */
    const st2_93b = I93b.emptyState();
    st2_93b.project.name = '空目标项目';
    const data2_93b = I93b.buildShenzhenData(st2_93b, D93b);
    const res2_93b = await E93b.fillBuffer(fs.readFileSync(tpl93b), data2_93b);
    const zip2_93b = await Z93b.loadZipSafe(res2_93b.buf, Z93b.LIMITS.REPORT);
    const xml2_93b = await zip2_93b.file('word/document.xml').async('string');
    const emptyOk93b = res2_93b.stats.project === 1 && res2_93b.stats.clausesFilled === 0 && (srcMatch(xml2_93b, /w:char="F0FE"/g) || []).length === 0 &&
      data2_93b.project.starText === '' && data2_93b.summary.starText === '' &&
      E93b._test.segText(xml2_93b).indexOf('1.项目名称：空目标项目') >= 0;
    report('GB/T 50878 工业绿色专篇：项目名称/星级、得分汇总表、技术措施说明与证明材料按自评估内容填充，模板固定文字保留，导出关闭修订模式',
      !!(projOk93b && scoreOk93b && fillOk93b && emptyOk93b && revOk93b),
      JSON.stringify({ projOk93b, scoreOk93b, fillOk93b, emptyOk93b, revOk93b, stats93b, goalSyms93b,
        rows: { self: rowSelf93b, design: rowDesign93b, project: rowProj93b, conv: rowConv93b, total: rowTotal93b } }));
  } catch (e93b) {
    report('GB/T 50878 工业绿色专篇模板填充回归', false, String(e93b && e93b.stack || e93b));
  } finally {
    try { fs.rmSync(tmp93b, { recursive: true, force: true }); } catch (e0) { }
  }

  /* 94. 生产入口（无 ?__test=1）不暴露任何调试/测试钩子：50378 与 50878 都检查 */
  let wp503 = null, wp508 = null;
  try {
    const debugKeyExpr94 = "Object.keys(window).filter(function(k){ return k.indexOf('__gb') === 0 || k === '__impDebug' || k === '__openUpdateInd' || k === 'GBIndApp'; })";
    wp503 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true }
    });
    await wp503.loadFile(path.join(ROOT, 'app', 'index.html'));
    await new Promise(r => setTimeout(r, 700));
    const leaked503 = await wp503.webContents.executeJavaScript(debugKeyExpr94);

    const indStd94 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9401, persist: false, defaultSession: false, standard: indStd94 });
    wp508 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-prod-508' }
    });
    await wp508.loadFile(path.join(ROOT, 'app', 'index.html'));
    await new Promise(r => setTimeout(r, 1300));
    const prod508 = await wp508.webContents.executeJavaScript(`({
      keys: ${debugKeyExpr94},
      hasGBIndApp: typeof window.GBIndApp !== 'undefined',
      hasOpenUpdateInd: typeof window.__openUpdateInd !== 'undefined',
      stdText: (document.getElementById('stdNameText') || {}).textContent || '',
      bodyText: (document.body.innerText || '').slice(0, 300),
      hasIO: !!(window.GB_IND_IO && typeof window.GB_IND_IO.parseDocxXml === 'function')
    })`, true);
    const prodOk94 = Array.isArray(leaked503) && leaked503.length === 0 &&
      prod508 && Array.isArray(prod508.keys) && prod508.keys.length === 0 &&
      prod508.hasGBIndApp === false && prod508.hasOpenUpdateInd === false &&
      /50878/.test(prod508.stdText || '') && !/规范包加载失败/.test(prod508.bodyText || '') &&
      prod508.hasIO === true;
    report('生产页面（无 ?__test=1）不暴露调试钩子：50378 与 50878 均隐藏 __gb*/__impDebug/__openUpdateInd/GBIndApp，50878 正常加载标准包',
      !!prodOk94, JSON.stringify({ leaked503, prod508 }));
  } catch (e94) {
    report('生产页面调试钩子门控（50378/50878）回归', false, String(e94 && e94.stack || e94));
  } finally {
    mocks.winContextMock = null;
    try { if (wp503 && !wp503.isDestroyed()) wp503.destroy(); } catch (e0) { }
    try { if (wp508 && !wp508.isDestroyed()) wp508.destroy(); } catch (e0) { }
  }

  /* 95. 打包关键文件断言、规范切换/同规范打开静态守卫、坏备份内容校验 */
  const tmp95 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-bak95-'));
  try {
    const BC95 = require(path.join(ROOT, 'desktop', 'build-check.js'));
    const req95 = BC95.collectRequiredAsar(ROOT);
    const fakeEntries95 = req95.map(function (p) { return '\\' + p.replace(/\//g, '\\'); });
    const missNone95 = BC95.findMissingRequiredAsar(fakeEntries95, req95);
    const missSome95 = BC95.findMissingRequiredAsar(fakeEntries95.filter(function (p) {
      return p.indexOf('gb50878-2013\\manifest.json') < 0;
    }), req95);
    const reqSet95 = new Set(req95);
    const appFiles95 = [];
    (function walkApp95(d, rel) {
      fs.readdirSync(d, { withFileTypes: true }).forEach(function (de) {
        const r = rel ? rel + '/' + de.name : de.name;
        if (de.isDirectory()) walkApp95(path.join(d, de.name), r);
        else if (de.isFile()) appFiles95.push('app/' + r);
      });
    })(path.join(ROOT, 'app'), '');
    const appCovered95 = appFiles95.length > 0 && appFiles95.every(function (p) { return reqSet95.has(p); });
    const keyCovered95 = [
      'app/styles.css', 'app/report-io.js', 'app/sz-measures.js', 'app/clause-fold.js',
      'app/migration-report.js', 'app/shared-checks.js', 'app/standards/gb50878-2013/ind-score.js',
      'app/standards/gb50878-2013/ind-state.js', 'atomic-write.js', 'extract.js',
      'template-store.js', 'zip-safe.js', 'toc-update.js'
    ].every(function (p) { return reqSet95.has(p); });
    const diskOk95 = req95.every(function (p) {
      return fs.existsSync(p.indexOf('app/') === 0 ? path.join(ROOT, p) : path.join(ROOT, 'desktop', p));
    });
    const build95 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const buildOk95 = missNone95.length === 0 && missSome95.length === 1 &&
      missSome95[0] === 'app/standards/gb50878-2013/manifest.json' && diskOk95 && appCovered95 && keyCovered95 &&
      srcHas(build95, "buildCheck.collectRequiredAsar(base)") &&
      srcHas(build95, "findMissingRequiredAsar(entries, requiredAsar)") && srcHas(build95, "app.asar 缺少关键文件");

    const main95 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const switchFn95 = (srcMatch(main95, /function switchStandardForWindow[\s\S]*?\n\}/) || [''])[0];
    const newFn95 = (srcMatch(main95, /function newStandardWindow[\s\S]*?\n\}/) || [''])[0];
    const reuseFn95 = (srcMatch(main95, /function reuseWindowForStd[\s\S]*?\n\}/) || [''])[0];
    const liveFn95 = (srcMatch(main95, /function liveWinsOfStd[\s\S]*?\n\}/) || [''])[0];
    const routeFn95 = (srcMatch(main95, /function routeOpenReport[\s\S]*?\n\}/) || [''])[0];
    const routeOk95 = srcHas(routeFn95, "findStdWindow(sid, false)") &&
      srcHas(routeFn95, "sendOpenPathToWindow(target, rd.abs)") &&
      srcHas(routeFn95, "persist: true, file: rd.abs") &&
      !srcHas(main95, "win:open-new");
    const switchOk95 = srcHas(switchFn95, "reuseWindowForStd(w, target.id)") &&
      srcHas(newFn95, "persist: !hasPersistWindow(target.id)") &&
      srcHas(switchFn95, "STANDARDS.get(APP_DIR, p.stdId)") && !srcHas(switchFn95, "manifestOf(p.stdId)") &&
      srcHas(newFn95, "STANDARDS.get(APP_DIR, p.stdId)") && !srcHas(newFn95, "manifestOf(p.stdId)") &&
      srcHas(reuseFn95, "STANDARDS.get(APP_DIR, stdId)") && srcHas(liveFn95, "WIN_POLICY.isLiveWindow(w)");
    const WP95 = require(path.join(ROOT, 'desktop', 'win-policy.js'));
    const w503_95 = { __stdId: 'gb50378-2024', __persist: true };
    const w508dead95 = { __stdId: 'gb50878-2013', __persist: true, isDestroyed: function () { return true; } };
    const w508closing95 = { __stdId: 'gb50878-2013', __persist: true, __closing: true };
    const w508temp95 = { __stdId: 'gb50878-2013', __persist: false };
    const winSeqOk95 = WP95.nextPersistOnSwitch(w503_95, 'gb50878-2013', [w503_95, w508dead95]) === true &&
      WP95.nextPersistOnSwitch(w503_95, 'gb50878-2013', [w503_95, w508dead95, w508temp95]) === true &&
      WP95.nextPersistOnSwitch(w503_95, 'gb50878-2013', [w503_95, w508closing95]) === true;

    const STAB95 = require(path.join(ROOT, 'desktop', 'stability.js'));
    const STD95 = require(path.join(ROOT, 'desktop', 'standards.js'));
    const bakDir95 = path.join(tmp95, 'bak');
    const badGbr95 = path.join(tmp95, '坏备份.gbr');
    const goodGbr95 = path.join(tmp95, '工业备份.gbr');
    fs.writeFileSync(badGbr95, '{ broken json', 'utf8');
    fs.writeFileSync(goodGbr95, JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', v: 1 }), 'utf8');
    const badRec95 = STAB95.createBackup(bakDir95, badGbr95, { perFile: 3 });
    const badRd95 = badRec95 ? STAB95.readBackup(bakDir95, badRec95.id) : null;
    const badInfo95 = badRd95 && badRd95.ok ? STD95.reportInfo(badRd95.content, path.join(ROOT, 'app')) : { ok: true };
    const goodRec95 = STAB95.createBackup(bakDir95, goodGbr95, { perFile: 3 });
    const goodRd95 = goodRec95 ? STAB95.readBackup(bakDir95, goodRec95.id) : null;
    const goodInfo95 = goodRd95 && goodRd95.ok ? STD95.reportInfo(goodRd95.content, path.join(ROOT, 'app')) : { ok: false };
    const backupOk95 = !!(badRec95 && badRd95 && badRd95.ok === true && badInfo95.ok === false &&
      /JSON|无法恢复/.test(badInfo95.error || '') &&
      goodRec95 && goodRd95 && goodRd95.ok === true && goodInfo95.ok === true && goodInfo95.stdId === 'gb50878-2013');

    report('打包关键文件断言、持久窗/同规范打开守卫、坏备份先校验后写盘底座',
      !!(buildOk95 && routeOk95 && switchOk95 && winSeqOk95 && backupOk95),
      JSON.stringify({ buildOk95, diskOk95, missSome95, routeOk95, switchOk95, winSeqOk95, backupOk95,
        badInfo95: badInfo95 && badInfo95.error, goodStdId: goodInfo95 && goodInfo95.stdId }));
  } catch (e95) {
    report('打包断言与规范切换/备份校验回归', false, String(e95 && e95.stack || e95));
  } finally {
    try { fs.rmSync(tmp95, { recursive: true, force: true }); } catch (e0) { }
  }

  /* 90. 工业旧项目迁移轻提示 + 两套规范共用基础检查规则一致性 */
  let wMigr90 = null;
  try {
    const indStd90 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9090, persist: false, defaultSession: true, standard: indStd90 });
    const oldInd90 = JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', v: 1, project: { name: '旧工业迁移测试', level: '★★★' }, c: {} });
    const normalInd90 = JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', v: 1, state: { project: { name: '正常工业项目', level: '二星级' }, basic: { ev: {}, att: {} }, c: {} } });
    let openSeq90 = 0;
    try { ipcMain.removeHandler('open-project'); } catch (e0) { }
    ipcMain.handle('open-project', async () => {
      openSeq90++;
      return openSeq90 === 1
        ? { ok: true, path: 'C:/tmp/旧工业项目.gbr', content: oldInd90 }
        : { ok: true, path: 'C:/tmp/正常工业项目.gbr', content: normalInd90 };
    });
    wMigr90 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-90-ind' }
    });
    await wMigr90.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1200));
    const execMigr90 = (code) => wMigr90.webContents.executeJavaScript(code, true);
    const rMigr90 = await execMigr90(`(async function(){
      var out = {};
      var btn = document.getElementById('btnOpen');
      if (btn) btn.click();
      await new Promise(function(r){ setTimeout(r, 350); });
      var t1 = document.getElementById('toast');
      out.oldToast = t1 ? t1.textContent : '';
      out.oldCls = t1 ? t1.className : '';
      var d1 = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
      out.levelAfter = d1 && d1.state && d1.state.project ? d1.state.project.level : '';
      if (btn) btn.click();
      await new Promise(function(r){ setTimeout(r, 350); });
      var t2 = document.getElementById('toast');
      out.normalToast = t2 ? t2.textContent : '';
      out.normalCls = t2 ? t2.className : '';

      var orig = window.GBSharedChecks && window.GBSharedChecks.baseIssues;
      var calls = 0;
      if (orig) window.GBSharedChecks.baseIssues = function(info){ calls++; return orig.call(window.GBSharedChecks, info); };
      var d2 = window.GBIndApp.getDocs()[window.GBIndApp.getActive()];
      d2.state.project.name = ''; d2.state.project.builder = ''; d2.state.project.sceneImg = '';
      var ck = window.GBIndApp.checkIssues();
      if (orig) window.GBSharedChecks.baseIssues = orig;
      out.sharedCalls = calls;
      out.errorHasName = ck.errors.some(function(x){ return /项目名称未填写/.test(x); });
      out.warnHasBuilder = ck.warns.some(function(x){ return /建设单位名称未填写/.test(x); });
      out.warnHasScene = ck.warns.some(function(x){ return /尚未上传项目效果图/.test(x); });
      var direct = window.GBSharedChecks.baseIssues({ projectName:'', builder:'', requireBuilder:true, checkSceneImage:true, hasSceneImage:false });
      out.directCodes = direct.map(function(x){ return x.code + ':' + x.level; });
      return out;
    })()`);
    const ok90 = !!(rMigr90 && /旧项目已按新版规则迁移/.test(rMigr90.oldToast) &&
      /顶层存档结构/.test(rMigr90.oldToast) && /★/.test(rMigr90.oldToast) && /三星级/.test(rMigr90.oldToast) &&
      /项目自评等级“★★★”已统一为“三星级”/.test(rMigr90.oldToast) && !/建设目标星级|目标星级/.test(rMigr90.oldToast) &&
      /toast-info/.test(rMigr90.oldCls) && rMigr90.levelAfter === '三星级' &&
      !/迁移/.test(rMigr90.normalToast) && !/toast-info/.test(rMigr90.normalCls) &&
      rMigr90.sharedCalls > 0 && rMigr90.errorHasName && rMigr90.warnHasBuilder && rMigr90.warnHasScene &&
      JSON.stringify(rMigr90.directCodes) === JSON.stringify(['name:error','builder:warn','sceneImg:warn']));
    report('工业旧项目打开迁移轻提示只提示实际迁移；工业体检接入共用基础检查且与 50378 同口径', ok90, JSON.stringify(rMigr90));
  } catch (e90) {
    report('工业旧项目迁移/共用基础检查回归', false, String(e90 && e90.stack || e90));
  } finally {
    try { ipcMain.removeHandler('open-project'); } catch (e1) { }
    try { if (wMigr90 && !wMigr90.isDestroyed()) wMigr90.destroy(); } catch (e2) { }
    mocks.winContextMock = null;
  }

  /* 91. 50878 启动更新提示：发现新版自动弹窗，立即更新走工业更新面板并开始下载 */
  let wUpd91 = null;
  try {
    for (const ch of ['update:info', 'update:check', 'update:download', 'update:apply']) { try { ipcMain.removeHandler(ch); } catch (e0) { } }
    let dl91 = [];
    const indStd91 = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9501, persist: false, defaultSession: true, appVersion: '9.9.9', standard: indStd91 });
    const found91 = { hasUpdate: true, version: '1.2.2', notes: '工业更新说明', size: 150828704, sha256: 'a'.repeat(64), sig: 'sig-mock', url: 'https://github.com/x/a.zip', assetName: 'green-building-report-1.2.2-win32-x64.zip' };
    ipcMain.handle('update:info', async () => ({ ok: true, version: '1.2.1', packaged: true, cfg: { mode: 'github', owner: 'nqw1995', repo: 'green-building-report' } }));
    ipcMain.handle('update:check', async () => ({ ok: true, current: '1.2.1', info: found91 }));
    ipcMain.handle('update:download', async (_e, info) => { dl91.push(info && info.version); return { ok: false, error: 'mock stop' }; });
    ipcMain.handle('update:apply', async () => ({ ok: false, error: 'mock stop' }));
    wUpd91 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-91-indupdprompt' }
    });
    await wUpd91.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1900));
    const ex91 = code => wUpd91.webContents.executeJavaScript(code, true);
    const shown91 = await ex91(`(function(){
      var p=document.getElementById('updPrompt'), g=document.getElementById('updPromptGo'), l=document.getElementById('updPromptLater');
      return { hidden: p && p.hidden, title: (document.getElementById('updPromptTitle')||{}).textContent||'',
        cur: (document.getElementById('updPromptCur')||{}).textContent||'',
        notes: (document.getElementById('updPromptNotes')||{}).textContent||'',
        later: (l&&l.textContent)||'', go: (g&&g.textContent)||'',
        active: (document.activeElement&&document.activeElement.id)||'',
        seenKey: window.GBUpdatePrompt.SEEN_KEY || '',
        btn: (document.getElementById('btnUpdate')||{}).textContent||'',
        updHidden: document.getElementById('upd').hidden };
    })()`);
    const keys91 = await ex91(`(function(){
      var ev=new KeyboardEvent('keydown',{key:'f',ctrlKey:true,bubbles:true,cancelable:true});
      document.dispatchEvent(ev);
      return { prevented: ev.defaultPrevented, srchHidden: document.getElementById('srch').hidden };
    })()`);
    await ex91(`document.getElementById('updPromptGo').click(); true`);
    await new Promise(r => setTimeout(r, 240));
    const go91 = await ex91(`({ promptHidden: document.getElementById('updPrompt').hidden, updHidden: document.getElementById('upd').hidden,
      status: (document.getElementById('updStatus')||{}).textContent||'',
      cur: (document.getElementById('updCur')||{}).textContent||'',
      goHidden: document.getElementById('updGoBtn').hidden, goDisabled: document.getElementById('updGoBtn').disabled })`);
    /* 工业/国标“忽略此版本”按规范隔离：国标已忽略同一版本不压制工业提示，工业忽略也不改写国标记录 */
    await ex91(`(function(){ var u=document.getElementById('upd'); if(u) u.hidden=true;
      localStorage.setItem('gbrpt_update_prompted_v1__gb50378-2024','9.9.9');
      localStorage.removeItem(window.GBUpdatePrompt.SEEN_KEY); return true; })()`);
    const cross91 = await ex91(`(function(){
      var ret=window.GBUpdatePrompt.show({version:'1.2.3',notes:'跨规范隔离',size:1},'1.2.1',function(){});
      return { ret:ret, hidden:document.getElementById('updPrompt').hidden,
        title:(document.getElementById('updPromptTitle')||{}).textContent||'',
        notes:(document.getElementById('updPromptNotes')||{}).textContent||'',
        key:window.GBUpdatePrompt.SEEN_KEY||'' };
    })()`);
    await ex91(`document.getElementById('updPromptIgnore').click(); true`);
    const crossIgnored91 = await ex91(`({
      hidden: document.getElementById('updPrompt').hidden,
      seen50878: localStorage.getItem(window.GBUpdatePrompt.SEEN_KEY)||'',
      seen50378: localStorage.getItem('gbrpt_update_prompted_v1__gb50378-2024')||''
    })`);
    /* 工业窗口离线/更新信息读取失败时也靠窗口上下文本地版本号显示官方版标识 */
    ipcMain.removeHandler('update:info');
    ipcMain.handle('update:info', async () => { throw new Error('mock offline'); });
    await wUpd91.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const offlineBadge91 = await ex91(`(function(){
      var b=document.getElementById('verBadge');
      return { hidden:!!(b&&b.hidden), text:(b&&b.textContent)||'', title:(b&&b.title)||'' };
    })()`).catch(e => ({ err: String(e && e.message || e) }));
    const ok91 = !!shown91 && shown91.hidden === false &&
      shown91.title === '发现新版本 v1.2.2' && shown91.cur === '当前版本 v1.2.1' &&
      /工业更新说明/.test(shown91.notes) && shown91.later === '稍后' && shown91.go === '立即更新' &&
      shown91.active === 'updPromptLater' && /__gb50878-2013$/.test(shown91.seenKey || '') &&
      keys91.prevented && keys91.srchHidden === true &&
      /有新版本/.test(shown91.btn) && shown91.updHidden === true &&
      go91.promptHidden === true && go91.updHidden === false &&
      go91.cur === '当前版本 v1.2.1' && /下载失败：mock stop/.test(go91.status) &&
      dl91.length === 1 && dl91[0] === '1.2.2' && go91.goHidden === false && go91.goDisabled === false &&
      cross91.ret === true && cross91.hidden === false && cross91.title === '发现新版本 v1.2.3' &&
      cross91.notes === '跨规范隔离' && /__gb50878-2013$/.test(cross91.key || '') &&
      crossIgnored91.hidden === true && crossIgnored91.seen50878 === '1.2.3' && crossIgnored91.seen50378 === '9.9.9' &&
      offlineBadge91 && offlineBadge91.hidden === false && offlineBadge91.text === '官方版 v9.9.9' && /非官方/.test(offlineBadge91.title || '');
    report('50878 启动更新提示：发现新版自动弹窗，默认焦点稍后且弹窗时拦截 Ctrl+F，立即更新复用工业更新面板并开始下载；忽略记录按规范隔离；离线仍显示官方版标识',
      ok91, JSON.stringify({ ok91, shown91, keys91, go91, dl91, cross91, crossIgnored91, offlineBadge91 }));
  } catch (e91) { report('50878 启动更新提示回归', false, String(e91 && e91.stack || e91)); }
  finally {
    try { if (wUpd91 && !wUpd91.isDestroyed()) wUpd91.destroy(); } catch (e1) { }
    for (const ch of ['update:info', 'update:check', 'update:download', 'update:apply']) { try { ipcMain.removeHandler(ch); } catch (e2) { } }
    mocks.winContextMock = null;
  }

  /* 92b. 同窗重复打开外部已修改的报告：主进程保留原校验基线，只有真正采用磁盘正文（file:adopt）后才刷新 */
  try {
    const mainLockSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const lockStart = mainLockSrc.indexOf('const openFileLocks = new Map();');
    const lockEnd = mainLockSrc.indexOf('/* ===== 窗口清单', lockStart);
    const lockChunk = lockStart >= 0 && lockEnd > lockStart ? mainLockSrc.slice(lockStart, lockEnd) : '';
    const lockApi = lockChunk ? new Function('fs', 'path', 'normPathKey', 'assertLocalPath',
      lockChunk + '\nreturn { claimOpenFile: claimOpenFile, openFileLocks: openFileLocks, windowFileLocks: windowFileLocks };'
    )(fs, path, (p) => {
      let s = path.resolve(String(p || ''));
      if (process.platform === 'win32') s = s.toLowerCase();
      return s;
    }, (p) => path.resolve(String(p || ''))) : null;
    let lockOk = false, lockDetail = {};
    if (lockApi) {
      const lockDir = fs.mkdtempSync(path.join(PROFILE, 'stale-lock-'));
      const lockFile = path.join(lockDir, '外部修改.gbr');
      fs.writeFileSync(lockFile, '{"app":"gbrpt","v":1,"project":{"name":"旧版"}}');
      const stA = fs.statSync(lockFile);
      const key = process.platform === 'win32' ? path.resolve(lockFile).toLowerCase() : path.resolve(lockFile);
      const c1 = lockApi.claimOpenFile(1, lockFile, { stamp: { mtimeMs: stA.mtimeMs, size: stA.size } });
      const baseA = lockApi.openFileLocks.get(key) || {};
      fs.writeFileSync(lockFile, '{"app":"gbrpt","v":1,"project":{"name":"外部新版"},"extra":"外部改动"}');
      const future = new Date(Date.now() + 5000);
      fs.utimesSync(lockFile, future, future);
      const stB = fs.statSync(lockFile);
      const c2 = lockApi.claimOpenFile(1, lockFile, { stamp: { mtimeMs: stB.mtimeMs, size: stB.size } });
      const afterDup = lockApi.openFileLocks.get(key) || {};
      const preserved = !!(c1.ok && c2.ok && afterDup.mtimeMs === baseA.mtimeMs && afterDup.size === baseA.size &&
        afterDup.mtimeMs !== stB.mtimeMs && afterDup.size !== stB.size);
      const c3 = lockApi.claimOpenFile(1, lockFile, { refresh: true, expected: { mtimeMs: baseA.mtimeMs, size: baseA.size } });
      const afterReject = lockApi.openFileLocks.get(key) || {};
      const rejected = !!(c3 && c3.ok === false && c3.stale === true && afterReject.mtimeMs === baseA.mtimeMs && afterReject.size === baseA.size);
      const c4 = lockApi.claimOpenFile(1, lockFile, { refresh: true, expected: { mtimeMs: stB.mtimeMs, size: stB.size } });
      const afterAdopt = lockApi.openFileLocks.get(key) || {};
      const adopted = !!(c4 && c4.ok && afterAdopt.mtimeMs === stB.mtimeMs && afterAdopt.size === stB.size);
      const c5 = lockApi.claimOpenFile(2, lockFile, {});
      const conflict = !!(c5 && c5.conflict === true);
      const hasAdoptIpc = mainLockSrc.includes("ipcMain.handle('file:adopt'") &&
        mainLockSrc.includes('claimOpenFile(e.sender.id, abs, { refresh: true, expected: expected })');
      const stampCalls = (mainLockSrc.match(/claimOpenFile\(e\.sender\.id,\s*abs,\s*\{\s*stamp:/g) || []).length;
      const hasStamps = stampCalls >= 2 && mainLockSrc.includes('mtimeMs: rt.mtimeMs, size: rt.size') &&
        mainLockSrc.includes('return { abs, text, info, mtimeMs: st.mtimeMs, size: st.size }');
      lockOk = !!(preserved && rejected && adopted && conflict && hasAdoptIpc && hasStamps);
      lockDetail = { c1, c2, c3, c4, c5, baseA, stB, preserved, rejected, adopted, conflict, hasAdoptIpc, stampCalls, hasStamps };
      try { fs.rmSync(lockDir, { recursive: true, force: true }); } catch (eL) { }
    }
    report('同窗重复打开外部已修改报告：保留原校验基线，未采用新正文不能刷新；file:adopt 校验快照后才刷新基线',
      lockOk, JSON.stringify(lockDetail));
  } catch (eLockTest) {
    report('同窗重复打开外部已修改报告：文件锁基线回归', false, String(eLockTest && eLockTest.stack || eLockTest));
  }

  /* 92c. GB/T 50378 保存冲突闭环：同窗重开外部已改报告后保存提示冲突，可选重新载入磁盘版本（并刷新基线）或另存为 */
  let wStale503 = null;
  try {
    mocks.winContextMock = null;
    const gbrPath503s = 'C:/tmp/同窗重开覆盖50378.gbr';
    const gbrA503s = JSON.stringify({ app: 'gbrpt', v: 1, project: { name: '旧内容50378', type: '住宅建筑' }, c: { '4.1.1': { v: 'y' } }, tech: {}, tx: {}, scene: {}, view: { hash: '#/', scroll: 0 } });
    const gbrB503s = JSON.stringify({ app: 'gbrpt', v: 1, project: { name: '外部新版50378', type: '住宅建筑' }, c: { '4.1.1': { v: 'n' } }, tech: {}, tx: {}, scene: {}, view: { hash: '#/', scroll: 0 } });
    const stampB503s = { mtimeMs: 1767268800000, size: Buffer.byteLength(gbrB503s, 'utf8') };
    const saveCalls503s = [], adoptCalls503s = [];
    let saveMode503s = 'stale';
    mocks.saveProjectMock = function (payload) {
      saveCalls503s.push({ path: payload && payload.path, content: payload && payload.content });
      if (saveMode503s === 'stale') return { ok: false, stale: true, path: gbrPath503s, error: '文件已被其他程序或窗口修改，为避免覆盖他人改动已取消保存；请重新载入磁盘版本，或使用“另存为”保存到新文件名' };
      if (saveMode503s === 'cancel') return { ok: false, canceled: true };
      return { ok: true, path: (payload && payload.path) || gbrPath503s };
    };
    mocks.adoptOpenFileMock = function (payload) { adoptCalls503s.push(payload || {}); return { ok: true }; };
    try { ipcMain.removeHandler('file:read'); } catch (e0) { }
    ipcMain.handle('file:read', async (_e, fp) => ({ ok: true, path: fp, name: '同窗重开覆盖50378.gbr', content: gbrB503s, mtimeMs: stampB503s.mtimeMs, size: stampB503s.size }));
    wStale503 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-stale-50378' }
    });
    await wStale503.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const ex503s = (code) => wStale503.webContents.executeJavaScript(code, true);
    const init503s = await ex503s(`(function(){
      window.__gbTest.openInto(${JSON.stringify(gbrA503s)}, ${JSON.stringify(gbrPath503s)}, '同窗重开覆盖50378.gbr');
      return { v: window.__gbSt('4.1.1').v, docs: window.__gbTest.docList() };
    })()`);
    const dup503s = await ex503s(`(function(){
      window.__gbTest.openInto(${JSON.stringify(gbrB503s)}, ${JSON.stringify(gbrPath503s)}, '同窗重开覆盖50378.gbr');
      return { v: window.__gbSt('4.1.1').v, n: window.__gbTest.docList().length,
        toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    await ex503s(`window.__gbTest.docSave(false); true`);
    await new Promise(r => setTimeout(r, 300));
    const dlg503s = await ex503s(`(function(){
      var d = document.getElementById('staleDlg');
      return { hidden: d.hidden, title: (document.getElementById('staleTitle') || {}).textContent || '',
        sum: (document.getElementById('staleSum') || {}).textContent || '',
        msg: (document.getElementById('staleMsg') || {}).textContent || '',
        reload: (document.getElementById('staleReload') || {}).textContent || '',
        saveAs: (document.getElementById('staleSaveAs') || {}).textContent || '' };
    })()`);
    await ex503s(`document.getElementById('staleReload').click(); true`);
    await new Promise(r => setTimeout(r, 450));
    const reload503s = await ex503s(`(function(){
      var docs = window.__gbTest.docList(), a = docs[0] || {};
      return { v: window.__gbSt('4.1.1').v, n: docs.length, dirty: a.dirty, file: a.file || '',
        dlgHidden: document.getElementById('staleDlg').hidden,
        toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    saveMode503s = 'ok';
    await ex503s(`window.__gbTest.docSave(false); true`);
    await new Promise(r => setTimeout(r, 300));
    const saved503s = saveCalls503s[saveCalls503s.length - 1] || {};
    await new Promise(r => setTimeout(r, 800));
    saveMode503s = 'stale';
    await ex503s(`window.__gbTest.docSave(false); true`);
    await new Promise(r => setTimeout(r, 250));
    const dlgAgain503s = await ex503s(`!document.getElementById('staleDlg').hidden`);
    saveMode503s = 'cancel';
    await ex503s(`document.getElementById('staleSaveAs').click(); true`);
    await new Promise(r => setTimeout(r, 250));
    const saveAsCall503s = saveCalls503s[saveCalls503s.length - 1] || {};
    const saveAsClosed503s = await ex503s(`document.getElementById('staleDlg').hidden`);
    const ok503s = !!(init503s && init503s.v === 'y' && init503s.docs.length === 1 &&
      dup503s && dup503s.v === 'y' && dup503s.n === 1 && /已经打开了/.test(dup503s.toast || '') &&
      dlg503s && dlg503s.hidden === false && dlg503s.title === '文件已被其他程序修改' &&
      /同窗重开覆盖50378\.gbr/.test(dlg503s.sum || '') && /重新载入/.test(dlg503s.reload || '') && /另存为/.test(dlg503s.saveAs || '') &&
      reload503s && reload503s.v === 'n' && reload503s.n === 1 && reload503s.dirty === false &&
      reload503s.dlgHidden === true && /已重新载入磁盘版本/.test(reload503s.toast || '') &&
      adoptCalls503s.length === 1 && adoptCalls503s[0].path === gbrPath503s &&
      adoptCalls503s[0].mtimeMs === stampB503s.mtimeMs && adoptCalls503s[0].size === stampB503s.size &&
      /"外部新版50378"/.test(String(saved503s.content || '')) && saved503s.path === gbrPath503s &&
      dlgAgain503s === true && saveAsCall503s.path === null && saveAsClosed503s === true);
    report('GB/T 50378 保存冲突弹层：同窗重开外部已改报告后保存触发冲突；重新载入磁盘版本并 adopt 基线后可再保存；另存为走新文件路径',
      ok503s, JSON.stringify({ init503s, dup503s, dlg503s, reload503s, adoptCalls503s, savedPath: saved503s.path, dlgAgain503s, saveAsCallPath: saveAsCall503s.path, saveAsClosed503s }));
  } catch (e503s) {
    report('GB/T 50378 保存冲突弹层回归', false, String(e503s && e503s.stack || e503s));
  } finally {
    mocks.saveProjectMock = null;
    mocks.adoptOpenFileMock = null;
    try { ipcMain.removeHandler('file:read'); } catch (e1) { }
    try { if (wStale503 && !wStale503.isDestroyed()) wStale503.destroy(); } catch (e2) { }
    mocks.winContextMock = null;
  }

  /* 92d. GB/T 50878 保存冲突闭环：同窗重开外部已改报告后保存提示冲突，可选重新载入磁盘版本（并刷新基线）或另存为 */
  let wStale508 = null;
  try {
    const indStdStale = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    mocks.winContextMock = () => ({ stdId: 'gb50878-2013', wid: 9502, persist: true, defaultSession: true, standard: indStdStale });
    const gbrPath508s = 'C:/tmp/同窗重开覆盖50878.gbr';
    const gbrA508s = JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', v: 1, state: { project: { name: '旧内容50878', level: '二星级' }, basic: { ev: {}, att: {} }, c: {} } });
    const gbrB508s = JSON.stringify({ app: 'gbrpt', stdId: 'gb50878-2013', v: 1, state: { project: { name: '外部新版50878', level: '二星级' }, basic: { ev: {}, att: {} }, c: {} } });
    const stampB508s = { mtimeMs: 1767268800000, size: Buffer.byteLength(gbrB508s, 'utf8') };
    let openSeq508s = 0;
    const saveCalls508s = [], adoptCalls508s = [];
    let saveMode508s = 'stale';
    try { ipcMain.removeHandler('open-project'); } catch (e0) { }
    ipcMain.handle('open-project', async () => {
      const first = openSeq508s++ === 0;
      return { ok: true, path: gbrPath508s, content: first ? gbrA508s : gbrB508s, mtimeMs: first ? 111 : stampB508s.mtimeMs, size: first ? 111 : stampB508s.size };
    });
    try { ipcMain.removeHandler('file:read'); } catch (e0b) { }
    ipcMain.handle('file:read', async (_e, fp) => ({ ok: true, path: fp, name: '同窗重开覆盖50878.gbr', content: gbrB508s, mtimeMs: stampB508s.mtimeMs, size: stampB508s.size }));
    mocks.saveProjectMock = function (payload) {
      saveCalls508s.push({ path: payload && payload.path, content: payload && payload.content });
      if (saveMode508s === 'stale') return { ok: false, stale: true, path: gbrPath508s, error: '文件已被其他程序或窗口修改，为避免覆盖他人改动已取消保存；请重新载入磁盘版本，或使用“另存为”保存到新文件名' };
      if (saveMode508s === 'cancel') return { ok: false, canceled: true };
      return { ok: true, path: (payload && payload.path) || gbrPath508s };
    };
    mocks.adoptOpenFileMock = function (payload) { adoptCalls508s.push(payload || {}); return { ok: true }; };
    wStale508 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-stale-50878' }
    });
    await wStale508.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1100));
    const ex508s = (code) => wStale508.webContents.executeJavaScript(code, true);
    await ex508s(`document.getElementById('btnOpen').click(); true`);
    await new Promise(r => setTimeout(r, 400));
    const first508s = await ex508s(`(function(){ var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()]; return { name:(d.state.project||{}).name||'', n:window.GBIndApp.getDocs().length }; })()`);
    await ex508s(`document.getElementById('btnOpen').click(); true`);
    await new Promise(r => setTimeout(r, 350));
    const dup508s = await ex508s(`(function(){ var d=window.GBIndApp.getDocs()[window.GBIndApp.getActive()]; return { name:(d.state.project||{}).name||'', n:window.GBIndApp.getDocs().length, toast:(document.getElementById('toast')||{}).textContent||'' }; })()`);
    await ex508s(`document.getElementById('btnSave').click(); true`);
    await new Promise(r => setTimeout(r, 300));
    const dlg508s = await ex508s(`(function(){
      var d = document.getElementById('staleDlg');
      return { hidden: d.hidden, title: (document.getElementById('staleTitle') || {}).textContent || '',
        sum: (document.getElementById('staleSum') || {}).textContent || '',
        reload: (document.getElementById('staleReload') || {}).textContent || '',
        saveAs: (document.getElementById('staleSaveAs') || {}).textContent || '' };
    })()`);
    await ex508s(`document.getElementById('staleReload').click(); true`);
    await new Promise(r => setTimeout(r, 450));
    const reload508s = await ex508s(`(function(){
      var docs = window.GBIndApp.getDocs(), d = docs[window.GBIndApp.getActive()] || {};
      return { name:(d.state && d.state.project && d.state.project.name) || '', n: docs.length, dirty: !!d.dirty,
        dlgHidden: document.getElementById('staleDlg').hidden,
        toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    saveMode508s = 'ok';
    await ex508s(`document.getElementById('btnSave').click(); true`);
    await new Promise(r => setTimeout(r, 300));
    const saved508s = saveCalls508s[saveCalls508s.length - 1] || {};
    await new Promise(r => setTimeout(r, 300));
    saveMode508s = 'stale';
    await ex508s(`document.getElementById('btnSave').click(); true`);
    await new Promise(r => setTimeout(r, 250));
    const dlgAgain508s = await ex508s(`!document.getElementById('staleDlg').hidden`);
    saveMode508s = 'cancel';
    await ex508s(`document.getElementById('staleSaveAs').click(); true`);
    await new Promise(r => setTimeout(r, 250));
    const saveAsCall508s = saveCalls508s[saveCalls508s.length - 1] || {};
    const saveAsClosed508s = await ex508s(`document.getElementById('staleDlg').hidden`);
    const ok508s = !!(first508s && first508s.name === '旧内容50878' && first508s.n === 1 &&
      dup508s && dup508s.name === '旧内容50878' && dup508s.n === 1 && /已经打开了/.test(dup508s.toast || '') &&
      dlg508s && dlg508s.hidden === false && dlg508s.title === '文件已被其他程序修改' &&
      /同窗重开覆盖50878\.gbr/.test(dlg508s.sum || '') && /重新载入/.test(dlg508s.reload || '') && /另存为/.test(dlg508s.saveAs || '') &&
      reload508s && reload508s.name === '外部新版50878' && reload508s.n === 1 && reload508s.dirty === false &&
      reload508s.dlgHidden === true && /已重新载入磁盘版本/.test(reload508s.toast || '') &&
      adoptCalls508s.length === 1 && adoptCalls508s[0].path === gbrPath508s &&
      adoptCalls508s[0].mtimeMs === stampB508s.mtimeMs && adoptCalls508s[0].size === stampB508s.size &&
      /"外部新版50878"/.test(String(saved508s.content || '')) && saved508s.path === gbrPath508s &&
      dlgAgain508s === true && saveAsCall508s.path === null && saveAsClosed508s === true);
    report('GB/T 50878 保存冲突弹层：同窗重开外部已改报告后保存触发冲突；重新载入磁盘版本并 adopt 基线后可再保存；另存为走新文件路径',
      ok508s, JSON.stringify({ first508s, dup508s, dlg508s, reload508s, adoptCalls508s, savedPath: saved508s.path, dlgAgain508s, saveAsCallPath: saveAsCall508s.path, saveAsClosed508s }));
  } catch (e508s) {
    report('GB/T 50878 保存冲突弹层回归', false, String(e508s && e508s.stack || e508s));
  } finally {
    mocks.saveProjectMock = null;
    mocks.adoptOpenFileMock = null;
    try { ipcMain.removeHandler('open-project'); } catch (e1) { }
    try { ipcMain.removeHandler('file:read'); } catch (e2) { }
    try { if (wStale508 && !wStale508.isDestroyed()) wStale508.destroy(); } catch (e3) { }
    mocks.winContextMock = null;
  }

  /* 92e. 另存为写盘失败锁回滚：写盘前不得提前释放原文件 A，临时占位 B 失败后撤销；
     成功后释放 A 并锁定 B；失败后外部修改 A 仍能按原基线检出冲突 */
  try {
    const mainLockSrc2 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const lockStart2 = mainLockSrc2.indexOf('const openFileLocks = new Map();');
    const lockEnd2 = mainLockSrc2.indexOf('/* ===== 窗口清单', lockStart2);
    const lockChunk2 = lockStart2 >= 0 && lockEnd2 > lockStart2 ? mainLockSrc2.slice(lockStart2, lockEnd2) : '';
    const lockApi2 = lockChunk2 ? new Function('fs', 'path', 'normPathKey', 'assertLocalPath',
      lockChunk2 + '\nreturn { claimOpenFile: claimOpenFile, stageWindowSaveLocks: stageWindowSaveLocks, openFileLocks: openFileLocks, windowFileLocks: windowFileLocks, releaseWindowLocks: releaseWindowLocks };'
    )(fs, path, (p) => {
      let s = path.resolve(String(p || ''));
      if (process.platform === 'win32') s = s.toLowerCase();
      return s;
    }, (p) => path.resolve(String(p || ''))) : null;
    let txOk = false, txDetail = {};
    if (lockApi2) {
      const txDir = fs.mkdtempSync(path.join(PROFILE, 'save-lock-tx-'));
      try {
        const keyOf = p => process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
        const A = path.join(txDir, 'A.gbr');
        const B = path.join(txDir, 'B.gbr');
        fs.writeFileSync(A, 'A-original');
        fs.writeFileSync(B, 'B-original');
        const stA = fs.statSync(A);
        const cA = lockApi2.claimOpenFile(1, A, { stamp: { mtimeMs: stA.mtimeMs, size: stA.size } });
        const baseA = Object.assign({}, lockApi2.openFileLocks.get(keyOf(A)) || {});
        const tx1 = lockApi2.stageWindowSaveLocks(1, [], B);
        const stagedA = lockApi2.openFileLocks.get(keyOf(A)) || {};
        const stagedB = lockApi2.openFileLocks.get(keyOf(B)) || {};
        const duringAConflict = lockApi2.claimOpenFile(2, A, {});
        const duringBConflict = lockApi2.claimOpenFile(2, B, {});
        tx1.rollback();
        const afterFailA = lockApi2.openFileLocks.get(keyOf(A)) || {};
        const afterFailB = lockApi2.openFileLocks.get(keyOf(B)) || null;
        const winSetAfterFail = Array.from(lockApi2.windowFileLocks.get(1) || []);
        const afterFailAConflict = lockApi2.claimOpenFile(2, A, {});
        const afterFailBOpen = lockApi2.claimOpenFile(2, B, {});
        lockApi2.releaseWindowLocks(2);
        fs.writeFileSync(A, 'A-external-changed-longer');
        const futureTx = new Date(Date.now() + 5000);
        fs.utimesSync(A, futureTx, futureTx);
        const staleTry = lockApi2.claimOpenFile(1, A, { refresh: true, expected: { mtimeMs: baseA.mtimeMs, size: baseA.size } });
        const baselineKept = afterFailA.mtimeMs === baseA.mtimeMs && afterFailA.size === baseA.size &&
          baseA.mtimeMs === stA.mtimeMs && baseA.size === stA.size &&
          staleTry && staleTry.ok === false && staleTry.stale === true;

        lockApi2.releaseWindowLocks(1);
        const A2 = path.join(txDir, 'A2.gbr');
        const B2 = path.join(txDir, 'B2.gbr');
        fs.writeFileSync(A2, 'A2-old');
        const stA2 = fs.statSync(A2);
        const cA2 = lockApi2.claimOpenFile(1, A2, { stamp: { mtimeMs: stA2.mtimeMs, size: stA2.size } });
        const tx2 = lockApi2.stageWindowSaveLocks(1, [], B2);
        fs.writeFileSync(B2, 'B2-new-content');
        const stB2 = fs.statSync(B2);
        tx2.commit(stB2);
        const afterOkA = lockApi2.openFileLocks.get(keyOf(A2)) || null;
        const afterOkB = lockApi2.openFileLocks.get(keyOf(B2)) || {};
        const winSetOk = Array.from(lockApi2.windowFileLocks.get(1) || []).map(k => path.basename(k));
        const openA2By2 = lockApi2.claimOpenFile(2, A2, {});
        const lockB2By2 = lockApi2.claimOpenFile(2, B2, {});
        lockApi2.releaseWindowLocks(1);
        lockApi2.releaseWindowLocks(2);

        const A3 = path.join(txDir, 'A3.gbr');
        fs.writeFileSync(A3, 'A3-base');
        const stA3 = fs.statSync(A3);
        const cA3 = lockApi2.claimOpenFile(1, A3, { stamp: { mtimeMs: stA3.mtimeMs, size: stA3.size } });
        const baseA3 = Object.assign({}, lockApi2.openFileLocks.get(keyOf(A3)) || {});
        const tx3 = lockApi2.stageWindowSaveLocks(1, [], A3);
        tx3.rollback();
        const afterFailA3 = lockApi2.openFileLocks.get(keyOf(A3)) || {};
        const normalFailKept = afterFailA3.wid === 1 && afterFailA3.mtimeMs === baseA3.mtimeMs && afterFailA3.size === baseA3.size;

        const saveHandlerStart = mainLockSrc2.indexOf("ipcMain.handle('save-project'");
        const saveHandlerEnd = mainLockSrc2.indexOf("ipcMain.handle('file:release'", saveHandlerStart);
        const saveHandlerSrc = saveHandlerStart >= 0 && saveHandlerEnd > saveHandlerStart ? mainLockSrc2.slice(saveHandlerStart, saveHandlerEnd) : '';
        const wireOk = /const stage = stageWindowSaveLocks\(wid, openPaths, target\);/.test(saveHandlerSrc) &&
          /stage\.rollback\(\)/.test(saveHandlerSrc) && /stage\.commit\(stAfter\)/.test(saveHandlerSrc) &&
          !/syncWindowFiles\(wid, openPaths, target\)/.test(saveHandlerSrc);

        txOk = !!(cA.ok && baseA.wid === 1 && baseA.mtimeMs === stA.mtimeMs && baseA.size === stA.size &&
          tx1 && tx1.ok && stagedA.wid === 1 && stagedA.mtimeMs === baseA.mtimeMs && stagedA.size === baseA.size &&
          stagedB.wid === 1 && duringAConflict.conflict === true && duringBConflict.conflict === true &&
          !afterFailB && afterFailA.wid === 1 && afterFailA.mtimeMs === baseA.mtimeMs && afterFailA.size === baseA.size &&
          winSetAfterFail.length === 1 && winSetAfterFail[0] === keyOf(A) &&
          afterFailAConflict.conflict === true && afterFailBOpen.ok === true && baselineKept &&
          cA2.ok && tx2 && tx2.ok && !afterOkA && afterOkB.wid === 1 &&
          afterOkB.mtimeMs === stB2.mtimeMs && afterOkB.size === stB2.size &&
          winSetOk.length === 1 && String(winSetOk[0]).toLowerCase() === 'b2.gbr' &&
          openA2By2.ok === true && lockB2By2.conflict === true &&
          cA3.ok && tx3 && tx3.ok && normalFailKept && wireOk);
        txDetail = { cA, baseA, stagedA, stagedB, duringAConflict, duringBConflict, afterFailA, afterFailB, afterFailAConflict, afterFailBOpen, winSetAfterFail, baselineKept, afterOkA, afterOkB, openA2By2, lockB2By2, winSetOk, normalFailKept, wireOk };
      } finally {
        try { fs.rmSync(txDir, { recursive: true, force: true }); } catch (eTxRm) { }
      }
    }
    report('另存为写盘失败锁回滚：保留原文件 A 的锁与冲突基线、撤销临时占用的 B；成功后释放 A 并锁定 B',
      txOk, JSON.stringify(txDetail));
  } catch (eTx) {
    report('另存为写盘失败锁回滚回归', false, String(eTx && eTx.stack || eTx));
  }

};
