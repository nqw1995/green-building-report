/* 切图脚本的 WebP 编码辅助：PowerShell/System.Drawing 不能直接写 WebP，
   由 Electron 渲染进程 canvas 把临时 PNG 转成 WebP（quality 1~100）。
   用法：electron.exe tx-webp.js <manifest.json> <result.json>
   manifest: { quality: 80, items: [{ src: '临时.png', dst: '输出.webp' }] }
   仅开发期切图使用，不参与应用运行时打包。 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const manifestPath = process.argv[process.argv.length - 2] || '';
const resultPath = process.argv[process.argv.length - 1] || '';

function writeResult(obj) {
  if (!resultPath) return;
  try { fs.writeFileSync(resultPath, JSON.stringify(obj), 'utf8'); } catch (e) { }
}

app.whenReady().then(async function () {
  let win = null;
  try {
    if (!manifestPath || !fs.existsSync(manifestPath)) throw new Error('缺少切图清单文件');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const items = Array.isArray(manifest.items) ? manifest.items : (manifest.items ? [manifest.items] : []);
    const q = Math.min(100, Math.max(1, parseInt(manifest.quality, 10) || 80));
    if (!items.length) { writeResult({ ok: true, converted: 0, failed: 0, bytes: 0 }); app.exit(0); return; }

    win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
    await win.loadURL('data:text/html;charset=utf-8,<html><body></body></html>');
    let converted = 0, failed = 0, totalBytes = 0, firstErr = '';
    for (const it of items) {
      try {
        const src = String(it && it.src || '');
        const dst = String(it && it.dst || '');
        if (!src || !dst || !fs.existsSync(src)) throw new Error('源文件不存在：' + src);
        const b64 = fs.readFileSync(src).toString('base64');
        const r = await win.webContents.executeJavaScript(
          `new Promise(function(resolve,reject){` +
          `var im=new Image();` +
          `im.onload=function(){try{` +
          `var c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;` +
          `var ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0);` +
          `var u=c.toDataURL('image/webp',${q});` +
          `if(!/^data:image\\/webp;base64,/.test(u))throw new Error('当前环境不支持 WebP 编码');` +
          `var b=Buffer.from(u.split(',')[1],'base64');` +
          `require('fs').mkdirSync(${JSON.stringify(path.dirname(dst))},{recursive:true});` +
          `require('fs').writeFileSync(${JSON.stringify(dst)},b);` +
          `resolve({bytes:b.length});` +
          `}catch(e){reject(String(e&&e.message||e));}};` +
          `im.onerror=function(){reject('图片解码失败');};` +
          `im.src='data:image/png;base64,${b64}';` +
          `})`);
        converted++;
        totalBytes += Number(r && r.bytes || 0);
      } catch (e) {
        failed++;
        if (!firstErr) firstErr = String((e && e.message) || e);
      }
    }
    writeResult({ ok: failed === 0, converted: converted, failed: failed, bytes: totalBytes, error: firstErr });
    app.exit(failed === 0 ? 0 : 1);
  } catch (e) {
    writeResult({ ok: false, converted: 0, failed: 0, error: String((e && e.message) || e) });
    app.exit(1);
  } finally {
    try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) { }
  }
});