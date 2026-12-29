/* GB/T 50378-2024 源数据入口：章节数据拆到 app/data/*.js，按 manifest.dataParts 顺序先加载，
   本文件只负责组装并保持 window.GB_DATA 顶层结构（meta / chapters / clauses）与拆分前一致。 */
(function () {
  'use strict';
  var clauses = [];
  var parts = window.GB_DATA_CHAPTER_CLAUSES || [];
  for (var i = 0; i < parts.length; i++) {
    if (Array.isArray(parts[i])) clauses = clauses.concat(parts[i]);
  }
  window.GB_DATA = {
    meta: window.GB_DATA_META || null,
    chapters: window.GB_DATA_CHAPTERS || [],
    clauses: clauses
  };
  try { delete window.GB_DATA_META; delete window.GB_DATA_CHAPTERS; delete window.GB_DATA_CHAPTER_CLAUSES; } catch (e) { }
})();
