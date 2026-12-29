'use strict';
/* 导出/写盘统一原子写入：先写同目录临时文件并刷盘，再改名，避免写到一半断电/系统崩溃把目标文件截断。
   Windows 上目标被 Word/WPS/资源管理器占用导致改名失败时，不再退化成“先复制 .bak 再直接覆写”：
   那样既不是原子写、又会在用户目录残留 .docx.bak，还常把英文 EBUSY 直接抛给界面。
   现在统一清理临时文件、保持原文件不动，并抛出中文占用提示让用户关闭占用程序后重试。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/* 崩溃后遗留的 .tmp 至少要超过这个时间才清理，避免误删另一个进程正在写的文件 */
const STALE_TMP_AGE_MS = 60 * 60 * 1000;

function makeTmpPath(target) {
  return target + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function staleTmpRegExp(target) {
  return new RegExp('^' + escapeRegExp(path.basename(target)) + '\\.\\d+\\.[0-9a-z]+\\.[0-9a-f]+\\.tmp$');
}

function staleCutoff(opts) {
  const maxAgeMs = opts && opts.maxAgeMs >= 0 ? opts.maxAgeMs : STALE_TMP_AGE_MS;
  return Date.now() - maxAgeMs;
}

/* 只清理同一目标文件由 writeFileAtomic 生成的旧临时文件，不碰用户自己的其它 .tmp 文件 */
function cleanupStaleTempsSync(target, opts) {
  let removed = 0;
  try {
    const dir = path.dirname(target);
    const re = staleTmpRegExp(target);
    const cutoff = staleCutoff(opts);
    fs.readdirSync(dir).forEach(function (name) {
      if (!re.test(name)) return;
      const fp = path.join(dir, name);
      try {
        const st = fs.statSync(fp);
        if (!st.isFile() || st.mtimeMs > cutoff) return;
        fs.unlinkSync(fp);
        removed++;
      } catch (e) { }
    });
  } catch (e) { }
  return removed;
}

async function cleanupStaleTemps(target, opts) {
  let removed = 0;
  try {
    const dir = path.dirname(target);
    const re = staleTmpRegExp(target);
    const cutoff = staleCutoff(opts);
    const names = await fs.promises.readdir(dir);
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      if (!re.test(name)) continue;
      const fp = path.join(dir, name);
      try {
        const st = await fs.promises.stat(fp);
        if (!st.isFile() || st.mtimeMs > cutoff) continue;
        await fs.promises.unlink(fp);
        removed++;
      } catch (e) { }
    }
  } catch (e) { }
  return removed;
}

function busyError(e) {
  if (e && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES')) {
    const err = new Error('文件正被其他程序占用或没有写入权限，保存失败（原文件未改动）。请关闭 Word/WPS 等正在打开该文件的程序后重试');
    err.code = 'EBUSY';
    err.friendly = true;
    err.originalCode = e.code;
    return err;
  }
  return e;
}

function fsyncDirBestEffortSync(dir) {
  if (process.platform === 'win32') return;   /* Windows 目录句柄不能 fsync；文件本身已 FlushFileBuffers */
  let fd = null;
  try {
    fd = fs.openSync(dir, 'r');
    fs.fsyncSync(fd);
  } catch (e) { }
  finally { if (fd != null) { try { fs.closeSync(fd); } catch (e2) { } } }
}

async function fsyncDirBestEffort(dir) {
  if (process.platform === 'win32') return;
  let fh = null;
  try {
    fh = await fs.promises.open(dir, 'r');
    await fh.sync();
  } catch (e) { }
  finally { if (fh) { try { await fh.close(); } catch (e2) { } } }
}

function writeFileAtomicSync(target, data, enc) {
  cleanupStaleTempsSync(target);
  /* 同进程并发写同一目标时不能共用临时文件名，否则互相截断/抢占 rename */
  const tmp = makeTmpPath(target);
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w');
    fs.writeFileSync(fd, data, enc ? { encoding: enc } : undefined);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
  } catch (e) {
    if (fd != null) { try { fs.closeSync(fd); } catch (e2) { } }
    try { fs.unlinkSync(tmp); } catch (e2) { }
    throw e;
  }
  try {
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { }
    throw busyError(e);
  }
  fsyncDirBestEffortSync(path.dirname(target));
}

async function writeFileAtomic(target, data, enc) {
  await cleanupStaleTemps(target);
  const tmp = makeTmpPath(target);
  let fh = null;
  try {
    fh = await fs.promises.open(tmp, 'w');
    await fh.writeFile(data, enc ? { encoding: enc } : undefined);
    await fh.sync();
    await fh.close();
    fh = null;
  } catch (e) {
    if (fh) { try { await fh.close(); } catch (e2) { } }
    try { await fs.promises.unlink(tmp); } catch (e2) { }
    throw e;
  }
  try {
    await fs.promises.rename(tmp, target);
  } catch (e) {
    try { await fs.promises.unlink(tmp); } catch (e2) { }
    throw busyError(e);
  }
  await fsyncDirBestEffort(path.dirname(target));
}

module.exports = {
  writeFileAtomicSync,
  writeFileAtomic,
  cleanupStaleTempsSync,
  cleanupStaleTemps,
  STALE_TMP_AGE_MS,
  _makeTmpPath: makeTmpPath
};