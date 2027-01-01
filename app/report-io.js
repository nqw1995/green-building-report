(function () {
  'use strict';
  /* 导出 / 导入 IO 模块：
     - Word 报告填充数据生成（buildFills）
     - 历史报告解析与套用（parseDocxReport / parsePdfReport / applyImported / importSummary）
     - .gbr 项目文件序列化与解析（serializeOf / parseReport）
     由 app.js 传入运行上下文（状态、条文数据和界面回调）调用，不直接依赖 app.js 内部实现。 */
  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /* 导出报告中的选项/证明材料/表格复选框统一使用带方框的勾选符号 ☑（未勾选仍为 □）；
     但「自评内容 → 得分表 → 达标/得分」控制项列按模板使用不带方框的 √（未达标/待确认仍留 □）。
     导入端同时兼容旧报告的 √/☑/✓ 与 □/☐，避免历史报告回读失效。 */
  var CHK_MARK = '☑';
  var CHK_RE_SRC = '[√☑✓]';
  var BOX_RE_SRC = '[√☑✓□☐]';
  function isChkMark(ch) { return ch === '√' || ch === '☑' || ch === '✓'; }
  function spanSum(cells) { var n = 0; for (var i = 0; i < cells.length; i++) n += cells[i].s || 1; return n; }
  /* 报告得分格只接受干净的数值文本（可带「分」）；-5、5/20、520 这类非法文本或越界数字不猜着修 */
  function parseScoreNum(raw) {
    var s = String(raw == null ? '' : raw)
      .replace(/[\uFF10-\uFF19]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/\uFF0E/g, '.')
      .replace(/[\s\u3000]/g, '');
    if (!/^\d+(?:\.\d+)?(?:分)?$/.test(s)) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  /* 封面项目名称：模板占位字很短，真实长项目名会被 Word 在字中间折断（如“托育机/构”）。
     这里按封面格宽度（首行约 22 个全角字，去掉“项目名称：”5 字后首行可放 17 字，
     续行悬挂缩进后有 16 字）循环折成多行，优先在括号/标点后换行，其次按中文分词边界换行，避免把词拆开；
     超过三行的超长名称也继续按同样规则折行，不再让 Word 硬折最后一段。 */
  function coverCharUnits(ch) {
    var c = ch.charCodeAt(0);
    if (c >= 128) return 1;
    if (ch === ' ') return 0.3;
    return 0.55;
  }
  function coverNameUnits(s) {
    var u = 0;
    for (var i = 0; i < s.length; i++) u += coverCharUnits(s.charAt(i));
    return u;
  }
  function wrapCoverProjectName(raw) {
    var s = String(raw == null ? '' : raw).replace(/\s*\r?\n\s*/g, '').trim();
    if (!s) return s;
    var FIRST = 17, REST = 16;
    if (coverNameUnits(s) <= FIRST) return s;
    var punctAfter = '）】」》”’、，。；：！？,.;:!?';
    var openPunct = '（【「《“‘(';
    var bracketClose = { '（': '）', '【': '】', '「': '」', '《': '》', '“': '”', '(': ')' };
    var lines = [], rest = s, cap = FIRST, guard = 0;
    while (rest.length && guard++ < 60) {
      if (coverNameUnits(rest) <= cap) { lines.push(rest); break; }
      var maxI = 0, acc = 0;
      for (var i = 0; i < rest.length; i++) {
        var w = coverCharUnits(rest.charAt(i));
        if (acc + w > cap + 1e-9) break;
        acc += w; maxI = i + 1;
      }
      if (maxI <= 0) maxI = 1;
      if (maxI >= rest.length) { lines.push(rest); break; }
      /* 括号整体尽量不拆开：候选断点不能落在括号内部，括号放不下时优先移到括号前断行 */
      var spans = [];
      for (var bi = 0; bi < rest.length; bi++) {
        var closeCh = bracketClose[rest.charAt(bi)];
        if (!closeCh) continue;
        var endIdx = rest.indexOf(closeCh, bi + 1);
        if (endIdx > bi) spans.push([bi, endIdx + 1]);
      }
      var inSpan = function (pos) {
        for (var si = 0; si < spans.length; si++) {
          if (pos > spans[si][0] && pos < spans[si][1]) return true;
        }
        return false;
      };
      /* 标点后断行最自然，但不能切在太靠前的位置导致一行只剩两三个字 */
      var punctCut = -1;
      for (var pi = 1; pi <= maxI; pi++) {
        if (punctAfter.indexOf(rest.charAt(pi - 1)) >= 0 && !inSpan(pi)) punctCut = pi;
      }
      var bracketCut = -1;
      for (var sb = 0; sb < spans.length; sb++) {
        var sp0 = spans[sb][0], sp1 = spans[sb][1];
        if (sp0 <= 0 || sp0 > maxI || sp1 <= maxI) continue;
        if (coverNameUnits(rest.slice(sp0, sp1)) > REST) continue;
        if (sp0 >= maxI * 0.5 && sp0 > bracketCut) bracketCut = sp0;
      }
      /* 中文分词边界：不把右括号/句读放到行首、左括号留在行尾，也不在括号内部拆开；
         优先用长度≥2 的词边界，避免单字分词把“片区/机构”这类词拦腰截断 */
      var segCuts = [], strongCuts = [];
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        try {
          var arr = Array.from(new Intl.Segmenter('zh', { granularity: 'word' }).segment(rest));
          for (var j = 0; j < arr.length; j++) {
            var pos = arr[j].index + arr[j].segment.length;
            if (pos <= 0 || pos >= rest.length || pos > maxI) continue;
            if (inSpan(pos)) continue;
            if (punctAfter.indexOf(rest.charAt(pos)) >= 0) continue;
            if (openPunct.indexOf(rest.charAt(pos - 1)) >= 0) continue;
            segCuts.push(pos);
            if (String(arr[j].segment).length >= 2) strongCuts.push(pos);
          }
        } catch (e) {}
      }
      var wordCut = strongCuts.length ? strongCuts[strongCuts.length - 1] : -1;
      var cut = -1;
      /* 标点（尤其右括号）后断行最自然，优先于词边界；例如“（暂定名）幼儿园…”不会在“幼儿/园”中间断开 */
      if (punctCut > 0 && punctCut >= maxI * 0.5) cut = punctCut;
      if (cut < 0) {
        if (bracketCut > cut) cut = bracketCut;
        if (wordCut > cut) cut = wordCut;
        if (cut < 0 && segCuts.length) cut = segCuts[segCuts.length - 1];
        if (cut < 0 && punctCut > 0) cut = punctCut;
        if (cut < 0) cut = maxI;
      }
      /* 兜底断点若仍落在能完整放进下一行的括号内，就挪到左括号前 */
      for (var sc = 0; sc < spans.length; sc++) {
        var c0 = spans[sc][0], c1 = spans[sc][1];
        if (cut > c0 && cut < c1 && c0 > 0 && coverNameUnits(rest.slice(c0, c1)) <= REST) { cut = c0; break; }
      }
      if (cut <= 0) cut = maxI;
      if (cut >= rest.length) { lines.push(rest); break; }
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
      cap = REST;
    }
    if (rest && guard >= 60) lines.push(rest);
    return lines.join('\n');
  }

  /* 导入时清理模板占位文字：空白模板导出的封面/表格里常带“点击填写”等占位字，不能当作有效内容 */
  function cleanImportValue(v) {
    var s = String(v == null ? '' : v).trim();
    var k = s.replace(/[\s\u3000]/g, '');
    if (!k || k === '点击填写' || k === '单击填写' || k === '单击此处输入文字' || k === '单击此处输入文字。' ||
      k === '单击或点击此处输入文字' || k === '单击或点击此处输入文字。') return '';
    return s;
  }

  function evCellKeys(b, bi, spanSum) {
    var ncol = spanSum(b.h), out = [];
    b.r.forEach(function (row, ri) {
      var pad = Math.max(0, ncol - spanSum(row)), pos = pad;
      row.forEach(function (cell) {
        var sp = cell.s || 1, col = pos;
        pos += sp;
        /* "选择一项。" 是 Word 下拉占位（6.2.3 是否免费列），导出按原占位替换成 是/否 或清空；
           其余空格按普通填写格处理 */
        var phOnly = /^选择一项[。.]?$/.test(String(cell.v || ''));
        if ((!cell.v || phOnly) && !cell.items && !cell.cb1 && !cell.parts && !cell.hid && cell.loc != null)
          out.push({ key: 't' + bi + '_' + ri + '_' + col + '_' + sp, loc: cell.loc, ri: ri, col: col, ph: phOnly ? '选择一项。' : '点击填写' });
      });
    });
    return out;
  }


  function buildFills(ctx) {
    ctx = ctx || {};
    var S = ctx.S, D = ctx.D, CH = ctx.CH, CS = ctx.CS, SPECIAL = ctx.SPECIAL, STARNAME = ctx.STARNAME,
      totals = ctx.totals, r1 = ctx.r1, chapterStat = ctx.chapterStat, cs = ctx.cs, ctlVal = ctx.ctlVal,
      clauseScore = ctx.clauseScore, clauseExportScore = ctx.clauseExportScore, tbSeq = ctx.tbSeq,
      stTables = ctx.stTables, btOK = ctx.btOK, bt528Pick = ctx.bt528Pick, bt528On = ctx.bt528On, num = ctx.num,
      clauseCap = ctx.clauseCap, clauseExclusive = ctx.clauseExclusive, spanSum = ctx.spanSum,
      t715On = ctx.t715On, rowHid = ctx.rowHid, t724Order = ctx.t724Order,
      t724TableHasData = ctx.t724TableHasData, t724ExportRows = ctx.t724ExportRows,
      t728Order = ctx.t728Order, t728TableHasData = ctx.t728TableHasData,
      t728BldKey = ctx.t728BldKey, t728PctKey = ctx.t728PctKey, t728ExportRows = ctx.t728ExportRows;
    /* 7.2.1 顶部「评价条件」勾选与模板 mc1_ / mc2_ 导出键同源；导出前再兜底同步一次，
       防止旧项目、回导或刚切标签页时界面已选Ⅶ而导出还读到旧值 */
    if (typeof ctx.preCondSync === 'function' && typeof cs === 'function') {
      try { ctx.preCondSync('7.2.1', cs('7.2.1')); } catch (e) {}
    }
    var F = [], L = D.meta.loc || {};
    var expScore = typeof clauseExportScore === 'function' ? clauseExportScore : clauseScore;
    function txt(loc, v, ph, k, hanging, firstLine, splitLines, fmt) {
      if (loc == null) return;
      var item = { t: 'text', l: loc, v: v == null ? '' : String(v), ph: ph || null, k: k || 0,
        hanging: hanging || 0 };
      if (firstLine) item.firstLine = true;
      if (splitLines) item.splitLines = true;
      if (fmt && fmt.align) item.align = fmt.align;
      if (fmt && fmt.vAlign) item.vAlign = fmt.vAlign;
      F.push(item);
    }
    /* 国标 5.2.7 模板在「住宅建筑 / 公共建筑」前内置了 Wingdings 方框，界面无法点击；
       导出时按首页「项目基本信息 → 建筑类型」自动勾选对应类别：
       单选住宅/公建只勾对应一侧，混合项目两侧都勾，未选则保持空框。 */
    function btLabelCell(cell) {
      if (!cell || cell.loc == null || (cell.bt !== 'r' && cell.bt !== 'p')) return false;
      var s = String(cell.v == null ? '' : cell.v).replace(/[\s\u3000]/g, '');
      return s === '住宅建筑' || s === '公共建筑';
    }
    function btLabelTicked(bt, cid) {
      /* 5.2.8 特殊情况（如宿舍按公建立项、按住宅评价）：导出按用户在本条勾选的类别，
         可只勾住宅、只勾公建或两类都勾；未手动选过时仍按首页建筑类型（保持历史兼容） */
      if (cid === '5.2.8') {
        var st528 = cs('5.2.8') || {};
        var tp528 = String((S.project && S.project.type) || '');
        if (typeof bt528On === 'function') return bt528On(st528.btPick, bt, tp528);
        var pk528 = String(st528.btPick || '');
        if (pk528) return pk528.indexOf(bt) >= 0;
      }
      var tp = String((S.project && S.project.type) || '');
      if (!tp) return false;
      if (bt === 'r') return tp.indexOf('住宅') >= 0;
      if (bt === 'p') return /公共|公建/.test(tp);
      return false;
    }
    /* 5.2.8 得分自评行：有手动类别选择时导出所选类别对应的表，未选类别那张表的分/合计清空；
       两类都选时两张表都保留 */
    function scoreBtOK(cell, cid) {
      if (cid === '5.2.8') {
        var st528 = cs('5.2.8') || {};
        var pk528 = typeof bt528Pick === 'function' ? bt528Pick(st528.btPick) : String(st528.btPick || '');
        if (pk528) return !cell || !cell.bt || pk528.indexOf(cell.bt) >= 0;
        return true;
      }
      return btOK(cell, cid);
    }
    function btSym(loc, bt, cid) {
      if (loc == null) return;
      F.push({ t: 'sym', l: loc, idx: 0, ch: btLabelTicked(bt, cid) ? 'F0FE' : '00A8' });
    }
    /* 评价要点里的建筑类别标题段（5.2.10 / 6.2.3 / 7.2.1 / 7.2.2 / 7.2.3 / 7.2.14 /
       8.1.1 / 8.1.3 / 8.2.3）：模板里是 ActiveX 或 Wingdings 方框，按建筑类型自动勾选 */
    function btHeadLabel(b) {
      if (!b || b.t !== 'mix' || (b.bt !== 'r' && b.bt !== 'p')) return '';
      var s = String(b.raw || b.v || '').replace(/[\s\u3000]/g, '');
      return (s === '住宅建筑' || s === '公共建筑') ? s : '';
    }

    /* 导出等级统一以软件里的「项目自评等级」为准；按当前数据算出的等级只用于软件提示，不覆盖用户选择 */
    var declaredLevel = String((S.project && S.project.level) || '').trim();

    /* 封面：按占位符替换，保留「项目名称：」等标签 */
    (L.cover || []).forEach(function (f) {
      var v = f.key === 'level' ? declaredLevel
        : f.key === 'partner' ? (S.project.partners || '')
          : (S.project[f.key] || '');
      if (f.key === 'partner') {
        /* 一行一个单位 → 报告里也各占一行（软换行），否则会被 Word 在词中间折断 */
        v = String(v).split(/\r?\n/).map(function (x) { return x.trim(); })
          .filter(function (x) { return x; }).join('\n');
      }
      if (f.key === 'name') v = wrapCoverProjectName(v);
      /* 建设单位 / 参与单位可能多行：续行缩进到第一个字（标签 7 个全角字 = 98pt = 1960 twips）；
         项目名称标签 5 个全角字 = 70pt = 1400 twips */
      var hang = (f.key === 'builder' || f.key === 'partner') ? 1960
        : f.key === 'name' ? 1400 : 0;
      txt(f.loc, v, f.ph, f.k, hang);
    });

    /* 表 1：自评情况与证明路径两列统一水平居中 + 单元格上下居中；模板该两列是左上对齐 */
    (L.tech || []).forEach(function (pair, ri) {
      var st = (S.tech || {})[ri] || {};
      txt(pair[0], st.a || '', '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
      txt(pair[1], st.b || '', '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
    });

    /* 表 2：总得分按导出实际明细口径汇总；自评星级与封面同源，采用项目自评等级 */
    var T = totals(expScore), t2 = L.t2 || {};
    var qs = [T.allCtl ? 400 : 0, T.t[4], T.t[5], T.t[6], T.t[7], T.t[8], T.t[9]];
    (t2.scores || []).forEach(function (loc, i) { txt(loc, qs[i] === '' ? '' : r1(qs[i]), '点击填写'); });
    txt(t2.q, T.q, '点击填写');
    txt(t2.star, declaredLevel, '点击填写');
    if (t2.brief) txt(t2.brief.loc, S.project.brief || '', '单击或点击此处输入文字。', 0, 0, true);

    /* 自评总述段两处星级占位：沿用模板固定的下划线和版式，值与封面/表2统一取项目自评等级；
       模板原句是「满足[点击填写]星级要求」「达到[点击填写]星级的标准」，星级档位填「二」等档位字，避免出现「二星级星级」 */
    var summaryStar = declaredLevel === '基本级' ? declaredLevel : declaredLevel.replace(/星级$/, '');
    F.push({
      t: 'paraFill',
      old: '绿色建筑技术要求满足点击填写星级要求且每类指标评分项得分不小于其评分项的满分值的30%（见表1），评分项与加分项的加权总得分达到点击填写星级的标准',
      vals: [summaryStar, summaryStar]
    });

    /* 指标汇总表合计 */
    var chTotal = L.chTotal || {};
    CH.forEach(function (ch) {
      if (chTotal[ch.code] != null) txt(chTotal[ch.code], r1(chapterStat(ch.code, expScore).earned), '输入');
    });

    /* 各条文 */
    CS.forEach(function (c) {
      var st = cs(c.id);
      if (c.tloc != null) {
        /* 得分表「达标/得分」控制项列模板固定使用无框 √，不能用带框 ☑ */
        if (c.type === 'control') txt(c.tloc, ctlVal(c.id) === 'y' ? '√' : '□', '√');
        else if (c.type !== 'note') txt(c.tloc, c.preNo ? '—' : r1(expScore(c.id)), '输入');
      }
      if (c.st) {
        var tabs2 = stTables(c), base2 = 0;
        /* 得分自评里住宅建筑 / 公共建筑两张表前的标题方框：按建筑类型自动勾选。
           5.2.8 / 5.2.10 / 7.2.3 / 8.2.3 用 tlocs 定位两张表；6.2.3 / 7.2.1 / 7.2.2 用 st.bt + st.more[].bt */
        if (c.st.tlocs) {
          ['r', 'p'].forEach(function (kb) {
            if (c.st.tlocs[kb] != null) F.push({ t: 'scoreCheck', l: c.st.tlocs[kb], bt: kb, on: btLabelTicked(kb, c.id), scope: c.id });
          });
        }
        tabs2.forEach(function (tbSc) {
          if (!tbSc.noBtFilter && (tbSc.bt === 'r' || tbSc.bt === 'p') && tbSc.tloc != null &&
            !(c.st.tlocs && c.st.tlocs[tbSc.bt] === tbSc.tloc)) {
            F.push({ t: 'scoreCheck', l: tbSc.tloc, bt: tbSc.bt, on: btLabelTicked(tbSc.bt, c.id), scope: c.id });
          }
        });
        tabs2.forEach(function (tb2, tk) {
          tb2.r.forEach(function (row, ri) {
            var fi = base2 + ri;
            /* 建筑类别单元格前的方框（5.2.7 住宅建筑 / 公共建筑）按总览建筑类型自动勾选 */
            if (row[0] && btLabelCell(row[0])) btSym(row[0].loc, row[0].bt, c.id);
            var cell = row[row.length - 1];
            if (cell && cell.loc != null && scoreBtOK(row[0], c.id)) {
              if (cell.hid) {
                /* 同一款内的高标准档（如 5.2.7 楼板撞击声 4 分档）不单独计分：
                   导出时清空该自评得分格的「点击填写」占位，避免报告里出现多余方框 */
                txt(cell.loc, '', '点击填写');
              } else {
                var v = st.s[fi];
                /* 7.2.15 混合结构表：仅填前两行、合计行留空时，按与 clauseRaw 相同的平均值回填，避免导出 0 与总分矛盾 */
                if ((v == null || v === '') && SPECIAL[c.id] && SPECIAL[c.id].mode === 'avgTables' && tk === 2 && ri === tb2.r.length - 1) {
                  var m1 = st.s[base2], m2 = st.s[base2 + 1];
                  if ((m1 !== '' && m1 != null) || (m2 !== '' && m2 != null)) {
                    v = Math.min(Math.round(((num(m1) || 0) + (num(m2) || 0)) / 2), clauseCap(c) || 10);
                  }
                }
                /* 未填的得分格保持空白：补 0 会被回读当作用户实际填了 0，
                   导致取最小值/平均值类条文的得分被拉低或清零；
                   自评得分列与模板「评价分值」列一致居中显示，去掉窗体域下划线 */
                txt(cell.loc, (v == null || v === '') ? '' : v, '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
              }
            } else if (cell && cell.loc != null) {
              /* 按建筑类型过滤掉的行不参与评分：导出时清空该格模板占位，不能留下「点击填写」 */
              txt(cell.loc, '', '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
            }
            /* 评价分值列：模板里个别分值写错（如 5.2.7 公建「楼板上下房间之间」应为 2，
               已在 data.js 源数据中修正），导出时用修正后的值覆盖模板里的静态数字 */
            var vcell = row[row.length - 2];
            if (vcell && vcell.loc != null && !vcell.vm && /^\d+(\.\d+)?$/.test(String(vcell.v == null ? '' : vcell.v).trim()) && scoreBtOK(row[0], c.id)) {
              txt(vcell.loc, vcell.v, null);
            }
            /* 得分表里含复选框/填空的单元格 */
            row.forEach(function (cl2) {
              if (cl2.loc == null) return;
              var evs = st.ev || {}, rk2 = 's' + cl2.loc;
              if (cl2.items && cl2.items.length) {
                var ci3 = 0, s4 = '', marks4 = [];
                (cl2.parts || []).forEach(function (pt) {
                  if (pt.cb) {
                    var mk4 = evs[rk2 + '_' + (ci3++)] ? CHK_MARK : '□';
                    s4 += mk4;
                    marks4.push(mk4);
                  } else if (pt.v != null) s4 += pt.v;
                });
                /* 模板里的勾选项是 ActiveX 方框（5.2.1 的 10%/20% 等各占一行）：
                   按控件原位替换为 ☑/□，保留模板原有分行与对齐；无控件时再整格重写 */
                F.push({ t: 'cellChecks', l: cl2.loc, marks: marks4, fallback: s4.trim() });
              } else if (cl2.cb1) {
                var mkCb = evs[rk2] ? CHK_MARK : '□';
                F.push({ t: 'cellChecks', l: cl2.loc, marks: [mkCb], fallback: mkCb });
              } else if (cl2.parts && cl2.parts.length) {
                var xi2 = 0, s5 = '';
                cl2.parts.forEach(function (pt) {
                  if (pt.v != null) s5 += pt.v;
                  else s5 += (evs[rk2 + '_x' + (xi2++)] || '');
                });
                F.push({ t: 'cellAll', l: cl2.loc, v: s5.trim() });
              }
            });
          });
          /* 该表的「合计」格 */
          var totLoc2 = tk === 0 ? c.st.tloc : tb2.tloc;
          if (!c.st.tlocs && totLoc2 != null) {
            var v2;
            if (tabs2.length === 1) v2 = c.preNo ? 0 : r1(expScore(c.id));
            else {
              var tsum = 0, isEx = clauseExclusive(c), cap2 = clauseCap(c);
              tb2.r.forEach(function (row, i) {
                if (rowHid(row)) return;
                var sv = num(st.s[base2 + i]) || 0;
                tsum = isEx ? Math.max(tsum, sv) : (tsum + sv);
              });
              if (cap2 > 0) tsum = Math.min(tsum, cap2);
              v2 = r1(tsum);
            }
            txt(totLoc2, v2, '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
          }
          base2 += tb2.r.length;
        });
        if (c.st.tlocs) {
          /* 模板把住宅/公建拆成两张表，合计也各有一格（跳过合并延续行、支持互斥与封顶） */
          var sumBt = { r: 0, p: 0 }, isEx2 = clauseExclusive(c), cap3 = clauseCap(c);
          c.st.r.forEach(function (row, ri) {
            if (rowHid(row)) return;
            var k0 = (row[0] && row[0].bt) || 'r';
            if (sumBt[k0] == null) sumBt[k0] = 0;
            var sv2 = num(st.s[ri]) || 0;
            sumBt[k0] = isEx2 ? Math.max(sumBt[k0], sv2) : (sumBt[k0] + sv2);
          });
          Object.keys(c.st.tlocs).forEach(function (k0) {
            var show = scoreBtOK({ bt: k0 }, c.id);
            var sv3 = sumBt[k0] || 0;
            if (cap3 > 0) sv3 = Math.min(sv3, cap3);
            txt(c.st.tlocs[k0], show ? r1(sv3) : '', '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
          });
        }
      }
      var lastP = '';
      /* 控制项：模板正文「达标自评」后面是两个空的 ActiveX 方框（没有文字）。
         新版导出改成原生复选框内容控件（w14:checkbox）：☑/☐ 同字族同尺寸，点击方框即可切换
         达标/不达标；cv 传三态给引擎，v 保留纯文字形态供既有填充检查与旧模板兜底使用。
         不加自定义 rpr：引擎沿用模板控件 run 的完整 rPr（加粗、12pt、黑色）和段落 pPr。 */
      if (c.type === 'control') {
        var cvC = ctlVal(c.id);
        F.push({
          t: 'paraCtl', old: '达标自评', olds: ['达标自评', '得分自评'], scope: c.id, cv: cvC,
          v: cvC === 'y' ? CHK_MARK + ' 达标　☐ 不达标' : (cvC === 'n' ? '☐ 达标　' + CHK_MARK + ' 不达标' : '☐ 达标　☐ 不达标')
        });
      }
      var mixOcc = {}, optOcc = {};   /* 住宅/公建可能出现文字完全相同的填空段或选项段，按数据块顺序记录序号，避免只填公建时顶到住宅段 */
      (c.ev || []).forEach(function (b, bi) {
        if (b.t === 'p' && typeof b.v === 'string') lastP = b.v;   /* 记住最近的题干，供 opts 段落定位 */
        var btHd = btHeadLabel(b);
        if (btHd) {
          F.push({ t: 'paraCheck', old: btHd, label: btHd, scope: c.id, on: btLabelTicked(b.bt, c.id), bt: b.bt });
          return;
        }
        if (b.t === 'in') txt(b.loc, (st.ev || {})['n' + bi] || '', '单击或点击此处输入文字。', 0, 0, false, true);
        else if (b.t === 'tb') {
          /* 评价要点表里的建筑类别方框（5.2.7）同样按总览建筑类型自动勾选 */
          (b.r || []).forEach(function (trow) {
            if (trow && trow[0] && btLabelCell(trow[0])) btSym(trow[0].loc, trow[0].bt, c.id);
          });
          var delMap = (st.del && st.del[bi]) || {};
          /* 表头为「是否…」「是/否」的列通常只填很短的是/否值，导出时统一水平+垂直居中，
             避免模板单元格未设 w:jc 而靠左显示（如 7.1.8 不规则类型判定表、5.2.1 超标列、6.2.3 是否免费列） */
          var ynCols = {}, hpos = 0;
          (b.h || []).forEach(function (hc) {
            var hs = String((hc && hc.v) || '').replace(/[\s\u3000]/g, '');
            if (/是否/.test(hs) || /是[\/／]否/.test(hs)) ynCols[hpos] = 1;
            hpos += (hc && hc.s) || 1;
          });
          evCellKeys(b, bi, spanSum).forEach(function (it) {
            if (delMap[it.ri]) return;
            if (c.id === '5.2.2' && /^t\d+_\d+_0_1$/.test(it.key)) return;  /* 序号由行序自动生成，导出时不取手填值 */
            if (ynCols[it.col]) txt(it.loc, (st.ev || {})[it.key] || '', it.ph || '点击填写', 0, 0, false, false, { align: 'center', vAlign: 'center' });
            else txt(it.loc, (st.ev || {})[it.key] || '', it.ph || '点击填写');
          });
          /* 模板里个别静态文字落后于界面源数据，导出按数据覆盖，避免界面与报告不一致：
             5.1.1 第一行污染物标准值（甲醛 0.08 / 苯 0.03 / 氡 300）；
             7.2.4 围护结构热工表「外窗（包括透明幕墙）」的「传热系数K」标签（模板误写成单位） */
          if (c.id === '5.1.1' && bi === 2 && b.r && b.r[0]) {
            b.r[0].forEach(function (cell) {
              if (cell && cell.loc != null && /^标准值≤(?:0\.08|0\.03|300)$/.test(String(cell.v || '').trim())) {
                /* 模板该格拆成「标准值」「≤0.10」多个 run，txt(ph=null) 只替换首个 run 会残留旧值后半段，
                   用 cellAll 整格替换避免出现「标准值≤0.08≤0.10」 */
                F.push({ t: 'cellAll', l: cell.loc, v: cell.v });
              }
            });
          }
          if (c.id === '7.2.4' && bi === 1 && b.r) {
            b.r.forEach(function (row) {
              if (!row || !row[0] || String(row[0].v || '').indexOf('外窗（包括透明幕墙）') !== 0) return;
              row.forEach(function (cell) {
                if (cell && cell.loc != null && cell.v === '传热系数K') {
                  /* 该标签格是合并格且模板拆成 W/(m + 2 + ·K) 多 run，整格替换避免残留「2·K)」 */
                  F.push({ t: 'cellAll', l: cell.loc, v: cell.v });
                }
              });
            });
          }
          /* 7.2.4 负荷表的「单位」列是模板静态文字（kW 写错了），导出时按 patchData 后的值覆盖 */
          if (c.id === '7.2.4' && bi === 3) {
            var nm724 = (st.ev || {})['t3_H_0_1'] || '';
            if (nm724 && b.h && b.h[0] && b.h[0].loc != null) txt(b.h[0].loc, nm724, null);
            b.r.forEach(function (row) {
              var u = row && row[1];
              if (u && u.loc != null && u.v) txt(u.loc, u.v, null);
            });
            /* 额外表：复制成独立 Word 表格，按界面顺序分别放在原表前/后，表与表之间留空段。
               tags 是给导出端打隐形标记用的身份（clause_gid），导入时靠它把表认回对应分组。 */
            var before724 = [], after724 = [], btag724 = [], atag724 = [], seenMain724 = false;
            t724Order(st).forEach(function (gid) {
              if (gid === 'main') { seenMain724 = true; return; }
              if (!t724TableHasData(st, gid)) return;   /* 空表（识别没用上、也没手填）不导出 */
              var rows724 = t724ExportRows(st, gid);
              if (!rows724.length) return;
              var tag724 = '7_2_4_' + gid;
              if (seenMain724) { after724.push(rows724); atag724.push(tag724); }
              else { before724.push(rows724); btag724.push(tag724); }
            });
            if (b.h && b.h[0] && b.h[0].loc != null) {
              if (before724.length) F.push({ t: 'tableDup', side: 'before', l: b.h[0].loc, tables: before724, tags: btag724 });
              if (after724.length) F.push({ t: 'tableDup', side: 'after', l: b.h[0].loc, tables: after724, tags: atag724 });
            }
          }
          var seq522 = null;
          if (c.id === '5.2.2') {
            var seqTpl = {}, seqIns = {}, seqN = 0;
            if (typeof tbSeq === 'function') {
              try {
                tbSeq(b, bi, st, c.id).forEach(function (ent) {
                  if (!ent || ent.key === 'H') return;
                  seqN++;
                  if (ent.id) seqIns[ent.id] = String(seqN);
                  else if (ent.base != null) seqTpl[ent.base] = String(seqN);
                });
              } catch (eSeq) { seqN = 0; seqTpl = {}; seqIns = {}; }
            }
            seq522 = { tpl: seqTpl, ins: seqIns, n: seqN };
            if (seqN > 0) {
              b.r.forEach(function (row, ri) {
                if (delMap[ri] || seqTpl[ri] == null) return;
                var c0 = row && row[0];
                if (!c0 || c0.loc == null || c0.hid) return;
                F.push({ t: 'cellAll', l: c0.loc, v: seqTpl[ri] });
              });
            } else {
              var seqNoEx = 0;
              b.r.forEach(function (row, ri) {
                if (delMap[ri]) return;
                var c0 = row && row[0];
                if (!c0 || c0.loc == null || c0.hid) return;
                seqNoEx++;
                F.push({ t: 'cellAll', l: c0.loc, v: String(seqNoEx) });
              });
            }
          }
          /* 表格单元格里的复选框 / 文字+填空：整格重写为文本 */
          var ncol2 = spanSum(b.h);
          b.r.forEach(function (row, ri) {
            var pad2 = Math.max(0, ncol2 - spanSum(row)), pos2 = pad2;
            var isDelRow = !!delMap[ri];
            row.forEach(function (cell) {
              var sp2 = cell.s || 1, col2 = pos2;
              pos2 += sp2;
              if (cell.loc == null || cell.hid) return;
              var key2 = 't' + bi + '_' + ri + '_' + col2 + '_' + sp2;
              var evo = st.ev || {};
              if (cell.items && cell.items.length) {
                if (isDelRow) { F.push({ t: 'cellAll', l: cell.loc, v: '' }); return; }
                var cbI = 0, s2 = '', marks2 = [];
                (cell.parts || []).forEach(function (pt) {
                  if (pt.cb) {
                    var mk2 = evo[key2 + '_' + (cbI++)] ? CHK_MARK : '□';
                    s2 += mk2;
                    marks2.push(mk2);
                  } else if (pt.v != null) s2 += pt.v;
                });
                F.push({ t: 'cellChecks', l: cell.loc, marks: marks2, fallback: s2.trim() });
              } else if (cell.cb1) {
                if (isDelRow) { F.push({ t: 'cellAll', l: cell.loc, v: '' }); return; }
                var mkCb2 = evo[key2] ? CHK_MARK : '□';
                F.push({ t: 'cellChecks', l: cell.loc, marks: [mkCb2], fallback: mkCb2 });
              } else if (cell.parts && cell.parts.length) {
                if (isDelRow) { F.push({ t: 'cellAll', l: cell.loc, v: '' }); return; }
                var xi = 0, s3 = '';
                cell.parts.forEach(function (pt) {
                  if (pt.v != null) s3 += pt.v;
                  else s3 += (evo[key2 + '_x' + (xi++)] || '');
                });
                F.push({ t: 'cellAll', l: cell.loc, v: s3.trim() });
              }
            });
          });
          /* 7.2.8：主表最后一行统一写成「建筑能耗降低幅度」；额外表复制到主表后面，
             每张表前写各自的降低幅度，表内同样保留这一行。 */
          if (c.id === '7.2.8' && bi === 2) {
            if (b.r && b.r[3] && b.r[3][0] && b.r[3][0].loc != null) {
              txt(b.r[3][0].loc, '建筑能耗降低幅度', null);
            }
            if (b.h && b.h[0] && b.h[0].loc != null) {
              var extra728 = [], heads728 = [], tags728 = [];
              t728Order(st).forEach(function (gid) {
                if (gid === 'main') return;
                /* 空表（识别没用上、也没手填）不导出，免得 Word 里多出一张空表 */
                var hasN728 = t728TableHasData(st, gid);
                var hasT728 = String((st.ev || {})[t728BldKey(gid)] || '').trim();
                var hasP728 = String((st.ev || {})[t728PctKey(gid)] || '').trim();
                if (!hasN728 && !hasT728 && !hasP728) return;
                extra728.push(t728ExportRows(st, gid));
                tags728.push('7_2_8_' + gid);
                var nv728 = String((st.ev || {})[t728BldKey(gid)] || '').trim();
                var pv728 = String((st.ev || {})[t728PctKey(gid)] || '').trim();
                heads728.push((nv728 ? nv728 + ' ' : '________ ') + '建筑能耗降低幅度：' +
                  (pv728 ? pv728 + ' %' : '________ %'));
              });
              if (extra728.length) F.push({ t: 'tableDup', side: 'after', l: b.h[0].loc, tables: extra728, heads: heads728, tags: tags728 });
            }
          }
          /* 被删除的模板行：导出时清空其中占位，避免留下「点击填写」或旧值 */
          if (st.del && st.del[bi]) {
            Object.keys(st.del[bi]).forEach(function (rkd) {
              var rd2 = +rkd, trow2 = (b.r || [])[rd2];
              if (!trow2) return;
              trow2.forEach(function (cell) {
                if (!cell || cell.hid || cell.loc == null) return;
                if (cell.items || (cell.parts && cell.parts.length)) return;
                if (cell.cb1) return;
                txt(cell.loc, '', '点击填写');
              });
            });
          }
          /* 用户新增的表格行：导出时按模板行克隆并回填 */
          var insL = (st.ins && st.ins[bi]) || [];
          if (insL.length) {
            var baseOf = {};
            insL.forEach(function (o) { baseOf[o.id] = o; });
            /* 按界面 tbSeq 的显示顺序导出新增行（父行后紧跟其子行），不能按创建顺序，
               否则插入父行后新增的子行在界面排在后面、在 Word 里却排到前面 */
            var orderedIns = [], seenIns = {};
            if (typeof tbSeq === 'function') {
              try {
                tbSeq(b, bi, st, c.id).forEach(function (ent) {
                  if (!ent || !ent.id || seenIns[ent.id] || !baseOf[ent.id]) return;
                  seenIns[ent.id] = 1;
                  orderedIns.push(baseOf[ent.id]);
                });
              } catch (eIns) { orderedIns = []; seenIns = {}; }
            }
            if (!orderedIns.length) orderedIns = insL;
            var byBase = {}, baseOrder = [];
            orderedIns.forEach(function (o) {
              var aa = o.after;
              var guard = 0;
              while (aa && aa.charAt(0) === 'a' && baseOf[aa] && guard++ < 50) aa = baseOf[aa].after;
              var rb = (aa && aa.charAt(0) === 'b') ? +aa.slice(1) : -1;
              /* 兼容旧状态里被改挂到表头 H 的新增行：按第一张可用模板行导出，不能丢行 */
              if (rb < 0 && aa === 'H') {
                for (var rh = 0; rh < (b.r || []).length; rh++) {
                  if (b.r[rh] && btOK(b.r[rh][0], c.id)) { rb = rh; break; }
                }
              }
              if (rb < 0) return;
              if (!byBase[rb]) { byBase[rb] = []; baseOrder.push(rb); }
              byBase[rb].push(o);
            });
            baseOrder.forEach(function (rb) {
              var trow = (b.r || [])[rb];
              if (!trow) return;
              if (!btOK(trow[0], c.id)) return;
              var anchorLoc = null;
              trow.forEach(function (x) { if (anchorLoc == null && x && x.loc != null && !x.hid) anchorLoc = x.loc; });
              if (anchorLoc == null) return;
              var ncol3 = spanSum(b.h), rowVals = [], rowAlls = [];
              byBase[rb].forEach(function (o) {
                var pad3 = Math.max(0, ncol3 - spanSum(o.cells || [])), pos3 = pad3, rv = [], ra = [];
                /* 左侧纵向合并占位格在 XML 中仍对应 <w:tc>，推入 null 保持原样不覆盖 */
                for (var pi3 = 0; pi3 < pad3; pi3++) { rv.push(null); ra.push(false); }
                (o.cells || []).forEach(function (cell) {
                  if (!cell) return;
                  var sp3 = cell.s || 1, col3 = pos3;
                  pos3 += sp3;
                  if (cell.hid) { rv.push(null); ra.push(false); return; }
                  var key3 = 't' + bi + '_' + o.id + '_' + col3 + '_' + sp3;
                  var evm = st.ev || {};
                  if (c.id === '5.2.2' && col3 === 0) {
                    rv.push(seq522 && seq522.ins[o.id] != null ? seq522.ins[o.id] : '');
                    ra.push(true);
                    return;
                  }
                  if (cell.items) {
                    /* 新增行沿用模板单元格的 parts，按用户勾选拼出「☑项目 □项目」；
                       旧数据没有 parts 时按 items 顺序兜底。 */
                    var cbI2 = 0, itemTxt = '';
                    (cell.parts || []).forEach(function (pt) {
                      if (!pt) return;
                      if (pt.cb) itemTxt += (evm[key3 + '_' + (cbI2++)] ? CHK_MARK : '□');
                      else if (pt.v != null) itemTxt += pt.v;
                    });
                    if (!cell.parts || !cell.parts.length) {
                      cell.items.forEach(function (it, ii) {
                        itemTxt += (evm[key3 + '_' + ii] ? CHK_MARK : '□') + it;
                      });
                    } else if (cbI2 < cell.items.length) {
                      for (var ii2 = cbI2; ii2 < cell.items.length; ii2++) {
                        itemTxt += (evm[key3 + '_' + ii2] ? CHK_MARK : '□') + cell.items[ii2];
                      }
                    }
                    rv.push(itemTxt.trim());
                    ra.push(true);
                    return;
                  }
                  if (cell.cb1) { rv.push(evm[key3] ? CHK_MARK : '□'); ra.push(true); return; }
                  if (cell.parts && cell.parts.length) {
                    var xs = 0, buf = '';
                    cell.parts.forEach(function (pt) {
                      if (pt.v != null) buf += pt.v;
                      else buf += (evm[key3 + '_x' + (xs++)] || '');
                    });
                    rv.push(buf.trim());
                    ra.push(true);
                    return;
                  }
                  rv.push(evm[key3] || '');
                  ra.push(false);
                });
                rowVals.push(rv);
                rowAlls.push(ra);
              });
              if (rowVals.length) F.push({ t: 'rowDup', l: anchorLoc, rows: rowVals, alls: rowAlls,
                tag: 'row_' + c.id.replace(/\./g, '_') + '_' + bi + '_b' + rb });
            });
          }
        }
        else if (b.t === 'mix' && b.parts) {
          var msel = st.ev || {}, mvals = [], mhas = false, mk = 0, mwithPh = '';
          /* 7.2.8 的「建筑能耗降低幅度：__ %」：楼栋写在前面，整段重写成
             「楼栋（或下划线） 建筑能耗降低幅度：__ %」，避免只填了百分比、
             前面留不出可填写的下划线。 */
          if (c.id === '7.2.8' && bi === 1 && !b.parts.some(function (x) { return x.cb; })) {
            var nm728m = String(msel['t2_name'] || '').trim();
            var pct728m = String(msel['m1_0'] || '').trim();
            var pfx728m = (nm728m ? nm728m + ' ' : '________ ') + '建筑能耗降低幅度：';
            F.push({
              t: 'paraAll', old: '建筑能耗降低幅度：点击填写 %', scope: c.id,
              v: pfx728m + (pct728m ? pct728m + ' %' : '\u3000\u3000\u3000\u3000 %'),
              segs: [{ v: pfx728m }, { v: pct728m, u: 1 }, { v: ' %' }]
            });
            return;
          }
          /* 7.2.15：模板里「□混凝土结构 / □钢结构 / □混合结构」三个勾选框就是三张得分表的标题段（带 ActiveX 控件），
             界面上已移到得分自评标题前（bt715_0/1/2），导出按勾选状态重写成「☑/□ + 结构名」 */
          if (c.id === '7.2.15' && (bi === 0 || bi === 8 || bi === 13)) {
            var k715 = bi === 0 ? 0 : (bi === 8 ? 1 : 2);
            var lbl715 = b.parts.map(function (x) { return x.v != null ? x.v : ''; }).join('');
            var on715 = t715On(msel, k715);
            F.push({ t: 'paraByText', old: lbl715, v: (on715 ? CHK_MARK : '□') + lbl715, scope: c.id });
            return;
          }
          var hasCb2 = b.parts.some(function (x) { return x.cb; });
          if (hasCb2) {
            /* 段落内带方框：整段重写成「☑/□ + 文字」。
               同时含行内输入位（如「原因____」「数量____个」）时额外带结构化片段，
               导出端按模板保留输入位的等宽空白与单下划线，不再把空白/下划线一起抹掉。 */
            var ci4 = 0, mk2 = 0, cbOn = false, valOn = false, outTxt = '', keyTxt = '', outSegs = [];
            b.parts.forEach(function (pt) {
              if (pt.br) { outTxt += '\n'; outSegs.push({ br: 1 }); return; }   /* 段内换行：导出时换成 Word 的换行符 */
              if (pt.cb) {
                var o2 = !!msel['mc' + bi + '_' + (ci4++)];
                if (o2) cbOn = true;
                var cbTxt = (o2 ? CHK_MARK : '□');
                outTxt += cbTxt;
                outSegs.push({ v: cbTxt });
              } else if (pt.v != null) {
                outTxt += pt.v;
                outSegs.push({ v: pt.v });
                keyTxt += pt.v;
              } else {
                var fv = msel['m' + bi + '_' + (mk2++)] || '';
                if (fv) valOn = true;
                outTxt += fv;
                outSegs.push({ v: fv, u: 1 });
                keyTxt += '点击填写';
              }
            });
            if (cbOn || valOn) F.push({ t: 'paraAll', old: keyTxt, v: outTxt, segs: outSegs, scope: c.id });
          } else {
            b.parts.forEach(function (pt) {
              if (pt.br) { mwithPh += '\n'; return; }
              if (pt.v != null) mwithPh += pt.v;
              else {
                var mv2 = msel['m' + bi + '_' + (mk++)] || '';
                if (mv2) mhas = true;
                mvals.push(mv2);
                mwithPh += '点击填写';
              }
            });
            var mixOrd = mixOcc[mwithPh] || 0;
            mixOcc[mwithPh] = mixOrd + 1;
            if (mhas) F.push({ t: 'paraFill', old: mwithPh, vals: mvals, scope: c.id, occ: mixOrd });
          }
        }
        else if (b.t === 'opts' && b.raw) {
          var sel = st.ev || {};
          var anySel = false;
          var parts2 = b.items.map(function (it, ii) {
            var on = !!sel['o' + bi + '_' + ii];
            if (on) anySel = true;
            var extra = '';
            if (/^其他/.test(String(it))) {          /* 「其他」后面的手填内容一起写进报告 */
              var tv = sel['o' + bi + '_' + ii + '_t'] || '';
              if (tv) { extra = '：' + tv; if (!on) { on = true; anySel = true; } }
            }
            return (on ? CHK_MARK : '□') + it + extra;   /* 未选的也显式给 □，和模板复选框样式一致 */
          });
          var hd = String(b.q || lastP || '');
          var optKey = hd + '\u0001' + b.raw;
          var optOrd = optOcc[optKey] || 0;
          optOcc[optKey] = optOrd + 1;
          if (anySel) {
            /* 模板段落是「题干 + 选项」，parts2 只有选项；无论 b.raw 是否含题干，
               v 始终带题干 hd，由引擎根据目标段落是否含题干决定写 v 还是 vOpts */
            F.push({ t: 'paraByText', old: b.raw, v: hd + parts2.join('、'),
              vOpts: parts2.join('、'), scope: c.id, head: hd, occ: optOrd });
          }
        }
      });
      (c.mt || []).forEach(function (m, i) {
        txt(m.loc, (st.mt && st.mt[i]) ? CHK_MARK : '□', null);
      });
      (c.att || []).forEach(function (rowLocs, ri) {
        (rowLocs || []).forEach(function (loc, ci) {
          if (loc == null) return;
          txt(loc, ((st.att[ri] || [])[ci]) || '', '单击此处输入文字');
        });
      });
      /* 实际提交材料超出模板固定行数的新增行：克隆模板最后一行并回填，避免界面/汇总表有 10 行而报告只导出 9 行 */
      var attTpl = c.att || [];
      var attExtra = (st.att || []).slice(attTpl.length);
      if (attTpl.length && attExtra.length) {
        var attLast = attTpl[attTpl.length - 1] || [];
        var attAnchor = null;
        attLast.forEach(function (loc) { if (attAnchor == null && loc != null) attAnchor = loc; });
        if (attAnchor != null) {
          var attVals = [], attAlls = [];
          attExtra.forEach(function (row) {
            var rv = [], ra = [];
            for (var ci = 0; ci < attLast.length; ci++) {
              rv.push(row && row[ci] != null ? String(row[ci]) : '');
              ra.push(true);
            }
            attVals.push(rv);
            attAlls.push(ra);
          });
          if (attVals.length) F.push({
            t: 'rowDup', l: attAnchor, rows: attVals, alls: attAlls,
            tag: 'att_' + c.id.replace(/\./g, '_')
          });
        }
      }
    });

    /* 二、项目效果图：两张图 */
    var sc = S.scene || {};
    /* 模板里「二、项目效果图」的两张图固定在第 80 / 81 个单元格；
       data.js 的 meta.loc 没给 scene 时用这个兜底，避免上传了却导不进报告 */
    var LS = L.scene || { img1: { tc: 80 }, img2: { tc: 81 } };
    if (LS) {
      /* 两张图在模板里是同页上下两个格子（高 10.15cm / 9.6cm）。
         高度限到 9.4cm，图再大也不会把第二个格子顶到下一页、把图注留在上一页 */
      if (LS.img1 && sc.img1 && sc.img1.data) {
        F.push({ t: 'img', l: LS.img1.tc, data: sc.img1.data, ext: sc.img1.ext || 'jpeg', maxW: 12, maxH: 9.4 });
      }
      if (LS.img2 && sc.img2 && sc.img2.data) {
        F.push({ t: 'img', l: LS.img2.tc, data: sc.img2.data, ext: sc.img2.ext || 'jpeg', maxW: 12, maxH: 9.4 });
      }
    }
    return F;
  }


  /* ================= 导入历史报告（.docx）=================
     导出时按「模板里第几个单元格 / 第几段」写入，这里用同一套索引反向读回来。
     只支持本软件导出的报告（模板结构一致才可定位）。 */
  function scanRanges(xml, re) {
    var opens = [], out = [], m;
    re.lastIndex = 0;
    while ((m = re.exec(xml)) !== null) {
      if (m[0].charAt(1) === '/') {
        var st = opens.pop();
        if (st != null) out.push([st, m.index + m[0].length]);
      } else {
        var gt = xml.indexOf('>', m.index);
        if (gt > m.index && xml.charAt(gt - 1) === '/') out.push([m.index, gt + 1]);
        else opens.push(m.index);
      }
    }
    return out;
  }
  function unescXml(v) {
    return String(v).replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      /* Word 重存或第三方工具常把空格、特殊符号写成数字实体（&#160; / &#xA0;），
         不还原会原样留在读出来的文字里，后续匹配和回填都会串位 */
      .replace(/&#x([0-9a-fA-F]{1,6});/g, function (all, hex) {
        var cp = parseInt(hex, 16);
        return (cp > 0 && cp <= 0x10FFFF) ? String.fromCodePoint(cp) : all;
      })
      .replace(/&#(\d{1,7});/g, function (all, dec) {
        var cp = parseInt(dec, 10);
        return (cp > 0 && cp <= 0x10FFFF) ? String.fromCodePoint(cp) : all;
      })
      .replace(/&amp;/g, '&');
  }
  function rangeText(xml, r) {
    if (!r) return '';
    var seg = xml.slice(r[0], r[1]);
    /* Word 用 <w:br/> 表示软换行、用多个 <w:p> 表示段落换行。两者都必须保留换行符，
       否则「一层<br/>二层」或多行项目简介会被拼成一行。 */
    var re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/?>|<w:cr\b[^>]*\/?>|<w:tab\b[^>]*\/?>|<\/w:p\s*>|<w:p\b[^>]*\/>/g;
    var out = [], m;
    while ((m = re.exec(seg)) !== null) {
      if (m[1] != null) out.push(unescXml(m[1].replace(/<[^>]+>/g, '')));
      else if (/^<w:tab\b/i.test(m[0])) out.push('\t');
      else if (/^<w:(?:br|cr)\b/i.test(m[0])) out.push('\n');
      else if (/^<\/w:p\b/i.test(m[0])) {
        if (out.length && !/\n$/.test(out[out.length - 1])) out.push('\n');
      }
    }
    return out.join('');
  }

  /* 表格评价要点：按 buildFills 的键 t{bi}_{ri}_{col}_{span} 反向读取。
     这些单元格可能同时含复选框和行内填空，不能只按普通段落选项处理。 */
  function findLitRaw(src, lit, from) {
    var clean = String(lit).replace(/[\s\u3000]/g, '');
    if (!clean) return null;
    var pat = clean.split('').map(escRe).join('[\\s\\u3000]*');
    var reL = new RegExp(pat, 'g');
    reL.lastIndex = from || 0;
    var ml = reL.exec(src);
    return ml ? [ml.index, ml.index + ml[0].length] : null;
  }
  /* 同一段固定文字的全部出现位置：用于带回溯的段落回读，用户正文里本身含有
     「）」「个」等后续分隔文字时不能见第一个就截断 */
  function findAllLitRaw(src, lit, from) {
    var clean = String(lit).replace(/[\s\u3000]/g, '');
    if (!clean) return [];
    var pat = clean.split('').map(escRe).join('[\\s\\u3000]*');
    var reL = new RegExp(pat, 'g');
    reL.lastIndex = from || 0;
    var out = [], ml;
    while ((ml = reL.exec(src)) !== null) {
      out.push([ml.index, ml.index + ml[0].length]);
      if (!ml[0].length) reL.lastIndex++;
    }
    return out;
  }
  function evNorm(v) { return String(v == null ? '' : v).replace(/[\s\u3000]/g, ''); }
  function parseCellEv(cell, key, raw, got, allowPlain) {
    var text = String(raw || '').replace(/[\s\u3000]/g, '');
    if (!text) return;
    if (!cleanImportValue(text)) return;
    if (cell.items && cell.items.length) {
      var cbI = 0, p = 0;
      (cell.parts || []).forEach(function (pt) {
        if (!pt) return;
        if (pt.cb) {
          var m = /[√☑✓□☐]/.exec(text.slice(p));
          if (m) {
            if (isChkMark(m[0])) got.ev[key + '_' + cbI] = true;
            p += m.index + m[0].length;
          }
          cbI++;
        } else if (pt.v != null) {
          var lit = String(pt.v).replace(/[\s\u3000]/g, '');
          if (lit) {
            var j = text.indexOf(lit, p);
            if (j >= 0) p = j + lit.length;
          }
        }
      });
      if (!cell.parts || !cell.parts.length) {
        cell.items.forEach(function (it, ii) {
          var lit2 = String(it).replace(/[\s\u3000]/g, '');
          if (lit2 && new RegExp(CHK_RE_SRC + escRe(lit2) + '(?:$|[、，,√☑✓□☐:：])').test(text)) got.ev[key + '_' + ii] = true;
        });
      }
      return;
    }
    if (cell.cb1) {
      if (/[√☑✓]/.test(text)) got.ev[key] = true;
      return;
    }
    if (cell.parts && cell.parts.length) {
      var rawStr = String(raw || ''), xi = 0, p2 = 0;
      cell.parts.forEach(function (pt, pi) {
        if (!pt) return;
        if (pt.v != null) {
          var hitL = findLitRaw(rawStr, pt.v, p2);
          if (hitL) p2 = hitL[1];
        } else if (pt.in) {
          var idx = xi++;
          var nextLit = '';
          for (var pj = pi + 1; pj < cell.parts.length; pj++) {
            var np = cell.parts[pj];
            if (np && np.v != null) {
              var nl = String(np.v).replace(/[\s\u3000]/g, '');
              if (nl) { nextLit = np.v; break; }
            }
          }
          var hitN = nextLit ? findLitRaw(rawStr, nextLit, p2) : null;
          var end = hitN ? hitN[0] : rawStr.length;
          var val = rawStr.slice(p2, end).trim();
          if (cleanImportValue(val)) got.ev[key + '_x' + idx] = val;
          p2 = end;
        }
      });
      return;
    }
    if (allowPlain) {
      var pv = String(raw == null ? '' : raw).trim();
      if (!/^选择一项[。.]?$/.test(pv)) got.ev[key] = pv;   /* 占位文字不算填写 */
    }
  }
  function parseTbEv(b, bi, got, tcText) {
    var ncol = spanSum(b.h || []);
    (b.r || []).forEach(function (row, ri) {
      var pad = Math.max(0, ncol - spanSum(row)), pos = pad;
      (row || []).forEach(function (cell) {
        if (!cell) return;
        var sp = cell.s || 1, col = pos;
        pos += sp;
        if (cell.loc == null || cell.hid) return;
        /* 带固定文字的单元格（如「管材」「管线」）不是输入项；但「选择一项。」是下拉占位，要读回来 */
        var phOnly = /^选择一项[。.]?$/.test(String(cell.v || ''));
        if (cell.v && !phOnly && !cell.items && !cell.cb1 && !(cell.parts && cell.parts.length)) return;
        var key = 't' + bi + '_' + ri + '_' + col + '_' + sp;
        parseCellEv(cell, key, tcText(cell.loc), got, true);
      });
    });
  }
  var REPORT_LABELS = {
    name: '项目名称：', builder: '建设单位名称：', partner: '参与单位名称：',
    type: '建筑类型：', level: '项目自评等级：'
  };

  function parseDocxReport(xml, ctx, images) {
    ctx = ctx || {};
    var D = ctx.D, CS = ctx.CS, BY = ctx.BY, stTables = ctx.stTables, SPECIAL = ctx.SPECIAL || {};
    var allTcsRaw = scanRanges(xml, /<w:tc(?=[\s>])|<\/w:tc>/g);
    /* 只保留最外层单元格：嵌套表格里的小格如果算进 loc 序号，模板定位会整体右移。
       外层 tc 的区间完整包住内层 tc，所以按起点顺序扫、只要起点落在上一个区间内就丢掉即可。 */
    var allTcs = [], tcEnd = -1;
    allTcsRaw.forEach(function (tc) { if (tc[0] >= tcEnd) { allTcs.push(tc); tcEnd = tc[1]; } });
    var ps = scanRanges(xml, /<w:p(?=[\s>])|<\/w:p>/g);
    /* 标记表格单元格内的段落：评价要点的 mix/opts 段落只应从正文段落匹配，
       不能误吃表格里被保留的多段选项文字（如 6.2.3 步行距离表）。 */
    var pInTc = new Array(ps.length);
    (function () {
      var ti = 0;
      for (var pi0 = 0; pi0 < ps.length; pi0++) {
        while (ti < allTcs.length && allTcs[ti][1] <= ps[pi0][0]) ti++;
        if (ti < allTcs.length && allTcs[ti][0] <= ps[pi0][0] && ps[pi0][1] <= allTcs[ti][1]) pInTc[pi0] = true;
      }
    })();
    var tcs = allTcs;
    /* 第一重校准：克隆出来的新增行（<!--gb_dup-->）、克隆整表（<!--gb_dup_tbl-->
       或 tblPr 里的 gb_tbl 替代文字 / _gb_tbl_ 隐藏书签）里的 <w:tc> 全部剔除，
       剩余单元格序号才会和模板 100% 对齐。
       注释会被 Word/WPS 重存剥掉，替代文字和书签不会，所以三种标记都要认。 */
    var hasRowMarker = xml.indexOf('<!--gb_dup-->') >= 0;
    var hasTagRow = xml.indexOf('w:name="_gb_row_') >= 0;
    var hasTblMarker = xml.indexOf('<!--gb_dup_tbl-->') >= 0;
    var hasTagTbl = xml.indexOf('gb_tbl:') >= 0 || xml.indexOf('w:name="_gb_tbl_') >= 0;
    var hasDupMarker = hasRowMarker || hasTagRow || hasTblMarker || hasTagTbl;
    if (hasDupMarker) {
      var dupRanges = [];
      if (hasRowMarker || hasTagRow) {
        var allTrs = scanRanges(xml, /<w:tr(?=[\s>])|<\/w:tr>/g);
        allTrs.forEach(function (tr) {
          var pre = xml.slice(Math.max(0, tr[0] - 32), tr[0]);
          var head = xml.slice(tr[0], Math.min(tr[1], tr[0] + 2000));
          if (/<!--gb_dup-->\s*$/.test(pre) || /w:name="_gb_row_/.test(head)) dupRanges.push(tr);
        });
      }
      if (hasTblMarker || hasTagTbl) {
        var allTbls = scanRanges(xml, /<w:tbl(?=[\s>])|<\/w:tbl>/g);
        allTbls.forEach(function (tb) {
          var pre = xml.slice(Math.max(0, tb[0] - 40), tb[0]);
          var head = xml.slice(tb[0], Math.min(tb[1], tb[0] + 4000));
          if (/<!--gb_dup_tbl-->\s*$/.test(pre) || /<w:tblCaption\b[^>]*w:val="gb_tbl:/.test(head) ||
            /w:name="_gb_tbl_/.test(head)) dupRanges.push(tb);
        });
      }
      if (dupRanges.length) {
        tcs = allTcs.filter(function (tc) {
          for (var di = 0; di < dupRanges.length; di++) {
            if (tc[0] >= dupRanges[di][0] && tc[1] <= dupRanges[di][1]) return false;
          }
          return true;
        });
      }
    }
    /* 第二重兜底校准（兼容旧版导出或经 Word 重存剥离注释的报告）：
       按模板各评价要点表 b.t==='tb' 的行数对比所属 <w:tbl> 实际行数，累加多出的 <w:tc> 偏移量。 */
    var tcShifts = [];
    if (!hasDupMarker) {
      var tbls = scanRanges(xml, /<w:tbl(?=[\s>])|<\/w:tbl>/g);
      var trs2 = scanRanges(xml, /<w:tr(?=[\s>])|<\/w:tr>/g);
      /* 仅保留顶层表格，避免嵌套表格干扰行数统计 */
      tbls.sort(function (a, b) { return a[0] - b[0]; });
      var topTbls = [], tblEnd = -1;
      tbls.forEach(function (tb) { if (tb[0] >= tblEnd) { topTbls.push(tb); tblEnd = tb[1]; } });
      /* 为每个顶层表格归集顶层行与单元格 */
      var tblMeta = topTbls.map(function (tb) {
        var rows = [];
        trs2.forEach(function (tr) { if (tr[0] >= tb[0] && tr[1] <= tb[1]) rows.push(tr); });
        rows.sort(function (a, b) { return a[0] - b[0]; });
        var topRows = [], rEnd = -1;
        rows.forEach(function (tr) { if (tr[0] >= rEnd) { topRows.push(tr); rEnd = tr[1]; } });
        return { range: tb, rows: topRows };
      });
      var evTables = [];
      CS.forEach(function (c) {
        (c.ev || []).forEach(function (b) {
          if (b.t !== 'tb' || !b.r || !b.r.length) return;
          var bMin = Infinity, bMax = -1;
          b.r.forEach(function (row) {
            (row || []).forEach(function (cell) {
              if (cell && cell.loc != null && !cell.hid) {
                if (cell.loc < bMin) bMin = cell.loc;
                if (cell.loc > bMax) bMax = cell.loc;
              }
            });
          });
          if (bMin < Infinity && bMax >= bMin) evTables.push({ bMin: bMin, bMax: bMax, rLen: b.r.length });
        });
      });
      /* 实际提交材料模板的额外行克隆后，同样会推后后面条文的单元格序号；
         兼容旧版/Word 重存把 gb_dup 标记全剥掉的情况，一并纳入行数差补偿。 */
      CS.forEach(function (c) {
        if (!c.att || !c.att.length) return;
        var aMin = Infinity, aMax = -1;
        c.att.forEach(function (row) {
          (row || []).forEach(function (loc) {
            if (loc == null) return;
            if (loc < aMin) aMin = loc;
            if (loc > aMax) aMax = loc;
          });
        });
        if (aMin < Infinity && aMax >= aMin) evTables.push({ bMin: aMin, bMax: aMax, rLen: c.att.length });
      });
      evTables.sort(function (a, b) { return a.bMin - b.bMin; });
      var accShift = 0;
      evTables.forEach(function (et) {
        var tc = tcs[et.bMin + accShift];
        if (!tc) return;
        var tm = null;
        for (var ti = 0; ti < tblMeta.length; ti++) {
          if (tc[0] >= tblMeta[ti].range[0] && tc[1] <= tblMeta[ti].range[1]) { tm = tblMeta[ti]; break; }
        }
        if (!tm || !tm.rows.length) return;
        var h0 = -1;
        for (var ri = 0; ri < tm.rows.length; ri++) {
          if (tc[0] >= tm.rows[ri][0] && tc[1] <= tm.rows[ri][1]) { h0 = ri; break; }
        }
        if (h0 < 0) return;
        var tplRows = h0 + et.rLen;
        if (tm.rows.length > tplRows) {
          var extraStart = tm.rows[tplRows][0], extraEnd = tm.range[1], extraTcs = 0;
          for (var ci = et.bMin + accShift; ci < tcs.length; ci++) {
            if (tcs[ci][0] >= extraEnd) break;
            if (tcs[ci][0] >= extraStart && tcs[ci][1] <= extraEnd) extraTcs++;
          }
          if (extraTcs > 0) {
            tcShifts.push({ after: et.bMax, delta: extraTcs });
            accShift += extraTcs;
          }
        }
      });
    }
    var mapLoc = function (i) {
      if (i == null || !tcShifts.length) return i;
      var k = i;
      for (var si = 0; si < tcShifts.length; si++) {
        if (i > tcShifts[si].after) k += tcShifts[si].delta;
        else break;
      }
      return k;
    };
    var tcText = function (i) {
      var k = mapLoc(i);
      return (k == null || !tcs[k]) ? '' : rangeText(xml, tcs[k]).trim();
    };

    /* ===== 克隆表 / 克隆行回读（多栋楼分表、界面新增行） =====
       导出时克隆表在 tblPr 里写了 tblCaption（gb_tbl:条文_分组），克隆行在首格挂了隐藏书签；
       Word / WPS 重存会把 <!--gb_dup--> 注释剥掉，但替代文字和书签会留下。
       所以这里优先认标记，没有标记才退回“紧邻主表 / 超出模板行数”的结构推断。 */
    var tblAll = scanRanges(xml, /<w:tbl(?=[\s>])|<\/w:tbl>/g).sort(function (a, b) { return a[0] - b[0]; });
    var topTbls = [], tEnd = -1;
    tblAll.forEach(function (r) { if (r[0] >= tEnd) { topTbls.push(r); tEnd = r[1]; } });
    var nestedTbls = tblAll.filter(function (r) { return topTbls.indexOf(r) < 0; });
    var trAll = scanRanges(xml, /<w:tr(?=[\s>])|<\/w:tr>/g)
      .sort(function (a, b) { return a[0] - b[0]; });
    var inRange = function (r, o) { return !!r && !!o && r[0] >= o[0] && r[1] <= o[1]; };
    var rowsOfTbl = function (tb) {
      return trAll.filter(function (tr) {
        if (!inRange(tr, tb)) return false;
        for (var i = 0; i < nestedTbls.length; i++) {
          if (inRange(nestedTbls[i], tb) && inRange(tr, nestedTbls[i])) return false;
        }
        return true;
      });
    };
    /* 一行里的单元格按网格列号排：合并格用 gridSpan 折算，嵌套表格里的格子不算 */
    var cellsOfRow = function (tr, tb) {
      var out2 = [], pos = 0;
      allTcs.forEach(function (tc) {
        if (!inRange(tc, tr)) return;
        for (var i = 0; i < nestedTbls.length; i++) {
          if (inRange(nestedTbls[i], tb) && inRange(tc, nestedTbls[i])) return;
        }
        var seg = xml.slice(tc[0], tc[1]);
        var gsx = /<w:gridSpan\b[^>]*w:val="(\d+)"/.exec(seg);
        var spx = gsx ? Math.max(1, +gsx[1] || 1) : 1;
        out2.push({ r: tc, col: pos, span: spx, text: rangeText(xml, tc) });
        pos += spx;
      });
      return out2;
    };
    var tagOfTbl = function (tb) {
      var seg = xml.slice(tb[0], tb[1]);
      var m = /<w:tblCaption\b[^>]*w:val="gb_tbl:([^"]+)"/.exec(seg);
      if (m) return m[1];
      var m2 = /w:name="_gb_tbl_([^"]+)"/.exec(seg);
      return m2 ? m2[1] : '';
    };
    var tblOfLoc = function (loc) {
      var tc = tcs[mapLoc(loc)];
      if (!tc) return null;
      for (var i = 0; i < topTbls.length; i++) if (inRange(tc, topTbls[i])) return topTbls[i];
      return null;
    };
    var paraBefore = function (tb) {
      var best = null;
      for (var i = 0; i < ps.length; i++) if (ps[i][1] <= tb[0] && (!best || ps[i][1] > best[1])) best = ps[i];
      return best;
    };
    var firstLocOf = function (b) {
      var loc = null;
      ((b && b.h) || []).forEach(function (cell) {
        if (loc == null && cell && cell.loc != null && !cell.hid) loc = cell.loc;
      });
      if (loc != null) return loc;
      ((b && b.r) || []).forEach(function (row) {
        if (loc != null) return;
        (row || []).forEach(function (cell) {
          if (loc == null && cell && cell.loc != null && !cell.hid) loc = cell.loc;
        });
      });
      return loc;
    };
    /* 新增行的 cells 结构和界面「增加一行」完全一致；app.js 会通过 ctx 传进来，这里留一份同规则兜底 */
    var cloneInsCellsFn = function (cells) {
      if (ctx.cloneInsCells) return ctx.cloneInsCells(cells);
      var clonePart = function (p) {
        if (!p) return {};
        if (p.cb) return { cb: 1 };
        if (p.in) return { in: 1 };
        if (p.br) return { br: 1 };
        if (p.v != null) return { v: p.v };
        return {};
      };
      return (cells || []).map(function (cell) {
        if (!cell) return { v: '', s: 1, add: 1 };
        var sp = cell.s || 1;
        if (cell.hid || cell.rs > 1) return { hid: 1, s: sp };
        var o = { s: sp, add: 1 };
        if (cell.items) {
          o.items = cell.items.slice();
          if (cell.parts) o.parts = cell.parts.map(clonePart);
        } else if (cell.parts) o.parts = cell.parts.map(clonePart);
        else if (cell.cb1) o.cb1 = 1;
        else o.v = '';
        if (cell.bt) o.bt = cell.bt;
        return o;
      });
    };

    /* 7.2.4 / 7.2.8 的额外分表：读回楼栋名、降幅和逐格数值，按文档顺序重建 g1、g2… */
    var readGroupTables = function (cid, b, bi, got) {
      var is724 = cid === '7.2.4';
      var pre = is724 ? '7_2_4_' : '7_2_8_';
      var loc0 = firstLocOf(b);
      var mainTb = loc0 == null ? null : tblOfLoc(loc0);
      if (!mainTb) return;
      var clones = [], tagCnt = 0;
      topTbls.forEach(function (tb) {
        if (tb === mainTb) return;
        var tg = tagOfTbl(tb);
        if (tg && tg.indexOf(pre) === 0) { clones.push(tb); tagCnt++; }
      });
      var tagCnt0 = tagCnt;
      if (!clones.length) {
        /* 无标记兜底：只认紧挨主表、行数吻合的相邻表，结构不像就停 */
        var want0 = 1 + ((b.r || []).length);
        /* 无标记时只往主表后面找：7.2.4 的额外表可能放在主表前面，而没有注释时
           前面那些表会把后面所有单元格的 loc 序号整体推后，主表反而认错。
           宁可少回读，也不能把别的条文的表当成楼栋分表。 */
        var h0Want = String((b.h && b.h[0] && b.h[0].v) || '').replace(/[\s\u3000]/g, '');
        var looksLikeClone = function (cand, rws) {
          if (rws.length !== want0) return false;
          var cx0 = cellsOfRow(rws[0], cand);
          var h0 = cx0.length ? String(cx0[0].text || '').replace(/[\s\u3000]/g, '') : '';
          if (is724) {
            /* 7.2.4 表头第一格是楼栋名；再要求第一行数据里至少有一个数，排除同列数的说明表 */
            if (!h0 || h0.length > 30) return false;
            var cx1 = cellsOfRow(rws[1], cand), num = 0;
            cx1.forEach(function (c) { if (/\d/.test(String(c.text || ''))) num++; });
            return num > 0;
          }
          if (h0Want && h0 && h0 !== h0Want) return false;
          /* 7.2.8 克隆表上方必带「建筑能耗降低幅度」说明段，再要求第一行有数字，
             两者同时满足才认，避免把相邻条文的 4 列表当成楼栋分表 */
          var pv = paraBefore(cand);
          if (!(pv && rangeText(xml, pv).indexOf('建筑能耗降低幅度') >= 0)) return false;
          var cx2 = cellsOfRow(rws[1], cand), num2 = 0;
          cx2.forEach(function (c) { if (/\d/.test(String(c.text || ''))) num2++; });
          return num2 > 0;
        };
        var mi = topTbls.indexOf(mainTb);
        got.__dbg = got.__dbg || {};
        got.__dbg[cid] = { tagged: tagCnt0, fallback: true, mi: mi };
        var grab = function (step) {
          var got2 = [];
          var i2 = mi + step;
          while (i2 >= 0 && i2 < topTbls.length) {
            var cand = topTbls[i2];
            var rws = rowsOfTbl(cand);
            if (!rws.length || !looksLikeClone(cand, rws)) break;
            got2.push(cand);
            i2 += step;
          }
          return got2;
        };
        clones = grab(1);   /* 无标记时只向主表后面找：往前容易被 7.2.3 之类的相邻表骗到 */
      }
      if (!clones.length) return;
      clones.sort(function (a, b2) { return a[0] - b2[0]; });
      got.__dbg = got.__dbg || {};
      got.__dbg[cid] = { tagged: tagCnt0, fallback: !tagCnt0, total: clones.length };

      var ncol = spanSum(b.h || []);
      var groups = [];
      clones.forEach(function (tb) {
        var rws = rowsOfTbl(tb);
        var want = 1 + ((b.r || []).length);
        if (rws.length < want) return;
        var headCells = cellsOfRow(rws[0], tb);
        var name = '', pct = '';
        if (is724) {
          name = headCells.length ? String(headCells[0].text || '').trim() : '';
        } else {
          var pb = paraBefore(tb);
          var ptxt = pb ? rangeText(xml, pb).replace(/[\s\u3000]/g, '') : '';
          var mp = /^(.*?)建筑能耗降低幅度[：:]?([-−－+]?\d+(?:\.\d+)?)?%?/.exec(ptxt);
          if (mp) {
            name = String(mp[1] || '').replace(/_+/g, '').trim();
            pct = String(mp[2] || '').replace(/[−－]/g, '-').trim();
          }
        }
        var tmp = { ev: {} };
        (b.r || []).forEach(function (row, ri) {
          var cr = rws[1 + ri];
          if (!cr) return;
          var cellsX = cellsOfRow(cr, tb);
          var pad = Math.max(0, ncol - spanSum(row)), pos = pad;
          (row || []).forEach(function (cell, ci) {
            if (!cell) return;
            var sp = cell.s || 1, col = pos; pos += sp;
            if (cell.loc == null || cell.hid) return;
            var phOnly = /^选择一项[。.]?$/.test(String(cell.v || ''));
            if (cell.v && !phOnly && !cell.items && !cell.cb1 && !(cell.parts && cell.parts.length)) return;
            var hit = null;
            for (var x = 0; x < cellsX.length; x++) if (cellsX[x].col === col) { hit = cellsX[x]; break; }
            if (!hit) return;
            parseCellEv(cell, ri + '_' + col + '_' + sp, hit.text, tmp, true);
          });
        });
        groups.push({ name: name, pct: pct, ev: tmp.ev, sig: JSON.stringify(tmp.ev) });
      });

      /* 同名同数据才算重复导出，跳过；同名但数据不同要保留并提示核对。
         每个楼栋名要记住全部已见签名，否则同名 A1、A2、A1 里的第二张 A1 会被误当成新数据保留。 */
      var seen = Object.create(null), kept = [], dupNames = 0;
      groups.forEach(function (g) {
        var nm = String(g.name || '').trim();
        if (nm) {
          var sigs = seen[nm] || (seen[nm] = Object.create(null));
          if (sigs[g.sig]) return;
          if (Object.keys(sigs).length) dupNames++;
          sigs[g.sig] = true;
        }
        kept.push(g);
      });
      if (!kept.length) return;
      var arr = ['main'];
      kept.forEach(function (g, i) {
        var gid = 'g' + (i + 1);
        arr.push(gid);
        var pk = (is724 ? 'g724_' : 'g728_') + gid + '_';
        if (g.name) got.ev[pk + 'name'] = g.name;
        if (!is724 && g.pct) got.ev[pk + 'pct'] = g.pct;
        Object.keys(g.ev).forEach(function (k) { got.ev[pk + k] = g.ev[k]; });
      });
      if (is724) got.tb724 = arr; else got.tb728 = arr;
      got.__dup = got.__dup || {};
      got.__dup[is724 ? 'tb724' : 'tb728'] = kept.length;
      if (dupNames) got.__dup.dupName = (got.__dup.dupName || 0) + dupNames;
    };

    /* 界面新增行：克隆行紧跟在它复制的那条模板行后面，按这个位置反推 anchor */
    var readInsRows = function (cid, b, bi, got) {
      var loc0 = firstLocOf(b);
      var mainTb = loc0 == null ? null : tblOfLoc(loc0);
      if (!mainTb) return;
      var rws = rowsOfTbl(mainTb);
      var headN = (b.h && b.h.length) ? 1 : 0;
      var rn = (b.r || []).length;
      if (!rn || rws.length <= headN + rn) return;
      var ncol = spanSum(b.h || []);
      var markOf = function (tr) {
        var head = xml.slice(tr[0], Math.min(tr[1], tr[0] + 2000));
        var mb = /w:name="_gb_row_[^"]*_b(\d+)_(\d+)"/.exec(head);
        if (mb) return { dup: true, base: +mb[1] };
        var preTxt = xml.slice(Math.max(0, tr[0] - 32), tr[0]);
        if (/<!--gb_dup-->\s*$/.test(preTxt)) return { dup: true, base: -1 };
        return { dup: false, base: -1 };
      };
      var insList = [], tplIdx = -1;
      for (var i = 0; i < rws.length; i++) {
        if (i < headN) continue;
        var mk = markOf(rws[i]);
        if (!mk.dup) { tplIdx++; continue; }
        var base = mk.base >= 0 ? mk.base : tplIdx;
        if (base < 0) base = 0;
        if (base > rn - 1) base = rn - 1;
        var trow = (b.r || [])[base];
        if (!trow) continue;
        var cells = cloneInsCellsFn(trow);
        var id = 'a' + (insList.length + 1);
        var keyPre = 't' + bi + '_' + id + '_';
        var cellsX = cellsOfRow(rws[i], mainTb);
        var tmp = { ev: {} };
        var pad = Math.max(0, ncol - spanSum(trow)), pos = pad;
        trow.forEach(function (cell, ci) {
          if (!cell) return;
          var sp = cell.s || 1, col = pos; pos += sp;
          if (cell.hid) return;
          var hit = null;
          for (var x = 0; x < cellsX.length; x++) if (cellsX[x].col === col) { hit = cellsX[x]; break; }
          if (!hit) return;
          parseCellEv(cells[ci], keyPre + col + '_' + sp, hit.text, tmp, true);
        });
        if (!Object.keys(tmp.ev).length) continue;    /* 空行不造新增行，免得导入出一串空行 */
        Object.keys(tmp.ev).forEach(function (k) { got.ev[k] = tmp.ev[k]; });
        insList.push({ id: id, after: 'b' + base, cells: cells });
      }
      if (insList.length) {
        got.ins = got.ins || {};
        got.ins[bi] = insList;
        got.__dup = got.__dup || {};
        got.__dup.ins = (got.__dup.ins || 0) + insList.length;
      }
    };

    var L = D.meta.loc || {};
    var out = { project: {}, tech: {}, c: {}, scene: {} };
    /* 从报告里取回的效果图（img1 / img2）：只接受 data URL 图片，其它字段一律重建 */
    if (images && typeof images === 'object') {
      ['img1', 'img2'].forEach(function (k) {
        var im = images[k];
        if (!im || typeof im !== 'object') return;
        var data = typeof im.data === 'string' ? im.data : '';
        if (!/^data:image\/(?:png|jpe?g|gif|bmp|webp);base64,[A-Za-z0-9+/=\s]+$/.test(data)) return;
        if (data.length > 40 * 1024 * 1024) return;
        var ext = String(im.ext || '').toLowerCase();
        if (['png', 'jpeg', 'jpg', 'gif', 'bmp', 'webp'].indexOf(ext) < 0) ext = 'png';
        out.scene[k] = {
          data: data,
          ext: ext === 'jpg' ? 'jpeg' : ext,
          name: String(im.name || (k === 'img1' ? '效果图1' : '效果图2')).slice(0, 80)
        };
      });
    }

    /* 封面：单元格里是「标签 + 值」，按标签切出各自的值 */
    var cleanPh = cleanImportValue;
    var byLoc = {};
    (L.cover || []).forEach(function (f) {
      (byLoc[f.loc] = byLoc[f.loc] || []).push(f.key);
    });
    Object.keys(byLoc).forEach(function (loc) {
      var full = tcText(+loc);
      if (!full) return;
      byLoc[loc].forEach(function (k) {
        var lab = REPORT_LABELS[k];
        if (!lab) return;
        var i0 = full.indexOf(lab);
        if (i0 < 0) return;
        var rest = full.slice(i0 + lab.length);
        Object.keys(REPORT_LABELS).forEach(function (k2) {
          if (k2 === k) return;
          var j = rest.indexOf(REPORT_LABELS[k2]);
          if (j >= 0) rest = rest.slice(0, j);
        });
        var v = cleanPh(rest.replace(/^[\s\u3000]+|[\s\u3000]+$/g, ''));
        if (!v) return;
        if (k === 'name') v = v.replace(/\s*\r?\n\s*/g, '');
        if (k === 'partner') out.project.partners = v;
        else out.project[k] = v;
      });
    });

    /* 实际提交材料：模板固定行按 loc 读；超出模板行数的新增行在 Word 里是克隆行，
       按主表行顺序接在模板行后面读回（不依赖注释/书签是否被 Word 剥掉）。 */
    var readAttRows = function (c) {
      var rowsOut = [];
      (c.att || []).forEach(function (rowLocs) {
        var row = [];
        (rowLocs || []).forEach(function (loc, ci) { row[ci] = cleanPh(tcText(loc)); });
        rowsOut.push(row);
      });
      if (!c.att || !c.att.length) return rowsOut;
      var loc0 = c.att[0][0];
      var mainTb = loc0 != null ? tblOfLoc(loc0) : null;
      if (!mainTb) return rowsOut;
      var rws = rowsOfTbl(mainTb);
      var firstTc = tcs[mapLoc(loc0)];
      var h0 = -1;
      for (var i = 0; i < rws.length; i++) {
        if (inRange(firstTc, rws[i])) { h0 = i; break; }
      }
      if (h0 < 0) return rowsOut;
      var extraStart = h0 + c.att.length;
      var ncol = c.att[0].length;
      for (var ri = extraStart; ri < rws.length; ri++) {
        var cx = cellsOfRow(rws[ri], mainTb);
        if (!cx.length) continue;
        var vals = [];
        for (var ci2 = 0; ci2 < ncol; ci2++) {
          var hit = null;
          for (var x = 0; x < cx.length; x++) if (cx[x].col === ci2) { hit = cx[x]; break; }
          vals.push(hit ? cleanPh(hit.text) : '');
        }
        var pre = xml.slice(Math.max(0, rws[ri][0] - 32), rws[ri][0]);
        var head = xml.slice(rws[ri][0], Math.min(rws[ri][1], rws[ri][0] + 2000));
        var marked = /<!--gb_dup-->\s*$/.test(pre) || /w:name="_gb_row_/.test(head);
        if (!marked && !vals.some(function (v) { return v; })) continue;
        rowsOut.push(vals);
      }
      return rowsOut;
    };
    /* 项目概况：表 2 下方的说明单元格。模板里单元格前半段是固定提示语，
       后半段才是用户填写内容，读回时把提示语去掉。 */
    if (L.t2 && L.t2.brief && L.t2.brief.loc != null) {
      var briefText = tcText(L.t2.brief.loc);
      var briefPrefix = String(L.t2.brief.prefix || '');
      var bp = briefPrefix ? briefText.indexOf(briefPrefix) : -1;
      if (bp >= 0) briefText = briefText.slice(bp + briefPrefix.length);
      briefText = cleanPh(briefText.replace(/^[\s\u3000]+|[\s\u3000]+$/g, ''));
      if (briefText) out.project.brief = briefText;
    }

    /* 表 1：自评情况 / 证明路径 */
    (L.tech || []).forEach(function (pair, ri) {
      var a = cleanPh(tcText(pair[0])), b = cleanPh(tcText(pair[1]));
      if (a || b) out.tech[ri] = { a: a, b: b };
    });

    /* 段落文本 + 每条的段落范围（段落以条文号开头为界，取最后一次出现，避开目录） */
    var pText = ps.map(function (r) {
      return rangeText(xml, r).replace(/[\s\u3000]/g, '');
    });
    var start = {};
    var reId = /^(\d+\.\d+(?:\.\d+)?)(?![\d.])/;
    for (var i = 0; i < pText.length; i++) {
      var mm = reId.exec(pText[i]);
      if (mm && BY[mm[1]]) start[mm[1]] = i;
    }
    var ids = Object.keys(start).sort(function (a, b) { return start[a] - start[b]; });
    var rangeOf = {};
    ids.forEach(function (id, k) {
      rangeOf[id] = [start[id], k + 1 < ids.length ? start[ids[k + 1]] : pText.length];
    });
    /* 报告身份校验：只有同时具备本软件模板的条文结构（条文标题覆盖 CS）与报告固定栏目文字，
       才当作整份 GB/T 50378 Word 报告解析；随便一份 Word 或另一规范的报告直接判无效，
       不能返回 117 条空条文让后续覆盖逻辑把当前项目清空。 */
    var flatText = pText.join('');
    var structHits = 0;
    CS.forEach(function (c) { if (start[c.id] != null) structHits++; });
    var sigHits = 0;
    ['达标自评', '得分自评', '评价要点', '实际提交材料'].forEach(function (s) {
      if (flatText.indexOf(s) >= 0) sigHits++;
    });
    var needHits = CS.length ? Math.max(1, Math.ceil(CS.length * 0.8)) : 0;
    var hit508 = flatText.indexOf('50878') >= 0 || flatText.indexOf('绿色工业建筑') >= 0;
    var hit503 = flatText.indexOf('50378') >= 0 || flatText.indexOf('绿色建筑') >= 0;
    var invalidDocx = function (msg) {
      var m = String(msg || '这份 Word 不是本软件导出的 GB/T 50378 自评估报告').replace(/[。.]$/, '');
      if (m.indexOf('当前项目未改动') < 0) m += '，当前项目未改动';
      out = {
        project: {}, tech: {}, c: {}, scene: {}, valid: false, error: m,
        struct: { clauses: structHits, total: CS.length, sigs: sigHits }
      };
      return out;
    };
    if (CS.length && hit508 && !hit503) {
      return invalidDocx('这份 Word 报告属于 GB/T 50878 绿色工业建筑评价标准，请切换到工业建筑规范窗口后再导入');
    }
    if (!CS.length || structHits < needHits || sigHits < 2 || !hit503) {
      return invalidDocx('这份 Word 不是本软件导出的 GB/T 50378 自评估报告（未找到完整的标准条文结构），已取消导入，当前项目未改动');
    }
    out.valid = true;
    out.struct = { clauses: structHits, total: CS.length, sigs: sigHits };
    /* 控制项明细段落（达标自评后面的复选框）：旧版汇总表把待确认和不达标都写成 □，
       优先按正文的「√/☑达标 / √/☑不达标 / 两格都空」判定，汇总表仅作兜底。
       新版导出为原生复选框内容控件：直接读两个 w14:checkbox 的 checked 状态，
       用户在 Word/WPS 里点方框切换后（无论是否同时刷新了字形文字）都能正确回导。 */
    var ctlParaState = function (cid) {
      var rg0 = rangeOf[cid];
      if (!rg0) return null;
      for (var pi = rg0[0]; pi < rg0[1]; pi++) {
        var raw = rangeText(xml, ps[pi]).replace(/[\s\u3000]/g, '');
        if (raw.indexOf('达标') < 0) continue;
        var rawSeg = xml.slice(ps[pi][0], ps[pi][1]);
        if (/<w14:checkbox\b/.test(rawSeg)) {
          var boxes = rawSeg.match(/<w14:checkbox\b[\s\S]*?<\/w14:checkbox>/g) || [];
          if (boxes.length >= 2) {
            var boxOn = function (b) {
              var mm = /<w14:checked\b[^>]*\bw14:val="([^"]*)"/.exec(b);
              return !!(mm && /^(?:1|true|on)$/i.test(mm[1]));
            };
            var a0 = boxOn(boxes[0]), b0 = boxOn(boxes[1]);
            /* 达标/不达标两个方框同时勾选属于互相矛盾的报告内容，不能按文字顺序猜成达标或按不达标处理；
               按「待确认」回读并标记冲突，由导入预览提醒人工核对。 */
            if (a0 && b0) return { v: '', conflict: true };
            if (a0) return { v: 'y' };
            if (b0) return { v: 'n' };
            return { v: '' };
          }
        }
        var yMark0 = /[√☑✓]达标/.test(raw), nMark0 = /[√☑✓]不达标/.test(raw);
        if (yMark0 && nMark0) return { v: '', conflict: true };
        if (yMark0) return { v: 'y' };
        if (nMark0) return { v: 'n' };
        if (/[□☐]达标/.test(raw) && /[□☐]不达标/.test(raw)) return { v: '' };
      }
      return null;
    };

    /* 各条文：达标、得分、评价要点、证明材料 */
    CS.forEach(function (c) {
      var got = { ev: {}, s: [], v: '' };
      var t = c.tloc != null ? tcText(c.tloc) : '';
      if (c.type === 'control') {
        var ctlP = ctlParaState(c.id);
        if (ctlP !== null) {
          got.v = ctlP.v;
          if (ctlP.conflict) got.vc = true;
        }
        else if (/[√☑✓]/.test(t)) got.v = 'y';
        else if (/[□☐]/.test(t)) got.v = 'n';
      } else if (c.type !== 'note' && c.tloc != null) {
        var totN = parseScoreNum(t);
        if (totN != null) got.tot = totN;
      }
      /* 得分表各款（同时读回得分表单元格内的复选框与行内填空 s{loc}*） */
      if (c.st) {
        var base = 0;
        stTables(c).forEach(function (tb) {
          tb.r.forEach(function (row, ri) {
            var cell = row[row.length - 1];
            if (cell && cell.loc != null && !cell.hid) {
              var n = parseScoreNum(tcText(cell.loc));
              if (n != null) {
                var spCfg = SPECIAL[c.id];
                if (spCfg && spCfg.mode === 'range' && spCfg.vals && spCfg.vals.indexOf(n) < 0) {
                  /* 9.2.3 / 9.2.7 等固定档位条文：数字不在合法档位内，按未填处理 */
                } else got.s[base + ri] = n;
              }
            }
            (row || []).forEach(function (cl2) {
              if (!cl2 || cl2.loc == null || cl2.hid) return;
              if ((cl2.items && cl2.items.length) || cl2.cb1 || (cl2.parts && cl2.parts.length)) {
                parseCellEv(cl2, 's' + cl2.loc, tcText(cl2.loc), got, false);
              }
            });
          });
          base += tb.r.length;
        });
      }
      /* 7.2.15 混合结构表：若合计格数值恰好等于前两部分平均（导出时自动回填的值），
         回读后按「自动合计」处理，清掉固定值，否则以后改前两部分时平均值会失效；
         只有手填且与平均值不同的合计才保留为覆盖值。 */
      if (c.id === '7.2.15' && got.s.length > 8) {
        var m715a = got.s[6], m715b = got.s[7], last715 = got.s[8];
        var has715a = m715a != null && m715a !== '', has715b = m715b != null && m715b !== '';
        if ((has715a || has715b) && last715 != null && last715 !== '') {
          var avg715 = Math.min(Math.round(((has715a ? +m715a : 0) + (has715b ? +m715b : 0)) / 2), 10);
          if (Math.abs(+last715 - avg715) < 0.01) got.s[8] = '';
        }
      }
      /* 证明材料：建议清单的「是否提供」与「实际提交材料」 */
      var mtGot = {};
      (c.mt || []).forEach(function (m2, i) {
        if (m2.loc == null) return;
        var t2 = tcText(m2.loc);
        if (/[√☑✓]/.test(t2)) mtGot[i] = true;
      });
      if (Object.keys(mtGot).length) got.mt = mtGot;
      var attGot = (c.att && c.att.length) ? readAttRows(c) : [];
      if (attGot.length) got.att = attGot;

      /* 表格评价要点与独立文本框的单元格索引与段落无关，先独立读回。 */
      (c.ev || []).forEach(function (b, bi) {
        if (b.t === 'tb') {
          parseTbEv(b, bi, got, tcText);
          /* 主模板对齐之后再补读克隆出来的额外分表和界面新增行 */
          if ((c.id === '7.2.4' && bi === 3) || (c.id === '7.2.8' && bi === 2)) readGroupTables(c.id, b, bi, got);
          readInsRows(c.id, b, bi, got);
        }
        else if (b.t === 'in' && b.loc != null) {
          var inv = tcText(b.loc);
          if (cleanImportValue(inv)) got.ev['n' + bi] = inv;
        }
      });

      /* 评价要点：在同一条文的段落范围里按顺序找 opts / mix 段落，读回勾选、其他说明与行内填空 */
      var rg = rangeOf[c.id];
      if (rg) {
        var cur = rg[0];
        var lastEvP = '';
        var pRawCache = {};
        var pRawAt = function (pi) {
          if (pRawCache[pi] == null) pRawCache[pi] = rangeText(xml, ps[pi]).trim();
          return pRawCache[pi];
        };
        /* 8.1.3 等条文按「住宅建筑 / 公共建筑」分两段重复相同题干；
           导出只填了其中一段时，回导必须按当前段归属匹配，不能把公建选项/填空读到住宅数据块。 */
        var secAt = {}, hasSecs = false, curSec = '';
        for (var ps0 = rg[0]; ps0 < rg[1]; ps0++) {
          if (pInTc[ps0]) continue;
          var sm = /^[\s\u3000]*[√☑✓□☐]?[\s\u3000]*(住宅建筑|公共建筑)[\s\u3000]*$/.exec(pText[ps0] || '');
          if (sm) { curSec = sm[1] === '住宅建筑' ? 'r' : 'p'; hasSecs = true; }
          if (curSec) secAt[ps0] = curSec;
        }
        var secOk = function (pi, b) {
          return !hasSecs || !b || (b.bt !== 'r' && b.bt !== 'p') || secAt[pi] === b.bt;
        };
        /* 7.2.15 三个结构类型勾选各自独立成段，且与各自得分表交错排列；
           顺序游标会被得分表/正文带偏，这里在条文范围内按整段精确匹配勾选标题。 */
        if (c.id === '7.2.15') {
          [[0, '混凝土结构'], [8, '钢结构'], [13, '混合结构']].forEach(function (hp) {
            var keyH = 'mc' + hp[0] + '_0';
            for (var ph = rg[0]; ph < rg[1]; ph++) {
              if (pInTc[ph]) continue;
              var mh = /^([√☑✓□☐])\s*(.+)$/.exec(pText[ph] || '');
              if (!mh || mh[2] !== hp[1]) continue;
              delete got.ev[keyH];
              if (mh[1] !== '□' && mh[1] !== '☐') got.ev[keyH] = true;
              break;
            }
          });
        }
        (c.ev || []).forEach(function (b, bi) {
          if (b.t === 'p' && typeof b.v === 'string') { lastEvP = b.v; return; }
          if (b.t === 'mix' && b.parts && b.parts.length) {
            if (c.id === '7.2.15' && (bi === 0 || bi === 8 || bi === 13)) return;
            var lits = [];
            b.parts.forEach(function (pt) {
              if (pt && pt.v != null) {
                var lc = String(pt.v).replace(/[\s\u3000]/g, '');
                if (lc.length >= 2) lits.push(lc);
              }
            });
            if (!lits.length) return;
            var hitIdx = -1;
            for (var km = cur; km < rg[1]; km++) {
              if (pInTc[km]) continue;
              if (!secOk(km, b)) continue;
              var txm = pText[km];
              if (!txm) continue;
              if (txm.indexOf(lits[0]) < 0) continue;
              if (lits.length > 1 && txm.indexOf(lits[lits.length - 1]) < 0) continue;
              hitIdx = km; cur = km + 1; break;
            }
            if (hitIdx < 0) return;
            var rawM = pRawAt(hitIdx);
            /* 按 parts 结构回推并允许回溯：固定文字/勾选框必须完整对上；
               用户的填空内容里出现「）」「个」等分隔文字时，选择能让整段解析完整结束的位置，
               不再被第一个出现的分隔文字截断 */
            var cbAtM = [], inAtM = [], cbSeenM = 0, inSeenM = 0, lastInM = -1;
            b.parts.forEach(function (pt, pi) {
              cbAtM[pi] = cbSeenM; inAtM[pi] = inSeenM;
              if (!pt || pt.br) return;
              if (pt.cb) cbSeenM++;
              else if (pt.in) { inSeenM++; lastInM = pi; }
            });
            var nextKindM = function (pi) {
              for (var pj = pi + 1; pj < b.parts.length; pj++) {
                var np = b.parts[pj];
                if (!np || np.br) continue;
                if (np.cb) return { k: 'cb' };
                if (np.v != null) {
                  if (evNorm(np.v)) return { k: 'lit', v: np.v };
                  continue;
                }
                if (np.in) return { k: 'in' };
                return null;
              }
              return null;
            };
            var putValM = function (acc, pi, val) {
              var vv = String(val == null ? '' : val).trim();
              if (cleanImportValue(vv)) acc['m' + bi + '_' + inAtM[pi]] = vv;
            };
            var parseM = function (pi, pos, acc) {
              if (pi >= b.parts.length) return rawM.slice(pos).trim() === '' ? acc : null;
              var pt = b.parts[pi];
              if (!pt || pt.br) return parseM(pi + 1, pos, acc);
              if (pt.cb) {
                var mcM = /[√☑✓□☐]/.exec(rawM.slice(pos));
                var naM = {};
                Object.keys(acc).forEach(function (k) { naM[k] = acc[k]; });
                var nposM = pos;
                if (mcM) {
                  if (isChkMark(mcM[0])) naM['mc' + bi + '_' + cbAtM[pi]] = true;
                  nposM = pos + mcM.index + 1;
                }
                return parseM(pi + 1, nposM, naM);
              }
              if (pt.v != null) {
                var hmM = findLitRaw(rawM, pt.v, pos);
                if (!hmM) return null;
                return parseM(pi + 1, hmM[1], acc);
              }
              if (!pt.in) return parseM(pi + 1, pos, acc);
              var nkM = nextKindM(pi);
              if (!nkM) {
                var na2 = {};
                Object.keys(acc).forEach(function (k) { na2[k] = acc[k]; });
                putValM(na2, pi, rawM.slice(pos));
                return parseM(pi + 1, rawM.length, na2);
              }
              if (nkM.k === 'in') return parseM(pi + 1, pos, acc);
              var candsM = [];
              if (nkM.k === 'cb') {
                var reC = /[√☑✓□☐]/g; reC.lastIndex = pos; var mmC;
                while ((mmC = reC.exec(rawM)) !== null) candsM.push(mmC.index);
              } else {
                candsM = findAllLitRaw(rawM, nkM.v, pos).map(function (h) { return h[0]; });
              }
              /* 最后一个填空：优先取靠后的分隔位置，避免正文中的单位/括号把值截断 */
              if (pi === lastInM) candsM.reverse();
              for (var ciM = 0; ciM < candsM.length; ciM++) {
                var endM = candsM[ciM];
                var na3 = {};
                Object.keys(acc).forEach(function (k) { na3[k] = acc[k]; });
                putValM(na3, pi, rawM.slice(pos, endM));
                var gotOne = parseM(pi + 1, endM, na3);
                if (gotOne) return gotOne;
              }
              return null;
            };
            var gotM = parseM(0, 0, {});
            if (gotM) {
              Object.keys(gotM).forEach(function (k) { got.ev[k] = gotM[k]; });
              return;
            }
            /* 兜底：旧版或被手工改得不成完整结构的段落，仍按原来的顺序解析 */
            var pm = 0, ci4 = 0, mk4 = 0;
            b.parts.forEach(function (pt, pi) {
              if (!pt || pt.br) return;
              if (pt.cb) {
                var mc = /[√☑✓□☐]/.exec(rawM.slice(pm));
                if (mc) {
                  if (isChkMark(mc[0])) got.ev['mc' + bi + '_' + ci4] = true;
                  pm += mc.index + mc[0].length;
                }
                ci4++;
              } else if (pt.v != null) {
                var hm = findLitRaw(rawM, pt.v, pm);
                if (hm) pm = hm[1];
              } else {
                var midx = mk4++;
                var nxtL = '';
                for (var pj = pi + 1; pj < b.parts.length; pj++) {
                  var np = b.parts[pj];
                  if (np && np.v != null && String(np.v).replace(/[\s\u3000]/g, '')) { nxtL = np.v; break; }
                  if (np && np.cb) { nxtL = '__CB__'; break; }
                }
                var endm = rawM.length;
                if (nxtL === '__CB__') {
                  var mcb = /[√☑✓□☐]/.exec(rawM.slice(pm));
                  if (mcb) endm = pm + mcb.index;
                } else if (nxtL) {
                  var hn = findLitRaw(rawM, nxtL, pm);
                  if (hn) endm = hn[0];
                }
                var mval = rawM.slice(pm, endm).trim();
                if (mval && mval !== '点击填写' && mval !== '单击填写') got.ev['m' + bi + '_' + midx] = mval;
                pm = endm;
              }
            });
            return;
          }
          if (b.t !== 'opts' || !b.items || !b.items.length) return;
          var itemsN = b.items.map(evNorm);
          var first = itemsN[0] || '';
          /* 选项段必须按自己的题干定位，且整段只能由「√/☑/□+选项」组成；
             否则前面未勾选的「是/否」会误吃后面同样选项文本的 mix / opts 段。
             Word 模板导出时把题干写在选项段开头（b.q 或最近的 p 段）。 */
          var stemN = evNorm(b.q || lastEvP || '');
          var shapeRe = new RegExp('^[、，,；;。:：\\s]*' +
            itemsN.map(function (nit) {
              var tailOpt = /^其他/.test(nit) ? '(?:[:：][\\s\\S]*)?' : '';
              return BOX_RE_SRC + escRe(nit) + tailOpt;
            }).join('[、，,；;]*') + '[。；;\\s]*$');
          var hit = '', hitRaw = '';
          for (var k2 = cur; k2 < rg[1]; k2++) {
            if (pInTc[k2]) continue;
            if (!secOk(k2, b)) continue;
            var tx = pText[k2];
            if (!tx) continue;
            if (first && tx.indexOf(first) < 0) continue;
            if (!/[√☑✓□☐]/.test(tx)) continue;
            var candOpts = tx;
            if (stemN) {
              var sIdxOpts = tx.indexOf(stemN);
              if (sIdxOpts >= 0) candOpts = tx.slice(sIdxOpts + stemN.length);
            }
            if (!shapeRe.test(candOpts)) continue;
            hit = tx; hitRaw = pRawAt(k2); cur = k2 + 1; break;
          }
          if (!hit) return;
          b.items.forEach(function (it, ii) {
            var nit = String(it).replace(/[\s\u3000]/g, '');
            if (!nit) return;
            var reOpt = new RegExp(CHK_RE_SRC + escRe(nit) + '(?:$|[、，,√☑✓□☐:：])');
            if (reOpt.test(hit)) {
              got.ev['o' + bi + '_' + ii] = true;
              if (/^其他/.test(nit)) {
                var mo = new RegExp(CHK_RE_SRC + escRe(String(it).trim()) + '\\s*[:：]\\s*([^√☑✓□☐、，,]*)').exec(hitRaw)
                  || new RegExp(CHK_RE_SRC + escRe(nit) + '[:：]([^√☑✓□☐、，,]*)').exec(hit);
                if (mo && mo[1] && mo[1].trim()) got.ev['o' + bi + '_' + ii + '_t'] = mo[1].trim();
              }
            }
          });
        });
      }
      out.c[c.id] = got;
    });
    return out;
  }

  /* PDF 报告：只有文字层，没有单元格索引，用「全文去空白 + 顺序游标」匹配。
     选项组用「项与项之间的符号」做正则整体定位，避免跨条文误判。 */
  function parsePdfReport(text, ctx) {
    ctx = ctx || {};
    var CS = ctx.CS, BY = ctx.BY;
    var out = { project: {}, tech: {}, c: {} };
    var flat = String(text).replace(/\u00a0/g, ' ').replace(/\r/g, '');
    var LAB = REPORT_LABELS;

    /* 封面字段：标签到下一个标签之间；建设单位/参与单位支持多行，其余取首行 */
    Object.keys(LAB).forEach(function (k) {
      var lab = LAB[k];
      var i = flat.indexOf(lab);
      if (i < 0) return;
      var rest = flat.slice(i + lab.length);
      Object.keys(LAB).forEach(function (k2) {
        if (k2 === k) return;
        var j = rest.indexOf(LAB[k2]);
        if (j >= 0) rest = rest.slice(0, j);
      });
      if (k === 'partner' || k === 'builder') {
        var stopM = /\n\s*(?:\n|深圳市绿色建筑协会|一、|目录|编制)/.exec(rest);
        if (stopM) rest = rest.slice(0, stopM.index);
        var lines2 = rest.split('\n').map(function (ln) {
          return cleanImportValue(ln.replace(/^[\s\u3000:：]+|[\s\u3000]+$/g, ''));
        }).filter(Boolean);
        var vMulti = lines2.join('\n');
        if (!vMulti) return;
        if (k === 'partner') out.project.partners = vMulti;
        else out.project[k] = vMulti;
      } else {
        if (k === 'name') {
          var nameLines = rest.split('\n').map(function (ln) {
            return cleanImportValue(ln.replace(/^[\s\u3000:：]+|[\s\u3000]+$/g, ''));
          }).filter(Boolean);
          var vName = nameLines.join('');
          if (vName) out.project[k] = vName;
          return;
        }
        var nl = rest.indexOf('\n');
        if (nl >= 0) rest = rest.slice(0, nl);
        var v = cleanImportValue(rest.replace(/^[\s\u3000:：]+|[\s\u3000]+$/g, ''));
        if (!v) return;
        out.project[k] = v;
      }
    });

    /* 按条文号切分 PDF 正文区间（避开目录，取最后一次出现），防止未勾选项跨条文张冠李戴 */
    var flat2 = flat.replace(/[\s\u3000]/g, '');
    var pdfLines = flat.split('\n');
    var pdfStart = {}, flatOff = 0;
    var rePid = /^(\d+\.\d+(?:\.\d+)?)(?![\d.])/;
    for (var li = 0; li < pdfLines.length; li++) {
      var lnClean = pdfLines[li].replace(/[\s\u3000]/g, '');
      var mp = rePid.exec(lnClean);
      if (mp && BY[mp[1]]) pdfStart[mp[1]] = flatOff;
      flatOff += lnClean.length;
    }
    var pdfIds = Object.keys(pdfStart).sort(function (a, b) { return pdfStart[a] - pdfStart[b]; });
    var pdfRange = {};
    pdfIds.forEach(function (id, k) {
      pdfRange[id] = [pdfStart[id], k + 1 < pdfIds.length ? pdfStart[pdfIds[k + 1]] : flat2.length];
    });

    var reCtl = /([√☑✓□☐])达标[、，,]?([√☑✓□☐])不达标/g;
    /* PDF 文字层里两个方框同时勾选（√达标 √不达标 / ☑达标 ☑不达标）：与 Word 回读同口径，
       按「待确认」并标记冲突，不能因达标排在前面就判成达标。 */
    var setPdfCtl = function (got, mc) {
      var yh = isChkMark(mc[1]), nh = isChkMark(mc[2]);
      if (yh && nh) { got.v = ''; got.vc = true; }
      else if (yh) got.v = 'y';
      else if (nh) got.v = 'n';
    };
    var ctlCur = 0;
    var cur = 0;

    /* 没有本条文区间时，全文兜底最多扫到下一个已识别条文的起点，
       不能越过它去拿后面条文的控制项/选项。 */
    function nextPdfStart(pos) {
      for (var k = 0; k < pdfIds.length; k++) {
        var off = pdfStart[pdfIds[k]];
        if (off >= pos) return off;
      }
      return flat2.length;
    }

    CS.forEach(function (c) {
      var got = { ev: {}, s: [], v: '', __hit: { ctl: false, groups: {} } };
      var rg = pdfRange[c.id];
      var seg = rg ? flat2.slice(rg[0], rg[1]) : null;

      /* 达标自评：优先在当前条文区间内匹配；找不到区间时只在当前位置到下一个已识别条文起点之间取。 */
      if (c.type === 'control') {
        if (seg != null) {
          reCtl.lastIndex = 0;
          var mc0 = reCtl.exec(seg);
          if (mc0) {
            got.__hit.ctl = true;
            setPdfCtl(got, mc0);
            ctlCur = Math.max(ctlCur, rg[1]);
          }
        } else {
          var ctlEnd = nextPdfStart(ctlCur);
          var ctlHay = ctlCur < ctlEnd ? flat2.slice(ctlCur, ctlEnd) : '';
          reCtl.lastIndex = 0;
          var mc = reCtl.exec(ctlHay);
          if (mc) {
            got.__hit.ctl = true;
            setPdfCtl(got, mc);
            ctlCur = ctlCur + mc.index + mc[0].length;
          }
        }
      }

      /* 评价要点：优先限定在当前条文切片 seg 内按顺序找；没有区间时只在游标到下一个已识别条文起点之间找，
         并把命中组记录到 __hit.groups，导入时只覆盖真正命中的选项组。 */
      var hayStart = seg != null ? rg[0] : cur;
      var hayEnd = seg != null ? rg[1] : nextPdfStart(cur);
      var hay = hayStart < hayEnd ? flat2.slice(hayStart, hayEnd) : '';
      var curBase = hayStart;
      var locCur = 0;
      (c.ev || []).forEach(function (b, bi) {
        if (b.t !== 'opts' || !b.items || !b.items.length) return;
        var its = b.items.map(function (x) { return String(x).replace(/[\s\u3000]/g, ''); });
        /* 每项前必须是 √/☑/□，否则题干里的「是否」会把游标带偏 */
        var body = its.map(function (x) { return BOX_RE_SRC + escRe(x); }).join('[、，,]?');
        var re = new RegExp(body, 'g');
        re.lastIndex = locCur;
        var m = re.exec(hay);
        if (!m) {
          /* 组内某项被改写（如「其他：xxx」）时退一步：只按第一项定位再取一段窗口 */
          var re1 = new RegExp(BOX_RE_SRC + escRe(its[0]), 'g');
          re1.lastIndex = locCur;
          var m1 = re1.exec(hay);
          if (!m1) return;
          got.__hit.groups[bi] = true;
          var win = hay.slice(m1.index, m1.index + its.join('').length * 2 + 40);
          its.forEach(function (x, ii) {
            if (x && new RegExp(CHK_RE_SRC + escRe(x) + '(?:$|[、，,√☑✓□☐:：])').test(win)) got.ev['o' + bi + '_' + ii] = true;
          });
          locCur = m1.index + 1;
          cur = curBase + locCur;
          return;
        }
        got.__hit.groups[bi] = true;
        var piece = m[0];
        its.forEach(function (x, ii) {
          if (x && new RegExp(CHK_RE_SRC + escRe(x) + '(?:$|[、，,√☑✓□☐:：])').test(piece)) got.ev['o' + bi + '_' + ii] = true;
        });
        locCur = m.index + m[0].length;
        cur = curBase + locCur;
      });

      out.c[c.id] = got;
    });
    return out;
  }


  /* 导入历史报告：Word 是完整报告，按「覆盖」处理；PDF 只能还原控制项和
     段落选项，继续保留原报告里的得分/材料，避免把没解析到的内容清空。 */
  /* 附件记录按“有内容的材料行”计数，不能按单元格计（一行 3 个字段仍算 1 条记录） */
  function countAttRows(rows) {
    var n = 0;
    if (!Array.isArray(rows)) return 0;
    rows.forEach(function (row) {
      if (!Array.isArray(row)) return;
      if (row.some(function (v) { return v != null && String(v).trim() !== ''; })) n++;
    });
    return n;
  }
  /* 判断一条解析出的条文是否含实际填写内容；空白模板导出的空对象/空附件/自动 0 总分不算 */
  function clauseImportHasContent(got, id) {
    if (!got || typeof got !== 'object') return false;
    if (got.v === 'y' || got.v === 'n') return true;
    if (got.vc === true) return true;
    if (got.tot != null && Number(got.tot) > 0) return true;
    if (Array.isArray(got.s) && got.s.some(function (x) {
      return x !== '' && x != null && isFinite(Number(x));
    })) return true;
    if (got.ev && typeof got.ev === 'object') {
      var keys = Object.keys(got.ev);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], ev = got.ev[k];
        if (id === '5.2.2' && /^t\d+_\d+_0_1$/.test(k)) continue; /* 自动行序号不是用户填写内容 */
        if (id === '6.2.3' && k === 'm2_0' && String(ev || '').replace(/\s/g, '') === '不大300') continue; /* 模板固定示例文字 */
        if (ev === true) return true;
        if (typeof ev === 'number' && isFinite(ev)) return true;
        if (typeof ev === 'string' && cleanImportValue(ev)) return true;
      }
    }
    if (got.mt && typeof got.mt === 'object' && Object.keys(got.mt).length) return true;
    if (countAttRows(got.att) > 0) return true;
    if (Array.isArray(got.tb724) && got.tb724.length) return true;
    if (Array.isArray(got.tb728) && got.tb728.length) return true;
    if (got.ins && typeof got.ins === 'object') {
      var ik = Object.keys(got.ins);
      for (var j = 0; j < ik.length; j++) {
        if (Array.isArray(got.ins[ik[j]]) && got.ins[ik[j]].length) return true;
      }
    }
    return false;
  }
  function applyImported(r, full, opts, ctx) {
    ctx = ctx || {};
    var S = ctx.S, BY = ctx.BY, cs = ctx.cs, normScores = ctx.normScores, sanitizeState = ctx.sanitizeState,
      save = ctx.save, route = ctx.route, renderTopMid = ctx.renderTopMid, toast = ctx.toast,
      updateTitle = ctx.updateTitle, renderTabs = ctx.renderTabs, refreshSaveTag = ctx.refreshSaveTag,
      clauseScore = ctx.clauseScore;
    if (!r) return; var silent = !!(opts && opts.silent);
    var replace = full !== false;
    /* 解析阶段已判无效的文件，在套用入口再兜底拦一次：绝不先 S.c={} 再写入空结果清空当前项目 */
    if (replace && r.valid === false) {
      if (!silent && typeof toast === 'function') toast('无法导入：' + (r.error || '这份文件不是本软件导出的报告，当前项目未改动'));
      return { error: r.error || 'invalid report' };
    }
    /* 结构校验通过但实际没有任何有效内容的空白模板/空 PDF，禁止覆盖或合并当前报告 */
    var allowEmpty = !!(opts && opts.allowEmpty);
    if (!allowEmpty) {
      var impSum = importSummary(r, replace, ctx);
      if (!impSum.hasContent) {
        var emptyErr = replace ? '未识别到可导入的有效内容，不能覆盖当前报告' : '未识别到可合并的有效内容';
        if (!silent && typeof toast === 'function') toast('无法导入：' + emptyErr + '，当前项目未改动');
        return { error: emptyErr };
      }
    }
    var nImg = 0;
    if (replace) {
      S.project = {};
      Object.keys(r.project || {}).forEach(function (k) {
        if (r.project[k] != null) S.project[k] = r.project[k];
      });
      S.tech = r.tech || {};
      S.scene = {};
      if (r.scene && typeof r.scene === 'object') {
        ['img1', 'img2'].forEach(function (k) {
          var im = r.scene[k];
          if (!im || typeof im !== 'object') return;
          var data = typeof im.data === 'string' ? im.data : '';
          if (!/^data:image\/(?:png|jpe?g|gif|bmp|webp);base64,/.test(data)) return;
          S.scene[k] = {
            data: data,
            ext: String(im.ext || 'png').replace(/^jpg$/i, 'jpeg'),
            name: String(im.name || (k === 'img1' ? '效果图1' : '效果图2')).slice(0, 80)
          };
          nImg++;
        });
      }
            S.c = {};
    } else {
      Object.keys(r.project || {}).forEach(function (k) {
        if (r.project[k] != null) S.project[k] = r.project[k];
      });
      if (r.tech && Object.keys(r.tech).length) S.tech = r.tech;
    }
    var nEv = 0, nCtl = 0, nCtlConf = 0, nScore = 0, nMt = 0, nAtt = 0, manualQ = [];
    Object.keys(r.c || {}).forEach(function (id) {
      var got = r.c[id];
      if (!BY[id] || !got || typeof got !== 'object') return;
      var c = BY[id];
      var cur = cs(id);
      if (!replace) {
        /* PDF 的部分还原：只覆盖真正命中的控制项和段落选项组；
           没解析到的条文/选项组以及表格勾选、得分、材料和附件保持原样。 */
        var hit = got.__hit && typeof got.__hit === 'object' ? got.__hit : null;
        var hitGroups = hit && hit.groups && typeof hit.groups === 'object' ? hit.groups : {};
        var didHit = false;
        if (got.v === 'y' || got.v === 'n') { cur.v = got.v; nCtl++; didHit = true; }
        else if (got.vc) { cur.v = ''; nCtlConf++; didHit = true; }
        var gkeys = Object.keys(hitGroups);
        if (gkeys.length) {
          Object.keys(cur.ev || {}).forEach(function (k) {
            var km = /^o(\d+)_/.exec(k);
            if (km && hitGroups[km[1]]) delete cur.ev[k];
          });
          if (got.ev) Object.keys(got.ev).forEach(function (k) {
            var km2 = /^o(\d+)_/.exec(k);
            if (!km2 || !hitGroups[km2[1]]) return;
            cur.ev = cur.ev || {};
            cur.ev[k] = got.ev[k];
            nEv++;
          });
          didHit = true;
        }
        if (didHit) {
          delete cur.recSnap;
          delete cur.recProv;
          delete cur.recField;
        }
        return;
      }
      /* Word 完整覆盖：旧手选分、旧勾选、旧材料/附件都清掉，再写入报告内容。 */
      cur.s = Array.isArray(got.s) ? got.s.slice() : [];
      cur.ev = {};
      delete cur.recSnap;
      delete cur.recProv;
      delete cur.recField;
      if (got.ev) Object.keys(got.ev).forEach(function (k) { cur.ev[k] = got.ev[k]; nEv++; });
      cur.q = '';
      cur.ql = '';
      cur.v = (got.v === 'y' || got.v === 'n') ? got.v : '';
      delete cur.ok;   /* 旧版控制项默认 ok:true 不再保留；报告里没勾达标/不达标就保持待确认 */
      if (got.v) nCtl++;
      if (got.vc) nCtlConf++;
      cur.mt = got.mt ? Object.assign({}, got.mt) : {};
      var attRowsImp = Array.isArray(got.att) ? got.att.map(function (row) {
        return Array.isArray(row) ? row.slice() : [];
      }) : [];
      /* 回导缺失/空 att 时按模板最小行数补空行，保证界面有输入框和「＋」按钮 */
      if (!attRowsImp.length) {
        for (var ari = 0; ari < (c.mr || 6); ari++) attRowsImp.push(['', '', '']);
      }
      cur.att = attRowsImp;
      /* 多栋楼分表与界面新增行：之前只拷 s/ev/v/mt/att，导入的分表在落盘时会被丢掉，
         界面上只剩主表，看起来像“没导进来”。 */
      if (Array.isArray(got.tb724)) cur.tb724 = got.tb724.slice(); else delete cur.tb724;
      if (Array.isArray(got.tb728)) cur.tb728 = got.tb728.slice(); else delete cur.tb728;
      if (got.ins && typeof got.ins === 'object') {
        cur.ins = {};
        Object.keys(got.ins).forEach(function (kb) {
          if (!Array.isArray(got.ins[kb])) return;
          cur.ins[kb] = JSON.parse(JSON.stringify(got.ins[kb]));
        });
        var nInsAll = 0;
        Object.keys(cur.ins).forEach(function (kb2) { nInsAll += cur.ins[kb2].length; });
        if (nInsAll) cur.ic = Math.max(+cur.ic || 0, nInsAll);
        if (!nInsAll) delete cur.ins;
      } else delete cur.ins;
      if (got.s) nScore += got.s.filter(function (x) { return x !== '' && x != null && Number(x) > 0; }).length;
      if (got.mt) nMt += Object.keys(got.mt).length;
      if (got.att) nAtt += countAttRows(got.att);
      if (got.tot != null && c.type !== 'control' && c.type !== 'note' && !c.preNo) {
        manualQ.push({ id: id, v: got.tot });
      }
    });
    /* Word 里条文总分格写的是 clauseScore（可能来自得分表手选 q）；
       明细格只还原了逐款得分，若总分与明细自动算分不同，要恢复手选覆盖值，避免手选分回导后丢失。 */
    if (manualQ.length && typeof clauseScore === 'function') {
      manualQ.forEach(function (mq) {
        var cc = BY[mq.id], st2 = S.c[mq.id];
        if (!cc || !st2) return;
        var auto = clauseScore(mq.id);
        if (Math.abs(auto - mq.v) < 0.01) return;
        st2.q = String(mq.v);
        st2.ql = 'q';
      });
    }
    /* 回导的 7.2.1 模板勾选落在 mc* 键上，导入完成后同步回顶部「评价条件」pc* 状态 */
    if (typeof ctx.preCondSync === 'function' && typeof cs === 'function') {
      try { ctx.preCondSync('7.2.1', cs('7.2.1')); } catch (e) {}
    }
    normScores(S);
    sanitizeState(S);
    save(); route(); renderTopMid();
    if (typeof updateTitle === 'function') { try { updateTitle(); } catch (e) { } }
    if (typeof renderTabs === 'function') { try { renderTabs(); } catch (e2) { } }
    if (typeof refreshSaveTag === 'function') { try { refreshSaveTag(); } catch (e3) { } }
    if (!silent) toast('已导入：信息 ' + Object.keys(r.project || {}).length + ' 项、达标 ' + nCtl +
      ' 条' + (nCtlConf ? '、冲突待确认 ' + nCtlConf + ' 条' : '') +
      '、勾选 ' + nEv + ' 处、得分 ' + nScore + ' 项、材料 ' + nMt + ' 项、附件记录 ' + nAtt + ' 条' +
      (replace ? '、效果图 ' + nImg + ' 张' : ''));
    return { fields: Object.keys(r.project || {}).length, ctl: nCtl, ctlConflict: nCtlConf, ev: nEv, score: nScore, mt: nMt, att: nAtt, img: nImg };
  }


  /* 导入前差异：只比较当前打开项目与待导入报告，不修改任何状态 */
  function diffNormText(v) {
    return String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t\u00A0\u3000]+/g, ' ').replace(/^\s+|\s+$/g, '');
  }
  function diffEvMap(ev, id) {
    var out = {};
    if (!ev || typeof ev !== 'object') return out;
    Object.keys(ev).sort().forEach(function (k) {
      if (id === '5.2.2' && /^t\d+_\d+_0_1$/.test(k)) return;
      if (id === '6.2.3' && k === 'm2_0' && String(ev[k] || '').replace(/\s/g, '') === '不大300') return;
      var v = ev[k];
      if (v === false || v == null || v === '') return;
      if (typeof v === 'string') {
        var s = diffNormText(cleanImportValue(v));
        if (s) out[k] = s;
      } else if (typeof v === 'number' && isFinite(v)) out[k] = v;
      else if (v === true) out[k] = true;
    });
    return out;
  }
  function diffScoreArr(arr) {
    if (!Array.isArray(arr)) return [];
    var out = [], last = -1;
    arr.forEach(function (x, i) {
      var v = '';
      if (x !== '' && x != null && isFinite(Number(x))) v = String(Number(x));
      else if (x !== '' && x != null) v = diffNormText(x);
      out[i] = v;
      if (v !== '') last = i;
    });
    return out.slice(0, last + 1);
  }
  function diffAttRows(rows) {
    var out = [];
    if (!Array.isArray(rows)) return out;
    rows.forEach(function (row) {
      if (!Array.isArray(row)) return;
      var r = row.map(function (x) { return diffNormText(cleanImportValue(x)); });
      if (r.some(function (x) { return x !== ''; })) out.push(r);
    });
    return out;
  }
  function diffMtMap(mt) {
    var out = {};
    if (!mt || typeof mt !== 'object') return out;
    Object.keys(mt).sort().forEach(function (k) {
      var v = diffNormText(cleanImportValue(mt[k]));
      if (v) out[k] = v;
    });
    return out;
  }
  function diffClauseSig(st, id) {
    if (!st || typeof st !== 'object') return '';
    var v = (st.v === 'y' || st.v === 'n') ? st.v : '';
    var s = diffScoreArr(st.s);
    var ev = diffEvMap(st.ev, id);
    var mt = diffMtMap(st.mt);
    var att = diffAttRows(st.att);
    var tb = [];
    ['tb724', 'tb728'].forEach(function (k) {
      if (Array.isArray(st[k]) && st[k].length) {
        tb.push([k, st[k].map(function (x) { return diffNormText(x && typeof x === 'object' ? JSON.stringify(x) : x); })]);
      }
    });
    if (!v && !s.length && !Object.keys(ev).length && !Object.keys(mt).length && !att.length && !tb.length) return '';
    return JSON.stringify({ v: v, s: s, ev: ev, mt: mt, att: att, tb: tb });
  }
  function diffHitSig(st, id, groups) {
    var ev = diffEvMap(st && st.ev, id), out = {};
    Object.keys(ev).forEach(function (k) {
      var m = /^o(\d+)_/.exec(k);
      if (m && groups[m[1]]) out[k] = ev[k];
    });
    return JSON.stringify(out);
  }
  function diffImpScore(c, got, full) {
    if (!full || !c || c.type === 'control' || c.type === 'note' || c.preNo) return null;
    if (got && got.tot != null && isFinite(Number(got.tot))) return Math.round(Number(got.tot) * 10) / 10;
    if (got && Array.isArray(got.s)) {
      var sum = 0, any = false;
      got.s.forEach(function (x) {
        if (x !== '' && x != null && isFinite(Number(x))) { any = true; sum += Number(x); }
      });
      if (any) return Math.round(sum * 10) / 10;
    }
    return 0;
  }
  function importDiff(r, full, ctx) {
    ctx = ctx || {};
    var S = ctx.S || {}, BY = ctx.BY || {}, CS = ctx.CS || Object.keys(BY).map(function (id) { return BY[id]; });
    var curC = S.c || {}, inC = (r && r.c) || {};
    var out = { added: [], modified: [], deleted: [], entries: [] };
    function curScoreOf(c, id) {
      if (!c || c.type === 'control' || c.type === 'note' || c.preNo) return null;
      try {
        if (typeof ctx.clauseExportScore === 'function') return ctx.clauseExportScore(id);
        if (typeof ctx.clauseScore === 'function') return ctx.clauseScore(id);
      } catch (e) { }
      return 0;
    }
    function pushEntry(kind, c, id, cur, got, curScore, impScore, partial) {
      var e = {
        kind: kind, id: id, title: c.title || '', curScore: curScore, impScore: impScore,
        curCtl: c.type === 'control' ? (cur && (cur.v === 'y' || cur.v === 'n') ? cur.v : '') : null,
        impCtl: c.type === 'control' && got && (got.v === 'y' || got.v === 'n') ? got.v : null,
        partial: !!partial
      };
      if (kind === 'add') out.added.push(e);
      else if (kind === 'del') out.deleted.push(e);
      else out.modified.push(e);
    }
    CS.forEach(function (c) {
      if (!c || !c.id) return;
      var id = c.id, cur = curC[id] || {}, got = inC[id];
      if (!full) {
        /* PDF 只合并真正命中的控制项和选项组，其余条文、得分、材料保留 */
        if (!got || typeof got !== 'object') return;
        var hitGroups = got.__hit && got.__hit.groups && typeof got.__hit.groups === 'object' ? got.__hit.groups : {};
        var gKeys = Object.keys(hitGroups);
        var ctlHit = (c.type === 'control' && (got.v === 'y' || got.v === 'n' || got.vc));
        if (!ctlHit && !gKeys.length) return;
        var ctlChanged = ctlHit && (cur.v || '') !== (got.vc ? '' : got.v);
        var evChanged = false;
        if (gKeys.length) evChanged = diffHitSig(cur, id, hitGroups) !== diffHitSig(got, id, hitGroups);
        if (!ctlChanged && !evChanged) return;
        var curSigP = diffClauseSig(cur, id);
        var curScP = curScoreOf(c, id);
        var curHasP = !!(curSigP || (curScP != null && curScP > 0));
        pushEntry(curHasP ? 'mod' : 'add', c, id, cur, got, curScP, null, true);
        return;
      }
      var curSig = diffClauseSig(cur, id);
      var curSc = curScoreOf(c, id);
      var curHas = !!(curSig || (curSc != null && curSc > 0));
      var impHas = !!(got && typeof got === 'object' && clauseImportHasContent(got, id));
      if (!curHas && !impHas) return;
      if (impHas && !curHas) {
        pushEntry('add', c, id, cur, got, curSc, diffImpScore(c, got, full));
        return;
      }
      if (curHas && !impHas) {
        pushEntry('del', c, id, cur, got, curSc, null);
        return;
      }
      var impSig = diffClauseSig(got, id);
      var impSc = diffImpScore(c, got, full);
      var scoreChanged = curSc != null && impSc != null && Math.abs(Number(curSc) - Number(impSc)) >= 0.01;
      if (curSig !== impSig || scoreChanged) pushEntry('mod', c, id, cur, got, curSc, impSc);
    });
    out.entries = out.added.concat(out.modified, out.deleted);
    return out;
  }

  /* 导入预览统计：不修改任何状态，只把解析结果汇总给用户确认 */
  function importSummary(r, full, ctx) {
    ctx = ctx || {};
    var BY = ctx.BY || {};
    var sum = { fields: 0, clauses: 0, ctlY: 0, ctlN: 0, ctlConflicts: [], ev: 0, score: 0, mt: 0, att: 0, scene: 0, tb724: 0, tb728: 0, ins: 0, dupName: 0, tech: 0, hasContent: false };
    if (full && r && r.scene && typeof r.scene === 'object') {
      ['img1', 'img2'].forEach(function (k) {
        var im = r.scene[k];
        if (im && typeof im.data === 'string' && /^data:image\/(?:png|jpe?g|gif|bmp|webp);base64,/.test(im.data)) sum.scene++;
      });
    }
    var P = (r && r.project) || {};
    Object.keys(P).forEach(function (k) {
      if (cleanImportValue(P[k])) sum.fields++;
    });
    var tech = (r && r.tech) || {};
    Object.keys(tech).forEach(function (k) {
      var t = tech[k];
      if (!t || typeof t !== 'object') return;
      if (cleanImportValue(t.a) || cleanImportValue(t.b)) sum.tech++;
    });
    Object.keys((r && r.c) || {}).forEach(function (id) {
      var got = r.c[id];
      if (!BY[id] || !got || typeof got !== 'object') return;
      var hit = got.__hit && typeof got.__hit === 'object' ? got.__hit : null;
      var hitGroups = hit && hit.groups && typeof hit.groups === 'object' ? hit.groups : {};
      if (!full) {
        if (!(got.v === 'y' || got.v === 'n') && !got.vc && !Object.keys(hitGroups).length) return;
        sum.clauses++;
        if (got.v === 'y') sum.ctlY++;
        else if (got.v === 'n') sum.ctlN++;
        if (got.vc) sum.ctlConflicts.push(id);
        Object.keys(got.ev || {}).forEach(function (k) {
          var km = /^o(\d+)_/.exec(k);
          if (km && hitGroups[km[1]]) sum.ev++;
        });
        return;
      }
      if (!clauseImportHasContent(got, id)) return;
      sum.clauses++;
      if (got.v === 'y') sum.ctlY++;
      else if (got.v === 'n') sum.ctlN++;
      if (got.vc) sum.ctlConflicts.push(id);
      var dd = got.__dup || {};
      if (got.ev) sum.ev += Object.keys(got.ev).length;
      sum.tb724 += dd.tb724 || 0;
      sum.tb728 += dd.tb728 || 0;
      sum.ins += dd.ins || 0;
      sum.dupName += dd.dupName || 0;
      if (Array.isArray(got.s)) sum.score += got.s.filter(function (x) { return x !== '' && x != null && Number(x) > 0; }).length;
      if (got.mt) sum.mt += Object.keys(got.mt).length;
      if (Array.isArray(got.att)) sum.att += countAttRows(got.att);
    });
    sum.hasContent = !!(sum.fields || sum.tech || sum.clauses || sum.ctlY || sum.ctlN || sum.ctlConflicts.length || sum.ev || sum.score ||
      sum.mt || sum.att || sum.scene || sum.tb724 || sum.tb728 || sum.ins);
    return sum;
  }


  function currentStdId() {
    return (window.GBWindowContext && window.GBWindowContext.stdId) || window.GB_STD_ID || 'gb50378-2024';
  }
  function serializeOf(st, view) {
    return JSON.stringify({
      app: 'gbrpt', stdId: currentStdId(), v: 1, savedAt: new Date().toISOString(),
      project: st.project, c: st.c, tech: st.tech || {},
      scene: st.scene || {},
      view: view || undefined          /* 保存时停留的页面，只跟着这份文件走 */
    }, null, 1);
  }

  function parseReport(text) {
    var d = JSON.parse(text);
    if (!d || d.app !== 'gbrpt') throw new Error('不是本系统的项目文件（.gbr）');
    var cur = currentStdId();
    var sid = (typeof d.stdId === 'string' && d.stdId.trim()) ? d.stdId.trim() : 'gb50378-2024';
    if (sid !== cur) {
      var nm = (window.GBWindowContext && window.GBWindowContext.standard && window.GBWindowContext.standard.shortName) || cur;
      throw new Error('这份 .gbr 报告属于规范「' + sid + '」，不能在当前规范窗口（' + nm + '）中打开');
    }
    return {
      project: d.project || {}, c: d.c || {}, tech: d.tech || {}, file: '',
      scene: d.scene || {},
      __view: (d.view && d.view.hash) ? { hash: String(d.view.hash), scroll: +d.view.scroll || 0 } : null
    };
  }

  window.GBReportIO = {
    evCellKeys: evCellKeys,
    buildFills: buildFills,
    parseDocxReport: parseDocxReport,
    parsePdfReport: parsePdfReport,
    applyImported: applyImported,
    importSummary: importSummary,
    importDiff: importDiff,
    serializeOf: serializeOf,
    parseReport: parseReport,
    _unescXml: unescXml
  };
})();
