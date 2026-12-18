/* DWG/DXF 解析工作线程：避免大图纸同步解析冻结主进程界面，也隔离 WASM 崩溃 */
const { parentPort, workerData } = require('worker_threads');

(async function () {
  try {
    const dwg = require(workerData.dwgPath);
    const result = await dwg.readDwg(workerData.file);
    parentPort.postMessage({ ok: true, result: result });
  } catch (e) {
    parentPort.postMessage({ ok: false, error: String((e && e.message) || e || 'DWG 解析失败') });
  } finally {
    try { parentPort.close(); } catch (e) { }
  }
})();