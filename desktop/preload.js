const { contextBridge, ipcRenderer, webUtils } = require('electron');

/* 所有事件订阅都返回取消函数，页面重新绑定/关闭时可移除监听，避免 ipcRenderer 监听器累积。 */
function sub(channel, fn) {
  const h = (e, ...args) => { try { fn(...args); } catch (_) { } };
  ipcRenderer.on(channel, h);
  return () => { try { ipcRenderer.removeListener(channel, h); } catch (_) { } };
}

contextBridge.exposeInMainWorld('GBApi', {
  isDesktop: true,
  platform: process.platform,
  version: process.versions.electron,
  saveFile: (payload) => ipcRenderer.invoke('save-file', payload),
  saveProject: (payload) => ipcRenderer.invoke('save-project', payload),
  /* 本机自动存档：主窗口写主进程文件（不受 localStorage 5MB 配额限制） */
  autosaveGet: () => ipcRenderer.invoke('autosave:get'),
  autosaveSet: (content) => ipcRenderer.invoke('autosave:set', content),
  autosavePatch: (patch) => ipcRenderer.invoke('autosave:patch', patch),
  /* 数据异常页「重置本机存档」：主进程的 v2 存档也要一起清，否则重载又把坏数据读回来 */
  autosaveClear: () => ipcRenderer.invoke('autosave:clear'),
  openProject: () => ipcRenderer.invoke('open-project'),
  backupList: () => ipcRenderer.invoke('backup:list'),
  restoreBackup: (payload) => ipcRenderer.invoke('backup:restore', payload),
  openBackupDir: (id) => ipcRenderer.invoke('backup:open-dir', { id: id || '' }),
  exportDocx: (payload) => ipcRenderer.invoke('export-docx', payload),
  exportShenzhen: (payload) => ipcRenderer.invoke('export-shenzhen', payload),
  exportReview: (payload) => ipcRenderer.invoke('export-review', payload),
  exportChecklist: (payload) => ipcRenderer.invoke('export-checklist', payload),
  exportMaterials: (payload) => ipcRenderer.invoke('export-materials', payload),
  exportAll: (payload) => ipcRenderer.invoke('export-all', payload),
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
  exportListDir: (payload) => ipcRenderer.invoke('export:list-dir', payload),
  exportMkdir: (payload) => ipcRenderer.invoke('export:mkdir', payload),
  exportOpenFile: (payload) => ipcRenderer.invoke('export:open-file', payload),
  exportOpenDir: (payload) => ipcRenderer.invoke('export:open-dir', payload),
  openBackup: () => ipcRenderer.invoke('open-backup'),
  openPdf: (filePath, page) => ipcRenderer.invoke('open-pdf', { filePath, page }),
  pickPdf: () => ipcRenderer.invoke('pick-pdf'),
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
  hasSecret: () => ipcRenderer.invoke('secret-has'),
  clearSecret: () => ipcRenderer.invoke('secret-clear'),
  pathOf: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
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
  onAskClose: (fn) => sub('app:ask-close', (info) => fn(info || {})),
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
  /* 多窗口：清单、切换、在新窗口打开 */
  winList: () => ipcRenderer.invoke('win:query'),
  onWinList: (fn) => sub('win:list', (d) => fn(d || {})),
  winLabel: (payload) => ipcRenderer.send('win:label', payload || {}),
  winFocus: (id) => ipcRenderer.invoke('win:focus', id),
  winNew: (filePath) => ipcRenderer.invoke('win:open-new', filePath || ''),
  winNewContent: (name, content) => ipcRenderer.invoke('win:open-new-content', { name: name || '', content: content || '' }),
  bootstrap: () => ipcRenderer.invoke('win:bootstrap')
});