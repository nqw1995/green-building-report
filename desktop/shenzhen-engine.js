'use strict';
/* 深圳市建设工程项目绿色专篇（民用建筑·设计阶段）模板填充。
   只处理：五（一）自评表、五（二）基本规定、五（三）绿色建筑设计技术措施；项目概况 1～9 项保持模板原样空白。
   三/四 建筑节能、五（四）增量投资、六 装配式、七 超低能耗原样保留。 */

const fs = require('fs');
const JSZip = require('./lib/jszip.min.js');
const zipSafe = require('./zip-safe.js');
const { writeFileAtomicSync } = require('./atomic-write.js');

function escXml(s) {
  return String(s == null ? '' : s)
    .replace(/[\r\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function decXml(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function clean(s) {
  return String(s == null ? '' : s).replace(/\r/g, '').replace(/[ \t\u00A0\u3000]+/g, ' ').trim();
}

/* 取一段 XML 内所有 <w:t> 拼成的纯文本 */
function segText(seg) {
  let out = '';
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = re.exec(seg))) out += decXml(m[1]);
  return out;
}

/* 顶层块（段落 / 表格），不把表格内段落拆出来 */
function topBlocks(xml) {
  const blocks = [];
  const re = /<(\/?)w:(p|tbl)(?=[\s/>])[^>]*?(\/?)>/g;
  let m, depth = 0, start = -1, outer = '';
  while ((m = re.exec(xml))) {
    const closing = m[1] === '/', tag = m[2], selfClose = m[3] === '/';
    if (depth === 0) {
      if (closing) continue;
      start = m.index; outer = tag;
      if (selfClose) { blocks.push({ type: tag, start, end: re.lastIndex }); continue; }
      depth = 1;
    } else {
      if (closing) depth--;
      else if (!selfClose) depth++;
      if (depth === 0) blocks.push({ type: outer, start, end: re.lastIndex });
    }
  }
  for (const b of blocks) b.raw = xml.slice(b.start, b.end);
  return blocks;
}

function rebuildBlocks(xml, blocks, transforms) {
  let out = '', pos = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    out += xml.slice(pos, b.start);
    const fn = transforms && transforms[i];
    out += fn ? fn(b.raw) : b.raw;
    pos = b.end;
  }
  out += xml.slice(pos);
  return out;
}

function paraPPr(pRaw) {
  const m = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(pRaw);
  return m ? m[0] : '';
}
function runRPr(runRaw) {
  const m = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(runRaw);
  return m ? m[0] : '';
}
function paraFirstRPr(pRaw) {
  const rm = /<w:r(?=[\s>])[^>]*>[\s\S]*?<\/w:r>/.exec(pRaw);
  if (rm) {
    const r = runRPr(rm[0]);
    if (r) return r;
  }
  const pm = /<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/.exec(pRaw);
  return pm ? pm[1] : '';
}
function textToT(text) {
  const parts = String(text == null ? '' : text).split('\n');
  return parts.map(function (ln) {
    return '<w:t xml:space="preserve">' + escXml(ln) + '</w:t>';
  }).join('<w:br/>');
}
function makeRun(rPr, text) {
  return '<w:r>' + (rPr || '') + textToT(text) + '</w:r>';
}
function setParaText(pRaw, text) {
  const open = (/^<w:p\b[^>]*>/.exec(pRaw) || ['<w:p>'])[0];
  return open + paraPPr(pRaw) + makeRun(paraFirstRPr(pRaw), text) + '</w:p>';
}

function paraRuns(pRaw) {
  const runs = [];
  const re = /<w:r(?=[\s>])[^>]*>[\s\S]*?<\/w:r>/g;
  let m;
  while ((m = re.exec(pRaw))) runs.push({ start: m.index, end: re.lastIndex, raw: m[0], text: segText(m[0]) });
  return runs;
}
function setRunText(runRaw, text) {
  const open = (/^<w:r\b[^>]*>/.exec(runRaw) || ['<w:r>'])[0];
  return open + runRPr(runRaw) + textToT(text) + '</w:r>';
}

/* 找段落里的空白下划线 run（≥2 个空格/下划线），按顺序填值 */
function fillBlankRuns(pRaw, values) {
  const runs = paraRuns(pRaw);
  let idx = 0, mods = [], filled = 0;
  for (const r of runs) {
    const t = r.text;
    /* 支持「___ kwh/」「___m」这种下划线后面紧跟单位的 run；纯空格 run 必须整段都是空白 */
    const bm = /^(_{2,})([\s\S]*)$/.exec(t) ||
      (/^[ \u00A0\u3000]{2,}$/.test(t) ? [t, t, ''] : null);
    if (!bm) continue;
    if (bm[2] && /_{2,}/.test(bm[2])) continue;
    if (idx >= values.length) break;
    const v = values[idx++];
    if (v == null || String(v).trim() === '') continue;
    const repl = String(v).trim() + (bm[2] || '');
    mods.push({ start: r.start, end: r.end, raw: setRunText(r.raw, repl) });
    filled++;
  }
  if (!mods.length) return { raw: pRaw, filled: 0 };
  let out = pRaw;
  for (let i = mods.length - 1; i >= 0; i--) out = out.slice(0, mods[i].start) + mods[i].raw + out.slice(mods[i].end);
  return { raw: out, filled };
}

/* 表格行 / 单元格 */
function rowRanges(tblRaw) {
  const rows = [];
  const re = /<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g;
  let m;
  while ((m = re.exec(tblRaw))) rows.push({ start: m.index, end: re.lastIndex, raw: m[0] });
  return rows;
}
function cellRanges(rowRaw) {
  const cells = [];
  const re = /<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g;
  let m;
  while ((m = re.exec(rowRaw))) cells.push({ start: m.index, end: re.lastIndex, raw: m[0] });
  return cells;
}
function tableGrid(tblRaw) {
  return rowRanges(tblRaw).map(function (r) {
    return cellRanges(r.raw).map(function (c) { return segText(c.raw).replace(/\s+/g, ' ').trim(); });
  });
}
function setCellText(tcRaw, text) {
  const open = (/^<w:tc\b[^>]*>/.exec(tcRaw) || ['<w:tc>'])[0];
  const tcPrM = /<w:tcPr>[\s\S]*?<\/w:tcPr>/.exec(tcRaw);
  const tcPr = tcPrM ? tcPrM[0] : '';
  const pM = /<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/.exec(tcRaw);
  let pPr = '', rPr = '';
  if (pM) {
    pPr = paraPPr(pM[0]);
    rPr = paraFirstRPr(pM[0]);
    if (!rPr) {
      const pm = /<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/.exec(pPr);
      if (pm) rPr = pm[1];
    }
  }
  const p = '<w:p>' + pPr + (text === '' || text == null ? '' : makeRun(rPr, String(text))) + '</w:p>';
  return open + tcPr + p + '</w:tc>';
}
function applyTableEdits(tblRaw, edits) {
  if (!edits || !edits.length) return tblRaw;
  const rows = rowRanges(tblRaw);
  const byRow = {};
  for (const e of edits) {
    if (!rows[e.r]) continue;
    (byRow[e.r] = byRow[e.r] || []).push(e);
  }
  const newRows = {};
  Object.keys(byRow).forEach(function (ri) {
    const row = rows[+ri];
    const cells = cellRanges(row.raw);
    const mods = byRow[ri].filter(function (e) { return cells[e.c]; }).sort(function (a, b) { return b.c - a.c; });
    let rw = row.raw;
    for (const e of mods) {
      const c = cells[e.c];
      rw = rw.slice(0, c.start) + setCellText(c.raw, e.text) + rw.slice(c.end);
    }
    newRows[+ri] = rw;
  });
  let out = tblRaw;
  Object.keys(newRows).map(Number).sort(function (a, b) { return b - a; }).forEach(function (ri) {
    const row = rows[ri];
    out = out.slice(0, row.start) + newRows[ri] + out.slice(row.end);
  });
  return out;
}

/* 证明材料匹配 */
const MAT_RULES = [
  { re: /设计图纸|图纸/, keys: ['图纸', '施工图', '设计图', '总平面', '平面图', '大样图', '详图', '设计文件'] },
  { re: /二次设计/, keys: ['承诺函', '二次设计'] },
  { re: /环评|环境影响/, keys: ['环评', '环境影响'] },
  { re: /土壤氡|氡/, keys: ['土壤氡', '氡浓度', '氡检测', '氡'] },
  { re: /勘察/, keys: ['勘察', '岩土'] },
  { re: /地形图/, keys: ['地形图'] },
  { re: /实验室检验报告|检测报告/, keys: ['实验室', '检验报告', '隔声检测报告', '隔声性能检测报告'] },
  { re: /隔声性能分析报告|隔声分析/, keys: ['隔声性能分析报告', '隔声分析报告', '隔声性能分析', '隔声检测报告', '隔声性能检测报告'] },
  { re: /隔声|声环境/, keys: ['隔声', '声学'] },
  { re: /空气质量|空气污染|预评估/, keys: ['空气质量', '空气污染', '污染物', '预评估'] },
  { re: /节能计算/, keys: ['节能计算', '热工计算', '节能报告', '能耗计算'] },
  { re: /负荷计算/, keys: ['负荷计算'] },
  { re: /能耗模拟|能耗计算/, keys: ['能耗模拟', '能耗计算'] },
  { re: /碳排放/, keys: ['碳排放', '碳排'] },
  { re: /绿色建材/, keys: ['绿色建材', '建材应用'] },
  { re: /概预算|预算清单/, keys: ['概预算', '预算清单', '工程预算'] },
  { re: /用水量/, keys: ['用水量', '生活用水'] },
  { re: /节水器具|水效/, keys: ['节水', '水效'] }
];
function normMat(s) {
  return clean(s).replace(/[（(][^）)]*[）)]/g, '').replace(/[\s，,。；;、:：]/g, '');
}
function matchMaterial(itemText, materials) {
  const item = normMat(itemText);
  if (!item || !materials || !materials.length) return false;
  const mats = materials.map(normMat).filter(Boolean);
  for (const r of MAT_RULES) {
    if (r.re.test(itemText)) {
      return mats.some(function (m) { return r.keys.some(function (k) { return m.indexOf(k) >= 0; }); });
    }
  }
  if (item.length >= 2 && mats.some(function (m) { return m.indexOf(item) >= 0 || (m.length >= 3 && item.indexOf(m) >= 0); })) return true;
  return false;
}
function tickProofPara(pRaw, materials) {
  const full = segText(pRaw);
  if (full.indexOf('□') < 0 || !materials || !materials.length) return { raw: pRaw, ticks: 0 };
  /* 实际提交材料中若带「设计图纸（图名 图号）」，勾选时把括号里的占位说明替换成实际图名/图号 */
  const details = {};
  materials.forEach(function (m) {
    const s = clean(m);
    const mm = /^(.+?)[（(](.+)[）)]$/.exec(s);
    if (!mm) return;
    const base = normMat(mm[1]);
    if (base && details[base] == null) details[base] = s;
  });
  let ticks = 0;
  const nt = full.replace(/□([^□\n]+)/g, function (m, chunk) {
    const sm = /([；;。.\s]+)$/.exec(chunk);
    const suffix = sm ? sm[1] : '';
    const label = sm ? chunk.slice(0, chunk.length - suffix.length) : chunk;
    if (matchMaterial(label, materials)) {
      ticks++;
      let outLabel = label;
      const base = normMat(label);
      if (details[base]) outLabel = details[base];
      else if (/设计图纸|设计说明/.test(label)) {
        const dk = Object.keys(details).filter(function (k) { return /设计图纸|设计说明|施工图/.test(k); })[0];
        if (dk) outLabel = details[dk];
      }
      return '☑' + outLabel + suffix;
    }
    return m;
  });
  if (!ticks) return { raw: pRaw, ticks: 0 };
  return { raw: setParaText(pRaw, nt), ticks };
}

function fmtNum(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const n = Number(s);
  if (!isFinite(n)) return s;
  return String(Math.round(n * 100) / 100).replace(/\.0+$/, '');
}
function fmtPct(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  return /%/.test(s) ? s : s + '%';
}
function fmtDb(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  return /[a-zA-Z]/.test(s) ? s : s + 'dB';
}
function fmtGrade(v) {
  return String(v == null ? '' : v).trim().replace(/\s*级$/, '');
}

function detectSelfEval(grid) {
  return grid.length && grid.some(function (r) { return r.join('').indexOf('评分项得分') >= 0; }) &&
    grid[0].join('').indexOf('评价指标') >= 0 && grid[0].join('').indexOf('安全耐久') >= 0;
}
function detectScoreTable(grid) {
  return grid.some(function (r) { return clean(r[0]) === '条文'; }) &&
    grid.some(function (r) { return clean(r[0]) === '得分'; }) &&
    grid.some(function (r) { return clean(r[0]) === '总分'; });
}
function detectPollutantTable(grid) {
  const t = grid.slice(0, 3).map(function (r) { return r.join(' '); }).join(' ');
  return t.indexOf('房间类型（最不利房间）') >= 0 && t.indexOf('标准值≤0.20') >= 0;
}
function clauseIdOf(s) {
  const m = /(\d+\.\d+\.\d+)/.exec(String(s || ''));
  return m ? m[1] : '';
}

function editSelfEvalTable(tblRaw, data) {
  const grid = tableGrid(tblRaw);
  const edits = [];
  const hasData = !!data.hasData;
  const chapters = data.chapters || {};
  const codes = ['4', '5', '6', '7', '8', '9'];
  let rCtl = -1, rEarn = -1, rTotal = -1;
  grid.forEach(function (row, ri) {
    const joined = row.join('');
    if (joined.indexOf('控制项') >= 0) rCtl = ri;
    if (joined.indexOf('评分项得分') >= 0) rEarn = ri;
    if (row.some(function (x) { return clean(x) === '总得分'; })) rTotal = ri;
  });
  if (rCtl >= 0) {
    for (let i = 0; i < 6; i++) {
      const ch = chapters[codes[i]];
      if (!ch) continue;
      if (ch.ctlStatus) edits.push({ r: rCtl, c: 2 + i, text: ch.ctlStatus });
    }
  }
  if (hasData && rEarn >= 0) {
    for (let i = 0; i < 6; i++) {
      const ch = chapters[codes[i]];
      if (ch) edits.push({ r: rEarn, c: 2 + i, text: fmtNum(ch.earned) || '0' });
    }
  }
  if (hasData && rTotal >= 0) {
    const row = grid[rTotal];
    const ci = row.length >= 3 ? 2 : 1;
    edits.push({ r: rTotal, c: ci, text: fmtNum((data.summary || {}).q) || '0' });
  }
  return applyTableEdits(tblRaw, edits);
}

function editScoreTable(tblRaw, data) {
  const grid = tableGrid(tblRaw);
  const edits = [];
  const scores = data.scores || {};
  const chapters = data.chapters || {};
  let header = null;
  grid.forEach(function (row, ri) {
    const first = clean(row[0]);
    if (first === '条文') { header = row.slice(); return; }
    if (first === '得分' && header) {
      for (let c = 1; c < row.length; c++) {
        const h = clean(header[c]);
        if (!h) continue;
        if (h === '总计') {
          let code = '';
          for (let k = 1; k < header.length; k++) {
            const id = clauseIdOf(header[k]);
            if (id) { code = id.split('.')[0]; break; }
          }
          const ch = chapters[code];
          if (ch && ch.filled > 0) edits.push({ r: ri, c: c, text: fmtNum(ch.earned) || '0' });
          continue;
        }
        const id = clauseIdOf(h);
        if (id && scores[id] != null && String(scores[id]).trim() !== '') {
          edits.push({ r: ri, c: c, text: fmtNum(scores[id]) });
        }
      }
      header = null;
    }
  });
  return applyTableEdits(tblRaw, edits);
}

function editPollutantTable(tblRaw, data) {
  const vals = data.pollutantRow || [];
  if (!vals.length || !vals.some(function (x) { return String(x || '').trim(); })) return tblRaw;
  const grid = tableGrid(tblRaw);
  if (!grid.length) return tblRaw;
  const ri = grid.length - 1;
  const edits = [];
  /* pollutantRow 顺序：房间类型、氨、甲醛、苯、TVOC、氡、PM2.5（mg/m³），与模板列顺序一致 */
  const ncol = Math.min(7, grid[ri].length);
  for (let i = 0; i < ncol && i < vals.length; i++) {
    const v = clean(vals[i]);
    if (v) edits.push({ r: ri, c: i, text: v });
  }
  return applyTableEdits(tblRaw, edits);
}

/* 主入口：模板 buffer + 数据 → 输出 buffer */
async function fillBuffer(templateBuf, data) {
  data = data || {};
  const zip = await zipSafe.loadZipSafe(templateBuf, zipSafe.LIMITS.TEMPLATE);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('模板缺少 word/document.xml');
  let xml = await docFile.async('string');
  const blocks = topBlocks(xml);
  const stats = {
    project: 0, basic: 0, basicMeasures: 0, clausesFilled: 0, clauseBlocks: 0,
    proofsTicked: 0, proofParas: 0, selfEval: false, scoreTables: 0, pollutantTable: false, warnings: []
  };
  const B = data.basic || {};
  const S = data.summary || {};
  const clauses = data.clauses || {};
  const basicMeasures = data.basicMeasures || {};
  const chapters = data.chapters || {};

  let section = 'front';
  let curClause = '';
  let curBasic = '';
  const transforms = new Array(blocks.length);

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'tbl') {
      const grid = tableGrid(b.raw);
      if (detectSelfEval(grid)) {
        transforms[i] = function (raw) { stats.selfEval = true; return editSelfEvalTable(raw, data); };
      } else if (detectScoreTable(grid)) {
        transforms[i] = function (raw) { stats.scoreTables++; return editScoreTable(raw, data); };
      } else if (detectPollutantTable(grid)) {
        transforms[i] = function (raw) { stats.pollutantTable = true; return editPollutantTable(raw, data); };
      }
      continue;
    }
    const raw = b.raw;
    const text = segText(raw);
    const t = text.trim();
    if (!t) continue;
    if (t.indexOf('（二）绿色建筑基本规定') >= 0) { section = 'basic'; curBasic = ''; continue; }
    if (t.indexOf('（三）绿色建筑设计技术措施') >= 0) { section = 'clauses'; curClause = ''; continue; }
    if (t.indexOf('（四）绿色建筑增量投资') >= 0) { section = 'other'; continue; }

    /* 五（一）自评表结论句 */
    if (t.indexOf('设计预评价') >= 0 && t.indexOf('总得分') >= 0 && S && S.q != null) {
      let nt = t;
      nt = nt.replace(/总得分\s*分/, '总得分 ' + fmtNum(S.q) + ' 分');
      const hasDeclaredLv = Object.prototype.hasOwnProperty.call(S, 'starLabel') ||
        Object.prototype.hasOwnProperty.call(S, 'level');
      let lv = clean(S.starLabel != null ? S.starLabel : (S.level != null ? S.level : ''));
      if (!lv && !hasDeclaredLv && S.finalStar) lv = ['', '一星级', '二星级', '三星级'][+S.finalStar] || '';
      if (lv === '基本级') nt = nt.replace(/达到设计预评价\s*星级的标准/, '达到设计预评价基本级的标准');
      else if (lv) nt = nt.replace(/设计预评价\s*星级/, '设计预评价' + lv.replace(/星级$/, '') + '星级');
      else nt = nt.replace(/达到设计预评价\s*星级的标准/, '尚未达到设计预评价星级标准');
      if (S.allCtl === false) {
        if (S.ctlN > 0) nt = nt.replace(/本项目的规划设计阶段控制项全部达标/, '本项目的规划设计阶段有 ' + S.ctlN + ' 条控制项不达标');
        else if (S.ctlPending > 0) nt = nt.replace(/本项目的规划设计阶段控制项全部达标/, '本项目的规划设计阶段有 ' + S.ctlPending + ' 条控制项待确认');
      }
      if (nt !== t) { transforms[i] = function () { return setParaText(raw, nt); }; stats.project++; }
      continue;
    }

    /* 项目概况 1～9 项保持模板原样空白，不再自动填写 */
    if (section === 'front') continue;

    /* 五（二）基本规定 */
    if (section === 'basic') {
      const im = /^(\d{1,2})\s*[\.、]/.exec(t);
      if (im && /^(\d{1,2})\s*[\.、]/.test(t)) {
        curBasic = im[1];
        let nt = raw, touched = false, filled = 0;
        function fillB(vals) {
          const r = fillBlankRuns(nt, vals);
          if (r.filled) { nt = r.raw; filled += r.filled; touched = true; }
        }
        if (curBasic === '1') fillB([B.decoPub, B.decoRes]);
        else if (curBasic === '2') fillB([fmtPct(B.envelopeImprove), fmtPct(B.loadReduce)]);
        else if (curBasic === '3') fillB([fmtDb(B.wallAir), fmtDb(B.slabAir), fmtDb(B.slabImpact)]);
        else if (curBasic === '4') fillB([fmtPct(B.pollutantReduce)]);
        else if (curBasic === '5') fillB([fmtGrade(B.airTight)]);
        else if (curBasic === '6') fillB([B.carbon]);
        else if (curBasic === '7') fillB([B.greenMat]);
        else if (curBasic === '8') fillB([B.energyIdx]);
        else if (curBasic === '9') fillB([fmtGrade(B.waterGrade)]);
        else if (curBasic === '11') fillB([B.dailyWater]);
        if (touched) {
          const nraw = nt;
          transforms[i] = function () { return nraw; };
          stats.basic += filled;
        }
        continue;
      }
      if (t.indexOf('技术措施说明') === 0) {
        const bm = curBasic && basicMeasures[curBasic];
        if (bm && bm.measure) {
          const nraw = setParaText(raw, '技术措施说明：' + bm.measure);
          transforms[i] = function () { return nraw; };
          stats.basicMeasures++;
        }
        continue;
      }
      if ((t.indexOf('证明材料') === 0 || /^□/.test(t)) && curBasic) {
        const bm = basicMeasures[curBasic];
        if (bm && bm.materials && bm.materials.length) {
          const r = tickProofPara(raw, bm.materials);
          if (r.ticks) {
            const nraw = r.raw;
            transforms[i] = function () { return nraw; };
            stats.proofsTicked += r.ticks;
          }
        }
        continue;
      }
      continue;
    }

    /* 五（三）绿色建筑设计技术措施 */
    if (section === 'clauses') {
      const cm = /^(\d+\.\d+\.\d+)(?:-\d+)?(?:（[A-Z]）)?/.exec(t);
      if (cm) { curClause = cm[1]; stats.clauseBlocks++; continue; }
      if (t.indexOf('技术措施说明') === 0) {
        const cd = curClause && clauses[curClause];
        if (cd && cd.measure) {
          const nraw = setParaText(raw, '技术措施说明：' + cd.measure);
          transforms[i] = function () { return nraw; };
          stats.clausesFilled++;
        }
        continue;
      }
      if (t.indexOf('证明材料') === 0 || /^□/.test(t)) {
        const cd = curClause && clauses[curClause];
        if (cd && cd.materials && cd.materials.length) {
          const r = tickProofPara(raw, cd.materials);
          if (r.ticks) {
            const nraw = r.raw;
            transforms[i] = function () { return nraw; };
            stats.proofsTicked += r.ticks;
            stats.proofParas++;
          }
        }
        continue;
      }
    }
  }
  if (transforms.some(Boolean)) xml = rebuildBlocks(xml, blocks, transforms);
  zip.file('word/document.xml', xml);
  /* 专篇模板自带修订模式开关时，导出件打开会进入修订模式；导出结果统一关闭 trackRevisions */
  try {
    const stFile = zip.file('word/settings.xml');
    if (stFile) {
      const sx = await stFile.async('string');
      const nx = sx.replace(/<w:trackRevisions\b[^>]*\/>/gi, '').replace(/<w:trackRevisions\b[^>]*>[\s\S]*?<\/w:trackRevisions>/gi, '');
      if (nx !== sx) zip.file('word/settings.xml', nx);
    }
  } catch (eSt) { }
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  /* 自检：输出必须还能被 JSZip 正常打开并含 document.xml */
  const z2 = await zipSafe.loadZipSafe(buf, zipSafe.LIMITS.EXTRACT);
  const d2 = z2.file('word/document.xml');
  if (!d2) throw new Error('导出校验失败：缺少 word/document.xml');
  const x2 = await d2.async('string');
  if (x2.indexOf('<w:document') < 0) throw new Error('导出校验失败：document.xml 不完整');
  return { buf, stats };
}

async function fillTemplate(templatePath, data, outPath) {
  const tpl = fs.readFileSync(templatePath);
  const res = await fillBuffer(tpl, data);
  writeFileAtomicSync(outPath, res.buf);
  return res.stats;
}

module.exports = { fillBuffer, fillTemplate, _test: { segText, tableGrid, fillBlankRuns, tickProofPara, matchMaterial, escXml } };