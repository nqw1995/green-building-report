/* 多文件识别面板与拖拽导入（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppMultifile = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  

  function impMode() {
    var r = document.querySelector('input[name="impMode"]:checked');
    return r ? r.value : 'col';
  }

  function impHintHTML() {
    if (__app.IMP.id === '8.2.2') {
      return '识别 <b>年径流总量控制率计算书 / 海绵城市专项设计 / 场地雨水综合利用方案</b>：' +
        '填年径流总量控制率、目标控制降雨量（日值）、雨水汇水总面积、目标控制外排量，' +
        '以及「汇水区域径流系数及控制外排量计算表」「调蓄回用设施规模及控制外排量计算表」两张表和总计；' +
        '按<b>实际</b>年径流总量控制率自动落分（文件没写实际值时用目标控制率）：达到 <b>55%</b> 给 5 分、达到 <b>70%</b> 给 10 分。' +
        '各家名词写法不一样（控制率 / 径流控制率、设计雨量 / 控制雨量、外排量 / 排放量），按表头列名对位，没有表头按列顺序。' +
        '<b>可多文件</b>：逐行追加，表满了自动加行，同一行重复导入会跳过；<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '7.2.8') {
      return '识别 <b>建筑能耗计算书 / 节能率计算书</b> 里的四行数据：供暖空调系统能耗、照明系统能耗、单位面积全年总能耗、能耗降低幅度，' +
        '按「能耗约束值 / 实际能耗」两列填；文件没写降低幅度时按 (1 - 实际 / 约束) 自动算。' +
        '<b>一份文件一张表，表满了自动增加表格，已有表不覆盖</b>；同一份文件重复拖入会跳过。';
    }
    if (__app.IMP.id === '7.2.4') {
      if (__app.IMP.scope === 'load') {
        return '当前只识别 <b>供暖空调全年计算负荷</b>：填 7.2.4 下方的负荷表和第 2 款得分；每个文件自动占一张表，表满了自动加表，已有表不覆盖。' +
          '<b>不会改动上面的围护结构热工性能表</b>。支持多文件逐份写入；清空表格只清内容，已增加的表保留。';
      }
      return '当前只识别 <b>围护结构热工性能</b>：填 7.2.4 上方热工表的 K / 太阳得热系数 / 遮阳系数和性能提高比例，并给第 1 款打分，' +
        '<b>不会改动下方的供暖空调全年计算负荷表</b>。可多文件，按文件顺序落类型Ⅰ / Ⅱ / Ⅲ列；<b>只填空格</b>。';
    }
    if (__app.sndIs(__app.IMP.id)) {
      return '本条与 <b>5.1.4 / 5.2.6 / 5.2.7</b> 共用同一套声环境报告：' +
        '《构件隔声性能分析报告》填 5.1.4 的构件隔声表、5.2.7 的「项目情况」与得分；' +
        '《室内背景噪声计算分析报告》填 5.2.6 的两款得分。导入一次，三条一起填；' +
        '<b>只填空格</b>，不覆盖你已填的内容。';
    }
    if (__app.IMP.id === '7.2.7' && __app.IMP.scope === 'aux') {
      return '当前只识别 <b>电力变压器节能评价</b> 和 <b>水泵、风机及其他电气装置节能评价</b>：' +
        '读取设备表里的额定容量、空载 / 负载损耗、短路阻抗，以及水泵 / 风机效率、依据标准、是否满足；' +
        '<b>只填空格</b>，不会改动上面的照明功率设计值表。';
    }
    if (__app.luxIs(__app.IMP.id)) {
      return '本条与 <b>5.1.5 / 7.2.7</b> 共用同一份《照度计算书》或照明设计说明表：导入一次，' +
        '5.1.5 的表格填<b>设计值 + 标准值</b>（照度），7.2.7 的表格填<b>实际值 + 目标值</b>' +
        '（照度实际 / 标准、LPD 实际 / 目标），<b>目标值按 GB/T 50034-2024 表 6.3.x 的目标值取</b>，' +
        '并按 LPD 是否达到目标值给 7.2.7 第 1 款打分。' +
        '<b>只填空格</b>，不覆盖你已填的内容；若文件里没有 UGR / 照度均匀度 / 显色指数，这三组列需手填。';
    }
    if (__app.hvIs(__app.IMP.id)) {
      return '本条识别<b>暖通设计说明 / 暖通设计计算书</b>里的「室内空调设计参数」表：' +
        '本地规则按<b>列名</b>对位；用模型时模型直接返回房间、人员密度、夏冬季温湿度、新风量，按字段校验后写入（设计值 / 标准值）。' +
        '支持 PDF / Word / 图片 / <b>DWG 图纸</b>（参数一般写在暖通设计说明里）。' +
        '<b>只填空格</b>，不覆盖你已填的内容；设计值空缺处填“/”，标准值也随之为“/”。';
    }
    if (__app.IA_TABLE[__app.IMP.id]) {
      return '本条是<b>一行一间房</b>的表格，与 5.1.1 / 5.2.1 中的另一条<b>共用同一份检测报告</b>：' +
        '导入一次，两条的表格一起往后<b>追加</b>，不覆盖已填内容；完全重复的行跳过。' +
        '表格固定 5 行，写满后多出来的房间不再写入（不会自动加行），可删掉一行或先清空。';
    }
    if (__app.therm529Is(__app.IMP.id)) {
      return '识别《室内热舒适评价分析报告》/《室内热湿环境模拟分析报告》：填 <b>自然通风或复合通风</b> 与 <b>供暖、空调（人工冷热源）</b> 两张表的汇总行（房间填“汇总”），' +
        '并按报告结论填本条得分；自然通风看时间比例，人工冷热源看Ⅱ级面积比例；报告明确给出混合工况加权结论时才填第 3 款，没有混合工况不填，留空可手填。' +
        '<b>只填空格</b>；表内其余空行填“/”，不覆盖已填内容。';
    }
    if (__app.IMP.id === '5.2.11') {
      return '识别《可调节遮阳设施面积占外窗透明部分比例计算书》/遮阳分析报告：' +
        '填<b>有阳光直射的外窗和幕墙透明部分面积</b>、<b>可控遮阳调节措施面积</b>、比例，' +
        '并把「外窗」「透明幕墙」两张统计表逐行填入；比例按<b>可控遮阳面积 ÷ 有阳光直射透明部分面积</b>复核，' +
        '再按 25% / 35% / 45% / 55% 四档自动落分。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '6.1.3') {
      return '识别<b>建筑总说明 / 总平面图</b>里的停车位内容：总停车数、无障碍停车位数量、架空车库 / 地下车库 / 机械式停车等停车方式；' +
        '停车方式只按图里明确写出的选项勾，<b>“架空车库”不自动归到“其他方式”</b>，需人工确认。' +
        '表格里<b>机动车、无障碍停车位的当地规范限值直接按设计值同步</b>；' +
        '电动汽车停车位和充电桩停车位按<b>同一项</b>识别，两种写法都会查，<b>设计值按原文实际数量填</b>。' +
        '总停车数已知时，按总停车数的 <b>30%</b> 计算应配下限填入限值：实际数量低于下限时「是否满足」填<b>否</b>，不再把设计值抬成应配值；' +
        '原文没写实际数量时只填应配下限并提示补充，不猜设计值。连总停车数也没有时留空，不瞎填。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '6.1.4') {
      return '识别<b>建筑总说明 / 总平面图</b>里的自行车停车位：<b>“自行车停车位”和“非机动车停车位”按同一项查</b>，' +
        '支持“（地上/地下）139/0”这种图面写法；设计数量会填入“自行车停车位数量”和“设计数量”，' +
        '规划条件要求的数量图纸有写才填，没写留空。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '7.1.1') {
      return '识别<b>围护结构节能率计算书 / 建筑节能设计说明</b>：气候分区、体形系数、执行标准、建筑朝向，' +
        '以及围护结构热工参数表（体形系数、窗墙比、各部位 K 值 / SC / 热阻）与是否满足判定。' +
        '<b>只写 7.1.1，不会改动 7.2.4</b>；7.2.4 的热工表和负荷表请分别在 7.2.4 页内识别。' +
        '未识别到的参数行保持空白，不自动补「/」；所有 20 个参数行都识别到（或明确无此项）且满足参照值时才自动判达标，否则控制项保持待确认。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '7.1.2') {
      return '识别<b>暖通设计说明 / 空调设备能效计算书 / SCOP 计算书 / 设备材料表</b>：空调系统计算与设计冷热负荷、是否采用多联机 / 分体空调、' +
        '是否按朝向功能细分区域并可分区控制、冷热源设备基础参数（设备编号 / 类型 / 台数 / 制冷量 / 制热量）、变频调节说明、' +
        '电冷源综合制冷性能系数 <b>SCOP</b> 设计值。' +
        '设备表只填设备基础参数，不填各类性能系数列；<b>7.1.2 第 2 款只识别 SCOP</b>：SCOP 设计值从原文识别，' +
        '限值按 <b>GB 50189-2015 第 4.2.12 条及表 4.2.12</b> 按气候区 + 冷源类型 + 名义制冷量查表，多台 / 多类型机组限值按名义制冷量加权。' +
        '气候区优先取文件写的，文件没写气候区 / 城市时<b>默认按夏热冬暖地区</b>取值（识别说明里会标出来，可在表里直接改）。' +
        '量只按文件明确写出的数填；<b>是 / 否只在文件写了做法时才勾</b>，条文原文里的“应区分…”不算项目做法。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '7.1.6') {
      return '识别<b>电梯、自动扶梯统计表 / 建筑总说明 / 电梯样本</b>：按表里的<b>设备类型及型号、台数、节能性能、节能控制措施</b>逐行落表（模板固定 2 行电梯 + 2 行扶梯）。' +
        '勾选只认文件里明确写到的做法：垂直电梯的<b>变频调速拖动、能量再生回馈、群控 / 并联、轿厢无人自动关灯、驱动器休眠、楼宇智能群控</b>；' +
        '自动扶梯的<b>变频感应启动、感应启停、变频调速、驱动器休眠</b>。条文原文里的“应采取…”不算项目做法，不会勾。' +
        '「简要说明」只摘录文件写到的措施拼句，不超过 200 字。<b>只填空格</b>；型号 / 台数请按电梯样本核对。';
    }
    if (__app.IMP.id === '7.2.6') {
      return '识别<b>暖通设计说明 / 设备表 / 风机单位风量耗功率计算书 / 耗电输热（冷）比计算书</b>：' +
        '按表头列名填<b>供暖与空调循环水泵性能参数、风机 Ws、集中供暖耗电输热比、空调耗电输冷（热）比</b>；' +
        '<b>水泵表只写冷冻 / 冷却 / 供暖循环泵，全能水处理器、过滤器、定压补水、冷却塔风机等非水泵设备不写入。</b>' +
        '文件只给风压和效率时，设计值按 <b>Ws=P/(3600·ηCD·ηF)</b> 算，风机限值按 <b>GB 50189-2015 表 4.3.22</b> 的系统形式补；' +
        '第 1 款每台风机设计值 ≤ 限值×0.8 给 2 分，第 2 款耗电输热（冷）比 ≤ 限值×0.8 给 3 分，多台全部满足才给分。' +
        '<b>耗电输热（冷）比只要填了负荷、温差、A、B、管长、α，限值和降低幅度就按 A(B+αΣL)/ΔT 和 (限值-设计值)/限值 自动算；设计值在空着时按 0.003096Σ(G·H/ηb)/ΣQ 从上面的水泵表自动补。</b>' +
        '<b>风机不写 P(Y)、S(Y)；K、X 开头优先填，没有 K/X 时再按原顺序填其他风机；风量只取大于 10000m³/h 的设备，风机表不自动增加行，超出模板 3 行不写入。</b>' +
        '<b>可多文件</b>：不同文件的风机、水泵、计算书会依次追加，模板行数不够自动加行；同一份内容重复导入会跳过。' +
        '<b>只填空行</b>，不清空你已填的内容；换文件请先点“清空表格”。';
    }
    if (__app.IMP.id === '6.2.4') {
      return '识别<b>场地周边开敞空间 / 总平面说明 / 绿色专篇</b>：到城市公园绿地、居住区公园、广场的步行距离（≤300m 得 3 分），' +
        '到中型多功能运动场地的步行距离（≤500m 得 2 分），以及是否已建 / 规划。' +
        '得分按距离自动落到两款，可手动改。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '6.2.3') {
      return '识别<b>公共服务设施分析报告 / 配套公建说明</b>：住宅侧的幼儿园 / 小学 / 中学 / 医院 / 文化活动 / 老年人日间照料步行距离、500m 内商业设施种类；' +
        '公建侧的兼容公共服务功能种类、开放公共活动空间、充电桩车位占比、500m 社会公共停车场、场地是否封闭。' +
        '按满足项数自动落分（公建 3 项 5 分 / 5 项 10 分；住宅 4 项 5 分 / 6 项 10 分），可手动改；未识别到有效数据时保留原得分，不清成 0。<b>只填空格</b>，请核对。';
    }
    if (__app.IMP.id === '6.1.2' || __app.IMP.id === '6.2.1') {
      return '识别<b>场地周边公共交通报告 / 交通分析</b>：公交站与轨道交通站的步行距离、线路名称、已建/规划，' +
        '800m 范围内线路数量，以及两张站点统计表。' +
        '<b>6.1.2 与 6.2.1 是同一份材料</b>，导一次两条一起填：6.1.2 按最近站点判 500m 内是否达标，6.2.1 填距离与线路数。' +
        '评分档位只给建议、不代填得分表。<b>只填空格</b>，请核对。';
    }
    if (!__app.IMP_COL[__app.IMP.id]) {
      return '本条没有「类型Ⅰ/Ⅱ/Ⅲ」分列：多个文件会依次识别、合并填入「评价要点」，' +
        '只填空格，同一项以后识别的文件为准。';
    }
    if (impMode() === 'merge') {
      return '所有文件按参数名合并后写入<b>「类型Ⅰ」</b>：只填空格，同一项以后识别的文件为准。';
    }
    return '按文件顺序占列：第 1 个→<b>类型Ⅰ</b>、第 2 个→<b>类型Ⅱ</b>、第 3 个→<b>类型Ⅲ</b>；' +
      '只写该列空格，不动你已填的内容；第 4 个起无处落位会被跳过。';
  }

  /* 识别面板卡片上提示读取警告、OCR 截断/失败页与 PDF 读取页数限制 */
  function impFileWarnList(f) {
    var ws = [], rawWarn = [];
    (f.warnings || []).forEach(function (w) { w = String(w == null ? '' : w).trim(); if (w) { ws.push(w); rawWarn.push(w); } });
    if (f.ocrCapped) {
      var needN = (f.ocrNeed && f.ocrNeed.length) || 0;
      var doneN = (f.ocrPages && f.ocrPages.length) || 0;
      ws.push('需要 OCR 的扫描页共 ' + needN + ' 页，本次只识别前 ' + doneN + ' 页（上限 ' + (f.ocrMax || 40) + ' 页）');
    }
    if (f.pages && f.read && f.read < f.pages) ws.push('这份 PDF 共 ' + f.pages + ' 页，本次只读了前 ' + f.read + ' 页');
    if (f.ocrFailed && f.ocrFailed.length && !/没识别出|未完成|识别失败|失败页|未能识别|OCR 失败/.test(rawWarn.join('；'))) {
      var failN = f.ocrFailed.reduce(function (n, x) {
        var a = +x.from || 0, b = +x.to || a;
        return n + (+x.count || Math.max(1, b - a + 1));
      }, 0);
      var ranges = f.ocrFailed.slice(0, 8).map(function (x) { return x.from === x.to ? String(x.from) : x.from + '-' + x.to; }).join('、');
      ws.push('扫描页有 ' + failN + ' 页未完成：第 ' + ranges + ' 页');
    }
    return ws;
  }

  function renderImpList() {
    var box = document.getElementById('impList');
    if (!box) return;
    if (!__app.IMP.files.length) { box.innerHTML = ''; return; }
    box.innerHTML = __app.IMP.files.map(function (f, i) {
      var cls = 'imp-i' + (f.status === 'ok' ? ' ok' : (f.status === 'err' ? ' err' : ''));
      var stTxt = f.status === 'ok' ? ('已识别 ' + f.hit + ' 项')
        : f.status === 'err' ? (f.err || '识别失败')
          : f.status === 'skip' ? (f.err || '跳过')
            : '待识别';
      var colTxt = __app.IMP_COL[__app.IMP.id] && __app.IMP.scope !== 'load' && f.col >= 5 && f.col <= 7 ? ('类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][f.col - 5]) : '';
      var missTip = (f.miss && f.miss.length) ? ' title="未识别：' + __app.esc(f.miss.join('、')) + '"' : '';
      var warns = impFileWarnList(f);
      return '<div class="' + cls + '">' +
        '<div class="imp-row">' +
        '<span class="no">' + (i + 1) + '</span>' +
        '<span class="nm" title="' + __app.esc(f.path || f.name) + '">' + __app.esc(f.name) + '</span>' +
        (colTxt ? '<span class="col">' + colTxt + '</span>' : '') +
        '<span class="st ' + (f.status === 'ok' ? 'ok' : f.status === 'err' ? 'err' : '') + '"' + missTip + '>' +
        __app.esc(stTxt) + '</span>' +
        '<span class="rm" data-rm="' + i + '">移除</span></div>' +
        (warns.length ? '<div class="imp-warn">⚠ ' + __app.esc(warns.join('；')) + '</div>' : '') +
        '</div>';
    }).join('');
  }

  function updateImpStat() {
    var el = document.getElementById('impStat');
    if (!el) return;
    if (__app.IMP.busy) { el.innerHTML = '正在读取文件…'; return; }
    var ok = 0, miss = 0;
    __app.IMP.files.forEach(function (f) { if (f.status === 'ok') ok++; miss += (f.miss ? f.miss.length : 0); });
    el.innerHTML = __app.IMP.files.length
      ? ('共 <b>' + __app.IMP.files.length + '</b> 个文件 · 成功 <b>' + ok + '</b>' +
        (miss ? ' · 未识别 <b>' + miss + '</b> 项' : ''))
      : '';
  }

  function openImp(id, scope) {
    var c = __app.BY[id]; if (!c) return;
    scope = scope || '';
    __app.IMP = { id: id, scope: scope, files: [], busy: false, snapshot: null, snapIds: null, postSnapshot: null, autoRun: false, ownerDoc: __app.DOCS[__app.ACTIVE] || null };
    var cur = document.getElementById('impCur');
    if (cur) {
      cur.textContent = c.id + '　' + String(c.title || '').slice(0, 26) +
        (id === '7.2.4' ? (scope === 'load' ? '　·　供暖空调全年计算负荷' : '　·　围护结构热工性能')
          : id === '7.2.7' ? (scope === 'aux' ? '　·　电力变压器 / 水泵、风机及其他电气装置节能评价' : '　·　照明功率设计值')
            : id === '7.2.8' ? '　·　建筑能耗表（供暖空调 / 照明 / 全年总能耗）'
            : '');
    }
    var hint = document.getElementById('impHint');
    if (hint) hint.innerHTML = impHintHTML();
    var modeRow = document.querySelector('#imp .imp-mode');
    if (modeRow) {
      var hideMode = !__app.IMP_COL[id] || (id === '7.2.4' && scope === 'load');
      modeRow.hidden = hideMode;
      modeRow.style.display = hideMode ? 'none' : '';
    }
    var undo = document.getElementById('impUndo');
    if (undo) undo.disabled = true;
    document.getElementById('imp').hidden = false;
    renderImpList(); updateImpStat();
  }

  function closeImp() {
    var el = document.getElementById('imp');
    if (el) el.hidden = true;
  }

  function addImpPaths(paths, api) {
    api = api || window.GBApi || {};
    if (!api.readDocs) { __app.toast('桌面版才支持本地识别'); return Promise.resolve(false); }
    var list = (paths || []).filter(Boolean);
    if (!list.length) return Promise.resolve(false);
    var myDoc = __app.DOCS[__app.ACTIVE] || null, myImp = __app.IMP;
    __app.IMP.busy = true; updateImpStat();
    return __app.readDocsNow(list, api).then(function (r) {
      /* 读取大文件/OCR 期间可能切换报告或重新打开识别面板，结果只回原面板、原文档 */
      if ((__app.DOCS[__app.ACTIVE] || null) !== myDoc || __app.IMP !== myImp) {
        myImp.busy = false; myImp.autoRun = false;
        return false;
      }
      (r && r.files ? r.files : []).forEach(function (f) {
        var hasText = !!(f.ok && f.text);
        /* 保留完整读取结果：kind/pages/pageStarts/warnings/ocrCapped/ocrFailed/key/images 等
           识别来源页码、警告提示和视觉读图都需要它们，不能只留 path/name/text */
        __app.IMP.files.push(Object.assign({}, f, {
          path: f.path,
          name: f.name || String(f.path || '').split(/[\\/]/).pop(),
          text: f.text || '',
          status: hasText ? 'ready' : 'err',
          err: hasText ? '' : (f.error || (f.ok ? '文件里没读到文字（可能是扫描件，请换清晰版）' : '读取失败')),
          done: [], miss: [], col: 0, hit: 0
        }));
      });
      __app.IMP.busy = false;
      renderImpList(); updateImpStat();
      /* 直接拖多个文件到卡片上：读完自动开始识别，不用再点一次 */
      if (__app.IMP.autoRun) {
        __app.IMP.autoRun = false;
        runImp();
      }
      return true;
    }).catch(function (err) {
      myImp.busy = false; myImp.autoRun = false;
      if ((__app.DOCS[__app.ACTIVE] || null) !== myDoc || __app.IMP !== myImp) return false;
      renderImpList(); updateImpStat();
      __app.toast('读取失败：' + ((err && err.message) || err));
      return false;
    });
  }

  function runImp() {
    if (!__app.IMP.files.length) { __app.toast('先把文件加进来'); return; }
    if (__app.IMP.ownerDoc && __app.IMP.ownerDoc !== (__app.DOCS[__app.ACTIVE] || null)) {
      __app.toast('识别面板属于另一份报告标签，请切回原标签后再识别'); return;
    }
    var st = __app.cs(__app.IMP.id);
    /* 5.1.1 / 5.2.1 联动：撤销时要把两条的表格一起回滚；5.1.4 / 5.2.6 / 5.2.7 同理 */
    var cloneSnap = function (x) { return x ? JSON.parse(JSON.stringify(x)) : null; };
    /* 快照直接存整份条文状态（含表格、多表、防重哈希、得分与手选分），
       任何一种导入形态撤销后都能回到原样，避免逐项漏存 */
    var snapIds = __app.sndIs(__app.IMP.id) ? ['5.1.4', '5.2.6', '5.2.7']
      : __app.luxIs(__app.IMP.id) ? ['5.1.5', '7.2.7']
        : __app.IA_TABLE[__app.IMP.id] ? ['5.1.1', '5.2.1']
          : (__app.IMP.id === '6.1.2' || __app.IMP.id === '6.2.1') ? ['6.1.2', '6.2.1']
            : [__app.IMP.id];
    var snaps = {};
    var provJobs = [];
    snapIds.forEach(function (sid) { snaps[sid] = cloneSnap(__app.cs(sid)); });
    var impScoreBefore = __app.scoreSnapStates(snapIds);
    __app.IMP.snapIds = snapIds.slice();
    __app.IMP.postSnapshot = null;
    __app.IMP.snapshot = JSON.stringify({ full: 1, id: __app.IMP.id, snaps: snaps });
    st.ev = st.ev || {};
    var recBeforeImp = __app.recSnapBefore(snapIds);
    var mode = (__app.IMP_COL[__app.IMP.id] && !(__app.IMP.id === '7.2.4' && __app.IMP.scope === 'load')) ? impMode() : 'merge', ci = 0, total = 0, missN = 0, fullN = 0, dupN = 0, loadNewN = 0;
    var luxRes = null, luxFiles = 0, hvRes = null, thermRes = null, dayRes = null, r529Res = null, pbRes = null, loadRates = [], rates728 = [];
    var climDef712 = false;   /* 7.1.2 的 SCOP 限值是否因文件没说气候区而按夏热冬暖默认取 */
    __app.IMP.files.forEach(function (f) {
      if (!f.text) return;
      var provBefore = __app.recSnapBefore(snapIds);
      var eviPrev = __app.REC_EVI_CTX;
      var eviCtx = { id: __app.IMP.id, maps: {} };
      __app.REC_EVI_CTX = eviCtx;
      var col = 5;
      if (mode === 'col') {
        if (ci > 2) { f.status = 'skip'; f.err = '超出 Ⅰ/Ⅱ/Ⅲ 三列，已跳过'; __app.REC_EVI_CTX = eviPrev; return; }
        col = 5 + ci; ci++;
      }
      var set = {}, txt = __app.normDocText(f.text), res, rowsN = 0, both = null;
      if (__app.IMP.id === '5.2.10') res = __app.rules5210(txt, set, true);
      else if (__app.IMP.id === '7.2.8') {
        /* 一份文件一张表：表空了占空表，全满自动加表；不覆盖已有表 */
        var one8p = __app.t728One(f.text, f.name);
        f._evi = one8p.evi || null;
        if (one8p.dup) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          f._dup = 0;
          res = one8p.res || { done: [], miss: ['建筑能耗表'], skipped: [], side: '' };
          rowsN = one8p.n || 0;
          if (one8p.rate != null) rates728.push(one8p.rate);
          set = {};      /* 已经按目标表写入，不能再合并回主表 */
        }
      }
      else if (__app.IMP.id === '7.2.7' && __app.IMP.scope === 'aux') {
        res = __app.rules727aux(f.text, set);   /* 设备表按 Tab 列对位，必须用原文，规范化会把中文列名之间的 Tab 吃掉 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '8.2.2') {
        res = __app.rules822(txt, set, true);      /* 年径流总量控制率 / 汇水区域表 / 调蓄回用设施表 */
        rowsN = res.hit || 0;
      }
      else if (__app.sndIs(__app.IMP.id)) {
        res = __app.rulesSnd(txt, true);
        rowsN = res.n;
      }
      else if (__app.luxIs(__app.IMP.id)) {
        res = __app.rulesLux(txt, true);
        rowsN = res.n;
        luxRes = res; luxFiles++;
      }
      else if (__app.hvIs(__app.IMP.id)) {
        res = __app.rules516(f.text, true);
        rowsN = res.n;
        hvRes = res;
      }
      else if (__app.thermIs(__app.IMP.id)) {
        res = __app.rules517(f.text);        /* 5.1.7 保留原文空格与 Tab */
        rowsN = res.n;
        thermRes = res;
      }
      else if (__app.dayIs(__app.IMP.id)) {
        res = __app.rules528(f.text, true);        /* 5.2.8 采光/天然光统计表 */
        rowsN = res.n;
        dayRes = res;
      }
      else if (__app.therm529Is(__app.IMP.id)) {
        res = __app.rules529(f.text, f.name, true);/* 5.2.9 自然通风 / 人工冷热源 */
        rowsN = res.n;
        r529Res = res;
      }
      else if (__app.IMP.id === '5.2.11') {
        res = __app.rules5211(txt, set, true);    /* 5.2.11 可调节遮阳面积比例与两张统计表 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '6.1.3') {
        res = __app.rules613(txt, set);     /* 6.1.3 停车位 / 充电条件 / 无障碍停车位 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '6.1.4') {
        res = __app.rules614(txt, set);     /* 6.1.4 自行车 / 非机动车停车位 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '6.1.2' || __app.IMP.id === '6.2.1') {
        /* 同一份材料同时写 6.1.2 与 6.2.1（面板只填空格，不覆盖已填内容） */
        pbRes = __app.pbApply(f.text, false, true);
        var pbC = (__app.IMP.id === '6.1.2') ? pbRes.r1 : pbRes.r2;
        res = { done: pbC.done, miss: pbC.miss, skipped: [], side: '', hit: pbRes.n };
        rowsN = pbRes.n;
      }
      else if (__app.IMP.id === '6.2.3') {
        res = __app.rules623(txt, set, true);      /* 6.2.3 公共服务设施 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '6.2.4') {
        res = __app.rules624(txt, set, true);      /* 6.2.4 开敞空间 / 运动场地 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '7.1.2') {
        res = __app.rules712(f.text, set);   /* 7.1.2 供暖空调分区 / 冷热源设备表，按 Tab 列对位用原文 */
        rowsN = res.hit || 0;
        if (res.clim && res.clim.def) climDef712 = true;
      }
      else if (__app.IMP.id === '7.1.6') {
        res = __app.rules716(f.text, set, true);   /* 7.1.6 电梯 / 自动扶梯统计表，按 Tab 列对位用原文 */
        rowsN = res.hit || 0;
      }
      else if (__app.IMP.id === '7.2.6') {
        res = __app.rules726(f.text, set, true);   /* 7.2.6 风机 Ws / 水泵 / 耗电输热（冷）比 */
        rowsN = res.hit || 0;
      }
      else if (__app.IA_TABLE[__app.IMP.id]) {
        both = __app.iaFillBoth(txt);
        res = (__app.IMP.id === '5.1.1') ? both.r511 : both.r521;
        rowsN = (__app.IMP.id === '5.1.1') ? both.n511 : both.n521;
        if (both.full) fullN++;
      }
      else if (__app.IMP.id === '7.1.1') {
        /* 7.1.1 单独识别：只写自己的表，不再镜像 7.2.4；
           和单文件/拖拽一样先去重、再找空列，按文件顺序落类型Ⅰ/Ⅱ/Ⅲ */
        var h711 = __app.textHash(__app.normDocText(f.text || ''));
        var d711 = __app.dupCol('7.1.1', h711);
        if (d711) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          var c711 = __app.nextImpCol('7.1.1');
          if (!c711) { f.status = 'skip'; f.err = '类型Ⅰ/Ⅱ/Ⅲ三列都已填满，已跳过'; __app.REC_EVI_CTX = eviPrev; return; }
          col = c711;
          res = __app.rules711(txt, set, null, c711);
          rowsN = res.n;
          __app.markImpCol(['7.1.1'], c711, f.name || '', h711);
        }
      }
      else if (__app.IMP.id === '7.2.4' && __app.IMP.scope === 'load') {
        /* 多文件负荷：每份文件写一张表，自动加表，不覆盖已有表；得分最后按最低降幅落 */
        var oneLoad = __app.t724LoadOne(txt, f.name);
        f._evi = oneLoad.evi || null;
        if (oneLoad.dup) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          f._dup = 0;
          res = oneLoad.res || { done: [], miss: ['供暖空调全年计算负荷'], skipped: [], side: '' };
          rowsN = oneLoad.n || 0;
          if (oneLoad.gid) loadNewN++;
          if (oneLoad.rate != null) loadRates.push(oneLoad.rate);
          set = {};   /* 已经按目标表写入，不能再往主表 t3_ 覆盖 */
        }
      }
      else if (__app.IMP.id === '7.2.4') {
        var h724 = __app.textHash(__app.normDocText(f.text || ''));
        var d724 = __app.dupCol('7.2.4', h724);
        if (d724) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          var c724 = __app.nextImpCol('7.2.4');
          if (!c724) { f.status = 'skip'; f.err = '类型Ⅰ/Ⅱ/Ⅲ三列都已填满，已跳过'; __app.REC_EVI_CTX = eviPrev; return; }
          col = c724;
          res = __app.rules724(txt, set, { col: c724, scope: __app.IMP.scope, fillEmpty: true });
          if (res && (res.hit || (res.done && res.done.length))) __app.markImpCol(['7.2.4'], c724, f.name || '', h724);
        }
      }
      else res = __app.rules724(txt, set, { col: col, scope: __app.IMP.scope, fillEmpty: true });
      /* 只填空格，不覆盖用户已填内容（与面板提示一致） */
      Object.keys(set).forEach(function (k) {
        var curV = st.ev[k];
        if (curV != null && String(curV).trim() !== '' && curV !== false) return;
        if (set[k] == null || set[k] === '') return;
        if (__app.fillKeepRadioBlocked && __app.fillKeepRadioBlocked(st, set, k)) return;
        st.ev[k] = set[k];
      });
      f.col = col;
      f.done = res.done || [];
      f.miss = res.miss || [];
      f.hit = (__app.IA_TABLE[__app.IMP.id] || __app.sndIs(__app.IMP.id) || __app.luxIs(__app.IMP.id) || __app.hvIs(__app.IMP.id) ||
        __app.thermIs(__app.IMP.id) || __app.dayIs(__app.IMP.id) || __app.therm529Is(__app.IMP.id) || __app.IMP.id === '5.2.11' || __app.IMP.id === '6.1.2' || __app.IMP.id === '6.1.3' || __app.IMP.id === '6.1.4' || __app.IMP.id === '6.2.1' || __app.IMP.id === '6.2.3' || __app.IMP.id === '6.2.4' || __app.IMP.id === '7.1.1' || __app.IMP.id === '7.1.2' || __app.IMP.id === '7.1.6' || __app.IMP.id === '7.2.6' || __app.IMP.id === '7.2.8') ? rowsN : ((res.hit != null) ? res.hit : f.done.length);
      f.status = f.hit ? 'ok' : 'err';
      if (!f.hit) f.err = __app.IA_TABLE[__app.IMP.id] ? '没有可追加的新行'
        : (__app.sndIs(__app.IMP.id) || __app.luxIs(__app.IMP.id) || __app.hvIs(__app.IMP.id) || __app.thermIs(__app.IMP.id) || __app.dayIs(__app.IMP.id) || __app.therm529Is(__app.IMP.id) || __app.IMP.id === '5.2.11' || __app.IMP.id === '6.1.2' || __app.IMP.id === '6.1.3' || __app.IMP.id === '6.1.4' || __app.IMP.id === '6.2.1' || __app.IMP.id === '6.2.3' || __app.IMP.id === '6.2.4' || __app.IMP.id === '7.1.1' || __app.IMP.id === '7.1.2' || __app.IMP.id === '7.1.6' || __app.IMP.id === '7.2.6' || __app.IMP.id === '7.2.8')
          ? '没有可填的新内容' : '没识别到本条参数';
      else f.err = '';
      if (f._dup) { f.status = 'skip'; f.err = '内容没变，已跳过'; }
      if (!f._evi) f._evi = eviCtx.maps;
      __app.REC_EVI_CTX = eviPrev;
      total += (__app.IA_TABLE[__app.IMP.id] || __app.sndIs(__app.IMP.id) || __app.luxIs(__app.IMP.id) || __app.hvIs(__app.IMP.id) ||
        __app.thermIs(__app.IMP.id) || __app.dayIs(__app.IMP.id) || __app.therm529Is(__app.IMP.id) || __app.IMP.id === '5.2.11' || __app.IMP.id === '6.1.2' || __app.IMP.id === '6.1.3' || __app.IMP.id === '6.1.4' || __app.IMP.id === '6.2.1' || __app.IMP.id === '6.2.3' || __app.IMP.id === '6.2.4' || __app.IMP.id === '7.1.1' || __app.IMP.id === '7.1.2' || __app.IMP.id === '7.1.6' || __app.IMP.id === '7.2.6' || __app.IMP.id === '7.2.8') ? rowsN : f.done.length;
      missN += f.miss.length;
      if (f.status === 'ok' && f.hit) provJobs.push({ before: provBefore, f: f, res: res || {}, hit: f.hit, evi: f._evi || null });
    });
    __app.REC_EVI_CTX = null;
    var postEvi711 = null;
    if (__app.IMP.id === '7.1.1') {
      var evr711 = __app.recEviWrap('7.1.1', function () { __app.t711ApplyControl(st, total, true); });
      postEvi711 = evr711.evi;
    }
    if (__app.IMP.id === '7.2.8' && total) {
      var minR8p = __app.t728Rescore(st);
      __app.LASTIMP = {
        id: __app.IMP.id, name: __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件'),
        n: total, miss: [], skipped: [], side: '', appendOnly: false,
        note: '本次按文件逐份写入建筑能耗表，每个文件自动占一张表，已有表不覆盖；' +
          (minR8p != null ? '综合全部能耗表降低幅度最低 ' + __app.t726Fmt(minR8p, 1) +
            '%，对应第 1 款 ' + __app.t728ScoreFromRate(minR8p) + ' 分，' : '') + '请核对'
      };
    }
    if (__app.IMP.id === '7.2.4' && __app.IMP.scope === 'load' && total) {
      var minRateP = __app.t724RescoreLoad(st);
    }
    var postEvi726 = null;
    if (__app.IMP.id === '7.2.6' && total) {
      var evr726 = __app.recEviWrap('7.2.6', function () { __app.t726Recalc(st.ev, false, false); __app.t726Score(st.ev, false); });
      postEvi726 = evr726.evi;
    }
    var impScoreAlert = __app.scoreAlertText(impScoreBefore, snapIds);
    provJobs.forEach(function (j, ji) {
      var eviUse = j.evi || null;
      if (postEvi726 && ji === provJobs.length - 1) {
        var pm = postEvi726['7.2.6'] || {}, base = (eviUse && eviUse['7.2.6']) || {}, merged = {};
        Object.keys(base).forEach(function (k) { merged[k] = base[k]; });
        Object.keys(pm).forEach(function (k) { merged[k] = pm[k]; });
        eviUse = {};
        if (j.evi) Object.keys(j.evi).forEach(function (k) { if (k !== '7.2.6') eviUse[k] = j.evi[k]; });
        eviUse['7.2.6'] = merged;
      }
      if (postEvi711 && ji === provJobs.length - 1) {
        var p711 = postEvi711['7.1.1'] || {}, base711 = (eviUse && eviUse['7.1.1']) || {}, merged711 = {};
        Object.keys(base711).forEach(function (k) { merged711[k] = base711[k]; });
        Object.keys(p711).forEach(function (k) { merged711[k] = p711[k]; });
        var eviAll711 = {};
        if (eviUse) Object.keys(eviUse).forEach(function (k) { eviAll711[k] = eviUse[k]; });
        eviAll711['7.1.1'] = merged711;
        eviUse = eviAll711;
      }
      __app.recProvAdd(snapIds, j.before, {
        name: j.f.name || '文件',
        text: j.f.text || '',
        meta: j.f,
        evi: eviUse,
        done: j.f.done || [],
        fails: j.res.fails || [],
        count: j.hit
      });
    });
    if (__app.luxIs(__app.IMP.id) && luxRes) {
      var nmLx = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var noteLx = '本次写入：5.1.5 照度（设计值/标准值）＋ 7.2.7 照度与 LPD（实际值 / 目标值，目标值按 GB/T 50034-2024 各表自动取值）';
      var handTx = [], refTx = [];
      (luxRes.rooms || []).forEach(function (r) {
        if (/楼梯间/.test(r.name)) return;
        var t = __app.luxTarget(r.name);
        if (t == null && r.LPDt == null) handTx.push(r.name);
        else if (t != null && /活动室|寝室|睡眠区|多功能活动室|喂奶室/.test(r.name)) refTx.push(r.name + ' ' + t.toFixed(1));
      });
      if (refTx.length) noteLx += '；GB/T 50034-2024 表6.3.9未单列幼儿园这些房间，目标值按表6.3.3、6.3.9、6.3.15相近功能房间取：' + refTx.slice(0, 6).join('、') + (refTx.length > 6 ? ' 等' : '');
      if ((luxRes.rooms || []).some(function (r) { return /楼梯间/.test(r.name); })) noteLx += '；楼梯间 GB/T 50034-2024 表6.3.9、6.3.15 未单列，目标值留空不填；照度按表5.3.8教育建筑楼梯间 100 lx（UGR 22 / U0 0.40 / Ra 80）';
      if (handTx.length) noteLx += '；GB/T 50034-2024 目标值表没有这些房间，目标值需手填：' + handTx.slice(0, 6).join('、') + (handTx.length > 6 ? ' 等' : '');
      if ((luxRes.rooms || []).some(function (r) { return /喂奶室/.test(r.name); })) noteLx += '；喂奶室 GB/T 50034-2024 表5.3.8 未列，照度标准值按 JGJ 39-2016 表6.3.4 取 150 lx（UGR 19 / U0 0.6 / Ra 80）';
      if (luxRes.fix && luxRes.fix.length) {
        var fxL = luxRes.fix.map(function (f) { return f.room + ' ' + f.what + ' ' + f.from + '→' + f.to; });
        noteLx += '；识别值与规范值不同的 ' + fxL.length + ' 项已按 GB/T 50034-2024 改正：' + fxL.slice(0, 6).join('，') + (fxL.length > 6 ? ' 等' : '');
      }
      __app.LASTIMP = { id: __app.IMP.id, name: nmLx, n: total, miss: [], skipped: [], side: '', note: noteLx, appendOnly: false };
    }
    if (__app.IMP.id === '7.2.7' && __app.IMP.scope === 'aux') {
      var nmAux = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      __app.LASTIMP = {
        id: __app.IMP.id, name: nmAux, n: total, miss: [], skipped: [], side: '', appendOnly: false,
        note: '本次只写入下半段：电力变压器节能评价 + 水泵 / 风机及其他电气装置节能评价（只填空格），上面的照明功率设计值表未动，请核对'
      };
    }
    if (__app.hvIs(__app.IMP.id) && hvRes) {
      var nmHv = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var noteHv = '本次写入 5.1.6 房间温湿度 / 新风量（只填空格）';
      if (hvRes.noStd && hvRes.noStd.length) {
        noteHv += '；这些房间文件里只给了设计值，标准值需按 GB 50736-2012 表 3.0.2 手填：' +
          hvRes.noStd.slice(0, 6).join('、') + (hvRes.noStd.length > 6 ? ' 等' : '');
      }
      __app.LASTIMP = { id: __app.IMP.id, name: nmHv, n: total, miss: [], skipped: [], side: '', note: noteHv, appendOnly: false };
    }
    if (__app.thermIs(__app.IMP.id) && thermRes && total) {
      var nmT = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var noteT = '本次写入 5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度与限值（只填空格），请核对';
      if (thermRes.pad) noteT += '；报告没算到的格子已填“/”，不会再被另一份文件合并填入（换文件请先点“清空表格”）';
      __app.LASTIMP = { id: __app.IMP.id, name: nmT, n: total, miss: [], skipped: [], side: '', note: noteT, appendOnly: false };
    }
    if (__app.dayIs(__app.IMP.id) && dayRes && total) {
      var nmD = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var noteD = '本次写入 5.2.8 采光达标面积 / 总面积 / 达标比例，并按达标比例给出可判定的得分；只填空格，请核对';
      var no528 = [];
      var dayNames = { res: '住宅 300lx/8h', inner: '公建内区', base: '地下空间', main: '公建主要功能空间 4h/d' };
      ['res', 'inner', 'base', 'main'].forEach(function (k) { if (!(dayRes.blocks && dayRes.blocks[k] && dayRes.blocks[k].length)) no528.push(dayNames[k]); });
      if (no528.length) noteD += '；本文件没有包含的统计块：' + no528.join('、');
      var auto528 = (dayRes.done || []).filter(function (s) { return s.indexOf('自动加') >= 0 || s.indexOf('重算') >= 0 || s.indexOf('跳过') >= 0; });
      if (auto528.length) noteD += '；' + auto528.join('；');
      __app.LASTIMP = { id: __app.IMP.id, name: nmD, n: total, miss: [], skipped: [], side: dayRes.side || '', note: noteD, appendOnly: false };
    }
    if (__app.therm529Is(__app.IMP.id) && r529Res && total) {
      var nm29 = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var note29 = '本次写入 5.2.9 自然通风 / 人工冷热源汇总与结论得分；表格其余空行填“/”，避免两份报告合并，请核对';
      __app.LASTIMP = { id: __app.IMP.id, name: nm29, n: total, miss: [], skipped: [], side: r529Res.side || '', note: note29, appendOnly: false };
    }
    if (pbRes && total) {
      var nmPb = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var notePb = '本次同时写入 6.1.2（控制项，最近站点 ' + (pbRes.r1.dist == null ? '—' : pbRes.r1.dist + ' m') +
        '，判' + (pbRes.r1.ok ? '达标' : '不达标') + '）与 6.2.1（公交/轨道步行距离、800m 内线路数、站点表）；' +
        '6.2.1 得分表按距离 / 线路数自动填，可手动改，不影响明细';
      __app.LASTIMP = { id: __app.IMP.id, name: nmPb, n: total, miss: [], skipped: [], side: '', note: notePb, appendOnly: false };
    }
    if (__app.IMP.id === '7.1.2' && total) {
      var nm712 = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var note712 = '本次读取 7.1.2 的冷 / 热负荷、空调形式（多联机 / 分体）、分区与分区控制、冷热源设备基础参数、变频说明、SCOP 设计值；' +
        '是 / 否只在文件写了做法时才勾；设备表只取设备编号 / 类型 / 台数 / 制冷量 / 制热量，不识别、不填性能系数列；' +
        '7.1.2 第 2 款只认 SCOP，限值按 GB 50189-2015 表 4.2.12 查（多台 / 多类型按冷量加权）；' +
        '冷热源机组表只放冷水机组 / 空气源热泵这类机组，多联机放电冷源设备表，两张表不混填；' +
        (climDef712 ? '文件没写建筑气候区，SCOP 限值已按夏热冬暖地区取（不在该气候区请改）；' : '') +
        '需按机组样本核对设计值';
      __app.LASTIMP = { id: __app.IMP.id, name: nm712, n: total, miss: [], skipped: [], side: '', note: note712, appendOnly: false };
    }
    if (__app.IMP.id === '7.1.6' && total) {
      var nm716 = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var note716 = '本次读取 7.1.6 的电梯 / 自动扶梯设备型号、台数与节能性能、节能控制措施；' +
        '勾选只按文件里明确写到的措施（群控 / 并联、变频调速、能量回馈、感应启停、无人关灯、休眠、变频感应启动），' +
        '条文原文里的“应…”不算；简要说明只摘录文件写到的措施；台数与型号请按电梯样本核对';
      __app.LASTIMP = { id: __app.IMP.id, name: nm716, n: total, miss: [], skipped: [], side: '', note: note716, appendOnly: false };
    }
    if (__app.IMP.id === '7.2.6' && total) {
      var nm726 = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : ((__app.IMP.files[0] && __app.IMP.files[0].name) || '文件');
      var note726 = '本次读取 7.2.6 的风机 Ws、供暖 / 空调循环水泵与耗电输热（冷）比；' +
        '第 1 款按每台风机设计值 ≤ 限值×0.8 给 2 分，第 2 款按耗电输热（冷）比 ≤ 限值×0.8 给 3 分，多台全部满足才给分；' +
        '耗电输热（冷）比的限值和降低幅度按前面的负荷 / 温差 / A / B / 管长 / α 自动算，设计值空着时按上面的水泵参数自动补；' +
        '风机限值按 GB 50189-2015 表 4.3.22 的系统形式补；除风机表外行数超出模板会自动加行；请核对';
      __app.LASTIMP = { id: __app.IMP.id, name: nm726, n: total, miss: [], skipped: [], side: '', note: note726, appendOnly: false };
    }
    if (__app.IMP.id === '7.2.4' && __app.IMP.scope === 'load' && (total || dupN)) {
      var nm724L = loadNewN ? (loadNewN + ' 个新文件') : (dupN + ' 个重复文件');
      var note724L = '本次按文件逐份写入供暖空调全年计算负荷表，每个文件自动占一张表，已有表不覆盖；已增加的表会保留';
      if (dupN) note724L += '；' + dupN + ' 个文件已经导入过，内容没变，已跳过';
      if (minRateP != null) note724L += '；综合全部负荷表按最低负荷降幅 ' + __app.t726Fmt(minRateP, 1) + '% 计第 2 款得分';
      __app.LASTIMP = { id: __app.IMP.id, name: nm724L, n: total, miss: [], skipped: [], side: '', note: note724L, appendOnly: false };
    }
    if (__app.LASTIMP && impScoreAlert) __app.LASTIMP.scoreAlert = impScoreAlert;
    if (total && (__app.IMP.id === '7.2.4' || __app.IMP.id === '7.2.8')) __app.recSnapAfter([__app.IMP.id], recBeforeImp);
    __app.save();
    __app.IMP.postSnapshot = __app.snapshotClauses(__app.IMP.snapIds || snapIds);
    renderImpList(); updateImpStat();
    __app.renderClauseIfCurrent(__app.IMP.id);
    __app.refreshTopNav();
    var undo = document.getElementById('impUndo');
    if (undo) undo.disabled = false;
    var impToast = function (msg) {
      __app.toast(impScoreAlert ? ('得分提醒：' + impScoreAlert + '；' + msg) : msg);
    };
    if (__app.sndIs(__app.IMP.id)) {
      var nmS = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 ' + total + ' 项（5.1.4 / 5.2.6 / 5.2.7 同步' +
          (missN ? '，未识别 ' + missN + ' 项' : '') + '），请核对')
        : (nmS ? nmS + '没有可填的新内容（内容与表中已有的一致，或不是声环境报告）'
          : '没有可填的新内容（内容与表中已有的一致，或不是声环境报告）'));
      return;
    }
    if (__app.luxIs(__app.IMP.id)) {
      var nmL = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 ' + total + ' 项（5.1.5 / 7.2.7 同步' +
          (missN ? '，未识别 ' + missN + ' 项' : '') + '），请核对' +
          (luxRes && luxRes.q ? '；标准值已按 GB/T 50034-2024 核对，改动见上方识别备注' : '；5.1.5 的 UGR / 照度均匀度 / 显色指数文件里没有，需手填'))
        : (nmL ? nmL + '没有可填的新内容（内容与表中已有的一致，或不是照度计算书）'
          : '没有可填的新内容（内容与表中已有的一致，或不是照度计算书）'));
      return;
    }
    if (__app.hvIs(__app.IMP.id)) {
      var nmH5 = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 ' + total + ' 项（5.1.6 温湿度 / 新风量' + (missN ? '，未识别 ' + missN + ' 项' : '') + '），请核对' +
          (hvRes && hvRes.noStd && hvRes.noStd.length ? '；标准值文件里没给的需按 GB 50736-2012 手填' : ''))
        : (nmH5 ? nmH5 + '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明）'
          : '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明）'));
      return;
    }
    if (__app.IA_TABLE[__app.IMP.id]) {
      var oId = (__app.IMP.id === '5.1.1') ? '5.2.1' : '5.1.1';
      var nm = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : '';
      var msg = total ? ('已追加：' + __app.IMP.id + ' ' + total + ' 行，' + oId + ' 同步写入（原有内容保留）' +
        (missN ? '，未识别 ' + missN + ' 项' : '') + '，请核对')
        : (nm ? nm + '没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）'
          : '这些文件没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）');
      if (fullN) msg += '；有 ' + fullN + ' 个文件超出 5 行，多出来的房间没有写入（可删掉一行或清空后再导）';
      impToast(msg);
      return;
    }
    if (__app.IMP.id === '7.2.6') {
      var nm726t = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 7.2.6 的风机 / 水泵 / 耗电输热（冷）比 ' + total + ' 项' +
          (missN ? '，未识别 ' + missN + ' 项' : '') + '；两款得分已按 20% 降幅判定，请核对')
        : (nm726t ? nm726t + '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明 / 计算书）'
          : '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明 / 计算书）'));
      return;
    }
    if (__app.IMP.id === '7.2.4') {
      var nm724 = __app.IMP.files.length > 1 ? ('这 ' + __app.IMP.files.length + ' 个文件') : '';
      if (__app.IMP.scope === 'load') {
        impToast(total
          ? ('已把 ' + loadNewN + ' 个文件填入供暖空调全年计算负荷表（' + total + ' 项，自动增加表格，不覆盖已有表；已增加的表保留），热工表未动，请核对' +
            (dupN ? '；' + dupN + ' 个文件已经导入过，内容没变，已跳过' : ''))
          : (dupN ? ('这 ' + dupN + ' 个文件已经导入过，内容没变，已跳过')
            : (nm724 ? nm724 + '没有可填的新内容（内容与表中已有的一致，或不是负荷计算书）'
            : '没有可填的新内容（内容与表中已有的一致，或不是负荷计算书）')));
        return;
      }
      var part724 = '围护结构热工性能表';
      impToast(total
        ? ('已填入 ' + part724 + ' ' + total + ' 项' + (missN ? '，未识别 ' + missN + ' 项' : '') +
          '；另一张表未改动，请核对')
        : (nm724 ? nm724 + '没有可填的新内容（内容与表中已有的一致，或不是围护结构计算书）'
          : '没有可填的新内容（内容与表中已有的一致，或不是本条计算书）'));
      return;
    }
    if (__app.IMP.id === '7.2.8' && total) {
      impToast('已按文件逐份写入建筑能耗表（' + total + ' 项，每个文件一张表），已增加的表保留，请核对' + (missN ? '；未识别 ' + missN + ' 项' : ''));
    } else {
      impToast(total ? ('已填入 ' + total + ' 项' + (missN ? '，未识别 ' + missN + ' 项' : '') + '，请核对') : '没有识别到可填内容');
    }
  }

  function undoImp() {
    if (!__app.IMP.snapshot) return;
    if (__app.IMP.ownerDoc && __app.IMP.ownerDoc !== (__app.DOCS[__app.ACTIVE] || null)) {
      __app.toast('这次导入发生在另一份报告标签，请切回原标签再撤销'); return;
    }
    if (__app.IMP.postSnapshot && __app.undoSnapshotChanged(__app.IMP.postSnapshot)) {
      __app.IMP.snapshot = null; __app.IMP.snapIds = null; __app.IMP.postSnapshot = null;
      var undoStale = document.getElementById('impUndo');
      if (undoStale) undoStale.disabled = true;
      __app.toast('之后已有其他修改，无法撤销本次导入');
      return;
    }
    var obj = null;
    try { obj = JSON.parse(__app.IMP.snapshot); } catch (e) { return; }
    if (obj && obj.full) {
      /* 整份条文状态回滚：按快照把该条文（含联动条）的所有字段覆盖回去 */
      Object.keys(obj.snaps || {}).forEach(function (sid) {
        var cur = __app.cs(sid), bak = obj.snaps[sid] || {};
        Object.keys(cur).forEach(function (k) { delete cur[k]; });
        Object.keys(bak).forEach(function (k) { cur[k] = bak[k]; });
      });
      __app.save(); __app.renderClauseIfCurrent(__app.IMP.id); __app.renderTopMid(); __app.refreshTopNav();
    } else if (obj && obj.link) {
      __app.cs('5.1.1').ev = obj.a;
      __app.cs('5.2.1').ev = obj.b;
      __app.save(); __app.renderClauseIfCurrent(__app.IMP.id);
    } else if (obj && obj.snd) {
      __app.cs('5.1.4').ev = obj.a;
      __app.cs('5.2.6').ev = obj.b.ev; __app.cs('5.2.6').s = obj.b.s;
      __app.cs('5.2.7').ev = obj.c.ev; __app.cs('5.2.7').s = obj.c.s;
      __app.save(); __app.renderClauseIfCurrent(__app.IMP.id);
    } else if (obj && obj.lux) {
      var c515 = __app.cs('5.1.5'), c727 = __app.cs('7.2.7');
      c515.ev = obj.a.ev || obj.a;
      if (obj.a.ins != null) c515.ins = obj.a.ins; else delete c515.ins;
      if (obj.a.luxIns != null) c515.luxIns = obj.a.luxIns; else delete c515.luxIns;
      c727.ev = obj.b.ev; c727.s = obj.b.s;
      if (obj.b.ins != null) c727.ins = obj.b.ins; else delete c727.ins;
      if (obj.b.luxIns != null) c727.luxIns = obj.b.luxIns; else delete c727.luxIns;
      __app.save(); __app.renderClauseIfCurrent(__app.IMP.id); __app.renderTopMid();
    } else if (obj && obj.single) {
      var cCur = __app.cs(__app.IMP.id);
      cCur.ev = obj.ev || {};
      if (obj.ins != null) cCur.ins = obj.ins; else delete cCur.ins;
      if (Object.prototype.hasOwnProperty.call(obj, 'tb724')) cCur.tb724 = obj.tb724; else delete cCur.tb724;
      if (Object.prototype.hasOwnProperty.call(obj, 'g724')) cCur.g724 = obj.g724; else delete cCur.g724;
      if (obj.luxIns != null) cCur.luxIns = obj.luxIns; else delete cCur.luxIns;
      if (Object.prototype.hasOwnProperty.call(obj, 's')) cCur.s = obj.s;
      if (Object.prototype.hasOwnProperty.call(obj, 'q')) cCur.q = obj.q;
      if (Object.prototype.hasOwnProperty.call(obj, 'ql')) cCur.ql = obj.ql;
      __app.save(); __app.renderClauseIfCurrent(__app.IMP.id);
    } else {
      __app.cs(__app.IMP.id).ev = obj;
      __app.save(); __app.renderClauseIfCurrent(__app.IMP.id);
    }
    __app.IMP.snapshot = null;
    __app.IMP.snapIds = null;
    __app.IMP.postSnapshot = null;
    var undo = document.getElementById('impUndo');
    if (undo) undo.disabled = true;
    __app.refreshTopNav();
    __app.toast('已撤销本次导入');
  }

  function bindImp() {
    var el = document.getElementById('imp');
    if (!el) return;
    var on = function (id, fn) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', fn);
    };
    on('impClose', closeImp);
    on('impPick', function () {
      if (!(window.GBApi && window.GBApi.pickDocs)) { __app.toast('桌面版才支持本地识别'); return; }
      window.GBApi.pickDocs().then(function (r) {
        if (r && r.ok && r.paths) addImpPaths(r.paths);
      });
    });
    on('impRun', runImp);
    on('impUndo', undoImp);
    on('impClear', function () {
      __app.IMP.files = []; renderImpList(); updateImpStat();
      __app.toast('列表已清空');
    });
    el.addEventListener('click', function (e) {
      var rm = e.target.closest && e.target.closest('[data-rm]');
      if (rm) { __app.IMP.files.splice(+rm.getAttribute('data-rm'), 1); renderImpList(); updateImpStat(); return; }
      if (e.target.closest && e.target.closest('#impDrop')) {
        var pick = document.getElementById('impPick');
        if (pick) pick.click();
        return;
      }
      if (e.target === el) closeImp();          /* 点遮罩关闭 */
    });
    el.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'impMode') {
        var hint = document.getElementById('impHint');
        if (hint) hint.innerHTML = impHintHTML();
      }
    });
    el.addEventListener('dragover', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      var d = document.getElementById('impDrop');
      if (d) d.classList.add('on');
    });
    el.addEventListener('dragleave', function (e) {
      var d = document.getElementById('impDrop');
      if (d && !(e.relatedTarget && el.contains(e.relatedTarget))) d.classList.remove('on');
    });
    el.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation();
      var d = document.getElementById('impDrop');
      if (d) d.classList.remove('on');
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []);
      var paths = dragPathsOf(fs);
      if (!paths.length) { __app.toast('读不到文件路径，请改用「选择文件」'); return; }
      addImpPaths(paths);
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#evImport,.ev724-load-import,.ev727-aux-import') : null;
    if (!b) return;
    e.preventDefault();
    openImp(b.getAttribute('data-id'), b.getAttribute('data-scope') || '');
  });


  /* 「清空表格」：只清本条表格已填内容，不动表头与标准值；先确认，清空后 8 秒内可单步撤销 */
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#evClear,.ev724-clear-load,.ev727-aux-clear') : null;
    if (!b) return;
    e.preventDefault();
    var id = b.getAttribute('data-id') || '';
    var scope = b.getAttribute('data-scope') || '';
    var what = scope === 'load' ? ' 7.2.4 的供暖空调负荷表'
      : scope === 'aux' ? ' 7.2.7 的辅助表'
        : scope === 'thermal' ? ' 7.2.4 的围护结构热工性能表'
          : ' ' + id + ' 已填写的表格和识别内容';
    if (!window.confirm('确定清空' + what + '吗？\n清空后 8 秒内可点提示条上的「撤销」恢复。')) return;
    var undoMsg = '已清空' + (scope === 'load' ? ' 7.2.4 负荷表'
      : scope === 'aux' ? ' 7.2.7 辅助表'
        : scope === 'thermal' ? ' 7.2.4 热工表' : ' ' + id + ' 的表格内容');
    __app.runUndoable(__app.recLinkIds(id), function () { __app.clearIATable(id, scope); }, undoMsg);
  });

  /* 拖拽：把文件拖到"评价要点"卡片（识别按钮所在卡片）上即可 */
  function hasFiles(e) {
    var dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
    return false;
  }
  /* 一次取回所有拖入文件路径：优先批量接口，避免多文件时逐个同步 IPC 卡住拖放事件 */
  function dragPathsOf(fs) {
    var list = Array.prototype.slice.call(fs || []);
    if (window.GBApi && typeof window.GBApi.pathsOf === 'function') {
      try { return window.GBApi.pathsOf(list).filter(Boolean); } catch (err0) { }
    }
    return list.map(function (f) {
      try { return (window.GBApi && window.GBApi.pathOf) ? (window.GBApi.pathOf(f) || '') : (f.path || ''); }
      catch (err) { return ''; }
    }).filter(Boolean);
  }
  function impZone(el) {
    if (!el || !el.closest) return null;
    var card = el.closest('.card');
    if (!card) return null;
    var impEl = card.querySelector('#evImport,.ev724-load-import');
    if (!impEl) return null;
    var sec = el.closest('[data-imp-scope]');
    var scope = sec ? (sec.getAttribute('data-imp-scope') || '') : (impEl.getAttribute('data-scope') || '');
    /* 7.2.4 两张表在卡片里上下排列：没落在具体表格上时，按落点上下判断，
       上半张归围护结构热工，下半张归供暖空调负荷，避免整张卡片都默认填热工。 */
    if (!sec && impEl.getAttribute('data-id') === '7.2.4') {
      var lh = card.querySelector('.ev-724-load-head');
      try {
        var er = el.getBoundingClientRect(), lr = lh ? lh.getBoundingClientRect() : null;
        if (lr && er && er.top >= lr.top) scope = 'load';
        else if (lr) scope = 'thermal';
      } catch (e2) { }
    }
    /* 7.2.7 也是上下两段：上半照明功率设计值，下半电力变压器 / 水泵风机 */
    if (!sec && impEl.getAttribute('data-id') === '7.2.7') {
      var ah = card.querySelector('.ev-727-aux-head');
      try {
        var er7 = el.getBoundingClientRect(), ar = ah ? ah.getBoundingClientRect() : null;
        scope = (ar && er7 && er7.top >= ar.top) ? 'aux' : 'lux';
      } catch (e3) { }
    }
    return { card: card, id: impEl.getAttribute('data-id'), scope: scope };
  }
  /* 报告（.gbr/.json）由全局“拖入打开”接管，条文卡片不能亮起导入高亮。
     优先按真实文件名判断，拿不到文件名时再按 MIME 粗判。 */
  function dragFirstFileName(e) {
    try {
      var it = e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0];
      if (it && it.kind === 'file' && it.getAsFile) {
        var f0 = it.getAsFile();
        if (f0 && f0.name) return String(f0.name);
      }
      var fs = e.dataTransfer && e.dataTransfer.files;
      if (fs && fs[0] && fs[0].name) return String(fs[0].name);
    } catch (err) { }
    return '';
  }
  function isReportFileName(n) { return /\.(gbr|json)$/i.test(String(n || '')); }
  function dragIsReportFile(e) {
    var nm = dragFirstFileName(e);
    return nm ? isReportFileName(nm) : false;
  }
  function looksReportDrag(e) {
    var nm = dragFirstFileName(e);
    if (nm) return isReportFileName(nm);
    var it = e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0];
    if (!it) return false;
    var t = String(it.type || '');
    return !t || /json|text/i.test(t);
  }
  function clearDrag() {
    Array.prototype.forEach.call(document.querySelectorAll('.card.drag-on'), function (x) {
      x.classList.remove('drag-on');
    });
  }
  document.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    if (dragIsReportFile(e)) { clearDrag(); return; }
    var z = impZone(e.target);
    if (z) { e.preventDefault(); z.card.classList.add('drag-on'); }
  });
  document.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    if (dragIsReportFile(e)) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      clearDrag();
      return;
    }
    var z = impZone(e.target);
    /* .gbr 报告由「拖入打开」接管，这里不能再把 dropEffect 设成 none，否则系统会取消拖放 */
    if (!z && looksReportDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; clearDrag(); return; }
    e.preventDefault();
    if (z) { e.dataTransfer.dropEffect = 'copy'; z.card.classList.add('drag-on'); }
    else { e.dataTransfer.dropEffect = 'none'; clearDrag(); }
  });
  document.addEventListener('dragleave', function (e) {
    var z = impZone(e.target);
    if (!z) { clearDrag(); return; }
    if (!(e.relatedTarget && z.card.contains(e.relatedTarget))) z.card.classList.remove('drag-on');
  });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    var z = impZone(e.target);
    clearDrag();
    if (!z) { __app.toast('请把文件拖到"评价要点"卡片上的识别按钮处'); return; }
    var id = z.id;
    /* 一次拖进来几个文件就识别几个：全部取路径，别再只拿第一个 */
    var fs = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
    var paths = dragPathsOf(fs);
    if (!paths.length) { __app.toast('读不到文件路径，请改用按钮选择文件'); return; }
    dropMany(id, paths, z.scope);
  });

  /* 拖进来的路径：直接识别，不弹面板。
     所有挂了「从文件识别填入」按钮的条文都按同一套走：一次拖多个 → 逐个读、逐份落位，
     最后只弹一条汇总提示；只有完全没有识别规则的条文才进面板。 */
  function dropMany(id, paths, scope, api) {
    if (!paths.length) return;
    scope = scope || '';
    api = api || window.GBApi || {};
    var myDoc = __app.DOCS[__app.ACTIVE] || null;
    var sameDoc = function () { return (__app.DOCS[__app.ACTIVE] || null) === myDoc; };
    if (paths.length === 1) { __app.importFile(id, paths[0], scope); return; }
    if (!__app.IMP_RULES[id] || !api.readDocs) {
      openImp(id, scope);
      __app.IMP.autoRun = true;
      return addImpPaths(paths, api);
    }
    __app.toast('正在读取 ' + paths.length + ' 个文件，请稍候…');
    return __app.readDocsNow(paths, api).then(function (r) {
      if (!sameDoc()) { __app.toast('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别'); return; }
      var files = (r && r.files) || [], n = 0, oN = 0, okN = 0, fullN = 0, fails = [];
      /* 7.2.8 建筑能耗：一份文件一张表，表空了占空表，全满了自动加表 */
      if (id === '7.2.8') {
        var sc8Before = __app.scoreSnapStates([id]);
        var recBeforeAll8 = __app.recSnapBefore([id]);
        var ok8 = 0, n8 = 0, rates8 = [], names8 = [], dup8 = 0, jobs8 = [];
        files.forEach(function (f) {
          if (!f.ok || !f.text) {
            fails.push((f.name || String(f.path || '').split(/[\\/]/).pop() || '文件') + '：' + (f.error || '没读到文字'));
            return;
          }
          var beforeOne8 = __app.recSnapBefore([id]);
          var one8 = __app.t728One(f.text, f.name);
          if (one8.dup) { dup8++; return; }
          if (!one8.gid) { fails.push((f.name || '文件') + '：没识别到供暖空调 / 照明 / 全年总能耗数据'); return; }
          ok8++; n8 += one8.n || 0; names8.push(f.name || '文件');
          if (one8.rate != null) rates8.push(one8.rate);
          jobs8.push({ before: beforeOne8, f: f, one: one8 });
        });
        var st8 = __app.cs(id), scMsg8 = '', minR8All = null, scoreAlert8 = '';
        if (ok8) {
          minR8All = __app.t728Rescore(st8);
          jobs8.forEach(function (j) {
            __app.recProvAdd([id], j.before, {
              name: j.f.name || '文件', text: j.f.text || '', meta: j.f, evi: j.one.evi || null,
              done: (j.one.res && j.one.res.done) || [], fails: (j.one.res && j.one.res.fails) || [], count: j.one.n || 0
            });
          });
          if (minR8All != null) {
            scMsg8 = '；综合全部能耗表最低降低幅度 ' + __app.t726Fmt(minR8All, 1) + '%，对应第 1 款 ' + __app.t728ScoreFromRate(minR8All) + ' 分';
          }
          __app.recSnapAfter([id], recBeforeAll8);
          scoreAlert8 = __app.scoreAlertText(sc8Before, [id]);
        }
        if (!ok8 && !dup8 && !fails.length) fails.push('这批文件都没识别到建筑能耗数据');
        __app.LASTIMP = { id: id, name: ok8 > 1 ? (ok8 + ' 个文件') : (names8[0] || '文件'), n: n8,
          miss: [], skipped: [], side: '', scoreAlert: scoreAlert8,
          note: '本次按文件逐份写入建筑能耗表，每个文件自动占一张表，已有表不覆盖；已增加的表会保留' +
            (minR8All != null ? '；综合全部能耗表最低降低幅度 ' + __app.t726Fmt(minR8All, 1) + '% 控制第 1 款得分' : '') +
            (dup8 ? '；' + dup8 + ' 个重复文件已跳过' : ''),
          appendOnly: false };
        __app.save(); __app.renderClauseIfCurrent(id); __app.refreshTopNav();
        var msg8;
        if (!ok8 && dup8) msg8 = '这 ' + dup8 + ' 个文件已经导入过，内容没变，已跳过';
        else if (!ok8) msg8 = '这 ' + paths.length + ' 个文件都没识别到建筑能耗' + (fails.length ? '（' + fails.join('；') + '）' : '');
        else msg8 = '已把 ' + ok8 + ' 个文件填入建筑能耗表（' + n8 + ' 项，每个文件自动占一张表，不覆盖已有表）' + scMsg8 + '，请核对';
        if (dup8 && ok8) msg8 += '；' + dup8 + ' 个重复文件已跳过';
        if (fails.length && ok8) msg8 += '；' + fails.length + ' 个文件没写入：' + fails.join('；');
        if (scoreAlert8) msg8 += '；得分提醒：' + scoreAlert8;
        __app.toast(msg8);
        return;
      }
      /* 7.2.4 负荷表：多个文件每份自动占一张表，已有表不覆盖。 */
      if (id === '7.2.4' && scope === 'load') {
        var scLBefore = __app.scoreSnapStates([id]);
        var recBeforeAllL = __app.recSnapBefore([id]);
        var okL = 0, nL = 0, ratesL = [], namesL = [], dupL = 0, jobsL = [];
        files.forEach(function (f) {
          if (!f.ok || !f.text) {
            fails.push((f.name || String(f.path || '').split(/[\\/]/).pop() || '文件') + '：' + (f.error || '没读到文字'));
            return;
          }
          var beforeOneL = __app.recSnapBefore([id]);
          var oneL = __app.t724LoadOne(f.text, f.name);
          if (oneL.dup) { dupL++; return; }
          if (!oneL.gid) {
            fails.push((f.name || '文件') + '：没识别到供暖空调负荷');
            return;
          }
          okL++; nL += oneL.n || 0; namesL.push(f.name || '文件');
          if (oneL.rate != null) ratesL.push(oneL.rate);
          jobsL.push({ before: beforeOneL, f: f, one: oneL });
        });
        var stL = __app.cs(id), minRateLAll = null, scoreAlertL = '';
        if (okL) {
          minRateLAll = __app.t724RescoreLoad(stL);
          jobsL.forEach(function (j) {
            __app.recProvAdd([id], j.before, {
              name: j.f.name || '文件', text: j.f.text || '', meta: j.f, evi: j.one.evi || null,
              done: (j.one.res && j.one.res.done) || [], fails: (j.one.res && j.one.res.fails) || [], count: j.one.n || 0
            });
          });
          __app.recSnapAfter([id], recBeforeAllL);
          scoreAlertL = __app.scoreAlertText(scLBefore, [id]);
        }
        __app.LASTIMP = { id: id, name: okL > 1 ? (okL + ' 个文件') : (namesL[0] || '文件'), n: nL,
          miss: [], skipped: [], side: '', scoreAlert: scoreAlertL,
          note: '本次按文件逐份写入供暖空调全年计算负荷表，每个文件自动占一张表，已有表不覆盖；已增加的表会保留' +
            (minRateLAll != null ? '；综合全部负荷表最低负荷降幅 ' + __app.t726Fmt(minRateLAll, 1) + '%（对应第 2 款 ' + __app.t724ScoreFromRate(minRateLAll) + ' 分）' : '') +
            (dupL ? '；' + dupL + ' 个重复文件已跳过' : ''),
          appendOnly: false };
        __app.save(); __app.renderClauseIfCurrent(id); __app.refreshTopNav();
        var msgL;
        if (!okL && dupL) msgL = '这 ' + dupL + ' 个文件已经导入过，内容没变，已跳过';
        else if (!okL) msgL = '这 ' + paths.length + ' 个文件都没识别到供暖空调负荷' + (fails.length ? '（' + fails.join('；') + '）' : '');
        else msgL = '已把 ' + okL + ' 个文件填入供暖空调全年计算负荷表（' + nL + ' 项，自动增加表格，不覆盖已有表），热工表未动，请核对';
        if (dupL && okL) msgL += '；' + dupL + ' 个文件已经导入过，内容没变，已跳过';
        if (fails.length && okL) msgL += '；' + fails.length + ' 个文件没写入：' + fails.join('；');
        if (scoreAlertL) msgL += '；得分提醒：' + scoreAlertL;
        __app.toast(msgL);
        return;
      }
      var genIds = __app.recLinkIds(id), scGenBefore = __app.scoreSnapStates(genIds);
      var names = [], dups = [];
      var colRule = !!(__app.IMP_COL[id] || id === '7.1.1') && !(id === '7.2.4' && scope === 'load');
      files.forEach(function (f) {
        if (!f.ok || !f.text) {
          fails.push((f.name || String(f.path || '').split(/[\\/]/).pop() || '文件') + '：' + (f.error || '没读到文字'));
          return;
        }
        var hash = __app.textHash(__app.normDocText(f.text || ''));
        /* 7.2.4 热工表 / 7.1.1 按类型Ⅰ/Ⅱ/Ⅲ分列：和单文件导入一样先去重、再找空列，不覆盖已有列 */
        /* 多文件拖入与面板保持一致：只填空格，已有/人工修改内容不覆盖 */
        var ctx = { replace: false, fillEmpty: true, quiet: true, scope: scope };
        if (colRule) {
          var dcol = __app.dupCol(id, hash);
          if (dcol) {
            dups.push((f.name || '文件') + '（类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][dcol - 5] + ' 已导入过）');
            return;
          }
          var colX = __app.nextImpCol(id);
          if (!colX) { fails.push((f.name || '文件') + '：类型Ⅰ/Ⅱ/Ⅲ三列都已填满，已跳过'); return; }
          ctx.col = colX;
        }
        var res = __app.applyClauseImport(id, f.text, f.name, f, ctx);
        if (colRule) __app.markImpCol([id], ctx.col, f.name || '', hash);
        okN++;
        names.push(f.name);
        if (res) { n += res.n || 0; oN += res.oN || 0; if (res.full) fullN++; }
      });
      /* 汇总成一条提示，别每个文件弹一次 */
      var scoreAlertGen = __app.scoreAlertText(scGenBefore, genIds);
      if (__app.LASTIMP && okN) {
        __app.LASTIMP.name = okN > 1 ? (okN + ' 个文件') : (names[0] || '文件');
        __app.LASTIMP.n = n;
        __app.LASTIMP.note = (id === '7.2.7' && scope === 'aux')
          ? '本次只写入下半段：电力变压器节能评价 + 水泵、风机及其他电气装置节能评价（只填空格），上面的照明功率设计值表未动，请核对'
          : (okN > 1 ? ('共读取 ' + okN + ' 个文件，逐份写入') : '');
        if (scoreAlertGen) __app.LASTIMP.scoreAlert = scoreAlertGen;
        __app.save(); __app.renderClauseIfCurrent(id); __app.refreshTopNav();
      }
      var msg;
      if (!okN) {
        var why0 = [];
        if (dups.length) why0.push(dups.length + ' 个文件已经导入过，内容没变，已跳过' + (dups.length <= 3 ? '：' + dups.join('；') : ''));
        if (fails.length) why0.push(fails.join('；'));
        msg = '这 ' + paths.length + ' 个文件没有写入任何内容' + (why0.length ? '（' + why0.join('；') + '）' : '');
      }
      else if (__app.sndIs(id)) msg = n
        ? ('已填入 ' + n + ' 项（5.1.4 / 5.2.6 / 5.2.7 同步，原有内容保留），请核对')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是声环境报告）');
      else if (id === '7.2.7' && scope === 'aux') msg = n
        ? ('已填入 ' + n + ' 项（电力变压器 / 水泵风机节能评价，原有内容保留），照明功率设计值表未动，请核对')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是电气设备表）');
      else if (__app.luxIs(id)) msg = n
        ? ('已填入 ' + n + ' 项（5.1.5 / 7.2.7 同步，原有内容保留），请核对；标准值已按 GB/T 50034-2024 取值，改动见识别备注')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是照度计算书）');
      else if (__app.therm529Is(id)) msg = n
        ? ('已填入 5.2.9：共读取 ' + okN + ' 份热舒适报告，逐份写行，请核对')
        : (okN + ' 份热舒适报告没有可填的新内容（内容与表中已有的一致，或不是热舒适报告）');
      else if (__app.IA_TABLE[id]) msg = (n || oN) ? ('已追加：' + id + ' ' + n + ' 行' + ((id === '5.2.1') ? '（设计值 + PM 两张表）' : '') +
        '，' + ((id === '5.1.1') ? '5.2.1' : '5.1.1') + ' 同步 ' + oN + ' 行（原有内容保留），请核对') :
        (okN + ' 个文件都没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）');
      else if (id === '7.2.4') msg = n
        ? (scope === 'load'
          ? ('已把 ' + okN + ' 个文件填入供暖空调全年计算负荷表（逐份写入主负荷表），围护结构热工表未动，请核对')
          : ('已按文件顺序填入 7.2.4 围护结构热工性能：类型Ⅰ/Ⅱ/Ⅲ 各占一列，负荷表未动，请核对'))
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是' +
          (scope === 'load' ? '负荷计算书' : '围护结构计算书') + '）');
      else msg = n
        ? ('已从 ' + okN + ' 个文件逐份填入 ' + n + ' 项，请核对')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或没识别到本条参数）');
      if (dups.length && okN) msg += '；' + dups.length + ' 个重复文件已跳过';
      if (fails.length && okN) msg += '；' + fails.length + ' 个文件没写入：' + fails.join('；');
      if (fullN) msg += '；表格已满 5 行，其余房间未写入';
      if (scoreAlertGen) msg += '；得分提醒：' + scoreAlertGen;
      __app.toast(msg);
    }).catch(function (err) {
      if (!sameDoc()) return;
      __app.toast('读取失败：' + ((err && err.message) || err));
    });
  }
    return {
      impMode: impMode, impHintHTML: impHintHTML, impFileWarnList: impFileWarnList, renderImpList: renderImpList, updateImpStat: updateImpStat, openImp: openImp,
      closeImp: closeImp, addImpPaths: addImpPaths, runImp: runImp, undoImp: undoImp, bindImp: bindImp, hasFiles: hasFiles,
      impZone: impZone, looksReportDrag: looksReportDrag, clearDrag: clearDrag, dropMany: dropMany
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
