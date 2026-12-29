/* 当前报告 vs 上一份自动备份：纯展示差量（只读，不修改报告/备份） */
(function (root) {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function normPath(p) {
    return String(p == null ? '' : p).trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  }
  function samePath(a, b) {
    var x = normPath(a), y = normPath(b);
    return !!x && x === y;
  }
  function canon(v) {
    if (v === undefined) return 'null';
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    var ks = Object.keys(v).filter(function (k) { return v[k] !== undefined && v[k] !== null && v[k] !== ''; }).sort();
    return '{' + ks.map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }
  function multiDiff(oldList, newList) {
    var cnt = {}, order = [];
    (oldList || []).forEach(function (x) {
      var k = String(x == null ? '' : x).trim();
      if (!k) return;
      if (!cnt[k]) order.push(k);
      cnt[k] = (cnt[k] || 0) + 1;
    });
    var added = [], seen = {};
    (newList || []).forEach(function (x) {
      var k = String(x == null ? '' : x).trim();
      if (!k) return;
      if (cnt[k] > 0) { cnt[k]--; return; }
      if (!seen[k]) { seen[k] = 1; added.push(k); }
    });
    var removed = [];
    order.forEach(function (k) { for (var i = 0; i < cnt[k]; i++) removed.push(k); });
    return { added: added, removed: removed };
  }
  function numVal(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    return null;
  }
  function fmtVal(v) {
    if (v == null || v === '') return '—';
    var n = numVal(v);
    if (n != null) {
      var r = Math.round(n * 100) / 100;
      return String(r);
    }
    return String(v);
  }
  function fmtDelta(a, b) {
    var na = numVal(a), nb = numVal(b);
    if (na == null || nb == null) return '';
    var d = Math.round((nb - na) * 100) / 100;
    if (Math.abs(d) < 0.005) return '';
    return (d > 0 ? '+' : '') + String(d);
  }
  function scoreChanged(a, b) {
    var na = numVal(a), nb = numVal(b);
    if (na != null && nb != null) return Math.abs(na - nb) > 0.005;
    return String(a == null ? '' : a).trim() !== String(b == null ? '' : b).trim();
  }
  function diff(oldSnap, newSnap) {
    oldSnap = oldSnap || {}; newSnap = newSnap || {};
    var om = oldSnap.clauses || {}, nm = newSnap.clauses || {};
    var ids = [], seen = {};
    Object.keys(om).concat(Object.keys(nm)).forEach(function (id) {
      if (seen[id]) return;
      seen[id] = 1; ids.push(id);
    });
    ids.sort(function (a, b) {
      if (a === 'basic') return -1;
      if (b === 'basic') return 1;
      return String(a).localeCompare(String(b), undefined, { numeric: true });
    });
    var items = [];
    ids.forEach(function (id) {
      var a = om[id] || {}, b = nm[id] || {};
      var lines = [];
      if (scoreChanged(a.score, b.score)) {
        var d = fmtDelta(a.score, b.score);
        lines.push({ kind: '得分', cls: 'score', text: fmtVal(a.score) + ' → ' + fmtVal(b.score) + (d ? '（' + d + '）' : '') });
      }
      if ((a.status || '') !== (b.status || '')) {
        lines.push({ kind: '状态', cls: 'status', text: (a.status || '—') + ' → ' + (b.status || '—') });
      }
      if ((a.content || '') !== (b.content || '')) {
        lines.push({ kind: '修改', cls: 'edit', text: (b.type === 'basic' ? '基本规定评价要点已修改' : '条文评价要点 / 填写内容已修改') });
      }
      var md = multiDiff(a.materials || [], b.materials || []);
      if (md.added.length || md.removed.length) {
        var mtxt = [];
        if (md.added.length) mtxt.push('新增：' + md.added.join('；'));
        if (md.removed.length) mtxt.push('删除：' + md.removed.join('；'));
        lines.push({ kind: '材料', cls: 'mat', text: mtxt.join('；') });
      }
      var cd = multiDiff(a.checked || [], b.checked || []);
      if (cd.added.length || cd.removed.length) {
        var ctxt = [];
        if (cd.added.length) ctxt.push('新增勾选：' + cd.added.join('；'));
        if (cd.removed.length) ctxt.push('取消勾选：' + cd.removed.join('；'));
        lines.push({ kind: '勾选', cls: 'check', text: ctxt.join('；') });
      }
      if (lines.length) items.push({ id: id, title: b.title || a.title || id, lines: lines });
    });
    var totalChanged = scoreChanged(oldSnap.total, newSnap.total);
    var gradeChanged = String(oldSnap.grade == null ? '' : oldSnap.grade) !== String(newSnap.grade == null ? '' : newSnap.grade);
    return {
      total: { old: oldSnap.total, now: newSnap.total, changed: totalChanged, delta: fmtDelta(oldSnap.total, newSnap.total) },
      grade: { old: oldSnap.grade || '—', now: newSnap.grade || '—', changed: gradeChanged },
      items: items,
      hasChanges: !!(totalChanged || gradeChanged || items.length)
    };
  }
  var bound = false;
  function els() {
    return {
      root: document.getElementById('bakDiff'),
      body: document.getElementById('bakDiffBody'),
      sum: document.getElementById('bakDiffSum')
    };
  }
  function close() {
    var e = els();
    if (e.root) e.root.hidden = true;
  }
  function isOpen() {
    var e = els();
    return !!(e.root && !e.root.hidden);
  }
  function bind() {
    if (bound) return;
    bound = true;
    var e = els();
    if (!e.root) return;
    ['bakDiffX', 'bakDiffOk'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', close);
    });
    e.root.addEventListener('click', function (ev) { if (ev.target === e.root) close(); });
    e.root.addEventListener('mousedown', function (ev) { if (ev.target === e.root) close(); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && isOpen()) { ev.preventDefault(); ev.stopPropagation(); close(); }
    }, true);
  }
  function kpiHtml(d) {
    var t = d.total, g = d.grade;
    var tMain = t.changed ? (fmtVal(t.old) + ' → ' + fmtVal(t.now)) : (fmtVal(t.now) + '（无变化）');
    var tDelta = t.changed && t.delta ? ' <em class="' + (String(t.delta).charAt(0) === '-' ? 'down' : 'up') + '">' + esc(t.delta) + '</em>' : '';
    var gMain = g.changed ? (esc(g.old) + ' → ' + esc(g.now)) : esc(g.now);
    return '<div class="bd-kpis">' +
      '<div class="bd-kpi"><span>总分</span><b>' + esc(tMain) + tDelta + '</b></div>' +
      '<div class="bd-kpi"><span>核算星级</span><b>' + gMain + '</b></div>' +
      '</div>';
  }
  function open(d, meta) {
    bind();
    var e = els();
    if (!e.root || !e.body) return;
    meta = meta || {};
    var head = '<div class="bd-meta">上一份备份：' + esc(meta.oldName || '报告.gbr') +
      (meta.oldTime ? '（' + esc(meta.oldTime) + '）' : '') + '<br>当前报告：' + esc(meta.curName || '未命名') + '</div>';
    var html = head + kpiHtml(d || { total: {}, grade: {}, items: [] });
    if (!d || !d.hasChanges) {
      html += '<div class="bd-none">与上一份备份相比，没有检测到条文、得分或材料变化。</div>';
    } else {
      html += '<div class="bd-count">共 ' + (d.items || []).length + ' 条条文有变化</div>';
      html += (d.items || []).map(function (it) {
        return '<div class="bd-item"><div class="bd-item-hd"><b>' + esc(it.id === 'basic' ? '基本规定' : it.id) + '</b>' +
          '<span title="' + esc(it.title || '') + '">' + esc(it.title || '') + '</span></div>' +
          it.lines.map(function (ln) {
            return '<div class="bd-line"><i class="bd-tag ' + esc(ln.cls || '') + '">' + esc(ln.kind) + '</i><span>' + esc(ln.text) + '</span></div>';
          }).join('') + '</div>';
      }).join('');
      if (!(d.items || []).length) html += '<div class="bd-none">总分或核算星级有变化，条文逐项得分与材料未见变化（可能受门槛/舍入影响）。</div>';
    }
    e.body.innerHTML = html;
    if (e.sum) e.sum.textContent = d && d.hasChanges ? '只读对比 · 有变化' : '只读对比 · 无变化';
    e.root.hidden = false;
  }
  root.GBBackupDiff = {
    esc: esc, samePath: samePath, canon: canon, diff: diff, open: open, close: close, isOpen: isOpen
  };
})(typeof window !== 'undefined' ? window : globalThis);