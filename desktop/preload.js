const { contextBridge, ipcRenderer, webUtils } = require('electron');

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
  saveFile: (payload) => ipcRenderer.invoke('save-file', payload),
  saveProject: (payload) => ipcRenderer.invoke('save-project', payload),
  /* 本机自动存档：主窗口写主进程文件（不受 localStorage 5MB 配额限制） */
  autosaveGet: () => ipcRenderer.invoke('autosave:get'),
  autosaveSet: (content) => ipcRenderer.invoke('autosave:set', Object.assign({ content: String(content == null ? '' : content) }, autosaveMeta())),
  autosavePatch: (patch) => ipcRenderer.invoke('autosave:patch', Object.assign({}, patch || {}, autosaveMeta())),
  /* 标签正文解析失败时上报给主进程，把对应自动存档文件加入保护清单，避免后续清理误删 */
  autosaveProtect: (ids) => ipcRenderer.invoke('autosave:protect', Array.isArray(ids) ? ids.map(String) : []),
  /* 数据异常页「重置本机存档」：主进程的 v2 存档也要一起清，否则重载又把坏数据读回来 */
  autosaveClear: () => ipcRenderer.invoke('autosave:clear'),
  prefs: {
    get: (key) => {
      try {
        if (key === 'theme') return SHARED_PREFS.theme;
        if (key === 'helpSeen') return !!SHARED_PREFS.helpSeen;
        if (key === 'aiCfg') return SHARED_PREFS.aiCfg ? JSON.parse(JSON.stringify(SHARED_PREFS.aiCfg)) : null;
      } catch (e) { }
      return null;
    },
    set: (key, value) => ipcRenderer.invoke('prefs:set', { key: String(key || ''), value: value }).then(function (r) {
      if (r && r.ok && r.prefs) applySharedPrefsPatch(r.prefs);
      return r || { ok: false };
    }).catch(function () { return { ok: false }; }),
    onChange: (cb) => sub('prefs:changed', (patch) => { try { cb(patch || {}); } catch (e) { } })
  },
  openProject: () => ipcRenderer.invoke('open-project'),
  backupList: () => ipcRenderer.invoke('backup:list'),
  readBackup: (payload) => ipcRenderer.invoke('backup:read', payload),
  restoreBackup: (payload) => ipcRenderer.invoke('backup:restore', payload),
  openBackupDir: (id) => ipcRenderer.invoke('backup:open-dir', { id: id || '' }),
  exportDocx: (payload) => ipcRenderer.invoke('export-docx', payload),
  exportInd: (payload) => ipcRenderer.invoke('export-ind', payload),
  exportIndMaterials: (payload) => ipcRenderer.invoke('export-ind-materials', payload),
  exportIndShenzhen: (payload) => ipcRenderer.invoke('export-ind-shenzhen', payload),
  exportIndAll: (payload) => ipcRenderer.invoke('export-ind-all', payload),
  exportShenzhen: (payload) => ipcRenderer.invoke('export-shenzhen', payload),
  exportReview: (payload) => ipcRenderer.invoke('export-review', payload),
  exportChecklist: (payload) => ipcRenderer.invoke('export-checklist', payload),
  exportMaterials: (payload) => ipcRenderer.invoke('export-materials', payload),
  exportAll: (payload) => ipcRenderer.invoke('export-all', payload),
  onExportProgress: (cb) => sub('export:progress', cb),
  templates: {
    list: () => ipcRenderer.invoke('tpl:list'),
    upload: (kind, cfg, aiChoice) => ipcRenderer.invoke('tpl:upload', {
      kind: kind || '', cfg: cfg || null, aiChoice: aiChoice === 'model' ? 'model' : 'local'
    }),
    remap: (kind, id, cfg, aiChoice) => ipcRenderer.invoke('tpl:remap', {
      kind: kind || '', id: id || '', cfg: cfg || null, aiChoice: aiChoice === 'model' ? 'model' : ''
    }),
    setActive: (kind, id) => ipcRenderer.invoke('tpl:set-active', { kind: kind || '', id: id || '' }),
    remove: (kind, id) => ipcRenderer.invoke('tpl:remove', { kind: kind || '', id: id || '' })
  },
  snippets: {
    list: () => ipcRenderer.invoke('snippets:list'),
    add: (items) => ipcRenderer.invoke('snippets:add', { items: Array.isArray(items) ? items : [] }),
    renameProject: (title, newTitle) => ipcRenderer.invoke('snippets:rename-project', { title: String(title || ''), newTitle: String(newTitle || '') }),
    update: (kind, clauseId, id, patch) => ipcRenderer.invoke('snippets:update', Object.assign({ kind, clauseId, id }, patch || {})),
    setBt: (kind, clauseId, id, bt) => ipcRenderer.invoke('snippets:set-bt', { kind, clauseId, id, bt: bt || '' }),
    remove: (kind, clauseId, id) => ipcRenderer.invoke('snippets:delete', { kind, clauseId, id }),
    deleteProject: (title) => ipcRenderer.invoke('snippets:delete-project', { title: String(title || '') }),
    clear: () => ipcRenderer.invoke('snippets:clear'),
    exportPack: () => ipcRenderer.invoke('snippets:export'),
    importPack: (clauseId) => ipcRenderer.invoke('snippets:import-pack', { clauseId: clauseId || '' }),
    pickSources: (jobId) => ipcRenderer.invoke('snippets:pick-sources', { jobId: String(jobId || '') }),
    cancelPickSources: (jobId) => ipcRenderer.invoke('snippets:cancel-pick', { jobId: String(jobId || '') }),
    onPickProgress: (cb) => sub('snippets:pick-progress', cb)
  },
  exportListDir: (payload) => ipcRenderer.invoke('export:list-dir', payload),
  exportMkdir: (payload) => ipcRenderer.invoke('export:mkdir', payload),
  exportOpenFile: (payload) => ipcRenderer.invoke('export:open-file', payload),
  exportOpenDir: (payload) => ipcRenderer.invoke('export:open-dir', payload),
  openPdf: (filePath, page) => ipcRenderer.invoke('open-pdf', { filePath, page }),
  pickDoc: (opts) => ipcRenderer.invoke('pick-doc', opts),
  importReport: (filePath) => ipcRenderer.invoke('pick-report', filePath),
  readDoc: (filePath, opts) => ipcRenderer.invoke('read-doc', filePath, opts),
  pickDocs: () => ipcRenderer.invoke('pick-docs'),
  readDocs: (paths, opts) => ipcRenderer.invoke('read-docs', paths, opts),
  cancelReadDocs: (id) => ipcRenderer.invoke('read-docs-cancel', id),
  onReadProgress: (cb) => sub('read-docs:progress', cb),
  readImage: (filePath) => ipcRenderer.invoke('read-image', filePath),
  readPdfImages: (filePath, pages) => ipcRenderer.invoke('read-pdf-images', filePath, pages),
  aiTest: (cfg) => ipcRenderer.invoke('ai-test', cfg),
  aiChat: (payload) => ipcRenderer.invoke('ai-chat', payload),
  saveSecret: (value) => ipcRenderer.invoke('secret-save', value),
  hasSecret: (base) => ipcRenderer.invoke('secret-has', base),
  clearSecret: () => ipcRenderer.invoke('secret-clear'),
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
    info: () => ipcRenderer.invoke('update:info'),
    config: (patch) => ipcRenderer.invoke('update:config', patch),
    check: () => ipcRenderer.invoke('update:check'),
    download: (info) => ipcRenderer.invoke('update:download', info),
    apply: (payload) => ipcRenderer.invoke('update:apply', payload),
    publish: (payload) => ipcRenderer.invoke('update:publish', payload),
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
  closeApp: (payload) => ipcRenderer.invoke('app:close', payload),
  cancelClose: () => ipcRenderer.send('app:close-cancel'),
  requestCloseWindow: () => ipcRenderer.send('win:request-close'),
  readTextFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  releaseFile: (filePath) => ipcRenderer.invoke('file:release', filePath),
  uiState: {
    get: () => ipcRenderer.invoke('ui-state:get'),
    set: (patch) => ipcRenderer.invoke('ui-state:set', patch)
  },
  /* 多窗口：清单与窗口聚焦 */
  winList: () => ipcRenderer.invoke('win:query'),
  onWinList: (fn) => sub('win:list', (d) => fn(d || {})),
  winLabel: (payload) => ipcRenderer.send('win:label', payload || {}),
  winFocus: (id) => ipcRenderer.invoke('win:focus', id),
  /* 多规范：左上角切换、新建指定规范、跨规范窗口事件 */
  standardList: () => ipcRenderer.invoke('standard:list'),
  standardSwitch: (stdId, blank) => ipcRenderer.invoke('standard:switch', { stdId: stdId || '', blank: !!blank }),
  standardNew: (stdId, blank) => ipcRenderer.invoke('standard:new', { stdId: stdId || '', blank: !!blank }),
  onNewTab: (fn) => subBuffered('win:new-tab', () => fn()),
  onOpenFile: (fn) => subBuffered('win:open-file', (p) => fn(String(p || '')))
});