'use strict';
/* 回归测试共用：从 desktop/main.js 截取真实自动存档 v2 handler 代码，在 vm 中用临时目录执行。
   不加载完整 main.js，也不接触真实用户目录；root 可由调用方指定，调用方负责清理。 */
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..');
const atomic = require(path.join(ROOT, 'desktop', 'atomic-write.js')).writeFileAtomicSync;

function makeAutosaveHarness(opts) {
  opts = opts || {};
  const root = opts.root || fs.mkdtempSync(path.join(os.tmpdir(), 'gb-autosave-tx-'));
  const handlers = {};
  const prod = { failOp: null, failWriteMatch: '' };
  const fsP = {};
  ['existsSync', 'statSync', 'readFileSync', 'mkdirSync', 'copyFileSync', 'renameSync', 'rmSync', 'unlinkSync', 'readdirSync'].forEach(function (fnName) {
    fsP[fnName] = function () {
      const args = Array.prototype.slice.call(arguments);
      if (prod.failOp && prod.failOp.fn === fnName &&
        (!prod.failOp.match || args.some(function (a) { return String(a).indexOf(prod.failOp.match) >= 0; }))) {
        throw new Error('injected ' + fnName + ' failure');
      }
      return fs[fnName].apply(fs, args);
    };
  });
  const wf = function (target, data, enc) {
    if (prod.failWriteMatch && String(target).indexOf(prod.failWriteMatch) >= 0) throw new Error('injected write failure');
    return atomic(target, data, enc);
  };
  const fakeIpc = { handle: function (name, fn) { handlers[name] = fn; } };
  const ctx = vm.createContext({
    ipcMain: fakeIpc, app: { getPath: function () { return root; } },
    path: path, fs: fsP, crypto: crypto, Buffer: Buffer, process: process, console: console,
    writeFileAtomic: wf, winOf: function (e) { return (e && e.__win) || null; },
    APP_DIR: ROOT, DEFAULT_STD_ID: 'gb50378-2024',
    STANDARDS: { normalizeId: function (dir, id) { return id || 'gb50378-2024'; } },
    AUTOSAVE_GUARD: { autosaveContextError: function () { return ''; } },
    PATH_CAP: { hasFile: function () { return true; }, grantFile: function () { } },
    grantFileCap: function () { },
    normPathKey: function (p) { return String(p || '').toLowerCase(); }
  });
  const mainSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
  const aStart = mainSrc.indexOf('const AUTOSAVE_MAX');
  const aEnd = mainSrc.indexOf('/* ===== 多窗口');
  if (aStart < 0 || aEnd <= aStart) throw new Error('无法从 desktop/main.js 截取自动存档 handler 段');
  vm.runInContext(mainSrc.slice(aStart, aEnd), ctx);
  const win = {
    __persist: true,
    __stdId: opts.stdId || 'gb50378-2024',
    isDestroyed: function () { return false; }
  };
  const call = function (name, arg) { return handlers[name]({ __win: win }, arg); };
  return { root: root, handlers: handlers, prod: prod, call: call, win: win };
}

module.exports = { makeAutosaveHarness: makeAutosaveHarness };
