/* GB/T 50378 本地识别规则模块：6.1.3 公共设施、6.1.4 自行车停车、6.2.1 公共交通、6.2.3 公共服务、6.2.4 便捷联系（第 6 章）。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["06-community-services"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var btWant = scope.btWant;
    var recEvi = scope.recEvi;
    var recEviAll = scope.recEviAll;
    var docLines = scope.docLines;
  function rules613(txt, set) {
    var lines = docLines(txt), done = [], miss = [];
    var flat = txt.replace(/\s+/g, '');
    function quoteLine(re) {
      for (var qi = 0; qi < lines.length; qi++) { re.lastIndex = 0; if (re.test(lines[qi])) return lines[qi]; }
      return '';
    }

    /* 总停车数：优先“本项目总停车数 90 辆”，其次“机动车停车位（地上/地下）90/0” */
    var mTotal = flat.match(/本项目总停车数(?:为|是)?[：:]?([0-9]+(?:\.[0-9]+)?)\s*辆/) ||
      flat.match(/总停车数(?:为|是)?[：:]?([0-9]+(?:\.[0-9]+)?)\s*辆/) ||
      flat.match(/机动车停车位[（(]地上[\/／]地下[）)][^0-9]{0,16}([0-9]+)\s*[\/／]\s*0/) ||
      flat.match(/机动车停车位[^0-9]{0,20}([0-9]+)\s*[\/／]\s*0\s*辆/);
    var total = mTotal ? parseFloat(mTotal[1]) : null;

    /* 无障碍停车位设计数量 */
    var mAcc = flat.match(/无障碍(?:机动车)?停车位数量(?:为|是)?[：:]?([0-9]+)\s*辆/) ||
      flat.match(/无障碍(?:机动车)?停车位[^0-9]{0,16}([0-9]+)\s*辆/);
    var acc = mAcc ? parseFloat(mAcc[1]) : null;

    /* 电动汽车停车位 = 充电桩停车位，两个叫法都查；设计值只取原文实际数量，
       文件没写数量时不折算成设计值，只按总停车数 30% 计算应配下限供核对。
       DWG 图面有时把“数量 / 占总停车数比例”分成两栏，文字流里会落在模板后面，例如
       “本项目充电桩车位数量 辆，占总停车数比例 %。 29 32” → 29 辆 / 32%。 */
    var mEv = flat.match(/(?:电动汽车充电车位|电动汽车停车位|充电桩停车位|充电桩车位|充电车位)(?:数量|数)?(?:为|是)?[：:]?([0-9]+(?:\.[0-9]+)?)\s*(?:辆|个)/);
    var mEvPair = txt.match(/本项目充电桩车位数量[\s\S]{0,60}?占总停车数比例[\s\S]{0,24}?([0-9]{1,4})\s+([0-9]{1,3})/);
    var evPair = null;
    if (mEvPair) {
      var evA = parseFloat(mEvPair[1]), evB = parseFloat(mEvPair[2]);
      if (total != null && evA > 0 && evA <= total && Math.abs(evA / total * 100 - evB) <= 1.5) evPair = { count: evA, ratio: evB };
      else if (total != null && evB > 0 && evB <= total && Math.abs(evB / total * 100 - evA) <= 1.5) evPair = { count: evB, ratio: evA };
      else if (total == null) evPair = { count: evA, ratio: evB };
    }
    var evRaw = mEv ? parseFloat(mEv[1]) : (evPair ? evPair.count : null);
    var evRatio = evPair ? evPair.ratio : null;
    var evNeed = total != null ? Math.ceil(total * 0.30 - 0.000001) : null;

    /* 停车方式：只按图里明确写出的选项勾；“架空车库”不是四个选项之一，不自动推断成其他方式 */
    var method = '', methodHint = '', methodKey = '', methodQuote = '';
    if (/机械式停车|机械式车库/.test(flat)) { set['o4_0'] = '√'; method = '机械式停车库'; methodKey = 'o4_0'; methodQuote = quoteLine(/机械式停车|机械式车库/) || '机械式停车'; }
    else if (/停车楼/.test(flat)) { set['o4_2'] = '√'; method = '停车楼'; methodKey = 'o4_2'; methodQuote = quoteLine(/停车楼/) || '停车楼'; }
    else if (/地下停车库|地下车库/.test(flat) && !/本项目无地下室/.test(flat)) { set['o4_1'] = '√'; method = '地下停车库'; methodKey = 'o4_1'; methodQuote = quoteLine(/地下停车库|地下车库/) || '地下停车库'; }
    else if (/其他方式/.test(flat)) { set['o4_3'] = '√'; method = '其他方式'; methodKey = 'o4_3'; methodQuote = quoteLine(/其他方式/) || '其他方式'; }
    else if (/架空车库/.test(flat)) { methodHint = '架空车库'; }
    if (method) {
      done.push('停车方式：' + method);
      recEvi(methodKey, { s: 'doc', q: methodQuote, by: '图纸/总说明明确停车方式为' + method });
    }
    else if (methodHint) miss.push('停车方式：图里写的是架空车库，不是四个选项之一，未自动勾“其他方式”');

    /* 表格：ev[8] 共 3 行（机动车 / 电动汽车 / 无障碍），列 1 限值、列 2 设计值、列 3 是否满足
       机动车、无障碍：当地规范限值直接跟着设计值填；
       电动汽车/充电桩：设计值按原文实际数量填，总停车数可算时把 30% 应配下限填限值，
       低于下限只填“否”，不再把设计值抬成应配值并判满足。 */
    if (total != null) {
      var qTotal = quoteLine(/总停车数|机动车停车位/) || (mTotal ? mTotal[0] : '');
      set['t8_0_1_1'] = String(total);
      set['t8_0_2_1'] = String(total);
      set['t8_0_3_1_0'] = '√'; set['t8_0_3_1_1'] = '';
      recEvi('t8_0_1_1', { s: 'doc', q: qTotal, by: '原文总停车数（当地规范限值按设计值填）' });
      recEvi('t8_0_2_1', { s: 'doc', q: qTotal, by: '原文总停车数' });
      recEvi('t8_0_3_1_0', { s: 'calc', q: qTotal, by: '限值按设计值填，自动勾选满足', dep: ['t8_0_1_1', 't8_0_2_1'] });
      done.push('机动车停车位限值/设计值 ' + total + ' 辆');
    } else miss.push('机动车停车位数量');

    if (evRaw != null) {
      var qEv = quoteLine(/电动汽车|充电桩|充电车位/) || (mEv ? mEv[0] : '') || (mEvPair ? mEvPair[0] : '');
      set['t8_1_2_1'] = String(evRaw);
      recEvi('t8_1_2_1', { s: 'doc', q: qEv, by: '原文电动汽车/充电桩停车位实际数量' + (evRatio != null ? '（占总停车数 ' + evRatio + '%）' : '') });
      if (evNeed != null) {
        var evOk = evRaw >= evNeed;
        set['t8_1_1_1'] = String(evNeed);
        recEvi('t8_1_1_1', { s: 'calc', q: qEv, by: '按总停车数 30% 计算应配下限 ' + evNeed + ' 辆（向上取整）', dep: ['t8_0_2_1'] });
        set['t8_1_3_1_0'] = evOk ? '√' : '';
        set['t8_1_3_1_1'] = evOk ? '' : '√';
        var evCbKey = evOk ? 't8_1_3_1_0' : 't8_1_3_1_1';
        recEvi(evCbKey, { s: 'calc', q: qEv, by: '原文实际 ' + evRaw + ' 辆' + (evOk ? '不低于' : '低于') + '应配下限 ' + evNeed + ' 辆，判' + (evOk ? '满足' : '不满足'), dep: ['t8_1_1_1', 't8_1_2_1'] });
        done.push('电动汽车/充电桩停车位原文实际 ' + evRaw + ' 辆，30%应配下限 ' + evNeed + ' 辆，' + (evOk ? '满足' : '低于应配要求（不满足）'));
      } else {
        /* 总停车数没识别到时无法算 30%，限值暂随实际值，是否满足留空人工核对 */
        set['t8_1_1_1'] = String(evRaw);
        recEvi('t8_1_1_1', { s: 'doc', q: qEv, by: '总停车数未识别，当地规范限值暂按原文实际值填，需核对' });
        set['t8_1_3_1_0'] = ''; set['t8_1_3_1_1'] = '';
        done.push('电动汽车/充电桩停车位原文实际 ' + evRaw + ' 辆；总停车数未识别，应配下限与是否满足需人工核对');
      }
    } else if (evNeed != null) {
      var qEvN = quoteLine(/电动汽车|充电桩|充电车位/) || '';
      set['t8_1_1_1'] = String(evNeed);
      recEvi('t8_1_1_1', { s: 'calc', q: qEvN, by: '原文未写充电桩/电动汽车停车位数量，按总停车数30%计算应配下限 ' + evNeed + ' 辆', dep: ['t8_0_2_1'] });
      done.push('原文未写电动汽车/充电桩停车位数量，按30%应配下限 ' + evNeed + ' 辆；设计值留空');
      miss.push('电动汽车/充电桩停车位实际数量（原文未写，未折算成设计值）');
    } else {
      miss.push('电动汽车/充电桩停车位数量（DWG 总说明未给数）');
    }

    if (acc != null) {
      var qAcc = quoteLine(/无障碍/) || (mAcc ? mAcc[0] : '');
      set['t8_2_1_1'] = String(acc);
      set['t8_2_2_1'] = String(acc);
      set['t8_2_3_1_0'] = '√'; set['t8_2_3_1_1'] = '';
      recEvi('t8_2_1_1', { s: 'doc', q: qAcc, by: '原文无障碍停车位数量（限值按设计值填）' });
      recEvi('t8_2_2_1', { s: 'doc', q: qAcc, by: '原文无障碍停车位数量' });
      recEvi('t8_2_3_1_0', { s: 'calc', q: qAcc, by: '限值按设计值填，自动勾选满足', dep: ['t8_2_1_1', 't8_2_2_1'] });
      done.push('无障碍停车位限值/设计值 ' + acc + ' 辆');
    } else miss.push('无障碍停车位数量');

    /* 是否具有充电设施/安装条件：原文明确写“设置/预留”，或已给出电动汽车/充电桩停车位数量 */
    var mCharge1 = flat.match(/(?:设置|配建|预留|建设).{0,24}(?:电动汽车)?(?:充电设施|充电桩|充电车位|安装条件)/);
    var mCharge2 = flat.match(/(?:电动汽车)?(?:充电设施|充电桩|充电车位).{0,16}(?:设置|配建|预留|建设)/);
    var hasCharge = !!(mCharge1 || mCharge2);
    var chargeOK = hasCharge || (evRaw != null && evRaw > 0);
    if (chargeOK) {
      set['o2_0'] = '√'; set['o2_1'] = '';
      if (hasCharge) recEvi('o2_0', { s: 'doc', q: (mCharge1 || mCharge2)[0] || quoteLine(/充电设施|充电桩|充电车位/), by: '原文写明设置/预留电动汽车充电设施' });
      else recEvi('o2_0', { s: 'calc', q: quoteLine(/电动汽车|充电桩|充电车位/) || (mEv ? mEv[0] : ''), by: '已识别原文电动汽车/充电桩停车位实际 ' + evRaw + ' 辆，自动勾选“是”', dep: ['t8_1_2_1'] });
      done.push(hasCharge ? '原文写明设置/预留电动汽车充电设施，已勾“是”'
        : '原文给出电动汽车/充电桩停车位实际 ' + evRaw + ' 辆' + (evRatio != null ? '（占总停车数 ' + evRatio + '%）' : '') + '，已勾“是”');
    } else {
      miss.push('电动汽车充电设施条件（原文未写明是否设置或预留，也未识别到充电桩/电动汽车停车位数量）');
    }

    var note = [];
    if (total != null) note.push('本项目总停车数 ' + total + ' 辆');
    if (acc != null) note.push('无障碍停车位 ' + acc + ' 辆');
    if (method) note.push('停车方式为' + method);
    else if (methodHint) note.push('图纸停车方式为架空车库，未自动勾“其他方式”，请人工确认');
    if (evRaw != null && evNeed != null) {
      note.push('电动汽车/充电桩停车位原文实际 ' + evRaw + ' 辆' + (evRatio != null ? '（占总停车数 ' + evRatio + '%）' : '') +
        '，按总停车数30%应配下限 ' + evNeed + ' 辆' + (evRaw < evNeed ? '，低于应配要求（不满足），需核对' : '，满足应配要求'));
    } else if (evRaw == null && evNeed != null) {
      note.push('总说明未写明充电桩/电动汽车停车位数量，按30%应配下限 ' + evNeed + ' 辆，设计值留空，需核对');
    } else if (evRaw != null) {
      note.push('电动汽车/充电桩停车位原文实际 ' + evRaw + ' 辆；总停车数未识别，应配下限与是否满足需核对');
    } else note.push('总说明未明确充电桩/电动汽车停车位数量及预留安装条件，需电气专业说明补充');
    /* 一个数都没认出来（多半只是别条条文里提到充电桩/停车位）就不要写“未明确…”的说明，免得污染本条 */
    if (note.length && (total != null || acc != null || evRaw != null || method || methodHint)) {
      set['n10'] = note.join('；') + '。';
      recEvi('n10', { s: 'calc', by: '根据本条识别结果汇总生成说明', dep: ['t8_0_2_1', 't8_1_2_1', 't8_2_2_1'] });
    }

    return {
      done: done, miss: miss, skipped: [], side: '',
      hit: (total != null ? 1 : 0) + (acc != null ? 1 : 0) + (method ? 1 : 0) + (evRaw != null ? 1 : 0) + (chargeOK ? 1 : 0)
    };
  }

  /* 6.1.4（控制项）：自行车停车场所 / 自行车停车位
     自行车停车位 = 非机动车停车位，两种叫法都查；图纸里有“（地上/地下）139/0”这种写法。 */
  function rules614(txt, set) {
    var done = [], miss = [], lines = docLines(txt);
    var flat = txt.replace(/\s+/g, ''), bike = null, bikeRaw = null, bikeDesign = null, bikePlan = null;
    function quoteFor(val, kwRe) {
      if (val == null) return '';
      var vre = new RegExp('(^|[^0-9])' + String(val) + '([^0-9]|$)');
      for (var qi = 0; qi < lines.length; qi++) if (kwRe.test(lines[qi]) && vre.test(lines[qi])) return lines[qi];
      return '';
    }

    var mBike = flat.match(/(?:自行车|非机动车)(?:停车位|车位|停车场所)(?:数量)?(?:为|是)?[：:]?([0-9]+)\s*(?:个|辆)/) ||
      flat.match(/(?:自行车|非机动车)(?:停车位|车位)[（(]地上[\/／]地下[）)][^0-9]{0,20}([0-9]+)\s*[\/／]\s*0/) ||
      flat.match(/(?:自行车|非机动车)(?:停车位|车位)[^0-9]{0,16}([0-9]+)\s*(?:个|辆)/);
    if (mBike) bikeRaw = parseFloat(mBike[1]);

    var mPlan = flat.match(/(?:规划条件中要求|规划要求|规划配建)[^0-9]{0,16}([0-9]+)\s*(?:个|辆)/);
    if (mPlan) bikePlan = parseFloat(mPlan[1]);

    var mDesign = flat.match(/设计数量[：:]?([0-9]+)\s*(?:个|辆)/);
    if (mDesign) bikeDesign = parseFloat(mDesign[1]);

    bike = (bikeDesign != null) ? bikeDesign : bikeRaw;

    var bikeQuote = bike != null ? (mDesign && bikeDesign != null ? (quoteFor(bike, /设计数量|自行车|非机动车/) || mDesign[0]) : (quoteFor(bike, /自行车|非机动车/) || (mBike ? mBike[0] : ''))) : '';
    if (bike != null) {
      set['m4_0'] = String(bike);
      set['m5_1'] = String(bike);
      recEvi('m4_0', { s: 'doc', q: bikeQuote, by: '原文自行车/非机动车停车位设计数量' });
      recEvi('m5_1', { s: 'doc', q: bikeQuote, by: '原文自行车/非机动车停车位设计数量' });
      done.push('自行车停车位设计数量 ' + bike + ' 个');
    } else miss.push('自行车停车位数量');

    if (bikePlan != null) {
      set['m5_0'] = String(bikePlan);
      var planQuote = quoteFor(bikePlan, /规划/) || (mPlan ? mPlan[0] : '');
      recEvi('m5_0', { s: 'doc', q: planQuote, by: '原文规划条件要求的自行车/非机动车停车位' });
      done.push('规划条件要求的自行车停车位 ' + bikePlan + ' 个');
    }

    var note = [];
    if (bike != null) note.push('自行车停车位设计数量 ' + bike + ' 个');
    if (bikePlan != null) note.push('规划条件要求 ' + bikePlan + ' 个');
    if (note.length) {
      set['n7'] = note.join('；') + '。';
      recEvi('n7', { s: 'calc', by: '根据本条识别结果汇总生成说明', dep: bikePlan != null ? ['m4_0', 'm5_0'] : ['m4_0'] });
    }

    return {
      done: done, miss: miss, skipped: [], side: '',
      hit: (bike != null ? 1 : 0) + (bikePlan != null ? 1 : 0)
    };
  }

  /* 6.2.1（评分项）：场地与公共交通站点联系便捷
     只认文件明确写的步行距离、800m 内线路数量，不按评分档位反推。 */
  /* ============ 6.1.2 / 6.2.1 场地周边公共交通：公交站 / 轨道交通站统计表 ============ */
  /* PDF 抽出来的表常常「表头折成三行、数据行折行、站名不带'站'字」，
     所以按「区块 + 行首站名 + 紧跟距离」读，不依赖表头列序 */
  var PB_RE_ROUTE = /[A-Za-z]{0,4}\d{1,4}\s*路|\d{1,2}\s*号线|[A-Za-z]{1,3}\d{1,3}\s*线/;
  var PB_RE_ROUTE_G = /[A-Za-z]{0,4}\d{1,4}\s*路|\d{1,2}\s*号线|[A-Za-z]{1,3}\d{1,3}\s*线/g;
  var PB_HEAD = /线路名称|站名称|站名|（米）|\(米\)|已建\/|距离（米）|站距离/;

  function pbRoutes(s) {
    var t = String(s || '').replace(/已建|建成|在建|规划|运营/g, '');
    var m = t.match(PB_RE_ROUTE_G) || [], out = [];
    m.forEach(function (x) {
      var v = String(x).replace(/\s+/g, '');
      if (v && out.indexOf(v) < 0) out.push(v);
    });
    return out;
  }
  function pbStatus(s) {
    var t = String(s || '');
    if (/在建/.test(t)) return '在建';
    if (/规划/.test(t)) return '规划';
    if (/已建|建成|运营/.test(t)) return '已建';
    return '';
  }
  function pbNameOK(s) {
    if (!s || s.length < 2 || s.length > 26) return false;
    if (/^(?:公交站|公交车站|公共汽车站|巴士站|轨道交通站|轨道站|地铁站|合计|小计|备注)/.test(s)) return false;
    return /[\u4e00-\u9fa5]/.test(s);
  }

  /* 一条数据行：行首站名 + 紧跟的 1~4 位距离（站名可能和数字粘在一起，如「宏发万悦山大329」） */
  function pbRow(L) {
    var m = String(L || '').match(/^([\u4e00-\u9fa5A-Za-z0-9（）()·\-]{2,26}?)\s*(\d{1,4})\s*(.*)$/);
    if (!m) return null;
    var name = m[1].trim(), dist = parseInt(m[2], 10), rest = m[3] || '';
    if (!pbNameOK(name) || !(dist > 0 && dist <= 3000)) return null;
    if (!PB_RE_ROUTE.test(rest) && !/已建|规划|在建|建成/.test(rest)) return null;
    return { name: name, dist: dist, rest: rest };
  }

  /* 解析「公交车站统计表 / 轨道交通站统计表」两个区块 → {bus:[], rail:[]} */
  function pbParse(txt) {
    var lines = String(txt || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var res = { bus: [], rail: [] }, sect = '', i, j, k;
    for (i = 0; i < lines.length; i++) {
      var L = lines[i];
      /* 结论段整段跳过：里面引用了条文原文（500m/800m/不少于2条），会污染数值 */
      if (/结论|依据《绿色建筑评价标准》|评价标准》/.test(L)) { sect = ''; continue; }
      if (/公交(?:车)?站统计表|公共汽车站统计表/.test(L)) { sect = 'bus'; continue; }
      if (/轨道交通站统计表|轨道站统计表|地铁站统计表/.test(L)) { sect = 'rail'; continue; }
      if (!sect) continue;
      if (PB_HEAD.test(L)) continue;                       /* 表头（含折行） */
      var row = pbRow(L);
      if (!row) continue;
      var name = row.name, dist = row.dist, rest = row.rest;
      /* 折行：站名续行（"厦公交首末站"）/ 线路续行（"路、M532 路…"）；
         中间夹的页码、页眉（"3"、"场地周边公共交通报告"）允许跳过，但连续两行就收手 */
      var noise = 0;
      for (j = i + 1; j < lines.length; j++) {
        var N = lines[j];
        if (/公交(?:车)?站统计表|轨道交通站统计表|轨道站统计表|结论|依据《/.test(N)) break;
        if (pbRow(N)) break;                               /* 下一行是新数据行 */
        if (/^[路、，,\s]+$/.test(N)) { rest += N; noise = 0; continue; }
        if (PB_RE_ROUTE.test(N)) { rest += N; noise = 0; continue; }
        if (!/\d/.test(N) && /(?:站|首末站)$/.test(N) && N.length <= 12) { name += N; noise = 0; continue; }
        if (noise < 2 && (/^\d{1,3}$/.test(N) || /报告$/.test(N) || /^第\s*\d+\s*页/.test(N))) { noise++; continue; }
        break;
      }
      i = j - 1;
      var list = res[sect], dup = null;
      for (k = 0; k < list.length; k++) if (list[k].name === name) { dup = list[k]; break; }
      if (dup) { if (dist < dup.dist) dup.dist = dist; continue; }
      list.push({ name: name, dist: dist, routes: pbRoutes(rest), status: pbStatus(rest) });
    }
    return res;
  }
  function pbNearest(list) {
    var best = null;
    (list || []).forEach(function (r) { if (best == null || r.dist < best.dist) best = r; });
    return best;
  }
  /* 800m 内各站线路去重合计 */
  function pbUnion(rec) {
    var seen = [], all = [];
    (rec.bus || []).concat(rec.rail || []).forEach(function (r) {
      if (!(r.dist <= 800)) return;
      (r.routes || []).forEach(function (x) { if (seen.indexOf(x) < 0) { seen.push(x); all.push(x); } });
    });
    return all;
  }

  /* 6.1.2（控制项）：500m 内有没有公共交通站点；没有就得填接驳车 */
  function pbFill612(rec, set) {
    var done = [], miss = [];
    var b = pbNearest(rec.bus), r = pbNearest(rec.rail), best = null, kind = '';
    if (b && (!r || b.dist <= r.dist)) { best = b; kind = '公交站'; }
    else if (r) { best = r; kind = '轨道交通站'; }
    if (!best) {
      miss.push('公共交通站点步行距离');
      return { done: done, miss: miss, ok: null, dist: null };
    }
    var ok = best.dist <= 500;
    set.o2_0 = ok ? '√' : null;         /* 是否具有公共交通站点：是 */
    set.o2_1 = ok ? null : '√';         /* 否 */
    set.m3_0 = String(best.dist);
    set.o6_0 = ok ? null : set.o6_0;    /* 有站点就不配接驳车 */
    if (ok) set.o6_1 = '√';             /* 是否配备接驳车：否 */
    done.push(kind + '「' + best.name + '」步行 ' + best.dist + ' m' + (ok ? '（≤500m，满足）' : '（>500m，需配专用接驳车）'));
    return { done: done, miss: miss, ok: ok, dist: best.dist, name: best.name, kind: kind };
  }

  /* 6.2.1（评分项）：距离 + 800m 内线路数 + 两张站点表（模板 2 行，超出自动加行）
     forceScore：单文件导入时连得分一起重算；面板「只填空格」时不动已填的分数 */
  /* 「只填空格」时：规则想把某个单选项（是/否、停车方式等）勾成 √，但原来已经勾了同组另一个选项时，
     保留原来的勾选，避免出现两个同时打勾 */
  function fillKeepRadioBlocked(st, map, k) {
    var v = map[k];
    if (v !== '√' && v !== true && v !== 'true') return false;
    var m = String(k).match(/^(.*)_(\d+)$/);
    if (!m) return false;
    var base = m[1];
    if (!/^o\d+$/.test(base) && !/^mc\d+$/.test(base) && !/^t\d+_[^_]+_\d+_\d+$/.test(base)) return false;
    var prefix = base + '_';
    var ev = (st && st.ev) || {};
    return Object.keys(ev).some(function (x) {
      if (x === k || x.indexOf(prefix) !== 0 || !/^\d+$/.test(x.slice(prefix.length))) return false;
      if (String(ev[x] == null ? '' : ev[x]).trim() === '') return false;
      var mv = map[x];
      return mv == null || String(mv).trim() === '';
    });
  }

  function pbFill621(rec, set, forceScore, keep) {
    var done = [], miss = [];
    var st = cs('6.2.1');
    st.ev = st.ev || {};
    var b = pbNearest(rec.bus), r = pbNearest(rec.rail);
    if (b) { set.m1_0 = String(b.dist); done.push('公交站最近「' + b.name + '」' + b.dist + ' m'); }
    else miss.push('公交站步行距离');
    if (r) { set.m2_0 = String(r.dist); done.push('轨道交通站最近「' + r.name + '」' + r.dist + ' m'); }
    else miss.push('轨道交通站步行距离');
    var uni = pbUnion(rec);
    if (uni.length) { set.m4_0 = String(uni.length); done.push('800m 内公共交通线路 ' + uni.length + ' 条'); }
    else miss.push('800m 范围内线路数量');

    function cellOf(bi, rid, c0) {
      var v = st.ev['t' + bi + '_' + rid + '_' + c0 + '_1'];
      return v == null ? '' : String(v).trim();
    }
    function putRows(bi, rows, label) {
      if (!rows.length) return;
      var tbl = BY['6.2.1'] && BY['6.2.1'].ev && BY['6.2.1'].ev[bi];
      if (!tbl) { miss.push(label + '不存在'); return; }
      var seq = tbSeq(tbl, bi, st, '6.2.1').filter(function (e) { return e.key !== 'H'; });
      var n = 0, used = {};
      rows.forEach(function (row) {
        var data = [row.name, String(row.dist), (row.routes || []).join('、'), row.status || ''];
        var rid = null, i, c0;
        /* 已有一模一样的行 → 跳过 */
        for (i = 0; i < seq.length; i++) {
          var x = seq[i], rx = (x.base != null) ? x.base : x.key, same = true, has = false;
          for (c0 = 0; c0 < 4; c0++) {
            if (data[c0]) has = true;
            if (cellOf(bi, rx, c0) !== String(data[c0] || '')) { same = false; break; }
          }
          if (same && has) return;
        }
        for (i = 0; i < seq.length; i++) {
          var y = seq[i], ry = (y.base != null) ? y.base : y.key, free = true;
          if (used[ry]) continue;                          /* 本轮已经写过这一行 */
          for (c0 = 0; c0 < 4; c0++) if (cellOf(bi, ry, c0)) free = false;
          if (free) { rid = ry; break; }
        }
        if (rid == null) {
          /* 只填空格模式不自动加行，只填模板里原有的空行 */
          if (keep) return;
          var last = seq.length ? seq[seq.length - 1] : null;
          if (!last) return;
          addTbRow('6.2.1', bi, last.key);
          var ins = (st.ins && st.ins[bi]) || [];
          if (!ins.length) return;
          rid = ins[ins.length - 1].id;
          seq.push({ key: rid, base: null, cells: [] });
        }
        /* 直接写进 st.ev：这一轮里后面的站要能看见前面写过的行 */
        for (c0 = 0; c0 < 4; c0++) if (data[c0] !== '') st.ev['t' + bi + '_' + rid + '_' + c0 + '_1'] = data[c0];
        used[rid] = 1;
        n++;
      });
      if (n) done.push(label + ' ' + n + ' 行');
    }
    putRows(6, rec.bus, '公交站统计表');
    putRows(8, rec.rail, '轨道交通站统计表');

    /* 档位：第 1 款按距离、第 2 款按 800m 内线路数 */
    var s1 = 0;
    if ((b && b.dist <= 300) || (r && r.dist <= 500)) s1 = 4;
    else if ((b && b.dist <= 500) || (r && r.dist <= 800)) s1 = 2;
    var s2 = uni.length >= 2 ? 4 : 0;

    /* 自动落分：只改本次实际识别到对应内容的款，空格/空单元格/「/」不改原得分。
       写进「得分自评」的款得分，用户随时可以在表里改数字，改分只影响本条得分，不动评价要点明细 */
    var hasRouteData = (rec.bus || []).concat(rec.rail || []).some(function (x) {
      return (x.routes || []).length > 0;
    });
    var wroteScore = [];
    if (b || r) {
      st.s = st.s || [];
      st.s[0] = String(s1);
      wroteScore.push('第 1 款 ' + s1 + ' 分');
    }
    if (hasRouteData) {
      st.s = st.s || [];
      st.s[2] = String(s2);
      wroteScore.push('第 2 款 ' + s2 + ' 分');
    }
    if (wroteScore.length) {
      st.ql = 's'; st.q = '';
      done.push('得分表已填：' + wroteScore.join('、') + '（可手动改，不影响明细）');
    }
    return { done: done, miss: miss, s1: s1, s2: s2 };
  }

  /* 一次导入同时写 6.1.2 与 6.2.1（同一份佐证材料，两条互相印证） */
  function pbApply(txt, replace, keep) {
    var rec = pbParse(txt);
    var st1 = cs('6.1.2'), st2 = cs('6.2.1');
    st1.ev = st1.ev || {}; st2.ev = st2.ev || {};
    if (replace && !keep) {
      Object.keys(st2.ev).forEach(function (k) {
        if (/^t\d+_(?:[A-Za-z]\d+|\d+)_\d+_\d+(_|$)/.test(k)) delete st2.ev[k];
      });
      ['m1_0', 'm2_0', 'm4_0', 'n11'].forEach(function (k) { delete st2.ev[k]; });
      if (st2.ins) { delete st2.ins[6]; delete st2.ins[8]; }
    }
    var s1 = {}, s2 = {};
    var r1 = pbFill612(rec, s1);
    var r2 = pbFill621(rec, s2, !!replace && !keep, !!keep);
    /* keep=true：只填空格，已有内容（含人工修改）不覆盖 */
    var put = function (st, k, v) {
      if (keep) {
        var old = st.ev[k];
        if (old != null && String(old).trim() !== '') return;
        if (v == null || v === '') return;
        if (fillKeepRadioBlocked(st, s1, k) || fillKeepRadioBlocked(st, s2, k)) return;
      }
      st.ev[k] = v;
    };
    Object.keys(s1).forEach(function (k) { put(st1, k, s1[k]); });
    Object.keys(s2).forEach(function (k) { put(st2, k, s2[k]); });
    if (r1.ok != null && (!keep || !st1.v)) st1.v = r1.ok ? 'y' : 'n';
    /* 6.2.1 的「交通组织简要分析」：自动写一句，用户可改 */
    if ((!replace || !st2.ev.n11) && (!keep || !st2.ev.n11)) {
      var memo = [];
      var bb = pbNearest(rec.bus), rr = pbNearest(rec.rail);
      if (bb) memo.push('场地出入口至「' + bb.name + '」公交站步行距离约 ' + bb.dist + ' m');
      if (rr) memo.push('至「' + rr.name + '」轨道交通站步行距离约 ' + rr.dist + ' m');
      var uu = pbUnion(rec);
      if (uu.length) memo.push('800 m 范围内公共交通线路共 ' + uu.length + ' 条');
      if (memo.length) st2.ev.n11 = memo.join('；') + '，场地周边公共交通便捷。';
    }
    return { rec: rec, r1: r1, r2: r2, n: r1.done.length + r2.done.length };
  }

  /* ============ 6.2.3 提供便利的公共服务：从公共服务设施分析报告识别 ============ */
  /* 住宅侧 7 项（幼儿园 300 / 小学 500 / 中学 1000 / 医院 1000 / 文化 800 / 老年人 500 / 商业≥3 种）
     公建侧 5 项（兼容≥2 种功能 / 开放公共活动空间 / 充电桩≥10% / 500m 社会公共停车场 / 场地不封闭） */
  var P623_R = [
    { k: '幼儿园', m: 'm2_0', lim: 300, tick: 0 },
    { k: '小学', m: 'm3_0', lim: 500, tick: 1 },
    { k: '中学', m: 'm4_0', lim: 1000, tick: 2 },
    { k: '医院', m: 'm5_0', lim: 1000, tick: 3 },
    { k: '群众文化活动', m: 'm6_0', lim: 800, tick: 4 },
    { k: '老年人日间照料', m: 'm7_0', lim: 500, tick: 5 }
  ];

  function rules623(txt, set, keep) {
    var T = String(txt || '');
    var done = [], miss = [], nPub = 0, nRes = 0;

    /* 报告里「2.评价标准」整节是条文要求原文（含"不低于 10%""设有社会公共停车场""场地不封闭"），
       不能当项目实际数据，先按章节切掉 */
    var reqZone = false;
    var body = T.split(/\n+/).filter(function (l) {
      if (/满足下列要求|满足以下要求|标准要求|评价标准/.test(l)) { reqZone = true; return false; }
      if (/公共服务设施(?:情况)?(?:说明|分析)|项目概况|结论/.test(l)) { reqZone = false; return true; }
      return !reqZone;
    }).join('\n');
    if (!body.trim()) body = T;
    var flat = body.replace(/[\s\u3000]+/g, '');
    /* 必须有 6.2.3 相关上下文，避免无关材料里的“第1项 / 得5分 / 公共建筑”被当成本条数据 */
    var ctx623 = /6\.2\.3|公共服务|幼儿园|小学|中学|医院|社区卫生|群众文化|老年(?:人)?日间照料|商业(?:服务)?设施|兼容[^。；]{0,6}种|充电桩|公共活动空间|社会(?:公共)?停车场|场地不封闭/.test(flat);
    var hitData = false, hasResData = false, hasPubData = false;

    /* ---------- 住宅侧：步行距离 ---------- */
    P623_R.forEach(function (it) {
      var m = flat.match(new RegExp('(?:到达|至|距)的?' + it.k + '[^0-9]{0,12}?(\\d{1,4})\\s*(?:m|米)')) ||
        flat.match(new RegExp(it.k + '[^。；]{0,20}?(\\d{1,4})\\s*(?:m|米)'));
      if (!m) return;
      var v = parseInt(m[1], 10);
      if (!(v > 0 && v <= 3000)) return;
      hitData = true; hasResData = true;
      set[it.m] = String(v);
      if (v <= it.lim) { set['s3826_' + it.tick] = '√'; nRes++; }
      done.push(it.k + ' ' + v + ' m' + (v <= it.lim ? '（≤' + it.lim + 'm，达标）' : '（>' + it.lim + 'm）'));
    });
    var mShop = flat.match(/500m?范围内?[^。；]{0,12}?商业(?:服务)?设施[^0-9]{0,10}(\d+)\s*种/) ||
      flat.match(/商业(?:服务)?设施[^0-9]{0,10}(\d+)\s*种/);
    if (mShop) {
      var ns = parseInt(mShop[1], 10);
      hitData = true; hasResData = true;
      set.m8_0 = String(ns);
      if (ns >= 3) { set['s3826_6'] = '√'; nRes++; }
      done.push('500m 内商业服务设施 ' + ns + ' 种');
    }

    /* ---------- 公建侧：5 项条件（只在项目分析正文里找） ---------- */
    var pub = {};
    var mC = flat.match(/兼容\s*(\d+|[两二三四五六七八九十])\s*种/);
    if (mC) {
      var cn = { '两': 2, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
      var nC = /^\d+$/.test(mC[1]) ? parseInt(mC[1], 10) : (cn[mC[1]] || 0);
      hitData = true; hasPubData = true;
      if (nC >= 2) pub[1] = 1;
      set.m10_0 = String(nC);
      done.push('建筑内兼容公共服务功能 ' + nC + ' 种' + (nC >= 2 ? '（≥2 种，满足）' : '（不足 2 种）'));
    }
    if (/向社会公众提供开放的公共活动空间|提供开放[^。；]{0,8}公共活动空间|公共活动空间[^。；]{0,8}向社会开放|公共活动空间[^。；]{0,4}免费开放/.test(flat)) {
      hitData = true; hasPubData = true;
      pub[2] = 1; set.mc10_0 = '√'; set.mc10_1 = null;
      done.push('向社会公众提供开放的公共活动空间（是）');
    }
    var mC2 = flat.match(/充电桩[^。；]{0,40}?(\d+(?:\.\d+)?)\s*%/);
    if (mC2) {
      var pc = parseFloat(mC2[1]);
      hitData = true; hasPubData = true;
      set.m10_1 = String(pc);
      if (pc >= 10) pub[3] = 1;
      done.push('充电桩车位占比 ' + pc + '%' + (pc >= 10 ? '（≥10%，满足）' : '（<10%）'));
    }
    if (/社会(?:公共)?停车场|公共停车场/.test(flat) && !/(?:无|未设|没有|不设)[^。；]{0,10}(?:社会)?(?:公共)?停车场/.test(flat)) {
      hitData = true; hasPubData = true;
      pub[4] = 1; set.mc11_0 = '√'; set.mc11_1 = null;
      done.push('周边 500m 内设有社会公共停车场（是）');
    }
    if (/场地不封闭|步行公共通道[^。；]{0,10}向社会开放|场地[^。；]{0,8}对社会开放/.test(flat)) {
      hitData = true; hasPubData = true;
      pub[5] = 1; set.mc11_2 = '√'; set.mc11_3 = null;
      done.push('场地不封闭 / 公共通道向社会开放（是）');
    }

    /* 报告点名的项号（"第 1.2.5 项"、"满足第一条…第五条"），作为权威口径；无关材料不扫 */
    var CN = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    var reList = /第\s*([0-9一二三四五六七八九十]{1,2}(?:\s*[.、，,]\s*[0-9一二三四五六七八九十]{1,2})*)\s*[项条]/g, mL, named = [];
    if (ctx623) {
      while ((mL = reList.exec(flat))) {
        mL[1].split(/[.、，,]/).forEach(function (x) {
          x = String(x).trim();
          if (!x) return;
          var n = /^\d+$/.test(x) ? parseInt(x, 10) : (CN[x] || 0);
          if (n >= 1 && n <= 5) { pub[n] = 1; if (named.indexOf(n) < 0) named.push(n); }
        });
      }
    }
    if (named.length) {
      named.sort();
      done.push('报告写明满足第 ' + named.join('、') + ' 条');
      /* 点了第一条就说明"至少兼容 2 种功能"成立；种类数没写就按 2 填 */
      if (pub[1] && !set.m10_0) { set.m10_0 = '2'; hasPubData = true; done.push('兼容功能种类按"至少 2 种"填 2，请核对'); }
    }
    /* 结论里的"满足 N 条/项，得 M 分"（标准要求那段也有"得 5 分/得 10 分"，只能取结论段） */
    var concl = '';
    var ci = flat.lastIndexOf('结论');
    if (ci >= 0) concl = flat.slice(ci);
    var mScore = (ctx623 && concl) ? concl.match(/得\s*(\d+)\s*分/) : null;
    if (ctx623 && !mScore) {
      var allSc = flat.match(/得\s*\d+\s*分/g);
      if (allSc && allSc.length) mScore = allSc[allSc.length - 1].match(/得\s*(\d+)\s*分/);
    }
    var rsc623 = null;
    if (mScore) {
      var rscTmp = parseInt(mScore[1], 10);
      if (rscTmp === 5 || rscTmp === 10) rsc623 = rscTmp;
    }
    var useConcl = rsc623 != null;
    var mCnt = ctx623 ? (flat.match(/其中\s*(\d+)\s*[条项]/) || flat.match(/满足[^。；]{0,10}?(\d+)\s*[条项]/)) : null;
    if (mCnt) done.push('报告结论：满足 ' + mCnt[1] + ' 项');
    Object.keys(pub).forEach(function (k) {
      var n = +k;
      if (n >= 1 && n <= 5) set['s3843_' + (n - 1)] = '√';
    });
    /* 报告点名的项，评价要点里的「是/否」也要跟着勾上，避免上面写"满足"、下面空着 */
    if (pub[2]) { set.mc10_0 = '√'; set.mc10_1 = null; }
    if (pub[4]) { set.mc11_0 = '√'; set.mc11_1 = null; }
    if (pub[5]) { set.mc11_2 = '√'; set.mc11_3 = null; }
    nPub = Object.keys(pub).filter(function (k) { return +k >= 1 && +k <= 5; }).length;

    /* ---------- 落分 ---------- */
    /* 没有任何可靠数据、也没有合法结论分时，不能把原得分（尤其是手填分）清成 0 */
    if (!hitData && !useConcl) {
      miss.push('未识别到 6.2.3 公共服务设施的有效数据，保留原得分');
      return { done: [], miss: miss, skipped: [], side: '', hit: 0, pub: 0, res: 0, score: null, warn: '' };
    }
    var st0 = cs('6.2.3');
    st0.s = st0.s || [];
    var want = '';
    try { want = btWant(); } catch (e) { want = ''; }
    /* 以报告内容为准：报告讲的是公建就按公建侧填；项目类型只用来提示冲突 */
    var isPub = hasPubData ? true : (hasResData ? false : /公共建筑|公建/.test(flat));
    var warn = '';
    if (want && ((want === 'r' && isPub) || (want === 'p' && !isPub))) {
      warn = '这份报告是' + (isPub ? '公共建筑' : '住宅建筑') + '口径，但「项目基本信息 → 建筑类型」选的是' +
        (want === 'r' ? '住宅建筑' : '公共建筑') + '：' + (isPub ? '公共建筑' : '住宅建筑') +
        '那一侧的表格现在是隐藏的，页面上看不到刚填的内容，本条也会按' + (want === 'r' ? '住宅' : '公建') +
        '侧算成 0 分。请到首页把建筑类型改成「' + (isPub ? '公共建筑' : '住宅建筑') + '」';
    }
    var sc = isPub ? (nPub >= 5 ? 10 : (nPub >= 3 ? 5 : 0))
      : (nRes >= 6 ? 10 : (nRes >= 4 ? 5 : 0));
    /* 报告自己给了分数（且是合法档位）就以报告为准 */
    if (useConcl) {
      if (rsc623 !== sc) done.push('按报告结论「得 ' + rsc623 + ' 分」落分（按项数算为 ' + sc + ' 分）');
      sc = rsc623;
    }
    if (isPub) {
      st0.s[2] = String(sc);
      recEvi('s:2', { s: useConcl ? 'doc' : 'calc', by: '公建侧满足 ' + nPub + ' 项 → ' + sc + ' 分' + (useConcl ? '（按报告结论）' : '（按 3 项 5 分 / 5 项 10 分）') });
      done.push('公建侧满足 ' + nPub + ' 项 → 得 ' + sc + ' 分（3 项 5 分 / 5 项 10 分）');
      if (!nPub) miss.push('公建侧 5 项条件的实际满足情况');
    } else {
      st0.s[0] = String(sc);
      recEvi('s:0', { s: useConcl ? 'doc' : 'calc', by: '住宅侧满足 ' + nRes + ' 项 → ' + sc + ' 分' + (useConcl ? '（按报告结论）' : '（按 4 项 5 分 / 6 项 10 分）') });
      done.push('住宅侧满足 ' + nRes + ' 项 → 得 ' + sc + ' 分（4 项 5 分 / 6 项 10 分）');
      if (nRes < 4) miss.push('住宅侧至少 4 项距离/商业设施数据');
    }
    st0.ql = 's'; st0.q = '';
    recEviAll(set, { s: 'doc', by: '从项目公共服务设施分析/报告结论识别' });
    /* 把"这一侧适用"的方框也勾上（报告侧栏里的 □ 住宅建筑 / □ 公共建筑） */
    if (isPub) { set.mc9_0 = '√'; set.mc0_0 = null; }
    else { set.mc0_0 = '√'; set.mc9_0 = null; }

    if (warn) miss.unshift(warn);
    return { done: done, miss: miss, skipped: [], side: isPub ? 'p' : 'r', hit: done.length,
      pub: nPub, res: nRes, score: sc, warn: warn,
      fixType: warn ? (isPub ? '公共建筑' : '住宅建筑') : '' };
  }

  /* ============ 6.2.4 城市绿地 / 广场 / 运动场地等开敞空间：从场地分析材料识别 ============ */
  /* 款1：到城市公园绿地、居住区公园、广场 ≤300m → 3 分；款2：到中型多功能运动场地 ≤500m → 2 分 */
  function rules624(txt, set, keep) {
    var T = String(txt || '');
    /* 报告常整段抄 6.2.4 条文原文（"不大于 300m…得 3 分"），不能当实测距离：先切掉「评估标准/标准要求」整节 */
    var reqZone = false;
    var body = T.split(/\n+/).filter(function (l) {
      if (/评估标准|标准要求|评价标准|满足下列要求|满足以下要求/.test(l)) { reqZone = true; return false; }
      if (/交通站点分析|公共服务|项目概况|结论|开敞空间分析/.test(l)) { reqZone = false; return true; }
      return !reqZone;
    }).join('\n');
    if (!body.trim()) body = T;
    var flat = body.replace(/[\s\u3000]+/g, '').replace(/[_＿]+/g, '');
    var full = T.replace(/[\s\u3000]+/g, '').replace(/[_＿]+/g, '');
    var done = [], miss = [], sc1 = 0, sc2 = 0, nRow = 0, byConcl = false;

    /* 距离：兼容「300m」「＜300m」「≤300m」「300 米以内」「不大于 300m」；
       名称常在括号里（广场（朗下广场）），从命中位置往回捞 */
    function distOf(re) {
      var m = flat.match(re);
      if (!m) return null;
      var raw = String(m[1] || '');
      var v = parseInt(raw.replace(/[^0-9]/g, ''), 10);
      if (!isFinite(v) || v <= 0 || v > 5000) return null;
      var op = '';
      if (/[＜<]/.test(raw) || /[＜<]/.test(m[0])) op = '＜';
      else if (/[≤]|不大于|不超过|以内|以下/.test(raw) || /[≤]|不大于|不超过|以内|以下/.test(m[0])) op = '≤';
      var win = flat.slice(Math.max(0, m.index - 40), m.index + m[0].length);
      /* 取窗口里最后一个括号名（离数字最近的那个），避免抓到上一句的「广场（朗下广场）」 */
      var reNm = /(?:广场|公园|绿地|场地|球场)[（(]([^）)]{1,24})[）)]/g, mm, nmName = '';
      while ((mm = reNm.exec(win))) nmName = mm[1].trim();
      return { v: v, le: op !== '＜', op: op, at: m.index, name: nmName };
    }
    var open = distOf(/(?:到达|至)(?:城市公园绿地[、，,]?居住区公园[、，,]?)?广场[^0-9]{0,30}?([＜<≤]?\d{1,4})/) ||
      distOf(/(?:公共)?开敞空间[^0-9]{0,30}([＜<≤]?\d{1,4})/);
    var sport = distOf(/(?:到达|至)中型多功能运动场地?[^0-9]{0,30}?([＜<≤]?\d{1,4})/) ||
      distOf(/运动场地?[^0-9]{0,30}([＜<≤]?\d{1,4})/);

    function lim(d, cap) { return d != null && (d.le ? d.v <= cap : d.v <= cap); }

    if (open) {
      if (open.v <= 300) { set.o1_0 = '√'; set.o1_1 = null; }
      else { set.o1_1 = '√'; set.o1_0 = null; }   /* 超过 300m 不满足，勾「否」 */
      set['t4_0_1_1'] = open.op + open.v;
      recEvi('t4_0_1_1', { s: 'doc', by: '从文件识别到开敞空间步行距离 ' + open.op + open.v + ' m' });
      recEvi('o1_0', { s: 'doc', by: '步行距离 ' + open.v + ' m ' + (open.v <= 300 ? '≤ 300m，勾选是' : '> 300m，勾选否') });
      recEvi('o1_1', { s: 'doc', by: '步行距离 ' + open.v + ' m ' + (open.v <= 300 ? '≤ 300m，不勾否' : '> 300m，勾选否') });
      if (open.name) {
        set['t4_0_0_1'] = open.name;
        recEvi('t4_0_0_1', { s: 'doc', by: '从文件识别开敞空间名称「' + open.name + '」' });
      }
      sc1 = (open.v <= 300) ? 3 : 0;
      done.push('城市公共开敞空间' + (open.name ? '「' + open.name + '」' : '') + '步行距离 ' + open.op + open.v + ' m' +
        (open.v <= 300 ? '（≤300m，第 1 款满足）' : '（>300m，第 1 款不满足）'));
      nRow++;
    } else miss.push('到城市公园绿地 / 居住区公园 / 广场的步行距离');

    if (sport) {
      if (sport.v <= 500) { set.o3_0 = '√'; set.o3_1 = null; }
      else { set.o3_1 = '√'; set.o3_0 = null; }   /* 超过 500m 不满足，勾「否」 */
      set['t4_1_1_1'] = sport.op + sport.v;
      recEvi('t4_1_1_1', { s: 'doc', by: '从文件识别到中型多功能运动场地步行距离 ' + sport.op + sport.v + ' m' });
      recEvi('o3_0', { s: 'doc', by: '步行距离 ' + sport.v + ' m ' + (sport.v <= 500 ? '≤ 500m，勾选是' : '> 500m，勾选否') });
      recEvi('o3_1', { s: 'doc', by: '步行距离 ' + sport.v + ' m ' + (sport.v <= 500 ? '≤ 500m，不勾否' : '> 500m，勾选否') });
      if (sport.name) {
        set['t4_1_0_1'] = sport.name;
        recEvi('t4_1_0_1', { s: 'doc', by: '从文件识别运动场地名称「' + sport.name + '」' });
      }
      sc2 = (sport.v <= 500) ? 2 : 0;
      done.push('中型多功能运动场地' + (sport.name ? '「' + sport.name + '」' : '') + '步行距离 ' + sport.op + sport.v + ' m' +
        (sport.v <= 500 ? '（≤500m，第 2 款满足）' : '（>500m，第 2 款不满足）'));
      nRow++;
    } else miss.push('到中型多功能运动场地的步行距离');

    /* 没有距离但明确写了「无」→ 勾「否」 */
    if (!open && /(?:无|没有|未设)[^。；]{0,8}(?:城市)?公共开敞空间/.test(flat)) {
      set.o1_1 = '√'; set.o1_0 = null; done.push('报告写明场地周围无城市公共开敞空间');
    }
    if (!sport && /(?:无|没有|未设)[^。；]{0,10}中型多功能运动场地/.test(flat)) {
      set.o3_1 = '√'; set.o3_0 = null; done.push('报告写明无中型多功能运动场地');
    }

    /* 已建 / 规划：只看距离那句话附近，别被全文其它"规划"带偏；量了步行距离的默认已建 */
    function statusNear(d) {
      if (!d || d.at == null) return '';
      var win = flat.slice(Math.max(0, d.at - 60), d.at + 60);
      if (/规划|在建/.test(win) && !/已建|已建成|现状/.test(win)) return 'plan';
      return 'built';
    }
    [[0, open], [1, sport]].forEach(function (p) {
      var ri = p[0], d = p[1];
      if (!d) return;
      var stt = statusNear(d);
      set['t4_' + ri + '_2_1_' + (stt === 'plan' ? 1 : 0)] = '√';
    });

    /* 报告只写结论分（"第 6.2.4 条的内容，得 5 分"）、没写距离时：按结论落分，距离留空 */
    if (!open && !sport) {
      var mC = full.match(/6\.2\.4[^。；]{0,20}?得\s*(\d+)\s*分/);
      if (mC) {
        var tot = parseInt(mC[1], 10);
        if (tot === 5) { sc1 = 3; sc2 = 2; set.o1_0 = '√'; set.o3_0 = '√'; }
        else if (tot === 3) { sc1 = 3; set.o1_0 = '√'; }
        else if (tot === 2) { sc2 = 2; set.o3_0 = '√'; }
        if (sc1 || sc2) {
          done.push('报告结论：6.2.4 得 ' + tot + ' 分（第 1 款 ' + sc1 + ' + 第 2 款 ' + sc2 + '）');
          byConcl = true;
        }
      }
    }

    var st0 = cs('6.2.4');
    /* 什么都没识别到就不要写分；只识别到一款时也不能把另一款已有得分清成 0 */
    if (open || sport || byConcl) {
      var wrote624 = [];
      var write624_1 = !!open || (byConcl && sc1 > 0);
      var write624_2 = !!sport || (byConcl && sc2 > 0);
      if (write624_1 || write624_2) st0.s = st0.s || [];
      if (write624_1) {
        st0.s[0] = String(sc1);
        wrote624.push('第 1 款 ' + sc1 + ' 分');
      }
      if (write624_2) {
        st0.s[1] = String(sc2);
        wrote624.push('第 2 款 ' + sc2 + ' 分');
      }
      st0.ql = 's'; st0.q = '';
      if (byConcl && !open && !sport) {
        if (sc1) recEvi('s:0', { s: 'doc', by: '报告结论 6.2.4 得 ' + (sc1 + sc2) + ' 分，第 1 款计 ' + sc1 + ' 分' });
        if (sc2) recEvi('s:1', { s: 'doc', by: '报告结论 6.2.4 得 ' + (sc1 + sc2) + ' 分，第 2 款计 ' + sc2 + ' 分' });
      } else {
        if (open) recEvi('s:0', { s: 'calc', by: '步行距离 ' + open.op + open.v + ' m → 第 1 款 ' + sc1 + ' 分（≤300m 得 3 分）', dep: ['t4_0_1_1'] });
        if (sport) recEvi('s:1', { s: 'calc', by: '步行距离 ' + sport.op + sport.v + ' m → 第 2 款 ' + sc2 + ' 分（≤500m 得 2 分）', dep: ['t4_1_1_1'] });
      }
      if (wrote624.length) done.push('得分：' + wrote624.join(' + ') + '（可手动改）');
    }

    return { done: done, miss: miss, skipped: [], side: '', hit: done.length, score: sc1 + sc2, byConcl: byConcl };
  }
    scope.rules613 = rules613;
    scope.rules614 = rules614;
    scope.PB_RE_ROUTE = PB_RE_ROUTE;
    scope.PB_RE_ROUTE_G = PB_RE_ROUTE_G;
    scope.PB_HEAD = PB_HEAD;
    scope.pbRoutes = pbRoutes;
    scope.pbStatus = pbStatus;
    scope.pbNameOK = pbNameOK;
    scope.pbRow = pbRow;
    scope.pbParse = pbParse;
    scope.pbNearest = pbNearest;
    scope.pbUnion = pbUnion;
    scope.pbFill612 = pbFill612;
    scope.fillKeepRadioBlocked = fillKeepRadioBlocked;
    scope.pbFill621 = pbFill621;
    scope.pbApply = pbApply;
    scope.P623_R = P623_R;
    scope.rules623 = rules623;
    scope.rules624 = rules624;
  };
})();
