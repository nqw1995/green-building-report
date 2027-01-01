/* GB/T 50878-2013 工业自评估：计分、状态序列化、Word 模板填充与回读（纯函数，可在浏览器与 Node 测试中共用） */
(function (root) {
  'use strict';
  var STD_ID = 'gb50878-2013';
  var W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  /* 计分/状态拆分到 ind-score.js / ind-state.js；本文件保留报告填充与回读解析 */
  var SC = root.GBIndScore || (typeof require !== 'undefined' ? require('./ind-score.js') : null);
  var ST = root.GBIndState || (typeof require !== 'undefined' ? require('./ind-state.js') : null);
  if (!SC || !ST) throw new Error('GB/T 50878 报告引擎缺少计分/状态模块');
  var num = SC.num, round = SC.round, levelRank = SC.levelRank, levelStars = SC.levelStars, canonicalLevel = SC.canonicalLevel;
  var LEVEL_BY_RANK = SC.LEVEL_BY_RANK;
  var fmt1 = SC.fmt1, fmtScore = SC.fmtScore, readDocxScore = SC.readDocxScore;
  var clauseChosen = SC.clauseChosen, clauseValue = SC.clauseValue, clauseNum = SC.clauseNum, chapterStat = SC.chapterStat, totals = SC.totals;
  var emptyState = ST.emptyState, normalizeState = ST.normalizeState, csOf = ST.csOf, serializeState = ST.serializeState, parseGbr = ST.parseGbr;

  /* ---------- 工业建筑绿色专篇（设计阶段）数据：按工业自评估内容汇总 ---------- */
  function zhuangpianMaterials(raw) {
    var lines = String(raw == null ? '' : raw).replace(/\r/g, '').split('\n'), out = [];
    for (var i = 0; i < lines.length; i++) {
      var s = String(lines[i] || '').replace(/^\s*\d+(?:\.\d+)*[\s、.．]+/, '').trim();
      if (!s) continue;
      out.push(s);
    }
    return out;
  }
  function buildShenzhenData(state, data) {
    data = data || root.GB_DATA;
    state = normalizeState(state, data);
    var T = totals(state, data);
    /* 导出等级一律以软件里「项目自评等级」（project.level）为准；
       按当前数据算出的等级只用于界面/导出前检查提示，不自动覆盖用户选择。 */
    var declaredLevel = canonicalLevel(state.project.level || '');
    var starText = levelStars(declaredLevel);
    var targetRank = levelRank(declaredLevel);
    var chapters = {};
    ['4', '5', '6', '7', '8', '9', '10'].forEach(function (ch) {
      chapters[ch] = {
        earned: round(T.chSelf[ch] || 0, 3),
        designNA: round(T.chDesignNA[ch] || 0, 3),
        projectNA: round(T.chProjectNA[ch] || 0, 3)
      };
    });
    var clauses = {};
    data.clauses.forEach(function (c) {
      if (!c || c.type === 'basic') return;
      var o = (state.c && state.c[c.id]) || {};
      var measure = String(o.ev == null ? '' : o.ev).replace(/\r/g, '').trim();
      var mats = zhuangpianMaterials(o.att);
      if (!measure && !mats.length) return;
      clauses[c.id] = { measure: measure, materials: mats };
    });
    return {
      project: {
        name: String(state.project.name || '').trim(),
        targetRank: targetRank,
        starText: starText
      },
      chapters: chapters,
      summary: {
        earned: round(T.earned, 3), designNA: round(T.designNA, 3), projectNA: round(T.projectNA, 3),
        converted: T.converted, tech: T.tech, total: T.total, starText: starText
      },
      clauses: clauses
    };
  }

  /* ---------- 导出：按模板单元格序号生成 fills ---------- */
  function buildFills(state, data) {
    data = data || root.GB_DATA;
    state = normalizeState(state, data);
    var loc = (data.meta && data.meta.loc) || {};
    var T = totals(state, data);
    /* 封面、表 1 星级取软件里的项目自评等级 project.level，与 GB/T 50378 导出口径一致 */
    var starText = levelStars(canonicalLevel(state.project.level || ''));
    var fills = [];
    function txt(l, v) { if (l != null) fills.push({ t: 'text', l: l, v: String(v == null ? '' : v) }); }
    /* 长文本/占位格整体重写：模板里“单击此处输入…”常被拆成多个 run 或带 sdt 编号段，
       只改第一段文字会把占位残留在导出件里；cellAll 保留单元格格式并整格写入 */
    function longText(l, v, opts) {
      if (l == null) return;
      var item = { t: 'cellAll', l: l, v: String(v == null ? '' : v), keepPPr: true };
      if (opts && opts.firstLine) item.firstLine = true;
      if (opts && opts.splitLines) item.splitLines = true;
      fills.push(item);
    }
    /* 实际提交材料：序号可编辑（attNos 与行对齐，缺省按行号 1、2、3…）。
       按模板单元格内原有预留段逐行导出（空行也保留模板序号），不再跳过空行或整格压成一段；
       行数取 att 行数 / attCount / attNos 的最大值，超出模板预留行时由引擎克隆模板段继续填。 */
    function attSerial(nos, i) {
      var v = Array.isArray(nos) ? nos[i] : '';
      v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
      return v || String(i + 1);
    }
    function attExportRows(obj) {
      obj = obj || {};
      var lines = String(obj.att == null ? '' : obj.att).replace(/\r/g, '').split('\n');
      var n = Math.max(lines.length, parseInt(obj.attCount, 10) || 0, Array.isArray(obj.attNos) ? obj.attNos.length : 0);
      var out = [];
      for (var i = 0; i < n; i++) {
        var s = String(lines[i] == null ? '' : lines[i]).trim();
        out.push(attSerial(obj.attNos, i) + (s ? ' ' + s : ''));
      }
      return out;
    }
    function attCell(l, obj) {
      if (l == null) return;
      fills.push({ t: 'cellAttRows', l: l, rows: attExportRows(obj) });
    }
    var cover = loc.cover || {};
    longText(cover.name, state.project.name || '');
    longText(cover.builder, state.project.builder || '');
    longText(cover.partner, state.project.partner || '');
    if (loc.starPara && loc.starPara.old) fills.push({ t: 'paraByText', old: loc.starPara.old, v: '自评星级：' + starText });
    if (loc.t1TitlePara && loc.t1TitlePara.old) {
      var projNm = String(state.project.name || '').trim();
      fills.push({ t: 'paraByText', old: loc.t1TitlePara.old, v: '表1  ' + (projNm ? projNm + '  ' : '') + '项目规划设计阶段得分情况' });
    }
    var t1 = loc.t1 || {};
    ['4', '5', '6', '7', '8', '9', '10'].forEach(function (ch) {
      if (t1.chSelf && t1.chSelf[ch] != null) txt(t1.chSelf[ch], fmt1(T.chSelf[ch] || 0));
      /* 表 1 中第 6、9 章设计阶段不参评格和第 4、6、8、9、10 章项目情况不参评格为灰底不可填格，保持空白不写 0 */
      if (t1.chDesignNA && t1.chDesignNA[ch] != null && ch !== '6' && ch !== '9') txt(t1.chDesignNA[ch], fmt1(T.chDesignNA[ch] || 0));
      if (t1.chProjectNA && t1.chProjectNA[ch] != null && (ch === '5' || ch === '7')) txt(t1.chProjectNA[ch], fmt1(T.chProjectNA[ch] || 0));
    });
    if (t1.selfTotal != null) txt(t1.selfTotal, fmt1(T.earned));
    /* 表 1 最右列“设计阶段/项目情况不参评分”两行纵向合并（designNATotal 为主格、projectNATotal 为合并续格），主格写两项合计 */
    if (t1.designNATotal != null) txt(t1.designNATotal, fmt1(round(T.designNA + T.projectNA, 3)));
    if (t1.converted != null) txt(t1.converted, fmt1(T.converted));
    if (t1.tech != null) txt(t1.tech, fmt1(T.tech));
    if (t1.total != null) txt(t1.total, fmt1(T.total));
    if (t1.star != null) txt(t1.star, starText);
    if (state.project.sceneImg && t1.img != null) {
      fills.push({ t: 'img', l: t1.img, data: state.project.sceneImg, maxW: 15, maxH: 9 });
    }
    /* 第 3 章基本规定：共用评价要点与实际提交材料 */
    if (loc.basic) {
      if (loc.basic.ev != null) longText(loc.basic.ev, state.basic.ev || '', { splitLines: true });
      if (loc.basic.att != null) attCell(loc.basic.att, state.basic);
    }
    var ovT = loc.ovTotal || {};
    ['4', '5', '6', '7', '8', '9', '10', '11'].forEach(function (ch) {
      if (ovT[ch] != null) txt(ovT[ch], ch === '11' ? fmt1(T.tech) : fmt1(T.chEarned[ch] || 0));
    });
    data.clauses.forEach(function (c) {
      if (c.type === 'basic') return; /* 基本规定共用 63/64 格，已在上面写入，避免重复操作产生覆盖冲突 */
      var l = (loc.clauses && loc.clauses[c.id]) || {};
      var st = state.c[c.id] || {};
      var v = clauseValue(c, state);
      /* 必达分条文尚未选择得分时导出为“待确认”，不写成 0，回读后仍保持待确认状态；
         普通可选条文未选择得分时导出空白，避免 Word 往返把空白评分项回读成明确 0 分 */
      var chosen = clauseChosen(c, state);
      var pendingReq = c.required != null && !c.preNo && !chosen;
      var blankOpt = !chosen && !c.preNo && c.required == null;
      var scoreTxt = pendingReq ? '待确认' : (blankOpt ? '' : (v === '○' ? '○' : fmtScore(c, v)));
      if (l.ov != null) txt(l.ov, v === '—' ? '—' : scoreTxt);
      if (l.score != null && !c.preNo) txt(l.score, scoreTxt);
      if (l.ev != null) longText(l.ev, st.ev || '', { splitLines: true });
      if (l.att != null) attCell(l.att, st);
    });
    return fills;
  }

  /* ---------- 自定义模板通用填充用的语义数据（与内置模板单元格位置无关） ---------- */
  function buildSemantic(state, data, kind) {
    data = data || root.GB_DATA;
    state = normalizeState(state, data);
    var T = totals(state, data);
    var P = state.project || {};
    /* 自定义模板的最终等级同样只取软件里的项目自评等级 project.level，不由核算结果覆盖 */
    var declaredLevel = canonicalLevel(P.level || '');
    var starLabel = declaredLevel || '';
    var chapters = {};
    ['4', '5', '6', '7', '8', '9', '10', '11'].forEach(function (ch) {
      chapters[ch] = round(T.chEarned[ch] || 0, 3);
    });
    var b = state.basic || {};
    var basicMeasure = String(b.ev == null ? '' : b.ev).replace(/\r/g, '').trim();
    var basicMaterials = zhuangpianMaterials(b.att);
    var clauses = {};
    data.clauses.forEach(function (c) {
      if (!c || !c.id) return;
      var row = { id: c.id, title: String(c.title || '').replace(/\s+/g, ' ').trim(), chapter: String(c.ch == null ? '' : c.ch) };
      if (c.type === 'basic') {
        row.kind = 'score'; row.type = 'basic'; row.preNo = false; row.status = '';
        row.score = '';
        row.measure = basicMeasure;
        row.materials = basicMaterials.slice();
        clauses[c.id] = row;
        return;
      }
      var st = (state.c && state.c[c.id]) || {};
      row.type = c.type || 'score';
      row.kind = c.preNo ? 'preNo' : (c.type === 'bonus' ? 'bonus' : 'score');
      row.preNo = !!c.preNo;
      row.status = '';
      if (c.preNo) {
        row.score = '';
      } else if (!clauseChosen(c, state)) {
        row.score = c.required != null ? '待确认' : '';
      } else if (st.na && c.optionalNA) {
        row.score = '○';
      } else {
        row.score = fmtScore(c, clauseValue(c, state));
      }
      row.measure = String(st.ev == null ? '' : st.ev).replace(/\r/g, '').trim();
      row.materials = zhuangpianMaterials(st.att);
      clauses[c.id] = row;
    });
    var stage = (kind === 'shenzhen' ? '设计阶段' : String((data.meta && data.meta.stage) || '设计阶段'));
    return {
      project: {
        name: String(P.name || '').trim(),
        builder: String(P.builder || '').trim(),
        partners: String(P.partner || '').trim(),
        type: '工业建筑',
        level: starLabel,
        stage: stage
      },
      summary: { q: T.total, starLabel: starLabel, finalStar: levelRank(starLabel), stage: stage },
      chapters: chapters,
      clauses: clauses
    };
  }

  /* ---------- Word 回读 ---------- */
  function domText(node) {
    if (!node) return '';
    var ps = node.getElementsByTagNameNS(W_NS, 'p'), out = [];
    for (var i = 0; i < ps.length; i++) {
      /* 段内 <w:br/> 表示换行（cellAll 导出多行材料就是这种结构），按行拆开，不能把各行黏成一行 */
      var els = ps[i].getElementsByTagName('*'), raw = '';
      for (var j = 0; j < els.length; j++) {
        var ln = els[j].localName || String(els[j].nodeName || '').replace(/^.*:/, '');
        if (ln === 't') raw += els[j].textContent || '';
        else if (ln === 'br' || ln === 'cr') raw += '\n';
        else if (ln === 'tab') raw += ' ';
      }
      var lines = raw.replace(/\r/g, '').split('\n');
      for (var li = 0; li < lines.length; li++) {
        var s = lines[li].replace(/[ \t\u00a0]+/g, ' ').trim();
        if (s) out.push(s);
      }
    }
    if (!out.length) {
      var ts2 = node.getElementsByTagNameNS(W_NS, 't');
      for (var k = 0; k < ts2.length; k++) out.push(String(ts2[k].textContent || '').trim());
    }
    return out.join('\n').trim();
  }
  function childCells(tr) {
    var out = [];
    function addFrom(container, inherited) {
      var chs = container.childNodes || [];
      for (var i = 0; i < chs.length; i++) {
        var ch = chs[i];
        if (ch.nodeType !== 1) continue;
        var ln = ch.localName || String(ch.nodeName || '').replace(/^.*:/, '');
        if (ln === 'tc') out.push(ch);
        else if (ln === 'sdt') {
          var sc = null, kids = ch.childNodes || [];
          for (var j = 0; j < kids.length; j++) {
            if (kids[j].nodeType === 1 && (kids[j].localName || '') === 'sdtContent') { sc = kids[j]; break; }
          }
          if (sc) addFrom(sc, inherited);
        }
      }
    }
    addFrom(tr);
    return out;
  }
  function childRows(tbl) {
    var out = [];
    function addFrom(container) {
      var chs = container.childNodes || [];
      for (var i = 0; i < chs.length; i++) {
        var ch = chs[i];
        if (ch.nodeType !== 1) continue;
        var ln = ch.localName || String(ch.nodeName || '').replace(/^.*:/, '');
        if (ln === 'tr') out.push(ch);
        else if (ln === 'sdt') {
          var kids = ch.childNodes || [];
          for (var j = 0; j < kids.length; j++) {
            if (kids[j].nodeType === 1 && (kids[j].localName || '') === 'sdtContent') addFrom(kids[j]);
          }
        }
      }
    }
    addFrom(tbl);
    return out;
  }
  function tableMatrix(tbl) {
    var trs = childRows(tbl), rows = [];
    for (var i = 0; i < trs.length; i++) {
      var cs = childCells(trs[i]), row = [];
      for (var j = 0; j < cs.length; j++) row.push({ t: domText(cs[j]), node: cs[j] });
      rows.push(row);
    }
    return rows;
  }
  function blocksOfDoc(doc) {
    var body = doc.getElementsByTagNameNS(W_NS, 'body')[0] || doc.documentElement;
    var out = [];
    function walk(container) {
      var chs = container.childNodes || [];
      for (var i = 0; i < chs.length; i++) {
        var ch = chs[i];
        if (ch.nodeType !== 1) continue;
        var ln = ch.localName || String(ch.nodeName || '').replace(/^.*:/, '');
        if (ln === 'p') {
          var ts = ch.getElementsByTagNameNS(W_NS, 't'), s = '';
          for (var j = 0; j < ts.length; j++) s += ts[j].textContent || '';
          s = s.replace(/\s+/g, ' ').trim();
          if (s) out.push({ k: 'p', t: s });
        } else if (ln === 'tbl') {
          out.push({ k: 't', rows: tableMatrix(ch) });
        } else if (ln === 'sdt') {
          var kids = ch.childNodes || [];
          for (var k = 0; k < kids.length; k++) {
            if (kids[k].nodeType === 1 && (kids[k].localName || '') === 'sdtContent') walk(kids[k]);
          }
        }
      }
    }
    walk(body);
    return out;
  }
  function docLines(s) {
    return String(s || '').replace(/\r/g, '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function isPlaceholderLine(l) {
    var t = String(l || '').trim();
    if (/^\d+\s*单击此处(?:输入文字|粘贴图片|输入名称)[。.]?$/.test(t)) return true;
    var rest = t.replace(/^\d{1,3}[.、．]?\s*/, '')
      .replace(/(?:单击|点击)(?:或点击)?此处(?:输入文字|粘贴图片|输入名称)[。.]?/g, '').trim();
    return !!t && !rest;
  }
  /* 普通字段原样保留用户文字（项目名、评价要点可能以“2025 …”“1 …”开头），只剔除模板占位行 */
  function cleanPlaceholder(s) {
    var out = [];
    docLines(s).forEach(function (l) { if (!isPlaceholderLine(l)) out.push(l); });
    return out.join('\n');
  }
  /* 实际提交材料导出为“序号 内容”；回读时按行剥离序号：
     与序号行序一致的默认编号（1、2、3…）直接还原为纯内容，其余自定义编号存入 attNos 对齐对应行，
     同时避免把“2025 年检测报告”这类以年份开头的内容误当序号。 */
  var ATT_UNIT_HEAD_RE = /^(?:kV|kW|MW|MVA|kVA|Hz|mm|cm|km|㎡|m²|m³|m2|m3|kg|dB|℃|%|万|亿|千|百|年|月|日|层|栋|套|台|个|[VAmthL](?![A-Za-z]))/i;
  /* 实际提交材料编号：支持纯数字、数字分节及 A1 / B2 / A-1 / A1-2 等字母数字自定义编号 */
  var ATT_NO_RE = /^((?:[A-Za-z][.．\-]?\d{1,3}(?:[.．\-]\d{1,2})*|\d{1,3}(?:[.．\-]\d{1,2})*|[一二三四五六七八九十]{1,3}))([.、．])?\s+(.+)$/;
  function attGradeHead(n, rest) {
    if (/^[A-Za-z]\d{1,3}$/.test(n) && /^级(?:防火|耐火|保温|装修|材料|$|\s)/.test(rest)) return true;
    if (/^C\d{2,3}$/i.test(n) && /^(?:混凝土|砼)/.test(rest)) return true;
    if (/^Q\d{3}$/i.test(n) && /^(?:钢材|钢筋|钢板|型钢)/.test(rest)) return true;
    return false;
  }
  function attNoMatch(l) {
    var m = ATT_NO_RE.exec(String(l || '').trim());
    if (!m) return null;
    var n = m[1], sep = m[2] || '', rest = m[3].trim();
    if (!sep && /^\d+$/.test(n) && ATT_UNIT_HEAD_RE.test(rest)) return null;
    if (!sep && attGradeHead(n, rest)) return null;
    return { n: n, sep: sep, rest: rest };
  }
  /* 材料清单里带序号的新条目（如“2 环境影响评价报告书（表）及批复”“A1 环评批复”），
     不能当成上一条的折行拼在一起；无分隔符的“10 kV…”等数量单位行和“B1 级…”等级正文不算序号。 */
  function isNumberedAttItem(l) {
    return !!attNoMatch(l);
  }
  function parseAttCell(s) {
    var out = [], nos = [], custom = false, lineNo = 0;
    docLines(s).forEach(function (l) {
      if (isPlaceholderLine(l)) return;
      /* 模板预留的空白材料行导出为仅有序号（如“4”），回读时不能当成一条名为“4”的材料 */
      if (/^(?:[A-Za-z][.．\-]?\d{1,3}(?:[.．\-]\d{1,2})*|\d{1,3}(?:[.．\-]\d{1,2})*|[一二三四五六七八九十]{1,3})[.、．]?$/.test(l)) return;
      lineNo++;
      var no = '';
      var m = attNoMatch(l);
      if (m) {
        var n = m.n, rest = m.rest;
        var isDefault = !/[.．\-A-Za-z]/.test(n) && parseInt(n, 10) === lineNo;
        if (isDefault) l = rest;
        else if (rest) { no = n; l = rest; }
      }
      if (!l) return;
      var idx = out.length;
      out.push(l);
      if (no && no !== String(idx + 1)) { nos[idx] = no; custom = true; }
      else if (custom) { nos[idx] = no || String(idx + 1); }
    });
    if (custom) {
      for (var i = 0; i < out.length; i++) if (!nos[i]) nos[i] = String(i + 1);
      return { text: out.join('\n'), nos: nos };
    }
    return { text: out.join('\n'), nos: null };
  }
  function parseDocxXml(xml, data) {
    data = data || root.GB_DATA;
    if (typeof DOMParser === 'undefined') return { ok: false, error: '缺少 XML 解析环境' };
    var doc;
    try { doc = new DOMParser().parseFromString(String(xml || ''), 'application/xml'); }
    catch (e) { return { ok: false, error: 'Word 文档正文解析失败' }; }
    if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) return { ok: false, error: 'Word 文档正文不是有效的 XML' };
    var blocks = blocksOfDoc(doc);
    var plain = blocks.map(function (b) { return b.k === 'p' ? b.t : ''; }).join('\n') + '\n' + blocks.filter(function (b) { return b.k === 't'; }).map(function (b) {
      return b.rows.map(function (r) { return r.map(function (c) { return c.t; }).join(' '); }).join('\n');
    }).join('\n');
    var head = plain.slice(0, 30000);
    var hit508 = /GB\s*\/?\s*T\s*50878|50878\s*[—\-–]\s*2013|绿色工业建筑评价标准|绿色工业建筑/.test(head) || /绿色工业建筑评价标准|GB\s*\/?\s*T\s*50878/.test(plain);
    var hit503 = /GB\s*\/?\s*T\s*50378|50378\s*[—\-–]\s*2019|绿色建筑评价标准/.test(plain);
    if (!hit508 && hit503) return { ok: false, error: '这份 Word 报告属于 GB/T 50378 绿色建筑评价标准，不是绿色工业建筑自评估报告，无法按 GB/T 50878 回读' };
    var state = emptyState(), warnings = [];
    if (!hit508) warnings.push('未在报告中找到 GB/T 50878 的标准标识，已按当前工业规范模板结构尝试解析');
    var cByRaw = {};
    /* 1) 封面表 */
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.k !== 't') continue;
      var flat = b.rows.map(function (r) { return r.map(function (c) { return c.t; }); });
      var joined = flat.map(function (r) { return r.join('|'); }).join('\n');
      if (joined.indexOf('申报项目名称') >= 0 && (joined.indexOf('申报单位名称') >= 0 || joined.indexOf('建设单位名称') >= 0)) {
        b.rows.forEach(function (r) {
          for (var ci = 0; ci + 1 < r.length; ci++) {
            var lab = r[ci].t.replace(/\s+/g, '');
            if (/^(?:申报项目名称|项目名称)[:：]?$/.test(lab)) state.project.name = cleanPlaceholder(r[ci + 1].t);
            else if (/^(?:申报单位名称|建设单位名称)[:：]?$/.test(lab)) state.project.builder = cleanPlaceholder(r[ci + 1].t);
            else if (/^参与单位名称[:：]?$/.test(lab)) state.project.partner = cleanPlaceholder(r[ci + 1].t);
          }
        });
        break;
      }
    }
    /* 2) 总览表 + 章节总览表 */
    var ovScores = {};
    blocks.forEach(function (b) {
      if (b.k !== 't' || !b.rows.length) return;
      var head = b.rows[0].map(function (c) { return c.t.replace(/\s+/g, ''); });
      var isChOv = head.indexOf('编号') >= 0 && head.indexOf('必达分') >= 0 && head.indexOf('自评得分') >= 0;
      var isT1 = head.indexOf('章节') >= 0 && b.rows.some(function (r) { return r.some(function (c) { return /共100分/.test(c.t); }); });
      if (isChOv) {
        b.rows.slice(1).forEach(function (r) {
          var cid = '';
          for (var q = 0; q < r.length; q++) if (/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(r[q].t.trim())) { cid = r[q].t.trim(); break; }
          if (!cid) return;
          var last = r[r.length - 1] ? r[r.length - 1].t.trim() : '';
          if (last) ovScores[cid] = last;
        });
      }
      if (isT1) {
        /* 表 1 的折算后/总得分/星级仅用于核对，不直接覆盖明细分数 */
        b.rows.forEach(function (r) {
          var l0 = (r[0] && r[0].t || '').replace(/\s+/g, '');
          if (l0.indexOf('项目总得分') >= 0 && r.length > 3 && r[3]) cByRaw.star = r[3].t.trim();
        });
      }
    });
    /* 3) 正文逐条：评价要点 / 得分 / 实际提交材料 */
    var cur = null, mode = '', dBy = {};
    data.clauses.forEach(function (c) { dBy[c.id] = c; });
    blocks.forEach(function (b) {
      if (b.k === 'p') {
        var t = b.t.replace(/\s+/g, ' ').trim();
        var m = /^(\d{1,2}\.\d{1,2}\.\d{1,2})\.?\s+/.exec(t);
        if (m && dBy[m[1]]) {
          var id = m[1];
          if (id.indexOf('3.1.') === 0) cur = 'BASIC'; else cur = id;
          mode = '';
          return;
        }
        if (/^3\s*基本规定$/.test(t) || /^基本规定$/.test(t)) { cur = 'BASIC'; mode = ''; return; }
        if (/^[1]\s*评价要点/.test(t)) { mode = 'ev'; return; }
        if (/^[2]\s*得分情况/.test(t)) { mode = 'score'; return; }
        if (/^[34][\s.、．]*实际提交材料/.test(t)) { mode = 'att'; return; }
        if (/^\d{1,2}\.\d{1,2}\s+\S/.test(t) || /^\d{1,2}\s{2,}\S/.test(t)) { mode = ''; return; }
        return;
      }
      if (!b.rows.length) return;
      if (mode === 'ev' && b.rows.length === 1 && b.rows[0].length === 1) {
        var ev = cleanPlaceholder(b.rows[0][0].t);
        if (cur === 'BASIC') state.basic.ev = ev;
        else if (cur && ev) csOf(state, cur).ev = ev;
        mode = '';
        return;
      }
      if (mode === 'att' && b.rows.length === 1 && b.rows[0].length === 1) {
        var attRes = parseAttCell(b.rows[0][0].t);
        var att = attRes.text;
        if (cur === 'BASIC') {
          state.basic.att = att;
          if (attRes.nos) state.basic.attNos = attRes.nos;
        } else if (cur && att) {
          var ca = csOf(state, cur);
          ca.att = att;
          if (attRes.nos) ca.attNos = attRes.nos;
        }
        mode = '';
        return;
      }
      if (mode === 'score') {
        var head = b.rows[0].map(function (c) { return c.t.replace(/\s+/g, ''); });
        if (head.indexOf('评价内容') >= 0 && b.rows.length >= 2) {
          var lastRow = b.rows[b.rows.length - 1];
          var sv = (lastRow[lastRow.length - 1] ? lastRow[lastRow.length - 1].t : '').trim();
          if (cur && cur !== 'BASIC' && sv) {
            var c = dBy[cur];
            var o = csOf(state, cur);
            if (!c || c.preNo) { /* 设计阶段不参评 */ }
            else if (/^[○oO]$/.test(sv)) {
              if (c.optionalNA) { o.na = true; o.score = 0; }
              else warnings.push(cur + '（明细表）不允许选择“○ 可不参评”，已忽略该标记');
            }
            else if (/^[—\-–]+$/.test(sv)) { /* 忽略 */ }
            else if (/\d/.test(sv)) {
              var gotDet = readDocxScore(c, sv, warnings, cur, '明细表');
              if (gotDet != null) { o.na = false; o.score = gotDet; }
            }
          }
          mode = '';
        }
        return;
      }
    });
    /* 明细表缺失或空白时用章节总览表的自评得分兜底 */
    Object.keys(ovScores).forEach(function (id) {
      var c = dBy[id];
      if (!c || c.type === 'basic' || c.preNo) return;
      var o = csOf(state, id);
      if (o.score != null || o.na) return;
      var sv = String(ovScores[id] || '').trim();
      if (/^[○oO]$/.test(sv)) {
        if (c.optionalNA) { o.na = true; o.score = 0; }
        else warnings.push(id + '（总览表）不允许选择“○ 可不参评”，已忽略该标记');
      }
      else if (/\d/.test(sv)) {
        var gotOv = readDocxScore(c, sv, warnings, id, '总览表');
        if (gotOv != null) { o.score = gotOv; o.na = false; }
      }
    });
    /* 回读自评星级：导出件按模板写 ★/★★/★★★，同时兼容旧报告的中文星级 */
    var starRaw = String(cByRaw.star || '').trim();
    var ms = /自评星级[:：]\s*(一星级|二星级|三星级|[★*]{1,3})(?![★*])/.exec(plain);
    if (ms) starRaw = ms[1];
    else {
      var mc = /([★*]{1,3}|一星级|二星级|三星级)/.exec(starRaw);
      starRaw = mc ? mc[1] : '';
    }
    var lvN = levelRank(starRaw);
    if (!lvN && /^[★*]{1,3}$/.test(starRaw)) lvN = starRaw.length;
    if (lvN >= 1 && lvN <= 3) state.project.level = LEVEL_BY_RANK[lvN];
    var T = totals(state, data);
    return { ok: true, state: state, warnings: warnings, summary: { earned: T.earned, denom: T.denom, converted: T.converted, tech: T.tech, total: T.total, starLabel: state.project.level || T.starLabel } };
  }

  /* ---------- PDF / 纯文本回读 ---------- */
  /* 总览表/明细表的列值可能因 PDF 换行拆成多行；必须按列序校验：
     分值范围 + 必达分 + 自评得分，不能把必达分/分值范围/固定分值当自评得分，
     也不能漏掉正整数自评得分（如 1、2）。 */
  var PDF_NUM_CELL = /^\d+(?:\.\d+)?$/;
  var PDF_DASH_CELL = /^(?:—|-|–)+$/;
  var PDF_NA_CELL = /^[○oO]$/;
  var PDF_PENDING_CELL = /^(?:待确认|待定|未确认)$/;
  var PDF_RANGE_CELL = /^(\d+(?:\.\d+)?)\s*[～~〜至—–-]\s*(\d+(?:\.\d+)?)$/;
  function pdfCellToken(tok) {
    tok = String(tok == null ? '' : tok).trim();
    if (!tok) return '';
    if (PDF_NUM_CELL.test(tok) || PDF_DASH_CELL.test(tok) || PDF_NA_CELL.test(tok) ||
      PDF_PENDING_CELL.test(tok) || PDF_RANGE_CELL.test(tok)) return tok;
    return '';
  }
  function pdfCollectCells(str) {
    var out = [], arr = String(str == null ? '' : str).split(/\s+/);
    for (var i = 0; i < arr.length; i++) {
      var t = pdfCellToken(arr[i]);
      if (t) out.push(t);
    }
    return out;
  }
  function pdfRangeMatches(c, tok) {
    if (!c || c.scoreMin == null || c.scoreMax == null) return false;
    var mn = num(c.scoreMin), mx = num(c.scoreMax);
    var m = PDF_RANGE_CELL.exec(tok);
    if (m) return Math.abs(parseFloat(m[1]) - mn) < 1e-9 && Math.abs(parseFloat(m[2]) - mx) < 1e-9;
    return PDF_NUM_CELL.test(tok) && Math.abs(mx - mn) < 1e-9 && Math.abs(parseFloat(tok) - mn) < 1e-9;
  }
  function pdfMustMatches(c, tok) {
    if (!c) return false;
    if (c.required == null || c.required === '') return PDF_DASH_CELL.test(tok);
    return PDF_NUM_CELL.test(tok) && Math.abs(parseFloat(tok) - num(c.required)) < 1e-9;
  }
  function pdfPickSummaryCell(c, cands) {
    if (!c || !cands || !cands.length) return { state: 'none' };
    var n = cands.length, last = cands[n - 1];
    if (PDF_PENDING_CELL.test(last)) return { state: 'pending' };
    if (PDF_NA_CELL.test(last)) return { state: 'na', val: last };
    if (PDF_DASH_CELL.test(last)) return { state: 'dash' };
    if (!PDF_NUM_CELL.test(last)) return { state: 'none' };
    /* 完整列序：分值范围 + 必达分 + 自评得分 */
    if (n >= 3 && pdfRangeMatches(c, cands[n - 3]) && pdfMustMatches(c, cands[n - 2])) {
      return { state: 'num', val: last };
    }
    /* 只有“分值范围 + 必达分”没有自评得分，例如自评单元格为空：必须留空，不能取必达分 */
    if (n >= 2 && pdfRangeMatches(c, cands[n - 2]) && pdfMustMatches(c, cands[n - 1])) {
      return { state: 'blank' };
    }
    /* 无必达分条文的分值列为“—”，个别抽取器会省略该列：允许“分值范围 + 自评得分” */
    if (c.required == null && n >= 2 && pdfRangeMatches(c, cands[n - 2])) {
      return { state: 'num', val: last };
    }
    return { state: 'none' };
  }
  function pdfPickFixedDetailCell(c, cands) {
    if (!c || !cands || !cands.length) return { state: 'none' };
    var n = cands.length, last = cands[n - 1];
    if (PDF_PENDING_CELL.test(last)) return { state: 'pending' };
    if (PDF_NA_CELL.test(last)) return { state: 'na', val: last };
    if (PDF_DASH_CELL.test(last)) return { state: 'dash' };
    if (!PDF_NUM_CELL.test(last)) return { state: 'none' };
    /* 明细表固定分值条文列序：分值 + 分值范围 + 自评得分（前两列均等于固定分值） */
    if (n >= 3 && pdfRangeMatches(c, cands[n - 2]) && pdfRangeMatches(c, cands[n - 3])) {
      return { state: 'num', val: last };
    }
    return { state: 'none' };
  }
  function cleanPdfReportLines(text) {
    var raw = String(text || '').replace(/\r/g, '').split('\n');
    var out = [], skipTbl = false;
    for (var i = 0; i < raw.length; i++) {
      var l = raw[i].replace(/[ \t\u00a0\u3000]+/g, ' ').trim();
      if (skipTbl) {
        /* 抽取器在每页末尾追加【表格还原】重复表格；遇到页间空行或下一页标记即结束，
           不能只等“第 N 页”，否则纯文字层 PDF（没有页标记）会把后文整段吞掉 */
        if (!l || /^第\s*\d+\s*页$/.test(l)) skipTbl = false;
        continue;
      }
      if (/^【表格还原】$/.test(l)) { skipTbl = true; continue; }
      if (!l) continue;
      if (/^第\s*\d+\s*页$/.test(l)) continue;
      /* 页脚页码：去掉无缩进、位于页尾（后接空行/表格还原/下一页/文末）的纯数字行；
         不能无条件删除——单元格逐行布局里“自评得分 0”会单独占一行（带缩进） */
      if (/^\d{1,3}$/.test(l) && !/^[\t\u3000]/.test(raw[i]) && !/^ {2,}/.test(raw[i])) {
        var nxt = i + 1 < raw.length ? raw[i + 1] : '';
        var nxtT = String(nxt || '').trim();
        var atEnd = i + 1 >= raw.length || !nxtT || /^第\s*\d+\s*页$/.test(nxtT) || /^【表格还原】$/.test(nxtT);
        if (atEnd) continue;
      }
      out.push(l);
    }
    return out;
  }
  function joinPdfWrapped(lines) {
    var out = '';
    for (var i = 0; i < lines.length; i++) {
      var l = String(lines[i] || '').trim();
      if (!l) continue;
      if (!out) { out = l; continue; }
      var a = out.charAt(out.length - 1), b = l.charAt(0);
      if (/[A-Za-z0-9]/.test(a) && /[A-Za-z0-9]/.test(b)) out += ' ' + l;
      else out += l;
    }
    return out;
  }
  function mergePdfAttLines(lines) {
    var entries = [];
    for (var i = 0; i < lines.length; i++) {
      var l = String(lines[i] || '').trim();
      if (!l || isPlaceholderLine(l)) continue;
      if (!entries.length) { entries.push(l); continue; }
      /* 显式序号开头的是新的一条材料，不能折进上一条（否则“1 总平面施工图”“2 环评批复”
         会被拼成一条，后续 parseAttCell 也无法再拆开） */
      if (isNumberedAttItem(l)) { entries.push(l); continue; }
      var prev = entries[entries.length - 1];
      if (/^[:：]/.test(l)) { entries[entries.length - 1] = prev + l; continue; }
      if (/[:：]/.test(l)) {
        /* 上一条还没有冒号，说明材料名被折到下一行；先合并，避免拆成两条 */
        if (!/[:：]/.test(prev)) entries[entries.length - 1] = prev + l;
        else entries.push(l);
        continue;
      }
      /* 没有序号和冒号的行是上一条材料路径/名称的折行 */
      entries[entries.length - 1] = prev + l;
    }
    return entries;
  }
  function parsePdfText(text, data) {
    data = data || root.GB_DATA;
    var rawText = String(text || '');
    if (!rawText.trim()) return { ok: false, error: '没有可回读的报告文字' };
    rawText = rawText.replace(/\r/g, '');
    var head = rawText.slice(0, 60000);
    var hit508 = /GB\s*\/?\s*T\s*50878|50878\s*[—\-–]\s*2013|绿色工业建筑评价标准|绿色工业建筑/.test(head) || /绿色工业建筑评价标准|GB\s*\/?\s*T\s*50878/.test(rawText);
    var hit503 = /GB\s*\/?\s*T\s*50378|50378\s*[—\-–]\s*2013|绿色建筑评价标准/.test(rawText);
    if (!hit508 && hit503) return { ok: false, error: '这份报告属于 GB/T 50378 绿色建筑评价标准，不是绿色工业建筑自评估报告，无法按 GB/T 50878 回读' };
    var lines = cleanPdfReportLines(rawText);
    if (!lines.length) return { ok: false, error: '报告里没有读到可识别的文字' };
    var warnings = [];
    var state = emptyState();
    if (!hit508) warnings.push('未在报告中找到 GB/T 50878 的标准标识，已按当前工业规范模板结构尝试解析');
    var dBy = {};
    data.clauses.forEach(function (c) { dBy[c.id] = c; });

    function fieldByLabel(label) {
      for (var i = 0; i < lines.length; i++) {
        var m = new RegExp('^' + label + '\\s*[:：]?\\s*(.*)$').exec(lines[i]);
        if (!m) continue;
        var v = String(m[1] || '').trim();
        if (!v && i + 1 < lines.length) v = lines[i + 1].trim();
        v = v.replace(/^[:：\s]+/, '').trim();
        if (!v || isPlaceholderLine(v)) continue;
        if (/^(?:申报项目名称|申报单位名称|建设单位名称|参与单位名称|项目名称|建设单位|施工单位)$/.test(v)) continue;
        if (/^(?:单击此处|请选择|选择星级)/.test(v)) continue;
        if (v.replace(/\s+/g, '').length < 4) continue;
        return v;
      }
      return '';
    }
    /* 封面「建设单位名称 / 申报单位名称」「参与单位名称」支持多行（一行一个单位）：读到下一个封面字段/自评信息就停 */
    function coverFieldByLabel(labelPattern) {
      for (var i = 0; i < lines.length; i++) {
        var m = labelPattern.exec(lines[i]);
        if (!m) continue;
        var vals = [];
        var first = String(m[1] || '').replace(/^[:：\s]+/, '').trim();
        if (first && !isPlaceholderLine(first) && !/^(?:申报项目名称|申报单位名称|建设单位名称|参与单位名称|项目名称|建设单位|施工单位)$/.test(first)) vals.push(first);
        for (var j = i + 1; j < lines.length && vals.length < 20; j++) {
          var s = String(lines[j] || '').trim();
          if (!s) continue;
          if (/^(?:(?:申报项目名称|申报单位名称|建设单位名称|参与单位名称|项目自评等级|项目名称|建设单位|申报单位|参与单位|设计单位|施工单位|监理单位|咨询单位)\s*(?:[:：]|\s*$)|自评星级\s*[:：\s]|自评依据\s*[:：\s])/.test(s)) break;
          if (/^(?:中国城市科学研究会|二[〇○零]|20\d{2}\s*年)/.test(s)) break;
          if (isPlaceholderLine(s) || /^(?:单击此处|请选择|选择星级)/.test(s)) continue;
          vals.push(s);
        }
        return vals.join('\n').trim();
      }
      return '';
    }
    function builderFieldByLabel() { return coverFieldByLabel(/^(?:建设单位名称|申报单位名称)\s*[:：]?\s*(.*)$/); }
    function partnerFieldByLabel() { return coverFieldByLabel(/^参与单位名称\s*[:：]?\s*(.*)$/); }
    var joinedLines = lines.join('\n');
    var mT1 = /表\s*1\s+([^\n]+?)\s*(?:规划)?设计阶段/.exec(joinedLines);
    state.project.name = mT1 ? mT1[1].trim() : '';
    if (!state.project.name) state.project.name = fieldByLabel('申报项目名称') || fieldByLabel('项目名称');
    state.project.builder = builderFieldByLabel() || fieldByLabel('建设单位');
    state.project.partner = partnerFieldByLabel();
    var mLevel = /自评星级\s*[:：]?\s*(一星级|二星级|三星级)/.exec(rawText);
    if (mLevel) state.project.level = mLevel[1];
    else {
      var mStar = /自评星级\s*[:：]?\s*((?:[★*]\s*){1,3})(?![★*])/.exec(rawText);
      if (mStar) {
        var nStar = (mStar[1].match(/[★*]/g) || []).length;
        if (nStar >= 1 && nStar <= 3) state.project.level = ['', '一星级', '二星级', '三星级'][nStar];
      }
    }

    /* 1) 章节总览表的自评得分（与明细表相比列序最稳定：末列即自评得分） */
    var summaryScores = {}, summaryDecided = {};
    var inSummary = false, pending = null;
    function hasSummaryHeaderNear(arr, idx) {
      var lo = Math.max(0, idx - 4), hi = Math.min(arr.length - 1, idx + 4), sawNo = false, sawSelf = false;
      for (var k = lo; k <= hi; k++) {
        if (/编号/.test(arr[k])) sawNo = true;
        if (/自评得分|自评\s*$|必达/.test(arr[k])) sawSelf = true;
      }
      return sawNo && sawSelf;
    }
    function flushPending() {
      if (!pending) return;
      var pc = pdfPickSummaryCell(dBy[pending.id], pending.cands);
      if (pc && pc.state !== 'none') {
        summaryDecided[pending.id] = true;
        if (pc.state === 'num' || pc.state === 'na') summaryScores[pending.id] = pc.val;
        else if (pc.state === 'pending') summaryScores[pending.id] = '待确认';
        else if (pc.state === 'dash') summaryScores[pending.id] = '—';
        else summaryScores[pending.id] = '';
      }
      pending = null;
    }
    for (var si = 0; si < lines.length; si++) {
      var sl = lines[si];
      if (!inSummary) {
        if (sl.indexOf('标准条文') >= 0 && hasSummaryHeaderNear(lines, si)) {
          inSummary = true; pending = null;
        }
        continue;
      }
      if (/^总分(?:\s|$)/.test(sl)) { flushPending(); inSummary = false; continue; }
      if (/^(?:[一二三四五六七八九十]+\s*)?附录(?:\s|$|[A-Z])/.test(sl)) { flushPending(); inSummary = false; continue; }
      var idm = /(?:^|\s)(\d{1,2}\.\d{1,2}\.\d{1,2})\.?(?=\s|$)/.exec(sl);
      if (idm && dBy[idm[1]]) {
        var id = idm[1], oc = dBy[id];
        if (oc.type === 'basic' || oc.preNo) { flushPending(); continue; }
        flushPending();
        var tail = sl.slice(idm.index + idm[0].length);
        pending = { id: id, cands: pdfCollectCells(tail) };
        continue;
      }
      if (pending) {
        /* 章内小节标题（如“4.2 节地”）只结束上一行，不能结束整张章节总览表 */
        if (/^\d{1,2}\.\d{1,2}\s+\S/.test(sl)) { flushPending(); continue; }
        if (/^\d*\s*得分情况\s*[:：]?$/.test(sl)) { flushPending(); inSummary = false; continue; }
        if (/^注\s*[:：]/.test(sl)) continue;
        var ptoks = pdfCollectCells(sl);
        for (var pi = 0; pi < ptoks.length; pi++) pending.cands.push(ptoks[pi]);
      }
    }
    flushPending();

    /* 2) 正文逐条：评价要点 / 得分情况 / 证明材料 / 实际提交材料 */
    var curId = '', mode = '', blocks = {}, block = null;
    function ensure(id) { if (!blocks[id]) blocks[id] = { ev: [], score: [], att: [] }; return blocks[id]; }
    /* 只把真正的章标题当结构边界。不能泛匹配“数字 + 短中文”——
       各条“实际提交材料”里的“1 建设项目环境影响报告表”“4 项目施工许可证”也会命中，
       一命中就会清空当前条文块，导致后面的材料整段丢失（例如基本规定的环评报告表）。 */
    var chapterHeadSet = { '3基本规定': 1 };
    ((data && data.chapters) || []).forEach(function (ch) {
      if (!ch) return;
      var code = String(ch.code || '');
      [ch.name, ch.tplName].forEach(function (nm) {
        if (code && nm) chapterHeadSet[code + String(nm).replace(/\s+/g, '')] = 1;
      });
    });
    function isSectionHeading(l) {
      if (/^(?:[一二三四五六七八九十]+\s*)?附录(?:\s|$|[A-Z])/.test(l)) return true;
      /* 节标题（4.2 节地、4.3 物流与交通运输）带小数编号，不会和材料清单的“1 …”混淆 */
      if (/^\d{1,2}\.\d{1,2}\s+[\u4e00-\u9fa5]{2,14}$/.test(l)) return true;
      var mHead = /^(\d{1,2})[.、．]?\s*(\S.*)$/.exec(l);
      if (!mHead) return false;
      return !!chapterHeadSet[mHead[1] + mHead[2].replace(/\s+/g, '')];
    }
    for (var li = 0; li < lines.length; li++) {
      var l = lines[li];
      var hm = /^(\d{1,2}\.\d{1,2}\.\d{1,2})\.?(?:\s+|$)(.*)$/.exec(l);
      if (hm && dBy[hm[1]]) {
        curId = hm[1].indexOf('3.1.') === 0 ? 'BASIC' : hm[1];
        mode = ''; block = null;
        continue;
      }
      if (isSectionHeading(l)) { mode = ''; block = null; continue; }
      var mk = '';
      if (/^\d*\s*实际提交材料/.test(l)) mk = 'att';
      else if (/^\d*\s*评价要点/.test(l)) mk = 'ev';
      else if (/^\d*\s*得分情况/.test(l)) mk = 'score';
      else if (/^\d*\s*证明材料/.test(l)) mk = 'proof';
      if (mk) {
        if (!curId) continue;
        if (!blocks[curId]) ensure(curId);
        block = blocks[curId]; mode = mk;
        var mt = l.replace(/^\d*\s*(?:评价要点|得分情况|证明材料|实际提交材料)[^:：\n]*[:：]?\s*/, '').trim();
        if (mt && mode !== 'proof') block[mode].push(mt);
        continue;
      }
      if (block && mode) {
        if (mode === 'ev' || mode === 'att' || mode === 'score') block[mode].push(l);
      }
    }

    /* 3) 写入基本规定与各条评价要点/实际提交材料 */
    if (blocks.BASIC) {
      var bev = [];
      blocks.BASIC.ev.forEach(function (x) { if (x && !isPlaceholderLine(x)) bev.push(x); });
      state.basic.ev = joinPdfWrapped(bev);
      var battLines = mergePdfAttLines(blocks.BASIC.att);
      var br = parseAttCell(battLines.join('\n'));
      state.basic.att = br.text;
      if (br.nos) state.basic.attNos = br.nos;
    }
    var detailScores = {};
    Object.keys(blocks).forEach(function (id) {
      if (id === 'BASIC') return;
      var b = blocks[id];
      var evLines = b.ev.filter(function (x) { return x && !isPlaceholderLine(x); });
      var ev = joinPdfWrapped(evLines);
      var attEntries = mergePdfAttLines(b.att);
      var attRes = parseAttCell(attEntries.join('\n'));
      var o = csOf(state, id);
      if (ev) o.ev = ev;
      if (attRes.text) { o.att = attRes.text; if (attRes.nos) o.attNos = attRes.nos; }
      /* 明细表兜底：仅对固定分值条文按列序“分值 + 分值范围 + 自评得分”反查，
         自评单元格为待确认/空白时不能拿固定分值/分值范围冒充自评得分 */
      var c = dBy[id];
      if (c && !c.preNo && c.scoreMin != null && c.scoreMax != null && Math.abs(num(c.scoreMin) - num(c.scoreMax)) < 1e-9) {
        var toks = [];
        b.score.forEach(function (ln) {
          if (/^注\s*[:：]/.test(ln) || /分值|评价内容|范围|自评/.test(ln)) return;
          var ctoks = pdfCollectCells(ln);
          for (var ci = 0; ci < ctoks.length; ci++) toks.push(ctoks[ci]);
        });
        var dp = pdfPickFixedDetailCell(c, toks);
        if (dp && dp.state === 'num') detailScores[id] = dp.val;
      }
    });

    /* 4) 写入得分：优先章节总览表；总览表明确给出待确认/空白/—时不再回退明细表 */
    var scoreCount = 0, missing = [];
    data.clauses.forEach(function (c) {
      if (c.type === 'basic' || c.preNo) return;
      var hasSummary = !!summaryDecided[c.id];
      var sv = hasSummary ? (summaryScores[c.id] != null ? summaryScores[c.id] : '') :
        (detailScores[c.id] != null ? detailScores[c.id] : '');
      var where = hasSummary ? '总览表' : '明细表';
      if (sv === '' || sv === '待确认') { missing.push(c.id); return; }
      var o = csOf(state, c.id);
      if (/^[○oO]$/.test(sv)) {
        if (c.optionalNA) { o.na = true; o.score = 0; scoreCount++; }
        else warnings.push(c.id + ' 不允许选择“○ 可不参评”，已忽略该标记');
        return;
      }
      if (/^[—\-–]+$/.test(sv)) return;
      if (/\d/.test(sv)) {
        var gotPdf = readDocxScore(c, sv, warnings, c.id, where);
        if (gotPdf != null) { o.na = false; o.score = gotPdf; scoreCount++; }
      }
    });
    if (missing.length) warnings.push('有 ' + missing.length + ' 条未从报告中识别到自评得分，已留空，请人工核对');
    if (!Object.keys(blocks).length && !scoreCount && !state.project.name) return { ok: false, error: '未从这份报告中识别到工业自评估报告内容' };
    var T = totals(state, data);
    return { ok: true, state: state, warnings: warnings, summary: { earned: T.earned, denom: T.denom, converted: T.converted, tech: T.tech, total: T.total, starLabel: state.project.level || T.starLabel } };
  }

  var api = {
    STD_ID: STD_ID, num: num, round: round, fmt1: fmt1, fmtScore: fmtScore,
    levelRank: levelRank, levelStars: levelStars, canonicalLevel: canonicalLevel,
    emptyState: emptyState, normalizeState: normalizeState, csOf: csOf,
    serializeState: serializeState, parseGbr: parseGbr,
    clauseChosen: clauseChosen, clauseValue: clauseValue, clauseNum: clauseNum, chapterStat: chapterStat, totals: totals,
    buildFills: buildFills, buildShenzhenData: buildShenzhenData, buildSemantic: buildSemantic, parseDocxXml: parseDocxXml, parsePdfText: parsePdfText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GB_IND_IO = api;
})(typeof window !== 'undefined' ? window : globalThis);
