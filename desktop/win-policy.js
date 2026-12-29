'use strict';
/* 规范切换时决定当前窗口是否接管目标规范的主进程自动存档。
   约束：同一个规范同时最多一个持久窗口写 autosave-v2 / ui-state。
   - 目标规范已有别的持久窗口：当前窗口降为临时窗（__persist=false），保留目标规范原存档归属；
   - 目标规范没有持久窗口：当前窗口接管（包括临时副窗切到空闲规范后升级为持久窗）。
   注意 Electron 窗口的 session（默认持久分区 / 临时内存分区）创建后不能更改，
   因此从持久窗降级下来的窗口仍在默认 session，前端必须同时屏蔽其报告 localStorage 读写。 */
function isLiveWindow(w) {
  if (!w) return false;
  if (w.__closing || w.__forceClose) return false;
  try { return !(typeof w.isDestroyed === 'function' && w.isDestroyed()); } catch (e) { return false; }
}
function nextPersistOnSwitch(w, targetStdId, liveWins) {
  if (!w || !targetStdId) return false;
  const others = (liveWins || []).filter(function (x) {
    return x && x !== w && x.__stdId === targetStdId && isLiveWindow(x);
  });
  return !others.some(function (x) { return !!x.__persist; });
}

module.exports = { nextPersistOnSwitch: nextPersistOnSwitch, isLiveWindow: isLiveWindow };