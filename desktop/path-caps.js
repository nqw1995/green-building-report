'use strict';
/* 主进程文件/目录能力表：只允许渲染层访问用户通过系统对话框、拖拽（preload 真实 File）或
   系统启动参数明确交给应用的路径，避免渲染层直接传任意本机路径读取/写入。
   路径按绝对路径规范化（Windows 忽略大小写）；表满时淘汰最早授予的条目。 */
const path = require('path');

function normKey(p) {
  let s = path.resolve(String(p || ''));
  if (process.platform === 'win32') s = s.toLowerCase();
  return s;
}
function insideDir(child, dir) {
  const c = normKey(child), d = normKey(dir);
  return c === d || c.startsWith(d + path.sep);
}
function createPathCaps(opts) {
  const max = Math.max(16, Number(opts && opts.max) || 2000);
  const files = new Set();
  const dirs = new Set();
  function add(set, p) {
    if (!p) return '';
    const k = normKey(p);
    if (set.has(k)) { set.delete(k); set.add(k); return k; }
    if (set.size >= max) {
      const first = set.values().next().value;
      if (first !== undefined) set.delete(first);
    }
    set.add(k);
    return k;
  }
  function grantFile(p) { return add(files, p); }
  function grantDir(p) { return add(dirs, p); }
  function hasFile(p) { return !!p && files.has(normKey(p)); }
  function hasDir(p) { return !!p && dirs.has(normKey(p)); }
  function assertFile(p, label) {
    if (!hasFile(p)) throw new Error('未授权的文件访问：请通过“选择文件”或拖拽选择' + (label || '文件'));
    return path.resolve(String(p));
  }
  function assertDir(p, label) {
    if (!hasDir(p)) throw new Error('未授权的文件夹访问：请先通过选择文件夹或文件夹浏览进入' + (label || '文件夹'));
    return path.resolve(String(p));
  }
  function clear() { files.clear(); dirs.clear(); }
  return {
    grantFile, grantDir, hasFile, hasDir, assertFile, assertDir, clear,
    isInsideDir: insideDir,
    snapshot: function () { return { files: Array.from(files), dirs: Array.from(dirs) }; }
  };
}

module.exports = { createPathCaps, normKey, insideDir };