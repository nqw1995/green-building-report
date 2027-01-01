/* 保存冲突弹层：磁盘文件被外部修改时让用户选择“重新载入磁盘版本 / 另存为 / 取消”，
   并统一封装“采用磁盘正文后刷新主进程校验基线”的 IPC 调用（50378 与 50878 共用）。 */
(function (root) {
  'use strict';
  var cur = null;

  function el(id) {
    try { return root.document ? root.document.getElementById(id) : null; } catch (e) { return null; }
  }
  function hide() {
    var dlg = el('staleDlg');
    if (dlg) dlg.hidden = true;
    cur = null;
  }
  function bind() {
    var dlg = el('staleDlg');
    if (!dlg) return null;
    if (dlg.__staleBound) return;
    dlg.__staleBound = true;
    function take(name) {
      var fn = cur && cur[name];
      hide();
      if (typeof fn === 'function') {
        try { fn(); } catch (e) { }
      }
    }
    var bx = el('staleX'), bc = el('staleCancel'), br = el('staleReload'), bs = el('staleSaveAs');
    if (bx) bx.addEventListener('click', function () { take('onCancel'); });
    if (bc) bc.addEventListener('click', function () { take('onCancel'); });
    if (br) br.addEventListener('click', function () { take('onReload'); });
    if (bs) bs.addEventListener('click', function () { take('onSaveAs'); });
    dlg.addEventListener('click', function (ev) {
      if (ev.target === dlg) { take('onCancel'); }
    });
  }
  function show(opts) {
    opts = opts || {};
    bind();
    var dlg = el('staleDlg');
    if (!dlg) return false;
    cur = { onReload: opts.onReload, onSaveAs: opts.onSaveAs, onCancel: opts.onCancel };
    var sum = el('staleSum'), msg = el('staleMsg');
    var name = opts.fileName || '当前报告';
    if (sum) sum.textContent = name;
    if (msg) {
      msg.textContent = opts.message ||
        ('磁盘上的「' + name + '」已被其他程序或窗口修改，本次保存已取消，原文件未被覆盖。\n\n' +
          '「重新载入磁盘版本」会丢弃当前标签里尚未保存的修改，改用磁盘上的最新内容；' +
          '「另存为…」会把当前内容保存到新文件，不覆盖原文件。');
    }
    dlg.hidden = false;
    try {
      setTimeout(function () {
        var b = el('staleSaveAs');
        if (b && b.focus) { try { b.focus(); } catch (e) { } }
      }, 30);
    } catch (e2) { }
    return true;
  }
  /* 只有确认采用磁盘正文后才调用：把主进程文件锁基线对齐到刚读到的版本。 */
  function adoptBaseline(filePath, res) {
    var api = root.GBApi;
    if (!api || typeof api.adoptOpenFile !== 'function') return Promise.resolve({ ok: true });
    var p = (res && res.path) ? res.path : filePath;
    var payload = { path: p };
    if (res && res.mtimeMs != null && res.size != null) {
      payload.mtimeMs = res.mtimeMs;
      payload.size = res.size;
    }
    try {
      return Promise.resolve(api.adoptOpenFile(payload)).catch(function (e) {
        return { ok: false, error: String((e && e.message) || e) };
      });
    } catch (e2) {
      return Promise.resolve({ ok: false, error: String((e2 && e2.message) || e2) });
    }
  }

  root.GBFileStale = {
    show: show,
    close: hide,
    adoptBaseline: adoptBaseline,
    isOpen: function () { var d = el('staleDlg'); return !!(d && !d.hidden); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
