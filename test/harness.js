'use strict';
/* 回归测试公共运行框架：Electron 应用初始化、主进程 IPC 测试桩、主测试窗口与统一 report()。
   各业务域测试拆在 test/suites/*.js，由 test/regress.js 作为总入口按顺序加载执行。 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
const appData = require('./load-app-data.js');

const ROOT = path.join(__dirname, '..');
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-regress-'));
app.setPath('userData', PROFILE);
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');

const state = { fails: 0 };
/* 回归门禁：跨所有测试窗口收集页面未捕获异常与未注册 IPC 调用（不能只看 report() 计数）。 */
const audit = { pageErrors: [], missingHandlers: [] };
let auditListenerInstalled = false;
function installAuditListener() {
  if (auditListenerInstalled) return;
  auditListenerInstalled = true;
  app.on('web-contents-created', (_ev, wc) => {
    try {
      wc.on('console-message', (_e, level, msg) => {
        if (level >= 2 && /Uncaught|unhandled/i.test(String(msg || ''))) {
          if (audit.pageErrors.length < 200) audit.pageErrors.push(String(msg || '').slice(0, 300));
        }
      });
    } catch (e) { }
  });
}
installAuditListener();
function auditSummary() {
  return {
    pageErrorCount: audit.pageErrors.length,
    missingHandlerCount: audit.missingHandlers.length,
    pageErrors: audit.pageErrors.slice(0, 20),
    missingHandlers: audit.missingHandlers.slice(0, 20)
  };
}
function report(name, ok, detail) {
  if (ok) { console.log('  PASS  ' + name); return; }
  state.fails++;
  console.log('  FAIL  ' + name + (detail ? '  → ' + detail : ''));
}

/* 各测试域共享的测试桩；域测试直接读写 mocks.*，主进程 IPC 处理函数实时读取同一对象 */
const mocks = {
  winContextMock: null,
  autoGetMock: null, autoPatchMock: null, autoSetMock: null, autoProtectMock: null,
  saveProjectMock: null,
  exportMock: null,
  exportIndMock: null,
  exportIndMaterialsMock: null,
  exportIndShenzhenMock: null,
  exportIndAllMock: null,
  szExportMock: null,
  rvExportMock: null,
  allExportMock: null,
  checklistExportMock: null,
  materialsExportMock: null,
  exportListMock: null,
  exportMkdirMock: null,
  tplMockList: null,
  tplMockUpload: null, tplUploadPayload: null,
  tplMockRemap: null, tplRemapPayload: null,
  pickReportMock: null,
  releaseFileMock: null,
  adoptOpenFileMock: null,
  secretHasMock: null
};

/* 默认 IPC 桩：覆盖页面启动与空闲时会调用的本机接口，避免测试夹具漏注册导致页面未捕获拒绝。
   每个测试域开始前调用一次；若某用例安装了自定义 handler，这里的注册会安静跳过、不覆盖。 */
const DEFAULT_IPC = {
  'snippets:list': async () => ({ ok: true, stdId: 'gb50378-2024', data: { ev: {}, att: {} } }),
  'snippets:cancel-pick': async () => ({ ok: true, found: false }),
  'update:info': async () => ({ ok: true, version: '1.2.3', packaged: false, installDir: '', cfg: { mode: 'github', owner: '', repo: '' } }),
  'prefs:set': async () => ({ ok: true, prefs: {} }),
  'backup:list': async () => ({ ok: true, dir: '', items: [] })
};
function ensureDefaultIpc() {
  Object.keys(DEFAULT_IPC).forEach(function (ch) {
    try { ipcMain.handle(ch, DEFAULT_IPC[ch]); } catch (e) { /* 已有自定义 handler 时保留自定义 */ }
  });
}
let auditIpcInstalled = false;
let removeRestoreHooked = false;
/* 默认桩被用例清理（removeHandler）后，下一个事件循环自动补回：既不影响用例在本次同步代码里紧接着
   注册自己的同名 IPC 桩，也避免后续新窗口启动时打到“No handler registered”而污染回归门禁。 */
function installRemoveRestoreHook() {
  if (removeRestoreHooked) return;
  removeRestoreHooked = true;
  try {
    const origRemove = ipcMain.removeHandler.bind(ipcMain);
    ipcMain.removeHandler = function (ch) {
      try { return origRemove(ch); }
      finally {
        if (Object.prototype.hasOwnProperty.call(DEFAULT_IPC, String(ch || ''))) {
          setImmediate(function () { try { ensureDefaultIpc(); } catch (e) { } });
        }
      }
    };
  } catch (e) { }
}
function installIpc() {
  ensureDefaultIpc();
  installRemoveRestoreHook();
  if (!auditIpcInstalled) {
    auditIpcInstalled = true;
    ipcMain.on('test:ipc-audit', (_e, p) => {
      if (!p || p.type !== 'no-handler') return;
      if (audit.missingHandlers.length < 200) {
        audit.missingHandlers.push({ channel: String(p.channel || ''), message: String(p.message || '').slice(0, 200) });
      }
    });
  }
  /* 夹具模拟真实主进程的 win:context 同步上下文监听；缺监听时 preload 的 sendSync 会卡住新窗口加载。
     默认返回 null 让 preload 走 50378 默认上下文；阶段 1 用例可临时用 winContextMock 提供其他规范上下文。 */
  ipcMain.on('win:context', e => {
    try { e.returnValue = typeof mocks.winContextMock === 'function' ? mocks.winContextMock(e) : null; }
    catch (err) { e.returnValue = null; }
  });
  /* 测试主进程不是正式主进程：默认自动存档按“副窗口”应答（local:true），页面退回 localStorage。
     个别用例可临时覆盖 *_autoMock 验证主窗口异步存档状态机。 */
  ipcMain.handle('autosave:get', async (e) => mocks.autoGetMock ? mocks.autoGetMock(e) : ({ ok: false, local: true }));
  ipcMain.handle('autosave:set', async (e, raw) => mocks.autoSetMock ? mocks.autoSetMock(e, raw) : ({ ok: false, local: true }));
  ipcMain.handle('autosave:patch', async (e, patch) => mocks.autoPatchMock ? mocks.autoPatchMock(e, patch) : ({ ok: false, local: true }));
  ipcMain.handle('autosave:protect', async (e, ids) => mocks.autoProtectMock ? mocks.autoProtectMock(e, ids) : ({ ok: false, local: true }));
  ipcMain.handle('save-project', async (e, payload) => {
    if (mocks.saveProjectMock) return mocks.saveProjectMock(payload);
    return { ok: false, error: '测试未配置保存桩' };
  });
  ipcMain.handle('export-docx', async (e, payload) => {
    if (mocks.exportMock) return mocks.exportMock(payload);
    return { ok: false, error: '测试未配置导出桩' };
  });
  ipcMain.handle('export-ind', async (e, payload) => {
    if (mocks.exportIndMock) return mocks.exportIndMock(payload);
    return { ok: false, error: '测试未配置工业自评估导出桩' };
  });
  ipcMain.handle('export-ind-materials', async (e, payload) => {
    if (mocks.exportIndMaterialsMock) return mocks.exportIndMaterialsMock(payload);
    return { ok: false, error: '测试未配置工业证明材料汇总导出桩' };
  });
  ipcMain.handle('export-ind-shenzhen', async (e, payload) => {
    if (mocks.exportIndShenzhenMock) return mocks.exportIndShenzhenMock(payload);
    return { ok: false, error: '测试未配置工业绿色专篇导出桩' };
  });
  ipcMain.handle('export-ind-all', async (e, payload) => {
    if (mocks.exportIndAllMock) return mocks.exportIndAllMock(payload);
    return { ok: false, error: '测试未配置工业一起导出桩' };
  });
  ipcMain.handle('export-shenzhen', async (e, payload) => {
    if (mocks.szExportMock) return mocks.szExportMock(payload);
    return { ok: false, error: '测试未配置绿色专篇导出桩' };
  });
  ipcMain.handle('export-review', async (e, payload) => {
    if (mocks.rvExportMock) return mocks.rvExportMock(payload);
    return { ok: false, error: '测试未配置审查报告导出桩' };
  });
  ipcMain.handle('export-all', async (e, payload) => {
    if (mocks.allExportMock) return mocks.allExportMock(payload);
    return { ok: false, error: '测试未配置一起导出桩' };
  });
  ipcMain.handle('export-checklist', async (e, payload) => {
    if (mocks.checklistExportMock) return mocks.checklistExportMock(payload);
    return { ok: false, error: '测试未配置体检清单导出桩' };
  });
  ipcMain.handle('export-materials', async (e, payload) => {
    if (mocks.materialsExportMock) return mocks.materialsExportMock(payload);
    return { ok: false, error: '测试未配置证明材料汇总导出桩' };
  });
  ipcMain.handle('export:list-dir', async (e, payload) => {
    if (mocks.exportListMock) return mocks.exportListMock(payload);
    return { ok: false, error: '测试未配置导出目录列表桩' };
  });
  ipcMain.handle('export:mkdir', async (e, payload) => {
    if (mocks.exportMkdirMock) return mocks.exportMkdirMock(payload);
    return { ok: false, error: '测试未配置新建导出文件夹桩' };
  });
  ipcMain.handle('tpl:list', async () => {
    if (mocks.tplMockList) return mocks.tplMockList;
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
  ipcMain.handle('tpl:upload', async (_e, p) => {
    mocks.tplUploadPayload = p;
    if (mocks.tplMockUpload) return mocks.tplMockUpload(p);
    return { ok: false, canceled: true };
  });
  ipcMain.handle('tpl:remap', async (_e, p) => {
    mocks.tplRemapPayload = p;
    if (mocks.tplMockRemap) return mocks.tplMockRemap(p);
    return { ok: false, error: '测试未配置模板补漏桩' };
  });
  ipcMain.handle('tpl:set-active', async () => ({ ok: false, error: '测试未配置模板切换桩' }));
  ipcMain.handle('tpl:remove', async () => ({ ok: false, error: '测试未配置模板删除桩' }));
  ipcMain.handle('pick-report', async (e, filePath) => {
    if (mocks.pickReportMock) return mocks.pickReportMock(filePath);
    return { ok: false, error: '测试未配置报告导入桩' };
  });
  ipcMain.handle('file:release', async (_e, filePath) => {
    if (mocks.releaseFileMock) return mocks.releaseFileMock(filePath);
    return { ok: true };
  });
  ipcMain.handle('file:adopt', async (_e, payload) => {
    if (mocks.adoptOpenFileMock) return mocks.adoptOpenFileMock(payload);
    return { ok: true };
  });
  ipcMain.handle('secret-has', async (_e, base) => {
    if (mocks.secretHasMock) return mocks.secretHasMock(base);
    return { ok: false, has: false, match: false, error: '测试未配置安全存储桩' };
  });
}

async function createContext() {
  installIpc();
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
  const readAppSource = () => {
    const files = [];
    const seen = new Set();
    const add = (rel) => {
      const key = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!key || seen.has(key)) return;
      seen.add(key);
      files.push(key);
    };
    add('app.js');
    add('a11y.js');
    /* boot.js 强制 unshift 的辅助脚本（50378 与 50878 通用） */
    ['snippets-ui.js', 'text-clean.js', 'shared-checks.js', 'migration-report.js', 'clause-fold.js', 'backup-diff.js', 'update-prompt.js', 'file-stale-ui.js'].forEach(add);
    try {
      const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50378-2024', 'manifest.json'), 'utf8'));
      (man.scripts || []).forEach(add);
      (man.dataParts || []).forEach(add);
      (man.ruleParts || []).forEach(add);
      (man.appParts || []).forEach(add);
    } catch (e) { }
    let src = '';
    for (const rel of files) {
      const fp = path.join(ROOT, 'app', rel);
      if (!fs.existsSync(fp)) continue;
      try { src += '\n' + fs.readFileSync(fp, 'utf8'); } catch (e) { }
    }
    return src.replace(/__app\./g, '');
  };
  const srcHas = (src, text) => String(src).includes(String(text));
  const srcRe = (src, re) => re.test(String(src));
  const srcMatch = (src, re) => String(src).match(re);
  return {
    app, BrowserWindow, ipcMain, path, os, fs, crypto,
    ROOT, TEST_DIR: __dirname, PROFILE, w, run, report, mocks,
    ensureDefaultIpc,
    readAppSource, srcHas, srcRe, srcMatch,
    load50378Data: () => appData.loadData(ROOT),
    load50378DataScript: () => appData.dataScriptText(ROOT),
    run50378DataInContext: (context) => appData.runIntoContext(ROOT, context)
  };
}

module.exports = { app, state, audit, auditSummary, ensureDefaultIpc, report, mocks, installIpc, createContext, ROOT, PROFILE };