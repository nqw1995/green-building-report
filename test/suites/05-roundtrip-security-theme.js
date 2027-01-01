'use strict';
/* 多栋楼往返、PDF/OCR、安全加固与夜间模式（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, load50378Data, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 26. 多栋楼分表与新增行往返：导出打隐形标记 → 导入按标记回读 → 剥掉注释/标记仍能靠书签和锚点兜底 */
  try {
    const eng26 = require('../../desktop/docx-engine.js');
    const JSZip26 = require('../../desktop/lib/jszip.min.js');
    const tpl26 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out26 = path.join(PROFILE, 'dup-roundtrip.docx');

    const setup26 = await run(`(function(){
      var s8 = window.__gbSt('7.2.8') || {};
      s8.ev = s8.ev || {};
      s8.ev['t2_name'] = '1#楼'; s8.ev['m1_0'] = '8';
      s8.ev['t2_0_2_1'] = '1000'; s8.ev['t2_0_3_1'] = '900';
      s8.ev['t2_1_2_1'] = '1100'; s8.ev['t2_1_3_1'] = '980';
      s8.tb728 = ['main', 'g1', 'g2']; s8.g728 = 2;
      s8.ev['g728_g1_name'] = '2#楼'; s8.ev['g728_g1_pct'] = '12.5';
      s8.ev['g728_g1_0_2_1'] = '2000'; s8.ev['g728_g1_0_3_1'] = '1700';
      s8.ev['g728_g2_name'] = '3#楼'; s8.ev['g728_g2_pct'] = '15';
      s8.ev['g728_g2_0_2_1'] = '3000'; s8.ev['g728_g2_0_3_1'] = '2500';
      var c8 = window.__gbTest.insCells('7.2.8', 2, 0);
      if (c8) {
        s8.ins = { 2: [{ id: 'a1', after: 'b0', cells: c8 }] };
        s8.ev['t2_a1_2_1'] = '1500'; s8.ev['t2_a1_3_1'] = '1400';
      }
      var s4 = window.__gbSt('7.2.4') || {};
      s4.ev = s4.ev || {};
      s4.tb724 = ['main', 'g1']; s4.g724 = 1;
      s4.ev['g724_g1_name'] = '2#楼';
      s4.ev['g724_g1_0_2_1'] = '120'; s4.ev['g724_g1_0_3_1'] = '96';
      return { fills: window.__gbFills(), hasIns: !!c8 };
    })()`);
    if (!setup26 || !Array.isArray(setup26.fills)) throw new Error('生成填充指令失败：' + JSON.stringify(setup26).slice(0, 200));
    await eng26.fillTemplate(tpl26, setup26.fills, out26);
    const z26 = await JSZip26.loadAsync(fs.readFileSync(out26));
    const xml26 = await z26.file('word/document.xml').async('string');
    const markOk = srcHas(xml26, "<w:tblCaption w:val=\"gb_tbl:7_2_8_g1\"/>") &&
      srcHas(xml26, "w:name=\"_gb_tbl_7_2_8_g1\"") &&
      srcHas(xml26, "w:name=\"_gb_tbl_7_2_4_g1\"") &&
      srcHas(xml26, "w:name=\"_gb_row_7_2_8_2_b0_1\"");

    const parse26 = async (src) => run(`window.__gbImportReport(${JSON.stringify(src)})`);
    const r1 = await parse26(xml26);
    const g8 = r1 && r1.c && r1.c['7.2.8'], g4 = r1 && r1.c && r1.c['7.2.4'];
    const r1Ok = !!g8 && JSON.stringify(g8.tb728) === JSON.stringify(['main', 'g1', 'g2']) &&
      g8.ev['g728_g1_name'] === '2#楼' && String(g8.ev['g728_g1_pct']) === '12.5' &&
      String(g8.ev['g728_g1_0_2_1']) === '2000' && String(g8.ev['g728_g2_0_3_1']) === '2500' &&
      !!g4 && JSON.stringify(g4.tb724) === JSON.stringify(['main', 'g1']) &&
      g4.ev['g724_g1_name'] === '2#楼' && String(g4.ev['g724_g1_0_3_1']) === '96' &&
      !!(g8.ins && g8.ins['2'] && g8.ins['2'].length === 1 && String(g8.ev['t2_a1_3_1']) === '1400');

    /* Word 重存会剥掉注释，再进一步剥掉 tblCaption，只剩书签；最后连书签都没有，靠紧邻锚点兜底 */
    const r2 = await parse26(xml26.replace(/<!--gb_dup(?:_tbl)?-->/g, ''));
    const r3 = await parse26(xml26.replace(/<!--gb_dup(?:_tbl)?-->/g, '').replace(/<w:tblCaption\b[^>]*\/>/g, ''));
    const r4 = await parse26(xml26.replace(/<!--gb_dup(?:_tbl)?-->/g, '')
      .replace(/<w:tblCaption\b[^>]*\/>/g, '')
      .replace(/<w:bookmarkStart\b[^>]*w:name="_gb_[^"]*"[^>]*\/>/g, '').replace(/<w:bookmarkEnd\b[^>]*\/>/g, ''));
    const tbCount = (r) => (r && r.c && r.c['7.2.8'] && r.c['7.2.8'].tb728) ? r.c['7.2.8'].tb728.length : 0;
    const vOf = (r, k) => (r && r.c && r.c['7.2.8'] && r.c['7.2.8'].ev) ? String(r.c['7.2.8'].ev[k]) : '';
    const nIns = (r) => (r && r.c && r.c['7.2.8'] && r.c['7.2.8'].ins && r.c['7.2.8'].ins['2']) ? r.c['7.2.8'].ins['2'].length : 0;
    /* 剥掉注释（Word 重存）和替代文字后仍有书签，分表与新增行都必须完整；连书签都没有时只要求不凭空造表 */
    const fallbackOk = tbCount(r2) === 3 && vOf(r2, 'g728_g2_0_2_1') === '3000' && nIns(r2) === 1 &&
      tbCount(r3) === 3 && vOf(r3, 'g728_g1_name') === '2#楼' && nIns(r3) === 1 &&
      !!(r3.c['7.2.4'] && r3.c['7.2.4'].tb724 && r3.c['7.2.4'].tb724.length === 2) &&
      tbCount(r4) <= 3;

    /* 套用后状态里要真的留下分表和新增行，不能只在解析结果里 */
    const applied = await run(`(function(){
      window.__gbApplyImported(${JSON.stringify(r1)}, true);
      var s8 = window.__gbSt('7.2.8') || {}, s4 = window.__gbSt('7.2.4') || {};
      return {
        tb728: s8.tb728, tb724: s4.tb724,
        n8: (s8.ins && s8.ins['2']) ? s8.ins['2'].length : 0,
        name: s8.ev && s8.ev['g728_g2_name'], v: s8.ev && s8.ev['g728_g2_0_2_1'],
        v724: s4.ev && s4.ev['g724_g1_0_2_1']
      };
    })()`);
    const applyOk = !!applied && JSON.stringify(applied.tb728) === JSON.stringify(['main', 'g1', 'g2']) &&
      JSON.stringify(applied.tb724) === JSON.stringify(['main', 'g1']) && applied.n8 === 1 &&
      applied.name === '3#楼' && String(applied.v) === '3000' && String(applied.v724) === '120';

    report('多栋楼分表与新增行往返：导出写 tblCaption+隐藏书签、导入按标记回读 7.2.4/7.2.8 分表与新增行，剥掉注释/替代文字后仍能靠书签和锚点兜底',
      !!(markOk && r1Ok && fallbackOk && applyOk),
      JSON.stringify({ markOk, r1Ok, fallbackOk, applyOk, hasIns: setup26.hasIns, tb: [tbCount(r1), tbCount(r2), tbCount(r3), tbCount(r4)], applied,
        dbg4: r4 && r4.c ? { a: r4.c['7.2.4'] && r4.c['7.2.4'].__dbg, b: r4.c['7.2.8'] && r4.c['7.2.8'].__dbg } : null }));
  } catch (e) { report('多栋楼分表与新增行往返回归', false, String(e && e.stack || e)); }

  /* 25. 历史报告导入与多窗口/持久化竞态：PDF 游标推进、数字实体、体积上限统一、原子写可还原、副窗口不写 localStorage、关窗等落盘 */
  try {
    /* PDF：区间内命中的选项也要把游标推到区间末尾，否则后面没有区间的条文会退回全文开头，
       把前一条的「√达标」当成本条结论 */
    const pdfCur = await run(`(function(){
      var io = window.GBReportIO;
      var text = ['5.1.1 控制项一', '√达标 □不达标', '控制项 5.1.2 的说明', '□达标 √不达标'].join('\\n');
      var ctx = { BY: { '5.1.1': 1, '5.1.2': 1 }, CS: [
        { id: '5.1.1', type: 'control', ev: [] },
        { id: '5.1.2', type: 'control', ev: [] }
      ] };
      var out = io.parsePdfReport(text, ctx);
      return { a: (out.c['5.1.1'] || {}).v, b: (out.c['5.1.2'] || {}).v };
    })()`);
    const ent = await run(`window.GBReportIO._unescXml('A&#160;B&#x4E2D;C&amp;D')`);

    const mainSrc25 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preloadSrc25 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const appSrc25 = readAppSource();
    /* 60/80/120MB 三套上限统一成一个，提示文案跟着算 */
    const limitOk = srcHas(mainSrc25, "const MAX_REPORT_FILE = 120 * 1024 * 1024;") &&
      srcHas(mainSrc25, "const MAX_TEXT_FILE = MAX_REPORT_FILE;") &&
      !srcHas(mainSrc25, ">60MB") && !srcHas(mainSrc25, ">80MB") &&
      srcHas(mainSrc25, "MAX_REPORT_FILE / 1048576") &&
      srcRe(mainSrc25, /readBackup(?:Async)?\(backupDirPath\(\), id, \{ maxBytes: MAX_REPORT_FILE \}\)/);
    /* Word 报告导入不再用同步读阻塞主进程：异步 stat/readFile，并在读后按实际字节数再验一次上限 */
    const asyncReadOk = !srcHas(mainSrc25, "fs.statSync(src)") &&
      !srcHas(mainSrc25, "fs.readFileSync(src)") &&
      srcRe(mainSrc25, /const st = await fs\.promises\.stat\(src\);/) &&
      srcRe(mainSrc25, /const buf = await fs\.promises\.readFile\(src\);/) &&
      srcRe(mainSrc25, /if \(buf\.length > MAX_REPORT_FILE\) return \{ ok: false, error: '报告文件过大/) &&
      srcRe(mainSrc25, /loadZipSafe\(buf, zipSafe\.LIMITS\.REPORT\)/);
    /* 主窗口复位 + 自救清主进程存档 + 副窗口不写 localStorage + 关窗等落盘 */
    const raceOk = !srcRe(mainSrc25, /__rememberUi|__isPrimary|primaryAssigned/) &&
      srcHas(mainSrc25, "w.__stdId") && srcHas(mainSrc25, "w.__persist") &&
      srcHas(mainSrc25, "ipcMain.handle('autosave:clear'") &&
      srcHas(mainSrc25, "fs.rmSync(autosaveV2Dir(sid), { recursive: true, force: true })") &&
      srcHas(preloadSrc25, "autosaveClear: () => invoke('autosave:clear')") &&
      srcHas(appSrc25, "GBApi.autosaveClear") &&
      srcHas(appSrc25, "if (FRESH || AUTO.localOnly) { settleSave(seq, null); return true; }") &&
      srcRe(appSrc25, /if \(AUTO\.localOnly\) \{[\s\S]{0,200}?refreshSaveTag\(\);\s*return Promise\.resolve\(\{ ok: true \}\);/) &&
      srcRe(appSrc25, /Promise\.resolve\(flush\(\)\)[\s\S]{0,700}?closeApp\(\{ remember: true, state: snap \}\)/) &&
      srcHas(appSrc25, 'GBApi.cancelClose');

    /* 原子写：覆盖成功不留 .tmp/.bak；备份按内容去重，Windows 大小写不同视为同一文件 */
    const STAB = require('../../desktop/stability.js');
    const td = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-stab-'));
    const tf = path.join(td, 'a.gbr');
    fs.writeFileSync(tf, 'OLD');
    STAB._writeFileAtomicSimple(tf, 'NEW');
    const atomicOk = fs.readFileSync(tf, 'utf8') === 'NEW' &&
      fs.readdirSync(td).filter(n => /\.(tmp|bak)$/.test(n)).length === 0;
    const keyOk = STAB._normPathKey('C:\\Temp\\A.gbr') === STAB._normPathKey('c:\\temp\\a.gbr') &&
      STAB._projectFolderName('D:\\X\\A.gbr', 'A.gbr') === STAB._projectFolderName('d:\\x\\a.gbr', 'A.gbr');
    const bdir = path.join(td, 'bk');
    fs.writeFileSync(tf, 'V1');
    const b1 = STAB.createBackup(bdir, tf);
    const b2 = STAB.createBackup(bdir, tf);            /* 内容没变：不重复备份 */
    fs.writeFileSync(tf, 'V2');
    const b3 = STAB.createBackup(bdir, tf);
    let b4 = null;
    if (process.platform === 'win32') b4 = STAB.createBackup(bdir, tf.replace(/a\.gbr$/i, 'A.GBR'));  /* 只有大小写不同，内容仍为 V2 */
    const blist = STAB.listBackups(bdir);
    const bRead = b1 ? STAB.readBackup(bdir, b1.id, { maxBytes: 120 * 1024 * 1024 }) : { content: '' };
    const backupOk = !!b1 && b2 === null && !!b3 && (process.platform !== 'win32' || b4 === null) &&
      blist.length === 2 && bRead.content === 'V1';
    try { fs.rmSync(td, { recursive: true, force: true }); } catch (e) { }

    report('历史报告导入与竞态修复：PDF 选项游标按条文推进、XML 数字实体解码、体积上限统一 120MB、Word 导入异步读取并读后复验大小、原子写不删原文件、备份按同路径去重、副窗口不写 localStorage、自救清主进程存档、关窗等落盘',
      pdfCur && pdfCur.a === 'y' && pdfCur.b !== 'y' && ent === 'A\u00a0B中C&D' && limitOk && asyncReadOk && raceOk && atomicOk && keyOk && backupOk,
      JSON.stringify({ pdfCur, ent, limitOk, asyncReadOk, raceOk, atomicOk, keyOk, backupOk, blist: blist && blist.length, b2: b2, b4: b4 }));
  } catch (e) { report('历史报告导入与多窗口持久化回归', false, String(e && e.stack || e)); }

  /* 27. P2 收尾：退出确认层级、搜索高亮实体安全、Ctrl+U 兜底、体检清单换行、导出文件名净化、提示词四种填法与审计 txc 数组 */
  try {
    /* (1) .cls 退出确认必须在 .pre / .ai-mask / .imp 之上，且在图片放大层 .tx-view（9999）之下 */
    const cssP2 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const zOf = (sel) => {
      const m = cssP2.match(new RegExp('\\n' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{[^}]*z-index:\\s*(\\d+)'));
      return m ? +m[1] : -1;
    };
    const zCls = zOf('.cls'), zPre = zOf('.pre'), zAi = zOf('.ai-mask'), zImp = zOf('.imp'), zTop = zOf('.tx-view');
    const zOk = zCls === 9990 && zCls > zPre && zCls > zAi && zCls > zImp && zTop === 9999 && zCls < zTop;

    /* (2) markSeg 在原文上切分再 esc：搜 lt/amp 不能命中 &lt; / &amp; 内部 */
    const msP2 = await run(`(function(){
      var T = window.__gbTest;
      return {
        a: T.markSeg('x < y & z', ['lt','amp']),
        b: T.markSeg('a<b & amp', ['amp']),
        c: T.markSeg('值<10 & 未填', ['<']),
        d: T.markSeg('建筑 <b> 节能', ['建筑','节能'])
      };
    })()`);
    const msOk = !!msP2 && msP2.a === 'x &lt; y &amp; z' &&
      msP2.b === 'a&lt;b &amp; <mark>amp</mark>' &&
      msP2.c === '值<mark>&lt;</mark>10 &amp; 未填' &&
      msP2.d === '<mark>建筑</mark> &lt;b&gt; <mark>节能</mark>';

    /* (3) Ctrl+U 在渲染层也能打开更新面板（桌面版菜单加速键之外兜底） */
    const keyP2 = await run(`(function(){
      var old = window.__openUpdate;
      window.__uCalls = 0; window.__uTab = '';
      window.__openUpdate = function(t){ window.__uCalls++; window.__uTab = t; };
      var ev = new KeyboardEvent('keydown', { key: 'u', ctrlKey: true, bubbles: true, cancelable: true });
      document.dispatchEvent(ev);
      var out = { calls: window.__uCalls, tab: window.__uTab, prevented: ev.defaultPrevented };
      window.__openUpdate = old;
      try { delete window.__uCalls; delete window.__uTab; } catch (e) { }
      return out;
    })()`);
    const keyOk = !!keyP2 && keyP2.calls === 1 && keyP2.tab === 'check' && keyP2.prevented === true;

    /* (4) 体检清单多行说明拆 <w:br/>；单行不加 */
    const ceP2 = require('../../desktop/checklist-export.js');
    const JSZipP2 = require('../../desktop/lib/jszip.min.js');
    const bufP2 = await ceP2.buildChecklistDocx({
      projectName: '换行测试项目', generatedAt: '2026-12-18 11:00', mode: 'check',
      items: [{ level: 'error', cat: '控制项', id: '4.1.1', title: '4.1.1 控制项待确认', detail: '第一行说明\n第二行说明' }]
    });
    const xmlP2 = await (await JSZipP2.loadAsync(bufP2)).file('word/document.xml').async('string');
    const xmlOneP2 = ceP2.buildDocumentXml({ projectName: '单行', mode: 'export', items: [{ level: 'error', cat: '控制项', id: '4.1.1', title: 't', detail: '只有一行' }] });
    const brOk = srcRe(xmlP2, /第一行说明<\/w:t><w:br\/><w:t[^>]*>第二行说明/) && !srcHas(xmlOneP2, "<w:br/>") && srcHas(xmlOneP2, "只有一行");

    /* (5) safeDocxName：保留设备名、尾部点空格、路径段；main.js 四处单文件导出都走它 */
    const euP2 = require('../../desktop/export-util.js');
    const sn = (a, b) => euP2.safeDocxName(a, b);
    const nameCases = {
      con: sn('CON', 'x.docx'), com1: sn('com1.DOCX', 'x.docx'), lpt9: sn('LPT9', 'x.docx'), nul: sn('NUL.docx', 'x.docx'),
      dot: sn('报告. . ', 'x.docx'), dotdot: sn('...', '体检清单.docx'), trav: sn('报告..\\..\\..\\evil', 'x.docx'),
      sl: sn('a/b\\c.docx', 'x.docx'), normal: sn('正常 报告（1）.docx', 'x.docx'), empty: sn('', '自评估报告.docx')
    };
    const nameOk = nameCases.con === '_CON.docx' && nameCases.com1 === '_com1.docx' && nameCases.lpt9 === '_LPT9.docx' && nameCases.nul === '_NUL.docx' &&
      nameCases.dot === '报告.docx' && nameCases.dotdot === '体检清单.docx' && nameCases.trav === 'evil.docx' && nameCases.sl === 'c.docx' &&
      nameCases.normal === '正常 报告（1）.docx' && nameCases.empty === '自评估报告.docx';
    const mainP2 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const mainPathOk = srcHas(mainP2, "EXPORT_UTIL.safeDocxName(fileName, '自评估报告.docx')") &&
      srcHas(mainP2, "EXPORT_UTIL.safeDocxName(fileName, '绿色专篇.docx')") &&
      srcHas(mainP2, "EXPORT_UTIL.safeDocxName(fileName, '绿色建筑施工图审查报告.docx')") &&
      srcHas(mainP2, "EXPORT_UTIL.safeDocxName(fileName, '体检清单.docx')") &&
      !srcRe(mainP2, /path\.join\(app\.getPath\('documents'\),\s*fileName \|\|/);

    /* (6) 提示词四种填法：A7 + B1 + C15 + D7 = 30；AI_SPEC 不再和 AI_FORM_IDS 重叠；7.2.7 不重复；文档分组同步 */
    const aiP2 = await run(`(function(){
      var p = window.__gbAIPrompt('示例文字', '示例.docx', 'gpt-4o', null, null, null);
      var specLines = p.split('\\n').filter(function(l){ return l.indexOf('：需识别 ') >= 0; }).map(function(l){ return l.split(' ')[0]; });
      return { specLines: specLines, hasC: p.indexOf('C 报告标签直填（15 条）') >= 0, hasD: p.indexOf('D 原文摘录（7 条）') >= 0,
        dup11: p.indexOf('11) 7.2.7') >= 0, dupCount: (p.match(/7\\.2\\.7 采用节能型电气设备[^\\n]*：需识别/g) || []).length, len: p.length };
    })()`);
    const wantD = ['5.2.1', '5.2.6', '5.2.7', '5.2.11', '7.1.6', '7.2.7', '8.2.2'];
    const gotD = (aiP2 && aiP2.specLines) || [];
    const promptOk = !!aiP2 && aiP2.hasC && aiP2.hasD && !aiP2.dup11 && aiP2.dupCount === 1 &&
      gotD.length === wantD.length && wantD.every(id => gotD.indexOf(id) >= 0);
    const appSrcP2 = readAppSource();
    const mFormP2 = srcMatch(appSrcP2, /var AI_FORM_IDS = \[([^\]]*)\]/);
    const formIdsP2 = mFormP2 ? mFormP2[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
    const mSpecP2 = srcMatch(appSrcP2, /var AI_SPEC = \{([\s\S]*?)\};/);
    const specIdsP2 = mSpecP2 ? (mSpecP2[1].match(/'(\d+\.\d+\.\d+)'\s*:/g) || []).map(s => s.replace(/[':\s]/g, '')) : [];
    const overlapP2 = formIdsP2.filter(id => specIdsP2.indexOf(id) >= 0);
    const staticAiOk = formIdsP2.length === 15 && specIdsP2.length === 7 && overlapP2.length === 0;
    const mdP2 = fs.readFileSync(path.join(ROOT, '智能识别条文规格.md'), 'utf8');
    const cntMd = (lab) => (mdP2.match(new RegExp('\\| ' + lab + ' \\|', 'g')) || []).length;
    const docOk = cntMd('A 固定字段 → 直接落表') === 7 && cntMd('B 表头直填 → 直接落表') === 1 &&
      cntMd('C 报告标签直填 → 直接落表') === 15 && cntMd('D 原文摘录 → 本地规则') === 7 &&
      mdP2.indexOf('其余 18 条') < 0 && mdP2.indexOf('第 8 段') < 0;

    /* (7) audit-rules.js 支持 data.js 的 txc 数组：两张图都在 evidence 里不误报，缺第二张能报出完整路径 */
    const auditP2 = require('../audit-rules.js');
    const tmpRoot = path.join(PROFILE, 'audit-txc');
    let txcOk = false, txcDetail = '';
    try {
      fs.mkdirSync(path.join(tmpRoot, 'app'), { recursive: true });
      const srcP2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8'));
      fs.copyFileSync(path.join(ROOT, 'app', 'rules.js'), path.join(tmpRoot, 'app', 'rules.js'));
      const rulesDirP2 = path.join(tmpRoot, 'app', 'rules');
      fs.mkdirSync(rulesDirP2, { recursive: true });
      fs.readdirSync(path.join(ROOT, 'app', 'rules')).filter(f => /\.js$/i.test(f)).forEach(f => {
        fs.copyFileSync(path.join(ROOT, 'app', 'rules', f), path.join(rulesDirP2, f));
      });
      const dataP2 = load50378Data();
      srcP2.rules.forEach(r => (r.evidence || []).forEach(ev => {
        const dst = path.join(tmpRoot, ev.path);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(path.join(ROOT, ev.path), dst);
      }));
      const r0 = srcP2.rules[0], cidP2 = r0.clause, ev0 = r0.evidence[0].path;
      const ev2 = srcRe(ev0, /\.webp$/i) ? ev0.replace(/\.webp$/i, '_2.webp') : ev0.replace(/\.jpg$/i, '_2.jpg');
      fs.copyFileSync(path.join(tmpRoot, ev0), path.join(tmpRoot, ev2));
      const cObj = (dataP2.clauses || []).find(x => x.id === cidP2);
      const origTxc = cObj ? (Array.isArray(cObj.txc) ? cObj.txc.slice() : [cObj.txc]) : [];
      if (cObj) cObj.txc = origTxc.concat([ev2.replace(/^app\/tx\//, '')]);
      fs.writeFileSync(path.join(tmpRoot, 'app', 'data.js'), 'window.GB_DATA=' + JSON.stringify(dataP2) + ';', 'utf8');
      const src2 = JSON.parse(JSON.stringify(srcP2));
      src2.rules[0].evidence.push({ path: ev2, sha256: src2.rules[0].evidence[0].sha256 });
      fs.writeFileSync(path.join(tmpRoot, 'sources.json'), JSON.stringify(src2), 'utf8');
      const aWith = auditP2.audit({ root: tmpRoot, sourcesPath: path.join(tmpRoot, 'sources.json') });
      const src3 = JSON.parse(JSON.stringify(src2));
      src3.rules[0].evidence = src3.rules[0].evidence.slice(0, 1);
      fs.writeFileSync(path.join(tmpRoot, 'sources.json'), JSON.stringify(src3), 'utf8');
      const aMiss = auditP2.audit({ root: tmpRoot, sourcesPath: path.join(tmpRoot, 'sources.json') });
      txcOk = !!cObj && aWith.errors.length === 0 &&
        aMiss.errors.some(x => x.indexOf(ev2) >= 0 && x.indexOf('没有 data.js 该条登记的条文说明截图') >= 0);
      txcDetail = JSON.stringify({ cid: cidP2, ev2: ev2, withErr: aWith.errors, missErr: aMiss.errors.slice(0, 2) });
    } finally { try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) { } }

    report('P2 收尾：退出确认弹出层级压在 .pre/.ai-mask 之上，搜索高亮不再切断 HTML 实体，Ctrl+U 渲染层兜底可打开更新面板',
      !!(zOk && msOk && keyOk), JSON.stringify({ zCls, zPre, zAi, zImp, zTop, msP2, keyP2 }));
    report('P2 收尾：体检清单多行说明拆 <w:br/>，导出文件名净化保留设备名/尾部点空格/路径段且四处单文件导出统一走 safeDocxName',
      !!(brOk && nameOk && mainPathOk), JSON.stringify({ brOk, nameOk, mainPathOk, nameCases }));
    report('P2 收尾：提示词四种填法 A7+B1+C15+D7 共 30 条，AI_SPEC 去死条目与 7.2.7 重复，文档分组同步；audit-rules 兼容 txc 数组',
      !!(promptOk && staticAiOk && docOk && txcOk), JSON.stringify({ aiP2, formIds: formIdsP2.length, specIds: specIdsP2.length, overlapP2, docOk, txcOk, txcDetail }));
  } catch (e) { report('P2 收尾回归', false, String(e && e.stack || e)); }

  /* 67. 安全加固：.gbr 新增行 HTML 注入、AI Key 绑定/SSRF、IPC 来源与 UNC 防护、ZIP 炸弹、跨窗口锁与原子写占用 */
  try {
    const sanitized67 = await run(`(function(){
      var st = window.__gbTest.sanitizeState({ project:{type:'住宅建筑'}, tech:{}, c:{ '7.2.4': { ins: { 0: [ { id:'a1', after:'__last', cells:[
        { v:'', s:1, loc:'1" onclick="window.__xss=1' },
        { v:'x', loc:'12', evil:'<script>' },
        { v:'<img src=x onerror=alert(1)>', items:['a'], parts:[{v:'<b>x</b>'}] }
      ] } ] } } } });
      var cs = st.c['7.2.4'].ins[0][0].cells;
      return { loc0: cs[0].loc, loc1: cs[1].loc, evil0: cs[0].evil, evil1: cs[1].evil, v2: cs[2].v, p2: cs[2].parts[0].v };
    })()`);
    const m67 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const app67 = readAppSource() +
      '\n' + fs.readFileSync(path.join(ROOT, 'app', 'clause-tables.js'), 'utf8');
    const pre67 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const escOk67 = srcRe(app67, /data-loc="'\s*\+\s*esc\(cell\.loc\)/) && srcRe(app67, /data-loc="'\s*\+\s*esc\(tl\)/);
    const xssOk67 = !!(sanitized67 && sanitized67.loc0 === undefined && sanitized67.loc1 === '12' &&
      sanitized67.evil0 === undefined && sanitized67.evil1 === undefined && sanitized67.v2 === '<img src=x onerror=alert(1)>' && escOk67);

    const ng67 = require('../../desktop/net-guard.js');
    const netGuardOk67 = ng67.parseHttpsUrlSync('http://example.com/v1') === null &&
      ng67.parseHttpsUrlSync('https://127.0.0.1/v1') === null &&
      ng67.parseHttpsUrlSync('https://169.254.169.254/latest/meta-data') === null &&
      ng67.parseHttpsUrlSync('https://[::1]/v1') === null &&
      ng67.parseHttpsUrlSync('https://10.0.0.5/v1') === null &&
      ng67.parseHttpsUrlSync('https://example.com/v1') !== null;
    const aiSecOk67 = srcHas(m67, "isTrustedIpcSender") && srcHas(m67, "function assertLocalPath") &&
      srcHas(m67, "function parseAiTarget") && srcHas(m67, "resolvePublicHost(target.hostPlain)") &&
      srcHas(m67, "已保存的 API Key 仅绑定原接口地址") && srcHas(m67, "仅本机 Ollama") && netGuardOk67;

    const ipcSecOk67 = srcHas(m67, "e.senderFrame !== e.sender.mainFrame") &&
      srcHas(m67, "未授权的调用来源") && srcHas(m67, "function assertSafeReportTarget") &&
      srcHas(m67, "不支持网络共享路径或设备路径") && srcHas(m67, "ipcMain.handle('file:release'") &&
      srcRe(pre67, /readTextFile:[\s\S]{0,160}releaseFile:/);

    const zipSafe67 = require('../../desktop/zip-safe.js');
    const JSZip67 = require('../../desktop/lib/jszip.min.js');
    const znew67 = new JSZip67();
    znew67.file('word/document.xml', 'x'.repeat(5000));
    const zbuf67 = await znew67.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    let zipSingleRej67 = false, zipTotalRej67 = false, zipStreamRej67 = false, zipReadOk67 = false;
    try { await zipSafe67.loadZipSafe(zbuf67, { maxEntries: 10, maxSingle: 100, maxTotal: 1000 }); }
    catch (eZ1) { zipSingleRej67 = /安全上限/.test(String(eZ1 && eZ1.message || eZ1)); }
    try { await zipSafe67.loadZipSafe(zbuf67, { maxEntries: 10, maxSingle: 10000, maxTotal: 1000 }); }
    catch (eZ2) { zipTotalRej67 = /安全上限/.test(String(eZ2 && eZ2.message || eZ2)); }
    try {
      const z67 = await zipSafe67.loadZipSafe(zbuf67, { maxEntries: 10, maxSingle: 10000, maxTotal: 20000 });
      try { await zipSafe67.readEntryLimited(z67.file('word/document.xml'), 100, 'string'); }
      catch (eZ3) { zipStreamRej67 = /安全上限/.test(String(eZ3 && eZ3.message || eZ3)); }
      zipReadOk67 = (await z67.file('word/document.xml').async('string')).length === 5000;
    } catch (eZ0) { }
    const zipOk67 = zipSingleRej67 && zipTotalRej67 && zipStreamRej67 && zipReadOk67;
    const utf16Ok67 = srcHas(m67, "Buffer.byteLength(s, 'utf8') > AUTOSAVE_MAX") &&
      srcHas(m67, "Buffer.byteLength(body, 'utf8') > 25 * 1024 * 1024") &&
      srcHas(m67, "Buffer.byteLength(raw, 'utf8') > 300000") &&
      srcHas(m67, "Buffer.byteLength(u, 'utf8') > 16 * 1024 * 1024") && !srcHas(m67, "raw.length > 300000");

    const awSrc67 = fs.readFileSync(path.join(ROOT, 'desktop', 'atomic-write.js'), 'utf8');
    const lockOk67 = srcHas(m67, "openFileLocks") && srcHas(m67, "syncWindowFiles") && srcHas(m67, "stale: true") &&
      srcHas(m67, "文件已被其他程序或窗口修改") && srcHas(m67, "releaseWindowLocks") &&
      srcHas(app67, "releaseFile") && srcHas(app67, "openPaths: openPaths") &&
      !srcHas(awSrc67, "copyFileSync(target, bak)") && srcHas(awSrc67, "原文件未改动");

    report('安全：外部 .gbr 新增行单元格字段白名单 + data-loc 转义，堵住 HTML/属性注入',
      xssOk67, JSON.stringify({ sanitized67, escOk67 }));
    report('安全：AI 接口仅公网 HTTPS、禁止内网/重定向、保存的 Key 绑定原接口地址且不发给本机 Ollama',
      aiSecOk67, JSON.stringify({ netGuardOk67 }));
    report('安全：IPC 校验发送方窗口/主框架，拒绝 UNC 与设备路径，保存项目禁止写入程序数据目录',
      ipcSecOk67, JSON.stringify({ ipcSecOk67 }));
    report('安全：ZIP 解压体积预检 + 流式硬上限；中文体积校验改用 UTF-8 字节数',
      zipOk67 && utf16Ok67, JSON.stringify({ zipSingleRej67, zipTotalRej67, zipStreamRej67, zipReadOk67, utf16Ok67 }));
    report('稳定：跨窗口文件占用锁 + 保存前 mtime 校验；原子写遇占用中文报错且不再残留 .bak/非原子覆写',
      lockOk67, JSON.stringify({ lockOk67 }));
  } catch (e) { report('安全加固回归', false, String(e && e.stack || e)); }

  /* 68. 性能与体积：Word 导出走 worker_threads 不占主线程、打包裁剪语言包、条文截图 WebP 且引用闭环 */
  try {
    const m68 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const b68 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const workerOk68 = srcHas(m68, "function runDocxWorker(") &&
      srcHas(m68, "runDocxWorker('fillTemplate', './docx-engine.js'") &&
      srcHas(m68, "runDocxWorker('fillTemplate', './shenzhen-engine.js'") &&
      srcHas(m68, "runDocxWorker('fillTemplate', './review-engine.js'") &&
      srcHas(m68, "runDocxWorker('fillToFile', './template-engine.js'") &&
      !srcHas(m68, "await TEMPLATE_ENGINE.fillToFile(") && fs.existsSync(path.join(ROOT, 'desktop', 'docx-worker.js'));

    const lp68 = require('../../desktop/locale-prune.js');
    const locDir68 = path.join(PROFILE, 'locale-test');
    const locSub68 = path.join(locDir68, 'locales');
    fs.mkdirSync(locSub68, { recursive: true });
    ['zh-CN.pak', 'en-US.pak', 'zh-TW.pak', 'fr.pak', 'de.pak'].forEach(function (n) {
      fs.writeFileSync(path.join(locSub68, n), Buffer.alloc(100));
    });
    const lpStat68 = lp68.pruneLocales(locDir68);
    const left68 = fs.readdirSync(locSub68).sort().join(',');
    const localeOk68 = lpStat68.removed === 2 && lpStat68.kept === 3 && lpStat68.savedBytes === 200 &&
      left68 === 'en-US.pak,zh-CN.pak,zh-TW.pak' &&
      srcRe(b68, /pruneLocales\((?:paths\[0\]|appRoot)\)/) && srcHas(b68, "lib\\/word-extractor");

    const outW68 = path.join(PROFILE, 'docx-worker-out.docx');
    const wres68 = await new Promise(function (resolve) {
      const { Worker } = require('worker_threads');
      const w = new Worker(path.join(ROOT, 'desktop', 'docx-worker.js'), {
        workerData: { fn: 'fillTemplate', mod: path.join(ROOT, 'desktop', 'docx-engine.js'),
          args: [path.join(ROOT, 'desktop', 'assets', 'template.docx'), [], outW68] }
      });
      let settled = false;
      const done = function (v) { if (settled) return; settled = true; try { Promise.resolve(w.terminate()).catch(function () { }); } catch (e) { } resolve(v); };
      const to = setTimeout(function () { done({ ok: false, error: 'timeout' }); }, 30000);
      w.on('message', function (m) { clearTimeout(to); done(m); });
      w.on('error', function (e) { clearTimeout(to); done({ ok: false, error: String(e && e.message || e) }); });
    });
    const workerRunOk68 = !!(wres68 && wres68.ok && fs.existsSync(outW68) && fs.statSync(outW68).size > 100000 &&
      wres68.result && typeof wres68.result.filled === 'number');

    const txDir68 = path.join(ROOT, 'app', 'tx', 'c');
    const txFiles68 = fs.readdirSync(txDir68);
    const webpN68 = txFiles68.filter(function (n) { return /\.webp$/i.test(n); }).length;
    const jpgN68 = txFiles68.filter(function (n) { return /\.jpg$/i.test(n); }).length;
    const crop68 = fs.readFileSync(path.join(ROOT, 'desktop', 'tx-crop.ps1'), 'utf8');
    const cropOk68 = srcHas(crop68, "$name = $stem + '.webp'") && srcHas(crop68, "$files.Add('c/' + $name)") &&
      fs.existsSync(path.join(ROOT, 'desktop', 'tx-webp.js')) && srcHas(b68, "tx-webp\\.js");
    const webpOk68 = webpN68 >= 118 && jpgN68 === 0 && cropOk68;

    report('性能/体积：Word 导出走 worker_threads 且主进程不再同步填充；打包裁剪多余语言包；条文截图转 WebP 无旧 JPG 残留',
      workerOk68 && localeOk68 && workerRunOk68 && webpOk68,
      JSON.stringify({ workerOk68, localeOk68, workerRunOk68, webpN68, jpgN68, cropOk68, filled: wres68 && wres68.result && wres68.result.filled }));
  } catch (e) { report('性能/体积优化回归', false, String(e && e.stack || e)); }

  /* 69. 导出占用友好交互：~$ 锁检测、重试/自动另存为（2）/取消、暂存一次生成、完成后打开文件夹/文档 */
  try {
    const lock69 = require('../../desktop/export-lock.js');
    const aw69 = require('../../desktop/atomic-write.js');
    const d69 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-export69-'));
    const target69 = path.join(d69, '测试报告.docx');
    fs.writeFileSync(target69, 'old');
    const cands69 = lock69.wordLockCandidates(target69);
    const candOk69 = cands69.indexOf(path.join(d69, '~$测试报告.docx')) >= 0 &&
      cands69.indexOf(path.join(d69, '~$报告.docx')) >= 0;
    const cleanDetect69 = lock69.detectDocxLock(target69);
    const lockFile69 = path.join(d69, '~$报告.docx');
    fs.writeFileSync(lockFile69, 'word-lock');
    const lockedDetect69 = lock69.detectDocxLock(target69);

    let factory69 = 0, prompt69 = 0, promptInfo69 = null;
    const resRename69 = await lock69.writeWithOccupancyPrompt(target69, function () {
      factory69++; return Buffer.from('new-content');
    }, {
      prompt: async function (outPath, info) { prompt69++; promptInfo69 = info; return 'rename'; },
      write: function (p, buf) { aw69.writeFileAtomicSync(p, buf); }
    });
    const target2_69 = path.join(d69, '测试报告（2）.docx');
    const renameOk69 = resRename69.ok && resRename69.path === target2_69 && resRename69.renamed &&
      factory69 === 1 && prompt69 === 1 && /锁文件/.test((promptInfo69 && promptInfo69.reason) || '') &&
      fs.readFileSync(target69, 'utf8') === 'old' && fs.readFileSync(target2_69, 'utf8') === 'new-content';

    try { fs.unlinkSync(lockFile69); } catch (e0) { }
    let attempts69 = 0, factoryRetry69 = 0, promptRetry69 = 0;
    const resRetry69 = await lock69.writeWithOccupancyPrompt(target69, function () {
      factoryRetry69++; return Buffer.from('retry-ok');
    }, {
      prompt: async function () { promptRetry69++; return 'retry'; },
      write: function (p, buf) {
        attempts69++;
        if (attempts69 === 1) { const er = new Error('locked'); er.code = 'EBUSY'; throw er; }
        aw69.writeFileAtomicSync(p, buf);
      }
    });
    const retryOk69 = resRetry69.ok && resRetry69.path === target69 && attempts69 === 2 &&
      factoryRetry69 === 1 && promptRetry69 === 1 && fs.readFileSync(target69, 'utf8') === 'retry-ok';

    fs.writeFileSync(lockFile69, 'word-lock-again');
    let factoryCancel69 = 0, promptCancel69 = 0;
    const resCancel69 = await lock69.writeWithOccupancyPrompt(target69, function () {
      factoryCancel69++; return Buffer.from('should-not-write');
    }, { prompt: async function () { promptCancel69++; return 'cancel'; } });
    const cancelOk69 = resCancel69.ok === false && resCancel69.canceled === true &&
      promptCancel69 === 1 && factoryCancel69 === 1 && fs.readFileSync(target69, 'utf8') === 'retry-ok';

    const main69 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const pre69 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const app69 = readAppSource();
    const html69 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const wireOk69 = srcHas(main69, "const EXPORT_LOCK = require('./export-lock.js')") &&
      srcHas(main69, "async function askOccupiedChoice") && srcHas(main69, "'重试', btnRename, '取消'") &&
      srcHas(main69, "自动另存为（2）") && srcHas(main69, "async function exportStagedSingle") &&
      srcHas(main69, "writeWithOccupancyPrompt") &&
      srcHas(main69, "ipcMain.handle('export:open-file'") && srcHas(main69, "ipcMain.handle('export:open-dir'") &&
      srcHas(main69, "shell.openPath(abs)") && srcHas(pre69, "exportOpenFile:") && srcHas(pre69, "exportOpenDir:") &&
      srcHas(html69, "id=\"expDone\"") && srcHas(app69, "function showExportDone") &&
      srcHas(app69, "data-exp-open") && srcHas(app69, "function openExportedDir") &&
      !srcRe(main69, /runDocxWorker[^\n]*r\.filePath/) && srcRe(main69, /runDocxWorker[^\n]*stage/);
    try { fs.rmSync(d69, { recursive: true, force: true }); } catch (e0) { }
    report('导出占用友好交互：~$ 锁检测、重试/自动另存（2）/取消不重算、成功后弹窗可打开文件夹或文档',
      candOk69 && cleanDetect69.locked === false && lockedDetect69.locked === true &&
      renameOk69 && retryOk69 && cancelOk69 && wireOk69,
      JSON.stringify({ candOk69, cleanDetect69, lockedDetect69, renameOk69, retryOk69, cancelOk69, wireOk69 }));
  } catch (e) { report('导出占用友好交互回归', false, String(e && e.stack || e)); }

  /* 70. PDF/OCR 批量单页容错：单页渲染超时隔离、总超时回收已渲染页、失败页明确标出 */
  try {
    const ex70 = require('../../desktop/extract.js');
    const d70 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-pdf70-'));
    const p1_70 = path.join(d70, 'page-001.png');
    const p3_70 = path.join(d70, 'page-003.png');
    fs.writeFileSync(p1_70, Buffer.from([137, 80, 78, 71]));
    fs.writeFileSync(p3_70, Buffer.alloc(0));
    const parsed70 = ex70._parsePdf2PngResult('__PAGES__5\n__READ__1\n__PFAIL__2 render timed out after 20s\n' + p1_70, d70, [1, 2, 3], true);
    const parsed70b = ex70._parsePdf2PngResult('__PAGES__5\n__READ__1\n__PFAIL__2 bad page\n' + p1_70, d70, [1, 2, 3], false);
    const scan70 = ex70._scanRenderedPngs(d70);
    const miss70 = ex70._missingPdfPages([1, 2, 3], [p1_70]);
    const parse70Ok = parsed70.timedOut === true && parsed70.pages === 5 && parsed70.files.length === 1 &&
      /page-001\.png$/.test(parsed70.files[0]) && parsed70.failed.length === 2 &&
      parsed70.failed.some(x => x.page === 2 && /timed out/.test(x.error)) &&
      parsed70.failed.some(x => x.page === 3 && /渲染超时/.test(x.error)) &&
      parsed70b.timedOut === false && parsed70b.failed.length === 1 && parsed70b.failed[0].page === 2 &&
      scan70.length === 1 && /page-001\.png$/.test(scan70[0]) && miss70.join(',') === '2,3';

    const psPath70 = path.join(ROOT, 'desktop', 'pdf2png.ps1');
    const psSrc70 = fs.readFileSync(psPath70, 'utf8');
    const psOk70 = srcRe(psSrc70, /\$PageTimeoutSec\s*=\s*20/) && srcRe(psSrc70, /\$pageTimeoutMs\s*=/) &&
      srcHas(psSrc70, "if (-not $netTask.Wait([int]$TimeoutMs))") &&
      srcHas(psSrc70, "PDF page render timed out after") && srcHas(psSrc70, "__PFAIL__");
    const { execFileSync } = require('child_process');
    const psExe70 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let psSyntax70 = '', psParseOk70 = false;
    try {
      const qp70 = psPath70.replace(/'/g, "''");
      const cmd70 = "$e=$null;$t=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('" + qp70 +
        "',[ref]$t,[ref]$e); if($e.Count -gt 0){ $e | ForEach-Object { $_.Message }; exit 1 } else { 'ok' }";
      psSyntax70 = String(execFileSync(psExe70, ['-NoProfile', '-Command', cmd70], { encoding: 'utf8', timeout: 15000 })).trim();
      psParseOk70 = psSyntax70 === 'ok';
    } catch (eP70) { psSyntax70 = String((eP70 && (eP70.stdout || eP70.message)) || eP70); }
    const extSrc70 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const appSrc70 = readAppSource();
    const srcOk70 = srcHas(extSrc70, "function parsePdf2PngResult") && srcHas(extSrc70, "scanRenderedPngs(outDir)") &&
      srcHas(extSrc70, "PDF 渲染超时，未生成图片") && srcHas(extSrc70, "可改用视觉模型读图或人工核对原 PDF") &&
      srcHas(appSrc70, "可改用视觉模型读图或人工核对原 PDF");
    try { fs.rmSync(d70, { recursive: true, force: true }); } catch (e0) { }
    report('OCR/PDF 单页容错：渲染单页限时 20 秒不拖死整批，总超时回收已成功页并标出失败页，PS 脚本语法通过',
      parse70Ok && psOk70 && psParseOk70 && srcOk70,
      JSON.stringify({ parse70Ok, psOk70, psParseOk70, psSyntax70: psSyntax70.slice(0, 160), srcOk70 }));
  } catch (e) { report('OCR/PDF 单页容错回归', false, String(e && e.stack || e)); }

  /* 71. 夜间模式：顶栏开关切换 + 持久化 + 主要界面深色生效，打印样式不被污染 */
  try {
    const html71 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const css71 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const app71 = readAppSource();
    const darkStart71 = css71.search(/@media screen\{\r?\nhtml\[data-theme="dark"\]\{/);
    const cssSrcOk71 = srcRe(html71, /id="btnTheme"[^>]*aria-pressed="false"/) &&
      srcRe(app71, /THEME_KEY\s*=\s*'gbrpt_theme'/) &&
      srcRe(app71, /themeApply\(themeRead\(\),\s*false\)/) &&
      srcRe(app71, /b\.addEventListener\('click',\s*function \(\) \{ themeToggle\(\); \}\)/) &&
      darkStart71 > 0 && css71.indexOf('@media print', darkStart71) < 0 &&
      srcHas(css71, "html{color-scheme:light}") &&
      srcHas(css71, "html[data-theme=\"dark\"] body{") &&
      srcHas(css71, "html[data-theme=\"dark\"] .card{") &&
      srcHas(css71, "html[data-theme=\"dark\"] .tbl th,html[data-theme=\"dark\"] .tbl td{") &&
      srcHas(css71, "html[data-theme=\"dark\"] .field input") &&
      srcHas(css71, "html[data-theme=\"dark\"] .srch-box") &&
      srcHas(css71, "html[data-theme=\"dark\"] .pre-box");

    const init71 = await run(`(function(){
      var h = document.documentElement, b = document.getElementById('btnTheme');
      return { t: h.getAttribute('data-theme'), pressed: b && b.getAttribute('aria-pressed'), txt: b && b.textContent, title: b && b.title, aria: b && b.getAttribute('aria-label') };
    })()`);
    await run(`document.getElementById('btnTheme').click()`);
    await new Promise(r => setTimeout(r, 350));
    const dark71 = await run(`(function(){
      var b = document.getElementById('btnTheme');
      var h = document.documentElement, inp = document.querySelector('.field input'), card = document.querySelector('.card');
      var c = getComputedStyle(h), body = getComputedStyle(document.body);
      return {
        t: h.getAttribute('data-theme'), stored: localStorage.getItem('gbrpt_theme'),
        pressed: b.getAttribute('aria-pressed'), txt: b.textContent, title: b.title, aria: b.getAttribute('aria-label'),
        bgVar: c.getPropertyValue('--bg').trim(), inkVar: c.getPropertyValue('--ink').trim(),
        bodyBg: body.backgroundColor, bodyColor: body.color,
        cardBg: card ? getComputedStyle(card).backgroundColor : '',
        inputBg: inp ? getComputedStyle(inp).backgroundColor : '',
        cssColor: c.colorScheme
      };
    })()`);
    const darkOk71 = dark71 && dark71.t === 'dark' && dark71.stored === 'dark' &&
      dark71.pressed === 'true' && dark71.txt === '☀' && dark71.title === '切换到日间模式' && dark71.aria === '切换到日间模式' &&
      dark71.bgVar === '#0d1512' && dark71.inkVar === '#e8f1ec' &&
      /rgb\(13,\s*21,\s*18\)/.test(dark71.bodyBg || '') &&
      /rgb\(232,\s*241,\s*236\)/.test(dark71.bodyColor || '') &&
      (!dark71.cardBg || !/255,\s*255,\s*255/.test(dark71.cardBg)) &&
      /rgb\(22,\s*33,\s*28\)/.test(dark71.inputBg || '') &&
      /dark/.test(dark71.cssColor || '');

    /* 新开一份页面：主题偏好应从 localStorage 恢复，而不是回到浅色 */
    const wTheme = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true }
    });
    await wTheme.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1', fresh: '1' } });
    await new Promise(r => setTimeout(r, 800));
    const persisted71 = await wTheme.webContents.executeJavaScript(`(function(){
      var h = document.documentElement, b = document.getElementById('btnTheme');
      return { t: h.getAttribute('data-theme'), stored: localStorage.getItem('gbrpt_theme'),
        pressed: b && b.getAttribute('aria-pressed'), txt: b && b.textContent, title: b && b.title, aria: b && b.getAttribute('aria-label') };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    wTheme.destroy();

    const light71 = await run(`(function(){
      var b = document.getElementById('btnTheme');
      b.click();
      var h = document.documentElement;
      return { t: h.getAttribute('data-theme'), stored: localStorage.getItem('gbrpt_theme'),
        pressed: b.getAttribute('aria-pressed'), txt: b.textContent, title: b.title, aria: b.getAttribute('aria-label'),
        bgVar: getComputedStyle(h).getPropertyValue('--bg').trim(),
        cssColor: getComputedStyle(h).colorScheme };
    })()`);
    const lightOk71 = light71 && light71.t === 'light' && light71.stored === 'light' &&
      light71.pressed === 'false' && light71.txt === '🌙' && light71.title === '切换到夜间模式' && light71.aria === '切换到夜间模式' && light71.bgVar !== '#0d1512' &&
      light71.cssColor === 'light' &&
      init71 && init71.t === 'light' && init71.pressed === 'false' && init71.txt === '🌙' && init71.title === '切换到夜间模式' && init71.aria === '切换到夜间模式' &&
      persisted71 && persisted71.t === 'dark' && persisted71.stored === 'dark' &&
      persisted71.pressed === 'true' && persisted71.txt === '☀' && persisted71.title === '切换到日间模式' && persisted71.aria === '切换到日间模式';

    report('夜间模式：顶栏开关切换（仅图标，文字放入提示与无障碍标签）、样式/表单/弹窗深色生效、localStorage 持久化，打印保持原样',
      cssSrcOk71 && darkOk71 && lightOk71,
      JSON.stringify({ cssSrcOk71, init71, dark71, persisted71, light71 }));
  } catch (e) { report('夜间模式回归', false, String(e && e.stack || e)); }

  /* 72. 版权与使用条款：LICENSE/README 明确非开源、禁止修改后分发，package.json 指向 LICENSE */
  try {
    const lic72 = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
    const readme72 = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const pkg72 = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    const ok72 = srcHas(lic72, "Copyright (c) 2026 nqw. All Rights Reserved.") &&
      srcHas(lic72, "公开可见不等于开源") && srcHas(lic72, "未经著作权人事先书面许可") &&
      srcHas(lic72, "修改、改编、翻译、二次开发本作品的源代码或安装包") &&
      srcHas(lic72, "对外复制、发布、上传、传播、出售") && srcHas(lic72, "第三方组件") &&
      srcHas(readme72, "非开源") && srcHas(readme72, "禁止修改本作品的源代码或安装包后对外分发") &&
      srcHas(readme72, "LICENSE") && pkg72.license === 'SEE LICENSE IN LICENSE';
    report('版权与使用条款：LICENSE/README 明确非开源、禁止修改后分发，package.json 指向 LICENSE',
      ok72, JSON.stringify({ ok72, license: pkg72.license }));
  } catch (e) { report('版权与使用条款回归', false, String(e && e.stack || e)); }

  /* 73. 发布署名与官方标识：exe 元数据改为作者版权、顶栏显示官方版本号、发布流程带 sha256/签名 */
  try {
    const pkg73 = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    const build73 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const html73 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const app73 = readAppSource();
    const css73 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const readme73 = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const upd73 = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const ok73 = pkg73.author === 'nqw' && pkg73.license === 'SEE LICENSE IN LICENSE' &&
      srcRe(build73, /appCopyright:\s*'Copyright © 2026 nqw\. All Rights Reserved\.'/) &&
      srcRe(build73, /CompanyName:\s*'nqw'/) && !srcHas(build73, "WorkBuddy") && !/WorkBuddy/.test(JSON.stringify(pkg73)) &&
      srcHas(html73, "id=\"verBadge\"") && srcHas(app73, "verBadge") && srcHas(app73, "官方版 v") &&
      srcHas(css73, "ver-badge") && srcHas(readme73, "官方发布与校验") &&
      srcHas(upd73, "assetName + '.sha256'") && srcHas(upd73, "assetName + '.sig'") &&
      srcHas(upd73, "const assetName = `green-building-report-${opt.version}-win32-x64.zip`;");
    try { ipcMain.removeHandler('update:info'); } catch (e0) { }
    ipcMain.handle('update:info', async () => ({
      ok: true, version: '1.0.0', packaged: true, cfg: { mode: 'github', owner: '', repo: '' }
    }));
    const w73 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-73' }
    });
    await w73.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1900));
    const badge73 = await w73.webContents.executeJavaScript(`(function(){
      var b = document.getElementById('verBadge');
      return { hidden: !!(b && b.hidden), text: (b && b.textContent) || '', title: (b && b.title) || '' };
    })()`, true).catch(e => ({ err: String(e && e.message || e) }));
    w73.destroy();
    /* 离线/更新源读取失败时，官方版标识仍由主进程随窗口上下文同步带来的本地版本号立即显示 */
    let w73b = null;
    let badge73b = null;
    try {
      mocks.winContextMock = () => ({
        stdId: 'gb50378-2024', wid: 7391, loadGen: 0, persist: false, appVersion: '9.9.9',
        standard: {
          id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', shortName: 'GB/T 50378',
          title: '绿色建筑评价标准', scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js']
        }
      });
      ipcMain.removeHandler('update:info');
      ipcMain.handle('update:info', async () => { throw new Error('mock offline'); });
      w73b = new BrowserWindow({
        show: false,
        webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'temp:gb-regress-73b' }
      });
      await w73b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      await new Promise(r => setTimeout(r, 900));
      badge73b = await w73b.webContents.executeJavaScript(`(function(){
        var b = document.getElementById('verBadge');
        return { hidden: !!(b && b.hidden), text: (b && b.textContent) || '', title: (b && b.title) || '' };
      })()`, true).catch(e => ({ err: String(e && e.message || e) }));
    } finally {
      try { if (w73b && !w73b.isDestroyed()) w73b.destroy(); } catch (e73b) { }
      mocks.winContextMock = null;
      ipcMain.removeHandler('update:info');
      ipcMain.handle('update:info', async () => ({ ok: true, version: '1.0.0', packaged: true, cfg: { mode: 'github', owner: '', repo: '' } }));
    }
    const ok73b = ok73 && badge73 && badge73.hidden === false &&
      badge73.text === '官方版 v1.0.0' && /非官方/.test(badge73.title || '') &&
      badge73b && badge73b.hidden === false && badge73b.text === '官方版 v9.9.9' && /非官方/.test(badge73b.title || '');
    report('发布署名与官方标识：exe 元数据/package.json 改为作者署名，顶栏显示官方版本号（离线/更新源异常也有本地版本兜底），发布保留 sha256 与数字签名',
      ok73b, JSON.stringify({ author: pkg73.author, license: pkg73.license, ok73, badge73, badge73b }));
  } catch (e) { report('发布署名与官方标识回归', false, String(e && e.stack || e)); }

  /* 74. 自动存档等待队列按序号结算、无改动关窗先回执、.doc 转换清理不自递归 */
  let ackOn74 = null;
  let cancelOn74 = null;
  try {
    const appSrc74 = readAppSource();
    const extSrc74 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const dropM74 = /const dropOut = function \(\) \{([^}]*)\};/.exec(extSrc74);
    const dropBody74 = dropM74 ? dropM74[1] : '';
    const dropOk74 = !!dropM74 && !srcRe(dropBody74, /dropOut\s*\(/) &&
      srcHas(dropBody74, "dropTmpFile(out)") && srcHas(dropBody74, "dropTmpFile(srcCopy)");
    const srcOk74 = srcHas(appSrc74, "var hit = err ? (w.seq === seq) : (w.seq <= seq);") &&
      !srcHas(appSrc74, "AUTO.settled.push(function") &&
      srcRe(appSrc74, /if \(r && r\.local\) \{[\s\S]{0,500}?settleSave\(AUTO\.saveSeq, null\)/) &&
      (srcMatch(appSrc74, /catch \(e\) \{ settleSave\(seq, e\); return false; \}/g) || []).length >= 2 &&
      srcRe(appSrc74, /function closeQuiet\(\) \{[\s\S]{0,500}?GBApi\.ackClose[\s\S]{0,300}?Promise\.resolve\(flush\(\)\)/);
    report('.doc 转换失败清理不再自递归，存档失败/local 分支会结算等待',
      dropOk74 && srcOk74, JSON.stringify({ dropOk74, srcOk74, dropBody74: dropBody74.slice(0, 120) }));

    let calls74 = [], res74 = [];
    mocks.autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    mocks.autoPatchMock = (e, patch) => new Promise(res => { calls74.push(patch); res74.push(res); });
    const w74 = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'temp:gb-regress-74', preload: path.join(ROOT, 'desktop', 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true
      }
    });
    try {
      await w74.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      await new Promise(r => setTimeout(r, 1300));
      const run74 = code => w74.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
      await run74(`window.__T74 = {}; window.__T74.p1 = window.__gbTest.flush().then(function(){ window.__T74.t1 = 1; return 'p1'; }); true`);
      for (let i = 0; i < 60 && calls74.length < 1; i++) await new Promise(r => setTimeout(r, 20));
      const snapA74 = await run74(`window.__gbTest.autoSnap()`);
      await run74(`window.__T74.p2 = window.__gbTest.flush().then(function(){ window.__T74.t2 = 1; return 'p2'; }); true`);
      for (let i = 0; i < 60 && calls74.length < 2; i++) await new Promise(r => setTimeout(r, 20));
      const snapB74 = await run74(`window.__gbTest.autoSnap()`);
      if (res74[0]) res74[0]({ ok: true });
      await new Promise(r => setTimeout(r, 70));
      const afterOld74 = await run74(`(function(){
        return { t1: !!window.__T74.t1, t2: !!window.__T74.t2, snap: window.__gbTest.autoSnap(), tag: (document.getElementById('saveTag') || {}).textContent || '' };
      })()`);
      if (res74[1]) res74[1]({ ok: true });
      await new Promise(r => setTimeout(r, 70));
      const afterBoth74 = await run74(`(function(){
        return { t1: !!window.__T74.t1, t2: !!window.__T74.t2, snap: window.__gbTest.autoSnap(), tag: (document.getElementById('saveTag') || {}).textContent || '' };
      })()`);
      /* local 分支：主进程说窗口只能内存存档，等待中的 flush 必须立即放行，不能等 3 秒超时 */
      await run74(`window.__T74.p3 = window.__gbTest.flush().then(function(){ window.__T74.t3 = 1; return 'p3'; }); true`);
      for (let i = 0; i < 60 && calls74.length < 3; i++) await new Promise(r => setTimeout(r, 20));
      if (res74[2]) res74[2]({ local: true });
      let localDone74 = false;
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 25));
        localDone74 = await run74(`!!window.__T74.t3`);
        if (localDone74 === true) break;
      }
      const snapLocal74 = await run74(`(function(){
        return { snap: window.__gbTest.autoSnap(), t3: !!window.__T74.t3, tag: (document.getElementById('saveTag') || {}).textContent || '' };
      })()`);
      const waitOk74 = !!(snapA74 && snapA74.saving === true && snapA74.waiting === 1 &&
        snapB74 && snapB74.waiting === 2 && calls74.length >= 2 &&
        afterOld74 && afterOld74.t1 === true && afterOld74.t2 === false &&
        afterOld74.snap.saving === true && afterOld74.snap.waiting === 1 &&
        afterBoth74 && afterBoth74.t1 === true && afterBoth74.t2 === true &&
        afterBoth74.snap.saving === false && afterBoth74.snap.waiting === 0 &&
        localDone74 === true && snapLocal74 && snapLocal74.t3 === true &&
        snapLocal74.snap.localOnly === true && snapLocal74.snap.waiting === 0 && snapLocal74.snap.saving === false &&
        /临时窗口·关闭即丢/.test(snapLocal74.tag || ''));
      report('自动存档等待队列按序号放行：旧回包不提前放行新 flush，local 分支立即结算不干等 3 秒',
        waitOk74, JSON.stringify({ snapA74, snapB74, afterOld74, afterBoth74, snapLocal74, calls: calls74.length }));
    } finally {
      try { if (!w74.isDestroyed()) w74.destroy(); } catch (e) { }
    }

    /* 无改动关窗：先回 ackClose 撤掉主进程 4 秒强关定时器，再等 flush 落盘后 closeApp */
    let calls74b = [], res74b = [];
    mocks.autoPatchMock = (e, patch) => new Promise(res => { calls74b.push(patch); res74b.push(res); });
    const ack74 = [], close74 = [];
    ackOn74 = () => ack74.push(Date.now());
    ipcMain.on('app:close-ack', ackOn74);
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    ipcMain.handle('app:close', async (e, payload) => { close74.push({ at: Date.now(), payload: payload || null }); return { ok: true }; });
    const w74b = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'temp:gb-regress-74b', preload: path.join(ROOT, 'desktop', 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true
      }
    });
    try {
      await w74b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      await new Promise(r => setTimeout(r, 1200));
      w74b.webContents.send('app:ask-close', { primary: true });
      await new Promise(r => setTimeout(r, 120));
      const ackBefore74 = { ack: ack74.length, calls: calls74b.length, close: close74.length };
      if (res74b[0]) res74b[0]({ ok: true });
      await new Promise(r => setTimeout(r, 150));
      const closeAfter74 = {
        ack: ack74.length, close: close74.length,
        order: !!(close74[0] && ack74[0] && ack74[0] <= close74[0].at),
        remember: !!(close74[0] && close74[0].payload && close74[0].payload.remember === true)
      };
      report('无改动关窗先回执：先 ackClose 撤掉强关定时器，等本机存档落稳后再 closeApp',
        ackBefore74.ack === 1 && ackBefore74.calls >= 1 && ackBefore74.close === 0 &&
        closeAfter74.ack === 1 && closeAfter74.close === 1 && closeAfter74.order === true && closeAfter74.remember === true,
        JSON.stringify({ ackBefore74, closeAfter74 }));
    } finally {
      try { if (!w74b.isDestroyed()) w74b.destroy(); } catch (e) { }
    }

    /* 74c. 自动存档 3 秒超时不能当成成功：flush 明确返回失败；关窗取消且不关窗；切换规范不继续 */
    const patchRes74c = [];
    mocks.autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    mocks.autoPatchMock = (e, patch) => new Promise(res => { patchRes74c.push(res); });
    let close74c = 0, cancel74c = 0;
    cancelOn74 = () => { cancel74c++; };
    ipcMain.on('app:close-cancel', cancelOn74);
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    ipcMain.handle('app:close', async () => { close74c++; return { ok: true }; });
    const sw74c = [];
    try { ipcMain.removeHandler('standard:list'); } catch (e) { }
    try { ipcMain.removeHandler('standard:switch'); } catch (e) { }
    ipcMain.handle('standard:list', async () => ({
      ok: true, current: 'gb50378-2024',
      standards: [
        { id: 'gb50378-2024', name: 'GB/T 50378-2024', current: true, open: true },
        { id: 'gb50878-2013', name: 'GB/T 50878-2013', current: false, open: true }
      ]
    }));
    ipcMain.handle('standard:switch', async (e, payload) => { sw74c.push(payload || null); return { ok: true }; });
    const w74c = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'temp:gb-regress-74c', preload: path.join(ROOT, 'desktop', 'preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true
      }
    });
    try {
      await w74c.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      await new Promise(r => setTimeout(r, 1300));
      const run74c = code => w74c.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
      await run74c(`window.__T74c = { t0: performance.now() };
        window.__T74c.p = window.__gbTest.flush().then(function (r) {
          window.__T74c.ms = performance.now() - window.__T74c.t0; window.__T74c.r = r;
        }); true`);
      let timeoutRes74c = null;
      for (let i = 0; i < 90; i++) {
        await new Promise(r => setTimeout(r, 50));
        timeoutRes74c = await run74c(`window.__T74c && window.__T74c.r ? { ms: window.__T74c.ms, r: window.__T74c.r } : null`);
        if (timeoutRes74c) break;
      }
      const snapTimeout74c = await run74c(`window.__gbTest.autoSnap()`);
      if (patchRes74c[0]) patchRes74c[0]({ ok: true });
      await new Promise(r => setTimeout(r, 120));
      const snapLate74c = await run74c(`window.__gbTest.autoSnap()`);
      const flushTimeoutOk74c = !!(timeoutRes74c && timeoutRes74c.r && timeoutRes74c.r.ok === false &&
        timeoutRes74c.r.timeout === true && /超时/.test(timeoutRes74c.r.error || '') &&
        timeoutRes74c.ms >= 2900 && timeoutRes74c.ms < 3800 &&
        snapTimeout74c && snapTimeout74c.saving === true && snapTimeout74c.waiting === 0 &&
        snapLate74c && snapLate74c.saving === false);

      /* 关窗：flush 超时后必须 cancelClose 并保留窗口，不能调用 app:close */
      const ackBefore74c = close74c;
      w74c.webContents.send('app:ask-close', { primary: true });
      await new Promise(r => setTimeout(r, 3300));
      const closeView74c = await run74c(`(function () {
        return {
          toast: (document.getElementById('toast') || {}).textContent || '',
          clsHidden: (document.getElementById('cls') || {}).hidden
        };
      })()`);
      const closeVals74c = { close: close74c - ackBefore74c, cancel: cancel74c };
      if (patchRes74c[1]) patchRes74c[1]({ ok: true });
      await new Promise(r => setTimeout(r, 120));
      const closeTimeoutOk74c = !!(closeVals74c.close === 0 && closeVals74c.cancel >= 1 &&
        closeView74c && closeView74c.clsHidden === true &&
        /自动存档写入超时/.test(closeView74c.toast || '') && /已取消关窗/.test(closeView74c.toast || ''));

      /* 切换规范：flush 超时后不能调用 standard:switch */
      await run74c(`document.getElementById('stdName').click(); true`);
      await new Promise(r => setTimeout(r, 220));
      const picked74c = await run74c(`(function () {
        var b = document.querySelector('#stdMenu [data-std="gb50878-2013"]');
        if (!b) return false; b.click(); return true;
      })()`);
      await new Promise(r => setTimeout(r, 3300));
      const switchView74c = await run74c(`(function () {
        return { toast: (document.getElementById('toast') || {}).textContent || '' };
      })()`);
      const switchTimeoutOk74c = !!(picked74c === true && sw74c.length === 0 &&
        switchView74c && /自动存档写入超时/.test(switchView74c.toast || '') && /已取消切换规范/.test(switchView74c.toast || ''));
      if (patchRes74c[2]) patchRes74c[2]({ ok: true });
      await new Promise(r => setTimeout(r, 100));

      const tabsSrc74c = fs.readFileSync(path.join(ROOT, 'app', 'files-tabs.js'), 'utf8');
      const updSrc74c = fs.readFileSync(path.join(ROOT, 'app', 'update-ui.js'), 'utf8');
      const exitSrc74c = fs.readFileSync(path.join(ROOT, 'app', 'exit-ui.js'), 'utf8');
      const callersOk74c = srcHas(tabsSrc74c, "waitFlushForAction('切换规范')") &&
        srcHas(tabsSrc74c, "waitFlushForAction('新开窗口')") &&
        srcHas(tabsSrc74c, "waitFlushForAction('新建报告')") &&
        srcHas(updSrc74c, '已取消安装并保留当前窗口') &&
        srcHas(exitSrc74c, '已取消关窗') && srcHas(exitSrc74c, '已取消切换') &&
        srcHas(exitSrc74c, 'function flushOk(r)');
      report('自动存档 3 秒超时明确返回失败：关窗取消并提示重试、切换规范/新开窗口/新建/更新安装均不继续',
        flushTimeoutOk74c && closeTimeoutOk74c && switchTimeoutOk74c && callersOk74c,
        JSON.stringify({ timeoutRes74c, snapTimeout74c, snapLate74c, closeVals74c, closeView74c,
          picked74c, swCalls: sw74c.length, switchView74c, callersOk74c }));
    } finally {
      try { if (!w74c.isDestroyed()) w74c.destroy(); } catch (e) { }
    }
  } catch (e) { report('自动存档等待与关窗回执回归', false, String(e && e.stack || e)); }
  finally {
    if (ackOn74) ipcMain.removeListener('app:close-ack', ackOn74);
    if (cancelOn74) ipcMain.removeListener('app:close-cancel', cancelOn74);
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    try { ipcMain.removeHandler('standard:list'); } catch (e) { }
    try { ipcMain.removeHandler('standard:switch'); } catch (e) { }
    mocks.autoGetMock = null; mocks.autoPatchMock = null;
  }

  /* 75. 项目概况总建筑面积不误取地上/地下分项；OCR 空页/失败页不使来源页码前移、整批失败按实际页数提示 */
  try {
    const desc75 = await run(`(function(){
      var T = window.__gbTest;
      return {
        rev: T.szExtractDesc('项目名称：面积测试\\n地上总建筑面积：15000㎡\\n地下总建筑面积：5000㎡\\n总建筑面积：20000㎡'),
        onlySub: T.szExtractDesc('地上总建筑面积：15000㎡\\n地下总建筑面积：5000㎡'),
        mixed: T.szExtractDesc('总建筑面积：36000㎡，其中地上建筑面积：30000㎡，地下建筑面积：6000㎡')
      };
    })()`);
    const descOk75 = !!(desc75 && desc75.rev && desc75.rev.areaAbove === '15000' && desc75.rev.areaBelow === '5000' &&
      desc75.rev.areaTotal === '20000' && desc75.onlySub && desc75.onlySub.areaAbove === '15000' &&
      desc75.onlySub.areaBelow === '5000' && !desc75.onlySub.areaTotal &&
      desc75.mixed && desc75.mixed.areaAbove === '30000' && desc75.mixed.areaBelow === '6000' && desc75.mixed.areaTotal === '36000');

    const ex75 = require('../../desktop/extract.js');
    const oa75 = ex75._buildOcrPageText(['', '第二页海绵设施', '', '第四页雨水回用']);
    const pageAt75 = function (sub) {
      const hit = oa75.text.indexOf(sub);
      if (hit < 0) return 0;
      let lo = 0, hi = oa75.pageStarts.length - 1, idx = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (+oa75.pageStarts[mid] <= hit) { idx = mid; lo = mid + 1; } else hi = mid - 1;
      }
      return idx + 1;
    };
    const failCnt75 = ex75._ocrFailedPageCount([
      { from: 1, to: 40, count: 40, error: '整批失败' },
      { from: 41, to: 41, count: 1, error: '单页失败' }
    ]);
    const legacyCnt75 = ex75._ocrFailedPageCount([{ from: 1, to: 40, error: '旧记录无 count' }]);
    const extSrc75 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const appSrc75 = readAppSource();
    const wire75 = srcHas(extSrc75, "buildOcrPageText(pageTexts)") &&
      srcHas(extSrc75, "count: batch.length") && srcHas(extSrc75, "ocrFailedPageCount(ocrFailed)") &&
      srcHas(appSrc75, "var ofCnt = f.ocrFailed.reduce") && srcHas(appSrc75, "有 ' + ofCnt + ' 页扫描页未完成");
    const ocrOk75 = oa75.pageStarts.length === 4 && oa75.pageStarts[0] === 0 && oa75.pageStarts[1] === 0 &&
      oa75.pageStarts[2] === oa75.pageStarts[3] && oa75.pageStarts[2] > 0 &&
      pageAt75('第二页海绵设施') === 2 && pageAt75('第四页雨水回用') === 4 &&
      /第 2 页/.test(oa75.text) && /第 4 页/.test(oa75.text) && !/第 1 页/.test(oa75.text) &&
      failCnt75 === 41 && legacyCnt75 === 40 && wire75;
    report('项目概况总建筑面积不误取分项；OCR 空页/失败页不使来源页码前移、整批失败按实际页数提示',
      descOk75 && ocrOk75,
      JSON.stringify({ desc75, pageStarts: oa75.pageStarts, page2: pageAt75('第二页海绵设施'), page4: pageAt75('第四页雨水回用'), failCnt75, legacyCnt75, wire75 }));
  } catch (e) { report('项目概况面积与 OCR 页码回归', false, String(e && e.stack || e)); }

  /* 76. 识别面板/多文件拖入统一读取选项并保留完整读取结果；建筑类型空值不再默认居建且预检提醒 */
  try {
    const r76 = await run(`(async function(){
      var T = window.__gbTest, out = {};
      var oldCfg = localStorage.getItem('gbrpt_ai_cfg_v1');
      try {
        localStorage.setItem('gbrpt_ai_cfg_v1', JSON.stringify({ engine:'local', allPages:false, excelHidden:true, excelAll:false, maxRows:500, maxCols:50, vision:true, docImages:true }));
        var dropCap = null;
        function fakeF(t, n) { return { ok:true, text:t, name:n, path:'/tmp/' + n }; }
        await window.__gbDropMany('7.1.1', ['/x1','/x2'], '', {
          readDocs: function(paths, opts) { dropCap = opts; return Promise.resolve({ files: [fakeF('测试内容A', 'a.txt'), fakeF('测试内容B', 'b.txt')] }); }
        });
        out.dropOpts = dropCap;
        T.impOpen('5.2.10');
        var addCap = null;
        var fullFile = {
          ok:true, path:'/tmp/海绵.pdf', name:'海绵.pdf', text:'第 1 页\\n海绵设施面积 120㎡',
          kind:'pdf', ext:'.pdf', pages:4, read:3, ocrPages:[1,2], ocrNeed:[1,2,5], ocrMax:40, ocrCapped:true,
          ocrFailed:[{ from:5, to:5, count:1, error:'超时' }],
          pageStarts:[0, 20], warnings:['大文件提示：已拆分读取'], key:'k76', cached:false,
          images:[{ dataUrl:'data:image/png;base64,AA', name:'img1.png' }]
        };
        await T.impAdd(['/tmp/海绵.pdf'], { readDocs: function(paths, opts) { addCap = opts; return Promise.resolve({ ok:true, files:[fullFile] }); } });
        out.addOpts = addCap;
        var fl = T.impFiles(), f = fl[fl.length - 1] || {};
        out.keep = { kind:f.kind, pages:f.pages, read:f.read, ocrPages:f.ocrPages, ocrNeed:f.ocrNeed, ocrMax:f.ocrMax,
          ocrCapped:f.ocrCapped, ocrFailed:f.ocrFailed, pageStarts:f.pageStarts, warnings:f.warnings,
          key:f.key, imagesLen:(f.images || []).length, status:f.status, text:f.text };
        out.card = (document.getElementById('impList') || {}).textContent || '';
      } finally {
        if (oldCfg == null) localStorage.removeItem('gbrpt_ai_cfg_v1'); else localStorage.setItem('gbrpt_ai_cfg_v1', oldCfg);
      }
      var blank = T.sanitizeState({ project:{}, c:{} });
      out.blankType = blank.project.type === undefined || blank.project.type === '';
      T.docNew();
      var sel = document.querySelector('#view [data-p="type"]');
      out.sel = sel ? { value: sel.value, first: sel.options[0] ? sel.options[0].textContent : '', n: sel.options.length } : null;
      out.rvBlank = T.rvData().project.typeKey;
      function typeWarn(kind, type) {
        T.rvSetProj({ type: type });
        var c = T.exportPrecheck(kind);
        var hit = (c.items || []).filter(function(x) { return x.focus === 'type'; })[0] || null;
        return { key: T.rvData().project.typeKey, title: hit ? hit.title : '', detail: hit ? hit.detail : '' };
      }
      out.preBlankReview = typeWarn('review', '');
      out.preBlankSelf = typeWarn('self', '');
      out.preUnknown = typeWarn('review', '宿舍建筑');
      out.typeRes = typeWarn('review', '住宅建筑');
      out.typePub = typeWarn('review', '公共建筑');
      out.typeMix = typeWarn('review', '住宅+公建混合');
      T.rvSetProj({ type: '' });
      return out;
    })()`);
    const expOpts76 = { ocrMax:40, excelHidden:true, maxRows:500, maxCols:50, docImages:true };
    const optsEq = o => !!(o && o.ocrMax === expOpts76.ocrMax && o.excelHidden === expOpts76.excelHidden &&
      o.maxRows === expOpts76.maxRows && o.maxCols === expOpts76.maxCols && o.docImages === expOpts76.docImages);
    const keep76 = r76 && r76.keep || {};
    const card76 = (r76 && r76.card) || '';
    const panelOk76 = optsEq(r76 && r76.dropOpts) && optsEq(r76 && r76.addOpts) &&
      keep76.kind === 'pdf' && keep76.pages === 4 && keep76.read === 3 &&
      keep76.ocrMax === 40 && keep76.ocrCapped === true &&
      Array.isArray(keep76.ocrFailed) && keep76.ocrFailed.length === 1 && keep76.ocrFailed[0].from === 5 &&
      Array.isArray(keep76.pageStarts) && keep76.pageStarts.join(',') === '0,20' &&
      Array.isArray(keep76.warnings) && keep76.warnings.length === 1 && keep76.warnings[0].indexOf('大文件提示') >= 0 &&
      keep76.key === 'k76' && keep76.imagesLen === 1 && keep76.status === 'ready' &&
      /大文件提示/.test(card76) && /需要 OCR 的扫描页共 3 页，本次只识别前 2 页（上限 40 页）/.test(card76) &&
      /扫描页有 1 页未完成：第 5 页/.test(card76) && /这份 PDF 共 4 页，本次只读了前 3 页/.test(card76);
    report('识别面板和多文件拖入沿用读取选项，保留页码/警告/OCR 状态并在卡片上提示',
      panelOk76, JSON.stringify({ dropOpts: r76 && r76.dropOpts, addOpts: r76 && r76.addOpts, keep: r76 && r76.keep, card: card76.slice(0, 260) }));

    const appSrc76 = readAppSource();
    const rvEng76 = require('../../desktop/review-engine.js');
    const JSZip76 = require('../../desktop/lib/jszip.min.js');
    const tpl76 = fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'green-review-report.docx'));
    const res76 = await rvEng76.fillBuffer(tpl76, {
      cover: { name:'', builder:'', partners:'', reviewUnit:'', star:0 },
      project: { name:'', builder:'', typeKey:'', areaText:'' },
      summary: { q:0, base:0, bonus:0 }, chapters: {}, scores: {}, clauses: {}, effectImage:''
    });
    const xml76 = await (await JSZip76.loadAsync(res76.buf)).file('word/document.xml').async('string');
    const txt76 = xml76.replace(/<[^>]+>/g, '');
    const rvBlankOk76 = txt76.includes('□居建□公建□混合功能') && !txt76.includes('☑居建');
    const homeOk76 = !!(r76 && r76.blankType === true && r76.sel && r76.sel.value === '' &&
      /请选择/.test(r76.sel.first) && r76.sel.n === 4 && r76.rvBlank === '');
    const preOk76 = !!(r76 && r76.preBlankReview && r76.preBlankReview.key === '' &&
      r76.preBlankReview.title === '未选择建筑类型' &&
      r76.preBlankSelf && r76.preBlankSelf.title === '未选择建筑类型' &&
      r76.preUnknown && r76.preUnknown.key === '' && r76.preUnknown.title === '建筑类型无法识别' &&
      r76.typeRes && r76.typeRes.key === 'r' && r76.typeRes.title === '' &&
      r76.typePub && r76.typePub.key === 'p' && r76.typePub.title === '' &&
      r76.typeMix && r76.typeMix.key === 'mix' && r76.typeMix.title === '');
    const srcTypeOk76 = !srcHas(appSrc76, "if (!x.project.type) x.project.type = '住宅建筑'") &&
      !srcRe(appSrc76, /type:\s*'住宅建筑'/) &&
      srcHas(appSrc76, "var opts = k === 'type' ? ['', '住宅建筑', '公共建筑', '住宅+公建混合']");
    report('建筑类型不再自动补居建：首页空值显示请选择，审查报告不勾建筑类型，预检提醒并只在明确匹配时映射',
      !!(rvBlankOk76 && homeOk76 && preOk76 && srcTypeOk76),
      JSON.stringify({ rvBlankOk76, homeOk76, preOk76, srcTypeOk76, blankType: r76 && r76.blankType, sel: r76 && r76.sel,
        rvBlank: r76 && r76.rvBlank, preBlankReview: r76 && r76.preBlankReview, preUnknown: r76 && r76.preUnknown,
        typeRes: r76 && r76.typeRes, typePub: r76 && r76.typePub, typeMix: r76 && r76.typeMix }));
  } catch (e) { report('识别读取选项与建筑类型空值回归', false, String(e && e.stack || e)); }

  /* 77. 米制 DWG 行聚类按字高缩放；自定义模板文本框/嵌套表格结构守卫 */
  try {
    const dwg77 = require('../../desktop/dwg.js');
    const it77 = (s, x, y, h) => ({ s, x, y, h });
    const h77 = 0.3;
    const litItems77 = [
      it77('房间或场所', 0, 10, h77), it77('照度标准值', 5, 10, h77), it77('照明功率密度', 11, 10, h77), it77('UGR', 17, 10, h77), it77('显色指数', 20, 10, h77),
      it77('规范值', 5, 9.3, h77), it77('设计值', 8, 9.3, h77), it77('规范值', 11, 9.3, h77), it77('设计值', 14, 9.3, h77),
      it77('房间A', 0, 8.6, h77), it77('300', 5, 8.6, h77), it77('320', 8, 8.6, h77), it77('8', 11, 8.6, h77), it77('7.5', 14, 8.6, h77), it77('19', 17, 8.6, h77), it77('80', 20, 8.6, h77),
      it77('房间B', 0, 7.9, h77), it77('200', 5, 7.9, h77), it77('210', 8, 7.9, h77), it77('6', 11, 7.9, h77), it77('5.5', 14, 7.9, h77), it77('22', 17, 7.9, h77), it77('85', 20, 7.9, h77)
    ];
    const litRows77 = dwg77._toRows(litItems77, dwg77._rowTol(litItems77.map(i => i.h)));
    const litTabs77 = dwg77._lightingTables(litRows77);
    const litOk77 = dwg77._rowTol([h77, h77]) < 0.7 && dwg77._rowTol([300]) === 480 &&
      litRows77.length === 4 && litTabs77.length === 1 && litTabs77[0].length === 2 &&
      litTabs77[0][0].split('\t').join('|') === '房间A|300|320|8|7.5|19||80' &&
      litTabs77[0][1].split('\t').join('|') === '房间B|200|210|6|5.5|22||85';

    const eqItems77 = [
      it77('多联机空调系统设备表', 0, 12, h77),
      it77('序号', 0, 10, h77), it77('编号', 2, 10, h77), it77('名称', 4, 10, h77), it77('冷量', 6, 10, h77), it77('风量', 8, 10, h77), it77('数量', 10, 10, h77),
      it77('1', 0, 9.2, h77), it77('VRF-1', 2, 9.2, h77), it77('多联机', 4, 9.2, h77), it77('28', 6, 9.2, h77), it77('10', 8, 9.2, h77), it77('2', 10, 9.2, h77),
      it77('2', 0, 8.4, h77), it77('VRF-2', 2, 8.4, h77), it77('多联机', 4, 8.4, h77), it77('36', 6, 8.4, h77), it77('12', 8, 8.4, h77), it77('1', 10, 8.4, h77)
    ];
    const eqTabs77 = dwg77.equipTables(eqItems77);
    const eqOk77 = eqTabs77.length === 1 && eqTabs77[0].rows.length === 2 &&
      eqTabs77[0].rows[0] === '1\tVRF-1\t多联机\t28\t10\t2' &&
      eqTabs77[0].rows[1] === '2\tVRF-2\t多联机\t36\t12\t1';

    const elItems77 = [
      it77('电梯选型表', 0, 12, h77),
      it77('编号', 0, 10, h77), it77('类别', 2, 10, h77), it77('型号', 4, 10, h77), it77('载重', 6, 10, h77), it77('速度', 8, 10, h77), it77('台数', 10, 10, h77),
      it77('1#', 0, 9.2, h77), it77('乘客电梯', 2, 9.2, h77), it77('TKJ1000', 4, 9.2, h77), it77('1000', 6, 9.2, h77), it77('1.75', 8, 9.2, h77), it77('1', 10, 9.2, h77),
      it77('2#', 0, 8.4, h77), it77('乘客电梯', 2, 8.4, h77), it77('TKJ1000', 4, 8.4, h77), it77('1000', 6, 8.4, h77), it77('1.75', 8, 8.4, h77), it77('1', 10, 8.4, h77)
    ];
    const elTabs77 = dwg77._elevTables(elItems77);
    const elOk77 = elTabs77.length === 1 && elTabs77[0].rows.length === 1 &&
      elTabs77[0].rows[0].includes('乘客电梯') && elTabs77[0].rows[0].includes('TKJ1000') &&
      elTabs77[0].rows[0].split('\t')[2] === '2' && elTabs77[0].rows[0].includes('1#、2#');

    const hh77 = 0.2;
    const hvItems77 = [
      it77('房间名称', 0, 10, hh77), it77('夏季', 4, 10, hh77), it77('t(℃)', 4, 10, hh77), it77('冬季', 10, 10, hh77), it77('t(℃)', 10, 10, hh77), it77('新风量', 12, 10, hh77),
      it77('办公室', 0, 9.1, hh77), it77('26', 4, 9.1, hh77), it77('20', 10, 9.1, hh77), it77('30', 12, 9.1, hh77),
      it77('会议室', 0, 8.7, hh77), it77('25', 4, 8.7, hh77), it77('21', 10, 8.7, hh77), it77('25', 12, 8.7, hh77)
    ];
    const hvRows77 = dwg77._hvacItemTable(hvItems77);
    const hvOk77 = hvRows77.length === 3 &&
      hvRows77[0] === '房间类型\t温度夏季空调设计值\t温度冬季采暖设计值\t新风量设计值' &&
      hvRows77[1] === '办公室\t26\t20\t30' && hvRows77[2] === '会议室\t25\t21\t25';
    report('DWG 米制图纸行聚类按字高缩放：照明/暖通/设备/电梯表不粘行',
      !!(litOk77 && eqOk77 && elOk77 && hvOk77),
      JSON.stringify({ litOk77, eqOk77, elOk77, hvOk77, tol: dwg77._rowTol([h77, h77]), lit: litTabs77, eq: eqTabs77, el: elTabs77, hv: hvRows77 }));
  } catch (e) { report('DWG 米制图纸行聚类按字高缩放', false, String(e && e.stack || e)); }

  try {
    const TPL77 = require('../../desktop/template-engine.js');
    const JSZip77 = require('../../desktop/lib/jszip.min.js');
    const mk77 = async (xml, header) => {
      const z = new JSZip77();
      z.file('word/document.xml', xml);
      if (header) z.file('word/header1.xml', header);
      return z.generateAsync({ type: 'nodebuffer' });
    };
    const sems77 = { project: { name: '测试项目' } };
    const safeXml77 = '<w:document><w:body>' +
      '<w:p><w:r><w:pict><v:shape><v:textbox><w:txbxContent><w:p><w:r><w:t>2026年03月</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>' +
      '<w:p><w:r><w:t>项目名称：{{项目名称}}</w:t></w:r></w:p>' +
      '</w:body></w:document>';
    const safeBuf77 = await mk77(safeXml77);
    const rs77 = await TPL77.fillBuffer(safeBuf77, 'self', sems77, {});
    const outXml77 = await (await JSZip77.loadAsync(rs77.buf)).file('word/document.xml').async('string');
    const anSafe77 = await TPL77.analyzeBuffer(safeBuf77);
    const safeOk77 = srcHas(outXml77, "2026年03月") && srcHas(outXml77, "<w:pict>") && srcHas(outXml77, "测试项目") &&
      rs77.stats.placeholders >= 1 && Array.isArray(anSafe77.unsupported) && anSafe77.unsupported.length === 0;

    const riskXml77 = '<w:document><w:body><w:p><w:r><w:pict><v:shape><v:textbox><w:txbxContent><w:p><w:r><w:t>{{项目名称}}</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p></w:body></w:document>';
    let riskErr77 = '';
    try { await TPL77.fillBuffer(await mk77(riskXml77), 'self', sems77, {}); } catch (e) { riskErr77 = String(e && e.message || e); }
    const anRisk77 = await TPL77.analyzeBuffer(await mk77(riskXml77));

    const nestedXml77 = '<w:document><w:body><w:tbl><w:tr><w:tc>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>{{项目名称}}</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      '<w:p><w:r><w:t>{{项目名称}}</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
    let nestedErr77 = '';
    try { await TPL77.fillBuffer(await mk77(nestedXml77), 'self', sems77, {}); } catch (e) { nestedErr77 = String(e && e.message || e); }
    const anNested77 = await TPL77.analyzeBuffer(await mk77(nestedXml77));

    const cellImgXml77 = '<w:document><w:body><w:tbl><w:tr>' +
      '<w:tc><w:p><w:r><w:t>项目名称：</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:pict><v:shape/></w:pict></w:r></w:p></w:tc>' +
      '</w:tr></w:tbl></w:body></w:document>';
    let cellErr77 = '';
    try { await TPL77.fillBuffer(await mk77(cellImgXml77), 'self', sems77, {}); } catch (e) { cellErr77 = String(e && e.message || e); }

    const plainDoc77 = '<w:document><w:body><w:p><w:r><w:t>项目名称：</w:t></w:r></w:p></w:body></w:document>';
    const hdrRisk77 = '<w:hdr><w:p><w:r><w:pict><v:shape><v:textbox><w:txbxContent><w:p><w:r><w:t>{{项目名称}}</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p></w:hdr>';
    let hdrErr77 = '';
    try { await TPL77.fillBuffer(await mk77(plainDoc77, hdrRisk77), 'self', sems77, {}); } catch (e) { hdrErr77 = String(e && e.message || e); }

    const anRv77 = await TPL77.analyzeBuffer(fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'green-review-report.docx')));
    const rvSafe77 = Array.isArray(anRv77.unsupported) && anRv77.unsupported.length === 0;
    const ok77 = !!(safeOk77 &&
      /文本框或图形内的待填充内容，暂不能安全填充/.test(riskErr77) &&
      anRisk77.unsupported && anRisk77.unsupported.includes('文本框或图形内的待填充内容') &&
      /含嵌套表格，暂不能安全填充/.test(nestedErr77) &&
      anNested77.unsupported && anNested77.unsupported.includes('嵌套表格') &&
      /表格单元格含图形、文本框或嵌套表格，暂不能安全填充/.test(cellErr77) &&
      /文本框或图形内的待填充内容，暂不能安全填充/.test(hdrErr77) && rvSafe77);
    report('自定义模板结构守卫：普通文本框照常填充，文本框内待填内容/嵌套表格/含图形单元格明确拦截',
      ok77, JSON.stringify({ safeOk77, riskErr77, anRisk: anRisk77.unsupported, nestedErr77, anNested: anNested77.unsupported, cellErr77, hdrErr77, rvSafe77 }));
  } catch (e) { report('自定义模板结构守卫', false, String(e && e.stack || e)); }

  /* 78. 同名多栋楼表按已见签名集合去重（A1、A2、A1 重复的第三张跳过）；命令行/双击 .gbr 启动接入主进程，随包附带关联注册脚本 */
  try {
    const eng78 = require('../../desktop/docx-engine.js');
    const JSZip78 = require('../../desktop/lib/jszip.min.js');
    const tpl78 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out78 = path.join(PROFILE, 'dup-name-dedupe.docx');
    const setup78 = await run(`(function(){
      var s8 = window.__gbSt('7.2.8') || {};
      s8.ev = {};
      s8.ins = {};
      s8.tb728 = ['main', 'g1', 'g2', 'g3']; s8.g728 = 3;
      s8.ev['t2_name'] = '1#楼';
      s8.ev['t2_0_2_1'] = '1000'; s8.ev['t2_0_3_1'] = '900';
      s8.ev['g728_g1_name'] = '2#楼'; s8.ev['g728_g1_0_2_1'] = '1000'; s8.ev['g728_g1_0_3_1'] = '900';
      s8.ev['g728_g2_name'] = '2#楼'; s8.ev['g728_g2_0_2_1'] = '2000'; s8.ev['g728_g2_0_3_1'] = '1800';
      s8.ev['g728_g3_name'] = '2#楼'; s8.ev['g728_g3_0_2_1'] = '1000'; s8.ev['g728_g3_0_3_1'] = '900';
      return window.__gbFills();
    })()`);
    if (!setup78 || !Array.isArray(setup78)) throw new Error('生成多栋楼填充指令失败：' + JSON.stringify(setup78).slice(0, 160));
    await eng78.fillTemplate(tpl78, setup78, out78);
    const z78 = await JSZip78.loadAsync(fs.readFileSync(out78));
    const xml78 = await z78.file('word/document.xml').async('string');
    const p78 = await run(`window.__gbImportReport(${JSON.stringify(xml78)})`);
    const c78 = p78 && p78.c && p78.c['7.2.8'];
    const tb78 = (c78 && c78.tb728) || [];
    const dup78 = (c78 && c78.__dup) || {};
    const dedupeOk78 = !!c78 && JSON.stringify(tb78) === JSON.stringify(['main', 'g1', 'g2']) &&
      String(c78.ev && c78.ev['g728_g1_name']) === '2#楼' &&
      String(c78.ev && c78.ev['g728_g1_0_2_1']) === '1000' &&
      String(c78.ev && c78.ev['g728_g2_0_2_1']) === '2000' &&
      dup78.tb728 === 2 && dup78.dupName === 1;
    report('同名多栋楼表去重按楼栋名记录全部已见签名：A1、A2、A1 中第三张重复表跳过，同名不同数据保留并提示核对',
      dedupeOk78, JSON.stringify({ tb: tb78, dup: dup78, ev: c78 && c78.ev && {
        g1: c78.ev['g728_g1_0_2_1'], g2: c78.ev['g728_g2_0_2_1'], g3: c78.ev['g728_g3_0_2_1'] } }));
  } catch (e) { report('同名多栋楼表去重（全部已见签名集合）', false, String(e && e.stack || e)); }

  try {
    const OFA78 = require('../../desktop/open-file-arg.js');
    const cwd78 = path.join(ROOT, 'tmp-open');
    const a78 = OFA78.pickOpenFileArg(['C:\\app\\绿色建筑自评估报告.exe', 'C:\\项目\\测试 报告.gbr'], cwd78);
    const b78 = OFA78.pickOpenFileArg(['exe.exe', '子目录\\报告.gbr'], cwd78);
    const c78a = OFA78.pickOpenFileArg(['exe.exe', '--disable-gpu', '--open=C:\\项目\\a.gbr'], cwd78);
    const d78 = OFA78.pickOpenFileArg(['exe.exe', '--open', 'C:\\项目\\b.gbr'], cwd78);
    const e78 = OFA78.pickOpenFileArg(['exe.exe', '"C:\\项目\\c.gbr"'], cwd78);
    const f78 = OFA78.pickOpenFileArg(['exe.exe', '--user-data-dir=C:\\x\\a.json', '--inspect=9229'], cwd78);
    const g78 = OFA78.pickOpenFileArg(['exe.exe', 'C:\\项目\\说明.txt'], cwd78);
    const h78 = OFA78.pickOpenFileArg(['exe.exe', '\\\\server\\share\\a.gbr'], cwd78);
    const i78 = OFA78.pickOpenFileArg(['exe.exe', 'C:\\项目\\数据.json'], cwd78);
    const same78 = (x, y) => !!x && path.resolve(x).toLowerCase() === path.resolve(y).toLowerCase();
    const argOk78 = same78(a78, 'C:\\项目\\测试 报告.gbr') &&
      same78(b78, path.join(cwd78, '子目录\\报告.gbr')) &&
      same78(c78a, 'C:\\项目\\a.gbr') && same78(d78, 'C:\\项目\\b.gbr') &&
      same78(e78, 'C:\\项目\\c.gbr') && f78 === '' && g78 === '' && h78 === '' &&
      same78(i78, 'C:\\项目\\数据.json');
    const mainSrc78 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const mainHookOk78 = srcHas(mainSrc78, "const { pickOpenFileArg } = require('./open-file-arg.js')") &&
      srcHas(mainSrc78, "app.on('open-file', (event, filePath) =>") &&
      srcHas(mainSrc78, "app.on('second-instance', (event, argv, workingDirectory) =>") &&
      srcRe(mainSrc78, /const fp = pickOpenFileArg\(argv \|\| \[\], workingDirectory \|\| process\.cwd\(\)\);\s*if \(fp\) \{\s*openReportFromSystemWithFeedback\(fp\);/) &&
      srcHas(mainSrc78, "const startupFile = pickOpenFileArg(process.argv, process.cwd()) || pendingOpenFile;") &&
      srcRe(mainSrc78, /if \(startupFile\) \{[\s\S]{0,280}createWindow\(\{ stdId: sid, persist: true, file: startupFile \}\)/);
    report('命令行/双击 .gbr 打开接入主进程：解析参数（含相对路径、--open、忽略开关/非报告/网络路径），首次启动传 createWindow({file})，二次启动新窗口打开',
      !!(argOk78 && mainHookOk78),
      JSON.stringify({ argOk78, mainHookOk78, a78, b78, c78: c78a, d78, e78, f78, g78, h78, i78 }));
  } catch (e) { report('命令行/双击 .gbr 打开参数回归', false, String(e && e.stack || e)); }

  try {
    const buildSrc78 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const ps78 = path.join(ROOT, 'desktop', 'tools', 'associate-gbr.ps1');
    const cmd78 = path.join(ROOT, 'desktop', 'tools', 'associate-gbr.cmd');
    const psTxt78 = fs.existsSync(ps78) ? fs.readFileSync(ps78, 'utf8') : '';
    const cmdTxt78 = fs.existsSync(cmd78) ? fs.readFileSync(cmd78, 'utf8') : '';
    const assocOk78 = srcHas(buildSrc78, "/^\\/tools(?:\\/|$)/") && srcHas(buildSrc78, "toolsSrc") &&
      srcHas(psTxt78, "HKCU:\\Software\\Classes") && srcHas(psTxt78, "GreenBuildingReport.gbr") &&
      srcHas(psTxt78, "$progKey\\shell\\open\\command") &&
      srcHas(psTxt78, "'\" \"%1\"'") && srcHas(psTxt78, "+ $Exe +") &&
      srcHas(psTxt78, "[switch]$Unregister") && srcHas(psTxt78, "if ($Unregister)") &&
      srcHas(cmdTxt78, "associate-gbr.ps1");
    report('绿色版附带 .gbr 关联注册脚本：写 HKCU 扩展名与打开命令、支持 -Unregister 取消，打包时复制到 exe 旁且不打入 asar',
      assocOk78, JSON.stringify({ ps: fs.existsSync(ps78), cmd: fs.existsSync(cmd78), buildIgnore: srcHas(buildSrc78, "/^\\/tools") }));
  } catch (e) { report('.gbr 文件关联注册脚本与打包配置', false, String(e && e.stack || e)); }

  /* 79. 设计图纸材料归类把路径也算上；6.2.7/8.1.4 标题与深圳专篇叙述格式统一 */
  try {
    const dm79 = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var Z = T.szZ();
      Z.dailyWater = '3.5'; Z.carbon = '25.3'; Z.energyIdx = '85';
      var s527 = window.__gbSt('5.2.7'); s527.mt = {}; s527.att = [
        ['D:/项目/设计说明/1.pdf', '1.pdf', ''],
        ['D:/项目/平面图/2.pdf', '2.pdf', ''],
        ['D:/项目/施工图/3.pdf', '3.pdf', ''],
        ['D:/项目/其他/材料.pdf', '材料.pdf', '']
      ];
      var d = T.szData();
      var mats = (d.clauses['5.2.7'] && d.clauses['5.2.7'].materials) || [];
      var c627 = window.GB_DATA.clauses.filter(function(c){return c.id==='6.2.7';})[0] || {};
      var c814 = window.GB_DATA.clauses.filter(function(c){return c.id==='8.1.4';})[0] || {};
      return { mats: mats,
        bm6: (d.basicMeasures['6']||{}).measure || '', bm8: (d.basicMeasures['8']||{}).measure || '',
        bm11: (d.basicMeasures['11']||{}).measure || '',
        t627: c627.title || '', t814: c814.title || '',
        noChem627: !/PM10|PM2\\.5|CO2/.test(JSON.stringify(c627)),
        noHm2: JSON.stringify(window.GB_DATA).indexOf('10hm2') < 0,
        ev627: (c627.ev || []).map(function(x){return (x.v||'')+'|'+(x.raw||'');}).join('||'),
        ev814: (c814.ev || []).filter(function(x){return x.t==='p';}).map(function(x){return x.v||'';}).join('||'),
        st627: (((c627.st||{}).r||[])[0]||[]).map(function(c){return c.v||'';}).join('|') };
    })()`);
    const mats79 = (dm79 && dm79.mats) || [];
    const grouped79 = mats79.some(x => /^设计图纸（/.test(x) && x.indexOf('1.pdf') >= 0 && x.indexOf('2.pdf') >= 0);
    const standaloneOk79 = mats79.indexOf('3.pdf') >= 0 && mats79.indexOf('材料.pdf') >= 0 &&
      mats79.indexOf('1.pdf') < 0 && mats79.indexOf('2.pdf') < 0;
    const unitsOk79 = /建筑全寿命期碳排放强度为25\.3 kgCO₂\/\(m²·a\)。/.test(dm79.bm6) &&
      /公共建筑能耗指标为85 kWh\/\(m²·a\)。/.test(dm79.bm8) &&
      /平均日生活用水量为3\.5 m³\/\(m²·a\)。/.test(dm79.bm11);
    const titlesOk79 = dm79.t627 === '设置PM₁₀、PM₂.₅、CO₂浓度的空气质量监测系统，且具有存储至少一年的监测数据和实时显示等功能。' &&
      dm79.t814.indexOf('大于10hm²的场地') >= 0 && dm79.noChem627 === true && dm79.noHm2 === true &&
      !/PM10|PM2\.5|CO2|10hm2/.test(dm79.ev627 + dm79.ev814 + dm79.st627);
    const szSrc79 = fs.readFileSync(path.join(ROOT, 'app', 'sz-measures.js'), 'utf8');
    const szFmt79 = !srcHas(szSrc79, "kgCO2") && !srcRe(szSrc79, /PM10、PM2\.5、CO2|PM10、PM₂/) && srcHas(szSrc79, "PM₁₀、PM₂.₅、CO₂");
    report('设计图纸材料归类连路径一起识别；6.2.7/8.1.4 标题、题干和深圳专篇叙述单位统一为上下标写法',
      !!(grouped79 && standaloneOk79 && unitsOk79 && titlesOk79 && szFmt79),
      JSON.stringify({ grouped79, standaloneOk79, unitsOk79, titlesOk79, szFmt79, mats: mats79,
        bm6: dm79.bm6, bm8: dm79.bm8, bm11: dm79.bm11, t627: dm79.t627, t814: dm79.t814 }));
  } catch (e) { report('设计图纸归类与格式一致性', false, String(e && e.stack || e)); }

  /* 80. 证明材料与模板一致：同一材料名称跨行时名称列纵向合并，但「是否提供」按模板每行一个独立复选框（4.2.9 共 9 个）；勾选、汇总按行独立 */
  try {
    const mt80 = await run(`(async function(){
      try {
        var T = window.__gbTest; T.docNew();
        function readClause(id){
          location.hash = '#/c/' + id.charAt(0) + '/' + id;
          return new Promise(function(res){ setTimeout(function(){
            var cards = [].slice.call(document.querySelectorAll('#view .card'));
            var card = cards.filter(function(c){ var h = c.querySelector('h2'); return h && h.textContent.trim() === '证明材料'; })[0];
            var cbs = card ? [].slice.call(card.querySelectorAll('.cbx[data-k="mt"]')) : [];
            res({
              n: cbs.length,
              idxs: cbs.map(function(x){ return x.getAttribute('data-i'); }),
              spans: cbs.map(function(x){ return x.parentNode.getAttribute('rowspan') || ''; }),
              rows: card ? card.querySelectorAll('tbody tr').length : 0,
              nameSpans: card ? [].slice.call(card.querySelectorAll('tbody td[rowspan]')).map(function(td){ return td.getAttribute('rowspan') + ':' + td.textContent.trim(); }) : []
            });
          }, 320); });
        }
        var out = {};
        out.a429 = await readClause('4.2.9');
        var cb1 = document.querySelector('.cbx[data-k="mt"][data-i="1"]');
        cb1.click();
        var st = window.__gbSt('4.2.9');
        out.afterClick = JSON.parse(JSON.stringify(st.mt || {}));
        out.on1 = document.querySelector('.cbx[data-k="mt"][data-i="1"]').classList.contains('on');
        out.on0 = document.querySelector('.cbx[data-k="mt"][data-i="0"]').classList.contains('on');
        out.on2 = document.querySelector('.cbx[data-k="mt"][data-i="2"]').classList.contains('on');
        out.summary = T.materialsData();
        out.a426 = await readClause('4.2.6');
        out.a722 = await readClause('7.2.2');
        out.a826 = await readClause('8.2.6');
        T.docNew();
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const a429 = mt80 && mt80.a429 || {};
    const p9 = a429.idxs && a429.idxs.join(',') === '0,1,2,3,4,5,6,7,8' && a429.rows === 9 && a429.n === 9;
    const ns9 = (a429.nameSpans || []).join('|') === '4:建筑设计说明|2:建筑立面图';
    const clickOnly = mt80 && !mt80.__err && JSON.stringify(mt80.afterClick) === '{"1":true}' && mt80.on1 === true && mt80.on0 === false && mt80.on2 === false;
    const sumM80 = mt80 && mt80.summary && mt80.summary.rows && mt80.summary.rows.filter(function(r){ return r.id === '4.2.9'; })[0];
    const sumTxt80 = sumM80 ? sumM80.materials : '';
    const sumOnlyChecked = mt80 && mt80.summary && mt80.summary.matCount === 1 && /建筑设计说明/.test(sumTxt80) &&
      /应说明耐久性与建筑幕墙设计年限相匹配的饰面材料/.test(sumTxt80) &&
      sumTxt80.indexOf('水性氟涂料') < 0 && sumTxt80.indexOf('防水和密封材料') < 0 && sumTxt80.indexOf('清水混凝') < 0;
    const a426 = mt80 && mt80.a426 || {}, a722 = mt80 && mt80.a722 || {}, a826 = mt80 && mt80.a826 || {};
    const multiOk80 = a426.n === 5 && a426.rows === 5 && (a426.nameSpans || []).indexOf('2:建筑设计说明') >= 0 &&
      a722.n === 5 && a722.rows === 5 && (a722.nameSpans || []).indexOf('3:地下空间开发利用计算书') >= 0 &&
      a826.n === 8 && a826.rows === 9 && (a826.nameSpans || []).indexOf('2:环评报告') >= 0 &&
      a826.spans.filter(function(x){ return x === '2'; }).length === 1;
    report('证明材料对齐模板：名称列按材料合并，但「是否提供」按模板每行独立复选框（4.2.9 共 9 个，4.2.6/7.2.2/8.2.6 同）；勾选与汇总只影响本行',
      !!(p9 && ns9 && clickOnly && sumOnlyChecked && multiOk80),
      JSON.stringify({ p9, ns9, clickOnly, sumOnlyChecked, multiOk80, afterClick: mt80 && mt80.afterClick,
        sumTxt: sumTxt80, a429: a429, a426: a426, a722: a722, a826: a826, err: mt80 && mt80.__err }));
  } catch (e) { report('证明材料对齐模板（按行独立复选框）', false, String(e && e.stack || e)); }

  /* 81. 3.2.8 表 1 自评情况与证明路径两列导出：模板该两列左上对齐，导出统一改为水平居中 + 上下居中 */
  try {
    const ui81 = await run(`(async function(){
      try {
        var T = window.__gbTest; T.docNew();
        location.hash = '#/';
        await new Promise(function(r){ setTimeout(r, 320); });
        function setTk(sel, val) {
          var el = document.querySelector(sel); if (!el) return false;
          el.value = val; el.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
        var okA = setTk('[data-tk="0.a"]', '全部装修');
        var okB = setTk('[data-tk="0.b"]', '02 建筑设计/绿色建筑自评报告');
        var fills = window.__gbFills() || [];
        function pick(loc) {
          var f = fills.filter(function(x){ return x.t === 'text' && x.l === loc; })[0] || {};
          return { l: f.l, v: f.v, align: f.align || '', vAlign: f.vAlign || '', ph: f.ph || '' };
        }
        var out = { okA: okA, okB: okB, f13: pick(13), f14: pick(14) };
        T.docNew();
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const eng81 = require('../../desktop/docx-engine.js');
    const JSZip81 = require('../../desktop/lib/jszip.min.js');
    const tpl81 = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out81 = path.join(PROFILE, 'tech-align-328.docx');
    const f81 = [Object.assign({ t: 'text', k: 0, ph: '点击填写' }, ui81.f13 || {}), Object.assign({ t: 'text', k: 0, ph: '点击填写' }, ui81.f14 || {})];
    const fill81 = await eng81.fillTemplate(tpl81, f81, out81);
    const z81 = await JSZip81.loadAsync(fs.readFileSync(out81));
    const xml81 = await z81.file('word/document.xml').async('string');
    const cells81 = eng81.indexCells(xml81);
    const c13 = xml81.slice(cells81[13][0], cells81[13][1]);
    const c14 = xml81.slice(cells81[14][0], cells81[14][1]);
    const ok81 = !!(ui81 && !ui81.__err && ui81.okA && ui81.okB && fill81 && fill81.ok !== false &&
      ui81.f13.l === 13 && ui81.f13.align === 'center' && ui81.f13.vAlign === 'center' &&
      ui81.f14.l === 14 && ui81.f14.align === 'center' && ui81.f14.vAlign === 'center' &&
      /全部装修/.test(c13) && /<w:jc w:val="center"\/>/.test(c13) && /<w:vAlign w:val="center"\/>/.test(c13) &&
      /02 建筑设计\/绿色建筑自评报告/.test(c14) && /<w:jc w:val="center"\/>/.test(c14) && /<w:vAlign w:val="center"\/>/.test(c14));
    report('3.2.8 表1导出对齐：自评情况列与证明路径列均水平居中且单元格上下居中',
      ok81, JSON.stringify({ ok81, ui81: ui81 && { okA: ui81.okA, okB: ui81.okB, f13: ui81.f13, f14: ui81.f14, err: ui81.__err },
        c13: c13.slice(0, 220), c14: c14.slice(0, 220) }));
  } catch (e) { report('3.2.8 表1导出对齐', false, String(e && e.stack || e)); }

  /* 82. 启动更新提示：静默检查发现新版时自动弹窗；默认焦点在安全的“稍后”；“稍后”下次再提醒，“忽略此版本”才不再提示；
     有任何模态或正在输入时延后弹出；弹窗期间拦截后台快捷键；立即更新进入更新面板 */
  let wUpd82 = null;
  try {
    for (const ch of ['update:info', 'update:check', 'update:download', 'update:apply']) { try { ipcMain.removeHandler(ch); } catch (e0) { } }
    let dl82 = [];
    const found82 = {
      hasUpdate: true, version: '1.2.2', notes: 'v1.2.2 更新说明\n分页与表格修复', size: 150828704,
      sha256: 'a'.repeat(64), sig: 'sig-mock', url: 'https://github.com/nqw1995/green-building-report/releases/download/v1.2.2/x.zip',
      assetName: 'green-building-report-1.2.2-win32-x64.zip'
    };
    ipcMain.handle('update:info', async () => ({ ok: true, version: '1.2.1', packaged: true, cfg: { mode: 'github', owner: 'nqw1995', repo: 'green-building-report' } }));
    ipcMain.handle('update:check', async () => ({ ok: true, current: '1.2.1', info: found82 }));
    ipcMain.handle('update:download', async (_e, info) => { dl82.push(info && info.version); return { ok: false, error: 'mock stop' }; });
    ipcMain.handle('update:apply', async () => ({ ok: false, error: 'mock stop' }));
    wUpd82 = new BrowserWindow({
      show: false, width: 1280, height: 900,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-82-updprompt' }
    });
    await wUpd82.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1900));
    const ex82 = code => wUpd82.webContents.executeJavaScript(code, true);
    const shown82 = await ex82(`(function(){
      var p=document.getElementById('updPrompt'), g=document.getElementById('updPromptGo'), l=document.getElementById('updPromptLater'), ig=document.getElementById('updPromptIgnore');
      return { hidden: p && p.hidden, title: (document.getElementById('updPromptTitle')||{}).textContent||'',
        cur: (document.getElementById('updPromptCur')||{}).textContent||'',
        meta: (document.getElementById('updPromptMeta')||{}).textContent||'',
        notes: (document.getElementById('updPromptNotes')||{}).textContent||'',
        later: (l&&l.textContent)||'', ignore: (ig&&ig.textContent)||'', go: (g&&g.textContent)||'',
        active: (document.activeElement&&document.activeElement.id)||'',
        seen: localStorage.getItem(window.GBUpdatePrompt.SEEN_KEY)||'',
        seenKey: window.GBUpdatePrompt.SEEN_KEY || '',
        btn: (document.getElementById('btnUpdate')||{}).textContent||'',
        updHidden: document.getElementById('upd').hidden };
    })()`);
    await ex82(`document.getElementById('updPromptLater').click(); true`);
    await new Promise(r => setTimeout(r, 50));
    const later82 = await ex82(`({ promptHidden: document.getElementById('updPrompt').hidden, updHidden: document.getElementById('upd').hidden,
      seen: localStorage.getItem(window.GBUpdatePrompt.SEEN_KEY)||'' })`);
    const dlLater82 = dl82.slice();
    const again82 = await ex82(`window.GBUpdatePrompt.show({version:'1.2.2',notes:'x',size:1},'1.2.1',function(){})`);
    await new Promise(r => setTimeout(r, 40));
    const againVisible82 = await ex82(`({ promptHidden: document.getElementById('updPrompt').hidden,
      active: (document.activeElement&&document.activeElement.id)||'' })`);
    await ex82(`document.getElementById('updPromptIgnore').click(); true`);
    const ignored82 = await ex82(`({ promptHidden: document.getElementById('updPrompt').hidden,
      seen: localStorage.getItem(window.GBUpdatePrompt.SEEN_KEY)||'',
      ret: window.GBUpdatePrompt.show({version:'1.2.2',notes:'x',size:1},'1.2.1',function(){}) })`);
    await ex82(`localStorage.removeItem(window.GBUpdatePrompt.SEEN_KEY); window.GBUpdatePrompt.show(${JSON.stringify(found82)}, '1.2.1', function(info,current){ window.__openUpdateFound(info,current,true); }); true`);
    await new Promise(r => setTimeout(r, 40));
    const shownAgain82 = await ex82(`(function(){
      var p=document.getElementById('updPrompt');
      var evF=new KeyboardEvent('keydown',{key:'f',ctrlKey:true,bubbles:true,cancelable:true});
      var evU=new KeyboardEvent('keydown',{key:'u',ctrlKey:true,bubbles:true,cancelable:true});
      document.dispatchEvent(evF); document.dispatchEvent(evU);
      return { promptHidden: p.hidden, fPrevented: evF.defaultPrevented, uPrevented: evU.defaultPrevented,
        srchHidden: document.getElementById('srch').hidden, updHidden: document.getElementById('upd').hidden };
    })()`);
    await ex82(`document.getElementById('updPromptGo').click(); true`);
    await new Promise(r => setTimeout(r, 220));
    const go82 = await ex82(`({ promptHidden: document.getElementById('updPrompt').hidden, updHidden: document.getElementById('upd').hidden,
      status: (document.getElementById('updStatus')||{}).textContent||'',
      goHidden: document.getElementById('updGoBtn').hidden, goDisabled: document.getElementById('updGoBtn').disabled })`);
    /* 已有其它模态（导出前检查 #pre）时延后，关闭后再弹；默认焦点仍在“稍后” */
    await ex82(`(function(){ var u=document.getElementById('upd'); if(u) u.hidden=true; localStorage.removeItem(window.GBUpdatePrompt.SEEN_KEY); return true; })()`);
    const blockedByModal82 = await ex82(`(function(){
      var pre=document.getElementById('pre'); pre.hidden=false;
      var ret=window.GBUpdatePrompt.show({version:'1.2.2',notes:'x',size:1},'1.2.1',function(){});
      var out={ ret:ret, promptHidden:document.getElementById('updPrompt').hidden };
      pre.hidden=true; return out;
    })()`);
    await new Promise(r => setTimeout(r, 900));
    const deferred82 = await ex82(`({ promptHidden: document.getElementById('updPrompt').hidden,
      active: (document.activeElement&&document.activeElement.id)||'' })`);
    await ex82(`document.getElementById('updPromptLater').click(); true`);
    await new Promise(r => setTimeout(r, 40));
    /* 光标停在输入框里（正在填写）时同样延后，blur 后再弹 */
    const typingBlocked82 = await ex82(`(function(){
      var i=document.createElement('input'); i.id='__upd82inp'; document.body.appendChild(i); i.focus();
      var ret=window.GBUpdatePrompt.show({version:'1.2.2',notes:'x',size:1},'1.2.1',function(){});
      return { ret:ret, promptHidden:document.getElementById('updPrompt').hidden };
    })()`);
    await ex82(`document.getElementById('__upd82inp').blur(); true`);
    await new Promise(r => setTimeout(r, 900));
    const typingDeferred82 = await ex82(`({ promptHidden: document.getElementById('updPrompt').hidden,
      active: (document.activeElement&&document.activeElement.id)||'' })`);
    await ex82(`document.getElementById('updPromptLater').click(); var z=document.getElementById('__upd82inp'); if(z) z.remove(); true`);
    await new Promise(r => setTimeout(r, 40));
    /* 弹窗已打开时又收到另一版本：不丢请求，先保持当前提示，关闭后立即展示排队的新版本 */
    const queueFirst82 = await ex82(`(function(){
      var ret=window.GBUpdatePrompt.show({version:'1.2.2',notes:'先弹',size:1},'1.2.1',function(){});
      return { ret:ret, hidden:document.getElementById('updPrompt').hidden,
        title:(document.getElementById('updPromptTitle')||{}).textContent||'' };
    })()`);
    const queueSecond82 = await ex82(`(function(){
      var ret=window.GBUpdatePrompt.show({version:'1.2.3',notes:'排队后弹',size:2},'1.2.1',function(){});
      return { ret:ret, hidden:document.getElementById('updPrompt').hidden,
        title:(document.getElementById('updPromptTitle')||{}).textContent||'',
        notes:(document.getElementById('updPromptNotes')||{}).textContent||'' };
    })()`);
    await ex82(`document.getElementById('updPromptLater').click(); true`);
    await new Promise(r => setTimeout(r, 80));
    const queuedShown82 = await ex82(`({ hidden: document.getElementById('updPrompt').hidden,
      title: (document.getElementById('updPromptTitle')||{}).textContent||'',
      notes: (document.getElementById('updPromptNotes')||{}).textContent||'',
      active: (document.activeElement&&document.activeElement.id)||'' })`);
    await ex82(`document.getElementById('updPromptIgnore').click(); true`);
    const queuedSeen82 = await ex82(`({ hidden: document.getElementById('updPrompt').hidden,
      seen: localStorage.getItem(window.GBUpdatePrompt.SEEN_KEY)||'' })`);
    await ex82(`localStorage.removeItem(window.GBUpdatePrompt.SEEN_KEY); true`);
    /* 更新 IPC 异常（Promise reject）时不能停在“正在检查更新…”或产生未处理的 rejection */
    await ex82(`window.__rej82 = []; window.addEventListener('unhandledrejection', function (e) {
      window.__rej82.push(String((e.reason && e.reason.message) || e.reason));
    }); window.__openUpdate('check'); true`);
    await new Promise(r => setTimeout(r, 200));
    const panelInfo82 = await ex82(`({ cur: (document.getElementById('updCur')||{}).textContent||'', updHidden: document.getElementById('upd').hidden })`);
    ipcMain.removeHandler('update:check');
    ipcMain.handle('update:check', async () => { throw new Error('mock check crash'); });
    await ex82(`document.getElementById('updCheckBtn').click(); true`);
    await new Promise(r => setTimeout(r, 220));
    const checkReject82 = await ex82(`({ status: (document.getElementById('updStatus')||{}).textContent||'',
      cls: (document.getElementById('updStatus')||{}).className||'',
      goHidden: document.getElementById('updGoBtn').hidden, rej: (window.__rej82 || []).slice() })`);
    ipcMain.removeHandler('update:info');
    ipcMain.handle('update:info', async () => { throw new Error('mock info crash'); });
    await ex82(`window.__openUpdate('check'); true`);
    await new Promise(r => setTimeout(r, 220));
    const infoReject82 = await ex82(`({ status: (document.getElementById('updStatus')||{}).textContent||'',
      cls: (document.getElementById('updStatus')||{}).className||'',
      goHidden: document.getElementById('updGoBtn').hidden, rej: (window.__rej82 || []).slice() })`);
    const ok82 = !!shown82 && shown82.hidden === false &&
      shown82.title === '发现新版本 v1.2.2' && shown82.cur === '当前版本 v1.2.1' &&
      /143\.8 MB/.test(shown82.meta) && /当前报告会先自动保存/.test(shown82.meta) &&
      /分页与表格修复/.test(shown82.notes) && shown82.later === '稍后' && shown82.ignore === '忽略此版本' && shown82.go === '立即更新' &&
      shown82.active === 'updPromptLater' && shown82.seen === '' &&
      shown82.btn === '⟳ 有新版' && shown82.updHidden === true &&
      /__gb50378-2024$/.test(shown82.seenKey || '') &&
      later82.promptHidden === true && later82.updHidden === true && later82.seen === '' && dlLater82.length === 0 &&
      again82 === true && againVisible82.promptHidden === false && againVisible82.active === 'updPromptLater' &&
      ignored82.promptHidden === true && ignored82.seen === '1.2.2' && ignored82.ret === false &&
      shownAgain82.promptHidden === false && shownAgain82.fPrevented && shownAgain82.uPrevented &&
      shownAgain82.srchHidden === true && shownAgain82.updHidden === true &&
      go82.promptHidden === true && go82.updHidden === false &&
      dl82.length === 1 && dl82[0] === '1.2.2' && /下载失败：mock stop/.test(go82.status) &&
      go82.goHidden === false && go82.goDisabled === false &&
      blockedByModal82.ret === false && blockedByModal82.promptHidden === true &&
      deferred82.promptHidden === false && deferred82.active === 'updPromptLater' &&
      typingBlocked82.ret === false && typingBlocked82.promptHidden === true &&
      typingDeferred82.promptHidden === false && typingDeferred82.active === 'updPromptLater' &&
      queueFirst82.ret === true && queueFirst82.hidden === false && queueFirst82.title === '发现新版本 v1.2.2' &&
      queueSecond82.ret === true && queueSecond82.hidden === false &&
      queueSecond82.title === '发现新版本 v1.2.2' && queueSecond82.notes === '先弹' &&
      queuedShown82.hidden === false && queuedShown82.title === '发现新版本 v1.2.3' &&
      queuedShown82.notes === '排队后弹' && queuedShown82.active === 'updPromptLater' &&
      queuedSeen82.hidden === true && queuedSeen82.seen === '1.2.3' &&
      panelInfo82.updHidden === false && /v1\.2\.1/.test(panelInfo82.cur) &&
      /^检查失败：.*mock check crash/.test(checkReject82.status) && /更新源设置/.test(checkReject82.status) &&
      /err/.test(checkReject82.cls) && checkReject82.goHidden === true && checkReject82.rej.length === 0 &&
      /^读取更新信息失败：.*mock info crash/.test(infoReject82.status) && /检查更新/.test(infoReject82.status) &&
      /err/.test(infoReject82.cls) && infoReject82.goHidden === true && infoReject82.rej.length === 0;
    report('启动更新提示：默认焦点稍后/忽略此版本才不再提示/按规范隔离不互相压制/模态或输入中延后/弹窗期间拦截快捷键/排队新版本/立即更新进入面板/更新面板异常兜底',
      ok82, JSON.stringify({ ok82, shown82, later82, again82, againVisible82, ignored82, shownAgain82, go82,
        blockedByModal82, deferred82, typingBlocked82, typingDeferred82, queueFirst82, queueSecond82, queuedShown82, queuedSeen82, dl82,
        panelInfo82, checkReject82, infoReject82 }));
  } catch (e82) { report('启动更新提示回归', false, String(e82 && e82.stack || e82)); }
  finally {
    try { if (wUpd82 && !wUpd82.isDestroyed()) wUpd82.destroy(); } catch (e1) { }
    for (const ch of ['update:info', 'update:check', 'update:download', 'update:apply']) { try { ipcMain.removeHandler(ch); } catch (e2) { } }
    /* 后续用例（如 50878 配套能力）沿用前面注册的 update:info 桩：版本 1.0.0 / 已打包 */
    try { ipcMain.handle('update:info', async () => ({ ok: true, version: '1.0.0', packaged: true, cfg: { mode: 'github', owner: '', repo: '' } })); } catch (e3) { }
    mocks.winContextMock = null;
  }

};
