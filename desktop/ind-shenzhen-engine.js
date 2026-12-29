'use strict';
/* 深圳市建设工程项目绿色专篇（工业建筑·设计阶段）模板填充。
   按工业自评估内容填写：项目名称、绿色工业建筑建设目标（星级）、
   （二）绿色工业建筑得分情况汇总、（三）绿色工业建筑设计技术措施（技术措施说明与证明材料勾选）。
   其余模板固定文字、项目概况其余空栏、一般规定、节能/装配式/增量投资等原样保留。 */

const fs = require('fs');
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
function segText(seg) {
  let out = '';
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = re.exec(seg))) out += decXml(m[1]);
  return out;
}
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
function fillBlankRuns(pRaw, values) {
  const runs = paraRuns(pRaw);
  let idx = 0, mods = [], filled = 0;
  for (const r of runs) {
    const t = r.text;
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

/* 证明材料匹配（沿用民用建筑专篇规则；其余选项按名称互相包含兜底匹配） */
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
      else if (/设计图纸|设计说明|施工图/.test(label)) {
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
function detectIndScoreTable(grid) {
  return grid.some(function (r) { return clean(r[0]) === '自评得分'; }) &&
    grid.some(function (r) { return clean(r[0]) === '设计阶段不参评分'; });
}
function editIndScoreTable(tblRaw, data) {
  const grid = tableGrid(tblRaw);
  const edits = [];
  const chapters = data.chapters || {};
  const summary = data.summary || {};
  const codes = ['4', '5', '6', '7', '8', '9', '10'];
  function chVal(ch, key) {
    const o = chapters[ch] || {};
    return fmtNum(o[key] || 0) || '0';
  }
  grid.forEach(function (row, ri) {
    const first = clean(row[0]);
    const has = function (label) { return row.some(function (x) { return clean(x) === label; }); };
    if (first === '自评得分') {
      for (let i = 0; i < codes.length; i++) edits.push({ r: ri, c: 1 + i, text: chVal(codes[i], 'earned') });
      edits.push({ r: ri, c: 8, text: fmtNum(summary.earned || 0) || '0' });
      return;
    }
    if (first === '设计阶段不参评分') {
      for (let i = 0; i < codes.length; i++) edits.push({ r: ri, c: 1 + i, text: chVal(codes[i], 'designNA') });
      edits.push({ r: ri, c: 8, text: fmtNum(summary.designNA || 0) || '0' });
      return;
    }
    if (first === '项目情况不参评分') {
      for (let i = 0; i < codes.length; i++) edits.push({ r: ri, c: 1 + i, text: chVal(codes[i], 'projectNA') });
      edits.push({ r: ri, c: 8, text: fmtNum(summary.projectNA || 0) || '0' });
      return;
    }
    if (has('折算后得分')) {
      const c = row.findIndex(function (x) { return clean(x) === '折算后得分'; });
      if (c >= 0 && row[c + 1] != null) edits.push({ r: ri, c: c + 1, text: fmtNum(summary.converted || 0) || '0' });
      const tc = row.findIndex(function (x) { return clean(x) === '技术进步与创新得分'; });
      if (tc >= 0 && row[tc + 1] != null) edits.push({ r: ri, c: tc + 1, text: fmtNum(summary.tech || 0) || '0' });
      return;
    }
    if (has('项目总得分')) {
      const c = row.findIndex(function (x) { return clean(x) === '项目总得分'; });
      if (c >= 0 && row[c + 1] != null) edits.push({ r: ri, c: c + 1, text: fmtNum(summary.total || 0) || '0' });
      const sc = row.findIndex(function (x) { return clean(x) === '自评星级'; });
      if (sc >= 0 && row[sc + 1] != null) edits.push({ r: ri, c: sc + 1, text: String(summary.starText || '') });
      return;
    }
  });
  return applyTableEdits(tblRaw, edits);
}
function tickGoalStar(pRaw, rank) {
  let idx = 0, changed = false;
  const out = pRaw.replace(/<w:sym\b[^>]*\/>/g, function (m) {
    idx++;
    if (idx === rank) {
      changed = true;
      return m.replace(/w:char="[^"]*"/, 'w:char="F0FE"');
    }
    return m;
  });
  if (changed) return { raw: out, ticked: true };
  return { raw: pRaw, ticked: false };
}

async function fillBuffer(templateBuf, data) {
  data = data || {};
  const zip = await zipSafe.loadZipSafe(templateBuf, zipSafe.LIMITS.TEMPLATE);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('模板缺少 word/document.xml');
  let xml = await docFile.async('string');
  const blocks = topBlocks(xml);
  const stats = {
    project: 0, scoreTable: false, clauseBlocks: 0, clausesFilled: 0,
    proofsTicked: 0, proofParas: 0, warnings: []
  };
  const project = data.project || {};
  const clauses = data.clauses || {};
  let section = 'front';
  let curClause = '';
  const transforms = new Array(blocks.length);

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'tbl') {
      const grid = tableGrid(b.raw);
      if (detectIndScoreTable(grid)) {
        transforms[i] = function (raw) { stats.scoreTable = true; return editIndScoreTable(raw, data); };
      }
      continue;
    }
    const raw = b.raw;
    const t = segText(raw).trim();
    if (!t) continue;
    if (t.indexOf('（二）绿色工业建筑得分情况汇总') >= 0) { section = 'summary'; curClause = ''; continue; }
    if (t.indexOf('（三）绿色工业建筑设计技术措施') >= 0) { section = 'clauses'; curClause = ''; continue; }
    if (t.indexOf('（四）绿色工业建筑增量投资') >= 0) { section = 'other'; curClause = ''; continue; }

    if (section === 'front') {
      if (/^1\.项目名称[：:]/.test(t) && project.name) {
        const r = fillBlankRuns(raw, [project.name]);
        if (r.filled) {
          const nraw = r.raw;
          transforms[i] = function () { return nraw; };
          stats.project++;
        }
      } else if (/^9\.绿色工业建筑建设目标/.test(t) && project.targetRank >= 1 && project.targetRank <= 3) {
        const r = tickGoalStar(raw, project.targetRank);
        if (r.ticked) {
          const nraw = r.raw;
          transforms[i] = function () { return nraw; };
          stats.project++;
        }
      }
      continue;
    }

    if (section === 'clauses') {
      const cm = /^(\d+\.\d+\.\d+)(?!\d)/.exec(t);
      if (cm) { curClause = cm[1]; stats.clauseBlocks++; continue; }
      const cd = curClause && clauses[curClause];
      if (t.indexOf('技术措施说明') === 0) {
        if (cd && String(cd.measure || '').trim()) {
          const nraw = setParaText(raw, '技术措施说明：' + String(cd.measure).replace(/\r/g, '').trim());
          transforms[i] = function () { return nraw; };
          stats.clausesFilled++;
        }
        continue;
      }
      if (t.indexOf('证明材料') === 0 || /^□/.test(t)) {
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

module.exports = { fillBuffer, fillTemplate, _test: { segText, tableGrid, fillBlankRuns, tickProofPara, matchMaterial, escXml, editIndScoreTable } };