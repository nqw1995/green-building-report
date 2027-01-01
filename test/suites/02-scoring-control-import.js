'use strict';
/* 计分、控制项、导入保护与自动保存状态机（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 19. 修复回归：更新默认源占位值、空白标签打开重复文件、关标签恢复滚动、不保存保留窗口记忆 */
  try {
    const appSrc19 = readAppSource();
    const mainSrc19 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc19 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const defUpd = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'update-default.json'), 'utf8'));
    const defBlank = !defUpd.owner && !defUpd.repo;
    const defOfficial = defUpd.mode === 'github' && defUpd.owner === 'nqw1995' && defUpd.repo === 'green-building-report';
    const defOk = defBlank || defOfficial;
    const dedupeOk = srcHas(appSrc19, "function findDocByFilePath(") &&
      srcRe(appSrc19, /function openInto\([\s\S]{0,260}findDocByFilePath\(filePath\)[\s\S]{0,260}switchDoc\(dup\)/);
    const closeOk = srcHas(appSrc19, "restoreDocView({ hash: DOCS[ACTIVE].hash, scroll: DOCS[ACTIVE].scroll })") &&
      !srcRe(appSrc19, /sigSaved = DOCS\[ACTIVE\]\.sig \|\| '';\s*\n\s*gotoHash\(DOCS\[ACTIVE\]\.hash\)/);
    const forgetOk = srcRe(mainSrc19, /payload\.forget && w\.__persist\)\s*\{[\s\S]{0,260}writeUiState\(\{ hash: '#\/', scroll: 0, file: '' \}, w\)/) &&
      !srcHas(mainSrc19, "clearUiState") && !srcRe(mainSrc19, /__rememberUi|__isPrimary|primaryAssigned/);
    report('默认更新源配置（空白或官方仓库）/空白标签打开重复文件切回旧标签/关标签恢复滚动/不保存保留窗口记忆',
      defOk && dedupeOk && closeOk && forgetOk,
      JSON.stringify({ defOk, dedupeOk, closeOk, forgetOk }));
    const ctrlWOk = srcRe(appSrc19, /if \(DOCS\.length > 1\) closeDoc\(ACTIVE\);[\s\S]{0,180}requestCloseWindow/) &&
      srcRe(preSrc19, /requestCloseWindow:\s*\(\)\s*=>\s*ipcRenderer\.send\('win:request-close'\)/) &&
      srcRe(mainSrc19, /ipcMain\.on\('win:request-close'[\s\S]{0,160}w\.close\(\)/);
    report('Ctrl+W 多标签只关当前标签，单标签走窗口关闭与保存询问流程', ctrlWOk,
      JSON.stringify({ ctrlWOk }));
  } catch (e) { report('多标签/退出记忆/更新默认源回归', false, String(e && e.message || e)); }

  /* 20. 修复回归：安装失败提示、更新令牌绑定来源、本机自动存档走主进程文件（不占 localStorage 5MB 配额） */
  try {
    const appSrc20 = readAppSource() + '\n' + fs.readFileSync(path.join(ROOT, 'app', 'update-ui.js'), 'utf8');
    const mainSrc20 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc20 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const applyOk = srcHas(appSrc20, "api.apply({ zipPath: r.file }).then(") && srcHas(appSrc20, "安装启动失败");
    const modeOk = srcHas(mainSrc20, "c.tokenMode === c.mode") && srcHas(mainSrc20, "tokenMode: ''") &&
      srcHas(mainSrc20, "tokenMode: updater.loadConfig(UPDATE_CFG).mode");
    const autoOk = srcHas(mainSrc20, "ipcMain.handle('autosave:get'") && srcHas(mainSrc20, "ipcMain.handle('autosave:set'") &&
      srcHas(preSrc20, "autosaveGet:") && srcHas(preSrc20, "autosaveSet:") &&
      srcHas(appSrc20, "await window.GBApi.autosaveGet()") && srcHas(appSrc20, "window.GBApi.autosaveSet(raw)");
    report('更新 apply 失败有提示且恢复按钮/更新令牌绑定来源/主窗口自动存档走主进程 autosave.json',
      applyOk && modeOk && autoOk, JSON.stringify({ applyOk, modeOk, autoOk }));
  } catch (e) { report('更新与自动存档修复回归', false, String(e && e.message || e)); }

  /* 21. 打包版更新弹窗不显示「发布更新」标签 */
  try {
    const appSrc21 = readAppSource() + '\n' + fs.readFileSync(path.join(ROOT, 'app', 'update-ui.js'), 'utf8');
    const htmlSrc21 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const cssSrc21 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const pubOk = srcHas(htmlSrc21, "data-tab=\"publish\" hidden") &&
      srcHas(appSrc21, "pubTab.hidden = !!r.packaged") &&
      srcHas(appSrc21, "cur.packaged && tab === 'publish'") &&
      srcHas(cssSrc21, ".upd-tab[hidden]{display:none}");
    report('打包版更新弹窗隐藏「发布更新」标签（开发目录才显示）', pubOk, JSON.stringify({ pubOk }));
  } catch (e) { report('打包版更新弹窗标签回归', false, String(e && e.message || e)); }

  /* 22. 性能优化回归：自动存档按标签增量与签名缓存、PDF 零拷贝与超大文件提示、抽取缓存快速键 */
  try {
    const appSrc22 = readAppSource();
    const mainSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const extSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const pdfWorkerSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'pdf-text-worker.js'), 'utf8');
    const autoIncremental = srcHas(preSrc22, "autosavePatch:") &&
      srcHas(mainSrc22, "ipcMain.handle('autosave:patch'") &&
      srcHas(mainSrc22, "function readAutosaveV2(") &&
      srcHas(appSrc22, "function ensureDocBody(") &&
      srcHas(appSrc22, "body !== d._syncedBody") &&
      srcHas(appSrc22, "if (!d._sigDirty && typeof d._curSig === 'string') return d._curSig;") &&
      srcHas(appSrc22, "r.format === 2");
    const pdfZeroCopy = srcHas(extSrc22, "new Worker(path.join(ROOT, 'pdf-text-worker.js')") &&
      srcRe(pdfWorkerSrc22, /const buf = await fs\.promises\.readFile\(file\);[\s\S]{0,180}new Uint8Array\(buf\.buffer, buf\.byteOffset, buf\.byteLength\)/);
    let bigWarnOk = false;
    try {
      const ex = require('../../desktop/extract.js');
      bigWarnOk = typeof ex.bigFileWarning === 'function' &&
        /90\.0MB/.test(ex.bigFileWarning('C:\\tmp\\big.pdf', 90 * 1024 * 1024)) &&
        ex.bigFileWarning('C:\\tmp\\small.pdf', 1024) === '';
    } catch (e) { bigWarnOk = false; }
    const quickCache = srcHas(mainSrc22, "function extractQuickKey(") &&
      srcHas(mainSrc22, "function fileSampleHash(") &&
      srcHas(mainSrc22, "quick-' + qkey") &&
      srcHas(mainSrc22, "readExtractQuick(dir, qkey)") &&
      srcRe(mainSrc22, /function cleanupExtractCache[\s\S]{0,700}\(?:extract\|quick\)-/);
    report('性能优化：自动存档按标签增量/签名缓存、PDF 零拷贝与大文件提示、抽取缓存快速键',
      autoIncremental && pdfZeroCopy && bigWarnOk && quickCache,
      JSON.stringify({ autoIncremental, pdfZeroCopy, bigWarnOk, quickCache }));
  } catch (e) { report('性能优化回归', false, String(e && e.message || e)); }

  /* 23. 可维护性：识别规则拆到独立 rules.js，仓库不再保留 desktop/app 副本 */
  try {
    const appSrc23 = readAppSource();
    const rulesSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'rules.js'), 'utf8');
    const htmlSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const ioSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8');
    const buildSrc23 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const manifest23 = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50378-2024', 'manifest.json'), 'utf8'));
    const ruleMods23 = (manifest23.ruleParts || []).map(p => fs.readFileSync(path.join(ROOT, 'app', p), 'utf8')).join('\n');
    const rulesAllSrc23 = rulesSrc23 + '\n' + ruleMods23;
    const bootSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'boot.js'), 'utf8');
    const orderOk = srcHas(htmlSrc23, "<script src=\"boot.js\"></script>") &&
      manifest23.id === 'gb50378-2024' && manifest23.shortName === 'GB/T 50378' &&
      manifest23.scripts.join(',') === 'data.js,rules.js,report-io.js,sz-measures.js' &&
      srcHas(bootSrc23, "loadOne(mainScript,") && srcRe(bootSrc23, /:\s*'app\.js'/) &&
      !srcHas(bootSrc23, "if (mainScript === 'app.js')") &&
      !srcRe(htmlSrc23, /src="data\.js"|src="app\.js"/);
    const appMainSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const splitOk = srcRe(rulesSrc23, /window\.GBRules\s*=\s*function\s*\(env\)/) &&
      srcRe(rulesAllSrc23, /function rules711\s*\(/) && srcRe(rulesAllSrc23, /function rules724\s*\(/) &&
      srcRe(rulesAllSrc23, /function rules728\s*\(/) && srcRe(rulesAllSrc23, /function applyClauseImport\s*\(/) &&
      Array.isArray(manifest23.ruleParts) && manifest23.ruleParts.length === 17 &&
      manifest23.ruleParts.every(p => fs.existsSync(path.join(ROOT, 'app', p))) &&
      srcHas(appSrc23, "window.GBRules({") &&
      !srcRe(appMainSrc23, /function rules711\s*\(/) && !srcRe(appMainSrc23, /function rules724\s*\(/) &&
      !srcRe(appMainSrc23, /function rules728\s*\(/) && !srcRe(appMainSrc23, /function applyClauseImport\s*\(/) &&
      srcRe(appSrc23, /LUX_FIX:\s*LUX_FIX/) && srcHas(rulesSrc23, "var LUX_FIX = env.LUX_FIX || []") &&
      srcHas(rulesAllSrc23, "LUX_FIX.length = 0") && !srcHas(rulesAllSrc23, "LUX_FIX = []");
    const ioOk = srcRe(ioSrc23, /window\.GBReportIO\s*=\s*\{/) &&
      srcRe(ioSrc23, /function buildFills\s*\(ctx\)/) &&
      srcRe(ioSrc23, /function parseDocxReport\s*\(xml, ctx, images\)/) &&
      srcRe(ioSrc23, /function parsePdfReport\s*\(text, ctx\)/) &&
      srcRe(ioSrc23, /function applyImported\s*\(r, full, opts, ctx\)/) &&
      srcRe(ioSrc23, /function serializeOf\s*\(st, view\)/) &&
      srcRe(ioSrc23, /function parseReport\s*\(text\)/) &&
      srcHas(appSrc23, "ioMod().buildFills(reportIOCtx())") &&
      srcHas(appSrc23, "ioMod().parseDocxReport(xml, reportIOCtx(), images)") &&
      !srcRe(appMainSrc23, /function buildFills\(\)\s*\{\s*var F = \[\]/) &&
      !srcHas(appMainSrc23, "function scanRanges(xml, re)") &&
      !srcRe(appMainSrc23, /function parsePdfReport\(text\)\s*\{\s*var out = \{ project/) &&
      !srcRe(appMainSrc23, /function parseReport\(text\)\s*\{\s*var d = JSON\.parse/);
    const gbIoHook = await run(`!!(window.GBReportIO &&
      typeof window.GBReportIO.buildFills === 'function' &&
      typeof window.GBReportIO.parseDocxReport === 'function' &&
      typeof window.GBReportIO.parsePdfReport === 'function' &&
      typeof window.GBReportIO.applyImported === 'function' &&
      typeof window.GBReportIO.importSummary === 'function' &&
      typeof window.GBReportIO.serializeOf === 'function' &&
      typeof window.GBReportIO.parseReport === 'function')`);
    const noCopy = !fs.existsSync(path.join(ROOT, 'desktop', 'app'));
    const stageOk = srcHas(buildSrc23, "const dst = path.join(__dirname, 'app')") &&
      srcHas(buildSrc23, "copyAll(src, dst)") &&
      srcRe(buildSrc23, /finally\s*\{[\s\S]{0,220}fs\.rmSync\(dst, \{ recursive: true, force: true/);
    const gbRulesHook = await run(`typeof window.GBRules === 'function' && typeof window.__gbTest.rules711 === 'function' && typeof window.__gbTest.rules728 === 'function'`);
    report('可维护性：规则拆分到 rules.js、导出/导入拆到 report-io.js 且按序加载、desktop/app 副本已移除、打包临时组装并清理',
      orderOk && splitOk && ioOk && gbIoHook === true && noCopy && stageOk && gbRulesHook === true,
      JSON.stringify({ orderOk, splitOk, ioOk, gbIoHook, noCopy, stageOk, gbRulesHook }));
  } catch (e) { report('可维护性拆分回归', false, String(e && e.message || e)); }

  /* 24. 本轮修复：7.1.1 识别后控制项状态、7.2.4/7.2.8 修改降幅即时重算 */
  try {
    const r711 = await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.1.1'), out = {};
      function imp(v, txt){
        s.ev = {}; s.s = []; s.v = v;
        window.__gbApplyClauseImport('7.1.1', txt, 'x.txt', { name: 'x.txt' }, { col: 5, scope: '' });
        return { v: s.v, ok: T.evGet('7.1.1', 't4_7_9_1'), actual: T.evGet('7.1.1', 't4_7_5_1'), ref: T.evGet('7.1.1', 't4_7_8_1') };
      }
      var bad = '围护结构热工性能对比\\n外墙传热系数 0.90 0.80';
      var good = '围护结构热工性能对比\\n外墙传热系数 0.70 0.80';
      out.badManualN = imp('n', bad);
      out.badY = imp('y', bad);
      out.goodManualN = imp('n', good);
      out.goodAuto = imp('', good);
      out.goodAutoBlank = s.ev.t4_2_5_1;
      return out;
    })()`);
    report('7.1.1 不满足项判不达标、不覆盖手选不达标；部分识别其余行留空且不自动置达标',
      !!(r711 && r711.badManualN.v === 'n' && r711.badManualN.ok === '' &&
        r711.badManualN.actual === '0.9' && r711.badManualN.ref === '0.8' &&
        r711.badY.v === 'n' && r711.badY.ok === '' &&
        r711.goodManualN.v === 'n' && r711.goodManualN.ok === '√' &&
        r711.goodAuto.v === '' && r711.goodAuto.ok === '√' && !r711.goodAutoBlank),
      JSON.stringify(r711));

    await run(`(function(){ var s = window.__gbSt('7.2.4'); s.ev = { t3_3_2_2: '8' }; s.s = []; s.tb724 = ['main']; s.q = ''; s.ql = ''; window.__gbTest.t724RescoreLoad(s); location.hash = '#/c/7/7.2.4'; })()`);
    await new Promise(r => setTimeout(r, 300));
    const r724 = await run(`(function(){
      var el = document.querySelector('[data-ek="t3_3_2_2"]'); if (!el) return { err: 'no t3_3_2_2' };
      el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.4');
      var sc = document.querySelector('#view .score-sel[data-i="6"], #view .score-num[data-i="6"]');
      return { ev: s.ev.t3_3_2_2, s6: s.s[6], ui: sc ? sc.value : null };
    })()`);
    report('7.2.4 修改负荷降幅后即时重算第 2 款得分并刷新界面',
      !!(r724 && r724.ev === '2' && r724.s6 === '0' && r724.ui === '0'), JSON.stringify(r724));

    await run(`(function(){ var s = window.__gbSt('7.2.8'); s.ev = { m1_0: '15', t2_3_2_1: '/', t2_3_3_1: '15' }; s.s = []; s.tb728 = ['main']; s.q = ''; s.ql = ''; window.__gbTest.t728Rescore(s); location.hash = '#/c/7/7.2.8'; })()`);
    await new Promise(r => setTimeout(r, 300));
    const r728m = await run(`(function(){
      var el = document.querySelector('[data-ek="m1_0"]'); if (!el) return { err: 'no m1_0' };
      el.value = '5'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.8');
      var tr = document.querySelector('[data-ek="t2_3_3_1"]');
      var sc = document.querySelector('#view .score-sel[data-i="0"], #view .score-num[data-i="0"]');
      return { s0: s.s[0], m: s.ev.m1_0, tr: s.ev.t2_3_3_1, uiTr: tr ? tr.value : null, uiScore: sc ? sc.value : null };
    })()`);
    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 160));
    await run(`(function(){ var s = window.__gbSt('7.2.8'); s.ev = { m1_0: '15', t2_3_2_1: '/', t2_3_3_1: '15' }; s.s = []; s.tb728 = ['main']; s.q = ''; s.ql = ''; window.__gbTest.t728Rescore(s); location.hash = '#/c/7/7.2.8'; })()`);
    await new Promise(r => setTimeout(r, 300));
    const r728r = await run(`(function(){
      var el = document.querySelector('[data-ek="t2_3_3_1"]'); if (!el) return { err: 'no t2_3_3_1' };
      el.value = '5'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.8');
      var m = document.querySelector('[data-ek="m1_0"]');
      var sc = document.querySelector('#view .score-sel[data-i="0"], #view .score-num[data-i="0"]');
      return { s0: s.s[0], m: s.ev.m1_0, tr: s.ev.t2_3_3_1, uiM: m ? m.value : null, uiScore: sc ? sc.value : null };
    })()`);
    report('7.2.8 修改能耗降幅（顶部段落或表内）即时重算得分并同步两个字段',
      !!(r728m && r728m.s0 === '6' && r728m.m === '5' && r728m.tr === '5' && r728m.uiTr === '5' && r728m.uiScore === '6' &&
        r728r && r728r.s0 === '6' && r728r.m === '5' && r728r.tr === '5' && r728r.uiM === '5' && r728r.uiScore === '6'),
      JSON.stringify({ m: r728m, row: r728r }));
  } catch (e) { report('7.1.1/7.2.4/7.2.8 改写后计分回归', false, String(e && e.message || e)); }

  /* 24b. 本轮修复：7.2.4/7.2.8 修改参照值/设计值后自动重算降低幅度，覆盖旧降幅并同步得分/导出；
     手填降幅与表内数值矛盾时高亮提示、失焦提示并进入导出前检查 */
  try {
    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.2.4');
      s.ev = { t3_H_0_1: '1栋', t3_2_2_1: '100', t3_2_3_1: '92', t3_3_2_2: '8' };
      s.s = ['', '', '', '', '', '', '10']; s.tb724 = ['main']; s.q = ''; s.ql = 's';
      T.t724RescoreLoad(s); location.hash = '#/c/7/7.2.4';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r724raw = await run(`(function(){
      function map(){ var m = {}; (window.__gbFills() || []).forEach(function(f){ if (f.t === 'text' && f.l != null) m[f.l] = String(f.v); }); return m; }
      var before = map();
      var el = document.querySelector('#view [data-ek="t3_2_3_1"]');
      if (!el) return { err: 'no t3_2_3_1' };
      el.value = '98'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.4');
      var rateEl = document.querySelector('#view [data-ek="t3_3_2_2"]');
      var sc = document.querySelector('#view .score-sel[data-i="6"], #view .score-num[data-i="6"]');
      var after = map(), changed = 0;
      Object.keys(before).forEach(function(k){ if (before[k] === '8' && after[k] === '2') changed++; });
      var out = { rate: s.ev.t3_3_2_2, score: s.s[6], rateUi: rateEl ? rateEl.value : null,
        scoreUi: sc ? sc.value : null, changed: changed };
      /* 清空设计值：旧降幅和旧得分也必须一起失效，不能保留旧值 */
      el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true }));
      out.blankRate = s.ev.t3_3_2_2; out.blankScore = s.s[6];
      out.blankRateUi = rateEl ? rateEl.value : null;
      return out;
    })()`);
    report('7.2.4 修改总负荷设计值后自动重算降幅并同步得分/Word 导出字段，清空数据不保留旧降幅',
      !!(r724raw && r724raw.rate === '2' && r724raw.score === '0' && r724raw.rateUi === '2' && r724raw.scoreUi === '0' &&
        r724raw.changed >= 1 && r724raw.blankRate === '' && r724raw.blankScore === '' && r724raw.blankRateUi === ''),
      JSON.stringify(r724raw));

    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.2.4');
      s.ev = { t3_H_0_1: '1栋', t3_2_2_1: '100', t3_2_3_1: '92', t3_3_2_2: '8',
        g724_g1_name: '2栋', g724_g1_2_2_1: '100', g724_g1_2_3_1: '90', g724_g1_3_2_2: '10' };
      s.s = ['', '', '', '', '', '', '10']; s.tb724 = ['main', 'g1']; s.q = ''; s.ql = 's';
      T.t724RescoreLoad(s); location.hash = '#/c/7/7.2.4';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r724extra = await run(`(function(){
      var el = document.querySelector('#view [data-ek="g724_g1_2_3_1"]');
      if (!el) return { err: 'no g724_g1_2_3_1' };
      el.value = '99'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.4');
      var rateEl = document.querySelector('#view [data-ek="g724_g1_3_2_2"]');
      var sc = document.querySelector('#view .score-sel[data-i="6"], #view .score-num[data-i="6"]');
      return { rate: s.ev.g724_g1_3_2_2, score: s.s[6], rateUi: rateEl ? rateEl.value : null, scoreUi: sc ? sc.value : null };
    })()`);
    report('7.2.4 多栋楼追加表修改总负荷后重算降幅并按全部楼栋最低值更新得分',
      !!(r724extra && r724extra.rate === '1' && r724extra.score === '0' && r724extra.rateUi === '1' && r724extra.scoreUi === '0'),
      JSON.stringify(r724extra));

    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.2.4');
      s.ev = { t3_H_0_1: '1栋', t3_2_2_1: '100', t3_2_3_1: '92', t3_3_2_2: '8' };
      s.s = ['', '', '', '', '', '', '10']; s.tb724 = ['main']; s.q = ''; s.ql = 's';
      T.t724RescoreLoad(s); location.hash = '#/c/7/7.2.4';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r724cf = await run(`(function(){
      var T = window.__gbTest;
      var el = document.querySelector('#view [data-ek="t3_3_2_2"]');
      if (!el) return { err: 'no rate' };
      el.value = '3'; el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var s = window.__gbSt('7.2.4');
      var out = { rate: s.ev.t3_3_2_2, score: s.s[6],
        conflictCls: el.classList.contains('rate-conflict'),
        toast: (document.getElementById('toast') || {}).textContent || '' };
      var ck = T.exportPrecheck();
      var warn = (ck.items || []).filter(function(x){ return x.id === '7.2.4' && String(x.title || '').indexOf('降低幅度与参照值') >= 0 && String(x.title || '').indexOf('设计值不一致') >= 0; })[0] || null;
      out.warn = warn ? warn.detail : '';
      /* 后续改回设计值：自动重算覆盖人工降幅，冲突标记清除 */
      var raw = document.querySelector('#view [data-ek="t3_2_3_1"]');
      raw.value = '98'; raw.dispatchEvent(new Event('input', { bubbles: true }));
      out.afterRate = s.ev.t3_3_2_2; out.afterScore = s.s[6];
      out.afterCls = el.classList.contains('rate-conflict');
      return out;
    })()`);
    report('7.2.4 手填降幅与参照值/设计值矛盾时高亮、失焦提示并进入导出前检查；再改原始数据自动覆盖旧降幅',
      !!(r724cf && r724cf.rate === '3' && r724cf.score === '5' && r724cf.conflictCls === true &&
        r724cf.toast.indexOf('7.2.4 降低幅度与参照值') >= 0 && r724cf.toast.indexOf('设计值不一致') >= 0 && /8%/.test(r724cf.toast) && /3%/.test(r724cf.toast) &&
        /8%/.test(r724cf.warn) && /3%/.test(r724cf.warn) &&
        r724cf.afterRate === '2' && r724cf.afterScore === '0' && r724cf.afterCls === false),
      JSON.stringify(r724cf));

    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.2.8');
      s.ev = { t2_name: '1栋', t2_0_2_1: '20', t2_0_3_1: '20', t2_1_2_1: '30', t2_1_3_1: '30',
        t2_2_2_1: '100', t2_2_3_1: '85', m1_0: '15', t2_3_2_1: '/', t2_3_3_1: '15' };
      s.s = ['10']; s.tb728 = ['main']; s.q = ''; s.ql = 's';
      T.t728Rescore(s); location.hash = '#/c/7/7.2.8';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r728raw = await run(`(function(){
      function map(){ var m = {}; (window.__gbFills() || []).forEach(function(f){ if (f.t === 'text' && f.l != null) m[f.l] = String(f.v); }); return m; }
      var before = map();
      var paraBefore = (window.__gbFills() || []).filter(function(f){ return f.t === 'paraAll' && f.scope === '7.2.8'; })[0] || {};
      var el = document.querySelector('#view [data-ek="t2_2_3_1"]');
      if (!el) return { err: 'no t2_2_3_1' };
      el.value = '95'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.8');
      var mEl = document.querySelector('#view [data-ek="m1_0"]');
      var trEl = document.querySelector('#view [data-ek="t2_3_3_1"]');
      var sc = document.querySelector('#view .score-sel[data-i="0"], #view .score-num[data-i="0"]');
      var after = map(), changed = 0;
      Object.keys(before).forEach(function(k){ if (before[k] === '15' && after[k] === '5') changed++; });
      var paraAfter = (window.__gbFills() || []).filter(function(f){ return f.t === 'paraAll' && f.scope === '7.2.8'; })[0] || {};
      var out = { m: s.ev.m1_0, tr: s.ev.t2_3_3_1, s0: s.s[0], uiM: mEl ? mEl.value : null,
        uiTr: trEl ? trEl.value : null, scoreUi: sc ? sc.value : null,
        paraBefore: paraBefore.v || '', paraAfter: paraAfter.v || '', changed: changed };
      el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true }));
      out.blankM = s.ev.m1_0; out.blankTr = s.ev.t2_3_3_1; out.blankS0 = s.s[0];
      out.blankUiM = mEl ? mEl.value : null;
      return out;
    })()`);
    report('7.2.8 修改总能耗实际值后自动重算降幅并同步顶部段落/表内末行/得分/Word 导出，清空数据不保留旧降幅',
      !!(r728raw && r728raw.m === '5' && r728raw.tr === '5' && r728raw.s0 === '6' &&
        r728raw.uiM === '5' && r728raw.uiTr === '5' && r728raw.scoreUi === '6' &&
        /建筑能耗降低幅度：15 %/.test(r728raw.paraBefore) && /建筑能耗降低幅度：5 %/.test(r728raw.paraAfter) &&
        !/15 %/.test(r728raw.paraAfter) && r728raw.changed >= 1 &&
        r728raw.blankM === '' && r728raw.blankTr === '' && r728raw.blankS0 === '' && r728raw.blankUiM === ''),
      JSON.stringify(r728raw));

    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.2.8');
      s.ev = { t2_name: '1栋', t2_2_2_1: '100', t2_2_3_1: '85', m1_0: '15', t2_3_2_1: '/', t2_3_3_1: '15',
        g728_g1_name: '2栋', g728_g1_pct: '20', g728_g1_2_2_1: '100', g728_g1_2_3_1: '80', g728_g1_3_3_1: '20' };
      s.s = ['10']; s.tb728 = ['main', 'g1']; s.q = ''; s.ql = 's';
      T.t728Rescore(s); location.hash = '#/c/7/7.2.8';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r728extra = await run(`(function(){
      var el = document.querySelector('#view [data-ek="g728_g1_2_3_1"]');
      if (!el) return { err: 'no g728_g1_2_3_1' };
      el.value = '90'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.8');
      var pEl = document.querySelector('#view [data-ek="g728_g1_pct"]');
      var tEl = document.querySelector('#view [data-ek="g728_g1_3_3_1"]');
      var sc = document.querySelector('#view .score-sel[data-i="0"], #view .score-num[data-i="0"]');
      var out = { p: s.ev.g728_g1_pct, t: s.ev.g728_g1_3_3_1, s0: s.s[0],
        uiP: pEl ? pEl.value : null, uiT: tEl ? tEl.value : null, scoreUi: sc ? sc.value : null };
      var mainEl = document.querySelector('#view [data-ek="t2_2_3_1"]');
      mainEl.value = '99'; mainEl.dispatchEvent(new Event('input', { bubbles: true }));
      out.m = s.ev.m1_0; out.tr = s.ev.t2_3_3_1; out.s0b = s.s[0]; out.g1Keep = s.ev.g728_g1_pct;
      return out;
    })()`);
    report('7.2.8 多栋楼追加表修改总能耗后同步两处降幅并按全部楼栋最低值更新得分',
      !!(r728extra && r728extra.p === '10' && r728extra.t === '10' && r728extra.s0 === '8' &&
        r728extra.uiP === '10' && r728extra.uiT === '10' && r728extra.scoreUi === '8' &&
        r728extra.m === '1' && r728extra.tr === '1' && r728extra.s0b === '0' && r728extra.g1Keep === '10'),
      JSON.stringify(r728extra));

    await run(`(function(){ location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.2.8');
      s.ev = { t2_name: '1栋', t2_2_2_1: '100', t2_2_3_1: '85', m1_0: '15', t2_3_2_1: '/', t2_3_3_1: '15' };
      s.s = ['10']; s.tb728 = ['main']; s.q = ''; s.ql = 's';
      T.t728Rescore(s); location.hash = '#/c/7/7.2.8';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r728cf = await run(`(function(){
      var T = window.__gbTest;
      var el = document.querySelector('#view [data-ek="m1_0"]');
      var trEl = document.querySelector('#view [data-ek="t2_3_3_1"]');
      if (!el || !trEl) return { err: 'no rate field' };
      el.value = '10'; el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var s = window.__gbSt('7.2.8');
      var out = { m: s.ev.m1_0, tr: s.ev.t2_3_3_1, s0: s.s[0],
        clsM: el.classList.contains('rate-conflict'), clsTr: trEl.classList.contains('rate-conflict'),
        toast: (document.getElementById('toast') || {}).textContent || '' };
      var ck = T.exportPrecheck();
      var warn = (ck.items || []).filter(function(x){ return x.id === '7.2.8' && String(x.title || '').indexOf('降低幅度与参照值') >= 0 && String(x.title || '').indexOf('设计值不一致') >= 0; })[0] || null;
      out.warn = warn ? warn.detail : '';
      var raw = document.querySelector('#view [data-ek="t2_2_3_1"]');
      raw.value = '95'; raw.dispatchEvent(new Event('input', { bubbles: true }));
      out.afterM = s.ev.m1_0; out.afterTr = s.ev.t2_3_3_1; out.afterS0 = s.s[0];
      out.afterClsM = el.classList.contains('rate-conflict'); out.afterClsTr = trEl.classList.contains('rate-conflict');
      return out;
    })()`);
    report('7.2.8 手填降幅与总能耗数值矛盾时两处高亮、失焦提示并进入导出前检查；再改原始数据自动覆盖旧降幅',
      !!(r728cf && r728cf.m === '10' && r728cf.tr === '10' && r728cf.s0 === '8' &&
        r728cf.clsM === true && r728cf.clsTr === true &&
        r728cf.toast.indexOf('7.2.8 降低幅度与参照值') >= 0 && r728cf.toast.indexOf('设计值不一致') >= 0 && /15%/.test(r728cf.toast) && /10%/.test(r728cf.toast) &&
        /15%/.test(r728cf.warn) && /10%/.test(r728cf.warn) &&
        r728cf.afterM === '5' && r728cf.afterTr === '5' && r728cf.afterS0 === '6' &&
        r728cf.afterClsM === false && r728cf.afterClsTr === false),
      JSON.stringify(r728cf));
    await run(`(function(){ location.hash = '#/'; })()`);
  } catch (e) { report('7.2.4/7.2.8 参照值/设计值联动降幅回归', false, String(e && e.stack || e)); }

  /* 25. 效果图异步完成不串标签 */
  try {
    const r25 = await run(`(async function(){
      var T = window.__gbTest;
      T.docNew(); T.docNew();
      var ds = T.docList(), a = ds[ds.length - 2].i, b = ds[ds.length - 1].i;
      T.imageTo(a, 1, 'data:image/jpeg;base64,AAAA', 'a.jpg');
      var out = { a: a, b: b, active: ds[ds.length - 1].i, imgA: T.docScene(a, 1), imgB: T.docScene(b, 1) };
      T.docSwitch(b);
      T.imageTo(a, 2, 'data:image/jpeg;base64,BBBB', 'b.jpg');
      out.active2 = T.docList().filter(function(x){ return x.active; })[0].i;
      out.imgA2 = T.docScene(a, 2); out.imgB2 = T.docScene(b, 2); out.imgB1 = T.docScene(b, 1);

      /* 真实走 pickImage：在 A 标签选图，压缩完成前切到 B，图片必须仍写回 A */
      T.docSwitch(a);
      var origClick = HTMLInputElement.prototype.click;
      var picked = null;
      HTMLInputElement.prototype.click = function(){ picked = this; };
      T.pickImage(3);
      HTMLInputElement.prototype.click = origClick;
      if (!picked) { out.err = 'no picker input'; return out; }
      var raw = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nK0AAAAASUVORK5CYII=');
      var bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      var dt = new DataTransfer();
      dt.items.add(new File([bytes], 'pick-a.png', { type: 'image/png' }));
      picked.files = dt.files;
      T.docSwitch(b);
      picked.onchange();
      for (var n = 0; n < 100; n++) {
        await new Promise(function(r){ setTimeout(r, 25); });
        if (T.docScene(a, 3)) break;
      }
      out.active3 = T.docList().filter(function(x){ return x.active; })[0].i;
      out.pickA = T.docScene(a, 3); out.pickB = T.docScene(b, 3);
      return out;
    })()`);
    report('效果图异步完成写回发起时标签，不串到当前标签',
      !!(r25 && r25.imgA && r25.imgA.name === 'a.jpg' && !r25.imgB &&
        r25.imgA2 && r25.imgA2.name === 'b.jpg' && !r25.imgB2 && !r25.imgB1 &&
        r25.active === r25.b && r25.active2 === r25.b &&
        r25.pickA && r25.pickA.name === 'pick-a.png' && !r25.pickB && r25.active3 === r25.b),
      JSON.stringify(r25));
  } catch (e) { report('效果图异步串标签回归', false, String(e && e.message || e)); }

  /* 26. 保存过程中切标签并继续编辑：保存完成不能把 A2 误判为已保存 */
  try {
    const ids26 = await run(`(function(){ var T = window.__gbTest; T.docNew(); T.docNew(); var ds = T.docList(); return { a: ds[ds.length - 2].i, b: ds[ds.length - 1].i }; })()`);
    let payload26 = null, resolveSave26 = null;
    mocks.saveProjectMock = function (payload) {
      payload26 = payload;
      return new Promise(function (res) { resolveSave26 = res; });
    };
    await run(`(function(){ var T = window.__gbTest; T.docSwitch(${ids26.a}); var s = window.__gbSt('7.1.1'); s.ev = s.ev || {}; s.ev.__save_race = 'A1'; T.touch(); T.docSave(false); })()`);
    for (let i = 0; i < 60 && !payload26; i++) await new Promise(r => setTimeout(r, 10));
    const step26 = await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.1.1'); s.ev.__save_race = 'A2'; T.touch();
      var cur = T.evGet('7.1.1', '__save_race');
      T.docSwitch(${ids26.b});
      return { cur: cur };
    })()`);
    if (resolveSave26) resolveSave26({ ok: true, path: 'C:/tmp/save-race-A.gbr' });
    await new Promise(r => setTimeout(r, 120));
    const after26 = await run(`(function(){ var T = window.__gbTest; T.docSwitch(${ids26.a}); var d = T.docList()[${ids26.a}]; var tag = document.getElementById('saveTag'); return { d: d, tag: tag ? tag.textContent : '', val: T.evGet('7.1.1', '__save_race') }; })()`);
    report('保存期间编辑 A2 并切标签后，保存完成仍标记 A 为未保存',
      !!(payload26 && payload26.path == null && step26 && step26.cur === 'A2' &&
        after26 && after26.val === 'A2' && after26.d && after26.d.dirty === true &&
        /save-race-A\.gbr$/.test(after26.d.file || '') && after26.tag === '尚未保存到文件'),
      JSON.stringify({ payload: payload26 && { path: payload26.path }, step: step26 && step26.cur, after: after26 }));
  } catch (e) { report('保存期间继续编辑签名缓存回归', false, String(e && e.message || e)); }

  /* 27. 另存为不能绑定到其他标签已打开的文件 */
  try {
    const ids27 = await run(`(function(){ var T = window.__gbTest; T.docNew(); T.docNew(); var ds = T.docList(); return { a: ds[ds.length - 2].i, b: ds[ds.length - 1].i }; })()`);
    const pA = 'C:\\tmp\\openA.gbr', pB = 'C:\\tmp\\openB.gbr';
    await run(`(function(){ var T = window.__gbTest; T.docSetFile(${ids27.a}, ${JSON.stringify(pA)}); T.docSetFile(${ids27.b}, ${JSON.stringify(pB)}); T.docSwitch(${ids27.a}); })()`);
    await new Promise(r => setTimeout(r, 750));   /* 等 saveGuard 过期 */
    let payload27 = null;
    mocks.saveProjectMock = function (payload) {
      payload27 = payload;
      return Promise.resolve({ ok: false, conflict: true, path: pB, error: '该文件已在另一个标签打开：openB.gbr，请换一个文件名或先关闭那个标签' });
    };
    await run(`window.__gbTest.docSave(true)`);
    await new Promise(r => setTimeout(r, 80));
    const conflict26 = await run(`(function(){ var T = window.__gbTest, ds = T.docList(); return { a: ds[${ids27.a}].file, b: ds[${ids27.b}].file, toast: (document.getElementById('toast') || {}).textContent || '' }; })()`);
    await new Promise(r => setTimeout(r, 750));
    mocks.saveProjectMock = function () { return Promise.resolve({ ok: true, path: pB }); };
    await run(`window.__gbTest.docSave(true)`);
    await new Promise(r => setTimeout(r, 80));
    const conflictDefense = await run(`(function(){ var T = window.__gbTest, ds = T.docList(); return { a: ds[${ids27.a}].file, b: ds[${ids27.b}].file }; })()`);
    const mainSrc27 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const mainGuard27 = srcHas(mainSrc27, "openPaths") && srcRe(mainSrc27, /conflict:\s*true/) &&
      srcHas(mainSrc27, "normOpenPath");
    const payloadOpenOk = !!(payload27 && Array.isArray(payload27.openPaths) &&
      payload27.openPaths.some(function (p) { return /openB\.gbr$/i.test(p); }));
    report('另存为路径与其他标签冲突时拦截且不改绑，主进程写盘前也校验',
      !!(payloadOpenOk && conflict26.a === pA && conflict26.b === pB &&
        conflictDefense.a === pA && conflictDefense.b === pB && mainGuard27),
      JSON.stringify({ payloadOpenOk, conflict26, conflictDefense, mainGuard27 }));
  } catch (e) { report('另存为路径冲突回归', false, String(e && e.message || e)); }

  /* 28. 7.2.15 混合结构下拉档位、旧结构类型勾选迁移、快速连续保存两份文档 */
  try {
    await run(`window.__gbTest.docNew()`);
    await run(`(function(){
      var T = window.__gbTest, st = window.__gbSt('7.2.15');
      st.ev = { mc0_0: 1, mc8_0: 1 };
      st.s = []; st.q = ''; st.ql = 's';
      T.normScores({ c: { '7.2.15': st } });
      location.hash = '#/c/7/7.2.15';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r28 = await run(`(function(){
      var T = window.__gbTest, st = window.__gbSt('7.2.15');
      var sets = [6, 7, 8].map(function(i){
        var el = document.querySelector('#view .score-sel[data-i="' + i + '"]');
        if (!el) return null;
        return Array.prototype.map.call(el.options, function(o){ return o.value; })
          .filter(function(v){ return v !== ''; }).join(',');
      });
      var cks = Array.prototype.map.call(document.querySelectorAll('#view .cbx.bt715'), function(el){
        return el.classList.contains('on');
      });
      var mig = { bt0: st.ev.bt715_0 === true, bt1: st.ev.bt715_1 === true,
        leg: st.ev.mc0_0 === undefined && st.ev.mc8_0 === undefined };
      var fills = window.__gbFills().filter(function(x){
        return x.scope === '7.2.15' && x.t === 'paraByText';
      }).map(function(x){ return x.v; });
      var ck0 = document.querySelector('#view .cbx.bt715[data-i="0"]');
      if (ck0) ck0.click();
      var afterUn = { bt0: st.ev.bt715_0, leg: st.ev.mc0_0 === undefined,
        on: ck0 ? ck0.classList.contains('on') : null };
      var fills2 = window.__gbFills().filter(function(x){
        return x.scope === '7.2.15' && x.t === 'paraByText';
      }).map(function(x){ return x.v; });
      /* 勾选「混合结构」后，混合结构表才参与计分（未勾选的表不再拉偏） */
      var ck2 = document.querySelector('#view .cbx.bt715[data-i="2"]');
      if (ck2) ck2.click();
      var el6 = document.querySelector('#view .score-sel[data-i="6"]');
      var el7 = document.querySelector('#view .score-sel[data-i="7"]');
      var pick = null;
      if (el6 && el7) {
        el6.value = '8'; el6.dispatchEvent(new Event('change', { bubbles: true }));
        el7.value = '6'; el7.dispatchEvent(new Event('change', { bubbles: true }));
        pick = { s6: st.s[6], s7: st.s[7], raw: T.clauseRaw('7.2.15'),
          qset: (T.clauseScoreSet('7.2.15') || []).join(',') };
      }
      return { sets: sets, cks: cks, mig: mig, fills: fills, afterUn: afterUn, fills2: fills2, pick: pick };
    })()`);
    report('7.2.15 混合结构下拉支持 0~10、选 8/6 平均得 7',
      !!(r28 && r28.sets && r28.sets.join('|') === '0,1,2,3,4,5,6,7,8,9,10|0,1,2,3,4,5,6,7,8,9,10|0,1,2,3,4,5,6,7,8,9,10' &&
        r28.pick && r28.pick.s6 === 8 && r28.pick.s7 === 6 && r28.pick.raw === 7 &&
        r28.pick.qset === '0,1,2,3,4,5,6,7,8,9,10'), JSON.stringify(r28));
    report('7.2.15 旧项目结构类型勾选迁移后界面与导出一致，取消勾选同步清旧键',
      !!(r28 && r28.cks && r28.cks.join(',') === 'true,true,false' &&
        r28.mig && r28.mig.bt0 && r28.mig.bt1 && r28.mig.leg &&
        r28.fills && r28.fills.join('|') === '☑混凝土结构|☑钢结构|□混合结构' &&
        r28.afterUn && r28.afterUn.bt0 === false && r28.afterUn.leg === true && r28.afterUn.on === false &&
        r28.fills2 && r28.fills2[0] === '□混凝土结构'), JSON.stringify(r28));

    const ids28 = await run(`(function(){
      var T = window.__gbTest; T.docNew(); T.docNew();
      var ds = T.docList(); return { a: ds[ds.length - 2].i, b: ds[ds.length - 1].i };
    })()`);
    const p28A = 'C:\\tmp\\rapid28A.gbr', p28B = 'C:\\tmp\\rapid28B.gbr';
    const payloads28 = [];
    mocks.saveProjectMock = function (payload) {
      payloads28.push(payload);
      return Promise.resolve({ ok: true, path: payload.path || '' });
    };
    await run(`(function(){
      var T = window.__gbTest;
      T.docSetFile(${ids28.a}, ${JSON.stringify(p28A)});
      T.docSetFile(${ids28.b}, ${JSON.stringify(p28B)});
      T.docSwitch(${ids28.a});
      var sa = window.__gbSt('7.1.1'); sa.ev = sa.ev || {}; sa.ev.__rapid28 = 'A';
      T.docSave(false);
      T.docSwitch(${ids28.b});
      var sb = window.__gbSt('7.1.1'); sb.ev = sb.ev || {}; sb.ev.__rapid28 = 'B';
      T.docSave(false);
    })()`);
    await new Promise(r => setTimeout(r, 180));
    let pay28A = null, pay28B = null;
    payloads28.forEach(function (p) {
      if (p && /rapid28A\.gbr$/i.test(p.path || '')) pay28A = p;
      if (p && /rapid28B\.gbr$/i.test(p.path || '')) pay28B = p;
    });
    function rapidMark28(p) {
      try { return JSON.parse(p.content).c['7.1.1'].ev.__rapid28 || ''; } catch (e) { return ''; }
    }
    const mark28A = pay28A ? rapidMark28(pay28A) : '';
    const mark28B = pay28B ? rapidMark28(pay28B) : '';
    mocks.saveProjectMock = null;
    report('700ms 内切换并连续保存两份报告时，第二次保存不被吞掉',
      !!(payloads28.length === 2 && pay28A && pay28B && mark28A === 'A' && mark28B === 'B'),
      JSON.stringify({ n: payloads28.length, paths: payloads28.map(function (p) { return p && p.path; }),
        marks: [mark28A, mark28B] }));
  } catch (e) { report('7.2.15 下拉/旧勾选与连续保存回归', false, String(e && e.message || e)); }

  /* 29. 控制项三态（待确认/达标/不达标）、旧数据迁移、导出与 7.1.1 缺参照值 */
  try {
    const r29a = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var t0 = T.totals(), f0 = T.filledCount(), ft = T.fillableCount();
      var s = window.__gbSt('4.1.1');
      var pf = window.__gbFills().filter(function(x){ return x.scope === '4.1.1' && x.t === 'paraCtl'; })[0];
      return { ctl: t0.ctl, ok: t0.ctlOK, n: t0.ctlN, pending: t0.ctlPending, all: t0.allCtl,
        q: t0.q, f0: f0, ft: ft, v0: s.v || '', para: pf ? pf.v : '' };
    })()`);
    report('空项目控制项默认为待确认、Q0 与填写进度不再虚计',
      !!(r29a && r29a.ctl === 45 && r29a.ok === 0 && r29a.n === 0 && r29a.pending === 45 &&
        r29a.all === false && r29a.q === 0 && r29a.f0 === 0 && r29a.ft === 110 &&
        r29a.v0 === '' && r29a.para === '☐ 达标　☐ 不达标'), JSON.stringify(r29a));

    const r29zero = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var s0 = window.__gbSt('4.2.1');
      var f0 = T.filledCount();
      s0.q = '0'; s0.ql = 'q';
      var f1 = T.filledCount();
      var has0 = T.clauseScore ? T.clauseScore('4.2.1') : null;
      T.docNew();
      return { f0: f0, f1: f1, ft: T.fillableCount(), has0: has0 };
    })()`);
    report('民用填写进度计入明确选择 0 分的评分项（4.2.1 选 0 分进度 0/110 → 1/110）',
      !!(r29zero && r29zero.f0 === 0 && r29zero.f1 === 1 && r29zero.ft === 110),
      JSON.stringify(r29zero));

    await run(`window.__gbTest.docNew(); location.hash = '#/c/4'; true`);
    await new Promise(r => setTimeout(r, 300));
    const r29zeroUi = await run(`(function(){
      var T = window.__gbTest;
      var sel = document.querySelector('.row-sel[data-cl="4.2.1"]');
      if (!sel) return { err: 'no .row-sel[data-cl="4.2.1"]' };
      var vals = Array.prototype.map.call(sel.options, function (o) { return String(o.value || ''); });
      var before = T.progressStats();
      sel.value = '0';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      var st = window.__gbSt('4.2.1');
      var after = T.progressStats();
      var qtd = document.querySelector('td[data-qtd="4.2.1"]');
      return { vals: vals, value: sel.value, q: st.q, ql: st.ql, score: T.clauseScore('4.2.1'),
        beforeZero: before.zero, afterZero: after.zero, afterScored: after.scored,
        qtdCls: qtd ? qtd.className : '' };
    })()`);
    report('4.2.1 章节得分表通过真实下拉事件手选 0 分：0 分生效并归入已评价 0 分（不是未填写/自动分）',
      !!(r29zeroUi && r29zeroUi.vals && r29zeroUi.vals.indexOf('0') >= 0 &&
        r29zeroUi.value === '0' && r29zeroUi.q === 0 && r29zeroUi.ql === 'q' &&
        r29zeroUi.score === 0 && r29zeroUi.beforeZero === 0 && r29zeroUi.afterZero === 1 &&
        r29zeroUi.afterScored === 0),
      JSON.stringify(r29zeroUi));

    const r29stats = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var p0 = T.progressStats();
      var s0 = window.__gbSt('4.2.1');
      s0.q = '0'; s0.ql = 'q';
      var c2 = T.clause('4.2.2');
      var s1 = window.__gbSt('4.2.2');
      s1.q = String(c2.cap); s1.ql = 'q';
      var p1 = T.progressStats();
      return { p0: p0, p1: p1, cap: c2.cap };
    })()`);
    await run(`location.hash = '#/c/4'; true`);
    await new Promise(r => setTimeout(r, 100));
    await run(`location.hash = '#/'; true`);
    await new Promise(r => setTimeout(r, 260));
    const r29statsDom = await run(`(function(){
      return { stats: (document.getElementById('progStats') || {}).textContent || '',
        ctl: (document.getElementById('ctlProgress') || {}).textContent || '' };
    })()`);
    const statsTotal = r29stats && r29stats.p1 ? r29stats.p1.scoringTotal : -1;
    report('首页填写进度细分已得分/已评价 0 分/未填写/不参评，并单独显示控制项进度',
      !!(r29stats && r29stats.p0 && r29stats.p1 &&
        r29stats.p0.scored === 0 && r29stats.p0.zero === 0 && r29stats.p0.unfilled === r29stats.p0.scoringTotal &&
        r29stats.p0.controls === 45 && r29stats.p0.ctlPending === 45 && r29stats.p0.notes === 2 && r29stats.p0.na === 5 &&
        r29stats.p1.scored === 1 && r29stats.p1.zero === 1 && r29stats.p1.unfilled === statsTotal - 2 && r29stats.p1.na === 5 &&
        r29statsDom && /已得分\s*1\s*条/.test(r29statsDom.stats) && /已评价 0 分\s*1\s*条/.test(r29statsDom.stats) &&
        new RegExp('未填写\\s*' + (statsTotal - 2) + '\\s*条').test(r29statsDom.stats) && /不参评\s*5\s*条/.test(r29statsDom.stats) &&
        /控制项：达标\s*0\s*\/\s*45\s*条/.test(r29statsDom.ctl) && /待确认\s*45\s*条/.test(r29statsDom.ctl)),
      JSON.stringify({ r29stats, r29statsDom }));

    const r15stats = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var s = window.__gbSt('4.2.2');
      s.s = ['5', '', '']; s.q = '0'; s.ql = 'q';
      var out = { score: T.clauseScore('4.2.2'), raw: T.clauseRaw ? T.clauseRaw('4.2.2') : null,
        p: T.progressStats() };
      T.docNew();
      return out;
    })()`);
    report('#15 首页填写进度按实际生效分统计：4.2.2 明细 5 分、手选 0 分归入已评价 0 分，不再算作已得分',
      !!(r15stats && r15stats.score === 0 && r15stats.raw === 5 && r15stats.p &&
        r15stats.p.scored === 0 && r15stats.p.zero === 1 &&
        r15stats.p.unfilled === r15stats.p.scoringTotal - 1),
      JSON.stringify(r15stats));

    await run(`location.hash = '#/c/4'; true`);
    await new Promise(r => setTimeout(r, 280));
    const r29b = await run(`(function(){
      var T = window.__gbTest;
      var box = document.querySelector('.sub-tbl .seg[data-ctl="4.1.1"]');
      if (!box) return { err: 'no seg' };
      var hasU = !!box.querySelector('.seg-i[data-v="u"]'), hasY = !!box.querySelector('.seg-i[data-v="y"]'), hasN = !!box.querySelector('.seg-i[data-v="n"]');
      var uOn0 = box.querySelector('.seg-i[data-v="u"]').classList.contains('on-u');
      box.querySelector('.seg-i[data-v="y"]').click();
      var t1 = T.totals(), st1 = window.__gbSt('4.1.1').v;
      var yOn = box.querySelector('.seg-i[data-v="y"]').classList.contains('on-y');
      box.querySelector('.seg-i[data-v="u"]').click();
      var t2 = T.totals(), st2 = window.__gbSt('4.1.1').v;
      var uOn1 = box.querySelector('.seg-i[data-v="u"]').classList.contains('on-u');
      var meta = (document.querySelector('.ch-head .meta') || {}).textContent || '';
      return { hasU: hasU, hasY: hasY, hasN: hasN, uOn0: uOn0, yOn: yOn, st1: st1,
        ok1: t1.ctlOK, pend1: t1.ctlPending, st2: st2, ok2: t2.ctlOK, pend2: t2.ctlPending,
        uOn1: uOn1, meta: meta };
    })()`);
    report('章节页控制项三态可切换并实时刷新达标/待确认统计',
      !!(r29b && r29b.hasU && r29b.hasY && r29b.hasN && r29b.uOn0 && r29b.yOn &&
        r29b.st1 === 'y' && r29b.ok1 === 1 && r29b.pend1 === 44 &&
        r29b.st2 === '' && r29b.ok2 === 0 && r29b.pend2 === 45 && r29b.uOn1 &&
        /待确认/.test(r29b.meta)), JSON.stringify(r29b));

    const r29c = await run(`(function(){
      var T = window.__gbTest;
      var x = T.sanitizeState({ c: {
        '4.1.1': { ok: true }, '4.1.2': { ok: false },
        '4.1.3': { v: 'y' }, '4.1.4': { v: 'n' }
      } });
      return { a: x.c['4.1.1'].v, aok: x.c['4.1.1'].ok, b: x.c['4.1.2'].v,
        c: x.c['4.1.3'].v, d: x.c['4.1.4'].v };
    })()`);
    report('旧控制项记录迁移：显式达标/不达标保留，旧自动 ok:true 转待确认',
      !!(r29c && r29c.a === '' && r29c.aok === undefined && r29c.b === 'n' &&
        r29c.c === 'y' && r29c.d === 'n'), JSON.stringify(r29c));

    await run(`(function(){
      var s = window.__gbSt('7.1.1');
      s.ev = {}; s.s = []; s.v = '';
      window.__gbApplyClauseImport('7.1.1', '围护结构热工性能对比\\n外墙传热系数 0.70',
        'x.txt', { name: 'x.txt' }, { col: 5, scope: '' });
      location.hash = '#/c/7/7.1.1';
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r29d = await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.1.1');
      var tr = document.querySelector('tr[data-rk="b7"]');
      var cb = document.querySelector('[data-opts="t4_7_9_1"]');
      var out = {
        v: s.v || '', sat: s.ev.t4_7_9_1 || '', actual: s.ev.t4_7_5_1 || '',
        warn0: !!(tr && tr.classList.contains('t711-warn-row')),
        label: (tr && tr.querySelector('.cell-warn') || {}).textContent || ''
      };
      if (cb) cb.click();
      out.sat2 = s.ev.t4_7_9_1 ? 'checked' : '';
      out.warn1 = !!(tr && tr.classList.contains('t711-warn-row'));
      return out;
    })()`);
    report('7.1.1 缺参照值不自动勾选/不自动置达标，标黄提示人工核对',
      !!(r29d && r29d.v === '' && r29d.sat === '' && r29d.actual === '0.7' &&
        r29d.warn0 === true && /缺参照值/.test(r29d.label) &&
        r29d.sat2 === 'checked' && r29d.warn1 === false), JSON.stringify(r29d));

    await run(`(function(){
      var s = window.__gbSt('7.1.1');
      s.ev = {
        t4_7_5_1:'0.70', t4_7_6_1:'0.40', t4_7_8_1:'0.50',
        t4_19_5_1:'0.80', t4_19_8_1:'1.00',
        t4_20_6_1:'1.20', t4_20_8_1:'1.00'
      };
      s.v = ''; s.s = [];
      location.hash = '#/c/7';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 280));
    await run(`location.hash = '#/c/7/7.1.1'; true`);
    await new Promise(r => setTimeout(r, 300));
    const r29e = await run(`(function(){
      var s = window.__gbSt('7.1.1');
      var tr7 = document.querySelector('tr[data-rk="b7"]');
      var tr19 = document.querySelector('tr[data-rk="b19"]');
      var tr20 = document.querySelector('tr[data-rk="b20"]');
      function cell(tr, k) { var el = tr && tr.querySelector('[data-ek="' + k + '"]'); return el ? el.closest('td') : null; }
      var c7fail = cell(tr7, 't4_7_5_1'), c7pass = cell(tr7, 't4_7_6_1');
      var out = {
        rowFail: !!(tr7 && tr7.classList.contains('t711-fail-row')),
        rowWarn: !!(tr7 && tr7.classList.contains('t711-warn-row')),
        failCell: !!(c7fail && c7fail.classList.contains('t711-fail-cell')),
        passCell: !!(c7pass && c7pass.classList.contains('t711-fail-cell')),
        badge: ((tr7 && tr7.querySelector('td.td-cb .cell-warn') || {}).textContent || ''),
        badgeRed: !!(tr7 && tr7.querySelector('td.td-cb .cell-warn.cell-fail')),
        title: (c7fail && c7fail.getAttribute('title')) || '',
        cbTitle: (tr7 && tr7.querySelector('td.td-cb') ? tr7.querySelector('td.td-cb').getAttribute('title') : '') || '',
        r19Fail: !!(tr19 && tr19.classList.contains('t711-fail-row')),
        r20Fail: !!(tr20 && tr20.classList.contains('t711-fail-row')),
        r20Badge: ((tr20 && tr20.querySelector('.cell-warn')) || {}).textContent || ''
      };
      if (c7fail) {
        var ta = c7fail.querySelector('textarea');
        ta.value = '0.45';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      out.fixedRowFail = !!(tr7 && tr7.classList.contains('t711-fail-row'));
      out.fixedCell = !!(c7fail && c7fail.classList.contains('t711-fail-cell'));
      out.fixedBadge = ((tr7 && tr7.querySelector('td.td-cb .cell-warn')) || {}).textContent || '';
      s.ev.t4_7_5_1 = '0.70'; s.ev.t4_7_8_1 = '0.50'; s.ev.t4_7_9_1 = '';
      location.hash = '#/c/7';
      return out;
    })()`);
    await new Promise(r => setTimeout(r, 280));
    await run(`location.hash = '#/c/7/7.1.1'; true`);
    await new Promise(r => setTimeout(r, 300));
    const r29f = await run(`(function(){
      var tr7 = document.querySelector('tr[data-rk="b7"]');
      var cb = document.querySelector('[data-opts="t4_7_9_1"]');
      if (cb) cb.click();
      tr7 = document.querySelector('tr[data-rk="b7"]');
      return {
        checked: !!window.__gbSt('7.1.1').ev.t4_7_9_1,
        checkedButFail: !!(tr7 && tr7.classList.contains('t711-fail-row')) &&
          /不满足/.test(((tr7 && tr7.querySelector('.cell-warn')) || {}).textContent || '')
      };
    })()`);
    report('7.1.1 超标行/格标红并显示“不满足”，热阻按越大越好判断，改值后即时刷新',
      !!(r29e && r29e.rowFail && !r29e.rowWarn && r29e.failCell && !r29e.passCell &&
        r29e.badge === '不满足' && r29e.badgeRed && /大于参照值/.test(r29e.title) && /类型Ⅰ/.test(r29e.cbTitle) &&
        r29e.r19Fail && !r29e.r20Fail && r29e.r20Badge === '' &&
        r29e.fixedRowFail === false && r29e.fixedCell === false && r29e.fixedBadge === '' &&
        r29f && r29f.checked && r29f.checkedButFail), JSON.stringify({ a: r29e, b: r29f }));

    const r29g = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var s = window.__gbSt('7.1.1');
      s.ev = { t4_7_5_1:'0.70', t4_7_8_1:'0.50', t4_8_5_1:'0.40', t4_8_8_1:'0.50', t4_19_5_1:'0.80', t4_19_8_1:'1.00' };
      s.v = 'n'; s.s = [];
      var ck = T.exportPrecheck();
      var its = ck.items.filter(function(x){ return x.id === '7.1.1'; });
      return {
        n: its.length,
        titles: its.map(function(x){ return x.title; }),
        details: its.map(function(x){ return x.detail; }),
        anchors: its.map(function(x){ return x.anchor || ''; })
      };
    })()`);
    report('7.1.1 体检条目写明不满足的具体行/类型/实测与参照值并可定位首个不满足格',
      !!(r29g && r29g.n >= 2 &&
        r29g.details.every(function(d){ return /不满足 2 项/.test(d) && /外墙传热系数 K/.test(d) && /地面热阻 R/.test(d) && /实测 0\.7 大于参照值 0\.5/.test(d); }) &&
        r29g.anchors.every(function(a){ return a === 't711fail:t4_7_5_1'; })), JSON.stringify(r29g));

    await run(`(function(){
      location.hash = '#/c/7';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 280));
    await run(`location.hash = '#/c/7/7.1.1'; true`);
    await new Promise(r => setTimeout(r, 300));
    const r29h = await run(`(function(){
      var box = document.getElementById('t711FailBox');
      var jumps = box ? box.querySelectorAll('.t711-fail-jump') : [];
      var jumpTxt = Array.prototype.map.call(jumps, function(a){ return a.textContent; }).join('|');
      if (jumps.length) jumps[0].click();
      var tr7 = document.querySelector('tr[data-rk="b7"]');
      var td = tr7 ? tr7.querySelector('td.t711-flash-cell, td.t711-fail-cell') : null;
      return {
        count: jumps.length,
        jumpTxt: jumpTxt,
        jumpKey: jumps[0] ? jumps[0].getAttribute('data-t711-key') : '',
        flashRow: !!(tr7 && tr7.classList.contains('t711-flash-row')),
        flashCell: !!(tr7 && tr7.querySelector('td.t711-flash-cell')),
        failCell: !!(tr7 && tr7.querySelector('td.t711-fail-cell'))
      };
    })()`);
    report('7.1.1 页内不满足汇总条列出全部位置，点击条目闪烁定位到对应单元格',
      !!(r29h && r29h.count === 2 && /外墙传热系数 K/.test(r29h.jumpTxt) && /地面热阻 R/.test(r29h.jumpTxt) &&
        r29h.jumpKey === 't4_7_5_1' && r29h.flashRow && r29h.flashCell && r29h.failCell), JSON.stringify(r29h));

    const r29i = await run(`(function(){
      var btn = document.getElementById('btnCheck');
      if (btn) btn.click();
      var root = document.getElementById('pre');
      var opened0 = !!(root && !root.hidden);
      var item = root ? root.querySelector('.pre-main[data-pre-id="7.1.1"][data-pre-anchor]') : null;
      var anchor = item ? item.getAttribute('data-pre-anchor') : '';
      if (item) item.click();
      return { opened: opened0, anchor: anchor, closed: !!(root && root.hidden) };
    })()`);
    await new Promise(r => setTimeout(r, 260));
    const r29j = await run(`(function(){
      var tr7 = document.querySelector('tr[data-rk="b7"]');
      return {
        onClause: /7\\.1\\.1/.test(location.hash),
        flashRow: !!(tr7 && tr7.classList.contains('t711-flash-row')),
        flashCell: !!(tr7 && tr7.querySelector('td.t711-flash-cell'))
      };
    })()`);
    report('全报告体检点击 7.1.1 不达标条目进入条文后自动定位并闪烁首个不满足格',
      !!(r29i && r29i.opened && r29i.anchor === 't711fail:t4_7_5_1' && r29i.closed &&
        r29j && r29j.onClause && r29j.flashRow && r29j.flashCell), JSON.stringify({ a: r29i, b: r29j }));

    await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var s = window.__gbSt('5.2.11');
      s.ev = { m1_0: '500', m2_0: '250', m2_1: '' };
      location.hash = '#/c/5/5.2.11';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const r29k = await run(`(function(){
      var s = window.__gbSt('5.2.11');
      var pctEl = document.querySelector('#view [data-ek="m2_1"]');
      var out = {
        initPct: pctEl ? pctEl.value : '',
        pctRo: !!(pctEl && pctEl.hasAttribute('readonly')),
        initState: s.ev.m2_1 || ''
      };
      var aEl = document.querySelector('#view [data-ek="m1_0"]');
      if (aEl) { aEl.value = '1000'; aEl.dispatchEvent(new Event('input', { bubbles: true })); }
      out.afterA = pctEl ? pctEl.value : '';
      out.afterAState = s.ev.m2_1 || '';
      var bEl = document.querySelector('#view [data-ek="m2_0"]');
      if (bEl) { bEl.value = '41476.39'; bEl.dispatchEvent(new Event('input', { bubbles: true })); }
      out.afterB = pctEl ? pctEl.value : '';
      if (bEl) { bEl.value = ''; bEl.dispatchEvent(new Event('input', { bubbles: true })); }
      out.emptyB = pctEl ? pctEl.value : '';
      out.emptyState = s.ev.m2_1 || '';
      return out;
    })()`);
    report('5.2.11 可调节遮阳面积比例按两面积自动计算并只读，改面积即时同步，缺面积时清空',
      !!(r29k && r29k.initPct === '50' && r29k.initState === '50' && r29k.pctRo &&
        r29k.afterA === '25' && r29k.afterAState === '25' &&
        r29k.afterB === '100' && r29k.emptyB === '' && r29k.emptyState === ''), JSON.stringify(r29k));
  } catch (e) { report('控制项三态/7.1.1 缺参照值回归', false, String(e && e.message || e)); }

  /* 30. 导出前自动检查、控制项批量确认、识别后未更新得分与端到端导出 */
  try {
    const r30a = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var ck = T.exportPrecheck();
      var out = {
        errName: ck.errors.filter(function(x){ return /项目名称未填写/.test(x.title); }).length,
        pend: ck.errors.filter(function(x){ return x.cat === '控制项'; }).length,
        nItems: ck.items.length
      };
      document.getElementById('btnReport').click(); document.querySelector('#exportMenu [data-export="self"]').click();
      var pre = document.getElementById('pre');
      out.hidden = pre.hidden;
      out.goHidden = document.getElementById('preGo').hidden;
      out.hasName = /项目名称未填写/.test(pre.textContent || '');
      out.hasPending = /4\\.1\\.1 控制项待确认/.test(pre.textContent || '');
      out.sum = (document.getElementById('preSum') || {}).textContent || '';
      var it = pre.querySelector('[data-pre-id="4.1.1"]');
      if (it) it.click();
      out.closed = pre.hidden;
      out.hash = location.hash;
      return out;
    })()`);
    report('导出前检查：项目名称/待确认控制项阻断导出，弹层可点击跳条文',
      !!(r30a && r30a.errName === 1 && r30a.pend === 45 && r30a.hidden === false &&
        r30a.goHidden === true && r30a.hasName && r30a.hasPending &&
        /阻断 46/.test(r30a.sum) && r30a.closed === true && r30a.hash === '#/c/4/4.1.1'),
      JSON.stringify(r30a));

    await run(`location.hash = '#/'; true`);
    await new Promise(r => setTimeout(r, 260));
    const r30b = await run(`(function(){
      var T = window.__gbTest;
      var old = {
        app: 'gbrpt', v: 1,
        project: { name: '端到端导出测试项目', builder: '测试建设单位', partners: '测试参与单位',
          type: '住宅建筑', level: '基本级', brief: '端到端验收说明' },
        c: { '4.1.1': { ok: true }, '4.1.2': { ok: false } }
      };
      window.__gbApplyFile(JSON.stringify(old));
      document.getElementById('brand').click();
      var a = window.__gbSt('4.1.1').v, b = window.__gbSt('4.1.2').v;
      var before = T.totals();
      var btn = document.querySelector('[data-ctl-all="*"]');
      var had = !!btn;
      var oc = window.confirm; window.confirm = function(){ return true; };
      if (btn) btn.click();
      window.confirm = oc;
      var t = T.totals();
      var ck = T.exportPrecheck();
      var w412 = ck.items.filter(function(x){ return x.id === '4.1.2'; })[0] || null;
      return { a: a, b: b, had: had, ok0: before.ctlOK, p0: before.ctlPending, n0: before.ctlN,
        ok: t.ctlOK, p: t.ctlPending, n: t.ctlN,
        btnAfter: !!document.querySelector('[data-ctl-all="*"]'),
        w412: w412 ? { level: w412.level, title: w412.title } : null };
    })()`);
    report('旧档自动迁移为待确认后，首页批量设为达标且保留不达标；导出检查列出不达标控制项',
      !!(r30b && r30b.a === '' && r30b.b === 'n' && r30b.had === true &&
        r30b.ok0 === 0 && r30b.p0 === 44 && r30b.n0 === 1 &&
        r30b.ok === 44 && r30b.p === 0 && r30b.n === 1 && r30b.btnAfter === false &&
        r30b.w412 && r30b.w412.level === 'warn' && /不达标/.test(r30b.w412.title)),
      JSON.stringify(r30b));

    await run(`window.__gbTest.docNew()`);
    await new Promise(r => setTimeout(r, 260));
    const r30c = await run(`(function(){
      function set(sel, v){
        var el = document.querySelector(sel);
        if (!el) return false;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      var ok = {};
      ok.name = set('#view [data-p="name"]', '端到端导出测试项目');
      ok.lvl = set('#view [data-p="level"]', '二星级');
      ok.brief = set('#view [data-p="brief"]', '端到端验收说明');
      ok.builder = set('#view .mf-list[data-mf="builder"] input', '测试建设单位');
      ok.partners = set('#view .mf-list[data-mf="partners"] input', '测试参与单位');
      var oc = window.confirm; window.confirm = function(){ return true; };
      var btn = document.querySelector('[data-ctl-all="*"]');
      if (btn) btn.click();
      window.confirm = oc;
      var T = window.__gbTest;
      var s15 = window.__gbSt('7.2.15');
      s15.s = []; s15.s[6] = '4'; s15.s[7] = '4'; s15.q = '8'; s15.ql = 'q';
      var s41 = window.__gbSt('4.2.1');
      s41.s = ['6']; s41.q = ''; s41.ql = ''; s41.ev = {}; s41.mt = {}; s41.att = [];
      var s8 = window.__gbSt('7.2.8');
      s8.ev = { m1_0: '15', t2_3_2_1: '/', t2_3_3_1: '15' };
      s8.s = []; s8.tb728 = ['main']; s8.q = ''; s8.ql = ''; delete s8.recSnap;
      T.t728Rescore(s8);
      s8.ev.m1_0 = '5';
      var s711 = window.__gbSt('7.1.1'); s711.ev = {}; s711.s = []; s711.v = '';
      window.__gbApplyClauseImport('7.1.1', '围护结构热工性能对比\\n外墙传热系数 0.70 0.80',
        'x.txt', { name: 'x.txt' }, { col: 5, scope: '' });
      s711.v = 'y';   /* 模拟人工已确认控制项，后续检查参数被改后的新旧不一致 */
      s711.ev.t4_7_5_1 = '0.90';
      var ck = T.exportPrecheck();
      function find(id, re){
        return ck.items.filter(function(x){
          return (!id || x.id === id) && (!re || re.test(x.title));
        })[0] || null;
      }
      var out = { ok: ok };
      out.star = find('', /申报星级与计算星级不一致/);
      out.q = find('7.2.15', /手选得分与明细不一致/);
      out.miss = find('4.2.1', /缺少/);
      out.s8 = find('7.2.8', /不一致/);
      out.s711 = find('7.1.1', /不一致/);
      s41.ev = { x: 'ok' }; s41.mt = { x: true };
      var ck2 = T.exportPrecheck();
      out.missAfter = ck2.items.filter(function(x){ return x.id === '4.2.1'; })[0] || null;
      return out;
    })()`);
    report('导出前检查：星级、手选与明细、已得分缺少要点/材料、识别后数据修改未更新得分',
      !!(r30c && r30c.ok && r30c.ok.name && r30c.ok.lvl && r30c.ok.brief &&
        r30c.ok.builder && r30c.ok.partners && r30c.star && r30c.q &&
        /8/.test(r30c.q.detail) && /4/.test(r30c.q.detail) &&
        r30c.miss && /评价要点、证明材料/.test(r30c.miss.detail) &&
        r30c.s8 && /应得 6 分/.test(r30c.s8.detail) && /10 分/.test(r30c.s8.detail) &&
        r30c.s711 && /不满足限值/.test(r30c.s711.detail) && r30c.missAfter === null),
      JSON.stringify(r30c));

    /* 真实模板生成：提醒弹层点“仍然导出”后走 fillTemplate 落盘 */
    const e2eDocx = path.join(PROFILE, 'e2e-report.docx');
    let exportPayload = null;
    mocks.exportMock = async (payload) => {
      exportPayload = payload;
      const { fillTemplate } = require('../../desktop/docx-engine');
      const res = await fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), payload.fills || [], e2eDocx);
      return { ok: true, path: e2eDocx, filled: res.filled, skipped: res.skipped || 0 };
    };
    const r30d = await run(`(function(){
      document.getElementById('btnReport').click(); document.querySelector('#exportMenu [data-export="self"]').click();
      var pre = document.getElementById('pre');
      var go = document.getElementById('preGo');
      var out = { hidden: pre.hidden, goHidden: go.hidden,
        hasWarn: /识别后修改了数据|手选得分与明细不一致/.test(pre.textContent || '') };
      if (!go.hidden) go.click();
      out.closed = pre.hidden;
      return out;
    })()`);
    for (let i = 0; i < 50 && !(exportPayload && fs.existsSync(e2eDocx)); i++) {
      await new Promise(r => setTimeout(r, 150));
    }
    let docXmlOk = false, docSize = 0;
    if (fs.existsSync(e2eDocx)) {
      docSize = fs.statSync(e2eDocx).size;
      try {
        const JSZip = require('../../desktop/lib/jszip.min.js');
        const zip = await JSZip.loadAsync(fs.readFileSync(e2eDocx));
        const xml = await zip.file('word/document.xml').async('string');
        docXmlOk = srcHas(xml, "端到端导出测试项目") && srcRe(xml, /<w14:checkbox>/) &&
          (xml.match(/<w14:checkbox>/g) || []).length === 90 && !/<w:control\b/.test(xml);
      } catch (e) { docXmlOk = false; }
    }
    mocks.exportMock = null;
    report('端到端：旧档打开迁移→批量改状态→提醒确认→按模板导出 Word',
      !!(r30d && r30d.hidden === false && r30d.goHidden === false && r30d.hasWarn &&
        r30d.closed === true && exportPayload && /端到端导出测试项目/.test(exportPayload.fileName || '') &&
        docSize > 10000 && docXmlOk),
      JSON.stringify({ r30d: r30d, fileName: exportPayload && exportPayload.fileName,
        docSize: docSize, docXmlOk: docXmlOk }));
  } catch (e) { report('导出前检查/批量确认/端到端导出回归', false, String(e && e.message || e)); }

  /* 31. 识别来源追溯（条文级记录 + 折叠面板 + 人工修改提示） */
  try {
    await run(`window.__gbTest.docNew()`);
    const prov1 = await run(`(function(){
      var T = window.__gbTest, s = window.__gbSt('7.1.1');
      s.ev = {}; s.s = []; s.v = ''; delete s.recProv;
      var p1 = '第 1 页\\n封面', p2 = '第 2 页\\n围护结构热工性能对比\\n外墙传热系数 0.70 0.80', p3 = '第 3 页\\n附表';
      var text = [p1, p2, p3].join('\\n\\n');
      var starts = [0, p1.length + 2, p1.length + 2 + p2.length + 2];
      window.__gbApplyClauseImport('7.1.1', text, '围护结构计算书.pdf', { kind: 'pdf', pages: 3, pageStarts: starts }, { col: 5, scope: '' });
      var rec = (s.recProv || [])[0] || {};
      location.hash = '#/c/7/7.1.1';
      return { n: (s.recProv || []).length, name: rec.name, page: rec.page, pages: rec.pages, mode: rec.mode, kind: rec.kind,
        ex: rec.excerpt || '', basis: (rec.basis || []).length, snapD: !!rec.snapData, snapS: !!rec.snapScore, count: rec.count };
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const prov2 = await run(`(function(){
      var T = window.__gbTest, box = document.querySelector('.prov[data-prov="7.1.1"]'), s = window.__gbSt('7.1.1');
      var before = box ? {
        summary: (box.querySelector('summary') || {}).textContent || '',
        kind: (box.querySelector('.prov-kind') || {}).textContent || '',
        meta: (box.querySelector('.prov-meta') || {}).textContent || '',
        ex: (box.querySelector('.prov-ex') || {}).textContent || '',
        basis: box.querySelectorAll('.prov-basis li').length,
        mod: (box.querySelector('[data-prov-d]') || {}).textContent || '',
        score: (box.querySelector('[data-prov-s]') || {}).textContent || ''
      } : null;
      s.ev.t4_7_5_1 = '0.90';
      T.touch();
      var afterMod = box ? ((box.querySelector('[data-prov-d]') || {}).textContent || '') : '';
      var p1 = '第 1 页\\n围护结构热工性能对比\\n外墙传热系数 0.65 0.80';
      window.__gbApplyClauseImport('7.1.1', p1, '模型识别.pdf（模型）', { kind: 'pdf', pages: 1, pageStarts: [0] }, { col: 6, scope: '' });
      var recs = s.recProv || [], modelRec = recs[0] || {};
      var fake = { c: { '7.1.1': { recProv: [] } } };
      for (var i = 0; i < 8; i++) fake.c['7.1.1'].recProv.push({ time: Date.now() - i, name: 'x' + i, mode: 'local', page: 1, pages: 2, excerpt: 'e' + i, basis: ['b'], count: 1, snapData: 'd', snapScore: 's' });
      T.sanitizeState(fake);
      var capped = fake.c['7.1.1'].recProv.length;
      window.__gbClearIA('7.1.1');
      var cleared = !window.__gbSt('7.1.1').recProv;
      return { before: before, afterMod: afterMod, recs: recs.length, modelMode: modelRec.mode || '', modelName: modelRec.name || '', capped: capped, cleared: cleared };
    })()`);
    report('识别来源：记录来源文件/时间/方式/页码/片段/依据并随条文展示，人工改后标出',
      !!(prov1 && prov1.n === 1 && prov1.name === '围护结构计算书.pdf' && prov1.page === 2 && prov1.pages === 3 &&
        prov1.mode === 'local' && prov1.kind === 'pdf' && /围护结构|外墙/.test(prov1.ex) && prov1.basis > 0 &&
        prov1.snapD && prov1.snapS && prov1.count > 0 &&
        prov2 && prov2.before && /识别来源/.test(prov2.before.summary) && /本地规则/.test(prov2.before.kind) &&
        /第 2 页/.test(prov2.before.meta) && /数据与识别时一致/.test(prov2.before.meta) && /得分\/判定与识别时一致/.test(prov2.before.meta) &&
        /围护结构|外墙/.test(prov2.before.ex) && prov2.before.basis > 0 && /已人工修改/.test(prov2.afterMod) &&
        prov2.recs === 2 && prov2.modelMode === 'model' && prov2.modelName === '模型识别.pdf' &&
        prov2.capped === 6 && prov2.cleared === true),
      JSON.stringify({ prov1, prov2 }));
  } catch (e) { report('识别来源追溯回归', false, String(e && e.message || e)); }

  /* 32. 自动保存状态机：区分正在保存/已存本机/已保存到项目文件/保存失败/临时窗口 */
  try {
    /* 32a. 副窗口（local:true）：启动即提示“关闭即丢”，编辑后先“正在保存”，flush 后仍不能显示“已存本机” */
    await run(`window.__gbTest.docNew()`);
    await new Promise(r => setTimeout(r, 380));
    const tempBoot = await run(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
    const tempImmediate = await run(`(function(){ window.__gbTest.touch(); var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
    await new Promise(r => setTimeout(r, 380));
    const tempAfter = await run(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
    report('副窗口存档：显示临时窗口·关闭即丢，编辑中显示正在保存，落盘后不冒充已存本机',
      !!(tempBoot && tempBoot.text === '临时窗口·关闭即丢' && /关闭后不会恢复/.test(tempBoot.title) &&
        tempImmediate && tempImmediate.text === '正在保存' && tempAfter && tempAfter.text === '临时窗口·关闭即丢'),
      JSON.stringify({ tempBoot, tempImmediate, tempAfter }));

    /* 32b. 主窗口异步存档：延迟成功/失败与并发序号 */
    let patchCalls = [], patchResolvers = [];
    mocks.autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    mocks.autoPatchMock = (e, patch) => new Promise(res => { patchCalls.push(patch); patchResolvers.push(res); });
    const w2 = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'temp:gb-regress-w2',
        preload: path.join(ROOT, 'desktop', 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true
      }
    });
    const run2 = async (code) => {
      try { return await w2.webContents.executeJavaScript(code, true); }
      catch (e) { return { __err: String((e && e.message) || e) }; }
    };
    try {
      await w2.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      await new Promise(r => setTimeout(r, 1300));
      const initTag = await run2(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
      const s1 = await run2(`(function(){ var s = window.__gbSt('7.1.1'); s.ev = s.ev || {}; s.ev.__auto = 'A1'; window.__gbTest.touch(); var e = document.getElementById('saveTag'); return e.textContent; })()`);
      for (let i = 0; i < 50 && patchCalls.length < 1; i++) await new Promise(r => setTimeout(r, 20));
      const pending1 = await run2(`document.getElementById('saveTag').textContent`);
      await run2(`(function(){ var s = window.__gbSt('7.1.1'); s.ev.__auto = 'A2'; window.__gbTest.touch(); })()`);
      for (let i = 0; i < 50 && patchCalls.length < 2; i++) await new Promise(r => setTimeout(r, 20));
      const pending2 = await run2(`document.getElementById('saveTag').textContent`);
      if (patchResolvers[0]) patchResolvers[0]({ ok: true });
      await new Promise(r => setTimeout(r, 50));
      const afterOldOk = await run2(`document.getElementById('saveTag').textContent`);
      if (patchResolvers[1]) patchResolvers[1]({ ok: false, error: '模拟写盘失败' });
      await new Promise(r => setTimeout(r, 50));
      const errTag = await run2(`(function(){ var e = document.getElementById('saveTag'); var b = e.querySelector('[data-auto-retry]'); var rc = b ? b.getBoundingClientRect() : null; return { text: e.textContent, html: e.innerHTML, cls: e.className, title: e.title,
        hasBtn: !!b, btnW: rc ? Math.round(rc.width) : 0, btnH: rc ? Math.round(rc.height) : 0 }; })()`);
      await run2(`(function(){ var b = document.querySelector('#saveTag [data-auto-retry]'); if (b) b.click(); return !!b; })()`);
      for (let i = 0; i < 50 && patchCalls.length < 3; i++) await new Promise(r => setTimeout(r, 20));
      if (patchResolvers[2]) patchResolvers[2]({ ok: false, error: '重试仍失败' });
      await new Promise(r => setTimeout(r, 60));
      const retryFailTag = await run2(`(function(){ var e = document.getElementById('saveTag'); var b = e.querySelector('[data-auto-retry]'); return { text: e.textContent, cls: e.className, title: e.title, hasBtn: !!b, btnDisabled: !!(b && b.disabled) }; })()`);
      await run2(`(function(){ var b = document.querySelector('#saveTag [data-auto-retry]'); if (b) b.click(); return !!b; })()`);
      for (let i = 0; i < 50 && patchCalls.length < 4; i++) await new Promise(r => setTimeout(r, 20));
      if (patchResolvers[3]) patchResolvers[3]({ ok: true });
      await new Promise(r => setTimeout(r, 60));
      const okTag = await run2(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title, cls: e.className, html: e.innerHTML, toast: (document.getElementById('toast') || {}).textContent || '' }; })()`);
      report('主窗口异步存档：写盘前保持正在保存，旧请求不覆盖新状态；失败显示“自动存档失败，请立即手动保存”与重试按钮，重试失败仍提示，重试成功恢复草稿状态',
        !!(initTag && initTag.text === '新报告 · 未保存到文件' && /新报告/.test(initTag.title || '') &&
          s1 === '正在保存' && pending1 === '正在保存' && patchCalls.length >= 4 && pending2 === '正在保存' &&
          afterOldOk === '正在保存' && errTag && /自动存档失败，请立即手动保存/.test(errTag.text) && /重试/.test(errTag.text) &&
          /\berr\b/.test(errTag.cls) && /模拟写盘失败/.test(errTag.title) && errTag.hasBtn && errTag.btnW > 0 && errTag.btnH > 0 &&
          retryFailTag && /自动存档失败，请立即手动保存/.test(retryFailTag.text) && /重试仍失败/.test(retryFailTag.title) && retryFailTag.hasBtn && !retryFailTag.btnDisabled &&
          okTag && okTag.text === '尚未保存到文件' && /还没有对应的 \.gbr 文件/.test(okTag.title) && !/data-auto-retry/.test(okTag.html) && /自动存档已恢复/.test(okTag.toast)),
        JSON.stringify({ initTag, s1, pending1, pending2, afterOldOk, errTag, retryFailTag, okTag, calls: patchCalls.length }));
    } finally {
      try { if (!w2.isDestroyed()) w2.destroy(); } catch (e) { }
      mocks.autoGetMock = null; mocks.autoPatchMock = null;
    }
  } catch (e) { report('自动保存状态机回归', false, String(e && e.message || e)); }

  /* 33. 星级一致性：控制项未确认/不达标暂不能评定，手动采用计算等级，导出检查可同步 */
  try {
    await run(`window.__gbTest.docNew(); location.hash='#/';`);
    await new Promise(r => setTimeout(r, 320));
    const r33 = await run(`(function(){
      function set(sel, v){
        var el = document.querySelector(sel);
        if (!el) return false;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      function hint(){ var e = document.getElementById('gradeHint'); return e ? e.textContent : ''; }
      var out = {};
      out.hint0 = hint();
      out.sync0 = document.querySelectorAll('#gradeHint [data-sync-level]').length;
      out.setBasic = set('#view [data-p="level"]', '基本级');
      out.hintBasic = hint();
      var ck = window.__gbTest.exportPrecheck();
      var stItem = ck.items.filter(function(x){ return x.cat === '申报星级'; })[0] || {};
      out.stTitle = stItem.title || '';
      out.stAct = stItem.action || '';
      out.stDetail = stItem.detail || '';
      var gi = window.__gbTest.calcGradeInfo;
      out.mPending = gi({ ctlPending: 2, ctlN: 0, finalStar: 0, fails: [] });
      out.mFail = gi({ ctlPending: 0, ctlN: 1, finalStar: 0, fails: [] });
      out.mBasic = gi({ ctlPending: 0, ctlN: 0, finalStar: 0, fails: ['需≥30'] });
      out.mStar = gi({ ctlPending: 0, ctlN: 0, finalStar: 2, fails: [] });
      var oc = window.confirm; window.confirm = function(){ return true; };
      var bulk = document.querySelector('[data-ctl-all="*"]'); if (bulk) bulk.click();
      window.confirm = oc;
      out.hintMatched = hint();
      out.setOne = set('#view [data-p="level"]', '一星级');
      out.hintHigh = hint();
      out.syncHigh = document.querySelectorAll('#gradeHint [data-sync-level]').length;
      document.getElementById('btnReport').click(); document.querySelector('#exportMenu [data-export="self"]').click();
      var pre = document.getElementById('pre');
      out.preHidden = pre.hidden;
      out.preHasAct = document.querySelectorAll('#pre [data-pre-action="sync-level"]').length;
      var actBtn = document.querySelector('#pre [data-pre-action="sync-level"]');
      if (actBtn) actBtn.click();
      var sel = document.querySelector('#view [data-p="level"]');
      out.selAfter = sel ? sel.value : '';
      out.hintAfterSync = hint();
      var ck2 = window.__gbTest.exportPrecheck();
      out.starAfter = ck2.items.filter(function(x){ return x.cat === '申报星级'; }).length;
      out.preTextAfter = (document.getElementById('preBody') || {}).textContent || '';
      return out;
    })()`);
    report('星级一致性：控制项未全部达标暂不能评定，首页与导出检查均支持手动采用计算等级',
      !!(r33 && /暂不能评定/.test(r33.hint0) && r33.sync0 === 0 && r33.setBasic &&
        /暂不能评定/.test(r33.hintBasic) && /当前填写：基本级/.test(r33.hintBasic) &&
        r33.stTitle === '当前数据暂不能评定等级' && !r33.stAct && /待确认/.test(r33.stDetail) &&
        r33.mPending && r33.mPending.valid === false && r33.mFail && r33.mFail.valid === false &&
        r33.mBasic && r33.mBasic.valid && r33.mBasic.label === '基本级' &&
        r33.mStar && r33.mStar.valid && r33.mStar.rank === 2 &&
        /与填写一致/.test(r33.hintMatched) && r33.setOne && /高于按当前数据可达到的等级/.test(r33.hintHigh) &&
        r33.syncHigh === 1 && r33.preHidden === false && r33.preHasAct >= 1 &&
        r33.selAfter === '基本级' && /与填写一致/.test(r33.hintAfterSync) &&
        r33.starAfter === 0 && !/申报星级与计算星级不一致/.test(r33.preTextAfter)),
      JSON.stringify(r33));
  } catch (e) { report('星级一致性回归', false, String(e && e.message || e)); }

  /* 34. 历史报告导入：入口、预览确认、新标签导入、覆盖导入 */
  try {
    const importedDocx = path.join(PROFILE, 'e2e-report.docx');
    mocks.pickReportMock = async (filePath) => {
      const target = filePath || importedDocx;
      if (!fs.existsSync(target)) return { ok: false, error: '缺少测试报告' };
      const JSZip = require('../../desktop/lib/jszip.min.js');
      const zip = await JSZip.loadAsync(fs.readFileSync(target));
      const f = zip.file('word/document.xml');
      if (!f) return { ok: false, error: 'missing xml' };
      return { ok: true, path: target, xml: await f.async('string') };
    };
    await run(`window.__gbTest.docNew(); location.hash = '#/';`);
    await new Promise(r => setTimeout(r, 320));
    await run(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      el.value = '当前项目-保留'; el.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btnImportReport').click();
    })()`);
    for (let i = 0; i < 60; i++) {
      const open = await run(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    const impPrev = await run(`(function(){
      var root = document.getElementById('impPreview');
      return {
        hidden: root.hidden,
        text: root.textContent || '',
        curName: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        newLabel: (document.getElementById('ipvNew') || {}).textContent || '',
        okLabel: (document.getElementById('ipvOk') || {}).textContent || ''
      };
    })()`);
    await run(`document.getElementById('ipvCancel').click()`);
    const impCancel = await run(`(function(){
      return { hidden: document.getElementById('impPreview').hidden,
        curName: (document.querySelector('#view [data-p="name"]') || {}).value || '' };
    })()`);
    const beforeDocs = await run(`window.__gbTest.docList()`);
    await run(`document.getElementById('btnImportReport').click()`);
    for (let i = 0; i < 60; i++) {
      const open = await run(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    await run(`document.getElementById('ipvNew').click()`);
    await new Promise(r => setTimeout(r, 420));
    const impNew = await run(`(function(){
      var list = window.__gbTest.docList();
      return { docs: list, curName: (document.querySelector('#view [data-p="name"]') || {}).value || '' };
    })()`);
    const oldIdx = beforeDocs.filter(function (d) { return d.active; })[0].i;
    await run(`window.__gbTest.docSwitch(${oldIdx})`);
    await new Promise(r => setTimeout(r, 350));
    const impBack = await run(`(function(){
      var list = window.__gbTest.docList();
      return { docs: list, curName: (document.querySelector('#view [data-p="name"]') || {}).value || '' };
    })()`);
    await run(`document.getElementById('btnImportReport').click()`);
    for (let i = 0; i < 60; i++) {
      const open = await run(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    await run(`document.getElementById('ipvOk').click()`);
    await new Promise(r => setTimeout(r, 350));
    const impOverwrite = await run(`(function(){
      var list = window.__gbTest.docList();
      return { docs: list, curName: (document.querySelector('#view [data-p="name"]') || {}).value || '' };
    })()`);
    mocks.pickReportMock = async () => ({ ok: true, path: '历史报告.pdf', pdfText: '项目名称：PDF历史项目\\n' });
    await run(`document.getElementById('btnImportReport').click()`);
    for (let i = 0; i < 60; i++) {
      const open = await run(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    const impPdf = await run(`(function(){
      var root = document.getElementById('impPreview');
      var out = { text: root.textContent || '', okLabel: (document.getElementById('ipvOk') || {}).textContent || '' };
      document.getElementById('ipvCancel').click();
      return out;
    })()`);
    mocks.pickReportMock = null;
    report('历史报告导入：首页入口、先预览再确认，支持导入到新标签和覆盖当前报告',
      !!(impPrev && impPrev.hidden === false && /e2e-report\.docx/.test(impPrev.text) &&
        /Word 完整报告/.test(impPrev.text) && /端到端导出测试项目/.test(impPrev.text) &&
        /当前项目-保留/.test(impPrev.text) && /完整覆盖提醒/.test(impPrev.text) &&
        /导入到新标签/.test(impPrev.newLabel) && /覆盖当前报告/.test(impPrev.okLabel) &&
        impPrev.curName === '当前项目-保留' &&
        impCancel && impCancel.hidden === true && impCancel.curName === '当前项目-保留' &&
        beforeDocs && beforeDocs.length >= 1 &&
        impNew && impNew.docs.length === beforeDocs.length + 1 &&
        impNew.curName === '端到端导出测试项目' &&
        impNew.docs.filter(function (d) { return d.name === '当前项目-保留'; }).length === 1 &&
        impBack && impBack.curName === '当前项目-保留' &&
        impOverwrite && impOverwrite.docs.length === beforeDocs.length + 1 &&
        impOverwrite.curName === '端到端导出测试项目' &&
        impPdf && /PDF 文字版/.test(impPdf.text) && /部分合并提醒/.test(impPdf.text) &&
        /合并到当前报告/.test(impPdf.okLabel)),
      JSON.stringify({ impPrev, impCancel, beforeLen: beforeDocs && beforeDocs.length,
        impNewLen: impNew && impNew.docs.length, impNewName: impNew && impNew.curName,
        impBackName: impBack && impBack.curName, impOverwriteName: impOverwrite && impOverwrite.curName,
        pdfLabel: impPdf && impPdf.okLabel }));
  } catch (e) { report('历史报告导入回归', false, String(e && e.message || e)); }

  /* 35. 手动填写保护：已有/人工修改内容覆盖前对比，可取消、只填空格或覆盖；多文件拖入只填空格 */
  try {
    await run(`(function(){
      window.__gbTest.docNew();
      var s = window.__gbSt('6.1.3');
      s.ev = { t8_0_2_1: '88' };
      window.__gbTest.touch();
      location.hash = '#/c/6/6.1.3';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 380));
    const c35a = await run(`(function(){
      var txt = '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 30 辆，采用地下停车库。';
      window.__lastGuard = null;
      window.__gbApplyGuarded('6.1.3', txt, 'new.txt', { kind: 'txt' }, { replace: true, col: 5, scope: '' },
        function(res, mode){ window.__lastGuard = { mode: mode, n: res ? res.n : -1 }; });
      var root = document.getElementById('impConflict'), s = window.__gbSt('6.1.3');
      return {
        hidden: root.hidden, title: document.getElementById('cfTitle').textContent,
        sum: document.getElementById('cfSum').textContent, body: document.getElementById('cfBody').textContent,
        old: s.ev.t8_0_2_1 || '', ctl: s.ev.t8_0_1_1 || '', last: window.__lastGuard,
        keep: document.getElementById('cfKeep').textContent, over: document.getElementById('cfOverwrite').textContent
      };
    })()`);
    const c35b = await run(`(function(){
      document.getElementById('cfCancel').click();
      var s = window.__gbSt('6.1.3');
      return { hidden: document.getElementById('impConflict').hidden, old: s.ev.t8_0_2_1 || '',
        ctl: s.ev.t8_0_1_1 || '', last: window.__lastGuard };
    })()`);
    const c35c = await run(`(function(){
      var txt = '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 30 辆，采用地下停车库。';
      window.__lastGuard = null;
      window.__gbApplyGuarded('6.1.3', txt, 'new.txt', { kind: 'txt' }, { replace: true, col: 5, scope: '' },
        function(res, mode){ window.__lastGuard = { mode: mode, n: res ? res.n : -1 }; });
      var shown = !document.getElementById('impConflict').hidden;
      document.getElementById('cfKeep').click();
      var s = window.__gbSt('6.1.3');
      return { shown: shown, hidden: document.getElementById('impConflict').hidden, old: s.ev.t8_0_2_1 || '',
        ctl: s.ev.t8_0_1_1 || '', ev: s.ev.t8_1_2_1 || '', last: window.__lastGuard };
    })()`);
    const c35d = await run(`(function(){
      var s = window.__gbSt('6.1.3');
      s.ev.t8_0_2_1 = '77'; window.__gbTest.touch();
      var txt = '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 30 辆，采用地下停车库。';
      window.__lastGuard = null;
      window.__gbApplyGuarded('6.1.3', txt, 'new2.txt', { kind: 'txt' }, { replace: true, col: 5, scope: '' },
        function(res, mode){ window.__lastGuard = { mode: mode, n: res ? res.n : -1 }; });
      var root = document.getElementById('impConflict');
      var title = document.getElementById('cfTitle').textContent, body = document.getElementById('cfBody').textContent;
      var before = window.__gbSt('6.1.3').ev.t8_0_2_1 || '';
      document.getElementById('cfOverwrite').click();
      return { title: title, body: body, before: before, after: window.__gbSt('6.1.3').ev.t8_0_2_1 || '',
        last: window.__lastGuard, hidden: root.hidden };
    })()`);
    await run(`(function(){
      window.__gbTest.docNew();
      var s = window.__gbSt('6.1.3');
      s.ev = { t8_0_2_1: '88' };
      window.__gbTest.touch();
      location.hash = '#/c/6/6.1.3';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 350));
    const c35e = await run(`(async function(){
      function fake(list){ return { readDocs: function(){ return Promise.resolve({ files: list }); } }; }
      function f(t, n){ return { ok: true, text: t, name: n, path: '/tmp/' + n }; }
      var a = '本项目总停车数 110 辆，无障碍停车位 2 辆，充电桩停车位 33 辆，采用地下停车库。';
      var b = '本项目总停车数 120 辆，无障碍停车位 3 辆，充电桩停车位 36 辆，采用地下停车库。';
      await window.__gbDropMany('6.1.3', ['/a', '/b'], '', fake([f(a, 'a.txt'), f(b, 'b.txt')]));
      var s = window.__gbSt('6.1.3');
      return { old: s.ev.t8_0_2_1 || '', ctl: s.ev.t8_0_1_1 || '', acc: s.ev.t8_2_2_1 || '',
        modal: document.getElementById('impConflict').hidden };
    })()`);
    report('手动填写保护：覆盖前对比新旧值，可取消/只填空格/覆盖，多文件拖入只填空格不覆盖原值',
      !!(c35a && c35a.hidden === false && /识别会覆盖已有内容/.test(c35a.title) &&
        /1 项/.test(c35a.sum) && /88/.test(c35a.body) && /100/.test(c35a.body) &&
        c35a.old === '88' && !c35a.ctl && !c35a.last && /只填空格/.test(c35a.keep) && /覆盖并导入/.test(c35a.over) &&
        c35b && c35b.hidden === true && c35b.old === '88' && !c35b.ctl && c35b.last && c35b.last.mode === 'cancel' &&
        c35c && c35c.shown === true && c35c.hidden === true && c35c.old === '88' && c35c.ctl === '100' &&
        c35c.ev === '30' && c35c.last && c35c.last.mode === 'keep' &&
        c35d && /含人工修改/.test(c35d.title) && /77/.test(c35d.body) && c35d.before === '77' &&
        c35d.after === '100' && c35d.hidden === true && c35d.last && c35d.last.mode === 'overwrite' &&
        c35e && c35e.old === '88' && c35e.ctl === '110' && c35e.acc === '2' && c35e.modal === true),
      JSON.stringify({ c35a, c35b, c35c, c35d, c35e }));
  } catch (e) { report('手动填写保护回归', false, String(e && e.message || e)); }

  /* 36. 全报告一键体检：独立入口、复用导出前检查、可跳条目、通过时显示未发现问题 */
  try {
    await run(`window.__gbTest.docNew(); location.hash = '#/'; true`);
    await new Promise(r => setTimeout(r, 320));
    const c36a = await run(`(function(){
      document.getElementById('btnCheck').click();
      var root = document.getElementById('pre');
      return {
        hidden: root.hidden, title: document.getElementById('preTitle').textContent,
        sum: document.getElementById('preSum').textContent, goHidden: document.getElementById('preGo').hidden,
        back: document.getElementById('preBack').textContent, body: document.getElementById('preBody').textContent,
        hasName: !!document.querySelector('#preBody [data-pre-focus="name"]'),
        hasClause: !!document.querySelector('#preBody [data-pre-id]')
      };
    })()`);
    const c36b = await run(`(function(){
      var b = document.querySelector('#preBody [data-pre-focus="name"]');
      if (b) b.click();
      return !!b;
    })()`);
    await new Promise(r => setTimeout(r, 300));
    const c36c = await run(`(function(){
      return { hidden: document.getElementById('pre').hidden,
        active: (document.activeElement && document.activeElement.getAttribute('data-p')) || '',
        hash: location.hash };
    })()`);
    const c36d = await run(`(function(){
      function set(sel, v){
        var el = document.querySelector(sel);
        if (!el) return false;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      var ok = {};
      ok.name = set('#view [data-p="name"]', '体检测试项目');
      ok.type = set('#view [data-p="type"]', '住宅建筑');
      ok.lvl = set('#view [data-p="level"]', '基本级');
      ok.brief = set('#view [data-p="brief"]', '体检测试说明');
      ok.builder = set('#view .mf-list[data-mf="builder"] input', '测试建设单位');
      ok.partners = set('#view .mf-list[data-mf="partners"] input', '测试参与单位');
      var oc = window.confirm; window.confirm = function(){ return true; };
      var bulk = document.querySelector('[data-ctl-all="*"]');
      if (bulk) bulk.click();
      window.confirm = oc;
      var ck = window.__gbTest.exportPrecheck();
      document.getElementById('btnCheck').click();
      return {
        ok: ok, items: ck.items.map(function(x){ return x.title; }),
        hidden: document.getElementById('pre').hidden,
        title: document.getElementById('preTitle').textContent,
        body: document.getElementById('preBody').textContent,
        goHidden: document.getElementById('preGo').hidden,
        back: document.getElementById('preBack').textContent
      };
    })()`);
    await run(`document.getElementById('preBack').click(); true`);
    const c36e = await run(`document.getElementById('pre').hidden`);
    report('全报告体检：顶栏独立入口复用导出前检查，非导出模式不显示仍然导出，可跳条目，无问题显示通过',
      !!(c36a && c36a.hidden === false && /全报告体检/.test(c36a.title) && /需处理/.test(c36a.sum) &&
        c36a.goHidden === true && c36a.back === '关闭' && /项目名称未填写/.test(c36a.body) &&
        c36a.hasName === true && c36a.hasClause === true &&
        c36b === true && c36c && c36c.hidden === true && c36c.hash === '#/' && c36c.active === 'name' &&
        c36d && c36d.ok && c36d.ok.name && c36d.ok.type && c36d.ok.builder && c36d.ok.partners && c36d.ok.brief && c36d.ok.lvl &&
        c36d.items.length === 0 && c36d.hidden === false && /全报告体检：未发现问题/.test(c36d.title) &&
        /没有发现/.test(c36d.body) && c36d.goHidden === true && c36d.back === '关闭' &&
        c36e === true),
      JSON.stringify({ c36a, c36b, c36c, c36d, c36e }));
  } catch (e) { report('全报告体检回归', false, String(e && e.message || e)); }

  /* 37. 智能识别保护：模型直填与纯本地引擎都先对比新旧值，支持取消/只填空格/覆盖 */
  try {
    await run(`(function(){
      window.__gbTest.docNew();
      var s = window.__gbSt('6.1.4');
      s.ev = { m4_0: '50' };
      window.__gbTest.touch();
      location.hash = '#/c/6/6.1.4';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 360));
    const aiItem = `{ clause: '6.1.4',
      fields: { '适宜采用自行车作为交通工具': '是', '自行车停车位数量': 120, '规划条件中要求的数量': 100 } }`;
    const c37a = await run(`(function(){
      window.__aiResult = null;
      window.__gbAIApplyItems([${aiItem}], 'model.pdf', '自行车停车位 120 个', 'fk1', {}, {})
        .then(function(r){ window.__aiResult = r; });
      var root = document.getElementById('impConflict'), s = window.__gbSt('6.1.4');
      return {
        hidden: root.hidden, title: document.getElementById('cfTitle').textContent,
        sum: document.getElementById('cfSum').textContent, body: document.getElementById('cfBody').textContent,
        over: document.getElementById('cfOverwrite').textContent,
        old: s.ev.m4_0 || '', plan: s.ev.m5_0 || '', res: window.__aiResult
      };
    })()`);
    const c37b = await run(`(async function(){
      document.getElementById('cfCancel').click();
      await new Promise(function(r){ setTimeout(r, 180); });
      var s = window.__gbSt('6.1.4');
      return { hidden: document.getElementById('impConflict').hidden, old: s.ev.m4_0 || '',
        plan: s.ev.m5_0 || '', res: window.__aiResult };
    })()`);
    const c37c = await run(`(async function(){
      window.__aiResult = null;
      window.__gbAIApplyItems([${aiItem}], 'model.pdf', '自行车停车位 120 个', 'fk1', {}, {})
        .then(function(r){ window.__aiResult = r; });
      var shown = !document.getElementById('impConflict').hidden;
      document.getElementById('cfKeep').click();
      await new Promise(function(r){ setTimeout(r, 200); });
      var s = window.__gbSt('6.1.4'), pv = (s.recProv || [])[0] || {};
      return { shown: shown, hidden: document.getElementById('impConflict').hidden, old: s.ev.m4_0 || '',
        plan: s.ev.m5_0 || '', res: window.__aiResult,
        note: pv.note || '', count: pv.count || 0 };
    })()`);
    const c37d = await run(`(async function(){
      var s = window.__gbSt('6.1.4');
      s.ev.m4_0 = '77'; window.__gbTest.touch();
      window.__aiResult = null;
      window.__gbAIApplyItems([${aiItem}], 'model2.pdf', '自行车停车位 120 个', 'fk2', {}, {})
        .then(function(r){ window.__aiResult = r; });
      var title = document.getElementById('cfTitle').textContent;
      var body = document.getElementById('cfBody').textContent;
      var before = window.__gbSt('6.1.4').ev.m4_0 || '';
      document.getElementById('cfOverwrite').click();
      await new Promise(function(r){ setTimeout(r, 200); });
      return { title: title, body: body, before: before, after: window.__gbSt('6.1.4').ev.m4_0 || '',
        hidden: document.getElementById('impConflict').hidden, res: window.__aiResult };
    })()`);
    await run(`(function(){
      window.__gbTest.docNew();
      var s = window.__gbSt('6.1.3');
      s.ev = { t8_0_2_1: '88' };
      window.__gbTest.touch();
      location.hash = '#/c/6/6.1.3';
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 360));
    const c37e = await run(`(async function(){
      window.__aiLocal = null;
      var txt = '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 30 辆，采用地下停车库。';
      window.__gbAIGuardedLocal(txt, 'local.txt', { kind: 'txt' }, function(){ return true; })
        .then(function(r){ window.__aiLocal = r; });
      var shown = !document.getElementById('impConflict').hidden;
      var title = document.getElementById('cfTitle').textContent;
      document.getElementById('cfKeep').click();
      await new Promise(function(r){ setTimeout(r, 220); });
      var s = window.__gbSt('6.1.3');
      return { shown: shown, title: title, old: s.ev.t8_0_2_1 || '', lim: s.ev.t8_0_1_1 || '',
        res: window.__aiLocal, hidden: document.getElementById('impConflict').hidden };
    })()`);
    report('智能识别保护：模型直填与本地引擎覆盖前对比，可取消/只填空格/覆盖，保留人工修改',
      !!(c37a && c37a.hidden === false && /识别会覆盖已有内容/.test(c37a.title) && /50/.test(c37a.body) &&
        /120/.test(c37a.body) && /覆盖并识别/.test(c37a.over) && c37a.old === '50' && !c37a.plan && !c37a.res &&
        c37b && c37b.hidden === true && c37b.old === '50' && !c37b.plan &&
        c37b.res && c37b.res.n === 0 &&
        c37c && c37c.shown === true && c37c.hidden === true && c37c.old === '50' && c37c.plan === '100' &&
        c37c.res && c37c.res.n > 0 && /已保留原值/.test(c37c.note) && c37c.count > 0 &&
        c37d && /含人工修改/.test(c37d.title) && /77/.test(c37d.body) && c37d.before === '77' &&
        c37d.after === '120' && c37d.hidden === true && c37d.res && c37d.res.n > 0 &&
        c37e && c37e.shown === true && c37e.title && /识别会覆盖已有内容/.test(c37e.title) &&
        c37e.old === '88' && c37e.hidden === true &&
        c37e.res && c37e.res.hits && c37e.res.hits.join('|').indexOf('6.1.3') >= 0),
      JSON.stringify({ c37a, c37b, c37c, c37d, c37e }));
  } catch (e) { report('智能识别手动保护回归', false, String(e && e.message || e)); }

  /* 38. 直写规则保护：已有数据格/行/勾选/标准值保留，只补空格；得分按识别内容重算 */
  try {
    const c38 = await run(`(function(){
      var out = {};
      window.__gbTest.docNew();
      var s726 = window.__gbSt('7.2.6');
      s726.ev = { t4_0_0_1: '除污器', t8_0_6_1: '0.21', t8_0_7_1: '0.25' };
      s726.s = ['1']; s726.q = 'manual'; s726.ql = 'm';
      var t726 = '序号\\t设备编号\\t风机类型\\t风压\\t全压效率\\t风机效率\\t设计值\\t限值\\n1\\tK1\\t机械通风\\t500\\t0.7\\t0.7\\t0.2\\t0.27';
      window.__gbApplyClauseImport('7.2.6', t726, 'f.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c726 = { pump: s726.ev.t4_0_0_1 || '', d0: s726.ev.t8_0_6_1 || '', l0: s726.ev.t8_0_7_1 || '',
        id1: s726.ev.t8_1_0_1 || '', s0: (s726.s || [])[0] || '', q: s726.q || '', ql: s726.ql || '' };

      window.__gbTest.docNew();
      var s5210 = window.__gbSt('5.2.10');
      s5210.ev = { mc0_0: '√' };
      window.__gbApplyClauseImport('5.2.10', '项目所在地气候分区：夏热冬暖', 'c.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c5210 = { checked: Object.keys(s5210.ev).filter(function(k){ return /^mc0_/.test(k) && String(s5210.ev[k] || '').trim(); }) };

      window.__gbTest.docNew();
      var t516 = '房间名称\\t人员密度\\t夏季温度\\t冬季温度\\t夏季湿度\\t冬季湿度\\t新风量\\n办公室\\t0.1\\t/\\t20\\t/\\t30\\t/';
      window.__gbApplyClauseImport('5.1.6', t516, 'hv0.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      var s516a = window.__gbSt('5.1.6'), rid516 = '';
      Object.keys(s516a.ev).forEach(function(k){ if (/^t3_.+_0_1$/.test(k) && s516a.ev[k] === '办公室') rid516 = k.replace(/^t3_(.+)_0_1$/, '$1'); });
      window.__gbTest.docNew();
      var s516 = window.__gbSt('5.1.6');
      if (rid516) s516.ev = { ['t3_' + rid516 + '_0_1']: '办公室', ['t3_' + rid516 + '_3_1']: '27', ['t3_' + rid516 + '_5_1']: '21' };
      window.__gbApplyClauseImport('5.1.6', t516, 'hv.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c516 = { rid: rid516, stdS: rid516 ? (s516.ev['t3_' + rid516 + '_3_1'] || '') : 'NA',
        stdW: rid516 ? (s516.ev['t3_' + rid516 + '_5_1'] || '') : 'NA',
        dW: rid516 ? (s516.ev['t3_' + rid516 + '_4_1'] || '') : 'NA' };

      window.__gbTest.docNew();
      var s5211 = window.__gbSt('5.2.11');
      s5211.ev = { m2_0: '33' };
      window.__gbApplyClauseImport('5.2.11', '有阳光直射的外窗和幕墙透明部分面积 100 ㎡，其中可控遮阳措施面积 50 ㎡，可调节遮阳面积比例 50%。', 'sh.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c5211 = { area: s5211.ev.m1_0 || '', ok: s5211.ev.m2_0 || '', pct: s5211.ev.m2_1 || '' };

      window.__gbTest.docNew();
      var s711 = window.__gbSt('7.1.1');
      s711.ev = { t4_7_5_1: '0.70', t4_7_8_1: '0.80', t4_7_9_1: '√' }; s711.v = 'y';
      window.__gbApplyClauseImport('7.1.1', '围护结构热工性能对比\\n外墙传热系数 0.90 0.80', 'w.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c711 = { v: s711.v || '', ok: s711.ev.t4_7_9_1 || '', act: s711.ev.t4_7_5_1 || '' };

      window.__gbTest.docNew();
      var s613 = window.__gbSt('6.1.3');
      s613.ev = { o4_0: '√' };
      window.__gbApplyClauseImport('6.1.3', '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 30 辆，采用地下停车库。', 'p.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c613 = { mech: s613.ev.o4_0 || '', under: s613.ev.o4_1 || '', total: s613.ev.t8_0_2_1 || '' };

      window.__gbTest.docNew();
      var s724k = window.__gbSt('7.2.4');
      s724k.ev = {}; s724k.s = ['1']; s724k.q = '9'; s724k.ql = 'q';
      var hot724 = ['夏热冬暖', '屋面传热系数K 0.35', '外墙传热系数K 0.50', '东向外窗遮阳系数SC 0.30',
        '北向外窗遮阳系数SC 0.35', '北向外窗传热系数K 2.2', '参照建筑', '屋面传热系数K 0.40',
        '外墙传热系数K 0.60', '东向外窗遮阳系数SC 0.40', '北向外窗遮阳系数SC 0.40', '北向外窗传热系数K 2.4'].join('\\n');
      window.__gbApplyClauseImport('7.2.4', hot724, 't724.txt', { kind: 'txt' }, { replace: false, fillEmpty: true, col: 5, scope: 'thermal' });
      out.c724keep = { q: s724k.q || '', ql: s724k.ql || '', s0: (s724k.s || [])[0] || '' };

      window.__gbTest.docNew();
      var s529k = window.__gbSt('5.2.9');
      var n529a = '自然通风或复合通风工况下，运行时间为 4 小时，时间比例为 50%，得 4 分';
      var n529b = '自然通风或复合通风工况下，运行时间为 4 小时，时间比例为 70%，得 6 分';
      window.__gbApplyClauseImport('5.2.9', n529a, 'n1.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      var slash529 = Object.keys(s529k.ev || {}).filter(function(k){ return /^t3_/.test(k) && s529k.ev[k] === '/'; });
      window.__gbApplyClauseImport('5.2.9', n529b, 'n2.txt', { kind: 'txt' }, { replace: false, fillEmpty: true });
      out.c529keep = { before: slash529.length, now: slash529.filter(function(k){ return s529k.ev[k] === '/'; }).length };
      return out;
    })()`);
    report('直写规则保护：数据格/行/勾选/标准值保留已有值，得分按识别内容重算更新',
      !!(c38 && c38.c726.pump === '除污器' && c38.c726.d0 === '0.21' && c38.c726.l0 === '0.25' &&
        c38.c726.id1 === 'K1' && c38.c726.s0 === '2' && c38.c726.q === '' && c38.c726.ql === 's' &&
        c38.c5210 && c38.c5210.checked.length === 1 && c38.c5210.checked[0] === 'mc0_0' &&
        c38.c516 && c38.c516.stdS === '27' && c38.c516.stdW === '21' && c38.c516.dW === '20' &&
        c38.c5211 && c38.c5211.area === '100' && c38.c5211.ok === '33' && c38.c5211.pct === '50' &&
        c38.c711 && c38.c711.v === 'y' && c38.c711.ok === '√' && c38.c711.act === '0.70' &&
        c38.c613 && c38.c613.mech === '√' && !c38.c613.under && c38.c613.total === '100' &&
        c38.c724keep && c38.c724keep.q === '' && c38.c724keep.ql === 's' &&
        c38.c724keep.s0 === '10' &&
        c38.c529keep && c38.c529keep.before > 0 && c38.c529keep.now === c38.c529keep.before),
      JSON.stringify(c38));
  } catch (e) { report('直写规则只填空格回归', false, String(e && e.message || e)); }

  /* 39. 多文件拖入 7.2.4/7.2.8：已有数据格/表格保留，得分按新内容重算；7.2.8 已填百分比的主表不被当空表占用 */
  try {
    const c39 = await run(`(async function(){
      var T = window.__gbTest, out = {};
      function fake(list) { return { readDocs: function () { return Promise.resolve({ files: list }); } }; }
      function f(t, n) { return { ok: true, text: t, name: n, path: '/tmp/' + n }; }
      window.__gbTest.docNew();
      var s724 = window.__gbSt('7.2.4');
      s724.ev = { t3_H_0_1: '既有楼栋' }; s724.s = ['1']; s724.q = '8'; s724.ql = 'q';
      s724.tb724 = []; s724.impL = {}; s724.g724 = 0;
      await window.__gbDropMany('7.2.4', ['/l1', '/l2'], 'load',
        fake([f('负荷降低幅度：6%', '1.txt'), f('负荷降低幅度：5%', '2.txt')]));
      out.d724 = { s6: (s724.s || [])[6] || '', q: s724.q || '', ql: s724.ql || '',
        name: s724.ev.t3_H_0_1 || '', main: T.evGet('7.2.4', 't3_3_2_2') || '', tb: (s724.tb724 || []).join(',') };

      window.__gbTest.docNew();
      var s728 = window.__gbSt('7.2.8');
      s728.ev = { m1_0: '15' }; s728.s = ['1']; s728.q = '7'; s728.ql = 'q';
      s728.tb728 = ['main']; s728.imp728 = {}; s728.g728 = 0;
      var e1 = '1栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 10.0 %';
      var e2 = '2栋供暖空调系统能耗 40 kWh/(m2•a)\\n能耗约束值 50\\n建筑能耗降低幅度 20.0 %';
      await window.__gbDropMany('7.2.8', ['/e1', '/e2'], '', fake([f(e1, 'e1.txt'), f(e2, 'e2.txt')]));
      var gp = Object.keys(s728.ev || {}).filter(function(k){ return /^g728_g\\d+_pct$/.test(k); })
        .map(function(k){ return s728.ev[k]; }).join(',');
      out.d728 = { s0: (s728.s || [])[0] || '', q: s728.q || '', ql: s728.ql || '',
        mainPct: s728.ev.m1_0 || '', tb: (s728.tb728 || []).join(','), gp: gp };
      return out;
    })()`);
    report('多文件 7.2.4/7.2.8：已有楼栋/百分比保留，得分按新内容重算，已填百分比的主表不被覆盖',
      !!(c39 && c39.d724 && c39.d724.s6 === '7' && c39.d724.q === '' && c39.d724.ql === 's' &&
        c39.d724.name === '既有楼栋' && c39.d724.main === '6' && c39.d724.tb === 'main,g1' &&
        c39.d728 && c39.d728.s0 === '8' && c39.d728.q === '' && c39.d728.ql === 's' &&
        c39.d728.mainPct === '15' && c39.d728.tb === 'main,g1,g2' && c39.d728.gp === '10,20'),
      JSON.stringify(c39));
  } catch (e) { report('多文件只填空格回归', false, String(e && e.message || e)); }

  /* 40. 手填/原有得分与识别结果不一致且按识别更新时，必须给出明确得分提醒 */
  try {
    const c40 = await run(`(async function(){
      var out = {};
      function fake(list) { return { readDocs: function () { return Promise.resolve({ files: list }); } }; }
      function f(t, n) { return { ok: true, text: t, name: n, path: '/tmp/' + n }; }
      var hot724 = ['夏热冬暖', '屋面传热系数K 0.35', '外墙传热系数K 0.50', '东向外窗遮阳系数SC 0.30',
        '北向外窗遮阳系数SC 0.35', '北向外窗传热系数K 2.2', '参照建筑', '屋面传热系数K 0.40',
        '外墙传热系数K 0.60', '东向外窗遮阳系数SC 0.40', '北向外窗遮阳系数SC 0.40', '北向外窗传热系数K 2.4'].join('\\n');

      window.__gbTest.docNew();
      var s724 = window.__gbSt('7.2.4');
      s724.ev = {}; s724.s = ['1']; s724.q = '9'; s724.ql = 'q';
      var r724 = window.__gbApplyClauseImport('7.2.4', hot724, 't724.txt', { kind: 'txt' },
        { replace: false, fillEmpty: true, col: 5, scope: 'thermal' });
      out.a = { s0: (s724.s || [])[0] || '', q: s724.q || '', ql: s724.ql || '',
        alert: (r724 && r724.scoreAlert) || '', banner: window.__gbImpBanner('7.2.4') || '' };

      window.__gbTest.docNew();
      var sL = window.__gbSt('7.2.4');
      sL.ev = { t3_H_0_1: '既有楼栋' }; sL.s = []; sL.s[6] = '1'; sL.q = '8'; sL.ql = 'q';
      sL.tb724 = []; sL.impL = {}; sL.g724 = 0;
      await window.__gbDropMany('7.2.4', ['/l1', '/l2'], 'load',
        fake([f('负荷降低幅度：6%', '1.txt'), f('负荷降低幅度：5%', '2.txt')]));
      out.b = { s6: (sL.s || [])[6] || '', q: sL.q || '', ql: sL.ql || '',
        banner: window.__gbImpBanner('7.2.4') || '' };

      window.__gbTest.docNew();
      var s8 = window.__gbSt('7.2.8');
      s8.ev = {}; s8.s = ['1']; s8.q = '7'; s8.ql = 'q';
      s8.tb728 = ['main']; s8.imp728 = {}; s8.g728 = 0;
      var e1 = '1栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 10.0 %';
      var e2 = '2栋供暖空调系统能耗 40 kWh/(m2•a)\\n能耗约束值 50\\n建筑能耗降低幅度 20.0 %';
      await window.__gbDropMany('7.2.8', ['/e1', '/e2'], '', fake([f(e1, 'e1.txt'), f(e2, 'e2.txt')]));
      out.c = { s0: (s8.s || [])[0] || '', q: s8.q || '', ql: s8.ql || '',
        banner: window.__gbImpBanner('7.2.8') || '' };
      return out;
    })()`);
    report('手填/原有得分与识别不一致时明确提示：原值→识别值并说明已按识别更新',
      !!(c40 && c40.a && c40.a.s0 === '10' && c40.a.q === '' && c40.a.ql === 's' &&
        /手填\/原得分与识别结果不一致/.test(c40.a.alert) && /第 1 款原填 1 分、识别 10 分/.test(c40.a.alert) &&
        /手填得分 9 分、按识别为 10 分/.test(c40.a.alert) && /已按识别结果更新得分/.test(c40.a.alert) &&
        /得分提醒/.test(c40.a.banner) && /第 1 款原填 1 分、识别 10 分/.test(c40.a.banner) &&
        c40.b && c40.b.s6 === '7' && c40.b.q === '' && c40.b.ql === 's' &&
        /第 2 款原填 1 分、识别 7 分/.test(c40.b.banner) &&
        /手填得分 8 分、按识别为 7 分/.test(c40.b.banner) &&
        c40.c && c40.c.s0 === '8' && c40.c.q === '' && c40.c.ql === 's' &&
        /第 1 款原填 1 分、识别 8 分/.test(c40.c.banner) &&
        /手填得分 7 分、按识别为 8 分/.test(c40.c.banner)),
      JSON.stringify(c40));
  } catch (e) { report('得分不一致提醒回归', false, String(e && e.message || e)); }

  /* 41. 旧项目迁移轻提示（仅真正影响数据的迁移）、多栋建筑控制楼栋、共用基础检查接入 */
  try {
    const r41 = await run(`(async function(){
      var out = {};
      window.__gbTest.docNew();
      await new Promise(function(r){ setTimeout(r, 80); });
      var old = { app:'gbrpt', stdId:'gb50378-2024', v:1, project:{ name:'旧项目迁移测试' }, c:{
        '4.1.1':{ ok:true },
        '7.2.15':{ ev:{ mc0_0:true } },
        '5.2.9':{ ev:{ t3_0_0_1:'', t3_0_1_1:'A', t3_0_2_1:'B', t3_0_3_1:'C', t3_0_4_1:'D' } }
      }, scene:{} };
      window.__gbTest.openInto(JSON.stringify(old), '', '旧项目.gbr');
      await new Promise(function(r){ setTimeout(r, 120); });
      var tOld = document.getElementById('toast');
      out.migrText = tOld ? tOld.textContent : '';
      out.migrCls = tOld ? tOld.className : '';
      var c411 = window.__gbSt('4.1.1');
      out.ctlMigrated = !!(c411 && c411.v !== 'y' && c411.v !== 'n' && !Object.prototype.hasOwnProperty.call(c411, 'ok'));

      window.__gbTest.openInto(JSON.stringify({ app:'gbrpt', stdId:'gb50378-2024', v:1, project:{ name:'正常项目' }, c:{}, scene:{} }), '', '正常.gbr');
      await new Promise(function(r){ setTimeout(r, 80); });
      var tNew = document.getElementById('toast');
      out.normalText = tNew ? tNew.textContent : '';
      out.normalCls = tNew ? tNew.className : '';

      window.__gbTest.docNew();
      var s724 = window.__gbSt('7.2.4');
      s724.ev = { t3_H_0_1:'1#楼', t3_3_2_2:'6', g724_g1_name:'2#楼', g724_g1_3_2_2:'4.5' };
      s724.tb724 = ['main','g1']; s724.g724 = 1; s724.s = []; s724.s[0] = '8'; s724.s[6] = '6';
      s724.ql = 's'; s724.q = '';
      window.__gbTest.touch();
      location.hash = '#/c/7/7.2.4';
      await new Promise(function(r){ setTimeout(r, 220); });
      var h724 = document.querySelector('[data-bld-control="7.2.4"]');
      out.h724 = h724 ? h724.textContent : '';

      window.__gbTest.docNew();
      var s728 = window.__gbSt('7.2.8');
      s728.ev = { t2_name:'1#楼', m1_0:'12', g728_g1_name:'2#楼', g728_g1_pct:'8', g728_g2_name:'3#楼', g728_g2_pct:'8' };
      s728.tb728 = ['main','g1','g2']; s728.g728 = 2; s728.s = ['6']; s728.ql = 's'; s728.q = '';
      window.__gbTest.touch();
      location.hash = '#/c/7/7.2.8';
      await new Promise(function(r){ setTimeout(r, 220); });
      var h728 = document.querySelector('[data-bld-control="7.2.8"]');
      out.h728 = h728 ? h728.textContent : '';

      window.__gbTest.docNew();
      var origBase = window.GBSharedChecks && window.GBSharedChecks.baseIssues;
      var calls = 0;
      if (origBase) {
        window.GBSharedChecks.baseIssues = function(info){ calls++; return origBase.call(window.GBSharedChecks, info); };
      }
      var ck = window.__gbTest.exportPrecheck();
      if (origBase) window.GBSharedChecks.baseIssues = origBase;
      out.sharedCalls = calls;
      out.baseHasName = !!(ck && ck.items && ck.items.some(function(x){ return /项目名称未填写/.test(x.title || ''); }));
      return out;
    })()`);
    report('旧项目迁移轻提示只提示实际迁移且不干扰普通打开；7.2.4/7.2.8 标出控制楼栋；50378 体检接入共用基础检查',
      !!(r41 && /旧项目已按新版规则迁移/.test(r41.migrText) && /控制项/.test(r41.migrText) &&
        /7\.2\.15/.test(r41.migrText) && /5\.2\.9/.test(r41.migrText) && /toast-info/.test(r41.migrCls) &&
        r41.ctlMigrated && !/迁移/.test(r41.normalText) && !/toast-info/.test(r41.normalCls) &&
        /2#楼/.test(r41.h724) && /4\.5%/.test(r41.h724) && /6 分/.test(r41.h724) &&
        /最终由第2款/.test(r41.h724) &&
        /2#楼/.test(r41.h728) && /3#楼/.test(r41.h728) && /8%/.test(r41.h728) && /6 分/.test(r41.h728) &&
        r41.sharedCalls > 0 && r41.baseHasName),
      JSON.stringify(r41));
  } catch (e) { report('旧项目迁移/控制楼栋/共用基础检查回归', false, String(e && e.message || e)); }

  /* 42. 评分数值格支持全角数字：中文输入法全角状态下输入 0-9/． 不能被过滤吞掉，
     输入框与 num() 统一先转半角再解析，避免界面、导入回读、AI 表格识别口径不一致 */
  try {
    await run(`(function(){ window.__gbTest.docNew(); location.hash = '#/c/7/7.2.9'; })()`);
    await new Promise(r => setTimeout(r, 320));
    const rFullNum = await run(`(function(){
      var T = window.__gbTest;
      var el = document.querySelector('#view .score-num');
      if (!el) return { err: 'no-score-num' };
      var idx = +el.dataset.i;
      el.value = '１２'; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.9');
      var out = { idx: idx, ui: el.value, stored: s.s[idx], numFull: T.num ? T.num('１２．５') : null,
        norm: T.normNumText ? T.normNumText('１２．５') : null };
      el.value = '７．５'; el.dispatchEvent(new Event('input', { bubbles: true }));
      out.ui2 = el.value; out.stored2 = s.s[idx];
      return out;
    })()`);
    const indScore42 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-score.js'));
    const indNum42 = indScore42.num('１２．５');
    report('评分数值输入支持全角数字：全角数字/小数点先转半角再过滤保存，num() 与 AI 表格数值解析口径统一',
      !!(rFullNum && !rFullNum.err && rFullNum.ui === '12' && rFullNum.stored === 12 &&
        rFullNum.ui2 === '8' && rFullNum.stored2 === 8 &&
        rFullNum.numFull === 12.5 && rFullNum.norm === '12.5' && indNum42 === 12.5),
      JSON.stringify({ rFullNum, indNum42 }));
  } catch (e42) { report('全角数字评分输入回归', false, String(e42 && e42.message || e42)); }

  /* 43. 手填自由文本单字段上限：默认 5 万字，界面超长输入截断并提示，落盘 sanitizeState 同步裁剪，
     覆盖项目基本信息/技术表/条文评价与附件表格，正常 5 万字以内不截断，也不把结果图等非手填字段误伤 */
  try {
    const rCap43 = await run(`(function(){
      var T = window.__gbTest, max = T.FREE_TEXT_MAX;
      var big = new Array(max + 124).join('字');
      var st = T.sanitizeState({
        project: { name: big, brief: big, sz: { addr: big }, rv: { designUnit: big } },
        tech: { '0': { a: big, b: 'ok' } },
        c: { '7.2.8': { ev: { k: big, flag: true, n: 5 }, att: [[big, 'ok']], q: big, ql: '说明', v: big } }
      });
      var s = st.c['7.2.8'];
      return { max: max, brief: st.project.brief.length, name: st.project.name.length, sz: st.project.sz.addr.length,
        rv: st.project.rv.designUnit.length, techA: st.tech['0'].a.length, techB: st.tech['0'].b,
        evK: s.ev.k.length, evFlag: s.ev.flag, evN: s.ev.n, att0: s.att[0][0].length, att1: s.att[0][1],
        q: s.q.length, ql: s.ql, v: s.v.length };
    })()`);
    await run(`(function(){ window.__gbTest.docNew(); location.hash = '#/'; })()`);
    await new Promise(r => setTimeout(r, 320));
    const rCapUi43 = await run(`(function(){
      var T = window.__gbTest, max = T.FREE_TEXT_MAX;
      var big = new Array(max + 124).join('字');
      var el = document.querySelector('#view textarea[data-p="brief"]');
      if (!el) return { err: 'no brief textarea' };
      el.value = big; el.dispatchEvent(new Event('input', { bubbles: true }));
      var proj = T.rvSetProj({}).project;
      return { max: max, ui: el.value.length, stored: proj.brief.length,
        toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    await run(`location.hash = '#/c/7/7.2.8'; true`);
    await new Promise(r => setTimeout(r, 320));
    const rCapEv43 = await run(`(function(){
      var T = window.__gbTest, max = T.FREE_TEXT_MAX;
      var big = new Array(max + 124).join('字');
      var el = document.querySelector('#view [data-ek="m1_0"]');
      if (!el) return { err: 'no m1_0' };
      el.value = big; el.dispatchEvent(new Event('input', { bubbles: true }));
      var s = window.__gbSt('7.2.8');
      return { ui: el.value.length, ev: String(s.ev.m1_0 || '').length,
        toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    const capBaseOk = !!rCap43 && rCap43.max === 50000 &&
      rCap43.brief === 50000 && rCap43.name === 50000 && rCap43.sz === 50000 && rCap43.rv === 50000 &&
      rCap43.techA === 50000 && rCap43.techB === 'ok' && rCap43.evK === 50000 && rCap43.evFlag === true &&
      rCap43.evN === 5 && rCap43.att0 === 50000 && rCap43.att1 === 'ok' &&
      rCap43.q === 50000 && rCap43.ql === '说明' && rCap43.v === 50000;
    const capUiOk = !!rCapUi43 && !rCapUi43.err && rCapUi43.ui === 50000 && rCapUi43.stored === 50000 &&
      /50000/.test(rCapUi43.toast || '') && /截断/.test(rCapUi43.toast || '');
    const capEvOk = !!rCapEv43 && !rCapEv43.err && rCapEv43.ui === 50000 && rCapEv43.ev === 50000 &&
      /50000/.test(rCapEv43.toast || '') && /截断/.test(rCapEv43.toast || '');
    report('手填自由文本单字段上限 50000 字：项目/技术表/条文/附件落盘体检裁剪，界面超长输入截断并提示',
      capBaseOk && capUiOk && capEvOk, JSON.stringify({ rCap43, rCapUi43, rCapEv43 }));
  } catch (e43) { report('手填自由文本长度上限回归', false, String(e43 && e43.message || e43)); }

};
