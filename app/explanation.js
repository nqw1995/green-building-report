/* 条文说明页与规范更新卡片（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppExplanation = function (rawEnv) {
    var env = rawEnv || {};
    var BY = env.BY, CHMAP = env.CHMAP, D = env.D, ORDER = env.ORDER, cs = env.cs, esc = env.esc;
    var go = env.go, view = env.view;
  /* ================= explanation ================= */
  /* 条文说明页「规范更新」卡片（只标在条文说明页，不在条文页标；数据对应 sources.json 的 referencedStandards） */
  var STD_UPDATES = {
    '4.1.8': {
      sub: '《安全色和安全标志》GB 2894-2025，2026-03-01 实施',
      note: '本条条文说明按《安全标志及其使用导则》GB 2894-2008 说明安全标志分类。GB 2894-2008 已于 2026-03-01 废止，由 <b>GB 2894-2025《安全色和安全标志》</b>全部代替；新标准整合安全色、安全标志和工业管道标识，安全标志仍分禁止、警告、指令、提示四类，图形、名称及设置要求按新版核对。',
      extra: [
        '现行：GB 2894-2025《安全色和安全标志》（2025-05-30 发布，2026-03-01 实施）',
        '已废止：GB 2893-2008《安全色》、GB 2894-2008《安全标志及其使用导则》、GB 7231-2003《工业管道的基本识别色、识别符号和安全标识》'
      ]
    },
    '5.1.2': {
      sub: '《住宅项目规范》GB 55038-2025，2025-05-01 实施',
      note: '本条条文说明引用的《住宅建筑规范》GB 50368-2005 已自 2025-05-01 起废止，由 <b>GB 55038-2025《住宅项目规范》</b>代替。厨房、卫生间排气道设计不再引用 GB 50368-2005，按现行强制性规范及《住宅设计规范》GB 50096 等执行；本条评分口径不变。',
      extra: [
        '现行：GB 55038-2025《住宅项目规范》（2025-05-01 实施，代替 GB 50368-2005）',
        '已废止：GB 50368-2005《住宅建筑规范》'
      ]
    },
    '5.1.3': {
      sub: '《安全色和安全标志》GB 2894-2025，2026-03-01 实施',
      note: '本条条文说明第 4 款引用的《工业管道的基本识别色、识别符号和安全标识》GB 7231 已由 <b>GB 2894-2025《安全色和安全标志》</b>全部代替（GB 7231-2003 自 2026-03-01 废止）。非传统水源管道和设备的标识仍应明确、清晰、永久；颜色与识别符号可参照 GB 2894-2025 第 8 章执行。',
      extra: [
        '现行：GB 2894-2025《安全色和安全标志》第 8 章整合原 GB 7231 内容',
        '已废止：GB 7231-2003《工业管道的基本识别色、识别符号和安全标识》（2026-03-01 废止）'
      ]
    },
    '5.2.5': {
      sub: '《安全色和安全标志》GB 2894-2025、《建筑给水排水与节水通用规范》GB 55020-2021',
      note: '本条条文说明引用的 GB 7231 已由 <b>GB 2894-2025《安全色和安全标志》</b>全部代替（GB 7231-2003 自 2026-03-01 废止）。建筑给水排水管道及设备的标识仍按 <b>GB 55020-2021 第 8.1.9 条</b>和本条要求执行，颜色与识别符号可参照 GB 2894-2025 第 8 章。',
      extra: [
        '现行：GB 55020-2021《建筑给水排水与节水通用规范》（2022-04-01 实施）',
        '现行：GB 2894-2025《安全色和安全标志》（2026-03-01 实施），第 8 章整合原 GB 7231 内容'
      ]
    },
    '6.1.4': {
      sub: '《电动自行车安全技术规范》GB 17761-2024，2025-09-01 实施',
      note: '本条条文说明引用的 GB 17761-2018 已于 2025-09-01 废止，由 <b>GB 17761-2024《电动自行车安全技术规范》</b>全部代替。新版将电动自行车定义为以车载电池为能源、实现电驱动或/和电助力功能的两轮自行车，并调整整车质量、防火阻燃、北斗定位等要求；本条停车位配置与评价口径不变。',
      extra: [
        '现行：GB 17761-2024《电动自行车安全技术规范》（2024-12-31 发布，2025-09-01 实施）',
        '已废止：GB 17761-2018《电动自行车安全技术规范》'
      ]
    },
    '7.1.2': {
      sub: '《公共建筑节能设计标准》GB 50189-2015 第 4.2.12 条',
      note: '本条第 2 款只核对空调系统电冷源综合制冷性能系数 <b>SCOP</b>：限值取 <b>GB 50189-2015</b> 第 4.2.12 条及表 4.2.12，按气候区、冷水机组类型和名义制冷量查表；' +
        '多台冷水机组类型不同时，限值按名义制冷量加权确定。设备表只填设备基础参数，不识别、不填其他性能系数列。',
      imgs: [
        { src: 'assets/updates/gb50189-scop.png', alt: 'GB 50189-2015 第 4.2.12 条及表 4.2.12 空调系统电冷源综合制冷性能系数 SCOP' }
      ],
      extra: [
        '现行：GB 50189-2015《公共建筑节能设计标准》，第 4.2.12 条及表 4.2.12 给出空调系统电冷源综合制冷性能系数 SCOP 限值',
        '多台冷水机组、冷却水泵和冷却塔组成的冷水系统，按实际参与运行的所有设备的名义制冷量和耗电功率综合统计；机组类型不同时限值按名义制冷量加权'
      ]
    },
    '7.2.5': {
      sub: '《热泵和冷水机组能效限定值及能效等级》GB 19577-2024，2025-02-01 实施',
      note: '本条冷热源机组能效按 <b>GB 19577-2024</b> 执行（代替 GB 19577-2015、GB 29540-2013、GB 30721-2014、GB 37480-2019）；' +
        '蒸汽型溴化锂吸收式冷（温）水机组自 2025-02-01 起按 GB 19577-2024 评分，此前按 GB 29540-2013（已废止）。' +
        '房间空气调节器仍按 GB 21455-2019（现行）。',
      extra: [
        '现行：GB 19577-2024《热泵和冷水机组能效限定值及能效等级》（2025-02-01 实施）',
        '已废止：GB 29540-2013《溴化锂吸收式冷水机组能效限定值及能效等级》（2025-02-01 废止，并入 GB 19577-2024）',
        '现行：GB 21455-2019《房间空气调节器能效限定值及能效等级》'
      ]
    },
    '7.2.7': {
      sub: '《电力变压器能效限定值及能效等级》GB 20052-2024，2025-02-01 实施',
      note: '本条条文说明引用的 GB 20052 应执行 <b>GB 20052-2024</b>（GB 20052-2020 自 2025-02-01 废止，由 2024 版全部代替）。油浸式、干式配电变压器的空载损耗和负载损耗仍按能效等级 2 级限值核对。',
      extra: [
        '现行：GB 20052-2024《电力变压器能效限定值及能效等级》（2024-04-29 发布，2025-02-01 实施）',
        '已废止：GB 20052-2020《电力变压器能效限定值及能效等级》'
      ]
    },
    '7.2.10': {
      sub: '《坐便器水效限定值及水效等级》GB 25502-2024，2025-05-01 实施',
      note: '本条执行的卫生器具水效等级为 <b>GB 25502-2024</b>（2025-05-01 实施）；' +
        '坐便器水效等级分 3 级（1 级最高），幼儿型坐便器（坐圈离地高度＜370 mm）分 2 级，' +
        '按下图等级指标核对所选器具。',
      imgs: [
        { src: 'assets/updates/gb25502-p1.png', alt: '表 1 坐便器水效等级指标' },
        { src: 'assets/updates/gb25502-p2.png', alt: '幼儿型坐便器水效等级' }
      ],
      extra: [
        '现行（国标委 2026-12-09 复审公示继续有效）：GB 25501-2019 水嘴、GB 28377-2019 小便器、GB 28378-2019 淋浴器、GB 30717-2019 蹲便器',
        '现行：GB 28379-2022 便器冲洗阀（2023-07-01 实施，代替 GB 28379-2012）',
        '未实施：GB 38448-2025《智能坐便器能效水效限定值及等级》（2027-04-01 实施，代替 GB 38448-2019）'
      ]
    },
    '7.2.12': {
      sub: '《住宅项目规范》GB 55038-2025、《建筑给水排水与节水通用规范》GB 55020-2021',
      note: '本条条文说明引用的《住宅建筑规范》GB 50368-2005 第 4.4.3 条已随 GB 50368-2005 于 2025-05-01 废止，住宅项目执行 <b>GB 55038-2025《住宅项目规范》</b>。景观水体补水的现行强制依据见 <b>GB 55020-2021 第 3.4.3 条</b>：非亲水性的室外景观水体用水水源不得采用市政自来水和地下井水。本条仍按雨水补水量大于蒸发量 60% 的评价口径执行。',
      extra: [
        '现行：GB 55038-2025《住宅项目规范》（2025-05-01 实施，代替 GB 50368-2005）',
        '现行：GB 55020-2021《建筑给水排水与节水通用规范》第 3.4.3 条（2022-04-01 实施）',
        '已废止：GB 50368-2005《住宅建筑规范》第 4.4.3 条（2025-05-01 废止）'
      ]
    },
    '8.2.7': {
      sub: '《室外照明干扰光限制规范》GB/T 35626-2017（现行）',
      note: '经全国标准信息公共服务平台核对，本条条文说明引用的 <b>GB/T 35626-2017</b> 仍为现行标准，不存在 GB/T 35626-2023；其修订计划 20251813-T-469《室外照明光污染限制规范》正在批准。新版发布实施前，环境区域划分和本条评分仍按 GB/T 35626-2017 及表 5 执行。',
      extra: [
        '现行：GB/T 35626-2017《室外照明干扰光限制规范》（2018-07-01 实施，2025-07-01 复审结论为修订）',
        '在批：20251813-T-469《室外照明光污染限制规范》（正在批准，尚未发布）'
      ]
    }
  };

  function expInline(s) {
    return esc(String(s == null ? '' : s))
      .replace(/&lt;(\/?)(sub|sup|i|b)&gt;/g, '<$1$2>')
      .replace(/\n/g, '<br>');
  }

  function expFormulaHtml(f) {
    if (!f || !f.html) return '';
    return '<div class="exp-formula">' +
      '<span class="fml-body">' + f.html + '</span>' +
      (f.no ? '<span class="fml-no">' + esc(f.no) + '</span>' : '') +
      '</div>';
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

  function expClause(id) {
    if (id === '3.2.8') return (D.meta && D.meta.c328) ? D.meta.c328 : null;
    return BY[id] || null;
  }

  function expHtml(id) {
    var is328 = id === '3.2.8';
    var c = expClause(id);
    if (!c) return '';
    var idx = is328 ? -1 : ORDER.indexOf(id);
    var chName = is328 ? '基本规定' : (CHMAP[c.ch] ? CHMAP[c.ch].name : '');
    var h = '';
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      (is328
        ? '<a data-go="#/">3 基本规定</a><span class="sep">/</span><a data-go="#/">3.2.8</a><span class="sep">/</span><span>条文说明</span></div>'
        : '<a data-go="#/c/' + esc(c.ch) + '">' + esc(c.ch) + ' ' + esc(chName) + '</a><span class="sep">/</span>' +
          '<a data-go="#/c/' + esc(c.ch) + '/' + esc(id) + '">' + esc(id) + '</a><span class="sep">/</span><span>条文说明</span></div>');
    var prevId = idx > 0 ? ORDER[idx - 1] : null;
    var nextId = idx < ORDER.length - 1 ? ORDER[idx + 1] : null;
    h += '<div class="exp-wrap">' +
      '<div class="exp-head">' +
      '<div class="exp-title-row"><span class="exp-id">' + esc(id) + '</span><h2>条文说明</h2>' +
      '<span class="exp-sec">' + esc(c.ch) + ' ' + esc(chName) + (c.secName ? ' · ' + esc(c.secName) : '') + '</span></div>' +
      '<div class="exp-meta"><span class="tag">GB/T 50378-2019（2024年版）</span>' +
      (c.pg ? '<span class="tag">标准 PDF 第 ' + esc(c.pg) + ' 页</span>' : '') +
      '<span class="tag warn">仅供理解参考，不具备与标准正文同等法律效力</span></div>' +
      '</div>' +
      '<div class="exp-quote"><span class="q-lb">条文原文</span>' +
      '<b>' + esc(id) + '</b>　' + esc(c.title).replace(/\n/g, '<br>') + '</div>' +
      '<article class="exp-body">';
    if (c.ex && c.ex.length) {
      var exTables = c.exTables || [];
      var exFigures = c.exFigures || [];
      var exFormulas = c.exFormulas || [];
      c.ex.forEach(function (p, i) {
        h += '<p>' + expInline(p) + '</p>';
        exFigures.forEach(function (f) {
          if (f && (f.after == null ? c.ex.length - 1 : f.after) === i) h += expFigureHtml(f);
        });
        exFormulas.forEach(function (f) {
          if (f && (f.after == null ? c.ex.length - 1 : f.after) === i) h += expFormulaHtml(f);
        });
        exTables.forEach(function (t) {
          if (t && (t.after == null ? c.ex.length - 1 : t.after) === i) h += expTableHtml(t);
        });
      });
    } else h += '<p class="exp-none">本标准未单列本条条文说明。</p>';
    h += '</article>';

    /* 规范更新（只标在条文说明页，不标条文页）：数据对应 sources.json 的 referencedStandards，仅对已换版/废止或需澄清现行状态的引用标准出现 */
    var upd = STD_UPDATES[c.id];
    if (upd) {
      h += '<div class="up-card">' +
        '<div class="up-hd"><h3>规范更新</h3>' +
        '<span class="up-sub">' + esc(upd.sub) + '</span></div>' +
        '<div class="up-bd">' +
        '<div class="up-note">' + upd.note + '</div>' +
        (upd.imgs && upd.imgs.length ? '<div class="up-imgs">' + upd.imgs.map(function (im) {
          return '<figure><img src="' + esc(im.src) + '" alt="' + esc(im.alt) + '"></figure>';
        }).join('') + '</div>' : '') +
        (upd.extra && upd.extra.length ? '<ul class="up-list">' + upd.extra.map(function (t) {
          return '<li>' + esc(t) + '</li>';
        }).join('') + '</ul>' : '') +
        '</div></div>';
    }

    /* 技术细则：条文说明下面单独一栏（只保留原书截图，不再提供 OCR 文字版） */
    var crops = (c.txc && c.txc.length) ? c.txc : null;
    var hasImg = !!(crops || (c.txp && c.txp.length));
    h += '<article class="exp-body exp-rule" data-cid="' + esc(id) + '"><div class="exp-rule-h">' +
      '<span class="er-t">技术细则<em>《绿色建筑评价标准技术细则》（2024年版）</em></span>' +
      '</div>';

    h += '<div class="tx-pane" data-pane="img">';
    if (crops) {
      crops.forEach(function (f, fi) {
        h += '<figure class="tx-pg"><figcaption>技术细则原文' +
          (crops.length > 1 ? '（' + (fi + 1) + '/' + crops.length + '）' : '') +
          '<span class="tx-zoom">点击放大</span></figcaption>' +
          '<img src="tx/' + esc(f) + '" data-pg="' + esc(c.txp ? c.txp[0] : '') + '" loading="lazy" alt="技术细则原文"></figure>';
      });
      h += '<p class="tx-hint">已按本条截取原书相应段落，去掉页眉页脚和其他条文。</p>';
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
      ? '<a class="exp-nav" data-go="#/c/' + esc(BY[prevId].ch) + '/' + esc(prevId) + '/exp">' +
        '<i>← 上一条</i><b>' + esc(prevId) + '　' + esc(BY[prevId].title.slice(0, 10)) + '</b></a>'
      : '<span class="exp-nav off"><i>← 上一条</i><b>已是最前</b></span>';
    h += '<a class="exp-nav mid" data-go="' + (is328 ? '#/' : '#/c/' + esc(c.ch) + '/' + esc(id)) + '">' +
      (is328 ? '返回首页表 1' : '返回条文 ' + esc(id)) + '</a>';
    h += nextId
      ? '<a class="exp-nav next" data-go="#/c/' + esc(BY[nextId].ch) + '/' + esc(nextId) + '/exp">' +
        '<i>下一条 →</i><b>' + esc(nextId) + '　' + esc(BY[nextId].title.slice(0, 10)) + '</b></a>'
      : '<span class="exp-nav off next"><i>下一条 →</i><b>已是最后</b></span>';
    h += '</div></div>';
    return h;
  }
  function renderExp(id) {
    var c = expClause(id);
    if (!c) return go('#/');
    view.innerHTML = expHtml(id);
  }

    return { expInline: expInline, expFormulaHtml: expFormulaHtml, expCellHtml: expCellHtml, expFigureHtml: expFigureHtml, expTableHtml: expTableHtml, expClause: expClause, expHtml: expHtml, renderExp: renderExp, STD_UPDATES: STD_UPDATES };
  };
})(typeof window !== 'undefined' ? window : globalThis);
