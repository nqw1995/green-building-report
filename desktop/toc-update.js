'use strict';
/* 导出 Word 后刷新目录页码：
   1) 优先调用本机 WPS/Word COM，把导出件按实际内容重新分页，读取每个目录书签所在页码；
   2) 只回写原 docx 目录 PAGEREF 域的缓存页码，不用 Office 重存整份文档，避免丢格式/书签/标记；
   3) 找不到 Office 或读取失败时，写入 <w:updateFields w:val="true"/> 兜底，打开时由 Word/WPS 提醒更新域。
   整份 docx 的解压、XML 扫描回写和重新压缩放到 toc-worker.js 工作线程，主进程只负责 Office/PowerShell 分页和进度协调。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Worker } = require('worker_threads');
const { collectTocBookmarks, applyTocPagesXml } = require('./toc-xml.js');

/* 打包后 __dirname 位于 app.asar 内，外部 PowerShell 不能直接读 asar 路径；
   build.js 已把 read-docx-pages.ps1 解包到 app.asar.unpacked，这里同步换成真实路径。 */
function resolveScriptPath(rootDir, rel) {
  const p = path.join(String(rootDir || ''), rel || '');
  return p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
}

async function readBookmarkPagesViaOffice(docxPath, names, opts) {
  opts = opts || {};
  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = resolveScriptPath(__dirname, path.join('lib', 'read-docx-pages.ps1'));
  const nonce = 'gb_toc_' + process.pid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  const namesFile = path.join(os.tmpdir(), nonce + '.json');
  const pidFile = path.join(os.tmpdir(), nonce + '.pid');
  /* 让 WPS/Word 打开临时副本读取分页，绝不直接打开待导出的正式文件：
     否则 Office 关闭文档后句柄可能短暂不释放，紧接着回写正式 docx 会误报文件被占用。 */
  const probePath = path.join(os.tmpdir(), nonce + '.docx');
  try {
    fs.writeFileSync(namesFile, JSON.stringify(names), 'utf8');
    await fs.promises.copyFile(docxPath, probePath);
  } catch (e) {
    try { fs.unlinkSync(namesFile); } catch (e2) { }
    try { fs.unlinkSync(probePath); } catch (e3) { }
    throw new Error('无法创建目录分页检查副本：' + String((e && e.message) || e));
  }
  function dropProbe() {
    for (let i = 0; i < 8; i++) {
      try {
        if (!fs.existsSync(probePath)) return;
        fs.unlinkSync(probePath);
        return;
      } catch (e) {
        if (i === 7) return;
      }
    }
  }
  return new Promise(function (resolve, reject) {
    let child = null, done = false, out = '', err = '', timer = null;
    function cleanup() {
      try { if (fs.existsSync(namesFile)) fs.unlinkSync(namesFile); } catch (e) { }
      try { if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile); } catch (e) { }
      dropProbe();
      /* Office 释放文件句柄可能略滞后，短延迟再补删一次，不阻塞导出 */
      const t = setTimeout(function () {
        try {
          if (fs.existsSync(probePath)) { fs.unlinkSync(probePath); }
        } catch (e) { }
      }, 800);
      try { if (t.unref) t.unref(); } catch (e) { }
    }
    function killOwned() {
      try {
        const pid = parseInt(String(fs.readFileSync(pidFile, 'utf8') || '').trim(), 10);
        if (pid > 0) { try { process.kill(pid); } catch (e) { } }
      } catch (e) { }
    }
    function finish(error, val) {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      cleanup();
      if (error) reject(error); else resolve(val);
    }
    try {
      child = spawn(psExe, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
        '-Path', probePath, '-NamesFile', namesFile, '-PidFile', pidFile], { windowsHide: true });
    } catch (e) {
      cleanup();
      reject(new Error('无法启动目录刷新脚本：' + String((e && e.message) || e)));
      return;
    }
    timer = setTimeout(function () {
      try { child.kill(); } catch (e) { }
      killOwned();
      finish(new Error('目录页码刷新超时'));
    }, Math.max(5000, Number(opts.timeoutMs) || 60000));
    child.stdout.on('data', function (d) { out += d.toString('utf8'); });
    child.stderr.on('data', function (d) { err += d.toString('utf8'); });
    child.on('error', function (e) { finish(new Error('目录刷新脚本启动失败：' + String((e && e.message) || e))); });
    child.on('close', function (code) {
      if (done) return;
      const pm = /__PAGES__([^\r\n]+)/.exec(out);
      if (pm) {
        try {
          const pages = JSON.parse(pm[1]);
          if (!pages || typeof pages !== 'object' || Array.isArray(pages)) throw new Error('目录页码格式错误');
          const eng = /__ENGINE__([^\r\n]+)/.exec(out);
          finish(null, { ok: true, pages: pages, engine: (eng ? eng[1] : '').trim() });
        } catch (e) { finish(new Error('解析目录页码失败：' + String((e && e.message) || e))); }
        return;
      }
      if (/__NOPAGES__/.test(out)) {
        finish(null, { ok: false, pages: {}, error: '本机没有可用的 Word/WPS，或未找到目录书签' });
        return;
      }
      finish(new Error((err || out || ('退出码 ' + code)).trim().slice(0, 240) || '目录页码刷新失败'));
    });
  });
}

/* 工作线程只做 docx 解压/XML 重建/压缩/原子写；遇到需要 Office 分页时发 need-pages 回到主进程处理。 */
function runTocWorker(workerData, hooks) {
  hooks = hooks || {};
  return new Promise(function (resolve, reject) {
    let worker;
    try {
      worker = new Worker(path.join(__dirname, 'toc-worker.js'), { workerData: workerData || {} });
    } catch (e) {
      reject(e);
      return;
    }
    let settled = false, timer = null;
    function finish(err, val) {
      if (settled) return;
      settled = true;
      if (timer) { clearTimeout(timer); timer = null; }
      try { Promise.resolve(worker.terminate()).catch(function () { }); } catch (e) { }
      if (err) reject(err); else resolve(val);
    }
    timer = setTimeout(function () {
      finish(new Error('目录页码刷新工作线程超时'));
    }, 360000);
    worker.on('message', function (m) {
      if (settled || !m) return;
      if (m.type === 'toc-start') {
        if (typeof hooks.onTocStart === 'function') {
          try { hooks.onTocStart({ total: Number(m.total) || 0 }); } catch (eCb) { }
        }
        return;
      }
      if (m.type === 'need-pages') {
        const names = Array.isArray(m.names) ? m.names : [];
        Promise.resolve(readBookmarkPagesViaOffice(String((workerData && workerData.file) || ''), names, {
          timeoutMs: hooks.timeoutMs
        })).then(function (r) {
          if (settled) return;
          try { worker.postMessage({ type: 'pages-result', result: r }); } catch (ePost) { }
        }).catch(function (e) {
          if (settled) return;
          try {
            worker.postMessage({
              type: 'pages-result',
              result: { ok: false, pages: {}, error: String((e && e.message) || e) }
            });
          } catch (ePost2) { }
        });
        return;
      }
      if (m.type === 'done') {
        const r = m.result || { ok: false, error: '目录页码刷新失败' };
        finish(null, r);
      }
    });
    worker.on('error', function (e) { finish(e instanceof Error ? e : new Error(String(e))); });
    worker.on('exit', function (code) {
      if (!settled) finish(new Error('目录页码刷新工作线程异常退出（' + code + '）'));
    });
  });
}

/* 刷新导出 docx 的目录页码。opts.pages 可传入 {书签名: 页码} 供测试/离线校准使用。 */
async function updateDocxTocPages(docxPath, opts) {
  opts = opts || {};
  try {
    return await runTocWorker({
      file: String(docxPath || ''),
      pages: opts.pages || null,
      reuseFrom: opts.reuseFrom ? String(opts.reuseFrom) : '',
      timeoutMs: Number(opts.timeoutMs) || 60000
    }, {
      onTocStart: typeof opts.onTocStart === 'function' ? opts.onTocStart : null,
      timeoutMs: opts.timeoutMs
    });
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function markUpdateFields(docxPath) {
  try {
    const r = await runTocWorker({
      op: 'markUpdateFields',
      file: String(docxPath || '')
    }, {});
    return !!(r && r.ok === true);
  } catch (e) {
    return false;
  }
}

module.exports = {
  resolveScriptPath: resolveScriptPath,
  collectTocBookmarks: collectTocBookmarks,
  applyTocPagesXml: applyTocPagesXml,
  markUpdateFields: markUpdateFields,
  updateDocxTocPages: updateDocxTocPages
};