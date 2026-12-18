/* Word 报告导出工作线程：
   模板解包、19MB document.xml 反复扫描/替换、重新压缩都在 worker 里跑，
   主进程事件循环保持空闲，导出期间窗口不卡死。
   输入：workerData = { fn: 'fillTemplate' | 'fillToFile', mod: 模块绝对路径, args: [...] }
   输出：{ ok: true, result } 或 { ok: false, error } */
const { parentPort, workerData } = require('worker_threads');

(async function () {
  try {
    const mod = require(workerData.mod);
    const fn = mod && mod[workerData.fn];
    if (typeof fn !== 'function') throw new Error('未知的导出任务：' + String(workerData.fn || ''));
    const args = Array.isArray(workerData.args) ? workerData.args : [];
    const result = await fn.apply(null, args);
    parentPort.postMessage({ ok: true, result: result });
  } catch (e) {
    parentPort.postMessage({ ok: false, error: String((e && e.message) || e || '导出失败') });
  } finally {
    try { parentPort.close(); } catch (e) { }
  }
})();