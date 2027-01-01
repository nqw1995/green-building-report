'use strict';
/* 导出位置窗口的按窗口导航允许表。
   列目录时只向当前窗口登记“当前目录 / 直接子目录 / 上一级 / 位置快捷入口”作为可继续进入的候选，
   不把这些路径直接写入全局 PATH_CAP；真正进入某个目录（再次 export:list-dir）后，
   主进程才把它登记为能力目录。窗口之间互不共享浏览候选，避免一个窗口列目录扩大其它窗口的能力。 */
const { normKey } = require('./path-caps.js');

function createExportBrowse(opts) {
  const maxSenders = Math.max(4, Number(opts && opts.maxSenders) || 32);
  const maxDirs = Math.max(16, Number(opts && opts.maxDirs) || 4000);
  const map = new Map();

  function bucket(sid, create) {
    const id = String(sid == null ? '' : sid);
    let b = map.get(id);
    if (b) {
      /* 活跃窗口移到末尾，淘汰时优先丢最久未使用的窗口 */
      map.delete(id);
      map.set(id, b);
      return b;
    }
    if (!create) return null;
    if (map.size >= maxSenders) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    b = new Set();
    map.set(id, b);
    return b;
  }

  function allow(sid, dirPath) {
    if (sid == null || !dirPath) return '';
    const b = bucket(sid, true);
    const k = normKey(dirPath);
    if (b.has(k)) {
      b.delete(k);
      b.add(k);
      return k;
    }
    if (b.size >= maxDirs) {
      const oldest = b.values().next().value;
      if (oldest !== undefined) b.delete(oldest);
    }
    b.add(k);
    return k;
  }

  function canEnter(sid, dirPath) {
    if (sid == null || !dirPath) return false;
    const b = bucket(sid, false);
    return !!(b && b.has(normKey(dirPath)));
  }

  function clear(sid) {
    if (sid == null) return;
    map.delete(String(sid));
  }

  function count(sid) {
    if (sid == null) return 0;
    const b = map.get(String(sid));
    return b ? b.size : 0;
  }

  return { allow, canEnter, clear, count };
}

module.exports = { createExportBrowse };
