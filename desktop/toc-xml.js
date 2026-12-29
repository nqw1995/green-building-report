'use strict';
/* Word 目录 PAGEREF 域解析与回写（纯字符串处理，不做读写文件，主进程与 worker 共用）。 */
const PAGEREF_INSTR_RE = /<w:instrText\b[^>]*>\s*PAGEREF\s+([^\s<]+)[^<]*<\/w:instrText>/g;
const PAGEREF_FIELD_RE = /(<w:instrText\b[^>]*>\s*PAGEREF\s+([^\s<]+)[^<]*<\/w:instrText>[\s\S]*?<w:fldChar\b[^>]*w:fldCharType="separate"[^>]*\/?>)([\s\S]*?)(<w:fldChar\b[^>]*w:fldCharType="end"[^>]*\/?>)/g;

function normBookmarkName(s) {
  return String(s == null ? '' : s).trim().replace(/^["']|["']$/g, '');
}
function escXml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 收集文档里所有目录 PAGEREF 指向的书签名（保持出现顺序，去重） */
function collectTocBookmarks(xml) {
  const out = [], seen = new Set();
  let m;
  PAGEREF_INSTR_RE.lastIndex = 0;
  while ((m = PAGEREF_INSTR_RE.exec(String(xml || '')))) {
    const name = normBookmarkName(m[1]);
    if (name && !seen.has(name)) { seen.add(name); out.push(name); }
  }
  return out;
}

/* 把页码写回 PAGEREF 域的缓存结果（保留所在 run 的字体格式，只改 <w:t> 文本） */
function applyTocPagesXml(xml, pages) {
  const map = pages || {};
  let updated = 0;
  const missing = [];
  const out = String(xml || '').replace(PAGEREF_FIELD_RE, function (all, head, rawName, result, end) {
    const name = normBookmarkName(rawName);
    if (!Object.prototype.hasOwnProperty.call(map, name)) { if (missing.indexOf(name) < 0) missing.push(name); return all; }
    const val = String(map[name]).trim();
    if (!/^\d+$/.test(val)) { if (missing.indexOf(name) < 0) missing.push(name); return all; }
    let wrote = false;
    const newResult = result.replace(/<w:t(\s[^>]*)?>[\s\S]*?<\/w:t>/g, function (mt, attrs) {
      if (!wrote) {
        wrote = true;
        return '<w:t' + (attrs || ' xml:space="preserve"') + '>' + escXml(val) + '</w:t>';
      }
      return '<w:t' + (attrs || '') + '></w:t>';
    });
    if (!wrote) { if (missing.indexOf(name) < 0) missing.push(name); return all; }
    updated++;
    return head + newResult + end;
  });
  return { xml: out, updated: updated, missing: missing };
}

module.exports = {
  normBookmarkName: normBookmarkName,
  collectTocBookmarks: collectTocBookmarks,
  applyTocPagesXml: applyTocPagesXml
};