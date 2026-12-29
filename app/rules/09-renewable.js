/* GB/T 50378 本地识别规则模块：9.2.1 可再生能源利用。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["09-renewable"] = function (scope) {
    var recEvi = scope.recEvi;
    var normDocText = scope.normDocText;
    var t726Num = scope.t726Num;
    var t726Fmt = scope.t726Fmt;
    var t726Cells = scope.t726Cells;
    var hv728ZoneOf = scope.hv728ZoneOf;
  function score921(rate) {
    var v = parseFloat(rate);
    if (!isFinite(v) || v < 20) return 0;
    if (v >= 60) return 30;
    if (v >= 50) return 25;
    if (v >= 40) return 20;
    if (v >= 30) return 15;
    return 10;
  }
  function city921Of(t) {
    var T = String(t || '');
    var zones = [
      ['深圳', '广州', '珠海', '中山', '东莞', '佛山', '惠州', '汕头', '湛江', '南宁', '柳州', '海口', '三亚', '福州', '厦门', '泉州', '漳州', '香港', '澳门'],
      ['上海', '南京', '苏州', '无锡', '常州', '杭州', '宁波', '温州', '绍兴', '合肥', '武汉', '宜昌', '长沙', '株洲', '南昌', '九江', '成都', '绵阳', '重庆', '贵阳', '桂林'],
      ['北京', '天津', '石家庄', '保定', '唐山', '太原', '济南', '青岛', '烟台', '郑州', '洛阳', '西安', '兰州', '银川', '大连'],
      ['哈尔滨', '齐齐哈尔', '大庆', '长春', '吉林', '沈阳', '抚顺', '呼和浩特', '包头'],
      ['昆明', '大理', '丽江']
    ];
    var CTX = /(?:气象地点|气象参数|气象台站|参考气象|参考城市|工程地点|项目所在地|建设地点|项目地址|项目位置|位于|地处|所在城市|城市)/;
    for (var zi = 0; zi < zones.length; zi++) {
      for (var ci = 0; ci < zones[zi].length; ci++) {
        var city = zones[zi][ci], idx = -1;
        while ((idx = T.indexOf(city, idx + 1)) >= 0) {
          if (CTX.test(T.slice(Math.max(0, idx - 28), idx))) return city;
        }
      }
    }
    var m = /(?:工程地点|项目所在地|建设地点|项目地址|项目位置|所在城市|城市)[：:\s]*([\u4e00-\u9fa5]{2,8}?)(?=[市\s，,。；;\n（(]|$)/.exec(T);
    if (m) {
      var c = String(m[1] || '').replace(/市$/, '');
      if (c.length >= 2 && c.length <= 4 && !/建筑|项目|工程|地点|城市|位于|概况/.test(c)) return c;
    }
    return '';
  }
  function area921(T) {
    var t = String(T || '');
    function nn(s) {
      var v = parseFloat(String(s || '').replace(/\s+/g, '').replace(/,/g, ''));
      return isFinite(v) && v > 0 ? v : null;
    }
    var m = /(?:本次)?参评(?:总)?建筑面积\s*(?:为|是|[:：])?\s*([0-9][0-9\s,]*(?:\.[0-9]+)?)\s*(万)?\s*(?:㎡|m2|m²|平方米)/i.exec(t);
    if (m) { var v0 = nn(m[1]); if (v0) return m[2] ? v0 * 10000 : v0; }
    var re = /参评/g, mm;
    while ((mm = re.exec(t))) {
      var seg = t.slice(mm.index, mm.index + 280);
      var re2 = /([^\s，,。；;：:\n]{0,20})建筑面积\s*(?:为|是|[:：])?\s*([0-9][0-9\s,]*(?:\.[0-9]+)?)\s*(万)?\s*(?:㎡|m2|m²|平方米)/gi, m2;
      while ((m2 = re2.exec(seg))) {
        var pre = m2[1] || '';
        if (/(总|地下|地上|用地|基底|计容|容积率)/.test(pre)) continue;
        var v2 = nn(m2[2]);
        if (v2) return m2[3] ? v2 * 10000 : v2;
      }
    }
    return null;
  }
  function parse921(txt) {
    var T = normDocText(String(txt || '').replace(/^\ufeff/, ''));
    var out = { rows: {}, rate: null, rateQuote: '', area: area921(T), perArea: false, city: city921Of(T), climate: '', std: '' };
    var clim = hv728ZoneOf(T);
    if (clim && clim.z) out.climate = clim.z;
    var mstd = /GB(?:\/T)?\s*55015(?:\s*[-—–]\s*\d{4})?/i.exec(T);
    if (mstd) out.std = mstd[0].replace(/\s*[-—–]\s*/g, '-').replace(/\s+/g, ' ').toUpperCase();
    /* 只处理能耗表/节能率计算书，避免把普通说明里的“供暖”行当数据 */
    if (!/(供暖空调|采暖空调|供冷合计|供暖合计|风机合计|用能类别|能耗降低幅度|绿色建筑空调照明系统节能率|节能率计算报告|能耗计算书|kwh\s*[\/／\s])/i.test(T)) return out;

    var lines = T.split(/\n+/);
    var order = 1;          /* 1：参照/约束在前，实际在后（9.2.1 模板、7.2.8 表）；-1：设计建筑在前（BESI 明细） */
    var unitMode = '';      /* area：kWh/(㎡·a)；total：kWh */
    var ACTMARK = /(实际|设计建筑|设计值|本建筑|参评|方案建筑)/;
    var REFMARK = /(参照建筑|参照|约束|标准|限值|基准|规范)/;
    var AREA_UNIT = /(?:kwh\s*[\/／]\s*[（(]?\s*(?:㎡|m2|m²|平方米)|(?:㎡|m2|m²|平方米)\s*[\/／]\s*kwh|kwh\s*[\/／]\s*m\s*[²2˙·]?\s*a?)/i;

    function numTokens(raw) {
      var cl = t726Cells(raw).map(function (x) { return String(x == null ? '' : x).trim(); });
      if (cl.length > 1 && /^\d{1,2}$/.test(cl[0]) && !/^\d/.test(cl[1])) cl.shift();
      var arr = [];
      cl.forEach(function (c) {
        var s0 = c.replace(/\s+/g, '');
        if (!s0) return;
        var pct = /[%％]$/.test(s0);
        var s1 = s0.replace(/^[（(]|[）)]$/g, '').replace(/[%％]/g, '');
        if (!/^[−\-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(s1) && !/^[−\-]?\d+(?:\.\d+)?$/.test(s1)) return;
        var v = t726Num(s1.replace(/−/g, '-'));
        if (v != null) arr.push({ v: v, pct: pct });
      });
      if (arr.length) return arr;
      var s2 = raw.replace(/kWh\s*\/?\s*[（(]?\s*m\s*[²2˙·]?\s*[aA]?\s*[）)]?/gi, ' ')
        .replace(/kW\s*·?\s*h/gi, ' ')
        .replace(/[%％]/g, ' % ')
        .replace(/^\s*\d{1,3}\s*[.、)）]\s*(?=[\u4e00-\u9fa5])/, '')
        .replace(/^\s*\d{1,3}\s+(?=[\u4e00-\u9fa5])/, '');
      var re = /([−\-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*(%?)/g, mm;
      while ((mm = re.exec(s2))) {
        var vv = t726Num(mm[1].replace(/−/g, '-'));
        if (vv != null) arr.push({ v: vv, pct: !!mm[2] });
      }
      return arr;
    }

    lines.forEach(function (line0) {
      var raw0 = String(line0 || '').replace(/[ \t]+$/, '');
      if (!raw0.trim()) return;
      var raw = raw0.replace(/^\s*(?:第\s*)?\d+\s*(?:栋|号楼|幢|#)\s*/i, '')
        .replace(/^\s*\d{1,2}(?:[.、)）]|\s+)(?=[\u4e00-\u9fa5])/, '');
      var slim0 = raw.replace(/[\s\u00a0]+/g, '');
      if (!slim0 || slim0.length > 160) return;
      if (AREA_UNIT.test(raw)) unitMode = 'area';
      else if (/kwh/i.test(raw) && slim0.length <= 40 && !/[。；;]/.test(raw)) unitMode = 'total';

      /* 表头：判断参照 / 实际两列的先后顺序 */
      if (ACTMARK.test(slim0) && REFMARK.test(slim0) && slim0.length <= 42 &&
        !/[＝=×]|计算|条文|降低|得分|评价/.test(slim0)) {
        var ia = slim0.search(ACTMARK), ir = slim0.search(REFMARK);
        if (ia >= 0 && ir >= 0) order = ia < ir ? -1 : 1;
        return;
      }

      var cells = t726Cells(raw).map(function (x) { return String(x == null ? '' : x).trim(); });
      if (cells.length > 1 && /^\d{1,2}$/.test(cells[0]) && !/^\d/.test(cells[1])) cells.shift();
      var lab = String(cells.length > 1 ? cells[0] : raw).replace(/[\s\u00a0]+/g, '');
      if (!lab) return;
      var kind = -1;
      if (/^(?:能耗降低幅度|降低幅度|能耗降幅|降幅|节能率|降低率)/.test(lab)) kind = 4;
      else if (/^(?:供暖空调系统能耗|供暖空调能耗|采暖空调电耗|采暖空调能耗|暖通空调系统能耗|暖通空调能耗|空调系统能耗|总能耗)/.test(lab)) kind = 3;
      else if (/^(?:供冷合计|供冷电耗|供冷)(?=$|kwh|[−\-\d（(：:])/i.test(lab)) kind = 1;
      else if (/^(?:供暖合计|供暖电耗|供暖|采暖合计|采暖)(?=$|kwh|[−\-\d（(：:])/i.test(lab)) kind = 0;
      else if (/^(?:风机合计|风机)(?=$|kwh|[−\-\d（(：:])/i.test(lab)) kind = 2;
      if (kind < 0) return;

      var toks = numTokens(raw);
      if (!toks.length) return;
      if (kind === 4) {
        var rt = null;
        for (var ti = toks.length - 1; ti >= 0; ti--) { if (toks[ti].pct) { rt = toks[ti].v; break; } }
        if (rt == null) rt = toks[toks.length - 1].v;
        if (rt != null && isFinite(rt) && rt >= -1000 && rt <= 100) { out.rate = rt; out.rateQuote = raw0.trim(); }
        return;
      }
      var pctVal = null;
      if (toks.length >= 3 && toks[toks.length - 1].pct) {
        pctVal = toks[toks.length - 1].v;
        toks = toks.slice(0, -1);
      }
      var vals = toks.filter(function (x) { return !x.pct; });
      if (vals.length < 2) return;
      var a = vals[0].v, b = vals[1].v;
      if (!isFinite(a) || !isFinite(b) || a < 0 || b < 0) return;
      if (!out.rows[kind]) {
        out.rows[kind] = {
          ref: order === 1 ? a : b,
          act: order === 1 ? b : a,
          perArea: unitMode === 'area',
          quote: raw0.trim()
        };
        if (unitMode === 'area') out.perArea = true;
      }
      if (kind === 3 && pctVal != null && isFinite(pctVal) && pctVal >= -1000 && pctVal <= 100) {
        out.rate = pctVal; out.rateQuote = raw0.trim();
      }
    });
    if (out.rate == null && out.rows[3] && out.rows[3].ref > 0 && isFinite(out.rows[3].act)) {
      out.rate = Math.round((1 - out.rows[3].act / out.rows[3].ref) * 10000) / 100;
      out.rateWhy = '按总能耗 参照 ' + t726Fmt(out.rows[3].ref, 2) + ' / 实际 ' + t726Fmt(out.rows[3].act, 2) + ' 算得';
    }
    return out;
  }
  function rules921(txt, set) {
    var info = parse921(txt);
    var done = [], miss = [], skipped = [], wrote = 0;
    var area = info.area, areaMissing = false, perAreaUsed = false;
    function put(k, v, evi) {
      set[k] = v; recEvi(k, evi || {}); wrote++;
    }
    if (info.city) {
      put('m0_0', info.city, { s: 'doc', by: '从文件工程地点识别建筑所处城市' });
      done.push('建筑所处城市：' + info.city);
    }
    if (info.climate) {
      put('m0_1', info.climate, { s: 'doc', by: '从文件工程地点 / 气候分区识别' });
      done.push('建筑热工气候分区：' + info.climate);
    }
    if (info.std) {
      put('m0_2', info.std, { s: 'doc', by: '从文件引用的建筑节能标准识别' });
      done.push('执行的建筑节能标准：' + info.std);
    }
    var pairs = {};
    [0, 1, 2, 3].forEach(function (r) {
      if (info.rows[r]) pairs[r] = { ref: info.rows[r].ref, act: info.rows[r].act, perArea: !!info.rows[r].perArea, quote: info.rows[r].quote || '' };
    });
    if (!pairs[3] && pairs[0] && pairs[1] && pairs[2] &&
      !!pairs[0].perArea === !!pairs[1].perArea && !!pairs[1].perArea === !!pairs[2].perArea) {
      pairs[3] = {
        ref: pairs[0].ref + pairs[1].ref + pairs[2].ref,
        act: pairs[0].act + pairs[1].act + pairs[2].act,
        perArea: pairs[0].perArea,
        quote: '供暖 + 供冷 + 风机分项合计',
        sum: true
      };
      done.push('总能耗按供暖 + 供冷 + 风机合计');
    }
    var names = ['供暖', '供冷', '风机', '总能耗'];
    [0, 1, 2, 3].forEach(function (r) {
      var p = pairs[r];
      if (!p) return;
      var eviRef, eviAct;
      if (p.perArea) {
        if (area == null) {
          areaMissing = true;
          skipped.push(names[r] + '（未找到本次参评建筑面积，未折算 kWh）');
          return;
        }
        var rv = Math.round(p.ref * area * 100) / 100;
        var av = Math.round(p.act * area * 100) / 100;
        eviRef = { s: 'calc', q: p.quote, by: '按本次参评建筑面积 ' + t726Fmt(area, 2) + '㎡ 折算年总能耗（原值 ' + t726Fmt(p.ref, 2) + ' kWh/(㎡·a)）' };
        eviAct = { s: 'calc', q: p.quote, by: '按本次参评建筑面积 ' + t726Fmt(area, 2) + '㎡ 折算年总能耗（原值 ' + t726Fmt(p.act, 2) + ' kWh/(㎡·a)）' };
        put('t2_' + r + '_2_1', t726Fmt(rv, 2), eviRef);
        put('t2_' + r + '_3_1', t726Fmt(av, 2), eviAct);
        perAreaUsed = true;
        done.push(names[r] + '（按参评面积折算年 kWh）');
      } else {
        eviRef = { s: 'doc', q: p.quote, by: p.sum ? '供暖 + 供冷 + 风机合计' : '按原文表格行识别（参照建筑）' };
        eviAct = { s: 'doc', q: p.quote, by: p.sum ? '供暖 + 供冷 + 风机合计' : '按原文表格行识别（实际建筑）' };
        put('t2_' + r + '_2_1', t726Fmt(p.ref, 2), eviRef);
        put('t2_' + r + '_3_1', t726Fmt(p.act, 2), eviAct);
        done.push(names[r]);
      }
    });
    var rate = info.rate;
    if (rate == null && pairs[3] && pairs[3].ref > 0 && isFinite(pairs[3].act)) {
      rate = Math.round((1 - pairs[3].act / pairs[3].ref) * 10000) / 100;
    }
    if (areaMissing) miss.push('本次参评建筑面积（未明确，分项与总能耗未折算为 kWh）');
    if (rate != null && isFinite(rate)) {
      put('t2_4_2_1', '/', { s: 'fill', by: '降低幅度行的参照列为空，按惯例填 /' });
      put('t2_4_3_1', t726Fmt(rate, 2), info.rateQuote
        ? { s: 'doc', q: info.rateQuote, by: '文件写明能耗降低幅度' }
        : { s: 'calc', by: (info.rateWhy || '按总能耗（参照−实际）/参照×100 计算') });
      done.push('能耗降低幅度 ' + t726Fmt(rate, 2) + '%（' + score921(rate) + ' 分）');
    } else {
      miss.push('能耗降低幅度');
    }
    return {
      done: done, miss: miss, skipped: skipped, side: '', hit: done.length, rate: rate,
      area: area, perArea: !!(info.perArea || perAreaUsed || areaMissing)
    };
  }
    scope.score921 = score921;
    scope.city921Of = city921Of;
    scope.area921 = area921;
    scope.parse921 = parse921;
    scope.rules921 = rules921;
  };
})();
