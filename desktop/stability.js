/* 轻量稳定性工具：错误日志轮转 + .gbr 保存前自动备份与恢复清单。
   纯 Node 模块，不依赖 Electron，方便回归测试直接验证。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { cleanupStaleTempsSync, STALE_TMP_AGE_MS } = require('./atomic-write.js');

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { }
}

function unlinkQuiet(p) {
  try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (e) { }
}

/* 日志超过 maxBytes 时把旧文件轮转为 xxx.1.log、xxx.2.log……，最多保留 keep 份历史 */
function rotateLogIfNeeded(file, opts) {
  opts = opts || {};
  const maxBytes = opts.maxBytes > 0 ? opts.maxBytes : 2 * 1024 * 1024;
  const keep = opts.keep >= 0 ? Math.floor(opts.keep) : 3;
  let st;
  try { st = fs.statSync(file); } catch (e) { return false; }
  if (!st.isFile() || st.size < maxBytes) return false;
  const base = /\.log$/i.test(file) ? file.replace(/\.log$/i, '') : file;
  if (keep <= 0) { unlinkQuiet(file); return true; }
  for (let i = keep; i >= 1; i--) {
    const src = i === 1 ? file : base + '.' + (i - 1) + '.log';
    const dst = base + '.' + i + '.log';
    if (!fs.existsSync(src)) continue;
    unlinkQuiet(dst);
    try { fs.renameSync(src, dst); } catch (e) {
      /* Windows 上目标被占用时退回复制+截断，尽量不打断日志写入 */
      try { fs.copyFileSync(src, dst); fs.writeFileSync(src, ''); } catch (e2) { }
    }
  }
  return true;
}

function appendLog(file, text, opts) {
  try { ensureDir(path.dirname(file)); } catch (e) { }
  try { rotateLogIfNeeded(file, opts); } catch (e2) { }
  fs.appendFileSync(file, String(text == null ? '' : text), 'utf8');
  return file;
}

/* 原子写：先写临时文件，再改名覆盖。
   Windows 上目标文件被 Word/杀软占用时第一次改名会失败，以前的做法是直接删掉原文件再改名，
   第二次再失败（仍然被占用）就把原文件连同 index.json 一起丢了。改成：
   先把原文件改名成 .bak（不是删除），再用临时文件顶上；两次都失败就还原 .bak。 */
function writeFileAtomicSimple(target, data) {
  cleanupStaleTempsSync(target);
  const tmp = target + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w');
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
  } catch (e) {
    if (fd != null) { try { fs.closeSync(fd); } catch (e2) { } }
    unlinkQuiet(tmp);
    throw e;
  }
  const bak = target + '.' + process.pid + '.' + Date.now().toString(36) + '.bak';
  let movedOld = false;
  try {
    fs.renameSync(tmp, target);
    return;
  } catch (e1) {
    /* 第一次失败：把旧文件挪成 .bak 腾位置（不删） */
    try { fs.renameSync(target, bak); movedOld = true; } catch (e2) { unlinkQuiet(tmp); throw e1; }
  }
  try {
    fs.renameSync(tmp, target);
    if (movedOld) unlinkQuiet(bak);
  } catch (e3) {
    /* 顶上失败：把旧文件还回去，保证清单/备份至少回到原状态 */
    try { if (movedOld) fs.renameSync(bak, target); } catch (e4) { }
    unlinkQuiet(tmp);
    throw e3;
  }
}

function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

function manifestFile(dir) { return path.join(dir, 'index.json'); }
function backupPathKey(fp) {
  try {
    const abs = path.resolve(fp);
    return process.platform === 'win32' ? abs.toLowerCase() : abs;
  } catch (e) {
    return process.platform === 'win32' ? String(fp || '').toLowerCase() : String(fp || '');
  }
}
function preserveCorruptManifest(dir) {
  try {
    const mf = manifestFile(dir);
    if (!fs.existsSync(mf)) return;
    let dst = path.join(dir, 'index.json.corrupt-' + Date.now() + '.bak');
    let n = 1;
    while (fs.existsSync(dst)) dst = path.join(dir, 'index.json.corrupt-' + Date.now() + '-' + (++n) + '.bak');
    fs.copyFileSync(mf, dst);
  } catch (e) { }
}
function peekBackupOrigName(fp) {
  try {
    const st = fs.statSync(fp);
    if (!st.isFile() || st.size > 4 * 1024 * 1024) return '';
    const j = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (j && j.project && typeof j.project.name === 'string' && j.project.name.trim()) return j.project.name.trim();
  } catch (e) { }
  return '';
}
/* 扫描备份目录里真实存在的 .gbr：索引损坏、丢失或文件写入后没来得及写索引时，
   不能因为 index.json 读不出来就把磁盘上的历史备份当成不存在。只扫描根目录和一层项目子目录。 */
function scanBackupFiles(dir, usedIds) {
  const out = [];
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  const used = usedIds || new Set();
  function addFile(fp, folder) {
    const base = path.basename(fp);
    if (!/\.gbr$/i.test(base)) return;
    let st;
    try { st = fs.statSync(fp); } catch (e) { return; }
    if (!st.isFile()) return;
    let id = base.replace(/\.gbr$/i, '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'backup';
    if (used.has(id)) {
      let n = 2, stem = id.slice(0, 74);
      while (used.has(stem + '_' + n)) n++;
      id = stem + '_' + n;
    }
    used.add(id);
    let origName = '';
    if (folder) {
      origName = folder.replace(/-[0-9a-f]{8}$/i, '') || folder;
      const peek = peekBackupOrigName(fp);
      if (peek) origName = peek;
    } else {
      origName = peekBackupOrigName(fp) || base.replace(/\.gbr$/i, '');
    }
    const ts = Math.round(st.mtimeMs) || 0;
    out.push({
      id: id, file: base, folder: folder || '',
      origPath: '', origName: origName,
      ts: ts, savedAt: ts ? new Date(ts).toISOString() : '',
      size: st.size, hash: ''
    });
  }
  ents.forEach(function (ent) {
    if (ent.isFile()) {
      addFile(path.join(dir, ent.name), '');
      return;
    }
    if (!ent.isDirectory()) return;
    const folder = ent.name;
    if (!folder || folder === '.' || folder === '..' || path.basename(folder) !== folder) return;
    let sub = [];
    try { sub = fs.readdirSync(path.join(dir, folder), { withFileTypes: true }); } catch (e) { return; }
    sub.forEach(function (s) {
      if (s.isFile() && /\.gbr$/i.test(s.name)) addFile(path.join(dir, folder, s.name), folder);
    });
  });
  return out;
}

function readManifest(dir) {
  const mf = manifestFile(dir);
  let exists = false, corrupt = false, items = [];
  try { exists = fs.existsSync(mf); } catch (e) { exists = false; }
  if (exists) {
    try {
      const j = JSON.parse(fs.readFileSync(mf, 'utf8'));
      if (j && j.v === 1 && Array.isArray(j.items)) {
        items = j.items.filter(function (x) { return x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(x.id); });
      } else corrupt = true;
    } catch (e) { corrupt = true; }
  }
  const known = new Set(), usedIds = new Set();
  items.forEach(function (it) {
    usedIds.add(it.id);
    const fp = backupAbsPath(dir, it);
    if (fp) known.add(backupPathKey(fp));
  });
  const scanned = dir ? scanBackupFiles(dir, usedIds) : [];
  let added = 0;
  scanned.forEach(function (rec) {
    const fp = backupAbsPath(dir, rec);
    if (!fp) return;
    const key = backupPathKey(fp);
    if (known.has(key)) return;
    known.add(key);
    items.push(rec);
    added++;
  });
  if (corrupt || added) {
    /* 坏索引先留一份 .bak 再重建，避免用户彻底丢失原索引可追溯线索 */
    if (corrupt && exists) preserveCorruptManifest(dir);
    try { writeManifest(dir, { v: 1, items: items }); } catch (e) { }
  }
  return { v: 1, items: items };
}

function writeManifest(dir, man) {
  ensureDir(dir);
  writeFileAtomicSimple(manifestFile(dir), JSON.stringify(man));
}

/* 每个项目一个子文件夹：项目名（去掉非法字符）+ 路径哈希，避免同名项目混在一起 */
function sanitizeFolderBase(name) {
  let base = String(name || '报告').replace(/\.(gbr|json)$/i, '');
  base = base.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim();
  if (!base) base = '报告';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base = '_' + base;
  if (base.length > 40) base = base.slice(0, 40).replace(/[. ]+$/g, '');
  return base || '报告';
}
function projectFolderName(origPath, origName) {
  const base = sanitizeFolderBase(origName || path.basename(origPath || '') || '报告');
  const key = normPathKey(origPath || origName || base);
  const h = crypto.createHash('sha1').update(key).digest('hex').slice(0, 8);
  return base + '-' + h;
}
/* Windows 路径大小写不敏感：D:\A.gbr 和 d:\a.gbr 是同一个文件。
   去重、按项目分文件夹、判断“最近一份备份”都靠这个归一化后的键，否则会重复备份、重复建文件夹。 */
function normPathKey(p) {
  const s = String(p || '');
  if (!s) return '';
  try {
    const abs = path.resolve(s);
    return process.platform === 'win32' ? abs.toLowerCase() : abs;
  } catch (e) {
    return process.platform === 'win32' ? s.toLowerCase() : s;
  }
}
function backupAbsPath(dir, it) {
  if (!dir || !it || !it.id || !/^[A-Za-z0-9_-]{1,80}$/.test(String(it.id))) return '';
  const file = String(it.file || (it.id + '.gbr'));
  if (!file || path.basename(file) !== file || file === '.' || file === '..') return '';
  const folder = it.folder ? String(it.folder) : '';
  if (folder && (path.basename(folder) !== folder || folder === '.' || folder === '..')) return '';
  try {
    const root = path.resolve(dir);
    const fp = folder ? path.join(dir, folder, file) : path.join(dir, file);
    const abs = path.resolve(fp);
    if (abs !== root && !abs.startsWith(root + path.sep)) return '';
    return fp;
  } catch (e) { return ''; }
}
function removeEmptyFolderQuiet(dir, fp) {
  try {
    const parent = path.dirname(fp);
    if (path.resolve(parent) === path.resolve(dir)) return;
    if (fs.existsSync(parent) && fs.readdirSync(parent).length === 0) fs.rmdirSync(parent);
  } catch (e) { }
}
/* 清理崩溃遗留的备份临时文件：仅扫备份根目录和一层项目子目录，只删超过 1 小时的 .gbr.*.tmp */
function cleanupStaleBackupTemps(dir, opts) {
  if (!dir) return 0;
  const cutoff = Date.now() - (opts && opts.maxAgeMs >= 0 ? opts.maxAgeMs : STALE_TMP_AGE_MS);
  const rootAbs = path.resolve(dir);
  let removed = 0;
  function scan(d, depth) {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    ents.forEach(function (ent) {
      if (ent.isFile() && /\.gbr\.\d+\.[0-9a-z]+\.[0-9a-f]+\.tmp$/i.test(ent.name)) {
        const fp = path.join(d, ent.name);
        try {
          const st = fs.statSync(fp);
          if (!st.isFile() || st.mtimeMs > cutoff) return;
          fs.unlinkSync(fp);
          removed++;
        } catch (e) { }
      } else if (depth === 0 && ent.isDirectory() && ent.name && ent.name !== '.' && ent.name !== '..' && path.basename(ent.name) === ent.name) {
        scan(path.join(d, ent.name), 1);
      }
    });
  }
  if (path.resolve(rootAbs) === rootAbs) scan(rootAbs, 0);
  return removed;
}
/* 旧版备份平铺在根目录：自动迁移进各自项目子文件夹 */
function migrateBackupsToFolders(dir) {
  try { cleanupStaleBackupTemps(dir); } catch (eTmp) { }
  const man = readManifest(dir);
  let changed = false;
  man.items.forEach(function (it) {
    if (it.folder) return;
    const name = it.file || (it.id + '.gbr');
    const src = path.join(dir, name);
    const folder = projectFolderName(it.origPath, it.origName);
    const dst = path.join(dir, folder, name);
    if (fs.existsSync(src)) {
      try {
        ensureDir(path.join(dir, folder));
        fs.renameSync(src, dst);
        it.folder = folder; changed = true;
      } catch (e) {
        try {
          ensureDir(path.join(dir, folder));
          fs.copyFileSync(src, dst);
          unlinkQuiet(src);
          it.folder = folder; changed = true;
        } catch (e2) { }
      }
    } else if (fs.existsSync(dst)) {
      it.folder = folder; changed = true;
    }
  });
  if (changed) { try { writeManifest(dir, man); } catch (e) { } }
  return man;
}

/* 清理：同一原文件最多 perFile 份；总计最多 total 份；文件丢失的条目一并剔除 */
function pruneBackups(dir, man, opts) {
  opts = opts || {};
  const perFile = opts.perFile > 0 ? opts.perFile : 3;
  const total = opts.total > 0 ? opts.total : 30;
  const byOrig = {};
  const kept = [];
  const removed = [];
  man.items.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  man.items.forEach(function (it) {
    const fp = backupAbsPath(dir, it);
    if (!fp || !fs.existsSync(fp)) { removed.push(it); return; }
    const key = it.folder ? ('dir:' + String(it.folder).toLowerCase()) : normPathKey(it.origPath || it.origName || '');
    byOrig[key] = (byOrig[key] || 0) + 1;
    if (byOrig[key] > perFile || kept.length >= total) { removed.push(it); return; }
    kept.push(it);
  });
  removed.forEach(function (it) {
    const fp = backupAbsPath(dir, it);
    if (!fp) return;
    unlinkQuiet(fp);
    removeEmptyFolderQuiet(dir, fp);
  });
  man.items = kept;
  return { removed: removed.length, kept: kept.length };
}

function backupDirDefault(userData) { return path.join(userData, 'gbr-backups'); }

/* 覆盖保存前调用：把目标文件现有内容复制进备份目录。
   仅备份 .gbr；目标不存在（首次保存）或内容与最近一次备份相同则跳过。
   备份失败向上抛错，由调用方决定是否忽略（不能因备份失败阻断保存）。 */
function createBackup(dir, target, opts) {
  opts = opts || {};
  if (!dir) throw new Error('缺少备份目录');
  if (!target || typeof target !== 'string') return null;
  if (!/\.gbr$/i.test(target)) return null;
  let st;
  try { st = fs.statSync(target); } catch (e) { return null; }
  if (!st.isFile()) return null;
  const MAX_BACKUP_BYTES = opts.maxBytes > 0 ? opts.maxBytes : 120 * 1024 * 1024;
  if (st.size > MAX_BACKUP_BYTES) {
    const err = new Error('文件超过备份大小上限');
    err.code = 'GB_BACKUP_TOO_LARGE';
    throw err;
  }
  const buf = fs.readFileSync(target);
  const hash = sha1(buf);
  const man = migrateBackupsToFolders(dir);
  const key = normPathKey(target);
  const targetFolder = projectFolderName(target, path.basename(target));
  const lastSame = man.items.filter(function (x) {
    return x && (normPathKey(x.origPath) === key || (!x.origPath && x.folder === targetFolder));
  }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })[0];
  let hashFilled = false;
  if (lastSame && !lastSame.origPath) { lastSame.origPath = target; lastSame.origName = lastSame.origName || path.basename(target); hashFilled = true; }
  if (lastSame && !lastSame.hash) {
    const lfp = backupAbsPath(dir, lastSame);
    try {
      if (lfp && fs.existsSync(lfp)) { lastSame.hash = sha1(fs.readFileSync(lfp)); hashFilled = true; }
    } catch (e) { }
  }
  if (lastSame && lastSame.hash === hash && fs.existsSync(backupAbsPath(dir, lastSame))) {
    if (hashFilled) { try { writeManifest(dir, man); } catch (e) { } }
    return null;   /* 内容没变：不重复占备份空间 */
  }
  const now = Date.now();
  const id = now.toString(36) + '-' + crypto.randomBytes(3).toString('hex');
  const file = id + '.gbr';
  const folder = projectFolderName(target, path.basename(target));
  const folderPath = path.join(dir, folder);
  ensureDir(folderPath);
  const dest = path.join(folderPath, file);
  try {
    writeFileAtomicSimple(dest, buf);
  } catch (e) {
    unlinkQuiet(dest);
    throw e;
  }
  const rec = {
    id: id, file: file, folder: folder,
    origPath: target, origName: path.basename(target),
    ts: now, savedAt: new Date(now).toISOString(),
    size: st.size, hash: hash
  };
  man.items.unshift(rec);
  pruneBackups(dir, man, { perFile: opts.perFile, total: opts.total });
  writeManifest(dir, man);
  return rec;
}

function hashFileAsync(file) {
  return new Promise(function (resolve, reject) {
    const hash = crypto.createHash('sha1');
    const rs = fs.createReadStream(file);
    rs.on('data', function (chunk) { hash.update(chunk); });
    rs.on('error', function (err) { reject(err); });
    rs.on('end', function () { resolve(hash.digest('hex')); });
  });
}

async function createBackupAsyncImpl(dir, target, opts) {
  opts = opts || {};
  if (!dir) throw new Error('缺少备份目录');
  if (!target || typeof target !== 'string') return null;
  if (!/\.gbr$/i.test(target)) return null;
  let st;
  try { st = await fs.promises.stat(target); } catch (e) { return null; }
  if (!st.isFile()) return null;
  const MAX_BACKUP_BYTES = opts.maxBytes > 0 ? opts.maxBytes : 120 * 1024 * 1024;
  if (st.size > MAX_BACKUP_BYTES) {
    const err = new Error('文件超过备份大小上限');
    err.code = 'GB_BACKUP_TOO_LARGE';
    throw err;
  }
  /* 先流式算哈希判断是否与最近备份相同，不改动事件循环；不同才复制临时文件 */
  const hash = await hashFileAsync(target);
  const man = migrateBackupsToFolders(dir);
  const key = normPathKey(target);
  const targetFolder = projectFolderName(target, path.basename(target));
  const lastSame = man.items.filter(function (x) {
    return x && (normPathKey(x.origPath) === key || (!x.origPath && x.folder === targetFolder));
  }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })[0];
  let hashFilled = false;
  if (lastSame && !lastSame.origPath) { lastSame.origPath = target; lastSame.origName = lastSame.origName || path.basename(target); hashFilled = true; }
  if (lastSame && !lastSame.hash) {
    const lfp = backupAbsPath(dir, lastSame);
    try {
      if (lfp && fs.existsSync(lfp)) { lastSame.hash = await hashFileAsync(lfp); hashFilled = true; }
    } catch (e) { }
  }
  if (lastSame && lastSame.hash === hash && fs.existsSync(backupAbsPath(dir, lastSame))) {
    if (hashFilled) { try { writeManifest(dir, man); } catch (e) { } }
    return null;
  }
  const now = Date.now();
  const id = now.toString(36) + '-' + crypto.randomBytes(3).toString('hex');
  const file = id + '.gbr';
  const folder = projectFolderName(target, path.basename(target));
  const folderPath = path.join(dir, folder);
  ensureDir(folderPath);
  const dest = path.join(folderPath, file);
  const tmp = dest + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
  let copied = false;
  try {
    await fs.promises.copyFile(target, tmp);
    copied = true;
    const actualHash = await hashFileAsync(tmp);
    /* 复制期间源文件若被外部改动，以复制出来的实际内容为准；若碰巧又变回最近备份内容则放弃本次备份 */
    if (lastSame && lastSame.hash === actualHash && fs.existsSync(backupAbsPath(dir, lastSame))) {
      unlinkQuiet(tmp);
      if (hashFilled) { try { writeManifest(dir, man); } catch (e) { } }
      return null;
    }
    const fh = await fs.promises.open(tmp, 'r+');
    try { await fh.sync(); } finally { await fh.close(); }
    const stTmp = await fs.promises.stat(tmp);
    await fs.promises.rename(tmp, dest);
    copied = false;
    const rec = {
      id: id, file: file, folder: folder,
      origPath: target, origName: path.basename(target),
      ts: now, savedAt: new Date(now).toISOString(),
      size: stTmp.size, hash: actualHash
    };
    man.items.unshift(rec);
    pruneBackups(dir, man, { perFile: opts.perFile, total: opts.total });
    writeManifest(dir, man);
    return rec;
  } catch (e) {
    if (copied) unlinkQuiet(tmp);
    throw e;
  }
}

/* 备份清单操作串行执行：异步备份与 list/read/compact 等共用同一队列，
   避免异步备份在 await 复制/哈希期间持有旧清单快照，被并发操作改过索引后旧快照回写覆盖。 */
let backupOpQueue = Promise.resolve();
function enqueueBackupOp(fn) {
  const run = function () { return Promise.resolve().then(fn); };
  const p = backupOpQueue.then(run, run);
  backupOpQueue = p.then(function () { }, function () { });
  return p;
}
function createBackupAsync(dir, target, opts) {
  return enqueueBackupOp(function () { return createBackupAsyncImpl(dir, target, opts); });
}

function listBackups(dir) {
  if (!dir) return [];
  const man = migrateBackupsToFolders(dir);
  let changed = false;
  man.items = man.items.filter(function (it) {
    const fp = backupAbsPath(dir, it);
    if (fp && fs.existsSync(fp)) return true;
    changed = true; return false;
  });
  if (changed) { try { writeManifest(dir, man); } catch (e) { } }
  man.items.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  return man.items.map(function (it) {
    return {
      id: it.id, origName: it.origName || '', origPath: it.origPath || '',
      ts: it.ts || 0, savedAt: it.savedAt || '', size: it.size || 0
    };
  });
}

function backupFilePath(dir, id) {
  if (!dir || !/^[A-Za-z0-9_-]{1,80}$/.test(String(id || ''))) return '';
  const man = migrateBackupsToFolders(dir);
  const it = man.items.filter(function (x) { return x.id === id; })[0];
  if (!it) return '';
  return backupAbsPath(dir, it);
}

function compactBackups(dir, opts) {
  if (!dir) return { removed: 0, kept: 0 };
  const man = migrateBackupsToFolders(dir);
  const r = pruneBackups(dir, man, opts || {});
  if (r.removed) { try { writeManifest(dir, man); } catch (e) { } }
  return r;
}

function readBackup(dir, id, opts) {
  opts = opts || {};
  if (!dir || !/^[A-Za-z0-9_-]{1,80}$/.test(String(id || ''))) return { ok: false, error: '备份编号无效' };
  const man = migrateBackupsToFolders(dir);
  const it = man.items.filter(function (x) { return x.id === id; })[0];
  if (!it) return { ok: false, error: '没有找到这条备份记录' };
  const fp = backupAbsPath(dir, it);
  if (!fp) return { ok: false, error: '备份路径无效' };
  let st;
  try { st = fs.statSync(fp); } catch (e) { return { ok: false, error: '备份文件已不存在' }; }
  const limit = opts.maxBytes > 0 ? opts.maxBytes : 120 * 1024 * 1024;
  if (!st.isFile() || st.size > limit) return { ok: false, error: '备份文件过大（>' + Math.round(limit / 1048576) + 'MB）' };
  try {
    const content = fs.readFileSync(fp, 'utf8');
    return { ok: true, content: content, item: it };
  } catch (e2) {
    return { ok: false, error: '读取备份失败：' + String((e2 && e2.message) || e2) };
  }
}

async function readBackupAsync(dir, id, opts) {
  opts = opts || {};
  if (!dir || !/^[A-Za-z0-9_-]{1,80}$/.test(String(id || ''))) return { ok: false, error: '备份编号无效' };
  const man = migrateBackupsToFolders(dir);
  const it = man.items.filter(function (x) { return x.id === id; })[0];
  if (!it) return { ok: false, error: '没有找到这条备份记录' };
  const fp = backupAbsPath(dir, it);
  if (!fp) return { ok: false, error: '备份路径无效' };
  let st;
  try { st = await fs.promises.stat(fp); } catch (e) { return { ok: false, error: '备份文件已不存在' }; }
  const limit = opts.maxBytes > 0 ? opts.maxBytes : 120 * 1024 * 1024;
  if (!st.isFile() || st.size > limit) return { ok: false, error: '备份文件过大（>' + Math.round(limit / 1048576) + 'MB）' };
  try {
    const content = await fs.promises.readFile(fp, 'utf8');
    return { ok: true, content: content, item: it };
  } catch (e2) {
    return { ok: false, error: '读取备份失败：' + String((e2 && e2.message) || e2) };
  }
}

module.exports = {
  ensureDir, rotateLogIfNeeded, appendLog, backupDirDefault,
  createBackup, createBackupAsync, enqueueBackupOp, cleanupStaleBackupTemps,
  listBackups, readBackup, readBackupAsync, pruneBackups, backupFilePath, compactBackups,
  _writeFileAtomicSimple: writeFileAtomicSimple, _normPathKey: normPathKey, _projectFolderName: projectFolderName
};