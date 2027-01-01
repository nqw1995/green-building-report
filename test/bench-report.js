'use strict';
/* 绿建离线性能基线（不启动界面、不访问用户目录）：
   - 按小/中/大三种报告体量，测真实自动存档 v2 handler 的写盘+回读往返耗时（VM 截取 desktop/main.js）
   - 同时用定时器延迟测该往返在主线程上的同步阻塞（长任务）耗时
   - 测真实 Word 模板 fillTemplate 生成耗时（不含 WPS/Word 刷新目录页码）
   运行：node test/bench-report.js [--out 输出.json] [--iterations 15]
   默认临时文件落 GB_TEST_TMP / E:\Download\豆包\绿建临时，结束后自动清理本脚本临时目录。 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { performance } = require('perf_hooks');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
function argValue(name, def) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const OUT = argValue('--out', '');
const ITER = Math.max(3, parseInt(argValue('--iterations', '15'), 10) || 15);
const TMP_BASE = process.env.GB_TEST_TMP || 'E:\\Download\\豆包\\绿建临时';
let tmpRoot = '';
try {
  if (fs.existsSync(path.parse(TMP_BASE).root)) fs.mkdirSync(TMP_BASE, { recursive: true });
} catch (e) { }

function pct(list, p) {
  const a = list.slice().sort(function (x, y) { return x - y; });
  if (!a.length) return 0;
  const idx = Math.min(a.length - 1, Math.max(0, Math.ceil(p / 100 * a.length) - 1));
  return Math.round(a[idx] * 1000) / 1000;
}
function stats(list) {
  const a = list.slice().sort(function (x, y) { return x - y; });
  const mid = a.length ? a[Math.floor(a.length / 2)] : 0;
  return { n: a.length, p50Ms: Math.round(mid * 1000) / 1000, p95Ms: pct(a, 95), maxMs: Math.round((a[a.length - 1] || 0) * 1000) / 1000 };
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function makeReportState(data, level) {
  const scoring = data.clauses.filter(function (c) { return c.type !== 'basic' && !c.preNo; });
  const nPick = level === 'small' ? 4 : level === 'medium' ? Math.ceil(scoring.length * 0.4) : scoring.length;
  const evLen = level === 'small' ? 100 : level === 'medium' ? 500 : 4000;
  const attRows = level === 'small' ? 1 : level === 'medium' ? 4 : 10;
  const baseText = '本项目按绿色建筑评价标准要求进行设计，采用节能围护结构、高效空调设备与雨水回收利用措施，满足条文控制项要求。';
  const evText = new Array(Math.ceil(evLen / baseText.length) + 1).join(baseText).slice(0, evLen);
  const c = {};
  for (let i = 0; i < nPick; i++) {
    const cc = scoring[i];
    const max = Number(cc.scoreMax) || 0;
    const att = [];
    for (let r = 0; r < attRows; r++) {
      att.push(['0' + ((r % 9) + 1) + ' 证明材料', '基准附件名称-' + cc.id + '-' + r + ' ' + evText.slice(0, 40), 'BENCH-' + r]);
    }
    c[cc.id] = { q: max, ql: 'q', ev: { bench: evText + '（' + cc.id + '）' }, att: att };
  }
  return {
    app: 'gbrpt', stdId: 'gb50378-2024', v: 1,
    project: {
      name: '性能基准项目-' + level, builder: '基准建设单位', partner: '基准设计单位', type: '公共建筑', level: '二星级',
      brief: evText + ' 项目位于深圳市南山区，总建筑面积 3.2 万 m²，地上 12 层、地下 2 层。',
      scene: { briefText: evText }
    },
    basic: { ev: evText, att: attRows > 1 ? '1 基准材料\n2 基准材料\n3 基准材料' : '1 基准材料' },
    c: c, tech: {}, scene: {}
  };
}

function collectLocs(data) {
  const set = new Set();
  (function walk(x) {
    if (typeof x === 'number' && isFinite(x) && x >= 0 && Math.floor(x) === x) set.add(x);
    else if (x && typeof x === 'object') Object.keys(x).forEach(function (k) { walk(x[k]); });
  })(data.meta && data.meta.loc);
  return Array.from(set).sort(function (a, b) { return a - b; });
}

async function measureWithLoopLag(work) {
  const t0 = performance.now();
  let firedAt = 0;
  const timer = new Promise(function (resolve) {
    setTimeout(function () { firedAt = performance.now(); resolve(); }, 1);
  });
  const v = await work();
  const t1 = performance.now();
  await timer;
  const lag = Math.max(0, firedAt - (t0 + 1));
  return { ms: Math.max(0, t1 - t0), lag: lag, value: v };
}

async function main() {
  const appData = require('./load-app-data.js');
  const data = appData.loadData(ROOT);
  const { makeAutosaveHarness } = require('./helpers/autosave-vm.js');
  const eng = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
  const tpl = path.join(ROOT, 'desktop', 'assets', 'template.docx');
  const locs = collectLocs(data);
  if (!locs.length) locs.push(0);
  tmpRoot = fs.mkdtempSync(path.join(TMP_BASE, 'gb-bench-'));
  const outDir = path.join(tmpRoot, 'export');
  fs.mkdirSync(outDir, { recursive: true });
  const levels = ['small', 'medium', 'large'];
  const result = {
    generatedAt: new Date().toISOString(),
    platform: process.platform, arch: process.arch, node: process.version, iterations: ITER,
    notes: {
      autosave: '真实 desktop/main.js 自动存档 v2 handler（autosave:patch 写正文+manifest 后 autosave:get 回读校验），VM 隔离临时目录',
      mainThreadLongTask: '自动存档往返期间 setTimeout(1ms) 延迟，代表主线程同步阻塞',
      export: '真实 desktop/assets/template.docx 经 docx-engine.fillTemplate 填充到临时文件；不含 WPS/Word 刷新目录页码耗时'
    },
    sizes: {}
  };
  try {
    for (const level of levels) {
      const state = makeReportState(data, level);
      const bodyBase = JSON.stringify(state);
      const reportBytes = Buffer.byteLength(bodyBase, 'utf8');
      const h = makeAutosaveHarness({ root: path.join(tmpRoot, 'autosave-' + level) });
      const roundMs = [], lagMs = [], roundOk = [];
      let docId = 'doc_bench';
      for (let i = 0; i < ITER + 2; i++) {
        const body = bodyBase.slice(0, Math.max(0, bodyBase.length - 1)) + (i % 2 ? 'B' : 'C');
        const patch = {
          stdId: 'gb50378-2024', loadGen: 0, order: [docId], active: 0,
          changed: [{ id: docId, body: body }],
          meta: { docId: { sig: 'sig-bench', hash: '#/', scroll: 0, file: '', dirty: true } }
        };
        const m = await measureWithLoopLag(async function () {
          const r = await h.call('autosave:patch', patch);
          if (!r || r.ok !== true) throw new Error('autosave:patch 失败：' + JSON.stringify(r));
          const g = await h.call('autosave:get');
          if (!g || g.ok !== true || !Array.isArray(g.docs) || !g.docs[0] || g.docs[0].body !== body) {
            throw new Error('autosave:get 回读不一致');
          }
          return true;
        });
        if (i >= 2) { roundMs.push(m.ms); lagMs.push(m.lag); roundOk.push(m.value === true); }
      }
      const exportMs = [];
      let outBytes = 0, fillsN = 0, exportOk = false;
      for (let i = 0; i < Math.min(7, ITER) + 1; i++) {
        const nFills = level === 'small' ? 12 : level === 'medium' ? 180 : 720;
        const fills = [];
        for (let k = 0; k < nFills; k++) {
          fills.push({ t: 'text', l: locs[k % locs.length], v: '基准填充文本-' + level + '-' + k + '，'.repeat(level === 'large' ? 24 : level === 'medium' ? 8 : 2), ph: null, k: k });
        }
        const outFile = path.join(outDir, level + '-' + i + '.docx');
        const t0 = performance.now();
        const r = await eng.fillTemplate(tpl, fills, outFile);
        const ms = performance.now() - t0;
        if (!r || !fs.existsSync(outFile)) throw new Error('fillTemplate 未生成文件');
        if (i >= 1) exportMs.push(ms);
        outBytes = fs.statSync(outFile).size;
        fillsN = fills.length;
        exportOk = true;
        try { fs.unlinkSync(outFile); } catch (e) { }
      }
      result.sizes[level] = {
        reportBytes: reportBytes,
        clausesFilled: Object.keys(state.c).length,
        autosaveRoundTrip: Object.assign(stats(roundMs), { allOk: roundOk.every(Boolean) }),
        mainThreadLongTask: stats(lagMs),
        exportDocx: Object.assign(stats(exportMs), { fills: fillsN, outBytes: outBytes, ok: exportOk })
      };
      try { fs.rmSync(path.join(tmpRoot, 'autosave-' + level), { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch (e) { }
    }
    const text = JSON.stringify(result, null, 2);
    if (OUT) {
      fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
      fs.writeFileSync(path.resolve(OUT), text + '\n', 'utf8');
    }
    console.log('BENCH_OK ' + JSON.stringify(result));
    if (OUT) console.log('BENCH_FILE ' + path.resolve(OUT));
  } finally {
    for (let i = 0; i < 6 && tmpRoot && fs.existsSync(tmpRoot); i++) {
      try { fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { await sleep(150); }
    }
  }
}

main().catch(function (e) {
  console.error('BENCH_FAIL', e && e.stack || e);
  process.exitCode = 1;
});
