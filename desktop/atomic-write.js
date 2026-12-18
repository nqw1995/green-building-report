'use strict';
/* 导出/写盘统一原子写入：先写同目录临时文件再改名，避免写到一半断电/崩溃把目标文件截断。
   Windows 上目标被 Word/WPS/资源管理器占用导致改名失败时，不再退化成“先复制 .bak 再直接覆写”：
   那样既不是原子写、又会在用户目录残留 .docx.bak，还常把英文 EBUSY 直接抛给界面。
   现在统一清理临时文件、保持原文件不动，并抛出中文占用提示让用户关闭占用程序后重试。 */
const fs = require('fs');
const crypto = require('crypto');

function writeFileAtomicSync(target, data, enc) {
  /* 同进程并发写同一目标时不能共用临时文件名，否则互相截断/抢占 rename */
  const tmp = target + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  try {
    fs.writeFileSync(tmp, data, enc);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { }
    throw e;
  }
  try {
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { }
    if (e && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES')) {
      const err = new Error('文件正被其他程序占用或没有写入权限，保存失败（原文件未改动）。请关闭 Word/WPS 等正在打开该文件的程序后重试');
      err.code = 'EBUSY';
      err.friendly = true;
      err.originalCode = e.code;
      throw err;
    }
    throw e;
  }
}

module.exports = { writeFileAtomicSync };