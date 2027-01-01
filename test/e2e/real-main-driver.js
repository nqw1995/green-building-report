'use strict';
/* 真实主进程集成冒烟驱动：由测试套件用 Electron 以本文件为入口启动。
   本进程设置隔离 userData 后直接 require ../desktop/main.js（不经过测试桩），
   由测试进程外挂的本驱动通过真实 BrowserWindow 执行 UI/IPC 全链路，并写出结构化结果。 */
const fs = require('fs');
const path = require('path');
const electron = require('electron');
const { app, BrowserWindow, dialog, shell } = electron;

const PHASE = String(process.env.GB_E2E_PHASE || '1');
const PROFILE = String(process.env.GB_E2E_PROFILE || '');
const RESULT = String(process.env.GB_E2E_RESULT || '');
const SAVE_PATH = String(process.env.GB_E2E_SAVE_PATH || '');
const EXPORT_PATH = String(process.env.GB_E2E_EXPORT_PATH || '');
const FAULT = String(process.env.GB_E2E_FAULT || '');
const PROJECT_NAME = String(process.env.GB_E2E_PROJECT_NAME || '真实主进程集成项目');
if (!PROFILE || !RESULT || !SAVE_PATH || !EXPORT_PATH) {
  console.error('GB_E2E_PROFILE / RESULT / SAVE_PATH / EXPORT_PATH 必填');
  process.exit(2);
}

/* 必须在 require 正式 main.js 之前切换用户目录，避免碰用户真实配置/存档与单实例锁 */
app.setPath('userData', PROFILE);
app.disableHardwareAcceleration();
process.env.GB_E2E_TEST = '1';

const result = {
  ok: false, phase: PHASE, fault: FAULT || '',
  failedStage: '', error: '', steps: {},
  calls: { saveDialogs: [], openDialogs: [], opened: [], occupiedPrompts: [] },
  saveFileExists: false, exportFileExists: false
};
const stageLog = [];
function samePath(a, b) {
  if (!a || !b) return false;
  try { return path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase(); } catch (e) { return String(a).toLowerCase() === String(b).toLowerCase(); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* 异常保存注入：第二次真正把临时文件改名到 SAVE_PATH 时模拟磁盘只读/占用（EACCES），
   第一次正常保存成功；失败后重试（第三次）恢复正常。用于验证真实主进程写盘失败回滚与锁一致性。 */
let saveTargetRenameCount = 0;
if (FAULT === 'save-write') {
  const origRename = fs.promises.rename.bind(fs.promises);
  fs.promises.rename = async function (from, to) {
    if (samePath(to, SAVE_PATH)) {
      saveTargetRenameCount++;
      if (saveTargetRenameCount === 2) {
        const er = new Error('EACCES: injected read-only / occupied target');
        er.code = 'EACCES';
        throw er;
      }
    }
    return origRename(from, to);
  };
}
function writeResult() {
  try {
    fs.mkdirSync(path.dirname(RESULT), { recursive: true });
    result.saveFileExists = fs.existsSync(SAVE_PATH);
    result.exportFileExists = fs.existsSync(EXPORT_PATH);
    fs.writeFileSync(RESULT, JSON.stringify(result, null, 2), 'utf8');
  } catch (e) { }
}
function finish(code) {
  writeResult();
  setTimeout(function () { try { app.exit(code); } catch (e) { try { process.exit(code); } catch (e2) { } } }, 60);
}

/* 系统对话框和 shell.openPath 用桩替换，其余 IPC 全部走正式 main.js 实现 */
const origHandle = electron.ipcMain.handle.bind(electron.ipcMain);
if (FAULT === 'save') {
  electron.ipcMain.handle = function (channel, fn) {
    if (channel === 'save-project') {
      return origHandle(channel, async function () { return { ok: false, error: '注入故障：save-project 已禁用' }; });
    }
    return origHandle(channel, fn);
  };
}
dialog.showSaveDialog = async function () {
  const args = Array.prototype.slice.call(arguments);
  const opts = (args.length > 1 ? args[args.length - 1] : args[0]) || {};
  const dp = String(opts.defaultPath || '');
  const title = String(opts.title || '');
  const isDocx = /\.docx$/i.test(dp) || /导出/.test(title);
  const target = isDocx ? EXPORT_PATH : SAVE_PATH;
  result.calls.saveDialogs.push({ title: title, defaultPath: dp, filePath: target });
  return { canceled: false, filePath: target };
};
dialog.showOpenDialog = async function () {
  const args = Array.prototype.slice.call(arguments);
  const opts = (args.length > 1 ? args[args.length - 1] : args[0]) || {};
  const title = String(opts.title || '');
  const props = Array.isArray(opts.properties) ? opts.properties : [];
  if (props.indexOf('openDirectory') >= 0) {
    const folder = path.join(path.dirname(EXPORT_PATH), 'batch-out');
    try { fs.mkdirSync(folder, { recursive: true }); } catch (eDir) { }
    result.calls.openDialogs.push({ title: title, dir: folder });
    return { canceled: false, filePaths: [folder] };
  }
  result.calls.openDialogs.push({ title: title, filePath: SAVE_PATH });
  return { canceled: false, filePaths: [SAVE_PATH] };
};
dialog.showMessageBox = async function () {
  const args = Array.prototype.slice.call(arguments);
  const opts = (args.length > 1 && args[args.length - 1] && typeof args[args.length - 1] === 'object') ? args[args.length - 1] : (args[0] || {});
  const title = String(opts.title || '');
  if (/导出文件被占用/.test(title)) {
    result.calls.occupiedPrompts.push({ title: title, buttons: opts.buttons || [], detail: String(opts.detail || '').slice(0, 300) });
    return { response: FAULT === 'export-occupied' ? 2 : 0, checkboxChecked: false };
  }
  return { response: 0, checkboxChecked: false };
};
dialog.showMessageBoxSync = function () { return 0; };
dialog.showErrorBox = function () { };
shell.openPath = async function (p) { result.calls.opened.push(String(p || '')); return ''; };
shell.openExternal = async function () { return ''; };

let winNow = null;
let winDiag = null;
async function js(code) { return winNow.webContents.executeJavaScript(code, true); }
async function waitFor(fn, timeoutMs, label) {
  const t0 = Date.now();
  let lastErr = null;
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await fn(); if (v) return v; }
    catch (e) { lastErr = e; }
    await sleep(160);
  }
  throw new Error('等待超时：' + label + (lastErr ? '（' + String(lastErr.message || lastErr) + '）' : ''));
}
async function waitWindow(timeoutMs) {
  const t0 = Date.now();
  let lastDiag = null;
  while (Date.now() - t0 < timeoutMs) {
    const ws = BrowserWindow.getAllWindows().filter(function (w) { return w && !w.isDestroyed(); });
    if (ws.length) {
      const w = ws[0];
      try {
        if (!w.webContents.isLoading()) {
          const ready = await w.webContents.executeJavaScript("!!(window.__gbTest && window.GB_DATA)", true);
          if (ready) return w;
          lastDiag = await w.webContents.executeJavaScript(`(function () {
            return { href: location.href, search: location.search, title: document.title, readyState: document.readyState,
              hasTest: !!window.__gbTest, hasData: !!window.GB_DATA,
              hasApi: !!(window.GBApi && window.GBApi.saveProject), body: ((document.body && document.body.innerText) || '').slice(0, 240) };
          })()`, true);
        } else {
          lastDiag = { loading: true, url: w.webContents.getURL() };
        }
      } catch (e) { lastDiag = { error: String(e && e.message || e) }; }
    }
    await sleep(200);
  }
  throw new Error('真实主进程窗口未就绪' + (lastDiag ? '：' + JSON.stringify(lastDiag) : ''));
}
function readManifest() {
  try { return JSON.parse(fs.readFileSync(path.join(PROFILE, 'autosave-v2', 'manifest.json'), 'utf8')); }
  catch (e) { return null; }
}
function activeInfo() {
  return js(`(function () {
    var T = window.__gbTest;
    var list = T.docList();
    var a = list.filter(function (d) { return d.active; })[0] || null;
    return { n: list.length, list: list.map(function (d) { return { name: d.name, file: d.file || '', dirty: d.dirty, active: d.active }; }),
      active: a ? { name: a.name, file: a.file || '', dirty: a.dirty } : null,
      raw421: T.clauseRaw('4.2.1') };
  })()`);
}

/* 真实主进程退出/崩溃恢复用例共用的最小页面操作：新建空白报告、写项目名、给 4.2.1 评分 */
async function createFreshReport() {
  await js("document.getElementById('btnNew').click(); true");
  await sleep(320);
  await js("(function(){ var x=document.querySelector('.ft-x[data-x=\"0\"]'); if(x) x.click(); return true; })()");
  await sleep(260);
  const info = await activeInfo();
  if (!(info.n === 1 && info.active)) throw new Error('新建空白报告失败：' + JSON.stringify(info));
  return info;
}
async function setProjectNameOnHome(name) {
  await js("location.hash = '#/'; true");
  await sleep(350);
  const info = await waitFor(async function () {
    return await js(`(function () {
      var inp = document.querySelector('#view [data-p="name"]');
      if (!inp) return null;
      inp.value = ${JSON.stringify(name)};
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, value: inp.value, dirty: window.__gbTest.docDirty(0) };
    })()`);
  }, 5000, '项目名称输入');
  if (!(info && info.value === name)) throw new Error('项目名称未写入：' + JSON.stringify(info));
  return info;
}
async function setScore421() {
  await js("location.hash = '#/c/4/4.2.1'; true");
  await sleep(420);
  const info = await waitFor(async function () {
    return await js(`(function () {
      var T = window.__gbTest;
      var el = document.querySelector('#view .score-sel') || document.querySelector('#view .score-num');
      if (!el) return null;
      var picked = '';
      if (el.tagName === 'SELECT') {
        var vals = Array.prototype.map.call(el.options, function (o) { return String(o.value || ''); }).filter(function (v) { return v !== ''; });
        picked = vals.filter(function (v) { return Number(v) > 0; }).slice(-1)[0] || vals[vals.length - 1] || '';
        el.value = picked;
      } else {
        picked = '6'; el.value = picked;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, tag: el.tagName, picked: picked, raw: T.clauseRaw('4.2.1'), dirty: T.docDirty(0) };
    })()`);
  }, 5000, '4.2.1 评分控件');
  if (!(Number(info.raw) > 0)) throw new Error('评分未生效：' + JSON.stringify(info));
  return info;
}
function findAutosaveByMarker(marker) {
  const m = readManifest();
  if (!m || !Array.isArray(m.order) || !m.order.length) return null;
  for (let i = 0; i < m.order.length; i++) {
    const id = m.order[i];
    const docPath = path.join(PROFILE, 'autosave-v2', 'docs', id + '.json');
    let body = '';
    try { body = fs.readFileSync(docPath, 'utf8'); } catch (e) { continue; }
    if (body.indexOf(marker) < 0) continue;
    const meta = (m.meta && m.meta[id]) || {};
    return { id: id, dirty: meta.dirty, file: meta.file || '', order: m.order, active: m.active, bodyHasMarker: true };
  }
  return null;
}
async function waitAutosaveDirty(marker, label) {
  return await waitFor(function () {
    const hit = findAutosaveByMarker(marker);
    return (hit && hit.dirty === true) ? hit : false;
  }, 10000, label);
}

async function phaseExit() {
  const EXIT_MARKER = '退出确认前未保存修改';
  winNow = await waitWindow(20000);
  await sleep(700);
  result.currentStage = 'exit-new';
  result.steps.exitNew = await createFreshReport();
  result.currentStage = 'exit-name';
  result.steps.exitName = await setProjectNameOnHome(PROJECT_NAME);
  result.currentStage = 'exit-score';
  result.steps.exitScore = await setScore421();

  result.currentStage = 'exit-save-base';
  await sleep(850);
  await js("document.getElementById('btnSave').click(); true");
  const savedInfo = await waitFor(async function () {
    if (!fs.existsSync(SAVE_PATH)) return false;
    const info = await activeInfo();
    if (!(info.active && info.active.dirty === false && samePath(info.active.file, SAVE_PATH))) return false;
    return info;
  }, 9000, '退出流程预保存 .gbr');
  await waitFor(function () {
    const m = readManifest();
    if (!m || !m.meta) return false;
    return Object.keys(m.meta).some(function (k) {
      const x = m.meta[k];
      return x && samePath(x.file, SAVE_PATH) && x.dirty === false;
    });
  }, 5000, '退出流程预保存后自动存档同步');
  const baseText = fs.readFileSync(SAVE_PATH, 'utf8');
  if (baseText.indexOf(EXIT_MARKER) >= 0) throw new Error('预保存文件不应包含退出前临时修改');
  result.steps.exitBaseSave = { active: savedInfo.active, size: fs.statSync(SAVE_PATH).size };

  result.currentStage = 'exit-edit-dirty';
  await sleep(850);
  await js(`(function(){ var T=window.__gbTest; var s=window.__gbSt('4.2.1'); s.ev=s.ev||{}; s.ev.__exit_marker=${JSON.stringify(EXIT_MARKER)}; T.touch(); return true; })()`);
  await sleep(260);
  const dirtyAuto = await waitAutosaveDirty(EXIT_MARKER, '退出前改动自动存档 dirty');
  result.steps.exitDirtyAutosave = dirtyAuto;

  result.currentStage = 'exit-close-cancel';
  winNow.close();
  const modal1 = await waitFor(async function () {
    if (!winNow || winNow.isDestroyed()) throw new Error('关闭请求未弹确认就销毁了窗口');
    const v = await js(`(function(){
      var m=document.getElementById('cls'); var t=document.getElementById('clsTitle');
      return { hidden: !m || m.hidden, title: (t && t.textContent) || '' };
    })()`);
    return (v && !v.hidden) ? v : false;
  }, 5000, '首次关闭确认弹层');
  result.steps.exitModal1 = modal1;
  if (!/关掉前保存/.test(modal1.title)) throw new Error('关闭确认标题异常：' + modal1.title);
  await js("document.getElementById('clsCancel').click(); true");
  const canceled = await waitFor(async function () {
    const v = await js(`(function(){
      var m=document.getElementById('cls'); var t=document.getElementById('clsTitle');
      return { maskHidden: !m || m.hidden, title: (t && t.textContent) || '' };
    })()`);
    return v && v.maskHidden ? v : false;
  }, 4000, '取消关闭收起确认层');
  await sleep(450);
  const afterCancel = await activeInfo();
  const afterCancelText = fs.readFileSync(SAVE_PATH, 'utf8');
  const alive = !!(winNow && !winNow.isDestroyed());
  result.steps.exitCancel = {
    maskHidden: canceled.maskHidden,
    alive: alive,
    active: afterCancel.active,
    raw421: afterCancel.raw421,
    fileHasMarker: afterCancelText.indexOf(EXIT_MARKER) >= 0,
    autosave: findAutosaveByMarker(EXIT_MARKER)
  };
  if (!(alive && afterCancel.active && afterCancel.active.dirty === true && afterCancelText.indexOf(EXIT_MARKER) < 0)) {
    throw new Error('取消关闭后窗口/未保存状态异常：' + JSON.stringify(result.steps.exitCancel));
  }

  result.currentStage = 'exit-close-save';
  await sleep(250);
  winNow.close();
  const modal2 = await waitFor(async function () {
    if (!winNow || winNow.isDestroyed()) throw new Error('第二次关闭请求未弹确认就销毁了窗口');
    const v = await js(`(function(){
      var m=document.getElementById('cls'); var t=document.getElementById('clsTitle');
      return { hidden: !m || m.hidden, title: (t && t.textContent) || '' };
    })()`);
    return (v && !v.hidden) ? v : false;
  }, 5000, '第二次关闭确认弹层');
  result.steps.exitModal2 = modal2;
  if (!/关掉前保存/.test(modal2.title)) throw new Error('第二次关闭确认标题异常：' + modal2.title);

  /* 先把“准备点击保存并退出”写入结果；真实关闭后由主进程自然退出，测试进程以退出码 0 + 文件内容验收 */
  result.steps.exitSave = { requested: true, beforeFileHasMarker: fs.readFileSync(SAVE_PATH, 'utf8').indexOf(EXIT_MARKER) >= 0, modalTitle: modal2.title };
  result.exitAwaitingQuit = true;
  result.ok = true;
  writeResult();
  await js("document.getElementById('clsSave').click(); true");
  await new Promise(function () { });
}

async function phaseCrash() {
  const CRASH_MARKER = '崩溃前未保存修改';
  winNow = await waitWindow(20000);
  await sleep(700);
  result.currentStage = 'crash-new';
  result.steps.crashNew = await createFreshReport();
  result.currentStage = 'crash-name';
  result.steps.crashName = await setProjectNameOnHome(PROJECT_NAME);
  result.currentStage = 'crash-score';
  result.steps.crashScore = await setScore421();
  result.currentStage = 'crash-edit-dirty';
  await js(`(function(){ var T=window.__gbTest; var s=window.__gbSt('4.2.1'); s.ev=s.ev||{}; s.ev.__crash_marker=${JSON.stringify(CRASH_MARKER)}; T.touch(); return true; })()`);
  await sleep(260);
  const dirtyAuto = await waitAutosaveDirty(CRASH_MARKER, '崩溃前改动自动存档 dirty');
  const info = await activeInfo();
  if (fs.existsSync(SAVE_PATH)) throw new Error('崩溃恢复用例不应提前保存 .gbr');
  result.steps.crashReady = { active: info.active, raw421: info.raw421, n: info.n, autosave: dirtyAuto, savedFileExists: false };
  result.crashReady = true;
  result.ok = true;
  writeResult();
  await new Promise(function () { });
}

async function phaseRecover() {
  const CRASH_MARKER = '崩溃前未保存修改';
  winNow = await waitWindow(25000);
  await sleep(800);
  result.currentStage = 'crash-recover';
  const info = await waitFor(async function () {
    const cur = await activeInfo();
    if (!(cur && cur.active && Number(cur.raw421) > 0)) return false;
    return cur;
  }, 12000, '崩溃后恢复自动存档');
  await js("location.hash = '#/'; true");
  await sleep(350);
  const nameVal = await js("(document.querySelector('#view [data-p=\"name\"]') || {}).value || ''");
  const detail = await js(`(function(){
    var T=window.__gbTest; var s=window.__gbSt('4.2.1')||{};
    var list=T.docList(); var a=list.filter(function(d){return d.active;})[0]||null;
    return { marker: (s.ev && s.ev.__crash_marker) || '', dirty: a ? !!a.dirty : null, n: list.length, active: a };
  })()`);
  result.steps.crashRecovered = {
    projectName: nameVal, raw421: info.raw421, marker: detail.marker, dirty: detail.dirty,
    n: detail.n, active: detail.active, autosave: findAutosaveByMarker(CRASH_MARKER)
  };
  if (!(nameVal === PROJECT_NAME && detail.marker === CRASH_MARKER && Number(info.raw421) > 0 && detail.dirty === true)) {
    throw new Error('崩溃恢复内容不完整：' + JSON.stringify(result.steps.crashRecovered));
  }
}

async function phase1() {
  winNow = await waitWindow(20000);
  await sleep(700);
  result.currentStage = 'new';
  await js("document.getElementById('btnNew').click(); true");
  await sleep(320);
  await js("(function(){ var x=document.querySelector('.ft-x[data-x=\"0\"]'); if(x) x.click(); return true; })()");
  await sleep(260);
  const newInfo = await activeInfo();
  result.steps.newReport = newInfo;
  if (!(newInfo.n === 1 && newInfo.active)) throw new Error('新建空白报告失败：' + JSON.stringify(newInfo));

  result.currentStage = 'name';
  await js("location.hash = '#/'; true");
  await sleep(350);
  const nameInfo = await waitFor(async function () {
    return await js(`(function () {
      var inp = document.querySelector('#view [data-p="name"]');
      if (!inp) return null;
      inp.value = ${JSON.stringify(PROJECT_NAME)};
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, value: inp.value, dirty: window.__gbTest.docDirty(0) };
    })()`);
  }, 5000, '项目名称输入');
  result.steps.projectName = nameInfo;
  if (!(nameInfo && nameInfo.value === PROJECT_NAME)) throw new Error('项目名称未写入：' + JSON.stringify(nameInfo));

  result.currentStage = 'score';
  await js("location.hash = '#/c/4/4.2.1'; true");
  await sleep(420);
  const scoreInfo = await waitFor(async function () {
    return await js(`(function () {
      var T = window.__gbTest;
      var el = document.querySelector('#view .score-sel') || document.querySelector('#view .score-num');
      if (!el) return null;
      var picked = '';
      if (el.tagName === 'SELECT') {
        var vals = Array.prototype.map.call(el.options, function (o) { return String(o.value || ''); }).filter(function (v) { return v !== ''; });
        picked = vals.filter(function (v) { return Number(v) > 0; }).slice(-1)[0] || vals[vals.length - 1] || '';
        el.value = picked;
      } else {
        picked = '6'; el.value = picked;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var st = window.__gbSt('4.2.1');
      return { ok: true, tag: el.tagName, picked: picked, raw: T.clauseRaw('4.2.1'), s: (st && st.s) || null, dirty: T.docDirty(0), active: (T.docList().filter(function (d) { return d.active; })[0] || {}).name || '' };
    })()`);
  }, 5000, '4.2.1 评分控件');
  result.steps.score = scoreInfo;
  if (!(Number(scoreInfo.raw) > 0)) throw new Error('评分未生效：' + JSON.stringify(scoreInfo));

  result.currentStage = 'controls';
  await js("location.hash = '#/'; true");
  await sleep(350);
  const ctlInfo = await waitFor(async function () {
    return await js(`(function () {
      var T = window.__gbTest;
      var btn = document.querySelector('[data-ctl-all="*"]');
      if (!btn) return null;
      var oc = window.confirm; window.confirm = function () { return true; };
      btn.click();
      window.confirm = oc;
      var t = T.totals();
      return { ok: true, ctlOK: t.ctlOK, ctlPending: t.ctlPending, ctlN: t.ctlN };
    })()`);
  }, 5000, '控制项批量确认入口');
  result.steps.controls = ctlInfo;
  if (!(ctlInfo && ctlInfo.ctlPending === 0 && ctlInfo.ctlOK > 0)) throw new Error('控制项确认未完成：' + JSON.stringify(ctlInfo));
  await sleep(300);

  result.currentStage = 'autosave';
  const autoMeta = await waitFor(function () {
    const m = readManifest();
    if (!m || !Array.isArray(m.order) || !m.order.length) return false;
    const id = m.order[0];
    const docPath = path.join(PROFILE, 'autosave-v2', 'docs', id + '.json');
    if (!fs.existsSync(docPath)) return false;
    let body = '';
    try { body = fs.readFileSync(docPath, 'utf8'); } catch (e) { return false; }
    if (body.indexOf(PROJECT_NAME) < 0 || body.indexOf('4.2.1') < 0) return false;
    return { order: m.order, active: m.active, meta: m.meta || {}, bodyHasName: true };
  }, 8000, '自动存档落盘');
  result.steps.autosave = { order: autoMeta.order, active: autoMeta.active, metaKeys: Object.keys(autoMeta.meta || {}) };

  result.currentStage = 'save';
  await js("document.getElementById('btnSave').click(); true");
  const saveWait = FAULT === 'save' ? 1800 : 6500;
  let savedInfo = null;
  try {
    savedInfo = await waitFor(async function () {
      if (!fs.existsSync(SAVE_PATH)) return false;
      const info = await activeInfo();
      if (!(info.active && info.active.dirty === false && samePath(info.active.file, SAVE_PATH))) return false;
      return info;
    }, saveWait, '保存 .gbr');
  } catch (eSave) {
    result.steps.saveProbe = await activeInfo().catch(function () { return null; });
    throw eSave;
  }
  result.steps.save = { active: savedInfo.active, n: savedInfo.n };
  if (!fs.existsSync(SAVE_PATH) || fs.statSync(SAVE_PATH).size < 100) throw new Error('保存文件不存在或过小');
  const savedText = fs.readFileSync(SAVE_PATH, 'utf8');
  if (savedText.indexOf(PROJECT_NAME) < 0 || savedText.indexOf('4.2.1') < 0) throw new Error('保存内容缺少项目名或评分条文');
  result.steps.savedFile = { path: SAVE_PATH, size: fs.statSync(SAVE_PATH).size, hasName: true };

  result.currentStage = 'autosave-after-save';
  const savedMeta = await waitFor(function () {
    const m = readManifest();
    if (!m || !m.meta) return false;
    const vals = Object.keys(m.meta).map(function (k) { return m.meta[k]; });
    const hit = vals.filter(function (x) { return x && samePath(x.file, SAVE_PATH) && x.dirty === false; })[0];
    return hit ? { order: m.order || [], file: hit.file, dirty: hit.dirty, keys: Object.keys(m.meta) } : false;
  }, 5000, '保存后自动存档 meta dirty=false');
  result.steps.autosaveAfterSave = savedMeta;

  if (FAULT === 'save-write') {
    result.currentStage = 'save-write-fail';
    await sleep(850);   /* 越过首次保存点击的 700ms 重复触发保护，确保本次点击真正进入保存 */
    const beforeSaveText = fs.readFileSync(SAVE_PATH, 'utf8');
    const tmpDir = path.dirname(SAVE_PATH);
    const beforeTmp = fs.readdirSync(tmpDir).filter(function (n) { return /\.tmp$/i.test(n); });
    await js("(function(){ var T=window.__gbTest; var s=window.__gbSt('4.2.1'); s.ev=s.ev||{}; s.ev.__bench_write='第二次修改'; T.touch(); return true; })()");
    await sleep(260);
    const dirtyBeforeFail = await activeInfo();
    await js("document.getElementById('btnSave').click(); true");
    const failToast = await waitFor(async function () {
      const toast = await js("(document.getElementById('toast') || {}).textContent || ''");
      if (!/保存失败/.test(toast)) return false;
      const info = await activeInfo();
      if (!(info.active && info.active.dirty === true)) return false;
      return { toast: toast, info: info };
    }, 9000, '注入写盘失败后的界面提示');
    const afterFailText = fs.readFileSync(SAVE_PATH, 'utf8');
    const afterFailTmp = fs.readdirSync(tmpDir).filter(function (n) { return /\.tmp$/i.test(n); });

    /* 通过菜单「新建窗口」取得一个已登记的正式窗口，再尝试打开同一文件：
       失败保存必须保留原窗口锁（或回滚暂存占位），第二个正式窗口应得到 conflict，不能出现锁泄漏 */
    let lockProbe = null;
    let w2 = null;
    try {
      const beforeWinIds = BrowserWindow.getAllWindows().map(function (w) { return w.id; });
      const menu = electron.Menu && electron.Menu.getApplicationMenu ? electron.Menu.getApplicationMenu() : null;
      let clickedNewWin = false;
      (function walk(items) {
        (items || []).forEach(function (it) {
          if (clickedNewWin || !it) return;
          if (it.label === '新建窗口' && typeof it.click === 'function') { clickedNewWin = true; it.click(it, winNow, {}); return; }
          if (it.submenu && it.submenu.items) walk(it.submenu.items);
        });
      })(menu && menu.items);
      if (!clickedNewWin) throw new Error('未找到新建窗口菜单');
      for (let i = 0; i < 60 && !w2; i++) {
        const found = BrowserWindow.getAllWindows().filter(function (w) { return w && !w.isDestroyed() && w !== winNow && beforeWinIds.indexOf(w.id) < 0; })[0];
        if (found) { w2 = found; break; }
        await sleep(100);
      }
      if (!w2) {
        const nowIds = BrowserWindow.getAllWindows().map(function (w) { return w && w.id; });
        throw new Error('新建窗口未创建（before=' + JSON.stringify(beforeWinIds) + ' now=' + JSON.stringify(nowIds) + '）');
      }
      for (let i = 0; i < 80; i++) {
        if (!w2.webContents.isLoading() && !w2.webContents.isLoadingMainFrame()) break;
        await sleep(100);
      }
      await sleep(500);
      lockProbe = await w2.webContents.executeJavaScript("window.GBApi.openProject()", true);
    } catch (eProbe) {
      lockProbe = { err: String((eProbe && eProbe.message) || eProbe) };
    } finally {
      try { if (w2 && !w2.isDestroyed()) w2.destroy(); } catch (eW2) { }
    }
    result.steps.saveWriteFail = {
      beforeTmp: beforeTmp, afterTmp: afterFailTmp,
      dirtyBeforeFail: dirtyBeforeFail && dirtyBeforeFail.active,
      failToast: failToast.toast, failActive: failToast.info && failToast.info.active,
      fileUnchanged: beforeSaveText === afterFailText,
      lockProbe: lockProbe
    };

    result.currentStage = 'save-write-retry';
    await sleep(950);   /* 越过 fileSave 700ms 重复点击保护 */
    await js("document.getElementById('btnSave').click(); true");
    const retryInfo = await waitFor(async function () {
      const info = await activeInfo();
      if (!(info.active && info.active.dirty === false && samePath(info.active.file, SAVE_PATH))) return false;
      const txt = fs.readFileSync(SAVE_PATH, 'utf8');
      if (txt.indexOf('第二次修改') < 0) return false;
      return info;
    }, 9000, '写盘失败后重试保存成功');
    const retryToast = await js("(document.getElementById('toast') || {}).textContent || ''");
    const afterRetryTmp = fs.readdirSync(tmpDir).filter(function (n) { return /\.tmp$/i.test(n); });
    result.steps.saveWriteRetry = {
      active: retryInfo.active, toast: retryToast, afterTmp: afterRetryTmp,
      contentUpdated: fs.readFileSync(SAVE_PATH, 'utf8').indexOf('第二次修改') >= 0,
      renameCount: saveTargetRenameCount
    };
    await sleep(450);
  }

  result.steps.phase1Done = true;
}

async function phase2() {
  winNow = await waitWindow(20000);
  await sleep(800);
  result.currentStage = 'reopen-autosave';
  const savedBase = path.basename(SAVE_PATH);
  const restored = await waitFor(async function () {
    const info = await activeInfo();
    if (!(info && info.active && info.active.name === savedBase && samePath(info.active.file, SAVE_PATH) && Number(info.raw421) > 0 && info.active.dirty === false)) return false;
    return info;
  }, 9000, '重开恢复自动存档');
  await js("location.hash = '#/'; true");
  await sleep(350);
  const restoredName = await js("(document.querySelector('#view [data-p=\"name\"]') || {}).value || ''");
  result.steps.reopenAutosave = { active: restored.active, raw421: restored.raw421, n: restored.n, projectName: restoredName };
  if (restoredName !== PROJECT_NAME) throw new Error('重开后项目名称不一致：' + restoredName);

  result.currentStage = 'new-tab';
  const beforeNew = await activeInfo();
  await js("document.getElementById('btnNew').click(); true");
  await sleep(350);
  const afterNew = await activeInfo();
  result.steps.newTab = { before: beforeNew.active, after: afterNew.active, n: afterNew.n };
  if (!(afterNew.n >= 2 && afterNew.active && !afterNew.active.file && afterNew.active.name !== savedBase)) throw new Error('重开后新建空白标签失败：' + JSON.stringify(afterNew));

  result.currentStage = 'open-saved';
  await js("document.getElementById('btnOpen').click(); true");
  const opened = await waitFor(async function () {
    const info = await activeInfo();
    if (!(info && info.active && info.active.name === savedBase && samePath(info.active.file, SAVE_PATH) && Number(info.raw421) > 0)) return false;
    return info;
  }, 9000, '打开已保存项目');
  await js("location.hash = '#/'; true");
  await sleep(300);
  const openedName = await js("(document.querySelector('#view [data-p=\"name\"]') || {}).value || ''");
  result.steps.openSaved = { active: opened.active, raw421: opened.raw421, n: opened.n, projectName: openedName, openDialogs: result.calls.openDialogs.slice() };
  if (openedName !== PROJECT_NAME) throw new Error('打开已保存项目后名称不一致：' + openedName);

  async function triggerSelfExport() {
    await js("document.getElementById('btnReport').click(); true");
    await sleep(140);
    const exportMenuClicked = await js("(function(){ var m=document.querySelector('#exportMenu [data-export=\"self\"]'); if(!m) return false; m.click(); return true; })()");
    if (!exportMenuClicked) throw new Error('找不到导出报告菜单项');
    await sleep(350);
    const preInfo = await js("(function(){ var pre=document.getElementById('pre'); var go=document.getElementById('preGo'); return { preHidden: pre ? pre.hidden : true, goHidden: go ? go.hidden : true, goExist: !!go }; })()");
    if (!preInfo.preHidden) {
      if (preInfo.goExist && !preInfo.goHidden) {
        await js("document.getElementById('preGo').click(); true");
      } else {
        const preDetail = await js("(function(){ var p=document.getElementById('pre'); return ((p && p.innerText) || '').slice(0, 800); })()");
        throw new Error('导出前检查存在阻断项：' + preDetail);
      }
    }
    return preInfo;
  }
  result.currentStage = 'export';
  const occupiedLockFile = path.join(path.dirname(EXPORT_PATH), '~$' + path.basename(EXPORT_PATH));
  if (FAULT === 'export-occupied') {
    fs.mkdirSync(path.dirname(occupiedLockFile), { recursive: true });
    fs.writeFileSync(occupiedLockFile, 'injected-word-lock', 'utf8');
  }
  const preInfo = await triggerSelfExport();
  result.steps.exportPrecheck = preInfo;
  if (FAULT === 'export-occupied') {
    result.currentStage = 'export-occupied-cancel';
    await waitFor(function () {
      return result.calls.occupiedPrompts.length > 0;
    }, 30000, '导出目标占用提示');
    await sleep(500);
    const cancelUi = await js(`(function () {
      var root = document.getElementById('expDone');
      return { doneHidden: !!(root && root.hidden), toast: (document.getElementById('toast') || {}).textContent || '' };
    })()`);
    const occupiedProbe = {
      prompts: result.calls.occupiedPrompts.slice(),
      doneHidden: cancelUi.doneHidden,
      toast: cancelUi.toast,
      fileExists: fs.existsSync(EXPORT_PATH),
      lockStillExists: fs.existsSync(occupiedLockFile)
    };
    result.steps.exportOccupiedCancel = occupiedProbe;
    if (occupiedProbe.fileExists) throw new Error('占用取消后不应写出导出文件');
    try { fs.unlinkSync(occupiedLockFile); } catch (eUn) { }
    await sleep(350);
    result.currentStage = 'export-retry-after-cancel';
    await triggerSelfExport();
  }
  await waitFor(function () {
    if (!fs.existsSync(EXPORT_PATH)) return false;
    return fs.statSync(EXPORT_PATH).size > 1000;
  }, 30000, '导出 Word 文件');
  const expUi = await waitFor(async function () {
    const r = await js(`(function () {
      var root = document.getElementById('expDone');
      var body = document.getElementById('expDoneBody');
      var btns = body ? body.querySelectorAll('[data-exp-open]') : [];
      return { done: !!(root && !root.hidden), buttons: btns.length,
        sum: (document.getElementById('expDoneSum') || {}).textContent || '',
        pathText: btns.length ? btns[0].getAttribute('data-exp-open') : '' };
    })()`);
    return (r && r.done && r.buttons > 0) ? r : false;
  }, 12000, '导出完成界面');
  const expStat = fs.statSync(EXPORT_PATH);
  const fd = fs.openSync(EXPORT_PATH, 'r');
  const head = Buffer.alloc(2);
  try { fs.readSync(fd, head, 0, 2, 0); } finally { fs.closeSync(fd); }
  if (!(head[0] === 0x50 && head[1] === 0x4b)) throw new Error('导出 Word 不是有效 zip/docx');
  result.steps.exportDocx = { path: EXPORT_PATH, size: expStat.size, ui: expUi, saveDialogs: result.calls.saveDialogs.slice() };

  result.currentStage = 'open-exported';
  const clicked = await js("(function(){ var b=document.querySelector('#expDoneBody [data-exp-open]'); if(!b) return false; b.click(); return true; })()");
  if (!clicked) throw new Error('找不到打开导出文档按钮');
  await waitFor(function () {
    return result.calls.opened.some(function (p) { return samePath(p, EXPORT_PATH); });
  }, 6000, '打开导出文档 shell.openPath');
  result.steps.openExported = { opened: result.calls.opened.slice() };
  if (FAULT === 'export-occupied') {
    result.currentStage = 'export-batch-partial';
    const batchDir = path.join(path.dirname(EXPORT_PATH), 'batch-out');
    fs.mkdirSync(batchDir, { recursive: true });
    const batchLock = path.join(batchDir, '~$混合-占用取消.docx');
    fs.writeFileSync(batchLock, 'injected-word-lock', 'utf8');
    const promptsBeforeBatch = result.calls.occupiedPrompts.length;
    const batchRes = await js(`window.GBApi.exportAll({ conflictMode: 'overwrite', items: [
      { kind: 'self', fileName: '混合-正常', fills: [] },
      { kind: 'self', fileName: '混合-占用取消', fills: [] }
    ] })`);
    const batchOkPath = path.join(batchDir, '混合-正常.docx');
    const batchCanceledPath = path.join(batchDir, '混合-占用取消.docx');
    result.steps.exportBatchPartial = {
      res: batchRes,
      newPrompts: result.calls.occupiedPrompts.slice(promptsBeforeBatch),
      okFileExists: fs.existsSync(batchOkPath), okFileSize: fs.existsSync(batchOkPath) ? fs.statSync(batchOkPath).size : 0,
      canceledFileExists: fs.existsSync(batchCanceledPath), lockStillExists: fs.existsSync(batchLock)
    };
  }
  result.steps.phase2Done = true;
}

(async function main() {
  try {
    require(path.resolve(__dirname, '..', '..', 'desktop', 'main.js'));
    /* 冒烟模式：由 main.js 的 GB_SMOKE 流程自行退出（成功 0 / 失败 1），驱动不再跑页面操作 */
    if (PHASE === 'smoke') return;
    if (PHASE === 'exit') { await phaseExit(); return; }
    if (PHASE === 'crash') { await phaseCrash(); return; }
    if (PHASE === 'recover') await phaseRecover();
    else if (PHASE === '2') await phase2();
    else await phase1();
    result.ok = true;
    finish(0);
  } catch (e) {
    result.ok = false;
    result.failedStage = result.currentStage || '';
    result.error = String((e && e.stack) || e);
    try { result.toast = await js("(document.getElementById('toast') || {}).textContent || ''"); } catch (eT) { }
    finish(3);
  }
})();
