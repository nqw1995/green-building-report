/* 计分、判定、追溯与汇总（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppScoring = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  function rowMax(row) {
    if (!row || row.length < 2) return 0;
    var cell = row[row.length - 2];
    var v = String(cell && cell.v != null ? cell.v : '').replace(/[^\d.]/g, '');
    return v ? parseFloat(v) : 0;
  }
  function clauseCap(c) { return (c.st && c.st.t) ? c.st.t : (c.full || 0); }

  /* 5.2.8 评价类别手动选择：btPick 用短字符串标记，''/未存=未手动选（沿用旧兼容口径），
     'r'=仅住宅建筑、'p'=仅公共建筑、'rp'=两类都选（可单独选一项，也可两项都选）。 */
  function bt528Pick(v) {
    if (Array.isArray(v)) v = v.join('');
    var s = String(v == null ? '' : v);
    var r = s.indexOf('r') >= 0, p = s.indexOf('p') >= 0;
    return (r && p) ? 'rp' : (r ? 'r' : (p ? 'p' : ''));
  }
  function bt528On(pick, bt, projectType) {
    var p = bt528Pick(pick);
    if (p) return p.indexOf(bt) >= 0;
    var t = String(projectType || '');
    if (!t) return false;
    if (bt === 'r') return t.indexOf('住宅') >= 0;
    if (bt === 'p') return /公共|公建/.test(t);
    return false;
  }

  /* ---- 「款」的分组：模板里同一款的高标准档（如 5.2.7 撞击声 4 分档）用末列 hid 合并，
     这些行属于上一款，不单独存分、也不能和上一款相加 ---- */
  function rowHid(row) {
    var lc = row && row[row.length - 1];
    return !!(lc && lc.hid);
  }
  /* 每行所属款的款首行号；表头延续格返回 -1（没有可填位置） */
  function tblGroupHeads(rows) {
    var head = [], cur = -1;
    (rows || []).forEach(function (row, ri) {
      if (rowHid(row)) head[ri] = cur;
      else { cur = ri; head[ri] = ri; }
    });
    return head;
  }
  /* 某行所在款的最高档分值（该款各行「评价分值」的最大值） */
  function grpMaxAt(rows, head, ri) {
    var h = head[ri];
    if (h == null || h < 0) return 0;
    var m = rowMax(rows[h]);
    for (var k = h + 1; k < rows.length && head[k] === h; k++) m = Math.max(m, rowMax(rows[k]));
    return m;
  }
  /* 载入时按当前模板修正历史数据：
     ① 旧版本把「同一款的第二档」当成独立一行存了分（如 5.2.7 住宅撞击声 4 分档），
        现在这些行不参与计分，残留值要清掉（款首为空时先挪回去，保留用户当时的意图）；
     ② 模板分值被修正过（如 5.2.7 公建「楼板上下房间之间」4→2），遗留的越界值按该款满分收口。
     否则合计与「本条得分」会把同一款算两遍，住宅/公建取平均也跟着错。 */
  function normScores(st) {
    if (!st || !st.c) return;
    Object.keys(st.c).forEach(function (id) {
      var c = __app.BY[id];
      if (!c || !c.st) return;
      if (id === '7.2.15') {
        if (st.c[id] && st.c[id].ev) __app.t715Migrate(st.c[id].ev);
        /* 勾选了混合结构但混合表三格都空（旧项目/导入数据）：按混凝土/钢结构表得分自动补填并取平均 */
        var s715 = st.c[id];
        if (s715 && __app.t715On(s715.ev, 2) && typeof __app.t715SyncMix === 'function') {
          var ps715 = typeof __app.t715PartSums === 'function' ? __app.t715PartSums(c, s715) : null;
          var a715 = s715.s || [];
          if (ps715 && a715[ps715.off] == null && a715[ps715.off + 1] == null && a715[ps715.off + 2] == null) {
            __app.t715SyncMix(c, s715);
          }
        }
        return;
      }
      if (SPECIAL[id] && SPECIAL[id].mode === 'max') {
        /* 仅兼容旧的 max 口径；5.2.9 已改为 avg12，不再走这里 */
        var sm = st.c[id];
        if (!sm) return;
        if (!sm.s) sm.s = [];
        var best = -1, bestI = -1;
        sm.s.forEach(function (v, i) {
          if (v === '' || v == null) return;
          var n = __app.num(v);
          if (!(n > 0)) { sm.s[i] = ''; return; }
          if (n > best) { best = n; bestI = i; }
        });
        sm.s.forEach(function (v, i) { if (i !== bestI) sm.s[i] = ''; });
        return;
      }
      if (SPECIAL[id] && SPECIAL[id].mode === 'avg12') {
        /* 旧文件的 5.2.9 表格列号是 1~4，渲染按 0~3 取；仅当检测到旧版独有的第 4 列时才左移，
           避免把新版 0~3 列中仅留空第 0 列的行误判成旧文件而反复左移覆盖 */
        var sm = st.c[id];
        if (!sm || !sm.ev) return;
        [3, 5].forEach(function (bi) {
          var b = __app.BY[id] && __app.BY[id].ev && __app.BY[id].ev[bi];
          if (!b || !b.r) return;
          var hasCol4 = false, hasCol0 = false;
          for (var ri0 = 0; ri0 < b.r.length; ri0++) {
            var v0 = sm.ev['t' + bi + '_' + ri0 + '_0_1'];
            var v4 = sm.ev['t' + bi + '_' + ri0 + '_4_1'];
            if (v0 != null && v0 !== '') hasCol0 = true;
            if (v4 != null && v4 !== '') hasCol4 = true;
          }
          if (!hasCol4) return;
          for (var ri = 0; ri < b.r.length; ri++) {
            var k0 = 't' + bi + '_' + ri + '_0_1';
            var k4 = 't' + bi + '_' + ri + '_4_1';
            if (hasCol0 && (sm.ev[k4] == null || sm.ev[k4] === '')) continue;
            var olds = [1, 2, 3, 4].map(function (col) { return 't' + bi + '_' + ri + '_' + col + '_1'; });
            var hasOld = olds.some(function (k) { return sm.ev[k] != null && sm.ev[k] !== ''; });
            if (!hasOld) continue;
            if (sm.ev[k0] == null || sm.ev[k0] === '') {
              olds.forEach(function (k, j) {
                var nk = 't' + bi + '_' + ri + '_' + j + '_1';
                if (sm.ev[k] != null && (sm.ev[nk] == null || sm.ev[nk] === '')) sm.ev[nk] = sm.ev[k];
                delete sm.ev[k];
              });
            }
          }
        });
        return;
      }
      if (SPECIAL[id] || RANGE_ROWS[id]) return;    /* 特殊口径 / 线性内插的条文不动 */
      var s = st.c[id];
      if (!s) return;
      if (!s.s) s.s = [];
      var base = 0;
      __app.stTables(c).forEach(function (tb) {
        var rows = tb.r || [], head = tblGroupHeads(rows);
        rows.forEach(function (row, ri) {
          var i = base + ri, v = __app.num(s.s[i]), hm = head[ri];
          if (hm == null || hm < 0) { if (v) s.s[i] = ''; return; }
          var gmax = grpMaxAt(rows, head, ri);
          if (hm !== ri) {                            /* 高标准档行：由款首统一计分 */
            var hv = __app.num(s.s[base + hm]);
            if (v && !hv && (!gmax || v <= gmax)) s.s[base + hm] = v;
            /* 只清掉确实存在的值；原来没有这一格就不要写 ''，否则会制造稀疏数组 */
            if (s.s[i] !== '' && s.s[i] != null) s.s[i] = '';
            return;
          }
          if (v && gmax && v > gmax) s.s[i] = gmax;   /* 分值修正后越界 → 按该款满分 */
        });
        base += rows.length;
      });
    });
    /* 历史文件兜底：旧手选值已经不在合法档位里（换了建筑类型 / 分值被修正过）→ 清掉，
       否则章节表会一直显示一个选不出来的分，还挂着「手选 X 分」的提示。
       临时切换全局 S 到参数 st，避免跨建筑类型打开或多标签恢复时误读旧文档的建筑类型 */
    var prevS = __app.S;
    __app.S = st;
    try {
      Object.keys(st.c || {}).forEach(function (id) {
        var cc = __app.BY[id], ss = st.c[id];
        if (!cc || !ss || cc.type === 'control') return;
        if (ss.q != null && ss.q !== '' && qLegal(cc, ss.q) == null) { ss.q = ''; ss.ql = ''; }
      });
    } finally {
      __app.S = prevS;
    }
  }

  /* 特殊计分口径（3.2.3 说明第 3、4 条）：
     mode:'min' — 同一指标涉及多个设备/部位，须全部满足，按"就低不就高"取最低档。
     7.2.5 冷热源机组能效：表格里没有"评价分值"列（分值写在"提高 8%"这类条件里），
     每款只有 5 分 / 10 分两档，且要所有涉及的机组都满足 —— 不能相加，也不能取平均。 */
  var SPECIAL = {
    '7.2.5': { mode: 'min', vals: [0, 5, 10] },
    /* 7.2.4 围护结构热工性能 / 供暖空调负荷两款都可以填；多栋楼分别按不同款评价时，各款内部先按全部楼栋取最低，两款都有分时再取较低分（就低不就高）。一般一栋楼只填对应的一款 */
    '7.2.4': { mode: 'min12', vals: [0, 5, 6, 7, 8, 9, 10] },
    /* 5.2.9 室内热湿环境：第 1、2、3 款都可以填，已填的款取平均后四舍五入 */
    '5.2.9': { mode: 'avg12' },
    /* 9.2.5 结构体系与建筑构件：钢结构、木结构、混凝土结构两款评价可同时填写，
       只填一款按该款计分，两款都填取平均值（四舍五入） */
    '9.2.5': { mode: 'avgRows' },
    /* 7.2.15 混凝土结构 / 钢结构两张表：各自评满 10 分，混合结构取平均值 */
    '7.2.15': { mode: 'avgTables' },
    /* 5.2.8 宿舍按公建立项、本条按住宅评价：住宅 12 分与公建 4+4+4 两条路径都保留；
       只填一张按该表计分，两张都填取平均值（不再取最大值） */
    '5.2.8': { mode: 'btAvg' },
    /* 9.2.7 降低建筑全寿命期碳排放强度：降低 10% 得 10 分，每再降低 1% 再得 1 分，最高 30 分
       → 下拉可选 0（未达 10%）或 10~30 的每个整数，不能填其他数字 */
    '9.2.7': { mode: 'range', vals: [0,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30] },
    /* 9.2.3 用电负荷调节比例：达到 5% 得 5 分，每再增加 1% 再得 1 分，最高 20 分
       → 下拉可选 0（未达 5%）或 5~20 的每个整数，不能填 1~4 */
    '9.2.3': { mode: 'range', vals: [0,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20] }
  };

  /* 按线性内插法计分的款（可填区间内的任意分，不是固定档位）
     7.2.9 第 2 款：可再生能源利用率不足 10% 时，得分 = 15 × 利用率/10%，落到 0~15 之间 */
  var RANGE_ROWS = {
    '7.2.9': { '1': [0, 15] }
  };

  /* 「得分自评」开头的前置条件勾选（原书里在表格上方，用于定位行，不直接计分）。
     7.2.1 的模板勾选框同时对应评价要点里的 mc1_ / mc2_ 键：界面顶部前置条件、底部评价要点和
     Word 导出必须共用同一份选择，不能各用一套 pc_* / mc* 键导致界面选Ⅶ、导出仍是旧值Ⅳ。 */
  var PRE_COND = {
    '7.2.1': [
      { k: 'climate', label: '建筑气候区划', opts: ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'], mc: 'mc1' },
      { k: 'floor', label: '楼层数', opts: ['3 层及以下', '4~6 层', '7~12 层', '13~18 层', '19 层及以上'], mc: 'mc2' }
    ]
  };

  function preCondSync(id, st) {
    if (!id || !st || !PRE_COND[id]) return;
    if (!st.ev || typeof st.ev !== 'object') st.ev = {};
    var ev = st.ev;
    PRE_COND[id].forEach(function (r) {
      var pcBase = 'pc_' + id + '_' + r.k + '_', mcBase = r.mc || '';
      var pcIdx = -1, mcIdx = -1;
      r.opts.forEach(function (_, i) {
        if (pcIdx < 0 && ev[pcBase + i]) pcIdx = i;
        if (mcBase && mcIdx < 0 && ev[mcBase + '_' + i]) mcIdx = i;
      });
      /* 顶部「评价条件」是用户直接看到并点击的入口；历史项目两套键冲突时以它为准。
         只有旧报告/旧数据里存在 mc* 而没有 pc_* 时，才把 mc* 迁移到 pc_*。 */
      var pick = pcIdx >= 0 ? pcIdx : mcIdx;
      r.opts.forEach(function (_, i) {
        delete ev[pcBase + i];
        if (mcBase) delete ev[mcBase + '_' + i];
      });
      if (pick >= 0) {
        ev[pcBase + pick] = true;
        if (mcBase) ev[mcBase + '_' + pick] = true;
      }
    });
  }

  function preCondSet(id, st, rowK, idx) {
    if (!id || !st || !PRE_COND[id]) return;
    var row = null;
    PRE_COND[id].forEach(function (r) { if (r.k === rowK) row = r; });
    if (!row) return;
    if (!st.ev || typeof st.ev !== 'object') st.ev = {};
    var ev = st.ev, pcBase = 'pc_' + id + '_' + rowK + '_', mcBase = row.mc || '';
    row.opts.forEach(function (_, i) {
      delete ev[pcBase + i];
      if (mcBase) delete ev[mcBase + '_' + i];
    });
    if (idx != null && idx >= 0 && idx < row.opts.length) {
      ev[pcBase + idx] = true;
      if (mcBase) ev[mcBase + '_' + idx] = true;
    }
  }

  function preCondHTML(c, id) {
    var st = __app.cs(id), rows = PRE_COND[id] || [];
    if (!rows.length) return '';
    preCondSync(id, st);
    var h = '<div class="pre-cond no-print"><div class="pc-title">得分自评 · 评价条件（勾选后对照下表选对应档位）</div>';
    rows.forEach(function (r) {
      h += '<div class="pc-row"><span class="pc-lab">' + __app.esc(r.label) + '：</span>';
      r.opts.forEach(function (o, i) {
        var key = 'pc_' + id + '_' + r.k + '_' + i;
        var on = !!(st.ev && st.ev[key]);
        h += '<span class="pc-opt' + (on ? ' on' : '') + '" data-pc="' + key + '" data-pcg="' + id + '_' + r.k + '"' +
          ' data-pc-id="' + __app.esc(id) + '" data-pc-row="' + __app.esc(r.k) + '" data-pc-idx="' + i + '">' +
          '<i>' + (on ? '√' : '□') + '</i>' + __app.esc(o) + '</span>';
      });
      h += '</div>';
    });
    h += '</div>';
    return h;
  }

  /* 单张表内各「款」的可选分值。
     want 传 'r' / 'p' 时只统计该建筑类型的款（总览里选了「住宅建筑」就不能出现公建的档位）；
     不传则整表统计（住宅+公建混合时两边都要）。 */
  function groupValsOf(tb, want) {
    if (!tb || !tb.r || !tb.r.length) return [];
    var rows = tb.r, headOf = [], cur = -1, tbBt = tb.bt || '';
    rows.forEach(function (row, ri) {
      var lc = row[row.length - 1] || {};
      if (lc.hid && cur >= 0) headOf[ri] = cur;
      else if (lc.hid) headOf[ri] = -1;
      else { cur = ri; headOf[ri] = ri; }
    });
    var groups = {}, order = [];
    rows.forEach(function (row, ri) {
      var h = headOf[ri];
      if (h < 0) return;
      /* 同一款的高标准档行没有自己的建筑类型，跟着款首走 */
      var gb = (rows[h][0] && rows[h][0].bt) || tbBt || '';
      if (want && gb && gb !== want) return;
      if (!groups[h]) { groups[h] = { '0': 1 }; order.push(h); }
      var m = rowMax(row);
      if (m) groups[h][String(m)] = 1;
    });
    return order.map(function (h) {
      return Object.keys(groups[h]).map(Number).sort(function (a, b) { return a - b; });
    });
  }

  /* 本条各「款」的可选分值（多档款如 7.2.4 会给出 0/5/6/…/10） */
  function clauseGroupVals(c, want) {
    var tb = c.st;
    if (!tb || !tb.r || !tb.r.length) {
      var f = clauseCap(c);
      return f ? [[0, f]] : [];
    }
    return groupValsOf(tb, want);
  }

  /* 单张表所有可能得分：互斥款取并集，累加款取组合和 */
  function tabScoreSet(tb, cap, want) {
    var gs = groupValsOf(tb, want);
    var maxs = gs.map(function (a) { return a.length ? Math.max.apply(null, a) : 0; });
    var sum = maxs.reduce(function (n, v) { return n + v; }, 0);
    var pool = { '0': 1 };
    /* 互斥款（每款都能给满分，或递进档位取一）→ 各款档位并集，不能相加；
       累加款即使各款最大分之和超过满分（如 9.2.10 六项各 10 分、最多 40 分），
       仍要按组合求和并封顶，否则下拉里只剩 0 / 单款分，20/30/40 选不到。 */
    if (sum > cap + 0.01 && exclOfVals(gs, cap)) {
      gs.forEach(function (a) { a.forEach(function (v) { if (v > 0 && v <= cap) pool[String(v)] = 1; }); });
      return Object.keys(pool).map(Number).sort(function (x, y) { return x - y; });
    }
    var ok = new Array(cap + 1);
    for (var i = 0; i <= cap; i++) ok[i] = false;
    ok[0] = true;
    gs.forEach(function (arr) {
      var nx = ok.slice();
      for (var v = 0; v <= cap; v++) {
        if (!ok[v]) continue;
        for (var j = 0; j < arr.length; j++) {
          var t = v + arr[j];
          if (t <= cap) nx[t] = true;
        }
      }
      ok = nx;
    });
    var out = [];
    for (var k = 0; k <= cap; k++) if (ok[k]) out.push(k);
    return out;
  }

  /* 互斥判定：每款都是满分（任选其一），或各款分值严格递增且最高档=满分（递进档位）。 */
  function exclOfVals(gs, cap) {
    if (!cap || !gs || gs.length < 2) return false;
    var maxs = gs.map(function (a) { return a.length ? Math.max.apply(null, a) : 0; });
    var sum = maxs.reduce(function (n, v) { return n + v; }, 0);
    if (sum <= cap + 0.01) return false;                  /* 加得起来且不超满分 → 正常累加 */

    var allCap = maxs.every(function (v) { return Math.abs(v - cap) < 0.01; });
    if (allCap) return true;                              /* 5.2.9 / 7.2.4：每款都能给满分 */

    var incr = true;
    for (var i = 1; i < maxs.length; i++) if (!(maxs[i] > maxs[i - 1] + 0.01)) { incr = false; break; }
    return incr && Math.abs(maxs[maxs.length - 1] - cap) < 0.01;   /* 9.2.1：10/15/20/25/30 取一档 */
  }
  /* 累加但封顶型（如 9.2.10 每项 10 分、最多 40 分）：各项都满足是正常的，总分按满分封顶，
     不应提示"各款合计超过满分、已按满分计入" */
  function sumCapType(c) {
    if (!c || !c.st) return false;
    if (clauseExclusive(c)) return false;
    if (rowBtClause(c)) return false;
    var capS = clauseCap(c) || 0;
    if (!capS) return false;
    var gs = groupValsOf(c.st, tblWant(c.st, __app.btWant()));
    var sumS = gs.map(function (a) { return a.length ? Math.max.apply(null, a) : 0; })
      .reduce(function (n, v) { return n + v; }, 0);
    return sumS > capS + 0.01;
  }
  /* 条文里是否按行标了建筑类型（住宅/公建两套行写在同一张表里） */
  function rowBtClause(c) {
    return __app.stTables(c).some(function (t) {
      return (t.r || []).some(function (r) { return r[0] && r[0].bt; });
    });
  }
  /* 某一建筑类型的所有「款」档位（判互斥、算档位用） */
  function valsOfType(c, bt) {
    var out = [];
    __app.stTables(c).forEach(function (tb) { out = out.concat(groupValsOf(tb, bt)); });
    return out;
  }
  /* 互斥型：每款都是满分（任选其一），或各款分值严格递增且最高档=满分（递进档位）。
     「住宅 8 / 公建 8」这类同一张表里的两条路径不是互斥（各自评价后取平均），
     只有各自内部都互斥才算本条互斥。 */
  function clauseExclusive(c) {
    var cap = clauseCap(c) || 0;
    if (!cap) return false;
    if (SPECIAL[c.id] && SPECIAL[c.id].mode) return SPECIAL[c.id].mode === 'max';   /* 特殊口径的条文不按互斥处理（5.2.9 任选一款除外） */
    if (rowBtClause(c)) {
      return exclOfVals(valsOfType(c, 'r'), cap) && exclOfVals(valsOfType(c, 'p'), cap);
    }
    return exclOfVals(clauseGroupVals(c), cap);
  }

  /* 表上的 bt 若表示「结构类型」（7.2.15 混凝土/钢结构），不跟着项目的建筑类型过滤 */
  function tblWant(t, want) {
    if (!want) return '';
    if (t && t.noBtFilter) return '';
    return want;
  }
  /* 一张表的档位：表内同时有住宅、公建两套行时，两种类型分别算再并起来
     （5.2.7 住宅 2+2+2+4、公建 2+2+2+4，不能把两套加在一起算 20 分的组合） */
  function scoreSetOfTable(tb, cap, want) {
    var w = tblWant(tb, want), rows = (tb && tb.r) || [];
    var hasR = rows.some(function (r) { return r[0] && r[0].bt === 'r'; });
    var hasP = rows.some(function (r) { return r[0] && r[0].bt === 'p'; });
    if (!w && hasR && hasP) {
      var pool = { '0': 1 };
      ['r', 'p'].forEach(function (k) {
        tabScoreSet(tb, cap, k).forEach(function (v) { if (v <= cap) pool[String(v)] = 1; });
      });
      return Object.keys(pool).map(Number).sort(function (a, b) { return a - b; });
    }
    return tabScoreSet(tb, cap, w);
  }

  /* 本条合计的所有可能取值：
     互斥型（如 5.2.11 的 3/5/7/9 四档取一）→ 各款档位并集，
     不能再相加（否则会出现 3+5=8 这种不存在的分数）；
     累加型 → 各款取值的组合和（5.2.8 公建 4+4+4=12、4.2.6 的 7+7+4=18）。 */
  function clauseScoreSet(c) {
    var cap = Math.round(clauseCap(c)) || 0;
    if (!cap) return [0];

    /* 按线性内插 / 连续分档计分的条文（7.2.9、9.2.7）：区间内任意整数都合法 */
    if (RANGE_ROWS[c.id]) {
      var rgs = [];
      for (var vr = 0; vr <= cap; vr++) rgs.push(vr);
      return rgs;
    }

    /* 7.2.15 混合结构按两部分取平均值，可能出现 0~10 的任意整数（如 8 和 6 得 7），
       不能只列混凝土/钢结构两张单表的原始档位并集（会漏掉 7 这类平均分） */
    if (c.id === '7.2.15') {
      var mixSet = [];
      for (var vm = 0; vm <= cap; vm++) mixSet.push(vm);
      return mixSet;
    }

    /* 就低不就高型：合计只能是配置的档位本身（0/5/10…） */
    if (SPECIAL[c.id] && SPECIAL[c.id].vals) {
      return SPECIAL[c.id].vals.filter(function (v) { return v <= cap; });
    }

    var tabs = __app.stTables(c);
    /* 5.2.8 住宅表与公建表无论项目类型都显示并参与计分，下拉保留两套档位（0/4/8/12） */
    var want = c.id === '5.2.8' ? '' : __app.btWant();
    /* 住宅表 / 公建表分开的条文（如 6.2.3）：单表值 + 两表平均值都可作为本条得分 */
    var btTabs = tabs.filter(function (t) { return !!t.bt || (t.r[0] && t.r[0].bt); });
    if (tabs.length > 1 && btTabs.length > 1) {
      /* 只列单表的档位（0/5/10…）；住宅+公建混合的平均分由明细自动算，不进下拉 */
      var pool2 = { '0': 1 };
      tabs.forEach(function (t) {
        var gb = t.bt || (t.r[0] && t.r[0].bt) || '';
        /* 选了住宅 / 公建就只列那一张表；按结构类型分表的（7.2.15，noBtFilter）两张都列 */
        if (want && gb && gb !== want && !t.noBtFilter) return;
        scoreSetOfTable(t, cap, want).forEach(function (v) { if (v <= cap) pool2[String(v)] = 1; });
      });
      return Object.keys(pool2).map(Number).sort(function (x, y) { return x - y; });
    }

    if (clauseExclusive(c)) {
      var pool = { '0': 1 };
      var gsx;
      if (rowBtClause(c)) {
        gsx = [];
        (want ? [want] : ['r', 'p']).forEach(function (k) { gsx = gsx.concat(valsOfType(c, k)); });
      } else {
        gsx = clauseGroupVals(c, tblWant(c.st, want));
      }
      gsx.forEach(function (a2) {
        a2.forEach(function (v) { if (v > 0 && v <= cap) pool[String(v)] = 1; });
      });
      return Object.keys(pool).map(Number).sort(function (x, y) { return x - y; });
    }

    return scoreSetOfTable(c.st, cap, want);
  }
  /* 本条得分：住宅表 / 公建表分开统计，再按建筑类型合并
     （3.2.3：同时含住宅和公建的，两种功能分别评价后取平均值；
       只选住宅或只选公建的，只用对应那张表的得分，另一张不参与） */
  function clauseRaw(id) {
    var c = __app.BY[id]; if (!c || c.type === 'control') return 0;
    var st = __app.cs(id);

    /* 5.2.9 第 1、2、3 款都可以填；已填的款取平均后四舍五入 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'avg12') {
      var sa = st.s || [];
      function sv(i) {
        var x = sa[i];
        return (x == null || String(x).trim() === '') ? null : __app.num(x);
      }
      var vals = [];
      [0, 7, 11].forEach(function (i) { var v = sv(i); if (v != null) vals.push(v); });
      if (!vals.length) return 0;
      var sum = 0;
      vals.forEach(function (v) { sum += v; });
      return Math.round(sum / vals.length);
    }

    /* 9.2.5 钢结构/木结构与混凝土结构两款可同时填写：已填的款取平均值（四舍五入），
       只填一款时按该款计分 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'avgRows') {
      var valsA = [], baseA = 0;
      __app.stTables(c).forEach(function (tbA) {
        var headsA = tblGroupHeads(tbA.r || []);
        (tbA.r || []).forEach(function (rowA, riA) {
          if (rowHid(rowA) || headsA[riA] !== riA) return;
          var cellA = (st.s || [])[baseA + riA];
          if (cellA === '' || cellA == null) return;
          var vA = __app.num(cellA);
          var gmA = grpMaxAt(tbA.r, headsA, riA);
          if (gmA && vA > gmA) vA = gmA;
          valsA.push(vA);
        });
        baseA += (tbA.r || []).length;
      });
      if (!valsA.length) return 0;
      var sumA = 0;
      valsA.forEach(function (vA) { sumA += vA; });
      return __app.r1(sumA / valsA.length);
    }

    /* 7.2.4 多栋楼综合取最低：第 1、2 款都可以填，各款内部已按全部楼栋取最低（第 1 款见 ai724Post 的 minH/minR，第 2 款见 t724RescoreLoad/ai724Post 的 Math.min(lrs)），两款都有分时再取两款中较低分。一般一栋楼只填一款 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'min12') {
      var s724 = st.s || [];
      var vals724 = [];
      [0, 6].forEach(function (i) {
        var x = s724[i];
        if (x !== '' && x != null) vals724.push(__app.num(x));
      });
      return vals724.length ? __app.r1(Math.min.apply(null, vals724)) : 0;
    }

    /* 就低不就高：取所有已填款的最低分（7.2.5 冷热源机组能效这类） */
    /* 兼容旧的 max 口径；5.2.9 已改为 avg12，在函数开头单独处理 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'max') {
      /* 款首行的「评价分值」只是该款最低档，不能当上限；按整款满分收口 */
      var gmx = [], bs = 0;
      __app.stTables(c).forEach(function (tb) {
        var hd = tblGroupHeads(tb.r);
        tb.r.forEach(function (row, i) { gmx[bs + i] = grpMaxAt(tb.r, hd, i); });
        bs += tb.r.length;
      });
      var vmx = 0, hasMx = false;
      (st.s || []).forEach(function (v, ri) {
        if (v === '' || v == null || !(__app.num(v) > 0)) return;
        var n = __app.num(v), m = gmx[ri] || 0;
        if (m && n > m) n = m;
        if (n > vmx) { vmx = n; hasMx = true; }
      });
      return hasMx ? __app.r1(vmx) : 0;
    }

    if (SPECIAL[id] && SPECIAL[id].mode === 'min') {
      /* 就低不就高：任一机组填 0（不满足）整条就只能是 0，不能因为「0 不算已填」被忽略 */
      var vals = [], anyMin = false;
      (st.s || []).forEach(function (v) {
        if (v === '' || v == null) return;            /* 未填的款不参与 */
        anyMin = true;
        vals.push(__app.num(v));
      });
      return anyMin ? __app.r1(Math.min.apply(null, vals)) : 0;
    }

    /* 互斥型（任选一款 / 不同工况）：只取已填的那一种，不能相加。
       同一张表里有住宅、公建两套行时，各自取各自的最大值，再按建筑类型合并（平均） */
    if (clauseExclusive(c)) {
      var mxR = 0, mxP = 0, mxN = 0, hasMxR = false, hasMxP = false;
      var bs = 0;
      __app.stTables(c).forEach(function (tb) {
        var tbBt = tb.bt || '', heads = tblGroupHeads(tb.r);
        tb.r.forEach(function (row, i) {
          if (rowHid(row)) return;
          var cell = st.s[bs + i];
          if (cell === '' || cell == null) return;
          var v = __app.num(cell);
          var gm = grpMaxAt(tb.r, heads, i);
          if (gm && v > gm) v = gm;
          var bb = (row[0] && row[0].bt) || tbBt;
          if (bb === 'r') { mxR = Math.max(mxR, v); hasMxR = true; }
          else if (bb === 'p') { mxP = Math.max(mxP, v); hasMxP = true; }
          else mxN = Math.max(mxN, v);
        });
        bs += tb.r.length;
      });
      if (hasMxR || hasMxP) {
        var wMx = __app.btWant();
        if (wMx === 'r') return __app.r1(mxR);
        if (wMx === 'p') return __app.r1(mxP);
        return __app.r1((mxR + mxP) / 2);
      }
      return __app.r1(mxN);
    }

    var base = 0;
    var sumR = 0, sumP = 0, sumN = 0;
    var hasR = false, hasP = false, hasN = false;
    __app.stTables(c).forEach(function (tb) {
      var tbBt = tb.bt || '';
      var heads = tblGroupHeads(tb.r);
      tb.r.forEach(function (row, i) {
        if (rowHid(row)) return;                       /* 同一款的高标准档行：并入款首，不重复计分 */
        var cell = st.s[base + i];
        if (cell === '' || cell == null) return;      /* 真·未填 */
        var v = __app.num(cell);
        var gm = grpMaxAt(tb.r, heads, i);
        if (gm && v > gm) v = gm;                      /* 模板分值修正后遗留的越界值按该款满分收 */
        var b = (row[0] && row[0].bt) || tbBt;
        if (b === 'r') { sumR += v; hasR = true; }
        else if (b === 'p') { sumP += v; hasP = true; }
        else { sumN += v; hasN = true; }
      });
      base += tb.r.length;
    });
    /* 5.2.8：住宅一条 12 分与公建三条 4+4+4 分是两条评价路径，不能相加；
       用户在本条勾选住宅/公共建筑（st.btPick）后按所选类别计分：
       只选一类取该类得分；两类都选按两张表分别评价后取平均值；
       未手动选过时维持兼容口径：只填一张按该表，两张都填取平均值 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'btAvg') {
      var pk528 = bt528Pick(st.btPick);
      if (pk528 === 'r') return __app.r1(sumR);
      if (pk528 === 'p') return __app.r1(sumP);
      if (pk528 === 'rp') return Math.round((sumR + sumP) / 2);
      if (hasR || hasP) {
        if (hasR && hasP) return Math.round((sumR + sumP) / 2);
        return __app.r1(hasR ? sumR : sumP);
      }
    }

    var want = __app.btWant();
    if (SPECIAL[id] && SPECIAL[id].mode === 'avgTables') {
      /* 7.2.15：结构类型勾选决定哪些结构表参与计分/平均，见 t715Eval */
      return __app.t715Eval(c, st).raw;
    }

    if (hasR || hasP) {
      if (want === 'r') return __app.r1(sumR);
      if (want === 'p') return __app.r1(sumP);
      /* 混合 / 未选：住宅与公建分别评价后取平均（未填的一边按 0 计） */
      return __app.r1((sumR + sumP) / 2);
    }
    return __app.r1(sumN);
  }
  /* 得分表里手动选的分数：必须是当前建筑类型允许的档位（或明细算出的平均分），
     否则换了建筑类型后留下的旧值会跟下拉里能选的东西对不上 */
  function qLegal(c, q) {
    if (q === '' || q == null) return null;
    var v = __app.num(q), set = clauseScoreSet(c);
    for (var i = 0; i < set.length; i++) if (Math.abs(set[i] - v) < 0.01) return v;
    /* 明细算出来的值也要按满分封顶后再比（9.2.10 填满 60 只记 40） */
    var capQ = Math.round(clauseCap(c)) || 0;
    var rawQ = capQ ? Math.min(__app.r1(clauseRaw(c.id)), capQ) : __app.r1(clauseRaw(c.id));
    if (Math.abs(rawQ - v) < 0.01) return v;
    return null;
  }
  /* 本条得分取哪个来源：得分表手选（q）还是条文明细（raw）
     规则：哪个后改就按哪个——st.ql = 'q' 表示得分表后改、's' 表示明细后改；
     老文件没有标记时：明细有分按明细，明细空才用手选。 */
  /* 一次解析本条生效分值与来源，避免 clauseScore / scoreUseQ 重复调用 qLegal 与 clauseRaw */
  function scoreResolve(c, st) {
    var q = st ? qLegal(c, st.q) : null;
    if (q != null) {
      if (st.ql === 'q') return { useQ: true, val: q };
      if (st.ql === 's') return { useQ: false, val: clauseRaw(c.id) };
      var raw0 = clauseRaw(c.id);
      return (raw0 > 0) ? { useQ: false, val: raw0 } : { useQ: true, val: q };
    }
    return { useQ: false, val: clauseRaw(c.id) };
  }
  function scoreUseQ(c, st) {
    return scoreResolve(c, st).useQ;
  }
  function clauseScore(id) {
    var c = __app.BY[id]; if (!c || c.type === 'control' || c.preNo) return 0;
    var cap = clauseCap(c), st = __app.cs(id);
    /* 后改的为准：得分表后改按手选值，明细后改（或从没手选过）按明细自动算 */
    var v = scoreResolve(c, st).val;
    return Math.round(cap ? Math.min(v, cap) : v);   /* 一律整数（5.2.9 平均后也四舍五入） */
  }
  /* 「得分自评」自己的合计：只按明细算（封顶取整），不受得分表手选值影响。
     得分表改数字是呈报口径，和条文内的自评得分各算各的。 */
  function clauseAuto(id) {
    var c = __app.BY[id]; if (!c || c.type === 'control' || c.preNo) return 0;
    var cap = clauseCap(c), raw = clauseRaw(id);
    return Math.round(cap ? Math.min(raw, cap) : raw);
  }
  /* 导出统一得分口径：条文内有实际填写的明细时一律按明细算，不采用得分表手选值；
     只有明细全空时才回退到得分表手选值（或 0）。自评估报告、深圳专篇、审查报告和
     自定义模板语义数据共用这一口径，避免界面呈报分与导出实际分明细打架。 */
  function clauseExportScore(id) {
    var c = __app.BY[id]; if (!c || c.type === 'control' || c.preNo) return 0;
    var st = __app.cs(id);
    if (clauseHasActiveDetail(c, st)) return clauseAuto(id);
    return clauseScore(id);
  }
  /* 按勾选项数自动给分：表格里写明「满足 N 项」的条文（如 6.2.3）
     勾了几项 → 匹配最高档 → 写入该款自评得分。返回是否发生改动。 */
  function autoFillByChecks(c) {
    if (!c || !c.st) return false;
    var st = __app.cs(c.id), base = 0, changed = false;
    __app.stTables(c).forEach(function (tb) {
      var rows = tb.r, headOf = [], cur = -1;
      rows.forEach(function (row, ri) {
        var lc = row[row.length - 1] || {};
        if (lc.hid && cur >= 0) headOf[ri] = cur;
        else if (lc.hid) headOf[ri] = -1;
        else { cur = ri; headOf[ri] = ri; }
      });
      var groups = {};
      rows.forEach(function (row, ri) {
        var h = headOf[ri];
        if (h < 0) return;
        var g = groups[h] || (groups[h] = { locs: [], conds: [] });
        row.forEach(function (cell) {
          if (cell && cell.items && cell.items.length && cell.loc != null) g.locs.push(cell.loc);
        });
        var txt = row.map(function (x) { return (x && x.v) || ''; }).join(' ');
        var mm = txt.match(/满足\s*(\d+)\s*项/);
        var m = rowMax(row);
        if (mm && m) g.conds.push([parseInt(mm[1], 10), m]);
      });
      Object.keys(groups).forEach(function (h) {
        var g = groups[h], si = base + (+h);
        if (!g.conds.length || !g.locs.length) return;
        var cnt = 0;
        g.locs.forEach(function (loc) {
          Object.keys(st.ev || {}).forEach(function (k) {
            if (k.indexOf('s' + loc + '_') === 0 && st.ev[k]) cnt++;
          });
        });
        g.conds.sort(function (a, b) { return a[0] - b[0]; });
        var score = 0;
        g.conds.forEach(function (cd) { if (cnt >= cd[0]) score = cd[1]; });
        if (String(st.s[si] == null ? '' : st.s[si]) !== String(score)) {
          st.s[si] = score; changed = true;
        }
      });
      base += rows.length;
    });
    if (changed) { st.ql = 's'; st.q = ''; __app.save(); }
    return changed;
  }

  /* 得分表格子要不要标黄：① 只填了分、明细没填；② 手选分和明细算出来的分不一样 */
  function qWarn(c) {
    if (!c || c.type === 'control' || c.type === 'note' || c.preNo) return false;
    var st = __app.cs(c.id), q = qLegal(c, st.q);
    if (q == null) return false;
    var capW = Math.round(clauseCap(c)) || 0;
    var raw0 = capW ? Math.min(__app.r1(clauseRaw(c.id)), capW) : __app.r1(clauseRaw(c.id));
    var hasDetail = clauseHasActiveDetail(c, st);
    if (!(raw0 > 0) && !hasDetail) return true;   /* 明细确实没填（填了 0 分不算空） */
    return __app.r1(q) !== __app.r1(raw0);                    /* 两边不一致 */
  }
  /* 复用 rowSelState 的结果判断是否标黄，避免得分表渲染时把 clauseRaw 再算一遍 */
  function qWarnFromState(s) {
    if (!s || s.qv == null) return false;
    if (!(s.rawNow > 0) && !s.hasDetail) return true;
    return __app.r1(s.qv) !== __app.r1(s.rawNow);
  }
  /* 章节表「达标/得分」下拉的动态状态：渲染与切换后共用一份算法，
     保证改完下拉立刻能刷新悬停提示，不用等整页重渲染 */
  function rowSelState(c) {
    var stq = __app.cs(c.id), setV = clauseScoreSet(c);
    var capA = Math.round(clauseCap(c)) || 0;
    var rawAll = __app.r1(clauseRaw(c.id));
    var rawNow = capA ? Math.min(rawAll, capA) : rawAll;
    var hasDetail = clauseHasActiveDetail(c, stq);
    var autoV = hasDetail ? rawNow : null;
    var optSet = setV.slice();
    var autoNew = (autoV != null && optSet.indexOf(autoV) < 0);
    if (autoNew) { optSet.push(autoV); optSet.sort(function (a, b) { return a - b; }); }
    var qv = qLegal(c, stq.q);
    var useQ = (qv != null) && (stq.ql === 'q' || (stq.ql !== 's' && !(rawNow > 0)));
    var curSel = useQ ? String(__app.r1(qv)) : (autoV != null ? String(autoV) : '');
    /* 只有「手选确实生效」才算两边打架；明细分改后 q 已清空，不会再拿旧手选值报警 */
    var diff = (qv != null && useQ && rawNow > 0 && __app.r1(qv) !== __app.r1(rawNow));
    return {
      setV: setV, hasDetail: hasDetail, autoV: autoV, autoNew: autoNew,
      rawNow: rawNow, qv: qv, useQ: useQ, curSel: curSel, diff: diff, optSet: optSet
    };
  }
  function rowSelTitle(c, state) {
    var s = state || rowSelState(c);
    if (s.diff) return '手选 ' + __app.r1(s.qv) + ' 分，条文明细算出 ' + __app.r1(s.rawNow) + ' 分（以最后改的为准）';
    if (s.useQ) return '当前取得分表手选的 ' + __app.r1(s.qv) + ' 分' + (s.hasDetail ? '' : '（条文明细尚未填写）') + '；在明细里改分或重新选档即回到自动值';
    if (s.hasDetail && SPECIAL[c.id] && SPECIAL[c.id].mode === 'min12')
      return '多栋楼综合按最低一栋计分：第 1、2 款各自已按全部楼栋取最低，两款都有分时再取较低分' + (s.autoNew ? '（不在档位里，已单列）' : '') + '；也可手动改选覆盖';
    if (s.hasDetail) return '默认按条文内明细自动计算' + (s.autoNew ? '（平均分不在档位里，已单列）' : '') + '；也可手动改选覆盖';
    if (SPECIAL[c.id] && SPECIAL[c.id].mode === 'min12') return '第 1、2 款都可以填（一般一栋楼只填一款），多栋楼综合取最低分；可选：' + s.setV.join(' / ') + ' 分';
    return '本条合计只能是：' + s.setV.join(' / ') + ' 分（各款相加）';
  }
  /* 本章评分项是否已有任何填写（用于 30% 门槛判定，空表不报警） */
  function evHasInput(ev) {
    if (ev == null) return false;
    if (typeof ev !== 'object') return ev !== '' && ev !== false;
    if (Array.isArray(ev)) return ev.some(evHasInput);
    return Object.keys(ev).some(function (k) { return evHasInput(ev[k]); });
  }
  /* 当前建筑类型下，某个评分表行是否显示并参与本条计分。
     5.2.8 例外：住宅/公建两张表始终都显示、都参与计分。 */
  function rowVisibleForType(c, tb, row, want) {
    if (!want) return true;
    if (c && c.id === '5.2.8') return true;
    if (tb && tb.noBtFilter) return true;
    var rb = row && row[0] && row[0].bt;
    if (rb) return rb === want;
    if (tb && tb.bt) return tb.bt === want;
    return true;
  }
  /* 条文内是否有当前建筑类型下的已填明细（旧建筑类型留下的隐藏分数不算） */
  function clauseHasActiveDetail(c, st, want) {
    if (!c || !st) return false;
    var w = (want == null) ? __app.btWant() : want;
    if (c.id === '5.2.8') w = '';
    var arr = st.s || [], hit = false, base = 0;
    __app.stTables(c).forEach(function (tb) {
      (tb.r || []).forEach(function (row, i) {
        if (hit || rowHid(row)) return;
        if (!rowVisibleForType(c, tb, row, w)) return;
        var v = arr[base + i];
        if (v !== '' && v != null && String(v).trim() !== '') hit = true;
      });
      base += (tb.r || []).length;
    });
    return hit;
  }
  /* 前置条件勾选（pc_*）不是得分填写，不触发 30% 门槛 */
  function evHasScoreInput(ev) {
    if (ev == null) return false;
    if (typeof ev !== 'object') return ev !== '' && ev !== false;
    if (Array.isArray(ev)) return ev.some(evHasScoreInput);
    return Object.keys(ev).some(function (k) {
      return k.indexOf('pc_') !== 0 && evHasScoreInput(ev[k]);
    });
  }
  function chHasScore(list) {
    var any = false;
    list.forEach(function (c) {
      if (any) return;
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var st = __app.S.c[c.id];
      if (!st) return;
      if (st.q !== '' && st.q != null && qLegal(c, st.q) != null) { any = true; return; }
      if (clauseHasActiveDetail(c, st)) { any = true; return; }
      /* 不少条文只写 ev（勾选/输入框，含 7.2.4/7.2.8 多表数据），不一定有 s/q；
         不再把表序 tb724/tb728 或自增号 g724/g728 当作已填分，避免删空表后仍误触发 30% 标红 */
      if (evHasScoreInput(st.ev)) any = true;
    });
    return any;
  }
  /* 30% 门槛统一口径：和 totals() 一样带 1e-9 容差，避免 85*0.3 这类浮点误差把达标误标红 */
  function below30(code, sc) {
    var ch = __app.CHMAP[code];
    if (!ch) return false;
    return (Number(sc) || 0) + 1e-9 < ch.eff * 0.3;
  }
  /* 7.1.1：逐行判断三列参评值是否超过参照值（第 19、20 行为热阻，越大越好）。
     返回 failByCol（哪些列不满足，用于标红该格）与 needRef（缺参照值，标黄提示人工核对）。 */
  function t711RowEval(st, ri) {
    var ev = (st && st.ev) || {};
    var out = { needRef: false, anyFail: false, failByCol: {} };
    var satV = ev['t4_' + ri + '_9_1'];
    var satChecked = satV === '√' || satV === true || satV === 1 || satV === '1';
    var refRaw = ev['t4_' + ri + '_8_1'];
    var refTxt = String(refRaw == null ? '' : refRaw).trim();
    var ref = (refTxt && refTxt !== '/' && isFinite(parseFloat(refTxt))) ? parseFloat(refTxt) : null;
    var anyVal = false;
    for (var c = 5; c <= 7; c++) {
      var raw = ev['t4_' + ri + '_' + c + '_1'];
      var s = String(raw == null ? '' : raw).trim();
      if (!s || s === '/') continue;
      var a = parseFloat(s);
      if (!isFinite(a)) continue;
      anyVal = true;
      if (ref != null) {
        var ok = ri >= 19 ? a >= ref : a <= ref;
        if (!ok) {
          out.anyFail = true;
          out.failByCol[c] = { v: a, ref: ref, text: '实测 ' + a + (ri >= 19 ? ' 小于参照值 ' : ' 大于参照值 ') + ref };
        }
      }
    }
    if (!satChecked && anyVal && ref == null) out.needRef = true;
    return out;
  }
  function t711RowFailText(info) {
    var arr = [];
    for (var c = 5; c <= 7; c++) {
      if (info && info.failByCol && info.failByCol[c]) {
        arr.push('类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][c - 5] + '：' + info.failByCol[c].text);
      }
    }
    return arr.join('；');
  }
  var T711_ROW_LABELS = ['',
    '体型系数', '窗墙比（东）', '窗墙比（南）', '窗墙比（西）', '窗墙比（北）', '屋顶透明部分面积比例',
    '外墙传热系数 K', '架空或外挑楼板传热系数 K',
    '外窗传热系数 K（东）', '外窗传热系数 K（南）', '外窗传热系数 K（西）', '外窗传热系数 K（北）',
    '外窗遮阳系数 SC（东）', '外窗遮阳系数 SC（南）', '外窗遮阳系数 SC（西）', '外窗遮阳系数 SC（北）',
    '屋顶透明部分传热系数 K', '屋顶透明部分遮阳系数 SC', '地面热阻 R', '地下室外墙热阻 R'
  ];
  function t711RowLabel(ri) {
    return T711_ROW_LABELS[ri] || ('第 ' + ri + ' 行');
  }
  function t711FailItems(st) {
    var out = [];
    if (!st || !st.ev) return out;
    for (var ri = 1; ri <= 20; ri++) {
      var info = t711RowEval(st, ri);
      if (!info.anyFail) continue;
      for (var c = 5; c <= 7; c++) {
        var fi = info.failByCol[c];
        if (!fi) continue;
        out.push({
          ri: ri, col: c, key: 't4_' + ri + '_' + c + '_1',
          row: t711RowLabel(ri), type: '类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][c - 5],
          value: fi.v, ref: fi.ref, dir: ri >= 19 ? '小于' : '大于', text: fi.text
        });
      }
    }
    return out;
  }
  function t711FailSummary(st, limit) {
    var items = t711FailItems(st), cap = limit || 8;
    if (!items.length) return '';
    var parts = items.slice(0, cap).map(function (it) {
      return it.row + '（' + it.type + '，' + it.text + '）';
    });
    return '不满足 ' + items.length + ' 项：' + parts.join('；') +
      (items.length > cap ? '；另 ' + (items.length - cap) + ' 项…' : '');
  }
  function t711FailBannerInner(st) {
    var items = t711FailItems(st);
    if (!items.length) return '';
    return '<div class="ev-note t711-fail-sum no-print"><b>不满足 ' + items.length + ' 项</b>' +
      '<span>点击下方条目可定位到具体单元格：</span><div class="t711-fail-list">' +
      items.map(function (it) {
        return '<a class="t711-fail-jump" data-t711-key="' + __app.esc(it.key) + '" title="点击定位">' +
          __app.esc(it.row + '（' + it.type + '）：' + it.text) + '</a>';
      }).join('') + '</div></div>';
  }
  function t711RefreshFailBox(st) {
    var box = document.getElementById('t711FailBox');
    if (box) box.innerHTML = t711FailBannerInner(st);
  }
  function t711LocateCell(key) {
    var el = null;
    try {
      el = document.querySelector('#view [data-ek="' + key + '"]') || document.querySelector('[data-ek="' + key + '"]');
    } catch (e) { }
    if (!el) return false;
    var td = el.closest ? el.closest('td') : null;
    var tr = el.closest ? el.closest('tr') : null;
    if (td) {
      td.classList.remove('t711-flash-cell');
      void td.offsetWidth;
      td.classList.add('t711-flash-cell');
      setTimeout(function () { td.classList.remove('t711-flash-cell'); }, 2400);
    }
    if (tr) {
      tr.classList.remove('t711-flash-row');
      void tr.offsetWidth;
      tr.classList.add('t711-flash-row');
      setTimeout(function () { tr.classList.remove('t711-flash-row'); }, 2400);
    }
    try { (td || el).scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e2) { }
    try { el.focus({ preventScroll: true }); } catch (e3) { try { el.focus(); } catch (e4) { } }
    return true;
  }
  function locatePrecheckAnchor(anchor) {
    var tries = 0;
    function step() {
      tries++;
      if (anchor.indexOf('t711fail:') === 0 && t711LocateCell(anchor.slice(9))) return;
      if (tries < 15) setTimeout(step, 80);
    }
    setTimeout(step, 60);
  }
  function t711MarkRow(tr, st, ri) {
    if (!tr) return;
    var info = t711RowEval(st, ri);
    tr.classList.toggle('t711-warn-row', !info.anyFail && !!info.needRef);
    tr.classList.toggle('t711-fail-row', !!info.anyFail);
    for (var c = 5; c <= 7; c++) {
      var inp = tr.querySelector('[data-ek="t4_' + ri + '_' + c + '_1"]');
      var td = inp && inp.closest ? inp.closest('td') : null;
      var fi = info.failByCol[c];
      if (!td) continue;
      td.classList.toggle('t711-fail-cell', !!fi);
      if (fi) td.setAttribute('title', fi.text + '，不满足');
      else td.removeAttribute('title');
    }
    var cbtd = tr.querySelector('td.td-cb');
    if (!cbtd) return;
    var fail = !!info.anyFail;
    cbtd.classList.toggle('t711-warn', !fail && !!info.needRef);
    cbtd.classList.toggle('t711-fail', fail);
    if (fail) cbtd.setAttribute('title', '不满足：' + t711RowFailText(info));
    else if (info.needRef) cbtd.setAttribute('title', '缺少参照值，无法判定，请人工核对');
    else cbtd.removeAttribute('title');
    var lab = cbtd.querySelector('.cell-warn');
    var want = fail ? '不满足' : (info.needRef ? '缺参照值' : '');
    if (want) {
      if (!lab) {
        lab = document.createElement('span');
        lab.className = 'cell-warn';
        cbtd.appendChild(lab);
      }
      lab.textContent = want;
      lab.classList.toggle('cell-fail', fail);
    } else if (lab) {
      lab.parentNode.removeChild(lab);
    }
    t711RefreshFailBox(st);
  }

  /* ============ 识别后数据/得分快照 ============
     识别填入时给涉及的条文存一份数据指纹和得分指纹。导出前如果发现
     「数据改了、得分/控制项判定还是识别完成时那一份」，就提醒回条文核对。 */
  function recLinkIds(id) {
    var LINK = {
      '5.1.1': ['5.1.1', '5.2.1'], '5.2.1': ['5.1.1', '5.2.1'],
      '5.1.4': ['5.1.4', '5.2.6', '5.2.7'], '5.2.6': ['5.1.4', '5.2.6', '5.2.7'],
      '5.2.7': ['5.1.4', '5.2.6', '5.2.7'],
      '5.1.5': ['5.1.5', '7.2.7'], '7.2.7': ['5.1.5', '7.2.7'],
      '6.1.2': ['6.1.2', '6.2.1'], '6.2.1': ['6.1.2', '6.2.1']
    };
    return LINK[id] || [id];
  }
  function recDataSig(id) {
    var st = __app.S && __app.S.c && __app.S.c[id];
    if (!st) return '';
    return JSON.stringify({
      ev: st.ev || {},
      ins: st.ins || {},
      tb724: st.tb724 || [],
      tb728: st.tb728 || []
    });
  }
  function recScoreSig(id) {
    var st = __app.S && __app.S.c && __app.S.c[id];
    if (!st) return '';
    return JSON.stringify({
      s: st.s || [],
      q: st.q == null ? '' : String(st.q),
      ql: st.ql || '',
      v: st.v || ''
    });
  }
  function recSnapBefore(ids) {
    var o = {};
    (ids || []).forEach(function (id) {
      __app.cs(id);
      o[id] = { d: recDataSig(id), s: recScoreSig(id), f: recFieldSnapshot(id) };
    });
    return o;
  }
  function recCommit(id) {
    var st = __app.S && __app.S.c && __app.S.c[id];
    if (!st) return;
    st.recSnap = { d: recDataSig(id), s: recScoreSig(id) };
  }
  function recSnapAfter(ids, before) {
    (ids || []).forEach(function (id) {
      if (!before || !before[id]) return;
      if (recDataSig(id) !== before[id].d || recScoreSig(id) !== before[id].s) recCommit(id);
    });
  }
  function recClearSnap(ids) {
    (ids || []).forEach(function (id) {
      var st = __app.S && __app.S.c && __app.S.c[id];
      if (st) delete st.recSnap;
    });
  }

  /* ============ 识别来源追溯（条文级轻度记录） ============
     每次识别写入时记下来源文件、时间、方式、可定位页码、原文片段、自动计算依据，
     以及当时的数据/得分指纹；条文页据此提示“识别后是否已人工修改”。
     只写 .gbr 状态，不进 Word 导出，也不把大段原文无限复制进项目。 */
  var REC_PROV_MAX = 6;
  function recClip(s, max) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }
  function recProvPageAt(raw, meta, hit) {
    raw = String(raw || ''); meta = meta || {};
    var kind = meta.kind || '', starts = Array.isArray(meta.pageStarts) ? meta.pageStarts : null, page = 0;
    hit = Math.max(0, +hit || 0);
    if (starts && starts.length) {
      var lo = 0, hi = starts.length - 1, idx = 0;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (+starts[mid] <= hit) { idx = mid; lo = mid + 1; } else hi = mid - 1;
      }
      page = idx + 1;
    } else if (kind === 'pdf' || /第\s*\d+\s*页/.test(raw)) {
      var ms = raw.slice(0, hit).match(/第\s*(\d+)\s*页/g);
      if (ms && ms.length) page = parseInt(ms[ms.length - 1].replace(/\D/g, ''), 10) || 0;
    }
    return page;
  }
  function recProvExtract(text, meta, basis) {
    var raw = String(text || '');
    meta = meta || {};
    var kind = meta.kind || '';
    var pages = +meta.pages || 0;
    var starts = Array.isArray(meta.pageStarts) ? meta.pageStarts : null;
    var hit = -1;
    (basis || []).forEach(function (line) {
      if (hit >= 0) return;
      var parts = String(line || '').split(/[，,；;：:、\s()（）\[\]【】<>“”"']+/);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim();
        if (p.length >= 4 && p.length <= 40) {
          var at = raw.indexOf(p);
          if (at >= 0) { hit = at; break; }
        }
      }
    });
    if (hit < 0) {
      /* 识别说明里的词不一定和原文逐字一致；退而找第一行带数字的正文（跳过“第 N 页”），
         这样至少能定位到数据所在页并截到相关原文。 */
      var lineRe = /[^\n]+/g, lm, fallbackAt = -1;
      while ((lm = lineRe.exec(raw))) {
        var ln = lm[0].trim();
        if (!ln || /^第\s*\d+\s*页$/.test(ln)) continue;
        if (/^第\s*\d+\s*页/.test(ln)) ln = ln.replace(/^第\s*\d+\s*页\s*/, '');
        if (/\d/.test(ln)) { fallbackAt = lm.index + Math.max(0, lm[0].indexOf(ln)); break; }
      }
      if (fallbackAt >= 0) hit = fallbackAt;
      else {
        var m0 = raw.match(/^\s*第\s*\d+\s*页[\s\n]*/);
        hit = m0 ? m0[0].length : 0;
      }
    }
    var st = Math.max(0, hit - 70), en = Math.min(raw.length, st + 300);
    var excerpt = recClip(raw.slice(st, en), 300);
    var page = recProvPageAt(raw, meta, hit);
    return { excerpt: excerpt, page: page, pages: pages, kind: kind };
  }
  /* 识别规则通过 env.recEvi(key, info) 提供精确的字段证据；无上下文时自动忽略（如冲突预检/人工编辑重算） */
  
  function recEviWrap(id, fn) {
    var prev = __app.REC_EVI_CTX, ctx = { id: id || '', maps: {} };
    __app.REC_EVI_CTX = ctx;
    try {
      var res = fn();
      return { res: res, evi: ctx.maps };
    } finally {
      __app.REC_EVI_CTX = prev;
    }
  }
  function recEviEnv(key, info, cid) {
    if (!__app.REC_EVI_CTX || key == null) return;
    var id = cid || __app.REC_EVI_CTX.id || '';
    var m = __app.REC_EVI_CTX.maps[id] || (__app.REC_EVI_CTX.maps[id] = {});
    m[String(key)] = info || {};
  }
  /* ============ 字段级来源轻量记录 ============
     每次识别仍是一个来源批次（recProv.bid）；条文状态里的 recField 只存字段初值、
     来源类型和指向批次原文引用池的短指针。原文不按字段重复存，旧存档没有 recField 也能正常打开。 */
  function recValText(v) {
    if (v == null || v === false) return '';
    if (v === true) return '√';
    if (Array.isArray(v) || typeof v === 'object') return '';
    return String(v).trim();
  }
  function recFieldSnapshot(id) {
    var st = __app.S && __app.S.c && __app.S.c[id], out = {};
    if (!st) return out;
    var ev = st.ev || {};
    Object.keys(ev).forEach(function (k) {
      var t = recValText(ev[k]);
      if (t !== '') out[k] = t;
    });
    var sc = Array.isArray(st.s) ? st.s : [];
    for (var i = 0; i < sc.length; i++) {
      var sv = recValText(sc[i]);
      if (sv !== '') out['s:' + i] = sv;
    }
    var qv = recValText(st.q);
    if (qv !== '') out.q = qv;
    if (st.v === 'y') out.v = '达标';
    else if (st.v === 'n') out.v = '不达标';
    return out;
  }
  function recHeadColText(b, col) {
    if (!b || !Array.isArray(b.h)) return '';
    var pos = 0;
    for (var i = 0; i < b.h.length; i++) {
      var cell = b.h[i] || {}, sp = +cell.s || 1;
      if (col >= pos && col < pos + sp) return String(cell.v == null ? '' : cell.v).replace(/\s+/g, ' ').trim();
      pos += sp;
    }
    return '';
  }
  function recCellAtCol(cells, col) {
    var pos = 0;
    for (var i = 0; i < (cells || []).length; i++) {
      var cell = cells[i] || {}, sp = +cell.s || 1;
      if (col >= pos && col < pos + sp) return cell;
      pos += sp;
    }
    return null;
  }
  function recRowCells(b, rid, st, bi) {
    if (rid === 'H') return b.h || [];
    if (/^\d+$/.test(String(rid))) return (b.r && b.r[+rid]) || [];
    var ins = st && st.ins && st.ins[bi];
    if (Array.isArray(ins)) {
      for (var i = 0; i < ins.length; i++) if (ins[i] && String(ins[i].id) === String(rid)) return ins[i].cells || [];
    }
    return [];
  }
  function recRowLabel(cells) {
    var out = [];
    (cells || []).forEach(function (cell) {
      if (!cell || cell.hid) return;
      var tx = '';
      if (cell.v != null) tx = String(cell.v);
      else if (Array.isArray(cell.parts)) {
        tx = cell.parts.filter(function (p) { return p && p.v != null; }).map(function (p) { return String(p.v); }).join('');
      }
      tx = tx.replace(/\s+/g, ' ').trim();
      if (tx && out.indexOf(tx) < 0) out.push(tx);
    });
    return out.join(' / ').slice(0, 36);
  }
  function recMixLabel(b, fi) {
    if (!b || !Array.isArray(b.parts)) return '';
    var n = 0, last = '';
    for (var i = 0; i < b.parts.length; i++) {
      var p = b.parts[i] || {};
      if (p.v != null && String(p.v).trim()) last = String(p.v).replace(/\s+/g, ' ').trim();
      if (p.v == null && !p.cb && !p.br) {
        if (n === fi) return last.slice(-28);
        n++;
      }
    }
    return last.slice(-28);
  }
  function recMixCbLabel(b, idx) {
    if (!b || !Array.isArray(b.parts)) return '';
    var n = 0, last = '';
    for (var i = 0; i < b.parts.length; i++) {
      var p = b.parts[i] || {};
      if (p.v != null && String(p.v).trim()) last = String(p.v).replace(/\s+/g, ' ').trim();
      if (p.cb) { if (n === idx) return last.slice(-28); n++; }
    }
    return '';
  }
  function recFieldLabel(id, key) {
    key = String(key || '');
    var st = __app.S && __app.S.c && __app.S.c[id], c = __app.BY && __app.BY[id];
    var sm = key.match(/^s:(\d+)$/);
    if (sm) return __app.scoreSlotName(id, +sm[1]) + '得分';
    if (key === 'q') return '手选得分';
    if (key === 'v') return '控制项判定';
    if (key === 't2_name') return '楼栋';
    if (key === 'm0_0' && id === '7.2.8') return '气候分区';
    var gm = key.match(/^g724_(g\d+)_(.+)$/);
    if (gm) {
      if (gm[2] === 'name') return '新增负荷表（' + gm[1] + '）· 楼栋';
      return '新增负荷表（' + gm[1] + '）· ' + recFieldLabel(id, 't3_' + gm[2]);
    }
    gm = key.match(/^g728_(g\d+)_(.+)$/);
    if (gm) {
      if (gm[2] === 'name') return '新增能耗表（' + gm[1] + '）· 楼栋';
      if (gm[2] === 'pct') return '新增能耗表（' + gm[1] + '）· 建筑能耗降低幅度';
      return '新增能耗表（' + gm[1] + '）· ' + recFieldLabel(id, 't2_' + gm[2]);
    }
    var mt = key.match(/^t(\d+)_([^_]+)_(\d+)_(\d+)(?:_(.+))?$/);
    if (mt) {
      var bi = +mt[1], rid = mt[2], col = +mt[3], opt = mt[5] || '';
      var b = c && c.ev && c.ev[bi];
      if (b && b.t === 'tb') {
        var rcells = recRowCells(b, rid, st, bi);
        var cell = recCellAtCol(rcells, col);
        var rowLab = rid === 'H' ? '' : recRowLabel(rcells);
        var colLab = recHeadColText(b, col);
        var optLab = '';
        if (opt && cell) {
          if (cell.items && /^\d+$/.test(opt) && cell.items[+opt] != null) optLab = String(cell.items[+opt]);
          else if (/^x\d+$/.test(opt)) optLab = '填空项 ' + (+opt.slice(1) + 1);
        }
        var parts = [];
        if (rowLab) parts.push(rowLab);
        if (colLab && colLab !== rowLab) parts.push(colLab);
        if (optLab) parts.push(optLab);
        if (parts.length) return parts.join(' / ');
      }
    }
    var mo = key.match(/^o(\d+)_(\d+)(?:_t)?$/);
    if (mo && c && c.ev && c.ev[+mo[1]] && c.ev[+mo[1]].items) {
      var it = c.ev[+mo[1]].items[+mo[2]];
      return (/^o\d+_\d+_t$/.test(key) ? '其他填写：' : '选项：') + (it != null ? String(it) : mo[2]);
    }
    var mm = key.match(/^m(\d+)_(\d+)$/);
    if (mm && c && c.ev && c.ev[+mm[1]]) {
      var blk = c.ev[+mm[1]], lab = recMixLabel(blk, +mm[2]);
      if (lab) return '填写：' + lab;
    }
    var mc = key.match(/^mc(\d+)_(\d+)$/);
    if (mc && c && c.ev && c.ev[+mc[1]]) {
      var lab2 = recMixCbLabel(c.ev[+mc[1]], +mc[2]);
      if (lab2) return '勾选：' + lab2;
    }
    if (/^n\d+$/.test(key)) return '简要说明';
    if (mt) {
      var b0 = c && c.ev && c.ev[+mt[1]], lab0 = '表 ' + (+mt[1] + 1) + ' · 第 ' + (+mt[3] + 1) + ' 列';
      if (b0 && b0.t === 'tb') lab0 = '表 ' + (+mt[1] + 1) + ' · ' + recHeadColText(b0, +mt[3]) + ' / 行 ' + mt[2];
      return lab0;
    }
    return __app.impFieldLabel(id, key, {});
  }
  function recFieldQuoteIdx(rec, raw, meta, quote) {
    var q = recClip(String(quote == null ? '' : quote).replace(/\s+/g, ' ').trim(), 160);
    if (!q) return -1;
    if (!Array.isArray(rec.quotes)) rec.quotes = [];
    for (var i = 0; i < rec.quotes.length; i++) if (rec.quotes[i] && rec.quotes[i].t === q) return i;
    if (rec.quotes.length >= 60) return -1;
    raw = String(raw || '');
    var p = 0, at = raw.indexOf(q);
    if (at >= 0) p = recProvPageAt(raw, meta, at);
    else {
      /* 原文换行/制表符和引用里的空格不一致时，按“原位置映射”再找一次，避免按比例估算把页码算偏 */
      var mapAt = function (dropAll) {
        var s = '', idx = [], last = '';
        for (var i = 0; i < raw.length; i++) {
          var ch = raw.charAt(i);
          if (/\s/.test(ch)) {
            if (dropAll) continue;
            while (i + 1 < raw.length && /\s/.test(raw.charAt(i + 1))) i++;
            ch = ' ';
            if (!s || last === ' ') continue;
          }
          s += ch; idx.push(i); last = ch;
        }
        return { s: s, idx: idx };
      };
      var q1 = q.replace(/\s+/g, ' ').trim();
      var m1 = mapAt(false), at1 = m1.s.indexOf(q1);
      if (at1 >= 0) p = recProvPageAt(raw, meta, m1.idx[at1] || 0);
      else {
        var sq = q.replace(/\s+/g, ''), m2 = mapAt(true), at2 = m2.s.indexOf(sq);
        if (at2 >= 0) p = recProvPageAt(raw, meta, m2.idx[at2] || 0);
        else p = 0;
      }
    }
    rec.quotes.push({ p: p, t: q });
    return rec.quotes.length - 1;
  }
  function recFieldRecord(id, st, rec, beforeF, raw, meta, eviMap, mode) {
    var afterF = recFieldSnapshot(id), keys = {}, changed = 0;
    Object.keys(beforeF || {}).forEach(function (k) { keys[k] = 1; });
    Object.keys(afterF).forEach(function (k) { keys[k] = 1; });
    var rf = (st.recField && typeof st.recField === 'object' && !Array.isArray(st.recField)) ? st.recField : (st.recField = {});
    Object.keys(keys).forEach(function (k) {
      var oldV = (beforeF && beforeF[k] != null) ? beforeF[k] : '';
      var newV = afterF[k] != null ? afterF[k] : '';
      if (newV === oldV || newV === '') return;
      var inf = eviMap && eviMap[k] ? eviMap[k] : null;
      var src = inf && inf.s ? String(inf.s) : '';
      if (['doc', 'calc', 'std', 'fill', 'rule', 'model'].indexOf(src) < 0) src = '';
      var by = inf && inf.by ? recClip(String(inf.by), 220) : '';
      var scoreM = k.match(/^s:(\d+)$/);
      if (!src) {
        if (k === 'v') { src = 'rule'; by = by || '按识别结果更新控制项判定'; }
        else if (k === 'q') { src = 'calc'; by = by || '手选得分按识别内容调整'; }
        else if (scoreM) { src = 'calc'; by = by || (__app.scoreSlotName(id, +scoreM[1]) + '按识别内容自动计算/判定'); }
        else if (mode === 'model') src = 'model';
        else src = 'rule';
      }
      if (scoreM && !by) by = __app.scoreSlotName(id, +scoreM[1]) + '按识别内容自动计算/判定';
      var qidx = -1;
      if (inf && inf.q) qidx = recFieldQuoteIdx(rec, raw, meta, inf.q);
      var dep = [];
      if (inf && inf.dep) {
        if (Array.isArray(inf.dep)) dep = inf.dep;
        else dep = [inf.dep];
        dep = dep.filter(function (x) { return x != null && String(x).trim(); }).slice(0, 8).map(function (x) { return String(x).trim(); });
      }
      var f = { b: rec.bid || '', v: newV, s: src, n: recClip(recFieldLabel(id, k), 100) };
      if (qidx >= 0) f.q = qidx;
      if (by) f.by = by;
      if (dep.length) f.dep = dep;
      rf[k] = f;
      changed++;
    });
    var fkeys = Object.keys(rf);
    while (fkeys.length > 400) { delete rf[fkeys.shift()]; }
    if (!fkeys.length) { try { delete st.recField; } catch (e) { } }
    return changed;
  }
  var REC_BID_SEQ = 0;
  function recProvAdd(ids, before, opts) {
    if (!__app.S || !__app.S.c) return 0;
    opts = opts || {};
    var basis = [];
    var pushBasis = function (arr) {
      (arr || []).forEach(function (x) {
        if (basis.length >= 8) return;
        var s = recClip(x, 180);
        if (s && basis.indexOf(s) < 0) basis.push(s);
      });
    };
    pushBasis(opts.done);
    pushBasis(opts.fails);
    var note = recClip(opts.note || '', 700);
    var src = recProvExtract(opts.text || '', opts.meta || {}, basis.length ? basis : [note]);
    var name = recClip(opts.name || '文件', 180).replace(/（模型）$/, '');
    var mode = (opts.mode === 'model' || /（模型）$/.test(String(opts.name || '')) || (opts.meta && opts.meta.kind === 'ai')) ? 'model' : 'local';
    var count = Math.max(0, parseInt(opts.count, 10) || 0);
    var now = Date.now();
    var bid = 'b' + now.toString(36) + (++REC_BID_SEQ).toString(36);
    var added = 0;
    (ids || []).forEach(function (id) {
      var st = __app.S.c[id];
      if (!st || typeof st !== 'object') return;
      var d = recDataSig(id), s = recScoreSig(id);
      if (before && before[id] && d === before[id].d && s === before[id].s) return;
      var rec = {
        bid: bid, time: now, name: name, mode: mode, kind: src.kind,
        page: src.page, pages: src.pages,
        excerpt: src.excerpt, basis: basis.slice(), quotes: [], note: note, count: count,
        snapData: d, snapScore: s
      };
      recFieldRecord(id, st, rec, before && before[id] && before[id].f, opts.text || '', opts.meta || {},
        (opts.evi && opts.evi[id]) || null, mode);
      if (!Array.isArray(st.recProv)) st.recProv = [];
      st.recProv.unshift(rec);
      if (st.recProv.length > REC_PROV_MAX) st.recProv.length = REC_PROV_MAX;
      added++;
    });
    return added;
  }
  function recProvTime(ts) {
    var n = +ts || 0;
    if (!n) return '—';
    var d = new Date(n);
    function p2(v) { return (v < 10 ? '0' : '') + v; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function recProvPageLabel(rec) {
    if (!rec) return '—';
    if (+rec.page > 0) return '第 ' + rec.page + ' 页' + (+rec.pages > 0 ? '（共 ' + rec.pages + ' 页）' : '');
    if (rec.kind === 'ocr' || rec.kind === 'image') return '图片 OCR（无页码）';
    if (rec.kind === 'xlsx' || rec.kind === 'xls' || rec.kind === 'csv' || rec.kind === 'et') return '表格（无固定页码）';
    return '未定位页码';
  }
  var REC_SRC_LABEL = { doc: '原文识别', calc: '规则计算', std: '规范查表', fill: '自动补全', rule: '规则写入', model: '模型识别' };
  function recFieldValDisp(v, max) {
    var s = String(v == null ? '' : v);
    if (s === '') return '（空）';
    return recClip(s.replace(/\s+/g, ' '), max || 70);
  }
  function recFieldCurHTML(cur, init, max) {
    var ch = cur !== init; max = max || 70;
    var h = '<span class="prov-fcv">' + __app.esc(recFieldValDisp(cur, max)) + '</span>';
    if (ch) h += '<div class="prov-finit">识别初值：' + __app.esc(recFieldValDisp(init, max)) + '</div>';
    return h;
  }
  function recFieldSearchBatch(st, bid) {
    if (!bid || !st || !Array.isArray(st.recProv)) return null;
    for (var i = 0; i < st.recProv.length; i++) if (st.recProv[i] && st.recProv[i].bid === bid) return st.recProv[i];
    return null;
  }
  function recFieldTableHTML(id, st) {
    var rf = st && st.recField;
    if (!rf || typeof rf !== 'object') return '';
    var keys = Object.keys(rf);
    if (!keys.length) return '';
    var rows = [], modN = 0, shown = 0, snapNow = recFieldSnapshot(id);
    keys.forEach(function (k) {
      var f = rf[k];
      if (!f || typeof f !== 'object') return;
      var cur = snapNow[k] == null ? '' : snapNow[k], init = String(f.v == null ? '' : f.v);
      var ch = cur !== init;
      if (ch) modN++;
      if (shown >= 200) return;
      shown++;
      var rec = recFieldSearchBatch(st, f.b);
      var src = REC_SRC_LABEL[f.s] ? f.s : 'rule';
      var srcLab = REC_SRC_LABEL[src] || '规则写入';
      var batchTxt = rec ? (rec.name || '文件') : '来源批次已过期';
      var qe = null;
      if (f.q != null && rec && Array.isArray(rec.quotes) && rec.quotes[+f.q]) qe = rec.quotes[+f.q];
      var pageTxt = '';
      if (qe) pageTxt = (+qe.p > 0 ? '原文第 ' + qe.p + ' 页' : '原文页码未定位');
      else if (rec) pageTxt = '批次定位 ' + recProvPageLabel(rec);
      else pageTxt = '仅保留字段初值';
      var eviH = '';
      if (qe && qe.t) eviH += '<div class="prov-fquote">“' + __app.esc(qe.t) + '”</div>';
      if (f.by) eviH += '<div class="prov-fbasis">依据：' + __app.esc(f.by) + '</div>';
      if (Array.isArray(f.dep) && f.dep.length) {
        var depLabs = f.dep.slice(0, 6).map(function (dk) {
          var lab = '';
          try { lab = recFieldLabel(id, dk); } catch (e) { lab = ''; }
          return lab || dk;
        });
        eviH += '<div class="prov-fdep">依赖：' + __app.esc(recClip(depLabs.join('、'), 100)) + '</div>';
      }
      if (!eviH) {
        eviH = '<div class="prov-fnone">' + (src === 'rule' || src === 'model'
          ? '本次识别写入，未定位到单字段原文；可查看下方批次片段'
          : '未定位到单字段原文；可查看下方批次片段') + '</div>';
      }
      var grp = src === 'doc' ? 'doc' : ((src === 'calc' || src === 'std') ? 'calcstd' : 'other');
      var lab = String(f.n == null ? k : f.n);
      rows.push('<tr class="prov-frow' + (ch ? ' prov-fchanged' : '') + '" data-prov-fk="' + __app.esc(k) +
        '" data-prov-v="' + __app.esc(init) + '" data-prov-fsrc="' + __app.esc(src) +
        '" data-prov-fgrp="' + grp + '" data-prov-fmod="' + (ch ? '1' : '0') + '">' +
        '<td class="prov-flabel"><span>' + __app.esc(lab) + '</span></td>' +
        '<td class="prov-fcur" data-prov-fcur>' + recFieldCurHTML(cur, init, 70) + '</td>' +
        '<td class="prov-fsrcCell"><span class="prov-fsrc s-' + __app.esc(src) + '">' + __app.esc(srcLab) + '</span>' +
        '<div class="prov-fbatch" title="' + __app.esc(batchTxt + ' · ' + pageTxt) + '">' + __app.esc(batchTxt) + ' · ' + __app.esc(pageTxt) + '</div></td>' +
        '<td class="prov-fevi">' + eviH + '</td></tr>');
    });
    if (!rows.length) return '';
    var more = keys.length > shown ? '<div class="prov-fmore">另有 ' + (keys.length - shown) + ' 个字段未展开显示</div>' : '';
    return '<div class="prov-fields">' +
      '<div class="prov-fhead"><b>字段来源</b><span class="prov-fstat">共 ' + keys.length + ' 个字段' +
      (modN ? ' · <em>' + modN + ' 项识别后已修改</em>' : ' · 均与识别时一致') + '</span></div>' +
      '<div class="prov-ffilter">' +
      '<button type="button" class="prov-fbtn on" data-prov-filter="all">全部 ' + keys.length + '</button>' +
      '<button type="button" class="prov-fbtn" data-prov-filter="doc">原文</button>' +
      '<button type="button" class="prov-fbtn" data-prov-filter="calcstd">计算 / 规范</button>' +
      '<button type="button" class="prov-fbtn" data-prov-filter="mod">已修改 ' + modN + '</button>' +
      '</div>' +
      '<div class="prov-fwrap"><table class="prov-ftable"><thead><tr>' +
      '<th>字段</th><th>当前值</th><th>来源</th><th>原文 / 依据</th>' +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' + more + '</div>';
  }
  function recProvPanel(id, st) {
    if (!st || !Array.isArray(st.recProv) || !st.recProv.length) return '';
    var curD = recDataSig(id), curS = recScoreSig(id);
    var rows = st.recProv.map(function (rec, idx) {
      var modTxt = idx === 0
        ? (curD !== rec.snapData ? '数据识别后已人工修改' : '数据与识别时一致')
        : '历史记录';
      var modCls = idx === 0 && curD !== rec.snapData ? ' prov-mod changed' : ' prov-mod';
      var scoreTxt = idx === 0
        ? (curS !== rec.snapScore ? '得分/判定识别后已修改' : '得分/判定与识别时一致')
        : '';
      var basisHtml = '';
      if (rec.basis && rec.basis.length) {
        basisHtml = '<div class="prov-sub">自动计算依据</div><ul class="prov-basis">' +
          rec.basis.map(function (x) { return '<li>' + __app.esc(x) + '</li>'; }).join('') + '</ul>';
      }
      if (rec.note) basisHtml += '<div class="prov-note">' + __app.esc(rec.note) + '</div>';
      return '<div class="prov-item">' +
        '<div class="prov-hd"><b>' + __app.esc(rec.name || '文件') + '</b>' +
        '<span class="prov-kind ' + (rec.mode === 'model' ? 'model' : 'local') + '">' +
        (rec.mode === 'model' ? '模型识别' : '本地规则') + '</span>' +
        '<span class="prov-time">' + __app.esc(recProvTime(rec.time)) + '</span></div>' +
        '<div class="prov-meta"><span>页码：' + __app.esc(recProvPageLabel(rec)) + '</span>' +
        (rec.count ? '<span>写入 ' + rec.count + ' 项</span>' : '') +
        '<span class="' + modCls.trim() + '"' + (idx === 0 ? ' data-prov-d="1"' : '') + '>' + modTxt + '</span>' +
        (scoreTxt ? '<span class="' + (idx === 0 && curS !== rec.snapScore ? 'prov-mod changed' : 'prov-mod') + '"' + (idx === 0 ? ' data-prov-s="1"' : '') + '>' + scoreTxt + '</span>' : '') +
        '</div>' +
        (rec.excerpt ? '<div class="prov-sub">原文片段</div><div class="prov-ex">' + __app.esc(rec.excerpt) + '</div>' : '') +
        basisHtml +
        '</div>';
    }).join('');
    var fieldHtml = recFieldTableHTML(id, st);
    var fieldN = fieldHtml ? Object.keys(st.recField || {}).length : 0;
    return '<details class="prov no-print" data-prov="' + __app.esc(id) + '">' +
      '<summary>识别来源 <span class="prov-count">' + st.recProv.length + ' 条记录' +
      (fieldN ? ' · ' + fieldN + ' 个字段' : '') + '</span></summary>' +
      '<div class="prov-body">' + fieldHtml + rows + '</div></details>';
  }
  /* 用户改数据/得分后，不必重绘整页也能把“识别后是否已修改”更新过来 */
  function refreshProvStatus() {
    if (typeof __app.CUR === 'undefined' || __app.CUR.page !== 'clause' || !__app.CUR.id) return;
    if (!__app.S || !__app.S.c) return;
    var box = document.querySelector('.prov[data-prov="' + __app.CUR.id + '"]');
    var st = __app.S.c[__app.CUR.id];
    if (!box || !st || !Array.isArray(st.recProv) || !st.recProv.length) return;
    var rec = st.recProv[0];
    var dEl = box.querySelector('[data-prov-d]');
    if (dEl) {
      var dCh = recDataSig(__app.CUR.id) !== rec.snapData;
      dEl.textContent = dCh ? '数据识别后已人工修改' : '数据与识别时一致';
      dEl.className = 'prov-mod' + (dCh ? ' changed' : '');
    }
    var sEl = box.querySelector('[data-prov-s]');
    if (sEl) {
      var sCh = recScoreSig(__app.CUR.id) !== rec.snapScore;
      sEl.textContent = sCh ? '得分/判定识别后已修改' : '得分/判定与识别时一致';
      sEl.className = 'prov-mod' + (sCh ? ' changed' : '');
    }
    var rows = box.querySelectorAll('.prov-frow');
    var modN = 0, curSnap = recFieldSnapshot(__app.CUR.id);
    var activeBtn = box.querySelector('.prov-fbtn.on');
    var flt = activeBtn ? activeBtn.getAttribute('data-prov-filter') : 'all';
    Array.prototype.forEach.call(rows, function (tr) {
      var fk = tr.getAttribute('data-prov-fk') || '';
      var init = tr.getAttribute('data-prov-v') || '';
      var cur = curSnap[fk] == null ? '' : curSnap[fk];
      var ch = cur !== init;
      if (ch) modN++;
      tr.classList.toggle('prov-fchanged', ch);
      tr.setAttribute('data-prov-fmod', ch ? '1' : '0');
      var cEl = tr.querySelector('[data-prov-fcur]');
      if (cEl) cEl.innerHTML = recFieldCurHTML(cur, init, 70);
      var grp = tr.getAttribute('data-prov-fgrp') || '';
      tr.hidden = !(flt === 'all' || (flt === 'doc' && grp === 'doc') || (flt === 'calcstd' && grp === 'calcstd') || (flt === 'mod' && ch));
    });
    var stat = box.querySelector('.prov-fstat');
    if (stat) stat.innerHTML = '共 ' + rows.length + ' 个字段' + (modN ? ' · <em>' + modN + ' 项识别后已修改</em>' : ' · 均与识别时一致');
    var modBtn = box.querySelector('.prov-fbtn[data-prov-filter="mod"]');
    if (modBtn) modBtn.textContent = '已修改 ' + modN;
  }
  function mtHasData(st) {
    var mt = st && st.mt;
    if (!mt || typeof mt !== 'object') return false;
    return Object.keys(mt).some(function (k) { return !!mt[k] && String(mt[k]).trim() !== ''; });
  }
  function attHasData(st) {
    var att = st && st.att;
    if (!Array.isArray(att)) return false;
    return att.some(function (row) {
      return Array.isArray(row) && row.some(function (v) { return String(v == null ? '' : v).trim() !== ''; });
    });
  }
  function t711Checked(v) {
    return v === true || v === 1 || v === '1' || String(v == null ? '' : v).trim() === '√';
  }
  /* 7.1.1 纯检查：参数值与表内「是否满足」/控制项状态是否矛盾（不修改状态） */
  function t711DataIssue(st) {
    if (!st || !st.ev) return '';
    var ev = st.ev, badChecked = 0, okUnchecked = 0, badCtl = 0, anyBadRow = false;
    for (var ri = 1; ri <= 20; ri++) {
      var origR = ri <= 6 ? ri : ri + 1;
      var refRaw = ev['t4_' + ri + '_8_1'];
      var ref = parseFloat(refRaw);
      var refOk = refRaw != null && String(refRaw).trim() !== '' && String(refRaw).trim() !== '/' && isFinite(ref);
      if (!refOk) continue;
      var any = false, allOk = true;
      for (var c = 5; c <= 7; c++) {
        var raw = ev['t4_' + ri + '_' + c + '_1'];
        if (raw == null || String(raw).trim() === '' || String(raw).trim() === '/') continue;
        var a = parseFloat(raw);
        if (!isFinite(a)) continue;
        any = true;
        var ok = origR >= 20 ? a >= ref : a <= ref;
        if (!ok) allOk = false;
      }
      if (!any) continue;
      var ck = t711Checked(ev['t4_' + ri + '_9_1']);
      if (!allOk) {
        anyBadRow = true;
        if (ck) badChecked++;
      } else if (!ck) {
        okUnchecked++;
      }
    }
    if (anyBadRow && st.v === 'y') badCtl = 1;
    var msg = [];
    if (badChecked) msg.push('有 ' + badChecked + ' 行参数不满足限值但「是否满足」仍勾选');
    else if (badCtl) msg.push('参数存在不满足限值的行，但控制项仍为「达标」');
    if (okUnchecked) msg.push('有 ' + okUnchecked + ' 行参数已满足限值但「是否满足」未勾选');
    return msg.join('；');
  }

  /* 控制项状态：'y' 达标 / 'n' 不达标 / 'u' 待确认（默认；旧 ok:false 兼容为不达标，
     旧 ok:true 只是历史自动默认值，不再当作已确认） */
  function ctlVal(id) {
    var st = __app.cs(id);
    if (st.v === 'n' || st.v === 'y') return st.v;
    if (st.ok === false) return 'n';
    return 'u';
  }

  function chapterStat(code, scoreFn) {
    var scOf = typeof scoreFn === 'function' ? scoreFn : clauseScore;
    var ch = __app.CHMAP[code], earned = 0, ctl = 0, ctlOK = 0, ctlN = 0, ctlPending = 0, filled = 0, cnt = 0;
    __app.CS.forEach(function (c) {
      if (c.ch !== code) return;
      cnt++;
      if (c.type === 'control') {
        ctl++;
        var cv = ctlVal(c.id);
        if (cv === 'y') ctlOK++;
        else if (cv === 'n') ctlN++;
        else ctlPending++;
        if (cv === 'y' || cv === 'n') filled++;
      } else if (c.type === 'note' || c.preNo) { /* 一般规定/预评价不计分不参与填写进度 */ }
      else { var sc = scOf(c.id); earned += sc; if (sc > 0 || clauseRaw(c.id) > 0) filled++; }
    });
    if (code === '9') earned = Math.min(earned, 100);
    return { earned: __app.r1(earned), full: ch.eff, ctl: ctl, ctlOK: ctlOK, ctlN: ctlN, ctlPending: ctlPending, filled: filled, cnt: cnt };
  }
  function totals(scoreFn) {
    var scOf = typeof scoreFn === 'function' ? scoreFn : clauseScore;
    var t = { 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 }, ctl = 0, ctlOK = 0, ctlN = 0, ctlPending = 0;
    __app.CS.forEach(function (c) {
      if (c.type === 'control') {
        ctl++;
        var cv = ctlVal(c.id);
        if (cv === 'y') ctlOK++;
        else if (cv === 'n') ctlN++;
        else ctlPending++;
      } else t[c.ch] += scOf(c.id);
    });
    t[9] = Math.min(t[9], 100);
    var allCtl = ctlOK === ctl;
    /* 控制项没有全部达标时 Q0 不能按 400 计，否则 Q 会虚高；这与表 2 的 Q0 写法保持一致。 */
    var qRaw = ((allCtl ? 400 : 0) + t[4] + t[5] + t[6] + t[7] + t[8] + t[9]) / 10;
    /* 总分保留一位小数，星级和页面/导出表都按这个显示值判定，避免 59.5 显示成 60 却没有星。 */
    var q = Math.round(qRaw * 10) / 10;
    var fails = [];
    ['4', '5', '6', '7', '8'].forEach(function (k) {
      var need = __app.CHMAP[k].eff * 0.3;
      if (t[k] + 1e-9 < need) fails.push(__app.CHMAP[k].name + '需≥' + __app.r1(need) + '（实得' + __app.r1(t[k]) + '）');
    });
    var star = q >= 85 ? 3 : q >= 70 ? 2 : q >= 60 ? 1 : 0;
    return {
      t: t, q: q, star: star, finalStar: (allCtl && !fails.length) ? star : 0,
      ctl: ctl, ctlOK: ctlOK, ctlN: ctlN, ctlPending: ctlPending, allCtl: allCtl, fails: fails,
      scoreSum: __app.r1(t[4] + t[5] + t[6] + t[7] + t[8] + t[9])
    };
  }
  function filledCount() {
    var n = 0;
    __app.CS.forEach(function (c) {
      if (c.type === 'control') {
        var cv = ctlVal(c.id);
        if (cv === 'y' || cv === 'n') n++;
      }
      else if (c.preNo || c.type === 'note') { /* 不计入填写进度 */ }
      else {
        var st = __app.cs(c.id);
        if (clauseScore(c.id) > 0 || clauseRaw(c.id) > 0 ||
          (st && st.q !== '' && st.q != null && qLegal(c, st.q) != null) ||
          (st && clauseHasActiveDetail(c, st))) n++;
      }
    });
    return n;
  }
  /* 首页填写进度细分：评分项区分已得分 / 已评价 0 分 / 未填写 / 不参评；
     控制项单独统计，一般规定与预评价阶段不计分条文不混入评分项分母。 */
  function progressStats() {
    var out = { scored: 0, zero: 0, unfilled: 0, na: 0, scoringTotal: 0,
      controls: 0, ctlOK: 0, ctlPending: 0, ctlN: 0, notes: 0 };
    __app.CS.forEach(function (c) {
      if (c.type === 'control') {
        out.controls++;
        var cv = ctlVal(c.id);
        if (cv === 'y') out.ctlOK++;
        else if (cv === 'n') out.ctlN++;
        else out.ctlPending++;
        return;
      }
      if (c.type === 'note') { out.notes++; return; }
      if (c.preNo) { out.na++; return; }
      out.scoringTotal++;
      var st = __app.cs(c.id);
      var positive = clauseScore(c.id) > 0;
      var evaluated = positive ||
        (st && st.q !== '' && st.q != null && qLegal(c, st.q) != null) ||
        (st && clauseHasActiveDetail(c, st));
      if (!evaluated) out.unfilled++;
      else if (positive) out.scored++;
      else out.zero++;
    });
    return out;
  }
  function fillableCount() {
    return __app.CS.filter(function (c) {
      return c.type === 'control' || (c.type !== 'note' && !c.preNo);
    }).length;
  }
  var STARNAME = ['', '一星级', '二星级', '三星级'];
  var GRADE_RANK = { '基本级': 0, '一星级': 1, '二星级': 2, '三星级': 3 };
  /* 按当前数据可评定的等级（单一来源，供需给首页提示和导出前检查共用）：
     控制项未全部确认或存在不达标时暂不能评定；全部达标后按星级计算结果，
     未达到星级分数/门槛时按基本级。 */
  function calcGradeInfo(T) {
    T = T || totals();
    var why = [];
    if (T.ctlPending > 0) why.push('还有 ' + T.ctlPending + ' 条控制项待确认');
    if (T.ctlN > 0) why.push('有 ' + T.ctlN + ' 条控制项不达标');
    if (why.length) return { valid: false, rank: null, label: '', reason: why.join('，') };
    var label = T.finalStar ? STARNAME[T.finalStar] : '基本级';
    var reason = '';
    if (!T.finalStar) {
      reason = (T.fails && T.fails.length)
        ? '控制项全部达标，但 30% 门槛未满足，仅达到基本级'
        : '控制项全部达标，当前得分未达到一星级门槛，仅达到基本级';
    }
    return { valid: true, rank: T.finalStar || 0, label: label, reason: reason };
  }
  function gradeHintHTML(T) {
    var gi = calcGradeInfo(T || totals());
    var lv = String((__app.S.project && __app.S.project.level) || '').trim();
    if (!gi.valid) {
      return '<span class="grade-hint-item warn">暂不能评定：' + __app.esc(gi.reason) +
        (lv ? '（当前填写：' + __app.esc(lv) + '）' : '') + '</span>';
    }
    if (lv === gi.label) {
      return '<span class="grade-hint-item ok">按当前数据：' + __app.esc(gi.label) + '（与填写一致）</span>';
    }
    var lr = GRADE_RANK[lv];
    var up = lr != null && lr > gi.rank;
    var msg;
    if (!lv) msg = '按当前数据：' + gi.label + '（Q=' + T.q + '）';
    else if (up) msg = '填写等级高于按当前数据可达到的等级：' + gi.label + '（Q=' + T.q + '）';
    else msg = '按当前数据已达到：' + gi.label + '（Q=' + T.q + '）';
    return '<span class="grade-hint-item ' + (up ? 'bad' : 'warn') + '">' + __app.esc(msg) + '</span>' +
      '<button type="button" class="btn sm accent grade-sync" data-sync-level="1">采用' + __app.esc(gi.label) + '</button>';
  }
  function refreshGradeHint() {
    var box = document.getElementById('gradeHint');
    if (!box) return;
    var T = totals();
    box.innerHTML = gradeHintHTML(T);
  }
  function syncDeclaredLevel() {
    var gi = calcGradeInfo(totals());
    if (!gi.valid) { __app.toast('当前数据暂不能评定等级：' + gi.reason); return false; }
    __app.S.project = __app.S.project || {};
    __app.S.project.level = gi.label;
    __app.save();
    var sel = document.querySelector('#view [data-p="level"]');
    if (sel) sel.value = gi.label;
    refreshGradeHint();
    __app.toast('已采用计算等级：' + gi.label);
    return true;
  }
    return {
      rowMax: rowMax, clauseCap: clauseCap, bt528Pick: bt528Pick, bt528On: bt528On, rowHid: rowHid, tblGroupHeads: tblGroupHeads, grpMaxAt: grpMaxAt, normScores: normScores,
      SPECIAL: SPECIAL, RANGE_ROWS: RANGE_ROWS, PRE_COND: PRE_COND, preCondHTML: preCondHTML, preCondSync: preCondSync, preCondSet: preCondSet, groupValsOf: groupValsOf, clauseGroupVals: clauseGroupVals,
      tabScoreSet: tabScoreSet, exclOfVals: exclOfVals, sumCapType: sumCapType, rowBtClause: rowBtClause, valsOfType: valsOfType, clauseExclusive: clauseExclusive,
      tblWant: tblWant, scoreSetOfTable: scoreSetOfTable, clauseScoreSet: clauseScoreSet, clauseRaw: clauseRaw, qLegal: qLegal, scoreResolve: scoreResolve,
      scoreUseQ: scoreUseQ, clauseScore: clauseScore, clauseAuto: clauseAuto, clauseExportScore: clauseExportScore, autoFillByChecks: autoFillByChecks, qWarn: qWarn, qWarnFromState: qWarnFromState,
      rowSelState: rowSelState, rowSelTitle: rowSelTitle, evHasInput: evHasInput, rowVisibleForType: rowVisibleForType, clauseHasActiveDetail: clauseHasActiveDetail, evHasScoreInput: evHasScoreInput,
      chHasScore: chHasScore, below30: below30, t711RowEval: t711RowEval, t711RowFailText: t711RowFailText, T711_ROW_LABELS: T711_ROW_LABELS, t711RowLabel: t711RowLabel,
      t711FailItems: t711FailItems, t711FailSummary: t711FailSummary, t711FailBannerInner: t711FailBannerInner, t711RefreshFailBox: t711RefreshFailBox, t711LocateCell: t711LocateCell, locatePrecheckAnchor: locatePrecheckAnchor,
      t711MarkRow: t711MarkRow, recLinkIds: recLinkIds, recDataSig: recDataSig, recScoreSig: recScoreSig, recSnapBefore: recSnapBefore, recCommit: recCommit,
      recSnapAfter: recSnapAfter, recClearSnap: recClearSnap, REC_PROV_MAX: REC_PROV_MAX, recClip: recClip, recProvPageAt: recProvPageAt, recProvExtract: recProvExtract,
      recEviWrap: recEviWrap, recEviEnv: recEviEnv, recValText: recValText, recFieldSnapshot: recFieldSnapshot, recHeadColText: recHeadColText, recCellAtCol: recCellAtCol,
      recRowCells: recRowCells, recRowLabel: recRowLabel, recMixLabel: recMixLabel, recMixCbLabel: recMixCbLabel, recFieldLabel: recFieldLabel, recFieldQuoteIdx: recFieldQuoteIdx,
      recFieldRecord: recFieldRecord, REC_BID_SEQ: REC_BID_SEQ, recProvAdd: recProvAdd, recProvTime: recProvTime, recProvPageLabel: recProvPageLabel, REC_SRC_LABEL: REC_SRC_LABEL,
      recFieldValDisp: recFieldValDisp, recFieldCurHTML: recFieldCurHTML, recFieldSearchBatch: recFieldSearchBatch, recFieldTableHTML: recFieldTableHTML, recProvPanel: recProvPanel, refreshProvStatus: refreshProvStatus,
      mtHasData: mtHasData, attHasData: attHasData, t711Checked: t711Checked, t711DataIssue: t711DataIssue, ctlVal: ctlVal, chapterStat: chapterStat,
      totals: totals, filledCount: filledCount, fillableCount: fillableCount, progressStats: progressStats, STARNAME: STARNAME, GRADE_RANK: GRADE_RANK, calcGradeInfo: calcGradeInfo,
      gradeHintHTML: gradeHintHTML, refreshGradeHint: refreshGradeHint, syncDeclaredLevel: syncDeclaredLevel
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
