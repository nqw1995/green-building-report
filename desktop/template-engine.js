'use strict';
/* 自定义 Word 模板通用填充引擎（多模板功能第一版）。
   能力：
   1. 占位符替换：{{项目名称}}、{{5.1.1.得分}}、{{5.1.1.措施}} 等；
   2. 常见字段自动识别：段落里的「标签：值」、表格里的「标签 | 空格」；
   3. 条文表格自动识别：按条文号填得分/结论、技术措施、证明材料，支持逐行表和表头横排表；
   4. 模板结构扫描，供模板管理窗口显示识别结果。
   不生成、不改写模板里的固定文字、格式、封面图片和未识别的区域。 */

const fs = require('fs');
const zipSafe = require('./zip-safe.js');
const { writeFileAtomicSync } = require('./atomic-write.js');
const { normalizeResidualActiveX } = require('./docx-engine.js');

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
function oneLine(s) {
  return clean(s).replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
function fmtNum(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const n = Number(s);
  if (!isFinite(n)) return s;
  return String(Math.round(n * 100) / 100).replace(/\.0+$/, '');
}
function normKey(s) {
  return clean(s)
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[：:]/g, '')
    .replace(/[\s_＿]/g, '')
    .toLowerCase();
}
function currentMonth() {
  const d = new Date();
  return d.getFullYear() + '年' + String(d.getMonth() + 1).padStart(2, '0') + '月';
}

/* ---------- XML 基础操作 ---------- */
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
      if (selfClose) { blocks.push({ type: tag, start: start, end: re.lastIndex }); continue; }
      depth = 1;
    } else {
      if (closing) depth--;
      else if (!selfClose) depth++;
      if (depth === 0) blocks.push({ type: outer, start: start, end: re.lastIndex });
    }
  }
  for (const b of blocks) b.raw = xml.slice(b.start, b.end);
  return blocks;
}
function rebuildBlocks(xml, blocks, raws) {
  let out = '', pos = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    out += xml.slice(pos, b.start);
    out += (raws[i] != null) ? raws[i] : b.raw;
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
/* 按 <w:t> 文本节点切分段落：替换文字时只改命中的文本节点，保留其余 run 格式、
   书签、域、超链接、制表符和换行等结构，避免把整段重建成「一个段落 + 一个 run」。 */
function textNodeRanges(pRaw) {
  const nodes = [];
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let m, pos = 0;
  while ((m = re.exec(pRaw))) {
    const openEnd = m.index + m[0].indexOf('>') + 1;
    const innerEnd = openEnd + m[1].length;
    const text = decXml(m[1]);
    nodes.push({
      rawStart: openEnd, rawEnd: innerEnd,
      text: text, newText: text,
      start: pos, end: pos + text.length
    });
    pos += text.length;
  }
  return nodes;
}
function applySingleTextEdit(nodes, start, end, value) {
  const v = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
  const total = nodes.length ? nodes[nodes.length - 1].end : 0;
  start = Math.max(0, Math.min(total, start));
  end = Math.max(start, Math.min(total, end));
  let inserted = false;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const oStart = Math.max(start, n.start);
    const oEnd = Math.min(end, n.end);
    if (oStart < oEnd) {
      const lo = oStart - n.start, hi = oEnd - n.start;
      let ins = '';
      if (!inserted && start >= n.start && start < n.end) { ins = v; inserted = true; }
      n.newText = n.newText.slice(0, lo) + ins + n.newText.slice(hi);
    }
  }
  if (!inserted && nodes.length) {
    if (start === end) {
      let placed = false;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (start >= n.start && start <= n.end) {
          const local = start - n.start;
          n.newText = n.newText.slice(0, local) + v + n.newText.slice(local);
          placed = true;
          break;
        }
      }
      if (!placed) nodes[nodes.length - 1].newText += v;
    } else {
      nodes[nodes.length - 1].newText += v;
    }
  }
}
function applyTextNodeEdits(pRaw, nodes) {
  const changes = [];
  nodes.forEach(function (n) {
    if (n.newText === n.text) return;
    const inner = String(n.newText).split('\n').map(escXml).join('</w:t><w:br/><w:t xml:space="preserve">');
    changes.push({ start: n.rawStart, end: n.rawEnd, text: inner });
  });
  if (!changes.length) return pRaw;
  changes.sort(function (a, b) { return b.start - a.start; });
  let out = pRaw;
  changes.forEach(function (c) {
    out = out.slice(0, c.start) + c.text + out.slice(c.end);
  });
  return out;
}
function replaceTextRange(pRaw, start, end, value) {
  const nodes = textNodeRanges(pRaw);
  if (!nodes.length) return setParaText(pRaw, value);
  applySingleTextEdit(nodes, start, end, value);
  return applyTextNodeEdits(pRaw, nodes);
}
/* 含文本框 / 图形 / OLE 对象的段落或单元格不能按「只保留一个段落 + 一个 run」重建，
   否则会把图形、文本框和嵌套内容一起丢掉；命中也只能明确报错，不能静默改坏模板。 */
function hasRichObject(raw) {
  return /<(?:w:txbxContent|w:drawing|w:pict|w:object|mc:AlternateContent)(?=[\s>])/.test(raw);
}
const MSG_RICH_PARA = '当前模板在文本框或图形内包含待填充内容，暂不能安全填充。请把占位符或字段移到普通段落或表格单元格后再导出。';
const MSG_CELL_RICH = '当前模板的表格单元格含图形、文本框或嵌套表格，暂不能安全填充。请改为普通文字单元格后再导出。';
function setParaText(pRaw, text) {
  if (hasRichObject(pRaw)) throw new Error(MSG_RICH_PARA);
  const nodes = textNodeRanges(pRaw);
  if (nodes.length) {
    const fullLen = nodes[nodes.length - 1].end;
    applySingleTextEdit(nodes, 0, fullLen, text);
    return applyTextNodeEdits(pRaw, nodes);
  }
  const run = makeRun(paraFirstRPr(pRaw), text);
  if (/^<w:p\b[^>]*\/\s*>$/.test(pRaw)) return pRaw.replace(/\/\s*>$/, '>') + run + '</w:p>';
  const idx = pRaw.lastIndexOf('</w:p>');
  if (idx >= 0) return pRaw.slice(0, idx) + run + pRaw.slice(idx);
  return pRaw + run;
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
    return cellRanges(r.raw).map(function (c) { return clean(segText(c.raw)); });
  });
}
function setCellText(tcRaw, text) {
  if (hasRichObject(tcRaw) || /<w:tbl(?=[\s>\/])/.test(tcRaw)) throw new Error(MSG_CELL_RICH);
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
    const byCell = {};
    byRow[ri].forEach(function (e) { if (cells[e.c]) byCell[e.c] = e; });
    const mods = Object.keys(byCell).map(Number).sort(function (a, b) { return b - a; });
    let rw = row.raw;
    for (const ci of mods) {
      const c = cells[ci];
      rw = rw.slice(0, c.start) + setCellText(c.raw, byCell[ci].text) + rw.slice(c.end);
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
function replaceTokensInPara(pRaw, values) {
  const nodes = textNodeRanges(pRaw);
  const full = nodes.map(function (n) { return n.text; }).join('');
  if (full.indexOf('{{') < 0) return { raw: pRaw, hits: 0 };
  const hitsList = [];
  const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let m;
  while ((m = re.exec(full))) {
    const v = resolveToken(m[1], values);
    if (v == null) continue;
    hitsList.push({ start: m.index, end: m.index + m[0].length, value: String(v) });
  }
  if (!hitsList.length) return { raw: pRaw, hits: 0 };
  for (let i = hitsList.length - 1; i >= 0; i--) {
    applySingleTextEdit(nodes, hitsList[i].start, hitsList[i].end, hitsList[i].value);
  }
  return { raw: applyTextNodeEdits(pRaw, nodes), hits: hitsList.length };
}
function replaceTokensInCell(tcRaw, values) {
  let hits = 0;
  const raw = tcRaw.replace(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g, function (p) {
    const r = replaceTokensInPara(p, values);
    hits += r.hits;
    return r.raw;
  });
  return { raw: raw, hits: hits };
}
function replaceTokensInXml(xml, values) {
  let hits = 0;
  const out = xml.replace(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/g, function (p) {
    const r = replaceTokensInPara(p, values);
    hits += r.hits;
    return r.raw;
  });
  return { xml: out, hits: hits };
}

/* 模板结构安全扫描：嵌套表格、以及「会被改写的段落里含文本框/图形」。
   普通文本框（例如内置审查报告封面的日期框）不含待填充内容时不算风险，继续允许导出。 */
function tableNestedCount(xml) {
  const re = /<(\/?)w:tbl(?=[\s>\/])[^>]*?(\/?)>/g;
  let m, depth = 0, nested = 0;
  while ((m = re.exec(xml))) {
    const closing = m[1] === '/', selfClose = m[2] === '/';
    if (closing) { if (depth > 0) depth--; }
    else if (!selfClose) { if (depth > 0) nested++; depth++; }
  }
  return nested;
}
function tableInTextBox(xml) {
  const re = /<w:txbxContent(?=[\s>])[^>]*>[\s\S]*?<\/w:txbxContent>/g;
  let m;
  while ((m = re.exec(xml))) if (/<w:tbl(?=[\s>\/])/.test(m[0])) return true;
  return false;
}
function balancedParaBlocks(xml) {
  const blocks = [];
  const re = /<(\/?)w:p(?=[\s>\/])[^>]*?(\/?)>/g;
  let m, depth = 0, start = -1;
  while ((m = re.exec(xml))) {
    const closing = m[1] === '/', selfClose = m[2] === '/';
    if (!closing) {
      if (selfClose) { if (depth === 0) blocks.push(xml.slice(m.index, re.lastIndex)); }
      else { if (depth === 0) start = m.index; depth++; }
    } else if (depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) { blocks.push(xml.slice(start, re.lastIndex)); start = -1; }
    }
  }
  return blocks;
}
function paraHasFillTarget(pRaw, values) {
  const full = segText(pRaw);
  const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let m;
  while ((m = re.exec(full))) {
    if (values) { if (resolveToken(m[1], values) != null) return true; }
    else if (tokenKnown(m[1])) return true;
  }
  return !!fillLabelPrefix(full);
}
function templateStructureIssues(xml, values) {
  const issues = [];
  if (tableNestedCount(xml) > 0 || tableInTextBox(xml)) issues.push('嵌套表格');
  let rich = false;
  balancedParaBlocks(xml).forEach(function (p) {
    if (rich || !hasRichObject(p)) return;
    if (paraHasFillTarget(p, values)) rich = true;
  });
  if (rich) issues.push('文本框或图形内的待填充内容');
  return issues;
}
function templateStructureError(issues) {
  let msg = '当前模板含' + issues.join('、') + '，暂不能安全填充。';
  if (issues.indexOf('嵌套表格') >= 0) msg += '请去掉表格内嵌套的表格；';
  if (issues.indexOf('文本框或图形内的待填充内容') >= 0) msg += '请把文本框或图形里的占位符/字段移到普通段落或表格单元格；';
  return new Error(msg + '调整后再导出。');
}
function validateTemplateStructure(xml, values) {
  const issues = templateStructureIssues(xml, values);
  if (issues.length) throw templateStructureError(issues);
}

/* ---------- 字段定义与取值 ---------- */
const FIELDS = [
  { key: 'name', aliases: ['项目名称', '工程名称', '项目名'] },
  { key: 'builder', aliases: ['建设单位', '建设单位名称', '开发单位', '申报单位'] },
  { key: 'partners', aliases: ['参与单位', '参与单位名称', '设计及咨询单位'] },
  { key: 'reviewUnit', aliases: ['审图单位', '审图单位名称', '施工图审查机构', '审查单位'] },
  { key: 'type', aliases: ['建筑类型', '建筑类别', '项目类型', '工程类型'] },
  { key: 'level', aliases: ['自评等级', '项目自评等级', '绿色建筑等级', '绿建等级', '申报星级', '自评星级', '星级'] },
  { key: 'addr', aliases: ['项目地址', '建设地点', '建设地址', '工程地点', '项目位置', '项目地点'] },
  { key: 'summary.q', aliases: ['总得分', '自评总得分', '总得分Q', '综合得分', '总分'] },
  { key: 'brief', aliases: ['项目简介', '工程概况', '项目概况'] },
  { key: 'date', aliases: ['编制日期', '报告日期', '日期'] },
  { key: 'stage', aliases: ['评价阶段'] },
  { key: 'areaTotal', aliases: ['总建筑面积', '建筑面积', '规划总建筑面积'] },
  { key: 'areaAbove', aliases: ['地上建筑面积'] },
  { key: 'areaBelow', aliases: ['地下建筑面积'] },
  { key: 'landArea', aliases: ['用地面积', '规划用地面积', '总用地面积'] },
  { key: 'greenTarget', aliases: ['绿色建筑目标', '绿建目标', '目标星级'] },
  { key: 'height', aliases: ['建筑高度', '高度'] },
  { key: 'floorsAbove', aliases: ['地上层数', '地上建筑层数'] },
  { key: 'floorsBelow', aliases: ['地下层数', '地下建筑层数'] },
  { key: 'invest', aliases: ['投资类型', '资金来源'] },
  { key: 'status', aliases: ['建设性质', '项目性质'] }
];
const ALIAS_TO_KEY = {};
FIELDS.forEach(function (f) {
  f.aliases.forEach(function (a) { ALIAS_TO_KEY[normKey(a)] = f.key; });
  ALIAS_TO_KEY[normKey(f.key)] = f.key;
});
const TOKEN_ALIASES = {};
FIELDS.forEach(function (f) {
  f.aliases.forEach(function (a) { TOKEN_ALIASES[normKey(a)] = f.key; });
  TOKEN_ALIASES[normKey(f.key)] = f.key;
});
/* 占位符里更好记的写法 */
['项目名称|name', '建设单位|builder', '参与单位|partners', '审图单位|reviewUnit', '建筑类型|type',
  '自评等级|level', '星级|level', '项目地址|addr', '总得分|summary.q', '总分|summary.q', '日期|date',
  '项目简介|brief', '评价阶段|stage', '总建筑面积|areaTotal', '地上建筑面积|areaAbove',
  '地下建筑面积|areaBelow', '用地面积|landArea', '绿色建筑目标|greenTarget'].forEach(function (pair) {
  const p = pair.split('|');
  TOKEN_ALIASES[normKey(p[0])] = p[1];
});
const PROJ_ALIAS = {
  name: 'name', builder: 'builder', partners: 'partners', reviewUnit: 'reviewUnit', type: 'type',
  level: 'level', addr: 'addr', brief: 'brief', areaTotal: 'areaTotal', areaAbove: 'areaAbove',
  areaBelow: 'areaBelow', landArea: 'landArea', greenTarget: 'greenTarget', height: 'height',
  floorsAbove: 'floorsAbove', floorsBelow: 'floorsBelow', invest: 'invest', status: 'status'
};

/* 大模型补漏允许使用的字段清单（只允许这一组，避免模型编造字段） */
const AI_FIELD_CATALOG = [
  { key: 'project.name', desc: '项目名称 / 工程名称' },
  { key: 'project.builder', desc: '建设单位 / 建设单位名称 / 开发单位 / 申报单位' },
  { key: 'project.partners', desc: '参与单位 / 参与单位名称 / 设计咨询单位' },
  { key: 'project.reviewUnit', desc: '审图单位 / 施工图审查机构' },
  { key: 'project.type', desc: '建筑类型 / 建筑类别 / 项目类型' },
  { key: 'project.level', desc: '自评等级 / 绿色建筑等级 / 申报星级 / 星级' },
  { key: 'project.addr', desc: '项目地址 / 建设地点 / 工程地点' },
  { key: 'project.brief', desc: '项目简介 / 工程概况 / 项目概况' },
  { key: 'project.areaTotal', desc: '总建筑面积 / 建筑面积' },
  { key: 'project.areaAbove', desc: '地上建筑面积' },
  { key: 'project.areaBelow', desc: '地下建筑面积' },
  { key: 'project.landArea', desc: '用地面积 / 规划用地面积' },
  { key: 'project.greenTarget', desc: '绿色建筑目标 / 目标星级' },
  { key: 'project.height', desc: '建筑高度' },
  { key: 'project.floorsAbove', desc: '地上层数' },
  { key: 'project.floorsBelow', desc: '地下层数' },
  { key: 'project.invest', desc: '投资类型 / 资金来源' },
  { key: 'project.status', desc: '建设性质 / 项目性质' },
  { key: 'summary.q', desc: '总得分 / 综合得分 / 总分' },
  { key: 'summary.star', desc: '星级 / 绿色建筑等级（与 project.level 等价）' },
  { key: 'date', desc: '编制日期 / 报告日期' },
  { key: 'stage', desc: '评价阶段' }
];
const AI_FIELD_KEYS = {};
AI_FIELD_CATALOG.forEach(function (f) { AI_FIELD_KEYS[f.key] = 1; });
const AI_COL_TYPES = { score: 1, status: 1, measure: 1, materials: 1, title: 1 };
function toInt(v) {
  if (typeof v === 'number' && isFinite(v)) return Math.floor(v);
  const s = String(v == null ? '' : v).trim();
  if (!/^-?\d+$/.test(s)) return NaN;
  return parseInt(s, 10);
}

function statusText(st) {
  const s = String(st == null ? '' : st).trim().toLowerCase();
  if (s === 'y' || s === '达标' || s === '满足' || s === '是' || s === 'true' || s === '1') return '满足';
  if (s === 'n' || s === '不达标' || s === '不满足' || s === '否' || s === 'false' || s === '0') return '不满足';
  return '待确认';
}
function clauseList(semantic) {
  const cs = semantic && semantic.clauses;
  const map = {};
  if (Array.isArray(cs)) cs.forEach(function (c) { if (c && c.id) map[String(c.id)] = c; });
  else if (cs && typeof cs === 'object') {
    Object.keys(cs).forEach(function (id) {
      const v = cs[id];
      if (v && typeof v === 'object') map[id] = Object.assign({ id: id }, v);
    });
  }
  return map;
}
function clauseKind(c) {
  if (!c) return 'score';
  if (c.kind) return c.kind;
  if (c.type === 'control') return 'control';
  if (c.type === 'preNo') return 'preNo';
  if (c.type === 'bonus') return 'bonus';
  return 'score';
}
function clauseScoreText(c) {
  const kind = clauseKind(c);
  if (kind === 'control') return statusText(c.status);
  if (kind === 'preNo') return '/';
  const s = fmtNum(c.score);
  return s === '' ? '' : s;
}
function clauseConclusionText(c) {
  const kind = clauseKind(c);
  if (kind === 'control') return statusText(c.status);
  if (kind === 'preNo') return '/';
  const s = fmtNum(c.score);
  return s === '' ? '' : s;
}
function clauseMeasure(c) { return c && c.measure != null ? String(c.measure).trim() : ''; }
function clauseMaterials(c) {
  if (!c) return '';
  const m = c.materials;
  if (Array.isArray(m)) return m.map(clean).filter(Boolean).join('；');
  return clean(m || '');
}
function clauseTitle(c) { return c && c.title ? oneLine(c.title) : ''; }

function makeValues(kind, semantic) {
  semantic = semantic || {};
  const p = semantic.project || {};
  const s = semantic.summary || {};
  const cl = clauseList(semantic);
  const V = {};
  Object.keys(PROJ_ALIAS).forEach(function (pk) {
    let v = p[pk];
    if (v == null && pk === 'addr' && p.address != null) v = p.address;
    V[PROJ_ALIAS[pk]] = v == null ? '' : clean(v);
    V['project.' + pk] = V[PROJ_ALIAS[pk]];
  });
  let builder = p.builder != null ? p.builder : '';
  if (Array.isArray(builder)) builder = builder.map(clean).filter(Boolean).join('\n');
  V.builder = clean(builder);
  let partners = p.partners != null ? p.partners : '';
  if (Array.isArray(partners)) partners = partners.map(clean).filter(Boolean).join('\n');
  V.partners = String(partners == null ? '' : partners).replace(/\r/g, '').split(/\n+/).map(clean).filter(Boolean).join('\n');
  V['project.builder'] = V.builder;
  V['project.partners'] = V.partners;

  const q = s.q != null ? s.q : (s.total != null ? s.total : '');
  V['summary.q'] = fmtNum(q);
  V.q = V['summary.q'];
  V['summary.total'] = V['summary.q'];
  /* 软件里的「项目自评等级」是导出等级的唯一口径；只有语义数据完全没有提供等级字段时，
     才兼容旧调用方回退到 summary.starLabel / finalStar。 */
  const hasDeclaredStar = Object.prototype.hasOwnProperty.call(p, 'level') ||
    Object.prototype.hasOwnProperty.call(s, 'starLabel') || Object.prototype.hasOwnProperty.call(s, 'label');
  let starLabel = clean(p.level || '');
  if (!starLabel && hasDeclaredStar) starLabel = clean(s.starLabel != null ? s.starLabel : (s.label || ''));
  if (!starLabel && !hasDeclaredStar && s.finalStar) starLabel = ['', '一星级', '二星级', '三星级'][+s.finalStar] || '';
  V['summary.star'] = starLabel;
  V.star = starLabel;
  /* 自定义模板里 level / star / project.level 是同义等级字段，统一成同一个最终值，
     避免申报等级与核算等级在模板不同占位符上写出两个口径 */
  if (starLabel) {
    V.level = starLabel;
    V['project.level'] = starLabel;
  } else if (!V.level) {
    V.level = starLabel;
  }
  V.date = clean(s.date || s.dateLabel || '') || currentMonth();
  V['summary.date'] = V.date;
  V.stage = clean(s.stage || s.stageLabel || '') ||
    (kind === 'self' ? '预评价' : (kind === 'shenzhen' ? '设计阶段' : (kind === 'review' ? '施工图审查' : '')));
  V['project.stage'] = V.stage;
  V.brief = clean(p.brief || '');
  if (!V.brief && s.brief) V.brief = clean(s.brief);
  V.clauses = cl;
  V.chapters = semantic.chapters || {};
  return V;
}
function mappedValue(values, key) {
  if (!key) return '';
  if (Object.prototype.hasOwnProperty.call(values, key) && typeof values[key] !== 'object') return String(values[key]);
  return '';
}
function applyMappedPara(pRaw, val) {
  const full = textNodeRanges(pRaw).map(function (n) { return n.text; }).join('');
  const idx = full.search(/[：:]/);
  if (idx >= 2 && idx <= 30) return replaceTextRange(pRaw, idx + 1, full.length, val);
  return setParaText(pRaw, val);
}

function resolveToken(rawKey, values) {
  const key = clean(rawKey);
  if (!key) return null;
  const cm = /^(\d+\.\d+\.\d+)\s*[.．·]\s*(得分|分数|结论|状态|措施|说明|标题|条文说明|证明材料|证明文件)$/.exec(key);
  if (cm) {
    const id = cm[1], field = cm[2];
    const c = values.clauses && values.clauses[id];
    if (!c) return null;
    if (field === '得分' || field === '分数') return clauseScoreText(c);
    if (field === '结论' || field === '状态') return clauseConclusionText(c);
    if (field === '措施' || field === '说明' || field === '条文说明') return clauseMeasure(c);
    if (field === '标题') return clauseTitle(c);
    if (field === '证明材料' || field === '证明文件') return clauseMaterials(c);
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(values, key) && typeof values[key] !== 'object') return String(values[key]);
  const lower = key.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(values, lower) && typeof values[lower] !== 'object') return String(values[lower]);
  const norm = normKey(key);
  let mapped = TOKEN_ALIASES[norm];
  if (!mapped && norm.indexOf('project.') === 0) mapped = TOKEN_ALIASES[norm.slice(8)];
  if (mapped && Object.prototype.hasOwnProperty.call(values, mapped)) return String(values[mapped]);
  return null;
}
function tokenKnown(rawKey) {
  const key = clean(rawKey);
  if (/^(\d+\.\d+\.\d+)\s*[.．·]\s*(得分|分数|结论|状态|措施|说明|标题|条文说明|证明材料|证明文件)$/.test(key)) return true;
  const norm = normKey(key);
  if (TOKEN_ALIASES[norm] || ALIAS_TO_KEY[norm]) return true;
  if (norm.indexOf('project.') === 0) {
    const rest = norm.slice(8);
    return !!(TOKEN_ALIASES[rest] || ALIAS_TO_KEY[rest]);
  }
  return false;
}
function fieldByLabel(text) {
  const norm = normKey(text);
  if (!norm) return '';
  if (ALIAS_TO_KEY[norm]) return ALIAS_TO_KEY[norm];
  return '';
}
function labelValue(values, key) {
  if (!key) return '';
  return values[key] != null ? String(values[key]) : '';
}

/* ---------- 段落 / 表格字段自动识别 ---------- */
/* 只有空白、下划线或明确占位提示才允许自动填写；已有真实短文本（例如模板里预填的
   「住宅建筑」「张三」）属于模板固定内容，自动字段不能覆盖。 */
function isFillPlaceholder(text) {
  const t = clean(String(text == null ? '' : text));
  if (!t) return true;
  if (/^[_＿\s\-—－·.…]+$/.test(t)) return true;
  return /^(?:点击填写|单击填写|单击|请填写|填写|输入|点击此处填写|单击此处填写|单击此处输入文字[。.]?|单击或点击此处输入文字[。.]?)$/.test(t);
}
function fillLabelPrefix(full) {
  if (!full || full.indexOf('{{') >= 0) return null;
  const idx = full.search(/[：:]/);
  if (idx < 2 || idx > 26) return null;
  const label = full.slice(0, idx);
  if (/[。；;]/.test(label)) return null;
  const key = fieldByLabel(label);
  if (!key) return null;
  const tail = full.slice(idx + 1);
  if (!isFillPlaceholder(tail)) return null;
  return { key: key, idx: idx };
}
function fillLabelPara(pRaw, values) {
  const full = textNodeRanges(pRaw).map(function (n) { return n.text; }).join('');
  const hit = fillLabelPrefix(full);
  if (!hit) return null;
  const val = labelValue(values, hit.key);
  if (!val) return null;
  const tail = full.slice(hit.idx + 1);
  if (!isFillPlaceholder(tail)) return null;
  return replaceTextRange(pRaw, hit.idx + 1, full.length, val);
}

function fillInlineCellLabel(tcRaw, key, values) {
  const val = labelValue(values, key);
  if (!val) return null;
  const pMatch = /<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>/.exec(tcRaw);
  if (!pMatch) return null;
  const full = textNodeRanges(pMatch[0]).map(function (n) { return n.text; }).join('');
  if (full.indexOf('{{') >= 0) return null;
  const idx = full.search(/[：:]/);
  if (idx < 1) return null;
  const tail = full.slice(idx + 1);
  if (!isFillPlaceholder(tail)) return null;
  const np = replaceTextRange(pMatch[0], idx + 1, full.length, val);
  return tcRaw.slice(0, pMatch.index) + np + tcRaw.slice(pMatch.index + pMatch[0].length);
}

function editLabelTable(tblRaw, values, stats) {
  const rows = rowRanges(tblRaw);
  const grid = rows.map(function (r) { return cellRanges(r.raw).map(function (c) { return clean(segText(c.raw)); }); });
  /* 逐行条文表只处理条文行之前的项目信息行，表头行（条文号/得分/结论…）不参与字段映射 */
  let firstClauseRow = -1;
  grid.forEach(function (row, ri) {
    if (firstClauseRow < 0 && row.some(function (cell) {
      const id = clauseIdInCell(cell);
      return !!id && (values.clauses[id] || /^\d+\.\d+\.\d+$/.test(id));
    })) firstClauseRow = ri;
  });
  const headerRow = {};
  if (firstClauseRow > 0) {
    for (let r = Math.max(0, firstClauseRow - 2); r < firstClauseRow; r++) {
      if (grid[r] && grid[r].some(function (cell) { return !!classifyHeader(cell); })) headerRow[r] = 1;
    }
  }
  let out = tblRaw;
  const rowMods = [];
  for (let ri = 0; ri < rows.length; ri++) {
    if (firstClauseRow >= 0 && ri >= firstClauseRow) break;
    if (headerRow[ri]) continue;
    const cells = cellRanges(rows[ri].raw);
    if (!cells.length) continue;
    const edits = [];
    for (let ci = 0; ci < cells.length; ci++) {
      const txt = clean(segText(cells[ci].raw));
      if (!txt || txt.indexOf('{{') >= 0) continue;
      const hasColon = /[：:]/.test(txt);
      let key = '';
      if (hasColon) {
        const idx = txt.search(/[：:]/);
        if (idx >= 1 && idx <= 26) key = fieldByLabel(txt.slice(0, idx));
      } else {
        key = fieldByLabel(txt);
      }
      if (!key) continue;
      const val = labelValue(values, key);
      if (!val) continue;
      const tail = hasColon ? txt.slice(txt.search(/[：:]/) + 1) : '';
      /* 标签后面已经有真实短文本：属于模板固定内容，不能当空字段覆盖，也不再往右侧格子重复填 */
      if (hasColon && !isFillPlaceholder(tail)) continue;
      const nextTxt = ci + 1 < cells.length ? clean(segText(cells[ci + 1].raw)) : '';
      const nextFillable = ci + 1 < cells.length && isFillPlaceholder(nextTxt);
      /* 标签格本身带冒号且右侧没有可填位置：填在本格冒号后，保留下划线所在 run 的格式 */
      if (hasColon && !nextFillable) {
        const same = fillInlineCellLabel(cells[ci].raw, key, values);
        if (same) { edits.push({ ci: ci, raw: same }); stats.fields++; }
        continue;
      }
      /* 右侧格为空、下划线或占位提示时才填；已有真实文本不覆盖 */
      if (!nextFillable) continue;
      edits.push({ ci: ci + 1, raw: setCellText(cells[ci + 1].raw, val) });
      stats.fields++;
    }
    if (edits.length) {
      let rw = rows[ri].raw;
      edits.sort(function (a, b) { return b.ci - a.ci; });
      for (const e of edits) {
        const c = cells[e.ci];
        if (!c) continue;
        rw = rw.slice(0, c.start) + e.raw + rw.slice(c.end);
      }
      rowMods.push({ r: ri, raw: rw });
    }
  }
  if (!rowMods.length) return out;
  rowMods.sort(function (a, b) { return b.r - a.r; });
  for (const rm of rowMods) {
    const r = rows[rm.r];
    out = out.slice(0, r.start) + rm.raw + out.slice(r.end);
  }
  return out;
}

/* ---------- 条文表格自动识别 ---------- */
function clauseIdInCell(s) {
  const t = clean(s);
  if (!t) return '';
  const m = /(?:^|[^\d.])(\d+\.\d+\.\d+)(?:[^\d.]|$)/.exec(t);
  return m ? m[1] : '';
}
function classifyHeader(h) {
  const s = clean(h).replace(/\s+/g, '');
  if (!s) return '';
  if (/证明材料|证明文件|附件清单/.test(s)) return 'materials';
  if (/技术措施|主要措施|自评说明|实施说明|措施说明|设计措施|措施$/.test(s)) return 'measure';
  if (/条文标题|条款名称|条文名称|标题/.test(s)) return 'title';
  if (/条文号|条款号|条文编号|条款编号|编号|条文$|条款$/.test(s) && !/得分|结论/.test(s)) return 'id';
  if (/总得分|合计|总分|总计/.test(s)) return 'total';
  if (/结论|审查结果|自评结果|评价结果|是否满足|判定|状态|控制项/.test(s) && !/得分|分数/.test(s)) return 'status';
  if (/(得分|分数|自评分|审查分)/.test(s) && !/(满分|总分|标准分|分值|权重|分值上限)/.test(s)) return 'score';
  return '';
}
function skipOverwrite(cur, next) {
  const c = clean(cur);
  if (!c) return false;
  if (next === '' || next == null) return false;
  if (c === '/' || c === '—' || c === '-' || c === '／') return true;
  if (c === next) return true;
  if (/^(不计分|不参评|不适用)$/.test(c) && /不参评|不适用/.test(String(next))) return false;
  return false;
}
function editClauseTableRowMode(tblRaw, grid, cl, stats) {
  /* 找出逐行表的条文列：每行有明确条文号 */
  const clauseRowIdxs = [];
  grid.forEach(function (row, ri) {
    for (let ci = 0; ci < Math.min(row.length, 4); ci++) {
      const id = clauseIdInCell(row[ci]);
      if (id && cl[id]) { clauseRowIdxs.push({ r: ri, id: id, c: ci }); break; }
    }
  });
  if (clauseRowIdxs.length < 1) return null;
  const firstRow = clauseRowIdxs[0].r;
  const headerRows = [];
  for (let r = Math.max(0, firstRow - 2); r < firstRow; r++) {
    if (!grid[r] || !grid[r].length) continue;
    if (grid[r].some(function (c) { return !!classifyHeader(c); })) headerRows.push(r);
  }
  if (!headerRows.length && firstRow > 0 && grid[firstRow - 1]) headerRows.push(firstRow - 1);
  if (!headerRows.length) return null;
  const lastHead = headerRows[headerRows.length - 1];
  const headLen = grid[lastHead].length;
  const cols = [];
  for (let c = 0; c < headLen; c++) {
    let h = '';
    headerRows.forEach(function (r) { if (grid[r] && grid[r][c]) h += ' ' + grid[r][c]; });
    const type = classifyHeader(h);
    if (type) cols.push({ c: c, type: type });
  }
  if (!cols.some(function (x) { return x.type === 'score' || x.type === 'status' || x.type === 'measure' || x.type === 'materials'; })) return null;
  const edits = [];
  let rowsHit = 0, cellsHit = 0;
  clauseRowIdxs.forEach(function (item) {
    const c = cl[item.id];
    const row = grid[item.r];
    const offset = row.length - headLen;
    let hit = false;
    cols.forEach(function (col) {
      const tc = col.c + offset;
      if (tc < 0 || tc >= row.length) return;
      if (col.type === 'id' || col.type === 'total') return;
      let val = '';
      if (col.type === 'score' || col.type === 'status') val = clauseConclusionText(c);
      else if (col.type === 'measure') val = clauseMeasure(c);
      else if (col.type === 'materials') val = clauseMaterials(c);
      else if (col.type === 'title') {
        if (clean(row[tc])) return;
        val = clauseTitle(c);
      }
      if (!val) return;
      if (skipOverwrite(row[tc], val)) return;
      edits.push({ r: item.r, c: tc, text: val });
      hit = true;
      cellsHit++;
    });
    if (hit) rowsHit++;
  });
  if (!edits.length) return null;
  stats.clauseTables++;
  stats.clauseRows += rowsHit;
  stats.clauseCells += cellsHit;
  return applyTableEdits(tblRaw, edits);
}

function editClauseTableTransposed(tblRaw, grid, cl, stats) {
  /* 横排表：某一行表头里横向列出多个条文号，下面「得分 / 控制项 / 措施」按列填 */
  let headRow = -1, headCols = [];
  for (let r = 0; r < Math.min(grid.length, 6); r++) {
    const cols = [];
    (grid[r] || []).forEach(function (cell, ci) {
      const id = clauseIdInCell(cell);
      if (id && (cl[id] || /^\d+\.\d+\.\d+$/.test(id))) cols.push({ c: ci, id: id });
    });
    if (cols.length >= 2) { headRow = r; headCols = cols; break; }
  }
  if (headRow < 0) return null;
  const headLen = grid[headRow].length;
  const edits = [];
  let rowsHit = 0, cellsHit = 0;
  for (let r = headRow + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    let label = '', labelCol = -1;
    for (let ci = 0; ci < Math.min(row.length, 3); ci++) {
      if (clean(row[ci])) { label = clean(row[ci]).replace(/\s+/g, ''); labelCol = ci; break; }
    }
    if (!label) continue;
    const type = classifyHeader(label);
    if (type !== 'score' && type !== 'status' && type !== 'measure' && type !== 'materials') continue;
    const offset = row.length - headLen;
    let hit = false;
    headCols.forEach(function (hc) {
      const tc = hc.c + offset;
      if (tc < 0 || tc >= row.length || tc === labelCol) return;
      const c = cl[hc.id];
      if (!c) return;
      let val = '';
      if (type === 'score') {
        if (clauseKind(c) === 'control') return;
        val = clauseScoreText(c);
      } else if (type === 'status') val = clauseConclusionText(c);
      else if (type === 'measure') val = clauseMeasure(c);
      else if (type === 'materials') val = clauseMaterials(c);
      if (!val || skipOverwrite(row[tc], val)) return;
      edits.push({ r: r, c: tc, text: val });
      hit = true;
      cellsHit++;
    });
    if (hit) rowsHit++;
  }
  if (!edits.length) return null;
  stats.clauseTables++;
  stats.clauseRows += rowsHit;
  stats.clauseCells += cellsHit;
  return applyTableEdits(tblRaw, edits);
}

function editClauseTable(tblRaw, values, stats) {
  const grid = tableGrid(tblRaw);
  if (!grid.length) return tblRaw;
  let out = editClauseTableRowMode(tblRaw, grid, values.clauses || {}, stats);
  if (out != null) return out;
  out = editClauseTableTransposed(tblRaw, grid, values.clauses || {}, stats);
  return out != null ? out : tblRaw;
}

function applyAiCellFields(tblRaw, list, values, stats, localGrid) {
  if (!list || !list.length) return tblRaw;
  const grid = tableGrid(tblRaw);
  const edits = [];
  list.forEach(function (f) {
    const v = mappedValue(values, f.key);
    if (!v) return;
    const row = grid[f.row], cur = row && row[f.col] != null ? clean(row[f.col]) : null;
    if (cur == null) return;
    /* 本地规则已经写过的单元格，不让模型覆盖（比较本地处理前的原始单元格） */
    if (localGrid && localGrid[f.row] && localGrid[f.row][f.col] != null &&
      clean(localGrid[f.row][f.col]) !== cur) return;
    /* 单元格自身写成「本工程名称：____」时保留冒号前的标签文字；已有真实短文本不覆盖 */
    let text = v;
    const ci = cur.search(/[：:]/);
    if (ci >= 1 && ci <= 30) {
      const tail = cur.slice(ci + 1);
      if (!isFillPlaceholder(tail)) return;
      text = cur.slice(0, ci + 1) + v;
    } else if (!isFillPlaceholder(cur)) {
      return;
    }
    edits.push({ r: f.row, c: f.col, text: text });
  });
  if (!edits.length) return tblRaw;
  stats.aiFields += edits.length;
  return applyTableEdits(tblRaw, edits);
}
function clauseFieldValue(c, type) {
  if (!c) return '';
  if (type === 'score') {
    if (clauseKind(c) === 'control') return statusText(c.status);
    return clauseScoreText(c);
  }
  if (type === 'status') return clauseConclusionText(c);
  if (type === 'measure') return clauseMeasure(c);
  if (type === 'materials') return clauseMaterials(c);
  return '';
}
function editClauseTableMapped(tblRaw, values, map, stats, localGrid) {
  if (!map) return tblRaw;
  const grid = tableGrid(tblRaw);
  if (!grid.length) return tblRaw;
  const cl = values.clauses || {};
  function locallyChanged(r, c) {
    if (!localGrid || !localGrid[r] || localGrid[r][c] == null) return false;
    const cur = (grid[r] && grid[r][c] != null) ? clean(grid[r][c]) : '';
    const old = clean(localGrid[r][c]);
    return old !== cur;
  }
  const edits = [];
  let rowsHit = 0;
  if (map.mode === 'transposed') {
    const hr = toInt(map.headerRow);
    if (hr < 0 || hr >= grid.length) return tblRaw;
    const headLen = (grid[hr] || []).length;
    const headCols = [];
    (grid[hr] || []).forEach(function (cell, ci) {
      const id = /^\d+\.\d+\.\d+$/.test(clean(cell)) ? clean(cell) : clauseIdInCell(cell);
      if (id) headCols.push({ c: ci, id: id });
    });
    if (headCols.length < 2) return tblRaw;
    Object.keys(map.rowTypes || {}).forEach(function (rk) {
      const r = toInt(rk), type = map.rowTypes[rk];
      if (r <= hr || r >= grid.length || !AI_COL_TYPES[type]) return;
      const row = grid[r] || [];
      const offset = row.length - headLen;
      let hit = false;
      headCols.forEach(function (hc) {
        const tc = hc.c + offset;
        if (tc < 0 || tc >= row.length) return;
        const c = cl[hc.id];
        if (!c) return;
        if (type === 'score' && clauseKind(c) === 'control') return;
        if (locallyChanged(r, tc)) return;
        const val = clauseFieldValue(c, type);
        if (!val || skipOverwrite(row[tc], val)) return;
        edits.push({ r: r, c: tc, text: val });
        hit = true;
      });
      if (hit) rowsHit++;
    });
  } else {
    const hr = toInt(map.headerRow);
    const clauseCol = toInt(map.clauseCol);
    if (hr < 0 || hr >= grid.length || clauseCol < 0) return tblRaw;
    const headLen = (grid[hr] || []).length;
    const columns = map.columns || {};
    for (let r = hr + 1; r < grid.length; r++) {
      const row = grid[r] || [];
      const offset = row.length - headLen;
      let id = clauseIdInCell(row[clauseCol + offset]);
      if (!id) {
        for (let i = 0; i < Math.min(row.length, 6); i++) {
          const x = clauseIdInCell(row[i]);
          if (x) { id = x; break; }
        }
      }
      if (!id || !cl[id]) continue;
      const c = cl[id];
      let hit = false;
      Object.keys(columns).forEach(function (type) {
        if (!AI_COL_TYPES[type]) return;
        const baseCol = toInt(columns[type]);
        const tc = baseCol + offset;
        if (!(baseCol >= 0) || tc < 0 || tc >= row.length) return;
        if (locallyChanged(r, tc)) return;
        let val = '';
        if (type === 'title') {
          if (clean(row[tc])) return;
          val = clauseTitle(c);
        } else {
          val = clauseFieldValue(c, type);
        }
        if (!val || skipOverwrite(row[tc], val)) return;
        edits.push({ r: r, c: tc, text: val });
        hit = true;
      });
      if (hit) rowsHit++;
    }
  }
  if (!edits.length) return tblRaw;
  stats.aiTables++;
  stats.aiClauseRows += rowsHit;
  stats.clauseRows += rowsHit;
  stats.clauseCells += edits.length;
  return applyTableEdits(tblRaw, edits);
}

/* ---------- 主流程 ---------- */
function processTable(tblRaw, values, stats, aiFields, aiTableMap) {
  const origGrid = tableGrid(tblRaw);
  let raw = tblRaw;
  /* 1. 单元格内占位符 */
  const replaced = raw.replace(/<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g, function (tc) {
    const res = replaceTokensInCell(tc, values);
    if (res.hits) stats.placeholders += res.hits;
    return res.raw;
  });
  if (replaced !== raw) raw = replaced;
  /* 2. 常见字段（标签 | 值） */
  raw = editLabelTable(raw, values, stats);
  /* 3. 条文表（本地规则优先） */
  raw = editClauseTable(raw, values, stats);
  /* 4. 本地没认出的部分，用上传时缓存的模型补漏映射（本地规则已写过的位置不覆盖） */
  if (aiFields && aiFields.length) raw = applyAiCellFields(raw, aiFields, values, stats, origGrid);
  if (aiTableMap) raw = editClauseTableMapped(raw, values, aiTableMap, stats, origGrid);
  return raw;
}

function leftoverTokens(xml) {
  const seen = {}, out = [];
  const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let m;
  while ((m = re.exec(xml))) {
    const key = clean(m[1]);
    if (!key || seen[key]) continue;
    seen[key] = 1;
    out.push(key);
  }
  return out;
}

async function fillBuffer(templateBuf, kind, semantic, extras) {
  const zip = await zipSafe.loadZipSafe(templateBuf, zipSafe.LIMITS.TEMPLATE);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('模板缺少 word/document.xml（不是有效的 .docx）');
  let xml = await docFile.async('string');
  const values = makeValues(kind, semantic);
  validateTemplateStructure(xml, values);
  const stats = {
    placeholders: 0, fields: 0, clauseTables: 0, clauseRows: 0, clauseCells: 0,
    headers: 0, aiFields: 0, aiTables: 0, aiClauseRows: 0, aiUsed: false,
    leftover: [], mode: 'auto'
  };
  /* 上传时缓存的大模型补漏映射：只补本地规则没认出的位置，仍是程序写 XML */
  const aiFields = (extras && Array.isArray(extras.fields)) ? extras.fields : [];
  const aiTables = (extras && Array.isArray(extras.clauseTables)) ? extras.clauseTables : [];
  const aiParaByBlock = {}, aiCellsByBlock = {}, aiTableByBlock = {};
  aiFields.forEach(function (f) {
    if (!f || f.block == null) return;
    if (f.row == null && f.col == null) aiParaByBlock[f.block] = f;
    else (aiCellsByBlock[f.block] = aiCellsByBlock[f.block] || []).push(f);
  });
  aiTables.forEach(function (t) {
    if (!t || t.block == null || aiTableByBlock[t.block] != null) return;
    aiTableByBlock[t.block] = t;
  });
  stats.aiUsed = !!(aiFields.length || aiTables.length);
  const blocks = topBlocks(xml);
  const raws = new Array(blocks.length);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'tbl') {
      raws[i] = processTable(b.raw, values, stats, aiCellsByBlock[i], aiTableByBlock[i]);
      continue;
    }
    const tr = replaceTokensInPara(b.raw, values);
    let p = b.raw, hit = false;
    if (tr.hits) { p = tr.raw; stats.placeholders += tr.hits; hit = true; }
    const lf = fillLabelPara(p, values);
    if (lf) { p = lf; stats.fields++; hit = true; }
    const af = aiParaByBlock[i];
    if (af && !hit) {
      const v = mappedValue(values, af.key);
      if (v) { p = applyMappedPara(p, v); stats.aiFields++; hit = true; }
    }
    if (hit) raws[i] = p;
  }
  if (raws.some(function (x) { return x != null; })) xml = rebuildBlocks(xml, blocks, raws);
  xml = normalizeResidualActiveX(xml);

  /* 页眉 / 页脚里的占位符 */
  const hfNames = Object.keys(zip.files).filter(function (n) {
    return /^word\/(header|footer)\d*\.xml$/i.test(n) && !zip.files[n].dir;
  });
  for (const hn of hfNames) {
    let old = '';
    try { old = await zip.file(hn).async('string'); } catch (e) { continue; }
    validateTemplateStructure(old, values);
    const r = replaceTokensInXml(old, values);
    if (r.hits) {
      zip.file(hn, r.xml);
      stats.placeholders += r.hits;
      stats.headers += r.hits;
    }
  }
  zip.file('word/document.xml', xml);
  /* 自定义模板可能带编辑保护，导出件去掉保护，方便继续在 Word 里改 */
  try {
    const stFile = zip.file('word/settings.xml');
    if (stFile) {
      const sx = await stFile.async('string');
      const nx = sx.replace(/<w:documentProtection[^>]*\/?>/g, '').replace(/<\/w:documentProtection>/g, '')
        .replace(/<w:trackRevisions\b[^>]*\/>/gi, '').replace(/<w:trackRevisions\b[^>]*>[\s\S]*?<\/w:trackRevisions>/gi, '');
      if (nx !== sx) zip.file('word/settings.xml', nx);
    }
  } catch (e) { }
  stats.leftover = leftoverTokens(xml);
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { buf: buf, stats: stats };
}

async function fillToFile(templatePath, kind, semantic, outPath, extras) {
  const buf = await fs.promises.readFile(templatePath);
  const res = await fillBuffer(buf, kind, semantic, extras);
  writeFileAtomicSync(outPath, res.buf);
  return res.stats;
}

/* ---------- 模板扫描（上传时调用） ---------- */
async function analyzeBuffer(buf) {
  const zip = await zipSafe.loadZipSafe(buf, zipSafe.LIMITS.TEMPLATE);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('模板缺少 word/document.xml（不是有效的 .docx）');
  const xml = await docFile.async('string');
  const blocks = topBlocks(xml);
  const out = {
    version: 1,
    paragraphs: 0, tables: 0,
    placeholders: [],
    fields: [],
    clauseTables: 0, clauseRows: 0,
    summary: { placeholders: 0, supportedPlaceholders: 0, fields: 0, clauseTables: 0, clauseRows: 0 },
    unsupported: templateStructureIssues(xml),
    usable: false
  };
  const phSeen = {}, fieldSeen = {};
  function addPh(key) {
    const k = clean(key);
    if (!k || phSeen[k]) return;
    phSeen[k] = 1;
    out.placeholders.push({ token: k, supported: tokenKnown(k) });
  }
  function addField(label) {
    const k = fieldByLabel(label);
    if (!k || fieldSeen[k]) return;
    fieldSeen[k] = 1;
    out.fields.push({ key: k, label: clean(label) });
  }
  function scanTextTokens(text) {
    const re = /\{\{\s*([^{}]+?)\s*\}\}/g;
    let m;
    while ((m = re.exec(text))) addPh(m[1]);
  }
  blocks.forEach(function (b) {
    if (b.type === 'p') {
      out.paragraphs++;
      const text = segText(b.raw);
      scanTextTokens(text);
      const idx = text.search(/[：:]/);
      if (idx >= 2 && idx <= 26 && !/[。；;]/.test(text.slice(0, idx)) && fieldByLabel(text.slice(0, idx))) {
        addField(text.slice(0, idx));
      }
      return;
    }
    out.tables++;
    const grid = tableGrid(b.raw);
    grid.forEach(function (row) {
      row.forEach(function (cell, ci) {
        scanTextTokens(cell);
        if (cell.indexOf('{{') >= 0) return;
        const idx = cell.search(/[：:]/);
        const label = idx >= 1 ? cell.slice(0, idx) : cell;
        if (fieldByLabel(label) && (ci + 1 < row.length || idx >= 1)) addField(label);
      });
    });
    /* 统计条文表（逐行或横排） */
    let ids = {};
    let rows = 0;
    grid.forEach(function (row) {
      let hit = '';
      row.forEach(function (cell) {
        const re = /(?:^|[^\d.])(\d+\.\d+\.\d+)(?:[^\d.]|$)/g;
        let m;
        while ((m = re.exec(cell))) { hit = m[1]; break; }
      });
      if (hit) { ids[hit] = 1; rows++; }
    });
    let maxRowIds = 0;
    grid.forEach(function (row) {
      let n = 0;
      row.forEach(function (cell) {
        if (/(?:^|[^\d.])\d+\.\d+\.\d+(?:[^\d.]|$)/.test(cell) && cell.length <= 30) n++;
      });
      if (n > maxRowIds) maxRowIds = n;
    });
    if (Object.keys(ids).length >= 1 && rows >= 1) {
      const hasHeader = grid.some(function (row) {
        return row.some(function (cell) {
          const t = classifyHeader(cell);
          return t === 'score' || t === 'status' || t === 'measure' || t === 'materials';
        });
      });
      if (hasHeader || maxRowIds >= 2) {
        out.clauseTables++;
        out.clauseRows += Math.max(rows, 1);
      }
    }
  });
  out.summary.placeholders = out.placeholders.length;
  out.summary.supportedPlaceholders = out.placeholders.filter(function (p) { return p.supported; }).length;
  out.summary.fields = out.fields.length;
  out.summary.clauseTables = out.clauseTables;
  out.summary.clauseRows = out.clauseRows;
  out.usable = out.summary.supportedPlaceholders > 0 || out.summary.fields > 0 || out.summary.clauseTables > 0;
  return out;
}

async function analyzeFile(filePath) {
  const st = await fs.promises.stat(filePath);
  if (st.size > 30 * 1024 * 1024) throw new Error('模板文件超过 30MB，请精简后再上传');
  const buf = await fs.promises.readFile(filePath);
  return analyzeBuffer(buf);
}

async function outlineForAI(templateBuf) {
  const zip = await zipSafe.loadZipSafe(templateBuf, zipSafe.LIMITS.TEMPLATE);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('模板缺少 word/document.xml（不是有效的 .docx）');
  const xml = await docFile.async('string');
  const blocks = topBlocks(xml);
  const paragraphs = [], tables = [];
  let pTotal = 0, tTotal = 0;
  blocks.forEach(function (b, i) {
    if (b.type === 'p') {
      const text = clean(segText(b.raw));
      if (!text) return;
      pTotal++;
      if (paragraphs.length < 120) paragraphs.push({ block: i, text: text.slice(0, 160) });
      return;
    }
    tTotal++;
    if (tables.length >= 12) return;
    const grid = tableGrid(b.raw);
    const colCount = grid.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    tables.push({
      block: i,
      rowCount: grid.length,
      colCount: colCount,
      rows: grid.slice(0, 6).map(function (row) {
        return row.slice(0, 12).map(function (c) { return clean(c).slice(0, 48); });
      })
    });
  });
  return {
    paragraphs: paragraphs, tables: tables, paragraphTotal: pTotal, tableTotal: tTotal,
    truncated: pTotal > paragraphs.length || tTotal > tables.length
  };
}

function aiMapMessages(kind, outline, analysis) {
  const kindName = kind === 'shenzhen' ? '深圳市绿色专篇（设计阶段）' :
    (kind === 'review' ? '绿色建筑施工图审查报告' : '绿色建筑自评估报告');
  const local = (analysis && analysis.summary) ? analysis.summary : {};
  const sys = '你是绿色建筑报告模板结构分析器。你只分析模板结构并输出 JSON 映射，不生成报告内容、不改写模板、不输出解释文字或代码围栏。';
  const schema = {
    fields: [
      { block: 0, row: null, col: null, key: 'project.name', label: '模板里的标签文字' },
      { block: 4, row: 0, col: 1, key: 'project.builder', label: '模板里的标签文字' }
    ],
    clauseTables: [
      { block: 7, mode: 'row', headerRow: 0, clauseCol: 0, columns: { score: 1, status: 2, measure: 3, materials: 4 } },
      { block: 8, mode: 'transposed', headerRow: 0, rowTypes: { '1': 'score', '2': 'measure' } }
    ]
  };
  const user = [
    '规范：GB/T 50378-2019（2024年版），模板类型：' + kindName + '。',
    '模板已先用本地规则识别了占位符、常见字段和标准条文表。请你只做“补漏”：找出本地规则可能没认出的填写位置，给出字段/条文表映射。只输出 JSON，无法确定就不输出该项。',
    '允许的字段 key 清单（只能从这里选）：\n' + AI_FIELD_CATALOG.map(function (f) { return '- ' + f.key + '：' + f.desc; }).join('\n'),
    '条文表列类型只有：score（得分/控制项结论）、status（自评结论/审查结论/是否达标）、measure（技术措施/设计说明/设计做法）、materials（证明材料/附件）、title（条文标题，只在原格为空时填）。',
    '返回 JSON 结构示例：\n' + JSON.stringify(schema),
    '规则：\n1. block 使用 outline 里的顶层 block 编号；表格 row、col 从 0 开始。\n2. fields 里，段落位置 row 和 col 填 null；表格位置必须同时给出 row 和 col，且指向真正的值单元格，不要指向标签格、表头、标题或条文号列。\n3. 只有目标单元格为空、下划线、占位提示、或很短且不含句号的示例文字时才映射；目标格已有长篇正文或固定说明时不要映射。\n4. clauseTables 只在表格包含多个条文号时输出；row 模式给 headerRow、clauseCol、columns；横排表（条文号横着排在表头行）用 transposed 模式给 headerRow、rowTypes。\n5. 不要输出得分、结论或任何报告正文内容，只输出位置到字段/列类型的映射。\n6. 只输出一个 JSON 对象，不要 markdown 代码围栏。',
    '本地规则识别摘要：' + JSON.stringify(local),
    '模板结构 outline：\n' + JSON.stringify(outline)
  ].join('\n\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: user }];
}

function parseAiMapResponse(text) {
  let s = String(text == null ? '' : text).trim().replace(/^\uFEFF/, '');
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (fence) s = fence[1].trim();
  let obj = null;
  try { obj = JSON.parse(s); }
  catch (e1) {
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { obj = JSON.parse(s.slice(a, b + 1)); } catch (e2) { }
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('模型返回的不是有效 JSON 映射');
  return {
    fields: Array.isArray(obj.fields) ? obj.fields : [],
    clauseTables: Array.isArray(obj.clauseTables) ? obj.clauseTables : []
  };
}

async function validateAiMap(templateBuf, rawMap) {
  const zip = await zipSafe.loadZipSafe(templateBuf, zipSafe.LIMITS.TEMPLATE);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('模板缺少 word/document.xml');
  const xml = await docFile.async('string');
  const blocks = topBlocks(xml);
  const gridCache = {};
  function gridOf(bi) {
    if (gridCache[bi] == null) gridCache[bi] = tableGrid(blocks[bi].raw);
    return gridCache[bi];
  }
  function isFillablePara(text) {
    const t = clean(text);
    const idx = t.search(/[：:]/);
    if (idx >= 2 && idx <= 30) {
      const tail = clean(t.slice(idx + 1));
      if (!tail || /^[_＿\s\-—－]+$/.test(tail)) return true;
      return tail.length <= 40 && !/[。；;]/.test(tail);
    }
    return /^[_＿\s\-—－]{2,}$/.test(t);
  }
  function isFillableCell(text) {
    const t = clean(text);
    if (!t) return true;
    if (/^[_＿\s\-—－]+$/.test(t)) return true;
    if (/^(点击填写|单击|请填写|填写|输入|选择一项[。.]?)$/.test(t)) return true;
    if (/^\d+\.\d+\.\d+$/.test(t)) return false;
    if (fieldByLabel(t) || classifyHeader(t)) return false;
    if (/[：:]$/.test(t)) return false;
    return t.length <= 24 && !/[。；;]/.test(t);
  }
  const fields = [], seenFields = {};
  (Array.isArray(rawMap && rawMap.fields) ? rawMap.fields : []).slice(0, 80).forEach(function (f) {
    if (!f || typeof f !== 'object') return;
    const block = toInt(f.block);
    if (!(block >= 0 && block < blocks.length)) return;
    const key = clean(f.key);
    if (!AI_FIELD_KEYS[key]) return;
    const label = clean(f.label || '').slice(0, 40);
    if (f.row == null && f.col == null) {
      if (blocks[block].type !== 'p') return;
      if (!isFillablePara(segText(blocks[block].raw))) return;
      const id = 'p' + block;
      if (seenFields[id]) return;
      seenFields[id] = 1;
      fields.push({ block: block, key: key, label: label });
      return;
    }
    if (blocks[block].type !== 'tbl') return;
    const row = toInt(f.row), col = toInt(f.col);
    const grid = gridOf(block);
    if (!(row >= 0 && row < grid.length) || !(col >= 0 && col < grid[row].length)) return;
    const cellText = clean(grid[row][col]);
    if (!isFillableCell(cellText)) return;
    if (label) {
      const lab = clean(label);
      const plainLab = lab.replace(/[（(][^）)]*[）)]\s*$/, '');
      if (cellText && (cellText === lab || cellText === plainLab)) return;
    }
    const id = 'c' + block + '_' + row + '_' + col;
    if (seenFields[id]) return;
    seenFields[id] = 1;
    fields.push({ block: block, row: row, col: col, key: key, label: label });
  });
  const clauseTables = [], seenTables = {};
  (Array.isArray(rawMap && rawMap.clauseTables) ? rawMap.clauseTables : []).slice(0, 20).forEach(function (ct) {
    if (!ct || typeof ct !== 'object') return;
    const block = toInt(ct.block);
    if (!(block >= 0 && block < blocks.length) || blocks[block].type !== 'tbl') return;
    if (seenTables[block]) return;
    const grid = gridOf(block);
    if (!grid.length) return;
    const maxCols = grid.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    const mode = ct.mode === 'transposed' ? 'transposed' : 'row';
    if (mode === 'row') {
      const hr = toInt(ct.headerRow), clauseCol = toInt(ct.clauseCol);
      if (!(hr >= 0 && hr < grid.length) || !(clauseCol >= 0 && clauseCol < maxCols)) return;
      const srcCols = (ct.columns && typeof ct.columns === 'object') ? ct.columns : {};
      const columns = {};
      Object.keys(AI_COL_TYPES).forEach(function (type) {
        const c = toInt(srcCols[type]);
        if (c >= 0 && c < maxCols && c !== clauseCol) columns[type] = c;
      });
      if (!Object.keys(columns).length) return;
      let idRows = 0;
      for (let r = hr + 1; r < Math.min(grid.length, hr + 80); r++) {
        const row = grid[r] || [];
        if (row.some(function (cell) { return /(?:^|[^\d.])\d+\.\d+\.\d+(?:[^\d.]|$)/.test(clean(cell)); })) idRows++;
      }
      if (!idRows) return;
      seenTables[block] = 1;
      clauseTables.push({ block: block, mode: 'row', headerRow: hr, clauseCol: clauseCol, columns: columns });
      return;
    }
    const hr = toInt(ct.headerRow);
    if (!(hr >= 0 && hr < grid.length)) return;
    const srcRows = (ct.rowTypes && typeof ct.rowTypes === 'object') ? ct.rowTypes : {};
    const rowTypes = {};
    Object.keys(srcRows).forEach(function (rk) {
      const r = toInt(rk), type = srcRows[rk];
      if (r > hr && r < grid.length && AI_COL_TYPES[type]) rowTypes[String(r)] = type;
    });
    if (!Object.keys(rowTypes).length) return;
    const idCols = (grid[hr] || []).filter(function (cell) {
      return /(?:^|[^\d.])\d+\.\d+\.\d+(?:[^\d.]|$)/.test(clean(cell));
    }).length;
    if (idCols < 2) return;
    seenTables[block] = 1;
    clauseTables.push({ block: block, mode: 'transposed', headerRow: hr, rowTypes: rowTypes });
  });
  return { fields: fields, clauseTables: clauseTables };
}

/* 界面帮助文案 */
function helpDocs() {
  return {
    placeholders: [
      { token: '{{项目名称}}', desc: '项目名称（也支持 {{建设单位}}、{{参与单位}}、{{审图单位}}、{{建筑类型}}、{{自评等级}}、{{项目地址}}、{{总得分}}、{{日期}}、{{项目简介}} 等）' },
      { token: '{{5.1.1.得分}}', desc: '条文得分或控制项结论；把条文号换成任意条文即可' },
      { token: '{{5.1.1.措施}}', desc: '条文主要技术措施（绿色专篇）' },
      { token: '{{5.1.1.证明材料}}', desc: '条文对应的证明材料清单' }
    ],
    autoRules: [
      '段落或表格里出现「项目名称：」「建设单位 | 」这类常见标签，且值的位置为空、下划线或占位提示时自动填入。',
      '表格里出现条文号，且表头有「得分 / 自评结论 / 审查结论 / 技术措施 / 证明材料」等列时，按条文号自动填对应内容。',
      '配置了智能识别模型时，上传模板会让模型对本地没认出的字段、表头和条文表做一次补漏；模型只返回位置映射，由本地校验后缓存，导出时不重复调用模型。',
      '固定标题、说明文字、封面图片和未识别的区域保持模板原样。'
    ]
  };
}

module.exports = {
  fillBuffer: fillBuffer,
  fillToFile: fillToFile,
  analyzeBuffer: analyzeBuffer,
  analyzeFile: analyzeFile,
  outlineForAI: outlineForAI,
  aiMapMessages: aiMapMessages,
  parseAiMapResponse: parseAiMapResponse,
  validateAiMap: validateAiMap,
  helpDocs: helpDocs,
  _internals: {
    makeValues: makeValues, resolveToken: resolveToken, fieldByLabel: fieldByLabel,
    setParaText: setParaText, setCellText: setCellText, tableGrid: tableGrid, topBlocks: topBlocks, escXml: escXml,
    editClauseTableMapped: editClauseTableMapped,
    templateStructureIssues: templateStructureIssues, validateTemplateStructure: validateTemplateStructure
  }
};