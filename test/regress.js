'use strict';
/* 回归测试总入口：直接用 Electron 打开 app/index.html，按域加载 test/suites/*.js 执行。
   跑法（在项目根目录）：
     desktop\node_modules\electron\dist\electron.exe test\regress.js
   退出码 0 = 全过，1 = 有失败。不写任何用户文件，userData 落临时目录。 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

/* 回归日志元数据：在进程启动时即采集版本/提交/工作区状态，确保日志可追溯到具体代码版本 */
const RUN_STARTED_AT = new Date();
const RUN_START_MS = Date.now();
const RUN_META = (function collectRunMeta() {
  const meta = { version: '', commit: '', dirty: null, dirtyFiles: 0, startTime: RUN_STARTED_AT.toISOString() };
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'desktop', 'package.json'), 'utf8'));
    meta.version = String(pkg.version || '');
  } catch (e) { }
  const repoRoot = path.join(__dirname, '..');
  try {
    const rv = cp.spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', timeout: 5000, windowsHide: true });
    if (rv.status === 0) meta.commit = String(rv.stdout || '').trim();
  } catch (e) { }
  try {
    const st = cp.spawnSync('git', ['status', '--porcelain', '--', '.', ':(exclude)test/last-run.log'], { cwd: repoRoot, encoding: 'utf8', timeout: 5000, windowsHide: true });
    if (st.status === 0) {
      const lines = String(st.stdout || '').split(/\r?\n/).filter(function (x) { return !!x.trim(); });
      meta.dirty = lines.length > 0;
      meta.dirtyFiles = lines.length;
    }
  } catch (e) { }
  return meta;
})();
function logRunMeta(exitCode) {
  try {
    console.log('回归元数据：' + JSON.stringify(Object.assign({}, RUN_META, {
      durationMs: Date.now() - RUN_START_MS,
      exitCode: exitCode
    })));
  } catch (e) { }
}

/* 测试临时文件统一放 E:\Download\豆包\绿建临时，避免占用系统盘；E 盘不可用时回退系统临时目录 */
const TEST_TMP_ROOT = process.env.GB_TEST_TMP || 'E:\\Download\\豆包\\绿建临时';
try {
  if (fs.existsSync(path.parse(TEST_TMP_ROOT).root)) {
    fs.mkdirSync(TEST_TMP_ROOT, { recursive: true });
    process.env.TEMP = TEST_TMP_ROOT;
    process.env.TMP = TEST_TMP_ROOT;
    process.env.TMPDIR = TEST_TMP_ROOT;
  }
} catch (e) { }

/* 回归进程退出后由独立节点进程清理临时配置目录：Windows 下 Electron 仍占用配置缓存时直接删除会失败 */
function scheduleProfileCleanup(dir) {
  if (!dir) return;
  try {
    const cp = require('child_process');
    const script =
      "const fs=require('fs');" +
      "const pid=" + JSON.stringify(process.pid) + ",dir=" + JSON.stringify(dir) + ";" +
      "function gone(){try{process.kill(pid,0);return false;}catch(e){return true;}}" +
      "function sweep(deadline){" +
      "try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:20,retryDelay:200});}catch(e){}" +
      "if(fs.existsSync(dir)&&Date.now()<deadline){setTimeout(function(){sweep(deadline);},300);}" +
      "else{process.exit(0);}" +
      "}" +
      "function wait(){" +
      "if(gone()){sweep(Date.now()+8000);}else{setTimeout(wait,250);}" +
      "}" +
      "setTimeout(wait,300);";
    const child = cp.spawn(process.execPath, ['-e', script], {
      env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' }),
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();
  } catch (e) { }
}

/* 启动时顺手清掉上次异常退出遗留的旧回归配置目录（只动超过 6 小时的） */
try {
  const now = Date.now();
  for (const name of fs.readdirSync(TEST_TMP_ROOT)) {
    if (!/^gb-regress-/.test(name)) continue;
    const full = path.join(TEST_TMP_ROOT, name);
    try {
      if (fs.statSync(full).isDirectory() && now - fs.statSync(full).mtimeMs > 6 * 3600 * 1000) {
        fs.rmSync(full, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    } catch (e) { }
  }
} catch (e) { }
var activeProfileDir = '';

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
  logRunMeta(1);
  try {
    fs.appendFileSync(path.join(require('os').tmpdir(), 'gb-regress-error.log'),
      new Date().toISOString() + ' ' + (err && err.stack || err) + '\n');
  } catch (e) { }
  try { scheduleProfileCleanup(activeProfileDir); } catch (e) { }
  try { require('electron').app.exit(1); } catch (e) { process.exit(1); }
}
process.on('uncaughtException', regressCrash);
process.on('unhandledRejection', regressCrash);

const harness = require('./harness.js');
const { app, state, report, PROFILE } = harness;
activeProfileDir = PROFILE;
const suites = require('./suites/index.js');

app.whenReady().then(async () => {
  console.log('\n绿建自评估 · 回归测试\n');
  const ctx = await harness.createContext();
  try {
    const boot = await ctx.run(`({ test: !!window.__gbTest, data: !!window.GB_DATA,
        n: window.__gbTest ? window.__gbTest.clauseCount() : 0 })`);
    report('页面启动且 __gbTest 可用', boot && boot.test === true && boot.data === true, JSON.stringify(boot));
    report('条文总数 = 117', boot && boot.n === 117, '实际 ' + (boot && boot.n));

    for (const suite of suites) {
      if (typeof suite !== 'function') throw new Error('测试域模块格式错误');
      harness.ensureDefaultIpc();
      await suite(ctx);
    }

    /* 撤销/导入钩子存在（多文件面板的单步撤销依赖它） */
    const hook = await ctx.run(`typeof window.__gbImportReport === 'function' && typeof window.__gbApplyImported === 'function'`);
    report('导入/撤销钩子存在', hook === true, String(hook));
  } catch (e) {
    report('回归入口执行', false, String(e && e.stack || e));
  }

  /* 门禁：任何测试窗口里未捕获的页面异常、或 invoke 到未注册 IPC handler 的调用都必须计数为失败 */
  const audit = harness.auditSummary();
  report('回归门禁：页面未捕获异常 = 0 且未注册 IPC 调用 = 0',
    audit.pageErrorCount === 0 && audit.missingHandlerCount === 0,
    JSON.stringify(audit));

  console.log('\n' + (state.fails ? '有 ' + state.fails + ' 项失败' : '全部通过') + '\n');
  const exitCode = state.fails ? 1 : 0;
  logRunMeta(exitCode);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  scheduleProfileCleanup(PROFILE);
  app.exit(exitCode);
}).catch(e => {
  console.error('启动失败：', e);
  logRunMeta(1);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e0) { }
  scheduleProfileCleanup(PROFILE);
  app.exit(1);
});