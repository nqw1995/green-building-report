/* GB/T 50378 本地识别规则模块：5.2.10 开窗/窗地比、5.2.11 外窗可开启面积（GB/T 50378 第 5 章）。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["05-envelope-window"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var recEvi = scope.recEvi;
    var docLines = scope.docLines;
    var pickPct = scope.pickPct;
    var detectSide5210 = scope.detectSide5210;
    var rooms5210 = scope.rooms5210;
    var pubOcrBlock = scope.pubOcrBlock;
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
    } else miss.push('气候分区（未识别，住宅普通房间“是否符合”留空待确认）');

    /* 2. 住宅：优先按"开地比"表逐房间填（房间类型=户型+房间），没有表才用汇总比例 */
    if (!allowR) {
      skipped.push('住宅表（文件判定为公共建筑）');
    } else {
      var climKnown = !!clim;
      var th = climKnown ? ((clim === '夏热冬暖' || clim === '温和B') ? 12 : ((clim === '夏热冬冷' || clim === '温和A') ? 8 : 5)) : null;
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
          var pass = isKit
            ? (climKnown ? (rm.ratio >= th && !kitBad.length) : !kitBad.length)
            : (climKnown ? rm.ratio >= th : null);
          if (isKit) kitR.push(rm.type + '：' + (kitBad.length
            ? ('不满足 GB 55038-2025 第6.3.3条（' + kitBad.join('；') + '）')
            : '满足 GB 55038-2025 第6.3.3条（开口面积 ≥ 地面面积×10% 且 ≥0.60㎡）'));
          var hitR = putR(3, [rm.type, String(rm.area), String(rm.open), rm.ratio + '%', pass == null ? '' : (pass ? '是' : '否')], '住宅', qrm, function (k, rid, c0) {
            if (c0 === 4) return {
              s: 'calc', q: qrm,
              by: isKit
                ? (climKnown
                  ? ('厨房：按开地比 ' + rm.ratio + '% 与 5.2.10 当地限值 ' + th + '% 比较' +
                    (kitBad.length ? '，且不满足 GB 55038-2025 第6.3.3条（' + kitBad.join('；') + '）' : '，并满足 GB 55038-2025 第6.3.3条（≥10% 且 ≥0.60㎡）') +
                    ' → 判' + (pass ? '符合' : '不符合'))
                  : ('厨房：气候分区未识别，按 GB 55038-2025 第6.3.3条（开口面积 ≥ 地面面积×10% 且 ≥0.60㎡）判定 → 判' + (pass ? '符合' : '不符合')))
                : ('按开地比 ' + rm.ratio + '% 与当地限值 ' + th + '% 比较判定'),
              dep: ['t3_' + rid + '_3_1']
            };
            return { s: 'doc', q: qrm, by: '房间通风开地比表：' + ['房间类型', '地面面积', '通风开口面积', '开地比'][c0] +
              (climKnown ? ('（当地限值 ' + th + '%）') : (isKit ? '（厨房按 GB 55038-2025 第6.3.3条判定）' : '（气候分区未识别，是否符合待确认）')) +
              (isKit && climKnown ? '；厨房另按 GB 55038-2025 第6.3.3条核开口面积 ≥10% 且 ≥0.60㎡' : '') };
          });
          if (hitR && !hitR.dup) insR.push(rm.type);
        });
        done.push('住宅房间 ' + rooms.length + ' 行：' + rooms.map(function (r) { return r.type; }).join('、') +
          (insR.length ? ('；新写入 ' + insR.length + ' 行') : '；表内已有同值行，未重复写') +
          (climKnown ? '' : '；气候分区未识别，普通房间“是否符合”留空待确认'));
        if (kitR.length) done.push('厨房通风开口（GB 55038-2025 第6.3.3条）：' + kitR.join('；'));
        if (hasBalcony5210 && kitR.length) done.push('厨房外设阳台时，阳台的自然通风开口面积应不小于厨房与阳台地面面积总和的 10% 且不小于 0.60㎡，表格里未单列阳台归属，需人工核对');
      } else if (ratio != null) {
        set['t3_0_3_1'] = ratio + '%';
        recEvi('t3_0_3_1', { s: 'doc', q: ratioQuote || '', by: climKnown ? ('原文住宅通风开口面积比（当地限值 ' + th + '%）') : '原文住宅通风开口面积比（气候分区未识别，是否符合留空待确认）' });
        if (climKnown) {
          set['t3_0_4_1'] = ratio >= th ? '是' : '否';
          recEvi('t3_0_4_1', { s: 'calc', q: ratioQuote || '', by: '按 ' + ratio + '% 与当地限值 ' + th + '% 比较判定', dep: ['t3_0_3_1'] });
          done.push('住宅通风开口面积比 ' + ratio + '%（' + (ratio >= th ? '≥' : '＜') + th + '% 要求，判' + (ratio >= th ? '符合' : '不符合') + '）');
        } else {
          done.push('住宅通风开口面积比 ' + ratio + '%（气候分区未识别，“是否符合”留空待确认）');
        }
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
    scope.rules5210 = rules5210;
    scope.rules5211 = rules5211;
  };
})();
