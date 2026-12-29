/* GB/T 50378 本地识别规则模块：8.1.4 / 8.2.5 海绵城市与雨水径流。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["08-water-sponge"] = function (scope) {
    var recEvi = scope.recEvi;
  var HM_FAC = [
    { n: '雨水花园', r: 0, re: /雨水花园/ },
    { n: '下凹式绿地', r: 1, re: /下凹式?绿地|下沉式?绿地/ },
    { n: '植被浅沟', r: 2, re: /植被浅沟|植草沟/ },
    { n: '雨水截留设施', r: 3, re: /雨水截留设施|截留设施/ },
    { n: '渗透设施', r: 4, re: /渗透设施/ },
    { n: '雨水塘', r: 5, re: /雨水塘/ },
    { n: '雨水湿地', r: 6, re: /雨水湿地/ },
    { n: '景观水体', r: 7, re: /景观水体/ },
    { n: '多功能调蓄设施', r: 8, re: /多功能调蓄设施/ },
    { n: '其他', r: 9, re: /其他|其它/ }
  ];
  var HM_PAVE = [
    { n: '植草砖', r: 0, re: /植草砖/ },
    { n: '透水沥青', r: 1, re: /透水沥青/ },
    { n: '透水混凝土', r: 2, re: /透水混凝土/ },
    { n: '透水地砖', r: 3, re: /透水地砖|透水砖/ },
    { n: '其他', r: 4, re: /其他|其它/ }
  ];
  function hmNum(v) {
    if (v == null) return null;
    var s = String(v).replace(/[,，\s]/g, '').replace(/[^\d.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function hmRound(n, d) {
    if (n == null || !isFinite(n)) return null;
    var p = Math.pow(10, d == null ? 2 : d);
    return Math.round(n * p) / p;
  }
  function hmFmt(n) {
    return n == null || !isFinite(n) ? '' : String(hmRound(n, 2));
  }
  function hmNormArea(raw) {
    return String(raw == null ? '' : raw).replace(/\r/g, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[％﹪]/g, '%')
      .replace(/㎡|m²|m\s*2|平方米/gi, 'm2')
      .replace(/hm2|公顷/gi, 'hm2')
      .replace(/[\u00a0\u3000]/g, ' ');
  }
  /* 只排除“引导性指标 / 规划要求”这类目标值，不能把实测比例一起过滤 */
  function hmTargetCtx(t, idx) {
    var seg = t.slice(Math.max(0, idx - 90), idx);
    var cut = Math.max(seg.lastIndexOf('。'), seg.lastIndexOf('；'), seg.lastIndexOf(';'), seg.lastIndexOf('\n'));
    if (cut >= 0) seg = seg.slice(cut + 1);
    if (/(?:引导性指标|指标要求|规划要求|规划条件|控制目标|控制指标|目标值|限值)/.test(seg)) return true;
    return /(?:要求|不小于|不低于|不应小于|≥|大于等于)\s*(?:为|是|应|达到)?\s*$/.test(seg);
  }
  function hmScanOne(t, pats, opt) {
    opt = opt || {};
    for (var i = 0; i < pats.length; i++) {
      var re = new RegExp(pats[i].source, 'g'), m;
      while ((m = re.exec(t))) {
        var pre = t.slice(Math.max(0, m.index - 40), m.index);
        if (opt.skipTarget && hmTargetCtx(t, m.index)) continue;
        if (opt.skipNeg && /[非不]$/.test(pre.slice(-1))) continue;
        if (opt.skipRe && opt.skipRe.test(pre)) continue;
        var v = hmNum(m[1]);
        if (v == null) continue;
        return { v: v, m: m, i: m.index, s: t.slice(Math.max(0, m.index - 18), Math.min(t.length, m.index + m[0].length + 18)) };
      }
    }
    return null;
  }
  function hmMapFacName(s) {
    s = String(s == null ? '' : s).replace(/\s+/g, '').replace(/^\d+[.、)）]?/, '').replace(/[:：]/g, '').replace(/面积$/, '');
    if (!s || s.length > 14) return -1;
    if (/^(?:其他|其它)$/.test(s)) return 9;
    if (/^雨水花园/.test(s)) return 0;
    if (/^(?:下凹式绿地|下凹绿地|下沉式绿地|下沉绿地)/.test(s)) return 1;
    if (/^(?:植被浅沟|植草沟)/.test(s)) return 2;
    if (/^(?:雨水截留设施|截留设施)/.test(s)) return 3;
    if (/^渗透设施/.test(s)) return 4;
    if (/^雨水塘/.test(s)) return 5;
    if (/^雨水湿地/.test(s)) return 6;
    if (/^景观水体/.test(s)) return 7;
    if (/^多功能调蓄设施/.test(s)) return 8;
    return -1;
  }
  function hmMapPaveName(s) {
    s = String(s == null ? '' : s).replace(/\s+/g, '').replace(/^\d+[.、)）]?/, '').replace(/[:：]/g, '').replace(/面积$/, '');
    if (!s || s.length > 14) return -1;
    if (/^(?:其他|其它)$/.test(s)) return 4;
    if (/^植草砖(?:铺装)?$/.test(s)) return 0;
    if (/^透水沥青(?:铺装|路面)?$/.test(s)) return 1;
    if (/^透水混凝土(?:铺装)?$/.test(s)) return 2;
    if (/^(?:透水地砖|透水砖)(?:铺装)?$/.test(s)) return 3;
    return -1;
  }
  function hmCellNum(cell) {
    var s = String(cell == null ? '' : cell).trim();
    var m = s.match(/^([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:m2|%|m|㎡|平方米|hm2)?$/i);
    return m ? hmNum(m[1]) : null;
  }
  function hmCellNameNum(cell) {
    var s = String(cell == null ? '' : cell).trim().replace(/^\d+[.、)）]?\s*/, '');
    var m = s.match(/^(.+?)\s*(?:面积[:：]?\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:m2|%|m|㎡|平方米|hm2)?$/i);
    if (!m) return null;
    return { name: m[1].replace(/\s+/g, ''), v: hmNum(m[2]) };
  }
  /* 解析海绵城市设计说明：返回 10 类绿色雨水基础设施 / 透水铺装 / 比例 / 用地面积 */
  function hmParseSponge(raw) {
    var T = hmNormArea(raw), flat1 = T.replace(/\s+/g, '');
    var fac = HM_FAC.map(function (a) { return { n: a.n, r: a.r, parts: [], total: null, fromTable: false }; });
    var pave = HM_PAVE.map(function (a) { return { n: a.n, r: a.r, parts: [], total: null, fromTable: false }; });
    var chunks = T.replace(/[ \t]+/g, '').split(/[。；;\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var comboTotal = null;
    /* 1) 句子里的“雨水花园面积为 652.10m2”逐区求和；带“、/和/及/与 + 面积之和”的是组合合计，不归到单个类型 */
    chunks.forEach(function (ch) {
      var re = /面积(?:之和|合计|总计|总面积)?(?:为|共|约|达|达到|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)m2/g, m;
      while ((m = re.exec(ch))) {
        var num = hmNum(m[1]);
        if (num == null || num <= 0) continue;
        var before = ch.slice(0, m.index);
        if (/(?:占|汇水|服务|集水|去除率|污染物|径流)$/.test(before)) continue;
        var best = -1, bi = -1, bl = 0;
        HM_FAC.forEach(function (a) {
          if (a.r === 9) return;
          var rr = new RegExp(a.re.source, 'g'), mm;
          while ((mm = rr.exec(before))) if (mm.index >= bi) { bi = mm.index; best = a.r; bl = mm[0].length; }
        });
        if (best < 0) continue;
        var typeName = before.slice(bi, bi + bl);
        if (/^[、和及与]/.test(typeName)) continue;
        var prev = bi > 0 ? before.charAt(bi - 1) : '';
        var between = before.slice(bi + bl);
        if (/[、和及与]/.test(prev)) {
          var segPrev = before.slice(0, bi - 1);
          var afterArea = /(?:[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:m2|㎡|平方米|hm2|公顷))\s*$/i.test(segPrev) || /[0-9%]\s*$/.test(segPrev);
          if (!afterArea) {
            if (/总?面积(?:之和|合计|总计|总面积)?/.test(m[0]) && /之和|总面积|合计|总计/.test(m[0])) comboTotal = num;
            continue;
          }
        }       /* “雨水花园及下沉绿地面积为…”是组合合计；前一项已写面积后的“、下沉式绿地面积…”是并列明细 */
        if (/总|合计|总计|之和/.test(m[0]) || /总|合计|总计|之和/.test(between)) fac[best].total = num;
        else fac[best].parts.push(num);
      }
    });
    /* 2) 带正确表头的明细表；过滤掉“污染物去除率 / 汇水面积 / 调蓄容积”这类技术措施表 */
    var lines = T.split('\n');
    var rcLeft = 0, pcLeft = 0;
    var tableTotal = null, tableGreen = null, tableRatio = null, tableHard = null, tablePRatio = null;
    var BADTAB = /污染物|去除率|汇水面积|汇水区|调蓄容积|面源污染|径流污染/;
    lines.forEach(function (ln) {
      var cells = ln.split(/\t+|\s{2,}/).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
      if (!cells.length) return;
      var cp = cells.join('').replace(/\s+/g, '');
      if (/绿色雨水基础设施|绿色雨水设施/.test(cp) || (/设施类型/.test(cp) && /面积/.test(cp))) {
        rcLeft = BADTAB.test(cp) ? 0 : 20;
        pcLeft = 0;
      }
      if (/透水铺装类型|透水铺装面积统计/.test(cp)) {
        pcLeft = BADTAB.test(cp) ? 0 : 20;
        rcLeft = 0;
      }
      for (var i = 0; i < cells.length; i++) {
        var cell = cells[i];
        var cellName = String(cell || '').replace(/\s+/g, '').replace(/^\d+[.、)）]?\s*/, '');
        if (rcLeft > 0) {
          var ct = hmCellNameNum(cell), nm = -1, val = i + 1 < cells.length ? hmCellNum(cells[i + 1]) : null;
          if (ct) { nm = hmMapFacName(ct.name); val = ct.v; }
          else nm = hmMapFacName(cell);
          if (nm >= 0 && (nm !== 9 || rcLeft > 0) && val != null) {
            fac[nm].total = val; fac[nm].fromTable = true;
          } else if (nm < 0 && val != null) {
            if (/比例|占比/.test(cellName)) tableRatio = val;
            else if (/^(?:合计|总计)$/.test(cellName)) tableTotal = val;
            else if (/^场地绿地面积/.test(cellName)) tableGreen = val;
          }
        }
        if (pcLeft > 0) {
          var cpv = hmMapPaveName(cell), pval = i + 1 < cells.length ? hmCellNum(cells[i + 1]) : null;
          if (cpv >= 0 && pval != null && (cpv !== 4 || pcLeft > 0)) {
            pave[cpv].total = pval; pave[cpv].fromTable = true;
          } else if (cpv < 0 && pval != null) {
            if (/比例|占比/.test(cellName)) tablePRatio = pval;
            else if (/硬质铺装(?:地面)?(?:总)?面积|硬质铺装地面/.test(cellName)) tableHard = pval;
          }
        }
      }
      if (rcLeft > 0) rcLeft--;
      if (pcLeft > 0) pcLeft--;
    });
    /* 透水铺装明细：DWG 的表格行经常和上一段正文在同一行，按“类型 + 数字”的独立单元格认，不依赖紧邻表头 */
    lines.forEach(function (ln) {
      if (/元|单价|价格|规格|厚度|cm|mm/i.test(ln)) return;
      var cells = ln.split(/\t+|\s{2,}/).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
      for (var i = 0; i < cells.length; i++) {
        var cell = cells[i], ct = hmCellNameNum(cell), nm = -1, val = null;
        if (ct) { nm = hmMapPaveName(ct.name); val = ct.v; }
        else { nm = hmMapPaveName(cell); val = i + 1 < cells.length ? hmCellNum(cells[i + 1]) : null; }
        if (nm < 0 || val == null) continue;
        if (nm === 4 && pcLeft <= 0) continue;       /* “其他”必须来自表头正确的透水铺装表 */
        if (pave[nm].total == null) { pave[nm].total = val; pave[nm].fromTable = true; }
      }
    });
    /* 3) 句子里明确写出的“透水砖 2214.84㎡”明细 */
    chunks.forEach(function (ch) {
      var re = /(植草砖|透水沥青|透水混凝土|透水地砖|透水砖)(?:面积)?(?:为|共|约|合计|[:：])?\s*([0-9][0-9,]*(?:\.[0-9]+)?)m2/g, m;
      while ((m = re.exec(ch))) {
        var nm = hmMapPaveName(m[1]), v = hmNum(m[2]);
        if (nm >= 0 && v != null && pave[nm].total == null) pave[nm].parts.push(v);
      }
    });
    function valOf(st) {
      if (st.total != null) return st.total;
      if (!st.parts.length) return null;
      return hmRound(st.parts.reduce(function (a, b) { return a + b; }, 0), 2);
    }
    var areas = {}, detailSum = 0, anyFac = false;
    fac.forEach(function (st) { var v = valOf(st); areas[st.r] = v; if (v != null) { detailSum += v; anyFac = true; } });
    detailSum = anyFac ? hmRound(detailSum, 2) : null;
    /* 4) 标量：总面积 / 场地绿地面积 / 调蓄比例 / 透水铺装 / 硬质铺装 / 用地面积 */
    var totS = hmScanOne(flat1, [
      /有调蓄雨水功能的绿地和水体(?:的)?面积之和(?:为|共|约|合计|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)m2/,
      /(?:绿地下沉面积|下沉绿地总面积|调蓄型绿地面积)(?:为|共|约|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)m2/
    ], { skipNeg: true });
    var total = totS ? totS.v : (comboTotal != null ? comboTotal : (tableTotal != null ? tableTotal : detailSum));
    var gS = hmScanOne(flat1, [
      /(?:场地绿地面积|地面绿化总面积|地面绿化面积|场地绿化面积|绿化总面积|绿地总面积)(?:为|共|约|合计|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)(万)?m2/,
      /(?:地面及地下室顶板绿化|地下室顶板绿化|绿化屋顶外的绿化)[^，。；;]{0,30}?面积(?:为|共|约|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)(万)?m2/
    ], { skipNeg: true });
    var green = gS ? gS.v : (tableGreen != null ? tableGreen : null);
    if (gS && gS.m && gS.m[2] === '万') green = hmRound(green * 10000, 2);
    var rS = hmScanOne(flat1, [
      /(?:有调蓄雨水功能的绿地和水体(?:面积之和)?(?:占绿地(?:总)?面积)?(?:的)?比例|下沉绿地比例|绿地下沉比例|调蓄绿地比例|年径流总量控制率与调蓄绿地比例)(?:为|约|达到|达|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)%/
    ], { skipTarget: true });
    var ratio = rS ? rS.v : (tableRatio != null ? tableRatio : null);
    var ratioCalc = (total != null && green != null && green > 0) ? hmRound(total / green * 100, 2) : null;
    if (ratio == null) ratio = ratioCalc;
    if (green == null && total != null && ratio != null && ratio > 0) green = hmRound(total / (ratio / 100), 2);
    /* 透水铺装 */
    var pAreas = {}, pDetailSum = 0, anyP = false;
    pave.forEach(function (st) { var v = valOf(st); pAreas[st.r] = v; if (v != null) { pDetailSum += v; anyP = true; } });
    pDetailSum = anyP ? hmRound(pDetailSum, 2) : null;
    var ptS = hmScanOne(flat1, [
      /(?:透水铺装(?:面积)?之和|透水铺装面积|透水地面面积)(?:为|共|约|合计|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)m2/
    ], { skipNeg: true });
    var pTotal = ptS ? ptS.v : pDetailSum;
    var hS = hmScanOne(flat1, [
      /(?:广场、?人行道铺装面积|硬质铺装地面(?:总)?面积|硬质铺装(?:总)?面积|铺装总面积)(?:为|共|约|合计|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)m2/
    ], { skipNeg: true });
    var hard = hS ? hS.v : (tableHard != null ? tableHard : null);
    if (hard == null) {
      var hS2 = hmScanOne(flat1, [/(?:硬质铺装地面|硬质铺装|铺装地面)(?:面积)?(?:为|共|约|合计|[:：])([0-9][0-9,]*(?:\.[0-9]+)?)m2/], { skipNeg: true });
      if (hS2) hard = hS2.v;
    }
    var prS = hmScanOne(flat1, [
      /(?:硬质铺装地面中透水铺装(?:面积)?(?:的)?比例|透水铺装比例)(?:为|约|达到|达|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)%/
    ], { skipTarget: true });
    var pRatio = prS ? prS.v : (tablePRatio != null ? tablePRatio : null);
    var pRatioCalc = (pTotal != null && hard != null && hard > 0) ? hmRound(pTotal / hard * 100, 2) : null;
    if (pRatio == null) pRatio = pRatioCalc;
    if (hard == null && pTotal != null && pRatio != null && pRatio > 0) hard = hmRound(pTotal / (pRatio / 100), 2);
    /* 用地面积：只用于判断是否 > 10hm²（1hm²=10000m²） */
    var land = null;
    var lS = hmScanOne(flat1, [
      /(?:开发建设用地面积|建设用地面积|规划用地面积|项目总用地面积|总用地面积|项目用地面积|用地面积|项目总用地|总用地)(?:为|共|计|约|是|[:：])?([0-9][0-9,]*(?:\.[0-9]+)?)(万)?(hm2|m2)/
    ], { skipNeg: true });
    if (lS && lS.m) {
      var ln0 = hmNum(lS.m[1]);
      if (ln0 != null) {
        if (lS.m[2] === '万') ln0 *= 10000;
        if (lS.m[3] === 'hm2') ln0 *= 10000;
        land = hmRound(ln0, 2);
      }
    }
    return {
      areas: areas, total: total, detailSum: detailSum, green: green, ratio: ratio, ratioCalc: ratioCalc,
      pAreas: pAreas, pTotal: pTotal, pDetailSum: pDetailSum, hard: hard, pRatio: pRatio, pRatioCalc: pRatioCalc,
      land: land, quotes: { total: totS && totS.s, green: gS && gS.s, ratio: rS && rS.s, pTotal: ptS && ptS.s, hard: hS && hS.s, pRatio: prS && prS.s, land: lS && lS.s }
    };
  }
  function hmScore825(r1, r4) {
    var o = { s1: null, s4: null };
    var a = parseFloat(r1);
    if (isFinite(a) && a >= 0) o.s1 = (a >= 60 ? 5 : (a >= 40 ? 3 : 0));
    var b = parseFloat(r4);
    if (isFinite(b) && b >= 0) o.s4 = (b >= 50 ? 3 : 0);
    return o;
  }
  function hmWriteTable(set, bi, prefix, rowVals, names, done, recEvi, src) {
    var hit = 0;
    Object.keys(rowVals).forEach(function (r) {
      var v = rowVals[r];
      if (v == null) return;
      var k = 't' + bi + '_' + r + '_2_1';
      set[k] = hmFmt(v);
      done.push((names[r] || ('第' + r + '行')) + ' ' + hmFmt(v) + '㎡');
      hit++;
      if (typeof recEvi === 'function') recEvi(k, { s: src ? 'doc' : 'calc', by: src || '海绵城市设计文件识别' });
    });
    return hit;
  }
  function rules814(text, set, keep) {
    var r = hmParseSponge(text), done = [], miss = [], hit = 0;
    function put(k, label, v, q) {
      if (v == null || v === '') return;
      set[k] = hmFmt(v);
      done.push(label + ' ' + hmFmt(v));
      hit++;
      if (typeof recEvi === 'function') recEvi(k, { s: 'doc', q: q || '', by: '海绵城市条文识别：' + label });
    }
    if (r.land != null) {
      var big = r.land > 100000;
      if (big) { set.o1_0 = '√'; set.o1_1 = null; } else { set.o1_1 = '√'; set.o1_0 = null; }
      done.push('场地用地面积 ' + hmFmt(r.land) + '㎡' + (big ? '＞10hm²，勾是' : '≤10hm²，勾否'));
      hit++;
      if (typeof recEvi === 'function') recEvi(big ? 'o1_0' : 'o1_1', { s: 'doc', by: '用地面积 ' + hmFmt(r.land) + '㎡ ' + (big ? '＞' : '≤') + ' 10hm²' });
    }
    hit += hmWriteTable(set, 9, 't9', r.areas, HM_FAC.reduce(function (o, x) { o[x.r] = x.n; return o; }, {}), done, recEvi, '绿色雨水基础设施统计表');
    if (r.total != null) put('m5_0', '有调蓄雨水功能的绿地和水体面积之和', r.total, r.quotes && r.quotes.total);
    if (r.green != null) put('m6_0', '场地绿地面积', r.green, r.quotes && r.quotes.green);
    if (r.ratio != null) put('m7_0', '有调蓄雨水功能的绿地和水体面积之和占绿地面积比例', r.ratio, r.quotes && r.quotes.ratio);
    if (r.total != null) { set.t9_10_2_1 = hmFmt(r.total); done.push('绿色雨水基础设施表合计 ' + hmFmt(r.total) + '㎡'); hit++; recEvi('t9_10_2_1', { s: 'calc', by: '各设施面积求和' }); }
    if (r.green != null) { set.t9_11_2_1 = hmFmt(r.green); done.push('绿色雨水基础设施表场地绿地面积 ' + hmFmt(r.green) + '㎡'); hit++; recEvi('t9_11_2_1', { s: 'doc', by: '场地绿地面积' }); }
    if (r.ratio != null) { set.t9_12_2_1 = hmFmt(r.ratio); done.push('绿色雨水基础设施表占比 ' + hmFmt(r.ratio) + '%'); hit++; recEvi('t9_12_2_1', { s: 'doc', by: '调蓄面积之和 ÷ 场地绿地面积' }); }
    if (!done.length) miss.push('未找到明确的雨水设施面积、场地绿地面积或占比');
    return { done: done, miss: miss, hit: hit, r: r };
  }
  function rules825(text, set, keep) {
    var r = hmParseSponge(text), done = [], miss = [], hit = 0;
    function put(k, label, v, q) {
      if (v == null || v === '') return;
      set[k] = hmFmt(v);
      done.push(label + ' ' + hmFmt(v));
      hit++;
      if (typeof recEvi === 'function') recEvi(k, { s: 'doc', q: q || '', by: '海绵城市条文识别：' + label });
    }
    hit += hmWriteTable(set, 5, 't5', r.areas, HM_FAC.reduce(function (o, x) { o[x.r] = x.n; return o; }, {}), done, recEvi, '绿色雨水基础设施统计表');
    hit += hmWriteTable(set, 14, 't14', r.pAreas, HM_PAVE.reduce(function (o, x) { o[x.r] = x.n; return o; }, {}), done, recEvi, '透水铺装统计表');
    if (r.total != null) put('m1_0', '有调蓄雨水功能的绿地和水体面积之和', r.total, r.quotes && r.quotes.total);
    if (r.green != null) put('m2_0', '场地绿地面积', r.green, r.quotes && r.quotes.green);
    if (r.ratio != null) put('m3_0', '有调蓄雨水功能的绿地和水体面积之和占绿地面积比例', r.ratio, r.quotes && r.quotes.ratio);
    if (r.pTotal != null) put('m10_0', '透水铺装面积之和', r.pTotal, r.quotes && r.quotes.pTotal);
    if (r.hard != null) put('m11_0', '硬质铺装地面面积', r.hard, r.quotes && r.quotes.hard);
    if (r.pRatio != null) put('m12_0', '硬质铺装地面中透水铺装面积的比例', r.pRatio, r.quotes && r.quotes.pRatio);
    if (r.total != null) { set.t5_10_2_1 = hmFmt(r.total); done.push('绿色雨水基础设施表合计 ' + hmFmt(r.total) + '㎡'); hit++; recEvi('t5_10_2_1', { s: 'calc', by: '各设施面积求和' }); }
    if (r.green != null) { set.t5_11_2_1 = hmFmt(r.green); done.push('绿色雨水基础设施表场地绿地面积 ' + hmFmt(r.green) + '㎡'); hit++; recEvi('t5_11_2_1', { s: 'doc', by: '场地绿地面积' }); }
    if (r.ratio != null) { set.t5_12_2_1 = hmFmt(r.ratio); done.push('绿色雨水基础设施表占比 ' + hmFmt(r.ratio) + '%'); hit++; recEvi('t5_12_2_1', { s: 'doc', by: '调蓄面积之和 ÷ 场地绿地面积' }); }
    if (r.hard != null) { set.t14_7_2_1 = hmFmt(r.hard); done.push('透水铺装表硬质铺装总面积 ' + hmFmt(r.hard) + '㎡'); hit++; recEvi('t14_7_2_1', { s: 'doc', by: '硬质铺装地面面积' }); }
    if (r.pRatio != null) { set.t14_8_2_1 = hmFmt(r.pRatio); done.push('透水铺装表比例 ' + hmFmt(r.pRatio) + '%'); hit++; recEvi('t14_8_2_1', { s: 'doc', by: '透水铺装面积之和 ÷ 硬质铺装地面面积' }); }
    var sc = hmScore825(r.ratio, r.pRatio);
    if (!done.length) miss.push('未找到明确的雨水设施面积、透水铺装面积或比例');
    miss.push('屋面 80% / 道路 80% 两款无分开的明确数据，需人工判断，不自动给分');
    return { done: done, miss: miss, hit: hit, scores: sc, r: r, warn: '' };
  }
    scope.HM_FAC = HM_FAC;
    scope.HM_PAVE = HM_PAVE;
    scope.hmNum = hmNum;
    scope.hmRound = hmRound;
    scope.hmFmt = hmFmt;
    scope.hmNormArea = hmNormArea;
    scope.hmTargetCtx = hmTargetCtx;
    scope.hmScanOne = hmScanOne;
    scope.hmMapFacName = hmMapFacName;
    scope.hmMapPaveName = hmMapPaveName;
    scope.hmCellNum = hmCellNum;
    scope.hmCellNameNum = hmCellNameNum;
    scope.hmParseSponge = hmParseSponge;
    scope.hmScore825 = hmScore825;
    scope.hmWriteTable = hmWriteTable;
    scope.rules814 = rules814;
    scope.rules825 = rules825;
  };
})();
