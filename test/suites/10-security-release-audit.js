'use strict';
/* 安全发布审查与审查整改回归（原 test/regress.js 拆分） */
module.exports = async function (ctx) {
  const { app, BrowserWindow, ipcMain, path, os, fs, crypto, ROOT, TEST_DIR, PROFILE, w, run, report, mocks , srcHas, srcRe, srcMatch, readAppSource } = ctx;
  /* 3.5 安全、发布与工程化审查（依赖锁、更新恢复、IPC capability、私钥隔离、GPL 合规） */
  try {
    const pkgNow = require('../../desktop/package.json');
    const lockNow = require('../../desktop/package-lock.json');
    const lockPkgs = lockNow.packages || {};
    const lockEntries = Object.keys(lockPkgs).filter(k => k);
    const lockBadRes = lockEntries.filter(k => lockPkgs[k].link ? false : !lockPkgs[k].resolved);
    const lockBadInt = lockEntries.filter(k => lockPkgs[k].link ? false : !lockPkgs[k].integrity);
    const lockStale = lockEntries.filter(k => /node_modules\/(?:pdfjs-dist|canvas|path2d-polyfill)(?:\/|$)/.test(k));
    const rootPkg = lockPkgs[''] || {};
    const rootDepsMatch = JSON.stringify(rootPkg.dependencies || {}) === JSON.stringify(pkgNow.dependencies || {}) &&
      JSON.stringify(rootPkg.devDependencies || {}) === JSON.stringify(pkgNow.devDependencies || {});
    const rootVersionMatch = lockNow.version === pkgNow.version && rootPkg.version === pkgNow.version;
    report('package-lock 与 package.json 一致（含根版本号），所有注册表依赖都有 resolved/integrity，移除 pdfjs-dist/canvas 残留',
      rootDepsMatch && rootVersionMatch && lockEntries.length > 50 && lockBadRes.length === 0 && lockBadInt.length === 0 && lockStale.length === 0,
      JSON.stringify({ entries: lockEntries.length, lockBadRes: lockBadRes.slice(0, 3), lockBadInt: lockBadInt.slice(0, 3), lockStale, rootDepsMatch, rootVersionMatch, pkgVersion: pkgNow.version, lockVersion: lockNow.version, rootPkgVersion: rootPkg.version }));

    const updExportsNow = require('../../desktop/update.js');
    const updSrcNow = fs.readFileSync(path.join(ROOT, 'desktop', 'update.js'), 'utf8');
    const applyDry = updExportsNow.applyUpdate(path.join(os.tmpdir(), 'fake.zip'), path.join(os.tmpdir(), 'fake-install'), {
      dryRun: true, backupRoot: path.join(os.tmpdir(), 'gb-upd-journal-root'), exeName: 'app.exe'
    });
    const batTxt = fs.readFileSync(applyDry.bat, 'utf8');
    const batHasJournal = batTxt.indexOf('set "JOURNAL=%~7"') >= 0 &&
      batTxt.indexOf('"%JOURNAL%.backup-complete"') >= 0 && batTxt.indexOf('"%JOURNAL%.done"') >= 0 &&
      batTxt.indexOf('"%JOURNAL%.rolled-back"') >= 0 && batTxt.indexOf('robocopy "%BAK%" "%DST%" /MIR') >= 0;
    const recRoot = path.join(os.tmpdir(), 'gb-upd-recover-' + Date.now());
    const recBak = path.join(recRoot, 'backup');
    fs.mkdirSync(recBak, { recursive: true });
    const recJournal = updExportsNow._updateJournalPath(recRoot);
    fs.writeFileSync(recJournal, JSON.stringify({ version: 1, installDir: recRoot, backup: recBak }), 'utf8');
    fs.writeFileSync(updExportsNow._updateMarkerPath(recJournal, 'backup-complete'), 'ok', 'utf8');
    const recDry = updExportsNow.recoverPendingUpdate({ backupRoot: recRoot, dryRun: true, noStart: true, waitPid: 123, exeName: 'app.exe' });
    const recBatTxt = recDry && recDry.bat && fs.existsSync(recDry.bat) ? fs.readFileSync(recDry.bat, 'utf8') : '';
    const recOk = !!(recDry && recDry.found && recDry.recovered && recDry.dryRun &&
      recBatTxt.indexOf('robocopy "%BAK%" "%DST%" /MIR') >= 0 && recBatTxt.indexOf('rolled-back') >= 0);
    try { fs.unlinkSync(recDry.bat); } catch (e) { }
    fs.writeFileSync(updExportsNow._updateMarkerPath(recJournal, 'done'), 'ok', 'utf8');
    const recDone = updExportsNow.recoverPendingUpdate({ backupRoot: recRoot, dryRun: true });
    const recDoneOk = !!(recDone && recDone.found && !recDone.recovered && recDone.state === 'done' && !fs.existsSync(recJournal));
    try { fs.rmSync(applyDry.tmp, { recursive: true, force: true }); fs.unlinkSync(applyDry.bat); } catch (e) { }
    try { fs.rmSync(recRoot, { recursive: true, force: true }); } catch (e) { }
    report('更新安装写 journal/完成标记，启动可识别半更新并回滚；下载限制签名大小，不原地无恢复覆盖',
      batHasJournal && recOk && recDoneOk && srcHas(updSrcNow, "expectSize > 0 && done > expectSize") && /recoverPendingUpdate/.test(fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8')),
      JSON.stringify({ batHasJournal, recOk, recDoneOk }));

    const mainNow = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preloadNow = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const pcMod = require('../../desktop/path-caps.js');
    const ebMod = require('../../desktop/export-browse.js');
    const bcNow = require('../../desktop/build-check.js');
    const pc = pcMod.createPathCaps();
    const capFileA = path.join(os.tmpdir(), 'gb-cap-a.gbr');
    const capFileB = path.join(os.tmpdir(), 'gb-cap-b.gbr');
    const capDirA = path.join(os.tmpdir(), 'gb-cap-dir');
    pc.grantFile(capFileA);
    pc.grantDir(capDirA);
    let capDenied = false, dirDenied = false;
    try { pc.assertFile(capFileB, '报告'); } catch (eCap) { capDenied = /未授权/.test(String(eCap && eCap.message || eCap)); }
    try { pc.assertDir(path.dirname(capDirA), '文件夹'); } catch (eDir) { dirDenied = /未授权/.test(String(eDir && eDir.message || eDir)); }
    const capOk = pc.hasFile(capFileA) && !pc.hasFile(capFileB) && pc.hasDir(capDirA) && capDenied && dirDenied &&
      pcMod.insideDir(path.join(capDirA, 'sub'), capDirA) && !pcMod.insideDir(capDirA + '-other', capDirA);
    const ipcCapStatic = srcHas(mainNow, "ipcMain.on('path:grant'") &&
      srcHas(preloadNow, "ipcRenderer.send('path:grant'") &&
      !srcHas(preloadNow, "ipcRenderer.sendSync('path:grant'") &&
      !/ipcMain\.on\('path:grant'[\s\S]{0,400}statSync/.test(mainNow) &&
      srcHas(mainNow, "PATH_CAP.hasFile(target)") &&
      srcHas(mainNow, "requireDirCap(chosenDir.trim()") &&
      srcHas(mainNow, "EXPORT_BROWSE.canEnter(sid, abs)") &&
      srcHas(mainNow, "requireFileCap(filePath, 'PDF')") &&
      srcHas(mainNow, "requireFileCap(String(file || ''), '图片')") &&
      srcHas(mainNow, "requireFileCap(file, '文件')");
    report('主进程文件/目录 capability：对话框与真实拖拽登记路径，readDoc/readImage/export:list-dir/save-project 拒绝未授权任意路径',
      capOk && ipcCapStatic, JSON.stringify({ capOk, ipcCapStatic }));

    const eb = ebMod.createExportBrowse();
    const ebRoot = path.join(os.tmpdir(), 'gb-eb-root');
    const ebChild = path.join(ebRoot, 'child');
    const ebOther = path.join(os.tmpdir(), 'gb-eb-other');
    eb.allow(101, ebChild);
    const ebOk = eb.canEnter(101, ebChild) && !eb.canEnter(202, ebChild) && !eb.canEnter(101, ebOther) &&
      eb.count(101) === 1;
    eb.clear(101);
    const ebClearOk = !eb.canEnter(101, ebChild) && eb.count(101) === 0;
    const openFileBlk = (mainNow.match(/ipcMain\.handle\('export:open-file'[\s\S]*?\n\}\);/) || [''])[0];
    const openDirBlk = (mainNow.match(/ipcMain\.handle\('export:open-dir'[\s\S]*?\n\}\);/) || [''])[0];
    const listDirBlk = (mainNow.match(/ipcMain\.handle\('export:list-dir'[\s\S]*?\n\}\);/) || [''])[0];
    const openCapOk = srcHas(openFileBlk, "requireFileCap(String(fp || ''), '文档')") &&
      srcHas(openDirBlk, "requireDirCap(String(dir || ''), '文件夹')") &&
      srcHas(listDirBlk, 'EXPORT_BROWSE.canEnter(sid, abs)') &&
      !srcHas(listDirBlk, 'PATH_CAP.grantDir(x.path)') &&
      !srcHas(listDirBlk, 'PATH_CAP.grantDir(parent)') &&
      srcHas(listDirBlk, 'EXPORT_BROWSE.allow(sid, x.path)') &&
      srcHas(mainNow, 'grantExportOutputs(dir, out)') &&
      srcHas(mainNow, 'grantFileCap(picked.path)') &&
      bcNow.REQUIRED_ASAR.indexOf('export-browse.js') >= 0;
    report('导出目录浏览与打开能力收窄：列目录仅登记当前窗口导航候选，export:open-file/open-dir 校验文件/目录 capability，导出成功登记产物路径',
      ebOk && ebClearOk && openCapOk, JSON.stringify({ ebOk, ebClearOk, openCapOk }));
    const readImgBlkNow = (mainNow.match(/ipcMain\.handle\('read-image'[\s\S]*?\n\}\);/) || [''])[0];
    const readImgAsyncOk = srcHas(readImgBlkNow, 'await fs.promises.stat(p)') &&
      srcHas(readImgBlkNow, 'await fs.promises.readFile(p)') &&
      !srcHas(readImgBlkNow, 'readFileSync') && !srcHas(readImgBlkNow, 'statSync') &&
      srcHas(readImgBlkNow, 'shrinkDataUrl(dataUrl');
    report('read-image 异步 stat/读盘，避免最大 12MB 图片同步读取阻塞主进程；12MB 限制与压缩返回保持不变',
      readImgAsyncOk, JSON.stringify({ readImgAsyncOk }));

    const licDirNow = path.join(ROOT, 'desktop', 'licenses');
    const licFiles = ['GPL-3.0.txt', 'THIRD_PARTY_NOTICES.txt', 'THIRD_PARTY_BOM.json', 'Electron-LICENSE.txt', 'PDFJS-LICENSE.txt', 'JSZip-LICENSE.txt', 'word-extractor-LICENSE.txt'];
    const licMissing = licFiles.filter(n => { try { const p = path.join(licDirNow, n); return !fs.existsSync(p) || fs.statSync(p).size < 500; } catch (e) { return true; } });
    const gplTxt = fs.readFileSync(path.join(licDirNow, 'GPL-3.0.txt'), 'utf8');
    const noticeTxt = fs.readFileSync(path.join(licDirNow, 'THIRD_PARTY_NOTICES.txt'), 'utf8');
    const bomNow = JSON.parse(fs.readFileSync(path.join(licDirNow, 'THIRD_PARTY_BOM.json'), 'utf8'));
    const bomLib = (bomNow.components || []).find(c => c.name === '@mlightcad/libredwg-web');
    const buildNow = fs.readFileSync(path.join(ROOT, 'desktop', 'build.js'), 'utf8');
    const licCheckOk = licMissing.length === 0 && srcHas(gplTxt, "GNU GENERAL PUBLIC LICENSE") && srcHas(gplTxt, "Version 3, 29 June 2007") &&
      noticeTxt.indexOf('@mlightcad/libredwg-web') >= 0 && noticeTxt.indexOf('GPL-3.0') >= 0 &&
      srcHas(noticeTxt, "registry.npmjs.org/@mlightcad/libredwg-web") && srcHas(noticeTxt, "github.com/mlightcad/libredwg-web") &&
      !!(bomLib && bomLib.license === 'GPL-3.0' && bomLib.source && bomLib.correspondingSourceOffer) &&
      bcNow.REQUIRED_ASAR.indexOf('licenses/GPL-3.0.txt') >= 0 && srcHas(buildNow, "copyAll(licensesSrc, path.join(appRoot, 'licenses'))") &&
      bcNow.findMissingLicenseFiles('').length === bcNow.REQUIRED_LICENSES.length && bcNow.findMissingLicenseFiles(path.join(ROOT, 'desktop')).length === 0;
    report('GPL-3.0 组件附带许可证全文、第三方 BOM、对应源码获取方式，并随包放入 app.asar 与 exe 同级 licenses/',
      licCheckOk, JSON.stringify({ licMissing, licCheckOk }));
  } catch (eAuditFix) {
    report('安全、发布与工程化审查修复回归', false, String(eAuditFix && eAuditFix.stack || eAuditFix));
  }

  /* 审查整改：大报告异步保存、DWG 零拷贝、键盘与窄窗、原子写持久化 */
  try {
    const AW = require('../../desktop/atomic-write.js');
    const STAB2 = require('../../desktop/stability.js');
    const DWG2 = require('../../desktop/dwg.js');
    const fixDir = fs.mkdtempSync(path.join(PROFILE, 'audit-fix-'));
    const bdir2 = path.join(fixDir, 'bak');
    const tA = path.join(fixDir, '报表A.gbr');
    const tB = path.join(fixDir, '报表B.gbr');
    fs.writeFileSync(tA, 'V1');
    const ba1 = await STAB2.createBackupAsync(bdir2, tA);
    fs.writeFileSync(tA, 'V2');
    const ba2 = await STAB2.createBackupAsync(bdir2, tA);
    const baDup = await STAB2.createBackupAsync(bdir2, tA);
    const bad = await STAB2.readBackupAsync(bdir2, ba2 && ba2.id);
    fs.writeFileSync(tA, 'V3');
    fs.writeFileSync(tB, 'B1');
    const parBk = await Promise.all([STAB2.createBackupAsync(bdir2, tA), STAB2.createBackupAsync(bdir2, tB)]);
    const bList2 = STAB2.listBackups(bdir2);
    const staleBakTmp = path.join(bdir2, 'old.gbr.12345.abc.abcdef12.tmp');
    const staleBakSub = path.join(bdir2, ba1.folder, 'old2.gbr.12345.abc.abcdef13.tmp');
    const freshBakTmp = path.join(bdir2, 'new.gbr.12345.abc.abcdef14.tmp');
    fs.writeFileSync(staleBakTmp, 'stale');
    fs.writeFileSync(staleBakSub, 'stale2');
    fs.writeFileSync(freshBakTmp, 'fresh');
    const oldBakTime = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(staleBakTmp, oldBakTime, oldBakTime);
    fs.utimesSync(staleBakSub, oldBakTime, oldBakTime);
    const removedBakTmp = STAB2.cleanupStaleBackupTemps(bdir2);
    const tmpLeft2 = fs.readdirSync(fixDir, { recursive: true }).filter(n => /\.tmp$/.test(String(n))).map(n => path.basename(String(n)));
    const bakTmpOk = removedBakTmp === 2 && !fs.existsSync(staleBakTmp) && !fs.existsSync(staleBakSub) && fs.existsSync(freshBakTmp) &&
      tmpLeft2.length === 1 && tmpLeft2[0] === 'new.gbr.12345.abc.abcdef14.tmp';
    try { fs.unlinkSync(freshBakTmp); } catch (eTmpRm) { }
    const tmpLeftFinal2 = fs.readdirSync(fixDir, { recursive: true }).filter(n => /\.tmp$/.test(String(n)));
    const asyncBackupOk = !!ba1 && !!ba2 && baDup === null && bad && bad.ok === true && bad.content === 'V2' &&
      !!parBk[0] && !!parBk[1] && bList2.length === 4 &&
      bList2.filter(x => x.origName === '报表A.gbr').length === 3 &&
      bList2.filter(x => x.origName === '报表B.gbr').length === 1 && tmpLeftFinal2.length === 0 && bakTmpOk;

    const fA = path.join(fixDir, 'out.docx');
    await AW.writeFileAtomic(fA, 'new1', 'utf8');
    const staleTmp = fA + '.12345.abc.abcdef12.tmp';
    const freshTmp = fA + '.12345.abc.abcdef13.tmp';
    fs.writeFileSync(staleTmp, 'stale');
    fs.writeFileSync(freshTmp, 'fresh');
    const oldTime = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(staleTmp, oldTime, oldTime);
    await AW.writeFileAtomic(fA, 'new2', 'utf8');
    const asyncAtomicOk = fs.readFileSync(fA, 'utf8') === 'new2' && !fs.existsSync(staleTmp) && fs.existsSync(freshTmp);

    const qOrder = [];
    const qA = STAB2.enqueueBackupOp(async function () { qOrder.push('a-start'); await new Promise(r => setTimeout(r, 40)); qOrder.push('a-end'); return 'a'; });
    const qB = STAB2.enqueueBackupOp(function () { qOrder.push('b-start'); return 'b'; });
    const qRes = await Promise.all([qA, qB]);
    const queueOk = JSON.stringify(qOrder) === '["a-start","a-end","b-start"]' && qRes[0] === 'a' && qRes[1] === 'b';
    const stabFixSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'stability.js'), 'utf8');
    const mainFixSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const blockOfFix = function (name) {
      const s = mainFixSrc.indexOf("ipcMain.handle('" + name + "'");
      if (s < 0) return '';
      const n = mainFixSrc.indexOf("ipcMain.handle('", s + 10);
      return mainFixSrc.slice(s, n > 0 ? n : mainFixSrc.length);
    };
    const backupQueueWiringOk = srcHas(stabFixSrc, 'let backupOpQueue = Promise.resolve()') &&
      srcHas(stabFixSrc, 'function enqueueBackupOp') && srcHas(stabFixSrc, 'cleanupStaleBackupTemps(dir)') &&
      ['backup:list', 'backup:read', 'backup:open-dir', 'backup:restore'].every(function (nm) {
        return srcHas(blockOfFix(nm), 'STABILITY.enqueueBackupOp');
      });
    report('备份并发隔离：异步备份与 list/read/open-dir/restore 共享串行队列，清理备份目录过期 .tmp',
      queueOk && backupQueueWiringOk && bakTmpOk,
      JSON.stringify({ queueOk, backupQueueWiringOk, bakTmpOk, qOrder, qRes }));

    const saveBlkFix = mainFixSrc.slice(mainFixSrc.indexOf("ipcMain.handle('save-project'"), mainFixSrc.indexOf("ipcMain.handle('file:release'"));
    const mainAsyncOk = srcHas(saveBlkFix, "withSaveQueue(targetKey") &&
      srcHas(saveBlkFix, "await STABILITY.createBackupAsync(backupDirPath(), target") &&
      srcHas(saveBlkFix, "await writeFileAtomicAsync(target, content, 'utf8')") &&
      !srcHas(saveBlkFix, "STABILITY.createBackup(backupDirPath(), target") &&
      !srcHas(saveBlkFix, "writeFileAtomic(target, content");
    report('保存大报告：旧报告备份/哈希/写盘异步化并同路径排队，异步原子写并清理过期 .tmp',
      asyncBackupOk && asyncAtomicOk && mainAsyncOk, JSON.stringify({ asyncBackupOk, asyncAtomicOk, mainAsyncOk }));

    const awFixSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'atomic-write.js'), 'utf8');
    const fsyncOk = srcHas(awFixSrc, "fs.fsyncSync(fd)") && srcHas(awFixSrc, "await fh.sync()") &&
      srcHas(awFixSrc, "cleanupStaleTempsSync(target)") && srcHas(awFixSrc, "await cleanupStaleTemps(target)");
    report('原子写入加固：同步/异步写临时文件后 fsync 再改名，只清理同一目标的过期遗留 .tmp',
      fsyncOk && asyncAtomicOk, JSON.stringify({ fsyncOk, asyncAtomicOk }));

    const abRaw = new Uint8Array(32);
    abRaw[0] = 9; abRaw[31] = 8;
    const abExact = DWG2._toArrayBufferExact(abRaw);
    const abSub = DWG2._toArrayBufferExact(abRaw.subarray(5, 10));
    const abSame = DWG2._toArrayBufferExact(abExact);
    const dwgCopyOk = abExact === abRaw.buffer && abExact.byteLength === 32 && abSame === abExact &&
      abSub.byteLength === 5 && new Uint8Array(abSub)[0] === abRaw[5];
    const dwgFixSrc = fs.readFileSync(path.join(ROOT, 'desktop', 'dwg.js'), 'utf8');
    const dwgAsyncOk = srcHas(dwgFixSrc, "await fs.promises.readFile(file)") &&
      srcHas(dwgFixSrc, "toArrayBufferExact(buf)") && !srcHas(dwgFixSrc, "new Uint8Array(buf)");
    report('DWG/DXF 异步读取并零拷贝传 ArrayBuffer 给解析库，避免 Uint8Array 二次整文件复制',
      dwgCopyOk && dwgAsyncOk, JSON.stringify({ dwgCopyOk, dwgAsyncOk }));

    let modalA11y = null;
    let wA11y = null;
    let layoutA11y = null, kbA11y = null, dragA11y = null;
    let navListA11y = null, navFocusA11y = null, navEnterA11y = null, backFocusA11y = null, backEnterA11y = null, crumbFallbackA11y = null, crumbAfterA11y = null;
    try {
      wA11y = new BrowserWindow({
        show: false, useContentSize: true, width: 1080, height: 680,
        webPreferences: { preload: path.join(ROOT, 'desktop', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: true, partition: 'gb-regress-audit-fix' }
      });
      await wA11y.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { __test: '1' } });
      await new Promise(r => setTimeout(r, 1500));
      const exA11y = (code) => wA11y.webContents.executeJavaScript(code, true);
      layoutA11y = await exA11y(`(function(){
        var acts=document.querySelectorAll('.topbar-actions .btn'), maxRight=0;
        for(var i=0;i<acts.length;i++){ var r=acts[i].getBoundingClientRect(); if(r.right>maxRight) maxRight=r.right; }
        var de=document.documentElement;
        return { sw:de.scrollWidth, cw:de.clientWidth, maxRight:Math.round(maxRight), innerW:window.innerWidth };
      })()`);
      await exA11y(`location.hash='#/c/7/7.1.1'; true`);
      await new Promise(r => setTimeout(r, 400));
      kbA11y = await exA11y(`(function(){
        var segs=Array.prototype.slice.call(document.querySelectorAll('.seg-i'));
        var target=segs.filter(function(s){return /达标/.test(s.textContent);})[0] || segs[0];
        var before=target?{cls:target.className,ti:target.getAttribute('tabindex'),role:target.getAttribute('role')}:null;
        if(target){ target.focus(); target.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})); }
        var opt=document.querySelector('.opt-i');
        var ob=opt?{cls:opt.className,ti:opt.getAttribute('tabindex'),role:opt.getAttribute('role'),aria:opt.getAttribute('aria-checked')}:null;
        if(opt){ opt.focus(); opt.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true})); }
        var row=document.createElement('b'); row.className='rc-add'; row.textContent='＋'; document.body.appendChild(row);
        return new Promise(function(resolve){ setTimeout(function(){
          var rowOk=row.getAttribute('tabindex')==='0' && row.getAttribute('role')==='button';
          var clicked=0; row.addEventListener('click',function(){clicked++;});
          row.focus(); row.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
          var after=target?{cls:target.className,aria:target.getAttribute('aria-checked'),focused:document.activeElement===target}:null;
          var oa=opt?{cls:opt.className,aria:opt.getAttribute('aria-checked')}:null;
          row.remove();
          resolve({ before:before, after:after, ob:ob, oa:oa, rowOk:rowOk, rowClick:clicked });
        }, 60); });
      })()`);
      dragA11y = await exA11y(`(async function(){
        await new Promise(function(r){ setTimeout(r, 150); });
        var imp = document.getElementById('evImport');
        var card = imp && imp.closest ? imp.closest('.card') : null;
        var mask = document.getElementById('dropMask');
        if (!card || !imp || !mask) return { err: 'missing card/imp/mask', card: !!card, imp: !!imp, mask: !!mask };
        function mkDt(name, type) {
          var dt = new DataTransfer();
          dt.items.add(new File(['{}'], name, { type: type || '' }));
          return dt;
        }
        function fire(target, type, dt) {
          var ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
          target.dispatchEvent(ev);
          return ev;
        }
        /* 报告文件拖到条文卡片：显示“松开打开报告”，卡片不能亮导入高亮 */
        var dtR = mkDt('项目.gbr', '');
        var rEnter = fire(card, 'dragenter', dtR);
        var rOver = fire(card, 'dragover', dtR);
        var reportState = { enterPrevented: rEnter.defaultPrevented, overPrevented: rOver.defaultPrevented,
          maskShown: !mask.hidden, dragOn: card.classList.contains('drag-on') };
        fire(card, 'dragleave', dtR);
        /* 非报告文档拖到同一卡片：仍正常亮导入高亮，不显示“打开项目”提示 */
        var dtN = mkDt('节能计算书.pdf', 'application/pdf');
        var nEnter = fire(card, 'dragenter', dtN);
        var nOver = fire(card, 'dragover', dtN);
        var normalState = { enterPrevented: nEnter.defaultPrevented, overPrevented: nOver.defaultPrevented,
          maskShown: !mask.hidden, dragOn: card.classList.contains('drag-on') };
        card.classList.remove('drag-on');
        mask.hidden = true;
        return { reportState: reportState, normalState: normalState };
      })()`);
      modalA11y = await exA11y(`(function(){
        var modalIds=['cls','upd','imp','pre','help','tplMg','impPreview','impConflict','expPick','expDone','bakDiff','srch'];
        var staticBad=[];
        modalIds.forEach(function(id){
          var root=document.getElementById(id);
          var box=root && root.querySelector('.cls-box,.pre-box,.imp-box,.upd-box,.srch-box');
          if(!box || box.getAttribute('role')!=='dialog' || box.getAttribute('aria-modal')!=='true' || !(box.getAttribute('aria-label')||box.getAttribute('aria-labelledby'))) staticBad.push(id);
        });
        var prev=document.getElementById('btnHelp');
        if(prev) prev.focus();
        var pre=document.getElementById('pre');
        pre.hidden=false;
        return new Promise(function(resolve){
          setTimeout(function(){
            var box=pre.querySelector('.pre-box');
            var aria={ role:box&&box.getAttribute('role'), modal:box&&box.getAttribute('aria-modal'), label:box&&box.getAttribute('aria-label') };
            var initialInside=pre.contains(document.activeElement);
            if(prev){ prev.focus(); prev.dispatchEvent(new FocusEvent('focusin',{bubbles:true})); }
            var bounced=pre.contains(document.activeElement);
            var f=Array.prototype.slice.call(pre.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(function(x){
              var cs=getComputedStyle(x); return x.getClientRects().length>0 && cs.display!=='none' && cs.visibility!=='hidden' && !x.closest('[hidden]');
            });
            var first=f[0], last=f[f.length-1], wrapForward=false, wrapBack=false;
            if(first&&last){
              last.focus();
              var evTab=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});
              last.dispatchEvent(evTab);
              wrapForward=evTab.defaultPrevented && document.activeElement===first;
              first.focus();
              var evShift=new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true});
              first.dispatchEvent(evShift);
              wrapBack=evShift.defaultPrevented && document.activeElement===last;
            }
            var focusVisibleCss=false;
            try {
              var cssAll=Array.prototype.slice.call(document.styleSheets).map(function(s){ try { return Array.prototype.map.call(s.cssRules||[],function(r){return r.cssText||'';}).join('\\n'); } catch(e){ return ''; } }).join('\\n');
              focusVisibleCss=/\\.pre-box[^{]*:focus-visible/.test(cssAll) && /outline:\\s*2px solid/.test(cssAll);
            } catch(eCss){}
            var evEsc=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
            var act=document.activeElement;
            (act&&act.dispatchEvent?act:document.body).dispatchEvent(evEsc);
            setTimeout(function(){
              var restored=document.activeElement===prev;
              resolve({ staticBad:staticBad, aria:aria, nFocus:f.length, initialInside:initialInside, bounced:bounced, wrapForward:wrapForward, wrapBack:wrapBack, focusVisibleCss:focusVisibleCss, escPrevented:evEsc.defaultPrevented, closed:pre.hidden, restored:restored });
            }, 120);
          }, 80);
        });
      })()`);
      await exA11y(`location.hash='#/'; true`);
      await new Promise(r => setTimeout(r, 320));
      navListA11y = await exA11y(`(function(){
        var nav=document.getElementById('nav');
        var links=Array.prototype.slice.call(nav.querySelectorAll('a'));
        var active=nav.querySelector('a.on');
        return {
          n: links.length,
          allHref: links.length > 0 && links.every(function(a){ return !!a.getAttribute('href') && a.getAttribute('href') === a.getAttribute('data-go'); }),
          allFocusable: links.every(function(a){ return a.tabIndex >= 0; }),
          activeCurrent: active ? active.getAttribute('aria-current') : '',
          activeGo: active ? active.getAttribute('data-go') : ''
        };
      })()`);
      navFocusA11y = await exA11y(`(function(){
        var a=document.querySelector('#nav a[data-go="#/c/5"]');
        if(!a) return { ok: false };
        a.focus();
        return { ok: document.activeElement === a, href: a.getAttribute('href'), ti: a.tabIndex };
      })()`);
      wA11y.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      wA11y.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      await new Promise(r => setTimeout(r, 320));
      navEnterA11y = await exA11y(`(function(){
        var on=document.querySelector('#nav a.on');
        return { hash: location.hash, head: (document.querySelector('.ch-head h2') || {}).textContent || '',
          activeGo: on ? on.getAttribute('data-go') : '', activeCurrent: on ? on.getAttribute('aria-current') : '' };
      })()`);
      backFocusA11y = await exA11y(`(function(){
        var a=document.querySelector('.ch-head a[data-go="#/"]');
        if(!a) return { ok: false };
        a.focus();
        return { ok: document.activeElement === a, href: a.getAttribute('href'), ti: a.tabIndex };
      })()`);
      wA11y.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      wA11y.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      await new Promise(r => setTimeout(r, 320));
      backEnterA11y = await exA11y(`(function(){
        var on=document.querySelector('#nav a.on');
        return { hash: location.hash, activeGo: on ? on.getAttribute('data-go') : '', activeCurrent: on ? on.getAttribute('aria-current') : '' };
      })()`);
      await exA11y(`location.hash='#/c/5'; true`);
      await new Promise(r => setTimeout(r, 280));
      crumbFallbackA11y = await exA11y(`(function(){
        var a=document.querySelector('.crumb a[data-go="#/"]');
        if(!a) return { ok: false };
        a.focus();
        var ev=new KeyboardEvent('keydown',{ key:'Enter', bubbles:true, cancelable:true });
        a.dispatchEvent(ev);
        return { ok: true, href: a.getAttribute('href'), ti: a.getAttribute('tabindex'), role: a.getAttribute('role'),
          focused: document.activeElement === a, prevented: ev.defaultPrevented };
      })()`);
      await new Promise(r => setTimeout(r, 280));
      crumbAfterA11y = await exA11y(`(function(){
        var on=document.querySelector('#nav a.on');
        return { hash: location.hash, activeGo: on ? on.getAttribute('data-go') : '' };
      })()`);
    } finally { if (wA11y) { try { wA11y.destroy(); } catch (eW) { } } }
    const layoutOk = !!layoutA11y && layoutA11y.sw <= layoutA11y.cw && layoutA11y.maxRight <= layoutA11y.cw + 1;
    const kbOk = !!kbA11y && kbA11y.before && kbA11y.before.ti === '0' && kbA11y.before.role === 'radio' &&
      kbA11y.after && /on-y/.test(kbA11y.after.cls) && kbA11y.after.aria === 'true' &&
      kbA11y.ob && kbA11y.ob.ti === '0' && kbA11y.ob.role === 'checkbox' &&
      kbA11y.oa && /\bon\b/.test(kbA11y.oa.cls) && kbA11y.oa.aria === 'true' &&
      kbA11y.rowOk && kbA11y.rowClick === 1;
    report('评分控件支持 Tab/Enter/Space 操作（含 ARIA 状态同步），1080×680 顶栏不横向溢出',
      layoutOk && kbOk, JSON.stringify({ layoutA11y, kbA11y }));
    const dragUiOk = !!(dragA11y && !dragA11y.err &&
      dragA11y.reportState && dragA11y.reportState.enterPrevented === true &&
      dragA11y.reportState.overPrevented === true && dragA11y.reportState.maskShown === true &&
      dragA11y.reportState.dragOn === false &&
      dragA11y.normalState && dragA11y.normalState.enterPrevented === true &&
      dragA11y.normalState.overPrevented === true && dragA11y.normalState.maskShown === false &&
      dragA11y.normalState.dragOn === true);
    report('条文卡片拖拽提示一致：.gbr/.json 显示“松开打开报告”且不亮导入高亮，普通文档仍亮导入高亮',
      dragUiOk, JSON.stringify(dragA11y));
    const modalA11yOk = !!(modalA11y &&
      modalA11y.staticBad && modalA11y.staticBad.length === 0 &&
      modalA11y.aria && modalA11y.aria.role === 'dialog' && modalA11y.aria.modal === 'true' && !!modalA11y.aria.label &&
      modalA11y.initialInside === true && modalA11y.bounced === true &&
      modalA11y.nFocus >= 2 && modalA11y.wrapForward === true && modalA11y.wrapBack === true &&
      modalA11y.focusVisibleCss === true && modalA11y.escPrevented === true &&
      modalA11y.closed === true && modalA11y.restored === true);
    report('模态弹窗可访问性：统一 dialog/aria-modal/标题，打开聚焦与 Tab 循环陷阱，Esc 兜底关闭并恢复触发焦点，焦点环可见',
      modalA11yOk, JSON.stringify(modalA11y));
    const navA11yOk = !!(navListA11y && navListA11y.n > 0 && navListA11y.allHref === true && navListA11y.allFocusable === true &&
      navListA11y.activeCurrent === 'page' && navListA11y.activeGo === '#/' &&
      navFocusA11y && navFocusA11y.ok === true && navFocusA11y.href === '#/c/5' && navFocusA11y.ti >= 0 &&
      navEnterA11y && navEnterA11y.hash === '#/c/5' && /^5/.test(navEnterA11y.head || '') &&
      navEnterA11y.activeGo === '#/c/5' && navEnterA11y.activeCurrent === 'page' &&
      backFocusA11y && backFocusA11y.ok === true && backFocusA11y.href === '#/' && backFocusA11y.ti >= 0 &&
      backEnterA11y && backEnterA11y.hash === '#/' && backEnterA11y.activeGo === '#/' && backEnterA11y.activeCurrent === 'page' &&
      crumbFallbackA11y && crumbFallbackA11y.ok === true && crumbFallbackA11y.ti === '0' && crumbFallbackA11y.role === 'link' &&
      crumbFallbackA11y.focused === true && crumbFallbackA11y.prevented === true &&
      crumbAfterA11y && crumbAfterA11y.hash === '#/' && crumbAfterA11y.activeGo === '#/');
    report('主导航与返回总览支持纯键盘操作：全部可聚焦、Enter 切换章节/回总览并同步 aria-current，无 href 面包屑也补 tabindex/链接语义/Enter 触发',
      navA11yOk, JSON.stringify({ navListA11y, navFocusA11y, navEnterA11y, backFocusA11y, backEnterA11y, crumbFallbackA11y, crumbAfterA11y }));
    const appManFull = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50378-2024', 'manifest.json'), 'utf8'));
    const probeRels = Array.from(new Set(['app.js', 'a11y.js', 'snippets-ui.js', 'text-clean.js', 'shared-checks.js', 'migration-report.js', 'clause-fold.js', 'backup-diff.js']
      .concat(appManFull.scripts || [], appManFull.dataParts || [], appManFull.ruleParts || [], appManFull.appParts || [])));
    const fullSrc = readAppSource ? readAppSource() : '';
    const probeMiss = [];
    for (const rel of probeRels) {
      const fp = path.join(ROOT, 'app', rel);
      if (!fs.existsSync(fp)) { probeMiss.push(rel); continue; }
      const lines = fs.readFileSync(fp, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 28 && !s.startsWith('//') && !s.startsWith('/*') && !s.startsWith('*') && s.indexOf('__app.') < 0 && s.indexOf('`') < 0);
      const probe = lines.sort((a, b) => b.length - a.length)[0] || '';
      if (!probe || !srcHas(fullSrc, probe)) probeMiss.push(rel);
    }
    report('readAppSource 已覆盖 app.js、a11y.js、boot 强制辅助脚本及 manifest 的 scripts/dataParts/ruleParts/appParts',
      probeMiss.length === 0 && srcHas(fullSrc, 'function cancelActivePickJob') && srcHas(fullSrc, 'data-gb-a11y') && probeRels.length > 30,
      JSON.stringify({ miss: probeMiss.slice(0, 8), files: probeRels.length }));
    try { fs.rmSync(fixDir, { recursive: true, force: true }); } catch (eFixRm) { }
  } catch (eFixAudit) {
    report('审查整改回归（异步保存/DWG 零拷贝/键盘与窄窗/原子写加固）', false, String(eFixAudit && eFixAudit.stack || eFixAudit));
  }

  /* 拖拽文件卡死/闪退防护：拖放事件里不做同步 IPC/主进程同步磁盘检查，非报告文档不抢识别落点，
     工业版所有拖入都阻止浏览器默认导航，跨规范有目标窗时不自动关闭当前空窗，并记录渲染进程无响应 */
  try {
    const mainDrag = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const preDrag = fs.readFileSync(path.join(ROOT, 'desktop', 'preload.js'), 'utf8');
    const ftDrag = fs.readFileSync(path.join(ROOT, 'app', 'files-tabs.js'), 'utf8');
    const mfDrag = fs.readFileSync(path.join(ROOT, 'app', 'multifile.js'), 'utf8');
    const indDrag = fs.readFileSync(path.join(ROOT, 'app', 'standards', 'gb50878-2013', 'ind-app.js'), 'utf8');
    const grantBlk = mainDrag.slice(mainDrag.indexOf("ipcMain.on('path:grant'"), mainDrag.indexOf("ipcMain.on('path:grant'") + 520);
    const routeBlk = mainDrag.slice(mainDrag.indexOf('async function routeOpenReport'), mainDrag.indexOf('async function routeOpenReport') + 3200);
    const indDragBlk = indDrag.slice(indDrag.indexOf('function bindDragDrop'), indDrag.indexOf('/* ---------- 顶栏高度'));
    const preDragOk = srcHas(preDrag, "pathOf: (file)") && srcHas(preDrag, "ipcRenderer.send('path:grant', p)") &&
      srcHas(preDrag, "pathsOf: (files)") && !srcHas(preDrag, "sendSync('path:grant'");
    const grantDragOk = srcHas(grantBlk, 'PATH_CAP.grantFile(abs)') && !srcHas(grantBlk, 'statSync') && !srcHas(grantBlk, 'existsSync');
    const ftDragOk = srcHas(ftDrag, 'function dragFirstFileName') && srcHas(ftDrag, 'return nm ? isReportName(nm) : false;') &&
      !srcHas(ftDrag, 'inImpTarget(e)') && !srcHas(ftDrag, "t.closest('.card')");
    const mfDragOk = srcHas(mfDrag, 'function dragPathsOf') && srcHas(mfDrag, 'window.GBApi.pathsOf(list)') &&
      srcHas(mfDrag, 'function dragIsReportFile(e)') && srcHas(mfDrag, "if (dragIsReportFile(e)) { clearDrag(); return; }");
    const indDragOk = srcHas(indDragBlk, "ev.preventDefault();\n      ev.stopPropagation();") &&
      srcHas(indDragBlk, "openInto(String(fr.result || ''), '', true)") && srcHas(indDragBlk, 'for (var i = 0; i < list.length; i++)');
    const routeDragOk = !/if \(wasBlank\) closeBlankWindow\(sw\)/.test(routeBlk) && srcHas(routeBlk, 'sendOpenPathToWindow(target, rd.abs)');
    const unresponsiveOk = srcHas(mainDrag, "logFatal('renderer-unresponsive'");
    report('拖拽防护：路径登记改异步不阻塞拖放、非报告文档交回识别卡片、工业版阻止默认打开并修回退参数、跨规范不再误关当前窗',
      preDragOk && grantDragOk && ftDragOk && mfDragOk && indDragOk && routeDragOk && unresponsiveOk,
      JSON.stringify({ preDragOk, grantDragOk, ftDragOk, mfDragOk, indDragOk, routeDragOk, unresponsiveOk }));
  } catch (eDragAudit) {
    report('拖拽防护回归', false, String(eDragAudit && eDragAudit.stack || eDragAudit));
  }

  /* 关窗兜底：加载中/短暂 unresponsive 不直接关窗，无回执也不静默 destroy，
     改原生确认框且仅用户点“强制关闭”才丢弃未保存修改；加载完补发待处理确认请求 */
  try {
    const CP = require(path.join(ROOT, 'desktop', 'close-policy.js'));
    const mainClose = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8');
    const closeStart = mainClose.indexOf("w.on('close'");
    const closeEnd = mainClose.indexOf("w.webContents.on('render-process-gone'");
    const closeBlk = mainClose.slice(closeStart, closeEnd);
    const promptStart = mainClose.indexOf('function askForceCloseAfterTimeout');
    const promptBlk = mainClose.slice(promptStart, promptStart + 2600);
    const wcLoading = { isDestroyed: () => false, isLoading: () => true, isCrashed: () => false };
    const wcCrashed = { isDestroyed: () => false, isLoading: () => false, isCrashed: () => true };
    const wcDestroyed = { isDestroyed: () => true, isLoading: () => false, isCrashed: () => false };
    const policyOk = CP.canCloseImmediately({ __unresponsive: true }, wcLoading) === false &&
      CP.canCloseImmediately({}, wcLoading) === false &&
      CP.canCloseImmediately({ __forceClose: true }, wcLoading) === true &&
      CP.canCloseImmediately({}, wcCrashed) === true && CP.canCloseImmediately({}, wcDestroyed) === true &&
      CP.askCloseWatchMs({ __unresponsive: false }) >= 8000 && CP.askCloseWatchMs({ __unresponsive: true }) > 0 &&
      CP.shouldForceDestroyAfterPrompt(1, { acked: false, closing: false, destroyed: false }) === true &&
      CP.shouldForceDestroyAfterPrompt(0, { acked: false, closing: false, destroyed: false }) === false &&
      CP.shouldForceDestroyAfterPrompt(1, { acked: true, unresponsive: false, closing: false, destroyed: false }) === false &&
      CP.shouldForceDestroyAfterPrompt(1, { acked: true, unresponsive: true, closing: false, destroyed: false }) === true &&
      CP.shouldWatchAckedHang({ __askCloseAcked: true, __unresponsive: true }) === true &&
      CP.shouldWatchAckedHang({ __askCloseAcked: true, __unresponsive: false }) === false &&
      CP.shouldWatchAckedHang({ __askCloseAcked: false, __unresponsive: true }) === false &&
      CP.shouldWatchAckedHang({ __askCloseAcked: true, __unresponsive: true, __closePromptOpen: true }) === false &&
      CP.shouldWatchAckedHang({ __askCloseAcked: true, __unresponsive: true, __closing: true }) === false;
    const unresponsiveBlk = (mainClose.match(/w\.webContents\.on\('unresponsive',[\s\S]*?\n  \}\);/) || [''])[0];
    const responsiveBlk = (mainClose.match(/w\.webContents\.on\('responsive',[\s\S]*?\n  \}\);/) || [''])[0];
    const srcCloseOk = srcHas(mainClose, "const CLOSE_POLICY = require('./close-policy.js');") &&
      !srcHas(closeBlk, 'isLoading()') && !srcHas(closeBlk, 'w.destroy()') &&
      srcHas(closeBlk, 'CLOSE_POLICY.canCloseImmediately(w, w.webContents)') &&
      srcHas(closeBlk, 'CLOSE_POLICY.askCloseWatchMs(w)') &&
      srcHas(closeBlk, 'CLOSE_POLICY.shouldWatchAckedHang(w)') &&
      srcHas(promptBlk, 'dialog.showMessageBox(w,') && srcHas(promptBlk, "'继续等待'") && srcHas(promptBlk, "'强制关闭'") &&
      srcHas(promptBlk, 'CLOSE_POLICY.shouldForceDestroyAfterPrompt') && srcHas(promptBlk, 'w.destroy()') &&
      srcHas(promptBlk, 'if (w.__askCloseAcked && !w.__unresponsive) return;') &&
      srcHas(promptBlk, 'unresponsive: unresponsiveAtPrompt || !!w.__unresponsive') &&
      srcHas(unresponsiveBlk, 'CLOSE_POLICY.shouldWatchAckedHang(w)') &&
      srcHas(unresponsiveBlk, 'setTimeout(askForceCloseAfterTimeout, CLOSE_POLICY.askCloseWatchMs(w))') &&
      srcHas(responsiveBlk, 'w.__askCloseAcked && w.__closeWatch && !w.__closePromptOpen') &&
      srcHas(mainClose, 'if (w.__askClosePending && !w.__askCloseAcked && !w.__closing && !w.__forceClose)');
    report('关窗兜底：加载中/无响应不静默强关，无回执改原生确认框，仅用户选择强制关闭才丢弃未保存内容；确认层回执后卡死可兜底强关',
      policyOk && srcCloseOk, JSON.stringify({ policyOk, srcCloseOk, closeStart, promptStart }));
  } catch (eCloseAudit) {
    report('关窗兜底回归', false, String(eCloseAudit && eCloseAudit.stack || eCloseAudit));
  }

  /* 测试入口健壮性：终端若带 ELECTRON_RUN_AS_NODE，electron 会按纯 Node 执行并拒绝 Electron 参数，
     run.cmd 必须先清掉该变量；回归临时目录允许用 GB_TEST_TMP 覆盖，默认仍落到 E 盘绿建临时目录 */
  try {
    const runCmdSrc = fs.readFileSync(path.join(ROOT, 'test', 'run.cmd'), 'utf8');
    const regressSrc = fs.readFileSync(path.join(ROOT, 'test', 'regress.js'), 'utf8');
    const cmdClearOk = runCmdSrc.indexOf('set "ELECTRON_RUN_AS_NODE="') >= 0;
    const tmpEnvOk = regressSrc.indexOf('process.env.GB_TEST_TMP') >= 0 &&
      regressSrc.indexOf('if (fs.existsSync(path.parse(TEST_TMP_ROOT).root))') >= 0 &&
      regressSrc.indexOf('process.env.TEMP = TEST_TMP_ROOT') >= 0;
    report('测试入口清理 ELECTRON_RUN_AS_NODE，回归临时目录支持 GB_TEST_TMP 环境变量覆盖并保留 E 盘默认值',
      cmdClearOk && tmpEnvOk, JSON.stringify({ cmdClearOk, tmpEnvOk }));
  } catch (eEntryAudit) {
    report('测试入口健壮性回归', false, String(eEntryAudit && eEntryAudit.stack || eEntryAudit));
  }

};
