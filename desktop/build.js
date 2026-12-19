const path = require('path');
const fs = require('fs');
const os = require('os');
const packager = require('@electron/packager');
const { pruneLocales } = require('./locale-prune.js');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

/* 动态查 Electron 缓存目录：不写死某台机器的 Cache 哈希目录名。找不到就交给 packager 自己下载。 */
function findElectronCacheDir() {
  let ver = '';
  try { ver = require(path.join(__dirname, 'node_modules', 'electron', 'package.json')).version || ''; } catch (e) { }
  const root = [];
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) root.push(path.join(process.env.LOCALAPPDATA, 'electron', 'Cache'));
    if (process.env.APPDATA) root.push(path.join(process.env.APPDATA, 'electron', 'Cache'));
  } else if (process.platform === 'darwin') {
    root.push(path.join(os.homedir(), 'Library', 'Caches', 'electron'));
  } else {
    if (process.env.XDG_CACHE_HOME) root.push(path.join(process.env.XDG_CACHE_HOME, 'electron'));
    root.push(path.join(os.homedir(), '.cache', 'electron'));
  }
  const want = ver ? ('electron-v' + ver + '-win32-x64.zip') : '';
  for (const r of root) {
    let ds = [];
    try { ds = fs.readdirSync(r, { withFileTypes: true }); } catch (e) { continue; }
    for (const d of ds) {
      if (!d.isDirectory()) continue;
      const dir = path.join(r, d.name);
      let files = [];
      try { files = fs.readdirSync(dir); } catch (e) { continue; }
      if (want) {
        if (files.indexOf(want) >= 0) return dir;
      } else if (files.some(function (f) { return /^electron-v.+?-win32-x64\.zip$/i.test(f); })) {
        return dir;
      }
    }
  }
  return '';
}

/* 递归复制（不用 fs.cpSync：这台机器上它对中文长路径会原生崩溃） */
function copyAll(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name), d = path.join(dst, name);
    const st = fs.statSync(s);
    if (st.isDirectory()) copyAll(s, d);
    else fs.copyFileSync(s, d);
  }
}

(async () => {
  /* 渲染层真源只有根目录 app/：打包时临时复制到 desktop/app 供 packager 打入 asar，
     无论成功、失败还是异常都在 finally 清掉，仓库里不再保留 desktop/app 副本。 */
  const src = path.join(__dirname, '..', 'app');
  const dst = path.join(__dirname, 'app');
  try {
    fs.rmSync(dst, { recursive: true, force: true });
    copyAll(src, dst);

    const out = path.join(__dirname, '..', 'dist');
    // 使用本地已缓存的 electron 二进制，避免联网下载；缓存目录按安装版本动态查找
    const cacheDir = findElectronCacheDir();
    const paths = await packager({
      dir: __dirname,
      out: out,
      name: '绿色建筑自评估报告',
      platform: 'win32',
      arch: 'x64',
      electronZipDir: cacheDir || undefined,
      icon: path.join(__dirname, 'build', 'icon.ico'),
      asar: {
        unpack: '{**/node_modules/@mlightcad/libredwg-web/wasm/**,**/*.wasm,**/lib/doc2docx.ps1,**/lib/office2ooxml.ps1,**/ocr.ps1,**/pdf2png.ps1}'
      },
      overwrite: true,
      prune: false,                 /* 不 prune：仅保留 @mlightcad/libredwg-web 供 DWG/DXF 解析 */
      appVersion: pkg.version,
      appCopyright: 'Copyright © 2026 nqw. All Rights Reserved.',
      /* packager 在 Windows 上传入的路径是反斜杠（\node_modules\...）。
         原先把规则写成 ^\/node_modules 会全部失配，导致 electron/dist 等
         整个依赖树被打进 app.asar（包体从 43MB 涨到 379MB）。这里统一
         归一化成 POSIX 路径再判断。 */
      ignore: function (p) {
        if (!p) return false;
        p = String(p).replace(/\\/g, '/');
        if (p.charAt(0) !== '/') p = '/' + p;
        if (p === '/node_modules') return false;       // 依赖根目录本身要保留
        if (p === '/node_modules/@mlightcad' || p.indexOf('/node_modules/@mlightcad/') === 0) {
          return /\.(map|d\.ts)$/.test(p);            // DWG 解析依赖保留，去掉声明和映射
        }
        if (p.indexOf('/node_modules/') === 0) return true;
        return /^\/build\/(smoke|icon\.html|icon\.png|make-icon)/.test(p) ||
          /^\/probe\.js$/.test(p) ||
          /^\/build\.js$/.test(p) ||
          /^\/build2\.js$/.test(p) ||
          /^\/diag-build\.js$/.test(p) ||
          /^\/make-shortcut\.js$/.test(p) ||
          /^\/package-lock\.json$/.test(p) ||
          /^\/test(?:\/|$)/.test(p) ||
          /^\/tools(?:\/|$)/.test(p) ||
          /^\/locale-prune\.js$/.test(p) ||
          /^\/\.npmrc$/.test(p) ||
          /* 仅开发/做素材用的辅助脚本，不打进安装包 */
          /^\/(?:pdf-lines|pdf-ocr|pdf-pages|tx-crop)\.ps1$/.test(p) ||
          /^\/tx-webp\.js$/.test(p) ||
          /^\/lib\/word-extractor\/(?:package-lock\.json|node_modules\/\.package-lock\.json)$/.test(p) ||
          /^\/lib\/word-extractor\/.*\.(?:map|d\.ts)$/i.test(p) ||
          /^\/(build|build\.err|diag)\.log$/.test(p);
      },
      win32metadata: {
        CompanyName: 'nqw',
        FileDescription: '绿色建筑自评估报告生成系统',
        ProductName: '绿色建筑自评估报告',
        InternalName: 'GreenBuildingReport',
        OriginalFilename: '绿色建筑自评估报告.exe'
      }
    });
    console.log('PACKAGED:', paths.join('\n'));
    /* 文件关联注册脚本放在 exe 旁边，绿色版用户双击运行一次即可让 .gbr 支持双击打开 */
    const toolsSrc = path.join(__dirname, 'tools');
    if (fs.existsSync(toolsSrc)) {
      for (const f of fs.readdirSync(toolsSrc)) {
        const s = path.join(toolsSrc, f);
        if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(paths[0], f));
      }
    }
    /* Electron 自带 55 个语言包（约 40MB），程序只用简体中文：打包后裁掉多余语言包 */
    const localeStat = pruneLocales(paths[0]);
    console.log('LOCALES:', 'kept ' + localeStat.kept + ', removed ' + localeStat.removed + ', saved ' + (localeStat.savedBytes / 1048576).toFixed(1) + 'MB');
    const exe = path.join(paths[0], '绿色建筑自评估报告.exe');
    console.log('EXE exists:', fs.existsSync(exe), Math.round(fs.statSync(exe).size / 1048576) + 'MB');
    /* 防止忽略规则再被 Windows 路径写法绕过：electron 自身绝不能进 app.asar。 */
    const asarPath = path.join(paths[0], 'resources', 'app.asar');
    const entries = require('@electron/asar').listPackage(asarPath);
    const electronEntries = entries.filter(e => /node_modules[\\/]electron[\\/]/i.test(e));
    if (electronEntries.length) {
      throw new Error('打包异常：app.asar 混入 electron 依赖（' + electronEntries.length + ' 项），请检查 ignore 规则');
    }
    console.log('ASAR:', Math.round(fs.statSync(asarPath).size / 1048576) + 'MB / ' + entries.length + ' entries');
  } finally {
    fs.rmSync(dst, { recursive: true, force: true });
  }
})().catch(e => { console.error('BUILD FAIL', e && e.stack); process.exit(1); });

