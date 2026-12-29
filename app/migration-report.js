/* 旧项目打开时的迁移说明：只在确实发生影响得分/字段含义的迁移时返回提示，
   普通字段归一化、空值收口、自动存档恢复不提示。 */
(function (root) {
  'use strict';
  function valText(v) { return v == null ? '' : String(v).trim(); }
  function hasVal(v) { return valText(v) !== ''; }

  /* 50378：在 sanitizeState + normScores 之前记录旧字段痕迹，之后对比得分数组变化。 */
  function snap50378(st, isControl) {
    var c = (st && st.c) || {};
    var snap = { controls: [], scores: {}, t715: false, t529: false };
    Object.keys(c).forEach(function (id) {
      var x = c[id];
      if (!x || typeof x !== 'object') return;
      if (typeof isControl === 'function' && isControl(id)) {
        if (Object.prototype.hasOwnProperty.call(x, 'ok') && x.v !== 'y' && x.v !== 'n') {
          snap.controls.push({ id: id, to: x.ok === false ? 'n' : '' });
        }
      }
      if (Array.isArray(x.s)) snap.scores[id] = x.s.slice();
      if (id === '7.2.15' && x.ev) {
        ['mc0_0', 'mc8_0', 'mc13_0'].forEach(function (k) {
          if (Object.prototype.hasOwnProperty.call(x.ev, k)) snap.t715 = true;
        });
      }
      if (id === '5.2.9' && x.ev) {
        Object.keys(x.ev).forEach(function (k) {
          if (/_4_1$/.test(k) && hasVal(x.ev[k])) snap.t529 = true;
        });
      }
    });
    return snap;
  }

  function diff50378(snap, after) {
    var lines = [];
    if (!snap || !after) return lines;
    if (snap.controls && snap.controls.length) {
      var pending = [], failed = [];
      snap.controls.forEach(function (it) {
        if (it.to === 'n') failed.push(it.id); else pending.push(it.id);
      });
      var parts = [];
      if (pending.length) parts.push('改为待确认：' + pending.join('、'));
      if (failed.length) parts.push('保留为不达标：' + failed.join('、'));
      lines.push('旧版控制项自动确认已迁移（' + parts.join('；') + '）');
    }
    if (snap.t715) lines.push('7.2.15 旧版结构类型勾选已迁移到新版字段');
    if (snap.t529) lines.push('5.2.9 旧版混合工况表格列号已对齐新版表格');
    var changed = [];
    Object.keys(snap.scores || {}).forEach(function (id) {
      if (id === '5.2.9' || id === '7.2.15') return;
      var a = snap.scores[id] || [];
      var b = (after.c && after.c[id] && after.c[id].s) || [];
      var n = Math.max(a.length, b.length), diff = false;
      for (var i = 0; i < n; i++) {
        if (valText(a[i]) !== valText(b[i])) { diff = true; break; }
      }
      if (diff) changed.push(id);
    });
    if (changed.length) {
      lines.push('旧版重复档位/越界分已按当前模板修正（' + changed.join('、') + '）');
    }
    return lines;
  }

  var api = { snap50378: snap50378, diff50378: diff50378 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBMigrationReport = api;
})(typeof window !== 'undefined' ? window : globalThis);