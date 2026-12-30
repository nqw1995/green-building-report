/* 条文搜索（Ctrl+F）与 7.2.15 评分表展示（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppSearchTables = function (rawEnv) {
    var env = rawEnv || {};
    var state = env.state || {};
    var getState = env.getState || function () { return {}; };
    var PRE_COND = env.PRE_COND, SPECIAL = env.SPECIAL, RANGE_ROWS = env.RANGE_ROWS;
    var BY = env.BY, CHMAP = env.CHMAP, CS = env.CS, btOK = env.btOK, btWant = env.btWant, clauseAuto = env.clauseAuto;
    var clauseCap = env.clauseCap, cs = env.cs, esc = env.esc, go = env.go, grpMaxAt = env.grpMaxAt, num = env.num;
    var optsExclIdx = env.optsExclIdx, optsSingle = env.optsSingle, preCondHTML = env.preCondHTML, r1 = env.r1, refreshTopNav = env.refreshTopNav, rowBtClause = env.rowBtClause;
    var rowHid = env.rowHid, rowMax = env.rowMax, spanSum = env.spanSum, t715On = env.t715On, tblGroupHeads = env.tblGroupHeads, toast = env.toast;
    var view = env.view;
  /* ================= 条文搜索（Ctrl+F） ================= */

  function buildIndex() {
    if (state.idx) return state.idx;
    function addTableText(tb, segs) {
      if (!tb) return;
      if (tb.t) segs.push({ k: 'ev', s: tb.t });
      if (tb.title) segs.push({ k: 'ev', s: tb.title });
      (tb.h || []).forEach(function (cell) {
        if (cell && cell.v) segs.push({ k: 'ev', s: cell.v });
        (cell && cell.items || []).forEach(function (it) { if (it) segs.push({ k: 'ev', s: it }); });
        (cell && cell.parts || []).forEach(function (pt) { if (pt && pt.v) segs.push({ k: 'ev', s: pt.v }); });
      });
      (tb.r || []).forEach(function (row) {
        (row || []).forEach(function (cell) {
          if (cell && cell.v) segs.push({ k: 'ev', s: cell.v });
          (cell && cell.items || []).forEach(function (it) { if (it) segs.push({ k: 'ev', s: it }); });
          (cell && cell.parts || []).forEach(function (pt) { if (pt && pt.v) segs.push({ k: 'ev', s: pt.v }); });
        });
      });
    }
    var out = [];
    CS.forEach(function (c) {
      var segs = [];
      segs.push({ k: 'title', s: c.title || '' });
      (c.ev || []).forEach(function (b) {
        if (b.t === 'p') segs.push({ k: 'ev', s: b.v || '' });
        else if (b.t === 'mix') segs.push({ k: 'ev', s: (b.parts || []).map(function (x) { return x.v || ''; }).join('') });
        else if (b.t === 'opts') {
          if (b.q) segs.push({ k: 'ev', s: b.q });
          (b.items || []).forEach(function (it) { segs.push({ k: 'ev', s: it }); });
        } else if (b.t === 'tb') {
          (b.h || []).forEach(function (x) { if (x && x.v) segs.push({ k: 'ev', s: x.v }); });
          (b.r || []).forEach(function (row) {
            (row || []).forEach(function (cl) { if (cl && cl.v) segs.push({ k: 'ev', s: cl.v }); });
          });
          (b.more || []).forEach(function (tb) { addTableText(tb, segs); });
        }
      });
      (c.mt || []).forEach(function (m) { segs.push({ k: 'mt', s: (m.n || '') + ' ' + (m.r || '') }); });
      var st = c.st || {};
      (st.h || []).forEach(function (x) { if (x && x.v) segs.push({ k: 'st', s: x.v }); });
      (st.r || []).forEach(function (row) {
        (row || []).forEach(function (cl) {
          if (cl && cl.v && String(cl.v).replace(/[\d.\s]/g, '')) segs.push({ k: 'st', s: cl.v });
        });
      });
      (st.more || []).forEach(function (tb) { addTableText(tb, segs); });
      (c.more || []).forEach(function (tb) { addTableText(tb, segs); });
      (c.ex || []).forEach(function (t) { if (t) segs.push({ k: 'ex', s: String(t).replace(/<[^>]+>/g, '') }); });
      (c.exFormulas || []).forEach(function (f) {
        if (f && f.html) segs.push({ k: 'ex', s: String(f.html).replace(/<[^>]+>/g, '') + (f.no ? ' ' + f.no : '') });
      });
      (c.exFigures || []).forEach(function (f) {
        if (f && f.caption) segs.push({ k: 'ex', s: f.caption });
      });
      (c.exTables || []).forEach(function (tb) {
        if (!tb) return;
        function addCell(x) {
          var v = (x && typeof x === 'object') ? x.v : x;
          if (v != null && v !== '') segs.push({ k: 'ex', s: String(v) });
        }
        if (tb.caption) segs.push({ k: 'ex', s: tb.caption });
        (tb.head || []).forEach(addCell);
        (tb.headRows || []).forEach(function (row) { (row || []).forEach(addCell); });
        (tb.rows || []).forEach(function (row) { (row || []).forEach(addCell); });
        (tb.notes || []).forEach(addCell);
      });
      segs.push({ k: 'id', s: c.id });
      out.push({
        id: c.id, ch: c.ch, name: (CHMAP[c.ch] || {}).name || '',
        title: c.title || '', segs: segs,
        all: segs.map(function (x) { return x.s; }).join(' ').toLowerCase()
      });
    });
    state.idx = out;
    return out;
  }

  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function markSeg(txt, toks) {
    /* 在原文上切分命中段，再逐段 esc 拼接：先 esc 再替换会把 &lt; / &amp; 这类实体从中间切开，页面显示乱码 */
    var s = String(txt == null ? '' : txt);
    var list = (toks || []).filter(Boolean).map(function (t) { return String(t); })
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (t) { return escRe(t); });
    if (!list.length) return esc(s);
    var re = new RegExp('(?:' + list.join('|') + ')', 'gi');
    var out = '', last = 0, m;
    while ((m = re.exec(s))) {
      if (!m[0]) { re.lastIndex++; continue; }
      out += esc(s.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }

  function snippetFor(rec, toks) {
    var hits = [];
    rec.segs.forEach(function (sg) {
      var low = sg.s.toLowerCase();
      for (var i = 0; i < toks.length; i++) {
        if (toks[i] && low.indexOf(toks[i]) >= 0) { hits.push(sg); return; }
      }
    });
    var order = { ev: 0, st: 1, mt: 2, ex: 3, title: 4 };
    hits.sort(function (a, b) { return (order[a.k] || 9) - (order[b.k] || 9); });
    var best = hits[0];
    if (!best) return { txt: rec.title.slice(0, 80), kind: 'title' };
    var s = best.s, p = -1;
    toks.forEach(function (tk) {
      if (!tk) return;
      var q = s.toLowerCase().indexOf(tk);
      if (q >= 0 && (p < 0 || q < p)) p = q;
    });
    if (s.length <= 84) return { txt: s, kind: best.k };
    var a = Math.max(0, p - 26), b = Math.min(s.length, p + 58);
    return { txt: (a > 0 ? '…' : '') + s.slice(a, b) + (b < s.length ? '…' : ''), kind: best.k };
  }

  function doSearch(q) {
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    var res = [];
    buildIndex().forEach(function (rec) {
      var ok = true;
      for (var i = 0; i < toks.length; i++) if (rec.all.indexOf(toks[i]) < 0) { ok = false; break; }
      if (!ok) return;
      var rank = rec.id.toLowerCase().indexOf(toks[0]) === 0 ? 0 : 1;
      res.push({ rec: rec, rank: rank, sn: snippetFor(rec, toks) });
    });
    res.sort(function (a, b) { return a.rank - b.rank; });
    return res;
  }

  function emptyHint() {
    return '<div class="srch-empty">输入关键词搜索全部规范条文<br>' +
      '<span>可搜：条文号（如 4.1.6）、条文原文、评价要点、勾选项、证明材料要求</span><br>' +
      '<span>多个词用空格分隔，结果需同时包含（如「隔声 楼板」）</span></div>';
  }

  function openSearch() {
    var el = document.getElementById('srch');
    if (!el) return;
    el.hidden = false;
    document.body.classList.add('srch-open');
    var inp = document.getElementById('srchInput');
    inp.focus();
    inp.select();
    if (!inp.value) {
      document.getElementById('srchList').innerHTML = emptyHint();
      document.getElementById('srchCount').textContent = '';
    } else runSearch();
  }

  function closeSearch() {
    var el = document.getElementById('srch');
    if (!el || el.hidden) return;
    el.hidden = true;
    document.body.classList.remove('srch-open');
    state.active = -1;
  }

  function runSearch() {
    var q = document.getElementById('srchInput').value.trim();
    var list = document.getElementById('srchList');
    var cnt = document.getElementById('srchCount');
    if (!q) {
      list.innerHTML = emptyHint();
      cnt.textContent = '';
      state.rows = [];
      return;
    }
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    var res = doSearch(q);
    state.rows = res.slice(0, 80);
    state.active = state.rows.length ? 0 : -1;
    cnt.textContent = res.length ? res.length + ' 条结果' : '无结果';
    if (!res.length) {
      list.innerHTML = '<div class="srch-empty">未找到「' + esc(q) + '」<br><span>试试更短的关键词，或换用同义说法</span></div>';
      return;
    }
    var kindName = { title: '条文标题', ev: '评价要点', st: '得分评价内容', mt: '证明材料', ex: '条文说明' };
    list.innerHTML = state.rows.map(function (r, i) {
      var rec = r.rec;
      return '<a class="sr-i' + (i === 0 ? ' on' : '') + '" data-i="' + i + '">' +
        '<span class="sr-no">' + esc(rec.id) + '</span>' +
        '<span class="sr-tx"><b>' + markSeg(rec.title, toks) + '</b>' +
        '<i>' + esc(rec.name) + ' · ' + (kindName[r.sn.kind] || '条文内容') + '</i>' +
        '<em>' + markSeg(r.sn.txt, toks) + '</em></span>' +
        '<span class="sr-go">↵</span></a>';
    }).join('') + (res.length > 80 ? '<div class="srch-empty">仅显示前 80 条，请输入更精确的关键词</div>' : '');
  }

  function moveActive(d) {
    var items = [].slice.call(document.querySelectorAll('#srchList .sr-i'));
    if (!items.length) return;
    state.active = (state.active + d + items.length) % items.length;
    items.forEach(function (el, i) { el.classList.toggle('on', i === state.active); });
    if (items[state.active]) items[state.active].scrollIntoView({ block: 'nearest' });
  }

  function openHit(i) {
    var row = state.rows[i];
    if (!row) return;
    var q = document.getElementById('srchInput').value.trim();
    var kw = q.toLowerCase().split(/\s+/).filter(Boolean)[0] || '';
    state.hit = { id: row.rec.id, kw: kw };
    closeSearch();
    go('#/c/' + row.rec.ch + '/' + row.rec.id);
  }

  /* 进入条文页后定位到命中句并高亮 */
  function focusHit(kw) {
    state.hit = null;
    var cand = [].slice.call(view.querySelectorAll('.ev-p,.ev-h,.ev-sh,.opt-i,.tbl td'));
    var hit = null;
    for (var i = 0; i < cand.length; i++) {
      var t = (cand[i].textContent || '').toLowerCase();
      if (kw && t.indexOf(kw) >= 0) { hit = cand[i]; break; }
    }
    if (!hit) {
      var card = [].slice.call(view.querySelectorAll('.card')).filter(function (c) {
        var h = c.querySelector('h2');
        return h && /评价要点|得分自评/.test(h.textContent);
      })[0];
      if (card) window.scrollTo({ top: Math.max(0, card.getBoundingClientRect().top + window.scrollY - 90), behavior: 'smooth' });
      toast('「' + kw + '」在本条条文说明/得分表中，页面已定位到该条');
      return;
    }
    var y = hit.getBoundingClientRect().top + window.scrollY - 150;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    hit.classList.add('sr-hit');
    setTimeout(function () { hit.classList.remove('sr-hit'); }, 2600);
  }

  /* ---- 得分表：把被拆散的空格还原为纵向合并单元格 ---- */
  function mergeGrid(rows, ncol) {
    var out = [], open = {};
    rows.forEach(function (row, ri) {
      var pad = Math.max(0, ncol - spanSum(row)), list = [], c = 0, k;
      for (k = 0; k < pad; k++) list.push({ c0: c++, span: 1, v: '', raw: null });
      row.forEach(function (cell) {
        var sp = cell.s || 1;
        list.push({ c0: c, span: sp, v: cell.v == null ? '' : String(cell.v).trim(), raw: cell });
        c += sp;
      });
      var line = [], cont = false;
      list.forEach(function (cl) {
        var key = cl.c0 + ':' + cl.span;
        var isCalc = (cl.c0 + cl.span) > ncol - 2;        /* 末两列（分值 / 自评得分）不合并 */
        var anc = open[key];
        if (!isCalc && cl.v === '' && anc && anc.last === ri - 1) {
          anc.el.rowspan++; anc.last = ri;
          if (cl.c0 === 0) cont = true;
          return;
        }
        var el = { c0: cl.c0, span: cl.span, v: cl.v, rowspan: 1, ri: ri, raw: cl.raw };
        line.push(el);
        if (cl.v !== '') open[key] = { el: el, last: ri };
        else delete open[key];
      });
      out.push({ cells: line, cont: cont, ri: ri });
    });
    return out;
  }

  /* 按内容长度分配列宽，避免窄列被压成竖排文字 */
  function tblColgroup(h, rows, ncol) {
    var mx = [], i;
    for (i = 0; i < ncol; i++) mx[i] = 4;
    function scan(row) {
      var pad = Math.max(0, ncol - spanSum(row)), c = 0, k;
      for (k = 0; k < pad; k++) c++;
      row.forEach(function (cell) {
        var sp = cell.s || 1, len = String(cell.v == null ? '' : cell.v).length / sp;
        if (cell.bt && /^(住宅建筑|公共建筑)$/.test(String(cell.v || '').replace(/[\s\u3000]/g, ''))) {
          len = Math.max(len, 9);          /* 留出「☑ 」方框位置，避免类别名被挤成竖排 */
        }
        if (cell.items && cell.items.length) {          /* 含复选框的单元格按最长选项估宽 */
          len = Math.max.apply(null, cell.items.map(function (x) { return String(x).length; })) * 1.4;
        }
        for (var t = 0; t < sp; t++) mx[c + t] = Math.max(mx[c + t], len);
        c += sp;
      });
    }
    scan(h);
    rows.forEach(scan);
    var lab = ncol - 2;
    if (lab < 1) lab = 1;
    /* 按内容长度估算理想像素宽，再折算成百分比（末两列固定占 15%） */
    var w = [], total = 0, c2;
    for (c2 = 0; c2 < lab; c2++) {
      var px = Math.min(Math.max(mx[c2] * 12.5, 56), 460);
      if (c2 === 0 && mx[0] <= 4) px = 38;          /* 序号列：内容短就固定窄宽 */
      w.push(px); total += px;
    }
    var o = '<colgroup>';
    for (c2 = 0; c2 < lab; c2++) {
      o += '<col style="width:' + (w[c2] / total * 77).toFixed(2) + '%">';
    }
    o += '<col style="width:12%"><col style="width:11%"></colgroup>';
    return o;
  }


  /* 数据补丁：原书解析时个别表格缺少分表标记 / 档位合并标记 */
  /* 一条条文可能对应模板里的多张得分表：st 为主表，st.more 依次附加 */
  function stTables(c) {
    var a = [];
    if (c.st) a.push(c.st);
    if (c.st && c.st.more) c.st.more.forEach(function (t) { a.push(t); });
    return a;
  }

  /* 7.2.15 结构类型（混凝土 k0 / 钢 k1 / 混合 k2）与计分对齐：
     - 任一勾选：只按已勾选且已填写的结构表计分，多张表分别得分后取平均；
     - 全未勾选：兼容旧项目，按已填表计分（混合表优先；否则混凝土/钢均分），界面明确提示；
     - 已填写但未勾选的表不参与计分，并在表头提示，避免数据把平均分拉偏。 */
  var T715_NAMES = ['混凝土结构', '钢结构', '混合结构'];
  /* 7.2.15：混凝土结构表 / 钢结构表各自的得分合计（混合结构表两部分的自动来源） */
  function t715PartSums(c, st) {
    var tabs = stTables(c), sv = (st && st.s) || [];
    if (tabs.length < 3) return null;
    var offs = [0], acc = 0;
    tabs.forEach(function (t) { offs.push(acc += t.r.length); });
    function sumOf(ti) {
      var tb = tabs[ti], sum = 0, filled = false, heads = tblGroupHeads(tb.r), base = offs[ti];
      tb.r.forEach(function (row, i) {
        if (rowHid(row)) return;
        var cell = sv[base + i];
        if (cell === '' || cell == null) return;
        var v = num(cell), gm = grpMaxAt(tb.r, heads, i);
        if (gm && v > gm) v = gm;
        if (v < 0) v = 0;
        sum += v; filled = true;
      });
      return { sum: r1(sum), filled: filled };
    }
    var a = sumOf(0), b = sumOf(1);
    return { a: a.sum, aFilled: a.filled, b: b.sum, bFilled: b.filled, off: offs[2], cap: clauseCap(c) || 10 };
  }
  /* 混合结构表自动填值：
     - 勾选混合结构（或改动混凝土结构表 / 钢结构表）时，把两张表的得分合计写入混合结构表
       「混凝土结构部分」「钢结构部分」两行，合计行取两部分平均值；
     - mode === 'mix'：用户手改混合结构表任一部分，只重算合计行。
     返回是否发生改动。 */
  function t715SyncMix(c, st, mode) {
    var ps = t715PartSums(c, st);
    if (!ps) return false;
    var s = st.s || (st.s = []);
    var off = ps.off, cap = ps.cap, changed = false;
    var set = function (i, v) {
      if (v === '') {
        if (s[i] !== '' && s[i] != null) { s[i] = ''; changed = true; }
      } else if (num(s[i]) !== v || s[i] === '' || s[i] == null) { s[i] = v; changed = true; }
    };
    if (mode === 'mix') {
      var v1 = (s[off] === '' || s[off] == null) ? '' : num(s[off]);
      var v2 = (s[off + 1] === '' || s[off + 1] == null) ? '' : num(s[off + 1]);
      if (v1 === '' && v2 === '') set(off + 2, '');
      else set(off + 2, Math.min(cap, Math.round(((v1 || 0) + (v2 || 0)) / 2)));
      return changed;
    }
    set(off, ps.aFilled ? ps.a : '');
    set(off + 1, ps.bFilled ? ps.b : '');
    var f1 = (s[off] === '' || s[off] == null) ? '' : num(s[off]);
    var f2 = (s[off + 1] === '' || s[off + 1] == null) ? '' : num(s[off + 1]);
    if (f1 === '' && f2 === '') set(off + 2, '');
    else set(off + 2, Math.min(cap, Math.round(((f1 || 0) + (f2 || 0)) / 2)));
    return changed;
  }
  function t715Eval(c, st) {
    var ev = (st && st.ev) || {}, sv = (st && st.s) || [];
    var tabs = stTables(c), cap = clauseCap(c) || 10;
    var offs = [0], acc = 0;
    tabs.forEach(function (t) { offs.push(acc += t.r.length); });
    function sumTable(ti) {
      var tb = tabs[ti];
      if (!tb) return { sum: 0, filled: false };
      var sum = 0, filled = false, heads = tblGroupHeads(tb.r), base = offs[ti];
      tb.r.forEach(function (row, i) {
        if (rowHid(row)) return;
        var cell = sv[base + i];
        if (cell === '' || cell == null) return;
        var v = num(cell), gm = grpMaxAt(tb.r, heads, i);
        if (gm && v > gm) v = gm;
        if (v < 0) v = 0;
        sum += v; filled = true;
      });
      return { sum: r1(sum), filled: filled };
    }
    var rawTabs = [sumTable(0), sumTable(1)];
    /* 混合结构：合计列优先；只填了混凝土/钢两部分时取两行平均 */
    var mix = { sum: 0, filled: false };
    if (tabs.length > 2) {
      var b3 = offs[2], n3 = tabs[2].r.length;
      var lastCv = sv[b3 + n3 - 1], m1 = sv[b3], m2 = sv[b3 + 1];
      if (lastCv !== '' && lastCv != null) { mix = { sum: Math.min(num(lastCv), cap), filled: true }; }
      else if ((m1 !== '' && m1 != null) || (m2 !== '' && m2 != null)) {
        mix = { sum: Math.min(Math.round(((num(m1) || 0) + (num(m2) || 0)) / 2), cap), filled: true };
      }
    }
    rawTabs.push(mix);
    var checked = [0, 1, 2].map(function (k) { return t715On(ev, k); });
    var any = checked[0] || checked[1] || checked[2];
    var raw = 0, used = [], ignored = [], emptyChecked = [];
    if (any) {
      if (checked[2] && mix.filled) {
        /* 勾选了混合结构：按混合结构表合计（混凝土结构部分与钢结构部分取平均值）计分，
           不再把混凝土/钢结构/混合三张表合并取平均；混凝土、钢结构表仅作数据来源 */
        raw = mix.sum;
        used = [2];
        for (var k0 = 0; k0 < 2; k0++) if (checked[k0] && rawTabs[k0].filled) ignored.push(k0);
      } else {
        var vals = [];
        for (var k = 0; k < 3; k++) {
          if (!checked[k]) { if (rawTabs[k] && rawTabs[k].filled) ignored.push(k); continue; }
          if (rawTabs[k] && rawTabs[k].filled) { vals.push(rawTabs[k].sum); used.push(k); }
          else emptyChecked.push(k);
        }
        raw = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : 0;
      }
    } else {
      /* 旧数据兼容口径：混合表 > 混凝土/钢均分 > 单表 */
      if (mix.filled) { raw = mix.sum; used.push(2); }
      else if (rawTabs[0].filled && rawTabs[1].filled) { raw = Math.round((rawTabs[0].sum + rawTabs[1].sum) / 2); used.push(0, 1); }
      else if (rawTabs[0].filled) { raw = rawTabs[0].sum; used.push(0); }
      else if (rawTabs[1].filled) { raw = rawTabs[1].sum; used.push(1); }
    }
    raw = Math.max(0, Math.min(cap, Math.round(raw)));
    return { raw: raw, checked: checked, anyChecked: any, tabs: rawTabs, used: used, ignored: ignored, emptyChecked: emptyChecked, capped: cap };
  }
  function t715HintHTML(c, st) {
    var e = t715Eval(c, st);
    var names = function (arr) { return arr.map(function (k) { return T715_NAMES[k]; }).join('、'); };
    var body, tone = 'info';
    if (!e.anyChecked) {
      if (!e.used.length) {
        body = '请勾选本项目采用的结构类型（可多选）：混凝土结构、钢结构、混合结构。';
      } else {
        tone = 'warn';
        body = '尚未勾选结构类型：当前为兼容旧数据，暂按已填写的' + names(e.used) + '表计分（' + e.raw +
          ' 分）。请在上方勾选本项目实际采用的结构类型，未勾选的表将不参与计分。';
      }
    } else if (!e.used.length) {
      tone = 'warn';
      body = '已勾选' + names(e.emptyChecked) + '，但对应得分表尚未填写，本条暂计 0 分。';
    } else {
      var checkedNames = [];
      for (var k = 0; k < 3; k++) if (e.checked[k]) checkedNames.push(k);
      var mixOnly = e.checked[2] && e.used.length === 1 && e.used[0] === 2;
      if (mixOnly) {
        body = '已勾选混合结构：按混合结构表合计（混凝土结构部分与钢结构部分取平均值）计分，当前 ' + e.raw + ' 分。';
        if (e.ignored.length) body += names(e.ignored) + '表只作为混合结构两部分的得分来源，不再与混合结构合并取平均。';
      } else {
        body = '按已勾选的' + names(checkedNames) + '计分' +
          (e.used.length > 1 ? '（' + e.used.length + ' 张表分别得分后取平均）' : '') + '：当前 ' + e.raw + ' 分。';
        if (e.ignored.length) {
          tone = 'warn';
          body += ' 未勾选的' + names(e.ignored) + '表已填写，但不参与计分。';
        }
      }
      if (e.emptyChecked.length) {
        tone = 'warn';
        body += ' 已勾选的' + names(e.emptyChecked) + '表尚未填写。';
      }
    }
    return '<div class="hint no-print t715-hint ' + (tone === 'warn' ? 'hint-warn' : 'hint-info') + '">' +
      esc(body) + '</div>';
  }

  /* 5.2.7 建筑类别方框：与导出报告一致，按首页建筑类型自动显示勾选状态 */
  function btBoxTicked(bt) {
    var tp = String((getState().project && getState().project.type) || '');
    if (!tp) return false;
    if (bt === 'r') return tp.indexOf('住宅') >= 0;
    if (bt === 'p') return /公共|公建/.test(tp);
    return false;
  }
  /* 5.2.8 特殊情况（如宿舍按公建立项、按住宅评价）：本条的评价类别由用户自己勾选，
     可单独选住宅建筑或公共建筑，也可两类都选；未手动选过时先按首页建筑类型显示默认值。 */
  function bt528On(bt) {
    var st = cs('5.2.8') || {};
    var tp = String((getState().project && getState().project.type) || '');
    if (typeof env.bt528On === 'function') return env.bt528On(st.btPick, bt, tp);
    var pick = st.btPick;
    if (pick === 'r' || pick === 'p' || pick === 'rp') return pick.indexOf(bt) >= 0;
    return btBoxTicked(bt);
  }
  /* 得分自评里住宅建筑 / 公共建筑分表标题（如 5.2.8 / 5.2.10 / 6.2.3 / 7.2.1 / 7.2.2 / 7.2.3 / 8.2.3） */
  function btHeadHTML(bt, label, cid) {
    if (cid === '5.2.8') {
      var on528 = bt528On(bt);
      return '<div class="sp-h bt528' + (on528 ? ' on' : '') + '" data-k="bt528" data-bt="' + bt +
        '" title="5.2.8 特殊情况（如宿舍按住宅评价）：可单独或同时选择住宅建筑、公共建筑（至少保留一项），点击切换">' +
        (on528 ? '☑ ' : '□ ') + esc(label) + '</div>';
    }
    return '<div class="sp-h">' + (btBoxTicked(bt) ? '☑ ' : '□ ') + esc(label) + '</div>';
  }
  function scoreTableHTML(c, id) {
    var tabs = stTables(c), base = 0, out = [];
    /* 分住宅/公建两条路径的条文：说明当前按哪张表计分 */
    var hasBt = tabs.some(function (t) { return !!t.bt; }) || c.st.btsplit;
    if (hasBt && !btWant() && (tabs.length > 1 || c.st.btsplit)) {
      var tpNow = String((getState().project && getState().project.type) || '');
      var isMixTp = /住宅/.test(tpNow) && /公共|公建/.test(tpNow);
      out.push('<div class="hint no-print hint-warn">' +
        (isMixTp
          ? '当前建筑类型为「住宅+公建混合」：住宅建筑与公共建筑<b>分别评价后取平均值</b>（见 3.2.3 说明），下方两张表请各自填写。'
          : '尚未选择「建筑类型」，住宅建筑与公共建筑两张表都会显示。在首页「项目基本信息 → 建筑类型」选定后，只按对应那张表计分。') +
        '</div>');
    }
    /* 部分条文在「得分自评」开头有前置条件勾选（如 7.2.1 的气候区划、楼层数） */
    if (PRE_COND[id]) out.push(preCondHTML(c, id));
    if (c.id === '7.2.15') out.push(t715HintHTML(c, cs(id)));
    tabs.forEach(function (tb, k) {
      var allRows = tb.r, all = allRows.map(function (r, i) { return base + i; });
      function visOf(i) { return btOK(allRows[i - base][0], c.id); }
      var html;
      var hasRowBt = tb.r.some(function (r) { return r[0] && r[0].bt; });
      if (tb.btsplit || hasRowBt) {
        /* 模板把住宅/公建拆成两张表（如 5.2.8、5.2.10），这里照样分块输出 */
        var kr = all.filter(function (i) { return allRows[i - base][0] && allRows[i - base][0].bt === 'r' && visOf(i); });
        var kp = all.filter(function (i) { return allRows[i - base][0] && allRows[i - base][0].bt === 'p' && visOf(i); });
        if (kr.length && kp.length) {
          html = '<div class="score-part">' + btHeadHTML('r', '住宅建筑', c.id) + scoreTableCore(c, id, kr, tb, base) + '</div>' +
            '<div class="score-part">' + btHeadHTML('p', '公共建筑', c.id) + scoreTableCore(c, id, kp, tb, base) + '</div>';
        } else {
          var oneBt = kr.length ? 'r' : (kp.length ? 'p' : '');
          var oneHead = (tb.btsplit && oneBt) ? btHeadHTML(oneBt, oneBt === 'r' ? '住宅建筑' : '公共建筑', c.id) : '';
          html = '<div class="score-part">' + oneHead + scoreTableCore(c, id, (kr.length ? kr : (kp.length ? kp : all)), tb, base) + '</div>';
        }
      } else {
        if (tb.bt && !tb.noBtFilter && !btOK({ bt: tb.bt }, c.id)) { base += allRows.length; return; }
        var keep0 = all.filter(visOf);
        if (!keep0.length) keep0 = all;
        var ttl = tb.btLabel || (tb.bt ? (tb.bt === 'r' ? '住宅建筑' : '公共建筑') : '');
        var btCk = (!tb.noBtFilter && (tb.bt === 'r' || tb.bt === 'p') && /^(住宅建筑|公共建筑)$/.test(String(ttl || ''))) ? (btBoxTicked(tb.bt) ? '☑ ' : '□ ') : '';
        var sub = tb.title || ((typeof tb.t === 'string' && tb.t) ? tb.t : '');
        /* 7.2.15：模板的「结构类型」勾选框在得分自评、每张得分表标题前 */
        var ck715 = '';
        if (c.id === '7.2.15' && ttl) {
          var sv715 = cs(id).ev || {};
          ck715 = '<span class="cbx bt715' + (t715On(sv715, k) ? ' on' : '') + '" data-k="bt715" data-i="' + k +
            '" title="勾选本项目采用的结构类型"></span>';
        }
        html = (ttl || tabs.length > 1 ? '<div class="score-part">' : '') +
          (ttl ? '<div class="sp-h">' + ck715 + btCk + ttl + '</div>' : '') +
          (sub && !ttl ? '<div class="hint" style="margin:0 0 6px">' + esc(sub) + '</div>' : '') +
          scoreTableCore(c, id, keep0, tb, base) + (ttl || tabs.length > 1 ? '</div>' : '');
      }
      out.push(html);
      base += allRows.length;
    });
    return out.join('');
  }

  function scoreTableCore(c, id, keep, tb, base) {
    var s = cs(id), tb0 = tb || c.st, h = tb0.h, ncol = spanSum(h);
    var allRows = tb0.r;
    base = base || 0;
    var rows = keep.map(function (i) { return allRows[i - base]; });
    /* 自评得分列：模板里纵向合并的组，只留组首一个输入框 */
    var headOf = [], hidRow = [], curHead = -1;
    rows.forEach(function (row, ri) {
      var lc = row[row.length - 1] || {};
      if (lc.hid && curHead >= 0) { headOf[ri] = curHead; hidRow[ri] = 1; }
      else if (lc.hid) { headOf[ri] = -1; hidRow[ri] = 1; }   /* 表头延续格：没有可填位置 */
      else { curHead = ri; headOf[ri] = ri; hidRow[ri] = 0; }
    });
    var grid = mergeGrid(rows, ncol);
    var hasNo = h.length && String(h[0].v || '').indexOf('序号') > -1;
    var g = -1, prevNo = null, groups = [];
    rows.forEach(function (row) {
      if (!hasNo) { g++; groups.push(g); return; }
      /* 住宅/公建两部分虽然序号都从 1 起，也要分属不同「款」，避免互相扣分 */
      var no = (row[0] && row[0].v ? String(row[0].v).trim() : '') + '|' + ((row[0] && row[0].bt) || '');
      if (no !== '|') { if (no !== prevNo) g++; prevNo = no; }
      groups.push(g);
    });
    /* 首列若都是短标签（如"住宅建筑""Ⅰ、Ⅶ"），按分类列样式渲染 */
    var col0max = 0;
    rows.forEach(function (row) {
      if (!row[0] || !row[0].v) return;
      col0max = Math.max(col0max, String(row[0].v).trim().length);
    });
    var col0Group = col0max > 0 && col0max <= 12;

    /* 同一列统一对齐：列内文字都短则居中，有长文字则整列左对齐 */
    var colLen = [], ci;
    for (ci = 0; ci < ncol; ci++) colLen[ci] = 0;
    rows.forEach(function (row) {
      var c0 = Math.max(0, ncol - spanSum(row));
      row.forEach(function (cell) {
        var sp = cell.s || 1, len = String(cell.v == null ? '' : cell.v).length / sp;
        for (var t = 0; t < sp; t++) colLen[c0 + t] = Math.max(colLen[c0 + t], len);
        c0 += sp;
      });
    });

    var minW = Math.max(640, ncol * 92);
    /* 每一「款」（同一自评得分格）允许的分值 = 0 + 该款各档分值 */
    var grpVals = {}, grpTxt = {}, grpPar = {};
    rows.forEach(function (r, i) {
      var si = keep[headOf[i]];
      if (si == null || si < 0) return;
      grpVals[si] = grpVals[si] || { 0: 1 };
      grpTxt[si] = (grpTxt[si] || '') + r.map(function (x) { return (x && x.v) || ''; }).join(' ');
      var m = rowMax(r);
      if (m) grpVals[si][String(m)] = 1;
    });
    /* 无分值款，或「按第1、2款加权平均」这类综合款：可选值取其他款档位的并集
       （5.2.9 第 3 款：工况混合时按运行时间加权，结果落在 2~8 分之间） */
    var allVals = {};
    Object.keys(grpVals).forEach(function (k) {
      Object.keys(grpVals[k]).forEach(function (v) { if (+v > 0) allVals[String(v)] = 1; });
    });
    /* 同一款内多行、且分值都相同 → 属于并列措施（如 5.2.8 公建三项各 4 分），可同时填；
       分值不同（递增档位，如 7.2.4 的 5~10 分）→ 互斥 */
    (function () {
      var byGrp = {};
      rows.forEach(function (row, idx) {
        if (!row) return;
        var hh = headOf[idx];
        if (hh == null || hh < 0) return;
        var mm2 = rowMax(row);
        if (mm2 > 0) (byGrp[hh] = byGrp[hh] || []).push(mm2);
      });
      Object.keys(byGrp).forEach(function (hh) {
        var arr = byGrp[hh], uniq = {};
        arr.forEach(function (v) { uniq[v] = 1; });
        if (arr.length > 1 && Object.keys(uniq).length === 1) grpPar[hh] = 1;
      });
    })();

    var allKeys = Object.keys(allVals).sort(function (a, b) { return a - b; });
    if (SPECIAL[c.id] && SPECIAL[c.id].vals) {  /* 特殊条文：档位由配置给定 */
      var spv = SPECIAL[c.id].vals || [];
      Object.keys(grpVals).forEach(function (k) {
        grpVals[k] = { '0': 1 };
        spv.forEach(function (v) { if (v > 0) grpVals[k][String(v)] = 1; });
      });
    }
    /* 7.2.15 混合结构表：两个部分得分与合计都可能落在 0~10 的任意整数
       （计算按两部分取平均，如 8 分和 6 分得 7 分），下拉不能再只有 0/10 两档 */
    if (c.id === '7.2.15' && tb0 && /混合结构/.test(String(tb0.title || tb0.btLabel || ''))) {
      var cap715 = Math.round(clauseCap(c)) || 10;
      Object.keys(grpVals).forEach(function (k) {
        grpVals[k] = {};
        for (var v715 = 0; v715 <= cap715; v715++) grpVals[k][String(v715)] = 1;
      });
    }
    var capV = clauseCap(c) || 0;
    var MIX_RE = /加权|按第\s*[1-9一二三四五六七八九]|较低值|较高值|取低值/;
    if (allKeys.length) {
      Object.keys(grpVals).forEach(function (k) {
        var pos = Object.keys(grpVals[k]).filter(function (x) { return +x > 0; });
        var noVal = Object.keys(grpVals[k]).length <= 1;
        var isMix = pos.length === 1 && capV && Math.abs(+pos[0] - capV) < 0.01 && MIX_RE.test(grpTxt[k] || '');
        if (noVal || isMix) {
          allKeys.forEach(function (v) { grpVals[k][v] = 1; });
        }
      });
    }
    function grpLegal(si) {
      var o2 = grpVals[si] || { 0: 1 };
      return Object.keys(o2).map(Number).sort(function (a, b) { return a - b; });
    }
    var o = '<div class="scroll-x"><table class="tbl score-tbl" style="min-width:' + minW + 'px">';
    o += tblColgroup(h, rows, ncol);
    o += '<thead><tr>';
    h.forEach(function (cell) {
      o += '<th' + (cell.s > 1 ? ' colspan="' + cell.s + '"' : '') + '>' + (esc(cell.v || '') || '　') + '</th>';
    });
    o += '</tr></thead><tbody>';

    grid.forEach(function (line) {
      var ri = line.ri, row = rows[ri], mx = rowMax(row), oi = keep[ri];
      o += '<tr' + (line.cont ? '' : ' class="gstart"') + '>';
      line.cells.forEach(function (cl) {
        var span = (cl.span > 1 ? ' colspan="' + cl.span + '"' : '') +
          (cl.rowspan > 1 ? ' rowspan="' + cl.rowspan + '"' : '');
        if (cl.c0 === ncol - 1) {                     /* 自评得分（跨行合并的组只画一次） */
          if (hidRow[ri]) {
            /* 表头延续格：模板里这一格的合并从表头开始，没有可填位置 */
            if (headOf[ri] < 0) o += '<td class="scorec"' + span + '></td>';
            return;
          }
          var lastCell = row[row.length - 1] || {};
          var si2 = keep[headOf[ri]];
          var rsN = 1;
          for (var j2 = ri + 1; j2 < rows.length && hidRow[j2]; j2++) rsN++;
          var gv = grpLegal(si2), curV = (s.s[si2] == null ? '' : String(s.s[si2]));
          var rng = RANGE_ROWS[c.id] && RANGE_ROWS[c.id][String(headOf[ri])];
          if (rng) {
            o += '<td class="scorec"' + span + (rsN > 1 ? ' rowspan="' + rsN + '"' : '') + '>' +
              '<input class="score-num" type="text" inputmode="numeric"' +
              ' data-min="' + rng[0] + '" data-max="' + rng[1] + '"' + (rng[3] ? ' data-gap="' + rng[3] + '"' : '') +
              ' data-i="' + si2 + '" data-g="' + groups[headOf[ri]] + '"' +
              ' value="' + esc(curV) + '" placeholder="' + (rng[2] || (rng[0] + '~' + rng[1])) + '"' +
              ' title="' + (rng[2] ? ('可直接填 ' + rng[2] + ' 分：降低 10% 得 10 分，之后每再降低 1% 加 1 分，最高 30 分') : ('按线性内插法计算，可填 ' + rng[0] + '~' + rng[1] + ' 分（整数）')) + '">' +
              '</td>';
          } else {
            var gopts = '<option value="">—</option>';
            gv.forEach(function (v) {
              gopts += '<option value="' + v + '"' + (curV === String(v) ? ' selected' : '') + '>' + v + ' 分</option>';
            });
            o += '<td class="scorec"' + span + (rsN > 1 ? ' rowspan="' + rsN + '"' : '') +
              '><select class="score-sel" data-i="' + si2 +
              '" data-g="' + si2 + '"' +
              (lastCell.loc != null ? ' data-loc="' + esc(lastCell.loc) + '"' : '') +
              ' title="本款可填：' + gv.join(' / ') + ' 分">' + gopts + '</select></td>';
          }
        } else if (cl.c0 === ncol - 2) {               /* 评价分值 */
          var vcell = row[row.length - 2] || {};
          if (vcell.vm) return;                        /* 模板纵向合并的延续格：由最上面那格覆盖 */
          var vrs = (vcell.rs && vcell.rs > 1) ? vcell.rs : 1;
          var si3 = keep[headOf[ri] >= 0 ? headOf[ri] : ri];
          if (SPECIAL[c.id] && SPECIAL[c.id].mode === 'min') {   /* 分值写在条件里（如"提高8%"），只展示不可点 */
            o += '<td class="maxc cond"' + span + (vrs > 1 ? ' rowspan="' + vrs + '"' : '') + '>' +
              (cl.v ? esc(cl.v) : '<span class="emptyc">—</span>') + '</td>';
          } else {
            /* 同一款多行、分值相同（如 7.2.11 第一款两措施各 6 分、8.2.1 三项各 10 分）：
               每个选项独立勾选并存到 st.ev['mpick_行号']，该款得分仍共用款首一个分值格并取最高分，
               不能因为两行共用 data-i 就互相把分数点没 */
            var isParChip = !!grpPar[headOf[ri]];
            var chipOn = false;
            if (isParChip) {
              var hhP = headOf[ri], anyPick = false, scoreMatch = !!(mx && num(s.s[si3]) === mx);
              for (var pj = hhP; pj < rows.length && headOf[pj] === hhP; pj++) {
                if (s.ev && s.ev['mpick_' + keep[pj]]) { anyPick = true; break; }
              }
              if (!scoreMatch) chipOn = false;
              else if (anyPick) chipOn = !!(s.ev && s.ev['mpick_' + keep[ri]]);
              else chipOn = (ri === hhP);             /* 旧数据/下拉手选只有分数没有勾选记录：默认点亮款首选项 */
            } else {
              chipOn = !!(mx && num(s.s[si3]) === mx);
            }
            o += '<td class="maxc"' + span + (vrs > 1 ? ' rowspan="' + vrs + '"' : '') + '>' + (mx
              ? '<span class="opt-chip' + (chipOn ? ' on' : '') + '" data-i="' + si3 +
                '" data-g="' + si3 + '" data-v="' + mx + '"' +
                (isParChip ? ' data-par="1" data-r="' + keep[ri] + '"' : '') + ' title="点击填入该分值">' +
                esc(cl.v || mx) + '</span>'
              : '<span class="emptyc">—</span>') + '</td>';
          }
        } else if (cl.c0 === 0 && col0Group) {          /* 分类 / 序号列 */
          var btLbl = !!(cl.raw && (cl.raw.bt === 'r' || cl.raw.bt === 'p') &&
            /^(住宅建筑|公共建筑)$/.test(String(cl.v || '').replace(/[\s\u3000]/g, '')));
          o += '<td class="grp"' + span + (btLbl ? ' title="按首页「项目基本信息 → 建筑类型」自动勾选" style="white-space:nowrap"' : '') + '>' +
            (cl.v ? (btLbl ? (btBoxTicked(cl.raw.bt) ? '☑ ' : '□ ') : '') + esc(cl.v) : '') + '</td>';
        } else if (cl.raw && cl.raw.items && cl.raw.items.length) {
          /* 单元格内多选框（8.2.9 的「居建达30% / 公建达10%」是两口径择一，按单选渲染） */
          var rk = 's' + (cl.raw.loc != null ? cl.raw.loc : ri + '_' + cl.c0);
          var cSgl = optsSingle(cl.raw.items), cExc = optsExclIdx(cl.raw.items);
          o += '<td class="td-opts lbl"' + span + '><div class="cell-opts"' +
            (cSgl ? ' data-single="1"' : '') + '>';
          cl.raw.items.forEach(function (it, k) {
            var okk = rk + '_' + k, onk = !!(s.ev && s.ev[okk]);
            o += '<span class="opt-i' + (onk ? ' on' : '') + '" data-opts="' + okk + '"' +
              (k === cExc ? ' data-excl="1"' : '') + '><i>' +
              (onk ? '√' : '□') + '</i>' + esc(it) + '</span>';
          });
          o += '</div></td>';
        } else if (cl.raw && cl.raw.cb1) {
          var ck = 's' + (cl.raw.loc != null ? cl.raw.loc : ri + '_' + cl.c0);
          var on4 = !!(s.ev && s.ev[ck]);
          o += '<td class="td-cb"' + span + '><span class="opt-i only' + (on4 ? ' on' : '') +
            '" data-opts="' + ck + '"><i>' + (on4 ? '√' : '□') + '</i></span></td>';
        } else if (cl.raw && cl.raw.parts && cl.raw.parts.length) {
          var pk2 = 's' + (cl.raw.loc != null ? cl.raw.loc : ri + '_' + cl.c0) + '_x', pi = 0;
          o += '<td class="td-mix lbl"' + span + '>';
          cl.raw.parts.forEach(function (pt) {
            if (pt.v != null) o += '<span>' + esc(pt.v) + '</span>';
            else {
              var xk2 = pk2 + (pi++), xv2 = (s.ev && s.ev[xk2]) || '';
              o += '<input class="fill-in" data-ek="' + xk2 + '" value="' + esc(xv2) +
                '" size="' + Math.max(5, xv2.length + 2) + '" placeholder="点击填写">';
            }
          });
          o += '</td>';
        } else {
          o += '<td class="lbl' + (colLen[cl.c0] <= 12 ? ' c' : '') + (cl.v === '' ? ' emptyc' : '') +
            '"' + span + '>' + (cl.v ? esc(cl.v) : '') + '</td>';
        }
      });
      o += '</tr>';
    });

    /* 与自评估报告一致：末行「合计」 */
    var hasTotal = !tb0.noTotal && String((h[h.length - 1] || {}).v || '').indexOf('得分') > -1 &&
      (!!SPECIAL[c.id] || String((h[h.length - 2] || {}).v || '').indexOf('分值') > -1);
    if (hasTotal) {
      var sum0 = 0;
      /* 只累款首行：同一款的高标准档行（hid）不能和本款再加一遍，越界的历史值按款满分收 */
      var anyFill0 = false;
      rows.forEach(function (row, i) {
        if (hidRow[i]) return;
        var cv0 = s.s[keep[i]];
        if (cv0 !== '' && cv0 != null) anyFill0 = true;   /* 填了 0 分也要显示 0，不能当没填 */
        var vv = num(cv0) || 0;
        if (vv) {
          var gm = rowMax(row);
          for (var k2 = i + 1; k2 < rows.length && hidRow[k2]; k2++) gm = Math.max(gm, rowMax(rows[k2]));
          if (gm && vv > gm) vv = gm;
        }
        sum0 += vv;
      });
      /* 单表条文：合计只按条文内明细算（clauseAuto），得分表手选的分不影响这里 */
      if (stTables(c).length === 1 && !rowBtClause(c)) sum0 = clauseAuto(id);
      var fullV = tb0.full != null ? tb0.full : (c.full || c.eff || 0);
      if (fullV && sum0 > fullV) sum0 = fullV;      /* 如 9.2.10：每项 10 分，最多 40 分 */
      var eff0 = fullV;
      /* 单条条文不按 30% 标红：30% 门槛只针对「每类指标」的整章合计（见章节页合计行） */
      o += '<tr class="total" data-full="' + eff0 + '" data-cl="' + id + '">' +
        '<td class="totalc"' + (ncol > 3 ? ' colspan="' + (ncol - 2) + '"' : '') +
        '>合计</td><td class="maxc">' + fullV + '</td><td class="scorec totcell">' +
        '<span class="tot-score">' + ((sum0 || anyFill0) ? r1(sum0) : '') + '</span></td></tr>';
    }
    o += '</tbody></table></div>';
    return o;
  }

  /* 表格「合计」行实时刷新 */
  function refreshTot() {
    view.querySelectorAll('.score-tbl').forEach(function (tb) {
      var tot = tb.querySelector('.tot-score');
      if (!tot) return;
      var sum = 0, anyV = false;
      tb.querySelectorAll('.score-sel').forEach(function (el) {
        if (el.value !== '') anyV = true;
        sum += num(el.value) || 0;
      });
      tb.querySelectorAll('.score-num').forEach(function (el) {
        if (el.value !== '') anyV = true;
        var vv = num(el.value); if (vv) sum += vv;
      });
      /* 单表条文合计取「本条得分」（特殊口径、手选覆盖都算在内）；多表条文各自合计 */
      var trc = tot.closest('tr');
      var clId = trc ? trc.getAttribute('data-cl') : '';
      if (clId) {
        var cc0 = BY[clId];
        if (cc0 && stTables(cc0).length === 1 && !rowBtClause(cc0)) sum = clauseAuto(clId);
      }
      var trf = tot.closest('tr');
      var fullCap = trf ? (parseInt(trf.getAttribute('data-full'), 10) || 0) : 0;
      if (fullCap && sum > fullCap) sum = fullCap;   /* 合计不超过满分 */
      tot.textContent = (sum || anyV) ? r1(sum) : '';
      var tr = tot.closest('tr');
      if (tr) tr.classList.remove('tot-low');   /* 单条条文不按 30% 标红：30% 只针对整章合计 */
    });
  }

  /* 明细输入自动改分后，把本条得分表、自评得分和顶部/导航总分同步到界面 */
  function syncClauseScoreUI(id) {
    var c = BY[id], st = cs(id);
    if (!c || !st) return;
    view.querySelectorAll('.score-sel[data-i], .score-num[data-i]').forEach(function (el) {
      var i = +el.dataset.i;
      el.value = (st.s && st.s[i] != null) ? st.s[i] : '';
    });
    var pl = document.getElementById('clausePill');
    if (pl) pl.textContent = '本条自评得分 ' + clauseAuto(id) + ' / ' + clauseCap(c);
    refreshTot();
    refreshTopNav();
  }

    return { buildIndex: buildIndex, escRe: escRe, markSeg: markSeg, snippetFor: snippetFor, doSearch: doSearch, emptyHint: emptyHint, openSearch: openSearch, closeSearch: closeSearch, runSearch: runSearch, moveActive: moveActive, openHit: openHit, focusHit: focusHit, mergeGrid: mergeGrid, tblColgroup: tblColgroup, stTables: stTables, t715Eval: t715Eval, t715PartSums: t715PartSums, t715SyncMix: t715SyncMix, t715HintHTML: t715HintHTML, scoreTableHTML: scoreTableHTML, scoreTableCore: scoreTableCore, refreshTot: refreshTot, syncClauseScoreUI: syncClauseScoreUI, T715_NAMES: T715_NAMES };
  };
})(typeof window !== 'undefined' ? window : globalThis);
