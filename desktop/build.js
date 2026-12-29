const path = require('path');
const fs = require('fs');
const os = require('os');
const packager = require('@electron/packager');
const { pruneLocales } = require('./locale-prune.js');
const buildCheck = require('./build-check.js');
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

function rmTree(dir) {
  try {
    if (!dir || !fs.existsSync(dir)) return true;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
    return true;
  } catch (e) {
    return false;
  }
}

/* 新产物全部在临时目录验证通过后再切换 dist；切换失败时恢复旧 dist，避免半成品覆盖可用版本。 */
function swapOutput(stageOut, finalOut, backupOut) {
  const hadOld = fs.existsSync(finalOut);
  if (hadOld) {
    try {
      fs.renameSync(finalOut, backupOut);
    } catch (e) {
      throw new Error('无法替换旧 dist（可能正被运行中的程序占用）：' + String((e && e.message) || e));
    }
  }
  try {
    fs.renameSync(stageOut, finalOut);
  } catch (e) {
    if (hadOld) {
      try {
        fs.renameSync(backupOut, finalOut);
      } catch (e2) {
        throw new Error('切换 dist 失败，且旧 dist 恢复失败：' + String((e2 && e2.message) || e2) +
          '；旧产物保存在 ' + backupOut);
      }
    }
    throw new Error('切换 dist 失败：' + String((e && e.message) || e));
  }
  if (hadOld && !rmTree(backupOut)) {
    console.warn('OLD DIST BACKUP CLEAN FAIL:', backupOut);
  }
}

async function runBuild() {
  /* 渲染层真源只有根目录 app/：打包时临时复制到 desktop/app 供 packager 打入 asar，
     无论成功、失败还是异常都在 finally 清掉，仓库里不再保留 desktop/app 副本。 */
  const src = path.join(__dirname, '..', 'app');
  const dst = path.join(__dirname, 'app');
  const base = path.join(__dirname, '..');
  const finalOut = path.join(base, 'dist');
  const stamp = process.pid + '-' + Date.now();
  const stageOut = path.join(base, '.dist-staging-' + stamp);
  const backupOut = path.join(base, '.dist-backup-' + stamp);
  let swapped = false;
  try {
    fs.rmSync(dst, { recursive: true, force: true });
    copyAll(src, dst);
    if (!rmTree(stageOut)) throw new Error('无法清空临时打包目录：' + stageOut);

    // 使用本地已缓存的 electron 二进制，避免联网下载；缓存目录按安装版本动态查找
    const cacheDir = findElectronCacheDir();
    const paths = await packager({
      dir: __dirname,
      out: stageOut,
      name: '绿色建筑自评估报告',
      platform: 'win32',
      arch: 'x64',
      electronZipDir: cacheDir || undefined,
      icon: path.join(__dirname, 'build', 'icon.ico'),
      asar: {
        unpack: '{**/node_modules/@mlightcad/libredwg-web/wasm/**,**/*.wasm,**/lib/doc2docx.ps1,**/lib/office2ooxml.ps1,**/lib/read-docx-pages.ps1,**/ocr.ps1,**/pdf2png.ps1}'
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
    const appRoot = paths[0];
    /* 文件关联注册脚本放在 exe 旁边，绿色版用户双击运行一次即可让 .gbr 支持双击打开 */
    const toolsSrc = path.join(__dirname, 'tools');
    if (fs.existsSync(toolsSrc)) {
      for (const f of fs.readdirSync(toolsSrc)) {
        const s = path.join(toolsSrc, f);
        if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(appRoot, f));
      }
    }
    /* 开源许可证与第三方 BOM 同时放进 exe 同级 licenses/ 目录，用户无需解包 app.asar 即可查看 */
    const licensesSrc = path.join(__dirname, 'licenses');
    if (fs.existsSync(licensesSrc)) copyAll(licensesSrc, path.join(appRoot, 'licenses'));
    const missingLicenses = buildCheck.findMissingLicenseFiles(appRoot);
    if (missingLicenses.length) throw new Error('打包异常：缺少许可证/第三方清单文件：' + missingLicenses.join('、'));
    /* Electron 自带 55 个语言包（约 40MB），程序只用简体中文：打包后裁掉多余语言包 */
    const localeStat = pruneLocales(appRoot);
    console.log('LOCALES:', 'kept ' + localeStat.kept + ', removed ' + localeStat.removed + ', saved ' + (localeStat.savedBytes / 1048576).toFixed(1) + 'MB');
    const exe = path.join(appRoot, '绿色建筑自评估报告.exe');
    if (!fs.existsSync(exe)) throw new Error('打包异常：缺少可执行文件：' + exe);
    console.log('EXE exists:', fs.existsSync(exe), Math.round(fs.statSync(exe).size / 1048576) + 'MB');
    /* 防止忽略规则再被 Windows 路径写法绕过：electron 自身绝不能进 app.asar。 */
    const asarPath = path.join(appRoot, 'resources', 'app.asar');
    const entries = require('@electron/asar').listPackage(asarPath);
    const electronEntries = entries.filter(e => /node_modules[\\/]electron[\\/]/i.test(e));
    if (electronEntries.length) {
      throw new Error('打包异常：app.asar 混入 electron 依赖（' + electronEntries.length + ' 项），请检查 ignore 规则');
    }
    /* 校验渲染层、标准包与内置模板确实进包，避免 ignore 规则或复制流程改动后漏文件 */
    /* 按当前源码树生成校验清单，动态覆盖 app 全部文件与 desktop 运行时模块 */
    const requiredAsar = buildCheck.collectRequiredAsar(base);
    const missingAsar = buildCheck.findMissingRequiredAsar(entries, requiredAsar);
    if (missingAsar.length) {
      throw new Error('打包异常：app.asar 缺少关键文件：' + missingAsar.join('、'));
    }
    const missingUnpacked = buildCheck.findMissingUnpackedFiles(path.join(appRoot, 'resources'));
    if (missingUnpacked.length) {
      throw new Error('打包异常：app.asar.unpacked 缺少解包文件：' + missingUnpacked.join('、'));
    }
    console.log('ASAR REQUIRED:', requiredAsar.length + ' files OK');
    console.log('UNPACKED REQUIRED:', buildCheck.REQUIRED_UNPACKED.length + ' files OK');
    console.log('ASAR:', Math.round(fs.statSync(asarPath).size / 1048576) + 'MB / ' + entries.length + ' entries');

    swapOutput(stageOut, finalOut, backupOut);
    swapped = true;
    const finalRoot = path.join(finalOut, path.basename(appRoot));
    console.log('PACKAGED:', finalRoot);
    console.log('DIST SWAPPED:', finalRoot);
  } catch (e) {
    if (!swapped) rmTree(stageOut);
    throw e;
  } finally {
    try { fs.rmSync(dst, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 }); } catch (e) { }
  }
}

if (require.main === module) {
  runBuild().catch(e => { console.error('BUILD FAIL', e && e.stack); process.exit(1); });
}

module.exports = { swapOutput, rmTree, runBuild };