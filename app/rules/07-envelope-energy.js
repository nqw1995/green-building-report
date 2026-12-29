/* GB/T 50378 本地识别规则模块：7.2.4 围护结构热工 / 7.1.1 围护结构性能提升。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["07-envelope-energy"] = function (scope) {
    var cs = scope.cs;
    var recEvi = scope.recEvi;
    var normDocText = scope.normDocText;
    var docLines = scope.docLines;
  var T724 = [
    { r: 1, name: '体形系数', re: /体形系数/, unit: '' },
    { r: 2, name: '窗墙比 东向', re: /东向?[^。\n]{0,6}窗墙比|窗墙比[^。\n]{0,6}东向?/, dir: '东' },
    { r: 3, name: '窗墙比 南向', re: /南向?[^。\n]{0,6}窗墙比|窗墙比[^。\n]{0,6}南向?/, dir: '南' },
    { r: 4, name: '窗墙比 西向', re: /西向?[^。\n]{0,6}窗墙比|窗墙比[^。\n]{0,6}西向?/, dir: '西' },
    { r: 5, name: '窗墙比 北向', re: /北向?[^。\n]{0,6}窗墙比|窗墙比[^。\n]{0,6}北向?/, dir: '北' },
    { r: 6, name: '屋顶透明部分面积比例', re: /(?:屋顶)?透明部分面积比例/ },
    { r: 7, name: '屋面传热系数K', re: /屋面[^。\n]{0,12}(?:传热系数|K\s*值)/ },
    { r: 8, name: '外墙传热系数K', re: /外墙[^。\n]{0,12}(?:传热系数|K\s*值)/ },
    { r: 9, name: '架空楼板传热系数K', re: /(?:架空|外挑)[^。\n]{0,10}楼板[^。\n]{0,10}(?:传热系数|K\s*值)/ },
    { r: 10, name: '外窗传热系数 东向', re: /外窗[^。\n]{0,14}东向?[^。\n]{0,10}(?:传热系数|K\s*值)|东向?[^。\n]{0,8}外窗[^。\n]{0,10}(?:传热系数|K\s*值)/ },
    { r: 11, name: '外窗传热系数 南向', re: /外窗[^。\n]{0,14}南向?[^。\n]{0,10}(?:传热系数|K\s*值)|南向?[^。\n]{0,8}外窗[^。\n]{0,10}(?:传热系数|K\s*值)/ },
    { r: 12, name: '外窗传热系数 西向', re: /外窗[^。\n]{0,14}西向?[^。\n]{0,10}(?:传热系数|K\s*值)|西向?[^。\n]{0,8}外窗[^。\n]{0,10}(?:传热系数|K\s*值)/ },
    { r: 13, name: '外窗传热系数 北向', re: /外窗[^。\n]{0,14}北向?[^。\n]{0,10}(?:传热系数|K\s*值)|北向?[^。\n]{0,8}外窗[^。\n]{0,10}(?:传热系数|K\s*值)/ },
    { r: 14, name: '外窗遮阳系数SC 东向', re: /外窗[^。\n]{0,14}东向?[^。\n]{0,10}(?:遮阳系数|SHGC|SC)/i },
    { r: 15, name: '外窗遮阳系数SC 南向', re: /外窗[^。\n]{0,14}南向?[^。\n]{0,10}(?:遮阳系数|SHGC|SC)/i },
    { r: 16, name: '外窗遮阳系数SC 西向', re: /外窗[^。\n]{0,14}西向?[^。\n]{0,10}(?:遮阳系数|SHGC|SC)/i },
    { r: 17, name: '外窗遮阳系数SC 北向', re: /外窗[^。\n]{0,14}北向?[^。\n]{0,10}(?:遮阳系数|SHGC|SC)/i },
    { r: 18, name: '屋顶透明部分传热系数K', re: /屋顶透明[^。\n]{0,30}(?:传热系数|K\s*值)/i },
    { r: 19, name: '屋顶透明部分遮阳系数SC', re: /屋顶透明[^。\n]{0,30}(?:遮阳系数|SHGC|SC)/i },
    { r: 20, name: '地面热阻R', re: /地面[^。\n]{0,8}热阻/ },
    { r: 21, name: '地下室外墙热阻R', re: /地下室外墙[^。\n]{0,10}热阻/ }
  ];

  /* 7.2.4 第 1 款只算“热工性能”提高比例：
     体形系数、窗墙比、屋顶透明部分面积比例是几何控制指标，北向 SHGC/SC 按条文说明
     不要求进一步提高，都不参与最低值；地面/地下室外墙热阻是越大越好，公式要反过来。 */
  var T724_RATE_SKIP = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 17: 1 };
  function t724RatePct(t, a, b) {
    if (!t || T724_RATE_SKIP[t.r]) return null;
    var av = parseFloat(a), bv = parseFloat(b);
    if (!isFinite(av) || !isFinite(bv) || !bv) return null;
    var p = (t.r >= 20 ? (av - bv) : (bv - av)) / bv * 100;
    if (!isFinite(p)) return null;
    return Math.round(p * 10) / 10;
  }
  /* 在一行里：关键字之后第一个数字 */
  function numAfter(line, re) {
    var m = line.match(re);
    if (!m) return null;
    var rest = line.slice(m.index + m[0].length);
    var n = rest.match(/(-?\d+(?:\.\d+)?)/);
    if (!n) return null;
    var v = parseFloat(n[1]);
    if (!isFinite(v) || v < 0 || v > 999) return null;
    return v;
  }

  /* ============ BESI2025「围护结构节能率计算书」专用解析 ============ */
  /* 10.1 表：设计建筑 / 参照建筑两列；29 号文件外窗行给 3 个数（窗墙比 K SHGC），
     30 号文件每行还带「立面 N」和参照那 3 个数。同一朝向有多个立面时取 K 最大的（最不利）。 */
  /* 识别后，参评建筑列里没读到的格子补 "/"（表示本工程无此项）；
     用户已经手工填过的不动 */
  function slashFill(set, prefix, col, rows, cid) {
    var st = cs(cid);
    if (!st) return 0;
    st.ev = st.ev || {};
    var n = 0;
    rows.forEach(function (r) {
      var k = prefix + '_' + r + '_' + col + '_1';
      if (set[k] != null && set[k] !== '') return;
      var cur = st.ev[k];
      if (cur != null && String(cur).trim() !== '') return;
      set[k] = '/'; n++;
      recEvi(k, { s: 'fill', by: '本列未识别到该项，按表格规则自动补「/」，请人工核对' }, cid);
    });
    return n;
  }

  /* ============ 节能设计Becs《建筑节能设计报告书》解析 ============ */
  /* 这类报告前半是规定性指标逐项检查，末尾有一张「综合权衡」表：
     体形系数 / 屋顶K / 外墙K 是「设计建筑 | 参照建筑」两列，
     外窗按朝向给「最不利窗墙比 / 传热系数 / 太阳得热系数」+ 三档限值。
     注意：normDocText 会把「换行+制表符」并成一行，所以这里按 token 顺序读，不依赖行结构。 */
  function becsParse(txt) {
    var T = String(txt || '');
    if (!/建筑节能设计报告书/.test(T)) return null;
    if (/围护结构热工性能对比/.test(T)) return null;      /* BESI 那版交给 besiParse */
    var m0 = T.match(/综合权衡[\s\S]{0,20}?计算条件/);
    if (!m0) return null;

    var toks = [];
    T.slice(m0.index).split(/\n/).forEach(function (l) {
      l.split(/\t+/).forEach(function (c) {
        c = c.replace(/[\u00a0\u3000]/g, ' ').trim();
        if (c) toks.push(c);
      });
    });
    function isNum(x) { return /^-?\d+(?:\.\d+)?$/.test(String(x || '')); }
    function findIdx(re, from) {
      for (var k = from || 0; k < toks.length; k++) if (re.test(toks[k])) return k;
      return -1;
    }
    function pairAt(idx) {
      var a = null, b = null;
      for (var k = idx + 1; k < Math.min(toks.length, idx + 6); k++) {
        if (!isNum(toks[k])) continue;
        if (a == null) a = parseFloat(toks[k]);
        else if (b == null) { b = parseFloat(toks[k]); break; }
      }
      return a == null ? null : { a: a, b: b };
    }

    var out = { p: {}, win: {}, rate: null, n: 0 };
    var i1 = findIdx(/^体形系数/); if (i1 >= 0) { var q1 = pairAt(i1); if (q1) { out.p[1] = q1; out.n++; } }
    var i7 = findIdx(/^屋顶传热系数/); if (i7 >= 0) { var q7 = pairAt(i7); if (q7) { out.p[7] = q7; out.n++; } }
    var i8 = findIdx(/^外墙（包括非透明幕墙）传热系数|^外墙.*传热系数K/); if (i8 >= 0) { var q8 = pairAt(i8); if (q8) { out.p[8] = q8; out.n++; } }

    /* 外窗：token「南向」后面依次是 窗墙比 / K / SHGC，再往后是三档限值 */
    ['南', '北', '东', '西'].forEach(function (d) {
      var k0 = -1;
      for (var k = 0; k < toks.length; k++) {
        if (toks[k].replace(/\s/g, '') === d + '向') { k0 = k; break; }
      }
      if (k0 < 0) return;
      var v = [];
      for (var j = k0 + 1; j < Math.min(toks.length, k0 + 6) && v.length < 3; j++) {
        if (isNum(toks[j])) v.push(parseFloat(toks[j]));
      }
      if (v.length < 3) return;
      var tiers = [];
      for (var t = k0 + 4; t < Math.min(toks.length, k0 + 24) && tiers.length < 3; t++) {
        var tg = toks[t].replace(/\s/g, '');
        var tierK = parseFloat(toks[t + 1]), tierS = parseFloat(toks[t + 2]);
        if (!isFinite(tierK) || !isFinite(tierS)) continue;
        if (/^(≤|<=|＜)0\.25$/.test(tg)) tiers.push({ max: 0.25, k: tierK, sc: tierS });
        else if (/^0\.25<窗墙比≤0\.35$/.test(tg)) tiers.push({ max: 0.35, k: tierK, sc: tierS });
        else if (/^[＞>]0\.35$/.test(tg)) tiers.push({ max: 9, k: tierK, sc: tierS });
      }
      var tier = null;
      for (var q = 0; q < tiers.length; q++) { if (v[0] <= tiers[q].max) { tier = tiers[q]; break; } }
      out.win[d] = { w: v[0], k: v[1], sc: v[2], k2: tier ? tier.k : null, sc2: tier ? tier.sc : null };
      out.n++;
    });

    /* 节能率 =（参照耗冷量 - 设计耗冷量）/ 参照耗冷量 */
    var ic = findIdx(/^耗冷量/);
    if (ic >= 0) {
      var pr = pairAt(ic);
      if (pr && pr.b) {
        out.rate = Math.round((pr.b - pr.a) / pr.b * 1000) / 10;
        out.cool = pr;
      }
    }
    return out.n ? out : null;
  }

  function besiParse(txt) {
    var T = String(txt || '');
    var i = T.lastIndexOf('围护结构热工性能对比');
    if (i < 0) return null;
    var seg = T.slice(i);
    var out = { p: {}, win: {}, rate: null, n: 0 };
    var mr = seg.match(/供暖供冷综合能耗[^%\n]{0,40}?(\d+(?:\.\d+)?)\s*%/);
    if (mr) out.rate = parseFloat(mr[1]);
    var lines = seg.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);

    function r2(v) { return Math.round(v * 100) / 100; }
    function nums(l) {
      return (l.match(/\d+(?:\.\d+)?/g) || []).map(function (x) { return r2(parseFloat(x)); })
        .filter(function (v) { return isFinite(v); });
    }
    function pairRow(re, r) {
      for (var k = 0; k < lines.length && k < 40; k++) {
        if (!re.test(lines[k])) continue;
        var ns = nums(lines[k]);
        if (ns.length >= 2) { out.p[r] = { a: ns[0], b: ns[1] }; out.n++; }
        else if (ns.length === 1) { out.p[r] = { a: ns[0], b: null }; out.n++; }
        return;
      }
    }
    pairRow(/^体形系数/, 1);
    pairRow(/^屋顶传热系数/, 7);
    pairRow(/^外墙传热系数/, 8);

    var DIRR = { '东': 2, '南': 3, '西': 4, '北': 5 };
    var DIRK = { '东': 10, '南': 11, '西': 12, '北': 13 };
    var DIRS = { '东': 14, '南': 15, '西': 16, '北': 17 };
    var cur = '';
    lines.forEach(function (l) {
      var m = l.match(/^(南|北|东|西)向/);
      if (m) cur = m[1];
      else if (!/^立面/.test(l)) return;
      if (!cur) return;
      var body = l.replace(/^(南|北|东|西)向/, '').replace(/^立面\s*\d+/, '');
      var ns = nums(body);
      if (ns.length < 3) return;
      var row = { w: ns[0], k: ns[1], sc: ns[2] };
      if (ns.length >= 6) { row.w2 = ns[3]; row.k2 = ns[4]; row.sc2 = ns[5]; }
      var g = out.win[cur];
      if (!g || row.k > g.k) out.win[cur] = row;      /* 取最不利（K 最大） */
    });
    if (Object.keys(out.win).length) out.n++;
    return out.n ? out : null;
  }

  /* 7.2.4 夏热冬暖专规：
     K 只判“是否满足 GB 55015 限值”，不再算提高比例；只有 SHGC/SC 算提高比例；
     体形系数、窗墙比、地面热阻等其他性能的提高比例统一填 “/”。 */
  var T724_SHGC_ROWS = { 14: 1, 15: 1, 16: 1, 17: 1, 19: 1 };
  var T724_K_ROWS = { 7: 1, 8: 1, 9: 1, 10: 1, 11: 1, 12: 1, 13: 1, 18: 1 };
  function t724Climate(txt) {
    var t = String(txt || ''), mm;
    /* 单独一行只写气候区（有些计算书表头就是这样） */
    var lineClim = /^\s*(夏热冬暖|夏热冬冷|严寒|寒冷|温和)\s*$/m.exec(t);
    if (lineClim) {
      if (lineClim[1] === '夏热冬暖') return 5;
      if (lineClim[1] === '夏热冬冷') return 4;
      if (lineClim[1] === '严寒') return 0;
      if (lineClim[1] === '寒冷') return 3;
      if (lineClim[1] === '温和') return 2;
    }
    /* 只在“气候分区/工程地点/项目位于”等上下文里取气候，避免把
       设计依据里列出的《夏热冬暖地区居住建筑节能设计标准》误当成项目气候。 */
    mm = /(?:气候(?:分区|区划)|建筑气候区划|气候区域|所在气候区|工程地点|项目所在地|建设地点|项目地址|项目位置|位于|地处|属于|属)[^。；;\n]{0,30}?(夏热冬暖|夏热冬冷|严寒|寒冷|温和)/.exec(t);
    if (mm) {
      if (mm[1] === '夏热冬暖') return 5;
      if (mm[1] === '夏热冬冷') return 4;
      if (mm[1] === '严寒') return 0;
      if (mm[1] === '寒冷') return 3;
      if (mm[1] === '温和') return 2;
    }
    /* 文件只写城市/工程地点时，补一个夏热冬暖城市判断；
       其他气候区不在这里扩展，避免把非夏热冬暖项目误判。 */
    var mc = /(?:工程地点|项目所在地|建设地点|项目地址|项目位置|位于|地处)[^。；;\n]{0,20}?(深圳|广州|珠海|东莞|佛山|惠州|中山|江门|肇庆|汕头|湛江|茂名|阳江|汕尾|潮州|揭阳|云浮|南宁|海口|三亚|福州|厦门|泉州|香港|澳门)/.exec(t);
    if (mc) return 5;
    /* 7.2.4 只按自己的文件判断气候区，不从 7.1.1 借表头（两条已解耦） */
    return null;
  }
  function t724Val(set, k) {
    if (set && set[k] != null && String(set[k]).trim() !== '') return set[k];
    try {
      var ev = (cs('7.2.4') || {}).ev || {};
      return ev[k] == null ? '' : ev[k];
    } catch (e) { return ''; }
  }
  function t724HotApply(set, col, txt, putScore, done) {
    var ratios = [], kFails = [], kMissing = [], shgcMissing = [], notes = [];
    var kChecked = 0;
    /* 先把所有非 SHGC 行的“性能提高比例”清成“/”，再单独算 SHGC/SC */
    T724.forEach(function (t) {
      if (!T724_SHGC_ROWS[t.r]) set['t1_' + t.r + '_9_1'] = '/';
    });
    T724.forEach(function (t) {
      if (!T724_SHGC_ROWS[t.r]) return;
      /* 条文说明：各气候区北向透光围护结构不要求 SHGC 进一步提高 */
      if (t.r === 17) {
        var northA = t724Val(set, 't1_' + t.r + '_' + col + '_1');
        if (String(northA).trim() !== '' && String(northA).trim() !== '/' && String(northA).trim() !== 'undefined') {
          notes.push('北向 SHGC/SC 按条文说明不要求进一步提高，提高比例已填「/」，不计入最低值');
        }
        set['t1_' + t.r + '_9_1'] = '/';
        return;
      }
      var a = t724Val(set, 't1_' + t.r + '_' + col + '_1');
      var b = t724Val(set, 't1_' + t.r + '_8_1');
      var av = parseFloat(a), bv = parseFloat(b);
      if (String(a).trim() === '/' || a == null || String(a).trim() === '') {
        set['t1_' + t.r + '_9_1'] = '/';
        return;
      }
      if (!isFinite(av) || !isFinite(bv) || !bv) {
        set['t1_' + t.r + '_9_1'] = '/';
        shgcMissing.push(t.name);
        return;
      }
      var p = Math.round((bv - av) / bv * 1000) / 10;
      set['t1_' + t.r + '_9_1'] = String(p);
      ratios.push({ name: t.name, p: p, r: t.r });
    });
    T724.forEach(function (t) {
      if (!T724_K_ROWS[t.r]) return;
      var a = t724Val(set, 't1_' + t.r + '_' + col + '_1');
      var b = t724Val(set, 't1_' + t.r + '_8_1');
      var av = parseFloat(a), bv = parseFloat(b);
      if (String(a).trim() === '/' || a == null || String(a).trim() === '') return;
      if (String(b).trim() === '/' || b == null || String(b).trim() === '' || !isFinite(bv)) {
        kMissing.push(t.name);
        return;
      }
      if (isFinite(av) && isFinite(bv)) kChecked++;
      if (isFinite(av) && av > bv + 1e-9) {
        kFails.push(t.name + '（实测 ' + av + '，限值 ' + bv + '）');
      }
    });
    var minR = ratios.length ? Math.min.apply(null, ratios.map(function (x) { return x.p; })) : null;
    var sug;
    if (kFails.length) {
      putScore(0, 0, '7.2.4 第1款（夏热冬暖，K 未满足）→ 0 分');
      sug = '夏热冬暖：K 未满足（' + kFails.slice(0, 2).join('；') + '），第1款不得分';
      notes.push('夏热冬暖：K 只判是否满足；有 ' + kFails.length + ' 项 K 超过限值，第 1 款不得分');
    } else if (minR != null) {
      var sc = minR >= 5 ? Math.min(10, 5 + Math.floor(minR - 5)) : 0;
      putScore(0, sc, '7.2.4 第1款（夏热冬暖，仅 SHGC 最低提高 ' + minR + '%）→ ' + sc + ' 分');
      sug = '夏热冬暖：K 均满足，SHGC/SC 最低提高 ' + minR + '%' +
        (minR >= 5 ? '（可达 ' + sc + ' 分档）' : '（未达 5% 档）');
    } else {
      sug = '夏热冬暖：K 均满足，但未识别到 SHGC/SC 提高比例，第 1 款未自动判分';
      notes.push('夏热冬暖：未识别到 SHGC/SC 提高比例，第 1 款保留原得分（不自动判 0 分）');
    }
    if (shgcMissing.length) notes.push('SHGC/SC 参照值缺失，已填「/」：' + shgcMissing.slice(0, 6).join('、') + (shgcMissing.length > 6 ? ' 等' : ''));
    if (kMissing.length) notes.push('K 限值缺失，未判是否满足：' + kMissing.slice(0, 6).join('、') + (kMissing.length > 6 ? ' 等' : ''));
    if (!kFails.length && !kMissing.length && kChecked) notes.push('K 已核对 ' + kChecked + ' 项，均满足限值');
    notes.unshift('夏热冬暖：K 只判是否满足，仅 SHGC/SC 计提高比例；其他性能提高比例填「/」');
    notes.forEach(function (s) { if (done) done.push(s); });
    return { ratios: ratios, minR: minR, kFails: kFails, kMissing: kMissing, kChecked: kChecked, shgcMissing: shgcMissing, sug: sug };
  }

  function rules724(txt, set, ctx) {
    var lines = docLines(txt), done = [], miss = [];
    var scope724 = (ctx && ctx.scope) || '';
    /* parse 只给 7.1.1 借解析：不改 7.2.4，也不读取 7.2.4 已有数据 */
    var hot724 = scope724 === 'parse' ? false : t724Climate(txt) === 5;
    var col0 = (ctx && ctx.col) || 5;
    /* 只保留当前识别范围的数据；parse 仅供 7.1.1 借解析，不回写 7.2.4 */
    function scopeResult(res) {
      if (!scope724 || scope724 === 'parse') return res;
      var keepRe = scope724 === 'thermal' ? /^t1_/ : /^t3_/;
      Object.keys(set).forEach(function (k) {
        if (!keepRe.test(k)) delete set[k];
      });
      var isLoadMsg = function (s) { return /负荷|节能率/.test(s); };
      res.done = (res.done || []).filter(function (s) {
        return scope724 === 'thermal' ? !isLoadMsg(s) : isLoadMsg(s);
      });
      res.miss = (res.miss || []).filter(function (s) {
        return scope724 === 'thermal' ? !isLoadMsg(s) : isLoadMsg(s);
      });
      res.hit = Object.keys(set).filter(function (k) { return keepRe.test(k); }).length;
      return res;
    }
    /* 得分表：第 1 款 = 热工性能提高（行 0），第 2 款 = 负荷降低（行 6）。
       replace 时重算覆盖；面板「只填空格」时不动用户已改的分。
       按识别范围只写对应的款，避免导入热工表时改掉负荷得分。 */
    function putScore(idx, val, why) {
      if (scope724 === 'parse' || (ctx && ctx.noScore)) return;
      if (scope724 === 'thermal' && idx !== 0) return;
      if (scope724 === 'load' && idx !== 6) return;
      var stx = cs('7.2.4');
      stx.s = stx.s || [];
      stx.s[idx] = String(val);
      stx.ql = 's'; stx.q = '';
      recEvi('s:' + idx, { s: 'calc', by: why + '（按识别内容自动计算）' });
      done.push(why);
    }

    /* 两种计算书模板：BESI2025（10.1 围护结构热工性能对比）与 Becs（文末综合权衡），
       都读不到再走下面的通用逐行解析 */
    var besi = besiParse(txt) || becsParse(txt);
    if (besi) {
      var DIRR = { '东': 2, '南': 3, '西': 4, '北': 5 };
      var DIRK = { '东': 10, '南': 11, '西': 12, '北': 13 };
      var DIRS = { '东': 14, '南': 15, '西': 16, '北': 17 };
      var ratios0 = [];
      var put = function (r, a, b) {
        if (a == null) return;
        var tdef = T724.filter(function (x) { return x.r === r; })[0] || null;
        set['t1_' + r + '_' + col0 + '_1'] = String(a);
        recEvi('t1_' + r + '_' + col0 + '_1', { s: 'doc', by: ((tdef && tdef.name) || ('参数' + r)) + '设计/计算值 ' + a + '，从计算书热工性能对比表识别' });
        var bv = b == null ? NaN : parseFloat(b);
        if (b != null && isFinite(bv)) {
          set['t1_' + r + '_8_1'] = String(b);
          recEvi('t1_' + r + '_8_1', { s: 'doc', by: ((tdef && tdef.name) || ('参数' + r)) + '参照值 ' + b + '，从计算书热工性能对比表识别' });
          var p2 = t724RatePct(tdef, a, b);
          if (p2 != null) {
            set['t1_' + r + '_9_1'] = String(p2);
            recEvi('t1_' + r + '_9_1', { s: 'calc', by: ((tdef && tdef.name) || ('参数' + r)) + '按设计值 ' + a + ' 与参照值 ' + b + ' 算得提高/降低 ' + p2 + '%', dep: ['t1_' + r + '_' + col0 + '_1', 't1_' + r + '_8_1'] });
            ratios0.push({ r: r, p: p2 });
          }
          else if (T724_RATE_SKIP[r]) {
            set['t1_' + r + '_9_1'] = '/';
            recEvi('t1_' + r + '_9_1', { s: 'fill', by: '该行不计算提高/降低比例，按惯例填 /' });
          }
        }
        done.push((tdef || { name: '参数' + r }).name + '：' + a);
      };
      Object.keys(besi.p).forEach(function (k) {
        var o = besi.p[k];
        put(+k, o.a, o.b);
      });
      Object.keys(besi.win).forEach(function (dir) {
        var r = besi.win[dir];
        put(DIRR[dir], r.w, r.w2);
        put(DIRK[dir], r.k, r.k2);
        put(DIRS[dir], r.sc, r.sc2);
      });
      /* 负荷表（ev 第 3 张，单位 kW）：耗冷量 / 耗热量 / 冷热合计 逐行填「参照 + 实际」；
         降低幅度那格是合并格，键是 t3_3_2_2（不是 _2_1） */
      var besiPos = String(txt || '').lastIndexOf('围护结构热工性能对比');
      var segL = besiPos >= 0 ? String(txt || '').slice(besiPos) : '';
      function twoOf(re) {
        if (!segL) return null;
        var m = segL.match(re);
        if (!m) return null;
        var ns = (m[0].match(/\d+(?:\.\d+)?/g) || []).map(function (x) { return parseFloat(x); });
        return ns.length >= 2 ? { a: ns[0], b: ns[1] } : null;
      }
      if (col0 === 5) {
        var cool = twoOf(/耗冷量[^\n]*/);
        var heat = twoOf(/耗热量[^\n]*/);
        var tot = twoOf(/冷热合计[^\n]*/);
        if (heat) {
          set['t3_0_3_1'] = String(heat.a); set['t3_0_2_1'] = String(heat.b);
          recEvi('t3_0_3_1', { s: 'doc', q: '耗热量 ' + heat.a + ' ' + heat.b, by: '从计算书全年耗热量行识别' });
          recEvi('t3_0_2_1', { s: 'doc', q: '耗热量 ' + heat.a + ' ' + heat.b, by: '从计算书全年耗热量行识别' });
          done.push('全年采暖负荷 ' + heat.a + ' / ' + heat.b);
        }
        else if (besi.cool) {
          set['t3_1_3_1'] = String(besi.cool.a); set['t3_1_2_1'] = String(besi.cool.b);
          set['t3_2_3_1'] = String(besi.cool.a); set['t3_2_2_1'] = String(besi.cool.b);
          set['t3_0_3_1'] = '/'; set['t3_0_2_1'] = '/';
          recEvi('t3_1_3_1', { s: 'doc', by: '从计算书全年空调负荷识别（参照/实际 ' + besi.cool.a + ' / ' + besi.cool.b + '）' });
          recEvi('t3_1_2_1', { s: 'doc', by: '从计算书全年空调负荷识别（参照/实际 ' + besi.cool.a + ' / ' + besi.cool.b + '）' });
          recEvi('t3_2_3_1', { s: 'doc', by: '从计算书全年空调负荷识别（参照/实际 ' + besi.cool.a + ' / ' + besi.cool.b + '）' });
          recEvi('t3_2_2_1', { s: 'doc', by: '从计算书全年空调负荷识别（参照/实际 ' + besi.cool.a + ' / ' + besi.cool.b + '）' });
          recEvi('t3_0_3_1', { s: 'fill', by: '计算书未给采暖负荷，按惯例填 /' });
          recEvi('t3_0_2_1', { s: 'fill', by: '计算书未给采暖负荷，按惯例填 /' });
          done.push('全年空调负荷 ' + besi.cool.a + ' / ' + besi.cool.b + '（采暖负荷报告未给，填「/」）');
        }
        else if (segL && /耗热量[^\n]{0,12}-/.test(segL)) {
          set['t3_0_3_1'] = '/'; set['t3_0_2_1'] = '/';
          recEvi('t3_0_3_1', { s: 'fill', by: '报告写「耗热量 -」，本工程无供暖，按惯例填 /' });
          recEvi('t3_0_2_1', { s: 'fill', by: '报告写「耗热量 -」，本工程无供暖，按惯例填 /' });
          done.push('报告写「耗热量 -」（本工程无供暖），采暖负荷填「/」');
        }
        if (cool) {
          set['t3_1_3_1'] = String(cool.a); set['t3_1_2_1'] = String(cool.b);
          recEvi('t3_1_3_1', { s: 'doc', q: '耗冷量 ' + cool.a + ' ' + cool.b, by: '从计算书全年耗冷量行识别' });
          recEvi('t3_1_2_1', { s: 'doc', q: '耗冷量 ' + cool.a + ' ' + cool.b, by: '从计算书全年耗冷量行识别' });
          done.push('全年空调负荷 ' + cool.a + ' / ' + cool.b);
        }
        if (tot) {
          set['t3_2_3_1'] = String(tot.a); set['t3_2_2_1'] = String(tot.b);
          recEvi('t3_2_3_1', { s: 'doc', q: '冷热合计 ' + tot.a + ' ' + tot.b, by: '从计算书冷热合计行识别' });
          recEvi('t3_2_2_1', { s: 'doc', q: '冷热合计 ' + tot.a + ' ' + tot.b, by: '从计算书冷热合计行识别' });
          done.push('全年总负荷 ' + tot.a + ' / ' + tot.b);
        }
        if (besi.rate != null) {
          set['t3_3_2_2'] = String(besi.rate);
          recEvi('t3_3_2_2', { s: 'doc', by: '从计算书读得负荷降低幅度 ' + besi.rate + '%' });
          done.push('负荷降低幅度：' + besi.rate + '%');
        }
      }
      var sug0 = null;
      if (!hot724 && ratios0.length) {
        var minR0 = Math.min.apply(null, ratios0.map(function (x) { return x.p; }));
        var sc1_0 = minR0 >= 5 ? Math.min(10, 5 + Math.floor(minR0 - 5)) : 0;
        putScore(0, sc1_0, '7.2.4 第 1 款（热工性能最低提高 ' + minR0 + '%）→ ' + sc1_0 + ' 分');
        if (scope724 === 'thermal') {
          sug0 = '热工性能最低提高 ' + minR0 + '%' + (minR0 >= 5 ? '（可达 ' + sc1_0 + ' 分档）' : '（未达 5% 档）');
        }
      }
      if (besi.rate != null) {
        if (!sug0) {
          sug0 = '节能率 ' + besi.rate + '%' + (besi.rate >= 3
            ? '（可达 ' + Math.min(10, 5 + Math.floor(besi.rate - 3)) + ' 分档）' : '（未达 3% 档）');
        }
        /* 第 2 款：负荷降低 3% 得 5 分，每再降低 1% 再得 1 分，最高 10 分 */
        var sc2 = besi.rate >= 3 ? Math.min(10, 5 + Math.floor(besi.rate - 3)) : 0;
        putScore(6, sc2, '7.2.4 第 2 款（负荷降低 ' + besi.rate + '%）→ ' + sc2 + ' 分');
      }
      /* 7.2.4 表共 21 个参数行，没读到的补 "/" */
      var rows724a = [];
      for (var r7a = 1; r7a <= 21; r7a++) rows724a.push(r7a);
      var nS1 = (ctx && ctx.noSlashFill) ? 0 : slashFill(set, 't1', col0, rows724a, '7.2.4');
      if (nS1) done.push('7.2.4 表里没识别到的 ' + nS1 + ' 项已填「/」');
      var hotRes0 = null;
      if (hot724) {
        hotRes0 = t724HotApply(set, col0, txt, putScore, done);
        sug0 = hotRes0.sug;
      }
      if (done.length) {
        return scopeResult({ done: done, miss: miss, skipped: [], side: '', sug: sug0, hotClim: hot724,
          hotKFails: hotRes0 ? hotRes0.kFails : [], hotKMissing: hotRes0 ? hotRes0.kMissing : [],
          hotKChecked: hotRes0 ? hotRes0.kChecked : 0,
          ratios: hotRes0 ? hotRes0.ratios : [], col: col0, hit: done.length });
      }
    }
    var col = (ctx && ctx.col) || 5;              /* 5=Ⅰ 6=Ⅱ 7=Ⅲ */
    var DIRR = { '东': 2, '南': 3, '西': 4, '北': 5 };      /* 窗墙比 */
    var DIRK = { '东': 10, '南': 11, '西': 12, '北': 13 };  /* 外窗 K */
    var DIRS = { '东': 14, '南': 15, '西': 16, '北': 17 };  /* 外窗 SC */

    /* 0) 先分段：实际（main）/ 参照限值（ref），避免限值被当成实际值 */
    var sect = 'main', mainL = [], refL = [];
    lines.forEach(function (l) {
      var s = l.replace(/\s/g, '');
      var isHead = s.length < 34 && !/(传热系数|遮阳系数|窗墙比|体形系数|热阻|SHGC)/i.test(s);
      if (isHead && /(参照建筑|标准限值|规范限值|限值要求|规范要求|限值)/.test(s)) { sect = 'ref'; return; }
      if (isHead && /(实际建筑|参评建筑|本建筑|实际值|设计方案)/.test(s)) { sect = 'main'; return; }
      (sect === 'ref' ? refL : mainL).push(l);
    });

    function parse(lines) {
      var g = {}, winCtx = false;
      lines.forEach(function (l) {
        if (l.length > 200) return;
        var t = l.replace(/\s+/g, ' ');

        /* 上下文：外窗小节标题 → 后续行按外窗解析 */
        if (/(外窗|透明幕墙|门窗)/.test(t) && !/(传热系数|遮阳系数|K\s*值|SHGC|SC)/i.test(t)) winCtx = true;
        else if (/^(屋面|外墙|地面|屋顶|地下室外墙|架空|外挑)/.test(t.trim())) winCtx = false;

        /* 窗墙比（一行可含多个朝向） */
        if (/窗墙比/.test(t)) {
          var seg = t.slice(t.indexOf('窗墙比'));
          var re1 = /(东|南|西|北)向?[^\d]{0,5}(\d+(?:\.\d+)?)/g, m1;
          while ((m1 = re1.exec(seg)) !== null) {
            var rr = DIRR[m1[1]], vv = parseFloat(m1[2]);
            if (rr && g[rr] == null && vv <= 1.5) g[rr] = vv;
          }
        }

        /* 外窗 K / SC：本行含“外窗”或处于外窗小节，且不是屋面/屋顶透明等 */
        var isWin = (/外窗|透明幕墙/.test(t) || winCtx) &&
          !/(屋顶透明|屋面|外墙|地面|地下|架空|外挑|楼板)/.test(t);
        if (isWin && /(东|南|西|北)向?/.test(t)) {
          var re2 = /(东|南|西|北)向?/g, m2;
          while ((m2 = re2.exec(t)) !== null) {
            var dir = m2[1], rest = t.slice(m2.index);
            if (/传热系数|K\s*值/.test(rest)) {
              var vk = numAfter(rest, /(?:传热系数|K\s*值)/);
              if (vk != null && g[DIRK[dir]] == null) g[DIRK[dir]] = vk;
            }
            if (/遮阳系数|SHGC|SC/i.test(rest)) {
              var vs = numAfter(rest, /(?:遮阳系数|SHGC|SC)/i);
              if (vs != null && g[DIRS[dir]] == null && vs <= 1.2) g[DIRS[dir]] = vs;
            }
          }
        }

        /* 其余：一行一项 */
        T724.forEach(function (x) {
          if (g[x.r] != null) return;
          var v = numAfter(t, x.re);
          if (v != null) g[x.r] = v;
        });
      });
      return g;
    }

    var got = parse(mainL.length ? mainL : lines);
    var refs = refL.length ? parse(refL) : {};

    /* 写进目标列 */
    T724.forEach(function (t) {
      if (got[t.r] == null) { miss.push(t.name); return; }
      set['t1_' + t.r + '_' + col + '_1'] = String(got[t.r]);
      done.push(t.name + '：' + got[t.r]);
    });

    Object.keys(refs).forEach(function (r) {
      set['t1_' + r + '_8_1'] = String(refs[r]);
    });

    /* 4) 提高比例：只算热工性能项；体形系数/窗墙比/北向 SHGC 填「/」，
       地面、地下室外墙热阻越大越好，公式用 (实际-参照)/参照。 */
    var ratios = [];
    if (!hot724) {
      T724.forEach(function (t) {
        var a = got[t.r], b = refs[t.r];
        if (T724_RATE_SKIP[t.r]) {
          if (String(set['t1_' + t.r + '_9_1'] || '').trim() === '') set['t1_' + t.r + '_9_1'] = '/';
          return;
        }
        var p = t724RatePct(t, a, b);
        if (p == null) return;
        set['t1_' + t.r + '_9_1'] = String(p);
        ratios.push({ name: t.name, p: p });
      });
    }

    /* 负荷表（ev 第 3 个 tb）：列 2=参照限值 3=实际 */
    var loads = {};
    [
      { r: 0, re: /全年[采暖供暖]+(?:空调)?负荷|采暖负荷/ },
      { r: 1, re: /全年空调负荷|空调负荷/ },
      { r: 2, re: /全年总负荷|总负荷/ },
      { r: 3, re: /负荷降低(?:幅度|率|比例)/ }
    ].forEach(function (x) {
      lines.forEach(function (l) {
        if (loads[x.r] != null) return;
        if (l.length > 160) return;
        var v = numAfter(l, x.re);
        if (v != null) loads[x.r] = v;
      });
    });
    /* 负荷表只有一组（不分类型），仅第 1 个文件（列Ⅰ）写入，避免互相覆盖 */
    if (col === 5) {
      if (loads[3] != null) {
        set['t3_3_2_2'] = String(loads[3]); done.push('负荷降低幅度：' + loads[3] + '%');
      } else if (loads[0] != null || loads[1] != null) {
        if (loads[0] != null) set['t3_0_3_1'] = String(loads[0]);
        if (loads[1] != null) set['t3_1_3_1'] = String(loads[1]);
        if (loads[2] != null) set['t3_2_3_1'] = String(loads[2]);
        if (loads[0] != null) done.push('全年采暖负荷：' + loads[0] + ' kW');
        if (loads[1] != null) done.push('全年空调负荷：' + loads[1] + ' kW');
      } else miss.push('供暖空调全年计算负荷');
    } else if (loads[3] != null || loads[0] != null) {
      done.push('（负荷表已由第 1 个文件填写，本文件负荷数据未覆盖）');
    }

    /* 建议档位 + 落分 */
    var minR = ratios.length ? Math.min.apply(null, ratios.map(function (x) { return x.p; })) : null;
    var sug = null;
    if (!hot724) {
      /* 第 1 款：热工性能提高 5% 得 5 分，每再提高 1% 再得 1 分，最高 10 分；未达 5% 落 0 分 */
      if (minR != null) {
        var sc1 = minR >= 5 ? Math.min(10, 5 + Math.floor(minR - 5)) : 0;
        putScore(0, sc1, '7.2.4 第 1 款（热工性能最低提高 ' + minR + '%）→ ' + sc1 + ' 分');
      }
      /* 第 2 款独立判定，不被第 1 款 else if 跳过 */
      if (loads[3] != null && loads[3] >= 3) {
        var sc2b = Math.min(10, 5 + Math.floor(loads[3] - 3));
        putScore(6, sc2b, '7.2.4 第 2 款（负荷降低 ' + loads[3] + '%）→ ' + sc2b + ' 分');
      }
      if (minR != null) sug = '热工性能最低提高 ' + minR + '%' + (minR >= 5 ? '（可达 ' + Math.min(10, 5 + Math.floor(minR - 5)) + ' 分档）' : '（未达 5% 档）');
      else if (loads[3] != null) sug = '负荷降低 ' + loads[3] + '%' + (loads[3] >= 3 ? '（可达 ' + Math.min(10, 5 + Math.floor(loads[3] - 3)) + ' 分档）' : '（未达 3% 档）');
    } else if (loads[3] != null && loads[3] >= 3) {
      /* 第 2 款不受气候区影响，仍可按负荷降低比例得分 */
      var sc2h = Math.min(10, 5 + Math.floor(loads[3] - 3));
      putScore(6, sc2h, '7.2.4 第 2 款（负荷降低 ' + loads[3] + '%）→ ' + sc2h + ' 分');
    }

    var rows724b = [];
    for (var r7b = 1; r7b <= 21; r7b++) rows724b.push(r7b);
    /* 一个实测值都没识别到时不要整表填「/」：那说明这份材料不是热工表，
       填满斜杠会把 7.1.1/7.2.4 的空白表弄脏 */
    var nS2 = (!ctx || !ctx.noSlashFill) && Object.keys(got).length ? slashFill(set, 't1', col, rows724b, '7.2.4') : 0;
    if (nS2) done.push('7.2.4 表里没识别到的 ' + nS2 + ' 项已填「/」');
    var hotRes = null;
    if (hot724) {
      hotRes = t724HotApply(set, col, txt, putScore, done);
      sug = hotRes.sug;
      ratios = hotRes.ratios;
    }

    return scopeResult({
      done: done, miss: miss, skipped: [], side: '',
      sug: sug, ratios: ratios, col: col, hotClim: hot724,
      hotKFails: hotRes ? hotRes.kFails : [],
      hotKMissing: hotRes ? hotRes.kMissing : [],
      hotKChecked: hotRes ? hotRes.kChecked : 0,
      hit: Object.keys(got).length + nS2
    });
  }

  /* ============ 7.1.1 节能设计（控制项）：单独识别，不再与 7.2.4 联动 ============ */
  /* 7.1.1 的表比 7.2.4 少一行「屋面传热系数K」，所以行号要错位：r>=8 时 7.1.1 行 = r-1 */
  function rules711(txt, set, src, col) {
    var done = [], miss = [], fails = [], n = 0;
    col = col || 5;
    var s2 = src || {};
    if (!src) { try { rules724(txt, s2, { col: col, scope: 'parse', noSlashFill: true }); } catch (e) { } }
    function rowOf(r) { return r === 7 ? null : (r <= 6 ? r : r - 1); }
    var lines711 = docLines(txt);
    function q711(t, val) {
      var label = '', vv = String(val == null ? '' : val).trim();
      for (var qi = 0; qi < lines711.length; qi++) {
        var l = lines711[qi];
        t.re.lastIndex = 0;
        if (!t.re.test(l)) continue;
        if (vv && l.indexOf(vv) >= 0) return l;
        if (!label) label = l;
      }
      return label;
    }
    var colTxtM = ['Ⅰ', 'Ⅱ', 'Ⅲ'][col - 5] || String(col);
    T724.forEach(function (t) {
      var v = s2['t1_' + t.r + '_' + col + '_1'];
      if (v == null || v === '') return;
      var ri = rowOf(t.r);
      if (ri == null) return;                       /* 7.1.1 没有「屋面传热系数K」这一行 */
      var vKey = 't4_' + ri + '_' + col + '_1', refKey = 't4_' + ri + '_8_1', cbKey = 't4_' + ri + '_9_1';
      var qv = q711(t, v);
      set[vKey] = String(v);
      recEvi(vKey, String(v).trim() === '/'
        ? { s: 'fill', q: qv, by: '7.2.4 表中该行无数值，按无此项填「/」' }
        : { s: 'doc', q: qv, by: '7.2.4/热工计算书原文参数：' + (t.name || ('参数' + t.r)) + '（类型' + colTxtM + '）' });
      var ref = s2['t1_' + t.r + '_8_1'];
      if (ref != null && ref !== '') {
        set[refKey] = String(ref);
        recEvi(refKey, { s: 'doc', q: q711(t, ref), by: '原文参照值：' + (t.name || ('参数' + t.r)) + '（类型' + colTxtM + '）' });
      }
      /* 值为 "/"（本列无此项）：不动「是否满足」——别的列（别的楼栋）可能已经判过 */
      if (String(v).trim() === '/') { n++; return; }
      /* 是否满足：热阻越大越好（r>=20），其余越小越好；缺少参照值时不能自动判达标，
         不写勾选框，交给人工核对（控制项保持待确认） */
      var a = parseFloat(v), b = (ref == null || ref === '') ? null : parseFloat(ref);
      if (isFinite(a)) {
        if (b == null || !isFinite(b)) {
          miss.push((t.name || ('参数' + t.r)) + '（类型' + colTxtM + '）实测 ' + a +
            '，缺少参照值，未自动判定，请人工核对');
          recEvi(cbKey, { s: 'calc', q: qv, by: '实测 ' + a + ' 缺少参照值，未自动判定，保持待确认', dep: [vKey, refKey] });
        } else {
          var ok = t.r >= 20 ? a >= b : a <= b;
          /* 7.1.1 的「是否满足」是单复选框（cb1）：不满足就不勾（严格判定），
             但要把「哪项、值多少、限值多少」写进识别说明，别让人以为漏填了 */
          set[cbKey] = ok ? '√' : '';
          recEvi(cbKey, {
            s: 'calc', q: qv,
            by: (t.r >= 20 ? '热阻越大越好：' : '传热系数/遮阳系数越小越好：') +
              '实测 ' + a + (ok ? ' 满足 ' : ' 不满足 ') + '参照值 ' + b,
            dep: [vKey, refKey]
          });
          if (!ok) {
            fails.push((t.name || ('参数' + t.r)) + '（类型' + colTxtM + '）实测 ' + a + '，限值 ' + b +
              '，' + (t.r >= 20 ? '偏小' : '偏大') + '，未打勾');
          }
        }
      }
      n++;
    });

    /* 表头三项 */
    var flat = String(txt || '').replace(/\s+/g, '');
    var firstCol = (col === 5);
    /* 表头是全局的（不分列）：第一列写，或者对应格子还空着就补上；已填的不覆盖 */
    var headOk = function (k) {
      if (firstCol) return true;
      var evNow = (cs('7.1.1') || {}).ev || {};
      var cur = evNow[k];
      return cur == null || String(cur).trim() === '';
    };
    var mClim = flat.match(/(严寒[ABC]?|寒冷[AB]?|夏热冬冷[AB]?|夏热冬暖[AB]?|温和[AB]?)/);
    if (mClim && headOk('m1_0')) {
      set.m1_0 = mClim[1];
      recEvi('m1_0', { s: 'doc', q: mClim[0], by: '原文建筑热工气候分区' });
      done.push('气候分区：' + mClim[1]);
    }
    else miss.push('建筑热工气候分区');
    var mc = s2['t1_1_' + col + '_1'];
    if (mc != null && String(mc).trim() !== '' && String(mc).trim() !== '/' && headOk('m1_1')) {
      set.m1_1 = String(mc);
      recEvi('m1_1', { s: 'doc', q: q711(T724[0], mc), by: '原文/计算书体形系数' });
      done.push('体形系数：' + mc);
    }
    else miss.push('体形系数');
    var mStd = flat.match(/(?:GB(?:\/T)?\s*55015(?:\s*[-—–]\s*\d{4})?|《[^》]{2,34}节能[^》]{0,18}》)/i);
    var stdText = mStd ? mStd[0] : '';
    if (stdText && headOk('m2_0')) {
      set.m2_0 = stdText;
      recEvi('m2_0', { s: 'doc', q: mStd[0], by: '原文执行标准' });
      done.push('执行标准：' + stdText);
    }
    var mDir = flat.match(/朝向[：:为]?([东南西北]{1,2}向?)/);
    if (mDir && headOk('m2_1')) {
      set.m2_1 = mDir[1];
      recEvi('m2_1', { s: 'doc', q: mDir[0], by: '原文建筑朝向' });
      done.push('建筑朝向：' + mDir[1]);
    }
    /* 围护结构热工性能指标：用 7.2.4 算出来的提高比例汇总成一句 */
    var ps = [];
    Object.keys(s2).forEach(function (k) {
      var mm = k.match(/^t1_(\d+)_9_1$/);
      if (mm) { var p = parseFloat(s2[k]); if (isFinite(p)) ps.push(p); }
    });
    /* 「围护结构热工性能指标」这一格不自动写（写出来是长句，不符合报告习惯），只把
       节能率 / 提高比例放到提示里；需要的话手填 */
    var rate = s2['t3_3_2_2'] || s2['t3_3_2_1'];
    if (rate != null && rate !== '') {
      done.push('围护结构节能率 ' + rate + '%（「围护结构热工性能指标」一栏未自动填，请手写）');
    } else if (ps.length) {
      var mn = Math.min.apply(null, ps);
      done.push('热工参数最低提高 ' + mn + '%（「围护结构热工性能指标」一栏未自动填，请手写）');
    }
    if (n) done.push('围护结构参数表填了 ' + n + ' 项');
    else miss.push('围护结构热工参数（没读到体形系数/窗墙比/K 值这类行）');
    /* 7.1.1 表共 20 个参数行：未识别到的行保持空白，不再自动补「/」——
       只有原文明确无此项（例如 7.2.4 表该行本身写「/」）才算已确认，避免把未识别误当无此项。 */
    return { done: done, miss: miss, fails: fails, skipped: [], side: '', hit: n, n: n };
  }
  /* 7.1.1 的「是否满足」整行只有一个复选框，而 Ⅰ/Ⅱ/Ⅲ 三列可能是不同楼栋：
     必须综合三列所有已填数值，只要有一列不满足就不能打勾，不能被后导入的达标列覆盖；
     某行三列都空白视为未识别，不能自动判达标（只有明确填「/」才算无此项）。 */
  function t711RecomputeSat(st, info, keep) {
    var ev = st && st.ev;
    if (!ev) { if (info) info.unresolved = false; return false; }
    var bad = false, unresolved = false;
    for (var ri = 1; ri <= 20; ri++) {
      var origR = ri <= 6 ? ri : ri + 1;       /* t4_7 对应原表第 8 行外墙 K（原表无屋面 K） */
      var refRaw = ev['t4_' + ri + '_8_1'];
      var ref = parseFloat(refRaw);
      var refOk = refRaw != null && String(refRaw).trim() !== '' && String(refRaw).trim() !== '/' && isFinite(ref);
      var seen = false, allSlash = true, any = false, allOk = true;
      for (var c = 5; c <= 7; c++) {
        var raw = ev['t4_' + ri + '_' + c + '_1'];
        var rtxt = raw == null ? '' : String(raw).trim();
        if (rtxt === '') continue;
        seen = true;
        if (rtxt !== '/') allSlash = false;
        if (rtxt === '/') continue;
        var a = parseFloat(rtxt);
        if (!isFinite(a)) { unresolved = true; continue; }
        any = true;
        if (refOk) {
          var ok = origR >= 20 ? a >= ref : a <= ref;
          if (!ok) { allOk = false; bad = true; }
        }
      }
      var cbKey = 't4_' + ri + '_9_1';
      var keepCb = keep && ev[cbKey] != null && String(ev[cbKey]).trim() !== '';
      if (!seen) {
        /* 三列全空 = 该行未识别（不是“无此项”），控制项不能自动判达标 */
        unresolved = true;
        if (!keepCb) ev[cbKey] = '';
        continue;
      }
      if (allSlash) { if (!keepCb) ev[cbKey] = ''; continue; }
      if (!any) {
        unresolved = true;
        if (!keepCb) ev[cbKey] = '';
        continue;
      }
      if (!refOk) {
        /* 缺参照值：不自动判定，也不清掉用户已手勾的 √/true，保持待人工核对 */
        unresolved = true;
        if (!ev[cbKey]) ev[cbKey] = '';
      } else if (!keepCb) {
        ev[cbKey] = allOk ? '√' : '';
      }
    }
    if (info) info.unresolved = unresolved;
    return bad;
  }
  /* 7.1.1 识别完成后同步控制项状态：有参数不满足限值就必须是不达标；
     全部 20 行都有数据（或明确「/」）且有参照值且满足时才补「达标」；
     存在未识别行或缺少参照值的行则保持/回到待确认；
     保留用户已手选的「不达标」；没识别到内容不改状态 */
  function t711ApplyControl(st, hit, keep) {
    if (!st) return;
    var info = {}, before = String(st.v == null ? '' : st.v);
    var hasV = before.trim() !== '';
    if (t711RecomputeSat(st, info, keep)) {
      if (!keep || !hasV) st.v = 'n';
      if (String(st.v == null ? '' : st.v) !== before) recEvi('v', { s: 'calc', by: '存在围护结构热工参数不满足参照值，控制项自动判为不达标', dep: ['t4_1_9_1', 't4_7_9_1'] });
      return;
    }
    if (info.unresolved) {
      if (st.v !== 'n' && !(keep && hasV)) st.v = '';
      if (String(st.v == null ? '' : st.v) !== before) recEvi('v', { s: 'calc', by: '存在未识别的参数行或缺少参照值，无法自动判定，控制项保持/回到待确认' });
      return;
    }
    if (hit && st.v !== 'n' && !(keep && hasV)) {
      st.v = 'y';
      if (String(st.v == null ? '' : st.v) !== before) recEvi('v', { s: 'calc', by: '全部热工参数行均已识别（含明确无此项）且满足，控制项自动判为达标' });
    }
  }
    scope.T724 = T724;
    scope.T724_RATE_SKIP = T724_RATE_SKIP;
    scope.t724RatePct = t724RatePct;
    scope.numAfter = numAfter;
    scope.slashFill = slashFill;
    scope.becsParse = becsParse;
    scope.besiParse = besiParse;
    scope.T724_SHGC_ROWS = T724_SHGC_ROWS;
    scope.T724_K_ROWS = T724_K_ROWS;
    scope.t724Climate = t724Climate;
    scope.t724Val = t724Val;
    scope.t724HotApply = t724HotApply;
    scope.rules724 = rules724;
    scope.rules711 = rules711;
    scope.t711RecomputeSat = t711RecomputeSat;
    scope.t711ApplyControl = t711ApplyControl;
  };
})();
