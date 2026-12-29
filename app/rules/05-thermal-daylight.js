/* GB/T 50378 本地识别规则模块：5.1.7 围护结构热工、5.2.8 采光、5.2.9 自然通风。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["05-thermal-daylight"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var aiPct = scope.aiPct;
    var recEvi = scope.recEvi;
    var sndPut = scope.sndPut;
  function thermIs(id) { return id === '5.1.7'; }
  function thermPos(s) {
    var t = String(s || '');
    if (/屋面|屋顶/.test(t)) return '屋顶';
    if (/东/.test(t)) return '东外墙';
    if (/西/.test(t)) return '西外墙';
    return '';
  }
  function thermCond(s) {
    var t = String(s || '');
    if (/自然通风/.test(t)) return '自然通风房间';
    if (/空调/.test(t)) return '空调房间';
    return '';
  }
  function thermRowList() {
    var c = BY['5.1.7'], st = cs('5.1.7');
    if (!c || !c.ev || !c.ev[13] || !st) return [];
    st.ev = st.ev || {};
    var seq = tbSeq(c.ev[13], 13, st, '5.1.7'), last = '', out = [];
    function cellTxt(e, col) {
      var cell = (e.cells || [])[col] || {};
      var v = cell.v != null ? String(cell.v) : '';
      if (v) return v;
      var rid = e.base != null ? e.base : e.key;
      var s = st.ev['t13_' + rid + '_' + col + '_1'];
      return s == null ? '' : String(s);
    }
    seq.forEach(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 5) return;
      var rid = e.base != null ? e.base : e.key;
      var pos = thermPos(cellTxt(e, 0));
      if (pos) last = pos; else pos = last;
      out.push({ id: rid, pos: pos, cond: thermCond(cellTxt(e, 1)) });
    });
    return out;
  }
  function thermFill(list) {
    var out = { n: 0, done: [] }, st = cs('5.1.7');
    if (!st || !list || !list.length) return out;
    var rows = thermRowList();
    list.forEach(function (x) {
      var pos = thermPos(x.position || x.pos), cond = thermCond(x.condition || x.cond);
      var row = null;
      rows.forEach(function (r) {
        if (!row && r.pos === pos && (!cond || r.cond === cond)) row = r;
      });
      if (!row) return;
      var rid = row.id, cnt = { n: 0 };
      var max = x.maxTemp != null ? x.maxTemp : x.max;
      var lim = x.limit != null ? x.limit : x.lim;
      var pass = x.pass;
      if (max != null && isFinite(+max)) sndPut(st, 't13_', rid, 2, (+max).toFixed(2), cnt);
      if (lim != null && isFinite(+lim)) sndPut(st, 't13_', rid, 3, (+lim).toFixed(2), cnt);
      if (pass == null && max != null && lim != null) pass = (+max <= +lim);
      if (pass != null) sndPut(st, 't13_', rid, 4, pass ? '符合' : '不符合', cnt);
      if (cnt.n) out.done.push(pos + ' ' + (cond || row.cond || '') + '：' + (max == null ? '' : max) + ' / ' + (lim == null ? '' : lim));
      out.n += cnt.n;
    });
    return out;
  }
  /* 节能/隔热计算书里的“屋顶外墙计算结论”是一张单值结论表（不是按自然通风/空调分列）：
     类型 | 构造 | 时刻 | 最高温度(℃) | 限值(℃) | 结论
     例：屋顶 / 上:屋顶 / 20:45 / 26.97 / 28.50 / 满足
         外墙（填充墙） / 东:填充墙 / 19:20 / 27.84 / 28.00 / 满足
     同一朝向可能有填充墙、ALC、剪力墙多种构造，取最高温度最大的一组作为该朝向的控制值。 */
  function thermConclusionParse(txt) {
    var all = String(txt || '');
    var at = all.lastIndexOf('屋顶外墙计算结论');
    if (at < 0) return [];
    var seg = all.slice(at);
    var end = seg.search(/(?:^|\n)\s*(?:7\s*透光围护结构|7\.\s*透光围护结构|透光围护结构隔热计算)/);
    if (end > 0) seg = seg.slice(0, end);
    var lines = seg.split(/\r?\n/), rows = {}, order = [];
    var before = all.slice(0, at);
    var natN = (before.match(/自然通风房间\s*[:：]/g) || []).length;
    var acN = (before.match(/空调房间\s*[:：]/g) || []).length;
    /* 计算书正文如果只算了空调房间（或只算了自然通风房间），结论值就落到对应条件；
       两种都算时按本条默认的自然通风条件落表。 */
    var reportCond = (acN && !natN) ? '空调房间' : '自然通风房间';
    var curType = '', curDir = '', max = null, lim = null, curPass = null;
    function addRow() {
      if (!curType || max == null || !isFinite(max)) return;
      var pos = '';
      if (/屋顶|屋面/.test(curType)) pos = '屋顶';
      else if (/外墙/.test(curType) && /东|西/.test(curDir)) pos = curDir === '东' ? '东外墙' : '西外墙';
      if (!pos) return;
      var cond = reportCond;   /* 按计算书实际计算的条件落表（全空调/全自然通风/两者都有时默认自然通风） */
      if (max < -30 || max > 80) return;
      if (lim != null && (lim < -30 || lim > 80)) lim = null;
      var key = pos + '|' + cond;
      if (!rows[key]) { rows[key] = { position: pos, condition: cond, maxTemp: max, limit: lim, pass: curPass }; order.push(key); }
      else if (max > rows[key].maxTemp) { rows[key].maxTemp = max; rows[key].limit = lim; rows[key].pass = curPass; }
      max = null; lim = null; curPass = null;
    }
    function cell(s) {
      s = String(s == null ? '' : s).replace(/[\s\u3000]+/g, ' ').trim();
      if (!s) return;
      if (/^(类型|构造|时刻|最高温度|限值|结论|房间类型)/.test(s)) return;
      if (/^(屋顶|屋面|外墙|热桥)/.test(s) && !/[:：]/.test(s)) { addRow(); curType = s; curDir = ''; return; }
      var dm = s.match(/^(上|下|东|西|南|北)\s*[:：]\s*(.*)$/);
      if (dm) { addRow(); curDir = dm[1]; return; }
      if (/^\d{1,2}\s*[:：]\s*\d{2}/.test(s)) return;       /* 时刻，如 20:45 */
      if (/^(不满足|不符合|不通过|否|×)/.test(s)) { curPass = false; return; }
      if (/^(满足|符合|通过|是|√|☑|✓)/.test(s)) { curPass = true; return; }
      var num = s.match(/-?\d+(?:\.\d+)?/);
      if (!num || !/^[-+]?\d+(?:\.\d+)?$/.test(s)) return;
      var v = parseFloat(num[0]);
      if (!isFinite(v)) return;
      if (max == null) max = v; else if (lim == null) lim = v;
    }
    lines.forEach(function (l) {
      var parts = String(l || '').split('\t');
      parts.forEach(cell);
      if (max != null && !String(l || '').replace(/\s/g, '')) addRow();   /* 空行 = 一行结束；没读到温度时空行不提前收行 */
    });
    addRow();
    return order.map(function (k) { return rows[k]; });
  }

  function thermPadSlash() {
    var st = cs('5.1.7');
    if (!st) return 0;
    st.ev = st.ev || {};
    var rows = thermRowList(), n = 0;
    rows.forEach(function (r) {
      [2, 3, 4].forEach(function (col) {
        var k = 't13_' + r.id + '_' + col + '_1', v = st.ev[k];
        if (v == null || String(v).trim() === '') { st.ev[k] = '/'; n++; }
      });
    });
    return n;
  }

  /* ===== 5.2.8 天然光：住宅 300lx/8h、公建内区、地下空间、公建主要功能空间 4h/d ===== */
  function dayIs(id) { return id === '5.2.8'; }
  function dayKind(s) {
    s = String(s || '');
    if (s.length > 40 || /。|；|，|,/.test(s)) return '';
    if (/室内主要功能空间至少|评价分值|自评得分|评价内容|采光达标统计/.test(s)) return '';
    if (/评分|得\s*\d+\s*分|至少|比例达到|5\.2\.8|按下列规则|评价标准|^[0-9]+[.、]\s*(?:住宅|公共建筑)/.test(s)) return '';
    if (/采光照度达标小时数汇总表|照度达标小时数汇总表/.test(s)) return 'res';
    if (/^住宅(?:建筑|居住建筑)?$/.test(s) || /住宅.{0,30}(?:主要功能空间|采光)/.test(s)) return 'res';
    if (/^公共建筑内区|^公建内区|公建内区|内区.{0,30}采光|内区采光系数/.test(s)) return 'inner';
    if (/公共建筑地下空间|公建地下空间|地下空间|地下室首层|地下空间平均采光/.test(s)) return 'base';
    if (/公共建筑主要功能空间|公建主要功能空间|主要功能空间.{0,40}4h|4h\s*\/\s*d.{0,40}主要功能空间/.test(s)) return 'main';
    if (/4h\s*\/\s*d/i.test(s) && /主要功能空间|采光/.test(s)) return 'main';
    return '';
  }
  /* 从采光计算书/报告里提取四块统计表的「分析区域、达标面积、总面积、达标比例」。
     只认每行至少 3 个数的数据行，表头里的 300lx / 8h/d / 0.5% 不会被当成数据。 */
  function dayParse(text) {
    var blocks = { res: [], inner: [], base: [], main: [] }, cur = '', curMode = '', buf = [], bufLabel = '', pendingTotal = false;
    function pushRow(nums, total, label) {
      if (nums.length < 3) return;
      var a1 = nums[nums.length - 3], a2 = nums[nums.length - 2], pct = nums[nums.length - 1];
      if (curMode === 'res_sum') { var t = a1; a1 = a2; a2 = t; }   /* 汇总表：房间面积在前、达标面积在后 */
      if (a1 > 0 && a2 > 0 && pct > 0) {
        var e1 = Math.abs(pct - a1 / a2 * 100), e2 = Math.abs(pct - a2 / a1 * 100);
        if (e2 + 0.5 < e1) { var t2 = a1; a1 = a2; a2 = t2; }       /* 报告列顺序不一致时按比例关系纠正 */
      }
      if (pct <= 1 && a2 > 0) pct = aiPct(pct, a1, a2);
      if (pct < 0 || pct > 100 || a1 < 0 || a2 < 0) return;
      blocks[cur].push({ a1: a1, a2: a2, pct: pct, total: !!total, label: String(label || '').trim() });
    }
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var s = String(line || '').replace(/\s+/g, ' ').trim();
      if (!s) return;
      if (/本项目满足|五、结论|综上所述|根据《绿色建筑/.test(s)) { cur = ''; curMode = ''; buf = []; bufLabel = ''; pendingTotal = false; return; }
      /* 同样是“达标小时数汇总表”，8h/d 是住宅，4h/d 是公建主要功能空间 */
      if (curMode === 'res_sum' && /4h\s*\/\s*d/i.test(s) && !/8h\s*\/\s*d/i.test(s)) { cur = 'main'; curMode = 'normal'; }
      var k = dayKind(s);
      if (k) {
        cur = k; buf = []; bufLabel = ''; pendingTotal = false;
        curMode = /采光照度达标小时数汇总表|照度达标小时数汇总表/.test(s) ? 'res_sum' : 'normal';
        return;
      }
      if (!cur) return;
      var raw = s.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) || [];
      var nums = raw.map(function (x) { return parseFloat(String(x).replace(/,/g, '')); }).filter(function (x) { return isFinite(x); });
      var total = /合计|汇总/.test(s) || pendingTotal;
      /* 表头：带列名/单位/比例说明，即使碰巧有 3 个数字也不当数据 */
      if (!total && /达标比例|面积（㎡）|采光系数满足|采光照度值不低于|小时数平均|平均采光系数/.test(s)) { buf = []; return; }
      if (/合计|汇总/.test(s) && nums.length < 3) { pendingTotal = true; buf = []; bufLabel = ''; return; }
      if (nums.length >= 3) {
        var toks = s.split(' '), firstNum = toks.findIndex(function (x) { return /^[-+]?\d+(?:,\d{3})*(?:\.\d+)?%?$/.test(x); });
        var label = firstNum > 0 ? toks.slice(0, firstNum).join(' ') : (bufLabel || '');
        if (!label && firstNum === 0 && toks.length >= 4 && /^\d+(?:\.\d+)?$/.test(toks[0])) label = toks[0];
        pushRow(nums, total, label); buf = []; bufLabel = ''; pendingTotal = false; return;
      }
      /* PDF 把每个单元格抽成单独一行时：连续纯数字行先攒着，凑够 3 个再落一行 */
      if (nums.length === 1 && /^[0-9]+(?:,\d{3})*(?:\.\d+)?%?$/.test(s)) {
        buf.push(nums[0]);
        if (buf.length >= 3) { pushRow(buf.slice(-3), pendingTotal, bufLabel); buf = []; bufLabel = ''; pendingTotal = false; }
        return;
      }
      if (/[\u4e00-\u9fa5A-Za-z]/.test(s)) { buf = []; if (nums.length === 0) bufLabel = s; }
    });
    return blocks;
  }
  function dayR(v, pct) {
    if (v == null || !isFinite(v)) return null;
    var q = pct ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
    return String(q) + (pct ? '%' : '');
  }
  function dayTotal(rows) {
    if (!rows || !rows.length) return null;
    var t = rows.filter(function (x) { return x.total; });
    if (t.length) {
      var last = t[t.length - 1];
      return { a1: last.a1, a2: last.a2, pct: last.pct != null ? last.pct : (last.a2 ? last.a1 / last.a2 * 100 : null) };
    }
    var s1 = 0, s2 = 0;
    rows.forEach(function (x) { s1 += x.a1; s2 += x.a2; });
    if (!s2) return null;
    return { a1: s1, a2: s2, pct: s1 / s2 * 100 };
  }
  function dayFillBlocks(blocks, keep) {
    var st = cs('5.2.8'), out = { n: 0, done: [], miss: [] }, c528 = BY['5.2.8'], b528 = c528 && c528.ev && c528.ev[1];
    if (!st || !b528) return out;
    st.ev = st.ev || {}; st.s = st.s || [];
    var seq = tbSeq(b528, 1, st, '5.2.8');
    var cfg = {
      res: { start: 0, data: 4, total: 4, name: '住宅主要功能空间' },
      inner: { start: 6, data: 3, total: 9, name: '公建内区' },
      base: { start: 11, data: 2, total: 13, name: '公建地下空间' },
      main: { start: 15, data: 2, total: 17, name: '公建主要功能空间' }
    };
    function ridOf(ent) { return ent.base != null ? ent.base : ent.id; }
    function targetsFor(g) {
      var arr = [], on = false;
      seq.forEach(function (ent) {
        if (ent.key === 'H') return;
        if (ent.base === g.start) on = true;
        if (ent.base === g.total) { on = false; return; }
        if (on) arr.push(ent);
      });
      return arr;
    }
    function cell(k) { return st.ev[k] == null ? '' : String(st.ev[k]).trim(); }
    function rowVals(rid) { return [1, 2, 3, 4].map(function (col) { return cell('t1_' + rid + '_' + col + '_1'); }); }
    function rowEmpty(rid) {
      return rowVals(rid).every(function (v) { return !v || v === '/'; });
    }
    function rowSig(vals) {
      function n(v) {
        if (v == null || v === '') return '';
        if (String(v).trim() === '/') return '/';
        var x = parseFloat(v);
        return isFinite(x) ? String(Math.round(x * 100) / 100) : String(v).trim();
      }
      return [n(vals[0]), n(vals[1]), n(vals[2]), n(vals[3])].join('|');
    }
    function dataSig(r) { return rowSig([r.label || '', dayR(r.a1), dayR(r.a2), dayR(r.pct, true)]); }
    function writeRow(rid, r) {
      var vals = [r.label || '', dayR(r.a1), dayR(r.a2), dayR(r.pct, true)];
      vals.forEach(function (v, i) {
        if (v == null || v === '') return;
        var k = 't1_' + rid + '_' + (i + 1) + '_1';
        if (keep && cell(k)) return;
        if (cell(k) === String(v)) return;
        st.ev[k] = String(v); out.n++;
      });
    }
    function putTotal(rid, col, val, force) {
      if (val == null) return;
      var k = 't1_' + rid + '_' + col + '_1';
      if (keep && cell(k) && !force) return;
      if (!force && cell(k)) return;
      if (cell(k) === String(val)) return;
      st.ev[k] = String(val); out.n++;
    }
    function blockSum(g) {
      var c1 = 0, c2 = 0, got = false;
      targetsFor(g).forEach(function (ent) {
        var rid = ridOf(ent), v1 = parseFloat(cell('t1_' + rid + '_2_1')), v2 = parseFloat(cell('t1_' + rid + '_3_1'));
        if (isFinite(v1) && isFinite(v2)) { c1 += Math.round(v1 * 100); c2 += Math.round(v2 * 100); got = true; }
      });
      return got && c2 > 0 ? { a1: c1 / 100, a2: c2 / 100, pct: c1 / c2 * 100 } : null;
    }
    Object.keys(cfg).forEach(function (key) {
      var g = cfg[key], rows = (blocks && blocks[key]) || [];
      if (!rows.length) return;
      var data = rows.filter(function (x) { return !x.total; });
      var tot = dayTotal(rows), added = 0;
      var targets = targetsFor(g);
      var existingReal = 0, haveSig = {};
      var prevA1 = parseFloat(cell('t1_' + g.total + '_2_1')), prevA2 = parseFloat(cell('t1_' + g.total + '_3_1'));
      var hadTotal = cell('t1_' + g.total + '_2_1') !== '' || cell('t1_' + g.total + '_3_1') !== '';
      targets.forEach(function (ent) {
        var rid = ridOf(ent);
        if (rowEmpty(rid)) return;
        existingReal++;
        var s = rowSig(rowVals(rid));
        if (s && s.indexOf('|') >= 0) haveSig[s] = 1;
      });
      var prevSum0 = existingReal > 0 ? blockSum(g) : null;
      var prevSynced = false;
      if (hadTotal && prevSum0 && isFinite(prevA1) && isFinite(prevA2)) {
        var prevPct = parseFloat(cell('t1_' + g.total + '_4_1'));
        prevSynced = Math.abs(prevA1 - prevSum0.a1) <= 0.51 && Math.abs(prevA2 - prevSum0.a2) <= 0.51 &&
          (!isFinite(prevPct) || Math.abs(prevPct - prevSum0.pct) <= 0.2);
      }
      var skipped = 0, wrote = 0;
      data.forEach(function (r) {
        var ds = dataSig(r);
        if (ds && haveSig[ds]) { skipped++; return; }
        var t = null, i;
        for (i = 0; i < targets.length; i++) if (rowEmpty(ridOf(targets[i]))) { t = targets[i]; break; }
        if (!t) {
          /* 只填空格模式不自动加行 */
          if (keep) return;
          var last = targets[targets.length - 1];
          if (!last) return;
          addTbRow('5.2.8', 1, last.key);
          seq = tbSeq(b528, 1, st, '5.2.8');
          targets = targetsFor(g);
          t = targets[targets.length - 1];
          added++;
        }
        writeRow(ridOf(t), r);
        wrote++;
        if (ds) haveSig[ds] = 1;
      });
      if (skipped) out.done.push(g.name + '跳过 ' + skipped + ' 行与表内已有数据完全相同的内容');
      if (tot) {
        putTotal(g.total, 2, dayR(tot.a1));
        putTotal(g.total, 3, dayR(tot.a2));
        putTotal(g.total, 4, dayR(tot.pct, true));
        out.done.push(g.name + '：' + dayR(tot.a1) + ' / ' + dayR(tot.a2) + ' ㎡，达标 ' + dayR(tot.pct, true));
      }
      /* 第二份及以后的文件接着写同一块时，合计按两份报告汇总值相加；没有旧合计才回退到逐行求和。
         只填空格模式仅在旧合计为空或与旧数据行一致时才更新合计，避免覆盖人工改过的合计。 */
      if (existingReal > 0 && wrote > 0 && (!keep || !hadTotal || prevSynced)) {
        var bs = null;
        var baseA1 = isFinite(prevA1) ? prevA1 : (prevSum0 ? prevSum0.a1 : null);
        var baseA2 = isFinite(prevA2) ? prevA2 : (prevSum0 ? prevSum0.a2 : null);
        if (tot && baseA1 != null && baseA2 != null && isFinite(baseA1) && isFinite(baseA2) && (baseA2 + tot.a2) > 0) {
          var mA1 = Math.round((baseA1 + tot.a1) * 100) / 100;
          var mA2 = Math.round((baseA2 + tot.a2) * 100) / 100;
          bs = { a1: mA1, a2: mA2, pct: mA1 / mA2 * 100 };
        } else {
          bs = blockSum(g);
        }
        if (bs) {
          putTotal(g.total, 2, dayR(bs.a1), true);
          putTotal(g.total, 3, dayR(bs.a2), true);
          putTotal(g.total, 4, dayR(bs.pct, true), true);
          out.done.push(g.name + '合计按全部数据行重算：' + dayR(bs.a1) + ' / ' + dayR(bs.a2) + ' ㎡，达标 ' + dayR(bs.pct, true));
        }
      }
      /* 没用到的数据行填“/”；已经填了数据的行不动。模板行不够时上面已自动加行。 */
      targetsFor(g).forEach(function (ent) {
        var rid = ridOf(ent);
        if (!rowEmpty(rid)) return;
        [1, 2, 3, 4].forEach(function (col) {
          var k = 't1_' + rid + '_' + col + '_1';
          if (!cell(k)) { st.ev[k] = '/'; out.n++; }
        });
      });
      if (added) out.done.push(g.name + '数据 ' + data.length + ' 行，模板行数不足，已自动加 ' + added + ' 行');
      if (!tot) {
        [2, 3, 4].forEach(function (col) {
          var k = 't1_' + g.total + '_' + col + '_1';
          if (!cell(k)) { st.ev[k] = '/'; out.n++; }
        });
      }
    });
    /* 得分：住宅 12 分；公建内区/地下空间/主要功能空间各 4 分。
       按当前完整表（多文件合并后的全部数据行）重算；当前识别到的块若不足阈值或没有有效数据，清掉旧自动分。 */
    var scores = [
      ['res', 0, 12, 60],
      ['inner', 1, 4, 60],
      ['base', 2, 4, 10],
      ['main', 3, 4, 60]
    ];
    var scoreTouched = false;
    scores.forEach(function (x) {
      var rows = (blocks && blocks[x[0]]) || [];
      if (!rows.length) return;
      var g = cfg[x[0]], cur = null;
      var ta1 = parseFloat(cell('t1_' + g.total + '_2_1')), ta2 = parseFloat(cell('t1_' + g.total + '_3_1'));
      if (isFinite(ta1) && isFinite(ta2) && ta2 > 0) cur = { a1: ta1, a2: ta2, pct: ta1 / ta2 * 100 };
      else cur = blockSum(g);
      var want = (cur && cur.pct >= x[3]) ? String(x[2]) : '';
      var oldS = st.s[x[1]] == null ? '' : String(st.s[x[1]]).trim();
      if (oldS !== want) { st.s[x[1]] = want; if (want) out.n++; }
      scoreTouched = true;
    });
    if (scoreTouched) { st.ql = 's'; st.q = ''; }
    return out;
  }
  function rules528(text, keep) {
    var blocks = dayParse(text), a = dayFillBlocks(blocks, keep), miss = [];
    var names = { res: '住宅 300lx/8h 统计', inner: '公建内区采光', base: '地下空间采光', main: '公建主要功能空间 4h/d' };
    Object.keys(names).forEach(function (k) { if (!(blocks[k] || []).length) miss.push(names[k]); });
    if (!a.done.length) miss.push('没读到采光达标统计（分析区域、达标面积、总面积、达标比例）');
    return { n: a.n, done: a.done, miss: miss, blocks: blocks };
  }

  /* ===== 5.2.9 室内热湿环境：自然通风时间比例 / 人工冷热源Ⅱ级面积比例 ===== */
  function therm529Is(id) { return id === '5.2.9'; }
  function therm529NatScore(r) {
    if (!isFinite(r) || r < 30) return 0;
    return Math.min(8, 2 + Math.floor((r - 30) / 10));
  }
  function therm529ArtScore(r) {
    if (!isFinite(r) || r < 60) return 0;
    return Math.min(8, 5 + Math.floor((r - 60) / 10));
  }
  function therm529Parse(text) {
    var flat = String(text || '').replace(/\s+/g, ' ');
    var natM = flat.match(/自然通风或复合通风工况下[\s\S]{0,240}?运行时(?:长|间)为\s*(\d+)\s*小时[\s\S]{0,200}?时间比例(?:为|达到|达)?\s*(\d+(?:\.\d+)?)\s*%[\s\S]{0,100}?得\s*(\d+)\s*分/);
    var artM = flat.match(/供暖、空调工况下[\s\S]{0,260}?运行时(?:长|间)为\s*(\d+)\s*小时[\s\S]{0,200}?面积比例(?:为|达到|达)?\s*(\d+(?:\.\d+)?)\s*%[\s\S]{0,100}?得\s*(\d+)\s*分/);
    var mixM = flat.match(/加权平均计算后[\s\S]{0,220}?第5\.2\.9条的要求得\s*(\d+)\s*分/);
    var areas = [];
    flat.replace(/汇总\s*([0-9]+(?:\.[0-9]+)?)\s+--/g, function (_, n) { areas.push(parseFloat(n)); });
    var p = { nat: null, art: null, mixed: null, hasMixed: false };
    if (natM) {
      var nt = parseFloat(natM[1]), nr = parseFloat(natM[2]), ns = parseInt(natM[3], 10);
      if (isFinite(nt) && isFinite(nr) && nr >= 0 && nr <= 100) {
        p.nat = { hours: Math.round(nt * nr / 100), total: nt, ratio: nr, score: ns };
      }
    }
    if (artM) {
      var at = parseFloat(artM[1]), ar = parseFloat(artM[2]), as = parseInt(artM[3], 10);
      var area = areas.length ? Math.max.apply(null, areas) : null;
      if (isFinite(at) && at >= 0 && isFinite(ar) && ar >= 0 && ar <= 100) {
        p.art = { area: area, areaII: area != null ? Math.round(area * ar / 100 * 100) / 100 : null, ratio: ar, score: as, runtime: at };
      }
    }
    if (mixM) {
      p.mixed = parseInt(mixM[1], 10);
      p.hasMixed = true;
    }
    if (p.nat && p.art && p.mixed == null) {
      var ntW = isFinite(p.nat.total) ? p.nat.total : 0;
      var atW = isFinite(p.art.runtime) ? p.art.runtime : 0;
      if (ntW + atW > 0) {
        p.mixed = Math.round((p.nat.score * ntW + p.art.score * atW) / (ntW + atW));
      }
    }
    return p;
  }
  function therm529Fill(p, name, keep) {
    var st = cs('5.2.9'), c = BY['5.2.9'], out = { n: 0, done: [], miss: [] };
    if (!st || !c || !p) return out;
    st.ev = st.ev || {}; st.s = st.s || [];
    function cell(k) { return st.ev[k] == null ? '' : String(st.ev[k]).trim(); }
    function f2(v) {
      if (v == null || !isFinite(v)) return null;
      var s = (Math.round(v * 100) / 100).toFixed(2);
      return s.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    }
    function fp(v) { var s = f2(v); return s == null ? null : s + '%'; }
    function rowFree(bi, ri) {
      return [0, 1, 2, 3].every(function (col) {
        var v = cell('t' + bi + '_' + ri + '_' + col + '_1');
        return !v || v === '/';
      });
    }
    function rowSame(bi, ri, data) {
      return [1, 2, 3].every(function (col) {
        var v = data[col];
        return v == null || v === '' || cell('t' + bi + '_' + ri + '_' + col + '_1') === String(v);
      });
    }
    function r529Label(n) {
      n = String(n || '').replace(/^.*[\\\/]/, '').replace(/\.(pdf|PDF)$/, '').trim();
      var m = n.match(/托育|幼儿园|小学|中学|宿舍|办公|住宅|商业|医院/);
      return m ? m[0] : (n ? n.slice(0, 18) : '汇总');
    }
    function fillTable(bi, data, tableName) {
      var b = c.ev[bi];
      if (!b || !b.r || !b.r.length) { out.miss.push(tableName + '表不存在'); return; }
      /* 按 tbSeq 取“当前还存在”的行：用户删掉的行不再写入，手动加的行也可以落数据。 */
      var seq = tbSeq(b, bi, st, '5.2.9').filter(function (e) { return e.key !== 'H'; });
      var rows = seq.map(function (e) { return e.base != null ? e.base : e.id; });
      var row = null, fallback = null, i;
      /* 已有同值行：同一文件重复导入不再新增；旧版“汇总”行同名值则只更新行名 */
      for (i = 0; i < rows.length; i++) {
        if (rowSame(bi, rows[i], data)) {
          var oldLabel = cell('t' + bi + '_' + rows[i] + '_0_1');
          if (!oldLabel || (!keep && (oldLabel === '/' || oldLabel === '汇总'))) {
            st.ev['t' + bi + '_' + rows[i] + '_0_1'] = String(data[0] || '汇总');
            recEvi('t' + bi + '_' + rows[i] + '_0_1', { s: 'doc', by: '按文件名/项目名称填入' + tableName + '表行名称' });
            out.n++;
          }
          return;
        }
      }
      for (i = 0; i < rows.length; i++) {
        if (rowFree(bi, rows[i])) {
          if (fallback == null) fallback = rows[i];
          var vals = [0, 1, 2, 3].map(function (col) { return cell('t' + bi + '_' + rows[i] + '_' + col + '_1'); });
          if (!vals.some(function (v) { return v; })) { row = rows[i]; break; }
        }
      }
      if (row == null) row = fallback;
      if (row == null) { out.miss.push(tableName + '表没有空行，未写入'); return; }
      data.forEach(function (v, ci) {
        if (v == null || v === '') return;
        var k = 't' + bi + '_' + row + '_' + ci + '_1';
        if (cell(k) === String(v)) return;
        if (keep && cell(k)) return;
        st.ev[k] = String(v); out.n++;
        recEvi(k, { s: 'doc', by: '从热舒适报告识别' + tableName + '：' + data[0] + '，第 ' + (ci + 1) + ' 列 ' + v });
      });
      /* 其余空行填“/”，第二份文件可复用这些“/”行，不会并到同一行 */
      for (i = 0; i < rows.length; i++) {
        if (rows[i] === row) continue;
        [0, 1, 2, 3].forEach(function (col) {
          var k = 't' + bi + '_' + rows[i] + '_' + col + '_1';
          if (!cell(k)) {
            st.ev[k] = '/'; out.n++;
            recEvi(k, { s: 'fill', by: '其余空行按惯例填 /' });
          }
        });
      }
    }
    var label = r529Label(name);
    if (p.nat) {
      fillTable(3, [label, f2(p.nat.hours), f2(p.nat.total), fp(p.nat.ratio)], '自然通风');
      out.done.push('自然通风：达标 ' + f2(p.nat.hours) + ' h / 总运行 ' + f2(p.nat.total) + ' h，比例 ' + fp(p.nat.ratio) + '，报告给 ' + p.nat.score + ' 分');
    }
    if (p.art) {
      fillTable(5, [label, f2(p.art.area), f2(p.art.areaII), fp(p.art.ratio)], '人工冷热源');
      out.done.push('人工冷热源：Ⅱ级面积 ' + (f2(p.art.areaII) || '/') + ' / ' + (f2(p.art.area) || '/') + ' ㎡，比例 ' + fp(p.art.ratio) + '，报告给 ' + p.art.score + ' 分');
      if (p.art.area == null) out.miss.push('没读到人工冷热源汇总面积（可手填）');
    }
    var scoreParts = [], scoreVals = [];
    if (p.nat) { scoreParts.push('第 1 款自然通风 ' + p.nat.score + ' 分'); scoreVals.push(p.nat.score); }
    if (p.art) { scoreParts.push('第 2 款人工冷热源 ' + p.art.score + ' 分'); scoreVals.push(p.art.score); }
    /* 第 3 款只在报告明确给出混合工况加权结论时落分；没有混合工况不自动写，留空可手填。 */
    var includeMixed = !!(p.hasMixed && p.mixed != null);
    if (includeMixed) {
      scoreParts.push('第 3 款混合工况 ' + p.mixed + ' 分');
      scoreVals.push(p.mixed);
    } else if (p.mixed != null) {
      scoreParts.push('报告未给混合工况；按第 1/2 款试算 ' + p.mixed + ' 分（未填第 3 款）');
    }
    if (scoreVals.length) {
      /* 多份报告分别导入：只覆盖本次识别到的款，保留之前导入的第 1/2 款和手填第 3 款。
         不能再用 st.s = [] 清空整张分数表，否则后一份报告会把前一份和手填值一起抹掉。 */
      if (!st.s || typeof st.s.length !== 'number') st.s = [];
      var w529 = false;
      if (p.nat) {
        st.s[0] = String(p.nat.score);
        recEvi('s:0', { s: 'calc', by: '自然通风达标时间占比 ' + fp(p.nat.ratio) + ' → 第 1 款 ' + p.nat.score + ' 分' });
      }
      if (p.art) {
        st.s[7] = String(p.art.score);
        recEvi('s:7', { s: 'calc', by: '人工冷热源Ⅱ级面积占比 ' + fp(p.art.ratio) + ' → 第 2 款 ' + p.art.score + ' 分' });
      }
      if (includeMixed) {
        st.s[11] = String(p.mixed);
        recEvi('s:11', { s: 'doc', by: '报告给出混合工况加权结论 ' + p.mixed + ' 分 → 第 3 款' });
      }
      w529 = true;
      if (w529) {
        st.q = '';
        st.ql = 's';                 /* 以识别/明细的款得分为准，清掉得分表手选旧值 */
        out.n += scoreVals.length;
      }
      var allScoreVals = [], sumAll = 0;
      [0, 7, 11].forEach(function (i) {
        var sv = st.s[i];
        if (sv == null || String(sv).trim() === '') return;
        var nv = Number(sv);
        if (!isFinite(nv)) return;
        allScoreVals.push(nv);
        sumAll += nv;
      });
      var avgScore = allScoreVals.length ? sumAll / allScoreVals.length : (scoreVals.reduce(function (a, b) { return a + b; }, 0) / scoreVals.length);
      out.done.push(scoreParts.join('、') + '，当前已填款平均 ' + (Math.round(avgScore * 10) / 10) + ' 分，四舍五入取 ' + Math.round(avgScore) + ' 分');
    } else out.miss.push('没读到 5.2.9 的结论得分');
    return out;
  }
  function rules529(text, name, keep) {
    var p = therm529Parse(text), a = therm529Fill(p, name, keep), miss = a.miss.slice();
    if (!p.nat) miss.push('自然通风时间比例');
    if (!p.art) miss.push('人工冷热源Ⅱ级面积比例');
    return { n: a.n, done: a.done, miss: miss, blocks: p };
  }


  function thermParse(txt) {
    var concl = thermConclusionParse(txt);
    if (concl.length) return concl;
    var lines = String(txt || '').split(/\r?\n/), start = -1, i;
    for (i = 0; i < lines.length; i++) {
      if (/自然通风/.test(lines[i]) && /屋顶|屋面|东外墙|西外墙/.test(lines[i]) && /内表面/.test(lines[i])) { start = i; break; }
    }
    if (start < 0) for (i = 0; i < lines.length; i++) {
      if (/内表面最高温度/.test(lines[i]) && /标准限值|是否符合/.test(lines[i])) { start = i; break; }
    }
    if (start < 0) return [];
    var out = [], last = '';
    for (i = start; i < lines.length && out.length < 6; i++) {
      var t = String(lines[i] || '').replace(/\t/g, ' ').replace(/[\s\u3000]+/g, ' ').trim();
      if (!t) continue;
      if (/^(位置及类型|内表面最高温度|标准限值|是否符合)/.test(t) && !/(屋顶|屋面|东外墙|西外墙)/.test(t)) continue;
      var pm = t.match(/(屋顶|屋面|东外墙|西外墙|东墙|西墙)/);
      if (pm) last = thermPos(pm[1]);
      if (!last) continue;
      var cond = thermCond(t) || '自然通风房间';
      var from = pm ? pm.index + pm[0].length : 0;
      var cp = t.indexOf(cond, from);
      if (cp >= 0) from = cp + cond.length;
      var tail = t.slice(from);
      var nums = (tail.match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter(function (n) {
        return isFinite(n) && n >= -30 && n <= 80;
      });
      if (!nums.length) continue;
      var pass = null;
      if (/不符合|不满足|否/.test(t)) pass = false;
      else if (/符合|满足|√|☑|✓|是/.test(t)) pass = true;
      out.push({
        position: last, condition: cond,
        maxTemp: nums[0], limit: nums.length > 1 ? nums[1] : null, pass: pass
      });
    }
    return out;
  }
  function rules517(txt) {
    var list = thermParse(txt), a = thermFill(list), miss = [];
    var pad = 0;
    if (list.length) pad = thermPadSlash();   /* 报告没算到的格子填“/”，防止再拉另一个文件把两张表合并 */
    if (!list.length) miss.push('自然通风条件下屋顶/东外墙/西外墙的内表面最高温度表（没读到位置、最高温度、限值）');
    else if (!a.n) miss.push('表格已有数据（没识别到的格子已填 /），不覆盖；要换文件请先点“清空表格”');
    return { done: a.done, miss: miss, hit: a.n, n: a.n, rows: list, pad: pad };
  }
    scope.thermIs = thermIs;
    scope.thermPos = thermPos;
    scope.thermCond = thermCond;
    scope.thermRowList = thermRowList;
    scope.thermFill = thermFill;
    scope.thermConclusionParse = thermConclusionParse;
    scope.thermPadSlash = thermPadSlash;
    scope.dayIs = dayIs;
    scope.dayKind = dayKind;
    scope.dayParse = dayParse;
    scope.dayR = dayR;
    scope.dayTotal = dayTotal;
    scope.dayFillBlocks = dayFillBlocks;
    scope.rules528 = rules528;
    scope.therm529Is = therm529Is;
    scope.therm529NatScore = therm529NatScore;
    scope.therm529ArtScore = therm529ArtScore;
    scope.therm529Parse = therm529Parse;
    scope.therm529Fill = therm529Fill;
    scope.rules529 = rules529;
    scope.thermParse = thermParse;
    scope.rules517 = rules517;
  };
})();
