/* GB/T 50378 本地识别规则模块：5.1.4 / 5.2.6 / 5.2.7 建筑声环境。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["05-acoustics"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var btWant = scope.btWant;
    var renderTopMid = scope.renderTopMid;
    var normDocText = scope.normDocText;
    var docLines = scope.docLines;
  var SND_UP = { '5.1.4': [2], '5.2.6': [], '5.2.7': [3] };
  function sndIs(id) { return SND_UP[id] !== undefined; }

  var SND_CAT = ['外墙', '隔墙', '窗', '门', '楼板'];
  function sndCatOf(name) {
    if (/内墙|隔墙|分户墙/.test(name)) return '隔墙';
    if (/外墙|剪力墙|填充墙/.test(name)) return '外墙';
    if (/窗/.test(name)) return '窗';
    if (/门/.test(name)) return '门';
    if (/楼板/.test(name)) return '楼板';
    return '';
  }

  /* 隔声报告：一行形如「默认填充墙 46.40 ≥45 达标」，取「构件 + 隔声量 + 比较符 + 限值」。
     同类构件只认第一次出现：各章节小结表数值一致，后面的「得分项」表限值是得分门槛，不是控制项限值。 */
  function sndComps(txt) {
    var res = { air: {}, imp: null }, lines = docLines(normDocText(txt));
    var re = /([\u4e00-\u9fa5A-Za-z0-9]{2,20})\s*(\d{2,3}(?:\.\d{1,2})?)\s*(≥|＞|>|≤|＜|<)\s*(\d{1,3})/;
    lines.forEach(function (l) {
      var m = l.match(re);
      if (!m) return;
      var cat = sndCatOf(m[1]), v = parseFloat(m[2]), lim = parseFloat(m[4]);
      if (!cat || !isFinite(v) || !isFinite(lim)) return;
      if (v < 10 || v > 90 || lim < 5 || lim > 90) return;
      var low = /^(≤|＜|<)$/.test(m[3]);
      if (cat === '楼板' && low) {
        if (!res.imp) res.imp = { n: m[1], v: v, lim: lim };
        return;
      }
      if (low) return;
      if (!res.air[cat]) res.air[cat] = { n: m[1], v: v, lim: lim };
    });
    /* SEDU 报告常写「本工程未涉及……隔墙……无需进行评价」：隔墙不作为缺项 */
    var flat = normDocText(txt);
    if (/隔墙[\s\S]{0,200}?(?:未涉及标准规定需进行评价|无需进行评价)/.test(flat) ||
      /(?:未涉及标准规定需进行评价|无需进行评价)[\s\S]{0,200}?隔墙/.test(flat)) res.noGw = true;
    return res;
  }

  /* 噪声报告：5.2.6 两款各得几分（外部噪声低 3dB→4 分，设备噪声低 3dB→4 分） */
  function sndNoise(txt) {
    var s = normDocText(txt).replace(/\s+/g, ' '), out = { s1: null, s2: null };
    /* PKPM 写「第 1 款……得 4 分」；SEDU 写「1 建筑物外部噪声源……得 4 分」，两种都认 */
    var m1 = s.match(/(?:第\s*1\s*款|1\s*建筑物外部噪声源)[\s\S]{0,800}?得\s*(\d)\s*分/);
    if (m1) out.s1 = +m1[1];
    var m2 = s.match(/(?:第\s*2\s*款|2\s*建筑物内部设备)[\s\S]{0,800}?得\s*([0-4])\s*分/);
    if (m2) out.s2 = +m2[1];
    if (out.s2 == null && /(?:第\s*2\s*款|2\s*建筑物内部设备)[\s\S]{0,500}?未达到/.test(s)) out.s2 = 0;
    return out;
  }

  /* 「外墙（默认填充墙）」这类旧写法：把括号（含报告里的做法名）去掉，只留构件名 */
  function sndStripParen(st, pre, rid, col, base, keep) {
    if (keep) return;                     /* 只填空格：不改已有标签文字 */
    var k = pre + rid + '_' + col + '_1', cur = st.ev[k];
    if (cur == null) return;
    var s = String(cur);
    if (!/（[^）]*）/.test(s)) return;
    if (s.indexOf(base) !== 0) return;
    st.ev[k] = s.replace(/（[^）]*）/g, '').trim();
  }

  /* 只填空格：已有内容不动（无论来自手填还是上一次识别），同值也不重复计数 */
  function sndPut(st, pre, rid, col, val, cnt) {
    if (val == null || val === '') return;
    var k = pre + rid + '_' + col + '_1', cur = st.ev[k];
    var cv2 = (cur == null) ? '' : String(cur).trim();
    if (cv2 === String(val)) return;
    if (cv2 !== '') return;
    st.ev[k] = String(val);
    cnt.n++;
  }

  function sndFill514(cp, keep) {
    var out = { n: 0, done: [], miss: [] }, c = BY['5.1.4'], st = cs('5.1.4');
    if (!c || !c.ev || !c.ev[2] || !st) { out.miss.push('5.1.4 的构件隔声表'); return out; }
    st.ev = st.ev || {};
    var seq = tbSeq(c.ev[2], 2, st, '5.1.4'), air = [], imp = [], titled = false;
    /* 按「楼板撞击声」这一分组标题行切两段：它在前面 = 空气声，后面 = 撞击声。
       这样用户手动「增加一行」多出来的空气声行也不会把撞击声值吃掉。 */
    function rowTxt(e) {
      return (e.cells || []).map(function (x) {
        if (!x) return '';
        if (x.v) return String(x.v);
        if (x.parts) return x.parts.map(function (p) { return String(p.v || ''); }).join('');
        return '';
      }).join(' ');
    }
    seq.forEach(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 5) return;
      if (/撞击声|楼板部位/.test(rowTxt(e))) { titled = true; return; }   /* 分组标题行 */
      if (titled) { imp.push(e); return; }
      if (e.cells.some(function (x) { return x && x.rs > 1; })) return;
      air.push(e);
    });
    if (!titled) {                                   /* 没找到分组标题行时退回按行号判断 */
      air = []; imp = [];
      seq.forEach(function (e) {
        if (e.key === 'H' || !e.cells || e.cells.length < 5) return;
        if (e.cells.some(function (x) { return x && x.rs > 1; })) return;
        if (e.base == null) { (air.length < 5 ? air : imp).push(e); return; }
        if (e.base <= 4) air.push(e); else imp.push(e);
      });
    }
    /* 之前误填进多出来的空气声行的撞击声值，先撤掉（只填空格模式不动已有行） */
    if (cp.imp && !keep) {
      var iv = cp.imp.v.toFixed(2);
      air.forEach(function (e, i) {
        if (i < 5) return;
        var rid0 = (e.base != null) ? e.base : e.key;
        var k2 = 't2_' + rid0 + '_2_1', k3 = 't2_' + rid0 + '_3_1';
        var nm = st.ev[k2], vl = st.ev[k3];
        if (vl == null || String(vl).trim() !== iv) return;
        if (nm && String(nm).indexOf('楼板') < 0) return;
        ['1', '2', '3', '4'].forEach(function (col) { delete st.ev['t2_' + rid0 + '_' + col + '_1']; });
      });
    }
    var ai = 0;                       /* 有数据的构件依次往上排，避免中间留空行 */
    SND_CAT.forEach(function (cat) {
      var r = cp.air[cat];
      if (!r) {
        if (cat === '隔墙' && cp.noGw) { out.done.push('隔墙：报告注明本工程未涉及评价，未填'); return; }
        out.miss.push('构件隔声量：' + cat); return;
      }
      var row = air[ai];
      if (!row) return;
      ai++;
      var rid = (row.base != null) ? row.base : row.key, cnt = { n: 0 };
      sndPut(st, 't2_', rid, 1, '主要功能房间', cnt);
      sndPut(st, 't2_', rid, 2, cat, cnt);
      sndStripParen(st, 't2_', rid, 2, cat, keep);
      sndPut(st, 't2_', rid, 3, r.v.toFixed(2), cnt);
      sndPut(st, 't2_', rid, 4, r.lim, cnt);
      if (cnt.n) out.done.push(cat + '（' + r.n + '）' + r.v.toFixed(2) + 'dB，限值 ' + r.lim + 'dB');
      out.n += cnt.n;
    });
    if (cp.imp && imp[0]) {
      var rid2 = (imp[0].base != null) ? imp[0].base : imp[0].key, c2 = { n: 0 };
      sndPut(st, 't2_', rid2, 1, '主要功能房间', c2);
      sndPut(st, 't2_', rid2, 2, '楼板', c2);
      sndStripParen(st, 't2_', rid2, 2, '楼板', keep);
      sndPut(st, 't2_', rid2, 3, cp.imp.v.toFixed(2), c2);
      sndPut(st, 't2_', rid2, 4, cp.imp.lim, c2);
      if (c2.n) out.done.push('楼板撞击声 ' + cp.imp.v.toFixed(2) + 'dB，限值 ' + cp.imp.lim + 'dB');
      out.n += c2.n;
    } else if (!cp.imp) out.miss.push('楼板撞击声隔声量');
    return out;
  }

  /* 5.2.7：项目情况 + 自评得分。
     公建：外围护结构≥30dB、隔墙/楼板 ≥（控制项限值+3）dB、撞击声 ≤（限值-5）/(-10)；住宅按 35/50/50/60(55)。 */
  function sndFill527(cp, side, keep) {
    var out = { n: 0, done: [] }, c = BY['5.2.7'], st = cs('5.2.7');
    if (!c || !c.ev || !c.ev[3] || !st) return out;
    st.ev = st.ev || {};
    var res;
    var want = '';
    try { want = btWant(); } catch (e) { want = ''; }
    /* 以程序里选的「建筑类型」为准（决定了哪半张表可见）；没选时才看报告里的建筑类型 */
    if (want) res = (want === 'r');
    else if (side === 'r' || side === 'p') res = (side === 'r');
    else res = false;
    var ext = cp.air['外墙'], win = cp.air['窗'], gw = cp.air['隔墙'], lb = cp.air['楼板'], im = cp.imp;
    var tG = (gw ? gw.lim : 45) + 3, tL = (lb ? lb.lim : 45) + 3, tI = (im ? im.lim : 75);
    var row0 = res ? 0 : 4;                       /* 「项目情况」表：住宅 0~3、公建 4~7 */
    var rowS = res ? 0 : 5;                       /* 得分表：住宅 0~3、公建 5~8 */
    var COL = 4;              /* 「项目情况」在第 5 列（前面有跨 2 列的格子） */
    /* 5.2.7 只填满足得分项要求的构件；不满足的不写入，避免把“不达标”的情况写进项目情况。
       外围护结构有外墙、外窗两个值时，两边都要达到门槛才算满足（外窗 26dB < 30dB 就不能按外墙 46.4dB 拿分）。 */
    var outerV = Math.min(ext ? ext.v : 99, win ? win.v : 99);
    var passOuter = !!(ext || win) && outerV >= (res ? 35 : 30);
    var passGw = gw ? (gw.v >= (res ? 50 : tG)) : !!cp.noGw;
    var passLb = !!(lb && lb.v >= (res ? 50 : tL));
    var passIm = !!(im && im.v <= (res ? 60 : (tI - 5)));
    var note = [];
    note[0] = passOuter ? ('D2m,nT,w+Ctr：' +
      (ext ? '外墙' + ext.v.toFixed(2) + 'dB' : '') + (win ? '、外窗' + win.v.toFixed(2) + 'dB' : '') +
      '（外墙、外窗均需≥' + (res ? 35 : 30) + 'dB）') : null;
    note[1] = passGw ? (gw ? ('隔墙Rw+C=' + gw.v.toFixed(2) + 'dB（要求≥' + (res ? 50 : tG) + 'dB）')
      : (cp.noGw ? '隔墙：报告注明本工程未涉及需评价的构件，按满足计 2 分' : null)) : null;
    note[2] = passLb ? ('楼板Rw+C=' + lb.v.toFixed(2) + 'dB（要求≥' + (res ? 50 : tL) + 'dB）') : null;
    note[3] = passIm ? ('楼板撞击声Lnt,w=' + im.v.toFixed(2) + 'dB（要求≤' + (res ? 60 : (tI - 5)) + 'dB' +
      (im.v <= (res ? 55 : (tI - 10)) ? '，已满足≤' + (res ? 55 : (tI - 10)) + 'dB 的 4 分档' : '') + '）') : null;
    var R = c.ev[3].r || [];
    note.forEach(function (s2, i) {
      var ri = row0 + i, k = 't3_' + ri + '_' + COL + '_1';
      if (!s2 || !R[ri]) return;
      var cur = st.ev[k];
      if (cur != null && String(cur).trim() !== '') return;
      st.ev[k] = s2; out.n++;
      out.done.push(c.id + ' 项目情况：' + s2);
    });
    st.s = st.s || [];
    /* 得分格按「表里的绝对行序」存：住宅 4 款是 0~3，公建 4 款是 5~8（第 4 行、第 9 行是合并的 4 分档） */
    var sWrote = false;
    function putS(i, v) {
      if (st.s[i] == null || String(st.s[i]).trim() === '') { st.s[i] = String(v); out.n++; sWrote = true; }
    }
    /* 只给满足得分项要求的构件写分；不满足的不写 0，留空由用户处理 */
    if (passOuter) putS(rowS, 2);
    if (passGw) putS(rowS + 1, 2);          /* 含「报告未涉及隔墙、按满足计 2 分」 */
    if (passLb) putS(rowS + 2, 2);
    if (passIm) {
      var s2v = im.v, base = res ? 60 : (tI - 5), hi = res ? 55 : (tI - 10);
      putS(rowS + 3, s2v <= hi ? 4 : 2);
    }
    if (sWrote) {
      st.ql = 's'; st.q = '';
      if (typeof renderTopMid === 'function') renderTopMid();
    }
    return out;
  }

  function sndFill526(ns, keep) {
    var out = { n: 0, done: [], miss: [] }, st = cs('5.2.6');
    if (!st) return out;
    st.s = st.s || [];
    if (ns.s1 == null && ns.s2 == null) { out.miss.push('室内噪声级（外部噪声 / 建筑设备噪声）两款得分'); return out; }
    var sWrote = false;
    if (ns.s1 != null && (st.s[0] == null || String(st.s[0]).trim() === '')) {
      st.s[0] = String(ns.s1); out.n++; sWrote = true; out.done.push('5.2.6 第 1 款（外部噪声）' + ns.s1 + ' 分');
    }
    if (ns.s2 != null && (st.s[1] == null || String(st.s[1]).trim() === '')) {
      st.s[1] = String(ns.s2); out.n++; sWrote = true; out.done.push('5.2.6 第 2 款（设备噪声）' + ns.s2 + ' 分');
    }
    if (sWrote) {
      st.ql = 's'; st.q = '';
      if (typeof renderTopMid === 'function') renderTopMid();
    }
    return out;
  }

  /* 报告首页的「建筑类型：公建 / 住宅」决定 5.2.7 走哪半张表 */
  function sndSideOf(txt) {
    var m = normDocText(txt).match(/建筑类型\s*[:：]?\s*(公共建筑|公建|住宅建筑|住宅)/);
    if (!m) return '';
    return /住宅/.test(m[1]) ? 'r' : 'p';
  }

  /* 一次识别把三条一起填：隔声报告填 5.1.4 / 5.2.7，噪声报告填 5.2.6 */
  function rulesSnd(txt, keep, forceNoise) {
    var isNoise0 = !!forceNoise || /背景噪声|噪声计算分析|室内声环境分析/.test(txt);
    var cp = sndComps(txt), ns = isNoise0 ? sndNoise(txt) : { s1: null, s2: null }, side = sndSideOf(txt);
    var a = sndFill514(cp, keep), b = sndFill526(ns, keep), d = sndFill527(cp, side, keep);
    var done = a.done.concat(b.done, d.done), miss = [];
    var hasC = !!(cp.air['外墙'] || cp.air['隔墙'] || cp.air['窗'] || cp.air['门'] || cp.air['楼板'] || cp.imp);
    var isNoise = isNoise0;
    var isIns = !isNoise && /构件隔声性能分析|隔声性能分析报告|空气声隔声|撞击声/.test(txt);
    /* 只报这一类报告该有的缺项：隔声报告不报"噪声得分"，噪声报告不报"构件隔声量" */
    if (hasC) {
      miss = miss.concat(a.miss);
    } else if (isIns) {
      miss.push('构件隔声量（没读到「构件 + 隔声量 + ≥/≤ 限值」这样的行）');
    }
    if (isNoise && ns.s1 == null && ns.s2 == null) miss.push('室内噪声级（外部噪声 / 建筑设备噪声）两款得分');
    if (!isIns && !isNoise && !hasC && !done.length) miss.push('没读到声环境报告的内容（支持 PKPM-Sound 构件隔声 / 室内背景噪声分析报告）');
    return { done: done, miss: miss, hit: a.n + b.n + d.n, n: a.n + b.n + d.n, cp: cp, ns: ns };
  }
    scope.SND_UP = SND_UP;
    scope.sndIs = sndIs;
    scope.SND_CAT = SND_CAT;
    scope.sndCatOf = sndCatOf;
    scope.sndComps = sndComps;
    scope.sndNoise = sndNoise;
    scope.sndStripParen = sndStripParen;
    scope.sndPut = sndPut;
    scope.sndFill514 = sndFill514;
    scope.sndFill527 = sndFill527;
    scope.sndFill526 = sndFill526;
    scope.sndSideOf = sndSideOf;
    scope.rulesSnd = rulesSnd;
  };
})();
