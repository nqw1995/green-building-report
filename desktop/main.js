const { app, BrowserWindow, Menu, dialog, shell, ipcMain: rawIpcMain, nativeImage, screen, clipboard, session, safeStorage } = require('electron');
/* 单实例锁提前到最顶部：第二实例直接退出，避免白白加载 extract/update 及注册全部 IPC */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  return;
}
const path = require('path');
const { pickOpenFileArg } = require('./open-file-arg.js');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const https = require('https');
const netGuard = require('./net-guard.js');
const STABILITY = require('./stability.js');
const PROJECT_SAVE = require('./project-save.js');
const EXPORT_UTIL = require('./export-util.js');
const EXPORT_LOCK = require('./export-lock.js');
const TEMPLATE_STORE = require('./template-store.js');
const TEMPLATE_ENGINE = require('./template-engine.js');
const TOC_UPDATE = require('./toc-update.js');
const { writeFileAtomicSync: writeFileAtomic, writeFileAtomic: writeFileAtomicAsync } = require('./atomic-write.js');
const STANDARDS = require('./standards.js');
const WIN_POLICY = require('./win-policy.js');
const CLOSE_POLICY = require('./close-policy.js');
const SECRET_POLICY = require('./secret-policy.js');
const AUTOSAVE_GUARD = require('./autosave-guard.js');
const SHARED_PREFS = require('./shared-prefs.js');
const { createPathCaps } = require('./path-caps.js');
const { createExportBrowse } = require('./export-browse.js');
const PATH_CAP = createPathCaps();
const EXPORT_BROWSE = createExportBrowse();
const DEFAULT_STD_ID = STANDARDS.DEFAULT_STD_ID;

/* 每个规范的模板/存档根目录：50378 保留原 userData 根路径兼容老数据，其他规范放 standards/<stdId>/ 下 */
function stdDataRoot(stdId) {
  const base = app.getPath('userData');
  const sid = STANDARDS.normalizeId(APP_DIR, stdId);
  return sid === DEFAULT_STD_ID ? base : path.join(base, 'standards', sid);
}
function activeExportTemplate(kind, stdId) {
  try { return TEMPLATE_STORE.getActiveTemplate(stdDataRoot(stdId), kind); }
  catch (e) { return { id: 'builtin', name: '内置模板', builtin: true }; }
}
/* 50378 专用导出 IPC 的规范守卫：工业等其它规范窗口与 50378 共用同一份 preload，
   必须在主进程按窗口规范拒绝，不能只靠隐藏菜单。 */
function defaultStdDenied(w) {
  if (!w || w.isDestroyed()) return { ok: false, error: '当前窗口无效，已拒绝操作' };
  const m = STANDARDS.get(APP_DIR, w.__stdId);
  if (!m || m.id !== DEFAULT_STD_ID) return { ok: false, error: '当前窗口不是绿色建筑评价标准（GB/T 50378）规范窗口，不支持该操作' };
  return null;
}
/* 模板库是多规范共用的本机能力：每个规范按 stdDataRoot(w.__stdId) 独立存模板，
   只拒绝没有绑定有效规范窗口的调用，不能再用 50378 守卫挡掉工业模板上传。 */
function templateStdDenied(w) {
  if (!w || w.isDestroyed()) return { ok: false, error: '当前窗口无效，已拒绝操作' };
  const m = STANDARDS.get(APP_DIR, w.__stdId);
  if (!m) return { ok: false, error: '当前窗口规范无效，已拒绝操作' };
  return null;
}

const ROOT = __dirname;
/* 开发时直接读根目录的 app；打包时 build.js 会把根 app 临时复制到 desktop/app 并打入 asar，
   打包结束后自动清理，仓库不再保留 desktop/app 副本。 */
const APP_DIR = app.isPackaged ? path.join(ROOT, 'app') : path.join(ROOT, '..', 'app');
/* 报告文件体积上限：打开、恢复备份、自动备份、自动存档共用同一个值。
   以前是 60 / 80 / 120MB 三套，一份 100MB 的报告能存能备份，却打不开也恢复不了。 */
const MAX_REPORT_FILE = 120 * 1024 * 1024;
const MAX_TEXT_FILE = MAX_REPORT_FILE;   /* .gbr / 备份等文本文件上限 */
/* 范例库批量上传：一次选择文件数量 / 总大小上限，避免多选大文件把主进程内存和 IPC 撑爆 */
const SNIPPET_PICK_MAX_FILES = 20;
const SNIPPET_PICK_MAX_BYTES = 200 * 1024 * 1024;
const SNIPPET_PICK_JOBS = new Map();
const ICON = path.join(ROOT, 'build', 'icon.ico');
const SMOKE = process.env.GB_SMOKE || '';
/* 真实主进程集成回归入口：仅在测试驱动显式设置环境变量时生效，生产启动不受影响 */
const E2E_TEST = process.env.GB_E2E_TEST === '1';

/* Windows 下从终端启动、终端关掉后 stdout 管道会断。Electron 内部用 console.error 报 IPC 错误时，
   写断管道会抛 EPIPE，变成一串“A JavaScript error occurred in the main process”弹窗。
   这里只吞 EPIPE，其它日志照常输出。 */
['log', 'warn', 'error'].forEach(function (name) {
  const orig = console[name];
  console[name] = function () {
    try { return orig.apply(console, arguments); }
    catch (e) {
      if (!e || (e.code !== 'EPIPE' && e.code !== 'ERR_STREAM_DESTROYED' && e.code !== 'ERR_STREAM_WRITE_AFTER_END')) throw e;
    }
  };
});
/* 管道断开是异步 error 事件，单独接住，避免它再冒成 uncaughtException */
function quietPipe(e) {
  return e && (e.code === 'EPIPE' || e.code === 'ERR_STREAM_DESTROYED' || e.code === 'ERR_STREAM_WRITE_AFTER_END');
}
try { process.stdout.on('error', function (e) { if (quietPipe(e)) return; }); } catch (e) { }
try { process.stderr.on('error', function (e) { if (quietPipe(e)) return; }); } catch (e) { }

let lastFatalAt = 0;
/* 错误日志固定放在用户数据目录 logs 下（不再散落在 TEMP），并自动轮转；取不到 userData 时退回临时目录 */
function logDirPath() {
  let base = '';
  try { base = app.getPath('userData'); } catch (e) { }
  return base ? path.join(base, 'logs') : path.join(process.env.TEMP || process.env.TMP || ROOT, 'gb-logs');
}
function fatalLogPath() {
  return path.join(logDirPath(), 'main-error.log');
}
const LOG_ROTATE = { maxBytes: 2 * 1024 * 1024, keep: 3 };
function logFatal(tag, err) {
  const text = '[' + new Date().toISOString() + '] ' + tag + '\n' + String((err && err.stack) || err) + '\n\n';
  try { STABILITY.appendLog(fatalLogPath(), text, LOG_ROTATE); }
  catch (e) {
    try { fs.appendFileSync(path.join(process.env.TEMP || process.env.TMP || ROOT, 'gb-main-error.log'), text); } catch (e2) { }
  }
}
function backupDirPath() {
  try { return STABILITY.backupDirDefault(app.getPath('userData')); }
  catch (e) { return path.join(process.env.TEMP || process.env.TMP || ROOT, 'gb-gbr-backups'); }
}
/* 未捕获异常不再一律吞掉：
   - EPIPE/管道断：忽略；
   - unhandledRejection：只记日志（很多是第三方请求失败，不该弹框）；
   - 其它未捕获异常：记日志，并弹一次“继续 / 退出 / 打开日志”，60 秒内不重复弹。 */
function reportFatal(tag, err) {
  if (quietPipe(err)) return;
  logFatal(tag, err);
  if (tag === 'unhandledRejection') return;
  if (!app.isReady()) { app.exit(1); return; }   /* 启动阶段就崩，记日志后退出，避免半启动状态 */
  const now = Date.now();
  if (now - lastFatalAt < 60000) return;
  lastFatalAt = now;
  let choice = 0;
  try {
    choice = dialog.showMessageBoxSync({
      type: 'error',
      title: '程序内部错误',
      message: '软件遇到未处理的错误，继续运行可能不稳定。',
      detail: String((err && (err.stack || err.message)) || err).slice(0, 1500) +
        '\n\n错误日志：' + fatalLogPath(),
      buttons: ['继续运行（先保存）', '退出软件', '打开错误日志'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
  } catch (e) { return; }
  if (choice === 1) { app.exit(1); return; }
  if (choice === 2) { try { shell.openPath(fatalLogPath()); } catch (e) { } }
}
process.on('uncaughtException', function (err) { reportFatal('uncaughtException', err); });
process.on('unhandledRejection', function (err) { reportFatal('unhandledRejection', err); });

/* 任何一个 IPC 处理函数漏了 try/catch，Electron 都会走 replyWithError + console.error；
   终端管道一断就变成 EPIPE 弹窗。这里统一兜住，把错误作为 {ok:false,error} 还给界面。 */
const _ipcHandle = rawIpcMain.handle.bind(rawIpcMain);
const _ipcOn = rawIpcMain.on.bind(rawIpcMain);
/* 统一 IPC 入口：只接受本应用窗口主框架（app/index.html）的调用，拒绝其他窗口/iframe/非应用页面。
   handle 继续把未捕获异常收成 {ok:false,error}；on 通道静默丢弃未授权消息。 */
const ipcMain = {
  handle: function (channel, fn) {
    return _ipcHandle(channel, async function (event) {
      const args = Array.prototype.slice.call(arguments, 1);
      if (!isTrustedIpcSender(event)) return { ok: false, error: '未授权的调用来源，已拒绝' };
      try { return await fn.apply(null, [event].concat(args)); }
      catch (err) {
        logFatal('ipc:' + channel, err);
        return { ok: false, error: String((err && err.message) || err) };
      }
    });
  },
  on: function (channel, fn) {
    return _ipcOn(channel, function (event) {
      if (!isTrustedIpcSender(event)) return;
      const args = Array.prototype.slice.call(arguments, 1);
      return fn.apply(null, [event].concat(args));
    });
  }
};

let win = null;                 /* 最近聚焦的窗口（只用于对话框父窗口/更新提示/冒烟，不再代表唯一主窗） */
const wins = new Set();         /* 所有窗口 */
let winSeq = 0;                 /* 窗口序号（也用于新窗口的独立分区） */
let loadGenSeq = 0;             /* 窗口加载世代：创建/切规范/复用重载各递增一次，拒绝旧页面迟到的自动存档 */

/* 标准包相关辅助：窗口规范 ID 只信主进程绑定的 w.__stdId，不接受渲染层传参越权 */
function manifestOf(stdId) { return STANDARDS.get(APP_DIR, stdId) || STANDARDS.get(APP_DIR, DEFAULT_STD_ID); }
function publicStandard(m) {
  if (!m) return null;
  function strList(arr) { return Array.isArray(arr) ? arr.slice() : []; }
  return {
    id: m.id, name: m.name, shortName: m.shortName, title: m.title,
    scripts: strList(m.scripts),
    dataParts: strList(m.dataParts), ruleParts: strList(m.ruleParts),
    appParts: strList(m.appParts), industrialParts: strList(m.industrialParts),
    main: m.main || ''
  };
}
function windowContext(w) {
  const m = manifestOf(w && w.__stdId);
  return {
    stdId: m ? m.id : DEFAULT_STD_ID,
    wid: (w && w.__wid) || 0,
    loadGen: Number((w && w.__loadGen) || 0),
    persist: !!(w && w.__persist),
    defaultSession: !!(w && w.__defaultSession),
    appVersion: appVer(),
    prefs: sharedPrefsSnapshot(),
    standard: publicStandard(m)
  };
}
function stdWindowTitle(sd, fallback) {
  return '绿色建筑自评估报告 - ' + ((sd && (sd.shortName || sd.id)) || fallback || DEFAULT_STD_ID);
}
function fallbackContext() {
  const m = manifestOf(DEFAULT_STD_ID);
  return { stdId: DEFAULT_STD_ID, wid: 0, loadGen: 0, persist: false, appVersion: appVer(), standard: publicStandard(m) };
}
/* 校验 IPC 发送方：必须是已登记的 BrowserWindow 主框架，且 URL 精确为本应用 index.html。
   即使页面被额外注入 iframe 或导航到别的本地文件，也拿不到文件/更新/模型调用权限。 */
function isTrustedIpcSender(e) {
  try {
    if (!e || !e.sender || e.sender.isDestroyed()) return false;
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w || w.isDestroyed() || !wins.has(w)) return false;
    if (e.senderFrame && e.sender.mainFrame && e.senderFrame !== e.sender.mainFrame) return false;
    const rawUrl = String((e.senderFrame && e.senderFrame.url) || e.sender.getURL() || '').split(/[?#]/)[0];
    if (!/^file:\/\//i.test(rawUrl)) return false;
    const u = new URL(rawUrl);
    let p = decodeURIComponent(u.pathname || '');
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
    const want = path.normalize(path.join(APP_DIR, 'index.html'));
    return path.normalize(p).toLowerCase() === want.toLowerCase();
  } catch (err) { return false; }
}

/* ===== 本地路径防护：拒绝 UNC 网络共享与 Windows 设备路径，避免 SMB 认证信息泄露 ===== */
function assertLocalPath(p, label) {
  if (!p || typeof p !== 'string') throw new Error((label || '文件') + '路径无效');
  if (p.indexOf('\0') >= 0) throw new Error((label || '文件') + '路径包含非法字符');
  const raw = p.trim();
  if (/^[\\/]{2}/.test(raw)) throw new Error('不支持网络共享路径或设备路径，请使用本机磁盘上的文件');
  const abs = path.resolve(raw);
  if (/^[\\/]{2}/.test(abs)) throw new Error('不支持网络共享路径或设备路径，请使用本机磁盘上的文件');
  return abs;
}
function normPathKey(p) {
  let s = path.resolve(String(p || ''));
  if (process.platform === 'win32') s = s.toLowerCase();
  return s;
}
function isInsideDir(child, dir) {
  try {
    const c = normPathKey(child), d = normPathKey(dir);
    return c === d || c.startsWith(d + path.sep);
  } catch (e) { return false; }
}
function assertSafeReportTarget(target) {
  const abs = assertLocalPath(target, '保存');
  if (!/\.(gbr|json)$/i.test(abs)) throw new Error('仅允许保存 .gbr 或 .json 报告文件');
  try { if (isInsideDir(abs, app.getPath('userData')) || isInsideDir(abs, logDirPath())) throw new Error('不能把项目保存到程序数据或日志目录，请选择其他位置'); } catch (e) {
    if (/不能把项目保存/.test(e.message || '')) throw e;
  }
  try { if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) throw new Error('目标路径是文件夹，不能保存为报告文件'); } catch (e) {
    if (/目标路径是文件夹/.test(e.message || '')) throw e;
  }
  return abs;
}
/* 主进程路径 capability：只有系统对话框、preload 验证过的真实拖拽文件、系统启动参数
   交给主进程的路径才登记；渲染层回传路径时先查表，不再无条件信任。 */
function grantFileCap(p) {
  try { return PATH_CAP.grantFile(assertLocalPath(p, '文件')); } catch (e) { return ''; }
}
function grantDirCap(p) {
  try { return PATH_CAP.grantDir(assertLocalPath(p, '文件夹')); } catch (e) { return ''; }
}
function requireFileCap(p, label) {
  const abs = assertLocalPath(p, label || '文件');
  if (!PATH_CAP.hasFile(abs)) throw new Error('未授权的文件访问：请通过“选择文件”或拖拽选择' + (label || '文件'));
  return abs;
}
function requireDirCap(p, label) {
  const abs = assertLocalPath(p, label || '文件夹');
  if (!PATH_CAP.hasDir(abs)) throw new Error('未授权的文件夹访问：请通过“选择文件夹”或导出文件夹浏览进入' + (label || '文件夹'));
  return abs;
}
/* preload 的 pathOf(file)/pathsOf(files) 只在拿到真实 File 路径时登记，防止渲染层凭空伪造路径。
   这里不做同步 fs.statSync：拖拽事件调用方不等回复，慢盘/网络盘/批量文件不能阻塞主进程；
   真正的读取入口会再检查文件是否存在、是否为普通文件。 */
ipcMain.on('path:grant', (e, filePath) => {
  try {
    const abs = assertLocalPath(String(filePath || ''), '文件');
    if (abs) PATH_CAP.grantFile(abs);
  } catch (err) { }
});

/* ===== 跨窗口文件占用锁 + 保存前 mtime 校验 =====
   openFileLocks: 规范化路径 -> { wid, path, mtimeMs, size }；windowFileLocks: 窗口 webContents.id -> Set(路径键)。
   同一文件同时只允许一个窗口持有；保存时若文件被外部程序改过，拒绝覆盖并提示重新载入或另存为。
   同一窗口重复打开同一文件时只激活旧标签、不采用刚读到的正文，因此原基线必须保留，只有真正采用磁盘正文时才通过 file:adopt 刷新。 */
const openFileLocks = new Map();
const windowFileLocks = new Map();
/* 同一路径的异步保存/恢复排队执行，避免两次保存同时 await 备份/写盘时互相覆盖或交叉读旧文件 */
const saveQueues = new Map();
function withSaveQueue(key, task) {
  const prev = saveQueues.get(key) || Promise.resolve();
  const p = prev.then(task, task);
  const tail = p.then(function () { }, function () { });
  saveQueues.set(key, tail);
  tail.then(function () {
    if (saveQueues.get(key) === tail) saveQueues.delete(key);
  });
  return p;
}
function releaseWindowLocks(wid) {
  const set = windowFileLocks.get(wid);
  if (set) {
    set.forEach(function (k) {
      const cur = openFileLocks.get(k);
      if (cur && cur.wid === wid) openFileLocks.delete(k);
    });
  }
  windowFileLocks.delete(wid);
}
function claimOpenFile(wid, abs, opts) {
  opts = opts || {};
  const key = normPathKey(abs);
  const cur = openFileLocks.get(key);
  if (cur && cur.wid !== wid) {
    return { ok: false, conflict: true, error: '该文件已在另一个窗口打开：' + path.basename(abs) + '，请先关闭那个窗口中的标签后再打开' };
  }
  let set = windowFileLocks.get(wid);
  if (!set) { set = new Set(); windowFileLocks.set(wid, set); }
  /* 同一窗口重复打开同一文件：界面只会切到旧标签并丢弃这次读到的正文，
     不能把校验基线刷新成外部版本，否则随后保存会用旧内存内容覆盖外部改动。 */
  if (cur && cur.wid === wid && !opts.refresh) {
    set.add(key);
    return { ok: true, key: key };
  }
  let st = null;
  try { st = fs.statSync(abs); } catch (e) { }
  if (opts.expected) {
    if (!st || !st.isFile() || st.mtimeMs !== opts.expected.mtimeMs || st.size !== opts.expected.size) {
      return { ok: false, stale: true, error: '文件在重新载入前又被其他程序修改，请重试' };
    }
  }
  let mtimeMs = st ? st.mtimeMs : null;
  let size = st ? st.size : null;
  /* 新建立基线时优先采用读取正文时捕获的同一份快照，避免“读旧正文、记新 mtime”造成随后漏检 */
  if (!cur && opts.stamp && opts.stamp.mtimeMs != null) {
    mtimeMs = opts.stamp.mtimeMs;
    size = opts.stamp.size;
  }
  set.add(key);
  openFileLocks.set(key, { wid: wid, path: path.resolve(abs), mtimeMs: mtimeMs, size: size });
  return { ok: true, key: key };
}
function collectWindowFilePaths(wid, openPaths, currentTarget) {
  const desired = new Map();
  (Array.isArray(openPaths) ? openPaths : []).forEach(function (p) {
    if (!p || typeof p !== 'string') return;
    try {
      const abs = assertLocalPath(p, '文件');
      desired.set(normPathKey(abs), abs);
    } catch (e) { }
  });
  const targetAbs = assertLocalPath(currentTarget, '文件');
  desired.set(normPathKey(targetAbs), targetAbs);
  for (const [k, abs] of desired) {
    const cur = openFileLocks.get(k);
    if (cur && cur.wid !== wid) {
      return { ok: false, conflict: true, error: '该文件已在另一个窗口打开：' + (cur.path ? path.basename(cur.path) : k) + '，请先关闭那个窗口中的标签' };
    }
  }
  return { ok: true, desired: desired };
}
function syncWindowFiles(wid, openPaths, currentTarget) {
  const plan = collectWindowFilePaths(wid, openPaths, currentTarget);
  if (!plan.ok) return plan;
  const desired = new Set(plan.desired.keys());
  const old = windowFileLocks.get(wid) || new Set();
  old.forEach(function (k) {
    if (desired.has(k)) return;
    const cur = openFileLocks.get(k);
    if (cur && cur.wid === wid) openFileLocks.delete(k);
  });
  plan.desired.forEach(function (abs, k) {
    const cur = openFileLocks.get(k);
    if (!cur) {
      let st = null;
      try { st = fs.statSync(abs); } catch (e) { }
      openFileLocks.set(k, { wid: wid, path: path.resolve(abs), mtimeMs: st ? st.mtimeMs : null, size: st ? st.size : null });
    }
  });
  windowFileLocks.set(wid, desired);
  return { ok: true };
}
/* 保存（尤其另存为）的锁事务：写盘前只为缺失的目标/标签临时占位，不提前释放当前文档锁；
   写盘成功后 commit 一次性切到“当前窗口绑定目标文件并释放旧路径”，失败/取消时 rollback 只撤销本次临时占位，
   当前文档原有锁与 mtime/size 基线保持不变，避免失败后其他窗口可打开原文件或漏检外部修改。 */
function stageWindowSaveLocks(wid, openPaths, target) {
  const plan = collectWindowFilePaths(wid, openPaths, target);
  if (!plan.ok) return plan;
  const targetKey = normPathKey(assertLocalPath(target, '文件'));
  const desiredKeys = new Set(plan.desired.keys());
  const hadWindowSet = windowFileLocks.has(wid);
  let set = windowFileLocks.get(wid);
  if (!set) { set = new Set(); windowFileLocks.set(wid, set); }
  const prevSet = new Set(set);
  const createdKeys = [];
  plan.desired.forEach(function (abs, k) {
    if (!openFileLocks.has(k)) {
      let st = null;
      try { st = fs.statSync(abs); } catch (e) { }
      openFileLocks.set(k, { wid: wid, path: path.resolve(abs), mtimeMs: st ? st.mtimeMs : null, size: st ? st.size : null });
      createdKeys.push(k);
    }
    set.add(k);
  });
  let done = false;
  return {
    ok: true,
    rollback: function () {
      if (done) return;
      done = true;
      createdKeys.forEach(function (k) {
        const cur = openFileLocks.get(k);
        if (cur && cur.wid === wid) openFileLocks.delete(k);
      });
      let curSet = windowFileLocks.get(wid);
      if (!curSet) { curSet = new Set(); windowFileLocks.set(wid, curSet); }
      desiredKeys.forEach(function (k) {
        if (prevSet.has(k)) curSet.add(k);
        else curSet.delete(k);
      });
      if (!hadWindowSet && curSet.size === 0) windowFileLocks.delete(wid);
    },
    commit: function (stAfter) {
      if (done) return;
      done = true;
      let curSet = windowFileLocks.get(wid);
      if (!curSet) { curSet = new Set(); windowFileLocks.set(wid, curSet); }
      desiredKeys.forEach(function (k) { curSet.add(k); });
      Array.from(curSet).forEach(function (k) {
        if (desiredKeys.has(k)) return;
        const cur = openFileLocks.get(k);
        if (cur && cur.wid === wid) openFileLocks.delete(k);
        curSet.delete(k);
      });
      openFileLocks.set(targetKey, { wid: wid, path: path.resolve(target), mtimeMs: stAfter ? stAfter.mtimeMs : null, size: stAfter ? stAfter.size : null });
    }
  };
}

/* ===== 窗口清单：界面上的切换条靠它 ===== */
function winList() {
  const list = [];
  wins.forEach((w) => {
    if (!w || w.isDestroyed()) return;
    const m = manifestOf(w.__stdId);
    list.push({
      id: w.__wid || 0,
      label: w.__label || '未命名报告',
      file: w.__file || '',
      stdId: m ? m.id : DEFAULT_STD_ID,
      stdName: m ? m.shortName : '',
      persist: !!w.__persist
    });
  });
  list.sort((a, b) => a.id - b.id);
  return list;
}
function broadcastWins() {
  const list = winList();
  wins.forEach((w) => {
    if (!w || w.isDestroyed()) return;
    try { w.webContents.send('win:list', { self: w.__wid, list }); } catch (e) { }
  });
}
function winById(id) {
  let hit = null;
  wins.forEach((w) => { if (w && !w.isDestroyed() && w.__wid === id) hit = w; });
  return hit;
}
function liveWinsOfStd(stdId) {
  const out = [];
  wins.forEach((w) => { if (WIN_POLICY.isLiveWindow(w) && w.__stdId === stdId) out.push(w); });
  out.sort((a, b) => (Number(!!b.__persist) - Number(!!a.__persist)) || ((a.__wid || 0) - (b.__wid || 0)));
  return out;
}
function findStdWindow(stdId, preferFocus) {
  const list = liveWinsOfStd(stdId);
  if (!list.length) return null;
  const f = BrowserWindow.getFocusedWindow();
  if (preferFocus && f && list.indexOf(f) >= 0) return f;
  return list[0];
}
function hasPersistWindow(stdId) {
  return liveWinsOfStd(stdId).some(function (w) { return !!w.__persist; });
}
function focusWindow(w) {
  if (!w || w.isDestroyed()) return false;
  try {
    if (w.isMinimized()) w.restore();
    if (!w.isVisible()) w.show();
    w.focus();
  } catch (e) { }
  return true;
}
function rememberLastStd(stdId) {
  const sid = STANDARDS.normalizeId(APP_DIR, stdId);
  try {
    const st = readUiState() || {};
    if (st.lastStdId === sid) return;
    st.lastStdId = sid;
    st.savedAt = new Date().toISOString();
    writeFileAtomic(uiStatePath(), JSON.stringify(st), 'utf8');
  } catch (e) { }
}

/* ===== 界面记忆：上次停留在哪一页、滚到哪、窗口多大（按 stdId 分槽） ===== */
function uiStatePath() { return path.join(app.getPath('userData'), 'ui-state.json'); }
/* 全局偏好（主题 / AI 识别配置 / 说明已读）跨窗口共享文件：临时分区窗口的 localStorage 互相隔离，
   放主进程 userData 下才能让所有窗口及独立分区窗口读取同一份设置。 */
function sharedSettingsPath() { return path.join(app.getPath('userData'), 'shared-settings.json'); }
function sharedPrefsSnapshot() {
  try { return SHARED_PREFS.snapshot(sharedSettingsPath()); } catch (e) { return {}; }
}
function broadcastSharedPrefs(patch) {
  wins.forEach(function (w) {
    try {
      if (w && !w.isDestroyed() && w.webContents && !w.webContents.isDestroyed()) w.webContents.send('prefs:changed', patch || {});
    } catch (e) { }
  });
}
function readUiState() {
  try { return JSON.parse(fs.readFileSync(uiStatePath(), 'utf8')) || {}; } catch (e) { return {}; }
}
function stdViewOf(st, stdId) {
  const src = (st && typeof st === 'object') ? st : {};
  const map = (src.stdUi && typeof src.stdUi === 'object') ? src.stdUi : {};
  let cur = (map[stdId] && typeof map[stdId] === 'object') ? map[stdId] : null;
  if (!cur && stdId === DEFAULT_STD_ID) {
    cur = {};
    if (typeof src.hash === 'string') cur.hash = src.hash;
    if (typeof src.scroll === 'number' && isFinite(src.scroll)) cur.scroll = Math.round(src.scroll);
    if (typeof src.file === 'string') cur.file = src.file;
  }
  return cur || {};
}
function writeUiState(patch, target, opts) {
  opts = opts || {};
  const st = readUiState() || {};
  const w = (target && !target.isDestroyed()) ? target : null;
  const stdId = STANDARDS.normalizeId(APP_DIR, (w && w.__stdId) || (patch && patch.stdId) || st.lastStdId || DEFAULT_STD_ID);
  if (patch && typeof patch === 'object') {
    if (typeof patch.lastStdId === 'string') st.lastStdId = STANDARDS.normalizeId(APP_DIR, patch.lastStdId);
    const cur = Object.assign({}, stdViewOf(st, stdId));
    let viewChanged = false;
    if (typeof patch.hash === 'string') { cur.hash = patch.hash; viewChanged = true; }
    if (typeof patch.scroll === 'number' && isFinite(patch.scroll)) { cur.scroll = Math.round(patch.scroll); viewChanged = true; }
    if (typeof patch.file === 'string') { cur.file = patch.file; viewChanged = true; }
    if (viewChanged) {
      if (!st.stdUi || typeof st.stdUi !== 'object') st.stdUi = {};
      st.stdUi[stdId] = cur;
      /* 顶层三字段保留给老版本读到 50378 的停留页，其余规范只写 stdUi */
      if (stdId === DEFAULT_STD_ID) {
        if (typeof cur.hash === 'string') st.hash = cur.hash;
        if (typeof cur.scroll === 'number' && isFinite(cur.scroll)) st.scroll = Math.round(cur.scroll);
        if (typeof cur.file === 'string') st.file = cur.file;
      }
    }
  }
  if (!opts.keepBounds) {
    try {
      if (w && !w.isDestroyed()) {
        st.bounds = w.getNormalBounds ? w.getNormalBounds() : w.getBounds();
        st.maximized = w.isMaximized();
      }
    } catch (e) { }
  }
  st.savedAt = new Date().toISOString();
  try { writeFileAtomic(uiStatePath(), JSON.stringify(st), 'utf8'); return true; } catch (e) { return false; }
}

/* 上次的窗口大小落在可见屏幕内才恢复 */
function validBounds(b) {
  if (!b || !(b.width > 0) || !(b.height > 0)) return null;
  if (b.width < 1080 || b.height < 680) return null;
  try {
    const disps = screen.getAllDisplays();
    const hit = disps.some(d => {
      const w = d.workArea;
      return (b.x < w.x + w.width - 80) && (b.x + b.width > w.x + 80) &&
             (b.y < w.y + w.height - 60) && (b.y + b.height > w.y + 20);
    });
    return hit ? b : null;
  } catch (e) { return null; }
}

/* opts: { file: 启动即打开的 .gbr, stdId: 规范ID, persist: 是否共享默认持久分区, bounds: 指定窗口位置, newTab: 载入后新开空白标签 }
   共享默认 default partition：每个规范的第一个存活窗口为持久窗口（w.__persist=true），
   同一规范再开第二个窗口才用一次性内存分区。全局偏好（主题/AI 配置/说明已读）走主进程共享文件，不依赖分区。 */
function createWindow(opts) {
  opts = opts || {};
  const sd = manifestOf(opts.stdId);
  const stdId = sd ? sd.id : DEFAULT_STD_ID;
  const persist = (typeof opts.persist === 'boolean') ? opts.persist : !hasPersistWindow(stdId);
  const saved = persist ? readUiState() : {};
  const b = opts.bounds && opts.bounds.width ? opts.bounds : (persist ? validBounds(saved.bounds) : null);
  /* 显式传入 bounds 时按来源窗口状态恢复最大化（跨规范替换空副窗）；普通新窗口仍沿用本规范上次界面 */
  const wantMax = (opts.bounds && opts.bounds.width)
    ? !!(opts.bounds.maximized && !opts.bounds.noMax)
    : !!(persist && saved.maximized);
  const wid = ++winSeq;
  const partition = persist ? '' : ('gbw-' + process.pid + '-' + wid + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'));
  const w = new BrowserWindow({
    width: b ? b.width : 1440,
    height: b ? b.height : 960,
    ...(b && typeof b.x === 'number' && typeof b.y === 'number' ? { x: b.x, y: b.y } : {}),
    minWidth: 1080,
    minHeight: 680,
    title: stdWindowTitle(sd, DEFAULT_STD_ID),
    backgroundColor: '#eef2f5',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      ...(E2E_TEST ? { backgroundThrottling: false } : {}),
      ...(partition ? { partition: partition } : {})
    }
  });

  /* 临时分区用独立 session，词典要单独注入，否则 COP/APF 会满屏波浪线 */
  try {
    const sesW = w.webContents.session;
    sesW.setSpellCheckerLanguages(['en-US']);
    ['COP', 'IPLV', 'APF', 'SCOP', 'VRF', 'VRV', 'GB', 'kW', 'LSJZ'].forEach(function (x) { sesW.addWordToSpellCheckerDictionary(x); });
  } catch (e) { }

  w.__stdId = stdId;
  w.__persist = !!persist;
  w.__defaultSession = !!persist;
  w.__closing = false;
  w.__forceClose = false;
  w.__wid = wid;
  w.__loadGen = ++loadGenSeq;
  w.__wcId = w.webContents.id;
  w.__label = '';
  w.__file = '';
  /* 渲染层首次 win:label 到达前不能确认是纯空窗：先按非空处理，避免恢复自动存档期间被跨规范文件误关或复用 */
  w.__blank = false;
  w.__pendingOpenPaths = [];
  w.__pendingNewTab = !!opts.newTab;
  wins.add(w);
  win = w;
  broadcastWins();

  if (opts.file) {
    grantFileCap(opts.file);
    w.loadFile(path.join(APP_DIR, 'index.html'), { query: Object.assign({}, E2E_TEST ? { __test: '1' } : {}, { open: opts.file }) });
  } else if (E2E_TEST) w.loadFile(path.join(APP_DIR, 'index.html'), { query: { __test: '1' } });
  else w.loadFile(path.join(APP_DIR, 'index.html'));

  w.on('focus', () => {
    win = w;
    rememberLastStd(w.__stdId);
  });
  w.once('ready-to-show', () => {
    if (!E2E_TEST) w.show();
    if (persist && wantMax) { try { w.maximize(); } catch (e) { } }
    if (SMOKE) runSmoke();
  });
  w.webContents.on('did-finish-load', () => {
    broadcastWins();
    /* 目标窗口还在加载时收到的打开/新标签请求先排队，等页面脚本与监听器就绪再发，避免消息丢失 */
    try {
      if (Array.isArray(w.__pendingOpenPaths) && w.__pendingOpenPaths.length) {
        const pendList = w.__pendingOpenPaths.splice(0);
        pendList.forEach(function (pend) {
          try { w.webContents.send('win:open-file', pend); } catch (eOne) { }
        });
      }
      if (w.__pendingNewTab) {
        w.__pendingNewTab = false;
        w.webContents.send('win:new-tab');
      }
      /* 加载中途点过关闭：app:ask-close 可能早于页面监听器发出，加载完成后补发一次 */
      if (w.__askClosePending && !w.__askCloseAcked && !w.__closing && !w.__forceClose) {
        w.__askCloseAt = Date.now();
        w.webContents.send('app:ask-close', { persist: !!w.__persist, stdId: w.__stdId });
      }
    } catch (ePend) { }
  });

  /* 关闭时先问：持久窗口记界面，临时窗口只存文件 */
  w.__unresponsive = false;
  w.__askCloseAt = 0;
  w.__askCloseAcked = false;
  w.__askClosePending = false;
  w.__closeWatch = null;
  w.__closePromptOpen = false;
  function clearCloseWatch() {
    if (w.__closeWatch) { clearTimeout(w.__closeWatch); w.__closeWatch = null; }
  }
  w.__clearCloseWatch = clearCloseWatch;
  function askForceCloseAfterTimeout() {
    w.__closeWatch = null;
    if (w.isDestroyed() || w.__closing || w.__forceClose || w.__closePromptOpen) return;
    /* 已进确认层但渲染进程仍正常响应时不要误弹；只有无响应时（或尚未回执时）才继续兜底 */
    if (w.__askCloseAcked && !w.__unresponsive) return;
    const unresponsiveAtPrompt = !!w.__unresponsive;
    w.__closePromptOpen = true;
    let box = null;
    try {
      box = dialog.showMessageBox(w, {
        type: 'warning',
        buttons: ['继续等待', '强制关闭'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        title: '窗口暂时没有响应',
        message: '窗口暂时没有响应，可能还有未保存的修改。',
        detail: '建议先点“继续等待”，等窗口恢复后按提示保存；强制关闭会丢弃尚未写入 .gbr 的改动。'
      });
    } catch (eDlg) {
      w.__closePromptOpen = false;
      return;
    }
    Promise.resolve(box).then(function (res) {
      w.__closePromptOpen = false;
      if (!w || w.isDestroyed()) return;
      const resp = res && typeof res.response === 'number' ? res.response : 0;
      if (CLOSE_POLICY.shouldForceDestroyAfterPrompt(resp, {
        acked: !!w.__askCloseAcked,
        unresponsive: unresponsiveAtPrompt || !!w.__unresponsive,
        closing: !!w.__closing,
        destroyed: w.isDestroyed()
      })) {
        w.__closing = true;
        w.__askClosePending = false;
        try { w.destroy(); } catch (err) { }
      }
    }).catch(function () { w.__closePromptOpen = false; });
  }
  w.on('close', (e) => {
    if (w.__forceClose) { w.__closing = true; return; }
    if (w.__closing || SMOKE) return;
    if (CLOSE_POLICY.canCloseImmediately(w, w.webContents)) {
      w.__closing = true;
      return;
    }
    e.preventDefault();
    if (!w.__askCloseAcked) {
      if (!w.__askClosePending) {
        w.__askCloseAt = Date.now();
        w.__askClosePending = true;
        try { w.webContents.send('app:ask-close', { persist: !!w.__persist, stdId: w.__stdId }); } catch (eSend) { }
      }
      if (!w.__closeWatch && !w.__closePromptOpen) {
        w.__closeWatch = setTimeout(askForceCloseAfterTimeout, CLOSE_POLICY.askCloseWatchMs(w));
      }
    } else if (CLOSE_POLICY.shouldWatchAckedHang(w)) {
      /* 已进确认层后渲染进程卡死，点关闭时重新补看门狗 */
      w.__closeWatch = setTimeout(askForceCloseAfterTimeout, CLOSE_POLICY.askCloseWatchMs(w));
    }
  });

  /* 渲染进程崩溃允许直接关窗；短暂无响应不再直接放行，由关窗流程弹原生确认让用户决定 */
  w.webContents.on('render-process-gone', (ev, details) => {
    const wasClosing = !!w.__closing;
    w.__closing = true;
    if (!wasClosing) {
      try { logFatal('render-process-gone', new Error(JSON.stringify(details || {}))); } catch (e) { }
    }
  });
  w.webContents.on('unresponsive', () => {
    w.__unresponsive = true;
    try { logFatal('renderer-unresponsive', new Error('窗口 ' + w.__wid + ' 渲染进程无响应（std=' + w.__stdId + '，blank=' + !!w.__blank + '）')); } catch (e) { }
    if (CLOSE_POLICY.shouldWatchAckedHang(w)) {
      w.__closeWatch = setTimeout(askForceCloseAfterTimeout, CLOSE_POLICY.askCloseWatchMs(w));
    }
  });
  w.webContents.on('responsive', () => {
    w.__unresponsive = false;
    if (w.__askCloseAcked && w.__closeWatch && !w.__closePromptOpen && w.__clearCloseWatch) w.__clearCloseWatch();
  });

  const appIndexHref = require('url').pathToFileURL(path.join(APP_DIR, 'index.html')).href.toLowerCase();
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    const base = String(url || '').split(/[?#]/)[0].toLowerCase();
    if (base !== appIndexHref) e.preventDefault();
  });

  w.on('closed', () => {
    clearCloseWatch();
    wins.delete(w);
    if (w.__clearCloseWatch) w.__clearCloseWatch();
  try { releaseWindowLocks(w.__wcId); } catch (eLock) { }
    if (win === w) win = null;
    broadcastWins();
  });
  return w;
}

function closeBlankWindow(w) {
  if (!w || w.isDestroyed()) return;
  w.__forceClose = true;
  try { w.close(); } catch (e) { }
}

/* 在当前窗口切到另一个规范：更新主进程绑定的 __stdId 后整体重载页面（保留位置/尺寸/分区）。
   注意：临时分区窗口的 Electron session 创建后不能改成默认持久分区，不能直接升级为持久窗；
   目标规范没有持久窗时改为新建真正的持久窗并关掉旧临时窗，避免假持久窗导致偏好不共享、关窗即丢。 */
function reuseWindowForStd(w, stdId) {
  const sd = STANDARDS.get(APP_DIR, stdId);
  if (!w || w.isDestroyed() || !sd) return null;
  const persistNext = WIN_POLICY.nextPersistOnSwitch(w, sd.id, Array.from(wins));
  if (persistNext && !w.__defaultSession) {
    const nw = createWindow({ stdId: sd.id, persist: true, bounds: cloneBounds(w, false, { keepMax: true }) });
    if (!nw) return null;
    if (w.__clearCloseWatch) w.__clearCloseWatch();
  try { releaseWindowLocks(w.__wcId); } catch (eLock) { }
    rememberLastStd(sd.id);
    focusWindow(nw);
    /* 旧临时窗切换前已经过渲染层保存流程，隐藏后强制关闭，避免再弹一次关闭询问 */
    w.__forceClose = true;
    try { w.hide(); } catch (eHide) { }
    setTimeout(function () { try { if (!w.isDestroyed()) w.close(); } catch (eClose) { } }, 120);
    return nw;
  }
  if (w.__clearCloseWatch) w.__clearCloseWatch();
  try { releaseWindowLocks(w.__wcId); } catch (eLock) { }
  w.__stdId = sd.id;
  w.__loadGen = ++loadGenSeq;
  /* 目标规范已有别的持久窗口时当前窗口降为临时窗，不能双写同一份自动存档；
     目标规范空闲时当前窗口接管持久存档（仅默认分区的窗口可以接管）。 */
  w.__persist = persistNext;
  w.__closing = false;
  w.__forceClose = false;
  w.__askCloseAcked = false;
  w.__askClosePending = false;
  w.__closePromptOpen = false;
  w.__label = '';
  w.__file = '';
  w.__blank = false;
  w.__pendingOpenPaths = [];
  w.__pendingNewTab = false;
  try { w.setTitle(stdWindowTitle(sd)); } catch (eTitle) { }
  rememberLastStd(sd.id);
  try { w.loadFile(path.join(APP_DIR, 'index.html')); } catch (e) { }
  focusWindow(w);
  return w;
}
/* 读取并校验 .gbr，拿到顶层 stdId（老文件缺省按 50378；未知规范报错）。
   异步读取避免大文件（最大 120MB）在打开/路由时卡住主进程界面。 */
async function readReportFileChecked(abs) {
  let st;
  try { st = await fs.promises.stat(abs); } catch (e) { throw new Error('文件不存在或已被移动'); }
  if (!st.isFile()) throw new Error('目标不是有效文件');
  if (st.size > MAX_TEXT_FILE) throw new Error('文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）');
  let text;
  try { text = await fs.promises.readFile(abs, 'utf8'); } catch (eR) { throw new Error('读取文件失败：' + String((eR && eR.message) || eR)); }
  let stAfter;
  try { stAfter = await fs.promises.stat(abs); } catch (eS2) { throw new Error('读取文件期间文件已被移动或删除'); }
  if (!stAfter.isFile() || stAfter.size !== st.size || stAfter.mtimeMs !== st.mtimeMs) throw new Error('文件正在被其他程序修改，请稍后重试');
  const info = STANDARDS.reportInfo(text, APP_DIR);
  if (!info.ok) throw new Error(info.error || '报告文件格式无效');
  return { abs, text, info, mtimeMs: st.mtimeMs, size: st.size };
}

function cloneBounds(w, offset, opts) {
  try {
    if (!w || w.isDestroyed()) return null;
    const b = w.getNormalBounds ? w.getNormalBounds() : w.getBounds();
    if (!b || !(b.width > 0)) return null;
    const off = offset ? 28 : 0;
    const keepMax = !!(opts && opts.keepMax);
    const maximized = keepMax && typeof w.isMaximized === 'function' && !!w.isMaximized();
    return {
      x: b.x + off, y: b.y + off, width: b.width, height: b.height,
      maximized: maximized, noMax: !maximized
    };
  } catch (e) { return null; }
}

function sendOpenPathToWindow(target, abs) {
  if (!target || target.isDestroyed()) return false;
  grantFileCap(abs);
  try {
    if (target.webContents.isLoading()) {
      if (!Array.isArray(target.__pendingOpenPaths)) target.__pendingOpenPaths = [];
      target.__pendingOpenPaths.push(String(abs || ''));
      return true;
    }
    target.webContents.send('win:open-file', abs); return true;
  } catch (e) { return false; }
}
function sendNewTabToWindow(target) {
  if (!target || target.isDestroyed()) return false;
  try {
    if (target.webContents.isLoading()) {
      target.__pendingNewTab = true;
      return true;
    }
    target.webContents.send('win:new-tab'); return true;
  } catch (e) { return false; }
}

/* 统一路由入口：打开 / 双击 / 拖入 / 菜单 / 备份恢复共用。
   返回 { ok, routed, stdId, same, text?, abs?, targetW? }
   - 同规范：routed=false，调用方自行把 text 交给当前窗口（当前窗口新标签打开）。
   - 不同规范：优先路由到已打开的目标规范窗口并置前；目标窗不存在时，若当前是纯净空持久窗则复用当前窗整体重载，否则新开该规范持久窗。 */
async function routeOpenReport(abs, sourceWin, opts) {
  opts = opts || {};
  let rd;
  try { rd = await readReportFileChecked(abs); } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  const sid = rd.info.stdId;
  const sw = (sourceWin && !sourceWin.isDestroyed()) ? sourceWin : null;
  const curStd = sw ? STANDARDS.normalizeId(APP_DIR, sw.__stdId) : '';
  if (sw && curStd === sid && !opts.forceRoute) {
    return { ok: true, routed: false, same: true, stdId: sid, text: rd.text, abs: rd.abs, mtimeMs: rd.mtimeMs, size: rd.size };
  }
  const target = findStdWindow(sid, false);
  if (target) {
    /* 只置前目标规范窗口并投递文件，不关闭来源空窗：
       用户拖文件进来时当前窗口突然消失会被当成闪退，也容易丢掉未保存的空白标签状态。 */
    focusWindow(target);
    sendOpenPathToWindow(target, rd.abs);
    rememberLastStd(sid);
    return { ok: true, routed: true, stdId: sid, targetW: target, existed: true };
  }
  /* 没有该规范窗口：纯空持久窗直接复用，保留位置、尺寸和默认分区 */
  if (sw && sw.__persist && sw.__blank && !opts.forceNewWindow) {
    if (sw.__clearCloseWatch) sw.__clearCloseWatch();
    try { releaseWindowLocks(sw.__wcId); } catch (eLock) { }
    const sd = manifestOf(sid);
    sw.__stdId = sd.id;
    sw.__loadGen = ++loadGenSeq;
    sw.__closing = false; sw.__forceClose = false; sw.__askCloseAcked = false;
    sw.__askClosePending = false; sw.__closePromptOpen = false;
    sw.__label = ''; sw.__file = ''; sw.__blank = false;
    sw.__pendingOpenPaths = []; sw.__pendingNewTab = false;
    try { sw.setTitle(stdWindowTitle(sd)); } catch (eTitle) { }
    rememberLastStd(sid);
    try { sw.loadFile(path.join(APP_DIR, 'index.html'), { query: { open: rd.abs } }); } catch (e) { }
    focusWindow(sw);
    return { ok: true, routed: true, stdId: sid, targetW: sw, reused: true };
  }
  /* 纯空临时副窗：不能冒充持久窗口，新建该规范的第一个持久窗，再关掉旧空窗 */
  const wasBlankTemp = !!(sw && sw.__blank && !sw.__persist);
  const nw = createWindow({ stdId: sid, persist: true, file: rd.abs, bounds: cloneBounds(sw, false, { keepMax: true }) });
  if (wasBlankTemp) closeBlankWindow(sw);
  return { ok: true, routed: true, stdId: sid, targetW: nw, created: true };
}

/* 系统入口（启动参数 / 双击 / 第二实例）：没有当前窗口来源 */
async function openReportFromSystem(abs) {
  let fp = '';
  try { fp = assertLocalPath(abs, '报告'); } catch (e) { return { ok: false, error: String(e.message || e) }; }
  grantFileCap(fp);
  return await routeOpenReport(fp, null, {});
}
/* 系统入口打开失败时聚焦已有窗口并明确告知原因（损坏文件 / 未安装规范等），不能静默无反应 */
function notifyOpenReportFailed(fp, reason, parent) {
  let target = (parent && !parent.isDestroyed()) ? parent
    : ((win && !win.isDestroyed()) ? win : (BrowserWindow.getAllWindows().find(x => !x.isDestroyed()) || null));
  if (target) focusWindow(target);
  const detail = (fp ? path.basename(String(fp)) + '\n' : '') + (reason || '文件无法读取，或所属规范尚未安装');
  try {
    const p = dialog.showMessageBox(target || undefined, {
      type: 'warning', title: '无法打开报告', message: '无法打开这份 .gbr 文件',
      detail: detail, buttons: ['知道了'], defaultId: 0, noLink: true
    });
    if (p && typeof p.catch === 'function') p.catch(function () { });
  } catch (e) { }
}
async function openReportFromSystemWithFeedback(fp) {
  try {
    const r = await openReportFromSystem(fp);
    if (!r || !r.ok) notifyOpenReportFailed(fp, r && r.error);
    return r;
  } catch (e) {
    const r = { ok: false, error: String((e && e.message) || e) };
    notifyOpenReportFailed(fp, r.error);
    return r;
  }
}

/* 新开一个独立窗口：仍按文件所属规范选择窗口规范；首个该规范窗口自动成为持久窗口 */
async function openNewWindow(file, opts) {
  opts = opts || {};
  let stdId = opts.stdId || '';
  let fp = file || '';
  if (fp) {
    try {
      const r = await readReportFileChecked(fp);
      stdId = stdId || r.info.stdId;
    } catch (e) {
      stdId = stdId || (win && win.__stdId) || DEFAULT_STD_ID;
    }
  }
  stdId = STANDARDS.normalizeId(APP_DIR, stdId || (win && win.__stdId) || DEFAULT_STD_ID);
  return createWindow({ stdId: stdId, file: fp, persist: !hasPersistWindow(stdId), bounds: opts.bounds || null });
}

/* 命令行 / 双击 .gbr 打开：启动前收到的路径先缓存，窗口就绪后再按 stdId 路由 */
let pendingOpenFile = '';
let bootReady = false;
function handleOpenFileEvent(filePath) {
  let fp = '';
  try { fp = pickOpenFileArg(['', filePath], path.dirname(String(filePath || ''))); } catch (e) { fp = ''; }
  if (!fp) return;
  if (!bootReady) { pendingOpenFile = fp; return; }
  openReportFromSystemWithFeedback(fp);
}

/* 菜单「在新窗口打开…」：明确要求新窗口时保留新窗口语义，但窗口按文件所属规范创建 */
async function openInNewWindow() {
  const cur = anyWin();
  const r = await dialog.showOpenDialog(cur || undefined, {
    title: '在新窗口打开报告数据',
    properties: ['openFile'],
    filters: [{ name: '绿建自评估数据', extensions: ['gbr', 'json'] }]
  });
  if (r.canceled || !r.filePaths.length) return;
  grantFileCap(r.filePaths[0]);
  await openNewWindow(r.filePaths[0], { bounds: cloneBounds(cur, true) });
}
function focusSend(ch) {
  const t = anyWin();
  if (t && !t.isDestroyed()) t.webContents.send(ch);
}

/* 右键菜单：输入框 / 文本域里给「撤销 / 重做 / 剪切 / 复制 / 粘贴 / 粘贴为纯文本 / 全选」，
   拼错的英文单词给拼写建议；选中文字时也能复制（Electron 默认不弹原生菜单，必须自己挂） */
function installContextMenu() {
  app.on('web-contents-created', (e, wc) => {
    wc.on('context-menu', (ev, p) => {
      const f = p.editFlags || {};
      const tpl = [];
      if (p.isEditable) {
        /* 拼写建议：只在有拼错的词时出现，取前 5 个 */
        if (p.misspelledWord) {
          (p.dictionarySuggestions || []).slice(0, 5).forEach(s => {
            tpl.push({ label: s, click: () => wc.replaceMisspelling(s) });
          });
          tpl.push({ label: '添加到词典', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
          tpl.push({ type: 'separator' });
        }
        tpl.push({ label: '撤销', role: 'undo', enabled: !!f.canUndo });
        tpl.push({ label: '重做', role: 'redo', enabled: !!f.canRedo });
        tpl.push({ type: 'separator' });
        tpl.push({ label: '剪切', role: 'cut', enabled: !!f.canCut });
        tpl.push({ label: '复制', role: 'copy', enabled: !!f.canCopy });
        tpl.push({ label: '粘贴', role: 'paste', enabled: !!f.canPaste });
        const plain = String(clipboard.readText() || '');
        tpl.push({
          label: '粘贴为纯文本', accelerator: 'CmdOrCtrl+Shift+V', enabled: !!plain,
          click: () => { if (plain) wc.insertText(plain); }
        });
        tpl.push({ type: 'separator' });
        tpl.push({ label: '全选', role: 'selectAll' });
      } else if (p.selectionText && p.selectionText.trim()) {
        tpl.push({ label: '复制', role: 'copy' });
        tpl.push({ label: '全选', role: 'selectAll' });
      } else {
        return;
      }
      if (process.env.DBG_CTX) console.log('CTX editable=' + p.isEditable + ' sel=' + !!p.selectionText + ' items=' + tpl.filter(x => x.label).map(x => x.label).join('/'));
      const win = BrowserWindow.fromWebContents(wc) || BrowserWindow.getFocusedWindow();
      Menu.buildFromTemplate(tpl).popup(win ? { window: win } : {});
    });
    /* Ctrl+Shift+V 真正的纯文本粘贴（弹窗菜单里的快捷键只是展示，不会注册） */
    wc.on('before-input-event', (ev, input) => {
      if (input.type !== 'keyDown') return;
      if (!(input.control || input.meta) || !input.shift) return;
      if (String(input.key).toLowerCase() !== 'v') return;
      const txt = clipboard.readText();
      if (!txt) return;
      if (process.env.DBG_CTX) console.log('CTX plainpaste len=' + txt.length);
      wc.insertText(txt);
      ev.preventDefault();
    });
  });
}

function buildMenu() {
  const send = (ch) => focusSend(ch);
  const tpl = [
    {
      label: '文件',
      submenu: [
        { label: '新建报告', accelerator: 'CmdOrCtrl+N', click: () => send('menu:new') },
        { label: '打开…', accelerator: 'CmdOrCtrl+O', click: () => send('menu:open') },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => send('menu:save') },
        { label: '另存为…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('menu:saveAs') },
        { type: 'separator' },
        { label: '新建窗口', accelerator: 'CmdOrCtrl+Shift+N', click: () => openNewWindow('') },
        { label: '在新窗口打开…', accelerator: 'CmdOrCtrl+Shift+O', click: () => openInNewWindow() },
        { type: 'separator' },
        { label: '导入历史报告…', click: () => send('menu:importReport') },
        { label: '从自动备份恢复…', click: () => send('menu:help') },
        { label: '导出报告…', accelerator: 'CmdOrCtrl+E', click: () => send('menu:report') },
        { type: 'separator' },
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' }, { label: '重做', role: 'redo' }, { type: 'separator' },
        { label: '剪切', role: 'cut' }, { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' }, { label: '全选', role: 'selectAll' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '返回总览', accelerator: 'Alt+Home', click: () => { const t = BrowserWindow.getFocusedWindow(); if (t) t.webContents.executeJavaScript("location.hash='#/'"); } },
        { label: '刷新页面', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { type: 'separator' },
        { label: '实际大小', role: 'resetZoom' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { type: 'separator' },
        { label: '全屏', role: 'togglefullscreen' },
        { label: '开发者工具', accelerator: 'F12', role: 'toggleDevTools' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '使用说明与备份恢复…', click: () => send('menu:help') },
        { type: 'separator' },
        { label: '检查更新…', accelerator: 'CmdOrCtrl+U', click: () => send('menu:update') },
        { type: 'separator' },
        {
          label: '关于本软件',
          click: () => {
            const aboutW = BrowserWindow.getFocusedWindow() || win;
            const aboutStd = manifestOf(aboutW && aboutW.__stdId) || STANDARDS.DEFAULT_STD;
            const stdLine = [aboutStd.title ? '《' + aboutStd.title + '》' : '', aboutStd.shortName || ''].filter(Boolean).join(' ');
            return dialog.showMessageBox(aboutW || undefined, {
              type: 'info',
              title: '关于',
              message: '绿色建筑自评估报告生成系统 v' + appVer(),
              detail: '当前规范：' + (aboutStd.name || aboutStd.shortName || '') + '\n' +
                (stdLine ? stdLine + '\n' : '') + '\n' +
                '数据仅保存在本机（用户数据目录），不会上传。',
              buttons: ['确定']
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

const anyWin = () => BrowserWindow.getFocusedWindow() || win || BrowserWindow.getAllWindows()[0] || null;
const winOf = (e) => {
  if (e && e.sender && !e.sender.isDestroyed()) {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w && !w.isDestroyed()) return w;
  }
  return anyWin();
};

/* 原生保存对话框（替代浏览器下载） */
ipcMain.handle('save-project', async (e, payload) => {
  try {
    const { path: filePath, content, openPaths } = payload || {};
    /* 保存前先按与打开/读取相同的 120MB 上限校验：避免写成功后重新打开被拒 */
    const sizeCheck = PROJECT_SAVE.checkProjectContent(content, MAX_TEXT_FILE);
    if (!sizeCheck.ok) return { ok: false, error: sizeCheck.error };
    let target = filePath;
    let pickedByDialog = false;
    if (!target) {
      const wSave = winOf(e);
      const r = await dialog.showSaveDialog(wSave || undefined, {
        title: '保存报告数据',
        defaultPath: path.join(app.getPath('documents'), STANDARDS.defaultReportFileName(wSave && wSave.__stdId, payload && payload.projectName)),
        filters: [{ name: '绿建自评估数据', extensions: ['gbr'] }]
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      target = r.filePath;
      pickedByDialog = true;
    }
    try { target = assertSafeReportTarget(target); }
    catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (pickedByDialog) grantFileCap(target);
    else if (!PATH_CAP.hasFile(target)) return { ok: false, error: '未授权的保存路径：请通过“保存/另存为”对话框选择' };
    /* 另存为不能绑定到另一个标签或其他窗口已经打开的文件，避免两处互相覆盖 */
    const normOpenPath = p => normPathKey(p);
    const targetKey = normOpenPath(target);
    return await withSaveQueue(targetKey, async function () {
      if (Array.isArray(openPaths) && openPaths.some(p => p && normOpenPath(p) === targetKey)) {
        return {
          ok: false, conflict: true, path: target,
          error: '该文件已在另一个标签打开：' + path.basename(target) + '，请换一个文件名或先关闭那个标签'
        };
      }
      const wid = e.sender.id;
      const held = openFileLocks.get(targetKey);
      if (held && held.wid !== wid) {
        return { ok: false, conflict: true, path: target, error: '该文件已在另一个窗口打开：' + path.basename(target) + '，请先关闭那个窗口中的标签或另存为其他文件名' };
      }
      /* mtime 校验：本窗口打开过该文件时记录了基线；若磁盘文件已被其他程序修改/删除，拒绝直接覆盖 */
      if (held && held.wid === wid && held.mtimeMs != null) {
        let st0 = null;
        try { st0 = await fs.promises.stat(target); } catch (errS) { st0 = null; }
        if (!st0 || !st0.isFile() || st0.mtimeMs !== held.mtimeMs || st0.size !== held.size) {
          return { ok: false, stale: true, path: target, error: '文件已被其他程序或窗口修改，为避免覆盖他人改动已取消保存；请重新载入磁盘版本，或使用“另存为”保存到新文件名' };
        }
      }
      /* 写盘前只为目标路径（及其他尚未占用的标签文件）临时占位，不提前释放当前文档锁；
         只有写盘成功后才切换到新路径并释放旧路径，写盘失败则撤销临时占位、保留原锁与基线。 */
      const stage = stageWindowSaveLocks(wid, openPaths, target);
      if (!stage.ok) return { ok: false, conflict: true, path: target, error: stage.error };
      try {
        /* 覆盖已有 .gbr 前先把旧版本存进本机自动备份；备份失败不阻断正常保存，
           但必须把失败原因返回给界面明确提示，不能只写日志让用户以为备份成功。
           大报告改为异步流式哈希/复制与异步原子写，避免同步读写整份 120MB 文件卡住主进程。 */
        let backupWarning = '';
        try { await STABILITY.createBackupAsync(backupDirPath(), target, { maxBytes: MAX_REPORT_FILE }); }
        catch (errBak) {
          backupWarning = PROJECT_SAVE.backupFailureText(errBak);
          try { logFatal('auto-backup', errBak); } catch (eBak) { }
        }
        await writeFileAtomicAsync(target, content, 'utf8');
        let stAfter = null;
        try { stAfter = await fs.promises.stat(target); } catch (eS) { }
        stage.commit(stAfter);
        return { ok: true, path: target, backupWarning: backupWarning };
      } catch (errSave) {
        stage.rollback();
        throw errSave;
      }
    });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* 标签关闭时释放该窗口对文件的占用锁，其他窗口随后可以打开/保存 */
ipcMain.handle('file:release', async (e, filePath) => {
  try {
    if (!filePath || typeof filePath !== 'string') return { ok: true };
    const key = normPathKey(assertLocalPath(filePath, '文件'));
    const cur = openFileLocks.get(key);
    if (cur && cur.wid === e.sender.id) {
      openFileLocks.delete(key);
      const set = windowFileLocks.get(e.sender.id);
      if (set) set.delete(key);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* 真正采用磁盘正文（重新载入 / 关闭时选“不保存”）后，才把锁基线更新为这次读到的版本。
   带 mtimeMs/size 时校验磁盘仍是同一版本，防止读取后又发生外部修改却把基线刷新到新版本。 */
ipcMain.handle('file:adopt', async (e, payload) => {
  try {
    const p = payload && payload.path;
    if (!p || typeof p !== 'string') return { ok: false, error: '缺少文件路径' };
    const abs = requireFileCap(p, '报告');
    const hasExpected = !!(payload && payload.mtimeMs != null && payload.size != null);
    const expected = hasExpected ? { mtimeMs: payload.mtimeMs, size: payload.size } : null;
    const key = normPathKey(abs);
    return await withSaveQueue(key, async function () {
      const cl = claimOpenFile(e.sender.id, abs, { refresh: true, expected: expected });
      if (!cl.ok) return cl;
      return { ok: true, path: abs };
    });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* ===== .gbr 自动备份：查看最近备份 / 恢复为副本（不直接覆盖当前打开的文件） ===== */
/* 备份列表只 peek 文件头部的 stdId（老备份没有 stdId 默认 50378），不读整份大文件 */
function peekBackupStdId(fp) {
  let fd = null;
  try {
    fd = fs.openSync(fp, 'r');
    const buf = Buffer.alloc(16384);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return STANDARDS.peekStdIdFromText(buf.slice(0, n).toString('utf8'));
  } catch (e) { return DEFAULT_STD_ID; }
  finally { try { if (fd !== null) fs.closeSync(fd); } catch (e2) { } }
}
ipcMain.handle('backup:list', async () => {
  try {
    return await STABILITY.enqueueBackupOp(async function () {
      const dir = backupDirPath();
      try { STABILITY.compactBackups(dir); } catch (e0) { }
      const items = STABILITY.listBackups(dir).map(function (it) {
        let sid = DEFAULT_STD_ID;
        try {
          const fp = STABILITY.backupFilePath(dir, it.id);
          if (fp && fs.existsSync(fp)) sid = peekBackupStdId(fp);
        } catch (e1) { }
        const m = manifestOf(sid);
        return Object.assign({}, it, { stdId: sid, stdName: m ? m.shortName : sid });
      });
      return { ok: true, dir: dir, items: items };
    });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err), items: [] };
  }
});
ipcMain.handle('backup:read', async (e, payload) => {
  try {
    const id = String((payload && payload.id) || '');
    const rd = await STABILITY.enqueueBackupOp(function () {
      return STABILITY.readBackupAsync(backupDirPath(), id, { maxBytes: MAX_REPORT_FILE });
    });
    if (!rd.ok) return { ok: false, error: rd.error || '读取备份失败' };
    return { ok: true, content: rd.content, item: rd.item || {} };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('backup:open-dir', async (e, payload) => {
  try {
    const dir = backupDirPath();
    STABILITY.ensureDir(dir);
    const id = String((payload && payload.id) || '');
    if (id) {
      const fp = await STABILITY.enqueueBackupOp(function () { return STABILITY.backupFilePath(dir, id); });
      if (!fp || !fs.existsSync(fp)) return { ok: false, error: '备份文件已不存在' };
      shell.showItemInFolder(fp);
      return { ok: true, dir: dir, file: fp };
    }
    const err = await shell.openPath(dir);
    if (err) return { ok: false, error: err };
    return { ok: true, dir: dir };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('backup:restore', async (e, payload) => {
  try {
    const id = String((payload && payload.id) || '');
    const rd = await STABILITY.enqueueBackupOp(function () {
      return STABILITY.readBackupAsync(backupDirPath(), id, { maxBytes: MAX_REPORT_FILE });
    });
    if (!rd.ok) return { ok: false, error: rd.error || '读取备份失败' };
    /* 先校验备份内容再让用户选保存位置：坏 JSON、非 .gbr 或未安装规范直接拒绝，避免先把无效内容写盘 */
    const restInfo = STANDARDS.reportInfo(rd.content, APP_DIR);
    if (!restInfo.ok) return { ok: false, error: '备份文件无法恢复：' + (restInfo.error || '内容无效') };
    const restStd = restInfo.stdId;
    const it = rd.item || {};
    const orig = String(it.origPath || '');
    let defaultDir = '';
    try { if (orig && fs.existsSync(path.dirname(orig))) defaultDir = path.dirname(orig); } catch (e0) { }
    if (!defaultDir) { try { defaultDir = app.getPath('documents'); } catch (e1) { defaultDir = ''; } }
    const origBase = (it.origName || '报告.gbr').replace(/\.(gbr|json)$/i, '');
    const dt = new Date();
    const pad = function (n) { return (n < 10 ? '0' : '') + n; };
    const stamp = dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate()) + '-' + pad(dt.getHours()) + pad(dt.getMinutes());
    const r = await dialog.showSaveDialog(winOf(e), {
      title: '恢复备份为副本（不会覆盖原文件，除非你手动选择它）',
      defaultPath: path.join(defaultDir, origBase + '-备份恢复-' + stamp + '.gbr'),
      filters: [{ name: '绿建自评估数据', extensions: ['gbr'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    let target;
    try { target = assertSafeReportTarget(r.filePath); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    grantFileCap(target);
    const key = normPathKey(target);
    return await withSaveQueue(key, async function () {
      const held = openFileLocks.get(key);
      if (held && held.wid !== e.sender.id) return { ok: false, conflict: true, error: '该文件已在另一个窗口打开，请换一个文件名恢复，或先关闭那个窗口' };
      if (Array.isArray(payload && payload.openPaths) && payload.openPaths.some(p => p && normPathKey(p) === key)) {
        return { ok: false, conflict: true, error: '该文件正在软件中打开，请换一个文件名恢复，或先关闭那个标签' };
      }
      try { if (fs.existsSync(target)) await STABILITY.createBackupAsync(backupDirPath(), target, { maxBytes: MAX_REPORT_FILE }); } catch (e2) { }
      await writeFileAtomicAsync(target, rd.content, 'utf8');
      /* 备份按其中 .gbr 的 stdId 路由：跨规范恢复时在对应规范窗口打开（同为副本路径，不覆盖原文件） */
      const wSrc = winOf(e);
      const srcStd = wSrc ? STANDARDS.normalizeId(APP_DIR, wSrc.__stdId) : DEFAULT_STD_ID;
      if (restStd !== srcStd) {
        const rt = await routeOpenReport(target, wSrc, {});
        if (!rt.ok) return { ok: false, error: rt.error || '备份副本已保存，但打开失败' };
        return { ok: true, routed: true, path: target, stdId: restStd };
      }
      let stR = null; try { stR = await fs.promises.stat(target); } catch (eR) { }
      const setR = windowFileLocks.get(e.sender.id) || new Set();
      setR.add(key); windowFileLocks.set(e.sender.id, setR);
      openFileLocks.set(key, { wid: e.sender.id, path: target, mtimeMs: stR ? stR.mtimeMs : null, size: stR ? stR.size : null });
      return { ok: true, path: target, content: rd.content };
    });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('open-project', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: '打开报告数据',
    properties: ['openFile'],
    filters: [{ name: '绿建自评估数据', extensions: ['gbr', 'json'] }]
  });
  if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
  try {
    const abs = assertLocalPath(r.filePaths[0], '报告');
    grantFileCap(abs);
    const w = winOf(e);
    const rt = await routeOpenReport(abs, w, {});
    if (!rt.ok) return { ok: false, error: rt.error || '打开失败' };
    if (rt.routed) return { ok: true, routed: true, stdId: rt.stdId };
    const cl = claimOpenFile(e.sender.id, abs, { stamp: { mtimeMs: rt.mtimeMs, size: rt.size } });
    if (!cl.ok) return cl;
    return { ok: true, path: abs, content: rt.text, mtimeMs: rt.mtimeMs, size: rt.size };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 按路径读一份报告（拖拽 / 新窗口带文件启动） */
ipcMain.handle('file:read', async (e, filePath) => {
  try {
    if (!filePath || typeof filePath !== 'string') return { ok: false, error: '文件不存在或已被移动' };
    let abs;
    try { abs = requireFileCap(filePath, '报告'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (!/\.(gbr|json)$/i.test(abs)) return { ok: false, error: '仅支持读取 .gbr 或 .json 报告文件' };
    if (!fs.existsSync(abs)) return { ok: false, error: '文件不存在或已被移动' };
    const st = fs.statSync(abs);
    if (!st.isFile()) return { ok: false, error: '目标不是有效文件' };
    if (st.size > MAX_TEXT_FILE) return { ok: false, error: '文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' };
    const w = winOf(e);
    const rt = await routeOpenReport(abs, w, {});
    if (!rt.ok) return { ok: false, error: rt.error || '读取失败' };
    if (rt.routed) return { ok: true, routed: true, stdId: rt.stdId };
    const cl = claimOpenFile(e.sender.id, abs, { stamp: { mtimeMs: rt.mtimeMs, size: rt.size } });
    if (!cl.ok) return cl;
    return { ok: true, path: abs, name: path.basename(abs), content: rt.text, mtimeMs: rt.mtimeMs, size: rt.size };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 退出确认：主窗口记界面，其他窗口只存数据（取消不调用此接口） */
ipcMain.handle('app:close', async (e, payload) => {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return { ok: false };
  w.__closing = true;
  try {
    const keep = payload && (payload.save || payload.remember);
    if (keep && w.__persist) writeUiState(payload.state || {}, w);
    else if (payload && payload.forget && w.__persist) {
      /* “不保存”只把当前规范下次停留页重置回总览；窗口大小/位置与其他规范槽位保留 */
      writeUiState({ hash: '#/', scroll: 0, file: '' }, w);
    }
  } catch (err) { }
  setImmediate(() => { if (!w.isDestroyed()) w.destroy(); });
  return { ok: true };
});

/* 渲染层已收到关闭询问并弹出确认框：取消 1.5 秒强关，耐心等用户选择 */
ipcMain.on('app:close-ack', (e) => {
  const w = winOf(e);
  if (w && !w.isDestroyed()) {
    w.__askCloseAcked = true;
    w.__askClosePending = false;
    if (w.__clearCloseWatch) w.__clearCloseWatch();
  }
});

/* 用户点了“取消”：清掉确认标记，下次关闭重新走确认 */
ipcMain.on('app:close-cancel', (e) => {
  const w = winOf(e);
  if (w && !w.isDestroyed()) {
    w.__askCloseAt = 0;
    w.__askCloseAcked = false;
    w.__askClosePending = false;
    if (w.__clearCloseWatch) w.__clearCloseWatch();
  }
});

/* Ctrl+W 在只剩最后一个标签时请求关闭当前窗口：走正常 close 事件与保存询问流程 */
ipcMain.on('win:request-close', (e) => {
  const w = winOf(e);
  if (w && !w.isDestroyed()) w.close();
});

/* 只有持久窗口参与“上次界面”记忆（每个规范各有一份槽位） */
ipcMain.handle('ui-state:get', async (e) => {
  const w = winOf(e);
  if (!w || !w.__persist) return null;
  const st = readUiState() || {};
  const view = stdViewOf(st, w.__stdId);
  return Object.assign({}, st, view, { stdId: w.__stdId });
});
ipcMain.handle('ui-state:set', async (e, patch) => {
  const w = winOf(e);
  if (!w || !w.__persist) return { ok: false };
  const ok = writeUiState(patch || {}, w);
  return { ok: ok, path: uiStatePath() };
});

/* ===== 跨窗口共享偏好：主题 / AI 识别配置（绝不含明文 Key）/ 说明已读 ===== */
ipcMain.handle('prefs:get', async (e) => {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return { ok: false, error: '窗口无效' };
  return { ok: true, prefs: sharedPrefsSnapshot() };
});
ipcMain.handle('prefs:set', async (e, payload) => {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return { ok: false, error: '窗口无效' };
  const res = SHARED_PREFS.apply(sharedSettingsPath(), payload || {});
  if (!res.ok) return res;
  broadcastSharedPrefs(res.patch);
  return { ok: true, prefs: res.prefs };
});

/* ===== 本机自动存档：主窗口写主进程文件，不受 localStorage 5MB 配额限制 =====
   副窗口（独立内存分区）返回 local:true，继续用各自的 localStorage；临时/无记忆窗口同理。
   v2 按标签拆文件保存：每次只重写改动过的标签正文，其余标签只更新很小的 manifest。 */
const AUTOSAVE_MAX = 120 * 1024 * 1024;
const AUTOSAVE_DOC_ID = /^[A-Za-z0-9_-]{1,80}$/;
/* 自动存档按规范隔离：50378 保留 userData/autosave.json 与 autosave-v2 原路径兼容老数据；
   其他规范放 userData/standards/<stdId>/ 下。只有各规范的持久窗口（w.__persist）才读写主进程存档。 */
function autosaveBaseDir(stdId) {
  const sid = STANDARDS.normalizeId(APP_DIR, stdId);
  const base = app.getPath('userData');
  return sid === DEFAULT_STD_ID ? base : path.join(base, 'standards', sid);
}
function autosavePath(stdId) { return path.join(autosaveBaseDir(stdId), 'autosave.json'); }
function autosaveV2Dir(stdId) { return path.join(autosaveBaseDir(stdId), 'autosave-v2'); }
function autosaveV2ManifestPath(stdId) { return path.join(autosaveV2Dir(stdId), 'manifest.json'); }
function autosaveV2DocsDir(stdId) { return path.join(autosaveV2Dir(stdId), 'docs'); }
function autosaveV2DocPath(stdId, id) { return path.join(autosaveV2DocsDir(stdId), String(id) + '.json'); }
function autosaveV2KeepPath(stdId) { return path.join(autosaveV2Dir(stdId), 'keep.json'); }
function readAutosaveKeep(stdId) {
  try {
    const j = JSON.parse(fs.readFileSync(autosaveV2KeepPath(stdId), 'utf8'));
    const arr = Array.isArray(j) ? j : (j && Array.isArray(j.items) ? j.items : []);
    const out = [], seen = new Set();
    arr.forEach(function (x) {
      const id = String((x && x.id) || '');
      if (!AUTOSAVE_DOC_ID.test(id) || seen.has(id)) return;
      seen.add(id);
      out.push({ id: id, reason: String((x && x.reason) || '').slice(0, 200), at: Number(x && x.at) || 0 });
    });
    return out;
  } catch (e) { return []; }
}
function writeAutosaveKeep(stdId, items) {
  const clean = [], seen = new Set();
  (items || []).forEach(function (x) {
    const id = String((x && x.id) || '');
    if (!AUTOSAVE_DOC_ID.test(id) || seen.has(id)) return;
    seen.add(id);
    clean.push({ id: id, reason: String((x && x.reason) || '').slice(0, 200), at: Number(x && x.at) || Date.now() });
  });
  if (!clean.length) {
    try { if (fs.existsSync(autosaveV2KeepPath(stdId))) fs.unlinkSync(autosaveV2KeepPath(stdId)); } catch (e0) { }
    return;
  }
  fs.mkdirSync(autosaveV2Dir(stdId), { recursive: true });
  writeFileAtomic(autosaveV2KeepPath(stdId), JSON.stringify({ v: 1, items: clean }), 'utf8');
}
/* 读取失败/解析失败的标签正文加入保护清单：下次自动保存清理旧正文时必须跳过，并继续尝试恢复 */
function autosaveKeepAdd(stdId, ids, reason) {
  const items = readAutosaveKeep(stdId);
  const seen = new Set(items.map(function (x) { return x.id; }));
  let changed = false;
  (ids || []).forEach(function (raw) {
    const id = String(raw || '');
    if (!AUTOSAVE_DOC_ID.test(id) || seen.has(id)) return;
    seen.add(id);
    items.push({ id: id, reason: String(reason || '自动存档恢复失败').slice(0, 200), at: Date.now() });
    changed = true;
  });
  if (changed) { try { writeAutosaveKeep(stdId, items); } catch (e) { } }
}
function readAutosaveV2ManifestState(stdId) {
  const p = autosaveV2ManifestPath(stdId);
  let text = '';
  try {
    if (!fs.existsSync(p)) return { exists: false, manifest: null, error: '' };
    text = fs.readFileSync(p, 'utf8');
  } catch (e) {
    return { exists: true, manifest: null, error: String((e && e.message) || e) };
  }
  try {
    const j = JSON.parse(text);
    if (!j || j.v !== 2 || !Array.isArray(j.order) || !j.meta || typeof j.meta !== 'object') {
      return { exists: true, manifest: null, error: '清单字段不完整' };
    }
    return { exists: true, manifest: j, error: '' };
  } catch (e2) {
    return { exists: true, manifest: null, error: '清单不是有效 JSON' };
  }
}
function readAutosaveV2(stdId) {
  const st = readAutosaveV2ManifestState(stdId);
  const keepItems = readAutosaveKeep(stdId);
  const docsDir = autosaveV2DocsDir(stdId);
  const scannedIds = [];
  try {
    if (fs.existsSync(docsDir)) {
      fs.readdirSync(docsDir).forEach(function (n) {
        const mm = /^([A-Za-z0-9_-]{1,80})\.json$/.exec(n);
        if (mm) scannedIds.push(mm[1]);
      });
      scannedIds.sort();
    }
  } catch (eScan) { }
  if (!st.exists && !keepItems.length && !scannedIds.length) return null;
  try {
    const m = st.manifest;
    const ids = [], seen = new Set();
    function addId(id) {
      const s = String(id || '');
      if (!AUTOSAVE_DOC_ID.test(s) || seen.has(s)) return;
      seen.add(s);
      ids.push(s);
    }
    if (m) (m.order || []).forEach(addId);
    else scannedIds.forEach(addId);
    keepItems.forEach(function (x) { addId(x.id); });
    const docs = [], failed = [];
    let total = 0;
    for (let ii = 0; ii < ids.length; ii++) {
      const id = ids[ii];
      const p = autosaveV2DocPath(stdId, id);
      let sz = 0;
      try {
        const fst = fs.statSync(p);
        if (!fst.isFile()) { failed.push({ id: id, reason: '正文文件不存在' }); continue; }
        sz = fst.size;
      } catch (eStat) { failed.push({ id: id, reason: '正文文件不存在或无法读取' }); continue; }
      total += sz;
      if (total > AUTOSAVE_MAX) {
        return { ok: false, format: 2, error: '自动存档超过 120MB 上限，已跳过读取并暂停自动保存以保护原存档' };
      }
      let body = '';
      try { body = fs.readFileSync(p, 'utf8'); }
      catch (eRead) {
        const rsn = '读取失败：' + String((eRead && eRead.message) || eRead);
        failed.push({ id: id, reason: rsn });
        autosaveKeepAdd(stdId, [id], rsn);
        continue;
      }
      /* 清单能解析但单个标签元信息残缺（条目丢失/非对象/缺布尔 dirty）时不能当成“已保存”，
         否则恢复稿会静默变成 clean，关闭标签或窗口时不再提示保存。 */
      const rawMi = (m && m.meta && m.meta[id]) ? m.meta[id] : null;
      const mi = (rawMi && typeof rawMi === 'object' && !Array.isArray(rawMi)) ? rawMi : { dirty: true };
      docs.push({
        id: id, body: body,
        sig: typeof mi.sig === 'string' ? mi.sig : '',
        hash: (typeof mi.hash === 'string' && /^#\//.test(mi.hash)) ? mi.hash : '#/',
        scroll: (typeof mi.scroll === 'number' && isFinite(mi.scroll)) ? Math.max(0, Math.round(mi.scroll)) : 0,
        file: typeof mi.file === 'string' ? mi.file : '',
        dirty: typeof mi.dirty === 'boolean' ? mi.dirty : true
      });
    }
    const recovery = [];
    if (!m) recovery.push(st.exists ? ('自动存档清单损坏（' + (st.error || '无法解析') + '），已尝试从标签正文文件恢复') : '自动存档清单缺失，已尝试从标签正文文件恢复');
    if (failed.length) recovery.push('有 ' + failed.length + ' 个自动存档标签未能读取，原文件已保留');
    if (!docs.length && !failed.length && !m) recovery.push('未找到可恢复的自动存档标签');
    let active = 0;
    if (m) {
      if (m.activeId) {
        const ai = docs.findIndex(function (d) { return d.id === m.activeId; });
        if (ai >= 0) active = ai;
      } else {
        active = Math.max(0, Math.min(Math.max(0, docs.length - 1), parseInt(m.active, 10) || 0));
      }
    }
    return { ok: true, format: 2, active: active, docs: docs, failed: failed, recoveryError: recovery.join('；') };
  } catch (eOuter) {
    return { ok: false, format: 2, error: '读取自动存档失败：' + String((eOuter && eOuter.message) || eOuter) };
  }
}
ipcMain.handle('autosave:get', async (e) => {
  const w = winOf(e);
  if (!w || !w.__persist) return { ok: false, local: true };
  const sid = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  const v2 = readAutosaveV2(sid);
  if (v2) {
    if (v2.ok === false) return v2;
    /* 上次会话打开的 .gbr 路径由主进程自动存档带出，启动恢复后允许继续保存回原文件 */
    (v2.docs || []).forEach(function (d) { if (d && d.file) grantFileCap(d.file); });
    if (Array.isArray(v2.failed) && v2.failed.length) {
      if (!w.__autosaveProtected) w.__autosaveProtected = new Set();
      v2.failed.forEach(function (x) { if (x && AUTOSAVE_DOC_ID.test(String(x.id || ''))) w.__autosaveProtected.add(String(x.id)); });
    }
    return v2;
  }
  try {
    const f = autosavePath(sid);
    if (!fs.existsSync(f)) return { ok: true, format: 1, content: '' };
    if (fs.statSync(f).size > AUTOSAVE_MAX) return { ok: false, error: '自动存档超过 120MB 上限，已跳过读取' };
    return { ok: true, format: 1, content: fs.readFileSync(f, 'utf8') };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
/* 渲染层解析 v2 标签正文失败时上报标签编号：主进程把对应正文文件加入保护清单，避免下次自动保存清理时被删除 */
ipcMain.handle('autosave:protect', async (e, ids) => {
  const w = winOf(e);
  if (!w || !w.__persist) return { ok: false, local: true };
  const sid = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  const list = Array.isArray(ids) ? ids : [];
  const kept = [];
  if (!w.__autosaveProtected) w.__autosaveProtected = new Set();
  list.forEach(function (raw) {
    const id = String(raw || '');
    if (!AUTOSAVE_DOC_ID.test(id)) return;
    try {
      const fst = fs.statSync(autosaveV2DocPath(sid, id));
      if (!fst.isFile()) return;
      w.__autosaveProtected.add(id);
      kept.push(id);
    } catch (e0) { }
  });
  if (kept.length) autosaveKeepAdd(sid, kept, '标签内容解析失败');
  return { ok: true, kept: kept };
});
/* 数据异常时的自救：只清当前窗口所属规范的主进程自动存档（v2 目录 + 旧版整份文件），
   不碰其他规范的存档，也不碰用户的 .gbr 和备份。必须校验持久窗口，副窗口不能清主存档。 */
/* 自动存档事务辅助：v1/v2 切换和增量写入失败时回滚，清理失败不再静默当作成功。
   tx 备份放在同级临时路径，不进入 docs 或 manifest 的识别范围。 */
function autosaveTxId() {
  return process.pid + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
}
function autosaveSetBegin(sid) {
  const base = autosaveBaseDir(sid);
  fs.mkdirSync(base, { recursive: true });
  const tx = { id: autosaveTxId(), v1: autosavePath(sid), v1Existed: false, v1Backup: '', oldV2: '' };
  if (fs.existsSync(tx.v1)) {
    tx.v1Existed = true;
    tx.v1Backup = tx.v1 + '.tx-' + tx.id + '.bak';
    fs.copyFileSync(tx.v1, tx.v1Backup);
  }
  return tx;
}
function autosaveSetRollback(sid, tx) {
  if (!tx) return;
  try {
    if (tx.v1Existed && tx.v1Backup && fs.existsSync(tx.v1Backup)) fs.copyFileSync(tx.v1Backup, tx.v1);
    else if (!tx.v1Existed && fs.existsSync(tx.v1)) fs.unlinkSync(tx.v1);
  } catch (e) { }
  if (tx.oldV2 && fs.existsSync(tx.oldV2) && !fs.existsSync(autosaveV2Dir(sid))) {
    try { fs.renameSync(tx.oldV2, autosaveV2Dir(sid)); } catch (e) { }
  }
  try { if (tx.v1Backup && fs.existsSync(tx.v1Backup)) fs.unlinkSync(tx.v1Backup); } catch (e) { }
}
function autosaveSetMoveV2Aside(sid, tx) {
  const v2 = autosaveV2Dir(sid);
  if (!fs.existsSync(v2)) return '';
  const old = v2 + '.old-' + tx.id;
  fs.renameSync(v2, old);
  tx.oldV2 = old;
  return old;
}
function autosaveSetCleanup(sid, tx, movedV2) {
  const errs = [];
  if (movedV2) {
    try { fs.rmSync(movedV2, { recursive: true, force: true }); }
    catch (e) { errs.push('删除旧版 v2 自动存档失败：' + String((e && e.message) || e)); }
  }
  try { if (tx && tx.v1Backup && fs.existsSync(tx.v1Backup)) fs.unlinkSync(tx.v1Backup); }
  catch (e) { errs.push('清理旧自动存档备份失败：' + String((e && e.message) || e)); }
  if (errs.length) return { ok: false, committed: true, error: '自动存档已写入，但清理旧文件失败：' + errs.join('；') };
  return { ok: true };
}
ipcMain.handle('autosave:clear', async (e) => {
  const w = winOf(e);
  if (!w || !w.__persist) return { ok: false, error: '仅持久窗口可以清理本机自动存档' };
  const sid = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  if (w.__autosaveProtected) w.__autosaveProtected.clear();
  const errs = [];
  try { fs.rmSync(autosaveV2Dir(sid), { recursive: true, force: true }); }
  catch (e1) { errs.push('清理 v2 自动存档失败：' + String((e1 && e1.message) || e1)); }
  try { if (fs.existsSync(autosavePath(sid))) fs.rmSync(autosavePath(sid), { force: true }); }
  catch (e2) { errs.push('清理旧版自动存档失败：' + String((e2 && e2.message) || e2)); }
  if (errs.length) return { ok: false, error: errs.join('；') };
  return { ok: true };
});
/* 增量保存：changed 里只带改过的标签正文，manifest 只记录小元数据 */
ipcMain.handle('autosave:patch', async (e, patch) => {
  const w = winOf(e);
  const ctxErr = AUTOSAVE_GUARD.autosaveContextError(w, patch);
  if (ctxErr) return { ok: false, stale: true, error: ctxErr };
  if (!w || !w.__persist) return { ok: false, local: true };
  const sid = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  try {
    if (!patch || typeof patch !== 'object') return { ok: false, error: '自动存档数据无效' };
    const order = (Array.isArray(patch.order) ? patch.order : []).map(function (x) { return String(x || ''); });
    if (!order.length) return { ok: false, error: '自动存档没有报告' };
    const seen = new Set();
    for (const id of order) {
      if (!AUTOSAVE_DOC_ID.test(id) || seen.has(id)) return { ok: false, error: '自动存档标签编号无效' };
      seen.add(id);
    }
    const oldState = readAutosaveV2ManifestState(sid);
    const old = oldState.manifest || { v: 2, active: 0, order: [], meta: {} };
    const keepNow = new Set();
    readAutosaveKeep(sid).forEach(function (x) { keepNow.add(x.id); });
    if (w.__autosaveProtected) w.__autosaveProtected.forEach(function (id) { keepNow.add(id); });
    if (!oldState.manifest) {
      /* 旧清单缺失/损坏时，先把目录里已有的正文都视为受保护，清理阶段绝不能顺手删掉 */
      const orphanIds = [];
      try {
        const d0 = autosaveV2DocsDir(sid);
        if (fs.existsSync(d0)) {
          fs.readdirSync(d0).forEach(function (n) {
            const mm = /^([A-Za-z0-9_-]{1,80})\.json$/.exec(n);
            if (mm && !seen.has(mm[1])) { keepNow.add(mm[1]); orphanIds.push(mm[1]); }
          });
        }
      } catch (eKeepOld) { }
      if (orphanIds.length) autosaveKeepAdd(sid, orphanIds, '旧自动存档清单缺失或损坏时保留');
    }
    const changed = new Map();
    if (Array.isArray(patch.changed)) {
      patch.changed.forEach(function (x) {
        const id = String((x && x.id) || '');
        if (!seen.has(id) || typeof (x && x.body) !== 'string') return;
        changed.set(id, x.body);
      });
    }
    const metaIn = (patch.meta && typeof patch.meta === 'object') ? patch.meta : {};
    const meta = {};
    let total = 0;
    for (const id of order) {
      const mi = (metaIn[id] && typeof metaIn[id] === 'object') ? metaIn[id] : {};
      const oldMi = (old.meta && old.meta[id]) || {};
      let size = 0;
      if (changed.has(id)) size = Buffer.byteLength(changed.get(id), 'utf8');
      else {
        const fp = autosaveV2DocPath(sid, id);
        if (!fs.existsSync(fp)) return { ok: false, error: '自动存档标签数据缺失' };
        size = fs.statSync(fp).size;
      }
      total += size;
      let fileOut = typeof mi.file === 'string' ? mi.file : (typeof oldMi.file === 'string' ? oldMi.file : '');
      /* 只持久化主进程已授权的文件路径，避免渲染层借自动存档注入任意路径后在新会话获得能力 */
      if (fileOut && !PATH_CAP.hasFile(fileOut) && !(oldMi.file && normPathKey(fileOut) === normPathKey(oldMi.file))) fileOut = '';
      meta[id] = {
        sig: typeof mi.sig === 'string' ? mi.sig : (oldMi.sig || ''),
        hash: (typeof mi.hash === 'string' && /^#\//.test(mi.hash)) ? mi.hash : (oldMi.hash || '#/'),
        scroll: (typeof mi.scroll === 'number' && isFinite(mi.scroll)) ? Math.max(0, Math.round(mi.scroll)) : (oldMi.scroll || 0),
        file: fileOut,
        dirty: typeof mi.dirty === 'boolean' ? mi.dirty : !!oldMi.dirty,
        size: size,
        updatedAt: Date.now()
      };
    }
    if (total > AUTOSAVE_MAX) return { ok: false, error: '自动存档超过 120MB 上限' };
    const dir = autosaveV2DocsDir(sid);
    fs.mkdirSync(dir, { recursive: true });
    const txid = autosaveTxId();
    const txDir = path.join(autosaveV2Dir(sid), '.tx-' + txid);
    const targets = [];
    changed.forEach(function (body, id) { targets.push(autosaveV2DocPath(sid, id)); });
    targets.push(autosaveV2ManifestPath(sid));
    const backups = [];
    try {
      fs.mkdirSync(txDir, { recursive: true });
      for (let i = 0; i < targets.length; i++) {
        const tgt = targets[i];
        if (fs.existsSync(tgt)) {
          const bfp = path.join(txDir, 'b' + i);
          fs.copyFileSync(tgt, bfp);
          backups.push({ target: tgt, backup: bfp });
        } else {
          backups.push({ target: tgt, backup: '' });
        }
      }
    } catch (preErr) {
      try { fs.rmSync(txDir, { recursive: true, force: true }); } catch (_) { }
      return { ok: false, error: '自动存档事务准备失败：' + String((preErr && preErr.message) || preErr) };
    }
    try {
      changed.forEach(function (body, id) {
        writeFileAtomic(autosaveV2DocPath(sid, id), body, 'utf8');
      });
      const active = Math.max(0, Math.min(order.length - 1, parseInt(patch.active, 10) || 0));
      const manifest = { v: 2, active: active, activeId: order[active], order: order, meta: meta, savedAt: new Date().toISOString() };
      writeFileAtomic(autosaveV2ManifestPath(sid), JSON.stringify(manifest), 'utf8');
    } catch (writeErr) {
      /* 正文或 manifest 任一写入失败：把已改写的正文和旧 manifest 一起回滚到事务前状态 */
      const rollErrs = [];
      backups.forEach(function (b) {
        try {
          if (b.backup) fs.copyFileSync(b.backup, b.target);
          else if (fs.existsSync(b.target)) fs.unlinkSync(b.target);
        } catch (e1) { rollErrs.push(String((e1 && e1.message) || e1)); }
      });
      try { fs.rmSync(txDir, { recursive: true, force: true }); } catch (_) { }
      return {
        ok: false,
        error: '自动存档写入失败：' + String((writeErr && writeErr.message) || writeErr) +
          (rollErrs.length ? '；回滚失败：' + rollErrs.join('；') : '')
      };
    }
    const cleanErrs = [];
    /* 删掉已经不在标签列表里的旧正文文件；读取/解析失败的标签受保护，不能因恢复时没加载到就被删掉 */
    try {
      fs.readdirSync(dir).forEach(function (n) {
        const m = /^([A-Za-z0-9_-]+)\.json$/.exec(n);
        if (m && !seen.has(m[1]) && !keepNow.has(m[1])) {
          try { fs.unlinkSync(path.join(dir, n)); }
          catch (e1) { cleanErrs.push('删除旧正文 ' + n + ' 失败：' + String((e1 && e1.message) || e1)); }
        }
      });
    } catch (e2) { cleanErrs.push('读取自动存档目录失败：' + String((e2 && e2.message) || e2)); }
    /* 恢复成功并进入本次标签列表的旧保护项解除保护；仍失败的继续留在保护清单里 */
    try {
      const keepAll = readAutosaveKeep(sid);
      const remain = keepAll.filter(function (x) { return !seen.has(x.id); });
      if (remain.length !== keepAll.length) writeAutosaveKeep(sid, remain);
      if (w.__autosaveProtected) seen.forEach(function (id) { w.__autosaveProtected.delete(id); });
    } catch (eKeep) { cleanErrs.push('更新自动存档保护清单失败：' + String((eKeep && eKeep.message) || eKeep)); }
    /* v2 成功后清掉旧版整份存档，避免下次误读旧数据 */
    try { if (fs.existsSync(autosavePath(sid))) fs.unlinkSync(autosavePath(sid)); }
    catch (e3) { cleanErrs.push('删除旧版自动存档失败：' + String((e3 && e3.message) || e3)); }
    try { fs.rmSync(txDir, { recursive: true, force: true }); }
    catch (e4) { cleanErrs.push('清理事务备份失败：' + String((e4 && e4.message) || e4)); }
    if (cleanErrs.length) return { ok: false, committed: true, error: '自动存档已保存，但清理旧文件失败：' + cleanErrs.join('；') };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('autosave:set', async (e, payload) => {
  const w = winOf(e);
  const env = (payload && typeof payload === 'object' && !Array.isArray(payload)) ? payload : null;
  const ctxErr = AUTOSAVE_GUARD.autosaveContextError(w, env);
  if (ctxErr) return { ok: false, stale: true, error: ctxErr };
  if (!w || !w.__persist) return { ok: false, local: true };
  const sid = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  const s = String(env && typeof env.content === 'string' ? env.content : '');
  if (Buffer.byteLength(s, 'utf8') > AUTOSAVE_MAX) return { ok: false, error: '自动存档超过 120MB 上限' };
  let tx = null;
  try {
    tx = autosaveSetBegin(sid);
    writeFileAtomic(autosavePath(sid), s, 'utf8');
    /* 旧版整份存档写成功后清掉残留的 v2 目录：先整目录改名移出活动路径，再清删除；
       否则 autosave:get 优先读 v2，会让旧 v2 覆盖新的 v1。清理失败回滚 v1 并报错。 */
    const movedV2 = autosaveSetMoveV2Aside(sid, tx);
    fs.rmSync(autosaveV2Dir(sid), { recursive: true, force: true });
    return autosaveSetCleanup(sid, tx, movedV2);
  } catch (err) {
    autosaveSetRollback(sid, tx);
    return { ok: false, error: String((err && err.message) || err) };
  }
});
/* ===== 多窗口：清单 / 切换 / 新窗口打开 / 规范切换 ===== */
ipcMain.handle('win:query', async (e) => {
  const w = winOf(e);
  return { self: w ? w.__wid : 0, list: winList() };
});
ipcMain.on('win:label', (e, p) => {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return;
  const label = (p && p.label) ? String(p.label).slice(0, 40) : '未命名报告';
  const file = (p && p.file) ? String(p.file) : '';
  const blank = p && typeof p.blank === 'boolean' ? p.blank : w.__blank;
  if (w.__label === label && w.__file === file && w.__blank === blank) return;
  w.__label = label;
  w.__file = file;
  w.__blank = !!blank;
  broadcastWins();
});
ipcMain.handle('win:focus', async (e, id) => {
  const t = winById(id);
  if (!t) return { ok: false };
  return { ok: focusWindow(t) };
});
/* 冷启动同步上下文：preload 在页面脚本执行前调用；此时页面 URL 可能还没落到 index.html，
   不走 isTrustedIpcSender 的 URL 精确校验，只认「已登记的 BrowserWindow 主 webContents」。 */
rawIpcMain.on('win:context', (e) => {
  try {
    const w = BrowserWindow.fromWebContents(e.sender);
    e.returnValue = (w && !w.isDestroyed() && wins.has(w)) ? windowContext(w) : fallbackContext();
  } catch (err) {
    e.returnValue = fallbackContext();
  }
});

function standardListForWindow(w) {
  const cur = w && w.__stdId ? STANDARDS.normalizeId(APP_DIR, w.__stdId) : DEFAULT_STD_ID;
  return STANDARDS.list(APP_DIR).map(function (m) {
    return Object.assign({}, m, {
      open: !!findStdWindow(m.id, false),
      persistOpen: hasPersistWindow(m.id),
      current: m.id === cur
    });
  });
}
ipcMain.handle('standard:list', async (e) => {
  const w = winOf(e);
  const cur = w ? STANDARDS.normalizeId(APP_DIR, w.__stdId) : DEFAULT_STD_ID;
  return { ok: true, current: cur, standards: standardListForWindow(w) };
});

/* 左上角规范 ▾：在当前窗口直接切换规范，不新建/关闭/聚焦其他窗口。 */
function switchStandardForWindow(e, payload) {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return { ok: false, error: '窗口无效' };
  const p = payload || {};
  const target = STANDARDS.get(APP_DIR, p.stdId);
  if (!target) return { ok: false, error: '没有安装这个规范包' };
  const curStd = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  if (target.id === curStd) return { ok: true, same: true };
  const sw = reuseWindowForStd(w, target.id);
  if (!sw) return { ok: false, error: '切换规范失败' };
  if (sw !== w) return { ok: true, reloaded: false, sameWindow: false, newWindow: true, targetStdId: target.id };
  return { ok: true, reloaded: true, sameWindow: true, targetStdId: target.id };
}
/* 新建 ▾：同规范在当前窗口新建空白标签；其他规范新开独立窗口，当前窗口保持不动。 */
function newStandardWindow(e, payload) {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return { ok: false, error: '窗口无效' };
  const p = payload || {};
  const target = STANDARDS.get(APP_DIR, p.stdId);
  if (!target) return { ok: false, error: '没有安装这个规范包' };
  const curStd = STANDARDS.normalizeId(APP_DIR, w.__stdId);
  if (target.id === curStd) {
    sendNewTabToWindow(w);
    return { ok: true, same: true, newTab: true };
  }
  const nw = createWindow({ stdId: target.id, persist: !hasPersistWindow(target.id), bounds: cloneBounds(w, true), newTab: true });
  if (!nw) return { ok: false, error: '新建规范窗口失败' };
  return { ok: true, created: true, newWindow: true, sameWindow: false, targetStdId: target.id };
}
ipcMain.handle('standard:switch', async (e, payload) => {
  try { return switchStandardForWindow(e, payload); }
  catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});
ipcMain.handle('standard:new', async (e, payload) => {
  try { return newStandardWindow(e, payload); }
  catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});
/* 模板管理：三类报告各自维护内置 + 自定义 .docx 模板，当前启用模板决定导出走内置引擎还是通用引擎 */
function templateAiReady(rawCfg) {
  const raw = (rawCfg && typeof rawCfg === 'object') ? rawCfg : {};
  const c = cleanAiCfg(raw);
  if (String(raw.engine || 'local') === 'local') return { ready: false, cfg: c, reason: '未启用智能识别模型' };
  if (!c.base || !c.model) return { ready: false, cfg: c, reason: '未配置模型地址或名称' };
  return { ready: true, cfg: c, reason: '' };
}
async function runTemplateAiMap(userData, kind, id, rawCfg, forceSkipReason) {
  const meta = TEMPLATE_STORE.getTemplateMeta(userData, kind, id);
  const tplPath = TEMPLATE_STORE.buildTemplatePath(userData, kind, id);
  if (!meta || !tplPath) throw new Error('模板不存在或已被删除');
  if (forceSkipReason) {
    const info = { status: 'skipped', reason: forceSkipReason, updatedAt: Date.now() };
    let metaOut = null;
    if (!meta.ai || !meta.ai.status) {
      metaOut = TEMPLATE_STORE.updateTemplateAi(userData, kind, id, info);
    }
    return { ok: false, skipped: true, ai: info, map: null, meta: metaOut };
  }
  const rd = templateAiReady(rawCfg);
  if (!rd.ready) {
    const info = { status: 'skipped', reason: rd.reason, updatedAt: Date.now() };
    let metaOut = null;
    if (!meta.ai || !meta.ai.status) {
      metaOut = TEMPLATE_STORE.updateTemplateAi(userData, kind, id, info);
    }
    return { ok: false, skipped: true, ai: info, map: null, meta: metaOut };
  }
  const model = rd.cfg.model;
  try {
    const buf = fs.readFileSync(tplPath);
    const outline = await TEMPLATE_ENGINE.outlineForAI(buf);
    const messages = TEMPLATE_ENGINE.aiMapMessages(kind, outline, meta.analysis || {});
    const out = await aiChat(Object.assign({}, rd.cfg, {
      jsonMode: true,
      maxTokens: Math.max(parseInt(rd.cfg.maxTokens, 10) || 0, 4096)
    }), messages, 120000);
    const rawMap = TEMPLATE_ENGINE.parseAiMapResponse(out);
    const map = await TEMPLATE_ENGINE.validateAiMap(buf, rawMap);
    const info = {
      status: 'ok', model: model,
      fields: map.fields.length, tables: map.clauseTables.length,
      updatedAt: Date.now()
    };
    const saved = TEMPLATE_STORE.updateTemplateAi(userData, kind, id, info, map);
    return { ok: true, ai: info, map: map, meta: saved };
  } catch (err) {
    const info = {
      status: 'error', model: model,
      error: String((err && err.message) || err || '模型补漏失败').slice(0, 300),
      updatedAt: Date.now()
    };
    let metaOut = null;
    try { metaOut = TEMPLATE_STORE.updateTemplateAi(userData, kind, id, info); } catch (e2) { }
    return { ok: false, ai: info, map: null, meta: metaOut };
  }
}
ipcMain.handle('tpl:list', async (e) => {
  try {
    const w = winOf(e);
    const deny = templateStdDenied(w); if (deny) return deny;
    return TEMPLATE_STORE.listAll(stdDataRoot(w.__stdId));
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('tpl:upload', async (e, { kind, cfg, aiChoice } = {}) => {
  try {
    const w = winOf(e);
    const deny = templateStdDenied(w); if (deny) return deny;
    const def = TEMPLATE_STORE.KIND_DEFS[kind];
    if (!def) return { ok: false, error: '未知的模板类型' };
    const r = await dialog.showOpenDialog(w, {
      title: '上传' + def.label + '模板',
      defaultPath: app.getPath('documents'),
      properties: ['openFile'],
      filters: [{ name: 'Word 模板', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
    const userData = stdDataRoot(w.__stdId);
    const res = await TEMPLATE_STORE.addTemplate(userData, kind, r.filePaths[0], '');
    if (res && res.ok && res.template) {
      /* 只有用户明确选择“调用模型补漏”才联网；其余情况只走本地规则 */
      const aiRes = (aiChoice === 'model')
        ? await runTemplateAiMap(userData, kind, res.template.id, cfg)
        : await runTemplateAiMap(userData, kind, res.template.id, null,
          templateAiReady(cfg).ready ? '本次选择仅用本地规则' : templateAiReady(cfg).reason);
      res.ai = aiRes.ai;
      if (aiRes.meta && aiRes.meta.template) res.template = aiRes.meta.template;
      res.templateList = TEMPLATE_STORE.listTemplates(userData, kind);
    }
    return res;
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
ipcMain.handle('tpl:remap', async (e, { kind, id, cfg, aiChoice } = {}) => {
  try {
    const w = winOf(e);
    const deny = templateStdDenied(w); if (deny) return deny;
    if (aiChoice !== 'model') return { ok: false, error: '未确认调用模型补漏' };
    const userData = stdDataRoot(w.__stdId);
    const res = await runTemplateAiMap(userData, kind, id, cfg);
    const out = { ok: !!res.ok, ai: res.ai };
    if (res.ok) out.templateList = TEMPLATE_STORE.listTemplates(userData, kind);
    else if (res.skipped) out.error = '未启用智能识别模型：请先在「智能识别」里选择模型并填写接口地址和模型名称';
    else out.error = (res.ai && res.ai.error) || '模型补漏失败';
    return out;
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
ipcMain.handle('tpl:set-active', async (e, { kind, id } = {}) => {
  try {
    const w = winOf(e);
    const deny = templateStdDenied(w); if (deny) return deny;
    const userData = stdDataRoot(w.__stdId);
    const res = TEMPLATE_STORE.setActive(userData, kind, id);
    res.templateList = TEMPLATE_STORE.listTemplates(userData, kind);
    return res;
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
ipcMain.handle('tpl:remove', async (e, { kind, id } = {}) => {
  try {
    const w = winOf(e);
    const deny = templateStdDenied(w); if (deny) return deny;
    const userData = stdDataRoot(w.__stdId);
    const res = TEMPLATE_STORE.removeTemplate(userData, kind, id);
    res.templateList = TEMPLATE_STORE.listTemplates(userData, kind);
    return res;
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
/* Word 报告填充放到 worker_threads：docx 模板解包、19MB XML 反复扫描和重新压缩都不再阻塞主进程界面。
   fn 为引擎导出的函数名，modFile 相对 desktop/ 目录，args 为可结构化克隆的参数数组。 */
function runDocxWorker(fn, modFile, args) {
  return new Promise(function (resolve, reject) {
    const { Worker } = require('worker_threads');
    const worker = new Worker(path.join(__dirname, 'docx-worker.js'), {
      workerData: { fn: fn, mod: path.join(__dirname, modFile), args: args || [] }
    });
    let done = false, timer = null;
    function finish(err, val) {
      if (done) return;
      done = true;
      if (timer) { clearTimeout(timer); timer = null; }
      try { Promise.resolve(worker.terminate()).catch(function () { }); } catch (e) { }
      if (err) reject(err); else resolve(val);
    }
    timer = setTimeout(function () { finish(new Error('导出耗时过长，已中止')); }, 180000);
    worker.on('message', function (m) {
      if (m && m.ok) finish(null, m.result);
      else finish(new Error(String((m && m.error) || '导出失败')));
    });
    worker.on('error', function (e) { finish(e instanceof Error ? e : new Error(String(e))); });
    worker.on('exit', function (code) { if (!done) finish(new Error('导出工作线程异常退出（' + code + '）')); });
  });
}

/* ===== 导出占用处理与暂存写入 =====
   生成前先检查目标是否被 Word/WPS 占用；生成统一落到系统临时目录，只生成一次。
   写最终文件前若又遇占用，可重试或自动改名另存，不用重新生成整份报告。 */
async function askOccupiedChoice(e, outPath, info, batch) {
  const btnRename = '自动另存为（2）';
  const detailHead = (info && info.reason) ? String(info.reason) + '\n\n' : '';
  const tail = batch
    ? '取消将跳过这份报告，其余报告继续导出。'
    : '取消后不会写出这份报告。';
  const res = await dialog.showMessageBox(winOf(e), {
    type: 'warning',
    title: '导出文件被占用',
    message: '「' + path.basename(outPath) + '」正被其他程序打开或占用，无法写入。',
    detail: detailHead + '请关闭 Word / WPS 等正在打开该文件的程序后重试，也可以自动另存为不冲突的新文件名（如「报告（2）.docx」）。\n\n' + tail,
    buttons: ['重试', btnRename, '取消'],
    defaultId: 0,
    cancelId: 2,
    noLink: true
  });
  if (res.response === 0) return 'retry';
  if (res.response === 1) return 'rename';
  return 'cancel';
}

/* 批量导出在用户已选好文件夹后排队执行：如果等待期间同目录出现了用户没在界面上看到的新同名文件，
   不能按旧的 overwrite 直接覆盖，改为自动另存为新名称（并避开本批已占用的名字）。 */
async function preflightExportTarget(e, target, batch, used) {
  let out = path.resolve(String(target || ''));
  if (!target) return { ok: false, error: '导出路径无效' };
  for (let guard = 0; guard < 50; guard++) {
    const lock = EXPORT_LOCK.detectDocxLock(out);
    if (!lock.locked) return { ok: true, target: out };
    const choice = await askOccupiedChoice(e, out, lock, !!batch);
    if (choice === 'cancel') return { ok: false, canceled: true };
    if (choice === 'rename') { out = EXPORT_LOCK.safeUniqueTarget(out, used); continue; }
  }
  return { ok: false, error: '多次重试仍未成功写入文件，请关闭占用程序后再试' };
}

function makeExportStageDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gb-export-'));
}

function cleanupExportStageDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
}

function sendExportProgress(e, info) {
  try {
    if (!e || !e.sender || e.sender.isDestroyed()) return;
    e.sender.send('export:progress', info || {});
  } catch (err) { }
}

/* 导出的自评估报告（50378 国标 / 50878 工业）带 Word 目录域：用本机 WPS/Word 重新分页后回写目录页码；
   没有目录域的文档自动跳过，刷新失败也不阻断导出（会留 updateFields 兜底）。
   等待 Office 分页可能较久，刷新期间向渲染层发送进度，避免界面长时间只显示“导出中”。 */
async function refreshExportToc(stage, opts) {
  opts = opts || {};
  const info = { index: opts.index || 1, total: opts.total || 1, name: opts.name || '' };
  let announced = false;
  try {
    return await TOC_UPDATE.updateDocxTocPages(stage, {
      reuseFrom: opts.reuseFrom || '',
      onTocStart: function (d) {
        announced = true;
        sendExportProgress(opts.e, {
          phase: 'toc', active: true, index: info.index, total: info.total, name: info.name,
          bookmarks: (d && d.total) || 0
        });
      }
    });
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    if (announced) {
      sendExportProgress(opts.e, { phase: 'toc', active: false, index: info.index, total: info.total, name: info.name });
    }
  }
}

/* 单份报告导出：先生成到临时文件，再按占用提示提交到最终路径。writeStage(stagePath) 返回附加元数据。 */
async function exportStagedSingle(e, target, writeStage) {
  return EXPORT_LOCK.runExportExclusive(async function () {
  const pre = await preflightExportTarget(e, target, false);
  if (!pre.ok) return pre;
  const stageDir = makeExportStageDir();
  const stage = path.join(stageDir, 'out.docx');
  const base = path.basename(pre.target);
  try {
    sendExportProgress(e, { phase: 'file', active: true, index: 1, total: 1, name: base });
    const meta = await writeStage(stage) || {};
    await refreshExportToc(stage, { e: e, index: 1, total: 1, name: base, reuseFrom: pre.target });
    const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(pre.target, function () { return fs.readFileSync(stage); }, {
      prompt: function (outPath, info) { return askOccupiedChoice(e, outPath, info, false); },
      write: function (outPath, buf) { writeFileAtomic(outPath, buf); }
    });
    if (!picked.ok) return picked;
    grantFileCap(picked.path);
    grantDirCap(path.dirname(picked.path));
    return Object.assign({}, meta, { ok: true, path: picked.path, dir: path.dirname(picked.path) });
  } finally {
    cleanupExportStageDir(stageDir);
    sendExportProgress(e, { phase: 'done', active: false });
  }
  });
}

/* 已生成好的 Buffer 导出（体检清单/证明材料汇总表）：占用重试或改名时不重新生成文档。 */
async function exportBufferWithOccupancy(e, target, buf) {
  return EXPORT_LOCK.runExportExclusive(async function () {
  const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(target, buf, {
    prompt: function (outPath, info) { return askOccupiedChoice(e, outPath, info, false); }
  });
  if (!picked.ok) return picked;
  grantFileCap(picked.path);
  grantDirCap(path.dirname(picked.path));
  return { ok: true, path: picked.path, dir: path.dirname(picked.path) };
  });
}

/* 批量导出/部分成功导出成功后登记每个已写入文件及其目录，供结果页“打开文档/文件夹”使用；
   只登记本进程确实写出的路径，不接受渲染层回传路径。 */
function grantExportOutputs(dir, files) {
  if (dir) grantDirCap(dir);
  (files || []).forEach(function (f) {
    if (!f || !f.ok || !f.path) return;
    grantFileCap(f.path);
    grantDirCap(path.dirname(f.path));
  });
}

ipcMain.handle('export:open-file', async (_e, { path: fp } = {}) => {
  try {
    const abs = requireFileCap(String(fp || ''), '文档');
    if (!/\.docx$/i.test(abs)) return { ok: false, error: '只能打开导出的 Word 文档' };
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return { ok: false, error: '文档已不存在或已被移动：' + abs };
    const err = await shell.openPath(abs);
    return err ? { ok: false, error: String(err) } : { ok: true, path: abs };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('export:open-dir', async (_e, { dir } = {}) => {
  try {
    const abs = requireDirCap(String(dir || ''), '文件夹');
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return { ok: false, error: '文件夹已不存在或已被移动：' + abs };
    const err = await shell.openPath(abs);
    return err ? { ok: false, error: String(err) } : { ok: true, dir: abs };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* 按原模板导出 .docx */
ipcMain.handle('export-docx', async (e, { fills, fileName, semantic }) => {
  try {
    const w = winOf(e);
    const deny = defaultStdDenied(w); if (deny) return deny;
    const active = activeExportTemplate('self', w.__stdId);
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'template.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) return { ok: false, error: active.builtin ? '模板文件缺失（assets/template.docx）' : '当前自评估模板文件缺失' };
    const r = await dialog.showSaveDialog(w, {
      title: '导出报告',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '自评估报告.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    return await exportStagedSingle(e, r.filePath, async function (stage) {
      if (!active.builtin) {
        const stats = await runDocxWorker('fillToFile', './template-engine.js', [tpl, 'self', semantic || {}, stage, active.aiMap || null]);
        return { template: { id: active.id, name: active.name, builtin: false }, stats: stats,
          filled: (stats.fields || 0) + (stats.placeholders || 0) + (stats.clauseCells || 0), skipped: 0, conflicts: [] };
      }
      const res = await runDocxWorker('fillTemplate', './docx-engine.js', [tpl, fills || [], stage]);
      return { template: { id: active.id, name: active.name, builtin: true },
        filled: res.filled, skipped: res.skipped || 0, conflicts: res.conflicts || [] };
    });
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 工业规范 GB/T 50878-2013 自评估模板导出：内置模板按单元格序号填充，自定义模板走通用模板引擎 */
ipcMain.handle('export-ind', async (e, { fills, fileName, semantic } = {}) => {
  try {
    const w = winOf(e);
    if (!w || STANDARDS.normalizeId(APP_DIR, w.__stdId) !== 'gb50878-2013') return { ok: false, error: '当前窗口不是绿色工业建筑规范窗口' };
    const active = activeExportTemplate('self', w.__stdId);
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'gb50878', 'template.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) {
      return { ok: false, error: active.builtin ? '模板文件缺失（assets/gb50878/template.docx）' : '当前自评估模板文件缺失，请在「模板」里重新上传或恢复内置模板' };
    }
    const r = await dialog.showSaveDialog(w, {
      title: '导出工业自评估报告',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '绿色工业建筑自评估报告.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    return await exportStagedSingle(e, r.filePath, async function (stage) {
      if (!active.builtin) {
        const stats = await runDocxWorker('fillToFile', './template-engine.js', [tpl, 'self', semantic || {}, stage, active.aiMap || null]);
        return {
          template: { id: active.id, name: active.name, builtin: false }, stats: stats || {},
          filled: ((stats && stats.fields) || 0) + ((stats && stats.placeholders) || 0) + ((stats && stats.clauseCells) || 0), skipped: 0, conflicts: []
        };
      }
      const res = await runDocxWorker('fillTemplate', './docx-engine.js', [tpl, fills || [], stage]);
      return {
        template: { id: active.id, name: active.name, builtin: true },
        filled: res.filled, skipped: res.skipped || 0, conflicts: res.conflicts || []
      };
    });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* 工业规范 GB/T 50878-2013 实际提交材料汇总表：按条文汇总已填写的实际提交材料，复用通用汇总表生成器 */
ipcMain.handle('export-ind-materials', async (e, { fileName, data } = {}) => {
  try {
    const w = winOf(e);
    if (!w || STANDARDS.normalizeId(APP_DIR, w.__stdId) !== 'gb50878-2013') return { ok: false, error: '当前窗口不是绿色工业建筑规范窗口' };
    const r = await dialog.showSaveDialog(w, {
      title: '导出实际提交材料汇总表',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '实际提交材料汇总表.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const { buildMaterialsDocx } = require('./materials-export.js');
    const buf = await buildMaterialsDocx(Object.assign({}, data || {}, { stdId: 'gb50878-2013' }));
    return await exportBufferWithOccupancy(e, r.filePath, buf);
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* 工业规范 GB/T 50878-2013 绿色专篇（工业建筑·设计阶段）：内置模板按附件6填充，自定义模板走通用模板引擎 */
ipcMain.handle('export-ind-shenzhen', async (e, { data, fileName, semantic } = {}) => {
  try {
    const w = winOf(e);
    if (!w || STANDARDS.normalizeId(APP_DIR, w.__stdId) !== 'gb50878-2013') return { ok: false, error: '当前窗口不是绿色工业建筑规范窗口' };
    const active = activeExportTemplate('shenzhen', w.__stdId);
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'gb50878', 'zhuangpian.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) {
      return { ok: false, error: active.builtin ? '模板文件缺失（assets/gb50878/zhuangpian.docx）' : '当前绿色专篇模板文件缺失，请在「模板」里重新上传或恢复内置模板' };
    }
    const r = await dialog.showSaveDialog(w, {
      title: '导出绿色专篇（工业建筑·设计阶段）',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '绿色专篇-工业建筑（设计阶段）.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    return await exportStagedSingle(e, r.filePath, async function (stage) {
      if (!active.builtin) {
        const stats = await runDocxWorker('fillToFile', './template-engine.js', [tpl, 'shenzhen', semantic || {}, stage, active.aiMap || null]);
        return { template: { id: active.id, name: active.name, builtin: false }, stats: stats || {} };
      }
      const stats = await runDocxWorker('fillTemplate', './ind-shenzhen-engine.js', [tpl, data || {}, stage]);
      return { template: { id: active.id, name: active.name, builtin: true }, stats: stats || {} };
    });
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* 工业规范 GB/T 50878-2013 全部一起导出（2 份）：自评估报告 + 绿色专篇（工业建筑·设计阶段） */
async function handleExportIndAll(e, { items, dir: chosenDir, conflictMode: requestedMode, knownExisting } = {}) {
  try {
    const w = winOf(e);
    if (!w || STANDARDS.normalizeId(APP_DIR, w.__stdId) !== 'gb50878-2013') return { ok: false, error: '当前窗口不是绿色工业建筑规范窗口' };
    const defs = {
      self: {
        label: '绿色工业建筑自评估报告', tplPath: path.join(ROOT, 'assets', 'gb50878', 'template.docx'), mod: './docx-engine.js',
        id: 'builtin-50878', name: 'GB/T 50878-2013 工业自评估模板'
      },
      shenzhen: {
        label: '绿色专篇（工业建筑·设计阶段）', tplPath: path.join(ROOT, 'assets', 'gb50878', 'zhuangpian.docx'), mod: './ind-shenzhen-engine.js',
        id: 'builtin-50878-zhuangpian', name: 'GB/T 50878-2013 工业建筑绿色专篇模板'
      }
    };
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { ok: false, error: '没有可导出的报告' };
    const activeMap = {
      self: activeExportTemplate('self', w.__stdId),
      shenzhen: activeExportTemplate('shenzhen', w.__stdId)
    };
    for (const it of list) {
      const def = defs[it && it.kind];
      if (!def) return { ok: false, error: '未知的导出报告类型：' + String(it && it.kind || '') };
      const ac = activeMap[it.kind];
      if (ac.builtin) {
        if (!fs.existsSync(def.tplPath)) return { ok: false, error: def.label + '模板文件缺失（assets/gb50878/' + path.basename(def.tplPath) + '）' };
      } else if (!ac.path || !fs.existsSync(ac.path)) {
        return { ok: false, error: def.label + '当前自定义模板文件缺失，请在「模板」里重新上传或恢复内置模板' };
      }
    }
    let dir = '', plans = [], existing = [], conflictMode = 'overwrite';
    const knownExistingLower = Array.isArray(knownExisting)
      ? new Set(knownExisting.map(function (x) { return String(x || '').toLowerCase(); })) : null;
    const inDir = typeof chosenDir === 'string' && chosenDir.trim() ? requireDirCap(chosenDir.trim(), '文件夹') : '';
    if (inDir) {
      if (!fs.existsSync(inDir) || !fs.statSync(inDir).isDirectory()) return { ok: false, error: '输出文件夹不存在：' + inDir };
      dir = inDir;
      plans = EXPORT_UTIL.planTargets(dir, list, defs);
      existing = EXPORT_UTIL.scanExisting(plans);
      conflictMode = requestedMode === 'rename' ? 'rename' : 'overwrite';
    } else {
      while (true) {
        const r = await dialog.showOpenDialog(w, {
          title: '一起导出报告 - 选择输出文件夹', defaultPath: lastExportDir(), buttonLabel: '选择此文件夹',
          properties: ['openDirectory', 'createDirectory']
        });
        if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
        dir = r.filePaths[0];
        grantDirCap(dir);
        plans = EXPORT_UTIL.planTargets(dir, list, defs);
        existing = EXPORT_UTIL.scanExisting(plans);
        const docxInfo = EXPORT_UTIL.listDocx(dir, 15);
        const dirHead = '输出文件夹：' + dir;
        if (existing.length) {
          const detail = dirHead +
            '\n\n文件夹里已有的 Word 文档（共 ' + docxInfo.total + ' 个，按修改时间）：\n' + EXPORT_UTIL.fmtDocxList(docxInfo) +
            '\n\n本次同名、将被覆盖的文件：\n' + EXPORT_UTIL.fmtExistingList(existing) +
            '\n\n要覆盖旧文件，还是保留旧文件并把新报告自动改名另存？';
          const pick = await dialog.showMessageBox(w, {
            type: 'warning', title: '发现上次导出的同名文件', message: '这个文件夹里已经有同名的导出文件：', detail: detail,
            buttons: ['覆盖旧文件', '保留旧文件，自动改名另存', '重新选择文件夹', '取消'], defaultId: 2, cancelId: 3, noLink: true
          });
          if (pick.response === 2) continue;
          if (pick.response === 3) return { ok: false, canceled: true };
          if (pick.response === 1) conflictMode = 'rename';
        } else if (docxInfo.total) {
          const detail = dirHead +
            '\n\n文件夹里已有的 Word 文档（共 ' + docxInfo.total + ' 个，按修改时间）：\n' + EXPORT_UTIL.fmtDocxList(docxInfo) +
            '\n\n本次将新建：\n' + plans.map(function (p) { return '· ' + p.name; }).join('\n') +
            '\n\n没有同名文件，不会覆盖现有 Word 文档。';
          const pick = await dialog.showMessageBox(w, {
            type: 'info', title: '确认导出位置', message: '这个文件夹里已有 Word 文档：', detail: detail,
            buttons: ['导出到此文件夹', '重新选择文件夹', '取消'], defaultId: 0, cancelId: 2, noLink: true
          });
          if (pick.response === 1) continue;
          if (pick.response === 2) return { ok: false, canceled: true };
        }
        break;
      }
    }
    rememberExportDir(dir);
    const usedLower = new Set(plans.map(p => p.name.toLowerCase()));
    const overwritten = [], renamed = [], out = [];
    let stageDir = '';
    try {
      for (let pi = 0; pi < plans.length; pi++) {
        const p = plans[pi];
        const it = p.item;
        const def = defs[it.kind];
        let finalName = p.name, autoRenamed = false, stage = '';
        const newName = EXPORT_UTIL.batchNewConflictName(dir, finalName, knownExistingLower, usedLower);
        if (newName) {
          finalName = newName;
          autoRenamed = true;
        } else if (conflictMode === 'rename' && existing.some(x => x.kind === p.kind && x.name === p.name)) {
          finalName = EXPORT_UTIL.uniquePathFor(dir, p.name, usedLower);
          autoRenamed = true;
        } else if (!usedLower.has(finalName.toLowerCase())) {
          usedLower.add(finalName.toLowerCase());
        }
        let outPath = path.join(dir, finalName);
        try {
          const pre = await preflightExportTarget(e, outPath, true, usedLower);
          if (!pre.ok) {
            if (pre.canceled) {
              out.push({ kind: it.kind, ok: false, canceled: true, path: outPath, error: '已取消导出' });
              continue;
            }
            throw new Error(pre.error || '无法写入文件');
          }
          if (pre.target !== outPath) {
            outPath = pre.target;
            finalName = path.basename(outPath);
            usedLower.add(finalName.toLowerCase());
            autoRenamed = true;
          }
          if (!stageDir) stageDir = makeExportStageDir();
          stage = path.join(stageDir, 'r' + pi + '.docx');
          const ac = activeMap[it.kind];
          const tplForThis = ac.builtin ? def.tplPath : ac.path;
          const tplInfo = { id: ac.id, name: ac.name, builtin: !!ac.builtin };
          let meta;
          sendExportProgress(e, { phase: 'file', active: true, index: pi + 1, total: plans.length, name: finalName });
          if (!ac.builtin) {
            const stats = await runDocxWorker('fillToFile', './template-engine.js', [tplForThis, it.kind, it.semantic || it.data || {}, stage, ac.aiMap || null]);
            meta = {
              template: tplInfo, stats: stats || {},
              filled: ((stats && stats.fields) || 0) + ((stats && stats.placeholders) || 0) + ((stats && stats.clauseCells) || 0), skipped: 0
            };
          } else if (it.kind === 'self') {
            const res = await runDocxWorker('fillTemplate', './docx-engine.js', [tplForThis, it.fills || [], stage]);
            meta = { template: tplInfo, filled: res.filled, skipped: res.skipped || 0 };
          } else {
            const stats = await runDocxWorker('fillTemplate', def.mod, [tplForThis, it.data || {}, stage]);
            meta = { template: tplInfo, stats: stats || {} };
          }
          if (it.kind === 'self' || !ac.builtin) await refreshExportToc(stage, { e: e, index: pi + 1, total: plans.length, name: finalName, reuseFrom: outPath });
          const existedBefore = fs.existsSync(outPath);
          const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(outPath, function () { return fs.readFileSync(stage); }, {
            prompt: function (op, info) { return askOccupiedChoice(e, op, info, true); },
            write: function (op, buf) { writeFileAtomic(op, buf); },
            used: usedLower
          });
          try { fs.unlinkSync(stage); } catch (e0) { }
          stage = '';
          if (!picked.ok) {
            out.push({ kind: it.kind, ok: false, canceled: true, path: outPath, error: '已取消导出' });
            continue;
          }
          const finalFile = path.basename(picked.path);
          usedLower.add(finalFile.toLowerCase());
          if (picked.renamed) autoRenamed = true;
          if (autoRenamed && finalFile !== p.name) {
            if (!renamed.some(x => x.from === p.name && x.to === finalFile)) renamed.push({ from: p.name, to: finalFile });
          }
          if (conflictMode === 'overwrite' && existedBefore && picked.path === outPath) overwritten.push(finalFile);
          out.push(Object.assign({ kind: it.kind, ok: true, path: picked.path, dir: path.dirname(picked.path) }, meta));
        } catch (err) {
          if (stage) { try { fs.unlinkSync(stage); } catch (e0) { } }
          out.push({ kind: it.kind, ok: false, path: outPath, error: String(err.message || err) });
        }
      }
    } finally {
      if (stageDir) cleanupExportStageDir(stageDir);
      sendExportProgress(e, { phase: 'done', active: false });
    }
    const good = out.filter(f => f.ok);
    grantExportOutputs(dir, out);
    const bad = out.find(f => !f.ok);
    if (!good.length) {
      if (out.length && out.every(f => f.canceled)) return { ok: false, canceled: true, dir, files: out, overwritten, renamed };
      return { ok: false, dir, files: out, overwritten, renamed, error: (bad && bad.error) || '报告导出失败' };
    }
    return bad
      ? { ok: false, partial: true, dir, files: out, overwritten, renamed, error: bad.error || '部分报告未导出' }
      : { ok: true, dir, files: out, overwritten, renamed };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}
ipcMain.handle('export-ind-all', (e, args) => {
  return EXPORT_LOCK.runExportExclusive(function () {
    return handleExportIndAll(e, args || {});
  });
});

/* 按深圳市绿色专篇模板导出 .docx（只填项目概况、五（一）～（三）绿色建筑部分） */
ipcMain.handle('export-shenzhen', async (e, { data, fileName, semantic }) => {
  try {
    const w = winOf(e);
    const deny = defaultStdDenied(w); if (deny) return deny;
    const active = activeExportTemplate('shenzhen', w.__stdId);
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'shenzhen-zhuangpian.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) return { ok: false, error: active.builtin ? '模板文件缺失（assets/shenzhen-zhuangpian.docx）' : '当前绿色专篇模板文件缺失' };
    const r = await dialog.showSaveDialog(w, {
      title: '导出绿色专篇（设计阶段）',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '绿色专篇.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    return await exportStagedSingle(e, r.filePath, async function (stage) {
      if (!active.builtin) {
        const stats = await runDocxWorker('fillToFile', './template-engine.js', [tpl, 'shenzhen', semantic || data || {}, stage, active.aiMap || null]);
        return { template: { id: active.id, name: active.name, builtin: false }, stats: stats };
      }
      const stats = await runDocxWorker('fillTemplate', './shenzhen-engine.js', [tpl, data || {}, stage]);
      return { template: { id: active.id, name: active.name, builtin: true }, stats: stats || {} };
    });
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('export-review', async (e, { data, fileName, semantic }) => {
  try {
    const w = winOf(e);
    const deny = defaultStdDenied(w); if (deny) return deny;
    const active = activeExportTemplate('review', w.__stdId);
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'green-review-report.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) return { ok: false, error: active.builtin ? '模板文件缺失（assets/green-review-report.docx）' : '当前审查报告模板文件缺失' };
    const r = await dialog.showSaveDialog(w, {
      title: '导出施工图审查报告',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '绿色建筑施工图审查报告.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    return await exportStagedSingle(e, r.filePath, async function (stage) {
      if (!active.builtin) {
        const stats = await runDocxWorker('fillToFile', './template-engine.js', [tpl, 'review', semantic || data || {}, stage, active.aiMap || null]);
        return { template: { id: active.id, name: active.name, builtin: false }, stats: stats };
      }
      const stats = await runDocxWorker('fillTemplate', './review-engine.js', [tpl, data || {}, stage]);
      return { template: { id: active.id, name: active.name, builtin: true }, stats: stats || {} };
    });
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 体检 / 导出前检查清单导出（独立于三类报告模板） */
ipcMain.handle('export-checklist', async (e, { fileName, data } = {}) => {
  try {
    const w = winOf(e);
    const deny = defaultStdDenied(w); if (deny) return deny;
    const r = await dialog.showSaveDialog(w, {
      title: '导出体检清单',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '体检清单.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const { buildChecklistDocx } = require('./checklist-export.js');
    const buf = await buildChecklistDocx(data || {});
    return await exportBufferWithOccupancy(e, r.filePath, buf);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 证明材料汇总表导出：按条文汇总已勾选的证明材料与实际提交材料（独立于报告模板） */
ipcMain.handle('export-materials', async (e, { fileName, data } = {}) => {
  try {
    const w = winOf(e);
    const deny = defaultStdDenied(w); if (deny) return deny;
    const r = await dialog.showSaveDialog(w, {
      title: '导出证明材料汇总表',
      defaultPath: path.join(app.getPath('documents'), EXPORT_UTIL.safeDocxName(fileName, '证明材料汇总表.docx')),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const { buildMaterialsDocx } = require('./materials-export.js');
    const buf = await buildMaterialsDocx(data || {});
    return await exportBufferWithOccupancy(e, r.filePath, buf);
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 记住上次「全部一起导出」的文件夹，下次目录选择框直接落在那里。Windows 的文件夹选择框默认不显示文件，
   因此选完后再读取该文件夹内已有 .docx 列给用户确认，避免看不见旧文件就覆盖。 */
function exportStatePath() { return path.join(app.getPath('userData'), 'export-state.json'); }
function lastExportDir() {
  try {
    const j = JSON.parse(fs.readFileSync(exportStatePath(), 'utf8'));
    if (j && typeof j.lastDir === 'string' && j.lastDir && fs.existsSync(j.lastDir) && fs.statSync(j.lastDir).isDirectory()) return j.lastDir;
  } catch (e) { }
  return app.getPath('documents');
}
function rememberExportDir(dir) {
  try {
    fs.mkdirSync(path.dirname(exportStatePath()), { recursive: true });
    writeFileAtomic(exportStatePath(), JSON.stringify({ lastDir: dir || '' }), 'utf8');
  } catch (e) { }
}
function exportPlaces(rootDir) {
  const raw = [
    { name: '上次导出', path: lastExportDir() },
    { name: '文档', path: app.getPath('documents') },
    { name: '桌面', path: app.getPath('desktop') },
    { name: '下载', path: app.getPath('downloads') },
    { name: '用户目录', path: app.getPath('home') },
    { name: '磁盘根目录', path: rootDir }
  ];
  const out = [], seen = {};
  raw.forEach(function (p) {
    try {
      if (!p.path || !fs.existsSync(p.path) || !fs.statSync(p.path).isDirectory()) return;
      const rp = path.resolve(p.path);
      const key = process.platform === 'win32' ? rp.toLowerCase() : rp;
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ name: p.name, path: rp });
    } catch (e) { }
  });
  return out;
}

/* 应用内导出位置窗口的数据源：列子文件夹 + 该目录已有 .docx（带修改时间/大小）。
   目录必须来自系统选择框、主进程初始目录、已授权目录，或此前在同一窗口列出的候选位置
   （当前目录 / 直接子目录 / 上一级 / 位置快捷入口）。列目录只登记当前窗口的导航候选，
   不把未实际进入的子目录和父目录批量写入全局 PATH_CAP。 */
ipcMain.handle('export:list-dir', async (e, { dir } = {}) => {
  try {
    const sid = e && e.sender ? e.sender.id : null;
    const asked = typeof dir === 'string' ? dir.trim() : '';
    let d;
    if (asked) {
      let abs;
      try { abs = assertLocalPath(asked, '文件夹'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
      if (!PATH_CAP.hasDir(abs) && !EXPORT_BROWSE.canEnter(sid, abs)) {
        return { ok: false, error: '未授权的文件夹访问：请从导出窗口列出的位置进入文件夹' };
      }
      d = abs;
    } else d = lastExportDir();
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) {
      if (asked) return { ok: false, error: '文件夹不存在或无法访问：' + d };
      d = app.getPath('documents');
    }
    PATH_CAP.grantDir(d);
    EXPORT_BROWSE.allow(sid, d);
    const dirs = [], docx = [];
    try {
      fs.readdirSync(d, { withFileTypes: true }).forEach(function (de) {
        try {
          if (de.isDirectory()) {
            dirs.push({ name: de.name, path: path.join(d, de.name) });
          } else if (de.isFile() && /\.docx$/i.test(de.name) && !/^~\$/.test(de.name)) {
            const fp = path.join(d, de.name);
            const st = fs.statSync(fp);
            if (!st.isFile()) return;
            docx.push({ name: de.name, path: fp, mtime: st.mtimeMs || 0, size: st.size || 0 });
          }
        } catch (e0) { }
      });
    } catch (e1) {
      return { ok: false, error: '无法读取文件夹：' + String(e1.message || e1) };
    }
    dirs.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-CN'); });
    dirs.forEach(function (x) { EXPORT_BROWSE.allow(sid, x.path); });
    docx.sort(function (a, b) { return (b.mtime - a.mtime) || a.name.localeCompare(b.name, 'zh-CN'); });
    const parent = path.dirname(d);
    if (parent && parent !== d) EXPORT_BROWSE.allow(sid, parent);
    const root = path.parse(d).root;
    const places = exportPlaces(root);
    places.forEach(function (p) { EXPORT_BROWSE.allow(sid, p.path); });
    return { ok: true, dir: d, parent: parent && parent !== d ? parent : '', root: root, dirs: dirs, docx: docx, places: places };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('export:mkdir', async (_e, { dir, name } = {}) => {
  try {
    let base;
    try { base = requireDirCap(String(dir || ''), '文件夹'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (!dir || !fs.existsSync(base) || !fs.statSync(base).isDirectory()) return { ok: false, error: '当前文件夹不存在' };
    const nm = String(name || '').trim();
    if (!nm) return { ok: false, error: '请输入文件夹名称' };
    if (/[\\/:*?"<>|]/.test(nm) || nm === '.' || nm === '..' || /[. ]$/.test(nm)) {
      return { ok: false, error: '文件夹名称不能包含 \\ / : * ? " < > |，也不能以点或空格结尾' };
    }
    const target = path.join(base, nm);
    if (fs.existsSync(target)) return { ok: false, error: '同名文件或文件夹已存在' };
    fs.mkdirSync(target);
    grantDirCap(target);
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 一次选择输出文件夹，同时生成自评估、绿建专篇、审查报告三份 .docx。
   常规路径由应用内导出窗口传入 dir 与 conflictMode；未传 dir 时保留系统文件夹选择框兜底。 */
async function handleExportAll(e, { items, dir: chosenDir, conflictMode: requestedMode, knownExisting } = {}) {
  try {
    const w = winOf(e);
    const deny = defaultStdDenied(w); if (deny) return deny;
    const defs = {
      self: { label: '自评估报告', tpl: 'template.docx', mod: './docx-engine' },
      shenzhen: { label: '绿色专篇（设计阶段）', tpl: 'shenzhen-zhuangpian.docx', mod: './shenzhen-engine' },
      review: { label: '施工图审查报告', tpl: 'green-review-report.docx', mod: './review-engine' }
    };
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { ok: false, error: '没有可导出的报告' };
    const activeMap = {
      self: activeExportTemplate('self', w.__stdId),
      shenzhen: activeExportTemplate('shenzhen', w.__stdId),
      review: activeExportTemplate('review', w.__stdId)
    };
    for (const it of list) {
      const def = defs[it && it.kind];
      if (!def) return { ok: false, error: '未知的导出报告类型：' + String(it && it.kind || '') };
      const ac = activeMap[it.kind];
      if (ac.builtin) {
        if (!fs.existsSync(path.join(ROOT, 'assets', def.tpl))) {
          return { ok: false, error: def.label + '模板文件缺失（assets/' + def.tpl + '）' };
        }
      } else if (!ac.path || !fs.existsSync(ac.path)) {
        return { ok: false, error: def.label + '当前自定义模板文件缺失，请在「模板」里重新上传或恢复内置模板' };
      }
    }
    let dir = '', plans = [], existing = [], conflictMode = 'overwrite';
    const knownExistingLower = Array.isArray(knownExisting)
      ? new Set(knownExisting.map(function (x) { return String(x || '').toLowerCase(); })) : null;
    const inDir = typeof chosenDir === 'string' && chosenDir.trim() ? requireDirCap(chosenDir.trim(), '文件夹') : '';
    if (inDir) {
      if (!fs.existsSync(inDir) || !fs.statSync(inDir).isDirectory()) return { ok: false, error: '输出文件夹不存在：' + inDir };
      dir = inDir;
      plans = EXPORT_UTIL.planTargets(dir, list, defs);
      existing = EXPORT_UTIL.scanExisting(plans);
      conflictMode = requestedMode === 'rename' ? 'rename' : 'overwrite';
    } else {
      while (true) {
        const r = await dialog.showOpenDialog(w, {
          title: '一起导出报告 - 选择输出文件夹',
          defaultPath: lastExportDir(),
          buttonLabel: '选择此文件夹',
          properties: ['openDirectory', 'createDirectory']
        });
        if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
        dir = r.filePaths[0];
        grantDirCap(dir);
        plans = EXPORT_UTIL.planTargets(dir, list, defs);
        existing = EXPORT_UTIL.scanExisting(plans);
        const docxInfo = EXPORT_UTIL.listDocx(dir, 15);
        const dirHead = '输出文件夹：' + dir;
        if (existing.length) {
          const detail = dirHead +
            '\n\n文件夹里已有的 Word 文档（共 ' + docxInfo.total + ' 个，按修改时间）：\n' + EXPORT_UTIL.fmtDocxList(docxInfo) +
            '\n\n本次同名、将被覆盖的文件：\n' + EXPORT_UTIL.fmtExistingList(existing) +
            '\n\n要覆盖旧文件，还是保留旧文件并把新报告自动改名另存？';
          const pick = await dialog.showMessageBox(w, {
            type: 'warning',
            title: '发现上次导出的同名文件',
            message: '这个文件夹里已经有同名的导出文件：',
            detail: detail,
            buttons: ['覆盖旧文件', '保留旧文件，自动改名另存', '重新选择文件夹', '取消'],
            defaultId: 2,
            cancelId: 3,
            noLink: true
          });
          if (pick.response === 2) continue;
          if (pick.response === 3) return { ok: false, canceled: true };
          if (pick.response === 1) conflictMode = 'rename';
        } else if (docxInfo.total) {
          const detail = dirHead +
            '\n\n文件夹里已有的 Word 文档（共 ' + docxInfo.total + ' 个，按修改时间）：\n' + EXPORT_UTIL.fmtDocxList(docxInfo) +
            '\n\n本次将新建：\n' + plans.map(function (p) { return '· ' + p.name; }).join('\n') +
            '\n\n没有同名文件，不会覆盖现有 Word 文档。';
          const pick = await dialog.showMessageBox(w, {
            type: 'info',
            title: '确认导出位置',
            message: '这个文件夹里已有 Word 文档：',
            detail: detail,
            buttons: ['导出到此文件夹', '重新选择文件夹', '取消'],
            defaultId: 0,
            cancelId: 2,
            noLink: true
          });
          if (pick.response === 1) continue;
          if (pick.response === 2) return { ok: false, canceled: true };
        }
        break;
      }
    }
    rememberExportDir(dir);
    const usedLower = new Set(plans.map(p => p.name.toLowerCase()));
    const overwritten = [], renamed = [], out = [];
    let stageDir = '';
    try {
      for (let pi = 0; pi < plans.length; pi++) {
        const p = plans[pi];
        const it = p.item;
        const def = defs[it.kind];
        let finalName = p.name, autoRenamed = false, stage = '';
        const newName = EXPORT_UTIL.batchNewConflictName(dir, finalName, knownExistingLower, usedLower);
        if (newName) {
          finalName = newName;
          autoRenamed = true;
        } else if (conflictMode === 'rename' && existing.some(x => x.kind === p.kind && x.name === p.name)) {
          finalName = EXPORT_UTIL.uniquePathFor(dir, p.name, usedLower);
          autoRenamed = true;
        } else if (!usedLower.has(finalName.toLowerCase())) {
          usedLower.add(finalName.toLowerCase());
        }
        let outPath = path.join(dir, finalName);
        try {
          const pre = await preflightExportTarget(e, outPath, true, usedLower);
          if (!pre.ok) {
            if (pre.canceled) {
              out.push({ kind: it.kind, ok: false, canceled: true, path: outPath, error: '已取消导出' });
              continue;
            }
            throw new Error(pre.error || '无法写入文件');
          }
          if (pre.target !== outPath) {
            outPath = pre.target;
            finalName = path.basename(outPath);
            usedLower.add(finalName.toLowerCase());
            autoRenamed = true;
          }
          if (!stageDir) stageDir = makeExportStageDir();
          stage = path.join(stageDir, 'r' + pi + '.docx');
          const ac = activeMap[it.kind];
          const tplForThis = ac.builtin ? path.join(ROOT, 'assets', def.tpl) : ac.path;
          const tplInfo = { id: ac.id, name: ac.name, builtin: !!ac.builtin };
          let meta;
          sendExportProgress(e, { phase: 'file', active: true, index: pi + 1, total: plans.length, name: finalName });
          if (!ac.builtin) {
            const stats = await runDocxWorker('fillToFile', './template-engine.js', [tplForThis, it.kind, it.semantic || it.data || {}, stage, ac.aiMap || null]);
            meta = { template: tplInfo, stats: stats,
              filled: (stats.fields || 0) + (stats.placeholders || 0) + (stats.clauseCells || 0), skipped: 0 };
          } else if (it.kind === 'self') {
            const res = await runDocxWorker('fillTemplate', './docx-engine.js', [tplForThis, it.fills || [], stage]);
            meta = { template: tplInfo, filled: res.filled, skipped: res.skipped || 0 };
          } else {
            const stats = await runDocxWorker('fillTemplate', def.mod, [tplForThis, it.data || {}, stage]);
            meta = { template: tplInfo, stats: stats || {} };
          }
          if (it.kind === 'self' || !ac.builtin) await refreshExportToc(stage, { e: e, index: pi + 1, total: plans.length, name: finalName, reuseFrom: outPath });
          const existedBefore = fs.existsSync(outPath);
          const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(outPath, function () { return fs.readFileSync(stage); }, {
            prompt: function (op, info) { return askOccupiedChoice(e, op, info, true); },
            write: function (op, buf) { writeFileAtomic(op, buf); },
            used: usedLower
          });
          try { fs.unlinkSync(stage); } catch (e0) { }
          stage = '';
          if (!picked.ok) {
            out.push({ kind: it.kind, ok: false, canceled: true, path: outPath, error: '已取消导出' });
            continue;
          }
          const finalFile = path.basename(picked.path);
          usedLower.add(finalFile.toLowerCase());
          if (picked.renamed) autoRenamed = true;
          if (autoRenamed && finalFile !== p.name) {
            if (!renamed.some(x => x.from === p.name && x.to === finalFile)) renamed.push({ from: p.name, to: finalFile });
          }
          if (conflictMode === 'overwrite' && existedBefore && picked.path === outPath) overwritten.push(finalFile);
          out.push(Object.assign({ kind: it.kind, ok: true, path: picked.path, dir: path.dirname(picked.path) }, meta));
        } catch (err) {
          if (stage) { try { fs.unlinkSync(stage); } catch (e0) { } }
          out.push({ kind: it.kind, ok: false, path: outPath, error: String(err.message || err) });
        }
      }
    } finally {
      if (stageDir) cleanupExportStageDir(stageDir);
      sendExportProgress(e, { phase: 'done', active: false });
    }
    const good = out.filter(f => f.ok);
    grantExportOutputs(dir, out);
    const bad = out.find(f => !f.ok);
    if (!good.length) {
      if (out.length && out.every(f => f.canceled)) return { ok: false, canceled: true, dir, files: out, overwritten, renamed };
      return { ok: false, dir, files: out, overwritten, renamed, error: (bad && bad.error) || '报告导出失败' };
    }
    return bad
      ? { ok: false, partial: true, dir, files: out, overwritten, renamed, error: bad.error || '部分报告未导出' }
      : { ok: true, dir, files: out, overwritten, renamed };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}
ipcMain.handle('export-all', (e, args) => {
  const w = winOf(e);
  const deny = defaultStdDenied(w); if (deny) return deny;
  return EXPORT_LOCK.runExportExclusive(function () {
    return handleExportAll(e, args || {});
  });
});

ipcMain.handle('save-file', async (e, { defaultName, content, mime, encoding }) => {
  const ext = path.extname(defaultName || '').replace('.', '') || 'txt';
  const filters = {
    doc: [{ name: 'Word 文档', extensions: ['doc'] }],
    json: [{ name: '备份数据', extensions: ['json'] }]
  }[ext] || [{ name: '所有文件', extensions: ['*'] }];
  const r = await dialog.showSaveDialog(winOf(e), {
    title: '保存文件',
    defaultPath: path.join(app.getPath('documents'), defaultName || '未命名'),
    filters
  });
  if (r.canceled || !r.filePath) return { ok: false };
  try {
    writeFileAtomic(r.filePath, encoding === 'base64' ? Buffer.from(content, 'base64') : content, 'utf8');
    return { ok: true, path: r.filePath };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('open-pdf', async (e, { filePath, page }) => {
  try {
    if (!filePath || typeof filePath !== 'string') return { ok: false, needPick: true };
    let localPdf;
    try { localPdf = requireFileCap(filePath, 'PDF'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    let real;
    try { real = fs.realpathSync(localPdf); } catch (err) { return { ok: false, needPick: true }; }
    try { real = assertLocalPath(real, 'PDF'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    let st;
    try { st = fs.statSync(real); } catch (err) { return { ok: false, needPick: true }; }
    if (!st.isFile()) return { ok: false, error: '只能打开 PDF 文件' };
    /* 只允许真正的 PDF：防止渲染层传入 exe/bat 等可执行文件被 shell 打开 */
    if (path.extname(real).toLowerCase() !== '.pdf') return { ok: false, error: '只能打开 PDF 文件' };
    try {
      const fd = fs.openSync(real, 'r');
      const head = Buffer.alloc(5);
      let n = 0;
      try { n = fs.readSync(fd, head, 0, 5, 0); } finally { fs.closeSync(fd); }
      if (n < 5 || head.toString('latin1') !== '%PDF-') return { ok: false, error: '文件不是有效的 PDF' };
    } catch (err) { return { ok: false, error: '无法读取 PDF 文件' }; }
    const pg = Math.max(1, parseInt(page, 10) || 1);
    const url = require('url').pathToFileURL(real).href + '#page=' + pg;
    try {
      await shell.openExternal(url);
      return { ok: true, page: pg };
    } catch (e1) {
      const err = await shell.openPath(real);
      return err ? { ok: false, error: err } : { ok: true, page: pg };
    }
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 冒烟测试：断言核心页面状态，截图后按成功/失败非零退出（仅测试用，正常启动不触发） */
async function runSmoke() {
  let smokeExitCode = 0;
  try {
    if (E2E_TEST && process.env.GB_E2E_SMOKE_FAIL === '1') throw new Error('注入冒烟失败：GB_E2E_SMOKE_FAIL=1');
    await new Promise(r => setTimeout(r, 1500));
    const info = { clauses: 0, cards: 0, title: '', api: false };
    Object.assign(info, JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify({
      clauses: window.GB_DATA.clauses.length,
      techInputs: document.querySelectorAll('input[data-tk]').length,
      cards: document.querySelectorAll('#view .card').length,
      title: document.title,
      api: !!(window.GBApi && window.GBApi.saveFile)
    })`)));

    if (!(info.clauses === 117 && info.cards > 0 && info.title && info.api)) {
      throw new Error('冒烟断言失败：' + JSON.stringify({ clauses: info.clauses, cards: info.cards, title: info.title, api: info.api }));
    }

    if (SMOKE === '2') {
      await win.webContents.executeJavaScript("location.hash='#/c/4/4.2.2'");
      await new Promise(r => setTimeout(r, 500));
      await win.webContents.executeJavaScript("document.getElementById('btnExp').click()");
      await new Promise(r => setTimeout(r, 600));
      info.expHash = await win.webContents.executeJavaScript('location.hash');
      info.expParas = await win.webContents.executeJavaScript("document.querySelectorAll('.exp-body p').length");
      info.expH2 = await win.webContents.executeJavaScript("(document.querySelector('.exp-hd h2')||{}).textContent");
    }

    if (SMOKE === '3') {
      // 验证 PDF 打开通道（不存在的路径应返回 needPick）
      info.pdfProbe = await win.webContents.executeJavaScript(
        "window.GBApi.openPdf('C:\\\\__nope__.pdf', 80)");
    }

    if (SMOKE === '4') {
      // 端到端：写入样例数据 → 取 fills → 直接填充模板
      let imgs = null;
      try {
        const p = path.join(app.getPath('temp'), 'gb-smoke', 'imgs.json');
        if (fs.existsSync(p)) imgs = JSON.parse(fs.readFileSync(p, 'utf8'));
      } catch (e) { }
      const sample = {
        project: { name: '深圳××科技园A栋', builder: '××科技有限公司', partners: '××设计院',
          type: '公共建筑', level: '二星级', brief: '研发办公，钢筋混凝土框架结构，地上12层，地下2层。' },
        scene: {
          briefText: '本项目位于深圳市南山区××路，总建筑面积 3.2 万 m²，地上 12 层、地下 2 层，建筑高度 49.5m，主要功能为研发办公。',
          img1: imgs ? { data: 'data:image/png;base64,' + imgs.img1, ext: 'png' } : null,
          img2: imgs ? { data: 'data:image/png;base64,' + imgs.img2, ext: 'png' } : null
        },
        tech: { 0: { a: '全装修交付', b: '装修施工图' }, 5: { a: '绿色建材比例 32%', b: '计算书' } },
        c: {
          '4.2.2': { s: [5, 5, 5], att: [] },
          '4.1.1': { ok: true, mt: { 0: true, 1: true }, att: [['02 建筑设计', '总平面图', 'JS-A-01']],
            ev: { o2_0: true, o2_8: true, n4: '场地及周边无滑坡、泥石流等危险源，已做地质灾害危险性评估。' } },
          '4.1.9': { ev: { o0_0: true, o0_1: true } },
          '5.2.7': { s: [2, 0, 0, 0] }
        }
      };
      await win.webContents.executeJavaScript(
        "window.__gbSet(" + JSON.stringify(sample) + ")");
      await new Promise(r => setTimeout(r, 900));
      const fills = await win.webContents.executeJavaScript("JSON.stringify(window.__gbFills())");
      const arr = JSON.parse(fills);
      fs.mkdirSync(path.join(app.getPath('temp'), 'gb-smoke'), { recursive: true });
      fs.writeFileSync(path.join(app.getPath('temp'), 'gb-smoke', 'fills.json'), JSON.stringify(arr), 'utf8');
      const { fillTemplate } = require('./docx-engine');
      const outFile = path.join(app.getPath('temp'), 'gb-smoke', 'e2e.docx');
      fs.mkdirSync(path.dirname(outFile), { recursive: true });
      const res = await fillTemplate(path.join(ROOT, 'assets', 'template.docx'), arr, outFile);
      info.fills = arr.length;
      info.filled = res.filled;
      info.out = outFile;
    }

    if (SMOKE === '6') {
      // 多文件识别：7.2.4 拖入两份节能计算书 → 分列填入
      const d6 = path.join(app.getPath('temp'), 'gb-smoke');
      const f1 = path.join(d6, 'calc1.txt'), f2 = path.join(d6, 'calc2.txt');
      await win.webContents.executeJavaScript("location.hash='#/c/7/7.2.4'");
      await new Promise(r => setTimeout(r, 700));
      await win.webContents.executeJavaScript("window.__impDebug.open('7.2.4')");
      await win.webContents.executeJavaScript(
        "window.__impDebug.add(" + JSON.stringify([f1, f2]) + ")");
      await new Promise(r => setTimeout(r, 2200));
      await win.webContents.executeJavaScript("window.__impDebug.run()");
      await new Promise(r => setTimeout(r, 900));
      const dump = await win.webContents.executeJavaScript(
        "JSON.stringify(window.__impDebug.evOf('7.2.4'))");
      info.ev = JSON.parse(dump);
      info.evCount = Object.keys(info.ev).length;
      info.files = await win.webContents.executeJavaScript(
        "JSON.stringify(window.__impDebug.files().map(function(f){return {n:f.name,col:f.col,hit:f.hit,st:f.status,miss:(f.miss||[]).length};}))");
      await win.webContents.executeJavaScript("document.getElementById('imp').hidden=true");
      await win.webContents.executeJavaScript(
        "(function(){var t=document.querySelectorAll('.tbl.ev-tbl')[0];if(t)t.scrollIntoView({block:'center'});})()");
      await new Promise(r => setTimeout(r, 400));
    }

    const img = await win.webContents.capturePage();
    const outDir = process.env.GB_SMOKE_OUT ? String(process.env.GB_SMOKE_OUT)
      : (ROOT.indexOf('app.asar') > -1 ? path.join(app.getPath('temp'), 'gb-smoke') : path.join(ROOT, 'build'));
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'smoke.png'), img.toPNG());
    fs.writeFileSync(path.join(outDir, 'smoke.json'), JSON.stringify(info, null, 1), 'utf8');
    console.log('SMOKE_OK ' + JSON.stringify(info) + ' -> ' + outDir);
  } catch (err) {
    smokeExitCode = 1;
    console.error('SMOKE_FAIL', err);
  } finally {
    app.exit(smokeExitCode);
  }
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  handleOpenFileEvent(filePath);
});
app.on('second-instance', (event, argv, workingDirectory) => {
  /* 应用已开着时再双击另一个 .gbr：按文件顶层 stdId 自动路由（同规范当前/已有窗口新标签，跨规范路由到对应规范窗口） */
  const fp = pickOpenFileArg(argv || [], workingDirectory || process.cwd());
  if (fp) {
    openReportFromSystemWithFeedback(fp);
    return;
  }
  const target = (win && !win.isDestroyed()) ? win : (BrowserWindow.getAllWindows().find(x => !x.isDestroyed()) || null);
  if (target) focusWindow(target);
});
app.whenReady().then(async () => {
  app.setAppUserModelId('com.workbuddy.greenbuilding');
  /* 上次更新在复制/回滚途中被断电或强杀：先拉起恢复批处理，不在半更新目录上继续启动窗口 */
  try {
    const recUpd = updater.recoverPendingUpdate({
      backupRoot: path.join(app.getPath('userData'), 'update-backups'),
      waitPid: process.pid,
      exeName: app.isPackaged ? path.basename(app.getPath('exe')) : ''
    });
    if (recUpd && recUpd.found && recUpd.error) logFatal('update-recover', new Error(recUpd.error));
    if (recUpd && recUpd.recovered) { app.quit(); return; }
  } catch (eRecUpd) { logFatal('update-recover', eRecUpd); }
  /* 英文拼写检查（中文不查）：COP / APF 这类专业缩写先加进词典，免得满屏波浪线 */
  try {
    const ses = session.defaultSession;
    ses.setSpellCheckerLanguages(['en-US']);
    ['COP', 'IPLV', 'APF', 'SCOP', 'VRF', 'VRV', 'GB', 'kW', 'LSJZ'].forEach(w => ses.addWordToSpellCheckerDictionary(w));
  } catch (err) { console.warn('spellcheck init failed', err && err.message); }
  buildMenu();
  installContextMenu();
  const startupFile = pickOpenFileArg(process.argv, process.cwd()) || pendingOpenFile;
  bootReady = true;
  if (startupFile) {
    let sid = DEFAULT_STD_ID;
    try { const rd = await readReportFileChecked(startupFile); sid = rd.info.stdId; } catch (eS) { }
    createWindow({ stdId: sid, persist: true, file: startupFile });
  } else {
    /* 冷启动无文件参数：默认打开上次关闭/聚焦的规范；规范包缺失时回退 50378 */
    const us = readUiState() || {};
    const lastStd = STANDARDS.normalizeId(APP_DIR, us.lastStdId);
    createWindow({ stdId: lastStd, persist: true });
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const us = readUiState() || {};
      createWindow({ stdId: STANDARDS.normalizeId(APP_DIR, us.lastStdId), persist: true });
    }
  });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

/* ===== 本地识别（完全离线）：抽文字交给渲染层 ===== */
const { extractText, warningFields, bigFileWarning, readPdfPageImages, convertDocToDocx } = require('./extract.js');

/* 抽取结果缓存：按文件内容 + 识别选项算 key；重复导入同一文件不再重跑 OCR/Office 转换。
   只缓存成功的纯文本/页面信息；图片缓存也限制大小，避免把 userData 撑爆。 */
const EXTRACT_CACHE_VER = 6;
const EXTRACT_MAX_BYTES = 200 * 1024 * 1024;
const QUICK_HASH_RE = /^[a-f0-9]{40}$/;
function extractCacheDir() {
  const d = path.join(app.getPath('userData'), 'cache', 'extract');
  try { fs.mkdirSync(d, { recursive: true }); } catch (e) { }
  return d;
}
function hashFile(file) {
  return new Promise(function (resolve, reject) {
    const h = crypto.createHash('sha1');
    const s = fs.createReadStream(file);
    s.on('data', function (d) { h.update(d); });
    s.on('end', function () { resolve(h.digest('hex')); });
    s.on('error', reject);
  });
}
function extractOptsSig(file, opts) {
  const oo = opts || {};
  return JSON.stringify({
    v: EXTRACT_CACHE_VER,
    ext: path.extname(file || '').toLowerCase(),
    ocrMax: oo.ocrMax || 0,
    excelHidden: !!(oo.hidden || oo.excelHidden),
    maxRows: oo.maxRows || 0,
    maxCols: oo.maxCols || 0,
    docImages: !!oo.docImages
  });
}
async function extractCacheKey(file, opts) {
  const h = await hashFile(file);
  return crypto.createHash('sha1').update(h).update('|').update(extractOptsSig(file, opts)).digest('hex');
}
/* 快速索引键：路径 + 大小 + mtime + 选项。命中前只需读文件首/中/尾各 64KB 做采样校验，
   不用对整份文件重算 SHA1；采样不一致或 mtime 变了再退回完整内容哈希。 */
function extractQuickKey(file, opts, st) {
  return crypto.createHash('sha1')
    .update(path.resolve(file)).update('|')
    .update(String(st.size)).update('|')
    .update(String(st.mtimeMs)).update('|')
    .update(extractOptsSig(file, opts)).digest('hex');
}
const SAMPLE_BYTES = 64 * 1024;
function fileSampleHash(file, size) {
  let fd = -1;
  try {
    const h = crypto.createHash('sha1');
    h.update(String(size)).update('|');
    fd = fs.openSync(file, 'r');
    if (size <= SAMPLE_BYTES * 3) {
      const total = Math.max(0, size);
      const all = Buffer.allocUnsafe(Math.max(1, total));
      let read = 0;
      while (read < total) {
        const n = fs.readSync(fd, all, read, total - read, read);
        if (!n) break;
        read += n;
      }
      if (read) h.update(all.subarray(0, read));
    } else {
      const buf = Buffer.allocUnsafe(SAMPLE_BYTES);
      [0, Math.floor((size - SAMPLE_BYTES) / 2), size - SAMPLE_BYTES].forEach(function (off) {
        const n = fs.readSync(fd, buf, 0, SAMPLE_BYTES, off);
        if (n > 0) h.update(buf.subarray(0, n));
      });
    }
    return h.digest('hex');
  } catch (e) { return ''; } finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (e) { } } }
}
function extractQuickPath(dir, qkey) { return path.join(dir, 'quick-' + qkey + '.json'); }
function readExtractQuick(dir, qkey) {
  try {
    const f = extractQuickPath(dir, qkey);
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!j || j.v !== EXTRACT_CACHE_VER || !QUICK_HASH_RE.test(String(j.key || '')) || !QUICK_HASH_RE.test(String(j.sample || ''))) return null;
    if (typeof j.size !== 'number' || typeof j.mtimeMs !== 'number') return null;
    return j;
  } catch (e) { return null; }
}
function writeExtractQuick(dir, qkey, rec) {
  let tmp = '';
  try {
    const f = extractQuickPath(dir, qkey);
    tmp = f + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.assign({ v: EXTRACT_CACHE_VER, at: Date.now() }, rec)));
    fs.renameSync(tmp, f);
    tmp = '';
  } catch (e) {
    if (tmp) { try { fs.unlinkSync(tmp); } catch (e2) { } }
  }
}
function refreshExtractQuick(dir, qkey, key, file, st, sample) {
  if (!sample) sample = fileSampleHash(file, st.size);
  if (sample) writeExtractQuick(dir, qkey, { key: key, sample: sample, size: st.size, mtimeMs: st.mtimeMs });
}
function readExtractCache(key) {
  try {
    const f = path.join(extractCacheDir(), 'extract-' + key + '.json');
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!j || j.v !== EXTRACT_CACHE_VER || typeof j.text !== 'string') return null;
    return j;
  } catch (e) { return null; }
}
function writeExtractCache(key, out) {
  let tmp = '';
  try {
    const body = JSON.stringify(Object.assign({ v: EXTRACT_CACHE_VER, at: Date.now(), key: key }, out));
    if (Buffer.byteLength(body, 'utf8') > 25 * 1024 * 1024) return;   /* 字节 */
    const dir = extractCacheDir(), f = path.join(dir, 'extract-' + key + '.json');
    tmp = f + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, f);
    tmp = '';
    cleanupExtractCache(dir);
  } catch (e) {
    if (tmp) { try { fs.unlinkSync(tmp); } catch (e2) { } }
  }
}
function cleanupExtractCache(dir) {
  try {
    const files = fs.readdirSync(dir).filter(function (n) { return /^(?:extract|quick)-[a-f0-9]+\.json$/.test(n); })
      .map(function (n) {
        const p = path.join(dir, n), st = fs.statSync(p);
        return { p: p, n: n, m: st.mtimeMs, s: st.size, isExtract: /^extract-/.test(n) };
      })
      .sort(function (a, b) { return b.m - a.m; });
    let total = 0, ec = 0, qc = 0;
    files.forEach(function (f, i) {
      total += f.s;
      if (f.isExtract) ec++; else qc++;
      if (total > 300 * 1024 * 1024 || (f.isExtract ? ec > 80 : qc > 160)) {
        try { fs.unlinkSync(f.p); } catch (e) { }
      }
    });
  } catch (e) { }
}

const readJobs = new Map();   /* sender.id -> 当前识别任务：多窗口各跑各的，互不覆盖 */

/* 视觉模型不需要原始大图：长边压到 1600，照片类转 JPEG，透明/线条图保留 PNG。
   这一步只改发给模型的数据，不写回用户文件。 */
function shrinkDataUrl(dataUrl, opts) {
  try {
    const o = opts || {};
    const m = /^data:image\/(png|jpe?g|webp|gif);base64,([\s\S]+)$/i.exec(String(dataUrl || ''));
    if (!m) return dataUrl;
    const src = Buffer.from(m[2], 'base64');
    if (!src.length || src.length < 120 * 1024) {
      /* 小图不折腾，保留原格式和清晰度 */
      const probe = nativeImage.createFromBuffer(src);
      if (probe.isEmpty()) return dataUrl;
      const ps = probe.getSize();
      if (Math.max(ps.width, ps.height) <= 1600) return dataUrl;
    }
    const img = nativeImage.createFromBuffer(src);
    if (img.isEmpty()) return dataUrl;
    const size = img.getSize();
    const maxDim = o.maxDim || 1600;
    const scale = Math.min(1, maxDim / Math.max(1, size.width, size.height));
    let outImg = img;
    if (scale < 0.999) {
      outImg = img.resize({
        width: Math.max(1, Math.round(size.width * scale)),
        height: Math.max(1, Math.round(size.height * scale)),
        quality: 'good'
      });
    }
    const srcIsPng = /png/i.test(m[1]);
    const usePng = srcIsPng && !o.forceJpeg;
    const out = usePng ? outImg.toPNG() : outImg.toJPEG(o.quality || 82);
    if (!out || !out.length) return dataUrl;
    if (scale >= 0.999 && out.length >= src.length) return dataUrl;
    return 'data:' + (usePng ? 'image/png' : 'image/jpeg') + ';base64,' + out.toString('base64');
  } catch (e) { return dataUrl; }
}

async function readDoc(file, opts) {
  const oo = Object.assign({}, opts || {});
  try {
    const st = fs.statSync(file);
    if (st.size > EXTRACT_MAX_BYTES) throw new Error('文件超过 200MB，暂不自动识别；请拆分或压缩后再试');
    const warn = bigFileWarning(file, st.size);
    const warnings = warn ? [warn] : [];
    const dir = extractCacheDir();
    const qkey = extractQuickKey(file, oo, st);
    let key = '', sample = '';
    /* 快速命中：路径没变、大小/mtime/选项一致且首中尾采样一致，直接读内容缓存，不重算整份 SHA1 */
    const quick = readExtractQuick(dir, qkey);
    if (quick && quick.size === st.size && quick.mtimeMs === st.mtimeMs) {
      sample = fileSampleHash(file, st.size);
      if (sample && sample === quick.sample) {
        const qhit = readExtractCache(quick.key);
        if (qhit) return Object.assign({}, qhit, { ok: true, name: path.basename(file), cached: true, key: quick.key, warnings: Array.isArray(qhit.warnings) ? qhit.warnings : warnings });
      }
    }
    key = await extractCacheKey(file, oo);
    const hit = readExtractCache(key);
    if (hit) {
      refreshExtractQuick(dir, qkey, key, file, st, sample);
      return Object.assign({}, hit, { ok: true, name: path.basename(file), cached: true, key: key, warnings: Array.isArray(hit.warnings) ? hit.warnings : warnings });
    }
    if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
    const r = await extractText(file, oo);
    if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
    const out = { ok: true, name: r.name, ext: r.ext, kind: r.kind, pages: r.pages, read: r.read, ocrPages: r.ocrPages, ocrCapped: r.ocrCapped,
      pageStarts: r.pageStarts || [], ocrNeed: r.ocrNeed, ocrMax: r.ocrMax, ocrFailed: r.ocrFailed,
      images: (r.images || []).map(function (im) { return Object.assign({}, im, { dataUrl: shrinkDataUrl(im && im.dataUrl, { maxDim: 1600 }) }); }),
      text: r.text, warnings: (r.warnings && r.warnings.length) ? r.warnings : warnings, cached: false, key: key };
    /* 若存在 OCR 失败页则不缓存，避免永久命中残缺结果无法重试 */
    if (!(r.ocrFailed && r.ocrFailed.length)) {
      writeExtractCache(key, out);
      refreshExtractQuick(dir, qkey, key, file, st, sample);
    }
    return out;
  } catch (err) {
    const canceled = oo && oo.cancelCheck && oo.cancelCheck();
    return { ok: false, name: path.basename(file || ''), error: String((err && err.message) || err), canceled: !!canceled };
  }
}

ipcMain.handle('pick-doc', async (e, opts) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: '选择用于识别的文件（Word / PDF / Excel / PPT / 网页 / 图片 / CAD / 文本）',
    properties: ['openFile'],
    filters: [
      { name: '支持的文件', extensions: ['docx', 'docm', 'doc', 'pdf', 'xlsx', 'xlsm', 'xlsb', 'xls', 'et', 'wps', 'rtf', 'csv', 'txt', 'md', 'html', 'htm', 'pptx', 'ofd', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff', 'dwg', 'dxf'] },
      { name: 'Word 文档（.docx / .docm / .doc / .wps / .rtf）', extensions: ['docx', 'docm', 'doc', 'wps', 'rtf'] },
      { name: 'PDF 文档', extensions: ['pdf'] },
      { name: 'Excel 表格（.xlsx / .xlsm / .xlsb / .xls / .et / .csv）', extensions: ['xlsx', 'xlsm', 'xlsb', 'xls', 'et', 'csv'] },
      { name: 'PPT / 网页 / OFD / 文本', extensions: ['pptx', 'ofd', 'html', 'htm', 'txt', 'md'] },
      { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff'] },
      { name: 'CAD 图纸（DWG / DXF）', extensions: ['dwg', 'dxf'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
  grantFileCap(r.filePaths[0]);
  return readDoc(r.filePaths[0], opts || {});
});

/* 拖拽进来的文件：按路径直接读，不再弹选择框 */
ipcMain.handle('read-doc', async (e, file, opts) => {
  let abs;
  try { abs = requireFileCap(file, '文件'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
  if (!fs.existsSync(abs)) return { ok: false, error: '文件不存在或已被移动' };
  return readDoc(abs, opts || {});
});

/* 导入别人做好的自评估报告：.docx 交 document.xml，.pdf 交抽出来的文字 */
function docxXmlPlainHead(xml, maxLen) {
  try {
    let s = String(xml || '');
    s = s.replace(/<w:tab[^>]*\/>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
    s = s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    return s.slice(0, maxLen || 30000);
  } catch (e) { return ''; }
}
/* Word/PDF 历史报告导入前的规范特征校验：明确属于其他规范直接弹窗拦截；识别不出规范时二次确认 */
async function gateReportStandard(w, text) {
  const curSid = w && w.__stdId ? STANDARDS.normalizeId(APP_DIR, w.__stdId) : DEFAULT_STD_ID;
  const curM = manifestOf(curSid);
  const curName = curM ? curM.name : curSid;
  const d = STANDARDS.detectDocStandard(text, APP_DIR);
  if (d.stdId && d.stdId !== curSid) {
    const tip = d.installed === false
      ? '本版本尚未安装该规范包，无法在当前软件中按对应规范解析。'
      : '请先在左上角规范选择器切换到对应规范窗口，再导入这份报告。';
    try {
      await dialog.showMessageBox(w || undefined, {
        type: 'warning', title: '规范不一致，已拦截',
        message: '这份报告属于另一个规范，不能导入当前窗口',
        detail: '报告识别为：' + d.name + '\n当前窗口：' + curName + '\n\n' + tip + '\n（计算书、检测报告、图纸等材料识别不受此限制）',
        buttons: ['知道了'], defaultId: 0, noLink: true
      });
    } catch (e0) { }
    return { ok: false, canceled: true, blocked: true };
  }
  if (!d.stdId) {
    let r = { response: 1 };
    try {
      r = await dialog.showMessageBox(w || undefined, {
        type: 'question', title: '无法识别报告所属规范',
        message: '无法从这份报告中识别出规范名称',
        detail: '继续将按当前窗口的规范格式解析：' + curName + '\n如果它属于其他规范，请点“取消”并先切换规范。',
        buttons: ['按当前规范继续导入', '取消'], defaultId: 1, cancelId: 1, noLink: true
      });
    } catch (e1) { return { ok: false, canceled: true }; }
    if (r.response !== 0) return { ok: false, canceled: true };
  }
  return { ok: true };
}
ipcMain.handle('pick-report', async (e, filePath) => {
  try {
    const wPick = winOf(e);
    const sidPick = wPick ? STANDARDS.normalizeId(APP_DIR, wPick.__stdId) : DEFAULT_STD_ID;
    const indOnly = sidPick === 'gb50878-2013';
    let target = filePath;
    let pickedByDialog = false;
    if (!target) {
      const r = await dialog.showOpenDialog(wPick, {
        title: indOnly ? '导入工业自评估报告（.docx / .doc / .pdf）' : '导入报告（.docx / .pdf）',
        properties: ['openFile'],
        filters: indOnly
          ? [
            { name: '报告文件', extensions: ['docx', 'doc', 'pdf'] },
            { name: 'Word 文档', extensions: ['docx', 'doc'] },
            { name: 'PDF 文档', extensions: ['pdf'] }
          ]
          : [
            { name: '报告文件', extensions: ['docx', 'pdf'] },
            { name: 'Word 文档', extensions: ['docx'] },
            { name: 'PDF 文档', extensions: ['pdf'] }
          ]
      });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      target = r.filePaths[0];
      pickedByDialog = true;
    }
    if (!pickedByDialog) {
      try { target = requireFileCap(target, '报告'); } catch (errCap) { return { ok: false, error: String(errCap.message || errCap) }; }
    }
    if (!fs.existsSync(target)) return { ok: false, error: '文件不存在或已被移动' };
    try { target = assertLocalPath(target, '报告'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (pickedByDialog) grantFileCap(target);
    const ext = path.extname(target).toLowerCase();
    const canDoc = indOnly && ext === '.doc';
    if (ext === '.docx' || canDoc) {
      let src = target, tmpDoc = '';
      if (canDoc) {
        let isZip = false;
        try {
          const fd = fs.openSync(target, 'r'), hb = Buffer.alloc(4);
          const got = fs.readSync(fd, hb, 0, 4, 0); fs.closeSync(fd);
          isZip = got >= 2 && hb[0] === 0x50 && hb[1] === 0x4B;
        } catch (eH) { isZip = false; }
        if (!isZip) {
          try { tmpDoc = await convertDocToDocx(target); }
          catch (eConv) {
            /* Word/WPS 转换失败时退回纯文字解析，仍按文本回读工业报告 */
            let txt = '', docWarn = null;
            try { const rr = await extractText(target); txt = String((rr && rr.text) || ''); docWarn = warningFields(rr); } catch (e0) { txt = ''; }
            if (!txt.trim()) return { ok: false, error: '读不了这个 .doc：' + String((eConv && eConv.message) || eConv) };
            const gateD = await gateReportStandard(wPick, txt.slice(0, 60000));
            if (!gateD.ok) return { ok: false, canceled: true, blocked: !!gateD.blocked, error: gateD.blocked ? '这份报告属于其他规范，已拦截' : '' };
            return Object.assign({ ok: true, path: target, docText: txt }, docWarn || {});
          }
          src = tmpDoc;
        }
      }
      try {
        const st = await fs.promises.stat(src);
        if (st.size > MAX_REPORT_FILE) return { ok: false, error: '报告文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' };
        const buf = await fs.promises.readFile(src);
        /* stat 与 readFile 之间文件可能被替换/追加，读取后再按实际字节数兜底一次，避免绕过上限 */
        if (buf.length > MAX_REPORT_FILE) return { ok: false, error: '报告文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' };
        const zipSafe = require('./zip-safe.js');
        const zip = await zipSafe.loadZipSafe(buf, zipSafe.LIMITS.REPORT);
        const f = zip.file('word/document.xml');
        if (!f) return { ok: false, error: '这个 Word 文档里没有正文（word/document.xml）' };
        const xml = await f.async('string');
        const gate = await gateReportStandard(winOf(e), docxXmlPlainHead(xml, 60000));
        if (!gate.ok) return { ok: false, canceled: true, blocked: !!gate.blocked, error: gate.blocked ? '这份 Word 报告属于其他规范，已拦截' : '' };
        let images = {};
        try {
          const imgOpts = sidPick === 'gb50878-2013' ? { locs: { img1: 62 }, skipPlaceholder: false } : undefined;
          images = await require('./docx-engine').extractReportImages(xml, zip, imgOpts);
        } catch (eImg) { images = {}; }
        return { ok: true, path: target, xml: xml, images: images };
      } finally {
        if (tmpDoc) { try { fs.unlinkSync(tmpDoc); } catch (eDel) { } }
      }
    }
    if (ext === '.pdf') {
      const r = await extractText(target);
      const pdfText = (r && r.text) || '';
      const gateP = await gateReportStandard(winOf(e), pdfText.slice(0, 60000));
      if (!gateP.ok) return { ok: false, canceled: true, blocked: !!gateP.blocked, error: gateP.blocked ? '这份 PDF 报告属于其他规范，已拦截' : '' };
      return Object.assign({ ok: true, path: target, pdfText: pdfText }, warningFields(r));
    }
    return { ok: false, error: indOnly ? '只支持 .docx / .doc / .pdf 报告' : '只支持 .docx / .pdf 报告' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

/* ===== 条文常用话术 / 历史范例库（纯离线 JSON，按窗口 __stdId 分槽） ===== */
const SNIPPETS = require('./snippets-store.js');
function snippetsPath() { return path.join(app.getPath('userData'), 'snippets.json'); }
function winStdIdOf(e) {
  const w = winOf(e);
  return w ? STANDARDS.normalizeId(APP_DIR, w.__stdId) : DEFAULT_STD_ID;
}
ipcMain.handle('snippets:list', async (e) => {
  try {
    const sid = winStdIdOf(e);
    return { ok: true, stdId: sid, data: SNIPPETS.list(snippetsPath(), sid) };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:add', async (e, payload) => {
  try {
    const sid = winStdIdOf(e);
    const res = SNIPPETS.addItems(snippetsPath(), sid, payload && payload.items);
    return { ok: true, added: res.added, skipped: res.skipped, oversized: res.oversized || 0, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:rename-project', async (e, p) => {
  try {
    const sid = winStdIdOf(e);
    const res = SNIPPETS.renameProject(snippetsPath(), sid, p && p.title, p && p.newTitle);
    return { ok: res.ok, error: res.error || '', changed: res.changed || 0, title: res.title || '', data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:update', async (e, p) => {
  try {
    const sid = winStdIdOf(e);
    const patch = {};
    if (p && Object.prototype.hasOwnProperty.call(p, 'text')) patch.text = p.text;
    if (p && Object.prototype.hasOwnProperty.call(p, 'title')) patch.title = p.title;
    if (p && Object.prototype.hasOwnProperty.call(p, 'bt')) patch.bt = p.bt;
    const res = SNIPPETS.updateItem(snippetsPath(), sid, p && p.kind, p && p.clauseId, p && p.id, patch);
    return { ok: res.ok, error: res.error || '', changed: !!res.changed, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:set-bt', async (e, p) => {
  try {
    const sid = winStdIdOf(e);
    const res = SNIPPETS.setItemBt(snippetsPath(), sid, p && p.kind, p && p.clauseId, p && p.id, p && p.bt);
    return { ok: res.ok, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:delete', async (e, p) => {
  try {
    const sid = winStdIdOf(e);
    const res = SNIPPETS.deleteItem(snippetsPath(), sid, p && p.kind, p && p.clauseId, p && p.id);
    return { ok: res.ok, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:delete-project', async (e, p) => {
  try {
    const sid = winStdIdOf(e);
    const res = SNIPPETS.deleteProject(snippetsPath(), sid, p && p.title);
    if (!res.ok) return { ok: false, error: '缺少项目名称', data: res.data };
    return { ok: true, removed: res.removed, evRemoved: res.evRemoved, attRemoved: res.attRemoved, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:clear', async (e) => {
  try {
    const sid = winStdIdOf(e);
    const res = SNIPPETS.clearStd(snippetsPath(), sid);
    return { ok: true, removed: res.removed, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:export', async (e) => {
  try {
    const w = winOf(e);
    const sid = winStdIdOf(e);
    const sd = manifestOf(sid);
    const pack = SNIPPETS.exportPack(snippetsPath(), sid, sd.name || sid);
    const r = await dialog.showSaveDialog(w || undefined, {
      title: '导出范例包（.json）',
      defaultPath: '绿建范例库-' + (sd.shortName || sid).replace(/[\\/:*?"<>|]/g, '_') + '.json',
      filters: [{ name: '范例包 JSON', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    const fp = assertLocalPath(r.filePath, '范例包');
    fs.writeFileSync(fp, JSON.stringify(pack, null, 2), 'utf8');
    return { ok: true, path: fp };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:import-pack', async (e, p) => {
  try {
    const w = winOf(e);
    const sid = winStdIdOf(e);
    const onlyCid = p && typeof p === 'object' ? String(p.clauseId || '').trim() : String(p || '').trim();
    const r = await dialog.showOpenDialog(w || undefined, {
      title: '导入范例包（.json）' + (onlyCid ? '（仅条文 ' + onlyCid + '）' : ''),
      properties: ['openFile'],
      filters: [{ name: '范例包 JSON', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    const fp = assertLocalPath(r.filePaths[0], '范例包');
    const st = fs.statSync(fp);
    if (st.size > 30 * 1024 * 1024) return { ok: false, error: '范例包文件过大（>30MB）' };
    const raw = fs.readFileSync(fp, 'utf8');
    const res = SNIPPETS.importPack(snippetsPath(), sid, raw, onlyCid);
    if (!res.ok) return { ok: false, error: res.error || '导入失败' };
    return { ok: true, added: res.added, skipped: res.skipped, oversized: res.oversized || 0, data: res.data };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('snippets:cancel-pick', async (_e, p) => {
  const jobId = String((p && p.jobId) || '');
  const job = jobId ? SNIPPET_PICK_JOBS.get(jobId) : null;
  if (job) job.canceled = true;
  return { ok: true, found: !!job };
});
ipcMain.handle('snippets:pick-sources', async (e, payload) => {
  const jobId = String((payload && payload.jobId) || '');
  const job = { canceled: false };
  if (jobId) SNIPPET_PICK_JOBS.set(jobId, job);
  const isCanceled = () => !!job.canceled;
  const sendProgress = (info) => {
    if (!jobId || !e || !e.sender || e.sender.isDestroyed()) return;
    try { e.sender.send('snippets:pick-progress', Object.assign({ jobId: jobId }, info || {})); } catch (eProg) { }
  };
  try {
    const w = winOf(e);
    const sid = winStdIdOf(e);
    const curSd = manifestOf(sid);
    const r = await dialog.showOpenDialog(w || undefined, {
      title: '从历史项目导入范例（.gbr / .docx / .pdf）',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '历史项目与报告', extensions: ['gbr', 'docx', 'pdf'] },
        { name: '项目文件 (.gbr)', extensions: ['gbr'] },
        { name: 'Word 自评估报告 (.docx)', extensions: ['docx'] },
        { name: 'PDF 文字版报告 (.pdf)', extensions: ['pdf'] }
      ]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    if (r.filePaths.length > SNIPPET_PICK_MAX_FILES) {
      return { ok: false, error: '一次最多选择 ' + SNIPPET_PICK_MAX_FILES + ' 个历史文件，请分批上传' };
    }
    let totalBytes = 0;
    for (const rawPath of r.filePaths) {
      try {
        const fpSize = assertLocalPath(rawPath, '历史项目');
        const stSize = await fs.promises.stat(fpSize);
        totalBytes += stSize.size;
      } catch (eSize) { }
    }
    if (totalBytes > SNIPPET_PICK_MAX_BYTES) {
      return { ok: false, error: '所选文件总大小超过 ' + Math.round(SNIPPET_PICK_MAX_BYTES / 1048576) + 'MB，请分批上传' };
    }
    const { readPdfText, xmlToText } = require('./extract.js');
    const zipSafe = require('./zip-safe.js');
    const files = [];
    const total = r.filePaths.length;
    let done = 0;
    for (const rawPath of r.filePaths) {
      if (isCanceled()) return { ok: false, canceled: true };
      const name = path.basename(rawPath);
      const ext = path.extname(rawPath).toLowerCase();
      sendProgress({ phase: 'file', done: done, total: total, name: name });
      try {
        const fp = assertLocalPath(rawPath, '历史项目');
        const st = await fs.promises.stat(fp);
        if (st.size > MAX_TEXT_FILE) {
          files.push({ name, ext, status: 'error', error: '文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' });
          done++;
          continue;
        }
        if (ext === '.gbr') {
          const text = await fs.promises.readFile(fp, 'utf8');
          if (isCanceled()) return { ok: false, canceled: true };
          const info = STANDARDS.reportInfo(text, APP_DIR);
          if (!info.ok) { files.push({ name, ext, status: 'error', error: info.error || '项目文件格式无效' }); done++; continue; }
          if (info.stdId !== sid) {
            const other = manifestOf(info.stdId);
            files.push({ name, ext, status: 'mismatch', error: '属于「' + (other.name || info.stdId) + '」，与当前规范（' + (curSd.shortName || sid) + '）不一致' });
            done++;
            continue;
          }
          files.push({ name, ext, status: 'ok', gbrText: text });
        } else if (ext === '.docx') {
          const buf = await fs.promises.readFile(fp);
          if (isCanceled()) return { ok: false, canceled: true };
          const zip = await zipSafe.loadZipSafe(buf, zipSafe.LIMITS.REPORT);
          const fXml = zip.file('word/document.xml');
          if (!fXml) { files.push({ name, ext, status: 'error', error: '缺少 word/document.xml 正文' }); done++; continue; }
          const xml = await fXml.async('string');
          if (isCanceled()) return { ok: false, canceled: true };
          const head = docxXmlPlainHead(xml, 60000);
          const det = STANDARDS.detectDocStandard(head, APP_DIR);
          if (det.stdId && det.stdId !== sid) {
            const other = manifestOf(det.stdId);
            files.push({ name, ext, status: 'mismatch', error: '检测到属于「' + (other.name || det.stdId) + '」，已跳过避免跨规范混入' });
            done++;
            continue;
          }
          let plainText = '';
          try { plainText = xmlToText(xml); } catch (eTxt) { plainText = ''; }
          files.push({ name, ext, status: 'ok', xml: xml, plainText: plainText, unknownStd: !det.stdId });
        } else if (ext === '.pdf') {
          const pr = await readPdfText(fp, 300, isCanceled, function (page, pages) {
            sendProgress({ phase: 'page', done: done, total: total, name: name, page: page, pages: pages });
          });
          if (isCanceled()) return { ok: false, canceled: true };
          const pageTexts = (pr && pr.pageTexts) || [];
          const pdfText = pageTexts.length ? pageTexts.join('\n\n') : String((pr && pr.text) || '');
          const nonWs = pdfText.replace(/\s+/g, '').length;
          if (nonWs < 30) {
            files.push({ name, ext, status: 'scanOnly', error: '该 PDF 无文字层（扫描件），暂不支持直接导入范例库' });
            done++;
            continue;
          }
          const det = STANDARDS.detectDocStandard(pdfText.slice(0, 60000), APP_DIR);
          if (det.stdId && det.stdId !== sid) {
            const other = manifestOf(det.stdId);
            files.push({ name, ext, status: 'mismatch', error: '检测到属于「' + (other.name || det.stdId) + '」，已跳过避免跨规范混入' });
            done++;
            continue;
          }
          /* 只回传 pageTexts，渲染层按同样规则 join 出 pdfText，避免同一份长文本经 IPC 传两遍 */
          files.push({ name, ext, status: 'ok', pageTexts: pageTexts, unknownStd: !det.stdId });
        } else {
          files.push({ name, ext, status: 'error', error: '暂不支持该文件格式' });
        }
      } catch (errF) {
        if (isCanceled()) return { ok: false, canceled: true };
        files.push({ name, ext, status: 'error', error: String((errF && errF.message) || errF) });
      }
      done++;
      sendProgress({ phase: 'file', done: done, total: total, name: name });
    }
    sendProgress({ phase: 'done', done: total, total: total });
    return { ok: true, stdId: sid, files: files };
  } catch (err) {
    if (isCanceled()) return { ok: false, canceled: true };
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (jobId) SNIPPET_PICK_JOBS.delete(jobId);
  }
});

/* ===== 多文件批量识别 ===== */
const DOC_FILTERS = [
  { name: '支持的文件', extensions: ['docx', 'docm', 'doc', 'wps', 'rtf', 'pdf', 'xlsx', 'xlsm', 'xlsb', 'xls', 'et', 'csv', 'txt', 'md', 'html', 'htm', 'pptx', 'ofd', 'png', 'jpg', 'jpeg', 'bmp', 'tif', 'tiff', 'webp', 'gif', 'dwg', 'dxf'] },
  { name: 'Word 文档（.docx / .docm / .doc / .wps / .rtf）', extensions: ['docx', 'docm', 'doc', 'wps', 'rtf'] },
  { name: 'PDF 文档', extensions: ['pdf'] },
  { name: 'Excel 表格（.xlsx / .xlsm / .xlsb / .xls / .et / .csv）', extensions: ['xlsx', 'xlsm', 'xlsb', 'xls', 'et', 'csv'] },
  { name: 'PPT / 网页 / OFD / 文本', extensions: ['pptx', 'ofd', 'html', 'htm', 'txt', 'md'] },
  { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tif', 'tiff'] },
  { name: 'CAD 图纸（DWG / DXF）', extensions: ['dwg', 'dxf'] },
  { name: '所有文件', extensions: ['*'] }
];

ipcMain.handle('pick-docs', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: '选择用于识别的文件（可多选）',
    properties: ['openFile', 'multiSelections'],
    filters: DOC_FILTERS
  });
  if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
  r.filePaths.forEach(function (p) { grantFileCap(p); });
  return { ok: true, paths: r.filePaths };
});

/* 视觉识别：把图片读成 data URL 交给模型。只在用户勾选「视觉模式」时由渲染层调用 */
ipcMain.handle('read-image', async (e, file) => {
  try {
    const p = requireFileCap(String(file || ''), '图片');
    const ext = path.extname(p).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].indexOf(ext) < 0) return { ok: false, error: '不是可直读的图片（PNG/JPG/WebP/GIF）' };
    /* 异步 stat/读盘，避免最大 12MB 图片同步读取阻塞主进程事件循环 */
    const st = await fs.promises.stat(p);
    if (st.size > 12 * 1024 * 1024) return { ok: false, error: '图片超过 12MB，请压缩后再识别' };
    const mime = (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg' : ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/webp';
    const raw = await fs.promises.readFile(p);
    const dataUrl = 'data:' + mime + ';base64,' + raw.toString('base64');
    return { ok: true, name: path.basename(p), dataUrl: shrinkDataUrl(dataUrl, { maxDim: 1600 }) };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});

/* 扫描版 PDF 的指定页转 PNG，交给视觉模型；只转缺文字的页，最多 8 页 */
ipcMain.handle('read-pdf-images', async (e, file, pages) => {
  try {
    const p = requireFileCap(String(file || ''), 'PDF');
    if (path.extname(p).toLowerCase() !== '.pdf') return { ok: false, error: '不是 PDF 文件' };
    if (!fs.existsSync(p)) return { ok: false, error: '文件不存在或已被移动' };
    const list = (Array.isArray(pages) ? pages : []).map(Number)
      .filter(function (n) { return n >= 1 && n < 100000; }).slice(0, 8);
    if (!list.length) return { ok: false, error: '没有需要转图的页面' };
    const r = await readPdfPageImages(p, list, 8);
    return { ok: true, pages: r.pages, images: (r.images || []).map(function (im) { return Object.assign({}, im, { dataUrl: shrinkDataUrl(im && im.dataUrl, { maxDim: 1600, forceJpeg: true }) }); }) };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});

/* 串行读取，逐个回传进度，避免多份 OCR 抢占；支持取消（当前文件处理完即停） */
ipcMain.handle('read-docs', async (e, files, opts) => {
  const rawList = (files || []).filter(Boolean);
  const list = [];
  for (const fp0 of rawList) {
    try { list.push(requireFileCap(String(fp0), '文件')); }
    catch (errP) { return { ok: false, error: String(errP.message || errP), files: [] }; }
  }
  const out = [];
  const job = { id: 'read-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), canceled: false };
  const senderId = e.sender.id;
  const previous = readJobs.get(senderId);
  if (previous) previous.canceled = true;   /* 同一窗口重复点识别：先把上一次停掉 */
  readJobs.set(senderId, job);
  const oo = Object.assign({}, opts || {});
  oo.cancelCheck = function () { return job.canceled; };
  try {
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (job.canceled) {
        out.push({ ok: false, path: f, index: i, name: path.basename(f), error: '已取消', canceled: true });
        break;
      }
      let startWarn = '';
      try { const fst = fs.statSync(f); startWarn = bigFileWarning(f, fst.size); } catch (_) { }
      try { e.sender.send('read-docs:progress', { phase: 'start', id: job.id, done: i, total: list.length, index: i, name: path.basename(f), warning: startWarn }); } catch (_) { }
      let r;
      if (!fs.existsSync(f)) r = { ok: false, name: path.basename(f), error: '文件不存在或已被移动' };
      else {
        oo.progress = function (pr) {
          try { e.sender.send('read-docs:progress', Object.assign({}, pr, { id: job.id, index: i, totalFiles: list.length })); } catch (_) { }
        };
        r = await readDoc(f, oo);
      }
      out.push(Object.assign({ path: f, index: i }, r));
      try { e.sender.send('read-docs:progress', { phase: 'done', id: job.id, done: i + 1, total: list.length, index: i, name: r.name, cached: !!r.cached }); } catch (_) { }
      if (r.canceled || job.canceled) break;
    }
    return { ok: true, files: out, canceled: job.canceled, id: job.id };
  } finally {
    if (readJobs.get(senderId) === job) readJobs.delete(senderId);
  }
});

ipcMain.handle('read-docs-cancel', async (e, id) => {
  const job = readJobs.get(e.sender.id);
  if (!job) return { ok: false, error: '没有正在进行的识别' };
  if (id && id !== job.id) return { ok: false, error: '识别任务已更换' };
  job.canceled = true;
  return { ok: true, id: job.id };
});

/* ===== 敏感信息落盘：统一用 Electron safeStorage（Windows 走 DPAPI）加密，明文只留在主进程内存里 ===== */
function writeEncryptedSecret(file, value, origin) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('系统安全存储不可用');
  const enc = safeStorage.encryptString(String(value)).toString('base64');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  /* origin 绑定保存 Key 时的接口地址：避免渲染层改了 base 就把已保存的 Key 带到别的服务器 */
  writeFileAtomic(file, JSON.stringify({ v: 2, data: enc, origin: String(origin || '') }), 'utf8');
}
function readSecretRaw(file) {
  if (!fs.existsSync(file)) return null;
  if (!safeStorage.isEncryptionAvailable()) throw new Error('系统安全存储不可用');
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!j || !j.data) return null;
  return { value: safeStorage.decryptString(Buffer.from(j.data, 'base64')), origin: String(j.origin || '') };
}
function readEncryptedSecret(file) {
  const rec = readSecretRaw(file);
  return rec ? rec.value : '';
}
function readSecretOrigin(file) {
  try {
    if (!fs.existsSync(file)) return '';
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return String((j && j.origin) || '');
  } catch (e) { return ''; }
}

/* ===== 可配置模型（OpenAI 兼容接口）：只发文字，不发文件 ===== */
/* API Key 不写 localStorage、也不回传渲染层：用 Windows DPAPI（Electron safeStorage）加密落盘，
   主进程发请求时自行解密并注入 Authorization 请求头。 */
function aiSecretPath() { return path.join(app.getPath('userData'), 'ai-key.dat'); }
ipcMain.handle('secret-save', async (e, value) => {
  try {
    let raw = value, base = '';
    if (value && typeof value === 'object' && !Array.isArray(value)) { raw = value.value; base = value.base || ''; }
    const s = String(raw == null ? '' : raw);
    if (!s) { try { fs.unlinkSync(aiSecretPath()); } catch (_) { } return { ok: true, cleared: true }; }
    let origin = '';
    if (base) {
      try { origin = parseAiTarget(base).endpointId; }
      catch (errB) { return { ok: false, error: 'API 地址不合法，无法保存 Key：' + String((errB && errB.message) || errB) }; }
    } else {
      origin = readSecretOrigin(aiSecretPath());
    }
    writeEncryptedSecret(aiSecretPath(), s, origin);
    return { ok: true };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});
ipcMain.handle('secret-has', async (e, baseArg) => {
  try {
    const file = aiSecretPath();
    const has = !!readEncryptedSecret(file);
    const rawBase = typeof baseArg === 'string'
      ? baseArg.trim()
      : (baseArg && typeof baseArg === 'object' && !Array.isArray(baseArg) ? String(baseArg.base || '').trim() : '');
    let endpointId = '', invalidBase = false;
    if (has && rawBase) {
      try { endpointId = parseAiTarget(rawBase).endpointId; }
      catch (errBase) { invalidBase = true; }
    }
    const st = SECRET_POLICY.judgeSecretOrigin(has, has ? readSecretOrigin(file) : '', endpointId, invalidBase);
    return { ok: true, has: st.has, match: st.match, reason: st.reason };
  } catch (err) { return { ok: false, has: false, match: false, error: String((err && err.message) || err) }; }
});
ipcMain.handle('secret-clear', async () => {
  try { fs.unlinkSync(aiSecretPath()); } catch (_) { }
  return { ok: true };
});

function cleanAiCfg(cfg) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const mt = parseInt(c.maxTokens, 10);
  return {
    base: String(c.base || '').slice(0, 2048),
    model: String(c.model || '').slice(0, 256),
    key: String(c.key || '').slice(0, 512),
    maxTokens: mt > 0 ? Math.max(256, Math.min(65536, mt)) : 0,
    jsonMode: !!c.jsonMode
  };
}

/* ===== AI 接口准入：只允许公网 HTTPS；本机 Ollama 仅固定 127.0.0.1/localhost:11434/v1 且不带 Key ===== */
const nodeNet = require('net');
function normalizeAiBase(raw) {
  return String(raw || '').trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/+$/, '');
}
function parseAiTarget(raw) {
  const base = normalizeAiBase(raw);
  let u;
  try { u = new URL(base); } catch (e) { throw new Error('API 地址格式不正确，请填写 https:// 开头的接口地址'); }
  if (u.username || u.password) throw new Error('API 地址不能包含用户名或密码');
  if (u.search || u.hash) throw new Error('API 地址不能带查询参数或锚点，请只填到 /v1 这类接口根路径');
  const hostPlain = u.hostname.replace(/^\[|\]$/g, '');
  let localOllama = false;
  if (u.protocol === 'http:') {
    if ((hostPlain === '127.0.0.1' || hostPlain === 'localhost' || hostPlain === '::1') &&
      String(u.port || '') === '11434' && /^\/v1\/?$/i.test(u.pathname)) {
      localOllama = true;
    } else {
      throw new Error('API 地址必须使用 https://；仅本机 Ollama（http://127.0.0.1:11434/v1）例外');
    }
  } else if (u.protocol !== 'https:') {
    throw new Error('API 地址必须以 https:// 开头');
  }
  if (!localOllama) {
    if (!nodeNet.isIP(hostPlain) && netGuard.isLocalHostname(hostPlain)) throw new Error('不允许访问本机或内网接口地址：' + u.hostname);
    if (nodeNet.isIP(hostPlain) && netGuard.isPrivateIp(hostPlain)) throw new Error('不允许访问本机、内网或保留 IP 地址：' + hostPlain);
  }
  const cleanPath = u.pathname.replace(/\/+$/, '');
  const pathName = (cleanPath || '') + '/chat/completions';
  const origin = cleanPath || '';
  const endpointId = u.protocol + '//' + u.host.toLowerCase() + origin;
  return { base: base, url: u, hostPlain: hostPlain, pathName: pathName, endpointId: endpointId, localOllama: localOllama };
}
function httpsPostJson(target, headers, bodyString, signal) {
  return new Promise(function (resolve, reject) {
    let settled = false;
    function done(fn, val) { if (settled) return; settled = true; fn(val); }
    async function run() {
      let pin;
      if (target.localOllama) {
        const hp = target.hostPlain === 'localhost' ? '127.0.0.1' : target.hostPlain;
        pin = { address: hp, family: nodeNet.isIP(hp) || 4 };
      } else {
        pin = await netGuard.resolvePublicHost(target.hostPlain);
      }
      const h2 = Object.assign({}, headers, { 'Content-Length': Buffer.byteLength(bodyString) });
      if (!target.localOllama) h2.Host = target.url.host;
      const opts = {
        host: target.hostPlain,
        port: target.url.port || (target.localOllama ? 11434 : 443),
        path: target.pathName,
        method: 'POST',
        headers: h2,
        /* DNS 解析与真正连接使用同一个公网 IP，防止解析后再次重绑定到内网 */
        lookup: function (hostname, options, cb) {
          var pinOpts = options && typeof options === 'object' ? options : {};
          if (pinOpts.all) { cb(null, [{ address: pin.address, family: pin.family }]); }
          else { cb(null, pin.address, pin.family); }
        },
        rejectUnauthorized: true
      };
      if (!target.localOllama && !nodeNet.isIP(target.hostPlain)) opts.servername = target.hostPlain;
      const lib = target.localOllama ? require('http') : https;
      const req = lib.request(opts, function (res) {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400) {
          res.resume();
          done(reject, new Error('接口地址返回了重定向（HTTP ' + status + '），为避免 API Key 被转发到其他地址，请直接填写最终接口地址'));
          return;
        }
        const chunks = [];
        let total = 0;
        let ended = false;
        res.on('data', function (chunk) {
          if (ended) return;
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += b.length;
          if (total > 2 * 1024 * 1024) {
            ended = true;
            try { req.destroy(); } catch (e0) { }
            done(reject, new Error('模型返回内容过大，已拒绝（只接受 JSON 数据）'));
            return;
          }
          chunks.push(b);
        });
        res.on('end', function () {
          if (ended) return;
          ended = true;
          done(resolve, { status: status, text: Buffer.concat(chunks, total).toString('utf8') });
        });
        res.on('error', function (err) { if (ended) return; ended = true; done(reject, err); });
      });
      req.on('error', function (err) { done(reject, err); });
      if (signal) {
        if (signal.aborted) {
          const ae = new Error('aborted'); ae.name = 'AbortError';
          try { req.destroy(ae); } catch (e0) { }
          return;
        }
        const onAbort = function () {
          const ae = new Error('aborted'); ae.name = 'AbortError';
          try { req.destroy(ae); } catch (e0) { }
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
      req.end(bodyString);
    }
    run().catch(function (err) { done(reject, err); });
  });
}

async function aiChat(cfg, messages, timeoutMs) {
  /* 中转站常给「https://域名/v1」，有人会直接贴完整「…/v1/chat/completions」：
     两种都接受，统一去掉末尾的 /chat/completions，避免拼成双路径。 */
  const base = normalizeAiBase(cfg && cfg.base);
  const target = parseAiTarget(base);
  if (!cfg || !cfg.model) throw new Error('还没填模型名称');
  const headers = { 'Content-Type': 'application/json' };
  /* 渲染层只在用户新输入时带 key；已保存的 key 由主进程从 safeStorage 读取后直接注入请求头。
     已保存的 Key 绑定保存时的接口地址，防止被改 base 带到任意第三方；本机 Ollama 绝不携带 Key。 */
  let apiKey = String((cfg && cfg.key) || '').trim();
  if (target.localOllama) {
    apiKey = '';
  } else if (!apiKey) {
    let savedKey = '';
    try { savedKey = String(readEncryptedSecret(aiSecretPath()) || '').trim(); } catch (e) { savedKey = ''; }
    if (savedKey) {
      const savedOrigin = readSecretOrigin(aiSecretPath());
      if (savedOrigin && savedOrigin !== target.endpointId) {
        throw new Error('已保存的 API Key 仅绑定原接口地址，当前地址不一致；如确认更换服务商，请重新输入 Key 并保存');
      }
      if (!savedOrigin) {
        try { writeEncryptedSecret(aiSecretPath(), savedKey, target.endpointId); } catch (e0) { }
      }
      apiKey = savedKey;
    }
  }
  if (apiKey) headers.Authorization = 'Bearer ' + apiKey;
  const body = { model: cfg.model, messages: messages, temperature: 0, stream: false };
  const mt = parseInt(cfg && cfg.maxTokens, 10);
  if (mt > 0) body.max_tokens = Math.max(256, Math.min(65536, mt));
  if (cfg && cfg.jsonMode) body.response_format = { type: 'json_object' };

  /* 不同厂商/中转站对参数支持不一样：OpenAI 新模型不认 max_tokens，
     要求 max_completion_tokens；Gemini、部分国产模型不认 response_format；
     个别推理模型连 temperature 都不收。遇到明确的参数错误就自动去掉/换名重试，
     不让用户为了一个参数去改接口。 */
  function adaptBody(msg) {
    const low = String(msg || '').toLowerCase();
    const paramErr = /unsupported|not supported|unknown|unrecognized|invalid|extra fields|unexpected|不支持|未知|多余/.test(low);
    if (!paramErr) return false;
    if (body.response_format && /response_format|json_object|json mode|json 模式/.test(low)) {
      delete body.response_format;
      return true;
    }
    if (body.max_tokens && /(?:use|expected|required)[^.]{0,40}max_completion_tokens|max_completion_tokens[^.]{0,40}(?:instead|required)/.test(low)) {
      body.max_completion_tokens = body.max_tokens;
      delete body.max_tokens;
      return true;
    }
    if (body.max_tokens && /(?:use|expected|required)[^.]{0,40}max_output_tokens|max_output_tokens[^.]{0,40}(?:instead|required)/.test(low)) {
      body.max_output_tokens = body.max_tokens;
      delete body.max_tokens;
      return true;
    }
    if (body.max_tokens && /max_tokens/.test(low)) {
      delete body.max_tokens;
      return true;
    }
    if (body.temperature != null && /temperature/.test(low)) {
      delete body.temperature;
      return true;
    }
    if (body.stream != null && /stream/.test(low)) {
      delete body.stream;
      return true;
    }
    return false;
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs || 120000);
  try {
    let lastErr = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      const resp = await httpsPostJson(target, headers, JSON.stringify(body), ac.signal);
      const raw = resp.text;
      if (resp.status < 200 || resp.status >= 300) {
        lastErr = 'HTTP ' + resp.status + '：' + String(raw || '').slice(0, 300);
        /* 只对 400/422 的参数错误重试；401/403/429/5xx 直接报给用户 */
        if ((resp.status === 400 || resp.status === 422) && adaptBody(raw)) continue;
        throw new Error(lastErr);
      }
      if (Buffer.byteLength(raw, 'utf8') > 300000) throw new Error('模型返回内容过大，已拒绝（只接受 JSON 数据）');
      let j;
      try { j = JSON.parse(raw); } catch (e) { throw new Error('接口返回的不是 JSON：' + String(raw).slice(0, 120)); }
      const c = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      if (!c) throw new Error((j && j.error && j.error.message) || '模型没有返回内容');
      return String(c);
    }
    throw new Error(lastErr || '接口参数不被支持');
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('调用超时（' + Math.round((timeoutMs || 120000) / 1000) + ' 秒）');
    throw err;
  } finally { clearTimeout(timer); }
}

ipcMain.handle('ai-test', async (e, cfg) => {
  try {
    const t = Date.now();
    const out = await aiChat(Object.assign(cleanAiCfg(cfg), { jsonMode: false }), [{ role: 'user', content: '只回复两个字：正常' }], 30000);
    return { ok: true, ms: Date.now() - t, reply: String(out).slice(0, 60) };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

ipcMain.handle('ai-chat', async (e, payload) => {
  try {
    const p = payload || {};
    /* 只允许纯文本对话：过滤 tool/function 消息，模型拿不到任何工具或本机能力。
       视觉模式下 content 允许 text / image_url 两种块，图片只收 data:image 且限大小 */
    const msgs = (Array.isArray(p.messages) ? p.messages : []).slice(0, 3).map((m) => {
      const role = (m && (m.role === 'system' || m.role === 'assistant')) ? m.role : 'user';
      if (m && Array.isArray(m.content)) {
        const parts = m.content.slice(0, 4).map((x) => {
          if (!x || typeof x !== 'object') return null;
          if (x.type === 'text') return { type: 'text', text: String(x.text || '').slice(0, 60000) };
          if (x.type === 'image_url') {
            const u = String((x.image_url && x.image_url.url) || '');
            if (!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(u)) return null;
            if (Buffer.byteLength(u, 'utf8') > 16 * 1024 * 1024) return null;
            return { type: 'image_url', image_url: { url: u } };
          }
          return null;
        }).filter(Boolean);
        return { role: role, content: parts };
      }
      return { role: role, content: String((m && m.content) || '').slice(0, 60000) };
    });
    if (!msgs.length) throw new Error('没有可发送的文字');
    const rawTo = Number(p.timeoutMs);
    const safeTimeout = (isFinite(rawTo) && rawTo > 0) ? Math.max(5000, Math.min(600000, Math.round(rawTo))) : 120000;
    const out = await aiChat(cleanAiCfg(p.cfg), msgs, safeTimeout);
    return { ok: true, content: out };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});


const updater = require('./update.js');
const UPDATE_CFG = path.join(app.getPath('userData'), 'update-config.json');
const UPDATE_TOKEN_FILE = path.join(app.getPath('userData'), 'update-token.dat');

function saveUpdateToken(token) {
  const s = String(token == null ? '' : token).trim();
  if (!s) { try { fs.unlinkSync(UPDATE_TOKEN_FILE); } catch (_) { } return; }
  writeEncryptedSecret(UPDATE_TOKEN_FILE, s);
}
function loadUpdateToken() {
  try { return String(readEncryptedSecret(UPDATE_TOKEN_FILE) || '').trim(); } catch (e) { return ''; }
}
function loadUpdateCfg() {
  const c = updater.loadConfig(UPDATE_CFG);
  /* 旧版把 token 明文写在 update-config.json：首次读取时迁到 safeStorage 加密文件并抹掉明文 */
  if (c.token) {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        saveUpdateToken(c.token);
        updater.saveConfig(UPDATE_CFG, { token: '' });
      }
    } catch (e) { /* 迁移失败时本次仍可用旧值，下次再试 */ }
  }
  const stored = loadUpdateToken();
  /* 令牌绑定更新源：旧版本没记 tokenMode 的，按当前来源补记一次；
     切到另一个更新源（gitee↔github）后旧令牌不再附带，避免被发到另一站点 */
  if (stored && !c.tokenMode) {
    c.tokenMode = c.mode;
    try { updater.saveConfig(UPDATE_CFG, { tokenMode: c.mode }); } catch (e) { }
  }
  if (stored && c.tokenMode === c.mode) c.token = stored;
  else if (c.tokenMode && c.tokenMode !== c.mode) c.token = '';
  else if (!c.token) c.token = '';
  return c;
}
const UPDATE_CFG_ALLOW = ['mode', 'owner', 'repo', 'manifestUrl', 'assetPattern', 'branch', 'token'];
function saveUpdateCfg(patch) {
  loadUpdateCfg();   /* 先完成旧版明文 token 迁移，避免后续 saveConfig 合并时把明文又写回去 */
  const clean = {};
  if (patch && typeof patch === 'object') {
    UPDATE_CFG_ALLOW.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(patch, k)) clean[k] = patch[k];
    });
  }
  let tokenAction = null;
  if (Object.prototype.hasOwnProperty.call(clean, 'token')) {
    const t = String(clean.token == null ? '' : clean.token).trim();
    delete clean.token;
    if (t !== '******') tokenAction = t;
  }
  updater.saveConfig(UPDATE_CFG, clean);
  if (tokenAction !== null) {
    if (!tokenAction) {
      saveUpdateToken('');
      try { updater.saveConfig(UPDATE_CFG, { tokenMode: '' }); } catch (e) { }
    } else {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('系统安全存储不可用，未保存访问令牌');
      saveUpdateToken(tokenAction);
      /* 记下令牌属于哪个更新源，之后切换来源不会把旧令牌带过去 */
      try { updater.saveConfig(UPDATE_CFG, { tokenMode: updater.loadConfig(UPDATE_CFG).mode }); } catch (e) { }
    }
  }
}

function appVer() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || app.getVersion(); } catch (e) { return app.getVersion(); }
}

function installDir() {
  if (app.isPackaged) return path.dirname(app.getPath('exe'));
  return path.join(ROOT, '..', 'dist', '\u7eff\u8272\u5efa\u7b51\u81ea\u8bc4\u4f30\u62a5\u544a-win32-x64');
}

function publicCfg() {
  const c = loadUpdateCfg();
  return {
    mode: c.mode, owner: c.owner, repo: c.repo, manifestUrl: c.manifestUrl,
    assetPattern: c.assetPattern, branch: c.branch || 'master',
    hasToken: !!c.token, token: c.token ? '******' : ''
  };
}

let lastUpdateInfo = null;     // 主进程保存最近一次检查到的更新，下载时不信任渲染层传入的 url/sha
let lastDownloaded = null;     // 已下载并通过 sha256 校验的更新包

ipcMain.handle('update:info', async () => ({
  ok: true,
  version: appVer(),
  packaged: app.isPackaged,
  installDir: installDir(),
  cfg: publicCfg()
}));

ipcMain.handle('update:config', async (e, patch) => {
  try {
    if (patch && typeof patch === 'object') saveUpdateCfg(patch);
    return { ok: true, cfg: publicCfg() };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err), cfg: publicCfg() };
  }
});

ipcMain.handle('update:check', async () => {
  try {
    const cur = appVer();
    const info = await updater.checkUpdate(loadUpdateCfg(), cur);
    lastUpdateInfo = (info && info.hasUpdate) ? info : null;
    lastDownloaded = null;
    return { ok: true, info, current: cur };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

let updateBusy = null;
ipcMain.handle('update:download', async (e, info) => {
  if (updateBusy) return { ok: false, error: '当前已有更新任务（' + updateBusy + '）正在进行，请稍候' };
  updateBusy = '下载';
  try {
    const cur = lastUpdateInfo;
    if (!cur || !cur.hasUpdate) return { ok: false, error: '请先检查更新' };
    /* 渲染层只允许确认版本号，实际下载地址与校验值必须来自主进程最近一次检查结果 */
    if (info && info.version && String(info.version) !== String(cur.version)) {
      return { ok: false, error: '更新版本与检查结果不一致，请重新检查更新' };
    }
    const dir = path.join(app.getPath('temp'), 'gb-update');
    const cfg = loadUpdateCfg();
    const sender = e.sender;
    const r = await updater.downloadUpdate(cur, dir, p => {
      if (sender && !sender.isDestroyed()) sender.send('update:progress', p);
    }, cfg);
    lastDownloaded = { file: r.file, sha256: r.sha256, version: cur.version };
    return { ok: true, ...r };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    updateBusy = null;
  }
});

ipcMain.handle('update:apply', async (e, payload) => {
  if (updateBusy) return { ok: false, error: '当前已有更新任务（' + updateBusy + '）正在进行，请稍候' };
  updateBusy = '安装';
  let quitting = false;
  try {
    if (!lastDownloaded || !lastDownloaded.file) return { ok: false, error: '请先下载更新包' };
    if (payload && payload.zipPath && path.resolve(String(payload.zipPath)) !== path.resolve(lastDownloaded.file)) {
      return { ok: false, error: '更新包路径与已下载记录不一致，已拒绝安装' };
    }
    const zipPath = lastDownloaded.file;
    const tmpRoot = path.join(app.getPath('temp'), 'gb-update');
    if (!zipPath.startsWith(tmpRoot + path.sep)) return { ok: false, error: '更新包路径非法' };
    if (!fs.existsSync(zipPath)) return { ok: false, error: '安装包不存在' };
    /* 安装前再校验一次，防止下载后被替换 */
    let digest = '';
    try { digest = (await updater.sha256File(zipPath)).toLowerCase(); } catch (err) { return { ok: false, error: '无法读取安装包' }; }
    if (digest !== String(lastDownloaded.sha256 || '').toLowerCase()) {
      return { ok: false, error: '安装包 sha256 校验失败，请重新下载' };
    }
    /* 安装目录不可写时批处理会 robocopy 失败再回滚，用户只看到“没更新”。
       提前探一次，把“需要管理员身份”说清楚。 */
    const dstDir = installDir();
    try { fs.accessSync(dstDir, fs.constants.W_OK); }
    catch (err) { return { ok: false, error: '安装目录不可写：' + dstDir + '\n请用管理员身份重新打开程序后再更新。' }; }
    const backupRoot = path.join(app.getPath('userData'), 'update-backups');
    const exeName = app.isPackaged ? path.basename(app.getPath('exe')) : '';
    const r = updater.applyUpdate(zipPath, installDir(), { backupRoot, waitPid: process.pid, exeName });
    wins.forEach(w => { w.__closing = true; });   /* 更新替换时不再弹退出确认 */
    quitting = true;
    setTimeout(() => { app.quit(); }, 400);
    return { ok: true, backup: r.backup };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (!quitting) updateBusy = null;
  }
});

ipcMain.handle('update:publish', async (e, { version, notes, skipBuild }) => {
  if (updateBusy) return { ok: false, error: '当前已有更新任务（' + updateBusy + '）正在进行，请稍候' };
  updateBusy = '发布';
  try {
    if (app.isPackaged) return { ok: false, error: '一键发布只能在开发目录（\u542f\u52a8.bat）里使用' };
    const cfg = loadUpdateCfg();
    const sender = e.sender;
    const r = await updater.publishUpdate(cfg, {
      version, notes, skipBuild: !!skipBuild, desktopDir: ROOT
    }, line => { if (sender && !sender.isDestroyed()) sender.send('update:log', line); });
    return { ok: true, ...r };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    updateBusy = null;
  }
});

