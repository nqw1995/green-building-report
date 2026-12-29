/* GB/T 50378 本地识别规则模块：8.2.2 场地竖向设计。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["08-site-822"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var recEvi = scope.recEvi;
    var docLines = scope.docLines;
  function rules822(txt, set, keep) {
    var lines = docLines(txt), done = [], miss = [];
    var flat = String(txt || '').replace(/[\s\u00a0\u3000]+/g, '').replace(/[_＿]+/g, '');
    var num = function (s) {
      var v = parseFloat(String(s == null ? '' : s).replace(/[,，]/g, ''));
      return isFinite(v) ? v : null;
    };
    function r2(v) { return v == null ? '' : String(Math.round(v * 100) / 100); }

    function scan(re, lo, hi, avoid, mode) {
      var cand = [], m;
      re.lastIndex = 0;
      while ((m = re.exec(flat))) {
        var v = num(m[1]);
        if (v == null || v < lo || v > hi) continue;
        var ctx = flat.slice(Math.max(0, m.index - 26), m.index + m[0].length + 12);
        if (avoid && avoid.test(ctx)) continue;
        var sc = 0;
        if (/本项目|本工程|本园区|本小区|本地块|实际|设计值|取值|达到|控制率为|控制率取|确定为|最终确定/.test(ctx)) sc += 3;
        /* 「不低于 65%」常是项目自己的控制目标，不扣分；只有规范/指南的通用要求才降权 */
        if (/不应|不宜|不得|应大于|要求|规定|规范|标准|指南|细则|评价标准/.test(ctx)) sc -= 6;
        var isAct = /实际|实现|建成后|改造后/.test(ctx);
        /* 「实际…为 X%，满足 Y% 的控制目标」里后一个数是目标，不算实际值 */
        var actOnly = isAct && !/目标|不低于|不小于/.test(ctx);
        /* 默认取「目标值」：文件里同时写了实际实现值（66.61%）时不能被实际值顶掉；
           mode='actual' 时反过来，只要实际实现值 */
        var pri = mode === 'actual'
          ? (actOnly ? 1 : 0)
          : (/目标|不低于|不小于|确定|管控/.test(ctx) && !isAct ? 1 : 0);
        cand.push({ v: v, sc: sc, pri: pri, act: actOnly ? 1 : 0, i: m.index });
      }
      if (!cand.length) return null;
      /* 同一数值在文里反复出现（目标和结论对得上）加分：能压住「58%~65%」这类区间下限 */
      var cnt = {};
      cand.forEach(function (c) { cnt[c.v] = (cnt[c.v] || 0) + 1; });
      cand.forEach(function (c) { c.sc += 2 * (cnt[c.v] - 1); });
      if (mode === 'actual') {
        var actPool = cand.filter(function (c) { return c.act; });
        if (!actPool.length) return null;          /* 没写实际值 → 交给调用方退回目标值 */
        actPool.sort(function (a, b) { return (b.sc - a.sc) || (a.i - b.i); });
        return actPool[0].v;
      }
      var pool = cand.filter(function (c) { return c.pri; });
      if (!pool.length) pool = cand;
      pool.sort(function (a, b) { return (b.sc - a.sc) || (a.i - b.i); });
      return pool[0].v;
    }
    var AVOID_POLL = /污染|削减|悬浮物|TSS/;      /* 年径流污染削减率不是本条指标 */

    var rate = scan(/年?径流总量控制率[^0-9]{0,20}(\d{1,3}(?:\.\d+)?)\s*[%％]/g, 10, 100, AVOID_POLL);
    if (rate == null) rate = scan(/(?:雨水|径流)[^0-9%％]{0,8}控制率[^0-9]{0,14}(\d{1,3}(?:\.\d+)?)\s*[%％]/g, 10, 100, AVOID_POLL);
    if (rate == null) rate = scan(/(?:雨量控制率|径流控制率|控制率)[^0-9]{0,14}(\d{1,3}(?:\.\d+)?)\s*[%％]/g, 10, 100, AVOID_POLL);

    /* 评分按「实际达到的控制率」：实际可控降雨量对应的控制率、达到 / 实现 XX% */
    var rateAct = scan(/年?径流总量控制率[^0-9]{0,20}(\d{1,3}(?:\.\d+)?)\s*[%％]/g, 10, 100, AVOID_POLL, 'actual');
    if (rateAct == null) rateAct = scan(/(?:雨水|径流)[^0-9%％]{0,8}控制率[^0-9]{0,14}(\d{1,3}(?:\.\d+)?)\s*[%％]/g, 10, 100, AVOID_POLL, 'actual');
    if (rateAct == null) rateAct = scan(/(?:雨量控制率|径流控制率|控制率)[^0-9]{0,14}(\d{1,3}(?:\.\d+)?)\s*[%％]/g, 10, 100, AVOID_POLL, 'actual');

    var rain = scan(/(?:设计控制雨量|目标控制雨量|设计控制降雨量|目标控制降雨量|设计降雨量|控制雨量|控制降雨量|设计日降雨量)[^0-9]{0,16}(\d{1,3}(?:\.\d+)?)\s*(?:mm|毫米)/g, 3, 300);
    if (rain == null) rain = scan(/(?:设计控制雨量|目标控制雨量|设计降雨量|控制降雨量)[^0-9]{0,16}(\d{1,3}(?:\.\d+)?)/g, 3, 120);

    var area = scan(/(?:汇水总面积|总汇水面积|场地汇水面积)[^0-9]{0,16}([\d,，]{2,14}(?:\.\d+)?)\s*(?:m2|m²|㎡|平方米)?/g, 10, 20000000);
    var areaLo = false;
    if (area == null) { area = scan(/(?:汇水面积|雨水汇水面积|汇水分区面积)[^0-9]{0,16}([\d,，]{2,14}(?:\.\d+)?)\s*(?:m2|m²|㎡|平方米)?/g, 10, 20000000); areaLo = area != null; }
    if (area == null) area = scan(/(?:用地面积|占地面积|场地面积|总用地面积)[^0-9]{0,16}([\d,，]{2,14}(?:\.\d+)?)\s*(?:m2|m²|㎡|平方米)/g, 10, 20000000);

    var outT = scan(/(?:目标控制外排量|控制外排总量|外排总量|允许外排量)[^0-9]{0,16}([\d,，]{1,14}(?:\.\d+)?)\s*(?:m3|m³|立方米)/g, 0.01, 100000000);

    /* ---- 表内行：先按表头列名对位，表头缺失时按列顺序 ---- */
    function cellsOf(line) {
      var s = String(line || '').replace(/\u00a0/g, ' ').trim();
      /* 按 Tab 切时保留空单元格：Word 表格的纵向合并格会抽成空串，
         过滤掉会让后面所有列错位（「第一汇水分区 / 雨水花园 / 195.4 / 0.2 / 39.08」） */
      var arr = s.split('\t').map(function (x) { return x.trim(); });
      if (arr.length >= 3 && arr.some(function (x) { return x !== ''; })) return arr;
      var sp = s.split(/\s{2,}|[\u3000]+/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (sp.length >= 3) return sp;
      var one = s.split(/\s+/).filter(Boolean);
      return one.length >= 3 ? one : arr.filter(Boolean);
    }
    function clean(s) { return String(s == null ? '' : s).replace(/^[\s　:：]+|[\s　:：]+$/g, ''); }
    /* 只写了单位或占位的格：（m2）（mm）（m3）（m）/ --  */
    function isUnitOnly(s) {
      var t = String(s == null ? '' : s).replace(/[（()）\[\]【】\s　]/g, '');
      t = t.replace(/m²|m³|㎡|m2|m3|mm|m|M/g, '').replace(/[-—－–~\/·*×、]/g, '');
      return t === '';
    }
    function numsIn(s) {
      var out = [], re = /(\d{1,12}(?:\.\d+)?)/g, m, t = String(s || '').replace(/[,，]/g, '');
      while ((m = re.exec(t))) { var v = num(m[1]); if (v != null) out.push(v); }
      return out;
    }
    var K8 = [
      { k: 'name', re: /区域|分区|下垫面|汇水|部位|名称|类型/ },
      { k: 'area', re: /面积/ },
      { k: 'rain', re: /雨量|降雨/ },
      { k: 'coef', re: /系数/ },
      /* 「可实现控制外排量」各家也写成「设计调蓄容积 / 控制容积 / 控制量」，
         都是该分区在设计控制雨量下要控制住的水量 */
      { k: 'out', re: /外排|排放|调蓄容积|控制容积|控制量|调蓄量/ }
    ];
    var K10 = [
      { k: 'name', re: /设施|措施|类型|名称|LID/ },
      { k: 'size', re: /规模|容积|回用量/ },
      { k: 'out', re: /外排|排放/ }
    ];
    function mapHead(cells, keys) {
      /* 一格一个列名就按格序号；几列名被抽进同一格时（「LID类型面积调蓄深度调蓄容积」），
         这一格要按名字出现顺序依次占多个列位，否则后面的列全部错位 */
      var pat = /汇水分区|汇水区域|下垫面|区域|分区|部位|名称|设施|措施|LID|类型|面积|降雨量|雨量|降雨|系数|外排|排放|规模|回用量|调蓄容积|调蓄量|调蓄深度|调蓄|深度|控制容积/g;
      var map = {}, slot = 0;
      for (var i = 0; i < cells.length; i++) {
        var t = clean(cells[i]), names = [], m, last = null;
        while ((m = pat.exec(t))) {
          var k = null;
          for (var j = 0; j < keys.length; j++) if (keys[j].re.test(m[0])) { k = keys[j].k; break; }
          if (!k) { names.push(''); continue; }        /* 认不出的列名也占一个列位 */
          if (k === last) continue;
          names.push(k); last = k;
        }
        if (!names.length) { slot++; continue; }
        names.forEach(function (k) {
          if (k && map[k] == null) map[k] = slot;
          slot++;
        });
      }
      return map;
    }
    /* 表头被 PDF/Word 抽成一整格时（「汇水区域类型面积(m2)径流系数…」列名连在一起），
       按列名在表头里出现的先后顺序当列顺序 */
    function mapBySeq(cells, keys) {
      var s = cells.join(''), map = {}, ord = [], m;
      var pat = /区域|分区|下垫面|汇水|部位|名称|设施|措施|类型|面积|雨量|降雨|系数|外排|排放|规模|容积|回用量|调蓄/g;
      while ((m = pat.exec(s))) {
        var k = null;
        for (var j = 0; j < keys.length; j++) if (keys[j].re.test(m[0])) { k = keys[j].k; break; }
        if (k && ord.indexOf(k) < 0) ord.push(k);
      }
      ord.forEach(function (k, i) { map[k] = i; });
      /* 左起第一列一定是区域 / 设施名称（有的文件表头只剩标题一行、列名顺序会被带歪） */
      if (ord.indexOf('name') > 0) {
        ord.splice(ord.indexOf('name'), 1);
        ord.unshift('name');
        map = {};
        ord.forEach(function (k, i) { map[k] = i; });
      }
      return map;
    }
    /* 读一张表：从表头行往下逐行取，遇到合计 / 下一张表就停；返回 {rows, total} */
    function readTable(hi, keys, stopRe, tolerant) {
      var hc = cellsOf(lines[hi]);
      var map = mapHead(hc, keys);
      /* 整行表头被抽成一格、或按格对位认不出列名时，退回「按列名出现顺序」的兜底（只接受更全的结果） */
      if (hc.length <= 1 || !Object.keys(map).length) {
        var mb = mapBySeq(hc, keys);
        if (Object.keys(mb).length > Object.keys(map).length) map = mb;
      }
      var rows = [], total = null, pending = '';
      var hasMap = (map.area != null) || (map.size != null) || (map.coef != null);
      var hdrS = hc.join('');
      var hasSizeK = keys.some(function (kk) { return kk.k === 'size'; });
      var hasOutK = keys.some(function (kk) { return kk.k === 'out'; });
      var hdrOut = /外排|排放|控制容量|控制容积|调蓄容积|设计控制|控制量/.test(hdrS);
      for (var i = hi + 1; i < lines.length; i++) {
        var ln = String(lines[i] || '').trim();
        if (!ln) continue;
        if (tolerant && i - hi > 60) break;                /* 双栏 PDF 会串行，给个窗口上限 */
        if (/^(?:合计|总计|小计)/.test(ln)) {
          var tn = numsIn(ln);
          if (tn.length) total = tn[tn.length - 1];
          break;
        }
        /* 双栏排版的 PDF：别的表的表题、正文句子会插在本表中间，跳过继续往下找，不要就此收表 */
        if (tolerant && (/^表\s*\d|^图\s*\d/.test(ln) || /。/.test(ln))) continue;
        if (stopRe.test(ln)) break;
        if (/。/.test(ln)) break;                          /* 正文句子被抽进表格里 → 这张表到此为止 */
        var cl = cellsOf(ln);
        if (!hasMap && cl.length === 1) break;           /* 表头没列名、行也拆成一格 → 不硬猜 */
        if (cl.length > keys.length && /^\d{1,3}$/.test(cl[0])) cl.shift();   /* 去掉序号列 */
        var rec = {}, hitNum = false, mp = map;
        /* 纵向合并的首列在抽文时常常整格丢失，行少一格 → 列整体左移一格对位 */
        if (hc.length >= 2 && cl.length === hc.length - 1) {
          mp = {};
          Object.keys(map).forEach(function (k) { mp[k] = Math.max(0, map[k] - 1); });
        }
        if (hasMap) {
          Object.keys(mp).forEach(function (k) {
            var raw = cl[mp[k]];
            if (raw == null) return;
            rec[k] = clean(raw);
          });
        } else {
          keys.forEach(function (kk, idx) { if (cl[idx] != null) rec[kk.k] = clean(cl[idx]); });
        }
        /* 单位行（（m2）/（mm）/（m3）/ -- ）里的数字不是数 */
        Object.keys(rec).forEach(function (k) { if (k !== 'name' && isUnitOnly(rec[k])) rec[k] = ''; });
        Object.keys(rec).forEach(function (k) { if (k !== 'name' && /\d/.test(rec[k] || '')) hitNum = true; });
        /* 名称列取到数字时，退而取本行第一个纯文字格（如「雨水调蓄池」） */
        if (!rec.name || /\d/.test(rec.name)) {
          for (var ci = 0; ci < cl.length; ci++) {
            var tx = clean(cl[ci]);
            if (tx && !/\d/.test(tx) && /[\u4e00-\u9fa5]{2,20}/.test(tx) && !isUnitOnly(tx)) { rec.name = tx; break; }
          }
        }
        if (!hitNum) {
          if (cl.length === 1 && !/\d/.test(cl[0]) && /[\u4e00-\u9fa5]{2,20}/.test(cl[0])) pending = cl[0];
          if (!keys.some(function (kk) { return kk.k === 'size'; })) continue;
        }
        if ((!rec.name || /\d/.test(rec.name)) && pending) { rec.name = pending; pending = ''; }
        /* 分区号和水池名被抽成一格（「第一汇水分区雨水花园」）时只留设施名 */
        var nmCut = String(rec.name || '').replace(/^(?:第?[一二三四五六七八九十\d]+汇水分区|汇水分区[一二三四五六七八九十\d]*)\s*/, '');
        if (nmCut) rec.name = nmCut;
        /* 公式行（10×F×Φ×H/10000）里的数字不是数据 */
        function numCell(v) {
          var s = String(v == null ? '' : v);
          if (!s || isUnitOnly(s) || /[×÷=]/.test(s)) return null;
          return num(s);
        }
        var a = numCell(rec.area), cf = numCell(rec.coef), rn = numCell(rec.rain), ot = numCell(rec.out), sz = numCell(rec.size);
        if (a != null && (a <= 0 || a > 20000000)) a = null;
        if (cf != null && (cf < 0 || cf > 1.3)) cf = null;
        if (rn != null && (rn <= 0 || rn > 300)) rn = null;
        var numCnt = 0;
        cl.forEach(function (x) { if (numCell(x) != null) numCnt++; });
        /* 设施表：「规模 / 调蓄容积」一定在行末，且常和占地面积、设计参数排在同一行，
           列名对位不可靠，以本行最后一个数为准；末格是「-」「/」＝该设施不计调蓄容积 */
        if (hasSizeK) {
          var lastTok = clean(cl[cl.length - 1] || '');
          if (/^[-—–－\/]$/.test(lastTok)) sz = null;
          else { var lv = numCell(lastTok); if (lv != null) sz = lv; }
          if (numCnt < 2) continue;                       /* 表头碎行、栏目说明行 */
          if (a == null && sz == null) continue;          /* 只有占地面积的设施（调蓄容积记为「-」） */
        }
        /* 汇水区域表：表头写了「控制容量 / 外排」但列名没对上时，外排量取本行最后一个数
           （行内恰好 4 个数字：面积、径流系数、雨量、可控外排量） */
        if (ot == null && hasOutK && !hasSizeK && (hdrOut || numCnt === 4)) {
          for (var q2 = cl.length - 1; q2 > 0; q2--) {
            var ov = numCell(cl[q2]);
            if (ov != null) { ot = ov; break; }
          }
        }
        /* 调蓄设施表：文件只有「调蓄容积」一列时，设施可实现的控制量就是它的容积 */
        if (ot == null && sz != null) ot = sz;
        if (a == null && ot == null && sz == null) continue;
        rows.push({
          name: rec.name || '',
          _line: ln,
          vals: keys.map(function (kk) {
            if (kk.k === 'area') return a == null ? '' : r2(a);
            if (kk.k === 'rain') return rn == null ? '' : r2(rn);
            if (kk.k === 'coef') return cf == null ? '' : r2(cf);
            if (kk.k === 'out') return ot == null ? '' : r2(ot);
            if (kk.k === 'size') return sz == null ? '' : r2(sz);
            return rec.name || '';
          })
        });
      }
      return { rows: rows, total: total };
    }

    /* 表头不止一处（下垫面表、分区表都写面积和径流系数），按结构打分取最像的那一张 */
    var h8 = -1, h10 = -1, s8 = -99, s10 = -99;
    for (var li = 0; li < lines.length; li++) {
      var L = lines[li];
      /* 表头可能整行被抽成一格，不能按格数卡；靠「短、无句号、没有正文语气」区分段落 */
      if (/[。；]/.test(L) || L.length > 90) continue;
      if (/面积/.test(L) && /系数/.test(L) && /(?:汇水|区域|下垫面)/.test(L) && !/调蓄深度/.test(L)) {
        var v8 = 0;
        if (/设计降雨量|目标控制雨量|设计控制雨量|控制雨量|设计雨量/.test(L)) v8 += 3;
        if (/外排|排放|调蓄容积|控制容积|控制量/.test(L)) v8 += 3;
        if (/综合径流系数|径流系数/.test(L)) v8 += 2;
        if (/下垫面/.test(L)) v8 -= 3;
        if (v8 > s8) { s8 = v8; h8 = li; }
      }
      if (/(?:设施|措施|LID)/.test(L) && /(?:规模|容积|回用量|调蓄)/.test(L) && !/系数/.test(L)) {
        var v10 = 0;
        if (/容积|规模|回用量/.test(L)) v10 += 2;
        if (/设施类|设施类型|设施名称|LID类型/.test(L)) v10 += 2;
        if (/面积/.test(L)) v10 += 1;
        if (/调蓄深度/.test(L)) v10 += 1;
        if (/^表\s*\d|^图\s*\d|及其他|见表/.test(L)) v10 -= 3;   /* 「表 7-3 各汇水分区设施规模及调蓄容积」只是表题 */
        if (v10 > s10) { s10 = v10; h10 = li; }
      }
    }
    var t8 = h8 >= 0 ? readTable(h8, K8, /^(?:注[：:]|说明[：:]|图\s*\d|表\s*\d)|调蓄|回用设施|雨水调蓄/) : { rows: [], total: null };
    var t10 = h10 >= 0 ? readTable(h10, K10, /^(?:注[：:]|说明[：:]|图\s*\d|表\s*\d)/, true) : { rows: [], total: null };

    /* 汇水面积 / 外排量没在说明里写时，用表内数字兜底 */
    var areaSum = 0, outSum = 0;
    t8.rows.forEach(function (r) {
      var a = num(r.vals[K8.map(function (x) { return x.k; }).indexOf('area')]);
      if (a != null) areaSum += a;
    });
    t8.rows.forEach(function (r) {
      var o = num(r.vals[K8.map(function (x) { return x.k; }).indexOf('out')]);
      if (o != null) outSum += o;
    });
    if (area == null && areaSum > 0) { area = areaSum; areaLo = true; }
    if (outT == null) outT = (t8.total != null ? t8.total : (outSum > 0 ? Math.round(outSum * 100) / 100 : null));

    /* 写两张表：一行一行落在空行上，写满自动加行（插在合计行前面），同一行重复导入跳过 */
    function writeTable(bi, keys, rows) {
      var c = BY['8.2.2'], st = cs('8.2.2'), b = c && c.ev && c.ev[bi];
      if (!b || !rows.length) return 0;
      var n = 0;
      /* 数据行 = 合计行之前的行；合计行本身不参与填数，也不当锚点（新行插在合计行前面） */
      var seqData = function () {
        var all = tbSeq(b, bi, st, '8.2.2').filter(function (e) { return e.key !== 'H'; });
        var to = -1;
        all.forEach(function (e, i) { if (to < 0 && /合计|总计/.test(String((e.cells[0] || {}).v || ''))) to = i; });
        return (to >= 0 ? all.slice(0, to) : all);
      };
      var ridOf = function (e) { return (e.base != null) ? String(e.base) : String(e.id || e.key); };
      var keysNow = seqData().map(ridOf);
      var sigOf = function (key) {
        var out = [];
        for (var i = 0; i < keys.length; i++) {
          var v = st.ev['t' + bi + '_' + key + '_' + i + '_1'];
          out.push(v == null ? '' : String(v).trim());
        }
        return out.join('|');
      };
      var have = {};
      keysNow.forEach(function (k) { var g = sigOf(k).replace(/\|/g, ''); if (g) have[sigOf(k)] = 1; });
      rows.forEach(function (row) {
        var sig = row.vals.join('|');
        if (have[sig]) return;                       /* 这一行已经写过（重复导入 / 多文件同一行） */
        var target = null;
        for (var j = 0; j < keysNow.length; j++) {
          if (!sigOf(keysNow[j]).replace(/\|/g, '')) { target = keysNow[j]; break; }
        }
        if (!target) {
          /* 只填空格模式不自动加行，只填模板里原有的空行 */
          if (keep) return;
          var entsNow = seqData();
          var anchor = entsNow.length ? entsNow[entsNow.length - 1].key : '';
          if (!anchor) return;
          var nk = addTbRow('8.2.2', bi, anchor);
          if (!nk) return;
          keysNow.push(nk);
          target = nk;
        }
        for (var m = 0; m < keys.length; m++) {
          var wkk = 't' + bi + '_' + target + '_' + m + '_1';
          st.ev[wkk] = row.vals[m];
          if (row._line) recEvi(wkk, { s: 'doc', q: row._line, by: '从原文表格行识别（' + (bi === 8 ? '汇水区域径流系数及控制外排量计算表' : '雨水调蓄回用设施表') + '）' });
        }
        have[sig] = 1;
        n++;
      });
      return n;
    }
    var n8 = writeTable(8, K8, t8.rows);
    var n10 = writeTable(10, K10, t10.rows);

    /* 设施表没有合计行时，用各行累加 */
    var iOut10 = K10.map(function (x) { return x.k; }).indexOf('out');
    var sum10 = 0;
    t10.rows.forEach(function (r) { var o = num(r.vals[iOut10]); if (o != null) sum10 += o; });

    /* 总计可实现控制外排量 = 设施实际能控住的水量（调蓄回用设施表合计）；
       没有设施表时退回汇水区域表的合计。两张表是「目标/措施」和「实现」的关系，不能相加。 */
    var best10 = t10.total != null ? Math.round(t10.total * 100) / 100 : (sum10 > 0 ? Math.round(sum10 * 100) / 100 : null);
    var best8 = t8.total != null ? Math.round(t8.total * 100) / 100 : (outSum > 0 ? Math.round(outSum * 100) / 100 : null);
    var sumAll = best10 != null ? best10 : best8;

    if (rate != null) {
      set.m2_0 = r2(rate);
      recEvi('m2_0', { s: 'doc', by: '从文件识别年径流总量控制率 ' + r2(rate) + '%' });
      done.push('年径流总量控制率 ' + r2(rate) + '%');
    }
    else miss.push('年径流总量控制率');
    if (rain != null) {
      set.m3_0 = r2(rain);
      recEvi('m3_0', { s: 'doc', by: '从文件识别目标控制降雨量 ' + r2(rain) + ' mm' });
      done.push('目标控制降雨量 ' + r2(rain) + ' mm');
    }
    else miss.push('目标控制降雨量');
    if (area != null) {
      set.m4_0 = r2(area);
      recEvi('m4_0', { s: areaLo ? 'calc' : 'doc', by: areaLo ? '由汇水区域表各行面积累加得 ' + r2(area) + ' m2' : '从文件识别汇水总面积 ' + r2(area) + ' m2', dep: areaLo ? ['t8_0_1_1'] : [] });
      done.push('汇水总面积 ' + r2(area) + ' m2' + (areaLo ? '（表内面积累加）' : ''));
    }
    else miss.push('雨水汇水总面积');
    if (outT != null) {
      set.m5_0 = r2(outT);
      recEvi('m5_0', { s: t8.total != null ? 'doc' : 'calc', by: '目标控制外排量 ' + r2(outT) + ' m3' + (t8.total == null ? '（按汇水区域外排量累加）' : '（表内合计）') });
      done.push('目标控制外排量 ' + r2(outT) + ' m3');
    }
    else miss.push('目标控制外排量');
    if (n8) done.push('汇水区域表 ' + n8 + ' 行');
    else if (!t8.rows.length) miss.push('汇水区域径流系数及控制外排量计算表');
    if (n10) done.push('调蓄回用设施表 ' + n10 + ' 行');
    else if (!t10.rows.length) miss.push('雨水调蓄回用设施表');
    if (sumAll != null) {
      /* 合计格在每张表最后一格 */
      var st8 = cs('8.2.2'), c8 = BY['8.2.2'];
      [8, 10].forEach(function (bi) {
        var bb = c8.ev[bi];
        if (!bb) return;
        var sq = tbSeq(bb, bi, st8, '8.2.2').filter(function (e) { return e.key !== 'H'; });
        var lastE = null;
        sq.forEach(function (e) { if (!lastE && /合计|总计/.test(String((e.cells[0] || {}).v || ''))) lastE = e; });
        if (!lastE) return;
        /* 合计行的「值」格前面是跨列的标题格（表8 跨 4 列、表10 跨 2 列），
           格子键用的是渲染后的列号 + 跨列数，必须按 span 累加算出来 */
        var cellsT = lastE.cells || [], posT = 0, tgtCol = -1, tgtSp = 1;
        for (var jt = 0; jt < cellsT.length; jt++) {
          var spT = cellsT[jt].s || 1;
          if (jt > 0 && !cellsT[jt].hid) { tgtCol = posT; tgtSp = spT; break; }
          posT += spT;
        }
        if (tgtCol < 0) return;
        var v = (bi === 8) ? (t8.total != null ? t8.total : (outSum > 0 ? Math.round(outSum * 100) / 100 : null))
          : (t10.total != null ? t10.total : (sum10 > 0 ? Math.round(sum10 * 100) / 100 : null));
        if (v == null) return;
        var ridT = (lastE.base != null) ? String(lastE.base) : String(lastE.id || lastE.key);
        var kk = 't' + bi + '_' + ridT + '_' + tgtCol + '_' + tgtSp;
        var cur = st8.ev[kk];
        if (cur == null || cur === '') {
          st8.ev[kk] = r2(v);
          recEvi(kk, { s: 'calc', by: '按表内合计/外排量累加填入总计可实现控制外排量' });
        }
      });
      set.m11_0 = r2(sumAll);
      recEvi('m11_0', { s: 'calc', by: '按雨水调蓄回用设施表合计（无设施表时取汇水区域表）得总计可实现控制外排量 ' + r2(sumAll) + ' m3', dep: ['t10_0_2_1'] });
      done.push('总计可实现控制外排量 ' + r2(sumAll) + ' m3');
    } else miss.push('总计可实现控制外排量');

    var sc = null;
    if (rate != null || rateAct != null) {
      /* 评分看实际达到的控制率，文件里没写实际值时才用目标控制率兜底 */
      var scoreRate = rateAct != null ? rateAct : rate;
      sc = scoreRate >= 70 ? 10 : (scoreRate >= 55 ? 5 : 0);
      var st0 = cs('8.2.2');
      st0.s = st0.s || [];
      st0.s[0] = String(sc);
      st0.ql = 's'; st0.q = '';
      recEvi('s:0', { s: 'calc', by: (rateAct != null ? '实际控制率 ' : '控制率 ') + r2(scoreRate) + '% → 第 1 款 ' + sc + ' 分', dep: ['m2_0'] });
      done.push('得分：' + (rateAct != null ? '实际控制率 ' : '控制率 ') + r2(scoreRate) + '%' +
        (sc === 10 ? '（达到 70%，10 分）' : sc === 5 ? '（达到 55%，5 分）' : '（未达 55%，0 分）') +
        (rateAct != null && rate != null && r2(rate) !== r2(rateAct) ? '，目标控制率 ' + r2(rate) + '%' : ''));
    }

    return { done: done, miss: miss, skipped: [], side: '', hit: done.length, score: sc };
  }
    scope.rules822 = rules822;
  };
})();
