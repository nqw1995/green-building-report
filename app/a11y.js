/* 评分/选项/行增删等控件由 span/b（少量无 href 的 a）点击委托实现，默认无法用键盘 Tab 聚焦。
   这里统一补上 tabindex 与 ARIA 语义，并支持 Enter / Space 触发原生 click，不改各业务渲染逻辑。 */
(function () {
  'use strict';
  if (document.documentElement && document.documentElement.hasAttribute('data-gb-a11y')) return;
  if (document.documentElement) document.documentElement.setAttribute('data-gb-a11y', '1');

  var SEL = '.seg-i,.opt-i,.pc-opt,.opt-chip,.cbx,.bt528,.rc-add,.rc-del,.att-row-add,.att-row-del,.mf-btn,.tb-add,.tb724-add,.tb724-del,.tb728-add,.tb728-del,.ind-att-add,.ind-att-del,a:not([href])';
  var RADIO_SEL = '.seg-i';
  var CHECK_SEL = '.opt-i,.pc-opt,.opt-chip,.cbx,.bt528';
  var LINK_A_SEL = 'a[data-go]:not([href]),a[data-clause-link]:not([href]),a.sr-i:not([href]),a.exp-nav:not([href]),a.cl-link:not([href])';
  var NATIVE_SEL = 'button,input,select,textarea,a[href]';

  function isHidden(el) {
    if (!el || el.hidden) return true;
    if (el.style && el.style.visibility === 'hidden') return true;
    if (el.style && el.style.display === 'none') return true;
    return false;
  }

  function isOn(el) {
    if (!el || !el.classList) return false;
    if (el.matches(RADIO_SEL)) return el.classList.contains('on-y') || el.classList.contains('on-n') || el.classList.contains('on-u');
    return el.classList.contains('on');
  }

  function syncChecked(el) {
    if (!el || !el.matches || !el.matches(CHECK_SEL + ',' + RADIO_SEL)) return;
    var want = isOn(el) ? 'true' : 'false';
    if (el.getAttribute('aria-checked') !== want) el.setAttribute('aria-checked', want);
  }

  function syncOne(el) {
    if (!el || el.nodeType !== 1 || !el.matches || !el.matches(SEL)) return;
    if (isHidden(el)) {
      if (el.hasAttribute('tabindex')) el.removeAttribute('tabindex');
      return;
    }
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (!el.hasAttribute('role')) {
      if (el.matches(RADIO_SEL)) el.setAttribute('role', 'radio');
      else if (el.matches(CHECK_SEL)) el.setAttribute('role', 'checkbox');
      else if (el.matches(LINK_A_SEL)) el.setAttribute('role', 'link');
      else el.setAttribute('role', 'button');
    }
    if (!el.hasAttribute('aria-label') && !/\S/.test(el.textContent || '')) {
      var title = el.getAttribute('title');
      if (title) el.setAttribute('aria-label', title);
    }
    syncChecked(el);
  }

  function syncTree(root) {
    if (!root) return;
    if (root.nodeType === 1 && root.matches && root.matches(SEL)) syncOne(root);
    if (!root.querySelectorAll) return;
    var list = root.querySelectorAll(SEL);
    for (var i = 0; i < list.length; i++) syncOne(list[i]);
  }

  function closestControl(target) {
    if (!target || !target.closest) return null;
    if (target.closest(NATIVE_SEL)) return null;
    return target.closest(SEL);
  }

  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    var el = closestControl(e.target);
    if (!el || isHidden(el) || e.repeat) return;
    e.preventDefault();
    e.stopPropagation();
    el.click();
  }, true);

  document.addEventListener('click', function (e) {
    var t = e.target;
    var el = t && t.closest && t.closest(SEL);
    if (el) syncOne(el);
  }, false);

  /* ---------- 模态弹窗可访问性：统一 ARIA、焦点陷阱、打开/关闭焦点恢复与 Esc 兜底 ---------- */
  var MODAL_SEL = '.cls,.pre,.imp,.upd,.srch,.ai-mask,.sn-mask,.sn-prompt-mask,.tx-view';
  var FOCUSABLE_SEL = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var modalStates = [];
  var modalSyncTimer = 0;
  var syncingFocus = false;
  var escModalBefore = null;
  var MODAL_LABELS = { srch: '全局搜索', cls: '退出前保存当前界面', upd: '软件更新', updPrompt: '软件更新提示', imp: '导入识别文件', snMask: '条文范例库' };

  function dialogBoxOf(el) {
    if (!el) return el;
    if (el.matches && el.matches('.tx-view')) return el;
    var box = el.querySelector('.cls-box,.pre-box,.imp-box,.upd-box,.srch-box,.sn-box,.sn-prompt-box');
    return box || el;
  }
  function isModalVisible(el) {
    if (!el || !el.isConnected || el.hidden) return false;
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return true;
  }
  function modalZ(el) {
    try { var z = parseFloat(window.getComputedStyle(el).zIndex); return isNaN(z) ? 0 : z; } catch (e) { return 0; }
  }
  function visibleModals() {
    var all = document.querySelectorAll(MODAL_SEL), out = [];
    for (var i = 0; i < all.length; i++) {
      if (isModalVisible(all[i])) out.push({ el: all[i], i: i, z: modalZ(all[i]) });
    }
    out.sort(function (a, b) { return (a.z - b.z) || (a.i - b.i); });
    return out.map(function (x) { return x.el; });
  }
  function topModal() {
    var v = visibleModals();
    return v.length ? v[v.length - 1] : null;
  }
  /* 统一模态判断：供全局快捷键、静默更新提示、菜单加速键共用，避免后台操作穿透当前弹层 */
  function anyModalOpen() {
    return visibleModals().length > 0;
  }
  function isModalOpen(target) {
    if (!target) return anyModalOpen();
    var el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!el) return false;
    if (el.matches && el.matches(MODAL_SEL)) return isModalVisible(el);
    for (var i = 0; i < modalStates.length; i++) if (modalStates[i].el === el) return isModalVisible(el);
    return false;
  }
  try {
    window.GBModal = { anyOpen: anyModalOpen, isOpen: isModalOpen, top: topModal, visible: visibleModals };
  } catch (eModalApi) { }
  function autoModalLabel(el, box) {
    var sels = ['#clsTitle', '#preTitle', '#cfTitle', '#ipvTitle', '.pre-hd b', '.imp-hd b', '.upd-hd b', '.cls-main h3', '.sn-hd b', '.sn-prompt-title'];
    for (var i = 0; i < sels.length; i++) {
      var n = (box && box.querySelector && box.querySelector(sels[i])) || (el && el.querySelector && el.querySelector(sels[i]));
      if (n) {
        var t = String(n.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) return t.slice(0, 80);
      }
    }
    if (el && el.id && MODAL_LABELS[el.id]) return MODAL_LABELS[el.id];
    if (el && el.classList && el.classList.contains('tx-view')) return '原文图片预览';
    return '对话框';
  }
  function ensureModalSemantics(el, refreshLabel) {
    var box = dialogBoxOf(el);
    if (!box) return;
    if (!box.hasAttribute('role')) box.setAttribute('role', 'dialog');
    if (box.getAttribute('aria-modal') !== 'true') box.setAttribute('aria-modal', 'true');
    if (box.classList && box.classList.contains('tx-view') && !box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
    var auto = box.getAttribute('data-a11y-auto-label') === '1';
    if ((!box.hasAttribute('aria-label') && !box.hasAttribute('aria-labelledby')) || (auto && refreshLabel)) {
      var lbl = autoModalLabel(el, box);
      if (lbl) {
        box.setAttribute('aria-label', lbl);
        box.setAttribute('data-a11y-auto-label', '1');
      }
    }
  }
  function markModalsIn(root) {
    if (!root) return;
    if (root.nodeType === 1 && root.matches && root.matches(MODAL_SEL)) ensureModalSemantics(root, true);
    if (root.querySelectorAll) {
      var list = root.querySelectorAll(MODAL_SEL);
      for (var i = 0; i < list.length; i++) ensureModalSemantics(list[i], true);
    }
  }
  function isShownFocusable(el) {
    if (!el || !el.isConnected || el.disabled) return false;
    if (el.hidden || (el.closest && el.closest('[hidden]'))) return false;
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    try { if (el.getClientRects && el.getClientRects().length === 0) return false; } catch (e) { }
    return true;
  }
  function focusablesIn(modal) {
    var list = modal.querySelectorAll(FOCUSABLE_SEL), out = [];
    for (var i = 0; i < list.length; i++) if (isShownFocusable(list[i])) out.push(list[i]);
    return out;
  }
  function focusIntoModal(modal, preferInitial) {
    if (!modal) return false;
    var box = dialogBoxOf(modal);
    var list = focusablesIn(modal);
    if (list.length) {
      var target = list[0];
      if (preferInitial) {
        var auto = modal.querySelector('[data-modal-autofocus],[autofocus]');
        if (auto && isShownFocusable(auto)) target = auto;
      }
      try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { } }
      return true;
    }
    if (box) { try { box.focus({ preventScroll: true }); } catch (e3) { } }
    return false;
  }
  function modalStateFor(el) {
    for (var i = 0; i < modalStates.length; i++) if (modalStates[i].el === el) return modalStates[i];
    return null;
  }
  function prevFocusOk(el) {
    if (!el || !el.isConnected || el === document.body || el.disabled || !el.focus) return false;
    if (el.closest && el.closest('[hidden]')) return false;
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return true;
  }
  function syncModals() {
    if (!document.body) return;
    var visible = visibleModals();
    for (var i = 0; i < visible.length; i++) ensureModalSemantics(visible[i], true);
    var newly = [];
    for (i = 0; i < visible.length; i++) {
      var el = visible[i];
      if (!modalStateFor(el)) {
        var prev = document.activeElement;
        if (prev && el.contains(prev)) prev = null;
        modalStates.push({ el: el, prevFocus: prev });
        newly.push(el);
      }
    }
    var removed = [];
    for (i = modalStates.length - 1; i >= 0; i--) {
      if (visible.indexOf(modalStates[i].el) < 0) { removed.push(modalStates[i]); modalStates.splice(i, 1); }
    }
    var top = visible.length ? visible[visible.length - 1] : null;
    var restored = false;
    if (removed.length) {
      var cur = document.activeElement;
      var lost = !cur || cur === document.body || removed.some(function (st) { return st.el.contains(cur); });
      if (lost) {
        for (i = removed.length - 1; i >= 0; i--) {
          var pf = removed[i].prevFocus;
          if (prevFocusOk(pf) && !removed.some(function (st) { return st.el.contains(pf); })) {
            syncingFocus = true;
            try { pf.focus({ preventScroll: true }); restored = true; } catch (eR) { try { pf.focus(); restored = true; } catch (eR2) { } }
            syncingFocus = false;
            if (restored) break;
          }
        }
      }
    }
    if (top && !restored) {
      var active = document.activeElement;
      if (!top.contains(active)) {
        syncingFocus = true;
        focusIntoModal(top, newly.indexOf(top) >= 0);
        syncingFocus = false;
      }
    }
  }
  function scheduleModalSync() {
    if (modalSyncTimer) return;
    modalSyncTimer = setTimeout(function () { modalSyncTimer = 0; syncModals(); }, 0);
  }
  function fallbackCloseTarget(top) {
    if (!top) return null;
    if (top.classList && top.classList.contains('tx-view')) return top;
    if (top.id === 'imp') return top.querySelector('#impClose');
    if (top.id === 'pre') return top.querySelector('#preX') || top.querySelector('#preBack');
    if (top.id === 'cls') return top.querySelector('#clsCancel');
    if (top.id === 'updPrompt') return top.querySelector('#updPromptLater') || top.querySelector('#updPromptIgnore');
    var ids = ['#impClose', '#updClose', '#tplX', '#helpX', '#expX', '#expDoneX', '#bakDiffX', '#ipvX', '#cfX', '#snClose'];
    for (var i = 0; i < ids.length; i++) {
      var b = top.querySelector(ids[i]);
      if (b && !b.disabled) return b;
    }
    var generic = top.querySelector('.pre-hd button, .imp-hd button, .upd-hd button');
    return generic && !generic.disabled ? generic : null;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    var top = topModal();
    if (!top) return;
    var list = focusablesIn(top);
    if (!list.length) {
      e.preventDefault();
      var box = dialogBoxOf(top);
      if (box) { try { box.focus(); } catch (eF) { } }
      return;
    }
    var active = document.activeElement;
    var idx = list.indexOf(active);
    if (e.shiftKey) {
      if (idx <= 0) { e.preventDefault(); try { list[list.length - 1].focus(); } catch (eB) { } }
    } else if (idx < 0 || idx === list.length - 1) {
      e.preventDefault();
      try { list[0].focus(); } catch (eA) { }
    }
  }, true);
  document.addEventListener('focusin', function (e) {
    if (syncingFocus) return;
    var top = topModal();
    if (!top || top.contains(e.target)) return;
    syncingFocus = true;
    focusIntoModal(top, false);
    syncingFocus = false;
  }, true);
  window.addEventListener('keydown', function (e) {
    escModalBefore = e.key === 'Escape' ? topModal() : null;
  }, true);
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    var before = escModalBefore;
    escModalBefore = null;
    if (!before || !isModalVisible(before)) return;
    var top = topModal();
    if (!top || top !== before) return;
    var btn = fallbackCloseTarget(top);
    if (!btn) return;
    e.preventDefault();
    try { btn.click(); } catch (eC) { }
  }, false);

  function start() {
    markModalsIn(document);
    syncTree(document);
    syncModals();
    if (!window.MutationObserver || !document.documentElement) return;
    var mo = new MutationObserver(function (muts) {
      var modalDirty = false;
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'childList') {
          for (var j = 0; j < m.addedNodes.length; j++) {
            var n = m.addedNodes[j];
            if (n && n.nodeType === 1) {
              syncTree(n);
              if (n.matches && (n.matches(MODAL_SEL) || n.querySelector(MODAL_SEL) || (n.closest && n.closest(MODAL_SEL)))) modalDirty = true;
            }
          }
          for (var k = 0; k < m.removedNodes.length; k++) {
            var rn = m.removedNodes[k];
            if (rn && rn.nodeType === 1 && rn.matches && rn.matches(MODAL_SEL)) modalDirty = true;
          }
        } else if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
          if (m.attributeName === 'class') syncChecked(m.target);
          else if (m.attributeName === 'hidden' || m.attributeName === 'style') syncOne(m.target);
          if (m.target.matches && m.target.matches(MODAL_SEL)) modalDirty = true;
        }
      }
      if (modalDirty) scheduleModalSync();
    });
    try {
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    } catch (e) { }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();