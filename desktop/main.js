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
const EXPORT_UTIL = require('./export-util.js');
const EXPORT_LOCK = require('./export-lock.js');
const TEMPLATE_STORE = require('./template-store.js');
const TEMPLATE_ENGINE = require('./template-engine.js');
const { writeFileAtomicSync: writeFileAtomic } = require('./atomic-write.js');

function activeExportTemplate(kind) {
  try { return TEMPLATE_STORE.getActiveTemplate(app.getPath('userData'), kind); }
  catch (e) { return { id: 'builtin', name: '内置模板', builtin: true }; }
}

const ROOT = __dirname;
/* 开发时直接读根目录的 app；打包时 build.js 会把根 app 临时复制到 desktop/app 并打入 asar，
   打包结束后自动清理，仓库不再保留 desktop/app 副本。 */
const APP_DIR = app.isPackaged ? path.join(ROOT, 'app') : path.join(ROOT, '..', 'app');
/* 报告文件体积上限：打开、恢复备份、自动备份、自动存档共用同一个值。
   以前是 60 / 80 / 120MB 三套，一份 100MB 的报告能存能备份，却打不开也恢复不了。 */
const MAX_REPORT_FILE = 120 * 1024 * 1024;
const MAX_TEXT_FILE = MAX_REPORT_FILE;   /* .gbr / 备份等文本文件上限 */
const ICON = path.join(ROOT, 'build', 'icon.ico');
const SMOKE = process.env.GB_SMOKE || '';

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

let win = null;                 /* 主窗口（界面记忆、更新只针对它） */
const wins = new Set();         /* 所有窗口 */
let winSeq = 0;                 /* 窗口序号（也用于新窗口的独立分区） */
let primaryAssigned = false;    /* 第一个窗口才是主窗口；主窗口关掉后新开的副窗口不能篡夺界面记忆 */
const pendingContent = new Map(); /* 新窗口待载入的文件内容（拿不到路径时用） */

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

/* ===== 跨窗口文件占用锁 + 保存前 mtime 校验 =====
   openFileLocks: 规范化路径 -> { wid, path, mtimeMs, size }；windowFileLocks: 窗口 webContents.id -> Set(路径键)。
   同一文件同时只允许一个窗口持有；保存时若文件被外部程序改过，拒绝覆盖并提示另存为或重新打开。 */
const openFileLocks = new Map();
const windowFileLocks = new Map();
function lockOwnerKey(wid) { return wid; }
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
function claimOpenFile(wid, abs) {
  const key = normPathKey(abs);
  const cur = openFileLocks.get(key);
  if (cur && cur.wid !== wid) {
    return { ok: false, conflict: true, error: '该文件已在另一个窗口打开：' + path.basename(abs) + '，请先关闭那个窗口中的标签后再打开' };
  }
  let st = null;
  try { st = fs.statSync(abs); } catch (e) { }
  openFileLocks.set(key, { wid: wid, path: path.resolve(abs), mtimeMs: st ? st.mtimeMs : null, size: st ? st.size : null });
  let set = windowFileLocks.get(wid);
  if (!set) { set = new Set(); windowFileLocks.set(wid, set); }
  set.add(key);
  return { ok: true, key: key };
}
function syncWindowFiles(wid, openPaths, currentTarget) {
  const desired = new Set();
  (Array.isArray(openPaths) ? openPaths : []).forEach(function (p) {
    if (!p || typeof p !== 'string') return;
    try { desired.add(normPathKey(assertLocalPath(p, '文件'))); } catch (e) { }
  });
  if (currentTarget) desired.add(normPathKey(currentTarget));
  for (const k of desired) {
    const cur = openFileLocks.get(k);
    if (cur && cur.wid !== wid) {
      return { ok: false, conflict: true, error: '该文件已在另一个窗口打开：' + (cur.path ? path.basename(cur.path) : k) + '，请先关闭那个窗口中的标签' };
    }
  }
  const old = windowFileLocks.get(wid) || new Set();
  old.forEach(function (k) {
    if (desired.has(k)) return;
    const cur = openFileLocks.get(k);
    if (cur && cur.wid === wid) openFileLocks.delete(k);
  });
  desired.forEach(function (k) {
    const cur = openFileLocks.get(k);
    if (!cur) {
      let st = null;
      try { st = fs.statSync(k); } catch (e) { }
      openFileLocks.set(k, { wid: wid, path: k, mtimeMs: st ? st.mtimeMs : null, size: st ? st.size : null });
    }
  });
  windowFileLocks.set(wid, desired);
  return { ok: true };
}

/* ===== 窗口清单：界面上的切换条靠它 ===== */
function winList() {
  const list = [];
  wins.forEach((w) => {
    if (!w || w.isDestroyed()) return;
    list.push({
      id: w.__wid || 0,
      label: w.__label || '未命名报告',
      file: w.__file || '',
      primary: !!w.__rememberUi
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

/* ===== 界面记忆：上次停留在哪一页、滚到哪、窗口多大 ===== */
function uiStatePath() { return path.join(app.getPath('userData'), 'ui-state.json'); }
function readUiState() {
  try { return JSON.parse(fs.readFileSync(uiStatePath(), 'utf8')) || {}; } catch (e) { return {}; }
}
function writeUiState(patch, target) {
  const st = readUiState() || {};
  if (patch && typeof patch === 'object') {
    if (typeof patch.hash === 'string') st.hash = patch.hash;
    if (typeof patch.scroll === 'number' && isFinite(patch.scroll)) st.scroll = Math.round(patch.scroll);
    if (typeof patch.file === 'string') st.file = patch.file;
  }
  try {
    const w = (target && !target.isDestroyed()) ? target : win;
    if (w && !w.isDestroyed()) {
      st.bounds = w.getNormalBounds ? w.getNormalBounds() : w.getBounds();
      st.maximized = w.isMaximized();
    }
  } catch (e) { }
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

/* opts: { file: 启动即打开的 .gbr, partition: 独立会话分区（多窗口互不覆盖数据） } */
function createWindow(opts) {
  opts = opts || {};
  const isPrimary = !primaryAssigned && !opts.partition;
  if (isPrimary) primaryAssigned = true;
  const saved = isPrimary ? readUiState() : {};
  const b = isPrimary ? validBounds(saved.bounds) : null;
  const wid = ++winSeq;
  /* 副窗口用一次性内存分区：每个窗口独一份 localStorage，应用重启/重开窗口也不会
     复用上次残留的旧持久分区数据。需要持久化的只有主窗口（默认 default 分区）。 */
  const partition = opts.partition ? (opts.partition === true ? 'gbw-' + process.pid + '-' + wid + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex') : opts.partition) : '';
  const w = new BrowserWindow({
    width: b ? b.width : 1440,
    height: b ? b.height : 960,
    ...(b ? { x: b.x, y: b.y } : {}),
    minWidth: 1080,
    minHeight: 680,
    title: '绿色建筑自评估报告',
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
      ...(partition ? { partition: partition } : {})
    }
  });

  /* 副窗口用独立分区，词典要单独注入，否则 COP/APF 会满屏波浪线 */
  try {
    const sesW = w.webContents.session;
    sesW.setSpellCheckerLanguages(['en-US']);
    ['COP', 'IPLV', 'APF', 'SCOP', 'VRF', 'VRV', 'GB', 'kW', 'LSJZ'].forEach(function (x) { sesW.addWordToSpellCheckerDictionary(x); });
  } catch (e) { }

  w.__rememberUi = isPrimary;
  w.__isPrimary = isPrimary;
  w.__closing = false;
  w.__wid = wid;
  w.__wcId = w.webContents.id;
  w.__label = '';
  w.__file = '';
  if (opts.content) pendingContent.set(wid, { name: opts.name || '', content: opts.content });
  wins.add(w);
  if (isPrimary) win = w;
  broadcastWins();

  if (opts.file) w.loadFile(path.join(APP_DIR, 'index.html'), { query: { open: opts.file } });
  else w.loadFile(path.join(APP_DIR, 'index.html'));

  // 标题由页面设置（显示当前文件名），此处不再拦截

  w.once('ready-to-show', () => {
    w.show();
    if (saved.maximized) { try { w.maximize(); } catch (e) { } }
    if (SMOKE) runSmoke();
  });
  w.webContents.on('did-finish-load', () => broadcastWins());

  /* 关闭时先问：要不要保存（主窗口记界面，其他窗口只存文件） */
  w.__unresponsive = false;
  w.__askCloseAt = 0;
  w.__askCloseAcked = false;
  w.__closeWatch = null;
  function clearCloseWatch() {
    if (w.__closeWatch) { clearTimeout(w.__closeWatch); w.__closeWatch = null; }
  }
  w.__clearCloseWatch = clearCloseWatch;
  w.on('close', (e) => {
    if (w.__closing || SMOKE) return;
    if (w.webContents.isDestroyed() || w.webContents.isLoading() || w.__unresponsive) {
      w.__closing = true;
      return;
    }
    /* 只有渲染进程真的崩了/无响应才允许直接关；不再按 1.5 秒强关，
       否则用户思考超过 1.5 秒再点关闭就会绕过保存弹窗丢数据 */
    e.preventDefault();
    if (!w.__askCloseAcked) {
      w.__askCloseAt = Date.now();
      w.webContents.send('app:ask-close', { primary: !!w.__rememberUi });
      /* 渲染进程卡死时连 close-ack 都不会发；4 秒内没收到确认说明弹窗根本没出来，
         强制销毁窗口，避免窗口永远关不掉。收到 ack 后由用户慢慢选，不设超时。 */
      if (!w.__closeWatch) {
        w.__closeWatch = setTimeout(function () {
          w.__closeWatch = null;
          if (w.isDestroyed() || w.__closing || w.__askCloseAcked) return;
          w.__closing = true;
          try { w.destroy(); } catch (err) { }
        }, 4000);
      }
    }
  });

  /* 页面崩了或无响应时允许直接关窗 */
  w.webContents.on('render-process-gone', (ev, details) => {
    const wasClosing = !!w.__closing;
    w.__closing = true;
    if (!wasClosing) {
      try {
        logFatal('render-process-gone', new Error(JSON.stringify(details || {})));
      } catch (e) { }
    }
  });
  w.webContents.on('unresponsive', () => { w.__unresponsive = true; });
  w.webContents.on('responsive', () => { w.__unresponsive = false; });

  // 外部链接交给系统浏览器；仅允许加载本应用 index.html，防止拖放任意本地文件覆盖应用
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
    try { releaseWindowLocks(w.__wcId); } catch (eLock) { }
    if (w.__wid != null) pendingContent.delete(w.__wid);
    if (win === w) win = null;
    /* 主窗口关掉后要让位：否则这个进程里再开的窗口永远拿不到主进程自动存档和界面记忆，
       自动存档会一直退回临时内存。 */
    if (w.__isPrimary) primaryAssigned = false;
    broadcastWins();
  });
  return w;
}

/* 新开一个独立窗口（各自独立的本地数据，互不覆盖） */
function openNewWindow(file) {
  return createWindow({ file: file || '', partition: true });
}

/* 命令行 / 双击 .gbr 打开：启动前收到的路径先缓存，窗口就绪后由渲染层按 ?open= 接管 */
let pendingOpenFile = '';
let bootReady = false;
function handleOpenFileEvent(filePath) {
  let fp = '';
  try { fp = pickOpenFileArg(['', filePath], path.dirname(String(filePath || ''))); } catch (e) { fp = ''; }
  if (!fp) return;
  if (!bootReady) { pendingOpenFile = fp; return; }
  openNewWindow(fp);
}

/* 在新窗口里打开一份报告（先选文件） */
async function openInNewWindow() {
  const cur = anyWin();
  const r = await dialog.showOpenDialog(cur || undefined, {
    title: '在新窗口打开报告数据',
    properties: ['openFile'],
    filters: [{ name: '绿建自评估数据', extensions: ['gbr', 'json'] }]
  });
  if (r.canceled || !r.filePaths.length) return;
  openNewWindow(r.filePaths[0]);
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
        { label: '导入历史报告（.docx / .pdf）…', click: () => send('menu:importReport') },
        { label: '从自动备份恢复…', click: () => send('menu:help') },
        { label: '导出报告…（自评估 / 绿建专篇 / 审查报告）', accelerator: 'CmdOrCtrl+E', click: () => send('menu:report') },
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
          click: () => dialog.showMessageBox(BrowserWindow.getFocusedWindow() || win, {
            type: 'info',
            title: '关于',
            message: '绿色建筑自评估报告生成系统 v' + appVer(),
            detail: '依据《绿色建筑评价标准》GB/T 50378-2019（2024年版）\n' +
              '预评价阶段自评估报告 · 117 条条文全覆盖\n\n' +
              '数据仅保存在本机（用户数据目录），不会上传。',
            buttons: ['确定']
          })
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
    let target = filePath;
    if (!target) {
      const r = await dialog.showSaveDialog(winOf(e), {
        title: '保存报告数据',
        defaultPath: path.join(app.getPath('documents'), '绿色建筑自评估.gbr'),
        filters: [{ name: '绿建自评估数据', extensions: ['gbr'] }]
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      target = r.filePath;
    }
    try { target = assertSafeReportTarget(target); }
    catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    /* 另存为不能绑定到另一个标签或其他窗口已经打开的文件，避免两处互相覆盖 */
    const normOpenPath = p => normPathKey(p);
    const targetKey = normOpenPath(target);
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
      try { st0 = fs.statSync(target); } catch (errS) { st0 = null; }
      if (!st0 || !st0.isFile() || st0.mtimeMs !== held.mtimeMs || st0.size !== held.size) {
        return { ok: false, stale: true, path: target, error: '文件已被其他程序或窗口修改，为避免覆盖他人改动已取消保存；请重新打开该文件，或使用“另存为”保存到新文件名' };
      }
    }
    if (Array.isArray(openPaths)) {
      const sync = syncWindowFiles(wid, openPaths, target);
      if (!sync.ok) return { ok: false, conflict: true, path: target, error: sync.error };
    }
    /* 覆盖已有 .gbr 前先把旧版本存进本机自动备份；备份失败不阻断正常保存 */
    try { STABILITY.createBackup(backupDirPath(), target, { maxBytes: MAX_REPORT_FILE }); }
    catch (errBak) { try { logFatal('auto-backup', errBak); } catch (eBak) { } }
    writeFileAtomic(target, content, 'utf8');
    let stAfter = null;
    try { stAfter = fs.statSync(target); } catch (eS) { }
    const set = windowFileLocks.get(wid) || new Set();
    set.add(targetKey);
    windowFileLocks.set(wid, set);
    openFileLocks.set(targetKey, { wid: wid, path: target, mtimeMs: stAfter ? stAfter.mtimeMs : null, size: stAfter ? stAfter.size : null });
    return { ok: true, path: target };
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

/* ===== .gbr 自动备份：查看最近备份 / 恢复为副本（不直接覆盖当前打开的文件） ===== */
ipcMain.handle('backup:list', async () => {
  try {
    const dir = backupDirPath();
    try { STABILITY.compactBackups(dir); } catch (e0) { }
    return { ok: true, dir: dir, items: STABILITY.listBackups(dir) };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err), items: [] };
  }
});
ipcMain.handle('backup:open-dir', async (e, payload) => {
  try {
    const dir = backupDirPath();
    STABILITY.ensureDir(dir);
    const id = String((payload && payload.id) || '');
    if (id) {
      const fp = STABILITY.backupFilePath(dir, id);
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
    const rd = STABILITY.readBackup(backupDirPath(), id, { maxBytes: MAX_REPORT_FILE });
    if (!rd.ok) return { ok: false, error: rd.error || '读取备份失败' };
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
    const key = normPathKey(target);
    const held = openFileLocks.get(key);
    if (held && held.wid !== e.sender.id) return { ok: false, conflict: true, error: '该文件已在另一个窗口打开，请换一个文件名恢复，或先关闭那个窗口' };
    if (Array.isArray(payload && payload.openPaths) && payload.openPaths.some(p => p && normPathKey(p) === key)) {
      return { ok: false, conflict: true, error: '该文件正在软件中打开，请换一个文件名恢复，或先关闭那个标签' };
    }
    try { if (fs.existsSync(target)) STABILITY.createBackup(backupDirPath(), target, { maxBytes: MAX_REPORT_FILE }); } catch (e2) { }
    writeFileAtomic(target, rd.content, 'utf8');
    let stR = null; try { stR = fs.statSync(target); } catch (eR) { }
    const setR = windowFileLocks.get(e.sender.id) || new Set();
    setR.add(key); windowFileLocks.set(e.sender.id, setR);
    openFileLocks.set(key, { wid: e.sender.id, path: target, mtimeMs: stR ? stR.mtimeMs : null, size: stR ? stR.size : null });
    return { ok: true, path: target, content: rd.content };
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
    const st = fs.statSync(abs);
    if (st.size > MAX_TEXT_FILE) return { ok: false, error: '文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB），请确认选的是报告数据而不是其他大文件' };
    const cl = claimOpenFile(e.sender.id, abs);
    if (!cl.ok) return cl;
    return { ok: true, path: abs, content: fs.readFileSync(abs, 'utf8') };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 按路径读一份报告（拖拽 / 新窗口带文件启动） */
ipcMain.handle('file:read', async (e, filePath) => {
  try {
    if (!filePath || typeof filePath !== 'string') return { ok: false, error: '文件不存在或已被移动' };
    let abs;
    try { abs = assertLocalPath(filePath, '报告'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (!/\.(gbr|json)$/i.test(abs)) return { ok: false, error: '仅支持读取 .gbr 或 .json 报告文件' };
    if (!fs.existsSync(abs)) return { ok: false, error: '文件不存在或已被移动' };
    const st = fs.statSync(abs);
    if (!st.isFile()) return { ok: false, error: '目标不是有效文件' };
    if (st.size > MAX_TEXT_FILE) return { ok: false, error: '文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' };
    const cl = claimOpenFile(e.sender.id, abs);
    if (!cl.ok) return cl;
    return { ok: true, path: abs, name: path.basename(abs), content: fs.readFileSync(abs, 'utf8') };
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
    if (keep && w.__rememberUi) writeUiState(payload.state || {}, w);
    else if (payload && payload.forget && w.__rememberUi) {
      /* “不保存”只把下次停留页重置回总览；窗口大小/位置记忆要保留（不再整份删掉 ui-state.json） */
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
    if (w.__clearCloseWatch) w.__clearCloseWatch();
  }
});

/* 用户点了“取消”：清掉强关计时与确认标记，下次关闭重新走确认 */
ipcMain.on('app:close-cancel', (e) => {
  const w = winOf(e);
  if (w && !w.isDestroyed()) {
    w.__askCloseAt = 0;
    w.__askCloseAcked = false;
    if (w.__clearCloseWatch) w.__clearCloseWatch();
  }
});

/* Ctrl+W 在只剩最后一个标签时请求关闭当前窗口：走正常 close 事件与保存询问流程 */
ipcMain.on('win:request-close', (e) => {
  const w = winOf(e);
  if (w && !w.isDestroyed()) w.close();
});

/* 只有主窗口参与“上次界面”记忆 */
ipcMain.handle('ui-state:get', async (e) => {
  const w = winOf(e);
  if (!w || !w.__rememberUi) return null;
  return readUiState();
});
ipcMain.handle('ui-state:set', async (e, patch) => {
  const w = winOf(e);
  if (!w || !w.__rememberUi) return { ok: false };
  const ok = writeUiState(patch || {}, w);
  return { ok: ok, path: uiStatePath() };
});

/* ===== 本机自动存档：主窗口写主进程文件，不受 localStorage 5MB 配额限制 =====
   副窗口（独立内存分区）返回 local:true，继续用各自的 localStorage；临时/无记忆窗口同理。
   v2 按标签拆文件保存：每次只重写改动过的标签正文，其余标签只更新很小的 manifest。 */
const AUTOSAVE_MAX = 120 * 1024 * 1024;
const AUTOSAVE_DOC_ID = /^[A-Za-z0-9_-]{1,80}$/;
function autosavePath() { return path.join(app.getPath('userData'), 'autosave.json'); }
function autosaveV2Dir() { return path.join(app.getPath('userData'), 'autosave-v2'); }
function autosaveV2ManifestPath() { return path.join(autosaveV2Dir(), 'manifest.json'); }
function autosaveV2DocsDir() { return path.join(autosaveV2Dir(), 'docs'); }
function autosaveV2DocPath(id) { return path.join(autosaveV2DocsDir(), String(id) + '.json'); }
function readAutosaveV2Manifest() {
  try {
    const j = JSON.parse(fs.readFileSync(autosaveV2ManifestPath(), 'utf8'));
    if (!j || j.v !== 2 || !Array.isArray(j.order) || !j.meta || typeof j.meta !== 'object') return null;
    return j;
  } catch (e) { return null; }
}
function readAutosaveV2() {
  const m = readAutosaveV2Manifest();
  if (!m) return null;
  try {
    const docs = [];
    let total = 0;
    for (const id of m.order) {
      if (!AUTOSAVE_DOC_ID.test(String(id || ''))) continue;
      const p = autosaveV2DocPath(id);
      let sz = 0;
      try {
        const st = fs.statSync(p);
        if (!st.isFile()) continue;
        sz = st.size;
      } catch (_) { continue; }
      total += sz;
      if (total > AUTOSAVE_MAX) return null;
      let body = '';
      try { body = fs.readFileSync(p, 'utf8'); } catch (_) { continue; }
      const mi = (m.meta && m.meta[id]) || {};
      docs.push({
        id: id, body: body,
        sig: typeof mi.sig === 'string' ? mi.sig : '',
        hash: (typeof mi.hash === 'string' && /^#\//.test(mi.hash)) ? mi.hash : '#/',
        scroll: (typeof mi.scroll === 'number' && isFinite(mi.scroll)) ? Math.max(0, Math.round(mi.scroll)) : 0
      });
    }
    if (!docs.length) return null;
    let active = 0;
    if (m.activeId) {
      const ai = docs.findIndex(function (d) { return d.id === m.activeId; });
      if (ai >= 0) active = ai;
    } else {
      active = Math.max(0, Math.min(docs.length - 1, parseInt(m.active, 10) || 0));
    }
    return { ok: true, format: 2, active: active, docs: docs };
  } catch (e) { return null; }
}
ipcMain.handle('autosave:get', async (e) => {
  const w = winOf(e);
  if (!w || !w.__rememberUi) return { ok: false, local: true };
  const v2 = readAutosaveV2();
  if (v2) return v2;
  try {
    const f = autosavePath();
    if (!fs.existsSync(f)) return { ok: true, format: 1, content: '' };
    if (fs.statSync(f).size > AUTOSAVE_MAX) return { ok: false, error: '自动存档超过 120MB 上限，已跳过读取' };
    return { ok: true, format: 1, content: fs.readFileSync(f, 'utf8') };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
/* 数据异常时的自救：清掉主进程这边全部自动存档（v2 目录 + 旧版整份文件），
   渲染层的 localStorage 由页面自己清。只动自动存档，不碰用户的 .gbr 和备份。 */
ipcMain.handle('autosave:clear', async () => {
  try {
    try { fs.rmSync(autosaveV2Dir(), { recursive: true, force: true }); } catch (e1) { }
    try { if (fs.existsSync(autosavePath())) fs.rmSync(autosavePath(), { force: true }); } catch (e2) { }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
/* 增量保存：changed 里只带改过的标签正文，manifest 只记录小元数据 */
ipcMain.handle('autosave:patch', async (e, patch) => {
  const w = winOf(e);
  if (!w || !w.__rememberUi) return { ok: false, local: true };
  try {
    if (!patch || typeof patch !== 'object') return { ok: false, error: '自动存档数据无效' };
    const order = (Array.isArray(patch.order) ? patch.order : []).map(function (x) { return String(x || ''); });
    if (!order.length) return { ok: false, error: '自动存档没有报告' };
    const seen = new Set();
    for (const id of order) {
      if (!AUTOSAVE_DOC_ID.test(id) || seen.has(id)) return { ok: false, error: '自动存档标签编号无效' };
      seen.add(id);
    }
    const old = readAutosaveV2Manifest() || { v: 2, active: 0, order: [], meta: {} };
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
        const fp = autosaveV2DocPath(id);
        if (!fs.existsSync(fp)) return { ok: false, error: '自动存档标签数据缺失' };
        size = fs.statSync(fp).size;
      }
      total += size;
      meta[id] = {
        sig: typeof mi.sig === 'string' ? mi.sig : (oldMi.sig || ''),
        hash: (typeof mi.hash === 'string' && /^#\//.test(mi.hash)) ? mi.hash : (oldMi.hash || '#/'),
        scroll: (typeof mi.scroll === 'number' && isFinite(mi.scroll)) ? Math.max(0, Math.round(mi.scroll)) : (oldMi.scroll || 0),
        size: size,
        updatedAt: Date.now()
      };
    }
    if (total > AUTOSAVE_MAX) return { ok: false, error: '自动存档超过 120MB 上限' };
    const dir = autosaveV2DocsDir();
    fs.mkdirSync(dir, { recursive: true });
    changed.forEach(function (body, id) {
      writeFileAtomic(autosaveV2DocPath(id), body, 'utf8');
    });
    const active = Math.max(0, Math.min(order.length - 1, parseInt(patch.active, 10) || 0));
    const manifest = { v: 2, active: active, activeId: order[active], order: order, meta: meta, savedAt: new Date().toISOString() };
    writeFileAtomic(autosaveV2ManifestPath(), JSON.stringify(manifest), 'utf8');
    /* 删掉已经不在标签列表里的旧正文文件 */
    try {
      fs.readdirSync(dir).forEach(function (n) {
        const m = /^([A-Za-z0-9_-]+)\.json$/.exec(n);
        if (m && !seen.has(m[1])) { try { fs.unlinkSync(path.join(dir, n)); } catch (_) { } }
      });
    } catch (_) { }
    /* v2 成功后清掉旧版整份存档，避免下次误读旧数据 */
    try { fs.unlinkSync(autosavePath()); } catch (_) { }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});
ipcMain.handle('autosave:set', async (e, content) => {
  const w = winOf(e);
  if (!w || !w.__rememberUi) return { ok: false, local: true };
  const s = String(content == null ? '' : content);
  if (Buffer.byteLength(s, 'utf8') > AUTOSAVE_MAX) return { ok: false, error: '自动存档超过 120MB 上限' };
  try { writeFileAtomic(autosavePath(), s, 'utf8'); return { ok: true }; }
  catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});

/* ===== 多窗口：清单 / 切换 / 新窗口打开 ===== */
ipcMain.handle('win:query', async (e) => {
  const w = winOf(e);
  return { self: w ? w.__wid : 0, list: winList() };
});
ipcMain.on('win:label', (e, p) => {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return;
  const label = (p && p.label) ? String(p.label).slice(0, 40) : '未命名报告';
  const file = (p && p.file) ? String(p.file) : '';
  if (w.__label === label && w.__file === file) return;
  w.__label = label;
  w.__file = file;
  broadcastWins();
});
ipcMain.handle('win:focus', async (e, id) => {
  const t = winById(id);
  if (!t) return { ok: false };
  try {
    if (t.isMinimized()) t.restore();
    t.show();
    t.focus();
  } catch (err) { }
  return { ok: true };
});
ipcMain.handle('win:open-new', async (e, filePath) => {
  let fp = '';
  if (filePath) {
    try { fp = assertLocalPath(String(filePath), '文件'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (!/\.(gbr|json)$/i.test(fp)) return { ok: false, error: '仅支持在新窗口打开 .gbr 或 .json 报告文件' };
  }
  openNewWindow(fp);
  return { ok: true };
});
/* 拿不到文件路径（浏览器 File 对象）时：把内容交给新窗口载入 */
ipcMain.handle('win:open-new-content', async (e, { name, content } = {}) => {
  if (typeof content !== 'string' || !content) return { ok: false, error: '内容为空' };
  createWindow({ content: content, name: name || '', partition: true });
  return { ok: true };
});
/* 新窗口启动时取走待载入内容，取完即删 */
ipcMain.handle('win:bootstrap', async (e) => {
  const w = winOf(e);
  if (!w || w.isDestroyed()) return { ok: false };
  const hit = pendingContent.get(w.__wid);
  if (!hit) return { ok: false };
  pendingContent.delete(w.__wid);
  return { ok: true, name: hit.name, content: hit.content };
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
ipcMain.handle('tpl:list', async () => {
  try { return TEMPLATE_STORE.listAll(app.getPath('userData')); }
  catch (err) { return { ok: false, error: String(err.message || err) }; }
});
ipcMain.handle('tpl:upload', async (e, { kind, cfg, aiChoice } = {}) => {
  try {
    const def = TEMPLATE_STORE.KIND_DEFS[kind];
    if (!def) return { ok: false, error: '未知的模板类型' };
    const r = await dialog.showOpenDialog(winOf(e), {
      title: '上传' + def.label + '模板',
      defaultPath: app.getPath('documents'),
      properties: ['openFile'],
      filters: [{ name: 'Word 模板', extensions: ['docx'] }]
    });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
    const userData = app.getPath('userData');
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
ipcMain.handle('tpl:remap', async (_e, { kind, id, cfg, aiChoice } = {}) => {
  try {
    if (aiChoice !== 'model') return { ok: false, error: '未确认调用模型补漏' };
    const userData = app.getPath('userData');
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
ipcMain.handle('tpl:set-active', async (_e, { kind, id } = {}) => {
  try {
    const res = TEMPLATE_STORE.setActive(app.getPath('userData'), kind, id);
    res.templateList = TEMPLATE_STORE.listTemplates(app.getPath('userData'), kind);
    return res;
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
ipcMain.handle('tpl:remove', async (_e, { kind, id } = {}) => {
  try {
    const res = TEMPLATE_STORE.removeTemplate(app.getPath('userData'), kind, id);
    res.templateList = TEMPLATE_STORE.listTemplates(app.getPath('userData'), kind);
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

async function preflightExportTarget(e, target, batch) {
  let out = path.resolve(String(target || ''));
  if (!target) return { ok: false, error: '导出路径无效' };
  for (let guard = 0; guard < 50; guard++) {
    const lock = EXPORT_LOCK.detectDocxLock(out);
    if (!lock.locked) return { ok: true, target: out };
    const choice = await askOccupiedChoice(e, out, lock, !!batch);
    if (choice === 'cancel') return { ok: false, canceled: true };
    if (choice === 'rename') { out = EXPORT_LOCK.safeUniqueTarget(out); continue; }
  }
  return { ok: false, error: '多次重试仍未成功写入文件，请关闭占用程序后再试' };
}

function makeExportStageDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gb-export-'));
}

function cleanupExportStageDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
}

/* 单份报告导出：先生成到临时文件，再按占用提示提交到最终路径。writeStage(stagePath) 返回附加元数据。 */
async function exportStagedSingle(e, target, writeStage) {
  const pre = await preflightExportTarget(e, target, false);
  if (!pre.ok) return pre;
  const stageDir = makeExportStageDir();
  const stage = path.join(stageDir, 'out.docx');
  try {
    const meta = await writeStage(stage) || {};
    const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(pre.target, function () { return fs.readFileSync(stage); }, {
      prompt: function (outPath, info) { return askOccupiedChoice(e, outPath, info, false); },
      write: function (outPath, buf) { writeFileAtomic(outPath, buf); }
    });
    if (!picked.ok) return picked;
    return Object.assign({}, meta, { ok: true, path: picked.path, dir: path.dirname(picked.path) });
  } finally {
    cleanupExportStageDir(stageDir);
  }
}

/* 已生成好的 Buffer 导出（体检清单/证明材料汇总表）：占用重试或改名时不重新生成文档。 */
async function exportBufferWithOccupancy(e, target, buf) {
  const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(target, buf, {
    prompt: function (outPath, info) { return askOccupiedChoice(e, outPath, info, false); }
  });
  if (!picked.ok) return picked;
  return { ok: true, path: picked.path, dir: path.dirname(picked.path) };
}

ipcMain.handle('export:open-file', async (_e, { path: fp } = {}) => {
  try {
    const abs = assertLocalPath(String(fp || ''), '文档');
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
    const abs = assertLocalPath(String(dir || ''), '文件夹');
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
    const active = activeExportTemplate('self');
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'template.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) return { ok: false, error: active.builtin ? '模板文件缺失（assets/template.docx）' : '当前自评估模板文件缺失' };
    const r = await dialog.showSaveDialog(winOf(e), {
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

/* 按深圳市绿色专篇模板导出 .docx（只填项目概况、五（一）～（三）绿色建筑部分） */
ipcMain.handle('export-shenzhen', async (e, { data, fileName, semantic }) => {
  try {
    const active = activeExportTemplate('shenzhen');
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'shenzhen-zhuangpian.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) return { ok: false, error: active.builtin ? '模板文件缺失（assets/shenzhen-zhuangpian.docx）' : '当前绿色专篇模板文件缺失' };
    const r = await dialog.showSaveDialog(winOf(e), {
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
    const active = activeExportTemplate('review');
    const tpl = active.builtin ? path.join(ROOT, 'assets', 'green-review-report.docx') : active.path;
    if (!tpl || !fs.existsSync(tpl)) return { ok: false, error: active.builtin ? '模板文件缺失（assets/green-review-report.docx）' : '当前审查报告模板文件缺失' };
    const r = await dialog.showSaveDialog(winOf(e), {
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
    const r = await dialog.showSaveDialog(winOf(e), {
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
    const r = await dialog.showSaveDialog(winOf(e), {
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

/* 应用内导出位置窗口的数据源：列子文件夹 + 该目录已有 .docx（带修改时间/大小） */
ipcMain.handle('export:list-dir', async (_e, { dir } = {}) => {
  try {
    const asked = typeof dir === 'string' ? dir.trim() : '';
    let d;
    if (asked) {
      let abs;
      try { abs = assertLocalPath(asked, '文件夹'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
      d = abs;
    } else d = lastExportDir();
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) {
      if (asked) return { ok: false, error: '文件夹不存在或无法访问：' + d };
      d = app.getPath('documents');
    }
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
        } catch (e) { }
      });
    } catch (e) {
      return { ok: false, error: '无法读取文件夹：' + String(e.message || e) };
    }
    dirs.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-CN'); });
    docx.sort(function (a, b) { return (b.mtime - a.mtime) || a.name.localeCompare(b.name, 'zh-CN'); });
    const parent = path.dirname(d);
    const root = path.parse(d).root;
    return { ok: true, dir: d, parent: parent && parent !== d ? parent : '', root: root, dirs: dirs, docx: docx, places: exportPlaces(root) };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('export:mkdir', async (_e, { dir, name } = {}) => {
  try {
    let base;
    try { base = assertLocalPath(String(dir || ''), '文件夹'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    if (!dir || !fs.existsSync(base) || !fs.statSync(base).isDirectory()) return { ok: false, error: '当前文件夹不存在' };
    const nm = String(name || '').trim();
    if (!nm) return { ok: false, error: '请输入文件夹名称' };
    if (/[\\/:*?"<>|]/.test(nm) || nm === '.' || nm === '..' || /[. ]$/.test(nm)) {
      return { ok: false, error: '文件夹名称不能包含 \\ / : * ? " < > |，也不能以点或空格结尾' };
    }
    const target = path.join(base, nm);
    if (fs.existsSync(target)) return { ok: false, error: '同名文件或文件夹已存在' };
    fs.mkdirSync(target);
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

/* 一次选择输出文件夹，同时生成自评估、绿建专篇、审查报告三份 .docx。
   常规路径由应用内导出窗口传入 dir 与 conflictMode；未传 dir 时保留系统文件夹选择框兜底。 */
ipcMain.handle('export-all', async (e, { items, dir: chosenDir, conflictMode: requestedMode } = {}) => {
  try {
    const defs = {
      self: { label: '自评估报告', tpl: 'template.docx', mod: './docx-engine' },
      shenzhen: { label: '绿色专篇（设计阶段）', tpl: 'shenzhen-zhuangpian.docx', mod: './shenzhen-engine' },
      review: { label: '施工图审查报告', tpl: 'green-review-report.docx', mod: './review-engine' }
    };
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { ok: false, error: '没有可导出的报告' };
    const activeMap = {
      self: activeExportTemplate('self'),
      shenzhen: activeExportTemplate('shenzhen'),
      review: activeExportTemplate('review')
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
    const inDir = typeof chosenDir === 'string' && chosenDir.trim() ? assertLocalPath(chosenDir.trim(), '文件夹') : '';
    if (inDir) {
      if (!fs.existsSync(inDir) || !fs.statSync(inDir).isDirectory()) return { ok: false, error: '输出文件夹不存在：' + inDir };
      dir = inDir;
      plans = EXPORT_UTIL.planTargets(dir, list, defs);
      existing = EXPORT_UTIL.scanExisting(plans);
      conflictMode = requestedMode === 'rename' ? 'rename' : 'overwrite';
    } else {
      while (true) {
        const r = await dialog.showOpenDialog(winOf(e), {
          title: '一起导出报告 - 选择输出文件夹',
          defaultPath: lastExportDir(),
          buttonLabel: '选择此文件夹',
          properties: ['openDirectory', 'createDirectory']
        });
        if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, canceled: true };
        dir = r.filePaths[0];
        plans = EXPORT_UTIL.planTargets(dir, list, defs);
        existing = EXPORT_UTIL.scanExisting(plans);
        const docxInfo = EXPORT_UTIL.listDocx(dir, 15);
        const dirHead = '输出文件夹：' + dir;
        if (existing.length) {
          const detail = dirHead +
            '\n\n文件夹里已有的 Word 文档（共 ' + docxInfo.total + ' 个，按修改时间）：\n' + EXPORT_UTIL.fmtDocxList(docxInfo) +
            '\n\n本次同名、将被覆盖的文件：\n' + EXPORT_UTIL.fmtExistingList(existing) +
            '\n\n要覆盖旧文件，还是保留旧文件并把新报告自动改名另存？';
          const pick = await dialog.showMessageBox(winOf(e), {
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
          const pick = await dialog.showMessageBox(winOf(e), {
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
        if (conflictMode === 'rename' && existing.some(x => x.kind === p.kind && x.name === p.name)) {
          finalName = EXPORT_UTIL.uniquePathFor(dir, p.name, usedLower);
          autoRenamed = true;
        } else if (!usedLower.has(finalName.toLowerCase())) {
          usedLower.add(finalName.toLowerCase());
        }
        let outPath = path.join(dir, finalName);
        try {
          const pre = await preflightExportTarget(e, outPath, true);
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
          const existedBefore = fs.existsSync(outPath);
          const picked = await EXPORT_LOCK.writeWithOccupancyPrompt(outPath, function () { return fs.readFileSync(stage); }, {
            prompt: function (op, info) { return askOccupiedChoice(e, op, info, true); },
            write: function (op, buf) { writeFileAtomic(op, buf); }
          });
          try { fs.unlinkSync(stage); } catch (e0) { }
          stage = '';
          if (!picked.ok) {
            out.push({ kind: it.kind, ok: false, canceled: true, path: outPath, error: '已取消导出' });
            continue;
          }
          const finalFile = path.basename(picked.path);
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
    }
    const good = out.filter(f => f.ok);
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

ipcMain.handle('open-backup', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: '选择备份文件',
    properties: ['openFile'],
    filters: [{ name: '备份数据', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePaths.length) return { ok: false };
  try {
    const st = fs.statSync(r.filePaths[0]);
    if (st.size > MAX_TEXT_FILE) return { ok: false, error: '备份文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' };
    return { ok: true, content: fs.readFileSync(r.filePaths[0], 'utf8') };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('open-pdf', async (e, { filePath, page }) => {
  try {
    if (!filePath || typeof filePath !== 'string') return { ok: false, needPick: true };
    let localPdf;
    try { localPdf = assertLocalPath(filePath, 'PDF'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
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

ipcMain.handle('pick-pdf', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: '选择《绿色建筑评价标准》PDF 文件',
    properties: ['openFile'],
    filters: [{ name: 'PDF 文件', extensions: ['pdf'] }]
  });
  if (r.canceled || !r.filePaths.length) return { ok: false };
  return { ok: true, path: r.filePaths[0] };
});

/* 冒烟测试：截图后退出（仅测试用，正常启动不触发） */
async function runSmoke() {
  try {
    await new Promise(r => setTimeout(r, 1500));
    const info = { clauses: 0, cards: 0, title: '', api: false };
    Object.assign(info, JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify({
      clauses: window.GB_DATA.clauses.length,
      techInputs: document.querySelectorAll('input[data-tk]').length,
      cards: document.querySelectorAll('.ch-card').length,
      title: document.title,
      api: !!(window.GBApi && window.GBApi.saveFile)
    })`)));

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
      info.pdfPick = await win.webContents.executeJavaScript("typeof window.GBApi.pickPdf");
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
    const outDir = ROOT.indexOf('app.asar') > -1 ? path.join(app.getPath('temp'), 'gb-smoke') : path.join(ROOT, 'build');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'smoke.png'), img.toPNG());
    fs.writeFileSync(path.join(outDir, 'smoke.json'), JSON.stringify(info, null, 1), 'utf8');
    console.log('SMOKE_OK ' + JSON.stringify(info) + ' -> ' + outDir);
  } catch (err) {
    console.error('SMOKE_FAIL', err);
  } finally {
    app.quit();
  }
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  handleOpenFileEvent(filePath);
});
app.on('second-instance', (event, argv, workingDirectory) => {
  const target = (win && !win.isDestroyed()) ? win : (BrowserWindow.getAllWindows().find(x => !x.isDestroyed()) || null);
  if (target) { if (target.isMinimized()) target.restore(); target.focus(); }
  /* 应用已开着时再双击另一个 .gbr：在新窗口打开，不覆盖当前窗口的数据分区 */
  const fp = pickOpenFileArg(argv || [], workingDirectory || process.cwd());
  if (fp) openNewWindow(fp);
});
app.whenReady().then(() => {
  app.setAppUserModelId('com.workbuddy.greenbuilding');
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
  createWindow(startupFile ? { file: startupFile } : undefined);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

/* ===== 本地识别（完全离线）：抽文字交给渲染层 ===== */
const { extractText, bigFileWarning, readPdfPageImages } = require('./extract.js');

/* 抽取结果缓存：按文件内容 + 识别选项算 key；重复导入同一文件不再重跑 OCR/Office 转换。
   只缓存成功的纯文本/页面信息；图片缓存也限制大小，避免把 userData 撑爆。 */
const EXTRACT_CACHE_VER = 5;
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
  return readDoc(r.filePaths[0], opts || {});
});

/* 拖拽进来的文件：按路径直接读，不再弹选择框 */
ipcMain.handle('read-doc', async (e, file, opts) => {
  let abs;
  try { abs = assertLocalPath(file, '文件'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
  if (!fs.existsSync(abs)) return { ok: false, error: '文件不存在或已被移动' };
  return readDoc(abs, opts || {});
});

/* 导入别人做好的自评估报告：.docx 交 document.xml，.pdf 交抽出来的文字 */
ipcMain.handle('pick-report', async (e, filePath) => {
  try {
    let target = filePath;
    if (!target) {
      const r = await dialog.showOpenDialog(winOf(e), {
        title: '导入报告（.docx / .pdf）',
        properties: ['openFile'],
        filters: [
          { name: '报告文件', extensions: ['docx', 'pdf'] },
          { name: 'Word 文档', extensions: ['docx'] },
          { name: 'PDF 文档', extensions: ['pdf'] }
        ]
      });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      target = r.filePaths[0];
    }
    if (!fs.existsSync(target)) return { ok: false, error: '文件不存在或已被移动' };
    try { target = assertLocalPath(target, '报告'); } catch (errP) { return { ok: false, error: String(errP.message || errP) }; }
    const ext = path.extname(target).toLowerCase();
    if (ext === '.docx') {
      const st = fs.statSync(target);
      if (st.size > MAX_TEXT_FILE) return { ok: false, error: '报告文件过大（>' + (MAX_REPORT_FILE / 1048576) + 'MB）' };
      const zipSafe = require('./zip-safe.js');
      const zip = await zipSafe.loadZipSafe(fs.readFileSync(target), zipSafe.LIMITS.REPORT);
      const f = zip.file('word/document.xml');
      if (!f) return { ok: false, error: '这个 .docx 里没有正文（word/document.xml）' };
      const xml = await f.async('string');
      let images = {};
      try { images = await require('./docx-engine').extractReportImages(xml, zip); } catch (eImg) { images = {}; }
      return { ok: true, path: target, xml: xml, images: images };
    }
    if (ext === '.pdf') {
      const r = await extractText(target);
      return { ok: true, path: target, pdfText: (r && r.text) || '' };
    }
    return { ok: false, error: '只支持 .docx / .pdf 报告' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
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
  return { ok: true, paths: r.filePaths };
});

/* 视觉识别：把图片读成 data URL 交给模型。只在用户勾选「视觉模式」时由渲染层调用 */
ipcMain.handle('read-image', async (e, file) => {
  try {
    const p = assertLocalPath(String(file || ''), '图片');
    const ext = path.extname(p).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].indexOf(ext) < 0) return { ok: false, error: '不是可直读的图片（PNG/JPG/WebP/GIF）' };
    const st = fs.statSync(p);
    if (st.size > 12 * 1024 * 1024) return { ok: false, error: '图片超过 12MB，请压缩后再识别' };
    const mime = (ext === '.jpg' || ext === '.jpeg') ? 'image/jpeg' : ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/webp';
    const dataUrl = 'data:' + mime + ';base64,' + fs.readFileSync(p).toString('base64');
    return { ok: true, name: path.basename(p), dataUrl: shrinkDataUrl(dataUrl, { maxDim: 1600 }) };
  } catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
});

/* 扫描版 PDF 的指定页转 PNG，交给视觉模型；只转缺文字的页，最多 8 页 */
ipcMain.handle('read-pdf-images', async (e, file, pages) => {
  try {
    const p = assertLocalPath(String(file || ''), 'PDF');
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
    try { list.push(assertLocalPath(String(fp0), '文件')); }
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
ipcMain.handle('secret-has', async () => {
  try { return { ok: true, has: !!readEncryptedSecret(aiSecretPath()) }; }
  catch (err) { return { ok: false, has: false, error: String((err && err.message) || err) }; }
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

