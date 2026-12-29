/* GB/T 50378 本地识别规则模块：导入状态与 7.2.10 用水器具评分辅助（列占用/去重/哈希）。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["07-import-state"] = function (scope) {
    var cs = scope.cs;
  function textHash(t) {
    var h = 5381, x = String(t || '');
    for (var i = 0; i < x.length; i++) h = ((h << 5) + h + x.charCodeAt(i)) | 0;
    return h + '_' + x.length;
  }
  function colHasData(id, col) {
    var st = cs(id), ev = (st && st.ev) || {};
    var ks = Object.keys(ev);
    for (var i = 0; i < ks.length; i++) {
      var m = ks[i].match(/^t\d+_\d+_(\d+)_\d+(_|$)/);
      if (m && +m[1] === col && ev[ks[i]] != null && String(ev[ks[i]]).trim() !== '') return true;
    }
    return false;
  }
  /* 返回已经导入过这份内容的列号（5/6/7），没有则 0 */
  function dupCol(id, hash) {
    var st = cs(id), imp = (st && st.impc) || {};
    for (var col = 5; col <= 7; col++) {
      var r = imp[col];
      if (r && r.h === hash && colHasData(id, col)) return col;
    }
    return 0;
  }
  function markImpCol(ids, col, name, hash) {
    ids.forEach(function (cid) {
      var st = cs(cid);
      if (!st) return;
      st.impc = st.impc || {};
      st.impc[col] = { n: name, h: hash };
    });
  }

  /* 类型Ⅰ/Ⅱ/Ⅲ 三列表：找一个还没填过的列，多份文件依次往后排，不覆盖前面那份 */
  function nextImpCol(id) {
    var st = cs(id);
    if (!st) return 5;
    var ev = st.ev || {};
    for (var i = 0; i < 3; i++) {
      var c = 5 + i, used = false;
      var keys = Object.keys(ev);
      for (var k = 0; k < keys.length; k++) {
        var mm = keys[k].match(/^t\d+_\d+_(\d+)_\d+(_|$)/);
        if (mm && +mm[1] === c && ev[keys[k]] != null && String(ev[keys[k]]).trim() !== '') { used = true; break; }
      }
      if (!used) return c;
    }
    return 0;      /* 三列都满了 */
  }

  /* ============ 7.2.10 卫生器具用水效率：卫生器具统计表 + 水效等级 ============ */
  function m7210Grade(v) {
    var t = String(v == null ? '' : v).replace(/\s+/g, '')
      .replace(/一/g, '1').replace(/二/g, '2').replace(/三/g, '3')
      .replace(/１/g, '1').replace(/２/g, '2').replace(/３/g, '3');
    var m = t.match(/(?:水效等级|用水效率等级|水效级别|用水效率级别)?[：:为达到不低于≥≤>]*([123])级/);
    if (!m) m = t.match(/^([123])(?:级)?$/);
    return m ? +m[1] : null;
  }
  function m7210Num(v) {
    var s = String(v == null ? '' : v).replace(/[,，\s]/g, '').replace(/[（(）)]/g, '');
    if (!s || /级|水效|效率|等级/.test(s)) return null;
    s = s.replace(/(?:套|个|只|组|件|具|台|处)$/, '');
    var m = s.match(/^(\d+(?:\.\d+)?)/);
    if (!m) return null;
    var x = parseFloat(m[1]);
    return isFinite(x) && x > 0 ? x : null;
  }
  function m7210Fmt(n) {
    if (n == null) return '';
    var x = Math.round(n * 100) / 100;
    return String(x);
  }
  /* 模板第 5 块选项顺序：0 龙头 / 1 大便器 / 2 小便器 / 3 淋浴器 / 4 其他 */
  function m7210Type(name) {
    var s = String(name || '');
    if (/水嘴|水龙头|龙头/.test(s)) return 0;
    if (/小便器|小便斗/.test(s)) return 2;
    if (/坐便器|蹲便器|大便器/.test(s)) return 1;
    if (/淋浴花洒|淋浴器|花洒/.test(s)) return 3;
    return 4;
  }
  /* 评分：全部达到 2 级 8 分；50% 以上数量达到 1 级且其他达到 2 级 12 分；全部 1 级 15 分。
     存在 3 级或节水数量少于总数量时按未全部达到 2 级判 0；数据不齐不猜。 */
  function m7210Score(rows) {
    var total = 0, g1 = 0, bad = 0, lack = 0;
    (rows || []).forEach(function (r) {
      if (!r || !r.name) return;
      var tq = r.total != null ? r.total : r.sav;
      if (tq == null || !(tq > 0)) { lack++; return; }
      total += tq;
      var g = r.grade;
      if (g !== 1 && g !== 2) {
        if (g === 3) { bad += tq; return; }
        lack++; return;
      }
      var cnt = r.sav != null ? r.sav : tq;
      if (!(cnt > 0)) { lack++; return; }
      if (cnt > tq) cnt = tq;
      if (g === 1) g1 += cnt;
      if (r.sav != null && cnt < tq - 1e-6) bad += (tq - cnt);
    });
    if (!total || lack) return { score: null, reason: '部分器具缺少数量或水效等级，未自动判分' };
    if (bad > 0) return { score: 0, reason: '存在未达到 2 级水效的器具（或节水器具数量少于用水器具数量），不满足得分条件' };
    if (g1 >= total - 1e-6) return { score: 15, reason: '全部卫生器具水效等级达到 1 级，得 15 分' };
    if (g1 >= total * 0.5 - 1e-6) return { score: 12, reason: '50% 以上数量达到 1 级且其他达到 2 级，得 12 分' };
    return { score: 8, reason: '全部卫生器具水效等级达到 2 级，得 8 分' };
  }
    scope.textHash = textHash;
    scope.colHasData = colHasData;
    scope.dupCol = dupCol;
    scope.markImpCol = markImpCol;
    scope.nextImpCol = nextImpCol;
    scope.m7210Grade = m7210Grade;
    scope.m7210Num = m7210Num;
    scope.m7210Fmt = m7210Fmt;
    scope.m7210Type = m7210Type;
    scope.m7210Score = m7210Score;
  };
})();
