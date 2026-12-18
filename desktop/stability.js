/* 轻量稳定性工具：错误日志轮转 + .gbr 保存前自动备份与恢复清单。
   纯 Node 模块，不依赖 Electron，方便回归测试直接验证。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
  const tmp = target + '.' + process.pid + '.' + Date.now().toString(36) + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
  try { fs.writeFileSync(tmp, data); } catch (e) { unlinkQuiet(tmp); throw e; }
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

function readManifest(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(manifestFile(dir), 'utf8'));
    if (j && j.v === 1 && Array.isArray(j.items)) {
      return { v: 1, items: j.items.filter(function (x) { return x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(x.id); }) };
    }
  } catch (e) { }
  return { v: 1, items: [] };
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
/* 旧版备份平铺在根目录：自动迁移进各自项目子文件夹 */
function migrateBackupsToFolders(dir) {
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
    const key = normPathKey(it.origPath || it.origName || '');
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
  const lastSame = man.items.filter(function (x) { return x && normPathKey(x.origPath) === key; })
    .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })[0];
  if (lastSame && lastSame.hash === hash && fs.existsSync(backupAbsPath(dir, lastSame))) {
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

module.exports = {
  ensureDir, rotateLogIfNeeded, appendLog, backupDirDefault,
  createBackup, listBackups, readBackup, pruneBackups, backupFilePath, compactBackups,
  _writeFileAtomicSimple: writeFileAtomicSimple, _normPathKey: normPathKey, _projectFolderName: projectFolderName
};