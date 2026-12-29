/* GB/T 50378 本地识别规则模块：7.2.10 节水器具与用水计量。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["07-water-7210"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var recEvi = scope.recEvi;
    var normDocText = scope.normDocText;
    var t726Cells = scope.t726Cells;
    var m7210Grade = scope.m7210Grade;
    var m7210Num = scope.m7210Num;
    var m7210Fmt = scope.m7210Fmt;
    var m7210Type = scope.m7210Type;
    var m7210Score = scope.m7210Score;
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
    scope.rules7210 = rules7210;
  };
})();
