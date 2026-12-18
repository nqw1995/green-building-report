const { app, shell } = require('electron');
const path = require('path');
const fs = require('fs');
app.whenReady().then(() => {
  const exe = path.join(__dirname, '..', 'dist', '绿色建筑自评估报告-win32-x64', '绿色建筑自评估报告.exe');
  if (!fs.existsSync(exe)) { console.log('NO_EXE'); app.quit(); return; }
  const target = path.join(app.getPath('desktop'), '绿色建筑自评估报告.lnk');
  const ok = shell.writeShortcutLink(target, 'create', {
    target: exe,
    cwd: path.dirname(exe),
    icon: exe,
    iconIndex: 0,
    description: '绿色建筑自评估报告生成系统 GB/T 50378-2019（2024年版）'
  });
  console.log('SHORTCUT', ok ? 'OK ' + target : 'FAIL');
  app.quit();
});
