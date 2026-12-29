/* 智能识别表格落位与模型条目合并（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppAiTables = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  var AI_FORM_IDS = ['6.1.2', '6.1.3', '6.1.4', '6.2.3', '6.2.1', '6.2.4', '7.1.2', '7.2.6', '7.1.1', '7.2.4', '7.2.8', '7.2.10', '8.1.4', '8.2.5', '9.2.1'];
  var AI_FORM_CACHE = {};
  function aiFormClean(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ')
      .replace(/[（(]原因[：:]?$/g, '').replace(/[（(]$/g, '')
      .replace(/^[\s:：、，,；;]+|[\s:：、，,；;。]+$/g, '')
      .replace(/^(?:个|种|辆|㎡|m|%|人|kW|kW·h|kWh|℃|Pa|m3\/h|m³\/h)[，,、]\s*/i, '')
      .replace(/（\d+字以内）/g, '').replace(/\(\d+字以内\)/g, '').trim();
  }
  function aiFormNorm(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '')
      .replace(/[（）()【】\[\]：:，,、；;。.．·\-—_]/g, '')
      .replace(/(?:㎡|m2|平方米|米|m|%|个|种|辆|人|小时|h)$/i, '')
      .replace(/体型/g, '体形')
      .replace(/充电桩车位|充电桩停车位|充电车位/g, '电动汽车停车位')
      .replace(/非机动车/g, '自行车').toLowerCase();
  }
  function aiFormTargets(id) {
    if (AI_FORM_CACHE[id]) return AI_FORM_CACHE[id];
    var c = __app.BY[id], ev = (c && c.ev) || [];
    var out = { items: [], tables: [], groups: {} }, ctx = '';
    ev.forEach(function (b, bi) {
      if (!b || typeof b !== 'object') return;
      if (b.t === 'p') { ctx = aiFormClean(b.v); return; }
      if (b.t === 'tb') {
        var tid = { bi: bi };
        if (id === '7.1.1' || id === '7.2.4') {
          /* 热工表：首列跨 4 列合并（参数名），单位、参评 Ⅰ/Ⅱ/Ⅲ、参照、比例/满足 都挤在紧凑单元格里，
             列号不能按数组下标算，这里只把行名整理出来，写值由 aiWriteThermal 按固定语义列处理 */
          tid.thermal = 1;
          tid.headers = ['热工参数', '类型', '参评建筑', '参照建筑'];
          tid.rows = [];
          /* 行名直接用 7.2.4 的 T724 清单：7.1.1 少一行「屋面传热系数K」，r>=8 时行号 -1 */
          (tid.rowMap = {});
          __app.T724.forEach(function (t) {
            var ri = id === '7.1.1' ? (t.r === 7 ? 0 : (t.r < 7 ? t.r : t.r - 1)) : t.r;
            if (!ri) return;
            tid.rowMap[ri] = { name: t.name, high: /热阻|热惰性/.test(t.name) };
            if (tid.rows.indexOf(t.name) < 0) tid.rows.push(t.name);
          });
        } else {
          tid.headers = (b.h || []).map(function (h) { return String(h.v || '').trim(); });
          if (id === '7.1.2') tid.headers = tid.headers.filter(function (h) { return !/部分负荷|性能系数/.test(h); });
          tid.rows = (b.r || []).map(function (r) { return String((r[0] && r[0].v) || '').trim(); });
        }
        out.tables.push(tid);
        ctx = ''; return;
      }
      if (b.t === 'opts') {
        var q = b.q ? aiFormClean(b.q) : ctx;
        var keys = [], items = [];
        (b.items || []).forEach(function (it, ii) { keys.push('o' + bi + '_' + ii); items.push(String(it)); });
        if (keys.length) {
          out.groups['o' + bi] = { keys: keys, items: items };
          out.items.push({ label: q || ('选项' + bi), kind: 'choice', group: 'o' + bi, key: keys[0] });
        }
        ctx = ''; return;
      }
      if (b.t === 'mix') {
        var parts = b.parts || [], seg = '', fi = 0, ci = 0, pair = -1, base0 = '', lastBase = '', skip = -1;
        for (var pi = 0; pi < parts.length; pi++) {
          var p = parts[pi];
          if (p.v != null) { if (pi !== skip) seg += String(p.v); continue; }
          if (p.br) { seg = ''; continue; }
          if (p.cb != null) {
            var base = aiFormClean(seg) || base0 || ctx;
            var nxt0 = '';
            for (var j0 = pi + 1; j0 < parts.length; j0++) {
              if (parts[j0].v != null) { nxt0 = aiFormClean(parts[j0].v); break; }
              if (parts[j0].cb != null || parts[j0].in != null) break;
            }
            if (!base) base = nxt0;
            /* 括号里换了一个新问题（题干有文字）就开新的一组，否则沿用上一组 */
            if (base && base !== lastBase && aiFormClean(seg)) { pair++; lastBase = base; base0 = base; }
            else if (base && !lastBase) { pair++; lastBase = base; base0 = base; }
            var gk = 'mc' + bi + '_' + pair;
            if (!out.groups[gk]) out.groups[gk] = { keys: [], items: [] };
            var ok = 'mc' + bi + '_' + ci; ci++;
            var nxt = '';
            for (var j = pi + 1; j < parts.length; j++) {
              if (parts[j].v != null) { nxt = aiFormClean(parts[j].v); skip = j; break; }
              if (parts[j].cb != null || parts[j].in != null) break;
            }
            out.groups[gk].keys.push(ok);
            out.groups[gk].items.push(nxt || ('选项' + ci));
            out.items.push({ label: base || ('选项' + bi), kind: 'choice', group: gk, key: out.groups[gk].keys[0] });
            seg = ''; continue;
          }
          if (p.in != null) {
            var label = aiFormClean(seg) || (lastBase ? lastBase + '原因' : (ctx || ('填写' + bi)));
            out.items.push({ label: label, kind: 'text', key: 'm' + bi + '_' + fi });
            fi++; seg = ''; continue;
          }
        }
        ctx = ''; return;
      }
      if (b.t === 'in') {
        out.items.push({ label: ctx || ('说明' + bi), kind: 'text', key: 'n' + bi });
        ctx = ''; return;
      }
    });
    /* 同一组选项只留一个目标（标签就是题干，值从 items 里选） */
    var seen = {};
    out.items = out.items.filter(function (it) {
      if (it.kind !== 'choice') return true;
      if (seen[it.group]) return false;
      seen[it.group] = 1; return true;
    });
    out.items.forEach(function (it) { if (it.kind === 'choice') it.items = out.groups[it.group].items; });
    /* 8.1.4 / 8.2.5 的简要说明 / 屋面道路衔接 / 地下室顶板说明不识别，只留数值和统计表；9.2.1 的简要说明也不识别 */
    if (id === '8.1.4' || id === '8.2.5' || id === '9.2.1') out.items = out.items.filter(function (it) { return !(it.kind === 'text' && /^n\d+$/.test(it.key)); });
    AI_FORM_CACHE[id] = out;
    return out;
  }
  /* 给提示词用的标签清单：题干（可选值）；表：行名 / 列名 */
  function aiFormSpecText(ids) {
    return (ids || AI_FORM_IDS).map(function (id) {
      var t = aiFormTargets(id);
      var labs = t.items.map(function (x) {
        return x.label + (x.kind === 'choice' && x.items && x.items.length ? '（' + x.items.join('/') + '）' : '');
      }).join('；');
      var tb = t.tables.map(function (x) {
        if (x.thermal) {
          return '热工表[行：' + x.rows.join('/') + '。每行按类型分三条，行对象写 {"热工参数":"行名","类型":"Ⅰ或Ⅱ或Ⅲ（报告没写就省略）","参评建筑":数值,"参照建筑":数值}，只写报告里有的]';
        }
        if (id === '9.2.1') {
          return '表[行：' + x.rows.join('/') + '；列：' + x.headers.join('/') +
            '。只取供暖空调部分（供暖、供冷、风机、总能耗），总能耗取“采暖空调电耗/供暖空调系统能耗”合计；' +
            '不要照明电耗、单位面积全年总能耗、7.2.4 围护/负荷数据。' +
            '原文两列若是“设计建筑 参照建筑 节能率”，设计建筑填“实际建筑”、参照建筑填“参照建筑（限值）”；' +
            '数值照抄原文不要自己乘面积，在表对象写 "源单位":"kWh" 或 "kWh/(㎡·a)"（每平米值就写后者）；' +
            '报告明确写了本次参评建筑面积时在表对象写 "参评面积":数值（㎡），没有就省略，不要拿总建筑面积；' +
            '“能耗降低幅度”行给 实际建筑=百分数（不带%），没写明就用总能耗按（参照-实际）/参照×100 算；没有的项省略]';
        }
        if (id === '7.2.8') {
          return '表[行：' + x.rows.join('/') + '；列：' + x.headers.join('/') + '。能耗降低幅度 =（约束值-实际值）/约束值×100，报告给了就直接抄；' +
            '一栋楼一张表，多栋楼就输出多个 tables，每张表可带 "building":"1栋" 这样的楼栋名]';
        }
        if (id === '7.2.10') {
          return '表[列：' + x.headers.join('/') + '。每行一件器具：用水器具名称照抄原表名称（如坐便器/蹲便器/小便器/水嘴/水龙头/淋浴器等）；' +
            '用水器具数量、节水器具数量写数字；节水器具参数及特点照抄原文；水效等级只写“1级”“2级”或“3级”；' +
            '同一器具不同水效等级分多行写，原文没有的列省略]';
        }
        if (id === '8.1.4' || id === '8.2.5') {
          if (id === '8.2.5' && x.bi === 14) {
            return '表[列：序号/透水铺装类型/面积（m2）。rows 每行 {"透水铺装类型":"透水地砖","面积（m2）":2214.84}；' +
              '只输出报告明确给出面积的透水铺装行；类型名只写 植草砖/透水沥青/透水混凝土/透水地砖/其他（透水砖归透水地砖）；不要输出序号、合计、硬质铺装总面积、比例行]';
          }
          return '表[列：序号/绿色雨水基础设施类型/面积（m2）。rows 每行 {"绿色雨水基础设施类型":"雨水花园","面积（m2）":652.10}；' +
            '只输出报告明确给出面积的设施行；类型名只写 雨水花园/下凹式绿地/植被浅沟/雨水截留设施/渗透设施/雨水塘/雨水湿地/景观水体/多功能调蓄设施/其他（植草沟归植被浅沟，下沉/下凹绿地归下凹式绿地）；不要输出序号、合计、场地绿地面积、占比行]';
        }
        return '表[行：' + x.rows.join('/') + '；列：' + x.headers.join('/') + ']';
      }).join('；');
      return id + '：' + labs + (tb ? '\n    ' + tb : '');
    }).join('\n');
  }
  function aiFormPick(id, key) {
    var t = aiFormTargets(id), kn = aiFormNorm(key), hit = null;
    if (!kn) return null;
    t.items.forEach(function (x) { if (hit == null && aiFormNorm(x.label) === kn) hit = x; });
    if (hit == null) {
      t.items.forEach(function (x) {
        if (hit != null) return;
        var ln = aiFormNorm(x.label);
        if (ln && (ln.indexOf(kn) >= 0 || kn.indexOf(ln) >= 0)) hit = x;
      });
    }
    return hit;
  }
  function aiFormNum(label, v) {
    var s = String(v == null ? '' : v).trim();
    var hint = /(距离|数量|条线路|线路数|种类|比例|负荷|台数|面积|温度|效率|性能系数|流量|扬程|风压|功率|温差|长度|容量|密度|压力|照度|浓度)/.test(String(label || ''));
    if (!hint) return s;
    var m = s.match(/-?\d+(?:\.\d+)?/);
    if (m && /^\s*[<>≤≥＜＞]?\s*[\d一二三四五六七八九十百]/.test(s)) return m[0];
    return s;
  }
  /* fields = {报告标签: 值}；是/否类按选项匹配，其余写进对应输入框 */
  function aiFillForm(id, fields) {
    var st = __app.cs(id), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    var t = aiFormTargets(id);
    Object.keys(fields || {}).forEach(function (k) {
      var v = fields[k];
      if (v == null) return;
      /* 空值不参与匹配，更不能先把互斥选项清空；否则 aiFormNorm('') 会让 indexOf('') 命中所有项 */
      if (typeof v === 'string' && !v.trim()) { miss.push('字段值为空：' + k); return; }
      if (Array.isArray(v)) {
        v = v.filter(function (x) { return String(x == null ? '' : x).trim() !== ''; });
        if (!v.length) { miss.push('字段值为空：' + k); return; }
      }
      var tg = aiFormPick(id, k);
      if (!tg) { miss.push('未匹配字段：' + k); return; }
      if (tg.kind === 'text') {
        var tv = aiFormNum(tg.label, v);
        ev[tg.key] = tv;
        n++; done.push(tg.label + '=' + tv);
        return;
      }
      var g = t.groups[tg.group], vals = Array.isArray(v) ? v : [v];
      var matched = [], seen = {};
      vals.forEach(function (vv) {
        var vn = aiFormNorm(vv);
        if (!vn) return;
        if (/^(是|有|满足|√|☑|✓|true|yes)$/i.test(vn)) vn = '是';
        if (/^(否|无|不满足|×|false|no)$/i.test(vn)) vn = '否';
        g.items.forEach(function (it, ii) {
          var inn = aiFormNorm(it);
          if (!inn || seen[ii]) return;
          if (inn === vn || inn.indexOf(vn) >= 0 || vn.indexOf(inn) >= 0) {
            seen[ii] = 1;
            matched.push({ ii: ii, it: it });
          }
        });
      });
      if (!matched.length) {
        miss.push('选项对不上：' + tg.label + '（给了“' + vals.join('/') + '”）');
        return;
      }
      /* 确认匹配成功后再清空同组选项，避免空值/错值把原来的是否选择清掉 */
      g.keys.forEach(function (kk) { delete ev[kk]; });
      matched.forEach(function (m) {
        ev[g.keys[m.ii]] = '√';
        done.push(tg.label + '=' + m.it);
      });
      n++;
    });
    return { n: n, done: done, miss: miss };
  }
  /* 表头→行：优先按第一列名称找现有行，其次空行，最后加行；只补空格，不覆盖已填内容 */
  function aiWriteTableRows(id, bi, rows) {
    var b = __app.BY[id] && __app.BY[id].ev && __app.BY[id].ev[bi];
    if (!b || !b.h || !b.r) return { n: 0, done: [], miss: ['表不存在'] };
    var st = __app.cs(id), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    /* 双行表头：表头格跨行时，第二行（hid 行）里的「设计值 / 限值 / 降低幅度」才是真实列名 */
    var subRow = (b.r && b.r[0]) || [];
    function isSubRow(ri) {
      var r = (b.r || [])[ri];
      if (!r) return false;
      return r.some(function (x) { return x && (x.hid || /^(设计值|限值|规范值|标准值|降低幅度)$/.test(String(x.v || '').trim())); });
    }
    var cols = [], maxN = (b.h || []).length;
    (b.r || []).forEach(function (r) { if (r.length > maxN) maxN = r.length; });
    for (var ci0 = 0; ci0 < maxN; ci0++) {
      var hv = ci0 < b.h.length ? String(b.h[ci0].v || '').trim() : '';
      var sv = ci0 < subRow.length ? String(subRow[ci0].v || '').trim() : '';
      cols.push({ c: ci0, label: hv ? (sv ? hv + ' ' + sv : hv) : sv });
    }
    var ncol = (id === '7.1.2') ? Math.min(5, cols.length) : cols.length;
    function cellVal(row, h) {
      var hn = aiFormNorm(h), hit = null;
      Object.keys(row || {}).forEach(function (k) {
        if (hit != null) return;
        var kn = aiFormNorm(k);
        if (kn === hn) hit = row[k];
      });
      if (hit == null) {
        Object.keys(row || {}).forEach(function (k) {
          if (hit != null) return;
          var kn = aiFormNorm(k);
          if (kn && hn && (kn.indexOf(hn) >= 0 || hn.indexOf(kn) >= 0)) hit = row[k];
        });
      }
      return hit;
    }
    function ridOf(x) { return x.base != null ? x.base : x.key; }
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var vals = [], has = false;
      for (var c2 = 0; c2 < ncol; c2++) {
        var v = cellVal(row, cols[c2].label);
        v = (v == null ? '' : String(v)).trim();
        if (v !== '') v = aiFormNum(cols[c2].label, v);
        if (v !== '') has = true;
        vals.push(v);
      }
      if (!has) return;
      var seq = __app.tbSeq(b, bi, st, id).filter(function (x) {
        return x.key !== 'H' && !(x.base != null && isSubRow(x.base));
      });
      var target = null, k0 = aiFormNorm(vals[0]);
      if (k0) {
        seq.forEach(function (x) {
          if (target != null) return;
          var r = ridOf(x), cur = aiFormNorm(ev['t' + bi + '_' + r + '_0_1']);
          var lab = aiFormNorm(b.r[r] && b.r[r][0] && b.r[r][0].v);
          if ((cur && (cur === k0 || cur.indexOf(k0) >= 0 || k0.indexOf(cur) >= 0)) ||
            (lab && (lab === k0 || lab.indexOf(k0) >= 0 || k0.indexOf(lab) >= 0))) target = r;
        });
      }
      if (target == null) {
        for (var si = 0; si < seq.length; si++) {
          var rr = ridOf(seq[si]), free = true;
          for (var c3 = 0; c3 < ncol; c3++) if (String(ev['t' + bi + '_' + rr + '_' + c3 + '_1'] || '').trim() !== '') { free = false; break; }
          if (free) { target = rr; break; }
        }
      }
      if (target == null) {
        var last = seq.length ? seq[seq.length - 1] : null;
        if (!last) { miss.push('表没有可写行'); return; }
        __app.addTbRow(id, bi, last.key);
        seq = __app.tbSeq(b, bi, st, id).filter(function (x) {
          return x.key !== 'H' && !(x.base != null && isSubRow(x.base));
        });
        target = seq.length ? ridOf(seq[seq.length - 1]) : null;
        if (target == null) { miss.push('表加行失败'); return; }
      }
      var cellDef = b.r[+target] || [];
      for (var c4 = 0; c4 < ncol; c4++) {
        if (vals[c4] === '') continue;
        var cd = cellDef[c4];
        var baseKey = 't' + bi + '_' + target + '_' + c4 + '_1';
        if (cd && cd.items && cd.items.length) {
          var idx = -1;
          cd.items.forEach(function (it, ii) { if (idx < 0 && aiFormNorm(it) === aiFormNorm(vals[c4])) idx = ii; });
          if (idx < 0) { miss.push(cols[c4].label + ' 选项对不上：' + vals[c4]); continue; }
          cd.items.forEach(function (_, ii) {
            var sk = baseKey + '_' + ii;
            if (ii === idx) ev[sk] = '√'; else delete ev[sk];
          });
        } else if (String(ev[baseKey] || '').trim() === '') {
          ev[baseKey] = vals[c4];
        }
      }
      n++; done.push((vals[0] || '第 ' + (n) + ' 行') + '：' + vals.filter(function (x) { return x; }).join(' / '));
    });
    return { n: n, done: done, miss: miss };
  }
  /* ===== 8.1.4 / 8.2.5：按第二列“类型名”写统计表，第一列是序号不能按首列对行 ===== */
  function aiHmNum(v) {
    if (v == null) return null;
    var s = String(v).replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); }).replace(/[,，\s]/g, '').replace(/[^\d.\-]/g, '');
    if (!s || s === '.' || s === '-') return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function aiHmTypeRow(name, isPave) {
    var s = String(name == null ? '' : name).replace(/\s+/g, '').replace(/^\d+[.、)）]?/, '').replace(/[:：]/g, '').replace(/面积$/, '');
    if (!s) return -1;
    if (isPave) {
      if (/^(?:其他|其它)$/.test(s)) return 4;
      if (/^植草砖/.test(s)) return 0;
      if (/^透水沥青/.test(s)) return 1;
      if (/^透水混凝土/.test(s)) return 2;
      if (/^(?:透水地砖|透水砖)/.test(s)) return 3;
      return -1;
    }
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
  function aiWriteHmTable(id, bi, rows) {
    var st = __app.cs(id), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    var isPave = (id === '8.2.5' && bi === 14);
    var names = isPave ? ['植草砖', '透水沥青', '透水混凝土', '透水地砖', '其他']
      : ['雨水花园', '下凹式绿地', '植被浅沟', '雨水截留设施', '渗透设施', '雨水塘', '雨水湿地', '景观水体', '多功能调蓄设施', '其他'];
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var type = '', area = null;
      Object.keys(row).forEach(function (k) {
        var v = row[k];
        if (v == null || String(v).trim() === '') return;
        var kn = aiFormNorm(k);
        if (/序号/.test(kn)) return;
        if (/面积|数量/.test(kn)) { if (area == null) area = aiHmNum(v); return; }
        if (/类型|名称|设施|项目|种类/.test(k)) {
          if (!type && aiHmNum(v) == null) type = String(v);
          return;
        }
        if (!type && typeof v === 'string' && aiHmNum(v) == null) { type = String(v); return; }
        if (area == null && aiHmNum(v) != null) area = aiHmNum(v);
      });
      if (!type) {
        Object.keys(row).forEach(function (k) {
          var kn = aiFormNorm(k);
          if (type || /序号|面积|数量/.test(kn)) return;
          if (aiHmNum(row[k]) == null) type = String(row[k] == null ? '' : row[k]).trim();
        });
      }
      if (area == null) {
        Object.keys(row).forEach(function (k) {
          if (area != null || /序号/.test(aiFormNorm(k))) return;
          var v = aiHmNum(row[k]);
          if (v != null) area = v;
        });
      }
      if (!type) { miss.push('表格行缺类型名'); return; }
      if (area == null) { miss.push(type + '缺面积'); return; }
      var r = aiHmTypeRow(type, isPave);
      if (r < 0) { miss.push((isPave ? '透水铺装类型' : '设施类型') + '对不上：' + type); return; }
      var key = 't' + bi + '_' + r + '_2_1';
      var val = String(Math.round(area * 100) / 100);
      var has = String(ev[key] == null ? '' : ev[key]).trim();
      if (has !== '') {
        if (has !== val) miss.push(names[r] + ' 已有内容未覆盖（原值 ' + has + '，新值 ' + val + '）');
        return;
      }
      ev[key] = val;
      n++; done.push(names[r] + ' ' + val + '㎡');
    });
    return { n: n, done: done, miss: miss };
  }
  /* 8.1.4 / 8.2.5 识别后的归一与补算：总面积、绿地面积、比例互推，汇总行同步，8.2.5 落第 1 / 4 款得分 */
  function aiHmPost(id) {
    var st = __app.cs(id), ev = st.ev || (st.ev = {});
    function nval(k) {
      var s = String(ev[k] == null ? '' : ev[k]).replace(/[,，\s]/g, '').trim();
      if (!s) return null;
      var v = parseFloat(s.replace(/[^\d.\-]/g, ''));
      return isFinite(v) ? v : null;
    }
    function fill(k, v) {
      if (v == null || !isFinite(v)) return;
      if (String(ev[k] == null ? '' : ev[k]).trim() === '') ev[k] = String(Math.round(v * 100) / 100);
    }
    var isPave = (id === '8.2.5');
    var kt = isPave ? 'm1_0' : 'm5_0', kg = isPave ? 'm2_0' : 'm6_0', kr = isPave ? 'm3_0' : 'm7_0';
    var tb = isPave ? 5 : 9;
    var total = nval(kt), green = nval(kg), ratio = nval(kr);
    if (total == null) {
      var sum = 0, any = false;
      for (var r0 = 0; r0 < 10; r0++) {
        var tv = nval('t' + tb + '_' + r0 + '_2_1');
        if (tv != null) { sum += tv; any = true; }
      }
      if (any) { total = Math.round(sum * 100) / 100; fill(kt, total); }
    }
    if (ratio == null && total != null && green != null && green > 0) { ratio = Math.round(total / green * 10000) / 100; fill(kr, ratio); }
    if (green == null && total != null && ratio != null && ratio > 0) { green = Math.round(total / (ratio / 100) * 100) / 100; fill(kg, green); }
    if (total == null && green != null && ratio != null && ratio > 0) { total = Math.round(green * ratio / 100 * 100) / 100; fill(kt, total); }
    fill('t' + tb + '_10_2_1', total);
    fill('t' + tb + '_11_2_1', green);
    fill('t' + tb + '_12_2_1', ratio);
    var out = { total: total, green: green, ratio: ratio };
    if (isPave) {
      var pTotal = nval('m10_0'), hard = nval('m11_0'), pRatio = nval('m12_0');
      if (pTotal == null) {
        var ps = 0, pa = false;
        for (var r1 = 0; r1 < 5; r1++) {
          var pv = nval('t14_' + r1 + '_2_1');
          if (pv != null) { ps += pv; pa = true; }
        }
        if (pa) { pTotal = Math.round(ps * 100) / 100; fill('m10_0', pTotal); }
      }
      if (hard == null) { hard = nval('t14_7_2_1'); if (hard != null) fill('m11_0', hard); }
      if (pRatio == null) { pRatio = nval('t14_8_2_1'); if (pRatio != null) fill('m12_0', pRatio); }
      if (pRatio == null && pTotal != null && hard != null && hard > 0) { pRatio = Math.round(pTotal / hard * 10000) / 100; fill('m12_0', pRatio); }
      if (hard == null && pTotal != null && pRatio != null && pRatio > 0) { hard = Math.round(pTotal / (pRatio / 100) * 100) / 100; fill('m11_0', hard); }
      if (pTotal == null && hard != null && pRatio != null && pRatio > 0) { pTotal = Math.round(hard * pRatio / 100 * 100) / 100; fill('m10_0', pTotal); }
      fill('t14_7_2_1', hard);
      fill('t14_8_2_1', pRatio);
      var sc = (window.GBRules && __app.__RULES && __app.__RULES.hmScore825) ? __app.__RULES.hmScore825(ratio, pRatio) : { s1: null, s4: null };
      if (sc.s1 != null || sc.s4 != null) {
        st.s = st.s || [];
        if (sc.s1 != null) st.s[0] = String(sc.s1);
        if (sc.s4 != null) st.s[3] = String(sc.s4);
        st.ql = 's'; st.q = '';
      }
      out.pTotal = pTotal; out.hard = hard; out.pRatio = pRatio; out.sc = sc;
    }
    return out;
  }
  /* 热工表（7.1.1 / 7.2.4）：首列跨 4 列合并，参评建筑固定是第 5/6/7 列（类型Ⅰ/Ⅱ/Ⅲ），
     参照建筑第 8 列，7.1.1 第 9 列是「是否满足」、7.2.4 第 9 列是「性能提高比例」。
     模型按 {热工参数, 类型, 参评建筑, 参照建筑} 出行，这里按行名 + 朝向对行。 */
  function aiWriteThermal(id, bi, rows, fileKey, tkey) {
    var b = __app.BY[id] && __app.BY[id].ev && __app.BY[id].ev[bi];
    if (!b || !b.r) return { n: 0, done: [], miss: ['热工表不存在'] };
    var st = __app.cs(id), ev = st.ev || (st.ev = {});
    var done = [], miss = [], n = 0, defTy = null;
    /* 报告没写建筑类型时：一个文件/一张表固定占一列，先空列后满列。
       同一文件重导时签名相同，仍落回原来那一列，不会重复也不会串列。 */
    function pickTy() {
      if (defTy != null) return defTy;
      var sig = String(fileKey || '') + '|' + bi + '|' + String(tkey || '');
      st.aiThermalType = st.aiThermalType || {};
      if (st.aiThermalType[sig] != null) return (defTy = +st.aiThermalType[sig]);
      var cnt = [0, 0, 0];
      for (var r = 1; r < b.r.length; r++) {
        for (var c = 0; c < 3; c++) {
          if (String(ev['t' + bi + '_' + r + '_' + (5 + c) + '_1'] || '').trim() !== '') cnt[c]++;
        }
      }
      var ty = 0, best = cnt[0];
      for (var c2 = 0; c2 < 3; c2++) {
        if (cnt[c2] === 0) { ty = c2; break; }
        if (cnt[c2] < best) { best = cnt[c2]; ty = c2; }
      }
      st.aiThermalType[sig] = ty;
      return (defTy = ty);
    }
    var tk = ['体形系数', '窗墙比', '屋顶透明部分面积比例', '屋面', '外墙', '架空', '外挑楼板', '外窗',
      '透明幕墙', '传热系数', '遮阳系数', '屋顶透明部分', '地面', '地下室外墙', '热阻'];
    function oriOf(s) { var m = String(s).match(/[东南西北]/); return m ? m[0] : ''; }
    function typeIdx(v) {
      var s = String(v == null ? '' : v).trim();
      if (/^(?:Ⅲ|III|3|三)/i.test(s)) return 2;
      if (/^(?:Ⅱ|II|2|二)/i.test(s)) return 1;
      return 0;
    }
    function matchRow(name) {
      var nn = aiFormNorm(name), no = oriOf(name), best = null, bs = 0;
      __app.T724.forEach(function (t) {
        var ri = id === '7.1.1' ? (t.r === 7 ? 0 : (t.r < 7 ? t.r : t.r - 1)) : t.r;
        if (!ri) return;
        var ln = aiFormNorm(t.name), lo = oriOf(t.name), sc = 0;
        if (ln === nn) sc += 20;
        else if (ln && nn && (ln.indexOf(nn) >= 0 || nn.indexOf(ln) >= 0)) sc += 8;
        tk.forEach(function (x) { if (nn.indexOf(x) >= 0 && ln.indexOf(x) >= 0) sc += 3; });
        if (no || lo) { if (no === lo) sc += 2; else return; }
        if (sc > bs) { bs = sc; best = { ri: ri, high: /热阻|热惰性/.test(t.name) }; }
      });
      return bs >= 3 ? best : null;
    }
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var name = '';
      Object.keys(row).forEach(function (k) { if (!name && /热工参数|参数|名称/.test(k)) name = row[k]; });
      if (!name) {
        Object.keys(row).forEach(function (k) {
          if (!name && typeof row[k] === 'string' && /[\u4e00-\u9fa5]/.test(row[k]) && !/^[ⅠⅡⅢIV12三二一]+$/.test(row[k])) name = row[k];
        });
      }
      var ty = null, tor = '';
      Object.keys(row).forEach(function (k) {
        if (!/类型|型号/.test(k)) return;
        var s = String(row[k] == null ? '' : row[k]);
        if (/[东南西北]/.test(s)) tor = oriOf(s); else ty = typeIdx(s);
      });
      if (ty == null) ty = pickTy();
      var val = null, ref = null;
      Object.keys(row).forEach(function (k) {
        var v = row[k];
        if (v == null || /热工参数|参数|名称|类型|型号/.test(k)) return;
        if (/参照|限值|标准/.test(k)) { if (ref == null) ref = v; }
        else if (/参评|实际|设计/.test(k)) { if (val == null) val = v; }
      });
      if (val == null && ref == null) return;
      var hit = matchRow(name + (tor ? ' ' + tor : ''));
      if (!hit) { miss.push('行对不上：' + name); return; }
      var c0 = 5 + ty, pre = 't' + bi + '_' + hit.ri + '_';
      var wv = false;
      if (val != null && String(val).trim() !== '' && String(ev[pre + c0 + '_1'] || '').trim() === '') {
        ev[pre + c0 + '_1'] = aiFormNum('数值', val); wv = true;
      }
      if (ref != null && String(ref).trim() !== '' && String(ev[pre + '8_1'] || '').trim() === '') {
        ev[pre + '8_1'] = aiFormNum('数值', ref); wv = true;
      }
      if (!wv) {
        /* 值已经填过（同一文件重导或别的文件先填了）：不覆盖，但算这条已处理，避免本地规则再跑一遍串列 */
        n++;
        done.push(name + (ty ? '·类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][ty] : '') + '：已有值，保留原值');
        return;
      }
      if (id === '7.1.1' && String(ev[pre + '9_1'] || '').trim() === '') {
        var a9 = __app.t726Num(ev[pre + c0 + '_1']), b9 = __app.t726Num(ev[pre + '8_1']);
        if (a9 != null && b9 != null) ev[pre + '9_1'] = (hit.high ? a9 >= b9 : a9 <= b9) ? '√' : '';
      }
      n++;
      done.push(name + (ty ? '·类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][ty] : '') + '：' +
        [val != null ? val : '', ref != null ? '参照 ' + ref : ''].filter(function (x) { return x !== ''; }).join(' / '));
    });
    return { n: n, done: done, miss: miss };
  }
  /* 7.2.4 负荷表：4 列（项目 / 单位 / 参照限值 / 实际），第 4 行「降低幅度」是跨 2 列合并格。
     一个文件/一张表对应一栋楼：主表空了进主表，否则加 g724 表；同一文件重导按签名跳过。 */
  function aiWriteLoad724(rows, fileKey, tkey, bname) {
    var st = __app.cs('7.2.4'), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    var map = { 全年采暖负荷: 0, 采暖负荷: 0, 全年空调负荷: 1, 空调负荷: 1, 全年总负荷: 2, 总负荷: 2, 负荷降低幅度: 3, 负荷降低率: 3 };
    var sig = String(fileKey || '') + '|' + String(tkey || '');
    st.ai724Load = st.ai724Load || {};
    var oldGid = st.ai724Load[sig];
    if (oldGid && (oldGid === 'main' || (Array.isArray(st.tb724) && st.tb724.indexOf(oldGid) >= 0)) && __app.t724TableHasData(st, oldGid)) {
      return { n: 1, done: ['这份负荷表已导入过，跳过'], miss: [], dup: true };
    }
    var data = {}, rate0 = null;
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var name = '', lim = null, act = null;
      Object.keys(row).forEach(function (k) {
        var v = row[k];
        if (/参照|限值/.test(k)) lim = v;
        else if (/实际|设计|参评/.test(k)) act = v;
        else if (/负荷|降低/.test(k)) {
          if (typeof v === 'string' && /负荷|降低/.test(v)) { if (!name) name = v; }
          else { if (!name) name = k; if (act == null) act = v; }
        }
        else if (typeof v === 'string' && /负荷|降低/.test(v)) name = v;
      });
      if (!name) {
        Object.keys(row).forEach(function (k) {
          if (!name && typeof row[k] === 'string' && /负荷|降低/.test(row[k])) name = row[k];
        });
      }
      var ri = null;
      Object.keys(map).forEach(function (k) { if (ri == null && name && name.indexOf(k) >= 0) ri = map[k]; });
      if (ri == null) { miss.push('负荷行对不上：' + (name || Object.keys(row).join('/'))); return; }
      if (ri === 3) {
        var rv = act != null ? act : (lim != null ? lim : row[name]);
        if (rv != null && String(rv).trim() !== '') rate0 = __app.t726Num(aiFormNum('比例', rv));
        return;
      }
      if (lim != null || act != null) data[ri] = { lim: lim, act: act };
    });
    if (!Object.keys(data).length && rate0 == null) return { n: n, done: done, miss: miss };
    var gid = __app.t724TakeTable(st), pre = __app.t724LoadPrefix(gid);
    Object.keys(data).forEach(function (ri) {
      var d = data[ri], w = 0;
      if (d.lim != null && String(d.lim).trim() !== '' && String(ev[pre + ri + '_2_1'] || '').trim() === '') {
        ev[pre + ri + '_2_1'] = aiFormNum('负荷', d.lim); w = 1;
      }
      if (d.act != null && String(d.act).trim() !== '' && String(ev[pre + ri + '_3_1'] || '').trim() === '') {
        ev[pre + ri + '_3_1'] = aiFormNum('负荷', d.act); w = 1;
      }
      if (w) { n++; done.push((bname || '负荷表') + ' ' + ri + '：' + [d.lim, d.act].filter(function (x) { return x != null && x !== ''; }).join(' / ')); }
    });
    var rate = rate0;
    if (rate == null) rate = __app.t726RateFromPair(ev, pre);
    if (rate != null && isFinite(rate)) {
      if (String(ev[pre + '3_2_2'] || '').trim() === '') ev[pre + '3_2_2'] = __app.t726Fmt(rate, 1);
      done.push('负荷降低幅度 ' + __app.t726Fmt(rate, 1) + '%');
      n++;
    }
    if (bname) __app.t724SetName(st, gid, bname);
    st.ai724Load[sig] = gid;
    /* 第 2 款取所有负荷表里的最低降幅 */
    var all = [];
    __app.t724Order(st).forEach(function (g) {
      var p = __app.t724LoadPrefix(g), r = __app.t726Num(ev[p + '3_2_2']);
      if (r == null) {
        var a = __app.t726Num(ev[p + '2_2_1']), b2 = __app.t726Num(ev[p + '2_3_1']);
        if (a != null && a > 0 && b2 != null) r = Math.round((1 - b2 / a) * 1000) / 10;
      }
      if (r != null) all.push(r);
    });
    st.s = st.s || [];
    if (all.length) {
      var sc724 = String(__app.t724ScoreFromRate(Math.min.apply(null, all))), cur724 = String(st.s[6] || '').trim();
      var prev724_2 = st.ai724Score2 != null ? st.ai724Score2 : st.ai724Score;
      if (!cur724 || cur724 === String(prev724_2 || '')) { st.s[6] = sc724; st.ai724Score2 = sc724; st.ql = 's'; st.q = ''; }
    }
    return { n: n, done: done, miss: miss, rate: rate, gid: gid };
  }
  /* 7.2.8 多张能耗表：模型每返回一张表就占一张（主表空了进主表，否则自动加 gN 表），
     每张表各自算降低幅度；第 1 款取所有表里的最低降幅落分，和本地多文件识别口径一致。 */
  function aiWrite728(tables, fileKey) {
    var st = __app.cs('7.2.8'), ev = st.ev || (st.ev = {});
    var done = [], miss = [], n = 0;
    st.ai728File = st.ai728File || {};
    function rowIdx(name) {
      if (/供暖空调|采暖空调|空调/.test(name)) return 0;
      if (/照明/.test(name)) return 1;
      if (/单位面积|总能耗/.test(name)) return 2;
      if (/降低/.test(name)) return 3;
      return null;
    }
    (tables || []).forEach(function (t, ti) {
      var rows = (t && Array.isArray(t.rows)) ? t.rows : [];
      if (!rows.length) return;
      var data = {}, rate = null, bname = String((t && (t.building || t['楼栋'] || t.name)) || '').trim();
      var sig = String(fileKey || '') + '|' + (bname || ('#' + ti));
      var old8 = st.ai728File[sig];
      if (old8 && (old8 === 'main' || (Array.isArray(st.tb728) && st.tb728.indexOf(old8) >= 0)) && __app.t728TableHasData(st, old8)) {
        n++; done.push((bname || '本表') + '：同一文件已导入过，跳过');
        return;
      }
      rows.forEach(function (row) {
        if (!row || typeof row !== 'object') return;
        var name = '', lim = null, act = null;
        Object.keys(row).forEach(function (k) {
          var v = row[k];
          if (/约束|参照|限值/.test(k)) { if (lim == null) lim = v; return; }
          if (/实际|设计/.test(k)) { if (act == null) act = v; return; }
          if (/建筑分项能耗|分项|项目|名称/.test(k)) { if (!name) name = String(v == null ? '' : v); return; }
          if (!name && typeof v === 'string' && /能耗|降低/.test(v)) name = v;
        });
        var ri = rowIdx(name);
        if (ri == null) {
          /* 模型把行名当键、数值当值（{"供暖空调系统能耗": 28.5}）时按键名认行 */
          Object.keys(row).forEach(function (k) {
            if (ri != null) return;
            var rr = rowIdx(k);
            if (rr == null) return;
            ri = rr; if (act == null) act = row[k];
          });
        }
        if (ri == null) { miss.push('能耗行对不上：' + (name || Object.keys(row).join('/'))); return; }
        if (ri === 3) {
          var rv = act != null ? act : (lim != null ? lim : (name ? row[name] : null));
          if (rv != null) rate = __app.t726Num(aiFormNum('比例', rv));
          return;
        }
        if (lim != null || act != null) data[ri] = { lim: lim, act: act };
      });
      if (!Object.keys(data).length && rate == null) return;
      var gid = __app.t728TakeTable(st), pre = __app.t728Prefix(gid);
      st.ai728File[sig] = gid;
      Object.keys(data).forEach(function (ri) {
        var d = data[ri], w = 0;
        if (d.lim != null && String(d.lim).trim() !== '' && String(ev[pre + ri + '_2_1'] || '').trim() === '') {
          ev[pre + ri + '_2_1'] = aiFormNum('负荷', d.lim); w = 1;
        }
        if (d.act != null && String(d.act).trim() !== '' && String(ev[pre + ri + '_3_1'] || '').trim() === '') {
          ev[pre + ri + '_3_1'] = aiFormNum('负荷', d.act); w = 1;
        }
        if (w) n++;
      });
      if (rate == null) {
        var pk0 = __app.t726Num(ev[__app.t728PctKey(gid)]);
        if (pk0 != null) rate = pk0;               /* 上方「建筑能耗降低幅度」已经填了就以它为准 */
      }
      if (rate == null) rate = __app.t726RateFromPair(ev, pre);
      var bk = __app.t728BldKey(gid);
      if (bname && String(ev[bk] || '').trim() === '') ev[bk] = bname.slice(0, 30);
      if (rate != null && isFinite(rate)) {
        var rw = 0;
        if (String(ev[pre + '3_3_1'] || '').trim() === '') { ev[pre + '3_3_1'] = __app.t726Fmt(rate, 1); rw = 1; }
        if (String(ev[pre + '3_2_1'] || '').trim() === '') ev[pre + '3_2_1'] = '/';
        var pk = __app.t728PctKey(gid);
        if (String(ev[pk] || '').trim() === '') { ev[pk] = __app.t726Fmt(rate, 1); rw = 1; }
        if (rw) n++;
        done.push((gid === 'main' ? '主表' : (bname || gid)) + '：降低 ' + __app.t726Fmt(rate, 1) + '%');
      }
    });
    /* 所有表（含以前导入的）取最低降幅落第 1 款 */
    var all = [];
    __app.t728Order(st).forEach(function (gid) {
      var p = __app.t728Prefix(gid), r = __app.t726Num(ev[__app.t728PctKey(gid)]);
      if (r == null) r = __app.t726Num(ev[p + '3_3_1']);
      if (r == null) {
        var ca = __app.t726Num(ev[p + '2_2_1']), cb = __app.t726Num(ev[p + '2_3_1']);
        if (ca != null && ca > 0 && cb != null) r = Math.round((1 - cb / ca) * 1000) / 10;
      }
      if (r != null) all.push(r);
    });
    st.s = st.s || [];
    if (all.length) {
      var sc8m = String(__app.t728ScoreFromRate(Math.min.apply(null, all))), cur8m = String(st.s[0] || '').trim();
      if (!cur8m || cur8m === String(st.ai728Score || '')) { st.s[0] = sc8m; st.ai728Score = sc8m; st.ql = 's'; st.q = ''; }
    }
    return { n: n, done: done, miss: miss };
  }
  /* 7.2.4 收尾：按参照值算提高比例、落第 1 款得分；负荷表算了降低幅度就落第 2 款 */
  function ai724Post(rawText) {
    var st = __app.cs('7.2.4'), ev = st.ev || (st.ev = {});
    var hot = __app.t724Climate(rawText || '') === 5;
    var ratios = [];
    function set724Score(v) {
      var cur = String(st.s && st.s[0] != null ? st.s[0] : '').trim();
      var prev1 = st.ai724Score1 != null ? st.ai724Score1 : st.ai724Score;
      if (cur && cur !== String(prev1 || '')) return;  /* 手填分不覆盖 */
      st.s = st.s || [];
      st.s[0] = String(v);
      st.ai724Score1 = String(v);
      st.ql = 's'; st.q = '';
    }
    if (hot) {
      /* 夏热冬暖：K 只判是否满足，仅 SHGC/SC 算提高比例；北向 SHGC 和其他项填「/」。 */
      var kFail = false;
      __app.T724.forEach(function (t) {
        var ref = __app.t726Num(ev['t1_' + t.r + '_8_1']);
        for (var c = 5; c <= 7; c++) {
          var a = __app.t726Num(ev['t1_' + t.r + '_' + c + '_1']);
          if (!__app.T724_SHGC_ROWS[t.r] || t.r === 17) {
            if (ref != null && a != null && __app.T724_K_ROWS[t.r] && a > ref + 1e-9) kFail = true;
            if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = '/';
            continue;
          }
          if (ref == null || a == null) {
            if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = '/';
            continue;
          }
          var p = __app.t724RatePct(t, a, ref);
          if (p == null) {
            if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = '/';
            continue;
          }
          if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = String(p);
          ratios.push(p);
        }
      });
      if (kFail) set724Score(0);
      else if (ratios.length) {
        var minH = Math.min.apply(null, ratios);
        if (minH >= 5) set724Score(Math.min(10, 5 + Math.floor(minH - 5)));
        else set724Score(0);
      }
      /* 没有任何实际 SHGC/SC 提高比例时不自动改分，空格/「/」保留原得分 */
    } else {
      for (var ri = 1; ri <= 21; ri++) {
        var ref = __app.t726Num(ev['t1_' + ri + '_8_1']);
        if (ref == null || !ref) continue;
        for (var c = 5; c <= 7; c++) {
          var a = __app.t726Num(ev['t1_' + ri + '_' + c + '_1']);
          if (a == null) continue;
          var tdef = __app.T724.filter(function (t) { return t.r === ri; })[0] || null;
          if (__app.T724_RATE_SKIP[ri]) {
            if (String(ev['t1_' + ri + '_9_1'] || '').trim() === '') ev['t1_' + ri + '_9_1'] = '/';
            continue;
          }
          var p = __app.t724RatePct(tdef, a, ref);
          if (p == null) continue;
          if (String(ev['t1_' + ri + '_9_1'] || '').trim() === '') ev['t1_' + ri + '_9_1'] = String(p);
          ratios.push(p);
        }
      }
      if (ratios.length) {
        var minR = Math.min.apply(null, ratios);
        if (minR >= 5) set724Score(Math.min(10, 5 + Math.floor(minR - 5)));
      }
    }
    var lrs = [];
    __app.t724Order(st).forEach(function (g) {
      var p = __app.t724LoadPrefix(g), r = __app.t726Num(ev[p + '3_2_2']);
      if (r == null) {
        var ca2 = __app.t726Num(ev[p + '2_2_1']), cb2 = __app.t726Num(ev[p + '2_3_1']);
        if (ca2 != null && ca2 > 0 && cb2 != null) r = Math.round((1 - cb2 / ca2) * 1000) / 10;
      }
      if (r != null) lrs.push(r);
    });
    if (lrs.length) {
      var sc7 = String(__app.t724ScoreFromRate(Math.min.apply(null, lrs))), cur7 = String(st.s[6] || '').trim();
      var prev2 = st.ai724Score2 != null ? st.ai724Score2 : st.ai724Score;
      if (!cur7 || cur7 === String(prev2 || '')) { st.s[6] = sc7; st.ai724Score2 = sc7; st.ql = 's'; st.q = ''; }
    }
  }
  /* 7.2.8 收尾：降低幅度取表里的约束值/实际值算，回填表格与「建筑能耗降低幅度」，再落第 1 款得分 */
  function ai728Post() {
    var st = __app.cs('7.2.8'), ev = st.ev || (st.ev = {});
    var rate = __app.t726Num(ev['m1_0']);
    if (rate == null) rate = __app.t726Num(ev['t2_3_3_1']);
    if (rate == null) {
      var ca = __app.t726Num(ev['t2_2_2_1']), cb = __app.t726Num(ev['t2_2_3_1']);
      if (ca == null || !ca) { ca = __app.t726Num(ev['t2_0_2_1']); cb = __app.t726Num(ev['t2_0_3_1']); }
      if (ca != null && cb != null && ca > 0) rate = Math.round((1 - cb / ca) * 1000) / 10;
    }
    if (rate == null) return;
    if (String(ev['t2_3_3_1'] || '').trim() === '') ev['t2_3_3_1'] = __app.t726Fmt(rate, 1);
    if (String(ev['t2_3_2_1'] || '').trim() === '') ev['t2_3_2_1'] = '/';
    if (String(ev['m1_0'] || '').trim() === '') ev['m1_0'] = __app.t726Fmt(rate, 1);
    st.s = st.s || [];
    if (!String(st.s[0] || '').trim() || String(st.s[0]) === String(st.ai728Score || '')) { st.s[0] = String(__app.t728ScoreFromRate(rate)); st.ai728Score = String(st.s[0]); st.ql = 's'; st.q = ''; }
  }
  /* 9.2.1 供暖空调能耗表：模型按 9.2.1 五行表输出，源值照抄 7.2.8/BESI 计算书；
     源单位是 kWh/(㎡·a) 且给了本次参评面积时乘面积折算年 kWh，没有面积只填降低幅度并判分。 */
  function aiWrite921(tables, item, rawText) {
    var st = __app.cs('9.2.1'), ev = st.ev || (st.ev = {});
    var done = [], miss = [], n = 0, srcInfo = null;
    function rawInfo() {
      if (!srcInfo) srcInfo = (__app.__RULES && __app.__RULES.parse921) ? __app.__RULES.parse921(rawText || '') : { area: null, perArea: false };
      return srcInfo;
    }
    function normUnit(s) { return String(s == null ? '' : s).replace(/\s+/g, '').replace(/／/g, '/').toLowerCase(); }
    function isAreaUnit(s) {
      var u = normUnit(s);
      return /kwh\/.*(?:㎡|m2|m²|平方米|m\^?2|m˙?2)|(?:㎡|m2|m²|平方米)\/kwh/.test(u);
    }
    var f = (item && item.fields) || {};
    var globalUnit = '', globalArea = null;
    Object.keys(f).forEach(function (k) {
      if (/(?:源单位|能耗单位)$/.test(k) && !globalUnit) globalUnit = String(f[k] == null ? '' : f[k]);
      if (/参评面积/.test(k) && globalArea == null) globalArea = aiHmNum(f[k]);
    });
    var names = ['供暖', '供冷', '风机', '总能耗'];
    function fillCell(k, val, label) {
      var sval = String(Math.round((+val) * 100) / 100);
      var cur = String(ev[k] == null ? '' : ev[k]).trim();
      if (cur !== '') {
        var cn = __app.t726Num(cur), vn = __app.t726Num(sval);
        if (cn != null && vn != null && Math.abs(cn - vn) < 0.005) return false;
        miss.push(label + ' 已有内容未覆盖（原值 ' + cur + '，新值 ' + sval + '）');
        return false;
      }
      ev[k] = sval;
      return true;
    }
    (tables || []).forEach(function (t, ti) {
      if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
      var tSrc = String(t['源单位'] || t['能耗单位'] || t['sourceUnit'] || '').trim();
      var tPlain = String(t['单位'] || '').trim();
      var area = aiHmNum(t['参评面积'] != null ? t['参评面积'] : (t['建筑面积'] != null ? t['建筑面积'] : globalArea));
      var areaFromTable = area != null;
      if (area == null && rawInfo().area != null) area = rawInfo().area;
      t.rows.forEach(function (row) {
        if (!row || typeof row !== 'object') return;
        var name = '', refV = null, actV = null, rateV = null, rowSrc = '', rowPlain = '';
        Object.keys(row).forEach(function (k) {
          var v = row[k];
          if (v == null || String(v).trim() === '') return;
          var ks = String(k).trim();
          if (/用能类别|分项|类别|项目|名称|行名/.test(ks)) {
            if (!name && aiHmNum(v) == null) name = String(v);
            return;
          }
          if (/参评面积|建筑面积/.test(ks)) {
            var av = aiHmNum(v);
            if (av != null && area == null) { area = av; areaFromTable = true; }
            return;
          }
          if (/源单位|能耗单位|sourceUnit/i.test(ks)) { if (!rowSrc) rowSrc = String(v); return; }
          if (/^单位$/.test(ks)) { if (!rowPlain) rowPlain = String(v); return; }
          if (/降低幅度|降幅|节能率|百分比|比例/.test(ks)) { var rv = aiHmNum(v); if (rv != null) rateV = rv; return; }
          if (/参照|限值|约束|基准/.test(ks)) { if (refV == null) refV = v; return; }
          if (/实际|设计|参评|本建筑/.test(ks)) { if (actV == null) actV = v; return; }
          if (!name && typeof v === 'string' && aiHmNum(v) == null && /供暖|供冷|风机|总能耗|降低/.test(v)) name = v;
        });
        var su = rowSrc || tSrc || (rowPlain && !/^kwh$/i.test(normUnit(rowPlain)) ? rowPlain : '') ||
          (tPlain && !/^kwh$/i.test(normUnit(tPlain)) ? tPlain : '') || globalUnit;
        var knownUnit = !!su;
        var perArea = knownUnit ? isAreaUnit(su) : !!rawInfo().perArea;
        var sLab = String(name || '').replace(/\s+/g, '');
        var kind = -1;
        if (/能耗降低幅度|降低幅度|降幅|节能率/.test(sLab)) kind = 4;
        else if (/总能耗|供暖空调|采暖空调|空调系统|暖通空调/.test(sLab)) kind = 3;
        else if (/供暖|采暖/.test(sLab) && !/空调/.test(sLab)) kind = 0;
        else if (/供冷|制冷/.test(sLab) && !/空调/.test(sLab)) kind = 1;
        else if (/风机|通风/.test(sLab)) kind = 2;
        if (kind < 0 && !sLab) {
          if (rateV != null) kind = 4;
          else if (actV != null || refV != null) {
            var jk = Object.keys(row).filter(function (k) { return /供暖|供冷|风机|总能耗|降低/.test(String(k)); })[0];
            if (jk) { sLab = jk.replace(/\s+/g, ''); if (/降低/.test(sLab)) kind = 4; else if (/总能耗|空调/.test(sLab)) kind = 3; else if (/供暖|采暖/.test(sLab)) kind = 0; else if (/供冷|制冷/.test(sLab)) kind = 1; else if (/风机/.test(sLab)) kind = 2; if (kind !== 4 && actV == null) actV = row[jk]; }
          }
        }
        if (kind < 0) { miss.push('能耗行对不上：' + (name || Object.keys(row).join('/'))); return; }
        if (kind === 4) {
          var rnum = rateV != null ? rateV : (actV != null ? aiHmNum(actV) : (refV != null ? aiHmNum(refV) : null));
          if (rnum == null || !isFinite(rnum)) { miss.push('能耗降低幅度缺数值'); return; }
          var w4 = 0;
          if (fillCell('t2_4_3_1', rnum, '能耗降低幅度')) w4++;
          if (String(ev['t2_4_2_1'] == null ? '' : ev['t2_4_2_1']).trim() === '') ev['t2_4_2_1'] = '/';
          if (w4) { n++; done.push('能耗降低幅度 ' + __app.t726Fmt(rnum, 2) + '%'); }
          return;
        }
        var refN = refV != null ? aiHmNum(refV) : null;
        var actN = actV != null ? aiHmNum(actV) : null;
        if ((refN == null && actN == null) || (refN != null && !isFinite(refN)) || (actN != null && !isFinite(actN))) {
          miss.push(names[kind] + '缺数值'); return;
        }
        if (perArea) {
          if (area == null) {
            miss.push(names[kind] + ' 缺本次参评面积，未折算为 kWh');
            return;
          }
          if (refN != null) refN = refN * area;
          if (actN != null) actN = actN * area;
        }
        var wr = 0, rowParts = [];
        if (refN != null && fillCell('t2_' + kind + '_2_1', refN, names[kind] + ' 参照建筑')) { wr++; rowParts.push('参照 ' + __app.t726Fmt(refN, 2)); }
        if (actN != null && fillCell('t2_' + kind + '_3_1', actN, names[kind] + ' 实际建筑')) { wr++; rowParts.push('实际 ' + __app.t726Fmt(actN, 2)); }
        if (wr) {
          n++;
          done.push(names[kind] + (perArea ? '（按参评面积折算年 kWh）' : '') + '：' + rowParts.join(' / '));
        } else if (rowParts.length) {
          /* 已有两列内容一致时静默跳过；不一致已在 fillCell 记 miss */
        }
      });
    });
    return { n: n, done: done, miss: miss };
  }
  /* 9.2.1 收尾：缺总能耗时按三分项相加；按总能耗/表内降幅重算并落分（不覆盖已有人工分） */
  function ai921Post() {
    var st = __app.cs('9.2.1'), ev = st.ev || (st.ev = {});
    function nv(k) { var v = __app.t726Num(ev[k]); return v != null && isFinite(v) ? v : null; }
    function setIfEmpty(k, s) { if (String(ev[k] == null ? '' : ev[k]).trim() === '') ev[k] = s; }
    var tr = nv('t2_3_2_1'), ta = nv('t2_3_3_1');
    if (tr == null || ta == null) {
      var r0 = nv('t2_0_2_1'), a0 = nv('t2_0_3_1'), r1 = nv('t2_1_2_1'), a1 = nv('t2_1_3_1'), r2 = nv('t2_2_2_1'), a2 = nv('t2_2_3_1');
      if (tr == null && r0 != null && r1 != null && r2 != null) { tr = Math.round((r0 + r1 + r2) * 100) / 100; setIfEmpty('t2_3_2_1', __app.t726Fmt(tr, 2)); }
      if (ta == null && a0 != null && a1 != null && a2 != null) { ta = Math.round((a0 + a1 + a2) * 100) / 100; setIfEmpty('t2_3_3_1', __app.t726Fmt(ta, 2)); }
    }
    var rate = nv('t2_4_3_1');
    if (rate == null && tr != null && tr > 0 && ta != null) rate = Math.round((1 - ta / tr) * 10000) / 100;
    if (rate == null) return;
    setIfEmpty('t2_4_3_1', __app.t726Fmt(rate, 2));
    setIfEmpty('t2_4_2_1', '/');
    var sc = (__app.__RULES && __app.__RULES.score921) ? __app.__RULES.score921(rate) : 0;
    st.s = st.s || [];
    var cur = String(st.s[0] == null ? '' : st.s[0]).trim();
    if (!cur || cur === String(st.ai921Score == null ? '' : st.ai921Score)) {
      st.s[0] = String(sc);
      st.ai921Score = String(sc);
      st.ql = 's'; st.q = '';
    }
  }
  /* 6.1.3 停车位表：机动车/无障碍限值跟设计值；电动汽车车位设计值保留原文实际数，
     总停车数已知时把按30%计算的应配下限填限值，实际数低于下限填“否”，不抬升设计值 */
  function ai613Post() {
    var st = __app.cs('6.1.3'), ev = st.ev || {};
    var total = parseFloat(ev['t8_0_2_1'] || ev['t8_0_1_1']);
    for (var r = 0; r < 3; r++) {
      if (r === 1) continue;
      var d = parseFloat(ev['t8_' + r + '_2_1']);
      if (isFinite(d)) ev['t8_' + r + '_1_1'] = String(d);
    }
    var evN = parseFloat(ev['t8_1_2_1']);
    if (isFinite(total)) {
      var need = Math.ceil(total * 0.3 - 0.000001);
      ev['t8_1_1_1'] = String(need);
      if (isFinite(evN)) {
        var ok = evN >= need;
        ev['t8_1_3_1_0'] = ok ? '√' : '';
        ev['t8_1_3_1_1'] = ok ? '' : '√';
      } else {
        ev['t8_1_3_1_0'] = ''; ev['t8_1_3_1_1'] = '';
      }
    } else if (isFinite(evN)) {
      ev['t8_1_1_1'] = String(evN);
    }
  }
  /* 7.1.2 只补设备基础空格和 SCOP：设备表只识别基础参数，不写性能系数列；
     SCOP 设计值从原文补，限值按 GB 50189-2015 表 4.2.12 用冷热源设备类型 / 冷量 / 台数加权。 */
  function ai712Post(rawText) {
    var st = __app.cs('7.1.2'), ev = st.ev || (st.ev = {});
    var ci = __app.hv712ClimIdx(String(rawText || ''));
    [15, 17].forEach(function (bi) {
      for (var ri = 1; ri <= 5; ri++) {
        var pre = 't' + bi + '_' + ri + '_';
        var idv = String(ev[pre + '0_1'] || '').trim();
        var type = String(ev[pre + '1_1'] || '').trim();
        if (!idv && !type) continue;
        ['3', '4'].forEach(function (c) {
          if (String(ev[pre + c + '_1'] || '').trim() === '') ev[pre + c + '_1'] = '/';
        });
      }
    });
    var sp = __app.hv712ScopPick(String(rawText || ''));
    if (sp && String(ev.m22_0 || '').trim() === '') ev.m22_0 = sp.v;
    if (String(ev.m22_1 || '').trim() === '') {
      var sw = 0, sl = 0;
      for (var si = 1; si <= 5; si++) {
        var st2 = String(ev['t15_' + si + '_1_1'] || '').trim();
        var sc = parseFloat(ev['t15_' + si + '_3_1']);
        var sq = parseFloat(ev['t15_' + si + '_2_1']) || 1;
        if (!st2 || !(sc > 0)) continue;
        var one = __app.hv712ScopLimit(st2, sc, ci);
        if (!one) continue;
        sw += sc * sq; sl += sc * sq * parseFloat(one);
      }
      if (sw > 0) ev.m22_1 = String(Math.round(sl / sw * 100) / 100);
    }
  }
  /* 7.2.6 表：风机/水泵的限值、耗电输热（冷）比按公式补，降低比例与第 1、2 款得分重算 */
  function ai726Post() {
    var st = __app.cs('7.2.6'), ev = st.ev || (st.ev = {});
    for (var ri = 1; ri <= 3; ri++) {
      var pre = 't8_' + ri + '_';
      if (!String(ev[pre + '0_1'] || '').trim() && !String(ev[pre + '1_1'] || '').trim()) continue;
      var p = __app.t726Num(ev[pre + '3_1']), etaT = __app.t726Num(ev[pre + '4_1']) || 0.855, etaF = __app.t726Num(ev[pre + '5_1']);
      if (String(ev[pre + '6_1'] || '').trim() === '' && p != null && etaF) ev[pre + '6_1'] = __app.t726Fmt(p / (3600 * etaT * etaF), 4);
      if (String(ev[pre + '7_1'] || '').trim() === '') {
        var fl = __app.t726FanLimit(String(ev[pre + '2_1'] || ''), String(ev[pre + '1_1'] || ''));
        if (fl) ev[pre + '7_1'] = String(fl);
      }
    }
    function calcRatio(bi, rows) {
      for (var r = 1; r <= rows; r++) {
        var pre = 't' + bi + '_' + r + '_';
        if (!String(ev[pre + '0_1'] || '').trim() && !String(ev[pre + '6_1'] || '').trim()) continue;
        var dt = __app.t726Num(ev[pre + '1_1']), A = __app.t726Num(ev[pre + '2_1']), B = __app.t726Num(ev[pre + '3_1']);
        var L = __app.t726Num(ev[pre + '4_1']), al = __app.t726Num(ev[pre + '5_1']);
        var des = __app.t726Num(ev[pre + '6_1']), lim = __app.t726Num(ev[pre + '7_1']);
        if (lim == null && A != null && B != null && al != null && L != null && dt) {
          lim = A * (B + al * L) / dt;
          ev[pre + '7_1'] = __app.t726Fmt(lim, 5);
        }
        if (bi === 13 && __app.t726Num(ev[pre + '8_1']) == null && des != null && lim) ev[pre + '8_1'] = __app.t726Fmt((lim - des) / lim * 100, 1);
      }
    }
    calcRatio(6, 1); calcRatio(13, 2);
    var reds = [];
    for (var r2 = 1; r2 <= 3; r2++) {
      var p2 = 't8_' + r2 + '_', d = __app.t726Num(ev[p2 + '6_1']), l2 = __app.t726Num(ev[p2 + '7_1']);
      if (d != null && l2) reds.push((l2 - d) / l2 * 100);
    }
    if (reds.length) ev['m9_0'] = __app.t726Fmt(Math.min.apply(null, reds), 1);
    __app.t726Recalc(ev, false);
    __app.t726Score(ev);
  }
  /* 7.2.10 收尾：水效等级归一成「1级/2级/3级」；1/2 级缺少节水器具数量时按同数量补；
     器具类型 / 采用节水器具未选时按表格补勾；按模板三档重算得分 */
  function ai7210Post() {
    var st = __app.cs('7.2.10'), ev = st ? (st.ev || (st.ev = {})) : null;
    if (!st || !ev) return;
    var c = __app.BY['7.2.10'], b = c && c.ev && c.ev[10];
    if (!b) return;
    var seq = __app.tbSeq(b, 10, st, '7.2.10').filter(function (e) { return e.key !== 'H' && e.cells && e.cells.length >= 2; });
    var rows = [], types = {}, hasAny = false;
    function rid(x) { return x.base != null ? x.base : x.key; }
    function cell(k, ci) { var v = ev['t10_' + k + '_' + ci + '_1']; return v == null ? '' : String(v).trim(); }
    function num(v) {
      var s = String(v || '').replace(/[,，\s]/g, '').replace(/[（(）)]/g, '');
      if (!s || /级|水效|效率|等级/.test(s)) return null;
      s = s.replace(/(?:套|个|只|组|件|具|台|处)$/, '');
      var m = s.match(/^(\d+(?:\.\d+)?)/);
      if (!m) return null;
      var x = parseFloat(m[1]);
      return isFinite(x) && x > 0 ? x : null;
    }
    seq.forEach(function (e) {
      var k = rid(e), name = cell(k, 0), gs = cell(k, 4), tRaw = cell(k, 1), sRaw = cell(k, 3);
      var g = __app.__RULES.m7210Grade(gs);
      if (g != null && gs !== (g + '级')) ev['t10_' + k + '_4_1'] = g + '级';
      var tq = num(tRaw), sq = num(sRaw);
      if (g != null && (g === 1 || g === 2) && sq == null && tq != null && sRaw === '') {
        ev['t10_' + k + '_3_1'] = String(tq); sq = tq;
      }
      if (!name && tq == null && sq == null && g == null && !tRaw && !sRaw) return;
      hasAny = true;
      if (name) {
        types[__app.__RULES.m7210Type(name)] = 1;
        rows.push({ name: name, total: tq, sav: sq, grade: g });
      } else if (tq != null || g != null) {
        rows.push({ name: '未命名', total: tq, sav: sq, grade: g });
      }
    });
    if (!hasAny) return;
    var hasTypeSel = false;
    for (var j = 0; j < 5; j++) if (String(ev['o5_' + j] || '').trim() !== '') hasTypeSel = true;
    if (!hasTypeSel) Object.keys(types).forEach(function (ti) { ev['o5_' + ti] = '√'; });
    if (!String(ev.o8_0 || '').trim() && !String(ev.o8_1 || '').trim()) {
      if (rows.some(function (r) { return r.grade === 1 || r.grade === 2; })) ev.o8_0 = '√';
    }
    var sc = __app.__RULES.m7210Score(rows);
    if (sc && sc.score != null) {
      st.s = st.s || [];
      st.s[0] = String(sc.score);
      st.ql = 's'; st.q = '';
    }
  }
  /* 6.2.3 按已填数据落分：住宅 6 项距离/商业（4 项 5 分、6 项 10 分），公建 5 项（3 项 5 分、5 项 10 分） */
  function ai623Score() {
    var st = __app.cs('6.2.3'), ev = st.ev || (st.ev = {}), resN = 0, pubN = 0, hasRes = false, hasPub = false;
    var evHas = function (k) { return ev[k] != null && String(ev[k]).trim() !== ''; };
    __app.P623_R.forEach(function (it) {
      var raw = ev[it.m], v = parseFloat(raw);
      if (!evHas(it.m) || !isFinite(v) || v <= 0) return;
      hasRes = true;
      if (v <= it.lim) { resN++; ev['s3826_' + it.tick] = '√'; }
      else delete ev['s3826_' + it.tick];
    });
    var shopRaw = ev['m8_0'], shop = parseFloat(shopRaw);
    if (evHas('m8_0') && isFinite(shop)) {
      hasRes = true;
      if (shop >= 3) { resN++; ev['s3826_6'] = '√'; }
      else delete ev['s3826_6'];
    }
    var kindsRaw = ev['m10_0'], kinds = parseFloat(kindsRaw);
    if (evHas('m10_0') && isFinite(kinds)) { hasPub = true; if (kinds >= 2) pubN++; }
    if (evHas('mc10_0')) { hasPub = true; pubN++; }
    var pctRaw = ev['m10_1'], pct = parseFloat(pctRaw);
    if (evHas('m10_1') && isFinite(pct)) { hasPub = true; if (pct >= 10) pubN++; }
    if (evHas('mc11_0')) { hasPub = true; pubN++; }
    if (evHas('mc11_2')) { hasPub = true; pubN++; }
    /* 没有任何可靠字段数据时不落分、不勾选适用侧，避免空结果把手选分清成 0 */
    if (!hasRes && !hasPub) return { side: '', sc: null, resN: 0, pubN: 0, hasData: false };
    var pub = hasPub;
    var sc = pub ? (pubN >= 5 ? 10 : (pubN >= 3 ? 5 : 0)) : (resN >= 6 ? 10 : (resN >= 4 ? 5 : 0));
    st.s = st.s || [];
    st.s[pub ? 2 : 0] = String(sc);
    st.ql = 's'; st.q = '';
    if (pub) { ev['mc9_0'] = '√'; delete ev['mc0_0']; }
    else { ev['mc0_0'] = '√'; delete ev['mc9_0']; }
    return { side: pub ? 'p' : 'r', sc: sc, resN: resN, pubN: pubN, hasData: true };
  }
  function aiDirectForm(id, item, name, rawText, fileKey) {
    var done = [], miss = [], n = 0;
    var fk = fileKey || __app.textHash(__app.normDocText(String(rawText || '')));
    var flds921 = item.fields || {};
    if (id === '9.2.1') {
      flds921 = Object.assign({}, flds921);
      Object.keys(flds921).forEach(function (k) { if (/参评面积|源单位|能耗单位/.test(k)) delete flds921[k]; });
    }
    var fr = aiFillForm(id, flds921);
    n += fr.n; done = done.concat(fr.done); miss = miss.concat(fr.miss);
    if (Array.isArray(item.tables) && item.tables.length) {
      if (id === '7.2.8') {
        /* 7.2.8 每张表是一栋楼：分别占表，不能把多栋楼的数据混进一张表 */
        var w8 = aiWrite728(item.tables, fk);
        n += w8.n; done = done.concat(w8.done); miss = miss.concat(w8.miss);
      } else if (id === '9.2.1') {
        var w9 = aiWrite921(item.tables, item, rawText);
        n += w9.n; done = done.concat(w9.done); miss = miss.concat(w9.miss);
      } else if (id === '8.1.4' || id === '8.2.5') {
        /* 8.1.4 / 8.2.5 的表首列是序号、第二列是类型名：按类型名定位行；8.2.5 区分绿色雨水设施表 t5 与透水铺装表 t14 */
        var hmGroups = {}, hmOrder = [];
        item.tables.forEach(function (t) {
          if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
          var tableTxt = JSON.stringify(t).slice(0, 1200);
          var tablePave = /透水铺装|植草砖|透水沥青|透水混凝土|透水地砖|透水砖/.test(tableTxt);
          t.rows.forEach(function (row) {
            if (!row || typeof row !== 'object') return;
            var bi = 9;
            if (id === '8.2.5') {
              var rowTxt = Object.keys(row).map(function (k) { return k + ' ' + String(row[k] == null ? '' : row[k]); }).join(' ');
              var isPave = /植草砖|透水沥青|透水混凝土|透水地砖|透水砖/.test(rowTxt) ||
                (/(?:其他|其它)/.test(rowTxt) && tablePave && !/雨水花园|下凹|下沉|植草沟|植被浅沟|雨水塘|雨水湿地|景观水体|多功能/.test(rowTxt));
              bi = isPave ? 14 : 5;
            }
            if (!hmGroups[bi]) { hmGroups[bi] = []; hmOrder.push(bi); }
            hmGroups[bi].push(row);
          });
        });
        hmOrder.forEach(function (bi) {
          var wr = aiWriteHmTable(id, bi, hmGroups[bi]);
          n += wr.n; done = done.concat(wr.done); miss = miss.concat(wr.miss);
        });
      } else {
      var tg = aiFormTargets(id);
      /* 一张 items 里可能混着两张表的数据（公交站/轨道站、共享/开放设施），按每一行的键名分表 */
      function scoreTable(x, row) {
        var sc0 = 0;
        Object.keys(row || {}).forEach(function (k) {
          var kn = aiFormNorm(k);
          x.headers.forEach(function (h) {
            var hn = aiFormNorm(h);
            if (kn && hn && (kn === hn || kn.indexOf(hn) >= 0 || hn.indexOf(kn) >= 0)) sc0++;
          });
        });
        return sc0;
      }
      function tableForRow(row) {
        var best = [], bestScore = 0;
        tg.tables.forEach(function (x) {
          var s0 = scoreTable(x, row);
          if (s0 > bestScore) { bestScore = s0; best = [x]; }
          else if (s0 === bestScore && s0 > 0) best.push(x);
        });
        if (!bestScore) return null;
        if (best.length === 1) return best[0];
        /* 7.1.2 两张设备表表头完全一样：多联机进电冷源表（bi17），其余进冷热源表（bi15） */
        if (id === '7.1.2') {
          var ty = '';
          Object.keys(row).forEach(function (k) { if (/设备类型/.test(k)) ty = String(row[k]); });
          var want = /多联机|VRF|VRV|变制冷剂|室外机/i.test(ty) ? 17 : 15;
          for (var i2 = 0; i2 < best.length; i2++) if (best[i2].bi === want) return best[i2];
        }
        return best[0];
      }
      item.tables.forEach(function (t, ti) {
        if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
        var tn = String((t && (t.building || t['楼栋'] || t.name)) || ('#' + ti));
        var groups = {}, order = [];
        t.rows.forEach(function (row) {
          if (!row || typeof row !== 'object') return;
          var bt = null;
          /* 7.2.4 负荷表的行名本身就是「全年采暖负荷」这类固定名称，先按行名认表；
             否则行里的「参照」会被热工表表头「参照建筑」误吸过去 */
          if (id === '7.2.4') {
            var rowTxt = Object.keys(row).map(function (k) { return k + ' ' + String(row[k] == null ? '' : row[k]); }).join(' ');
            if (/全年采暖负荷|采暖负荷|全年空调负荷|空调负荷|全年总负荷|总负荷|负荷降低幅度|负荷降低率/.test(rowTxt)) bt = { bi: 3 };
          }
          if (!bt) bt = tableForRow(row);
          if (!bt && id === '7.2.4' && /负荷|降低/.test(Object.keys(row).join(' '))) bt = { bi: 3 };
          if (!bt) { miss.push('表头对不上：' + Object.keys(row).join('/')); return; }
          if (!groups[bt.bi]) { groups[bt.bi] = { bi: bt.bi, rows: [] }; order.push(bt.bi); }
          groups[bt.bi].rows.push(row);
        });
        order.forEach(function (bi) {
          var wr;
          if ((id === '7.1.1' && bi === 4) || (id === '7.2.4' && bi === 1)) wr = aiWriteThermal(id, bi, groups[bi].rows, fk, tn);
          else if (id === '7.2.4' && bi === 3) wr = aiWriteLoad724(groups[bi].rows, fk, tn, t.building || __app.t724NameFromFile(name, rawText));
          else wr = aiWriteTableRows(id, bi, groups[bi].rows);
          n += wr.n; done = done.concat(wr.done); miss = miss.concat(wr.miss);
        });
      });
      }
    }
    if (id === '6.1.3') ai613Post();
    if (id === '7.1.1') __app.t711RecomputeSat(__app.cs('7.1.1'));
    if (id === '7.1.2') ai712Post(rawText);
    if (id === '7.2.6') ai726Post();
    if (id === '7.2.10') ai7210Post();
    if (id === '7.2.4') ai724Post(rawText);
    if (id === '7.2.8' && !(Array.isArray(item.tables) && item.tables.length)) ai728Post();
    if (id === '9.2.1') ai921Post();
    if (id === '8.1.4' || id === '8.2.5') aiHmPost(id);
    if (id === '6.2.3' && n > 0) {
      var s6 = ai623Score();
      if (s6 && s6.sc != null) done.push('落分：' + (s6.side === 'p' ? '公建' : '住宅') + ' ' + s6.sc + ' 分（公建 ' + s6.pubN + ' 项 / 住宅 ' + s6.resN + ' 项）');
    }
    /* 6.2.1 和 6.1.2 是同一份材料：6.1.2 空着时按最近站点同步过去 */
    if (id === '6.2.1') {
      var s621 = __app.cs('6.1.2'), e1 = s621.ev || (s621.ev = {});
      var e21 = __app.cs('6.2.1').ev || {};
      if (!String(e1['m3_0'] || '').trim()) {
        var d1 = parseFloat(e21['m1_0']), d2 = parseFloat(e21['m2_0']), dd = null;
        if (isFinite(d2) && (!isFinite(d1) || d2 < d1)) dd = d2;
        else if (isFinite(d1)) dd = d1;
        if (dd != null) {
          var ok5 = dd <= 500;
          e1['m3_0'] = String(dd);
          e1['o2_0'] = ok5 ? '√' : null;
          e1['o2_1'] = ok5 ? null : '√';
          if (ok5) e1['o6_1'] = '√';
          done.push('同步 6.1.2：最近站点 ' + dd + ' m' + (ok5 ? '（≤500m）' : '（>500m）'));
        }
      }
    }
    return { n: n, done: done, miss: (n && id !== '9.2.1') ? [] : miss };
  }
  /* 多段模型结果合并：只补空字段，不覆盖前面已经识别到的值 */
  function aiMergeObj(dst, src) {
    if (!src || typeof src !== 'object') return dst;
    if (!dst || typeof dst !== 'object') dst = {};
    Object.keys(src).forEach(function (k) {
      if (src[k] == null) return;
      if (dst[k] == null) dst[k] = src[k];
      else if (typeof dst[k] === 'object' && typeof src[k] === 'object') aiMergeObj(dst[k], src[k]);
    });
    return dst;
  }
  function aiStableSig(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return '[' + v.map(aiStableSig).join(',') + ']';
    if (typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + aiStableSig(v[k]); }).join(',') + '}';
    }
    return JSON.stringify(v);
  }
  function aiMergeModelItems(items) {
    var out = [], map = {};
    (items || []).forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var id = String(it.clause || '').trim();
      if (!__app.AI_ALLOWED[id]) return;
      if (!map[id]) { map[id] = { clause: id, rooms: [], rows: [], air: [], blocks: [], texts: [], thermal: null, tables: [], fields: {} }; out.push(map[id]); }
      var m = map[id];
      /* 表单类条文：模型给 {报告标签: 值}，标签对不上就退回本地规则 */
      if (it.fields && typeof it.fields === 'object') m.fields = aiMergeObj(m.fields || {}, it.fields);
      /* 表头直填的条文（目前 5.2.10）：模型给多少行就收多少行，不按固定字段名筛 */
      if (Array.isArray(it.tables)) {
        it.tables.forEach(function (t) {
          if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
          /* 分段识别时同一张表可能被相邻两段各返回一次，按行内容去重，避免重复加表 */
          var sig = aiStableSig(t.rows) + '|' + String(t.building || t.name || '') + '|' + String(t.side || '');
          var dup = m.tables.some(function (x) { return (aiStableSig(x.rows) + '|' + String(x.building || x.name || '') + '|' + String(x.side || '')) === sig; });
          if (!dup) m.tables.push(t);
        });
      }
      if (Array.isArray(it.rooms)) {
        it.rooms.forEach(function (r) {
          if (!r || typeof r.name !== 'string') return;
          var nm = __app.aiName(r.name);
          if (!nm) return;
          var old = null;
          m.rooms.forEach(function (x) { if (__app.aiName(x.name) === nm) old = x; });
          if (old) { Object.keys(r).forEach(function (k) { if (old[k] == null && r[k] != null) old[k] = r[k]; }); }
          else m.rooms.push(r);
        });
      }
      if (Array.isArray(it.rows)) {
        it.rows.forEach(function (r) {
          if (!r || typeof r !== 'object') return;
          var pos = __app.thermPos(r.position || r.pos || r.name);
          if (!pos) return;
          var cond = __app.thermCond(r.condition || r.cond) || '自然通风房间';
          var key = pos + '|' + cond, old = null;
          m.rows.forEach(function (x) { if ((__app.thermPos(x.position || x.pos || x.name)) + '|' + (__app.thermCond(x.condition || x.cond) || '自然通风房间') === key) old = x; });
          if (old) { Object.keys(r).forEach(function (k) { if (old[k] == null && r[k] != null) old[k] = r[k]; }); }
          else m.rows.push(r);
        });
      }
      if (Array.isArray(it.air)) m.air = m.air.concat(it.air);
      if (Array.isArray(it.blocks)) {
        it.blocks.forEach(function (b) {
          if (!b || typeof b !== 'object') return;
          var k = String(b.kind || b.name || '').toLowerCase();
          var kk = /res|住宅/.test(k) ? 'res' : /inner|内区/.test(k) ? 'inner'
            : /base|地下/.test(k) ? 'base' : /main|主要/.test(k) ? 'main' : '';
          if (!kk) return;
          var old = null;
          m.blocks.forEach(function (x) { if (String(x.kind || '').toLowerCase() === kk) old = x; });
          if (old) {
            Object.keys(b).forEach(function (x) {
              if (x !== 'kind' && old[x] == null && b[x] != null) old[x] = b[x];
            });
          } else {
            /* 保留模型可能返回的 a1/a2/pct 别名，不能只剩 area/total/ratio */
            var o = { kind: kk };
            Object.keys(b).forEach(function (x) { if (x !== 'kind') o[x] = b[x]; });
            m.blocks.push(o);
          }
        });
      }
      if (it.impact) m.impact = aiMergeObj(m.impact || {}, it.impact);
      if (it.thermal && typeof it.thermal === 'object') m.thermal = aiMergeObj(m.thermal || {}, it.thermal);
      /* 模型有时把 5.2.9 的两工况平铺在顶层，不套 thermal 对象，不能丢 */
      if (id === '5.2.9') {
        var topT = {};
        if (it.natural && typeof it.natural === 'object') topT.natural = it.natural;
        if (it.artificial && typeof it.artificial === 'object') topT.artificial = it.artificial;
        if (it.mixedScore != null) topT.mixedScore = it.mixedScore;
        if (Object.keys(topT).length) m.thermal = aiMergeObj(m.thermal || {}, topT);
      }
      if (it.noGw) m.noGw = true;
      if (it.noise && typeof it.noise === 'object') m.noise = aiMergeObj(m.noise || {}, it.noise);
      if (/^[rp]$/.test(it.side)) m.side = it.side;
      if (Array.isArray(it.texts)) {
        it.texts.forEach(function (x) { if (typeof x === 'string' && x.trim() && m.texts.indexOf(x.trim()) < 0) m.texts.push(x.trim()); });
      }
      if (typeof it.text === 'string' && it.text.trim() && m.texts.indexOf(it.text.trim()) < 0) m.texts.push(it.text.trim());
    });
    out.forEach(function (m) {
      m.hasFields = !!(m.fields && Object.keys(m.fields).length);
      if (!m.rooms.length && !m.rows.length && !m.air.length && !m.impact && !m.blocks.length && !m.thermal && !m.noise && !m.noGw && !m.texts.length && !m.tables.length && !m.hasFields) m.empty = true;
    });
    return out.filter(function (m) { return !m.empty; });
  }
  function aiCommitDirect(id, res, name) {
    if (!res || !res.n) return 0;
    var note = id === '5.1.6'
      ? '模型直接识别并写入 5.1.6 温湿度 / 新风量；标准值按 GB 50736 自动补，设计值缺失处填“/”，请核对'
      : id === '5.1.5'
        ? '模型直接识别并写入 5.1.5 照度与 7.2.7 功率密度；标准值/目标值按 GB/T 50034-2024 复核'
        : id === '5.1.1'
          ? '模型直接识别并写入 5.1.1 室内污染物，并同步 5.2.1 的污染物设计值与降幅勾选'
          : id === '5.1.7'
            ? '模型直接识别并写入 5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度、标准限值与是否符合要求'
            : id === '5.2.9'
              ? '模型直接识别并写入 5.2.9 自然通风 / 人工冷热源汇总与结论得分，请核对'
              : id === '5.2.8'
                ? '模型直接识别并写入 5.2.8 采光达标面积 / 总面积 / 达标比例与得分，请核对'
                : id === '5.2.10'
                  ? '模型直接识别并写入 5.2.10 通风表（住宅按房间、公建按分析区域，按表头对列），请核对'
                  : id === '9.2.1'
                    ? '模型直接识别并写入 9.2.1 供暖空调能耗表；只取供暖空调分项，按本次参评面积折算年 kWh，按 20/30/40/50/60% 落 10/15/20/25/30 分，请核对'
                    : AI_FORM_IDS.indexOf(id) >= 0
                    ? '模型按报告标签直接填 ' + id + '（表单/表格按标签对位），请核对'
                    : '模型直接识别并写入 5.1.4 构件隔声量，并同步 5.2.6 / 5.2.7 得分';
    __app.LASTIMP = {
      id: id, name: name || '文件（模型）', n: res.n, miss: res.miss || [], skipped: [], side: res.side || '',
      note: note, appendOnly: false, peek: '模型结构化识别 · 已按字段校验后直接落表'
    };
    __app.save();
    __app.renderClauseIfCurrent(id);
    __app.refreshTopNav();
    __app.toast('模型识别完成：' + id + ' 写入 ' + res.n + ' 项，请核对');
    return res.n;
  }
    return {
      AI_FORM_IDS: AI_FORM_IDS, AI_FORM_CACHE: AI_FORM_CACHE, aiFormClean: aiFormClean, aiFormNorm: aiFormNorm, aiFormTargets: aiFormTargets, aiFormSpecText: aiFormSpecText,
      aiFormPick: aiFormPick, aiFormNum: aiFormNum, aiFillForm: aiFillForm, aiWriteTableRows: aiWriteTableRows, aiHmNum: aiHmNum, aiHmTypeRow: aiHmTypeRow,
      aiWriteHmTable: aiWriteHmTable, aiHmPost: aiHmPost, aiWriteThermal: aiWriteThermal, aiWriteLoad724: aiWriteLoad724, aiWrite728: aiWrite728, ai724Post: ai724Post,
      ai728Post: ai728Post, aiWrite921: aiWrite921, ai921Post: ai921Post, ai613Post: ai613Post, ai712Post: ai712Post, ai726Post: ai726Post,
      ai7210Post: ai7210Post, ai623Score: ai623Score, aiDirectForm: aiDirectForm, aiMergeObj: aiMergeObj, aiStableSig: aiStableSig, aiMergeModelItems: aiMergeModelItems,
      aiCommitDirect: aiCommitDirect
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
