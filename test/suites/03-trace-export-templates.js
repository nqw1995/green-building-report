'use strict';
/* 识别溯源、导出检查、备份与模板管理（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, load50378Data, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 41. 字段级识别溯源：字段初值/来源类型/原文引用与页码/计算依据/人工修改状态/筛选/旧档兼容 */
  try {
    const c41 = await run(`(async function(){
      var T = window.__gbTest, out = {};
      function fake(list) { return { readDocs: function () { return Promise.resolve({ files: list }); } }; }
      var e1 = '1栋供暖空调系统能耗 28.5 kWh/(m2•a)\\n能耗约束值 30\\n建筑能耗降低幅度 10.0 %';
      var e2 = '2栋供暖空调系统能耗 40 kWh/(m2•a)\\n能耗约束值 50\\n建筑能耗降低幅度 20.0 %';
      function f(t, n, p) {
        var st = t.indexOf('建筑能耗降低幅度');
        return { ok: true, text: t, name: n, path: '/tmp/' + n, kind: 'pdf', pages: 2, pageStarts: [0, st] };
      }
      window.__gbTest.docNew();
      var s8 = window.__gbSt('7.2.8');
      s8.ev = {}; s8.s = []; s8.q = ''; s8.ql = ''; s8.tb728 = ['main']; s8.imp728 = {}; s8.g728 = 0;
      delete s8.recField; delete s8.recProv;
      await window.__gbDropMany('7.2.8', ['/e1', '/e2'], '', fake([f(e1, 'e1.txt'), f(e2, 'e2.txt')]));
      var rf = s8.recField || {}, recs = s8.recProv || [];
      var mainP = rf.m1_0 || {}, g1P = rf.g728_g1_pct || {}, s0 = rf['s:0'] || {};
      function recOf(bid) { for (var i = 0; i < recs.length; i++) if (recs[i] && recs[i].bid === bid) return recs[i]; return null; }
      var recM = recOf(mainP.b), recG = recOf(g1P.b);
      var qeM = (recM && mainP.q != null && recM.quotes) ? recM.quotes[mainP.q] : null;
      var qeG = (recG && g1P.q != null && recG.quotes) ? recG.quotes[g1P.q] : null;
      out.fields = {
        nRec: recs.length, nField: Object.keys(rf).length,
        main: { s: mainP.s, page: qeM && qeM.p, q: qeM && qeM.t, name: recM && recM.name, bid: mainP.b },
        g1: { s: g1P.s, page: qeG && qeG.p, q: qeG && qeG.t, name: recG && recG.name, bid: g1P.b, label: g1P.n },
        s0: { s: s0.s, by: s0.by || '', n: s0.n || '' },
        nameMain: (rf.t2_name || {}).n || '', nameG1: (rf.g728_g1_name || {}).n || '', nameG1s: (rf.g728_g1_name || {}).s || ''
      };
      function fld(k) { return rf[k] || null; }
      var docDeps = Object.keys(rf).filter(function(k){ return rf[k] && rf[k].s === 'doc' && rf[k].dep && rf[k].dep.length; });
      var calcDep = Object.keys(rf).filter(function(k){ return rf[k] && rf[k].s === 'calc' && rf[k].dep && rf[k].dep.length; });
      out.deps = { docDeps: docDeps.length, calcDep: calcDep.length };
      location.hash = '#/';
      await new Promise(function(r){ setTimeout(r, 120); });
      location.hash = '#/c/7/7.2.8';
      await new Promise(function(r){ setTimeout(r, 320); });
      var box = document.querySelector('.prov[data-prov="7.2.8"]');
      var rows = box ? box.querySelectorAll('.prov-frow') : [];
      var rowG1 = box ? box.querySelector('.prov-frow[data-prov-fk="g728_g1_pct"]') : null;
      var rowMainLab = box ? box.querySelector('.prov-frow[data-prov-fk="t2_name"] .prov-flabel') : null;
      out.ui1 = {
        hasBox: !!box,
        summary: box ? ((box.querySelector('summary') || {}).textContent || '') : '',
        rows: rows.length,
        btns: box ? box.querySelectorAll('.prov-fbtn').length : 0,
        g1src: rowG1 ? ((rowG1.querySelector('.prov-fsrc') || {}).textContent || '') : '',
        g1quote: rowG1 ? ((rowG1.querySelector('.prov-fquote') || {}).textContent || '') : '',
        g1batch: rowG1 ? ((rowG1.querySelector('.prov-fbatch') || {}).textContent || '') : '',
        mainLab: rowMainLab ? (rowMainLab.textContent || '') : '',
        g1changed: rowG1 ? /prov-fchanged/.test(rowG1.className) : null
      };
      s8.ev['g728_g1_pct'] = '12.0';
      T.touch();
      await new Promise(function(r){ setTimeout(r, 80); });
      var rowG1b = box ? box.querySelector('.prov-frow[data-prov-fk="g728_g1_pct"]') : null;
      var stat = box ? ((box.querySelector('.prov-fstat') || {}).textContent || '') : '';
      var modBtn = box ? box.querySelector('.prov-fbtn[data-prov-filter="mod"]') : null;
      out.ui2 = {
        changed: rowG1b ? /prov-fchanged/.test(rowG1b.className) : null,
        cur: rowG1b ? ((rowG1b.querySelector('.prov-fcv') || {}).textContent || '') : '',
        init: rowG1b ? ((rowG1b.querySelector('.prov-finit') || {}).textContent || '') : '',
        stat: stat, modTxt: modBtn ? modBtn.textContent : '',
        modAttr: rowG1b ? rowG1b.getAttribute('data-prov-fmod') : ''
      };
      if (modBtn) modBtn.click();
      var visMod = box ? Array.prototype.filter.call(box.querySelectorAll('.prov-frow'), function(tr){ return !tr.hidden; }) : [];
      out.ui3 = {
        btnOn: modBtn ? /on/.test(modBtn.className) : false,
        vis: visMod.length,
        allMod: visMod.every(function(tr){ return tr.getAttribute('data-prov-fmod') === '1'; }),
        g1Vis: rowG1b ? !rowG1b.hidden : false
      };
      var docBtn = box ? box.querySelector('.prov-fbtn[data-prov-filter="doc"]') : null;
      if (docBtn) docBtn.click();
      var visDoc = box ? Array.prototype.filter.call(box.querySelectorAll('.prov-frow'), function(tr){ return !tr.hidden; }) : [];
      out.ui4 = { docN: visDoc.length, allDoc: visDoc.every(function(tr){ return tr.getAttribute('data-prov-fgrp') === 'doc'; }) };
      var allBtn = box ? box.querySelector('.prov-fbtn[data-prov-filter="all"]') : null;
      if (allBtn) allBtn.click();

      /* 旧档清洗：缺 recField 正常；坏来源/负引用下标/超长依赖被清洗 */
      var fakeState = { c: { '7.2.8': {
        recProv: [{ bid: 'bx', time: 1, name: '旧文件.pdf', mode: 'local', page: 2, pages: 3, excerpt: '旧', basis: [], snapData: 'd', snapScore: 's', count: 1,
          quotes: [{ p: 2, t: '建筑能耗降低幅度 10.0 %' }] }],
        recField: {
          m1_0: { b: 'bx', v: '10.0', s: 'doc', q: 0, n: '建筑能耗降低幅度', by: '文件写明降低幅度', dep: ['m0_0'] },
          bad: { b: 'b', v: '1', s: 'hack', q: -3, n: 'x', by: 'y', dep: ['a','b','c','d','e','f','g','h','i','j'] }
        }
      } } };
      T.sanitizeState(fakeState);
      var sf = fakeState.c['7.2.8'].recField || {}, sr = (fakeState.c['7.2.8'].recProv || [])[0] || {};
      out.san = {
        oldOkay: sf.m1_0 && sf.m1_0.s === 'doc' && sf.m1_0.q === 0 && sf.m1_0.b === 'bx',
        bid: sr.bid, qLen: (sr.quotes || []).length,
        badS: sf.bad && sf.bad.s, badQ: sf.bad && sf.bad.q, badDep: sf.bad && sf.bad.dep ? sf.bad.dep.length : 0
      };
      var fakeLegacy = { c: { '7.2.8': { recProv: [{ bid: '', time: 1, name: '旧版.pdf', mode: 'local', page: 1, pages: 1, excerpt: '旧', basis: [], snapData: 'd', snapScore: 's', count: 1 }] } } };
      T.sanitizeState(fakeLegacy);
      out.legacyNoField = !fakeLegacy.c['7.2.8'].recField && (fakeLegacy.c['7.2.8'].recProv || []).length === 1;
      window.__gbClearIA('7.2.8');
      out.cleared = !s8.recField && !s8.recProv;

      /* 7.2.4 BESI：设计值/参照值标原文，提高比例标计算并带依赖字段 */
      window.__gbTest.docNew();
      var s724 = window.__gbSt('7.2.4');
      s724.ev = {}; s724.s = []; s724.q = ''; s724.ql = '';
      delete s724.recField; delete s724.recProv;
      var besiTxt = ['围护结构热工性能对比', '供暖供冷综合能耗降低幅度 10.5%', '体形系数 0.32 0.35',
        '屋顶传热系数 0.45 0.50', '外墙传热系数 0.60 0.80', '南向 0.40 2.2 0.45', '北向 0.38 2.0 0.40 0.42 2.4 0.45'].join('\\n');
      window.__gbApplyClauseImport('7.2.4', besiTxt, '围护结构计算书.pdf',
        { kind: 'pdf', pages: 2, pageStarts: [0, besiTxt.indexOf('屋顶传热系数')] },
        { replace: false, fillEmpty: true, col: 5, scope: 'thermal' });
      var rf724 = s724.recField || {};
      var kCalc = Object.keys(rf724).filter(function(k){ return rf724[k] && rf724[k].s === 'calc' && rf724[k].dep && rf724[k].dep.length; })[0] || '';
      var kDoc = Object.keys(rf724).filter(function(k){ return rf724[k] && rf724[k].s === 'doc'; })[0] || '';
      out.f724 = {
        n: Object.keys(rf724).length,
        calcKey: kCalc, calcDep: kCalc ? rf724[kCalc].dep.length : 0, calcBy: kCalc ? (rf724[kCalc].by || '') : '',
        docKey: kDoc, docBy: kDoc ? (rf724[kDoc].by || '') : '',
        scoreS: (rf724['s:0'] || {}).s || '', scoreBy: (rf724['s:0'] || {}).by || ''
      };
      return out;
    })()`);
    report('字段级溯源：记录字段初值/来源文件/原文页码与引用/计算依据与依赖，人工改动实时标出并可按来源筛选',
      !!(c41 && c41.fields && c41.fields.nRec === 2 && c41.fields.nField > 6 &&
        c41.fields.main && c41.fields.main.s === 'doc' && c41.fields.main.page === 2 &&
        /10\.0/.test(c41.fields.main.q || '') && c41.fields.main.name === 'e1.txt' && c41.fields.main.bid &&
        c41.fields.g1 && c41.fields.g1.s === 'doc' && c41.fields.g1.page === 2 &&
        /20\.0/.test(c41.fields.g1.q || '') && c41.fields.g1.name === 'e2.txt' &&
        /新增能耗表/.test(c41.fields.g1.label || '') && /楼栋/.test(c41.fields.nameG1 || '') &&
        c41.fields.nameMain === '楼栋' && c41.fields.nameG1s === 'doc' &&
        c41.fields.s0 && c41.fields.s0.s === 'calc' && /第 1 款|得分/.test(c41.fields.s0.by || '') &&
        c41.f724 && c41.f724.n > 6 && c41.f724.calcKey && c41.f724.calcDep >= 2 && /按设计值|提高|降低/.test(c41.f724.calcBy) &&
        c41.f724.docKey && /设计|参照|从计算书/.test(c41.f724.docBy) &&
        c41.f724.scoreS === 'calc' && /按识别内容自动计算/.test(c41.f724.scoreBy) &&
        c41.ui1 && c41.ui1.hasBox && /2 条记录/.test(c41.ui1.summary) && /个字段/.test(c41.ui1.summary) &&
        c41.ui1.rows > 6 && c41.ui1.btns === 4 && /原文识别/.test(c41.ui1.g1src) &&
        /20\.0/.test(c41.ui1.g1quote || '') && /e2\.txt/.test(c41.ui1.g1batch || '') && /原文第 2 页/.test(c41.ui1.g1batch || '') &&
        /楼栋/.test(c41.ui1.mainLab || '') && c41.ui1.g1changed === false &&
        c41.ui2 && c41.ui2.changed === true && c41.ui2.cur === '12.0' && /识别初值：20/.test(c41.ui2.init || '') &&
        /已修改/.test(c41.ui2.stat || '') && /已修改 1/.test(c41.ui2.modTxt || '') && c41.ui2.modAttr === '1' &&
        c41.ui3 && c41.ui3.btnOn && c41.ui3.vis === 1 && c41.ui3.allMod && c41.ui3.g1Vis &&
        c41.ui4 && c41.ui4.docN > 0 && c41.ui4.allDoc &&
        c41.san && c41.san.oldOkay && c41.san.bid === 'bx' && c41.san.qLen === 1 &&
        c41.san.badS === 'rule' && c41.san.badQ === undefined && c41.san.badDep === 8 &&
        c41.legacyNoField === true && c41.cleared === true),
      JSON.stringify(c41));
  } catch (e) { report('字段级识别溯源回归', false, String(e && e.message || e)); }

  /* 42. 高频条款字段级溯源：7.1.1 / 7.1.2 / 6.1.3 / 6.1.4 / 5.2.10 / 5.1.1 + 5.2.1 */
  try {
    const c42 = await run(`(function(){
      var out = {};
      function fields(id){
        var st = window.__gbSt(id), rf = st.recField || {}, recs = st.recProv || [], o = {};
        Object.keys(rf).forEach(function(k){
          var f = rf[k], qt = '';
          if (f.q != null) {
            for (var i = 0; i < recs.length; i++) {
              if (recs[i] && recs[i].bid === f.b && recs[i].quotes && recs[i].quotes[f.q]) { qt = String(recs[i].quotes[f.q].t || ''); break; }
            }
          }
          o[k] = { s:f.s, by:f.by || '', dep:f.dep || [], q:f.q, qt:qt, v:f.v };
        });
        return o;
      }
      function imp(id, txt, meta, opts){
        window.__gbTest.docNew();
        window.__gbApplyClauseImport(id, txt, id + '.txt', meta || { kind:'txt', pages:1, pageStarts:[0] }, opts || { replace:true });
        return fields(id);
      }
      out.c711 = imp('7.1.1', '围护结构热工性能对比\\n建筑热工气候分区 夏热冬暖\\n外墙传热系数 0.70 0.80\\n朝向：南向', null, { replace:true, col:5, scope:'' });
      out.v711 = window.__gbSt('7.1.1').v;
      out.c712 = imp('7.1.2', '计算冷负荷 800 kW，设计冷负荷 850 kW。采用多联机，按朝向分区。可分区控制，温控器控制。\\n设备编号\\t设备类型\\t台数\\t制冷量\\t制热量\\t部分负荷性能系数\\nCH-1\\t离心式冷水机组\\t2\\t1200\\t1300\\t6.2');
      out.c613 = imp('6.1.3', '本项目总停车数 100 辆，无障碍停车位 2 辆，充电桩停车位 10 个，采用地下停车库。');
      out.c614 = imp('6.1.4', '自行车停车位设计数量 120 个，规划条件中要求 100 个。');
      out.c5210 = imp('5.2.10', '工程地点 广州\\n主要功能空间面积 994.35 ㎡，换气次数达标面积 994.35 ㎡，通风达标比例 100%。\\n优化设计部位：平面布局');
      out.c511 = imp('5.1.1', '室内污染物检测报告\\n氨 甲醛 苯 TVOC 氡\\n客厅 0.05 0.03 0.04 0.15 20');
      out.c521 = fields('5.2.1');
      return out;
    })()`);
    const f = (id, k) => (c42 && c42[id] && c42[id][k]) || {};
    const depHas = (o, key) => Array.isArray(o.dep) && o.dep.indexOf(key) >= 0;
    const ok711 = f('c711','t4_7_5_1').s === 'doc' && /外墙传热系数/.test(f('c711','t4_7_5_1').by || '') && f('c711','t4_7_5_1').q != null &&
      f('c711','t4_7_8_1').s === 'doc' && /参照值/.test(f('c711','t4_7_8_1').by || '') &&
      f('c711','t4_7_9_1').s === 'calc' && depHas(f('c711','t4_7_9_1'), 't4_7_5_1') && depHas(f('c711','t4_7_9_1'), 't4_7_8_1') &&
      !f('c711','t4_2_5_1').v &&
      f('c711','m1_0').s === 'doc' && /夏热冬暖/.test(f('c711','m1_0').qt || '') &&
      f('c711','m2_1').s === 'doc' && /南向/.test(f('c711','m2_1').qt || '') &&
      !c42.v711 && !f('c711','v').s;
    const ok712 = f('c712','m12_0').s === 'doc' && /计算冷负荷/.test(f('c712','m12_0').by || '') && f('c712','m12_0').v === '800' &&
      f('c712','m12_1').s === 'doc' && /设计冷负荷/.test(f('c712','m12_1').by || '') && f('c712','m12_1').v === '850' &&
      f('c712','o8_0').s === 'doc' && f('c712','o2_0').s === 'doc' && f('c712','o4_0').s === 'doc' &&
      f('c712','n6').s === 'calc' && depHas(f('c712','n6'), 'o2_0') && depHas(f('c712','n6'), 'o4_0') &&
      f('c712','t15_1_0_1').s === 'doc' && /CH-1/.test(f('c712','t15_1_0_1').qt || '') &&
      f('c712','t15_1_3_1').s === 'doc' && /1200/.test(f('c712','t15_1_3_1').qt || '') &&
      !f('c712','t15_1_5_1').s && !f('c712','t15_1_6_1').s &&
      f('c712','m22_1').s === 'std' && /GB 50189-2015/.test(f('c712','m22_1').by || '') && /表 4\.2\.12/.test(f('c712','m22_1').by || '') &&
      /夏热冬暖/.test(f('c712','m22_1').by || '') && f('c712','m22_1').v === '4.5';
    const ok613 = f('c613','t8_0_1_1').s === 'doc' && /总停车数/.test(f('c613','t8_0_1_1').by || '') && f('c613','t8_0_1_1').v === '100' &&
      f('c613','t8_0_3_1_0').s === 'calc' && depHas(f('c613','t8_0_3_1_0'), 't8_0_1_1') && depHas(f('c613','t8_0_3_1_0'), 't8_0_2_1') &&
      f('c613','t8_1_2_1').s === 'doc' && /实际/.test(f('c613','t8_1_2_1').by || '') && f('c613','t8_1_2_1').v === '10' &&
      f('c613','t8_1_1_1').s === 'calc' && /30%/.test(f('c613','t8_1_1_1').by || '') && depHas(f('c613','t8_1_1_1'), 't8_0_2_1') && f('c613','t8_1_1_1').v === '30' &&
      f('c613','t8_1_3_1_1').s === 'calc' && depHas(f('c613','t8_1_3_1_1'), 't8_1_1_1') && depHas(f('c613','t8_1_3_1_1'), 't8_1_2_1') && f('c613','t8_1_3_1_1').v === '√' &&
      f('c613','o2_0').s === 'calc' && depHas(f('c613','o2_0'), 't8_1_2_1') &&
      f('c613','o4_1').s === 'doc' && /地下停车库/.test(f('c613','o4_1').by || '') &&
      f('c613','n10').s === 'calc' && /汇总/.test(f('c613','n10').by || '') && /10 辆/.test(f('c613','n10').v || '') && /30 辆/.test(f('c613','n10').v || '');
    const ok614 = f('c614','m4_0').s === 'doc' && /设计数量/.test(f('c614','m4_0').by || '') && /自行车/.test(f('c614','m4_0').qt || '') && f('c614','m4_0').v === '120' &&
      f('c614','m5_1').s === 'doc' && f('c614','m5_1').v === '120' &&
      f('c614','m5_0').s === 'doc' && /规划/.test(f('c614','m5_0').by || '') && f('c614','m5_0').v === '100' &&
      f('c614','n7').s === 'calc' && depHas(f('c614','n7'), 'm4_0') && depHas(f('c614','n7'), 'm5_0');
    const ok5210 = f('c5210','mc0_3').s === 'doc' && /广州/.test(f('c5210','mc0_3').by || '') && /夏热冬暖/.test(f('c5210','mc0_3').by || '') &&
      f('c5210','t8_0_1_1').s === 'doc' && /主要功能空间面积/.test(f('c5210','t8_0_1_1').by || '') && f('c5210','t8_0_1_1').v === '994.35' &&
      f('c5210','t8_0_2_1').s === 'doc' && /达标面积/.test(f('c5210','t8_0_2_1').by || '') &&
      f('c5210','t8_0_3_1').s === 'calc' && depHas(f('c5210','t8_0_3_1'), 't8_0_1_1') && depHas(f('c5210','t8_0_3_1'), 't8_0_2_1') &&
      f('c5210','mc6_1').s === 'doc' && /平面布局/.test(f('c5210','mc6_1').by || '');
    const ok511 = f('c511','t2_1_0_1').s === 'doc' && /房间名称/.test(f('c511','t2_1_0_1').by || '') && f('c511','t2_1_0_1').v === '客厅' &&
      f('c511','t2_1_1_1').s === 'doc' && /氨/.test(f('c511','t2_1_1_1').by || '') && f('c511','t2_1_1_1').v === '0.05' && /0\.05/.test(f('c511','t2_1_1_1').qt || '') &&
      f('c511','t2_1_2_1').s === 'doc' && /甲醛/.test(f('c511','t2_1_2_1').by || '') &&
      f('c511','t2_1_6_1').s === 'calc' && f('c511','t2_1_6_1').dep.length === 5 && depHas(f('c511','t2_1_6_1'), 't2_1_1_1') && f('c511','t2_1_6_1').v === '是';
    const ok521 = f('c521','t2_1_0_1').s === 'doc' && f('c521','t2_1_0_1').v === '客厅' &&
      f('c521','t2_1_1_1').s === 'doc' && /氨/.test(f('c521','t2_1_1_1').by || '') && f('c521','t2_1_1_1').v === '0.05' &&
      f('c521','t2_1_2_1_1').s === 'calc' && depHas(f('c521','t2_1_2_1_1'), 't2_1_1_1') && /20%/.test(f('c521','t2_1_2_1_1').by || '') && f('c521','t2_1_2_1_1').v === '√' &&
      f('c521','t2_1_4_1_1').s === 'calc' && depHas(f('c521','t2_1_4_1_1'), 't2_1_3_1');
    report('高频条款字段溯源：7.1.1/7.1.2/6.1.3/6.1.4/5.2.10/5.1.1/5.2.1 字段有原文、计算/规范依据与依赖，跨条与填「/」不伪造原文',
      ok711 && ok712 && ok613 && ok614 && ok5210 && ok511 && ok521,
      JSON.stringify({ ok711, ok712, ok613, ok614, ok5210, ok511, ok521, v711: c42 && c42.v711,
        s711: c42 && c42.c711 ? Object.keys(c42.c711).length : 0 }));
  } catch (e) { report('高频条款字段溯源回归', false, String(e && e.message || e)); }

  /* 43. 评分缺口规划已整体移除：首页卡片、模块脚本与计算代码不再存在 */
  try {
    const c43 = await run(`(async function(){
      var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
      window.__gbTest.docNew();
      location.hash = '#/';
      await wait(300);
      return {
        hasScript: !!document.querySelector('script[src="gap.js"]'),
        hasGBGap: typeof window.GBGap !== 'undefined',
        hasModel: typeof window.__gbTest.gapModel !== 'undefined',
        hasCard: !!document.getElementById('gapCard'),
        hasBody: !!document.getElementById('gapBody'),
        hasTarget: !!document.getElementById('gapTarget'),
        hasText: /评分缺口规划/.test((document.getElementById('view') || {}).textContent || '')
      };
    })()`);
    report('评分缺口规划已移除：无 gap.js 脚本、无 GBGap/gapModel、首页无卡片和残留入口',
      !!(c43 && !c43.hasScript && !c43.hasGBGap && !c43.hasModel && !c43.hasCard && !c43.hasBody && !c43.hasTarget && !c43.hasText),
      JSON.stringify(c43));
  } catch (e) { report('评分缺口规划移除回归', false, String(e && e.message || e)); }

  /* 44. 导出后校验 verifyDocx：zip 可重开、无 w:sdt/documentProtection、图片关系闭环、sectPr 与模板一致 */
  try {
    const eng = require('../../desktop/docx-engine.js');
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const tpl = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const outFile = path.join(PROFILE, 'verify-docx-report.docx');
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    const res = await eng.fillTemplate(tpl, [
      { t: 'text', l: 0, v: '导出后校验测试', ph: '点击填写' },
      { t: 'img', l: 80, data: 'data:image/png;base64,' + pngB64, ext: 'png', maxW: 12, maxH: 9.4 }
    ], outFile);
    const buf = fs.readFileSync(outFile);
    const v = await eng.verifyDocx(buf, { newMedia: [] });
    const zIn = await JSZip.loadAsync(fs.readFileSync(tpl));
    const zOut = await JSZip.loadAsync(buf);
    const tplXml = await zIn.file('word/document.xml').async('string');
    const outXml = await zOut.file('word/document.xml').async('string');
    const outSettings = zOut.file('word/settings.xml') ? await zOut.file('word/settings.xml').async('string') : '';
    const sectRe = /<w:sectPr\b[^>]*\/>|<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/g;
    const sectIn = tplXml.match(sectRe) || [], sectOut = outXml.match(sectRe) || [];
    const newMediaFiles = Object.keys(zOut.files).filter(function (n) { return /^word\/media\/image_gb_\d+\./.test(n) && !zOut.files[n].dir; });
    const outRels = await zOut.file('word/_rels/document.xml.rels').async('string');
    const newMediaRel = newMediaFiles.length === 1 && outRels.indexOf('media/' + newMediaFiles[0].split('/').pop()) >= 0;
    const good = !!res && res.images === 1 && newMediaFiles.length === 1 && newMediaRel &&
      v.ok === true && v.errors.length === 0 &&
      !srcRe(outXml, /<w:sdt(?=[\s>\/])/) && !srcRe(outSettings, /<w:documentProtection(?=[\s>\/])/) &&
      sectIn.length > 0 && JSON.stringify(sectIn) === JSON.stringify(sectOut) &&
      srcHas(outXml, "导出后校验测试");

    const badZip = await eng.verifyDocx(Buffer.from('not a docx'), {});
    const zb = new JSZip();
    zb.file('[Content_Types].xml', '<Types/>');
    zb.file('word/_rels/document.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/nope.png"/></Relationships>');
    zb.file('word/document.xml', '<w:document xmlns:w="x"><w:body><w:sdt/></w:body></w:document>');
    zb.file('word/settings.xml', '<w:settings xmlns:w="x"><w:documentProtection w:edit="forms"/></w:settings>');
    const badBuf = await zb.generateAsync({ type: 'nodebuffer' });
    const vBad = await eng.verifyDocx(badBuf, { newMedia: ['word/media/missing_new.png'] });
    const badText = (vBad.errors || []).join('|');
    const badCaught = vBad.ok === false && /zip/.test((badZip.errors || []).join('|')) &&
      srcHas(badText, "w:sdt") && srcHas(badText, "documentProtection") && srcHas(badText, "不存在的文件") &&
      srcHas(badText, "未写入 zip") && srcHas(badText, "缺少关系引用");

    report('导出后校验：zip 可重开、无 w:sdt/documentProtection、图片关系闭环、sectPr 与模板一致，坏文件能被拦截',
      !!(good && badCaught),
      JSON.stringify({ images: res && res.images, newMediaFiles: newMediaFiles, newMediaRel: newMediaRel, v: v,
        sectIn: sectIn.length, sectOut: sectOut.length, vBad: vBad, badZip: badZip }));
  } catch (e) { report('导出后校验回归', false, String(e && e.message || e)); }

  /* 45. 规则出处审计：sources.json 覆盖 27 条 IMP_RULES、条文说明截图 sha256 与 data.js 条文指纹一致，篡改能被拦截 */
  try {
    const auditMod = require('../audit-rules.js');
    const srcTxt = fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8');
    const a = auditMod.audit({ root: ROOT, sourcesPath: path.join(ROOT, 'sources.json') });
    const s = a.stats || {};
    const tmpPath = path.join(PROFILE, 'sources-tamper.json');
    const auditWith = function (mut) {
      const copy = JSON.parse(srcTxt);
      if (mut) mut(copy);
      fs.writeFileSync(tmpPath, JSON.stringify(copy), 'utf8');
      return auditMod.audit({ root: ROOT, sourcesPath: tmpPath });
    };
    const hasErr = function (r, re) { return (r.errors || []).some(function (x) { return re.test(x); }); };
    const tSha = auditWith(function (o) { o.rules[0].evidence[0].sha256 = '0'.repeat(64); });
    const tData = auditWith(function (o) { o.rules[0].dataSha256 = 'f'.repeat(64); });
    const tCover = auditWith(function (o) { o.rules = o.rules.filter(function (r) { return r.clause !== '7.2.6'; }); });
    const tDate = auditWith(function (o) { o.rules[1].reviewedAt = '2026-13-40'; o.rules[2].reviewedAt = '2099-01-01'; });
    const tOld = auditWith(function (o) { o.rules[3].reviewedAt = '2020-01-01'; });
    const tStd = auditWith(function (o) { o.rules[0].sources[0].std = 'GB 99999-2099'; });
    const tSym = auditWith(function (o) { o.rules[0].symbols = ['noSuchRuleFn']; });
    const tEv = auditWith(function (o) { o.rules[0].evidence[0].path = 'app/tx/c/5.2.1_1.webp'; });
    const okBase = a.errors.length === 0 && s.ruleCount === 30 && s.coverage === '30/30' &&
      s.evidence >= 30 && s.hashOk === s.evidence && s.dataOk === 30;
    const okNeg = hasErr(tSha, /指纹不一致/) && hasErr(tData, /dataSha256/) && hasErr(tCover, /未登记出处/) &&
      hasErr(tDate, /不是合法日期/) && hasErr(tDate, /晚于今天/) &&
      tOld.errors.length === 0 && tOld.warnings.some(function (w) { return /超过 365 天/.test(w); }) &&
      hasErr(tStd, /未登记的标准/) && hasErr(tSym, /找不到定义/) && hasErr(tEv, /没有 data\.js 该条登记的条文说明截图/);
    report('规则出处审计：sources.json 覆盖 IMP_RULES 30/30、条文说明截图 sha256 与 data.js 条文指纹一致，改指纹/漏条文/坏日期/未登记标准/符号失效都能拦截',
      !!(okBase && okNeg),
      JSON.stringify({ base: a.errors, stats: s, sha: tSha.errors.slice(0, 1), data: tData.errors.slice(0, 1), cover: tCover.errors.slice(0, 1),
        date: tDate.errors, oldWarn: tOld.warnings, std: tStd.errors.slice(0, 1), sym: tSym.errors.slice(0, 1), ev: tEv.errors.slice(0, 1) }));
  } catch (e) { report('规则出处审计回归', false, String(e && e.message || e)); }

  /* 46. 5.2.10 住宅厨房通风开口：GB 55038-2025 第 6.3.3 条（≥地面面积 10% 且 ≥0.60㎡），不满足判否并提示阳台核对 */
  try {
    const c46 = await run(`(function(){
      function imp(txt){
        window.__gbTest.docNew();
        window.__gbApplyClauseImport('5.2.10', txt, 'h5210.txt', { kind:'txt', pages:1, pageStarts:[0] }, { replace:true });
        var st = window.__gbSt('5.2.10'), ev = st.ev || {}, rf = st.recField || {}, rows = {};
        Object.keys(ev).forEach(function(k){
          var m = k.match(/^t3_([A-Za-z0-9]+)_(\\d+)_1$/);
          if (!m) return;
          (rows[m[1]] = rows[m[1]] || {})[m[2]] = String(ev[k]);
        });
        var list = Object.keys(rows).map(function(r){
          var o = rows[r], f = rf['t3_' + r + '_4_1'] || {};
          return { t: o['0'] || '', area: o['1'] || '', open: o['2'] || '', ratio: o['3'] || '', ok: o['4'] || '', by: f.by || '' };
        });
        var li = window.__gbTest.lastImp() || {};
        return { rows: list, note: li.note || '', done: li.done || [],
          sumRatio: String((st.ev || {})['t3_0_3_1'] || ''), sumOk: String((st.ev || {})['t3_0_4_1'] || '') };
      }
      var out = {};
      out.a = imp('住宅建筑 自然通风\\n工程地点 广州\\n主卧 C1215 平开窗 1.80 1.80 12.00 15.00%\\n厨房 C0915 平开窗 0.90 0.90 6.00 15.00%\\n次卧 C1210 平开窗 1.20 1.10 10.00 11.00%');
      out.b = imp('住宅建筑 自然通风\\n工程地点 上海\\n厨房 C0915 平开窗 0.85 0.85 10.00 8.50%\\n起居室 C1515 平开窗 1.80 1.80 20.00 9.00%');
      out.c = imp('住宅建筑 自然通风\\n工程地点 上海\\n厨房 C0915 平开窗 0.55 0.55 5.00 11.00%');
      out.d = imp('住宅建筑 自然通风\\n工程地点 广州\\n厨房 C0915 平开窗 0.90 0.90 6.00 15.00%\\n阳台 SL0915 推拉门 1.00 1.00 4.00 25.00%');
      out.e = imp('住宅建筑 自然通风\\n工程地点 广州\\n85-1\\n主卧 C1215 平开窗 1.80 1.80 12.00 15.00%\\n85-2\\n主卧 C1215 平开窗 1.20 1.10 12.00 8.00%');
      out.f = imp('住宅建筑 自然通风\\n主卧 C1215 平开窗 1.80 1.80 12.00 15.00%\\n厨房 C0915 平开窗 0.90 0.90 6.00 15.00%');
      out.g = imp('住宅建筑\\n通风开口面积与地板面积比为 15%');
      return out;
    })()`);
    const rowsOf = (o, name) => ((o && o.rows) || []).filter(r => r.t.indexOf(name) >= 0);
    const a = (c46 && c46.a) || {}, b = (c46 && c46.b) || {}, c = (c46 && c46.c) || {}, d = (c46 && c46.d) || {};
    const e = (c46 && c46.e) || {}, f = (c46 && c46.f) || {}, g = (c46 && c46.g) || {};
    const aKit = rowsOf(a, '厨房')[0] || {}, aBed = rowsOf(a, '主卧')[0] || {}, aBed2 = rowsOf(a, '次卧')[0] || {};
    const bKit = rowsOf(b, '厨房')[0] || {}, bLiv = rowsOf(b, '起居室')[0] || {};
    const cKit = rowsOf(c, '厨房')[0] || {};
    const dKit = rowsOf(d, '厨房')[0] || {};
    const eRows = rowsOf(e, '主卧'), fBed = rowsOf(f, '主卧')[0] || {}, fKit = rowsOf(f, '厨房')[0] || {};
    const aAll = [a.note].concat(a.done || []).join('|');
    const dAll = [d.note].concat(d.done || []).join('|');
    const fAll = [f.note].concat(f.done || []).join('|');
    const ok46 = aKit.ok === '是' && /GB 55038-2025/.test(aKit.by) && /第6\.3\.3条/.test(aKit.by) &&
      aBed.ok === '是' && aBed2.ok === '否' && !/GB 55038-2025/.test(aBed.by) &&
      bKit.ok === '否' && /10%/.test(bKit.by) && bLiv.ok === '是' &&
      cKit.ok === '否' && /0\.60/.test(cKit.by) &&
      dKit.ok === '是' && /GB 55038-2025/.test(dAll) && /阳台/.test(dAll) && /人工核对/.test(dAll) &&
      !/阳台/.test(aAll) &&
      eRows.length === 2 && eRows[0].t === '85-1 主卧' && eRows[1].t === '85-2 主卧' &&
      eRows[0].ok === '是' && eRows[1].ok === '否' &&
      fBed.ok === '' && fKit.ok === '是' && srcHas(fAll, "气候分区未识别") &&
      g.sumRatio === '15%' && g.sumOk === '';
    report('5.2.10 厨房通风开口、按户型+房间去重、未知气候不默认5%判达标',
      !!ok46, JSON.stringify(c46));
  } catch (e) { report('5.2.10 厨房通风开口与去重/未知气候回归', false, String(e && e.message || e)); }

  /* 47. 条文说明引用标准：sources.json referencedStandards 登记与审计；规范更新卡片只出现在 7.2.5 / 7.2.10 条文说明页 */
  try {
    const auditMod2 = require('../audit-rules.js');
    const srcTxt2 = fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8');
    const a2 = auditMod2.audit({ root: ROOT, sourcesPath: path.join(ROOT, 'sources.json') });
    const s2 = a2.stats || {};
    const tmpPath2 = path.join(PROFILE, 'sources-ref-tamper.json');
    const auditWith2 = function (mut) {
      const copy = JSON.parse(srcTxt2);
      if (mut) mut(copy);
      fs.writeFileSync(tmpPath2, JSON.stringify(copy), 'utf8');
      return auditMod2.audit({ root: ROOT, sourcesPath: tmpPath2 });
    };
    const hasErr2 = function (r, re) { return (r.errors || []).some(function (x) { return re.test(x); }); };
    const rBadStatus = auditWith2(function (o) { o.referencedStandards['GB 19577-2024'].status = 'outdated'; });
    const rNoTarget = auditWith2(function (o) { o.referencedStandards['GB 29540-2013'].replacedBy = ['GB 29540-2099']; });
    const rNoRepl = auditWith2(function (o) { delete o.referencedStandards['GB 29540-2013'].replacedBy; });
    const rBadClause = auditWith2(function (o) { o.referencedStandards['GB 25502-2024'].clauses = ['9.9.9']; });
    const rFuture = auditWith2(function (o) { o.referencedStandards['GB 21455-2019'].checkedAt = '2099-01-01'; });
    const rDup = auditWith2(function (o) { o.referencedStandards['GB 50189-2015'] = { name: 'x', status: 'current', clauses: ['7.1.2'], checkedAt: '2026-12-17' }; });
    const rNoYear = auditWith2(function (o) { o.referencedStandards['GB 21455'] = o.referencedStandards['GB 21455-2019']; delete o.referencedStandards['GB 21455-2019']; });
    const rBadDate = auditWith2(function (o) { o.referencedStandards['GB 19577-2024'].effectiveDate = '2025-13-40'; });
    const okRef = a2.errors.length === 0 && s2.refStdCount === 21 && s2.refStdCurrent === 13 && s2.refStdReplaced === 7 && s2.refStdUpcoming === 1;
    const okRefNeg = hasErr2(rBadStatus, /status 只能是/) && hasErr2(rNoTarget, /replacedBy 指向未登记/) && hasErr2(rNoRepl, /必须写 replacedBy/) &&
      hasErr2(rBadClause, /clauses 里的条文在 app\/data\.js 中不存在/) && hasErr2(rFuture, /checkedAt 晚于今天/) &&
      hasErr2(rDup, /二选一/) && hasErr2(rNoYear, /编号格式不合法/) && hasErr2(rBadDate, /effectiveDate 不是合法日期/);

    const ui47 = await run(`(function(){
      var o = {};
      o.e418 = window.__gbTest.expHtml('4.1.8');
      o.e512 = window.__gbTest.expHtml('5.1.2');
      o.e513 = window.__gbTest.expHtml('5.1.3');
      o.e525 = window.__gbTest.expHtml('5.2.5');
      o.e614 = window.__gbTest.expHtml('6.1.4');
      o.e712 = window.__gbTest.expHtml('7.1.2');
      o.e725 = window.__gbTest.expHtml('7.2.5');
      o.e727 = window.__gbTest.expHtml('7.2.7');
      o.e7210 = window.__gbTest.expHtml('7.2.10');
      o.e7212 = window.__gbTest.expHtml('7.2.12');
      o.e827 = window.__gbTest.expHtml('8.2.7');
      o.e711 = window.__gbTest.expHtml('7.1.1');
      o.e5211 = window.__gbTest.expHtml('5.2.11');
      o.e328 = window.__gbTest.expHtml('3.2.8');
      return o;
    })()`);
    const e418 = (ui47 && ui47.e418) || '', e512 = (ui47 && ui47.e512) || '', e513 = (ui47 && ui47.e513) || '',
      e525 = (ui47 && ui47.e525) || '', e614 = (ui47 && ui47.e614) || '', e727 = (ui47 && ui47.e727) || '',
      e7212 = (ui47 && ui47.e7212) || '', e827 = (ui47 && ui47.e827) || '';
    const e712 = (ui47 && ui47.e712) || '', e725 = (ui47 && ui47.e725) || '', e7210 = (ui47 && ui47.e7210) || '', e711 = (ui47 && ui47.e711) || '', e5211 = (ui47 && ui47.e5211) || '', e328 = (ui47 && ui47.e328) || '';
    const ok328Exp = /3\.2\.8/.test(e328) && /第1款，当对绿色建筑进行星级评价时/.test(e328) &&
      /表3\.2\.8对星级绿色建筑提出了更高的技术要求/.test(e328) && /tx\/c\/3\.2\.8_1\.webp/.test(e328) &&
      /class="tx-pg"/.test(e328) && /基本规定/.test(e328) && /返回首页表 1/.test(e328) &&
      !/本标准未单列本条条文说明|暂无截图|文字版|OCR/.test(e328);
    const updFiles47 = ['gb50189-scop.png'].map(function (n) {
      const fp = path.join(ROOT, 'app', 'assets', 'updates', n);
      return fs.existsSync(fp) && fs.statSync(fp).size > 20000;
    });
    const okNewCards = /class="up-card"/.test(e418) && /GB 2894-2025/.test(e418) && /GB 2894-2008/.test(e418) && /2026-03-01/.test(e418) &&
      /class="up-card"/.test(e512) && /GB 55038-2025/.test(e512) && /GB 50368-2005/.test(e512) && /2025-05-01/.test(e512) &&
      /class="up-card"/.test(e513) && /GB 2894-2025/.test(e513) && /GB 7231/.test(e513) && /第 8 章/.test(e513) &&
      /class="up-card"/.test(e525) && /GB 2894-2025/.test(e525) && /GB 55020-2021/.test(e525) && /8\.1\.9/.test(e525) &&
      /class="up-card"/.test(e614) && /GB 17761-2024/.test(e614) && /GB 17761-2018/.test(e614) && /2025-09-01/.test(e614) &&
      /class="up-card"/.test(e727) && /GB 20052-2024/.test(e727) && /2025-02-01/.test(e727) && /2 级/.test(e727) &&
      /class="up-card"/.test(e7212) && /GB 55038-2025/.test(e7212) && /GB 55020-2021/.test(e7212) && /3\.4\.3/.test(e7212) && /60%/.test(e7212) &&
      /class="up-card"/.test(e827) && /GB\/T 35626-2017/.test(e827) && /不存在 GB\/T 35626-2023/.test(e827) && /20251813-T-469/.test(e827);
    const iCard712 = e712.indexOf('class="up-card"'), iArtEnd712 = e712.indexOf('</article>'), iRule712 = e712.indexOf('exp-rule');
    const card712 = iCard712 >= 0 ? e712.slice(iCard712, iRule712 > iCard712 ? iRule712 : e712.length) : '';
    const okCard = /class="up-card"/.test(e712) && /GB 50189-2015/.test(card712) && /SCOP/.test(card712) && /表 4\.2\.12/.test(card712) &&
      /名义制冷量加权/.test(card712) && /assets\/updates\/gb50189-scop\.png/.test(card712) &&
      !/GB 55015-2021/.test(card712) && !/IPLV|\bCOP\b|APF/.test(card712) && !/gb55015-iplv/.test(card712) &&
      iCard712 > iArtEnd712 && iCard712 > 0 && iRule712 > iCard712 && updFiles47.every(Boolean) &&
      /class="up-card"/.test(e725) && /7\.2\.5/.test(e725) && /GB 19577-2024/.test(e725) && /GB 29540-2013/.test(e725) && /GB 21455-2019/.test(e725) &&
      /class="up-card"/.test(e7210) && /GB 25502-2024/.test(e7210) && /GB 25501-2019/.test(e7210) && /GB 38448-2025/.test(e7210) &&
      /assets\/updates\/gb25502-p1\.png/.test(e7210) &&
      !/up-card/.test(e711);
    const okTxShotOnly = /tx\/c\/5\.2\.11_1\.webp/.test(e5211) && /class="tx-pg"/.test(e5211) &&
      !/文字版|OCR|data-txtab|tx-text|tx-tools/.test(e5211);
    report('条文说明引用标准登记：referencedStandards 21 项（现行 13/已代替 7/未实施 1），状态/日期/条文号/replacedBy 写错能拦截；规范更新卡片在 4.1.8、5.1.2、5.1.3、5.2.5、6.1.4、7.1.2、7.2.5、7.2.7、7.2.10、7.2.12、8.2.7 条文说明页出现（7.1.2 位于条文说明与技术细则之间，只带 SCOP 截图；8.2.7 标明 2017 版现行、无 2023 版）；技术细则只保留原书截图；3.2.8 条文说明与细则可查看',
      !!(okRef && okRefNeg && okNewCards && okCard && okTxShotOnly && ok328Exp),
      JSON.stringify({ stats: s2, errs: { st: rBadStatus.errors.slice(0, 1), tgt: rNoTarget.errors.slice(0, 1), nr: rNoRepl.errors.slice(0, 1), cl: rBadClause.errors.slice(0, 1), ft: rFuture.errors.slice(0, 1), dup: rDup.errors.slice(0, 1), ny: rNoYear.errors.slice(0, 2), dt: rBadDate.errors.slice(0, 1) }, okNewCards: okNewCards, okCard: okCard, updFiles47: updFiles47, pos712: [iCard712, iArtEnd712, iRule712], txShot: okTxShotOnly, ok328Exp: ok328Exp, len: [e418.length, e512.length, e513.length, e525.length, e614.length, e712.length, e725.length, e727.length, e7210.length, e7212.length, e827.length, e711.length, e5211.length, e328.length] }));

    /* 47b. 全部条文说明按 2024 版标准原书分段，重点检查 4.1.1、末尾 9.2.10 与公式/表格条文 */
    const pv = await run(`(function(){
      var D = window.GB_DATA;
      function ex(id){ var c = D.clauses.find(function(x){ return x.id === id; }); return c ? c.ex : null; }
      function pg(id){ var c = D.clauses.find(function(x){ return x.id === id; }); return c ? c.pg : null; }
      var badQ = 0, badRet = 0, badScripts = 0;
      function scanEx(list){ (list || []).forEach(function(p){
        if (/PM2\.5|PM10|CO2|(?:^|[^A-Za-z])m3/.test(p)) badScripts++;
      }); }
      /* 文本损坏防御：数字后直接粘虚词/名词（% 或括号被吃掉）、括号不成对 */
      var badGlue = 0, badBracket = 0;
      var GLUE = /\\d(指|且|因此|建筑供暖|负荷|故|所以)/;
      function strictPlain(p){ return String(p || '').replace(/<[^>]+>/g, ''); }
      function brOk(t){
        var s = t.replace(/（\\d+）/g, '').replace(/（[a-zA-Z]）/g, '').replace(/[①②③④⑤⑥⑦⑧⑨⑩]/g, '')
          .replace(/([：；。、\\n])[1-9]）/g, '$1');
        var d = 0, ok = true;
        for (var i = 0; i < s.length; i++) {
          var ch = s.charAt(i);
          if (ch === '（') d++;
          else if (ch === '）') { d--; if (d < 0) { ok = false; break; } }
        }
        return ok && d === 0;
      }
      D.clauses.forEach(function(c){
        c.ex.forEach(function(p){ var t = strictPlain(p); if (GLUE.test(t)) badGlue++; if (!brOk(t)) badBracket++; });
      });
      D.clauses.forEach(function(c){
        c.ex.forEach(function(p){ if (p.indexOf('?') >= 0) badQ++; });
        if (!c.ex.length) badRet++;
        scanEx(c.ex);
      });
      if (D.meta && D.meta.c328) scanEx(D.meta.c328.ex);
      return {
        p411: ex('4.1.1'), p729: (ex('7.2.9') || []).length, p7210: (ex('7.2.10') || []).length,
        p717: (ex('7.2.17') || []).length, p9210: (ex('9.2.10') || []).length,
        pgs: [pg('7.2.9'), pg('7.2.10'), pg('7.2.18')], badQ: badQ, badRet: badRet, badScripts: badScripts,
        badGlue: badGlue, badBracket: badBracket,
        txt: {
          i511: (ex('5.1.1') || []).join(''), i623: (ex('6.2.3') || []).join(''),
          i6211: (ex('6.2.11') || []).join(''), i724: (ex('7.2.4') || []).join(''),
          i613: (ex('6.1.3') || []).join('')
        },
        h427: window.__gbTest.expHtml('4.2.7'),
        h7217: window.__gbTest.expHtml('7.2.17'),
        h7218: window.__gbTest.expHtml('7.2.18'),
        h822: window.__gbTest.expHtml('8.2.2'),
        h826: window.__gbTest.expHtml('8.2.6'),
        h827: window.__gbTest.expHtml('8.2.7'),
        h519: window.__gbTest.expHtml('5.1.9'),
        h521: window.__gbTest.expHtml('5.2.1'),
        h627: window.__gbTest.expHtml('6.2.7'),
        h328: window.__gbTest.expHtml('3.2.8'),
        h529: window.__gbTest.expHtml('5.2.9'),
        h5211: window.__gbTest.expHtml('5.2.11'),
        h729: window.__gbTest.expHtml('7.2.9'),
        h927: window.__gbTest.expHtml('9.2.7'),
        h924: window.__gbTest.expHtml('9.2.4')
      };
    })()`);
    const p411 = (pv && pv.p411) || [];
    const okParas = p411.length === 4 && /本条在本标准2014年版第4\.1\.2条基础上发展而来/.test(p411[1] || '') &&
      /本条对绿色建筑的场地安全提出要求/.test(p411[1] || '') && /确保符合各项安全标准/.test(p411[1] || '') &&
      /^场地的防洪设计应符合/.test(p411[2] || '') && /^本条的评价方法为/.test(p411[3] || '') &&
      pv.p729 === 6 && pv.p7210 === 5 && pv.p717 === 8 && pv.p9210 === 5 &&
      pv.pgs.join(',') === '134,135,144' && pv.badQ === 0 && pv.badRet === 0;
    const okTable = /<table class="exp-table">/.test(pv.h427 || '') &&
      /表1 部分常见的耐腐蚀、抗老化、耐久性能好的部品部件及要求/.test(pv.h427 || '') &&
      (String(pv.h427 || '').match(/<tr>/g) || []).length === 6 &&
      !/表1 部分常见的耐腐蚀[^<]*：门窗——/.test(pv.h427 || '');
    const okMoreTables =
      /新增表3 常见可再循环建筑材料/.test(pv.h7217 || '') && /rowspan="6"/.test(pv.h7217 || '') && (String(pv.h7217 || '').match(/<tr>/g) || []).length === 12 &&
      /新增表4 绿色建材应用比例计算表/.test(pv.h7218 || '') && /rowspan="12"/.test(pv.h7218 || '') && (String(pv.h7218 || '').match(/<tr>/g) || []).length === 36 &&
      /表4 年径流总量控制率对应的设计控制雨量/.test(pv.h822 || '') && /colspan="2"/.test(pv.h822 || '') && /exp-table-notes/.test(pv.h822 || '') && (String(pv.h822 || '').match(/<tr>/g) || []).length === 33 &&
      /表5 各类声环境功能区的环境噪声等效声级限值\[dB（A）\]/.test(pv.h826 || '') && /4a类/.test(pv.h826 || '') && (String(pv.h826 || '').match(/<tr>/g) || []).length === 8 &&
      /新增表5 城市环境亮度的区域划分/.test(pv.h827 || '') && /城市中心区、商业区/.test(pv.h827 || '') && (String(pv.h827 || '').match(/<tr>/g) || []).length === 3 &&
      /300m²～400m²/.test(pv.h519 || '') && !/300m2/.test(pv.h519 || '') &&
      /PM₂\.₅和PM₁₀/.test(pv.h521 || '') && /PM₁₀、PM₂\.₅、CO₂/.test(pv.h627 || '') &&
      /PM₂\.₅/.test(pv.h328 || '') && pv.badScripts === 0 &&
      /<figure class="exp-figure">/.test(pv.h529 || '') && /src="tx\/c\/5\.2\.9_fig1\.png"/.test(pv.h529 || '') &&
      /新增图1 自然通风或复合通风建筑室内舒适温度范围/.test(pv.h529 || '') &&
      /新增表2 室内平均气流速度对应的室内舒适温度上限值提高幅度/.test(pv.h529 || '') &&
      /0\.3&lt;va≤0\.6/.test(pv.h529 || '') && (String(pv.h529 || '').match(/<tr>/g) || []).length === 2 &&
      (pv.h529 || '').indexOf('exp-figure') < (pv.h529 || '').indexOf('exp-table-wrap');
    report('条文说明按 2024 版标准原书分段：4.1.1 为 4 段且第 2 段不再拆错/合并，9.2.10 完整 5 段，7.2.9/7.2.10/7.2.17 分段及页码一致，无残留 OCR 问号；4.2.7、7.2.17、7.2.18、8.2.2、8.2.6、8.2.7 表格以真正表格渲染；PM₂.₅/PM₁₀/CO₂/m³/m² 上下标统一',
      okParas && okTable && okMoreTables, JSON.stringify({ p411: p411.length, p729: pv.p729, p7210: pv.p7210, p717: pv.p717, p9210: pv.p9210, pgs: pv.pgs, badQ: pv.badQ, badRet: pv.badRet, badScripts: pv.badScripts, table: okTable, more: okMoreTables }));
    const okFormula =
      /<span class="fml-body"><i>S<\/i><sub>z<\/sub> = <i>S<\/i><sub>z0<\/sub> × <i>η<\/i><\/span>/.test(pv.h5211 || '') &&
      /<span class="fml-no">\(1\)<\/span>/.test(pv.h5211 || '') &&
      !/Ssz|<i>S<\/i><sub>z<\/sub> × <i>η<\/i>/.test(pv.h5211 || '') &&
      /<span class="frac">/.test(pv.h729 || '') && /<i>E<\/i><sub>rd,i<\/sub>/.test(pv.h729 || '') &&
      /<span class="fml-no">（新增 1）<\/span>/.test(pv.h729 || '') && !/Ea,i/.test(pv.h729 || '') &&
      /<span class="fml-no">（新增 2）<\/span>/.test(pv.h7218 || '') && /<span class="fml-no">（新增 3）<\/span>/.test(pv.h7218 || '') &&
      /<span class="frac">/.test(pv.h927 || '') && /<i>R<\/i><sub>C<\/sub>/.test(pv.h927 || '') &&
      /<span class="fml-no">\(4\)<\/span>/.test(pv.h927 || '') && !/Rc =/.test(pv.h927 || '') &&
      /绿容率 = ［∑/.test(pv.h924 || '') &&
      !/&lt;(?:i|sub|sup)&gt;/.test((pv.h5211 || '') + (pv.h729 || '') + (pv.h7218 || '') + (pv.h927 || ''));
    report('公式条文按规范上下标、独立公式行与编号右对齐渲染（5.2.11、7.2.9、7.2.18、9.2.4、9.2.7）',
      okFormula, JSON.stringify({ f5211: /<span class="fml-body">/.test(pv.h5211 || ''), frac729: /<span class="frac">/.test(pv.h729 || ''), frac927: /<span class="frac">/.test(pv.h927 || ''), rawTag: /&lt;(?:i|sub|sup)&gt;/.test((pv.h5211 || '') + (pv.h729 || '')) }));
    const tx = (pv && pv.txt) || {};
    const okTextDamage =
      /房间总数的5%，且每个单体建筑不少于3间/.test(tx.i511 || '') &&
      /不低于10%（指配建到位的电动汽车充电桩）/.test(tx.i623 || '') &&
      /达到100%，因此对与用水人数/.test(tx.i6211 || '') &&
      /每提升5%，建筑供暖空调负荷/.test(tx.i724 || '') && /2%～3%，因此对第2款/.test(tx.i724 || '') &&
      /不少于总停车数1%的无障碍机动车停车位/.test(tx.i613 || '') && /不少于总停车数2%的无障碍机动车停车位/.test(tx.i613 || '') &&
      pv.badGlue === 0 && pv.badBracket === 0;
    report('条文说明无数字粘连（% / 括号被吃掉）且括号全部成对：5.1.1、6.2.3、6.2.11、7.2.4、6.1.3 已按标准原文补全',
      okTextDamage, JSON.stringify({ badGlue: pv.badGlue, badBracket: pv.badBracket, i623: (tx.i623 || '').indexOf('10%（指') >= 0 }));
  } catch (e) { report('条文说明引用标准登记回归', false, String(e && e.message || e)); }

  /* 48. 深圳绿色专篇（设计阶段）：项目概况识别、基本规定自动取值、评价要点→技术措施、模板填充、导出 IPC */
  try {
    const tplPath = path.join(ROOT, 'desktop', 'assets', 'shenzhen-zhuangpian.docx');
    const szEng = require('../../desktop/shenzhen-engine.js');
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const descTxt = '项目名称：测试项目A\n项目地址：深圳市南山区科技园1号\n建设现状：新建建筑\n投资类型：政府投资\n' +
      '建筑类型：公共建筑\n项目用地面积：1.2万㎡\n总建筑面积：36000㎡\n其中地上建筑面积：30000㎡\n地下建筑面积：6000㎡\n' +
      '地上16层，地下2层，建筑高度58.5m，地下深度9.6m\n绿色建筑建设目标：二星级\n外窗气密性能8级\n平均日生活用水量3.5';
    const szApp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var loc = T.szExtractDesc(${JSON.stringify(descTxt)});
      var n = T.szApplyDesc(loc);
      var proj0 = T.szData().project || {};
      var proj0Type = Object.keys(proj0).length ? proj0.type : 'EMPTY';
      T.szApplyDesc({ type: '住宅建筑' });
      T.szZ().areaTotal = '';
      var s724 = window.__gbSt('7.2.4'); s724.ev = s724.ev || {}; s724.ev.t1_1_9_1 = '12'; s724.ev.t1_2_9_1 = '10';
      s724.tb724 = ['main']; s724.ev.t3_3_2_2 = '15.2';
      var s527 = window.__gbSt('5.2.7'); s527.ev = s527.ev || {}; s527.ev.t3_1_4_1 = '52'; s527.ev.t3_2_4_1 = '50'; s527.ev.t3_3_4_1 = '58';
      s527.mt = s527.mt || {}; s527.mt[0] = true;
      s527.att = [['02 建筑设计/施工图', '建筑设计总说明', '建施-1-01']];
      var s728 = window.__gbSt('7.2.8'); s728.ev = s728.ev || {};
      s728.ev.t2_name = '1栋'; s728.ev.t2_0_3_1 = '60'; s728.ev.t2_1_3_1 = '25'; s728.ev.t2_2_3_1 = '85'; s728.ev.m1_0 = '20';
      s728.ev.g728_g1_name = '2栋'; s728.ev.g728_g1_pct = '13.3'; s728.ev.g728_g1_2_3_1 = '75';
      s728.tb728 = ['main', 'g1'];
      var nar728 = T.szNarrative('7.2.8');
      var s7218 = window.__gbSt('7.2.18'); s7218.ev = s7218.ev || {}; s7218.ev.m5_0 = '60';
      var s927 = window.__gbSt('9.2.7'); s927.ev = s927.ev || {}; s927.ev.m4_0 = '25.3';
      var s7210 = window.__gbSt('7.2.10'); s7210.ev = s7210.ev || {};
      [['坐便器','2级'],['淋浴器','1级'],['洗面器水嘴','1级'],['厨房水嘴','1级'],['小便器','1级']].forEach(function (r, i) {
        s7210.ev['t10_' + i + '_0_1'] = r[0]; s7210.ev['t10_' + i + '_4_1'] = r[1];
      });
      var s521 = window.__gbSt('5.2.1'); s521.ev = s521.ev || {};
      s521.ev.t2_1_0_1 = '卧室'; s521.ev.t2_1_1_1 = '0.1'; s521.ev.t2_1_3_1 = '0.05'; s521.ev.t2_1_5_1 = '0.02';
      s521.ev.t2_1_7_1 = '0.5'; s521.ev.t2_1_9_1 = '250'; s521.ev.t3_1_0_1 = '卧室';
      s521.ev.t3_1_1_1 = '20'; s521.ev.t3_1_2_1 = '40';
      var nar521 = T.szNarrative('5.2.1');
      var ev521save = Object.assign({}, s521.ev);
      s521.ev.t2_1_1_1 = '0.3';
      var nar521Over = T.szNarrative('5.2.1');
      s521.ev = Object.assign({}, ev521save, { t3_1_1_1: '30' });
      var nar521PMOver = T.szNarrative('5.2.1');
      s521.ev = ev521save;
      var d = T.szData();
      T.szApplyDesc({ type: '公共建筑' });
      var s527p = window.__gbSt('5.2.7'); s527p.ev = s527p.ev || {};
      s527p.ev.t3_4_4_1 = '≥30dB'; s527p.ev.t3_5_4_1 = '高于国标3dB'; s527p.ev.t3_6_4_1 = '高于国标3dB'; s527p.ev.t3_7_4_1 = '≤65dB';
      var pubNar = T.szNarrative('5.2.7');
      var pubData = T.szData();
      T.szApplyDesc({ type: '住宅建筑' });
      var s724s = window.__gbSt('7.2.4'), ev724save = Object.assign({}, s724s.ev || {});
      s724s.ev = Object.assign({}, ev724save, { t3_3_2_2: '' });
      var nar724envOnly = T.szNarrative('7.2.4');
      s724s.ev = Object.assign({}, ev724save, { t1_1_9_1: '', t1_2_9_1: '' });
      s724s.tb724 = ['main', 'g1'];
      var nar724loadOnly = T.szNarrative('7.2.4');
      s724s.ev = Object.assign({}, ev724save, { t3_H_0_1: '1栋', g724_g1_3_2_2: '20', g724_g1_name: '2栋' });
      var nar724multi = T.szNarrative('7.2.4');
      s724s.tb724 = ['main']; s724s.ev = ev724save;
      return { loc: loc, n: n, z: T.szZ(), proj0Type: proj0Type, proj: d.project, basic: d.basic, pollutantRow: d.pollutantRow,
        chapters: d.chapters, clauses: d.clauses, basicMeasures: d.basicMeasures,
        nar724: T.szNarrative('7.2.4'), nar724envOnly: nar724envOnly, nar724loadOnly: nar724loadOnly, nar724multi: nar724multi, nar527: T.szNarrative('5.2.7'),
        nar728: nar728, nar7210: T.szNarrative('7.2.10'), nar521: nar521, nar521Over: nar521Over, nar521PMOver: nar521PMOver,
        nar411: T.szNarrative('4.1.1'), nar616: T.szNarrative('6.1.6'), nar751: T.szNarrative('7.1.5'),
        pubNar: pubNar, pubBasic3: (pubData.basicMeasures && pubData.basicMeasures['3'] && pubData.basicMeasures['3'].measure) || '',
        mats527: (d.clauses['5.2.7'] && d.clauses['5.2.7'].materials) || [],
        auto: T.szAutoBasic() };
    })()`);
    const locOk = szApp && szApp.loc && szApp.loc.landArea === '12000' && szApp.loc.areaTotal === '36000' &&
      szApp.loc.areaAbove === '30000' && szApp.loc.areaBelow === '6000' && szApp.loc.floorsAbove === '16' &&
      szApp.loc.floorsBelow === '2' && szApp.loc.height === '58.5' && szApp.loc.depth === '9.6' &&
      szApp.loc.greenTarget === '二星级' && szApp.loc.airTight === '8' && szApp.loc.dailyWater === '3.5';
    const projOk = szApp && szApp.n >= 15 && szApp.proj && Object.keys(szApp.proj).length === 0 && szApp.proj0Type === 'EMPTY';
    const b = (szApp && szApp.basic) || {};
    const basicOk = b.envelopeImprove === '10' && b.loadReduce === '15.2' && b.wallAir === '52' &&
      b.slabAir === '50' && b.slabImpact === '58' && b.carbon === '25.3' && b.greenMat === '60' &&
      b.energyIdx === '85' && b.waterGrade === '2' && b.airTight === '8' && b.dailyWater === '3.5';
    const pollOk = Array.isArray(szApp && szApp.pollutantRow) && szApp.pollutantRow.join('|') === '卧室|0.1|0.05|0.02|0.5|250|0.02';
    const narOk = szApp && /围护结构热工性能提高比例为10%/.test(szApp.nar724 || '') &&
      /建筑供暖空调负荷降低比例为15\.2%/.test(szApp.nar724 || '') && !/体形系数/.test(szApp.nar724 || '') &&
      /围护结构热工性能提高比例为10%/.test(szApp.nar724envOnly || '') &&
      !/负荷降低|15\.2/.test(szApp.nar724envOnly || '') &&
      /建筑供暖空调负荷降低比例为15\.2%/.test(szApp.nar724loadOnly || '') &&
      !/围护结构热工/.test(szApp.nar724loadOnly || '') &&
      /1栋建筑供暖空调负荷降低比例为15\.2%；2栋建筑供暖空调负荷降低比例为20%/.test(szApp.nar724multi || '') &&
      /1栋供暖空调系统能耗为60kWh\/\(m2·a\)；照明系统能耗为25kWh\/\(m2·a\)；单位面积全年总能耗为85kWh\/\(m2·a\)；建筑能耗降低幅度为20%/.test(szApp.nar728 || '') &&
      /2栋单位面积全年总能耗为75kWh\/\(m2·a\)；建筑能耗降低幅度为13\.3%/.test(szApp.nar728 || '') &&
      ((szApp.nar728 || '').match(/建筑能耗降低幅度/g) || []).length === 2 &&
      /52dB/.test(szApp.nar527 || '') && /50dB/.test(szApp.nar527 || '') && /58dB/.test(szApp.nar527 || '') &&
      !/项目情况/.test(szApp.nar527 || '') &&
      /外围护结构空气声隔声性能为≥30dB/.test(szApp.pubNar || '') &&
      /隔墙两侧房间之间空气声隔声性能为高于国标3dB/.test(szApp.pubNar || '') &&
      /楼板上下房间之间空气声隔声性能为高于国标3dB/.test(szApp.pubNar || '') &&
      /楼板撞击声隔声性能为≤65dB/.test(szApp.pubNar || '') &&
      /住宅建筑卧室分户墙/.test(szApp.pubNar || '') === false &&
      szApp.pubBasic3 === '' &&
      /采用坐便器、淋浴器、洗面器水嘴、厨房水嘴、小便器节水器具/.test(szApp.nar7210 || '') &&
      /淋浴器、洗面器水嘴、厨房水嘴、小便器采用1级/.test(szApp.nar7210 || '') &&
      /坐便器采用2级/.test(szApp.nar7210 || '') &&
      /用水效率等级达到2级/.test(szApp.nar7210 || '') === false &&
      /最不利房间（卧室）主要空气污染物浓度为氨 0\.1mg\/m³、甲醛 0\.05mg\/m³、苯 0\.02mg\/m³、TVOC 0\.5mg\/m³、氡 250Bq\/m³/.test(szApp.nar521 || '') &&
      /较GB\/T 18883规定限值降低10%以上，满足标准5\.2\.1条第1款降低10%的要求/.test(szApp.nar521 || '') &&
      /PM2\.5年均浓度为20μg\/m³、PM10年均浓度为40μg\/m³/.test(szApp.nar521 || '') &&
      /均满足标准5\.2\.1条第2款限值要求/.test(szApp.nar521 || '') &&
      /其中氨超过GB\/T 18883规定限值，不满足标准5\.2\.1条第1款要求/.test(szApp.nar521Over || '') &&
      /其中PM2\.5超过标准限值，不满足标准5\.2\.1条第2款要求/.test(szApp.nar521PMOver || '') &&
      /场地选址避开/.test(szApp.nar411 || '') && !/以上皆无/.test(szApp.nar411 || '') &&
      /设置信息网络系统/.test(szApp.nar616 || '') && !/^(是|否)。?$/.test(szApp.nar616 || '') &&
      /独立分项计量/.test(szApp.nar751 || '') &&
      Array.isArray(szApp.mats527) && szApp.mats527.some(function (x) { return /设计图纸（建筑设计总说明 建施-1-01）/.test(x); });
    const bmOk = szApp && szApp.basicMeasures && szApp.basicMeasures['2'] && /15\.2/.test(szApp.basicMeasures['2'].measure || '') &&
      szApp.basicMeasures['3'] && /52/.test(szApp.basicMeasures['3'].measure || '') && szApp.basicMeasures['11'];
    report('深圳专篇：建筑说明本机提取项目概况、只填空不覆盖、5.2.1 最不利房间/5.2.7 隔声/7.2.4 负荷等自动取数、参考示例专篇写法生成技术措施与证明材料',
      !!(locOk && projOk && basicOk && pollOk && narOk && bmOk),
      JSON.stringify({ locOk, projOk, basicOk, pollOk, narOk, bmOk, loc: szApp && szApp.loc, basic: b, poll: szApp && szApp.pollutantRow,
        nar724: szApp && szApp.nar724, nar724envOnly: szApp && szApp.nar724envOnly, nar724loadOnly: szApp && szApp.nar724loadOnly, nar724multi: szApp && szApp.nar724multi, nar728: szApp && szApp.nar728, nar527: szApp && szApp.nar527, nar7210: szApp && szApp.nar7210, nar521: szApp && szApp.nar521, nar521Over: szApp && szApp.nar521Over, nar521PMOver: szApp && szApp.nar521PMOver, mats527: szApp && szApp.mats527,
        pubNar: szApp && szApp.pubNar, pubBasic3: szApp && szApp.pubBasic3 }));

    /* 给模板填充准备一份与前端输出同构的数据 */
    const clausesData = {};
    if (szApp && szApp.nar527) clausesData['5.2.7'] = { measure: szApp.nar527, materials: (szApp.mats527 || []).concat(['隔声性能分析报告']) };
    if (szApp && szApp.nar724) clausesData['7.2.4'] = { measure: szApp.nar724, materials: ['节能计算书'] };
    clausesData['4.1.1'] = { measure: '场地选址安全，无危险源。', materials: ['场地地形图'] };
    const engData = {
      project: szApp.proj, basic: szApp.basic,
      summary: { q: 75.5, finalStar: 2, allCtl: true, ctlN: 0, ctlPending: 0 }, hasData: true,
      chapters: szApp.chapters,
      scores: { '4.2.1': 10, '7.2.4': 10, '7.2.10': 7, '9.2.2': 10 },
      clauses: clausesData, basicMeasures: szApp.basicMeasures, pollutantRow: szApp.pollutantRow
    };
    const tplBuf = fs.readFileSync(tplPath);
    const engRes = await szEng.fillBuffer(tplBuf, engData);
    const outZip = await JSZip.loadAsync(engRes.buf);
    const outXml = await outZip.file('word/document.xml').async('string');
    const tplZip = await JSZip.loadAsync(tplBuf);
    const tplXml = await tplZip.file('word/document.xml').async('string');
    const txtOf = (seg) => {
      let o = '';
      for (const m of seg.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) o += m[1];
      return o.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    };
    const paras = [...outXml.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => txtOf(m[0]));
    const tplParas = [...tplXml.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => txtOf(m[0]));
    const frontRe = /^\s*[1-9]\.\s*(项目名称|项目地址|建设现状|投资类型|建筑类型|项目用地面积|项目建筑面积|建筑层数|绿色建筑建设目标)/;
    const frontKeep = tplParas.every((x, i) => !frontRe.test(x) || paras[i] === x);
    const tpls = [...tplXml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
    const tbls = [...outXml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
    const untouched = [0].concat(Array.from({ length: 27 }, (_, i) => i + 1), Array.from({ length: 10 }, (_, i) => i + 36));
    const keepOk = tpls.length === tbls.length && untouched.every(i => tpls[i] === tbls[i]);
    const pjOk = frontKeep && paras.some(x => /总得分/.test(x) && x.includes('75.5')) &&
      !paras.some(x => x.includes('1.项目名称：测试项目A')) &&
      !paras.some(x => /^\s*2\.\s*项目地址[：:]\s*深圳市/.test(x)) &&
      parapBasicOk(paras);
    function parapBasicOk(list) {
      return list.some(x => x.includes('技术措施说明') && /15\.2/.test(x)) &&
        list.some(x => x.includes('技术措施说明') && /52/.test(x)) &&
        list.some(x => x.includes('技术措施说明') && x.includes('场地选址安全'));
    }
    const selfTxt = txtOf(tbls[28] || ''), pollTxt = txtOf(tbls[29] || ''), score4 = txtOf(tbls[30] || '');
    const pollGrid = szEng._test.tableGrid(tbls[29] || '');
    const pollLastRow = pollGrid[pollGrid.length - 1] || [];
    const tblOk = srcHas(selfTxt, "75.5") && srcHas(selfTxt, "60") && /二星级/.test(paras.join('')) &&
      srcHas(pollTxt, "0.1") && srcHas(pollTxt, "0.02") && srcHas(score4, "4.2.1") &&
      JSON.stringify(pollLastRow) === JSON.stringify(['卧室', '0.1', '0.05', '0.02', '0.5', '250', '0.02']);
    const tickCnt = (srcMatch(outXml, /☑/g) || []).length;
    const stOk = engRes.stats && engRes.stats.selfEval === true && engRes.stats.scoreTables === 6 &&
      engRes.stats.pollutantTable === true && engRes.stats.clausesFilled >= 3 && engRes.stats.proofsTicked >= 2 &&
      engRes.stats.project === 1 && engRes.stats.basic >= 10 && engRes.stats.basicMeasures >= 2 && tickCnt >= 3;
    const detailOk = paras.some(x => /☑设计图纸（建筑设计总说明 建施-1-01）/.test(x)) &&
      !paras.some(x => /☑设计图纸（图纸名称、图号）/.test(x) && /52dB/.test(paras.join('')));
    report('深圳专篇模板填充：项目概况 1~9、自评表/6 张评分表/污染物表、基本规定、条文技术措施与证明材料勾选（附图名图号）；节能/增量/装配式/超低能耗原样保留',
      !!(keepOk && pjOk && tblOk && stOk && detailOk),
      JSON.stringify({ keepOk, pjOk, tblOk, stOk, detailOk, stats: engRes.stats, tickCnt, tplTables: tpls.length, outTables: tbls.length,
        proofSample: paras.filter(x => x.indexOf('证明材料') === 0).slice(0, 8) }));

    /* 导出按钮 + 顶栏入口 + IPC 数据形状 */
    let szCaptured = null;
    mocks.szExportMock = async (payload) => {
      szCaptured = payload;
      const r2 = await szEng.fillBuffer(tplBuf, payload.data || {});
      return { ok: true, path: path.join(PROFILE, '绿色专篇.docx'), stats: r2.stats };
    };
    const ui48 = await run(`(function(){
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      var menu = document.getElementById('exportMenu');
      var items = menu ? Array.prototype.map.call(menu.querySelectorAll('[data-export]'), function (x) { return x.getAttribute('data-export'); }) : [];
      var oldTop = !!document.getElementById('btnShenzhen') || !!document.getElementById('btnReview');
      var btn = document.getElementById('btnReport');
      if (btn) btn.click();
      var opened = menu && !menu.hidden;
      var item = menu && menu.querySelector('[data-export="shenzhen"]');
      if (item) item.click();
      var card = document.getElementById('szCard');
      var heroCards = document.querySelectorAll('#view .hero > .card');
      var scoreRight = heroCards.length === 2 && heroCards[1].contains(document.getElementById('bigQ'));
      var szInputs = Array.prototype.map.call(document.querySelectorAll('#view [data-sz]'), function (x) { return x.getAttribute('data-sz'); });
      var hasBizhuan = !!document.querySelector('h2') && Array.prototype.some.call(document.querySelectorAll('#view h2'), function (h) { return /深圳专篇补充资料/.test(h.textContent || ''); });
      var beforeScene = false;
      var cardNow = document.getElementById('szCard');
      var sceneHd = Array.prototype.filter.call(document.querySelectorAll('#view .card-hd h2'), function (h) { return /二、项目效果图/.test(h.textContent || ''); })[0];
      if (cardNow && sceneHd) beforeScene = !!(cardNow.compareDocumentPosition(sceneHd) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { oldTop: oldTop, items: items, hasBtn: !!btn, opened: !!opened, closed: menu && menu.hidden, hasCard: !!card,
        scoreRight: scoreRight, hasSzInputs: szInputs.length > 0, szInputs: szInputs, hasBizhuan: hasBizhuan, beforeScene: beforeScene,
        hasDescBtn: !!document.getElementById('btnSzDesc') };
    })()`);
    await new Promise(r => setTimeout(r, 1200));
    mocks.szExportMock = null;
    const capOk = szCaptured && szCaptured.data && szCaptured.data.project &&
      Object.keys(szCaptured.data.project).length === 0 && /绿色专篇/.test(szCaptured.fileName || '') &&
      Array.isArray(szCaptured.data.pollutantRow) && szCaptured.data.pollutantRow.length === 7;
    report('深圳专篇导出入口：首页补充资料卡只保留 4 个手填字段且位于效果图前、无上传识别按钮，总得分卡在右，导出入口仍在顶栏菜单，项目概况留空，选择后调用 export-shenzhen IPC',
      !!(ui48 && !ui48.oldTop && ui48.hasBtn && ui48.opened && ui48.closed && ui48.hasCard && ui48.scoreRight && ui48.hasSzInputs && ui48.hasBizhuan && ui48.beforeScene &&
        ui48.szInputs.join(',') === 'areaAbove,areaBelow,areaTotal,dailyWater' && !ui48.hasDescBtn &&
        ui48.items && ui48.items.indexOf('self') >= 0 && ui48.items.indexOf('shenzhen') >= 0 && ui48.items.indexOf('review') >= 0 && ui48.items.indexOf('all') >= 0 && capOk),
      JSON.stringify({ ui48, capOk, keys: szCaptured && szCaptured.data ? Object.keys(szCaptured.data) : null }));
  } catch (e) { report('深圳绿色专篇（设计阶段）回归', false, String(e && e.stack || e)); }

  /* 49. 国家绿色建筑施工图审查报告：封面、2.1 自评得分、3.1~3.6 得分标题和条文表、导出入口 */
  try {
    const rvTplPath = path.join(ROOT, 'desktop', 'assets', 'green-review-report.docx');
    const rvEng = require('../../desktop/review-engine.js');
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const rvApp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var Z = T.szZ(); Z.areaAbove = '30000'; Z.areaBelow = '6000'; Z.areaTotal = '';
      T.rvSetProj({ name: '测试项目A', builder: '测试建设单位', partners: ['测试设计研究院', '测试咨询公司'].join(String.fromCharCode(10)), reviewUnit: '测试审图公司',
        type: '公共建筑', level: '二星级' });
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      function setQ(id, val) { var st = window.__gbSt(id); st.q = val; st.ql = 'q'; }
      setQ('4.2.2', 15); setQ('5.2.1', 12); setQ('7.2.4', 10); setQ('9.2.2', 22);
      var tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z5ZkAAAAASUVORK5CYII=';
      var list = T.docList(), activeI = 0;
      for (var di = 0; di < list.length; di++) if (list[di].active) activeI = list[di].i;
      T.imageTo(activeI, 1, tinyPng, '项目效果图.png');
      var d = T.rvData();
      var pList = document.querySelector('.mf-list[data-mf="partners"]');
      var pField = pList && pList.closest('.field');
      var ruAfterPartners = !!(pField && pField.nextElementSibling && pField.nextElementSibling.querySelector('[data-p="reviewUnit"]'));
      return { d: d, totals: T.totals(), hasApi: typeof window.GBApi.exportReview === 'function',
        tinyPng: tinyPng,
        hasCard: !!document.getElementById('rvCard'), hasRvInputs: document.querySelectorAll('[data-rv]').length,
        hasTop: !!document.getElementById('btnReview'),
        hasBtn: !!document.getElementById('btnReviewExport'),
        hasReviewUnit: !!document.querySelector('#view [data-p="reviewUnit"]'), ruAfterPartners: ruAfterPartners };
    })()`);
    const rvD = rvApp && rvApp.d || {};
    const rvPartnerExp = ['测试设计研究院', '测试咨询公司'].join('\n');
    const rvDataOk = !!(rvApp && rvApp.hasApi && rvD.effectImage === rvApp.tinyPng && rvD.cover &&
      rvD.cover.name === '测试项目A' && rvD.cover.builder === '测试建设单位' &&
      rvD.cover.partners === rvPartnerExp && !('designUnit' in rvD.cover) && !('consultUnit' in rvD.cover) &&
      rvD.cover.reviewUnit === '测试审图公司' && rvD.cover.star === 2 &&
      rvD.project && rvD.project.typeKey === 'p' && rvD.project.areaText === '地上30000m2，地下6000m2' &&
      rvD.summary && rvD.summary.base === 400 && rvD.summary.q === 45.9 && rvD.summary.bonus === 22 &&
      rvD.chapters && rvD.chapters['4'] === 15 && rvD.chapters['5'] === 12 && rvD.chapters['6'] === 0 &&
      rvD.chapters['7'] === 10 && rvD.chapters['8'] === 0 && rvD.chapters['9'] === 22 &&
      rvD.clauses && rvD.clauses['4.1.1'] && rvD.clauses['4.1.1'].kind === 'control' && rvD.clauses['4.1.1'].status === 'y' &&
      rvD.clauses['4.2.2'] && rvD.clauses['4.2.2'].score === 15 && rvD.clauses['6.2.10'].kind === 'preNo' &&
      rvD.clauses['9.2.8'].kind === 'preNo' && rvD.clauses['9.2.2'].kind === 'bonus' && rvD.clauses['9.2.2'].score === 22);
    report('审查报告：读取当前项目生成封面/2.1 得分/各章得分/条文状态与分值，加分项和“/”不参评项正确区分',
      rvDataOk, JSON.stringify({ cover: rvD.cover, project: rvD.project, summary: rvD.summary, chapters: rvD.chapters,
        cl: rvD.clauses && { c411: rvD.clauses['4.1.1'], c422: rvD.clauses['4.2.2'], c6210: rvD.clauses['6.2.10'], c928: rvD.clauses['9.2.8'], c922: rvD.clauses['9.2.2'] } }));

    const rvTpl = fs.readFileSync(rvTplPath);
    /* 模板填充只验证盖章/勾选机制；星级数据口径本身由 rvD.cover.star===2 及 58b/58c 验证 */
    const rvDForTpl = Object.assign({}, rvD, { cover: Object.assign({}, rvD.cover, { star: 2 }) });
    const rvRes = await rvEng.fillBuffer(rvTpl, rvDForTpl);
    const rvZip = await JSZip.loadAsync(rvRes.buf);
    const rvXml = await rvZip.file('word/document.xml').async('string');
    const rvTxtOf = (seg) => {
      let o = '';
      for (const m of seg.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) o += m[1];
      return o.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    };
    const rvParas = [...rvXml.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => rvTxtOf(m[0]));
    const rvAll = rvParas.join('\n');
    const rvTbls = [...rvXml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
    const rvRowsOf = (tbl) => [...tbl.matchAll(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g)].map(rm =>
      [...rm[0].matchAll(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g)].map(cm => rvTxtOf(cm[0]).replace(/\s+/g, ' ').trim()));
    const rvCoverRows = rvRowsOf(rvTbls[0]), rvSumRows = rvRowsOf(rvTbls[1]);
    const rvCoverRowRaws = rvTbls[0].match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
    const rvCoverRow2Raw = rvCoverRowRaws[2] || '';
    const rvR31 = rvRowsOf(rvTbls[3]), rvR33 = rvRowsOf(rvTbls[5]), rvR34 = rvRowsOf(rvTbls[6]), rvR36 = rvRowsOf(rvTbls[8]);
    const rvFindRow = (rows, id) => rows.find(r => r[1] === id) || [];
    const r41 = rvFindRow(rvR31, '4.1.1'), r421 = rvFindRow(rvR31, '4.2.1'), r422 = rvFindRow(rvR31, '4.2.2');
    const r6210 = rvFindRow(rvR33, '6.2.10'), r928 = rvFindRow(rvR36, '9.2.8'), r922 = rvFindRow(rvR36, '9.2.2');
    const rvCoverOk = rvTxtOf(rvTbls[0]).includes('测试项目A') &&
      rvCoverRows.length === 5 && !rvCoverRows.some(r => /设计单位名称|咨询单位名称/.test(r.join(''))) &&
      rvCoverRows.some(r => /参与单位名称/.test(r.join('')) && r.join('').includes('测试设计研究院') && r.join('').includes('测试咨询公司')) &&
      rvCoverRow2Raw.includes('<w:br/>') && rvCoverRow2Raw.includes('<w:vAlign w:val="top"/>') &&
      srcHas(rvCoverRow2Raw, "<w:top w:w=\"100\" w:type=\"dxa\"/>") &&
      rvTxtOf(rvTbls[0]).includes('测试审图公司') &&
      rvCoverRows.some(r => /申报星级/.test(r.join('')) && r.join('').includes('□一星☑二星□三星')) &&
      rvTxtOf(rvTbls[1]).includes('测试建设单位') && rvTxtOf(rvTbls[1]).includes('地上30000m2，地下6000m2') &&
      rvTxtOf(rvTbls[1]).includes('☑居建') === false && rvTxtOf(rvTbls[1]).includes('☑公建') &&
      rvTxtOf(rvTbls[1]).includes('☑设计预评价□竣工评价') && rvTxtOf(rvTbls[1]).includes('□一星级☑二星级□三星级');
    const rvSumOk = rvSumRows[9] && rvSumRows[9].join('|').includes('400|15|12|0|10|0') &&
      rvSumRows[10] && rvSumRows[10].join('|').includes('加分项') && rvSumRows[10].slice(-1)[0] === '22' &&
      rvSumRows[12] && rvSumRows[12].slice(-1)[0] === '45.9';
    const rvHeadOk = (srcMatch(rvAll, /自评实际得分（Q[1-5A](?:实)?）：/g) || []).length === 6 &&
      rvParas.some(x => x.includes('自评实际得分（Q1实）：15 总分：100')) &&
      rvParas.some(x => x.includes('自评实际得分（QA）：22 总分：100'));
    const rvClauseOk = r41.length >= 8 && r41[5] === '满足' && r41[6] === '满足' &&
      r421.length >= 8 && r421[5] === '0' && r421[6] === '0' &&
      r422.length >= 9 && r422[6] === '15' && r422[7] === '15' &&
      r6210.length >= 9 && r6210[6] === '/' && r6210[7] === '/' &&
      r928.length >= 9 && r928[6] === '/' && r928[7] === '/' &&
      r922.length >= 8 && r922[5] === '22' && r922[6] === '22';
    const rvStaleOk = !rvAll.includes('深圳市第三十六高级中学') && !rvAll.includes('深圳市宝安区建筑工务署') && !rvAll.includes('74.7');
    const rvStatsOk = rvRes.stats && rvRes.stats.cover >= 1 && rvRes.stats.summary === 1 && rvRes.stats.chapterHeadings === 6 &&
      rvRes.stats.clauseTables === 6 && rvRes.stats.controls >= 40 && rvRes.stats.preNo >= 5 && rvRes.stats.scoreRows >= 1 &&
      rvRes.stats.effectImage === true;
    const rvMedia = Object.keys(rvZip.files).filter(n => /^word\/media\/review_effect_/.test(n));
    const rvDateI = rvXml.indexOf(rvD.dateLabel || '');
    const rvDatePict = rvDateI >= 0 ? rvXml.lastIndexOf('<w:pict>', rvDateI) : -1;
    const rvDateBrk = rvDateI >= 0 ? rvXml.indexOf('<w:br w:type="page"/>', rvDateI) : -1;
    const rvDateOk = rvDateI >= 0 && rvDatePict >= 0 && rvDateBrk >= 0 && rvDateI - rvDatePict < 8000 &&
      rvDateBrk - rvDateI < 2000 &&
      rvXml.slice(rvDatePict, rvDateI).includes('position-horizontal:center');
    const rvRels = await rvZip.file('word/_rels/document.xml.rels').async('string');
    const rvCt = await rvZip.file('[Content_Types].xml').async('string');
    const rvVerifyOk = (await require('../../desktop/docx-engine').verifyDocx(rvRes.buf, { newMedia: rvMedia })).ok === true;
    const rvEmbed = rvMedia.length === 1 && rvMedia[0].endsWith('.png') &&
      /<w:drawing[\s\S]*?r:embed="rId\d+"/.test(rvTbls[2]) && /<wp:extent\b/.test(rvTbls[2]) &&
      rvRels.includes('Target="media/review_effect_') && srcHas(rvCt, "Extension=\"png\"") && rvVerifyOk;
    const rvNoImgRes = await rvEng.fillBuffer(rvTpl, Object.assign({}, rvD, { effectImage: '' }));
    const rvNoImgResOk = rvNoImgRes && rvNoImgRes.stats && rvNoImgRes.stats.effectImage === false &&
      !Object.keys((await JSZip.loadAsync(rvNoImgRes.buf)).files).some(n => /review_effect_/.test(n));
    report('审查报告模板填充：封面单位/星级、2.1 得分表、3.1~3.6 章标题与条文自评/审查结论，第1张项目效果图写入 2.2，无图时留空且无残留示例数据',
      !!(rvDataOk && rvCoverOk && rvSumOk && rvHeadOk && rvClauseOk && rvStaleOk && rvStatsOk && rvEmbed && rvNoImgResOk && rvDateOk),
      JSON.stringify({ rvCoverOk, rvSumOk, rvHeadOk, rvClauseOk, rvStaleOk, rvStatsOk, rvEmbed, rvNoImgResOk, rvDateOk, stats: rvRes.stats,
        media: rvMedia, rows: { r41, r421, r422, r6210, r928, r922 }, sum10: rvSumRows[10], sum13: rvSumRows[12], q1: rvParas.filter(x => x.includes('Q1实')) }));

    let rvCaptured = null;
    mocks.rvExportMock = async (payload) => {
      rvCaptured = payload;
      const r2 = await rvEng.fillBuffer(rvTpl, payload.data || {});
      return { ok: true, path: path.join(PROFILE, '绿色建筑施工图审查报告.docx'), stats: r2.stats };
    };
    const rvUi = await run(`(function(){
      var hasOldTop = !!document.getElementById('btnReview');
      var hasCard = !!document.getElementById('rvCard');
      var hasRvInputs = document.querySelectorAll('[data-rv]').length;
      var pList = document.querySelector('.mf-list[data-mf="partners"]');
      var pField = pList && pList.closest('.field');
      var ruAfterPartners = !!(pField && pField.nextElementSibling && pField.nextElementSibling.querySelector('[data-p="reviewUnit"]'));
      var menu = document.getElementById('exportMenu');
      var T = window.__gbTest;
      var gi = T.calcGradeInfo(T.totals());
      if (gi && gi.valid) T.rvSetProj({ level: gi.label });
      var btn = document.getElementById('btnReport');
      if (btn) btn.click();
      var item = menu && menu.querySelector('[data-export="review"]');
      if (item) item.click();
      return { hasOldTop: hasOldTop, hasCard: hasCard, hasRvInputs: hasRvInputs,
        hasReviewUnit: !!document.querySelector('#view [data-p="reviewUnit"]'), ruAfterPartners: ruAfterPartners,
        hasBtn: !!btn, hasItem: !!item, closed: menu && menu.hidden };
    })()`);
    await new Promise(r => setTimeout(r, 1000));
    mocks.rvExportMock = null;
    const rvCapPartners = (rvCaptured && rvCaptured.data && rvCaptured.data.cover && rvCaptured.data.cover.partners) || '';
    const rvCapOk = rvCaptured && rvCaptured.data && rvCaptured.data.cover &&
      rvCaptured.data.cover.name === '测试项目A' &&
      rvCapPartners.split('\n').indexOf('测试设计研究院') >= 0 && rvCapPartners.split('\n').indexOf('测试咨询公司') >= 0 &&
      rvCaptured.data.clauses && rvCaptured.data.clauses['4.2.2'].score === 15 &&
      typeof rvCaptured.data.effectImage === 'string' && rvCaptured.data.effectImage.indexOf('data:image/png;base64,') === 0 &&
      /绿色建筑施工图审查报告\.docx$/.test(rvCaptured.fileName || '');
    report('审查报告导出入口：审查报告卡片与单独单位字段已移除，审图单位位于项目基本信息参与单位下方，菜单选择后仍可导出',
      !!(rvUi && !rvUi.hasOldTop && !rvUi.hasCard && rvUi.hasRvInputs === 0 && rvUi.hasReviewUnit && rvUi.ruAfterPartners &&
        rvUi.hasBtn && rvUi.hasItem && rvUi.closed && rvCapOk),
      JSON.stringify({ rvUi, rvCapOk, fileName: rvCaptured && rvCaptured.fileName, keys: rvCaptured && rvCaptured.data ? Object.keys(rvCaptured.data) : null }));
  } catch (e) { report('国家绿色建筑施工图审查报告回归', false, String(e && e.stack || e)); }

  /* 49b. 统一导出菜单：全部一起导出（3 份），应用内导出位置弹层列出 docx/冲突并可切换改名 */
  try {
    let allPayload = null, listPayload = null, resolveAll49b = null;
    const outDir49b = path.join(PROFILE, 'all-out');
    mocks.allExportMock = (payload) => {
      allPayload = payload;
      return new Promise(function (resolve) { resolveAll49b = resolve; });
    };
    mocks.exportListMock = async (payload) => {
      listPayload = payload;
      return {
        ok: true, dir: outDir49b, parent: PROFILE, root: path.parse(outDir49b).root,
        dirs: [{ name: '子目录', path: path.join(outDir49b, '子目录') }],
        docx: [
          { name: '一起导出测试_预评价自评估报告.docx', path: path.join(outDir49b, '一起导出测试_预评价自评估报告.docx'), mtime: Date.now(), size: 23456 },
          { name: '旧的其他报告.docx', path: path.join(outDir49b, '旧的其他报告.docx'), mtime: Date.now() - 86400000, size: 1234 }
        ],
        places: [{ name: '文档', path: PROFILE }]
      };
    };
    const allApp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      T.rvSetProj({ name: '一起导出测试', type: '公共建筑', level: '' });
      var chk = T.exportPrecheck();
      document.getElementById('btnReport').click();
      var menu = document.getElementById('exportMenu');
      var item = menu && menu.querySelector('[data-export="all"]');
      if (item) item.click();
      var pre = document.getElementById('pre');
      var opened = pre && !pre.hidden;
      var go = document.getElementById('preGo');
      var couldGo = go && !go.hidden;
      if (couldGo) go.click();
      return { errN: chk.errors.length, warnN: chk.warns.length, hasItem: !!item, opened: !!opened, couldGo: !!couldGo, closed: pre && pre.hidden };
    })()`);
    await new Promise(r => setTimeout(r, 350));
    const pickApp = await run(`(function(){
      var root = document.getElementById('expPick');
      var files = document.getElementById('expFiles');
      var target = document.getElementById('expTarget');
      var ok = document.getElementById('expOk');
      var stateBefore = {
        open: !!(root && !root.hidden),
        filesTxt: files ? files.textContent : '',
        conflictCount: document.querySelectorAll('#expFiles .exp-file.conflict').length,
        hasFolder: !!document.querySelector('#expFolders [data-exp-dir]'),
        pathVal: document.getElementById('expPath').value,
        targetTxt: target ? target.textContent : '',
        okText: ok ? ok.textContent : '',
        okDisabled: ok ? ok.disabled : true
      };
      var r = document.querySelector('input[name="expMode"][value="rename"]');
      if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      var afterRename = { okText: ok ? ok.textContent : '', tip: document.getElementById('expTip').textContent };
      if (ok) ok.click();
      return { stateBefore: stateBefore, afterRename: afterRename };
    })()`);
    await new Promise(r => setTimeout(r, 80));
    for (let w49 = 0; w49 < 30 && !resolveAll49b; w49++) await new Promise(r => setTimeout(r, 20));
    let progressPick49b = null;
    if (resolveAll49b && allPayload) {
      w.webContents.send('export:progress', { phase: 'toc', active: true, index: 1, total: 3, name: '一起导出测试_预评价自评估报告.docx' });
      await new Promise(r => setTimeout(r, 80));
      progressPick49b = await run(`({ tip: document.getElementById('expTip').textContent || '', okText: document.getElementById('expOk').textContent || '', disabled: document.getElementById('expOk').disabled })`);
      w.webContents.send('export:progress', { phase: 'done', active: false });
      resolveAll49b({
        ok: true, dir: allPayload.dir || outDir49b,
        files: (allPayload.items || []).map(function (it) {
          return { kind: it.kind, ok: true, path: path.join(allPayload.dir || outDir49b, it.fileName || '') };
        })
      });
    }
    await new Promise(r => setTimeout(r, 350));
    const pickClosed = await run(`document.getElementById('expPick').hidden`);
    mocks.allExportMock = null; mocks.exportListMock = null;
    const allItems = allPayload && allPayload.items;
    const allOk = allApp && allApp.errN === 0 && allApp.hasItem && allApp.opened && allApp.couldGo && allApp.closed &&
      Array.isArray(allItems) && allItems.length === 3 &&
      allItems[0].kind === 'self' && Array.isArray(allItems[0].fills) && /预评价自评估报告\.docx$/.test(allItems[0].fileName || '') &&
      allItems[1].kind === 'shenzhen' && allItems[1].data && allItems[1].data.project && /绿色专篇/.test(allItems[1].fileName || '') &&
      allItems[2].kind === 'review' && allItems[2].data && allItems[2].data.cover && /审查报告\.docx$/.test(allItems[2].fileName || '') &&
      allItems[0].fileName.indexOf('一起导出测试') === 0 &&
      new Set(allItems.map(function (x) { return x.fileName; })).size === 3;
    const pickOk = listPayload && listPayload.dir === '' &&
      pickApp.stateBefore.open && pickApp.stateBefore.filesTxt.indexOf('一起导出测试_预评价自评估报告.docx') >= 0 &&
      pickApp.stateBefore.filesTxt.indexOf('旧的其他报告.docx') >= 0 && pickApp.stateBefore.conflictCount === 1 &&
      pickApp.stateBefore.hasFolder && pickApp.stateBefore.pathVal === outDir49b &&
      pickApp.stateBefore.targetTxt.indexOf('同名，将覆盖') >= 0 &&
      pickApp.stateBefore.okText === '覆盖同名文件并导出' && !pickApp.stateBefore.okDisabled &&
      pickApp.afterRename.okText === '自动改名并导出' &&
      progressPick49b && /正在刷新目录页码/.test(progressPick49b.tip) && /第 1\/3 份/.test(progressPick49b.tip) &&
      progressPick49b.okText === '正在导出（1/3）…' && progressPick49b.disabled === true &&
      allPayload && allPayload.dir === outDir49b && allPayload.conflictMode === 'rename' && pickClosed === true;
    report('统一导出菜单：全部一起导出经导出前检查后打开应用内导出位置弹层，列出 docx 与同名冲突并可切换自动改名，确认后携带目录导出三份',
      !!(allOk && pickOk), JSON.stringify({ allApp, pickApp, progressPick49b, pickClosed, listPayload, dir: allPayload && allPayload.dir, mode: allPayload && allPayload.conflictMode, kinds: allItems && allItems.map(function (x) { return x.kind; }) }));
  } catch (e) { report('全部一起导出回归', false, String(e && e.stack || e)); }

  /* 49c. 单份导出进度：等待 WPS/Word 刷新目录页码时保持“正在刷新目录页码…”提示，结束后自动收起 */
  try {
    w.webContents.send('export:progress', { phase: 'toc', active: true, index: 1, total: 1, name: '自评估报告.docx' });
    await new Promise(r => setTimeout(r, 70));
    const sticky49c = await run(`({ show: document.getElementById('toast').classList.contains('show'), text: document.getElementById('toast').textContent || '' })`);
    w.webContents.send('export:progress', { phase: 'done', active: false });
    await new Promise(r => setTimeout(r, 70));
    const stickyHidden49c = await run(`document.getElementById('toast').classList.contains('show')`);
    report('导出目录页码刷新进度：单份导出显示“正在刷新目录页码…”并在结束后自动收起',
      !!(sticky49c && sticky49c.show === true && /正在刷新目录页码/.test(sticky49c.text) && stickyHidden49c === false),
      JSON.stringify({ sticky49c, stickyHidden49c }));
  } catch (e) { report('导出目录页码刷新进度单份提示回归', false, String(e && e.stack || e)); }

  /* 49d. 施工图审查报告建筑面积口径：手填优先于项目说明、旧面积不覆盖手填总面积、未填不补0、明确0保留、分项/总面积不一致提醒 */
  try {
    const areaRvEng = require('../../desktop/review-engine.js');
    const areaJSZip = require('../../desktop/lib/jszip.min.js');
    const areaRvTpl = fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'green-review-report.docx'));
    const areaRes49d = await run(`(function(){
      var T = window.__gbTest, saved = {};
      function mk(a, b, t, brief, saveKey) {
        T.docNew();
        T.rvSetProj({ name: '面积口径回归项目', type: '公共建筑', builder: '测试建设单位', level: '二星级' });
        var Z = T.szZ(); Z.areaAbove = a; Z.areaBelow = b; Z.areaTotal = t;
        T.rvSetProj({ brief: brief || '' });
        var d = T.rvData();
        var chk = T.exportPrecheck('review');
        var w = (chk.items || []).filter(function (x) { return /建筑面积分项与总面积不一致/.test(x.title || ''); });
        var pi = T.tplProjectInfo ? T.tplProjectInfo() : {};
        if (saveKey) saved[saveKey] = d;
        return { text: (d.project && d.project.areaText) || '', warn: w.length, detail: w[0] ? w[0].detail : '',
          piTotal: pi.areaTotal || '', piAbove: pi.areaAbove || '', piBelow: pi.areaBelow || '' };
      }
      return {
        aboveOnly: mk('30000', '', '', '', 'aboveOnly'),
        belowOnly: mk('', '6000', '', '', 'belowOnly'),
        manualTotalOverBrief: mk('', '', '36000', '本项目总建筑面积32000㎡。', 'manualTotal'),
        explicitZero: mk('30000', '0', '', ''),
        bothMatch: mk('30000', '6000', '36000', '本项目原总建筑面积32000㎡。'),
        mismatch: mk('30000', '6000', '35000', ''),
        briefFallback: mk('', '', '', '本项目总建筑面积32000㎡，其中地上建筑面积30000㎡，地下建筑面积2000㎡。'),
        manualAboveOverBrief: mk('31000', '', '', '本项目总建筑面积32000㎡，其中地上建筑面积30000㎡，地下建筑面积2000㎡。'),
        _data: saved
      };
    })()`);
    const areaCellOf49d = async (data) => {
      const res = await areaRvEng.fillBuffer(areaRvTpl, data);
      const zip = await areaJSZip.loadAsync(res.buf);
      const xml = await zip.file('word/document.xml').async('string');
      const tbls = [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m => m[0]);
      const rows = [...(tbls[1] || '').matchAll(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g)].map(rm =>
        [...rm[0].matchAll(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g)].map(cm => {
          let s = '';
          for (const mm of cm[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) s += mm[1];
          return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
        }));
      const row = rows.find(r => r[0] === '建筑面积');
      return row ? row[1] : '';
    };
    const wAbove49d = await areaCellOf49d(areaRes49d._data.aboveOnly);
    const wBelow49d = await areaCellOf49d(areaRes49d._data.belowOnly);
    const wTotal49d = await areaCellOf49d(areaRes49d._data.manualTotal);
    const a = areaRes49d || {};
    const ok49d = !!(a.aboveOnly && a.aboveOnly.text === '地上30000m2' && a.aboveOnly.warn === 0 &&
      a.belowOnly && a.belowOnly.text === '地下6000m2' && a.belowOnly.warn === 0 &&
      a.manualTotalOverBrief && a.manualTotalOverBrief.text === '总建筑面积36000m2' && a.manualTotalOverBrief.warn === 0 &&
      a.manualTotalOverBrief.piTotal === '36000' && a.manualTotalOverBrief.piAbove === '' && a.manualTotalOverBrief.piBelow === '' &&
      a.explicitZero && a.explicitZero.text === '地上30000m2，地下0m2' && a.explicitZero.piBelow === '0' &&
      a.bothMatch && a.bothMatch.text === '地上30000m2，地下6000m2' && a.bothMatch.warn === 0 &&
      a.mismatch && a.mismatch.text === '地上30000m2，地下6000m2' && a.mismatch.warn === 1 && /36000/.test(a.mismatch.detail) && /35000/.test(a.mismatch.detail) &&
      a.mismatch.piTotal === '35000' &&
      a.briefFallback && a.briefFallback.text === '地上30000m2，地下2000m2' && a.briefFallback.warn === 0 &&
      a.briefFallback.piAbove === '30000' && a.briefFallback.piBelow === '2000' && a.briefFallback.piTotal === '32000' &&
      a.manualAboveOverBrief && a.manualAboveOverBrief.text === '地上31000m2，地下2000m2' && a.manualAboveOverBrief.warn === 1 &&
      a.manualAboveOverBrief.piAbove === '31000' && a.manualAboveOverBrief.piBelow === '2000' && a.manualAboveOverBrief.piTotal === '32000' &&
      wAbove49d === '地上30000m2' && wBelow49d === '地下6000m2' && wTotal49d === '总建筑面积36000m2');
    report('施工图审查报告建筑面积口径：手填优先于项目说明、旧面积不覆盖手填总面积、未填不补0、明确0保留、分项与总面积不一致提醒、真实模板及自定义模板语义同步',
      ok49d, JSON.stringify({ a, wAbove49d, wBelow49d, wTotal49d }));
  } catch (e) { report('施工图审查报告建筑面积口径回归', false, String(e && e.stack || e)); }

  /* 49e. 导出前检查按报告类型取检查项：一起导出/单独审查都提示面积缺失与等级差异；
     审查报告内点击“采用基本级”重检后保持 review 类型，不丢面积提醒 */
  try {
    const chk49eRes = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      window.GB_DATA.clauses.forEach(function (c) { if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; } });
      T.rvSetProj({ name: '体检一致性回归项目', type: '公共建筑', builder: '测试建设单位', partners: '测试参与单位', brief: '测试说明', level: '三星级' });
      function ck(kind) {
        var r = T.exportPrecheck(kind);
        return {
          area: (r.items || []).some(function (x) { return x.title === '建筑面积未填写'; }),
          grade: (r.items || []).some(function (x) { return x.title === '申报星级与计算星级不一致'; }),
          err: r.errors.length, warn: r.warns.length
        };
      }
      var direct = { review: ck('review'), all: ck('all'), self: ck('self'), shenzhen: ck('shenzhen') };
      document.getElementById('btnReport').click();
      var allBtn = document.querySelector('#exportMenu [data-export="all"]'); if (allBtn) allBtn.click();
      var pre = document.getElementById('pre');
      var allUi = { open: !!(pre && !pre.hidden), body: (document.getElementById('preBody') || {}).textContent || '' };
      if (document.getElementById('preX')) document.getElementById('preX').click();
      document.getElementById('btnReport').click();
      var rvBtn = document.querySelector('#exportMenu [data-export="review"]'); if (rvBtn) rvBtn.click();
      var rvUi = { open: !!(pre && !pre.hidden), body: (document.getElementById('preBody') || {}).textContent || '' };
      var act = document.querySelector('#pre [data-pre-action="sync-level"]');
      if (act) act.click();
      var after = { open: !!(pre && !pre.hidden), body: (document.getElementById('preBody') || {}).textContent || '',
        level: (T.rvSetProj({}) || {}).project.level || '' };
      if (document.getElementById('preX')) document.getElementById('preX').click();
      return { direct: direct, allUi: allUi, rvUi: rvUi, after: after };
    })()`);
    const d49e = chk49eRes && chk49eRes.direct || {};
    const ok49e = !!(d49e.review && d49e.review.area && d49e.review.grade &&
      d49e.all && d49e.all.area && d49e.all.grade &&
      d49e.self && !d49e.self.area && d49e.self.grade &&
      d49e.shenzhen && d49e.shenzhen.area &&
      chk49eRes.allUi.open && /建筑面积未填写/.test(chk49eRes.allUi.body) &&
      /申报星级与计算星级不一致/.test(chk49eRes.allUi.body) &&
      chk49eRes.rvUi.open && /建筑面积未填写/.test(chk49eRes.rvUi.body) &&
      /申报星级与计算星级不一致/.test(chk49eRes.rvUi.body) &&
      chk49eRes.after.open && chk49eRes.after.level === '基本级' &&
      /建筑面积未填写/.test(chk49eRes.after.body) && !/申报星级与计算星级不一致/.test(chk49eRes.after.body));
    report('导出前检查按导出类型取检查项：一起导出/单独审查报告均提示面积缺失与等级差异，审查报告采用计算等级后重检保持原检查类型',
      ok49e, JSON.stringify(chk49eRes));
  } catch (e) { report('导出前检查面积/等级一致性回归', false, String(e && e.stack || e)); }

  /* 49f. 专篇手填基本规定值与条文自动值冲突：导出统一采用自动值，导出前检查仅在需要专篇时提示并可定位条文 */
  try {
    const szBasicPre = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      window.GB_DATA.clauses.forEach(function (c) {
        if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; }
      });
      var Z = T.szZ();
      Z.areaAbove = '30000'; Z.areaBelow = '6000'; Z.areaTotal = '';
      Z.loadReduce = '8';
      var s724 = window.__gbSt('7.2.4'); s724.ev = s724.ev || {};
      s724.ev.t1_1_9_1 = '12'; s724.ev.t1_2_9_1 = '10'; s724.ev.t3_3_2_2 = '15.2'; s724.tb724 = ['main'];
      var auto = T.szAutoBasic();
      var szData = T.szData();
      function ck(kind) {
        var r = T.exportPrecheck(kind);
        var hits = (r.items || []).filter(function (x) {
          return x.cat === '数据一致性' && x.id === '7.2.4' && /建筑供暖空调负荷降低比例/.test(x.title || '');
        });
        return { hit: hits.length, item: hits[0] || null };
      }
      var preSz = ck('shenzhen'), preAll = ck('all'), preSelf = ck('self'), preReview = ck('review');
      Z.loadReduce = '15.20%';
      var preSame = ck('all');
      Z.loadReduce = '';
      var preClear = ck('all');
      return {
        autoLoad: auto.loadReduce || '', basicLoad: (szData.basic || {}).loadReduce || '',
        preSz: preSz, preAll: preAll, preSelf: preSelf, preReview: preReview, preSame: preSame, preClear: preClear
      };
    })()`);
    const szHit = (szBasicPre && (szBasicPre.preAll.item || szBasicPre.preSz.item)) || {};
    const ok49f = !!(szBasicPre && szBasicPre.autoLoad === '15.2' && szBasicPre.basicLoad === '15.2' &&
      szBasicPre.preSz.hit === 1 && szBasicPre.preAll.hit === 1 &&
      szBasicPre.preSelf.hit === 0 && szBasicPre.preReview.hit === 0 &&
      szHit.id === '7.2.4' && szHit.cat === '数据一致性' &&
      /8%/.test(szHit.detail || '') && /15\.2%/.test(szHit.detail || '') && /自动核算值/.test(szHit.detail || '') &&
      szBasicPre.preSame.hit === 0 && szBasicPre.preClear.hit === 0);
    report('专篇手填基本规定值与条文自动值冲突：导出统一采用条文自动值；导出前检查仅在导出专篇/一起导出时提示不一致并可定位条文 7.2.4，数值等价写法不误报',
      ok49f, JSON.stringify(szBasicPre));
  } catch (e) { report('专篇手填值与条文自动值冲突检查', false, String(e && e.stack || e)); }

  /* 49g. 导出前检查安全自动修复子集：专篇旧手填值与条文自动值可一键采用自动值；不可判定项不提供自动修复按钮 */
  try {
    const fixSafe49g = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      window.GB_DATA.clauses.forEach(function (c) { if (c.type === 'control') { var st = window.__gbSt(c.id); st.v = 'y'; } });
      T.rvSetProj({ name: '体检安全修复回归项目', type: '公共建筑', builder: '测试建设单位', partners: '测试参与单位', brief: '测试说明', level: '基本级' });
      var Z = T.szZ();
      Z.areaAbove = '30000'; Z.areaBelow = '6000'; Z.areaTotal = '35000'; Z.loadReduce = '8';
      var s724 = window.__gbSt('7.2.4'); s724.ev = s724.ev || {};
      s724.ev.t1_1_9_1 = '12'; s724.ev.t1_2_9_1 = '10'; s724.ev.t3_3_2_2 = '15.2'; s724.tb724 = ['main'];
      var pre0 = T.exportPrecheck('all');
      var sz0 = (pre0.items || []).filter(function (x) { return x.cat === '数据一致性' && x.id === '7.2.4' && /建筑供暖空调负荷降低比例/.test(x.title || ''); })[0] || {};
      var area0 = (pre0.items || []).filter(function (x) { return x.title === '建筑面积分项与总面积不一致'; })[0] || {};
      document.getElementById('btnReport').click();
      var allBtn = document.querySelector('#exportMenu [data-export="all"]'); if (allBtn) allBtn.click();
      var pre = document.getElementById('pre');
      var act = document.querySelector('#pre [data-pre-action="sync-sz-basic:loadReduce"]');
      var uiBefore = { open: !!(pre && !pre.hidden), act: !!act, label: act ? act.textContent : '' };
      if (act) act.click();
      var bodyAfter = (document.getElementById('preBody') || {}).textContent || '';
      var pre1 = T.exportPrecheck('all');
      var sz1 = (pre1.items || []).filter(function (x) { return x.cat === '数据一致性' && x.id === '7.2.4' && /建筑供暖空调负荷降低比例/.test(x.title || ''); }).length;
      var out = { sz0: { action: sz0.action || '', label: sz0.actionLabel || '', detail: sz0.detail || '' }, areaAction: area0.action || '',
        uiBefore: uiBefore, loadAfter: Z.loadReduce || '', sz1: sz1, bodyAfter: bodyAfter, preStillOpen: !!(pre && !pre.hidden) };
      if (document.getElementById('preX')) document.getElementById('preX').click();
      return out;
    })()`);
    const ok49g = !!(fixSafe49g &&
      fixSafe49g.sz0 && fixSafe49g.sz0.action === 'sync-sz-basic:loadReduce' && fixSafe49g.sz0.label === '采用自动核算值' &&
      /可点右侧按钮同步/.test(fixSafe49g.sz0.detail || '') &&
      fixSafe49g.areaAction === '' &&
      fixSafe49g.uiBefore && fixSafe49g.uiBefore.open === true && fixSafe49g.uiBefore.act === true && fixSafe49g.uiBefore.label === '采用自动核算值' &&
      fixSafe49g.loadAfter === '15.2' && fixSafe49g.sz1 === 0 &&
      fixSafe49g.preStillOpen === true && !/专篇手填值与条文自动值不一致：建筑供暖空调负荷降低比例/.test(fixSafe49g.bodyAfter || ''));
    report('导出前检查安全自动修复子集：专篇手填值与条文自动值不一致可一键采用自动核算值并重检，面积等不可判定项不出现自动按钮',
      ok49g, JSON.stringify(fixSafe49g));
  } catch (e) { report('导出前检查安全自动修复回归', false, String(e && e.stack || e)); }

  /* 50. 7.2.15 结构类型勾选与计分对齐：只按已勾选表计分/平均，未勾选已填表不拉偏 */
  try {
    const r715 = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      var st = window.__gbSt('7.2.15');
      var c = (window.GB_DATA.clauses || []).filter(function(x){ return x.id === '7.2.15'; })[0];
      function set(ev, s) { st.ev = ev || {}; st.s = s || []; st.q = ''; st.ql = 's'; }
      var all = ['4','3','2','','2','2','8','6','9'];   /* 混凝土 7，钢 6，混合 9（合计列） */
      set({}, []); var emptyRaw = T.clauseRaw('7.2.15');
      set({}, all); var legacyRaw = T.clauseRaw('7.2.15');
      set({ bt715_0: 1 }, all); var onlyC = T.clauseRaw('7.2.15');
      set({ bt715_1: 1 }, all); var onlyS = T.clauseRaw('7.2.15');
      set({ bt715_2: 1 }, ['','','','','','','8','6','']); var onlyM = T.clauseRaw('7.2.15');
      set({ bt715_0: 1, bt715_1: 1 }, all); var bothCS = T.clauseRaw('7.2.15');
      set({ bt715_0: 1 }, ['','','2','','2','2','8','6','9']); var cEmpty = T.clauseRaw('7.2.15');
      /* 界面：勾选后立即重绘提示，清掉手选分并让分值按内容重算 */
      set({}, all); st.q = 9; st.ql = 'q';
      location.hash = '#/c/7/7.2.15';
      return { emptyRaw: emptyRaw, legacyRaw: legacyRaw, onlyC: onlyC, onlyS: onlyS, onlyM: onlyM,
        bothCS: bothCS, cEmpty: cEmpty };
    })()`);
    await new Promise(r => setTimeout(r, 350));
    const r715ui = await run(`(function(){
      var T = window.__gbTest, st = window.__gbSt('7.2.15');
      var beforeHint = (document.querySelector('#view .t715-hint') || {}).textContent || '';
      var ck0 = document.querySelector('#view .cbx.bt715[data-i="0"]');
      if (ck0) ck0.click();
      var afterHint = (document.querySelector('#view .t715-hint') || {}).textContent || '';
      var onNew = (document.querySelector('#view .cbx.bt715[data-i="0"]') || {}).className || '';
      var out = { beforeHint: beforeHint, afterHint: afterHint, onNew: onNew,
        ev0: st.ev.bt715_0 === true, q: st.q, ql: st.ql,
        raw: T.clauseRaw('7.2.15'), score: T.clauseScore('7.2.15') };
      /* 再勾钢：两表平均；混合表已填但未勾选，应提示不参与计分 */
      var ck1 = document.querySelector('#view .cbx.bt715[data-i="1"]');
      if (ck1) ck1.click();
      out.raw2 = T.clauseRaw('7.2.15');
      out.hint2 = (document.querySelector('#view .t715-hint') || {}).textContent || '';
      return out;
    })()`);
    /* 备注：all 里混合表填了合计 9，legacy 优先取混合表 → 9；只勾混凝土 → 7；只勾钢 → 6；
       勾混凝土+钢 → 两表平均 round(6.5)=7；只勾混凝土但该表空 → 0 */
    report('7.2.15 结构类型勾选与计分对齐：只按已勾选且已填写的表计分/平均，未勾选已填表不拉偏，界面有明确提示',
      !!(r715 && r715.emptyRaw === 0 && r715.legacyRaw === 9 && r715.onlyC === 7 && r715.onlyS === 6 &&
        r715.onlyM === 7 && r715.bothCS === 7 && r715.cEmpty === 0 &&
        r715ui && /尚未勾选结构类型/.test(r715ui.beforeHint) && /兼容旧数据/.test(r715ui.beforeHint) &&
        r715ui.ev0 === true && r715ui.q === '' && r715ui.ql === 's' && r715ui.raw === 7 && r715ui.score === 7 &&
        /混凝土结构/.test(r715ui.afterHint) && /未勾选的/.test(r715ui.afterHint) && /不参与计分/.test(r715ui.afterHint) &&
        r715ui.raw2 === 7 && /取平均/.test(r715ui.hint2) && /混合结构/.test(r715ui.hint2) && /不参与计分/.test(r715ui.hint2)),
      JSON.stringify({ r715: r715, r715ui: r715ui }));
  } catch (e) { report('7.2.15 结构类型勾选与计分对齐回归', false, String(e && e.stack || e)); }

  /* 51. 历史报告回导补效果图：导出的 docx 取回效果图、模板占位图不误当效果图、导入预览与新标签还原 */
  try {
    const eng = require('../../desktop/docx-engine.js');
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const tpl = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const outImgFile = path.join(PROFILE, 'import-scene-report.docx');
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lq7kAAAAAElFTkSuQmCC';
    const dataUrl = 'data:image/png;base64,' + pngB64;
    await eng.fillTemplate(tpl, [
      { t: 'img', l: 80, data: dataUrl, ext: 'png', maxW: 12, maxH: 9.4 }
    ], outImgFile);
    const zOut = await JSZip.loadAsync(fs.readFileSync(outImgFile));
    const outXml = await zOut.file('word/document.xml').async('string');
    const imgOut = await eng.extractReportImages(outXml, zOut);
    const zTpl = await JSZip.loadAsync(fs.readFileSync(tpl));
    const tplXml = await zTpl.file('word/document.xml').async('string');
    const imgTpl = await eng.extractReportImages(tplXml, zTpl);
    const nodeImgOk = imgOut && imgOut.img1 && /^data:image\/png;base64,/.test(imgOut.img1.data) &&
      imgOut.img1.data === dataUrl && !imgOut.img2 && imgTpl && Object.keys(imgTpl).length === 0;

    mocks.pickReportMock = async () => ({ ok: true, path: outImgFile, xml: outXml, images: imgOut });
    await run(`window.__gbTest.docNew(); location.hash = '#/';`);
    await new Promise(r => setTimeout(r, 320));
    await run(`document.getElementById('btnImportReport').click()`);
    for (let i = 0; i < 60; i++) {
      const open = await run(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    const ipvImgText = await run(`document.getElementById('impPreview').textContent || ''`);
    const docsBefore = await run(`window.__gbTest.docList()`);
    await run(`document.getElementById('ipvNew').click()`);
    await new Promise(r => setTimeout(r, 450));
    const afterImgImport = await run(`(function(){
      var docs = window.__gbTest.docList();
      var active = docs.filter(function(d){ return d.active; })[0] || {};
      return { nDocs: docs.length, active: active.i, s1: window.__gbTest.docScene(active.i, 1), s2: window.__gbTest.docScene(active.i, 2),
        name: (document.querySelector('#view [data-p="name"]') || {}).value || '' };
    })()`);
    mocks.pickReportMock = null;
    const uiImgOk = /效果图/.test(ipvImgText) && /还原 1 张/.test(ipvImgText) &&
      afterImgImport && afterImgImport.nDocs === docsBefore.length + 1 &&
      afterImgImport.s1 && afterImgImport.s1.len === dataUrl.length && !afterImgImport.s2;
    report('历史报告回导补效果图：从导出 docx 取回图片、跳过模板占位图，预览显示还原数量，导入新标签后效果图还原',
      !!(nodeImgOk && uiImgOk),
      JSON.stringify({ nodeImgOk, imgOut: imgOut && { has1: !!imgOut.img1, has2: !!imgOut.img2, name: imgOut.img1 && imgOut.img1.name },
        imgTplKeys: Object.keys(imgTpl || {}), ipvHasScene: /效果图/.test(ipvImgText), ipvHasCount: /还原 1 张/.test(ipvImgText),
        afterImgImport }));
  } catch (e) { report('历史报告回导补效果图回归', false, String(e && e.stack || e)); }

  /* 52. 轻量稳定性：日志轮转 + .gbr 自动备份/去重/保留上限/读取 */
  try {
    const stab = require('../../desktop/stability.js');
    const logDir = path.join(PROFILE, 'logs-test');
    const logFile = path.join(logDir, 'main-error.log');
    const NL52 = String.fromCharCode(10);
    for (let i = 1; i <= 3; i++) stab.appendLog(logFile, '[' + i + ']' + 'x'.repeat(110) + NL52, { maxBytes: 100, keep: 2 });
    const logBase = logFile.slice(0, -4);
    const logCur = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    const log1 = fs.existsSync(logBase + '.1.log') ? fs.readFileSync(logBase + '.1.log', 'utf8') : '';
    const log2 = fs.existsSync(logBase + '.2.log') ? fs.readFileSync(logBase + '.2.log', 'utf8') : '';
    const log3Exists = fs.existsSync(logBase + '.3.log');
    const logOk = logCur.indexOf('[3]') === 0 && log1.indexOf('[2]') === 0 && log2.indexOf('[1]') === 0 && !log3Exists;

    const bdir = path.join(PROFILE, 'backups-test');
    const target = path.join(PROFILE, '项目备份测试.gbr');
    fs.writeFileSync(target, 'v1');
    const b1 = stab.createBackup(bdir, target);
    fs.writeFileSync(target, 'v2');
    const b2 = stab.createBackup(bdir, target);
    const dup = stab.createBackup(bdir, target);   /* 内容没变应跳过 */
    const list0 = stab.listBackups(bdir);
    const oldId = b1 && b1.id;
    /* 再保存到 v6，验证默认同一文件最多保留 3 份且按时间倒序 */
    const allIds = [b1 && b1.id, b2 && b2.id].filter(Boolean);
    for (let i = 3; i <= 6; i++) {
      fs.writeFileSync(target, 'v' + i);
      const bi = stab.createBackup(bdir, target);
      if (bi) allIds.push(bi.id);
    }
    const list3 = stab.listBackups(bdir);
    let latestContent = '';
    if (list3[0]) latestContent = stab.readBackup(bdir, list3[0].id).content || '';
    const rdBad = stab.readBackup(bdir, '../x');
    const nonGbr = stab.createBackup(bdir, path.join(PROFILE, 'x.txt'), {});
    const paths3 = list3.map(function (it) { return stab.backupFilePath(bdir, it.id); });
    const folderA = paths3[0] ? path.dirname(paths3[0]) : '';
    const folderOk = !!folderA && path.resolve(folderA) !== path.resolve(bdir) &&
      path.basename(folderA).indexOf('项目备份测试') === 0 &&
      paths3.every(function (fp) { return fp && fs.existsSync(fp) && path.dirname(fp) === folderA; });
    const targetB = path.join(PROFILE, '另一个项目.gbr');
    fs.writeFileSync(targetB, 'b1');
    const bB = stab.createBackup(bdir, targetB);
    const pathB = bB ? stab.backupFilePath(bdir, bB.id) : '';
    const diffFolderOk = !!pathB && path.dirname(pathB) !== folderA &&
      path.basename(path.dirname(pathB)).indexOf('另一个项目') === 0;
    const bOk = !!(b1 && b2 && !dup && list0.length === 2 && list0[0].id === b2.id &&
      list3.length === 3 && list3[0].ts >= list3[2].ts &&
      latestContent === 'v6' && stab.readBackup(bdir, oldId).ok === false &&
      rdBad.ok === false && nonGbr === null && folderOk && diffFolderOk);
    /* 旧版平铺在根目录的备份：清理时自动迁移进项目子文件夹并收紧到 3 份 */
    const bdirLegacy = path.join(PROFILE, 'backups-legacy');
    fs.rmSync(bdirLegacy, { recursive: true, force: true });
    fs.mkdirSync(bdirLegacy, { recursive: true });
    const legacyItems = [];
    for (let i = 1; i <= 5; i++) {
      const lid = 'old' + i;
      fs.writeFileSync(path.join(bdirLegacy, lid + '.gbr'), 'legacy' + i);
      legacyItems.push({ id: lid, file: lid + '.gbr', origPath: target, origName: path.basename(target),
        ts: 1700000000000 + i * 1000, savedAt: new Date(1700000000000 + i * 1000).toISOString(), size: 7, hash: 'h' + i });
    }
    fs.writeFileSync(path.join(bdirLegacy, 'index.json'), JSON.stringify({ v: 1, items: legacyItems }));
    const compacted = stab.compactBackups(bdirLegacy);
    const legacyAfter = stab.listBackups(bdirLegacy);
    const legacyPaths = legacyAfter.map(function (it) { return stab.backupFilePath(bdirLegacy, it.id); });
    const legacyFolder = legacyPaths[0] ? path.dirname(legacyPaths[0]) : '';
    const legacyRootGbr = fs.readdirSync(bdirLegacy).filter(function (f) { return srcRe(f, /\.gbr$/i); }).length;
    const compactOk = legacyAfter.length === 3 && compacted.removed === 2 && legacyAfter[0].id === 'old5' &&
      legacyRootGbr === 0 && !!legacyFolder && path.resolve(legacyFolder) !== path.resolve(bdirLegacy) &&
      path.basename(legacyFolder).indexOf('项目备份测试') === 0 &&
      legacyPaths.every(function (fp) { return fp && fs.existsSync(fp) && path.dirname(fp) === legacyFolder; });
    report('轻量稳定性：错误日志固定目录写入并在超限时轮转保留 2 份历史；.gbr 覆盖前自动备份、内容相同去重、每项目独立子文件夹且最多 3 份、旧平铺备份自动迁移',
      !!(logOk && bOk && compactOk),
      JSON.stringify({ logOk, logCur: logCur.slice(0, 8), log1: log1.slice(0, 8), log2: log2.slice(0, 8), log3Exists,
        bOk, list0: list0.length, list3: list3.length, latestContent, ids: allIds.length, rdBad, folderOk, diffFolderOk,
        compactOk, legacyAfter: legacyAfter.length, legacyRootGbr, outRemoved: compacted.removed }));
  } catch (e) { report('轻量稳定性日志与备份回归', false, String(e && e.stack || e)); }

  /* 53. 首次使用说明与免责声明 + 自动备份恢复入口（顶栏按钮、弹层文案、每文件只列最近一份、打开文件夹、恢复为副本） */
  try {
    let bakItems = null, restorePayload = null, openDirPayload = null;
    try { ipcMain.removeHandler('backup:list'); } catch (e0) { }
    ipcMain.handle('backup:list', async () => ({ ok: true, dir: 'C:/tmp/bak', items: bakItems || [] }));
    ipcMain.handle('backup:restore', async (e, payload) => {
      restorePayload = payload;
      const restored = JSON.stringify({ app: 'gbrpt', v: 1, project: { name: '备份恢复测试', type: '住宅建筑' }, c: {} });
      return { ok: true, path: 'C:/tmp/备份恢复测试-备份恢复.gbr', content: restored };
    });
    ipcMain.handle('backup:open-dir', async (e, payload) => { openDirPayload = payload; return { ok: true }; });
    bakItems = [
      { id: 'bak1', origName: '项目A.gbr', origPath: 'C:/tmp/项目A.gbr', ts: Date.now() - 60000, savedAt: new Date().toISOString(), size: 2048 },
      { id: 'bakAold', origName: '项目A.gbr', origPath: 'C:/tmp/项目A.gbr', ts: Date.now() - 120000, savedAt: new Date().toISOString(), size: 2000 },
      { id: 'bak2', origName: '项目B.gbr', origPath: 'C:/tmp/项目B.gbr', ts: Date.now() - 180000, savedAt: new Date().toISOString(), size: 1024 }
    ];
    await run(`try { localStorage.removeItem('gbrpt_help_seen_v1'); } catch (e) {}
      window.__gbTest.docNew(); document.getElementById('btnHelp').click();`);
    await new Promise(r => setTimeout(r, 250));
    const help1 = await run(`(function(){
      var root = document.getElementById('help');
      var list = document.getElementById('helpBakList') || {};
      return { hidden: root.hidden, text: root.textContent || '',
        bakText: list.textContent || '',
        bakTip: (document.getElementById('helpBakTip') || {}).textContent || '',
        seenOpen: localStorage.getItem('gbrpt_help_seen_v1'),
        hasBtn: !!document.querySelector('#helpBakList [data-bak="bak1"]'),
        hasDirBtn: !!document.querySelector('#helpBakList [data-bak-dir="bak1"]'),
        hbaks: document.querySelectorAll('#helpBakList .hbak').length,
        oldHidden: !document.querySelector('#helpBakList [data-bak="bakAold"]') };
    })()`);
    await run(`document.querySelector('#helpBakList [data-bak-dir="bak1"]').click()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`document.querySelector('#helpBakList [data-bak="bak1"]').click()`);
    await new Promise(r => setTimeout(r, 450));
    const help2 = await run(`(function(){
      var docs = window.__gbTest.docList();
      var active = docs.filter(function(d){ return d.active; })[0] || {};
      return { hidden: document.getElementById('help').hidden,
        name: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        activeFile: active.file || '', nDocs: docs.length,
        seen: localStorage.getItem('gbrpt_help_seen_v1') };
    })()`);
    await run(`document.getElementById('btnHelp').click()`);
    await new Promise(r => setTimeout(r, 150));
    await run(`document.getElementById('helpOk').click()`);
    const seenAfter = await run(`localStorage.getItem('gbrpt_help_seen_v1')`);
    report('首次使用说明与免责声明：顶部「说明」可打开，包含数据只存本机/导出前核对/不替代正式审查/日志与备份说明；每文件只列最近一份、可打开备份文件夹、恢复为副本不覆盖当前报告',
      !!(help1 && help1.hidden === false &&
        /数据只存在本机/.test(help1.text) && /导出前先点「体检」/.test(help1.text) && /不替代正式审查/.test(help1.text) &&
        /自动备份与恢复/.test(help1.text) && /版权与使用条款/.test(help1.text) && /并非开源许可/.test(help1.text) &&
        /不得修改源码或安装包后对外分发/.test(help1.text) && help1.text.indexOf('main-error.log') >= 0 &&
        help1.bakText.indexOf('项目A.gbr') >= 0 && help1.bakText.indexOf('项目B.gbr') >= 0 &&
        /每文件保留最近 3 份/.test(help1.bakTip) &&
        help1.hasBtn && help1.hasDirBtn && help1.hbaks === 2 && help1.oldHidden &&
        openDirPayload && openDirPayload.id === 'bak1' &&
        help2 && help2.hidden === true && help2.name === '备份恢复测试' && /备份恢复测试/.test(help2.activeFile) &&
        restorePayload && restorePayload.id === 'bak1' && Array.isArray(restorePayload.openPaths) &&
        help1.seenOpen == null && help2.seen === '1' && seenAfter === '1'),
      JSON.stringify({ help1: { hidden: help1 && help1.hidden, hasBtn: help1 && help1.hasBtn, hasDirBtn: help1 && help1.hasDirBtn,
          hbaks: help1 && help1.hbaks, oldHidden: help1 && help1.oldHidden, bakTip: help1 && help1.bakTip,
          bakText: help1 && help1.bakText, len: help1 && help1.text.length, seenOpen: help1 && help1.seenOpen },
        openDirPayload, help2, restorePayload, seenAfter }));
  } catch (e) { report('首次使用说明与备份恢复入口回归', false, String(e && e.stack || e)); }

  /* 53b. 当前报告 vs 上一份自动备份只读对比（同文件/同规范、只读、得分/内容/材料/勾选、总分与星级） */
  try {
    let cmpRead = null, cmpOld = '';
    const cmpMeta = { id: 'cmp1', origName: '对比项目.gbr', origPath: 'C:/tmp/对比项目.gbr', ts: Date.now() - 60000, size: 4096, stdId: 'gb50378-2024', stdName: 'GB/T 50378' };
    try { ipcMain.removeHandler('backup:list'); } catch (e0) { }
    try { ipcMain.removeHandler('backup:read'); } catch (e0) { }
    ipcMain.handle('backup:list', async () => ({ ok: true, dir: 'C:/tmp/bak', items: [cmpMeta] }));
    ipcMain.handle('backup:read', async (e, payload) => { cmpRead = payload; return { ok: true, item: cmpMeta, content: cmpOld }; });
    const prepCmp = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      var ad = T.docList().filter(function(x){ return x.active; })[0];
      T.docSetFile(ad.i, 'C:/tmp/对比项目.gbr');
      T.rvSetProj({ name: '对比项目', type: '住宅建筑', level: '' });
      window.GB_DATA.clauses.forEach(function(c){ if(c.type === 'control'){ var st = window.__gbSt(c.id); st.v = 'y'; } });
      var oldC = {};
      window.GB_DATA.clauses.forEach(function(c){ if(c.type === 'control') oldC[c.id] = { v: 'y' }; });
      oldC['4.1.1'] = { v: '' };
      oldC['4.2.2'] = { q: '15', ql: 'q' };
      oldC['5.2.1'] = { q: '12', ql: 'q' };
      oldC['7.2.4'] = { q: '10', ql: 'q', ev: { t3_1_1: '旧描述' }, att: [['02 建筑设计/施工图', '建筑设计总说明', 'JS-01']] };
      oldC['9.2.2'] = { q: '22', ql: 'q' };
      var old = { app: 'gbrpt', stdId: 'gb50378-2024', v: 1, project: { name: '对比项目', type: '住宅建筑', level: '' }, c: oldC, tech: {}, scene: {} };
      var s422 = window.__gbSt('4.2.2'); s422.q = '10'; s422.ql = 'q';
      var s521 = window.__gbSt('5.2.1'); s521.q = '12'; s521.ql = 'q';
      var s724 = window.__gbSt('7.2.4'); s724.q = '10'; s724.ql = 'q'; s724.ev = { t3_1_1: '新描述' }; s724.att = [['03 节能与能源利用/计算书', '建筑能耗计算书', 'JN-02']];
      var s922 = window.__gbSt('9.2.2'); s922.q = '22'; s922.ql = 'q';
      var D = window.GBBackupDiff;
      var a = { total: 60, grade: '一星级', clauses: { '1.1': { title: 'x', score: 2, status: '待确认', content: 'a', materials: ['m1'], checked: ['c1'] } } };
      var b = { total: 60, grade: '一星级', clauses: { '1.1': { title: 'x', score: 2, status: '待确认', content: 'a', materials: ['m1'], checked: ['c1'] } } };
      var c = { total: 65, grade: '二星级', clauses: { '1.1': { title: 'x', score: 3, status: '达标', content: 'b', materials: ['m2'], checked: [] } } };
      var none = D.diff(a, b), ch = D.diff(a, c);
      return { oldGbr: JSON.stringify(old), score422: T.clauseScore('4.2.2'),
        pure: { none: none.hasChanges, total: ch.total.changed, grade: ch.grade.changed, lines: ch.items[0] ? ch.items[0].lines.length : 0 } };
    })()`);
    cmpOld = prepCmp.oldGbr;
    await run(`document.getElementById('btnHelp').click()`);
    await new Promise(r => setTimeout(r, 220));
    const cmpBtn = await run(`!!document.querySelector('#helpBakList [data-bak-diff="cmp1"]')`);
    await run(`document.querySelector('#helpBakList [data-bak-diff="cmp1"]').click()`);
    await new Promise(r => setTimeout(r, 220));
    const cmpUi = await run(`(function(){
      var root = document.getElementById('bakDiff'), body = document.getElementById('bakDiffBody');
      return { open: !!(root && !root.hidden), text: (body && body.innerText) || '',
        sum: (document.getElementById('bakDiffSum') || {}).textContent || '',
        scoreAfter: window.__gbTest.clauseScore('4.2.2'),
        attAfter: ((window.__gbSt('7.2.4').att || [])[0] || []).join('|') };
    })()`);
    await run(`document.getElementById('bakDiffX').click()`);
    const cmpClosed = await run(`({ diffHidden: document.getElementById('bakDiff').hidden, helpHidden: document.getElementById('help').hidden })`);
    await run(`document.getElementById('helpOk').click()`);
    const ok53b = !!(cmpBtn && cmpRead && cmpRead.id === 'cmp1' && prepCmp.score422 === 10 &&
      prepCmp.pure && prepCmp.pure.none === false && prepCmp.pure.total === true && prepCmp.pure.grade === true && prepCmp.pure.lines === 5 &&
      cmpUi.open && /暂不能评定 → 基本级/.test(cmpUi.text) && /15 → 10（-5）/.test(cmpUi.text) &&
      /待确认 → 达标/.test(cmpUi.text) && /评价要点 \/ 填写内容已修改/.test(cmpUi.text) &&
      /新增：[^\n]*03 节能与能源利用\/计算书[^\n]*建筑能耗计算书[^\n]*JN-02/.test(cmpUi.text) &&
      /删除：[^\n]*02 建筑设计\/施工图[^\n]*建筑设计总说明[^\n]*JS-01/.test(cmpUi.text) &&
      cmpUi.scoreAfter === 10 && cmpUi.attAfter === '03 节能与能源利用/计算书|建筑能耗计算书|JN-02' &&
      cmpClosed.diffHidden && !cmpClosed.helpHidden);
    report('当前报告 vs 上一份自动备份：只读弹窗列出总分/核算星级与条文得分、状态、评价要点和材料增删；对比不改当前报告，关闭对比不关闭说明',
      ok53b, JSON.stringify({ cmpBtn, cmpRead, pure: prepCmp.pure, score422: prepCmp.score422, cmpUi, cmpClosed }));
  } catch (e) { report('自动备份只读对比回归', false, String(e && e.stack || e)); }

  /* 54. 打开存档不改动：不能因稀疏得分数组/旧签名残留被误判为“有未保存改动”而关闭总问保存 */
  try {
    const D54 = load50378Data();
    const ids54 = Array.from(new Set((D54.clauses || []).map(c => c && c.id).filter(Boolean)));
    const c54 = {};
    ids54.forEach(id => { c54[id] = { s: [], att: [] }; });
    c54['4.1.1'] = { v: 'y' };
    c54['5.2.7'] = { s: ['3', '4'] };
    c54['7.2.15'] = { ev: { bt715_0: true }, s: ['4', '3'], ql: 's' };
    const gbr54 = JSON.stringify({ app: 'gbrpt', v: 1, project: { name: '回归打开存档测试', type: '住宅建筑' }, c: c54, tech: {}, tx: {}, scene: {}, view: { hash: '#/', scroll: 0 } });
    const store54 = { manifest: null, bodies: {} };
    ipcMain.handle('open-project', async () => ({ ok: true, path: 'C:/tmp/回归打开存档测试.gbr', content: gbr54 }));
    ipcMain.handle('app:close', async () => ({ ok: true }));
    mocks.autoGetMock = async () => {
      if (!store54.manifest) return { ok: true, format: 2, active: 0, docs: [] };
      const docs = [];
      for (const id of store54.manifest.order) {
        if (!(id in store54.bodies)) continue;
        const mi = (store54.manifest.meta && store54.manifest.meta[id]) || {};
        docs.push({ id, body: store54.bodies[id], sig: mi.sig || '', hash: mi.hash || '#/', scroll: mi.scroll || 0 });
      }
      let active = 0;
      const ai = docs.findIndex(d => d.id === store54.manifest.activeId);
      if (ai >= 0) active = ai;
      return { ok: true, format: 2, active, docs };
    };
    mocks.autoPatchMock = async (e, p) => {
      store54.manifest = { order: p.order.slice(), active: p.active, activeId: p.order[p.active] || '', meta: JSON.parse(JSON.stringify(p.meta || {})) };
      (p.changed || []).forEach(c => { store54.bodies[c.id] = c.body; });
      return { ok: true };
    };
    const w54a = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-54a' }
    });
    await w54a.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const run54a = code => w54a.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const pre54 = await run54a(`window.__gbTest.docList().length`);
    await run54a(`document.getElementById('btnOpen').click(); true`);
    await new Promise(r => setTimeout(r, 900));
    const open54 = await run54a(`(function(){
      var docs = window.__gbTest.docList();
      var a = docs.filter(function(d){ return d.active; })[0] || {};
      return { docs: docs, active: a, tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    w54a.destroy();
    const metaSig54 = store54.manifest && store54.manifest.meta ? store54.manifest.meta[store54.manifest.activeId] : null;
    const cleanSigOk = !!(metaSig54 && metaSig54.sig && metaSig54.sig.indexOf('"s":[null,null]') < 0);

    /* 把已存好的签名伪造成旧版稀疏数组留下的 {"s":[null,null]} 残留，再启动新窗口验证能自动对齐基线 */
    if (store54.manifest) {
      Object.keys(store54.manifest.meta).forEach(id => {
        const m = store54.manifest.meta[id];
        if (!m || !m.sig) return;
        try {
          const arr = JSON.parse(m.sig);
          if (!Array.isArray(arr) || arr.length !== 5 || !arr[1] || typeof arr[1] !== 'object') return;
          const clean = {};
          Object.keys(arr[1]).forEach(k => {
            const v = arr[1][k];
            if (v && typeof v === 'object' && !Array.isArray(v)) {
              const hasMeaning = Object.keys(v).some(kk => {
                const vv = v[kk];
                if (vv == null || vv === '') return false;
                if (Array.isArray(vv)) return vv.some(x => x != null && x !== '');
                if (typeof vv === 'object') return Object.keys(vv).length > 0;
                return true;
              });
              if (hasMeaning) clean[k] = v;
            }
          });
          ids54.forEach(id => { if (!clean[id]) clean[id] = { s: [null, null] }; });
          arr[1] = clean;
          m.sig = JSON.stringify(arr);
        } catch (e) { }
      });
    }
    const w54b = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-54b' }
    });
    await w54b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1100));
    const run54b = code => w54b.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const restored54 = await run54b(`(function(){
      var docs = window.__gbTest.docList();
      var a = docs.filter(function(d){ return d.active; })[0] || {};
      return { docs: docs, active: a, tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    w54b.webContents.send('app:ask-close', { primary: true });
    await new Promise(r => setTimeout(r, 300));
    const clsHidden54 = await run54b(`document.getElementById('cls').hidden`);
    /* 真改内容时仍应算未保存，不能把“未保存”一起吞掉 */
    await run54b(`(function(){ var s = window.__gbSt('4.1.1'); s.v = 'n'; window.__gbTest.touch(); return true; })()`);
    await new Promise(r => setTimeout(r, 450));
    const dirty54 = await run54b(`window.__gbTest.docList().filter(function(d){ return d.active; })[0].dirty`);
    w54b.destroy();

    mocks.autoGetMock = null; mocks.autoPatchMock = null;
    try { ipcMain.removeHandler('open-project'); } catch (e) { }
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    report('打开存档不改动不误报未保存：空白标签直接载入不新增空标签；旧版稀疏数组签名重启后自动对齐，关闭不弹保存框；真修改仍标未保存',
      !!(pre54 === 1 && open54 && open54.docs.length === 1 && open54.active && open54.active.name === '回归打开存档测试.gbr' &&
        open54.active.dirty === false && cleanSigOk &&
        restored54 && restored54.docs.length === 1 && restored54.active && restored54.active.dirty === false &&
        restored54.tag === '已保存到项目文件' && clsHidden54 === true && dirty54 === true),
      JSON.stringify({ pre54, open54, cleanSigOk, restored54, clsHidden54, dirty54 }));
  } catch (e) { report('打开存档不改动不误报未保存回归', false, String(e && e.stack || e)); }

  /* 55. 关闭时点「不保存」必须真正丢弃改动：绑定 .gbr 的标签应从磁盘恢复上次保存内容，重启后不能还是改过的值 */
  try {
    const gbrPath55 = 'C:/tmp/回归不保存丢弃.gbr';
    const gbr55 = JSON.stringify({
      app: 'gbrpt', v: 1,
      project: { name: '不保存丢弃测试', type: '住宅建筑' },
      c: { '4.1.1': { v: 'y' } }, tech: {}, tx: {}, scene: {},
      view: { hash: '#/', scroll: 0 }
    });
    const store55 = { manifest: null, bodies: {} };
    let closePayload55 = null;
    ipcMain.handle('open-project', async () => ({ ok: true, path: gbrPath55, content: gbr55 }));
    ipcMain.handle('file:read', async (e, filePath) => ({ ok: true, path: filePath, content: gbr55 }));
    ipcMain.handle('app:close', async (e, payload) => { closePayload55 = payload || null; return { ok: true }; });
    mocks.autoGetMock = async () => {
      if (!store55.manifest) return { ok: true, format: 2, active: 0, docs: [] };
      const docs = [];
      for (const id of store55.manifest.order) {
        if (!(id in store55.bodies)) continue;
        const mi = (store55.manifest.meta && store55.manifest.meta[id]) || {};
        docs.push({ id, body: store55.bodies[id], sig: mi.sig || '', hash: mi.hash || '#/', scroll: mi.scroll || 0 });
      }
      let active = 0;
      const ai = docs.findIndex(d => d.id === store55.manifest.activeId);
      if (ai >= 0) active = ai;
      return { ok: true, format: 2, active, docs };
    };
    mocks.autoPatchMock = async (e, p) => {
      store55.manifest = { order: p.order.slice(), active: p.active, activeId: p.order[p.active] || '', meta: JSON.parse(JSON.stringify(p.meta || {})) };
      (p.changed || []).forEach(c => { store55.bodies[c.id] = c.body; });
      return { ok: true };
    };
    const w55a = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-55a' }
    });
    await w55a.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const run55a = code => w55a.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    await run55a(`document.getElementById('btnOpen').click(); true`);
    await new Promise(r => setTimeout(r, 900));
    const before55 = await run55a(`(function(){ var d = window.__gbTest.docList()[0]; return { v: window.__gbSt('4.1.1').v, dirty: d.dirty, name: d.name }; })()`);
    await run55a(`(function(){ window.__gbSt('4.1.1').v = 'n'; window.__gbTest.touch(); return true; })()`);
    await new Promise(r => setTimeout(r, 650));
    const mid55 = await run55a(`(function(){ var d = window.__gbTest.docList()[0]; return { v: window.__gbSt('4.1.1').v, dirty: d.dirty }; })()`);
    const bodyMid55 = Object.values(store55.bodies).join('\n');
    w55a.webContents.send('app:ask-close', { primary: true });
    await new Promise(r => setTimeout(r, 250));
    const cls55 = await run55a(`({ hidden: document.getElementById('cls').hidden, desc: document.getElementById('clsDesc').textContent })`);
    await run55a(`document.getElementById('clsNo').click(); true`);
    await new Promise(r => setTimeout(r, 600));
    w55a.destroy();
    const bodyAfter55 = Object.values(store55.bodies).join('\n');

    const w55b = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-55b' }
    });
    await w55b.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 1000));
    const after55 = await w55b.webContents.executeJavaScript(`(function(){
      var d = window.__gbTest.docList()[0] || {};
      return { v: window.__gbSt('4.1.1').v, dirty: d.dirty, name: d.name, tag: (document.getElementById('saveTag') || {}).textContent || '', hash: location.hash };
    })()`, true).catch(e => ({ __err: String(e && e.message || e) }));
    w55b.destroy();

    mocks.autoGetMock = null; mocks.autoPatchMock = null;
    try { ipcMain.removeHandler('open-project'); } catch (e) { }
    try { ipcMain.removeHandler('file:read'); } catch (e) { }
    try { ipcMain.removeHandler('app:close'); } catch (e) { }
    const ok55 = !!(before55 && before55.v === 'y' && before55.dirty === false &&
      mid55 && mid55.v === 'n' && mid55.dirty === true && /"v":"n"/.test(bodyMid55) &&
      cls55 && cls55.hidden === false && /丢弃/.test(cls55.desc) &&
      closePayload55 && closePayload55.save === false && closePayload55.forget === true &&
      /"v":"y"/.test(bodyAfter55) && !/"v":"n"/.test(bodyAfter55) &&
      after55 && after55.v === 'y' && after55.dirty === false &&
      after55.name === '回归不保存丢弃.gbr' && after55.tag === '已保存到项目文件' && (after55.hash || '#/') === '#/');
    report('关闭点「不保存」真正丢弃改动：恢复 .gbr 上次保存内容，自动存档同步回滚，重启后不是改后的值', ok55,
      JSON.stringify({ before55, mid55, cls55, closePayload55, after55, bodyAfter55: bodyAfter55.slice(0, 140) }));
  } catch (e) { report('关闭不保存丢弃改动回归', false, String(e && e.stack || e)); }

  /* 56. 全部一起导出：记住上次文件夹、检测同名旧文件并给出覆盖/改名/取消选项 */
  try {
    const eu = require('../../desktop/export-util.js');
    const dir56 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-export56-'));
    const names56 = ['一起导出测试_预评价自评估报告.docx', '一起导出测试-绿色专篇（设计阶段）.docx', '一起导出测试-绿色建筑施工图审查报告.docx'];
    fs.writeFileSync(path.join(dir56, names56[0]), 'old-self');
    fs.writeFileSync(path.join(dir56, names56[1]), 'old-sz');
    const defs56 = { self: { label: '自评估报告' }, shenzhen: { label: '绿色专篇（设计阶段）' }, review: { label: '施工图审查报告' } };
    const items56 = names56.map((fileName, k) => ({ kind: ['self', 'shenzhen', 'review'][k], fileName }));
    const plans56 = eu.planTargets(dir56, items56, defs56);
    const existing56 = eu.scanExisting(plans56);
    const list56 = eu.fmtExistingList(existing56);
    fs.writeFileSync(path.join(dir56, '~$临时锁文件.docx'), 'lock');
    fs.writeFileSync(path.join(dir56, '其他说明.txt'), 'txt');
    fs.writeFileSync(path.join(dir56, '已有其他报告.docx'), 'other');
    const docxAll56 = eu.listDocx(dir56, 10);
    const docx56 = eu.listDocx(dir56, 2);
    const docxText56 = eu.fmtDocxList(docx56);
    const docxOk = docxAll56.total === 3 && docxAll56.items.length === 3 &&
      docxAll56.items.every(x => /\.docx$/i.test(x.name) && !/^~\$/.test(x.name)) &&
      docx56.items.length === 2 && docx56.truncated === true && docxText56.indexOf('其余 1 个未列出') >= 0;
    const used56 = new Set(plans56.map(p => p.name.toLowerCase()));
    const ren1 = eu.uniquePathFor(dir56, names56[0], used56);
    fs.writeFileSync(path.join(dir56, ren1), 'new-self');
    const ren2 = eu.uniquePathFor(dir56, names56[0], used56);
    const renOk = ren1 === '一起导出测试_预评价自评估报告（2）.docx' && ren2 === '一起导出测试_预评价自评估报告（3）.docx';
    const planOk = plans56.length === 3 && new Set(plans56.map(p => p.name.toLowerCase())).size === 3;
    const existOk = existing56.length === 2 && existing56[0].name === names56[0] && existing56[0].mtime > 0 &&
      list56.indexOf(names56[0]) >= 0 && list56.indexOf(names56[1]) >= 0;
    const mainSrc56 = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const appSrc56 = readAppSource();
    const preloadSrc56 = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const htmlSrc56 = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
    const wireOk = srcHas(mainSrc56, "const EXPORT_UTIL = require('./export-util.js')") &&
      srcRe(mainSrc56, /defaultPath:\s*lastExportDir\(\)/) &&
      srcHas(mainSrc56, "ipcMain.handle('export:list-dir'") &&
      srcHas(mainSrc56, "ipcMain.handle('export:mkdir'") &&
      srcHas(mainSrc56, "EXPORT_UTIL.planTargets(dir, list, defs)") &&
      srcRe(mainSrc56, /chosenDir[\s\S]{0,1800}conflictMode = requestedMode === 'rename' \? 'rename' : 'overwrite'/) &&
      srcRe(mainSrc56, /EXPORT_UTIL\.listDocx\(dir,\s*15\)/) &&
      srcHas(mainSrc56, "文件夹里已有的 Word 文档") &&
      srcHas(mainSrc56, "EXPORT_UTIL.uniquePathFor(dir, p.name, usedLower)") &&
      srcHas(mainSrc56, "rememberExportDir(dir)") &&
      srcRe(preloadSrc56, /exportListDir:\s*\(payload\) => (?:ipcRenderer\.)?invoke\('export:list-dir'/) &&
      srcRe(preloadSrc56, /exportMkdir:\s*\(payload\) => (?:ipcRenderer\.)?invoke\('export:mkdir'/) &&
      srcHas(htmlSrc56, "id=\"expPick\"") && srcHas(htmlSrc56, "id=\"expFiles\"") && srcHas(htmlSrc56, "id=\"expFolders\"") &&
      srcHas(appSrc56, "function expConflictMap()") && srcHas(appSrc56, "function expConfirmExport()") &&
      srcRe(appSrc56, /r\.overwritten[\s\S]{0,220}已覆盖[\s\S]{0,220}r\.renamed[\s\S]{0,120}自动改名/);
    try { fs.rmSync(dir56, { recursive: true, force: true }); } catch (e) { }
    report('全部一起导出：记住上次输出文件夹、应用内窗口列出文件夹与已有 docx 并标出覆盖/自动改名，旧的系统选择框流程保留兜底',
      !!(planOk && existOk && renOk && wireOk && docxOk),
      JSON.stringify({ planOk, existOk, renOk, wireOk, docxOk, existing56, list56, docxAll56, docx56, ren1, ren2 }));
  } catch (e) { report('全部一起导出冲突检测回归', false, String(e && e.stack || e)); }

  /* 57. 深圳专篇补充资料卡 + 基本规定第 1/4/5 条自动读取（7.2.14、5.2.1、表 2 自评情况） */
  try {
    const sz57 = await run(`(function(){
      var T = window.__gbTest;
      T.docNew();
      T.szApplyDesc({ type: '公共建筑' });
      function setTk(sel, val) {
        var el = document.querySelector(sel);
        if (!el) return false;
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      var tkOk = setTk('[data-tk="0.a"]', '全部装修') && setTk('[data-tk="4.a"]', '20%') && setTk('[data-tk="7.a"]', '6 级');
      var auto0 = T.szAutoBasic();
      var ev714 = window.__gbSt('7.2.14').ev = window.__gbSt('7.2.14').ev || {};
      ev714.mc0_0 = true; ev714.m1_0 = '100'; ev714.m1_1 = '100'; ev714.m1_2 = '100';
      ev714.mc2_0 = true; ev714.mc3_0 = true; ev714.m4_0 = '30000'; ev714.m4_1 = '30000'; ev714.m4_2 = '100';
      var ev521 = window.__gbSt('5.2.1').ev = window.__gbSt('5.2.1').ev || {};
      ev521.t2_1_0_1 = '卧室'; ev521.t2_1_1_1 = '0.1'; ev521.t2_1_3_1 = '0.04'; ev521.t2_1_5_1 = '0.01';
      ev521.t2_1_7_1 = '0.3'; ev521.t2_1_9_1 = '150';
      var dPub = T.szData();
      T.szApplyDesc({ type: '住宅建筑' });
      var dRes = T.szData();
      var card = document.getElementById('szCard');
      var keys = card ? Array.prototype.map.call(card.querySelectorAll('[data-sz]'), function (x) { return x.getAttribute('data-sz'); }) : [];
      function setSz(k, v) {
        var el = card && card.querySelector('[data-sz="' + k + '"]');
        if (!el) return false;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      var inputOk = setSz('areaAbove', '30000') && setSz('areaBelow', '6000') && setSz('dailyWater', '0.65');
      var Z = T.szZ();
      var dFin = T.szData();
      var rv = T.rvData();
      return {
        tkOk: tkOk, auto0: auto0, keys: keys, inputOk: inputOk, Z: Z,
        pubBasic: dPub.basic, pubBasicMeasures: dPub.basicMeasures, pubProjEmpty: !dPub.project || Object.keys(dPub.project).length === 0,
        resBasic: dRes.basic,
        finBasic: dFin.basic, finM1: (dFin.basicMeasures || {})['1'], finM4: (dFin.basicMeasures || {})['4'], finM5: (dFin.basicMeasures || {})['5'], finM11: (dFin.basicMeasures || {})['11'],
        areaText: (rv.project && rv.project.areaText) || '',
        cardText: card ? card.textContent : '', hasDescBtn: !!document.getElementById('btnSzDesc')
      };
    })()`);
    const a57 = sz57.auto0 || {};
    const pb = sz57.pubBasic || {}, rb = sz57.resBasic || {}, fb = sz57.finBasic || {};
    const ok57 = !!(sz57.tkOk && a57.airTight === '6' && a57.pollutantReduce === '20' && a57.decoPub === '全部装修' &&
      sz57.keys.join(',') === 'areaAbove,areaBelow,areaTotal,dailyWater' &&
      sz57.pubProjEmpty && pb.decoPub === '所有部位' && !pb.decoRes && pb.pollutantReduce === '20' && pb.airTight === '6' &&
      sz57.pubBasicMeasures && /公共建筑装修区域为所有部位/.test((sz57.pubBasicMeasures['1'] || {}).measure || '') &&
      /较GB\/T 18883规定限值降低20%以上，满足标准5\.2\.1条第1款降低20%的要求/.test((sz57.pubBasicMeasures['4'] || {}).measure || '') &&
      /外窗气密性能为6级/.test((sz57.pubBasicMeasures['5'] || {}).measure || '') &&
      !rb.decoPub && rb.decoRes === '全部装修' &&
      sz57.inputOk && sz57.Z && sz57.Z.areaAbove === '30000' && sz57.Z.areaBelow === '6000' && sz57.Z.dailyWater === '0.65' &&
      fb.dailyWater === '0.65' && /平均日生活用水量为0\.65/.test((sz57.finM11 || {}).measure || '') &&
      /地上30000m2，地下6000m2/.test(sz57.areaText || '') &&
      /深圳专篇补充资料/.test(sz57.cardText || '') && !sz57.hasDescBtn);
    report('深圳专篇补充资料卡：只放 4 个手填字段且无上传按钮；基本规定第 1/4/5 条自动读取 7.2.14、5.2.1 与表 2 自评情况，手填面积/日用水量同步到审查报告与专篇',
      ok57, JSON.stringify({ ok57, auto0: a57, keys: sz57.keys, pubBasic: pb, resBasic: rb, finBasic: fb,
        pubBasicMeasures: sz57.pubBasicMeasures, areaText: sz57.areaText, Z: sz57.Z, inputOk: sz57.inputOk, hasDescBtn: sz57.hasDescBtn }));
  } catch (e) { report('深圳专篇补充资料卡回归', false, String(e && e.stack || e)); }

  /* 58. 多模板第一版：通用填充引擎、模板库与前端模板管理窗口 */
  try {
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const TPL = require('../../desktop/template-engine.js');
    const STORE = require('../../desktop/template-store.js');
    function xp(t) { return '<w:p><w:r><w:t xml:space="preserve">' + String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</w:t></w:r></w:p>'; }
    function xc(t) { return '<w:tc>' + xp(t) + '</w:tc>'; }
    function xr(cells) { return '<w:tr>' + cells.map(xc).join('') + '</w:tr>'; }
    const tplXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      xp('项目名称：________') + xp('建设单位：') +
      xp('总得分：{{总得分}} 日期：{{日期}} 未知：{{未知字段}}') +
      '<w:tbl>' + xr(['项目名称', '']) + xr(['建筑类型', '_']) +
      xr(['条文号', '条文标题', '自评得分', '审查结论', '技术措施', '证明材料']) +
      xr(['5.1.1', '室内空气', '', '', '', '']) + xr(['5.2.1', '装修', '', '', '', '']) + '</w:tbl>' +
      '<w:tbl>' + xr(['条文', '5.1.1', '5.2.1', '总计']) + xr(['得分', '', '', '']) + '</w:tbl>' +
      '</w:body></w:document>';
    const zipT = new JSZip();
    zipT.file('word/document.xml', tplXml);
    zipT.file('word/header1.xml', '<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' + xp('{{项目名称}} 页眉') + '</w:hdr>');
    zipT.file('word/settings.xml', '<?xml version="1.0"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:documentProtection w:edit="readOnly" w:enforcement="1"/></w:settings>');
    const tplBuf = await zipT.generateAsync({ type: 'nodebuffer' });
    const tplFile = path.join(PROFILE, '自定义模板样本.docx');
    fs.writeFileSync(tplFile, tplBuf);
    const an = await TPL.analyzeBuffer(tplBuf);
    const analysisOk = an.summary.placeholders === 3 && an.summary.supportedPlaceholders === 2 &&
      an.summary.fields >= 4 && an.summary.clauseTables === 2 && an.usable === true &&
      an.placeholders.some(function (p) { return p.token === '未知字段' && p.supported === false; });
    const sem = {
      project: { name: '模板测试项目', builder: '测试建设单位', partners: '测试设计单位\n测试咨询单位', reviewUnit: '测试审图单位', type: '住宅建筑', addr: '深圳市南山区' },
      summary: { q: 66.5, starLabel: '二星级' },
      clauses: {
        '5.1.1': { kind: 'control', status: 'y', title: '室内空气', materials: ['检测报告', '设计图纸'] },
        '5.2.1': { kind: 'score', score: 12, title: '装修', measure: '采用环保材料', materials: ['检测报告'] }
      }
    };
    const fr = await TPL.fillBuffer(tplBuf, 'self', sem);
    const outZip = await JSZip.loadAsync(fr.buf);
    const outXml = await outZip.file('word/document.xml').async('string');
    const outHead = await outZip.file('word/header1.xml').async('string');
    const outSet = await outZip.file('word/settings.xml').async('string');
    const outTbls = (srcMatch(outXml, /<w:tbl>[\s\S]*?<\/w:tbl>/g) || []).map(function (t) { return TPL._internals.tableGrid(t); });
    const cell = function (ti, r, c) { return (outTbls[ti] && outTbls[ti][r] && outTbls[ti][r][c]) || ''; };
    const fillOk = srcHas(outXml, "项目名称：模板测试项目") && srcHas(outXml, "总得分：66.5") && srcRe(outXml, /{{总得分}}/) === false &&
      cell(0, 0, 1) === '模板测试项目' && cell(0, 1, 1) === '住宅建筑' &&
      cell(0, 3, 2) === '满足' && cell(0, 3, 3) === '满足' &&
      cell(0, 4, 2) === '12' && cell(0, 4, 3) === '12' && cell(0, 4, 4) === '采用环保材料' && cell(0, 4, 5) === '检测报告' &&
      cell(1, 1, 2) === '12' && srcHas(outHead, "模板测试项目 页眉") && !srcHas(outSet, "documentProtection") &&
      fr.stats.fields >= 4 && fr.stats.placeholders === 3 && fr.stats.headers === 1 &&
      fr.stats.leftover.indexOf('未知字段') >= 0 && fr.stats.clauseRows >= 2;
    report('通用模板引擎：占位符、段落/表格字段、逐行与横排条文表、页眉、去保护、未知占位符统计',
      !!(analysisOk && fillOk), JSON.stringify({ analysisOk: analysisOk, fillOk: fillOk, sum: an.summary, stats: fr.stats, t0: outTbls[0], t1: outTbls[1] }));

    const storeDir = path.join(PROFILE, 'tpl-store');
    const a1 = await STORE.addTemplate(storeDir, 'self', tplFile, '');
    const a2 = await STORE.addTemplate(storeDir, 'self', tplFile, '');
    const l1 = STORE.listTemplates(storeDir, 'self');
    const act0 = STORE.getActiveTemplate(storeDir, 'self');
    STORE.setActive(storeDir, 'self', a1.template && a1.template.id);
    const act1 = STORE.getActiveTemplate(storeDir, 'self');
    const l2 = STORE.listTemplates(storeDir, 'self');
    const rm = STORE.removeTemplate(storeDir, 'self', a1.template && a1.template.id);
    const act2 = STORE.getActiveTemplate(storeDir, 'self');
    let builtinDelErr = false;
    try { STORE.removeTemplate(storeDir, 'self', 'builtin'); } catch (e) { builtinDelErr = true; }
    const storeOk = a1.ok && a1.existed === false && a2.existed === true && a2.template.id === a1.template.id &&
      l1.length === 2 && act0.builtin === true && act1.builtin === false && act1.id === a1.template.id &&
      l2.filter(function (x) { return x.active; }).length === 1 && l2.some(function (x) { return x.id === a1.template.id && x.active; }) &&
      rm.ok && rm.activeReset === true && act2.builtin === true && builtinDelErr && STORE.listTemplates(storeDir, 'self').length === 1;
    report('模板库：三类独立目录、同文件去重、设为当前、删除当前回退内置、内置不可删除',
      storeOk, JSON.stringify({ a1: a1.ok, a2: a2.existed, l1: l1.length, act0: act0.id, act1: act1.id, act2: act2.id, rm: rm, builtinDelErr: builtinDelErr }));

    /* 前端模板管理窗口与语义数据 */
    const customTpl = {
      id: 'tpl_demo_1', name: '我的自评估模板', builtin: false, active: true, createdAt: Date.now(), size: 12345,
      originalName: '我的自评估模板.docx',
      ai: { status: 'ok', model: 'test-model', fields: 2, tables: 1 },
      analysis: {
        summary: { placeholders: 2, supportedPlaceholders: 2, fields: 6, clauseTables: 1, clauseRows: 8 },
        placeholders: [{ token: '项目名称', supported: true }, { token: '5.1.1.得分', supported: true }],
        fields: [{ label: '项目名称' }, { label: '建设单位' }],
        clauseTables: 1, usable: true
      }
    };
    const builtinSelf = { id: 'builtin', name: '内置自评估模板', builtin: true, active: false, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } };
    const builtinSz = { id: 'builtin', name: '内置绿色专篇模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } };
    const builtinRv = { id: 'builtin', name: '内置审查报告模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } };
    mocks.tplMockList = {
      ok: true,
      kinds: [
        { key: 'self', label: '自评估报告', activeId: 'tpl_demo_1', activeName: '我的自评估模板', templates: [builtinSelf, customTpl] },
        { key: 'shenzhen', label: '绿色专篇（设计阶段）', activeId: 'builtin', activeName: '内置绿色专篇模板', templates: [builtinSz] },
        { key: 'review', label: '施工图审查报告', activeId: 'builtin', activeName: '内置审查报告模板', templates: [builtinRv] }
      ],
      help: {
        placeholders: [{ token: '{{项目名称}}', desc: '项目名称' }, { token: '{{5.1.1.得分}}', desc: '条文得分或控制项结论' }],
        autoRules: ['表格里出现条文号且表头有得分/结论/措施时按条文号自动填。']
      }
    };
    await run(`window.__gbTest.openTemplateManager('self')`);
    await new Promise(r => setTimeout(r, 180));
    const ui1 = await run(`(function(){
      var root = document.getElementById('tplMg'), body = document.getElementById('tplBody');
      return { hidden: root.hidden, tabs: root.querySelectorAll('.tpl-tab').length, text: body ? body.textContent : '',
        hasCur: /当前导出模板：我的自评估模板/.test(body.textContent || ''),
        hasAnalysis: /识别结果：占位符 2 个（支持 2）/.test(body.textContent || ''),
        hasAi: /模型补漏：新增字段 2 个、条文表 1 张/.test(body.textContent || ''),
        hasRemap: !!body.querySelector('[data-tpl-act="remap"]') && /重新补漏/.test((body.querySelector('[data-tpl-act="remap"]') || {}).textContent || ''),
        hasHelp: body.textContent.indexOf('{{项目名称}}') >= 0 };
    })()`);
    const ui2 = await run(`(function(){
      var root = document.getElementById('tplMg');
      var tab = root.querySelector('[data-tpl-kind="shenzhen"]');
      if (tab) tab.click();
      var body = document.getElementById('tplBody');
      var out = { tabOn: !!root.querySelector('[data-tpl-kind="shenzhen"].on'), text: body ? body.textContent : '' };
      document.getElementById('tplX').click();
      out.closed = document.getElementById('tplMg').hidden;
      return out;
    })()`);
    const semOut = await run(`(function(){
      var T = window.__gbTest;
      T.rvSetProj({ name: '语义测试项目', builder: '语义建设单位', partners: '语义设计单位', level: '二星级' });
      var s511 = window.__gbSt('5.1.1'); s511.v = 'y';
      var self = T.selfSemantic(), sz = T.szSemantic(), rv = T.rvSemantic();
      return { selfName: self.project.name, selfBuilder: self.project.builder, selfLevel: self.summary.starLabel,
        ctl: self.clauses['5.1.1'].status, ctlKind: self.clauses['5.1.1'].kind, n: Object.keys(self.clauses).length,
        q: self.summary.q, szName: sz.project.name, szStage: sz.summary.stage, rvName: rv.project.name, rvStage: rv.summary.stage,
        hasSzMeasure: !!(sz.clauses['5.2.1'] && typeof sz.clauses['5.2.1'].measure === 'string'),
        hasRvClause: !!(rv.clauses['7.1.1'] || rv.clauses['4.1.1']) };
    })()`);
    mocks.tplMockList = null;
    report('模板管理窗口：三个模板页签加智能识别页签、自定义当前模板、识别摘要、模型补漏状态、占位符说明与语义数据构建',
      !!(ui1 && !ui1.hidden && ui1.tabs === 4 && ui1.hasCur && ui1.hasAnalysis && ui1.hasAi && ui1.hasRemap && ui1.hasHelp &&
        ui2 && ui2.tabOn && /当前导出模板：内置绿色专篇模板/.test(ui2.text || '') && ui2.closed &&
        semOut && semOut.selfName === '语义测试项目' && semOut.selfBuilder === '语义建设单位' &&
        semOut.selfLevel === '二星级' && semOut.ctl === 'y' && semOut.ctlKind === 'control' && semOut.n > 100 &&
        semOut.szName === '语义测试项目' && semOut.szStage === '设计阶段' && semOut.rvName === '语义测试项目' &&
        semOut.rvStage === '施工图审查' && semOut.hasSzMeasure && semOut.hasRvClause),
      JSON.stringify({ ui1: { hidden: ui1 && ui1.hidden, tabs: ui1 && ui1.tabs, hasCur: ui1 && ui1.hasCur, hasAnalysis: ui1 && ui1.hasAnalysis, hasAi: ui1 && ui1.hasAi, hasRemap: ui1 && ui1.hasRemap, hasHelp: ui1 && ui1.hasHelp },
        ui2: { tabOn: ui2 && ui2.tabOn, closed: ui2 && ui2.closed, okText: /当前导出模板：内置绿色专篇模板/.test((ui2 && ui2.text) || '') }, semOut: semOut }));

    /* 58b. 50378 导出等级口径统一：以软件里的项目自评等级为准，计算等级只用于提示，不覆盖用户选择 */
    const levelMix58 = await run(`(function(){
      try {
        var T = window.__gbTest; T.docNew();
        window.GB_DATA.clauses.forEach(function(c){
          var st = window.__gbSt(c.id);
          if (!st) return;
          if (c.type === 'control') { st.v = 'y'; }
          else if (c.type !== 'note' && !c.preNo) {
            var cd = T.clause(c.id), cap = Math.round((cd && cd.cap) || 0);
            if (cap > 0) { st.q = cap; st.ql = 'q'; }
          }
        });
        T.rvSetProj({ name: '等级口径回归项目', builder: '测试建设单位', type: '公共建筑', level: '一星级' });
        var tot = T.totals(), gi = T.calcGradeInfo(tot);
        var self = T.selfSemantic(), sz = T.szSemantic(), rv = T.rvSemantic();
        var rvData = T.rvData(), szData = T.szData();
        return { valid: gi.valid, actual: gi.label, finalStar: tot.finalStar,
          selfP: self.project.level, selfS: self.summary.starLabel,
          szP: sz.project.level, szS: sz.summary.starLabel,
          rvP: rv.project.level, rvS: rv.summary.starLabel, rvCoverStar: rvData.cover.star,
          szSummaryStar: szData.summary && szData.summary.starLabel };
      } catch (e) { return { __err: String(e && e.stack || e) }; }
    })()`);
    const TPL58 = require('../../desktop/template-engine.js');
    const vals58 = TPL58._internals.makeValues('self', {
      project: { name: '等级混用模板测试', level: '三星级' },
      summary: { q: 80, starLabel: '二星级', finalStar: 2 },
      clauses: {}
    });
    const vals58Blank = TPL58._internals.makeValues('self', {
      project: { name: '未选自评等级模板测试', level: '' },
      summary: { q: 80, starLabel: '', finalStar: 2 },
      clauses: {}
    });
    const levelMixOk58 = !!(levelMix58 && !levelMix58.__err && levelMix58.valid === true && levelMix58.actual && levelMix58.actual !== '一星级' &&
      levelMix58.selfP === '一星级' && levelMix58.selfS === '一星级' &&
      levelMix58.szP === '一星级' && levelMix58.szS === '一星级' &&
      levelMix58.rvP === '一星级' && levelMix58.rvS === '一星级' &&
      levelMix58.rvCoverStar === 1 && levelMix58.szSummaryStar === '一星级' &&
      vals58.level === '三星级' && vals58.star === '三星级' &&
      vals58['project.level'] === '三星级' && vals58['summary.star'] === '三星级' &&
      vals58Blank.level === '' && vals58Blank.star === '' &&
      vals58Blank['project.level'] === '' && vals58Blank['summary.star'] === '');
    report('50378 导出等级口径统一：各报告/自定义模板均以项目自评等级为准，计算等级只提示不覆盖；未选等级不自动回填计算等级',
      levelMixOk58, JSON.stringify({ levelMix58: levelMix58, vals58: { level: vals58.level, star: vals58.star, pl: vals58['project.level'], ss: vals58['summary.star'] }, vals58Blank: { level: vals58Blank.level, star: vals58Blank.star } }));
  } catch (e) { report('多模板第一版回归', false, String(e && e.stack || e)); }

  /* 58c. 自评估报告内置模板：封面/自评总述两处星级/表2 自评星级都与项目自评等级一致；
     首页仍显示按当前数据计算的等级提示，不自动改用户选择 */
  try {
    const lvExport58c = await run(`(function(){
      var T = window.__gbTest; T.docNew();
      window.GB_DATA.clauses.forEach(function (c) {
        var st = window.__gbSt(c.id);
        if (!st) return;
        if (c.type === 'control') st.v = 'y';
        else if (c.type !== 'note' && !c.preNo) {
          var cd = T.clause(c.id), cap = Math.round((cd && cd.cap) || 0);
          if (cap > 0) { st.q = cap; st.ql = 'q'; }
        }
      });
      T.rvSetProj({ name: '自评等级导出回归项目', builder: '测试建设单位', type: '公共建筑', level: '二星级' });
      var tot = T.totals(), gi = T.calcGradeInfo(tot);
      var F = window.__gbFills();
      var starLoc = window.GB_DATA.meta.loc.t2.star;
      var t2f = F.filter(function (x) { return x.t === 'text' && x.l === starLoc; })[0] || {};
      var pf = F.filter(function (x) { return x.t === 'paraFill' && /加权总得分达到点击填写星级的标准/.test(x.old || ''); })[0] || {};
      var coverLoc = (window.GB_DATA.meta.loc.cover.filter(function (x) { return x.key === 'level'; })[0] || {}).loc;
      var coverLv = F.filter(function (x) { return x.t === 'text' && x.l === coverLoc; })[0] || {};
      return { giValid: gi.valid, giLabel: gi.label, finalStar: tot.finalStar,
        t2: t2f.v, pf: pf.vals || [], cover: coverLv.v, starLoc: starLoc,
        pfOld: pf.old || '' };
    })()`);
    await run(`location.hash = '#/c/7/7.2.15'`);
    await new Promise(r => setTimeout(r, 120));
    await run(`location.hash = '#/'`);
    await new Promise(r => setTimeout(r, 280));
    const lvUi58c = await run(`(function(){
      var row = document.querySelector('#view table.tbl tr.total');
      var h = document.getElementById('gradeHint');
      var big = document.querySelector('#view .hero .card:last-child .pill');
      return { row: row ? row.textContent : '', hint: h ? h.textContent : '', big: big ? big.textContent : '',
        levelSel: (document.querySelector('#view [data-p="level"]') || {}).value || '' };
    })()`);
    const eng58c = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZip58c = require('../../desktop/lib/jszip.min.js');
    const tpl58c = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const out58c = path.join(PROFILE, 'level-export-58c.docx');
    const miniFills58c = [
      { t: 'paraFill', old: lvExport58c.pfOld, vals: lvExport58c.pf },
      { t: 'text', l: lvExport58c.starLoc, v: lvExport58c.t2, ph: '点击填写' }
    ];
    const res58c = await eng58c.fillTemplate(tpl58c, miniFills58c, out58c);
    const zip58c = await JSZip58c.loadAsync(fs.readFileSync(out58c));
    const xml58c = await zip58c.file('word/document.xml').async('string');
    const paras58c = [...xml58c.matchAll(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g)].map(m => {
      let o = ''; for (const mm of m[0].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) o += mm[1];
      return o;
    });
    const sumPara58c = paras58c.find(x => x.indexOf('绿色建筑技术要求满足') >= 0) || '';
    const cs58c = eng58c.indexCells(xml58c);
    const seg58c = xml58c.slice(cs58c[lvExport58c.starLoc][0], cs58c[lvExport58c.starLoc][1]);
    let cellTxt58c = ''; for (const mm of seg58c.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) cellTxt58c += mm[1];
    /* 深圳专篇结论句也以项目自评等级为准（starLabel 覆盖旧 finalStar） */
    const szTpl58c = path.join(ROOT, 'desktop', 'assets', 'shenzhen-zhuangpian.docx');
    const szEng58c = require('../../desktop/shenzhen-engine.js');
    const szOut58c = await szEng58c.fillBuffer(fs.readFileSync(szTpl58c), {
      project: {}, basic: {}, summary: { q: 80, finalStar: 3, starLabel: '二星级', allCtl: true, ctlN: 0, ctlPending: 0 },
      hasData: true, chapters: {}, scores: {}, clauses: {}, basicMeasures: {}, pollutantRow: []
    });
    const szXml58c = await (await JSZip58c.loadAsync(szOut58c.buf)).file('word/document.xml').async('string');
    let szAll58c = ''; for (const mm of szXml58c.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) szAll58c += mm[1];
    const ok58c = !!(lvExport58c.giValid && lvExport58c.finalStar === 3 &&
      lvExport58c.t2 === '二星级' && lvExport58c.cover === '二星级' &&
      lvExport58c.pf.length === 2 && lvExport58c.pf[0] === '二' && lvExport58c.pf[1] === '二' &&
      lvExport58c.starLoc != null && res58c.skipped === 0 &&
      sumPara58c.includes('满足二星级要求') && sumPara58c.includes('达到二星级的标准') && !/点击填写/.test(sumPara58c) &&
      cellTxt58c.trim() === '二星级' &&
      lvUi58c.levelSel === '二星级' && /自评星级：二星级/.test(lvUi58c.row) &&
      /按当前数据已达到：三星级/.test(lvUi58c.hint) && /按当前数据：三星级/.test(lvUi58c.big) &&
      szAll58c.includes('达到设计预评价二星级的标准') && !szAll58c.includes('达到设计预评价三星级的标准'));
    report('自评估报告等级口径：封面/自评总述两处星级/表2 均按项目自评等级导出，首页保留计算等级提示且不自动改用户等级',
      ok58c, JSON.stringify({ lvExport58c, lvUi58c, sumPara58c: sumPara58c.slice(0, 120), cellTxt58c, skipped: res58c.skipped,
        szHit: /达到设计预评价[^的]*的标准/.exec(szAll58c) || [] }));
  } catch (e) { report('自评估报告等级口径回归', false, String(e && e.stack || e)); }

  /* 59. 多模板：本地规则优先 + 大模型补漏映射（校验、填充、缓存与界面） */
  try {
    const JSZip = require('../../desktop/lib/jszip.min.js');
    const TPL = require('../../desktop/template-engine.js');
    const STORE = require('../../desktop/template-store.js');
    function xp(t) { return '<w:p><w:r><w:t xml:space="preserve">' + String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</w:t></w:r></w:p>'; }
    function xc(t) { return '<w:tc>' + xp(t) + '</w:tc>'; }
    function xr(cells) { return '<w:tr>' + cells.map(xc).join('') + '</w:tr>'; }
    function xt(rows) { return '<w:tbl>' + rows.map(xr).join('') + '</w:tbl>'; }
    const aiXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      xp('项目名称：________') +
      xp('本工程名称：________') +
      xp('项目业主：________') +
      xp('日期：{{日期}}') +
      xt([['业主单位', ''], ['建筑类型', '住宅建筑']]) +
      xt([['条款', '自评分值', '是否达标', '设计做法', '附件资料'],
        ['5.1.1', '', '', '', ''], ['5.2.1', '', '', '', '']]) +
      xt([['项目', '5.1.1', '5.2.1'], ['自评项', '', ''], ['做法', '', '']]) +
      '</w:body></w:document>';
    const z = new JSZip();
    z.file('word/document.xml', aiXml);
    const buf = await z.generateAsync({ type: 'nodebuffer' });
    const an = await TPL.analyzeBuffer(buf);
    const outline = await TPL.outlineForAI(buf);
    const msgs = TPL.aiMapMessages('self', outline, an);
    const promptOk = outline.paragraphs.length === 4 && outline.tables.length === 3 &&
      outline.paragraphs[1].block === 1 && /本工程名称/.test(outline.paragraphs[1].text) &&
      msgs.length === 2 && /project\.name/.test(msgs[1].content) && /本工程名称/.test(msgs[1].content);
    let parseOk = false, badParse = false;
    try { badParse = false; const p1 = TPL.parseAiMapResponse('```json\n{"fields":[{"block":1,"key":"project.name"}],"clauseTables":[]}\n```'); parseOk = p1.fields.length === 1 && p1.clauseTables.length === 0; }
    catch (e) { parseOk = false; }
    try { TPL.parseAiMapResponse('不是 JSON'); } catch (e) { badParse = true; }
    const rawMap = {
      fields: [
        { block: 1, row: null, col: null, key: 'project.name', label: '本工程名称' },
        { block: 2, key: 'project.builder', label: '项目业主' },
        { block: 4, row: 0, col: 1, key: 'project.builder', label: '业主单位' },
        { block: 999, key: 'project.name', label: '越界' },
        { block: 0, key: 'not.allowed', label: '未知字段' },
        { block: 5, row: 0, col: 0, key: 'project.name', label: '条款' },
        { block: 4, row: 0, col: 0, key: 'project.name', label: '业主单位' },
        { block: 1, row: 0, col: 0, key: 'project.name', label: '类型不符' },
        { block: 0, key: 'project.builder', label: '项目名称' },
        { block: 4, row: 1, col: 1, key: 'project.builder', label: '建筑类型' }
      ],
      clauseTables: [
        { block: 5, mode: 'row', headerRow: 0, clauseCol: 0, columns: { score: 1, status: 2, measure: 3, materials: 4 } },
        { block: 4, mode: 'row', headerRow: 0, clauseCol: 0, columns: { score: 1 } },
        { block: 6, mode: 'transposed', headerRow: 0, rowTypes: { '1': 'status', '2': 'measure' } },
        { block: 5, mode: 'row', headerRow: 0, clauseCol: 0, columns: { title: 1 } }
      ]
    };
    const validMap = await TPL.validateAiMap(buf, rawMap);
    const mapOk = validMap.fields.length === 5 && validMap.clauseTables.length === 2 &&
      validMap.fields.some(function (f) { return f.block === 1 && f.key === 'project.name'; }) &&
      validMap.clauseTables.some(function (t) { return t.block === 5 && t.mode === 'row'; }) &&
      validMap.clauseTables.some(function (t) { return t.block === 6 && t.mode === 'transposed'; });
    const sem = {
      project: { name: '模型补漏项目', builder: '模型建设单位', type: '公共建筑' },
      summary: { q: 70, starLabel: '二星级' },
      clauses: {
        '5.1.1': { kind: 'control', status: 'y', title: '室内空气', materials: ['检测报告'] },
        '5.2.1': { kind: 'score', score: 12, title: '装修', measure: '采用环保材料', materials: ['检测报告'] }
      }
    };
    const fr = await TPL.fillBuffer(buf, 'self', sem, validMap);
    const oz = await JSZip.loadAsync(fr.buf);
    const ox = await oz.file('word/document.xml').async('string');
    const ot = (srcMatch(ox, /<w:tbl>[\s\S]*?<\/w:tbl>/g) || []).map(function (t) { return TPL._internals.tableGrid(t); });
    const cl = function (ti, r, c) { return (ot[ti] && ot[ti][r] && ot[ti][r][c]) || ''; };
    const fillOk = srcHas(ox, "项目名称：模型补漏项目") &&
      srcHas(ox, "本工程名称：模型补漏项目") && srcHas(ox, "项目业主：模型建设单位") &&
      srcRe(ox, /日期：\d{4}年\d{2}月/) &&
      cl(0, 0, 1) === '模型建设单位' && cl(0, 1, 1) === '住宅建筑' &&
      cl(1, 1, 1) === '满足' && cl(1, 1, 2) === '满足' && cl(1, 1, 4) === '检测报告' &&
      cl(1, 2, 1) === '12' && cl(1, 2, 2) === '12' && cl(1, 2, 3) === '采用环保材料' && cl(1, 2, 4) === '检测报告' &&
      cl(2, 1, 1) === '满足' && cl(2, 1, 2) === '12' && cl(2, 2, 2) === '采用环保材料' &&
      fr.stats.aiUsed === true && fr.stats.aiFields >= 3 && fr.stats.aiTables === 2;
    report('模型补漏：结构大纲/提示词/解析、映射白名单与目标校验、本地优先且模型补齐段落/单元格/逐行与横排条文表',
      !!(promptOk && parseOk && badParse && mapOk && fillOk),
      JSON.stringify({ promptOk: promptOk, parseOk: parseOk, badParse: badParse, mapOk: mapOk, valid: validMap, fillOk: fillOk, stats: fr.stats, t: ot }));

    const stDir = path.join(PROFILE, 'tpl-ai-store');
    const f = path.join(PROFILE, '模型补漏模板.docx');
    fs.writeFileSync(f, buf);
    const a1 = await STORE.addTemplate(stDir, 'self', f, '');
    STORE.updateTemplateAi(stDir, 'self', a1.template.id, { status: 'ok', model: 'test-model', fields: 5, tables: 2, updatedAt: 123 }, validMap);
    STORE.setActive(stDir, 'self', a1.template.id);
    const mid = STORE.getActiveTemplate(stDir, 'self');
    const meta = STORE.getTemplateMeta(stDir, 'self', a1.template.id);
    const list = STORE.listTemplates(stDir, 'self');
    const custom = list.filter(function (x) { return x.id === a1.template.id; })[0] || {};
    const cacheOk = mid.aiMap && mid.aiMap.fields.length === 5 && mid.aiMap.clauseTables.length === 2 &&
      meta.aiMap && meta.aiMap.fields.length === 5 && custom.ai && custom.ai.status === 'ok' &&
      custom.ai.model === 'test-model' && custom.ai.fields === 5 && custom.ai.tables === 2;
    report('模型补漏缓存：映射写入模板 meta、当前模板导出可读取、模板列表返回补漏状态与数量',
      !!cacheOk, JSON.stringify({ cacheOk: cacheOk, ai: custom.ai, mapFields: mid.aiMap && mid.aiMap.fields && mid.aiMap.fields.length }));

    /* 前端模型补漏按钮与重新补漏 IPC 调用 */
    STORE.removeTemplate(stDir, 'self', a1.template.id);
    mocks.tplMockList = {
      ok: true,
      kinds: [
        { key: 'self', label: '自评估报告', activeId: 'builtin', activeName: '内置自评估模板', templates: [
          { id: 'builtin', name: '内置自评估模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } },
          { id: 'tpl_remap_1', name: '补漏测试模板', builtin: false, active: false, createdAt: Date.now(), size: 1000,
            ai: { status: 'skipped', reason: '未启用智能识别模型' },
            analysis: { summary: { placeholders: 0, supportedPlaceholders: 0, fields: 1, clauseTables: 0, clauseRows: 0 }, placeholders: [], fields: [], clauseTables: 0, usable: true } }
        ] },
        { key: 'shenzhen', label: '绿色专篇（设计阶段）', activeId: 'builtin', activeName: '内置绿色专篇模板', templates: [{ id: 'builtin', name: '内置绿色专篇模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] },
        { key: 'review', label: '施工图审查报告', activeId: 'builtin', activeName: '内置审查报告模板', templates: [{ id: 'builtin', name: '内置审查报告模板', builtin: true, active: true, analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true } }] }
      ],
      help: { placeholders: [], autoRules: [] }
    };
    const updatedList = JSON.parse(JSON.stringify(mocks.tplMockList));
    updatedList.kinds[0].templates[1].ai = { status: 'ok', model: 'test-model', fields: 1, tables: 1 };
    let remapCalls = 0;
    mocks.tplRemapPayload = null;
    mocks.tplUploadPayload = null;
    mocks.tplMockUpload = null;
    mocks.tplMockRemap = function () {
      remapCalls++;
      return { ok: true, ai: { status: 'ok', model: 'test-model', fields: 1, tables: 1 }, templateList: updatedList.kinds[0].templates };
    };
    const prevAiCfg = await run(`localStorage.getItem('gbrpt_ai_cfg_v1')`);
    const prevAiUse = await run(`localStorage.getItem('gbrpt_tpl_ai_use_v1')`);
    await run(`(function(){ try { localStorage.removeItem('gbrpt_ai_cfg_v1'); localStorage.removeItem('gbrpt_tpl_ai_use_v1'); } catch(e){} })()`);
    await run(`window.__gbTest.openTemplateManager('self')`);
    await new Promise(r => setTimeout(r, 180));
    const noModelUi = await run(`(function(){
      var body = document.getElementById('tplBody');
      var sw = document.getElementById('tplAiUse');
      var cfgBtn = body ? body.querySelector('[data-tpl-act="open-ai"]') : null;
      var tabs = Array.prototype.map.call(document.querySelectorAll('#tplTabs .tpl-tab'), function(x){ return x.textContent; });
      return { text: body ? body.textContent : '', hasSwitch: !!sw, disabled: !!(sw && sw.disabled), checked: !!(sw && sw.checked),
        hasCfgBtn: !!cfgBtn, tabs: tabs, title: (document.getElementById('btnTemplate') || {}).textContent || '',
        homeAI: !!document.getElementById('btnAI'), askModal: !!document.getElementById('tplAiAsk') };
    })()`);
    /* 未配置模型：开关置灰、上传直接走本地规则；点模型补漏切到智能识别页签 */
    mocks.tplUploadPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="upload"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 120));
    const noModelUpload = { payload: mocks.tplUploadPayload };
    const remapCallsBeforeNoModel = remapCalls;
    mocks.tplRemapPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="remap"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 180));
    const noModelRemapCalls = remapCalls;
    const noModelRemapPayload = mocks.tplRemapPayload;
    const aiTabState = await run(`(function(){
      var aiPane = document.getElementById('aiPane'), body = document.getElementById('tplBody');
      var onTab = document.querySelector('#tplTabs .tpl-tab.on');
      return { aiVisible: !!(aiPane && !aiPane.hidden), tplHidden: !!(body && body.hidden),
        on: (onTab || {}).textContent || '', hasEngine: !!document.getElementById('aiEngine'),
        hasSaveBtn: !!document.getElementById('aiSaveBtn'), hasOldClose: !!document.getElementById('aiClose'),
        hasMask: !!document.getElementById('aiMask'), sum: (document.getElementById('tplSum') || {}).textContent || '',
        tip: (document.getElementById('tplTip') || {}).textContent || '' };
    })()`);
    /* 页签切换不丢智能识别表单和日志 */
    await run(`(function(){ var m = document.getElementById('aiModel'); if (m) m.value = '草稿模型';
      var lg = document.getElementById('aiLog'); if (lg) lg.textContent = '保留日志';
      document.querySelector('#tplTabs [data-tpl-kind="self"]').click(); })()`);
    await new Promise(r => setTimeout(r, 80));
    const backSelf = await run(`(function(){
      var sw = document.getElementById('tplAiUse');
      return { bodyVisible: !document.getElementById('tplBody').hidden, aiHidden: document.getElementById('aiPane').hidden,
        swDisabled: !!(sw && sw.disabled) };
    })()`);
    await run(`document.querySelector('#tplTabs [data-tpl-kind="ai"]').click()`);
    await new Promise(r => setTimeout(r, 60));
    const aiPreserved = await run(`({ model: (document.getElementById('aiModel') || {}).value, log: (document.getElementById('aiLog') || {}).textContent })`);
    /* 在内嵌智能识别页签保存模型配置，回到模板页签后开关变为可用 */
    await run(`(function(){
      var e = document.getElementById('aiEngine'); e.value = 'custom'; e.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('aiBase').value = 'https://example.test/v1';
      document.getElementById('aiModel').value = 'test-model';
      document.getElementById('aiSaveBtn').click();
    })()`);
    await new Promise(r => setTimeout(r, 80));
    const savedCfgRaw = await run(`localStorage.getItem('gbrpt_ai_cfg_v1')`);
    await run(`document.querySelector('#tplTabs [data-tpl-kind="self"]').click()`);
    await new Promise(r => setTimeout(r, 100));
    const configuredUi = await run(`(function(){
      var sw = document.getElementById('tplAiUse'), body = document.getElementById('tplBody'), hint = document.getElementById('tplAiHint');
      return { text: body ? body.textContent : '', disabled: !!(sw && sw.disabled), checked: !!(sw && sw.checked),
        hintHidden: !!(hint && hint.hidden) };
    })()`);
    /* 轻量开关：开启后上传带 model，关闭后上传带 local；选择被记住 */
    const toggleOn = await run(`(function(){
      var sw = document.getElementById('tplAiUse'); sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true }));
      var hint = document.getElementById('tplAiHint');
      return { stored: localStorage.getItem('gbrpt_tpl_ai_use_v1'), hintHidden: !!(hint && hint.hidden) };
    })()`);
    mocks.tplUploadPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="upload"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 120));
    const upModelPayload = mocks.tplUploadPayload;
    const toggleOff = await run(`(function(){
      var sw = document.getElementById('tplAiUse'); sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true }));
      var hint = document.getElementById('tplAiHint');
      return { stored: localStorage.getItem('gbrpt_tpl_ai_use_v1'), hintHidden: !!(hint && hint.hidden) };
    })()`);
    mocks.tplUploadPayload = null;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="upload"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 120));
    const upLocalPayload = mocks.tplUploadPayload;
    /* 模型补漏按钮：已配置时点击即调用，不再弹询问框 */
    mocks.tplMockList = updatedList;
    mocks.tplRemapPayload = null;
    const remapCallsBeforeClick = remapCalls;
    await run(`(function(){ var b = document.querySelector('#tplBody [data-tpl-act="remap"]'); if (b) b.click(); })()`);
    await new Promise(r => setTimeout(r, 220));
    const afterRemap = await run(`(function(){
      var body = document.getElementById('tplBody');
      var te = document.getElementById('toast');
      return { text: body ? body.textContent : '', toast: te ? te.textContent : '', closed: document.getElementById('tplMg').hidden };
    })()`);
    await run(`(function(){
      var p = ${JSON.stringify(prevAiCfg)}, u = ${JSON.stringify(prevAiUse)};
      try {
        if (p == null) localStorage.removeItem('gbrpt_ai_cfg_v1'); else localStorage.setItem('gbrpt_ai_cfg_v1', p);
        if (u == null) localStorage.removeItem('gbrpt_tpl_ai_use_v1'); else localStorage.setItem('gbrpt_tpl_ai_use_v1', u);
      } catch(e){}
      document.getElementById('tplX').click();
    })()`);
    mocks.tplMockList = null;
    mocks.tplMockRemap = null;
    const switchUiOk = noModelUi && noModelUi.hasSwitch && noModelUi.disabled === true && noModelUi.checked === false &&
      noModelUi.hasCfgBtn === true && noModelUi.askModal === false && noModelUi.homeAI === false &&
      /识别与模板/.test(noModelUi.title || '') &&
      noModelUi.tabs && noModelUi.tabs.join('|') === '智能识别|自评估模板|绿色专篇模板|审查报告模板' &&
      /上传模板时使用大模型补漏/.test(noModelUi.text || '') && /未配置模型/.test(noModelUi.text || '') && /去配置/.test(noModelUi.text || '') &&
      noModelUpload.payload && noModelUpload.payload.aiChoice === 'local' &&
      remapCallsBeforeNoModel === 0 && noModelRemapCalls === 0 && noModelRemapPayload === null &&
      aiTabState.aiVisible === true && aiTabState.tplHidden === true && aiTabState.on === '智能识别' &&
      aiTabState.hasEngine === true && aiTabState.hasSaveBtn === true && aiTabState.hasOldClose === false && aiTabState.hasMask === false &&
      /模型配置与识别选项/.test(aiTabState.sum || '') && /系统安全存储/.test(aiTabState.tip || '') &&
      backSelf.bodyVisible === true && backSelf.aiHidden === true && backSelf.swDisabled === true &&
      aiPreserved.model === '草稿模型' && aiPreserved.log === '保留日志' &&
      savedCfgRaw && /test-model/.test(savedCfgRaw) && /example\.test/.test(savedCfgRaw) &&
      configuredUi.disabled === false && configuredUi.checked === false && configuredUi.hintHidden === true &&
      /当前模型：test-model/.test(configuredUi.text || '') &&
      toggleOn.stored === '1' && toggleOn.hintHidden === false &&
      upModelPayload && upModelPayload.aiChoice === 'model' && upModelPayload.cfg && upModelPayload.cfg.model === 'test-model' &&
      toggleOff.stored === '0' && toggleOff.hintHidden === true &&
      upLocalPayload && upLocalPayload.aiChoice === 'local' && upLocalPayload.cfg && upLocalPayload.cfg.model === 'test-model' &&
      remapCallsBeforeClick === 0 && remapCalls === 1 && mocks.tplRemapPayload && mocks.tplRemapPayload.kind === 'self' &&
      mocks.tplRemapPayload.id === 'tpl_remap_1' && mocks.tplRemapPayload.aiChoice === 'model' &&
      mocks.tplRemapPayload.cfg && mocks.tplRemapPayload.cfg.model === 'test-model' &&
      /模型补漏完成：新增字段 1 个、条文表 1 张/.test(afterRemap.toast || '') &&
      /模型补漏：新增字段 1 个、条文表 1 张/.test(afterRemap.text || '');
    report('统一入口「识别与模板」：4 个页签切换、智能识别内嵌不丢表单和日志、未配置开关置灰并可跳转、上传按开关走本地/模型、模型补漏点击即调用',
      !!switchUiOk, JSON.stringify({ noModelUi: noModelUi, noModelUpload: noModelUpload && noModelUpload.payload && noModelUpload.payload.aiChoice, noModelRemapCalls: noModelRemapCalls, aiTabState: aiTabState, backSelf: backSelf, aiPreserved: aiPreserved, configuredUi: configuredUi && { disabled: configuredUi.disabled, checked: configuredUi.checked, hintHidden: configuredUi.hintHidden, hasModel: /当前模型：test-model/.test(configuredUi.text || '') }, toggleOn: toggleOn, toggleOff: toggleOff, upModel: upModelPayload && { aiChoice: upModelPayload.aiChoice, model: upModelPayload.cfg && upModelPayload.cfg.model }, upLocal: upLocalPayload && { aiChoice: upLocalPayload.aiChoice, model: upLocalPayload.cfg && upLocalPayload.cfg.model }, remapCalls: remapCalls, payload: mocks.tplRemapPayload && { kind: mocks.tplRemapPayload.kind, id: mocks.tplRemapPayload.id, aiChoice: mocks.tplRemapPayload.aiChoice, model: mocks.tplRemapPayload.cfg && mocks.tplRemapPayload.cfg.model }, afterToast: afterRemap && afterRemap.toast }));
  } catch (e) { report('模型补漏映射回归', false, String(e && e.stack || e)); }

  /* 59b. 修改 API 地址后旧 Key 不匹配：界面明确提示需重新输入 Key，保存提示不再误称含 API Key */
  try {
    const prevCfg59b = await run(`localStorage.getItem('gbrpt_ai_cfg_v1')`);
    mocks.secretHasMock = function (base) {
      const cur = String(base || '').trim().replace(/\/+$/, '');
      const same = cur === 'https://old.example/v1';
      return {
        ok: true,
        has: true,
        match: same,
        reason: same ? '' : '已保存的 API Key 绑定原接口地址，当前地址已变更，请重新输入 Key 并保存'
      };
    };
    await run(`(function(){
      var e = document.getElementById('aiEngine'); if (e) { e.value = 'custom'; e.dispatchEvent(new Event('change', { bubbles: true })); }
      var b = document.getElementById('aiBase'); b.value = 'https://old.example/v1'; b.dispatchEvent(new Event('change', { bubbles: true }));
      var m = document.getElementById('aiModel'); if (m) m.value = 'test-model';
      var k = document.getElementById('aiKey'); if (k) k.value = '';
      var s = document.getElementById('aiSaveKey'); if (s) s.checked = true;
    })()`);
    await new Promise(r => setTimeout(r, 120));
    const sameHint = await run(`(function(){
      var k = document.getElementById('aiKey'), w = document.getElementById('aiSecretWarn');
      return { ph: (k && k.placeholder) || '', warnHidden: !!(w && w.hidden), warn: (w && w.textContent) || '' };
    })()`);
    await run(`(function(){
      var b = document.getElementById('aiBase'); b.value = 'https://new.example/v1'; b.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await new Promise(r => setTimeout(r, 120));
    const diffHint = await run(`(function(){
      var k = document.getElementById('aiKey'), w = document.getElementById('aiSecretWarn');
      return { ph: (k && k.placeholder) || '', warnHidden: !!(w && w.hidden), warn: (w && w.textContent) || '',
        mismatched: !!(k && k.getAttribute('data-secret-mismatch') === '1') };
    })()`);
    await run(`document.getElementById('aiSaveBtn').click()`);
    await new Promise(r => setTimeout(r, 120));
    const diffSave = await run(`({ toast: (document.getElementById('toast') || {}).textContent || '',
      ph: (document.getElementById('aiKey') || {}).placeholder || '',
      warnHidden: !!(document.getElementById('aiSecretWarn') || {}).hidden })`);
    await run(`(function(){
      var b = document.getElementById('aiBase'); b.value = 'https://old.example/v1'; b.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await new Promise(r => setTimeout(r, 120));
    const backHint = await run(`(function(){
      var k = document.getElementById('aiKey'), w = document.getElementById('aiSecretWarn');
      return { ph: (k && k.placeholder) || '', warnHidden: !!(w && w.hidden), mismatched: !!(k && k.getAttribute('data-secret-mismatch') === '1') };
    })()`);
    mocks.secretHasMock = null;
    await run(`(function(){ var p = ${JSON.stringify(prevCfg59b)}; try { if (p == null) localStorage.removeItem('gbrpt_ai_cfg_v1'); else localStorage.setItem('gbrpt_ai_cfg_v1', p); } catch(e){} document.getElementById('tplX').click(); })()`);
    const keyOriginUiOk = /已保存在系统安全存储/.test(sameHint.ph) && sameHint.warnHidden === true &&
      diffHint.warnHidden === false && diffHint.mismatched === true &&
      /原接口地址/.test(diffHint.ph) && /重新输入 Key/.test(diffHint.warn) &&
      /API 地址已变更/.test(diffSave.toast) && !/含 API Key/.test(diffSave.toast) &&
      diffSave.warnHidden === false && /重新输入 Key/.test(diffSave.ph) &&
      backHint.warnHidden === true && backHint.mismatched === false && /已保存在系统安全存储/.test(backHint.ph);
    report('API Key 地址变更提示：改 API 地址后占位与警告提示重新输入 Key，保存提示不误称含 Key，改回原地址恢复可用提示',
      keyOriginUiOk, JSON.stringify({ sameHint, diffHint, diffSave, backHint }));
  } catch (eKeyOrigin) { report('API Key 地址变更提示回归', false, String(eKeyOrigin && eKeyOrigin.stack || eKeyOrigin)); }

  /* 60. 历史报告导入到新标签后，未绑定文件的报告不能被判为“已保存”，改内容要标记未保存，关标签要确认 */
  try {
    const imported60 = path.join(PROFILE, 'e2e-report.docx');
    mocks.pickReportMock = async (filePath) => {
      const target = filePath || imported60;
      if (!fs.existsSync(target)) return { ok: false, error: '缺少测试报告' };
      const JSZip = require('../../desktop/lib/jszip.min.js');
      const zip = await JSZip.loadAsync(fs.readFileSync(target));
      const f = zip.file('word/document.xml');
      if (!f) return { ok: false, error: 'missing xml' };
      return { ok: true, path: target, xml: await f.async('string') };
    };
    const store60 = { manifest: null, bodies: {} };
    mocks.autoGetMock = async () => {
      if (!store60.manifest) return { ok: true, format: 2, active: 0, docs: [] };
      const docs = [];
      for (const id of store60.manifest.order) {
        if (!(id in store60.bodies)) continue;
        const mi = (store60.manifest.meta && store60.manifest.meta[id]) || {};
        docs.push({ id, body: store60.bodies[id], sig: mi.sig || '', hash: mi.hash || '#/', scroll: mi.scroll || 0 });
      }
      let active = 0;
      const ai = docs.findIndex(d => d.id === store60.manifest.activeId);
      if (ai >= 0) active = ai;
      return { ok: true, format: 2, active, docs };
    };
    mocks.autoPatchMock = async (e, p) => {
      store60.manifest = { order: p.order.slice(), active: p.active, activeId: p.order[p.active] || '', meta: JSON.parse(JSON.stringify(p.meta || {})) };
      (p.changed || []).forEach(c => { store60.bodies[c.id] = c.body; });
      return { ok: true };
    };
    const w60 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-60' }
    });
    await w60.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 900));
    const run60 = code => w60.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const before60 = await run60(`(function(){
      var d = window.__gbTest.docList()[0] || {};
      return { dirty: !!d.dirty, n: window.__gbTest.docList().length };
    })()`);
    await run60(`document.getElementById('btnImportReport').click(); true`);
    for (let i = 0; i < 60; i++) {
      const open = await run60(`!document.getElementById('impPreview').hidden`);
      if (open === true) break;
      await new Promise(r => setTimeout(r, 50));
    }
    await run60(`document.getElementById('ipvNew').click(); true`);
    await new Promise(r => setTimeout(r, 550));
    const afterImport60 = await run60(`(function(){
      var list = window.__gbTest.docList();
      var a = list.filter(function(d){ return d.active; })[0] || {};
      return { n: list.length, dirty: !!a.dirty, file: a.file || '',
        tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    await run60(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      if (el) { el.value = '导入后改名'; el.dispatchEvent(new Event('input', { bubbles: true })); }
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 550));
    const afterEdit60 = await run60(`(function(){
      var list = window.__gbTest.docList();
      var a = list.filter(function(d){ return d.active; })[0] || {};
      return { n: list.length, dirty: !!a.dirty, name: (document.querySelector('#view [data-p="name"]') || {}).value || '',
        tag: (document.getElementById('saveTag') || {}).textContent || '' };
    })()`);
    const closeTry60 = await run60(`(function(){
      window.__cf60 = [];
      window.confirm = function(m){ window.__cf60.push(String(m || '')); return false; };
      var x = document.querySelector('#fileTabs .ftab.on .ft-x');
      if (x) x.click();
      return { asked: window.__cf60.slice(), n: window.__gbTest.docList().length };
    })()`);
    w60.destroy();
    mocks.pickReportMock = null; mocks.autoGetMock = null; mocks.autoPatchMock = null;
    const ok60 = !!(before60 && before60.n === 1 && before60.dirty === false &&
      afterImport60 && afterImport60.n === 2 && afterImport60.dirty === true && !afterImport60.file &&
      afterImport60.tag === '尚未保存到文件' &&
      afterEdit60 && afterEdit60.dirty === true && afterEdit60.name === '导入后改名' &&
      afterEdit60.tag === '尚未保存到文件' &&
      closeTry60 && closeTry60.asked.length === 1 && /没保存到文件/.test(closeTry60.asked[0]) &&
      closeTry60.n === 2);
    report('导入历史报告到新标签：状态显示尚未保存到文件、编辑后仍为未保存、关标签弹出确认不静默丢弃',
      ok60, JSON.stringify({ before60, afterImport60, afterEdit60, closeTry60 }));
  } catch (e) { report('导入新标签未保存判定回归', false, String(e && e.stack || e)); }

  /* 61. 副窗口显式保存成功后不再显示“临时窗口·关闭即丢”；PDF 导入不把未勾选控制项判成不达标 */
  try {
    const pdf61 = [
      '项目名称：PDF控制项测试',
      '4.1.1 控制项一',
      '□达标 □不达标',
      '4.1.2 控制项二',
      '□达标 □不达标',
      '4.1.3 控制项三',
      '√达标 □不达标',
      '4.1.4 控制项四',
      '□达标 √不达标',
      '4.1.5 控制项五',
      '√达标 √不达标'
    ].join('\n');
    const pdfr61 = await run(`(function(){
      var r = window.__gbParsePdf(${JSON.stringify(pdf61)});
      function v(id){ return (r.c[id] || {}).v; }
      function vc(id){ return !!(r.c[id] || {}).vc; }
      return { a: v('4.1.1'), b: v('4.1.2'), c: v('4.1.3'), d: v('4.1.4'), e: v('4.1.5'), ec: vc('4.1.5') };
    })()`);

    mocks.autoGetMock = async () => ({ ok: false, local: true });
    mocks.autoPatchMock = null; mocks.autoSetMock = null;
    mocks.saveProjectMock = async () => ({ ok: true, path: 'C:\\tmp\\副窗口显式保存.gbr' });
    const w61 = new BrowserWindow({
      show: false,
      webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-61' }
    });
    await w61.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
    await new Promise(r => setTimeout(r, 950));
    const run61 = code => w61.webContents.executeJavaScript(code, true).catch(e => ({ __err: String(e && e.message || e) }));
    const tagBefore61 = await run61(`(function(){ var e = document.getElementById('saveTag'); return { text: e.textContent, title: e.title }; })()`);
    await run61(`(function(){
      var el = document.querySelector('#view [data-p="name"]');
      if (el) { el.value = '副窗口保存测试'; el.dispatchEvent(new Event('input', { bubbles: true })); }
      window.__gbTest.docSave(false);
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 400));
    const tagAfter61 = await run61(`(function(){
      var e = document.getElementById('saveTag');
      var d = window.__gbTest.docList()[0] || {};
      return { text: e.textContent, title: e.title, file: d.file || '', dirty: !!d.dirty, name: d.name || '' };
    })()`);
    await run61(`(function(){
      var s = window.__gbSt('7.1.1'); s.ev = s.ev || {}; s.ev.__bound61 = 'x'; window.__gbTest.touch();
      return true;
    })()`);
    await new Promise(r => setTimeout(r, 380));
    const tagDirty61 = await run61(`(function(){
      var e = document.getElementById('saveTag');
      var d = window.__gbTest.docList()[0] || {};
      return { text: e.textContent, title: e.title, dirty: !!d.dirty };
    })()`);
    w61.destroy();
    mocks.saveProjectMock = null; mocks.autoGetMock = null; mocks.autoPatchMock = null; mocks.autoSetMock = null;

    const ok61 = !!(pdfr61 && pdfr61.a === '' && pdfr61.b === '' && pdfr61.c === 'y' &&
      pdfr61.d === 'n' && pdfr61.e === '' && pdfr61.ec === true &&
      tagBefore61 && tagBefore61.text === '临时窗口·关闭即丢' &&
      tagAfter61 && tagAfter61.text === '已保存到项目文件' &&
      /已保存到 \.gbr 项目文件/.test(tagAfter61.title || '') &&
      !/关闭即丢|不会恢复/.test(tagAfter61.title || '') &&
      /副窗口显式保存\.gbr$/.test(tagAfter61.file || '') && tagAfter61.dirty === false &&
      tagDirty61 && tagDirty61.text === '尚未保存到文件' && tagDirty61.dirty === true &&
      !/关闭即丢|不会恢复/.test(tagDirty61.title || ''));
    report('副窗口显式保存成功后状态恢复已保存到项目文件、再修改不显示关闭即丢；PDF 导入两格都空保持待确认、仅第二格勾选才判不达标、两格同时勾选按待确认并标记冲突',
      ok61, JSON.stringify({ pdfr61, tagBefore61, tagAfter61, tagDirty61 }));
  } catch (e) { report('副窗口保存状态与 PDF 控制项判定回归', false, String(e && e.stack || e)); }

};
