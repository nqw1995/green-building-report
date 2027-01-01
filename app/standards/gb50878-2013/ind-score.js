/* GB/T 50878-2013 工业自评估：纯计分、星级与分数校验（浏览器/Node 共用） */
(function (root) {
  'use strict';
  function normNumText(v) {
    return String(v == null ? '' : v)
      .replace(/[\uFF10-\uFF19]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/\uFF0E/g, '.')
      .replace(/\uFF0D/g, '-');
  }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var m = normNumText(v).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  }
  function round(n, d) {
    var p = Math.pow(10, d == null ? 3 : d);
    return Math.round((Number(n) || 0) * p) / p;
  }
  /* 工业模板封面/表 1 的自评星级用 ★/★★/★★★ 表示；内部状态继续存中文星级，兼容旧 .gbr 与旧报告回读 */
  var STAR_BY_RANK = ['', '★', '★★', '★★★'];
  var LEVEL_BY_RANK = ['', '一星级', '二星级', '三星级'];
  var RANK_BY_LEVEL = { '★': 1, '★★': 2, '★★★': 3, '一星级': 1, '二星级': 2, '三星级': 3 };
  function levelRank(v) {
    var s = String(v == null ? '' : v).replace(/[\s\u3000]+/g, '');
    return RANK_BY_LEVEL[s] || 0;
  }
  function levelStars(v) {
    var raw = String(v == null ? '' : v).trim();
    var n = levelRank(raw);
    return n ? STAR_BY_RANK[n] : raw;
  }
  function canonicalLevel(v) {
    var raw = String(v == null ? '' : v).trim();
    var n = levelRank(raw);
    return n ? LEVEL_BY_RANK[n] : raw;
  }
  function fmt1(n) {
    var v = round(n, 1);
    if (Math.abs(v) < 1e-9) return '0';
    return v.toFixed(1);
  }
  function fmtScore(c, v) {
    var n = num(v);
    if (Math.abs(n) < 1e-9) return '0';
    /* 优先沿用模板下拉选项里的原始写法（如 2.0、0.7） */
    var opts = (c && c.options) || [];
    for (var i = 0; i < opts.length; i++) {
      if (opts[i] !== '○' && Math.abs(num(opts[i]) - n) < 1e-9) return String(opts[i]);
    }
    return fmt1(n);
  }
  /* 分值档位校验：6.1.1 等条文仅允许模板下拉列出的离散档位（如 0/1.0/1.5/2.0）。
     计分、导出、状态规范化与 Word 回读共用同一判定，避免 1.2 能导出却在重导时被清空。 */
  function scoreOptNums(c) {
    var opts = (c && c.options) || [], out = [];
    for (var i = 0; i < opts.length; i++) {
      var ot = String(opts[i] == null ? '' : opts[i]).trim();
      if (/^-?\d+(?:\.\d+)?$/.test(ot)) out.push(parseFloat(ot));
    }
    return out;
  }
  function scoreAllowed(c, val) {
    var nums = scoreOptNums(c);
    if (!nums.length) return true;
    for (var i = 0; i < nums.length; i++) {
      if (Math.abs(nums[i] - num(val)) < 1e-9) return true;
    }
    return false;
  }
  /* 得分统一口径：负数/低于分值下限按 0，超过满分按满分，保留两位小数 */
  function scoreValue(c, raw) {
    var val = num(raw);
    var min = num(c && c.scoreMin), max = num(c && c.scoreMax);
    if (val < 0) val = 0;
    if (min && val > 0 && val < min) val = 0;
    if (max && val > max) val = max;
    return round(val, 2);
  }
  /* Word 回读得分统一口径：负数/低于分值下限按 0，超过满分按满分，保留两位小数；
     明细表与总览表兜底共用，避免只修一边。若条文只允许离散档位（如 6.1.1 仅 0/1/1.5/2），
     区间内的非档位值不能直接计入总分，留空待人工核对并提示。 */
  function readDocxScore(c, raw, warnings, id, where) {
    var label = id + (where ? '（' + where + '）' : '');
    var base = num(raw);
    if (base < 0) warnings.push(label + ' 自评得分 ' + raw + ' 为负数，已按 0 分处理');
    else if (base > 0 && c.scoreMin != null && base + 1e-9 < num(c.scoreMin)) {
      warnings.push(label + ' 自评得分 ' + raw + ' 低于分值范围下限 ' + c.scoreMin + '，已按 0 分处理');
    } else if (c.scoreMax != null && base > num(c.scoreMax)) {
      warnings.push(label + ' 自评得分 ' + raw + ' 超过满分 ' + c.scoreMax + '，已按满分处理');
    }
    var val = scoreValue(c, base);
    var opts = (c && c.options) || [];
    if (!scoreAllowed(c, val)) {
      warnings.push(label + ' 自评得分 ' + raw + ' 不在允许分值档位（' + opts.join('/') + '）内，已留空，请人工核对');
      return null;
    }
    return val;
  }
  function emptyLike() {
    return { project: { name: '', builder: '', partner: '', level: '', sceneImg: '' }, basic: { ev: '', att: '' }, c: {} };
  }
  /* ---------- 计分 ---------- */
  function clauseChosen(c, state) {
    if (!c || c.type === 'basic') return false;
    var st = (state && state.c && state.c[c.id]) || {};
    if (st.na && c.optionalNA) return true;
    if (st.score == null || st.score === '') return false;
    return scoreAllowed(c, scoreValue(c, st.score));
  }
  function clauseValue(c, state) {
    if (!c || c.type === 'basic') return null;
    if (c.preNo) return '—';
    var st = (state && state.c && state.c[c.id]) || {};
    if (st.na && c.optionalNA) return '○';
    if (st.score == null || st.score === '') return 0;
    var v = scoreValue(c, st.score);
    /* 不在模板允许的离散档位内时不计分，导出按未确认处理，与 Word 回读一致 */
    if (!scoreAllowed(c, v)) return 0;
    return v;
  }
  function clauseNum(c, state) {
    var v = clauseValue(c, state);
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }
  function chapterStat(state, data, code) {
    var cs = data.clauses.filter(function (c) { return c.ch === code && c.type !== 'basic'; });
    var max = 0, eff = 0, designNA = 0, projectNA = 0, earned = 0, bonus = 0;
    cs.forEach(function (c) {
      var m = num(c.scoreMax);
      if (c.type === 'bonus') {
        max += m;
        var bv = clauseNum(c, state);
        bonus += bv; earned += bv;
        return;
      }
      max += m;
      if (c.preNo) { designNA += m; eff += 0; return; }
      var v = clauseValue(c, state);
      if (v === '○') { projectNA += m; return; }
      eff += m;
      earned += clauseNum(c, state);
    });
    return {
      code: code, max: round(max, 3), eff: round(eff, 3), designNA: round(designNA, 3),
      projectNA: round(projectNA, 3), earned: round(earned, 3), bonus: round(bonus, 3)
    };
  }
  function totals(state, data) {
    state = state || emptyLike();
    data = data || root.GB_DATA;
    var chSelf = {}, chMax = {}, chEff = {}, chDesignNA = {}, chProjectNA = {}, chEarned = {};
    var earned = 0, denom = 0, designNA = 0, projectNA = 0, tech = 0;
    ['4', '5', '6', '7', '8', '9', '10'].forEach(function (ch) {
      var s = chapterStat(state, data, ch);
      chMax[ch] = s.max; chEff[ch] = s.eff; chDesignNA[ch] = s.designNA; chProjectNA[ch] = s.projectNA;
      chSelf[ch] = s.earned; chEarned[ch] = s.earned;
      earned += s.earned; denom += s.eff; designNA += s.designNA; projectNA += s.projectNA;
    });
    var s11 = chapterStat(state, data, '11');
    tech = Math.min(s11.bonus, 10);
    chSelf['11'] = tech; chEarned['11'] = tech; chMax['11'] = s11.max; chEff['11'] = s11.max;
    var raw100 = denom > 0 ? earned / denom * 100 : 0;
    var converted = round(raw100, 1);
    var total = round(converted + tech, 1);
    /* 必达分校验：设计阶段只统计参评的必达分条文（10.1.1、10.1.2 不参评）。
       未选择得分的必达分条文按“待确认”处理（与 50378 控制项一致），不直接判不满足；
       只有明确选择得分且低于必达分才判不满足。 */
    var need = 0, reqEarned = 0, fails = [], pending = [];
    data.clauses.forEach(function (c) {
      if (c.required == null || c.type === 'basic' || c.preNo) return;
      var v = clauseValue(c, state);
      if (v === '○') return;
      need += num(c.required);
      if (!clauseChosen(c, state)) { pending.push(c.id); return; }
      /* 必达分达成分按每条必达分上限封顶：超出必达分的部分计入自评总分，但不再重复计入“必达分达成” */
      reqEarned += Math.min(clauseNum(c, state), num(c.required));
      if (clauseNum(c, state) + 1e-9 < num(c.required)) fails.push(c.id);
    });
    need = round(need, 3); reqEarned = round(reqEarned, 3);
    var reqState = fails.length ? 'fail' : (pending.length ? 'pending' : (reqEarned + 1e-9 >= need ? 'ok' : 'fail'));
    var reqOk = reqState === 'ok';
    var star = 0;
    if (reqOk) star = total >= 70 ? 3 : total >= 55 ? 2 : total >= 40 ? 1 : 0;
    var starLabel = reqState === 'fail' ? '不满足评价要求' : (reqState === 'pending' ? '星级待确认' : (star ? ['', '一星级', '二星级', '三星级'][star] : '未达星级'));
    return {
      chSelf: chSelf, chEarned: chEarned, chMax: chMax, chEff: chEff, chDesignNA: chDesignNA, chProjectNA: chProjectNA,
      earned: round(earned, 3), denom: round(denom, 3), designNA: round(designNA, 3), projectNA: round(projectNA, 3),
      raw100: round(raw100, 3), converted: converted, tech: round(tech, 3), total: total,
      star: star, starLabel: starLabel, requiredOk: reqOk, requiredState: reqState,
      requiredNeed: need, requiredEarned: reqEarned, requiredPending: pending, failRequired: fails, bonusMax: s11.max
    };
  }

  var api = {
    num: num, round: round, fmt1: fmt1, fmtScore: fmtScore,
    scoreOptNums: scoreOptNums, scoreAllowed: scoreAllowed, scoreValue: scoreValue,
    levelRank: levelRank, levelStars: levelStars, canonicalLevel: canonicalLevel, LEVEL_BY_RANK: LEVEL_BY_RANK,
    readDocxScore: readDocxScore, clauseChosen: clauseChosen, clauseValue: clauseValue,
    clauseNum: clauseNum, chapterStat: chapterStat, totals: totals
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBIndScore = api;
})(typeof window !== 'undefined' ? window : globalThis);