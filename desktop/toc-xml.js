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

/* 目录书签应只包住对应标题段落。模板里若书签从上一段正文/空段开始（例如 _Toc17273262
   从 8.1.8 正文一路跨到 8.2 评分项标题），Word/WPS 用 PAGEREF 取的是书签起始页，而按书签
   Range 取页会得到结束页，导致目录显示页码与点击跳转/重新更新域后的页码错一页。
   这里把被目录 PAGEREF 引用、但跨段落的书签起点移到其结束段落（标题段落）开头。 */
function normalizeTocBookmarksXml(xml) {
  const src = String(xml || '');
  const names = new Set(collectTocBookmarks(src));
  if (!names.size) return { xml: src, moved: 0, names: [] };
  const paras = [];
  const paraRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let pm;
  while ((pm = paraRe.exec(src))) paras.push({ s: pm.index, xml: pm[0] });
  const starts = new Map(), ends = new Map();
  paras.forEach(function (p, idx) {
    let sm;
    const sre = /<w:bookmarkStart\b[^>]*\/>/g;
    while ((sm = sre.exec(p.xml))) {
      const tag = sm[0];
      const idm = /\bw:id="([^"]+)"/.exec(tag);
      const nm = /\bw:name="([^"]+)"/.exec(tag);
      if (!idm || !nm) continue;
      starts.set(idm[1], { name: nm[1], paraIdx: idx, tag: tag, offset: sm.index });
    }
    const ere = /<w:bookmarkEnd\b[^>]*\/>/g;
    while ((sm = ere.exec(p.xml))) {
      const idm = /\bw:id="([^"]+)"/.exec(sm[0]);
      if (idm && !ends.has(idm[1])) ends.set(idm[1], idx);
    }
  });
  const edits = [], movedNames = [];
  starts.forEach(function (st, id) {
    if (!names.has(st.name)) return;
    const endIdx = ends.get(id);
    if (endIdx == null || endIdx === st.paraIdx) return;
    const sp = paras[st.paraIdx], ep = paras[endIdx];
    const openM = /^<w:p(?:\s[^>]*)?>/.exec(ep.xml);
    if (!openM) return;
    let insertAt = ep.s + openM[0].length;
    const pprM = /^<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>|^<w:pPr\s*\/>/.exec(ep.xml.slice(openM[0].length));
    if (pprM) insertAt += pprM[0].length;
    edits.push({ pos: sp.s + st.offset, del: st.tag.length, text: '' });
    edits.push({ pos: insertAt, del: 0, text: st.tag });
    movedNames.push(st.name);
  });
  if (!edits.length) return { xml: src, moved: 0, names: [] };
  edits.sort(function (a, b) { return b.pos - a.pos; });
  let out = src;
  edits.forEach(function (e) { out = out.slice(0, e.pos) + e.text + out.slice(e.pos + e.del); });
  return { xml: out, moved: movedNames.length, names: movedNames };
}

/* 从目录 PAGEREF 域的缓存结果中读出 {书签名: 页码}，供“版式未变时复用上次导出页码”使用 */
function extractTocPagesXml(xml) {
  const map = {};
  const re = new RegExp(PAGEREF_FIELD_RE.source, 'g');
  let m;
  while ((m = re.exec(String(xml || '')))) {
    const name = normBookmarkName(m[2]);
    const tm = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/.exec(m[3] || '');
    const val = tm ? String(tm[1] || '').trim() : '';
    if (name && /^\d+$/.test(val)) map[name] = val;
  }
  return map;
}

/* 去掉目录 PAGEREF 的缓存页码结果（保留域指令和书签），用于比较“版式内容是否完全一致”；
   仅缓存页码不同的两次导出，不应重新跑一遍 WPS/Word 分页。 */
function stripTocResultXml(xml) {
  const re = new RegExp(PAGEREF_FIELD_RE.source, 'g');
  return String(xml || '').replace(re, function (all, head, rawName, result, end) {
    return head + end;
  });
}

/* 版式签名：先收紧跨段目录书签，再去掉目录缓存页码；签名一致代表正文/样式/书签版式完全相同 */
function tocLayoutSignature(xml) {
  return stripTocResultXml(normalizeTocBookmarksXml(xml).xml);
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
  normalizeTocBookmarksXml: normalizeTocBookmarksXml,
  extractTocPagesXml: extractTocPagesXml,
  stripTocResultXml: stripTocResultXml,
  tocLayoutSignature: tocLayoutSignature,
  applyTocPagesXml: applyTocPagesXml
};