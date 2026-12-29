/* 深圳专篇导出、模板语义与建筑说明识别（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppSz = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  /* 导出统一口径：条文有实际明细时按明细得分，只有明细全空才回退得分表手选值 */
  function exScore(id) { return typeof __app.clauseExportScore === 'function' ? __app.clauseExportScore(id) : __app.clauseScore(id); }
  function exTotals() { return typeof __app.clauseExportScore === 'function' ? __app.totals(exScore) : __app.totals(); }
  function exChapter(code) { return typeof __app.clauseExportScore === 'function' ? __app.chapterStat(code, exScore) : __app.chapterStat(code); }
  function szClean(s) { return String(s == null ? '' : s).replace(/\r/g, '').replace(/[ \t\u00A0\u3000]+/g, ' ').trim(); }
  function szGradeNum(s) {
    var t = szClean(s);
    var m = /([1-9一二三四五六七八九])\s*级/.exec(t) || /^\s*([1-9])\s*$/.exec(t);
    if (!m) return 0;
    var mp = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    return mp[m[1]] || parseInt(m[1], 10) || 0;
  }
  function szNumStr(n) {
    if (!isFinite(n)) return '';
    return String(Math.round(n * 100) / 100).replace(/\.0+$/, '');
  }
  function szRound1(n) {
    var x = Math.round(n * 10) / 10;
    return isFinite(x) ? String(x) : '';
  }
  function szReadCell(cell, key, ev) {
    if (!cell || cell.hid) return '';
    var out = '';
    if (cell.items && cell.items.length) {
      var sel = [];
      cell.items.forEach(function (it, ii) {
        var v = ev[key + '_' + ii];
        if (v && v !== '0' && v !== 'false') sel.push(String(it));
      });
      out = sel.join('、');
    } else if (cell.parts && cell.parts.length) {
      var pk = 0, hasInput = false;
      cell.parts.forEach(function (pt) {
        if (!pt || pt.br) return;
        if (pt.v != null) { out += String(pt.v); return; }
        var vv = ev[key + '_x' + pk]; pk++;
        if (vv != null && String(vv).trim() !== '') { out += String(vv).trim(); hasInput = true; }
      });
      if (!hasInput) return '';
      out = out.trim();
    } else if (cell.cb1) {
      var cv = ev[key];
      if (cv && cv !== '0' && cv !== 'false') out = '☑';
    } else if (cell.v == null || cell.v === '') {
      var v2 = ev[key];
      if (v2 != null) out = String(v2).trim();
    }
    return out.replace(/\s+/g, ' ').trim();
  }
  /* 技术措施说明：把评价要点里已填的内容整理成「技术措施说明」句式（参考已填专篇的写法：
     直接写技术做法、关键参数和指标，不照抄评价要点/表头/勾选框） */
  function szUnitTxt(v, u) {
    var s = szClean(v);
    if (!s) return '';
    if (!u) return s;
    if (/[a-zA-Z%]|dB|分贝|级/.test(s)) return s;
    return s + u;
  }
  function szSentence(s) {
    var v = szClean(s);
    if (!v) return '';
    v = v.replace(/^[，、；;：:]+|[，、；;：:]+$/g, '');
    if (!v) return '';
    if (!/[。！？]$/.test(v)) v += '。';
    return v;
  }
  function szMixText(b, bi, ev) {
    var parts = b.parts || [], out = '', has = false, fi = 0, ci = 0, i;
    for (i = 0; i < parts.length; i++) {
      var pt = parts[i];
      if (!pt || pt.br) { out += ' '; continue; }
      if (pt.v != null) { out += String(pt.v); continue; }
      if (pt.cb) {
        var ck = 'mc' + bi + '_' + (ci++), on = !!ev[ck];
        var nx = parts[i + 1];
        if (nx && nx.v != null) {
          i++;
          if (on) { has = true; out += String(nx.v).replace(/^[\s\u3000]+/, ''); }
        } else if (on) { has = true; out += '是'; }
        continue;
      }
      var mk = 'm' + bi + '_' + (fi++), mv = szClean(ev[mk]);
      if (mv) {
        has = true;
        if (/为\s*[：:]\s*$/.test(out)) out = out.replace(/\s*[：:]\s*$/, '');
        else out = out.replace(/[：:]\s*$/, '为');
        out += mv;
      }
    }
    if (!has) return '';
    var s = out.replace(/[√☑✓□☐]/g, '').replace(/[ \t\u3000]+/g, ' ')
      .replace(/（\s*）/g, '').replace(/\(\s*\)/g, '')
      .replace(/[；;，,、]\s*([。；;])/g, '$1')
      .replace(/_{2,}/g, '')
      .replace(/\s+）/g, '）').trim();
    s = s.replace(/^[，、；;：:]+|[，、；;：:]+$/g, '');
    return s;
  }
  /* 5.2.7 第 3 个表：按行内文字识别构件与建筑类别，不再依赖固定行号 */
  function sz527Values(c, st) {
    var out = {};
    try {
      var ev = (st && st.ev) || {}, curBt = '';
      var seq = __app.tbSeq(c.ev[3], 3, st, c.id);
      seq.forEach(function (ent) {
        if (ent.key === 'H') return;
        var txt = '', val = '', pos = 0;
        ent.cells.forEach(function (cell) {
          if (cell && cell.bt) curBt = cell.bt;
          if (cell && cell.v) txt += szClean(cell.v) + ' ';
          var sp = (cell && cell.s) || 1;
          var vv = szReadCell(cell, 't3_' + ent.base + '_' + pos + '_' + sp, ev);
          if (vv && !val) val = vv;
          pos += sp;
        });
        if (/住宅建筑/.test(txt)) curBt = 'r';
        if (/公共建筑/.test(txt)) curBt = 'p';
        if (!val) return;
        if (curBt === 'r') {
          if (/撞击声/.test(txt)) out.slabImpact = val;
          else if (/隔墙两侧/.test(txt)) out.wallAir = val;
          else if (/楼板上下/.test(txt)) out.slabAir = val;
        } else if (curBt === 'p') {
          if (/外围护结构/.test(txt)) out.pubOuter = val;
          else if (/撞击声/.test(txt)) out.pubImpact = val;
          else if (/隔墙两侧/.test(txt)) out.pubWallAir = val;
          else if (/楼板上下/.test(txt)) out.pubSlabAir = val;
        }
      });
    } catch (e) { }
    return out;
  }
  /* 常见表格条文的专业句式；返回 null 表示用通用表格摘要 */
  function szTableSpecial(c, b, bi, st, ev) {
    if (c.id === '5.2.1') {
      if (bi === 2) {
        var w521 = sz521Worst();
        if (!w521) return [];
        var names521 = ['氨', '甲醛', '苯', 'TVOC', '氡'], units521 = ['mg/m³', 'mg/m³', 'mg/m³', 'mg/m³', 'Bq/m³'];
        var vs521 = [];
        for (var i521 = 0; i521 < 5; i521++) {
          var raw521 = w521.vals[i521];
          if (!raw521 || /^(\/|—|-|－|无|未检测|未提供)$/.test(raw521)) continue;
          if (w521.nums[i521] != null) vs521.push(names521[i521] + ' ' + szUnitTxt(raw521, units521[i521]));
          else vs521.push(names521[i521] + ' ' + raw521);
        }
        if (!vs521.length) return [];
        var room521 = w521.room ? '（' + w521.room + '）' : '';
        var tail521;
        if (w521.exceed.length) {
          tail521 = '其中' + w521.exceed.join('、') + '超过GB/T 18883规定限值，不满足标准5.2.1条第1款要求';
        } else if (w521.tier >= 20) {
          tail521 = '较GB/T 18883规定限值降低20%以上，满足标准5.2.1条第1款降低20%的要求';
        } else if (w521.tier >= 10) {
          tail521 = '较GB/T 18883规定限值降低10%以上，满足标准5.2.1条第1款降低10%的要求';
        } else {
          tail521 = '均未超过GB/T 18883规定限值，但未全部达到降低10%的要求';
        }
        return [szSentence('经室内空气质量预评估，最不利房间' + room521 + '主要空气污染物浓度为' + vs521.join('、') + '，' + tail521)];
      }
      if (bi === 3) {
        var w521b = sz521Worst();
        var pm521 = sz521PM(w521b ? w521b.room : '');
        if (!pm521 || (pm521.pm25Num == null && pm521.pm10Num == null)) return [];
        var pmParts521 = [], pmBad521 = [], has25_521 = false, has10_521 = false;
        if (pm521.pm25Num != null) {
          has25_521 = true;
          pmParts521.push('PM2.5年均浓度为' + szUnitTxt(pm521.pm25, 'μg/m³'));
          if (pm521.pm25Num > 25 + 1e-12) pmBad521.push('PM2.5');
        }
        if (pm521.pm10Num != null) {
          has10_521 = true;
          pmParts521.push('PM10年均浓度为' + szUnitTxt(pm521.pm10, 'μg/m³'));
          if (pm521.pm10Num > 50 + 1e-12) pmBad521.push('PM10');
        }
        var tail521pm;
        if (pmBad521.length) tail521pm = '其中' + pmBad521.join('、') + '超过标准限值，不满足标准5.2.1条第2款要求';
        else if (has25_521 && has10_521) tail521pm = '均满足标准5.2.1条第2款限值要求';
        else tail521pm = (has25_521 ? 'PM2.5' : 'PM10') + '满足限值要求，但' + (has25_521 ? 'PM10' : 'PM2.5') + '未填写，无法完整判断第2款';
        var room521b = pm521.room ? '（' + pm521.room + '）' : '';
        return [szSentence('经室内空气质量预评估，最不利房间' + room521b + pmParts521.join('、') + '，' + tail521pm)];
      }
    }
    if (c.id === '5.2.7' && bi === 3) {
      var want527 = __app.btWant(), a3 = [], v527 = sz527Values(c, st);
      if (want527 !== 'p') {
        if (v527.wallAir) a3.push('卧室分户墙两侧房间之间的空气声隔声性能为' + szUnitTxt(v527.wallAir, 'dB'));
        if (v527.slabAir) a3.push('卧室分户楼板两侧房间之间的空气声隔声性能为' + szUnitTxt(v527.slabAir, 'dB'));
        if (v527.slabImpact) a3.push('卧室分户楼板的撞击声隔声性能为' + szUnitTxt(v527.slabImpact, 'dB'));
      }
      if (want527 === 'p' || want527 === '') {
        var pub527 = [
          ['pubOuter', '外围护结构空气声隔声性能为'],
          ['pubWallAir', '隔墙两侧房间之间空气声隔声性能为'],
          ['pubSlabAir', '楼板上下房间之间空气声隔声性能为'],
          ['pubImpact', '楼板撞击声隔声性能为']
        ];
        pub527.forEach(function (it) {
          if (v527[it[0]]) a3.push(it[1] + szUnitTxt(v527[it[0]], 'dB'));
        });
      }
      return a3.length ? [szSentence(a3.join('；'))] : [];
    }
    if (c.id === '7.2.4' && bi === 1) {
      var A724e = szAutoBasic();
      return A724e.envelopeImprove ? [szSentence('围护结构热工性能提高比例为' + A724e.envelopeImprove + '%')] : [];
    }
    if (c.id === '7.2.4' && bi === 3) {
      var res724 = [];
      __app.t724Order(st).forEach(function (gid) {
        var r = __app.t724LoadRateOf(st, gid);
        if (r == null) return;
        var nm = szClean(ev[gid === 'main' ? 't3_H_0_1' : (__app.t724LoadPrefix(gid) + 'name')]);
        res724.push({ name: nm, rate: r });
      });
      if (!res724.length) return [];
      if (res724.length === 1 && !res724[0].name) return [szSentence('建筑供暖空调负荷降低比例为' + res724[0].rate + '%')];
      var parts724 = res724.map(function (x, i) {
        return (x.name || ('第' + (i + 1) + '栋')) + '建筑供暖空调负荷降低比例为' + x.rate + '%';
      });
      return [szSentence(parts724.join('；'))];
    }
    if (c.id === '7.2.8' && bi === 2) {
      var out728 = [];
      __app.t728Order(st).forEach(function (gid) {
        var pre = __app.t728Prefix(gid), parts = [];
        if (szClean(ev[pre + '0_3_1'])) parts.push('供暖空调系统能耗为' + szUnitTxt(ev[pre + '0_3_1'], 'kWh/(m2·a)'));
        if (szClean(ev[pre + '1_3_1'])) parts.push('照明系统能耗为' + szUnitTxt(ev[pre + '1_3_1'], 'kWh/(m2·a)'));
        if (szClean(ev[pre + '2_3_1'])) parts.push('单位面积全年总能耗为' + szUnitTxt(ev[pre + '2_3_1'], 'kWh/(m2·a)'));
        var rate728 = __app.t728RateOf(st, gid);
        if (rate728 != null) parts.push('建筑能耗降低幅度为' + szUnitTxt(String(rate728), '%'));
        if (!parts.length) return;
        var nm728 = szClean(ev[__app.t728BldKey(gid)]);
        out728.push(szSentence((nm728 || '') + parts.join('；')));
      });
      return out728;
    }
    if (c.id === '7.2.10' && bi === 10) {
      var names10 = [], groups10 = {}, gradeOrder10 = [], missingName10 = false;
      var seq10 = __app.tbSeq(b, bi, st, c.id);
      seq10.forEach(function (ent) {
        if (ent.key === 'H') return;
        var base = (ent.base != null) ? ent.base : ent.key;
        var nm = szClean(ev['t10_' + base + '_0_1']), gv = szClean(ev['t10_' + base + '_4_1']);
        var g10 = szGradeNum(gv);
        if (!g10) return;
        if (!groups10[g10]) { groups10[g10] = []; gradeOrder10.push(g10); }
        if (nm) {
          if (names10.indexOf(nm) < 0) names10.push(nm);
          if (groups10[g10].indexOf(nm) < 0) groups10[g10].push(nm);
        } else {
          missingName10 = true;
        }
      });
      if (gradeOrder10.length) {
        var gs10 = gradeOrder10.slice().sort(function (a, b) { return a - b; });
        var s10;
        if (gs10.length === 1) {
          var g10s = gs10[0];
          s10 = names10.length ? ('采用' + names10.join('、') + '节水器具，用水效率等级达到' + g10s + '级')
            : ('卫生器具用水效率等级达到' + g10s + '级');
        } else {
          var parts10 = [], allNamed10 = !missingName10;
          gs10.forEach(function (g) {
            var nms = groups10[g] || [];
            if (!nms.length) allNamed10 = false;
            else parts10.push(nms.join('、') + '采用' + g + '级');
          });
          if (allNamed10 && names10.length) s10 = '采用' + names10.join('、') + '节水器具，其中' + parts10.join('，');
          else s10 = '卫生器具用水效率等级包含' + gs10.map(function (g) { return g + '级'; }).join('、');
        }
        return [szSentence(s10)];
      }
    }
    return null;
  }
  /* 通用表格摘要：只保留行标签与关键数值，跳过标准值/限值/分值列 */
  function szTableLines(c, b, bi, st) {
    var ev = (st && st.ev) || {};
    var special = szTableSpecial(c, b, bi, st, ev);
    if (special !== null) return special;
    var headers = [], hcol = 0;
    (b.h || []).forEach(function (h) {
      var sp = (h && h.s) || 1, label = szClean(h && h.v);
      for (var k = 0; k < sp; k++) headers[hcol + k] = label;
      hcol += sp;
    });
    var ncol = __app.spanSum(b.h);
    var seq = __app.tbSeq(b, bi, st, c.id);
    var lines = [];
    for (var si = 0; si < seq.length; si++) {
      var ent = seq[si];
      if (ent.key === 'H') continue;
      var base = (ent.base != null) ? ent.base : ent.key;
      var pad = Math.max(0, ncol - __app.spanSum(ent.cells || []));
      var pos = pad, label = '', labelParts = [], pairs = [], any = false;
      var cells = ent.cells || [];
      for (var ci = 0; ci < cells.length; ci++) {
        var cell = cells[ci], sp = (cell && cell.s) || 1;
        var key = 't' + bi + '_' + base + '_' + pos + '_' + sp;
        var hd = headers[pos] || '';
        var skipCol = /标准|限值|规定|满分|分值|技术要求/.test(hd);
        var v = szReadCell(cell, key, ev);
        if (v && !skipCol) {
          any = true;
          if (!label && !pairs.length && /房间|名称|部位|类型|设备|器具|材料|区域/.test(hd)) {
            label = v;
          } else if (hd && !/项目情况|设计值|填写|数值|参数|实际|内容|数量|值/.test(hd) && hd.length <= 16) {
            pairs.push(hd.replace(/[（(].*?[）)]/g, '') + '：' + v);
          } else {
            pairs.push(v);
          }
        } else if (cell && cell.v && !cell.hid && !any && !skipCol) {
          var lv = szClean(cell.v);
          if (lv && lv.length <= 26 && !/^[≤≥<>＜＞]/.test(lv) && !/^\d+(\.\d+)?\s*$/.test(lv)) labelParts.push(lv);
        }
        pos += sp;
      }
      if (any) {
        if (!label && labelParts.length) label = labelParts.join(' ');
        var line = (label ? label + '：' : '') + pairs.join('，');
        if (line) { var sn = szSentence(line); if (lines.indexOf(sn) < 0) lines.push(sn); }
      }
    }
    return lines;
  }
  /* 按已填写的评价要点汇总「技术措施说明」草稿（特殊表格条文的旧版精细句式） */
  function szClauseNarrativeLegacy(c, st) {
    if (!c || !c.ev) return '';
    var ev = (st && st.ev) || {};
    var out = [], pending = '';
    function push(s) {
      var v = szSentence(s);
      if (v && out.indexOf(v) < 0) out.push(v);
    }
    c.ev.forEach(function (b, bi) {
      if (!b || !b.t) return;
      if (b.bt && !__app.btOK({ bt: b.bt }, c.id)) return;
      if (b.t === 'p') {
        var t = szClean(b.v);
        if (!t) return;
        t = t.replace(/[（(]\s*\d+\s*字以内\s*[）)]/g, '').trim();
        if (!t) return;
        if (/^(注|以下|其中|请填写)/.test(t)) { pending = ''; return; }
        pending = t.length <= 30 ? t.replace(/[：:]$/, '') : '';
        return;
      }
      if (b.t === 'opts') {
        var sel = [];
        (b.items || []).forEach(function (it, ii) {
          var k = 'o' + bi + '_' + ii;
          var v = ev[k];
          if (v && v !== '0' && v !== 'false') {
            var lab = szClean(it);
            var other = szClean(ev[k + '_t']);
            if (lab && other) lab += '（' + other + '）';
            else if (!lab && other) lab = other;
            if (lab) sel.push(lab);
          }
        });
        if (sel.length) {
          var shortSel = sel.every(function (x) { return x.length <= 4; });
          push(shortSel && pending ? pending + '：' + sel.join('、') : sel.join('；'));
        }
        return;
      }
      if (b.t === 'in') {
        var v = String(ev['n' + bi] || '').trim();
        if (v) v.split(/\n+/).forEach(function (sg) { if (szClean(sg)) push(sg); });
        return;
      }
      if (b.t === 'mix') {
        if (c.id === '7.2.8' && bi === 1) return; /* 降低幅度已由第 2 个表的 7.2.8 句式统一生成，避免重复 */
        var s = szMixText(b, bi, ev);
        if (s) push(s);
        return;
      }
      if (b.t === 'tb') {
        var lines = szTableLines(c, b, bi, st);
        lines.forEach(push);
        return;
      }
    });
    return out.join('');
  }
  /* 深圳专篇技术措施说明：常用条文按项目数据生成工程化措辞（见 sz-measures.js）；
     5.2.1、5.2.7、7.2.4、7.2.8 继续沿用带专项计算的旧版精细句式。 */
  function szClauseNarrative(c, st) {
    if (!c || !c.ev) return '';
    if (c.id === '5.2.1' || c.id === '5.2.7' || c.id === '7.2.4' || c.id === '7.2.8') {
      return szClauseNarrativeLegacy(c, st);
    }
    if (window.GB_SZ_MEASURES && window.GB_SZ_MEASURES.build) {
      var built = null;
      try {
        built = window.GB_SZ_MEASURES.build(c, st || {}, {
          clean: szClean, sent: szSentence, mixText: szMixText, tableLines: szTableLines,
          tableSpecial: szTableSpecial, tbSeq: __app.tbSeq, readCell: szReadCell,
          btWant: __app.btWant, btOK: __app.btOK
        });
      } catch (e) { built = null; }
      if (built != null) {
        var one = [], seen = {};
        (Array.isArray(built) ? built : [built]).forEach(function (s) {
          var v = szSentence(s);
          if (v && !seen[v]) { seen[v] = 1; one.push(v); }
        });
        return one.join('');
      }
    }
    return szClauseNarrativeLegacy(c, st);
  }
  function szClauseMaterials(c, st) {
    var out = [], seen = {}, attDraw = [];
    function add(v) {
      var s = szClean(v);
      if (!s) return;
      var k = s.replace(/\s+/g, '');
      if (seen[k]) return;
      seen[k] = 1; out.push(s);
    }
    if (c && c.mt && st && st.mt) {
      c.mt.forEach(function (m, i) {
        if (st.mt[i]) add(typeof m === 'string' ? m : (m && (m.n || m.name)));
      });
    }
    if (st && Array.isArray(st.att)) {
      st.att.forEach(function (row) {
        if (!Array.isArray(row)) return;
        var path = szClean(row[0]), file = szClean(row[1]), dwg = szClean(row[2]);
        var base = [file, dwg].filter(Boolean).join(' ') || path;
        if (!base) return;
        /* 归类要连路径一起看：很多附件文件名是 1.pdf，只有所在文件夹写了设计说明/平面图/详图 */
        var hay = [path, file, dwg].filter(Boolean).join(' ');
        if (/图纸|设计说明|设计总说明|总说明|大样|平面图|立面图|剖面图|门窗表|详图|总平面|设计图/.test(hay)) {
          if (attDraw.indexOf(base) < 0) attDraw.push(base);
        } else add(base);
      });
    }
    if (attDraw.length) add('设计图纸（' + attDraw.join('；') + '）');
    return out;
  }
  /* 5.2.1 污染物浓度：按 GB/T 18883-2022 限值判断超标与降低 10%/20% 档位 */
  function sz521Num(v) {
    var s = szClean(v);
    if (!s || /^(\/|—|-|－|无|未检测|未提供)$/.test(s)) return null;
    if (/^(未检出|未测出|ND|nd|<检出限)$/.test(s)) return 0;
    var m = /(\d+(?:\.\d+)?)/.exec(s);
    return m ? parseFloat(m[1]) : null;
  }
  function sz521Worst() {
    try {
      var st = __app.cs('5.2.1'), ev = st.ev || {};
      var cols = [1, 3, 5, 7, 9], limits = [0.20, 0.08, 0.03, 0.60, 300];
      var names = ['氨', '甲醛', '苯', 'TVOC', '氡'];
      var seen = {};
      Object.keys(ev).forEach(function (k) {
        var m = /^t2_([^_]+)_(\d+)_1$/.exec(k);
        if (m && cols.indexOf(+m[2]) >= 0) seen[m[1]] = 1;
      });
      var rids = Object.keys(seen).sort(function (a, b) { return (parseFloat(a) || a) - (parseFloat(b) || b); });
      var best = null, bestScore = -1;
      rids.forEach(function (rid) {
        var room = szClean(ev['t2_' + rid + '_0_1']);
        var vals = cols.map(function (col) { return szClean(ev['t2_' + rid + '_' + col + '_1']); });
        var nums = vals.map(sz521Num);
        if (!nums.some(function (n) { return n != null; })) return;
        var sc = 0;
        nums.forEach(function (v, i) {
          if (v != null) sc = Math.max(sc, v / limits[i]);
        });
        if (sc > bestScore) {
          bestScore = sc;
          best = { rid: rid, room: room, vals: vals, nums: nums, limits: limits, names: names, cols: cols };
        }
      });
      if (!best) return null;
      var tiers = [], exceed = [];
      best.nums.forEach(function (v, i) {
        if (v == null) return;
        if (v > limits[i] + 1e-12) exceed.push(names[i]);
        var cut = (limits[i] - v) / limits[i];
        tiers.push(cut >= 0.2 - 1e-9 ? 20 : (cut >= 0.1 - 1e-9 ? 10 : 0));
      });
      best.exceed = exceed;
      best.tier = tiers.length ? Math.min.apply(null, tiers) : 0;
      return best;
    } catch (e) { return null; }
  }
  function sz521PM(roomName) {
    try {
      var st = __app.cs('5.2.1'), ev = st.ev || {};
      var seen = {};
      Object.keys(ev).forEach(function (k) {
        var m = /^t3_([^_]+)_([012])_1$/.exec(k);
        if (m) seen[m[1]] = 1;
      });
      var rids = Object.keys(seen).sort(function (a, b) { return (parseFloat(a) || a) - (parseFloat(b) || b); });
      var worst = null, worstScore = -1, match = null;
      rids.forEach(function (rid) {
        var rm = szClean(ev['t3_' + rid + '_0_1']);
        var r25 = szClean(ev['t3_' + rid + '_1_1']), r10 = szClean(ev['t3_' + rid + '_2_1']);
        var v25 = sz521Num(r25), v10 = sz521Num(r10);
        if (v25 == null && v10 == null) return;
        var obj = { room: rm, pm25: r25, pm25Num: v25, pm10: r10, pm10Num: v10 };
        var sc25 = v25 != null ? v25 / 25 : 0, sc10 = v10 != null ? v10 / 50 : 0;
        var sc = Math.max(sc25, sc10);
        if (sc > worstScore) { worstScore = sc; worst = obj; }
        if (roomName && rm === roomName && !match) match = obj;
      });
      return match || worst || { room: '', pm25: '', pm25Num: null, pm10: '', pm10Num: null };
    } catch (e) { return null; }
  }
  /* 深圳专篇污染物表 PM2.5 模板单位是 mg/m³，软件内 5.2.1 录入单位是 μg/m³，导出前换算 */
  function szPm25Mg(v) {
    if (v == null || !isFinite(v)) return '';
    return String(Math.round((Number(v) / 1000) * 1e9) / 1e9);
  }
  function sz521Row() {
    var w = sz521Worst();
    if (!w) return [];
    var pm = sz521PM(w.room) || {};
    return [w.room || ''].concat(w.vals, [szPm25Mg(pm.pm25Num)]);
  }
  function szAutoBasic() {
    var out = {};
    try {
      var st724 = __app.cs('7.2.4'), ev724 = st724.ev || {};
      var rates = __app.t724AllLoadRates(st724);
      if (rates && rates.length) out.loadReduce = szRound1(Math.min.apply(null, rates));
      var envs = [];
      for (var ri = 1; ri <= 21; ri++) {
        var rv = ev724['t1_' + ri + '_9_1'];
        if (rv != null && String(rv).trim() !== '' && String(rv).trim() !== '/') {
          var rn = __app.t726Num(rv);
          if (rn != null) envs.push(rn);
        }
      }
      if (envs.length) out.envelopeImprove = szRound1(Math.min.apply(null, envs));
    } catch (e) { }
    try {
      var st527 = __app.cs('5.2.7'), c527 = __app.BY['5.2.7'];
      var v527 = sz527Values(c527, st527);
      if (v527.wallAir) out.wallAir = v527.wallAir;
      if (v527.slabAir) out.slabAir = v527.slabAir;
      if (v527.slabImpact) out.slabImpact = v527.slabImpact;
    } catch (e) { }
    var v927 = szClean((__app.cs('9.2.7').ev || {})['m4_0']);
    if (v927) out.carbon = v927;
    var v718 = szClean((__app.cs('7.2.18').ev || {})['m5_0']);
    if (v718) out.greenMat = v718;
    var v728 = szClean((__app.cs('7.2.8').ev || {})['t2_2_3_1']);
    if (v728) out.energyIdx = v728;
    try {
      var st7210 = __app.cs('7.2.10'), ev7210 = st7210.ev || {}, c7210 = __app.BY['7.2.10'];
      var grades = [];
      __app.tbSeq(c7210.ev[10], 10, st7210, '7.2.10').forEach(function (ent) {
        if (ent.key === 'H') return;
        var base = (ent.base != null) ? ent.base : ent.key;
        var txt = szClean(ev7210['t10_' + base + '_4_1']);
        if (!txt) return;
        var g = szGradeNum(txt);
        if (g) grades.push(g);
      });
      if (grades.length) out.waterGrade = String(Math.max.apply(null, grades));
    } catch (e) { }
    /* 表 2（3.2.8 技术要求）自评情况填写的文字：全装修、污染物降低比例、外窗气密等级 */
    var techAllDeco = '';
    try {
      var t0 = szClean((__app.S.tech && __app.S.tech[0] && __app.S.tech[0].a) || '');
      if (/全部|全装修/.test(t0)) techAllDeco = '全部装修';
      var t4 = szClean((__app.S.tech && __app.S.tech[4] && __app.S.tech[4].a) || '');
      var pm = /(\d+(?:\.\d+)?)\s*%/.exec(t4);
      if (pm) out.pollutantReduce = pm[1];
      var t7 = szClean((__app.S.tech && __app.S.tech[7] && __app.S.tech[7].a) || '');
      var gm = /([0-9]+)\s*级/.exec(t7) || /^([0-9]+)$/.exec(t7);
      if (gm) out.airTight = gm[1];
    } catch (e) { }
    /* 5.2.1 污染物实测/设计值能算档位时，以 5.2.1 为准（比表 2 手填文字更可靠） */
    try {
      var w521 = sz521Worst();
      if (w521) out.pollutantReduce = w521.tier ? String(w521.tier) : '';
    } catch (e) { }
    /* 7.2.14 装修区域：住宅看装修比例，公共建筑看部位勾选，表 2「全部装修」兜底 */
    try {
      var want714 = __app.btWant();
      var ev714 = (__app.cs('7.2.14') && __app.cs('7.2.14').ev) || {};
      function pct714(pctKey, totKey, doneKey) {
        var s = String(ev714[pctKey] == null ? '' : ev714[pctKey]).replace(/[^\d.\-]/g, '');
        if (s !== '' && isFinite(parseFloat(s))) return parseFloat(s);
        var tot = parseFloat(ev714[totKey]), done = parseFloat(ev714[doneKey]);
        if (tot > 0 && isFinite(done)) return done / tot * 100;
        return NaN;
      }
      if (want714 !== 'p') {
        var rPct = pct714('m1_2', 'm1_0', 'm1_1');
        var rOn = !!ev714.mc0_0 || (isFinite(rPct) && rPct > 0) || szClean(ev714.m1_1) !== '';
        if (rOn) {
          if (isFinite(rPct) && rPct > 0 && rPct < 99.5) out.decoRes = '装修比例' + szNumStr(rPct) + '%';
          else if (techAllDeco) out.decoRes = techAllDeco;
          else if (isFinite(rPct) && rPct >= 99.5) out.decoRes = '全部装修';
        } else if (techAllDeco) out.decoRes = techAllDeco;
      }
      if (want714 !== 'r') {
        var pubPart = ev714.mc3_0 ? '所有部位' : (ev714.mc3_1 ? '公共部位' : (ev714.mc3_2 ? '其他部位' : ''));
        if (pubPart) out.decoPub = pubPart;
        else {
          var pPct = pct714('m4_2', 'm4_0', 'm4_1');
          if (isFinite(pPct) && pPct > 0 && pPct < 99.5) out.decoPub = '装修比例' + szNumStr(pPct) + '%';
          else if (techAllDeco) out.decoPub = techAllDeco;
          else if (isFinite(pPct) && pPct >= 99.5) out.decoPub = '全部装修';
        }
      }
    } catch (e) { }
    return out;
  }
  /* 专篇只填五（一）～（三）绿色建筑设计部分；首页项目概况 1～9 保持模板空白，不再自动填写 */
  function szBuildShenzhenData() {
    var Z = __app.szZ(), T = exTotals(), A = szAutoBasic();
    function pick(k, auto) {
      /* 报告共用口径：能自动取到条文/表 2 的值时以自动值为准，旧手填值仅作兜底；
         避免专篇旧手填字段与自评估/审查报告条文值不一致 */
      var a = szClean(auto);
      return a !== '' ? a : szClean(Z[k]);
    }
    var project = {};
    var basic = {
      decoPub: pick('decoPub', A.decoPub), decoRes: pick('decoRes', A.decoRes),
      envelopeImprove: pick('envelopeImprove', A.envelopeImprove),
      loadReduce: pick('loadReduce', A.loadReduce),
      wallAir: pick('wallAir', A.wallAir), slabAir: pick('slabAir', A.slabAir), slabImpact: pick('slabImpact', A.slabImpact),
      pollutantReduce: pick('pollutantReduce', A.pollutantReduce), airTight: pick('airTight', A.airTight),
      carbon: pick('carbon', A.carbon), greenMat: pick('greenMat', A.greenMat),
      energyIdx: pick('energyIdx', A.energyIdx), waterGrade: pick('waterGrade', A.waterGrade),
      dailyWater: szClean(Z.dailyWater)
    };
    var chapters = {};
    __app.CH.forEach(function (ch) {
      var s = exChapter(ch.code);
      chapters[ch.code] = {
        earned: s.earned, filled: s.filled,
        ctlStatus: s.ctlN > 0 ? '不满足' : (s.ctlPending > 0 ? '待确认' : '满足')
      };
    });
    var scores = {};
    __app.CS.forEach(function (c) {
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var st = __app.cs(c.id), sc = exScore(c.id), rawSc = __app.clauseRaw(c.id);
      var has = sc > 0 || rawSc > 0 || szClean(st.q) !== '' ||
        (Array.isArray(st.s) && st.s.some(function (x) { return String(x == null ? '' : x).trim() !== ''; }));
      if (has) scores[c.id] = __app.r1(sc);
    });
    var clauses = {};
    __app.CS.forEach(function (c) {
      if (c.type === 'note' || c.preNo) return;
      var st = __app.cs(c.id);
      var measure = szClauseNarrative(c, st);
      var mats = szClauseMaterials(c, st);
      if (measure || mats.length) clauses[c.id] = { measure: measure, materials: mats };
    });
    var basicClauseMap = { '1': '7.2.14', '2': '7.2.4', '3': '5.2.7', '4': '5.2.1', '6': '9.2.7', '7': '7.2.18', '8': '7.2.8', '9': '7.2.10' };
    var basicOwn = {};
    if (basic.decoPub || basic.decoRes) {
      var p1 = [];
      if (basic.decoPub) p1.push('公共建筑装修区域为' + basic.decoPub);
      if (basic.decoRes) p1.push('居住建筑装修区域为' + basic.decoRes);
      basicOwn['1'] = p1.join('；') + '。';
    }
    if (basic.envelopeImprove || basic.loadReduce) {
      var p2 = [];
      if (basic.envelopeImprove) p2.push('围护结构热工性能提高比例为' + szUnitTxt(basic.envelopeImprove, '%'));
      if (basic.loadReduce) p2.push('建筑供暖空调负荷降低比例为' + szUnitTxt(basic.loadReduce, '%'));
      basicOwn['2'] = p2.join('；') + '。';
    }
    if (basic.wallAir || basic.slabAir || basic.slabImpact) {
      var p3 = [];
      if (basic.wallAir) p3.push('住宅建筑卧室分户墙两侧房间之间的空气声隔声性能为' + szUnitTxt(basic.wallAir, 'dB'));
      if (basic.slabAir) p3.push('卧室分户楼板两侧房间之间的空气声隔声性能为' + szUnitTxt(basic.slabAir, 'dB'));
      if (basic.slabImpact) p3.push('卧室分户楼板的撞击声隔声性能为' + szUnitTxt(basic.slabImpact, 'dB'));
      basicOwn['3'] = p3.join('；') + '。';
    }
    if (basic.pollutantReduce) basicOwn['4'] = '最不利房间室内主要空气污染物（氨、总挥发性有机物）浓度降低比例为' + szUnitTxt(basic.pollutantReduce, '%') + '。';
    if (basic.airTight) basicOwn['5'] = '外窗气密性能为' + basic.airTight.replace(/\s*级$/, '') + '级。';
    if (basic.carbon) basicOwn['6'] = '建筑全寿命期碳排放强度为' + szUnitTxt(basic.carbon, ' kgCO₂/(m²·a)') + '。';
    if (basic.greenMat) basicOwn['7'] = '绿色建材应用比例为' + szUnitTxt(basic.greenMat, '%') + '。';
    if (basic.energyIdx) basicOwn['8'] = '公共建筑能耗指标为' + szUnitTxt(basic.energyIdx, ' kWh/(m²·a)') + '。';
    if (basic.waterGrade) basicOwn['9'] = '节水器具用水效率等级为' + basic.waterGrade.replace(/\s*级$/, '') + '级。';
    if (basic.dailyWater) basicOwn['11'] = '宿舍和公共建筑的平均日生活用水量为' + szUnitTxt(basic.dailyWater, ' m³/(m²·a)') + '。';
    var basicMeasures = {};
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '11'].forEach(function (it) {
      var refId = basicClauseMap[it], ref = refId ? clauses[refId] : null;
      var own = basicOwn[it] || '', rm = (ref && ref.measure) || '', measure = '';
      if (own && rm) {
        var nums = own.match(/\d+(?:\.\d+)?/g) || [];
        var allIn = nums.length && nums.every(function (n) { return rm.indexOf(n) >= 0; });
        measure = allIn ? rm : (own + rm);
      } else measure = own || rm;
      /* 基本规定第 3 条是住宅建筑卧室隔声，公建项目不能把公共建筑 5.2.7 的文字填进去 */
      if (it === '3' && __app.btWant() === 'p') measure = '';
      if (measure && !/[。！？]$/.test(measure)) measure += '。';
      var mats = (ref && ref.materials) ? ref.materials : [];
      if (measure || mats.length) basicMeasures[it] = { measure: measure, materials: mats };
    });
    return {
      project: project, basic: basic,
      summary: { q: T.q, finalStar: T.finalStar, allCtl: T.allCtl, ctlN: T.ctlN, ctlPending: T.ctlPending },
      hasData: __app.filledCount() > 0,
      chapters: chapters, scores: scores, clauses: clauses,
      basicMeasures: basicMeasures, pollutantRow: sz521Row()
    };
  }

  function rvOneLine(s) { return szClean(String(s == null ? '' : s).replace(/\s*\n+\s*/g, ' ')); }
  function rvUnits(s) {
    return String(s == null ? '' : s).split(/\r?\n/).map(function (x) { return szClean(x); }).filter(Boolean).join('、');
  }
  function rvUnitLines(s) {
    return String(s == null ? '' : s).split(/\r?\n/).map(rvOneLine).filter(Boolean).join('\n');
  }
  /* 建筑面积归一化：手填字段优先于项目说明提取；手填总面积时不再用旧说明分项/总面积覆盖；
     空字符串表示未填写，不按 0 输出；明确填写的 0 仍保留为 0。 */
  function szAreaText(a, b, t) {
    var above = szClean(a), below = szClean(b), total = szClean(t);
    if (above !== '' && below !== '') return '地上' + above + 'm2，地下' + below + 'm2';
    var parts = [];
    if (total !== '') parts.push('总建筑面积' + total + 'm2');
    if (above !== '') parts.push('地上' + above + 'm2');
    if (below !== '') parts.push('地下' + below + 'm2');
    return parts.join('，');
  }
  function szAreaInfo(P, Z) {
    P = P || __app.S.project || {};
    Z = Z || __app.szZ() || {};
    var mA = szClean(Z.areaAbove), mB = szClean(Z.areaBelow), mT = szClean(Z.areaTotal);
    var ext = mT !== '' ? {} : (szExtractDescLocal(String(P.brief || '')) || {});
    var eA = szClean(ext.areaAbove), eB = szClean(ext.areaBelow), eT = szClean(ext.areaTotal);
    var above = mA !== '' ? mA : eA;
    var below = mB !== '' ? mB : eB;
    var total = mT !== '' ? mT : eT;
    return {
      above: above, below: below, total: total, text: szAreaText(above, below, total),
      manual: { above: mA, below: mB, total: mT },
      extracted: { above: eA, below: eB, total: eT }
    };
  }
  function rvBuildReviewData() {
    var P = __app.S.project || {}, Z = __app.szZ(), R = __app.rvZ(), T = exTotals(), gi = __app.calcGradeInfo(T);
    var starLabel = tplCalcLevelLabel(T, P.level);
    var star = /三星/.test(starLabel) ? 3 : (/二星/.test(starLabel) ? 2 : (/一星/.test(starLabel) ? 1 : 0));
    var ptype = String(P.type || '').trim();
    /* 只有明确选中的建筑类型才映射到封面勾选；空值或未识别值保持为空，由导出前检查提醒选择 */
    var typeKey = /混合/.test(ptype) ? 'mix' : (/公共|公建/.test(ptype) ? 'p' : (/住宅|居住|居建/.test(ptype) ? 'r' : ''));
    var areaText = szAreaInfo(P, Z).text;
    var chapters = {};
    [4, 5, 6, 7, 8, 9].forEach(function (code) { chapters[String(code)] = exChapter(String(code)).earned; });
    var clauses = {};
    __app.CS.forEach(function (c) {
      if (c.type === 'note') return;
      if (c.type === 'control') clauses[c.id] = { kind: 'control', status: __app.ctlVal(c.id) };
      else if (c.preNo) clauses[c.id] = { kind: 'preNo' };
      else clauses[c.id] = { kind: c.type === 'bonus' ? 'bonus' : 'score', score: exScore(c.id) };
    });
    var d = new Date();
    var sc = __app.S.scene || {};
    var effectImg = (sc.img1 && typeof sc.img1.data === 'string' && /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,/i.test(sc.img1.data))
      ? sc.img1.data : '';
    return {
      dateLabel: d.getFullYear() + '年' + String(d.getMonth() + 1).padStart(2, '0') + '月',
      effectImage: effectImg,
      cover: {
        name: rvOneLine(P.name), builder: rvUnits(P.builder),
        partners: rvUnitLines(P.partners),
        reviewUnit: szClean(P.reviewUnit) || szClean(R.reviewUnit),
        star: star
      },
      project: {
        name: rvOneLine(P.name), builder: rvUnits(P.builder),
        typeKey: typeKey, areaText: areaText
      },
      summary: { q: T.q, base: T.allCtl ? 400 : 0, bonus: T.t[9] },
      chapters: chapters,
      clauses: clauses
    };
  }

  /* ---- 自定义模板通用填充用的语义数据（与内置模板单元格位置无关） ---- */
  /* 自定义模板的“等级/星级”统一口径：控制项齐全时以核算结果为准，未达星级写“基本级”；
     只有当前数据暂不能评定时才回退到手填申报等级，避免同一份报告混用两套等级。 */
  function tplCalcLevelLabel(T, manual) {
    var gi = null;
    try { gi = __app.calcGradeInfo(T); } catch (e) { gi = null; }
    if (gi && gi.valid && gi.label) return szClean(gi.label);
    return szClean(manual) || tplStarLabel(T && T.finalStar);
  }
  function tplProjectInfo(levelOverride) {
    var P = __app.S.project || {}, Z = __app.szZ(), area = szAreaInfo(P, Z);
    function lines(v) {
      return String(v == null ? '' : v).split(/\r?\n/).map(szClean).filter(Boolean).join('\n');
    }
    return {
      name: szClean(P.name), builder: lines(P.builder), partners: lines(P.partners),
      reviewUnit: szClean(P.reviewUnit), type: szClean(P.type),
      level: levelOverride != null ? szClean(levelOverride) : szClean(P.level),
      addr: szClean(Z.addr), brief: szClean(P.brief),
      areaTotal: area.total, areaAbove: area.above, areaBelow: area.below,
      landArea: szClean(Z.landArea), greenTarget: szClean(Z.greenTarget), height: szClean(Z.height),
      floorsAbove: szClean(Z.floorsAbove), floorsBelow: szClean(Z.floorsBelow),
      invest: szClean(Z.invest), status: szClean(Z.status)
    };
  }
  function tplSemanticClauses() {
    var out = {};
    __app.CS.forEach(function (c) {
      if (c.type === 'note') return;
      var st = __app.cs(c.id);
      var row = { id: c.id, title: szClean(c.title), chapter: String(c.ch == null ? '' : c.ch) };
      if (c.type === 'control') {
        row.kind = 'control'; row.type = 'control'; row.status = __app.ctlVal(c.id); row.score = '';
      } else if (c.preNo) {
        row.kind = 'preNo'; row.type = 'score'; row.preNo = true; row.status = ''; row.score = '';
      } else {
        row.kind = c.type === 'bonus' ? 'bonus' : 'score'; row.type = c.type;
        row.status = ''; row.score = __app.r1(exScore(c.id));
      }
      try { row.measure = szClauseNarrative(c, st) || ''; } catch (e) { row.measure = ''; }
      try { row.materials = szClauseMaterials(c, st) || []; } catch (e) { row.materials = []; }
      out[c.id] = row;
    });
    return out;
  }
  function tplStarLabel(finalStar) {
    return ({ 1: '一星级', 2: '二星级', 3: '三星级' })[+finalStar] || '';
  }
  function selfSemanticData() {
    var T = exTotals(), P = __app.S.project || {};
    var chapters = {};
    __app.CH.forEach(function (ch) { chapters[ch.code] = exChapter(ch.code).earned; });
    var starLabel = tplCalcLevelLabel(T, P.level);
    return {
      project: tplProjectInfo(starLabel),
      summary: { q: T.q, starLabel: starLabel, finalStar: T.finalStar, stage: '预评价' },
      chapters: chapters,
      clauses: tplSemanticClauses()
    };
  }
  function szSemanticData(base) {
    var d = base || szBuildShenzhenData(), P = __app.S.project || {}, T = exTotals();
    var chapters = {};
    Object.keys(d.chapters || {}).forEach(function (k) {
      var ch = d.chapters[k] || {};
      chapters[k] = ch.earned != null ? ch.earned : 0;
    });
    var starLabel = tplCalcLevelLabel(T, P.level) || tplStarLabel((d.summary || {}).finalStar);
    return {
      project: tplProjectInfo(starLabel),
      summary: { q: (d.summary || {}).q, starLabel: starLabel, finalStar: (d.summary || {}).finalStar, stage: '设计阶段' },
      chapters: chapters,
      clauses: tplSemanticClauses()
    };
  }
  function rvSemanticData(base) {
    var d = base || rvBuildReviewData(), P = __app.S.project || {}, T = exTotals();
    var chapters = {};
    Object.keys(d.chapters || {}).forEach(function (k) { chapters[k] = d.chapters[k]; });
    var starLabel = tplCalcLevelLabel(T, P.level) || tplStarLabel((d.cover || {}).star);
    return {
      project: tplProjectInfo(starLabel),
      summary: { q: (d.summary || {}).q, starLabel: starLabel, finalStar: T.finalStar, stage: '施工图审查' },
      chapters: chapters,
      clauses: tplSemanticClauses()
    };
  }

  /* ---- 上传建筑说明识别项目概况 ---- */
  function szAreaNum(v) {
    var m = /(\d+(?:\.\d+)?)\s*(万)?/.exec(String(v == null ? '' : v).replace(/[，,]/g, ''));
    if (!m) return '';
    var n = parseFloat(m[1]);
    if (m[2]) n *= 10000;
    return szNumStr(n);
  }
  function szNormDescField(k, v) {
    var s = szClean(v);
    if (s === '') return '';
    if (k === 'status') {
      if (/改建/.test(s)) return '改建建筑';
      if (/扩建/.test(s)) return '扩建建筑';
      if (/新建/.test(s)) return '新建建筑';
      return '';
    }
    if (k === 'invest') {
      if (/政府投资/.test(s)) return '政府投资';
      if (/国有资金/.test(s)) return '国有资金投资';
      if (/社会|其他/.test(s)) return '其他社会投资';
      return '';
    }
    if (k === 'type') {
      if ((/住宅|居住/.test(s)) && (/公共|公建/.test(s))) return '居住建筑+公共建筑';
      if (/住宅|居住/.test(s)) return '居住建筑';
      if (/公共|公建|办公|商业|学校|医院|厂房/.test(s)) return '公共建筑';
      return '';
    }
    if (k === 'greenTarget') {
      if (/三星/.test(s)) return '三星级';
      if (/二星/.test(s)) return '二星级';
      if (/一星/.test(s)) return '一星级';
      return '';
    }
    if (['landArea', 'areaTotal', 'areaAbove', 'areaBelow'].indexOf(k) >= 0) return szAreaNum(s);
    if (k === 'floorsAbove' || k === 'floorsBelow') {
      var fm = /(\d+)/.exec(s); return fm ? fm[1] : '';
    }
    if (k === 'height' || k === 'depth') {
      var hm = /(\d+(?:\.\d+)?)/.exec(s); return hm ? hm[1] : '';
    }
    if (k === 'airTight') {
      var am = /(\d+)/.exec(s); return am ? am[1] : s.replace(/\s*级$/, '');
    }
    if (k === 'waterGrade') return s.replace(/\s*级$/, '');
    if (s.length > 200) s = s.slice(0, 200);
    return s;
  }
  function szExtractDescLocal(text) {
    var src = String(text || '').replace(/\r/g, '').replace(/[ \t\u00A0\u3000]+/g, ' ');
    var o = {};
    function cap(re, key, fn) {
      var m = re.exec(src);
      if (!m) return;
      var v = fn ? fn(m[1]) : szClean(m[1]);
      if (v) o[key] = v;
    }
    cap(/(?:项目名称|工程名称)[：:\s]*([^\n，。；]{2,60})/, 'name');
    cap(/(?:项目地址|建设地址|建设地点|工程地点|项目位置)[：:\s]*([^\n。；]{2,90})/, 'addr');
    var stM = /(?:建设现状|建设性质|项目性质)[^。\n]{0,16}(新建建筑|改建建筑|扩建建筑|新建|改建|扩建)/.exec(src) ||
      /(新建建筑|改建建筑|扩建建筑|改建|扩建|新建)/.exec(src);
    if (stM) o.status = stM[1];
    var ivM = /(?:投资类型|投资性质|资金来源)[^。\n]{0,24}(政府投资|国有资金投资|其他社会投资|社会投资)/.exec(src);
    if (ivM) o.invest = ivM[1];
    if ((/住宅|居住/.test(src)) && /(公共建筑|公建)/.test(src)) o.type = '居住建筑+公共建筑';
    else if (/住宅建筑|居住建筑|住宅项目|住宅楼/.test(src)) o.type = '居住建筑';
    else if (/公共建筑|公建|办公楼|商业综合体|学校|医院|厂房/.test(src)) o.type = '公共建筑';
    var gtM = /(?:绿色建筑(?:建设)?目标|绿色建筑(?:星级|等级)|绿建(?:目标|等级))[^。\n]{0,16}(一星级|二星级|三星级|一星|二星|三星)/.exec(src);
    if (gtM) o.greenTarget = gtM[1];
    var areaNumRe = function (prefix) {
      return new RegExp('(?:' + prefix + ')[^0-9\\n]{0,10}([0-9][0-9，,.]*\\s*万?\\s*(?:㎡|m2|m²|平方米|平米)?)', 'g');
    };
    var capArea = function (prefix, key, rejectIdx) {
      var re = areaNumRe(prefix), m;
      while ((m = re.exec(src))) {
        if (rejectIdx && rejectIdx(m.index)) { re.lastIndex = m.index + 1; continue; }
        var v = szAreaNum(m[1]);
        if (v) { o[key] = v; return; }
      }
    };
    /* 先识别地上/地下分项，再找独立的总量；总量关键词前若带“地上 / 地下 / 其中”
       只是分项的子串，不能拿来填 areaTotal（例如“地上总建筑面积：15000㎡”） */
    var isSubAreaPrefix = function (idx) {
      var before = src.slice(Math.max(0, idx - 10), idx).replace(/[\s，,。；;、：:（）()【】\[\]]+$/g, '');
      return /(?:地上|地下|其中)(?:建筑|部分)?$/.test(before);
    };
    capArea('地上总建筑面积|地上建筑面积|其中地上', 'areaAbove');
    capArea('地下总建筑面积|地下建筑面积|其中地下', 'areaBelow');
    capArea('总建筑面积|项目建筑面积|建筑总面积|总建筑规模', 'areaTotal', isSubAreaPrefix);
    capArea('项目用地面积|总用地面积|规划用地面积|用地面积', 'landArea');
    cap(/(?:地上(?:建筑)?层数|地上)[^0-9\n]{0,4}(\d+)\s*层/, 'floorsAbove');
    cap(/(?:地下(?:建筑)?层数|地下)[^0-9\n]{0,4}(\d+)\s*层/, 'floorsBelow');
    cap(/(?:建筑高度|建筑最高高度|高度)[^0-9\n]{0,4}(\d+(?:\.\d+)?)\s*(?:m|米)/, 'height');
    cap(/(?:地下深度|基础埋深|埋深|深度)[^0-9\n]{0,4}(\d+(?:\.\d+)?)\s*(?:m|米)/, 'depth');
    cap(/(?:外窗气密(?:性能)?(?:等级)?|气密性(?:等级)?)[^0-9\n]{0,6}(\d+)\s*级/, 'airTight');
    cap(/平均日生活用水量[^0-9\n]{0,6}(\d+(?:\.\d+)?)/, 'dailyWater');
    return o;
  }
  function szApplyDesc(obj) {
    var filled = 0;
    var P = __app.S.project, Z = __app.szZ();
    var allowName = ['name', 'type'].concat(__app.SZ_KEYS);
    allowName.forEach(function (k) {
      if (!obj || obj[k] == null) return;
      var raw = szClean(obj[k]);
      if (!raw) return;
      if (k === 'name') {
        if (!szClean(P.name)) { P.name = raw; filled++; }
        return;
      }
      if (k === 'type') {
        var tv = szNormDescField('type', raw);
        var pv = tv === '居住建筑' ? '住宅建筑'
          : tv === '居住建筑+公共建筑' ? '住宅+公建混合'
            : tv === '公共建筑' ? '公共建筑' : '';
        if (pv && P.type !== pv) { P.type = pv; filled++; }
        return;
      }
      var v = szNormDescField(k, raw);
      if (!v) return;
      if (szClean(Z[k]) === '') { Z[k] = v; filled++; }
    });
    if (filled) {
      __app.save();
      if (__app.CUR.page === 'home') {
        var sy = window.scrollY || 0;
        __app.renderHome();
        if (sy) window.scrollTo(0, sy);
      }
    }
    return filled;
  }
  function exportShenzhen() {
    if (!(window.GBApi && window.GBApi.exportShenzhen)) {
      __app.toast('导出绿色专篇需在桌面版中使用');
      return;
    }
    var chk = __app.safeExportPrecheck('shenzhen');
    if (!chk) return;
    if (chk.items.length) { __app.PRECHECK_STATE.target = 'shenzhen'; __app.showPrecheck(chk, 'export'); return; }
    doExportShenzhen();
  }
  function doExportShenzhen() {
    var built = __app.safeExportBuild('绿色专篇数据', function () {
      var data = szBuildShenzhenData();
      var nm = (__app.S.project && szClean(__app.S.project.name) ? szClean(__app.S.project.name) + '-' : '') + '绿色专篇（设计阶段）.docx';
      return { data: data, semantic: szSemanticData(data), fileName: nm };
    });
    if (!built.ok) return;
    __app.toast('正在生成绿色专篇…');
    window.GBApi.exportShenzhen(built.value).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { __app.toast('导出失败：' + ((r && r.error) || '未知错误')); return; }
      var st = r.stats || {};
      var extra = __app.tplExportNote(r);
      if (r.template && !r.template.builtin) {
        /* 自定义模板统计在 tplExportNote 里已经带上 */
      } else if (st.clausesFilled != null) {
        extra = '（已填技术措施 ' + st.clausesFilled + ' 个条文块，勾选证明材料 ' + (st.proofsTicked || 0) + ' 项）';
      }
      __app.showExportDone([{ path: r.path }], r.dir || '', { note: extra });
    }).catch(function (e) {
      __app.toast('导出失败：' + ((e && e.message) || e));
    });
  }

  function exportReview() {
    if (!(window.GBApi && window.GBApi.exportReview)) {
      __app.toast('导出审查报告需在桌面版中使用');
      return;
    }
    var chk = __app.safeExportPrecheck('review');
    if (!chk) return;
    if (chk.items.length) { __app.PRECHECK_STATE.target = 'review'; __app.showPrecheck(chk, 'export'); return; }
    doExportReview();
  }
  function doExportReview() {
    var built = __app.safeExportBuild('审查报告数据', function () {
      var data = rvBuildReviewData();
      var nm = (__app.S.project && rvOneLine(__app.S.project.name) ? rvOneLine(__app.S.project.name) + '-' : '') + '绿色建筑施工图审查报告.docx';
      return { data: data, semantic: rvSemanticData(data), fileName: nm };
    });
    if (!built.ok) return;
    __app.toast('正在生成施工图审查报告…');
    window.GBApi.exportReview(built.value).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { __app.toast('导出失败：' + ((r && r.error) || '未知错误')); return; }
      var st = r.stats || {};
      var extra = __app.tplExportNote(r);
      if (!(r.template && !r.template.builtin) && st.clauses) {
        extra = '（已填 ' + st.clauses + ' 条，其中控制项 ' + (st.controls || 0) + ' 条' + (st.effectImage ? '，已插入项目效果图' : '，未上传项目效果图、2.2 留空') + '）';
      }
      __app.showExportDone([{ path: r.path }], r.dir || '', { note: extra });
    }).catch(function (e) {
      __app.toast('导出失败：' + ((e && e.message) || e));
    });
  }

  function setExportMenu(show) {
    var m = document.getElementById('exportMenu');
    var b = document.getElementById('btnReport');
    if (!m || !b) return;
    m.hidden = !show;
    b.setAttribute('aria-expanded', show ? 'true' : 'false');
  }
  function exportAllItems() {
    var base = String((__app.S.project && __app.S.project.name) || '绿建项目').replace(/[\\/:*?"<>|]/g, '').trim() || '绿建项目';
    var szData = szBuildShenzhenData(), rvData = rvBuildReviewData();
    return [
      { kind: 'self', fileName: base + '_预评价自评估报告.docx', fills: __app.buildFills(), semantic: selfSemanticData() },
      { kind: 'shenzhen', fileName: base + '-绿色专篇（设计阶段）.docx', data: szData, semantic: szSemanticData(szData) },
      { kind: 'review', fileName: base + '-绿色建筑施工图审查报告.docx', data: rvData, semantic: rvSemanticData(rvData) }
    ];
  }
  var expPick = { items: [], dir: '', parent: '', dirs: [], docx: [], places: [], conflictMode: 'overwrite', reqSeq: 0, loading: false, busy: false };

  function expProgHideSticky() {
    if (!__app.expProgHold) return;
    __app.expProgHold = false;
    __app.clearToastTimer();
    __app.toastEl.classList.remove('show');
  }
  function expProgShowSticky(msg) {
    __app.clearToastTimer();
    __app.toastAction._expire = null;
    __app.toastEl.textContent = msg;
    __app.toastEl.classList.add('show');
    __app.expProgHold = true;
  }
  function expProgressText(p) {
    if (!p) return '';
    var pos = p.total > 1 ? ('（第 ' + p.index + '/' + p.total + ' 份' + (p.name ? '：' + p.name : '') + '）') : '';
    if (p.phase === 'toc') return (p.active ? '正在刷新目录页码…' : '正在写入文件…') + pos;
    if (p.phase === 'file') {
      return p.total > 1
        ? ('正在生成第 ' + p.index + '/' + p.total + ' 份报告' + (p.name ? '：' + p.name : '') + '…')
        : '正在生成报告…';
    }
    return '';
  }
  function expProgressHandle(p) {
    if (!p) return;
    if (p.phase === 'done') { expProgHideSticky(); return; }
    var msg = expProgressText(p);
    if (!msg) return;
    var root = document.getElementById('expPick');
    if (root && !root.hidden && expPick.busy) {
      var tip = document.getElementById('expTip'), ok = document.getElementById('expOk');
      if (tip) tip.textContent = msg;
      if (ok) {
        ok.disabled = true;
        ok.textContent = p.total > 1 ? ('正在导出（' + p.index + '/' + p.total + '）…') : '正在导出…';
      }
      return;
    }
    expProgShowSticky(msg);
  }
  if (window.GBApi && typeof window.GBApi.onExportProgress === 'function') {
    window.GBApi.onExportProgress(expProgressHandle);
  }

  function expFmtTime(ms) {
    try { return new Date(ms).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return ''; }
  }
  function expFmtSize(n) {
    n = +n || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  function expTargetNames() {
    var out = {}, arr = [];
    (expPick.items || []).forEach(function (it) {
      var n = String((it && it.fileName) || '');
      if (!n) return;
      arr.push(n);
      out[n.toLowerCase()] = true;
    });
    return { list: arr, map: out };
  }
  function expConflictMap() {
    var t = expTargetNames(), cmap = {}, n = 0;
    (expPick.docx || []).forEach(function (f) {
      var key = String(f.name || '').toLowerCase();
      if (t.map[key]) { cmap[key] = 1; n++; }
    });
    return { names: t, cmap: cmap, count: n };
  }
  function expRenderTarget() {
    var target = document.getElementById('expTarget');
    var tip = document.getElementById('expTip');
    var ok = document.getElementById('expOk');
    if (!target || !tip || !ok) return;
    var c = expConflictMap();
    if (expPick.conflictMode !== 'rename') expPick.conflictMode = 'overwrite';
    var planHtml = c.names.list.map(function (n) {
      var over = !!c.cmap[n.toLowerCase()];
      return '<span><span class="nm" title="' + __app.esc(n) + '">' + __app.esc(n) + '</span>' +
        '<span class="exp-tag ' + (over ? 'over' : 'new') + '">' + (over ? '同名，将覆盖' : '新建') + '</span></span>';
    }).join('');
    var html = '<div><b>本次将生成（' + c.names.list.length + ' 份）：</b></div><div class="exp-plan">' + planHtml + '</div>';
    if (c.count) {
      html += '<div class="exp-conflict" id="expConflict">' +
        '<b>发现 ' + c.count + ' 个同名文件：</b>' +
        '<label><input type="radio" name="expMode" value="overwrite"' + (expPick.conflictMode !== 'rename' ? ' checked' : '') + '> 覆盖旧文件</label>' +
        '<label><input type="radio" name="expMode" value="rename"' + (expPick.conflictMode === 'rename' ? ' checked' : '') + '> 保留旧文件，新报告自动加（2）另存</label>' +
        '</div>';
    }
    target.innerHTML = html;
    if (expPick.busy) {
      ok.disabled = true;
      ok.textContent = '正在导出…';
      tip.textContent = '正在生成报告，请稍候…';
    } else if (expPick.loading || !expPick.dir) {
      ok.disabled = true;
      ok.textContent = '导出到当前文件夹';
      tip.textContent = expPick.loading ? '正在读取文件夹…' : '请选择输出文件夹。';
    } else if (c.count) {
      ok.disabled = false;
      if (expPick.conflictMode === 'rename') {
        ok.textContent = '自动改名并导出';
        tip.textContent = '旧文件保留，新报告用不重名文件名保存。';
      } else {
        ok.textContent = '覆盖同名文件并导出';
        tip.textContent = '将覆盖 ' + c.count + ' 个同名文件。';
      }
    } else {
      ok.disabled = false;
      ok.textContent = '导出到当前文件夹';
      tip.textContent = '当前文件夹没有同名文件，不会覆盖旧文件。';
    }
  }
  function expRender() {
    var root = document.getElementById('expPick');
    if (!root) return;
    document.getElementById('expPath').value = expPick.dir || '';
    document.getElementById('expUp').disabled = expPick.busy || !expPick.parent;
    document.getElementById('expSum').textContent = '共 ' + (expPick.dirs || []).length + ' 个文件夹 · ' + (expPick.docx || []).length + ' 个 Word 文档';
    var dcur = String(expPick.dir || '').toLowerCase();
    document.getElementById('expPlaces').innerHTML = (expPick.places || []).map(function (p) {
      var on = dcur && String(p.path || '').toLowerCase() === dcur;
      return '<button type="button" class="exp-place' + (on ? ' on' : '') + '" data-exp-place="' + __app.esc(p.path) + '" title="' + __app.esc(p.path) + '">' + __app.esc(p.name) + '</button>';
    }).join('');
    var folders = expPick.dirs || [];
    document.getElementById('expFolders').innerHTML = folders.length ? folders.map(function (d) {
      return '<button type="button" class="exp-item" data-exp-dir="' + __app.esc(d.path) + '" title="' + __app.esc(d.path) + '">' +
        '<span class="exp-ico">▸</span><span class="exp-nm">' + __app.esc(d.name) + '</span></button>';
    }).join('') : '<div class="exp-empty">没有子文件夹</div>';
    var files = expPick.docx || [];
    var cmap = expConflictMap().cmap;
    document.getElementById('expFilesHd').textContent = '已有 Word 文档（' + files.length + '）';
    document.getElementById('expFiles').innerHTML = files.length ? files.map(function (f) {
      var conf = !!cmap[String(f.name || '').toLowerCase()];
      var meta = [expFmtTime(f.mtime), expFmtSize(f.size)].filter(Boolean).join(' · ');
      return '<div class="exp-item exp-file' + (conf ? ' conflict' : '') + '" title="' + __app.esc(f.path) + '">' +
        '<span class="exp-ico">W</span><span class="exp-nm">' + __app.esc(f.name) + '</span>' +
        (meta ? '<span class="exp-meta">' + __app.esc(meta) + '</span>' : '') +
        (conf ? '<span class="exp-badge">将覆盖</span>' : '') + '</div>';
    }).join('') : '<div class="exp-empty">当前文件夹没有 Word 文档</div>';
    expRenderTarget();
  }
  function expShowLoadError(msg) {
    var folders = document.getElementById('expFolders');
    var files = document.getElementById('expFiles');
    if (folders) folders.innerHTML = '<div class="exp-empty">' + __app.esc(msg) + '</div>';
    if (files) files.innerHTML = '<div class="exp-empty">换一个文件夹试试</div>';
    if (expPick.dir) expRender(); else expRenderTarget();
  }
  function expLoadDir(dir) {
    if (!(window.GBApi && window.GBApi.exportListDir)) return;
    var seq = ++expPick.reqSeq;
    expPick.loading = true;
    expPick.busy = false;
    document.getElementById('expFolders').innerHTML = '<div class="exp-empty">正在读取…</div>';
    document.getElementById('expFiles').innerHTML = '<div class="exp-empty">正在读取…</div>';
    expRenderTarget();
    window.GBApi.exportListDir({ dir: dir || '' }).then(function (r) {
      if (seq !== expPick.reqSeq) return;
      expPick.loading = false;
      if (!r || !r.ok) {
        var msg = (r && r.error) || '读取文件夹失败';
        __app.toast('打开文件夹失败：' + msg);
        if (expPick.dir) expRender(); else expShowLoadError(msg);
        return;
      }
      expPick.dir = r.dir || '';
      expPick.parent = r.parent || '';
      expPick.dirs = r.dirs || [];
      expPick.docx = r.docx || [];
      expPick.places = r.places || [];
      expRender();
    }).catch(function (e) {
      if (seq !== expPick.reqSeq) return;
      expPick.loading = false;
      __app.toast('打开文件夹失败：' + ((e && e.message) || e));
      if (expPick.dir) expRender(); else expShowLoadError('读取文件夹失败');
    });
  }
  function expClosePicker() {
    var root = document.getElementById('expPick');
    if (root) root.hidden = true;
    expPick.reqSeq++;
    expPick.loading = false;
    expPick.busy = false;
    var nr = document.getElementById('expNewRow');
    if (nr) nr.hidden = true;
  }
  function openExpPicker() {
    var root = document.getElementById('expPick');
    if (!root || !(window.GBApi && window.GBApi.exportListDir)) {
      /* 老版 preload 没有目录浏览接口时走原系统文件夹流程 */
      return doExportAllLegacy();
    }
    var built = __app.safeExportBuild('全部导出报告数据', exportAllItems);
    if (!built.ok) return;
    expPick.items = built.value;
    expPick.dir = '';
    expPick.parent = '';
    expPick.dirs = [];
    expPick.docx = [];
    expPick.places = [];
    expPick.conflictMode = 'overwrite';
    expPick.loading = false;
    expPick.busy = false;
    var nr = document.getElementById('expNewRow');
    if (nr) nr.hidden = true;
    root.hidden = false;
    expLoadDir('');
  }
  function expConfirmExport() {
    if (expPick.busy || expPick.loading || !expPick.dir || !expPick.items.length) return;
    expPick.busy = true;
    expRenderTarget();
    window.GBApi.exportAll({ items: expPick.items, dir: expPick.dir, conflictMode: expPick.conflictMode, knownExisting: (expPick.docx || []).map(function (f) { return String((f && f.name) || ''); }).filter(Boolean) }).then(function (r) {
      if (!r || r.canceled) { expPick.busy = false; expRenderTarget(); return; }
      var good = (r.files || []).filter(function (f) { return f && f.ok; }).length;
      if (!r.ok) {
        if (good) {
          expClosePicker();
          __app.exportDoneFromAll(r);
          return;
        }
        expPick.busy = false;
        expRenderTarget();
        __app.toast('一起导出失败：' + ((r && r.error) || '未知错误'));
        return;
      }
      expClosePicker();
      __app.exportDoneFromAll(r);
    }).catch(function (e) {
      expPick.busy = false;
      expRenderTarget();
      __app.toast('一起导出失败：' + ((e && e.message) || e));
    });
  }
  function doExportAllLegacy() {
    var built = __app.safeExportBuild('全部导出报告数据', exportAllItems);
    if (!built.ok) return;
    __app.toast('正在生成 3 份报告，请选择输出文件夹…');
    window.GBApi.exportAll({ items: built.value }).then(function (r) {
      if (!r || r.canceled) return;
      var good = (r.files || []).filter(function (f) { return f && f.ok; }).length;
      if (!r.ok) {
        if (good) { __app.exportDoneFromAll(r); return; }
        __app.toast('一起导出失败：' + ((r && r.error) || '未知错误'));
        return;
      }
      __app.exportDoneFromAll(r);
    }).catch(function (e) {
      __app.toast('一起导出失败：' + ((e && e.message) || e));
    });
  }
  function doExportAll() {
    if (!(window.GBApi && window.GBApi.exportAll)) {
      __app.toast('一起导出需在桌面版中使用');
      return;
    }
    openExpPicker();
  }
  function exportAll() {
    if (!(window.GBApi && window.GBApi.exportAll)) {
      __app.toast('一起导出需在桌面版中使用');
      return;
    }
    var chk = __app.safeExportPrecheck('all');
    if (!chk) return;
    if (chk.items.length) {
      __app.PRECHECK_STATE.target = 'all';
      __app.showPrecheck(chk, 'export');
      return;
    }
    doExportAll();
  }
  function exportDocx() {
    if (!(window.GBApi && window.GBApi.exportDocx)) {
      __app.toast('按标准模板导出需在桌面版中使用');
      return;
    }
    var chk = __app.safeExportPrecheck();
    if (!chk) return;
    if (chk.items.length) { __app.PRECHECK_STATE.target = 'self'; __app.showPrecheck(chk, 'export'); return; }
    __app.doExportDocx();
  }

  function openReportCheck() {
    var chk = __app.safeExportPrecheck();
    if (!chk) return;
    __app.showPrecheck(chk, 'check');
  }
    return {
      szClean: szClean, szGradeNum: szGradeNum, szNumStr: szNumStr, szRound1: szRound1, szReadCell: szReadCell, szUnitTxt: szUnitTxt,
      szSentence: szSentence, szMixText: szMixText, sz527Values: sz527Values, szTableSpecial: szTableSpecial, szTableLines: szTableLines, szClauseNarrativeLegacy: szClauseNarrativeLegacy,
      szClauseNarrative: szClauseNarrative, szClauseMaterials: szClauseMaterials, sz521Num: sz521Num, sz521Worst: sz521Worst, sz521PM: sz521PM, szPm25Mg: szPm25Mg,
      sz521Row: sz521Row, szAutoBasic: szAutoBasic, szBuildShenzhenData: szBuildShenzhenData, rvOneLine: rvOneLine, rvUnits: rvUnits, rvUnitLines: rvUnitLines,
      rvBuildReviewData: rvBuildReviewData, tplProjectInfo: tplProjectInfo, tplSemanticClauses: tplSemanticClauses, tplStarLabel: tplStarLabel, selfSemanticData: selfSemanticData, szSemanticData: szSemanticData,
      rvSemanticData: rvSemanticData, szAreaInfo: szAreaInfo, szAreaNum: szAreaNum, szNormDescField: szNormDescField, szExtractDescLocal: szExtractDescLocal, szApplyDesc: szApplyDesc, exportShenzhen: exportShenzhen,
      doExportShenzhen: doExportShenzhen, exportReview: exportReview, doExportReview: doExportReview, setExportMenu: setExportMenu, exportAllItems: exportAllItems, expPick: expPick,
      expProgHideSticky: expProgHideSticky, expProgShowSticky: expProgShowSticky, expProgressText: expProgressText, expProgressHandle: expProgressHandle, expFmtTime: expFmtTime, expFmtSize: expFmtSize,
      expTargetNames: expTargetNames, expConflictMap: expConflictMap, expRenderTarget: expRenderTarget, expRender: expRender, expShowLoadError: expShowLoadError, expLoadDir: expLoadDir,
      expClosePicker: expClosePicker, openExpPicker: openExpPicker, expConfirmExport: expConfirmExport, doExportAllLegacy: doExportAllLegacy, doExportAll: doExportAll, exportAll: exportAll,
      exportDocx: exportDocx, openReportCheck: openReportCheck
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
