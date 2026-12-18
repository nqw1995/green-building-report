'use strict';
/* 国家绿色建筑施工图审查报告 模板填充（深圳市 GB/T 50378-2019 2024 修订版设计评价表式）。
   填封面、2.1 项目自评得分情况、3.1~3.6 各章得分标题与条文自评实际得分/审查结论；
   2.2 项目效果图表格与其余文字保持原样。 */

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
function oneLine(s) {
  return clean(s).replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
function unitText(s) {
  return clean(s).split(/\n+/).map(function (x) { return clean(x); }).filter(Boolean).join('、');
}

/* 取一段 XML 内所有 <w:t> 拼成的纯文本（忽略 <w:sym> 复选框符号） */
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
/* 日期在 VML 文本框里，且同一段还带分页符：只合并/替换 <w:t> 文字，保留文本框位置和分页 */
function setDateText(pRaw, text) {
  let first = true;
  const out = pRaw.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, function (all, open, inner, close) {
    if (!first) return open + close;
    first = false;
    return open + escXml(text) + close;
  });
  return first ? setParaText(pRaw, text) : out;
}
/* 参与单位多行时：顶对齐首行，并给这一行上下留出内边距，避免标签贴在末行、文字顶住边框 */
function prettifyCoverRow(tblRaw, labelNeedle, lineCount) {
  if (lineCount < 2) return tblRaw;
  const rows = rowRanges(tblRaw);
  let target = null;
  for (const r of rows) {
    const cells = cellRanges(r.raw);
    if (cells.length && segText(cells[0].raw).replace(/\s+/g, '').indexOf(labelNeedle) >= 0) { target = r; break; }
  }
  if (!target) return tblRaw;
  let rw = target.raw
    .replace(/(<w:tblCellMar>[\s\S]*?)<w:top w:w="0" w:type="dxa"\/>([\s\S]*?)<w:bottom w:w="0" w:type="dxa"\/>/,
      '$1<w:top w:w="100" w:type="dxa"/>$2<w:bottom w:w="100" w:type="dxa"/>')
    .replace(/<w:vAlign w:val="bottom"\/>/g, '<w:vAlign w:val="top"/>');
  return tblRaw.slice(0, target.start) + rw + tblRaw.slice(target.end);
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
    /* 同格多次编辑时以后写为准 */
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

function fmtNum(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const n = Number(s);
  if (!isFinite(n)) return s;
  return String(Math.round(n * 100) / 100).replace(/\.0+$/, '');
}
function clauseIdOf(s) {
  const m = /(\d+\.\d+\.\d+)/.exec(String(s || ''));
  return m ? m[1] : '';
}
function nowMonth() {
  const d = new Date();
  return d.getFullYear() + '年' + String(d.getMonth() + 1).padStart(2, '0') + '月';
}
function starBoxes(names, star, cls) {
  return names.map(function (name, i) {
    const on = star === i + 1;
    return (on ? '☑' : '□') + name + (cls || '');
  }).join('');
}
function typeBoxes(key) {
  return (key === 'r' ? '☑居建' : '□居建') + (key === 'p' ? '☑公建' : '□公建') + (key === 'mix' ? '☑混合功能' : '□混合功能');
}

function isCoverTable(grid) {
  return grid.some(function (r) { return r.join('').indexOf('申报星级') >= 0; }) &&
    grid.some(function (r) { return r.join('').indexOf('项目名称：') >= 0; });
}
function isSummaryTable(grid) {
  return grid.some(function (r) { return clean(r[0]) === '申报单位'; }) &&
    grid.some(function (r) { return r.join('').indexOf('总得分') >= 0; });
}
function isEffectTable(grid, raw) {
  return grid.length === 1 && grid[0].length === 1 && clean(grid[0][0]) === '' &&
    /<w:trHeight\b/.test(raw) && /w:w="6368"/.test(raw);
}
function summaryHeader(grid) {
  const hi = grid.findIndex(function (r) { return r.some(function (c) { return clean(c) === '条文号'; }); });
  if (hi < 0) return null;
  const head = grid[hi];
  const idCol = head.findIndex(function (c) { return clean(c) === '条文号'; });
  const scoreCol = head.findIndex(function (c) { return /自评实际(?:得分|分数)/.test(clean(c).replace(/\s+/g, '')); });
  const reviewCol = head.findIndex(function (c) { return clean(c).replace(/\s+/g, '') === '审查结论'; });
  if (scoreCol < 0 || reviewCol < 0) return null;
  return { hi: hi, idCol: idCol, scoreCol: scoreCol, reviewCol: reviewCol };
}

function editCoverTable(tblRaw, data) {
  const grid = tableGrid(tblRaw);
  const cover = data.cover || {};
  const star = +cover.star || 0;
  let partners = cover.partners != null ? String(cover.partners) : [cover.designUnit, cover.consultUnit].filter(Boolean).join('\n');
  partners = partners.replace(/\r/g, '').split(/\n+/).map(clean).filter(Boolean).join('\n');
  const edits = [];
  grid.forEach(function (row, ri) {
    const label = clean(row[0]);
    if (label.indexOf('项目名称') >= 0) edits.push({ r: ri, c: 1, text: oneLine(cover.name) });
    else if (label.indexOf('建设单位名称') >= 0) edits.push({ r: ri, c: 1, text: unitText(cover.builder) });
    else if (label.indexOf('参与单位名称') >= 0) edits.push({ r: ri, c: 1, text: partners });
    else if (label.indexOf('审图单位名称') >= 0) edits.push({ r: ri, c: 1, text: unitText(cover.reviewUnit) });
    else if (label.indexOf('申报星级') >= 0) {
      if (row.length >= 4) {
        edits.push({ r: ri, c: 1, text: (star === 1 ? '☑' : '□') + '一星' });
        edits.push({ r: ri, c: 2, text: (star === 2 ? '☑' : '□') + '二星' });
        edits.push({ r: ri, c: 3, text: (star === 3 ? '☑' : '□') + '三星' });
      } else if (row.length >= 2) {
        edits.push({ r: ri, c: 1, text: starBoxes(['一星', '二星', '三星'], star) });
      }
    }
  });
  let out = applyTableEdits(tblRaw, edits);
  out = prettifyCoverRow(out, '参与单位名称', partners ? partners.split('\n').length : 0);
  return out;
}

function editSummaryTable(tblRaw, data) {
  const grid = tableGrid(tblRaw);
  const cover = data.cover || {};
  const proj = data.project || {};
  const sum = data.summary || {};
  const chapters = data.chapters || {};
  const star = +cover.star || 0;
  const edits = [];
  grid.forEach(function (row, ri) {
    const label = clean(row[0]);
    if (label === '项目名称') edits.push({ r: ri, c: 1, text: oneLine(proj.name != null ? proj.name : cover.name) });
    else if (label === '申报单位') edits.push({ r: ri, c: 1, text: unitText(proj.builder != null ? proj.builder : cover.builder) });
    else if (label === '建筑类型') edits.push({ r: ri, c: 1, text: typeBoxes(proj.typeKey || '') });
    else if (label === '评价阶段') edits.push({ r: ri, c: 1, text: '☑设计预评价□竣工评价' });
    else if (label === '绿色建筑等级') edits.push({ r: ri, c: 1, text: starBoxes(['一星级', '二星级', '三星级'], star) });
    else if (label === '建筑面积') edits.push({ r: ri, c: 1, text: oneLine(proj.areaText) });
    else if (label === '得分' && row.length >= 7) {
      edits.push({ r: ri, c: 1, text: fmtNum(sum.base != null ? sum.base : 400) || '0' });
      ['4', '5', '6', '7', '8'].forEach(function (code, i) {
        const ch = chapters[code];
        edits.push({ r: ri, c: 2 + i, text: fmtNum(ch != null ? ch : 0) || '0' });
      });
    } else if (row.some(function (c) { return clean(c) === '加分项'; }) &&
               row.some(function (c) { return clean(c) === '得分'; })) {
      const ci = row.length - 1;
      edits.push({ r: ri, c: ci, text: fmtNum(sum.bonus != null ? sum.bonus : 0) || '0' });
    } else if (label.indexOf('总得分') >= 0) {
      const ci = row.length >= 3 ? 2 : row.length - 1;
      edits.push({ r: ri, c: ci, text: fmtNum(sum.q != null ? sum.q : 0) || '0' });
    }
  });
  return applyTableEdits(tblRaw, edits);
}

function parseEffectImage(data) {
  let url = '';
  let fallbackExt = 'png';
  if (typeof data === 'string') url = data.trim();
  else if (data && typeof data === 'object') {
    url = String(data.data || data.dataUrl || '').trim();
    fallbackExt = String(data.ext || 'png').toLowerCase().replace(/^jpeg$/, 'jpg');
  }
  const m = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,([\s\S]+)$/i.exec(url);
  if (!m) return null;
  let buf;
  try { buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64'); } catch (e) { return null; }
  if (!buf || !buf.length) return null;
  let ext = fallbackExt;
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) ext = 'jpg';
  else if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) ext = 'png';
  else if (buf.length >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) ext = 'gif';
  else if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4D) ext = 'bmp';
  else if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') ext = 'webp';
  if (['jpg', 'png', 'gif', 'bmp', 'webp'].indexOf(ext) < 0) ext = 'png';
  const mime = /^data:image\/(png|jpe?g|gif|webp|bmp);/i.exec(url)[1].toLowerCase();
  if (!/^data:image\/(png|jpe?g|gif|webp|bmp);base64,/i.test(url)) return null;
  return { buf: buf, ext: ext, mime: mime };
}

function jpegExifOrientation(buf, start, end) {
  if (end - start < 14 || buf.toString('ascii', start, start + 6) !== 'Exif\0\0') return 1;
  const tiff = start + 6;
  const le = buf[tiff] === 0x49 && buf[tiff + 1] === 0x49;
  const be = buf[tiff] === 0x4D && buf[tiff + 1] === 0x4D;
  if (!le && !be) return 1;
  const u16 = off => le ? buf.readUInt16LE(off) : buf.readUInt16BE(off);
  const u32 = off => le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
  if (tiff + 8 > end) return 1;
  const ifdOff = u32(tiff + 4);
  const ifd = tiff + ifdOff;
  if (ifd + 2 > end) return 1;
  const entries = u16(ifd);
  for (let n = 0; n < entries; n++) {
    const pos = ifd + 2 + n * 12;
    if (pos + 12 > end) break;
    if (u16(pos) === 0x0112) return u16(pos + 8);
  }
  return 1;
}

/* PNG / JPEG / GIF / BMP / WebP 像素尺寸；JPEG 带 EXIF 旋转时交换宽高，拿不到尺寸退回 1200x800 */
function imageSize(buf) {
  function ok(w, h) { return (w > 0 && h > 0) ? { w: w, h: h } : { w: 1200, h: 800 }; }
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) return ok(buf.readUInt32BE(16), buf.readUInt32BE(20));
  if (buf.length >= 10 && buf.toString('ascii', 0, 4) === 'GIF8') return ok(buf.readUInt16LE(6), buf.readUInt16LE(8));
  if (buf.length >= 26 && buf[0] === 0x42 && buf[1] === 0x4D) {
    const dib = buf.readUInt32LE(14);
    if (dib === 12 && buf.length >= 22) return ok(buf.readUInt16LE(18), buf.readUInt16LE(20));
    if (dib >= 40 && buf.length >= 26) return ok(Math.abs(buf.readInt32LE(18)), Math.abs(buf.readInt32LE(22)));
  }
  if (buf.length >= 20 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const form = buf.toString('ascii', 12, 16);
    if (form === 'VP8X' && buf.length >= 30) {
      return ok(
        1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
        1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
      );
    }
    if (form === 'VP8L' && buf.length >= 25) {
      const bits = (buf[21] | (buf[22] << 8) | (buf[23] << 16) | (buf[24] << 24)) >>> 0;
      return ok(1 + (bits & 0x3FFF), 1 + ((bits >>> 14) & 0x3FFF));
    }
    if (form === 'VP8 ' && buf.length >= 30) {
      if (buf[23] === 0x9D && buf[24] === 0x01 && buf[25] === 0x2A) {
        return ok(buf.readUInt16LE(26) & 0x3FFF, buf.readUInt16LE(28) & 0x3FFF);
      }
    }
  }
  if (buf.length > 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let i = 2, orient = 1;
    while (i < buf.length - 1) {
      if (buf[i] !== 0xFF) { i++; continue; }
      while (i < buf.length && buf[i] === 0xFF) i++;
      if (i >= buf.length) break;
      const marker = buf[i++];
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD9)) {
        if (marker === 0xD9) break;
        continue;
      }
      if (i + 2 > buf.length) break;
      const len = buf.readUInt16BE(i);
      if (len < 2 || i + len > buf.length) break;
      if (marker === 0xE1 && orient === 1) orient = jpegExifOrientation(buf, i + 2, i + len);
      if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
        if (i + 7 <= buf.length) {
          const h = buf.readUInt16BE(i + 3), w = buf.readUInt16BE(i + 5);
          return (orient >= 5 && orient <= 8) ? ok(h, w) : ok(w, h);
        }
        break;
      }
      i += len;
    }
  }
  return { w: 1200, h: 800 };
}

function imageXml(rid, cx, cy, id, name) {
  return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>'
    + '<w:drawing xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    + ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<wp:inline distT="0" distB="0" distL="114300" distR="114300">'
    + '<wp:extent cx="' + cx + '" cy="' + cy + '"/>'
    + '<wp:effectExtent l="0" t="0" r="0" b="0"/>'
    + '<wp:docPr id="' + id + '" name="Picture ' + id + '"/>'
    + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
    + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + escXml(name) + '"/><pic:cNvPicPr/></pic:nvPicPr>'
    + '<pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
    + '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>'
    + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
    + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

function insertEffectImage(tblRaw, imgXml) {
  const rows = rowRanges(tblRaw);
  if (!rows.length) return tblRaw;
  const cells = cellRanges(rows[0].raw);
  if (!cells.length) return tblRaw;
  const c = cells[0];
  const open = (/^<w:tc\b[^>]*>/.exec(c.raw) || ['<w:tc>'])[0];
  const tcPrM = /<w:tcPr>[\s\S]*?<\/w:tcPr>/.exec(c.raw);
  const tcPr = tcPrM ? tcPrM[0] : '';
  const newCell = open + tcPr + imgXml + '</w:tc>';
  const newRow = rows[0].raw.slice(0, c.start) + newCell + rows[0].raw.slice(c.end);
  return tblRaw.slice(0, rows[0].start) + newRow + tblRaw.slice(rows[0].end);
}

function editClauseTable(tblRaw, data) {
  const grid = tableGrid(tblRaw);
  const info = summaryHeader(grid);
  if (!info) return { raw: tblRaw, stats: { clauses: 0, controls: 0, preNo: 0, scoreRows: 0 } };
  const rows = rowRanges(tblRaw);
  const clauses = data.clauses || {};
  const edits = [];
  const stats = { clauses: 0, controls: 0, preNo: 0, scoreRows: 0 };
  const headCount = grid[info.hi].length;
  let curId = '';
  for (let ri = info.hi + 1; ri < grid.length; ri++) {
    const row = grid[ri];
    const id = clauseIdOf(row[1]);
    if (id) curId = id;
    if (!id || !curId || !clauses[curId]) continue;
    const cells = cellRanges(rows[ri].raw);
    const offset = row.length - headCount;
    const sc = info.scoreCol + offset;
    const rc = info.reviewCol + offset;
    if (sc < 0 || rc < 0 || sc >= cells.length || rc >= cells.length) continue;
    const cd = clauses[curId];
    let selfText = '', reviewText = '';
    if (cd.kind === 'control') {
      if (cd.status === 'y') { selfText = '满足'; reviewText = '满足'; }
      else if (cd.status === 'n') { selfText = '不满足'; reviewText = '不满足'; }
      else { selfText = ''; reviewText = ''; }
      stats.controls++;
    } else if (cd.kind === 'preNo') {
      selfText = '/'; reviewText = '/';
      stats.preNo++;
    } else {
      /* 模板里原有斜杠的（不参评/不适用）保留，不覆盖 */
      const curSelf = clean(row[info.scoreCol + offset]);
      const curRev = clean(row[info.reviewCol + offset]);
      if (curSelf === '/' || curRev === '/') continue;
      const t = fmtNum(cd.score != null ? cd.score : 0) || '0';
      selfText = t; reviewText = t;
      stats.scoreRows++;
    }
    edits.push({ r: ri, c: sc, text: selfText });
    edits.push({ r: ri, c: rc, text: reviewText });
    stats.clauses++;
  }
  return { raw: applyTableEdits(tblRaw, edits), stats: stats };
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
    cover: 0, summary: 0, chapterHeadings: 0, clauseTables: 0,
    clauses: 0, controls: 0, preNo: 0, scoreRows: 0, effectImage: false, warnings: []
  };
  const chapters = data.chapters || {};
  const clauses = data.clauses || {};
  const transforms = new Array(blocks.length);
  const dateLabel = clean(data.dateLabel) || nowMonth();

  /* 二、项目效果图：取软件里已上传的第 1 张项目效果图写入 2.2 表格 */
  const imgInfo = parseEffectImage(data.effectImage);
  let effectXml = '', effectRid = '', effectMedia = '';
  if (imgInfo) {
    const relsFile = zip.file('word/_rels/document.xml.rels');
    let relsNow = relsFile ? await relsFile.async('string') : '';
    let maxRid = 0;
    relsNow.replace(/Id="rId(\d+)"/g, function (_, n) { maxRid = Math.max(maxRid, +n); return _; });
    effectRid = 'rId' + (maxRid + 1);
    let maxDocPr = 0;
    xml.replace(/<wp:docPr\b[^>]*\bid="(\d+)"/g, function (_, n) { maxDocPr = Math.max(maxDocPr, +n); return _; });
    const picId = maxDocPr + 1;
    effectMedia = 'review_effect_' + picId + '.' + imgInfo.ext;
    const sz = imageSize(imgInfo.buf);
    let cx = sz.w * 9525, cy = sz.h * 9525;
    const maxW = Math.round(9.0 * 360000), maxH = Math.round(6.0 * 360000);
    if (cx > maxW) { cy = cy * maxW / cx; cx = maxW; }
    if (cy > maxH) { cx = cx * maxH / cy; cy = maxH; }
    effectXml = imageXml(effectRid, Math.round(cx), Math.round(cy), picId, '项目效果图');
  }

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === 'tbl') {
      const grid = tableGrid(b.raw);
      if (isCoverTable(grid)) {
        transforms[i] = function (raw) { stats.cover++; return editCoverTable(raw, data); };
      } else if (isSummaryTable(grid)) {
        transforms[i] = function (raw) { stats.summary++; return editSummaryTable(raw, data); };
      } else if (isEffectTable(grid, b.raw)) {
        if (effectXml) {
          stats.effectImage = true;
          transforms[i] = function (raw) { return insertEffectImage(raw, effectXml); };
        }
      } else if (summaryHeader(grid)) {
        const r = editClauseTable(b.raw, data);
        if (r.stats.clauses > 0) {
          stats.clauseTables++;
          ['clauses', 'controls', 'preNo', 'scoreRows'].forEach(function (k) { stats[k] += r.stats[k]; });
          const nr = r.raw;
          transforms[i] = function () { return nr; };
        }
      }
      continue;
    }
    const raw = b.raw;
    const t = segText(raw).trim();
    if (!t) continue;

    /* 报告月份 */
    if (/^\d{4}年\d{1,2}月$/.test(t)) {
      if (t !== dateLabel) {
        const nr = setDateText(raw, dateLabel);
        transforms[i] = function () { return nr; };
        stats.cover++;
      }
      continue;
    }

    /* 章标题：自评实际得分（Q1实）：36 总分：100 / （QA）：32 */
    const hm = /自评实际得分（Q([1-5A])(?:实)?）：/.exec(t);
    if (hm) {
      const code = hm[1] === 'A' ? '9' : String(parseInt(hm[1], 10) + 3);
      if (chapters[code] != null) {
        const nt = t.replace(/(自评实际得分（Q[1-5A](?:实)?）：)\s*[\d.]*\s*/, '$1' + fmtNum(chapters[code]) + ' ');
        if (nt !== t) {
          const nr = setParaText(raw, nt);
          transforms[i] = function () { return nr; };
          stats.chapterHeadings++;
        }
      }
      continue;
    }
  }
  if (transforms.some(Boolean)) xml = rebuildBlocks(xml, blocks, transforms);
  zip.file('word/document.xml', xml);
  /* 模板可能带表单保护，导出件去掉保护以便继续在 Word 里编辑 */
  try {
    const stFile = zip.file('word/settings.xml');
    if (stFile) {
      const sx = await stFile.async('string');
      const nx = sx.replace(/<w:documentProtection[^>]*\/?>/g, '').replace(/<\/w:documentProtection>/g, '');
      if (nx !== sx) zip.file('word/settings.xml', nx);
    }
  } catch (eSt) { }
  const hasEffect = !!(imgInfo && stats.effectImage);
  if (hasEffect) {
    zip.file('word/media/' + effectMedia, imgInfo.buf);
    let rels = await zip.file('word/_rels/document.xml.rels').async('string');
    if (rels.indexOf('</Relationships>') >= 0) {
      rels = rels.replace('</Relationships>',
        '<Relationship Id="' + effectRid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + effectMedia + '"/></Relationships>');
    } else {
      rels += '<Relationship Id="' + effectRid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + effectMedia + '"/>';
    }
    zip.file('word/_rels/document.xml.rels', rels);
    let ct = await zip.file('[Content_Types].xml').async('string');
    const extName = imgInfo.ext === 'jpg' ? 'jpeg' : imgInfo.ext;
    if (!(new RegExp('<Default Extension="' + imgInfo.ext + '"', 'i').test(ct))) {
      ct = ct.replace(/(<Types\b[^>]*>)/, '$1<Default Extension="' + imgInfo.ext + '" ContentType="image/' + extName + '"/>');
      zip.file('[Content_Types].xml', ct);
    }
  }
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  try {
    const { verifyDocx } = require('./docx-engine');
    const vr = await verifyDocx(buf, { newMedia: hasEffect ? ['word/media/' + effectMedia] : [] });
    if (vr && vr.ok === false) throw new Error('导出校验失败：' + (vr.errors || []).join('；'));
  } catch (e) {
    if (e && /导出校验失败/.test(String(e.message || e))) throw e;
  }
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

module.exports = {
  fillBuffer, fillTemplate,
  _test: { segText, tableGrid, editCoverTable, editSummaryTable, editClauseTable, starBoxes, typeBoxes, escXml, imageSize }
};