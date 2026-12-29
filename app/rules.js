/* 绿色建筑自评估报告生成系统 · 本地识别规则模块
   从 app.js 拆出的离线文档解析与条文识别/落位规则。
   依赖的界面/状态能力由 app.js 在加载时通过 window.GBRules(env) 注入。 */
window.GBRules = function (env) {
  'use strict';
  env = env || {};
  var BY = env.BY || {};
  var toast = env.toast || function () { };
  var save = env.save || function () { };
  var cs = env.cs || function () { return {}; };
  var tbSeq = env.tbSeq || function () { return []; };
  var addTbRow = env.addTbRow || function () { return ""; };
  var btWant = env.btWant || function () { return ""; };
  var clauseAuto = env.clauseAuto || function () { return ""; };
  var clauseCap = env.clauseCap || function () { return 0; };
  var renderClause = env.renderClause || function () { };
  var renderClauseIfCurrent = env.renderClauseIfCurrent || function () { };
  var renderTopMid = env.renderTopMid || function () { };
  var refreshTopNav = env.refreshTopNav || function () { };
  var t728ScoreFromRate = env.t728ScoreFromRate || function () { return 0; };
  var aiPct = env.aiPct || function (p) { return p; };
  var LUX_FIX = env.LUX_FIX || [];

  /* 字段级来源证据：key 对应字段 key，info 可带 s(来源类型)/q(原文短句)/by(计算依据)/dep(依赖字段)。
     没有识别上下文时 env.recEvi 会忽略，因此人工修改触发的重算不会误写识别来源。 */
  function recEvi(key, info, cid) {
    try { if (env.recEvi && key != null) env.recEvi(String(key), info || {}, cid); } catch (e) { }
  }
  function recEviAll(set, info) {
    Object.keys(set || {}).forEach(function (k) { recEvi(k, info); });
  }

  function normDocText(t) {
    var x = String(t || '')
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[％﹪]/g, '%')
      .replace(/\r/g, '')
      /* Word 表格抽出来是「房间名\n\t数值\n\t数值…」：把换行+制表符并回同一行，
         否则表格每一格都单独成行，识别不到整行数据 */
      .replace(/\n\t+/g, '\t');
    /* 只合并同一行内的中文间空格，绝不能吃掉换行（否则会把行粘连、破坏分段） */
    for (var i = 0; i < 5; i++) x = x.replace(/([\u4e00-\u9fa5])[ \t\u00a0\u3000]+(?=[\u4e00-\u9fa5])/g, '$1');
    return x;
  }
  function docLines(t) {
    return t.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function pctCands(line) {
    var out = [], re = /(\d+(?:\.\d+)?)\s*%/g, m;
    while ((m = re.exec(line))) {
      var b = m.index > 0 ? line.charAt(m.index - 1) : '';
      var a = line.charAt(re.lastIndex);
      out.push({ v: parseFloat(m[1]), range: /[~～\-—至到]/.test(b) || /[~～\-—至到]/.test(a) });
    }
    return out;
  }
  function pickPct(line, avoid) {
    var c = pctCands(line);
    if (!c.length) return null;
    if (avoid && avoid.length) {
      var keep = c.filter(function (x) { return avoid.indexOf(x.v) < 0; });
      if (!keep.length) return null;
      c = keep;          /* 优先取不是"档位要求值"的数字 */
    }
    var single = c.filter(function (x) { return !x.range; });
    return (single.length ? single : c)[0].v;
  }

  /* 已配置识别规则的条文（逐步扩展） */
  var IMP_RULES = { '5.2.10': 1, '5.2.11': 1, '5.2.6': 1, '6.1.2': 1, '6.1.3': 1, '6.1.4': 1, '6.2.1': 1, '6.2.3': 1, '6.2.4': 1, '7.2.4': 1, '7.2.6': 1, '7.2.8': 1, '7.2.10': 1, '7.1.1': 1, '7.1.2': 1, '7.1.6': 1, '5.1.1': 1, '5.2.1': 1, '5.1.4': 1, '5.2.7': 1, '5.1.5': 1, '7.2.7': 1, '5.1.6': 1, '5.1.7': 1, '5.2.8': 1, '5.2.9': 1, '8.2.2': 1, '8.1.4': 1, '8.2.5': 1, '9.2.1': 1 };
  /* 识别按钮和「清空表格」按钮共用这一张表：以后新增识别条文只登记这里，
     清空按钮会自动跟着出现，不用再逐个补条件。 */
  function impClearIs(id) { return !!IMP_RULES[id]; }
  /* 有多列（类型Ⅰ/Ⅱ/Ⅲ）落位的条文；其余条文按"合并填入"处理 */
  var IMP_COL = { '7.2.4': 1 };

  /* 判定这份文件讲的是住宅还是公共建筑（本地统计，不联网） */
  function detectSide5210(txt) {
    var flat = txt.replace(/\s+/g, '');              /* PDF 换行会把词拆开，先去空白 */
    var head = flat.slice(0, 400);
    var cnt = function (s, re) { var m = s.match(re); return m ? m.length : 0; };
    var R_T = /住宅|居住建筑|安置房|公寓|宿舍|住房|住区|住宅小区/g;
    var P_T = /公共建筑|公建|办公|商业|商场|购物中心|酒店|宾馆|旅馆|学校|教学楼|幼儿园|医院|门诊|住院|图书馆|博物馆|体育馆|厂房|车站|航站楼|综合体/g;
    var r = 0, p = 0, why = [];
    r += 8 * Math.min(cnt(head, R_T), 2);             /* 封面/标题里的项目类型权重最高 */
    p += 8 * Math.min(cnt(head, P_T), 2);
    r += Math.min(cnt(flat, /住宅|安置房/g), 4);
    p += Math.min(cnt(flat, /公共建筑|公建/g), 4);
    if (/通风开口面积[^。]{0,15}地板面积/.test(flat)) { r += 6; why.push('出现"通风开口面积与地板面积比"'); }
    if (/换气次数[^。]{0,24}(面积比例|达标面积|不小于2次)/.test(flat)) { p += 4; why.push('出现"换气次数达标面积比例"'); }
    var side = '';
    if (r >= 6 && r - p > 2) side = 'r';
    else if (p >= 6 && p - r > 2) side = 'p';
    return { r: r, p: p, side: side, why: why };
  }

  /* 住宅「开地比 / 窗地比」表：逐行解析，房间类型=户型+房间，只取前几个 */
  function rooms5210(txt, lines) {
    var ROOM = '(客厅|餐厅|起居室|主卧|次卧|卧室|老人房|儿童房\\s*\\d?|书房|厨房|卫生间|阳台)';
    var TYPE = '(推拉门|拉窗|凸窗|平开窗|上悬窗|下悬窗|门联窗|固定窗|幕墙|百叶|飘窗)';
    var re = new RegExp('^(.*?)' + ROOM + '\\s*([A-Za-z0-9]{2,12})\\s*' + TYPE +
      '\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s*%');
    var URE = /^\d{2,3}[A-Z]?(-[A-Za-z0-9]{1,2})?$/;
    var rows = [], labels = [];
    lines.forEach(function (l, i) {
      var t = l.replace(/[ \u3000]+/g, ' ').trim();
      var m = t.match(re);
      if (m) {
        rows.push({
          at: i, pre: (m[1] || '').trim(), room: m[2].replace(/\s+/g, ''),
          win: parseFloat(m[5]), open: parseFloat(m[6]), area: parseFloat(m[7]), ratio: parseFloat(m[8]),
          raw: t
        });
        return;
      }
      if (URE.test(t)) labels.push({ at: i, name: t });
    });
    rows.forEach(function (r) { if (URE.test(r.pre)) r.unit = r.pre; });
    rows.forEach(function (r) {
      if (r.unit) return;
      var best = null, bd = 1e9;
      labels.forEach(function (lb) {
        var d = Math.abs(lb.at - r.at);
        if (d < bd) { bd = d; best = lb; }
      });
      r.unit = best ? best.name : '';
    });
    var out = [], seen = {};
    rows.forEach(function (r) {
      if (!r.area || !r.ratio) return;
      var rk = (r.unit || '') + '|' + r.room.replace(/\d+$/, '');
      if (seen[rk]) return;
      seen[rk] = 1;
      out.push({ type: (r.unit ? r.unit + ' ' : '') + r.room, area: r.area, open: r.open, ratio: r.ratio, raw: r.raw || '' });
    });
    return out.slice(0, 5);
  }

  /* 5.2.10：先判住宅/公建，再只填对应一侧；气候分区两侧共用 */
  /* OCR 把表格每列拆成独立行时的兜底。版式：
     分析区域主要功能空间面积 (m2) 达标面积 (m2)
     幼儿园
     994.35
     994.35
     通风达标比例 （%）
     100.00
   只认「表头 + 一行区名 + 两个面积 + 比例」这一种，读不到就返回 null 走原逻辑 */
  function pubOcrBlock(lines) {
    var i0 = -1;
    for (var i = 0; i < lines.length; i++) {
      var f = String(lines[i]).replace(/\s+/g, '');
      if (f.indexOf('主要功能空间面积') >= 0 && f.indexOf('达标面积') >= 0) { i0 = i; break; }
    }
    if (i0 < 0) return null;
    var name = '', nums = [], ratioHdr = false, ratio = null;
    for (var j = i0 + 1; j < lines.length && j <= i0 + 10; j++) {
      var l = String(lines[j]).trim();
      if (!l) { if (nums.length || name) break; else continue; }
      if (l.length > 40) break;                        /* 到正文段落就停 */
      if (/通风达标比例|达标比例/.test(l)) { ratioHdr = true; continue; }
      var mn = l.match(/^(\d+(?:\.\d+)?)\s*%?$/);
      if (mn) {
        var v = parseFloat(mn[1]);
        if (ratioHdr && ratio == null) { ratio = v; ratioHdr = false; }
        else nums.push(v);
        continue;
      }
      if (!name && !/\d/.test(l)) { name = l.replace(/\s+/g, ''); continue; }
      break;
    }
    if (nums.length < 2) return null;
    var all = nums[0], ok = nums[1];
    if (!(all > 0) || ok < 0 || ok > all + 0.01) return null;
    if (ratio == null && nums.length >= 3) ratio = nums[2];
    return { name: name, all: all, ok: ok, ratio: ratio, quote: lines.slice(i0, i + 1).join(' ') };
  }

  /* 识别规则子模块（app/rules/*.js）通过统一 scope 共享 env 与基础解析函数，按依赖顺序安装。 */
  var __rulesScope = {
    env: env,
    BY: BY, toast: toast, save: save, cs: cs, tbSeq: tbSeq, addTbRow: addTbRow, btWant: btWant,
    clauseAuto: clauseAuto, clauseCap: clauseCap, renderClause: renderClause, renderClauseIfCurrent: renderClauseIfCurrent,
    renderTopMid: renderTopMid, refreshTopNav: refreshTopNav, t728ScoreFromRate: t728ScoreFromRate, aiPct: aiPct, LUX_FIX: LUX_FIX,
    recEvi: recEvi, recEviAll: recEviAll, normDocText: normDocText, docLines: docLines, pctCands: pctCands, pickPct: pickPct,
    IMP_RULES: IMP_RULES, impClearIs: impClearIs, IMP_COL: IMP_COL, detectSide5210: detectSide5210, rooms5210: rooms5210,
    pubOcrBlock: pubOcrBlock
  };
  var __ruleMods = window.GBRulesModules || {};
  var __ruleOrder = ['05-acoustics', '05-lighting', '05-hvac-thermal', '05-thermal-daylight', '05-indoor-air', '05-envelope-window', '06-community-services', '08-site-822', '07-envelope-energy', '07-hvac-system', '07-import-state', '07-equipment-726', '08-water-sponge', '07-water-7210', '07-728', '09-renewable', 'apply-import'];
  for (var __ri = 0; __ri < __ruleOrder.length; __ri++) {
    var __rm = __ruleMods[__ruleOrder[__ri]];
    if (typeof __rm !== 'function') throw new Error('缺少识别规则模块：' + __ruleOrder[__ri] + '（检查 manifest.ruleParts 加载顺序）');
    __rm(__rulesScope);
  }

  var rules5210 = __rulesScope.rules5210, rules5211 = __rulesScope.rules5211, rules613 = __rulesScope.rules613, rules614 = __rulesScope.rules614, PB_RE_ROUTE = __rulesScope.PB_RE_ROUTE, PB_RE_ROUTE_G = __rulesScope.PB_RE_ROUTE_G;
  var PB_HEAD = __rulesScope.PB_HEAD, pbRoutes = __rulesScope.pbRoutes, pbStatus = __rulesScope.pbStatus, pbNameOK = __rulesScope.pbNameOK, pbRow = __rulesScope.pbRow, pbParse = __rulesScope.pbParse;
  var pbNearest = __rulesScope.pbNearest, pbUnion = __rulesScope.pbUnion, pbFill612 = __rulesScope.pbFill612, fillKeepRadioBlocked = __rulesScope.fillKeepRadioBlocked, pbFill621 = __rulesScope.pbFill621, pbApply = __rulesScope.pbApply;
  var P623_R = __rulesScope.P623_R, rules623 = __rulesScope.rules623, rules624 = __rulesScope.rules624, rules822 = __rulesScope.rules822, IA_LIM = __rulesScope.IA_LIM, IA_NAME = __rulesScope.IA_NAME;
  var IA_MISS_FILL = __rulesScope.IA_MISS_FILL, IA_ROOM = __rulesScope.IA_ROOM, iaStrip = __rulesScope.iaStrip, iaNums = __rulesScope.iaNums, iaHeadCols = __rulesScope.iaHeadCols, iaLimToP = __rulesScope.iaLimToP;
  var iaPairs = __rulesScope.iaPairs, iaDocSlots = __rulesScope.iaDocSlots, iaCover = __rulesScope.iaCover, iaOver = __rulesScope.iaOver, iaTier = __rulesScope.iaTier, iaCheck521Row = __rulesScope.iaCheck521Row;
  var iaPkpm = __rulesScope.iaPkpm, iaPkpmPM = __rulesScope.iaPkpmPM, iaParse = __rulesScope.iaParse, iaPmPairs = __rulesScope.iaPmPairs, iaParsePM = __rulesScope.iaParsePM, iaFmt = __rulesScope.iaFmt;
  var IA_TABLE = __rulesScope.IA_TABLE, iaRowSig = __rulesScope.iaRowSig, iaRecSig = __rulesScope.iaRecSig, iaAppendRows = __rulesScope.iaAppendRows, iaFillBoth = __rulesScope.iaFillBoth, clearIATable = __rulesScope.clearIATable;
  var rules511 = __rulesScope.rules511, rules521 = __rulesScope.rules521, SND_UP = __rulesScope.SND_UP, sndIs = __rulesScope.sndIs, SND_CAT = __rulesScope.SND_CAT, sndCatOf = __rulesScope.sndCatOf;
  var sndComps = __rulesScope.sndComps, sndNoise = __rulesScope.sndNoise, sndStripParen = __rulesScope.sndStripParen, sndPut = __rulesScope.sndPut, sndFill514 = __rulesScope.sndFill514, sndFill527 = __rulesScope.sndFill527;
  var sndFill526 = __rulesScope.sndFill526, sndSideOf = __rulesScope.sndSideOf, rulesSnd = __rulesScope.rulesSnd, LUX_UP = __rulesScope.LUX_UP, luxIs = __rulesScope.luxIs, luxTableRooms = __rulesScope.luxTableRooms;
  var luxRooms = __rulesScope.luxRooms, luxRows = __rulesScope.luxRows, luxGroups = __rulesScope.luxGroups, luxEnsure = __rulesScope.luxEnsure, LUX_TARGET = __rulesScope.LUX_TARGET, luxTarget = __rulesScope.luxTarget;
  var LUX_STD = __rulesScope.LUX_STD, luxStd = __rulesScope.luxStd, luxUse = __rulesScope.luxUse, luxMainRoom = __rulesScope.luxMainRoom, luxPutRoom = __rulesScope.luxPutRoom, luxFill515 = __rulesScope.luxFill515;
  var luxFill727 = __rulesScope.luxFill727, rulesLux = __rulesScope.rulesLux, hvIs = __rulesScope.hvIs, hvCell = __rulesScope.hvCell, hvMap = __rulesScope.hvMap, hvStructMap = __rulesScope.hvStructMap;
  var hvRooms = __rulesScope.hvRooms, hvRows = __rulesScope.hvRows, hvStd = __rulesScope.hvStd, hvFill = __rulesScope.hvFill, rules516 = __rulesScope.rules516, thermIs = __rulesScope.thermIs;
  var thermPos = __rulesScope.thermPos, thermCond = __rulesScope.thermCond, thermRowList = __rulesScope.thermRowList, thermFill = __rulesScope.thermFill, thermConclusionParse = __rulesScope.thermConclusionParse, thermPadSlash = __rulesScope.thermPadSlash;
  var dayIs = __rulesScope.dayIs, dayKind = __rulesScope.dayKind, dayParse = __rulesScope.dayParse, dayR = __rulesScope.dayR, dayTotal = __rulesScope.dayTotal, dayFillBlocks = __rulesScope.dayFillBlocks;
  var rules528 = __rulesScope.rules528, therm529Is = __rulesScope.therm529Is, therm529NatScore = __rulesScope.therm529NatScore, therm529ArtScore = __rulesScope.therm529ArtScore, therm529Parse = __rulesScope.therm529Parse, therm529Fill = __rulesScope.therm529Fill;
  var rules529 = __rulesScope.rules529, thermParse = __rulesScope.thermParse, rules517 = __rulesScope.rules517, T724 = __rulesScope.T724, T724_RATE_SKIP = __rulesScope.T724_RATE_SKIP, t724RatePct = __rulesScope.t724RatePct;
  var numAfter = __rulesScope.numAfter, slashFill = __rulesScope.slashFill, becsParse = __rulesScope.becsParse, besiParse = __rulesScope.besiParse, T724_SHGC_ROWS = __rulesScope.T724_SHGC_ROWS, T724_K_ROWS = __rulesScope.T724_K_ROWS;
  var t724Climate = __rulesScope.t724Climate, t724Val = __rulesScope.t724Val, t724HotApply = __rulesScope.t724HotApply, rules724 = __rulesScope.rules724, rules711 = __rulesScope.rules711, t711RecomputeSat = __rulesScope.t711RecomputeSat;
  var t711ApplyControl = __rulesScope.t711ApplyControl, hv712Cell = __rulesScope.hv712Cell, hv712Equip = __rulesScope.hv712Equip, HV712NAME = __rulesScope.HV712NAME, HV712RE_Q = __rulesScope.HV712RE_Q, HV712RE_COOL = __rulesScope.HV712RE_COOL;
  var HV712RE_HEAT = __rulesScope.HV712RE_HEAT, HV712RE_RT = __rulesScope.HV712RE_RT, HV712RE_NO = __rulesScope.HV712RE_NO, HV712RE_QTY = __rulesScope.HV712RE_QTY, hv712Mach = __rulesScope.hv712Mach, HV712SCOP = __rulesScope.HV712SCOP;
  var hv712ChillerType = __rulesScope.hv712ChillerType, hv712ScopLimit = __rulesScope.hv712ScopLimit, hv712ScopPick = __rulesScope.hv712ScopPick, HV712_CLIM_DEF = __rulesScope.HV712_CLIM_DEF, hv712ClimIdx = __rulesScope.hv712ClimIdx, rules712 = __rulesScope.rules712;
  var e716Flags = __rulesScope.e716Flags, e716Split = __rulesScope.e716Split, e716CodeLabel = __rulesScope.e716CodeLabel, e716CleanType = __rulesScope.e716CleanType, rules716 = __rulesScope.rules716, t726Num = __rulesScope.t726Num;
  var t726Eff = __rulesScope.t726Eff, t726PairFromRows = __rulesScope.t726PairFromRows, t726RateFromPair = __rulesScope.t726RateFromPair, t726PureNum = __rulesScope.t726PureNum, t726Fmt = __rulesScope.t726Fmt, t726Cells = __rulesScope.t726Cells;
  var t726HeaderKind = __rulesScope.t726HeaderKind, t726FanLimit = __rulesScope.t726FanLimit, t726PumpBad = __rulesScope.t726PumpBad, t726PumpOk = __rulesScope.t726PumpOk, t726CleanPumpRows = __rulesScope.t726CleanPumpRows, t726FromCells = __rulesScope.t726FromCells;
  var t726FromFlat = __rulesScope.t726FromFlat, t726FanSegments = __rulesScope.t726FanSegments, t726FanExcluded = __rulesScope.t726FanExcluded, t726FanRank = __rulesScope.t726FanRank, t726FanFromDwg = __rulesScope.t726FanFromDwg, t726FanHasAir = __rulesScope.t726FanHasAir;
  var t726RowKeys = __rulesScope.t726RowKeys, t726RowFree = __rulesScope.t726RowFree, t726Put = __rulesScope.t726Put, rules727aux = __rulesScope.rules727aux, rules726 = __rulesScope.rules726, t726PumpSum = __rulesScope.t726PumpSum;
  var t726Recalc = __rulesScope.t726Recalc, t726SyncScoreUI = __rulesScope.t726SyncScoreUI, t726Pct = __rulesScope.t726Pct, t726Score = __rulesScope.t726Score, textHash = __rulesScope.textHash, colHasData = __rulesScope.colHasData;
  var dupCol = __rulesScope.dupCol, markImpCol = __rulesScope.markImpCol, nextImpCol = __rulesScope.nextImpCol, m7210Grade = __rulesScope.m7210Grade, m7210Num = __rulesScope.m7210Num, m7210Fmt = __rulesScope.m7210Fmt;
  var m7210Type = __rulesScope.m7210Type, m7210Score = __rulesScope.m7210Score, HM_FAC = __rulesScope.HM_FAC, HM_PAVE = __rulesScope.HM_PAVE, hmNum = __rulesScope.hmNum, hmRound = __rulesScope.hmRound;
  var hmFmt = __rulesScope.hmFmt, hmNormArea = __rulesScope.hmNormArea, hmTargetCtx = __rulesScope.hmTargetCtx, hmScanOne = __rulesScope.hmScanOne, hmMapFacName = __rulesScope.hmMapFacName, hmMapPaveName = __rulesScope.hmMapPaveName;
  var hmCellNum = __rulesScope.hmCellNum, hmCellNameNum = __rulesScope.hmCellNameNum, hmParseSponge = __rulesScope.hmParseSponge, hmScore825 = __rulesScope.hmScore825, hmWriteTable = __rulesScope.hmWriteTable, rules814 = __rulesScope.rules814;
  var rules825 = __rulesScope.rules825, rules7210 = __rulesScope.rules7210, hv728ZoneOf = __rulesScope.hv728ZoneOf, rules728 = __rulesScope.rules728, score921 = __rulesScope.score921, city921Of = __rulesScope.city921Of;
  var area921 = __rulesScope.area921, parse921 = __rulesScope.parse921, rules921 = __rulesScope.rules921, applyClauseImport = __rulesScope.applyClauseImport;
  return {
    IA_MISS_FILL: IA_MISS_FILL,
    IA_NAME: IA_NAME,
    IA_TABLE: IA_TABLE,
    IMP_COL: IMP_COL,
    IMP_RULES: IMP_RULES,
    P623_R: P623_R,
    T724: T724,
    T724_K_ROWS: T724_K_ROWS,
    T724_RATE_SKIP: T724_RATE_SKIP,
    T724_SHGC_ROWS: T724_SHGC_ROWS,
    fillKeepRadioBlocked: fillKeepRadioBlocked,
    applyClauseImport: applyClauseImport,
    becsParse: becsParse,
    besiParse: besiParse,
    clearIATable: clearIATable,
    dayFillBlocks: dayFillBlocks,
    dayIs: dayIs,
    dayKind: dayKind,
    dayParse: dayParse,
    dupCol: dupCol,
    hv712ClimIdx: hv712ClimIdx,
    hv712ScopLimit: hv712ScopLimit,
    hv712ScopPick: hv712ScopPick,
    hvFill: hvFill,
    hvIs: hvIs,
    iaAppendRows: iaAppendRows,
    iaCheck521Row: iaCheck521Row,
    iaCover: iaCover,
    iaFillBoth: iaFillBoth,
    iaFmt: iaFmt,
    iaOver: iaOver,
    iaTier: iaTier,
    impClearIs: impClearIs,
    luxFill515: luxFill515,
    luxFill727: luxFill727,
    luxIs: luxIs,
    luxTarget: luxTarget,
    markImpCol: markImpCol,
    nextImpCol: nextImpCol,
    normDocText: normDocText,
    pbApply: pbApply,
    rules516: rules516,
    rules517: rules517,
    rules5210: rules5210,
    rules5211: rules5211,
    rules528: rules528,
    rules529: rules529,
    rules613: rules613,
    rules614: rules614,
    rules623: rules623,
    rules624: rules624,
    rules711: rules711,
    rules712: rules712,
    rules716: rules716,
    rules724: rules724,
    rules726: rules726,
    rules7210: rules7210,
    m7210Score: m7210Score,
    m7210Grade: m7210Grade,
    m7210Type: m7210Type,
    rules727aux: rules727aux,
    rules728: rules728,
    rules921: rules921,
    parse921: parse921,
    score921: score921,
    rules822: rules822,
    rules814: rules814,
    rules825: rules825,
    hmParseSponge: hmParseSponge,
    hmScore825: hmScore825,
    rulesLux: rulesLux,
    rulesSnd: rulesSnd,
    sndCatOf: sndCatOf,
    sndFill514: sndFill514,
    sndFill526: sndFill526,
    sndFill527: sndFill527,
    sndIs: sndIs,
    t711RecomputeSat: t711RecomputeSat,
    t711ApplyControl: t711ApplyControl,
    t724Climate: t724Climate,
    t724RatePct: t724RatePct,
    t726FanLimit: t726FanLimit,
    t726Fmt: t726Fmt,
    t726Num: t726Num,
    t726RateFromPair: t726RateFromPair,
    t726Recalc: t726Recalc,
    t726Score: t726Score,
    t726SyncScoreUI: t726SyncScoreUI,
    textHash: textHash,
    therm529ArtScore: therm529ArtScore,
    therm529Fill: therm529Fill,
    therm529Is: therm529Is,
    therm529NatScore: therm529NatScore,
    thermCond: thermCond,
    thermFill: thermFill,
    thermIs: thermIs,
    thermPadSlash: thermPadSlash,
    thermPos: thermPos
  };
};

