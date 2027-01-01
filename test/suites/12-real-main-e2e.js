'use strict';
/* 真实主进程集成回归：用隔离的临时用户目录启动正式 desktop/main.js（不带测试桩），
   通过 test/e2e/real-main-driver.js 驱动真实窗口完成新建→评分→自动存档→保存→重开→打开→导出→打开产物；
   另跑一次故障注入（禁用 save-project）确认保存接口被破坏时测试必然失败。 */
module.exports = async function (ctx) {
  const { fs, path, os, ROOT, report } = ctx;
  const { spawn } = require('child_process');
  const driver = path.join(ROOT, 'test', 'e2e', 'real-main-driver.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-real-main-e2e-'));
  const tmpDirs = [];
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function norm(p) { try { return path.resolve(String(p || '')).toLowerCase(); } catch (e) { return String(p || '').toLowerCase(); } }
  function mkRun(name) {
    const dir = path.join(root, name);
    const profile = path.join(dir, 'profile');
    const outDir = path.join(dir, 'out');
    fs.mkdirSync(profile, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });
    tmpDirs.push(dir);
    return {
      dir: dir, profile: profile, outDir: outDir,
      resultPath: path.join(dir, 'result.json'),
      savedPath: path.join(outDir, '集成冒烟-已保存.gbr'),
      exportPath: path.join(outDir, '集成冒烟-导出报告.docx')
    };
  }
  function runDriver(run, phase, fault, extraEnv, timeoutMs, killOnCrashReady) {
    return new Promise(function (resolve) {
      const env = Object.assign({}, process.env, {
        GB_E2E_TEST: '1',
        GB_E2E_PHASE: phase,
        GB_E2E_PROFILE: run.profile,
        GB_E2E_RESULT: run.resultPath,
        GB_E2E_SAVE_PATH: run.savedPath,
        GB_E2E_EXPORT_PATH: run.exportPath,
        GB_E2E_PROJECT_NAME: '真实主进程集成项目'
      }, extraEnv || {});
      if (fault) env.GB_E2E_FAULT = fault;
      else delete env.GB_E2E_FAULT;
      delete env.ELECTRON_RUN_AS_NODE;
      delete env.NODE_OPTIONS;
      if (!extraEnv || !Object.prototype.hasOwnProperty.call(extraEnv, 'GB_SMOKE')) delete env.GB_SMOKE;
      if (!extraEnv || !Object.prototype.hasOwnProperty.call(extraEnv, 'GB_E2E_SMOKE_FAIL')) delete env.GB_E2E_SMOKE_FAIL;
      const child = spawn(process.execPath, ['--disable-error-dialogs', driver], {
        cwd: ROOT, env: env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
      });
      let stdout = '', stderr = '', done = false, timer = null, crashTimer = null, forcedCrash = false;
      child.stdout.on('data', function (d) { stdout += String(d || ''); if (stdout.length > 20000) stdout = stdout.slice(-20000); });
      child.stderr.on('data', function (d) { stderr += String(d || ''); if (stderr.length > 20000) stderr = stderr.slice(-20000); });
      function finish(extra) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (crashTimer) clearInterval(crashTimer);
        let res = null;
        try { res = JSON.parse(fs.readFileSync(run.resultPath, 'utf8')); } catch (e) { }
        resolve(Object.assign({ code: child.exitCode, signal: child.signalCode, res: res, stdout: stdout.slice(-2000), stderr: stderr.slice(-2000), forcedCrash: forcedCrash }, extra || {}));
      }
      if (killOnCrashReady) {
        /* 崩溃恢复用例：驱动写完“自动存档已 dirty 落盘”后仍保持运行，由测试主动强杀整棵进程树模拟真实崩溃 */
        crashTimer = setInterval(function () {
          if (done || forcedCrash) return;
          try {
            const rr = JSON.parse(fs.readFileSync(run.resultPath, 'utf8'));
            if (!(rr && rr.crashReady === true)) return;
            forcedCrash = true;
            clearInterval(crashTimer); crashTimer = null;
            try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); }
            catch (eKill) { try { child.kill(); } catch (eKill2) { } }
          } catch (ePoll) { }
        }, 150);
      }
      timer = setTimeout(function () {
        try { child.kill(); } catch (e) { }
        try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); } catch (e2) { }
        finish({ timedOut: true });
      }, timeoutMs || (fault ? 50000 : 100000));
      child.on('close', function (code, signal) {
        if (child.exitCode === null && typeof code === 'number') child.exitCode = code;
        child.signalCode = signal || child.signalCode;
        finish({});
      });
      child.on('error', function (err) { finish({ spawnError: String(err && err.message || err) }); });
    });
  }

  let normalRun = null, faultRun = null;
  try {
    /* 正常链路：phase1 建新报告/评分/确认控制项/自动存档/保存；phase2 同 profile 重开/打开 .gbr/导出并打开 docx */
    normalRun = mkRun('normal');
    const p1 = await runDriver(normalRun, '1', '');
    const p1ok = !!(p1.code === 0 && !p1.timedOut && p1.res && p1.res.ok === true && p1.res.steps && p1.res.steps.newReport &&
      p1.res.steps.newReport.n === 1 && p1.res.steps.projectName && p1.res.steps.projectName.value === '真实主进程集成项目' &&
      p1.res.steps.score && Number(p1.res.steps.score.raw) > 0 &&
      p1.res.steps.controls && p1.res.steps.controls.ctlPending === 0 &&
      p1.res.steps.autosave && p1.res.steps.autosave.order && p1.res.steps.autosave.order.length === 1 &&
      p1.res.steps.save && p1.res.steps.save.active && p1.res.steps.save.active.dirty === false &&
      p1.res.steps.autosaveAfterSave && p1.res.steps.autosaveAfterSave.dirty === false &&
      p1.res.calls && p1.res.calls.saveDialogs && p1.res.calls.saveDialogs.length === 1 &&
      /保存报告数据/.test(p1.res.calls.saveDialogs[0].title || '') &&
      fs.existsSync(normalRun.savedPath) && fs.statSync(normalRun.savedPath).size > 100);
    let p2ok = false, p2 = null;
    if (p1ok) {
      p2 = await runDriver(normalRun, '2', '');
      const exportStat = fs.existsSync(normalRun.exportPath) ? fs.statSync(normalRun.exportPath) : null;
      const opened = ((p2.res && p2.res.calls && p2.res.calls.opened) || []).map(norm);
      p2ok = !!(p2.code === 0 && !p2.timedOut && p2.res && p2.res.ok === true && p2.res.steps &&
        p2.res.steps.reopenAutosave && p2.res.steps.reopenAutosave.projectName === '真实主进程集成项目' &&
        Number(p2.res.steps.reopenAutosave.raw421) > 0 &&
        p2.res.steps.reopenAutosave.active && norm(p2.res.steps.reopenAutosave.active.file) === norm(normalRun.savedPath) &&
        p2.res.steps.newTab && p2.res.steps.newTab.n >= 2 &&
        p2.res.steps.openSaved && p2.res.steps.openSaved.projectName === '真实主进程集成项目' &&
        Number(p2.res.steps.openSaved.raw421) > 0 &&
        p2.res.steps.exportDocx && p2.res.steps.exportDocx.size > 1000 &&
        p2.res.steps.exportDocx.ui && p2.res.steps.exportDocx.ui.done === true &&
        p2.res.steps.exportDocx.ui.sum === '已导出 1 份' &&
        p2.res.steps.openExported && p2.res.steps.openExported.opened &&
        opened.indexOf(norm(normalRun.exportPath)) >= 0 &&
        exportStat && exportStat.size > 1000);
    }
    report('真实主进程隔离集成：正式 main.js 启动完成新建→评分→自动存档→保存→重开→打开→导出→打开产物',
      !!(p1ok && p2ok),
      JSON.stringify({
        p1: { code: p1.code, timedOut: p1.timedOut, ok: p1.res && p1.res.ok, failedStage: p1.res && p1.res.failedStage, error: p1.res && p1.res.error, steps: p1.res && p1.res.steps, stderr: p1.stderr },
        p2: p2 ? { code: p2.code, timedOut: p2.timedOut, ok: p2.res && p2.res.ok, failedStage: p2.res && p2.res.failedStage, error: p2.res && p2.res.error, steps: p2.res && p2.res.steps, calls: p2.res && p2.res.calls, stderr: p2.stderr } : null
      }));

    /* 故障注入：禁用真实 save-project handler，链路必须在保存阶段失败且不产生保存文件 */
    faultRun = mkRun('fault-save');
    const pf = await runDriver(faultRun, '1', 'save');
    const faultOk = !!(pf.code === 3 && !pf.timedOut && pf.res && pf.res.ok === false && pf.res.failedStage === 'save' &&
      pf.res.fault === 'save' && pf.res.saveFileExists === false &&
      !fs.existsSync(faultRun.savedPath) &&
      pf.res.steps && pf.res.steps.saveProbe && pf.res.steps.saveProbe.active &&
      pf.res.steps.saveProbe.active.dirty === true && !pf.res.steps.saveProbe.active.file);
    report('真实主进程集成故障注入：禁用 save-project 后保存阶段失败且不产生 .gbr，证明链路真正经过主进程保存接口',
      faultOk,
      JSON.stringify({ code: pf.code, timedOut: pf.timedOut, ok: pf.res && pf.res.ok, failedStage: pf.res && pf.res.failedStage, fault: pf.res && pf.res.fault, saveFileExists: pf.res && pf.res.saveFileExists, error: pf.res && pf.res.error, steps: pf.res && pf.res.steps, stderr: pf.stderr }));

    /* 异常保存与混合导出：真实主进程注入第二次写盘 rename EACCES（模拟磁盘只读/占用），
       校验失败提示、原文件未改、无 .tmp 残留、原窗口锁保留（第二窗口仍冲突）、重试保存成功；
       随后同一 profile 重开并用 ~$ Word 锁模拟目标占用，取消导出不写文件且再次导出成功。 */
    const abnormalRun = mkRun('abnormal-save-write');
    const pa1 = await runDriver(abnormalRun, '1', 'save-write');
    const sw = pa1.res && pa1.res.steps && pa1.res.steps.saveWriteFail;
    const sr = pa1.res && pa1.res.steps && pa1.res.steps.saveWriteRetry;
    const abnormalSaveOk = !!(pa1.code === 0 && !pa1.timedOut && pa1.res && pa1.res.ok === true &&
      sw && sw.fileUnchanged === true &&
      sw.failActive && sw.failActive.dirty === true && sw.failActive.file &&
      /保存失败/.test(sw.failToast || '') && /占用|写入权限/.test(sw.failToast || '') &&
      Array.isArray(sw.beforeTmp) && sw.beforeTmp.length === 0 &&
      Array.isArray(sw.afterTmp) && sw.afterTmp.length === 0 &&
      sw.lockProbe && sw.lockProbe.ok === false && sw.lockProbe.conflict === true &&
      sr && sr.active && sr.active.dirty === false && sr.contentUpdated === true &&
      /已保存/.test(sr.toast || '') && Array.isArray(sr.afterTmp) && sr.afterTmp.length === 0 &&
      sr.renameCount >= 3);
    let abnormalExportOk = false, pa2 = null;
    if (abnormalSaveOk) {
      pa2 = await runDriver(abnormalRun, '2', 'export-occupied');
      const eo = pa2.res && pa2.res.steps && pa2.res.steps.exportOccupiedCancel;
      const ex = pa2.res && pa2.res.steps && pa2.res.steps.exportDocx;
      const promptBtnOk = !!(eo && eo.prompts && eo.prompts[0] && eo.prompts[0].title === '导出文件被占用' &&
        eo.prompts[0].buttons && eo.prompts[0].buttons.indexOf('重试') >= 0 &&
        eo.prompts[0].buttons.indexOf('自动另存为（2）') >= 0 && eo.prompts[0].buttons.indexOf('取消') >= 0);
      const bp = pa2.res && pa2.res.steps && pa2.res.steps.exportBatchPartial;
      const bres = bp && bp.res, bf = bres && bres.files;
      const batchOk = !!(bp && bres && bres.ok === false && bres.partial === true &&
        Array.isArray(bf) && bf.length === 2 &&
        bf[0] && bf[0].kind === 'self' && bf[0].ok === true && /混合-正常\.docx$/.test(String(bf[0].path || '')) &&
        bf[1] && bf[1].kind === 'self' && bf[1].ok === false && bf[1].canceled === true && /已取消导出/.test(String(bf[1].error || '')) &&
        bp.okFileExists === true && bp.okFileSize > 1000 && bp.canceledFileExists === false && bp.lockStillExists === true &&
        Array.isArray(bp.newPrompts) && bp.newPrompts.length === 1 && bp.newPrompts[0].title === '导出文件被占用');
      abnormalExportOk = !!(pa2.code === 0 && !pa2.timedOut && pa2.res && pa2.res.ok === true &&
        eo && eo.prompts && eo.prompts.length === 1 && promptBtnOk &&
        eo.doneHidden === true && eo.fileExists === false && eo.lockStillExists === true &&
        ex && ex.size > 1000 && ex.ui && ex.ui.done === true && ex.ui.sum === '已导出 1 份' && batchOk &&
        fs.existsSync(abnormalRun.exportPath) && fs.statSync(abnormalRun.exportPath).size > 1000);
    }
    report('真实主进程异常保存/混合导出：写盘 rename 失败提示且原文件与锁不变、无 tmp 残留、重试成功；导出占用取消不写文件、解除占用后可重试导出',
      !!(abnormalSaveOk && abnormalExportOk),
      JSON.stringify({
        save: { code: pa1.code, timedOut: pa1.timedOut, ok: pa1.res && pa1.res.ok, failedStage: pa1.res && pa1.res.failedStage,
          error: pa1.res && pa1.res.error, steps: pa1.res && pa1.res.steps, stderr: pa1.stderr },
        exp: pa2 ? { code: pa2.code, timedOut: pa2.timedOut, ok: pa2.res && pa2.res.ok, failedStage: pa2.res && pa2.res.failedStage,
          error: pa2.res && pa2.res.error, steps: pa2.res && pa2.res.steps, calls: pa2.res && pa2.res.calls, stderr: pa2.stderr } : null
      }));

    /* 退出确认：关闭真实主进程窗口 → 取消保留窗口和未保存改动 → 再次关闭并“保存并退出”，
       验证保存后的 .gbr 包含最新改动、自动存档 dirty 清零、进程自然退出 0、无 tmp 残留 */
    const exitRun = mkRun('exit-confirm');
    const pe = await runDriver(exitRun, 'exit', '', { GB_E2E_PROJECT_NAME: '退出确认集成项目' }, 70000);
    let exitManifest = null;
    try { exitManifest = JSON.parse(fs.readFileSync(path.join(exitRun.profile, 'autosave-v2', 'manifest.json'), 'utf8')); } catch (eM) { }
    const exitSavedText = fs.existsSync(exitRun.savedPath) ? fs.readFileSync(exitRun.savedPath, 'utf8') : '';
    const exitMetaHit = !!(exitManifest && exitManifest.meta && Object.keys(exitManifest.meta).some(function (k) {
      const x = exitManifest.meta[k];
      return x && norm(x.file) === norm(exitRun.savedPath) && x.dirty === false;
    }));
    const exitTmpLeft = fs.existsSync(exitRun.outDir) ? fs.readdirSync(exitRun.outDir).filter(function (n) { return /\.tmp$/i.test(n); }) : [];
    const exitSteps = pe.res && pe.res.steps || {};
    const exitOk = !!(pe.code === 0 && !pe.timedOut && pe.res && pe.res.ok === true && pe.res.exitAwaitingQuit === true &&
      exitSteps.exitNew && exitSteps.exitName && exitSteps.exitScore &&
      exitSteps.exitDirtyAutosave && exitSteps.exitDirtyAutosave.dirty === true &&
      exitSteps.exitModal1 && /关掉前保存/.test(exitSteps.exitModal1.title || '') &&
      exitSteps.exitCancel && exitSteps.exitCancel.alive === true && exitSteps.exitCancel.maskHidden === true &&
      exitSteps.exitCancel.active && exitSteps.exitCancel.active.dirty === true &&
      exitSteps.exitCancel.fileHasMarker === false &&
      exitSteps.exitModal2 && /关掉前保存/.test(exitSteps.exitModal2.title || '') &&
      exitSteps.exitSave && exitSteps.exitSave.requested === true && exitSteps.exitSave.beforeFileHasMarker === false &&
      exitSavedText.indexOf('退出确认前未保存修改') >= 0 && exitMetaHit && exitTmpLeft.length === 0);
    report('真实主进程退出确认：取消关闭保留窗口与脏状态；保存并退出写入最新 .gbr、自动存档 dirty 清零且自然退出 0',
      exitOk,
      JSON.stringify({
        code: pe.code, timedOut: pe.timedOut, forcedCrash: pe.forcedCrash, ok: pe.res && pe.res.ok,
        failedStage: pe.res && pe.res.failedStage, error: pe.res && pe.res.error, steps: exitSteps,
        savedHasMarker: exitSavedText.indexOf('退出确认前未保存修改') >= 0, exitMetaHit: exitMetaHit,
        tmpLeft: exitTmpLeft, stderr: pe.stderr
      }));

    /* 崩溃恢复：真实主进程内做未保存改动，自动存档落盘 dirty 后强杀进程树，同 profile 重启恢复内容 */
    const crashRun = mkRun('crash-recover');
    const crashName = '崩溃恢复集成项目';
    const pc = await runDriver(crashRun, 'crash', '', { GB_E2E_PROJECT_NAME: crashName }, 45000, true);
    const crashSteps = pc.res && pc.res.steps || {};
    const crashReady = !!(pc.forcedCrash === true && !pc.timedOut && pc.res && pc.res.ok === true && pc.res.crashReady === true &&
      crashSteps.crashReady && crashSteps.crashReady.autosave && crashSteps.crashReady.autosave.dirty === true &&
      crashSteps.crashReady.savedFileExists === false && !fs.existsSync(crashRun.savedPath));
    let recoverOk = false, pr = null, rec = null;
    if (crashReady) {
      pr = await runDriver(crashRun, 'recover', '', { GB_E2E_PROJECT_NAME: crashName }, 60000);
      rec = pr.res && pr.res.steps && pr.res.steps.crashRecovered;
      recoverOk = !!(pr.code === 0 && !pr.timedOut && pr.res && pr.res.ok === true && rec &&
        rec.projectName === crashName && rec.marker === '崩溃前未保存修改' && Number(rec.raw421) > 0 &&
        rec.dirty === true);
    }
    report('真实主进程崩溃恢复：未保存修改自动存档后强杀进程，同 profile 重开恢复项目名、评分与 dirty 标记',
      crashReady && recoverOk,
      JSON.stringify({
        crash: { code: pc.code, timedOut: pc.timedOut, forcedCrash: pc.forcedCrash, ok: pc.res && pc.res.ok,
          failedStage: pc.res && pc.res.failedStage, error: pc.res && pc.res.error, steps: crashSteps, stderr: pc.stderr },
        recover: pr ? { code: pr.code, timedOut: pr.timedOut, ok: pr.res && pr.res.ok, failedStage: pr.res && pr.res.failedStage,
          error: pr.res && pr.res.error, steps: pr.res && pr.res.steps, stderr: pr.stderr } : null
      }));

    /* 冒烟门禁：真实 main.js 的 GB_SMOKE 成功返回 0，注入失败必须返回非零且不产出 smoke.json */
    const smokeOkRun = mkRun('smoke-ok');
    const smokeOkOut = path.join(smokeOkRun.dir, 'smoke-out');
    fs.mkdirSync(smokeOkOut, { recursive: true });
    const psOk = await runDriver(smokeOkRun, 'smoke', '', { GB_SMOKE: '1', GB_SMOKE_OUT: smokeOkOut }, 45000);
    let smokeJson = null;
    try { smokeJson = JSON.parse(fs.readFileSync(path.join(smokeOkOut, 'smoke.json'), 'utf8')); } catch (e) { }
    const smokeOkPass = !!(psOk.code === 0 && !psOk.timedOut && /SMOKE_OK/.test(psOk.stdout) &&
      smokeJson && smokeJson.clauses === 117 && smokeJson.cards > 0 && smokeJson.api === true &&
      fs.existsSync(path.join(smokeOkOut, 'smoke.png')));
    const smokeFailRun = mkRun('smoke-fail');
    const smokeFailOut = path.join(smokeFailRun.dir, 'smoke-out');
    fs.mkdirSync(smokeFailOut, { recursive: true });
    const psFail = await runDriver(smokeFailRun, 'smoke', '', { GB_SMOKE: '1', GB_E2E_SMOKE_FAIL: '1', GB_SMOKE_OUT: smokeFailOut }, 30000);
    const smokeFailPass = !!(psFail.code === 1 && !psFail.timedOut &&
      /SMOKE_FAIL/.test(psFail.stdout + psFail.stderr) && !fs.existsSync(path.join(smokeFailOut, 'smoke.json')));
    report('冒烟门禁：GB_SMOKE 断言核心页面并返回退出码；注入冒烟失败时返回非零且不写产物',
      smokeOkPass && smokeFailPass,
      JSON.stringify({ ok: { code: psOk.code, timedOut: psOk.timedOut, stdout: psOk.stdout.slice(-500), stderr: psOk.stderr.slice(-500), smokeJson }, fail: { code: psFail.code, timedOut: psFail.timedOut, stdout: psFail.stdout.slice(-500), stderr: psFail.stderr.slice(-500) } }));
  } catch (e) {
    report('真实主进程隔离集成回归', false, String(e && e.stack || e));
  } finally {
    for (let i = 0; i < 5 && fs.existsSync(root); i++) {
      try { fs.rmSync(root, { recursive: true, force: true }); } catch (e) { await sleep(180); }
    }
  }
};
