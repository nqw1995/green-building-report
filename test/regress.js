/* 最小回归测试：直接用 Electron 打开 app/index.html，调 window.__gbTest / __gb* 断言。
   跑法（在项目根目录）：
     desktop\node_modules\electron\dist\electron.exe test\regress.js
   退出码 0 = 全过，1 = 有失败。不写任何用户文件，userData 落临时目录。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');

/* 输出管道被关掉时（终端关窗、上层只取最后几行、重定向提前结束），
   console.log 会抛 EPIPE。回归进程是独立 Electron 主进程，没有这层保护
   就会每写一行弹一个“A JavaScript error occurred in the main process”。 */
process.stdout.on('error', e => { if (e && (e.code === 'EPIPE' || e.code === 'ERR_STREAM_DESTROYED' || e.code === 'ERR_STREAM_WRITE_AFTER_END')) return; });
process.stderr.on('error', e => { if (e && (e.code === 'EPIPE' || e.code === 'ERR_STREAM_DESTROYED' || e.code === 'ERR_STREAM_WRITE_AFTER_END')) return; });
for (const m of ['log', 'warn', 'error', 'info']) {
  const orig = console[m].bind(console);
  console[m] = (...args) => {
    try { orig(...args); } catch (e) {
      if (!e || (e.code !== 'EPIPE' && e.code !== 'ERR_STREAM_DESTROYED' && e.code !== 'ERR_STREAM_WRITE_AFTER_END')) throw e;
    }
  };
}
function regressCrash(err) {
  if (err && (err.code === 'EPIPE' || err.code === 'ERR_STREAM_DESTROYED' || err.code === 'ERR_STREAM_WRITE_AFTER_END')) return;
  try {
    fs.appendFileSync(path.join(os.tmpdir(), 'gb-regress-error.log'),
      new Date().toISOString() + ' ' + (err && err.stack || err) + '\n');
  } catch (e) { }
  try { app.exit(1); } catch (e) { process.exit(1); }
}
process.on('uncaughtException', regressCrash);
process.on('unhandledRejection', regressCrash);

const ROOT = path.join(__dirname, '..');
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-regress-'));
app.setPath('userData', PROFILE);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');

let fails = 0;
function report(name, ok, detail) {
  if (ok) { console.log('  PASS  ' + name); return; }
  fails++;
  console.log('  FAIL  ' + name + (detail ? '  → ' + detail : ''));
}

app.whenReady().then(async () => {
  const { ipcMain } = require('electron');
  /* 测试主进程不是正式主进程：默认自动存档按“副窗口”应答（local:true），页面退回 localStorage。
     个别用例可临时覆盖 *_autoMock 验证主窗口异步存档状态机。 */
  let autoGetMock = null, autoPatchMock = null, autoSetMock = null;
  ipcMain.handle('autosave:get', async (e) => autoGetMock ? autoGetMock(e) : ({ ok: false, local: true }));
  ipcMain.handle('autosave:set', async (e, raw) => autoSetMock ? autoSetMock(e, raw) : ({ ok: false, local: true }));
  ipcMain.handle('autosave:patch', async (e, patch) => autoPatchMock ? autoPatchMock(e, patch) : ({ ok: false, local: true }));
  let saveProjectMock = null;
  ipcMain.handle('save-project', async (e, payload) => {
    if (saveProjectMock) return saveProjectMock(payload);
    return { ok: false, error: '测试未配置保存桩' };
  });
  let exportMock = null;
  ipcMain.handle('export-docx', async (e, payload) => {
    if (exportMock) return exportMock(payload);
    return { ok: false, error: '测试未配置导出桩' };
  });
  let szExportMock = null;
  ipcMain.handle('export-shenzhen', async (e, payload) => {
    if (szExportMock) return szExportMock(payload);
    return { ok: false, error: '测试未配置绿色专篇导出桩' };
  });
  let rvExportMock = null;
  ipcMain.handle('export-review', async (e, payload) => {
    if (rvExportMock) return rvExportMock(payload);
    return { ok: false, error: '测试未配置审查报告导出桩' };
  });
  let allExportMock = null;
  ipcMain.handle('export-all', async (e, payload) => {
    if (allExportMock) return allExportMock(payload);
    return { ok: false, error: '测试未配置一起导出桩' };
  });
  let checklistExportMock = null;
  ipcMain.handle('export-checklist', async (e, payload) => {
    if (checklistExportMock) return checklistExportMock(payload);
    return { ok: false, error: '测试未配置体检清单导出桩' };
  });
  let materialsExportMock = null;
  ipcMain.handle('export-materials', async (e, payload) => {
    if (materialsExportMock) return materialsExportMock(payload);
    return { ok: false, error: '测试未配置证明材料汇总导出桩' };
  });
  let exportListMock = null;
  ipcMain.handle('export:list-dir', async (e, payload) => {
    if (exportListMock) return exportListMock(payload);
    return { ok: false, error: '测试未配置导出目录列表桩' };
  });
  let exportMkdirMock = null;
  ipcMain.handle('export:mkdir', async (e, payload) => {
    if (exportMkdirMock) return exportMkdirMock(payload);
    return { ok: false, error: '测试未配置新建导出文件夹桩' };
  });
  let tplMockList = null;
  ipcMain.handle('tpl:list', async () => {
    if (tplMockList) return tplMockList;
    return {
      ok: true,
      kinds: [
        { key: 'self', label: '自评估报告', activeId: 'builtin', activeName: '内置自评估模板', templates: [{ id: 'builtin', name: '内置自评估模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] },
        { key: 'shenzhen', label: '绿色专篇（设计阶段）', activeId: 'builtin', activeName: '内置绿色专篇模板', templates: [{ id: 'builtin', name: '内置绿色专篇模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] },
        { key: 'review', label: '施工图审查报告', activeId: 'builtin', activeName: '内置审查报告模板', templates: [{ id: 'builtin', name: '内置审查报告模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] }
      ],
      help: { placeholders: [], autoRules: [] }
    };
  });
  let tplMockUpload = null;
  let tplUploadPayload = null;
  ipcMain.handle('tpl:upload', async (_e, p) => {
    tplUploadPayload = p;
    if (tplMockUpload) return tplMockUpload(p);
    return { ok: false, canceled: true };
  });
  let tplMockRemap = null;
  let tplRemapPayload = null;
  ipcMain.handle('tpl:remap', async (_e, p) => {
    tplRemapPayload = p;
    if (tplMockRemap) return tplMockRemap(p);
    return { ok: false, error: '测试未配置模板补漏桩' };
  });
  ipcMain.handle('tpl:set-active', async () => ({ ok: false, error: '测试未配置模板切换桩' }));
  ipcMain.handle('tpl:remove', async () => ({ ok: false, error: '测试未配置模板删除桩' }));
  let pickReportMock = null;
  ipcMain.handle('pick-report', async (e, filePath) => {
    if (pickReportMock) return pickReportMock(filePath);
    return { ok: false, error: '测试未配置报告导入桩' };
  });
  const w = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'desktop', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      offscreen: true
    }
  });
  w.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 2) console.log('  [page] ' + String(msg).slice(0, 300));
  });
  await w.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
  await new Promise(r => setTimeout(r, 1500));   /* 等 app.js 初始化 */

  const run = async (code) => {
    try { return await w.webContents.executeJavaScript(code, true); }
    catch (e) { return { __err: String((e && e.message) || e) }; }
  };

  console.log('\n绿建自评估 · 回归测试\n');

  const boot = await run(`({ test: !!window.__gbTest, data: !!window.GB_DATA,
      n: window.__gbTest ? window.__gbTest.clauseCount() : 0 })`);
  report('页面启动且 __gbTest 可用', boot && boot.test === true && boot.data === true, JSON.stringify(boot));
  report('条文总数 = 117', boot && boot.n === 117, '实际 ' + (boot && boot.n));

  /* 0. 文件识别底座：双栏 PDF、Excel 日期/隐藏、GBK、CSV 引号 */
  try {
    const ext = require('../desktop/extract.js');
    const p2 = await ext.readPdfText(path.join(__dirname, 'fixtures', 'twocol.pdf'));
    const pl = String(p2.text || '').split(/\n/);
    report('PDF 双栏按左栏→右栏', /Left column line 1/.test(pl[0] || '') && /Right column line 10/.test(pl[pl.length - 1] || ''), pl.slice(0, 2).join(' / '));
    const x2 = await ext.readXlsxText(path.join(__dirname, 'fixtures', 'xlsx-date.xlsx'));
    report('Excel 日期序列号还原', x2.indexOf('2024-03-15') >= 0 && x2.indexOf('45366') < 0, x2.slice(0, 120));
    const x3 = await ext.extractText(path.join(__dirname, 'fixtures', 'xlsx-renamed.xls'));
    report('旧版 .xls 兼容（实为 xlsx）', /2024-03-15/.test(x3.text), x3.text.slice(0, 80));
    /* 自闭合空行 <row r="1" hidden="1"/> 不能把下一行数据一起吞掉 */
    try {
      const JSZip = require('../desktop/lib/jszip.min.js');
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
    const w3 = await ext.extractText(path.join(__dirname, 'fixtures', 'zip.wps'));
    report('WPS 文档兼容（实为 docx）', /供暖空调/.test(w3.text), w3.text.slice(0, 80));
    const g2 = await ext.extractText(path.join(__dirname, 'fixtures', 'gbk.txt'));
    report('GBK 文本不乱码', /供暖空调系统能耗/.test(g2.text), g2.text.slice(0, 60));
    const c2 = await ext.extractText(path.join(__dirname, 'fixtures', 'quoted.csv'));
    report('CSV 引号内逗号不拆列', /\tA,B 栋\t/.test(c2.text), c2.text.slice(0, 80));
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
                 lim1: T.evGet('6.1.3','t8_1_1_1'), des1: T.evGet('6.1.3','t8_1_2_1'), m4: T.evGet('6.1.3','o4_1') };
      await T.aiApplyProbe({ clause:'6.1.4', fields:{'适宜采用自行车作为交通工具':'是','自行车停车位数量':120,'规划条件中要求的数量':100} });
      r.c614 = { bike: T.evGet('6.1.4','mc1_0'), num: T.evGet('6.1.4','m4_0'), plan: T.evGet('6.1.4','m5_0') };
      var p6 = await T.aiApplyProbe({ clause:'6.2.3', fields:{'场地出入口到达幼儿园的步行距离':260,'场地出入口到达小学的步行距离':520,'场地周边 500m 范围内具有商业服务设施的种类':5},
        tables:[{ rows:[{'功能或类型':'会议设施','数量':2,'作用':'共享','共享对象':'周边'}] }] });
      r.c623 = { kg: T.evGet('6.2.3','m2_0'), shop: T.evGet('6.2.3','m8_0'), t13: T.evGet('6.2.3','t13_0_1_1'), n: p6 && p6.res && p6.res.n };
      return r;
    })()`);
  report('6.1.2 按标签填表单', fm && fm.c612.sta === '√' && fm.c612.dist === '350' && fm.c612.bus === '√', JSON.stringify(fm && fm.c612));
  report('6.1.3 停车位表限值跟设计值、充电桩不足30%按30%', fm && fm.c613.lim0 === '100' && fm.c613.des0 === '100' && fm.c613.lim1 === '30' && fm.c613.des1 === '30', JSON.stringify(fm && fm.c613));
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
        acc:g('t8_2_2_1'), m4:g('o4_1'), n:res && res.n };
    })()`);
  report('模型填一部分时本地只补空格、不覆盖', fe && fe.o2 === '否' && fe.lim0 === '100' && fe.des0 === '100' && fe.lim1 === '30' && fe.des1 === '30' && fe.acc === '2' && fe.m4 === '√', JSON.stringify(fe));

  /* 8b. 扫描件 OCR 文本：小数点被读成间隔号、能耗值和约束值拆成两行 */
  const ex = require('../desktop/extract.js');
  const ocrN = ex.normalizeOcr('供 暖 空 调 系 统 能 耗 28 · 5\n建 筑 能 耗 降 低 幅 度 1 0 · 0 ％');
  report('OCR 文本还原小数点', ocrN.indexOf('28.5') >= 0 && ocrN.indexOf('10.0') >= 0, JSON.stringify(ocrN));
  const ocrKeep = ex.normalizeOcr('10\n20%\n5 2 10 条');
  report('OCR 清洗不吞换行', ocrKeep.split('\n').length === 3 && ocrKeep.indexOf('10.20') < 0 && ocrKeep.indexOf('5.2.10') >= 0, JSON.stringify(ocrKeep));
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
    const dwg = require('../desktop/dwg.js');
    const dc = dwg.cleanText('\\L建筑节能;内容\\O说明\\U+00B0C %%u标注%%u');
    report('DWG 文字清洗不吞正文', dc === '建筑节能;内容说明°C 标注', JSON.stringify(dc));
    const ti = dwg._collect({ entities: [{ type: 'ACAD_TABLE', startPoint: { x: 1, y: 500000 }, rowCount: 2, columnCount: 1, rowHeightArr: [4, 4], cells: [{ text: 'A', textHeight: 2.5 }, { text: 'B', textHeight: 2.5 }] }] });
    report('DWG 表格大坐标行距不被打散', ti.length === 2 && Math.abs(ti[0].y - ti[1].y) < 100, JSON.stringify(ti.map(i => ({ s: i.s, y: i.y }))));
  } catch (e) { report('DWG 文字清洗', false, String(e && e.message || e)); }

  /* 8d. docx 引擎：并发缓存隔离、重叠操作不丢、嵌套图形不破 XML */
  try {
    const eng = require('../desktop/docx-engine.js');
    const JSZip = require('../desktop/lib/jszip.min.js');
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
    report('docx 嵌套图形整块清除不残留闭合标签', x3.indexOf('√达标') >= 0 && !/<\/?w:drawing/.test(x3), '');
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
    const ext = require('../desktop/extract.js');
    const csvQ = path.join(os.tmpdir(), 'gb-regress-quote.csv');
    fs.writeFileSync(csvQ, '规格,说明\n4"管,普通\n下一行,值\n');
    const ct = await ext.extractText(csvQ);
    try { fs.unlinkSync(csvQ); } catch (e) { }
    report('CSV 未加引号字段里的引号不吞后续行', /下一行/.test(ct.text) && /4"管/.test(ct.text), JSON.stringify(ct.text.slice(0, 160)));

    try {
      const JSZip = require('../desktop/lib/jszip.min.js');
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
      report('XLSX 过滤 rPh 注音且 0.00\\m 不当日期', /正文内容/.test(xt2) && !/ふりがな/.test(xt2) && /12\.34/.test(xt2) && !/1900-/.test(xt2), JSON.stringify(xt2.slice(0, 160)));
    } catch (e) { report('XLSX 过滤 rPh 注音且 0.00\\m 不当日期', false, String(e && e.message || e)); }

    const eng = require('../desktop/docx-engine.js');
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
    const mainOk = !/persist:gbw/.test(mainSrc) && /w\.__closeWatch = setTimeout/.test(mainSrc) &&
      /randomBytes\(4\)\.toString\('hex'\) \+ '\.tmp'/.test(mainSrc) && /writeExtractCache[\s\S]{0,400}randomBytes/.test(mainSrc);
    const preOk = /function sub\(channel, fn\)/.test(preSrc) && (preSrc.match(/=> sub\(/g) || []).length >= 5 && !/onReadDocs/.test(preSrc);
    report('主进程窗口分区/关闭兜底/临时文件随机名', mainOk, mainOk ? '' : 'main.js');
    report('preload 事件订阅返回退订函数', preOk, preOk ? '' : 'preload.js');
  } catch (e) { report('主进程/预加载静态检查', false, String(e && e.message || e)); }

  /* 15. 低危清理：页眉备注自然排序、生产调试钩子/本机路径/死引用、构建与发布清理 */
  try {
    const ext = require('../desktop/extract.js');
    const JSZip = require('../desktop/lib/jszip.min.js');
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
    const appSrc = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const preSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const buildSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const updSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const txSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'tx-crop.ps1'), 'utf8');
    const cleanOk = !/PDF_DEFAULT/.test(appSrc) && !/window\.__gbSet\b/.test(appSrc) && !/window\.__impDebug\b/.test(appSrc) &&
      !/getElementById\('fileName'\)/.test(appSrc) && !/117\s*条/.test(htmlSrc) && !/onReadDocs/.test(preSrc) && /GB_TEST_HOOKS/.test(appSrc);
    const buildOk = !/24dc139/.test(buildSrc) && /findElectronCacheDir/.test(buildSrc) && /pdf-lines\|pdf-ocr\|pdf-pages\|tx-crop/.test(buildSrc);
    const updOk = /finally\s*\{[\s\S]{0,300}unlinkSync\(zip\)/.test(updSrc) && /keepZip\s*=\s*true/.test(updSrc);
    const txOk = /\$jobList\s*=\s*@\(\$raw\)/.test(txSrc) && /@\(\$j\.pages\)/.test(txSrc);
    report('清理本机路径/调试钩子/117 条/重复 onReadDocs/#fileName', cleanOk,
      JSON.stringify({ pdf: /PDF_DEFAULT/.test(appSrc), gbSet: /__gbSet/.test(appSrc), impDbg: /__impDebug/.test(appSrc), fn: /getElementById\('fileName'\)/.test(appSrc), n117: /117\s*条/.test(htmlSrc), onReadDocs: /onReadDocs/.test(preSrc) }));
    report('build.js 动态查找 Electron 缓存并忽略未用 ps1；update.js 发布后清理临时包；tx-crop 单任务数组化', buildOk && updOk && txOk,
      JSON.stringify({ buildOk, updOk, txOk }));
  } catch (e) { report('低危清理静态检查', false, String(e && e.message || e)); }

  /* 16. 性能/内存优化：DWG worker + GBK DXF、减少重复读盘/zip 加载、前端局部刷新与 CSS 收敛 */
  try {
    const ext = require('../desktop/extract.js');
    const dwg = require('../desktop/dwg.js');
    const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const extSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const gbk = Buffer.concat([Buffer.from('1\n', 'ascii'), Buffer.from([0xBD, 0xA8, 0xD6, 0xFE]), Buffer.from('\n', 'ascii')]);
    const dxfOk = dwg.dxfBytesToUtf8(gbk).toString('utf8') === '1\n建筑\n';
    const workerOk = fs.existsSync(path.join(ROOT, 'desktop', 'dwg-worker.js')) &&
      /readDwgInWorker\(file, oo\.cancelCheck\)/.test(extSrc) && /new Worker\(/.test(extSrc);
    report('DWG 走 worker_threads 且 GBK DXF 转 UTF-8', dxfOk && workerOk, JSON.stringify({ dxfOk, workerOk }));

    const extOk = /function readHead\(file, n\)/.test(extSrc) &&
      /const buf = readHead\(file, 4\)/.test(extSrc) &&
      /async function loadZipFile\(file, preZip\)/.test(extSrc) &&
      /let preZip = null;/.test(extSrc) && /readDocxText\(file, preZip\)/.test(extSrc) &&
      /readXlsxText\(file, oo, preZip\)/.test(extSrc) && /readPptxText\(file, preZip\)/.test(extSrc);
    const hitBlock = (mainSrc.match(/if \(hit\) \{[\s\S]{0,260}?\n    \}/) || [''])[0];
    const cacheOk = !!hitBlock && /return Object\.assign\(\{\}, hit/.test(hitBlock) && !/shrinkDataUrl/.test(hitBlock);
    report('大文件魔数只读文件头、docImages 复用 JSZip、缓存命中不重复压缩', extOk && cacheOk, JSON.stringify({ extOk, cacheOk }));

    /* docImages 开启时仍能正确抽文字和内嵌图片（共用同一个 zip 实例） */
    const JSZip = require('../desktop/lib/jszip.min.js');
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

    const perfUiOk = !/var val = clauseScore\(c\.id\)/.test(appSrc) && /qWarnFromState\(RS\)/.test(appSrc) &&
      /esc\(rowSelTitle\(c, RS\)\)/.test(appSrc) &&
      /box\.innerHTML = mfListRowsHTML\(key\)/.test(appSrc) &&
      /只刷新这一格三态和章节\/顶部合计/.test(appSrc) && /requestAnimationFrame\(function \(\) \{[\s\S]{0,200}stickyRaf = 0/.test(appSrc);
    const cssRuleHas = function (sel) {
      const re = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{[^}]*\\}', 'g');
      return (cssSrc.match(re) || []).some(function (b) { return /backdrop-filter:none/.test(b); });
    };
    const cssOk = !/background-attachment\s*:\s*fixed/.test(cssSrc) && cssRuleHas('.topbar') && cssRuleHas('.nav') && cssRuleHas('.clause-top');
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
    const appSrc = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const updSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const ocrSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'ocr.ps1'), 'utf8');

    const sandboxOk = /sandbox:\s*true/.test(mainSrc) && /contextIsolation:\s*true/.test(mainSrc) && /nodeIntegration:\s*false/.test(mainSrc);
    const cspOk = /Content-Security-Policy/.test(appHtml) && /default-src 'none'/.test(appHtml) &&
      /script-src 'self'/.test(appHtml) && /connect-src 'none'/.test(appHtml) &&
      /object-src 'none'/.test(appHtml) && /base-uri 'none'/.test(appHtml) && !/unsafe-eval/.test(appHtml);
    report('窗口启用 sandbox 且页面 CSP 收紧为 default-src none/connect-src none', sandboxOk && cspOk, JSON.stringify({ sandboxOk, cspOk }));

    const secretOk = /function writeEncryptedSecret/.test(mainSrc) && /function readEncryptedSecret/.test(mainSrc) &&
      /UPDATE_TOKEN_FILE/.test(mainSrc) && /loadUpdateCfg\(\)/.test(mainSrc) && /saveUpdateCfg\(/.test(mainSrc) &&
      /secret-has/.test(mainSrc) && !/'secret-load'/.test(mainSrc) && !/loadSecret/.test(preloadSrc) &&
      /readEncryptedSecret\(aiSecretPath\(\)\)/.test(mainSrc) && /headers\.Authorization = 'Bearer ' \+ apiKey/.test(mainSrc) &&
      /cleanAiCfg/.test(mainSrc);
    const rendererSecretOk = /hasSecret/.test(appSrc) && !/loadSecret/.test(appSrc) &&
      /delete out\.key/.test(appSrc) && /delete clean\.key/.test(appSrc) &&
      /已保存的 Key 不回显/.test(appSrc);
    report('更新 Token/API Key 用 safeStorage 加密，Key 不回传渲染层并由主进程注入请求头',
      secretOk && rendererSecretOk, JSON.stringify({ secretOk, rendererSecretOk }));

    const updExports = require('../desktop/update.js');
    const fetchCalls = (updSrc.match(/\bfetch\(/g) || []).length;
    const updStaticOk = /new AbortController\(\)/.test(updSrc) && /fetchTextWithTimeout/.test(updSrc) &&
      /DOWNLOAD_IDLE_TIMEOUT/.test(updSrc) && /duplex:\s*'half'/.test(updSrc) &&
      !/fs\.readFileSync\(zip\)/.test(updSrc) && !/fs\.readFileSync\(sidecar\)/.test(updSrc) &&
      /fs\.createReadStream\(file\)/.test(updSrc) && fetchCalls === 2;
    /* 所有 fetch 必须带 signal：fetchTextWithTimeout 和 downloadUpdate 各有一处原始 fetch */
    const rawFetchSignals = (updSrc.match(/fetch\([^;]{0,220}signal:\s*ac\.signal/g) || []).length;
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
    /* 校验 checkUpdate 的 JSON 请求确实带 AbortSignal */
    const origFetch = global.fetch;
    const signKeyPem = fs.readFileSync(path.join(ROOT, 'update-signing-key.pem'), 'utf8');
    let sawSignal = false;
    global.fetch = async function (url, init) {
      sawSignal = !!(init && init.signal && typeof init.signal.aborted === 'boolean');
      const manifest = { version: '9.9.9', assetName: 'a.zip', url: 'https://example.com/a.zip', size: 123, sha256: 'a'.repeat(64) };
      manifest.sig = updExports.signUpdateMeta({ version: manifest.version, assetName: manifest.assetName, size: manifest.size, sha256: manifest.sha256 }, signKeyPem);
      return { ok: true, status: 200, text: async () => JSON.stringify(manifest) };
    };
    let manifestOk = false;
    let httpRejected = false, unsignedRejected = false, tamperRejected = false;
    try {
      const inf = await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://example.com/version.json' }, '1.0.0');
      manifestOk = !!(inf && inf.hasUpdate && inf.version === '9.9.9' && inf.sig);
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'http://example.com/version.json' }, '1.0.0'); }
      catch (eHttp) { httpRejected = /https/i.test(String(eHttp && eHttp.message || eHttp)); }
      global.fetch = async function (url, init) {
        const manifest = { version: '9.9.9', assetName: 'a.zip', url: 'https://example.com/a.zip', size: 123, sha256: 'a'.repeat(64) };
        return { ok: true, status: 200, text: async () => JSON.stringify(manifest) };
      };
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://example.com/version.json' }, '1.0.0'); }
      catch (eUnsig) { unsignedRejected = /数字签名/.test(String(eUnsig && eUnsig.message || eUnsig)); }
      global.fetch = async function (url, init) {
        const manifest = { version: '9.9.9', assetName: 'a.zip', url: 'https://example.com/a.zip', size: 123, sha256: 'b'.repeat(64) };
        manifest.sig = updExports.signUpdateMeta({ version: '9.9.9', assetName: 'a.zip', size: 123, sha256: 'a'.repeat(64) }, signKeyPem);
        return { ok: true, status: 200, text: async () => JSON.stringify(manifest) };
      };
      try { await updExports.checkUpdate({ mode: 'url', manifestUrl: 'https://example.com/version.json' }, '1.0.0'); }
      catch (eTamper) { tamperRejected = /签名校验失败/.test(String(eTamper && eTamper.message || eTamper)); }
    } finally { global.fetch = origFetch; }
    try { fs.rmSync(tmpUpd, { recursive: true, force: true }); } catch (e) { }
    report('update.js 所有 fetch 带超时信号、sha256 流式校验、上传流式 multipart 不整包读内存',
      updStreamOk && digestOk && mpOk && sawSignal && manifestOk && httpRejected && unsignedRejected && tamperRejected,
      JSON.stringify({ updStreamOk, rawFetchSignals, digestOk, mpOk, sawSignal, manifestOk, httpRejected, unsignedRejected, tamperRejected }));
    report('更新链路强制 HTTPS、清单/安装包 Ed25519 验签、Gitee 令牌不拼在 URL 查询串',
      httpRejected && unsignedRejected && tamperRejected && !/access_token/.test(updSrc) && /isGiteeHost\(url\)/.test(updSrc),
      JSON.stringify({ httpRejected, unsignedRejected, tamperRejected, noQueryToken: !/access_token/.test(updSrc) }));

    const ocrOk = /PixelWidth/.test(ocrSrc) && /PixelHeight/.test(ocrSrc) && /MaxImageDimension/.test(ocrSrc) &&
      /maxPixels/.test(ocrSrc) && /图片尺寸过大/.test(ocrSrc);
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
    const exMod = require('../desktop/extract.js');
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
    const queueOk = !/_docQueue|_officeQueue\b/.test(extNow) && /let _comQueue/.test(extNow) &&
      (extNow.match(/convertOfficeToOoxml\(file, 'Writer', cancelCheck\)/g) || []).length >= 2;
    const psGuard = ['ocr.ps1', 'pdf2png.ps1', 'pdf-lines.ps1', 'pdf-ocr.ps1', 'pdf-pages.ps1', 'tx-crop.ps1', 'lib/office2ooxml.ps1']
      .every(function (f) {
        const t = fs.readFileSync(path.join(ROOT, 'desktop', f), 'utf8');
        return /try \{ \[Console\]::OutputEncoding/.test(t) && !/(^|\n)\[Console\]::OutputEncoding/.test(t);
      });
    const psPdf = fs.readFileSync(path.join(ROOT, 'desktop', 'pdf2png.ps1'), 'utf8');
    const psOcr = fs.readFileSync(path.join(ROOT, 'desktop', 'ocr.ps1'), 'utf8');
    const psDoc = fs.readFileSync(path.join(ROOT, 'desktop', 'lib', 'doc2docx.ps1'), 'utf8');
    const psOk = psGuard && /__PFAIL__/.test(psPdf) && /AvailableRecognizerLanguages/.test(psOcr) &&
      /NoUnblock/.test(psDoc) && /CreateDirectory/.test(psPdf);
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
      const JSZip = require('../desktop/lib/jszip.min.js');
      const eng = require('../desktop/docx-engine.js');
      const ext = require('../desktop/extract.js');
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
      rt715Ok = !!(out && out.skipped === 0 && /√混凝土结构/.test(back) && /√钢结构/.test(back) && /□混合结构/.test(back));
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
    const engFix = require('../desktop/docx-engine.js');
    const pWithRPrSpacing = '<w:p><w:pPr><w:rPr><w:spacing w:val="20"/></w:rPr></w:pPr><w:r><w:t>x</w:t></w:r></w:p>';
    const pEnsured = engFix._pprEnsureInPara(pWithRPrSpacing, ['<w:spacing w:before="0" w:after="0"/>']);
    report('docx-engine 不把 <w:rPr> 内字符间距误判为段落 <w:spacing>',
      /<w:pPr><w:spacing w:before="0" w:after="0"\/><w:rPr><w:spacing w:val="20"\/><\/w:rPr><\/w:pPr>/.test(pEnsured),
      pEnsured);

    /* 6) dwg.js cleanText 保留 MTEXT 堆叠分数/上下标 */
    const dwgFix = require('../desktop/dwg.js');
    const stCleaned = dwgFix.cleanText('面积120m\\S2^; 坡度\\S1/100; 公差25\\S+0.5^-0.2;');
    report('dwg.js cleanText 保留 MTEXT 堆叠上下标与分数数值',
      /120m2/.test(stCleaned) && /1\/100/.test(stCleaned) && /\+0\.5\/-0\.2/.test(stCleaned),
      stCleaned);
  } catch (e) { report('工程化与测试盲区回归', false, String(e && e.message || e)); }

  /* 19. 修复回归：更新默认源占位值、空白标签打开重复文件、关标签恢复滚动、不保存保留窗口记忆 */
  try {
    const appSrc19 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const mainSrc19 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc19 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const defUpd = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'update-default.json'), 'utf8'));
    const defBlank = !defUpd.owner && !defUpd.repo;
    const defOfficial = defUpd.mode === 'github' && defUpd.owner === 'nqw1995' && defUpd.repo === 'green-building-report';
    const defOk = defBlank || defOfficial;
    const dedupeOk = /function findDocByFilePath\(/.test(appSrc19) &&
      /function openInto\([\s\S]{0,260}findDocByFilePath\(filePath\)[\s\S]{0,260}switchDoc\(dup\)/.test(appSrc19);
    const closeOk = /restoreDocView\(\{ hash: DOCS\[ACTIVE\]\.hash, scroll: DOCS\[ACTIVE\]\.scroll \}\)/.test(appSrc19) &&
      !/sigSaved = DOCS\[ACTIVE\]\.sig \|\| '';\s*\n\s*gotoHash\(DOCS\[ACTIVE\]\.hash\)/.test(appSrc19);
    const forgetOk = /payload\.forget && w\.__rememberUi\)\s*\{[\s\S]{0,260}writeUiState\(\{ hash: '#\/', scroll: 0, file: '' \}, w\)/.test(mainSrc19) &&
      !/clearUiState/.test(mainSrc19);
    report('默认更新源配置（空白或官方仓库）/空白标签打开重复文件切回旧标签/关标签恢复滚动/不保存保留窗口记忆',
      defOk && dedupeOk && closeOk && forgetOk,
      JSON.stringify({ defOk, dedupeOk, closeOk, forgetOk }));
    const ctrlWOk = /if \(DOCS\.length > 1\) closeDoc\(ACTIVE\);[\s\S]{0,180}requestCloseWindow/.test(appSrc19) &&
      /requestCloseWindow:\s*\(\)\s*=>\s*ipcRenderer\.send\('win:request-close'\)/.test(preSrc19) &&
      /ipcMain\.on\('win:request-close'[\s\S]{0,160}w\.close\(\)/.test(mainSrc19);
    report('Ctrl+W 多标签只关当前标签，单标签走窗口关闭与保存询问流程', ctrlWOk,
      JSON.stringify({ ctrlWOk }));
  } catch (e) { report('多标签/退出记忆/更新默认源回归', false, String(e && e.message || e)); }

  /* 20. 修复回归：安装失败提示、更新令牌绑定来源、本机自动存档走主进程文件（不占 localStorage 5MB 配额） */
  try {
    const appSrc20 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const mainSrc20 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc20 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const applyOk = /api\.apply\(\{ zipPath: r\.file \}\)\.then\(/.test(appSrc20) && /安装启动失败/.test(appSrc20);
    const modeOk = /c\.tokenMode === c\.mode/.test(mainSrc20) && /tokenMode: ''/.test(mainSrc20) &&
      /tokenMode: updater\.loadConfig\(UPDATE_CFG\)\.mode/.test(mainSrc20);
    const autoOk = /ipcMain\.handle\('autosave:get'/.test(mainSrc20) && /ipcMain\.handle\('autosave:set'/.test(mainSrc20) &&
      /autosaveGet:/.test(preSrc20) && /autosaveSet:/.test(preSrc20) &&
      /await window\.GBApi\.autosaveGet\(\)/.test(appSrc20) && /window\.GBApi\.autosaveSet\(raw\)/.test(appSrc20);
    report('更新 apply 失败有提示且恢复按钮/更新令牌绑定来源/主窗口自动存档走主进程 autosave.json',
      applyOk && modeOk && autoOk, JSON.stringify({ applyOk, modeOk, autoOk }));
  } catch (e) { report('更新与自动存档修复回归', false, String(e && e.message || e)); }

  /* 21. 打包版更新弹窗不显示「发布更新」标签 */
  try {
    const appSrc21 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const htmlSrc21 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const cssSrc21 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const pubOk = /data-tab="publish" hidden/.test(htmlSrc21) &&
      /pubTab\.hidden = !!r\.packaged/.test(appSrc21) &&
      /cur\.packaged && tab === 'publish'/.test(appSrc21) &&
      /\.upd-tab\[hidden\]\{display:none\}/.test(cssSrc21);
    report('打包版更新弹窗隐藏「发布更新」标签（开发目录才显示）', pubOk, JSON.stringify({ pubOk }));
  } catch (e) { report('打包版更新弹窗标签回归', false, String(e && e.message || e)); }

  /* 22. 性能优化回归：自动存档按标签增量与签名缓存、PDF 零拷贝与超大文件提示、抽取缓存快速键 */
  try {
    const appSrc22 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const mainSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const extSrc22 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const autoIncremental = /autosavePatch:/.test(preSrc22) &&
      /ipcMain\.handle\('autosave:patch'/.test(mainSrc22) &&
      /function readAutosaveV2\(/.test(mainSrc22) &&
      /function ensureDocBody\(/.test(appSrc22) &&
      /body !== d\._syncedBody/.test(appSrc22) &&
      /if \(!d\._sigDirty && typeof d\._curSig === 'string'\) return d\._curSig;/.test(appSrc22) &&
      /r\.format === 2/.test(appSrc22);
    const pdfZeroCopy = /const buf = fs\.readFileSync\(file\);[\s\S]{0,180}new Uint8Array\(buf\.buffer, buf\.byteOffset, buf\.byteLength\)/.test(extSrc22);
    let bigWarnOk = false;
    try {
      const ex = require('../desktop/extract.js');
      bigWarnOk = typeof ex.bigFileWarning === 'function' &&
        /90\.0MB/.test(ex.bigFileWarning('C:\\tmp\\big.pdf', 90 * 1024 * 1024)) &&
        ex.bigFileWarning('C:\\tmp\\small.pdf', 1024) === '';
    } catch (e) { bigWarnOk = false; }
    const quickCache = /function extractQuickKey\(/.test(mainSrc22) &&
      /function fileSampleHash\(/.test(mainSrc22) &&
      /quick-' \+ qkey/.test(mainSrc22) &&
      /readExtractQuick\(dir, qkey\)/.test(mainSrc22) &&
      /function cleanupExtractCache[\s\S]{0,700}\(?:extract\|quick\)-/.test(mainSrc22);
    report('性能优化：自动存档按标签增量/签名缓存、PDF 零拷贝与大文件提示、抽取缓存快速键',
      autoIncremental && pdfZeroCopy && bigWarnOk && quickCache,
      JSON.stringify({ autoIncremental, pdfZeroCopy, bigWarnOk, quickCache }));
  } catch (e) { report('性能优化回归', false, String(e && e.message || e)); }

  /* 23. 可维护性：识别规则拆到独立 rules.js，仓库不再保留 desktop/app 副本 */
  try {
    const appSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const rulesSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'rules.js'), 'utf8');
    const htmlSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const ioSrc23 = fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8');
    const buildSrc23 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const orderOk = htmlSrc23.indexOf('src="data.js"') >= 0 &&
      htmlSrc23.indexOf('src="rules.js"') > htmlSrc23.indexOf('src="data.js"') &&
      htmlSrc23.indexOf('src="report-io.js"') > htmlSrc23.indexOf('src="rules.js"') &&
      htmlSrc23.indexOf('src="app.js"') > htmlSrc23.indexOf('src="report-io.js"');
    const splitOk = /window\.GBRules\s*=\s*function\s*\(env\)/.test(rulesSrc23) &&
      /function rules711\s*\(/.test(rulesSrc23) && /function rules724\s*\(/.test(rulesSrc23) &&
      /function rules728\s*\(/.test(rulesSrc23) && /function applyClauseImport\s*\(/.test(rulesSrc23) &&
      /window\.GBRules\(\{/.test(appSrc23) &&
      !/function rules711\s*\(/.test(appSrc23) && !/function rules724\s*\(/.test(appSrc23) &&
      !/function rules728\s*\(/.test(appSrc23) && !/function applyClauseImport\s*\(/.test(appSrc23) &&
      /LUX_FIX:\s*LUX_FIX/.test(appSrc23) && /var LUX_FIX = env\.LUX_FIX \|\| \[\]/.test(rulesSrc23) &&
      /LUX_FIX\.length = 0/.test(rulesSrc23) && !/LUX_FIX = \[\]/.test(rulesSrc23);
    const ioOk = /window\.GBReportIO\s*=\s*\{/.test(ioSrc23) &&
      /function buildFills\s*\(ctx\)/.test(ioSrc23) &&
      /function parseDocxReport\s*\(xml, ctx, images\)/.test(ioSrc23) &&
      /function parsePdfReport\s*\(text, ctx\)/.test(ioSrc23) &&
      /function applyImported\s*\(r, full, opts, ctx\)/.test(ioSrc23) &&
      /function serializeOf\s*\(st, view\)/.test(ioSrc23) &&
      /function parseReport\s*\(text\)/.test(ioSrc23) &&
      /ioMod\(\)\.buildFills\(reportIOCtx\(\)\)/.test(appSrc23) &&
      /ioMod\(\)\.parseDocxReport\(xml, reportIOCtx\(\), images\)/.test(appSrc23) &&
      !/function buildFills\(\)\s*\{\s*var F = \[\]/.test(appSrc23) &&
      !/function scanRanges\(xml, re\)/.test(appSrc23) &&
      !/function parsePdfReport\(text\)\s*\{\s*var out = \{ project/.test(appSrc23) &&
      !/function parseReport\(text\)\s*\{\s*var d = JSON\.parse/.test(appSrc23);
    const gbIoHook = await run(`!!(window.GBReportIO &&
      typeof window.GBReportIO.buildFills === 'function' &&
      typeof window.GBReportIO.parseDocxReport === 'function' &&
      typeof window.GBReportIO.parsePdfReport === 'function' &&
      typeof window.GBReportIO.applyImported === 'function' &&
      typeof window.GBReportIO.importSummary === 'function' &&
      typeof window.GBReportIO.serializeOf === 'function' &&
      typeof window.GBReportIO.parseReport === 'function')`);
    const noCopy = !fs.existsSync(path.join(ROOT, 'desktop', 'app'));
    const stageOk = /const dst = path\.join\(__dirname, 'app'\)/.test(buildSrc23) &&
      /copyAll\(src, dst\)/.test(buildSrc23) &&
      /finally\s*\{\s*fs\.rmSync\(dst, \{ recursive: true, force: true \}\);/.test(buildSrc23);
    const gbRulesHook = await run(`typeof window.GBRules === 'function' && typeof window.__gbTest.rules711 === 'function' && typeof window.__gbTest.rules728 === 'function'`);
    report('可维护性：规则拆分到 rules.js、导出/导入拆到 report-io.js 且按序加载、desktop/app 副本已移除、打包临时组装并清理',
      orderOk && splitOk && ioOk && gbIoHook === true && noCopy && stageOk && gbRulesHook === true,
      JSON.stringify({ orderOk, splitOk, ioOk, gbIoHook, noCopy, stageOk, gbRulesHook }));
  } catch (e) { report('可维护性拆分回归', false, String(e && e.message || e)); }

  /* 24. 本轮修复：7.1.1 识别后控制项状态、7.2.4/7.2.8 修改降幅即时重算 */
  try {
    const appSrc24 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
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
      return out;
    })()`);
    const multi711Ok = /t711ApplyControl\(st, total(?:,\s*true)?\)/.test(appSrc24) && !/if \(res\.n\) st\.v = 'y'/.test(appSrc24);
    report('7.1.1 识别后不满足项判不达标，且不覆盖手选不达标；多文件路径同样处理',
      !!(r711 && r711.badManualN.v === 'n' && r711.badManualN.ok === '' &&
        r711.badManualN.actual === '0.9' && r711.badManualN.ref === '0.8' &&
        r711.badY.v === 'n' && r711.badY.ok === '' &&
        r711.goodManualN.v === 'n' && r711.goodManualN.ok === '√' &&
        r711.goodAuto.v === 'y' && r711.goodAuto.ok === '√' && multi711Ok),
      JSON.stringify({ r711, multi711Ok }));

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

  /* 25. 效果图异步完成不串标签 */
  try {
    const r25 = await run(`(function(){
      var T = window.__gbTest;
      T.docNew(); T.docNew();
      var ds = T.docList(), a = ds[ds.length - 2].i, b = ds[ds.length - 1].i;
      T.imageTo(a, 1, 'data:image/jpeg;base64,AAAA', 'a.jpg');
      var out = { a: a, b: b, active: ds[ds.length - 1].i, imgA: T.docScene(a, 1), imgB: T.docScene(b, 1) };
      T.docSwitch(b);
      T.imageTo(a, 2, 'data:image/jpeg;base64,BBBB', 'b.jpg');
      out.active2 = T.docList().filter(function(x){ return x.active; })[0].i;
      out.imgA2 = T.docScene(a, 2); out.imgB2 = T.docScene(b, 2); out.imgB1 = T.docScene(b, 1);
      return out;
    })()`);
    const appSrc25 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const capOk25 = /var myDoc = DOCS\[ACTIVE\]/.test(appSrc25) &&
      /applyPickedImage\(myDoc, idx, dataUrl, f\.name\)/.test(appSrc25);
    report('效果图异步完成写回发起时标签，不串到当前标签',
      !!(r25 && r25.imgA && r25.imgA.name === 'a.jpg' && !r25.imgB &&
        r25.imgA2 && r25.imgA2.name === 'b.jpg' && !r25.imgB2 && !r25.imgB1 &&
        r25.active === r25.b && r25.active2 === r25.b && capOk25), JSON.stringify({ r25, capOk25 }));
  } catch (e) { report('效果图异步串标签回归', false, String(e && e.message || e)); }

  /* 26. 保存过程中切标签并继续编辑：保存完成不能把 A2 误判为已保存 */
  try {
    const ids26 = await run(`(function(){ var T = window.__gbTest; T.docNew(); T.docNew(); var ds = T.docList(); return { a: ds[ds.length - 2].i, b: ds[ds.length - 1].i }; })()`);
    let payload26 = null, resolveSave26 = null;
    saveProjectMock = function (payload) {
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
    saveProjectMock = function (payload) {
      payload27 = payload;
      return Promise.resolve({ ok: false, conflict: true, path: pB, error: '该文件已在另一个标签打开：openB.gbr，请换一个文件名或先关闭那个标签' });
    };
    await run(`window.__gbTest.docSave(true)`);
    await new Promise(r => setTimeout(r, 80));
    const conflict26 = await run(`(function(){ var T = window.__gbTest, ds = T.docList(); return { a: ds[${ids27.a}].file, b: ds[${ids27.b}].file, toast: (document.getElementById('toast') || {}).textContent || '' }; })()`);
    await new Promise(r => setTimeout(r, 750));
    saveProjectMock = function () { return Promise.resolve({ ok: true, path: pB }); };
    await run(`window.__gbTest.docSave(true)`);
    await new Promise(r => setTimeout(r, 80));
    const conflictDefense = await run(`(function(){ var T = window.__gbTest, ds = T.docList(); return { a: ds[${ids27.a}].file, b: ds[${ids27.b}].file }; })()`);
    const mainSrc27 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const mainGuard27 = /openPaths/.test(mainSrc27) && /conflict:\s*true/.test(mainSrc27) &&
      /normOpenPath/.test(mainSrc27);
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
        r28.fills && r28.fills.join('|') === '√混凝土结构|√钢结构|□混合结构' &&
        r28.afterUn && r28.afterUn.bt0 === false && r28.afterUn.leg === true && r28.afterUn.on === false &&
        r28.fills2 && r28.fills2[0] === '□混凝土结构'), JSON.stringify(r28));

    const ids28 = await run(`(function(){
      var T = window.__gbTest; T.docNew(); T.docNew();
      var ds = T.docList(); return { a: ds[ds.length - 2].i, b: ds[ds.length - 1].i };
    })()`);
    const p28A = 'C:\\tmp\\rapid28A.gbr', p28B = 'C:\\tmp\\rapid28B.gbr';
    const payloads28 = [];
    saveProjectMock = function (payload) {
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
    saveProjectMock = null;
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
        r29a.v0 === '' && r29a.para === '□ 达标　□ 不达标'), JSON.stringify(r29a));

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
    exportMock = async (payload) => {
      exportPayload = payload;
      const { fillTemplate } = require('../desktop/docx-engine');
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
        const JSZip = require('../desktop/lib/jszip.min.js');
        const zip = await JSZip.loadAsync(fs.readFileSync(e2eDocx));
        const xml = await zip.file('word/document.xml').async('string');
        docXmlOk = /端到端导出测试项目/.test(xml) && /□ 达标|√ 达标/.test(xml);
      } catch (e) { docXmlOk = false; }
    }
    exportMock = null;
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
    autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    autoPatchMock = (e, patch) => new Promise(res => { patchCalls.push(patch); patchResolvers.push(res); });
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
      const errTag = await run2(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
      await run2(`(function(){ var s = window.__gbSt('7.1.1'); s.ev.__auto = 'A3'; window.__gbTest.touch(); })()`);
      for (let i = 0; i < 50 && patchCalls.length < 3; i++) await new Promise(r => setTimeout(r, 20));
      if (patchResolvers[2]) patchResolvers[2]({ ok: true });
      await new Promise(r => setTimeout(r, 50));
      const okTag = await run2(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
      report('主窗口异步存档：写盘完成前保持正在保存，旧请求不覆盖新状态，失败显示保存失败，成功后恢复尚未保存到文件',
        !!(initTag && initTag.text === '新报告 · 未保存到文件' && /新报告/.test(initTag.title || '') &&
          s1 === '正在保存' && pending1 === '正在保存' && patchCalls.length >= 2 && pending2 === '正在保存' &&
          afterOldOk === '正在保存' && errTag && errTag.text === '保存失败' && /模拟写盘失败/.test(errTag.title) &&
          patchCalls.length >= 3 && okTag && okTag.text === '尚未保存到文件' && /还没有对应的 \.gbr 文件/.test(okTag.title)),
        JSON.stringify({ initTag, s1, pending1, pending2, afterOldOk, errTag, okTag, calls: patchCalls.length }));
    } finally {
      try { if (!w2.isDestroyed()) w2.destroy(); } catch (e) { }
      autoGetMock = null; autoPatchMock = null;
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
    pickReportMock = async (filePath) => {
      const target = filePath || importedDocx;
      if (!fs.existsSync(target)) return { ok: false, error: '缺少测试报告' };
      const JSZip = require('../desktop/lib/jszip.min.js');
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
    pickReportMock = async () => ({ ok: true, path: '历史报告.pdf', pdfText: '项目名称：PDF历史项目\\n' });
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
    pickReportMock = null;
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

  /* 41. 字段级识别溯源：字段初值/来源类型/原文引用与页码/计算依据/人工修改状态/筛选/旧档兼容 */
  try {
    const c41 = await run(`(async function(){
      var T = window.__gbTest, out = {};
      function fake(list) { return { readDocs: function () { return Promise.resolve({ files: list }); } }; }
      var e1 = '1栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 10.0 %';
      var e2 = '2栋供暖空调系统能耗 40 kWh/(m2•a)\\n能耗约束值 50\\n建筑能耗降低幅度 20.0 %';
      function f(t, n, p) {
        var st = t.indexOf('建筑能耗降低幅度');
        return { ok: true, text: t, name: n, path: '/tmp/' + n, kind: 'pdf', pages: 2, pageStarts: [0, st] };
      }
      window.__gbTest.docNew();
      var s8 = window.__gbSt('7.2.8');
      s8.ev = {}; s8.s = []; s8.q = ''; s8.ql = ''; s8.tb728 = ['main']; s8.imp728 = {}; s8.g728 = 0;
      delete s8.recField; delete s8.recProv;
      await window.__gbDropMany('7.2.8', ['/e1', '/e2'], '', fake([f(e1, 'e1.txt'), f(e2, 'e2.txt')]));
      var rf = s8.recField || {}, recs = s8.recProv || [];
      var mainP = rf.m1_0 || {}, g1P = rf.g728_g1_pct || {}, s0 = rf['s:0'] || {};
      function recOf(bid) { for (var i = 0; i < recs.length; i++) if (recs[i] && recs[i].bid === bid) return recs[i]; return null; }
      var recM = recOf(mainP.b), recG = recOf(g1P.b);
      var qeM = (recM && mainP.q != null && recM.quotes) ? recM.quotes[mainP.q] : null;
      var qeG = (recG && g1P.q != null && recG.quotes) ? recG.quotes[g1P.q] : null;
      out.fields = {
        nRec: recs.length, nField: Object.keys(rf).length,
        main: { s: mainP.s, page: qeM && qeM.p, q: qeM && qeM.t, name: recM && recM.name, bid: mainP.b },
        g1: { s: g1P.s, page: qeG && qeG.p, q: qeG && qeG.t, name: recG && recG.name, bid: g1P.b, label: g1P.n },
        s0: { s: s0.s, by: s0.by || '', n: s0.n || '' },
        nameMain: (rf.t2_name || {}).n || '', nameG1: (rf.g728_g1_name || {}).n || '', nameG1s: (rf.g728_g1_name || {}).s || ''
      };
      function fld(k) { return rf[k] || null; }
      var docDeps = Object.keys(rf).filter(function(k){ return rf[k] && rf[k].s === 'doc' && rf[k].dep && rf[k].dep.length; });
      var calcDep = Object.keys(rf).filter(function(k){ return rf[k] && rf[k].s === 'calc' && rf[k].dep && rf[k].dep.length; });
      out.deps = { docDeps: docDeps.length, calcDep: calcDep.length };
      location.hash = '#/';
      await new Promise(function(r){ setTimeout(r, 120); });
      location.hash = '#/c/7/7.2.8';
      await new Promise(function(r){ setTimeout(r, 320); });
      var box = document.querySelector('.prov[data-prov="7.2.8"]');
      var rows = box ? box.querySelectorAll('.prov-frow') : [];
      var rowG1 = box ? box.querySelector('.prov-frow[data-prov-fk="g728_g1_pct"]') : null;
      var rowMainLab = box ? box.querySelector('.prov-frow[data-prov-fk="t2_name"] .prov-flabel') : null;
      out.ui1 = {
        hasBox: !!box,
        summary: box ? ((box.querySelector('summary') || {}).textContent || '') : '',
        rows: rows.length,
        btns: box ? box.querySelectorAll('.prov-fbtn').length : 0,
        g1src: rowG1 ? ((rowG1.querySelector('.prov-fsrc') || {}).textContent || '') : '',
        g1quote: rowG1 ? ((rowG1.querySelector('.prov-fquote') || {}).textContent || '') : '',
        g1batch: rowG1 ? ((rowG1.querySelector('.prov-fbatch') || {}).textContent || '') : '',
        mainLab: rowMainLab ? (rowMainLab.textContent || '') : '',
        g1changed: rowG1 ? /prov-fchanged/.test(rowG1.className) : null
      };
      s8.ev['g728_g1_pct'] = '12.0';
      T.touch();
      await new Promise(function(r){ setTimeout(r, 80); });
      var rowG1b = box ? box.querySelector('.prov-frow[data-prov-fk="g728_g1_pct"]') : null;
      var stat = box ? ((box.querySelector('.prov-fstat') || {}).textContent || '') : '';
      var modBtn = box ? box.querySelector('.prov-fbtn[data-prov-filter="mod"]') : null;
      out.ui2 = {
        changed: rowG1b ? /prov-fchanged/.test(rowG1b.className) : null,
        cur: rowG1b ? ((rowG1b.querySelector('.prov-fcv') || {}).textContent || '') : '',
        init: rowG1b ? ((rowG1b.querySelector('.prov-finit') || {}).textContent || '') : '',
        stat: stat, modTxt: modBtn ? modBtn.textContent : '',
        modAttr: rowG1b ? rowG1b.getAttribute('data-prov-fmod') : ''
      };
      if (modBtn) modBtn.click();
      var visMod = box ? Array.prototype.filter.call(box.querySelectorAll('.prov-frow'), function(tr){ return !tr.hidden; }) : [];
      out.ui3 = {
        btnOn: modBtn ? /on/.test(modBtn.className) : false,
        vis: visMod.length,
        allMod: visMod.every(function(tr){ return tr.getAttribute('data-prov-fmod') === '1'; }),
        g1Vis: rowG1b ? !rowG1b.hidden : false
      };
      var docBtn = box ? box.querySelector('.prov-fbtn[data-prov-filter="doc"]') : null;
      if (docBtn) docBtn.click();
      var visDoc = box ? Array.prototype.filter.call(box.querySelectorAll('.prov-frow'), function(tr){ return !tr.hidden; }) : [];
      out.ui4 = { docN: visDoc.length, allDoc: visDoc.every(function(tr){ return tr.getAttribute('data-prov-fgrp') === 'doc'; }) };
      var allBtn = box ? box.querySelector('.prov-fbtn[data-prov-filter="all"]') : null;
      if (allBtn) allBtn.click();

      /* 旧档清洗：缺 recField 正常；坏来源/负引用下标/超长依赖被清洗 */
      var fakeState = { c: { '7.2.8': {
        recProv: [{ bid: 'bx', time: 1, name: '旧文件.pdf', mode: 'local', page: 2, pages: 3, excerpt: '旧', basis: [], snapData: 'd', snapScore: 's', count: 1,
          quotes: [{ p: 2, t: '建筑能耗降低幅度 10.0 %' }] }],
        recField: {
          m1_0: { b: 'bx', v: '10.0', s: 'doc', q: 0, n: '建筑能耗降低幅度', by: '文件写明降低幅度', dep: ['m0_0'] },
          bad: { b: 'b', v: '1', s: 'hack', q: -3, n: 'x', by: 'y', dep: ['a','b','c','d','e','f','g','h','i','j'] }
        }
      } } };
      T.sanitizeState(fakeState);
      var sf = fakeState.c['7.2.8'].recField || {}, sr = (fakeState.c['7.2.8'].recProv || [])[0] || {};
      out.san = {
        oldOkay: sf.m1_0 && sf.m1_0.s === 'doc' && sf.m1_0.q === 0 && sf.m1_0.b === 'bx',
        bid: sr.bid, qLen: (sr.quotes || []).length,
        badS: sf.bad && sf.bad.s, badQ: sf.bad && sf.bad.q, badDep: sf.bad && sf.bad.dep ? sf.bad.dep.length : 0
      };
      var fakeLegacy = { c: { '7.2.8': { recProv: [{ bid: '', time: 1, name: '旧版.pdf', mode: 'local', page: 1, pages: 1, excerpt: '旧', basis: [], snapData: 'd', snapScore: 's', count: 1 }] } } };
      T.sanitizeState(fakeLegacy);
      out.legacyNoField = !fakeLegacy.c['7.2.8'].recField && (fakeLegacy.c['7.2.8'].recProv || []).length === 1;
      window.__gbClearIA('7.2.8');
      out.cleared = !s8.recField && !s8.recProv;

      /* 7.2.4 BESI：设计值/参照值标原文，提高比例标计算并带依赖字段 */
      window.__gbTest.docNew();
      var s724 = window.__gbSt('7.2.4');
      s724.ev = {}; s724.s = []; s724.q = ''; s724.ql = '';
      delete s724.recField; delete s724.recProv;
      var besiTxt = ['围护结构热工性能对比', '供暖供冷综合能耗降低幅度 10.5%', '体形系数 0.32 0.35',
        '屋顶传热系数 0.45 0.50', '外墙传热系数 0.60 0.80', '南向 0.40 2.2 0.45', '北向 0.38 2.0 0.40 0.42 2.4 0.45'].join('\\n');
      window.__gbApplyClauseImport('7.2.4', besiTxt, '围护结构计算书.pdf',
        { kind: 'pdf', pages: 2, pageStarts: [0, besiTxt.indexOf('屋顶传热系数')] },
        { replace: false, fillEmpty: true, col: 5, scope: 'thermal' });
      var rf724 = s724.recField || {};
      var kCalc = Object.keys(rf724).filter(function(k){ return rf724[k] && rf724[k].s === 'calc' && rf724[k].dep && rf724[k].dep.length; })[0] || '';
      var kDoc = Object.keys(rf724).filter(function(k){ return rf724[k] && rf724[k].s === 'doc'; })[0] || '';
      out.f724 = {
        n: Object.keys(rf724).length,
        calcKey: kCalc, calcDep: kCalc ? rf724[kCalc].dep.length : 0, calcBy: kCalc ? (rf724[kCalc].by || '') : '',
        docKey: kDoc, docBy: kDoc ? (rf724[kDoc].by || '') : '',
        scoreS: (rf724['s:0'] || {}).s || '', scoreBy: (rf724['s:0'] || {}).by || ''
      };
      return out;
    })()`);
    report('字段级溯源：记录字段初值/来源文件/原文页码与引用/计算依据与依赖，人工改动实时标出并可按来源筛选',
      !!(c41 && c41.fields && c41.fields.nRec === 2 && c41.fields.nField > 6 &&
        c41.fields.main && c41.fields.main.s === 'doc' && c41.fields.main.page === 2 &&
        /10\.0/.test(c41.fields.main.q || '') && c41.fields.main.name === 'e1.txt' && c41.fields.main.bid &&
        c41.fields.g1 && c41.fields.g1.s === 'doc' && c41.fields.g1.page === 2 &&
        /20\.0/.test(c41.fields.g1.q || '') && c41.fields.g1.name === 'e2.txt' &&
        /新增能耗表/.test(c41.fields.g1.label || '') && /楼栋/.test(c41.fields.nameG1 || '') &&
        c41.fields.nameMain === '楼栋' && c41.fields.nameG1s === 'doc' &&
        c41.fields.s0 && c41.fields.s0.s === 'calc' && /第 1 款|得分/.test(c41.fields.s0.by || '') &&
        c41.f724 && c41.f724.n > 6 && c41.f724.calcKey && c41.f724.calcDep >= 2 && /按设计值|提高|降低/.test(c41.f724.calcBy) &&
        c41.f724.docKey && /设计|参照|从计算书/.test(c41.f724.docBy) &&
        c41.f724.scoreS === 'calc' && /按识别内容自动计算/.test(c41.f724.scoreBy) &&
        c41.ui1 && c41.ui1.hasBox && /2 条记录/.test(c41.ui1.summary) && /个字段/.test(c41.ui1.summary) &&
        c41.ui1.rows > 6 && c41.ui1.btns === 4 && /原文识别/.test(c41.ui1.g1src) &&
        /20\.0/.test(c41.ui1.g1quote || '') && /e2\.txt/.test(c41.ui1.g1batch || '') && /原文第 2 页/.test(c41.ui1.g1batch || '') &&
        /楼栋/.test(c41.ui1.mainLab || '') && c41.ui1.g1changed === false &&
        c41.ui2 && c41.ui2.changed === true && c41.ui2.cur === '12.0' && /识别初值：20/.test(c41.ui2.init || '') &&
        /已修改/.test(c41.ui2.stat || '') && /已修改 1/.test(c41.ui2.modTxt || '') && c41.ui2.modAttr === '1' &&
        c41.ui3 && c41.ui3.btnOn && c41.ui3.vis === 1 && c41.ui3.allMod && c41.ui3.g1Vis &&
        c41.ui4 && c41.ui4.docN > 0 && c41.ui4.allDoc &&
        c41.san && c41.san.oldOkay && c41.san.bid === 'bx' && c41.san.qLen === 1 &&
        c41.san.badS === 'rule' && c41.san.badQ === undefined && c41.san.badDep === 8 &&
        c41.legacyNoField === true && c41.cleared === true),
      JSON.stringify(c41));
  } catch (e) { report('字段级识别溯源回归', false, String(e && e.message || e)); }

  /* 42. 高频条款字段级溯源：7.1.1 / 7.1.2 / 6.1.3 / 6.1.4 / 5.2.10 / 5.1.1 + 5.2.1 */
  try {
    const c42 = await run(`(function(){
      var out = {};
      function fields(id){
        var st = window.__gbSt(id), rf = st.recField || {}, recs = st.recProv || [], o = {};
        Object.keys(rf).forEach(function(k){
          var f = rf[k], qt = '';
          if (f.q != null) {
            for (var i = 0; i < recs.length; i++) {
              if (recs[i] && recs[i].bid === f.b && recs[i].quotes && recs[i].quotes[f.q]) { qt = String(recs[i].quotes[f.q].t || ''); break; }
            }
          }
          o[k] = { s:f.s, by:f.by || '', dep:f.dep || [], q:f.q, qt:qt, v:f.v };
        });
        return o;
      }
      function imp(id, txt, meta, opts){
        window.__gbTest.docNew();
        window.__gbApplyClauseImport(id, txt, id + '.txt', meta || { kind:'txt', pages:1, pageStarts:[0] }, opts || { replace:true });
        return fields(id);
      }
      out.c711 = imp('7.1.1', '围护结构热工性能对比\\n建筑热工气候分区 夏热冬暖\\n外墙传热系数 0.70 0.80\\n朝向：南向', null, { replace:true, col:5, scope:'' });
      out.v711 = window.__gbSt('7.1.1').v;
      out.c712 = imp('7.1.2', '计算冷负荷 800 kW，设计冷负荷 850 kW。采用多联机，按朝向分区。可分区控制，温控器控制。\\n设备编号\\t设备类型\\t台数\\t制冷量\\t制热量\\t部分负荷性能系数\\nCH-1\\t离心式冷水机组\\t2\\t1200\\t1300\\t6.2');
      out.c613 = imp('6.1.3', '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 10 个，采用地下停车库。');
      out.c614 = imp('6.1.4', '自行车停车位设计数量 120 个，规划条件中要求 100 个。');
      out.c5210 = imp('5.2.10', '工程地点 广州\\n主要功能空间面积 994.35 ㎡，换气次数达标面积 994.35 ㎡，通风达标比例 100%。\\n优化设计部位：平面布局');
      out.c511 = imp('5.1.1', '室内污染物检测报告\\n氨 甲醛 苯 TVOC 氡\\n客厅 0.05 0.03 0.04 0.15 20');
      out.c521 = fields('5.2.1');
      return out;
    })()`);
    const f = (id, k) => (c42 && c42[id] && c42[id][k]) || {};
    const depHas = (o, key) => Array.isArray(o.dep) && o.dep.indexOf(key) >= 0;
    const ok711 = f('c711','t4_7_5_1').s === 'doc' && /外墙传热系数/.test(f('c711','t4_7_5_1').by || '') && f('c711','t4_7_5_1').q != null &&
      f('c711','t4_7_8_1').s === 'doc' && /参照值/.test(f('c711','t4_7_8_1').by || '') &&
      f('c711','t4_7_9_1').s === 'calc' && depHas(f('c711','t4_7_9_1'), 't4_7_5_1') && depHas(f('c711','t4_7_9_1'), 't4_7_8_1') &&
      f('c711','t4_2_5_1').s === 'fill' && f('c711','t4_2_5_1').v === '/' &&
      f('c711','m1_0').s === 'doc' && /夏热冬暖/.test(f('c711','m1_0').qt || '') &&
      f('c711','m2_1').s === 'doc' && /南向/.test(f('c711','m2_1').qt || '') &&
      c42.v711 === 'y' && f('c711','v').s === 'calc' && /达标/.test(f('c711','v').by || '');
    const ok712 = f('c712','m12_0').s === 'doc' && /计算冷负荷/.test(f('c712','m12_0').by || '') && f('c712','m12_0').v === '800' &&
      f('c712','m12_1').s === 'doc' && /设计冷负荷/.test(f('c712','m12_1').by || '') && f('c712','m12_1').v === '850' &&
      f('c712','o8_0').s === 'doc' && f('c712','o2_0').s === 'doc' && f('c712','o4_0').s === 'doc' &&
      f('c712','n6').s === 'calc' && depHas(f('c712','n6'), 'o2_0') && depHas(f('c712','n6'), 'o4_0') &&
      f('c712','t15_1_0_1').s === 'doc' && /CH-1/.test(f('c712','t15_1_0_1').qt || '') &&
      f('c712','t15_1_3_1').s === 'doc' && /1200/.test(f('c712','t15_1_3_1').qt || '') &&
      !f('c712','t15_1_5_1').s && !f('c712','t15_1_6_1').s &&
      f('c712','m22_1').s === 'std' && /GB 50189-2015/.test(f('c712','m22_1').by || '') && /表 4\.2\.12/.test(f('c712','m22_1').by || '') &&
      /夏热冬暖/.test(f('c712','m22_1').by || '') && f('c712','m22_1').v === '4.5';
    const ok613 = f('c613','t8_0_1_1').s === 'doc' && /总停车数/.test(f('c613','t8_0_1_1').by || '') && f('c613','t8_0_1_1').v === '100' &&
      f('c613','t8_0_3_1_0').s === 'calc' && depHas(f('c613','t8_0_3_1_0'), 't8_0_1_1') && depHas(f('c613','t8_0_3_1_0'), 't8_0_2_1') &&
      f('c613','t8_1_2_1').s === 'calc' && /30%/.test(f('c613','t8_1_2_1').by || '') && depHas(f('c613','t8_1_2_1'), 't8_0_2_1') && f('c613','t8_1_2_1').v === '30' &&
      f('c613','o2_0').s === 'calc' && depHas(f('c613','o2_0'), 't8_1_2_1') &&
      f('c613','o4_1').s === 'doc' && /地下停车库/.test(f('c613','o4_1').by || '') &&
      f('c613','n10').s === 'calc' && /汇总/.test(f('c613','n10').by || '') && /30 辆/.test(f('c613','n10').v || '');
    const ok614 = f('c614','m4_0').s === 'doc' && /设计数量/.test(f('c614','m4_0').by || '') && /自行车/.test(f('c614','m4_0').qt || '') && f('c614','m4_0').v === '120' &&
      f('c614','m5_1').s === 'doc' && f('c614','m5_1').v === '120' &&
      f('c614','m5_0').s === 'doc' && /规划/.test(f('c614','m5_0').by || '') && f('c614','m5_0').v === '100' &&
      f('c614','n7').s === 'calc' && depHas(f('c614','n7'), 'm4_0') && depHas(f('c614','n7'), 'm5_0');
    const ok5210 = f('c5210','mc0_3').s === 'doc' && /广州/.test(f('c5210','mc0_3').by || '') && /夏热冬暖/.test(f('c5210','mc0_3').by || '') &&
      f('c5210','t8_0_1_1').s === 'doc' && /主要功能空间面积/.test(f('c5210','t8_0_1_1').by || '') && f('c5210','t8_0_1_1').v === '994.35' &&
      f('c5210','t8_0_2_1').s === 'doc' && /达标面积/.test(f('c5210','t8_0_2_1').by || '') &&
      f('c5210','t8_0_3_1').s === 'calc' && depHas(f('c5210','t8_0_3_1'), 't8_0_1_1') && depHas(f('c5210','t8_0_3_1'), 't8_0_2_1') &&
      f('c5210','mc6_1').s === 'doc' && /平面布局/.test(f('c5210','mc6_1').by || '');
    const ok511 = f('c511','t2_1_0_1').s === 'doc' && /房间名称/.test(f('c511','t2_1_0_1').by || '') && f('c511','t2_1_0_1').v === '客厅' &&
      f('c511','t2_1_1_1').s === 'doc' && /氨/.test(f('c511','t2_1_1_1').by || '') && f('c511','t2_1_1_1').v === '0.05' && /0\.05/.test(f('c511','t2_1_1_1').qt || '') &&
      f('c511','t2_1_2_1').s === 'doc' && /甲醛/.test(f('c511','t2_1_2_1').by || '') &&
      f('c511','t2_1_6_1').s === 'calc' && f('c511','t2_1_6_1').dep.length === 5 && depHas(f('c511','t2_1_6_1'), 't2_1_1_1');
    const ok521 = f('c521','t2_1_0_1').s === 'doc' && f('c521','t2_1_0_1').v === '客厅' &&
      f('c521','t2_1_1_1').s === 'doc' && /氨/.test(f('c521','t2_1_1_1').by || '') && f('c521','t2_1_1_1').v === '0.05' &&
      f('c521','t2_1_2_1_1').s === 'calc' && depHas(f('c521','t2_1_2_1_1'), 't2_1_1_1') && /20%/.test(f('c521','t2_1_2_1_1').by || '') && f('c521','t2_1_2_1_1').v === '√' &&
      f('c521','t2_1_4_1_1').s === 'calc' && depHas(f('c521','t2_1_4_1_1'), 't2_1_3_1');
    report('高频条款字段溯源：7.1.1/7.1.2/6.1.3/6.1.4/5.2.10/5.1.1/5.2.1 字段有原文、计算/规范依据与依赖，跨条与填「/」不伪造原文',
      ok711 && ok712 && ok613 && ok614 && ok5210 && ok511 && ok521,
      JSON.stringify({ ok711, ok712, ok613, ok614, ok5210, ok511, ok521, v711: c42 && c42.v711,
        s711: c42 && c42.c711 ? Object.keys(c42.c711).length : 0 }));
  } catch (e) { report('高频条款字段溯源回归', false, String(e && e.message || e)); }

  /* 43. 评分缺口规划已整体移除：首页卡片、模块脚本与计算代码不再存在 */
  try {
    const c43 = await run(`(async function(){
      var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
      window.__gbTest.docNew();
      location.hash = '#/';
      await wait(300);
      return {
        hasScript: !!document.querySelector('script[src="gap.js"]'),
        hasGBGap: typeof window.GBGap !== 'undefined',
        hasModel: typeof window.__gbTest.gapModel !== 'undefined',
        hasCard: !!document.getElementById('gapCard'),
        hasBody: !!document.getElementById('gapBody'),
        hasTarget: !!document.getElementById('gapTarget'),
        hasText: /评分缺口规划/.test((document.getElementById('view') || {}).textContent || '')
      };
    })()`);
    report('评分缺口规划已移除：无 gap.js 脚本、无 GBGap/gapModel、首页无卡片和残留入口',
      !!(c43 && !c43.hasScript && !c43.hasGBGap && !c43.hasModel && !c43.hasCard && !c43.hasBody && !c43.hasTarget && !c43.hasText),
      JSON.stringify(c43));
  } catch (e) { report('评分缺口规划移除回归', false, String(e && e.message || e)); }

  /* 44. 导出后校验 verifyDocx：zip 可重开、无 w:sdt/documentProtection、图片关系闭环、sectPr 与模板一致 */
  try {
    const eng = require('../desktop/docx-engine.js');
    const JSZip = require('../desktop/lib/jszip.min.js');
    const tpl = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const outFile = path.join(PROFILE, 'verify-docx-report.docx');
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    const res = await eng.fillTemplate(tpl, [
      { t: 'text', l: 0, v: '导出后校验测试', ph: '点击填写' },
      { t: 'img', l: 80, data: 'data:image/png;base64,' + pngB64, ext: 'png', maxW: 12, maxH: 9.4 }
    ], outFile);
    const buf = fs.readFileSync(outFile);
    const v = await eng.verifyDocx(buf, { newMedia: [] });
    const zIn = await JSZip.loadAsync(fs.readFileSync(tpl));
    const zOut = await JSZip.loadAsync(buf);
    const tplXml = await zIn.file('word/document.xml').async('string');
    const outXml = await zOut.file('word/document.xml').async('string');
    const outSettings = zOut.file('word/settings.xml') ? await zOut.file('word/settings.xml').async('string') : '';
    const sectRe = /<w:sectPr\b[^>]*\/>|<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/g;
    const sectIn = tplXml.match(sectRe) || [], sectOut = outXml.match(sectRe) || [];
    const newMediaFiles = Object.keys(zOut.files).filter(function (n) { return /^word\/media\/image_gb_\d+\./.test(n) && !zOut.files[n].dir; });
    const outRels = await zOut.file('word/_rels/document.xml.rels').async('string');
    const newMediaRel = newMediaFiles.length === 1 && outRels.indexOf('media/' + newMediaFiles[0].split('/').pop()) >= 0;
    const good = !!res && res.images === 1 && newMediaFiles.length === 1 && newMediaRel &&
      v.ok === true && v.errors.length === 0 &&
      !/<w:sdt(?=[\s>\/])/.test(outXml) && !/<w:documentProtection(?=[\s>\/])/.test(outSettings) &&
      sectIn.length > 0 && JSON.stringify(sectIn) === JSON.stringify(sectOut) &&
      /导出后校验测试/.test(outXml);

    const badZip = await eng.verifyDocx(Buffer.from('not a docx'), {});
    const zb = new JSZip();
    zb.file('[Content_Types].xml', '<Types/>');
    zb.file('word/_rels/document.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/nope.png"/></Relationships>');
    zb.file('word/document.xml', '<w:document xmlns:w="x"><w:body><w:sdt/></w:body></w:document>');
    zb.file('word/settings.xml', '<w:settings xmlns:w="x"><w:documentProtection w:edit="forms"/></w:settings>');
    const badBuf = await zb.generateAsync({ type: 'nodebuffer' });
    const vBad = await eng.verifyDocx(badBuf, { newMedia: ['word/media/missing_new.png'] });
    const badText = (vBad.errors || []).join('|');
    const badCaught = vBad.ok === false && /zip/.test((badZip.errors || []).join('|')) &&
      /w:sdt/.test(badText) && /documentProtection/.test(badText) && /不存在的文件/.test(badText) &&
      /未写入 zip/.test(badText) && /缺少关系引用/.test(badText);

    report('导出后校验：zip 可重开、无 w:sdt/documentProtection、图片关系闭环、sectPr 与模板一致，坏文件能被拦截',
      !!(good && badCaught),
      JSON.stringify({ images: res && res.images, newMediaFiles: newMediaFiles, newMediaRel: newMediaRel, v: v,
        sectIn: sectIn.length, sectOut: sectOut.length, vBad: vBad, badZip: badZip }));
  } catch (e) { report('导出后校验回归', false, String(e && e.message || e)); }

  /* 45. 规则出处审计：sources.json 覆盖 27 条 IMP_RULES、条文说明截图 sha256 与 data.js 条文指纹一致，篡改能被拦截 */
  try {
    const auditMod = require('./audit-rules.js');
    const srcTxt = fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8');
    const a = auditMod.audit({ root: ROOT, sourcesPath: path.join(ROOT, 'sources.json') });
    const s = a.stats || {};
    const tmpPath = path.join(PROFILE, 'sources-tamper.json');
    const auditWith = function (mut) {
      const copy = JSON.parse(srcTxt);
      if (mut) mut(copy);
      fs.writeFileSync(tmpPath, JSON.stringify(copy), 'utf8');
      return auditMod.audit({ root: ROOT, sourcesPath: tmpPath });
    };
    const hasErr = function (r, re) { return (r.errors || []).some(function (x) { return re.test(x); }); };
    const tSha = auditWith(function (o) { o.rules[0].evidence[0].sha256 = '0'.repeat(64); });
    const tData = auditWith(function (o) { o.rules[0].dataSha256 = 'f'.repeat(64); });
    const tCover = auditWith(function (o) { o.rules = o.rules.filter(function (r) { return r.clause !== '7.2.6'; }); });
    const tDate = auditWith(function (o) { o.rules[1].reviewedAt = '2026-13-40'; o.rules[2].reviewedAt = '2099-01-01'; });
    const tOld = auditWith(function (o) { o.rules[3].reviewedAt = '2020-01-01'; });
    const tStd = auditWith(function (o) { o.rules[0].sources[0].std = 'GB 99999-2099'; });
    const tSym = auditWith(function (o) { o.rules[0].symbols = ['noSuchRuleFn']; });
    const tEv = auditWith(function (o) { o.rules[0].evidence[0].path = 'app/tx/c/5.2.1_1.webp'; });
    const okBase = a.errors.length === 0 && s.ruleCount === 30 && s.coverage === '30/30' &&
      s.evidence >= 30 && s.hashOk === s.evidence && s.dataOk === 30;
    const okNeg = hasErr(tSha, /指纹不一致/) && hasErr(tData, /dataSha256/) && hasErr(tCover, /未登记出处/) &&
      hasErr(tDate, /不是合法日期/) && hasErr(tDate, /晚于今天/) &&
      tOld.errors.length === 0 && tOld.warnings.some(function (w) { return /超过 365 天/.test(w); }) &&
      hasErr(tStd, /未登记的标准/) && hasErr(tSym, /找不到定义/) && hasErr(tEv, /没有 data\.js 该条登记的条文说明截图/);
    report('规则出处审计：sources.json 覆盖 IMP_RULES 30/30、条文说明截图 sha256 与 data.js 条文指纹一致，改指纹/漏条文/坏日期/未登记标准/符号失效都能拦截',
      !!(okBase && okNeg),
      JSON.stringify({ base: a.errors, stats: s, sha: tSha.errors.slice(0, 1), data: tData.errors.slice(0, 1), cover: tCover.errors.slice(0, 1),
        date: tDate.errors, oldWarn: tOld.warnings, std: tStd.errors.slice(0, 1), sym: tSym.errors.slice(0, 1), ev: tEv.errors.slice(0, 1) }));
  } catch (e) { report('规则出处审计回归', false, String(e && e.message || e)); }

  /* 46. 5.2.10 住宅厨房通风开口：GB 55038-2025 第 6.3.3 条（≥地面面积 10% 且 ≥0.60㎡），不满足判否并提示阳台核对 */
  try {
    const c46 = await run(`(function(){
      function imp(txt){
        window.__gbTest.docNew();
        window.__gbApplyClauseImport('5.2.10', txt, 'h5210.txt', { kind:'txt', pages:1, pageStarts:[0] }, { replace:true });
        var st = window.__gbSt('5.2.10'), ev = st.ev || {}, rf = st.recField || {}, rows = {};
        Object.keys(ev).forEach(function(k){
          var m = k.match(/^t3_([A-Za-z0-9]+)_(\\d+)_1$/);
          if (!m) return;
          (rows[m[1]] = rows[m[1]] || {})[m[2]] = String(ev[k]);
        });
        var list = Object.keys(rows).map(function(r){
          var o = rows[r], f = rf['t3_' + r + '_4_1'] || {};
          return { t: o['0'] || '', area: o['1'] || '', open: o['2'] || '', ratio: o['3'] || '', ok: o['4'] || '', by: f.by || '' };
        });
        var li = window.__gbTest.lastImp() || {};
        return { rows: list, note: li.note || '', done: li.done || [] };
      }
      var out = {};
      out.a = imp('住宅建筑 自然通风\\n工程地点 广州\\n主卧 C1215 平开窗 1.80 1.80 12.00 15.00%\\n厨房 C0915 平开窗 0.90 0.90 6.00 15.00%\\n次卧 C1210 平开窗 1.20 1.10 10.00 11.00%');
      out.b = imp('住宅建筑 自然通风\\n工程地点 上海\\n厨房 C0915 平开窗 0.85 0.85 10.00 8.50%\\n起居室 C1515 平开窗 1.80 1.80 20.00 9.00%');
      out.c = imp('住宅建筑 自然通风\\n工程地点 上海\\n厨房 C0915 平开窗 0.55 0.55 5.00 11.00%');
      out.d = imp('住宅建筑 自然通风\\n工程地点 广州\\n厨房 C0915 平开窗 0.90 0.90 6.00 15.00%\\n阳台 SL0915 推拉门 1.00 1.00 4.00 25.00%');
      return out;
    })()`);
    const rowsOf = (o, name) => ((o && o.rows) || []).filter(r => r.t.indexOf(name) >= 0);
    const a = (c46 && c46.a) || {}, b = (c46 && c46.b) || {}, c = (c46 && c46.c) || {}, d = (c46 && c46.d) || {};
    const aKit = rowsOf(a, '厨房')[0] || {}, aBed = rowsOf(a, '主卧')[0] || {}, aBed2 = rowsOf(a, '次卧')[0] || {};
    const bKit = rowsOf(b, '厨房')[0] || {}, bLiv = rowsOf(b, '起居室')[0] || {};
    const cKit = rowsOf(c, '厨房')[0] || {};
    const dKit = rowsOf(d, '厨房')[0] || {};
    const aAll = [a.note].concat(a.done || []).join('|');
    const dAll = [d.note].concat(d.done || []).join('|');
    const ok46 = aKit.ok === '是' && /GB 55038-2025/.test(aKit.by) && /第6\.3\.3条/.test(aKit.by) &&
      aBed.ok === '是' && aBed2.ok === '否' && !/GB 55038-2025/.test(aBed.by) &&
      bKit.ok === '否' && /10%/.test(bKit.by) && bLiv.ok === '是' &&
      cKit.ok === '否' && /0\.60/.test(cKit.by) &&
      dKit.ok === '是' && /GB 55038-2025/.test(dAll) && /阳台/.test(dAll) && /人工核对/.test(dAll) &&
      !/阳台/.test(aAll);
    report('5.2.10 厨房通风开口：GB 55038-2025 第6.3.3条 ≥10% 且 ≥0.60㎡ 两项都过才判是，夏热冬冷也按 10% 卡，带阳台提示人工核对',
      !!ok46, JSON.stringify(c46));
  } catch (e) { report('5.2.10 厨房通风开口回归', false, String(e && e.message || e)); }

  /* 47. 条文说明引用标准：sources.json referencedStandards 登记与审计；规范更新卡片只出现在 7.2.5 / 7.2.10 条文说明页 */
  try {
    const auditMod2 = require('./audit-rules.js');
    const srcTxt2 = fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8');
    const a2 = auditMod2.audit({ root: ROOT, sourcesPath: path.join(ROOT, 'sources.json') });
    const s2 = a2.stats || {};
    const tmpPath2 = path.join(PROFILE, 'sources-ref-tamper.json');
    const auditWith2 = function (mut) {
      const copy = JSON.parse(srcTxt2);
      if (mut) mut(copy);
      fs.writeFileSync(tmpPath2, JSON.stringify(copy), 'utf8');
      return auditMod2.audit({ root: ROOT, sourcesPath: tmpPath2 });
    };
    const hasErr2 = function (r, re) { return (r.errors || []).some(function (x) { return re.test(x); }); };
    const rBadStatus = auditWith2(function (o) { o.referencedStandards['GB 19577-2024'].status = 'outdated'; });
    const rNoTarget = auditWith2(function (o) { o.referencedStandards['GB 29540-2013'].replacedBy = ['GB 29540-2099']; });
    const rNoRepl = auditWith2(function (o) { delete o.referencedStandards['GB 29540-2013'].replacedBy; });
    const rBadClause = auditWith2(function (o) { o.referencedStandards['GB 25502-2024'].clauses = ['9.9.9']; });
    const rFuture = auditWith2(function (o) { o.referencedStandards['GB 21455-2019'].checkedAt = '2099-01-01'; });
    const rDup = auditWith2(function (o) { o.referencedStandards['GB 50189-2015'] = { name: 'x', status: 'current', clauses: ['7.1.2'], checkedAt: '2026-12-17' }; });
    const rNoYear = auditWith2(function (o) { o.referencedStandards['GB 21455'] = o.referencedStandards['GB 21455-2019']; delete o.referencedStandards['GB 21455-2019']; });
    const rBadDate = auditWith2(function (o) { o.referencedStandards['GB 19577-2024'].effectiveDate = '2025-13-40'; });
    const okRef = a2.errors.length === 0 && s2.refStdCount === 21 && s2.refStdCurrent === 13 && s2.refStdReplaced === 7 && s2.refStdUpcoming === 1;
    const okRefNeg = hasErr2(rBadStatus, /status 只能是/) && hasErr2(rNoTarget, /replacedBy 指向未登记/) && hasErr2(rNoRepl, /必须写 replacedBy/) &&
      hasErr2(rBadClause, /clauses 里的条文在 app\/data\.js 中不存在/) && hasErr2(rFuture, /checkedAt 晚于今天/) &&
      hasErr2(rDup, /二选一/) && hasErr2(rNoYear, /编号格式不合法/) && hasErr2(rBadDate, /effectiveDate 不是合法日期/);

    const ui47 = await run(`(function(){
      var o = {};
      o.e418 = window.__gbTest.expHtml('4.1.8');
      o.e512 = window.__gbTest.expHtml('5.1.2');
      o.e513 = window.__gbTest.expHtml('5.1.3');
      o.e525 = window.__gbTest.expHtml('5.2.5');
      o.e614 = window.__gbTest.expHtml('6.1.4');
      o.e712 = window.__gbTest.expHtml('7.1.2');
      o.e725 = window.__gbTest.expHtml('7.2.5');
      o.e727 = window.__gbTest.expHtml('7.2.7');
      o.e7210 = window.__gbTest.expHtml('7.2.10');
      o.e7212 = window.__gbTest.expHtml('7.2.12');
      o.e827 = window.__gbTest.expHtml('8.2.7');
      o.e711 = window.__gbTest.expHtml('7.1.1');
      o.e5211 = window.__gbTest.expHtml('5.2.11');
      o.e328 = window.__gbTest.expHtml('3.2.8');
      return o;
    })()`);
    const e418 = (ui47 && ui47.e418) || '', e512 = (ui47 && ui47.e512) || '', e513 = (ui47 && ui47.e513) || '',
      e525 = (ui47 && ui47.e525) || '', e614 = (ui47 && ui47.e614) || '', e727 = (ui47 && ui47.e727) || '',
      e7212 = (ui47 && ui47.e7212) || '', e827 = (ui47 && ui47.e827) || '';
    const e712 = (ui47 && ui47.e712) || '', e725 = (ui47 && ui47.e725) || '', e7210 = (ui47 && ui47.e7210) || '', e711 = (ui47 && ui47.e711) || '', e5211 = (ui47 && ui47.e5211) || '', e328 = (ui47 && ui47.e328) || '';
    const ok328Exp = /3\.2\.8/.test(e328) && /第1款，当对绿色建筑进行星级评价时/.test(e328) &&
      /表3\.2\.8对星级绿色建筑提出了更高的技术要求/.test(e328) && /tx\/c\/3\.2\.8_1\.webp/.test(e328) &&
      /class="tx-pg"/.test(e328) && /基本规定/.test(e328) && /返回首页表 1/.test(e328) &&
      !/本标准未单列本条条文说明|暂无截图|文字版|OCR/.test(e328);
    const updFiles47 = ['gb50189-scop.png'].map(function (n) {
      const fp = path.join(ROOT, 'app', 'assets', 'updates', n);
      return fs.existsSync(fp) && fs.statSync(fp).size > 20000;
    });
    const okNewCards = /class="up-card"/.test(e418) && /GB 2894-2025/.test(e418) && /GB 2894-2008/.test(e418) && /2026-03-01/.test(e418) &&
      /class="up-card"/.test(e512) && /GB 55038-2025/.test(e512) && /GB 50368-2005/.test(e512) && /2025-05-01/.test(e512) &&
      /class="up-card"/.test(e513) && /GB 2894-2025/.test(e513) && /GB 7231/.test(e513) && /第 8 章/.test(e513) &&
      /class="up-card"/.test(e525) && /GB 2894-2025/.test(e525) && /GB 55020-2021/.test(e525) && /8\.1\.9/.test(e525) &&
      /class="up-card"/.test(e614) && /GB 17761-2024/.test(e614) && /GB 17761-2018/.test(e614) && /2025-09-01/.test(e614) &&
      /class="up-card"/.test(e727) && /GB 20052-2024/.test(e727) && /2025-02-01/.test(e727) && /2 级/.test(e727) &&
      /class="up-card"/.test(e7212) && /GB 55038-2025/.test(e7212) && /GB 55020-2021/.test(e7212) && /3\.4\.3/.test(e7212) && /60%/.test(e7212) &&
      /class="up-card"/.test(e827) && /GB\/T 35626-2017/.test(e827) && /不存在 GB\/T 35626-2023/.test(e827) && /20251813-T-469/.test(e827);
    const iCard712 = e712.indexOf('class="up-card"'), iArtEnd712 = e712.indexOf('</article>'), iRule712 = e712.indexOf('exp-rule');
    const card712 = iCard712 >= 0 ? e712.slice(iCard712, iRule712 > iCard712 ? iRule712 : e712.length) : '';
    const okCard = /class="up-card"/.test(e712) && /GB 50189-2015/.test(card712) && /SCOP/.test(card712) && /表 4\.2\.12/.test(card712) &&
      /名义制冷量加权/.test(card712) && /assets\/updates\/gb50189-scop\.png/.test(card712) &&
      !/GB 55015-2021/.test(card712) && !/IPLV|\bCOP\b|APF/.test(card712) && !/gb55015-iplv/.test(card712) &&
      iCard712 > iArtEnd712 && iCard712 > 0 && iRule712 > iCard712 && updFiles47.every(Boolean) &&
      /class="up-card"/.test(e725) && /7\.2\.5/.test(e725) && /GB 19577-2024/.test(e725) && /GB 29540-2013/.test(e725) && /GB 21455-2019/.test(e725) &&
      /class="up-card"/.test(e7210) && /GB 25502-2024/.test(e7210) && /GB 25501-2019/.test(e7210) && /GB 38448-2025/.test(e7210) &&
      /assets\/updates\/gb25502-p1\.png/.test(e7210) &&
      !/up-card/.test(e711);
    const okTxShotOnly = /tx\/c\/5\.2\.11_1\.webp/.test(e5211) && /class="tx-pg"/.test(e5211) &&
      !/文字版|OCR|data-txtab|tx-text|tx-tools/.test(e5211);
    report('条文说明引用标准登记：referencedStandards 21 项（现行 13/已代替 7/未实施 1），状态/日期/条文号/replacedBy 写错能拦截；规范更新卡片在 4.1.8、5.1.2、5.1.3、5.2.5、6.1.4、7.1.2、7.2.5、7.2.7、7.2.10、7.2.12、8.2.7 条文说明页出现（7.1.2 位于条文说明与技术细则之间，只带 SCOP 截图；8.2.7 标明 2017 版现行、无 2023 版）；技术细则只保留原书截图；3.2.8 条文说明与细则可查看',
      !!(okRef && okRefNeg && okNewCards && okCard && okTxShotOnly && ok328Exp),
      JSON.stringify({ stats: s2, errs: { st: rBadStatus.errors.slice(0, 1), tgt: rNoTarget.errors.slice(0, 1), nr: rNoRepl.errors.slice(0, 1), cl: rBadClause.errors.slice(0, 1), ft: rFuture.errors.slice(0, 1), dup: rDup.errors.slice(0, 1), ny: rNoYear.errors.slice(0, 2), dt: rBadDate.errors.slice(0, 1) }, okNewCards: okNewCards, okCard: okCard, updFiles47: updFiles47, pos712: [iCard712, iArtEnd712, iRule712], txShot: okTxShotOnly, ok328Exp: ok328Exp, len: [e418.length, e512.length, e513.length, e525.length, e614.length, e712.length, e725.length, e727.length, e7210.length, e7212.length, e827.length, e711.length, e5211.length, e328.length] }));

    /* 47b. 全部条文说明按 2024 版标准原书分段，重点检查 4.1.1、末尾 9.2.10 与公式/表格条文 */
    const pv = await run(`(function(){
      var D = window.GB_DATA;
      function ex(id){ var c = D.clauses.find(function(x){ return x.id === id; }); return c ? c.ex : null; }
      function pg(id){ var c = D.clauses.find(function(x){ return x.id === id; }); return c ? c.pg : null; }
      var badQ = 0, badRet = 0, badScripts = 0;
      function scanEx(list){ (list || []).forEach(function(p){
        if (/PM2\.5|PM10|CO2|(?:^|[^A-Za-z])m3/.test(p)) badScripts++;
      }); }
      /* 文本损坏防御：数字后直接粘虚词/名词（% 或括号被吃掉）、括号不成对 */
      var badGlue = 0, badBracket = 0;
      var GLUE = /\\d(指|且|因此|建筑供暖|负荷|故|所以)/;
      function strictPlain(p){ return String(p || '').replace(/<[^>]+>/g, ''); }
      function brOk(t){
        var s = t.replace(/（\\d+）/g, '').replace(/（[a-zA-Z]）/g, '').replace(/[①②③④⑤⑥⑦⑧⑨⑩]/g, '')
          .replace(/([：；。、\\n])[1-9]）/g, '$1');
        var d = 0, ok = true;
        for (var i = 0; i < s.length; i++) {
          var ch = s.charAt(i);
          if (ch === '（') d++;
          else if (ch === '）') { d--; if (d < 0) { ok = false; break; } }
        }
        return ok && d === 0;
      }
      D.clauses.forEach(function(c){
        c.ex.forEach(function(p){ var t = strictPlain(p); if (GLUE.test(t)) badGlue++; if (!brOk(t)) badBracket++; });
      });
      D.clauses.forEach(function(c){
        c.ex.forEach(function(p){ if (p.indexOf('?') >= 0) badQ++; });
        if (!c.ex.length) badRet++;
        scanEx(c.ex);
      });
      if (D.meta && D.meta.c328) scanEx(D.meta.c328.ex);
      return {
        p411: ex('4.1.1'), p729: (ex('7.2.9') || []).length, p7210: (ex('7.2.10') || []).length,
        p717: (ex('7.2.17') || []).length, p9210: (ex('9.2.10') || []).length,
        pgs: [pg('7.2.9'), pg('7.2.10'), pg('7.2.18')], badQ: badQ, badRet: badRet, badScripts: badScripts,
        badGlue: badGlue, badBracket: badBracket,
        txt: {
          i511: (ex('5.1.1') || []).join(''), i623: (ex('6.2.3') || []).join(''),
          i6211: (ex('6.2.11') || []).join(''), i724: (ex('7.2.4') || []).join(''),
          i613: (ex('6.1.3') || []).join('')
        },
        h427: window.__gbTest.expHtml('4.2.7'),
        h7217: window.__gbTest.expHtml('7.2.17'),
        h7218: window.__gbTest.expHtml('7.2.18'),
        h822: window.__gbTest.expHtml('8.2.2'),
        h826: window.__gbTest.expHtml('8.2.6'),
        h827: window.__gbTest.expHtml('8.2.7'),
        h519: window.__gbTest.expHtml('5.1.9'),
        h521: window.__gbTest.expHtml('5.2.1'),
        h627: window.__gbTest.expHtml('6.2.7'),
        h328: window.__gbTest.expHtml('3.2.8'),
        h529: window.__gbTest.expHtml('5.2.9'),
        h5211: window.__gbTest.expHtml('5.2.11'),
        h729: window.__gbTest.expHtml('7.2.9'),
        h927: window.__gbTest.expHtml('9.2.7'),
        h924: window.__gbTest.expHtml('9.2.4')
      };
    })()`);
    const p411 = (pv && pv.p411) || [];
    const okParas = p411.length === 4 && /本条在本标准2014年版第4\.1\.2条基础上发展而来/.test(p411[1] || '') &&
      /本条对绿色建筑的场地安全提出要求/.test(p411[1] || '') && /确保符合各项安全标准/.test(p411[1] || '') &&
      /^场地的防洪设计应符合/.test(p411[2] || '') && /^本条的评价方法为/.test(p411[3] || '') &&
      pv.p729 === 6 && pv.p7210 === 5 && pv.p717 === 8 && pv.p9210 === 5 &&
      pv.pgs.join(',') === '134,135,144' && pv.badQ === 0 && pv.badRet === 0;
    const okTable = /<table class="exp-table">/.test(pv.h427 || '') &&
      /表1 部分常见的耐腐蚀、抗老化、耐久性能好的部品部件及要求/.test(pv.h427 || '') &&
      (String(pv.h427 || '').match(/<tr>/g) || []).length === 6 &&
      !/表1 部分常见的耐腐蚀[^<]*：门窗——/.test(pv.h427 || '');
    const okMoreTables =
      /新增表3 常见可再循环建筑材料/.test(pv.h7217 || '') && /rowspan="6"/.test(pv.h7217 || '') && (String(pv.h7217 || '').match(/<tr>/g) || []).length === 12 &&
      /新增表4 绿色建材应用比例计算表/.test(pv.h7218 || '') && /rowspan="12"/.test(pv.h7218 || '') && (String(pv.h7218 || '').match(/<tr>/g) || []).length === 36 &&
      /表4 年径流总量控制率对应的设计控制雨量/.test(pv.h822 || '') && /colspan="2"/.test(pv.h822 || '') && /exp-table-notes/.test(pv.h822 || '') && (String(pv.h822 || '').match(/<tr>/g) || []).length === 33 &&
      /表5 各类声环境功能区的环境噪声等效声级限值\[dB（A）\]/.test(pv.h826 || '') && /4a类/.test(pv.h826 || '') && (String(pv.h826 || '').match(/<tr>/g) || []).length === 8 &&
      /新增表5 城市环境亮度的区域划分/.test(pv.h827 || '') && /城市中心区、商业区/.test(pv.h827 || '') && (String(pv.h827 || '').match(/<tr>/g) || []).length === 3 &&
      /300m²～400m²/.test(pv.h519 || '') && !/300m2/.test(pv.h519 || '') &&
      /PM₂\.₅和PM₁₀/.test(pv.h521 || '') && /PM₁₀、PM₂\.₅、CO₂/.test(pv.h627 || '') &&
      /PM₂\.₅/.test(pv.h328 || '') && pv.badScripts === 0 &&
      /<figure class="exp-figure">/.test(pv.h529 || '') && /src="tx\/c\/5\.2\.9_fig1\.png"/.test(pv.h529 || '') &&
      /新增图1 自然通风或复合通风建筑室内舒适温度范围/.test(pv.h529 || '') &&
      /新增表2 室内平均气流速度对应的室内舒适温度上限值提高幅度/.test(pv.h529 || '') &&
      /0\.3&lt;va≤0\.6/.test(pv.h529 || '') && (String(pv.h529 || '').match(/<tr>/g) || []).length === 2 &&
      (pv.h529 || '').indexOf('exp-figure') < (pv.h529 || '').indexOf('exp-table-wrap');
    report('条文说明按 2024 版标准原书分段：4.1.1 为 4 段且第 2 段不再拆错/合并，9.2.10 完整 5 段，7.2.9/7.2.10/7.2.17 分段及页码一致，无残留 OCR 问号；4.2.7、7.2.17、7.2.18、8.2.2、8.2.6、8.2.7 表格以真正表格渲染；PM₂.₅/PM₁₀/CO₂/m³/m² 上下标统一',
      okParas && okTable && okMoreTables, JSON.stringify({ p411: p411.length, p729: pv.p729, p7210: pv.p7210, p717: pv.p717, p9210: pv.p9210, pgs: pv.pgs, badQ: pv.badQ, badRet: pv.badRet, badScripts: pv.badScripts, table: okTable, more: okMoreTables }));
    const okFormula =
      /<span class="fml-body"><i>S<\/i><sub>z<\/sub> = <i>S<\/i><sub>z0<\/sub> × <i>η<\/i><\/span>/.test(pv.h5211 || '') &&
      /<span class="fml-no">\(1\)<\/span>/.test(pv.h5211 || '') &&
      !/Ssz|<i>S<\/i><sub>z<\/sub> × <i>η<\/i>/.test(pv.h5211 || '') &&
      /<span class="frac">/.test(pv.h729 || '') && /<i>E<\/i><sub>rd,i<\/sub>/.test(pv.h729 || '') &&
      /<span class="fml-no">（新增 1）<\/span>/.test(pv.h729 || '') && !/Ea,i/.test(pv.h729 || '') &&
      /<span class="fml-no">（新增 2）<\/span>/.test(pv.h7218 || '') && /<span class="fml-no">（新增 3）<\/span>/.test(pv.h7218 || '') &&
      /<span class="frac">/.test(pv.h927 || '') && /<i>R<\/i><sub>C<\/sub>/.test(pv.h927 || '') &&
      /<span class="fml-no">\(4\)<\/span>/.test(pv.h927 || '') && !/Rc =/.test(pv.h927 || '') &&
      /绿容率 = ［∑/.test(pv.h924 || '') &&
      !/&lt;(?:i|sub|sup)&gt;/.test((pv.h5211 || '') + (pv.h729 || '') + (pv.h7218 || '') + (pv.h927 || ''));
    report('公式条文按规范上下标、独立公式行与编号右对齐渲染（5.2.11、7.2.9、7.2.18、9.2.4、9.2.7）',
      okFormula, JSON.stringify({ f5211: /<span class="fml-body">/.test(pv.h5211 || ''), frac729: /<span class="frac">/.test(pv.h729 || ''), frac927: /<span class="frac">/.test(pv.h927 || ''), rawTag: /&lt;(?:i|sub|sup)&gt;/.test((pv.h5211 || '') + (pv.h729 || '')) }));
    const tx = (pv && pv.txt) || {};
    const okTextDamage =
      /房间总数的5%，且每个单体建筑不少于3间/.test(tx.i511 || '') &&
      /不低于10%（指配建到位的电动汽车充电桩）/.test(tx.i623 || '') &&
      /达到100%，因此对与用水人数/.test(tx.i6211 || '') &&
      /每提升5%，建筑供暖空调负荷/.test(tx.i724 || '') && /2%～3%，因此对第2款/.test(tx.i724 || '') &&
      /不少于总停车数1%的无障碍机动车停车位/.test(tx.i613 || '') && /不少于总停车数2%的无障碍机动车停车位/.test(tx.i613 || '') &&
      pv.badGlue === 0 && pv.badBracket === 0;
    report('条文说明无数字粘连（% / 括号被吃掉）且括号全部成对：5.1.1、6.2.3、6.2.11、7.2.4、6.1.3 已按标准原文补全',
      okTextDamage, JSON.stringify({ badGlue: pv.badGlue, badBracket: pv.badBracket, i623: (tx.i623 || '').indexOf('10%（指') >= 0 }));
  } catch (e) { report('条文说明引用标准登记回归', false, String(e && e.message || e)); }

  /* 48. 深圳绿色专篇（设计阶段）：项目概况识别、基本规定自动取值、评价要点→技术措施、模板填充、导出 IPC */
  try {
    const tplPath = path.join(ROOT, 'desktop', 'assets', 'shenzhen-zhuangpian.docx');
    const szEng = require('../desktop/shenzhen-engine.js');
    const JSZip = require('../desktop/lib/jszip.min.js');
    const descTxt = '项目名称：测试项目A\n项目地址：深圳市南山区科技园1号\n建设现状：新建建筑\n投资类型：政府投资\n' +
      '建筑类型：公共建筑\n项目用地面积：1.2万㎡\n总建筑面积：36000㎡\n其中地上建筑面积：30000㎡\n地下建筑面积：6000㎡\n' +
      '地上16层，地下2层，建筑高度58.5m，地下深度9.6m\n绿色建筑建设目标：二星级\n外窗气密性能8级\n平均日生活用水量3.5';
    const szApp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var loc = T.szExtractDesc(${JSON.stringify(descTxt)});
      var n = T.szApplyDesc(loc);
      var proj0 = T.szData().project || {};
      var proj0Type = Object.keys(proj0).length ? proj0.type : 'EMPTY';
      T.szApplyDesc({ type: '住宅建筑' });
      T.szZ().areaTotal = '';
      var s724 = window.__gbSt('7.2.4'); s724.ev = s724.ev || {}; s724.ev.t1_1_9_1 = '12'; s724.ev.t1_2_9_1 = '10';
      s724.tb724 = ['main']; s724.ev.t3_3_2_2 = '15.2';
      var s527 = window.__gbSt('5.2.7'); s527.ev = s527.ev || {}; s527.ev.t3_1_4_1 = '52'; s527.ev.t3_2_4_1 = '50'; s527.ev.t3_3_4_1 = '58';
      s527.mt = s527.mt || {}; s527.mt[0] = true;
      s527.att = [['02 建筑设计/施工图', '建筑设计总说明', '建施-1-01']];
      var s728 = window.__gbSt('7.2.8'); s728.ev = s728.ev || {};
      s728.ev.t2_name = '1栋'; s728.ev.t2_0_3_1 = '60'; s728.ev.t2_1_3_1 = '25'; s728.ev.t2_2_3_1 = '85'; s728.ev.m1_0 = '20';
      s728.ev.g728_g1_name = '2栋'; s728.ev.g728_g1_pct = '13.3'; s728.ev.g728_g1_2_3_1 = '75';
      s728.tb728 = ['main', 'g1'];
      var nar728 = T.szNarrative('7.2.8');
      var s7218 = window.__gbSt('7.2.18'); s7218.ev = s7218.ev || {}; s7218.ev.m5_0 = '60';
      var s927 = window.__gbSt('9.2.7'); s927.ev = s927.ev || {}; s927.ev.m4_0 = '25.3';
      var s7210 = window.__gbSt('7.2.10'); s7210.ev = s7210.ev || {};
      [['坐便器','2级'],['淋浴器','1级'],['洗面器水嘴','1级'],['厨房水嘴','1级'],['小便器','1级']].forEach(function (r, i) {
        s7210.ev['t10_' + i + '_0_1'] = r[0]; s7210.ev['t10_' + i + '_4_1'] = r[1];
      });
      var s521 = window.__gbSt('5.2.1'); s521.ev = s521.ev || {};
      s521.ev.t2_1_0_1 = '卧室'; s521.ev.t2_1_1_1 = '0.1'; s521.ev.t2_1_3_1 = '0.05'; s521.ev.t2_1_5_1 = '0.02';
      s521.ev.t2_1_7_1 = '0.5'; s521.ev.t2_1_9_1 = '250'; s521.ev.t3_1_0_1 = '卧室';
      s521.ev.t3_1_1_1 = '20'; s521.ev.t3_1_2_1 = '40';
      var nar521 = T.szNarrative('5.2.1');
      var ev521save = Object.assign({}, s521.ev);
      s521.ev.t2_1_1_1 = '0.3';
      var nar521Over = T.szNarrative('5.2.1');
      s521.ev = Object.assign({}, ev521save, { t3_1_1_1: '30' });
      var nar521PMOver = T.szNarrative('5.2.1');
      s521.ev = ev521save;
      var d = T.szData();
      T.szApplyDesc({ type: '公共建筑' });
      var s527p = window.__gbSt('5.2.7'); s527p.ev = s527p.ev || {};
      s527p.ev.t3_4_4_1 = '≥30dB'; s527p.ev.t3_5_4_1 = '高于国标3dB'; s527p.ev.t3_6_4_1 = '高于国标3dB'; s527p.ev.t3_7_4_1 = '≤65dB';
      var pubNar = T.szNarrative('5.2.7');
      var pubData = T.szData();
      T.szApplyDesc({ type: '住宅建筑' });
      var s724s = window.__gbSt('7.2.4'), ev724save = Object.assign({}, s724s.ev || {});
      s724s.ev = Object.assign({}, ev724save, { t3_3_2_2: '' });
      var nar724envOnly = T.szNarrative('7.2.4');
      s724s.ev = Object.assign({}, ev724save, { t1_1_9_1: '', t1_2_9_1: '' });
      s724s.tb724 = ['main', 'g1'];
      var nar724loadOnly = T.szNarrative('7.2.4');
      s724s.ev = Object.assign({}, ev724save, { t3_H_0_1: '1栋', g724_g1_3_2_2: '20', g724_g1_name: '2栋' });
      var nar724multi = T.szNarrative('7.2.4');
      s724s.tb724 = ['main']; s724s.ev = ev724save;
      return { loc: loc, n: n, z: T.szZ(), proj0Type: proj0Type, proj: d.project, basic: d.basic, pollutantRow: d.pollutantRow,
        chapters: d.chapters, clauses: d.clauses, basicMeasures: d.basicMeasures,
        nar724: T.szNarrative('7.2.4'), nar724envOnly: nar724envOnly, nar724loadOnly: nar724loadOnly, nar724multi: nar724multi, nar527: T.szNarrative('5.2.7'),
        nar728: nar728, nar7210: T.szNarrative('7.2.10'), nar521: nar521, nar521Over: nar521Over, nar521PMOver: nar521PMOver,
        nar411: T.szNarrative('4.1.1'), nar616: T.szNarrative('6.1.6'), nar751: T.szNarrative('7.1.5'),
        pubNar: pubNar, pubBasic3: (pubData.basicMeasures && pubData.basicMeasures['3'] && pubData.basicMeasures['3'].measure) || '',
        mats527: (d.clauses['5.2.7'] && d.clauses['5.2.7'].materials) || [],
        auto: T.szAutoBasic() };
    })()`);
    const locOk = szApp && szApp.loc && szApp.loc.landArea === '12000' && szApp.loc.areaTotal === '36000' &&
      szApp.loc.areaAbove === '30000' && szApp.loc.areaBelow === '6000' && szApp.loc.floorsAbove === '16' &&
      szApp.loc.floorsBelow === '2' && szApp.loc.height === '58.5' && szApp.loc.depth === '9.6' &&
      szApp.loc.greenTarget === '二星级' && szApp.loc.airTight === '8' && szApp.loc.dailyWater === '3.5';
    const projOk = szApp && szApp.n >= 15 && szApp.proj && Object.keys(szApp.proj).length === 0 && szApp.proj0Type === 'EMPTY';
    const b = (szApp && szApp.basic) || {};
    const basicOk = b.envelopeImprove === '10' && b.loadReduce === '15.2' && b.wallAir === '52' &&
      b.slabAir === '50' && b.slabImpact === '58' && b.carbon === '25.3' && b.greenMat === '60' &&
      b.energyIdx === '85' && b.waterGrade === '2' && b.airTight === '8' && b.dailyWater === '3.5';
    const pollOk = Array.isArray(szApp && szApp.pollutantRow) && szApp.pollutantRow.join('|') === '卧室|0.1|0.05|0.02|0.5|250|0.02';
    const narOk = szApp && /围护结构热工性能提高比例为10%/.test(szApp.nar724 || '') &&
      /建筑供暖空调负荷降低比例为15\.2%/.test(szApp.nar724 || '') && !/体形系数/.test(szApp.nar724 || '') &&
      /围护结构热工性能提高比例为10%/.test(szApp.nar724envOnly || '') &&
      !/负荷降低|15\.2/.test(szApp.nar724envOnly || '') &&
      /建筑供暖空调负荷降低比例为15\.2%/.test(szApp.nar724loadOnly || '') &&
      !/围护结构热工/.test(szApp.nar724loadOnly || '') &&
      /1栋建筑供暖空调负荷降低比例为15\.2%；2栋建筑供暖空调负荷降低比例为20%/.test(szApp.nar724multi || '') &&
      /1栋供暖空调系统能耗为60kWh\/\(m2·a\)；照明系统能耗为25kWh\/\(m2·a\)；单位面积全年总能耗为85kWh\/\(m2·a\)；建筑能耗降低幅度为20%/.test(szApp.nar728 || '') &&
      /2栋单位面积全年总能耗为75kWh\/\(m2·a\)；建筑能耗降低幅度为13\.3%/.test(szApp.nar728 || '') &&
      ((szApp.nar728 || '').match(/建筑能耗降低幅度/g) || []).length === 2 &&
      /52dB/.test(szApp.nar527 || '') && /50dB/.test(szApp.nar527 || '') && /58dB/.test(szApp.nar527 || '') &&
      !/项目情况/.test(szApp.nar527 || '') &&
      /外围护结构空气声隔声性能为≥30dB/.test(szApp.pubNar || '') &&
      /隔墙两侧房间之间空气声隔声性能为高于国标3dB/.test(szApp.pubNar || '') &&
      /楼板上下房间之间空气声隔声性能为高于国标3dB/.test(szApp.pubNar || '') &&
      /楼板撞击声隔声性能为≤65dB/.test(szApp.pubNar || '') &&
      /住宅建筑卧室分户墙/.test(szApp.pubNar || '') === false &&
      szApp.pubBasic3 === '' &&
      /采用坐便器、淋浴器、洗面器水嘴、厨房水嘴、小便器节水器具/.test(szApp.nar7210 || '') &&
      /淋浴器、洗面器水嘴、厨房水嘴、小便器采用1级/.test(szApp.nar7210 || '') &&
      /坐便器采用2级/.test(szApp.nar7210 || '') &&
      /用水效率等级达到2级/.test(szApp.nar7210 || '') === false &&
      /最不利房间（卧室）主要空气污染物浓度为氨 0\.1mg\/m³、甲醛 0\.05mg\/m³、苯 0\.02mg\/m³、TVOC 0\.5mg\/m³、氡 250Bq\/m³/.test(szApp.nar521 || '') &&
      /较GB\/T 18883规定限值降低10%以上，满足标准5\.2\.1条第1款降低10%的要求/.test(szApp.nar521 || '') &&
      /PM2\.5年均浓度为20μg\/m³、PM10年均浓度为40μg\/m³/.test(szApp.nar521 || '') &&
      /均满足标准5\.2\.1条第2款限值要求/.test(szApp.nar521 || '') &&
      /其中氨超过GB\/T 18883规定限值，不满足标准5\.2\.1条第1款要求/.test(szApp.nar521Over || '') &&
      /其中PM2\.5超过标准限值，不满足标准5\.2\.1条第2款要求/.test(szApp.nar521PMOver || '') &&
      /场地选址避开/.test(szApp.nar411 || '') && !/以上皆无/.test(szApp.nar411 || '') &&
      /设置信息网络系统/.test(szApp.nar616 || '') && !/^(是|否)。?$/.test(szApp.nar616 || '') &&
      /独立分项计量/.test(szApp.nar751 || '') &&
      Array.isArray(szApp.mats527) && szApp.mats527.some(function (x) { return /设计图纸（建筑设计总说明 建施-1-01）/.test(x); });
    const bmOk = szApp && szApp.basicMeasures && szApp.basicMeasures['2'] && /15\.2/.test(szApp.basicMeasures['2'].measure || '') &&
      szApp.basicMeasures['3'] && /52/.test(szApp.basicMeasures['3'].measure || '') && szApp.basicMeasures['11'];
    report('深圳专篇：建筑说明本机提取项目概况、只填空不覆盖、5.2.1 最不利房间/5.2.7 隔声/7.2.4 负荷等自动取数、参考示例专篇写法生成技术措施与证明材料',
      !!(locOk && projOk && basicOk && pollOk && narOk && bmOk),
      JSON.stringify({ locOk, projOk, basicOk, pollOk, narOk, bmOk, loc: szApp && szApp.loc, basic: b, poll: szApp && szApp.pollutantRow,
        nar724: szApp && szApp.nar724, nar724envOnly: szApp && szApp.nar724envOnly, nar724loadOnly: szApp && szApp.nar724loadOnly, nar724multi: szApp && szApp.nar724multi, nar728: szApp && szApp.nar728, nar527: szApp && szApp.nar527, nar7210: szApp && szApp.nar7210, nar521: szApp && szApp.nar521, nar521Over: szApp && szApp.nar521Over, nar521PMOver: szApp && szApp.nar521PMOver, mats527: szApp && szApp.mats527,
        pubNar: szApp && szApp.pubNar, pubBasic3: szApp && szApp.pubBasic3 }));

    /* 给模板填充准备一份与前端输出同构的数据 */
    const clausesData = {};
    if (szApp && szApp.nar527) clausesData['5.2.7'] = { measure: szApp.nar527, materials: (szApp.mats527 || []).concat(['隔声性能分析报告']) };
    if (szApp && szApp.nar724) clausesData['7.2.4'] = { measure: szApp.nar724, materials: ['节能计算书'] };
    clausesData['4.1.1'] = { measure: '场地选址安全，无危险源。', materials: ['场地地形图'] };
    const engData = {
      project: szApp.proj, basic: szApp.basic,
      summary: { q: 75.5, finalStar: 2, allCtl: true, ctlN: 0, ctlPending: 0 }, hasData: true,
      chapters: szApp.chapters,
      scores: { '4.2.1': 10, '7.2.4': 10, '7.2.10': 7, '9.2.2': 10 },
      clauses: clausesData, basicMeasures: szApp.basicMeasures, pollutantRow: szApp.pollutantRow
    };
    const tplBuf = fs.readFileSync(tplPath);
    const engRes = await szEng.fillBuffer(tplBuf, engData);
    const outZip = await JSZip.loadAsync(engRes.buf);
    const outXml = await outZip.file('word/document.xml').async('string');
    const tplZip = await JSZip.loadAsync(tplBuf);
    const tplXml = await tplZip.file('word/document.xml').async('string');
    const txtOf = (seg) => {
      let o = '';
      for (const m of seg.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) o += m[1];
      return o.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    };
    const paras = [...outXml.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => txtOf(m[0]));
    const tplParas = [...tplXml.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => txtOf(m[0]));
    const frontRe = /^\s*[1-9]\.\s*(项目名称|项目地址|建设现状|投资类型|建筑类型|项目用地面积|项目建筑面积|建筑层数|绿色建筑建设目标)/;
    const frontKeep = tplParas.every((x, i) => !frontRe.test(x) || paras[i] === x);
    const tpls = [...tplXml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
    const tbls = [...outXml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
    const untouched = [0].concat(Array.from({ length: 27 }, (_, i) => i + 1), Array.from({ length: 10 }, (_, i) => i + 36));
    const keepOk = tpls.length === tbls.length && untouched.every(i => tpls[i] === tbls[i]);
    const pjOk = frontKeep && paras.some(x => /总得分/.test(x) && x.includes('75.5')) &&
      !paras.some(x => x.includes('1.项目名称：测试项目A')) &&
      !paras.some(x => /^\s*2\.\s*项目地址[：:]\s*深圳市/.test(x)) &&
      parapBasicOk(paras);
    function parapBasicOk(list) {
      return list.some(x => x.includes('技术措施说明') && /15\.2/.test(x)) &&
        list.some(x => x.includes('技术措施说明') && /52/.test(x)) &&
        list.some(x => x.includes('技术措施说明') && x.includes('场地选址安全'));
    }
    const selfTxt = txtOf(tbls[28] || ''), pollTxt = txtOf(tbls[29] || ''), score4 = txtOf(tbls[30] || '');
    const pollGrid = szEng._test.tableGrid(tbls[29] || '');
    const pollLastRow = pollGrid[pollGrid.length - 1] || [];
    const tblOk = /75\.5/.test(selfTxt) && /60/.test(selfTxt) && /二星级/.test(paras.join('')) &&
      /0\.1/.test(pollTxt) && /0\.02/.test(pollTxt) && /4\.2\.1/.test(score4) &&
      JSON.stringify(pollLastRow) === JSON.stringify(['卧室', '0.1', '0.05', '0.02', '0.5', '250', '0.02']);
    const tickCnt = (outXml.match(/☑/g) || []).length;
    const stOk = engRes.stats && engRes.stats.selfEval === true && engRes.stats.scoreTables === 6 &&
      engRes.stats.pollutantTable === true && engRes.stats.clausesFilled >= 3 && engRes.stats.proofsTicked >= 2 &&
      engRes.stats.project === 1 && engRes.stats.basic >= 10 && engRes.stats.basicMeasures >= 2 && tickCnt >= 3;
    const detailOk = paras.some(x => /☑设计图纸（建筑设计总说明 建施-1-01）/.test(x)) &&
      !paras.some(x => /☑设计图纸（图纸名称、图号）/.test(x) && /52dB/.test(paras.join('')));
    report('深圳专篇模板填充：项目概况 1~9、自评表/6 张评分表/污染物表、基本规定、条文技术措施与证明材料勾选（附图名图号）；节能/增量/装配式/超低能耗原样保留',
      !!(keepOk && pjOk && tblOk && stOk && detailOk),
      JSON.stringify({ keepOk, pjOk, tblOk, stOk, detailOk, stats: engRes.stats, tickCnt, tplTables: tpls.length, outTables: tbls.length,
        proofSample: paras.filter(x => x.indexOf('证明材料') === 0).slice(0, 8) }));

    /* 导出按钮 + 顶栏入口 + IPC 数据形状 */
    let szCaptured = null;
    szExportMock = async (payload) => {
      szCaptured = payload;
      const r2 = await szEng.fillBuffer(tplBuf, payload.data || {});
      return { ok: true, path: path.join(PROFILE, '绿色专篇.docx'), stats: r2.stats };
    };
    const ui48 = await run(`(function(){
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      var menu = document.getElementById('exportMenu');
      var items = menu ? Array.prototype.map.call(menu.querySelectorAll('[data-export]'), function (x) { return x.getAttribute('data-export'); }) : [];
      var oldTop = !!document.getElementById('btnShenzhen') || !!document.getElementById('btnReview');
      var btn = document.getElementById('btnReport');
      if (btn) btn.click();
      var opened = menu && !menu.hidden;
      var item = menu && menu.querySelector('[data-export="shenzhen"]');
      if (item) item.click();
      var card = document.getElementById('szCard');
      var heroCards = document.querySelectorAll('#view .hero > .card');
      var scoreRight = heroCards.length === 2 && heroCards[1].contains(document.getElementById('bigQ'));
      var szInputs = Array.prototype.map.call(document.querySelectorAll('#view [data-sz]'), function (x) { return x.getAttribute('data-sz'); });
      var hasBizhuan = !!document.querySelector('h2') && Array.prototype.some.call(document.querySelectorAll('#view h2'), function (h) { return /深圳专篇补充资料/.test(h.textContent || ''); });
      var beforeScene = false;
      var cardNow = document.getElementById('szCard');
      var sceneHd = Array.prototype.filter.call(document.querySelectorAll('#view .card-hd h2'), function (h) { return /二、项目效果图/.test(h.textContent || ''); })[0];
      if (cardNow && sceneHd) beforeScene = !!(cardNow.compareDocumentPosition(sceneHd) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { oldTop: oldTop, items: items, hasBtn: !!btn, opened: !!opened, closed: menu && menu.hidden, hasCard: !!card,
        scoreRight: scoreRight, hasSzInputs: szInputs.length > 0, szInputs: szInputs, hasBizhuan: hasBizhuan, beforeScene: beforeScene,
        hasDescBtn: !!document.getElementById('btnSzDesc') };
    })()`);
    await new Promise(r => setTimeout(r, 1200));
    szExportMock = null;
    const capOk = szCaptured && szCaptured.data && szCaptured.data.project &&
      Object.keys(szCaptured.data.project).length === 0 && /绿色专篇/.test(szCaptured.fileName || '') &&
      Array.isArray(szCaptured.data.pollutantRow) && szCaptured.data.pollutantRow.length === 7;
    report('深圳专篇导出入口：首页补充资料卡只保留 4 个手填字段且位于效果图前、无上传识别按钮，总得分卡在右，导出入口仍在顶栏菜单，项目概况留空，选择后调用 export-shenzhen IPC',
      !!(ui48 && !ui48.oldTop && ui48.hasBtn && ui48.opened && ui48.closed && ui48.hasCard && ui48.scoreRight && ui48.hasSzInputs && ui48.hasBizhuan && ui48.beforeScene &&
        ui48.szInputs.join(',') === 'areaAbove,areaBelow,areaTotal,dailyWater' && !ui48.hasDescBtn &&
        ui48.items && ui48.items.indexOf('self') >= 0 && ui48.items.indexOf('shenzhen') >= 0 && ui48.items.indexOf('review') >= 0 && ui48.items.indexOf('all') >= 0 && capOk),
      JSON.stringify({ ui48, capOk, keys: szCaptured && szCaptured.data ? Object.keys(szCaptured.data) : null }));
  } catch (e) { report('深圳绿色专篇（设计阶段）回归', false, String(e && e.stack || e)); }

  /* 49. 国家绿色建筑施工图审查报告：封面、2.1 自评得分、3.1~3.6 得分标题和条文表、导出入口 */
  try {
    const rvTplPath = path.join(ROOT, 'desktop', 'assets', 'green-review-report.docx');
    const rvEng = require('../desktop/review-engine.js');
    const JSZip = require('../desktop/lib/jszip.min.js');
    const rvApp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var Z = T.szZ(); Z.areaAbove = '30000'; Z.areaBelow = '6000'; Z.areaTotal = '';
      T.rvSetProj({ name: '测试项目A', builder: '测试建设单位', partners: ['测试设计研究院', '测试咨询公司'].join(String.fromCharCode(10)), reviewUnit: '测试审图公司',
        type: '公共建筑', level: '二星级' });
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      function setQ(id, val) { var st = window.__gbSt(id); st.q = val; st.ql = 'q'; }
      setQ('4.2.2', 15); setQ('5.2.1', 12); setQ('7.2.4', 10); setQ('9.2.2', 22);
      var tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5ZkAAAAASUVORK5CYII=';
      var list = T.docList(), activeI = 0;
      for (var di = 0; di < list.length; di++) if (list[di].active) activeI = list[di].i;
      T.imageTo(activeI, 1, tinyPng, '项目效果图.png');
      var d = T.rvData();
      var pList = document.querySelector('.mf-list[data-mf="partners"]');
      var pField = pList && pList.closest('.field');
      var ruAfterPartners = !!(pField && pField.nextElementSibling && pField.nextElementSibling.querySelector('[data-p="reviewUnit"]'));
      return { d: d, totals: T.totals(), hasApi: typeof window.GBApi.exportReview === 'function',
        tinyPng: tinyPng,
        hasCard: !!document.getElementById('rvCard'), hasRvInputs: document.querySelectorAll('[data-rv]').length,
        hasTop: !!document.getElementById('btnReview'),
        hasBtn: !!document.getElementById('btnReviewExport'),
        hasReviewUnit: !!document.querySelector('#view [data-p="reviewUnit"]'), ruAfterPartners: ruAfterPartners };
    })()`);
    const rvD = rvApp && rvApp.d || {};
    const rvPartnerExp = ['测试设计研究院', '测试咨询公司'].join('\n');
    const rvDataOk = !!(rvApp && rvApp.hasApi && rvD.effectImage === rvApp.tinyPng && rvD.cover &&
      rvD.cover.name === '测试项目A' && rvD.cover.builder === '测试建设单位' &&
      rvD.cover.partners === rvPartnerExp && !('designUnit' in rvD.cover) && !('consultUnit' in rvD.cover) &&
      rvD.cover.reviewUnit === '测试审图公司' && rvD.cover.star === 2 &&
      rvD.project && rvD.project.typeKey === 'p' && rvD.project.areaText === '地上30000m2，地下6000m2' &&
      rvD.summary && rvD.summary.base === 400 && rvD.summary.q === 45.9 && rvD.summary.bonus === 22 &&
      rvD.chapters && rvD.chapters['4'] === 15 && rvD.chapters['5'] === 12 && rvD.chapters['6'] === 0 &&
      rvD.chapters['7'] === 10 && rvD.chapters['8'] === 0 && rvD.chapters['9'] === 22 &&
      rvD.clauses && rvD.clauses['4.1.1'] && rvD.clauses['4.1.1'].kind === 'control' && rvD.clauses['4.1.1'].status === 'y' &&
      rvD.clauses['4.2.2'] && rvD.clauses['4.2.2'].score === 15 && rvD.clauses['6.2.10'].kind === 'preNo' &&
      rvD.clauses['9.2.8'].kind === 'preNo' && rvD.clauses['9.2.2'].kind === 'bonus' && rvD.clauses['9.2.2'].score === 22);
    report('审查报告：读取当前项目生成封面/2.1 得分/各章得分/条文状态与分值，加分项和“/”不参评项正确区分',
      rvDataOk, JSON.stringify({ cover: rvD.cover, project: rvD.project, summary: rvD.summary, chapters: rvD.chapters,
        cl: rvD.clauses && { c411: rvD.clauses['4.1.1'], c422: rvD.clauses['4.2.2'], c6210: rvD.clauses['6.2.10'], c928: rvD.clauses['9.2.8'], c922: rvD.clauses['9.2.2'] } }));

    const rvTpl = fs.readFileSync(rvTplPath);
    const rvRes = await rvEng.fillBuffer(rvTpl, rvD);
    const rvZip = await JSZip.loadAsync(rvRes.buf);
    const rvXml = await rvZip.file('word/document.xml').async('string');
    const rvTxtOf = (seg) => {
      let o = '';
      for (const m of seg.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) o += m[1];
      return o.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    };
    const rvParas = [...rvXml.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => rvTxtOf(m[0]));
    const rvAll = rvParas.join('\n');
    const rvTbls = [...rvXml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
    const rvRowsOf = (tbl) => [...tbl.matchAll(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g)].map(rm =>
      [...rm[0].matchAll(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g)].map(cm => rvTxtOf(cm[0]).replace(/\s+/g, ' ').trim()));
    const rvCoverRows = rvRowsOf(rvTbls[0]), rvSumRows = rvRowsOf(rvTbls[1]);
    const rvCoverRowRaws = rvTbls[0].match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
    const rvCoverRow2Raw = rvCoverRowRaws[2] || '';
    const rvR31 = rvRowsOf(rvTbls[3]), rvR33 = rvRowsOf(rvTbls[5]), rvR34 = rvRowsOf(rvTbls[6]), rvR36 = rvRowsOf(rvTbls[8]);
    const rvFindRow = (rows, id) => rows.find(r => r[1] === id) || [];
    const r41 = rvFindRow(rvR31, '4.1.1'), r421 = rvFindRow(rvR31, '4.2.1'), r422 = rvFindRow(rvR31, '4.2.2');
    const r6210 = rvFindRow(rvR33, '6.2.10'), r928 = rvFindRow(rvR36, '9.2.8'), r922 = rvFindRow(rvR36, '9.2.2');
    const rvCoverOk = rvTxtOf(rvTbls[0]).includes('测试项目A') &&
      rvCoverRows.length === 5 && !rvCoverRows.some(r => /设计单位名称|咨询单位名称/.test(r.join(''))) &&
      rvCoverRows.some(r => /参与单位名称/.test(r.join('')) && r.join('').includes('测试设计研究院') && r.join('').includes('测试咨询公司')) &&
      rvCoverRow2Raw.includes('<w:br/>') && rvCoverRow2Raw.includes('<w:vAlign w:val="top"/>') &&
      /<w:top w:w="100" w:type="dxa"\/>/.test(rvCoverRow2Raw) &&
      rvTxtOf(rvTbls[0]).includes('测试审图公司') &&
      rvCoverRows.some(r => /申报星级/.test(r.join('')) && r.join('').includes('□一星☑二星□三星')) &&
      rvTxtOf(rvTbls[1]).includes('测试建设单位') && rvTxtOf(rvTbls[1]).includes('地上30000m2，地下6000m2') &&
      rvTxtOf(rvTbls[1]).includes('☑居建') === false && rvTxtOf(rvTbls[1]).includes('☑公建') &&
      rvTxtOf(rvTbls[1]).includes('☑设计预评价□竣工评价') && rvTxtOf(rvTbls[1]).includes('□一星级☑二星级□三星级');
    const rvSumOk = rvSumRows[9] && rvSumRows[9].join('|').includes('400|15|12|0|10|0') &&
      rvSumRows[10] && rvSumRows[10].join('|').includes('加分项') && rvSumRows[10].slice(-1)[0] === '22' &&
      rvSumRows[12] && rvSumRows[12].slice(-1)[0] === '45.9';
    const rvHeadOk = (rvAll.match(/自评实际得分（Q[1-5A](?:实)?）：/g) || []).length === 6 &&
      rvParas.some(x => x.includes('自评实际得分（Q1实）：15 总分：100')) &&
      rvParas.some(x => x.includes('自评实际得分（QA）：22 总分：100'));
    const rvClauseOk = r41.length >= 8 && r41[5] === '满足' && r41[6] === '满足' &&
      r421.length >= 8 && r421[5] === '0' && r421[6] === '0' &&
      r422.length >= 9 && r422[6] === '15' && r422[7] === '15' &&
      r6210.length >= 9 && r6210[6] === '/' && r6210[7] === '/' &&
      r928.length >= 9 && r928[6] === '/' && r928[7] === '/' &&
      r922.length >= 8 && r922[5] === '22' && r922[6] === '22';
    const rvStaleOk = !rvAll.includes('深圳市第三十六高级中学') && !rvAll.includes('深圳市宝安区建筑工务署') && !rvAll.includes('74.7');
    const rvStatsOk = rvRes.stats && rvRes.stats.cover >= 1 && rvRes.stats.summary === 1 && rvRes.stats.chapterHeadings === 6 &&
      rvRes.stats.clauseTables === 6 && rvRes.stats.controls >= 40 && rvRes.stats.preNo >= 5 && rvRes.stats.scoreRows >= 1 &&
      rvRes.stats.effectImage === true;
    const rvMedia = Object.keys(rvZip.files).filter(n => /^word\/media\/review_effect_/.test(n));
    const rvDateI = rvXml.indexOf(rvD.dateLabel || '');
    const rvDatePict = rvDateI >= 0 ? rvXml.lastIndexOf('<w:pict>', rvDateI) : -1;
    const rvDateBrk = rvDateI >= 0 ? rvXml.indexOf('<w:br w:type="page"/>', rvDateI) : -1;
    const rvDateOk = rvDateI >= 0 && rvDatePict >= 0 && rvDateBrk >= 0 && rvDateI - rvDatePict < 8000 &&
      rvDateBrk - rvDateI < 2000 &&
      rvXml.slice(rvDatePict, rvDateI).includes('position-horizontal:center');
    const rvRels = await rvZip.file('word/_rels/document.xml.rels').async('string');
    const rvCt = await rvZip.file('[Content_Types].xml').async('string');
    const rvVerifyOk = (await require('../desktop/docx-engine').verifyDocx(rvRes.buf, { newMedia: rvMedia })).ok === true;
    const rvEmbed = rvMedia.length === 1 && rvMedia[0].endsWith('.png') &&
      /<w:drawing[\s\S]*?r:embed="rId\d+"/.test(rvTbls[2]) && /<wp:extent\b/.test(rvTbls[2]) &&
      rvRels.includes('Target="media/review_effect_') && /Extension="png"/i.test(rvCt) && rvVerifyOk;
    const rvNoImgRes = await rvEng.fillBuffer(rvTpl, Object.assign({}, rvD, { effectImage: '' }));
    const rvNoImgResOk = rvNoImgRes && rvNoImgRes.stats && rvNoImgRes.stats.effectImage === false &&
      !Object.keys((await JSZip.loadAsync(rvNoImgRes.buf)).files).some(n => /review_effect_/.test(n));
    report('审查报告模板填充：封面单位/星级、2.1 得分表、3.1~3.6 章标题与条文自评/审查结论，第1张项目效果图写入 2.2，无图时留空且无残留示例数据',
      !!(rvDataOk && rvCoverOk && rvSumOk && rvHeadOk && rvClauseOk && rvStaleOk && rvStatsOk && rvEmbed && rvNoImgResOk && rvDateOk),
      JSON.stringify({ rvCoverOk, rvSumOk, rvHeadOk, rvClauseOk, rvStaleOk, rvStatsOk, rvEmbed, rvNoImgResOk, rvDateOk, stats: rvRes.stats,
        media: rvMedia, rows: { r41, r421, r422, r6210, r928, r922 }, sum10: rvSumRows[10], sum13: rvSumRows[12], q1: rvParas.filter(x => x.includes('Q1实')) }));

    let rvCaptured = null;
    rvExportMock = async (payload) => {
      rvCaptured = payload;
      const r2 = await rvEng.fillBuffer(rvTpl, payload.data || {});
      return { ok: true, path: path.join(PROFILE, '绿色建筑施工图审查报告.docx'), stats: r2.stats };
    };
    const rvUi = await run(`(function(){
      var hasOldTop = !!document.getElementById('btnReview');
      var hasCard = !!document.getElementById('rvCard');
      var hasRvInputs = document.querySelectorAll('[data-rv]').length;
      var pList = document.querySelector('.mf-list[data-mf="partners"]');
      var pField = pList && pList.closest('.field');
      var ruAfterPartners = !!(pField && pField.nextElementSibling && pField.nextElementSibling.querySelector('[data-p="reviewUnit"]'));
      var menu = document.getElementById('exportMenu');
      var btn = document.getElementById('btnReport');
      if (btn) btn.click();
      var item = menu && menu.querySelector('[data-export="review"]');
      if (item) item.click();
      return { hasOldTop: hasOldTop, hasCard: hasCard, hasRvInputs: hasRvInputs,
        hasReviewUnit: !!document.querySelector('#view [data-p="reviewUnit"]'), ruAfterPartners: ruAfterPartners,
        hasBtn: !!btn, hasItem: !!item, closed: menu && menu.hidden };
    })()`);
    await new Promise(r => setTimeout(r, 1000));
    rvExportMock = null;
    const rvCapPartners = (rvCaptured && rvCaptured.data && rvCaptured.data.cover && rvCaptured.data.cover.partners) || '';
    const rvCapOk = rvCaptured && rvCaptured.data && rvCaptured.data.cover &&
      rvCaptured.data.cover.name === '测试项目A' &&
      rvCapPartners.split('\n').indexOf('测试设计研究院') >= 0 && rvCapPartners.split('\n').indexOf('测试咨询公司') >= 0 &&
      rvCaptured.data.clauses && rvCaptured.data.clauses['4.2.2'].score === 15 &&
      typeof rvCaptured.data.effectImage === 'string' && rvCaptured.data.effectImage.indexOf('data:image/png;base64,') === 0 &&
      /绿色建筑施工图审查报告\.docx$/.test(rvCaptured.fileName || '');
    report('审查报告导出入口：审查报告卡片与单独单位字段已移除，审图单位位于项目基本信息参与单位下方，菜单选择后仍可导出',
      !!(rvUi && !rvUi.hasOldTop && !rvUi.hasCard && rvUi.hasRvInputs === 0 && rvUi.hasReviewUnit && rvUi.ruAfterPartners &&
        rvUi.hasBtn && rvUi.hasItem && rvUi.closed && rvCapOk),
      JSON.stringify({ rvUi, rvCapOk, fileName: rvCaptured && rvCaptured.fileName, keys: rvCaptured && rvCaptured.data ? Object.keys(rvCaptured.data) : null }));
  } catch (e) { report('国家绿色建筑施工图审查报告回归', false, String(e && e.stack || e)); }

  /* 49b. 统一导出菜单：全部一起导出（3 份），应用内导出位置弹层列出 docx/冲突并可切换改名 */
  try {
    let allPayload = null, listPayload = null;
    const outDir49b = path.join(PROFILE, 'all-out');
    allExportMock = async (payload) => {
      allPayload = payload;
      return { ok: true, dir: payload.dir || outDir49b, files: (payload.items || []).map(function (it) {
        return { kind: it.kind, ok: true, path: path.join(payload.dir || outDir49b, it.fileName || '') };
      }) };
    };
    exportListMock = async (payload) => {
      listPayload = payload;
      return {
        ok: true, dir: outDir49b, parent: PROFILE, root: path.parse(outDir49b).root,
        dirs: [{ name: '子目录', path: path.join(outDir49b, '子目录') }],
        docx: [
          { name: '一起导出测试_预评价自评估报告.docx', path: path.join(outDir49b, '一起导出测试_预评价自评估报告.docx'), mtime: Date.now(), size: 23456 },
          { name: '旧的其他报告.docx', path: path.join(outDir49b, '旧的其他报告.docx'), mtime: Date.now() - 86400000, size: 1234 }
        ],
        places: [{ name: '文档', path: PROFILE }]
      };
    };
    const allApp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      T.rvSetProj({ name: '一起导出测试', type: '公共建筑', level: '' });
      var chk = T.exportPrecheck();
      document.getElementById('btnReport').click();
      var menu = document.getElementById('exportMenu');
      var item = menu && menu.querySelector('[data-export="all"]');
      if (item) item.click();
      var pre = document.getElementById('pre');
      var opened = pre && !pre.hidden;
      var go = document.getElementById('preGo');
      var couldGo = go && !go.hidden;
      if (couldGo) go.click();
      return { errN: chk.errors.length, warnN: chk.warns.length, hasItem: !!item, opened: !!opened, couldGo: !!couldGo, closed: pre && pre.hidden };
    })()`);
    await new Promise(r => setTimeout(r, 350));
    const pickApp = await run(`(function(){
      var root = document.getElementById('expPick');
      var files = document.getElementById('expFiles');
      var target = document.getElementById('expTarget');
      var ok = document.getElementById('expOk');
      var stateBefore = {
        open: !!(root && !root.hidden),
        filesTxt: files ? files.textContent : '',
        conflictCount: document.querySelectorAll('#expFiles .exp-file.conflict').length,
        hasFolder: !!document.querySelector('#expFolders [data-exp-dir]'),
        pathVal: document.getElementById('expPath').value,
        targetTxt: target ? target.textContent : '',
        okText: ok ? ok.textContent : '',
        okDisabled: ok ? ok.disabled : true
      };
      var r = document.querySelector('input[name="expMode"][value="rename"]');
      if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      var afterRename = { okText: ok ? ok.textContent : '', tip: document.getElementById('expTip').textContent };
      if (ok) ok.click();
      return { stateBefore: stateBefore, afterRename: afterRename };
    })()`);
    await new Promise(r => setTimeout(r, 350));
    const pickClosed = await run(`document.getElementById('expPick').hidden`);
    allExportMock = null; exportListMock = null;
    const allItems = allPayload && allPayload.items;
    const allOk = allApp && allApp.errN === 0 && allApp.hasItem && allApp.opened && allApp.couldGo && allApp.closed &&
      Array.isArray(allItems) && allItems.length === 3 &&
      allItems[0].kind === 'self' && Array.isArray(allItems[0].fills) && /预评价自评估报告\.docx$/.test(allItems[0].fileName || '') &&
      allItems[1].kind === 'shenzhen' && allItems[1].data && allItems[1].data.project && /绿色专篇/.test(allItems[1].fileName || '') &&
      allItems[2].kind === 'review' && allItems[2].data && allItems[2].data.cover && /审查报告\.docx$/.test(allItems[2].fileName || '') &&
      allItems[0].fileName.indexOf('一起导出测试') === 0 &&
      new Set(allItems.map(function (x) { return x.fileName; })).size === 3;
    const pickOk = listPayload && listPayload.dir === '' &&
      pickApp.stateBefore.open && pickApp.stateBefore.filesTxt.indexOf('一起导出测试_预评价自评估报告.docx') >= 0 &&
      pickApp.stateBefore.filesTxt.indexOf('旧的其他报告.docx') >= 0 && pickApp.stateBefore.conflictCount === 1 &&
      pickApp.stateBefore.hasFolder && pickApp.stateBefore.pathVal === outDir49b &&
      pickApp.stateBefore.targetTxt.indexOf('同名，将覆盖') >= 0 &&
      pickApp.stateBefore.okText === '覆盖同名文件并导出' && !pickApp.stateBefore.okDisabled &&
      pickApp.afterRename.okText === '自动改名并导出' &&
      allPayload && allPayload.dir === outDir49b && allPayload.conflictMode === 'rename' && pickClosed === true;
    report('统一导出菜单：全部一起导出经导出前检查后打开应用内导出位置弹层，列出 docx 与同名冲突并可切换自动改名，确认后携带目录导出三份',
      !!(allOk && pickOk), JSON.stringify({ allApp, pickApp, pickClosed, listPayload, dir: allPayload && allPayload.dir, mode: allPayload && allPayload.conflictMode, kinds: allItems && allItems.map(function (x) { return x.kind; }) }));
  } catch (e) { report('全部一起导出回归', false, String(e && e.stack || e)); }

  /* 50. 7.2.15 结构类型勾选与计分对齐：只按已勾选表计分/平均，未勾选已填表不拉偏 */
  try {
    const r715 = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var st = window.__gbSt('7.2.15');
      var c = (window.GB_DATA.clauses || []).filter(function(x){ return x.id === '7.2.15'; })[0];
      function set(ev, s) { st.ev = ev || {}; st.s = s || []; st.q = ''; st.ql = 's'; }
      var all = ['4','3','2','','2','2','8','6','9'];   /* 混凝土 7，钢 6，混合 9（合计列） */
      set({}, []); var emptyRaw = T.clauseRaw('7.2.15');
      set({}, all); var legacyRaw = T.clauseRaw('7.2.15');
      set({ bt715_0: 1 }, all); var onlyC = T.clauseRaw('7.2.15');
      set({ bt715_1: 1 }, all); var onlyS = T.clauseRaw('7.2.15');
      set({ bt715_2: 1 }, ['','','','','','','8','6','']); var onlyM = T.clauseRaw('7.2.15');
      set({ bt715_0: 1, bt715_1: 1 }, all); var bothCS = T.clauseRaw('7.2.15');
      set({ bt715_0: 1 }, ['','','2','','2','2','8','6','9']); var cEmpty = T.clauseRaw('7.2.15');
      /* 界面：勾选后立即重绘提示，清掉手选分并让分值按内容重算 */
      set({}, all); st.q = 9; st.ql = 'q';
      location.hash = '#/c/7/7.2.15';
      return { emptyRaw: emptyRaw, legacyRaw: legacyRaw, onlyC: onlyC, onlyS: onlyS, onlyM: onlyM,
        bothCS: bothCS, cEmpty: cEmpty };
    })()`);
    await new Promise(r => setTimeout(r, 350));
    const r715ui = await run(`(function(){
      var T = window.__gbTest, st = window.__gbSt('7.2.15');
      var beforeHint = (document.querySelector('#view .t715-hint') || {}).textContent || '';
      var ck0 = document.querySelector('#view .cbx.bt715[data-i="0"]');
      if (ck0) ck0.click();
      var afterHint = (document.querySelector('#view .t715-hint') || {}).textContent || '';
      var onNew = (document.querySelector('#view .cbx.bt715[data-i="0"]') || {}).className || '';
      var out = { beforeHint: beforeHint, afterHint: afterHint, onNew: onNew,
        ev0: st.ev.bt715_0 === true, q: st.q, ql: st.ql,
        raw: T.clauseRaw('7.2.15'), score: T.clauseScore('7.2.15') };
      /* 再勾钢：两表平均；混合表已填但未勾选，应提示不参与计分 */
      var ck1 = document.querySelector('#view .cbx.bt715[data-i="1"]');
      if (ck1) ck1.click();
      out.raw2 = T.clauseRaw('7.2.15');
      out.hint2 = (document.querySelector('#view .t715-hint') || {}).textContent || '';
      return out;
    })()`);
    /* 备注：all 里混合表填了合计 9，legacy 优先取混合表 → 9；只勾混凝土 → 7；只勾钢 → 6；
       勾混凝土+钢 → 两表平均 round(6.5)=7；只勾混凝土但该表空 → 0 */
    report('7.2.15 结构类型勾选与计分对齐：只按已勾选且已填写的表计分/平均，未勾选已填表不拉偏，界面有明确提示',
      !!(r715 && r715.emptyRaw === 0 && r715.legacyRaw === 9 && r715.onlyC === 7 && r715.onlyS === 6 &&
        r715.onlyM === 7 && r715.bothCS === 7 && r715.cEmpty === 0 &&
        r715ui && /尚未勾选结构类型/.test(r715ui.beforeHint) && /兼容旧数据/.test(r715ui.beforeHint) &&
        r715ui.ev0 === true && r715ui.q === '' && r715ui.ql === 's' && r715ui.raw === 7 && r715ui.score === 7 &&
        /混凝土结构/.test(r715ui.afterHint) && /未勾选的/.test(r715ui.afterHint) && /不参与计分/.test(r715ui.afterHint) &&
        r715ui.raw2 === 7 && /取平均/.test(r715ui.hint2) && /混合结构/.test(r715ui.hint2) && /不参与计分/.test(r715ui.hint2)),
      JSON.stringify({ r715: r715, r715ui: r715ui }));
  } catch (e) { report('7.2.15 结构类型勾选与计分对齐回归', false, String(e && e.stack || e)); }

  /* 51. 历史报告回导补效果图：导出的 docx 取回效果图、模板占位图不误当效果图、导入预览与新标签还原 */
  try {
    const eng = require('../desktop/docx-engine.js');
    const JSZip = require('../desktop/lib/jszip.min.js');
    const tpl = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const outImgFile = path.join(PROFILE, 'import-scene-report.docx');
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    const dataUrl = 'data:image/png;base64,' + pngB64;
    await eng.fillTemplate(tpl, [
      { t: 'img', l: 80, data: dataUrl, ext: 'png', maxW: 12, maxH: 9.4 }
    ], outImgFile);
    const zOut = await JSZip.loadAsync(fs.readFileSync(outImgFile));
    const outXml = await zOut.file('word/document.xml').async('string');
    const imgOut = await eng.extractReportImages(outXml, zOut);
    const zTpl = await JSZip.loadAsync(fs.readFileSync(tpl));
    const tplXml = await zTpl.file('word/document.xml').async('string');
    const imgTpl = await eng.extractReportImages(tplXml, zTpl);
    const nodeImgOk = imgOut && imgOut.img1 && /^data:image\/png;base64,/.test(imgOut.img1.data) &&
      imgOut.img1.data === dataUrl && !imgOut.img2 && imgTpl && Object.keys(imgTpl).length === 0;

    pickReportMock = async () => ({ ok: true, path: outImgFile, xml: outXml, images: imgOut });
    await run(`window.__gbTest.docNew(); location.hash = '#/';`);
    await new Promise(r => setTimeout(r, 320));
    await run(`document.getElementById('btnImportReport').click()`);
    for (let i = 0; i < 60; i++) {
      const open = await run(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    const ipvImgText = await run(`document.getElementById('impPreview').textContent || ''`);
    const docsBefore = await run(`window.__gbTest.docList()`);
    await run(`document.getElementById('ipvNew').click()`);
    await new Promise(r => setTimeout(r, 450));
    const afterImgImport = await run(`(function(){
      var docs = window.__gbTest.docList();
      var active = docs.filter(function(d){ return d.active; })[0] || {};
      return { nDocs: docs.length, active: active.i, s1: window.__gbTest.docScene(active.i, 1), s2: window.__gbTest.docScene(active.i, 2),
        name: (document.querySelector('#view [data-p="name"]') || {}).value || '' };
    })()`);
    pickReportMock = null;
    const uiImgOk = /效果图/.test(ipvImgText) && /还原 1 张/.test(ipvImgText) &&
      afterImgImport && afterImgImport.nDocs === docsBefore.length + 1 &&
      afterImgImport.s1 && afterImgImport.s1.len === dataUrl.length && !afterImgImport.s2;
    report('历史报告回导补效果图：从导出 docx 取回图片、跳过模板占位图，预览显示还原数量，导入新标签后效果图还原',
      !!(nodeImgOk && uiImgOk),
      JSON.stringify({ nodeImgOk, imgOut: imgOut && { has1: !!imgOut.img1, has2: !!imgOut.img2, name: imgOut.img1 && imgOut.img1.name },
        imgTplKeys: Object.keys(imgTpl || {}), ipvHasScene: /效果图/.test(ipvImgText), ipvHasCount: /还原 1 张/.test(ipvImgText),
        afterImgImport }));
  } catch (e) { report('历史报告回导补效果图回归', false, String(e && e.stack || e)); }

  /* 52. 轻量稳定性：日志轮转 + .gbr 自动备份/去重/保留上限/读取 */
  try {
    const stab = require('../desktop/stability.js');
    const logDir = path.join(PROFILE, 'logs-test');
    const logFile = path.join(logDir, 'main-error.log');
    const NL52 = String.fromCharCode(10);
    for (let i = 1; i <= 3; i++) stab.appendLog(logFile, '[' + i + ']' + 'x'.repeat(110) + NL52, { maxBytes: 100, keep: 2 });
    const logBase = logFile.slice(0, -4);
    const logCur = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    const log1 = fs.existsSync(logBase + '.1.log') ? fs.readFileSync(logBase + '.1.log', 'utf8') : '';
    const log2 = fs.existsSync(logBase + '.2.log') ? fs.readFileSync(logBase + '.2.log', 'utf8') : '';
    const log3Exists = fs.existsSync(logBase + '.3.log');
    const logOk = logCur.indexOf('[3]') === 0 && log1.indexOf('[2]') === 0 && log2.indexOf('[1]') === 0 && !log3Exists;

    const bdir = path.join(PROFILE, 'backups-test');
    const target = path.join(PROFILE, '项目备份测试.gbr');
    fs.writeFileSync(target, 'v1');
    const b1 = stab.createBackup(bdir, target);
    fs.writeFileSync(target, 'v2');
    const b2 = stab.createBackup(bdir, target);
    const dup = stab.createBackup(bdir, target);   /* 内容没变应跳过 */
    const list0 = stab.listBackups(bdir);
    const oldId = b1 && b1.id;
    /* 再保存到 v6，验证默认同一文件最多保留 3 份且按时间倒序 */
    const allIds = [b1 && b1.id, b2 && b2.id].filter(Boolean);
    for (let i = 3; i <= 6; i++) {
      fs.writeFileSync(target, 'v' + i);
      const bi = stab.createBackup(bdir, target);
      if (bi) allIds.push(bi.id);
    }
    const list3 = stab.listBackups(bdir);
    let latestContent = '';
    if (list3[0]) latestContent = stab.readBackup(bdir, list3[0].id).content || '';
    const rdBad = stab.readBackup(bdir, '../x');
    const nonGbr = stab.createBackup(bdir, path.join(PROFILE, 'x.txt'), {});
    const paths3 = list3.map(function (it) { return stab.backupFilePath(bdir, it.id); });
    const folderA = paths3[0] ? path.dirname(paths3[0]) : '';
    const folderOk = !!folderA && path.resolve(folderA) !== path.resolve(bdir) &&
      path.basename(folderA).indexOf('项目备份测试') === 0 &&
      paths3.every(function (fp) { return fp && fs.existsSync(fp) && path.dirname(fp) === folderA; });
    const targetB = path.join(PROFILE, '另一个项目.gbr');
    fs.writeFileSync(targetB, 'b1');
    const bB = stab.createBackup(bdir, targetB);
    const pathB = bB ? stab.backupFilePath(bdir, bB.id) : '';
    const diffFolderOk = !!pathB && path.dirname(pathB) !== folderA &&
      path.basename(path.dirname(pathB)).indexOf('另一个项目') === 0;
    const bOk = !!(b1 && b2 && !dup && list0.length === 2 && list0[0].id === b2.id &&
      list3.length === 3 && list3[0].ts >= list3[2].ts &&
      latestContent === 'v6' && stab.readBackup(bdir, oldId).ok === false &&
      rdBad.ok === false && nonGbr === null && folderOk && diffFolderOk);
    /* 旧版平铺在根目录的备份：清理时自动迁移进项目子文件夹并收紧到 3 份 */
    const bdirLegacy = path.join(PROFILE, 'backups-legacy');
    fs.rmSync(bdirLegacy, { recursive: true, force: true });
    fs.mkdirSync(bdirLegacy, { recursive: true });
    const legacyItems = [];
    for (let i = 1; i <= 5; i++) {
      const lid = 'old' + i;
      fs.writeFileSync(path.join(bdirLegacy, lid + '.gbr'), 'legacy' + i);
      legacyItems.push({ id: lid, file: lid + '.gbr', origPath: target, origName: path.basename(target),
        ts: 1700000000000 + i * 1000, savedAt: new Date(1700000000000 + i * 1000).toISOString(), size: 7, hash: 'h' + i });
    }
    fs.writeFileSync(path.join(bdirLegacy, 'index.json'), JSON.stringify({ v: 1, items: legacyItems }));
    const compacted = stab.compactBackups(bdirLegacy);
    const legacyAfter = stab.listBackups(bdirLegacy);
    const legacyPaths = legacyAfter.map(function (it) { return stab.backupFilePath(bdirLegacy, it.id); });
    const legacyFolder = legacyPaths[0] ? path.dirname(legacyPaths[0]) : '';
    const legacyRootGbr = fs.readdirSync(bdirLegacy).filter(function (f) { return /\.gbr$/i.test(f); }).length;
    const compactOk = legacyAfter.length === 3 && compacted.removed === 2 && legacyAfter[0].id === 'old5' &&
      legacyRootGbr === 0 && !!legacyFolder && path.resolve(legacyFolder) !== path.resolve(bdirLegacy) &&
      path.basename(legacyFolder).indexOf('项目备份测试') === 0 &&
      legacyPaths.every(function (fp) { return fp && fs.existsSync(fp) && path.dirname(fp) === legacyFolder; });
    report('轻量稳定性：错误日志固定目录写入并在超限时轮转保留 2 份历史；.gbr 覆盖前自动备份、内容相同去重、每项目独立子文件夹且最多 3 份、旧平铺备份自动迁移',
      !!(logOk && bOk && compactOk),
      JSON.stringify({ logOk, logCur: logCur.slice(0, 8), log1: log1.slice(0, 8), log2: log2.slice(0, 8), log3Exists,
        bOk, list0: list0.length, list3: list3.length, latestContent, ids: allIds.length, rdBad, folderOk, diffFolderOk,
        compactOk, legacyAfter: legacyAfter.length, legacyRootGbr, outRemoved: compacted.removed }));
  } catch (e) { report('轻量稳定性日志与备份回归', false, String(e && e.stack || e)); }

  /* 53. 首次使用说明与免责声明 + 自动备份恢复入口（顶栏按钮、弹层文案、每文件只列最近一份、打开文件夹、恢复为副本） */
  try {
    let bakItems = null, restorePayload = null, openDirPayload = null;
    ipcMain.handle('backup:list', async () => ({ ok: true, dir: 'C:/tmp/bak', items: bakItems || [] }));
    ipcMain.handle('backup:restore', async (e, payload) => {
      restorePayload = payload;
      const restored = JSON.stringify({ app: 'gbrpt', v: 1, project: { name: '备份恢复测试', type: '住宅建筑' }, c: {} });
      return { ok: true, path: 'C:/tmp/备份恢复测试-备份恢复.gbr', content: restored };
    });
    ipcMain.handle('backup:open-dir', async (e, payload) => { openDirPayload = payload; return { ok: true }; });
    bakItems = [
      { id: 'bak1', origName: '项目A.gbr', origPath: 'C:/tmp/项目A.gbr', ts: Date.now() - 60000, savedAt: new Date().toISOString(), size: 2048 },
      { id: 'bakAold', origName: '项目A.gbr', origPath: 'C:/tmp/项目A.gbr', ts: Date.now() - 120000, savedAt: new Date().toISOString(), size: 2000 },
      { id: 'bak2', origName: '项目B.gbr', origPath: 'C:/tmp/项目B.gbr', ts: Date.now() - 180000, savedAt: new Date().toISOString(), size: 1024 }
    ];
    await run(`try { localStorage.removeItem('gbrpt_help_seen_v1'); } catch (e) {}
      window.__gbTest.docNew(); document.getElementById('btnHelp').click();`);
    await new Promise(r => setTimeout(r, 250));
    const help1 = await run(`(function(){
      var root = document.getElementById('help');
      var list = document.getElementById('helpBakList') || {};
      return { hidden: root.hidden, text: root.textContent || '',
        bakText: list.textContent || '',
        bakTip: (document.getElementById('helpBakTip') || {}).textContent || '',
        seenOpen: localStorage.getItem('gbrpt_help_seen_v1'),
        hasBtn: !!document.querySelector('#helpBakList [data-bak="bak1"]'),
        hasDirBtn: !!document.querySelector('#helpBakList [data-bak-dir="bak1"]'),
        hbaks: document.querySelectorAll('#helpBakList .hbak').length,
        oldHidden: !document.querySelector('#helpBakList [data-bak="bakAold"]') };
    })()`);
    await run(`document.querySelector('#helpBakList [data-bak-dir="bak1"]').click()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`document.querySelector('#helpBakList [data-bak="bak1"]').click()`);
    await new Promise(r => setTimeout(r, 450));
    const help2 = await run(`(function(){
      var docs = window.__gbTest.docList();
      var active = docs.filter(function(d){ return d.active; })[0] || {};
      return { hidden: document.getElementById('help').hidden,
        name: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        activeFile: active.file || '', nDocs: docs.length,
        seen: localStorage.getItem('gbrpt_help_seen_v1') };
    })()`);
    await run(`document.getElementById('btnHelp').click()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`document.getElementById('helpOk').click()`);
    const seenAfter = await run(`localStorage.getItem('gbrpt_help_seen_v1')`);
    report('首次使用说明与免责声明：顶部「说明」可打开，包含数据只存本机/导出前核对/不替代正式审查/日志与备份说明；每文件只列最近一份、可打开备份文件夹、恢复为副本不覆盖当前报告',
      !!(help1 && help1.hidden === false &&
        /数据只存在本机/.test(help1.text) && /导出前先点「体检」/.test(help1.text) && /不替代正式审查/.test(help1.text) &&
        /自动备份与恢复/.test(help1.text) && /版权与使用条款/.test(help1.text) && /并非开源许可/.test(help1.text) &&
        /不得修改源码或安装包后对外分发/.test(help1.text) && help1.text.indexOf('main-error.log') >= 0 &&
        help1.bakText.indexOf('项目A.gbr') >= 0 && help1.bakText.indexOf('项目B.gbr') >= 0 &&
        /每文件保留最近 3 份/.test(help1.bakTip) &&
        help1.hasBtn && help1.hasDirBtn && help1.hbaks === 2 && help1.oldHidden &&
        openDirPayload && openDirPayload.id === 'bak1' &&
        help2 && help2.hidden === true && help2.name === '备份恢复测试' && /备份恢复测试/.test(help2.activeFile) &&
        restorePayload && restorePayload.id === 'bak1' && Array.isArray(restorePayload.openPaths) &&
        help1.seenOpen == null && help2.seen === '1' && seenAfter === '1'),
      JSON.stringify({ help1: { hidden: help1 && help1.hidden, hasBtn: help1 && help1.hasBtn, hasDirBtn: help1 && help1.hasDirBtn,
          hbaks: help1 && help1.hbaks, oldHidden: help1 && help1.oldHidden, bakTip: help1 && help1.bakTip,
          bakText: help1 && help1.bakText, len: help1 && help1.text.length, seenOpen: help1 && help1.seenOpen },
        openDirPayload, help2, restorePayload, seenAfter }));
  } catch (e) { report('首次使用说明与备份恢复入口回归', false, String(e && e.stack || e)); }

  /* 54. 打开存档不改动：不能因稀疏得分数组/旧签名残留被误判为“有未保存改动”而关闭总问保存 */
  try {
    const dataSrc = fs.readFileSync(path.join(ROOT, 'app', 'data.js'), 'utf8');
    const ids54 = Array.from(new Set((dataSrc.match(/"id":"\d+\.\d+\.\d+"/g) || []).map(s => s.slice(6, -1))));
    const c54 = {};
    ids54.forEach(id => { c54[id] = { s: [], att: [] }; });
    c54['4.1.1'] = { v: 'y' };
    c54['5.2.7'] = { s: ['3', '4'] };
    c54['7.2.15'] = { ev: { bt715_0: true }, s: ['4', '3'], ql: 's' };
    const gbr54 = JSON.stringify({ app: 'gbrpt', v: 1, project: { name: '回归打开存档测试', type: '住宅建筑' }, c: c54, tech: {}, tx: {}, scene: {}, view: { hash: '#/', scroll: 0 } });
    const store54 = { manifest: null, bodies: {} };
    ipcMain.handle('open-project', async () => ({ ok: true, path: 'C:/tmp/回归打开存档测试.gbr', content: gbr54 }));
    ipcMain.handle('app:close', async () => ({ ok: true }));
    autoGetMock = async () => {
      if (!store54.manifest) return { ok: true, format: 2, active: 0, docs: [] };
      const docs = [];
      for (const id of store54.manifest.order) {
        if (!(id in store54.bodies)) continue;
        const mi = (store54.manifest.meta && store54.manifest.meta[id]) || {};
        docs.push({ id, body: store54.bodies[id], sig: mi.sig || '', hash: mi.hash || '#/', scroll: mi.scroll || 0 });
      }
      let active = 0;
      const ai = docs.findIndex(d => d.id === store54.manifest.activeId);
      if (ai >= 0) active = ai;
      return { ok: true, format: 2, active, docs };
    };
    autoPatchMock = async (e, p) => {
      store54.manifest = { order: p.order.slice(), active: p.active, activeId: p.order[p.active] || '', meta: JSON.parse(JSON.stringify(p.meta || {})) };
      (p.changed || []).forEach(c => { store54.bodies[c.id] = c.body; });
      return { ok: true };
    };
    const w54a = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-54a' }
    });
    await w54a.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const run54a = code => w54a.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const pre54 = await run54a(`window.__gbTest.docList().length`);
    await run54a(`document.getElementById('btnOpen').click(); true`);
    await new Promise(r => setTimeout(r, 900));
    const open54 = await run54a(`(function(){
      var docs = window.__gbTest.docList();
      var a = docs.filter(function(d){ return d.active; })[0] || {};
      return { docs: docs, active: a, tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    w54a.destroy();
    const metaSig54 = store54.manifest && store54.manifest.meta ? store54.manifest.meta[store54.manifest.activeId] : null;
    const cleanSigOk = !!(metaSig54 && metaSig54.sig && metaSig54.sig.indexOf('"s":[null,null]') < 0);

    /* 把已存好的签名伪造成旧版稀疏数组留下的 {"s":[null,null]} 残留，再启动新窗口验证能自动对齐基线 */
    if (store54.manifest) {
      Object.keys(store54.manifest.meta).forEach(id => {
        const m = store54.manifest.meta[id];
        if (!m || !m.sig) return;
        try {
          const arr = JSON.parse(m.sig);
          if (!Array.isArray(arr) || arr.length !== 5 || !arr[1] || typeof arr[1] !== 'object') return;
          const clean = {};
          Object.keys(arr[1]).forEach(k => {
            const v = arr[1][k];
            if (v && typeof v === 'object' && !Array.isArray(v)) {
              const hasMeaning = Object.keys(v).some(kk => {
                const vv = v[kk];
                if (vv == null || vv === '') return false;
                if (Array.isArray(vv)) return vv.some(x => x != null && x !== '');
                if (typeof vv === 'object') return Object.keys(vv).length > 0;
                return true;
              });
              if (hasMeaning) clean[k] = v;
            }
          });
          ids54.forEach(id => { if (!clean[id]) clean[id] = { s: [null, null] }; });
          arr[1] = clean;
          m.sig = JSON.stringify(arr);
        } catch (e) { }
      });
    }
    const w54b = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-54b' }
    });
    await w54b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1100));
    const run54b = code => w54b.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const restored54 = await run54b(`(function(){
      var docs = window.__gbTest.docList();
      var a = docs.filter(function(d){ return d.active; })[0] || {};
      return { docs: docs, active: a, tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    w54b.webContents.send('app:ask-close', { primary: true });
    await new Promise(r => setTimeout(r, 300));
    const clsHidden54 = await run54b(`document.getElementById('cls').hidden`);
    /* 真改内容时仍应算未保存，不能把“未保存”一起吞掉 */
    await run54b(`(function(){ var s = window.__gbSt('4.1.1'); s.v = 'n'; window.__gbTest.touch(); return true; })()`);
    await new Promise(r => setTimeout(r, 450));
    const dirty54 = await run54b(`window.__gbTest.docList().filter(function(d){ return d.active; })[0].dirty`);
    w54b.destroy();

    autoGetMock = null; autoPatchMock = null;
    try { ipcMain.removeHandler('open-project'); } catch (e) { }
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    report('打开存档不改动不误报未保存：空白标签直接载入不新增空标签；旧版稀疏数组签名重启后自动对齐，关闭不弹保存框；真修改仍标未保存',
      !!(pre54 === 1 && open54 && open54.docs.length === 1 && open54.active && open54.active.name === '回归打开存档测试.gbr' &&
        open54.active.dirty === false && cleanSigOk &&
        restored54 && restored54.docs.length === 1 && restored54.active && restored54.active.dirty === false &&
        restored54.tag === '已保存到项目文件' && clsHidden54 === true && dirty54 === true),
      JSON.stringify({ pre54, open54, cleanSigOk, restored54, clsHidden54, dirty54 }));
  } catch (e) { report('打开存档不改动不误报未保存回归', false, String(e && e.stack || e)); }

  /* 55. 关闭时点「不保存」必须真正丢弃改动：绑定 .gbr 的标签应从磁盘恢复上次保存内容，重启后不能还是改过的值 */
  try {
    const gbrPath55 = 'C:/tmp/回归不保存丢弃.gbr';
    const gbr55 = JSON.stringify({
      app: 'gbrpt', v: 1,
      project: { name: '不保存丢弃测试', type: '住宅建筑' },
      c: { '4.1.1': { v: 'y' } }, tech: {}, tx: {}, scene: {},
      view: { hash: '#/', scroll: 0 }
    });
    const store55 = { manifest: null, bodies: {} };
    let closePayload55 = null;
    ipcMain.handle('open-project', async () => ({ ok: true, path: gbrPath55, content: gbr55 }));
    ipcMain.handle('file:read', async (e, filePath) => ({ ok: true, path: filePath, content: gbr55 }));
    ipcMain.handle('app:close', async (e, payload) => { closePayload55 = payload || null; return { ok: true }; });
    autoGetMock = async () => {
      if (!store55.manifest) return { ok: true, format: 2, active: 0, docs: [] };
      const docs = [];
      for (const id of store55.manifest.order) {
        if (!(id in store55.bodies)) continue;
        const mi = (store55.manifest.meta && store55.manifest.meta[id]) || {};
        docs.push({ id, body: store55.bodies[id], sig: mi.sig || '', hash: mi.hash || '#/', scroll: mi.scroll || 0 });
      }
      let active = 0;
      const ai = docs.findIndex(d => d.id === store55.manifest.activeId);
      if (ai >= 0) active = ai;
      return { ok: true, format: 2, active, docs };
    };
    autoPatchMock = async (e, p) => {
      store55.manifest = { order: p.order.slice(), active: p.active, activeId: p.order[p.active] || '', meta: JSON.parse(JSON.stringify(p.meta || {})) };
      (p.changed || []).forEach(c => { store55.bodies[c.id] = c.body; });
      return { ok: true };
    };
    const w55a = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-55a' }
    });
    await w55a.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const run55a = code => w55a.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    await run55a(`document.getElementById('btnOpen').click(); true`);
    await new Promise(r => setTimeout(r, 900));
    const before55 = await run55a(`(function(){ var d = window.__gbTest.docList()[0]; return { v: window.__gbSt('4.1.1').v, dirty: d.dirty, name: d.name }; })()`);
    await run55a(`(function(){ window.__gbSt('4.1.1').v = 'n'; window.__gbTest.touch(); return true; })()`);
    await new Promise(r => setTimeout(r, 650));
    const mid55 = await run55a(`(function(){ var d = window.__gbTest.docList()[0]; return { v: window.__gbSt('4.1.1').v, dirty: d.dirty }; })()`);
    const bodyMid55 = Object.values(store55.bodies).join('\n');
    w55a.webContents.send('app:ask-close', { primary: true });
    await new Promise(r => setTimeout(r, 250));
    const cls55 = await run55a(`({ hidden: document.getElementById('cls').hidden, desc: document.getElementById('clsDesc').textContent })`);
    await run55a(`document.getElementById('clsNo').click(); true`);
    await new Promise(r => setTimeout(r, 600));
    w55a.destroy();
    const bodyAfter55 = Object.values(store55.bodies).join('\n');

    const w55b = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-55b' }
    });
    await w55b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1000));
    const after55 = await w55b.webContents.executeJavaScript(`(function(){
      var d = window.__gbTest.docList()[0] || {};
      return { v: window.__gbSt('4.1.1').v, dirty: d.dirty, name: d.name, tag: (document.getElementById('saveTag') || {}).textContent || '', hash: location.hash };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    w55b.destroy();

    autoGetMock = null; autoPatchMock = null;
    try { ipcMain.removeHandler('open-project'); } catch (e) { }
    try { ipcMain.removeHandler('file:read'); } catch (e) { }
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    const ok55 = !!(before55 && before55.v === 'y' && before55.dirty === false &&
      mid55 && mid55.v === 'n' && mid55.dirty === true && /"v":"n"/.test(bodyMid55) &&
      cls55 && cls55.hidden === false && /丢弃/.test(cls55.desc) &&
      closePayload55 && closePayload55.save === false && closePayload55.forget === true &&
      /"v":"y"/.test(bodyAfter55) && !/"v":"n"/.test(bodyAfter55) &&
      after55 && after55.v === 'y' && after55.dirty === false &&
      after55.name === '回归不保存丢弃.gbr' && after55.tag === '已保存到项目文件' && (after55.hash || '#/') === '#/');
    report('关闭点「不保存」真正丢弃改动：恢复 .gbr 上次保存内容，自动存档同步回滚，重启后不是改后的值', ok55,
      JSON.stringify({ before55, mid55, cls55, closePayload55, after55, bodyAfter55: bodyAfter55.slice(0, 140) }));
  } catch (e) { report('关闭不保存丢弃改动回归', false, String(e && e.stack || e)); }

  /* 56. 全部一起导出：记住上次文件夹、检测同名旧文件并给出覆盖/改名/取消选项 */
  try {
    const eu = require('../desktop/export-util.js');
    const dir56 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-export56-'));
    const names56 = ['一起导出测试_预评价自评估报告.docx', '一起导出测试-绿色专篇（设计阶段）.docx', '一起导出测试-绿色建筑施工图审查报告.docx'];
    fs.writeFileSync(path.join(dir56, names56[0]), 'old-self');
    fs.writeFileSync(path.join(dir56, names56[1]), 'old-sz');
    const defs56 = { self: { label: '自评估报告' }, shenzhen: { label: '绿色专篇（设计阶段）' }, review: { label: '施工图审查报告' } };
    const items56 = names56.map((fileName, k) => ({ kind: ['self', 'shenzhen', 'review'][k], fileName }));
    const plans56 = eu.planTargets(dir56, items56, defs56);
    const existing56 = eu.scanExisting(plans56);
    const list56 = eu.fmtExistingList(existing56);
    fs.writeFileSync(path.join(dir56, '~$临时锁文件.docx'), 'lock');
    fs.writeFileSync(path.join(dir56, '其他说明.txt'), 'txt');
    fs.writeFileSync(path.join(dir56, '已有其他报告.docx'), 'other');
    const docxAll56 = eu.listDocx(dir56, 10);
    const docx56 = eu.listDocx(dir56, 2);
    const docxText56 = eu.fmtDocxList(docx56);
    const docxOk = docxAll56.total === 3 && docxAll56.items.length === 3 &&
      docxAll56.items.every(x => /\.docx$/i.test(x.name) && !/^~\$/.test(x.name)) &&
      docx56.items.length === 2 && docx56.truncated === true && docxText56.indexOf('其余 1 个未列出') >= 0;
    const used56 = new Set(plans56.map(p => p.name.toLowerCase()));
    const ren1 = eu.uniquePathFor(dir56, names56[0], used56);
    fs.writeFileSync(path.join(dir56, ren1), 'new-self');
    const ren2 = eu.uniquePathFor(dir56, names56[0], used56);
    const renOk = ren1 === '一起导出测试_预评价自评估报告（2）.docx' && ren2 === '一起导出测试_预评价自评估报告（3）.docx';
    const planOk = plans56.length === 3 && new Set(plans56.map(p => p.name.toLowerCase())).size === 3;
    const existOk = existing56.length === 2 && existing56[0].name === names56[0] && existing56[0].mtime > 0 &&
      list56.indexOf(names56[0]) >= 0 && list56.indexOf(names56[1]) >= 0;
    const mainSrc56 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const appSrc56 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const preloadSrc56 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const htmlSrc56 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const wireOk = /const EXPORT_UTIL = require\('\.\/export-util\.js'\)/.test(mainSrc56) &&
      /defaultPath:\s*lastExportDir\(\)/.test(mainSrc56) &&
      /ipcMain\.handle\('export:list-dir'/.test(mainSrc56) &&
      /ipcMain\.handle\('export:mkdir'/.test(mainSrc56) &&
      /EXPORT_UTIL\.planTargets\(dir, list, defs\)/.test(mainSrc56) &&
      /chosenDir[\s\S]{0,1800}conflictMode = requestedMode === 'rename' \? 'rename' : 'overwrite'/.test(mainSrc56) &&
      /EXPORT_UTIL\.listDocx\(dir,\s*15\)/.test(mainSrc56) &&
      /文件夹里已有的 Word 文档/.test(mainSrc56) &&
      /EXPORT_UTIL\.uniquePathFor\(dir, p\.name, usedLower\)/.test(mainSrc56) &&
      /rememberExportDir\(dir\)/.test(mainSrc56) &&
      /exportListDir:\s*\(payload\) => ipcRenderer\.invoke\('export:list-dir'/.test(preloadSrc56) &&
      /exportMkdir:\s*\(payload\) => ipcRenderer\.invoke\('export:mkdir'/.test(preloadSrc56) &&
      /id="expPick"/.test(htmlSrc56) && /id="expFiles"/.test(htmlSrc56) && /id="expFolders"/.test(htmlSrc56) &&
      /function expConflictMap\(\)/.test(appSrc56) && /function expConfirmExport\(\)/.test(appSrc56) &&
      /r\.overwritten[\s\S]{0,220}已覆盖[\s\S]{0,220}r\.renamed[\s\S]{0,120}自动改名/.test(appSrc56);
    try { fs.rmSync(dir56, { recursive: true, force: true }); } catch (e) { }
    report('全部一起导出：记住上次输出文件夹、应用内窗口列出文件夹与已有 docx 并标出覆盖/自动改名，旧的系统选择框流程保留兜底',
      !!(planOk && existOk && renOk && wireOk && docxOk),
      JSON.stringify({ planOk, existOk, renOk, wireOk, docxOk, existing56, list56, docxAll56, docx56, ren1, ren2 }));
  } catch (e) { report('全部一起导出冲突检测回归', false, String(e && e.stack || e)); }

  /* 57. 深圳专篇补充资料卡 + 基本规定第 1/4/5 条自动读取（7.2.14、5.2.1、表 2 自评情况） */
  try {
    const sz57 = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      T.szApplyDesc({ type: '公共建筑' });
      function setTk(sel, val) {
        var el = document.querySelector(sel);
        if (!el) return false;
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      var tkOk = setTk('[data-tk="0.a"]', '全部装修') && setTk('[data-tk="4.a"]', '20%') && setTk('[data-tk="7.a"]', '6 级');
      var auto0 = T.szAutoBasic();
      var ev714 = window.__gbSt('7.2.14').ev = window.__gbSt('7.2.14').ev || {};
      ev714.mc0_0 = true; ev714.m1_0 = '100'; ev714.m1_1 = '100'; ev714.m1_2 = '100';
      ev714.mc2_0 = true; ev714.mc3_0 = true; ev714.m4_0 = '30000'; ev714.m4_1 = '30000'; ev714.m4_2 = '100';
      var ev521 = window.__gbSt('5.2.1').ev = window.__gbSt('5.2.1').ev || {};
      ev521.t2_1_0_1 = '卧室'; ev521.t2_1_1_1 = '0.1'; ev521.t2_1_3_1 = '0.04'; ev521.t2_1_5_1 = '0.01';
      ev521.t2_1_7_1 = '0.3'; ev521.t2_1_9_1 = '150';
      var dPub = T.szData();
      T.szApplyDesc({ type: '住宅建筑' });
      var dRes = T.szData();
      var card = document.getElementById('szCard');
      var keys = card ? Array.prototype.map.call(card.querySelectorAll('[data-sz]'), function (x) { return x.getAttribute('data-sz'); }) : [];
      function setSz(k, v) {
        var el = card && card.querySelector('[data-sz="' + k + '"]');
        if (!el) return false;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      var inputOk = setSz('areaAbove', '30000') && setSz('areaBelow', '6000') && setSz('dailyWater', '0.65');
      var Z = T.szZ();
      var dFin = T.szData();
      var rv = T.rvData();
      return {
        tkOk: tkOk, auto0: auto0, keys: keys, inputOk: inputOk, Z: Z,
        pubBasic: dPub.basic, pubBasicMeasures: dPub.basicMeasures, pubProjEmpty: !dPub.project || Object.keys(dPub.project).length === 0,
        resBasic: dRes.basic,
        finBasic: dFin.basic, finM1: (dFin.basicMeasures || {})['1'], finM4: (dFin.basicMeasures || {})['4'], finM5: (dFin.basicMeasures || {})['5'], finM11: (dFin.basicMeasures || {})['11'],
        areaText: (rv.project && rv.project.areaText) || '',
        cardText: card ? card.textContent : '', hasDescBtn: !!document.getElementById('btnSzDesc')
      };
    })()`);
    const a57 = sz57.auto0 || {};
    const pb = sz57.pubBasic || {}, rb = sz57.resBasic || {}, fb = sz57.finBasic || {};
    const ok57 = !!(sz57.tkOk && a57.airTight === '6' && a57.pollutantReduce === '20' && a57.decoPub === '全部装修' &&
      sz57.keys.join(',') === 'areaAbove,areaBelow,areaTotal,dailyWater' &&
      sz57.pubProjEmpty && pb.decoPub === '所有部位' && !pb.decoRes && pb.pollutantReduce === '20' && pb.airTight === '6' &&
      sz57.pubBasicMeasures && /公共建筑装修区域为所有部位/.test((sz57.pubBasicMeasures['1'] || {}).measure || '') &&
      /较GB\/T 18883规定限值降低20%以上，满足标准5\.2\.1条第1款降低20%的要求/.test((sz57.pubBasicMeasures['4'] || {}).measure || '') &&
      /外窗气密性能为6级/.test((sz57.pubBasicMeasures['5'] || {}).measure || '') &&
      !rb.decoPub && rb.decoRes === '全部装修' &&
      sz57.inputOk && sz57.Z && sz57.Z.areaAbove === '30000' && sz57.Z.areaBelow === '6000' && sz57.Z.dailyWater === '0.65' &&
      fb.dailyWater === '0.65' && /平均日生活用水量为0\.65/.test((sz57.finM11 || {}).measure || '') &&
      /地上30000m2，地下6000m2/.test(sz57.areaText || '') &&
      /深圳专篇补充资料/.test(sz57.cardText || '') && !sz57.hasDescBtn);
    report('深圳专篇补充资料卡：只放 4 个手填字段且无上传按钮；基本规定第 1/4/5 条自动读取 7.2.14、5.2.1 与表 2 自评情况，手填面积/日用水量同步到审查报告与专篇',
      ok57, JSON.stringify({ ok57, auto0: a57, keys: sz57.keys, pubBasic: pb, resBasic: rb, finBasic: fb,
        pubBasicMeasures: sz57.pubBasicMeasures, areaText: sz57.areaText, Z: sz57.Z, inputOk: sz57.inputOk, hasDescBtn: sz57.hasDescBtn }));
  } catch (e) { report('深圳专篇补充资料卡回归', false, String(e && e.stack || e)); }

  /* 58. 多模板第一版：通用填充引擎、模板库与前端模板管理窗口 */
  try {
    const JSZip = require('../desktop/lib/jszip.min.js');
    const TPL = require('../desktop/template-engine.js');
    const STORE = require('../desktop/template-store.js');
    function xp(t) { return '<w:p><w:r><w:t xml:space="preserve">' + String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</w:t></w:r></w:p>'; }
    function xc(t) { return '<w:tc>' + xp(t) + '</w:tc>'; }
    function xr(cells) { return '<w:tr>' + cells.map(xc).join('') + '</w:tr>'; }
    const tplXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      xp('项目名称：________') + xp('建设单位：') +
      xp('总得分：{{总得分}} 日期：{{日期}} 未知：{{未知字段}}') +
      '<w:tbl>' + xr(['项目名称', '']) + xr(['建筑类型', '_']) +
      xr(['条文号', '条文标题', '自评得分', '审查结论', '技术措施', '证明材料']) +
      xr(['5.1.1', '室内空气', '', '', '', '']) + xr(['5.2.1', '装修', '', '', '', '']) + '</w:tbl>' +
      '<w:tbl>' + xr(['条文', '5.1.1', '5.2.1', '总计']) + xr(['得分', '', '', '']) + '</w:tbl>' +
      '</w:body></w:document>';
    const zipT = new JSZip();
    zipT.file('word/document.xml', tplXml);
    zipT.file('word/header1.xml', '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + xp('{{项目名称}} 页眉') + '</w:hdr>');
    zipT.file('word/settings.xml', '<?xml version="1.0"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="readOnly" w:enforcement="1"/></w:settings>');
    const tplBuf = await zipT.generateAsync({ type: 'nodebuffer' });
    const tplFile = path.join(PROFILE, '自定义模板样本.docx');
    fs.writeFileSync(tplFile, tplBuf);
    const an = await TPL.analyzeBuffer(tplBuf);
    const analysisOk = an.summary.placeholders === 3 && an.summary.supportedPlaceholders === 2 &&
      an.summary.fields >= 4 && an.summary.clauseTables === 2 && an.usable === true &&
      an.placeholders.some(function (p) { return p.token === '未知字段' && p.supported === false; });
    const sem = {
      project: { name: '模板测试项目', builder: '测试建设单位', partners: '测试设计单位\n测试咨询单位', reviewUnit: '测试审图单位', type: '住宅建筑', addr: '深圳市南山区' },
      summary: { q: 66.5, starLabel: '二星级' },
      clauses: {
        '5.1.1': { kind: 'control', status: 'y', title: '室内空气', materials: ['检测报告', '设计图纸'] },
        '5.2.1': { kind: 'score', score: 12, title: '装修', measure: '采用环保材料', materials: ['检测报告'] }
      }
    };
    const fr = await TPL.fillBuffer(tplBuf, 'self', sem);
    const outZip = await JSZip.loadAsync(fr.buf);
    const outXml = await outZip.file('word/document.xml').async('string');
    const outHead = await outZip.file('word/header1.xml').async('string');
    const outSet = await outZip.file('word/settings.xml').async('string');
    const outTbls = (outXml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) || []).map(function (t) { return TPL._internals.tableGrid(t); });
    const cell = function (ti, r, c) { return (outTbls[ti] && outTbls[ti][r] && outTbls[ti][r][c]) || ''; };
    const fillOk = /项目名称：模板测试项目/.test(outXml) && /总得分：66\.5/.test(outXml) && /{{总得分}}/.test(outXml) === false &&
      cell(0, 0, 1) === '模板测试项目' && cell(0, 1, 1) === '住宅建筑' &&
      cell(0, 3, 2) === '满足' && cell(0, 3, 3) === '满足' &&
      cell(0, 4, 2) === '12' && cell(0, 4, 3) === '12' && cell(0, 4, 4) === '采用环保材料' && cell(0, 4, 5) === '检测报告' &&
      cell(1, 1, 2) === '12' && /模板测试项目 页眉/.test(outHead) && !/documentProtection/.test(outSet) &&
      fr.stats.fields >= 4 && fr.stats.placeholders === 3 && fr.stats.headers === 1 &&
      fr.stats.leftover.indexOf('未知字段') >= 0 && fr.stats.clauseRows >= 2;
    report('通用模板引擎：占位符、段落/表格字段、逐行与横排条文表、页眉、去保护、未知占位符统计',
      !!(analysisOk && fillOk), JSON.stringify({ analysisOk: analysisOk, fillOk: fillOk, sum: an.summary, stats: fr.stats, t0: outTbls[0], t1: outTbls[1] }));

    const storeDir = path.join(PROFILE, 'tpl-store');
    const a1 = await STORE.addTemplate(storeDir, 'self', tplFile, '');
    const a2 = await STORE.addTemplate(storeDir, 'self', tplFile, '');
    const l1 = STORE.listTemplates(storeDir, 'self');
    const act0 = STORE.getActiveTemplate(storeDir, 'self');
    STORE.setActive(storeDir, 'self', a1.template && a1.template.id);
    const act1 = STORE.getActiveTemplate(storeDir, 'self');
    const l2 = STORE.listTemplates(storeDir, 'self');
    const rm = STORE.removeTemplate(storeDir, 'self', a1.template && a1.template.id);
    const act2 = STORE.getActiveTemplate(storeDir, 'self');
    let builtinDelErr = false;
    try { STORE.removeTemplate(storeDir, 'self', 'builtin'); } catch (e) { builtinDelErr = true; }
    const storeOk = a1.ok && a1.existed === false && a2.existed === true && a2.template.id === a1.template.id &&
      l1.length === 2 && act0.builtin === true && act1.builtin === false && act1.id === a1.template.id &&
      l2.filter(function (x) { return x.active; }).length === 1 && l2.some(function (x) { return x.id === a1.template.id && x.active; }) &&
      rm.ok && rm.activeReset === true && act2.builtin === true && builtinDelErr && STORE.listTemplates(storeDir, 'self').length === 1;
    report('模板库：三类独立目录、同文件去重、设为当前、删除当前回退内置、内置不可删除',
      storeOk, JSON.stringify({ a1: a1.ok, a2: a2.existed, l1: l1.length, act0: act0.id, act1: act1.id, act2: act2.id, rm: rm, builtinDelErr: builtinDelErr }));

    /* 前端模板管理窗口与语义数据 */
    const customTpl = {
      id: 'tpl_demo_1', name: '我的自评估模板', builtin: false, active: true, createdAt: Date.now(), size: 12345,
      originalName: '我的自评估模板.docx',
      ai: { status: 'ok', model: 'test-model', fields: 2, tables: 1 },
      analysis: {
        summary: { placeholders: 2, supportedPlaceholders: 2, fields: 6, clauseTables: 1, clauseRows: 8 },
        placeholders: [{ token: '项目名称', supported: true }, { token: '5.1.1.得分', supported: true }],
        fields: [{ label: '项目名称' }, { label: '建设单位' }],
        clauseTables: 1, usable: true
      }
    };
    const builtinSelf = { id: 'builtin', name: '内置自评估模板', builtin: true, active: false, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } };
    const builtinSz = { id: 'builtin', name: '内置绿色专篇模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } };
    const builtinRv = { id: 'builtin', name: '内置审查报告模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } };
    tplMockList = {
      ok: true,
      kinds: [
        { key: 'self', label: '自评估报告', activeId: 'tpl_demo_1', activeName: '我的自评估模板', templates: [builtinSelf, customTpl] },
        { key: 'shenzhen', label: '绿色专篇（设计阶段）', activeId: 'builtin', activeName: '内置绿色专篇模板', templates: [builtinSz] },
        { key: 'review', label: '施工图审查报告', activeId: 'builtin', activeName: '内置审查报告模板', templates: [builtinRv] }
      ],
      help: {
        placeholders: [{ token: '{{项目名称}}', desc: '项目名称' }, { token: '{{5.1.1.得分}}', desc: '条文得分或控制项结论' }],
        autoRules: ['表格里出现条文号且表头有得分/结论/措施时按条文号自动填。']
      }
    };
    await run(`window.__gbTest.openTemplateManager('self')`);
    await new Promise(r => setTimeout(r, 180));
    const ui1 = await run(`(function(){
      var root = document.getElementById('tplMg'), body = document.getElementById('tplBody');
      return { hidden: root.hidden, tabs: root.querySelectorAll('.tpl-tab').length, text: body ? body.textContent : '',
        hasCur: /当前导出模板：我的自评估模板/.test(body.textContent || ''),
        hasAnalysis: /识别结果：占位符 2 个（支持 2）/.test(body.textContent || ''),
        hasAi: /模型补漏：新增字段 2 个、条文表 1 张/.test(body.textContent || ''),
        hasRemap: !!body.querySelector('[data-tpl-act="remap"]') && /重新补漏/.test((body.querySelector('[data-tpl-act="remap"]') || {}).textContent || ''),
        hasHelp: body.textContent.indexOf('{{项目名称}}') >= 0 };
    })()`);
    const ui2 = await run(`(function(){
      var root = document.getElementById('tplMg');
      var tab = root.querySelector('[data-tpl-kind="shenzhen"]');
      if (tab) tab.click();
      var body = document.getElementById('tplBody');
      var out = { tabOn: !!root.querySelector('[data-tpl-kind="shenzhen"].on'), text: body ? body.textContent : '' };
      document.getElementById('tplX').click();
      out.closed = document.getElementById('tplMg').hidden;
      return out;
    })()`);
    const semOut = await run(`(function(){
      var T = window.__gbTest;
      T.rvSetProj({ name: '语义测试项目', builder: '语义建设单位', partners: '语义设计单位', level: '二星级' });
      var s511 = window.__gbSt('5.1.1'); s511.v = 'y';
      var self = T.selfSemantic(), sz = T.szSemantic(), rv = T.rvSemantic();
      return { selfName: self.project.name, selfBuilder: self.project.builder, selfLevel: self.summary.starLabel,
        ctl: self.clauses['5.1.1'].status, ctlKind: self.clauses['5.1.1'].kind, n: Object.keys(self.clauses).length,
        q: self.summary.q, szName: sz.project.name, szStage: sz.summary.stage, rvName: rv.project.name, rvStage: rv.summary.stage,
        hasSzMeasure: !!(sz.clauses['5.2.1'] && typeof sz.clauses['5.2.1'].measure === 'string'),
        hasRvClause: !!(rv.clauses['7.1.1'] || rv.clauses['4.1.1']) };
    })()`);
    tplMockList = null;
    report('模板管理窗口：三个模板页签加智能识别页签、自定义当前模板、识别摘要、模型补漏状态、占位符说明与语义数据构建',
      !!(ui1 && !ui1.hidden && ui1.tabs === 4 && ui1.hasCur && ui1.hasAnalysis && ui1.hasAi && ui1.hasRemap && ui1.hasHelp &&
        ui2 && ui2.tabOn && /当前导出模板：内置绿色专篇模板/.test(ui2.text || '') && ui2.closed &&
        semOut && semOut.selfName === '语义测试项目' && semOut.selfBuilder === '语义建设单位' &&
        semOut.selfLevel === '二星级' && semOut.ctl === 'y' && semOut.ctlKind === 'control' && semOut.n > 100 &&
        semOut.szName === '语义测试项目' && semOut.szStage === '设计阶段' && semOut.rvName === '语义测试项目' &&
        semOut.rvStage === '施工图审查' && semOut.hasSzMeasure && semOut.hasRvClause),
      JSON.stringify({ ui1: { hidden: ui1 && ui1.hidden, tabs: ui1 && ui1.tabs, hasCur: ui1 && ui1.hasCur, hasAnalysis: ui1 && ui1.hasAnalysis, hasAi: ui1 && ui1.hasAi, hasRemap: ui1 && ui1.hasRemap, hasHelp: ui1 && ui1.hasHelp },
        ui2: { tabOn: ui2 && ui2.tabOn, closed: ui2 && ui2.closed, okText: /当前导出模板：内置绿色专篇模板/.test((ui2 && ui2.text) || '') }, semOut: semOut }));
  } catch (e) { report('多模板第一版回归', false, String(e && e.stack || e)); }

  /* 59. 多模板：本地规则优先 + 大模型补漏映射（校验、填充、缓存与界面） */
  try {
    const JSZip = require('../desktop/lib/jszip.min.js');
    const TPL = require('../desktop/template-engine.js');
    const STORE = require('../desktop/template-store.js');
    function xp(t) { return '<w:p><w:r><w:t xml:space="preserve">' + String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</w:t></w:r></w:p>'; }
    function xc(t) { return '<w:tc>' + xp(t) + '</w:tc>'; }
    function xr(cells) { return '<w:tr>' + cells.map(xc).join('') + '</w:tr>'; }
    function xt(rows) { return '<w:tbl>' + rows.map(xr).join('') + '</w:tbl>'; }
    const aiXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      xp('项目名称：________') +
      xp('本工程名称：________') +
      xp('项目业主：________') +
      xp('日期：{{日期}}') +
      xt([['业主单位', ''], ['建筑类型', '住宅建筑']]) +
      xt([['条款', '自评分值', '是否达标', '设计做法', '附件资料'],
        ['5.1.1', '', '', '', ''], ['5.2.1', '', '', '', '']]) +
      xt([['项目', '5.1.1', '5.2.1'], ['自评项', '', ''], ['做法', '', '']]) +
      '</w:body></w:document>';
    const z = new JSZip();
    z.file('word/document.xml', aiXml);
    const buf = await z.generateAsync({ type: 'nodebuffer' });
    const an = await TPL.analyzeBuffer(buf);
    const outline = await TPL.outlineForAI(buf);
    const msgs = TPL.aiMapMessages('self', outline, an);
    const promptOk = outline.paragraphs.length === 4 && outline.tables.length === 3 &&
      outline.paragraphs[1].block === 1 && /本工程名称/.test(outline.paragraphs[1].text) &&
      msgs.length === 2 && /project\.name/.test(msgs[1].content) && /本工程名称/.test(msgs[1].content);
    let parseOk = false, badParse = false;
    try { badParse = false; const p1 = TPL.parseAiMapResponse('```json\n{"fields":[{"block":1,"key":"project.name"}],"clauseTables":[]}\n```'); parseOk = p1.fields.length === 1 && p1.clauseTables.length === 0; }
    catch (e) { parseOk = false; }
    try { TPL.parseAiMapResponse('不是 JSON'); } catch (e) { badParse = true; }
    const rawMap = {
      fields: [
        { block: 1, row: null, col: null, key: 'project.name', label: '本工程名称' },
        { block: 2, key: 'project.builder', label: '项目业主' },
        { block: 4, row: 0, col: 1, key: 'project.builder', label: '业主单位' },
        { block: 999, key: 'project.name', label: '越界' },
        { block: 0, key: 'not.allowed', label: '未知字段' },
        { block: 5, row: 0, col: 0, key: 'project.name', label: '条款' },
        { block: 4, row: 0, col: 0, key: 'project.name', label: '业主单位' },
        { block: 1, row: 0, col: 0, key: 'project.name', label: '类型不符' },
        { block: 0, key: 'project.builder', label: '项目名称' },
        { block: 4, row: 1, col: 1, key: 'project.builder', label: '建筑类型' }
      ],
      clauseTables: [
        { block: 5, mode: 'row', headerRow: 0, clauseCol: 0, columns: { score: 1, status: 2, measure: 3, materials: 4 } },
        { block: 4, mode: 'row', headerRow: 0, clauseCol: 0, columns: { score: 1 } },
        { block: 6, mode: 'transposed', headerRow: 0, rowTypes: { '1': 'status', '2': 'measure' } },
        { block: 5, mode: 'row', headerRow: 0, clauseCol: 0, columns: { title: 1 } }
      ]
    };
    const validMap = await TPL.validateAiMap(buf, rawMap);
    const mapOk = validMap.fields.length === 5 && validMap.clauseTables.length === 2 &&
      validMap.fields.some(function (f) { return f.block === 1 && f.key === 'project.name'; }) &&
      validMap.clauseTables.some(function (t) { return t.block === 5 && t.mode === 'row'; }) &&
      validMap.clauseTables.some(function (t) { return t.block === 6 && t.mode === 'transposed'; });
    const sem = {
      project: { name: '模型补漏项目', builder: '模型建设单位', type: '公共建筑' },
      summary: { q: 70, starLabel: '二星级' },
      clauses: {
        '5.1.1': { kind: 'control', status: 'y', title: '室内空气', materials: ['检测报告'] },
        '5.2.1': { kind: 'score', score: 12, title: '装修', measure: '采用环保材料', materials: ['检测报告'] }
      }
    };
    const fr = await TPL.fillBuffer(buf, 'self', sem, validMap);
    const oz = await JSZip.loadAsync(fr.buf);
    const ox = await oz.file('word/document.xml').async('string');
    const ot = (ox.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) || []).map(function (t) { return TPL._internals.tableGrid(t); });
    const cl = function (ti, r, c) { return (ot[ti] && ot[ti][r] && ot[ti][r][c]) || ''; };
    const fillOk = /项目名称：模型补漏项目/.test(ox) &&
      /本工程名称：模型补漏项目/.test(ox) && /项目业主：模型建设单位/.test(ox) &&
      /日期：\d{4}年\d{2}月/.test(ox) &&
      cl(0, 0, 1) === '模型建设单位' && cl(0, 1, 1) === '公共建筑' &&
      cl(1, 1, 1) === '满足' && cl(1, 1, 2) === '满足' && cl(1, 1, 4) === '检测报告' &&
      cl(1, 2, 1) === '12' && cl(1, 2, 2) === '12' && cl(1, 2, 3) === '采用环保材料' && cl(1, 2, 4) === '检测报告' &&
      cl(2, 1, 1) === '满足' && cl(2, 1, 2) === '12' && cl(2, 2, 2) === '采用环保材料' &&
      fr.stats.aiUsed === true && fr.stats.aiFields >= 3 && fr.stats.aiTables === 2;
    report('模型补漏：结构大纲/提示词/解析、映射白名单与目标校验、本地优先且模型补齐段落/单元格/逐行与横排条文表',
      !!(promptOk && parseOk && badParse && mapOk && fillOk),
      JSON.stringify({ promptOk: promptOk, parseOk: parseOk, badParse: badParse, mapOk: mapOk, valid: validMap, fillOk: fillOk, stats: fr.stats, t: ot }));

    const stDir = path.join(PROFILE, 'tpl-ai-store');
    const f = path.join(PROFILE, '模型补漏模板.docx');
    fs.writeFileSync(f, buf);
    const a1 = await STORE.addTemplate(stDir, 'self', f, '');
    STORE.updateTemplateAi(stDir, 'self', a1.template.id, { status: 'ok', model: 'test-model', fields: 5, tables: 2, updatedAt: 123 }, validMap);
    STORE.setActive(stDir, 'self', a1.template.id);
    const mid = STORE.getActiveTemplate(stDir, 'self');
    const meta = STORE.getTemplateMeta(stDir, 'self', a1.template.id);
    const list = STORE.listTemplates(stDir, 'self');
    const custom = list.filter(function (x) { return x.id === a1.template.id; })[0] || {};
    const cacheOk = mid.aiMap && mid.aiMap.fields.length === 5 && mid.aiMap.clauseTables.length === 2 &&
      meta.aiMap && meta.aiMap.fields.length === 5 && custom.ai && custom.ai.status === 'ok' &&
      custom.ai.model === 'test-model' && custom.ai.fields === 5 && custom.ai.tables === 2;
    report('模型补漏缓存：映射写入模板 meta、当前模板导出可读取、模板列表返回补漏状态与数量',
      !!cacheOk, JSON.stringify({ cacheOk: cacheOk, ai: custom.ai, mapFields: mid.aiMap && mid.aiMap.fields && mid.aiMap.fields.length }));

    /* 前端模型补漏按钮与重新补漏 IPC 调用 */
    STORE.removeTemplate(stDir, 'self', a1.template.id);
    tplMockList = {
      ok: true,
      kinds: [
        { key: 'self', label: '自评估报告', activeId: 'builtin', activeName: '内置自评估模板', templates: [
          { id: 'builtin', name: '内置自评估模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } },
          { id: 'tpl_remap_1', name: '补漏测试模板', builtin: false, active: false, createdAt: Date.now(), size: 1000,
            ai: { status: 'skipped', reason: '未启用智能识别模型' },
            analysis: { summary: { placeholders: 0, supportedPlaceholders: 0, fields: 1, clauseTables: 0, clauseRows: 0 }, placeholders: [], fields: [], clauseTables: 0, usable: true } }
        ] },
        { key: 'shenzhen', label: '绿色专篇（设计阶段）', activeId: 'builtin', activeName: '内置绿色专篇模板', templates: [{ id: 'builtin', name: '内置绿色专篇模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] },
        { key: 'review', label: '施工图审查报告', activeId: 'builtin', activeName: '内置审查报告模板', templates: [{ id: 'builtin', name: '内置审查报告模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] }
      ],
      help: { placeholders: [], autoRules: [] }
    };
    const updatedList = JSON.parse(JSON.stringify(tplMockList));
    updatedList.kinds[0].templates[1].ai = { status: 'ok', model: 'test-model', fields: 1, tables: 1 };
    let remapCalls = 0;
    tplRemapPayload = null;
    tplUploadPayload = null;
    tplMockUpload = null;
    tplMockRemap = function () {
      remapCalls++;
      return { ok: true, ai: { status: 'ok', model: 'test-model', fields: 1, tables: 1 }, templateList: updatedList.kinds[0].templates };
    };
    const prevAiCfg = await run(`localStorage.getItem('gbrpt_ai_cfg_v1')`);
    const prevAiUse = await run(`localStorage.getItem('gbrpt_tpl_ai_use_v1')`);
    await run(`(function(){ try { localStorage.removeItem('gbrpt_ai_cfg_v1'); localStorage.removeItem('gbrpt_tpl_ai_use_v1'); } catch(e){} })()`);
    await run(`window.__gbTest.openTemplateManager('self')`);
    await new Promise(r => setTimeout(r, 180));
    const noModelUi = await run(`(function(){
      var body = document.getElementById('tplBody');
      var sw = document.getElementById('tplAiUse');
      var cfgBtn = body ? body.querySelector('[data-tpl-act="open-ai"]') : null;
      var tabs = Array.prototype.map.call(document.querySelectorAll('#tplTabs .tpl-tab'), function(x){ return x.textContent; });
      return { text: body ? body.textContent : '', hasSwitch: !!sw, disabled: !!(sw && sw.disabled), checked: !!(sw && sw.checked),
        hasCfgBtn: !!cfgBtn, tabs: tabs, title: (document.getElementById('btnTemplate') || {}).textContent || '',
        homeAI: !!document.getElementById('btnAI'), askModal: !!document.getElementById('tplAiAsk') };
    })()`);
    /* 未配置模型：开关置灰、上传直接走本地规则；点模型补漏切到智能识别页签 */
    tplUploadPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="upload"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 120));
    const noModelUpload = { payload: tplUploadPayload };
    const remapCallsBeforeNoModel = remapCalls;
    tplRemapPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="remap"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 180));
    const noModelRemapCalls = remapCalls;
    const noModelRemapPayload = tplRemapPayload;
    const aiTabState = await run(`(function(){
      var aiPane = document.getElementById('aiPane'), body = document.getElementById('tplBody');
      var onTab = document.querySelector('#tplTabs .tpl-tab.on');
      return { aiVisible: !!(aiPane && !aiPane.hidden), tplHidden: !!(body && body.hidden),
        on: (onTab || {}).textContent || '', hasEngine: !!document.getElementById('aiEngine'),
        hasSaveBtn: !!document.getElementById('aiSaveBtn'), hasOldClose: !!document.getElementById('aiClose'),
        hasMask: !!document.getElementById('aiMask'), sum: (document.getElementById('tplSum') || {}).textContent || '',
        tip: (document.getElementById('tplTip') || {}).textContent || '' };
    })()`);
    /* 页签切换不丢智能识别表单和日志 */
    await run(`(function(){ var m = document.getElementById('aiModel'); if (m) m.value = '草稿模型';
      var lg = document.getElementById('aiLog'); if (lg) lg.textContent = '保留日志';
      document.querySelector('#tplTabs [data-tpl-kind="self"]').click(); })()`);
    await new Promise(r => setTimeout(r, 80));
    const backSelf = await run(`(function(){
      var sw = document.getElementById('tplAiUse');
      return { bodyVisible: !document.getElementById('tplBody').hidden, aiHidden: document.getElementById('aiPane').hidden,
        swDisabled: !!(sw && sw.disabled) };
    })()`);
    await run(`document.querySelector('#tplTabs [data-tpl-kind="ai"]').click()`);
    await new Promise(r => setTimeout(r, 60));
    const aiPreserved = await run(`({ model: (document.getElementById('aiModel') || {}).value, log: (document.getElementById('aiLog') || {}).textContent })`);
    /* 在内嵌智能识别页签保存模型配置，回到模板页签后开关变为可用 */
    await run(`(function(){
      var e = document.getElementById('aiEngine'); e.value = 'custom'; e.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('aiBase').value = 'https://example.test/v1';
      document.getElementById('aiModel').value = 'test-model';
      document.getElementById('aiSaveBtn').click();
    })()`);
    await new Promise(r => setTimeout(r, 80));
    const savedCfgRaw = await run(`localStorage.getItem('gbrpt_ai_cfg_v1')`);
    await run(`document.querySelector('#tplTabs [data-tpl-kind="self"]').click()`);
    await new Promise(r => setTimeout(r, 100));
    const configuredUi = await run(`(function(){
      var sw = document.getElementById('tplAiUse'), body = document.getElementById('tplBody'), hint = document.getElementById('tplAiHint');
      return { text: body ? body.textContent : '', disabled: !!(sw && sw.disabled), checked: !!(sw && sw.checked),
        hintHidden: !!(hint && hint.hidden) };
    })()`);
    /* 轻量开关：开启后上传带 model，关闭后上传带 local；选择被记住 */
    const toggleOn = await run(`(function(){
      var sw = document.getElementById('tplAiUse'); sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true }));
      var hint = document.getElementById('tplAiHint');
      return { stored: localStorage.getItem('gbrpt_tpl_ai_use_v1'), hintHidden: !!(hint && hint.hidden) };
    })()`);
    tplUploadPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="upload"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 120));
    const upModelPayload = tplUploadPayload;
    const toggleOff = await run(`(function(){
      var sw = document.getElementById('tplAiUse'); sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true }));
      var hint = document.getElementById('tplAiHint');
      return { stored: localStorage.getItem('gbrpt_tpl_ai_use_v1'), hintHidden: !!(hint && hint.hidden) };
    })()`);
    tplUploadPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="upload"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 120));
    const upLocalPayload = tplUploadPayload;
    /* 模型补漏按钮：已配置时点击即调用，不再弹询问框 */
    tplMockList = updatedList;
    tplRemapPayload = null;
    const remapCallsBeforeClick = remapCalls;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="remap"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 220));
    const afterRemap = await run(`(function(){
      var body = document.getElementById('tplBody');
      var te = document.getElementById('toast');
      return { text: body ? body.textContent : '', toast: te ? te.textContent : '', closed: document.getElementById('tplMg').hidden };
    })()`);
    await run(`(function(){
      var p = ${JSON.stringify(prevAiCfg)}, u = ${JSON.stringify(prevAiUse)};
      try {
        if (p == null) localStorage.removeItem('gbrpt_ai_cfg_v1'); else localStorage.setItem('gbrpt_ai_cfg_v1', p);
        if (u == null) localStorage.removeItem('gbrpt_tpl_ai_use_v1'); else localStorage.setItem('gbrpt_tpl_ai_use_v1', u);
      } catch(e){}
      document.getElementById('tplX').click();
    })()`);
    tplMockList = null;
    tplMockRemap = null;
    const switchUiOk = noModelUi && noModelUi.hasSwitch && noModelUi.disabled === true && noModelUi.checked === false &&
      noModelUi.hasCfgBtn === true && noModelUi.askModal === false && noModelUi.homeAI === false &&
      /识别与模板/.test(noModelUi.title || '') &&
      noModelUi.tabs && noModelUi.tabs.join('|') === '智能识别|自评估模板|绿色专篇模板|审查报告模板' &&
      /上传模板时使用大模型补漏/.test(noModelUi.text || '') && /未配置模型/.test(noModelUi.text || '') && /去配置/.test(noModelUi.text || '') &&
      noModelUpload.payload && noModelUpload.payload.aiChoice === 'local' &&
      remapCallsBeforeNoModel === 0 && noModelRemapCalls === 0 && noModelRemapPayload === null &&
      aiTabState.aiVisible === true && aiTabState.tplHidden === true && aiTabState.on === '智能识别' &&
      aiTabState.hasEngine === true && aiTabState.hasSaveBtn === true && aiTabState.hasOldClose === false && aiTabState.hasMask === false &&
      /模型配置与识别选项/.test(aiTabState.sum || '') && /系统安全存储/.test(aiTabState.tip || '') &&
      backSelf.bodyVisible === true && backSelf.aiHidden === true && backSelf.swDisabled === true &&
      aiPreserved.model === '草稿模型' && aiPreserved.log === '保留日志' &&
      savedCfgRaw && /test-model/.test(savedCfgRaw) && /example\.test/.test(savedCfgRaw) &&
      configuredUi.disabled === false && configuredUi.checked === false && configuredUi.hintHidden === true &&
      /当前模型：test-model/.test(configuredUi.text || '') &&
      toggleOn.stored === '1' && toggleOn.hintHidden === false &&
      upModelPayload && upModelPayload.aiChoice === 'model' && upModelPayload.cfg && upModelPayload.cfg.model === 'test-model' &&
      toggleOff.stored === '0' && toggleOff.hintHidden === true &&
      upLocalPayload && upLocalPayload.aiChoice === 'local' && upLocalPayload.cfg && upLocalPayload.cfg.model === 'test-model' &&
      remapCallsBeforeClick === 0 && remapCalls === 1 && tplRemapPayload && tplRemapPayload.kind === 'self' &&
      tplRemapPayload.id === 'tpl_remap_1' && tplRemapPayload.aiChoice === 'model' &&
      tplRemapPayload.cfg && tplRemapPayload.cfg.model === 'test-model' &&
      /模型补漏完成：新增字段 1 个、条文表 1 张/.test(afterRemap.toast || '') &&
      /模型补漏：新增字段 1 个、条文表 1 张/.test(afterRemap.text || '');
    report('统一入口「识别与模板」：4 个页签切换、智能识别内嵌不丢表单和日志、未配置开关置灰并可跳转、上传按开关走本地/模型、模型补漏点击即调用',
      !!switchUiOk, JSON.stringify({ noModelUi: noModelUi, noModelUpload: noModelUpload && noModelUpload.payload && noModelUpload.payload.aiChoice, noModelRemapCalls: noModelRemapCalls, aiTabState: aiTabState, backSelf: backSelf, aiPreserved: aiPreserved, configuredUi: configuredUi && { disabled: configuredUi.disabled, checked: configuredUi.checked, hintHidden: configuredUi.hintHidden, hasModel: /当前模型：test-model/.test(configuredUi.text || '') }, toggleOn: toggleOn, toggleOff: toggleOff, upModel: upModelPayload && { aiChoice: upModelPayload.aiChoice, model: upModelPayload.cfg && upModelPayload.cfg.model }, upLocal: upLocalPayload && { aiChoice: upLocalPayload.aiChoice, model: upLocalPayload.cfg && upLocalPayload.cfg.model }, remapCalls: remapCalls, payload: tplRemapPayload && { kind: tplRemapPayload.kind, id: tplRemapPayload.id, aiChoice: tplRemapPayload.aiChoice, model: tplRemapPayload.cfg && tplRemapPayload.cfg.model }, afterToast: afterRemap && afterRemap.toast }));
  } catch (e) { report('模型补漏映射回归', false, String(e && e.stack || e)); }

  /* 60. 历史报告导入到新标签后，未绑定文件的报告不能被判为“已保存”，改内容要标记未保存，关标签要确认 */
  try {
    const imported60 = path.join(PROFILE, 'e2e-report.docx');
    pickReportMock = async (filePath) => {
      const target = filePath || imported60;
      if (!fs.existsSync(target)) return { ok: false, error: '缺少测试报告' };
      const JSZip = require('../desktop/lib/jszip.min.js');
      const zip = await JSZip.loadAsync(fs.readFileSync(target));
      const f = zip.file('word/document.xml');
      if (!f) return { ok: false, error: 'missing xml' };
      return { ok: true, path: target, xml: await f.async('string') };
    };
    const store60 = { manifest: null, bodies: {} };
    autoGetMock = async () => {
      if (!store60.manifest) return { ok: true, format: 2, active: 0, docs: [] };
      const docs = [];
      for (const id of store60.manifest.order) {
        if (!(id in store60.bodies)) continue;
        const mi = (store60.manifest.meta && store60.manifest.meta[id]) || {};
        docs.push({ id, body: store60.bodies[id], sig: mi.sig || '', hash: mi.hash || '#/', scroll: mi.scroll || 0 });
      }
      let active = 0;
      const ai = docs.findIndex(d => d.id === store60.manifest.activeId);
      if (ai >= 0) active = ai;
      return { ok: true, format: 2, active, docs };
    };
    autoPatchMock = async (e, p) => {
      store60.manifest = { order: p.order.slice(), active: p.active, activeId: p.order[p.active] || '', meta: JSON.parse(JSON.stringify(p.meta || {})) };
      (p.changed || []).forEach(c => { store60.bodies[c.id] = c.body; });
      return { ok: true };
    };
    const w60 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-60' }
    });
    await w60.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const run60 = code => w60.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const before60 = await run60(`(function(){
      var d = window.__gbTest.docList()[0] || {};
      return { dirty: !!d.dirty, n: window.__gbTest.docList().length };
    })()`);
    await run60(`document.getElementById('btnImportReport').click(); true`);
    for (let i = 0; i < 60; i++) {
      const open = await run60(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    await run60(`document.getElementById('ipvNew').click(); true`);
    await new Promise(r => setTimeout(r, 550));
    const afterImport60 = await run60(`(function(){
      var list = window.__gbTest.docList();
      var a = list.filter(function(d){ return d.active; })[0] || {};
      return { n: list.length, dirty: !!a.dirty, file: a.file || '',
        tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    await run60(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      if (el) { el.value = '导入后改名'; el.dispatchEvent(new Event('input', { bubbles: true })); }
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 550));
    const afterEdit60 = await run60(`(function(){
      var list = window.__gbTest.docList();
      var a = list.filter(function(d){ return d.active; })[0] || {};
      return { n: list.length, dirty: !!a.dirty, name: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    const closeTry60 = await run60(`(function(){
      window.__cf60 = [];
      window.confirm = function(m){ window.__cf60.push(String(m || '')); return false; };
      var x = document.querySelector('#fileTabs .ftab.on .ft-x');
      if (x) x.click();
      return { asked: window.__cf60.slice(), n: window.__gbTest.docList().length };
    })()`);
    w60.destroy();
    pickReportMock = null; autoGetMock = null; autoPatchMock = null;
    const ok60 = !!(before60 && before60.n === 1 && before60.dirty === false &&
      afterImport60 && afterImport60.n === 2 && afterImport60.dirty === true && !afterImport60.file &&
      afterImport60.tag === '尚未保存到文件' &&
      afterEdit60 && afterEdit60.dirty === true && afterEdit60.name === '导入后改名' &&
      afterEdit60.tag === '尚未保存到文件' &&
      closeTry60 && closeTry60.asked.length === 1 && /没保存到文件/.test(closeTry60.asked[0]) &&
      closeTry60.n === 2);
    report('导入历史报告到新标签：状态显示尚未保存到文件、编辑后仍为未保存、关标签弹出确认不静默丢弃',
      ok60, JSON.stringify({ before60, afterImport60, afterEdit60, closeTry60 }));
  } catch (e) { report('导入新标签未保存判定回归', false, String(e && e.stack || e)); }

  /* 61. 副窗口显式保存成功后不再显示“临时窗口·关闭即丢”；PDF 导入不把未勾选控制项判成不达标 */
  try {
    const pdf61 = [
      '项目名称：PDF控制项测试',
      '4.1.1 控制项一',
      '□达标 □不达标',
      '4.1.2 控制项二',
      '□达标 □不达标',
      '4.1.3 控制项三',
      '√达标 □不达标',
      '4.1.4 控制项四',
      '□达标 √不达标',
      '4.1.5 控制项五',
      '√达标 √不达标'
    ].join('\n');
    const pdfr61 = await run(`(function(){
      var r = window.__gbParsePdf(${JSON.stringify(pdf61)});
      function v(id){ return (r.c[id] || {}).v; }
      return { a: v('4.1.1'), b: v('4.1.2'), c: v('4.1.3'), d: v('4.1.4'), e: v('4.1.5') };
    })()`);

    autoGetMock = async () => ({ ok: false, local: true });
    autoPatchMock = null; autoSetMock = null;
    saveProjectMock = async () => ({ ok: true, path: 'C:\\tmp\\副窗口显式保存.gbr' });
    const w61 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-61' }
    });
    await w61.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 950));
    const run61 = code => w61.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const tagBefore61 = await run61(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
    await run61(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      if (el) { el.value = '副窗口保存测试'; el.dispatchEvent(new Event('input', { bubbles: true })); }
      window.__gbTest.docSave(false);
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 400));
    const tagAfter61 = await run61(`(function(){
      var e = document.getElementById('saveTag');
      var d = window.__gbTest.docList()[0] || {};
      return { text: e.textContent, title: e.title, file: d.file || '', dirty: !!d.dirty, name: d.name || '' };
    })()`);
    await run61(`(function(){
      var s = window.__gbSt('7.1.1'); s.ev = s.ev || {}; s.ev.__bound61 = 'x'; window.__gbTest.touch();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 380));
    const tagDirty61 = await run61(`(function(){
      var e = document.getElementById('saveTag');
      var d = window.__gbTest.docList()[0] || {};
      return { text: e.textContent, title: e.title, dirty: !!d.dirty };
    })()`);
    w61.destroy();
    saveProjectMock = null; autoGetMock = null; autoPatchMock = null; autoSetMock = null;

    const ok61 = !!(pdfr61 && pdfr61.a === '' && pdfr61.b === '' && pdfr61.c === 'y' &&
      pdfr61.d === 'n' && pdfr61.e === 'y' &&
      tagBefore61 && tagBefore61.text === '临时窗口·关闭即丢' &&
      tagAfter61 && tagAfter61.text === '已保存到项目文件' &&
      /已保存到 \.gbr 项目文件/.test(tagAfter61.title || '') &&
      !/关闭即丢|不会恢复/.test(tagAfter61.title || '') &&
      /副窗口显式保存\.gbr$/.test(tagAfter61.file || '') && tagAfter61.dirty === false &&
      tagDirty61 && tagDirty61.text === '尚未保存到文件' && tagDirty61.dirty === true &&
      !/关闭即丢|不会恢复/.test(tagDirty61.title || ''));
    report('副窗口显式保存成功后状态恢复已保存到项目文件、再修改不显示关闭即丢；PDF 导入两格都空保持待确认、仅第二格勾选才判不达标',
      ok61, JSON.stringify({ pdfr61, tagBefore61, tagAfter61, tagDirty61 }));
  } catch (e) { report('副窗口保存状态与 PDF 控制项判定回归', false, String(e && e.stack || e)); }

  /* 62. 导出写盘统一原子化（临时文件改名 + 占用时留 .bak）；专篇/审查单独导出共用项目名称、面积、控制项检查 */
  try {
    const aw = require('../desktop/atomic-write.js');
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
      return /writeFileAtomicSync/.test(s) && !/writeFileSync\(outPath|writeFile\(outPath|renameSync\(tmpOut/.test(s);
    });

    let szCalls62 = 0, rvCalls62 = 0;
    szExportMock = async () => { szCalls62++; return { ok: true, path: path.join(PROFILE, '绿色专篇检查.docx'), stats: {} }; };
    rvExportMock = async () => { rvCalls62++; return { ok: true, path: path.join(PROFILE, '审查报告检查.docx'), stats: {} }; };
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
      T.rvSetProj({ name: '导出检查测试项目', type: '公共建筑' });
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
    szExportMock = null; rvExportMock = null;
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
    const ce = require('../desktop/checklist-export.js');
    const JSZip63 = require('../desktop/lib/jszip.min.js');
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
      /清单测试项目/.test(xml63) && /2026-12-18 10:00/.test(xml63) && /需处理/.test(xml63) && /提醒/.test(xml63) &&
      /4\.1\.1 控制项待确认/.test(xml63) && /面积&lt;10 &amp; 未填/.test(xml63) && /修改记录/.test(xml63) &&
      /w:orient="landscape"/.test(xml63);
    const xmlEmpty63 = ce.buildDocumentXml({ projectName: '空报告', mode: 'export', items: [] });
    const emptyOk63 = /未发现问题/.test(xmlEmpty63) && !/<w:tbl>/.test(xmlEmpty63);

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
    checklistExportMock = async (p) => { cap63 = p; return { ok: true, path: 'C:\\tmp\\清单导出测试项目-体检清单.docx', dir: 'C:\\tmp' }; };
    await run(`document.getElementById('preExport').click(); true`);
    await new Promise(r => setTimeout(r, 220));
    const done63 = await run(`(function(){
      var r = document.getElementById('expDone');
      return { open: !r.hidden, sum: document.getElementById('expDoneSum').textContent,
        body: document.getElementById('expDoneBody').textContent,
        hasBtn: !!r.querySelector('[data-exp-open]'),
        dirBtn: document.getElementById('expDoneDir').textContent };
    })()`);
    const pre66 = await run(`(function(){ document.getElementById('expDoneClose').click(); document.getElementById('preX').click(); return true; })()`);
    checklistExportMock = null;
    const listOk63 = ui63 && ui63.open && ui63.copy === '复制清单' && ui63.exp === '导出体检清单' &&
      /绿色建筑自评估报告 · 全报告体检清单/.test(copied63) && /项目名称：清单导出测试项目/.test(copied63) &&
      /4\.1\.1 控制项待确认/.test(copied63) && /\[需处理\]/.test(copied63) &&
      cap63 && cap63.fileName === '清单导出测试项目-体检清单.docx' &&
      cap63.data && cap63.data.mode === 'check' && cap63.data.projectName === '清单导出测试项目' &&
      Array.isArray(cap63.data.items) && cap63.data.items.length > 0 &&
      cap63.data.items.some(function (x) { return x && x.id === '4.1.1' && x.title === '4.1.1 控制项待确认'; }) &&
      done63.open && /已导出 1 份/.test(done63.sum) && /清单导出测试项目-体检清单\.docx/.test(done63.body) &&
      done63.hasBtn && done63.dirBtn === '打开文件夹';
    report('体检结果可导出：生成含项目/时间/等级/条文/说明/修改记录的 Word 清单，弹层可复制清单并导出 .docx',
      !!(docOk63 && emptyOk63 && listOk63),
      JSON.stringify({ docOk63, emptyOk63, ui63, copyLen: copied63.length, done63, payload: cap63 && { fileName: cap63.fileName, mode: cap63.data.mode, n: cap63.data.items.length } }));
  } catch (e) { report('体检清单导出回归', false, String(e && e.stack || e)); }

  /* 64. 导出数据构建异常统一兜底：自评估/专篇/审查/全部导出都不再点击后无提示 */
  try {
    let rv64 = 0;
    rvExportMock = async () => { rv64++; return { ok: true, path: 'C:\\tmp\\不该调用.docx', stats: {} }; };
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
      T.rvSetProj({ builder: { toString: function () { throw new Error('模拟字段异常'); } } });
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
    rvExportMock = null;
    const appSrc64 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const wrappers64 = (appSrc64.match(/safeExportBuild\(/g) || []).length;
    const staticOk64 = wrappers64 >= 5 &&
      /function doExportDocx[\s\S]{0,600}safeExportBuild/.test(appSrc64) &&
      /function doExportShenzhen[\s\S]{0,600}safeExportBuild/.test(appSrc64) &&
      /function doExportReview[\s\S]{0,600}safeExportBuild/.test(appSrc64) &&
      /function exportShenzhen[\s\S]{0,400}safeExportPrecheck/.test(appSrc64) &&
      /function exportReview[\s\S]{0,400}safeExportPrecheck/.test(appSrc64);
    const ok64 = rv64 === 0 && preOpen64 === false && errs64 && errs64.length === 0 && err64 && err64.shown &&
      /生成审查报告数据失败：模拟字段异常/.test(err64.text) && /请检查当前项目数据/.test(err64.text) && staticOk64;
    report('导出数据构建异常兜底：异常结构抛错时显示明确失败提示、不继续调用导出，四条导出路径统一纳入',
      ok64, JSON.stringify({ rv64, preOpen64, err64, errs64, wrappers64, staticOk64 }));
  } catch (e) { report('导出数据构建异常兜底回归', false, String(e && e.stack || e)); }

  /* 65. 空白 ?fresh=1 窗口不继承上次 .gbr 路径；Word 导出未填得分不补 0、待确认控制项可正确回读 */
  try {
    let savedPath65 = 'unset';
    saveProjectMock = async (payload) => { savedPath65 = payload && payload.path; return { ok: true, path: 'C:\\tmp\\另存新报告.gbr' }; };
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
    saveProjectMock = null;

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
      var s712 = window.__gbSt('7.1.2'); s712.ev = s712.ev || {}; s712.ev.m22_0 = '4.6'; s712.ev.m22_1 = '4.41';
      return window.__gbFills();
    })()`);
    const out65 = path.join(PROFILE, 'roundtrip-65.docx');
    if (!Array.isArray(fills65)) throw new Error('__gbFills 返回异常：' + JSON.stringify(fills65).slice(0, 400));
    const eng65 = require('../desktop/docx-engine.js');
    const fill65 = await eng65.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'template.docx'), fills65, out65);
    const JSZip65 = require('../desktop/lib/jszip.min.js');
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
        m712_0: p.c['7.1.2'].ev && p.c['7.1.2'].ev.m22_0, m712_1: p.c['7.1.2'].ev && p.c['7.1.2'].ev.m22_1,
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
    report('Word 往返：7.1.2 模板新增 SCOP 段落按两处下划线填入设计值/限值，回读为 m22_0/m22_1、无未匹配段落',
      !!(parsed65 && String(parsed65.m712_0) === '4.6' && String(parsed65.m712_1) === '4.41' &&
        fill65 && (!fill65.missPara || fill65.missPara.length === 0)),
      JSON.stringify({ missPara: fill65 && fill65.missPara, m0: parsed65 && parsed65.m712_0, m1: parsed65 && parsed65.m712_1 }));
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

    const szEng66 = require('../desktop/shenzhen-engine.js');
    const rvEng66 = require('../desktop/review-engine.js');
    const tplEng66 = require('../desktop/template-engine.js');
    const JSZip66 = require('../desktop/lib/jszip.min.js');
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

    const szTpl66 = fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'shenzhen-zhuangpian.docx'));
    const szRes66 = await szEng66.fillBuffer(szTpl66, {
      project: {}, basic: {}, summary: { q: 0, finalStar: 0, allCtl: true, ctlN: 0, ctlPending: 0 }, hasData: true,
      chapters: {}, scores: {}, clauses: { '4.1.1': { measure: '场地\u000B安全\u000C措施', materials: [] } },
      basicMeasures: {}, pollutantRow: []
    });
    const szXml66 = await (await JSZip66.loadAsync(szRes66.buf)).file('word/document.xml').async('string');
    const szOut66 = !badRe66.test(szXml66) && szXml66.indexOf('场地安全措施') >= 0;

    report('未保存判定覆盖控制项达标与证明材料；三个导出引擎剔除非法 XML 控制字符并转义双引号，含脏字符导出不再生成损坏 docx',
      !!(stOk66 && escOk66 && tplOut66 && rvOut66 && szOut66),
      JSON.stringify({ st66, esc66, tplOut66, rvOut66, szOut66 }));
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
    const fix68 = await run(`(function(){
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
        var pk = 'PKPM预评估分析报告 131.50.09000（限值0.00000（限值0.00000（限值≤0.60 满足 RM02005普通教室 0.00000（限值0.00000（限值0.00000（限值≤0.60 满足 RM02006教室';
        window.__gbApplyClauseImport('5.1.1', pk, 'pk.txt', { kind:'txt' }, { quiet:true });
        var e511 = (window.__gbSt('5.1.1').ev || {});
        out.pk1 = { has009: hasVal(e511,'0.09'), hasZero: hasVal(e511,'0'), over: hasVal(e511,'超标'), ok: hasVal(e511,'未超标'), room: hasKey(e511,function(k){ return String(e511[k]).indexOf('RM02005')>=0; }) };

        T.docNew();
        var pkpm = 'PKPM预评估分析报告 普通教室 131.56 0.00（限值≤25.00) 60.00（限值≤50.00) 满足 RM02005';
        window.__gbApplyClauseImport('5.2.1', pkpm, 'pkpm.txt', { kind:'txt' }, { quiet:true });
        var e521 = (window.__gbSt('5.2.1').ev || {});
        out.pkpm = { zero: hasVal(e521,'0.00'), over: hasVal(e521,'60.00'), bad: hasVal(e521,'超标') };

        T.docNew();
        var f1 = '住宅建筑主要功能空间采光\\n分析区域 达标面积 总面积 达标比例\\n房间1 600 1000 60';
        var f2 = '住宅建筑主要功能空间采光\\n分析区域 达标面积 总面积 达标比例\\n房间2 100 1000 10';
        window.__gbApplyClauseImport('5.2.8', f1, 'd1.txt', { kind:'txt' }, { replace:true, quiet:true });
        var s528a = window.__gbSt('5.2.8'), scoreA = String((s528a.s||[])[0]||'');
        window.__gbApplyClauseImport('5.2.8', f2, 'd2.txt', { kind:'txt' }, { replace:false, quiet:true });
        var s528b = window.__gbSt('5.2.8');
        out.d528 = { scoreA: scoreA, scoreB: String((s528b.s||[])[0]||''), q: String(s528b.q||''), ql: s528b.ql||'',
          totA1: T.evGet('5.2.8','t1_4_2_1'), totA2: T.evGet('5.2.8','t1_4_3_1'), totP: T.evGet('5.2.8','t1_4_4_1') };
        return out;
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const ok68 = !!(fix68 && !fix68.__err &&
      fix68.cnt && fix68.cnt.n > 0 && fix68.cnt.lastN > 0 &&
      fix68.neg728 && fix68.neg728.rate === '-5' && fix68.neg728.main === '-5' && fix68.neg728.s0 === '0' && fix68.neg728.q === '' && fix68.neg728.ql === 's' &&
      fix68.c623 && fix68.c623.s0 === '5' && fix68.c623.s2 === '' && fix68.c623.mc0 === '√' && !fix68.c623.mc9 && fix68.c623.q === '' && fix68.c623.ql === 's' &&
      fix68.pk1 && fix68.pk1.has009 && fix68.pk1.hasZero && fix68.pk1.over && fix68.pk1.ok && fix68.pk1.room &&
      fix68.pkpm && fix68.pkpm.zero && fix68.pkpm.over && fix68.pkpm.bad &&
      fix68.d528 && fix68.d528.scoreA === '12' && fix68.d528.scoreB === '' && fix68.d528.q === '' && fix68.d528.ql === 's' &&
      fix68.d528.totA1 === '700' && fix68.d528.totA2 === '2000' && fix68.d528.totP === '35%');
    report('rules.js 修复：fillEmpty 直写计数、7.2.8 负节能率、6.2.3 住宅不误判公建、PKPM 0/超标值入表、5.2.8 合并低分清除',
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
    const me70 = require('../desktop/materials-export.js');
    const JSZip70d = require('../desktop/lib/jszip.min.js');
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
      /证明材料汇总表/.test(mdoc70) && /材料&lt;汇总&gt;&amp;项目/.test(mdoc70) &&
      /材料<汇总>/.test(mxml70) === false && /4\.1\.6/.test(mdoc70) && /防水&lt;防潮&gt;/.test(mdoc70) &&
      /建筑设计总说明/.test(mdoc70) && /A&amp;B/.test(mdoc70) && /JS-01/.test(mdoc70) &&
      /共 1 条条文/.test(mdoc70) && /已勾选证明材料 1 项/.test(mdoc70) && /附件记录 1 条/.test(mdoc70) &&
      /w:orient="landscape"/.test(mdoc70) && /<w:tbl>/.test(mdoc70);
    const mxmlEmpty70 = me70.buildMaterialsXml({ projectName: '空项目', rows: [], matCount: 0, attCount: 0 });
    const memptyOk70 = /尚未勾选证明材料/.test(mxmlEmpty70) && !/<w:tbl>/.test(mxmlEmpty70);

    let mcap70 = null, mcapN70 = 0;
    materialsExportMock = async payload => { mcap70 = payload; mcapN70++; return { ok: true, path: 'C:\\tmp\\' + payload.fileName, dir: 'C:\\tmp' }; };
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
  finally { materialsExportMock = null; }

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
    const JSZip = require('../desktop/lib/jszip.min.js');
    const TPL = require('../desktop/template-engine.js');
    const STORE = require('../desktop/template-store.js');
    const DOCX = require('../desktop/docx-engine.js');
    const RV = require('../desktop/review-engine.js');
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
      /面积：36000/.test(outPh) && /审图：审图单位A/.test(outPh) && /层数：16/.test(outPh) && /单位：建设单位B/.test(outPh);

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

    /* 封面多行估算：同一单元格 4 个段落应累加为 4 行（旧逻辑取最大值只得 1 行，不会触发行距收紧） */
    function cpara72(t) { return '<w:p><w:pPr><w:spacing w:line="288" w:lineRule="auto"/></w:pPr><w:r><w:t>' + t + '</w:t></w:r></w:p>'; }
    function crow72(n) { return '<w:tr><w:tc>' + cpara72('参与单位') + '</w:tc><w:tc>' + Array.from({ length: n }).map(function () { return cpara72('单位名称'); }).join('') + '</w:tc></w:tr>'; }
    const coverXml72 = '<w:document><w:body><w:tbl>' + crow72(1) + crow72(1) + crow72(4) + '</w:tbl>' +
      '<w:p></w:p><w:p></w:p><w:p></w:p><w:p></w:p>' + xp72('深圳市绿色建筑协会 编制 V5.0') + '</w:body></w:document>';
    const outCover72 = DOCX._fitCover(coverXml72, coverXml72);
    const coverOk = /<w:snapToGrid w:val="0"\/>/.test(outCover72);

    /* 自闭合 <w:p .../>：内容必须写进段落内部，不能落在标签外 */
    const scCell72 = DOCX.setCellText('<w:tc><w:p w:rsidR="1"/></w:tc>', '测试值');
    const scPpr72 = DOCX._pprEnsureInPara('<w:p w:rsidR="1"/>', ['<w:keepNext/>']);
    const scRep72 = DOCX._replaceParaText('<w:p w:rsidR="1"/>', '替换值');
    const scAll72 = DOCX._paraAllText('<w:p w:rsidR="1"/>', '整段值');
    const scOk = /<w:p w:rsidR="1"><w:r>/.test(scCell72) && /<\/w:t><\/w:r><\/w:p><\/w:tc>/.test(scCell72) && !/\/><w:r>/.test(scCell72) &&
      /<w:p w:rsidR="1"><w:pPr><w:keepNext\/><\/w:pPr><\/w:p>$/.test(scPpr72) &&
      /<w:p w:rsidR="1"><w:r>/.test(scRep72) && !/\/><w:r>/.test(scRep72) &&
      /<w:p w:rsidR="1"><w:r>/.test(scAll72) && /<\/w:p>$/.test(scAll72) && !/\/><w:r>/.test(scAll72);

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

    report('模板与导出修复：驼峰 project.* 占位符、AI 合并列偏移、损坏 meta 回退内置、效果图 keepNext 隔空段、封面多行累加、自闭合段落、WebP/EXIF、孤立图片',
      !!(phOk && mapOk && store72Ok && keepOk && coverOk && scOk && imgSizeOk && orphanOk),
      JSON.stringify({ phOk, mapOk, store72Ok, keepOk, coverOk, scOk, imgSizeOk, orphanOk, an: anPh.summary, tokPh, grid72, actList: actList72.id, actGet: actGet72.id, parasImg: parasImg72.length, szX, szL, szY, szJ6, szJ1, scCell: scCell72, scPpr: scPpr72, mediaRv: mediaRv72 }));
  } catch (e) { report('模板引擎与文档引擎修复回归', false, String(e && e.stack || e)); }

  /* 26. 多栋楼分表与新增行往返：导出打隐形标记 → 导入按标记回读 → 剥掉注释/标记仍能靠书签和锚点兜底 */
  try {
    const eng26 = require('../desktop/docx-engine.js');
    const JSZip26 = require('../desktop/lib/jszip.min.js');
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
    const markOk = /<w:tblCaption w:val="gb_tbl:7_2_8_g1"\/>/.test(xml26) &&
      /w:name="_gb_tbl_7_2_8_g1"/.test(xml26) &&
      /w:name="_gb_tbl_7_2_4_g1"/.test(xml26) &&
      /w:name="_gb_row_7_2_8_2_b0_1"/.test(xml26);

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
    const appSrc25 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    /* 60/80/120MB 三套上限统一成一个，提示文案跟着算 */
    const limitOk = /const MAX_REPORT_FILE = 120 \* 1024 \* 1024;/.test(mainSrc25) &&
      /const MAX_TEXT_FILE = MAX_REPORT_FILE;/.test(mainSrc25) &&
      !/>60MB/.test(mainSrc25) && !/>80MB/.test(mainSrc25) &&
      /MAX_REPORT_FILE \/ 1048576/.test(mainSrc25) &&
      /readBackup\(backupDirPath\(\), id, \{ maxBytes: MAX_REPORT_FILE \}\)/.test(mainSrc25);
    /* 主窗口复位 + 自救清主进程存档 + 副窗口不写 localStorage + 关窗等落盘 */
    const raceOk = /if \(w\.__isPrimary\) primaryAssigned = false;/.test(mainSrc25) &&
      /ipcMain\.handle\('autosave:clear'/.test(mainSrc25) &&
      /fs\.rmSync\(autosaveV2Dir\(\), \{ recursive: true, force: true \}\)/.test(mainSrc25) &&
      /autosaveClear: \(\) => ipcRenderer\.invoke\('autosave:clear'\)/.test(preloadSrc25) &&
      /GBApi\.autosaveClear/.test(appSrc25) &&
      /if \(FRESH \|\| AUTO\.localOnly\) \{ settleSave\(seq, null\); return true; \}/.test(appSrc25) &&
      /if \(AUTO\.localOnly\) \{[\s\S]{0,200}?refreshSaveTag\(\);\s*return Promise\.resolve\(true\);/.test(appSrc25) &&
      /Promise\.resolve\(flush\(\)\)[\s\S]{0,200}?closeApp\(\{ remember: true, state: snap \}\)/.test(appSrc25);

    /* 原子写：覆盖成功不留 .tmp/.bak；备份按内容去重，Windows 大小写不同视为同一文件 */
    const STAB = require('../desktop/stability.js');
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

    report('历史报告导入与竞态修复：PDF 选项游标按条文推进、XML 数字实体解码、体积上限统一 120MB、原子写不删原文件、备份按同路径去重、副窗口不写 localStorage、自救清主进程存档、关窗等落盘',
      pdfCur && pdfCur.a === 'y' && pdfCur.b !== 'y' && ent === 'A\u00a0B中C&D' && limitOk && raceOk && atomicOk && keyOk && backupOk,
      JSON.stringify({ pdfCur, ent, limitOk, raceOk, atomicOk, keyOk, backupOk, blist: blist && blist.length, b2: b2, b4: b4 }));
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
    const ceP2 = require('../desktop/checklist-export.js');
    const JSZipP2 = require('../desktop/lib/jszip.min.js');
    const bufP2 = await ceP2.buildChecklistDocx({
      projectName: '换行测试项目', generatedAt: '2026-12-18 11:00', mode: 'check',
      items: [{ level: 'error', cat: '控制项', id: '4.1.1', title: '4.1.1 控制项待确认', detail: '第一行说明\n第二行说明' }]
    });
    const xmlP2 = await (await JSZipP2.loadAsync(bufP2)).file('word/document.xml').async('string');
    const xmlOneP2 = ceP2.buildDocumentXml({ projectName: '单行', mode: 'export', items: [{ level: 'error', cat: '控制项', id: '4.1.1', title: 't', detail: '只有一行' }] });
    const brOk = /第一行说明<\/w:t><w:br\/><w:t[^>]*>第二行说明/.test(xmlP2) && !/<w:br\/>/.test(xmlOneP2) && /只有一行/.test(xmlOneP2);

    /* (5) safeDocxName：保留设备名、尾部点空格、路径段；main.js 四处单文件导出都走它 */
    const euP2 = require('../desktop/export-util.js');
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
    const mainPathOk = /EXPORT_UTIL\.safeDocxName\(fileName, '自评估报告\.docx'\)/.test(mainP2) &&
      /EXPORT_UTIL\.safeDocxName\(fileName, '绿色专篇\.docx'\)/.test(mainP2) &&
      /EXPORT_UTIL\.safeDocxName\(fileName, '绿色建筑施工图审查报告\.docx'\)/.test(mainP2) &&
      /EXPORT_UTIL\.safeDocxName\(fileName, '体检清单\.docx'\)/.test(mainP2) &&
      !/path\.join\(app\.getPath\('documents'\),\s*fileName \|\|/.test(mainP2);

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
    const appSrcP2 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const mFormP2 = appSrcP2.match(/var AI_FORM_IDS = \[([^\]]*)\]/);
    const formIdsP2 = mFormP2 ? mFormP2[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
    const mSpecP2 = appSrcP2.match(/var AI_SPEC = \{([\s\S]*?)\};/);
    const specIdsP2 = mSpecP2 ? (mSpecP2[1].match(/'(\d+\.\d+\.\d+)'\s*:/g) || []).map(s => s.replace(/[':\s]/g, '')) : [];
    const overlapP2 = formIdsP2.filter(id => specIdsP2.indexOf(id) >= 0);
    const staticAiOk = formIdsP2.length === 15 && specIdsP2.length === 7 && overlapP2.length === 0;
    const mdP2 = fs.readFileSync(path.join(ROOT, '智能识别条文规格.md'), 'utf8');
    const cntMd = (lab) => (mdP2.match(new RegExp('\\| ' + lab + ' \\|', 'g')) || []).length;
    const docOk = cntMd('A 固定字段 → 直接落表') === 7 && cntMd('B 表头直填 → 直接落表') === 1 &&
      cntMd('C 报告标签直填 → 直接落表') === 15 && cntMd('D 原文摘录 → 本地规则') === 7 &&
      mdP2.indexOf('其余 18 条') < 0 && mdP2.indexOf('第 8 段') < 0;

    /* (7) audit-rules.js 支持 data.js 的 txc 数组：两张图都在 evidence 里不误报，缺第二张能报出完整路径 */
    const auditP2 = require('./audit-rules.js');
    const tmpRoot = path.join(PROFILE, 'audit-txc');
    let txcOk = false, txcDetail = '';
    try {
      fs.mkdirSync(path.join(tmpRoot, 'app'), { recursive: true });
      const srcP2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8'));
      fs.copyFileSync(path.join(ROOT, 'app', 'rules.js'), path.join(tmpRoot, 'app', 'rules.js'));
      const rawDataP2 = fs.readFileSync(path.join(ROOT, 'app', 'data.js'), 'utf8');
      const eqP2 = rawDataP2.indexOf('=');
      const dataP2 = JSON.parse(rawDataP2.slice(eqP2 + 1).trim().replace(/;\s*$/, ''));
      srcP2.rules.forEach(r => (r.evidence || []).forEach(ev => {
        const dst = path.join(tmpRoot, ev.path);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(path.join(ROOT, ev.path), dst);
      }));
      const r0 = srcP2.rules[0], cidP2 = r0.clause, ev0 = r0.evidence[0].path;
      const ev2 = /\.webp$/i.test(ev0) ? ev0.replace(/\.webp$/i, '_2.webp') : ev0.replace(/\.jpg$/i, '_2.jpg');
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
    const app67 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const pre67 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const escOk67 = /data-loc="'\s*\+\s*esc\(cell\.loc\)/.test(app67) && /data-loc="'\s*\+\s*esc\(tl\)/.test(app67);
    const xssOk67 = !!(sanitized67 && sanitized67.loc0 === undefined && sanitized67.loc1 === '12' &&
      sanitized67.evil0 === undefined && sanitized67.evil1 === undefined && sanitized67.v2 === '<img src=x onerror=alert(1)>' && escOk67);

    const ng67 = require('../desktop/net-guard.js');
    const netGuardOk67 = ng67.parseHttpsUrlSync('http://example.com/v1') === null &&
      ng67.parseHttpsUrlSync('https://127.0.0.1/v1') === null &&
      ng67.parseHttpsUrlSync('https://169.254.169.254/latest/meta-data') === null &&
      ng67.parseHttpsUrlSync('https://[::1]/v1') === null &&
      ng67.parseHttpsUrlSync('https://10.0.0.5/v1') === null &&
      ng67.parseHttpsUrlSync('https://example.com/v1') !== null;
    const aiSecOk67 = /isTrustedIpcSender/.test(m67) && /function assertLocalPath/.test(m67) &&
      /function parseAiTarget/.test(m67) && /resolvePublicHost\(target\.hostPlain\)/.test(m67) &&
      /已保存的 API Key 仅绑定原接口地址/.test(m67) && /仅本机 Ollama/.test(m67) && netGuardOk67;

    const ipcSecOk67 = /e\.senderFrame !== e\.sender\.mainFrame/.test(m67) &&
      /未授权的调用来源/.test(m67) && /function assertSafeReportTarget/.test(m67) &&
      /不支持网络共享路径或设备路径/.test(m67) && /ipcMain\.handle\('file:release'/.test(m67) &&
      /readTextFile:[\s\S]{0,160}releaseFile:/.test(pre67);

    const zipSafe67 = require('../desktop/zip-safe.js');
    const JSZip67 = require('../desktop/lib/jszip.min.js');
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
    const utf16Ok67 = /Buffer\.byteLength\(s, 'utf8'\) > AUTOSAVE_MAX/.test(m67) &&
      /Buffer\.byteLength\(body, 'utf8'\) > 25 \* 1024 \* 1024/.test(m67) &&
      /Buffer\.byteLength\(raw, 'utf8'\) > 300000/.test(m67) &&
      /Buffer\.byteLength\(u, 'utf8'\) > 16 \* 1024 \* 1024/.test(m67) && !/raw\.length > 300000/.test(m67);

    const awSrc67 = fs.readFileSync(path.join(ROOT, 'desktop', 'atomic-write.js'), 'utf8');
    const lockOk67 = /openFileLocks/.test(m67) && /syncWindowFiles/.test(m67) && /stale: true/.test(m67) &&
      /文件已被其他程序或窗口修改/.test(m67) && /releaseWindowLocks/.test(m67) &&
      /releaseFile/.test(app67) && /openPaths: openPaths/.test(app67) &&
      !/copyFileSync\(target, bak\)/.test(awSrc67) && /原文件未改动/.test(awSrc67);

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
    const workerOk68 = /function runDocxWorker\(/.test(m68) &&
      /runDocxWorker\('fillTemplate', '\.\/docx-engine\.js'/.test(m68) &&
      /runDocxWorker\('fillTemplate', '\.\/shenzhen-engine\.js'/.test(m68) &&
      /runDocxWorker\('fillTemplate', '\.\/review-engine\.js'/.test(m68) &&
      /runDocxWorker\('fillToFile', '\.\/template-engine\.js'/.test(m68) &&
      !/await TEMPLATE_ENGINE\.fillToFile\(/.test(m68) && fs.existsSync(path.join(ROOT, 'desktop', 'docx-worker.js'));

    const lp68 = require('../desktop/locale-prune.js');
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
      /pruneLocales\(paths\[0\]\)/.test(b68) && /lib\\\/word-extractor/.test(b68);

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
    const cropOk68 = /\$name = \$stem \+ '\.webp'/.test(crop68) && /\$files\.Add\('c\/' \+ \$name\)/.test(crop68) &&
      fs.existsSync(path.join(ROOT, 'desktop', 'tx-webp.js')) && /tx-webp\\\.js/.test(b68);
    const webpOk68 = webpN68 >= 118 && jpgN68 === 0 && cropOk68;

    report('性能/体积：Word 导出走 worker_threads 且主进程不再同步填充；打包裁剪多余语言包；条文截图转 WebP 无旧 JPG 残留',
      workerOk68 && localeOk68 && workerRunOk68 && webpOk68,
      JSON.stringify({ workerOk68, localeOk68, workerRunOk68, webpN68, jpgN68, cropOk68, filled: wres68 && wres68.result && wres68.result.filled }));
  } catch (e) { report('性能/体积优化回归', false, String(e && e.stack || e)); }

  /* 69. 导出占用友好交互：~$ 锁检测、重试/自动另存为（2）/取消、暂存一次生成、完成后打开文件夹/文档 */
  try {
    const lock69 = require('../desktop/export-lock.js');
    const aw69 = require('../desktop/atomic-write.js');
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
    const app69 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const html69 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const wireOk69 = /const EXPORT_LOCK = require\('\.\/export-lock\.js'\)/.test(main69) &&
      /async function askOccupiedChoice/.test(main69) && /'重试', btnRename, '取消'/.test(main69) &&
      /自动另存为（2）/.test(main69) && /async function exportStagedSingle/.test(main69) &&
      /writeWithOccupancyPrompt/.test(main69) &&
      /ipcMain\.handle\('export:open-file'/.test(main69) && /ipcMain\.handle\('export:open-dir'/.test(main69) &&
      /shell\.openPath\(abs\)/.test(main69) && /exportOpenFile:/.test(pre69) && /exportOpenDir:/.test(pre69) &&
      /id="expDone"/.test(html69) && /function showExportDone/.test(app69) &&
      /data-exp-open/.test(app69) && /function openExportedDir/.test(app69) &&
      !/runDocxWorker[^\n]*r\.filePath/.test(main69) && /runDocxWorker[^\n]*stage/.test(main69);
    try { fs.rmSync(d69, { recursive: true, force: true }); } catch (e0) { }
    report('导出占用友好交互：~$ 锁检测、重试/自动另存（2）/取消不重算、成功后弹窗可打开文件夹或文档',
      candOk69 && cleanDetect69.locked === false && lockedDetect69.locked === true &&
      renameOk69 && retryOk69 && cancelOk69 && wireOk69,
      JSON.stringify({ candOk69, cleanDetect69, lockedDetect69, renameOk69, retryOk69, cancelOk69, wireOk69 }));
  } catch (e) { report('导出占用友好交互回归', false, String(e && e.stack || e)); }

  /* 70. PDF/OCR 批量单页容错：单页渲染超时隔离、总超时回收已渲染页、失败页明确标出 */
  try {
    const ex70 = require('../desktop/extract.js');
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
    const psOk70 = /\$PageTimeoutSec\s*=\s*20/.test(psSrc70) && /\$pageTimeoutMs\s*=/.test(psSrc70) &&
      /if \(-not \$netTask\.Wait\(\[int\]\$TimeoutMs\)\)/.test(psSrc70) &&
      /PDF page render timed out after/.test(psSrc70) && /__PFAIL__/.test(psSrc70);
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
    const appSrc70 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const srcOk70 = /function parsePdf2PngResult/.test(extSrc70) && /scanRenderedPngs\(outDir\)/.test(extSrc70) &&
      /PDF 渲染超时，未生成图片/.test(extSrc70) && /可改用视觉模型读图或人工核对原 PDF/.test(extSrc70) &&
      /可改用视觉模型读图或人工核对原 PDF/.test(appSrc70);
    try { fs.rmSync(d70, { recursive: true, force: true }); } catch (e0) { }
    report('OCR/PDF 单页容错：渲染单页限时 20 秒不拖死整批，总超时回收已成功页并标出失败页，PS 脚本语法通过',
      parse70Ok && psOk70 && psParseOk70 && srcOk70,
      JSON.stringify({ parse70Ok, psOk70, psParseOk70, psSyntax70: psSyntax70.slice(0, 160), srcOk70 }));
  } catch (e) { report('OCR/PDF 单页容错回归', false, String(e && e.stack || e)); }

  /* 71. 夜间模式：顶栏开关切换 + 持久化 + 主要界面深色生效，打印样式不被污染 */
  try {
    const html71 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const css71 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const app71 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const darkStart71 = css71.search(/@media screen\{\r?\nhtml\[data-theme="dark"\]\{/);
    const cssSrcOk71 = /id="btnTheme"[^>]*aria-pressed="false"/.test(html71) &&
      /THEME_KEY\s*=\s*'gbrpt_theme'/.test(app71) &&
      /themeApply\(themeRead\(\),\s*false\)/.test(app71) &&
      /b\.addEventListener\('click',\s*function \(\) \{ themeToggle\(\); \}\)/.test(app71) &&
      darkStart71 > 0 && css71.indexOf('@media print', darkStart71) < 0 &&
      /html\[data-theme="dark"\] body\{/.test(css71) &&
      /html\[data-theme="dark"\] \.card\{/.test(css71) &&
      /html\[data-theme="dark"\] \.tbl th,html\[data-theme="dark"\] \.tbl td\{/.test(css71) &&
      /html\[data-theme="dark"\] \.field input/.test(css71) &&
      /html\[data-theme="dark"\] \.srch-box/.test(css71) &&
      /html\[data-theme="dark"\] \.pre-box/.test(css71);

    const init71 = await run(`(function(){
      var h = document.documentElement, b = document.getElementById('btnTheme');
      return { t: h.getAttribute('data-theme'), pressed: b && b.getAttribute('aria-pressed'), txt: b && b.textContent };
    })()`);
    await run(`document.getElementById('btnTheme').click()`);
    await new Promise(r => setTimeout(r, 350));
    const dark71 = await run(`(function(){
      var b = document.getElementById('btnTheme');
      var h = document.documentElement, inp = document.querySelector('.field input'), card = document.querySelector('.card');
      var c = getComputedStyle(h), body = getComputedStyle(document.body);
      return {
        t: h.getAttribute('data-theme'), stored: localStorage.getItem('gbrpt_theme'),
        pressed: b.getAttribute('aria-pressed'), txt: b.textContent,
        bgVar: c.getPropertyValue('--bg').trim(), inkVar: c.getPropertyValue('--ink').trim(),
        bodyBg: body.backgroundColor, bodyColor: body.color,
        cardBg: card ? getComputedStyle(card).backgroundColor : '',
        inputBg: inp ? getComputedStyle(inp).backgroundColor : '',
        cssColor: c.colorScheme
      };
    })()`);
    const darkOk71 = dark71 && dark71.t === 'dark' && dark71.stored === 'dark' &&
      dark71.pressed === 'true' && /日间/.test(dark71.txt || '') &&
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
        pressed: b && b.getAttribute('aria-pressed'), txt: b && b.textContent };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    wTheme.destroy();

    const light71 = await run(`(function(){
      var b = document.getElementById('btnTheme');
      b.click();
      var h = document.documentElement;
      return { t: h.getAttribute('data-theme'), stored: localStorage.getItem('gbrpt_theme'),
        pressed: b.getAttribute('aria-pressed'), txt: b.textContent,
        bgVar: getComputedStyle(h).getPropertyValue('--bg').trim() };
    })()`);
    const lightOk71 = light71 && light71.t === 'light' && light71.stored === 'light' &&
      light71.pressed === 'false' && /夜间/.test(light71.txt || '') && light71.bgVar !== '#0d1512' &&
      init71 && init71.t === 'light' && init71.pressed === 'false' && /夜间/.test(init71.txt || '') &&
      persisted71 && persisted71.t === 'dark' && persisted71.stored === 'dark' &&
      persisted71.pressed === 'true' && /日间/.test(persisted71.txt || '');

    report('夜间模式：顶栏开关切换、样式/表单/弹窗深色生效、localStorage 持久化，打印保持原样',
      cssSrcOk71 && darkOk71 && lightOk71,
      JSON.stringify({ cssSrcOk71, init71, dark71, persisted71, light71 }));
  } catch (e) { report('夜间模式回归', false, String(e && e.stack || e)); }

  /* 72. 版权与使用条款：LICENSE/README 明确非开源、禁止修改后分发，package.json 指向 LICENSE */
  try {
    const lic72 = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
    const readme72 = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const pkg72 = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    const ok72 = /Copyright \(c\) 2026 nqw\. All Rights Reserved\./i.test(lic72) &&
      /公开可见不等于开源/.test(lic72) && /未经著作权人事先书面许可/.test(lic72) &&
      /修改、改编、翻译、二次开发本作品的源代码或安装包/.test(lic72) &&
      /对外复制、发布、上传、传播、出售/.test(lic72) && /第三方组件/.test(lic72) &&
      /非开源/.test(readme72) && /禁止修改本作品的源代码或安装包后对外分发/.test(readme72) &&
      /LICENSE/.test(readme72) && pkg72.license === 'SEE LICENSE IN LICENSE';
    report('版权与使用条款：LICENSE/README 明确非开源、禁止修改后分发，package.json 指向 LICENSE',
      ok72, JSON.stringify({ ok72, license: pkg72.license }));
  } catch (e) { report('版权与使用条款回归', false, String(e && e.stack || e)); }

  /* 73. 发布署名与官方标识：exe 元数据改为作者版权、顶栏显示官方版本号、发布流程带 sha256/签名 */
  try {
    const pkg73 = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    const build73 = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const html73 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const app73 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const css73 = fs.readFileSync(path.join(ROOT, 'app', 'styles.css'), 'utf8');
    const readme73 = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const upd73 = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const ok73 = pkg73.author === 'nqw' && pkg73.license === 'SEE LICENSE IN LICENSE' &&
      /appCopyright:\s*'Copyright © 2026 nqw\. All Rights Reserved\.'/.test(build73) &&
      /CompanyName:\s*'nqw'/.test(build73) && !/WorkBuddy/.test(build73) && !/WorkBuddy/.test(JSON.stringify(pkg73)) &&
      /id="verBadge"/.test(html73) && /verBadge/.test(app73) && /官方版 v/.test(app73) &&
      /ver-badge/.test(css73) && /官方发布与校验/.test(readme73) &&
      /assetName \+ '\.sha256'/.test(upd73) && /assetName \+ '\.sig'/.test(upd73) &&
      /const assetName = `green-building-report-\$\{opt\.version\}-win32-x64\.zip`;/.test(upd73);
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
    const ok73b = ok73 && badge73 && badge73.hidden === false &&
      badge73.text === '官方版 v1.0.0' && /非官方/.test(badge73.title || '');
    report('发布署名与官方标识：exe 元数据/package.json 改为作者署名，顶栏显示官方版本号，发布保留 sha256 与数字签名',
      ok73b, JSON.stringify({ author: pkg73.author, license: pkg73.license, ok73, badge73 }));
  } catch (e) { report('发布署名与官方标识回归', false, String(e && e.stack || e)); }

  /* 74. 自动存档等待队列按序号结算、无改动关窗先回执、.doc 转换清理不自递归 */
  let ackOn74 = null;
  try {
    const appSrc74 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const extSrc74 = fs.readFileSync(path.join(ROOT, 'desktop', 'extract.js'), 'utf8');
    const dropM74 = /const dropOut = function \(\) \{([^}]*)\};/.exec(extSrc74);
    const dropBody74 = dropM74 ? dropM74[1] : '';
    const dropOk74 = !!dropM74 && !/dropOut\s*\(/.test(dropBody74) &&
      /dropTmpFile\(out\)/.test(dropBody74) && /dropTmpFile\(srcCopy\)/.test(dropBody74);
    const srcOk74 = /var hit = err \? \(w\.seq === seq\) : \(w\.seq <= seq\);/.test(appSrc74) &&
      !/AUTO\.settled\.push\(function/.test(appSrc74) &&
      /if \(r && r\.local\) \{[\s\S]{0,500}?settleSave\(AUTO\.saveSeq, null\)/.test(appSrc74) &&
      (appSrc74.match(/catch \(e\) \{ settleSave\(seq, e\); return false; \}/g) || []).length >= 2 &&
      /function closeQuiet\(\) \{[\s\S]{0,500}?GBApi\.ackClose[\s\S]{0,300}?Promise\.resolve\(flush\(\)\)/.test(appSrc74);
    report('.doc 转换失败清理不再自递归，存档失败/local 分支会结算等待',
      dropOk74 && srcOk74, JSON.stringify({ dropOk74, srcOk74, dropBody74: dropBody74.slice(0, 120) }));

    let calls74 = [], res74 = [];
    autoGetMock = async () => ({ ok: true, format: 1, content: '' });
    autoPatchMock = (e, patch) => new Promise(res => { calls74.push(patch); res74.push(res); });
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
    autoPatchMock = (e, patch) => new Promise(res => { calls74b.push(patch); res74b.push(res); });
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
  } catch (e) { report('自动存档等待与关窗回执回归', false, String(e && e.stack || e)); }
  finally {
    if (ackOn74) ipcMain.removeListener('app:close-ack', ackOn74);
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    autoGetMock = null; autoPatchMock = null;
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

    const ex75 = require('../desktop/extract.js');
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
    const appSrc75 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const wire75 = /buildOcrPageText\(pageTexts\)/.test(extSrc75) &&
      /count: batch\.length/.test(extSrc75) && /ocrFailedPageCount\(ocrFailed\)/.test(extSrc75) &&
      /var ofCnt = f\.ocrFailed\.reduce/.test(appSrc75) && /有 ' \+ ofCnt \+ ' 页扫描页未完成/.test(appSrc75);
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

    const appSrc76 = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
    const rvEng76 = require('../desktop/review-engine.js');
    const JSZip76 = require('../desktop/lib/jszip.min.js');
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
    const srcTypeOk76 = !/if \(!x\.project\.type\) x\.project\.type = '住宅建筑'/.test(appSrc76) &&
      !/type:\s*'住宅建筑'/.test(appSrc76) &&
      /var opts = k === 'type' \? \['', '住宅建筑', '公共建筑', '住宅\+公建混合'\]/.test(appSrc76);
    report('建筑类型不再自动补居建：首页空值显示请选择，审查报告不勾建筑类型，预检提醒并只在明确匹配时映射',
      !!(rvBlankOk76 && homeOk76 && preOk76 && srcTypeOk76),
      JSON.stringify({ rvBlankOk76, homeOk76, preOk76, srcTypeOk76, blankType: r76 && r76.blankType, sel: r76 && r76.sel,
        rvBlank: r76 && r76.rvBlank, preBlankReview: r76 && r76.preBlankReview, preUnknown: r76 && r76.preUnknown,
        typeRes: r76 && r76.typeRes, typePub: r76 && r76.typePub, typeMix: r76 && r76.typeMix }));
  } catch (e) { report('识别读取选项与建筑类型空值回归', false, String(e && e.stack || e)); }

  /* 77. 米制 DWG 行聚类按字高缩放；自定义模板文本框/嵌套表格结构守卫 */
  try {
    const dwg77 = require('../desktop/dwg.js');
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
    const TPL77 = require('../desktop/template-engine.js');
    const JSZip77 = require('../desktop/lib/jszip.min.js');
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
    const safeOk77 = /2026年03月/.test(outXml77) && /<w:pict>/.test(outXml77) && /测试项目/.test(outXml77) &&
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
    const eng78 = require('../desktop/docx-engine.js');
    const JSZip78 = require('../desktop/lib/jszip.min.js');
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
    const OFA78 = require('../desktop/open-file-arg.js');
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
    const mainHookOk78 = /const \{ pickOpenFileArg \} = require\('\.\/open-file-arg\.js'\)/.test(mainSrc78) &&
      /app\.on\('open-file', \(event, filePath\) =>/.test(mainSrc78) &&
      /app\.on\('second-instance', \(event, argv, workingDirectory\) =>/.test(mainSrc78) &&
      /const fp = pickOpenFileArg\(argv \|\| \[\], workingDirectory \|\| process\.cwd\(\)\);\s*if \(fp\) openNewWindow\(fp\);/.test(mainSrc78) &&
      /const startupFile = pickOpenFileArg\(process\.argv, process\.cwd\(\)\) \|\| pendingOpenFile;/.test(mainSrc78) &&
      /createWindow\(startupFile \? \{ file: startupFile \} : undefined\)/.test(mainSrc78);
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
    const assocOk78 = /\/\^\\\/tools\(\?:\\\/\|\$\)\//.test(buildSrc78) && /toolsSrc/.test(buildSrc78) &&
      /HKCU:\\Software\\Classes/.test(psTxt78) && /GreenBuildingReport\.gbr/.test(psTxt78) &&
      /\$progKey\\shell\\open\\command/.test(psTxt78) &&
      /'" "%1"'/.test(psTxt78) && /\+ \$Exe \+/.test(psTxt78) &&
      /\[switch\]\$Unregister/.test(psTxt78) && /if \(\$Unregister\)/.test(psTxt78) &&
      /associate-gbr\.ps1/.test(cmdTxt78);
    report('绿色版附带 .gbr 关联注册脚本：写 HKCU 扩展名与打开命令、支持 -Unregister 取消，打包时复制到 exe 旁且不打入 asar',
      assocOk78, JSON.stringify({ ps: fs.existsSync(ps78), cmd: fs.existsSync(cmd78), buildIgnore: /\/\^\\\/tools/.test(buildSrc78) }));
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
    const szFmt79 = !/kgCO2/.test(szSrc79) && !/PM10、PM2\.5、CO2|PM10、PM₂/.test(szSrc79) && /PM₁₀、PM₂\.₅、CO₂/.test(szSrc79);
    report('设计图纸材料归类连路径一起识别；6.2.7/8.1.4 标题、题干和深圳专篇叙述单位统一为上下标写法',
      !!(grouped79 && standaloneOk79 && unitsOk79 && titlesOk79 && szFmt79),
      JSON.stringify({ grouped79, standaloneOk79, unitsOk79, titlesOk79, szFmt79, mats: mats79,
        bm6: dm79.bm6, bm8: dm79.bm8, bm11: dm79.bm11, t627: dm79.t627, t814: dm79.t814 }));
  } catch (e) { report('设计图纸归类与格式一致性', false, String(e && e.stack || e)); }

  /* 生产入口（无 ?__test=1）不暴露任何 __gb* 调试/测试钩子 */
  try {
    const wp = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true }
    });
    await wp.loadFile(path.join(ROOT, 'app', 'index.html'));
    await new Promise(r => setTimeout(r, 700));
    const leaked = await wp.webContents.executeJavaScript("Object.keys(window).filter(function(k){ return k.indexOf('__gb') === 0 || k === '__impDebug'; })");
    wp.destroy();
    report('生产页面不暴露 __gb*/__impDebug 调试钩子', Array.isArray(leaked) && leaked.length === 0, JSON.stringify(leaked));
  } catch (e) { report('生产页面调试钩子门控', false, String(e && e.message || e)); }

  /* 4. 撤销/导入钩子存在（多文件面板的单步撤销依赖它） */
  const hook = await run(`typeof window.__gbImportReport === 'function' && typeof window.__gbApplyImported === 'function'`);
  report('导入/撤销钩子存在', hook === true, String(hook));

  console.log('\n' + (fails ? '有 ' + fails + ' 项失败' : '全部通过') + '\n');
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  app.exit(fails ? 1 : 0);
}).catch(e => {
  console.error('启动失败：', e);
  app.exit(1);
});