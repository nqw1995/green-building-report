'use strict';
/* 关窗兜底策略：
   - 只有窗口真正销毁、渲染进程已崩溃或明确走强制关闭流程时才允许直接关；
   - 页面加载中、短暂 unresponsive 不再直接放行，先发 app:ask-close（preload 会缓冲并在加载完成后回放）；
   - 询问迟迟没有回执时，由主进程弹原生确认框让用户选择“继续等待/强制关闭”，不能再静默 destroy 丢未保存改动。 */
const CLOSE_ASK_WAIT_MS = 8000;
const CLOSE_ASK_UNRESPONSIVE_MS = 1500;
const CLOSE_FORCE_RESPONSE = 1;

function canCloseImmediately(w, wc) {
  if (!w) return true;
  if (w.__forceClose || w.__closing) return true;
  if (!wc) return true;
  try {
    if (typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return true;
    if (typeof wc.isCrashed === 'function' && wc.isCrashed()) return true;
  } catch (e) { return true; }
  return false;
}

function askCloseWatchMs(w) {
  return (w && w.__unresponsive) ? CLOSE_ASK_UNRESPONSIVE_MS : CLOSE_ASK_WAIT_MS;
}

function shouldForceDestroyAfterPrompt(response, state) {
  if (response !== CLOSE_FORCE_RESPONSE) return false;
  if (!state) return false;
  if (state.closing || state.destroyed) return false;
  /* 已进确认层（acked）后只有在渲染进程确实无响应时才允许强制关闭；正常操作不能误杀 */
  return !state.acked || !!state.unresponsive;
}

/* 已回执进入确认层后渲染进程卡死：补一轮看门狗，避免窗口永远关不掉；恢复响应后不启动 */
function shouldWatchAckedHang(w) {
  if (!w) return false;
  try { if (typeof w.isDestroyed === 'function' && w.isDestroyed()) return false; } catch (e) { return false; }
  return !!(w.__askCloseAcked && w.__unresponsive && !w.__closing && !w.__forceClose && !w.__closePromptOpen && !w.__closeWatch);
}

module.exports = {
  CLOSE_ASK_WAIT_MS: CLOSE_ASK_WAIT_MS,
  CLOSE_ASK_UNRESPONSIVE_MS: CLOSE_ASK_UNRESPONSIVE_MS,
  CLOSE_FORCE_RESPONSE: CLOSE_FORCE_RESPONSE,
  canCloseImmediately: canCloseImmediately,
  askCloseWatchMs: askCloseWatchMs,
  shouldForceDestroyAfterPrompt: shouldForceDestroyAfterPrompt,
  shouldWatchAckedHang: shouldWatchAckedHang
};