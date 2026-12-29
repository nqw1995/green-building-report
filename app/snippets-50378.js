/* GB/T 50378 条文范例库结构化套用模块（与工业标准同一套交互）。
   结构化快照、展示文本、套用/撤销逻辑从 app.js 拆出，宿主注入状态访问器与保存/渲染回调。 */
(function (root) {
  'use strict';
  root.GBSnippets50378 = function (rawEnv) {
    var env = rawEnv || {};
    var BY = env.BY || {}, ORDER = env.ORDER || [], CH = env.CH || [];
    var toast = env.toast || function () { }, save = env.save || function () { };
    var cs = env.cs || function () { return { ev: {}, s: [], att: [] }; };
    var switchDoc = env.switchDoc || function () { }, route = env.route || function () { };
    var tbSeq = env.tbSeq || function () { return []; };
    var getState = env.getState || function () { return {}; };
    var getDocs = env.getDocs || function () { return []; };
    var getActive = env.getActive || function () { return 0; };
    var parseReport = env.parseReport, parseDocxReport = env.parseDocxReport, parsePdfReport = env.parsePdfReport;
  /* 范例库分类需要区分“住宅/公共/混合/未选”，与计分用的 btWant 分开 */
  function sn503ProjectBtType(v) {
    var t = String(v == null ? '' : v).trim();
    if (!t) return '';
    var hasR = t.indexOf('住宅') >= 0 || t.indexOf('居住') >= 0 || t.indexOf('居建') >= 0;
    var hasP = /公共|公建/.test(t);
    if (hasR && hasP) return 'm';
    if (hasR) return 'r';
    if (hasP) return 'p';
    return '';
  }
  /* ================= 条文范例库（GB/T 50378-2024，与工业标准同一套交互） =================
     50378 的评价要点是结构化对象（勾选/填空/表格键值），范例库底层保存结构化快照，
     列表展示通过 displayText 转成可读文字，套用时原样还原，避免丢勾选或表格数据。 */
  var SN_EV_MARK = '@@GB50378_EV@@';
  var SN_ATT_MARK = '@@GB50378_ATT@@';

  function snClone503(x) {
    try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; }
  }
  function snEscRe503(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function snSpanSum503(cells) {
    var n = 0;
    (cells || []).forEach(function (c) { if (c) n += (c.s || 1); });
    return n;
  }
  function sn503RowArr(row) {
    row = row || [];
    return [String(row[0] == null ? '' : row[0]), String(row[1] == null ? '' : row[1]), String(row[2] == null ? '' : row[2])];
  }
  function sn503RowEmpty(row) {
    var r = sn503RowArr(row);
    return !r[0].trim() && !r[1].trim() && !r[2].trim();
  }
  function sn503RowKey(row) {
    return sn503RowArr(row).join('\u0001').replace(/[\s\u3000]+/g, '');
  }
  function sn503MeaningfulEv(ev) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return null;
    var out = {}, any = false;
    Object.keys(ev).sort().forEach(function (k) {
      var v = ev[k];
      if (v == null) return;
      if (typeof v === 'boolean') { if (v) { out[k] = true; any = true; } return; }
      if (typeof v === 'number') { if (isFinite(v)) { out[k] = v; any = true; } return; }
      if (typeof v === 'string') { if (v.trim()) { out[k] = v; any = true; } }
    });
    return any ? out : null;
  }
  function snSerialize503Ev(ev, st) {
    var o = sn503MeaningfulEv(ev);
    if (!o) return '';
    /* 保存/沉淀范例时过滤掉表格里已删除的行，避免旧值进入结构化快照后在预览里“复活”。
       新增行仅保留当前仍登记在 st.ins 里的 id（st.ins 不存在时不动，兼容外部快照）。 */
    if (st && typeof st === 'object') {
      Object.keys(o).forEach(function (k) {
        var mt = /^t(\d+)_([^_]+)_/.exec(k);
        if (!mt) return;
        var bi = +mt[1], rt = mt[2];
        if (/^\d+$/.test(rt)) {
          var del = st.del && st.del[bi];
          if (del && del[+rt]) delete o[k];
        } else if (st.ins && Object.prototype.hasOwnProperty.call(st.ins, bi)) {
          var insArr = st.ins[bi] || [];
          var kept = insArr.some(function (it) { return it && it.id === rt; });
          if (!kept) delete o[k];
        }
      });
      if (!Object.keys(o).length) return '';
    }
    return SN_EV_MARK + JSON.stringify(o);
  }
  function snSerialize503Att(att) {
    var rows = [];
    (Array.isArray(att) ? att : []).forEach(function (row) {
      if (sn503RowEmpty(row)) return;
      rows.push(sn503RowArr(row).map(function (s) { return s.trim(); }));
    });
    return rows.length ? (SN_ATT_MARK + JSON.stringify(rows)) : '';
  }
  function snParse503EvText(text) {
    var s = String(text == null ? '' : text).trim();
    if (s.indexOf(SN_EV_MARK) !== 0) return null;
    try {
      var o = JSON.parse(s.slice(SN_EV_MARK.length));
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
    } catch (e) { return null; }
  }
  function snParse503AttText(text) {
    var s = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
    if (!s) return [];
    if (s.indexOf(SN_ATT_MARK) === 0) {
      try {
        var arr = JSON.parse(s.slice(SN_ATT_MARK.length));
        if (!Array.isArray(arr)) return [];
        var out = [];
        arr.forEach(function (row) {
          if (!Array.isArray(row) || sn503RowEmpty(row)) return;
          out.push(sn503RowArr(row).map(function (x) { return x.trim(); }));
        });
        return out;
      } catch (e) { return []; }
    }
    /* 非结构化纯文本（PDF 降级切分 / 旧范例包）：按“路径 | 文件名 | 图号”拆分，缺列文本放文件名列 */
    var rows = [], seen = Object.create(null);
    s.split('\n').forEach(function (line) {
      var l = line.replace(/[ \t\u3000]+/g, ' ').trim();
      if (!l || /^【表格还原】$/.test(l)) return;
      if (/^(?:单击|点击)(?:或点击)?此处输入文字[。.]?$/.test(l) || /^点击填写$/.test(l)) return;
      var parts = l.split(/\s*[|｜]\s*/);
      var row;
      if (parts.length >= 3) row = [parts[0].trim(), parts[1].trim(), parts.slice(2).join(' | ').trim()];
      else if (parts.length === 2) row = [parts[0].trim(), parts[1].trim(), ''];
      else row = ['', l, ''];
      if (sn503RowEmpty(row)) return;
      var key = sn503RowKey(row);
      if (seen[key]) return;
      seen[key] = 1;
      rows.push(row);
    });
    return rows;
  }
  /* 判断某条结构化评价要点键属于住宅(r)/公共(p)/通用('')，用于混合项目按对应部分套用范例 */
  function sn503TableRowBt(row) {
    if (!Array.isArray(row)) return '';
    for (var i = 0; i < row.length; i++) {
      var cell = row[i];
      if (cell && (cell.bt === 'r' || cell.bt === 'p')) return cell.bt;
    }
    return '';
  }
  function sn503KeyBt(cid, key, st) {
    var c = BY[cid];
    if (!c) return '';
    var s = String(key == null ? '' : key);
    if (/^bt715_/.test(s)) return ''; /* 7.2.15 结构类型，不按建筑类型过滤 */
    var mt = /^t(\d+)_([^_]+)_/.exec(s);
    if (mt) {
      var bi = +mt[1], rt = mt[2], b = (c.ev || [])[bi];
      if (!b) return '';
      if (b.bt === 'r' || b.bt === 'p') return b.bt;
      if (/^\d+$/.test(rt)) return sn503TableRowBt((b.r || [])[+rt]);
      var insArr = (st && st.ins && Array.isArray(st.ins[bi])) ? st.ins[bi] : [];
      for (var j = 0; j < insArr.length; j++) {
        if (insArr[j] && insArr[j].id === rt) return sn503TableRowBt(insArr[j].cells);
      }
      return '';
    }
    var mb = /^(?:o|n|m|mc|bt)(\d+)(?:_|$)/.exec(s);
    if (mb) {
      var b2 = (c.ev || [])[+mb[1]];
      if (b2 && (b2.bt === 'r' || b2.bt === 'p')) return b2.bt;
    }
    return '';
  }
  function sn503FilterEvScope(cid, obj, st, scopeBt) {
    if (!scopeBt || !obj) return obj;
    var out = {};
    Object.keys(obj).forEach(function (k) {
      var kb = sn503KeyBt(cid, k, st);
      if (!kb || kb === scopeBt) out[k] = obj[k];
    });
    return out;
  }

  function sn503AttDisplay(text) {
    var s = String(text == null ? '' : text);
    if (s.indexOf(SN_ATT_MARK) !== 0) return s;
    var rows = snParse503AttText(s);
    return rows.map(function (row) {
      return row.filter(function (x) { return String(x).trim(); }).join(' | ');
    }).filter(Boolean).join('\n');
  }
  function sn503CellDisplay(ev, key, cell) {
    if (!cell) return { txt: '', has: false };
    if (cell.items && cell.items.length) {
      if (cell.parts && cell.parts.length) {
        var buf = '', cbI = 0, any = false;
        cell.parts.forEach(function (pt) {
          if (!pt) return;
          if (pt.cb) {
            var k = key + '_' + (cbI++);
            var on = !!ev[k];
            if (on) any = true;
            buf += on ? '☑' : '□';
          } else if (pt.v != null) buf += pt.v;
        });
        return { txt: buf.trim(), has: any };
      }
      var sel = [];
      cell.items.forEach(function (it, ii) {
        if (ev[key + '_' + ii]) sel.push(String(it));
      });
      return { txt: sel.length ? ('☑ ' + sel.join('、')) : '', has: !!sel.length };
    }
    if (cell.cb1) {
      var on1 = !!ev[key];
      return { txt: on1 ? '☑' : '□', has: on1 };
    }
    if (cell.parts && cell.parts.length) {
      var xi = 0, buf2 = '', any2 = false;
      cell.parts.forEach(function (pt) {
        if (!pt) return;
        if (pt.v != null) buf2 += pt.v;
        else {
          var xk = key + '_x' + (xi++);
          var xv = ev[xk];
          if (xv != null && String(xv).trim()) { buf2 += String(xv); any2 = true; }
          else buf2 += '____';
        }
      });
      return { txt: buf2.trim(), has: any2 };
    }
    if (/^选择一项[。.]?$/.test(String(cell.v || ''))) {
      var sv = ev[key];
      return { txt: sv ? String(sv) : '', has: !!sv };
    }
    if (cell.v) return { txt: String(cell.v), has: false };
    var v = ev[key];
    var txt = (v == null) ? '' : String(v).trim();
    return { txt: txt, has: !!txt };
  }
  function sn503DescribeEvKey(c, key) {
    if (/^bt715_/.test(key)) {
      var bt = ['混凝土结构', '钢结构', '混合结构'][+key.slice(6)] || '';
      return '结构类型' + (bt ? '（' + bt + '）' : '');
    }
    if (key === 't2_name') return '楼栋';
    var mo = /^o(\d+)_(\d+)$/.exec(key);
    if (mo) {
      var b0 = (c.ev || [])[+mo[1]];
      if (b0 && b0.items && b0.items[+mo[2]] != null) return String(b0.items[+mo[2]]);
    }
    var mt = /^t(\d+)_([^_]+)_(\d+)_(\d+)(?:_(.+))?$/.exec(key);
    if (mt) {
      if (/^\d+$/.test(mt[2])) return '表格' + (+mt[1] + 1) + ' 第 ' + (+mt[2] + 1) + ' 行';
      var addNo = parseInt(String(mt[2]).replace(/\D+/g, ''), 10);
      return '表格' + (+mt[1] + 1) + (isFinite(addNo) ? (' 第 ' + addNo + ' 行（新增）') : ' 新增行') + ' · 第 ' + (+mt[3] + 1) + ' 列';
    }
    if (/^n\d+$/.test(key) || /^m\d+_\d+$/.test(key)) return '文字填写';
    if (/^mc\d+_\d+$/.test(key)) return '勾选';
    return key;
  }
  function sn503FormatEv(cid, text) {
    var s = String(text == null ? '' : text);
    if (s.indexOf(SN_EV_MARK) !== 0) return s;
    var obj = snParse503EvText(s);
    if (!obj) return s;
    var c = BY[cid];
    if (!c || !c.ev) {
      return Object.keys(obj).filter(function (k) { return obj[k] !== false && obj[k] !== ''; })
        .map(function (k) { return sn503DescribeEvKey({ ev: [] }, k) + '：' + (obj[k] === true ? '√' : obj[k]); }).join('\n');
    }
    var used = Object.create(null), lines = [], lastP = '';
    function use(k) { used[k] = 1; return obj[k]; }
    (c.ev || []).forEach(function (b, bi) {
      if (!b) return;
      if (b.t === 'p') { lastP = String(b.v || ''); return; }
      if (b.t === 'opts') {
        var picked = [];
        (b.items || []).forEach(function (it, ii) {
          var ok = 'o' + bi + '_' + ii;
          if (Object.prototype.hasOwnProperty.call(obj, ok)) use(ok);
          var tk = ok + '_t';
          var tv = Object.prototype.hasOwnProperty.call(obj, tk) ? use(tk) : '';
          if (obj[ok]) {
            picked.push(String(it) + (tv ? ('：' + tv) : ''));
          } else if (/^其他/.test(String(it)) && tv) {
            picked.push(String(it) + '：' + tv);
          }
        });
        if (picked.length) {
          var q = String(b.q || lastP || '').trim();
          lines.push((q ? q + ' ' : '') + '☑ ' + picked.join('、'));
        }
      } else if (b.t === 'in') {
        var k = 'n' + bi;
        if (obj[k] != null && String(obj[k]).trim()) { use(k); lines.push(String(obj[k]).trim()); }
      } else if (b.t === 'mix') {
        var ci = 0, mi = 0, buf = '', any = false;
        (b.parts || []).forEach(function (pt) {
          if (!pt) return;
          if (pt.br) { buf += '\n'; return; }
          if (pt.v != null) { buf += pt.v; return; }
          if (pt.cb) {
            var ck = 'mc' + bi + '_' + (ci++);
            if (Object.prototype.hasOwnProperty.call(obj, ck)) use(ck);
            var on = !!obj[ck];
            if (on) any = true;
            buf += on ? '☑' : '□';
            return;
          }
          var mk = 'm' + bi + '_' + (mi++);
          if (Object.prototype.hasOwnProperty.call(obj, mk)) use(mk);
          var mv = obj[mk];
          if (mv != null && String(mv).trim()) { any = true; buf += String(mv).trim(); }
          else buf += '____';
        });
        if (any) lines.push(buf.trim());
      } else if (b.t === 'tb') {
        var ncol = snSpanSum503(b.h || []);
        var rowOut = [];
        var stView = (getState().c && typeof getState().c === 'object' && getState().c[cid]) || null;
        var seq = tbSeq(b, bi, stView, cid);
        var rowNo = 0;
        seq.forEach(function (ent) {
          if (ent.key === 'H') return;
          rowNo++;
          var cells = ent.cells || [];
          var pad = Math.max(0, ncol - snSpanSum503(cells)), pos = pad;
          var segs = [], rowAny = false;
          var rowBase = (ent.base != null ? ent.base : ent.id);
          cells.forEach(function (cell) {
            if (!cell) return;
            var sp = cell.s || 1, col = pos;
            pos += sp;
            if (cell.hid) return;
            var key = 't' + bi + '_' + rowBase + '_' + col + '_' + sp;
            var d0 = sn503CellDisplay(obj, key, cell);
            if (Object.prototype.hasOwnProperty.call(obj, key)) use(key);
            if (cell.items && cell.parts) { var cbN = 0; cell.parts.forEach(function (pt) { if (pt && pt.cb) { var kk = key + '_' + (cbN++); if (Object.prototype.hasOwnProperty.call(obj, kk)) use(kk); } }); }
            else if (cell.items) { cell.items.forEach(function (_, ii) { var kk2 = key + '_' + ii; if (Object.prototype.hasOwnProperty.call(obj, kk2)) use(kk2); }); }
            else if (cell.parts) { var xN = 0; cell.parts.forEach(function (pt) { if (pt && pt.v == null) { var kk3 = key + '_x' + (xN++); if (Object.prototype.hasOwnProperty.call(obj, kk3)) use(kk3); } }); }
            if (d0.has) rowAny = true;
            if (d0.txt) segs.push(d0.txt);
          });
          if (rowAny && segs.length) {
            var lineTxt = segs.join(' | ');
            if (ent.base == null && ent.id != null) lineTxt = '第 ' + rowNo + ' 行（新增）：' + lineTxt;
            rowOut.push(lineTxt);
          }
        });
        /* 已删除的模板行不再进入预览；兼容旧快照里当前 st 未登记的插入行，避免直接暴露 t0_a1_2_1 这类内部键名 */
        var leftByRow = {}, leftOrder = [];
        var delMap = (stView && stView.del && stView.del[bi]) || {};
        var reTb = new RegExp('^t' + bi + '_(.+?)_(\\d+)_(\\d+)(?:_(.+))?$');
        Object.keys(obj).sort().forEach(function (k) {
          if (used[k]) return;
          var mm = reTb.exec(k);
          if (!mm) return;
          var rt = mm[1];
          if (/^\d+$/.test(rt) && delMap[+rt]) { use(k); return; }
          if (!leftByRow[rt]) { leftByRow[rt] = []; leftOrder.push(rt); }
          var v0 = obj[k];
          if (v0 != null && v0 !== false && String(v0).trim() !== '') leftByRow[rt].push(v0 === true ? '√' : String(v0));
          use(k);
        });
        leftOrder.sort(function (a, b) {
          var na = parseInt(String(a).replace(/\D+/g, ''), 10), nb = parseInt(String(b).replace(/\D+/g, ''), 10);
          if (isFinite(na) && isFinite(nb) && na !== nb) return na - nb;
          return String(a).localeCompare(String(b));
        });
        leftOrder.forEach(function (rt) {
          if (!leftByRow[rt].length) return;
          rowNo++;
          var isNum = /^\d+$/.test(rt);
          rowOut.push((isNum ? ('第 ' + (parseInt(rt, 10) + 1) + ' 行') : ('第 ' + rowNo + ' 行（新增）')) + '：' + leftByRow[rt].join(' | '));
        });
        if (rowOut.length) lines.push(rowOut.join('\n'));
      }
    });
    var extra = [];
    Object.keys(obj).sort().forEach(function (k) {
      if (used[k]) return;
      var v = obj[k];
      if (v == null || v === false || (typeof v === 'string' && !v.trim())) return;
      extra.push('• ' + sn503DescribeEvKey(c, k) + '：' + (v === true ? '√' : String(v)));
    });
    if (extra.length) lines.push(extra.join('\n'));
    return lines.length ? lines.join('\n') : '（已保存的结构化评价要点为空）';
  }
  function sn503DisplayText(kind, cid, text) {
    if (kind === 'att') return sn503AttDisplay(text);
    if (kind === 'ev') return sn503FormatEv(cid, text);
    return String(text == null ? '' : text);
  }
  function sn503CleanAttSnippet(text) {
    var s = String(text == null ? '' : text);
    if (s.trim().indexOf(SN_ATT_MARK) === 0) return s.trim();
    var out = [], seen = Object.create(null);
    s.replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
      var l = line.replace(/[ \t\u3000]+/g, ' ').trim();
      if (!l) return;
      if (/^【表格还原】$/.test(l)) return;
      var k = l.replace(/[\s\u3000]+/g, '');
      if (seen[k]) return;
      seen[k] = 1;
      out.push(l);
    });
    return out.slice(0, 50).join('\n');
  }
  function sn503ReplaceProjStr(v, proj) {
    if (!proj || typeof v !== 'string') return v;
    return v.replace(/【项目名称】/g, function () { return proj; });
  }
  function sn503CleanSnippet(kind, text) {
    var s = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
    var proj = String((getState().project && getState().project.name) || '').trim();
    /* 结构化 JSON 里的占位符要在对象内部替换，不能直接对整段 JSON 做字符串替换（项目名带引号会破坏 JSON） */
    if (proj) {
      if (kind === 'ev' && s.indexOf(SN_EV_MARK) === 0) {
        var eo = snParse503EvText(s);
        if (eo) {
          var e2 = {};
          Object.keys(eo).forEach(function (k) { e2[k] = sn503ReplaceProjStr(eo[k], proj); });
          return SN_EV_MARK + JSON.stringify(e2);
        }
      } else if (kind === 'att' && s.indexOf(SN_ATT_MARK) === 0) {
        var rows = snParse503AttText(s);
        if (rows.length) {
          return SN_ATT_MARK + JSON.stringify(rows.map(function (r) {
            return r.map(function (x) { return sn503ReplaceProjStr(x, proj); });
          }));
        }
      }
    }
    if (kind === 'ev') return s;
    return sn503CleanAttSnippet(s);
  }
  function sn503MapsFromState(st0) {
    var evM = {}, attM = {};
    if (!st0) return { projectName: '', buildingType: '', ev: evM, att: attM };
    var cObj = st0.c || {};
    ORDER.forEach(function (cid) {
      var s0 = cObj[cid];
      if (!s0 || typeof s0 !== 'object') return;
      if (BY[cid] && BY[cid].preNo) return; /* 预评价阶段不参评条文不进入范例库 */
      var evTxt = snSerialize503Ev(s0.ev, s0);
      if (evTxt) evM[cid] = evTxt;
      var attTxt = snSerialize503Att(s0.att);
      if (attTxt) attM[cid] = attTxt;
    });
    return {
      projectName: String((st0.project && st0.project.name) || '').trim(),
      buildingType: sn503ProjectBtType(st0.project && st0.project.type),
      ev: evM,
      att: attM
    };
  }
  function sn503Rerender() {
    var y = window.scrollY || 0;
    try {
      route();
      window.scrollTo(0, y);
    } catch (e) { }
  }
  /* PDF 解读降级时，尝试从纯文本提取选项勾选与唯一填空，尽量不让旧版文字范例变成“套用无效”。 */
  function sn503ApplyPlainEv(cid, st, text, scopeBt) {
    var c = BY[cid], src = String(text || ''), changed = false;
    if (!c) return false;
    function setKey(k, v) { st.ev[k] = v; changed = true; }
    function blockInScope(b) {
      return !scopeBt || !b || !(b.bt === 'r' || b.bt === 'p') || b.bt === scopeBt;
    }
    (c.ev || []).forEach(function (b, bi) {
      if (!blockInScope(b)) return;
      if (b && b.t === 'opts' && b.items) {
        b.items.forEach(function (it, ii) {
          var clean = String(it).replace(/[\s\u3000]/g, '');
          if (!clean) return;
          var pat = clean.split('').map(snEscRe503).join('[\\s\\u3000]*');
          var re = new RegExp('[√☑✓]\\s*' + pat);
          if (re.test(src)) setKey('o' + bi + '_' + ii, true);
        });
      }
    });
    if (!changed) {
      var fillKeys = [];
      (c.ev || []).forEach(function (b, bi) {
        if (!b || !blockInScope(b)) return;
        if (b.t === 'in') fillKeys.push('n' + bi);
        else if (b.t === 'mix' && !(b.parts || []).some(function (x) { return x && x.cb; })) {
          var mi = 0;
          (b.parts || []).forEach(function (pt) { if (pt && pt.v == null && !pt.br) fillKeys.push('m' + bi + '_' + (mi++)); });
        }
      });
      var val = src.trim();
      if (fillKeys.length === 1 && val && val.length <= 1000) setKey(fillKeys[0], val);
    }
    return changed;
  }
  function sn503ApplyValue(cid, kind, text, mode, maxRows, opts) {
    var cdef = BY[cid];
    if (!cdef) return false;
    if (cdef.preNo) { try { toast('本条在预评价阶段不参评，不套用范例'); } catch (eT0) { } return false; }
    var st = cs(cid), cap = maxRows || 50;
    var curProjBt = sn503ProjectBtType(getState().project && getState().project.type);
    var scopeBt = (kind === 'ev' && curProjBt === 'm' && opts && (opts.bt === 'r' || opts.bt === 'p')) ? opts.bt : '';
    if (kind === 'att') {
      var rows = snParse503AttText(text);
      if (!rows.length) return false;
      var defRows = Math.max(1, cdef.mr || 6);
      if (mode === 'append') {
        var cur = (Array.isArray(st.att) ? st.att : []).map(sn503RowArr);
        var seen = Object.create(null);
        cur.forEach(function (r) { if (!sn503RowEmpty(r)) seen[sn503RowKey(r)] = 1; });
        var emptyIdx = [];
        for (var i0 = 0; i0 < cur.length; i0++) if (sn503RowEmpty(cur[i0])) emptyIdx.push(i0);
        var addedN = 0;
        rows.forEach(function (row) {
          var k = sn503RowKey(row);
          if (seen[k]) return;
          seen[k] = 1; addedN++;
          if (emptyIdx.length) cur[emptyIdx.shift()] = row;
          else cur.push(row);
        });
        if (!addedN) {
          try { toast('当前已有相同材料，未重复追加'); } catch (eT) { }
          return false;
        }
        while (cur.length < defRows) cur.push(['', '', '']);
        st.att = cur.slice(0, cap);
      } else {
        var out = rows.slice(0, cap);
        while (out.length < defRows) out.push(['', '', '']);
        st.att = out;
      }
      save();
      sn503Rerender();
      return true;
    }
    var parsed = snParse503EvText(text);
    if (parsed) {
      if (scopeBt) {
        parsed = sn503FilterEvScope(cid, parsed, st, scopeBt);
        if (!Object.keys(parsed).length) {
          try { toast('这条范例不包含' + (scopeBt === 'r' ? '住宅建筑' : '公共建筑') + '部分内容，未套用'); } catch (eTSc) { }
          return false;
        }
      }
      if (mode === 'append' && st.ev && typeof st.ev === 'object' && !Array.isArray(st.ev)) {
        /* 「追加」只填空缺/空值项，不覆盖已有的同键答案；需要覆盖请改用「替换」 */
        var addedEv = 0, sameEv = 0, keptEv = 0;
        Object.keys(parsed).forEach(function (k) {
          var curV = st.ev[k];
          var curEmpty = curV == null || curV === false || (typeof curV === 'string' && !curV.trim());
          if (curEmpty) { st.ev[k] = parsed[k]; addedEv++; return; }
          var same = false;
          try { same = JSON.stringify(curV) === JSON.stringify(parsed[k]); } catch (eCmp) { same = curV === parsed[k]; }
          if (same) sameEv++; else keptEv++;
        });
        if (!addedEv) {
          try {
            if (keptEv) toast('当前已有 ' + keptEv + ' 项评价要点答案，未覆盖；如需修改请选择「替换」');
            else if (sameEv) toast('当前已有相同的评价要点答案，未重复追加');
          } catch (eT5) { }
          return false;
        }
        save();
        sn503Rerender();
        if (keptEv) { try { toast('已追加 ' + addedEv + ' 项；' + keptEv + ' 项已有答案未覆盖（如需修改请选择「替换」）'); } catch (eT6) { } }
        return true;
      }
      if (scopeBt) {
        /* 混合项目按住宅/公建部分套用：只替换本草文对应部分，保留另一类的已填内容 */
        var nextEv = {};
        Object.keys(st.ev && typeof st.ev === 'object' && !Array.isArray(st.ev) ? st.ev : {}).forEach(function (k) {
          var kb = sn503KeyBt(cid, k, st);
          if (kb && kb !== scopeBt) nextEv[k] = st.ev[k];
        });
        Object.keys(parsed).forEach(function (k) { nextEv[k] = parsed[k]; });
        st.ev = nextEv;
      } else {
        st.ev = parsed;
      }
      save();
      sn503Rerender();
      return true;
    }
    var changed = sn503ApplyPlainEv(cid, st, text, scopeBt);
    if (changed) { save(); sn503Rerender(); return true; }
    try { toast('这条评价要点范例不是结构化内容，无法自动套用'); } catch (eT2) { }
    return false;
  }
  function sn503SnapForSnippet(cid, kind) {
    var st0 = cs(cid);
    return { doc: getDocs()[getActive()], cid: cid, kind: kind, ev: snClone503(st0.ev || {}), att: snClone503(st0.att || []) };
  }
  function sn503RestoreSnippet(snap, post) {
    if (!snap) return false;
    /* 与工业规范一致：切到别的标签后仍支持撤销，自动切回原报告标签再恢复 */
    var idx0 = getDocs().indexOf(snap.doc);
    if (idx0 < 0) { toast('原报告标签已关闭，无法撤销'); return false; }
    /* 套用后若用户又改过同一条文，不能用旧快照把后续修改一并盖掉 */
    if (post) {
      var stChk = snap.doc && snap.doc.S && snap.doc.S.c ? snap.doc.S.c[snap.cid] : null;
      var curField = snap.kind === 'att'
        ? ((stChk && Array.isArray(stChk.att)) ? stChk.att : [])
        : ((stChk && stChk.ev && typeof stChk.ev === 'object' && !Array.isArray(stChk.ev)) ? stChk.ev : {});
      var postField = snap.kind === 'att'
        ? (Array.isArray(post.att) ? post.att : [])
        : ((post.ev && typeof post.ev === 'object') ? post.ev : {});
      var same = false;
      try { same = JSON.stringify(curField) === JSON.stringify(postField); } catch (eCmp) { same = false; }
      if (!same) { toast('之后已有其他修改，无法撤销'); return false; }
    }
    if (idx0 !== getActive()) switchDoc(idx0);
    var st0 = cs(snap.cid);
    if (snap.kind === 'att') st0.att = snClone503(snap.att || []);
    else st0.ev = snClone503(snap.ev || {});
    save();
    sn503Rerender();
    return true;
  }
  return {
    sn503ProjectBtType: sn503ProjectBtType,
    SN_EV_MARK: SN_EV_MARK,
    SN_ATT_MARK: SN_ATT_MARK,
    snClone503: snClone503,
    snEscRe503: snEscRe503,
    snSpanSum503: snSpanSum503,
    sn503RowArr: sn503RowArr,
    sn503RowEmpty: sn503RowEmpty,
    sn503RowKey: sn503RowKey,
    sn503MeaningfulEv: sn503MeaningfulEv,
    snSerialize503Ev: snSerialize503Ev,
    snSerialize503Att: snSerialize503Att,
    snParse503EvText: snParse503EvText,
    snParse503AttText: snParse503AttText,
    sn503TableRowBt: sn503TableRowBt,
    sn503KeyBt: sn503KeyBt,
    sn503FilterEvScope: sn503FilterEvScope,
    sn503AttDisplay: sn503AttDisplay,
    sn503CellDisplay: sn503CellDisplay,
    sn503DescribeEvKey: sn503DescribeEvKey,
    sn503FormatEv: sn503FormatEv,
    sn503DisplayText: sn503DisplayText,
    sn503CleanAttSnippet: sn503CleanAttSnippet,
    sn503ReplaceProjStr: sn503ReplaceProjStr,
    sn503CleanSnippet: sn503CleanSnippet,
    sn503MapsFromState: sn503MapsFromState,
    sn503Rerender: sn503Rerender,
    sn503ApplyPlainEv: sn503ApplyPlainEv,
    sn503ApplyValue: sn503ApplyValue,
    sn503SnapForSnippet: sn503SnapForSnippet,
    sn503RestoreSnippet: sn503RestoreSnippet
  };
  };
})(typeof window !== 'undefined' ? window : globalThis);
