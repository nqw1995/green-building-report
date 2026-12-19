const path = require('path');

/* 从命令行参数中找要打开的报告文件（首次启动、二次启动、macOS open-file 共用）。
   只认 .gbr / .json 报告文件；跳过 --flag 和 Electron/Chromium 自身的开关。 */
function pickOpenFileArg(argv, cwd) {
  const args = Array.isArray(argv) ? argv.slice(1) : [];
  const baseDir = cwd || process.cwd();
  const tryArg = (raw) => {
    if (raw == null) return '';
    let s = String(raw).trim();
    if (!s) return '';
    if ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === '\'' && s[s.length - 1] === '\'')) {
      s = s.slice(1, -1).trim();
    }
    if (!s || s[0] === '-') return '';
    if (!/\.(gbr|json)$/i.test(s)) return '';
    if (s.indexOf('\0') >= 0) return '';
    let abs;
    try { abs = path.resolve(baseDir, s); } catch (e) { return ''; }
    /* 与主进程 assertLocalPath 一致：不接收网络共享路径和设备路径 */
    if (/^[\\/]{2}/.test(abs)) return '';
    return /\.(gbr|json)$/i.test(abs) ? abs : '';
  };
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i] == null ? '' : args[i]);
    if (a === '--open' || a === '-o') {
      const next = tryArg(args[i + 1]);
      if (next) return next;
      i++;
      continue;
    }
    const eq = /^--open=(.*)$/i.exec(a);
    if (eq) {
      const hit = tryArg(eq[1]);
      if (hit) return hit;
      continue;
    }
    const hit = tryArg(a);
    if (hit) return hit;
  }
  return '';
}

module.exports = { pickOpenFileArg };