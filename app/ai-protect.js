/* 智能识别覆盖保护与导入守卫（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppAiProtect = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  function aiClauseManual(ids) {
    var m = false;
    (ids || []).forEach(function (sid) { if (clauseManuallyEdited(sid)) m = true; });
    return m;
  }
  async function aiDirectApplyGuarded(id, item, name, rawText, fileKey, meta, stillValid) {
    var ids = __app.recLinkIds(id), oldSnaps = impSnapStates(ids);
    var res = null, diffs = [], postSnaps = null;
    try {
      res = __app.aiDirectApplyRaw(id, item, name, rawText, fileKey);
      if (res) {
        diffs = impDiffStates(oldSnaps);
        if (diffs.length) postSnaps = impSnapStates(ids);
      }
    } finally {
      impRestoreStates(oldSnaps);
    }
    if (!res) return null;
    if (!diffs.length) return __app.aiDirectApply(id, item, name, rawText, fileKey, meta);
    var choice = await impAskConflict({
      id: id, name: name || '模型结果', diffs: diffs, manual: aiClauseManual(ids), verb: '识别',
      stillValid: stillValid
    });
    if (choice === 'cancel') return { n: 0, done: [], miss: [], cancelled: true };
    if (choice === 'overwrite') return __app.aiDirectApply(id, item, name, rawText, fileKey, meta);
    /* 只填空格：只补原来为空的字段、空表和空分项，已有及人工修改内容全部保留 */
    var keepSnaps = {};
    ids.forEach(function (sid) {
      keepSnaps[sid] = impKeepMergeState(oldSnaps[sid] || {}, postSnaps[sid] || {});
    });
    var added = impCountAdds(oldSnaps, keepSnaps);
    if (added > 0) {
      var pBefore = __app.recSnapBefore(ids);
      impRestoreStates(keepSnaps);
      __app.recSnapAfter(ids, pBefore);
      __app.recProvAdd(ids, pBefore, {
        name: name || '模型', text: rawText || '', meta: meta || {}, mode: 'model',
        done: res.done || [], fails: res.fails || [],
        note: '已保留原值，只补充空格' + (res.note ? '；' + res.note : ''),
        count: added
      });
    }
    var out = impCopyCtx(res);
    out.n = added;
    out.done = added ? ['已保留原值，只补充 ' + added + ' 项空格'] : [];
    out.miss = added ? (res.miss || []) : (res.miss || []).concat(['已有内容全部保留，没有可补充的空格']);
    out.kept = true;
    return out;
  }
  async function aiApplyTextScopeGuarded(id, txt, name, meta, scope, stillValid) {
    var ctx = { quiet: true, scope: scope || '' };
    var diffs = impDryConflicts(id, txt, name, meta, ctx);
    if (!diffs.length) return __app.applyClauseImport(id, txt, name, meta, ctx);
    var ids = __app.recLinkIds(id);
    var choice = await impAskConflict({
      id: id, name: name, diffs: diffs, manual: aiClauseManual(ids), verb: '识别',
      stillValid: stillValid
    });
    if (choice === 'cancel') return { n: 0, done: [], miss: [], skipped: [], cancelled: true };
    var useCtx = impCopyCtx(ctx);
    if (choice === 'keep') { useCtx.replace = false; useCtx.fillEmpty = true; }
    var res = __app.applyClauseImport(id, txt, name, meta, useCtx);
    if (choice === 'keep') __app.toast('已保留原值，只填入空格，请核对');
    return res;
  }
  async function applyAiTextGuarded(id, txt, fileName, meta, stillValid) {
    var name = (fileName || '文件') + '（模型）';
    var mm = meta || { kind: 'ai' };
    var res = await aiApplyTextScopeGuarded(id, txt, name, mm, '', stillValid);
    if (id === '7.2.7' && /额定容量|空载损耗|短路阻抗|设备类型|设备名称/.test(txt)) {
      var ra = await aiApplyTextScopeGuarded(id, txt, name, mm, 'aux', stillValid);
      if (ra && ra.n) { if (res && res.n) res.n += ra.n; else res = ra; }
    }
    return res;
  }
  async function impApplyGuardedAsync(id, text, name, meta, ctx, stillValid) {
    var diffs = impDryConflicts(id, text, name, meta, ctx);
    if (!diffs.length) return __app.applyClauseImport(id, text, name, meta, ctx);
    var ids = __app.recLinkIds(id);
    var choice = await impAskConflict({
      id: id, name: name, diffs: diffs, manual: aiClauseManual(ids), verb: '识别',
      stillValid: stillValid
    });
    if (choice === 'cancel') return { n: 0, done: [], miss: [], skipped: [], cancelled: true };
    var useCtx = impCopyCtx(ctx);
    if (choice === 'keep') { useCtx.replace = false; useCtx.fillEmpty = true; }
    var res = __app.applyClauseImport(id, text, name, meta, useCtx);
    if (choice === 'keep') __app.toast('已保留原值，只填入空格，请核对');
    return res;
  }
  /* 智能识别里的纯本地引擎（含模型补空规则）同样先对比，避免直接覆盖人工填写内容 */
  async function aiAutoLocalGuarded(text, name, meta, stillValid) {
    var hits = [], missAll = [];
    var dayReport = /天然采光|采光模拟|PKPM-Daylight|室内天然采光/.test(text);
    for (var i = 0; i < AI_RULES.length; i++) {
      var r = AI_RULES[i];
      if (dayReport && (r.id === '5.1.5' || r.id === '7.2.7')) continue;
      if (!r.re.test(text)) continue;
      if (typeof stillValid === 'function' && !stillValid()) break;
      var res = await impApplyGuardedAsync(r.id, text, name, meta, { quiet: true }, stillValid);
      if (res && res.n) hits.push(r.id + ' ' + res.n + ' 项');
      if (res && res.miss && res.miss.length) missAll.push(r.id + '：' + res.miss.join('、'));
      if (r.id === '7.2.7' && /额定容量|空载损耗|短路阻抗|设备类型|设备名称/.test(text)) {
        if (typeof stillValid === 'function' && !stillValid()) break;
        var ra = await impApplyGuardedAsync(r.id, text, name, meta, { quiet: true, scope: 'aux' }, stillValid);
        if (ra && ra.n) hits.push('7.2.7 下段 ' + ra.n + ' 项');
        if (ra && ra.miss && ra.miss.length) missAll.push('7.2.7 下段：' + ra.miss.join('、'));
      }
    }
    return { hits: hits, miss: missAll };
  }
  async function aiApplyModelItems(items, fileName, rawText, fileKey, meta, guardOpts) {
    var hits = [], total = 0;
    var stillValid = guardOpts && guardOpts.stillValid;
    var merged = __app.aiMergeModelItems(items);
    for (var mi = 0; mi < merged.length; mi++) {
      var it = merged[mi];
      if (typeof stillValid === 'function' && !stillValid()) break;
      var id = it.clause;
      var res = null;
      if (it.texts.length && !it.rooms.length && !it.rows.length && !it.air.length && !it.impact && !it.blocks.length && !it.thermal && !it.tables.length && !it.hasFields) {
        res = await applyAiTextGuarded(id, it.texts.join('\n'), fileName, meta, stillValid);
        if (res && res.n) { total += res.n; hits.push(id + ' ' + res.n + ' 项'); }
        continue;
      }
      res = await aiDirectApplyGuarded(id, it, fileName, rawText, fileKey, meta, stillValid);
      if (res && res.cancelled) {
        __app.aiLog('  ' + id + '：已取消覆盖，保留原值', 'muted');
        continue;
      }
      if (!res && it.texts.length) {            /* 该条没有结构化落表接口：按文字摘录走本地规则 */
        res = await applyAiTextGuarded(id, it.texts.join('\n'), fileName, meta, stillValid);
        if (res && res.n) { total += res.n; hits.push(id + ' ' + res.n + ' 项'); }
        continue;
      }
      if (res && res.n) {
        var allSkipped = res.done && res.done.length && res.done.every(function (d) { return /跳过/.test(d); });
        if (allSkipped) {
          __app.aiLog('  ' + id + '：' + res.done.slice(0, 6).join('；') + (res.done.length > 6 ? ' 等' : ''), 'muted');
          continue;
        }
        total += __app.aiCommitDirect(id, res, fileName + '（模型）');
        hits.push(id + ' ' + res.n + ' 项');
        if (res.done && res.done.length) __app.aiLog('  ' + id + '：' + res.done.slice(0, 6).join('；') + (res.done.length > 6 ? ' 等' : ''), 'muted');
        if (res.kept) __app.aiLog('  ' + id + '：已保留原值，只补充空格', 'muted');
      } else if (res && res.miss && res.miss.length) {
        __app.aiLog('  ' + id + ' 没写入：' + res.miss.slice(0, 3).join('、'), 'muted');
      } else if (res && res.done && res.done.length) {
        __app.aiLog('  ' + id + '：' + res.done.slice(0, 6).join('；') + (res.done.length > 6 ? ' 等' : ''), 'muted');
      }
    }
    return { n: total, hits: hits };
  }
  /* 同一文件里视觉识别和文字识别可能都会写数据：hits 要合并（同条文累计项数），
     不能后一步覆盖前一步，否则日志漏报、aiSupplementTouched 也会误判该条没写过 */
  function aiHitsMerge(a, b) {
    var out = [], idx = {};
    (a || []).concat(b || []).forEach(function (h) {
      var s = String(h == null ? '' : h).trim();
      if (!s) return;
      var m = s.match(/^(.+?)\s+(\d+)\s+项$/);
      if (m) {
        var k = m[1];
        if (idx[k] != null) {
          var pm = out[idx[k]].match(/^(.+?)\s+(\d+)\s+项$/);
          out[idx[k]] = k + ' ' + ((pm ? +pm[2] : 0) + (+m[2])) + ' 项';
        } else { idx[k] = out.length; out.push(s); }
      } else if (out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  /* 模型上下文有限时按行切块，保留少量重叠，避免一张表被硬截断 */
  function aiChunkText(text, max) {
    var s = String(text || ''), lines = s.split(/\r?\n/), out = [], cur = '';
    var over = Math.min(900, Math.floor(max / 8));
    lines.forEach(function (l) {
      if (l.length > max) {
        if (cur) { out.push(cur); cur = ''; }
        for (var i = 0; i < l.length; i += max) out.push(l.slice(i, i + max));
        return;
      }
      if (cur && cur.length + l.length + 1 > max) {
        out.push(cur);
        cur = cur.slice(-over);
        var p = cur.indexOf('\n');
        if (p >= 0) cur = cur.slice(p + 1); else cur = '';
      }
      cur += l + '\n';
    });
    if (cur.trim()) out.push(cur);
    return out.length ? out : [''];
  }


  /* 本地规则：按关键词判断这份文件该给哪条，命中才写，避免乱填 */
  var AI_RULES = [
    { id: '5.1.1', re: /甲醛|苯|甲苯|TVOC|挥发性有机物|污染物浓度/ },
    { id: '5.2.1', re: /PM2\.5|PM10|颗粒物|空气污染物|污染物浓度/ },
    { id: '5.1.4', re: /隔声量|构件隔声|隔声性能|撞击声|背景噪声|DnT|LnT/i },
    { id: '5.2.6', re: /背景噪声|室内噪声级|外部噪声源|建筑设备噪声|噪声计算分析|室内声环境分析/ },
    { id: '5.2.7', re: /隔声量|构件隔声|隔声性能|撞击声|背景噪声|DnT|LnT/i },
    { id: '5.1.5', re: /照度|照明|眩光|均匀度|功率密度|LPD|UGR/ },
    { id: '7.2.7', re: /照明功率密度|LPD|照度标准值|灯具效率|变压器|照明/ },
    { id: '5.1.6', re: /新风量|室内设计参数|空调设计参数|暖通设计|相对湿度/ },
    { id: '5.1.7', re: /自然通风.{0,30}(屋顶|屋面|东外墙|西外墙)|内表面最高温度|隔热性能/ },
    { id: '5.2.8', re: /采光|天然光|采光系数|采光照度|内区采光|地下空间.{0,20}采光/ },
    { id: '5.2.9', re: /热舒适|热湿环境|PMV|PPD|适应性热舒适/ },
    { id: '5.2.10', re: /开窗面积|开启面积|可开启|开地比|通风开口|自然通风效果|通风达标比例|达标面积|主要功能空间面积|换气次数/ },
    { id: '5.2.11', re: /可调节遮阳|活动外遮阳|遮阳设施|遮阳系数|卷帘|百叶/ },
    { id: '6.1.2', re: /公共交通|公交|地铁|轨道交通|接驳/ },
    { id: '6.2.1', re: /公共交通|公交|地铁|轨道交通|接驳/ },
    { id: '6.1.3', re: /停车位|停车场|充电桩|电动汽车|无障碍车位|充电设施/ },
    { id: '6.1.4', re: /自行车停车|非机动车停车|自行车位/ },
    { id: '6.2.3', re: /公共服务|幼儿园|中小学校|医院|社区卫生|商业服务|文化体育|菜市场/ },
    { id: '6.2.4', re: /城市公园|城市广场|开敞空间|运动场地|公共绿地/ },
    { id: '7.1.1', re: /体形系数|窗墙面积比|窗墙比|建筑朝向|围护结构.{0,12}热工|热工性能指标/ },
    { id: '7.1.2', re: /冷水机组|多联机|冷热源|空气源热泵|SCOP|锅炉|能效等级/ },
    { id: '7.1.6', re: /电梯|自动扶梯|群控|变频调速|能量反馈/ },
    { id: '7.2.4', re: /传热系数|太阳得热系数|SHGC|热工性能|保温/ },
    { id: '7.2.6', re: /风机|水泵|输配|末端|全压效率|输送能效比|耗电输热比/ },
    { id: '7.2.8', re: /能耗计算书|建筑能耗|节能率|单位面积.{0,8}能耗/ },
    { id: '9.2.1', re: /供暖空调.{0,16}能耗|采暖空调电耗|空调照明系统节能率|用能类别.{0,20}参照建筑|9\.2\.1.{0,20}(?:能耗|节能率)/ },
    { id: '7.2.10', re: /卫生器具|用水器具|水效等级|用水效率等级|坐便器|蹲便器|大便器|小便器|小便斗|水嘴|水龙头|淋浴器|淋浴花洒|花洒|冲洗阀/ },
    { id: '8.2.2', re: /年径流总量控制率|雨水径流|海绵城市|设计控制雨量|调蓄/ },
    { id: '8.1.4', re: /海绵城市|绿色雨水基础设施|雨水花园|下凹式绿地|下沉式绿地|下沉绿地|雨水塘|雨水湿地|植被浅沟|植草沟/ },
    { id: '8.2.5', re: /海绵城市|绿色雨水基础设施|雨水花园|下凹式绿地|下沉式绿地|下沉绿地|透水铺装|透水砖|透水混凝土|植草砖/ }
  ];
  /* 智能识别面板里展示的条文清单：按章分组，跟着 IMP_RULES 自动变化 */
  function aiClauseList() {
    var byCh = {};
    Object.keys(__app.IMP_RULES).forEach(function (id) {
      var ch = String(id).split('.')[0];
      (byCh[ch] = byCh[ch] || []).push(id);
    });
    return Object.keys(byCh).sort().map(function (ch) {
      return ch + ' 章 ' + byCh[ch].sort().join('、');
    }).join('；');
  }
  /* D 组「原文摘录」：这 6 条不在 AI_FORM_IDS 里（没有结构化落表字段），模型把相关原文摘录成 texts，
     软件再用本地规则解析落表。条号 + 条文要求（title）+ 需要识别什么，三者一起随提示词发给模型。
     注意：AI_FORM_IDS 里的条文不要写进这里，否则会被 prompt 过滤成死条目。 */
  var AI_SPEC = {
    '5.2.1': '各房间类型（卧室、起居室、办公室、会议室等）的氨、甲醛、苯、TVOC、氡浓度检测值及对应限值；室内 PM2.5、PM10 年均浓度与是否超标',
    '5.2.6': '室内背景噪声计算分析报告中的以下原文：建筑物外部噪声源、建筑物内部建筑设备噪声源传播至主要功能房间的室内噪声级（dB(A)）及对应 GB 55016-2021 限值；相对限值是否低 3 dB 及以上的判断结论；第 1 款（建筑物外部噪声源）和第 2 款（建筑物内部建筑设备噪声源）各得几分（0~4 分），请保留“第1款……得X分”“第2款……得X分”这类原句',
    '5.2.7': '建筑类别、构件或房间名称（外墙、外窗、楼板、分户墙等）、评价指标（空气声隔声、撞击声隔声等）、项目情况（设计或实测值、限值）',
    '5.2.11': '有阳光直射的外窗和幕墙透明部分总面积；其中有可控遮阳调节措施的面积与比例；按编号、朝向、尺寸、数量列出的各遮阳构件可控遮阳面积及比例',
    '7.1.6': '垂直电梯与自动扶梯的设备类型及型号、台数、节能性能、节能控制措施（群控、变频调速、能量反馈、变频感应启动）',
    '7.2.7': '是否采用节能型电气设备及节能控制措施；各房间或场所的设计照度值与照明功率密度；变压器额定容量、损耗、短路阻抗；水泵、风机等设备的设备类型、效率、依据标准名称编号、是否满足要求',
    '8.2.2': '项目雨水目标年径流总量控制率、对应的设计控制降雨量（日值）、汇水总面积、目标控制外排量；各汇水区域类型、面积、目标控制雨量、径流系数、可实现控制外排量；调蓄回用设施类型、规模、可实现控制外排量；总计可实现控制外排量，以及按可实现控制外排量反算的实际达到控制率（用于按 55%、70% 档打分）'
  };
  function aiSpecText(ids) {
    if (Array.isArray(ids) && !ids.length) return '';
    var list = (ids && ids.length) ? Object.keys(AI_SPEC).filter(function (id) { return ids.indexOf(id) >= 0; }) : [];
    if (!list.length && !(Array.isArray(ids))) list = Object.keys(AI_SPEC);
    return list.map(function (id) {
      var c = __app.BY[id] || {};
      var t = String(c.title || "").replace(/\s+/g, " ").replace(/。$/, "");
      return id + " " + t + "：需识别 " + AI_SPEC[id];
    }).join("\n");
  }
  function aiGuess(text) {
    return AI_RULES.filter(function (r) { return r.re.test(text); }).map(function (r) { return r.id; });
  }
  function aiAutoLocal(text, name, meta, skip, opts) {
    var hits = [], missAll = [];
    var fillDone = !!(opts && opts.fillDone);
    var only = (opts && Array.isArray(opts.only)) ? opts.only : null;
    /* 这些条文模型填过以后不再让本地补：表格有 Ⅰ/Ⅱ/Ⅲ 列或多张表，本地规则按固定列/固定表写，容易串列或重复加表 */
    var noFill = { '6.1.2': 1, '6.2.1': 1, '7.1.1': 1, '7.2.4': 1, '7.2.8': 1, '5.2.10': 1, '5.2.11': 1 };
    var dayReport = /天然采光|采光模拟|PKPM-Daylight|室内天然采光/.test(text);
    /* 6.1.2 与 6.2.1 是同一份佐证材料，模型写了 6.2.1 时本地两条都别再跑，免得把模型填的值冲掉 */
    var skipPbPair = !!(skip && skip['6.2.1']);
    AI_RULES.forEach(function (r) {
      /* 模型模式只补模型已经碰过的条文；不再拿一份文件去套全部 25 条，
         否则节能计算书里的“房间/面积/传热”等词会把 5.1.5、6.2.3 等无关条文一起填脏。 */
      if (only && only.indexOf(r.id) < 0) return;
      var doneByModel = !!(skip && skip[r.id]);
      if (doneByModel && (!fillDone || noFill[r.id])) return;   /* 模型已经写过的条文，按需只补空格 */
      if (skipPbPair && (r.id === '6.1.2' || r.id === '6.2.1')) return;
      if (dayReport && (r.id === '5.1.5' || r.id === '7.2.7')) return;   /* 采光报告的“照度”不是照明功率密度表 */
      if (!r.re.test(text)) return;
      var res = __app.applyClauseImport(r.id, text, name, meta, { quiet: true, fillEmpty: doneByModel });
      if (res && res.n) hits.push(r.id + ' ' + res.n + ' 项');
      if (res && res.miss && res.miss.length) missAll.push(r.id + '：' + res.miss.join('、'));
      /* 7.2.7 上段（照明）与下段（变压器/水泵风机）是两套规则：含设备表时再跑一遍 aux */
      if (r.id === '7.2.7' && /额定容量|空载损耗|短路阻抗|设备类型|设备名称/.test(text)) {
        var ra = __app.applyClauseImport(r.id, text, name, meta, { quiet: true, scope: 'aux', fillEmpty: doneByModel });
        if (ra && ra.n) hits.push('7.2.7 下段 ' + ra.n + ' 项');
        if (ra && ra.miss && ra.miss.length) missAll.push('7.2.7 下段：' + ra.miss.join('、'));
      }
    });
    return { hits: hits, miss: missAll };
  }
  /* 模型写成功的条文清单；"7.2.7 下段" 不算写全，留本地把上段照明也跑一遍 */
  function aiDoneMap(hits) {
    var m = {};
    (hits || []).forEach(function (h) {
      var s = String(h || '');
      if (s.indexOf('下段') >= 0) return;
      var id = s.split(/\s+/)[0];
      if (id) m[id] = 1;
    });
    return m;
  }
  /* 模型只覆盖一部分时，只对模型已经碰过的条文用本地规则补空格；
   模型一条都没写时不跑全量本地规则，避免一份普通文件因为通用词误填到别的条文。 */
  function aiSupplementTouched(f, meta, hits) {
    var done = aiDoneMap(hits);
    var only = Object.keys(done);
    if (!only.length) return hits;
    var rest = aiAutoLocal(f.text, f.name, meta, done, { fillDone: true, only: only });
    if (rest.hits.length) {
      __app.aiLog('  模型已碰条文里漏掉的字段用本地规则补：' + rest.hits.join('、'), 'muted');
      return aiHitsMerge(hits, rest.hits);
    }
    return hits;
  }

  /* 小模型上下文有限：按行切块并保留少量重叠，模型可以看完整表格，不再只喂关键词行 */
  /* 图片直读只对支持视觉的模型开放，按模型名粗判（deepseek-flash、*-vl、gpt-4o、glm-4v、gemini 等） */
  function aiVisionOK(model) {
    return /flash|vision|\bvl\b|4o|omni|glm-?4v|gemini|claude|qwen.*vl/i.test(String(model || ''));
  }
  function aiModelChars(model) {
    var m = String(model || '').toLowerCase();
    if (/8k|7b|8b|flash/.test(m)) return 1200;   /* 提示词固定约 6000 字，小上下文模型只给最小文本量 */
    if (/32k|30b/.test(m)) return 10000;
    return 24000;
  }
  function aiExcerpt(text, max) {
    var lines = String(text || '').split(/\r?\n/), out = [], used = 0;
    var kw = /隔声|构件|撞击声|噪声|DnT|LnT|照度|照明|眩光|均匀度|功率密度|LPD|UGR|新风量|室内设计参数|空调设计参数|相对湿度|人员密度|甲醛|苯|甲苯|TVOC|挥发性有机物|房间名称|房间类型|夏季|冬季|海绵城市|绿色雨水基础设施|雨水花园|下沉绿地|下凹式绿地|透水铺装|透水砖|绿地面积|雨水塘|供暖空调|采暖空调|供冷合计|供暖合计|风机合计|采暖空调电耗|设计建筑|参照建筑|耗冷量|耗热量|kWh\/|节能率/;
    var row = /^([\u4e00-\u9fa5A-Za-z·（）()]{2,12})\s{2,}\d{2,3}\s{2,}\d{2,3}\s{2,}\d/;
    for (var i = 0; i < lines.length && used < max; i++) {
      var l = lines[i];
      if (!kw.test(l) && !row.test(l)) continue;
      if (used + l.length + 1 > max) continue;
      out.push(l); used += l.length + 1;
    }
    if (out.length < 4 || used < max * 0.15) return String(text || '').slice(0, max);
    return out.join('\n').slice(0, max);
  }
  /* 提示词路由：先用本地关键词找出这段文字最可能涉及的条文，只把对应字段规格发过去。
     命中太少时退回全文清单，避免关键词漏检把整条识别挡掉。 */
  function aiPromptFocus(text, hint) {
    var ids = aiGuess(String(text || ''));
    if (ids.length < 2 && hint && hint.length) ids = hint.slice();
    ids = ids.filter(function (id, i) { return __app.AI_ALLOWED[id] && ids.indexOf(id) === i; });
    return ids.length >= 2 ? ids : [];
  }
  /* PDF 正文带「第 N 页」标记；视觉选页和单页提示词都要按页取文字。 */
  function aiPdfPageTexts(text) {
    var map = {};
    var re = /(?:^|\n)第\s*(\d+)\s*页\s*\n/g;
    var m, last = null;
    while ((m = re.exec(String(text || '')))) {
      if (last) map[last.n] = String(text).slice(last.i, m.index);
      last = { n: +m[1], i: re.lastIndex };
    }
    if (last) map[last.n] = String(text).slice(last.i);
    return map;
  }
  /* 扫描页不只送前几页：按 OCR 文字里的表名/关键词和数字密度打分，取最相关的页。 */
  function aiPickVisionPages(f, max) {
    var pages = ((f && f.ocrPages) || []).slice();
    if (pages.length <= max) return pages;
    var map = aiPdfPageTexts(f && f.text);
    var kw = /室内设计参数|空调设计参数|照明|照度|功率密度|停车|充电桩|节能率|能耗|隔声|撞击声|采光|通风|新风|水质|绿地|人均|面积|比例|得分|标准限值|设计值|房间|构件|设备/i;
    var scored = pages.map(function (p) {
      var t = String(map[p] || '');
      var k = (t.match(kw) || []).length;
      var nums = (t.match(/\d+(?:\.\d+)?/g) || []).length;
      var score = k * 4 + Math.min(8, nums / 8);
      if (t.replace(/\s/g, '').length < 20) score -= 3;
      return { p: p, s: score };
    });
    scored.sort(function (a, b) { return b.s - a.s || a.p - b.p; });
    return scored.slice(0, max).map(function (x) { return x.p; }).sort(function (a, b) { return a - b; });
  }
  function aiPrompt(text, name, model, hint, part, focus) {
    var allIds = Object.keys(__app.AI_ALLOWED);
    var focusIds = (focus && focus.length >= 2) ? focus.filter(function (id) { return !!__app.AI_ALLOWED[id]; }) : [];
    focusIds = focusIds.filter(function (id, i) { return focusIds.indexOf(id) === i; });
    if (!focusIds.length || focusIds.length >= allIds.length) focusIds = allIds.slice();
    var hs = (hint && hint.length) ? hint.join('、') : '无';
    var partInfo = part && part.n ? ('本次是文件的第 ' + part.i + '/' + part.n + ' 段，只处理本段文字。\n') : '';
    var focused = focusIds.length < allIds.length;
    var specIds = Object.keys(AI_SPEC).filter(function (id) { return focusIds.indexOf(id) >= 0 && __app.AI_FORM_IDS.indexOf(id) < 0; });
    var formIds = __app.AI_FORM_IDS.filter(function (id) { return focusIds.indexOf(id) >= 0; });
    var focusLine = focused ? ('本次关键词命中的重点条文：' + focusIds.join('、') + '；优先按这些条文的字段整理，如果文字明显属于清单内其他条，可按原文摘录，但不要编造字段。\n') : '';
    return '【身份】你是“绿色建筑自评估报告”软件（GB/T 50378-2019 2024 年版，预评价）内置的识别接口，由软件自动调用；软件已经把用户上传文件的文字抽好交给你，你不需要也不应该索要文件、提问或要求补充信息。\n' +
      '【任务】读懂这段文字，判断它涉及下面 ' + allIds.length + ' 条中的哪些条文，把能填进报告的数据按报告自己的标签/表头整理，或把相关原文逐条摘录，最后只输出一个 JSON，软件会直接写进对应表格。\n' +
      '【只能识别这 ' + allIds.length + ' 条，条号照抄】' + allIds.join('、') + '；其他条号一律不输出。\n' +
      '【文字来源】软件从 Word/PDF/Excel/图片/DWG 抽出的纯文字，可能有 OCR 错字、表格错行，也可能只是原文的一段；按列名和语义归位，被截断的部分不要补全，看不到就省略。\n' +
      '【输出被程序直接解析】只允许一个 JSON 对象；多余解释、前后缀或第二个 JSON 都会让整份识别失败。没有可填数据时输出 {"items":[]}，这是正常结果。\n' +
      '文件名：' + (name || '未命名') + '；关键词初判：' + hs + '（只作提示，仍以文字实际内容为准）。' + partInfo + focusLine +
      '【输出格式】严格按这个形状输出，不要解释、不要 Markdown、不要代码块：\n' +
      '{"items":[{"clause":"5.1.6","rooms":[{"name":"教室","density":0.6,"summerT":26,"summerRH":60,"winterT":20,"winterRH":30,"freshAir":24}]}]}\n' +
      '通用规则：数值用数字，不要带单位；文件里确实没有的字段就省略，不要写“-”“--”“/”或猜测；不同表格列顺序不同时按列名/语义归位；' +
      '不要从设备表（风机型号、功率、风量 L=…）、图例、目录、审图意见里编造房间参数；宁缺勿编。\n' +
      '安全限制：只能输出 JSON 数据；禁止输出代码、脚本、命令、网址或任何操作指令，禁止要求修改程序、设置或文件，禁止访问网络。\n' +
      '【四种填法，按条文选一种】A 固定字段（7 条）；B 表头直填（5.2.10）；C 报告标签直填（' + formIds.length + ' 条）；D 原文摘录（' + specIds.length + ' 条）。同一段可以命中多条，每个 clause 最多一条：\n' +
      '1) 5.1.6 暖通：rooms[]，字段 name、density（人员密度）、summerT（夏季温度）、summerRH（夏季相对湿度）、winterT（冬季温度）、winterRH（冬季相对湿度）、freshAir（新风量）。' +
      '只取“室内空调设计参数/室内设计参数”表里的房间；风速、噪声不是 5.1.6 的列，不要输出。示例：' +
      '{"clause":"5.1.6","rooms":[{"name":"教室","density":0.6,"summerT":26,"summerRH":60,"winterT":20,"winterRH":30,"freshAir":24}]}\n' +
      '2) 5.1.5 照明：rooms[]，字段 name、E（照度设计值）、Es（照度标准值）、LPD（LPD 实际值）、LPDt（LPD 目标值）、UGR、U0（照度均匀度）、Ra（显色指数）。' +
      '只取“照明数量质量设计说明表/照度表”里的房间，不要灯具型号表。示例：' +
      '{"clause":"5.1.5","rooms":[{"name":"教室","E":300,"Es":300,"LPD":8.5,"LPDt":8.0,"UGR":19,"U0":0.6,"Ra":80}]}\n' +
      '3) 5.1.4 声环境：air[] 字段 name（只写外墙/隔墙/窗/门/楼板）、value（空气声隔声量）、limit（低限标准限值）；' +
      'impact 字段 value/limit（楼板撞击声）；noGw 布尔（报告写“隔墙未涉及/无需评价”时为 true）；noise 字段 exterior/equipment（5.2.6 两款得分，0~4 的整数）。示例：' +
      '{"clause":"5.1.4","air":[{"name":"外墙","value":46,"limit":45},{"name":"窗","value":28,"limit":25}],"impact":{"value":69,"limit":75},"noise":{"exterior":4,"equipment":4}}\n' +
      '4) 5.1.1 室内污染物：rooms[]，字段 name、ammonia（氨）、formaldehyde（甲醛）、benzene（苯）、tvoc（TVOC）、radon（氡）；没有的项省略。示例：' +
      '{"clause":"5.1.1","rooms":[{"name":"卧室1","ammonia":0.10,"formaldehyde":0.05,"benzene":0.01,"tvoc":0.30,"radon":80}]}\n' +
      '5) 5.1.7 自然通风屋顶/东西外墙内表面最高温度：rows[]，字段 position（只写屋顶/东外墙/西外墙）、condition（自然通风房间/空调房间）、maxTemp（内表面最高温度）、limit（标准限值）、pass（是否符合，true/false）。示例：' +
      '{"clause":"5.1.7","rows":[{"position":"屋顶","condition":"自然通风房间","maxTemp":35.8,"limit":36.0,"pass":true}]}\n' +
      '6) 5.2.8 天然光/采光统计：blocks[]，字段 kind（只写 residential、public_inner、public_basement、public_main）、area（达标面积，㎡）、total（该块总面积，㎡）、ratio（达标比例，%）。' +
      'residential 指住宅 300lx/8h 统计；public_inner 指公建内区采光系数满足面积；public_basement 指地下空间平均采光系数≥0.5% 面积；public_main 指公建主要功能空间采光要求≥4h/d 面积。' +
      '报告里没有的块就省略，不要猜。示例：' +
      '{"clause":"5.2.8","blocks":[{"kind":"residential","area":800,"total":1000,"ratio":80},{"kind":"public_basement","area":120,"total":800,"ratio":15}]}\n' +
      '7) 5.2.9 室内热湿环境：thermal 对象，字段 natural{total（自然通风总运行小时）、ratio（时间比例，%）、score（该款得分）}、' +
      'artificial{area（房间总面积，㎡）、areaII（达到Ⅱ级面积，㎡）、ratio（面积比例，%）、score（该款得分），runtime（供暖空调运行小时）}、mixedScore（报告明确给出“混合工况/加权平均”结论时，填该结论得分；报告没有混合工况结论就不要填，不要自己按两工况推算）。' +
      '两工况都有、但报告没有混合工况结论时，只填 natural 和 artificial，不要填 mixedScore；没有的字段省略。示例：' +
      '{"clause":"5.2.9","thermal":{"natural":{"total":2904,"ratio":75.47,"score":6},"artificial":{"area":685.25,"areaII":685.25,"ratio":100,"score":8}}}\n' +
      '8) 5.2.10 通风：直接按表头填行，不要只摘原文。两张表——' +
      '住宅：房间类型 | 房间面积（㎡） | 通风开口面积（㎡） | 通风开口面积与房间地板面积比 | 是否符合要求；' +
      '公建：分析区域 | 主要功能空间面积（㎡） | 达标面积（㎡） | 通风达标比例（%）。' +
      '用 tables 输出，side 写“住宅”或“公建”，rows 的键名照抄表头；文件里没有的列省略。' +
      '文字来自 OCR，明显错字按语义改（如“幼丿L园”写成“幼儿园”），但数字只能用文件里出现的，不许补。示例：' +
      '{"clause":"5.2.10","tables":[{"side":"公建","rows":[{"分析区域":"幼儿园","主要功能空间面积（㎡）":994.35,"达标面积（㎡）":994.35,"通风达标比例（%）":100}]}]}\n' +
      '9) C 报告标签直填：' + (formIds.length ? formIds.join('、') : '本段没有命中表单类条文') + '。' +
      '报告里长什么样就照什么样填：fields 写 {报告标签: 值}，tables 的 rows 键名照抄表头；标签和表头都照抄下面清单，不要换成你自己的叫法，也不要套固定字段。' +
      '是/否写“是”或“否”，数量只写数字；表里原有的行按第一列名称对上，只补空格，不要重复加行。' +
      '7.1.1 / 7.2.4 的热工表一行拆成三条：{"热工参数":"外窗（包括透明幕墙）传热系数K 东","类型":"Ⅰ","参评建筑":2.1,"参照建筑":2.3}；' +
      '“类型”只在报告明确写了建筑类型Ⅰ/Ⅱ/Ⅲ时照写；没写就省略“类型”，由软件按空列顺序放，不要把朝向填进类型；朝向写在“热工参数”里（东/南/西/北），文件没给的数值不要编，也不要输出“/”占位行。' +
      '7.1.1 / 7.2.4 的热工表如果文件里有多栋楼，也一栋楼一张表（tables 多个元素），每张表加 "building":"1栋"；同一张表里不要把两栋楼混在一起。' +
      '7.2.4 的负荷表也是一栋楼一张表：多栋楼就返回多个 tables，每张表加 "building":"1栋"；热工表和负荷表可以放在不同的 table 元素里。' +
      '7.2.8 报告里有几栋楼就必须返回几张表（tables 里多个元素，每张表 4 行），禁止把多栋楼并成一张；每张表加 "building":"1栋" 这样的楼栋名。' +
      '7.2.10 卫生器具统计表按表头列名输出 rows：用水器具名称、用水器具数量、节水器具参数及特点、节水器具数量、水效等级；水效等级只写“1级”“2级”或“3级”，数量写数字，同一器具不同等级分多行写；原文没写节水器具数量的可省略，由软件按等级补；没列器具的模板空行不要输出。' +
      '7.2.10 的选择题：土建工程与装修工程一体化设计项目（是/否）；主要器具类型有（数组，从 龙头/大便器/小便器/淋浴器/其他 中选）；采用节水器具（是/否）；对土建工程与装修工程非一体化设计项目是否有确保业主采用节水器具的措施、方案或约定（是/否），有则填写简要说明。' +
      '8.1.4 / 8.2.5 海绵城市：fields 按报告标签填，如“是否大于10hm²”（写“是”或“否”）、“有调蓄雨水功能的绿地和水体面积之和”“场地绿地面积”“比例（%）”“透水铺装面积之和”“硬质铺装地面面积”“比例（%）”，数值只写数字；tables 的 rows 每行 {"绿色雨水基础设施类型":"雨水花园","面积（m2）":652.10} 或 {"透水铺装类型":"透水地砖","面积（m2）":2214.84}，类型名只用清单里给的名字（植草沟归植被浅沟，下沉/下凹绿地归下凹式绿地，透水砖归透水地砖），按第二列类型名对行，不要输出序号、合计、场地绿地面积、硬质铺装总面积、占比行；有完整汇总表的优先填汇总表；不要把面源污染去除率表里的“汇水面积 / 调蓄容积 / 去除率”当设施面积；屋面 / 道路衔接说明、地下室顶板说明不用填，第 2、3 款不要猜分。' +
      '9.2.1 供暖空调能耗：只取供暖空调部分（供暖、供冷、风机、总能耗），不要把照明电耗、单位面积全年总能耗、7.2.4 的围护/负荷数据填进来；BESI 明细表“设计建筑 参照建筑 节能率”要把设计建筑填“实际建筑”、参照建筑填“参照建筑（限值）”，7.2.8 表“约束值 实际值”照列对应；数值照抄原文不要自己换算，表对象带 "源单位":"kWh" 或 "kWh/(㎡·a)"（每平米值就写后者）；报告明确写本次参评建筑面积才在表对象写 "参评面积":数值（㎡），不要拿总建筑面积；降幅没写明就按（参照-实际）/参照×100 算；没有的项省略。' +
      '别把 7.2.4 的负荷计算书当成 7.2.8：只出现“全年采暖负荷/全年空调负荷/全年总负荷/负荷降低幅度”的，归 7.2.4 负荷表；只有出现“供暖空调系统能耗/照明系统能耗/单位面积全年总能耗（kWh/(m2·a)）/节能率”的，才归 7.2.8。' +
      '表单标签清单：\n' + __app.aiFormSpecText(formIds) + '\n' +
      '示例：{"clause":"6.2.3","fields":{"场地出入口到达幼儿园的步行距离":260,"场地周边500m范围内具有商业服务设施的种类":5},"tables":[{"rows":[{"功能或类型":"会议设施","数量":2,"作用":"共享会议","共享对象":"周边社区"}]}]}\n' +
      '10) D 原文摘录：以下 ' + specIds.length + ' 条没有固定字段，用 texts 数组摘录原文。先抄原文的小节标题或表格名称（原文没有的标题不要编），表格数据整行照抄、一行一条、不要拆行、不要自己加列名或重排列序，只留与条文相关的行；数字、单位、标点照抄，不要改写、不要总结、不要推断。\n' +
  aiSpecText(specIds) + '\n' +
  '同一段文字可以返回多个 items；与这 ' + allIds.length + ' 条都不沾边时输出 {"items":[]}（正常结果，不要勉强凑数）。\n' +
      '文件文字如下：\n<<<\n' + String(text || '') + '\n>>>';
  }
  function aiParseJson(s) {
    var t = String(s || '').replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '').trim();
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('模型返回的内容不是 JSON');
    return JSON.parse(t.slice(a, b + 1));
  }
  function aiCancelRead() {
    __app.aiCancelRequested = true;
    var id = __app.aiReadJob;
    if (__app.aiReadStage !== 'read' || !(window.GBApi && window.GBApi.cancelReadDocs)) {
      __app.aiLog('已取消：当前阶段结束后停止（模型请求无法中途打断，已发出的请求会等返回）', 'muted');
      return;
    }
    if (window.GBApi && window.GBApi.cancelReadDocs) {
      window.GBApi.cancelReadDocs(id || '').then(function (r) {
        __app.aiLog(r && r.ok ? '已发送取消请求，当前文件处理完就停…' : ('取消失败：' + ((r && r.error) || '没有正在读取的任务')), r && r.ok ? 'muted' : 'err');
      }).catch(function (e) { __app.aiLog('取消失败：' + ((e && e.message) || e), 'err'); });
    } else {
      __app.aiLog('已取消：当前阶段结束后停止（模型请求无法中途打断，已发出的请求会等返回）', 'muted');
    }
  }
  async function aiRun() {
    var c = __app.aiReadFields();
    if (c.engine !== 'local' && (!c.base || !c.model)) { __app.toast('先填 API 地址和模型名称'); return; }
    if (c.vision && !aiVisionOK(c.model)) {
      __app.toast('当前模型不支持读图，已按文字识别；要读图请把模型换成 deepseek-flash 这类视觉模型');
      __app.aiLog('当前模型「' + c.model + '」不支持图片输入，本次仍按文字识别', 'err');
    }
    __app.aiCfgSave(c);
    var files;
    try {
      if (window.GBApi && window.GBApi.pickDocs) {
        var p = await window.GBApi.pickDocs();
        if (!p || !p.ok || !p.paths || !p.paths.length) return;
        files = p.paths;
      } else { __app.toast('请在桌面程序里使用'); return; }
    } catch (e) { __app.toast('打开文件失败：' + (e.message || e)); return; }
    return aiProcessFiles(files, c);
  }
  /* 单段调用模型：输出被截断（JSON 不完整）时把这一段对半切开重试一次，
     仍失败只丢弃这一段，不把整份文件的识别结果一起废掉 */
  async function aiExtractChunk(c, text, name, hint, part, depth, chat) {
    var send = chat || window.GBApi.aiChat;
    var focus = aiPromptFocus(text, hint);
    var q = await send({
      cfg: c, timeoutMs: 180000,
      messages: [
        { role: 'system', content: '你是数据抽取器，可以把图纸和报告文字整理成 JSON 数据；禁止执行任何操作，禁止输出代码、脚本、命令，禁止修改程序、设置或文件。' },
        { role: 'user', content: aiPrompt(text, name, c.model, hint, part, focus) }
      ]
    });
    if (!q || !q.ok) throw new Error((q && q.error) || '调用失败');
    try {
      var obj = aiParseJson(q.content);
      return (obj && Array.isArray(obj.items)) ? obj.items : [];
    } catch (pe) {
      var outS = String(q.content || '');
      var truncated = !/\}\s*$/.test(outS);
      if ((depth || 0) < 1 && text.length > 600) {
        __app.aiLog('  输出不完整（' + (truncated ? '疑似被截断' : '不是 JSON') + '），把本段对半切开重试一次', 'muted');
        var mid = Math.ceil(text.length / 2);
        var cut = text.lastIndexOf('\n', mid);
        if (cut < 200) cut = mid;
        var a1 = await aiExtractChunk(c, text.slice(0, cut), name, hint, part, 1, chat);
        var a2 = await aiExtractChunk(c, text.slice(cut), name, hint, part, 1, chat);
        return a1.concat(a2);
      }
      __app.aiLog('  模型返回的不是 JSON：' + outS.slice(0, 180), 'err');
      throw pe;
    }
  }
  function aiSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /* 分段请求遇到 429/超时/网络抖动时退避重试；401/400 这类配置错误重试也没用，但最多两次就停 */
  async function aiExtractChunkRetry(c, text, name, hint, part, depth, chat) {
    var last = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      try { return await aiExtractChunk(c, text, name, hint, part, depth, chat); }
      catch (e) {
        last = e;
        var msg = String((e && e.message) || e);
        var retryable = /429|5\d\d|timeout|超时|ECONN|socket|network|fetch failed|aborted/i.test(msg);
        if (!retryable || attempt >= 2) break;
        __app.aiLog('  本段失败（' + msg.slice(0, 80) + '），' + (attempt + 1) + '/2 次退避重试…', 'muted');
        await aiSleep(1200 * (attempt + 1) + Math.floor(Math.random() * 500));
      }
    }
    throw last;
  }
  /* 视觉模式：把原图直接给模型，跳过 OCR 文字。只发图片，不发本地路径或其他文件 */
  async function aiExtractVision(c, dataUrl, name, part, hint) {
    var h = hint || [];
    var focus = aiPromptFocus('', h);
    var q = await window.GBApi.aiChat({
      cfg: c, timeoutMs: 240000,
      messages: [
        { role: 'system', content: '你是数据抽取器，看图并输出 JSON；禁止执行任何操作，禁止输出代码、脚本、命令，禁止修改程序、设置或文件。' },
        {
          role: 'user', content: [
            { type: 'image_url', image_url: { url: dataUrl } },
            { type: 'text', text: aiPrompt('（本次没有抽取文字，数据全部来自附图，请直接读图；图里的表格按表头对位，看不清的字段省略）', name, c.model, h, part, focus) }
          ]
        }
      ]
    });
    if (!q || !q.ok) throw new Error((q && q.error) || '调用失败');
    var obj = aiParseJson(q.content);
    return (obj && Array.isArray(obj.items)) ? obj.items : [];
  }
  async function aiExtractVisionRetry(c, dataUrl, name, part, hint) {
    var last = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      try { return await aiExtractVision(c, dataUrl, name, part, hint); }
      catch (e) {
        last = e;
        var msg = String((e && e.message) || e);
        var retryable = /429|5\d\d|timeout|超时|ECONN|socket|network|fetch failed|aborted/i.test(msg);
        if (!retryable || attempt >= 2) break;
        __app.aiLog('  图片识别失败（' + msg.slice(0, 80) + '），' + (attempt + 1) + '/2 次退避重试…', 'muted');
        await aiSleep(1200 * (attempt + 1) + Math.floor(Math.random() * 500));
      }
    }
    throw last;
  }
  async function aiProcessFiles(files, c) {
    /* 异步识别期间可能切标签：记住开始时的文档对象，结果只写回它 */
    var myDoc = __app.DOCS[__app.ACTIVE] || null;
    var sameDoc = function () { return (__app.DOCS[__app.ACTIVE] || null) === myDoc; };
    var btn = document.getElementById('aiRun');
    var cancelBtn = document.getElementById('aiCancel');
    if (btn) btn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = false;
    __app.aiCancelRequested = false;
    __app.aiReadJob = '';
    __app.aiReadStage = 'read';
    __app.aiLog('开始读取 ' + files.length + ' 个文件…', 'muted');
    var progOff = null;
    try {
      if (window.GBApi && window.GBApi.onReadProgress) {
        progOff = window.GBApi.onReadProgress(function (p) {
          if (!p) return;
          if (p.id) __app.aiReadJob = p.id;
          if (p.phase === 'start') __app.aiLog('读取 ' + (p.index + 1) + '/' + p.total + '：' + p.name + (p.warning ? ' ⚠ ' + p.warning : '') + '…', p.warning ? 'err' : 'muted');
          else if (p.phase === 'pdf') __app.aiLog('  PDF 已读 ' + p.page + '/' + p.total + ' 页…', 'muted');
          else if (p.phase === 'ocr') __app.aiLog('  OCR 已处理 ' + p.done + '/' + p.total + ' 页…', 'muted');
          else if (p.phase === 'done' && p.cached) __app.aiLog('  ↺ 本地抽取缓存命中，跳过重复解析', 'muted');
        });
      }
      var readOpts = __app.aiReadOpts(c);
      var rd = await window.GBApi.readDocs(files, readOpts);
      __app.aiReadJob = '';
      __app.aiReadStage = 'model';
      if (progOff) { try { progOff(); } catch (e) { } progOff = null; }
      if (__app.aiCancelRequested || (rd && rd.canceled)) {
        __app.aiLog('已取消识别：已处理的文件保留，未处理的文件没有读取', 'err');
        __app.toast('已取消识别');
        return;
      }
      if (!sameDoc()) { __app.aiLog('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别', 'err'); __app.toast('已切换标签，本次识别结果丢弃'); return; }
      var list = (rd && rd.files) || [];
      var total = 0, seenFiles = {};
      for (var i = 0; i < list.length; i++) {
        if (__app.aiCancelRequested) { __app.aiLog('已取消识别：已处理的文件保留，未处理的文件没有继续', 'err'); break; }
        var f = list[i];
        if (!f || !f.ok) { __app.aiLog('× ' + ((f && f.name) || '文件') + '：' + ((f && f.error) || '读取失败'), 'err'); continue; }
        __app.aiLog('· ' + f.name + '（' + (f.kind || f.ext || '') + '，' + String(f.text || '').length + ' 字）');
        if (f.cached) __app.aiLog('  ↺ 本地抽取缓存命中，跳过重复解析', 'muted');
        if (f.warnings && f.warnings.length) f.warnings.forEach(function (w) { __app.aiLog('  ⚠ ' + w, 'err'); });
        if (f.kind === 'pdf-ocr') __app.aiLog('  扫描版 PDF：本机已渲染成图片并逐页 OCR，数字、小数点和小字请重点核对', 'muted');
        if (f.kind === 'pdf-mixed') {
          var pgs = f.ocrPages || [];
          __app.aiLog('  混合 PDF：电子页用文字层，扫描页单独 OCR（' + pgs.slice(0, 20).join('、') + (pgs.length > 20 ? ' 等 ' + pgs.length + ' 页' : '') + '）', 'muted');
        }
        if (f.ocrCapped) {
          var needN = (f.ocrNeed && f.ocrNeed.length) || 0;
          var doneN = (f.ocrPages && f.ocrPages.length) || 0;
          __app.aiLog('  ⚠ 需要 OCR 的扫描页共 ' + needN + ' 页，本次只识别前 ' + doneN + ' 页（上限 ' + (f.ocrMax || 40) + ' 页）；' +
            (c.allPages === false ? '勾选“扫描 PDF 读全部页”后重跑' : '单份文件最多 200 页，建议拆分后再识别'), 'err');
        }
        if (f.ocrFailed && f.ocrFailed.length) {
          var ofCnt = f.ocrFailed.reduce(function (n, x) {
            var a = +x.from || 0, b = +x.to || a;
            return n + (+x.count || Math.max(1, b - a + 1));
          }, 0);
          var ofTxt = f.ocrFailed.slice(0, 12).map(function (x) { return x.from === x.to ? String(x.from) : x.from + '-' + x.to; }).join('、') + (f.ocrFailed.length > 12 ? ' 等' : '');
          var ofWhy = f.ocrFailed[0].error ? ('（' + String(f.ocrFailed[0].error).slice(0, 80) + '）') : '';
          __app.aiLog('  ⚠ 有 ' + ofCnt + ' 页扫描页未完成：第 ' + ofTxt + ' 页' + ofWhy + '；这些页按未识别处理，可改用视觉模型读图或人工核对原 PDF', 'err');
        }
        if (f.pages && f.read && f.read < f.pages) {
          __app.aiLog('  ⚠ 这份 PDF 共 ' + f.pages + ' 页，本次只读了前 ' + f.read + ' 页，后面的内容没有参与识别', 'err');
        }
        var meta = { kind: f.kind, ext: f.ext, pages: f.pages, pageStarts: f.pageStarts || [] };
        var fileHints = aiGuess(f.text);
        var fileKey = __app.textHash(__app.normDocText(String(f.text || '')) + ((f.images && f.images.length) ? ('|img:' + f.name + ':' + f.images.length) : ''));
        if (seenFiles[fileKey]) { __app.aiLog('  ↺ 与前面的文件内容相同，已跳过，避免重复调用模型', 'muted'); continue; }
        seenFiles[fileKey] = 1;
        var hits = [];
        var visionFailN = 0;
        if (c.engine === 'local') {
          var r0 = await aiAutoLocalGuarded(f.text, f.name, meta, sameDoc);
          hits = r0.hits;
          r0.miss.forEach(function (m) { __app.aiLog('  ' + m, 'muted'); });
        } else {
          try {
            var visionDone = false;
            /* 文档内嵌图片：Word/Excel/PPT 里的照片、扫描图、图表，文字抽取拿不到，单独送视觉模型 */
            if (c.vision && c.docImages && aiVisionOK(c.model) && f.images && f.images.length) {
              var dimgs = f.images.slice(0, 8), ditems = [];
              __app.aiLog('  文档内图片交给视觉模型（' + dimgs.length + ' 张）…', 'muted');
              for (var di = 0; di < dimgs.length; di++) {
                if (__app.aiCancelRequested || !sameDoc()) break;
                try {
                  var dOne = await aiExtractVisionRetry(c, dimgs[di].dataUrl, f.name, { i: di + 1, n: dimgs.length }, fileHints);
                  if (dOne && dOne.length) ditems = ditems.concat(dOne);
                } catch (de) {
                  visionFailN++;
                  __app.aiLog('  第 ' + (di + 1) + ' 张内嵌图片识别失败（' + ((de && de.message) || de) + '），跳过', 'err');
                }
              }
              if (!sameDoc()) { __app.aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
              if (ditems.length) {
                var dvr = await aiApplyModelItems(ditems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
                if (dvr.n) { hits = aiHitsMerge(hits, dvr.hits); __app.aiLog('  内嵌图片补充：' + dvr.hits.join('、'), 'ok'); }
              }
            }
            if (c.vision && aiVisionOK(c.model) && /\.(png|jpe?g|webp|gif)$/i.test(String(f.ext || ''))) {
              try {
                __app.aiLog('  视觉模式：图片直接交给模型读…', 'muted');
                var im = await window.GBApi.readImage(f.path || '');
                if (!im || !im.ok) throw new Error((im && im.error) || '读取图片失败');
                var vitems = await aiExtractVisionRetry(c, im.dataUrl, f.name, { i: 1, n: 1 }, fileHints);
                if (!sameDoc()) { __app.aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
                if (vitems.length > __app.AI_LIMIT.items) vitems = vitems.slice(0, __app.AI_LIMIT.items);
                if (vitems.length) {
                  var vr = await aiApplyModelItems(vitems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
                  if (vr.n) { hits = aiHitsMerge(hits, vr.hits); visionDone = true; hits = aiSupplementTouched(f, meta, hits); }
                }
                if (!visionDone) __app.aiLog('  视觉模式没给出可填数据，回退文字识别', 'muted');
              } catch (ve) {
                visionFailN++;
                __app.aiLog('  视觉识别失败（' + ((ve && ve.message) || ve) + '），回退文字识别', 'err');
              }
            }
            if (!visionDone) {
            /* 扫描页/混合 PDF：把缺文字的页渲染成图片直接给视觉模型，OCR 只做回退。
               默认送前 4 页；勾选“扫描 PDF 读全部页”后送前 8 页，避免 token 和时间打爆。 */
            if (c.vision && aiVisionOK(c.model) && (f.kind === 'pdf-ocr' || f.kind === 'pdf-mixed') &&
                f.ocrPages && f.ocrPages.length && window.GBApi.readPdfImages) {
              try {
                var vmax = c.allPages === false ? 4 : 8;
                var vsel = aiPickVisionPages(f, vmax);
                var pv = await window.GBApi.readPdfImages(f.path, vsel);
                if (pv && pv.ok && pv.images && pv.images.length) {
                  __app.aiLog('  视觉模式：按内容选页 ' + vsel.join('、') + '（共 ' + pv.images.length + ' 页）…', 'muted');
                  var pageTexts = aiPdfPageTexts(f.text);
                  var pitems = [];
                  for (var pi = 0; pi < pv.images.length; pi++) {
                    if (__app.aiCancelRequested || !sameDoc()) break;
                    try {
                      var pageNo = pv.images[pi].page;
                      var ph = aiGuess(pageTexts[pageNo] || '');
                      if (ph.length < 2) ph = fileHints;
                      var onePage = await aiExtractVisionRetry(c, pv.images[pi].dataUrl, f.name, { i: pi + 1, n: pv.images.length }, ph);
                      if (onePage && onePage.length) pitems = pitems.concat(onePage);
                    } catch (pve) {
                      visionFailN++;
                      __app.aiLog('  第 ' + pv.images[pi].page + ' 页视觉识别失败（' + ((pve && pve.message) || pve) + '），该页用 OCR 文字', 'err');
                    }
                  }
                  if (!sameDoc()) { __app.aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
                  if (pitems.length) {
                    var pvr = await aiApplyModelItems(pitems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
                    if (pvr.n) hits = aiHitsMerge(hits, pvr.hits);
                  }
                  if (f.kind === 'pdf-ocr' && pitems.length > 0 && !visionFailN) { visionDone = true; hits = aiSupplementTouched(f, meta, hits); }   /* 整份扫描页视觉均已成功，不必再跑一遍 OCR 文字 */
                }
              } catch (pve2) {
                __app.aiLog('  扫描页视觉识别失败（' + ((pve2 && pve2.message) || pve2) + '），按 OCR 文字继续', 'err');
              }
            }
            }
            if (visionFailN) __app.aiLog('  本文件视觉识别共失败 ' + visionFailN + ' 张/页，已用文字/OCR 回退', 'err');
            if (!visionDone) {
            var mkey = [__app.AI_PROMPT_VER, c.engine, c.model, fileKey, f.key || '', String((f.images || []).length)].join('|');
            var allItems = [];
            var hasCached = Object.prototype.hasOwnProperty.call(__app.aiModelCache, mkey);
            if (hasCached) {
              allItems = __app.aiModelCache[mkey] || [];
              __app.aiLog(allItems.length ? '  ↺ 命中模型识别缓存：同一文件不重复调用模型' : '  ↺ 命中模型空结果缓存：同一文件不重复调用模型', 'muted');
            } else {
            var cap = aiModelChars(c.model);
            var chunks = aiChunkText(f.text, cap);
            /* 不再固定 12 段：按总字数和模型单段上限算，最多 60 段；
               超过才截断并明确告诉用户还剩多少段。 */
            var MAX_CHUNKS = Math.max(12, Math.min(60, chunks.length));
            if (chunks.length > MAX_CHUNKS) {
              __app.aiLog('  文件较长（' + String(f.text || '').length + ' 字），本次处理前 ' + MAX_CHUNKS + ' 段，' +
                '剩余 ' + (chunks.length - MAX_CHUNKS) + ' 段未处理；建议拆成小文件再识别', 'err');
              chunks = chunks.slice(0, MAX_CHUNKS);
            }
            __app.aiLog('  模型读取全文，共 ' + chunks.length + ' 段（每段 ≤' + cap + ' 字，2 路并发）…', 'muted');
            var chunkItems = new Array(chunks.length);
            var nextChunk = 0, chunkFailures = 0;
            async function aiChunkWorker() {
              while (true) {
                var idx = nextChunk++;
                if (idx >= chunks.length || !sameDoc() || __app.aiCancelRequested) return;
                __app.aiLog('  第 ' + (idx + 1) + '/' + chunks.length + ' 段…', 'muted');
                try {
                  chunkItems[idx] = await aiExtractChunkRetry(c, chunks[idx], f.name, fileHints, { i: idx + 1, n: chunks.length }, 0);
                } catch (ce) {
                  chunkFailures++;
                  __app.aiLog('  第 ' + (idx + 1) + ' 段识别失败（' + ((ce && ce.message) || ce) + '），跳过本段', 'err');
                  chunkItems[idx] = [];
                }
              }
            }
            await Promise.all([aiChunkWorker(), aiChunkWorker()]);
            if (__app.aiCancelRequested) { __app.aiLog('已取消识别：当前模型请求返回后停止，已写入的结果保留', 'err'); break; }
            if (!sameDoc()) { __app.aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
            chunkItems.forEach(function (items) {
              if (items && items.length) allItems = allItems.concat(items.length > __app.AI_LIMIT.items ? items.slice(0, __app.AI_LIMIT.items) : items);
            });
            /* 有分段失败时不缓存，避免把“失败导致的空结果”固化成后续直接跳过。 */
            if (!chunkFailures) __app.aiModelCache[mkey] = allItems;
            else __app.aiLog('  本次有分段失败，不写模型缓存，下次可重试', 'muted');
            }
            if (allItems.length) {
              var ar = await aiApplyModelItems(allItems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
              if (ar.n) hits = aiHitsMerge(hits, ar.hits);
              else __app.aiLog('  模型给了数据但没通过范围校验或表中已有内容；未自动跑全量本地规则', 'muted');
            } else {
              __app.aiLog('  模型没给出结构化数据；未自动跑全量本地规则（纯本地识别请切换引擎）', 'muted');
            }
            hits = aiSupplementTouched(f, meta, hits);
            }
          } catch (err) {
            __app.aiLog('  模型失败：' + (err.message || err) + '；未自动跑全量本地规则（可重试或切换本地引擎）', 'err');
            hits = aiSupplementTouched(f, meta, hits);
          }
        }
        if (hits.length) {
          total += 1;
          __app.aiLog('  ✓ ' + hits.join('、'), 'ok');
        } else {
          __app.aiLog('  （这份文件没匹配到可填的数据）', 'muted');
        }
      }
      __app.aiLog(total ? ('完成：' + total + ' 个文件写入了数据。') : '完成：没有可填的新数据（可能与已有内容重复，或格式不认识）。', total ? 'ok' : 'muted');
      if (sameDoc()) { try { __app.go('#/'); } catch (e) { } }   /* 只在仍是原报告标签时才回总览，别把新标签页导航走 */
      if (sameDoc()) __app.toast(total ? ('智能识别完成：' + total + ' 个文件已填入，请到各条文核对') : '没有识别到可填的新数据');
    } catch (e) {
      __app.aiLog('识别失败：' + (e.message || e), 'err');
      __app.toast('识别失败：' + (e.message || e));
    } finally {
      if (progOff) { try { progOff(); } catch (e) { } }
      if (btn) btn.disabled = false;
      if (cancelBtn) cancelBtn.disabled = true;
      __app.aiReadJob = '';
      __app.aiCancelRequested = false;
      __app.aiReadStage = '';
    }
  }
  try {
    if (__app.GB_TEST_HOOKS) {
    window.__gbAutoLocal = aiAutoLocal; window.__gbAIOpen = __app.aiOpen; window.__gbAIFiles = aiProcessFiles;
    window.__gbAIPrompt = aiPrompt; window.__gbAIExcerpt = aiExcerpt;
    window.__gbAIApplyItems = aiApplyModelItems; window.__gbAIDirect = __app.aiDirectApply;
    window.__gbAIGuardedLocal = aiAutoLocalGuarded;
    window.__gbAIMerge = __app.aiMergeModelItems; window.__gbAIChunks = aiChunkText;
    window.__gbAIPickVisionPages = aiPickVisionPages; window.__gbAIPageTexts = aiPdfPageTexts;
    window.__gbAIExtractVisionRetry = aiExtractVisionRetry;
    }
  } catch (e) { }

  /* ============ 识别覆盖保护：已有/人工修改数据先对比再写入 ============ */
  function impDeepClone(x) { return x == null ? null : JSON.parse(JSON.stringify(x)); }
  function impCopyCtx(ctx) {
    var o = {};
    ctx = ctx || {};
    Object.keys(ctx).forEach(function (k) { o[k] = ctx[k]; });
    return o;
  }
  function impSnapStates(ids) {
    var o = {};
    (ids || []).forEach(function (sid) { o[sid] = impDeepClone(__app.cs(sid)); });
    return o;
  }
  function impRestoreStates(snaps) {
    Object.keys(snaps || {}).forEach(function (sid) {
      var cur = __app.cs(sid), bak = snaps[sid] || {};
      Object.keys(cur).forEach(function (k) { delete cur[k]; });
      Object.keys(bak).forEach(function (k) { cur[k] = bak[k]; });
    });
  }
  function impBlankVal(v) {
    if (v == null || v === false) return true;
    if (Array.isArray(v)) return !v.length;
    return String(v).trim() === '';
  }
  function impFmtVal(v) {
    if (v == null || v === '') return '';
    if (v === false) return '否';
    if (Array.isArray(v)) {
      if (!v.length) return '';
      if (typeof v[0] === 'object') return '已增加/勾选 ' + v.length + ' 项';
      return v.join('、');
    }
    if (typeof v === 'object') {
      try { return JSON.stringify(v); } catch (e) { return String(v); }
    }
    var s = String(v).replace(/\s+/g, ' ').trim();
    return s.length > 90 ? s.slice(0, 89) + '…' : s;
  }
  /* 当前条文页输入框旁边通常有行名/表头，用它把 ev 键翻成看得懂的字段名 */
  function impFieldLabels(id) {
    var map = {};
    if (typeof document === 'undefined') return map;
    var root = document.getElementById('view');
    if (!root) return map;
    var els = root.querySelectorAll('[data-ek]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute('data-ek');
      if (!k || map[k]) continue;
      var lab = '';
      var tr = el.closest && el.closest('tr');
      if (tr) {
        var th = tr.querySelector('th');
        if (th) lab = (th.textContent || '').replace(/\s+/g, ' ').trim();
        if (!lab && tr.children[0]) lab = (tr.children[0].textContent || '').replace(/\s+/g, ' ').trim();
        if (lab.length > 32) lab = lab.slice(0, 31) + '…';
        var tbl = tr.closest && tr.closest('table');
        var td = el.closest && el.closest('td,th');
        if (tbl && td) {
          var ci = Array.prototype.indexOf.call(tr.children, td);
          var hs = tbl.querySelectorAll('thead th');
          var htxt = hs[ci] ? (hs[ci].textContent || '').replace(/\s+/g, ' ').trim() : '';
          if (htxt && htxt !== lab) lab += ' / ' + htxt;
        }
      }
      if (!lab) {
        var wrap = el.closest && el.closest('label,.f-row,.fl,.ev-row');
        if (wrap) lab = (wrap.textContent || '').replace(el.value || '', '').replace(/\s+/g, ' ').trim().slice(0, 40);
      }
      if (!lab) lab = el.getAttribute('placeholder') || '';
      if (lab.length > 52) lab = lab.slice(0, 51) + '…';
      map[k] = lab ? lab + '（' + k + '）' : k;
    }
    return map;
  }
  function impFieldLabel(id, key, labels) {
    if (labels && labels[key]) return labels[key];
    var mt = String(key).match(/^t(\d+)_([^_]+)_(\d+)_(\d+)(?:_(\d+))?$/);
    if (mt) {
      return '表 ' + (+mt[1] + 1) + ' · 行 ' + mt[2] + ' · 第 ' + (+mt[3] + 1) + ' 列' +
        (mt[5] != null ? ' 选项 ' + (+mt[5] + 1) : '') + '（' + key + '）';
    }
    var m = String(key).match(/^([a-zA-Z]+)(\d+)_/);
    if (m) {
      if (m[1] === 'm') return '填写项 m' + m[2] + '（' + key + '）';
      if (m[1] === 'o') return '选项 o' + m[2] + '（' + key + '）';
    }
    if (/^s\d+_/.test(key)) return '评价要点勾选（' + key + '）';
    return key;
  }
  function clauseManuallyEdited(id) {
    var st = __app.S && __app.S.c && __app.S.c[id];
    if (!st) return false;
    if (st.recSnap && typeof st.recSnap === 'object') {
      if (typeof st.recSnap.d === 'string' && st.recSnap.d !== __app.recDataSig(id)) return true;
      if (typeof st.recSnap.s === 'string' && st.recSnap.s !== __app.recScoreSig(id)) return true;
    }
    if (Array.isArray(st.recProv) && st.recProv.length) {
      var rec = st.recProv[0];
      if (rec && rec.snapData && rec.snapData !== __app.recDataSig(id)) return true;
      if (rec && rec.snapScore && rec.snapScore !== __app.recScoreSig(id)) return true;
    }
    return false;
  }
  /* 识别前后得分快照：手填/原有得分与识别结果不一致时用于显式提醒 */
  function scoreSnapStates(ids) {
    var o = {};
    (ids || []).forEach(function (id) {
      var st = __app.S && __app.S.c && __app.S.c[id];
      if (!st) return;
      o[id] = {
        s: (st.s || []).map(function (v) { return v == null ? '' : String(v).trim(); }),
        q: st.q == null ? '' : String(st.q).trim(),
        ql: st.ql || ''
      };
    });
    return o;
  }
  function scoreSlotName(id, i) {
    if (id === '7.2.4' && i === 6) return '第 2 款';
    if (id === '5.2.9') {
      if (i === 0) return '第 1 款';
      if (i === 7) return '第 2 款';
      if (i === 11) return '第 3 款';
    }
    return '第 ' + (i + 1) + ' 款';
  }
  function scoreAlertText(before, ids) {
    var parts = [];
    (ids || []).forEach(function (id) {
      var a = before && before[id], st = __app.S && __app.S.c && __app.S.c[id];
      if (!a || !st) return;
      var sa = a.s || [], sb = (st.s || []).map(function (v) { return v == null ? '' : String(v).trim(); });
      var n = Math.max(sa.length, sb.length);
      for (var i = 0; i < n; i++) {
        var va = sa[i] == null ? '' : String(sa[i]).trim();
        var vb = sb[i] == null ? '' : String(sb[i]).trim();
        if (va !== '' && va !== vb) {
          parts.push(id + ' ' + scoreSlotName(id, i) + '原填 ' + va + ' 分、识别 ' + (vb ? vb + ' 分' : '空'));
        }
      }
      var oldQ = a.q || '';
      if (oldQ !== '' && (a.ql === 'q' || !sa.some(function (x) { return x !== ''; }))) {
        var newTotal = __app.clauseAuto(id);
        if (String(newTotal) !== String(oldQ)) {
          parts.push(id + ' 手填得分 ' + oldQ + ' 分、按识别为 ' + newTotal + ' 分');
        }
      }
    });
    if (!parts.length) return '';
    var show = parts.slice(0, 4);
    return '手填/原得分与识别结果不一致：' + show.join('；') +
      (parts.length > show.length ? ' 等共 ' + parts.length + ' 项' : '') + '，已按识别结果更新得分';
  }
  /* 比较导入前后的条文状态：只收集“原来非空、导入后变了/被清空”的项，新增空格不算冲突 */
  function impDiffStates(snaps) {
    var out = [];
    Object.keys(snaps || {}).forEach(function (id) {
      var a = snaps[id] || {}, b = __app.cs(id) || {}, labels = impFieldLabels(id);
      var ea = a.ev || {}, eb = b.ev || {}, ks = {};
      Object.keys(ea).forEach(function (k) { ks[k] = 1; });
      Object.keys(eb).forEach(function (k) { ks[k] = 1; });
      Object.keys(ks).forEach(function (k) {
        var va = ea[k], vb = eb[k];
        if (impBlankVal(va)) return;
        if (impFmtVal(va) === impFmtVal(vb)) return;
        out.push({
          id: id, field: impFieldLabel(id, k, labels),
          oldV: impFmtVal(va),
          newV: impBlankVal(vb) ? '（清空）' : (vb === false ? '（取消勾选）' : impFmtVal(vb))
        });
      });
      var ia = a.ins || {}, ib = b.ins || {}, iks = {};
      Object.keys(ia).forEach(function (k) { iks[k] = 1; });
      Object.keys(ib).forEach(function (k) { iks[k] = 1; });
      Object.keys(iks).forEach(function (k) {
        var va = ia[k], vb = ib[k];
        if (impBlankVal(va)) return;
        if (JSON.stringify(va) === JSON.stringify(vb)) return;
        out.push({
          id: id, field: '表格勾选 / 新增行（第 ' + (+k + 1) + ' 表）',
          oldV: impFmtVal(va),
          newV: impBlankVal(vb) ? '（清空）' : impFmtVal(vb)
        });
      });
      var sa = a.s || [], sb = b.s || [], nS = Math.max(sa.length, sb.length);
      for (var i = 0; i < nS; i++) {
        if (impBlankVal(sa[i])) continue;
        if (impFmtVal(sa[i]) === impFmtVal(sb[i])) continue;
        out.push({
          id: id, field: '第 ' + (i + 1) + ' 款得分',
          oldV: impFmtVal(sa[i]),
          newV: impBlankVal(sb[i]) ? '（清空）' : impFmtVal(sb[i])
        });
      }
      if (!impBlankVal(a.q) && impFmtVal(a.q) !== impFmtVal(b.q)) {
        out.push({ id: id, field: '手选得分', oldV: impFmtVal(a.q), newV: impBlankVal(b.q) ? '（清空）' : impFmtVal(b.q) });
      }
      if (a.v && a.v !== b.v) {
        var ctlTxt = function (x) { return x === 'y' ? '达标' : x === 'n' ? '不达标' : '待确认'; };
        out.push({ id: id, field: '控制项判定', oldV: ctlTxt(a.v), newV: ctlTxt(b.v) });
      }
      [['tb724', '已增加的负荷表'], ['tb728', '已增加的能耗表']].forEach(function (p) {
        var va = a[p[0]] || [], vb = b[p[0]] || [];
        if (!va.length) return;
        if (JSON.stringify(va) === JSON.stringify(vb)) return;
        out.push({ id: id, field: p[1], oldV: '共 ' + va.length + ' 张', newV: vb.length ? '共 ' + vb.length + ' 张' : '（清空）' });
      });
    });
    return out;
  }
  /* 预演一次导入并立即还原：返回真正会覆盖/清空已有值的地方 */
  function impDryConflicts(id, text, name, meta, ctx) {
    var ids = __app.recLinkIds(id), snaps = impSnapStates(ids);
    var dry = impCopyCtx(ctx);
    dry.dryRun = true;
    dry.quiet = true;
    var diffs;
    try {
      __app.applyClauseImportRaw(id, text, name, meta, dry);
      diffs = impDiffStates(snaps);
    } finally {
      impRestoreStates(snaps);
    }
    return diffs;
  }
  function impKeepMergeState(oldSt, postSt) {
    var out = impDeepClone(oldSt) || {};
    var a = oldSt || {}, b = postSt || {};
    out.ev = out.ev || {};
    var ea = out.ev, eb = b.ev || {};
    Object.keys(eb).forEach(function (k) {
      if (impBlankVal(eb[k])) return;
      if (impBlankVal(ea[k])) ea[k] = impDeepClone(eb[k]);
    });
    /* 表格行只在原来整张表为空时接收；已有表保留原行，避免把人工改过的行冲掉 */
    if (b.ins) {
      out.ins = out.ins || {};
      Object.keys(b.ins).forEach(function (k) {
        if (impBlankVal(out.ins[k]) && !impBlankVal(b.ins[k])) out.ins[k] = impDeepClone(b.ins[k]);
      });
    }
    if (b.s) {
      out.s = Array.isArray(out.s) ? out.s : [];
      for (var i = 0; i < b.s.length; i++) {
        if (impBlankVal(out.s[i]) && !impBlankVal(b.s[i])) out.s[i] = b.s[i];
      }
    }
    if (impBlankVal(a.q) && !impBlankVal(b.q)) out.q = b.q;
    if (impBlankVal(a.ql) && !impBlankVal(b.ql)) out.ql = b.ql;
    if (!a.v && b.v) out.v = b.v;
    ['tb724', 'tb728'].forEach(function (k) {
      if ((!a[k] || !a[k].length) && b[k] && b[k].length) out[k] = impDeepClone(b[k]);
    });
    return out;
  }
  function impCountAdds(oldSnaps, newSnaps) {
    var n = 0;
    Object.keys(newSnaps || {}).forEach(function (id) {
      var a = (oldSnaps && oldSnaps[id]) || {}, b = newSnaps[id] || {};
      var ea = a.ev || {}, eb = b.ev || {};
      Object.keys(eb).forEach(function (k) {
        if (impBlankVal(ea[k]) && !impBlankVal(eb[k])) n++;
      });
      var ia = a.ins || {}, ib = b.ins || {};
      Object.keys(ib).forEach(function (k) {
        if (impBlankVal(ia[k]) && !impBlankVal(ib[k])) n++;
      });
      var sa = a.s || [], sb = b.s || [];
      for (var i = 0; i < sb.length; i++) {
        if (impBlankVal(sa[i]) && !impBlankVal(sb[i])) n++;
      }
      if (impBlankVal(a.q) && !impBlankVal(b.q)) n++;
      if (impBlankVal(a.ql) && !impBlankVal(b.ql)) n++;
      if (!a.v && b.v) n++;
      ['tb724', 'tb728'].forEach(function (k) {
        if ((!a[k] || !a[k].length) && b[k] && b[k].length) n++;
      });
    });
    return n;
  }
  function impAskConflict(opts) {
    return new Promise(function (resolve) {
      var o = impCopyCtx(opts || {});
      var still = o.stillValid;
      delete o.stillValid;
      o.onChoice = function (mode) {
        if (mode !== 'cancel' && typeof still === 'function' && !still()) resolve('cancel');
        else resolve(mode);
      };
      showImpConflict(o);
    });
  }
  var IMP_CONFLICT = null;
  function showImpConflict(opts) {
    var root = document.getElementById('impConflict');
    var verb = (opts && opts.verb) || '导入';
    if (!root) {
      var yes = typeof window.confirm === 'function' && window.confirm('识别会覆盖已有内容，是否只填空格并保留原值？');
      if (opts && opts.onChoice) opts.onChoice(yes ? 'keep' : 'cancel');
      return;
    }
    IMP_CONFLICT = opts || {};
    var diffs = IMP_CONFLICT.diffs || [];
    var ids = __app.recLinkIds(IMP_CONFLICT.id || '');
    document.getElementById('cfTitle').textContent = '识别会覆盖已有内容' + (IMP_CONFLICT.manual ? '（含人工修改）' : '');
    document.getElementById('cfSum').textContent = '《' + (IMP_CONFLICT.name || '文件') + '》 · ' + diffs.length + ' 项';
    var MAX = 30, rows = diffs.slice(0, MAX).map(function (d) {
      return '<tr><td class="cf-cl">' + __app.esc(d.id) + '</td><td>' + __app.esc(d.field) + '</td>' +
        '<td class="cf-old">' + __app.esc(d.oldV || '（空）') + '</td><td class="cf-new">' + __app.esc(d.newV || '（空）') + '</td></tr>';
    }).join('');
    if (diffs.length > MAX) {
      rows += '<tr><td colspan="4" class="cf-more">还有 ' + (diffs.length - MAX) + ' 项冲突未展开</td></tr>';
    }
    var lead = IMP_CONFLICT.manual
      ? '条文 <b>' + __app.esc(ids.join('、')) + '</b> 在识别后被人工修改过，本次' + verb + '会改写或清空下面这些已有内容：'
      : '条文 <b>' + __app.esc(ids.join('、')) + '</b> 已有填写内容，本次' + verb + '会改写或清空下面这些内容：';
    document.getElementById('cfBody').innerHTML =
      '<div class="cf-lead">' + lead + '</div>' +
      '<table class="tbl cf-tbl"><thead><tr><th>条文</th><th>字段</th><th>原值（已填/人工修改）</th><th>识别值</th></tr></thead><tbody>' +
      rows + '</tbody></table>' +
      '<div class="ipv-warn"><b>怎么选：</b>「只填空格」会保留原值，只补充当前为空的字段；「覆盖并' + verb + '」会用识别结果替换上表内容。取消则不改动报告。</div>';
    var overBtn = document.getElementById('cfOverwrite');
    if (overBtn) overBtn.textContent = '覆盖并' + verb;
    document.getElementById('cfTip').textContent = '默认建议保留原值；只有确认新识别结果更准确时才覆盖。';
    root.hidden = false;
    setTimeout(function () {
      var b = document.getElementById('cfKeep');
      if (b) { try { b.focus(); } catch (e) { } }
    }, 30);
  }
  function closeImpConflict(mode) {
    var cb = IMP_CONFLICT && IMP_CONFLICT.onChoice;
    IMP_CONFLICT = null;
    var root = document.getElementById('impConflict');
    if (root) root.hidden = true;
    if (cb) cb(mode);
  }
  function impApplyGuarded(id, text, name, meta, ctx, after, opts) {
    var diffs = impDryConflicts(id, text, name, meta, ctx);
    function finish(mode) {
      if (opts && opts.sameDoc && !opts.sameDoc()) {
        __app.toast('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别');
        return;
      }
      if (mode === 'cancel') {
        __app.toast('已取消识别导入，未修改报告');
        if (after) after(null, mode);
        return;
      }
      var useCtx = impCopyCtx(ctx);
      delete useCtx.dryRun;
      if (mode === 'keep') {
        useCtx.replace = false;
        useCtx.fillEmpty = true;
      }
      var res = __app.applyClauseImport(id, text, name, meta, useCtx);
      if (mode === 'keep') __app.toast('已保留原值，只填入空格，请核对');
      if (after) after(res, mode);
    }
    if (!diffs.length) { finish('overwrite'); return; }
    var manual = false;
    __app.recLinkIds(id).forEach(function (sid) { if (clauseManuallyEdited(sid)) manual = true; });
    showImpConflict({ id: id, name: name || '文件', diffs: diffs, manual: manual, onChoice: finish });
  }

  function importFile(id, filePath, scope) {
    if (!(window.GBApi && (window.GBApi.readDoc || window.GBApi.pickDoc))) {
      __app.toast('浏览器版不支持本地识别，请用桌面版'); return;
    }
    scope = scope || '';
    var myDoc = __app.DOCS[__app.ACTIVE] || null;
    var sameDoc = function () { return (__app.DOCS[__app.ACTIVE] || null) === myDoc; };
    __app.toast('正在本机识别，请稍候…');
    var readOpts = __app.curReadOpts();
    var pr = filePath ? window.GBApi.readDoc(filePath, readOpts) : window.GBApi.pickDoc(readOpts);
    pr.then(function (r) {
      if (!sameDoc()) { __app.toast('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别'); return; }
      if (!r || !r.ok) { if (r && r.error) __app.toast(r.error); return; }
      if (r.warnings && r.warnings.length) {
        try { console.warn('[识别提示] ' + r.warnings.join('；')); } catch (e) { }
        try { __app.aiLog('⚠ ' + r.warnings.join('；'), 'err'); } catch (e) { }
      }
      /* 7.2.4 负荷表：每个文件对应一栋楼，自动找空表或新增表，不覆盖已有表。 */
      if (id === '7.2.4' && scope === 'load') {
        var beforeL = __app.recSnapBefore(['7.2.4']), scLBefore = scoreSnapStates(['7.2.4']);
        var oneL = __app.t724LoadOne(r.text || '', r.name || '');
        if (oneL.dup) {
          __app.toast('《' + (r.name || '文件') + '》已经导入过' + (oneL.old && oneL.old.gid ? '（' + (oneL.old.gid === 'main' ? '主负荷表' : '新增负荷表') + '）' : '') + '，内容没变，已跳过');
          return;
        }
        if (!oneL.gid) {
          __app.toast('《' + (r.name || '文件') + '》没识别到供暖空调全年计算负荷，未写入');
          return;
        }
        var stL = __app.cs('7.2.4');
        var minLAll = __app.t724RescoreLoad(stL);
        __app.recSnapAfter(['7.2.4'], beforeL);
        var scoreAlertL = scoreAlertText(scLBefore, ['7.2.4']);
        __app.recProvAdd(['7.2.4'], beforeL, {
          name: r.name || '文件', text: r.text || '', meta: r, evi: oneL.evi || null,
          done: (oneL.res && oneL.res.done) || [], fails: (oneL.res && oneL.res.fails) || [], count: oneL.n || 0
        });
        __app.LASTIMP = { id: id, name: r.name || '文件', n: oneL.n, miss: [], skipped: [], side: '', scoreAlert: scoreAlertL || '',
          note: '本次只写供暖空调全年计算负荷表（' + (oneL.gid === 'main' ? '主表' : '新增表') + '），已增加的表保留；围护结构热工表未动' +
            (minLAll != null ? '；综合全部负荷表最低降低幅度 ' + __app.t726Fmt(minLAll, 1) + '%，对应第 2 款 ' + __app.t724ScoreFromRate(minLAll) + ' 分' : ''),
          appendOnly: false };
        __app.save(); __app.renderClauseIfCurrent(id); __app.refreshTopNav();
        __app.toast('已把《' + (r.name || '文件') + '》写入' + (oneL.gid === 'main' ? '主负荷表' : '新增负荷表') + '，原有负荷表未覆盖，请核对' +
          (scoreAlertL ? '；得分提醒：' + scoreAlertL : ''));
        return;
      }
      /* 7.2.8 建筑能耗表：一份文件一张表，表满了自动加表，已有表不覆盖 */
      if (id === '7.2.8') {
        var before8 = __app.recSnapBefore(['7.2.8']), sc8Before = scoreSnapStates(['7.2.8']);
        var one8 = __app.t728One(r.text || '', r.name || '');
        if (one8.dup) {
          __app.toast('《' + (r.name || '文件') + '》已经导入过' + (one8.old && one8.old.gid ? '（' + (one8.old.gid === 'main' ? '主表' : '新增表') + '）' : '') + '，内容没变，已跳过');
          return;
        }
        if (!one8.gid) {
          __app.toast('《' + (r.name || '文件') + '》没识别到建筑能耗表（供暖空调 / 照明 / 单位面积全年总能耗），未写入');
          return;
        }
        var st8s = __app.cs('7.2.8'), sc8s = '';
        var min8All = __app.t728Rescore(st8s);
        __app.recSnapAfter(['7.2.8'], before8);
        var scoreAlert8 = scoreAlertText(sc8Before, ['7.2.8']);
        __app.recProvAdd(['7.2.8'], before8, {
          name: r.name || '文件', text: r.text || '', meta: r, evi: one8.evi || null,
          done: (one8.res && one8.res.done) || [], fails: (one8.res && one8.res.fails) || [], count: one8.n || 0
        });
        if (min8All != null) {
          sc8s = '，综合全部能耗表最低降低幅度 ' + __app.t726Fmt(min8All, 1) + '%（对应第 1 款 ' + __app.t728ScoreFromRate(min8All) + ' 分）';
        }
        __app.LASTIMP = { id: id, name: r.name || '文件', n: one8.n, miss: [], skipped: [], side: '', scoreAlert: scoreAlert8 || '',
          note: '本次只写建筑能耗表（' + (one8.gid === 'main' ? '主表' : '新增表') + '），一份文件一张表，已增加的表保留；以上各表互不覆盖' +
            (min8All != null ? '；综合全部能耗表最低降低幅度 ' + __app.t726Fmt(min8All, 1) + '%' : ''),
          appendOnly: false };
        __app.save(); __app.renderClauseIfCurrent(id); __app.refreshTopNav();
        __app.toast('已把《' + (r.name || '文件') + '》写入' + (one8.gid === 'main' ? '主能耗表' : '新增能耗表') + sc8s + '，请核对' +
          (scoreAlert8 ? '；得分提醒：' + scoreAlert8 : ''));
        return;
      }
      var colImp = 5, hash = __app.textHash(__app.normDocText(r.text || ''));
      var colIds = [];
      if (id === '7.2.6') {
        var st726d = __app.cs('7.2.6');
        if (st726d && st726d.imp726 && st726d.imp726[hash]) {
          __app.toast('《' + (r.name || '文件') + '》已经导入过 7.2.6，内容没变，已跳过');
          return;
        }
      }
      /* 7.2.4 的供暖空调负荷表不分Ⅰ/Ⅱ/Ⅲ列，直接整表替换；
         围护结构热工表仍按文件顺序落列。7.1.1 只按自己的列标记，不再联动 7.2.4。 */
      var needCol = (__app.IMP_COL[id] && !(id === '7.2.4' && scope === 'load')) || id === '7.1.1';
      if (needCol) {
        colIds = [id];
        /* 同一份文件（内容一样）已经进过某一列，就别再往后填一列 */
        var dcol = __app.dupCol(id, hash);
        if (dcol) {
          __app.toast('《' + (r.name || '文件') + '》已经导入过（类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][dcol - 5] + '），内容没变，已跳过');
          return;
        }
        colImp = __app.nextImpCol(id);
        if (!colImp) { __app.toast('类型Ⅰ/Ⅱ/Ⅲ 三列都已填满，请先在表格里清空一列再导入'); return; }
      }
      impApplyGuarded(id, r.text || '', r.name || '', r, { replace: true, col: colImp, scope: scope }, function (res, mode) {
        if (mode === 'cancel' || !res) return;
        if (colIds.length && mode !== 'keep') { __app.markImpCol(colIds, colImp, r.name || '', hash); __app.save(); }
      }, { sameDoc: sameDoc });
    }).catch(function (err) { __app.toast('识别失败：' + ((err && err.message) || err)); });
  }
    return {
      aiClauseManual: aiClauseManual, aiDirectApplyGuarded: aiDirectApplyGuarded, aiApplyTextScopeGuarded: aiApplyTextScopeGuarded, applyAiTextGuarded: applyAiTextGuarded, impApplyGuardedAsync: impApplyGuardedAsync, aiAutoLocalGuarded: aiAutoLocalGuarded,
      aiApplyModelItems: aiApplyModelItems, aiHitsMerge: aiHitsMerge, aiChunkText: aiChunkText, AI_RULES: AI_RULES, aiClauseList: aiClauseList, AI_SPEC: AI_SPEC,
      aiSpecText: aiSpecText, aiGuess: aiGuess, aiAutoLocal: aiAutoLocal, aiDoneMap: aiDoneMap, aiSupplementTouched: aiSupplementTouched, aiVisionOK: aiVisionOK,
      aiModelChars: aiModelChars, aiExcerpt: aiExcerpt, aiPromptFocus: aiPromptFocus, aiPdfPageTexts: aiPdfPageTexts, aiPickVisionPages: aiPickVisionPages, aiPrompt: aiPrompt,
      aiParseJson: aiParseJson, aiCancelRead: aiCancelRead, aiRun: aiRun, aiExtractChunk: aiExtractChunk, aiSleep: aiSleep, aiExtractChunkRetry: aiExtractChunkRetry,
      aiExtractVision: aiExtractVision, aiExtractVisionRetry: aiExtractVisionRetry, aiProcessFiles: aiProcessFiles, impDeepClone: impDeepClone, impCopyCtx: impCopyCtx, impSnapStates: impSnapStates,
      impRestoreStates: impRestoreStates, impBlankVal: impBlankVal, impFmtVal: impFmtVal, impFieldLabels: impFieldLabels, impFieldLabel: impFieldLabel, clauseManuallyEdited: clauseManuallyEdited,
      scoreSnapStates: scoreSnapStates, scoreSlotName: scoreSlotName, scoreAlertText: scoreAlertText, impDiffStates: impDiffStates, impDryConflicts: impDryConflicts, impKeepMergeState: impKeepMergeState,
      impCountAdds: impCountAdds, impAskConflict: impAskConflict, IMP_CONFLICT: IMP_CONFLICT, showImpConflict: showImpConflict, closeImpConflict: closeImpConflict, impApplyGuarded: impApplyGuarded,
      importFile: importFile
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
