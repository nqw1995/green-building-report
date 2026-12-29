/* GB/T 50878-2013 本地识别规则（离线正则）：
   只做能从设计说明/计算书/检测报告中明确读到的字段与数值，不臆测得分；无法判断的条文保留人工选择。 */
(function (root) {
  'use strict';
  var STD_ID = 'gb50878-2013';

  function clean(s) { return String(s || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' '); }
  function pctNearInfo(text, keys) {
    var s = String(text || '');
    for (var i = 0; i < keys.length; i++) {
      var re = new RegExp(keys[i] + '[^。；\\n]{0,40}?(\\d+(?:\\.\\d+)?)\\s*%', 'g'), m;
      while ((m = re.exec(s)) !== null) {
        var v = parseFloat(m[1]);
        if (isFinite(v) && v >= 0 && v <= 100) {
          var neg = /(?:不足|低于|未达到|未达|小于|少于|不到|未满足)\s*$/.test(m[0].slice(0, m[0].lastIndexOf(m[1])));
          return { v: v, neg: neg };
        }
      }
    }
    return null;
  }
  function pctNear(text, keys, span) {
    var info = pctNearInfo(text, keys);
    return info ? info.v : null;
  }
  /* 百分号位于前后两个关键词之间的常见写法，如“生产用水 100% 采用非传统水源”“绿化用水 50% 采用非传统水源” */
  function pctBetweenInfo(text, heads, tail, span) {
    var s = String(text || ''), maxAfter = span || 20;
    for (var i = 0; i < heads.length; i++) {
      var re = new RegExp('(?:' + heads[i] + ')[^。；\\n]{0,20}?(\\d+(?:\\.\\d+)?)\\s*%[^。；\\n]{0,' + maxAfter + '}?(?:' + tail + ')', 'g'), m;
      while ((m = re.exec(s)) !== null) {
        var v = parseFloat(m[1]);
        if (isFinite(v) && v >= 0 && v <= 100) {
          var neg = /(?:不足|低于|未达到|未达|小于|少于|不到|未满足)\s*$/.test(m[0].slice(0, m[0].lastIndexOf(m[1])));
          return { v: v, neg: neg };
        }
      }
    }
    return null;
  }
  /* 4.4.6 植物种类：优先取“成活率”所在句及紧邻绿化句；规划设计阶段若未提“成活率”，
     则仅在单句内明确出现“复层绿化”且同时包含乔木/灌木/草地（坪）等三类植物（且无否定词）时识别，避免跨句凑词误加分 */
  function plantContext(text) {
    var parts = String(text || '').split(/[。；;！？!?\n]+/), out = [];
    for (var i = 0; i < parts.length; i++) {
      if (!/成活率/.test(parts[i])) continue;
      out.push(parts[i]);
      [i - 1, i + 1].forEach(function (j) {
        if (j < 0 || j >= parts.length) return;
        var p = parts[j];
        if (/(?:绿化|复层)/.test(p) && /(?:乔木|灌木|草地|草坪|复层)/.test(p)) out.push(p);
      });
    }
    return out.join('\n');
  }
  function designMultiLayerMatch(text) {
    var parts = String(text || '').split(/[。；;！？!?\n]+/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!/复层/.test(p)) continue;
      if (/(?:未|不|没有|无|并非|未能)[^。；;！？!?\n]{0,8}(?:采用|设置|形成|进行)?[^。；;！？!?\n]{0,6}复层/.test(p)) continue;
      var hasTree = /乔木/.test(p), hasShrub = /灌木/.test(p), hasGrass = /草地|草坪|地被/.test(p);
      if (hasTree && hasShrub && hasGrass) return p.trim();
    }
    return '';
  }
  function extractProject(text) {
    var out = {}, s = String(text || '');
    function grab(labels) {
      for (var i = 0; i < labels.length; i++) {
        var re = new RegExp('(?:' + labels[i] + ')\\s*[:：]\\s*([^\\n\\r]{2,60})', 'g'), m;
        while ((m = re.exec(s)) !== null) {
          var v = clean(m[1]).trim().replace(/[，,；;。].*$/, '').trim();
          if (v && v.length >= 2 && !/^(单击|请|无|待填)/.test(v)) return v;
        }
      }
      return '';
    }
    out.name = grab(['项目名称', '工程名称']);
    out.builder = grab(['建设单位', '申报单位', '建设业主']);
    out.partner = grab(['参与单位', '设计单位', '咨询单位']);
    Object.keys(out).forEach(function (k) { if (!out[k]) delete out[k]; });
    return out;
  }

  /* 返回 { project, updates: { 'id': { ev?, score?, na?, src? } }, notes: [] }
     updates 仅在文本里出现明确指标或结论时给出；score 为建议分，调用方按“只填空格”决定是否落位。 */
  function recognize(text, data) {
    var s = clean(text), res = { project: extractProject(s), updates: {}, notes: [] };
    if (!s || s.length < 8) return res;
    function put(id, up) {
      if (!data || !data.clauses || !data.clauses.some(function (c) { return c.id === id; })) return;
      res.updates[id] = up;
    }
    /* 4.4.6 绿植种类与成活率：规划设计阶段重点核查复层绿化（乔/灌/草）及适应性，不强制要求“成活率”；
       若文件同时给出成活率则一并校验（≥90% 达标，<90% 不得分）；草地/草坪/地被合并为一类避免重复计数；跨句凑词仍不自动给分 */
    var live = pctNear(s, ['成活率']);
    if (live !== null) {
      var plantText = plantContext(s);
      var has3Kinds = /乔木/.test(plantText) && /灌木/.test(plantText) && /草地|草坪|地被/.test(plantText);
      var up = { ev: '本地识别：绿植成活率约 ' + live + '%' + (has3Kinds ? '，采用乔木/灌木/草地等复层绿化。' : '。') + '（依据文件原文，请对照标准核实胸径、种类与生产环境要求）', src: 'local-446' };
      if (has3Kinds) up.score = live >= 90 ? 0.5 : 0;
      put('4.4.6', up);
    } else {
      var ml = designMultiLayerMatch(s);
      if (ml) {
        put('4.4.6', {
          ev: '本地识别：场地绿化采用乔木、灌木、草地/地被等复层绿化（设计阶段依据景观说明，请核实乡土/适生植物及胸径要求）。',
          score: 0.5,
          src: 'local-446'
        });
      }
    }
    /* 6.3.6 生产用水采用非传统水源比例（≥30% 得 0.4，全部非传统水源得 0.6）
       限定按生产用水所在句判定肯定/否定，排除“不足/低于30%”及跨句景观用水否定误杀 */
    var ntInfo = pctNearInfo(s, ['生产用水[^。；\\n]{0,20}非传统水源', '非传统水源[^。；\\n]{0,20}生产用水']);
    if (!ntInfo) ntInfo = pctBetweenInfo(s, ['生产用水'], '非传统水源', 20);
    var nt = ntInfo ? ntInfo.v : null, ntNeg = !!(ntInfo && ntInfo.neg);
    var allNt = false, negAllNt = false;
    s.split(/[。；;\n]+/).forEach(function (sent) {
      if (!/生产用水/.test(sent) || !/非传统/.test(sent)) return;
      if (/(?:生产用水|非传统水源)[^。；\n]{0,16}(?:未|不|并非|并未|没有|未能|无法|不能|尚未)[^。；\n]{0,10}(?:全部|完全|采用|使用|100\s*%)/.test(sent) ||
        /(?:未|不|并非|并未|没有|未能|无法|不能|尚未)[^。；\n]{0,8}(?:全部|完全)\s*(?:采用|使用|为)?[^。；\n]{0,8}非传统水源/.test(sent)) {
        negAllNt = true;
      } else if (/生产用水[^。；\n]{0,12}(?:全部|100%)\s*(?:采用|使用|为)?\s*非传统水源/.test(sent)) {
        allNt = true;
      }
    });
    if (negAllNt) allNt = false;
    if (nt !== null && nt >= 100 && !ntNeg && !negAllNt) allNt = true;
    if (allNt && nt === null) nt = 100;
    if (nt !== null && /非传统/.test(s)) {
      var sc636 = ntNeg ? 0 : (allNt ? 0.6 : (nt >= 30 ? 0.4 : 0));
      put('6.3.6', { ev: '本地识别：生产用水采用非传统水源比例' + (ntNeg ? '不足/低于 ' : '约 ') + (allNt && !ntNeg ? '100' : nt) + '%。', score: sc636, src: 'local-636' });
    }
    /* 6.3.7 景观/绿化/冲洗等杂用水非传统水源利用率（≥50% 得 0.8）
       只认带景观/绿化/杂用水等上下文的比例，排除“低于/不足50%”等否定表述 */
    var nt7Info = pctNearInfo(s, ['(?:景观|绿化|冲洗|清扫|浇洒|杂用水)[^。；\\n]{0,20}非传统水源', '非传统水源[^。；\\n]{0,12}(?:用于|供|作为)[^。；\\n]{0,10}(?:景观|绿化|冲洗|清扫|浇洒|杂用水)']);
    if (!nt7Info) nt7Info = pctBetweenInfo(s, ['(?:景观|绿化|冲洗|清扫|浇洒|杂用水)(?:用水)?'], '非传统水源', 20);
    if (nt7Info) {
      var sc637 = nt7Info.neg ? 0 : (nt7Info.v >= 50 ? 0.8 : 0);
      put('6.3.7', { ev: '本地识别：景观、绿化及冲洗等用水非传统水源利用率' + (nt7Info.neg ? '不足/低于 ' : '约 ') + nt7Info.v + '%。', score: sc637, src: 'local-637' });
    }
    /* 8.1.1 环境影响报告书（表）获得批准：要求“环评报告”与“获批复/批准”在同一分句内，
       并排除未批复/尚未取得批复/待批准/报批等否定或未完成说法，避免全文跨段 && 误拼 */
    var eiaOk = s.split(/[。；;，,\n]/).some(function (seg) {
      if (!/环境影响报告(?:书|表)/.test(seg)) return false;
      if (/(?:未|尚未|没有|无|不|并非|未能|待|等待|正在|还在|拟|申请)[^。；;，,\n]{0,20}(?:批复|批准|审批|通过|取得|获得)/.test(seg)) return false;
      return /(?:已|已经|获得|取得|通过|获|完成|同意|准予)[^。；;，,\n]{0,12}(?:批复|批准)/.test(seg) ||
        /(?:批复|批准)[^。；;，,\n]{0,8}环境影响报告(?:书|表)/.test(seg);
    });
    if (eiaOk) {
      put('8.1.1', { ev: '本地识别：文件提到环境影响报告书（表）已获批复/批准，请核对批复文号与原件。', score: 0.6, src: 'local-811' });
    }
    /* 8.3.1 厂界环境噪声达标：要求“厂界噪声”与达标结论在同一分句或紧邻的“均符合/监测结果…”分句内；
       先剔除“未超标/无不符合”等否定表述，再判负向词，避免全文跨段 && 误拼 */
    var noiseOk = s.split(/[。；;\n]/).some(function (sentence) {
      var sentenceClean = sentence.replace(/(?:未|无|没有|不)(?:出现|存在)?(?:超标|不符合|不合格)/g, '');
      if (/(?:超标|不符合|不合格|未达标|不达标|未达到|不满足|高于限值)/.test(sentenceClean)) return false;
      var parts = sentence.split(/[，,]/);
      for (var pi = 0; pi < parts.length; pi++) {
        var seg = parts[pi];
        if (!/厂界(?:环境)?噪声/.test(seg)) continue;
        var joined = seg;
        if (pi + 1 < parts.length && /^(?:均|均能|全部|监测结果|检测结果|检测|噪声|厂界|各项)/.test(String(parts[pi + 1]).trim())) joined += '，' + parts[pi + 1];
        var cleaned = joined.replace(/(?:未|无|没有|不)(?:出现|存在)?(?:超标|不符合|不合格)/g, '');
        if (/(?:超标|不符合|不合格|未达标|不达标|未达到|不满足|高于限值)/.test(cleaned)) continue;
        if (/厂界(?:环境)?噪声[^。；;\n]{0,50}(?:达标|符合|合格|满足)|(?:达标|符合|合格|满足)[^。；;\n]{0,30}厂界(?:环境)?噪声/.test(cleaned)) return true;
      }
      return false;
    });
    if (noiseOk) {
      put('8.3.1', { ev: '本地识别：文件提到厂界环境噪声达标/符合标准，请核对检测报告结论与 GB 12348 限值。', score: 1.1, src: 'local-831' });
    }
    /* 绿地和透水指标只留作评价要点依据，不自动判分（限值需按项目所在地与地层条件判定） */
    var green = pctNear(s, ['绿地率']);
    if (green !== null) put('4.4.5', { ev: '本地识别：绿地率约 ' + green + '%，请对照 GB 50137 及项目所在地绿地率规定确认后选择得分。', src: 'local-445' });
    if (/透水地面/.test(s)) {
      var perm = pctNear(s, ['透水(?:地面)?(?:面积)?[^。；\\n]{0,20}?(?:占|大于|≥)?[^。；\\n]{0,16}']);
      if (perm !== null) put('4.4.4', { ev: '本地识别：透水地面面积比例约 ' + perm + '%，请结合透水地层条件与第 1～3 款要求核对后选择得分。', src: 'local-444' });
    }
    return res;
  }

  /* 把一次识别结果写入状态；opts.overwrite=false 时只填空格，不覆盖人工已有内容。
     自动来源按字段记录在 __autoEv / __autoScore：再次识别只刷新上次自动填的字段，
     不因为同一条补过 score 就把人工写的 ev 也标成自动内容。 */
  function apply(updates, state, opts) {
    var overwrite = !!(opts && opts.overwrite), changed = [], skipped = [];
    if (!state || !updates) return { changed: changed, skipped: skipped };
    Object.keys(updates).forEach(function (id) {
      var u = updates[id] || {}, st = state.c[id] || (state.c[id] = {});
      var hit = false;
      var isAutoEv = !!st.__autoEv, isAutoScore = !!st.__autoScore;
      if (u.ev) {
        if (!String(st.ev || '').trim() || overwrite || isAutoEv) { st.ev = u.ev; st.__autoEv = true; hit = true; }
      }
      if (u.score != null && isFinite(u.score)) {
        var curHas = st.score != null && st.score !== '' && !isAutoScore;
        if (!curHas || overwrite) { st.score = Number(u.score); st.na = false; st.__autoScore = true; hit = true; }
      }
      if (u.na) { if (!st.na || overwrite) { st.na = true; hit = true; } }
      if (hit) { st.src = u.src || 'local'; changed.push(id); } else skipped.push(id);
    });
    return { changed: changed, skipped: skipped };
  }

  var api = { STD_ID: STD_ID, extractProject: extractProject, recognize: recognize, apply: apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBIndRules = api;
})(typeof window !== 'undefined' ? window : globalThis);