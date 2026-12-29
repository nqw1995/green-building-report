'use strict';
/* 证明材料汇总表：只消费前端按条文汇总好的已勾选证明材料与附件行，
   不改项目数据、不依赖任何报告模板。 */
const { para, cell, borderXml, packDocx } = require('./checklist-export.js');

function buildMaterialsXml(data) {
  data = data || {};
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const projectName = String(data.projectName || '').trim() || '未命名项目';
  const generatedAt = String(data.generatedAt || '').trim();
  const INDUSTRIAL = data.stdId === 'gb50878-2013' || data.mode === 'industrial';
  const title = INDUSTRIAL ? '绿色工业建筑自评估报告 · 实际提交材料汇总表' : '绿色建筑自评估报告 · 证明材料汇总表';
  const matCount = data.matCount != null ? (+data.matCount || 0) : rows.length;
  const attCount = data.attCount != null ? (+data.attCount || 0) : rows.length;

  let body = '';
  body += para(title, { size: 32, bold: true, align: 'center', after: 260, line: 380 });
  body += para('项目名称：' + projectName, { size: 21, after: 60 });
  if (generatedAt) body += para('导出时间：' + generatedAt, { size: 21, after: 60 });
  if (INDUSTRIAL) {
    body += para('汇总结果：共 ' + rows.length + ' 条条文，实际提交材料 ' + attCount + ' 条', { size: 21, after: 200 });
  } else {
    body += para('汇总结果：共 ' + rows.length + ' 条条文，已勾选证明材料 ' + matCount + ' 项，附件记录 ' + attCount + ' 条',
      { size: 21, after: 200 });
  }

  if (!rows.length) {
    body += para(INDUSTRIAL ? '当前项目尚未填写实际提交材料。' : '当前项目尚未勾选证明材料，也未填写实际提交材料。', { size: 21, after: 100 });
  } else {
    /* A4 横向：可用宽度 14798 dxa */
    const cols = INDUSTRIAL ? [600, 1100, 4200, 8898] : [500, 800, 2300, 5200, 5998];
    const heads = INDUSTRIAL ? ['序号', '条文号', '条文名称', '实际提交材料'] : ['序号', '条文号', '条文名称', '已勾选证明材料', '附件记录'];
    const grid = '<w:tblGrid>' + cols.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
    let tbl = '<w:tbl><w:tblPr><w:tblW w:w="14798" w:type="dxa"/><w:tblLayout w:type="fixed"/>' + borderXml() + '</w:tblPr>' + grid;
    tbl += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + heads.map(function (h, i) {
      return cell(h, cols[i], { bold: true, fill: 'E8F0EC', size: 18 });
    }).join('') + '</w:tr>';
    rows.forEach(function (it, idx) {
      it = it || {};
      const w = idx % 2 ? 'F8FAF9' : '';
      if (INDUSTRIAL) {
        tbl += '<w:tr>' +
          cell(String(idx + 1), cols[0], { fill: w, align: 'center', size: 17 }) +
          cell(String(it.id || ''), cols[1], { fill: w, bold: true, size: 18 }) +
          cell(String(it.title || ''), cols[2], { fill: w, size: 18 }) +
          cell(String(it.attachments || '—'), cols[3], { fill: w, size: 17 }) +
          '</w:tr>';
      } else {
        tbl += '<w:tr>' +
          cell(String(idx + 1), cols[0], { fill: w, align: 'center', size: 17 }) +
          cell(String(it.id || ''), cols[1], { fill: w, bold: true, size: 18 }) +
          cell(String(it.title || ''), cols[2], { fill: w, size: 18 }) +
          cell(String(it.materials || '—'), cols[3], { fill: w, size: 17 }) +
          cell(String(it.attachments || '—'), cols[4], { fill: w, size: 17 }) +
          '</w:tr>';
      }
    });
    tbl += '</w:tbl>';
    body += tbl;
  }

  body += para(INDUSTRIAL
    ? '说明：本表按条文号汇总当前报告中已填写的“实际提交材料”，仅用于提资与核对，不替代正式审查。'
    : '说明：本表按条文号汇总当前报告中已勾选的“证明材料”和已填写的“实际提交材料”，仅用于提资与核对，不替代正式审查。',
    { size: 18, color: '666666', before: 260, after: 0 });
  body += '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1020" w:right="1020" w:bottom="1020" w:left="1020" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' + body + '</w:body></w:document>';
}

async function buildMaterialsDocx(data) {
  return packDocx(buildMaterialsXml(data));
}

module.exports = { buildMaterialsDocx, buildMaterialsXml };