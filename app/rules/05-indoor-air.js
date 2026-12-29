/* GB/T 50378 本地识别规则模块：5.1.1 / 5.2.1 室内空气污染物。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["05-indoor-air"] = function (scope) {
    var BY = scope.BY;
    var toast = scope.toast;
    var save = scope.save;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var renderClause = scope.renderClause;
    var refreshTopNav = scope.refreshTopNav;
    var recEvi = scope.recEvi;
    var normDocText = scope.normDocText;
    var IMP_RULES = scope.IMP_RULES;
    var sndIs = scope.sndIs;
    var luxIs = scope.luxIs;
    var hvIs = scope.hvIs;
    var thermIs = scope.thermIs;
    var dayIs = scope.dayIs;
    var therm529Is = scope.therm529Is;
  var IA_LIM = [0.20, 0.08, 0.03, 0.60, 300];
  var IA_NAME = ['氨', '甲醛', '苯', 'TVOC', '氡'];
  /* 预评估只算材料散发的三项（甲醛/苯/TVOC）时，氨、氡没有数据；
     按标准口径填「/」表示本项未做预评估（不是检测值，可随时改） */
  var IA_MISS_FILL = '/';
  var IA_ROOM = /(主卧室|次卧室|卧室|起居室|客厅|餐厅|厨房|卫生间|浴室|书房|儿童房|老人房|客房|办公室|会议室|接待室|教室|实验室|阅览室|病房|门诊|大堂|走廊|电梯厅|公寓|宿舍|活动室|商店|营业厅|公共区域|休息室|茶水间|开敞办公|包间|报告厅|观众厅)/;

  /* 去掉日期、面积、层号、单位里的数字（"ug/m3" 的 3 会被误当浓度） */
  function iaStrip(s) {
    return String(s || '')
      .replace(/\d{4}\s*[-/年.]\s*\d{1,2}\s*[-/月.]\s*\d{1,2}\s*日?/g, ' ')
      .replace(/\d+(?:\.\d+)?\s*(?:㎡|m2|m²|m3|m³|平方米|平米)/g, ' ')
      .replace(/\/\s*m\s*[23²³]/gi, ' ')
      .replace(/第\s*\d+\s*(?:层|号|页)/g, ' ');
  }
  function iaNums(s) {
    var out = [], re = /(\d+(?:\.\d+)?)/g, m;
    while ((m = re.exec(s))) {
      var v = parseFloat(m[1]);
      if (isFinite(v) && v <= 1000) out.push(v);
    }
    return out;
  }
  /* 表头里的污染物列序（至少认出 3 项才采信）
     注意：normDocText 会吃掉「中文+Tab+中文」之间的 Tab（如「房间类型→氨」），
     表头被粘成一格时列序不可靠，直接放弃、改用数值顺序兜底 */
  function iaHeadCols(cells) {
    var cols = [], hit = 0, multi = 0;
    cells.forEach(function (cell, ci) {
      var s = String(cell || '').replace(/\s/g, '');
      if (!s || /标准值|限值|超标|判定/.test(s)) return;
      var p = -1, n = 0;
      if (/氡/.test(s)) { n++; if (/^氡/.test(s)) p = 4; }
      if (/TVOC|总挥发性有机物/i.test(s)) { n++; if (/^(TVOC|总挥发性)/i.test(s)) p = 3; }
      if (/甲醛/.test(s)) { n++; if (/^甲醛/.test(s)) p = 1; }
      if (/苯/.test(s) && !/甲苯|二甲苯/.test(s)) { n++; if (/^苯/.test(s)) p = 2; }
      if (/氨/.test(s)) { n++; if (/^氨/.test(s)) p = 0; }
      /* 一格多个污染物名，或名字前面还粘着别的字（"房间类型氨"）→ 表头已粘连，弃用 */
      if (n >= 2 || (n === 1 && p < 0)) { multi++; return; }
      if (p >= 0 && cols[p] == null) { cols[p] = ci; hit++; }
    });
    return (multi || hit < 3) ? null : cols;
  }
  /* 限值反查污染物槽位：0氨 1甲醛 2苯 3TVOC 4氡
     兼容 GB/T 18883-2022（甲醛 0.08、苯 0.03、TVOC 0.60、氨 0.20、氡 300）
     与旧版（甲醛 0.10、苯 0.11、氡 400）——报告里「0.00068（限值≤0.08）」这种写法
     自带限值，用它定位污染物比按列序猜可靠，报告缺哪项就空着，绝不错位 */
  function iaLimToP(x) {
    var v = Math.round(parseFloat(x) * 1000) / 1000;
    if (v === 0.2) return 0;
    if (v === 0.08 || v === 0.1) return 1;
    if (v === 0.03 || v === 0.11) return 2;
    if (v === 0.6) return 3;
    if (v === 300 || v === 400) return 4;
    return -1;
  }
  /* 解析「数值（限值≤X）」成组：一组 = 一间房的一条记录 */
  function iaPairs(txt) {
    var flat = String(txt || '').replace(/[\r\n]+/g, ' ');
    var marks = [], m, re = /（\s*限值/g;
    while ((m = re.exec(flat))) marks.push(m.index);
    if (marks.length < 3) return [];
    var vals = marks.map(function (pos) {
      /* 面积和浓度常被排版粘成「131.50.00063」，取末尾那个带小数点的数才是浓度 */
      var w = flat.slice(Math.max(0, pos - 44), pos);
      var ns = w.match(/\d*\.\d+/g);
      if (ns && ns.length) {
        var s = ns[ns.length - 1];
        return { v: parseFloat(s), s: s.charAt(0) === '.' ? '0' + s : s };
      }
      var ints = w.match(/\d+/g);
      return ints ? { v: parseFloat(ints[ints.length - 1]), s: ints[ints.length - 1] } : null;
    });
    var out = [];
    for (var i = 0; i < marks.length; i++) {
      var seg = flat.slice(marks[i], i + 1 < marks.length ? marks[i + 1] : marks[i] + 500);
      var lims = [], lm, lre = /([≤<]\s*)?(\d+(?:\.\d+)?)\s*[）)]/g;
      while ((lm = lre.exec(seg))) {
        /* 有的表格第三项前的「≤」被排版吃掉了，只按"数值+右括号"认，再用限值表过滤 */
        var p = iaLimToP(lm[2]);
        if (p >= 0 && lims.indexOf(p) < 0) lims.push(p);
      }
      if (!lims.length) continue;
      var start = i - lims.length + 1;
      if (start < 0) continue;
      var rec = [null, null, null, null, null], recS = [], ok = 0;
      for (var k = 0; k < lims.length; k++) {
        var vv = vals[start + k];
        if (!vv || vv.v == null) continue;
        if (rec[lims[k]] == null) { rec[lims[k]] = vv.v; recS[lims[k]] = vv.s; ok++; }
      }
      if (ok < 2) continue;
      var code = (seg.match(/RM\s*\d{4,6}/i) || [])[0];
      var rw = seg.match(IA_ROOM);
      var name = '';
      if (rw) name = rw[1] + (code ? '（' + code.replace(/\s+/g, '') + '）' : '');
      else if (code) name = code.replace(/\s+/g, '');
      if (!name && /所有房间平均值|平均/.test(seg)) name = '所有房间平均值';
      if (!name) { var fl = seg.match(/A?-?L\d{2}F/); if (fl) name = fl[0]; }
      out.push({ room: name || ('房间' + (out.length + 1)), v: rec, vs: recS });
    }
    return out;
  }
  /* 文档实际涉及的污染物（按表头里出现的顺序），用于没有限值标注时按"报告自身的列"落位 */
  function iaDocSlots(txt) {
    var lines = String(txt || '').split(/\n+/), best = null;
    lines.forEach(function (l) {
      var s = l.replace(/\s/g, '');
      if (!/甲醛|苯|TVOC|总挥发性有机物|氡|氨/i.test(s)) return;
      var idx = [], re = /氡|总挥发性有机物|TVOC|甲醛|苯|氨/gi, m;
      while ((m = re.exec(s))) {
        var t = m[0], p = -1;
        if (t === '氡') p = 4;
        else if (/^(TVOC|总挥发性)/i.test(t)) p = 3;
        else if (t === '甲醛') p = 1;
        else if (t === '苯') {
          var pre = s.charAt(m.index - 1);
          if (pre !== '甲' && pre !== '苯') p = 2;   /* 排除甲苯、二甲苯 */
        }
        else if (t === '氨') p = 0;
        if (p >= 0 && idx.indexOf(p) < 0) idx.push(p);
      }
      if (!best || idx.length > best.length) best = idx;
    });
    return best && best.length ? best : null;
  }
  function iaCover(rows) {
    var got = [false, false, false, false, false];
    rows.forEach(function (r) { for (var p = 0; p < 5; p++) if (r.v[p] != null) got[p] = true; });
    var have = [], lack = [];
    for (var p = 0; p < 5; p++) (got[p] ? have : lack).push(IA_NAME[p]);
    return { have: have.join('、'), lack: lack.join('、') };
  }
  function iaOver(v) {
    for (var p = 0; p < 5; p++) if (v[p] != null && v[p] > IA_LIM[p]) return true;
    return false;
  }
  /* 比规定限值降低了多少档：20 / 10 / 0（%），用于 5.2.1 的勾选 */
  function iaTier(val, p) {
    var lim = IA_LIM[p];
    if (!(lim > 0) || val == null) return 0;
    var cut = (lim - val) / lim;
    if (cut >= 0.2 - 1e-9) return 20;
    if (cut >= 0.1 - 1e-9) return 10;
    return 0;
  }
  /* 5.2.1 设计值改动时，按 GB/T 18883-2022 限值即时重算「低于规定限值」的 10% / 20% 勾选，
     不再只在导入报告时算一次。 */
  function iaCheck521Row(rid) {
    var st = cs('5.2.1');
    if (!st) return;
    st.ev = st.ev || {};
    var mark = function (col, tier) {
      var base = 't2_' + rid + '_' + col + '_1';
      var k10 = base + '_0', k20 = base + '_1';
      if (tier === 20) { st.ev[k20] = '√'; delete st.ev[k10]; }
      else if (tier === 10) { st.ev[k10] = '√'; delete st.ev[k20]; }
      else { delete st.ev[k10]; delete st.ev[k20]; }
      ['0', '1'].forEach(function (k) {
        var el = document.querySelector('[data-opts="' + base + '_' + k + '"]');
        if (!el) return;
        var on = (tier === 20 && k === '1') || (tier === 10 && k === '0');
        el.classList.toggle('on', on);
        var i = el.querySelector('i');
        if (i) i.textContent = on ? '√' : '□';
      });
    };
    for (var p = 0; p < 5; p++) {
      var dk = 't2_' + rid + '_' + (1 + 2 * p) + '_1';
      var raw = st.ev[dk], v = parseFloat(String(raw == null ? '' : raw).replace(/[^\d.\-]/g, ''));
      var tier = isFinite(v) && raw != null && String(raw).trim() !== '' && String(raw).trim() !== '/'
        ? iaTier(v, p) : 0;
      mark(2 + 2 * p, tier);
    }
  }
  /* PKPM-AQ《室内污染物浓度预评估分析报告》专用解析：
     原报告表格抽取后是「值 值 值 满足 满足 满足 房间编号 房间名」这种流式顺序，
     且面积会和第一个数值粘连（131.50.00063）。按「三个值 + 后面的 RM 编号」取行。 */
  function iaPkpm(txt) {
    var flat = String(txt || '')
      .replace(/\r/g, '')
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\n+/g, ' ')
      .replace(/[ ]{2,}/g, ' ');
    if (!/PKPM|预评估分析报告|预评估/.test(flat)) return [];
    /* 面积和浓度可能直接粘连（131.50.00063）：整段数字取出来再拆出浓度；
       面积固定 2 位小数，最后一个点后是浓度的小数部分，两点之间前 2 位是面积小数。 */
    function pkVal(tok) {
      var s = String(tok || ''), parts = s.split('.');
      if (parts.length <= 2) return parseFloat(s);
      var frac = parts[parts.length - 1];
      var between = parts[parts.length - 2] || '';
      var intPart = between.length > 2 ? between.slice(2) : '';
      return parseFloat((intPart || '0') + '.' + frac);
    }
    var re = /([\d.]+)（限值([\d.]+)（限值([\d.]+)（限值≤[^R]{0,60}?\s(RM\d{5})([\u4e00-\u9fa5]{0,6})/g;
    var out = [], m, guard = 0;
    while ((m = re.exec(flat)) && guard++ < 200) {
      var hcho = pkVal(m[1]), ben = pkVal(m[2]), tvoc = pkVal(m[3]);
      /* 只排除非法/明显串列的数值；0 和超限值都是有效房间数据，要保留并参与超标判定 */
      if (!isFinite(hcho) || hcho < 0 || hcho > 10) continue;
      if (!isFinite(ben) || ben < 0 || ben > 10) continue;
      if (!isFinite(tvoc) || tvoc < 0 || tvoc > 100) continue;
      out.push({
        room: m[5] ? (m[5] + '（' + m[4] + '）') : m[4],
        code: m[4],
        v: [null, hcho, ben, tvoc, null],
        vs: [null, String(hcho), String(ben), String(tvoc), null]
      });
    }
    return out;
  }
  /* PKPM 预评估报告的 PM 表：逐房间「普通教室 131.56 11.30（限值≤25.00) 18.13（限值≤50.00) 满足 RM02005」，
     房间类型取房间名 + RM 编号；楼层汇总行（A-L01F）和"所有房间平均值"都不是房间类型，不采。 */
  function iaPkpmPM(txt) {
    var flat = String(txt || '')
      .replace(/\r/g, '')
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\n+/g, ' ')
      .replace(/[ ]{2,}/g, ' ');
    if (!/PKPM|预评估分析报告|预评估/.test(flat)) return [];
    var re = /(\d+(?:\.\d+)?)（限值≤25(?:\.00)?[）)]\s*(\d+(?:\.\d+)?)（限值≤50(?:\.00)?[）)]/g;
    var out = [], m, guard = 0;
    while ((m = re.exec(flat)) && guard++ < 200) {
      var p25 = parseFloat(m[1]), p10 = parseFloat(m[2]);
      if (!isFinite(p25) || p25 < 0 || p25 > 10000 || !isFinite(p10) || p10 < 0 || p10 > 10000) continue;
      var before = flat.slice(Math.max(0, m.index - 70), m.index);
      if (/所有房间平均值\s*$/.test(before)) continue;
      var tm = before.match(/([\u4e00-\u9fa5]{2,8})\s+\d+(?:\.\d+)?\s*$/);
      var type = tm ? tm[1].replace(/^房间/, '') : '';
      /* 房间名称被排版切断时（如「托小班（RM010…」），用名称兜底，别只剩类型 */
      var nmM = before.match(/([\u4e00-\u9fa5]{2,6})\s*[（(]\s*RM?/);
      var after = flat.slice(m.index + m[0].length, m.index + m[0].length + 80);
      var cm = after.match(/RM(\d{5})/);
      var code = cm ? ('RM' + cm[1]) : '';
      var label = '';
      if (code) label = type ? (type + '（' + code + '）') : code;
      else if (nmM) label = nmM[1];
      else label = type;
      if (!label) continue;
      out.push({ room: label, p25: p25, p10: p10, r25: m[1], r10: m[2], kind: 'room' });
    }
    return out;
  }
  function iaParse(txt) {
    /* PKPM-AQ 预评估报告优先：它的版面是「值 值 值 满足 房间编号」，走通用「限值配对」会认错房间，
       这里按「值三元组 + RM 编号」抓，只取甲醛/苯/TVOC 三项（氨、氡留空） */
    var pk = iaPkpm(txt);
    if (pk.length) return pk;
    var byLim = iaPairs(txt);
    if (byLim.length) return byLim;
    var lines = String(txt || '').split(/\n+/), out = [], order = null;
    var slots = iaDocSlots(txt);
    lines.forEach(function (raw) {
      if (!raw || !raw.trim()) return;
      var cells = raw.split('\t').map(function (s) { return s.trim(); });
      if (!order) order = iaHeadCols(cells);
      var rm = raw.match(IA_ROOM);
      if (!rm) return;
      var v = [null, null, null, null, null], p;
      if (order) {
        for (p = 0; p < 5; p++) {
          if (order[p] == null || cells[order[p]] == null) continue;
          var mm = String(cells[order[p]]).match(/(\d+(?:\.\d+)?)/);
          if (mm) v[p] = parseFloat(mm[1]);
        }
      }
      var got = v.filter(function (x) { return x != null; }).length;
      /* 表头已认出列名：只认名字对得上的，其余留空，不再按顺序补 */
      if (!got) {
        var tail = iaStrip(raw.slice(rm.index + rm[0].length));
        var arr = iaNums(tail);
        /* 「卧室1 0.05 …」或带序号列：多出来的那个整数是房间编号，不是浓度 */
        if (arr.length >= 6 && arr[0] === Math.round(arr[0]) && arr[0] <= 999) arr = arr.slice(1);
        var tgt = slots || [0, 1, 2, 3, 4];
        /* 数值个数多于污染物项数时，先按「设计值/限值」交替剔除 */
        if (arr.length >= tgt.length * 2) arr = arr.filter(function (_, i) { return i % 2 === 0; });
        for (p = 0; p < tgt.length && p < arr.length; p++) v[tgt[p]] = arr[p];
      }
      got = v.filter(function (x) { return x != null; }).length;
      if (got < 2) return;
      out.push({ room: rm[1], v: v });
    });
    return out;
  }
  /* PM 表：靠「（限值≤25.00)/（限值≤50.00)」这对标注定位，不靠数值顺序猜 */
  function iaPmPairs(txt) {
    var flat = String(txt || '').replace(/[\r\n]+/g, ' ');
    var re = /(\d+(?:\.\d+)?)\s*（\s*限值\s*[≤<]?\s*25(?:\.00)?\s*[）)]\s*(\d+(?:\.\d+)?)\s*（\s*限值\s*[≤<]?\s*50(?:\.00)?\s*[）)]/g;
    var out = [], m;
    while ((m = re.exec(flat))) {
      var p25 = parseFloat(m[1]), p10 = parseFloat(m[2]);
      if (!isFinite(p25) || p25 < 0 || p25 > 10000 || !isFinite(p10) || p10 < 0 || p10 > 10000) continue;
      var ctx = flat.slice(Math.max(0, m.index - 26), m.index);
      var kind = 'room', room = 'PM行' + (out.length + 1);
      var fl = ctx.match(/A-L\d{2}F[^A-Za-z]{0,12}$/);
      var rw = ctx.match(IA_ROOM);
      if (fl) { kind = 'floor'; room = (fl[0].match(/A-L\d{2}F/) || [fl[0]])[0]; }
      else if (ctx.indexOf('所有房间平均值') >= 0) {
        kind = 'avg';
        /* 带上所在楼层的标记，避免几行都叫「所有房间平均值」 */
        var back = flat.slice(Math.max(0, m.index - 900), m.index);
        var hm = [], hre = /表\s*\d+\s*([^\s]{0,12}?)主要功能空间室内颗粒污染物浓度达标统计表/g, h;
        while ((h = hre.exec(back))) hm.push(h[1]);
        var lab = hm.length ? hm[hm.length - 1].trim() : '';
        room = '所有房间平均值' + (lab ? '（' + lab + '）' : '');
      }
      else if (rw) room = rw[1];
      out.push({ room: room, p25: p25, p10: p10, r25: m[1], r10: m[2], kind: kind });
    }
    return out;
  }
  /* PM2.5 / PM10 年均浓度表：先按表头列序取，表头被粘连时按数值顺序取 */
  function iaParsePM(txt) {
    var byLim = iaPmPairs(txt);
    if (byLim.length) return byLim;
    var lines = String(txt || '').split(/\n+/), out = [], cols = null, pmCtx = false;
    var num = function (s) {
      var m = String(s == null ? '' : s).match(/(\d+(?:\.\d+)?)/);
      return m ? parseFloat(m[1]) : null;
    };
    lines.forEach(function (raw) {
      if (!raw || !raw.trim()) return;
      var cells = raw.split('\t').map(function (s) { return s.trim(); });
      var hasKw = /PM\s*2\.5|PM\s*10/i.test(raw);
      var rm = raw.match(IA_ROOM);
      /* 1) 表头行：记下两列位置（名字前粘了别的字就不采信，但算进 PM 语境） */
      if (hasKw && !cols && !rm) {
        var c1 = -1, c2 = -1, glued = false;
        cells.forEach(function (c, ci) {
          var s = String(c || '').replace(/\s/g, '');
          if (c1 < 0 && /PM2\.5/i.test(s)) { c1 = ci; if (!/^PM/i.test(s)) glued = true; }
          else if (c2 < 0 && /PM10/i.test(s)) { c2 = ci; if (!/^PM/i.test(s)) glued = true; }
        });
        if (c1 >= 0 || c2 >= 0) pmCtx = true;
        if ((c1 >= 0 || c2 >= 0) && !glued) cols = { a: c1, b: c2 };
        return;
      }
      if (!rm) return;
      var p25 = null, p10 = null;
      if (hasKw) {
        /* 行内叙述：「卧室 PM2.5：18，PM10：35」——数字要紧跟关键词，别串到下一列 */
        var s2 = iaStrip(raw);
        var m1 = s2.match(/PM\s*2\.5[\s:：=]{0,4}(\d+(?:\.\d+)?)/i);
        var m2 = s2.match(/PM\s*10[\s:：=]{0,4}(\d+(?:\.\d+)?)/i);
        p25 = m1 ? parseFloat(m1[1]) : null;
        p10 = m2 ? parseFloat(m2[1]) : null;
      } else if (cols && cells.length >= 2) {
        if (cols.a >= 0) p25 = num(cells[cols.a]);
        if (cols.b >= 0) p10 = num(cells[cols.b]);
      } else if (pmCtx) {
        /* 表头被粘连：按数值顺序取，但只认 1~3 个数（污染物表一行有 5 个数，不在此列） */
        var arr = iaNums(iaStrip(raw.slice(rm.index + rm[0].length)));
        if (arr.length === 2) { p25 = arr[0]; p10 = arr[1]; }
        else if (arr.length === 1) { p25 = arr[0]; }
        else return;
      }
      if (p25 == null && p10 == null) return;
      if ((p25 != null && (!isFinite(p25) || p25 < 0 || p25 > 10000)) || (p10 != null && (!isFinite(p10) || p10 < 0 || p10 > 10000))) return;
      out.push({ room: rm[1], p25: p25, p10: p10 });
    });
    return out;
  }
  function iaFmt(v) {
    return v.map(function (x) { return x == null ? '—' : String(x); }).join(' / ');
  }

  /* ---- 5.1.1 / 5.2.1：行式表格，任何一次导入都只往后追加，绝不覆盖已有内容 ---- */
  var IA_TABLE = { '5.1.1': [2], '5.2.1': [2, 3] };

  /* 一行的内容指纹：按「单元格后缀=值」排序拼接，空的算空行 */
  function iaRowSig(st, bi, rid) {
    var pre = 't' + bi + '_' + rid + '_', out = [];
    Object.keys(st.ev || {}).forEach(function (k) {
      var v = st.ev[k];
      if (k.indexOf(pre) === 0 && v != null && String(v).trim() !== '') {
        out.push(k.slice(pre.length) + '=' + String(v).trim());
      }
    });
    return out.sort().join('|');
  }
  function iaRecSig(rec) {
    return Object.keys(rec.cells).sort().map(function (s) {
      return s + '=' + String(rec.cells[s]).trim();
    }).join('|');
  }

  /* 把「行记录」追加进表格：从第一条空行开始，内容完全相同的一行跳过。
     不加行、不覆盖：表里 5 行填满后就只写前面的行，剩下的返回 full=true 提示用户 */
  function iaAppendRows(id, bi, recs) {
    var out = { n: 0, full: false };
    if (!recs || !recs.length) return out;
    var c = BY[id], st = cs(id);
    if (!c || !st || !c.ev || !c.ev[bi]) return out;
    st.ev = st.ev || {};
    /* 跳过表头行与「标准值」行（base 0），只留可填的数据行 */
    var rows = tbSeq(c.ev[bi], bi, st, id)
      .filter(function (e) { return e.key !== 'H' && e.base !== 0; })
      .map(function (e) {
        var rid = (e.base != null) ? e.base : e.id;
        return { rid: rid, sig: iaRowSig(st, bi, rid) };
      });
    var n = 0;
    recs.forEach(function (rec) {
      var sig = iaRecSig(rec), free = null, i;
      if (!sig) return;
      for (i = 0; i < rows.length; i++) if (rows[i].sig === sig) return;   /* 表里已有一模一样的一行 */
      for (i = 0; i < rows.length; i++) if (!rows[i].sig) { free = rows[i]; break; }
      if (!free) { out.full = true; return; }        /* 5 行写满：不再自动加行 */
      var baseK = 't' + bi + '_' + free.rid + '_';
      Object.keys(rec.cells).forEach(function (sfx) {
        st.ev[baseK + sfx] = rec.cells[sfx];
        var info = (rec.evi && rec.evi[sfx]) || { s: 'doc', q: rec.quote || '', by: (id === '5.1.1' ? '5.1.1' : '5.2.1') + ' 表格原文/检测报告行' };
        if (info && info.dep) {
          info = Object.assign({}, info);
          var deps = Array.isArray(info.dep) ? info.dep : [info.dep];
          info.dep = deps.map(function (x) {
            x = String(x == null ? '' : x);
            return x.indexOf('@row:') === 0 ? baseK + x.slice(5) : x;
          });
        }
        recEvi(baseK + sfx, info, id);
      });
      free.sig = sig;
      n++;
    });
    out.n = n;
    return out;
  }

  /* 5.1.1 与 5.2.1 吃的是同一份检测 / 预评估报告：任意一处导入，两边的表格一起追加 */
  function iaFillBoth(txt) {
    var r511 = rules511(txt), r521 = rules521(txt);
    var w511 = iaAppendRows('5.1.1', 2, r511.recs);
    var w521a = iaAppendRows('5.2.1', 2, r521.recs);
    var w521p = iaAppendRows('5.2.1', 3, r521.pmRecs);
    return {
      r511: r511, r521: r521,
      n511: w511.n,
      n521: w521a.n + w521p.n,
      full: (w511.full || w521a.full || w521p.full)
    };
  }

  /* 清空表格内容：5.1.1 与 5.2.1 是同一份数据的两张表，一起清空才不会再错位；
     5.1.4 / 5.2.6 / 5.2.7 是同一套声环境材料，也一起清 */
  function clearIATable(id, scope) {
    if (id === '8.1.4') {
      var c814 = cs('8.1.4'), n814 = 0;
      if (c814) {
        Object.keys(c814.ev || {}).forEach(function (k) {
          if (/^(?:o1_[01]|m[567]_0|t9_)/.test(k)) { delete c814.ev[k]; n814++; }
        });
        if (c814.ins && (c814.ins[9] || []).length) { n814 += c814.ins[9].length; delete c814.ins[9]; }
      }
      save(); renderClause(id); refreshTopNav();
      toast(n814 ? '已清空 8.1.4 的用地规模、调蓄绿地面积与绿色雨水基础设施表（可重新导入同一份文件）' : '本来就没有识别内容');
      return;
    }
    if (id === '8.2.5') {
      var c825 = cs('8.2.5'), n825 = 0;
      if (c825) {
        Object.keys(c825.ev || {}).forEach(function (k) {
          if (/^(?:m(?:1|2|3|10|11|12)_0|t5_|t14_)/.test(k)) { delete c825.ev[k]; n825++; }
        });
        if (c825.ins) {
          if ((c825.ins[5] || []).length) { n825 += c825.ins[5].length; delete c825.ins[5]; }
          if ((c825.ins[14] || []).length) { n825 += c825.ins[14].length; delete c825.ins[14]; }
        }
        if (c825.s) {
          [0, 3].forEach(function (i) {
            if (c825.s[i] != null && String(c825.s[i]).trim() !== '') { c825.s[i] = ''; n825++; }
          });
        }
        c825.q = ''; c825.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n825 ? '已清空 8.2.5 的海绵指标、两张统计表与第 1 / 4 款得分（屋面 / 道路两款手填得分保留）' : '本来就没有识别内容');
      return;
    }
    if (id === '8.2.2') {
      var c822 = cs('8.2.2'), n822 = 0;
      if (c822) {
        Object.keys(c822.ev || {}).forEach(function (k) {
          if (/^(?:m[2-5]_0|m11_0|t8_|t10_)/.test(k)) { delete c822.ev[k]; n822++; }
        });
        if (c822.ins) { delete c822.ins[8]; delete c822.ins[10]; }
        if (c822.s) { n822 += c822.s.filter(function (v) { return v !== '' && v != null; }).length; c822.s = []; }
        c822.q = ''; c822.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n822 ? '已清空 8.2.2 的年径流总量控制率、两张雨水表与得分（可重新导入同一份文件）' : '本来就没有识别内容');
      return;
    }
    if (id === '7.2.6') {
      var c726 = cs('7.2.6'), n726 = 0;
      if (c726) {
        Object.keys(c726.ev || {}).forEach(function (k) {
          if (/^(?:t4_|t6_|t8_|t11_|t13_|o2_|m9_)/.test(k)) { delete c726.ev[k]; n726++; }
        });
        if (c726.s) {
          [0, 1].forEach(function (i) {
            if (c726.s[i] != null && String(c726.s[i]).trim() !== '') { c726.s[i] = ''; n726++; }
          });
        }
        [4, 6, 8, 11, 13].forEach(function (bi) {
          if (c726.ins && (c726.ins[bi] || []).length) { n726 += c726.ins[bi].length; delete c726.ins[bi]; }
        });
        c726.q = ''; c726.ql = '';
        delete c726.auto726;
        delete c726.imp726;
      }
      save(); renderClause(id); refreshTopNav();
      toast(n726 ? '已清空 7.2.6 的风机 / 水泵表格与两款规定得分（可重新导入同一份文件）' : '表格本来就是空的');
      return;
    }
    if (id === '7.2.10') {
      var c7210 = cs('7.2.10'), n7210 = 0;
      if (c7210) {
        Object.keys(c7210.ev || {}).forEach(function (k) {
          if (/^(?:t10_|o3_|o5_|o8_|o13_|n15$)/.test(k)) { delete c7210.ev[k]; n7210++; }
        });
        if (c7210.ins && (c7210.ins[10] || []).length) {
          n7210 += c7210.ins[10].length;
          delete c7210.ins[10];
        }
        if (c7210.s) {
          n7210 += c7210.s.filter(function (v) { return v !== '' && v != null; }).length;
          c7210.s = [];
        }
        if (c7210.q != null && String(c7210.q).trim() !== '') n7210++;
        c7210.q = ''; c7210.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n7210 ? '已清空 7.2.10 的卫生器具用水效率表与得分（可重新导入同一份文件）' : '表格本来就是空的');
      return;
    }
    if (id === '7.2.4') {
      var c724 = cs('7.2.4'), n724 = 0;
      var loadSide = scope === 'load';
      if (c724) {
        /* 7.2.4 两张表分开清：
           上面 = 围护结构热工性能表（t1_ / ins[1] / 第1款得分）
           下面 = 供暖空调全年计算负荷表（t3_、g724_、tb724 / ins[3] / 第2款得分） */
        var clearRe = loadSide ? /^(?:t3_|g724_)/ : /^t1_/;
        Object.keys(c724.ev || {}).forEach(function (k) {
          if (clearRe.test(k)) { delete c724.ev[k]; n724++; }
        });
        if (loadSide) {
          /* 清空内容但保留 tb724 / g724 / ins[3]：用户增加的负荷表还在，下次识别可继续用空表。 */
        } else if (c724.ins && (c724.ins[1] || []).length) {
          n724 += c724.ins[1].length;
          delete c724.ins[1];
        }
        var scoreIdx = loadSide ? 6 : 0;
        if (c724.s && c724.s[scoreIdx] != null && String(c724.s[scoreIdx]).trim() !== '') {
          c724.s[scoreIdx] = '';
          n724++;
        }
        /* 清掉得分表手选值，让剩余那一款按明细分自动显示 */
        c724.q = ''; c724.ql = '';
        delete c724.impc;
        delete c724.ai724Score;
        if (loadSide) { delete c724.impL; delete c724.ai724Load; delete c724.ai724Score2; }
        else { delete c724.aiThermalType; delete c724.ai724Score1; }
      }
      /* 7.2.4 与 7.1.1 已解耦：清本条的记录，不动另一条 */
      save(); renderClause(id); refreshTopNav();
      toast(n724 ? (loadSide
        ? '已清空 7.2.4 的供暖空调全年计算负荷表内容（已增加的表保留；热工性能表保留）'
        : '已清空 7.2.4 的围护结构热工性能表（负荷表保留）')
        : '表格本来就是空的');
      return;
    }
    if (id === '7.1.1') {
      var c711 = cs('7.1.1'), n711 = 0;
      if (c711) {
        Object.keys(c711.ev || {}).forEach(function (k) {
          if (/^(?:m[123]_|t4_)/.test(k)) { delete c711.ev[k]; n711++; }
        });
        c711.v = 'y';
        delete c711.impc;
        delete c711.aiThermalType;
      }
      save(); renderClause(id); refreshTopNav();
      toast(n711 ? '已清空 7.1.1 的节能设计识别内容（可重新导入同一份文件）' : '本来就没有识别内容');
      return;
    }
    if (id === '6.2.4') {
      var c624 = cs('6.2.4'), n624 = 0;
      if (c624) {
        Object.keys(c624.ev || {}).forEach(function (k) {
          if (/^(?:o[13]_[01]|t4_)/.test(k)) { delete c624.ev[k]; n624++; }
        });
        if (c624.s) { n624 += c624.s.filter(function (v) { return v !== '' && v != null; }).length; c624.s = []; }
        c624.q = ''; c624.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n624 ? '已清空 6.2.4 的开敞空间识别内容与得分' : '本来就没有识别内容');
      return;
    }
    if (id === '6.2.3') {
      var c623 = cs('6.2.3'), n623 = 0;
      if (c623) {
        Object.keys(c623.ev || {}).forEach(function (k) {
          if (/^(?:m[2-8]_0|mc0_0|mc9_0|m10_[01]|mc1[01]_\d|s3826_\d|s3843_\d|t1[35]_)/.test(k)) { delete c623.ev[k]; n623++; }
        });
        if (c623.s) { n623 += c623.s.filter(function (v) { return v !== '' && v != null; }).length; c623.s = []; }
        if (c623.ins) { delete c623.ins[13]; delete c623.ins[15]; }
        c623.q = ''; c623.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n623 ? '已清空 6.2.3 的公共服务设施识别内容与得分' : '本来就没有识别内容');
      return;
    }
    if (id === '7.1.2') {
      var c712 = cs('7.1.2'), n712 = 0;
      if (c712) {
        Object.keys(c712.ev || {}).forEach(function (k) {
          if (/^(?:o2_|o4_|o8_|o10_|m12_|m13_|t1[57]_|m22_|n6$|n20$)/.test(k)) { delete c712.ev[k]; n712++; }
        });
        if (c712.ins) { delete c712.ins[15]; delete c712.ins[17]; delete c712.ins[6]; delete c712.ins[20]; }
      }
      save(); renderClause(id); refreshTopNav();
      toast(n712 ? '已清空 7.1.2 的供暖空调分区、设备基础参数与 SCOP 识别内容' : '本来就没有识别内容');
      return;
    }
    /* 6.1.2 与 6.2.1 是同一份材料的两条，清就一起清 */
    if (id === '6.1.2' || id === '6.2.1') {
      var c612 = cs('6.1.2'), c621 = cs('6.2.1'), npb = 0;
      if (c612) {
        Object.keys(c612.ev || {}).forEach(function (k) {
          if (/^(?:o2_|m3_|o6_|m7_)/.test(k)) { delete c612.ev[k]; npb++; }
        });
        c612.v = 'y';                    /* 控制项回到默认「达标」 */
      }
      if (c621) {
        Object.keys(c621.ev || {}).forEach(function (k) {
          if (/^t[68]_/.test(k) || k === 'm1_0' || k === 'm2_0' || k === 'm4_0' || k === 'n11') { delete c621.ev[k]; npb++; }
        });
        if (c621.ins) { delete c621.ins[6]; delete c621.ins[8]; }
        /* 得分也要一起清，否则换文件后还挂着上一份材料的分数 */
        if (c621.s && c621.s.some(function (v) { return v !== '' && v != null; })) { c621.s = []; npb++; }
        if (c621.q != null && String(c621.q).trim() !== '') { c621.q = ''; npb++; }
        c621.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(npb ? '已清空 6.1.2 / 6.2.1 的公共交通识别内容（两条一起清）' : '本来就没有识别内容');
      return;
    }
    if (dayIs(id)) {
      var cd = cs('5.2.8'), nd = 0;
      if (cd) {
        Object.keys(cd.ev || {}).forEach(function (k) { if (/^t1_/.test(k)) { delete cd.ev[k]; nd++; } });
        if (cd.ins && (cd.ins[1] || []).length) { nd += cd.ins[1].length; delete cd.ins[1]; }
        if (cd.s) { nd += cd.s.filter(function (v) { return v !== '' && v != null; }).length; cd.s = []; }
        if (cd.q != null && String(cd.q).trim() !== '') nd++;
        cd.q = ''; cd.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(nd ? '已清空 5.2.8 采光统计表与得分' : '表格本来就是空的');
      return;
    }
    if (therm529Is(id)) {
      var c529 = cs('5.2.9'), n529 = 0;
      if (c529) {
        Object.keys(c529.ev || {}).forEach(function (k) { if (/^t(3|5)_/.test(k)) { delete c529.ev[k]; n529++; } });
        if (c529.s) { n529 += c529.s.filter(function (v) { return v !== '' && v != null; }).length; c529.s = []; }
        if (c529.ins) { delete c529.ins[3]; delete c529.ins[5]; }
        c529.q = ''; c529.ql = '';       /* 清掉得分表手选值和旧优先级 */
      }
      save(); renderClause(id); refreshTopNav();
      toast(n529 ? '已清空 5.2.9 自然通风 / 人工冷热源表和得分' : '表格本来就是空的');
      return;
    }
    if (id === '7.2.8') {
      var c728 = cs('7.2.8'), n728 = 0;
      if (c728) {
        Object.keys(c728.ev || {}).forEach(function (k) {
          if (/^(?:t2_|g728_)/.test(k)) { delete c728.ev[k]; n728++; }
        });
        if (c728.ev && c728.ev['m1_0'] != null) { delete c728.ev['m1_0']; n728++; }
        /* 上方的气候分区和降低幅度一起清，换项目导入时才不会留着上一栋的值 */
        if (c728.ev && c728.ev['m0_0'] != null) { delete c728.ev['m0_0']; n728++; }
        /* 得分和「这是哪个文件」的记录一起清，换文件才能重新识别 */
        if (c728.s) {
          [0, 3].forEach(function (i) { if (c728.s[i] != null && String(c728.s[i]).trim() !== '') { c728.s[i] = ''; n728++; } });
        }
        c728.imp728 = {};
        delete c728.ai728File;
        delete c728.ai728Score;
        if (c728.q != null && String(c728.q).trim() !== '') { c728.q = ''; n728++; }
        c728.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n728 ? '已清空 7.2.8 的建筑能耗表内容（已增加的表格保留）' : '表格本来就是空的');
      return;
    }
    if (id === '9.2.1') {
      var c921 = cs('9.2.1'), n921 = 0;
      if (c921) {
        Object.keys(c921.ev || {}).forEach(function (k) {
          if (/^t2_/.test(k)) { delete c921.ev[k]; n921++; }
        });
        ['m0_0', 'm0_1', 'm0_2'].forEach(function (k) {
          if (c921.ev && c921.ev[k] != null) { delete c921.ev[k]; n921++; }
        });
        if (c921.ins && (c921.ins[2] || []).length) { n921 += c921.ins[2].length; delete c921.ins[2]; }
        /* 简要说明 n4 是人工文字，清表格时保留；只清识别写入的表、表头和得分 */
        if (c921.s && c921.s[0] != null && String(c921.s[0]).trim() !== '') { c921.s[0] = ''; n921++; }
        delete c921.ai921Score;
        if (c921.q != null && String(c921.q).trim() !== '') { c921.q = ''; n921++; }
        c921.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n921 ? '已清空 9.2.1 的供暖空调能耗表与得分（简要说明保留）' : '表格本来就是空的');
      return;
    }
    /* 7.2.7 下半段（电力变压器 + 水泵 / 风机等设备表）单独清：
       只清 t8_ / t10_ 和第 3 款得分，上半段的照明功率设计值表（t6_）与第 1 款得分保留 */
    if (id === '7.2.7' && scope === 'aux') {
      var c727a = cs('7.2.7'), n727a = 0;
      if (c727a) {
        Object.keys(c727a.ev || {}).forEach(function (k) {
          if (/^(?:t8_|t10_)/.test(k)) { delete c727a.ev[k]; n727a++; }
        });
        if (c727a.s && c727a.s[2] != null && String(c727a.s[2]).trim() !== '') { c727a.s[2] = ''; n727a++; }
        if (c727a.q != null && String(c727a.q).trim() !== '') n727a++;
        c727a.q = ''; c727a.ql = '';
        c727a.imp727 = {};
      }
      save(); renderClause(id); refreshTopNav();
      toast(n727a ? '已清空 7.2.7 下段的电力变压器表和水泵、风机等设备表（第 3 款得分一并清；上段照明功率设计值表保留）' : '下段两张表本来就是空的');
      return;
    }
    if (luxIs(id)) {
      var n1 = 0;
      var c515 = cs('5.1.5'), c727 = cs('7.2.7');
      if (c515) Object.keys(c515.ev || {}).forEach(function (k) { if (/^t1_/.test(k)) { delete c515.ev[k]; n1++; } });
      if (c727) {
        Object.keys(c727.ev || {}).forEach(function (k) { if (/^t6_/.test(k)) { delete c727.ev[k]; n1++; } });
        if (c727.s && c727.s[0] != null && String(c727.s[0]).trim() !== '') { c727.s[0] = ''; n1++; }
        if (c727.ins && (c727.ins[6] || []).length && c727.luxIns) {
          c727.ins[6] = c727.ins[6].filter(function (o) { return c727.luxIns.indexOf(o.id) < 0; });
        }
        c727.luxIns = [];
        if (c727.q != null && String(c727.q).trim() !== '') n1++;
        c727.q = ''; c727.ql = '';
      }
      if (c515) {
        if (c515.ins && (c515.ins[1] || []).length && c515.luxIns) {
          c515.ins[1] = c515.ins[1].filter(function (o) { return c515.luxIns.indexOf(o.id) < 0; });
        }
        c515.luxIns = [];
        if (c515.q != null && String(c515.q).trim() !== '') n1++;
        c515.q = ''; c515.ql = '';
      }
      save();
      renderClause(id); refreshTopNav();
      toast(n1 ? '已清空 5.1.5 / 7.2.7 的照度与功率密度内容' : '表格本来就是空的');
      return;
    }
    if (sndIs(id)) {
      var n0 = 0;
      var c514 = cs('5.1.4'), c527 = cs('5.2.7');
      if (c514) Object.keys(c514.ev || {}).forEach(function (k) { if (/^t2_/.test(k)) { delete c514.ev[k]; n0++; } });
      if (c527) Object.keys(c527.ev || {}).forEach(function (k) { if (/^t3_/.test(k)) { delete c527.ev[k]; n0++; } });
      ['5.1.4', '5.2.6', '5.2.7'].forEach(function (x) {
        var s2 = cs(x);
        if (!s2) return;
        if (s2.s) { n0 += s2.s.filter(function (v) { return v !== '' && v != null; }).length; s2.s = []; }
        if (s2.q != null && String(s2.q).trim() !== '') n0++;
        s2.q = ''; s2.ql = '';
      });
      save();
      renderClause(id); refreshTopNav();
      toast(n0 ? '已清空 5.1.4 / 5.2.6 / 5.2.7 的声环境内容' : '表格本来就是空的');
      return;
    }
    if (id === '5.2.10') {
      var c5210 = cs('5.2.10'), n10 = 0;
      if (c5210) {
        Object.keys(c5210.ev || {}).forEach(function (k) {
          if (/^(?:t[38]_|mc0_|mc6_)/.test(k)) { delete c5210.ev[k]; n10++; }
        });
        if (c5210.ins) {
          [3, 8].forEach(function (bi) {
            if ((c5210.ins[bi] || []).length) { n10 += c5210.ins[bi].length; delete c5210.ins[bi]; }
          });
        }
        if (c5210.s) { n10 += c5210.s.filter(function (v) { return v !== '' && v != null; }).length; c5210.s = []; }
        if (c5210.q != null && String(c5210.q).trim() !== '') n10++;
        c5210.q = ''; c5210.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n10 ? '已清空 5.2.10 住宅 / 公建两张表（含识别时自动加的行）' : '表格本来就是空的');
      return;
    }
    if (id === '5.2.11') {
      var c5211 = cs('5.2.11'), n11 = 0;
      if (c5211) {
        Object.keys(c5211.ev || {}).forEach(function (k) {
          if (/^t(4|6)_/.test(k)) { delete c5211.ev[k]; n11++; }
        });
        ['m1_0', 'm2_0', 'm2_1'].forEach(function (k) {
          if (c5211.ev && c5211.ev[k] != null) { delete c5211.ev[k]; n11++; }
        });
        if (c5211.ins) {
          [4, 6].forEach(function (bi) {
            if ((c5211.ins[bi] || []).length) { n11 += c5211.ins[bi].length; delete c5211.ins[bi]; }
          });
        }
        if (c5211.s) { n11 += c5211.s.filter(function (v) { return v !== '' && v != null; }).length; c5211.s = []; }
        if (c5211.q != null && String(c5211.q).trim() !== '') n11++;
        c5211.q = ''; c5211.ql = '';
      }
      save(); renderClause(id); refreshTopNav();
      toast(n11 ? '已清空 5.2.11 的可调节遮阳面积与两张统计表及得分' : '表格本来就是空的');
      return;
    }
    if (id === '6.1.3') {
      var c613 = cs('6.1.3'), n613 = 0;
      if (c613) {
        Object.keys(c613.ev || {}).forEach(function (k) {
          if (/^t8_/.test(k)) { delete c613.ev[k]; n613++; }
        });
        ['o2_0', 'o2_1', 'o4_0', 'o4_1', 'o4_2', 'o4_3', 'mc5_0', 'mc5_1', 'm5_0', 'o7_0', 'o7_1', 'n10'].forEach(function (k) {
          if (c613.ev && c613.ev[k] != null) { delete c613.ev[k]; n613++; }
        });
        if (c613.ins && (c613.ins[8] || []).length) { n613 += c613.ins[8].length; delete c613.ins[8]; }
      }
      save(); renderClause(id); refreshTopNav();
      toast(n613 ? '已清空 6.1.3 的停车位表与充电/停车方式识别内容' : '表格本来就是空的');
      return;
    }
    if (id === '6.1.4') {
      var c614 = cs('6.1.4'), n614 = 0;
      if (c614) {
        ['mc1_0', 'mc1_1', 'm1_0', 'o3_0', 'o3_1', 'm4_0', 'm5_0', 'm5_1', 'n7'].forEach(function (k) {
          if (c614.ev && c614.ev[k] != null) { delete c614.ev[k]; n614++; }
        });
      }
      save(); renderClause(id); refreshTopNav();
      toast(n614 ? '已清空 6.1.4 的自行车/非机动车停车位识别内容' : '本来就是空的');
      return;
    }
    if (id === '7.1.6') {
      var c716 = cs('7.1.6'), n716 = 0;
      if (c716) {
        Object.keys(c716.ev || {}).forEach(function (k) {
          if (/^t2_/.test(k)) { delete c716.ev[k]; n716++; }
        });
        if (c716.ev && c716.ev.n4 != null) { delete c716.ev.n4; n716++; }
        /* 识别时自动加出来的电梯行也一起清掉，否则下次导入会叠在旧空行后面 */
        if (c716.ins && (c716.ins[2] || []).length) { n716 += c716.ins[2].length; delete c716.ins[2]; }
      }
      save(); renderClause(id); refreshTopNav();
      toast(n716 ? '已清空 7.1.6 的电梯 / 自动扶梯统计表与简要说明' : '表格本来就是空的');
      return;
    }
    if (!IMP_RULES[id]) return;
    if (hvIs(id)) {
      var c516 = cs('5.1.6'), nh = 0;
      if (c516) {
        Object.keys(c516.ev || {}).forEach(function (k) { if (/^t3_/.test(k)) { delete c516.ev[k]; nh++; } });
        if (c516.ins && (c516.ins[3] || []).length && c516.luxIns) {
          c516.ins[3] = c516.ins[3].filter(function (o) { return c516.luxIns.indexOf(o.id) < 0; });
        }
        c516.luxIns = [];
      }
      save();
      renderClause(id); refreshTopNav();
      toast(nh ? '已清空 5.1.6 的温湿度 / 新风量表格（含自动加的行和标准值）' : '表格本来就是空的');
      return;
    }
    if (thermIs(id)) {
      var c517 = cs('5.1.7'), nt = 0;
      if (c517) {
        Object.keys(c517.ev || {}).forEach(function (k) { if (/^t13_/.test(k)) { delete c517.ev[k]; nt++; } });
      }
      save();
      renderClause(id); refreshTopNav();
      toast(nt ? '已清空 5.1.7 的屋顶 / 东西外墙内表面温度表（表头保留）' : '表格本来就是空的');
      return;
    }
    var n = 0;
    ['5.1.1', '5.2.1'].forEach(function (x) {
      var s2 = cs(x);
      if (!s2) return;
      Object.keys(s2.ev || {}).forEach(function (k) {
        if (/^t[23]_/.test(k)) { delete s2.ev[k]; n++; }
      });
    });
    save();
    renderClause(id);
    refreshTopNav();
    toast(n ? '已清空 5.1.1 与 5.2.1 的表格内容' : '表格本来就是空的');
  }

  /* 5.1.1（控制项）：ev[2] 表，第 0 行是「标准值」，数据从第 1 行起；列 0 房间、1~5 五项、6 是否超标
     结果以「行记录」返回，交给 iaAppendRows 追加，多次导入只往后加 */
  function rules511(txt) {
    /* 只含 PM2.5/PM10 的报告（如单独的颗粒物检测）不算污染物行，免得数字串到氨/甲醛列 */
    var hasIA = /甲醛|总挥发性有机物|TVOC|苯|氡|氨/i.test(txt) || iaPkpm(txt).length > 0;
    var rows = hasIA ? iaParse(txt) : [], done = [], miss = [], recs = [];
    var srcLines = String(txt || '').split(/\r?\n/);
    function qRoom(room, nums) {
      var r0 = String(room == null ? '' : room).trim(), ns = (nums || []).map(String).filter(Boolean);
      for (var qi = 0; qi < srcLines.length; qi++) {
        var l = srcLines[qi];
        if (r0 && l.indexOf(r0) >= 0) {
          var all = true;
          ns.forEach(function (x) { if (l.indexOf(x) < 0) all = false; });
          if (all) return l.trim().slice(0, 240);
        }
      }
      for (var qj = 0; qj < srcLines.length; qj++) {
        var l2 = srcLines[qj];
        if (r0 && l2.indexOf(r0) >= 0) return l2.trim().slice(0, 240);
      }
      for (var qk = 0; qk < srcLines.length && ns.length; qk++) {
        var l3 = srcLines[qk], all3 = true;
        ns.forEach(function (x) { if (l3.indexOf(x) < 0) all3 = false; });
        if (all3) return l3.trim().slice(0, 240);
      }
      return '';
    }
    if (!rows.length) {
      miss.push('房间污染物浓度（没读到"房间 + 氨/甲醛/苯/TVOC/氡"这样的行）');
      return { recs: recs, done: done, miss: miss, skipped: [], side: '' };
    }
    var cv0 = iaCover(rows);
    rows.slice(0, 5).forEach(function (r) {
      var bad = iaOver(r.v), cells = { '0_1': r.room }, evi = {};
      var qv = qRoom(r.room, r.v.filter(function (x) { return x != null; }).map(String));
      evi['0_1'] = { s: 'doc', q: qv, by: '检测/预评估报告房间名称' };
      var valDep = [];
      for (var p = 0; p < 5; p++) {
        if (r.v[p] == null) continue;
        cells[(p + 1) + '_1'] = (r.vs && r.vs[p] != null) ? r.vs[p] : String(r.v[p]);
        evi[(p + 1) + '_1'] = { s: 'doc', q: qv, by: '原文' + IA_NAME[p] + '检测/预评估值' };
        valDep.push('@row:' + (p + 1) + '_1');
      }
      /* 报告没做预评估的两项（氨、氡）自动补「未检出」，整列不留白 */
      for (var q = 0; q < 5; q++) {
        if (r.v[q] == null && cv0.lack.indexOf(IA_NAME[q]) >= 0) {
          cells[(q + 1) + '_1'] = IA_MISS_FILL;
          evi[(q + 1) + '_1'] = { s: 'fill', q: qv, by: '报告未做' + IA_NAME[q] + '预评估，按「不参评」填「' + IA_MISS_FILL + '」（可改）' };
        }
      }
      cells['6_1'] = bad ? '超标' : '未超标';
      evi['6_1'] = { s: 'calc', q: qv, by: '按各污染物识别值对照限值判定：' + (bad ? '存在超标项' : '均未超标'), dep: valDep };
      recs.push({ cells: cells, quote: qv, evi: evi });
      done.push(r.room + '：' + iaFmt(r.v) + (bad ? '（有超标项）' : '（未超标）'));
    });
    if (rows.length > 5) done.push('报告共 ' + rows.length + ' 个房间，本次先取前 5 个，其余可再导入或用「＋增加一行」手填');
    var okN = 0;
    rows.forEach(function (r) { if (!iaOver(r.v)) okN++; });
    if (okN === rows.length) done.push('全部 ' + rows.length + ' 个房间均未超标，控制项可判「达标」');
    else done.push((rows.length - okN) + ' 个房间存在超标项，请核对检测报告');
    var cv = iaCover(rows);
    if (cv.lack) done.push('本报告只含 ' + cv.have + '，' + cv.lack + ' 未做预评估，已按「' + IA_MISS_FILL + '」补齐（可改）');
    return { recs: recs, done: done, miss: miss, skipped: [], side: '', cover: cv };
  }

  /* 5.2.1（评分项）：ev[2] 设计值 + 降幅勾选（列 1/3/5/7/9 设计值，2/4/6/8/10 降幅）；ev[3] 是 PM2.5/PM10 表
     同样返回「行记录」，由 iaAppendRows 追加 */
  function rules521(txt) {
    var hasIA = /甲醛|总挥发性有机物|TVOC|苯|氡|氨/i.test(txt) || iaPkpm(txt).length > 0;
    var rows = hasIA ? iaParse(txt) : [], done = [], miss = [], recs = [], pmRecs = [];
    var srcLines = String(txt || '').split(/\r?\n/);
    function qRoom(room, nums) {
      var r0 = String(room == null ? '' : room).trim(), ns = (nums || []).map(String).filter(Boolean);
      for (var qi = 0; qi < srcLines.length; qi++) {
        var l = srcLines[qi];
        if (r0 && l.indexOf(r0) >= 0) {
          var all = true;
          ns.forEach(function (x) { if (l.indexOf(x) < 0) all = false; });
          if (all) return l.trim().slice(0, 240);
        }
      }
      for (var qj = 0; qj < srcLines.length; qj++) {
        var l2 = srcLines[qj];
        if (r0 && l2.indexOf(r0) >= 0) return l2.trim().slice(0, 240);
      }
      for (var qk = 0; qk < srcLines.length && ns.length; qk++) {
        var l3 = srcLines[qk], all3 = true;
        ns.forEach(function (x) { if (l3.indexOf(x) < 0) all3 = false; });
        if (all3) return l3.trim().slice(0, 240);
      }
      return '';
    }
    var tiers = [], allVal = true, p;
    var cv6 = rows.length ? iaCover(rows) : null;
    rows.slice(0, 5).forEach(function (r) {
      var cells = { '0_1': r.room }, evi = {};
      var qv = qRoom(r.room, r.v.filter(function (x) { return x != null; }).map(String));
      evi['0_1'] = { s: 'doc', q: qv, by: '检测/预评估报告房间名称' };
      for (p = 0; p < 5; p++) {
        if (r.v[p] == null) continue;
        cells[(1 + 2 * p) + '_1'] = (r.vs && r.vs[p] != null) ? r.vs[p] : String(r.v[p]);
        evi[(1 + 2 * p) + '_1'] = { s: 'doc', q: qv, by: '原文' + IA_NAME[p] + '检测/预评估设计值' };
        var t = iaTier(r.v[p], p);
        tiers.push(t);
        if (t) {
          var tcol = (2 + 2 * p) + '_1_' + (t === 20 ? 1 : 0);
          cells[tcol] = '√';
          evi[tcol] = { s: 'calc', q: qv, by: '按设计值 ' + r.v[p] + ' 相对' + IA_NAME[p] + '限值的降幅判定为 ' + t + '% 档', dep: ['@row:' + (1 + 2 * p) + '_1'] };
        }
      }
      /* 报告只做三项预评估时，氨、氡 填「/」表示本项不参评，降幅列不勾 */
      if (cv6 && cv6.lack) {
        for (var q = 0; q < 5; q++) {
          if (r.v[q] != null || cv6.lack.indexOf(IA_NAME[q]) < 0) continue;
          cells[(1 + 2 * q) + '_1'] = IA_MISS_FILL;
          evi[(1 + 2 * q) + '_1'] = { s: 'fill', q: qv, by: '报告未做' + IA_NAME[q] + '预评估，自动填「' + IA_MISS_FILL + '」标注不参评' };
        }
      } else {
        /* 没补值又缺项：说明是报告里确实没读到，按"部分未读到"提示 */
        if (r.v.filter(function (x) { return x != null; }).length < 5) allVal = false;
      }
      recs.push({ cells: cells, quote: qv, evi: evi });
      done.push(r.room + '：' + iaFmt(r.v));
    });

    var pm = iaParsePM(txt);
    /* PKPM 报告：PM 表是逐房间的（普通教室 RM01002 9.98 / 16.01），优先用这些行；
       楼层汇总（A-L01F）不是"房间类型"，不能再往房间类型列里填 */
    var pmPk = iaPkpmPM(txt);
    var pmFl = pm.filter(function (x) { return x.kind === 'floor'; });
    var pmAv = pm.filter(function (x) { return x.kind === 'avg'; });
    var pmRm = pm.filter(function (x) { return x.kind === 'room'; });
    if (pmPk.length) pm = pmPk;
    else if (pmRm.length) pm = pmRm;
    else if (pmFl.length) pm = pmFl;
    else if (pmAv.length) pm = pmAv;
    pm.slice(0, 5).forEach(function (x) {
      var bad = false, cells = {}, evi = {};
      var qpm = qRoom(x.room, [x.r25 || (x.p25 != null ? String(x.p25) : ''), x.r10 || (x.p10 != null ? String(x.p10) : '')]);
      if (x.room) { cells['0_1'] = x.room; evi['0_1'] = { s: 'doc', q: qpm, by: 'PM 年均浓度表原文房间/区域名称' }; }
      if (x.p25 != null) {
        cells['1_1'] = x.r25 || String(x.p25); if (x.p25 > 25) bad = true;
        evi['1_1'] = { s: 'doc', q: qpm, by: '原文 PM2.5 年均浓度（限值 ≤25）' };
      }
      if (x.p10 != null) {
        cells['2_1'] = x.r10 || String(x.p10); if (x.p10 > 50) bad = true;
        evi['2_1'] = { s: 'doc', q: qpm, by: '原文 PM10 年均浓度（限值 ≤50）' };
      }
      if (x.p25 != null || x.p10 != null) {
        cells['3_1'] = bad ? '超标' : '未超标';
        var pmDep = [];
        if (x.p25 != null) pmDep.push('@row:1_1');
        if (x.p10 != null) pmDep.push('@row:2_1');
        evi['3_1'] = { s: 'calc', q: qpm, by: '按 PM2.5≤25、PM10≤50 判定：' + (bad ? '存在超标项' : '均未超标'), dep: pmDep };
      }
      if (Object.keys(cells).length) pmRecs.push({ cells: cells, quote: qpm, evi: evi });
      done.push('PM：' + x.room + ' PM2.5=' + (x.p25 == null ? '—' : x.p25) + ' PM10=' + (x.p10 == null ? '—' : x.p10) + (bad ? '（超标）' : ''));
    });
    if (!pm.length) miss.push('室内 PM2.5 / PM10 年均浓度');

    if (!rows.length) {
      miss.push('房间污染物浓度（没读到"房间 + 氨/甲醛/苯/TVOC/氡"这样的行）');
    } else if (!tiers.length) {
      miss.push('污染物降幅（缺设计值）');
    } else {
      var cv5 = iaCover(rows);
      var minT = Math.min.apply(null, tiers);
      var only = cv5.lack ? ('已读到的 ' + cv5.have + ' ') : '';
      if (minT >= 20) done.push(only + '各污染物较限值降幅均达 20%，第 1 款可填 6 分');
      else if (minT >= 10) done.push(only + '各污染物较限值降幅均达 10%（未全达 20%），第 1 款可填 3 分');
      else done.push(only + '有污染物降幅不足 10%，第 1 款暂无对应档次');
      if (cv5.lack) done.push('本报告只含 ' + cv5.have + '，' + cv5.lack + ' 未做预评估，已填「' + IA_MISS_FILL + '」标注不参评');
      if (!allVal && !cv5.lack) done.push('部分污染物未读到检测值，降幅按已读到的项判断，请核对');
    }
    return { recs: recs, pmRecs: pmRecs, done: done, miss: miss, skipped: [], side: '', cover: rows.length ? iaCover(rows) : null };
  }
    scope.IA_LIM = IA_LIM;
    scope.IA_NAME = IA_NAME;
    scope.IA_MISS_FILL = IA_MISS_FILL;
    scope.IA_ROOM = IA_ROOM;
    scope.iaStrip = iaStrip;
    scope.iaNums = iaNums;
    scope.iaHeadCols = iaHeadCols;
    scope.iaLimToP = iaLimToP;
    scope.iaPairs = iaPairs;
    scope.iaDocSlots = iaDocSlots;
    scope.iaCover = iaCover;
    scope.iaOver = iaOver;
    scope.iaTier = iaTier;
    scope.iaCheck521Row = iaCheck521Row;
    scope.iaPkpm = iaPkpm;
    scope.iaPkpmPM = iaPkpmPM;
    scope.iaParse = iaParse;
    scope.iaPmPairs = iaPmPairs;
    scope.iaParsePM = iaParsePM;
    scope.iaFmt = iaFmt;
    scope.IA_TABLE = IA_TABLE;
    scope.iaRowSig = iaRowSig;
    scope.iaRecSig = iaRecSig;
    scope.iaAppendRows = iaAppendRows;
    scope.iaFillBoth = iaFillBoth;
    scope.clearIATable = clearIATable;
    scope.rules511 = rules511;
    scope.rules521 = rules521;
  };
})();
