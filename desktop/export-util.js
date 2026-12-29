/* 「全部一起导出」公共工具：目标文件名规划、已存在文件检测与自动改名。
   单独成模块是为了不启动 Electron 也能回归测试文件冲突逻辑。 */
'use strict';
const fs = require('fs');
const path = require('path');

/* Windows 保留设备名：带任何扩展名（如 CON.docx）都不允许落盘 */
const WIN_RESERVED_RE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

function cleanDocxStem(raw) {
  /* 同时按 / 和 \ 取最后一段：项目名里带「..\」时不能把默认保存目录带跑偏 */
  let s = String(raw == null ? '' : raw).split(/[\\/]/).pop() || '';
  s = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.docx$/i, '');
  /* Windows 会吃掉文件名末尾的点和空格，这里先清掉；清完为空（如 "."、".."）交给 fallback */
  s = s.replace(/[. ]+$/g, '').trim();
  if (!s) return '';
  /* Windows 会把第一个点之前的部分当作设备名：CON、CON.foo、COM1.bar 都属于保留设备名 */
  const devBase = s.split('.')[0].trim();
  if (WIN_RESERVED_RE.test(devBase)) s = '_' + s;
  return s;
}

function safeDocxName(raw, fallback) {
  let stem = cleanDocxStem(raw);
  if (!stem) stem = cleanDocxStem(fallback || '导出报告.docx') || '导出报告';
  return stem + '.docx';
}

/* 按导出清单计算目标文件名：本批内部重名仍自动加（2）（3），与页面原行为一致。 */
function planTargets(dir, items, defs) {
  const used = new Set();
  return (Array.isArray(items) ? items : []).map(function (it) {
    const def = defs[it && it.kind] || {};
    const base = safeDocxName(it && it.fileName, (def.label || '报告') + '.docx');
    let name = base, seq = 2;
    while (used.has(name.toLowerCase())) {
      name = base.replace(/\.docx$/i, '（' + seq + '）.docx');
      seq++;
    }
    used.add(name.toLowerCase());
    return { kind: it.kind, item: it, name: name, path: path.join(dir, name) };
  });
}

/* 找出输出目录里已经存在的同名文件，带修改时间，方便用户确认是不是上次导出的版本。 */
function scanExisting(plans) {
  const out = [];
  (plans || []).forEach(function (p) {
    try {
      if (!fs.existsSync(p.path)) return;
      const st = fs.statSync(p.path);
      if (!st.isFile()) return;
      out.push({ kind: p.kind, name: p.name, path: p.path, mtime: st.mtimeMs || 0, size: st.size || 0 });
    } catch (e) { /* 单个文件读不到状态不阻止导出 */ }
  });
  return out;
}

/* 保留旧文件时给新文件找一个不冲突的名字：报告.docx → 报告（2）.docx → 报告（3）.docx。
   usedLower 传入本批已占用的文件名，避免新名字又和同批另一份报告撞上。 */
function uniquePathFor(dir, name, usedLower) {
  const ext = path.extname(name) || '.docx';
  const stem = name.slice(0, name.length - ext.length);
  const used = usedLower || new Set();
  let n = 2, cand = stem + '（' + n + '）' + ext;
  while (fs.existsSync(path.join(dir, cand)) || used.has(cand.toLowerCase())) {
    n++;
    cand = stem + '（' + n + '）' + ext;
  }
  used.add(cand.toLowerCase());
  return cand;
}

/* 批量导出等待排队期间，目录里新出现了用户选目录时没看到的同名文件（例如另一个窗口刚导完）：
   不能按旧的覆盖模式直接盖掉，返回自动另存的新文件名；不需要改名时返回空字符串。 */
function batchNewConflictName(dir, name, knownExistingLower, usedLower) {
  if (!knownExistingLower) return '';
  let exists = false;
  try { exists = fs.existsSync(path.join(dir, name)); } catch (e) { }
  if (!exists || knownExistingLower.has(String(name || '').toLowerCase())) return '';
  return uniquePathFor(dir, name, usedLower);
}

function fmtExistingList(existing) {
  return (existing || []).map(function (x) {
    let ts = '';
    try {
      if (x.mtime) ts = new Date(x.mtime).toLocaleString('zh-CN', { hour12: false });
    } catch (e) { }
    return '· ' + x.name + (ts ? '（' + ts + '）' : '');
  }).join('\n');
}

/* 列出输出文件夹里已有的 .docx，供选完文件夹后确认是否覆盖。
   跳过 Word 临时锁文件 ~$ 开头，按修改时间从新到旧排序。 */
function listDocx(dir, limit) {
  const files = [];
  try {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (de) {
      if (!de.isFile() || /^~\$/.test(de.name) || !/\.docx$/i.test(de.name)) return;
      try {
        const fp = path.join(dir, de.name);
        const st = fs.statSync(fp);
        if (!st.isFile()) return;
        files.push({ name: de.name, path: fp, mtime: st.mtimeMs || 0, size: st.size || 0 });
      } catch (e) { /* 单个文件读不到状态时跳过 */ }
    });
  } catch (e) { }
  files.sort(function (a, b) { return (b.mtime - a.mtime) || a.name.localeCompare(b.name, 'zh-CN'); });
  const total = files.length;
  const n = limit > 0 ? Math.min(limit, total) : total;
  return { total: total, items: files.slice(0, n), truncated: total > n };
}

function fmtDocxList(info) {
  const arr = (info && Array.isArray(info.items)) ? info.items : [];
  const lines = arr.map(function (x) {
    let ts = '';
    try {
      if (x.mtime) ts = new Date(x.mtime).toLocaleString('zh-CN', { hour12: false });
    } catch (e) { }
    return '· ' + x.name + (ts ? '（' + ts + '）' : '');
  });
  if (info && info.total > arr.length) lines.push('……其余 ' + (info.total - arr.length) + ' 个未列出');
  if (!lines.length) lines.push('（没有 Word 文档）');
  return lines.join('\n');
}

module.exports = { safeDocxName: safeDocxName, planTargets: planTargets, scanExisting: scanExisting, uniquePathFor: uniquePathFor, batchNewConflictName: batchNewConflictName, fmtExistingList: fmtExistingList, listDocx: listDocx, fmtDocxList: fmtDocxList };