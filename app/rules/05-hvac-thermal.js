/* GB/T 50378 本地识别规则模块：5.1.6 室内暖通空调设计参数。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["05-hvac-thermal"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var sndPut = scope.sndPut;
    var luxEnsure = scope.luxEnsure;
  function hvIs(id) { return id === '5.1.6'; }

  function hvCell(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '').replace(/[（(].*?[)）]/g, '');
  }

  /* 列名 → 5.1.6 表的列号（0 房间、1 人员密度、2-5 温度、6-9 湿度、10-11 新风） */
  function hvMap(label) {
    var s = hvCell(label);
    if (!s) return -2;                                  /* 合并单元格留下的空格：继承左邻 */
    if (/房间|场所|部位|区域/.test(s)) return 0;
    if (/人员密度|人数|人员数量/.test(s)) return 1;
    var kind = /温度/.test(s) ? 'T' : (/湿度/.test(s) ? 'H' : (/新风/.test(s) ? 'F' : ''));
    if (!kind) return -1;
    if (kind === 'F') return /标准/.test(s) ? 11 : 10;
    var winter = /冬季|采暖|冬天/.test(s);
    var std = /标准|规范|限值|要求/.test(s);
    if (kind === 'T') return winter ? (std ? 5 : 4) : (std ? 3 : 2);
    return winter ? (std ? 9 : 8) : (std ? 7 : 6);      /* 湿度 */
  }

  /* 表头分几行写（房间/温度…一行，夏季空调/冬季采暖一行，设计值/标准值一行）时，
     按大类顺序还原 12 列的排布：温度 4、湿度 4、新风 2；只给设计值就压成 2/2/1 */
  function hvStructMap(headText) {
    var s = headText.replace(/\s/g, ''), pos = [];
    var t = s.indexOf('温度'), h = s.search(/相对湿度|湿度/), f = s.search(/新风/);
    if (t >= 0) pos.push({ k: 'T', i: t });
    if (h >= 0) pos.push({ k: 'H', i: h });
    if (f >= 0) pos.push({ k: 'F', i: f });
    if (pos.length < 2) return null;
    pos.sort(function (a, b) { return a.i - b.i; });
    var hasDens = /人员密度|人数/.test(s);
    var BLK = { T: [2, 3, 4, 5], H: [6, 7, 8, 9], F: [10, 11] };
    var SLIM = { T: [2, 4], H: [6, 8], F: [10] };
    var full = [0].concat(hasDens ? [1] : []);
    var slim = full.slice();
    pos.forEach(function (g) {
      full = full.concat(BLK[g.k]);
      slim = slim.concat(SLIM[g.k]);
    });
    return { full: full, slim: slim };
  }

  function hvRooms(txt) {
    var out = [], seen = {};
    var cut = String(txt).indexOf('【暖通参数表】');
    var body = cut >= 0 ? String(txt).slice(cut + 8) : String(txt);
    var lines = body.split(/\r?\n/), maps = null;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      if (!raw || raw.indexOf('\t') < 0) continue;
      var cells = raw.split('\t').map(function (c) { return String(c).trim(); });
      if (!maps) {
        if (!/房间|场所/.test(raw) || !/温度|湿度|新风/.test(raw)) continue;
        /* ① 一行里把列名写全了（DWG 抽取的表就是这种）：直接按列名对位 */
        var m = [], prev = -2;
        cells.forEach(function (c) {
          var t = hvMap(c);
          if (t === -2) t = prev >= 0 ? prev : -2;      /* 合并单元格：沿用左邻列名 */
          if (t >= 0) prev = t;
          m.push(t);
        });
        if (m.filter(function (x) { return x >= 2; }).length >= 4) { maps = { full: m, slim: m }; continue; }
        /* ② 表头分多行：把后面几行表头小字一起看，按大类顺序还原列排布 */
        var headText = raw;
        for (var j = i + 1; j < lines.length && j <= i + 2; j++) {
          var t2 = lines[j];
          if (!t2 || /\d/.test(t2)) break;
          if (!/设计值|标准值|夏季|冬季|采暖/.test(t2)) break;
          headText += t2;
        }
        var sm = hvStructMap(headText);
        if (!sm) continue;
        maps = sm;
        continue;
      }
      var map = cells.length >= maps.full.length ? maps.full : (cells.length >= maps.slim.length ? maps.slim : null);
      if (!map) continue;
      var rec = { name: '', v: {} }, n = 0, f = 0;
      for (var k = 0; k < cells.length && k < map.length; k++) {
        var t = map[k], s = cells[k];
        if (!s || t < 0) continue;
        if (t === 0) { if (!rec.name) rec.name = s.replace(/\s+/g, ''); }
        else if (rec.v[t] == null) { rec.v[t] = s; if (t >= 2) { f++; if (/\d/.test(s)) n++; } }
      }
      if (!rec.name || /^[\d.]+$/.test(rec.name) || rec.name.length > 20) continue;
      if (/^(设计值|标准值|夏季空调|冬季采暖|房间类型|房间名称|序号)$/.test(rec.name)) continue;
      /* 全空（"--"）的房间也要，只要行里有 1 个数值且至少 5 格有内容 */
      if (!(n >= 3 || (n >= 1 && f >= 5))) continue;
      if (seen[rec.name]) continue;
      seen[rec.name] = 1;
      out.push(rec);
    }

    /* ② 有些 DWG 抽出来不是 Tab，而是「双空格分列」，表格还夹在说明文字中间。
       行型：房名  夏季温度  夏季湿度  人员密度  新风量  ≤风速  ≤噪声  设备噪声  振级
       只取 5.1.6 要的四列（温度、湿度、人员密度、新风量），风速/噪声不进表。 */
    if (!out.length) {
      var spaceHead = false, spaceN = 0;
      for (var q = 0; q < lines.length; q++) {
        var ln = lines[q];
        if (!ln) continue;
        if (!spaceHead) {
          if (/房间/.test(ln) && /人员密度/.test(ln) && /新风/.test(ln) && /温度|湿度/.test(ln)) spaceHead = true;
          continue;
        }
        if (spaceN >= 60) break;
        var mm = ln.match(/(?:^|\s{2,})([\u4e00-\u9fa5A-Za-z·（）()]{2,12})\s{2,}(2[0-9])\s{2,}(60)\s{2,}(\d+(?:\.\d+)?)\s{2,}(\d{1,3})\s{2,}(≤|<)\s*\d+(?:\.\d+)?\s{2,}(≤|<)\s*\d{1,3}\s{2,}(\d{1,3})\s{2,}(\d{1,3})/);
        if (!mm) continue;
        var nm = mm[1].replace(/\s+/g, '');
        if (seen[nm] || /^(房间名称|房间类型|设计值|标准值|序号)$/.test(nm)) continue;
        seen[nm] = 1; spaceN++;
        out.push({ name: nm, v: { 1: mm[4], 2: mm[2], 6: mm[3], 10: mm[5] } });
      }
    }
    return out;
  }

  /* 5.1.6 的数据行（跳过表头与子表头） */
  function hvRows() {
    var c = BY['5.1.6'], st = cs('5.1.6');
    if (!c || !c.ev || !c.ev[3] || !st) return [];
    return tbSeq(c.ev[3], 3, st, '5.1.6').filter(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 12) return false;
      if (e.cells[0] && e.cells[0].hid) return false;
      return !e.cells.some(function (x) { return x && x.rs > 1; });
    });
  }

  /* 5.1.6 标准值：按 GB 50736-2012 表3.0.2 常用设计值（夏 26℃ / 冬 20℃、夏湿 60% / 冬湿 30%）
     和表3.0.6-4 按人员密度取新风量；房间类型按名称归类，归类不了的留“/”，不硬编。 */
  function hvStd(name, density) {
    var s = String(name || ''), pf = parseFloat(density);
    function pick(a, b, c) {
      if (!isFinite(pf)) return null;
      if (pf <= 0.4) return a;
      if (pf <= 1.0) return b;
      return c;
    }
    var st = { 3: 26, 5: 20, 7: 60, 9: 30, 11: null };
    if (/大堂|门厅|四季厅|过厅/.test(s)) { st[5] = 18; st[11] = 10; }
    else if (/体育馆|体育场/.test(s)) { st[3] = 28; st[11] = pick(19, 16, 15); }   /* 体育馆常用 28℃（GB 50736 Ⅱ级） */
    else if (/办公室/.test(s)) st[11] = 30;
    else if (/会议室|小剧场|礼堂|报告厅|多功能厅|影剧院|音乐厅|大会厅/.test(s)) st[11] = pick(14, 12, 11);
    else if (/教室/.test(s)) st[11] = pick(28, 24, 22);
    else if (/图书馆/.test(s)) st[11] = pick(20, 17, 16);
    else if (/食堂|餐厅|宴会厅|咖啡厅|酒吧/.test(s)) st[11] = pick(30, 25, 23);
    else if (/健身房/.test(s)) st[11] = pick(40, 38, 37);
    else if (/商场|超市|商铺/.test(s)) st[11] = pick(19, 16, 15);
    else if (/幼儿园/.test(s)) st[11] = pick(30, 25, 23);
    return st;
  }

  function hvFill(rooms, keep) {
    var out = { n: 0, done: [], noStd: [] }, st = cs('5.1.6');
    if (!st) return out;
    st.ev = st.ev || {};
    var rows = hvRows();
    if (!rows.length) return out;
    function rowId(r) { return r.base != null ? r.base : r.id; }
    function rowName(r) { var v = st.ev['t3_' + rowId(r) + '_0_1']; return v == null ? '' : String(v).trim(); }
    var byName = {};
    rows.forEach(function (r) { var n = rowName(r); if (n) byName[n] = r; });
    var fresh = rooms.filter(function (x) { return !byName[x.name]; });
    var emptyN = rows.filter(function (r) { return rowName(r) === ''; }).length;
    if (!keep && fresh.length > emptyN) { luxEnsure('5.1.6', 3, rows, rows.length + (fresh.length - emptyN)); rows = hvRows(); }
    rooms.forEach(function (r) {
      var row = byName[r.name] || null;
      if (!row) { for (var k = 0; k < rows.length; k++) { if (rowName(rows[k]) === '') { row = rows[k]; break; } } }
      if (!row) return;
      var cnt = { n: 0 }, id2 = row.base != null ? row.base : row.id;
      sndPut(st, 't3_', id2, 0, r.name, cnt);
      Object.keys(r.v).forEach(function (col) {
        var v = r.v[col];
        if (v == null || /^--/.test(String(v))) return;   /* "--" 表示图纸没给值，不写入 */
        sndPut(st, 't3_', id2, +col, v, cnt);
      });
      /* 设计值空缺的列补“/”；标准值只在设计值存在时才填，设计值为“/”时标准值同样为“/” */
      [2, 4, 6, 8, 10].forEach(function (col) {
        var k = 't3_' + id2 + '_' + col + '_1';
        if (st.ev[k] == null || String(st.ev[k]).trim() === '') sndPut(st, 't3_', id2, col, '/', cnt);
      });
      var kD = 't3_' + id2 + '_1_1';
      if (st.ev[kD] == null || String(st.ev[kD]).trim() === '') sndPut(st, 't3_', id2, 1, '/', cnt);
      var std = hvStd(r.name, r.v[1]);
      [[3, 2], [5, 4], [7, 6], [9, 8], [11, 10]].forEach(function (p) {
        var dk = 't3_' + id2 + '_' + p[1] + '_1';
        var dv = st.ev[dk] == null ? '' : String(st.ev[dk]).trim();
        var sk = 't3_' + id2 + '_' + p[0] + '_1';
        if (dv === '' || dv === '/') {
          /* 设计值空缺时标准值也必须为“/”，旧版自动填出的标准值一并纠正；
             只填空格模式下已有标准值保留，不覆盖 */
          if (keep) sndPut(st, 't3_', id2, p[0], '/', cnt);
          else if (String(st.ev[sk] == null ? '' : st.ev[sk]).trim() !== '/') { st.ev[sk] = '/'; cnt.n++; }
          return;
        }
        sndPut(st, 't3_', id2, p[0], (std[p[0]] == null ? '/' : std[p[0]]), cnt);
      });
      byName[r.name] = row;
      if (r.v[2] == null && r.v[4] == null && cnt.n) out.noStd.push(r.name);
      if (cnt.n) out.done.push(r.name + (r.v[2] ? ' 夏季 ' + r.v[2] + '℃' : '') + (r.v[4] ? ' 冬季 ' + r.v[4] + '℃' : ''));
      out.n += cnt.n;
    });
    return out;
  }

  function rules516(txt, keep) {
    var rooms = hvRooms(txt), miss = [];
    var a = hvFill(rooms, keep);
    if (!rooms.length) miss.push('室内空调设计参数表（没读到带「房间名称 / 温度 / 相对湿度 / 新风量」列名的表）');
    else if (!a.n) miss.push('表格已填满或已有内容（只填空格，不覆盖）');
    return { done: a.done, miss: miss, hit: a.n, n: a.n, rooms: rooms, noStd: a.noStd };
  }
    scope.hvIs = hvIs;
    scope.hvCell = hvCell;
    scope.hvMap = hvMap;
    scope.hvStructMap = hvStructMap;
    scope.hvRooms = hvRooms;
    scope.hvRows = hvRows;
    scope.hvStd = hvStd;
    scope.hvFill = hvFill;
    scope.rules516 = rules516;
  };
})();
