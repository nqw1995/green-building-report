/* GB/T 50878-2013 工业自评估：导出前体检与首页填写进度统计（由 ind-app 注入状态和展示依赖） */
(function (root) {
  'use strict';
  root.GBIndCheck = function (deps) {
    deps = deps || {};
    var S = deps.getState;
    var DATA = deps.data;
    var IO = deps.io;
    var BY = deps.by;
    var SCORE_CLAUSES = deps.scoreClauses || [];
    var fmt = deps.fmt || function (n) { return String(n); };
    var esc = deps.esc || function (s) { return String(s == null ? '' : s); };
    var num = deps.num || function (v) { return parseFloat(v) || 0; };
    var openPre = deps.openPre;
    var getStarNames = deps.getStarNames || function () { return ['', '一星级', '二星级', '三星级']; };
    var getSharedChecks = deps.getSharedChecks || function () { return root.GBSharedChecks; };

    function progressStatsInd(st) {
      st = st || S() || {};
      var pg = { scored: 0, zero: 0, unfilled: 0, naOpt: 0, naStd: 0, total: 0 };
      SCORE_CLAUSES.forEach(function (c) {
        if (c.preNo) { pg.naStd++; return; }
        pg.total++;
        var x = (st.c && st.c[c.id]) || {};
        if (x.na && c.optionalNA) { pg.naOpt++; return; }
        if (x.score != null && x.score !== '') {
          if (num(x.score) > 0) pg.scored++;
          else pg.zero++;
          return;
        }
        pg.unfilled++;
      });
      pg.done = pg.scored + pg.zero + pg.naOpt;
      pg.pct = Math.round(pg.done / (pg.total || 1) * 100);
      pg.na = pg.naStd + pg.naOpt;
      return pg;
    }

    function issueListHtml(errors, warns, mode) {
      var h = '';
      var errLabel = mode === 'export' ? '阻断' : '需处理';
      if (errors.length) h += '<div class="ev-note err"><b>' + errLabel + '</b><span>' + errors.length + ' 项</span></div><ul class="ind-itemlist">' +
        errors.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      if (warns.length) h += '<div class="ev-note"><b>提醒</b><span>' + warns.length + ' 项</span></div><ul class="ind-itemlist">' +
        warns.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      if (!errors.length && !warns.length) h = '<div class="ev-note"><b>通过</b><span>未发现需要处理的问题。</span></div>';
      return h;
    }

    function collectIssues(mode) {
      var st = S(), T = IO.totals(st, DATA), errors = [], warns = [];
      var p = st.project || {};
      var IND_STAR_NAMES = getStarNames();
      /* 通用基础检查与 50378 共用同一套规则（GBSharedChecks.baseIssues），工业专项检查留在后面 */
      var GBSharedChecks = getSharedChecks();
      var sharedBase = (GBSharedChecks && typeof GBSharedChecks.baseIssues === 'function')
        ? GBSharedChecks.baseIssues({
          projectName: p.name, builder: p.builder,
          requireBuilder: true, checkSceneImage: true,
          hasSceneImage: !!String(p.sceneImg || '').trim()
        })
        : null;
      if (sharedBase) {
        sharedBase.forEach(function (it) {
          var msg = it.code === 'name' ? '项目名称未填写（封面和表 1 需要）。'
            : it.code === 'builder' ? '建设单位名称未填写。'
              : '尚未上传项目效果图（模板封面/表 1 将保留占位图）。';
          if (it.level === 'error') errors.push(msg); else warns.push(msg);
        });
      } else {
        if (!String(p.name || '').trim()) errors.push('项目名称未填写（封面和表 1 需要）。');
        if (!String(p.builder || '').trim()) warns.push('建设单位名称未填写。');
        if (!String(p.sceneImg || '').trim()) warns.push('尚未上传项目效果图（模板封面/表 1 将保留占位图）。');
      }
      if (T.failRequired && T.failRequired.length) {
        T.failRequired.forEach(function (id) {
          var c = BY[id];
          errors.push('必达分条文 ' + id + ' 已选择低于必达分：需 ≥ ' + fmt(c.required) + ' 分，当前 ' + fmt(IO.clauseNum(c, st)) + ' 分。');
        });
      }
      if (T.requiredPending && T.requiredPending.length) {
        warns.push('有 ' + T.requiredPending.length + ' 条必达分条文尚未选择得分（待确认）：' + T.requiredPending.join('、') + '；全部确认达标前不判定星级。');
      } else if (!(T.failRequired && T.failRequired.length) && T.requiredEarned + 1e-9 < T.requiredNeed) {
        errors.push('参评必达分条文合计 ' + fmt(T.requiredEarned) + ' 分，低于设计阶段必达分门限 ' + fmt(T.requiredNeed) + ' 分。');
      }
      /* 手填项是绿色专篇的“建设目标”，不是自评结论；导出封面/表 1/专篇汇总始终按核算结果填写 */
      var targetLv = String(p.level || '').trim();
      var targetDisp = IO.levelStars(targetLv);
      if (targetLv) {
        if (!IO.levelRank(targetLv)) {
          errors.push('建设目标星级「' + targetDisp + '」无效：GB/T 50878 仅设 ★、★★、★★★。');
        } else if (T.requiredState === 'pending') {
          warns.push('建设目标星级「' + targetDisp + '」不影响自评结论；当前仍有 ' + ((T.requiredPending && T.requiredPending.length) || 0) + ' 条必达分待确认，导出的自评星级将写「' + IO.levelStars(T.starLabel) + '」。');
        } else if (T.requiredState === 'fail') {
          warns.push('建设目标星级「' + targetDisp + '」仅用于绿色专篇“绿色工业建筑建设目标”；按当前数据自评星级为「' + IO.levelStars(T.starLabel) + '」。');
        } else {
          var calcLv = T.star ? IND_STAR_NAMES[T.star] : '未达星级';
          var calcDisp = IO.levelStars(calcLv);
          var targetRank = IO.levelRank(targetLv) || 0, calcRank = T.star || 0;
          if (targetLv !== calcLv) {
            if (targetRank > calcRank) warns.push('建设目标星级「' + targetDisp + '」高于按当前数据可达到的「' + calcDisp + '」（总得分 ' + fmt(T.total) + '）；导出的自评星级将按核算结果「' + calcDisp + '」填写，建设目标仅用于绿色专篇。');
            else warns.push('建设目标星级「' + targetDisp + '」低于按当前数据可达到的「' + calcDisp + '」；导出的自评星级将按核算结果「' + calcDisp + '」填写。');
          }
        }
      }
      var naList = [];
      SCORE_CLAUSES.forEach(function (c) {
        if (c.preNo) return;
        var x = st.c[c.id] || {};
        if (x.na && c.optionalNA) naList.push(c.id);
      });
      if (naList.length) warns.push('已选“○ 可不参评”的条文 ' + naList.length + ' 条：' + naList.join('、') + '，相应满分已从有效满分中扣除。');
      var emptyEv = 0, emptyAtt = 0;
      SCORE_CLAUSES.forEach(function (c) {
        if (c.preNo) return;
        var x = st.c[c.id] || {};
        if (x.na && c.optionalNA) return;
        if (!String(x.ev || '').trim()) emptyEv++;
        if (!String(x.att || '').trim()) emptyAtt++;
      });
      if (emptyEv) warns.push('有 ' + emptyEv + ' 条评分项未填写“评价要点”。');
      if (emptyAtt) warns.push('有 ' + emptyAtt + ' 条评分项未填写“实际提交材料”。');
      var sum = T.total + ' 分 · ' + IO.levelStars(T.starLabel) + '（参评满分 ' + fmt(T.denom) + '，折算后 ' + fmt(T.converted) + ' + 创新分 ' + fmt(T.tech) + '）';
      return { errors: errors, warns: warns, T: T, summary: sum, html: issueListHtml(errors, warns, mode) };
    }

    function showCheck() {
      var r = collectIssues();
      openPre('全报告体检', r.html, r.T.total + ' 分 · ' + IO.levelStars(r.T.starLabel), {});
    }

    return {
      progressStatsInd: progressStatsInd, issueListHtml: issueListHtml,
      collectIssues: collectIssues, showCheck: showCheck
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GBIndCheck;
})(typeof window !== 'undefined' ? window : globalThis);