'use strict';
/* 输入解析、本地识别与规则底座（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, load50378Data, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 0. 5.2.7 / 8.2.9 源数据直接修正：高分档并款标记、公建楼板分值不再依赖启动补丁 */
  try {
    const raw = load50378Data();
    const byRaw = {};
    (raw.clauses || []).forEach(c => { byRaw[c.id] = c; });
    const r527 = (byRaw['5.2.7'] && byRaw['5.2.7'].st && byRaw['5.2.7'].st.r) || [];
    const r829 = (byRaw['8.2.9'] && byRaw['8.2.9'].st && byRaw['8.2.9'].st.r) || [];
    const lastHid0 = r => !!(r && r.length && r[r.length - 1] && r[r.length - 1].hid);
    const hid527 = lastHid0(r527[4]) && lastHid0(r527[9]);
    const score527 = !!(r527[7] && r527[7].length >= 2 && String(r527[7][r527[7].length - 2].v) === '2');
    const hid829 = lastHid0(r829[1]);
    const appSrc0 = readAppSource();
    const noRuntimePatch = appSrc0.indexOf("var c3 = BY['5.2.7']") < 0 && appSrc0.indexOf("var c2 = BY['8.2.9']") < 0;
    report('data.js 源数据直接修正 5.2.7/8.2.9 高分档标记及 5.2.7 公建楼板分值（不依赖启动补丁）',
      !!(hid527 && score527 && hid829 && noRuntimePatch),
      JSON.stringify({ hid527, score527, hid829, noRuntimePatch }));
  } catch (e) {
    report('data.js 源数据直接修正 5.2.7/8.2.9 高分档标记及 5.2.7 公建楼板分值（不依赖启动补丁）', false, String(e && e.message || e));
  }

  /* 0b. GB/T 50378 源数据按章节拆分：manifest.dataParts 按顺序提供源文件，data.js 只负责装配，运行时结构不变 */
  try {
    const manSplit = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50378-2024', 'manifest.json'), 'utf8'));
    const partsSplit = Array.isArray(manSplit.dataParts) ? manSplit.dataParts : [];
    const partsAllExist = partsSplit.length === 7 && partsSplit.every(p => fs.existsSync(path.join(ROOT, 'app', p)));
    const entrySrc = fs.readFileSync(path.join(ROOT, 'app', 'data.js'), 'utf8');
    const entryOnly = entrySrc.length < 2000 && !srcRe(entrySrc, /"clauses"\s*:\s*\[/) && srcRe(entrySrc, /window\.GB_DATA\s*=\s*\{/);
    const stdSplit = require('../../desktop/standards.js').get(path.join(ROOT, 'app'), 'gb50378-2024');
    const stdPartsOk = !!(stdSplit && Array.isArray(stdSplit.dataParts) && stdSplit.dataParts.join(',') === partsSplit.join(','));
    const dSplit = load50378Data();
    const clsSplit = dSplit.clauses || [];
    const chapterCounts = [];
    let groupedOk = true;
    clsSplit.forEach(c => { const ch = Number(String(c.id || '').split('.')[0]); if (!chapterCounts.length || chapterCounts[chapterCounts.length - 1].ch !== ch) chapterCounts.push({ ch, n: 1 }); else chapterCounts[chapterCounts.length - 1].n++; });
    for (let i = 1; i < chapterCounts.length; i++) if (chapterCounts[i].ch <= chapterCounts[i - 1].ch) groupedOk = false;
    const countsOk = chapterCounts.length === 6 && chapterCounts.map(x => x.ch + ':' + x.n).join(',') === '4:18,5:21,6:20,7:29,8:17,9:12';
    const splitPartsOk = partsAllExist && entryOnly && stdPartsOk && groupedOk && countsOk && dSplit.meta && dSplit.meta.std === 'GB/T 50378-2019（2024年版）' && clsSplit.length === 117 && (dSplit.chapters || []).length === 6;
    report('GB/T 50378 源数据按章节拆分：dataParts 清单 7 个文件齐全、data.js 只做装配、章节条数 18/21/20/29/17/12 且运行时结构不变',
      !!splitPartsOk, JSON.stringify({ partsAllExist, entryOnly, stdPartsOk, groupedOk, countsOk, n: clsSplit.length }));
  } catch (eSplit) {
    report('GB/T 50378 源数据按章节拆分回归', false, String(eSplit && eSplit.message || eSplit));
  }

  /* 0. 文件识别底座：双栏 PDF、Excel 日期/隐藏、GBK、CSV 引号 */
  try {
    const ext = require('../../desktop/extract.js');
    const p2 = await ext.readPdfText(path.join(TEST_DIR, 'fixtures', 'twocol.pdf'));
    const pl = String(p2.text || '').split(/\n/);
    report('PDF 双栏按左栏→右栏', /Left column line 1/.test(pl[0] || '') && /Right column line 10/.test(pl[pl.length - 1] || ''), pl.slice(0, 2).join(' / '));
    let pdfCancelCalls = 0;
    const p2Cancel = await ext.readPdfText(path.join(TEST_DIR, 'fixtures', 'twocol.pdf'), 10, function () { pdfCancelCalls++; return false; });
    let pdfCancelThrew = false;
    try { await ext.readPdfText(path.join(TEST_DIR, 'fixtures', 'twocol.pdf'), 10, function () { return true; }); }
    catch (eCancelPdf) { pdfCancelThrew = /已取消/.test(String(eCancelPdf && eCancelPdf.message || eCancelPdf)); }
    report('PDF 文本提取每页只检查一次取消（不再重复调用 cancelCheck）', p2Cancel.pages === 1 && pdfCancelCalls === 1 && pdfCancelThrew,
      JSON.stringify({ pages: p2Cancel.pages, pdfCancelCalls: pdfCancelCalls, pdfCancelThrew: pdfCancelThrew }));
    const makeBlankPdf = function (n) {
      const objs = [];
      objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
      const kids = [];
      for (let i = 0; i < n; i++) { const id = 3 + i; kids.push(id + ' 0 R'); objs[id] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> >>'; }
      objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>';
      let pdf = '%PDF-1.4\n';
      const offs = [0];
      for (let i = 1; i < objs.length; i++) { offs[i] = pdf.length; pdf += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
      const xref = pdf.length;
      pdf += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
      for (let i = 1; i < objs.length; i++) pdf += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
      pdf += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
      return pdf;
    };
    const p1001Path = path.join(PROFILE, 'blank-1001-pages.pdf');
    fs.writeFileSync(p1001Path, makeBlankPdf(1001));
    const p1001All = await ext.readPdfText(p1001Path);
    const p1001Cap = await ext.readPdfText(p1001Path, 300);
    report('PDF 默认读取全本超过 1000 页不截断，显式传 maxPages 才按上限截断',
      p1001All.pages === 1001 && p1001All.read === 1001 && p1001All.pageTexts.length === 1001 &&
      p1001Cap.pages === 1001 && p1001Cap.read === 300 && p1001Cap.pageTexts.length === 300,
      JSON.stringify({ all: { pages: p1001All.pages, read: p1001All.read, len: p1001All.pageTexts.length }, cap: { pages: p1001Cap.pages, read: p1001Cap.read, len: p1001Cap.pageTexts.length } }));
    /* PDF 文本层在 worker 线程解析，且 extractText 默认限制页数/文字量，超限时保留已读页并提示 */
    const makeTextPdf = function (n) {
      const objs = [], kids = [];
      let id = 3;
      for (let i = 0; i < n; i++) {
        const pageId = id++, contentId = id++;
        kids.push(pageId + ' 0 R');
        objs[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ' + contentId + ' 0 R >>';
        const stream = 'BT /F1 12 Tf 20 100 Td (PDF page ' + (i + 1) + ' text content for testing) Tj ET';
        objs[contentId] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
      }
      objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
      objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>';
      let pdf = '%PDF-1.4\n';
      const offs = [0];
      for (let i = 1; i < objs.length; i++) { offs[i] = pdf.length; pdf += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
      const xref = pdf.length;
      pdf += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
      for (let i = 1; i < objs.length; i++) pdf += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
      pdf += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
      return pdf;
    };
    const p3TextPath = path.join(PROFILE, 'text-3-pages.pdf');
    fs.writeFileSync(p3TextPath, makeTextPdf(3));
    const ext3Pages = await ext.extractText(p3TextPath, { pdfTextMaxPages: 2 });
    const ext3PagesWarn = (ext3Pages.warnings || []).join(' | ');
    const ext3Chars = await ext.extractText(p3TextPath, { pdfTextMaxChars: 70 });
    const ext3CharsWarn = (ext3Chars.warnings || []).join(' | ');
    const extSrc1 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const pdfWorkerSrc1 = fs.readFileSync(path.join(ROOT, 'desktop', 'pdf-text-worker.js'), 'utf8');
    const pdfCapOk = !!(ext3Pages && ext3Pages.pages === 3 && ext3Pages.read === 2 &&
      /PDF page 1/.test(ext3Pages.text) && !/PDF page 3/.test(ext3Pages.text) && /只读取了前 2 页/.test(ext3PagesWarn) &&
      ext3Chars && ext3Chars.read < 3 && /文字量超过单次识别上限/.test(ext3CharsWarn) &&
      srcHas(extSrc1, "new Worker(path.join(ROOT, 'pdf-text-worker.js')") && !srcHas(extSrc1, 'GlobalWorkerOptions.workerSrc') &&
      srcHas(pdfWorkerSrc1, "type: 'page'") && srcHas(pdfWorkerSrc1, 'truncatedByChars'));
    report('PDF 文本识别：worker 线程解析，默认页数/文字量上限截断并写入警告，超限页不进入正文',
      pdfCapOk, JSON.stringify({ pages: ext3Pages && { pages: ext3Pages.pages, read: ext3Pages.read, warn: ext3PagesWarn }, chars: ext3Chars && { read: ext3Chars.read, total: ext3Chars.pages, warn: ext3CharsWarn }, pdfCapOk }));
    const x2 = await ext.readXlsxText(path.join(TEST_DIR, 'fixtures', 'xlsx-date.xlsx'));
    report('Excel 日期序列号还原', x2.indexOf('2024-03-15') >= 0 && x2.indexOf('45366') < 0, x2.slice(0, 120));
    const x3 = await ext.extractText(path.join(TEST_DIR, 'fixtures', 'xlsx-renamed.xls'));
    report('旧版 .xls 兼容（实为 xlsx）', /2024-03-15/.test(x3.text), x3.text.slice(0, 80));
    /* 自闭合空行 <row r="1" hidden="1"/> 不能把下一行数据一起吞掉 */
    try {
      const JSZip = require('../../desktop/lib/jszip.min.js');
      const zz = new JSZip();
      zz.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
      zz.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
      zz.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/></sheets></workbook>');
      zz.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
      zz.file('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1" hidden="1"/><row r="2"><c r="A2" t="inlineStr"><is><t>自闭合后一行</t></is></c></row><row r="3"/><row r="4"><c r="A4" t="inlineStr"><is><t>末行</t></is></c></row></sheetData></worksheet>');
      const xf = path.join(os.tmpdir(), 'gb-regress-selfclose.xlsx');
      fs.writeFileSync(xf, await zz.generateAsync({ type: 'nodebuffer' }));
      const xt = await ext.readXlsxText(xf);
      try { fs.unlinkSync(xf); } catch (e) { }
      report('XLSX 自闭合空行不吞下一行', xt.indexOf('自闭合后一行') >= 0 && xt.indexOf('末行') >= 0, xt.slice(0, 80));
    } catch (e) { report('XLSX 自闭合空行不吞下一行', false, String(e && e.message || e)); }
    const w3 = await ext.extractText(path.join(TEST_DIR, 'fixtures', 'zip.wps'));
    report('WPS 文档兼容（实为 docx）', /供暖空调/.test(w3.text), w3.text.slice(0, 80));
    const g2 = await ext.extractText(path.join(TEST_DIR, 'fixtures', 'gbk.txt'));
    report('GBK 文本不乱码', /供暖空调系统能耗/.test(g2.text), g2.text.slice(0, 60));
    const c2 = await ext.extractText(path.join(TEST_DIR, 'fixtures', 'quoted.csv'));
    report('CSV 引号内逗号不拆列', /\tA,B 栋\t/.test(c2.text), c2.text.slice(0, 80));

    /* 编码识别：短 GBK 恰好是合法 UTF-8 时也不能误判；Big5、UTF-8 保持正确 */
    const shortGbk = path.join(PROFILE, 'short-gbk.txt');
    fs.writeFileSync(shortGbk, Buffer.from([0xCB, 0xAE, 0xC6, 0xBD]));
    const shortUtf8 = path.join(PROFILE, 'short-utf8.txt');
    fs.writeFileSync(shortUtf8, Buffer.from('水平', 'utf8'));
    const shortBig5 = path.join(PROFILE, 'short-big5.txt');
    fs.writeFileSync(shortBig5, Buffer.from([0xA4, 0xF4, 0xA5, 0xAD]));
    const gShort = await ext.extractText(shortGbk);
    const gUtf8 = await ext.extractText(shortUtf8);
    const gBig5 = await ext.extractText(shortBig5);
    const dwgMod = require('../../desktop/dwg.js');
    const dxfShortGbk = Buffer.concat([Buffer.from('1\n', 'ascii'), Buffer.from([0xCB, 0xAE, 0xC6, 0xBD]), Buffer.from('\n', 'ascii')]);
    const dxfShortUtf8 = Buffer.from('1\n水平\n', 'utf8');
    const dxfGbkOut = dwgMod.dxfBytesToUtf8(dxfShortGbk).toString('utf8');
    const dxfUtf8Out = dwgMod.dxfBytesToUtf8(dxfShortUtf8).toString('utf8');
    report('短 GBK 文本/GBK DXF 不被误判为 UTF-8，UTF-8 与 Big5 保持正确',
      gShort.text === '水平' && gUtf8.text === '水平' && gBig5.text === '水平' &&
      dxfGbkOut === '1\n水平\n' && dxfUtf8Out === '1\n水平\n',
      JSON.stringify({ gShort: gShort.text, gUtf8: gUtf8.text, gBig5: gBig5.text, dxfGbkOut, dxfUtf8Out }));

    /* CSV：分号分隔 + 小数逗号不误选逗号；引号内换行不拆成物理多行 */
    const semiCsv = path.join(PROFILE, 'semicolon-decimal.csv');
    fs.writeFileSync(semiCsv, '\uFEFF名称;能耗;比例\r\n供暖;28,5;10,0\r\n制冷;30,2;12,5\r\n', 'utf8');
    const sc = await ext.extractText(semiCsv);
    const scExpected = '名称\t能耗\t比例\n供暖\t28,5\t10,0\n制冷\t30,2\t12,5';
    const quotedNlCsv = path.join(PROFILE, 'quoted-newline.csv');
    fs.writeFileSync(quotedNlCsv, '名称,说明,数值\nA,"第一行\n第二行",12.5\nB,普通,13\n', 'utf8');
    const qn = await ext.extractText(quotedNlCsv);
    const qnLines = qn.text.split('\n');
    report('CSV 分号+小数逗号不误拆列、引号内换行不串行',
      sc.text === scExpected && qnLines.length === 3 &&
      qnLines[1] === 'A\t第一行 第二行\t12.5' && qnLines[2] === 'B\t普通\t13',
      JSON.stringify({ sc: sc.text, qn: qn.text }));

    /* Excel 纯时间不再变成 1899/1900 日期，含秒格式保留秒数 */
    const xtTime = await ext.readXlsxText(path.join(TEST_DIR, 'fixtures', 'xlsx-time.xlsx'));
    const xtTokens = xtTime.trim().split('\n').pop().split('\t');
    report('Excel 纯时间 hh:mm:ss/hh:mm 与日期时间保留秒数',
      xtTokens[0] === '12:00:00' && xtTokens[1] === '18:00' &&
      xtTokens[2] === '2024-03-15 12:00:00' && xtTokens[3] === '2024-03-15 12:00' &&
      xtTokens[4] === '12:01:00' && xtTokens[5] === '2024-03-15' &&
      xtTokens[6] === '12:00:00' && xtTokens[7] === '12.5' && xtTime.indexOf('1899-') < 0 && xtTime.indexOf('1900-') < 0,
      JSON.stringify(xtTokens));

    /* 旧版 .doc 除正文外，页眉/页脚/脚注/批注/文本框都要保留（与 .docx 对齐） */
    const docParts = await ext.readDocText(path.join(TEST_DIR, 'fixtures', 'doc-parts.doc'));
    report('.doc 读取页眉页脚脚注批注与文本框',
      docParts.indexOf('正文测试内容') >= 0 && docParts.indexOf('【页眉】页眉项目名') >= 0 &&
      docParts.indexOf('【页脚】页脚说明') >= 0 && docParts.indexOf('【脚注】') >= 0 &&
      docParts.indexOf('脚注说明内容') >= 0 && docParts.indexOf('【批注】批注说明内容') >= 0 &&
      docParts.indexOf('【文本框】文本框说明内容') >= 0,
      docParts.slice(0, 160));
  } catch (e) {
    report('文件识别底座', false, String(e && e.message || e));
  }

  /* 1. 搜索高亮：多关键词不能把 <mark> 标签切坏 */
  const ms = await run(`(function(){
      var s = window.__gbTest.markSeg('建筑 a 建筑 节能', ['建筑','a','节能']);
      return { s: s, bad: s.indexOf('m<mark>') >= 0 || s.indexOf('<m<mark') >= 0, ok: s.indexOf('<mark>a</mark>') >= 0 };
    })()`);
  report('markSeg 多词高亮不破坏标签', ms && ms.ok === true && ms.bad === false, ms && ms.s);

  /* 2. 评分明细填 0 分不能判成"未填"标黄 */
  const qw = await run(`(function(){
      var id = '4.2.1';
      var zero = window.__gbTest.qWarn(id, [0], 0);
      var empty = window.__gbTest.qWarn(id, [''], 0);
      return { zero: zero, empty: empty };
    })()`);
  report('qWarn：明细填 0 分不标黄', qw && qw.zero === false, JSON.stringify(qw));
  report('qWarn：明细全空仍标黄', qw && qw.empty === true, JSON.stringify(qw));

  /* 3. normScores 容错：缺字段/超上限不抛错，且不超条文满分 */
  const ns = await run(`(function(){
      try {
        var obj = { c: { '7.2.6': { s: ['999'] }, '7.2.7': {} } };
        window.__gbTest.normScores(obj);
        var cap = (window.__gbTest.clause('7.2.6') || {}).max;
        var v = obj.c['7.2.6'].s[0];
        return { ok: true, cap: cap, v: v };
      } catch (e) { return { ok: false, err: String(e) }; }
    })()`);
  report('normScores 不抛错', ns && ns.ok === true, ns && ns.err);
  report('normScores 把越界分值改掉', ns && ns.ok && (ns.v === '' || (Number(ns.v) < 999)), JSON.stringify(ns));

  /* 5. 模型输出被截断时：把本段对半切开重试，两半都成功则合并返回 */
  const tr = await run(`(async function(){
      var calls = 0;
      var stub = async function(p){
        calls++;
        var text = String((p.messages[p.messages.length - 1] || {}).content || '');
        /* 模拟：整段太长就会被截断成半个 JSON；切短后能正常返回 */
        var n = (text.match(/撑长/g) || []).length;
        if (n > 40) return { ok: true, content: '{"items":[{"id":"a","v":1}' };
        return { ok: true, content: '{"items":[{"id":"ok","v":1}]}' };
      };
      var longText = new Array(60).join('这是一行测试文本，用来把这一段撑长。');
      var items = await window.__gbTest.aiExtract(longText, stub);
      return { calls: calls, n: items.length, ids: items.map(function(x){ return x.id; }).join(',') };
    })()`);
  report('截断后对半重试并合并', tr && tr.n === 2 && tr.calls === 3, JSON.stringify(tr));

  /* 6. 5.2.10 模型「表头→值」落表：公建 / 住宅两张表各写一行 */
  const t5210 = await run(`(async function(){
      var pub = await window.__gbTest.aiApplyProbe({ clause: '5.2.10', tables: [{ side: '公建', rows: [
        { '分析区域': '幼儿园', '主要功能空间面积（㎡）': 994.35, '达标面积（㎡）': 994.35, '通风达标比例（%）': 100 }] }] });
      var res = await window.__gbTest.aiApplyProbe({ clause: '5.2.10', tables: [{ side: '住宅', rows: [
        { '房间类型': '主卧', '房间面积（㎡）': 20, '通风开口面积（㎡）': 4, '通风开口面积与房间地板面积比': 20, '是否符合要求': '是' }] }] });
      return { pub: pub && pub.res && pub.res.n, res: res && res.res && res.res.n };
    })()`);
  report('5.2.10 公建表按表头写入', t5210 && t5210.pub === 1, JSON.stringify(t5210));
  report('5.2.10 住宅表按表头写入', t5210 && t5210.res === 1, JSON.stringify(t5210));

  /* 7. 模型只覆盖部分条文时：已写过的条文不再跑本地，避免重复落表 */
  const skip = await run(`(function(){
      var txt = '分析区域主要功能空间面积 (m2) 达标面积 (m2)\\n幼丿 L 园\\n994.35\\n994.35\\n通风达标比例 （%）\\n100.00';
      var all = window.__gbTest.autoLocal(txt, null).hits;
      var skipd = window.__gbTest.autoLocal(txt, { '5.2.10': 1 }).hits;
      var dm = window.__gbTest.doneMap(['5.2.10 1 项', '7.2.7 下段 2 项']);
      return { allHas: all.join('|').indexOf('5.2.10') >= 0, skipHas: skipd.join('|').indexOf('5.2.10') >= 0,
               dm: Object.keys(dm).join(',') };
    })()`);
  report('本地识别在未跳过时能命中 5.2.10', skip && skip.allHas === true, JSON.stringify(skip));
  report('已由模型写入的条文本地不再重复', skip && skip.skipHas === false, JSON.stringify(skip));
  report('doneMap 不把「7.2.7 下段」当成写全', skip && skip.dm === '5.2.10', JSON.stringify(skip));

  /* 8. 表单类条文按报告标签直填（6.1.2 / 6.1.3 / 6.1.4 / 6.2.3） */
  const fm = await run(`(async function(){
      var T = window.__gbTest, r = {};
      await T.aiApplyProbe({ clause:'6.1.2', fields:{'是否具有公共交通站点':'是','场地人行出入口到公共交通站点的距离':350,'是否配备联系公共交通站点的专用接驳车':'否'} });
      r.c612 = { sta: T.evGet('6.1.2','o2_0'), dist: T.evGet('6.1.2','m3_0'), bus: T.evGet('6.1.2','o6_1') };
      await T.aiApplyProbe({ clause:'6.1.3', fields:{'是否具有电动汽车充电设施或具备充电设施的安装条件':'是','停车方式节约集约用地':'地下停车库'},
        tables:[{ rows:[ {'类型':'机动车停车位数量','设计值（辆）':100,'是否满足':'是'}, {'类型':'充电桩停车位数量','设计值（辆）':20} ] }] });
      r.c613 = { lim0: T.evGet('6.1.3','t8_0_1_1'), des0: T.evGet('6.1.3','t8_0_2_1'), ok0: T.evGet('6.1.3','t8_0_3_1_0'),
                 lim1: T.evGet('6.1.3','t8_1_1_1'), des1: T.evGet('6.1.3','t8_1_2_1'),
                 ok10: T.evGet('6.1.3','t8_1_3_1_0'), ok11: T.evGet('6.1.3','t8_1_3_1_1'), m4: T.evGet('6.1.3','o4_1') };
      await T.aiApplyProbe({ clause:'6.1.4', fields:{'适宜采用自行车作为交通工具':'是','自行车停车位数量':120,'规划条件中要求的数量':100} });
      r.c614 = { bike: T.evGet('6.1.4','mc1_0'), num: T.evGet('6.1.4','m4_0'), plan: T.evGet('6.1.4','m5_0') };
      var p6 = await T.aiApplyProbe({ clause:'6.2.3', fields:{'场地出入口到达幼儿园的步行距离':260,'场地出入口到达小学的步行距离':520,'场地周边 500m 范围内具有商业服务设施的种类':5},
        tables:[{ rows:[{'功能或类型':'会议设施','数量':2,'作用':'共享','共享对象':'周边'}] }] });
      r.c623 = { kg: T.evGet('6.2.3','m2_0'), shop: T.evGet('6.2.3','m8_0'), t13: T.evGet('6.2.3','t13_0_1_1'), n: p6 && p6.res && p6.res.n };
      return r;
    })()`);
  report('6.1.2 按标签填表单', fm && fm.c612.sta === '√' && fm.c612.dist === '350' && fm.c612.bus === '√', JSON.stringify(fm && fm.c612));
  report('6.1.3 机动车限值跟设计值；充电桩保留原文20辆、限值写应配30辆且判不满足',
    fm && fm.c613.lim0 === '100' && fm.c613.des0 === '100' && fm.c613.lim1 === '30' && fm.c613.des1 === '20' &&
    fm.c613.ok10 === '' && fm.c613.ok11 === '√', JSON.stringify(fm && fm.c613));
  report('6.1.3 选停车方式/是否满足勾选', fm && fm.c613.m4 === '√' && fm.c613.ok0 === '√', JSON.stringify(fm && fm.c613));
  report('6.1.4 自行车数量与规划数量', fm && fm.c614.bike === '√' && fm.c614.num === '120' && fm.c614.plan === '100', JSON.stringify(fm && fm.c614));
  report('6.2.3 距离/设施表按标签写入', fm && fm.c623.kg === '260' && fm.c623.shop === '5' && fm.c623.t13 === '2', JSON.stringify(fm && fm.c623));

  const fe = await run(`(function(){
      var st = window.__gbSt('6.1.3'), e = st.ev = {}; st.s = [];
      e['o2_0'] = '否'; e['t8_0_1_1'] = '100';
      var res = window.__gbApplyClauseImport('6.1.3',
        '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 10 个，采用地下停车库。',
        'x.txt', { kind:'text' }, { quiet:true, fillEmpty:true });
      function g(k){ return window.__gbTest.evGet('6.1.3', k); }
      return { o2:g('o2_0'), lim0:g('t8_0_1_1'), des0:g('t8_0_2_1'), lim1:g('t8_1_1_1'), des1:g('t8_1_2_1'),
        ok10:g('t8_1_3_1_0'), ok11:g('t8_1_3_1_1'), acc:g('t8_2_2_1'), m4:g('o4_1'), n:res && res.n };
    })()`);
  report('模型填一部分时本地只补空格、不覆盖，充电桩原文10辆不被抬成30辆',
    fe && fe.o2 === '否' && fe.lim0 === '100' && fe.des0 === '100' && fe.lim1 === '30' && fe.des1 === '10' &&
    !fe.ok10 && fe.ok11 === '√' && fe.acc === '2' && fe.m4 === '√', JSON.stringify(fe));

  /* 8b. 扫描件 OCR 文本：小数点被读成间隔号、能耗值和约束值拆成两行 */
  const ex = require('../../desktop/extract.js');
  const ocrN = ex.normalizeOcr('供 暖 空 调 系 统 能 耗 28 · 5\n建 筑 能 耗 降 低 幅 度 1 0 · 0 ％');
  report('OCR 文本还原小数点', ocrN.indexOf('28.5') >= 0 && ocrN.indexOf('10.0') >= 0, JSON.stringify(ocrN));
  const ocrKeep = ex.normalizeOcr('10\n20%\n5 2 10 条');
  report('OCR 清洗不吞换行', ocrKeep.split('\n').length === 3 && ocrKeep.indexOf('10.20') < 0 && ocrKeep.indexOf('5.2.10') >= 0, JSON.stringify(ocrKeep));
  const ocrDotSpace = ex.normalizeOcr('28 . 5\n10 . 0 %\n100 . 00 %\n2 8 . 5');
  report('OCR 小数两侧空格都被清理', ocrDotSpace === '28.5\n10.0 %\n100.00 %\n28.5', JSON.stringify(ocrDotSpace));
  try {
    const ocrTiff = await ex.runOcr(path.join(TEST_DIR, 'fixtures', 'ocr-two-frames.tiff'));
    const ocrGif = await ex.runOcr(path.join(TEST_DIR, 'fixtures', 'ocr-two-frames.gif'));
    report('OCR 多帧 TIFF/GIF 逐帧读取，不只读第一帧',
      ocrTiff.indexOf('123.45') >= 0 && ocrTiff.indexOf('28.5') >= 0 &&
      ocrGif.indexOf('123.45') >= 0 && ocrGif.indexOf('28.5') >= 0,
      JSON.stringify({ tiff: ocrTiff, gif: ocrGif }));
  } catch (eOcrFrames) {
    report('OCR 多帧 TIFF/GIF 逐帧读取，不只读第一帧', false, String(eOcrFrames && eOcrFrames.message || eOcrFrames));
  }
  try {
    const blankMixed = path.join(TEST_DIR, 'fixtures', 'ocr-blank-mixed.pdf');
    const blankOnly = path.join(TEST_DIR, 'fixtures', 'ocr-blank-only.pdf');
    const roBlank = await ex.readPdfOcr(blankMixed, 2, [1, 2]);
    const mxBlank = await ex.extractText(blankMixed);
    let blankErr = '';
    try { await ex.extractText(blankOnly); } catch (eBlank) { blankErr = String(eBlank && eBlank.message || eBlank); }
    report('PDF OCR 空白页计入失败并产生告警，全空页明确报 OCR 失败',
      !!(roBlank.map[1] && !roBlank.map[2] && roBlank.failed.length === 1 && roBlank.failed[0].page === 2 &&
        /未识别出文字/.test(roBlank.failed[0].error) &&
        mxBlank.ocrFailed && mxBlank.ocrFailed.length === 1 && mxBlank.ocrFailed[0].from === 2 &&
        mxBlank.warnings && mxBlank.warnings.some(function (w) { return /第 2 页/.test(w) && /未识别出文字/.test(w); }) &&
        /OCR 失败页/.test(blankErr) && /未识别出文字/.test(blankErr)),
      JSON.stringify({ roFailed: roBlank.failed, mxFailed: mxBlank.ocrFailed, mxWarnings: mxBlank.warnings, blankErr: blankErr }));
  } catch (eOcrBlank) {
    report('PDF OCR 空白页计入失败并产生告警，全空页明确报 OCR 失败', false, String(eOcrBlank && eOcrBlank.stack || eOcrBlank));
  }
  const ocr728 = await run(`(function(){
      var st = window.__gbSt('7.2.8'), oldEv = st.ev, oldS = st.s;
      st.ev = {}; st.s = [];
      window.__gbApplyClauseImport('7.2.8', '第 1 页\\n1 栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 10.0 %',
        'scan.pdf', { kind:'pdf-ocr' }, { quiet:true });
      function g(k){ return window.__gbTest.evGet('7.2.8', k); }
      var out = { lim:g('t2_0_2_1'), act:g('t2_0_3_1'), rate:g('t2_3_3_1'), s:(st.s||[])[0] };
      st.ev = oldEv; st.s = oldS;
      return out;
    })()`);
  report('OCR 行「能耗值/约束值」拆行也能配对', ocr728 && ocr728.lim === '30' && ocr728.act === '28.5' && ocr728.rate === '10' && ocr728.s === '8', JSON.stringify(ocr728));

  /* 8c. DWG：格式码不吞正文、\U+XXXX/%%u 处理、大坐标表格行距 */
  try {
    const dwg = require('../../desktop/dwg.js');
    const dc = dwg.cleanText('\\L建筑节能;内容\\O说明\\U+00B0C %%u标注%%u');
    report('DWG 文字清洗不吞正文', dc === '建筑节能;内容说明°C 标注', JSON.stringify(dc));
    const ti = dwg._collect({ entities: [{ type: 'ACAD_TABLE', startPoint: { x: 1, y: 500000 }, rowCount: 2, columnCount: 1, rowHeightArr: [4, 4], cells: [{ text: 'A', textHeight: 2.5 }, { text: 'B', textHeight: 2.5 }] }] });
    report('DWG 表格大坐标行距不被打散', ti.length === 2 && Math.abs(ti[0].y - ti[1].y) < 100, JSON.stringify(ti.map(i => ({ s: i.s, y: i.y }))));
  } catch (e) { report('DWG 文字清洗', false, String(e && e.message || e)); }

  /* 8d. docx 引擎：并发缓存隔离、重叠操作不丢、嵌套图形不破 XML */
  try {
    const eng = require('../../desktop/docx-engine.js');
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const P = (t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>';
    const mkTpl = async (body) => {
      const z = new JSZip();
      z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      z.file('word/_rels/document.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>');
      z.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>');
      const f = path.join(os.tmpdir(), 'gb-regress-tpl-' + Math.random().toString(36).slice(2) + '.docx');
      fs.writeFileSync(f, await z.generateAsync({ type: 'nodebuffer' }));
      return f;
    };
    const readXml = async (f) => { const zz = await JSZip.loadAsync(fs.readFileSync(f)); return zz.file('word/document.xml').async('string'); };
    const readAndClean = async (f) => { const x = await readXml(f); try { fs.unlinkSync(f); } catch (e) { } return x; };
    const t1 = await mkTpl(P('4.1.4 一般说明') + P('4.1.5 旧条款内容'));
    const o1 = path.join(os.tmpdir(), 'gb-regress-o1.docx');
    const r1 = await eng.fillTemplate(t1, [{ t: 'paraAll', old: '旧条款内容', v: '新条款内容', scope: '4.1.5' }], o1);
    const x1 = await readAndClean(o1);
    report('docx 分页与同段填合并不丢分页', x1.indexOf('新条款内容') >= 0 && x1.indexOf('<w:pageBreakBefore/>') >= 0 && r1.skipped === 0, 'skipped=' + r1.skipped);
    const t2 = await mkTpl('<w:tbl><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>占位A</w:t></w:r></w:p><w:p><w:r><w:t>旧选项</w:t></w:r></w:p></w:tc></w:tr></w:tbl>');
    const o2 = path.join(os.tmpdir(), 'gb-regress-o2.docx');
    const r2 = await eng.fillTemplate(t2, [{ t: 'text', l: 0, v: '值A', ph: '占位A' }, { t: 'paraAll', old: '旧选项', v: '新选项' }], o2);
    const x2 = await readAndClean(o2);
    report('docx 单元格填充与内部段落填充不互吞', x2.indexOf('值A') >= 0 && x2.indexOf('新选项') >= 0 && r2.skipped === 0, 'skipped=' + r2.skipped);
    const nd = '<w:drawing><wp:inline><w:drawing><wp:inline></wp:inline></w:drawing></wp:inline></w:drawing>';
    const t3 = await mkTpl(P('4.1.1 达标自评') + '<w:p><w:r>' + nd + '</w:r></w:p>');
    const o3 = path.join(os.tmpdir(), 'gb-regress-o3.docx');
    await eng.fillTemplate(t3, [{ t: 'paraCtl', old: '达标自评', v: '√达标', scope: '4.1.1' }], o3);
    const x3 = await readAndClean(o3);
    report('docx 嵌套图形整块清除不残留闭合标签', x3.indexOf('√达标') >= 0 && !srcRe(x3, /<\/?w:drawing/), '');
    const tA = await mkTpl(P('4.1.1 甲旧值')), tB = await mkTpl(P('4.1.1 乙旧值'));
    const oA = path.join(os.tmpdir(), 'gb-regress-oA.docx'), oB = path.join(os.tmpdir(), 'gb-regress-oB.docx');
    const [rA, rB] = await Promise.all([
      eng.fillTemplate(tA, [{ t: 'paraAll', old: '甲旧值', v: '甲新值', scope: '4.1.1' }], oA),
      eng.fillTemplate(tB, [{ t: 'paraAll', old: '乙旧值', v: '乙新值', scope: '4.1.1' }], oB)
    ]);
    const xA = await readAndClean(oA), xB = await readAndClean(oB);
    [t1, t2, t3, tA, tB].forEach(f => { try { fs.unlinkSync(f); } catch (e) { } });
    report('docx 并发导出缓存互不污染', xA.indexOf('甲新值') >= 0 && xB.indexOf('乙新值') >= 0 && xA.indexOf('乙') < 0 && xB.indexOf('甲') < 0 && rA.missPara.length === 0 && rB.missPara.length === 0, 'miss=' + rA.missPara.length + '/' + rB.missPara.length);
  } catch (e) { report('docx 引擎回归', false, String(e && e.message || e)); }

  /* 9. 第二批：6.2.1 / 6.2.4 / 7.1.2 / 7.2.6 */
  const b2 = await run(`(async function(){
      var T = window.__gbTest, r = {};
      await T.aiApplyProbe({ clause:'6.2.1', fields:{'场地出入口到达公共汽车站步行距离':300,'场地出入口到达轨道交通站步行距离':800,'场地出入口步行距离800m范围内设有条线路的公共交通站点（含公共汽车站和轨道交通站）。':6},
        tables:[{ rows:[{'公交站名称':'市民中心站','场地出入口步行至公交站的距离（m）':300,'公交汽车线路名称':'3路、15路'}] }] });
      r.c621 = { d1: T.evGet('6.2.1','m1_0'), d2: T.evGet('6.2.1','m2_0'), n: T.evGet('6.2.1','m4_0'), t: T.evGet('6.2.1','t6_0_0_1') };
      await T.aiApplyProbe({ clause:'6.2.4', fields:{'场地周围是否有城市公共开敞空间':'是'}, tables:[{ rows:[{'城市公共开敞空间':'市民广场','场地出入口至开敞空间的步行距离（m）':280}] }] });
      r.c624 = { o1: T.evGet('6.2.4','o1_0'), n: T.evGet('6.2.4','t4_0_0_1'), d: T.evGet('6.2.4','t4_0_1_1') };
      await T.aiApplyProbe({ clause:'7.1.2', fields:{'空调系统计算冷负荷':800,'设计冷负荷':850},
        tables:[{ rows:[{'设备编号':'CH-1','设备类型':'离心式冷水机组','台数':2,'额定制冷量（kW）':1200,'额定制热量（kW）':1300,'部分负荷性能系数':6.2}] }] });
      r.c712 = { id: T.evGet('7.1.2','t15_1_0_1'), cool: T.evGet('7.1.2','t15_1_3_1'), qty: T.evGet('7.1.2','t15_1_2_1'),
                 perf: T.evGet('7.1.2','t15_1_5_1'), lim: T.evGet('7.1.2','t15_1_6_1'), load: T.evGet('7.1.2','m12_1'),
                 scop: T.evGet('7.1.2','m22_1'), scopD: T.evGet('7.1.2','m22_0') };
      await T.aiApplyProbe({ clause:'7.2.6', tables:[{ rows:[
        {'设备编号':'K-1','设备类型':'组合式空调机组','系统形式':'组合式','风压（Pa）':500,'电机及传动效率':0.85,'风机效率':0.7},
        {'设计热负荷（kW）':700,'设计供回水温差（℃）':15,'A':0.003749,'B':0.02,'供回水管道总长度（m）':200,'α':0.003,'设计值':0.0058} ] }] });
      r.c726 = { design: T.evGet('7.2.6','t8_1_6_1'), limit: T.evGet('7.2.6','t8_1_7_1'), m9: T.evGet('7.2.6','m9_0'),
                 her: T.evGet('7.2.6','t6_1_0_1'), herLim: T.evGet('7.2.6','t6_1_7_1') };
      return r;
    })()`);
  report('6.2.1 距离/线路数/公交站表', b2 && b2.c621.d1 === '300' && b2.c621.d2 === '800' && b2.c621.n === '6' && b2.c621.t === '市民中心站', JSON.stringify(b2 && b2.c621));
  report('6.2.4 是否 + 开敞空间表', b2 && b2.c624.o1 === '√' && b2.c624.n === '市民广场' && b2.c624.d === '280', JSON.stringify(b2 && b2.c624));
  report('7.1.2 只识别设备基础参数与 SCOP：性能系数列不识别不填，SCOP 限值按 GB 50189-2015 表4.2.12（默认夏热冬暖）',
    b2 && b2.c712.id === 'CH-1' && b2.c712.cool === '1200' && b2.c712.qty === '2' && (b2.c712.perf || '') === '' && (b2.c712.lim || '') === '' && b2.c712.load === '850' &&
    b2.c712.scop === '4.5' && (b2.c712.scopD || '') === '', JSON.stringify(b2 && b2.c712));
  report('7.2.6 风机设计值/限值/降低比例与耗电输热比', b2 && b2.c726.design === '0.2334' && b2.c726.limit === '0.27' && b2.c726.m9 === '13.6' && b2.c726.her === '700' && b2.c726.herLim, JSON.stringify(b2 && b2.c726));

  /* 10. 第三批：7.1.1 / 7.2.4 / 7.2.8（合并单元格热工表） */
  const b3 = await run(`(async function(){
      var T = window.__gbTest, r = {};
      await T.aiApplyProbe({ clause:'7.1.1', fields:{'建筑所处城市的建筑热工气候分区':'夏热冬暖'}, tables:[{ rows:[
        {'热工参数':'体型系数','类型':'Ⅰ','参评建筑':0.32,'参照建筑':0.35},
        {'热工参数':'外墙（包括非透明幕墙）传热系数K','类型':'Ⅰ','参评建筑':0.4,'参照建筑':0.5},
        {'热工参数':'地面热阻R','类型':'Ⅰ','参评建筑':1.2,'参照建筑':1.0} ] }] });
      r.c711 = { t1: T.evGet('7.1.1','t4_1_5_1'), r1: T.evGet('7.1.1','t4_1_8_1'), ok1: T.evGet('7.1.1','t4_1_9_1'),
                 t7: T.evGet('7.1.1','t4_7_5_1'), ok7: T.evGet('7.1.1','t4_7_9_1'), ok19: T.evGet('7.1.1','t4_19_9_1') };
      await T.aiApplyProbe({ clause:'7.2.4', tables:[{ rows:[
        {'热工参数':'外墙（包括非透明幕墙）传热系数K','类型':'Ⅰ','参评建筑':0.4,'参照建筑':0.5},
        {'热工参数':'外窗（包括透明幕墙）传热系数K 东','类型':'Ⅰ','参评建筑':2.0,'参照建筑':2.5},
        {'热工参数':'地面热阻R','类型':'Ⅰ','参评建筑':1.25,'参照建筑':1.1} ] },
        { rows:[{'负荷降低幅度':12}] }] });
      r.c724 = { a: T.evGet('7.2.4','t1_8_5_1'), p: T.evGet('7.2.4','t1_8_9_1'), w: T.evGet('7.2.4','t1_10_5_1'), lp: T.evGet('7.2.4','t3_3_2_2'), hp: T.evGet('7.2.4','t1_20_9_1') };
      await T.aiApplyProbe({ clause:'7.2.8', fields:{'建筑能耗降低幅度':12}, tables:[{ rows:[
        {'建筑分项能耗':'单位面积全年总能耗','能耗约束值':38,'实际能耗':33} ] }] });
      r.c728 = { ca: T.evGet('7.2.8','t2_2_2_1'), cb: T.evGet('7.2.8','t2_2_3_1'), rate: T.evGet('7.2.8','m1_0'), tr: T.evGet('7.2.8','t2_3_3_1') };
      return r;
    })()`);
  report('7.1.1 热工表按行+类型写入并判满足', b3 && b3.c711.t1 === '0.32' && b3.c711.r1 === '0.35' && b3.c711.t7 === '0.4' && b3.c711.ok1 === '√' && b3.c711.ok7 === '√' && b3.c711.ok19 === '√', JSON.stringify(b3 && b3.c711));
  report('7.2.4 热工表/负荷表写入并算提高比例', b3 && b3.c724.a === '0.4' && b3.c724.w === '2' && b3.c724.p === '20' && b3.c724.hp === '13.6' && b3.c724.lp === '12', JSON.stringify(b3 && b3.c724));
  report('7.2.8 能耗表写入并回填降低幅度', b3 && b3.c728.ca === '38' && b3.c728.cb === '33' && b3.c728.rate === '12' && b3.c728.tr === '12', JSON.stringify(b3 && b3.c728));

  /* 11. 7.2.8 多栋楼：一栋一张表，主表已占就自动加 gN 表，得分取最低降幅 */
  const b728m = await run(`(async function(){
      var T = window.__gbTest, st = window.__gbSt('7.2.8');
      st.ev = {}; st.s = []; st.tb728 = []; st.g728 = 0;
      await T.aiApplyProbe({ clause:'7.2.8', tables:[
        { building:'1栋', rows:[{'建筑分项能耗':'单位面积全年总能耗','能耗约束值':50,'实际能耗':40}] },
        { building:'2栋', rows:[{'建筑分项能耗':'单位面积全年总能耗','能耗约束值':45,'实际能耗':39}] } ] });
      function g(k){ return T.evGet('7.2.8',k); }
      return { tb:(st.tb728||[]).join(','), s:(st.s||[])[0],
        a:g('t2_2_2_1'), b:g('t2_2_3_1'), p:g('m1_0'), n:g('t2_name'),
        a2:g('g728_g1_2_2_1'), b2:g('g728_g1_2_3_1'), p2:g('g728_g1_pct'), n2:g('g728_g1_name') };
    })()`);
  report('7.2.8 多栋楼自动分表', b728m && b728m.tb === 'main,g1' && b728m.a === '50' && b728m.b === '40' && b728m.p === '20' && b728m.n === '1栋'
    && b728m.a2 === '45' && b728m.b2 === '39' && b728m.p2 === '13.3' && b728m.n2 === '2栋', JSON.stringify(b728m));
  report('7.2.8 多表得分取最低降幅', b728m && b728m.s === '8', JSON.stringify(b728m && { s: b728m.s }));

  /* 12. 多栋楼热工类型列 + 7.2.4 负荷表分表 + 同一文件重导不重复 */
  const multi = await run(`(async function(){
      var T = window.__gbTest, r = {};
      var s711 = window.__gbSt('7.1.1'); s711.ev = {}; s711.s = []; s711.aiThermalType = {};
      await T.aiApplyProbe({ clause:'7.1.1', tables:[
        { building:'1栋', rows:[{'热工参数':'外墙（包括非透明幕墙）传热系数K','参评建筑':0.4,'参照建筑':0.5}] },
        { building:'2栋', rows:[{'热工参数':'外墙（包括非透明幕墙）传热系数K','参评建筑':0.6,'参照建筑':0.7}] } ] });
      r.t1 = T.evGet('7.1.1','t4_7_5_1'); r.t2 = T.evGet('7.1.1','t4_7_6_1');
      var again = await T.aiApplyProbe({ clause:'7.1.1', tables:[
        { building:'1栋', rows:[{'热工参数':'外墙（包括非透明幕墙）传热系数K','参评建筑':0.4,'参照建筑':0.5}] },
        { building:'2栋', rows:[{'热工参数':'外墙（包括非透明幕墙）传热系数K','参评建筑':0.6,'参照建筑':0.7}] } ] });
      r.againN = again && again.res && again.res.n; r.t1b = T.evGet('7.1.1','t4_7_5_1'); r.t2b = T.evGet('7.1.1','t4_7_6_1');

      var s724 = window.__gbSt('7.2.4'); s724.ev = {}; s724.s = []; s724.tb724 = []; s724.ai724Load = {};
      var l1 = await T.aiApplyProbe({ clause:'7.2.4', tables:[{ building:'1栋', rows:[{'负荷降低幅度':10}] }] });
      var l2 = await T.aiApplyProbe({ clause:'7.2.4', tables:[{ building:'2栋', rows:[{'负荷降低幅度':6}] }] });
      var l3 = await T.aiApplyProbe({ clause:'7.2.4', tables:[{ building:'2栋', rows:[{'负荷降低幅度':6}] }] });
      r.load = { tb:(s724.tb724||[]).join(','), main:T.evGet('7.2.4','t3_3_2_2'),
        g1:T.evGet('7.2.4','g724_g1_3_2_2'), name:T.evGet('7.2.4','g724_g1_name'),
        s6:(s724.s||[])[6], l2n:l2&&l2.res&&l2.res.n, l3n:l3&&l3.res&&l3.res.n };

      /* 模型真实返回风格：行名当键、参照值是“参照”列 */
      var s724b = window.__gbSt('7.2.4'); s724b.ev = {}; s724b.s = []; s724b.tb724 = []; s724b.ai724Load = {};
      var lb = await T.aiApplyProbe({ clause:'7.2.4', tables:[
        { building:'1栋', rows:[{'全年采暖负荷':50,'参照':45},{'全年空调负荷':80,'参照':70},{'全年总负荷':130,'参照':115},{'负荷降低幅度':11.5}] },
        { building:'2栋', rows:[{'全年采暖负荷':30,'参照':28},{'全年空调负荷':60,'参照':55},{'全年总负荷':90,'参照':83},{'负荷降低幅度':7.8}] } ] });
      var g2b = (s724b.tb724||[])[1];
      r.load2 = { tb:(s724b.tb724||[]).join(','), lim:T.evGet('7.2.4','t3_0_2_1'), act:T.evGet('7.2.4','t3_0_3_1'),
        main:T.evGet('7.2.4','t3_3_2_2'), g1:g2b ? T.evGet('7.2.4','g724_'+g2b+'_3_2_2') : '', gid2:g2b, s6:(s724b.s||[])[6],
        miss:lb&&lb.res&&lb.res.miss };

      var s728 = window.__gbSt('7.2.8'); s728.ev = {}; s728.s = []; s728.tb728 = []; s728.ai728File = {}; s728.g728 = 0;
      await T.aiApplyProbe({ clause:'7.2.8', tables:[
        { building:'1栋', rows:[{建筑分项能耗:'空调', 实际能耗:40, 能耗约束值:50}] },
        { building:'2栋', rows:[{建筑分项能耗:'空调', 实际能耗:43, 能耗约束值:50}] } ] });
      var r1 = await T.aiApplyProbe({ clause:'7.2.8', tables:[
        { building:'1栋', rows:[{建筑分项能耗:'空调', 实际能耗:40, 能耗约束值:50}] },
        { building:'2栋', rows:[{建筑分项能耗:'空调', 实际能耗:43, 能耗约束值:50}] } ] });
      var g8 = (s728.tb728||[])[1];
      r.e728 = { tb:(s728.tb728||[]).join(','), n:r1&&r1.res&&r1.res.n, s0:(s728.s||[])[0],
        gname:g8 ? T.evGet('7.2.8','g728_'+g8+'_name') : '' };
      return r;
    })()`);
  report('7.1.1 多栋楼自动占类型Ⅰ/Ⅱ列', multi && multi.t1 === '0.4' && multi.t2 === '0.6', JSON.stringify(multi && { t1: multi.t1, t2: multi.t2 }));
  report('7.1.1 同一文件重导不重复/不串列', multi && multi.againN > 0 && multi.t1b === '0.4' && multi.t2b === '0.6', JSON.stringify(multi && { n: multi.againN, t1: multi.t1b, t2: multi.t2b }));
  report('7.2.4 负荷表多栋楼分表', multi && multi.load.tb === 'main,g1' && multi.load.main === '10' && multi.load.g1 === '6' && multi.load.name === '2栋', JSON.stringify(multi && multi.load));
  report('7.2.4 负荷表得分取最低降幅', multi && multi.load.s6 === '8', JSON.stringify(multi && multi.load));
  report('7.2.4 同一负荷表重导跳过', multi && multi.load.l2n > 0 && multi.load.l3n > 0, JSON.stringify(multi && multi.load));
  report('7.2.4 行名当键不被热工表误吸', multi && multi.load2 && (multi.load2.tb || '').split(',').length === 2 && /^g\d+$/.test(multi.load2.gid2 || '') && multi.load2.lim === '45' && multi.load2.act === '50' && multi.load2.main === '11.5' && multi.load2.g1 === '7.8' && multi.load2.s6 === '9' && !(multi.load2.miss || []).length, JSON.stringify(multi && multi.load2));
  report('7.2.8 同一文件重导不重复分表', multi && multi.e728 && (multi.e728.tb || '').split(',').length === 2 && multi.e728.n > 0 && multi.e728.s0 === '8' && multi.e728.gname === '2栋', JSON.stringify(multi && multi.e728));

  /* 13. 中危修复：7.1.1 多列综合判满足、楼栋名不算表有数据、多表最低分与删表重算、hits 合并 */
  const mid = await run(`(function(){
      var T = window.__gbTest, r = {};
      var s711 = window.__gbSt('7.1.1');
      s711.ev = { t4_7_8_1:'0.5', t4_7_5_1:'0.8', t4_7_6_1:'0.3', t4_7_9_1:'√' };
      window.__gbApplyClauseImport('7.1.1', '建筑热工气候分区 夏热冬暖', 'f2.txt', { name:'f2.txt' }, { col:7, scope:'' });
      r.satFail = T.evGet('7.1.1', 't4_7_9_1');
      s711.ev['t4_7_5_1'] = '/';
      T.t711Sat(s711);
      r.satPass = T.evGet('7.1.1', 't4_7_9_1');

      var s724 = window.__gbSt('7.2.4');
      s724.ev = { t3_3_2_2:'10', g724_g1_3_2_2:'6' }; s724.tb724 = ['main','g1']; s724.s = [];
      r.min724 = T.t724RescoreLoad(s724); r.s6 = s724.s[6];
      s724.tb724 = ['main']; delete s724.ev['g724_g1_3_2_2'];
      T.t724RescoreLoad(s724); r.s6after = s724.s[6];

      var s728 = window.__gbSt('7.2.8');
      s728.ev = { m1_0:'20', g728_g1_pct:'10' }; s728.tb728 = ['main','g1']; s728.s = [];
      r.min728 = T.t728Rescore(s728); r.s0 = s728.s[0];
      s728.tb728 = ['main']; delete s728.ev['g728_g1_pct'];
      T.t728Rescore(s728); r.s0after = s728.s[0];

      r.h724n = T.t724HasData({ ev:{ t3_H_0_1:'1栋' } }, 'main');
      r.h724d = T.t724HasData({ ev:{ t3_H_0_1:'1栋', t3_0_2_1:'1' } }, 'main');
      r.h728n = T.t728HasData({ ev:{ t2_name:'1栋', g728_g1_name:'2栋' } }, 'main');
      r.h728n2 = T.t728HasData({ ev:{ t2_name:'1栋', g728_g1_name:'2栋' } }, 'g1');
      r.h728d = T.t728HasData({ ev:{ t2_name:'1栋', t2_2_2_1:'38' } }, 'main');
      r.hits = T.aiHitsMerge(['7.2.7 1 项'], ['7.2.7 2 项', '7.1.2 1 项']).join('|');
      return r;
    })()`);
  report('7.1.1 后列达标不覆盖前列不满足', mid && mid.satFail === '' && mid.satPass === '√', JSON.stringify(mid && { a: mid.satFail, b: mid.satPass }));
  report('7.2.4 负荷表综合已有分表取最低并可在删表后重算', mid && mid.min724 === 6 && mid.s6 === '8' && mid.s6after === '10', JSON.stringify(mid && { min: mid.min724, a: mid.s6, b: mid.s6after }));
  report('7.2.8 能耗表综合已有分表取最低并可在删表后重算', mid && mid.min728 === 10 && mid.s0 === '8' && mid.s0after === '10', JSON.stringify(mid && { min: mid.min728, a: mid.s0, b: mid.s0after }));
  report('只填楼栋名不算表已有数据', mid && mid.h724n === false && mid.h724d === true && mid.h728n === false && mid.h728n2 === false && mid.h728d === true, JSON.stringify(mid && { a: mid.h724n, b: mid.h724d, c: mid.h728n, d: mid.h728n2, e: mid.h728d }));
  report('视觉/文字 hits 合并累计不覆盖', mid && mid.hits === '7.2.7 3 项|7.1.2 1 项', JSON.stringify(mid && mid.hits));

  /* 14. 本轮修复：解析健壮性、docx 顺序/图片尺寸、30% 口径、主进程/预加载静态检查 */
  try {
    const ext = require('../../desktop/extract.js');
    const csvQ = path.join(os.tmpdir(), 'gb-regress-quote.csv');
    fs.writeFileSync(csvQ, '规格,说明\n4"管,普通\n下一行,值\n');
    const ct = await ext.extractText(csvQ);
    try { fs.unlinkSync(csvQ); } catch (e) { }
    report('CSV 未加引号字段里的引号不吞后续行', /下一行/.test(ct.text) && /4"管/.test(ct.text), JSON.stringify(ct.text.slice(0, 160)));

    try {
      const JSZip = require('../../desktop/lib/jszip.min.js');
      const zx = new JSZip();
      zx.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/></sheets></workbook>');
      zx.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
      zx.file('xl/sharedStrings.xml', '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>正文内容</t></r><rPh sb="0" eb="1"><t>ふりがな</t></rPh></si></sst>');
      zx.file('xl/styles.xml', '<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.00\\m"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>');
      zx.file('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1"><v>12.34</v></c></row></sheetData></worksheet>');
      const xf2 = path.join(os.tmpdir(), 'gb-regress-rph.xlsx');
      fs.writeFileSync(xf2, await zx.generateAsync({ type: 'nodebuffer' }));
      const xt2 = await ext.readXlsxText(xf2);
      try { fs.unlinkSync(xf2); } catch (e) { }
      report('XLSX 过滤 rPh 注音且 0.00\\m 不当日期', srcHas(xt2, "正文内容") && !srcHas(xt2, "ふりがな") && srcHas(xt2, "12.34") && !srcHas(xt2, "1900-"), JSON.stringify(xt2.slice(0, 160)));
    } catch (e) { report('XLSX 过滤 rPh 注音且 0.00\\m 不当日期', false, String(e && e.message || e)); }

    const eng = require('../../desktop/docx-engine.js');
    const ppr = eng._pprEnsureInPara('<w:p><w:pPr><w:pStyle w:val="a"/><w:jc w:val="center"/></w:pPr><w:r><w:t>x</w:t></w:r></w:p>',
      ['<w:keepNext/>', '<w:pageBreakBefore/>', '<w:spacing w:line="240"/>', '<w:ind w:left="200"/>']);
    const pprOrderOk = ppr.indexOf('w:pStyle') < ppr.indexOf('w:keepNext') && ppr.indexOf('w:keepNext') < ppr.indexOf('w:pageBreakBefore') &&
      ppr.indexOf('w:pageBreakBefore') < ppr.indexOf('w:spacing') && ppr.indexOf('w:spacing') < ppr.indexOf('w:ind') && ppr.indexOf('w:ind') < ppr.indexOf('w:jc');
    report('docx pPr 子元素按 OOXML 顺序插入', pprOrderOk, ppr);
    const gif = Buffer.alloc(20); gif.write('GIF89a', 0, 'ascii'); gif.writeUInt16LE(320, 6); gif.writeUInt16LE(200, 8);
    const bmp = Buffer.alloc(60); bmp.write('BM', 0, 'ascii'); bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(800, 18); bmp.writeInt32LE(-600, 22);
    const vp8x = Buffer.alloc(30); vp8x.write('RIFF', 0, 'ascii'); vp8x.write('WEBP', 8, 'ascii'); vp8x.write('VP8X', 12, 'ascii'); vp8x[24] = 0x3F; vp8x[25] = 0x01; vp8x[27] = 199;
    const vp8l = Buffer.alloc(25); vp8l.write('RIFF', 0, 'ascii'); vp8l.write('WEBP', 8, 'ascii'); vp8l.write('VP8L', 12, 'ascii');
    const bits = (319) | (199 << 14); vp8l[21] = bits & 255; vp8l[22] = (bits >> 8) & 255; vp8l[23] = (bits >> 16) & 255; vp8l[24] = (bits >>> 24) & 255;
    const sz = [eng._imageSize(gif), eng._imageSize(bmp), eng._imageSize(vp8x), eng._imageSize(vp8l)];
    const sizeOk = sz[0].w === 320 && sz[0].h === 200 && sz[1].w === 800 && sz[1].h === 600 &&
      sz[2].w === 320 && sz[2].h === 200 && sz[3].w === 320 && sz[3].h === 200;
    report('docx imageSize 支持 GIF/BMP/WebP 不拉伸', sizeOk, JSON.stringify(sz));
  } catch (e) { report('本轮解析/文档修复', false, String(e && e.message || e)); }

  const th = await run(`(function(){
      var T = window.__gbTest, ok = true;
      ['4','5','6','7','8'].forEach(function (code) {
        var fl = T.chFloor(code);
        if (T.below30(code, fl)) ok = false;
        if (!T.below30(code, Math.max(0, fl - 0.01))) ok = false;
      });
      return { ok: ok, ev: [T.evHasInput({}), T.evHasInput({ a: '' }), T.evHasInput({ a: 0 }), T.evHasInput({ a: ['x'] })].join(',') };
    })()`);
  report('30% 门槛带浮点容差且空/0 输入判定正确', th && th.ok === true && th.ev === 'false,false,true,true', JSON.stringify(th));

  try {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const mainOk = !srcHas(mainSrc, "persist:gbw") && srcHas(mainSrc, "w.__closeWatch = setTimeout") &&
      srcHas(mainSrc, "randomBytes(4).toString('hex') + '.tmp'") && srcRe(mainSrc, /writeExtractCache[\s\S]{0,400}randomBytes/);
    const preOk = srcHas(preSrc, "function sub(channel, fn)") && srcHas(preSrc, "function subBuffered(channel, fn)") &&
      (srcMatch(preSrc, /=> (?:sub|subBuffered)\(/g) || []).length >= 5 && !srcHas(preSrc, "onReadDocs");
    report('主进程窗口分区/关闭兜底/临时文件随机名', mainOk, mainOk ? '' : 'main.js');
    report('preload 事件订阅返回退订函数', preOk, preOk ? '' : 'preload.js');
  } catch (e) { report('主进程/预加载静态检查', false, String(e && e.message || e)); }

  /* 15. 低危清理：页眉备注自然排序、生产调试钩子/本机路径/死引用、构建与发布清理 */
  try {
    const ext = require('../../desktop/extract.js');
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const z = new JSZip();
    const W = t => '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>' + t + '</w:t></w:r></w:p></w:hdr>';
    z.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>正文</w:t></w:r></w:p></w:body></w:document>');
    z.file('word/header1.xml', W('H1')); z.file('word/header2.xml', W('H2')); z.file('word/header10.xml', W('H10'));
    const f1 = path.join(os.tmpdir(), 'gb-regress-nat.docx'); fs.writeFileSync(f1, await z.generateAsync({ type: 'nodebuffer' }));
    const t1n = await ext.readDocxText(f1); try { fs.unlinkSync(f1); } catch (e) { }
    const pz = new JSZip();
    const P = t => '<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>' + t + '</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>';
    pz.file('ppt/slides/slide1.xml', P('S1')); pz.file('ppt/slides/slide2.xml', P('S2'));
    pz.file('ppt/notesSlides/notesSlide1.xml', P('N1')); pz.file('ppt/notesSlides/notesSlide2.xml', P('N2')); pz.file('ppt/notesSlides/notesSlide10.xml', P('N10'));
    const f2 = path.join(os.tmpdir(), 'gb-regress-nat.pptx'); fs.writeFileSync(f2, await pz.generateAsync({ type: 'nodebuffer' }));
    const t2n = (await ext.extractText(f2)).text; try { fs.unlinkSync(f2); } catch (e) { }
    const docxOrder = t1n.indexOf('H2') >= 0 && t1n.indexOf('H10') >= 0 && t1n.indexOf('H2') < t1n.indexOf('H10');
    const pptxOrder = t2n.indexOf('N2') >= 0 && t2n.indexOf('N10') >= 0 && t2n.indexOf('N2') < t2n.indexOf('N10');
    report('DOCX 页眉/PPTX 备注按数字自然排序（2 在 10 前）', docxOrder && pptxOrder, JSON.stringify(t2n.slice(-80)));
  } catch (e) { report('DOCX/PPTX 页眉备注自然排序', false, String(e && e.message || e)); }

  try {
    const appSrc = readAppSource();
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const preSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const buildSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const updSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const txSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'tx-crop.ps1'), 'utf8');
    const cleanOk = !srcHas(appSrc, "PDF_DEFAULT") && !srcRe(appSrc, /window\.__gbSet\b/) && !srcRe(appSrc, /window\.__impDebug\b/) &&
      !srcHas(appSrc, "getElementById('fileName')") && !srcRe(htmlSrc, /117\s*条/) && !srcHas(preSrc, "onReadDocs") && srcHas(appSrc, "GB_TEST_HOOKS");
    const buildOk = !srcHas(buildSrc, "24dc139") && srcHas(buildSrc, "findElectronCacheDir") && srcHas(buildSrc, "pdf-lines|pdf-ocr|pdf-pages|tx-crop");
    const updOk = srcRe(updSrc, /finally\s*\{[\s\S]{0,300}unlinkSync\(zip\)/) && srcRe(updSrc, /keepZip\s*=\s*true/);
    const txOk = srcRe(txSrc, /\$jobList\s*=\s*@\(\$raw\)/) && srcHas(txSrc, "@($j.pages)");
    report('清理本机路径/调试钩子/117 条/重复 onReadDocs/#fileName', cleanOk,
      JSON.stringify({ pdf: srcHas(appSrc, "PDF_DEFAULT"), gbSet: srcHas(appSrc, "__gbSet"), impDbg: srcHas(appSrc, "__impDebug"), fn: srcHas(appSrc, "getElementById('fileName')"), n117: srcRe(htmlSrc, /117\s*条/), onReadDocs: srcHas(preSrc, "onReadDocs") }));
    report('build.js 动态查找 Electron 缓存并忽略未用 ps1；update.js 发布后清理临时包；tx-crop 单任务数组化', buildOk && updOk && txOk,
      JSON.stringify({ buildOk, updOk, txOk }));
  } catch (e) { report('低危清理静态检查', false, String(e && e.message || e)); }

  /* 16. 性能/内存优化：DWG worker + GBK DXF、减少重复读盘/zip 加载、前端局部刷新与 CSS 收敛 */
  try {
    const ext = require('../../desktop/extract.js');
    const dwg = require('../../desktop/dwg.js');
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const extSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const appSrc = readAppSource();
    const cssSrc = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const gbk = Buffer.concat([Buffer.from('1\n', 'ascii'), Buffer.from([0xBD, 0xA8, 0xD6, 0xFE]), Buffer.from('\n', 'ascii')]);
    const dxfOk = dwg.dxfBytesToUtf8(gbk).toString('utf8') === '1\n建筑\n';
    const workerOk = fs.existsSync(path.join(ROOT, 'desktop', 'dwg-worker.js')) &&
      srcHas(extSrc, "readDwgInWorker(file, oo.cancelCheck)") && srcHas(extSrc, "new Worker(");
    report('DWG 走 worker_threads 且 GBK DXF 转 UTF-8', dxfOk && workerOk, JSON.stringify({ dxfOk, workerOk }));

    const extOk = srcHas(extSrc, "function readHead(file, n)") &&
      srcHas(extSrc, "const buf = readHead(file, 4)") &&
      srcHas(extSrc, "async function loadZipFile(file, preZip)") &&
      srcHas(extSrc, "const buf = await fs.promises.readFile(file)") &&
      srcHas(extSrc, "decodeTextBuffer(await fs.promises.readFile(file))") &&
      !srcHas(extSrc, "loadZipSafe(fs.readFileSync(file)") &&
      !srcHas(extSrc, "decodeTextBuffer(fs.readFileSync(file))") &&
      srcHas(extSrc, "let preZip = null;") && srcHas(extSrc, "readDocxText(file, preZip)") &&
      srcHas(extSrc, "readXlsxText(file, oo, preZip)") && srcHas(extSrc, "readPptxText(file, preZip)");
    const hitBlock = (srcMatch(mainSrc, /if \(hit\) \{[\s\S]{0,260}?\n    \}/) || [''])[0];
    const cacheOk = !!hitBlock && srcHas(hitBlock, "return Object.assign({}, hit") && !srcHas(hitBlock, "shrinkDataUrl");
    report('大文件魔数只读文件头、docImages 复用 JSZip、缓存命中不重复压缩', extOk && cacheOk, JSON.stringify({ extOk, cacheOk }));

    /* docImages 开启时仍能正确抽文字和内嵌图片（共用同一个 zip 实例） */
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const zx = new JSZip();
    zx.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>正文测试</w:t></w:r></w:p></w:body></w:document>');
    zx.file('word/media/image1.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC', 'base64'));
    const fimg = path.join(os.tmpdir(), 'gb-regress-img.docx');
    fs.writeFileSync(fimg, await zx.generateAsync({ type: 'nodebuffer' }));
    const rimg = await ext.extractText(fimg, { docImages: true });
    try { fs.unlinkSync(fimg); } catch (e) { }
    report('docImages 共用 zip 时正文与内嵌图片都正常', /正文测试/.test(rimg.text) && rimg.images.length === 1, JSON.stringify({ text: rimg.text.slice(0, 40), n: rimg.images.length }));

    /* 假 DXF 让 worker 走完错误返回路径，确认不会挂起主进程 */
    const fbad = path.join(os.tmpdir(), 'gb-regress-bad.dxf');
    fs.writeFileSync(fbad, '0\nEOF\n');
    let workerErr = '';
    try { await ext.extractText(fbad); } catch (e) { workerErr = String(e && e.message || e); }
    try { fs.unlinkSync(fbad); } catch (e) { }
    report('DWG worker 错误能回传且不会挂起', /DWG|DXF|可读文字|解析线程/.test(workerErr), workerErr.slice(0, 120));

    const perfUiOk = !srcHas(appSrc, "var val = clauseScore(c.id)") && srcHas(appSrc, "qWarnFromState(RS)") &&
      srcHas(appSrc, "esc(rowSelTitle(c, RS))") &&
      srcHas(appSrc, "box.innerHTML = mfListRowsHTML(key)") &&
      srcHas(appSrc, "只刷新这一格三态和章节/顶部合计") && srcRe(appSrc, /requestAnimationFrame\(function \(\) \{[\s\S]{0,200}stickyRaf = 0/);
    const cssRuleHas = function (sel) {
      const re = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{[^}]*\\}', 'g');
      return (cssSrc.match(re) || []).some(function (b) { return /backdrop-filter:none/.test(b); });
    };
    const cssOk = !srcRe(cssSrc, /background-attachment\s*:\s*fixed/) && cssRuleHas('.topbar') && cssRuleHas('.nav') && cssRuleHas('.clause-top');
    report('前端单条复用计分、控制项/单位行局部刷新、吸顶 rAF、CSS 去固定背景与毛玻璃',
      perfUiOk && cssOk, JSON.stringify({ perfUiOk, cssOk }));

    /* 实测：首页加/删单位行、章节页切换控制项都不整页重绘 */
    await run(`location.hash = '#/'; true`);
    await new Promise(r => setTimeout(r, 250));
    const mfUi = await run(`(function(){
      var hero = document.querySelector('#view .hero');
      var list = document.querySelector('.mf-list[data-mf="builder"]');
      if (!hero || !list) return { err: 'no home dom' };
      var n0 = list.querySelectorAll('input').length;
      var add = list.querySelector('[data-mf-add]');
      if (add) add.click();
      var list2 = document.querySelector('.mf-list[data-mf="builder"]');
      var n1 = list2 ? list2.querySelectorAll('input').length : -1;
      var kept = document.querySelector('#view .hero') === hero;
      var dels = list2 ? list2.querySelectorAll('[data-mf-del]') : [];
      if (dels.length) dels[dels.length - 1].click();
      var list3 = document.querySelector('.mf-list[data-mf="builder"]');
      var n2 = list3 ? list3.querySelectorAll('input').length : -2;
      return { n0: n0, n1: n1, n2: n2, kept: kept };
    })()`);
    report('首页增删单位行只局部更新列表', mfUi && mfUi.kept === true && mfUi.n1 === mfUi.n0 + 1 && mfUi.n2 === mfUi.n0, JSON.stringify(mfUi));

    await run(`location.hash = '#/c/4'; true`);
    await new Promise(r => setTimeout(r, 250));
    const ctlUi = await run(`(function(){
      var tbl = document.querySelector('.sub-tbl');
      var segN = tbl && tbl.querySelector('.seg[data-ctl] .seg-i[data-v="n"]');
      if (!tbl || !segN) return { err: 'no chapter dom' };
      var id = segN.parentNode.getAttribute('data-ctl');
      segN.click();
      var kept = document.querySelector('.sub-tbl') === tbl;
      var on = segN.parentNode.querySelector('.seg-i[data-v="n"]').classList.contains('on-n');
      var meta = (document.querySelector('.ch-head .meta') || {}).textContent || '';
      var segY = document.querySelector('.sub-tbl .seg[data-ctl="' + id + '"] .seg-i[data-v="y"]');
      if (segY) segY.click();
      return { kept: kept, on: on, metaOk: /控制项/.test(meta) };
    })()`);
    report('章节页切换控制项只刷新该双选与合计', ctlUi && ctlUi.kept === true && ctlUi.on === true && ctlUi.metaOk === true, JSON.stringify(ctlUi));
  } catch (e) { report('性能/内存优化回归', false, String(e && e.message || e)); }

  /* 17. 安全与健壮性：sandbox/CSP、Token/Key 安全存储、主进程注入 Key、更新请求超时与流式上传/哈希、OCR 尺寸上限 */
  try {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preloadSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const appHtml = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const appSrc = readAppSource();
    const updSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const ocrSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'ocr.ps1'), 'utf8');

    const sandboxOk = srcRe(mainSrc, /sandbox:\s*true/) && srcRe(mainSrc, /contextIsolation:\s*true/) && srcRe(mainSrc, /nodeIntegration:\s*false/);
    const cspOk = srcHas(appHtml, "Content-Security-Policy") && srcHas(appHtml, "default-src 'none'") &&
      srcHas(appHtml, "script-src 'self'") && srcHas(appHtml, "connect-src 'none'") &&
      srcHas(appHtml, "object-src 'none'") && srcHas(appHtml, "base-uri 'none'") && !srcHas(appHtml, "unsafe-eval");
    report('窗口启用 sandbox 且页面 CSP 收紧为 default-src none/connect-src none', sandboxOk && cspOk, JSON.stringify({ sandboxOk, cspOk }));

    const secretOk = srcHas(mainSrc, "function writeEncryptedSecret") && srcHas(mainSrc, "function readEncryptedSecret") &&
      srcHas(mainSrc, "UPDATE_TOKEN_FILE") && srcHas(mainSrc, "loadUpdateCfg()") && srcHas(mainSrc, "saveUpdateCfg(") &&
      srcHas(mainSrc, "secret-has") && !srcHas(mainSrc, "'secret-load'") && !srcHas(preloadSrc, "loadSecret") &&
      srcHas(mainSrc, "readEncryptedSecret(aiSecretPath())") && srcHas(mainSrc, "headers.Authorization = 'Bearer ' + apiKey") &&
      srcHas(mainSrc, "cleanAiCfg");
    const rendererSecretOk = srcHas(appSrc, "hasSecret") && !srcHas(appSrc, "loadSecret") &&
      srcHas(appSrc, "delete out.key") && srcHas(appSrc, "delete clean.key") &&
      srcHas(appSrc, "已保存的 Key 不回显");
    report('更新 Token/API Key 用 safeStorage 加密，Key 不回传渲染层并由主进程注入请求头',
      secretOk && rendererSecretOk, JSON.stringify({ secretOk, rendererSecretOk }));

    /* API Key 地址绑定提示：secret-has 比较 origin；改 base 留空 Key 时界面提示重新输入，不冒充已可用 */
    const SP = require('../../desktop/secret-policy.js');
    const spNo = SP.judgeSecretOrigin(false, '', '', false);
    const spSame = SP.judgeSecretOrigin(true, 'https://api.a.example/v1', 'https://api.a.example/v1', false);
    const spDiff = SP.judgeSecretOrigin(true, 'https://api.a.example/v1', 'https://api.b.example/v1', false);
    const spLegacy = SP.judgeSecretOrigin(true, '', 'https://api.b.example/v1', false);
    const spNoBase = SP.judgeSecretOrigin(true, 'https://api.a.example/v1', '', false);
    const spBadBase = SP.judgeSecretOrigin(true, 'https://api.a.example/v1', '', true);
    const spPolicyOk = spNo.has === false && spSame.has === true && spSame.match === true &&
      spDiff.has === true && spDiff.match === false && /重新输入 Key/.test(spDiff.reason || '') &&
      spLegacy.match === true && spNoBase.match === true &&
      spBadBase.match === false && /API 地址不合法/.test(spBadBase.reason || '');
    const spWireOk =
      srcHas(mainSrc, 'const SECRET_POLICY = require(\'./secret-policy.js\');') &&
      srcHas(mainSrc, "ipcMain.handle('secret-has', async (e, baseArg)") &&
      srcHas(mainSrc, 'parseAiTarget(rawBase).endpointId') &&
      srcHas(mainSrc, 'SECRET_POLICY.judgeSecretOrigin') &&
      srcHas(mainSrc, 'has: st.has, match: st.match, reason: st.reason') &&
      srcHas(preloadSrc, "hasSecret: (base) => ipcRenderer.invoke('secret-has', base)") &&
      srcHas(appSrc, 'function aiRefreshSecretHint') &&
      srcHas(appSrc, "r.has && r.match === false") &&
      srcHas(appSrc, "aiSetSecretHint('已保存的 Key 绑定原接口地址") &&
      srcHas(appSrc, 'id="aiSecretWarn"') &&
      srcHas(fs.readFileSync(path.join(ROOT, 'app', 'events.js'), 'utf8'), 'API 地址已变更，请重新输入 Key 并保存') &&
      srcHas(fs.readFileSync(path.join(ROOT, 'app', 'events.js'), 'utf8'), '__app.aiRefreshSecretHint');
    report('API Key 地址变更提示：secret-has 校验保存 origin，改 API 地址后界面与保存提示要求重新输入 Key',
      spPolicyOk && spWireOk, JSON.stringify({ spPolicyOk, spWireOk, spNo, spSame, spDiff, spLegacy, spNoBase, spBadBase }));

    const updExports = require('../../desktop/update.js');
    const fetchCalls = (srcMatch(updSrc, /\bfetch\(/g) || []).length;
    const updStaticOk = srcHas(updSrc, "new AbortController()") && srcHas(updSrc, "fetchTextWithTimeout") &&
      srcHas(updSrc, "DOWNLOAD_IDLE_TIMEOUT") && srcRe(updSrc, /duplex:\s*'half'/) &&
      !srcHas(updSrc, "fs.readFileSync(zip)") && !srcHas(updSrc, "fs.readFileSync(sidecar)") &&
      srcHas(updSrc, "fs.createReadStream(file)") && fetchCalls === 2;
    /* 所有 fetch 必须带 signal：fetchTextWithTimeout 和 downloadUpdate 各有一处原始 fetch */
    const rawFetchSignals = (srcMatch(updSrc, /fetch\([^;]{0,220}signal:\s*ac\.signal/g) || []).length;
    const updStreamOk = updStaticOk && rawFetchSignals === 2;

    const tmpUpd = path.join(os.tmpdir(), 'gb-regress-upd-' + Date.now());
    fs.mkdirSync(tmpUpd, { recursive: true });
    const fhash = path.join(tmpUpd, 'blob.bin');
    const blobBuf = Buffer.alloc(300000, 7);
    fs.writeFileSync(fhash, blobBuf);
    const digest = await updExports.sha256File(fhash);
    const digestOk = digest === crypto.createHash('sha256').update(blobBuf).digest('hex');
    const part = updExports.multipartFileStream(fhash, 'file', '测试包.zip');
    const chunks = [];
    for await (const c of part.body) chunks.push(c);
    const all = Buffer.concat(chunks);
    const mpText = all.toString('utf8');
    const mpOk = all.length === part.length && mpText.indexOf('filename*=UTF-8\'\'') >= 0 && all.indexOf(blobBuf) >= 0;
    /* 校验 checkUpdate 的 JSON 请求确实带 AbortSignal；测试用临时生成的 Ed25519 密钥，不依赖生产私钥 */
    const origFetch = global.fetch;
    const dnsMod = require('dns');
    const origLookup = dnsMod.promises.lookup;
    dnsMod.promises.lookup = async function (host) {
      const h = String(host || '').toLowerCase();
      if (h === 'example.com') return [{ address: '93.184.216.34', family: 4 }];
      if (h.indexOf('nip.io') >= 0 || h.indexOf('localhost.me') >= 0) return [{ address: '127.0.0.1', family: 4 }];
      return [{ address: '93.184.216.34', family: 4 }];
    };
    const testKp = crypto.generateKeyPairSync('ed25519');
    const signKeyPem = testKp.privateKey.export({ type: 'pkcs8', format: 'pem' });
    const testPubKey = testKp.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    let sawSignal = false;
    global.fetch = async function (url, init) {
      sawSignal = !!(init && init.signal && typeof init.signal.aborted === 'boolean');
      const manifest = { version: '9.9.9', assetName: 'a.zip', url: 'https://example.com/a.zip', size: 123, sha256: 'a'.repeat(64) };
      manifest.sig = updExports.signUpdateMeta({ version: manifest.version, assetName: manifest.assetName, size: manifest.size, sha256: manifest.sha256 }, signKeyPem);
      return { ok: true, status: 200, text: async () => JSON.stringify(manifest) };
    };
    let manifestOk = false;
    let httpRejected = false, unsignedRejected = false, tamperRejected = false;
    let dnsRejected = false, sizeRejected = false;
    try {
      const inf = await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://example.com/version.json' }, '1.0.0', { publicKey: testPubKey });
      manifestOk = !!(inf && inf.hasUpdate && inf.version === '9.9.9' && inf.sig);
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'http://example.com/version.json' }, '1.0.0', { publicKey: testPubKey }); }
      catch (eHttp) { httpRejected = /https/i.test(String(eHttp && eHttp.message || eHttp)); }
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://127.0.0.1.nip.io/version.json' }, '1.0.0', { publicKey: testPubKey }); }
      catch (eDns) { dnsRejected = /内网|本机|拒绝/.test(String(eDns && eDns.message || eDns)); }
      try { await updExports.fetchTextWithTimeout('https://example.com/huge.json', { maxTextBytes: 16 }, 5000); }
      catch (eSize) { sizeRejected = /响应内容过大/.test(String(eSize && eSize.message || eSize)); }
      global.fetch = async function (url, init) {
        const manifest = { version: '9.9.9', assetName: 'a.zip', url: 'https://example.com/a.zip', size: 123, sha256: 'a'.repeat(64) };
        return { ok: true, status: 200, text: async () => JSON.stringify(manifest) };
      };
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://example.com/version.json' }, '1.0.0', { publicKey: testPubKey }); }
      catch (eUnsig) { unsignedRejected = /数字签名/.test(String(eUnsig && eUnsig.message || eUnsig)); }
      global.fetch = async function (url, init) {
        const manifest = { version: '9.9.9', assetName: 'a.zip', url: 'https://example.com/a.zip', size: 123, sha256: 'b'.repeat(64) };
        manifest.sig = updExports.signUpdateMeta({ version: '9.9.9', assetName: 'a.zip', size: 123, sha256: 'a'.repeat(64) }, signKeyPem);
        return { ok: true, status: 200, text: async () => JSON.stringify(manifest) };
      };
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://example.com/version.json' }, '1.0.0', { publicKey: testPubKey }); }
      catch (eTamper) { tamperRejected = /签名校验失败/.test(String(eTamper && eTamper.message || eTamper)); }
    } finally { global.fetch = origFetch; dnsMod.promises.lookup = origLookup; }
    try { fs.rmSync(tmpUpd, { recursive: true, force: true }); } catch (e) { }
    report('update.js 所有 fetch 带超时信号、sha256 流式校验、上传流式 multipart 不整包读内存',
      updStreamOk && digestOk && mpOk && sawSignal && manifestOk && httpRejected && unsignedRejected && tamperRejected && dnsRejected && sizeRejected,
      JSON.stringify({ updStreamOk, rawFetchSignals, digestOk, mpOk, sawSignal, manifestOk, httpRejected, unsignedRejected, tamperRejected, dnsRejected, sizeRejected }));
    report('更新链路强制 HTTPS、清单/安装包 Ed25519 验签、Gitee 令牌不拼在 URL 查询串',
      httpRejected && unsignedRejected && tamperRejected && !srcHas(updSrc, "access_token") && srcHas(updSrc, "isGiteeHost(url)"),
      JSON.stringify({ httpRejected, unsignedRejected, tamperRejected, noQueryToken: !srcHas(updSrc, "access_token") }));
    report('更新请求每次解析 DNS 并拒绝解析到本机/内网，响应体有大小上限',
      dnsRejected && sizeRejected && srcHas(updSrc, "assertPublicUpdateUrl") && srcHas(updSrc, "readResponseTextLimited"),
      JSON.stringify({ dnsRejected, sizeRejected }));
    const prodKeyInRoot = fs.existsSync(path.join(ROOT, 'update-signing-key.pem'));
    report('更新测试不再读取生产私钥，生产私钥不放在项目根目录',
      !prodKeyInRoot && !srcRe(updSrc, /path\.join\(__dirname,\s*'\.\.',\s*'update-signing-key\.pem'\)/) && srcHas(updSrc, "defaultSigningKeyPath"),
      JSON.stringify({ prodKeyInRoot }));

    const ocrOk = srcHas(ocrSrc, "PixelWidth") && srcHas(ocrSrc, "PixelHeight") && srcHas(ocrSrc, "MaxImageDimension") &&
      srcHas(ocrSrc, "maxPixels") && srcHas(ocrSrc, "图片尺寸过大");
    report('ocr.ps1 先校验图片尺寸/像素上限再创建 SoftwareBitmap', ocrOk);

    /* 更新包选择：多个附件时必须挑安装包，不能退回第一个（否则会拿到 .sha256） */
    const assets = [
      { name: '绿色建筑自评估报告-1.0.0-win32-x64.zip.sha256', browser_download_url: 'https://e/a.sha256' },
      { name: '绿色建筑自评估报告-1.0.0-win32-x64.zip', browser_download_url: 'https://e/a.zip' }
    ];
    const picked = updExports._pickAsset(assets, 'win32-x64.*\\.zip$');
    const onlySide = updExports._pickAsset([{ name: 'a.zip.sha256', browser_download_url: 'https://e/a.sha256' }], 'nope\\.zip$');
    const pickOk = !!picked && /\.zip$/i.test(picked.name) && onlySide === null;
    report('更新附件选择只接受安装包，.sha256 不会被当成安装包下载', pickOk, JSON.stringify({ pick: picked && picked.name, onlySide }));

    /* 发布失败回滚 package.json：build.js 退出码非 0 时版本号要还原 */
    const tmpPub = path.join(os.tmpdir(), 'gb-regress-pub-' + Date.now());
    fs.mkdirSync(tmpPub, { recursive: true });
    fs.writeFileSync(path.join(tmpPub, 'package.json'), JSON.stringify({ name: 'gb', version: '1.0.0' }, null, 2), 'utf8');
    fs.writeFileSync(path.join(tmpPub, 'build.js'), 'process.exit(3);\n', 'utf8');
    let pubErr = '';
    try {
      await updExports.publishUpdate({ mode: 'url' }, { version: '2.0.0', desktopDir: tmpPub, notes: '' }, null);
    } catch (e) { pubErr = String((e && e.message) || e); }
    const restored = JSON.parse(fs.readFileSync(path.join(tmpPub, 'package.json'), 'utf8')).version;
    try { fs.rmSync(tmpPub, { recursive: true, force: true }); } catch (e) { }
    report('发布失败时 package.json 版本号回滚，不留半成品版本',
      !!pubErr && restored === '1.0.0', JSON.stringify({ pubErr: pubErr.slice(0, 60), restored }));

    /* 取消识别：PowerShell 子进程要被立刻杀掉，不能等 timeout */
    const exMod = require('../../desktop/extract.js');
    let cancelFlag = false;
    const t0 = Date.now();
    setTimeout(function () { cancelFlag = true; }, 300);
    let cancelMsg = '';
    try {
      await exMod._runPs(['-NoProfile', '-Command', 'Start-Sleep -Seconds 20'],
        { timeout: 60000, windowsHide: true }, function () { return cancelFlag; });
    } catch (e) { cancelMsg = String((e && e.message) || e); }
    const cancelMs = Date.now() - t0;
    report('取消识别能立刻中止 PowerShell 子进程，不再等满 timeout',
      cancelMsg === '已取消' && cancelMs < 6000, JSON.stringify({ cancelMsg, cancelMs }));

    /* 静态约束：COM 队列已合并、四类子进程都走可取消通道、ps1 编码设置不再裸奔 */
    const extNow = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const queueOk = !srcRe(extNow, /_docQueue|_officeQueue\b/) && srcHas(extNow, "let _comQueue") &&
      (srcMatch(extNow, /convertOfficeToOoxml\(file, 'Writer', cancelCheck\)/g) || []).length >= 2;
    const psGuard = ['ocr.ps1', 'pdf2png.ps1', 'pdf-lines.ps1', 'pdf-ocr.ps1', 'pdf-pages.ps1', 'tx-crop.ps1', 'lib/office2ooxml.ps1', 'lib/read-docx-pages.ps1']
      .every(function (f) {
        const t = fs.readFileSync(path.join(ROOT, 'desktop', f), 'utf8');
        return srcHas(t, "try { [Console]::OutputEncoding") && !srcRe(t, /(^|\n)\[Console\]::OutputEncoding/);
      });
    const psPdf = fs.readFileSync(path.join(ROOT, 'desktop', 'pdf2png.ps1'), 'utf8');
    const psOcr = fs.readFileSync(path.join(ROOT, 'desktop', 'ocr.ps1'), 'utf8');
    const psDoc = fs.readFileSync(path.join(ROOT, 'desktop', 'lib', 'doc2docx.ps1'), 'utf8');
    const psOk = psGuard && srcHas(psPdf, "__PFAIL__") && srcHas(psOcr, "AvailableRecognizerLanguages") &&
      srcHas(psDoc, "NoUnblock") && srcHas(psPdf, "CreateDirectory");
    report('COM 队列合并、PS 脚本逐页容错/中文 OCR/不碰用户原文件', queueOk && psOk,
      JSON.stringify({ queueOk, psGuard, psOk }));
  } catch (e) { report('安全与健壮性回归', false, String(e && e.message || e)); }

  /* 18. 工程化与测试盲区：BESI/Becs 解析、7.1.1/7.2.4/7.2.8 本地规则、AI 失败回退、
        多文件去重顺延、导出往返、7.2.15 混合结构 */
  try {
    const parsers = await run(`(function(){
        var T = window.__gbTest;
        var becs = T.becsParse([
          '建筑节能设计报告书',
          '综合权衡计算条件',
          '体形系数\\t0.32\\t0.35',
          '屋顶传热系数\\t0.45\\t0.50',
          '外墙（包括非透明幕墙）传热系数K\\t0.60\\t0.80',
          '南向\\t0.40\\t2.2\\t0.45\\t≤0.25\\t2.8\\t0.50\\t0.25<窗墙比≤0.35\\t2.5\\t0.45\\t>0.35\\t2.0\\t0.35',
          '耗冷量\\t100\\t120'
        ].join('\\n'));
        var besi = T.besiParse([
          '围护结构热工性能对比',
          '供暖供冷综合能耗降低幅度 10.5%',
          '体形系数 0.32 0.35',
          '屋顶传热系数 0.45 0.50',
          '外墙传热系数 0.60 0.80',
          '南向 0.40 2.2 0.45',
          '北向 0.38 2.0 0.40 0.42 2.4 0.45'
        ].join('\\n'));
        return { becs: becs, besi: besi };
      })()`);
    report('Becs 综合权衡解析', !!(parsers && parsers.becs && parsers.becs.p[1] && parsers.becs.p[1].a === 0.32 &&
      parsers.becs.p[7] && parsers.becs.p[7].b === 0.5 && parsers.becs.p[8] && parsers.becs.p[8].a === 0.6 &&
      parsers.becs.win['南'] && parsers.becs.win['南'].w === 0.4 && parsers.becs.win['南'].k === 2.2 &&
      parsers.becs.win['南'].sc === 0.45 && parsers.becs.win['南'].k2 === 2.0 &&
      parsers.becs.win['南'].sc2 === 0.35 && parsers.becs.rate === 16.7),
      JSON.stringify(parsers && parsers.becs));
    report('BESI 围护结构对比解析（最不利窗向、双列与节能率）',
      !!(parsers && parsers.besi && parsers.besi.p[7] && parsers.besi.p[7].b === 0.5 &&
        parsers.besi.win['南'] && parsers.besi.win['南'].k === 2.2 &&
        parsers.besi.win['北'] && parsers.besi.win['北'].w === 0.38 && parsers.besi.win['北'].k === 2.0 &&
        parsers.besi.win['北'].sc === 0.4 && parsers.besi.win['北'].w2 === 0.42 &&
        parsers.besi.win['北'].k2 === 2.4 && parsers.besi.win['北'].sc2 === 0.45 && parsers.besi.rate === 10.5),
      JSON.stringify(parsers && parsers.besi));

    const rules = await run(`(function(){
        var T = window.__gbTest, r = {};
        var st724 = window.__gbSt('7.2.4');
        st724.ev = {}; st724.s = []; st724.q = ''; st724.ql = '';
        var genTxt = [
          '夏热冬冷',
          '体形系数 0.30',
          '东向窗墙比 0.40',
          '北向外窗遮阳系数SC 0.55',
          '地面热阻R 1.20',
          '屋面传热系数K 0.40',
          '参照建筑',
          '体形系数 0.35',
          '东向窗墙比 0.35',
          '北向外窗遮阳系数SC 0.60',
          '地面热阻R 1.00',
          '屋面传热系数K 0.50'
        ].join('\\n');
        var g724 = T.rules724(genTxt, { replace: true, col: 5 });
        r.g724 = {
          shape: g724.set.t1_1_9_1, ww: g724.set.t1_2_9_1, north: g724.set.t1_17_9_1,
          roof: g724.set.t1_7_9_1, ground: g724.set.t1_20_9_1, groundVal: g724.set.t1_20_5_1,
          score: (st724.s || [])[0], hot: !!(g724.res && g724.res.hotClim)
        };
        st724.ev = {}; st724.s = []; st724.q = ''; st724.ql = '';
        var hotTxt = [
          '夏热冬暖',
          '屋面传热系数K 0.35',
          '外墙传热系数K 0.50',
          '东向外窗遮阳系数SC 0.30',
          '北向外窗遮阳系数SC 0.35',
          '北向外窗传热系数K 2.2',
          '参照建筑',
          '屋面传热系数K 0.40',
          '外墙传热系数K 0.60',
          '东向外窗遮阳系数SC 0.40',
          '北向外窗遮阳系数SC 0.40',
          '北向外窗传热系数K 2.4'
        ].join('\\n');
        var h724 = T.rules724(hotTxt, { replace: true, col: 5 });
        r.h724 = {
          kRoof: h724.set.t1_7_9_1, kWall: h724.set.t1_8_9_1, shgcE: h724.set.t1_14_9_1,
          shgcN: h724.set.t1_17_9_1, kWinN: h724.set.t1_13_9_1,
          score: (st724.s || [])[0], hot: !!(h724.res && h724.res.hotClim)
        };
        st724.ev = {}; st724.s = []; st724.q = ''; st724.ql = '';
        var hotFailTxt = hotTxt.replace('屋面传热系数K 0.35', '屋面传热系数K 0.45');
        var hf724 = T.rules724(hotFailTxt, { replace: true, col: 5 });
        r.hf724 = { score: (st724.s || [])[0], kFails: (hf724.res && hf724.res.hotKFails || []).join(';') };

        var set711 = {};
        var s2 = {
          t1_1_5_1: '0.30', t1_1_8_1: '0.35',
          t1_7_5_1: '0.40', t1_7_8_1: '0.50',
          t1_8_5_1: '0.60', t1_8_8_1: '0.80',
          t1_20_5_1: '1.20', t1_20_8_1: '1.00',
          t1_21_5_1: '0.90', t1_21_8_1: '1.00'
        };
        var r711 = T.rules711('夏热冬暖\\n执行标准 GB 55015-2021\\n朝向：南向', set711, s2, 5);
        r.c711 = {
          v1: set711.t4_1_5_1, ref1: set711.t4_1_8_1, ok1: set711.t4_1_9_1,
          v7: set711.t4_7_5_1, ok7: set711.t4_7_9_1,
          r19: set711.t4_19_5_1, r19ref: set711.t4_19_8_1, ok19: set711.t4_19_9_1,
          r20: set711.t4_20_5_1, ok20: set711.t4_20_9_1,
          clim: set711.m1_0, shape: set711.m1_1, std: set711.m2_0, dir: set711.m2_1,
          fails: (r711.fails || []).join(';')
        };

        var r728 = T.rules728([
          '建筑能耗降低幅度 12%',
          '实际 约束值',
          '供暖空调系统能耗 33 38',
          '照明系统能耗 9 12',
          '单位面积全年总能耗 72 80'
        ].join('\\n'));
        r.c728 = {
          a: r728.set.t2_0_2_1, b: r728.set.t2_0_3_1,
          a1: r728.set.t2_1_2_1, b1: r728.set.t2_1_3_1,
          a2: r728.set.t2_2_2_1, b2: r728.set.t2_2_3_1,
          rate: r728.set.t2_3_3_1, m: r728.set.m1_0
        };
        var r728b = T.rules728([
          '实际 约束值',
          '单位面积全年总能耗 72 80'
        ].join('\\n'));
        r.c728b = { rate: r728b.set.t2_3_3_1, m: r728b.set.m1_0 };
        return r;
      })()`);
    report('7.2.4 通用分支：几何/北向 SHGC 填「/」，热阻反向计算且得分按最低提高比例',
      !!(rules && rules.g724 && rules.g724.shape === '/' && rules.g724.ww === '/' && rules.g724.north === '/' &&
        rules.g724.roof === '20' && rules.g724.ground === '20' && rules.g724.groundVal === '1.2' &&
        rules.g724.score === '10' && rules.g724.hot === false), JSON.stringify(rules && rules.g724));
    report('7.2.4 夏热冬暖专规：K 只判满足，仅 SHGC 计提高比例，北向不计',
      !!(rules && rules.h724 && rules.h724.kRoof === '/' && rules.h724.kWall === '/' &&
        rules.h724.kWinN === '/' && rules.h724.shgcE === '25' && rules.h724.shgcN === '/' &&
        rules.h724.score === '10' && rules.h724.hot === true), JSON.stringify(rules && rules.h724));
    report('7.2.4 夏热冬暖 K 超限时第 1 款判 0 分',
      !!(rules && rules.hf724 && rules.hf724.score === '0' && /屋面传热系数K/.test(rules.hf724.kFails)),
      JSON.stringify(rules && rules.hf724));
    report('7.1.1 行号错位、热阻方向、气候区/标准/朝向与不达标说明',
      !!(rules && rules.c711 && rules.c711.v1 === '0.30' && rules.c711.ref1 === '0.35' && rules.c711.ok1 === '√' &&
        rules.c711.v7 === '0.60' && rules.c711.ok7 === '√' &&
        rules.c711.r19 === '1.20' && rules.c711.r19ref === '1.00' && rules.c711.ok19 === '√' &&
        rules.c711.r20 === '0.90' && !rules.c711.ok20 &&
        rules.c711.clim === '夏热冬暖' && rules.c711.shape === '0.30' &&
        rules.c711.std === 'GB55015-2021' && rules.c711.dir === '南向' &&
        /地下室外墙热阻R/.test(rules.c711.fails)), JSON.stringify(rules && rules.c711));
    report('7.2.8 分项能耗/降低幅度与自动反算节能率',
      !!(rules && rules.c728 && rules.c728.a === '38' && rules.c728.b === '33' &&
        rules.c728.a1 === '12' && rules.c728.b1 === '9' &&
        rules.c728.a2 === '80' && rules.c728.b2 === '72' &&
        rules.c728.rate === '12' && rules.c728.m === '12' &&
        rules.c728b && rules.c728b.rate === '10' && rules.c728b.m === '10'),
      JSON.stringify(rules && { a: rules.c728, b: rules.c728b }));

    const aiFallback = await run(`(function(){
        var T = window.__gbTest, st = window.__gbSt('6.1.3');
        st.ev = {}; st.s = [];
        var txt = '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 10 个，采用地下停车库。';
        var f = { text: txt, name: 'x.txt' };
        var failHits = T.aiSupplementTouched(f, { kind: 'text' }, []);
        var afterFail = T.evGet('6.1.3', 't8_0_2_1');
        var partHits = T.aiSupplementTouched(f, { kind: 'text' }, ['6.1.3 1 项']);
        var part0 = String((partHits || [])[0] || '');
        var afterPart = T.evGet('6.1.3', 't8_0_2_1');
        return { failN: failHits.length, failEmpty: !afterFail,
                 partHas: part0.indexOf('6.1.3 ') === 0 && part0.slice(-1) === '项',
                 afterPart: afterPart, partN: partHits.length };
      })()`);
    report('AI 失败/无命中不跑全量本地，仅对模型已碰条文补空',
      !!(aiFallback && aiFallback.failN === 0 && aiFallback.failEmpty === true &&
        aiFallback.partHas === true && aiFallback.afterPart === '100'),
      JSON.stringify(aiFallback));

    const many = await run(`(async function(){
        var T = window.__gbTest, r = {};
        function fake(list) { return { readDocs: function () { return Promise.resolve({ files: list }); } }; }
        function f(t, n) { return { ok: true, text: t, name: n, path: '/tmp/' + n }; }
        var s711 = window.__gbSt('7.1.1'); s711.ev = {}; s711.s = []; s711.impc = {};
        var a711 = '夏热冬冷\\n执行标准 GB 55015-2021\\n朝向：南向\\n体形系数 0.30\\n外墙传热系数K 0.60\\n参照建筑\\n体形系数 0.35\\n外墙传热系数K 0.80';
        var b711 = '夏热冬冷\\n执行标准 GB 55015-2021\\n朝向：南向\\n体形系数 0.31\\n外墙传热系数K 0.61\\n参照建筑\\n体形系数 0.35\\n外墙传热系数K 0.80';
        await window.__gbDropMany('7.1.1', ['/a','/b','/c'], '',
          fake([f(a711,'a.txt'), f(a711,'a-dup.txt'), f(b711,'b.txt')]));
        r.m711 = { c5: T.evGet('7.1.1','t4_1_5_1'), c6: T.evGet('7.1.1','t4_1_6_1'), c7: T.evGet('7.1.1','t4_1_7_1') };

        var s724 = window.__gbSt('7.2.4'); s724.ev = {}; s724.s = []; s724.tb724 = []; s724.impL = {}; s724.ai724Load = {}; s724.g724 = 0;
        var l1 = '负荷降低幅度：10%', l2 = '负荷降低幅度：6%';
        await window.__gbDropMany('7.2.4', ['/l1','/l2','/l3'], 'load',
          fake([f(l1,'1栋.txt'), f(l1,'1栋-dup.txt'), f(l2,'2栋.txt')]));
        r.m724 = { tb: (s724.tb724 || []).join(','), main: T.evGet('7.2.4','t3_3_2_2'),
          g1: T.evGet('7.2.4','g724_g1_3_2_2') };

        var s728 = window.__gbSt('7.2.8'); s728.ev = {}; s728.s = []; s728.tb728 = []; s728.imp728 = {}; s728.g728 = 0;
        var e1 = '1栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 10.0 %';
        var e2 = '2栋供暖空调系统能耗 40 kWh/(m2•a)\\n能耗约束值 50\\n建筑能耗降低幅度 20.0 %';
        await window.__gbDropMany('7.2.8', ['/e1','/e2','/e3'], '',
          fake([f(e1,'e1.txt'), f(e1,'e1-dup.txt'), f(e2,'e2.txt')]));
        r.m728 = { tb: (s728.tb728 || []).join(','), rates: T.t728AllRates(s728), s0: (s728.s || [])[0] };
        return r;
      })()`);
    report('7.1.1 多文件重复跳过、后续文件顺延到下一列',
      !!(many && many.m711 && many.m711.c5 === '0.3' && many.m711.c6 === '0.31' &&
        many.m711.c7 !== '0.31'), JSON.stringify(many && many.m711));
    report('7.2.4 多文件负荷表重复跳过、后续文件顺延到下一张表',
      !!(many && many.m724 && many.m724.tb === 'main,g1' && many.m724.main === '10' && many.m724.g1 === '6'),
      JSON.stringify(many && many.m724));
    report('7.2.8 多文件能耗表重复跳过、后续文件顺延并取最低值计分',
      !!(many && many.m728 && many.m728.tb === 'main,g1' &&
        many.m728.rates && many.m728.rates.join(',') === '10,20' && many.m728.s0 === '8'),
      JSON.stringify(many && many.m728));

    const g715 = await run(`(function(){
        var T = window.__gbTest, st = window.__gbSt('7.2.15');
        var c = (window.GB_DATA.clauses || []).filter(function(x){ return x.id === '7.2.15'; })[0];
        var lens = [c.st.r.length].concat((c.st.more || []).map(function(x){ return x.r.length; }));
        var old = { ev: JSON.parse(JSON.stringify(st.ev || {})), s: (st.s || []).slice(), q: st.q, ql: st.ql };
        function reset() { st.ev = {}; st.s = []; st.q = ''; st.ql = 's'; }
        reset(); st.s = ['5','3','3','','3']; var sum = T.clauseRaw('7.2.15');
        reset(); st.s = ['','','','','','','8','6']; var mix = T.clauseRaw('7.2.15');
        reset(); st.s = ['5','3','3','','3','','8','6','9']; var total = T.clauseRaw('7.2.15');
        reset(); st.ev = { bt715_0: 1, bt715_1: 1 }; st.s = [];
        var fills = window.__gbFills().filter(function(x){ return x.scope === '7.2.15' && x.t === 'paraByText'; });
        st.ev = old.ev; st.s = old.s; st.q = old.q; st.ql = old.ql;
        return { lens: lens, sum: sum, mix: mix, total: total, fills: fills };
      })()`);
    let rt715Ok = false, rt715Detail = '';
    try {
      const JSZip = require('../../desktop/lib/jszip.min.js');
      const eng = require('../../desktop/docx-engine.js');
      const ext = require('../../desktop/extract.js');
      const P = (t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>';
      const z = new JSZip();
      z.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      z.file('word/_rels/document.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>');
      z.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        P('混凝土结构') + P('钢结构') + P('混合结构') + '</w:body></w:document>');
      const tpl = path.join(os.tmpdir(), 'gb-regress-715-tpl.docx');
      const outFile = path.join(os.tmpdir(), 'gb-regress-715-out.docx');
      fs.writeFileSync(tpl, await z.generateAsync({ type: 'nodebuffer' }));
      const out = await eng.fillTemplate(tpl, g715 && g715.fills || [], outFile);
      const back = await ext.readDocxText(outFile);
      rt715Ok = !!(out && out.skipped === 0 && srcHas(back, "√混凝土结构") && srcHas(back, "√钢结构") && srcHas(back, "□混合结构"));
      rt715Detail = JSON.stringify({ skipped: out && out.skipped, back: String(back).slice(0, 120) });
      try { fs.unlinkSync(tpl); } catch (e) { }
      try { fs.unlinkSync(outFile); } catch (e) { }
    } catch (e) { rt715Detail = String(e && e.message || e); }
    report('7.2.15 混凝土/钢结构取平均、混合结构部分平均与合计覆盖',
      !!(g715 && g715.lens && g715.lens.join(',') === '2,4,3' &&
        g715.sum === 7 && g715.mix === 7 && g715.total === 9), JSON.stringify(g715 && { l: g715.lens, s: g715.sum, m: g715.mix, t: g715.total }));
    report('7.2.15 多选结构类型导出并由 docx 引擎回读往返',
      !!(rt715Ok && g715 && g715.fills && g715.fills.length === 3), rt715Detail);

    /* 本轮修复专项回归（全部做状态隔离还原，不污染后续用例） */
    const rFix = await run(`(async function(){
      var T = window.__gbTest;
      /* 1) 5.2.9 新版留空首列不左移，旧版含第 4 列才左移 */
      var nNew = T.normScores({ c: { '5.2.9': { ev: { t3_0_1_1: '卧室', t3_0_2_1: '26' } } } });
      var nOld = T.normScores({ c: { '5.2.9': { ev: { t3_0_1_1: '1', t3_0_2_1: '卧室', t3_0_3_1: '26', t3_0_4_1: '满足' } } } });
      var ok529 = nNew.c['5.2.9'].ev.t3_0_1_1 === '卧室' && !nNew.c['5.2.9'].ev.t3_0_0_1 &&
                  nOld.c['5.2.9'].ev.t3_0_0_1 === '1' && nOld.c['5.2.9'].ev.t3_0_3_1 === '满足' && !nOld.c['5.2.9'].ev.t3_0_4_1;

      /* 2) 7.2.15 混合结构仅填前两行时 buildFills 合计回填平均值而非 0 */
      var s715 = window.__gbSt('7.2.15');
      var bak715 = { ev: JSON.parse(JSON.stringify(s715.ev || {})), s: (s715.s || []).slice(), q: s715.q, ql: s715.ql };
      var mix715Export = null;
      try {
        s715.ev = {}; s715.s = ['','','','','','','8','6']; s715.q = ''; s715.ql = 's';
        var c715 = (window.GB_DATA.clauses || []).filter(function(x){ return x.id === '7.2.15'; })[0];
        var lastRow715 = c715.st.more[1].r[c715.st.more[1].r.length - 1];
        var lastLoc715 = lastRow715[lastRow715.length - 1].loc;
        var hitF = window.__gbFills().filter(function(x){ return x.t === 'text' && x.l === lastLoc715; })[0];
        mix715Export = hitF ? String(hitF.v) : '';
      } finally {
        s715.ev = bak715.ev; s715.s = bak715.s; s715.q = bak715.q; s715.ql = bak715.ql;
      }

      /* 3) 7.2.4 AI 双款得分标记隔离：写完第 2 款后仍可更新第 2 款且不误判手填 */
      var s724 = window.__gbSt('7.2.4');
      var bak724 = JSON.parse(JSON.stringify(s724));
      var ok724Dual = false;
      try {
        s724.ev = {}; s724.s = []; s724.tb724 = []; s724.g724 = 0; s724.ai724Load = {}; s724.aiThermalType = {};
        delete s724.ai724Score; delete s724.ai724Score1; delete s724.ai724Score2;
        await T.aiApplyProbe({ clause: '7.2.4', tables: [
          { rows: [{ '热工参数': '屋面传热系数', '参评建筑': 0.36, '参照建筑': 0.45 }] },
          { building: '1栋', rows: [{ '负荷项目': '全年总负荷', '参照限值': 50, '实际': 45 }] }
        ] }, 'a.pdf', '');
        await T.aiApplyProbe({ clause: '7.2.4', tables: [
          { building: '2栋', rows: [{ '负荷项目': '全年总负荷', '参照限值': 50, '实际': 48 }] }
        ] }, 'b.pdf', '');
        ok724Dual = s724.s[0] === '10' && s724.s[6] === '6' && s724.ai724Score1 === '10' && s724.ai724Score2 === '6';
      } finally {
        Object.keys(s724).forEach(function(k){ delete s724[k]; });
        Object.assign(s724, bak724);
      }

      /* 4) 7.1.1 AI 多列重算是否满足 + 非热工空文档零命中不填 '/' */
      var s711 = window.__gbSt('7.1.1');
      var bak711 = JSON.parse(JSON.stringify(s711));
      var ok711AiSat = false, ok711Zero = false;
      try {
        s711.ev = {}; s711.aiThermalType = {}; delete s711.impc;
        await T.aiApplyProbe({ clause: '7.1.1', tables: [
          { rows: [{ '热工参数': '外墙（包括非透明幕墙）传热系数K', '类型': 'Ⅰ', '参评建筑': 0.35, '参照建筑': 0.40 }] }
        ] });
        var sat1 = s711.ev.t4_7_9_1;
        await T.aiApplyProbe({ clause: '7.1.1', tables: [
          { rows: [{ '热工参数': '外墙（包括非透明幕墙）传热系数K', '类型': 'Ⅱ', '参评建筑': 0.45, '参照建筑': 0.40 }] }
        ] });
        var sat2 = s711.ev.t4_7_9_1;
        ok711AiSat = sat1 === '√' && sat2 === '';

        var zSet = {};
        T.rules711('这是一段普通的工程概况文字，不含任何热工表数据', zSet, null, 5);
        ok711Zero = Object.keys(zSet).filter(function(k){ return /^t4_/.test(k); }).length === 0;
      } finally {
        Object.keys(s711).forEach(function(k){ delete s711[k]; });
        Object.assign(s711, bak711);
      }

      return { ok529: ok529, mix715Export: mix715Export, ok724Dual: ok724Dual, ok711AiSat: ok711AiSat, ok711Zero: ok711Zero };
    })()`);
    report('5.2.9 新版留空首列不左移，旧版含第 4 列才左移', !!(rFix && rFix.ok529), JSON.stringify(rFix));
    report('7.2.15 混合结构仅填前两行时 buildFills 导出合计为平均值而非 0', !!(rFix && rFix.mix715Export === '7'), JSON.stringify(rFix));
    report('7.2.4 AI 双款得分标记隔离且可按更低降幅更新', !!(rFix && rFix.ok724Dual), JSON.stringify(rFix));
    report('7.1.1 AI 后列不达标撤销是否满足勾选', !!(rFix && rFix.ok711AiSat), JSON.stringify(rFix));
    report('7.1.1 非热工空文档零命中不填斜杠污染空表', !!(rFix && rFix.ok711Zero), JSON.stringify(rFix));

    /* 5) docx-engine <w:pPr> 不误把 <w:rPr> 里的 <w:spacing> 当段落间距 */
    const engFix = require('../../desktop/docx-engine.js');
    const pWithRPrSpacing = '<w:p><w:pPr><w:rPr><w:spacing w:val="20"/></w:rPr></w:pPr><w:r><w:t>x</w:t></w:r></w:p>';
    const pEnsured = engFix._pprEnsureInPara(pWithRPrSpacing, ['<w:spacing w:before="0" w:after="0"/>']);
    report('docx-engine 不把 <w:rPr> 内字符间距误判为段落 <w:spacing>',
      srcHas(pEnsured, "<w:pPr><w:spacing w:before=\"0\" w:after=\"0\"/><w:rPr><w:spacing w:val=\"20\"/></w:rPr></w:pPr>"),
      pEnsured);

    /* 6) dwg.js cleanText 保留 MTEXT 堆叠分数/上下标 */
    const dwgFix = require('../../desktop/dwg.js');
    const stCleaned = dwgFix.cleanText('面积120m\\S2^; 坡度\\S1/100; 公差25\\S+0.5^-0.2;');
    report('dwg.js cleanText 保留 MTEXT 堆叠上下标与分数数值',
      srcHas(stCleaned, "120m2") && srcHas(stCleaned, "1/100") && srcHas(stCleaned, "+0.5/-0.2"),
      stCleaned);
  } catch (e) { report('工程化与测试盲区回归', false, String(e && e.message || e)); }

};
