/* 绿色建筑自评估报告生成系统 · 本地识别规则模块
   从 app.js 拆出的离线文档解析与条文识别/落位规则。
   依赖的界面/状态能力由 app.js 在加载时通过 window.GBRules(env) 注入。 */
window.GBRules = function (env) {
  'use strict';
  env = env || {};
  var BY = env.BY || {};
  var toast = env.toast || function () { };
  var save = env.save || function () { };
  var cs = env.cs || function () { return {}; };
  var tbSeq = env.tbSeq || function () { return []; };
  var addTbRow = env.addTbRow || function () { return ""; };
  var btWant = env.btWant || function () { return ""; };
  var clauseAuto = env.clauseAuto || function () { return ""; };
  var clauseCap = env.clauseCap || function () { return 0; };
  var renderClause = env.renderClause || function () { };
  var renderClauseIfCurrent = env.renderClauseIfCurrent || function () { };
  var renderTopMid = env.renderTopMid || function () { };
  var refreshTopNav = env.refreshTopNav || function () { };
  var t728ScoreFromRate = env.t728ScoreFromRate || function () { return 0; };
  var aiPct = env.aiPct || function (p) { return p; };
  var LUX_FIX = env.LUX_FIX || [];

  /* 字段级来源证据：key 对应字段 key，info 可带 s(来源类型)/q(原文短句)/by(计算依据)/dep(依赖字段)。
     没有识别上下文时 env.recEvi 会忽略，因此人工修改触发的重算不会误写识别来源。 */
  function recEvi(key, info, cid) {
    try { if (env.recEvi && key != null) env.recEvi(String(key), info || {}, cid); } catch (e) { }
  }
  function recEviAll(set, info) {
    Object.keys(set || {}).forEach(function (k) { recEvi(k, info); });
  }

  function normDocText(t) {
    var x = String(t || '')
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[％﹪]/g, '%')
      .replace(/\r/g, '')
      /* Word 表格抽出来是「房间名\n\t数值\n\t数值…」：把换行+制表符并回同一行，
         否则表格每一格都单独成行，识别不到整行数据 */
      .replace(/\n\t+/g, '\t');
    /* 只合并同一行内的中文间空格，绝不能吃掉换行（否则会把行粘连、破坏分段） */
    for (var i = 0; i < 5; i++) x = x.replace(/([\u4e00-\u9fa5])[ \t\u00a0\u3000]+(?=[\u4e00-\u9fa5])/g, '$1');
    return x;
  }
  function docLines(t) {
    return t.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function pctCands(line) {
    var out = [], re = /(\d+(?:\.\d+)?)\s*%/g, m;
    while ((m = re.exec(line))) {
      var b = m.index > 0 ? line.charAt(m.index - 1) : '';
      var a = line.charAt(re.lastIndex);
      out.push({ v: parseFloat(m[1]), range: /[~～\-—至到]/.test(b) || /[~～\-—至到]/.test(a) });
    }
    return out;
  }
  function pickPct(line, avoid) {
    var c = pctCands(line);
    if (!c.length) return null;
    if (avoid && avoid.length) {
      var keep = c.filter(function (x) { return avoid.indexOf(x.v) < 0; });
      if (!keep.length) return null;
      c = keep;          /* 优先取不是"档位要求值"的数字 */
    }
    var single = c.filter(function (x) { return !x.range; });
    return (single.length ? single : c)[0].v;
  }

  /* 已配置识别规则的条文（逐步扩展） */
  var IMP_RULES = { '5.2.10': 1, '5.2.11': 1, '5.2.6': 1, '6.1.2': 1, '6.1.3': 1, '6.1.4': 1, '6.2.1': 1, '6.2.3': 1, '6.2.4': 1, '7.2.4': 1, '7.2.6': 1, '7.2.8': 1, '7.2.10': 1, '7.1.1': 1, '7.1.2': 1, '7.1.6': 1, '5.1.1': 1, '5.2.1': 1, '5.1.4': 1, '5.2.7': 1, '5.1.5': 1, '7.2.7': 1, '5.1.6': 1, '5.1.7': 1, '5.2.8': 1, '5.2.9': 1, '8.2.2': 1, '8.1.4': 1, '8.2.5': 1, '9.2.1': 1 };
  /* 识别按钮和「清空表格」按钮共用这一张表：以后新增识别条文只登记这里，
     清空按钮会自动跟着出现，不用再逐个补条件。 */
  function impClearIs(id) { return !!IMP_RULES[id]; }
  /* 有多列（类型Ⅰ/Ⅱ/Ⅲ）落位的条文；其余条文按"合并填入"处理 */
  var IMP_COL = { '7.2.4': 1 };

  /* 判定这份文件讲的是住宅还是公共建筑（本地统计，不联网） */
  function detectSide5210(txt) {
    var flat = txt.replace(/\s+/g, '');              /* PDF 换行会把词拆开，先去空白 */
    var head = flat.slice(0, 400);
    var cnt = function (s, re) { var m = s.match(re); return m ? m.length : 0; };
    var R_T = /住宅|居住建筑|安置房|公寓|宿舍|住房|住区|住宅小区/g;
    var P_T = /公共建筑|公建|办公|商业|商场|购物中心|酒店|宾馆|旅馆|学校|教学楼|幼儿园|医院|门诊|住院|图书馆|博物馆|体育馆|厂房|车站|航站楼|综合体/g;
    var r = 0, p = 0, why = [];
    r += 8 * Math.min(cnt(head, R_T), 2);             /* 封面/标题里的项目类型权重最高 */
    p += 8 * Math.min(cnt(head, P_T), 2);
    r += Math.min(cnt(flat, /住宅|安置房/g), 4);
    p += Math.min(cnt(flat, /公共建筑|公建/g), 4);
    if (/通风开口面积[^。]{0,15}地板面积/.test(flat)) { r += 6; why.push('出现"通风开口面积与地板面积比"'); }
    if (/换气次数[^。]{0,24}(面积比例|达标面积|不小于2次)/.test(flat)) { p += 4; why.push('出现"换气次数达标面积比例"'); }
    var side = '';
    if (r >= 6 && r - p > 2) side = 'r';
    else if (p >= 6 && p - r > 2) side = 'p';
    return { r: r, p: p, side: side, why: why };
  }

  /* 住宅「开地比 / 窗地比」表：逐行解析，房间类型=户型+房间，只取前几个 */
  function rooms5210(txt, lines) {
    var ROOM = '(客厅|餐厅|起居室|主卧|次卧|卧室|老人房|儿童房\\s*\\d?|书房|厨房|卫生间|阳台)';
    var TYPE = '(推拉门|拉窗|凸窗|平开窗|上悬窗|下悬窗|门联窗|固定窗|幕墙|百叶|飘窗)';
    var re = new RegExp('^(.*?)' + ROOM + '\\s*([A-Za-z0-9]{2,12})\\s*' + TYPE +
      '\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s*%');
    var URE = /^\d{2,3}[A-Z]?(-[A-Za-z0-9]{1,2})?$/;
    var rows = [], labels = [];
    lines.forEach(function (l, i) {
      var t = l.replace(/[ \u3000]+/g, ' ').trim();
      var m = t.match(re);
      if (m) {
        rows.push({
          at: i, pre: (m[1] || '').trim(), room: m[2].replace(/\s+/g, ''),
          win: parseFloat(m[5]), open: parseFloat(m[6]), area: parseFloat(m[7]), ratio: parseFloat(m[8]),
          raw: t
        });
        return;
      }
      if (URE.test(t)) labels.push({ at: i, name: t });
    });
    rows.forEach(function (r) { if (URE.test(r.pre)) r.unit = r.pre; });
    rows.forEach(function (r) {
      if (r.unit) return;
      var best = null, bd = 1e9;
      labels.forEach(function (lb) {
        var d = Math.abs(lb.at - r.at);
        if (d < bd) { bd = d; best = lb; }
      });
      r.unit = best ? best.name : '';
    });
    var out = [], seen = {};
    rows.forEach(function (r) {
      if (!r.area || !r.ratio) return;
      var rk = r.room.replace(/\d+$/, '');
      if (seen[rk]) return;
      seen[rk] = 1;
      out.push({ type: (r.unit ? r.unit + ' ' : '') + r.room, area: r.area, open: r.open, ratio: r.ratio, raw: r.raw || '' });
    });
    return out.slice(0, 5);
  }

  /* 5.2.10：先判住宅/公建，再只填对应一侧；气候分区两侧共用 */
  /* OCR 把表格每列拆成独立行时的兜底。版式：
     分析区域主要功能空间面积 (m2) 达标面积 (m2)
     幼儿园
     994.35
     994.35
     通风达标比例 （%）
     100.00
   只认「表头 + 一行区名 + 两个面积 + 比例」这一种，读不到就返回 null 走原逻辑 */
  function pubOcrBlock(lines) {
    var i0 = -1;
    for (var i = 0; i < lines.length; i++) {
      var f = String(lines[i]).replace(/\s+/g, '');
      if (f.indexOf('主要功能空间面积') >= 0 && f.indexOf('达标面积') >= 0) { i0 = i; break; }
    }
    if (i0 < 0) return null;
    var name = '', nums = [], ratioHdr = false, ratio = null;
    for (var j = i0 + 1; j < lines.length && j <= i0 + 10; j++) {
      var l = String(lines[j]).trim();
      if (!l) { if (nums.length || name) break; else continue; }
      if (l.length > 40) break;                        /* 到正文段落就停 */
      if (/通风达标比例|达标比例/.test(l)) { ratioHdr = true; continue; }
      var mn = l.match(/^(\d+(?:\.\d+)?)\s*%?$/);
      if (mn) {
        var v = parseFloat(mn[1]);
        if (ratioHdr && ratio == null) { ratio = v; ratioHdr = false; }
        else nums.push(v);
        continue;
      }
      if (!name && !/\d/.test(l)) { name = l.replace(/\s+/g, ''); continue; }
      break;
    }
    if (nums.length < 2) return null;
    var all = nums[0], ok = nums[1];
    if (!(all > 0) || ok < 0 || ok > all + 0.01) return null;
    if (ratio == null && nums.length >= 3) ratio = nums[2];
    return { name: name, all: all, ok: ok, ratio: ratio, quote: lines.slice(i0, i + 1).join(' ') };
  }

  function rules5210(txt, set, keep) {
    var lines = docLines(txt), done = [], miss = [], skipped = [];
    var S = detectSide5210(txt);
    var allowR = S.side !== 'p', allowP = S.side !== 'r';
    var CLIMK = ['严寒', '寒冷', '夏热冬冷', '夏热冬暖', '温和A', '温和B'];
    var idx = function (k) { return CLIMK.indexOf(k); };
    var st0 = cs('5.2.10');
    function rCell(k) {
      if (set[k] != null && String(set[k]).trim() !== '') return String(set[k]).trim();
      return (st0 && st0.ev && st0.ev[k] != null) ? String(st0.ev[k]).trim() : '';
    }
    function rSame(bi, ri, data, ncol) {
      var has = false;
      for (var c0 = 0; c0 < ncol; c0++) {
        if (data[c0] == null || data[c0] === '') continue;
        has = true;
        if (rCell('t' + bi + '_' + ri + '_' + c0 + '_1') !== String(data[c0])) return false;
      }
      return has;
    }
    function rFree(bi, ri, ncol) {
      for (var c0 = 0; c0 < ncol; c0++) if (rCell('t' + bi + '_' + ri + '_' + c0 + '_1')) return false;
      return true;
    }
    /* 5.2.10 两张表都按「一份文件一行/多行」往后落位：已有同值行跳过，空行优先，不覆盖上一份。 */
    function putR(bi, data, what, quote, eviOf) {
      var b = BY['5.2.10'] && BY['5.2.10'].ev && BY['5.2.10'].ev[bi];
      if (!b || !b.r || !b.r.length) { miss.push(what + '表不存在'); return null; }
      var ncol = data.length, seq, e, rid, i;
      function rowId(x) { return x.base != null ? x.base : x.key; }
      function refresh() {
        seq = tbSeq(b, bi, st0, '5.2.10').filter(function (x) { return x.key !== 'H'; });
      }
      function writeRow(rid) {
        data.forEach(function (v, c0) {
          if (v == null || v === '') return;
          var k = 't' + bi + '_' + rid + '_' + c0 + '_1';
          set[k] = String(v);
          var info = (typeof eviOf === 'function') ? eviOf(k, rid, c0) : null;
          if (!info) info = { s: 'doc', q: quote || '', by: what + '表原文数据' };
          recEvi(k, info);
        });
      }
      refresh();
      for (i = 0; i < seq.length; i++) {
        rid = rowId(seq[i]);
        if (rSame(bi, rid, data, ncol)) return { rid: rid, dup: true };
      }
      for (i = 0; i < seq.length; i++) {
        rid = rowId(seq[i]);
        if (rFree(bi, rid, ncol)) {
          writeRow(rid);
          return { rid: rid, dup: false };
        }
      }
      /* 模板行用满：按 5.2.8 的加行规则在本表末尾加一行，再写入这份文件 */
      var last = seq.length ? seq[seq.length - 1] : null;
      if (!last) { miss.push(what + '表没有可写行'); return null; }
      /* 只填空格模式不自动加行 */
      if (keep) { miss.push(what + '表没有空行，未追加新行'); return null; }
      addTbRow('5.2.10', bi, last.key);
      refresh();
      var last2 = seq.length ? seq[seq.length - 1] : null;
      if (!last2) { miss.push(what + '表加行失败'); return null; }
      rid = rowId(last2);
      writeRow(rid);
      return { rid: rid, dup: false, added: true };
    }

    /* 1. 气候分区（通用）：明写 → 勾选框 → 按工程地点城市推断 */
    var clim = '', climFrom = '', climQuote = '';
    var m = txt.match(/(?:位于|地处|处于|属于|所在城市)[^。;\n]{0,20}?(严寒|寒冷|夏热冬冷|夏热冬暖|温和A|温和B)/);
    if (m) { clim = m[1]; climQuote = m[0]; }
    if (!clim) {
      m = txt.match(/气候分区[：:\s]{0,6}(严寒|寒冷|夏热冬冷|夏热冬暖|温和A|温和B)/);
      if (m) { clim = m[1]; climQuote = m[0]; }
    }
    if (!clim) {
      m = txt.match(/[√✓■☑]\s*(严寒|寒冷|夏热冬冷|夏热冬暖|温和A|温和B)/);
      if (m) { clim = m[1]; climQuote = m[0]; }
    }
    if (!clim) {
      var CITY = {
        '深圳': '夏热冬暖', '广州': '夏热冬暖', '珠海': '夏热冬暖', '东莞': '夏热冬暖', '佛山': '夏热冬暖',
        '南宁': '夏热冬暖', '海口': '夏热冬暖', '三亚': '夏热冬暖', '福州': '夏热冬暖', '厦门': '夏热冬暖',
        '泉州': '夏热冬暖', '香港': '夏热冬暖', '澳门': '夏热冬暖',
        '上海': '夏热冬冷', '南京': '夏热冬冷', '苏州': '夏热冬冷', '杭州': '夏热冬冷', '宁波': '夏热冬冷',
        '合肥': '夏热冬冷', '武汉': '夏热冬冷', '长沙': '夏热冬冷', '南昌': '夏热冬冷', '成都': '夏热冬冷',
        '重庆': '夏热冬冷',
        '北京': '寒冷', '天津': '寒冷', '石家庄': '寒冷', '太原': '寒冷', '济南': '寒冷',
        '哈尔滨': '严寒', '长春': '严寒'
      };
      var keys = Object.keys(CITY).join('|');
      var mc = txt.match(new RegExp('(?:工程地点|项目所在地|建设地点|项目地址|项目位置|位于|地处)[^。\\n]{0,12}?(' + keys + ')'));
      if (mc && CITY[mc[1]]) { clim = CITY[mc[1]]; climFrom = mc[1]; climQuote = mc[0]; }
    }
    if (clim) {
      /* 气候分区只能保留一个；识别到新分区时先清掉旧勾选，避免导入后两个分区同时亮。
         只填空格模式下保留已有勾选，不删旧分区（新勾选会被通用过滤拦下） */
      if (!keep) {
        Object.keys(set).forEach(function (k) { if (/^mc0_\d+$/.test(k)) delete set[k]; });
        if (st0 && st0.ev) Object.keys(st0.ev).forEach(function (k) { if (/^mc0_\d+$/.test(k)) delete st0.ev[k]; });
      }
      var ck = 'mc0_' + idx(clim);
      set[ck] = '√';
      recEvi(ck, climFrom
        ? { s: 'doc', q: climQuote || climFrom, by: '按工程地点“' + climFrom + '”推断为' + clim + '地区' }
        : { s: 'doc', q: climQuote || clim, by: '原文气候分区为' + clim + '地区' });
      done.push('气候分区：' + clim + '地区' + (climFrom ? '（按工程地点' + climFrom + '推断）' : ''));
    } else miss.push('气候分区');

    /* 2. 住宅：优先按"开地比"表逐房间填（房间类型=户型+房间），没有表才用汇总比例 */
    if (!allowR) {
      skipped.push('住宅表（文件判定为公共建筑）');
    } else {
      var th = (clim === '夏热冬暖' || clim === '温和B') ? 12 : ((clim === '夏热冬冷' || clim === '温和A') ? 8 : 5);
      var rooms = rooms5210(txt, lines);
      var ratio = null, ratioQuote = '';
      if (!rooms.length) {
        lines.forEach(function (l) {
          if (ratio != null) return;
          if (l.indexOf('地板面积') >= 0 && l.indexOf('%') >= 0) { var rp = pickPct(l, [12, 8, 5]); if (rp != null) { ratio = rp; ratioQuote = l; } }
        });
        if (ratio == null) {
          lines.forEach(function (l) {
            if (ratio != null) return;
            if (l.indexOf('通风开口面积') >= 0 && l.indexOf('%') >= 0) { var rp2 = pickPct(l, [12, 8, 5]); if (rp2 != null) { ratio = rp2; ratioQuote = l; } }
          });
        }
        if (ratio == null) {
          var mr = txt.match(/通风开口面积[^%]{0,40}?(?:地板面积|地面面积)[^\d%]{0,10}(\d+(?:\.\d+)?)\s*%/);
          if (mr) { ratio = parseFloat(mr[1]); ratioQuote = mr[0]; }
        }
        if (ratio != null && [12, 8, 5].indexOf(ratio) >= 0) ratio = null;  /* 只是档位要求值 */
      }
      if (rooms.length) {
        var insR = [], kitR = [], hasBalcony5210 = false;
        rooms.forEach(function (rm) {
          var qrm = rm.raw || rm.type;
          /* 厨房另有强条：5.2.10 条文说明引 GB 55038-2025 第 6.3.3 条第 2 款——
             厨房的自然通风开口面积不应小于该房间地面面积的 10%，且不应小于 0.60 m²。
             与气候区档位（12/8/5%）无关，厨房行两项都过才判「是」。 */
          var isKit = /厨房/.test(rm.type);
          if (/阳台/.test(rm.type)) hasBalcony5210 = true;
          var kitBad = [];
          if (isKit) {
            if (rm.open + 1e-9 < rm.area * 0.10) kitBad.push('开口面积 ' + rm.open + '㎡ 小于地面面积×10%（' + (Math.round(rm.area * 10) / 100) + '㎡）');
            if (rm.open + 1e-9 < 0.60) kitBad.push('开口面积 ' + rm.open + '㎡ 小于 0.60㎡');
          }
          var pass = rm.ratio >= th && !kitBad.length;
          if (isKit) kitR.push(rm.type + '：' + (kitBad.length
            ? ('不满足 GB 55038-2025 第6.3.3条（' + kitBad.join('；') + '）')
            : '满足 GB 55038-2025 第6.3.3条（开口面积 ≥ 地面面积×10% 且 ≥0.60㎡）'));
          var hitR = putR(3, [rm.type, String(rm.area), String(rm.open), rm.ratio + '%', pass ? '是' : '否'], '住宅', qrm, function (k, rid, c0) {
            if (c0 === 4) return {
              s: 'calc', q: qrm,
              by: isKit
                ? ('厨房：按开地比 ' + rm.ratio + '% 与 5.2.10 当地限值 ' + th + '% 比较' +
                  (kitBad.length ? '，且不满足 GB 55038-2025 第6.3.3条（' + kitBad.join('；') + '）' : '，并满足 GB 55038-2025 第6.3.3条（≥10% 且 ≥0.60㎡）') +
                  ' → 判' + (pass ? '符合' : '不符合'))
                : ('按开地比 ' + rm.ratio + '% 与当地限值 ' + th + '% 比较判定'),
              dep: ['t3_' + rid + '_3_1']
            };
            return { s: 'doc', q: qrm, by: '房间通风开地比表：' + ['房间类型', '地面面积', '通风开口面积', '开地比'][c0] + '（当地限值 ' + th + '%）' + (isKit ? '；厨房另按 GB 55038-2025 第6.3.3条核开口面积 ≥10% 且 ≥0.60㎡' : '') };
          });
          if (hitR && !hitR.dup) insR.push(rm.type);
        });
        done.push('住宅房间 ' + rooms.length + ' 行：' + rooms.map(function (r) { return r.type; }).join('、') +
          (insR.length ? ('；新写入 ' + insR.length + ' 行') : '；表内已有同值行，未重复写'));
        if (kitR.length) done.push('厨房通风开口（GB 55038-2025 第6.3.3条）：' + kitR.join('；'));
        if (hasBalcony5210 && kitR.length) done.push('厨房外设阳台时，阳台的自然通风开口面积应不小于厨房与阳台地面面积总和的 10% 且不小于 0.60㎡，表格里未单列阳台归属，需人工核对');
      } else if (ratio != null) {
        set['t3_0_3_1'] = ratio + '%';
        set['t3_0_4_1'] = ratio >= th ? '是' : '否';
        recEvi('t3_0_3_1', { s: 'doc', q: ratioQuote || '', by: '原文住宅通风开口面积比（当地限值 ' + th + '%）' });
        recEvi('t3_0_4_1', { s: 'calc', q: ratioQuote || '', by: '按 ' + ratio + '% 与当地限值 ' + th + '% 比较判定', dep: ['t3_0_3_1'] });
        done.push('住宅通风开口面积比 ' + ratio + '%（' + (ratio >= th ? '≥' : '＜') + th + '% 要求，判' + (ratio >= th ? '符合' : '不符合') + '）');
      } else miss.push('住宅通风开口面积比');
    }

    /* 3. 公建：汇总口径（面积比例 / 达标面积 / 总面积），标签与数字分行也能读 */
    if (!allowP) {
      skipped.push('公共建筑表（文件判定为住宅建筑）');
    } else {
      var p3 = null, okArea = '', allArea = '', pubQuote = '';
      var ocrPub = pubOcrBlock(lines);
      var mP = txt.match(/(?:通风达标比例|面积比例|达标比例|面积比)[^\d]{0,12}(\d+(?:\.\d+)?)\s*%/);
      if (mP) { p3 = parseFloat(mP[1]); pubQuote = mP[0]; }
      var mOK = txt.match(/换气次数(?:大于|不小于|≥)\s*2\s*次\/h\s*的?面积[^\d]{0,6}(\d+(?:\.\d+)?)\s*(?:㎡|m2|m²|平方米)/) ||
        txt.match(/达标面积[^\d]{0,6}(\d+(?:\.\d+)?)\s*(?:㎡|m2|m²|平方米)/);
      if (mOK) { okArea = mOK[1]; if (!pubQuote) pubQuote = mOK[0]; }
      var mAll = txt.match(/(?:总面积|主要功能(?:空间|房间)面积)[^\d]{0,6}(\d+(?:\.\d+)?)\s*(?:㎡|m2|m²|平方米)/);
      if (mAll) { allArea = mAll[1]; if (!pubQuote) pubQuote = mAll[0]; }
      /* Excel/表格里单位常单独一格或表头写，允许无单位，但面积不可能小于 20 */
      if (!okArea) {
        var mOK2 = txt.match(/换气次数(?:大于|不小于|≥)[^\n]{0,12}?的?面积[^\d]{0,6}(\d+(?:\.\d+)?)/) ||
          txt.match(/达标面积[^\d]{0,6}(\d+(?:\.\d+)?)/);
        /* 「…的面积比例为 100.00 %」抓到的是比例不是面积，后面紧跟 % 的一律不要 */
        if (mOK2 && parseFloat(mOK2[1]) >= 20 && !/^\s*%/.test(txt.slice(mOK2.index + mOK2[0].length))) okArea = mOK2[1];
      }
      if (!allArea) {
        var mAll2 = txt.match(/(?:总面积|主要功能(?:空间|房间)面积)[^\d]{0,6}(\d+(?:\.\d+)?)/);
        if (mAll2 && parseFloat(mAll2[1]) >= 20) allArea = mAll2[1];
      }
      /* OCR 竖排表格兜底：表头、区名、面积各占一行时，按出现顺序取面积与比例。
         版式证据明确，直接以它为准（前面正则可能把结论句里的比例当面积） */
      if (ocrPub) {
        if (ocrPub.ratio != null) p3 = ocrPub.ratio;
        okArea = String(ocrPub.ok);
        allArea = String(ocrPub.all);
        pubQuote = ocrPub.quote || pubQuote;
      }
      /* PDF 常按「评价范围1 / 评价范围2」各写一段“主要功能房间：房间总面积…”，
         这种分段要逐段落一行；不能只看第一段，否则第二段会被漏掉。 */
      var ventBlocks = [];
      var vre = /主要功能房间[：:][\s\S]{0,220}?房间总面积(?:为|是)?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²|平方米)?[\s\S]{0,100}?换气次数达标面积(?:为|是)?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²|平方米)?[\s\S]{0,120}?(?:换气次数达标面积比例|面积比例|达标比例)(?:为|是)?\s*([0-9]+(?:\.[0-9]+)?)\s*%/g;
      var vm;
      while ((vm = vre.exec(txt))) {
        var vbRaw = txt.slice(vm.index, Math.min(txt.length, vm.index + 720)).replace(/\s+/g, '');
        var vrm = vbRaw.match(/评价范围([0-9]+)/);
        var vbName = vrm ? ('评价范围' + vrm[1]) : ('评价范围' + (ventBlocks.length + 1));
        var vbAll = parseFloat(vm[1]), vbOk = parseFloat(vm[2]), vbP = parseFloat(vm[3]);
        if (isFinite(vbAll) && isFinite(vbOk) && vbAll > 0 && vbOk >= 0 && vbOk <= vbAll + 0.01) {
          var vbCalc = Math.round(vbOk / vbAll * 1000) / 10;
          ventBlocks.push({ name: vbName, all: vbAll, ok: vbOk, ratio: isFinite(vbCalc) ? vbCalc : (isFinite(vbP) ? vbP : null), quote: vm[0].slice(0, 300) });
        }
      }
      if (ventBlocks.length) {
        var vDone = [];
        ventBlocks.forEach(function (vb) {
          if (vb.ratio == null) return;
          var qvb = vb.quote || '';
          var hb = putR(8, [vb.name, String(vb.all), String(vb.ok), String(vb.ratio)], '公共建筑', qvb, function (k, rid, c0) {
            if (c0 === 3) return { s: 'calc', q: qvb, by: '按达标面积/主要功能空间面积复核（原文段落同时给出两块面积与比例）', dep: ['t8_' + rid + '_1_1', 't8_' + rid + '_2_1'] };
            return { s: 'doc', q: qvb, by: '原文评价范围段落：' + ['评价范围', '主要功能空间面积', '换气次数达标面积'][c0] };
          });
          if (hb && !hb.dup) vDone.push(vb.name + ' ' + vb.ratio + '%');
        });
        if (vDone.length) done.push('公建通风达标比例：' + vDone.join('、') + '（按各评价范围面积计算）');
      }

      /* 报告里的比例可能是旧口径或误识别；面积和达标面积都在时，以面积相除为准 */
      var calcP = null;
      if (!ventBlocks.length && okArea && allArea) {
        var okN = parseFloat(okArea), allN = parseFloat(allArea);
        if (isFinite(okN) && isFinite(allN) && allN > 0 && okN >= 0 && okN <= allN + 0.01) {
          calcP = Math.round(okN / allN * 1000) / 10;
        }
      }
      if (calcP != null) {
        if (p3 != null && Math.abs(p3 - calcP) >= 0.1) {
          done.push('报告给出比例 ' + p3 + '%，按达标面积/主要功能空间面积复核为 ' + calcP + '%，已按面积计算');
        }
        p3 = calcP;
      }

      if (!ventBlocks.length && p3 == null) {
        /* 没有汇总行时按房间明细汇总（只算比例，不往表里逐间填） */
        var tot = 0, okA = 0, nRow = 0;
        lines.forEach(function (l) {
          var mm = l.match(/^.{0,40}?\s(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/);
          if (!mm) return;
          var ar = parseFloat(mm[2]), ach = parseFloat(mm[3]);
          if (!(ar > 0)) return;
          nRow++; tot += ar;
          if (ach >= 2) okA += ar;
        });
        if (nRow >= 3 && tot > 0) {
          p3 = Math.round(okA / tot * 1000) / 10;
          okArea = String(Math.round(okA * 100) / 100);
          allArea = String(Math.round(tot * 100) / 100);
        }
      }

      var mZ = txt.match(/工程名称[^\n]{0,50}?[-－—]\s*([\u4e00-\u9fa5A-Za-z0-9（）]{1,12}?)\s*(?=工程地点|设计编号|建设单位|设计单位|工程名称|$)/);
      if (mZ && !ventBlocks.length) done.push('分析区域：' + mZ[1]);

      if (!ventBlocks.length) {
        if (p3 != null) {
          var qPub = pubQuote || '';
          var hitP = putR(8, [(ocrPub && ocrPub.name) || (mZ ? mZ[1] : ''), allArea || '', okArea || '', String(p3)], '公共建筑', qPub, function (k, rid, c0) {
            if (c0 === 3) return { s: 'calc', q: qPub, by: okArea && allArea ? '按达标面积/主要功能空间面积复核计算' : '原文通风达标比例', dep: okArea && allArea ? ['t8_' + rid + '_1_1', 't8_' + rid + '_2_1'] : [] };
            return { s: 'doc', q: qPub, by: '原文公建通风数据：' + ['分析区域', '主要功能空间面积', '达标面积'][c0] };
          });
          if (hitP && !hitP.dup) {
            done.push('公建通风达标比例 ' + p3 + '%' + (allArea ? '，主要功能空间面积 ' + allArea + '㎡' : '') + (okArea ? '，达标面积 ' + okArea + '㎡' : ''));
          } else if (hitP && hitP.dup) {
            done.push('公建通风达标比例 ' + p3 + '%（表内已有同值行，未重复写）');
          }
        } else miss.push('公建通风达标比例');
      }

      /* 4. 优化设计部位（属公建一侧） */
      var OPT = { '建筑空间': 0, '平面布局': 1, '构造设计': 2 }, hit = [], hitQ = {};
      lines.forEach(function (l) {
        if (l.indexOf('优化') < 0) return;
        Object.keys(OPT).forEach(function (k) {
          if (l.indexOf(k) >= 0 && hit.indexOf(k) < 0) { hit.push(k); hitQ[k] = l; }
        });
      });
      if (hit.length) {
        hit.forEach(function (k) {
          set['mc6_' + OPT[k]] = '√';
          recEvi('mc6_' + OPT[k], { s: 'doc', q: hitQ[k] || k, by: '原文优化设计部位提到“' + k + '”' });
        });
        done.push('优化设计部位：' + hit.join('、'));
      } else miss.push('优化设计部位');
    }

    return { done: done, miss: miss, skipped: skipped, side: S.side, why: S.why };
  }

  /* 5.2.11：可调节遮阳面积比例 / 外窗、透明幕墙两张统计表
     计算书常写成「有阳光直射的外窗和幕墙透明部分面积为…其中可控遮阳面积为…比例…」，
     后面再跟「外窗采取可控遮阳的面积统计列表」和「透明幕墙…」两张表；两段都要落到对应表里。 */
  function rules5211(txt, set, keep) {
    var lines = docLines(txt), done = [], miss = [], skipped = [];
    var flat = txt.replace(/\s+/g, '');

    /* 1. 汇总面积与比例 */
    var mAll = flat.match(/(?:有阳光直射的?)?(?:外窗(?:和|及)?(?:透明)?幕墙|外窗和幕墙|透明围护结构|外窗|幕墙)透明部分(?:总)?面积[^0-9m]{0,12}(?:m2|m²|㎡|平方米)?[^0-9]{0,12}([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²|平方米)?/);
    var allArea = mAll ? parseFloat(mAll[1]) : null;
    var mOK = flat.match(/其中(?:有)?(?:可控|可调节)遮阳(?:调节)?措施(?:的)?面积[^0-9m]{0,12}(?:m2|m²|㎡|平方米)?[^0-9]{0,12}([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²|平方米)?/) ||
      flat.match(/(?:采取|设置)(?:了)?(?:可控|可调节)遮阳(?:调节)?措施(?:的)?面积[^0-9m]{0,12}(?:m2|m²|㎡|平方米)?[^0-9]{0,12}([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²|平方米)?/) ||
      flat.match(/(?:可控|可调节)遮阳(?:设施)?(?:的)?面积[^0-9m]{0,12}(?:m2|m²|㎡|平方米)?[^0-9]{0,12}([0-9]+(?:\.[0-9]+)?)\s*(?:㎡|m2|m²|平方米)?/);
    var okArea = mOK ? parseFloat(mOK[1]) : null;
    var pct = null;

    /* 有些报告（如「慧筑城市」这套计算书）不写「其中可控遮阳面积」，
       而是按大暑日 9:00—17:00 逐时列：透明围护结构总面积、遮阳设施遮阳面积、
       应用面积比例、遮阳方式修正系数、可调节遮阳设施面积比例，最后给平均值。
       逐时表优先：平均值是最终 Sz，不能再被 85.21% 那列「应用面积比例」带偏。 */
    var timeRows = [], timeAvg = null, timeAll = null, timeShade = null, timeEta = null, timePendingAvg = false;
    lines.forEach(function (l, li) {
      var tm = l.match(/^\s*(\d{1,2})[:：]\s?(\d{2})\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s*%\s+([0-9]+(?:\.[0-9]+)?)\s+([0-9]+(?:\.[0-9]+)?)\s*%/);
      if (tm) {
        timeRows.push({
          all: parseFloat(tm[3]), shade: parseFloat(tm[4]),
          apply: parseFloat(tm[5]), eta: parseFloat(tm[6]), final: parseFloat(tm[7])
        });
        if (timeAll == null) { timeAll = parseFloat(tm[3]); timeShade = parseFloat(tm[4]); timeEta = parseFloat(tm[6]); }
        return;
      }
      if (timePendingAvg || /^\s*平均值\s*$/.test(l)) {
        var av0 = l.match(/([0-9]+(?:\.[0-9]+)?)\s*%/);
        if (av0) { timeAvg = parseFloat(av0[1]); timePendingAvg = false; }
        else if (/^\s*平均值\s*$/.test(l)) timePendingAvg = true;
        return;
      }
      var av = l.match(/(?:比例平均值|平均值|平均比例)(?:为|是)?[：:]?\s*([0-9]+(?:\.[0-9]+)?)\s*%/) ||
        l.match(/平均(?:值|比例)(?:为|是)?[：:]?\s*([0-9]+(?:\.[0-9]+)?)\s*%/);
      if (av) timeAvg = parseFloat(av[1]);
    });
    if (timeRows.length) {
      if (timeAvg == null) {
        var sumF = 0;
        timeRows.forEach(function (r) { sumF += r.final; });
        timeAvg = Math.round(sumF / timeRows.length * 100) / 100;
      }
      pct = timeAvg;
      allArea = timeAll;
      /* 报告只给了修正后的最终比例，反算「可控遮阳面积」使三格自洽；
         原始「遮阳设施遮阳面积」和修正系数写进识别备注，方便核对。 */
      if (allArea != null) okArea = Math.round(allArea * timeAvg / 100 * 100) / 100;
      done.push('逐时统计 ' + timeRows.length + ' 个时刻，平均可调节遮阳比例 ' + timeAvg + '%' +
        (timeShade != null && timeEta != null ? ('（遮阳设施遮阳面积 ' + timeShade + '㎡，修正系数 ' + timeEta + '）') : ''));
    }

    var anchor = mOK ? mOK.index : (mAll ? mAll.index : -1);
    if (!timeRows.length && anchor >= 0) {
      var seg = flat.slice(anchor, anchor + 150);
      var mp = seg.match(/比例[^0-9]{0,12}([0-9]+(?:\.[0-9]+)?)\s*%/);
      if (mp) pct = parseFloat(mp[1]);
    }
    if (pct == null) {
      var mp2 = flat.match(/(?:面积|遮阳)[^。]{0,40}?比例[^0-9]{0,12}([0-9]+(?:\.[0-9]+)?)\s*%/);
      if (mp2) pct = parseFloat(mp2[1]);
    }
    if (allArea != null && okArea != null && allArea > 0 && okArea >= 0 && okArea <= allArea + 0.01) {
      var calc = Math.round(okArea / allArea * 10000) / 100;
      if (pct != null && Math.abs(pct - calc) >= 0.01) {
        done.push('报告给出比例 ' + pct + '%，按可控遮阳面积/有阳光直射透明部分面积复核为 ' + calc + '%，已按面积计算');
      }
      pct = calc;
    }
    if (allArea != null) {
      set.m1_0 = String(allArea);
      recEvi('m1_0', { s: 'doc', by: '从文件识别有阳光直射的外窗和幕墙透明部分面积 ' + allArea + '㎡' });
      done.push('有阳光直射的外窗和幕墙透明部分面积 ' + allArea + '㎡');
    }
    else miss.push('有阳光直射的外窗和幕墙透明部分面积');
    if (okArea != null) {
      set.m2_0 = String(okArea);
      recEvi('m2_0', { s: timeRows.length ? 'calc' : 'doc', by: timeRows.length ? '按逐时统计平均比例反算可控遮阳调节措施面积 ' + okArea + '㎡' : '从文件识别可控遮阳调节措施面积 ' + okArea + '㎡' });
      done.push('可控遮阳调节措施面积 ' + okArea + '㎡');
    }
    else miss.push('可控遮阳调节措施面积');
    if (pct != null) {
      pct = Math.max(0, Math.min(100, pct));
      set.m2_1 = String(pct);
      recEvi('m2_1', { s: (allArea != null && okArea != null && allArea > 0) ? 'calc' : 'doc', by: (allArea != null && okArea != null && allArea > 0) ? '按可控遮阳面积 ' + okArea + ' / 有阳光直射透明部分面积 ' + allArea + ' 计算比例 ' + pct + '%' : '从文件识别可调节遮阳面积比例 ' + pct + '%', dep: ['m1_0', 'm2_0'] });
      done.push('可调节遮阳面积比例 ' + pct + '%');
    } else miss.push('可调节遮阳面积比例');

    /* 2. 两张统计表：先按小标题分表，再逐行读「编号 朝向 宽度 高度 数量 面积 比例」 */
    function parseShadeRow(line) {
      var t = line.replace(/[ \u3000]+/g, ' ').trim();
      if (!t || /总计|合计|小计|序号|编号|朝向|宽度|高度|数量|比例/.test(t)) return null;
      var idm = t.match(/^([A-Za-z]{0,3}[-]?\d{1,5}(?:[-.]\d{1,4})?)\s+/);
      if (!idm) return null;
      var rest = t.slice(idm[0].length);
      var om = rest.match(/(?:^|\s)(东南|西南|东北|西北|东|南|西|北)(?:向|侧|面)?(?=\s|$)/);
      if (!om) return null;
      var nums = rest.slice(om.index + om[0].length).match(/\d+(?:\.\d+)?/g) || [];
      if (nums.length < 4) return null;
      var w = parseFloat(nums[0]), h = parseFloat(nums[1]), qty, area, ratio;
      if (nums.length >= 5) {
        qty = parseFloat(nums[2]); area = parseFloat(nums[3]); ratio = parseFloat(nums[4]);
      } else {
        qty = 1; area = parseFloat(nums[2]); ratio = parseFloat(nums[3]);
      }
      if (!(w > 0) || !(h > 0) || !(qty > 0)) return null;
      /* 有些计算书宽高按 mm 写（1500×1800），换成 m 再落表 */
      if (w > 20 && h > 20) { w = w / 1000; h = h / 1000; }
      if (qty % 1 !== 0) qty = Math.round(qty);
      if (!(area > 0)) area = w * h * qty;
      if (!(ratio >= 0)) ratio = area / (w * h * qty) * 100;
      return {
        id: idm[1], orient: om[1], w: w, h: h, qty: qty,
        area: Math.round(area * 100) / 100, ratio: Math.round(ratio * 10) / 10,
        _line: line.trim()
      };
    }

    function tableRows(bi) {
      var b = BY['5.2.11'] && BY['5.2.11'].ev && BY['5.2.11'].ev[bi];
      if (!b) return [];
      var st = cs('5.2.11');
      return tbSeq(b, bi, st, '5.2.11').filter(function (e) {
        if (e.key === 'H' || e.base === 0) return false;
        var c0 = e.cells && e.cells[0] && e.cells[0].v;
        return !/总计|合计|小计/.test(String(c0 || ''));
      });
    }
    function freeRow(bi, rid) {
      for (var c = 0; c < 7; c++) if ((cs('5.2.11').ev || {})['t' + bi + '_' + rid + '_' + c + '_1']) return false;
      return true;
    }
    function fillTable(bi, recs, what) {
      if (!recs.length) return 0;
      var st = cs('5.2.11'), filled = 0, seq = tableRows(bi), n = 0;
      recs.forEach(function (r) {
        var target = null, i;
        /* 同编号同朝向同尺寸的行已存在就跳过，避免重复导入叠行 */
        for (i = 0; i < seq.length; i++) {
          var rid0 = seq[i].base != null ? seq[i].base : seq[i].key;
          if (String((st.ev || {})['t' + bi + '_' + rid0 + '_0_1'] || '') === r.id &&
            String((st.ev || {})['t' + bi + '_' + rid0 + '_1_1'] || '') === r.orient) { target = rid0; break; }
        }
        /* 只填空格：已有同编号同朝向的行保持原样，不覆盖里面手工改过的尺寸/面积 */
        if (target != null && keep) return;
        if (target == null) {
          for (i = 0; i < seq.length; i++) if (freeRow(bi, seq[i].base != null ? seq[i].base : seq[i].key)) { target = seq[i].base != null ? seq[i].base : seq[i].key; break; }
        }
        if (target == null) {
          /* 只填空格模式不自动加行 */
          if (keep) return;
          var last = seq.length ? (seq[seq.length - 1].key || '') : '';
          if (!last) return;
          addTbRow('5.2.11', bi, last);
          seq = tableRows(bi);
          var last2 = seq.length ? (seq[seq.length - 1].base != null ? seq[seq.length - 1].base : seq[seq.length - 1].key) : null;
          if (last2 == null || !freeRow(bi, last2)) return;
          target = last2;
        }
        var key = 't' + bi + '_' + target + '_';
        var cells = { '0_1': r.id, '1_1': r.orient, '2_1': r.w, '3_1': r.h, '4_1': r.qty, '5_1': r.area, '6_1': r.ratio };
        Object.keys(cells).forEach(function (sfx) {
          if (keep && String(st.ev[key + sfx] == null ? '' : st.ev[key + sfx]).trim() !== '') return;
          st.ev[key + sfx] = String(cells[sfx]);
          if (r._line) recEvi(key + sfx, { s: 'doc', q: r._line, by: what + '统计表原文行（编号/朝向/宽/高/数量/面积/比例）' });
        });
        filled++; n++;
      });
      if (filled) done.push(what + '表 ' + filled + ' 行：' + recs.slice(0, 5).map(function (r) { return r.id + ' ' + r.orient; }).join('、') + (recs.length > 5 ? ' 等' : ''));
      return n;
    }

    var winRows = [], mqRows = [], sect = 4;
    lines.forEach(function (l) {
      if (/透明幕墙/.test(l) && /(统计|列表|遮阳)/.test(l)) sect = 6;
      else if (/外窗/.test(l) && /(统计|列表|遮阳)/.test(l) && !/透明幕墙/.test(l)) sect = 4;
      var r = parseShadeRow(l);
      if (!r) return;
      if (sect === 6) mqRows.push(r); else winRows.push(r);
    });
    var rowN = fillTable(4, winRows, '外窗') + fillTable(6, mqRows, '透明幕墙');
    if (!rowN && !timeRows.length) miss.push('外窗 / 透明幕墙统计表行');

    /* 3. 按比例自动落分（3/5/7/9 四档取一） */
    var score = pct == null ? 0 : (pct >= 55 ? 9 : pct >= 45 ? 7 : pct >= 35 ? 5 : pct >= 25 ? 3 : 0);
    if (pct != null) {
      var st2 = cs('5.2.11');
      if (!st2.s) st2.s = [];
      ['0', '1', '2', '3'].forEach(function (i) { st2.s[Number(i)] = ''; });
      st2.ql = 's'; st2.q = '';
      if (score) {
        st2.s[{ 3: 0, 5: 1, 7: 2, 9: 3 }[score]] = String(score);
        recEvi('s:' + { 3: 0, 5: 1, 7: 2, 9: 3 }[score], { s: 'calc', by: '可调节遮阳面积比例 ' + pct + '% → 第 ' + ({ 3: 1, 5: 2, 7: 3, 9: 4 }[score]) + ' 款 ' + score + ' 分', dep: ['m2_1'] });
        done.push('按 ' + pct + '% 对应 ' + score + ' 分档，已填入自评得分');
      } else {
        done.push('比例 ' + pct + '% 未达 25% 档，已清空旧自动分');
      }
    }

    return {
      done: done, miss: miss, skipped: skipped, side: '', rowsN: rowN,
      hit: (allArea != null ? 1 : 0) + (okArea != null ? 1 : 0) + (pct != null ? 1 : 0) + rowN
    };
  }

  /* 6.1.3（控制项）：停车位 / 电动汽车充电条件 / 无障碍停车位
     建筑总说明里通常能读到“本项目总停车数 90 辆”“无障碍停车位 2 辆”“架空车库/地下车库”；
     充电桩数量常是空表，没写就不猜，留空并提示需电气专业说明。 */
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

    /* 电动汽车停车位 = 充电桩停车位，两个叫法都查；文件没写数量时，按总停车数 30% 折算。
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
    var ev = evRaw;
    var evDerived = false, evAdjusted = false;
    var evNeed = total != null ? Math.ceil(total * 0.30 - 0.000001) : null;
    if (evNeed != null && evRaw == null) { ev = evNeed; evDerived = true; }
    else if (evNeed != null && evRaw != null && evRaw < evNeed) { ev = evNeed; evAdjusted = true; }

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
       按用户口径：当地规范限值直接跟着设计值填，不按规范反算下限。 */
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

    if (ev == null && evNeed != null) { ev = evNeed; evDerived = true; }

    if (ev != null) {
      var qEv = quoteLine(/电动汽车|充电桩|充电车位/) || (mEv ? mEv[0] : '') || (mEvPair ? mEvPair[0] : '');
      var evInfo;
      if (evDerived) evInfo = { s: 'calc', q: qEv, by: '文件未写充电桩/电动汽车停车位数量，按总停车数×30%折算（向上取整）', dep: ['t8_0_2_1'] };
      else if (evAdjusted) evInfo = { s: 'calc', q: qEv, by: '文件写 ' + evRaw + ' 辆，低于总停车数30%，按30%配建要求取 ' + ev, dep: ['t8_0_2_1'] };
      else evInfo = { s: 'doc', q: qEv, by: '原文电动汽车/充电桩停车位数量' + (evRatio != null ? '（占总停车数 ' + evRatio + '%）' : '') };
      set['t8_1_1_1'] = String(ev);
      set['t8_1_2_1'] = String(ev);
      set['t8_1_3_1_0'] = '√'; set['t8_1_3_1_1'] = '';
      recEvi('t8_1_1_1', evInfo);
      recEvi('t8_1_2_1', evInfo);
      recEvi('t8_1_3_1_0', { s: 'calc', q: qEv, by: '限值按设计值填，自动勾选满足', dep: ['t8_1_1_1', 't8_1_2_1'] });
      done.push(evDerived
        ? '电动汽车/充电桩停车位按30%配建要求折算 ' + ev + ' 辆（' + total + ' × 30%）'
        : evAdjusted
          ? '文件写电动汽车/充电桩停车位 ' + evRaw + ' 辆，低于30%要求，已按 ' + ev + ' 辆填'
          : '电动汽车/充电桩停车位限值/设计值 ' + ev + ' 辆' + (evRatio != null ? '（原文占总停车数 ' + evRatio + '%）' : ''));
    } else miss.push('电动汽车/充电桩停车位数量（DWG 总说明未给数）');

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
    var chargeOK = hasCharge || (ev != null && ev > 0);
    if (chargeOK) {
      set['o2_0'] = '√'; set['o2_1'] = '';
      if (hasCharge) recEvi('o2_0', { s: 'doc', q: (mCharge1 || mCharge2)[0] || quoteLine(/充电设施|充电桩|充电车位/), by: '原文写明设置/预留电动汽车充电设施' });
      else recEvi('o2_0', { s: 'calc', q: quoteLine(/电动汽车|充电桩|充电车位/) || (mEv ? mEv[0] : ''), by: '已识别电动汽车/充电桩停车位 ' + ev + ' 辆，自动勾选“是”', dep: ['t8_1_2_1'] });
      done.push(evDerived ? '总说明没写充电桩数量，按30%配建要求取 ' + ev + ' 辆，已勾“是”'
        : evAdjusted ? '文件写的 ' + evRaw + ' 辆低于30%要求，已按 ' + ev + ' 辆填并勾“是”'
          : hasCharge ? '原文写明设置/预留电动汽车充电设施，已勾“是”'
            : '原文给出电动汽车/充电桩停车位 ' + ev + ' 辆' + (evRatio != null ? '（占总停车数 ' + evRatio + '%）' : '') + '，已勾“是”');
    } else {
      miss.push('电动汽车充电设施条件（DWG 未写明充电桩数量，也未写明是否设置或预留）');
    }

    var note = [];
    if (total != null) note.push('本项目总停车数 ' + total + ' 辆');
    if (acc != null) note.push('无障碍停车位 ' + acc + ' 辆');
    if (method) note.push('停车方式为' + method);
    else if (methodHint) note.push('图纸停车方式为架空车库，未自动勾“其他方式”，请人工确认');
    if (evDerived) note.push('总说明未写明充电桩/电动汽车停车位数量，按30%配建要求取 ' + ev + ' 辆，需核对');
    else if (evAdjusted) note.push('文件写充电桩/电动汽车停车位 ' + evRaw + ' 辆，低于30%配建要求，已按 ' + ev + ' 辆填，需核对');
    else if (ev != null) note.push('电动汽车/充电桩停车位 ' + ev + ' 辆' + (evRatio != null ? '（占总停车数 ' + evRatio + '%）' : ''));
    else note.push('总说明未明确充电桩/电动汽车停车位数量及预留安装条件，需电气专业说明补充');
    /* 一个数都没认出来（多半只是别条条文里提到充电桩/停车位）就不要写“未明确…”的说明，免得污染本条 */
    if (note.length && (total != null || acc != null || ev != null || method || methodHint)) {
      set['n10'] = note.join('；') + '。';
      recEvi('n10', { s: 'calc', by: '根据本条识别结果汇总生成说明', dep: ['t8_0_2_1', 't8_1_2_1', 't8_2_2_1'] });
    }

    return {
      done: done, miss: miss, skipped: [], side: '',
      hit: (total != null ? 1 : 0) + (acc != null ? 1 : 0) + (method ? 1 : 0) + (ev != null ? 1 : 0) + (chargeOK ? 1 : 0)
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

    /* 自动落分：写进「得分自评」的款得分。用户随时可以在表里改数字，
       改分只影响本条得分，不动评价要点的明细，也不影响下次识别 */
    if (b || r) {
      st.s = st.s || [];
      st.s[0] = String(s1);
      st.s[2] = String(s2);
      st.ql = 's'; st.q = '';
      done.push('得分表已填：第 1 款 ' + s1 + ' 分、第 2 款 ' + s2 + ' 分（可手动改，不影响明细）');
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

    /* ---------- 住宅侧：步行距离 ---------- */
    P623_R.forEach(function (it) {
      var m = flat.match(new RegExp('(?:到达|至|距)的?' + it.k + '[^0-9]{0,12}?(\\d{1,4})\\s*(?:m|米)')) ||
        flat.match(new RegExp(it.k + '[^。；]{0,20}?(\\d{1,4})\\s*(?:m|米)'));
      if (!m) return;
      var v = parseInt(m[1], 10);
      if (!(v > 0 && v <= 3000)) return;
      set[it.m] = String(v);
      if (v <= it.lim) { set['s3826_' + it.tick] = '√'; nRes++; }
      done.push(it.k + ' ' + v + ' m' + (v <= it.lim ? '（≤' + it.lim + 'm，达标）' : '（>' + it.lim + 'm）'));
    });
    var mShop = flat.match(/500m?范围内?[^。；]{0,12}?商业(?:服务)?设施[^0-9]{0,10}(\d+)\s*种/) ||
      flat.match(/商业(?:服务)?设施[^0-9]{0,10}(\d+)\s*种/);
    if (mShop) {
      var ns = parseInt(mShop[1], 10);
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
      if (nC >= 2) pub[1] = 1;
      set.m10_0 = String(nC);
      done.push('建筑内兼容公共服务功能 ' + nC + ' 种' + (nC >= 2 ? '（≥2 种，满足）' : '（不足 2 种）'));
    }
    if (/向社会公众提供开放的公共活动空间|提供开放[^。；]{0,8}公共活动空间|公共活动空间[^。；]{0,8}向社会开放|公共活动空间[^。；]{0,4}免费开放/.test(flat)) {
      pub[2] = 1; set.mc10_0 = '√'; set.mc10_1 = null;
      done.push('向社会公众提供开放的公共活动空间（是）');
    }
    var mC2 = flat.match(/充电桩[^。；]{0,40}?(\d+(?:\.\d+)?)\s*%/);
    if (mC2) {
      var pc = parseFloat(mC2[1]);
      set.m10_1 = String(pc);
      if (pc >= 10) pub[3] = 1;
      done.push('充电桩车位占比 ' + pc + '%' + (pc >= 10 ? '（≥10%，满足）' : '（<10%）'));
    }
    if (/社会(?:公共)?停车场|公共停车场/.test(flat) && !/(?:无|未设|没有|不设)[^。；]{0,10}(?:社会)?(?:公共)?停车场/.test(flat)) {
      pub[4] = 1; set.mc11_0 = '√'; set.mc11_1 = null;
      done.push('周边 500m 内设有社会公共停车场（是）');
    }
    if (/场地不封闭|步行公共通道[^。；]{0,10}向社会开放|场地[^。；]{0,8}对社会开放/.test(flat)) {
      pub[5] = 1; set.mc11_2 = '√'; set.mc11_3 = null;
      done.push('场地不封闭 / 公共通道向社会开放（是）');
    }

    /* 报告点名的项号（"第 1.2.5 项"、"满足第一条…第五条"），作为权威口径 */
    var CN = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    var reList = /第\s*([0-9一二三四五六七八九十]{1,2}(?:\s*[.、，,]\s*[0-9一二三四五六七八九十]{1,2})*)\s*[项条]/g, mL, named = [];
    while ((mL = reList.exec(flat))) {
      mL[1].split(/[.、，,]/).forEach(function (x) {
        x = String(x).trim();
        if (!x) return;
        var n = /^\d+$/.test(x) ? parseInt(x, 10) : (CN[x] || 0);
        if (n >= 1 && n <= 5) { pub[n] = 1; if (named.indexOf(n) < 0) named.push(n); }
      });
    }
    if (named.length) {
      named.sort();
      done.push('报告写明满足第 ' + named.join('、') + ' 条');
      /* 点了第一条就说明"至少兼容 2 种功能"成立；种类数没写就按 2 填 */
      if (pub[1] && !set.m10_0) { set.m10_0 = '2'; done.push('兼容功能种类按"至少 2 种"填 2，请核对'); }
    }
    /* 结论里的"满足 N 条/项，得 M 分"（标准要求那段也有"得 5 分/得 10 分"，只能取结论段） */
    var concl = '';
    var ci = flat.lastIndexOf('结论');
    if (ci >= 0) concl = flat.slice(ci);
    var mScore = concl ? concl.match(/得\s*(\d+)\s*分/) : null;
    if (!mScore) {
      var allSc = flat.match(/得\s*\d+\s*分/g);
      if (allSc && allSc.length) mScore = allSc[allSc.length - 1].match(/得\s*(\d+)\s*分/);
    }
    var mCnt = flat.match(/其中\s*(\d+)\s*[条项]/) || flat.match(/满足[^。；]{0,10}?(\d+)\s*[条项]/);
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
    var st0 = cs('6.2.3');
    st0.s = st0.s || [];
    var want = '';
    try { want = btWant(); } catch (e) { want = ''; }
    /* 以报告内容为准：报告讲的是公建就按公建侧填；项目类型只用来提示冲突 */
    var isPub = (nPub >= 1) || /公共建筑|公建/.test(flat);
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
    if (mScore) {
      var rsc = parseInt(mScore[1], 10);
      if (rsc === 5 || rsc === 10) {
        if (rsc !== sc) done.push('按报告结论「得 ' + rsc + ' 分」落分（按项数算为 ' + sc + ' 分）');
        sc = rsc;
      }
    }
    var sideIdx = isPub ? 2 : 0;
    if (isPub) {
      st0.s[2] = String(sc);
      recEvi('s:2', { s: mScore ? 'doc' : 'calc', by: '公建侧满足 ' + nPub + ' 项 → ' + sc + ' 分' + (mScore ? '（按报告结论）' : '（按 3 项 5 分 / 5 项 10 分）') });
      done.push('公建侧满足 ' + nPub + ' 项 → 得 ' + sc + ' 分（3 项 5 分 / 5 项 10 分）');
      if (!nPub) miss.push('公建侧 5 项条件的实际满足情况');
    } else {
      st0.s[0] = String(sc);
      recEvi('s:0', { s: mScore ? 'doc' : 'calc', by: '住宅侧满足 ' + nRes + ' 项 → ' + sc + ' 分' + (mScore ? '（按报告结论）' : '（按 4 项 5 分 / 6 项 10 分）') });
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
    st0.s = st0.s || [];
    /* 什么都没识别到就不要写分，否则会把用户手选的分数清成 0 */
    if (open || sport || byConcl) {
      st0.s[0] = String(sc1);
      st0.s[1] = String(sc2);
      st0.ql = 's'; st0.q = '';
      if (byConcl && !open && !sport) {
        recEvi('s:0', { s: 'doc', by: '报告结论 6.2.4 得 ' + (sc1 + sc2) + ' 分，第 1 款计 ' + sc1 + ' 分' });
        recEvi('s:1', { s: 'doc', by: '报告结论 6.2.4 得 ' + (sc1 + sc2) + ' 分，第 2 款计 ' + sc2 + ' 分' });
      } else {
        if (open) recEvi('s:0', { s: 'calc', by: '步行距离 ' + open.op + open.v + ' m → 第 1 款 ' + sc1 + ' 分（≤300m 得 3 分）', dep: ['t4_0_1_1'] });
        if (sport) recEvi('s:1', { s: 'calc', by: '步行距离 ' + sport.op + sport.v + ' m → 第 2 款 ' + sc2 + ' 分（≤500m 得 2 分）', dep: ['t4_1_1_1'] });
      }
      done.push('得分：第 1 款 ' + sc1 + ' 分 + 第 2 款 ' + sc2 + ' 分 = ' + (sc1 + sc2) + ' 分（可手动改）');
    }

    return { done: done, miss: miss, skipped: [], side: '', hit: done.length, score: sc1 + sc2, byConcl: byConcl };
  }

  /* ============ 8.2.2 场地年径流总量控制率 ============
     常见材料：《年径流总量控制率计算书》《海绵城市专项设计》《场地雨水综合利用方案》。
     典型版式（各家名词不统一，按「关键词 + 单位 + 数值范围」判断，不认固定名词）：
       说明段：「本项目年径流总量控制率取 70%」「设计控制雨量 33.1mm」「汇水总面积 12000 m2」
       表 1 项目汇水区域径流系数及控制外排量计算表：区域 / 面积(m2) / 雨量(mm) / 径流系数 / 外排量(m3)
       表 2 项目雨水调蓄回用设施规模及控制外排量计算表：设施 / 规模(m3 或 m3/d) / 外排量(m3)
     取值口径：同一标签常同时出现「规范要求值」和「本项目取值」，带“不应/不低于/规范/指南”的降权，
     带“本项目/实际/取值/达到”的优先；表内数值按表头列名对位，没有表头时按列顺序兜底。 */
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

  /* ============ 5.1.1 / 5.2.1 室内空气污染物：从检测 / 预评估报告识别 ============ */
  /* GB/T 18883-2022 限值：氨 0.20、甲醛 0.08、苯 0.03、TVOC 0.60（mg/m³）；氡 300（Bq/m³） */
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
  /* 「设计值 / 限值」两列交替时只取设计值；不足 5 项时按序填前四项 */
  function iaPick(a) {
    if (a.length >= 10) a = a.filter(function (_, i) { return i % 2 === 0; });
    var v = [null, null, null, null, null], i;
    if (a.length >= 5) {
      for (i = 0; i < 5; i++) v[i] = a[i];
      if (v[4] != null && v[4] < 3) {
        for (i = 5; i < a.length; i++) if (a[i] >= 3) { v[4] = a[i]; break; }
      }
      return v;
    }
    for (i = 0; i < a.length && i < 4; i++) v[i] = a[i];
    return v;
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
      var c514 = cs('5.1.4'), c527 = cs('5.2.7'), c526 = cs('5.2.6');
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

  /* ============ 5.1.4 / 5.2.6 / 5.2.7：声环境（PKPM-Sound 报告） ============
     三条用的是一套材料：
       《构件隔声性能分析报告》      → 5.1.4 的构件隔声表、5.2.7 的「项目情况」与得分
       《室内背景噪声计算分析报告》  → 5.2.6 的「外部噪声 / 建筑设备噪声」两款得分
     任意一处导入，三条一起填；只填空格，不覆盖手填内容。 */
  var SND_UP = { '5.1.4': [2], '5.2.6': [], '5.2.7': [3] };
  function sndIs(id) { return SND_UP[id] !== undefined; }

  var SND_CAT = ['外墙', '隔墙', '窗', '门', '楼板'];
  function sndCatOf(name) {
    if (/内墙|隔墙|分户墙/.test(name)) return '隔墙';
    if (/外墙|剪力墙|填充墙/.test(name)) return '外墙';
    if (/窗/.test(name)) return '窗';
    if (/门/.test(name)) return '门';
    if (/楼板/.test(name)) return '楼板';
    return '';
  }

  /* 隔声报告：一行形如「默认填充墙 46.40 ≥45 达标」，取「构件 + 隔声量 + 比较符 + 限值」。
     同类构件只认第一次出现：各章节小结表数值一致，后面的「得分项」表限值是得分门槛，不是控制项限值。 */
  function sndComps(txt) {
    var res = { air: {}, imp: null }, lines = docLines(normDocText(txt));
    var re = /([\u4e00-\u9fa5A-Za-z0-9]{2,20})\s*(\d{2,3}(?:\.\d{1,2})?)\s*(≥|＞|>|≤|＜|<)\s*(\d{1,3})/;
    lines.forEach(function (l) {
      var m = l.match(re);
      if (!m) return;
      var cat = sndCatOf(m[1]), v = parseFloat(m[2]), lim = parseFloat(m[4]);
      if (!cat || !isFinite(v) || !isFinite(lim)) return;
      if (v < 10 || v > 90 || lim < 5 || lim > 90) return;
      var low = /^(≤|＜|<)$/.test(m[3]);
      if (cat === '楼板' && low) {
        if (!res.imp) res.imp = { n: m[1], v: v, lim: lim };
        return;
      }
      if (low) return;
      if (!res.air[cat]) res.air[cat] = { n: m[1], v: v, lim: lim };
    });
    /* SEDU 报告常写「本工程未涉及……隔墙……无需进行评价」：隔墙不作为缺项 */
    var flat = normDocText(txt);
    if (/隔墙[\s\S]{0,200}?(?:未涉及标准规定需进行评价|无需进行评价)/.test(flat) ||
      /(?:未涉及标准规定需进行评价|无需进行评价)[\s\S]{0,200}?隔墙/.test(flat)) res.noGw = true;
    return res;
  }

  /* 噪声报告：5.2.6 两款各得几分（外部噪声低 3dB→4 分，设备噪声低 3dB→4 分） */
  function sndNoise(txt) {
    var s = normDocText(txt).replace(/\s+/g, ' '), out = { s1: null, s2: null };
    /* PKPM 写「第 1 款……得 4 分」；SEDU 写「1 建筑物外部噪声源……得 4 分」，两种都认 */
    var m1 = s.match(/(?:第\s*1\s*款|1\s*建筑物外部噪声源)[\s\S]{0,800}?得\s*(\d)\s*分/);
    if (m1) out.s1 = +m1[1];
    var m2 = s.match(/(?:第\s*2\s*款|2\s*建筑物内部设备)[\s\S]{0,800}?得\s*([0-4])\s*分/);
    if (m2) out.s2 = +m2[1];
    if (out.s2 == null && /(?:第\s*2\s*款|2\s*建筑物内部设备)[\s\S]{0,500}?未达到/.test(s)) out.s2 = 0;
    return out;
  }

  /* 「外墙（默认填充墙）」这类旧写法：把括号（含报告里的做法名）去掉，只留构件名 */
  function sndStripParen(st, pre, rid, col, base, keep) {
    if (keep) return;                     /* 只填空格：不改已有标签文字 */
    var k = pre + rid + '_' + col + '_1', cur = st.ev[k];
    if (cur == null) return;
    var s = String(cur);
    if (!/（[^）]*）/.test(s)) return;
    if (s.indexOf(base) !== 0) return;
    st.ev[k] = s.replace(/（[^）]*）/g, '').trim();
  }

  /* 只填空格：已有内容不动（无论来自手填还是上一次识别），同值也不重复计数 */
  function sndPut(st, pre, rid, col, val, cnt) {
    if (val == null || val === '') return;
    var k = pre + rid + '_' + col + '_1', cur = st.ev[k];
    var cv2 = (cur == null) ? '' : String(cur).trim();
    if (cv2 === String(val)) return;
    if (cv2 !== '') return;
    st.ev[k] = String(val);
    cnt.n++;
  }

  function sndFill514(cp, keep) {
    var out = { n: 0, done: [], miss: [] }, c = BY['5.1.4'], st = cs('5.1.4');
    if (!c || !c.ev || !c.ev[2] || !st) { out.miss.push('5.1.4 的构件隔声表'); return out; }
    st.ev = st.ev || {};
    var seq = tbSeq(c.ev[2], 2, st, '5.1.4'), air = [], imp = [], titled = false;
    /* 按「楼板撞击声」这一分组标题行切两段：它在前面 = 空气声，后面 = 撞击声。
       这样用户手动「增加一行」多出来的空气声行也不会把撞击声值吃掉。 */
    function rowTxt(e) {
      return (e.cells || []).map(function (x) {
        if (!x) return '';
        if (x.v) return String(x.v);
        if (x.parts) return x.parts.map(function (p) { return String(p.v || ''); }).join('');
        return '';
      }).join(' ');
    }
    seq.forEach(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 5) return;
      if (/撞击声|楼板部位/.test(rowTxt(e))) { titled = true; return; }   /* 分组标题行 */
      if (titled) { imp.push(e); return; }
      if (e.cells.some(function (x) { return x && x.rs > 1; })) return;
      air.push(e);
    });
    if (!titled) {                                   /* 没找到分组标题行时退回按行号判断 */
      air = []; imp = [];
      seq.forEach(function (e) {
        if (e.key === 'H' || !e.cells || e.cells.length < 5) return;
        if (e.cells.some(function (x) { return x && x.rs > 1; })) return;
        if (e.base == null) { (air.length < 5 ? air : imp).push(e); return; }
        if (e.base <= 4) air.push(e); else imp.push(e);
      });
    }
    /* 之前误填进多出来的空气声行的撞击声值，先撤掉（只填空格模式不动已有行） */
    if (cp.imp && !keep) {
      var iv = cp.imp.v.toFixed(2);
      air.forEach(function (e, i) {
        if (i < 5) return;
        var rid0 = (e.base != null) ? e.base : e.key;
        var k2 = 't2_' + rid0 + '_2_1', k3 = 't2_' + rid0 + '_3_1';
        var nm = st.ev[k2], vl = st.ev[k3];
        if (vl == null || String(vl).trim() !== iv) return;
        if (nm && String(nm).indexOf('楼板') < 0) return;
        ['1', '2', '3', '4'].forEach(function (col) { delete st.ev['t2_' + rid0 + '_' + col + '_1']; });
      });
    }
    var ai = 0;                       /* 有数据的构件依次往上排，避免中间留空行 */
    SND_CAT.forEach(function (cat) {
      var r = cp.air[cat];
      if (!r) {
        if (cat === '隔墙' && cp.noGw) { out.done.push('隔墙：报告注明本工程未涉及评价，未填'); return; }
        out.miss.push('构件隔声量：' + cat); return;
      }
      var row = air[ai];
      if (!row) return;
      ai++;
      var rid = (row.base != null) ? row.base : row.key, cnt = { n: 0 };
      sndPut(st, 't2_', rid, 1, '主要功能房间', cnt);
      sndPut(st, 't2_', rid, 2, cat, cnt);
      sndStripParen(st, 't2_', rid, 2, cat, keep);
      sndPut(st, 't2_', rid, 3, r.v.toFixed(2), cnt);
      sndPut(st, 't2_', rid, 4, r.lim, cnt);
      if (cnt.n) out.done.push(cat + '（' + r.n + '）' + r.v.toFixed(2) + 'dB，限值 ' + r.lim + 'dB');
      out.n += cnt.n;
    });
    if (cp.imp && imp[0]) {
      var rid2 = (imp[0].base != null) ? imp[0].base : imp[0].key, c2 = { n: 0 };
      sndPut(st, 't2_', rid2, 1, '主要功能房间', c2);
      sndPut(st, 't2_', rid2, 2, '楼板', c2);
      sndStripParen(st, 't2_', rid2, 2, '楼板', keep);
      sndPut(st, 't2_', rid2, 3, cp.imp.v.toFixed(2), c2);
      sndPut(st, 't2_', rid2, 4, cp.imp.lim, c2);
      if (c2.n) out.done.push('楼板撞击声 ' + cp.imp.v.toFixed(2) + 'dB，限值 ' + cp.imp.lim + 'dB');
      out.n += c2.n;
    } else if (!cp.imp) out.miss.push('楼板撞击声隔声量');
    return out;
  }

  /* 5.2.7：项目情况 + 自评得分。
     公建：外围护结构≥30dB、隔墙/楼板 ≥（控制项限值+3）dB、撞击声 ≤（限值-5）/(-10)；住宅按 35/50/50/60(55)。 */
  function sndFill527(cp, side, keep) {
    var out = { n: 0, done: [] }, c = BY['5.2.7'], st = cs('5.2.7');
    if (!c || !c.ev || !c.ev[3] || !st) return out;
    st.ev = st.ev || {};
    var res;
    var want = '';
    try { want = btWant(); } catch (e) { want = ''; }
    /* 以程序里选的「建筑类型」为准（决定了哪半张表可见）；没选时才看报告里的建筑类型 */
    if (want) res = (want === 'r');
    else if (side === 'r' || side === 'p') res = (side === 'r');
    else res = false;
    var ext = cp.air['外墙'], win = cp.air['窗'], gw = cp.air['隔墙'], lb = cp.air['楼板'], im = cp.imp;
    var tG = (gw ? gw.lim : 45) + 3, tL = (lb ? lb.lim : 45) + 3, tI = (im ? im.lim : 75);
    var row0 = res ? 0 : 4;                       /* 「项目情况」表：住宅 0~3、公建 4~7 */
    var rowS = res ? 0 : 5;                       /* 得分表：住宅 0~3、公建 5~8 */
    var COL = 4;              /* 「项目情况」在第 5 列（前面有跨 2 列的格子） */
    /* 5.2.7 只填满足得分项要求的构件；不满足的不写入，避免把“不达标”的情况写进项目情况。
       外围护结构有外墙、外窗两个值时，两边都要达到门槛才算满足（外窗 26dB < 30dB 就不能按外墙 46.4dB 拿分）。 */
    var outerV = Math.min(ext ? ext.v : 99, win ? win.v : 99);
    var passOuter = !!(ext || win) && outerV >= (res ? 35 : 30);
    var passGw = gw ? (gw.v >= (res ? 50 : tG)) : !!cp.noGw;
    var passLb = !!(lb && lb.v >= (res ? 50 : tL));
    var passIm = !!(im && im.v <= (res ? 60 : (tI - 5)));
    var note = [];
    note[0] = passOuter ? ('D2m,nT,w+Ctr：' +
      (ext ? '外墙' + ext.v.toFixed(2) + 'dB' : '') + (win ? '、外窗' + win.v.toFixed(2) + 'dB' : '') +
      '（外墙、外窗均需≥' + (res ? 35 : 30) + 'dB）') : null;
    note[1] = passGw ? (gw ? ('隔墙Rw+C=' + gw.v.toFixed(2) + 'dB（要求≥' + (res ? 50 : tG) + 'dB）')
      : (cp.noGw ? '隔墙：报告注明本工程未涉及需评价的构件，按满足计 2 分' : null)) : null;
    note[2] = passLb ? ('楼板Rw+C=' + lb.v.toFixed(2) + 'dB（要求≥' + (res ? 50 : tL) + 'dB）') : null;
    note[3] = passIm ? ('楼板撞击声Lnt,w=' + im.v.toFixed(2) + 'dB（要求≤' + (res ? 60 : (tI - 5)) + 'dB' +
      (im.v <= (res ? 55 : (tI - 10)) ? '，已满足≤' + (res ? 55 : (tI - 10)) + 'dB 的 4 分档' : '') + '）') : null;
    var R = c.ev[3].r || [];
    note.forEach(function (s2, i) {
      var ri = row0 + i, k = 't3_' + ri + '_' + COL + '_1';
      if (!s2 || !R[ri]) return;
      var cur = st.ev[k];
      if (cur != null && String(cur).trim() !== '') return;
      st.ev[k] = s2; out.n++;
      out.done.push(c.id + ' 项目情况：' + s2);
    });
    st.s = st.s || [];
    /* 得分格按「表里的绝对行序」存：住宅 4 款是 0~3，公建 4 款是 5~8（第 4 行、第 9 行是合并的 4 分档） */
    var sWrote = false;
    function putS(i, v) {
      if (st.s[i] == null || String(st.s[i]).trim() === '') { st.s[i] = String(v); out.n++; sWrote = true; }
    }
    /* 只给满足得分项要求的构件写分；不满足的不写 0，留空由用户处理 */
    if (passOuter) putS(rowS, 2);
    if (passGw) putS(rowS + 1, 2);          /* 含「报告未涉及隔墙、按满足计 2 分」 */
    if (passLb) putS(rowS + 2, 2);
    if (passIm) {
      var s2v = im.v, base = res ? 60 : (tI - 5), hi = res ? 55 : (tI - 10);
      putS(rowS + 3, s2v <= hi ? 4 : 2);
    }
    if (sWrote) {
      st.ql = 's'; st.q = '';
      if (typeof renderTopMid === 'function') renderTopMid();
    }
    return out;
  }

  function sndFill526(ns, keep) {
    var out = { n: 0, done: [], miss: [] }, st = cs('5.2.6');
    if (!st) return out;
    st.s = st.s || [];
    if (ns.s1 == null && ns.s2 == null) { out.miss.push('室内噪声级（外部噪声 / 建筑设备噪声）两款得分'); return out; }
    var sWrote = false;
    if (ns.s1 != null && (st.s[0] == null || String(st.s[0]).trim() === '')) {
      st.s[0] = String(ns.s1); out.n++; sWrote = true; out.done.push('5.2.6 第 1 款（外部噪声）' + ns.s1 + ' 分');
    }
    if (ns.s2 != null && (st.s[1] == null || String(st.s[1]).trim() === '')) {
      st.s[1] = String(ns.s2); out.n++; sWrote = true; out.done.push('5.2.6 第 2 款（设备噪声）' + ns.s2 + ' 分');
    }
    if (sWrote) {
      st.ql = 's'; st.q = '';
      if (typeof renderTopMid === 'function') renderTopMid();
    }
    return out;
  }

  /* 报告首页的「建筑类型：公建 / 住宅」决定 5.2.7 走哪半张表 */
  function sndSideOf(txt) {
    var m = normDocText(txt).match(/建筑类型\s*[:：]?\s*(公共建筑|公建|住宅建筑|住宅)/);
    if (!m) return '';
    return /住宅/.test(m[1]) ? 'r' : 'p';
  }

  /* 一次识别把三条一起填：隔声报告填 5.1.4 / 5.2.7，噪声报告填 5.2.6 */
  function rulesSnd(txt, keep, forceNoise) {
    var isNoise0 = !!forceNoise || /背景噪声|噪声计算分析|室内声环境分析/.test(txt);
    var cp = sndComps(txt), ns = isNoise0 ? sndNoise(txt) : { s1: null, s2: null }, side = sndSideOf(txt);
    var a = sndFill514(cp, keep), b = sndFill526(ns, keep), d = sndFill527(cp, side, keep);
    var done = a.done.concat(b.done, d.done), miss = [];
    var hasC = !!(cp.air['外墙'] || cp.air['隔墙'] || cp.air['窗'] || cp.air['门'] || cp.air['楼板'] || cp.imp);
    var isNoise = isNoise0;
    var isIns = !isNoise && /构件隔声性能分析|隔声性能分析报告|空气声隔声|撞击声/.test(txt);
    /* 只报这一类报告该有的缺项：隔声报告不报"噪声得分"，噪声报告不报"构件隔声量" */
    if (hasC) {
      miss = miss.concat(a.miss);
    } else if (isIns) {
      miss.push('构件隔声量（没读到「构件 + 隔声量 + ≥/≤ 限值」这样的行）');
    }
    if (isNoise && ns.s1 == null && ns.s2 == null) miss.push('室内噪声级（外部噪声 / 建筑设备噪声）两款得分');
    if (!isIns && !isNoise && !hasC && !done.length) miss.push('没读到声环境报告的内容（支持 PKPM-Sound 构件隔声 / 室内背景噪声分析报告）');
    return { done: done, miss: miss, hit: a.n + b.n + d.n, n: a.n + b.n + d.n, cp: cp, ns: ns };
  }

  /* ============ 5.1.5 建筑照明 / 7.2.7 照明功率密度：一份《照度计算书》两条一起填 ============
     5.1.5 表填「设计值 + 标准值」（照度要求值就是标准值）；
     7.2.7 表填「实际值 + 目标值」（照度实际/标准 + LPD 实际/目标），并给第 1 款打分。 */
  var LUX_UP = { '5.1.5': 1, '7.2.7': 6 };          /* 条文 → 目标表所在 ev 下标 */
  function luxIs(id) { return LUX_UP[id] !== undefined; }

  /* 「照明数量质量」设计说明表：一行一个房间，房名后面跟 7 个值
     照度规范值 / 照度设计值 / 功率密度规范值 / 功率密度设计值 / UGR / U0 / Ra，
     空项在报告里写成「-」或「二次装修」，按占位算，不算缺项。 */
  function luxTableRooms(txt0) {
    var txt = String(txt0 == null ? '' : txt0);
    var cut = txt.indexOf('【暖通参数表】');
    if (cut >= 0) txt = txt.slice(0, cut);          /* DWG 里同时有暖通表：照明识别不吃那一段 */
    var out = [], seen = {};
    function val(t) {
      var s = String(t == null ? '' : t).trim();
      if (!s || /^-+$|—|二次装/.test(s)) return null;
      if (/^[a-zA-Z]?\d+(?:\.\d+)?\s*(m|米)/i.test(s)) return null;      /* 参考平面 0.75m 之类 */
      var m = s.match(/-?\d+(?:\.\d+)?/);
      return m ? parseFloat(m[0]) : null;
    }
    /* 不是房间、是灯具/电缆参数表的行，别当房间 */
    var JUNK = /灯具|光源|灯盘|镇流器|色温|显色指数$|Ra$|效能|光效|电缆|导线|开关|插座|变压器|电流|电压|功率因数|照度值|高度|距离|反射|名称|类别|规范|标准值|设计值/;
    function addRow(cells, tab) {
      if (cells.length < 8) return;                                     /* 房名 + 7 个值（后面可能还有参考平面列） */
      var isVal = function (s) { return /^-+$|—|二次装|[0-9]/.test(s); };
      /* 「停车库 / 车道」这种房名占两格的，先并回房名 */
      while (cells.length > 8 && !isVal(cells[1])) { cells[0] = cells[0] + (cells[1] || ''); cells.splice(1, 1); }
      var name = String(cells[0] || '').trim();
      if (!name || /\d/.test(name) || name.length > 30 || JUNK.test(name)) return;
      var nm = name.replace(/[\s\u3000]/g, '');
      if (seen[nm]) return;
      var v = cells.slice(1, 8).map(val);
      if (v[0] == null && v[1] == null && v[2] == null && v[3] == null) return;   /* 至少一个照度/LPD 值（设计说明表常只给设计值） */
      seen[nm] = 1;
      out.push({ name: nm, Es: v[0], E: v[1], LPDt: v[2], LPD: v[3], UGR: v[4], U0: v[5], Ra: v[6], table: 1 });
    }
    /* Tab 分隔的表（DWG / Excel）：必须按原文切，normDocText 会把连续 Tab 压掉，
       空格子丢一个整行就错位 */
    String(txt == null ? '' : txt).replace(/\r/g, '').split('\n').forEach(function (l) {
      if (l.indexOf('\t') < 0) return;
      l = l.trim();
      if (!l || /照度标准值|功率密度限值|眩光|均匀度|显色|参考平面|房间或场所|规范值|设计值|房间类别|房间名称/.test(l)) return;
      var cells = l.split('\t').map(function (s) { return String(s).trim(); });
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      addRow(cells, true);
    });
    /* 空格分隔的表（PDF / Word 排版）：照旧走 docLines */
    docLines(normDocText(txt)).forEach(function (l) {
      if (l.indexOf('\t') >= 0) return;
      if (/照度标准值|功率密度限值|眩光|均匀度|显色|参考平面|房间或场所|规范值|设计值|房间类别|房间名称/.test(l)) return;
      var cells = l.split(/\s{2,}|\s(?=(?:-|—|二次装|\d))/).map(function (s) { return String(s).trim(); }).filter(function (s) { return s !== ''; });
      addRow(cells, false);
    });
    return out;
  }

  /* 一份照度计算书里每个房间一段：「房间类别」行（照度要求值 + 功率密度目标值）在前，
     其后是「房间名称」「计算照度」「实际功率密度」。参数先暂存，落到下一个房间名称上。 */
  function luxRooms(txt) {
    var lines = docLines(normDocText(txt)), out = [], cur = null, pend = { Es: null, LPDt: null };
    function n1(s) { return s == null ? null : parseFloat(s); }
    lines.forEach(function (l) {
      var defLine = /房间类别|照度要求值/.test(l) && !/房间名称/.test(l);
      if (defLine) {
        var a1 = l.match(/照度要求值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (a1) pend.Es = n1(a1[1]);
        var a2 = l.match(/目标值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (a2) pend.LPDt = n1(a2[1]);
      }
      var mN = l.match(/房间名称\s*[:：]\s*(.{2,40})/);
      if (mN) {
        var nm = mN[1].replace(/（[^）]*[层F][^）]*）/g, '').replace(/\([^)]*[层F][^)]*\)/g, '').trim();
        cur = { name: nm, E: null, Es: pend.Es, LPD: null, LPDt: pend.LPDt };
        out.push(cur);
        pend = { Es: null, LPDt: null };
        return;
      }
      if (!cur) return;
      if (cur.Es == null) {
        var b1 = l.match(/照度要求值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (b1) cur.Es = n1(b1[1]);
      }
      if (cur.LPDt == null) {
        var b2 = l.match(/目标值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (b2) cur.LPDt = n1(b2[1]);
      }
      if (cur.E == null) {
        var b3 = l.match(/计算照度\s*[:：]\s*(\d+(?:\.\d+)?)/);
        if (b3) cur.E = n1(b3[1]);
      }
      if (cur.LPD == null) {
        var b4 = l.match(/实际功率密度\s*[:：]\s*(\d+(?:\.\d+)?)/);
        if (b4) cur.LPD = n1(b4[1]);
      }
    });
    var got = out.filter(function (r) { return r.name && (r.E != null || r.Es != null || r.LPD != null); });
    /* 不是照度计算书那种分段写法，就按「设计说明表」的一行一间房解析 */
    return got.length ? got : luxTableRooms(txt);
  }

  /* 表里的数据行（跳过表头、子表头行和横向合并行；保留用户手动加出来的行） */
  function luxRows(id, bi) {
    var c = BY[id], st = cs(id);
    if (!c || !c.ev || !c.ev[bi] || !st) return [];
    return tbSeq(c.ev[bi], bi, st, id).filter(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 5) return false;
      if (e.key.charAt(0) === 'b' && e.base === 0) return false;   /* 设计值/标准值 子表头 */
      /* 第 0 列允许是「主要功能房间 / 其他房间」这种纵向合并的分组标题，其余列不许合并 */
      return !e.cells.some(function (x, i) { return x && x.rs > 1 && i !== 0; });
    });
  }

  /* 按第 0 列的分组标题（纵向合并）切段，7.2.7 = 主要功能房间 / 其他房间两块 */
  function luxGroups(rows) {
    var gs = [], cur = null;
    (rows || []).forEach(function (r) {
      var title = !!(r.cells && r.cells[0] && r.cells[0].rs > 1);
      if (!cur || title) { cur = { rows: [] }; gs.push(cur); }
      cur.rows.push(r);
    });
    return gs;
  }

  /* 行不够就在这段末尾补「增加一行」，补完重新取行序；补出来的行 id 记在 st.luxIns 里，
     清空表格时只收掉这些自动加的行 */
  function luxEnsure(id, bi, groupRows, need) {
    var last = groupRows[groupRows.length - 1];
    if (!last) return;
    var st = cs(id);
    if (!st) return;
    var add = need - groupRows.length;
    for (var i = 0; i < add; i++) {
      addTbRow(id, bi, last.key);
      var ins = (st.ins && st.ins[bi]) || [];
      var tail = ins[ins.length - 1];
      if (tail && tail.id) { st.luxIns = st.luxIns || []; st.luxIns.push(tail.id); }
    }
  }

  /* 7.2.7 第 1 款的「目标值」一律按 7.2.7 条文说明转引的《建筑照明设计标准》
     GB/T 50034-2024 表 6.3.x 的目标值自动查表（文件里那列「规范值」是旧版现行值，不采）。
     标准目标值表没列的房间（变配电室、柴油发电机房、电梯机房等）才沿用文件里的数；
     文件里也没有就留空，不编数。 */
  var LUX_TARGET = [
    /* 先匹配复合房间名里的附属空间，避免「客房走廊」被「客房」、「办公室卫生间」被「办公室」抢先命中 */
    { re: /走廊|走道/, v: 1.5 },
    { re: /厕所|卫生间|盥洗|浴室/, v: 2.0 },
    { re: /高档超市/, v: 12.0 },
    { re: /仓储式|专卖店/, v: 8.0 },
    { re: /超市/, v: 8.0 },
    { re: /高档商店|高档营业厅|高级商店/, v: 11.0 },
    { re: /一般商店|商店营业厅|营业厅/, v: 7.0 },
    { re: /高档办公室|高级办公室|设计室/, v: 9.5 },
    { re: /办公室|会议室|洽谈室/, v: 6.5 },
    { re: /服务大厅/, v: 8.0 },
    { re: /老年阅览室/, v: 9.5 },
    { re: /美术教室/, v: 9.5 },
    { re: /计算机教室|电子阅览室/, v: 9.5 },
    { re: /美术制作室|编目室/, v: 9.5 },
    { re: /教室|阅览室|图书|实验室/, v: 6.5 },
    { re: /学生宿舍/, v: 3.5 },
    /* GB/T 50034-2024 表 6.3.9 没有单列幼儿园的活动室、寝室/睡眠区、多功能活动室、
       喂奶室；按表 6.3.3（公共活动室、居室）和表 6.3.9（学生宿舍、多媒体教室）
       里功能、照度最接近的房间取目标值。
       表 6.3.15 也没有单列楼梯间，只列了走廊（普通 1.5 / 高档 2.5）；表 5.5.1
       虽把走廊、流动区域、楼梯间并列，但没有楼梯间的 LPD 目标值。楼梯间目标值
       不再套走廊，留空不填；导入备注会注明。 */
    { re: /多功能活动室|活动室/, v: 6.5 },
    { re: /寝室|睡眠区/, v: 3.5 },
    { re: /喂奶室/, v: 4.0 },
    { re: /宿舍|居室/, v: 4.0 },
    { re: /病房|候诊|挂号/, v: 4.0 },
    { re: /治疗室|诊室|护士站/, v: 6.5 },
    { re: /化验室|药房/, v: 9.5 },
    { re: /客房/, v: 4.5 },
    { re: /西餐厅/, v: 4.0 },
    { re: /中餐厅|餐厅|大堂|公共大厅|中央大厅|售票大厅|常设展厅|一般展厅/, v: 6.0 },
    { re: /多功能厅|宴会厅|高档展厅|交易大厅|主控制室/, v: 9.5 },
    { re: /绘画展厅/, v: 3.5 },
    { re: /雕塑展厅|藏品提看室|精细件库/, v: 4.0 },
    { re: /藏品库房|半成品库/, v: 2.5 },
    { re: /弱电机房|网络中心|计算机站|计算机房|电话站/, v: 9.5 },
    { re: /控制室/, v: 6.5 },
    { re: /风机房|空调机房|泵房/, v: 2.5 },
    { re: /冷冻站|压缩空气站|锅炉房/, v: 3.5 },
    { re: /计量室|测量室/, v: 9.5 },
    { re: /试验室|检验/, v: 6.5 },
    { re: /停车库|车库|车道|车位/, v: 1.4 },
    { re: /仓库|库房/, v: 2.5 },
    { re: /起居室|卧室|厨房/, v: 4.0 },
    { re: /车辆加油站|加油站/, v: 3.5 }
  ];
  function luxTarget(nm) {
    for (var i = 0; i < LUX_TARGET.length; i++) if (LUX_TARGET[i].re.test(nm)) return LUX_TARGET[i].v;
    return null;
  }

  /* 照度标准值 / UGR / U0 / Ra 的规范值（GB/T 50034-2024 表 5.3.x、5.5 通用房间）。
     识别到的数和规范值不一样时，按规范值写，并在导入备注里注明改了什么。
     表里没有的房间（幼儿园活动室、寝室等）不动，避免瞎编。 */
  var LUX_STD = [
    /* 先匹配走廊/卫生间等附属空间，避免被前面的「客房」「办公室」等宽泛房间名抢先命中 */
    { re: /客房层走廊|客房走廊/, E: 50, UGR: null, U0: 0.4, Ra: 80 },
    { re: /走廊|走道/, E: 100, UGR: null, U0: 0.4, Ra: 80 },
    { re: /卫生间|厕所|盥洗|浴室/, E: 150, UGR: null, U0: null, Ra: 80 },
    { re: /高档办公室|设计室|高级办公室/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /办公室|会议室|洽谈室/, E: 300, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /服务大厅/, E: 300, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /高档超市/, E: 500, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /超市|仓储式|专卖店/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /高档商店|高档营业厅/, E: 500, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /营业大厅|交易大厅/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /营业厅|商店/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /营业柜台/, E: 500, UGR: null, U0: 0.6, Ra: 80 },
    { re: /一般活动区/, E: 75, UGR: null, U0: null, Ra: 80 },
    { re: /床头/, E: 150, UGR: null, U0: null, Ra: 80 },
    { re: /客房/, E: 150, UGR: null, U0: null, Ra: 80 },
    { re: /中餐厅/, E: 200, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /西餐厅/, E: 150, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /多功能厅|宴会厅/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /大堂|公共大厅/, E: 200, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /餐厅/, E: 200, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /喂奶室/, E: 150, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /活动室/, E: 300, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /寝室|睡眠区/, E: 100, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /电话站|网络中心|弱电机房/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /美术教室/, E: 500, UGR: 19, U0: 0.6, Ra: 90 },
    { re: /计算机教室|电子阅览室/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /教室|阅览室|实验室|多媒体/, E: 300, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /学生宿舍/, E: 150, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /楼梯间/, E: 100, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /候诊|挂号/, E: 200, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /治疗室|诊室/, E: 300, UGR: 19, U0: 0.7, Ra: 80 },
    { re: /化验室|药房/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /手术室/, E: 750, UGR: 19, U0: 0.7, Ra: 90 },
    { re: /重症监护/, E: 300, UGR: 19, U0: 0.6, Ra: 90 },
    { re: /病房/, E: 200, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /护士站/, E: 300, UGR: null, U0: 0.6, Ra: 80 },
    { re: /一般展厅/, E: 200, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /高档展厅/, E: 300, UGR: 22, U0: 0.6, Ra: 80 }
  ];
  function luxStd(nm) {
    for (var i = 0; i < LUX_STD.length; i++) if (LUX_STD[i].re.test(nm)) return LUX_STD[i];
    return null;
  }
  /* LUX_FIX 由 app.js 注入，和 AI 直填共用同一个数组 */
  function luxUse(std, val, what, nm) {
    if (std == null) return val;
    var rec = {};
    if (val != null && String(val).trim() !== '' && Math.abs(+val - std) > 0.001) {
      var dup = false;
      for (var i = 0; i < LUX_FIX.length; i++) {
        var x = LUX_FIX[i] || {};
        if (x.what === what && x.room === nm && String(x.from) === String(val) && String(x.to) === String(std)) { dup = true; break; }
      }
      if (!dup) { rec.what = what; rec.room = nm; rec.from = val; rec.to = std; LUX_FIX.push(rec); }
    }
    return std;
  }

  function luxMainRoom(nm) {
    return /活动室|寝室|教室|办公|会议|多功能|音体|图书|阅览|保健|晨检|厨房|餐厅|报告厅|演艺|起居|幼儿|托育|睡房|游戏|营业厅|商店|服务大厅/.test(nm);
  }

  function luxPutRoom(st, pre, row, r, cnt) {
    var id2 = row.base != null ? row.base : row.id;
    var std = luxStd(r.name);
    sndPut(st, pre, id2, 0, r.name, cnt);
    if (r.E != null) sndPut(st, pre, id2, 1, r.E.toFixed(0), cnt);
    /* 照度标准值：文件里有值但和规范值不同 → 写规范值，并记进备注 */
    var es = (r.Es != null) ? luxUse(std ? std.E : null, r.Es, '照度标准值', r.name) : (std ? std.E : null);
    if (es != null) sndPut(st, pre, id2, 2, (+es).toFixed(0), cnt);
    /* UGR / U0 / Ra：设计列放文件值，标准列放规范值（规范没给就同值） */
    var ugr = std && std.UGR != null ? std.UGR : r.UGR;
    var u0 = std && std.U0 != null ? std.U0 : r.U0;
    var ra = std && std.Ra != null ? std.Ra : r.Ra;
    if (r.UGR != null && std && std.UGR != null) luxUse(std.UGR, r.UGR, 'UGR', r.name);
    if (r.U0 != null && std && std.U0 != null) luxUse(std.U0, r.U0, 'U0', r.name);
    if (r.Ra != null && std && std.Ra != null) luxUse(std.Ra, r.Ra, 'Ra', r.name);
    if (r.UGR != null) sndPut(st, pre, id2, 3, String(r.UGR), cnt);
    if (ugr != null) sndPut(st, pre, id2, 4, String(ugr), cnt);
    /* 说明里统一眩光值（设计值、标准值）都没写的，两列都填「/」，不留空格 */
    if (r.UGR == null && ugr == null) {
      sndPut(st, pre, id2, 3, '/', cnt);
      sndPut(st, pre, id2, 4, '/', cnt);
    }
    if (r.U0 != null) sndPut(st, pre, id2, 5, String(r.U0), cnt);
    if (u0 != null) sndPut(st, pre, id2, 6, String(u0), cnt);
    if (r.Ra != null) sndPut(st, pre, id2, 7, String(r.Ra), cnt);
    if (ra != null) sndPut(st, pre, id2, 8, String(ra), cnt);
  }

  function luxFill515(rooms, keep) {
    var out = { n: 0, done: [] }, st = cs('5.1.5');
    if (!st) return out;
    st.ev = st.ev || {};
    var rows = luxRows('5.1.5', 1);
    if (!rows.length) return out;
    function rowId(row) { return row.base != null ? row.base : row.id; }
    function rowName(row) {
      var v = st.ev['t1_' + rowId(row) + '_0_1'];
      return v == null ? '' : String(v).trim();
    }
    function emptyRow(row) { return rowName(row) === ''; }
    var byName = {};
    rows.forEach(function (row) { var n = rowName(row); if (n) byName[n] = row; });
    /* 同一份表重复导入时按房名复用已有行，只有新房间才补行，避免越导越长 */
    var fresh = rooms.filter(function (r) { return !byName[r.name]; });
    var emptyN = rows.filter(emptyRow).length;
    if (!keep && fresh.length > emptyN) { luxEnsure('5.1.5', 1, rows, rows.length + (fresh.length - emptyN)); rows = luxRows('5.1.5', 1); }
    rooms.forEach(function (r) {
      var row = byName[r.name] || null;
      if (!row) {
        for (var k = 0; k < rows.length; k++) { if (emptyRow(rows[k])) { row = rows[k]; break; } }
      }
      if (!row) return;
      var cnt = { n: 0 };
      luxPutRoom(st, 't1_', row, r, cnt);
      byName[r.name] = row;
      if (cnt.n) out.done.push(r.name + ' 照度 ' + (r.E != null ? r.E.toFixed(0) : '') + '/' + (r.Es != null ? r.Es.toFixed(0) : ''));
      out.n += cnt.n;
    });
    return out;
  }

  function luxFill727(rooms, keep) {
    var out = { n: 0, done: [], pass: 0, all: 0, mainN: 0, mainAll: 0 };
    var st = cs('7.2.7');
    if (!st) return out;
    st.ev = st.ev || {};
    var rows = luxRows('7.2.7', 6);
    if (!rows.length) return out;
    var mainRooms = rooms.filter(function (r) { return luxMainRoom(r.name); });
    var otherRooms = rooms.filter(function (r) { return !luxMainRoom(r.name); });
    var gs = luxGroups(rows);
    if (gs.length < 2) { gs = [{ rows: rows.slice(0, 4) }, { rows: rows.slice(4) }]; }
    var g0 = gs[0], g1 = gs[1];
    function emptyIn(group) {
      var n = 0;
      group.rows.forEach(function (row) {
        var id2 = row.base != null ? row.base : row.id;
        var v = st.ev['t6_' + id2 + '_1_1'];
        if (v == null || String(v).trim() === '') n++;
      });
      return n;
    }
    var e0 = emptyIn(g0), e1 = emptyIn(g1);
    function rowId(row) { return row.base != null ? row.base : row.id; }
    function rowName(row) { var v = st.ev['t6_' + rowId(row) + '_1_1']; return v == null ? '' : String(v).trim(); }
    var byName = {};
    rows.forEach(function (row) { var n = rowName(row); if (n) byName[n] = row; });
    var freshMain = mainRooms.filter(function (r) { return !byName[r.name]; });
    var freshOther = otherRooms.filter(function (r) { return !byName[r.name]; });
    if (!keep && freshMain.length > e0) luxEnsure('7.2.7', 6, g0.rows, g0.rows.length + (freshMain.length - e0));
    if (!keep && freshOther.length > e1) luxEnsure('7.2.7', 6, g1.rows, g1.rows.length + (freshOther.length - e1));
    rows = luxRows('7.2.7', 6); gs = luxGroups(rows);
    if (gs.length < 2) { gs = [{ rows: rows.slice(0, 4) }, { rows: rows.slice(4) }]; }
    g0 = gs[0]; g1 = gs[1];

    function fillGroup(group, list, isMain) {
      list.forEach(function (r) {
        var row = byName[r.name] || null;
        if (!row) {
          for (var k = 0; k < group.rows.length; k++) {
            if (rowName(group.rows[k]) === '') { row = group.rows[k]; break; }
          }
        }
        if (!row) return;
        var cnt = { n: 0 }, id2 = row.base != null ? row.base : row.id;
        /* 目标值先按 GB/T 50034-2024 表 6.3.x 查；标准表未列的房间取文件里的目标值，
           文件也没有就留空，不再自动填「/」。
           楼梯间没有 LPD 目标值，不套走廊，目标值留空；旧版本自动填过的 1.5/2.5 清掉。 */
        var isStair = /楼梯间/.test(r.name);
        var lpdT = isStair ? null : luxTarget(r.name);
        if (!isStair && lpdT == null) lpdT = r.LPDt;
        if (isStair && !keep) {
          var kT = 't6_' + id2 + '_5_1', oldT = st.ev[kT] == null ? '' : String(st.ev[kT]).trim();
          if (oldT === '1.5' || oldT === '2.5') { delete st.ev[kT]; cnt.n++; }
        }
        var lpdTxt = lpdT;
        if (typeof lpdT === 'number') lpdTxt = lpdT.toFixed(1);
        var stdQ = luxStd(r.name);
        var esR = (r.Es != null) ? luxUse(stdQ ? stdQ.E : null, r.Es, '照度标准值', r.name) : (stdQ ? stdQ.E : null);
        sndPut(st, 't6_', id2, 1, r.name, cnt);
        byName[r.name] = row;
        if (r.E != null) sndPut(st, 't6_', id2, 2, r.E.toFixed(0), cnt);
        if (esR != null) sndPut(st, 't6_', id2, 3, (+esR).toFixed(0), cnt);
        if (r.LPD != null) sndPut(st, 't6_', id2, 4, r.LPD.toFixed(2), cnt);
        if (lpdT != null) sndPut(st, 't6_', id2, 5, lpdTxt, cnt);
        if (r.LPD != null && typeof lpdT === 'number') {
          out.all++; out.mainAll += (isMain ? 1 : 0);
          if (r.LPD <= lpdT) { out.pass++; if (isMain) out.mainN++; }
        }
        if (cnt.n) out.done.push(r.name + ' LPD ' + (r.LPD != null ? r.LPD.toFixed(2) : '') + '/' + (lpdTxt != null ? lpdTxt : ''));
        out.n += cnt.n;
      });
    }
    fillGroup(g0, mainRooms, true);
    if (g1 && g1 !== g0) fillGroup(g1, otherRooms, false);

    /* 第 1 款：有目标值的主要功能房间 LPD 全部达到目标值 → 5 分。
       目标值表和文件都没给目标值的房间，无法判定，不计入分母，避免虚给或误判。 */
    st.s = st.s || [];
    if (out.mainAll > 0) {
      var okAll727 = out.mainN === out.mainAll;
      var want727 = okAll727 ? '5' : '';
      var old727 = st.s[0] == null ? '' : String(st.s[0]).trim();
      if (old727 !== want727) { st.s[0] = want727; if (want727) out.n++; }
      st.ql = 's'; st.q = '';
      if (typeof renderTopMid === 'function') renderTopMid();
      if (okAll727) out.done.push('7.2.7 第 1 款（主要功能房间 LPD 达目标值）5 分');
      else out.done.push('7.2.7 第 1 款：存在主要功能房间 LPD 未达目标值，已清空旧自动分');
    }
    return out;
  }

  function rulesLux(txt, keep) {
    LUX_FIX.length = 0;
    var rooms = luxRooms(txt);
    var a = luxFill515(rooms, keep), b = luxFill727(rooms, keep);
    var done = a.done.concat(b.done), miss = [];
    if (!rooms.length) {
      miss.push('房间照度/功率密度（没读到「房间名称 / 照度要求值 / 计算照度 / 实际功率密度」这样的段）');
    } else if (a.n + b.n === 0) {
      miss.push('表格已填满或已有内容（只填空格，不覆盖）');
    }
    var q = rooms.some(function (r) { return r.UGR != null || r.U0 != null || r.Ra != null; });
    return { done: done, miss: miss, hit: a.n + b.n, n: a.n + b.n, rooms: rooms, fix: LUX_FIX.slice(), q: q };
  }

  /* ============ 5.1.6 室内热环境：从暖通设计说明识别 ============
     表（ev[3]）12 列：房间类型 / 人员密度 / 温度(夏设计·夏标准·冬设计·冬标准) /
     相对湿度(同 4 列) / 新风量(设计·标准)。
     暖通说明里的「室内空调设计参数」表列序各家不同，所以按表头列名对位，不按位置硬套。 */
  function hvIs(id) { return id === '5.1.6'; }

  function hvCell(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '').replace(/[（(].*?[)）]/g, '');
  }

  /* 列名 → 5.1.6 表的列号（0 房间、1 人员密度、2-5 温度、6-9 湿度、10-11 新风） */
  function hvMap(label) {
    var s = hvCell(label);
    if (!s) return -2;                                  /* 合并单元格留下的空格：继承左邻 */
    if (/房间|场所|部位|区域/.test(s)) return 0;
    if (/人员密度|人数|人员数量/.test(s)) return 1;
    var kind = /温度/.test(s) ? 'T' : (/湿度/.test(s) ? 'H' : (/新风/.test(s) ? 'F' : ''));
    if (!kind) return -1;
    if (kind === 'F') return /标准/.test(s) ? 11 : 10;
    var winter = /冬季|采暖|冬天/.test(s);
    var std = /标准|规范|限值|要求/.test(s);
    if (kind === 'T') return winter ? (std ? 5 : 4) : (std ? 3 : 2);
    return winter ? (std ? 9 : 8) : (std ? 7 : 6);      /* 湿度 */
  }

  /* 表头分几行写（房间/温度…一行，夏季空调/冬季采暖一行，设计值/标准值一行）时，
     按大类顺序还原 12 列的排布：温度 4、湿度 4、新风 2；只给设计值就压成 2/2/1 */
  function hvStructMap(headText) {
    var s = headText.replace(/\s/g, ''), pos = [];
    var t = s.indexOf('温度'), h = s.search(/相对湿度|湿度/), f = s.search(/新风/);
    if (t >= 0) pos.push({ k: 'T', i: t });
    if (h >= 0) pos.push({ k: 'H', i: h });
    if (f >= 0) pos.push({ k: 'F', i: f });
    if (pos.length < 2) return null;
    pos.sort(function (a, b) { return a.i - b.i; });
    var hasDens = /人员密度|人数/.test(s);
    var BLK = { T: [2, 3, 4, 5], H: [6, 7, 8, 9], F: [10, 11] };
    var SLIM = { T: [2, 4], H: [6, 8], F: [10] };
    var full = [0].concat(hasDens ? [1] : []);
    var slim = full.slice();
    pos.forEach(function (g) {
      full = full.concat(BLK[g.k]);
      slim = slim.concat(SLIM[g.k]);
    });
    return { full: full, slim: slim };
  }

  function hvRooms(txt) {
    var out = [], seen = {};
    var cut = String(txt).indexOf('【暖通参数表】');
    var body = cut >= 0 ? String(txt).slice(cut + 8) : String(txt);
    var lines = body.split(/\r?\n/), maps = null;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      if (!raw || raw.indexOf('\t') < 0) continue;
      var cells = raw.split('\t').map(function (c) { return String(c).trim(); });
      if (!maps) {
        if (!/房间|场所/.test(raw) || !/温度|湿度|新风/.test(raw)) continue;
        /* ① 一行里把列名写全了（DWG 抽取的表就是这种）：直接按列名对位 */
        var m = [], prev = -2;
        cells.forEach(function (c) {
          var t = hvMap(c);
          if (t === -2) t = prev >= 0 ? prev : -2;      /* 合并单元格：沿用左邻列名 */
          if (t >= 0) prev = t;
          m.push(t);
        });
        if (m.filter(function (x) { return x >= 2; }).length >= 4) { maps = { full: m, slim: m }; continue; }
        /* ② 表头分多行：把后面几行表头小字一起看，按大类顺序还原列排布 */
        var headText = raw;
        for (var j = i + 1; j < lines.length && j <= i + 2; j++) {
          var t2 = lines[j];
          if (!t2 || /\d/.test(t2)) break;
          if (!/设计值|标准值|夏季|冬季|采暖/.test(t2)) break;
          headText += t2;
        }
        var sm = hvStructMap(headText);
        if (!sm) continue;
        maps = sm;
        continue;
      }
      var map = cells.length >= maps.full.length ? maps.full : (cells.length >= maps.slim.length ? maps.slim : null);
      if (!map) continue;
      var rec = { name: '', v: {} }, n = 0, f = 0;
      for (var k = 0; k < cells.length && k < map.length; k++) {
        var t = map[k], s = cells[k];
        if (!s || t < 0) continue;
        if (t === 0) { if (!rec.name) rec.name = s.replace(/\s+/g, ''); }
        else if (rec.v[t] == null) { rec.v[t] = s; if (t >= 2) { f++; if (/\d/.test(s)) n++; } }
      }
      if (!rec.name || /^[\d.]+$/.test(rec.name) || rec.name.length > 20) continue;
      if (/^(设计值|标准值|夏季空调|冬季采暖|房间类型|房间名称|序号)$/.test(rec.name)) continue;
      /* 全空（"--"）的房间也要，只要行里有 1 个数值且至少 5 格有内容 */
      if (!(n >= 3 || (n >= 1 && f >= 5))) continue;
      if (seen[rec.name]) continue;
      seen[rec.name] = 1;
      out.push(rec);
    }

    /* ② 有些 DWG 抽出来不是 Tab，而是「双空格分列」，表格还夹在说明文字中间。
       行型：房名  夏季温度  夏季湿度  人员密度  新风量  ≤风速  ≤噪声  设备噪声  振级
       只取 5.1.6 要的四列（温度、湿度、人员密度、新风量），风速/噪声不进表。 */
    if (!out.length) {
      var spaceHead = false, spaceN = 0;
      for (var q = 0; q < lines.length; q++) {
        var ln = lines[q];
        if (!ln) continue;
        if (!spaceHead) {
          if (/房间/.test(ln) && /人员密度/.test(ln) && /新风/.test(ln) && /温度|湿度/.test(ln)) spaceHead = true;
          continue;
        }
        if (spaceN >= 60) break;
        var mm = ln.match(/(?:^|\s{2,})([\u4e00-\u9fa5A-Za-z·（）()]{2,12})\s{2,}(2[0-9])\s{2,}(60)\s{2,}(\d+(?:\.\d+)?)\s{2,}(\d{1,3})\s{2,}(≤|<)\s*\d+(?:\.\d+)?\s{2,}(≤|<)\s*\d{1,3}\s{2,}(\d{1,3})\s{2,}(\d{1,3})/);
        if (!mm) continue;
        var nm = mm[1].replace(/\s+/g, '');
        if (seen[nm] || /^(房间名称|房间类型|设计值|标准值|序号)$/.test(nm)) continue;
        seen[nm] = 1; spaceN++;
        out.push({ name: nm, v: { 1: mm[4], 2: mm[2], 6: mm[3], 10: mm[5] } });
      }
    }
    return out;
  }

  /* 5.1.6 的数据行（跳过表头与子表头） */
  function hvRows() {
    var c = BY['5.1.6'], st = cs('5.1.6');
    if (!c || !c.ev || !c.ev[3] || !st) return [];
    return tbSeq(c.ev[3], 3, st, '5.1.6').filter(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 12) return false;
      if (e.cells[0] && e.cells[0].hid) return false;
      return !e.cells.some(function (x) { return x && x.rs > 1; });
    });
  }

  /* 5.1.6 标准值：按 GB 50736-2012 表3.0.2 常用设计值（夏 26℃ / 冬 20℃、夏湿 60% / 冬湿 30%）
     和表3.0.6-4 按人员密度取新风量；房间类型按名称归类，归类不了的留“/”，不硬编。 */
  function hvStd(name, density) {
    var s = String(name || ''), pf = parseFloat(density);
    function pick(a, b, c) {
      if (!isFinite(pf)) return null;
      if (pf <= 0.4) return a;
      if (pf <= 1.0) return b;
      return c;
    }
    var st = { 3: 26, 5: 20, 7: 60, 9: 30, 11: null };
    if (/大堂|门厅|四季厅|过厅/.test(s)) { st[5] = 18; st[11] = 10; }
    else if (/体育馆|体育场/.test(s)) { st[3] = 28; st[11] = pick(19, 16, 15); }   /* 体育馆常用 28℃（GB 50736 Ⅱ级） */
    else if (/办公室/.test(s)) st[11] = 30;
    else if (/会议室|小剧场|礼堂|报告厅|多功能厅|影剧院|音乐厅|大会厅/.test(s)) st[11] = pick(14, 12, 11);
    else if (/教室/.test(s)) st[11] = pick(28, 24, 22);
    else if (/图书馆/.test(s)) st[11] = pick(20, 17, 16);
    else if (/食堂|餐厅|宴会厅|咖啡厅|酒吧/.test(s)) st[11] = pick(30, 25, 23);
    else if (/健身房/.test(s)) st[11] = pick(40, 38, 37);
    else if (/商场|超市|商铺/.test(s)) st[11] = pick(19, 16, 15);
    else if (/幼儿园/.test(s)) st[11] = pick(30, 25, 23);
    return st;
  }

  function hvFill(rooms, keep) {
    var out = { n: 0, done: [], noStd: [] }, st = cs('5.1.6');
    if (!st) return out;
    st.ev = st.ev || {};
    var rows = hvRows();
    if (!rows.length) return out;
    function rowId(r) { return r.base != null ? r.base : r.id; }
    function rowName(r) { var v = st.ev['t3_' + rowId(r) + '_0_1']; return v == null ? '' : String(v).trim(); }
    var byName = {};
    rows.forEach(function (r) { var n = rowName(r); if (n) byName[n] = r; });
    var fresh = rooms.filter(function (x) { return !byName[x.name]; });
    var emptyN = rows.filter(function (r) { return rowName(r) === ''; }).length;
    if (!keep && fresh.length > emptyN) { luxEnsure('5.1.6', 3, rows, rows.length + (fresh.length - emptyN)); rows = hvRows(); }
    rooms.forEach(function (r) {
      var row = byName[r.name] || null;
      if (!row) { for (var k = 0; k < rows.length; k++) { if (rowName(rows[k]) === '') { row = rows[k]; break; } } }
      if (!row) return;
      var cnt = { n: 0 }, id2 = row.base != null ? row.base : row.id;
      sndPut(st, 't3_', id2, 0, r.name, cnt);
      Object.keys(r.v).forEach(function (col) {
        var v = r.v[col];
        if (v == null || /^--/.test(String(v))) return;   /* "--" 表示图纸没给值，不写入 */
        sndPut(st, 't3_', id2, +col, v, cnt);
      });
      /* 设计值空缺的列补“/”；标准值只在设计值存在时才填，设计值为“/”时标准值同样为“/” */
      [2, 4, 6, 8, 10].forEach(function (col) {
        var k = 't3_' + id2 + '_' + col + '_1';
        if (st.ev[k] == null || String(st.ev[k]).trim() === '') sndPut(st, 't3_', id2, col, '/', cnt);
      });
      var kD = 't3_' + id2 + '_1_1';
      if (st.ev[kD] == null || String(st.ev[kD]).trim() === '') sndPut(st, 't3_', id2, 1, '/', cnt);
      var std = hvStd(r.name, r.v[1]);
      [[3, 2], [5, 4], [7, 6], [9, 8], [11, 10]].forEach(function (p) {
        var dk = 't3_' + id2 + '_' + p[1] + '_1';
        var dv = st.ev[dk] == null ? '' : String(st.ev[dk]).trim();
        var sk = 't3_' + id2 + '_' + p[0] + '_1';
        if (dv === '' || dv === '/') {
          /* 设计值空缺时标准值也必须为“/”，旧版自动填出的标准值一并纠正；
             只填空格模式下已有标准值保留，不覆盖 */
          if (keep) sndPut(st, 't3_', id2, p[0], '/', cnt);
          else if (String(st.ev[sk] == null ? '' : st.ev[sk]).trim() !== '/') { st.ev[sk] = '/'; cnt.n++; }
          return;
        }
        sndPut(st, 't3_', id2, p[0], (std[p[0]] == null ? '/' : std[p[0]]), cnt);
      });
      byName[r.name] = row;
      if (r.v[2] == null && r.v[4] == null && cnt.n) out.noStd.push(r.name);
      if (cnt.n) out.done.push(r.name + (r.v[2] ? ' 夏季 ' + r.v[2] + '℃' : '') + (r.v[4] ? ' 冬季 ' + r.v[4] + '℃' : ''));
      out.n += cnt.n;
    });
    return out;
  }

  function rules516(txt, keep) {
    var rooms = hvRooms(txt), miss = [];
    var a = hvFill(rooms, keep);
    if (!rooms.length) miss.push('室内空调设计参数表（没读到带「房间名称 / 温度 / 相对湿度 / 新风量」列名的表）');
    else if (!a.n) miss.push('表格已填满或已有内容（只填空格，不覆盖）');
    return { done: a.done, miss: miss, hit: a.n, n: a.n, rooms: rooms, noStd: a.noStd };
  }

  /* ============ 5.1.7 自然通风屋顶/东西外墙内表面最高温度 ============
     目标表 ev[13]：位置及类型（屋顶 / 东外墙 / 西外墙）× 自然通风房间 / 空调房间，
     列 2 内表面最高温度、3 标准限值、4 是否符合要求。 */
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
      if (/^(满足|符合|通过|是|√)/.test(s)) { curPass = true; return; }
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
      else if (/符合|满足|√|是/.test(t)) pass = true;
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


  /* 目标表（ev 第 1 个 tb）：列 5/6/7 = 类型Ⅰ/Ⅱ/Ⅲ，8 = 参照建筑，9 = 提高比例 */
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
      putScore(0, 0, '7.2.4 第1款（夏热冬暖，未识别到 SHGC 提高比例）→ 0 分');
      sug = '夏热冬暖：K 均满足，但未识别到 SHGC/SC 提高比例，第 1 款按 0 分';
      notes.push('夏热冬暖：未识别到 SHGC/SC 提高比例，第 1 款按 0 分');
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
      var nS1 = slashFill(set, 't1', col0, rows724a, '7.2.4');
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
    var nS2 = Object.keys(got).length ? slashFill(set, 't1', col, rows724b, '7.2.4') : 0;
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
    if (!src) { try { rules724(txt, s2, { col: col, scope: 'parse' }); } catch (e) { } }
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
    /* 7.1.1 表共 20 个参数行，至少命中一项时才把没读到的补 "/"，避免非热工文件弄脏空表 */
    var rows711 = [];
    for (var rr = 1; rr <= 20; rr++) rows711.push(rr);
    var nSlash711 = n > 0 ? slashFill(set, 't4', col, rows711, '7.1.1') : 0;
    if (nSlash711) done.push('表里没识别到的 ' + nSlash711 + ' 项已填「/」');
    return { done: done, miss: miss, fails: fails, skipped: [], side: '', hit: n, n: n };
  }
  /* 7.1.1 的「是否满足」整行只有一个复选框，而 Ⅰ/Ⅱ/Ⅲ 三列可能是不同楼栋：
     必须综合三列所有已填数值，只要有一列不满足就不能打勾，不能被后导入的达标列覆盖 */
  function t711RecomputeSat(st, info, keep) {
    var ev = st && st.ev;
    if (!ev) { if (info) info.unresolved = false; return false; }
    var bad = false, unresolved = false;
    for (var ri = 1; ri <= 20; ri++) {
      var origR = ri <= 6 ? ri : ri + 1;       /* t4_7 对应原表第 8 行外墙 K（原表无屋面 K） */
      var refRaw = ev['t4_' + ri + '_8_1'];
      var ref = parseFloat(refRaw);
      var refOk = refRaw != null && String(refRaw).trim() !== '' && String(refRaw).trim() !== '/' && isFinite(ref);
      var any = false, allOk = true;
      for (var c = 5; c <= 7; c++) {
        var raw = ev['t4_' + ri + '_' + c + '_1'];
        if (raw == null || String(raw).trim() === '' || String(raw).trim() === '/') continue;
        var a = parseFloat(raw);
        if (!isFinite(a)) continue;
        any = true;
        if (refOk) {
          var ok = origR >= 20 ? a >= ref : a <= ref;
          if (!ok) { allOk = false; bad = true; }
        }
      }
      var cbKey = 't4_' + ri + '_9_1';
      var keepCb = keep && ev[cbKey] != null && String(ev[cbKey]).trim() !== '';
      if (!any) { if (!keepCb) ev[cbKey] = ''; continue; }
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
     全部有参照值且满足时才补「达标」；存在缺参照值的行则保持/回到待确认；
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
      if (String(st.v == null ? '' : st.v) !== before) recEvi('v', { s: 'calc', by: '存在缺少参照值的参数，无法自动判定，控制项保持/回到待确认' });
      return;
    }
    if (hit && st.v !== 'n' && !(keep && hasV)) {
      st.v = 'y';
      if (String(st.v == null ? '' : st.v) !== before) recEvi('v', { s: 'calc', by: '全部已识别热工参数均有参照值且满足，控制项自动判为达标' });
    }
  }

  /* ============ 7.1.2（控制项）降低部分负荷、部分空间使用下的供暖空调能耗 ============
     ev 键：o2_0/o2_1 按朝向功能细分区域、o4_0/o4_1 可分区控制、n6 分区说明、
            o8_0/o8_1 采用多联机、o10_0/o10_1 采用分体空调、
            m12_0/m12_1 计算 / 设计冷负荷（kW）、m13_0/m13_1 计算 / 设计热负荷（kW）、
            t15_r_c_1 冷热源机组设备表（仅设备基础参数 0~4 列）、t17_r_c_1 电冷源设备表（仅基础参数）、n20 变频说明、
            m22_0 / m22_1 电冷源综合制冷性能系数 SCOP 设计值 / 限值（GB 50189-2015 表 4.2.12）。
     7.1.2 第 2 款只评电冷源综合制冷性能系数（SCOP），设备表只识别基础参数，性能系数列不识别、不填值。
     只认文件明确写出的量；主观的是/否只在文件明确写了做法时才勾，不凭条文原文推断。 */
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

  /* ============ 7.1.6 电梯 / 自动扶梯节能控制措施：从统计表 / 设计说明 / 电梯样本识别 ============ */
  /* 模板固定 4 行：t2_0、t2_1 是垂直电梯（各 1 行），t2_2、t2_3 是自动扶梯（各 1 行）。
     每行：1 设备类型及型号、2 台数、3 节能性能（2 个勾）、4 节能控制措施（5 个勾）。 */
  function e716Flags(s) {
    var t = String(s || '').replace(/\s+/g, '');
    return {
      vari: /变频调速|变频拖动|变频运行|节能变频|VVVF|变频变压|交流变频/.test(t),
      regen: /能量再生|能量回馈|能量反馈|再生回馈/.test(t),
      group: /群控|并联(?:控制|运行|调度)?|电梯群管理/.test(t),
      escInd: /感应启停|光电感应|无人(?:乘梯)?自动(?:启停|启动)|自动启停|空载暂停|低速运转/.test(t),
      lightOff: /无人自动关灯|自动关灯|轿厢照明自动|照明自动关闭/.test(t),
      sleep: /休眠/.test(t),
      smart: /楼宇智能|智能管理|楼宇自控|BA控制|群控楼宇/.test(t),
      escVfd: /变频感应启动|变频启动|变频感应/.test(t)
    };
  }
  function e716Split(line) {
    var raw = String(line || '');
    var cells = (raw.indexOf('\t') >= 0 ? raw.split('\t') : raw.split(/\s{2,}/))
      .map(function (c) { return String(c).trim(); });
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells;
  }
  /* 电梯编号只用来补「型号」空缺，例如 1-KT1、1-KT2… 合成 1-KT1～1-KT5；
     不把载重 / 速度写进「设备类型及型号」列。 */
  function e716CodeLabel(s) {
    var arr = String(s || '').split(/[、,，;；\s]+/).filter(Boolean);
    if (arr.length < 2) return arr[0] || '';
    var mm = arr.map(function (x) { return x.match(/^(.*?)(\d+)$/); });
    if (mm.every(function (m) { return !!m; })) {
      var pre = mm[0][1], same = true;
      mm.forEach(function (m) { if (m[1] !== pre) same = false; });
      if (same) {
        var nums = mm.map(function (m) { return +m[2]; }).sort(function (a, b) { return a - b; });
        var seq = true;
        for (var i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) seq = false;
        if (seq) return pre + nums[0] + '～' + pre + nums[nums.length - 1];
      }
    }
    return arr.join('、');
  }
  /* 第一列只留「设备类型 + 型号」：把兼类后缀、载重 kg、速度 m/s（含 TK-1000/1.75
     这种尾部简写）剥掉，避免把规格当型号。 */
  function e716CleanType(s) {
    return String(s || '')
      .replace(/兼无障碍电梯/g, '').replace(/兼货梯/g, '').replace(/兼担架电梯/g, '')
      .replace(/\s*\d+(?:\.\d+)?\s*kg\b.*$/i, '')
      .replace(/\s*\/?\s*\d+(?:\.\d+)?\s*m\/s\b.*$/i, '')
      .replace(/\s*\/\s*\d+(?:\.\d+)?\s*$/, '')
      .trim();
  }

  function rules716(txt, set, keep) {
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ');
    var done = [], miss = [], n = 0;
    var body = T.split(/\r?\n/).filter(function (l) {
      if (!l.trim()) return false;
      /* 只丢条文说明 / 评价方法整段，不能把「应采用节能变频运行」这类设计要求也丢掉 */
      if (/(?:条文说明|具体评价方式|评价方法|评价总分值|自评得分)/.test(l)) return false;
      return true;
    });
    /* 上下文只从短句里取：DWG 并排文字拼出来的超长行会把无关的「变频」带进来 */
    var bf = body.filter(function (l) { return l.length <= 200; }).join('\n').replace(/[\s\u3000]+/g, '');
    /* 说明文里措施常和台数分句写：按「电梯」「扶梯」分句归堆，行内没写措施时再从这里找 */
    var ctxE = '', ctxS = '';
    bf.split(/[。；;，,]/).forEach(function (s) {
      if (/扶梯/.test(s)) ctxS += s + '；';
      else if (/电梯|客梯|货梯/.test(s)) ctxE += s + '；';
    });
    var rowsE = [], rowsS = [];
    var hdr = null;
    body.forEach(function (line) {
      if (!line.trim()) return;
      var cells = e716Split(line);
      var shortCells = cells.length >= 3 && cells.length <= 16 &&
        cells.every(function (c) { return !c || c.length <= 14; });
      /* 表头：列名短、含「台数 / 数量」和「类别 / 类型 / 名称」 */
      if (shortCells && /(?:台数|数量)/.test(line) && /(?:类别|类型|设备名称|名称|型号|规格)/.test(line)) {
        var H = { kind: -1, model: -1, qty: -1, load: -1, speed: -1, stop: -1, code: -1, note: -1 };
        cells.forEach(function (c, i) {
          /* 「设备类型及型号」是合并列（类型里可能已经带型号），真正的「型号 / 规格型号」
             是单独一列；两者要分开，不能把型号列当类型列、也不能把载重速度当型号 */
          if (/^(?:设备类型及型号|设备类型|类别|类型|设备名称|名称)$/.test(c)) H.kind = i;
          else if (/^(?:型号|规格型号|设备型号)$/.test(c)) H.model = i;
          else if (/^(?:台数|数量)$/.test(c)) H.qty = i;
          else if (/^(?:载重|载重量|额定载重)/.test(c)) H.load = i;
          else if (/^(?:速度|额定速度)/.test(c)) H.speed = i;
          else if (/^(?:停站层|停站|层站)$/.test(c)) H.stop = i;
          else if (/^(?:编号|梯号)$/.test(c)) H.code = i;
          else if (/^备注$/.test(c)) H.note = i;
        });
        if (H.kind >= 0 && H.qty >= 0) hdr = H;
        return;
      }

      var kind = '', qi = -1, tp = '', recText = line;
      if (hdr) {
        /* 有表头就按列取数；统计表常在「设备类型」前多一列「电梯 / 自动扶梯」大类，
           台数列会整体后移 1 列，所以台数取不到时往后顺延两列找 */
        var qIdx = hdr.qty;
        if (!/^\d{1,3}$/.test(String(cells[qIdx] || '').trim())) {
          for (var qk = qIdx + 1; qk <= qIdx + 2 && qk < cells.length; qk++) {
            if (/^\d{1,3}$/.test(String(cells[qk] || '').trim())) { qIdx = qk; break; }
          }
        }
        var qv = String(cells[qIdx] || '').trim();
        var kv = String(cells[hdr.kind] || '').trim();
        if (!/^\d{1,3}$/.test(qv) || +qv < 1 || +qv > 50 || !kv) return;
        /* 「电梯」只是大类，真正的型号在右一格 */
        if (/^(?:电梯|自动扶梯|扶梯|垂直电梯)$/.test(kv) && hdr.kind + 1 < qIdx) {
          var kv2 = String(cells[hdr.kind + 1] || '').trim();
          if (/电梯|客梯|货梯|扶梯/.test(kv2)) kv = kv2;
        }
        kind = /扶梯/.test(kv) ? 'esc' : (/电梯|客梯|货梯|餐梯|消防梯|担架梯/.test(kv) ? 'elev' : '');
        if (!kind) return;
        var model = hdr.model >= 0 ? String(cells[hdr.model] || '').trim() : '';
        var code = hdr.code >= 0 ? String(cells[hdr.code] || '').trim() : '';
        tp = e716CleanType(kv);
        /* 第一列是「设备类型及型号」：优先写文件里的型号；没有型号列时，
           用电梯编号补位（如 1-KT1～1-KT5）。载重、速度只用于判定，不进第一列。 */
        if (model) tp += ' ' + model;
        else if (code) tp += ' ' + e716CodeLabel(code);
        if (hdr.note >= 0 && cells[hdr.note]) recText += ' ' + cells[hdr.note];
        qi = qIdx;
      } else {
        /* 没有表头只认短句里的「电梯 6 台」；DWG 并排文字拼成的长行一律不猜 */
        if (line.length > 200) return;
        if (!/\d{1,3}\s*(?:台|部)/.test(line)) return;
        kind = /自动扶梯|扶梯/.test(line) ? 'esc' : (/电梯|客梯|货梯|消防电梯|无障碍电梯/.test(line) ? 'elev' : '');
        if (!kind) return;
        for (var i = 0; i < cells.length; i++) {
          if (/^\d{1,3}$/.test(cells[i])) { qi = i; break; }
          var mq = cells[i].match(/^(\d{1,3})\s*[台部]$/);
          if (mq) { cells[i] = mq[1]; qi = i; break; }
        }
        if (qi < 0) return;
        tp = e716CleanType(cells.slice(0, qi).filter(Boolean).join(' ')
          .replace(/^(?:自动扶梯|垂直电梯|乘客电梯|载客电梯|电梯|扶梯)\s*[、,，]?\s*/, ''));
        if (!tp) tp = (kind === 'esc' ? '自动扶梯' : '电梯');
      }
      var qty = cells[qi];
      (kind === 'esc' ? rowsS : rowsE).push({ type: tp.slice(0, 80), qty: qty, text: recText });
    });
    /* 没有表头表时，退回「电梯…6 台」这种说明句（取整行的上下文，不截成半句） */
    function fallback(kind, target, re, defType, tmRe) {
      if (target.length) return;
      for (var i = 0; i < body.length; i++) {
        var m = body[i].match(re);
        if (!m) continue;
        var tm = body[i].match(tmRe);
        target.push({ type: tm ? tm[1] : defType, qty: m[1], text: body[i] });
        break;
      }
    }
    fallback('elev', rowsE, /(?:垂直电梯|乘客电梯|载客电梯|客梯|货梯|消防电梯|电梯)[^。；]{0,40}?(\d{1,3})\s*(?:台|部)/, '电梯', /(乘客电梯|载客电梯|无障碍电梯|消防电梯|垂直电梯|货梯|客梯)/);
    fallback('esc', rowsS, /(?:自动扶梯|扶梯)[^。；]{0,40}?(\d{1,3})\s*(?:台|部)/, '自动扶梯', /(自动扶梯|扶梯)/);
    /* 一行里同时写了电梯和扶梯时，按分句拆开：没有主语的半句跟着前一句走，
       避免把扶梯的「变频」勾到电梯上（或反过来） */
    function kindText(text, kind) {
      var parts = String(text || '').split(/[。；;，,]/);
      var cur = '', out = [];
      parts.forEach(function (p) {
        if (/扶梯/.test(p)) cur = 'esc';
        else if (/电梯|客梯|货梯/.test(p)) cur = 'elev';
        if (cur === kind) out.push(p);
      });
      return out.join('，');
    }
    function flagsOf(text, kind) {
      var f = e716Flags(kindText(text, kind));
      var any = f.vari || f.regen || f.group || f.escInd || f.lightOff || f.sleep || f.smart || f.escVfd;
      var ctx = kind === 'esc' ? ctxS : ctxE;
      if (!any && ctx) f = e716Flags(ctx);
      return f;
    }
    function fill(kind, arr, base) {
      if (!arr.length) return;
      /* 模板只有 2 行：第 3 个型号起在表内自动加行（沿用表头、组名、勾选项），不再丢掉 */
      var keys = kind === 'esc' ? ['2', '3'] : ['0', '1'];
      var anchor = kind === 'esc' ? 'b3' : 'b1';
      var added = 0;
      for (var i = 0; i < arr.length; i++) {
        var key;
        if (i < 2) key = keys[i];
        else {
          /* 只填空格模式不自动加行，只填模板原有的 2 行 */
          if (keep) break;
          var nk = addTbRow('7.1.6', 2, anchor);
          if (!nk) { miss.push('自动加行失败，后 ' + (arr.length - i) + ' 个型号未写入'); break; }
          key = nk;
          anchor = nk;
          added++;
        }
        var r = arr[i], tk = 't2_' + key;
        if (r.type) set[tk + '_1_1'] = r.type;
        if (r.qty) set[tk + '_2_1'] = r.qty;
        var f = flagsOf(r.text, kind);
        if (f.vari) set[tk + '_3_1_0'] = true;
        if (f.regen) set[tk + '_3_1_1'] = true;
        if (f.group) set[tk + '_4_1_0'] = true;
        if (kind === 'esc') {
          if (f.escInd) set[tk + '_4_1_1'] = true;
          if (f.sleep) set[tk + '_4_1_2'] = true;
          if (f.escVfd) set[tk + '_4_1_3'] = true;
          if (f.smart) set[tk + '_4_1_4'] = true;
        } else {
          if (f.lightOff) set[tk + '_4_1_2'] = true;
          if (f.sleep) set[tk + '_4_1_3'] = true;
          if (f.smart) set[tk + '_4_1_4'] = true;
        }
        n++;
        done.push((kind === 'esc' ? '自动扶梯' : '电梯') + '：' + r.type + (r.qty ? ' ' + r.qty + ' 台' : '') +
          (f.vari ? '，变频调速' : '') + (f.regen ? '，能量回馈' : '') +
          (f.group ? '，群控 / 并联' : '') + (f.escVfd ? '，变频感应启动' : ''));
      }
      if (added) done.push((kind === 'esc' ? '自动扶梯' : '电梯') + '超出模板 2 行，已自动加 ' + added + ' 行');
    }
    fill('elev', rowsE, 0);
    fill('esc', rowsS, 2);
    if (!rowsE.length) miss.push('垂直电梯的设备型号与台数');
    if (!rowsS.length) miss.push('自动扶梯的设备型号与台数');
    var noMeas = 0;
    function noMeasAdd(r, kind) {
      var f = flagsOf(r.text, kind);
      if (!f.vari && !f.regen && !f.group && !f.escInd && !f.lightOff && !f.sleep && !f.smart && !f.escVfd) noMeas++;
    }
    rowsE.forEach(function (r) { noMeasAdd(r, 'elev'); });
    rowsS.forEach(function (r) { noMeasAdd(r, 'esc'); });
    if (noMeas && (rowsE.length || rowsS.length)) miss.push('节能性能 / 节能控制措施（文件只给了型号台数）');
    /* 简要说明：只用文件里确实出现的措施拼句（多型号时台数相加、措施取并集） */
    function unionFlags(arr, kind) {
      var u = {};
      arr.forEach(function (r) {
        var f = flagsOf(r.text, kind);
        Object.keys(f).forEach(function (k) { if (f[k]) u[k] = 1; });
      });
      return u;
    }
    function sumQty(arr) {
      var s = 0;
      arr.forEach(function (r) { s += (parseInt(r.qty, 10) || 0); });
      return s;
    }
    var sent = [];
    if (rowsE.length) {
      var fe = unionFlags(rowsE, 'elev'), me = [];
      if (fe.vari) me.push('变频调速拖动');
      if (fe.regen) me.push('能量再生回馈');
      if (fe.group) me.push('群控 / 并联控制');
      if (fe.lightOff) me.push('轿厢无人自动关灯');
      if (fe.sleep) me.push('驱动器休眠');
      if (fe.smart) me.push('楼宇智能群控管理');
      var qE = sumQty(rowsE);
      if (me.length) sent.push('垂直电梯' + (qE ? ' ' + qE + ' 台' : '') + '采用' + me.join('、') + '等节能措施');
    }
    if (rowsS.length) {
      var fs = unionFlags(rowsS, 'esc'), ms = [];
      if (fs.escVfd) ms.push('变频感应启动');
      if (fs.vari) ms.push('变频调速');
      if (fs.escInd) ms.push('感应启停');
      if (fs.sleep) ms.push('驱动器休眠');
      var qS = sumQty(rowsS);
      if (ms.length) sent.push('自动扶梯' + (qS ? ' ' + qS + ' 台' : '') + '采用' + ms.join('、') + '等节能控制措施');
    }
    if (sent.length) {
      var note = sent.join('；') + '。';
      if (note.length > 200) note = note.slice(0, 198) + '。';
      set.n4 = note;
    }
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n };
  }

  /* ============ 7.2.6 输配系统效率：风机 Ws / 水泵耗电输热（冷）比 ============
     模板 5 张表：
       t4  供暖循环水泵性能参数（编号 / 类型 / 流量 / 扬程 / 效率）
       t6  集中供暖耗电输热比（负荷 / 温差 / A / B / 管长 / α / 设计值 / 限值）
       t8  风机单位风量耗功率（编号 / 类型 / 系统形式 / 风压 / 电机传动效率 / 风机效率 / 设计值 / 限值）
       t11 空调冷热水循环水泵性能参数
       t13 空调冷热水耗电输冷（热）比（负荷 / 温差 / A / B / 管长 / α / 设计值 / 限值 / 降低幅度）
     第 1 款：每台参与评价的风机 Ws ≤ 限值 × 0.8 → 2 分；第 2 款：耗电输热比 /
     输冷（热）比 ≤ 限值 × 0.8 → 3 分。耗电输热（冷）比按 A(B+αΣL)/ΔT 算限值，
     设计值空着时按 0.003096Σ(G·H/ηb)/ΣQ 从上面的水泵表算；
     文件只给风压、效率时按 Ws=P/(3600·ηCD·ηF) 算设计值，按系统形式补 GB 50189 表 4.3.22 限值。 */
  function t726Num(v) {
    var s = String(v == null ? '' : v).replace(/[−－]/g, '-').replace(/[\s\u3000,，]/g, '');
    if (!s || /^[\/—－-]+$/.test(s)) return null;
    var m = s.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    var x = parseFloat(m[0]);
    return isFinite(x) ? x : null;
  }
  function t726Eff(v) {
    var x = t726Num(v);
    if (x == null) return null;
    if (x > 1) x = x / 100;          /* 85.5 / 85.5% 都按 0.855 */
    return x;
  }
  /* 由「约束值 / 实际值」算降低幅度。两个值必须来自同一行：
     总负荷/总能耗行缺约束值时，不能拿第一行的约束值去配这一行的实际值；
     只有总行两列都缺，才整对回退到第一行。 */
  function t726PairFromRows(obj, pre) {
    var ca = t726Num(obj[pre + '2_2_1']), cb = t726Num(obj[pre + '2_3_1']);
    if ((ca == null || !ca) && cb == null) {
      ca = t726Num(obj[pre + '0_2_1']);
      cb = t726Num(obj[pre + '0_3_1']);
    }
    return { ca: ca, cb: cb };
  }
  function t726RateFromPair(obj, pre) {
    var p = t726PairFromRows(obj, pre);
    if (p.ca == null || p.cb == null || !(p.ca > 0)) return null;
    return Math.round((1 - p.cb / p.ca) * 1000) / 10;
  }
  function t726PureNum(v) {
    var s = String(v == null ? '' : v).replace(/[\s\u3000,，]/g, '')
      .replace(/(?:m3\/h|m³\/h|m\/h|kW|Pa|℃|%|台|套)$/i, '');
    return /^-?\d+(?:\.\d+)?$/.test(s) ? parseFloat(s) : null;
  }
  function t726Fmt(x, d) {
    if (x == null || !isFinite(x)) return '';
    var s = Number(x).toFixed(d == null ? 3 : d);
    s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    return s;
  }
  function t726Cells(line) {
    var raw = String(line || '');
    var hasTab = raw.indexOf('\t') >= 0;
    var cells = (hasTab ? raw.split('\t') : raw.split(/\s{2,}/))
      .map(function (c) { return String(c).trim(); });
    if (!hasTab) while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells;
  }
  function t726HeaderKind(slim) {
    if (!slim) return '';
    if (/(?:设备|水泵|机组|风机).*(?:编号|名称|代号)|序号/.test(slim) && /流量/.test(slim) && /扬程/.test(slim)) return 'pump';
    if (/(?:设备|风机|机组).*(?:编号|名称|代号)|序号/.test(slim) && /(?:风压|余压|全压)/.test(slim) && /(?:全压效率|风机效率|效率)/.test(slim)) return 'fan';
    /* 必须是“表头”而不是正文里提到耗电输热比：要求同时出现表头特征（设计值/限值或负荷+温差+管长） */
    if ((/耗电输冷|耗电输热/.test(slim) && /设计值|限值/.test(slim)) ||
      (/热负荷|冷.*负荷/.test(slim) && /供回水温差/.test(slim) && /管道(?:总)?长度/.test(slim))) {
      if (/耗电输冷|空调冷热水/.test(slim)) return 'ecr';
      if (/耗电输热|集中供暖|供暖系统/.test(slim)) return 'her';
      return /设计冷/.test(slim) ? 'ecr' : 'her';
    }
    return '';
  }
  function t726FanLimit(form, type) {
    var s = String(form || '') + ' ' + String(type || '');
    if (/变风量|VAV/i.test(s)) return 0.29;
    if (/商业|酒店|全空气/.test(s)) return 0.30;
    if (/新风/.test(s) && !/空调机组|组合式/.test(s)) return 0.24;
    if (/机械通风|通风机|排风/.test(s)) return 0.27;
    return 0.27;                      /* 办公建筑定风量 / 空调机组 */
  }
  function t726PumpBad(id, type, rowText) {
    var s = String(id || '') + ' ' + String(type || '') + ' ' + String(rowText || '');
    return /水处理|水处理器|过滤器|除污|除垢|加药|定压|膨胀水箱|软水|补水装置|换热器|分集水器|控制柜|离心机|风机|冷却塔|冷水机组|空调机组/.test(s);
  }
  function t726PumpOk(id, type, rowText) {
    if (t726PumpBad(id, type, rowText)) return false;
    /* 只收真正带“泵”的设备；防止表头错位时把其他设备当水泵 */
    return /泵/.test(String(id || '') + ' ' + String(type || '') + ' ' + String(rowText || ''));
  }
  /* 旧版本识别可能把水处理器、离心机留在水泵表里；再次导入时先把这类非水泵行清掉 */
  function t726CleanPumpRows(ev) {
    if (!ev) return;
    [4, 11].forEach(function (bi) {
      var rows = {};
      Object.keys(ev).forEach(function (k) {
        var m = k.match(new RegExp('^t' + bi + '_([^_]+)_0_1$'));
        if (m) rows[m[1]] = 1;
      });
      Object.keys(rows).forEach(function (row) {
        var pre = 't' + bi + '_' + row + '_';
        var vals = Object.keys(ev).filter(function (k) { return k.indexOf(pre) === 0; })
          .map(function (k) { return ev[k]; });
        var id = ev[pre + '0_1'], type = ev[pre + '1_1'];
        if (t726PumpBad(id, type, vals.join(' '))) {
          Object.keys(ev).forEach(function (k) { if (k.indexOf(pre) === 0) delete ev[k]; });
        }
      });
    });
  }
  function t726FromCells(kind, cells, line) {
    function numAt(i) { return t726Num(cells[i]); }
    if (kind === 'pump') {
      var fi = 0;
      while (fi < cells.length && t726PureNum(cells[fi]) == null) fi++;
      if (fi >= cells.length - 1) return null;
      var flow = t726PureNum(cells[fi]), head = t726PureNum(cells[fi + 1]), eff = t726Eff(cells[fi + 2]);
      if (flow == null || head == null) return null;
      /* 水泵表里常混着水处理器、过滤器、定压补水、冷却塔风机、离心机等非水泵设备 */
      if (!t726PumpOk(cells[0], cells[1], cells.join(' '))) return null;
      /* 扬程 5500m 这类明显不是水泵；正常空调水泵扬程不会超过 300m */
      if (head <= 0 || head > 300) return null;
      return { id: cells[0] || '', type: cells[1] || '循环水泵', flow: flow, head: head, eff: eff, text: line };
    }
    if (kind === 'fan') {
      var f = { id: '', type: '', form: '', pressure: null, etaT: null, etaF: null, design: null, limit: null, text: line };
      if (cells.length >= 8) {
        f.id = cells[0]; f.type = cells[1]; f.form = cells[2];
        f.pressure = numAt(3); f.etaT = t726Eff(cells[4]); f.etaF = t726Eff(cells[5]);
        f.design = numAt(6); f.limit = numAt(7);
      } else if (cells.length === 7) {
        f.id = cells[0]; f.type = cells[1];
        f.pressure = numAt(2); f.etaT = t726Eff(cells[3]); f.etaF = t726Eff(cells[4]);
        f.design = numAt(5); f.limit = numAt(6);
      } else if (cells.length === 6) {
        f.id = cells[0]; f.type = cells[1];
        f.pressure = numAt(2); f.etaT = t726Eff(cells[3]); f.etaF = t726Eff(cells[4]);
        f.design = numAt(5);
      } else return null;
      if (f.pressure == null || (!f.etaF && f.design == null)) return null;
      if (!f.etaT) f.etaT = 0.855;    /* GB 50189-2015 4.3.22：ηCD 取 0.855 */
      if (f.design == null && f.pressure != null && f.etaT && f.etaF) {
        f.design = f.pressure / (3600 * f.etaT * f.etaF);
      }
      if (f.limit == null) f.limit = t726FanLimit(f.form, f.type);
      return f;
    }
    if (kind === 'her' || kind === 'ecr') {
      var vals = cells.map(function (c) { return t726Num(c); });
      var r = { load: null, dt: null, A: null, B: null, L: null, alpha: null, design: null, limit: null, reduction: null, text: line };
      /* 表头写在第一列时，数据行可能从第 2 列开始；先找第一个像“负荷”的数（>0） */
      var st0 = 0;
      while (st0 < cells.length && vals[st0] == null) st0++;
      if (st0 + 2 >= cells.length) return null;
      if (cells.length - st0 >= 9) {
        r.load = vals[st0]; r.dt = vals[st0 + 1]; r.A = vals[st0 + 2]; r.B = vals[st0 + 3];
        r.L = vals[st0 + 4]; r.alpha = vals[st0 + 5]; r.design = vals[st0 + 6]; r.limit = vals[st0 + 7]; r.reduction = vals[st0 + 8];
      } else if (cells.length - st0 >= 8) {
        r.load = vals[st0]; r.dt = vals[st0 + 1]; r.A = vals[st0 + 2]; r.B = vals[st0 + 3];
        r.L = vals[st0 + 4]; r.alpha = vals[st0 + 5]; r.design = vals[st0 + 6]; r.limit = vals[st0 + 7];
      } else if (cells.length - st0 >= 7) {
        r.load = vals[st0]; r.dt = vals[st0 + 1]; r.A = vals[st0 + 2]; r.B = vals[st0 + 3];
        r.L = vals[st0 + 4]; r.design = vals[st0 + 5]; r.limit = vals[st0 + 6];
      } else return null;
      if (r.load == null || r.dt == null) return null;
      if (r.limit == null && r.A != null && r.B != null && r.alpha != null && r.L != null && r.dt) {
        r.limit = r.A * (r.B + r.alpha * r.L) / r.dt;
      }
      if (r.design == null && r.limit == null) return null;
      if (r.reduction == null && r.design != null && r.limit) r.reduction = (r.limit - r.design) / r.limit * 100;
      return r;
    }
    return null;
  }
  /* 文件里只有“单位风量耗功率为 0.23 / 限值 0.27”这类句子时，补一条 */
  function t726FromFlat(kind, flat) {
    var out = [];
    var m;
    if (kind === 'fan') {
      m = flat.match(/单位风量耗功率[^。；\n]{0,24}?(?:为|＝|=|:|：)?\s*(0?\.\d+|\d+(?:\.\d+)?)[^。；\n]{0,24}?(?:限值|标准值|规定值|不应大于)[^0-9]{0,8}(0?\.\d+|\d+(?:\.\d+)?)/);
      if (m) out.push({ id: '', type: '通风空调系统风机', form: '', pressure: null, etaT: 0.855,
        etaF: null, design: parseFloat(m[1]), limit: parseFloat(m[2]), text: m[0] });
    } else {
      var nameRe = kind === 'ecr' ? '(?:空调冷热水系统循环水泵的)?耗电输冷[（(]热[)）]?比' : '耗电输热比';
      m = flat.match(new RegExp(nameRe + '[^。；\\n]{0,30}?(?:为|＝|=|:|：)?\\s*(0?\\.\\d+|\\d+(?:\\.\\d+)?)[^。；\\n]{0,30}?(?:限值|规定值|不应大于)[^0-9]{0,8}(0?\\.\\d+|\\d+(?:\\.\\d+)?)'));
      if (m) out.push({ load: null, dt: null, A: null, B: null, L: null, alpha: null,
        design: parseFloat(m[1]), limit: parseFloat(m[2]), reduction: null, text: m[0] });
    }
    return out;
  }
  /* DWG 的“主要设备表”会把左右两张表并排抽成一行，风量表表头是：
     序号 | 设备编号 | 设备型式 | 风量 | 风压 | 供电要求 | 转速 | 出口噪声 | 全压效率 | Ws值 | 数量 | 重量 | 服务区域及功能 | 备注
     先按“序号/设备编号”切出每一段，再按列名取数，不能按固定 8 列硬套。 */
  function t726FanSegments(head) {
    var h = (head || []).map(function (x) { return String(x || '').replace(/\s/g, ''); });
    var starts = [];
    if (/^(?:序号|设备编号|编号)$/.test(h[0] || '')) starts.push(0);
    for (var i = 1; i < h.length; i++) {
      if (/^(?:设备编号|编号)$/.test(h[i]) && i - (starts[starts.length - 1] || 0) > 4) starts.push(i);
    }
    return starts.map(function (s, k) {
      var e = (k + 1 < starts.length) ? starts[k + 1] : h.length;
      var map = {};
      for (var j = s; j < e; j++) {
        var c = h[j];
        if (/^(?:设备编号|编号)$/.test(c)) map.id = j - s;
        else if (/^(?:设备型式|设备类型|名称|型号)$/.test(c)) map.type = j - s;
        else if (/^风量/.test(c)) map.air = j - s;
        else if (/^(?:全压效率|风机效率|效率)/.test(c)) map.eff = j - s;
        else if (/^(?:风压|全压(?!效率)|静压)/.test(c)) map.pressure = j - s;
        else if (/^(?:Ws值|单位风量耗功率)/.test(c)) map.ws = j - s;
        else if (/^(?:服务区域|服务范围|功能)/.test(c)) map.service = j - s;
        if (/^备注$/.test(c)) { e = j + 1; break; }
      }
      return { start: s, end: e, map: map };
    }).filter(function (x) { return x.map.air != null; });
  }
  function t726FanExcluded(id) {
    var s = String(id || '').replace(/\s/g, '').toUpperCase();
    /* P(Y)、S(Y) 是排风 / 补风，不进单位风量耗功率表；P-1、S-1 等其他编号保留 */
    return /^[PS][（(]?Y[)）]?/.test(s);
  }
  function t726FanRank(id) {
    return /^[KX]/i.test(String(id || '').trim()) ? 0 : 1;
  }
  function t726FanFromDwg(cells, head) {
    var out = [], segs = t726FanSegments(head);
    segs.forEach(function (seg) {
      var row = (cells || []).slice(seg.start, seg.end), m = seg.map;
      if (!row.length || m.id == null) return;
      var id = String(row[m.id] || '').trim();
      var type = m.type != null ? String(row[m.type] || '').trim() : '';
      var service = m.service != null ? String(row[m.service] || '').trim() : '';
      if (!id || /^(?:序号|设备编号|编号)$/.test(id)) return;
      if (t726FanExcluded(id)) return;
      var air = m.air != null ? t726Num(row[m.air]) : null;
      /* 规范只评价风量大于 10000m³/h 的风机 */
      if (air == null || air <= 10000) return;
      if (/厨房|油烟|排烟/.test(service) && !/排风/.test(service)) return;
      if (/加压/.test(service) && !/排风/.test(service)) return;
      /* DWG 合并表头常丢掉“电压”一列，service 会错位；用整行文字再挡一次加压/前室 */
      var rowText = row.join(' ');
      if (/加压|前室/.test(rowText) && !/排风/.test(rowText)) return;
      var pressure = m.pressure != null ? t726Num(row[m.pressure]) : null;
      var etaF = m.eff != null ? t726Eff(row[m.eff]) : null;
      var design = m.ws != null ? t726Num(row[m.ws]) : null;
      var etaT = 0.855;
      if (design == null && pressure != null && etaF) design = pressure / (3600 * etaT * etaF);
      if (design == null || !isFinite(design)) return;
      var isK = /^K/i.test(id), isX = /^X/i.test(id);
      var form = isX ? '新风系统' : (isK ? '全空气系统' :
        (/新风/.test(service) ? '新风系统' :
          (/排风|排废气|补风|通风/.test(service) ? '机械通风' : (type || '机械通风'))));
      out.push({ id: id, type: type || '通风空调系统风机', form: form, pressure: pressure,
        etaT: etaT, etaF: etaF, design: design, limit: t726FanLimit(form, type), text: row.join(' ') });
    });
    return out;
  }
  function t726FanHasAir(head) { return t726FanSegments(head).length > 0; }
  function t726RowKeys(bi) {
    var c = BY['7.2.6'], st = cs('7.2.6'), b = c && c.ev && c.ev[bi];
    if (!b) return [];
    return tbSeq(b, bi, st, '7.2.6')
      /* 表内“设计值 / 限值”子表头行（b0）没有可填单元格，不能当数据行 */
      .filter(function (e) { return e.key !== 'H' && e.canAdd !== false; })
      /* 渲染用的键是 base（模板行 0/1/2）或新增行 aN；不能直接用 b0，否则写入后界面不显示 */
      .map(function (e) { return e.base != null ? String(e.base) : e.key; });
  }
  function t726RowFree(bi, key, cols, set) {
    var st = cs('7.2.6'), ev = (st && st.ev) || {};
    for (var i = 0; i < cols.length; i++) {
      var k = 't' + bi + '_' + key + '_' + cols[i] + '_1';
      var a = ev[k], b = set[k];
      if (a != null && String(a).trim() !== '') return false;
      if (b != null && String(b).trim() !== '') return false;
    }
    return true;
  }
  function t726Put(bi, cols, vals, set, keep, quote) {
    var keys = t726RowKeys(bi), key = '';
    for (var i = 0; i < keys.length; i++) {
      if (t726RowFree(bi, keys[i], cols, set)) { key = keys[i]; break; }
    }
    if (!key) {
      /* 只填空格模式不自动加行 */
      if (keep) return false;
      /* 风机单位风量耗功率表（t8）不自动加行：只填模板现有的空行，多的不写 */
      if (bi === 8) return false;
      key = addTbRow('7.2.6', bi, '__last');
      if (!key) return false;
    }
    cols.forEach(function (c, j) {
      var v = vals[j];
      if (v == null || v === '') return;
      var pk = 't' + bi + '_' + key + '_' + c + '_1';
      set[pk] = String(v);
      recEvi(pk, { s: 'doc', q: quote || '', by: '从 7.2.6 设备性能表原文行识别' });
    });
    return true;
  }
  /* 7.2.7 下半段：电力变压器 + 水泵 / 风机 / 其他电气装置的节能评价。
     只填这两张表，不碰上面的照明功率设计值表。支持按 Tab / 多空格抽出的设备表。 */
  function rules727aux(txt, set) {
    var h = textHash(String(txt || ''));
    var st = cs('7.2.7');
    if (st && st.imp727 && st.imp727[h]) {
      return { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '', hit: 0, dup: true };
    }
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\r/g, '')
      .replace(/\n\t/g, '\t');
    var lines = T.split(/\n/), trs = [], eqs = [], mode = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/[ \t]+$/, '');
      if (!line.trim()) continue;
      var slim = line.replace(/\s+/g, '');
      if (/额定容量/.test(slim) && /空载/.test(slim) && /负载/.test(slim) && /短路阻抗/.test(slim)) {
        mode = 'tr'; continue;
      }
      if (/(设备类型|设备名称|设备型号)/.test(slim) && /效率/.test(slim) && /(标准|规范|依据)/.test(slim)) {
        mode = 'eq'; continue;
      }
      if (/^(?:电力变压器|水泵、风机|水泵|风机|其他)/.test(slim) && /(节能评价|效率|设备)/.test(slim) && slim.length < 60) {
        mode = ''; continue;
      }
      if (mode === 'tr') {
        var tc = t726Cells(line);
        if (tc.length < 10) continue;
        var off = 0;
        if (tc.length >= 11 && /^\d{1,3}$/.test(String(tc[0]).trim()) && t726Num(tc[1]) >= 100) off = 1;
        var cap = t726Num(tc[off]), vals = [];
        for (var j = off + 1; j < tc.length; j++) {
          var nv = t726Num(tc[j]);
          if (nv != null) vals.push(nv);
        }
        if (cap != null && cap > 0 && vals.length >= 10) {
          trs.push({ cap: cap, vals: vals.slice(0, 10) });
        }
      } else if (mode === 'eq') {
        var ec = t726Cells(line), type = '', ti = -1, std = '', si = -1;
        for (var k = 0; k < ec.length; k++) {
          if (!type && /水泵|风机|空调机组|冷却塔|其他/.test(ec[k])) { type = ec[k]; ti = k; }
          if (si < 0 && /(GB|GB\/T|JB|JGJ|标准|规范|依据)/i.test(ec[k])) { std = ec[k]; si = k; }
        }
        if (!type || ti < 0) continue;
        var seg = ec.slice(ti + 1, si > ti ? si : ec.length), nums = [];
        seg.forEach(function (x) { var v = t726Num(x); if (v != null) nums.push(v); });
        if (nums.length < 2) continue;
        var okEq = /不满足|不符合|不合格|否/.test(slim) ? false
          : (/满足|符合|合格|是|√/.test(slim) ? true : null);
        eqs.push({ type: type, design: nums[0], eval: nums[1], std: std, ok: okEq });
      }
    }

    var done = [], miss = [], n = 0;
    var trRows = [3, 4, 5];
    trs.forEach(function (r) {
      var ri = -1;
      for (var z = 0; z < trRows.length; z++) {
        var tk0 = 't8_' + trRows[z] + '_0_1';
        if (!st.ev[tk0] && !set[tk0]) { ri = trRows[z]; break; }
      }
      if (ri < 0) return;
      set['t8_' + ri + '_0_1'] = t726Fmt(r.cap, 0);
      for (var c = 0; c < 10; c++) set['t8_' + ri + '_' + (c + 1) + '_1'] = t726Fmt(r.vals[c], 2);
      n++;
    });
    if (n) done.push('电力变压器 ' + n + ' 台');
    var slots = { pump: [1, 2, 3], fan: [4, 5, 6], other: [7] };
    eqs.forEach(function (r) {
      var g = /水泵/.test(r.type) ? 'pump' : (/风机|空调机组|冷却塔/.test(r.type) ? 'fan' : 'other');
      var ri = -1;
      slots[g].forEach(function (x) {
        var ek1 = 't10_' + x + '_1_1';
        if (ri < 0 && !st.ev[ek1] && !set[ek1]) ri = x;
      });
      if (ri < 0) return;
      set['t10_' + ri + '_1_1'] = r.type;
      set['t10_' + ri + '_2_1'] = t726Fmt(r.design, 2);
      set['t10_' + ri + '_3_1'] = t726Fmt(r.eval, 2);
      if (r.std) set['t10_' + ri + '_4_1'] = r.std;
      if (r.ok != null) set['t10_' + ri + '_5_1'] = r.ok ? '√' : '';
      n++;
    });
    if (eqs.length) done.push('水泵 / 风机等设备 ' + eqs.length + ' 台');

    if (!trs.length) miss.push('电力变压器额定容量、空载/负载损耗、短路阻抗');
    if (!eqs.length) miss.push('水泵 / 风机效率、依据标准、是否满足');
    if (n && st) {
      st.imp727 = st.imp727 || {};
      st.imp727[h] = 1;
    }
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n };
  }

  function rules726(txt, set, keep) {
    var hRaw = textHash(String(txt || ''));
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\r/g, '')
      /* Word 表格抽出来是「一列一行、行首带 Tab」：把 \n\t 收回同一行，空行仍是行分隔 */
      .replace(/\n\t/g, '\t');
    var st = cs('7.2.6');
    if (st && !keep) t726CleanPumpRows(st.ev);
    var h = hRaw;
    if (st && st.imp726 && st.imp726[h]) {
      return { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '', hit: 0, dup: true };
    }
    var lines = T.split(/\n/), fans = [], pumpsH = [], pumpsC = [], hers = [], ecrs = [];
    var hdr = '', hdrN = 0, hdrOff = 0, secPump = '', fanHead = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/[ \u3000]+$/, '');
      if (!line.trim()) continue;
      var slim = line.replace(/\s+/g, '');
      /* 水泵表标题可能和表头之间夹着空行 / 序号，记下最近一次“供暖或空调水泵”的归属 */
      if (/供暖|采暖/.test(slim) && /水泵|循环泵/.test(slim)) secPump = 'h';
      else if (/空调|冷冻|冷却/.test(slim) && /水泵|循环泵/.test(slim)) secPump = 'c';
      var hk = t726HeaderKind(slim);
      if (hk) {
        var hc = t726Cells(line);
        hdr = hk; hdrN = hc.length;
        hdrOff = /^(?:序号|No\.?|编号)$/i.test(String(hc[0] || '').trim()) ? 1 : 0;
        fanHead = hk === 'fan' ? hc : null;
        continue;
      }
      if (/^(?:设计值|限值|规范值|标准值|降低幅度|降低比例|序号|备注)$/.test(slim)) continue;
      if (!hdr) continue;
      if (/(?:设备编号|设备名称|设计流量|设计扬程|单位风量耗功率|耗电输热比|耗电输冷|设计热负荷|设计冷)/.test(slim) &&
        !/\d+(?:\.\d+)?/.test(slim)) continue;
      var rawCells = t726Cells(line);
      /* DWG 主要设备表：表头有风量 + Ws值 + 全压效率，按列名逐段取，不能套固定 8 列 */
      if (hdr === 'fan' && fanHead && t726FanHasAir(fanHead)) {
        var fr = t726FanFromDwg(rawCells, fanHead);
        fr.forEach(function (r) { r.text = line; fans.push(r); });
        continue;
      }
      var cells = rawCells;
      if (hdrOff) cells = cells.slice(hdrOff);
      while (hdrN - hdrOff > cells.length) cells.push('');
      var rec = t726FromCells(hdr, cells, line);
      if (rec) {
        if (hdr === 'fan') fans.push(rec);
        else if (hdr === 'pump') {
          /* 两张水泵表同名，按最近的标题判断是供暖还是空调；判断不了就都放供暖侧 */
          var prev = i > 1 ? lines[i - 1] : '';
          if (secPump === 'c' || /空调|冷冻|冷却/.test(prev) || /空调|冷冻|冷却/.test(line)) pumpsC.push(rec);
          else pumpsH.push(rec);
        } else if (hdr === 'her') hers.push(rec);
        else if (hdr === 'ecr') ecrs.push(rec);
      }
    }
    var flat = T.replace(/\s+/g, '');
    if (!fans.length) fans = fans.concat(t726FromFlat('fan', flat));
    if (!hers.length) hers = hers.concat(t726FromFlat('her', flat));
    if (!ecrs.length) ecrs = ecrs.concat(t726FromFlat('ecr', flat));

    /* 风机：P(Y) / S(Y) 不写；K、X 开头优先排前面，没有 K/X 时按原顺序写其他风机 */
    fans = fans.filter(function (r) { return !t726FanExcluded(r.id); });
    fans.sort(function (a, b) { return t726FanRank(a.id) - t726FanRank(b.id); });

    var done = [], miss = [], n = 0;
    function writeArr(arr, bi, cols, mapper, label) {
      var hit = 0;
      arr.forEach(function (r) {
        var vals = mapper(r);
        if (!vals || !vals.some(function (v) { return v != null && v !== ''; })) return;
        if (t726Put(bi, cols, vals, set, keep, r.text || '')) { hit++; n++; }
      });
      if (hit) done.push(label + ' ' + hit + ' 行');
      return hit;
    }
    writeArr(pumpsH, 4, [0, 1, 2, 3, 4], function (r) {
      return [r.id || '供暖循环水泵', r.type || '供暖循环水泵', t726Fmt(r.flow, 2), t726Fmt(r.head, 2), t726Fmt(r.eff, 3)];
    }, '供暖系统循环水泵性能参数');
    writeArr(hers, 6, [0, 1, 2, 3, 4, 5, 6, 7], function (r) {
      return [t726Fmt(r.load, 2), t726Fmt(r.dt, 1), t726Fmt(r.A, 6), t726Fmt(r.B, 2),
        t726Fmt(r.L, 1), t726Fmt(r.alpha, 6), t726Fmt(r.design, 5), t726Fmt(r.limit, 5)];
    }, '集中供暖系统耗电输热比');
    var fanHit = writeArr(fans, 8, [0, 1, 2, 3, 4, 5, 6, 7], function (r) {
      return [r.id || '风机', r.type || '通风空调系统风机', r.form || '', t726Fmt(r.pressure, 1),
        t726Fmt(r.etaT, 3), t726Fmt(r.etaF, 3), t726Fmt(r.design, 4), t726Fmt(r.limit, 4)];
    }, '通风空调系统风机单位风量耗功率');
    if (fans.length > fanHit) miss.push('风机表只填了前 ' + fanHit + ' 行，剩余 ' + (fans.length - fanHit) + ' 台未写入（按设置不自动加行）');
    writeArr(pumpsC, 11, [0, 1, 2, 3, 4], function (r) {
      return [r.id || '空调循环水泵', r.type || '空调循环水泵', t726Fmt(r.flow, 2), t726Fmt(r.head, 2), t726Fmt(r.eff, 3)];
    }, '空调冷热水系统循环水泵性能参数');
    writeArr(ecrs, 13, [0, 1, 2, 3, 4, 5, 6, 7, 8], function (r) {
      return [t726Fmt(r.load, 2), t726Fmt(r.dt, 1), t726Fmt(r.A, 6), t726Fmt(r.B, 2),
        t726Fmt(r.L, 1), t726Fmt(r.alpha, 6), t726Fmt(r.design, 5), t726Fmt(r.limit, 5), t726Fmt(r.reduction, 1)];
    }, '空调冷热水系统耗电输冷（热）比');

    /* 风机降低比例：多台取最低降幅，偏保守 */
    var reds = [];
    fans.forEach(function (r) {
      var p = r.reduction;
      if (p == null && r.design != null && r.limit) p = (r.limit - r.design) / r.limit * 100;
      if (p != null && isFinite(p)) reds.push(p);
    });
    if (reds.length) {
      set.m9_0 = t726Fmt(Math.min.apply(null, reds), 1);
      recEvi('m9_0', { s: 'calc', by: '按各台风机的限值与设计值计算降低比例，多台取最低得 ' + set.m9_0 + '%' });
      done.push('风机单位风量耗功率降低比例 ' + set.m9_0 + '%（多台取最低）');
      n++;
    }

    /* 是否设集中供暖：只在文件明确写“是 / 否”或出现供暖水泵 / 耗电输热比表时勾 */
    var heatYes = /集中供暖系统[：:]\s*是|(?:本工程|本项目)[^。；]{0,30}(?:设|采用|设置)[^。；]{0,10}(?:集中供暖|集中采暖)/.test(flat);
    var heatNo = /集中供暖系统[：:]\s*否|(?:不设|无|不采用)[^。；]{0,10}(?:集中供暖|集中采暖)/.test(flat);
    if (heatYes || (!heatNo && (pumpsH.length || hers.length))) {
      set.o2_0 = '√'; set.o2_1 = null;
      recEvi('o2_0', { s: 'doc', by: heatYes ? '文件明确写设集中供暖系统' : '文件含供暖水泵/耗电输热比表，按设集中供暖勾选' });
      done.push('项目设集中供暖系统（是）'); n++;
    } else if (heatNo) {
      set.o2_1 = '√'; set.o2_0 = null;
      recEvi('o2_1', { s: 'doc', by: '文件明确写不设集中供暖系统' });
      done.push('项目不设集中供暖系统（否）'); n++;
    } else miss.push('是否设集中供暖系统');

    if (!fans.length) miss.push('风机单位风量耗功率（设备编号 / 风压 / 风机效率 / 设计值 / 限值）');
    if (!hers.length && !ecrs.length) miss.push('耗电输热比 / 耗电输冷（热）比计算表');
    var noLimit = fans.filter(function (r) { return r.limit == null; }).length +
      hers.filter(function (r) { return r.limit == null; }).length +
      ecrs.filter(function (r) { return r.limit == null; }).length;
    if (noLimit) miss.push(noLimit + ' 行没有限值，需按 GB 50189 / GB 50736 补');

    if (n && st) {
      st.imp726 = st.imp726 || {};
      st.imp726[h] = 1;
    }
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n };
  }
  /* 按表内“负荷 / 温差 / A / B / 管长 / α”和上面的水泵参数，
     用规范公式补设计值、限值、降低幅度；只在目标格为空时补设计值，
     限值和降低幅度按前面的填写实时重算。 */
  function t726PumpSum(bi) {
    var ev = (cs('7.2.6') && cs('7.2.6').ev) || {}, sum = 0, has = false;
    Object.keys(ev).forEach(function (k) {
      var m = k.match(new RegExp('^t' + bi + '_([^_]+)_0_1$'));
      if (!m) return;
      var row = m[1], g = t726Num(ev['t' + bi + '_' + row + '_2_1']);
      var h = t726Num(ev['t' + bi + '_' + row + '_3_1']);
      var e = t726Eff(ev['t' + bi + '_' + row + '_4_1']);
      if (g != null && h != null && e) { sum += g * h / e; has = true; }
    });
    return has ? sum : null;
  }
  function t726Recalc(ev, updateDom, keep) {
    var st = cs('7.2.6');
    if (!st) return;
    ev = ev || (st.ev = st.ev || {});
    var auto = st.auto726 = st.auto726 || {};
    var active = document.activeElement, akey = active && active.dataset ? active.dataset.ek : '';
    function setKey(k, val, digits) {
      if (val == null || !isFinite(val) || k === akey) return;
      var s = t726Fmt(val, digits == null ? 5 : digits);
      ev[k] = s;
      if (updateDom) {
        var el = document.querySelector('[data-ek="' + k + '"]');
        if (el && document.activeElement !== el) el.value = s;
      }
    }
    function rows(bi) {
      var ids = {};
      Object.keys(ev).forEach(function (k) {
        var m = k.match(new RegExp('^t' + bi + '_([^_]+)_0_1$'));
        if (m) ids[m[1]] = 1;
      });
      return Object.keys(ids);
    }
    [[6, '4', false], [13, '11', true]].forEach(function (cfg) {
      var bi = cfg[0], pumpBi = cfg[1], hasReduce = cfg[2];
      var ids = rows(bi);
      var pump = t726PumpSum(pumpBi);
      ids.forEach(function (row) {
        var pre = 't' + bi + '_' + row + '_';
        var load = t726Num(ev[pre + '0_1']), dt = t726Num(ev[pre + '1_1']);
        var A = t726Num(ev[pre + '2_1']), B = t726Num(ev[pre + '3_1']);
        var L = t726Num(ev[pre + '4_1']), alpha = t726Num(ev[pre + '5_1']);
        var design = t726Num(ev[pre + '6_1']);
        var limit = null;
        if (A != null && B != null && alpha != null && L != null && dt) {
          limit = A * (B + alpha * L) / dt;
          setKey(pre + '7_1', limit, 5);
          recEvi(pre + '7_1', { s: 'calc', by: '按 A×(B+α×L)/Δt 计算限值', dep: [pre + '2_1', pre + '3_1', pre + '5_1', pre + '4_1', pre + '1_1'] });
        } else {
          limit = t726Num(ev[pre + '7_1']);
        }
        /* 设计值空着，或上次是软件按公式填的，才随前面的参数更新；
           用户手填 / 文件自带的设计值不覆盖 */
        var dk = pre + '6_1';
        if ((design == null || auto[dk]) && pump != null && load && ids.length === 1) {
          design = 0.003096 * pump / load;
          setKey(dk, design, 5);
          auto[dk] = 1;
          recEvi(dk, { s: 'calc', by: '按水泵总功率与设计热/冷负荷计算设计值 0.003096×Σ(GH/η)/Q', dep: [pre + '0_1'] });
        }
        if (hasReduce && design != null && limit) {
          setKey(pre + '8_1', (limit - design) / limit * 100, 1);
          recEvi(pre + '8_1', { s: 'calc', by: '按(限值-设计值)/限值×100 计算降低幅度', dep: [pre + '6_1', pre + '7_1'] });
        }
      });
    });
  }
  function t726SyncScoreUI() {
    var st = cs('7.2.6');
    if (!st) return;
    document.querySelectorAll('#view .score-sel[data-i], #view .score-num[data-i]').forEach(function (el) {
      var i = +el.dataset.i;
      if (st.s && st.s[i] != null) el.value = st.s[i];
    });
    var pill = document.getElementById('clausePill');
    if (pill) pill.textContent = '本条自评得分 ' + clauseAuto('7.2.6') + ' / ' + clauseCap(BY['7.2.6']);
  }
  /* 按表内已填的设计值 / 限值判第 1、2 款；只判有完整数据、且没有缺限值的行 */
  function t726Pct(ev, keep) {
    var reds = [];
    Object.keys(ev || {}).forEach(function (k) {
      var m = k.match(/^t8_([^_]+)_(\d+)_1$/);
      if (!m || +m[2] !== 6) return;
      var pre = 't8_' + m[1] + '_';
      var d = t726Num(ev[pre + '6_1']), l = t726Num(ev[pre + '7_1']);
      if (d != null && l && l > 0) reds.push((l - d) / l * 100);
    });
    if (reds.length) {
      ev.m9_0 = t726Fmt(Math.min.apply(null, reds), 1);
      recEvi('m9_0', { s: 'calc', by: '按各台风机限值/设计值计算降低比例，多台取最低得 ' + ev.m9_0 + '%' });
    }
  }
  function t726Score(ev, keep) {
    t726Pct(ev, keep);
    function evalRows(bi, dCol, lCol, rCol) {
      var out = { seen: 0, unknown: 0, fail: 0 };
      Object.keys(ev || {}).forEach(function (k) {
        var m = k.match(new RegExp('^t' + bi + '_([^_]+)_(\\d+)_1$'));
        if (!m) return;
        var row = m[1], col = +m[2];
        if (col !== dCol && col !== lCol && col !== rCol) return;
        if (row === '0') return;
        var pre = 't' + bi + '_' + row + '_';
        var d = t726Num(ev[pre + dCol + '_1']);
        var l = t726Num(ev[pre + lCol + '_1']);
        var r = rCol != null ? t726Num(ev[pre + rCol + '_1']) : null;
        if (d == null && l == null && r == null) return;
        if (r != null && d == null && l == null) {
          out.seen++;
          if (r < 20) out.fail++;
          return;
        }
        if (d == null || l == null || l <= 0) { out.unknown++; return; }
        out.seen++;
        if (d > l * 0.8 + 1e-9) out.fail++;
      });
      return out;
    }
    var f = evalRows(8, 6, 7, null);
    var h = evalRows(6, 6, 7, null);
    var c = evalRows(13, 6, 7, 8);
    var st = cs('7.2.6');
    if (!st) return;
    st.s = st.s || [];
    var any = false;
    if (f.seen && !f.unknown) {
      st.s[0] = f.fail ? '0' : '2';
      any = true;
      recEvi('s:0', { s: 'calc', by: '按风机单位风量耗功率设计值/限值判定 → 第 1 款 ' + (f.fail ? '0' : '2') + ' 分' });
    }
    if ((h.seen || c.seen) && !(h.unknown || c.unknown)) {
      /* 只有集中供暖或只有空调冷热水时，按实际存在的系统判；两套都有则都要达标 */
      st.s[1] = ((h.seen && h.fail) || (c.seen && c.fail)) ? '0' : '3';
      any = true;
      recEvi('s:1', { s: 'calc', by: '按耗电输热/输冷比设计值/限值判定 → 第 2 款 ' + st.s[1] + ' 分' });
    }
    if (any) { st.ql = 's'; st.q = ''; }
  }

  /* 注意：全局另有一个同名 applyImported（导入历史报告用，见文件末尾）。
     函数声明会被提升覆盖，这里必须换个名字，否则单文件拖入会空跑。 */
  /* 同一份文件重复导入要跳过：内容哈希 + 该列是否还有数据 */
  function textHash(t) {
    var h = 5381, x = String(t || '');
    for (var i = 0; i < x.length; i++) h = ((h << 5) + h + x.charCodeAt(i)) | 0;
    return h + '_' + x.length;
  }
  function colHasData(id, col) {
    var st = cs(id), ev = (st && st.ev) || {};
    var ks = Object.keys(ev);
    for (var i = 0; i < ks.length; i++) {
      var m = ks[i].match(/^t\d+_\d+_(\d+)_\d+(_|$)/);
      if (m && +m[1] === col && ev[ks[i]] != null && String(ev[ks[i]]).trim() !== '') return true;
    }
    return false;
  }
  /* 返回已经导入过这份内容的列号（5/6/7），没有则 0 */
  function dupCol(id, hash) {
    var st = cs(id), imp = (st && st.impc) || {};
    for (var col = 5; col <= 7; col++) {
      var r = imp[col];
      if (r && r.h === hash && colHasData(id, col)) return col;
    }
    return 0;
  }
  function markImpCol(ids, col, name, hash) {
    ids.forEach(function (cid) {
      var st = cs(cid);
      if (!st) return;
      st.impc = st.impc || {};
      st.impc[col] = { n: name, h: hash };
    });
  }

  /* 类型Ⅰ/Ⅱ/Ⅲ 三列表：找一个还没填过的列，多份文件依次往后排，不覆盖前面那份 */
  function nextImpCol(id) {
    var st = cs(id);
    if (!st) return 5;
    var ev = st.ev || {};
    for (var i = 0; i < 3; i++) {
      var c = 5 + i, used = false;
      var keys = Object.keys(ev);
      for (var k = 0; k < keys.length; k++) {
        var mm = keys[k].match(/^t\d+_\d+_(\d+)_\d+(_|$)/);
        if (mm && +mm[1] === c && ev[keys[k]] != null && String(ev[keys[k]]).trim() !== '') { used = true; break; }
      }
      if (!used) return c;
    }
    return 0;      /* 三列都满了 */
  }

  /* ============ 7.2.10 卫生器具用水效率：卫生器具统计表 + 水效等级 ============ */
  function m7210Grade(v) {
    var t = String(v == null ? '' : v).replace(/\s+/g, '')
      .replace(/一/g, '1').replace(/二/g, '2').replace(/三/g, '3')
      .replace(/１/g, '1').replace(/２/g, '2').replace(/３/g, '3');
    var m = t.match(/(?:水效等级|用水效率等级|水效级别|用水效率级别)?[：:为达到不低于≥≤>]*([123])级/);
    if (!m) m = t.match(/^([123])(?:级)?$/);
    return m ? +m[1] : null;
  }
  function m7210Num(v) {
    var s = String(v == null ? '' : v).replace(/[,，\s]/g, '').replace(/[（(）)]/g, '');
    if (!s || /级|水效|效率|等级/.test(s)) return null;
    s = s.replace(/(?:套|个|只|组|件|具|台|处)$/, '');
    var m = s.match(/^(\d+(?:\.\d+)?)/);
    if (!m) return null;
    var x = parseFloat(m[1]);
    return isFinite(x) && x > 0 ? x : null;
  }
  function m7210Fmt(n) {
    if (n == null) return '';
    var x = Math.round(n * 100) / 100;
    return String(x);
  }
  /* 模板第 5 块选项顺序：0 龙头 / 1 大便器 / 2 小便器 / 3 淋浴器 / 4 其他 */
  function m7210Type(name) {
    var s = String(name || '');
    if (/水嘴|水龙头|龙头/.test(s)) return 0;
    if (/小便器|小便斗/.test(s)) return 2;
    if (/坐便器|蹲便器|大便器/.test(s)) return 1;
    if (/淋浴花洒|淋浴器|花洒/.test(s)) return 3;
    return 4;
  }
  /* 评分：全部达到 2 级 8 分；50% 以上数量达到 1 级且其他达到 2 级 12 分；全部 1 级 15 分。
     存在 3 级或节水数量少于总数量时按未全部达到 2 级判 0；数据不齐不猜。 */
  function m7210Score(rows) {
    var total = 0, g1 = 0, bad = 0, lack = 0;
    (rows || []).forEach(function (r) {
      if (!r || !r.name) return;
      var tq = r.total != null ? r.total : r.sav;
      if (tq == null || !(tq > 0)) { lack++; return; }
      total += tq;
      var g = r.grade;
      if (g !== 1 && g !== 2) {
        if (g === 3) { bad += tq; return; }
        lack++; return;
      }
      var cnt = r.sav != null ? r.sav : tq;
      if (!(cnt > 0)) { lack++; return; }
      if (cnt > tq) cnt = tq;
      if (g === 1) g1 += cnt;
      if (r.sav != null && cnt < tq - 1e-6) bad += (tq - cnt);
    });
    if (!total || lack) return { score: null, reason: '部分器具缺少数量或水效等级，未自动判分' };
    if (bad > 0) return { score: 0, reason: '存在未达到 2 级水效的器具（或节水器具数量少于用水器具数量），不满足得分条件' };
    if (g1 >= total - 1e-6) return { score: 15, reason: '全部卫生器具水效等级达到 1 级，得 15 分' };
    if (g1 >= total * 0.5 - 1e-6) return { score: 12, reason: '50% 以上数量达到 1 级且其他达到 2 级，得 12 分' };
    return { score: 8, reason: '全部卫生器具水效等级达到 2 级，得 8 分' };
  }
  /* ================= 8.1.4 / 8.2.5 海绵城市设计文件识别 ================= */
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
  function rules7210(text, set, keep) {
    var c = BY['7.2.10'], st = cs('7.2.10');
    var done = [], miss = [], skipped = [], rows = [];
    var raw = String(text == null ? '' : text).replace(/\r/g, '').replace(/[\u00a0\u3000]/g, ' ');
    var flat = normDocText(text || '').replace(/[\s\u00a0\u3000]+/g, '').replace(/[_＿]+/g, '');
    var lines = raw.split(/\n+/);
    var usedLine = {};
    function trimCell(x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); }
    function isSpecFix(s) {
      return /(?:水龙头|水嘴|龙头|浴缸|坐便器|蹲便器|大便器|小便器|小便斗|冲洗阀|淋浴花洒|淋浴器|花洒|洗脸盆|洗手盆|洗涤盆|拖布池|拖把池|净身器|净身盆|地漏|饮水器|开水器)/.test(String(s || ''));
    }
    function junkName(n) {
      var s = String(n || '').replace(/\s+/g, '');
      return !s || /^(?:序号|用水器具名称|卫生器具名称|器具名称|名称|合计|总计|小计|备注|说明|其他)$/.test(s) ||
        /^(?:表|注|说明|序号|工程名称|项目名称)/.test(s);
    }
    /* 表头识别：先按单元格语义定位，多列粘连成一格时按模板列序兜底 */
    function headerMap(line) {
      var compact = line.replace(/\s+/g, '');
      if (!/(?:水效等级|用水效率等级|水效级别|用水效率级别)/.test(compact)) return null;
      if (!/(?:器具|名称|水嘴|龙头|便器|淋浴|数量)/.test(compact)) return null;
      if (compact.length > 180 && /[。；;]/.test(compact)) return null;
      var cells = t726Cells(line);
      var map = { seq: -1, name: -1, total: -1, param: -1, sav: -1, grade: -1 };
      if (cells.length >= 2) {
        cells.forEach(function (cell, ci) {
          var s = String(cell || '').replace(/\s/g, '');
          if (!s) return;
          if (map.grade < 0 && /水效等级|用水效率等级|水效级别|用水效率级别/.test(s)) { map.grade = ci; return; }
          if (map.sav < 0 && /节水器具.{0,4}数量|节水.{0,3}数量/.test(s)) { map.sav = ci; return; }
          if (map.total < 0 && /(?:用水器具|卫生器具|器具|用水).{0,4}数量|数量|台数/.test(s)) { map.total = ci; return; }
          if (map.param < 0 && /参数|特点|规格|型号|性能|说明|备注/.test(s)) { map.param = ci; return; }
          if (map.name < 0 && /(?:器具|设备|卫生器具|用水器具).{0,2}名称|名称/.test(s)) { map.name = ci; return; }
          if (map.seq < 0 && /序号|编号|No\.?/i.test(s)) { map.seq = ci; return; }
        });
      }
      if (map.grade < 0) {
        if (cells.length >= 2) return null;
        map.name = 0; map.total = 1; map.param = 2; map.sav = 3; map.grade = 4;
      }
      if (map.name < 0) map.name = (map.seq === 0 ? 1 : 0);
      if (map.seq === 0 && map.name === 0) map.name = 1;
      if (map.total < 0 && map.sav < 0) {
        var off = (map.seq === 0 && map.name === 1) ? 1 : 0;
        map.total = off + 1; map.param = off + 2; map.sav = off + 3;
      }
      return map;
    }
    /* 1）有表头的卫生器具统计表（Tab / 多空格 / PDF 单空格行） */
    for (var li = 0; li < lines.length; li++) {
      var ln = trimCell(lines[li]);
      if (!ln) continue;
      var map = headerMap(ln);
      if (!map) continue;
      usedLine[li] = 1;
      for (var ri = li + 1; ri < lines.length && ri <= li + 100; ri++) {
        var rl = trimCell(lines[ri]);
        if (!rl) { if (ri > li + 1) break; else continue; }
        var rc = rl.replace(/\s+/g, '');
        if (headerMap(rl)) break;
        if (/^(?:合计|总计|小计)/.test(rc)) break;
        if (/^(?:注|说明|备注|工程名称|项目名称|序号)/.test(rc) && !/(?:水效等级|[123一二三]级)/.test(rc)) continue;
        if (rl.length > 200 && /[。；;]/.test(rl)) break;
        var cells = t726Cells(rl);
        var name = '', totalRaw = '', param = '', savRaw = '', gradeRaw = '';
        if (cells.length >= 2) {
          var cellAt = function (i) { return (i >= 0 && i < cells.length) ? trimCell(cells[i]) : ''; };
          name = cellAt(map.name);
          if (!name && map.seq >= 0) name = cellAt(map.seq + 1);
          if (!name) {
            for (var cx = 0; cx < cells.length; cx++) {
              if (cells[cx] && !/^\d+(?:\.\d+)?$/.test(trimCell(cells[cx])) && !/水效|等级/.test(cells[cx])) { name = trimCell(cells[cx]); break; }
            }
          }
          gradeRaw = cellAt(map.grade);
          if (m7210Grade(gradeRaw) == null) {
            for (var gx = 0; gx < cells.length; gx++) {
              if (m7210Grade(cells[gx]) != null) { gradeRaw = trimCell(cells[gx]); break; }
            }
          }
          if (map.total >= 0) totalRaw = cellAt(map.total);
          if (map.sav >= 0 && map.sav !== map.grade) savRaw = cellAt(map.sav);
          if (map.param >= 0) param = cellAt(map.param);
          if (param && (param === name || param === gradeRaw || (m7210Grade(param) != null && m7210Num(param) == null))) param = '';
          if (m7210Num(totalRaw) == null && m7210Num(savRaw) == null) {
            var nums = [];
            for (var nx = 0; nx < cells.length; nx++) {
              var cv = trimCell(cells[nx]);
              if (!cv || cv === name || cv === gradeRaw) continue;
              if (m7210Grade(cv) != null && m7210Num(cv) == null) continue;
              if (m7210Num(cv) != null && /^[\d,，.]+(?:\s*(?:套|个|只|组|件|具|台|处))?$/.test(cv)) nums.push(m7210Num(cv));
            }
            if (nums.length) totalRaw = String(nums[0]);
            if (nums.length > 1 && map.sav >= 0) savRaw = String(nums[1]);
          }
        }
        if (!name) {
          var mName = rl.match(/^\s*(?:\d+[.、]?\s*)?([^\t\d]{2,30})/);
          if (mName) name = trimCell(mName[1]).replace(/[，,；;]$/, '');
        }
        var grade = m7210Grade(gradeRaw || rl);
        var total = m7210Num(totalRaw);
        var sav = m7210Num(savRaw);
        if (total == null && sav == null) {
          var qm = rl.match(/(\d+(?:\.\d+)?)\s*(?:套|个|只|组|件|具|台|处)/g);
          if (qm) {
            total = m7210Num(qm[0]);
            if (qm.length > 1) sav = m7210Num(qm[1]);
          } else {
            var noGrade = rl.replace(/(?:水效等级|用水效率等级)?\s*[123一二三]\s*级/g, '');
            noGrade = noGrade.replace(/^\s*\d+\s+/, '');
            var nm = noGrade.match(/(\d+(?:\.\d+)?)/);
            if (nm) total = m7210Num(nm[1]);
          }
        }
        if (junkName(name)) continue;
        if (!isSpecFix(name) && grade == null && total == null) continue;
        if (!isSpecFix(name) && /^(?:主要|采用|本项目|本工程|设计|注|说明|对土建|土建|装修)/.test(name)) continue;
        if (grade == null && total == null && sav == null) continue;
        if (param && (m7210Num(param) != null || m7210Grade(param) != null || param === name)) param = '';
        if (sav != null && total != null && sav > total) sav = total;
        rows.push({ name: name.slice(0, 40), total: total, sav: sav, grade: grade, param: param.slice(0, 60), line: rl });
        usedLine[ri] = 1;
      }
    }
    /* 2）散文式句子：仅接受「器具名 + 明确水效等级 + 数量」，且一段同时列多个器具并写「分别」时跳过 */
    var FIXPROSE = /((?:感应式?|延时自闭式?|自闭式?|脚踏式?|红外感应式?|节水型?|智能式?|连体|分体|挂墙式|坐式|蹲式)?(?:水龙头|水嘴|龙头|坐便器|蹲便器|大便器|小便器|小便斗|冲洗阀|淋浴花洒|淋浴器|花洒|浴缸|洗脸盆|洗手盆|洗涤盆|拖布池|拖把池|净身器|净身盆))/g;
    for (var pli = 0; pli < lines.length; pli++) {
      if (usedLine[pli]) continue;
      var pl = trimCell(lines[pli]);
      if (!pl || pl.length > 320 || pl.indexOf('\t') >= 0) continue;
      var segs = pl.split(/[。；;]/);
      segs.forEach(function (seg) {
        FIXPROSE.lastIndex = 0;
        var ms = [], mm;
        while ((mm = FIXPROSE.exec(seg))) ms.push({ name: mm[1], i: mm.index, end: FIXPROSE.lastIndex });
        if (!ms.length) return;
        if (ms.length > 1 && /分别|依次|各\s*\d/.test(seg)) return;
        for (var k = 0; k < ms.length; k++) {
          var piece = seg.slice(ms[k].end, k + 1 < ms.length ? ms[k + 1].i : seg.length);
          var gr = m7210Grade(piece);
          if (gr == null) gr = m7210Grade(seg.slice(ms[k].end, Math.min(seg.length, ms[k].end + 60)));
          if (gr == null) continue;
          var qm = piece.match(/(\d+(?:\.\d+)?)\s*(?:套|个|只|组|件|具|台|处)/) ||
            piece.match(/(?:数量|共|计|配置)\s*[:：]?\s*(\d+(?:\.\d+)?)/);
          if (!qm) continue;
          var qty = parseFloat(qm[1]);
          if (!(qty > 0)) continue;
          var nm = trimCell(ms[k].name).replace(/^.*[，,、；;]/, '').slice(0, 40);
          rows.push({ name: nm, total: qty, sav: null, grade: gr, param: '', line: pl });
        }
      });
    }
    var seen = {};
    rows = rows.filter(function (r) {
      var sig = [String(r.name).replace(/\s+/g, ''), r.total == null ? '' : r.total, r.sav == null ? '' : r.sav,
        r.grade == null ? '' : r.grade, String(r.param || '').replace(/\s+/g, '')].join('|');
      if (seen[sig]) return false;
      seen[sig] = 1;
      return true;
    });
    if (rows.length > 40) { skipped.push('识别到 ' + rows.length + ' 行卫生器具，只写入前 40 行'); rows = rows.slice(0, 40); }
    /* 3）回填表格；keep 模式不覆盖非空单元格，不自动加行 */
    var wroteRows = 0, b10 = c && c.ev && c.ev[10];
    if (rows.length && b10 && st) {
      var ev = st.ev || (st.ev = {});
      var seq10 = function () {
        return tbSeq(b10, 10, st, '7.2.10').filter(function (e) { return e.key !== 'H' && e.cells && e.cells.length >= 2; });
      };
      var rid10 = function (e) { return e.base != null ? String(e.base) : String(e.key); };
      var vals10 = function (key) {
        var arr = [];
        for (var vi = 0; vi < 5; vi++) {
          var vv = ev['t10_' + key + '_' + vi + '_1'];
          arr.push(vv == null ? '' : String(vv).trim());
        }
        return arr;
      };
      var existSig = {};
      seq10().forEach(function (e) {
        var a = vals10(rid10(e));
        if (a.some(function (x) { return x !== ''; })) existSig[a.join('|')] = 1;
      });
      rows.forEach(function (r) {
        var totalS = r.total != null ? m7210Fmt(r.total) : '';
        var savVal = r.sav;
        if (savVal == null && (r.grade === 1 || r.grade === 2) && r.total != null) savVal = r.total;
        var savS = savVal != null ? m7210Fmt(savVal) : '';
        var vals = [r.name, totalS, r.param || '', savS, r.grade != null ? (r.grade + '级') : ''];
        var sig = vals.join('|');
        if (existSig[sig]) return;
        var seq = seq10(), target = null;
        for (var j = 0; j < seq.length; j++) {
          var rk = rid10(seq[j]), cur = vals10(rk);
          if (!cur.some(function (x) { return x !== ''; })) { target = rk; break; }
        }
        if (target == null) {
          if (keep) { skipped.push('模板表格已满，' + r.name + ' 未写入（只填空格模式不自动加行）'); return; }
          var lastE = seq.length ? seq[seq.length - 1] : null;
          if (!lastE) { skipped.push('表格没有可写行'); return; }
          var nk = addTbRow('7.2.10', 10, lastE.key);
          if (!nk) { skipped.push('表格加行失败'); return; }
          target = nk;
        }
        for (var ci = 0; ci < 5; ci++) {
          if (vals[ci] === '') continue;
          var kk = 't10_' + target + '_' + ci + '_1';
          if (keep && String(ev[kk] == null ? '' : ev[kk]).trim() !== '') continue;
          ev[kk] = vals[ci];
          var colName = ci === 0 ? '器具名称' : ci === 1 ? '用水器具数量' : ci === 2 ? '参数及特点' : ci === 3 ? '节水器具数量' : '水效等级';
          recEvi(kk, { s: 'doc', q: r.line || '', by: '从原文卫生器具行识别' + colName });
        }
        existSig[sig] = 1;
        wroteRows++;
      });
    }
    if (!rows.length) {
      miss.push('卫生器具统计表（器具名称 / 用水器具数量 / 水效等级）');
    } else {
      if (wroteRows) done.push('卫生器具统计表 ' + wroteRows + ' 行');
      if (skipped.length) miss = miss.concat(skipped);
      var tset = {};
      rows.forEach(function (r) { tset[m7210Type(r.name)] = 1; });
      var tnames = ['龙头', '大便器', '小便器', '淋浴器', '其他'];
      var picked = [];
      for (var ti = 0; ti < 5; ti++) {
        if (!tset[ti]) continue;
        set['o5_' + ti] = '√';
        picked.push(tnames[ti]);
        recEvi('o5_' + ti, { s: 'doc', by: '卫生器具表包含「' + tnames[ti] + '」类器具' });
      }
      if (picked.length) done.push('主要器具类型：' + picked.join('、'));
      var hasSav = rows.some(function (r) { return r.grade === 1 || r.grade === 2; });
      var explicitUse = /(?:本项目|本工程|本建筑|本单体|设计|均|全部|所有|统一)[^。；]{0,16}(?:采用|选用|设置|使用)[^。；]{0,16}节水(?:型)?(?:卫生)?器具/.test(flat) &&
        !/(?:应|宜|评价|评分|标准|规范)[^。；]{0,10}(?:采用|选用)[^。；]{0,10}节水/.test(flat);
      var explicitNo = /(?:未|不|无|没有)(?:采用|设置|使用)?[^。；]{0,8}节水(?:型)?(?:卫生)?器具/.test(flat);
      if (hasSav || explicitUse) {
        set.o8_0 = '√';
        recEvi('o8_0', { s: 'doc', by: hasSav ? '表格内器具水效等级为 1 级/2 级' : '文件明确采用节水器具' });
        done.push('采用节水器具：是');
      } else if (explicitNo) {
        set.o8_1 = '√';
        recEvi('o8_1', { s: 'doc', by: '文件明确未采用节水器具' });
        done.push('采用节水器具：否');
      }
    }
    /* 4）土建装修一体化选项：只认明确的「一体化」表述 */
    var noInt = /(?:非|未|不|没有)[^。；]{0,8}土建[^。；]{0,10}装修[^。；]{0,10}一体化|土建[^。；]{0,8}装修[^。；]{0,8}一体化[^。；]{0,8}[：:]\s*否|(?:非|未|不)一体化设计/.test(flat);
    var hasInt = /土建[^。；]{0,8}装修[^。；]{0,12}一体化|土建装修一体化/.test(flat);
    if (hasInt) {
      if (noInt) {
        set.o3_1 = '√';
        recEvi('o3_1', { s: 'doc', by: '文件写明土建与装修非一体化设计' });
        done.push('土建与装修一体化：否');
      } else {
        set.o3_0 = '√';
        recEvi('o3_0', { s: 'doc', by: '文件写明土建与装修一体化设计' });
        done.push('土建与装修一体化：是');
      }
    }
    /* 5）非一体化项目的节水措施 */
    var measSentence = flat.match(/[^。；]*(?:确保|保证|要求|约定|采取)[^。；]*(?:业主|用户|住户|使用人|购房者)[^。；]*(?:采用|选用|使用)?[^。；]*节水(?:型)?(?:卫生)?器具[^。；]*/);
    var measYes = !!measSentence && /(?:有|采取|签订|约定|要求|确保|保证)/.test(measSentence[0]);
    var measNo = /(?:没有|无|未采取|未设置|未约定)[^。；]{0,24}确保[^。；]{0,30}措施/.test(flat) ||
      /确保业主采用节水器具的措施[^。；]{0,10}[：:]?\s*否/.test(flat);
    if (measYes) {
      set.o13_0 = '√';
      recEvi('o13_0', { s: 'doc', by: '文件写明有确保业主采用节水器具的措施/约定' });
      done.push('非一体化项目节水措施：是');
      var mTxt = String(measSentence[0] || '').replace(/\s+/g, '').slice(0, 200);
      if (mTxt) {
        set.n15 = mTxt;
        recEvi('n15', { s: 'doc', q: mTxt, by: '摘录原文中确保业主采用节水器具的措施说明' });
        done.push('已填入措施说明');
      }
    } else if (measNo) {
      set.o13_1 = '√';
      recEvi('o13_1', { s: 'doc', by: '文件写明没有确保采用节水器具的措施' });
      done.push('非一体化项目节水措施：否');
    }
    /* 6）自动判分：按当前表格全部已填行计算（keep 模式也把原有行算进去）；数据完整才落分，已有得分保留 */
    var scoreRows = rows;
    if (st && b10) {
      var seqAll = tbSeq(b10, 10, st, '7.2.10').filter(function (e) { return e.key !== 'H' && e.cells && e.cells.length >= 2; });
      var allRows = [], anyAll = false;
      seqAll.forEach(function (e) {
        var kf = e.base != null ? String(e.base) : String(e.key);
        var v0 = String(st.ev['t10_' + kf + '_0_1'] == null ? '' : st.ev['t10_' + kf + '_0_1']).trim();
        var v1 = m7210Num(st.ev['t10_' + kf + '_1_1']);
        var v3 = m7210Num(st.ev['t10_' + kf + '_3_1']);
        var v4 = m7210Grade(st.ev['t10_' + kf + '_4_1']);
        if (!v0 && v1 == null && v3 == null && v4 == null) return;
        anyAll = true;
        allRows.push({ name: v0 || '未命名', total: v1, sav: v3, grade: v4 });
      });
      if (anyAll) scoreRows = allRows;
    }
    var scoreRes = m7210Score(scoreRows);
    var score = scoreRes.score;
    if (score != null && st) {
      st.s = st.s || [];
      if (keep && String(st.s[0] == null ? '' : st.s[0]).trim() !== '') {
        skipped.push('7.2.10 已有得分（' + st.s[0] + '），保留原值');
        if (done.indexOf('卫生器具统计表 ' + wroteRows + ' 行') < 0) done.push('保留已有得分');
      } else {
        st.s[0] = String(score);
        st.ql = 's'; st.q = '';
        recEvi('s:0', { s: 'calc', by: scoreRes.reason });
        done.push('得分：' + score + ' 分（' + scoreRes.reason + '）');
      }
    } else if (rows.length) {
      miss.push('无法自动判分：' + scoreRes.reason);
    }
    return {
      done: done.filter(function (v, i, a) { return a.indexOf(v) === i; }),
      miss: miss.filter(function (v, i, a) { return a.indexOf(v) === i; }),
      skipped: skipped,
      hit: rows.length,
      rows: rows.length,
      wrote: wroteRows,
      score: score
    };
  }

  function applyClauseImport(id, text, name, meta, ctx) {
    var c = BY[id];
    if (!c || !cs) return;
    var st = cs(id), txt = normDocText(text), set = {}, res, rowsN = 0, both = null, pbBoth = null;
    /* 5.1.1 / 5.2.1 是「一行一间房」的表：识别结果一律往后追加，任何情况下都不覆盖；
       两条吃同一份报告，导入一次两条一起填 */
    var appendOnly = !!(IA_TABLE[id]);
    var keep = !!(ctx && ctx.fillEmpty);
    st.ev = st.ev || {};
    /* 单文件 / 多文件的第一份：先清掉本条表格旧数据，再识别；
       追加型（5.1.1/5.2.1）和只填空格的条文不清。放在识别前，避免第一份先落到旧行后面。 */
    if (ctx && ctx.replace && !keep && !appendOnly && !sndIs(id) && !luxIs(id) && !hvIs(id) && !thermIs(id) && !dayIs(id) && !therm529Is(id) && id !== '7.2.6') {
      var onlyCol = (IMP_COL[id] || id === '7.1.1') ? ((ctx && ctx.col) || 5) : 0;
      if (id === '7.2.4' && ctx.scope === 'load') onlyCol = 0;   /* 负荷表不分Ⅰ/Ⅱ/Ⅲ列，整表替换 */
      Object.keys(st.ev).forEach(function (k) {
        if (!/^t\d+_(?:[A-Za-z]\d+|\d+)_\d+_\d+(_|$)/.test(k)) return;
        /* 7.2.4 上下两张表分开导入：热工只替换 t1_，负荷只替换 t3_ */
        if (id === '7.2.4' && ctx.scope === 'thermal' && !/^t1_/.test(k)) return;
        if (id === '7.2.4' && ctx.scope === 'load' && !/^t3_/.test(k)) return;
        if (onlyCol) {
          var mc = k.match(/^t\d+_(?:[A-Za-z]\d+|\d+)_(\d+)_/);
          if (mc && +mc[1] !== onlyCol) return;      /* 别的列（其它楼栋）不能清 */
        }
        delete st.ev[k];
      });
      if (id === '5.2.10') {
        if (st.ins) { delete st.ins[3]; delete st.ins[8]; }
        Object.keys(st.ev).forEach(function (k) { if (/^(?:mc0_|mc6_)/.test(k)) delete st.ev[k]; });
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '5.2.11') {
        delete st.ev.m1_0; delete st.ev.m2_0; delete st.ev.m2_1;
        if (st.ins) { delete st.ins[4]; delete st.ins[6]; }
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '6.1.3') {
        delete st.ev.o2_0; delete st.ev.o2_1;
        ['o4_0', 'o4_1', 'o4_2', 'o4_3', 'mc5_0', 'mc5_1', 'm5_0', 'o7_0', 'o7_1', 'n10'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '6.1.4') {
        ['mc1_0', 'mc1_1', 'm1_0', 'o3_0', 'o3_1', 'm4_0', 'm5_0', 'm5_1', 'n7'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '6.2.1') {
        ['m1_0', 'm2_0', 'm4_0', 'n11'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '7.1.1') {
        /* 表头只在「第 1 列」重导时清；后面导别的楼栋不能把表头抹掉 */
        if (((ctx && ctx.col) || 5) === 5) {
          ['m1_0', 'm1_1', 'm2_0', 'm2_1', 'm3_0'].forEach(function (k) { delete st.ev[k]; });
        }
      }
      if (id === '6.2.3') {
        ['m2_0', 'm3_0', 'm4_0', 'm5_0', 'm6_0', 'm7_0', 'm8_0', 'mc0_0', 'mc9_0',
          'm10_0', 'm10_1', 'mc10_0', 'mc10_1', 'mc11_0', 'mc11_1', 'mc11_2', 'mc11_3'].forEach(function (k) { delete st.ev[k]; });
        Object.keys(st.ev).forEach(function (k) { if (/^s3826_|^s3843_/.test(k)) delete st.ev[k]; });
        if (st.ins) { delete st.ins[13]; delete st.ins[15]; }
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '6.2.4') {
        ['o1_0', 'o1_1', 'o3_0', 'o3_1'].forEach(function (k) { delete st.ev[k]; });
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '7.1.2') {
        ['o2_0', 'o2_1', 'o4_0', 'o4_1', 'n6', 'o8_0', 'o8_1', 'o10_0', 'o10_1',
          'm12_0', 'm12_1', 'm13_0', 'm13_1', 'm22_0', 'm22_1', 'n20'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '7.1.6') {
        /* 自动加行的键是 t2_a1…，上面的通用清理只认数字化行号，这里要单独清干净 */
        Object.keys(st.ev).forEach(function (k) { if (/^t2_/.test(k)) delete st.ev[k]; });
        delete st.ev.n4;
        if (st.ins) delete st.ins[2];
      }
      if (id === '8.1.4') {
        /* 控制项：只清识别写入项，保留说明 n3 和控制项达标状态 st.v */
        ['o1_0', 'o1_1', 'm5_0', 'm6_0', 'm7_0'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) delete st.ins[9];
      }
      if (id === '8.2.5') {
        /* 只清第 1 / 4 款得分，保留人工填的第 2 / 3 款与两段说明 */
        ['m1_0', 'm2_0', 'm3_0', 'm10_0', 'm11_0', 'm12_0'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) { delete st.ins[5]; delete st.ins[14]; }
        if (st.s) { st.s[0] = ''; st.s[3] = ''; }
        st.q = ''; st.ql = '';
      }
      if (id === '8.2.2') {
        /* 两张表的行键是数字 / a1…，通用清理的正则抓不到，这里按表格整体清 */
        Object.keys(st.ev).forEach(function (k) { if (/^(t8_|t10_)/.test(k)) delete st.ev[k]; });
        ['m2_0', 'm3_0', 'm4_0', 'm5_0', 'm11_0'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) { delete st.ins[8]; delete st.ins[10]; }
        st.s = [];              /* 覆盖导入时得分按新文件重算，不沿用上一份文件的分 */
        st.q = ''; st.ql = '';
      }
      if (id === '7.2.10') {
        /* 通用正则能清 t10_ 模板行，但选项 / 说明 / 自动加行 / 得分要单独清 */
        ['o3_0', 'o3_1', 'o5_0', 'o5_1', 'o5_2', 'o5_3', 'o5_4', 'o8_0', 'o8_1', 'o13_0', 'o13_1', 'n15'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) delete st.ins[10];
        st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '7.2.8') {
        Object.keys(st.ev).forEach(function (k) { if (/^g728_/.test(k)) delete st.ev[k]; });
        delete st.ev.m0_0; delete st.ev.m1_0;
        if (st.s) { st.s[0] = ''; st.s[3] = ''; }
        st.q = ''; st.ql = '';
        st.imp728 = {};
        delete st.ai728File;
        delete st.ai728Score;
      }
      if (id === '9.2.1') {
        ['m0_0', 'm0_1', 'm0_2'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) delete st.ins[2];
        if (st.s) st.s[0] = '';
        delete st.ai921Score;
        st.q = ''; st.ql = '';
      }
    }
    if (ctx && ctx.replace && !keep && id === '7.2.7' && ctx.scope === 'aux') {
      /* 7.2.7 下段单独覆盖导入：只清电力变压器 / 水泵风机表，不动上段照明 t6_ */
      Object.keys(st.ev).forEach(function (k) { if (/^(?:t8_|t10_)/.test(k)) delete st.ev[k]; });
      if (st.s) st.s[2] = '';
      st.q = ''; st.ql = '';
      st.imp727 = {};
    }
    var evSnap = null;
    if (ctx && ctx.fillEmpty) {
      var snapIds = [id];
      if (id === '6.1.2' || id === '6.2.1') snapIds.push('6.1.2', '6.2.1');
      if (sndIs(id)) snapIds.push('5.1.4', '5.2.6', '5.2.7');
      if (luxIs(id)) snapIds.push('5.1.5', '7.2.7');
      evSnap = {};
      snapIds.forEach(function (cid) {
        var s0 = cs(cid), m0 = {};
        Object.keys((s0 && s0.ev) || {}).forEach(function (k) {
          m0[k] = s0.ev[k] == null ? '' : String(s0.ev[k]);
        });
        evSnap[cid] = m0;
      });
    }
    if (id === '5.2.10') res = rules5210(txt, set, keep);
    else if (id === '5.2.11') { res = rules5211(txt, set, keep); rowsN = res.hit || 0; }
    else if (id === '6.1.3') { res = rules613(txt, set); rowsN = res.hit || 0; }
    else if (id === '6.1.4') { res = rules614(txt, set); rowsN = res.hit || 0; }
    else if (id === '6.1.2' || id === '6.2.1') {
      /* 6.1.2（控制项）与 6.2.1（评分项）吃同一份佐证材料：导一次，两条一起填 */
      pbBoth = pbApply(text, !!(ctx && ctx.replace), !!(ctx && ctx.fillEmpty));
      var pbCur = (id === '6.1.2') ? pbBoth.r1 : pbBoth.r2;
      res = { done: pbCur.done, miss: pbCur.miss, skipped: [], side: '', hit: pbBoth.n };
      rowsN = pbBoth.n;
    }
    else if (id === '6.2.3') { res = rules623(txt, set, keep); rowsN = res.hit || 0; }
    else if (id === '6.2.4') { res = rules624(txt, set, keep); rowsN = res.hit || 0; }
    else if (id === '7.1.2') { res = rules712(text, set); rowsN = res.hit || 0; }   /* 设备表按 Tab 列对位，用原文 */
    else if (id === '7.1.6') { res = rules716(text, set, keep); rowsN = res.hit || 0; }  /* 电梯 / 扶梯统计表按 Tab 列对位，用原文 */
    else if (id === '8.2.2') { res = rules822(txt, set, keep); rowsN = res.hit || 0; }   /* 年径流总量控制率 + 两张雨水表 */
    else if (id === '8.1.4') { res = rules814(txt, set, keep); rowsN = res.hit || 0; }   /* 场地海绵指标 + 绿色雨水基础设施表 */
    else if (id === '8.2.5') { res = rules825(txt, set, keep); rowsN = res.hit || 0; }   /* 海绵指标 + 两张统计表，按第 1 / 4 款落分 */
    else if (id === '7.2.6') { res = rules726(text, set, keep); rowsN = res.hit || 0; }  /* 风机 / 水泵 / 耗电输热（冷）比 */
    else if (id === '7.2.10') { res = rules7210(text, set, keep); rowsN = res.hit || 0; }  /* 卫生器具统计表 + 水效等级，用原文保留表格列 */
    else if (id === '7.2.7' && ctx && ctx.scope === 'aux') { res = rules727aux(text, set); rowsN = res.hit || 0; }
    else if (id === '7.2.8') { res = rules728(txt, set); rowsN = res.hit || 0; }
    else if (id === '9.2.1') { res = rules921(txt, set); rowsN = res.hit || 0; }
    else if (sndIs(id)) {
      res = rulesSnd(txt, keep, id === '5.2.6');
      rowsN = res.n;
    }
    else if (luxIs(id)) {
      res = rulesLux(txt, keep);
      rowsN = res.n;
    }
    else if (hvIs(id)) {
      res = rules516(text, keep);          /* 暖通表按 Tab 列对位，必须用原文（规范化会把中文列名之间的 Tab 吃掉） */
      rowsN = res.n;
    }
    else if (thermIs(id)) {
      res = rules517(text);          /* 5.1.7 屋顶/东西外墙表，保留原文空格与 Tab */
      rowsN = res.n;
    }
    else if (dayIs(id)) {
      res = rules528(text, keep);          /* 5.2.8 采光/天然光统计表 */
      rowsN = res.n;
    }
    else if (therm529Is(id)) {
      res = rules529(text, name, keep);    /* 5.2.9 室内热湿环境（自然通风 / 人工冷热源） */
      rowsN = res.n;
    }
    else if (appendOnly) {
      both = iaFillBoth(txt);
      res = (id === '5.1.1') ? both.r511 : both.r521;
      rowsN = (id === '5.1.1') ? both.n511 : both.n521;
    }
    else if (id === '7.1.1') {
      /* 7.1.1 单独识别：只写 7.1.1，不再把结果镜像到 7.2.4 */
      var colC = (ctx && ctx.col) || 5;
      var r711c = rules711(txt, set, null, colC);
      res = { done: r711c.done, miss: r711c.miss, fails: r711c.fails || [], skipped: [], side: '', hit: r711c.n };
      rowsN = r711c.n;
    }
    else if (id === '7.2.4') {
      res = rules724(txt, set, ctx || {});
      /* 7.2.4 单独识别：不再镜像进 7.1.1，两条各自导入各自核对 */
    }
    else res = { done: [], miss: ['本条暂未配置识别规则'], skipped: [], side: '' };
    st.ev = st.ev || {};
    var wroteN = 0;
    Object.keys(set).forEach(function (k) {
      /* 模型已经填了一部分时，本地只补空格：已有值不覆盖；某张表已经有内容时不再往里加行，避免重复 */
      if (ctx && ctx.fillEmpty) {
        if (String(st.ev[k] == null ? '' : st.ev[k]).trim() !== '') return;
        if (set[k] == null || set[k] === '') return;
        if (fillKeepRadioBlocked(st, set, k)) return;
        var tp = String(k).match(/^(t\d+_)/);
        if (tp) {
          var rm = String(k).match(/^t(\d+)_([A-Za-z]?\d+)_/);
          var rowHas = rm && Object.keys(st.ev).some(function (x) {
            return x.indexOf('t' + rm[1] + '_' + rm[2] + '_') === 0 && String(st.ev[x] == null ? '' : st.ev[x]).trim() !== '';
          });
          var tbHas = Object.keys(st.ev).some(function (x) {
            return x.indexOf(tp[1]) === 0 && String(st.ev[x] == null ? '' : st.ev[x]).trim() !== '';
          });
          var tpl = rm && /^\d+$/.test(rm[2]) && BY[id] && BY[id].ev && BY[id].ev[+rm[1]];
          var isTplRow = !!(tpl && tpl.r && +rm[2] < tpl.r.length);
          if (!rowHas && tbHas && !isTplRow) return;   /* 这张表已经有别的行，不再追加新行；模板原有行仍可补空格 */
        }
      }
      st.ev[k] = set[k];
      wroteN++;
    });
    if (ctx && ctx.fillEmpty) {
      if (appendOnly) rowsN = (id === '5.1.1') ? both.n511 : both.n521;
      else if (evSnap) {
        /* 规则直接写 st.ev 时没有走上面的 set 循环，按导入前后快照统计本次新增的非空数据格 */
        var diffN = 0;
        Object.keys(evSnap).forEach(function (cid) {
          var s0 = cs(cid), ev = (s0 && s0.ev) || {};
          Object.keys(ev).forEach(function (k) {
            var nv = ev[k] == null ? '' : String(ev[k]).trim();
            if (!nv) return;
            var ov = evSnap[cid][k];
            ov = ov == null ? '' : String(ov).trim();
            if (ov === '' || (ov === '/' && nv !== '/')) diffN++;
          });
        });
        rowsN = diffN;
      }
    }
    if (id === '7.1.1') t711ApplyControl(st, r711c.n, keep);
    if (id === '7.2.6') { t726Recalc(st.ev, false, false); t726Score(st.ev, false); }
    if (id === '7.2.8' && res && res.rate != null) {
      st.s = st.s || [];
      st.s[0] = String(t728ScoreFromRate(res.rate));
      st.ql = 's'; st.q = '';
    }
    if (id === '9.2.1' && res && res.rate != null) {
      st.s = st.s || [];
      if (!keep || String(st.s[0] == null ? '' : st.s[0]).trim() === '') st.s[0] = String(score921(res.rate));
      st.ql = 's'; st.q = '';
    }
    if (id === '8.2.5' && res && res.scores) {
      st.s = st.s || [];
      if (res.scores.s1 != null && (!keep || String(st.s[0] == null ? '' : st.s[0]).trim() === '')) st.s[0] = String(res.scores.s1);
      if (res.scores.s4 != null && (!keep || String(st.s[3] == null ? '' : st.s[3]).trim() === '')) st.s[3] = String(res.scores.s4);
      st.ql = 's'; st.q = '';
    }
    var note = '';
    var want = '';
    try { want = btWant(); } catch (e) { want = ''; }
    if (res.side && want && want !== res.side) {
      note = '当前"建筑类型"选的是' + (want === 'r' ? '住宅建筑' : '公共建筑') + '，另一侧表格被隐藏，可在首页"总览"里改';
    }
    if (res.cover && res.cover.lack) {
      note = (note ? note + '；' : '') + '本报告只含 ' + res.cover.have + '，' + res.cover.lack + ' 未做预评估，已按「' + IA_MISS_FILL + '」补齐（可改）';
    }
    if (both) {
      var otherN = (id === '5.1.1') ? both.n521 : both.n511;
      var otherId = (id === '5.1.1') ? '5.2.1' : '5.1.1';
      note = (note ? note + '；' : '') + '同一条数据已一并写入 ' + otherId + ' 的表格 ' + otherN + ' 行';
      if (both.full) note += '；表格只有 5 行，多出来的房间没有写入，可删掉一行或清空后再导';
    }
    if (sndIs(id)) {
      var parts = [];
      var hasAir = !!(res.cp && (res.cp.air['外墙'] || res.cp.air['隔墙'] || res.cp.air['窗'] ||
        res.cp.air['门'] || res.cp.air['楼板'] || res.cp.imp));
      if (hasAir) parts.push('5.1.4 构件隔声表、5.2.7 项目情况与得分');
      if (res.ns && (res.ns.s1 != null || res.ns.s2 != null)) parts.push('5.2.6 两款得分');
      if (parts.length) note = (note ? note + '；' : '') + '本次写入：' + parts.join(' ＋ ');
    }
    if (luxIs(id) && res.rooms && res.rooms.length) {
      note = (note ? note + '；' : '') + '本次写入：5.1.5 照度（设计值/标准值）＋ 7.2.7 照度与 LPD（实际值 / 目标值，目标值按 GB/T 50034-2024 各表自动取值）';
      var handT = [], refT = [];
      res.rooms.forEach(function (r) {
        if (/楼梯间/.test(r.name)) return;
        var t = luxTarget(r.name);
        if (t == null && r.LPDt == null) handT.push(r.name);
        else if (t != null && /活动室|寝室|睡眠区|多功能活动室|喂奶室/.test(r.name)) refT.push(r.name + ' ' + t.toFixed(1));
      });
      if (refT.length) note += '；GB/T 50034-2024 表6.3.9未单列幼儿园这些房间，目标值按表6.3.3、6.3.9、6.3.15相近功能房间取：' + refT.slice(0, 6).join('、') + (refT.length > 6 ? ' 等' : '');
      if (res.rooms.some(function (r) { return /楼梯间/.test(r.name); })) note += '；楼梯间 GB/T 50034-2024 表6.3.9、6.3.15 未单列，目标值留空不填；照度按表5.3.8教育建筑楼梯间 100 lx（UGR 22 / U0 0.40 / Ra 80）';
      if (handT.length) note += '；GB/T 50034-2024 目标值表没有这些房间，目标值需手填：' + handT.slice(0, 6).join('、') + (handT.length > 6 ? ' 等' : '');
      if (res.rooms.some(function (r) { return /喂奶室/.test(r.name); })) note += '；喂奶室 GB/T 50034-2024 表5.3.8 未列，照度标准值按 JGJ 39-2016 表6.3.4 取 150 lx（UGR 19 / U0 0.6 / Ra 80）';
      if (res.fix && res.fix.length) {
        var fx = res.fix.map(function (f) { return f.room + ' ' + f.what + ' ' + f.from + '→' + f.to; });
        note += '；识别值与规范值不同的 ' + fx.length + ' 项已按 GB/T 50034-2024 改正：' + fx.slice(0, 6).join('，') + (fx.length > 6 ? ' 等' : '');
      }
      if (!res.rooms.some(function (r) { return luxMainRoom(r.name); })) {
        note += '；照度书里没有「主要功能房间」（活动室/教室/办公等），7.2.7 第 1 款未自动打分，请按实际手选';
      }
    }
    if (id === '7.2.7' && ctx && ctx.scope === 'aux' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次只写入电力变压器和水泵 / 风机等设备节能评价（只填空格），上面的照明功率设计值表未动';
    }
    if (hvIs(id) && res.rooms && res.rooms.length) {
      note = (note ? note + '；' : '') + '本次写入 5.1.6 房间温湿度 / 新风量（只填空格）；' +
        '标准值按 GB 50736-2012 表3.0.2 常用值（夏 26℃、体育馆 28℃；冬 20℃；夏湿 60%/冬湿 30%）和表3.0.6 新风量自动填，设计值空缺处填“/”，请核对';
      var noStdH = res.noStd || [];
      if (noStdH.length) {
        note += '；图纸未给设计温度的房间：' + noStdH.slice(0, 6).join('、') + (noStdH.length > 6 ? ' 等' : '');
      }
    }
    if (thermIs(id) && res.rows && res.rows.length) {
      note = (note ? note + '；' : '') + '本次写入 5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度与限值（只填空格），请核对';
      if (res.pad) note += '；报告没算到的格子已填“/”，不会再被另一份文件合并填入（换文件请先点“清空表格”）';
    }
    if (dayIs(id) && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.8 采光达标面积 / 总面积 / 达标比例，并按达标比例给出可判定的得分；只填空格，请核对';
      var no528 = [];
      var dayNames = { res: '住宅 300lx/8h', inner: '公建内区', base: '地下空间', main: '公建主要功能空间 4h/d' };
      ['res', 'inner', 'base', 'main'].forEach(function (k) { if (!(res.blocks && res.blocks[k] && res.blocks[k].length)) no528.push(dayNames[k]); });
      if (no528.length) note += '；本文件没有包含的统计块：' + no528.join('、');
      var auto528 = (res.done || []).filter(function (s) { return s.indexOf('自动加') >= 0 || s.indexOf('重算') >= 0 || s.indexOf('跳过') >= 0; });
      if (auto528.length) note += '；' + auto528.join('；');
    }
    if (therm529Is(id) && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.9 自然通风 / 人工冷热源汇总与结论得分；表格其余空行填“/”，避免两份报告合并，请核对';
    }
    if (id === '5.2.10' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.10 的通风表（住宅按房间、公建按分析区域）';
      if (res.done.some(function (s) { return s.indexOf('GB 55038-2025') >= 0; })) note += '；厨房已按 GB 55038-2025 第6.3.3条核对通风开口面积（≥ 地面面积 10% 且 ≥ 0.60㎡），不满足的「是否符合要求」填否';
    }
    if (id === '5.2.11' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.11 的可调节遮阳面积、比例、外窗 / 透明幕墙统计表，并按比例自动落分，请核对';
    }
    if (id === '6.1.3' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次从建筑总说明读取总停车数、无障碍停车位与停车方式；充电桩数量没写的不猜，需电气专业说明补充';
    }
    if (id === '6.1.4' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取自行车/非机动车停车位数量；规划条件要求的数量图纸没写的留空，请核对';
    }
    if (pbBoth) {
      var pbN = (id === '6.1.2') ? pbBoth.r2.done.length : pbBoth.r1.done.length;
      note = (note ? note + '；' : '') + '同一份材料已同时写入 6.1.2（控制项，按最近站点 ' +
        (pbBoth.r1.dist == null ? '—' : pbBoth.r1.dist + ' m') + ' 判' + (pbBoth.r1.ok ? '达标' : '不达标') +
        '）与 6.2.1（评分项，' + pbN + ' 项）；6.2.1 得分表已按距离 / 线路数自动填好，可手动改，不影响明细';
    }
    if ((id === '7.1.1' || id === '7.2.4') && res.done && res.done.length) {
      if (res.fails && res.fails.length) {
        note = (note ? note + '；' : '') + '按限值判定有 ' + res.fails.length + ' 项不满足，对应行「是否满足」没打勾：' +
          res.fails.slice(0, 5).join('；') + (res.fails.length > 5 ? ' 等' : '');
      }
      if (id === '7.2.4' && res.hotClim && (!ctx || ctx.scope !== 'load')) {
        note = (note ? note + '；' : '') + '夏热冬暖：传热系数 K 只判是否满足，太阳得热系数 SHGC / 遮阳系数 SC 才计提高比例；体形系数、窗墙比、地面热阻等其他性能的提高比例统一填「/」' +
          (res.hotKFails && res.hotKFails.length ? '；K 超过限值的：' + res.hotKFails.slice(0, 3).join('；') + '，第 1 款不得分'
            : (res.hotKChecked ? '；K 已核对 ' + res.hotKChecked + ' 项，均满足限值' : '')) +
          (res.hotKMissing && res.hotKMissing.length ? '；K 限值缺失未判：' + res.hotKMissing.slice(0, 3).join('、') : '');
      }
      if (id === '7.1.1') {
        note = (note ? note + '；' : '') + '本次只写 7.1.1 的节能设计表，7.2.4 未改动；「是否满足」按参评值与参照值逐项判定';
      } else {
        var sc724 = (ctx && ctx.scope) || '';
        note = (note ? note + '；' : '') + (sc724 === 'load'
          ? '本次只写下方供暖空调全年计算负荷表和第 2 款得分，上方围护结构热工表未动；负荷表数值取自计算书 10.2 表（报告单位 kWh/㎡、表头单位 kW），请核对单位'
          : '本次只写上方围护结构热工性能表和第 1 款得分，下方供暖空调负荷表未动；负荷表如需填写请用负荷表右侧的「识别文件」');
      }
    }
    if (id === '6.2.4' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + (res.byConcl
        ? '报告只写了结论「6.2.4 得 ' + (res.score || 0) + ' 分」，没给具体距离：已按结论落分并勾选两项，表格里的距离请手填'
        : '本次按报告里的步行距离填了开敞空间 / 运动场地两项，得分按 ≤300m / ≤500m 自动落 ' + (res.score || 0) + ' 分，可手动改');
    }
    if (id === '6.2.3' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次按报告写明的情况填了评价要点与得分表勾选（公建 ' + (res.pub || 0) +
        ' 项 / 住宅 ' + (res.res || 0) + ' 项），得分已按项数落到 ' + (res.score || 0) + ' 分，可手动改';
    }
    if (id === '7.1.2' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取冷 / 热负荷、空调形式、分区与分区控制、冷热源设备基础参数、变频说明、SCOP 设计值；' +
        '是 / 否只在文件写了做法时才勾；设备表只写设备编号 / 类型 / 台数 / 制冷量 / 制热量，用于核对 SCOP 限值；' +
        '7.1.2 第 2 款按电冷源综合制冷性能系数 SCOP 判定，限值按 GB 50189-2015 表 4.2.12 查（多台 / 多类型按冷量加权）；' +
        '冷热源机组表只放冷水机组 / 空气源热泵这类机组，多联机放电冷源设备表，两张表不混填' +
        (res.clim && res.clim.def ? '；文件没写建筑气候区，SCOP 限值按夏热冬暖地区取' : '');
    }
    if (id === '7.1.6' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取电梯 / 自动扶梯的设备型号、台数与节能性能、节能控制措施；' +
        '勾选只按文件里明确写到的措施，条文原文里的“应…”不算；简要说明只摘录文件写到的措施，请核对';
    }
    if (id === '7.2.6' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取 7.2.6 的风机 Ws、供暖 / 空调循环水泵与耗电输热（冷）比；' +
        '第 1 款按每台风机设计值 ≤ 限值×0.8 给 2 分，第 2 款按耗电输热（冷）比 ≤ 限值×0.8 给 3 分，' +
        '多台全部满足才给分；耗电输热（冷）比的限值和降低幅度按前面的负荷 / 温差 / A / B / 管长 / α 自动算，设计值空着时按上面的水泵参数自动补；' +
        '风机限值按 GB 50189-2015 表 4.3.22 的系统形式补，行数超出模板会自动加行，请核对';
    }
    if (id === '7.2.10' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次从卫生器具表读取器具名称、用水器具数量、节水器具数量与水效等级，并按 2 级 8 分 / 50% 以上达到 1 级 12 分 / 全部 1 级 15 分自动判分；' +
        '只按文件明确写出的水效等级识别，不推算产品等级；请核对表格是否已包含全部卫生器具，以及"土建与装修一体化 / 非一体化措施"是否已按实际情况填写';
      if (res.miss && res.miss.length) note += '；' + res.miss.join('、');
    }
    if (id === '7.2.8' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次填建筑能耗表的「能耗约束值 / 实际能耗」两列（供暖空调、照明、单位面积全年总能耗、降低幅度），' +
        (res.rate != null ? '降低幅度 ' + t726Fmt(res.rate, 1) + '%；' : '') +
        '一份文件一张表、已增加的表保留；第 1 款得分按降低幅度 5%→6 分、10%→8 分、15%→10 分，请核对';
    }
    if (id === '9.2.1' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次从供暖空调能耗计算书读取分项与降低幅度' +
        (res.area ? '，按本次参评建筑面积 ' + t726Fmt(res.area, 2) + '㎡ 折算年 kWh' : (res.perArea ? '；未找到本次参评建筑面积，分项与总能耗不折算为 kWh，只填降低幅度' : '')) +
        (res.rate != null ? '；降低幅度 ' + t726Fmt(res.rate, 2) + '%，按 20/30/40/50/60% 对应 10/15/20/25/30 分落 ' + score921(res.rate) + ' 分' : '') +
        '；照明与单位面积全年总能耗不计入 9.2.1，请核对';
    }
    if (id === '8.1.4' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取场地用地面积、有调蓄雨水功能的绿地和水体面积之和、场地绿地面积、占比及绿色雨水基础设施表；8.1.4 是控制项，是否达标请人工确认，不自动改达标状态';
    }
    if (id === '8.2.5' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取海绵指标、绿色雨水基础设施表与透水铺装表；第 1 款按 ≥40%→3 分、≥60%→5 分，第 4 款按 ≥50%→3 分自动落分；第 2 款屋面 80% 与第 3 款道路 80% 需人工判断，未自动给分';
    }
    if (!(ctx && ctx.dryRun)) {
      env.setLastImp({
        id: id, name: name || '文件', n: (appendOnly || sndIs(id) || luxIs(id) || hvIs(id) || thermIs(id) || dayIs(id) || therm529Is(id) || id === '5.2.11' || id === '6.1.2' || id === '6.1.3' || id === '6.1.4' || id === '6.2.1' || id === '6.2.3' || id === '6.2.4' || id === '7.1.1' || id === '7.1.2' || id === '7.1.6' || id === '7.2.6' || id === '7.2.8' || id === '7.2.10' || id === '8.1.4' || id === '8.2.5' || id === '9.2.1') ? rowsN : res.done.length, miss: res.miss,
        skipped: res.skipped || [], side: res.side || '', note: note,
        done: (res.done || []).slice(0, 20), fails: (res.fails || []).slice(0, 10),
        appendOnly: appendOnly,
        peek: (meta && meta.kind === 'dwg')
          ? (hvIs(id) ? 'DWG 图纸 · 暖通设计说明里的室内空调设计参数表'
            : id === '7.1.6' ? 'DWG 图纸 · 按文字坐标还原电梯选型表'
              : 'DWG 图纸 · 只取设计值有实数的房间')
          : (meta && meta.pages ? 'PDF 共 ' + meta.pages + ' 页 · ' : '') + txt.replace(/\s+/g, ' ').slice(0, 140)
      });
      save();
      renderClauseIfCurrent(id);
      refreshTopNav();
    }
    if (appendOnly) {
      var oN = (id === '5.1.1') ? both.n521 : both.n511;
      var oId = (id === '5.1.1') ? '5.2.1' : '5.1.1';
      var msg = (rowsN || oN)
        ? ('已追加：' + id + ' ' + rowsN + ' 行、' + oId + ' ' + oN + ' 行（原有内容保留），请核对')
        : '这份文件没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）';
      if (both.full) msg += '；表格已满 5 行，其余房间未写入';
      if (!(ctx && ctx.quiet)) toast(msg);
      return { n: rowsN, oN: oN, full: !!both.full };
    }
    if (sndIs(id)) {
      var msgS = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.4 / 5.2.6 / 5.2.7 同步，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msgS);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '7.2.7' && ctx && ctx.scope === 'aux') {
      var msgA = rowsN
        ? ('已填入 ' + rowsN + ' 项（电力变压器 / 水泵风机节能评价，原有内容保留），照明功率设计值表未动，请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致，或不是电气设备表）'));
      if (!(ctx && ctx.quiet)) toast(msgA);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (luxIs(id)) {
      var isOcr = !!(meta && meta.kind === 'ocr');
      var msgL = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.5 / 7.2.7 同步，原有内容保留），请核对' +
          (res.rooms && res.rooms.some(function (r) { return r.UGR != null || r.U0 != null || r.Ra != null; })
            ? '；UGR / 照度均匀度 / 显色指数已按文件取值（标准列按 GB/T 50034-2024），核对后按实际改'
            : '；文件里没有 UGR / 照度均匀度 / 显色指数，这三组列需手填'))
        : (isOcr
          ? '这是图片，表格线太密，本机 OCR 会把数字拆错、顺序打乱（实测 300 会读成 3 0 9），识别不可靠；请用这份表的 Word / PDF 原件'
          : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）')));
      if (!(ctx && ctx.quiet)) toast(msgL);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (hvIs(id)) {
      var msgH = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.6 温湿度 / 新风量，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (rowsN && res.noStd && res.noStd.length) msgH += '；标准值文件里没给的，需按 GB 50736-2012 手填';
      if (!(ctx && ctx.quiet)) toast(msgH);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (thermIs(id)) {
      var msgT = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (rowsN && res.pad) msgT += '；报告没算到的格子已填“/”';
      if (!(ctx && ctx.quiet)) toast(msgT);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (dayIs(id)) {
      var msgD = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.2.8 采光统计与达标得分，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msgD);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (therm529Is(id)) {
      var msg529 = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.2.9 自然通风 / 人工冷热源汇总与得分，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msg529);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '7.2.6') {
      var msg726 = rowsN
        ? ('已填入 7.2.6 的风机 / 水泵 / 耗电输热（冷）比 ' + rowsN + ' 项，并按 20% 降幅判两款得分，请核对' +
          (res.miss && res.miss.length ? '；未识别 ' + res.miss.join('、') : ''))
        : ('这份文件没有可填的 7.2.6 内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msg726);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '7.2.10') {
      var msg7210 = rowsN
        ? ('已填入 7.2.10 的卫生器具用水效率表 ' + rowsN + ' 项' +
          (res.wrote ? '（表格写入 ' + res.wrote + ' 行' + (res.score != null ? '，自动判分 ' + res.score + ' 分' : '，得分需手选') + '）' : '') +
          (res.miss && res.miss.length ? '；未识别 ' + res.miss.join('、') : '') + '，请核对')
        : ('这份文件没有可填的 7.2.10 内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（未找到带器具名称、数量和水效等级的表格或明确语句）'));
      if (!(ctx && ctx.quiet)) toast(msg7210);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '8.1.4') {
      var msg814 = rowsN
        ? ('已填入 8.1.4 的用地规模、调蓄绿地面积与绿色雨水基础设施表 ' + rowsN + ' 项' +
          (res.miss && res.miss.length ? '（' + res.miss.join('、') + '）' : '') + '，控制项是否达标请人工确认')
        : ('这份文件没有可填的 8.1.4 内容' + (res.miss && res.miss.length ? '：' + res.miss.join('、') : ''));
      if (!(ctx && ctx.quiet)) toast(msg814);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '8.2.5') {
      var sc825 = res.scores || {};
      var msg825 = rowsN
        ? ('已填入 8.2.5 的海绵指标与统计表 ' + rowsN + ' 项' +
          (sc825.s1 != null || sc825.s4 != null
            ? '；自动判分：第 1 款 ' + (sc825.s1 != null ? sc825.s1 + ' 分' : '未判') + '，第 4 款 ' + (sc825.s4 != null ? sc825.s4 + ' 分' : '未判') + '；屋面 / 道路两款需人工判断'
            : '；屋面 / 道路两款需人工判断') + '，请核对')
        : ('这份文件没有可填的 8.2.5 内容' + (res.miss && res.miss.length ? '：' + res.miss.join('、') : ''));
      if (!(ctx && ctx.quiet)) toast(msg825);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '9.2.1') {
      var msg921 = rowsN
        ? ('已填入 9.2.1 的供暖空调能耗表 ' + rowsN + ' 项' +
          (res.rate != null ? '，降低幅度 ' + t726Fmt(res.rate, 2) + '%，自动判分 ' + score921(res.rate) + ' 分' : '') +
          (res.miss && res.miss.length ? '（' + res.miss.join('、') + '）' : '') + '，请核对')
        : ('这份文件没有可填的 9.2.1 内容' + (res.miss && res.miss.length ? '：' + res.miss.join('、') : ''));
      if (!(ctx && ctx.quiet)) toast(msg921);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (!(ctx && ctx.quiet)) {
      toast(res.done.length
        ? ('已用《' + (name || '文件') + '》' +
          ((IMP_COL[id] && !(id === '7.2.4' && ctx && ctx.scope === 'load') || id === '7.1.1') && ctx && ctx.col ? ('填入类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][ctx.col - 5] + ' ') : (ctx && ctx.replace ? (id === '7.2.4' && ctx.scope === 'load' ? '覆盖供暖空调负荷表 ' : '覆盖') : '')) +
          '填入 ' + res.done.length + ' 项' +
          (res.warn ? '。⚠ ' + res.warn : '') + '，请核对')
        : '这份文件里没找到本条数据；可换一份，或用「从文件识别填入」编排多个文件');
    }
    return { n: (ctx && ctx.fillEmpty) ? rowsN : res.done.length, oN: 0, full: false };
  }

  /* 7.2.8 识别：表里 4 行分别是供暖空调系统能耗 / 照明系统能耗 /
     单位面积全年总能耗 / 能耗降低幅度，列是「能耗约束值（参照建筑、GB 55015）／实际能耗（设计建筑）」。
     文件没写降低幅度时按 (1 - 实际/约束)×100 算。

     这类报告（典型标题「xx 综合能耗节能率计算书」，如 31-1栋-综合能耗节能率计算书.pdf）常见版式：
       能耗分类 | 能耗子类 | 设计建筑(kWh/㎡) | 参照建筑(kWh/㎡) | 节能率(%)
       建筑负荷：耗冷量 83.15 85.43、耗热量 0 0、冷热合计
       供冷电耗：冷热源 / 水系统 / 风系统 → 供冷合计
       供暖电耗 → 供暖合计；空调风机电耗 → 风机合计
       采暖空调电耗 19.92 27.99 28.83%
       照明电耗 14.30 18.96 24.58%
       建筑综合电耗 34.22 46.95 27.11%
       即：综合节能率 =（参照建筑－设计建筑）/ 参照建筑 ×100%
     所以只取「采暖空调电耗 / 照明电耗 / 建筑综合电耗」三行，前两列依次是设计、参照，
     最后那一列百分数就是降低幅度，子项行（供冷电耗、供暖电耗、空调风机电耗、各合计）一律不要。 */
  /* 7.2.8 气候分区判定：先认文件明写的「气候分区：夏热冬暖」，
     没写就按气象地点 / 工程地点 / 项目所在地的城市推；城市不在表里就看省名；都没有就返回 null（留空） */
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

  /* 9.2.1：从 7.2.8 能耗计算书 / BESI 明细结果中只取供暖空调部分（供暖、供冷、风机、总能耗），
     有明确本次参评建筑面积时按面积折算年 kWh；没有面积只填降低幅度并判分，不猜。
     判分按现行 GB/T 50378-2019（2024 年版）20/30/40/50/60% 对应 10/15/20/25/30 分，
     不沿用 7.2.8 的降幅档位，也不取照明 / 单位面积全年总能耗。 */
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

  return {
    IA_MISS_FILL: IA_MISS_FILL,
    IA_NAME: IA_NAME,
    IA_TABLE: IA_TABLE,
    IMP_COL: IMP_COL,
    IMP_RULES: IMP_RULES,
    P623_R: P623_R,
    T724: T724,
    T724_K_ROWS: T724_K_ROWS,
    T724_RATE_SKIP: T724_RATE_SKIP,
    T724_SHGC_ROWS: T724_SHGC_ROWS,
    fillKeepRadioBlocked: fillKeepRadioBlocked,
    applyClauseImport: applyClauseImport,
    becsParse: becsParse,
    besiParse: besiParse,
    clearIATable: clearIATable,
    dayFillBlocks: dayFillBlocks,
    dayIs: dayIs,
    dayKind: dayKind,
    dayParse: dayParse,
    dupCol: dupCol,
    hv712ClimIdx: hv712ClimIdx,
    hv712ScopLimit: hv712ScopLimit,
    hv712ScopPick: hv712ScopPick,
    hvFill: hvFill,
    hvIs: hvIs,
    iaAppendRows: iaAppendRows,
    iaCheck521Row: iaCheck521Row,
    iaCover: iaCover,
    iaFillBoth: iaFillBoth,
    iaFmt: iaFmt,
    iaOver: iaOver,
    iaTier: iaTier,
    impClearIs: impClearIs,
    luxFill515: luxFill515,
    luxFill727: luxFill727,
    luxIs: luxIs,
    luxTarget: luxTarget,
    markImpCol: markImpCol,
    nextImpCol: nextImpCol,
    normDocText: normDocText,
    pbApply: pbApply,
    rules516: rules516,
    rules517: rules517,
    rules5210: rules5210,
    rules5211: rules5211,
    rules528: rules528,
    rules529: rules529,
    rules613: rules613,
    rules614: rules614,
    rules623: rules623,
    rules624: rules624,
    rules711: rules711,
    rules712: rules712,
    rules716: rules716,
    rules724: rules724,
    rules726: rules726,
    rules7210: rules7210,
    m7210Score: m7210Score,
    m7210Grade: m7210Grade,
    m7210Type: m7210Type,
    rules727aux: rules727aux,
    rules728: rules728,
    rules921: rules921,
    parse921: parse921,
    score921: score921,
    rules822: rules822,
    rules814: rules814,
    rules825: rules825,
    hmParseSponge: hmParseSponge,
    hmScore825: hmScore825,
    rulesLux: rulesLux,
    rulesSnd: rulesSnd,
    sndCatOf: sndCatOf,
    sndFill514: sndFill514,
    sndFill526: sndFill526,
    sndFill527: sndFill527,
    sndIs: sndIs,
    t711RecomputeSat: t711RecomputeSat,
    t711ApplyControl: t711ApplyControl,
    t724Climate: t724Climate,
    t724RatePct: t724RatePct,
    t726FanLimit: t726FanLimit,
    t726Fmt: t726Fmt,
    t726Num: t726Num,
    t726RateFromPair: t726RateFromPair,
    t726Recalc: t726Recalc,
    t726Score: t726Score,
    t726SyncScoreUI: t726SyncScoreUI,
    textHash: textHash,
    therm529ArtScore: therm529ArtScore,
    therm529Fill: therm529Fill,
    therm529Is: therm529Is,
    therm529NatScore: therm529NatScore,
    thermCond: thermCond,
    thermFill: thermFill,
    thermIs: thermIs,
    thermPadSlash: thermPadSlash,
    thermPos: thermPos
  };
};
