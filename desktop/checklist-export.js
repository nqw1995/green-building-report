'use strict';
/* 体检 / 导出前检查清单：生成一份可直接转发的 Word（.docx）表格清单。
   只消费前端传来的检查结果，不改项目数据，不依赖任何报告模板。 */
const JSZip = require('./lib/jszip.min.js');

function xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function runXml(text, opts) {
  opts = opts || {};
  const sz = opts.size || 21;
  let rPr = '<w:rFonts w:ascii="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:hAnsi="Microsoft YaHei"/>';
  if (opts.bold) rPr += '<w:b/><w:bCs/>';
  if (opts.color) rPr += '<w:color w:val="' + opts.color + '"/>';
  rPr += '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/>';
  /* 多行说明按 \n 拆段，段间插 <w:br/>：整段塞进一个 <w:t> 时 Word 会把换行吞成一行 */
  const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
  const body = lines.map(function (ln) { return '<w:t xml:space="preserve">' + xmlEsc(ln) + '</w:t>'; }).join('<w:br/>');
  return '<w:r><w:rPr>' + rPr + '</w:rPr>' + body + '</w:r>';
}

function para(text, opts) {
  opts = opts || {};
  const after = opts.after == null ? 100 : opts.after;
  const before = opts.before || 0;
  let pPr = '<w:spacing w:before="' + before + '" w:after="' + after + '" w:line="' + (opts.line || 300) + '" w:lineRule="auto"/>';
  if (opts.align) pPr += '<w:jc w:val="' + opts.align + '"/>';
  if (opts.keepNext) pPr += '<w:keepNext/>';
  return '<w:p><w:pPr>' + pPr + '</w:pPr>' + runXml(text, opts) + '</w:p>';
}

function cellPara(text, opts) {
  const o = Object.assign({ size: 18, after: 0, line: 260 }, opts || {});
  return para(text, o);
}

function cell(text, width, opts) {
  opts = opts || {};
  let tcPr = '<w:tcW w:w="' + width + '" w:type="dxa"/><w:vAlign w:val="center"/>';
  if (opts.fill) tcPr += '<w:shd w:val="clear" w:color="auto" w:fill="' + opts.fill + '"/>';
  return '<w:tc><w:tcPr>' + tcPr + '</w:tcPr>' + cellPara(text, opts) + '</w:tc>';
}

function borderXml() {
  return '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (k) {
    return '<w:' + k + ' w:val="single" w:sz="4" w:space="0" w:color="B7C4BE"/>';
  }).join('') + '</w:tblBorders>';
}

function buildDocumentXml(data) {
  data = data || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const errors = items.filter(function (x) { return x && x.level === 'error'; }).length;
  const warns = items.filter(function (x) { return x && x.level !== 'error'; }).length;
  const modeLabel = data.mode === 'check' ? '全报告体检' : '导出前检查';
  const projectName = String(data.projectName || '').trim() || '未命名项目';
  const generatedAt = String(data.generatedAt || '').trim();

  let body = '';
  body += para('绿色建筑自评估报告 · ' + modeLabel + '清单', { size: 32, bold: true, align: 'center', after: 260, line: 380 });
  body += para('项目名称：' + projectName, { size: 21, after: 60 });
  if (generatedAt) body += para('检查时间：' + generatedAt, { size: 21, after: 60 });
  const sumText = items.length
    ? ('检查结果：共 ' + items.length + ' 项（' + (data.mode === 'check' ? '需处理' : '阻断') + ' ' + errors + ' 项，提醒 ' + warns + ' 项）')
    : '检查结果：未发现问题';
  body += para(sumText, { size: 21, after: 200 });

  if (!items.length) {
    body += para('当前项目数据未发现漏填、控制项待确认、得分冲突或识别后未更新等问题。', { size: 21, after: 100 });
  } else {
    /* A4 横向：可用宽度 14798 dxa */
    const cols = [600, 900, 1400, 800, 2600, 6000, 2498];
    const heads = ['序号', '等级', '类别', '条文', '问题', '说明', '修改记录'];
    const grid = '<w:tblGrid>' + cols.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
    let tbl = '<w:tbl><w:tblPr><w:tblW w:w="14798" w:type="dxa"/><w:tblLayout w:type="fixed"/>' + borderXml() + '</w:tblPr>' + grid;
    tbl += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + heads.map(function (h, i) {
      return cell(h, cols[i], { bold: true, fill: 'E8F0EC', size: 18 });
    }).join('') + '</w:tr>';
    items.forEach(function (it, idx) {
      it = it || {};
      const isErr = it.level === 'error';
      const lv = isErr ? (data.mode === 'check' ? '需处理' : '阻断') : '提醒';
      const w = idx % 2 ? 'F8FAF9' : '';
      tbl += '<w:tr>' +
        cell(String(idx + 1), cols[0], { fill: w }) +
        cell(lv, cols[1], { fill: w, bold: isErr, color: isErr ? 'B42318' : '8A6410' }) +
        cell(String(it.cat || ''), cols[2], { fill: w }) +
        cell(String(it.id || ''), cols[3], { fill: w }) +
        cell(String(it.title || ''), cols[4], { fill: w, bold: true }) +
        cell(String(it.detail || ''), cols[5], { fill: w }) +
        cell('', cols[6], { fill: w }) +
        '</w:tr>';
    });
    tbl += '</w:tbl>';
    body += tbl;
  }

  body += para('说明：本清单由绿色建筑自评估报告软件根据当前项目数据生成，仅用于核对与分工修改，不替代正式审查。',
    { size: 18, color: '666666', before: 260, after: 0 });
  body += '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1020" w:right="1020" w:bottom="1020" w:left="1020" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + body + '</w:body></w:document>';
}

async function packDocx(documentXml) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>');
  zip.file('word/document.xml', documentXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

async function buildChecklistDocx(data) {
  return packDocx(buildDocumentXml(data));
}

module.exports = { buildChecklistDocx, buildDocumentXml, xmlEsc, runXml, para, cell, borderXml, packDocx };