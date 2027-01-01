/* 发现新版本提示框：启动静默检查命中新版时弹出一次，用户可稍后、忽略此版本或立即更新。
   国标 50378 与工业 50878 共用；具体下载/安装流程由各自更新面板的回调接管。
   “稍后”不写入 SEEN_KEY，下次启动仍会提醒；“忽略此版本”才写入 SEEN_KEY 不再提示本版本。 */
(function (root) {
  'use strict';
  var STD_ID = '';
  try {
    STD_ID = String((root.GB_STD_ID || (root.GBWindowContext && root.GBWindowContext.stdId) || 'default'))
      .replace(/[^\w.-]/g, '_');
  } catch (eStd) { STD_ID = 'default'; }
  /* 忽略版本按规范隔离：国标与工业标准共用本地存储，但各自独立提示；
     仍只匹配被忽略的那个版本号，新版本会重新提醒。 */
  var SEEN_KEY = 'gbrpt_update_prompted_v1__' + STD_ID;
  var RETRY_MS = 700;
  var pending = null;
  var retryTimer = 0;
  var visibleVer = '';

  function fmtSize(n) {
    if (!n) return '';
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  function alreadyPrompted(ver) {
    try { return localStorage.getItem(SEEN_KEY) === String(ver); } catch (e) { return false; }
  }
  function markPrompted(ver) {
    try { localStorage.setItem(SEEN_KEY, String(ver)); } catch (e) { }
  }

  function anyModalOpen() {
    try {
      if (root.GBModal && typeof root.GBModal.anyOpen === 'function') return root.GBModal.anyOpen();
      var list = document.querySelectorAll('.cls,.pre,.imp,.upd,.srch,.ai-mask,.sn-mask,.sn-prompt-mask,.tx-view');
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (!el || el.hidden) continue;
        var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
        return true;
      }
    } catch (e) { }
    return false;
  }

  function isEditable(el) {
    if (!el || el === document.body) return false;
    var tag = String(el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      var type = String(el.type || 'text').toLowerCase();
      return ['button', 'checkbox', 'radio', 'file', 'submit', 'reset', 'hidden', 'image'].indexOf(type) < 0;
    }
    return !!(el.isContentEditable || (el.closest && el.closest('[contenteditable="true"]')));
  }

  function userTyping() {
    try {
      if (document.visibilityState === 'hidden') return true;
      return isEditable(document.activeElement);
    } catch (e) { return false; }
  }

  function stopRetry() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = 0;
    }
  }
  function scheduleRetry() {
    if (retryTimer || !pending) return;
    retryTimer = setTimeout(function () {
      retryTimer = 0;
      if (!pending) return;
      tryShow();
    }, RETRY_MS);
  }

  function showNow(info, current, onGo) {
    var el = document.getElementById('updPrompt');
    if (!el) return false;
    var ver = String(info.version);
    visibleVer = ver;
    var title = document.getElementById('updPromptTitle');
    var cur = document.getElementById('updPromptCur');
    var meta = document.getElementById('updPromptMeta');
    var notes = document.getElementById('updPromptNotes');
    var later = document.getElementById('updPromptLater');
    var ignore = document.getElementById('updPromptIgnore');
    var go = document.getElementById('updPromptGo');
    if (!title || !cur || !meta || !notes || !later || !go) return false;

    title.textContent = '发现新版本 v' + ver;
    cur.textContent = current ? ('当前版本 v' + current) : '';
    meta.textContent = (info.size ? '安装包 ' + fmtSize(info.size) + ' · ' : '') +
      '点击“立即更新”会自动下载并安装，当前报告会先自动保存。';
    notes.textContent = (info.notes || '').slice(0, 4000) || '（本版本没有填写更新说明）';

    function onKey(ev) {
      if (ev.key === 'Escape' && !el.hidden) { ev.preventDefault(); close(); }
    }
    function close() {
      el.hidden = true;
      if (visibleVer === ver) visibleVer = '';
      document.removeEventListener('keydown', onKey);
      el.onmousedown = null;
      later.onclick = null;
      if (ignore) ignore.onclick = null;
      go.onclick = null;
      /* 弹窗打开期间若又收到另一版本的提示请求，当前关闭后再展示排队项 */
      if (pending) setTimeout(function () { if (pending) tryShow(); }, 0);
    }
    later.onclick = close;
    if (ignore) ignore.onclick = function () { markPrompted(ver); close(); };
    go.onclick = function () {
      markPrompted(ver);
      close();
      if (typeof onGo === 'function') {
        try { onGo(info, current); } catch (e) { }
      }
    };
    el.onmousedown = function (ev) { if (ev.target === el) close(); };
    document.addEventListener('keydown', onKey);
    el.hidden = false;
    /* 默认焦点放在安全的“稍后”，避免用户正在输入时按 Enter / 空格误触立即更新 */
    setTimeout(function () {
      if (el.hidden) return;
      try { later.focus(); } catch (e) { }
    }, 0);
    return true;
  }

  function tryShow() {
    if (!pending) return false;
    if (anyModalOpen() || userTyping()) {
      scheduleRetry();
      return false;
    }
    var p = pending;
    pending = null;
    stopRetry();
    return showNow(p.info, p.current, p.onGo);
  }

  function show(info, current, onGo) {
    if (!info || !info.version) return false;
    var el = document.getElementById('updPrompt');
    if (!el) return false;
    var ver = String(info.version);
    if (alreadyPrompted(ver)) return false;
    if (!el.hidden) {
      /* 同一版本已在展示：无需重复入队；不同版本排队到当前弹窗关闭后展示 */
      if (visibleVer === ver) return false;
      pending = { info: info, current: current, onGo: onGo };
      stopRetry();
      return true;
    }
    pending = { info: info, current: current, onGo: onGo };
    stopRetry();
    return tryShow();
  }

  try {
    document.addEventListener('focusout', function () {
      if (!pending) return;
      setTimeout(function () { if (pending) tryShow(); }, 0);
    }, true);
    document.addEventListener('visibilitychange', function () {
      if (pending && document.visibilityState === 'visible') tryShow();
    });
  } catch (eBind) { }

  root.GBUpdatePrompt = { show: show, SEEN_KEY: SEEN_KEY };
})(typeof window !== 'undefined' ? window : globalThis);
