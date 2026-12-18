/* 打包后裁剪 Electron 自带的多国语言包：程序界面只提供简体中文，
   保留 zh-CN / en-US，另留 zh-TW 以防繁体系统回退；其余 .pak 删掉可省约 38MB。
   只处理 <exe 目录>/locales，不动 resources/app.asar 与业务文件。 */
const fs = require('fs');
const path = require('path');

const KEEP_LOCALES = ['zh-CN.pak', 'en-US.pak', 'zh-TW.pak'];

function pruneLocales(appDir, keepList) {
  const keep = new Set(Array.isArray(keepList) && keepList.length ? keepList : KEEP_LOCALES);
  const dir = path.join(appDir, 'locales');
  if (!fs.existsSync(dir)) return { dir: dir, removed: 0, kept: 0, savedBytes: 0 };
  let removed = 0, kept = 0, savedBytes = 0;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    let st;
    try { st = fs.statSync(p); } catch (e) { continue; }
    if (!st.isFile()) continue;
    if (keep.has(name)) { kept++; continue; }
    try {
      fs.unlinkSync(p);
      removed++;
      savedBytes += st.size;
    } catch (e) { /* 个别语言包被占用时跳过，不影响打包结果 */ }
  }
  return { dir: dir, removed: removed, kept: kept, savedBytes: savedBytes };
}

module.exports = { KEEP_LOCALES: KEEP_LOCALES, pruneLocales: pruneLocales };