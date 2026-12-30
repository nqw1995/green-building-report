/* 条文评价要点表格与 7.2.4/7.2.8 多表行操作（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppClauseTables = function (rawEnv) {
    var env = rawEnv || {};
    var getState = env.getState || function () { return {}; };
    var getCUR = env.getCur || function () { return {}; };
    var BY = env.BY, cs = env.cs, esc = env.esc, normDocText = env.normDocText, recCommit = env.recCommit, recEviWrap = env.recEviWrap;
    var recScoreSig = env.recScoreSig, renderClause = env.renderClause, rules724 = env.rules724, rules728 = env.rules728, save = env.save, spanSum = env.spanSum;
    var t711RowEval = env.t711RowEval, t711RowFailText = env.t711RowFailText, t726Num = env.t726Num, taPill = env.taPill, textHash = env.textHash, toast = env.toast;
  /* ================= 评价要点表格：行增删 ================= */

  /* 建筑类型筛选代号：住宅建筑→'r'；公共建筑→'p'；住宅+公建或未选→''（全显示） */
  function btWant() {
    var t = String((getState().project && getState().project.type) || '');
    if (!t) return '';
    var hasR = t.indexOf('住宅') >= 0, hasP = /公共|公建/.test(t);
    if (hasR && !hasP) return 'r';
    if (hasP && !hasR) return 'p';
    return '';
  }
  /* 5.2.8 宿舍按公建立项，但本条按住宅评价：不管项目建筑类型选哪个，两张表都显示。
     其他条文仍按项目建筑类型过滤。 */
  function btOK(cell, cid) {
    var want = btWant();
    if (!want) return true;
    cid = cid || ((getCUR() && getCUR().id) || '');
    if (cid === '5.2.8') return true;
    return !cell || !cell.bt || cell.bt === want;
  }

  function btTicked(bt) {
    var tp = String((getState().project && getState().project.type) || '');
    if (!tp) return false;
    if (bt === 'r') return tp.indexOf('住宅') >= 0;
    if (bt === 'p') return /公共|公建/.test(tp);
    return false;
  }
  /* 评价要点里的建筑类别标题段（模板里的「☐住宅建筑 / ☐公共建筑」） */
  function btHeadingBlock(b) {
    if (!b || b.t !== 'mix' || (b.bt !== 'r' && b.bt !== 'p')) return '';
    var s = String(b.raw || b.v || '').replace(/[\s\u3000]/g, '');
    return (s === '住宅建筑' || s === '公共建筑') ? s : '';
  }
  /* 行序列：表头 + 模板行（可删） + 用户新增行（挂在某行之后）
     cid 必须由调用方传入本条 id：5.2.8 的双表豁免不能依赖当前页面 getCUR().id，
     否则从首页/其他条文页导入 5.2.8 时会按当前页建筑类型把另一张表过滤掉。 */
  function tbSeq(b, bi, st, cid) {
    var del = (st && st.del && st.del[bi]) || {};
    var ins = (st && st.ins && st.ins[bi]) || [];
    var byAnchor = {};
    ins.forEach(function (o) { (byAnchor[o.after] = byAnchor[o.after] || []).push(o); });
    var seq = [];
    function pushKids(ak, gi) {
      (byAnchor[ak] || []).forEach(function (o) {
        push({ cells: o.cells, key: o.id, gi: gi, id: o.id, base: null, canAdd: true, canDel: true });
      });
    }
    function push(ent) {
      seq.push(ent);
      pushKids(ent.key, ent.gi);
    }
    if (!(b.h && b.h[0] && !btOK(b.h[0], cid))) push({ cells: b.h || [], key: 'H', gi: -1, base: null });
    (b.r || []).forEach(function (row, ri) {
      if (del[ri]) {
        /* 模板行被删后，挂在它下面的新增行仍保留原锚点：在它原来的位置展开，
           否则这些行会在界面和导出里一起消失。 */
        pushKids('b' + ri, ri);
        return;
      }
      if (!btOK(row[0], cid)) return;
      var editable = row.some(function (x) { return x && !x.hid && !(x.rs > 1) && (!x.v || x.parts); });
      var leader = row.some(function (x) { return x && x.rs > 1; });
      push({ cells: row, key: 'b' + ri, gi: ri, base: ri, canAdd: editable, canDel: editable && !leader });
    });
    return seq;
  }

  /* 纵向合并格的有效跨行数：按行序列里还剩下多少行算（增删行后自动伸缩） */
  function tbSpan(seq, i, rs) {
    var g0 = seq[i].gi, g1 = g0 + rs - 1, n = 0;
    for (var k = i; k < seq.length; k++) {
      var g = seq[k].gi;
      if (g < g0 || g > g1) break;
      n++;
    }
    return Math.max(1, n);
  }

  /* 5.1.1 / 5.2.1 的"一行一间房"表按序联动：数据行（去掉表头、标准值行）的 key 列表 */
  function iaRowKeys(id, bi) {
    var c = BY[id], st = cs(id), b = c && c.ev && c.ev[bi];
    if (!b) return [];
    return tbSeq(b, bi, st, id)
      .filter(function (e) { return e.key !== 'H' && e.base !== 0; })
      .map(function (e) { return e.key; });
  }

  /* 7.2.4 供暖空调全年计算负荷：一栋楼一张表，可多张；表头第一格填楼栋。
     表序存在 st.tb724 中，'main' 是模板原表，其余是追加表的 gN 编号。 */
  function t724Order(st) {
    var raw = (st && Array.isArray(st.tb724)) ? st.tb724 : [], out = [], seen = {};
    raw.forEach(function (id) {
      if ((id === 'main' || /^g\d+$/.test(id)) && !seen[id]) { seen[id] = 1; out.push(id); }
    });
    if (!seen.main) out.unshift('main');
    return out;
  }

  function t724NextId(st) {
    var mx = +st.g724 || 0;
    t724Order(st).forEach(function (id) {
      if (/^g\d+$/.test(id)) mx = Math.max(mx, +id.slice(1) || 0);
    });
    st.g724 = mx + 1;
    return 'g' + st.g724;
  }

  function add724Table(pos) {
    var id = getCUR().id, st = cs(id);
    st.tb724 = t724Order(st);
    var gid = t724NextId(st);
    if (pos === 'top') st.tb724.unshift(gid); else st.tb724.push(gid);
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function del724Table(gid) {
    var id = getCUR().id, st = cs(id);
    st.tb724 = t724Order(st).filter(function (x) { return x !== gid; });
    Object.keys(st.ev || {}).forEach(function (k) {
      if (k.indexOf('g724_' + gid + '_') === 0) delete st.ev[k];
    });
    Object.keys(st.impL || {}).forEach(function (h) {
      if (st.impL[h] && st.impL[h].gid === gid) delete st.impL[h];
    });
    Object.keys(st.ai724Load || {}).forEach(function (k) {
      if (st.ai724Load[k] === gid) delete st.ai724Load[k];
    });
    t724RescoreLoad(st);         /* 删掉最低降幅那栋后按剩余分表重算第 2 款得分 */
    if (!st.s || st.s[6] === '' || st.s[6] == null) { delete st.ai724Score2; delete st.ai724Score; }
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function t724TableHTML(c, st, b, bi) {
    var ev = st.ev || (st.ev = {});
    var rows = b.r || [];
    function fill(key) {
      return '<textarea class="fill ta-fill" rows="1" data-ek="' + key +
        '" placeholder="点击填写">' + esc(ev[key] || '') + '</textarea>';
    }
    function one(gid) {
      var main = !gid, p = main ? 't3_' : ('g724_' + gid + '_');
      var nk = main ? 't3_H_0_1' : ('g724_' + gid + '_name');
      var h = '<div class="tb724-block">';
      if (!main) {
        h += '<div class="tb724-bar no-print"><a class="tb724-del" data-gid="' + gid +
          '" title="删除这张表">✕ 删除本表</a></div>';
      }
      h += '<div class="scroll-x"><table class="tbl ev-tbl tb724-tbl" data-bi="' + bi +
        '" style="width:100%;min-width:680px;table-layout:fixed">' +
        '<colgroup><col style="width:26%"><col style="width:12%"><col style="width:31%"><col style="width:31%"></colgroup>' +
        '<thead><tr><th class="tb724-name"><input class="fill-in bld-in" data-ek="' + nk +
        '" value="' + esc(ev[nk] || '') + '" maxlength="30" placeholder="输入楼栋" ' +
        'title="填写本表对应的楼栋，如 1栋、A栋"></th>' +
        '<th>单位</th><th>参照建筑（限值）</th><th>实际建筑</th></tr></thead><tbody>';
      for (var r = 0; r < 3; r++) {
        h += '<tr><td>' + esc((rows[r] && rows[r][0] && rows[r][0].v) || '') + '</td>' +
          '<td>' + esc((rows[r] && rows[r][1] && rows[r][1].v) || '') + '</td>' +
          '<td>' + fill(p + r + '_2_1') + '</td><td>' + fill(p + r + '_3_1') + '</td></tr>';
      }
      h += '<tr><td>' + esc((rows[3] && rows[3][0] && rows[3][0].v) || '负荷降低幅度') + '</td>' +
        '<td>' + esc((rows[3] && rows[3][1] && rows[3][1].v) || '％') + '</td>' +
        '<td colspan="2">' + fill(p + '3_2_2') + '</td></tr></tbody></table></div></div>';
      return h;
    }
    var out = '<div class="tb724-wrap" data-imp-scope="load">';
    t724Order(st).forEach(function (item) { out += one(item === 'main' ? '' : item); });
    out += '<div class="tbl-ops no-print"><a class="btn sm ghost tb724-add" data-pos="bottom" ' +
      'title="新增的表格放在最下面">＋ 增加一个表格</a></div></div>';
    return out;
  }

  /* 负荷表多文件：一个文件对应一栋楼，自动找空表或新增表，只写目标表，不覆盖已有表。 */
  function t724LoadPrefix(gid) { return gid === 'main' ? 't3_' : ('g724_' + gid + '_'); }
  function t724TableHasData(st, gid) {
    var pre = t724LoadPrefix(gid), ev = (st && st.ev) || {};
    var nameKey = gid === 'main' ? 't3_H_0_1' : (pre + 'name');
    return Object.keys(ev).some(function (k) {
      if (k === nameKey) return false;             /* 只填楼栋名不算表里有数据 */
      return k.indexOf(pre) === 0 && String(ev[k] == null ? '' : ev[k]).trim() !== '';
    });
  }
  function t724TakeTable(st) {
    var order = t724Order(st), i, gid;
    for (i = 0; i < order.length; i++) {
      gid = order[i];
      if (!t724TableHasData(st, gid)) return gid;
    }
    gid = t724NextId(st);
    st.tb724 = order.concat([gid]);
    return gid;
  }
  function t724SetName(st, gid, name) {
    if (!name) return;
    var nk = gid === 'main' ? 't3_H_0_1' : ('g724_' + gid + '_name');
    if (!String(st.ev[nk] || '').trim()) st.ev[nk] = name;
  }
  function t724MoveLoadKeys(st, set, gid) {
    var pre = t724LoadPrefix(gid);
    Object.keys(set || {}).forEach(function (k) {
      if (!/^t3_/.test(k)) return;
      var dst = pre + k.slice(3);
      if (String(st.ev[dst] == null ? '' : st.ev[dst]).trim() === '') st.ev[dst] = set[k];
    });
  }
  /* 从工程名称的括号里取楼栋：如「…建设工程（2#托育）」「…（1#幼儿园）」。 */
  function t724NameFromText(txt) {
    var lines = String(txt || '').replace(/\r/g, '').split('\n');
    var scan = [], i, l;
    for (i = 0; i < lines.length && i < 80; i++) {
      l = lines[i].trim();
      if (!l) continue;
      if (/工\s*程\s*名\s*称|项\s*目\s*名\s*称/.test(l)) {
        scan.push(l);
        if (lines[i + 1]) scan.push(lines[i + 1].trim());
        if (lines[i + 2]) scan.push(lines[i + 2].trim());
      }
    }
    if (!scan.length) {
      for (i = 0; i < lines.length && i < 40; i++) if (lines[i].trim()) scan.push(lines[i].trim());
    }
    var re = /[（(]([^（）()]{1,30})[）)]/g, m, last = '';
    var building = /(?:[0-9A-Za-z一二三四五六七八九十]+\s*[#＃号]|栋|楼|座|托育|幼儿园|学校|住宅|办公|商业|厂房|宿舍|食堂|车库|公寓|酒店)/;
    while ((m = re.exec(scan.join('\n'))) !== null) {
      var v = m[1].replace(/\s+/g, '').trim();
      if (v && building.test(v)) last = v;
    }
    if (last) return last;
    /* 括号里没有，就看工程名称行尾（如「…项目-活动中心 1 栋」→「活动中心1栋」） */
    var nmLine = null;
    scan.forEach(function (x) { if (!nmLine && /工\s*程\s*名\s*称|项\s*目\s*名\s*称/.test(x)) nmLine = x; });
    if (nmLine) {
      var tail = nmLine.replace(/\s+/g, '').replace(/^(?:工程|项目)名称(?:[：:]|\s)*/, '')
        .replace(/^[^：:]{0,10}[：:]/, '');
      var seg = tail.split(/[-－—–]/);
      var end = seg[seg.length - 1] || '';
      if (end && end.length <= 24 && building.test(end)) return end;
    }
    return '';
  }

  function t724NameFromFile(name, txt) {
    var fromTxt = t724NameFromText(txt);
    if (fromTxt) return fromTxt.slice(0, 30);
    var fn = String(name || '').replace(/\.[A-Za-z0-9]{1,8}$/, '');
    var re = /([0-9A-Za-z一二三四五六七八九十]{1,8}(?:栋|号楼|#楼))/;
    var m = fn.match(re) || String(txt || '').match(re);
    if (m) return m[1];
    var base = fn.replace(/^[0-9０-９.\-_\s]+/, '')
      .replace(/(?:围护结构|供暖空调|全年计算负荷|负荷计算书|节能率计算书|计算书).*$/, '').trim();
    return base ? base.slice(0, 30) : '';
  }
  function t724ScoreFromRate(rate) {
    return rate >= 3 ? Math.min(10, 5 + Math.floor(rate - 3)) : 0;
  }
  /* 7.2.4 / 7.2.8 共用：由总负荷/总能耗行的参照值、设计值反算降低幅度 */
  function energyRateFromPair(ev, p) {
    ev = ev || {};
    var ca = t726Num(ev[p + '2_2_1']), cb = t726Num(ev[p + '2_3_1']);
    if (ca == null || !(ca > 0) || cb == null) return null;
    return Math.round((1 - cb / ca) * 1000) / 10;
  }
  function t724RateFields(gid) {
    return [t724LoadPrefix(gid) + '3_2_2'];
  }
  /* 7.2.4 负荷表多栋楼：综合全部已有分表取最低负荷降幅，计算第 2 款得分 */
  function t724LoadRateOf(st, gid) {
    var ev = (st && st.ev) || {}, p = t724LoadPrefix(gid);
    var r = t726Num(ev[p + '3_2_2']);
    if (r == null) r = energyRateFromPair(ev, p);
    return r;
  }
  function t724AllLoadRates(st) {
    var out = [];
    t724Order(st).forEach(function (gid) {
      var r = t724LoadRateOf(st, gid);
      if (r != null) out.push(r);
    });
    return out;
  }
  function t724RescoreLoad(st, keep) {
    if (!st) return null;
    var rates = t724AllLoadRates(st);
    st.s = st.s || [];
    if (!rates.length) {
      if (!keep) {
        st.s[6] = '';
        /* 若第 1 款仍有分，保留 's' 标记语义；仅当两款皆空时才清空 st.ql */
        st.q = '';
        if (st.s[0] == null || String(st.s[0]).trim() === '') st.ql = '';
      }
      return null;
    }
    var min = Math.min.apply(null, rates);
    if (!keep || !String(st.s[6] == null ? '' : st.s[6]).trim()) {
      st.s[6] = String(t724ScoreFromRate(min));
      if (!keep || (!String(st.q || '').trim() && !String(st.ql || '').trim())) { st.ql = 's'; st.q = ''; }
    }
    return min;
  }
  /* 用户改了总负荷的参照值/设计值：用当前两格数据重算降幅并覆盖旧降幅，避免继续沿用旧得分 */
  function t724SetRateFromPair(st, gid) {
    if (!st) return null;
    st.ev = st.ev || {};
    var rate = energyRateFromPair(st.ev, t724LoadPrefix(gid));
    var text = rate == null ? '' : String(rate);
    var fields = t724RateFields(gid);
    fields.forEach(function (k) { st.ev[k] = text; });
    return { rate: rate, text: text, fields: fields };
  }
  /* 检查手填降幅与参照值/设计值算出的降幅是否矛盾；gid 为空时扫描全部楼栋表 */
  function t724RateConflict(st, gid) {
    if (!st) return null;
    var ev = st.ev || {}, gids = gid ? [gid] : t724Order(st);
    for (var i = 0; i < gids.length; i++) {
      var p = t724LoadPrefix(gids[i]);
      var calc = energyRateFromPair(ev, p);
      var stored = t726Num(ev[p + '3_2_2']);
      if (calc == null || stored == null) continue;
      if (Math.abs(stored - calc) > 0.05) {
        return { gid: gids[i], stored: stored, calc: calc, fields: t724RateFields(gids[i]) };
      }
    }
    return null;
  }
  /* 识别一份负荷计算书并写入一张表；返回 gid 为空表示没识别到负荷数据。 */
  /* 负荷表按文件内容去重：同一个文件已经填进某张表且表里还有数据，就不再重复加表。 */
  function t724LoadDup(hash) {
    var st = cs('7.2.4'), rec = ((st && st.impL) || {})[hash];
    if (!rec || !rec.gid) return null;
    if (rec.gid !== 'main' && !(Array.isArray(st.tb724) && st.tb724.indexOf(rec.gid) >= 0)) return null;
    return t724TableHasData(st, rec.gid) ? rec : null;
  }
  function t724MarkLoad(hash, name, gid) {
    var st = cs('7.2.4');
    st.impL = st.impL || {};
    st.impL[hash] = { n: name || '', gid: gid };
  }

  function t724LoadOne(text, name) {
    var st = cs('7.2.4'); st.ev = st.ev || {};
    var norm = normDocText(text), hash = textHash(norm);
    var old = t724LoadDup(hash);
    if (old) return { res: null, gid: '', n: 0, rate: null, dup: true, hash: hash, old: old, evi: null };
    var set = {};
    var evr = recEviWrap('7.2.4', function () {
      return rules724(norm, set, { col: 5, scope: 'load', quiet: true, noScore: true });
    });
    var res = evr.res;
    var has = Object.keys(set).some(function (k) { return /^t3_/.test(k); });
    if (!has) return { res: res, gid: '', n: 0, rate: null, dup: false, hash: hash, evi: null };
    var gid = t724TakeTable(st);
    t724MoveLoadKeys(st, set, gid);
    t724SetName(st, gid, t724NameFromFile(name, text));
    t724MarkLoad(hash, name, gid);
    var eviIn = evr.evi['7.2.4'] || {}, eviOut = {}, pre = t724LoadPrefix(gid);
    Object.keys(eviIn).forEach(function (k) {
      if (/^t3_/.test(k)) eviOut[pre + k.slice(3)] = eviIn[k];
      else eviOut[k] = eviIn[k];
    });
    var nmKey = gid === 'main' ? 't3_H_0_1' : (pre + 'name');
    if (!eviOut[nmKey]) eviOut[nmKey] = { s: 'doc', by: '从文件名/工程名称提取楼栋' };
    var rate = parseFloat(st.ev[t724LoadPrefix(gid) + '3_2_2']);
    var eviMaps = {}; eviMaps['7.2.4'] = eviOut;
    return { res: res, gid: gid, n: (res.hit || 0), rate: isFinite(rate) ? rate : null, dup: false, hash: hash, evi: eviMaps };
  }
  /* 把一张额外负荷表整理成 Word 表格行：表头只填楼栋，数据行只动单位/参照/实际，
     楼栋名与数值全部取 st.ev 里的 g724_ 键，导出时复制成独立表格。 */
  function t724ExportRows(st, gid) {
    var ev = st.ev || {}, b = BY['7.2.4'] && BY['7.2.4'].ev[3], pre = 'g724_' + gid + '_', rows = [];
    if (!b) return rows;
    rows.push({
      vals: [ev[pre + 'name'] || '', null, null, null],
      alls: [true, false, false, false]
    });
    for (var r = 0; r < 3; r++) {
      rows.push({
        vals: [null, (b.r[r] && b.r[r][1] && b.r[r][1].v) || '',
          ev[pre + r + '_2_1'] || '', ev[pre + r + '_3_1'] || ''],
        alls: [false, true, true, true]
      });
    }
    rows.push({
      vals: [null, (b.r[3] && b.r[3][1] && b.r[3][1].v) || '％', ev[pre + '3_2_2'] || ''],
      alls: [false, true, true]
    });
    return rows;
  }

  /* 7.2.8 建筑能耗表：每个建筑一张，可追加多张；主表上方用模板自带的
     「建筑能耗降低幅度：__ %」段落，追加表各自带一行同样的输入。
     表序存在 st.tb728 中，'main' 是模板原表，其余是追加表的 gN 编号。 */
  function t728Order(st) {
    var raw = (st && Array.isArray(st.tb728)) ? st.tb728 : [], out = [], seen = {};
    raw.forEach(function (id) {
      if ((id === 'main' || /^g\d+$/.test(id)) && !seen[id]) { seen[id] = 1; out.push(id); }
    });
    if (!seen.main) out.unshift('main');
    return out;
  }

  function t728NextId(st) {
    var mx = +st.g728 || 0;
    t728Order(st).forEach(function (id) {
      if (/^g\d+$/.test(id)) mx = Math.max(mx, +id.slice(1) || 0);
    });
    st.g728 = mx + 1;
    return 'g' + st.g728;
  }

  function add728Table() {
    var id = getCUR().id, st = cs(id);
    st.tb728 = t728Order(st);
    var gid = t728NextId(st);
    st.tb728.push(gid);
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function del728Table(gid) {
    var id = getCUR().id, st = cs(id);
    st.tb728 = t728Order(st).filter(function (x) { return x !== gid; });
    Object.keys(st.ev || {}).forEach(function (k) {
      if (k.indexOf('g728_' + gid + '_') === 0) delete st.ev[k];
    });
    Object.keys(st.imp728 || {}).forEach(function (h) {
      if (st.imp728[h] && st.imp728[h].gid === gid) delete st.imp728[h];
    });
    Object.keys(st.ai728File || {}).forEach(function (k) {
      if (st.ai728File[k] === gid) delete st.ai728File[k];
    });
    t728Rescore(st);             /* 删表后按剩余分表重算第 1 款得分 */
    if (!st.s || st.s[0] === '' || st.s[0] == null) delete st.ai728Score;
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function t728Prefix(gid) { return gid === 'main' ? 't2_' : ('g728_' + gid + '_'); }
  /* 主表的降低幅度用模板自带的「建筑能耗降低幅度：__ %」段落（m1_0）；
     追加表各有一行同样的输入，键单独存。楼栋写在「建筑能耗降低幅度」前的下划线上。 */
  function t728BldKey(gid) { return gid === 'main' ? 't2_name' : ('g728_' + gid + '_name'); }
  function t728PctKey(gid) { return gid === 'main' ? 'm1_0' : ('g728_' + gid + '_pct'); }

  function t728TableHTML(c, st, b, bi) {
    var ev = st.ev || (st.ev = {});
    var rows = b.r || [];
    function fill(key) {
      return '<textarea class="fill ta-fill" rows="1" data-ek="' + key +
        '" placeholder="点击填写">' + esc(ev[key] || '') + '</textarea>';
    }
    function one(gid) {
      var main = gid === 'main', p = t728Prefix(gid), pk = t728PctKey(gid), bk = t728BldKey(gid);
      var h = '<div class="tb724-block tb728-block">';
      /* 主表的百分比就是上方模板段落，不再重复一行；追加表各自带一行降低幅度。 */
      if (!main) {
        h += '<div class="tb728-bar no-print">' +
          '<input class="fill-in tb728-bld-in" data-ek="' + bk + '" value="' + esc(ev[bk] || '') +
          '" maxlength="30" title="' + esc(ev[bk] || '楼栋（可留空，写在降低幅度前面）') + '">' +
          '<span class="tb728-pct-lab">建筑能耗降低幅度：</span>' +
          '<input class="fill-in tb728-pct-in" data-ek="' + pk + '" value="' + esc(ev[pk] || '') +
          '" maxlength="12" placeholder="点击填写">' +
          '<span class="tb728-pct-unit">%</span>' +
          '<a class="tb728-del" data-gid="' + gid + '" title="删除这张表">✕ 删除本表</a>' +
          '</div>';
      }
      h += '<div class="scroll-x"><table class="tbl ev-tbl tb728-tbl" data-bi="' + bi +
        '" style="width:100%;min-width:680px;table-layout:fixed">' +
        '<colgroup><col style="width:34%"><col style="width:14%"><col style="width:26%"><col style="width:26%"></colgroup>' +
        '<thead><tr><th>建筑分项能耗</th><th>单位</th><th>能耗约束值</th><th>实际能耗</th></tr></thead><tbody>';
      for (var r = 0; r < rows.length; r++) {
        var label = r === 3 ? '建筑能耗降低幅度' : ((rows[r] && rows[r][0] && rows[r][0].v) || '');
        var unit = (rows[r] && rows[r][1] && rows[r][1].v) || '';
        h += '<tr><td>' + esc(label) + '</td><td>' + esc(unit) + '</td>' +
          '<td>' + fill(p + r + '_2_1') + '</td><td>' + fill(p + r + '_3_1') + '</td></tr>';
      }
      h += '</tbody></table></div></div>';
      return h;
    }
    var out = '<div class="tb724-wrap tb728-wrap">';
    t728Order(st).forEach(function (gid) { out += one(gid); });
    out += '<div class="tbl-ops no-print"><a class="btn sm ghost tb728-add" ' +
      'title="新增的表格放在最下面">＋ 增加一个表格</a></div></div>';
    return out;
  }

  /* 额外建筑能耗表整理成 Word 表格行：数据行带单位与数值，
     最后一行固定写「建筑能耗降低幅度」；表前另加一行降低幅度百分比。 */
  function t728ExportRows(st, gid) {
    var ev = st.ev || {}, b = BY['7.2.8'] && BY['7.2.8'].ev[2];
    if (!b) return [];
    var pre = t728Prefix(gid), rows = [];
    rows.push({
      vals: ['建筑分项能耗', null, null, null],
      alls: [true, false, false, false]
    });
    (b.r || []).forEach(function (row, r) {
      var label = r === 3 ? '建筑能耗降低幅度' : ((row[0] && row[0].v) || '');
      var unit = (row[1] && row[1].v) || '';
      rows.push({
        vals: [label, unit, ev[pre + r + '_2_1'] || '', ev[pre + r + '_3_1'] || ''],
        alls: [true, true, true, true]
      });
    });
    return rows;
  }


  /* 7.2.8 得分：第 1 款（设计能耗 vs GB 55015）降低 5%→6 分、10%→8 分、15%→10 分 */
  function t728ScoreFromRate(rate) {
    return rate >= 15 ? 10 : rate >= 10 ? 8 : rate >= 5 ? 6 : 0;
  }
  /* 7.2.8 多栋楼：综合全部已有分表取最低能耗降低幅度 */
  function t728RateOf(st, gid) {
    var ev = (st && st.ev) || {}, p = t728Prefix(gid);
    var r = t726Num(ev[t728PctKey(gid)]);
    if (r == null) r = t726Num(ev[p + '3_3_1']);
    if (r == null) r = energyRateFromPair(ev, p);
    return r;
  }
  function t728AllRates(st) {
    var out = [];
    t728Order(st).forEach(function (gid) {
      var r = t728RateOf(st, gid);
      if (r != null) out.push(r);
    });
    return out;
  }
  function t728Rescore(st, keep) {
    if (!st) return null;
    var rates = t728AllRates(st);
    st.s = st.s || [];
    if (!rates.length) {
      if (!keep) { st.s[0] = ''; st.ql = ''; st.q = ''; }
      return null;
    }
    var min = Math.min.apply(null, rates);
    if (!keep || !String(st.s[0] == null ? '' : st.s[0]).trim()) {
      st.s[0] = String(t728ScoreFromRate(min));
      if (!keep || (!String(st.q || '').trim() && !String(st.ql || '').trim())) { st.ql = 's'; st.q = ''; }
    }
    return min;
  }
  /* 7.2.8 的降低幅度同时存在顶部段落（m1_0/g728_*_pct）和表内末行（t2_3_3_1/g728_*_3_3_1） */
  function t728RateFields(gid) {
    return [t728PctKey(gid), t728Prefix(gid) + '3_3_1'];
  }
  /* 用户改了总能耗的参照值/设计值：重算降幅并同步顶部段落和表内末行两处旧值 */
  function t728SetRateFromPair(st, gid) {
    if (!st) return null;
    st.ev = st.ev || {};
    var rate = energyRateFromPair(st.ev, t728Prefix(gid));
    var text = rate == null ? '' : String(rate);
    var fields = t728RateFields(gid);
    fields.forEach(function (k) { st.ev[k] = text; });
    return { rate: rate, text: text, fields: fields };
  }
  /* 检查手填降低幅度与总能耗参照值/设计值算出的降幅是否矛盾；gid 为空时扫描全部楼栋表 */
  function t728RateConflict(st, gid) {
    if (!st) return null;
    var ev = st.ev || {}, gids = gid ? [gid] : t728Order(st);
    for (var i = 0; i < gids.length; i++) {
      var p = t728Prefix(gids[i]);
      var calc = energyRateFromPair(ev, p);
      var stored = t728RateOf(st, gids[i]);
      if (calc == null || stored == null) continue;
      if (Math.abs(stored - calc) > 0.05) {
        return { gid: gids[i], stored: stored, calc: calc, fields: t728RateFields(gids[i]) };
      }
    }
    return null;
  }

  function t728TableHasData(st, gid) {
    var pre = t728Prefix(gid), ev = (st && st.ev) || {}, nameKey = t728BldKey(gid);
    return Object.keys(ev).some(function (k) {
      if (k === nameKey) return false;             /* 只填楼栋名不算表里有数据 */
      return k.indexOf(pre) === 0 && String(ev[k] == null ? '' : ev[k]).trim() !== '';
    });
  }
  /* 找一张还没填的表；全填满了就在最下面加一张新表 */
  function t728TakeTable(st) {
    var order = t728Order(st), i, gid;
    for (i = 0; i < order.length; i++) { gid = order[i]; if (!t728TableHasData(st, gid)) return gid; }
    gid = t728NextId(st);
    st.tb728 = order.concat([gid]);
    return gid;
  }
  /* 本地文件导入：主表即使只填了上方「降低幅度」也算已占用，避免覆盖或张冠李戴 */
  function t728TakeTableForFile(st) {
    var order = t728Order(st), ev = (st && st.ev) || {}, i, gid;
    for (i = 0; i < order.length; i++) {
      gid = order[i];
      var pk = t728PctKey(gid);
      if (!t728TableHasData(st, gid) && String(ev[pk] == null ? '' : ev[pk]).trim() === '') return gid;
    }
    gid = t728NextId(st);
    st.tb728 = order.concat([gid]);
    return gid;
  }
  /* 同一个文件（内容一样）已经填进某张表且表里还有数据，就不再重复加表 */
  function t728Dup(hash) {
    var st = cs('7.2.8'), rec = ((st && st.imp728) || {})[hash];
    if (!rec || !rec.gid) return null;
    if (rec.gid !== 'main' && !(Array.isArray(st.tb728) && st.tb728.indexOf(rec.gid) >= 0)) return null;
    return t728TableHasData(st, rec.gid) ? rec : null;
  }
  function t728Mark(hash, name, gid) {
    var st = cs('7.2.8');
    st.imp728 = st.imp728 || {};
    st.imp728[hash] = { n: name || '', gid: gid };
  }
  /* 识别一份建筑能耗计算书，写入一张表：表空了就占那张，表都满了自动加表 */
  function t728One(text, name) {
    var st = cs('7.2.8'); st.ev = st.ev || {};
    var norm = normDocText(text), hash = textHash(norm);
    var old = t728Dup(hash);
    if (old) return { res: null, gid: '', n: 0, rate: null, dup: true, hash: hash, old: old, evi: null };
    var set = {};
    var evr = recEviWrap('7.2.8', function () { return rules728(norm, set); });
    var res = evr.res;
    var keys = Object.keys(set).filter(function (k) { return /^t2_/.test(k); });
    if (!keys.length) return { res: res, gid: '', n: 0, rate: null, dup: false, hash: hash, evi: null };
    var gid = t728TakeTableForFile(st);
    var eviIn = evr.evi['7.2.8'] || {}, eviOut = {};
    Object.keys(eviIn).forEach(function (k) {
      if (/^t2_/.test(k)) eviOut[(gid === 'main' ? 't2_' : ('g728_' + gid + '_')) + k.slice(3)] = eviIn[k];
      else if (k === 'm1_0') eviOut[t728PctKey(gid)] = eviIn[k];
      else if (k === 'm0_0') eviOut['m0_0'] = eviIn[k];
    });
    keys.forEach(function (k) {
      var rest = k.slice(3);                       /* 0_2_1 */
      var dst = (gid === 'main' ? 't2_' : ('g728_' + gid + '_')) + rest;
      if (String(st.ev[dst] == null ? '' : st.ev[dst]).trim() === '') st.ev[dst] = set[k];
    });
    var bld = t724NameFromFile(name, text);
    /* 气候分区是上方共用的那一格（m0_0），不跟表走：空着才写 */
    if (set['m0_0'] && !String(st.ev['m0_0'] || '').trim()) st.ev['m0_0'] = set['m0_0'];
    if (bld && !String(st.ev[t728BldKey(gid)] || '').trim()) {
      st.ev[t728BldKey(gid)] = bld;
      eviOut[t728BldKey(gid)] = { s: 'doc', by: '从文件名/工程名称提取楼栋' };
    }
    var pct = set['t2_3_3_1'], pk = t728PctKey(gid);
    if (pct != null && String(st.ev[pk] == null ? '' : st.ev[pk]).trim() === '') st.ev[pk] = pct;
    t728Mark(hash, name, gid);
    var rate = pct == null ? null : parseFloat(pct);
    var eviMaps = {}; eviMaps['7.2.8'] = eviOut;
    return { res: res, gid: gid, n: res.hit || 0, rate: isFinite(rate) ? rate : null, dup: false, hash: hash, evi: eviMaps };
  }

  /* 新增行的单元格结构：从宿主模板行克隆，保留勾选/多段/单位结构。
   导入历史报告时也要按同一规则重建，所以单独提出来给 report-io.js 共用。 */
  function cloneInsCells(cells) {
    var clonePart = function (p) {
      if (!p) return {};
      if (p.cb) return { cb: 1 };
      if (p.in) return { in: 1 };
      if (p.br) return { br: 1 };
      if (p.v != null) return { v: p.v };
      return {};
    };
    return (cells || []).map(function (cell) {
      if (!cell) return { v: '', s: 1, add: 1 };
      var sp = cell.s || 1;
      if (cell.hid || cell.rs > 1) return { hid: 1, s: sp };
      var o = { s: sp, add: 1 };
      if (cell.items) {
        o.items = cell.items.slice();
        /* 模板单元格的复选框文本保存在 parts 里，必须一起复制；
           否则新增行只能画出复选框，导出时拼不出 √/□ 文字。 */
        if (cell.parts) o.parts = cell.parts.map(clonePart);
      } else if (cell.parts) {
        o.parts = cell.parts.map(clonePart);
      } else if (cell.cb1) o.cb1 = 1;
      else o.v = '';
      if (cell.bt) o.bt = cell.bt;
      return o;
    });
  }

  function addTbRow(id, bi, afterKey) {
    var c = BY[id], st = cs(id), b = c.ev[bi];
    var seq = tbSeq(b, bi, st, id), anchor = null;
    if (afterKey === '__last') anchor = seq.length ? seq[seq.length - 1] : null;
    else seq.forEach(function (e) { if (e.key === afterKey) anchor = e; });
    if (!anchor) return;
    var cells = cloneInsCells(anchor.cells);
    st.ins = st.ins || {};
    var insList = (st.ins[bi] = st.ins[bi] || []);
    /* 表里可能已经有 a1、a2… 这样的行键（模板行/上次导入），id 撞了会被表格当成同一行丢掉 */
    var used = {};
    (seq || []).forEach(function (e) { used[e.key] = 1; });
    insList.forEach(function (e) { if (e && e.id) used[e.id] = 1; });
    var nid = '';
    do { st.ic = (st.ic || 0) + 1; nid = 'a' + st.ic; } while (used[nid]);
    insList.push({ id: nid, after: anchor.key, cells: cells });
    return nid;
  }

  function delTbRow(id, bi, key) {
    var c = BY[id], st = cs(id), b = c.ev[bi];
    var seq = tbSeq(b, bi, st, id), idx = -1;
    seq.forEach(function (e, i) { if (e.key === key) idx = i; });
    if (idx < 0) return;
    if (seq[idx].cells.some(function (x) { return x && x.rs > 1; })) return toast('分组标题行不能删除');
    var prev = seq[idx - 1] ? seq[idx - 1].key : 'H';
    var insList = (st.ins && Array.isArray(st.ins[bi])) ? st.ins[bi] : [];
    if (key.charAt(0) === 'a') {
      /* 删除新增行时，挂在这行下面的新增行接到它的上一层锚点，避免变成孤儿；
         st.ins 从未初始化过时不能直接访问 st.ins[bi]（会抛 TypeError）。 */
      var target = null;
      insList.forEach(function (o) { if (o && o.id === key) target = o; });
      var parent = (target && target.after) ? target.after : prev;
      insList = insList.filter(function (o) { return o && o.id !== key; });
      insList.forEach(function (o) { if (o && o.after === key) o.after = parent; });
      if (st.ins) { if (insList.length) st.ins[bi] = insList; else delete st.ins[bi]; }
    } else {
      /* 删除模板原有行：只登记删除标记，不把新增子行改挂到表头/上一行；
         子行继续挂在被删行下面，由 tbSeq 按原位置展开、导出时仍按原模板行克隆。 */
      st.del = st.del || {};
      (st.del[bi] = st.del[bi] || {})[+key.slice(1)] = 1;
    }
  }

  /* ---- 评价要点里「选项」的互斥规则 ----
     1) 整组只能选一个（互斥/分类项）：是/否、所在地、建筑层数、结构类型、停车方式等；
     2) 「以上皆无 / 以上皆不是」这类排他项：勾上它要清掉同组其他勾选，勾其他项要清掉它。
     注：BIM 技术阶段（规划设计/施工建造/运行维护）按「应用了几个阶段」累计评分，
         三个阶段可同时勾选，不能放进互斥组。 */
  var SINGLE_ITEM_SETS = [
    '低层|多层|中高层|高层',
    '机械式停车库|地下停车库|停车楼|其他方式',
    '托儿所|幼儿园|中小学校|以上皆不是'
  ];
  var REGION_RE = /^(华北|东北|西北|华中|华东|华南|西南)$/;
  function optsSingle(itemsIn) {
    var items = (itemsIn || []).map(function (x) { return String(x).trim(); });
    if (items.length < 2) return false;
    var hasY = false, hasN = false;
    items.forEach(function (x) { if (x === '是') hasY = true; else if (x === '否') hasN = true; });
    if (items.length === 2 && hasY && hasN) return true;                       /* 是 / 否 */
    if (items.every(function (x) { return REGION_RE.test(x); })) return true;  /* 项目所在地 */
    var joined = items.join('|');
    /* 同一格并列「居建达 30% / 公建达 10%」这类两种口径：本项目只适用其中一条 */
    if ((/居建|住宅/.test(joined)) && (/公建|公共建筑/.test(joined))) return true;
    var key = items.join('|');
    return SINGLE_ITEM_SETS.indexOf(key) >= 0;
  }
  function optsExclIdx(itemsIn) {
    var items = itemsIn || [];
    for (var i = 0; i < items.length; i++) {
      if (/^(以上皆[无不是]|皆无|均无|无上述情况)$/.test(String(items[i]).trim())) return i;
    }
    return -1;
  }

  /* 模板把单选方框拆在 mix 段落里，没有现成组标记。
     这里按模板块、以及同段内成对的「□是 □否」生成互斥组键，
     只影响点击，不改原有 ev 键和导入/导出格式。 */
  function mixSingleKeys(id, bi, b) {
    var cbs = [], labels = [], keys = [];
    (b.parts || []).forEach(function (pt, pi) {
      if (!pt.cb) return;
      cbs.push(pi);
      var s = '';
      for (var j = pi + 1; j < b.parts.length; j++) {
        var q = b.parts[j];
        if (q.cb || q.br) break;
        if (q.v != null) s += q.v;
        if (q.in) break;
      }
      labels.push(s.replace(/[\s\u3000]/g, ''));
    });
    if (!cbs.length) return keys;
    var all = function (k) { cbs.forEach(function (_, i) { keys[i] = k; }); return keys; };
    if (id === '5.2.10' && bi === 0) return all('sg_5210_climate');
    if (id === '7.2.1' && (bi === 1 || bi === 2)) return all('sg_721_' + bi);
    if (id === '7.1.8' && bi === 1) return all('sg_718_shape');
    if (id === '8.1.1' && bi === 3) return all('sg_811_city');
    if (id === '8.2.3' && bi === 15) return all('sg_823_green');
    /* 7.2.13 建筑类型、8.2.9 住宅/公共建筑、5.1.6 集中/非集中供暖、
       7.2.15 结构类型允许同时勾选，不做互斥。 */
    /* 同一段里成对出现「□是 □否」：每对单独互斥，不能把整段四框都并成一组 */
    for (var i = 0; i + 1 < labels.length; i++) {
      if (/^[（(]?是/.test(labels[i]) && /^[（(]?否/.test(labels[i + 1])) {
        var k2 = 'sg_' + id + '_' + bi + '_' + i;
        keys[i] = k2; keys[i + 1] = k2;
        i++;
      }
    }
    return keys;
  }

  function evalHTML(c, st) {
    var ev = st.ev || (st.ev = {}), out = '', lastNote = '';
    /* 同一道题干若被模板拆成连续多个 opts 块（如 8.1.6「场地内是否有以下建筑或设施」
       拆成前 3 项和「其他…/以上皆无」两块），标记为同组，排他项「以上皆无」要清掉整组前面的勾选 */
    var optsGroupOf = {};
    (function () {
      var evs = c.ev || [];
      for (var oi = 0; oi < evs.length; oi++) {
        if (evs[oi].t !== 'opts') continue;
        var oj = oi;
        while (oj < evs.length && evs[oj].t === 'opts') oj++;
        if (oj - oi > 1) {
          var og = c.id + '_' + oi;
          for (var ok = oi; ok < oj; ok++) optsGroupOf[ok] = og;
        }
        oi = oj - 1;
      }
    })();
    c.ev.forEach(function (b, bi) {
      /* 7.2.1 的「建筑气候区划」「楼层数」在模板里是得分自评表头，界面已由顶部
         「评价条件」统一勾选并同步导出键；评价要点卡片不再重复渲染同样的勾选框 */
      if (c.id === '7.2.1' && (bi === 1 || bi === 2)) return;
      if (b.bt && !btOK({ bt: b.bt }, c.id)) return;
      var btHd = btHeadingBlock(b);
      if (btHd) {
        out += '<div class="ev-h ev-mix"><span class="bt-auto" title="按首页「项目基本信息 → 建筑类型」自动勾选">' +
          (btTicked(b.bt) ? '☑ ' : '□ ') + esc(btHd) + '</span></div>';
        return;
      }
      /* 7.2.15：模板的「结构类型」勾选框在得分自评，这三块（□混凝土结构/□钢结构/□混合结构）不再放评价要点 */
      if (c.id === '7.2.15' && (bi === 0 || bi === 8 || bi === 13)) return;
      if (c.id === '7.2.7' && bi === 5) out += '<div class="imp-zone ev-727-zone-lux" data-imp-scope="lux">';
      if (c.id === '7.2.7' && bi === 7) out += '</div><div class="imp-zone ev-727-zone-aux" data-imp-scope="aux">';
      if (b.t === 'p') {
        var v = b.v;
        var mm = v.match(/（(\d+)\s*字以内）|\((\d+)\s*字以内\)/);
        if (mm) lastNote = mm[1] || mm[2];
        var cls = /[：:]$/.test(v) ? 'ev-sh'
          : (!/[。；;，,]$/.test(v) && v.length <= 16 ? 'ev-h' : 'ev-p');
        if (b.b && cls !== 'ev-h') cls += ' b';
        if (c.id === '7.2.4' && /供暖空调全年计算负荷/.test(v)) {
          out += '<div class="' + cls + ' ev-724-load-head" data-imp-scope="load">' + esc(v) +
            '<a class="btn sm ghost no-print ev724-load-import" data-id="7.2.4" data-scope="load" ' +
            'title="只识别下方供暖空调全年计算负荷（可多文件），不会改动上面的围护结构热工性能表">识别供暖空调全年计算负荷（可多文件）</a>' +
            '<a class="btn sm ghost no-print ev724-clear-load" data-id="7.2.4" data-scope="load" ' +
            'title="只清空下面的供暖空调全年计算负荷表内容，保留已增加的表；上面的围护结构热工性能表保留">清空表格</a></div>';
        } else if (c.id === '7.2.7' && bi === 7) {
          out += '<div class="' + cls + ' ev-727-aux-head">' + esc(v) +
            '<a class="btn sm ghost no-print ev727-aux-import" data-id="7.2.7" data-scope="aux" ' +
            'title="只识别下方电力变压器和水泵、风机及其他电气装置两张表，不动上面的照明功率设计值表；可多文件">' +
            '识别电力变压器 / 水泵、风机及其他电气装置节能评价（可多文件）</a>' +
            '<a class="btn sm ghost no-print ev727-aux-clear" data-id="7.2.7" data-scope="aux" ' +
            'title="只清空下面的电力变压器表和水泵、风机等设备表内容（第 3 款得分一并清），上面的照明功率设计值表保留">清空表格</a></div>';
        } else {
          out += '<div class="' + cls + '">' + esc(v) + '</div>';
        }
      } else if (b.t === 'opts') {
        if (b.q) out += '<div class="ev-sh">' + esc(b.q) + '</div>';
        var bSingle = optsSingle(b.items), bExcl = optsExclIdx(b.items);
        var ogKey = optsGroupOf[bi] || '';
        out += '<div class="ev-opts"' + (bSingle ? ' data-single="1"' : '') +
          (ogKey ? ' data-og="' + esc(ogKey) + '"' : '') +
          (bSingle ? ' title="本组只能选其一"' : '') + '>';
        b.items.forEach(function (it, ii) {
          var okey = 'o' + bi + '_' + ii;
          var on = !!ev[okey];
          out += '<span class="opt-i' + (on ? ' on' : '') + '" data-opts="' + okey + '"' +
            (ii === bExcl ? ' data-excl="1"' : '') + '><i>' +
            (on ? '√' : '□') + '</i>' + esc(it) + '</span>';
          /* 模板里「其他」后面跟一道填写横线 */
          if (/^其他/.test(String(it))) {
            var otk = okey + '_t', otv = ev[otk] || '';
            out += '<input class="fill-in opt-other" data-ek="' + otk + '" value="' + esc(otv) +
              '" size="' + Math.max(8, otv.length + 2) + '" placeholder="请填写">';
          }
        });
        out += '</div>';
      } else if (b.t === 'mix') {
        var mcls = b.h ? 'ev-h' : 'ev-p';
        var lasts = b.parts.filter(function (x) { return x.v != null; }).pop();
        if (!b.h && lasts && /[：:]$/.test(lasts.v.trim())) mcls = 'ev-sh';
        if (b.b && mcls !== 'ev-h') mcls += ' b';
        out += '<div class="' + mcls + ' ev-mix">';
        if (c.id === '7.2.8' && bi === 1) {
          var bldK = t728BldKey('main');
          out += '<input class="fill-in tb728-inline-bld" data-ek="' + bldK + '" value="' + esc(ev[bldK] || '') +
            '" maxlength="30" title="' + esc(ev[bldK] || '楼栋（可留空，写在降低幅度前面）') + '">';
        }
        var fi = 0, ci2 = 0, singleKeys = mixSingleKeys(c.id, bi, b);
        var partHTML = function (pt) {
          if (pt.br) return '<span class="brk"></span>';   /* 模板里同一段落内的换行 */
          if (pt.v != null) return '<span>' + esc(pt.v) + '</span>';
          if (pt.cb) {                            /* 段落内的方框（与模板一致） */
            var ck3 = 'mc' + bi + '_' + (ci2++);
            var on3 = !!ev[ck3];
            var sg3 = singleKeys[ci2 - 1] || '';
            return '<span class="opt-i only' + (on3 ? ' on' : '') + '" data-opts="' + ck3 + '"' +
              (sg3 ? ' data-sgl="' + sg3 + '" title="本组只能选其一"' : '') +
              '><i>' + (on3 ? '√' : '□') + '</i></span>';
          }
          var mk = 'm' + bi + '_' + (fi++);
          var mv = ev[mk] || '';
          /* 8.1.1「住区位于气候区」：行内下划线样式下拉，空值时显示「点击填写」，
             点开可选气候区（Ⅰ~Ⅵ，不含Ⅶ）；旧项目手填值保留为额外选项避免丢值 */
          if (c.id === '8.1.1' && bi === 2) {
            var z811 = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'].map(function (z) { return z + '气候区'; });
            var o811 = '<option value="">点击填写</option>';
            z811.forEach(function (zv) {
              o811 += '<option value="' + esc(zv) + '"' + (mv === zv ? ' selected' : '') + '>' + esc(zv) + '</option>';
            });
            /* 历史项目里手填的旧值（如「夏热冬暖」）：保留为额外选项，避免打开就丢值 */
            if (mv && z811.indexOf(mv) < 0 && mv !== 'Ⅶ气候区') {
              o811 += '<option value="' + esc(mv) + '" selected>' + esc(mv) + '</option>';
            }
            return '<select class="fill-in ev-sel-811' + (mv ? '' : ' is-ph') + '" data-ek="' + mk + '" title="选择住区所在的建筑气候区">' + o811 + '</select>';
          }
          var ro5211 = c.id === '5.2.11' && bi === 2 && mk === 'm2_1';
          return '<input class="fill-in' + (ro5211 ? ' ro-fill' : '') + '" data-ek="' + mk + '" value="' + esc(mv) +
            '"' + (ro5211 ? ' readonly title="按可控遮阳调节措施面积 ÷ 有阳光直射的外窗和幕墙透明部分面积自动计算"' : '') +
            ' size="' + Math.max(5, mv.length + 2) + '" placeholder="点击填写">';
        };
        /* 把「□是 □否」这类「方框 + 短选项」聚成不可断行的一组，
           免得窄屏下只有"否"被挤到下一行 */
        var pig = [];
        b.parts.forEach(function (pt) {
          var short = pt.v != null &&
            /^[\s\u3000]*[（(]?(是|否|有|无|能|不能|满足|不满足|免费|收费|合格|不合格)[）)]?[\s\u3000、，,；;]*$/.test(pt.v);
          var last = pig[pig.length - 1];
          if ((pt.cb || short) && last && last.nw) last.items.push(pt);
          else pig.push({ nw: !!(pt.cb || short), items: [pt] });
        });
        pig.forEach(function (g2) {
          var inner = g2.items.map(partHTML).join('');
          out += (g2.nw && g2.items.length > 1) ? '<span class="nw">' + inner + '</span>' : inner;
        });
        out += '</div>';
      } else if (b.t === 'in') {
        var key = 'n' + bi;
        var cleanBtnHtml = '<button type="button" class="btn sm ghost btn-clean-ta" data-clean-ta="textarea" title="合并从 PDF 复制粘贴带来的句中断行，保留自然分段">整理断行</button>';
        out += '<div class="ta-clean-wrap"><textarea class="big" data-ek="' + key + '"' +
          (b.loc != null ? ' data-loc="' + esc(b.loc) + '"' : '') +
          ' placeholder="请在此填写简要说明…">' +
          esc(ev[key] || '') + '</textarea>' +
          (lastNote ? (function () {
            var n0 = String(ev[key] || '').replace(/\r/g, '').length;
            var r0 = taPill(n0, parseInt(lastNote, 10) || 0);
            return '<div class="hint ta-count' + (r0.over ? ' over' : '') + (r0.near ? ' near' : '') +
              '" data-max="' + lastNote + '">' + cleanBtnHtml + '<span class="ta-pill">' + esc(r0.text) + '</span></div>';
          })() : ('<div class="ta-bar">' + cleanBtnHtml + '</div>')) + '</div>';
        lastNote = '';
            } else if (b.t === 'tb') {
        /* 7.2.4 的负荷表按“一栋一张表”渲染，可追加多张，表头可填楼栋 */
        if (c.id === '7.2.4' && bi === 3) {
          out += t724TableHTML(c, st, b, bi);
          return;
        }
        if (c.id === '7.2.8' && bi === 2) {
          out += t728TableHTML(c, st, b, bi);
          return;
        }
        var ncol = spanSum(b.h);
        /* 列数多的表（如 7.1.1 热工参数表）不强制等宽：等宽会把前面的固定文字列撑得过宽，
           把右侧「参照值」「点击填写」挤出可视区，改为按内容自适应 */
        var wide = ncol >= 8;
        var w = (100 / ncol).toFixed(3);
        var cg = '<colgroup>';
        if (!wide) for (var ci = 0; ci < ncol; ci++) cg += '<col style="width:' + w + '%">';
        cg += '</colgroup>';
        /* 普通表格按 96px/列设最小宽度（原 190/172 让 5.1.1 这类 7 列表在 1024px 窗口
           被强制撑到 1204px 而横向截断）；8 列及以上的自动布局表按 60px/列兜底，窄到放不下时再横向滚动 */
        var perW = wide ? 60 : 96;
        var seq = tbSeq(b, bi, st, c.id);
        var seqNo = 0;   /* 5.2.2 序号列自动编号，不再让用户填 */
        var impSec = (c.id === '7.2.4' && bi === 1) ? ' data-imp-scope="thermal"' : '';
        out += '<div class="tb-block" style="margin:10px 0"' + impSec + '><div class="scroll-x">' +
          '<table class="tbl ev-tbl' + (wide ? ' ev-tbl-auto' : '') + '" data-bi="' + bi + '" style="width:100%;min-width:' +
          Math.max(wide ? 620 : 560, ncol * perW) + 'px;table-layout:' + (wide ? 'auto' : 'fixed') + '">' + cg +
          /* 表头与表体同处一个 tbody：跨 thead/tbody 的 rowspan 会被浏览器截断，
             而模板里「房间类型」这类表头是纵向跨到下一行的 */
          '<tbody>';
        seq.forEach(function (ent, si) {
          var head = ent.key === 'H';
          var cells = ent.cells || [];
          if (!head) seqNo++;
          var row711 = c.id === '7.1.1' && !head && ent.base != null ? t711RowEval(st, ent.base) : null;
          var needRef711 = !!(row711 && row711.needRef);
          var tds = [];
          var pad = head ? 0 : Math.max(0, ncol - spanSum(cells));
          for (var k0 = 0; k0 < pad; k0++) tds.push('<td></td>');
          var pos = pad;
          cells.forEach(function (cell, cix) {
            var sp = cell.s || 1, col = pos;
            pos += sp;
            if (cell.hid) return;              /* 模板中纵向合并的延续格：不输出 */
            var fail711 = row711 && row711.failByCol ? row711.failByCol[col] : null;
            var colspan = sp > 1 ? ' colspan="' + sp + '"' : '';
            if (cell.rs > 1) {
              var rs2 = tbSpan(seq, si, cell.rs);
              if (rs2 > 1) colspan += ' rowspan="' + rs2 + '"';
            }
            var key = 't' + bi + '_' + (ent.base != null ? ent.base : ent.id) + '_' + col + '_' + sp;
            var keyAttr = esc(key);
            if (head) { tds.push('<th' + colspan + '>' + (esc(cell.v) || '　') + '</th>'); return; }
            if (c.id === '5.2.2' && col === 0) {
              tds.push('<td class="num"' + colspan + '>' + seqNo + '</td>');
              return;
            }
            if (cell.items && cell.items.length) {
              /* 单元格内多选框（模板里的方框，同步支持单选与「以上皆无」排他） */
              var tSgl = optsSingle(cell.items), tExc = optsExclIdx(cell.items);
              var oh = '<td' + colspan + ' class="td-opts"><div class="cell-opts"' +
                (tSgl ? ' data-single="1"' : '') + '>';
              cell.items.forEach(function (it, k) {
                var ok = key + '_' + k, on = !!ev[ok];
                oh += '<span class="opt-i' + (on ? ' on' : '') + '" data-opts="' + esc(ok) + '"' +
                  (k === tExc ? ' data-excl="1"' : '') + '><i>' +
                  (on ? '√' : '□') + '</i>' + esc(it) + '</span>';
              });
              tds.push(oh + '</div></td>');
            } else if (cell.cb1) {
              var on1 = !!ev[key];
              var cbFail = !!(row711 && row711.anyFail);
              var cbNeed = !cbFail && needRef711;
              var cbCls = 'td-cb' + (cbFail ? ' t711-fail' : (cbNeed ? ' t711-warn' : ''));
              var cbTitle = cbFail ? ('不满足：' + t711RowFailText(row711)) : (cbNeed ? '缺少参照值，无法判定，请人工核对' : '');
              tds.push('<td' + colspan + ' class="' + cbCls + '"' +
                (cbTitle ? ' title="' + esc(cbTitle) + '"' : '') +
                '><span class="opt-i only' + (on1 ? ' on' : '') +
                '" data-opts="' + keyAttr + '"><i>' + (on1 ? '√' : '□') + '</i></span>' +
                (cbFail ? '<span class="cell-warn cell-fail">不满足</span>' : (cbNeed ? '<span class="cell-warn">缺参照值</span>' : '')) + '</td>');
            } else if (cell.parts && cell.parts.length) {
              /* 文字 + 行内填空（如“…寿命：___ 年”） */
              var ph2 = '<td' + colspan + ' class="td-mix' + (fail711 ? ' t711-fail-cell' : '') + '"' +
                (fail711 ? ' title="' + esc(fail711.text + '，不满足') + '"' : '') + '>';
              var pk = 0;
              cell.parts.forEach(function (pt) {
                if (pt.v != null) ph2 += '<span>' + esc(pt.v) + '</span>';
                else {
                  var xk = key + '_x' + (pk++), xv = ev[xk] || '';
                  ph2 += '<input class="fill-in" data-ek="' + esc(xk) + '" value="' + esc(xv) +
                    '" size="' + Math.max(5, xv.length + 2) + '" placeholder="点击填写">';
                }
              });
              tds.push(ph2 + '</td>');
            } else if (/^选择一项[。.]?$/.test(String(cell.v || ''))) {
              /* 模板里的 Word 下拉内容控件（6.2.3「是否免费」列）：渲染成「是 / 否」下拉 */
              var selK = key, selV = ev[selK] || '';
              tds.push('<td' + colspan + ' class="td-sel"><select class="ev-sel" data-ek="' + esc(selK) + '">' +
                '<option value="">选择一项</option>' +
                '<option value="是"' + (selV === '是' ? ' selected' : '') + '>是</option>' +
                '<option value="否"' + (selV === '否' ? ' selected' : '') + '>否</option>' +
                '</select></td>');
            } else if (cell.v) {
              var btLblE = !!(cell.bt && (cell.bt === 'r' || cell.bt === 'p') &&
                /^(住宅建筑|公共建筑)$/.test(String(cell.v).replace(/[\s\u3000]/g, '')));
              tds.push('<td' + colspan + (btLblE ? ' title="按首页「项目基本信息 → 建筑类型」自动勾选" style="white-space:nowrap"' : '') + '>' +
                (btLblE ? (btTicked(cell.bt) ? '☑ ' : '□ ') : '') + esc(cell.v) + '</td>');
            } else {
              tds.push('<td' + colspan + (fail711 ? ' class="t711-fail-cell" title="' + esc(fail711.text + '，不满足') + '"' : '') +
                '><textarea class="fill ta-fill" rows="1" data-ek="' + keyAttr + '"' +
                (cell.loc != null ? ' data-loc="' + esc(cell.loc) + '"' : '') +
                ' placeholder="点击填写">' + esc(ev[key] || '') + '</textarea></td>');
            }
          });
          if (!head && ent.canAdd) {
            var ops = '<span class="row-ops no-print">' +
              '<b class="rc-add" data-bi="' + bi + '" data-rk="' + esc(ent.key) + '" title="在这一行下面插入一行">＋</b>' +
              (ent.canDel ? '<b class="rc-del" data-bi="' + bi + '" data-rk="' + esc(ent.key) + '" title="删除这一行">✕</b>' : '') +
              '</span>';
            var li = tds.length - 1;
            if (li >= 0) tds[li] = tds[li].replace(/<\/t[dh]>$/, ops + '</td>');
            else tds.push('<td class="rowops-td">' + ops + '</td>');
          }
          var trCls711 = row711 && row711.anyFail ? ' class="t711-fail-row"' : (needRef711 ? ' class="t711-warn-row"' : '');
          out += '<tr' + (head ? ' class="ev-head"'
            : ' data-rk="' + esc(ent.key) + '"' + trCls711) + '>' + tds.join('') + '</tr>';
        });
        out += '</tbody></table></div></div>';
      }
    });
    if (c.id === '7.2.7') out += '</div>';
    return out;
  }

    /* ================= 多栋建筑：标出决定最终得分的控制楼栋 ================= */
  function bldNameOrLabel(name, idx) {
    var nm = String(name == null ? '' : name).trim();
    return nm || ('楼栋' + (idx + 1) + '（未填名称）');
  }
  function pctText(v) {
    var n = +v;
    if (!isFinite(n)) return String(v == null ? '' : v);
    return String(Math.round(n * 100) / 100);
  }
  function t724LoadDetails(st) {
    var out = [];
    t724Order(st).forEach(function (gid, idx) {
      var rate = t724LoadRateOf(st, gid);
      if (rate == null || !isFinite(+rate)) return;
      var ev = (st && st.ev) || {};
      var nk = gid === 'main' ? 't3_H_0_1' : ('g724_' + gid + '_name');
      out.push({ gid: gid, name: bldNameOrLabel(ev[nk], idx), rate: +rate });
    });
    return out;
  }
  function t728Details(st) {
    var out = [];
    t728Order(st).forEach(function (gid, idx) {
      var rate = t728RateOf(st, gid);
      if (rate == null || !isFinite(+rate)) return;
      var ev = (st && st.ev) || {};
      out.push({ gid: gid, name: bldNameOrLabel(ev[t728BldKey(gid)], idx), rate: +rate });
    });
    return out;
  }
  function bldControlHintHTML(id, st) {
    if (id !== '7.2.4' && id !== '7.2.8') return '';
    st = st || cs(id) || {};
    var details = id === '7.2.4' ? t724LoadDetails(st) : t728Details(st);
    if (!details.length) return '';
    var rates = details.map(function (r) { return r.rate; });
    var min = Math.min.apply(null, rates);
    var winners = details.filter(function (r) { return Math.abs(r.rate - min) < 1e-9; });
    var score = id === '7.2.4' ? t724ScoreFromRate(min) : t728ScoreFromRate(min);
    var winTxt = winners.map(function (r) { return '<b>' + esc(r.name) + '</b>'; }).join('、');
    var rowTxt = id === '7.2.4' ? '第2款负荷' : '第1款能耗';
    var labelTxt = id === '7.2.4' ? '负荷降低幅度' : '能耗降低幅度';
    var lead = details.length > 1 ? (rowTxt + '按全部楼栋取最低：')
      : (rowTxt + '当前仅 1 栋有数据：');
    var html = '<div class="ev-note bld-control-hint no-print" data-bld-control="' + id + '">' +
      '<b>多栋建筑控制楼栋</b><span>' + lead + winTxt +
      '（' + labelTxt + ' ' + esc(pctText(min)) + '%，对应 ' + esc(String(score)) + ' 分）' +
      (details.length > 1 ? '；其余楼栋不决定该款得分。' : '。');
    var s = st.s || [];
    function hasScore(i) { return s[i] !== '' && s[i] != null && isFinite(+s[i]); }
    if (id === '7.2.4' && hasScore(0) && hasScore(6)) {
      var a = +s[0], b = +s[6];
      if (b < a) html += ' 第1款热工 ' + esc(String(a)) + ' 分、第2款负荷 ' + esc(String(b)) +
        ' 分，本条最终由第2款（上述控制楼栋）决定。';
      else if (a < b) html += ' 第1款热工 ' + esc(String(a)) + ' 分低于第2款负荷 ' + esc(String(b)) +
        ' 分，本条最终按第1款热工计分（热工多栋按最低值）。';
      else html += ' 第1款热工与第2款负荷均为 ' + esc(String(a)) + ' 分。';
    }
    if (st.ql === 'q' && String(st.q == null ? '' : st.q).trim() !== '') {
      html += '（当前自评得分手选 ' + esc(String(st.q).trim()) + ' 分，以手选覆盖为准）';
    }
    html += '</span></div>';
    return html;
  }

    return { btWant: btWant, btOK: btOK, tbSeq: tbSeq, tbSpan: tbSpan, iaRowKeys: iaRowKeys, t724Order: t724Order, t724NextId: t724NextId, add724Table: add724Table, del724Table: del724Table, t724TableHTML: t724TableHTML, t724LoadPrefix: t724LoadPrefix, t724TableHasData: t724TableHasData, t724TakeTable: t724TakeTable, t724SetName: t724SetName, t724MoveLoadKeys: t724MoveLoadKeys, t724NameFromText: t724NameFromText, t724NameFromFile: t724NameFromFile, t724ScoreFromRate: t724ScoreFromRate, t724LoadRateOf: t724LoadRateOf, t724AllLoadRates: t724AllLoadRates, t724RescoreLoad: t724RescoreLoad, t724RateFields: t724RateFields, t724SetRateFromPair: t724SetRateFromPair, t724RateConflict: t724RateConflict, t724LoadDup: t724LoadDup, t724MarkLoad: t724MarkLoad, t724LoadOne: t724LoadOne, t724ExportRows: t724ExportRows, t728Order: t728Order, t728NextId: t728NextId, add728Table: add728Table, del728Table: del728Table, t728Prefix: t728Prefix, t728BldKey: t728BldKey, t728PctKey: t728PctKey, t728TableHTML: t728TableHTML, t728ExportRows: t728ExportRows, t728ScoreFromRate: t728ScoreFromRate, t728RateOf: t728RateOf, t728AllRates: t728AllRates, t728Rescore: t728Rescore, t728RateFields: t728RateFields, t728SetRateFromPair: t728SetRateFromPair, t728RateConflict: t728RateConflict, t728TableHasData: t728TableHasData, t728TakeTable: t728TakeTable, t728TakeTableForFile: t728TakeTableForFile, t728Dup: t728Dup, t728Mark: t728Mark, t728One: t728One, bldControlHintHTML: bldControlHintHTML, cloneInsCells: cloneInsCells, addTbRow: addTbRow, delTbRow: delTbRow, optsSingle: optsSingle, optsExclIdx: optsExclIdx, mixSingleKeys: mixSingleKeys, evalHTML: evalHTML, SINGLE_ITEM_SETS: SINGLE_ITEM_SETS, REGION_RE: REGION_RE };
  };
})(typeof window !== 'undefined' ? window : globalThis);
