/* GB/T 50378 本地识别规则模块：一次识别导入的总调度（applyClauseImport）。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["apply-import"] = function (scope) {
    var env = scope.env;
    var BY = scope.BY;
    var toast = scope.toast;
    var save = scope.save;
    var cs = scope.cs;
    var btWant = scope.btWant;
    var renderClauseIfCurrent = scope.renderClauseIfCurrent;
    var refreshTopNav = scope.refreshTopNav;
    var t728ScoreFromRate = scope.t728ScoreFromRate;
    var normDocText = scope.normDocText;
    var IMP_COL = scope.IMP_COL;
    var rules5210 = scope.rules5210;
    var rules5211 = scope.rules5211;
    var rules613 = scope.rules613;
    var rules614 = scope.rules614;
    var fillKeepRadioBlocked = scope.fillKeepRadioBlocked;
    var pbApply = scope.pbApply;
    var rules623 = scope.rules623;
    var rules624 = scope.rules624;
    var rules822 = scope.rules822;
    var IA_MISS_FILL = scope.IA_MISS_FILL;
    var IA_TABLE = scope.IA_TABLE;
    var iaFillBoth = scope.iaFillBoth;
    var sndIs = scope.sndIs;
    var rulesSnd = scope.rulesSnd;
    var luxIs = scope.luxIs;
    var luxTarget = scope.luxTarget;
    var luxMainRoom = scope.luxMainRoom;
    var rulesLux = scope.rulesLux;
    var hvIs = scope.hvIs;
    var rules516 = scope.rules516;
    var thermIs = scope.thermIs;
    var dayIs = scope.dayIs;
    var rules528 = scope.rules528;
    var therm529Is = scope.therm529Is;
    var rules529 = scope.rules529;
    var rules517 = scope.rules517;
    var rules724 = scope.rules724;
    var rules711 = scope.rules711;
    var t711ApplyControl = scope.t711ApplyControl;
    var rules712 = scope.rules712;
    var rules716 = scope.rules716;
    var t726Fmt = scope.t726Fmt;
    var rules727aux = scope.rules727aux;
    var rules726 = scope.rules726;
    var t726Recalc = scope.t726Recalc;
    var t726Score = scope.t726Score;
    var rules814 = scope.rules814;
    var rules825 = scope.rules825;
    var rules7210 = scope.rules7210;
    var rules728 = scope.rules728;
    var score921 = scope.score921;
    var rules921 = scope.rules921;
  function applyClauseImport(id, text, name, meta, ctx) {
    var c = BY[id];
    if (!c || !cs) return;
    var st = cs(id), txt = normDocText(text), set = {}, res, rowsN = 0, both = null, pbBoth = null;
    /* 5.1.1 / 5.2.1 是「一行一间房」的表：识别结果一律往后追加，任何情况下都不覆盖；
       两条吃同一份报告，导入一次两条一起填 */
    var appendOnly = !!(IA_TABLE[id]);
    var keep = !!(ctx && ctx.fillEmpty);
    st.ev = st.ev || {};
    /* 单文件 / 多文件的第一份：先清掉本条表格旧数据，再识别；
       追加型（5.1.1/5.2.1）和只填空格的条文不清。放在识别前，避免第一份先落到旧行后面。 */
    if (ctx && ctx.replace && !keep && !appendOnly && !sndIs(id) && !luxIs(id) && !hvIs(id) && !thermIs(id) && !dayIs(id) && !therm529Is(id) && id !== '7.2.6') {
      var onlyCol = (IMP_COL[id] || id === '7.1.1') ? ((ctx && ctx.col) || 5) : 0;
      if (id === '7.2.4' && ctx.scope === 'load') onlyCol = 0;   /* 负荷表不分Ⅰ/Ⅱ/Ⅲ列，整表替换 */
      Object.keys(st.ev).forEach(function (k) {
        if (!/^t\d+_(?:[A-Za-z]\d+|\d+)_\d+_\d+(_|$)/.test(k)) return;
        /* 7.2.4 上下两张表分开导入：热工只替换 t1_，负荷只替换 t3_ */
        if (id === '7.2.4' && ctx.scope === 'thermal' && !/^t1_/.test(k)) return;
        if (id === '7.2.4' && ctx.scope === 'load' && !/^t3_/.test(k)) return;
        if (onlyCol) {
          var mc = k.match(/^t\d+_(?:[A-Za-z]\d+|\d+)_(\d+)_/);
          if (mc && +mc[1] !== onlyCol) return;      /* 别的列（其它楼栋）不能清 */
        }
        delete st.ev[k];
      });
      if (id === '5.2.10') {
        if (st.ins) { delete st.ins[3]; delete st.ins[8]; }
        Object.keys(st.ev).forEach(function (k) { if (/^(?:mc0_|mc6_)/.test(k)) delete st.ev[k]; });
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '5.2.11') {
        delete st.ev.m1_0; delete st.ev.m2_0; delete st.ev.m2_1;
        if (st.ins) { delete st.ins[4]; delete st.ins[6]; }
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '6.1.3') {
        delete st.ev.o2_0; delete st.ev.o2_1;
        ['o4_0', 'o4_1', 'o4_2', 'o4_3', 'mc5_0', 'mc5_1', 'm5_0', 'o7_0', 'o7_1', 'n10'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '6.1.4') {
        ['mc1_0', 'mc1_1', 'm1_0', 'o3_0', 'o3_1', 'm4_0', 'm5_0', 'm5_1', 'n7'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '6.2.1') {
        ['m1_0', 'm2_0', 'm4_0', 'n11'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '7.1.1') {
        /* 表头只在「第 1 列」重导时清；后面导别的楼栋不能把表头抹掉 */
        if (((ctx && ctx.col) || 5) === 5) {
          ['m1_0', 'm1_1', 'm2_0', 'm2_1', 'm3_0'].forEach(function (k) { delete st.ev[k]; });
        }
      }
      if (id === '6.2.3') {
        ['m2_0', 'm3_0', 'm4_0', 'm5_0', 'm6_0', 'm7_0', 'm8_0', 'mc0_0', 'mc9_0',
          'm10_0', 'm10_1', 'mc10_0', 'mc10_1', 'mc11_0', 'mc11_1', 'mc11_2', 'mc11_3'].forEach(function (k) { delete st.ev[k]; });
        Object.keys(st.ev).forEach(function (k) { if (/^s3826_|^s3843_/.test(k)) delete st.ev[k]; });
        if (st.ins) { delete st.ins[13]; delete st.ins[15]; }
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '6.2.4') {
        ['o1_0', 'o1_1', 'o3_0', 'o3_1'].forEach(function (k) { delete st.ev[k]; });
        if (st.s) st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '7.1.2') {
        ['o2_0', 'o2_1', 'o4_0', 'o4_1', 'n6', 'o8_0', 'o8_1', 'o10_0', 'o10_1',
          'm12_0', 'm12_1', 'm13_0', 'm13_1', 'm22_0', 'm22_1', 'n20'].forEach(function (k) { delete st.ev[k]; });
      }
      if (id === '7.1.6') {
        /* 自动加行的键是 t2_a1…，上面的通用清理只认数字化行号，这里要单独清干净 */
        Object.keys(st.ev).forEach(function (k) { if (/^t2_/.test(k)) delete st.ev[k]; });
        delete st.ev.n4;
        if (st.ins) delete st.ins[2];
      }
      if (id === '8.1.4') {
        /* 控制项：只清识别写入项，保留说明 n3 和控制项达标状态 st.v */
        ['o1_0', 'o1_1', 'm5_0', 'm6_0', 'm7_0'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) delete st.ins[9];
      }
      if (id === '8.2.5') {
        /* 只清第 1 / 4 款得分，保留人工填的第 2 / 3 款与两段说明 */
        ['m1_0', 'm2_0', 'm3_0', 'm10_0', 'm11_0', 'm12_0'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) { delete st.ins[5]; delete st.ins[14]; }
        if (st.s) { st.s[0] = ''; st.s[3] = ''; }
        st.q = ''; st.ql = '';
      }
      if (id === '8.2.2') {
        /* 两张表的行键是数字 / a1…，通用清理的正则抓不到，这里按表格整体清 */
        Object.keys(st.ev).forEach(function (k) { if (/^(t8_|t10_)/.test(k)) delete st.ev[k]; });
        ['m2_0', 'm3_0', 'm4_0', 'm5_0', 'm11_0'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) { delete st.ins[8]; delete st.ins[10]; }
        st.s = [];              /* 覆盖导入时得分按新文件重算，不沿用上一份文件的分 */
        st.q = ''; st.ql = '';
      }
      if (id === '7.2.10') {
        /* 通用正则能清 t10_ 模板行，但选项 / 说明 / 自动加行 / 得分要单独清 */
        ['o3_0', 'o3_1', 'o5_0', 'o5_1', 'o5_2', 'o5_3', 'o5_4', 'o8_0', 'o8_1', 'o13_0', 'o13_1', 'n15'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) delete st.ins[10];
        st.s = [];
        st.q = ''; st.ql = '';
      }
      if (id === '7.2.8') {
        Object.keys(st.ev).forEach(function (k) { if (/^g728_/.test(k)) delete st.ev[k]; });
        delete st.ev.m0_0; delete st.ev.m1_0;
        if (st.s) { st.s[0] = ''; st.s[3] = ''; }
        st.q = ''; st.ql = '';
        st.imp728 = {};
        delete st.ai728File;
        delete st.ai728Score;
      }
      if (id === '9.2.1') {
        ['m0_0', 'm0_1', 'm0_2'].forEach(function (k) { delete st.ev[k]; });
        if (st.ins) delete st.ins[2];
        if (st.s) st.s[0] = '';
        delete st.ai921Score;
        st.q = ''; st.ql = '';
      }
    }
    if (ctx && ctx.replace && !keep && id === '7.2.7' && ctx.scope === 'aux') {
      /* 7.2.7 下段单独覆盖导入：只清电力变压器 / 水泵风机表，不动上段照明 t6_ */
      Object.keys(st.ev).forEach(function (k) { if (/^(?:t8_|t10_)/.test(k)) delete st.ev[k]; });
      if (st.s) st.s[2] = '';
      st.q = ''; st.ql = '';
      st.imp727 = {};
    }
    var evSnap = null;
    if (ctx && ctx.fillEmpty) {
      var snapIds = [id];
      if (id === '6.1.2' || id === '6.2.1') snapIds.push('6.1.2', '6.2.1');
      if (sndIs(id)) snapIds.push('5.1.4', '5.2.6', '5.2.7');
      if (luxIs(id)) snapIds.push('5.1.5', '7.2.7');
      evSnap = {};
      snapIds.forEach(function (cid) {
        var s0 = cs(cid), m0 = {};
        Object.keys((s0 && s0.ev) || {}).forEach(function (k) {
          m0[k] = s0.ev[k] == null ? '' : String(s0.ev[k]);
        });
        evSnap[cid] = m0;
      });
    }
    if (id === '5.2.10') res = rules5210(txt, set, keep);
    else if (id === '5.2.11') { res = rules5211(txt, set, keep); rowsN = res.hit || 0; }
    else if (id === '6.1.3') { res = rules613(txt, set); rowsN = res.hit || 0; }
    else if (id === '6.1.4') { res = rules614(txt, set); rowsN = res.hit || 0; }
    else if (id === '6.1.2' || id === '6.2.1') {
      /* 6.1.2（控制项）与 6.2.1（评分项）吃同一份佐证材料：导一次，两条一起填 */
      pbBoth = pbApply(text, !!(ctx && ctx.replace), !!(ctx && ctx.fillEmpty));
      var pbCur = (id === '6.1.2') ? pbBoth.r1 : pbBoth.r2;
      res = { done: pbCur.done, miss: pbCur.miss, skipped: [], side: '', hit: pbBoth.n };
      rowsN = pbBoth.n;
    }
    else if (id === '6.2.3') { res = rules623(txt, set, keep); rowsN = res.hit || 0; }
    else if (id === '6.2.4') { res = rules624(txt, set, keep); rowsN = res.hit || 0; }
    else if (id === '7.1.2') { res = rules712(text, set); rowsN = res.hit || 0; }   /* 设备表按 Tab 列对位，用原文 */
    else if (id === '7.1.6') { res = rules716(text, set, keep); rowsN = res.hit || 0; }  /* 电梯 / 扶梯统计表按 Tab 列对位，用原文 */
    else if (id === '8.2.2') { res = rules822(txt, set, keep); rowsN = res.hit || 0; }   /* 年径流总量控制率 + 两张雨水表 */
    else if (id === '8.1.4') { res = rules814(txt, set, keep); rowsN = res.hit || 0; }   /* 场地海绵指标 + 绿色雨水基础设施表 */
    else if (id === '8.2.5') { res = rules825(txt, set, keep); rowsN = res.hit || 0; }   /* 海绵指标 + 两张统计表，按第 1 / 4 款落分 */
    else if (id === '7.2.6') { res = rules726(text, set, keep); rowsN = res.hit || 0; }  /* 风机 / 水泵 / 耗电输热（冷）比 */
    else if (id === '7.2.10') { res = rules7210(text, set, keep); rowsN = res.hit || 0; }  /* 卫生器具统计表 + 水效等级，用原文保留表格列 */
    else if (id === '7.2.7' && ctx && ctx.scope === 'aux') { res = rules727aux(text, set); rowsN = res.hit || 0; }
    else if (id === '7.2.8') { res = rules728(txt, set); rowsN = res.hit || 0; }
    else if (id === '9.2.1') { res = rules921(txt, set); rowsN = res.hit || 0; }
    else if (sndIs(id)) {
      res = rulesSnd(txt, keep, id === '5.2.6');
      rowsN = res.n;
    }
    else if (luxIs(id)) {
      res = rulesLux(txt, keep);
      rowsN = res.n;
    }
    else if (hvIs(id)) {
      res = rules516(text, keep);          /* 暖通表按 Tab 列对位，必须用原文（规范化会把中文列名之间的 Tab 吃掉） */
      rowsN = res.n;
    }
    else if (thermIs(id)) {
      res = rules517(text);          /* 5.1.7 屋顶/东西外墙表，保留原文空格与 Tab */
      rowsN = res.n;
    }
    else if (dayIs(id)) {
      res = rules528(text, keep);          /* 5.2.8 采光/天然光统计表 */
      rowsN = res.n;
    }
    else if (therm529Is(id)) {
      res = rules529(text, name, keep);    /* 5.2.9 室内热湿环境（自然通风 / 人工冷热源） */
      rowsN = res.n;
    }
    else if (appendOnly) {
      both = iaFillBoth(txt);
      res = (id === '5.1.1') ? both.r511 : both.r521;
      rowsN = (id === '5.1.1') ? both.n511 : both.n521;
    }
    else if (id === '7.1.1') {
      /* 7.1.1 单独识别：只写 7.1.1，不再把结果镜像到 7.2.4 */
      var colC = (ctx && ctx.col) || 5;
      var r711c = rules711(txt, set, null, colC);
      res = { done: r711c.done, miss: r711c.miss, fails: r711c.fails || [], skipped: [], side: '', hit: r711c.n };
      rowsN = r711c.n;
    }
    else if (id === '7.2.4') {
      res = rules724(txt, set, ctx || {});
      /* 7.2.4 单独识别：不再镜像进 7.1.1，两条各自导入各自核对 */
    }
    else res = { done: [], miss: ['本条暂未配置识别规则'], skipped: [], side: '' };
    st.ev = st.ev || {};
    var wroteN = 0;
    Object.keys(set).forEach(function (k) {
      /* 模型已经填了一部分时，本地只补空格：已有值不覆盖；某张表已经有内容时不再往里加行，避免重复 */
      if (ctx && ctx.fillEmpty) {
        if (String(st.ev[k] == null ? '' : st.ev[k]).trim() !== '') return;
        if (set[k] == null || set[k] === '') return;
        if (fillKeepRadioBlocked(st, set, k)) return;
        var tp = String(k).match(/^(t\d+_)/);
        if (tp) {
          var rm = String(k).match(/^t(\d+)_([A-Za-z]?\d+)_/);
          var rowHas = rm && Object.keys(st.ev).some(function (x) {
            return x.indexOf('t' + rm[1] + '_' + rm[2] + '_') === 0 && String(st.ev[x] == null ? '' : st.ev[x]).trim() !== '';
          });
          var tbHas = Object.keys(st.ev).some(function (x) {
            return x.indexOf(tp[1]) === 0 && String(st.ev[x] == null ? '' : st.ev[x]).trim() !== '';
          });
          var tpl = rm && /^\d+$/.test(rm[2]) && BY[id] && BY[id].ev && BY[id].ev[+rm[1]];
          var isTplRow = !!(tpl && tpl.r && +rm[2] < tpl.r.length);
          if (!rowHas && tbHas && !isTplRow) return;   /* 这张表已经有别的行，不再追加新行；模板原有行仍可补空格 */
        }
      }
      st.ev[k] = set[k];
      wroteN++;
    });
    if (ctx && ctx.fillEmpty) {
      if (appendOnly) rowsN = (id === '5.1.1') ? both.n511 : both.n521;
      else if (evSnap) {
        /* 规则直接写 st.ev 时没有走上面的 set 循环，按导入前后快照统计本次新增的非空数据格 */
        var diffN = 0;
        Object.keys(evSnap).forEach(function (cid) {
          var s0 = cs(cid), ev = (s0 && s0.ev) || {};
          Object.keys(ev).forEach(function (k) {
            var nv = ev[k] == null ? '' : String(ev[k]).trim();
            if (!nv) return;
            var ov = evSnap[cid][k];
            ov = ov == null ? '' : String(ov).trim();
            if (ov === '' || (ov === '/' && nv !== '/')) diffN++;
          });
        });
        rowsN = diffN;
      }
    }
    if (id === '7.1.1') t711ApplyControl(st, r711c.n, keep);
    if (id === '7.2.6') { t726Recalc(st.ev, false, false); t726Score(st.ev, false); }
    if (id === '7.2.8' && res && res.rate != null) {
      st.s = st.s || [];
      st.s[0] = String(t728ScoreFromRate(res.rate));
      st.ql = 's'; st.q = '';
    }
    if (id === '9.2.1' && res && res.rate != null) {
      st.s = st.s || [];
      if (!keep || String(st.s[0] == null ? '' : st.s[0]).trim() === '') st.s[0] = String(score921(res.rate));
      st.ql = 's'; st.q = '';
    }
    if (id === '8.2.5' && res && res.scores) {
      var wrote825 = false;
      st.s = st.s || [];
      if (res.scores.s1 != null && (!keep || String(st.s[0] == null ? '' : st.s[0]).trim() === '')) { st.s[0] = String(res.scores.s1); wrote825 = true; }
      if (res.scores.s4 != null && (!keep || String(st.s[3] == null ? '' : st.s[3]).trim() === '')) { st.s[3] = String(res.scores.s4); wrote825 = true; }
      if (wrote825) { st.ql = 's'; st.q = ''; }
    }
    var note = '';
    var want = '';
    try { want = btWant(); } catch (e) { want = ''; }
    if (res.side && want && want !== res.side) {
      note = '当前"建筑类型"选的是' + (want === 'r' ? '住宅建筑' : '公共建筑') + '，另一侧表格被隐藏，可在首页"总览"里改';
    }
    if (res.cover && res.cover.lack) {
      note = (note ? note + '；' : '') + '本报告只含 ' + res.cover.have + '，' + res.cover.lack + ' 未做预评估，已按「' + IA_MISS_FILL + '」补齐（可改）';
    }
    if (both) {
      var otherN = (id === '5.1.1') ? both.n521 : both.n511;
      var otherId = (id === '5.1.1') ? '5.2.1' : '5.1.1';
      note = (note ? note + '；' : '') + '同一条数据已一并写入 ' + otherId + ' 的表格 ' + otherN + ' 行';
      if (both.full) note += '；表格只有 5 行，多出来的房间没有写入，可删掉一行或清空后再导';
    }
    if (sndIs(id)) {
      var parts = [];
      var hasAir = !!(res.cp && (res.cp.air['外墙'] || res.cp.air['隔墙'] || res.cp.air['窗'] ||
        res.cp.air['门'] || res.cp.air['楼板'] || res.cp.imp));
      if (hasAir) parts.push('5.1.4 构件隔声表、5.2.7 项目情况与得分');
      if (res.ns && (res.ns.s1 != null || res.ns.s2 != null)) parts.push('5.2.6 两款得分');
      if (parts.length) note = (note ? note + '；' : '') + '本次写入：' + parts.join(' ＋ ');
    }
    if (luxIs(id) && res.rooms && res.rooms.length) {
      note = (note ? note + '；' : '') + '本次写入：5.1.5 照度（设计值/标准值）＋ 7.2.7 照度与 LPD（实际值 / 目标值，目标值按 GB/T 50034-2024 各表自动取值）';
      var handT = [], refT = [];
      res.rooms.forEach(function (r) {
        if (/楼梯间/.test(r.name)) return;
        var t = luxTarget(r.name);
        if (t == null && r.LPDt == null) handT.push(r.name);
        else if (t != null && /活动室|寝室|睡眠区|多功能活动室|喂奶室/.test(r.name)) refT.push(r.name + ' ' + t.toFixed(1));
      });
      if (refT.length) note += '；GB/T 50034-2024 表6.3.9未单列幼儿园这些房间，目标值按表6.3.3、6.3.9、6.3.15相近功能房间取：' + refT.slice(0, 6).join('、') + (refT.length > 6 ? ' 等' : '');
      if (res.rooms.some(function (r) { return /楼梯间/.test(r.name); })) note += '；楼梯间 GB/T 50034-2024 表6.3.9、6.3.15 未单列，目标值留空不填；照度按表5.3.8教育建筑楼梯间 100 lx（UGR 22 / U0 0.40 / Ra 80）';
      if (handT.length) note += '；GB/T 50034-2024 目标值表没有这些房间，目标值需手填：' + handT.slice(0, 6).join('、') + (handT.length > 6 ? ' 等' : '');
      if (res.rooms.some(function (r) { return /喂奶室/.test(r.name); })) note += '；喂奶室 GB/T 50034-2024 表5.3.8 未列，照度标准值按 JGJ 39-2016 表6.3.4 取 150 lx（UGR 19 / U0 0.6 / Ra 80）';
      if (res.fix && res.fix.length) {
        var fx = res.fix.map(function (f) { return f.room + ' ' + f.what + ' ' + f.from + '→' + f.to; });
        note += '；识别值与规范值不同的 ' + fx.length + ' 项已按 GB/T 50034-2024 改正：' + fx.slice(0, 6).join('，') + (fx.length > 6 ? ' 等' : '');
      }
      if (!res.rooms.some(function (r) { return luxMainRoom(r.name); })) {
        note += '；照度书里没有「主要功能房间」（活动室/教室/办公等），7.2.7 第 1 款未自动打分，请按实际手选';
      }
    }
    if (id === '7.2.7' && ctx && ctx.scope === 'aux' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次只写入电力变压器和水泵 / 风机等设备节能评价（只填空格），上面的照明功率设计值表未动';
    }
    if (hvIs(id) && res.rooms && res.rooms.length) {
      note = (note ? note + '；' : '') + '本次写入 5.1.6 房间温湿度 / 新风量（只填空格）；' +
        '标准值按 GB 50736-2012 表3.0.2 常用值（夏 26℃、体育馆 28℃；冬 20℃；夏湿 60%/冬湿 30%）和表3.0.6 新风量自动填，设计值空缺处填“/”，请核对';
      var noStdH = res.noStd || [];
      if (noStdH.length) {
        note += '；图纸未给设计温度的房间：' + noStdH.slice(0, 6).join('、') + (noStdH.length > 6 ? ' 等' : '');
      }
    }
    if (thermIs(id) && res.rows && res.rows.length) {
      note = (note ? note + '；' : '') + '本次写入 5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度与限值（只填空格），请核对';
      if (res.pad) note += '；报告没算到的格子已填“/”，不会再被另一份文件合并填入（换文件请先点“清空表格”）';
    }
    if (dayIs(id) && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.8 采光达标面积 / 总面积 / 达标比例，并按达标比例给出可判定的得分；只填空格，请核对';
      var no528 = [];
      var dayNames = { res: '住宅 300lx/8h', inner: '公建内区', base: '地下空间', main: '公建主要功能空间 4h/d' };
      ['res', 'inner', 'base', 'main'].forEach(function (k) { if (!(res.blocks && res.blocks[k] && res.blocks[k].length)) no528.push(dayNames[k]); });
      if (no528.length) note += '；本文件没有包含的统计块：' + no528.join('、');
      var auto528 = (res.done || []).filter(function (s) { return s.indexOf('自动加') >= 0 || s.indexOf('重算') >= 0 || s.indexOf('跳过') >= 0; });
      if (auto528.length) note += '；' + auto528.join('；');
    }
    if (therm529Is(id) && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.9 自然通风 / 人工冷热源汇总与结论得分；表格其余空行填“/”，避免两份报告合并，请核对';
    }
    if (id === '5.2.10' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.10 的通风表（住宅按房间、公建按分析区域）';
      if (res.done.some(function (s) { return s.indexOf('GB 55038-2025') >= 0; })) note += '；厨房已按 GB 55038-2025 第6.3.3条核对通风开口面积（≥ 地面面积 10% 且 ≥ 0.60㎡），不满足的「是否符合要求」填否';
    }
    if (id === '5.2.11' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次写入 5.2.11 的可调节遮阳面积、比例、外窗 / 透明幕墙统计表，并按比例自动落分，请核对';
    }
    if (id === '6.1.3' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次从建筑总说明读取总停车数、无障碍停车位与停车方式；充电桩/电动汽车停车位设计值按原文实际数量填，总停车数可算30%应配下限时只把应配下限写限值并据实判是否满足，不再抬升设计值；原文没写数量不猜，需电气专业说明补充';
    }
    if (id === '6.1.4' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取自行车/非机动车停车位数量；规划条件要求的数量图纸没写的留空，请核对';
    }
    if (pbBoth) {
      var pbN = (id === '6.1.2') ? pbBoth.r2.done.length : pbBoth.r1.done.length;
      note = (note ? note + '；' : '') + '同一份材料已同时写入 6.1.2（控制项，按最近站点 ' +
        (pbBoth.r1.dist == null ? '—' : pbBoth.r1.dist + ' m') + ' 判' + (pbBoth.r1.ok ? '达标' : '不达标') +
        '）与 6.2.1（评分项，' + pbN + ' 项）；6.2.1 得分表已按距离 / 线路数自动填好，可手动改，不影响明细';
    }
    if ((id === '7.1.1' || id === '7.2.4') && res.done && res.done.length) {
      if (res.fails && res.fails.length) {
        note = (note ? note + '；' : '') + '按限值判定有 ' + res.fails.length + ' 项不满足，对应行「是否满足」没打勾：' +
          res.fails.slice(0, 5).join('；') + (res.fails.length > 5 ? ' 等' : '');
      }
      if (id === '7.2.4' && res.hotClim && (!ctx || ctx.scope !== 'load')) {
        note = (note ? note + '；' : '') + '夏热冬暖：传热系数 K 只判是否满足，太阳得热系数 SHGC / 遮阳系数 SC 才计提高比例；体形系数、窗墙比、地面热阻等其他性能的提高比例统一填「/」' +
          (res.hotKFails && res.hotKFails.length ? '；K 超过限值的：' + res.hotKFails.slice(0, 3).join('；') + '，第 1 款不得分'
            : (res.hotKChecked ? '；K 已核对 ' + res.hotKChecked + ' 项，均满足限值' : '')) +
          (res.hotKMissing && res.hotKMissing.length ? '；K 限值缺失未判：' + res.hotKMissing.slice(0, 3).join('、') : '');
      }
      if (id === '7.1.1') {
        note = (note ? note + '；' : '') + '本次只写 7.1.1 的节能设计表，7.2.4 未改动；「是否满足」按参评值与参照值逐项判定';
      } else {
        var sc724 = (ctx && ctx.scope) || '';
        note = (note ? note + '；' : '') + (sc724 === 'load'
          ? '本次只写下方供暖空调全年计算负荷表和第 2 款得分，上方围护结构热工表未动；负荷表数值取自计算书 10.2 表（报告单位 kWh/㎡、表头单位 kW），请核对单位'
          : '本次只写上方围护结构热工性能表和第 1 款得分，下方供暖空调负荷表未动；负荷表如需填写请用负荷表右侧的「识别文件」');
      }
    }
    if (id === '6.2.4' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + (res.byConcl
        ? '报告只写了结论「6.2.4 得 ' + (res.score || 0) + ' 分」，没给具体距离：已按结论落分并勾选两项，表格里的距离请手填'
        : '本次按报告里的步行距离填了开敞空间 / 运动场地两项，得分按 ≤300m / ≤500m 自动落 ' + (res.score || 0) + ' 分，可手动改');
    }
    if (id === '6.2.3' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次按报告写明的情况填了评价要点与得分表勾选（公建 ' + (res.pub || 0) +
        ' 项 / 住宅 ' + (res.res || 0) + ' 项），得分已按项数落到 ' + (res.score || 0) + ' 分，可手动改';
    }
    if (id === '7.1.2' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取冷 / 热负荷、空调形式、分区与分区控制、冷热源设备基础参数、变频说明、SCOP 设计值；' +
        '是 / 否只在文件写了做法时才勾；设备表只写设备编号 / 类型 / 台数 / 制冷量 / 制热量，用于核对 SCOP 限值；' +
        '7.1.2 第 2 款按电冷源综合制冷性能系数 SCOP 判定，限值按 GB 50189-2015 表 4.2.12 查（多台 / 多类型按冷量加权）；' +
        '冷热源机组表只放冷水机组 / 空气源热泵这类机组，多联机放电冷源设备表，两张表不混填' +
        (res.clim && res.clim.def ? '；文件没写建筑气候区，SCOP 限值按夏热冬暖地区取' : '');
    }
    if (id === '7.1.6' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取电梯 / 自动扶梯的设备型号、台数与节能性能、节能控制措施；' +
        '勾选只按文件里明确写到的措施，条文原文里的“应…”不算；简要说明只摘录文件写到的措施，请核对';
    }
    if (id === '7.2.6' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取 7.2.6 的风机 Ws、供暖 / 空调循环水泵与耗电输热（冷）比；' +
        '第 1 款按每台风机设计值 ≤ 限值×0.8 给 2 分，第 2 款按耗电输热（冷）比 ≤ 限值×0.8 给 3 分，' +
        '多台全部满足才给分；耗电输热（冷）比的限值和降低幅度按前面的负荷 / 温差 / A / B / 管长 / α 自动算，设计值空着时按上面的水泵参数自动补；' +
        '风机限值按 GB 50189-2015 表 4.3.22 的系统形式补，行数超出模板会自动加行，请核对';
    }
    if (id === '7.2.10' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次从卫生器具表读取器具名称、用水器具数量、节水器具数量与水效等级，并按 2 级 8 分 / 50% 以上达到 1 级 12 分 / 全部 1 级 15 分自动判分；' +
        '只按文件明确写出的水效等级识别，不推算产品等级；请核对表格是否已包含全部卫生器具，以及"土建与装修一体化 / 非一体化措施"是否已按实际情况填写';
      if (res.miss && res.miss.length) note += '；' + res.miss.join('、');
    }
    if (id === '7.2.8' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次填建筑能耗表的「能耗约束值 / 实际能耗」两列（供暖空调、照明、单位面积全年总能耗、降低幅度），' +
        (res.rate != null ? '降低幅度 ' + t726Fmt(res.rate, 1) + '%；' : '') +
        '一份文件一张表、已增加的表保留；第 1 款得分按降低幅度 5%→6 分、10%→8 分、15%→10 分，请核对';
    }
    if (id === '9.2.1' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次从供暖空调能耗计算书读取分项与降低幅度' +
        (res.area ? '，按本次参评建筑面积 ' + t726Fmt(res.area, 2) + '㎡ 折算年 kWh' : (res.perArea ? '；未找到本次参评建筑面积，分项与总能耗不折算为 kWh，只填降低幅度' : '')) +
        (res.rate != null ? '；降低幅度 ' + t726Fmt(res.rate, 2) + '%，按 20/30/40/50/60% 对应 10/15/20/25/30 分落 ' + score921(res.rate) + ' 分' : '') +
        '；照明与单位面积全年总能耗不计入 9.2.1，请核对';
    }
    if (id === '8.1.4' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取场地用地面积、有调蓄雨水功能的绿地和水体面积之和、场地绿地面积、占比及绿色雨水基础设施表；8.1.4 是控制项，是否达标请人工确认，不自动改达标状态';
    }
    if (id === '8.2.5' && res.done && res.done.length) {
      note = (note ? note + '；' : '') + '本次读取海绵指标、绿色雨水基础设施表与透水铺装表；第 1 款按 ≥40%→3 分、≥60%→5 分，第 4 款按 ≥50%→3 分自动落分；第 2 款屋面 80% 与第 3 款道路 80% 需人工判断，未自动给分';
    }
    if (!(ctx && ctx.dryRun)) {
      env.setLastImp({
        id: id, name: name || '文件', n: (appendOnly || sndIs(id) || luxIs(id) || hvIs(id) || thermIs(id) || dayIs(id) || therm529Is(id) || id === '5.2.11' || id === '6.1.2' || id === '6.1.3' || id === '6.1.4' || id === '6.2.1' || id === '6.2.3' || id === '6.2.4' || id === '7.1.1' || id === '7.1.2' || id === '7.1.6' || id === '7.2.6' || id === '7.2.8' || id === '7.2.10' || id === '8.1.4' || id === '8.2.5' || id === '9.2.1') ? rowsN : res.done.length, miss: res.miss,
        skipped: res.skipped || [], side: res.side || '', note: note,
        done: (res.done || []).slice(0, 20), fails: (res.fails || []).slice(0, 10),
        appendOnly: appendOnly,
        peek: (meta && meta.kind === 'dwg')
          ? (hvIs(id) ? 'DWG 图纸 · 暖通设计说明里的室内空调设计参数表'
            : id === '7.1.6' ? 'DWG 图纸 · 按文字坐标还原电梯选型表'
              : 'DWG 图纸 · 只取设计值有实数的房间')
          : (meta && meta.pages ? 'PDF 共 ' + meta.pages + ' 页 · ' : '') + txt.replace(/\s+/g, ' ').slice(0, 140)
      });
      save();
      renderClauseIfCurrent(id);
      refreshTopNav();
    }
    if (appendOnly) {
      var oN = (id === '5.1.1') ? both.n521 : both.n511;
      var oId = (id === '5.1.1') ? '5.2.1' : '5.1.1';
      var msg = (rowsN || oN)
        ? ('已追加：' + id + ' ' + rowsN + ' 行、' + oId + ' ' + oN + ' 行（原有内容保留），请核对')
        : '这份文件没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）';
      if (both.full) msg += '；表格已满 5 行，其余房间未写入';
      if (!(ctx && ctx.quiet)) toast(msg);
      return { n: rowsN, oN: oN, full: !!both.full };
    }
    if (sndIs(id)) {
      var msgS = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.4 / 5.2.6 / 5.2.7 同步，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msgS);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '7.2.7' && ctx && ctx.scope === 'aux') {
      var msgA = rowsN
        ? ('已填入 ' + rowsN + ' 项（电力变压器 / 水泵风机节能评价，原有内容保留），照明功率设计值表未动，请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致，或不是电气设备表）'));
      if (!(ctx && ctx.quiet)) toast(msgA);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (luxIs(id)) {
      var isOcr = !!(meta && meta.kind === 'ocr');
      var msgL = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.5 / 7.2.7 同步，原有内容保留），请核对' +
          (res.rooms && res.rooms.some(function (r) { return r.UGR != null || r.U0 != null || r.Ra != null; })
            ? '；UGR / 照度均匀度 / 显色指数已按文件取值（标准列按 GB/T 50034-2024），核对后按实际改'
            : '；文件里没有 UGR / 照度均匀度 / 显色指数，这三组列需手填'))
        : (isOcr
          ? '这是图片，表格线太密，本机 OCR 会把数字拆错、顺序打乱（实测 300 会读成 3 0 9），识别不可靠；请用这份表的 Word / PDF 原件'
          : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）')));
      if (!(ctx && ctx.quiet)) toast(msgL);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (hvIs(id)) {
      var msgH = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.6 温湿度 / 新风量，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (rowsN && res.noStd && res.noStd.length) msgH += '；标准值文件里没给的，需按 GB 50736-2012 手填';
      if (!(ctx && ctx.quiet)) toast(msgH);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (thermIs(id)) {
      var msgT = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (rowsN && res.pad) msgT += '；报告没算到的格子已填“/”';
      if (!(ctx && ctx.quiet)) toast(msgT);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (dayIs(id)) {
      var msgD = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.2.8 采光统计与达标得分，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msgD);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (therm529Is(id)) {
      var msg529 = rowsN
        ? ('已填入 ' + rowsN + ' 项（5.2.9 自然通风 / 人工冷热源汇总与得分，原有内容保留），请核对')
        : ('这份文件没有可填的新内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msg529);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '7.2.6') {
      var msg726 = rowsN
        ? ('已填入 7.2.6 的风机 / 水泵 / 耗电输热（冷）比 ' + rowsN + ' 项，并按 20% 降幅判两款得分，请核对' +
          (res.miss && res.miss.length ? '；未识别 ' + res.miss.join('、') : ''))
        : ('这份文件没有可填的 7.2.6 内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（与表中已有内容一致）'));
      if (!(ctx && ctx.quiet)) toast(msg726);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '7.2.10') {
      var msg7210 = rowsN
        ? ('已填入 7.2.10 的卫生器具用水效率表 ' + rowsN + ' 项' +
          (res.wrote ? '（表格写入 ' + res.wrote + ' 行' + (res.score != null ? '，自动判分 ' + res.score + ' 分' : '，得分需手选') + '）' : '') +
          (res.miss && res.miss.length ? '；未识别 ' + res.miss.join('、') : '') + '，请核对')
        : ('这份文件没有可填的 7.2.10 内容' + (res.miss && res.miss.length ? '：未识别 ' + res.miss.join('、') : '（未找到带器具名称、数量和水效等级的表格或明确语句）'));
      if (!(ctx && ctx.quiet)) toast(msg7210);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '8.1.4') {
      var msg814 = rowsN
        ? ('已填入 8.1.4 的用地规模、调蓄绿地面积与绿色雨水基础设施表 ' + rowsN + ' 项' +
          (res.miss && res.miss.length ? '（' + res.miss.join('、') + '）' : '') + '，控制项是否达标请人工确认')
        : ('这份文件没有可填的 8.1.4 内容' + (res.miss && res.miss.length ? '：' + res.miss.join('、') : ''));
      if (!(ctx && ctx.quiet)) toast(msg814);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '8.2.5') {
      var sc825 = res.scores || {};
      var msg825 = rowsN
        ? ('已填入 8.2.5 的海绵指标与统计表 ' + rowsN + ' 项' +
          (sc825.s1 != null || sc825.s4 != null
            ? '；自动判分：第 1 款 ' + (sc825.s1 != null ? sc825.s1 + ' 分' : '未判') + '，第 4 款 ' + (sc825.s4 != null ? sc825.s4 + ' 分' : '未判') + '；屋面 / 道路两款需人工判断'
            : '；屋面 / 道路两款需人工判断') + '，请核对')
        : ('这份文件没有可填的 8.2.5 内容' + (res.miss && res.miss.length ? '：' + res.miss.join('、') : ''));
      if (!(ctx && ctx.quiet)) toast(msg825);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (id === '9.2.1') {
      var msg921 = rowsN
        ? ('已填入 9.2.1 的供暖空调能耗表 ' + rowsN + ' 项' +
          (res.rate != null ? '，降低幅度 ' + t726Fmt(res.rate, 2) + '%，自动判分 ' + score921(res.rate) + ' 分' : '') +
          (res.miss && res.miss.length ? '（' + res.miss.join('、') + '）' : '') + '，请核对')
        : ('这份文件没有可填的 9.2.1 内容' + (res.miss && res.miss.length ? '：' + res.miss.join('、') : ''));
      if (!(ctx && ctx.quiet)) toast(msg921);
      return { n: rowsN, oN: 0, full: false, miss: res.miss };
    }
    if (!(ctx && ctx.quiet)) {
      toast(res.done.length
        ? ('已用《' + (name || '文件') + '》' +
          ((IMP_COL[id] && !(id === '7.2.4' && ctx && ctx.scope === 'load') || id === '7.1.1') && ctx && ctx.col ? ('填入类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][ctx.col - 5] + ' ') : (ctx && ctx.replace ? (id === '7.2.4' && ctx.scope === 'load' ? '覆盖供暖空调负荷表 ' : '覆盖') : '')) +
          '填入 ' + res.done.length + ' 项' +
          (res.warn ? '。⚠ ' + res.warn : '') + '，请核对')
        : '这份文件里没找到本条数据；可换一份，或用「从文件识别填入」编排多个文件');
    }
    return { n: (ctx && ctx.fillEmpty) ? rowsN : res.done.length, oN: 0, full: false };
  }
    scope.applyClauseImport = applyClauseImport;
  };
})();
