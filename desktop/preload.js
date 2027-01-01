const { contextBridge, ipcRenderer, webUtils } = require('electron');

/* 测试页（?__test=1）审计：未注册 handler 的 invoke 仍按原样拒绝，同时把通道计数上报给回归框架，
   避免测试窗口里的页面未捕获拒绝被 console 日志淹没后漏算失败。正式窗口不带 __test 参数，不启用审计。 */
const TEST_IPC_AUDIT = (function () {
  try { return typeof location !== 'undefined' && /[?&]__test=1(?:&|$)/.test(String(location.search || '')); }
  catch (e) { return false; }
})();
const rawInvoke = ipcRenderer.invoke.bind(ipcRenderer);
function invoke(channel) {
  const args = Array.prototype.slice.call(arguments, 1);
  const p = rawInvoke.apply(null, [channel].concat(args));
  if (!TEST_IPC_AUDIT) return p;
  return p.catch(function (err) {
    try {
      const msg = String((err && err.message) || err);
      if (/No handler registered/i.test(msg)) {
        ipcRenderer.send('test:ipc-audit', { type: 'no-handler', channel: String(channel || ''), message: msg.slice(0, 300) });
      }
    } catch (eAudit) { }
    throw err;
  });
}

/* 所有事件订阅都返回取消函数，页面重新绑定/关闭时可移除监听，避免 ipcRenderer 监听器累积。 */
function sub(channel, fn) {
  const h = (e, ...args) => { try { fn(...args); } catch (_) { } };
  ipcRenderer.on(channel, h);
  return () => { try { ipcRenderer.removeListener(channel, h); } catch (_) { } };
}

/* 主进程在 did-finish-load 时就会发 win:new-tab / win:open-file，关窗时也会立即发 app:ask-close；
   页面脚本（尤其动态加载的规范主脚本）可能还没执行到 onXxx 注册。preload 比页面脚本更早运行，
   先接住这三类事件，等页面订阅时按顺序回放；已订阅后直接转交，保证不丢也不重复。 */
const EARLY_EVENT_CHANNELS = ['win:new-tab', 'win:open-file', 'app:ask-close'];
const EARLY_EVENT_QUEUE = { 'win:new-tab': [], 'win:open-file': [], 'app:ask-close': [] };
const EARLY_EVENT_SUBS = { 'win:new-tab': [], 'win:open-file': [], 'app:ask-close': [] };
EARLY_EVENT_CHANNELS.forEach(function (channel) {
  ipcRenderer.on(channel, (e, ...args) => {
    const list = EARLY_EVENT_SUBS[channel];
    if (!list.length) {
      if (EARLY_EVENT_QUEUE[channel].length < 50) EARLY_EVENT_QUEUE[channel].push(args);
      return;
    }
    list.slice().forEach(function (fn) { try { fn(...args); } catch (_) { } });
  });
});
function subBuffered(channel, fn) {
  const list = EARLY_EVENT_SUBS[channel];
  if (!list) return sub(channel, fn);
  const h = (...args) => { try { fn(...args); } catch (_) { } };
  list.push(h);
  const queued = EARLY_EVENT_QUEUE[channel].splice(0);
  queued.forEach(function (args) { try { h(...args); } catch (_) { } });
  return () => {
    const i = list.indexOf(h);
    if (i >= 0) list.splice(i, 1);
  };
}

/* 冷启动同步拿主进程绑定的窗口规范上下文（不经过 URL query，也不等异步 IPC）。
   测试夹具直接建 BrowserWindow 没跑 main.js handler 时回退到 50378 默认包，保证页面照常启动。 */
const DEFAULT_BOOT_CONTEXT = {
  stdId: 'gb50378-2024',
  wid: 0,
  loadGen: 0,
  persist: false,
  standard: {
    id: 'gb50378-2024',
    name: 'GB/T 50378-2019（2024年版）· 预评价',
    shortName: 'GB/T 50378',
    title: '绿色建筑评价标准',
    scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'],
    dataParts: ['data/meta.js', 'data/ch04.js', 'data/ch05.js', 'data/ch06.js', 'data/ch07.js', 'data/ch08.js', 'data/ch09.js'],
    ruleParts: ['rules/05-acoustics.js', 'rules/05-lighting.js', 'rules/05-hvac-thermal.js', 'rules/05-thermal-daylight.js', 'rules/05-indoor-air.js',
      'rules/05-envelope-window.js', 'rules/06-community-services.js', 'rules/08-site-822.js', 'rules/07-envelope-energy.js',
      'rules/07-hvac-system.js', 'rules/07-import-state.js', 'rules/07-equipment-726.js', 'rules/08-water-sponge.js',
      'rules/07-water-7210.js', 'rules/07-728.js', 'rules/09-renewable.js', 'rules/apply-import.js'],
    appParts: ['scoring.js', 'pages.js', 'ai-direct.js', 'ai-tables.js', 'ai-protect.js', 'multifile.js', 'render-clause.js', 'events.js', 'export-import.js', 'sz-export.js', 'files-tabs.js', 'help-template.js', 'exit-ui.js', 'snippets-50378.js', 'search-tables.js', 'clause-tables.js', 'explanation.js', 'export-check.js', 'update-ui.js']
  }
};
let BOOT_CONTEXT = DEFAULT_BOOT_CONTEXT;
try {
  const ctx = ipcRenderer.sendSync('win:context');
  if (ctx && typeof ctx === 'object' && typeof ctx.stdId === 'string' && ctx.stdId) BOOT_CONTEXT = ctx;
} catch (e) { }
try { contextBridge.exposeInMainWorld('GBWindowContext', BOOT_CONTEXT); } catch (e) { }

/* 全局偏好快照：由主进程共享文件经 win:context 同步带过来；临时分区窗口也能拿到相同主题/模型配置/说明已读状态。
   主进程修改后会广播 prefs:changed，boot.js 据此更新 localStorage 并通知界面。 */
const SHARED_PREFS = { theme: null, aiCfg: null, helpSeen: false };
function applySharedPrefsPatch(patch) {
  if (!patch || typeof patch !== 'object') return;
  if (Object.prototype.hasOwnProperty.call(patch, 'theme')) {
    SHARED_PREFS.theme = (patch.theme === 'dark' || patch.theme === 'light') ? patch.theme : null;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'aiCfg')) {
    SHARED_PREFS.aiCfg = (patch.aiCfg && typeof patch.aiCfg === 'object' && !Array.isArray(patch.aiCfg)) ? patch.aiCfg : null;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'helpSeen')) SHARED_PREFS.helpSeen = patch.helpSeen === true;
}
try { applySharedPrefsPatch(BOOT_CONTEXT && BOOT_CONTEXT.prefs); } catch (ePrefBoot) { }
ipcRenderer.on('prefs:changed', (e, patch) => { try { applySharedPrefsPatch(patch); } catch (ePrefEvt) { } });

/* 自动存档请求携带本页面加载时的规范与世代标识，主进程据此拒绝旧页面卸载时的迟到写入 */
function autosaveMeta() {
  return { stdId: String(BOOT_CONTEXT.stdId || ''), loadGen: Number(BOOT_CONTEXT.loadGen) || 0 };
}

contextBridge.exposeInMainWorld('GBApi', {
  isDesktop: true,
  platform: process.platform,
  version: process.versions.electron,
  saveFile: (payload) => invoke('save-file', payload),
  saveProject: (payload) => invoke('save-project', payload),
  /* 本机自动存档：主窗口写主进程文件（不受 localStorage 5MB 配额限制） */
  autosaveGet: () => invoke('autosave:get'),
  autosaveSet: (content) => invoke('autosave:set', Object.assign({ content: String(content == null ? '' : content) }, autosaveMeta())),
  autosavePatch: (patch) => invoke('autosave:patch', Object.assign({}, patch || {}, autosaveMeta())),
  /* 标签正文解析失败时上报给主进程，把对应自动存档文件加入保护清单，避免后续清理误删 */
  autosaveProtect: (ids) => invoke('autosave:protect', Array.isArray(ids) ? ids.map(String) : []),
  /* 数据异常页「重置本机存档」：主进程的 v2 存档也要一起清，否则重载又把坏数据读回来 */
  autosaveClear: () => invoke('autosave:clear'),
  prefs: {
    get: (key) => {
      try {
        if (key === 'theme') return SHARED_PREFS.theme;
        if (key === 'helpSeen') return !!SHARED_PREFS.helpSeen;
        if (key === 'aiCfg') return SHARED_PREFS.aiCfg ? JSON.parse(JSON.stringify(SHARED_PREFS.aiCfg)) : null;
      } catch (e) { }
      return null;
    },
    set: (key, value) => invoke('prefs:set', { key: String(key || ''), value: value }).then(function (r) {
      if (r && r.ok && r.prefs) applySharedPrefsPatch(r.prefs);
      return r || { ok: false };
    }).catch(function () { return { ok: false }; }),
    onChange: (cb) => sub('prefs:changed', (patch) => { try { cb(patch || {}); } catch (e) { } })
  },
  openProject: () => invoke('open-project'),
  backupList: () => invoke('backup:list'),
  readBackup: (payload) => invoke('backup:read', payload),
  restoreBackup: (payload) => invoke('backup:restore', payload),
  openBackupDir: (id) => invoke('backup:open-dir', { id: id || '' }),
  exportDocx: (payload) => invoke('export-docx', payload),
  exportInd: (payload) => invoke('export-ind', payload),
  exportIndMaterials: (payload) => invoke('export-ind-materials', payload),
  exportIndShenzhen: (payload) => invoke('export-ind-shenzhen', payload),
  exportIndAll: (payload) => invoke('export-ind-all', payload),
  exportShenzhen: (payload) => invoke('export-shenzhen', payload),
  exportReview: (payload) => invoke('export-review', payload),
  exportChecklist: (payload) => invoke('export-checklist', payload),
  exportMaterials: (payload) => invoke('export-materials', payload),
  exportAll: (payload) => invoke('export-all', payload),
  onExportProgress: (cb) => sub('export:progress', cb),
  templates: {
    list: () => invoke('tpl:list'),
    upload: (kind, cfg, aiChoice) => invoke('tpl:upload', {
      kind: kind || '', cfg: cfg || null, aiChoice: aiChoice === 'model' ? 'model' : 'local'
    }),
    remap: (kind, id, cfg, aiChoice) => invoke('tpl:remap', {
      kind: kind || '', id: id || '', cfg: cfg || null, aiChoice: aiChoice === 'model' ? 'model' : ''
    }),
    setActive: (kind, id) => invoke('tpl:set-active', { kind: kind || '', id: id || '' }),
    remove: (kind, id) => invoke('tpl:remove', { kind: kind || '', id: id || '' })
  },
  snippets: {
    list: () => invoke('snippets:list'),
    add: (items) => invoke('snippets:add', { items: Array.isArray(items) ? items : [] }),
    renameProject: (title, newTitle) => invoke('snippets:rename-project', { title: String(title || ''), newTitle: String(newTitle || '') }),
    update: (kind, clauseId, id, patch) => invoke('snippets:update', Object.assign({ kind, clauseId, id }, patch || {})),
    setBt: (kind, clauseId, id, bt) => invoke('snippets:set-bt', { kind, clauseId, id, bt: bt || '' }),
    remove: (kind, clauseId, id) => invoke('snippets:delete', { kind, clauseId, id }),
    deleteProject: (title) => invoke('snippets:delete-project', { title: String(title || '') }),
    clear: () => invoke('snippets:clear'),
    exportPack: () => invoke('snippets:export'),
    importPack: (clauseId) => invoke('snippets:import-pack', { clauseId: clauseId || '' }),
    pickSources: (jobId) => invoke('snippets:pick-sources', { jobId: String(jobId || '') }),
    cancelPickSources: (jobId) => invoke('snippets:cancel-pick', { jobId: String(jobId || '') }),
    onPickProgress: (cb) => sub('snippets:pick-progress', cb)
  },
  exportListDir: (payload) => invoke('export:list-dir', payload),
  exportMkdir: (payload) => invoke('export:mkdir', payload),
  exportOpenFile: (payload) => invoke('export:open-file', payload),
  exportOpenDir: (payload) => invoke('export:open-dir', payload),
  openPdf: (filePath, page) => invoke('open-pdf', { filePath, page }),
  pickDoc: (opts) => invoke('pick-doc', opts),
  importReport: (filePath) => invoke('pick-report', filePath),
  readDoc: (filePath, opts) => invoke('read-doc', filePath, opts),
  pickDocs: () => invoke('pick-docs'),
  readDocs: (paths, opts) => invoke('read-docs', paths, opts),
  cancelReadDocs: (id) => invoke('read-docs-cancel', id),
  onReadProgress: (cb) => sub('read-docs:progress', cb),
  readImage: (filePath) => invoke('read-image', filePath),
  readPdfImages: (filePath, pages) => invoke('read-pdf-images', filePath, pages),
  aiTest: (cfg) => invoke('ai-test', cfg),
  aiChat: (payload) => invoke('ai-chat', payload),
  saveSecret: (value) => invoke('secret-save', value),
  hasSecret: (base) => invoke('secret-has', base),
  clearSecret: () => invoke('secret-clear'),
  /* 取真实拖拽文件的本机路径。登记能力用异步 send，绝不在 drop 事件里 sendSync：
     同步 IPC 会卡住渲染线程，主进程正忙或拖入路径在慢盘/网络盘上时整个窗口假死。
     同一渲染进程的 send 会先于随后发起的 invoke（file:read/read-doc 等）到达主进程。 */
  pathOf: (file) => {
    try {
      const p = webUtils.getPathForFile(file) || '';
      if (p) ipcRenderer.send('path:grant', p);
      return p;
    } catch (e) { return ''; }
  },
  pathsOf: (files) => {
    const out = [];
    try {
      const n = files && files.length ? files.length : 0;
      for (let i = 0; i < n; i++) {
        const p = webUtils.getPathForFile(files[i]) || '';
        if (p) { out.push(p); ipcRenderer.send('path:grant', p); }
      }
    } catch (e) { }
    return out;
  },
  update: {
    info: () => invoke('update:info'),
    config: (patch) => invoke('update:config', patch),
    check: () => invoke('update:check'),
    download: (info) => invoke('update:download', info),
    apply: (payload) => invoke('update:apply', payload),
    publish: (payload) => invoke('update:publish', payload),
    onProgress: (fn) => sub('update:progress', fn),
    onLog: (fn) => sub('update:log', fn)
  },
  onMenu: (handler) => {
    const offs = [];
    ['new', 'open', 'save', 'saveAs', 'importReport', 'report', 'update', 'help'].forEach(k => {
      offs.push(sub('menu:' + k, () => handler(k)));
    });
    return () => { offs.forEach(function (off) { off(); }); };
  },
  /* 退出确认 + 界面记忆 */
  onAskClose: (fn) => subBuffered('app:ask-close', (info) => fn(info || {})),
  ackClose: () => ipcRenderer.send('app:close-ack'),
  closeApp: (payload) => invoke('app:close', payload),
  cancelClose: () => ipcRenderer.send('app:close-cancel'),
  requestCloseWindow: () => ipcRenderer.send('win:request-close'),
  readTextFile: (filePath) => invoke('file:read', filePath),
  adoptOpenFile: (payload) => invoke('file:adopt', payload),
  releaseFile: (filePath) => invoke('file:release', filePath),
  uiState: {
    get: () => invoke('ui-state:get'),
    set: (patch) => invoke('ui-state:set', patch)
  },
  /* 多窗口：清单与窗口聚焦 */
  winList: () => invoke('win:query'),
  onWinList: (fn) => sub('win:list', (d) => fn(d || {})),
  winLabel: (payload) => ipcRenderer.send('win:label', payload || {}),
  winFocus: (id) => invoke('win:focus', id),
  /* 多规范：左上角切换、新建指定规范、跨规范窗口事件 */
  standardList: () => invoke('standard:list'),
  standardSwitch: (stdId, blank) => invoke('standard:switch', { stdId: stdId || '', blank: !!blank }),
  standardNew: (stdId, blank) => invoke('standard:new', { stdId: stdId || '', blank: !!blank }),
  onNewTab: (fn) => subBuffered('win:new-tab', () => fn()),
  onOpenFile: (fn) => subBuffered('win:open-file', (p) => fn(String(p || '')))
});