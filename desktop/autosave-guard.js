'use strict';
/* 自动存档上下文校验：preload 在页面加载时捕获窗口的 stdId 与每次 loadFile 递增的 loadGen，
   主进程只接受与当前窗口绑定一致的请求。切换规范/复用重载后，旧页面卸载或迟到请求会被拒绝，
   既不会写进新规范的 autosave-v2，也不会删除新规范原有标签正文。 */
function autosaveContextError(w, meta) {
  if (!w || (typeof w.isDestroyed === 'function' && w.isDestroyed())) return '';
  const m = (meta && typeof meta === 'object' && !Array.isArray(meta)) ? meta : null;
  if (!m || typeof m.stdId !== 'string' || !m.stdId) return '自动存档请求缺少窗口标识，已忽略';
  const curStd = String(w.__stdId || '');
  const curGen = Number(w.__loadGen) || 0;
  if (m.stdId !== curStd) return '窗口已切换到其他规范，已忽略旧页面的自动存档';
  const gotGen = Number(m.loadGen);
  if (!isFinite(gotGen) || gotGen !== curGen) return '页面已重新加载，已忽略旧页面的自动存档';
  return '';
}
module.exports = { autosaveContextError };