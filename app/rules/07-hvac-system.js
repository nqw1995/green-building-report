/* GB/T 50378 本地识别规则模块：7.1.2 供暖空调设备能效（7.1.2 规范限值）。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["07-hvac-system"] = function (scope) {
    var cs = scope.cs;
    var recEvi = scope.recEvi;
  function hv712Cell(s) {
    var t = String(s == null ? '' : s).replace(/\s+/g, '');
    if (!t) return -1;
    if (/^序号$/.test(t)) return -1;                                       /* 序号单独一列，不能顶掉设备编号 */
    if (/^(?:设备编号|编号|代号|设备代号)/.test(t)) return 0;
    if (/^(?:设备型式|型式|形式)$/.test(t)) return 7;                     /* 型式单独一列，和名称拼起来 */
    if (/^(?:设备类型|设备名称|名称|型号|型式|规格型号|设备型号|类型|类别)/.test(t)) return 1;
    if (/台数|数量/.test(t)) return 2;
    if (/制冷量|冷量/.test(t)) return 3;
    if (/制热量|热量/.test(t)) return 4;
    return -1;
  }
  /* 设备表：按列名对位，只取设备基础参数（设备编号 / 设备类型 / 台数 / 额定制冷量 / 额定制热量）；
     设备表只填写设备编号 / 类型 / 台数 / 制冷量 / 制热量，用于核对 SCOP 限值。
     性能系数列一律忽略，不识别、不填值。
     兼容 Tab 分列与「双空格」分列；表头折成两行（设计值 / 限值）时跳过子表头。
     一张表最多 5 行；遇到第二个表头就另起一张表（冷热源机组表 / 电冷源设备表分开）。 */
  function hv712Equip(text, maxN) {
    var ls = String(text || '').split(/\r?\n/), map = null, tabs = [], rows = [], cap = maxN || 5;
    function num(v) {
      var s = String(v == null ? '' : v).replace(/\s*(?:kw|千瓦)(?:\s*[\/／]\s*台)?\s*$/i, '').replace(/[，,]/g, '');
      return /^\d+(?:\.\d+)?$/.test(s) ? s : '';
    }
    function isHead(cells) {
      var joined = cells.join(' ');
      return /设备编号|编号|序号/.test(joined) && /台数|数量/.test(joined) && /制冷量/.test(joined);
    }
    function addRow(rec) {
      if (rows.length >= cap) return;
      var dup = rows.some(function (r) { return r.id && r.id === rec.id && r.type === rec.type; });
      if (!dup) rows.push(rec);
    }
    for (var i = 0; i < ls.length; i++) {
      var raw = ls[i];
      if (!raw || !raw.trim()) continue;
      var cells = (raw.indexOf('\t') >= 0 ? raw.split('\t') : raw.split(/\s{2,}/))
        .map(function (c) { return String(c).trim(); });
      if (isHead(cells)) {
        /* 第二张表：收掉前一张，重新对列 */
        if (map && rows.length) { tabs.push(rows); rows = []; }
        var mm = [], prev = -1;
        cells.forEach(function (c) {
          var t = hv712Cell(c);
          if (t < 0 && prev >= 0 && !c) t = prev;      /* 合并单元格：沿用左邻列名 */
          if (t >= 0) prev = t;
          mm.push(t);
        });
        map = mm.filter(function (x) { return x >= 2; }).length >= 3 ? mm : map;
        continue;
      }
      if (!map) continue;
      if (/^(?:设计值|限值|规范值|标准值|台数|数量|制冷量|制热量|部分负荷)/.test(cells[0]) &&
        cells.length <= 3 && !/\d/.test(cells.join(''))) continue;    /* 折行的子表头 */
      var rec = { id: '', type: '', form: '', qty: '', cool: '', heat: '', raw: String(raw).trim().slice(0, 240) }, nN = 0;
      for (var k = 0; k < cells.length && k < map.length; k++) {
        var col = map[k], v = cells[k];
        if (col < 0 || !v) continue;
        if (col === 0) { if (!rec.id) rec.id = v.slice(0, 24); }
        else if (col === 1) { if (!rec.type) rec.type = v.slice(0, 40); }
        else if (col === 2) { if (!rec.qty) { var q = num(v); rec.qty = q || v.slice(0, 10); } }
        else if (col === 3) {
          var c3 = num(v);
          /* 冷水机组表常把冷量写成「1000/3516」（RT/KW 同格），取右边 kW（kW 恒大于同工况 RT） */
          if (!c3) {
            var pm = String(v).replace(/\s+/g, '').match(/^(\d+(?:\.\d+)?)\s*[\/／]\s*(\d+(?:\.\d+)?)$/);
            if (pm) c3 = String(Math.max(parseFloat(pm[1]), parseFloat(pm[2])));
          }
          if (c3 && !rec.cool) { rec.cool = c3; nN++; }
        }
        else if (col === 4) { var c4 = num(v); if (c4 && !rec.heat) { rec.heat = c4; nN++; } }
        else if (col === 7) { if (!rec.form) rec.form = v.slice(0, 30); }
      }
      if (/设备编号|设备类型|台数|制冷量/.test(rec.id + rec.type)) continue;   /* 表头重复 */
      if (!rec.type && !rec.id) continue;                  /* 空行 / 说明文字 */
      if (!nN) continue;                                   /* 一个数都没有，不算数据行 */
      addRow(rec);
    }
    if (rows.length) tabs.push(rows);
    return tabs;
  }

  /* ---------- 7.1.2：设备材料表式（序号/名称/规格型号/单位/数量）----------
     只提取设备名、制冷量 Q（kW，括号里是 RT 就记下）、制热量、台数、机组编号 L-x；
     设备表中的性能系数列不识别。
     OCR 常把同一列的文字堆在连续几行（名称一列、参数一列、备注一列），
     所以先在设备名附近找，找不到再按「同类字段出现顺序」配对。 */
  var HV712NAME = /(?:(?:变频|定频|磁悬浮|模块化|双级|高温){0,2})(?:(?:水冷|风冷)?(?:离心式|螺杆式|涡旋式|活塞式)|(?:离心式|螺杆式|涡旋式|活塞式)(?:水冷|风冷))?(?:冷水机组|热泵机组|多联机|变制冷剂流量(?:空调)?系统)/;
  var HV712RE_Q = /Q\s*[=＝:：]?\s*(\d{2,5}(?:\.\d+)?)\s*(?:kw|千瓦)/i;
  var HV712RE_COOL = /制冷量|Q\s*冷|Qc/i;
  var HV712RE_HEAT = /制热量|Q\s*热|Qh/i;
  var HV712RE_RT = /[（(]\s*(\d{2,4})\s*RT\s*[）)]/i;
  var HV712RE_NO = /L\s*[-－~～]\s*\d+(?:\s*[-－~～]\s*\d+)?/;
  var HV712RE_QTY = /台\s*(\d{1,2})(?!\d)/;
  function hv712Mach(T) {
    /* OCR 常在汉字之间插入空格（「变 频 离 心 式 水 冷」），先并回去，
       但不能动数字和「台 3」这类跨列的内容 */
    var raw = String(T || '').replace(/\r/g, '');
    for (var k0 = 0; k0 < 3; k0++) {
      var nxt = raw.replace(/([\u4e00-\u9fa5])[ \t\u3000]+(?=[\u4e00-\u9fa5])/g, '$1');
      if (nxt === raw) break;
      raw = nxt;
    }
    var lines = raw.split('\n');
    var flat = raw.replace(/\s+/g, ' ');
    var devs = [], i, m;
    for (i = 0; i < lines.length; i++) {
      m = lines[i].match(HV712NAME);
      if (!m) continue;
      if (/(?:不|未)(?:采用|设置|使用)/.test(lines[i])) continue;
      devs.push({ idx: i, name: m[0] });
    }
    if (!devs.length) return [];
    function okNum(v, lo, hi) { var x = parseFloat(v); return x >= lo && x <= hi ? String(v) : ''; }
    function labeledKw(src, lab, other) {
      var r = new RegExp(lab.source, 'gi'), x, othRe = new RegExp(other.source, 'i');
      while ((x = r.exec(src))) {
        var seg = src.slice(x.index + x[0].length, x.index + x[0].length + 28);
        var stop = seg.search(othRe);
        if (stop >= 0) seg = seg.slice(0, stop);
        var m = seg.match(/[^0-9]{0,14}?(\d+(?:\.\d+)?)\s*(?:kw|千瓦)/i);
        if (m) return m[1];
      }
      return '';
    }
    function seq(re) {
      var a = [], r = new RegExp(re.source, 'g' + (re.ignoreCase ? 'i' : '')), x;
      while ((x = r.exec(flat)) !== null) a.push(x);
      return a;
    }
    var gq = seq(HV712RE_Q), gn = seq(HV712RE_NO), gt = seq(HV712RE_QTY);
    var out = [];
    devs.forEach(function (d, k) {
      var end = k + 1 < devs.length ? devs[k + 1].idx : Math.min(lines.length, d.idx + 40);
      var b = lines.slice(d.idx, end).join(' ');
      var qRaw = labeledKw(b, HV712RE_COOL, HV712RE_HEAT);
      if (!qRaw) {
        var qre = new RegExp(HV712RE_Q.source, 'gi'), qx;
        while ((qx = qre.exec(b))) {
          if (/制热|Q\s*热/i.test(b.slice(Math.max(0, qx.index - 14), qx.index))) continue;
          qRaw = qx[1]; break;
        }
      }
      if (!qRaw && gq[k] && !/制热|Q\s*热/i.test(flat.slice(Math.max(0, gq[k].index - 14), gq[k].index))) qRaw = gq[k][1];
      var q = okNum(qRaw, 3, 30000);
      var no = (b.match(HV712RE_NO) || [])[0] || (gn[k] ? gn[k][0] : '');
      var qty = (b.match(HV712RE_QTY) || [])[1] || (gt[k] ? gt[k][1] : '');
      var rt = (b.match(HV712RE_RT) || [])[1] || '';
      var isHeat = /热泵|制热|Q\s*热/i.test(b);
      var hpRaw = isHeat ? labeledKw(b, HV712RE_HEAT, HV712RE_COOL) : '';
      if (isHeat && !hpRaw) {
        var hqre = new RegExp(HV712RE_Q.source, 'gi'), hqx;
        while ((hqx = hqre.exec(b))) {
          if (/制热|Q\s*热/i.test(b.slice(Math.max(0, hqx.index - 14), hqx.index))) { hpRaw = hqx[1]; break; }
        }
      }
      var hp = isHeat ? okNum(hpRaw, 3, 30000) : '';
      if (!q && !hp) return;               /* 只有名字、没有设备基础参数，不落表 */
      out.push({ id: no, type: d.name, qty: qty, cool: q || '', rt: rt, heat: hp || '',
        quote: lines.slice(d.idx, Math.min(end, d.idx + 4)).join(' ').slice(0, 240) });
    });
    return out.slice(0, 5);
  }

  /* 空调系统电冷源综合制冷性能系数 SCOP 限值：GB 50189-2015 第 4.2.12 条及表 4.2.12
     仅水冷电动冷水机组（活塞/涡旋、螺杆、离心），列序同上；多台机组类型不同时限值按名义制冷量加权 */
  var HV712SCOP = [
    { t: 'piston', lo: -1, hi: 528, v: [3.3, 3.3, 3.3, 3.3, 3.4, 3.6] },
    { t: 'screw', lo: -1, hi: 528, v: [3.6, 3.6, 3.6, 3.6, 3.6, 3.7] },
    { t: 'screw', lo: 528, hi: 1163, v: [4.0, 4.0, 4.0, 4.0, 4.1, 4.2] },
    { t: 'screw', lo: 1163, hi: 1e9, v: [4.0, 4.1, 4.2, 4.4, 4.4, 4.4] },
    { t: 'centri', lo: -1, hi: 1163, v: [4.0, 4.0, 4.1, 4.1, 4.1, 4.2] },
    { t: 'centri', lo: 1163, hi: 2110, v: [4.1, 4.2, 4.2, 4.4, 4.4, 4.5] },
    { t: 'centri', lo: 2110, hi: 1e9, v: [4.5, 4.5, 4.5, 4.5, 4.6, 4.6] }
  ];
  function hv712ChillerType(type) {
    return /离心/.test(type) ? 'centri' : (/螺杆/.test(type) ? 'screw' : (/活塞|涡旋/.test(type) ? 'piston' : ''));
  }
  /* SCOP 限值：GB 50189-2015 表 4.2.12（水冷电动冷水机组；风冷/多联机不适用，返回空） */
  function hv712ScopLimit(type, kw, ci) {
    if (ci < 0) return '';
    if (/风冷|蒸发冷却|空气源|多联机|变制冷剂流量/.test(type)) return '';
    var t = hv712ChillerType(type);
    if (!t) return '';
    var cc = parseFloat(kw);
    if (!(cc > 0)) return '';
    var hit = null;
    HV712SCOP.forEach(function (r) {
      if (r.t !== t) return;
      if (cc > r.lo && cc <= r.hi) hit = r;
    });
    if (!hit) return '';
    return String(Math.round(hit.v[ci] * 100) / 100);
  }
  /* 识别原文里的 SCOP 设计值：认「SCOP=4.5」「电冷源综合制冷性能系数（SCOP）为 4.5」「设计值：4.5」；
     带「不应低于 / 限值 / 标准值」的规范限值句不当设计值 */
  function hv712ScopPick(T) {
    var ls = String(T || '').replace(/\r/g, '').split('\n');
    for (var i = 0; i < ls.length; i++) {
      var line = ls[i];
      if (!/SCOP|电冷源综合制冷性能系数/i.test(line)) continue;
      var s = line.replace(/\s+/g, ' ').trim();
      var dm = s.match(/(?:设计值|计算值|实际值)\s*[:：=＝为]?\s*(\d+(?:\.\d+)?)/);
      var val = '', mt = null;
      if (dm) { val = dm[1]; mt = dm; }
      else {
        var mm = s.match(/(?:SCOP|电冷源综合制冷性能系数)(?:[（(][^）)]{0,12}[）)])?\s*(?:[:：=＝为]|达到|约)?\s*(\d+(?:\.\d+)?)/i);
        if (mm) {
          var around = s.slice(Math.max(0, mm.index - 6), mm.index + mm[0].length + 4);
          if (!/不应低于|不应小于|限值|标准值|规范值|≥|>=/.test(around)) { val = mm[1]; mt = mm; }
        }
      }
      if (!val) continue;
      var n = parseFloat(val);
      if (!(n > 0.5 && n < 15)) continue;
      return { v: String(n), q: line.trim().slice(0, 200) };
    }
    return null;
  }
  /* 气候区序号：0 严寒A、B；1 严寒C；2 温和；3 寒冷；4 夏热冬冷；5 夏热冬暖。
     文件里没写气候区、也没写城市时，按项目惯例默认「夏热冬暖」（HV712_CLIM_DEF 记下是默认值） */
  var HV712_CLIM_DEF = false;
  function hv712ClimIdx(txt) {
    HV712_CLIM_DEF = false;
    var t = String(txt || '');
    if (/严寒/.test(t)) return /严寒\s*C/.test(t) ? 1 : 0;
    if (/夏热冬暖/.test(t)) return 5;
    if (/夏热冬冷/.test(t)) return 4;
    if (/寒冷/.test(t)) return 3;
    if (/温和/.test(t)) return 2;
    /* 只写了城市（本工程位于深圳 / 工程地点：上海）就按城市推气候区 */
    var mc = /(?:工程地点|项目所在地|建设地点|项目地址|项目位置|位于|地处)[^。；;\n]{0,12}?(深圳|广州|珠海|东莞|佛山|南宁|海口|三亚|福州|厦门|泉州|香港|澳门|上海|南京|苏州|杭州|宁波|合肥|武汉|长沙|南昌|成都|重庆|北京|天津|石家庄|太原|济南|西安|郑州|青岛|哈尔滨|长春|沈阳)/.exec(t);
    if (mc) {
      var z = '深圳|广州|珠海|东莞|佛山|南宁|海口|三亚|福州|厦门|泉州|香港|澳门';
      if (new RegExp('^(?:' + z + ')$').test(mc[1])) return 5;
      if (/^(?:上海|南京|苏州|杭州|宁波|合肥|武汉|长沙|南昌|成都|重庆)$/.test(mc[1])) return 4;
      if (/^(?:北京|天津|石家庄|太原|济南|西安|郑州|青岛)$/.test(mc[1])) return 3;
      return 0;   /* 哈尔滨 / 长春 / 沈阳：严寒 */
    }
    /* 退一步读 7.2.1 的「建筑气候区划」前置勾选：Ⅰ严寒、Ⅱ寒冷、Ⅲ夏热冬冷、Ⅳ夏热冬暖、Ⅴ温和 */
    var st = cs('7.2.1'), ev = (st && st.ev) || {};
    for (var i = 0; i < 5; i++) {
      if (ev['pc_7.2.1_climate_' + i]) return [0, 3, 4, 5, 2][i];
    }
    HV712_CLIM_DEF = true;
    return 5;
  }

  function rules712(txt, set) {
    var T = String(txt || '');
    var done = [], miss = [], n = 0;
    var climIdxUsed = -1;    /* SCOP 限值用了哪个气候区（供识别说明交代） */
    /* 条文 / 规范原文段不能当项目做法：含"应区分""不应低于""得分""评价"这类句式的行先剔掉。
       CAD 导出的文字层是一大段一大段的长行，整行剔会把整张图剔空，所以长行不动 */
    var body = T.split(/\r?\n/).filter(function (l) {
      if (!l.trim()) return false;
      if (l.length > 300) return true;
      return !/(?:应区分|不应低于|不宜|评价总分值|自评得分|评分项|本标准|《绿色建筑评价标准》|现行国家标准|条文说明|具体评价方式)/.test(l);
    }).join('\n');
    var bf = body.replace(/[\s\u3000]+/g, '');
    var flat = T.replace(/[\s\u3000]+/g, '');
    var KW = '(?:[kK][wW]|千瓦)';
    var lines712 = T.split(/\r?\n/);
    function q712(kwRe, val) {
      var vv = val == null ? '' : String(val), label = '';
      for (var qi = 0; qi < lines712.length; qi++) {
        var l = lines712[qi];
        if (!kwRe.test(l)) continue;
        if (vv && l.indexOf(vv) >= 0) return l.trim();
        if (!label) label = l.trim();
      }
      return label;
    }

    /* 表里没数据的设备基础格填「/」占位（只碰 3 冷量 / 4 热量；编号、类型、台数不动；性能系数列不写） */
    function hv712Dash(tk, ri, quote) {
      ['3', '4'].forEach(function (c) {
        var k = tk + '_' + ri + '_' + c + '_1';
        if (set[k] == null || String(set[k]).trim() === '') {
          set[k] = '/';
          recEvi(k, { s: 'fill', q: quote || '', by: '原文该格无数据，自动填「/」占位，请人工核对' });
        }
      });
    }

    /* ---------- 冷 / 热负荷 ---------- */
    function pick(re, src) { var m = String(src || '').match(re); return m ? parseFloat(m[1]) : null; }
    var cCalc = pick(new RegExp('计算冷负荷[^0-9]{0,10}(\\d+(?:\\.\\d+)?)\\s*' + KW), bf);
    var cDes = pick(new RegExp('设计冷负荷[^0-9]{0,10}(\\d+(?:\\.\\d+)?)\\s*' + KW), bf);
    var hCalc = pick(new RegExp('计算热负荷[^0-9]{0,10}(\\d+(?:\\.\\d+)?)\\s*' + KW), bf);
    var hDes = pick(new RegExp('设计热负荷[^0-9]{0,10}(\\d+(?:\\.\\d+)?)\\s*' + KW), bf);
    if (cDes == null && cCalc == null) {
      var cGen = pick(new RegExp('(?:空调|建筑|系统)?(?:冷负荷|制冷负荷)(?:为|约|：|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*' + KW), bf);
      if (cGen != null) cDes = cGen;
    }
    if (hDes == null && hCalc == null) {
      var hGen = pick(new RegExp('(?:空调|建筑|系统)?(?:热负荷|供暖负荷|供热负荷)(?:为|约|：|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*' + KW), bf);
      if (hGen != null) hDes = hGen;
    }
    if (cCalc != null) {
      set.m12_0 = String(cCalc);
      recEvi('m12_0', { s: 'doc', q: q712(/计算冷负荷/, cCalc), by: '原文计算冷负荷' });
      done.push('计算冷负荷 ' + cCalc + ' kW'); n++;
    }
    if (cDes != null) {
      set.m12_1 = String(cDes);
      recEvi('m12_1', { s: 'doc', q: q712(/设计冷负荷|冷负荷|制冷负荷/, cDes), by: '原文设计冷负荷' });
      done.push('设计冷负荷 ' + cDes + ' kW'); n++;
    }
    if (cCalc == null && cDes == null) miss.push('冷负荷（计算 / 设计）');
    if (hCalc != null) {
      set.m13_0 = String(hCalc);
      recEvi('m13_0', { s: 'doc', q: q712(/计算热负荷/, hCalc), by: '原文计算热负荷' });
      done.push('计算热负荷 ' + hCalc + ' kW'); n++;
    }
    if (hDes != null) {
      set.m13_1 = String(hDes);
      recEvi('m13_1', { s: 'doc', q: q712(/设计热负荷|热负荷|供暖负荷|供热负荷/, hDes), by: '原文设计热负荷' });
      done.push('设计热负荷 ' + hDes + ' kW'); n++;
    }
    if (hCalc == null && hDes == null) miss.push('热负荷（计算 / 设计）');

    /* ---------- 空调形式：多联机 / 分体空调 ---------- */
    var noMulti = /不(?:采用|设|使用)[^。；，,]{0,8}多联机/.test(bf);
    var multiM = bf.match(/多联机|VRV|VRF|变制冷剂流量/);
    var multi = !!multiM && !noMulti;
    if (multi) {
      set.o8_0 = '√'; set.o8_1 = null;
      recEvi('o8_0', { s: 'doc', q: q712(/多联机|VRV|VRF|变制冷剂流量/, null), by: '原文写明采用多联机/变制冷剂流量系统' });
      done.push('采用多联机（是）'); n++;
    } else if (noMulti) {
      set.o8_1 = '√'; set.o8_0 = null;
      recEvi('o8_1', { s: 'doc', q: q712(/多联机/, null), by: '原文写明不采用多联机' });
      done.push('文件写明不采用多联机（否）'); n++;
    } else miss.push('是否采用多联机');
    var noSplit = /不(?:采用|设|使用)[^。；，,]{0,8}分体/.test(bf);
    var split = /分体(?:式)?空调|壁挂(?:式)?空调|柜式空调|挂机/.test(bf) && !noSplit;
    if (split) {
      set.o10_0 = '√'; set.o10_1 = null;
      recEvi('o10_0', { s: 'doc', q: q712(/分体|壁挂|柜式空调|挂机/, null), by: '原文写明采用分体式空调' });
      done.push('采用分体空调（是）'); n++;
    } else if (noSplit) {
      set.o10_1 = '√'; set.o10_0 = null;
      recEvi('o10_1', { s: 'doc', q: q712(/分体/, null), by: '原文写明不采用分体空调' });
      done.push('文件写明不采用分体空调（否）'); n++;
    } else miss.push('是否采用分体空调');

    /* ---------- 分区 / 分区控制：只在文件写了做法时勾 ---------- */
    var mZone = bf.match(/(?:按|根据|依据|结合)[^。；]{0,26}(?:朝向|功能|用途|使用时间)[^。；]{0,26}分区/) ||
      bf.match(/空调(?:系统|区域|水系统|风系统)[^。；]{0,14}(?:划分|分为|细分)[^。；]{0,20}(?:区域|系统|环路)/) ||
      bf.match(/(?:细分|划分)[^。；]{0,10}空调(?:区域|系统)/);
    if (mZone) {
      set.o2_0 = '√'; set.o2_1 = null;
      recEvi('o2_0', { s: 'doc', q: q712(/分区|划分|细分/, null) || mZone[0], by: '原文写明按朝向/功能/使用时间细分空调区域' });
      done.push('按功能 / 朝向细分空调区域（是）'); n++;
    } else miss.push('是否按朝向、功能细分供暖空调区域');
    var mCtrl = bf.match(/分区控制|分区调节|分室(?:控制|调节|温控)|分楼层控制|独立(?:控制|调节|启停)|温控器|就地控制|室温(?:自动)?控制|BA\s*控制/);
    if (mCtrl) {
      set.o4_0 = '√'; set.o4_1 = null;
      recEvi('o4_0', { s: 'doc', q: q712(/分区控制|分区调节|分室|分楼层控制|独立控制|温控器|就地控制|室温|BA\s*控制/, null) || mCtrl[0], by: '原文写明可分区控制（' + mCtrl[0] + '）' });
      done.push('可实现分区控制（是，' + mCtrl[0] + '）'); n++;
    } else miss.push('是否可实现分区控制');

    /* 分区简要说明：只用文件里确实写到的分区依据拼句 */
    if (mZone || mCtrl) {
      var basis = [];
      if (/朝向/.test(bf)) basis.push('房间朝向');
      if (/功能|用途/.test(bf)) basis.push('使用功能');
      if (/使用时间/.test(bf)) basis.push('使用时间');
      var s6 = '空调系统' + (basis.length ? '按' + basis.join('、') + '划分' : '划分') + '空调区域';
      s6 += mCtrl ? '，各区域可分区控制（' + mCtrl[0] + '）' : '，分区控制方式需补充';
      set.n6 = s6 + '。';
      recEvi('n6', { s: 'calc', q: (mZone ? mZone[0] : '') + (mCtrl ? '；' + mCtrl[0] : ''), by: '根据原文分区与控制描述整理为简要说明', dep: mZone && mCtrl ? ['o2_0', 'o4_0'] : (mZone ? ['o2_0'] : ['o4_0']) });
    }

/* ---------- 设备基础参数：只取编号 / 类型 / 台数 / 制冷量 / 制热量，用于核对 SCOP 限值 ---------- */
    var tabs712 = hv712Equip(T, 60);
    var eq = [];
    (tabs712 || []).forEach(function (tb) { eq = eq.concat(tb || []); });
    var isVrfDoc = /多联机|变制冷剂流量|VRV|VRF/i.test(T);
    var ciDoc = hv712ClimIdx(T);
    if (eq.length) {
      /* 表里常把室外机和室内机混排（多联机表尤其明显），冷热源只取室外机 / 机组本体 */
      var eqRow = eq.filter(function (r) { return !/室内机|新风处理机|新风机组|风机盘管|全热|室内机组/.test(r.type); });
      if (!eqRow.length) eqRow = eq;
      /* 一张图纸里每层一台室外机时，t15 只有 5 行可填：同「类型 + 冷量档」合并台数 */
      var merg = [];
      eqRow.forEach(function (r) {
        /* 多联机图纸的冷热源表里写的是「室外机」，设备类型要落成多联机（型式另加括号） */
        var isVrfRow = isVrfDoc && (/室外机|室外机组|机组$/.test(r.type) || /多联机|变制冷剂流量|VRV|VRF/i.test(r.type)) && !/冷水机组|风冷冷水|水冷冷水/.test(r.type);
        var name = isVrfRow ? '多联机' : r.type;
        var t = name + (r.form ? '（' + r.form + '）' : '');
        var hit = null;
        merg.forEach(function (m) { if (m.key === t + '|' + r.cool) hit = m; });
        if (!hit) {
          merg.push({ key: t + '|' + r.cool, type: t, cool: r.cool, heat: r.heat, qty: r.qty, ids: r.id ? [r.id] : [], isVrf: isVrfRow, quote: r.raw || '' });
        } else {
          var q = (parseFloat(hit.qty) || 0) + (parseFloat(r.qty) || 0);
          if (q) hit.qty = String(q);
          if (r.id) hit.ids.push(r.id);
          if (isVrfRow) hit.isVrf = true;
          if (!hit.quote && r.raw) hit.quote = r.raw;
        }
      });
      /* 两张表分开落：冷水机组 / 热泵机组属「冷热源机组」（t15），多联机属「电冷源设备」（t17） */
      var cnt = { t15: 0, t17: 0 }, written = [];
      merg.forEach(function (r) {
        var tk = r.isVrf ? 't17' : 't15';
        if (cnt[tk] >= 5) return;                 /* 每张表最多 5 行 */
        var ri = ++cnt[tk];
        var id = r.ids.length === 1 ? r.ids[0] : (r.ids.length ? r.ids[0] + '等 ' + r.ids.length + ' 组' : '');
        set[tk + '_' + ri + '_0_1'] = id;
        set[tk + '_' + ri + '_1_1'] = r.type;
        set[tk + '_' + ri + '_2_1'] = r.qty;
        set[tk + '_' + ri + '_3_1'] = r.cool;
        set[tk + '_' + ri + '_4_1'] = r.heat;
        var rq = r.quote || '';
        recEvi(tk + '_' + ri + '_0_1', { s: 'doc', q: rq, by: '设备表原文设备编号' });
        recEvi(tk + '_' + ri + '_1_1', { s: 'doc', q: rq, by: '设备表原文设备名称/型式' + (r.isVrf ? '（多联机/室外机按冷热源口径归为多联机）' : '') });
        recEvi(tk + '_' + ri + '_2_1', { s: 'doc', q: rq, by: '设备表原文台数' + (r.ids.length > 1 ? '（同冷量档 ' + r.ids.length + ' 组合并）' : '') });
        recEvi(tk + '_' + ri + '_3_1', { s: 'doc', q: rq, by: '设备表原文制冷量' });
        recEvi(tk + '_' + ri + '_4_1', { s: 'doc', q: rq, by: '设备表原文制热量' });
        hv712Dash(tk, ri, rq);
        written.push(r);
      });
      n += written.length;
      var tbl712 = [];
      if (cnt.t15) tbl712.push('冷热源机组设备表（冷水机组 / 热泵机组）' + cnt.t15 + ' 行');
      if (cnt.t17) tbl712.push('电冷源设备表（多联机）' + cnt.t17 + ' 行');
      done.push(tbl712.join('、') + '，只取设备基础参数（设备编号 + 名称 / 型式 + 台数 + 制冷量 / 制热量），用于核对 SCOP 限值' +
        (merg.length > written.length ? '；同冷量档合并台数，另 ' + (merg.length - written.length) + ' 组未列出' : ''));
    } else {
      /* 设备材料表式：序号 / 名称 / 规格型号 / 单位 / 数量 —— 按设备名找 Q、台数，只填基础参数 */
      var mach = hv712Mach(T);
      if (mach.length) {
        var cnt = { t15: 0, t17: 0 };
        mach.forEach(function (r) {
          var multi = /多联机|变制冷剂流量/.test(r.type);
          /* 多联机进「电冷源设备」（t17），冷水机组 / 热泵机组进「冷热源机组」（t15） */
          var tk = multi ? 't17' : 't15';
          if (cnt[tk] < 5) {
            var ri = ++cnt[tk];
            set[tk + '_' + ri + '_0_1'] = r.id;
            set[tk + '_' + ri + '_1_1'] = r.type;
            set[tk + '_' + ri + '_2_1'] = r.qty;
            set[tk + '_' + ri + '_3_1'] = r.cool;
            set[tk + '_' + ri + '_4_1'] = r.heat;
            var rqm = r.quote || '';
            recEvi(tk + '_' + ri + '_0_1', { s: 'doc', q: rqm, by: '设备材料表原文设备编号' });
            recEvi(tk + '_' + ri + '_1_1', { s: 'doc', q: rqm, by: '设备材料表原文设备名称/型号' });
            recEvi(tk + '_' + ri + '_2_1', { s: 'doc', q: rqm, by: '设备材料表原文台数' });
            recEvi(tk + '_' + ri + '_3_1', { s: 'doc', q: rqm, by: '设备材料表原文制冷量 Q' + (r.rt ? '（原文另有 ' + r.rt + 'RT，按 kW 值填）' : '') });
            recEvi(tk + '_' + ri + '_4_1', { s: 'doc', q: rqm, by: '设备材料表原文制热量' });
            hv712Dash(tk, ri, rqm);
          }
        });
        n += cnt.t15 + cnt.t17;
        var tbName = [];
        if (cnt.t15) tbName.push('冷热源机组设备表（冷水机组 / 热泵机组）' + cnt.t15 + ' 行');
        if (cnt.t17) tbName.push('电冷源设备表（多联机）' + cnt.t17 + ' 行');
        done.push(tbName.join('、') + '，只取设备基础参数（设备材料表的名称 + Q 制冷量 + 台数），用于核对 SCOP 限值');
        if (mach.some(function (r) { return r.rt; })) {
          done.push('制冷量原文同时给了 RT，按 kW 值填（' + mach.filter(function (r) { return r.rt; }).map(function (r) { return r.id ? r.id + ' ' + r.rt + 'RT' : r.rt + 'RT'; }).join('、') + '）');
        }
      } else miss.push('冷热源机组设备表（没读到「设备编号 / 台数 / 制冷量」列名的表，也没读到「名称 + Q=xxxkW」的设备材料表）');
    }

    /* ---------- 电冷源综合制冷性能系数 SCOP（GB 50189-2015 第 4.2.12 条及表 4.2.12） ---------- */
    /* 7.1.2 第 2 款评的是电冷源综合制冷性能系数 SCOP：按水冷机组类型 + 名义制冷量 + 气候区查表；
       多台 / 多类型机组按名义制冷量加权确定限值。 */
    var scopSw = 0, scopSl = 0, scopN = 0, scopUsed = false;
    for (var sri = 1; sri <= 5; sri++) {
      var stype = String(set['t15_' + sri + '_1_1'] || '').trim();
      var scool = parseFloat(set['t15_' + sri + '_3_1']);
      var sqty = parseFloat(set['t15_' + sri + '_2_1']) || 1;
      if (!stype || !(scool > 0)) continue;
      var slim = hv712ScopLimit(stype, scool, ciDoc);
      if (!slim) continue;
      scopSw += scool * sqty;
      scopSl += scool * sqty * parseFloat(slim);
      scopN++;
    }
    var scopLimit = '';
    if (scopSw > 0) {
      scopLimit = String(Math.round(scopSl / scopSw * 100) / 100);
      set.m22_1 = scopLimit;
      recEvi('m22_1', {
        s: 'std',
        q: q712(/冷水机组|设备编号|设备类型/, null) || '',
        by: '按现行 GB 50189-2015 第 4.2.12 条及表 4.2.12 查 SCOP 限值' +
          (scopN > 1 ? '（多台 / 多类型机组按名义制冷量加权）' : '') +
          (HV712_CLIM_DEF ? '（文件未写气候区，按夏热冬暖默认）' : '')
      });
      done.push('SCOP 限值 ' + scopLimit + ' W/W（GB 50189-2015 表 4.2.12' +
        (scopN > 1 ? '，按冷量加权' : '') + '）');
      n++;
      scopUsed = true;
      climIdxUsed = ciDoc;
    }
    var scopPick = hv712ScopPick(T);
    if (scopPick) {
      set.m22_0 = scopPick.v;
      recEvi('m22_0', { s: 'doc', q: scopPick.q, by: '原文电冷源综合制冷性能系数（SCOP）设计值' });
      done.push('SCOP 设计值 ' + scopPick.v + ' W/W');
      n++;
    } else miss.push('电冷源综合制冷性能系数（SCOP）设计值');
    if (scopPick && scopLimit) {
      var scopOk = parseFloat(scopPick.v) >= parseFloat(scopLimit);
      done.push('SCOP 设计值 ' + scopPick.v + (scopOk ? ' ≥ ' : ' ＜ ') + '限值 ' + scopLimit +
        ' W/W（' + (scopOk ? '满足' : '不满足，需核对') + '，控制项结论请人工确认）');
    }
    if (HV712_CLIM_DEF && scopUsed) done.push('文件没写建筑气候区，SCOP 限值按夏热冬暖地区取（不在该气候区请改规范值）');

    /* ---------- 变频技术说明 ---------- */
    var mInv = bf.match(/(?:空调|冷热源|机组|压缩机|多联机|室外机)[^。；]{0,24}变频|变频[^。；]{0,24}(?:空调|冷热源|机组|压缩机|多联机|室外机)|无级调节|模块化组合/);
    if (mInv) {
      set.n20 = '冷热源机组按负荷变化变频调节，自动调整制冷（热）量' +
        (/模块化/.test(bf) ? '，并采用模块化组合、按需启停' : '') + '。';
      recEvi('n20', { s: 'calc', q: q712(/变频|无级调节|模块化组合/, null) || mInv[0], by: '根据原文变频/调节描述整理为简要说明' });
      done.push('变频技术：已写入简要说明');
      n++;
    } else miss.push('变频技术说明');

    /* SCOP 限值用了哪个气候区（def=true 表示文件没写、按夏热冬暖默认取） */
    var climUsed = scopUsed ? { idx: climIdxUsed, def: HV712_CLIM_DEF } : null;
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n, clim: climUsed };
  }
    scope.hv712Cell = hv712Cell;
    scope.hv712Equip = hv712Equip;
    scope.HV712NAME = HV712NAME;
    scope.HV712RE_Q = HV712RE_Q;
    scope.HV712RE_COOL = HV712RE_COOL;
    scope.HV712RE_HEAT = HV712RE_HEAT;
    scope.HV712RE_RT = HV712RE_RT;
    scope.HV712RE_NO = HV712RE_NO;
    scope.HV712RE_QTY = HV712RE_QTY;
    scope.hv712Mach = hv712Mach;
    scope.HV712SCOP = HV712SCOP;
    scope.hv712ChillerType = hv712ChillerType;
    scope.hv712ScopLimit = hv712ScopLimit;
    scope.hv712ScopPick = hv712ScopPick;
    scope.HV712_CLIM_DEF = HV712_CLIM_DEF;
    scope.hv712ClimIdx = hv712ClimIdx;
    scope.rules712 = rules712;
  };
})();
