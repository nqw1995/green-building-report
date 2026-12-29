'use strict';
/* 导出目标占用检测与写入协调：
   - 写盘前先查 Word/WPS 的 ~$ 锁文件，并尝试以读写方式打开目标文件确认是否被占用；
   - 被占用时由调用方弹「重试 / 自动另存为（2）/ 取消」，暂存文件只生成一次；
   - 自动改名复用 export-util.uniquePathFor，命名规则与其他导出保持一致（报告（2）.docx）。
   独立成模块便于不启动 Electron 直接回归测试。 */
const fs = require('fs');
const path = require('path');
const EXPORT_UTIL = require('./export-util.js');

function isBusyCode(code) {
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
}

function isBusyError(err) {
  return !!(err && (err.code === 'EBUSY' || err.friendly || isBusyCode(err.originalCode) || isBusyCode(err.code)));
}

/* Word 打开文档时会在同目录生成 ~$ 锁文件，常见命名有两种：
   完整前缀 ~$报告.docx，或去掉前两个字符后的 ~$告.docx；两种都检查。 */
function wordLockCandidates(target) {
  const dir = path.dirname(target), base = path.basename(target);
  const out = [path.join(dir, '~$' + base)];
  if (base.length > 2) out.push(path.join(dir, '~$' + base.slice(2)));
  return out.filter(function (p, i, arr) { return arr.indexOf(p) === i; });
}

function findWordLock(target) {
  let list = [];
  try { list = wordLockCandidates(target); } catch (e) { return ''; }
  for (let i = 0; i < list.length; i++) {
    try { if (fs.existsSync(list[i])) return list[i]; } catch (e) { }
  }
  return '';
}

/* 目标是否被占用：目标文件存在时尝试 r+ 打开；锁定/无写权限会抛 EBUSY/EPERM/EACCES。
   同目录存在匹配的 ~$ 锁文件也视为占用（提示用户关闭文档后可重试或改名另存）。 */
function detectDocxLock(target) {
  const lockFile = findWordLock(target);
  let targetExists = false, targetBusy = false, targetErr = '';
  try { targetExists = fs.existsSync(target); } catch (e) { }
  if (targetExists) {
    let fd = null;
    try {
      fd = fs.openSync(target, 'r+');
    } catch (e) {
      if (isBusyCode(e && e.code)) {
        targetBusy = true;
        targetErr = String((e && e.message) || e);
      }
    } finally {
      if (fd != null) { try { fs.closeSync(fd); } catch (e2) { } }
    }
  }
  if (lockFile) {
    return { locked: true, lockFile: lockFile, reason: '检测到 Word/WPS 锁文件：' + path.basename(lockFile) };
  }
  if (targetBusy) {
    return { locked: true, lockFile: '', reason: '目标文件正被其他程序占用或没有写入权限' + (targetErr ? '（' + targetErr + '）' : '') };
  }
  return { locked: false, lockFile: '', reason: '' };
}

function safeUniqueTarget(target, used) {
  const dir = path.dirname(target), base = path.basename(target);
  return path.join(dir, EXPORT_UTIL.uniquePathFor(dir, base, used));
}

/* 主进程跨窗口导出互斥：所有导出入口都排进同一个队列，避免两个窗口同时写同一目录/文件。 */
let exportTail = Promise.resolve();
function runExportExclusive(task) {
  if (typeof task !== 'function') throw new TypeError('runExportExclusive 需要函数');
  const run = exportTail.then(function () { return task(); });
  exportTail = run.then(function () { }, function () { });
  return run;
}

/* 把已经生成好的内容写到 target：
   - data 可以是 Buffer/string，也可以是返回 Promise 的工厂函数；工厂只在首次需要时调用一次，
     这样重试/自动改名都不会重新生成整份报告。
   - opts.prompt(outPath, info) 返回 Promise<'retry'|'rename'|'cancel'>。
   - opts.write(outPath, data) 默认用 atomic-write；失败若为占用错误会进入重试弹窗。
   - opts.used 传入批量导出已占用的文件名集合（小写 Set），自动改名时避开同批其他报告。
   返回 { ok:true, path, renamed } 或 { ok:false, canceled:true }。 */
async function writeWithOccupancyPrompt(target, data, opts) {
  const o = opts || {};
  const write = o.write || function (p, d) { require('./atomic-write.js').writeFileAtomicSync(p, d); };
  const prompt = o.prompt;
  const used = o.used || null;
  if (typeof prompt !== 'function') throw new Error('缺少占用处理回调');
  let outPath = path.resolve(String(target || ''));
  if (!target) throw new Error('导出路径无效');
  let payload = null;
  let renamed = false;
  let guard = 0;
  while (guard++ < 50) {
    if (payload == null) payload = await (typeof data === 'function' ? data() : data);
    const lock = detectDocxLock(outPath);
    let info = lock;
    if (!lock.locked) {
      try {
        write(outPath, payload);
        return { ok: true, path: outPath, renamed: renamed };
      } catch (e) {
        if (!isBusyError(e)) throw e;
        info = { locked: true, lockFile: '', reason: String((e && e.message) || e) };
      }
    }
    const choice = await prompt(outPath, info);
    if (choice === 'cancel') return { ok: false, canceled: true };
    if (choice === 'rename') {
      outPath = safeUniqueTarget(outPath, used);
      renamed = true;
    }
    /* retry：重新检测并尝试写入 */
  }
  throw new Error('多次重试仍未成功写入文件，请关闭占用程序后再试');
}

module.exports = {
  isBusyCode: isBusyCode,
  isBusyError: isBusyError,
  wordLockCandidates: wordLockCandidates,
  findWordLock: findWordLock,
  detectDocxLock: detectDocxLock,
  safeUniqueTarget: safeUniqueTarget,
  runExportExclusive: runExportExclusive,
  writeWithOccupancyPrompt: writeWithOccupancyPrompt
};