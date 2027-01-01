/* GB/T 50878-2013 工业自评估：首页/章节/条文/条文说明 HTML 渲染（纯拼装，由 ind-app 注入数据与状态） */
(function (root) {
  'use strict';
  root.GBIndRender = function (deps) {
    deps = deps || {};
    var S = deps.getState;
    var IO = deps.io;
    var DATA = deps.data;
    var META = deps.meta || {};
    var CHS = deps.chapters || [];
    var CHMAP = deps.chmap || {};
    var BY = deps.by || {};
    var BASIC_LIST = deps.basicList || [];
    var BASIC_IDS = deps.basicIds || [];
    var BASIC_TARGET_ID = deps.basicTargetId || '';
    var BASIC_RANGE = deps.basicRange || '';
    var SCORE_CLAUSES = deps.scoreClauses || [];
    var SCORE_ORDER = deps.scoreOrder || [];
    var IND_STAR_NAMES = deps.starNames || ['', '一星级', '二星级', '三星级'];
    var esc = deps.esc || function (s) { return String(s == null ? '' : s); };
    var fmt = deps.fmt || function (n) { return String(n); };
    var num = deps.num || function (v) { return parseFloat(v) || 0; };
    var progressStatsInd = deps.progressStatsInd || function () { return {}; };
    var attRowsHtml = deps.attRowsHtml || function () { return ''; };

  /* 软件主视图显示的等级：有项目自评等级（project.level）时以它为准；
     未选择时才临时显示按当前数据核算的结果并提示采用。 */
  function selfLevelView(T, P) {
    P = P || (S() && S().project) || {};
    var raw = String(P.level || '').trim();
    var canon = raw ? IO.canonicalLevel(raw) : '';
    var rank = canon ? IO.levelRank(canon) : 0;
    if (raw) return { declared: true, valid: !!rank, label: canon, disp: IO.levelStars(canon), rank: rank };
    return { declared: false, valid: false, label: T.starLabel, disp: IO.levelStars(T.starLabel), rank: T.star || 0 };
  }

  function indGradeHintHTML(T) {
    var lv = String((S().project && S().project.level) || '').trim();
    var lvDisp = IO.levelStars(lv);
    var lvRank = IO.levelRank(lv);
    var rank = T.star || 0;
    var calcLv = T.requiredState === 'ok' ? (rank ? IND_STAR_NAMES[rank] : '未达星级') : T.starLabel;
    var calcDisp = IO.levelStars(calcLv);
    if (lv && !lvRank) {
      return '<span class="grade-hint-item bad">项目自评等级「' + esc(lvDisp) + '」不适用于 GB/T 50878（仅设 ★、★★、★★★）</span>';
    }
    if (!lv) {
      return '<span class="grade-hint-item ' + (T.requiredState === 'ok' && rank ? '' : 'warn') + '">尚未选择项目自评等级；按当前数据核算为「' + esc(calcDisp) + '」' +
        (rank ? '<button type="button" class="btn sm accent grade-sync" data-sync-level="1">采用' + esc(calcDisp) + '</button>' : '') + '</span>';
    }
    if (lv === calcLv) return '<span class="grade-hint-item ok">项目自评等级：' + esc(lvDisp) + '（与核算结果一致）</span>';
    return '<span class="grade-hint-item warn">项目自评等级「' + esc(lvDisp) + '」与按当前数据核算结果「' + esc(calcDisp) + '」不一致；导出将按所选项目自评等级「' + esc(lvDisp) + '」填写</span>' +
      (rank ? '<button type="button" class="btn sm accent grade-sync" data-sync-level="1">采用' + esc(calcDisp) + '</button>' : '');
  }

  /* 建设单位名称 / 参与单位名称：对齐国标（GB/T 50378）的多行列表，一行一个单位，＋加行 / ✕删行 */
  function mfRowsHtml(k) {
    var P = S().project || {};
    var lines = String(P[k] || '').split(/\r?\n/);
    if (!lines.length) lines = [''];
    var h = '';
    lines.forEach(function (ln, li) {
      var ph = k === 'partner'
        ? (li === 0 ? '点击填写（设计、咨询等单位）' : '再填一个')
        : (li === 0 ? '点击填写' : '再填一个');
      h += '<div class="mf-row"><input data-mf-k="' + k + '" data-mf-i="' + li + '" value="' + esc(ln) + '"' +
        ' placeholder="' + ph + '">' +
        '<b class="mf-btn" data-mf-add="' + k + '" title="在下面加一行">＋</b>' +
        (lines.length > 1
          ? '<b class="mf-btn del" data-mf-del="' + k + '" data-mf-ri="' + li + '" title="删除这一行">✕</b>'
          : '<b class="mf-btn del" style="visibility:hidden">✕</b>') +
        '</div>';
    });
    return h;
  }
  function renderHome() {
    var st = S(), P = st.project || {}, T = IO.totals(st, DATA), LV = selfLevelView(T, P);
    var h = '';
    h += '<div class="crumb"><span>总览</span><span class="sep">/</span><span>项目自评总述</span></div>';
    h += '<div class="hero">';

    /* 项目基本信息 */
    h += '<div class="card" style="margin-bottom:0"><div class="card-hd"><h2>项目基本信息</h2>' +
      '<span class="sub">一、自评总述</span><span class="spacer"></span>' +
      '<button type="button" class="btn sm ghost no-print" data-sn-open="ev" data-sn-cid="" title="统一上传历史项目范例并查看、删除全部条文范例">📚 范例库上传/删除</button>' +
      '<a class="btn sm ghost no-print" id="btnImportReport" title="导入 GB/T 50878 工业自评估报告（.docx / .doc / .pdf，非空标签会先确认覆盖或新建）">⬆ 导入历史报告</a>' +
      '</div><div class="card-bd"><div class="form-grid">';
    h += '<div class="field full"><label>申报项目名称（必填）</label><input data-p="name" value="' + esc(P.name || '') + '" placeholder="如：××工业厂房建设项目"></div>';
    h += '<div class="field full"><label>建设单位名称</label><div class="mf-list" data-mf="builder">' + mfRowsHtml('builder') + '</div></div>';
    h += '<div class="field full"><label>参与单位名称</label><div class="mf-list" data-mf="partner">' + mfRowsHtml('partner') + '</div></div>';
    var curLv = String(P.level || '').trim();
    var lvOpts = ['', '一星级', '二星级', '三星级'];
    var hasBadLv = !!(curLv && lvOpts.indexOf(curLv) < 0);
    h += '<div class="field full"><label>项目自评等级</label><select data-p="level" title="导出封面、表 1 与绿色专篇的星级按此填写；按当前数据核算的结果仅作界面和导出前检查提示，不自动覆盖你的选择">' +
      lvOpts.map(function (o) {
        return '<option value="' + esc(o) + '"' + (curLv === o ? ' selected' : '') + '>' + (o ? esc(IO.levelStars(o)) : '— 请选择 —') + '</option>';
      }).join('') +
      (hasBadLv ? '<option value="' + esc(curLv) + '" selected>' + esc(IO.levelStars(curLv)) + '（无效，请重选）</option>' : '') +
      '</select>' +
      '<div class="grade-hint" id="gradeHint">' + indGradeHintHTML(T) + '</div></div>';
    h += '<div class="field full"><label>项目效果图（写入封面/表 1 效果图格）</label>' +
      '<div class="ind-imgbox">' +
      (P.sceneImg
        ? '<img src="' + esc(P.sceneImg) + '" alt="项目效果图" data-pick-scene="1" role="button" tabindex="0" title="点击更换项目效果图">'
        : '<div class="ind-imgempty ind-imgclick" data-pick-scene="1" role="button" tabindex="0" title="点击上传项目效果图">尚未上传项目效果图，点击上传</div>') +
      '<div class="row-flex"><button type="button" class="btn sm" id="btnPickScene">' + (P.sceneImg ? '更换效果图' : '上传效果图') + '</button>' +
      (P.sceneImg ? '<button type="button" class="btn sm ghost" id="btnClearScene">清除</button>' : '') +
      '<span class="cf-tip">建议 JPG/PNG，自动压缩到 1400px 内</span></div></div></div>';
    h += '</div></div></div>';

    /* 总得分 */
    h += '<div class="card" style="margin-bottom:0"><div class="card-hd"><h2>总得分</h2>' +
      '<span class="sub">折算后得分 + 技术进步与创新</span></div><div class="card-bd">' +
      '<div class="score-big"><div class="num" id="bigTotal">' + fmt(T.total) + '</div>' +
      '<div class="cap">折算后得分 ' + fmt(T.converted) + '（参评满分 ' + fmt(T.denom) + '） + 创新分 ' + fmt(T.tech) + ' / ' + fmt(T.bonusMax) + '</div>' +
      '<div class="star-row" id="indStarRow">' + [1, 2, 3].map(function (i) {
        return '<span class="star' + (LV.rank >= i ? ' on' : '') + '">★</span>';
      }).join('') + '</div>' +
      '<div style="margin-top:10px;text-align:center"><span id="indHomeStarPill" class="pill ' + (LV.rank ? 'gold' : (T.requiredState === 'fail' ? 'red' : (T.requiredState === 'pending' ? 'gold' : 'gray'))) + '">' + esc(LV.disp) + '</span></div></div>';
    h += '<div class="divider"></div>';
    var pg = progressStatsInd(st);
    var pgDone = pg.done;
    var pct = pg.pct;
    var pgNa = pg.na;
    h += '<div class="kv"><dt>填写进度</dt><dd>' +
      '<div style="height:6px;background:var(--line-2);border-radius:99px;overflow:hidden">' +
      '<i style="display:block;height:100%;width:' + pct + '%;background:linear-gradient(90deg,var(--brand),var(--brand-2))"></i></div>' +
      '<div id="progStats" style="font-size:11.5px;color:var(--ink-3);line-height:1.75;margin-top:4px">' +
      '评分项：已得分 <b>' + pg.scored + '</b> 条 · 已评价 0 分 <b>' + pg.zero + '</b> 条 · 未填写 <b>' + pg.unfilled + '</b> 条 · 不参评 <b>' + pgNa + '</b> 条' +
      '（完成合计 ' + pgDone + ' / ' + pg.total + ' 条，' + pct + '%；不参评含设计阶段 ' + pg.naStd + ' 条、项目情况 ' + pg.naOpt + ' 条）</div></dd></div>';
    var reqTxt;
    if (T.requiredState === 'ok') {
      reqTxt = '必达分满足：参评必达分条文合计 ' + fmt(T.requiredEarned) + ' / ' + fmt(T.requiredNeed) + ' 分。';
    } else if (T.requiredState === 'pending') {
      reqTxt = '<b style="color:var(--gold)">必达分待确认：还有 ' + T.requiredPending.length + ' 条尚未选择得分（' + T.requiredPending.join('、') + '）；全部确认达标前不判定星级。</b>';
    } else {
      reqTxt = '<b style="color:var(--danger)">必达分未满足：参评必达分条文合计 ' + fmt(T.requiredEarned) + ' / ' + fmt(T.requiredNeed) + ' 分' +
        (T.failRequired.length ? '，低于必达分的条文：' + T.failRequired.join('、') : '') + '。</b>';
    }
    h += '<div class="hint">' + reqTxt + '<br>' + esc(META.starRule || '一星级 40 分；二星级 55 分；三星级 70 分；必达分条文须逐条满足。') + '</div>';
    h += '</div></div></div>';

    /* 表 1 */
    h += '<div class="card"><div class="card-hd"><h2>表 1　项目自评得分情况</h2>' +
      '<span class="sub">GB/T 50878-2013 规划设计阶段</span><span class="spacer"></span>' +
      '<span id="indT1Pill" class="pill ' + (LV.rank ? 'gold' : (T.requiredState === 'fail' ? 'red' : (T.requiredState === 'pending' ? 'gold' : 'gray'))) + '">当前自评 ' + fmt(T.total) + ' 分 · ' + esc(LV.disp) + '</span></div>' +
      '<div class="card-bd"><div class="ev-p" style="line-height:1.95">' + esc(META.summary || '') + '</div>' +
      '<div class="scroll-x"><table class="tbl ind-t1-tbl"><thead><tr><th>章节</th>' +
      CHS.map(function (c) {
        var t1Head = { '4': '节地与<br>可持续发展场地', '6': '节水与<br>水资源利用', '7': '节材与<br>材料资源利用', '8': '室外环境与<br>污染物控制', '9': '室内环境与<br>职业健康' };
        return '<th class="num" title="' + esc(c.code + ' ' + c.name) + '"><span class="t1-code">' + esc(c.code) + '</span> ' + (t1Head[c.code] || esc(c.name)) + '</th>';
      }).join('') + '</tr></thead><tbody>' +
      '<tr><td>标准满分</td>' + CHS.map(function (c) { return '<td class="num">' + fmt(c.full) + '</td>'; }).join('') + '</tr>' +
      '<tr><td>设计阶段不参评</td>' + CHS.map(function (c) { return '<td class="num">' + (c.designNA ? fmt(c.designNA) : '—') + '</td>'; }).join('') + '</tr>' +
      '<tr><td>有效参评满分</td>' + CHS.map(function (c) { return '<td class="num">' + fmt(c.bonus ? c.full : (T.chEff[c.code] != null ? T.chEff[c.code] : c.eff)) + '</td>'; }).join('') + '</tr>' +
      '<tr><td>项目情况不参评</td>' + CHS.map(function (c) { return '<td class="num">' + (T.chProjectNA[c.code] ? fmt(T.chProjectNA[c.code]) : '—') + '</td>'; }).join('') + '</tr>' +
      '<tr><td><b>自评得分</b></td>' + CHS.map(function (c) {
        var v = T.chSelf[c.code] || 0;
        var isCh = c.code !== '11';
        return '<td class="num"><b style="color:var(--brand);font-size:15px">' + fmt(v) + '</b>' +
          (isCh ? ' <span style="font-size:10.5px;color:var(--ink-3)">/ ' + fmt(T.chEff[c.code] != null ? T.chEff[c.code] : c.eff) + '</span>' : ' <span style="font-size:10.5px;color:var(--ink-3)">附加分</span>') + '</td>';
      }).join('') + '</tr>' +
      '<tr class="total"><td>折算后得分<br>创新分 / 总得分</td><td colspan="' + CHS.length + '" class="num" style="font-size:14px">' +
      fmt(T.converted) + '　+　' + fmt(T.tech) + '　=　<b>' + fmt(T.total) + '</b>　　<span id="indT1Star">自评星级：' + esc(LV.disp) + '</span></td></tr>' +
      '</tbody></table></div>' +
      '<div class="ev-p" style="margin-top:10px">折算后得分 = 参评条文自评得分合计 ' + fmt(T.earned) + ' ÷ 参评条文满分合计 ' + fmt(T.denom) + ' × 100 = ' + fmt(T.converted) + '；总分 = ' + fmt(T.converted) + ' + ' + fmt(T.tech) + ' = ' + fmt(T.total) + '。</div>' +
      '</div></div>';

    /* 基本规定 */
    h += '<div class="card"><div class="card-hd"><h2>第 3 章　基本规定</h2>' +
      '<span class="sub">共 6 条合并为 1 个条目；不单独评分，评价要点与实际提交材料共用</span><span class="spacer"></span>' +
      '<span class="pill ' + ((String(st.basic.ev || '').trim() && String(st.basic.att || '').trim()) ? '' : 'gray') + '">' +
      ((String(st.basic.ev || '').trim() && String(st.basic.att || '').trim()) ? '已填写' : '待填写') + '</span></div>' +
      '<div class="card-bd"><a class="ind-basic-item ind-basic-merged" data-go="#/c/' + (BASIC_LIST[0] ? BASIC_LIST[0].ch : '3') + '/' + BASIC_TARGET_ID + '">' +
      '<b>' + esc(BASIC_RANGE) + '</b>基本规定（六条合并填写，共用评价要点与实际提交材料）</a>' +
      '<div class="hint" style="margin-top:8px">模板中 3.1.1～3.1.6 共用同一组填写格，进入本条目可查看六条原文并一次填写共用内容。</div></div></div>';

    /* 规范说明 */
    h += '<div class="card"><div class="card-hd"><h2>评分规则说明</h2><span class="sub">GB/T 50878-2013</span></div><div class="card-bd">' +
      '<div class="hint">' + (META.notes || []).map(function (n, i) { return (i + 1) + '. ' + esc(n); }).join('<br>') + '</div>' +
      (META.sources && META.sources.length ? '<div class="ind-src">依据：' + META.sources.map(function (s) { return esc(s.name || s); }).join('；') + '</div>' : '') +
      '</div></div>';
    return h;
  }

  /* ---------- 渲染：章节 ---------- */
  function choiceHtml(id, inline) {
    var c = BY[id];
    if (!c) return '';
    if (c.preNo) return '<span class="ind-pre-no">设计阶段不参评</span>';
    var st = S().c[id] || {};
    var curVal = '';
    if (st.na && c.optionalNA) curVal = '○';
    else if (st.score != null && st.score !== '') curVal = fmt(st.score);
    if (inline) {
      var opts = ['<option value=""' + (curVal === '' ? ' selected' : '') + '>—</option>'];
      (c.options || ['0']).forEach(function (o) {
        var val = o === '○' ? '○' : fmt(o);
        var label = o === '○' ? '○ 可不参评' : (o === '0' ? '0' : o);
        opts.push('<option value="' + esc(val) + '"' + (curVal === val ? ' selected' : '') + '>' + esc(label) + '</option>');
      });
      return '<select class="ind-sel" data-score="' + id + '" title="选择 ' + id + ' 自评得分">' + opts.join('') + '</select>';
    }
    var h = '<div class="ind-opts">';
    (c.options || ['0']).forEach(function (o) {
      var isNA = o === '○';
      var val = isNA ? '○' : fmt(o);
      var on = curVal === val;
      h += '<button type="button" class="ind-opt' + (isNA ? ' na' : '') + (on ? ' on' : '') + '" data-opt="' + esc(val) + '" data-id="' + id + '">' +
        (isNA ? '○ <small>可不参评</small>' : esc(o)) + '</button>';
    });
    return h + '</div>';
  }
  function renderChapter(code) {
    var ch = CHMAP[code];
    if (!ch) return '';
    var list = SCORE_CLAUSES.filter(function (c) { return c.ch === code; });
    var stat = IO.chapterStat(S(), DATA, code);
    var h = '';
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span><span>' + esc(code + ' ' + ch.name) + '</span></div>';
    h += '<div class="ch-head"><h2>第 ' + esc(code) + ' 章　' + esc(ch.name) + '</h2>' +
      '<div class="meta"><span>标准满分 <b>' + fmt(ch.full) + '</b></span>' +
      (ch.bonus ? '<span>附加分 <b>' + fmt(ch.full) + '</b>（最高）</span>' :
        '<span>有效参评满分 <b>' + fmt(stat.eff) + '</b></span><span>设计阶段不参评 <b>' + fmt(stat.designNA) + '</b></span><span>项目情况不参评 <b>' + fmt(stat.projectNA) + '</b></span>') +
      '<span>自评得分 <b>' + fmt(stat.earned) + '</b></span><span>条文 <b>' + list.length + '</b> 条</span></div></div>';

    var showName = !ch.bonus;
    var colCount = showName ? 6 : 5;
    h += '<div class="card"><div class="card-hd"><h2>本章得分表</h2>' +
      '<span class="sub">直接在表内选择得分；点条文号查看详情、评价要点与证明材料</span><span class="spacer"></span>' +
      '<span class="pill">合计 ' + fmt(stat.earned) + ' / ' + fmt(ch.bonus ? ch.full : stat.eff) + '</span></div>' +
      '<div class="card-bd tight"><div class="scroll-x"><table class="tbl sub-tbl ind-score-tbl">' +
      '<colgroup>' +
      (showName ? '<col style="width:112px">' : '') +
      '<col style="width:68px"><col><col style="width:86px"><col style="width:64px"><col style="width:132px"></colgroup>' +
      '<thead><tr>' +
      (showName ? '<th>名称</th>' : '') +
      '<th>编号</th><th>标准条文</th><th>分值范围</th><th class="num">必达分</th><th>自评得分</th></tr></thead><tbody>';
    var groups = [];
    list.forEach(function (c) {
      var g = groups[groups.length - 1];
      if (g && g.sec === c.sec) g.items.push(c);
      else groups.push({ sec: c.sec, name: c.secName || '', items: [c] });
    });
    groups.forEach(function (g) {
      g.items.forEach(function (c, gi) {
        var chosen = IO.clauseChosen(c, S());
        var isReq = c.required != null && !c.preNo;
        var fail = isReq && chosen && IO.clauseNum(c, S()) + 1e-9 < num(c.required);
        var rangeTxt = c.range || optionValueText(c);
        h += '<tr data-cid="' + esc(c.id) + '">';
        if (showName && gi === 0) {
          h += '<td class="ind-sec-cell" rowspan="' + g.items.length + '">' +
            esc(((g.sec || '') + ' ' + (g.name || '')).trim()) + '</td>';
        }
        h += '<td class="ind-code-cell"><a class="cl-link" data-clause-link="' + c.id + '" data-go="#/c/' + c.ch + '/' + c.id + '"><b>' + c.id + '</b></a></td>' +
          '<td class="ind-std-cell"><a class="cl-link" data-clause-link="' + c.id + '" data-go="#/c/' + c.ch + '/' + c.id + '" style="color:inherit">' + fmtTitleHtml(c.title) + '</a></td>' +
          '<td class="num ind-range-cell">' + esc(rangeTxt || '—') + '</td>' +
          '<td class="num">' + (c.required != null ? '<b style="color:var(--gold)">' + fmt(c.required) + '</b>' : '<span style="color:var(--ink-3)">—</span>') + '</td>' +
          '<td class="ind-self-cell">' + choiceHtml(c.id, true) +
          (isReq && !chosen ? '<div class="ind-score-hint warn">待确认必达分</div>' : '') +
          (isReq && fail ? '<div class="ind-score-hint red">低于必达分</div>' : '') + '</td></tr>';
      });
    });
    h += '<tr class="total"><td colspan="' + (colCount - 1) + '">本章合计' + (ch.bonus ? '（附加分，最高 10 分）' : '') + '</td>' +
      '<td class="num"><b style="font-size:15px;color:var(--brand)">' + fmt(stat.earned) + '</b>' +
      (ch.bonus ? '' : ' <span style="color:var(--ink-3);font-size:12px">/ ' + fmt(stat.eff) + '（有效参评）</span>') + '</td></tr>';
    h += '</tbody></table></div>';
    if (ch.designNA) h += '<div class="hint">本章设计阶段不参评条文满分合计 ' + fmt(ch.designNA) + ' 分；“○ 可不参评”条文由项目情况决定，选中后不计入有效参评满分。</div>';
    h += '</div></div>';
    return h;
  }

  /* ---------- 渲染：条文 ---------- */
  function fmtTitleHtml(t) {
    var parts = String(t == null ? '' : t).split('\n');
    if (parts.length <= 1) return esc(parts[0] || '');
    return esc(parts[0]) + '<div class="ind-title-sub">' + parts.slice(1).map(esc).join('<br>') + '</div>';
  }
  function optionValueText(c) {
    if (c.range) return c.range;
    if (c.scoreMin != null && c.scoreMax != null) return c.scoreMin === c.scoreMax ? fmt(c.scoreMax) : fmt(c.scoreMin) + '～' + fmt(c.scoreMax);
    return fmt(c.scoreMax || 0);
  }
  /* ---------- 条文说明（与 50378 同一套字段与页面配置：ex/pg/txp/txc/exTables/exFigures/exFormulas） ---------- */
  function expInline(s) {
    return esc(String(s == null ? '' : s))
      .replace(/&lt;(\/?)(sub|sup|i|b)&gt;/g, '<$1$2>')
      .replace(/\n/g, '<br>');
  }
  function expFormulaHtml(f) {
    if (!f || !f.html) return '';
    return '<div class="exp-formula">' +
      '<span class="fml-body">' + f.html + '</span>' +
      (f.no ? '<span class="fml-no">' + esc(f.no) + '</span>' : '') + '</div>';
  }
  function expCellHtml(x, tag) {
    var o = (x && typeof x === 'object' && !Array.isArray(x)) ? x : { v: x };
    var attrs = '';
    if (o.rs > 1) attrs += ' rowspan="' + o.rs + '"';
    if (o.cs > 1) attrs += ' colspan="' + o.cs + '"';
    return '<' + tag + attrs + '>' + esc(o.v == null ? '' : String(o.v)) + '</' + tag + '>';
  }
  function expFigureHtml(f) {
    if (!f || !f.src) return '';
    return '<figure class="exp-figure">' +
      '<img src="' + esc(f.src) + '" alt="' + esc(f.caption || '条文说明插图') + '" loading="lazy">' +
      (f.caption ? '<figcaption>' + esc(f.caption) + '</figcaption>' : '') + '</figure>';
  }
  function expTableHtml(t) {
    if (!t) return '';
    var headRows = t.headRows || (t.head && t.head.length ? [t.head] : []);
    var head = headRows.length
      ? '<thead>' + headRows.map(function (row) {
        return '<tr>' + (row || []).map(function (x) { return expCellHtml(x, 'th'); }).join('') + '</tr>';
      }).join('') + '</thead>' : '';
    var rows = (t.rows || []).map(function (row) {
      return '<tr>' + (row || []).map(function (x) { return expCellHtml(x, 'td'); }).join('') + '</tr>';
    }).join('');
    var cols = t.widths && t.widths.length
      ? '<colgroup>' + t.widths.map(function (w) { return '<col style="width:' + esc(w) + '">'; }).join('') + '</colgroup>' : '';
    var notes = t.notes && t.notes.length
      ? '<div class="exp-table-notes">' + t.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '';
    return '<div class="exp-table-wrap">' +
      (t.caption ? '<div class="exp-table-cap">' + esc(t.caption) + '</div>' : '') +
      '<table class="exp-table">' + cols + head + '<tbody>' + rows + '</tbody></table>' + notes + '</div>';
  }
  function openTxView(src, pg) {
    var d = document.createElement('div');
    d.className = 'tx-view';
    var bar = document.createElement('div');
    bar.className = 'tx-view-bar';
    bar.textContent = '技术细则第 ' + String(pg == null || pg === '' ? '—' : pg) + ' 页 · 点击任意处关闭';
    var img = document.createElement('img');
    img.setAttribute('src', String(src || ''));
    img.setAttribute('alt', '技术细则原文');
    d.appendChild(bar);
    d.appendChild(img);
    d.addEventListener('click', function () { if (d.parentNode) d.parentNode.removeChild(d); });
    document.body.appendChild(d);
  }
  function expBodyHtml(cc) {
    if (!(cc.ex && cc.ex.length)) return '<p class="exp-none">本标准未单列本条条文说明。</p>';
    var h = '';
    var exTables = cc.exTables || [];
    var exFigures = cc.exFigures || [];
    var exFormulas = cc.exFormulas || [];
    cc.ex.forEach(function (p, i) {
      h += '<p>' + expInline(p) + '</p>';
      exFigures.forEach(function (f) {
        if (f && (f.after == null ? cc.ex.length - 1 : f.after) === i) h += expFigureHtml(f);
      });
      exFormulas.forEach(function (f) {
        if (f && (f.after == null ? cc.ex.length - 1 : f.after) === i) h += expFormulaHtml(f);
      });
      exTables.forEach(function (t) {
        if (t && (t.after == null ? cc.ex.length - 1 : t.after) === i) h += expTableHtml(t);
      });
    });
    return h;
  }
  function expBasicHtml(c) {
    var bList = BASIC_LIST.length ? BASIC_LIST : BASIC_IDS.map(function (x) { return BY[x]; }).filter(Boolean);
    var h = '';
    var pgs = [];
    bList.forEach(function (x) { if (x.pg != null && x.pg !== '' && pgs.indexOf(x.pg) < 0) pgs.push(x.pg); });
    var pgTxt = '';
    if (pgs.length) {
      var pmin = Math.min.apply(null, pgs), pmax = Math.max.apply(null, pgs);
      pgTxt = pmin === pmax ? String(pmin) : pmin + '–' + pmax;
    }
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      '<a data-go="#/">' + esc((c.ch || '3') + ' 基本规定') + '</a><span class="sep">/</span>' +
      '<a data-go="' + esc(clauseHash(c, false)) + '">' + esc(BASIC_RANGE) + '</a><span class="sep">/</span><span>条文说明</span></div>';
    h += '<div class="exp-wrap ind-basic-exp">' +
      '<div class="exp-head">' +
      '<div class="exp-title-row"><span class="exp-id">' + esc(BASIC_RANGE) + '</span><h2>条文说明</h2>' +
      '<span class="exp-sec">' + esc(c.ch || '3') + ' 基本规定</span></div>' +
      '<div class="exp-meta"><span class="tag">GB/T 50878-2013</span>' +
      (pgTxt ? '<span class="tag">标准 PDF 第 ' + esc(pgTxt) + ' 页</span>' : '') +
      '<span class="tag warn">仅供理解参考，不具备与标准正文同等法律效力</span></div>' +
      '</div>';
    bList.forEach(function (x) {
      h += '<section class="exp-basic-sec" id="exp-' + esc(x.id) + '" data-bid="' + esc(x.id) + '">' +
        '<div class="exp-quote"><span class="q-lb">条文原文</span><b>' + esc(x.id) + '</b>　' + esc(x.title).replace(/\n/g, '<br>') + '</div>' +
        '<article class="exp-body">' + expBodyHtml(x) + '</article></section>';
    });
    var txC = null;
    bList.some(function (x) {
      if ((x.txc && x.txc.length) || (x.txp && x.txp.length)) { txC = x; return true; }
      return false;
    });
    if (!txC) txC = c;
    var crops = (txC.txc && txC.txc.length) ? txC.txc : null;
    var hasImg = !!(crops || (txC.txp && txC.txp.length));
    h += '<article class="exp-body exp-rule" data-cid="' + esc(BASIC_RANGE) + '"><div class="exp-rule-h">' +
      '<span class="er-t">技术细则<em>《绿色工业建筑评价技术细则》（GB/T 50878-2013）· ' + esc(BASIC_RANGE) + ' 共用</em></span>' +
      '</div><div class="tx-pane" data-pane="img">';
    if (crops) {
      crops.forEach(function (f, fi) {
        h += '<figure class="tx-pg"><figcaption>技术细则原文' +
          (crops.length > 1 ? '（' + (fi + 1) + '/' + crops.length + '）' : '') +
          '<span class="tx-zoom">点击放大</span></figcaption>' +
          '<img src="tx/' + esc(f) + '" data-pg="' + esc(txC.txp ? txC.txp[0] : '') + '" loading="lazy" alt="技术细则原文"></figure>';
      });
      h += '<p class="tx-hint">3.1.1～3.1.6 共用同一页原文截图，已去掉页眉页脚；点击图片可放大。</p>';
    } else if (hasImg) {
      for (var pp = txC.txp[0]; pp <= txC.txp[1]; pp++) {
        var pn = ('00' + pp).slice(-3);
        h += '<figure class="tx-pg"><figcaption>原书第 ' + esc(pp) + ' 页</figcaption>' +
          '<img src="tx/p' + esc(pn) + '.jpg" data-pg="' + esc(pp) + '" loading="lazy" alt="原书第 ' + esc(pp) + ' 页"></figure>';
      }
      h += '<p class="tx-hint">截图为扫描原件，点图片可放大。</p>';
    } else h += '<p class="exp-none">本条没定位到原书页，暂无截图。</p>';
    h += '</div></article>';
    h += '<div class="exp-foot single no-print"><a class="exp-nav mid" data-go="' + esc(clauseHash(c, false)) + '">' +
      '返回基本规定 ' + esc(BASIC_RANGE) + '</a></div></div>';
    return h;
  }
  function expHtml(id) {
    var c = BY[id];
    if (!c) return '';
    var isBasic = c.type === 'basic';
    if (isBasic) return expBasicHtml(c);
    /* 评分条文顺序导航 */
    var expOrder = SCORE_ORDER;
    var idx = expOrder.indexOf(id);
    var ch = CHMAP[c.ch];
    var chName = ch ? ch.name : (c.ch === '3' ? '基本规定' : '');
    var chCrumb = ch
      ? '<a data-go="#/c/' + ch.code + '">' + esc(ch.code + ' ' + ch.name) + '</a>'
      : '<a data-go="#/">' + esc(c.ch + ' ' + chName) + '</a>';
    var prevId = idx > 0 ? expOrder[idx - 1] : null;
    var nextId = idx >= 0 && idx < expOrder.length - 1 ? expOrder[idx + 1] : null;
    var h = '';
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      chCrumb + '<span class="sep">/</span>' +
      '<a data-go="' + esc(clauseHash(c, false)) + '">' + esc(id) + '</a><span class="sep">/</span><span>条文说明</span></div>';
    h += '<div class="exp-wrap">' +
      '<div class="exp-head">' +
      '<div class="exp-title-row"><span class="exp-id">' + esc(id) + '</span><h2>条文说明</h2>' +
      '<span class="exp-sec">' + esc(c.ch) + ' ' + esc(chName) + (c.secName ? ' · ' + esc(c.secName) : '') + '</span></div>' +
      '<div class="exp-meta"><span class="tag">GB/T 50878-2013</span>' +
      (c.pg ? '<span class="tag">标准 PDF 第 ' + esc(c.pg) + ' 页</span>' : '') +
      '<span class="tag warn">仅供理解参考，不具备与标准正文同等法律效力</span></div>' +
      '</div>' +
      '<div class="exp-quote"><span class="q-lb">条文原文</span>' +
      '<b>' + esc(id) + '</b>　' + esc(c.title).replace(/\n/g, '<br>') + '</div>' +
      '<article class="exp-body">' + expBodyHtml(c) + '</article>';

    var crops = (c.txc && c.txc.length) ? c.txc : null;
    var hasImg = !!(crops || (c.txp && c.txp.length));
    h += '<article class="exp-body exp-rule" data-cid="' + esc(id) + '"><div class="exp-rule-h">' +
      '<span class="er-t">技术细则<em>《绿色工业建筑评价技术细则》（GB/T 50878-2013）</em></span>' +
      '</div>';
    h += '<div class="tx-pane" data-pane="img">';
    if (crops) {
      crops.forEach(function (f, fi) {
        h += '<figure class="tx-pg"><figcaption>技术细则原文' +
          (crops.length > 1 ? '（' + (fi + 1) + '/' + crops.length + '）' : '') +
          '<span class="tx-zoom">点击放大</span></figcaption>' +
          '<img src="tx/' + esc(f) + '" data-pg="' + esc(c.txp ? c.txp[0] : '') + '" loading="lazy" alt="技术细则原文"></figure>';
      });
      h += '<p class="tx-hint">已按本条截取原书相应段落，去掉页眉页脚；点击图片可放大。</p>';
    } else if (hasImg) {
      for (var pp = c.txp[0]; pp <= c.txp[1]; pp++) {
        var pn = ('00' + pp).slice(-3);
        h += '<figure class="tx-pg"><figcaption>原书第 ' + esc(pp) + ' 页</figcaption>' +
          '<img src="tx/p' + esc(pn) + '.jpg" data-pg="' + esc(pp) + '" loading="lazy" alt="原书第 ' + esc(pp) + ' 页"></figure>';
      }
      h += '<p class="tx-hint">截图为扫描原件，点图片可放大。</p>';
    } else h += '<p class="exp-none">本条没定位到原书页，暂无截图。</p>';
    h += '</div>';
    h += '</article><div class="exp-foot no-print">';
    h += prevId
      ? '<a class="exp-nav" data-go="' + esc(clauseHash(BY[prevId], true)) + '">' +
        '<i>← 上一条</i><b>' + esc(prevId) + '　' + esc(BY[prevId].title.slice(0, 10)) + '</b></a>'
      : '<span class="exp-nav off"><i>← 上一条</i><b>已是最前</b></span>';
    h += '<a class="exp-nav mid" data-go="' + esc(clauseHash(c, false)) + '">' +
      (isBasic ? '返回基本规定 ' + esc(BASIC_RANGE) : '返回条文 ' + esc(id)) + '</a>';
    h += nextId
      ? '<a class="exp-nav next" data-go="' + esc(clauseHash(BY[nextId], true)) + '">' +
        '<i>下一条 →</i><b>' + esc(nextId) + '　' + esc(BY[nextId].title.slice(0, 10)) + '</b></a>'
      : '<span class="exp-nav off next"><i>下一条 →</i><b>已是最后</b></span>';
    h += '</div></div>';
    return h;
  }
  function clauseHash(c, exp) {
    if (!c) return '#/';
    if (c.type === 'basic') {
      if (exp) return '#/c/' + (c.ch || '3') + '/' + c.id + '/exp';
      return '#/c/' + (BASIC_LIST[0] ? (BASIC_LIST[0].ch || '3') : '3') + '/' + BASIC_TARGET_ID;
    }
    return '#/c/' + c.ch + '/' + c.id + (exp ? '/exp' : '');
  }
  function renderBasicClause() {
    var list = BASIC_LIST;
    if (!list.length) return '';
    var first = list[0], st = S(), b = st.basic || {};
    var ch = first.ch || '3';
    var h = '';
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      '<span>' + esc(ch + ' 基本规定') + '</span><span class="sep">/</span><span>' + esc(BASIC_RANGE) + '</span></div>';
    h += '<div class="card clause-top" data-clause-id="basic"><div class="card-bd"><div class="clause-title">' +
      '<span class="no">' + esc(BASIC_RANGE) + '</span>基本规定' +
      '<span class="badge ctl">基本规定</span><span class="badge sc">六条合并 · 不单独评分</span></div>' +
      '<div class="clause-compact-title" aria-label="当前条文"><span class="no">' + esc(BASIC_RANGE) + '</span>基本规定</div>' +
      '<div class="row-flex" style="margin-top:14px">' +
      '<a class="btn sm primary" id="btnExp">📖 条文说明</a>' +
      '<span class="cf-tip">3.1.1～3.1.6 六条各自条文说明，技术细则共用一页</span>' +
      '<button type="button" class="btn sm ghost no-print clause-fold-ctl clause-fold-toggle" data-clause-fold-toggle aria-expanded="true" title="收起条文标题">收起条文</button>' +
      '<button type="button" class="btn sm ghost no-print clause-fold-ctl clause-fold-mode" data-clause-fold-mode title="小窗口条文显示方式：滚动折叠（点击切换为固定展开）">小窗：滚动折叠</button>' +
      '<div class="cf-mid" style="margin-left:auto"><a class="btn sm accent" id="btnBack" data-go="#/" title="返回总览">↑ 返回总览</a></div>' +
      '</div></div></div>';
    h += '<div class="card"><div class="card-hd"><h2>条文原文</h2>' +
      '<span class="sub">' + esc(BASIC_RANGE) + ' 共 ' + list.length + ' 条</span></div><div class="card-bd">' +
      '<ul class="ind-itemlist">' + list.map(function (c) {
        return '<li><b>' + esc(c.id) + '</b>　' + esc(c.title) +
          ' <a class="cl-link" style="white-space:nowrap" data-go="' + esc('#/c/' + (c.ch || ch) + '/' + c.id + '/exp') + '">条文说明与细则</a></li>';
      }).join('') + '</ul></div></div>';
    h += '<div class="card"><div class="card-hd"><h2>1 评价要点：</h2>' +
      '<span class="sub">' + esc(BASIC_RANGE) + ' 六条共用；在 Word 模板中对应同一组单元格</span>' +
      '<span class="spacer"></span>' +
      '<button type="button" class="btn sm ghost no-print" data-sn-open="ev" data-sn-cid="3.1.1" title="查看并套用本条历史项目评价要点范例">范例库</button>' +
      '<button type="button" class="btn sm ghost no-print" data-sn-save="ev" data-sn-cid="3.1.1" title="将当前评价要点保存到范例库">存为范例</button>' +
      '<button type="button" class="btn sm ghost btn-clean-ta" data-clean-ta="textarea[data-b=\'ev\']" title="合并从 PDF 复制粘贴带来的句中断行，保留自然分段">整理断行</button>' +
      '</div><div class="card-bd">' +
      '<div class="ev-note"><b>说明</b><span>第 3 章基本规定不单独评分，是对申报项目的基本要求；3.1.1～3.1.6 的评价要点与实际提交材料共用下方填写区，只需填写一次。</span></div>' +
      '<div class="field" style="margin-top:12px"><label>评价要点（3.1.1～3.1.6 共用）</label>' +
      '<textarea data-b="ev" rows="6" placeholder="填写项目落实基本规定的说明，如规划符合性、工艺与规模、环保审批、资料完整性等。">' + esc(b.ev || '') + '</textarea></div>' +
      '</div></div>';
    var basicMats = [];
    list.forEach(function (c) {
      (c.materials || []).forEach(function (m) {
        if (m && basicMats.indexOf(m) < 0) basicMats.push(m);
      });
    });
    if (basicMats.length) {
      h += '<div class="card"><div class="card-hd"><h2>2 证明材料：</h2>' +
        '<span class="sub">建议提交清单：</span></div><div class="card-bd">' +
        '<ol class="ind-matlist">' + basicMats.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ol></div></div>';
    }
    h += '<div class="card"><div class="card-hd"><h2>3 实际提交材料：</h2><span class="spacer"></span>' +
      '<button type="button" class="btn sm ghost no-print" data-sn-open="att" data-sn-cid="3.1.1" title="查看并套用本条历史项目实际提交材料范例">材料范例</button>' +
      '<button type="button" class="btn sm ghost no-print" data-sn-save="att" data-sn-cid="3.1.1" title="将当前实际提交材料保存到范例库">存为范例</button>' +
      '</div><div class="card-bd">' +
      attRowsHtml('', b.att || '', (first && first.attRows) || 13, true, b) +
      '</div></div>';
    h += '<div class="clause-foot no-print">' +
      '<div class="cf-left">' +
      '<a class="btn sm primary" id="btnExp2">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 3.1.1～3.1.6 条条文说明与技术细则</span>' +
      '</div>' +
      '<div class="cf-mid"><a class="btn sm accent" id="btnBack2" data-go="#/" title="返回总览">↑ 返回总览</a></div>' +
      '<div class="cf-right"></div></div>';
    return h;
  }
  function renderClause(id, withExp) {
    var c = BY[id];
    if (!c) return '';
    if (c.type === 'basic') return renderBasicClause();
    var idx = SCORE_ORDER.indexOf(id);
    var st = S(), o = st.c[id] || {};
    var prevId = idx > 0 ? SCORE_ORDER[idx - 1] : '';
    var nextId = idx >= 0 && idx < SCORE_ORDER.length - 1 ? SCORE_ORDER[idx + 1] : '';
    var prevC = prevId ? BY[prevId] : null;
    var nextC = nextId ? BY[nextId] : null;
    var h = '';
    var ch = CHMAP[c.ch];
    var chCrumb = ch
      ? '<a data-go="#/c/' + ch.code + '">' + esc(ch.code + ' ' + ch.name) + '</a>'
      : '<a data-go="#/">' + esc(c.ch + ' 基本规定') + '</a>';
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      chCrumb + '<span class="sep">/</span><span>' + esc(c.id) + '</span></div>';

    h += '<div class="card clause-top" data-clause-id="' + esc(c.id) + '"><div class="card-bd"><div class="clause-title">' +
      '<span class="no">' + esc(c.id) + '</span>' + fmtTitleHtml(c.title) +
      (c.type === 'bonus' ? '<span class="badge bo">加分项</span>' : '<span class="badge sc">评分项</span>') +
      '<span class="badge sc">' + (c.preNo ? '设计阶段不参评' : '分值 ' + optionValueText(c)) + '</span>' +
      (c.required != null ? '<span class="badge bo">必达分 ' + fmt(c.required) + '</span>' : '') +
      (c.optionalNA ? '<span class="badge no">可填 ○ 不参评</span>' : '') + '</div>' +
      '<div class="clause-compact-title" aria-label="当前条文"><span class="no">' + esc(c.id) + '</span>' +
      esc(String(c.title || '').split(/\r?\n/)[0]) + '</div>' +
      '<div class="row-flex" style="margin-top:14px">' +
      '<a class="btn sm primary" id="btnExp">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 ' + esc(c.id) + ' 条条文说明</span>' +
      '<button type="button" class="btn sm ghost no-print clause-fold-ctl clause-fold-toggle" data-clause-fold-toggle aria-expanded="true" title="收起条文标题">收起条文</button>' +
      '<button type="button" class="btn sm ghost no-print clause-fold-ctl clause-fold-mode" data-clause-fold-mode title="小窗口条文显示方式：滚动折叠（点击切换为固定展开）">小窗：滚动折叠</button>' +
      '<div class="cf-mid" style="margin-left:auto">' +
      '<a class="btn sm ghost" id="btnPrev"' + (!prevC ? ' style="opacity:.4;pointer-events:none"' : '') + '>← 上一条</a>' +
      '<a class="btn sm accent" id="btnBack" title="回到本章得分表并定位本条">↑ 回到得分表</a>' +
      '<a class="btn sm ghost" id="btnNext"' + (!nextC ? ' style="opacity:.4;pointer-events:none"' : '') + '>下一条 →</a>' +
      '</div></div></div></div>';

    /* 评价要点：设计阶段不参评条文只展示固定提示，不提供填写入口，避免误填 */
    if (c.preNo) {
      h += '<div class="card"><div class="card-hd"><h2>1 评价要点：</h2></div>' +
        '<div class="card-bd"><div class="hint">设计阶段不参评</div></div></div>';
    } else {
      h += '<div class="card"><div class="card-hd"><h2>1 评价要点：</h2><span class="spacer"></span>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-open="ev" data-sn-cid="' + esc(c.id) + '" title="查看并套用本条历史项目评价要点范例">范例库</button>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-save="ev" data-sn-cid="' + esc(c.id) + '" title="将当前评价要点保存到范例库">存为范例</button>' +
        '<button type="button" class="btn sm ghost btn-clean-ta" data-clean-ta="textarea[data-k=\'ev\']" title="合并从 PDF 复制粘贴带来的句中断行，保留自然分段">整理断行</button></div>' +
        '<div class="card-bd"><div class="field"><textarea data-c="' + c.id + '" data-k="ev" rows="6" placeholder="填写本条评价要点的落实情况与支撑依据（如设计参数、计算结论、检测结果等）。">' +
        esc(o.ev || '') + '</textarea></div></div></div>';
    }

    /* 得分情况（按工业模板顺序与表头：评价内容 / 分值 / 分值范围 / 自评得分） */
    h += '<div class="card" id="selfCard"><div class="card-hd"><h2>2 得分情况：</h2><span class="spacer"></span>';
    if (!c.preNo) {
      var vv = IO.clauseValue(c, st);
      var reqChosen = IO.clauseChosen(c, st);
      var pillCls = c.required != null && reqChosen && IO.clauseNum(c, st) + 1e-9 < num(c.required) ? 'red' : (c.required != null && !reqChosen ? 'gold' : '');
      var pillTxt = c.required != null && !reqChosen
        ? '必达分待确认'
        : '本条自评 ' + (vv === '○' ? '○ 可不参评' : fmt(vv)) + ' / ' + fmt(c.scoreMax);
      h += '<span class="pill ' + pillCls + '" id="clausePill">' + esc(pillTxt) + '</span>';
    }
    h += '</div><div class="card-bd">';
    if (c.preNo) {
      h += '<div class="hint">设计阶段不参评</div>';
    } else {
      var evalLines = (c.items && c.items.length) ? c.items : [c.title];
      var itemScores = Array.isArray(c.itemScores) && c.itemScores.length === evalLines.length ? c.itemScores : null;
      var rangeTxt2 = c.range || optionValueText(c);
      var rowsHtml = '';
      if (itemScores) {
        for (var ei = 0; ei < evalLines.length; ei++) {
          rowsHtml += '<tr><td class="ind-eval-cell">' + esc(evalLines[ei]) + '</td>' +
            '<td class="ind-val-cell">' + esc(itemScores[ei] || '') + '</td>' +
            (ei === 0
              ? '<td class="ind-range-cell" rowspan="' + evalLines.length + '">' + esc(rangeTxt2) + '</td>' +
                '<td class="ind-self-cell" rowspan="' + evalLines.length + '">' + choiceHtml(id, true) + '</td>'
              : '') + '</tr>';
        }
      } else {
        rowsHtml = '<tr>' +
          '<td class="ind-eval-cell">' + evalLines.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</td>' +
          '<td class="ind-val-cell">' + esc(fmt(c.scoreMax)) + '</td>' +
          '<td class="ind-range-cell">' + esc(rangeTxt2) + '</td>' +
          '<td class="ind-self-cell">' + choiceHtml(id, true) + '</td>' +
          '</tr>';
      }
      h += '<div class="scroll-x"><table class="tbl sub-tbl ind-score-detail-tbl">' +
        '<colgroup><col><col style="width:86px"><col style="width:116px"><col style="width:136px"></colgroup>' +
        '<thead><tr><th>评价内容</th><th class="num">分值</th><th class="num">分值范围</th><th class="num">自评得分</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody></table></div>';
      if (c.notes && c.notes.length) h += '<div class="hint">' + c.notes.map(esc).join('<br>') + '</div>';
      if (o.src && /^local-/.test(String(o.src))) {
        h += '<div class="ind-src">当前得分/要点来自本地文件识别（' + esc(String(o.src).replace(/^local-/, '规则 ')) + '），请对照原文核实。</div>';
      }
    }
    h += '</div></div>';

    /* 推荐材料 */
    if (c.materials && c.materials.length) {
      h += '<div class="card"><div class="card-hd"><h2>3 证明材料：</h2><span class="sub">建议提交清单：</span></div><div class="card-bd">' +
        '<ol class="ind-matlist">' + c.materials.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ol></div></div>';
    }

    /* 实际提交材料：按模板该条的编号行数渲染，不再用一整块自由文本 */
    if (c.preNo) {
      h += '<div class="card"><div class="card-hd"><h2>4 实际提交材料：</h2></div>' +
        '<div class="card-bd"><div class="hint">设计阶段不参评</div></div></div>';
    } else if (c.attRows) {
      h += '<div class="card"><div class="card-hd"><h2>4 实际提交材料(路径应与“3 证明材料”相对应）：</h2><span class="spacer"></span>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-open="att" data-sn-cid="' + esc(c.id) + '" title="查看并套用本条历史项目实际提交材料范例">材料范例</button>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-save="att" data-sn-cid="' + esc(c.id) + '" title="将当前实际提交材料保存到范例库">存为范例</button></div>' +
        '<div class="card-bd">' + attRowsHtml(c.id, o.att || '', c.attRows, false, o) + '</div></div>';
    } else {
      h += '<div class="card"><div class="card-hd"><h2>4 实际提交材料：</h2>' +
        '<span class="sub">模板无编号栏，可填过程记录</span><span class="spacer"></span>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-open="att" data-sn-cid="' + esc(c.id) + '" title="查看并套用本条历史项目实际提交材料范例">材料范例</button>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-save="att" data-sn-cid="' + esc(c.id) + '" title="将当前实际提交材料保存到范例库">存为范例</button>' +
        '<button type="button" class="btn sm ghost btn-clean-ta" data-clean-ta="textarea[data-k=\'att\']" title="合并从 PDF 复制粘贴带来的句中断行，保留自然分段">整理断行</button></div>' +
        '<div class="card-bd"><div class="field"><textarea data-c="' + c.id + '" data-k="att" rows="4" placeholder="填写材料全称及查阅路径（图纸注明图名、图号）">' +
        esc(o.att || '') + '</textarea></div></div></div>';
    }

    /* 底部操作条：与 50378 一致，左=条文说明，中=上一条/回到得分表/下一条 */
    h += '<div class="clause-foot no-print">' +
      '<div class="cf-left">' +
      '<a class="btn sm primary" id="btnExp2">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 ' + esc(c.id) + ' 条条文说明</span>' +
      '</div>' +
      '<div class="cf-mid">' +
      '<a class="btn sm ghost" id="btnPrev2"' + (!prevC ? ' style="opacity:.4;pointer-events:none"' : '') + '>← 上一条</a>' +
      '<a class="btn sm accent" id="btnBack2" title="回到本章得分表并定位本条">↑ 回到得分表</a>' +
      '<a class="btn sm ghost" id="btnNext2"' + (!nextC ? ' style="opacity:.4;pointer-events:none"' : '') + '>下一条 →</a>' +
      '</div>' +
      '<div class="cf-right"></div>' +
      '</div>';

    return h;
  }

    return {
      indGradeHintHTML: indGradeHintHTML,
      mfRowsHtml: mfRowsHtml,
      renderHome: renderHome,
      choiceHtml: choiceHtml,
      renderChapter: renderChapter,
      renderBasicClause: renderBasicClause,
      renderClause: renderClause,
      fmtTitleHtml: fmtTitleHtml,
      optionValueText: optionValueText,
      expInline: expInline,
      expFormulaHtml: expFormulaHtml,
      expCellHtml: expCellHtml,
      expFigureHtml: expFigureHtml,
      expTableHtml: expTableHtml,
      expBodyHtml: expBodyHtml,
      expBasicHtml: expBasicHtml,
      expHtml: expHtml,
      clauseHash: clauseHash,
      openTxView: openTxView
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GBIndRender;
})(typeof window !== 'undefined' ? window : globalThis);
