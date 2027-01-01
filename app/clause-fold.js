/* 小窗口条文顶部折叠（方案 1 固定展开 / 方案 2 滚动折叠 / 方案 3 悬停展开，默认方案 2）。
   方案 2：条文刚打开时保持完整展开，向下滚动后折叠；方案 3：默认折叠，鼠标移入展开，点击条文固定，
   移出且未固定时折叠。偏好按窗口分区持久化在 localStorage：持久窗口按规范 stdId 区分命名空间，
   临时窗口各自使用独立 session 分区，避免多个默认分区窗口互相覆盖。宽窗口不受本功能影响。 */
(function () {
  'use strict';
  var MODE_KEY_BASE = 'gbrpt_clause_small_mode';
  var SMALL_HEIGHT = 1100;
  var FOLD_AT = 56;
  var MODE_LABEL = { '1': '小窗：固定展开', '2': '小窗：滚动折叠', '3': '小窗：悬停展开' };
  var MODE_DESC = {
    '1': '固定展开（点击切换为滚动折叠）',
    '2': '滚动折叠（点击切换为悬停展开）',
    '3': '悬停展开（点击切换为固定展开）'
  };
  var state = {
    key: '', manual: '', folded: false, pinned: false, hovered: false,
    foldAt: 0, cardTopDoc: 0, expandedH: 0, foldedH: 0, baseMarginBottom: 0,
    extraSpace: 0, skipAnim: false
  };
  var inited = false;
  var scrollScheduled = false;

  function modeKey() {
    var ctx = window.GBWindowContext || {};
    var stdId = String(ctx.stdId || 'gb50378-2024');
    return MODE_KEY_BASE + ':' + stdId;
  }
  function modeRead() {
    try {
      var v = localStorage.getItem(modeKey());
      if (MODE_LABEL[v]) return v;
      /* 兼容旧版本未分命名空间的偏好；只读不写，切换模式时写入当前窗口所属命名空间 */
      var legacy = localStorage.getItem(MODE_KEY_BASE);
      if (MODE_LABEL[legacy]) return legacy;
    } catch (e) { }
    return '2';
  }
  function modeWrite(v) {
    try { localStorage.setItem(modeKey(), MODE_LABEL[v] ? v : '2'); } catch (e) { }
  }
  function nextMode(v) {
    return v === '1' ? '2' : v === '2' ? '3' : '1';
  }
  function viewportHeight() {
    return window.innerHeight || document.documentElement.clientHeight || 0;
  }
  function isSmall() {
    return viewportHeight() <= SMALL_HEIGHT;
  }
  function scrollY() {
    return window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
  }
  function cardEl() {
    return document.querySelector('#view .clause-top');
  }
  function cardKey(card) {
    if (!card) return '';
    var k = card.getAttribute('data-clause-id') || '';
    return k || location.hash || '';
  }
  function syncSmallClass() {
    try { document.documentElement.classList.toggle('clause-small', isSmall()); } catch (e) { }
  }
  function defaultFolded() {
    return false;
  }
  function stickyOffset(card) {
    var v = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--sticky-top'));
    if (isFinite(v)) return v;
    var t = parseFloat(window.getComputedStyle(card).top);
    return isFinite(t) ? t : 0;
  }
  /* 方案 2：条文卡片先按文档流自然上滚；滚到卡片底部的「条文说明」按钮行接近吸顶线时，
     在卡片底边对齐紧凑栏底边的位置折叠，并用 margin 补回差值，保证正文不跳动 */
  function measureCardMetrics(card, resetTop) {
    if (!card) return;
    syncSmallClass();
    finishCardAnim(card);
    var wasFolded = card.classList.contains('folded');
    var oldMargin = card.style.marginBottom;
    if (wasFolded) {
      card.classList.remove('folded');
      card.style.marginBottom = '';
    }
    var cr = card.getBoundingClientRect();
    if (resetTop) {
      state.cardTopDoc = Math.round(cr.top + scrollY());
      state.baseMarginBottom = parseFloat(window.getComputedStyle(card).marginBottom) || 0;
    }
    state.expandedH = card.offsetHeight;
    card.classList.add('folded');
    state.foldedH = card.offsetHeight;
    if (!wasFolded) {
      card.classList.remove('folded');
    } else {
      card.style.marginBottom = oldMargin;
    }
    state.extraSpace = Math.max(0, state.expandedH - state.foldedH);
    state.foldAt = Math.max(48, Math.round(state.cardTopDoc + state.expandedH - stickyOffset(card) - state.foldedH));
  }
  function foldThreshold() {
    return state.foldAt || FOLD_AT;
  }
  function finishCardAnim(card) {
    var a = card && card._foldAnim;
    if (!a) return;
    clearTimeout(a.timer);
    card.removeEventListener('transitionend', a.cb);
    card.style.transition = '';
    card.style.overflow = '';
    card.style.height = '';
    card._foldAnim = null;
  }
  /* 折叠/展开时用高度过渡，避免吸顶卡片突然变矮导致正文跳动 */
  function setCardFolded(card, folded, animate) {
    if (!card) return;
    var cur = card.classList.contains('folded');
    if (cur === folded) return;
    if (!animate) {
      finishCardAnim(card);
      card.classList.toggle('folded', folded);
      return;
    }
    var oldH = card.offsetHeight;
    finishCardAnim(card);
    card.style.transition = 'none';
    card.style.overflow = 'hidden';
    card.style.height = oldH + 'px';
    card.classList.toggle('folded', folded);
    card.style.height = 'auto';
    var newH = card.offsetHeight;
    card.style.height = oldH + 'px';
    void card.offsetHeight;
    card.style.transition = 'height 140ms ease';
    card.style.height = newH + 'px';
    var done = function (e) {
      if (e && e.target !== card) return;
      if (e && e.propertyName && e.propertyName !== 'height') return;
      finishCardAnim(card);
    };
    card.addEventListener('transitionend', done);
    card._foldAnim = {
      cb: done,
      timer: setTimeout(function () { finishCardAnim(card); }, 210)
    };
  }
  function refreshControls(card) {
    if (!card) return;
    var mode = modeRead();
    var small = isSmall();
    var folded = !!(state.folded && small);
    var tog = card.querySelector('[data-clause-fold-toggle]');
    if (tog) {
      if (mode === '3' && small) {
        tog.textContent = state.pinned ? '取消固定' : '固定条文';
        tog.setAttribute('aria-pressed', state.pinned ? 'true' : 'false');
        tog.title = state.pinned
          ? '取消固定条文（鼠标移开后自动折叠）'
          : '固定条文（鼠标移开后保持展开）';
      } else {
        tog.textContent = folded ? '展开条文' : '收起条文';
        tog.removeAttribute('aria-pressed');
        tog.title = folded ? '展开完整条文标题' : '收起条文标题，给填写区让出空间';
      }
      tog.setAttribute('aria-expanded', folded ? 'false' : 'true');
    }
    var mb = card.querySelector('[data-clause-fold-mode]');
    if (mb) {
      mb.textContent = MODE_LABEL[mode];
      mb.title = '小窗条文显示方式：' + MODE_DESC[mode];
      mb.setAttribute('aria-label', mb.title);
    }
  }
  function apply() {
    syncSmallClass();
    var card = cardEl();
    if (!card) return;
    var small = isSmall();
    var mode = modeRead();
    if (!small) {
      state.folded = false;
      state.pinned = false;
      state.hovered = false;
    } else if (mode === '3') {
      if (state.pinned || state.hovered) state.folded = false;
    }
    setCardFolded(card, !!(small && state.folded), !state.skipAnim);
    state.skipAnim = false;
    /* 自动折叠（方案2/方案3未固定未悬停）：展开态按普通文档流滚动，仅折叠或显式展开时才吸顶；
       自动折叠时用 margin 保持原占位，正文不跳 */
    var explicitSticky = !!(state.pinned || state.hovered);
    var autoFold = small && state.folded && (
      (mode === '2' && state.manual === '') ||
      (mode === '3' && !explicitSticky)
    );
    var staticFlow = small && !state.folded && !explicitSticky && (
      (mode === '2' && state.manual === '') || mode === '3'
    );
    card.classList.toggle('fold-static', staticFlow);
    if (autoFold && state.extraSpace > 0) {
      card.style.marginBottom = Math.round(state.baseMarginBottom + state.extraSpace) + 'px';
    } else if (card.style.marginBottom) {
      card.style.marginBottom = '';
    }
    card.classList.toggle('pinned', !!(small && state.pinned));
    card.classList.toggle('fold-mode3', !!(small && mode === '3'));
    refreshControls(card);
  }
  function resetForCard(card) {
    var k = cardKey(card);
    if (k !== state.key) {
      state.key = k;
      state.manual = '';
      state.pinned = false;
      state.hovered = false;
      state.folded = defaultFolded();
      state.foldAt = 0;
      state.cardTopDoc = 0;
      state.expandedH = 0;
      state.foldedH = 0;
      state.baseMarginBottom = 0;
      state.extraSpace = 0;
      measureCardMetrics(card, true);
      card.classList.add('fold-static');
      state.skipAnim = true;
    }
  }
  function syncCard(resetIfNew) {
    var card = cardEl();
    if (!card) {
      finishCardAnim(cardEl());
      state.key = '';
      state.manual = '';
      state.pinned = false;
      state.hovered = false;
      state.folded = false;
      state.foldAt = 0;
      state.cardTopDoc = 0;
      state.expandedH = 0;
      state.foldedH = 0;
      state.baseMarginBottom = 0;
      state.extraSpace = 0;
      syncSmallClass();
      return;
    }
    if (resetIfNew !== false) resetForCard(card);
    apply();
  }
  function togglePin() {
    if (!isSmall() || modeRead() !== '3') return;
    if (!cardEl()) return;
    state.pinned = !state.pinned;
    if (state.pinned) state.folded = false;
    else state.folded = !state.hovered && scrollY() >= foldThreshold();
    state.skipAnim = true;
    apply();
  }
  function setHovered(v) {
    var card = cardEl();
    if (!card) return;
    state.hovered = !!v;
    if (isSmall() && modeRead() === '3' && !state.pinned) {
      if (state.hovered) state.folded = false;
      else state.folded = scrollY() >= foldThreshold();
      state.skipAnim = true;
    }
    apply();
  }
  function onScroll() {
    var card = cardEl();
    if (!card) return;
    syncSmallClass();
    var mode = modeRead();
    if (!isSmall()) {
      if (state.folded) { state.folded = false; apply(); }
      return;
    }
    /* 方案 3：未固定且未悬停时，滚到下方折叠，回到顶部附近自动展开；悬停/固定优先展开 */
    if (mode === '3') {
      if (!state.pinned && !state.hovered) {
        var y3 = scrollY(), at3 = foldThreshold();
        if (!state.folded && y3 >= at3) { state.folded = true; state.skipAnim = true; }
        else if (state.folded && y3 <= Math.max(0, at3 - 8)) { state.folded = false; state.skipAnim = true; }
      }
      apply();
      return;
    }
    /* 方案 2：打开条文时保持展开，向下滚动超过阈值后才自动折叠；手动展开/收起后不再自动改变 */
    if (mode === '2' && !state.manual) {
      var y = scrollY();
      var at = foldThreshold();
      var unfoldAt = Math.max(0, at - 8);
      if (!state.folded && y >= at) { state.folded = true; state.skipAnim = true; }
      else if (state.folded && y <= unfoldAt) { state.folded = false; state.skipAnim = true; }
    }
    apply();
  }
  function scheduleScroll() {
    if (scrollScheduled) return;
    scrollScheduled = true;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    raf(function () { scrollScheduled = false; onScroll(); });
  }
  function bind() {
    if (inited) return;
    inited = true;
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-clause-fold-toggle],[data-clause-fold-mode]') : null;
      if (t) {
        var card = t.closest ? t.closest('.clause-top') : null;
        if (!card) return;
        e.preventDefault();
        if (t.hasAttribute('data-clause-fold-toggle')) {
          if (modeRead() === '3' && isSmall()) { togglePin(); return; }
          if (state.folded) {
            var wasAuto = state.manual === '' && modeRead() === '2';
            state.manual = 'expanded';
            state.folded = false;
            if (wasAuto) state.skipAnim = true;
          }
          else { state.manual = 'collapsed'; state.folded = true; }
          apply();
          return;
        }
        /* 模式切换：1=固定展开，2=滚动折叠（默认），3=悬停展开 */
        var next = nextMode(modeRead());
        modeWrite(next);
        state.manual = '';
        state.pinned = false;
        if (!isSmall()) state.folded = false;
        else if (next === '3') state.folded = scrollY() >= foldThreshold();
        else if (next === '2') state.folded = scrollY() >= foldThreshold();
        else state.folded = false;
        state.skipAnim = true;
        apply();
        return;
      }
      /* 方案 3：点击条文标题固定 / 取消固定 */
      if (!isSmall() || modeRead() !== '3') return;
      var card2 = e.target && e.target.closest ? e.target.closest('.clause-top') : null;
      if (!card2) return;
      var title = e.target.closest('.clause-title,.clause-compact-title');
      if (!title) return;
      e.preventDefault();
      togglePin();
    });
    document.addEventListener('mouseover', function (e) {
      var card = e.target && e.target.closest ? e.target.closest('.clause-top') : null;
      if (!card || card !== cardEl()) return;
      setHovered(true);
    });
    document.addEventListener('mouseout', function (e) {
      var card = e.target && e.target.closest ? e.target.closest('.clause-top') : null;
      if (!card || card !== cardEl()) return;
      var to = e.relatedTarget;
      if (to && card.contains(to)) return;
      setHovered(false);
    });
    window.addEventListener('scroll', scheduleScroll, { passive: true });
    window.addEventListener('resize', function () {
      syncSmallClass();
      var card = cardEl();
      if (card && !state.folded) measureCardMetrics(card, false);
      if (modeRead() === '2' && state.manual === '') state.skipAnim = true;
      if (!isSmall()) {
        state.folded = false;
        state.pinned = false;
        state.hovered = false;
      } else if (modeRead() === '2' && !state.manual && scrollY() <= Math.max(0, foldThreshold() - 8)) {
        state.folded = false;
        state.skipAnim = true;
      }
      apply();
    }, { passive: true });
    window.addEventListener('hashchange', function () {
      state.key = '';
      state.manual = '';
      state.pinned = false;
      state.hovered = false;
      state.folded = false;
      state.foldAt = 0;
      state.cardTopDoc = 0;
      state.expandedH = 0;
      state.foldedH = 0;
      state.baseMarginBottom = 0;
      state.extraSpace = 0;
      scheduleScroll();
    }, true);
    var view = document.getElementById('view');
    if (view && window.MutationObserver) {
      try {
        new MutationObserver(function () {
          var card = cardEl();
          if (!card) {
            state.key = '';
            state.manual = '';
            state.pinned = false;
            state.hovered = false;
            state.foldAt = 0;
            state.cardTopDoc = 0;
            state.expandedH = 0;
            state.foldedH = 0;
            state.baseMarginBottom = 0;
            state.extraSpace = 0;
            return;
          }
          resetForCard(card);
          apply();
        }).observe(view, { childList: true });
      } catch (eObs) { }
    }
    syncSmallClass();
    syncCard(true);
  }

  window.GBClauseFold = {
    init: bind,
    refresh: function () { syncCard(false); onScroll(); },
    getMode: modeRead,
    setMode: function (v) {
      if (!MODE_LABEL[v]) v = '2';
      modeWrite(v);
      state.manual = '';
      state.pinned = false;
      if (!isSmall()) state.folded = false;
      else if (v === '3') state.folded = scrollY() >= foldThreshold();
      else if (v === '2') state.folded = scrollY() >= foldThreshold();
      else state.folded = false;
      state.skipAnim = true;
      apply();
    },
    isSmall: isSmall,
    getState: function () {
      return {
        key: state.key, manual: state.manual, folded: state.folded,
        pinned: state.pinned, hovered: state.hovered, mode: modeRead(), foldAt: state.foldAt
      };
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();