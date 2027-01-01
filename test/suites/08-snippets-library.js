'use strict';
/* 工业条文范例库与切分器（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks, readAppSource , srcHas, srcRe, srcMatch } = ctx;
  /* 111. 工业条文范例库：snippets-store 持久化/去重/导入导出 + PDF/非标文本切分器 */
  try {
    const SN111 = require(path.join(ROOT, 'desktop', 'snippets-store.js'));
    const SNUI111 = require(path.join(ROOT, 'app', 'snippets-ui.js'));
    const tmpSnDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-sn-'));
    const snFile = path.join(tmpSnDir, 'snippets.json');
    try {
      const a1 = SN111.addItems(snFile, 'gb50878-2013', [
        { kind: 'ev', clauseId: '4.1.1', title: '赛意法厂房', text: '【项目名称】符合园区产业规划。' },
        { kind: 'ev', clauseId: '4.1.1', title: '重复项', text: '【项目名称】符合园区产业规划。' },
        { kind: 'att', clauseId: '4.1.1', title: '赛意法厂房', text: '总平面施工图\n规划许可证' }
      ]);
      const a2 = SN111.addItems(snFile, 'gb50378-2024', [
        { kind: 'ev', clauseId: '4.1.1', title: '住宅项目', text: '民用住宅范例。' }
      ]);
      const indList = SN111.list(snFile, 'gb50878-2013');
      const civList = SN111.list(snFile, 'gb50378-2024');
      const pack = SN111.exportPack(snFile, 'gb50878-2013', 'GB/T 50878');
      const crossImp = SN111.importPack(snFile, 'gb50378-2024', JSON.stringify(pack));
      const sameImp = SN111.importPack(snFile, 'gb50878-2013', JSON.stringify(pack));
      const storeOk = a1.added === 2 && a1.skipped === 1 && a2.added === 1 &&
        indList.ev['4.1.1'].length === 1 && indList.att['4.1.1'].length === 1 &&
        civList.ev['4.1.1'].length === 1 && civList.ev['4.1.1'][0].text === '民用住宅范例。' &&
        crossImp.ok === false && sameImp.ok === true && sameImp.added === 0 && sameImp.skipped === 2;

      /* 按项目删除：只删标题匹配的项目（跨条文、评价要点与实际提交材料），其他项目/其他规范不受影响 */
      const a3 = SN111.addItems(snFile, 'gb50878-2013', [
        { kind: 'ev', clauseId: '4.1.2', title: '另一项目', text: '另一项目要点' },
        { kind: 'att', clauseId: '4.2.2', title: '  另一项目  ', text: '另一项目材料' }
      ]);
      const delRes = SN111.deleteProject(snFile, 'gb50878-2013', '赛意法厂房');
      const afterDelInd = SN111.list(snFile, 'gb50878-2013');
      const afterDelCiv = SN111.list(snFile, 'gb50378-2024');
      const delEmpty = SN111.deleteProject(snFile, 'gb50878-2013', '   ');
      const projectDeleteOk = a3.added === 2 && delRes.ok && delRes.removed === 2 && delRes.evRemoved === 1 && delRes.attRemoved === 1 &&
        !afterDelInd.ev['4.1.1'] && !afterDelInd.att['4.1.1'] &&
        afterDelInd.ev['4.1.2'] && afterDelInd.ev['4.1.2'].length === 1 && afterDelInd.ev['4.1.2'][0].title === '另一项目' &&
        afterDelInd.att['4.2.2'] && afterDelInd.att['4.2.2'].length === 1 &&
        afterDelCiv.ev['4.1.1'] && afterDelCiv.ev['4.1.1'].length === 1 &&
        delEmpty.ok === false && delEmpty.removed === 0 && afterDelInd.ev['4.1.2'].length === 1;

      /* 按项目改名：跨条文/两类一起改，其他项目与其他规范不受影响；空名、重名拒绝 */
      const rnProj = SN111.renameProject(snFile, 'gb50878-2013', '另一项目', '改名项目');
      const afterRnInd = SN111.list(snFile, 'gb50878-2013');
      const afterRnCiv = SN111.list(snFile, 'gb50378-2024');
      const rnEmpty = SN111.renameProject(snFile, 'gb50878-2013', '改名项目', '   ');
      SN111.addItems(snFile, 'gb50878-2013', [{ kind: 'ev', clauseId: '4.1.2', title: '冲突项目', text: '冲突项目要点' }]);
      const rnConflict = SN111.renameProject(snFile, 'gb50878-2013', '改名项目', '冲突项目');
      const afterRnConflict = SN111.list(snFile, 'gb50878-2013');
      const projectRenameOk = rnProj.ok && rnProj.changed === 2 && rnProj.title === '改名项目' &&
        afterRnInd.ev['4.1.2'] && afterRnInd.ev['4.1.2'].length === 1 &&
        afterRnInd.ev['4.1.2'][0].title === '改名项目' &&
        afterRnInd.att['4.2.2'] && afterRnInd.att['4.2.2'].length === 1 && afterRnInd.att['4.2.2'][0].title === '改名项目' &&
        afterRnCiv.ev['4.1.1'] && afterRnCiv.ev['4.1.1'][0].title === '住宅项目' &&
        rnEmpty.ok === false && rnEmpty.error === '项目名称不能为空' && rnEmpty.changed === 0 &&
        rnConflict.ok === false && rnConflict.error === '已存在同名项目' && rnConflict.changed === 0 &&
        afterRnConflict.ev['4.1.2'].filter(function (x) { return x.title === '改名项目'; }).length === 1 &&
        afterRnConflict.ev['4.1.2'].filter(function (x) { return x.title === '冲突项目'; }).length === 1;

      const samplePdf = [
        '绿色工业建筑自评估报告',
        '申报项目名称：赛意法微电子厂房项目',
        '4.1.1 申请评价的项目 …… 12',
        '- 1 -',
        '4.1.1 申请评价的项目建设时应符合国家现行产业发展要求。',
        '1 评价要点：',
        '本项目从事半导体封装测试，总建筑面',
        '积 51432.53 ㎡，符合园区功能定位。',
        '2 得分情况：',
        '0.7',
        '4 实际提交材料：',
        '1 总平面施工图',
        '2 10 kV 变配电系统图',
        '3 单击此处输入文字。',
        '4.2.2 总图专业施工图及设计说明。',
        '1 评价要点：',
        '2\t得分情况 ：',
        '评价内容\t分值',
        '1\t满足要求\t0.7',
        '4 实际提交材料：',
        '1 单击此处输入文字。',
        '4.2.3 合理开发可再生地，并符合下列要求：',
        '1 评价要点：',
        '项目利用废弃工业厂房建设。',
        '2 得分情况：',
        '0.5',
        '4 实际提交材料：',
        '1 单击此处输入文字。',
        '4.3 物流与交通运输',
        '4.3.1. 物流运输优先考虑共享社会资源，并符合下列规定：',
        '1 评价要点：',
        '物流优先共享社会资源。',
        '4 实际提交材料：',
        '1 项目区位图',
        '2 单击此处输入文字。',
        '8.3 室外噪声与振动控制',
        '8.3.1. 厂界环境噪声符合现行国家标准规定。',
        '1 评价要点：',
        '厂界噪声达标。',
        '4 实际提交材料：',
        '1 噪声监测报告',
        '- 2 -',
        '3.1.1～3.1.6 基本规定',
        '1 评价要点：',
        '基本规定均满足国家现行规定。',
        '3 实际提交材料：',
        '1 环评批复文件'
      ].join('\n');
      const validSet = new Set(['3.1.1', '4.1.1', '4.2.2', '4.2.3', '4.3.1', '8.3.1']);
      const extRes = SNUI111.extractFromPlainText(samplePdf, validSet, { isPdf: true });
      const parseOk = extRes.projectName === '赛意法微电子厂房项目' &&
        /总建筑面积 51432\.53 ㎡/.test(extRes.ev['4.1.1'] || '') &&
        extRes.att['4.1.1'] === '总平面施工图\n10 kV 变配电系统图' &&
        !extRes.ev['4.2.2'] && !extRes.att['4.2.2'] &&
        extRes.ev['4.2.3'] === '项目利用废弃工业厂房建设。' && !extRes.att['4.2.3'] &&
        extRes.ev['4.3.1'] === '物流优先共享社会资源。' && extRes.att['4.3.1'] === '项目区位图' &&
        extRes.ev['8.3.1'] === '厂界噪声达标。' && extRes.att['8.3.1'] === '噪声监测报告' &&
        extRes.ev['3.1.1'] === '基本规定均满足国家现行规定。' &&
        extRes.att['3.1.1'] === '环评批复文件';
      /* 3.1.1～3.1.6 在 PDF 里逐条换行、共用一组评价要点/材料时必须整组记到合并条目 3.1.1 */
      const basicPdf111 = [
        '3 基本规定',
        '3.1.1 第一条基本规定。',
        '3.1.2 第二条基本规定。',
        '3.1.3 第三条基本规定。',
        '3.1.4 第四条基本规定。',
        '3.1.5 第五条基本规定。',
        '3.1.6 第六条基本规定。',
        '1 评价要点：',
        '六条合并基本规定要点。',
        '3 实际提交材料：',
        '1 建设项目环境影响报告表',
        '2 单击此处输入文字。',
        '4 可持续发展的建设场地',
        '4.1.1 测试条文。'
      ].join('\n');
      const basicExt111 = SNUI111.extractFromPlainText(basicPdf111,
        new Set(['3.1.1', '3.1.2', '3.1.3', '3.1.4', '3.1.5', '3.1.6', '4.1.1']),
        { isPdf: true, chapterTitles: ['可持续发展的建设场地'] });
      const basicExtOk111 = basicExt111.ev['3.1.1'] === '六条合并基本规定要点。' &&
        basicExt111.att['3.1.1'] === '建设项目环境影响报告表' &&
        ['3.1.2', '3.1.3', '3.1.4', '3.1.5', '3.1.6'].every(function (bid) { return !basicExt111.ev[bid] && !basicExt111.att[bid]; });

      const snFileU = path.join(tmpSnDir, 'snippets-update.json');
      const au = SN111.addItems(snFileU, 'gb50878-2013', [
        { kind: 'ev', clauseId: '4.1.2', title: '更新测试', text: '原评价要点' },
        { kind: 'ev', clauseId: '4.1.2', title: '更新测试2', text: '另一条评价要点' },
        { kind: 'att', clauseId: '4.1.2', title: '更新测试', text: '原材料一\n原材料二' }
      ]);
      const listU0 = SN111.list(snFileU, 'gb50878-2013');
      const idU1 = listU0.ev['4.1.2'][1] ? listU0.ev['4.1.2'][1].id : '';
      const idU2 = listU0.ev['4.1.2'][0] ? listU0.ev['4.1.2'][0].id : '';
      const idUAtt = listU0.att['4.1.2'][0] ? listU0.att['4.1.2'][0].id : '';
      const upText = SN111.updateItem(snFileU, 'gb50878-2013', 'ev', '4.1.2', idU1, { text: '修改后的评价要点' });
      const upDup = SN111.updateItem(snFileU, 'gb50878-2013', 'ev', '4.1.2', idU1, { text: '另一条评价要点' });
      const upEmpty = SN111.updateItem(snFileU, 'gb50878-2013', 'ev', '4.1.2', idU1, { text: '   ' });
      const upTitle = SN111.updateItem(snFileU, 'gb50878-2013', 'att', '4.1.2', idUAtt, { title: '改名后的材料', text: '新材料一\n新材料二' });
      const upAtt = SN111.updateItem(snFileU, 'gb50878-2013', 'att', '4.1.2', idUAtt, { text: '新材料一\n新材料二' });
      const listU1 = SN111.list(snFileU, 'gb50878-2013');
      const upStructAdd = SN111.addItems(snFileU, 'gb50378-2024', [
        { kind: 'ev', clauseId: '5.2.7', title: '结构化', text: '@@GB50378_EV@@{"n2":"x"}' }
      ]);
      const listUs = SN111.list(snFileU, 'gb50378-2024');
      const idUs = listUs.ev['5.2.7'] && listUs.ev['5.2.7'][0] ? listUs.ev['5.2.7'][0].id : '';
      const upStructBad = SN111.updateItem(snFileU, 'gb50378-2024', 'ev', '5.2.7', idUs, { text: '改成纯文本' });
      const upStructOk = SN111.updateItem(snFileU, 'gb50378-2024', 'ev', '5.2.7', idUs, { text: '@@GB50378_EV@@{"n2":"y"}' });
      const listUs2 = SN111.list(snFileU, 'gb50378-2024');
      /* 旧版工业范例库把 3.1.1～3.1.6 合并基本规定误存在 3.1.6，读取/导入时应归并显示到 3.1.1 */
      const legacyPath111 = path.join(tmpSnDir, 'snippets-legacy-basic.json');
      fs.writeFileSync(legacyPath111, JSON.stringify({
        version: 1,
        byStd: { 'gb50878-2013': {
          ev: { '3.1.6': [{ id: 'leg311e', title: '旧项目', text: '旧基本要点', bt: '', updatedAt: 1 }] },
          att: { '3.1.6': [{ id: 'leg311a', title: '旧项目', text: '旧基本材料', bt: '', updatedAt: 1 }] }
        } }
      }), 'utf8');
      const legacyList111 = SN111.list(legacyPath111, 'gb50878-2013');
      const legacyAdd111 = SN111.addItems(legacyPath111, 'gb50878-2013', [
        { kind: 'ev', clauseId: '3.1.6', title: '旧项目', text: '旧基本要点' },
        { kind: 'att', clauseId: '3.1.5', title: '新加', text: '新增基本材料' }
      ]);
      const legacyList2_111 = SN111.list(legacyPath111, 'gb50878-2013');
      const legacyOk111 = legacyList111.ev['3.1.1'] && legacyList111.ev['3.1.1'].length === 1 &&
        legacyList111.ev['3.1.1'][0].text === '旧基本要点' && !legacyList111.ev['3.1.6'] &&
        legacyList111.att['3.1.1'] && legacyList111.att['3.1.1'][0].text === '旧基本材料' && !legacyList111.att['3.1.6'] &&
        legacyAdd111.added === 1 && legacyAdd111.skipped === 1 &&
        legacyList2_111.att['3.1.1'].length === 2 && !legacyList2_111.att['3.1.6'] && !legacyList2_111.att['3.1.5'];
      const updateOk = au.added === 3 &&
        upText.ok && listU1.ev['4.1.2'] && listU1.ev['4.1.2'].some(function (x) { return x.id === idU1 && x.text === '修改后的评价要点'; }) &&
        listU1.ev['4.1.2'].some(function (x) { return x.id === idU2 && x.text === '另一条评价要点'; }) &&
        upDup.ok === false && upDup.error && upEmpty.ok === false && upEmpty.error &&
        upTitle.ok && upAtt.ok && listU1.att['4.1.2'][0].title === '改名后的材料' && listU1.att['4.1.2'][0].text === '新材料一\n新材料二' &&
        upStructAdd.added === 1 && upStructBad.ok === false && upStructBad.error &&
        upStructOk.ok && listUs2.ev['5.2.7'][0].text === '@@GB50378_EV@@{"n2":"y"}';

      const snUiSrc111 = fs.readFileSync(path.join(ROOT, 'app', 'snippets-ui.js'), 'utf8');
      const promptFixOk = snUiSrc111.indexOf('window.prompt(') < 0 && snUiSrc111.indexOf('await snPrompt(') >= 0 && snUiSrc111.indexOf('sn-prompt-mask') >= 0;

      report('工业条文范例库：snippets-store 持久化/隔离/去重/导入导出 + PDF 离线切分器',
        !!(storeOk && projectDeleteOk && projectRenameOk && parseOk && basicExtOk111 && legacyOk111 && updateOk && promptFixOk),
        JSON.stringify({ storeOk, projectDeleteOk, projectRenameOk, updateOk, promptFixOk, basicExtOk111, upText, upDup, upEmpty, upStructBad, rnEmpty: { ok: rnEmpty.ok, error: rnEmpty.error }, rnConflict: { ok: rnConflict.ok, error: rnConflict.error }, delRes: { ok: delRes.ok, removed: delRes.removed, evRemoved: delRes.evRemoved, attRemoved: delRes.attRemoved }, parseOk, a1: { added: a1.added, skipped: a1.skipped }, crossErr: crossImp.error, extRes }));

      /* PDF 抽取器追加的【表格还原】是正文表格的重复排版，提取/读取范例库时剥离该重复段；
         正常项目状态与人工录入的同名材料行必须原样保留，不能自动按名称去重 */
      const tablePage1 = [
        '4.4.2 建设场地满足工业生产的要求，且不影响周边环境质量。',
        '1 评价要点：',
        '已通过环评。',
        '2 得分情况：',
        '0.5',
        '4 实际提交材料：',
        '1 环评报告：2、规划设计\\2.1.1 环评报告及批复',
        '2 总平面图：2、规划设计\\2.1.2 总平面图',
        '3 职业病：12、其他材料\\12.5 安评评价',
        '【表格还原】',
        '环评报告 ： 2 、规划设计 \\2.1.1 环评报告及批复',
        '总平面图： 2 、规划设计 \\2.1.2 总平面图',
        '职业病： 12 、其他材料 \\12.5 安评评价'
      ].join('\n');
      const tablePage2 = [
        '4.4.3 合理利用或改造地形地貌，保护土地资源。',
        '1 评价要点：',
        '已编制植被保护方案。',
        '4 实际提交材料：',
        '1 植被保护方案'
      ].join('\n');
      const validSet2 = new Set(['4.4.2', '4.4.3']);
      const extTable = SNUI111.extractFromPlainText('', validSet2, { isPdf: true, pageTexts: [tablePage1, tablePage2, ''] });
      const dirtyAtt = [
        '环评报告：2、规划设计\\2.1.1 环评报告及批复',
        '总平面图：2、规划设计\\2.1.2 总平面图',
        '职业病：12、其他材料\\12.5 安评评价',
        '【表格还原】',
        '环评报告 ： 2 、规划设计 \\2.1.1 环评报告及批复',
        '总平面图： 2 、规划设计 \\2.1.2 总平面图',
        '职业病： 12 、其他材料 \\12.5 安评评价'
      ].join('\n');
      const cleanAttExpected = '环评报告：2、规划设计\\2.1.1 环评报告及批复\n总平面图：2、规划设计\\2.1.2 总平面图\n职业病：12、其他材料\\12.5 安评评价';
      const dirtyFile = path.join(tmpSnDir, 'snippets-dirty.json');
      fs.writeFileSync(dirtyFile, JSON.stringify({ version: 1, byStd: { 'gb50878-2013': { ev: {}, att: { '4.4.2': [{ id: 'old1', title: '旧范例', text: dirtyAtt, updatedAt: 1 }] } } } }), 'utf8');
      const legacyList = SN111.list(dirtyFile, 'gb50878-2013');
      const legacyAdd = SN111.addItems(dirtyFile, 'gb50878-2013', [{ kind: 'att', clauseId: '4.4.2', title: '重新上传同文件', text: cleanAttExpected }]);
      const IO111 = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
      const normalizedLegacy = IO111.normalizeState({ c: { '4.4.2': { att: dirtyAtt, attCount: 7, attNos: ['1', '2', '3', '4', '5', '6', '7'] } } });
      const legacyStateAtt = normalizedLegacy.c['4.4.2'];
      const normDupAtt = IO111.normalizeState({ c: { '4.4.2': { att: '环评报告\n总平面图\n环评报告\n总平面图', attCount: 4, attNos: ['1', '2', '3', '4'] } } }).c['4.4.2'];
      const dupSnFile = path.join(tmpSnDir, 'snippets-dup.json');
      const dupAdd = SN111.addItems(dupSnFile, 'gb50878-2013', [{ kind: 'att', clauseId: '4.4.2', title: '同名两份材料', text: '总平面图\n总平面图' }]);
      const dupList = SN111.list(dupSnFile, 'gb50878-2013');
      const dupAttKept = dupAdd.added === 1 && dupList.att['4.4.2'][0].text === '总平面图\n总平面图' &&
        SNUI111.cleanAttLines('总平面图\n总平面图') === '总平面图\n总平面图';
      const filteredFile = path.join(tmpSnDir, 'snippets-filtered.json');
      const packFilter = { format: 'gb-snippets-pack', version: 1, stdId: 'gb50878-2013', ev: { '4.1.1': [{ title: 'a', text: 'ev1' }], '4.4.2': [{ title: 'b', text: 'ev2' }] }, att: { '4.1.1': [{ title: 'c', text: 'att1' }], '4.4.2': [{ title: 'd', text: 'att2' }] } };
      const impOnly = SN111.importPack(filteredFile, 'gb50878-2013', JSON.stringify(packFilter), '4.4.2');
      const filteredList = SN111.list(filteredFile, 'gb50878-2013');
      const impNone = SN111.importPack(filteredFile, 'gb50878-2013', JSON.stringify(packFilter), '9.9.9');
      const dedupeOk = extTable.att['4.4.2'] === cleanAttExpected && extTable.att['4.4.3'] === '植被保护方案' &&
        SNUI111.cleanAttLines(dirtyAtt) === cleanAttExpected &&
        legacyList.att['4.4.2'][0].text === cleanAttExpected &&
        legacyAdd.added === 0 && legacyAdd.skipped === 1 &&
        legacyStateAtt.att === dirtyAtt && legacyStateAtt.attCount === 7 && legacyStateAtt.attNos.length === 7 &&
        normDupAtt.att === '环评报告\n总平面图\n环评报告\n总平面图' && normDupAtt.attCount === 4 && normDupAtt.attNos.length === 4 &&
        dupAttKept &&
        impOnly.ok && impOnly.added === 2 && !filteredList.ev['4.1.1'] && !filteredList.att['4.1.1'] &&
        filteredList.ev['4.4.2'].length === 1 && filteredList.att['4.4.2'].length === 1 &&
        impNone.ok === false;
      report('PDF 表格还原段不进入材料范例，名称相同的人工材料行/项目状态不自动去重删除', dedupeOk,
        JSON.stringify({ ext442: extTable.att['4.4.2'], ext443: extTable.att['4.4.3'], legacyText: legacyList.att['4.4.2'][0].text, legacyAdd: { added: legacyAdd.added, skipped: legacyAdd.skipped }, legacyState: { n: legacyStateAtt.att.split('\n').length, attCount: legacyStateAtt.attCount, nos: legacyStateAtt.attNos.length }, normDup: { att: normDupAtt.att, attCount: normDupAtt.attCount, nos: (normDupAtt.attNos || []).length }, dupAttKept }));

      /* PDF 章节标题只剩一个空格、末尾接“五、附录”时，条文块必须及时截断，
         否则全为“单击此处输入文字”的条文会把下一章总览表当成实际提交材料；
         多个占位句被表格拼到同一行也要剔除 */
      const boundaryPdf = [
        '4.4.8 建设场地具有应对异常气候的应变能力。',
        '1 评价要点：',
        '单击此处输入文字。',
        '2 得分情况：',
        '0.5',
        '3 证明材料：',
        '建议提交清单：',
        '1 项目气候可行性论证报告',
        '4 实际提交材料(路径应与“3 证明材料”相对应）：',
        '1 单击此处输入文字。',
        '2 单击此处输入文字。',
        '3 单击此处输入文字。',
        '26',
        '5 节能与能源利用',
        '分值范 必达 自评',
        '名称 编号 标准条文',
        '围 分 得分',
        '工业建筑能耗的范围、计算和统计方法应符合本标准附录 B 的规定，',
        '5.1.1 工业建筑能耗的范围和统计方法应符合规定。',
        '1 评价要点：',
        '能耗指标符合要求。',
        '4 实际提交材料：',
        '1 能耗计算书',
        '5.2.7 人工照明符合现行国家标准《建筑照明设计标准》GB 50034 的要求。',
        '1 评价要点：',
        '照明功率表：',
        '3.5 1.7 100 104\t支架\t75 11000 4000 ≥80 ≥75 ≤22',
        '第三章实施创新驱动发展战略加快建设创新强省：坚持创新在现代化建设全局中的核心地位。',
        '5.1 现场做法说明',
        '2 得分情况：',
        '0.8',
        '3 证明材料：',
        '建议提交清单：',
        '1 电气专业施工图及设计说明',
        '4 实际提交材料(路径应与“3 证明材料”相对应）：',
        '电气设计说明：7、电气设计\\7.1 图纸类',
        '照度计算书：7、电气设计\\7.4 照度计算书',
        '4.1.3 建设场地符合现行国家有关标准的规定。',
        '1 评价要点：',
        '无敏感区域。',
        '4 实际提交材料：',
        '1 项目区位图',
        '2 单击此处输入文字。单击此处输入文字。',
        '11.0.2 获得国家、省部级或行业科学技术奖。',
        '1 评价要点：',
        '单击此处输入文字。',
        '4 实际提交材料：',
        '1 单击此处输入文字。',
        '2 单击此处输入文字。',
        '五、 附录',
        '附录 A 工业建筑能耗的范围、计算和统计方法'
      ].join('\n');
      const validSet3 = new Set(['4.1.3', '4.4.8', '5.1.1', '5.2.7', '11.0.2']);
      const extBoundary = SNUI111.extractFromPlainText(boundaryPdf, validSet3, {
        isPdf: true,
        chapterTitles: ['节地与可持续发展场地', '节能与能源利用', '室内环境与职业健康', '运行管理'],
        sectionTitles: { '5.1': '能源利用指标', '5.2': '节能' }
      });
      const boundaryOk = !extBoundary.att['4.4.8'] && !extBoundary.ev['4.4.8'] &&
        extBoundary.att['4.1.3'] === '项目区位图' &&
        extBoundary.att['5.1.1'] === '能耗计算书' && extBoundary.ev['5.1.1'] === '能耗指标符合要求。' &&
        extBoundary.att['5.2.7'] === '电气设计说明：7、电气设计\\7.1 图纸类\n照度计算书：7、电气设计\\7.4 照度计算书' &&
        /3\.5 1\.7 100 104/.test(extBoundary.ev['5.2.7'] || '') &&
        /第三章实施创新驱动发展战略/.test(extBoundary.ev['5.2.7'] || '') &&
        /5\.1 现场做法说明/.test(extBoundary.ev['5.2.7'] || '') &&
        !extBoundary.att['11.0.2'] &&
        !Object.keys(extBoundary.att).some(function (k) { return /分值范|必达|标准条文|附录/.test(extBoundary.att[k]); });
      report('PDF 范例提取：章标题/附录边界截断且多占位句拼接行被过滤、小数表格行与“第三章……”正文引文不截断条文', boundaryOk,
        JSON.stringify({ att413: extBoundary.att['4.1.3'], att448: extBoundary.att['4.4.8'], att511: extBoundary.att['5.1.1'], att527: extBoundary.att['5.2.7'], att1102: extBoundary.att['11.0.2'], att: extBoundary.att }));
    } finally {
      try { fs.rmSync(tmpSnDir, { recursive: true, force: true }); } catch (eRm) { }
    }
  } catch (e111) {
    report('工业条文范例库回归', false, String(e111 && e111.stack || e111));
  }

  /* 范例库存储健壮性：坏文件备份不覆盖、导入异常键/条文号校验、结构化文本不截断、批量清空 */
  try {
    const SN7 = require(path.join(ROOT, 'desktop', 'snippets-store.js'));
    const tmpSn7 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-sn7-'));
    try {
      const badFile = path.join(tmpSn7, 'snippets.json');
      fs.writeFileSync(badFile, '{这一行不是合法JSON', 'utf8');
      let corruptThrew = false, corruptMsg = '';
      try { SN7.list(badFile, 'gb50378-2024'); } catch (e) { corruptThrew = true; corruptMsg = String((e && e.message) || e); }
      let corruptAddThrew = false;
      try { SN7.addItems(badFile, 'gb50378-2024', [{ kind: 'ev', clauseId: '4.1.1', title: 't', text: 'x' }]); } catch (e) { corruptAddThrew = true; }
      try { SN7.list(badFile, 'gb50378-2024'); } catch (e) { }
      try { SN7.addItems(badFile, 'gb50378-2024', [{ kind: 'ev', clauseId: '4.1.2', title: 't2', text: 'x2' }]); } catch (e) { }
      const badRaw7 = fs.readFileSync(badFile, 'utf8');
      const bak7 = fs.readdirSync(tmpSn7).filter(function (x) { return x.indexOf('snippets.json.corrupt-') === 0 && /\.bak$/.test(x); });
      const corruptOk7 = corruptThrew && corruptAddThrew && badRaw7 === '{这一行不是合法JSON' && bak7.length === 1 && /损坏/.test(corruptMsg);

      const protoFile = path.join(tmpSn7, 'proto.json');
      const protoPack = JSON.parse('{"format":"gb-snippets-pack","version":1,"ev":{"__proto__":[{"title":"bad","text":"bad"}],"constructor":[{"title":"bad","text":"bad"}],"4.1.2":[{"title":"ok","text":"干净范例"}]},"att":{}}');
      const protoRes = SN7.importPack(protoFile, 'gb50378-2024', JSON.stringify(protoPack));
      const protoBadAdd = SN7.addItems(protoFile, 'gb50378-2024', [{ kind: 'ev', clauseId: 'constructor', title: 'bad', text: 'bad' }]);
      const protoList = SN7.list(protoFile, 'gb50378-2024');
      const protoOk = protoRes.ok && protoRes.added === 1 && protoRes.skipped === 2 &&
        protoBadAdd.added === 0 && protoBadAdd.skipped === 1 &&
        protoList.ev['4.1.2'] && protoList.ev['4.1.2'].length === 1 &&
        !Object.prototype.hasOwnProperty.call(protoList.ev, '__proto__') &&
        !Object.prototype.hasOwnProperty.call(protoList.ev, 'constructor') &&
        Object.getPrototypeOf(protoList.ev) === Object.prototype &&
        typeof protoList.ev.constructor === 'function';

      const structFile = path.join(tmpSn7, 'struct.json');
      const longVal7 = '要点内容'.repeat(9000);
      const evStruct7 = '@@GB50378_EV@@' + JSON.stringify({ n4: longVal7 });
      const attStruct7 = '@@GB50378_ATT@@' + JSON.stringify([['01 建筑', '材料说明'.repeat(9000), 'JZ-01']]);
      const structAdd = SN7.addItems(structFile, 'gb50378-2024', [
        { kind: 'ev', clauseId: '4.1.1', title: '长要点', text: evStruct7 },
        { kind: 'att', clauseId: '4.1.1', title: '长材料', text: attStruct7 }
      ]);
      SN7.addItems(structFile, 'gb50878-2013', [{ kind: 'ev', clauseId: '4.1.1', title: '工业', text: '工业保留' }]);
      const structList = SN7.list(structFile, 'gb50378-2024');
      const stEv7 = structList.ev['4.1.1'] && structList.ev['4.1.1'][0] && structList.ev['4.1.1'][0].text;
      const stAtt7 = structList.att['4.1.1'] && structList.att['4.1.1'][0] && structList.att['4.1.1'][0].text;
      let parsedEv7 = null;
      try { parsedEv7 = JSON.parse(String(stEv7).slice('@@GB50378_EV@@'.length)); } catch (eP7) { }
      const structuredOk7 = structAdd.added === 2 && stEv7 === evStruct7 && stAtt7 === attStruct7 && parsedEv7 && parsedEv7.n4 === longVal7;
      const overFile7 = path.join(tmpSn7, 'oversized.json');
      const overEv7 = '@@GB50378_EV@@' + JSON.stringify({ n4: '超'.repeat(1000001) });
      const overAdd7 = SN7.addItems(overFile7, 'gb50378-2024', [
        { kind: 'ev', clauseId: '4.1.1', title: '过大', text: overEv7 },
        { kind: 'ev', clauseId: '4.1.2', title: '正常', text: '正常内容' }
      ]);
      const overPack7 = SN7.importPack(overFile7, 'gb50378-2024', JSON.stringify({ format: 'gb-snippets-pack', version: 1, ev: { '4.1.3': [{ title: '包内过大', text: overEv7 }] }, att: {} }));
      const oversizedOk7 = overAdd7.added === 1 && overAdd7.skipped === 1 && overAdd7.oversized === 1 && overPack7.ok && overPack7.added === 0 && overPack7.skipped === 1 && overPack7.oversized === 1;
      const clearRes7 = SN7.clearStd(structFile, 'gb50378-2024');
      const afterClear7 = SN7.list(structFile, 'gb50378-2024');
      const indLeft7 = SN7.list(structFile, 'gb50878-2013');
      const clearOk7 = clearRes7.ok && clearRes7.removed === 2 &&
        !(afterClear7.ev['4.1.1']) && !(afterClear7.att['4.1.1']) &&
        indLeft7.ev['4.1.1'] && indLeft7.ev['4.1.1'].length === 1;

      report('范例库存储健壮性：坏文件先备份不覆盖且重复加载不重复备份、异常条文键/原型污染防护、结构化内容不按 30000 字截断、超长内容透传 oversized、批量清空一次落盘',
        !!(corruptOk7 && protoOk && structuredOk7 && oversizedOk7 && clearOk7),
        JSON.stringify({ corruptOk7, corruptMsg, bakCount: bak7.length, protoOk, protoRes: { ok: protoRes.ok, added: protoRes.added, skipped: protoRes.skipped, error: protoRes.error }, structuredOk7, oversizedOk7, overAdd7: { added: overAdd7.added, skipped: overAdd7.skipped, oversized: overAdd7.oversized }, overPack7: { ok: overPack7.ok, added: overPack7.added, skipped: overPack7.skipped, oversized: overPack7.oversized }, clearOk7, clearRes7 }));
    } finally { try { fs.rmSync(tmpSn7, { recursive: true, force: true }); } catch (eRm7) { } }
  } catch (e7) { report('范例库存储健壮性回归', false, String(e7 && e7.stack || e7)); }

  /* 50378 条文范例库：评价要点结构化快照与材料三列表格套用 */
  try {
    const sn503 = await run(`(async () => {
      const T = window.__gbTest && window.__gbTest.sn503;
      if (!T) return { ok: false, err: 'no sn503 test hook' };
      location.hash = '#/c/4/4.1.1';
      await new Promise(r => setTimeout(r, 260));
      const st = window.__gbSt('4.1.1');
      const oldEv = JSON.parse(JSON.stringify(st.ev || {}));
      const oldAtt = JSON.parse(JSON.stringify(st.att || []));
      try {
        const btns = !!(document.querySelector('[data-sn-open="ev"][data-sn-cid="4.1.1"]') &&
          document.querySelector('[data-sn-save="ev"][data-sn-cid="4.1.1"]') &&
          document.querySelector('[data-sn-open="att"][data-sn-cid="4.1.1"]') &&
          document.querySelector('[data-sn-save="att"][data-sn-cid="4.1.1"]'));
        st.ev = { o2_7: true, n4: '测试措施' };
        const ev = T.serializeEv(st.ev);
        const evDisp = T.formatEv('4.1.1', ev);
        st.ev = {};
        const okR = T.applyValue('4.1.1', 'ev', ev, 'replace');
        const back = window.__gbSt('4.1.1').ev;
        const okEv = okR && back.o2_7 === true && back.n4 === '测试措施' && back.o2_0 === undefined;
        st.ev = { o2_0: true };
        const okApp = T.applyValue('4.1.1', 'ev', ev, 'append');
        const merged = window.__gbSt('4.1.1').ev;
        const okMerge = okApp && merged.o2_0 === true && merged.o2_7 === true;
        /* 「追加」只补空缺项：已有同键答案不被覆盖，无新增时返回 false；「替换」仍整体覆盖 */
        st.ev = { n4: '用户原有措施' };
        const okAppKeep = T.applyValue('4.1.1', 'ev', ev, 'append');
        const merged2 = window.__gbSt('4.1.1').ev;
        const appendKeepOk = okAppKeep && merged2.n4 === '用户原有措施' && merged2.o2_7 === true;
        const dupConflict = T.applyValue('4.1.1', 'ev', ev, 'append');
        const appendDupOk = dupConflict === false && window.__gbSt('4.1.1').ev.n4 === '用户原有措施';
        const okRep2 = T.applyValue('4.1.1', 'ev', ev, 'replace');
        const appendReplaceOk = okRep2 && window.__gbSt('4.1.1').ev.n4 === '测试措施';
        /* 50378 范例套用撤销：切到新标签后仍能像工业规范一样自动切回原标签恢复 */
        const snap503 = T.snapshot('4.1.1', 'ev');
        st.ev = { n4: '套用后待撤销' };
        const activeBeforeNew = window.__gbTest.docList().filter(function (d) { return d.active; }).map(function (d) { return d.i; })[0];
        window.__gbTest.docNew();
        const tabsAfterNew = window.__gbTest.docList().length;
        const blankActive = window.__gbTest.docList().some(function (d) { return d.active && d.i === tabsAfterNew - 1; });
        T.restore(snap503);
        const restored503 = window.__gbSt('4.1.1').ev;
        const restoredActive = window.__gbTest.docList().filter(function (d) { return d.active; }).map(function (d) { return d.i; })[0];
        const undoCrossOk = tabsAfterNew >= 2 && blankActive && restored503.n4 === '测试措施' && restoredActive === activeBeforeNew;
        const undoDbg503 = { snapN4: snap503 && snap503.ev && snap503.ev.n4, restoredN4: restored503 && restored503.n4, tabsAfterNew: tabsAfterNew, blankActive: blankActive, activeBeforeNew: activeBeforeNew, restoredActive: restoredActive };
        var extraTabX = document.querySelector('#fileTabs .ft-x[data-x="' + (tabsAfterNew - 1) + '"]');
        if (extraTabX) extraTabX.click();
        st.att = [['01 建筑', '总说明', 'JZ-01'], ['', '总平面图', 'Z-01']];
        const att = T.serializeAtt(st.att);
        const attDisp = T.formatAtt(att);
        st.att = [['', '', '']];
        const okA = T.applyValue('4.1.1', 'att', att, 'replace');
        const backA = window.__gbSt('4.1.1').att;
        const okAtt = okA && backA.length >= 9 && backA[0][0] === '01 建筑' && backA[1][1] === '总平面图';
        const dup = T.applyValue('4.1.1', 'att', att, 'append');
        const preNoSkip = Object.keys(T.mapsFromState({ c: { '6.2.10': { ev: { n0: 'x' }, att: [['a', 'b', 'c']] } } }).ev).length === 0;

        /* 表格新增行/删除行：预览不暴露 t0_a1_2_1 之类内部键名，已删除行不进入结构化快照 */
        const st2 = window.__gbSt('4.2.2');
        const oldEv2 = JSON.parse(JSON.stringify(st2.ev || {}));
        const oldIns2 = Object.prototype.hasOwnProperty.call(st2, 'ins') ? JSON.parse(JSON.stringify(st2.ins)) : null;
        const oldDel2 = Object.prototype.hasOwnProperty.call(st2, 'del') ? JSON.parse(JSON.stringify(st2.del)) : null;
        const oldIc2 = st2.ic;
        let tableOk = false, tableDisp = '', tableSer = '', fallbackOk = false, fallbackDisp = '';
        try {
          st2.ev = { t1_0_1_1: '保留措施', t1_1_1_1: '被删除行旧值', t1_a1_1_1: '现场新增措施' };
          st2.del = { 1: { 1: 1 } };
          st2.ins = { 1: [{ id: 'a1', after: 'b2', cells: [{ v: '新增类型', s: 1 }, { v: '', s: 1 }] }] };
          st2.ic = 1;
          tableSer = T.serializeEv(st2.ev, st2);
          tableDisp = T.formatEv('4.2.2', tableSer);
          tableOk = /保留措施/.test(tableDisp) && /现场新增措施/.test(tableDisp) && /第 3 行（新增）/.test(tableDisp) &&
            !/被删除行旧值/.test(tableDisp) && !/t1_a1_1_1/.test(tableDisp) && !/t1_1_1_1/.test(tableSer);
          const savedEv2 = st2.ev;
          st2.ev = {}; delete st2.del; delete st2.ins;
          fallbackDisp = T.formatEv('4.2.2', tableSer);
          fallbackOk = /保留措施/.test(fallbackDisp) && /现场新增措施/.test(fallbackDisp) && /（新增）/.test(fallbackDisp) && !/t1_a1_1_1/.test(fallbackDisp);
          st2.ev = savedEv2;
        } finally {
          st2.ev = oldEv2;
          if (oldIns2 != null) st2.ins = oldIns2; else delete st2.ins;
          if (oldDel2 != null) st2.del = oldDel2; else delete st2.del;
          if (oldIc2 != null) st2.ic = oldIc2; else delete st2.ic;
        }
        return { ok: btns && /以上皆无/.test(evDisp) && /测试措施/.test(evDisp) && okEv && okMerge &&
          appendKeepOk && appendDupOk && appendReplaceOk && undoCrossOk &&
          /总说明/.test(attDisp) && okAtt && dup === false && preNoSkip && tableOk && fallbackOk,
          btns, okEv, okMerge, appendKeepOk, appendDupOk, appendReplaceOk, undoCrossOk, undoDbg503, okAtt, dup, preNoSkip, evDisp, attDisp, tableOk, tableDisp, tableSer, fallbackOk, fallbackDisp };
      } finally {
        st.ev = oldEv; st.att = oldAtt;
      }
    })()`);
    report('50378 条文范例库：结构化要点/材料套用与入口按钮', sn503 && sn503.ok === true, JSON.stringify(sn503));
  } catch (e503sn) {
    report('50378 条文范例库回归', false, String(e503sn && e503sn.stack || e503sn));
  }

  /* 「存为范例」弹窗：预填当前项目名称、可修改、回车确认、Esc 取消；成功后提示并写入范例库 IPC */
  try {
    const addCallsSave = [];
    try { ipcMain.removeHandler('snippets:add'); } catch (eSaveA) { }
    ipcMain.handle('snippets:add', async (_e, p) => {
      const items = (p && Array.isArray(p.items)) ? p.items : [];
      addCallsSave.push(items);
      const it = items[0] || {};
      return {
        ok: true, added: items.length ? 1 : 0, skipped: 0, oversized: 0,
        data: {
          ev: { '4.1.1': [{ id: 'save-t' + addCallsSave.length, title: it.title || '', text: it.text || '', bt: it.bt || '' }] },
          att: {}
        }
      };
    });
    const saveFlow = await run(`(async () => {
      try {
        if (!window.GBSnippets || !window.__gbTest || !window.__gbTest.rvSetProj) return { ok: false, err: 'missing hook' };
        function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
        function toastText() { var el = document.getElementById('toast'); return el ? String(el.textContent || '') : ''; }
        function press(key, target) {
          var ev = new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
          (target || document.activeElement || document).dispatchEvent(ev);
        }
        var projBefore = JSON.parse(JSON.stringify(window.__gbTest.rvSetProj({}).project || {}));
        window.__gbTest.rvSetProj({ name: '南山测试厂房项目' });
        var st = window.__gbSt('4.1.1');
        var oldEv = JSON.parse(JSON.stringify(st.ev || {}));
        st.ev = { n4: '保存为范例测试内容' };
        try {
          /* Esc 取消：不保存，提示不变化 */
          var toast0 = toastText();
          var pCancel = window.GBSnippets.saveCurrent('4.1.1', 'ev');
          await wait(50);
          var maskCancel = document.querySelector('.sn-prompt-mask');
          var inpCancel = maskCancel ? maskCancel.querySelector('.sn-prompt-in') : null;
          var prefillCancel = inpCancel ? String(inpCancel.value || '') : '';
          var msgCancel = maskCancel ? String((maskCancel.querySelector('.sn-prompt-title') || {}).textContent || '') : '';
          if (inpCancel) press('Escape', inpCancel);
          await pCancel;
          await wait(30);
          var cancelOk = !!maskCancel && prefillCancel === '南山测试厂房项目' &&
            msgCancel.indexOf('已预填本项目名称') >= 0 &&
            !document.querySelector('.sn-prompt-mask') && toastText() === toast0;
          /* 焦点在“取消”按钮上按 Enter：应走取消，不能反而保存 */
          var toastCancelEnter0 = toastText();
          var pCancelEnter = window.GBSnippets.saveCurrent('4.1.1', 'ev');
          await wait(50);
          var maskCE = document.querySelector('.sn-prompt-mask');
          var cancelBtnCE = maskCE ? maskCE.querySelector('.sn-prompt-ops .ghost') : null;
          var cancelEnterOk = false;
          if (cancelBtnCE) {
            cancelBtnCE.focus();
            var evCE = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
            cancelBtnCE.dispatchEvent(evCE);
            /* 真实浏览器中原生按钮会因 Enter 触发 click；这里按未 preventDefault 条件模拟 */
            if (!evCE.defaultPrevented) cancelBtnCE.click();
          }
          await pCancelEnter;
          await wait(30);
          cancelEnterOk = !!cancelBtnCE && !document.querySelector('.sn-prompt-mask') && toastText() === toastCancelEnter0;
          /* 回车确认：保留预填的项目名称直接保存 */
          var pEnter = window.GBSnippets.saveCurrent('4.1.1', 'ev');
          await wait(50);
          var inpEnter = document.querySelector('.sn-prompt-in');
          var prefillEnter = inpEnter ? String(inpEnter.value || '') : '';
          if (inpEnter) press('Enter', inpEnter);
          await pEnter;
          await wait(30);
          var defaultToast = toastText();
          var enterOk = prefillEnter === '南山测试厂房项目' && !document.querySelector('.sn-prompt-mask') &&
            defaultToast.indexOf('保存成功') >= 0 && defaultToast.indexOf('已写入范例库') >= 0 &&
            defaultToast.indexOf('南山测试厂房项目') >= 0;
          /* 修改名称后回车确认：按修改后的名称保存并提示 */
          var pEdit = window.GBSnippets.saveCurrent('4.1.1', 'ev');
          await wait(50);
          var inpEdit = document.querySelector('.sn-prompt-in');
          if (inpEdit) { inpEdit.value = '  修改后的项目名  '; press('Enter', inpEdit); }
          await pEdit;
          await wait(30);
          var editToast = toastText();
          var editOk = !!inpEdit && !document.querySelector('.sn-prompt-mask') &&
            editToast.indexOf('保存成功') >= 0 && editToast.indexOf('已写入范例库') >= 0 &&
            editToast.indexOf('修改后的项目名') >= 0;
          /* 中文输入法组词中的 Enter 不触发确认 */
          var pComp = window.GBSnippets.saveCurrent('4.1.1', 'ev');
          await wait(50);
          var inpComp = document.querySelector('.sn-prompt-in');
          var compStay = false;
          if (inpComp) {
            inpComp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
            await wait(30);
            compStay = !!document.querySelector('.sn-prompt-mask');
            press('Escape', inpComp);
          }
          await pComp;
          await wait(20);
          return { ok: cancelOk && cancelEnterOk && enterOk && editOk && compStay, prefillCancel: prefillCancel, msgCancel: msgCancel,
            prefillEnter: prefillEnter, defaultToast: defaultToast, editToast: editToast,
            cancelOk: cancelOk, cancelEnterOk: cancelEnterOk, enterOk: enterOk, editOk: editOk, compStay: compStay };
        } finally {
          st.ev = oldEv;
          window.__gbTest.rvSetProj({ name: projBefore.name || '' });
          var leftover = document.querySelector('.sn-prompt-mask');
          if (leftover && leftover.parentNode) leftover.parentNode.removeChild(leftover);
        }
      } catch (e) { return { ok: false, err: String(e && e.stack || e) }; }
    })()`);
    const savePayloadOk = addCallsSave.length === 2 &&
      addCallsSave[0][0] && addCallsSave[0][0].kind === 'ev' && addCallsSave[0][0].clauseId === '4.1.1' &&
      addCallsSave[0][0].title === '南山测试厂房项目' && !!String(addCallsSave[0][0].text || '').trim() &&
      addCallsSave[1][0] && addCallsSave[1][0].title === '修改后的项目名' && !!String(addCallsSave[1][0].text || '').trim();
    report('存为范例弹窗：预填当前项目名称且可修改，支持回车确认与 Esc 取消（取消按钮回车不保存、组词回车不误触），保存成功提示并写入范例库',
      !!(saveFlow && saveFlow.ok === true && savePayloadOk),
      JSON.stringify({ saveFlow, addCalls: addCallsSave.map(function (arr) { return arr.map(function (x) { return { kind: x.kind, clauseId: x.clauseId, title: x.title, textLen: String(x.text || '').length }; }); }) }));
  } catch (eSaveFlow) {
    report('存为范例弹窗回归', false, String(eSaveFlow && eSaveFlow.stack || eSaveFlow));
  } finally {
    try { ipcMain.removeHandler('snippets:add'); } catch (eSaveR) { }
  }

  /* 50378 范例库：PDF 导入优先提取正文/材料，搜索不改 DOM 不打断中文输入，预览勾选不整块重绘 */
  try {
    const snPdfLines = [
      '项目名称：测试项目', '4.1.1', '1 评价要点', '场地安全', '场地选址附近是否有以下威胁或者危险源：',
      '□滑坡', '□泥石流', '□洪灾', '□抗震不利地段(如地震断裂带、易液化土、人工填土等)',
      '□火、爆、有毒物质等（如油库、煤气站、有毒物质车间等）',
      '□电磁辐射（如电视广播发射塔、雷达站、通信发射台、变电站、高压电线等）', '□含氡土壤', '√以上皆无',
      '外窗采用', '普通铝合金框 6mm 中透光 Low-E+12mm 空气+6 透明。',
      '2 得分情况', '4 实际提交材料', '1、规划设计 | 总平面图 | 图号 JZ-01'
    ];
    ['4.1.2', '4.1.3', '4.1.4', '4.1.5', '4.1.6', '4.1.7', '4.1.8', '5.2.1', '5.2.2', '5.2.3', '5.2.4'].forEach(function (cid) {
      snPdfLines.push(cid, '1 评价要点', '测试要点 ' + cid + ' 正文内容', '2 得分情况', '4 实际提交材料', '1、规划设计 | 总平面图 ' + cid + ' | 图号 ' + cid);
    });
    const snPdfFixture = snPdfLines.join('\n');
    const mockListData = { ok: true, data: { ev: { '4.1.1': Array.from({ length: 20 }, function (_, i) {
      return { id: 'sid' + (i + 1), title: i === 19 ? '项目乙' : ('项目甲' + String(i + 1).padStart(2, '0')),
        text: i === 18
          ? '本项目厂房\n屋顶采用\n碎石、卵石混凝土 50mm＋水泥砂浆 10mm；\n外墙采用\n1）水泥砂浆 15mm；\n2）铝单板 3mm；\n外窗采用\n普通铝合金框 6mm 中透光 Low-E+12mm 空气+6 透明。'
          : ('评价要点正文 ' + (i + 1)) };
    }) }, att: {} } };
    try { ipcMain.removeHandler('snippets:list'); } catch (e) { }
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (e) { }
    ipcMain.handle('snippets:list', async () => mockListData);
    ipcMain.handle('snippets:pick-sources', async () => ({ ok: true, files: [{ name: '历史报告.pdf', ext: '.pdf', status: 'ok', pageTexts: [snPdfFixture] }] }));
    const snUiFix = await run(`(async () => {
      try {
      var T = window.__gbTest && window.__gbTest.sn503;
      if (!T || !window.GBSnippets || !window.__gbParsePdf) return { ok: false, err: 'missing hook' };
      var fixture = ${JSON.stringify(snPdfFixture)};
      var structured = T.mapsFromState(window.__gbParsePdf(fixture));
      var merged = window.GBSnippets.mergePdfParsed(
        { projectName: 'P', ev: { '4.1.1': '正文优先' }, att: { '4.1.1': '材料优先' } },
        { ok: true, ev: { '4.1.1': 'STRUCT', '4.1.2': 'STRUCT2' }, att: { '4.1.1': 'ATTSTRUCT', '4.1.2': 'ATT2' } });
      var ext = window.GBSnippets.extractFromPdf(fixture, new Set(['4.1.1', '4.1.2', '4.1.3', '4.1.4', '4.1.5', '4.1.6', '4.1.7', '4.1.8', '5.2.1', '5.2.2', '5.2.3', '5.2.4']), { chapterTitles: [] });
      var extractOk = !!(structured.ev && structured.ev['4.1.1']) &&
        /场地安全/.test(ext.ev['4.1.1'] || '') && !/GB50378_EV/.test(ext.ev['4.1.1'] || '') && /以上皆无/.test(ext.ev['4.1.1'] || '') &&
        /总平面图/.test(ext.att['4.1.1'] || '') && ext.plainCnt >= 2;
      var mergeOk = merged.ev['4.1.1'] === '正文优先' && merged.ev['4.1.2'] === 'STRUCT2' &&
        merged.att['4.1.1'] === '材料优先' && merged.att['4.1.2'] === 'ATT2';

      await window.GBSnippets.openDrawer('4.1.1', 'ev');
      var body = document.querySelector('#snBody');
      var items = Array.from(body.querySelectorAll('.sn-item[data-sn-id]'));
      var si = body.querySelector('#snSearch');
      si.focus();
      si.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      si.value = 'xiang';
      si.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
      var composingShown = items.filter(function (x) { return !x.hidden; }).length;
      si.value = '项目甲05';
      si.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '项目甲05' }));
      var shownAfter = items.filter(function (x) { return !x.hidden; }).map(function (x) { return x.getAttribute('data-sn-id'); });
      var searchSame = body.querySelector('#snSearch') === si && document.activeElement === si;
      var noSearchAttr = items.every(function (x) { return !x.hasAttribute('data-sn-search'); });
      si.value = '没有这个';
      si.dispatchEvent(new InputEvent('input', { bubbles: true }));
      var noMatchShown = !body.querySelector('#snSearchEmpty').hidden;
      si.value = '';
      si.dispatchEvent(new InputEvent('input', { bubbles: true }));
      var clearedCount = items.filter(function (x) { return !x.hidden; }).length;
      var searchOk = items.length === 20 && composingShown === 20 && shownAfter.length === 1 && shownAfter[0] === 'sid5' &&
        searchSame && noSearchAttr && noMatchShown && clearedCount === 20;
      var longItem = items.find(function (x) { return x.getAttribute('data-sn-id') === 'sid19'; });
      var longCardTxt = longItem ? (longItem.querySelector('.sn-item-txt') || {}).textContent || '' : '';
      var longCardMaxH = longItem ? window.getComputedStyle(longItem.querySelector('.sn-item-txt')).maxHeight : '';
      var fullCardShown = /外窗采用/.test(longCardTxt) && /Low-E\\+12mm/.test(longCardTxt) && !/…（共/.test(longCardTxt) &&
        (longCardMaxH === 'none' || longCardMaxH === '');

      await window.GBSnippets.openDrawer('', 'ev');
      body = document.querySelector('#snBody');
      body.querySelector('#snPickSources').click();
      await new Promise(function (r) { setTimeout(r, 80); });
      var note = (body.querySelector('.sn-src.ok .sn-note') || {}).textContent || '';
      var rows = Array.from(body.querySelectorAll('.sn-prev-row'));
      var row0 = rows[0] && rows[0].querySelector('.sn-snip');
      var row0SnipMaxH = row0 && row0.querySelector('.sn-snip') ? window.getComputedStyle(row0.querySelector('.sn-snip')).maxHeight : '';
      var noteOk = note.indexOf('要点 12 / 材料 12') >= 0 && rows.length === 24 && row0 &&
        /场地安全/.test(row0.textContent || '') && /Low-E\\+12mm/.test(row0.textContent || '') &&
        (row0SnipMaxH === 'none' || row0SnipMaxH === '');
      var list = body.querySelector('#snPrevList');
      var nodeBefore = list;
      list.scrollTop = 40;
      var scrollBefore = list.scrollTop;
      var chk0 = rows[0].querySelector('input[data-sn-pick]');
      chk0.checked = false;
      chk0.dispatchEvent(new Event('change', { bubbles: true }));
      var stat1 = body.querySelector('.sn-stat b').textContent;
      var scrollAfter1 = list.scrollTop;
      var sameAfter1 = body.querySelector('#snPrevList') === nodeBefore;
      var chkAtt = rows[14].querySelector('input[data-sn-pick]');
      chkAtt.checked = false;
      chkAtt.dispatchEvent(new Event('change', { bubbles: true }));
      var stat2 = body.querySelector('.sn-stat b').textContent;
      var sameAfter2 = body.querySelector('#snPrevList') === nodeBefore;
      var incAtt = body.querySelector('#snIncAtt');
      incAtt.checked = false;
      incAtt.dispatchEvent(new Event('change', { bubbles: true }));
      var visibleKinds = rows.filter(function (r) { return !r.hidden; }).map(function (r) { return r.getAttribute('data-sn-prev-kind'); });
      var stat3 = body.querySelector('.sn-stat b').textContent;
      var previewOk = noteOk && sameAfter1 && sameAfter2 && scrollBefore === 40 && scrollAfter1 === 40 &&
        stat1 === '23' && stat2 === '22' && visibleKinds.length === 12 && visibleKinds.every(function (k) { return k === 'ev'; }) && stat3 === '11';
      document.querySelector('#snClose').click();
      return { ok: extractOk && mergeOk && searchOk && previewOk && fullCardShown, extractOk: extractOk, mergeOk: mergeOk, searchOk: searchOk, previewOk: previewOk, fullCardShown: fullCardShown, longCardTxt: longCardTxt.slice(-80),
        structuredHit: !!(structured.ev && structured.ev['4.1.1']), ext411: String(ext.ev['4.1.1'] || '').slice(0, 80), extAtt411: String(ext.att['4.1.1'] || ''),
        search: { composingShown: composingShown, shownAfter: shownAfter, searchSame: searchSame, noMatchShown: noMatchShown, clearedCount: clearedCount },
        preview: { note: note, rows: rows.length, scrollBefore: scrollBefore, scrollAfter1: scrollAfter1, stat1: stat1, stat2: stat2, stat3: stat3, visibleKinds: visibleKinds.length } };
      } catch (eSnUiIn) { return { ok: false, err: String(eSnUiIn && eSnUiIn.stack || eSnUiIn) }; }
    })()`);
    report('50378 范例库：PDF 导入保留评价要点正文与提交材料（结构化仅补充缺失），中文搜索不重建不丢焦点，预览勾选不跳顶', snUiFix && snUiFix.ok === true, JSON.stringify(snUiFix));
  } catch (eSnUi) {
    report('50378 范例库 PDF 提取与交互回归', false, String(eSnUi && eSnUi.stack || eSnUi));
  } finally {
    try { ipcMain.removeHandler('snippets:list'); } catch (e) { }
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (e) { }
  }

  /* 50378 范例库批量上传：数量/总量上限、异步读取、PDF 单份回传、进度与取消 */
  try {
    const mainSrc6 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'main.js'), 'utf8');
    const preloadSrc6 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'preload.js'), 'utf8');
    const snUiSrc6 = fs.readFileSync(path.join(TEST_DIR, '..', 'app', 'snippets-ui.js'), 'utf8');
    const extSrc6 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'extract.js'), 'utf8');
    const pdfWorkerSrc6 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'pdf-text-worker.js'), 'utf8');
    const mainLimitOk = srcRe(mainSrc6, /SNIPPET_PICK_MAX_FILES\s*=\s*20/) && srcRe(mainSrc6, /SNIPPET_PICK_MAX_BYTES\s*=\s*200 \* 1024 \* 1024/) &&
      mainSrc6.indexOf('一次最多选择') >= 0 && mainSrc6.indexOf('所选文件总大小超过') >= 0;
    const asyncReadOk = mainSrc6.indexOf("await fs.promises.readFile(fp, 'utf8')") >= 0 &&
      mainSrc6.indexOf('await fs.promises.readFile(fp)') >= 0 &&
      pdfWorkerSrc6.indexOf('await fs.promises.readFile(file)') >= 0 &&
      srcHas(extSrc6, "new Worker(path.join(ROOT, 'pdf-text-worker.js')") &&
      mainSrc6.indexOf("const text = fs.readFileSync(fp, 'utf8')") < 0 &&
      mainSrc6.indexOf('loadZipSafe(fs.readFileSync(fp)') < 0;
    const pdfSingleOk = mainSrc6.indexOf("files.push({ name, ext, status: 'ok', pageTexts: pageTexts, unknownStd: !det.stdId })") >= 0 &&
      mainSrc6.indexOf('pdfText: pdfText, pageTexts:') < 0 &&
      snUiSrc6.indexOf("join('\\n\\n')") >= 0;
    const progressSrcOk = preloadSrc6.indexOf("onPickProgress: (cb) => sub('snippets:pick-progress', cb)") >= 0 &&
      mainSrc6.indexOf("'snippets:pick-progress'") >= 0 && mainSrc6.indexOf("'snippets:cancel-pick'") >= 0 &&
      mainSrc6.indexOf('readPdfText(fp, 300, isCanceled') >= 0 &&
      snUiSrc6.indexOf('snCancelPick') >= 0;
    const pickResolvers = {};
    const pickCancelCalls6 = [];
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (e6a) { }
    try { ipcMain.removeHandler('snippets:cancel-pick'); } catch (e6b) { }
    ipcMain.handle('snippets:pick-sources', (e6, p6) => new Promise((resolve) => {
      const jid = String((p6 && p6.jobId) || '');
      pickResolvers[jid] = resolve;
      try { e6.sender.send('snippets:pick-progress', { jobId: jid, phase: 'file', done: 0, total: 2, name: '大报告.pdf' }); } catch (e6s) { }
    }));
    ipcMain.handle('snippets:cancel-pick', async (e6, p6) => {
      const jid = String((p6 && p6.jobId) || '');
      pickCancelCalls6.push(jid);
      if (pickResolvers[jid]) { const fn = pickResolvers[jid]; delete pickResolvers[jid]; fn({ ok: false, canceled: true }); }
      return { ok: true };
    });
    const snPickCancel = await run(`(async () => {
      try {
        await window.GBSnippets.openDrawer('', 'ev');
        var body = document.querySelector('#snBody');
        var btn = body && body.querySelector('#snPickSources');
        if (!btn) return { ok: false, err: 'no pick button' };
        var orig = btn.textContent;
        btn.click();
        await new Promise(function (r) { setTimeout(r, 100); });
        var cancelBtn = body.querySelector('#snCancelPick');
        var midText = btn.textContent;
        var busyOk = btn.disabled === true && !!cancelBtn && midText.indexOf('正在读取（1/2）') >= 0 && midText.indexOf('大报告.pdf') >= 0;
        if (cancelBtn) cancelBtn.click();
        await new Promise(function (r) { setTimeout(r, 150); });
        var restoredOk = !body.querySelector('#snCancelPick') && btn.disabled === false && btn.textContent === orig;
        document.querySelector('#snClose').click();
        return { ok: busyOk && restoredOk, busyOk: busyOk, restoredOk: restoredOk, midText: midText, orig: orig };
      } catch (e) { return { ok: false, err: String(e && e.stack || e) }; }
    })()`);
    const snCloseCancel = await run(`(async () => {
      try {
        await window.GBSnippets.openDrawer('', 'ev');
        var btn = document.querySelector('#snBody #snPickSources');
        if (!btn) return { ok: false, err: 'no pick button' };
        btn.click();
        await new Promise(function (r) { setTimeout(r, 120); });
        var busy = btn.disabled === true;
        document.querySelector('#snClose').click();
        await new Promise(function (r) { setTimeout(r, 150); });
        var hidden = document.querySelector('#snMask').hidden;
        await window.GBSnippets.openDrawer('', 'ev');
        var btn2 = document.querySelector('#snBody #snPickSources');
        var canReopen = !!btn2 && !btn2.disabled;
        var close2 = document.querySelector('#snClose');
        if (close2) close2.click();
        return { ok: busy && hidden && canReopen, busy: busy, hidden: hidden, canReopen: canReopen };
      } catch (e) { return { ok: false, err: String(e && e.stack || e) }; }
    })()`);
    const closeCancelOk = !!(snCloseCancel && snCloseCancel.ok === true && pickCancelCalls6.length === 2);
    report('范例库批量上传：文件数/总大小限制、异步读取、PDF 单份回传、进度与取消、关闭弹窗自动取消读取',
      mainLimitOk && asyncReadOk && pdfSingleOk && progressSrcOk && snPickCancel && snPickCancel.ok === true && closeCancelOk,
      JSON.stringify({ mainLimitOk, asyncReadOk, pdfSingleOk, progressSrcOk, snPickCancel, snCloseCancel, pickCancelCalls6 }));
  } catch (e6) {
    report('范例库批量上传限制与取消回归', false, String(e6 && e6.stack || e6));
  } finally {
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (e6c) { }
    try { ipcMain.removeHandler('snippets:cancel-pick'); } catch (e6d) { }
  }

  /* 范例库交互健壮性：IPC 失败提示与按钮恢复、清空全部改单次批量 IPC、打开文件等待队列 */
  try {
    const mainSrc8 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'main.js'), 'utf8');
    const preloadSrc8 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'preload.js'), 'utf8');
    const snUiSrc8 = fs.readFileSync(path.join(TEST_DIR, '..', 'app', 'snippets-ui.js'), 'utf8');
    const queueOk8 = srcRe(mainSrc8, /__pendingOpenPaths\s*=\s*\[\]/) && srcHas(mainSrc8, "__pendingOpenPaths.push(") &&
      srcHas(mainSrc8, "__pendingOpenPaths.splice(0)") && mainSrc8.indexOf('__pendingOpenPath =') < 0;
    const clearIpcOk8 = mainSrc8.indexOf("'snippets:clear'") >= 0 && preloadSrc8.indexOf('snippets:clear') >= 0 &&
      snUiSrc8.indexOf('root.GBApi.snippets.clear()') >= 0 && mainSrc8.indexOf('SNIPPETS.clearStd') >= 0;
    const errToastOk8 = ['改名失败：', '删除失败：', '导出失败：', '导入失败：', '读取失败：', '清空失败：', '入库失败：', '保存失败：'].every(function (k) {
      return snUiSrc8.indexOf(k) >= 0;
    });
    let calls8 = { renameProj: 0, remove: 0, clear: 0, exportPack: 0, importPack: 0, pick: 0 };
    try { ipcMain.removeHandler('snippets:list'); } catch (e8a) { }
    try { ipcMain.removeHandler('snippets:rename-project'); } catch (e8b) { }
    try { ipcMain.removeHandler('snippets:delete'); } catch (e8c) { }
    try { ipcMain.removeHandler('snippets:clear'); } catch (e8d) { }
    try { ipcMain.removeHandler('snippets:export'); } catch (e8e) { }
    try { ipcMain.removeHandler('snippets:import-pack'); } catch (e8f) { }
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (e8g) { }
    ipcMain.handle('snippets:list', async () => ({ ok: true, data: { ev: { '4.1.1': [{ id: 's1', title: '旧标题', text: '评价要点文本' }] }, att: {} } }));
    ipcMain.handle('snippets:rename-project', async () => { calls8.renameProj++; throw new Error('模拟改名失败'); });
    ipcMain.handle('snippets:delete', async () => { calls8.remove++; return { ok: false, error: '模拟删除失败' }; });
    ipcMain.handle('snippets:clear', async () => { calls8.clear++; return { ok: true, removed: 1, data: { ev: {}, att: {} } }; });
    ipcMain.handle('snippets:export', async () => { calls8.exportPack++; throw new Error('模拟导出失败'); });
    ipcMain.handle('snippets:import-pack', async () => { calls8.importPack++; throw new Error('模拟导入失败'); });
    ipcMain.handle('snippets:pick-sources', async () => { calls8.pick++; throw new Error('模拟读取失败'); });
    const snUiErr8 = await run(`(async () => {
      try {
        var oldPrompt = window.prompt, oldConfirm = window.confirm;
        window.prompt = function () { return '新标题'; };
        window.confirm = function () { return true; };
        function toastText() { var el = document.getElementById('toast'); return el ? String(el.textContent || '') : ''; }
        function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
        await window.GBSnippets.openDrawer('4.1.1', 'ev');
        var body = document.querySelector('#snBody');
        var clauseNoRename = !body.querySelector('[data-sn-act="rename"]');
        body.querySelector('[data-sn-act="del"]').click();
        await wait(80);
        var delToast = toastText();
        var delOk = delToast.indexOf('删除失败') >= 0 && delToast.indexOf('模拟删除失败') >= 0 && !!body.querySelector('.sn-item');
        document.querySelector('#snClose').click();
        await window.GBSnippets.openDrawer('', 'ev');
        await wait(30);
        body = document.querySelector('#snBody');
        var projRenameBtn = body.querySelector('[data-sn-renameproj="1"]');
        if (projRenameBtn) projRenameBtn.click();
        await wait(80);
        var rnIn = document.querySelector('.sn-prompt-in');
        if (rnIn) { rnIn.value = '新标题'; var rnOk = document.querySelector('.sn-prompt-ops .primary'); if (rnOk) rnOk.click(); }
        await wait(120);
        var renameToast = toastText();
        var renameOk = clauseNoRename && !!projRenameBtn && renameToast.indexOf('改名失败') >= 0 && renameToast.indexOf('模拟改名失败') >= 0 && !!body.querySelector('.sn-item');
        body.querySelector('#snExportPack').click();
        await wait(80);
        var expToast = toastText();
        var expOk = expToast.indexOf('导出失败') >= 0 && expToast.indexOf('模拟导出失败') >= 0;
        body.querySelector('#snImportPack').click();
        await wait(80);
        var impToast = toastText();
        var impOk = impToast.indexOf('导入失败') >= 0 && impToast.indexOf('模拟导入失败') >= 0;
        var pickBtn = body.querySelector('#snPickSources');
        var pickOrig = pickBtn ? pickBtn.textContent : '';
        if (pickBtn) pickBtn.click();
        await wait(100);
        var pickToast = toastText();
        var pickOk = !!pickBtn && pickBtn.disabled === false && !body.querySelector('#snCancelPick') && pickBtn.textContent === pickOrig &&
          pickToast.indexOf('读取失败') >= 0 && pickToast.indexOf('模拟读取失败') >= 0;
        var clearBtn = body.querySelector('#snClearAll');
        if (clearBtn) clearBtn.click();
        await wait(100);
        var clearToast = toastText();
        var emptyEl = body.querySelector('.sn-mcard .sn-empty');
        var clearUiOk = !!clearBtn && clearToast.indexOf('已清空范例库') >= 0 && !!emptyEl && /当前范例库为空/.test(emptyEl.textContent || '');
        window.prompt = oldPrompt; window.confirm = oldConfirm;
        document.querySelector('#snClose').click();
        return { ok: renameOk && delOk && expOk && impOk && pickOk && clearUiOk, renameOk: renameOk, delOk: delOk, expOk: expOk, impOk: impOk, pickOk: pickOk, clearUiOk: clearUiOk,
          toasts: { renameToast: renameToast, delToast: delToast, expToast: expToast, impToast: impToast, pickToast: pickToast, clearToast: clearToast } };
      } catch (e) { try { document.querySelector('#snClose').click(); } catch (e2) { } return { ok: false, err: String(e && e.stack || e) }; }
    })()`);
    const clearCallOk8 = calls8.clear === 1 && calls8.remove === 1 && calls8.renameProj === 1;
    const noItemRename8 = snUiSrc8.indexOf('data-sn-act="rename"') < 0 && snUiSrc8.indexOf('data-sn-ga="rename"') < 0 &&
      snUiSrc8.indexOf('data-sn-renameproj="1"') >= 0 && snUiSrc8.indexOf('root.GBApi.snippets.renameProject') >= 0;
    report('范例库交互健壮性：改名收拢到总览项目级（条文/单条无改名），改名/删除/导入/导出/读取失败有提示且按钮恢复，清空全部改单次批量 IPC，打开文件等待改队列',
      queueOk8 && clearIpcOk8 && errToastOk8 && clearCallOk8 && noItemRename8 && snUiErr8 && snUiErr8.ok === true,
      JSON.stringify({ queueOk8, clearIpcOk8, errToastOk8, clearCallOk8, noItemRename8, calls8, snUiErr8 }));
  } catch (e8) {
    report('范例库交互健壮性回归', false, String(e8 && e8.stack || e8));
  } finally {
    ['snippets:list', 'snippets:rename-project', 'snippets:delete', 'snippets:clear', 'snippets:export', 'snippets:import-pack', 'snippets:pick-sources'].forEach(function (ch8) {
      try { ipcMain.removeHandler(ch8); } catch (e8h) { }
    });
  }

  /* 范例库总览按项目分组：每个项目独立一块，可只删除某个项目，不影响其他项目；范例库仅本机保存，分享走导出范例包 */
  try {
    const mainSrc10 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'main.js'), 'utf8');
    const preloadSrc10 = fs.readFileSync(path.join(TEST_DIR, '..', 'desktop', 'preload.js'), 'utf8');
    const snUi10 = fs.readFileSync(path.join(TEST_DIR, '..', 'app', 'snippets-ui.js'), 'utf8');
    const localOnlySrc10 = snUi10.indexOf('范例库只保存在本机') >= 0 && snUi10.indexOf('不上传云端') >= 0 &&
      snUi10.indexOf('团队共享') < 0;
    const projIpcSrc10 = mainSrc10.indexOf("'snippets:delete-project'") >= 0 &&
      preloadSrc10.indexOf('snippets:delete-project') >= 0 &&
      snUi10.indexOf('root.GBApi.snippets.deleteProject') >= 0 && mainSrc10.indexOf('SNIPPETS.deleteProject') >= 0;
    const projRenameIpcSrc10 = mainSrc10.indexOf("'snippets:rename-project'") >= 0 &&
      preloadSrc10.indexOf('snippets:rename-project') >= 0 && preloadSrc10.indexOf('renameProject:') >= 0 &&
      snUi10.indexOf('root.GBApi.snippets.renameProject') >= 0 && mainSrc10.indexOf('SNIPPETS.renameProject') >= 0 &&
      snUi10.indexOf('data-sn-act="rename"') < 0 && snUi10.indexOf('data-sn-ga="rename"') < 0;
    const snStore10 = {
      ev: {
        '4.1.1': [{ id: 'a1', title: '项目A', text: '项目A评价要点', bt: '' }],
        '4.1.2': [{ id: 'b1', title: '项目B', text: '项目B评价要点', bt: '' }]
      },
      att: {
        '4.1.1': [{ id: 'a2', title: '项目A', text: '项目A实际提交材料', bt: '' }]
      }
    };
    const delTitles10 = [];
    const renameCalls10 = [];
    try { ipcMain.removeHandler('snippets:list'); } catch (e10a) { }
    try { ipcMain.removeHandler('snippets:delete-project'); } catch (e10b) { }
    try { ipcMain.removeHandler('snippets:rename-project'); } catch (e10b2) { }
    ipcMain.handle('snippets:list', async () => ({ ok: true, data: snStore10 }));
    ipcMain.handle('snippets:rename-project', async (_e, p) => {
      const title = String((p && p.title) || '');
      const next = String((p && p.newTitle) || '').replace(/\s+/g, ' ').trim();
      renameCalls10.push(title + '→' + next);
      if (title !== '项目B' || next !== '项目B改') return { ok: false, error: '意外改名' };
      let changed = 0;
      ['ev', 'att'].forEach(function (kind) {
        Object.keys(snStore10[kind]).forEach(function (cid) {
          snStore10[kind][cid].forEach(function (x) { if (x.title === title) { x.title = next; changed++; } });
        });
      });
      return { ok: true, changed: changed, title: next, data: snStore10 };
    });
    ipcMain.handle('snippets:delete-project', async (_e, p) => {
      const title = String((p && p.title) || '');
      delTitles10.push(title);
      if (title !== '项目A') return { ok: false, error: '意外删除其他项目' };
      let removed = 0, evRemoved = 0, attRemoved = 0;
      ['ev', 'att'].forEach(function (kind) {
        Object.keys(snStore10[kind]).forEach(function (cid) {
          const arr = snStore10[kind][cid];
          const next = arr.filter(function (x) { return x.title !== title; });
          const diff = arr.length - next.length;
          if (diff) {
            removed += diff;
            if (kind === 'ev') evRemoved += diff; else attRemoved += diff;
            if (next.length) snStore10[kind][cid] = next; else delete snStore10[kind][cid];
          }
        });
      });
      return { ok: true, removed: removed, evRemoved: evRemoved, attRemoved: attRemoved, data: snStore10 };
    });
    const ui10 = await run(`(async () => {
      var oldConfirm10 = window.confirm;
      try {
        var confirms10 = [];
        window.confirm = function (msg) { confirms10.push(String(msg || '')); return true; };
        function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
        await window.GBSnippets.openDrawer('', 'ev');
        var body = document.querySelector('#snBody');
        var localTxt10 = String(body.textContent || '');
        var copyOk = localTxt10.indexOf('范例库只保存在本机') >= 0 && localTxt10.indexOf('不上传云端') >= 0;
        function projTitles() {
          return Array.from(body.querySelectorAll('.sn-proj .sn-proj-title')).map(function (x) { return String(x.textContent || '').trim(); }).sort().join('|');
        }
        var beforeTitles = projTitles();
        var sel0 = body.querySelector('#snProjSel');
        var prev0 = body.querySelector('#snProjPrev');
        var next0 = body.querySelector('#snProjNext');
        var barInitial = { hasSel: !!sel0, optN: sel0 ? sel0.options.length : 0, val: sel0 ? sel0.value : '',
          prevDisabled: prev0 ? prev0.disabled : null, nextDisabled: next0 ? next0.disabled : null,
          pos: String((body.querySelector('.sn-proj-pos') || {}).textContent || '') };
        if (next0) next0.click();
        await wait(30);
        body = document.querySelector('#snBody');
        var selA = body.querySelector('#snProjSel');
        var stepA = { titles: projTitles(), val: selA ? selA.value : '',
          pos: String((body.querySelector('.sn-proj-pos') || {}).textContent || ''),
          prevDisabled: (body.querySelector('#snProjPrev') || {}).disabled, nextDisabled: (body.querySelector('#snProjNext') || {}).disabled };
        var nextA = body.querySelector('#snProjNext');
        if (nextA) nextA.click();
        await wait(30);
        body = document.querySelector('#snBody');
        var stepB = { titles: projTitles(), val: (body.querySelector('#snProjSel') || {}).value || '',
          pos: String((body.querySelector('.sn-proj-pos') || {}).textContent || ''),
          prevDisabled: (body.querySelector('#snProjPrev') || {}).disabled, nextDisabled: (body.querySelector('#snProjNext') || {}).disabled };
        var prevB = body.querySelector('#snProjPrev');
        if (prevB) prevB.click();
        await wait(30);
        body = document.querySelector('#snBody');
        var stepBack = { titles: projTitles(), val: (body.querySelector('#snProjSel') || {}).value || '' };
        var selAll = body.querySelector('#snProjSel');
        if (selAll) { selAll.value = 'all'; selAll.dispatchEvent(new Event('change', { bubbles: true })); }
        await wait(30);
        body = document.querySelector('#snBody');
        var backAllTitles = projTitles();
        var aCard = Array.from(body.querySelectorAll('.sn-proj')).filter(function (c) { return c.getAttribute('data-sn-ptitle') === '项目A'; })[0];
        var aItems = aCard ? aCard.querySelectorAll('.sn-item[data-sn-gitem]').length : 0;
        var aMeta = aCard ? String((aCard.querySelector('.sn-proj-meta') || {}).textContent || '') : '';
        var delBtn = aCard ? aCard.querySelector('.sn-del-proj') : null;
        if (delBtn) delBtn.click();
        await wait(120);
        body = document.querySelector('#snBody');
        var afterTitles = projTitles();
        var afterItems = body.querySelectorAll('.sn-item[data-sn-gitem]').length;
        var toastEl = document.getElementById('toast');
        var toastTxt = toastEl ? String(toastEl.textContent || '') : '';
        var hasClearAll = !!body.querySelector('#snClearAll');
        var itemRenameBtns = body.querySelectorAll('.sn-item [data-sn-ga="rename"]').length;
        var itemCountBeforeRename = body.querySelectorAll('.sn-item[data-sn-gitem]').length;
        var bCard = Array.from(body.querySelectorAll('.sn-proj')).filter(function (c) { return c.getAttribute('data-sn-ptitle') === '项目B'; })[0];
        var rnBtn = bCard ? bCard.querySelector('[data-sn-renameproj="1"]') : null;
        if (rnBtn) rnBtn.click();
        await wait(80);
        var rnIn = document.querySelector('.sn-prompt-in');
        if (rnIn) { rnIn.value = '项目B改'; var rnOk = document.querySelector('.sn-prompt-ops .primary'); if (rnOk) rnOk.click(); }
        await wait(120);
        body = document.querySelector('#snBody');
        var renamedTitles = projTitles();
        var renameToast = toastEl ? String(toastEl.textContent || '') : '';
        var itemCountAfterRename = body.querySelectorAll('.sn-item[data-sn-gitem]').length;
        window.confirm = oldConfirm10;
        document.querySelector('#snClose').click();
        return { copyOk: copyOk, beforeTitles: beforeTitles, afterTitles: afterTitles, aItems: aItems, aMeta: aMeta,
          hasDelBtn: !!delBtn, afterItems: afterItems, toastTxt: toastTxt, hasClearAll: hasClearAll, confirms: confirms10,
          barInitial: barInitial, stepA: stepA, stepB: stepB, stepBack: stepBack, backAllTitles: backAllTitles,
          itemRenameBtns: itemRenameBtns, itemCountBeforeRename: itemCountBeforeRename, hasRenameProjBtn: !!rnBtn,
          renamedTitles: renamedTitles, renameToast: renameToast, itemCountAfterRename: itemCountAfterRename };
      } catch (e) {
        try { window.confirm = oldConfirm10; } catch (e2) { }
        try { document.querySelector('#snClose').click(); } catch (e3) { }
        return { err: String(e && e.stack || e) };
      }
    })()`);
    const barOk10 = !!ui10 && ui10.barInitial && ui10.barInitial.hasSel && ui10.barInitial.optN === 3 &&
      ui10.barInitial.val === 'all' && ui10.barInitial.prevDisabled === true && ui10.barInitial.nextDisabled === false &&
      ui10.barInitial.pos === '共 2 个项目' &&
      ui10.stepA && ui10.stepA.titles === '项目A' && ui10.stepA.val === '项目A' &&
      ui10.stepA.pos === '1 / 2 个项目' && ui10.stepA.prevDisabled === true && ui10.stepA.nextDisabled === false &&
      ui10.stepB && ui10.stepB.titles === '项目B' && ui10.stepB.val === '项目B' &&
      ui10.stepB.pos === '2 / 2 个项目' && ui10.stepB.prevDisabled === false && ui10.stepB.nextDisabled === true &&
      ui10.stepBack && ui10.stepBack.titles === '项目A' && ui10.stepBack.val === '项目A' &&
      ui10.backAllTitles === '项目A|项目B';
    const projGroupOk10 = !!ui10 && !ui10.err && ui10.copyOk === true && barOk10 &&
      ui10.beforeTitles === '项目A|项目B' && ui10.aItems === 2 &&
      /共 2 条 · 1 个条文/.test(ui10.aMeta || '') && /评价要点 1 条 \/ 实际提交材料 1 条/.test(ui10.aMeta || '') &&
      ui10.hasDelBtn === true && ui10.afterTitles === '项目B' && ui10.afterItems === 1 &&
      delTitles10.length === 1 && delTitles10[0] === '项目A' &&
      /已删除项目「项目A」的 2 条范例/.test(ui10.toastTxt || '') &&
      Array.isArray(ui10.confirms) && ui10.confirms.some(function (m) {
        return /项目「项目A」/.test(m) && /共 2 条/.test(m) && /其他项目不受影响/.test(m);
      }) && ui10.hasClearAll === true &&
      ui10.itemRenameBtns === 0 && ui10.hasRenameProjBtn === true &&
      ui10.itemCountBeforeRename === 1 && ui10.renamedTitles === '项目B改' && ui10.itemCountAfterRename === 1 &&
      /已修改项目名称/.test(ui10.renameToast || '') &&
      renameCalls10.length === 1 && renameCalls10[0] === '项目B→项目B改';
    report('范例库总览按项目分组：只在总览按项目改名（所有条文一起改、单条无改名按钮），可单个项目删除且其余项目保留；顶部项目选择栏支持下拉及上一/下一项目切换；范例库仅本机保存、分享走导出',
      !!(localOnlySrc10 && projIpcSrc10 && projRenameIpcSrc10 && projGroupOk10),
      JSON.stringify({ localOnlySrc10, projIpcSrc10, projRenameIpcSrc10, barOk10, projGroupOk10, ui10, delTitles10, renameCalls10 }));
  } catch (e10) {
    report('范例库按项目分组与单项删除回归', false, String(e10 && e10.stack || e10));
  } finally {
    ['snippets:list', 'snippets:delete-project', 'snippets:rename-project'].forEach(function (ch10) {
      try { ipcMain.removeHandler(ch10); } catch (e10c) { }
    });
  }

  /* 50378 范例库：住宅建筑 / 公共建筑分类归档（上传识别、筛选、旧数据迁移、混合项目按部分套用） */
  try {
    const SN9 = require(path.join(ROOT, 'desktop', 'snippets-store.js'));
    const tmpSn9 = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-sn9-'));
    let storeCase9 = false, storeDbg9 = {};
    try {
      const f9 = path.join(tmpSn9, 'snippets.json');
      SN9.addItems(f9, 'gb50378-2024', [{ kind: 'ev', clauseId: '4.1.1', title: '旧未分类', text: '同文要点' }]);
      const up9 = SN9.addItems(f9, 'gb50378-2024', [{ kind: 'ev', clauseId: '4.1.1', title: '住宅重传', text: '同文要点', bt: 'r' }]);
      let l9 = SN9.list(f9, 'gb50378-2024');
      const legacyUpgradeOk9 = l9.ev['4.1.1'] && l9.ev['4.1.1'].length === 1 && l9.ev['4.1.1'][0].bt === 'r' &&
        up9.added === 0 && up9.skipped === 1;
      const addP9 = SN9.addItems(f9, 'gb50378-2024', [
        { kind: 'ev', clauseId: '4.1.1', title: '公建同文', text: '同文要点', bt: 'p' },
        { kind: 'ev', clauseId: '4.1.1', title: '住宅异文', text: '住宅独有要点', bt: 'r' }
      ]);
      l9 = SN9.list(f9, 'gb50378-2024');
      const sepOk9 = addP9.added === 2 && l9.ev['4.1.1'].length === 3 &&
        l9.ev['4.1.1'].filter(function (x) { return x.bt === 'r'; }).length === 2 &&
        l9.ev['4.1.1'].filter(function (x) { return x.bt === 'p'; }).length === 1;
      const pItem9 = l9.ev['4.1.1'].filter(function (x) { return x.bt === 'p'; })[0];
      const setRes9 = SN9.setItemBt(f9, 'gb50378-2024', 'ev', '4.1.1', pItem9.id, '');
      l9 = SN9.list(f9, 'gb50378-2024');
      const setBtOk9 = setRes9.ok && l9.ev['4.1.1'].filter(function (x) { return x.bt === ''; }).length === 1;
      const pack9 = SN9.exportPack(f9, 'gb50378-2024', 'GB/T 50378-2024');
      const packBtOk9 = pack9.ev['4.1.1'].every(function (x) { return Object.prototype.hasOwnProperty.call(x, 'bt'); }) &&
        pack9.ev['4.1.1'].filter(function (x) { return x.bt === 'r'; }).length === 2;
      const f9b = path.join(tmpSn9, 'import.json');
      const imp9 = SN9.importPack(f9b, 'gb50378-2024', JSON.stringify({
        format: 'gb-snippets-pack', version: 1,
        ev: { '4.1.2': [{ title: '混合范例包', text: '混合包正文', bt: 'm' }] }, att: {}
      }));
      const impL9 = SN9.list(f9b, 'gb50378-2024');
      const impOk9 = imp9.ok && impL9.ev['4.1.2'] && impL9.ev['4.1.2'][0].bt === 'm';
      storeCase9 = legacyUpgradeOk9 && sepOk9 && setBtOk9 && packBtOk9 && impOk9;
      storeDbg9 = { legacyUpgradeOk9, sepOk9, setBtOk9, packBtOk9, impOk9 };
    } finally { try { fs.rmSync(tmpSn9, { recursive: true, force: true }); } catch (eRm9) { } }

    const snCur9 = {
      ev: {
        '5.2.7': [
          { id: 'sr', title: '住宅范例', text: '@@GB50378_EV@@' + JSON.stringify({ t3_0_1_1: '新住宅', t3_4_1_1: '不应写入公建' }), bt: 'r' },
          { id: 'sp', title: '公建范例', text: '@@GB50378_EV@@' + JSON.stringify({ t3_0_1_1: '不应写入住宅', t3_4_1_1: '新公建' }), bt: 'p' },
          { id: 'sm', title: '混合范例', text: '混合正文内容', bt: 'm' },
          { id: 'su', title: '旧范例', text: '未分类正文内容' },
          { id: 'su2', title: '旧范例2', text: '未分类正文内容二' }
        ],
        '8.1.1': [
          { id: 'splain', title: '住宅旧文本范例', text: '☑托儿所', bt: 'r' }
        ]
      },
      att: {}
    };
    const snBtCalls9 = [];
    const snAdded9 = [];
    const snPdf9 = [
      '项目名称：分类测试项目', '建筑类型：住宅建筑',
      '4.1.1', '1 评价要点', '场地分类测试要点', '2 得分情况',
      '4 实际提交材料', '1、规划设计 | 总平面图 | 图号 JZ-01'
    ].join('\n');
    try { ipcMain.removeHandler('snippets:list'); } catch (e9a) { }
    try { ipcMain.removeHandler('snippets:set-bt'); } catch (e9b) { }
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (e9c) { }
    try { ipcMain.removeHandler('snippets:add'); } catch (e9d) { }
    ipcMain.handle('snippets:list', async () => ({ ok: true, data: snCur9 }));
    ipcMain.handle('snippets:set-bt', async (_e, p) => {
      snBtCalls9.push({ kind: p && p.kind, cid: p && p.clauseId, id: p && p.id, bt: p && p.bt });
      const arr = (snCur9[p.kind] || {})[p.clauseId] || [];
      const hit = arr.find(function (x) { return x.id === p.id; });
      if (!hit) return { ok: false, data: snCur9 };
      hit.bt = p.bt || '';
      return { ok: true, data: snCur9 };
    });
    ipcMain.handle('snippets:pick-sources', async () => ({
      ok: true,
      files: [{ name: '住宅报告.pdf', ext: '.pdf', status: 'ok', pageTexts: [snPdf9] }]
    }));
    ipcMain.handle('snippets:add', async (_e, p) => {
      const items = (p && p.items) || [];
      items.forEach(function (x) { snAdded9.push(x); });
      return { ok: true, added: items.length, skipped: 0, data: { ev: {}, att: {} } };
    });

    const snBtUi9 = await run(`(async () => {
      try {
        var T = window.__gbTest && window.__gbTest.sn503;
        if (!T) return { ok: false, err: 'no sn503 hook' };
        var oldType = window.__gbTest.rvSetProj({}).project.type;
        function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
        function closeSn() { var x = document.querySelector('#snClose'); if (x) x.click(); }
        function idsSn() {
          var body = document.querySelector('#snBody');
          return Array.from(body.querySelectorAll('.sn-item[data-sn-id]')).map(function (x) { return x.getAttribute('data-sn-id'); }).sort().join(',');
        }
        try {
          var mapsOk = T.mapsFromState({ project: { type: '住宅建筑' }, c: {} }).buildingType === 'r' &&
            T.mapsFromState({ project: { type: '公共建筑' }, c: {} }).buildingType === 'p' &&
            T.mapsFromState({ project: { type: '住宅+公建混合' }, c: {} }).buildingType === 'm' &&
            T.mapsFromState({ project: { type: '' }, c: {} }).buildingType === '';

          window.__gbTest.rvSetProj({ type: '住宅建筑' });
          await window.GBSnippets.openDrawer('5.2.7', 'ev');
          var body = document.querySelector('#snBody');
          var resViewOk = idsSn() === 'sr,su,su2' &&
            /\\(3\\)/.test(body.querySelector('[data-sn-kind="ev"]').textContent) &&
            /仅显示住宅建筑范例/.test(body.querySelector('.sn-bt-hint').textContent);
          var selSu = body.querySelector('[data-sn-setbt="su"]');
          selSu.value = 'p';
          selSu.dispatchEvent(new Event('change', { bubbles: true }));
          await wait(80);
          var reclassOk = idsSn() === 'sr,su2' && document.querySelector('#snBody').querySelector('[data-sn-setbt="su"]') === null;

          closeSn();
          window.__gbTest.rvSetProj({ type: '公共建筑' });
          await window.GBSnippets.openDrawer('5.2.7', 'ev');
          body = document.querySelector('#snBody');
          var pubViewOk = idsSn() === 'sp,su,su2' &&
            /\\(3\\)/.test(body.querySelector('[data-sn-kind="ev"]').textContent) &&
            /仅显示公共建筑范例/.test(body.querySelector('.sn-bt-hint').textContent);

          closeSn();
          window.__gbTest.rvSetProj({ type: '住宅+公建混合' });
          await window.GBSnippets.openDrawer('5.2.7', 'ev');
          body = document.querySelector('#snBody');
          var mixedAllOk = idsSn() === 'sm,sp,sr,su,su2' &&
            /住宅建筑范例用于住宅部分/.test(body.querySelector('.sn-bt-hint').textContent);
          body.querySelector('[data-sn-btview="p"]').click();
          body = document.querySelector('#snBody');
          var filterPOk = idsSn() === 'sp,su';
          body.querySelector('[data-sn-btview=""]').click();
          body = document.querySelector('#snBody');
          var emptyItemsN = body.querySelectorAll('.sn-item[data-sn-id]').length;
          var filterEmptyOk = emptyItemsN === 1 && idsSn() === 'su2';

          /* 混合项目按部分套用：住宅范例替换不覆盖公建已填内容，公建范例替换也不覆盖住宅 */
          var st9 = window.__gbSt('5.2.7');
          var oldEv9 = JSON.parse(JSON.stringify(st9.ev || {}));
          var mixedApplyOk = false, mixedApplyDbg = {};
          try {
            st9.ev = { t3_0_1_1: '原住宅', t3_4_1_1: '原公建' };
            var evR9 = '@@GB50378_EV@@' + JSON.stringify({ t3_0_1_1: '新住宅', t3_4_1_1: '不应写入公建' });
            var okR9 = T.applyValue('5.2.7', 'ev', evR9, 'replace', 50, { bt: 'r' });
            var midEv9 = JSON.parse(JSON.stringify(window.__gbSt('5.2.7').ev || {}));
            var evP9 = '@@GB50378_EV@@' + JSON.stringify({ t3_4_1_1: '新公建' });
            var okP9 = T.applyValue('5.2.7', 'ev', evP9, 'replace', 50, { bt: 'p' });
            var endEv9 = JSON.parse(JSON.stringify(window.__gbSt('5.2.7').ev || {}));
            mixedApplyOk = okR9 && okP9 && midEv9.t3_0_1_1 === '新住宅' && midEv9.t3_4_1_1 === '原公建' &&
              endEv9.t3_0_1_1 === '新住宅' && endEv9.t3_4_1_1 === '新公建';
            mixedApplyDbg = { okR9: okR9, okP9: okP9, midEv9: midEv9, endEv9: endEv9 };
          } finally {
            st9.ev = oldEv9;
          }

          /* 混合项目从弹窗按钮真实走适配器：替换/追加/旧纯文本都只能作用于当前部分 */
          var stBtn9 = window.__gbSt('5.2.7');
          var oldBtnEv9 = JSON.parse(JSON.stringify(stBtn9.ev || {}));
          var modalApplyOk = false, modalApplyDbg = {};
          var plainScopeOk = false, plainScopeDbg = {};
          try {
            body = document.querySelector('#snBody');
            var btnAll9 = body.querySelector('[data-sn-btview="all"]');
            if (btnAll9) btnAll9.click();
            body = document.querySelector('#snBody');
            stBtn9.ev = { t3_0_1_1: '原住宅', t3_4_1_1: '原公建' };
            body.querySelector('.sn-item[data-sn-id="sr"] [data-sn-act="replace"]').click();
            await wait(80);
            var evBtnR9 = JSON.parse(JSON.stringify(window.__gbSt('5.2.7').ev || {}));

            await window.GBSnippets.openDrawer('5.2.7', 'ev');
            body = document.querySelector('#snBody');
            body.querySelector('.sn-item[data-sn-id="sp"] [data-sn-act="replace"]').click();
            await wait(80);
            var evBtnP9 = JSON.parse(JSON.stringify(window.__gbSt('5.2.7').ev || {}));

            await window.GBSnippets.openDrawer('5.2.7', 'ev');
            body = document.querySelector('#snBody');
            window.__gbSt('5.2.7').ev = { t3_0_1_1: '保留住宅' };
            body.querySelector('.sn-item[data-sn-id="sr"] [data-sn-act="append"]').click();
            await wait(80);
            var evBtnApp9 = JSON.parse(JSON.stringify(window.__gbSt('5.2.7').ev || {}));
            closeSn();
            modalApplyOk = evBtnR9.t3_0_1_1 === '新住宅' && evBtnR9.t3_4_1_1 === '原公建' &&
              evBtnP9.t3_0_1_1 === '新住宅' && evBtnP9.t3_4_1_1 === '新公建' &&
              evBtnApp9.t3_0_1_1 === '保留住宅' && !Object.prototype.hasOwnProperty.call(evBtnApp9, 't3_4_1_1');
            modalApplyDbg = { evBtnR9: evBtnR9, evBtnP9: evBtnP9, evBtnApp9: evBtnApp9 };
          } finally {
            stBtn9.ev = oldBtnEv9;
            try { closeSn(); } catch (eBtnC9) { }
          }

          /* 旧纯文本范例从按钮套用：住宅范例中的公建选项不能被写入 */
          var stPlain9 = window.__gbSt('8.1.1');
          var oldPlainEv9 = JSON.parse(JSON.stringify(stPlain9.ev || {}));
          try {
            await window.GBSnippets.openDrawer('8.1.1', 'ev');
            body = document.querySelector('#snBody');
            stPlain9.ev = {};
            var plainBtn9 = body.querySelector('.sn-item[data-sn-id="splain"] [data-sn-act="replace"]');
            if (plainBtn9) plainBtn9.click();
            await wait(80);
            var evPlain9 = JSON.parse(JSON.stringify(window.__gbSt('8.1.1').ev || {}));
            plainScopeOk = !!plainBtn9 && Object.keys(evPlain9).length === 0;
            plainScopeDbg = { found: !!plainBtn9, ev: evPlain9 };
            closeSn();
          } finally {
            stPlain9.ev = oldPlainEv9;
            try { closeSn(); } catch (ePlainC9) { }
          }

          /* 总览按类型筛选 */
          closeSn();
          await window.GBSnippets.openDrawer('', 'ev');
          body = document.querySelector('#snBody');
          body.querySelector('[data-sn-mbt="p"]').click();
          body = document.querySelector('#snBody');
          var managePIds = Array.from(body.querySelectorAll('.sn-item[data-sn-gitem]')).map(function (x) { return x.getAttribute('data-sn-gid'); }).sort().join(',');
          body.querySelector('[data-sn-mbt=""]').click();
          body = document.querySelector('#snBody');
          var manageUIds = Array.from(body.querySelectorAll('.sn-item[data-sn-gitem]')).map(function (x) { return x.getAttribute('data-sn-gid'); }).sort().join(',');
          var manageOk = managePIds === 'sp,su' && manageUIds === 'su2';

          /* 切类型筛选重绘时保留滚动位置与搜索框焦点 */
          closeSn();
          window.__gbTest.rvSetProj({ type: '住宅+公建混合' });
          await window.GBSnippets.openDrawer('5.2.7', 'ev');
          body = document.querySelector('#snBody');
          body.style.maxHeight = '80px';
          body.style.overflow = 'auto';
          var snSearch0 = body.querySelector('#snSearch');
          snSearch0.focus();
          body.scrollTop = 60;
          var beforeScroll = body.scrollTop;
          var allBtnView = body.querySelector('[data-sn-btview="all"]');
          var readyBeforeView = body.getAttribute('data-sn-ready');
          var maskHiddenBeforeView = document.querySelector('#snMask').hidden;
          if (allBtnView) allBtnView.click();
          body = document.querySelector('#snBody');
          var snSearch1 = body.querySelector('#snSearch');
          var afterViewScroll = body.scrollTop;
          var focusAfterView = document.activeElement && document.activeElement.id || '';
          var readyAfterView = body.getAttribute('data-sn-ready');
          var viewKeepOk = !!allBtnView && beforeScroll > 0 && afterViewScroll === beforeScroll && focusAfterView === 'snSearch';
          body.style.maxHeight = '';
          body.style.overflow = '';
          body.scrollTop = 0;
          closeSn();

          /* 上传预览：从报告识别建筑类型；可手动改分类；确认入库带上 bt */
          closeSn();
          window.__gbTest.rvSetProj({ type: '公共建筑' });
          await window.GBSnippets.openDrawer('', 'ev');
          body = document.querySelector('#snBody');
          body.querySelector('#snPickSources').click();
          await wait(120);
          body = document.querySelector('#snBody');
          var srcSel = body.querySelector('[data-sn-src-bt="0"]');
          var noteEl = body.querySelector('.sn-bt-note');
          var autoOk = !!srcSel && srcSel.value === 'r' && /自动识别/.test((noteEl || {}).textContent || '');
          var prevBadges = Array.from(body.querySelectorAll('[data-sn-prev-bt="0"]')).map(function (x) { return x.textContent; });
          var autoBadgeOk = prevBadges.length > 0 && prevBadges.every(function (x) { return x === '住宅建筑'; });
          srcSel.value = 'p';
          srcSel.dispatchEvent(new Event('change', { bubbles: true }));
          var changedBadges = Array.from(body.querySelectorAll('[data-sn-prev-bt="0"]')).map(function (x) { return x.textContent; });
          var badgeChangeOk = changedBadges.length > 0 && changedBadges.every(function (x) { return x === '公共建筑'; });
          var noteAfter = body.querySelector('.sn-bt-note');
          var noteChangeOk = /已手动修改/.test((noteAfter || {}).textContent || '') && !/自动识别/.test((noteAfter || {}).textContent || '');
          body.querySelector('#snPrevGo').click();
          await wait(120);
          var previewOk = autoOk && autoBadgeOk && badgeChangeOk && noteChangeOk;

          closeSn();
          window.__gbTest.rvSetProj({ type: oldType });
          return {
            ok: mapsOk && resViewOk && reclassOk && pubViewOk && mixedAllOk && filterPOk && filterEmptyOk && mixedApplyOk && modalApplyOk && plainScopeOk && manageOk && viewKeepOk && previewOk,
            mapsOk: mapsOk, resViewOk: resViewOk, reclassOk: reclassOk, pubViewOk: pubViewOk,
            mixedAllOk: mixedAllOk, filterPOk: filterPOk, filterEmptyOk: filterEmptyOk, mixedApplyOk: mixedApplyOk,
            modalApplyOk: modalApplyOk, modalApplyDbg: modalApplyDbg,
            plainScopeOk: plainScopeOk, plainScopeDbg: plainScopeDbg,
            mixedApplyDbg: mixedApplyDbg, manageOk: manageOk, managePIds: managePIds, emptyItemsN: emptyItemsN,
            viewKeepOk: viewKeepOk, beforeScroll: beforeScroll, afterViewScroll: afterViewScroll, focusAfterView: focusAfterView, readyBeforeView: readyBeforeView, readyAfterView: readyAfterView, maskHiddenBeforeView: maskHiddenBeforeView,
            previewOk: previewOk, autoOk: autoOk, autoBadgeOk: autoBadgeOk, badgeChangeOk: badgeChangeOk, noteChangeOk: noteChangeOk,
            srcVal: srcSel && srcSel.value
          };
        } finally {
          try { window.__gbTest.rvSetProj({ type: oldType }); } catch (eR9) { }
          try { closeSn(); } catch (eC9) { }
        }
      } catch (e) { return { ok: false, err: String(e && e.stack || e) }; }
    })()`);
    const payloadBtOk9 = snAdded9.length > 0 && snAdded9.every(function (x) { return x.bt === 'p'; });
    const btCallOk9 = snBtCalls9.some(function (x) { return x.id === 'su' && x.bt === 'p'; });
    report('50378 范例库分住宅/公共建筑：上传按报告自动识别并可改分类，住宅/公建隔离、混合两类均可引用，旧数据升级与混合按部分套用',
      storeCase9 && snBtUi9 && snBtUi9.ok === true && payloadBtOk9 && btCallOk9,
      JSON.stringify({ storeCase9: storeCase9, storeDbg9: storeDbg9, snBtUi9: snBtUi9, slN: snAdded9.length, payloadBtOk9: payloadBtOk9, btCallOk9: btCallOk9, snBtCalls9: snBtCalls9 }));
  } catch (e9) {
    report('50378 范例库住宅/公共建筑分类回归', false, String(e9 && e9.stack || e9));
  } finally {
    ['snippets:list', 'snippets:set-bt', 'snippets:pick-sources', 'snippets:add'].forEach(function (ch9) {
      try { ipcMain.removeHandler(ch9); } catch (e9h) { }
    });
  }

  /* 范例库批量上传：弹窗关闭后，迟到的解析结果不得回写隐藏弹窗上下文 */
  try {
    try { ipcMain.removeHandler('snippets:list'); } catch (eLateA) { }
    try { ipcMain.removeHandler('snippets:pick-sources'); } catch (eLateB) { }
    ipcMain.handle('snippets:list', async () => ({ ok: true, data: { ev: {}, att: {} } }));
    ipcMain.handle('snippets:pick-sources', async () => {
      await new Promise(function (resolve) { setTimeout(resolve, 80); });
      return {
        ok: true,
        files: [{
          name: '延迟报告.pdf', ext: '.pdf', status: 'ok',
          pageTexts: ['项目名称：延迟项目\n建筑类型：住宅建筑\n4.1.1\n1 评价要点\n延迟测试要点\n2 得分情况\n4 实际提交材料\n1、材料 | 图纸 | A-01']
        }]
      };
    });
    const lateRes = await run(`(async () => {
      try {
        await window.GBSnippets.openDrawer('', 'ev');
        var btn = document.querySelector('#snPickSources');
        if (!btn) return { ok: false, err: 'no pick btn' };
        btn.click();
        await new Promise(function (r) { setTimeout(r, 20); });
        var close = document.querySelector('#snClose');
        if (close) close.click();
        await new Promise(function (r) { setTimeout(r, 220); });
        var mask = document.querySelector('#snMask');
        return {
          ok: document.querySelector('#snPrevGo') === null && document.querySelector('#snPickSources') !== null && (!mask || mask.hidden),
          prevGo: !!document.querySelector('#snPrevGo'), pickBtn: !!document.querySelector('#snPickSources'),
          hidden: !mask || mask.hidden
        };
      } catch (e) { return { ok: false, err: String(e && e.stack || e) }; }
    })()`);
    report('范例库批量上传：弹窗关闭后不再用迟到结果回写预览', !!(lateRes && lateRes.ok === true), JSON.stringify(lateRes));
  } catch (eLate) {
    report('范例库批量上传：弹窗关闭后不再用迟到结果回写预览', false, String(eLate && eLate.stack || eLate));
  } finally {
    ['snippets:list', 'snippets:pick-sources'].forEach(function (chLate) {
      try { ipcMain.removeHandler(chLate); } catch (eLateC) { }
    });
  }

  /* 跨窗口共享偏好：主题 / AI 识别配置 / 说明已读 */
  let wSpA = null, wSpB = null, wSpC = null, spDir = '';
  try {
    const SPK = require(path.join(ROOT, 'desktop', 'shared-prefs.js'));
    spDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-spref-'));
    const unitFile = path.join(spDir, 'unit-settings.json');
    let unitOk = false;
    try {
      const u0 = SPK.snapshot(unitFile);
      const uTheme = SPK.apply(unitFile, { key: 'theme', value: 'dark' });
      const uAi = SPK.apply(unitFile, { key: 'aiCfg', value: {
        engine: 'custom', base: 'https://unit.test/v1', model: 'unit-model', key: 'sk-must-not-store',
        saveKey: true, vision: true, allPages: false, excelHidden: true, excelAll: true,
        maxRows: 99999, maxCols: 1, maxTokens: 10, docImages: true, jsonMode: true
      } });
      const uHelp = SPK.apply(unitFile, { key: 'helpSeen', value: true });
      const uRaw = fs.readFileSync(unitFile, 'utf8');
      const uSnap = SPK.snapshot(unitFile);
      const uBad = SPK.apply(unitFile, { key: 'theme', value: 'blue' });
      const uRaw2 = fs.readFileSync(unitFile, 'utf8');
      unitOk = Object.keys(u0).length === 0 && uTheme.ok && uAi.ok && uHelp.ok &&
        uSnap.theme === 'dark' && uSnap.helpSeen === true &&
        uSnap.aiCfg && uSnap.aiCfg.model === 'unit-model' && uSnap.aiCfg.maxRows === 20000 &&
        uSnap.aiCfg.maxCols === 20 && uSnap.aiCfg.maxTokens === 256 &&
        !Object.prototype.hasOwnProperty.call(uSnap.aiCfg, 'key') && uRaw.indexOf('sk-must-not-store') < 0 &&
        !uBad.ok && uRaw2 === uRaw;
    } catch (eUnit) { unitOk = false; }

    const spFile = path.join(spDir, 'shared-settings.json');
    const std503Sp = {
      id: 'gb50378-2024', name: 'GB/T 50378-2019（2024年版）· 预评价', shortName: 'GB/T 50378', title: '绿色建筑评价标准',
      scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'], main: ''
    };
    const std508Sp = {
      id: 'gb50878-2013', name: 'GB/T 50878-2013（绿色工业建筑评价标准）· 设计阶段', shortName: 'GB/T 50878', title: '绿色工业建筑评价标准',
      scripts: ['standards/gb50878-2013/data.js', 'standards/gb50878-2013/report-io-ind.js', 'standards/gb50878-2013/rules.js'],
      main: 'standards/gb50878-2013/ind-app.js'
    };
    const spWins = [];
    let spStd = std503Sp;
    mocks.winContextMock = () => ({ stdId: spStd.id, wid: 9950, persist: false, defaultSession: false, standard: spStd, prefs: SPK.snapshot(spFile) });
    const spSetKeys = [];
    try { ipcMain.removeHandler('prefs:set'); } catch (eSpA) { }
    ipcMain.handle('prefs:set', async (_e, payload) => {
      if (payload && payload.key) spSetKeys.push(String(payload.key));
      const res = SPK.apply(spFile, payload || {});
      if (res.ok) spWins.forEach(function (ww) { try { if (ww && !ww.isDestroyed()) ww.webContents.send('prefs:changed', res.patch); } catch (eSpPush) { } });
      return res;
    });
    ipcMain.handle('prefs:get', async () => ({ ok: true, prefs: SPK.snapshot(spFile) }));
    const makeSpWin = async function (partition, std) {
      spStd = std;
      const ww = new BrowserWindow({
        show: false, width: 1280, height: 900,
        webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: partition }
      });
      spWins.push(ww);
      await ww.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      return ww;
    };
    const pollSp = async function (ww, expr, tries) {
      for (let i = 0; i < (tries || 40); i++) {
        const ok = await ww.webContents.executeJavaScript(expr, true).catch(function () { return false; });
        if (ok) return true;
        await new Promise(function (r) { setTimeout(r, 100); });
      }
      return false;
    };

    wSpA = await makeSpWin('gb-regress-spref-a', std503Sp);
    const aReady = await pollSp(wSpA, "!!(window.__gbTest && window.__gbTest.aiCfgSave && window.GBPrefs)", 40);
    const rA = await wSpA.webContents.executeJavaScript(`(function(){
      window.__gbTest.toggleTheme();
      window.__gbTest.aiCfgSave({ engine: 'custom', base: 'https://shared.test/v1', model: 'shared-model', key: '', saveKey: true,
        vision: true, allPages: false, excelHidden: true, excelAll: true, maxRows: 1234, maxCols: 77, docImages: true, maxTokens: 2048, jsonMode: true });
      window.__gbTest.openHelp();
      window.__gbTest.closeHelp();
      return { theme: document.documentElement.getAttribute('data-theme'), themeStored: localStorage.getItem('gbrpt_theme'),
        aiStored: localStorage.getItem('gbrpt_ai_cfg_v1'), helpStored: localStorage.getItem('gbrpt_help_seen_v1') };
    })()`, true);
    await new Promise(function (r) { setTimeout(r, 350); });
    const spAfterA = SPK.snapshot(spFile);
    const spRawA = fs.readFileSync(spFile, 'utf8');
    const aOk = aReady && rA && rA.theme === 'dark' && rA.themeStored === 'dark' && rA.helpStored === '1' &&
      spAfterA.theme === 'dark' && spAfterA.helpSeen === true && spAfterA.aiCfg &&
      spAfterA.aiCfg.engine === 'custom' && spAfterA.aiCfg.model === 'shared-model' &&
      spAfterA.aiCfg.maxRows === 1234 && spAfterA.aiCfg.maxCols === 77 && spAfterA.aiCfg.maxTokens === 2048 &&
      spAfterA.aiCfg.allPages === false && spAfterA.aiCfg.vision === true && spAfterA.aiCfg.jsonMode === true &&
      !Object.prototype.hasOwnProperty.call(spAfterA.aiCfg, 'key') && spRawA.indexOf('sk-') < 0;

    wSpB = await makeSpWin('gb-regress-spref-b', std503Sp);
    const bReady = await pollSp(wSpB, "!!(window.__gbTest && window.__gbTest.aiCfgLoad)", 40);
    const rB = await wSpB.webContents.executeJavaScript(`(function(){
      var c = window.__gbTest.aiCfgLoad(), h = document.documentElement, btn = document.getElementById('btnTheme');
      return { theme: h.getAttribute('data-theme'), themeStored: localStorage.getItem('gbrpt_theme'),
        pressed: btn && btn.getAttribute('aria-pressed'), engine: c.engine, base: c.base, model: c.model,
        vision: !!c.vision, allPages: c.allPages, maxRows: c.maxRows, maxCols: c.maxCols, maxTokens: c.maxTokens, jsonMode: !!c.jsonMode,
        aiStored: localStorage.getItem('gbrpt_ai_cfg_v1'), helpSeen: window.__gbTest.helpSeen(),
        helpStored: localStorage.getItem('gbrpt_help_seen_v1'), ctxTheme: window.GBWindowContext && window.GBWindowContext.prefs && window.GBWindowContext.prefs.theme };
    })()`, true);
    const bBootOk = bReady && rB && rB.theme === 'dark' && rB.themeStored === 'dark' && rB.pressed === 'true' &&
      rB.engine === 'custom' && rB.base === 'https://shared.test/v1' && rB.model === 'shared-model' &&
      rB.vision === true && rB.allPages === false && rB.maxRows === 1234 && rB.maxCols === 77 && rB.maxTokens === 2048 &&
      rB.jsonMode === true && /shared-model/.test(rB.aiStored || '') && rB.helpSeen === true && rB.helpStored === '1' && rB.ctxTheme === 'dark';

    /* 窗口 B 先打开“智能识别”面板，随后窗口 A 保存新配置，B 已打开的输入框必须实时刷新（Key 永不回填） */
    const bPanelBefore = await wSpB.webContents.executeJavaScript(`(function(){
      window.__gbTest.openTemplateManager('ai');
      return { paneVisible: !!(document.getElementById('aiPane') && !document.getElementById('aiPane').hidden),
        engine: (document.getElementById('aiEngine') || {}).value, base: (document.getElementById('aiBase') || {}).value,
        model: (document.getElementById('aiModel') || {}).value, key: (document.getElementById('aiKey') || {}).value,
        vision: !!(document.getElementById('aiVision') && document.getElementById('aiVision').checked),
        allPages: !!(document.getElementById('aiAllPages') && document.getElementById('aiAllPages').checked) };
    })()`, true);
    const bPanelBeforeOk = !!(bPanelBefore && bPanelBefore.paneVisible && bPanelBefore.engine === 'custom' &&
      bPanelBefore.base === 'https://shared.test/v1' && bPanelBefore.model === 'shared-model' &&
      bPanelBefore.key === '' && bPanelBefore.vision === true && bPanelBefore.allPages === false);

    wSpC = await makeSpWin('gb-regress-spref-c', std508Sp);
    const cReady = await pollSp(wSpC, "!!(window.GBIndApp && document.getElementById('btnTheme'))", 50);
    const rC1 = await wSpC.webContents.executeJavaScript(`(function(){
      var btn = document.getElementById('btnTheme');
      return { theme: document.documentElement.getAttribute('data-theme'), themeStored: localStorage.getItem('gbrpt_theme'),
        pressed: btn && btn.getAttribute('aria-pressed'), hasInd: !!window.GBIndApp };
    })()`, true);
    const cBootOk = cReady && rC1 && rC1.hasInd && rC1.theme === 'dark' && rC1.themeStored === 'dark' && rC1.pressed === 'true';

    const rLiveA = await wSpA.webContents.executeJavaScript(`(function(){
      window.__gbTest.toggleTheme();
      window.__gbTest.aiCfgSave({ engine: 'custom', base: 'https://live.test/v1', model: 'live-model-2', key: '', saveKey: true,
        vision: false, allPages: true, excelHidden: false, excelAll: false, maxRows: 500, maxCols: 50, docImages: false, maxTokens: '', jsonMode: false });
      return { theme: document.documentElement.getAttribute('data-theme'), localTheme: localStorage.getItem('gbrpt_theme') };
    })()`, true);
    await new Promise(function (r) { setTimeout(r, 350); });
    const rB2 = await wSpB.webContents.executeJavaScript(`(function(){
      var c = window.__gbTest.aiCfgLoad(), btn = document.getElementById('btnTheme');
      return { theme: document.documentElement.getAttribute('data-theme'), themeStored: localStorage.getItem('gbrpt_theme'),
        pressed: btn && btn.getAttribute('aria-pressed'), model: c.model, base: c.base,
        aiStoredModel: (JSON.parse(localStorage.getItem('gbrpt_ai_cfg_v1') || '{}') || {}).model,
        paneVisible: !!(document.getElementById('aiPane') && !document.getElementById('aiPane').hidden),
        domEngine: (document.getElementById('aiEngine') || {}).value, domBase: (document.getElementById('aiBase') || {}).value,
        domModel: (document.getElementById('aiModel') || {}).value, domKey: (document.getElementById('aiKey') || {}).value,
        domVision: !!(document.getElementById('aiVision') && document.getElementById('aiVision').checked),
        domAllPages: !!(document.getElementById('aiAllPages') && document.getElementById('aiAllPages').checked),
        domMaxRows: (document.getElementById('aiMaxRows') || {}).value, domMaxCols: (document.getElementById('aiMaxCols') || {}).value,
        domMaxTokens: (document.getElementById('aiMaxTokens') || {}).value };
    })()`, true);
    const bDomSyncedOk = !!(rB2 && rB2.paneVisible && rB2.domEngine === 'custom' && rB2.domBase === 'https://live.test/v1' &&
      rB2.domModel === 'live-model-2' && rB2.domKey === '' && rB2.domVision === false && rB2.domAllPages === true &&
      rB2.domMaxRows === '500' && rB2.domMaxCols === '50' && rB2.domMaxTokens === '');
    const bSelfBroadcastKeepKey = await wSpB.webContents.executeJavaScript(`(function(){
      var k = document.getElementById('aiKey'); if (!k) return null;
      k.value = 'sk-draft-keep';
      var cur = JSON.parse(localStorage.getItem('gbrpt_ai_cfg_v1') || '{}');
      window.dispatchEvent(new CustomEvent('gb-prefs-changed', { detail: { aiCfg: cur } }));
      var kept = k.value; k.value = '';
      return kept;
    })()`, true);
    const bSelfKeepKeyOk = bSelfBroadcastKeepKey === 'sk-draft-keep';
    const rC2 = await wSpC.webContents.executeJavaScript(`(function(){
      var btn = document.getElementById('btnTheme');
      return { theme: document.documentElement.getAttribute('data-theme'), themeStored: localStorage.getItem('gbrpt_theme'),
        pressed: btn && btn.getAttribute('aria-pressed') };
    })()`, true);
    const liveOk = rLiveA && rLiveA.theme === 'light' && rLiveA.localTheme === 'light' &&
      rB2 && rB2.theme === 'light' && rB2.themeStored === 'light' && rB2.pressed === 'false' &&
      rB2.model === 'live-model-2' && rB2.base === 'https://live.test/v1' && rB2.aiStoredModel === 'live-model-2' &&
      bDomSyncedOk && bSelfKeepKeyOk &&
      rC2 && rC2.theme === 'light' && rC2.themeStored === 'light' && rC2.pressed === 'false';

    const spSrcOk = /shared-settings\.json/.test(fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8')) &&
      /prefs:set/.test(fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8')) &&
      /initSharedPrefs/.test(fs.readFileSync(path.join(ROOT, 'app', 'boot.js'), 'utf8')) &&
      /gb-prefs-changed/.test(readAppSource()) &&
      /gb-prefs-changed/.test(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8'));
    report('跨窗口共享偏好：主题/AI 识别配置/说明已读写入主进程文件，独立临时分区窗口与工业窗口启动继承并实时同步，已打开智能识别面板字段实时刷新且不回填/不清空 API Key',
      !!(unitOk && aOk && bBootOk && bPanelBeforeOk && cBootOk && liveOk && bDomSyncedOk && bSelfKeepKeyOk && spSrcOk && spSetKeys.indexOf('theme') >= 0 && spSetKeys.indexOf('aiCfg') >= 0 && spSetKeys.indexOf('helpSeen') >= 0),
      JSON.stringify({ unitOk, aOk, bBootOk, bPanelBeforeOk, cBootOk, liveOk, bDomSyncedOk, bSelfKeepKeyOk, spSrcOk, spSetKeys, spAfterA: { theme: spAfterA.theme, helpSeen: spAfterA.helpSeen, model: spAfterA.aiCfg && spAfterA.aiCfg.model }, rA, rB, bPanelBefore, rC1, rLiveA, rB2, bSelfBroadcastKeepKey, rC2 }));
  } catch (eSp) {
    report('跨窗口共享偏好回归', false, String(eSp && eSp.stack || eSp));
  } finally {
    [wSpA, wSpB, wSpC].forEach(function (ww) { try { if (ww && !ww.isDestroyed()) ww.destroy(); } catch (eSpD) { } });
    try { ipcMain.removeHandler('prefs:set'); } catch (eSpR1) { }
    try { ipcMain.removeHandler('prefs:get'); } catch (eSpR2) { }
    mocks.winContextMock = null;
    try { fs.rmSync(spDir, { recursive: true, force: true }); } catch (eSpRm) { }
  }

  /* 工业导出分数字体格式：写进占位格的分数去掉 Placeholder Text 灰字样式，沿用模板分数格的直接格式 */
  try {
    const engSF = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZipSF = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const sbSF = { window: {} };
    new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'))(sbSF.window);
    const IOSF = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const tplSF = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const outSF = path.join(PROFILE, 'ind-score-format.docx');
    await engSF.fillTemplate(tplSF, IOSF.buildFills(IOSF.emptyState(), sbSF.window.GB_DATA), outSF);
    const zSF = await JSZipSF.loadAsync(fs.readFileSync(outSF));
    const xmlSF = await zSF.file('word/document.xml').async('string');
    const cellsSF = engSF.indexCells(xmlSF);
    const segSF = function (i) { const c = cellsSF[i]; return c ? xmlSF.slice(c[0], c[1]) : ''; };
    const firstRprSF = function (seg) {
      const r = (seg.match(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/) || [''])[0];
      return { run: r, rpr: (r.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0] };
    };
    const refRprSF = firstRprSF(segSF(37)).rpr;
    const scoreCellsSF = [28, 29, 30, 31, 32, 33, 34, 35, 44, 47, 49, 55, 57, 59];
    const scoreFormatOkSF = scoreCellsSF.every(function (i) {
      const s = segSF(i), fr = firstRprSF(s);
      return !srcRe(s, /w:rStyle\b/) && fr.rpr === refRprSF && /<w:t[^>]*>[^<]+/.test(fr.run);
    });
    const starSegSF = segSF(61), starRprSF = firstRprSF(starSegSF).rpr;
    const starFmtOkSF = !srcRe(starSegSF, /w:rStyle\b/) && srcHas(starRprSF, "w:ascii=\"宋体\"") &&
      srcHas(starRprSF, "<w:b/>") && srcHas(starRprSF, "<w:sz w:val=\"18\"/>") && srcHas(starRprSF, "<w:szCs w:val=\"18\"/>");
    const clauseTotSegSF = segSF(186), clauseTotRprSF = firstRprSF(clauseTotSegSF).rpr;
    const clauseTotOkSF = !srcRe(clauseTotSegSF, /w:rStyle\b/) && srcHas(clauseTotRprSF, "<w:b/>") &&
      srcHas(clauseTotRprSF, "<w:kern w:val=\"0\"/>") && srcHas(clauseTotRprSF, "<w:sz w:val=\"20\"/>") && srcHas(clauseTotRprSF, "<w:szCs w:val=\"20\"/>");
    report('工业导出分数字体格式与模板一致：占位格去掉灰色占位样式，沿用模板 9pt 黑色分数格式，星级/条文总分保持模板加粗字号',
      !!(scoreFormatOkSF && starFmtOkSF && clauseTotOkSF),
      JSON.stringify({ scoreFormatOkSF, starFmtOkSF, clauseTotOkSF, refRprSF, starRprSF, clauseTotRprSF }));
  } catch (eSF) {
    report('工业导出分数字体格式回归', false, String(eSF && eSF.stack || eSF));
  }

  /* 评价要点导出不加首行缩进：多段仍独立成段，模板段落格式保留；50378 项目简要说明不受影响 */
  try {
    const engEV = require(path.join(ROOT, 'desktop', 'docx-engine.js'));
    const JSZipEV = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const sbEV = { window: {} };
    new Function('window', fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'data.js'), 'utf8'))(sbEV.window);
    const IOEV = require(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'report-io-ind.js'));
    const stEV = IOEV.emptyState();
    stEV.project.name = '测试项目';
    stEV.basic.ev = '基本评价要点第一段\n基本评价要点第二段';
    stEV.c['4.1.1'] = { ev: '条文评价要点第一段\n条文评价要点第二段' };
    const fillsEV = IOEV.buildFills(stEV, sbEV.window.GB_DATA);
    const f63EV = fillsEV.find(f => f.t === 'cellAll' && f.l === 63);
    const f187EV = fillsEV.find(f => f.t === 'cellAll' && f.l === 187);
    const evFlagsOk = !!(f63EV && f63EV.splitLines && !f63EV.firstLine && f187EV && f187EV.splitLines && !f187EV.firstLine);
    const outEV = path.join(PROFILE, 'ind-ev-noindent.docx');
    await engEV.fillTemplate(path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx'), fillsEV, outEV);
    const zEV = await JSZipEV.loadAsync(fs.readFileSync(outEV));
    const xmlEV = await zEV.file('word/document.xml').async('string');
    const cellsEV = engEV.indexCells(xmlEV);
    const indCellEV = function (i) {
      const c = cellsEV[i]; const s = c ? xmlEV.slice(c[0], c[1]) : '';
      const tx = (srcMatch(s, /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || []).map(x => x.replace(/<[^>]+>/g, '')).join('|');
      return { s, paras: (srcMatch(s, /<w:p(?=[\s>/])/g) || []).length, tx };
    };
    const c63EV = indCellEV(63), c187EV = indCellEV(187);
    const evIndOk = !/w:firstLine(?:Chars)?="(?!0")/.test(c63EV.s) && !/w:firstLine(?:Chars)?="(?!0")/.test(c187EV.s) &&
      c63EV.paras === 2 && c187EV.paras === 2 &&
      /基本评价要点第一段\|基本评价要点第二段/.test(c63EV.tx) && /条文评价要点第一段\|条文评价要点第二段/.test(c187EV.tx);
    const xml78EV = await (async () => {
      const z78 = await JSZipEV.loadAsync(fs.readFileSync(path.join(ROOT, 'desktop', 'assets', 'template.docx')));
      return await z78.file('word/document.xml').async('string');
    })();
    const cells78EV = engEV.indexCells(xml78EV);
    const c180EV = xml78EV.slice(cells78EV[180][0], cells78EV[180][1]);
    const out78EV = engEV.setCellText(c180EV, '评价要点第一段\n评价要点第二段', { ph: '单击或点击此处输入文字。', splitLines: true });
    const ev78Ok = !srcRe(out78EV, /w:firstLine(?:Chars)?="(?!0")/) &&
      (srcMatch(out78EV, /<w:p(?=[\s>/])/g) || []).length === 2 &&
      out78EV.indexOf('评价要点第一段') >= 0 && out78EV.indexOf('评价要点第二段') >= 0;
    const brief78EV = engEV.setCellText(xml78EV.slice(cells78EV[79][0], cells78EV[79][1]), '简要说明第一段\n简要说明第二段', { ph: '单击或点击此处输入文字。', firstLine: true });
    const briefIndOk = srcHas(brief78EV, "w:firstLineChars=\"200\"");
    const src78EV = fs.readFileSync(path.join(ROOT, 'app', 'report-io.js'), 'utf8');
    const evFlag78Ok = srcRe(src78EV, /b\.t === 'in'[^\n]*false,\s*true\)/);
    report('导出评价要点段落去掉首行缩进（50378/50878）：多段仍独立成段，项目简要说明缩进保持不变',
      !!(evFlagsOk && evIndOk && ev78Ok && briefIndOk && evFlag78Ok),
      JSON.stringify({ evFlagsOk, evIndOk, ev78Ok, briefIndOk, evFlag78Ok, c63EV: { paras: c63EV.paras, tx: c63EV.tx }, c187EV: { paras: c187EV.paras, tx: c187EV.tx } }));
  } catch (eEV) {
    report('评价要点首行缩进回归', false, String(eEV && eEV.stack || eEV));
  }

  /* 导出 Word 目录页码刷新：50378/50878 模板都带目录域，导出后按本机 WPS/Word 实际分页回写 PAGEREF 缓存页码 */
  try {
    const tocMod = require(path.join(ROOT, 'desktop', 'toc-update.js'));
    const JSZipTOC = require(path.join(ROOT, 'desktop', 'lib', 'jszip.min.js'));
    const tpl78TOC = path.join(ROOT, 'desktop', 'assets', 'template.docx');
    const tplIndTOC = path.join(ROOT, 'desktop', 'assets', 'gb50878', 'template.docx');
    const readXmlTOC = async function (file) {
      const z = await JSZipTOC.loadAsync(fs.readFileSync(file));
      return await z.file('word/document.xml').async('string');
    };
    const xml78TOC = await readXmlTOC(tpl78TOC), xmlIndTOC = await readXmlTOC(tplIndTOC);
    const names78TOC = tocMod.collectTocBookmarks(xml78TOC), namesIndTOC = tocMod.collectTocBookmarks(xmlIndTOC);
    const collectOk = names78TOC.length === 38 && namesIndTOC.length === 15 &&
      names78TOC[0] === '_Toc17273230' && namesIndTOC[0] === '_Toc386053150';

    /* 模板里有 2 个目录 PAGEREF 书签跨段（_Toc17273262 从 8.1.8 正文跨到 8.2 评分项标题，
       _Toc17273257 从上一空段跨到 II节能与能源利用标题）：必须先收紧到标题段落，
       否则 Word/WPS 取书签起始页，和实际标题页/缓存页码会对不上。 */
    const tocXmlModTOC = require(path.join(ROOT, 'desktop', 'toc-xml.js'));
    const tocSpanCount = function (xml) {
      const refNames = new Set(tocXmlModTOC.collectTocBookmarks(xml));
      const starts = new Map(), ends = new Map();
      const ps = [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(function (m) { return m[0]; });
      ps.forEach(function (p, idx) {
        let sm;
        const sre = /<w:bookmarkStart\b[^>]*\/>/g;
        while ((sm = sre.exec(p))) {
          const id = (/\bw:id="([^"]+)"/.exec(sm[0]) || [])[1];
          const nm = (/\bw:name="([^"]+)"/.exec(sm[0]) || [])[1];
          if (id != null && nm) starts.set(id, { name: nm, idx: idx });
        }
        const ere = /<w:bookmarkEnd\b[^>]*\/>/g;
        while ((sm = ere.exec(p))) {
          const id = (/\bw:id="([^"]+)"/.exec(sm[0]) || [])[1];
          if (id != null && !ends.has(id)) ends.set(id, idx);
        }
      });
      let spans = 0;
      starts.forEach(function (s, id) {
        if (refNames.has(s.name) && ends.has(id) && ends.get(id) !== s.idx) spans++;
      });
      return spans;
    };
    const normToc = tocXmlModTOC.normalizeTocBookmarksXml(xml78TOC);
    const normParas = [...normToc.xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(function (m) { return m[0]; });
    const p82Toc = normParas.filter(function (p) { return /8\.2 评分项/.test(p) && /<w:bookmarkStart\b[^>]*w:name="_Toc17273262"/.test(p); });
    const p818Toc = normParas.filter(function (p) { return /8\.1\.8 环境宜居相关技术要求/.test(p); });
    const normOk = tocSpanCount(xml78TOC) === 2 && normToc.moved === 2 && tocSpanCount(normToc.xml) === 0 &&
      tocXmlModTOC.collectTocBookmarks(normToc.xml).length === 38 && p82Toc.length === 1 &&
      p818Toc.length === 1 && !/<w:bookmarkStart\b[^>]*w:name="_Toc17273262"/.test(p818Toc[0]);
    const tocNormCopy = path.join(PROFILE, 'toc-normalize-test.docx');
    fs.copyFileSync(tpl78TOC, tocNormCopy);
    const fakePages78 = {};
    names78TOC.forEach(function (n, i) { fakePages78[n] = 200 + i; });
    const rNormToc = await tocMod.updateDocxTocPages(tocNormCopy, { pages: fakePages78 });
    const xmlNormAfter = await readXmlTOC(tocNormCopy);
    const afterParasToc = [...xmlNormAfter.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(function (m) { return m[0]; });
    const normWorkerOk = !!(rNormToc && rNormToc.ok && rNormToc.updated === 38 && rNormToc.missing.length === 0 &&
      tocSpanCount(xmlNormAfter) === 0 && /w:name="_Toc17273262"/.test(xmlNormAfter) &&
      afterParasToc.filter(function (p) { return /8\.2 评分项/.test(p) && /<w:bookmarkStart\b[^>]*w:name="_Toc17273262"/.test(p); }).length === 1 &&
      afterParasToc.filter(function (p) { return /8\.1\.8 环境宜居相关技术要求/.test(p) && /w:name="_Toc17273262"/.test(p); }).length === 0);

    /* 覆盖导出与上次版式完全一致（仅目录缓存页码不同）时复用旧页码，跳过 WPS/Word 分页 */
    const sigBase = tocXmlModTOC.tocLayoutSignature(normToc.xml);
    const changedPageXml = normToc.xml.replace(/(PAGEREF\s+_Toc17273230[\s\S]*?<w:t(?:\s[^>]*)?>)(\d+)(<\/w:t>)/, '$1207$3');
    const changedBodyXml = normToc.xml.replace('环境宜居相关技术要求应符合现行强制性工程建设规范', '环境宜居相关技术要求应符合现行强制性工程建设规范（改动）');
    const sigToc = tocXmlModTOC.tocLayoutSignature(changedPageXml);
    const sigBody = tocXmlModTOC.tocLayoutSignature(changedBodyXml);
    const sigOk = sigBase === sigToc && sigBase !== sigBody &&
      Object.keys(tocXmlModTOC.extractTocPagesXml(changedPageXml)).length === 38 &&
      tocXmlModTOC.extractTocPagesXml(changedPageXml)['_Toc17273230'] === '207';
    const reusePrev = path.join(PROFILE, 'toc-reuse-prev.docx');
    const reuseNext = path.join(PROFILE, 'toc-reuse-next.docx');
    fs.copyFileSync(tpl78TOC, reusePrev);
    fs.copyFileSync(tpl78TOC, reuseNext);
    const rReusePrev = await tocMod.updateDocxTocPages(reusePrev, { pages: fakePages78 });
    const rReuse = await tocMod.updateDocxTocPages(reuseNext, { reuseFrom: reusePrev });
    const xmlReuseAfter = await readXmlTOC(reuseNext);
    const reusePages = tocXmlModTOC.extractTocPagesXml(xmlReuseAfter);
    const reuseOk = !!(rReusePrev && rReusePrev.ok && rReuse && rReuse.ok && rReuse.reused === true &&
      rReuse.updated === 38 && rReuse.missing.length === 0 &&
      names78TOC.every(function (n) { return reusePages[n] === String(fakePages78[n]); }) &&
      tocSpanCount(xmlReuseAfter) === 0);

    /* 用假页码验证只改 PAGEREF 域结果、保留原 run 属性，其他内容不动；不依赖本机是否装有 Office */
    const tocCopy = path.join(PROFILE, 'toc-refresh-test.docx');
    fs.copyFileSync(tplIndTOC, tocCopy);
    const fakePages = {};
    namesIndTOC.forEach(function (n, i) { fakePages[n] = 100 + i; });
    let tocStartInfo = null;
    const rToc = await tocMod.updateDocxTocPages(tocCopy, {
      pages: fakePages,
      onTocStart: function (d) { tocStartInfo = d || null; }
    });
    const xmlIndAfter = await readXmlTOC(tocCopy);
    const pagesAfter = {};
    const reToc = /<w:instrText\b[^>]*>\s*PAGEREF\s+([^\s<]+)[\s\S]*?<w:fldChar\b[^>]*w:fldCharType="separate"[^>]*\/?>[\s\S]*?<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
    let mtoc;
    while ((mtoc = reToc.exec(xmlIndAfter))) pagesAfter[mtoc[1]] = mtoc[2];
    const pageWriteOk = rToc.ok && rToc.updated === 15 && rToc.missing.length === 0 &&
      namesIndTOC.every(function (n) { return pagesAfter[n] === String(fakePages[n]); }) &&
      !srcRe(xmlIndAfter, /<w:updateFields\b/);
    const partialToc = tocMod.applyTocPagesXml(
      '<w:instrText> PAGEREF _TocA \\h </w:instrText><w:fldChar w:fldCharType="separate"/><w:r><w:t>1</w:t></w:r><w:fldChar w:fldCharType="end"/>' +
      '<w:instrText> PAGEREF _TocB \\h </w:instrText><w:fldChar w:fldCharType="separate"/><w:r><w:t>2</w:t></w:r><w:fldChar w:fldCharType="end"/>', { '_TocA': 9 });
    const partialOk = partialToc.updated === 1 && partialToc.missing.length === 1 && partialToc.missing[0] === '_TocB' &&
      /<w:t(?:\s[^>]*)?>9<\/w:t>/.test(partialToc.xml);
    const fbCopy = path.join(PROFILE, 'toc-fallback-test.docx');
    fs.copyFileSync(tplIndTOC, fbCopy);
    const fbOk = await tocMod.markUpdateFields(fbCopy) &&
      /<w:updateFields w:val="true"\/>/.test(await (async function () {
        const z = await JSZipTOC.loadAsync(fs.readFileSync(fbCopy));
        return await z.file('word/settings.xml').async('string');
      })());
    /* 部分页码命中：worker 回写命中项并把 settings.xml 更新域兜底，提示缺失书签 */
    const partCopy = path.join(PROFILE, 'toc-partial-test.docx');
    fs.copyFileSync(tplIndTOC, partCopy);
    const partialPages = {};
    partialPages[namesIndTOC[0]] = 77;
    const partRes = await tocMod.updateDocxTocPages(partCopy, { pages: partialPages });
    const partSettings = await (async function () {
      const z = await JSZipTOC.loadAsync(fs.readFileSync(partCopy));
      return await z.file('word/settings.xml').async('string');
    })();
    const partialWorkerOk = !!(partRes && partRes.ok === false && partRes.updated === 1 &&
      partRes.fallbackUpdateFields === true && Array.isArray(partRes.missing) && partRes.missing.length === 14 &&
      /<w:updateFields w:val="true"\/>/.test(partSettings));
    const mainTocSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const psTocSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'lib', 'read-docx-pages.ps1'), 'utf8');
    const tocSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'toc-update.js'), 'utf8');
    const tocWorkerSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'toc-worker.js'), 'utf8');
    const tocXmlSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'toc-xml.js'), 'utf8');
    const buildCheckToc = require(path.join(ROOT, 'desktop', 'build-check.js'));
    const preTocSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const appTocSrc = readAppSource();
    const indTocSrc = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const mainTocOk = srcRe(mainTocSrc, /TOC_UPDATE\s*=\s*require\('\.\/toc-update\.js'\)/) &&
      srcHas(mainTocSrc, "function sendExportProgress(") &&
      srcRe(mainTocSrc, /exportStagedSingle[\s\S]{0,1400}sendExportProgress\(e, \{ phase: 'file'/) &&
      srcRe(mainTocSrc, /exportStagedSingle[\s\S]{0,1700}await refreshExportToc\(stage,/) &&
      (srcMatch(mainTocSrc, /if \(it\.kind === 'self' \|\| !ac\.builtin\)\s+await refreshExportToc\(stage, \{ e: e, index: pi \+ 1/g) || []).length === 2 &&
      srcHas(mainTocSrc, "sendExportProgress(e, { phase: 'done'");
    const tocProgressOk = srcHas(tocSrc, "onTocStart") && tocStartInfo && tocStartInfo.total === 15 &&
      srcRe(preTocSrc, /onExportProgress:\s*\(cb\)\s*=>\s*sub\('export:progress', cb\)/) &&
      srcHas(appTocSrc, "expProgressHandle") && srcHas(appTocSrc, "正在刷新目录页码") &&
      srcHas(indTocSrc, "expProgressHandleInd") && srcHas(indTocSrc, "正在刷新目录页码");
    const workerTocOk = !srcHas(tocSrc, 'loadZipSafe') && !srcHas(tocSrc, 'generateAsync') &&
      srcHas(tocSrc, "new Worker(path.join(__dirname, 'toc-worker.js')") &&
      srcHas(tocSrc, 'fs.promises.copyFile(docxPath, probePath)') &&
      srcHas(tocSrc, 'reuseFrom') &&
      srcHas(tocWorkerSrc, 'loadZipSafe') && srcHas(tocWorkerSrc, 'generateAsync') &&
      srcHas(tocWorkerSrc, "type: 'need-pages'") && srcHas(tocWorkerSrc, "m.type === 'pages-result'") &&
      srcHas(tocWorkerSrc, 'fallbackUpdateFields') && srcHas(tocWorkerSrc, 'normalizeTocBookmarksXml') &&
      srcHas(tocWorkerSrc, 'tocLayoutSignature') && srcHas(tocWorkerSrc, 'reuseFrom') &&
      srcHas(tocXmlSrc, 'collectTocBookmarks') && srcHas(tocXmlSrc, 'normalizeTocBookmarksXml') &&
      srcHas(tocXmlSrc, 'extractTocPagesXml') && srcHas(tocXmlSrc, 'tocLayoutSignature') &&
      srcHas(mainTocSrc, 'reuseFrom: pre.target') &&
      (srcMatch(mainTocSrc, /refreshExportToc\(stage, \{ e: e, index: pi \+ 1, total: plans\.length, name: finalName, reuseFrom: outPath \}\)/g) || []).length === 2 &&
      buildCheckToc.REQUIRED_ASAR.indexOf('toc-worker.js') >= 0 &&
      buildCheckToc.REQUIRED_ASAR.indexOf('toc-xml.js') >= 0;
    const psTocOk = srcRe(psTocSrc, /Bookmarks\.ShowHidden\s*=\s*\$true/) &&
      srcHas(psTocSrc, "Bookmarks.Item($name).Range") && srcRe(psTocSrc, /\$rg\.Collapse\(1\)[\s\S]{0,120}Information\(1\)/) &&
      srcHas(psTocSrc, "KWPS.Application") && srcHas(psTocSrc, "Word.Application") &&
      srcHas(tocSrc, "probePath");
    report('导出 Word 目录页码刷新：50378(38 项)/50878(15 项) 目录域都能回写真实分页页码，模板跨段目录书签先收紧到标题段，仅改 PAGEREF 缓存、保留格式；覆盖导出且版式未变时复用上次页码跳过 Office；失败有 updateFields 兜底；等待分页时有进度提示；解压/回写/压缩在 worker 线程执行',
      !!(collectOk && normOk && normWorkerOk && sigOk && reuseOk && pageWriteOk && partialOk && fbOk && partialWorkerOk && mainTocOk && tocProgressOk && psTocOk && workerTocOk),
      JSON.stringify({ collectOk, normOk, normWorkerOk, sigOk, reuseOk, rReuse, rToc, pageWriteOk, partialOk, fbOk, partialWorkerOk, partRes, mainTocOk, tocProgressOk, tocStartInfo, psTocOk, workerTocOk }));
  } catch (eTOC) {
    report('导出 Word 目录页码刷新回归', false, String(eTOC && eTOC.stack || eTOC));
  }

};
