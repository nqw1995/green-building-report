/* GB/T 50378 本地识别规则模块：7.2.8 建筑能耗与节能率。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["07-728"] = function (scope) {
    var cs = scope.cs;
    var recEvi = scope.recEvi;
    var t726Num = scope.t726Num;
    var t726PairFromRows = scope.t726PairFromRows;
    var t726Fmt = scope.t726Fmt;
    var t726Cells = scope.t726Cells;
  function hv728ZoneOf(txt) {
    var t = String(txt || '');
    var mz = /(?:建筑热工气候分区|气候分区|气候区划|气候区域|所处气候区|建筑气候区|气候区)[：:]?[^。；;\n]{0,12}?(严寒\s*[ABC]?|寒冷|夏热冬冷|夏热冬暖|温和\s*[AB]?)/.exec(t);
    if (mz) return { z: mz[1].replace(/\s+/g, ''), from: '' };
    var CTX = /(?:气象地点|气象参数|气象台站|参考气象|参考城市|工程地点|项目所在地|建设地点|项目地址|项目位置|位于|地处|所在城市|城市)/;
    var zones = [
      ['夏热冬暖', ['深圳', '广州', '珠海', '中山', '东莞', '佛山', '惠州', '汕头', '湛江', '南宁', '柳州', '海口', '三亚', '福州', '厦门', '泉州', '漳州', '香港', '澳门']],
      ['夏热冬冷', ['上海', '南京', '苏州', '无锡', '常州', '杭州', '宁波', '温州', '绍兴', '合肥', '武汉', '宜昌', '长沙', '株洲', '南昌', '九江', '成都', '绵阳', '重庆', '贵阳', '桂林']],
      ['寒冷', ['北京', '天津', '石家庄', '保定', '唐山', '太原', '济南', '青岛', '烟台', '郑州', '洛阳', '西安', '兰州', '银川', '大连']],
      ['严寒', ['哈尔滨', '齐齐哈尔', '大庆', '长春', '吉林', '沈阳', '抚顺', '呼和浩特', '包头']],
      ['温和', ['昆明', '大理', '丽江']]
    ];
    for (var zi = 0; zi < zones.length; zi++) {
      for (var ci = 0; ci < zones[zi][1].length; ci++) {
        var city = zones[zi][1][ci], idx = -1;
        /* 同一城市可能在封面、工程概况里出现多次，逐个出现位置看前 30 字有没有「气象地点/工程地点」 */
        while ((idx = t.indexOf(city, idx + 1)) >= 0) {
          if (CTX.test(t.slice(Math.max(0, idx - 30), idx))) return { z: zones[zi][0], from: city };
        }
      }
    }
    /* 只写省名时按省粗分（只做最常见的几个，避免猜错） */
    if (/广东省|广西|海南省|福建省|香港|澳门/.test(t)) return { z: '夏热冬暖', from: '所在省份' };
    return null;
  }

  function rules728(txt, set) {
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\r/g, '');
    var lines = T.split(/\n/), rate = null, rateWhy = '', rateQuote = '', got = { 0: false, 1: false, 2: false };
    var pending = {};                  /* 只有「…能耗 28.5」没有列名时先存着，等下一行的「约束值 30」再配对 */
    var lastPend = null;
    var order = 1;                     /* 1：约束值在前、实际在后；-1：表头把实际写在前面 */

    /* 判断顺序：这一行先得是「能耗 / 电量」行（能耗、电耗、耗电量、用电量…，或行里带 kWh 单位），
       再按用途分成 供暖空调 / 照明 / 总能耗 三类。分类词只回答「这是哪个系统的能耗」，不是主条件。 */
    var USE = /(能耗|电耗|耗电|用电|用能|耗能量|能源消耗|电能消耗|动力用电|耗能)/;
    var UNITK = /(kwh|kw\.?h|kw·h|千瓦时|度\/m|度每平方米)/i;
    var ACTMARK = /(实际|设计建筑|设计值|本建筑|参评|方案建筑|目标建筑)/;
    var REFMARK = /(参照建筑|参照|约束|标准|限值|基准|规范|目标值)/;
    /* 分项行（水泵、冷却塔、风机、末端、多联机、冷热源、供冷/供暖分项电耗…）不是整栋的供暖空调总能耗 */
    var SUBROW = /(供冷电耗|供暖电耗|水泵|冷却塔|冷源|热源|风机|末端|盘管|多联机|全空气|新排风|热回收|负荷|功率密度|照度标准|锅炉|机房)/;

    function kindOf(s, nNum) {
      /* 表头：认「实际/设计」与「约束/参照/标准/限值」的左右顺序，不认固定表头文字 */
      if (ACTMARK.test(s) && REFMARK.test(s) && !/[＝=×]|计算|条文|降低/.test(s) && s.length <= 42) return 'h';
      /* 降低幅度 / 节能率行：词常见「降低幅度、节能率、降幅、降低率、节能比例」 */
      if (/(节能率|降低幅度|降幅|降低率|节能比例|节能百分率)/.test(s) &&
        !/[＝=×]|条文|得分|判定|公式|计算书|计算$/i.test(s)) return 'r';
      /* 能耗行必须有能耗类词；没有的话只认「行名 + 2~3 个数 + kWh 单位」这种简单表格行，
         避免把逐月表「供暖(kWh/㎡) 0.00 …」当成整栋总能耗 */
      if (!USE.test(s)) {
        if (!UNITK.test(s) || nNum < 2 || nNum > 3 || s.length > 30) return '';
        if (/月份|逐月|气象|温度|峰值|时间|负荷/.test(s)) return '';
      }
      if (/(照明|灯光|灯具)/.test(s) && !/功率密度|照度标准|标准值|目标值/.test(s)) return '1';
      if (/(采暖空调|供暖空调|暖通空调|空调系统|采暖通风|供暖通风|通风空调|空调|供暖|采暖|暖通|通风|冷热)/.test(s) &&
        !SUBROW.test(s)) return '0';
      if (/(综合|总能耗|总电耗|总耗电|总用电|单位面积|单位建筑面积|每平方米|平米|全年总|建筑总)/.test(s)) return '2';
      return '';
    }
    /* 只认「整格就是数」的单元格，避免把单位里的 m2、a 当成数值 */
    var PURE = /^[（(]?(?:[−-]?\d+(?:[.,]\d+)?)(?:%|％)?[）)]?$/;

    function numsOf(raw) {
      var cells = t726Cells(raw), out = [];
      cells.forEach(function (c0) {
        var c = String(c0 || '').replace(/\s+/g, '');
        if (!c || !PURE.test(c)) return;
        var v = t726Num(c.replace(/[（）()%％]/g, ''));
        if (v != null) out.push(v);
      });
      if (out.length) return out;
      /* 没有 Tab 的整行：先剥掉单位串，再取数 */
      var s = raw.replace(/kWh\s*\/?\s*[（(]?\s*m\s*[²2˙·]?\s*[aA]?\s*[）)]?/gi, ' ')
        .replace(/kW\s*·?\s*h/gi, ' ').replace(/[%％]/g, ' % ').replace(/[：:，,、；;]/g, ' ');
      (s.match(/[−-]?\d+(?:\.\d+)?/g) || []).forEach(function (x) {
        var v = parseFloat(x.replace(/−/g, '-'));
        if (isFinite(v)) out.push(v);
      });
      return out;
    }

    lines.forEach(function (line) {
      var raw = String(line || '').replace(/[ \t]+$/, '');
      if (!raw.trim()) return;
      /* 扫描件 OCR 常把楼栋号和第一个数连在一行（“1 栋供暖空调系统能耗 28.5…”），先剥掉楼栋号，避免被当成能耗值 */
      raw = raw.replace(/^\s*(?:第\s*)?\d+\s*(?:栋|号楼|幢|#)\s*/i, '');
      var slim = raw.replace(/\s+/g, '');
      if (slim.length > 120) return;               /* 正文长句不参与 */
      var nums = numsOf(raw);
      var kind = kindOf(slim, nums.length);
      if (!kind) {
        /* OCR 把「供暖空调系统能耗 28.5」「能耗约束值 30」拆成两行时，第二行没有系统名，
           按最近一条还没配对的能耗值补成约束值 */
        if (lastPend != null && !got[lastPend] && nums.length === 1 && /约束|参照|限值|标准/.test(slim)) {
          set['t2_' + lastPend + '_2_1'] = t726Fmt(nums[0], 2);
          set['t2_' + lastPend + '_3_1'] = t726Fmt(pending[lastPend], 2);
          recEvi('t2_' + lastPend + '_2_1', { s: 'doc', q: raw, by: '原文行识别（能耗约束值）' });
          recEvi('t2_' + lastPend + '_3_1', { s: 'doc', q: raw, by: '原文行识别（系统能耗值）' });
          pending[lastPend] = null; got[lastPend] = true; lastPend = null;
        }
        return;
      }
      /* 条文正文、公式行里也会出现「采暖空调」「照明」「节能率」等词，别当成数据行 */
      if (kind !== 'r' && /[＝=]|×|得分判定|计算其|条文/.test(slim)) return;

      if (kind === 'h') {
        var ma = slim.match(ACTMARK), mc = slim.match(REFMARK);
        if (ma && mc) order = (ma.index < mc.index) ? -1 : 1;   /* 实际/设计在前 → 数值列顺序反过来 */
        return;
      }

      if (!nums.length) return;
      /* 行尾的百分数（节能率）先摘出来，别被当成第二个数值 */
      var mp = raw.match(/([−\-]?\s*\d+(?:[.,]\d+)?)\s*[%％]/);
      var pctTok = mp ? parseFloat(String(mp[1]).replace(/−/g, '-').replace(/\s+/g, '').replace(',', '.')) : null;
      var pctOk = pctTok != null && isFinite(pctTok) && pctTok >= -1000 && pctTok <= 100;

      if (kind === 'r') {
        var pct = pctTok != null ? pctTok : (nums.length === 1 ? nums[0] : null);
        /* 总能耗行写的节能率优先，其他地方的「节能率」只当兜底；负节能率（实际能耗高于约束值）也保留数值 */
        if (pct != null && isFinite(pct) && pct >= -1000 && pct <= 100 && rate == null) {
          rate = pct; rateWhy = '文件写明降低幅度 ' + t726Fmt(pct, 1) + '%'; rateQuote = raw;
        }
        return;
      }

      var r = +kind, a = null, b = null;
      /* 一整行里同时写了「…能耗 28.5 … 约束值 30」：按标签取数，别把楼栋号或顺序弄反 */
      var mRef2 = raw.match(/(?:能耗)?约束(?:值)?\s*(?:为|是|[:：])?\s*(-?\d+(?:[.,]\d+)?)/);
      var mAct2 = raw.match(/(?:实际|设计)(?:值)?\s*(?:为|是|[:：])?\s*(-?\d+(?:[.,]\d+)?)/);
      if ((mRef2 || mAct2) && kind !== 'r' && kind !== 'h') {
        var refV2 = mRef2 ? parseFloat(mRef2[1].replace(',', '.')) : null;
        var actV2 = mAct2 ? parseFloat(mAct2[1].replace(',', '.')) : null;
        if (actV2 == null && mRef2) {
          var before2 = raw.slice(0, mRef2.index), after2 = raw.slice(mRef2.index + mRef2[0].length);
          var bn2 = numsOf(before2), an2 = numsOf(after2);
          if (bn2.length) actV2 = bn2[bn2.length - 1];
          else if (an2.length) actV2 = an2[0];
        }
        if (refV2 != null) {
          set['t2_' + r + '_2_1'] = t726Fmt(refV2, 2);
          recEvi('t2_' + r + '_2_1', { s: 'doc', q: raw, by: '原文行识别（能耗约束值）' });
        }
        if (actV2 != null) {
          set['t2_' + r + '_3_1'] = t726Fmt(actV2, 2);
          recEvi('t2_' + r + '_3_1', { s: 'doc', q: raw, by: '原文行识别（系统能耗值）' });
        }
        if (refV2 != null || actV2 != null) { got[r] = true; return; }
      }
      if (pctTok != null && nums.length >= 3) {
        nums = nums.filter(function (v, i) { return !(i === nums.length - 1 && Math.abs(v - pctTok) < 0.001); });
        if (nums.length > 2) nums = nums.slice(0, 2);
      }
      if (nums.length >= 2) {
        /* 两列都有：按表头顺序判断谁是约束值、谁是实际值，再按语义落到第 2/3 列 */
        a = nums[0]; b = nums[1];
        if (a != null && !got[r]) {
          set['t2_' + r + '_' + (order === 1 ? '2_1' : '3_1')] = t726Fmt(a, 2);
          recEvi('t2_' + r + '_' + (order === 1 ? '2_1' : '3_1'), { s: 'doc', q: raw, by: '按原文表格行数值识别' });
        }
        if (b != null && !got[r]) {
          set['t2_' + r + '_' + (order === 1 ? '3_1' : '2_1')] = t726Fmt(b, 2);
          recEvi('t2_' + r + '_' + (order === 1 ? '3_1' : '2_1'), { s: 'doc', q: raw, by: '按原文表格行数值识别' });
        }
      } else {
        /* 单数值行只有一列数字：按文字语义定位，不能跟着表头列顺序翻 */
        var one = nums[0], resolvedOne = false;
        var isAct = /实际|设计|本建筑|参评/.test(slim) && !/参照|约束|标准|限值|规范/.test(slim);
        var isRef = /参照|约束|标准|限值|规范/.test(slim) && !isAct;
        if (isRef && pending[r] != null) {
          if (!got[r]) {
            set['t2_' + r + '_2_1'] = t726Fmt(one, 2);
            recEvi('t2_' + r + '_2_1', { s: 'doc', q: raw, by: '原文行识别（能耗约束值）' });
          }
          set['t2_' + r + '_3_1'] = t726Fmt(pending[r], 2);
          recEvi('t2_' + r + '_3_1', { s: 'doc', q: raw, by: '原文行识别（系统能耗值）' });
          pending[r] = null; got[r] = true; resolvedOne = true;
        } else if (isAct) {
          if (!got[r]) {
            set['t2_' + r + '_3_1'] = t726Fmt(one, 2);
            recEvi('t2_' + r + '_3_1', { s: 'doc', q: raw, by: '原文行识别（系统能耗值）' });
          }
          if (pending[r] != null) {
            set['t2_' + r + '_2_1'] = t726Fmt(pending[r], 2);
            recEvi('t2_' + r + '_2_1', { s: 'doc', q: raw, by: '原文行识别（能耗约束值）' });
            pending[r] = null;
          }
          got[r] = true; resolvedOne = true;
        } else {
          pending[r] = one;
          lastPend = r;
          if (!got[r]) {
            set['t2_' + r + '_2_1'] = t726Fmt(one, 2);
            recEvi('t2_' + r + '_2_1', { s: 'doc', q: raw, by: '原文行仅识别到一个能耗值，暂按约束值列填入' });
          }
        }
      }
      if (a != null || b != null || resolvedOne) got[r] = true;
      /* 总能耗那一行自带节能率时直接用（BESI 报告最后一列就是节能率），并覆盖别处读到的值 */
      if (r === 2 && pctOk) {
        rate = pctTok; rateWhy = '文件写明节能率 ' + t726Fmt(pctTok, 1) + '%'; rateQuote = raw;
      }
    });
    /* 只有能耗值、没有约束值行：按原来的口径把能耗值当约束值列（没有别的依据） */
    Object.keys(pending).forEach(function (k) {
      var r = +k;
      if (!got[r] && pending[k] != null) {
        set['t2_' + r + '_2_1'] = t726Fmt(pending[k], 2);
        recEvi('t2_' + r + '_2_1', { s: 'doc', by: '原文只读到能耗值，按原口径填入约束值列' });
        got[r] = true;
      }
    });

    /* 降低幅度：优先用文件写的；没有就按约束值 / 实际能耗算 */
    if (rate == null) {
      var pair728 = t726PairFromRows(set, 't2_');
      if (pair728.ca != null && pair728.cb != null && pair728.ca > 0) {
        rate = Math.round((1 - pair728.cb / pair728.ca) * 1000) / 10;
        rateWhy = '按单位面积全年总能耗 实际 ' + t726Fmt(pair728.cb, 2) + ' / 约束 ' + t726Fmt(pair728.ca, 2) + ' 算得 ' + t726Fmt(rate, 1) + '%';
      }
    }
    if (rate != null) {
      set['t2_3_3_1'] = t726Fmt(rate, 1);
      set['t2_3_2_1'] = '/';              /* 降低幅度这一行的「能耗约束值」列没有基准，按惯例填「/」 */
      set['m1_0'] = t726Fmt(rate, 1);     /* 主表上方模板段落「建筑能耗降低幅度：__ %」 */
      var rateEv = rateQuote
        ? { s: 'doc', q: rateQuote, by: rateWhy || '文件写明建筑能耗降低幅度' }
        : { s: 'calc', by: rateWhy || '按约束值与实际能耗计算降低幅度', dep: ['t2_2_2_1', 't2_2_3_1'] };
      recEvi('t2_3_3_1', rateEv);
      recEvi('m1_0', rateEv);
      recEvi('t2_3_2_1', { s: 'fill', by: '降低幅度行的能耗约束值列没有基准，按惯例填 /' });
    }

    var done = [], miss = [];
    /* 气候分区：文件明写就照写；没写就按「气象地点 / 工程地点 / 项目所在地」的城市推（深圳→夏热冬暖），
       推不出来就留空，不瞎填 */
    var clim728 = hv728ZoneOf(T);
    var ev728now = (cs('7.2.8') && cs('7.2.8').ev) || {};
    if (clim728 && clim728.z) {
      if (!String(ev728now['m0_0'] || '').trim()) {
        set['m0_0'] = clim728.z;
        recEvi('m0_0', { s: clim728.from ? 'doc' : 'calc', q: clim728.from || '', by: '按气象地点 / 工程地点 / 项目所在地推断为' + clim728.z });
        done.push('气候分区：' + clim728.z + '（' + (clim728.from ? '按气象地点 / 工程地点「' + clim728.from + '」推断' : '文件写明') + '）');
      }
    } else miss.push('建筑热工气候分区');
    if (got[0]) done.push('供暖空调系统能耗');
    else miss.push('供暖空调系统能耗');
    if (got[1]) done.push('照明系统能耗');
    else miss.push('照明系统能耗');
    if (got[2]) done.push('单位面积全年总能耗');
    else miss.push('单位面积全年总能耗');
    if (rate != null) done.push((rateWhy || ('能耗降低幅度 ' + t726Fmt(rate, 1) + '%')));
    else miss.push('能耗降低幅度');
    return { done: done, miss: miss, skipped: [], side: '', hit: done.length, rate: rate };
  }
    scope.hv728ZoneOf = hv728ZoneOf;
    scope.rules728 = rules728;
  };
})();
