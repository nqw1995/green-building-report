/* 导出前自动检查、报告体检与材料清单汇总（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppExportCheck = function (rawEnv) {
    var env = rawEnv || {};
    var state = env.state || {};
    var getState = env.getState || function () { return {}; };
    var GRADE_RANK = env.GRADE_RANK;
    var BY = env.BY, CS = env.CS, ORDER = env.ORDER || [], attHasData = env.attHasData, calcGradeInfo = env.calcGradeInfo,
      clauseScore = env.clauseExportScore || env.clauseScore, cs = env.cs;
    var ctlVal = env.ctlVal, esc = env.esc, evHasInput = env.evHasInput, mtHasData = env.mtHasData, qLegal = env.qLegal, qWarnFromState = env.qWarnFromState;
    var r1 = env.r1, recDataSig = env.recDataSig, recScoreSig = env.recScoreSig, rowSelState = env.rowSelState, safeExportBuild = env.safeExportBuild, showExportDone = env.showExportDone, szAreaInfo = env.szAreaInfo, szAreaNum = env.szAreaNum;
    var szZ = env.szZ, szAutoBasic = env.szAutoBasic || function () { return {}; }, t711DataIssue = env.t711DataIssue, t711FailItems = env.t711FailItems, t711FailSummary = env.t711FailSummary, t724AllLoadRates = env.t724AllLoadRates, t724RateConflict = env.t724RateConflict, t724ScoreFromRate = env.t724ScoreFromRate;
    var t726Fmt = env.t726Fmt, t728AllRates = env.t728AllRates, t728RateConflict = env.t728RateConflict, t728ScoreFromRate = env.t728ScoreFromRate, toast = env.toast, totals = env.totals;
  /* 专篇旧手填基本规定字段 vs 条文/表 2 自动核算值；导出改用自动值，发现不一致时只在导出前提醒 */
  var SZ_BASIC_PAIRS = [
    ['loadReduce', '7.2.4', '建筑供暖空调负荷降低比例', '%'],
    ['envelopeImprove', '7.2.4', '围护结构热工性能提高比例', '%'],
    ['wallAir', '5.2.7', '住宅分户墙空气声隔声性能', 'dB'],
    ['slabAir', '5.2.7', '住宅分户楼板空气声隔声性能', 'dB'],
    ['slabImpact', '5.2.7', '住宅分户楼板撞击声隔声性能', 'dB'],
    ['pollutantReduce', '5.2.1', '室内主要空气污染物浓度降低比例', '%'],
    ['carbon', '9.2.7', '建筑全寿命期碳排放强度', ''],
    ['greenMat', '7.2.18', '绿色建材应用比例', '%'],
    ['energyIdx', '7.2.8', '公共建筑能耗指标', ''],
    ['waterGrade', '7.2.10', '节水器具用水效率等级', '级']
  ];
  function szValTxt(v) {
    return String(v == null ? '' : v).replace(/\r?\n/g, ' ').replace(/[ \t\u00A0\u3000]+/g, ' ').trim();
  }
  function szValNum(v) {
    var m = /(-?\d+(?:\.\d+)?)/.exec(szValTxt(v).replace(/,/g, ''));
    if (!m) return null;
    var n = parseFloat(m[1]);
    return isFinite(n) ? n : null;
  }
  function szValDiffers(a, b) {
    var sa = szValTxt(a), sb = szValTxt(b);
    if (sa === sb) return false;
    var na = szValNum(sa), nb = szValNum(sb);
    if (na != null && nb != null) return Math.abs(na - nb) > 0.05;
    return sa.replace(/\s+/g, '') !== sb.replace(/\s+/g, '');
  }
  function szValShow(v, unit) {
    var s = szValTxt(v);
    if (unit && s.indexOf(unit) < 0) s += unit;
    return s;
  }
  /* 安全自动修复：只把专篇旧手填值同步为条文/表 2 已核算出的自动值，不创造或推断任何数据 */
  function syncSzBasicFromAuto(key) {
    var pair = null;
    for (var i = 0; i < SZ_BASIC_PAIRS.length; i++) if (SZ_BASIC_PAIRS[i][0] === key) { pair = SZ_BASIC_PAIRS[i]; break; }
    if (!pair) { if (toast) toast('未找到对应的专篇字段'); return false; }
    var auto = {};
    try { auto = szAutoBasic() || {}; } catch (e) { auto = {}; }
    var autoVal = szValTxt(auto[key]);
    if (!autoVal) { if (toast) toast('按当前条文数据暂不能自动核算：' + pair[2]); return false; }
    var Z = szZ() || {};
    Z[key] = autoVal;
    /* 仅在页面上存在对应输入框时同步其显示值；旧字段当前通常无输入框 */
    var inp = document.querySelector('#view [data-sz="' + key + '"], #view [data-p="' + key + '"]');
    if (inp) inp.value = autoVal;
    if (env.save) { try { env.save(); } catch (eSave) { } }
    if (toast) toast('已采用自动核算值：' + pair[2] + ' ' + szValShow(autoVal, pair[3]));
    return true;
  }
  /* ================= 导出前自动检查 ================= */
  function exportPrecheck(kind) {
    kind = kind || 'self';
    var full = kind === 'self' || kind === 'all';
    /* 面积只对含项目概况面积的导出类型检查，但不能被 full 吞掉：
       “一起导出”包含审查报告和绿色专篇，必须与单独导出一样提示面积缺失/分项不一致 */
    var needArea = kind === 'review' || kind === 'shenzhen' || kind === 'all';
    var needSzBasic = kind === 'shenzhen' || kind === 'all';
    /* 等级差异对自评估、审查报告及一起导出提示；最终统一以软件里的项目自评等级为准，
       检查只提醒，由用户决定是否修改 */
    var needGrade = kind === 'self' || kind === 'review' || kind === 'all';
    var items = [], P = getState().project || {}, T = totals();
    function add(level, cat, id, title, detail, focus, action, actionLabel, anchor) {
      items.push({ level: level, cat: cat, id: id || '', title: title, detail: detail || '', focus: focus || '',
        action: action || '', actionLabel: actionLabel || '', anchor: anchor || '' });
    }
    var missBase = [];
    /* 通用基础检查与 50878 共用同一套规则（GBSharedChecks.baseIssues），各规范专项检查留在下面 */
    var sharedBase = (window.GBSharedChecks && typeof window.GBSharedChecks.baseIssues === 'function')
      ? window.GBSharedChecks.baseIssues({ projectName: P.name, builder: P.builder, requireBuilder: full })
      : [{ code: 'name', level: 'error', title: '项目名称未填写', detail: '项目名称是必填项，会写入封面和导出文件名。', focus: 'name' }];
    sharedBase.forEach(function (it) {
      if (it.code === 'name') add('error', '基本信息', '', it.title, it.detail, 'name');
    });
    var builderMissingShared = sharedBase.some(function (it) { return it.code === 'builder'; });
    var typeNow = String(P.type || '').trim();
    var typeKnown = /混合/.test(typeNow) || /公共|公建/.test(typeNow) || /住宅|居住|居建/.test(typeNow);
    if (!typeKnown) {
      add('warn', '基本信息', '', typeNow ? '建筑类型无法识别' : '未选择建筑类型',
        typeNow
          ? '当前建筑类型「' + typeNow + '」不是住宅建筑 / 公共建筑 / 住宅+公建混合，审查报告封面不会勾选建筑类型；请到首页重新选择。'
          : '建筑类型为空，审查报告封面不会勾选建筑类型，条文计分也会同时显示住宅和公共建筑两张表；请到首页选择。', 'type');
    }
    if (needArea) {
      var Zc = szZ(), areaC = szAreaInfo(getState().project || {}, Zc);
      if (!areaC.above && !areaC.below && !areaC.total) {
        add('warn', '基本信息', '', '建筑面积未填写',
          '地上建筑面积、地下建筑面积、总建筑面积均为空，导出后项目概况中的面积会留空。', 'sz:areaAbove');
      } else if (areaC.above !== '' && areaC.below !== '' && areaC.total !== '' && typeof szAreaNum === 'function') {
        var areaAboveNumC = parseFloat(szAreaNum(areaC.above)), areaBelowNumC = parseFloat(szAreaNum(areaC.below)), areaTotalNumC = parseFloat(szAreaNum(areaC.total));
        if (isFinite(areaAboveNumC) && isFinite(areaBelowNumC) && isFinite(areaTotalNumC) && Math.abs(areaAboveNumC + areaBelowNumC - areaTotalNumC) > 0.01) {
          var areaSumC = String(Math.round((areaAboveNumC + areaBelowNumC) * 100) / 100);
          add('warn', '基本信息', '', '建筑面积分项与总面积不一致',
            '地上建筑面积 ' + areaC.above + '㎡ + 地下建筑面积 ' + areaC.below + '㎡ = ' + areaSumC + '㎡，与总建筑面积 ' + areaC.total + '㎡ 不一致，请核对。', 'sz:areaTotal');
        }
      }
    }
    if (full) {
      if (builderMissingShared) missBase.push('建设单位名称');
      if (!String(P.partners || '').trim()) missBase.push('参与单位名称');
      if (!String(P.brief || '').trim()) missBase.push('简要说明');
      if (missBase.length) {
        var firstFocus = !String(P.builder || '').trim() ? 'builder'
          : (!String(P.partners || '').trim() ? 'partners' : 'brief');
        add('warn', '基本信息', '', '封面/概况信息未填完整',
          missBase.join('、') + '为空，导出后模板对应位置会留空。', firstFocus);
      }
    }
    var giLevel = needGrade ? calcGradeInfo(T) : null;
    var level = String(P.level || '').trim();
    if (needGrade) {
      if (!giLevel.valid) {
        add('warn', '申报星级', '', level ? '当前数据暂不能评定等级' : '未选择项目自评等级',
          (level ? '项目自评等级填的是「' + level + '」，但' : '项目自评等级为空，且') +
          giLevel.reason + '，暂不能与计算等级核对。', 'level');
      } else if (!level) {
        add('warn', '申报星级', '', '未选择项目自评等级',
          '项目自评等级为空，无法与按当前数据计算的「' + giLevel.label + '」核对（Q=' + T.q + '）。',
          'level', 'sync-level', '采用' + giLevel.label);
      } else if (GRADE_RANK[level] == null || GRADE_RANK[level] !== giLevel.rank) {
        var lrNow = GRADE_RANK[level];
        var higher = lrNow == null || lrNow > giLevel.rank;
        var detailGrade = higher
          ? '项目自评等级为「' + level + '」，高于按当前数据可达到的「' + giLevel.label + '」（Q=' + T.q +
            (giLevel.reason ? '；' + giLevel.reason : '') + '）。导出仍按项目自评等级；可保留原等级，也可补充得分或修改自评等级。'
          : '项目自评等级为「' + level + '」，按当前数据已达到「' + giLevel.label + '」（Q=' + T.q +
            '）。导出仍按项目自评等级；可保留原等级，也可采用计算等级。';
        add('warn', '申报星级', '', '申报星级与计算星级不一致', detailGrade,
          'level', 'sync-level', '采用' + giLevel.label);
      }
    }
    if (needSzBasic) {
      var Zbasic = szZ() || {}, autoBasic = {};
      try { autoBasic = szAutoBasic() || {}; } catch (eBasic) { autoBasic = {}; }
      SZ_BASIC_PAIRS.forEach(function (pair) {
        var key = pair[0], clause = pair[1], label = pair[2], unit = pair[3];
        var manualVal = szValTxt(Zbasic[key]), autoVal = szValTxt(autoBasic[key]);
        if (manualVal === '' || autoVal === '' || !szValDiffers(manualVal, autoVal)) return;
        add('warn', '数据一致性', clause, '专篇手填值与条文自动值不一致：' + label,
          '专篇旧手填值为「' + szValShow(manualVal, unit) + '」，按条文 ' + clause +
          ' 自动核算为「' + szValShow(autoVal, unit) + '」；导出将采用自动核算值，可点右侧按钮同步，也可回到条文核对数据。',
          '', 'sync-sz-basic:' + key, '采用自动核算值');
      });
    }
    CS.forEach(function (c) {
      if (c.type === 'control') {
        var cv = ctlVal(c.id);
        if (cv === 'u') add('error', '控制项', c.id, c.id + ' 控制项待确认', c.title || '尚未确认达标/不达标。');
        else if (cv === 'n') {
          var stC = cs(c.id), detailC = c.title || '按不达标导出。', anchorC = '';
          if (c.id === '7.1.1') {
            var failsC = t711FailItems(stC), sumC = t711FailSummary(stC, 8);
            if (failsC.length) {
              detailC = sumC + '。';
              anchorC = 't711fail:' + failsC[0].key;
            }
          }
          add('warn', '控制项', c.id, c.id + ' 控制项不达标', detailC, '', '', '', anchorC);
        }
      }
    });
    if (!full) {
      return {
        items: items,
        errors: items.filter(function (x) { return x.level === 'error'; }),
        warns: items.filter(function (x) { return x.level === 'warn'; })
      };
    }
    CS.forEach(function (c) {
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var RS = rowSelState(c);
      if (!qWarnFromState(RS)) return;
      var detail;
      if (!RS.hasDetail && !(RS.rawNow > 0)) {
        detail = '得分表选了 ' + r1(RS.qv) + ' 分，但「得分自评」明细还没填（导出时按手选分兜底）。';
      } else {
        detail = '得分表手选 ' + r1(RS.qv) + ' 分，条文明细算出 ' + r1(RS.rawNow) +
          ' 分（导出按实际明细分计入）。';
      }
      add('warn', '得分一致性', c.id, c.id + ' 手选得分与明细不一致', detail);
    });
    CS.forEach(function (c) {
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var sc = clauseScore(c.id);
      if (!(sc > 0)) return;
      var st = cs(c.id);
      var hasEv = evHasInput(st.ev) || evHasInput(st.ins);
      var hasProof = mtHasData(st) || attHasData(st);
      if (hasEv && hasProof) return;
      var miss = [];
      if (!hasEv) miss.push('评价要点');
      if (!hasProof) miss.push('证明材料');
      add('warn', '要点与材料', c.id, c.id + ' 已得分但缺少' + miss.join('、'),
        '本条自评得分 ' + sc + ' 分，但' + miss.join('、') + '还是空的，请补全后再导出。');
    });
    var staleDone = {};
    function addStale(id, title, detail) {
      if (staleDone[id]) return;
      staleDone[id] = 1;
      add('warn', '识别数据与得分', id, title, detail);
    }
    var st711 = getState().c && getState().c['7.1.1'];
    if (st711) {
      var msg711 = t711DataIssue(st711);
      if (msg711) {
        var fails711 = t711FailItems(st711), sum711 = t711FailSummary(st711, 8);
        var det711 = '当前参数数据与表内勾选/控制项状态不一致：' + msg711 + '；请核对并重新判定。' +
          (fails711.length ? sum711 + '。' : '');
        addStale('7.1.1', '7.1.1 参数数据与判定不一致', det711);
        if (fails711.length) items[items.length - 1].anchor = 't711fail:' + fails711[0].key;
      }
    }
    ['7.2.4', '7.2.8'].forEach(function (id) {
      var c = BY[id], st = getState().c && getState().c[id];
      if (!c || !st) return;
      var cfRate = id === '7.2.4' ? t724RateConflict(st) : t728RateConflict(st);
      if (cfRate) {
        add('warn', '得分一致性', id, id + ' 降低幅度与参照值/设计值不一致',
          '当前' + (id === '7.2.4' ? '负荷' : '能耗') + '降低幅度 ' + t726Fmt(cfRate.stored, 1) +
          '%，按表内参照值/设计值应为 ' + t726Fmt(cfRate.calc, 1) +
          '%；修改参照值/设计值会自动重算，手填降幅请核对后再导出。');
      }
      if (String(st.q == null ? '' : st.q).trim() !== '' && qLegal(c, st.q) != null) return;
      if (id === '7.2.4') {
        var rates = t724AllLoadRates(st);
        if (!rates.length) return;
        var min = Math.min.apply(null, rates);
        var exp = String(t724ScoreFromRate(min));
        var cur = String(st.s && st.s[6] != null ? st.s[6] : '').trim();
        if (cur !== exp) addStale(id, '7.2.4 负荷表数据与得分不一致',
          '当前负荷表最低降低幅度 ' + t726Fmt(min, 1) + '%，按规则第 2 款应得 ' + exp +
          ' 分，明细当前为 ' + (cur || '空') + ' 分；请核对或重新识别。');
      } else {
        var rates8 = t728AllRates(st);
        if (!rates8.length) return;
        var min8 = Math.min.apply(null, rates8);
        var exp8 = String(t728ScoreFromRate(min8));
        var cur8 = String(st.s && st.s[0] != null ? st.s[0] : '').trim();
        if (cur8 !== exp8) addStale(id, '7.2.8 能耗表数据与得分不一致',
          '当前能耗表最低降低幅度 ' + t726Fmt(min8, 1) + '%，按规则第 1 款应得 ' + exp8 +
          ' 分，明细当前为 ' + (cur8 || '空') + ' 分；请核对或重新识别。');
      }
    });
    CS.forEach(function (c) {
      if (staleDone[c.id]) return;
      var st = getState().c && getState().c[c.id];
      if (!st || !st.recSnap || typeof st.recSnap.s !== 'string') return;
      if (st.recSnap.s !== recScoreSig(c.id) || st.recSnap.d === recDataSig(c.id)) return;
      if (c.type === 'control') {
        addStale(c.id, c.id + ' 识别后修改了数据，控制项判定未更新',
          '识别填入后条文数据又被修改，但控制项判定和识别完成时一致；请回条文核对后重新确认达标/不达标。');
      } else {
        addStale(c.id, c.id + ' 识别后修改了数据，得分未更新',
          '识别填入后条文数据又被修改，但得分和识别完成时一致；请回条文核对，必要时重新计算或保存得分。');
      }
    });
    return {
      items: items,
      errors: items.filter(function (x) { return x.level === 'error'; }),
      warns: items.filter(function (x) { return x.level === 'warn'; })
    };
  }

  function precheckHTML(chk, isCheck) {
    var order = ['基本信息', '申报星级', '数据一致性', '控制项', '得分一致性', '要点与材料', '识别数据与得分'];
    var by = {};
    chk.items.forEach(function (it) { (by[it.cat] = by[it.cat] || []).push(it); });
    var h = '';
    order.forEach(function (cat) {
      var arr = by[cat];
      if (!arr || !arr.length) return;
      h += '<div class="pre-grp"><div class="pre-cat">' + esc(cat) + ' <span>' + arr.length + '</span></div>';
      arr.forEach(function (it) {
        var clickable = !!(it.id || it.focus);
        var mainTag = clickable ? 'button' : 'div';
        var mainAttr = ' class="pre-main"' + (clickable ? ' type="button" data-pre-focus="' + esc(it.focus) +
          '"' + (it.id ? ' data-pre-id="' + esc(it.id) + '"' : '') +
          (it.anchor ? ' data-pre-anchor="' + esc(it.anchor) + '"' : '') : '');
        h += '<div class="pre-item ' + it.level + '">' +
          '<' + mainTag + mainAttr + '><div class="pre-item-t"><span class="pre-lv ' +
          (it.level === 'error' ? 'err' : 'warn') + '">' + (it.level === 'error' ? (isCheck ? '需处理' : '阻断') : '提醒') +
          '</span><span>' + esc(it.title) + '</span>' +
          (clickable ? '<span class="pre-arrow">›</span>' : '') + '</div>' +
          '<div class="pre-detail">' + esc(it.detail) + '</div></' + mainTag + '>' +
          (it.action ? '<button type="button" class="btn sm accent pre-act" data-pre-action="' + esc(it.action) +
            '">' + esc(it.actionLabel || '处理') + '</button>' : '') +
          '</div>';
      });
      h += '</div>';
    });
    return h;
  }

  function showPrecheck(chk, mode) {
    state.chk = chk || { items: [], errors: [], warns: [] };
    if (mode) state.mode = mode === 'check' ? 'check' : 'export';
    chk = state.chk;
    var isCheck = state.mode === 'check';
    var root = document.getElementById('pre');
    if (!root) return;
    var nE = chk.errors.length, nW = chk.warns.length;
    if (isCheck) {
      document.getElementById('preTitle').textContent = nE
        ? '全报告体检：发现 ' + nE + ' 项需要处理'
        : (nW ? '全报告体检：发现 ' + nW + ' 项提醒' : '全报告体检：未发现问题');
      document.getElementById('preSum').textContent = '需处理 ' + nE + ' · 提醒 ' + nW;
      document.getElementById('preBody').innerHTML = chk.items.length
        ? precheckHTML(chk, true)
        : '<div class="pre-ok">没有发现漏填、控制项待确认、得分冲突或识别后未更新等问题。<br>体检只读取当前数据，不会修改报告。</div>';
    } else {
      document.getElementById('preTitle').textContent = nE
        ? '导出前检查：有 ' + nE + ' 项需要先处理'
        : '导出前检查：有 ' + nW + ' 项提醒';
      document.getElementById('preSum').textContent = '阻断 ' + nE + ' · 提醒 ' + nW;
      document.getElementById('preBody').innerHTML = precheckHTML(chk, false);
    }
    var goBtn = document.getElementById('preGo');
    goBtn.hidden = isCheck || nE > 0;
    goBtn.textContent = '忽略提醒，仍然导出';
    var backBtn = document.getElementById('preBack');
    if (backBtn) backBtn.textContent = isCheck ? '关闭' : '返回修改';
    document.getElementById('preTip').textContent = isCheck
      ? (chk.items.length ? '点击条目可跳转到对应位置查看。体检不会修改报告。' : '点击关闭返回编辑。')
      : (nE
        ? '阻断问题处理完之前不能导出；点击条目可跳转到对应位置。'
        : '提醒项不影响导出；点击条目可跳转查看，确认后可继续导出。');
    root.hidden = false;
    setTimeout(function () {
      var first = root.querySelector('.pre-item');
      if (first) { try { first.focus(); } catch (e) { } }
    }, 30);
  }
  function closePrecheck() {
    var root = document.getElementById('pre');
    if (root) root.hidden = true;
    state.target = 'self';
    state.chk = null;
  }
  function precheckStamp() {
    var d = new Date();
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function precheckModeText() { return state.mode === 'check' ? '全报告体检' : '导出前检查'; }
  function precheckLevelText(it) {
    if (!it || it.level !== 'error') return '提醒';
    return state.mode === 'check' ? '需处理' : '阻断';
  }
  function precheckReportText(chk) {
    chk = chk || { items: [], errors: [], warns: [] };
    var items = chk.items || [];
    var nE = (chk.errors || []).length, nW = (chk.warns || []).length;
    var projectName = String((getState().project && getState().project.name) || '').trim() || '未命名项目';
    var errLabel = state.mode === 'check' ? '需处理' : '阻断';
    var lines = [];
    lines.push('绿色建筑自评估报告 · ' + precheckModeText() + '清单');
    lines.push('项目名称：' + projectName);
    lines.push('检查时间：' + precheckStamp());
    lines.push(items.length
      ? ('检查结果：共 ' + items.length + ' 项（' + errLabel + ' ' + nE + ' 项，提醒 ' + nW + ' 项）')
      : '检查结果：未发现问题');
    if (items.length) {
      lines.push('');
      items.forEach(function (it, i) {
        lines.push((i + 1) + '. [' + precheckLevelText(it) + '] ' +
          (it.cat || '') + (it.id ? ' ' + it.id : '') + ' ' + (it.title || ''));
        if (it.detail) lines.push('   说明：' + it.detail);
      });
    } else {
      lines.push('当前项目数据未发现漏填、控制项待确认、得分冲突或识别后未更新等问题。');
    }
    lines.push('');
    lines.push('说明：本清单由绿色建筑自评估报告软件根据当前项目数据生成，仅用于核对与分工修改，不替代正式审查。');
    return lines.join('\n');
  }
  function copyPrecheckList(chk) {
    var text = precheckReportText(chk);
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { }
      document.body.removeChild(ta);
      toast(ok ? '已复制体检清单' : '复制失败，请检查剪贴板权限');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制体检清单'); }, fallback);
    } else fallback();
  }
  function exportPrecheckDocx(chk) {
    if (!chk) return;
    if (!(window.GBApi && window.GBApi.exportChecklist)) {
      toast('导出体检清单需在桌面版中使用');
      return;
    }
    var projectName = String((getState().project && getState().project.name) || '').trim() || '未命名项目';
    var base = projectName.replace(/[\\/:*?"<>|]/g, '').trim() || '未命名项目';
    var data = {
      projectName: projectName,
      generatedAt: precheckStamp(),
      mode: state.mode === 'check' ? 'check' : 'export',
      items: (chk.items || []).map(function (it) {
        return { level: it.level, cat: it.cat || '', id: it.id || '', title: it.title || '', detail: it.detail || '' };
      })
    };
    var fileName = base + '-' + (state.mode === 'check' ? '体检清单' : '导出前检查清单') + '.docx';
    window.GBApi.exportChecklist({ fileName: fileName, data: data }).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { toast('导出体检清单失败：' + ((r && r.error) || '未知错误')); return; }
      showExportDone([{ path: r.path }], r.dir || '', { note: '体检清单已生成。' });
    }).catch(function (e) {
      toast('导出体检清单失败：' + ((e && e.message) || e));
    });
  }
  /* 证明材料汇总：按条文号汇总 st.mt 已勾选的材料（模板同一材料跨行时合并成一条，
     只列已勾选行的技术要求）与 st.att 非空附件行 */
  function collectMaterialsSummary() {
    var rows = [], matCount = 0, attCount = 0;
    (ORDER || []).forEach(function (id) {
      var c = BY[id], st = getState() && getState().c && getState().c[id];
      if (!c || !st) return;
      var mats = [];
      var mt = c.mt || [];
      var mtSel = st.mt || {};
      var i = 0;
      while (i < mt.length) {
        var nm0 = String(mt[i] && mt[i].n || '').trim();
        var k = i + 1;
        if (nm0) {
          while (k < mt.length) {
            var nm1 = String(mt[k] && mt[k].n || '').trim();
            if (nm1 && (nm1 === nm0 || nm0.indexOf(nm1) === 0)) k++; else break;
          }
        }
        var hasTxt = false;
        for (var q = i; q < k; q++) if (String(mt[q] && mt[q].r || '').trim()) { hasTxt = true; break; }
        var span = (k - i > 1 && hasTxt) ? (k - i) : 1;
        var checked = false, reqs = [];
        for (var q2 = i; q2 < i + span; q2++) {
          if (!mtSel[q2]) continue;
          checked = true;
          String(mt[q2] && mt[q2].r || '').split('\n').forEach(function (seg) {
            seg = String(seg || '').trim(); if (seg) reqs.push(seg);
          });
        }
        if (checked) {
          var line = '• ' + (nm0 || '未命名材料');
          if (reqs.length) line += '\n技术要求：' + reqs.join('\n');
          mats.push(line);
          matCount++;
        }
        i += span;
      }
      var atts = [];
      if (Array.isArray(st.att)) {
        st.att.forEach(function (row) {
          if (!Array.isArray(row)) return;
          var vals = row.map(function (v) { return String(v == null ? '' : v).trim(); });
          if (!vals.some(function (v) { return v !== ''; })) return;
          var segs = [];
          if (vals[0]) segs.push('路径：' + vals[0]);
          if (vals[1]) segs.push('文件名：' + vals[1]);
          if (vals[2]) segs.push('图号：' + vals[2]);
          atts.push('• ' + segs.join('；'));
          attCount++;
        });
      }
      if (mats.length || atts.length) {
        rows.push({ id: id, title: String(c.title || ''), materials: mats.join('\n'), attachments: atts.join('\n') });
      }
    });
    return { rows: rows, matCount: matCount, attCount: attCount };
  }
  function exportMaterialsSummary() {
    if (!(window.GBApi && window.GBApi.exportMaterials)) {
      toast('导出证明材料汇总表需在桌面版中使用');
      return;
    }
    var built = safeExportBuild('证明材料汇总表', collectMaterialsSummary);
    if (!built.ok) return;
    var sum = built.value || { rows: [], matCount: 0, attCount: 0 };
    if (!sum.rows.length) {
      toast('当前项目没有已勾选的证明材料或附件记录');
      return;
    }
    var projectName = String((getState().project && getState().project.name) || '').trim() || '未命名项目';
    var base = projectName.replace(/[\\/:*?"<>|]/g, '').trim() || '未命名项目';
    var data = {
      projectName: projectName,
      generatedAt: precheckStamp(),
      matCount: sum.matCount,
      attCount: sum.attCount,
      rows: sum.rows
    };
    var fileName = base + '-证明材料汇总表.docx';
    window.GBApi.exportMaterials({ fileName: fileName, data: data }).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { toast('导出证明材料汇总表失败：' + ((r && r.error) || '未知错误')); return; }
      showExportDone([{ path: r.path }], r.dir || '', { note: '证明材料汇总表已生成。' });
    }).catch(function (e) {
      toast('导出证明材料汇总表失败：' + ((e && e.message) || e));
    });
  }
    return { exportPrecheck: exportPrecheck, precheckHTML: precheckHTML, showPrecheck: showPrecheck, closePrecheck: closePrecheck, syncSzBasicFromAuto: syncSzBasicFromAuto, precheckStamp: precheckStamp, precheckModeText: precheckModeText, precheckLevelText: precheckLevelText, precheckReportText: precheckReportText, copyPrecheckList: copyPrecheckList, exportPrecheckDocx: exportPrecheckDocx, collectMaterialsSummary: collectMaterialsSummary, exportMaterialsSummary: exportMaterialsSummary };
  };
})(typeof window !== 'undefined' ? window : globalThis);
