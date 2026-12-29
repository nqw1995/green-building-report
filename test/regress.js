'use strict';
/* 回归测试总入口：直接用 Electron 打开 app/index.html，按域加载 test/suites/*.js 执行。
   跑法（在项目根目录）：
     desktop\node_modules\electron\dist\electron.exe test\regress.js
   退出码 0 = 全过，1 = 有失败。不写任何用户文件，userData 落临时目录。 */
const fs = require('fs');
const path = require('path');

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
    fs.appendFileSync(path.join(require('os').tmpdir(), 'gb-regress-error.log'),
      new Date().toISOString() + ' ' + (err && err.stack || err) + '\n');
  } catch (e) { }
  try { require('electron').app.exit(1); } catch (e) { process.exit(1); }
}
process.on('uncaughtException', regressCrash);
process.on('unhandledRejection', regressCrash);

const harness = require('./harness.js');
const { app, state, report, PROFILE } = harness;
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
      await suite(ctx);
    }

    /* 撤销/导入钩子存在（多文件面板的单步撤销依赖它） */
    const hook = await ctx.run(`typeof window.__gbImportReport === 'function' && typeof window.__gbApplyImported === 'function'`);
    report('导入/撤销钩子存在', hook === true, String(hook));
  } catch (e) {
    report('回归入口执行', false, String(e && e.stack || e));
  }

  console.log('\n' + (state.fails ? '有 ' + state.fails + ' 项失败' : '全部通过') + '\n');
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  app.exit(state.fails ? 1 : 0);
}).catch(e => {
  console.error('启动失败：', e);
  app.exit(1);
});