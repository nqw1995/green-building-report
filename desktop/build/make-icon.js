const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 512, height: 512, show: false, transparent: true, frame: false,
    webPreferences: { offscreen: false, backgroundThrottling: false }
  });
  await win.loadFile(path.join(__dirname, 'icon.html'));
  await new Promise(r => setTimeout(r, 400));
  const shot = await win.webContents.capturePage();
  const base = shot.resize({ width: 512, height: 512, quality: 'best' });
  fs.writeFileSync(path.join(__dirname, 'icon.png'), base.toPNG());

  const sizes = [256, 128, 64, 48, 32, 16];
  const imgs = sizes.map(s => ({ size: s, buf: nativeImage.createFromBuffer(base.toPNG()).resize({ width: s, height: s, quality: 'best' }).toPNG() }));

  const count = imgs.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(count, 4);
  let offset = 6 + count * 16;
  const entries = [], datas = [];
  imgs.forEach(({ size, buf }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(buf.length, 8); e.writeUInt32LE(offset, 12);
    offset += buf.length;
    entries.push(e); datas.push(buf);
  });
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([header, ...entries, ...datas]));
  console.log('ICON_OK sizes=' + sizes.join(',') + ' ico=' + fs.statSync(path.join(__dirname, 'icon.ico')).size + 'B');
  win.destroy();
  app.quit();
});
