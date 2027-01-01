'use strict';
/* 打包产物关键文件校验：避免 ignore 规则或复制流程变动后 app.asar 漏文件却仍打包成功。
   路径按 asar 内相对路径（POSIX 风格）登记；@electron/asar 的 listPackage() 可能返回反斜杠，先归一化。 */
const fs = require('fs');
const path = require('path');

const REQUIRED_ASAR = [
  'main.js',
  'preload.js',
  'autosave-guard.js',
  'close-policy.js',
  'pdf-text-worker.js',
  'toc-update.js',
  'toc-worker.js',
  'toc-xml.js',
  'snippets-store.js',
  'app/boot.js',
  'app/a11y.js',
  'app/text-clean.js',
  'app/snippets-ui.js',
  'app/index.html',
  'app/app.js',
  'app/data.js',
  'app/data/meta.js',
  'app/data/ch04.js',
  'app/data/ch05.js',
  'app/data/ch06.js',
  'app/data/ch07.js',
  'app/data/ch08.js',
  'app/data/ch09.js',
  'app/rules.js',
  'app/rules/05-acoustics.js',
  'app/rules/05-lighting.js',
  'app/rules/05-hvac-thermal.js',
  'app/rules/05-thermal-daylight.js',
  'app/rules/05-indoor-air.js',
  'app/rules/05-envelope-window.js',
  'app/rules/06-community-services.js',
  'app/rules/08-site-822.js',
  'app/rules/07-envelope-energy.js',
  'app/rules/07-hvac-system.js',
  'app/rules/07-import-state.js',
  'app/rules/07-equipment-726.js',
  'app/rules/08-water-sponge.js',
  'app/rules/07-water-7210.js',
  'app/rules/07-728.js',
  'app/rules/09-renewable.js',
  'app/rules/apply-import.js',
  'app/scoring.js',
  'app/pages.js',
  'app/ai-direct.js',
  'app/ai-tables.js',
  'app/ai-protect.js',
  'app/multifile.js',
  'app/render-clause.js',
  'app/events.js',
  'app/export-import.js',
  'app/sz-export.js',
  'app/files-tabs.js',
  'app/file-stale-ui.js',
  'app/help-template.js',
  'app/backup-diff.js',
  'app/exit-ui.js',
  'app/snippets-50378.js',
  'app/search-tables.js',
  'app/clause-tables.js',
  'app/explanation.js',
  'app/export-check.js',
  'app/update-ui.js',
  'app/standards/gb50378-2024/manifest.json',
  'app/standards/gb50878-2013/manifest.json',
  'app/standards/gb50878-2013/ind-app.js',
  'app/standards/gb50878-2013/data.js',
  'app/standards/gb50878-2013/report-io-ind.js',
  'app/standards/gb50878-2013/rules.js',
  'assets/template.docx',
  'assets/gb50878/template.docx',
  'assets/gb50878/zhuangpian.docx',
  'ind-shenzhen-engine.js',
  'lib/read-docx-pages.ps1',
  'path-caps.js',
  'export-browse.js',
  'licenses/THIRD_PARTY_NOTICES.txt',
  'licenses/THIRD_PARTY_BOM.json',
  'licenses/GPL-3.0.txt'
];

/* 随安装包放在 exe 同级的许可证目录（用户可直接打开查看），打包后若漏复制则中止发布。 */
const REQUIRED_LICENSES = [
  'THIRD_PARTY_NOTICES.txt',
  'THIRD_PARTY_BOM.json',
  'GPL-3.0.txt',
  'Electron-LICENSE.txt',
  'PDFJS-LICENSE.txt',
  'JSZip-LICENSE.txt',
  'word-extractor-LICENSE.txt'
];

/* 外部 PowerShell 无法读取 app.asar 内部路径，这些脚本必须实际落在 app.asar.unpacked。
   libredwg 的 wasm/js 也需要按解包路径加载，一并校验，避免只补一个脚本漏掉同类文件。 */
const REQUIRED_UNPACKED = [
  'lib/read-docx-pages.ps1',
  'lib/doc2docx.ps1',
  'lib/office2ooxml.ps1',
  'ocr.ps1',
  'pdf2png.ps1',
  'node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.js',
  'node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm'
];

function normAsarEntry(p) {
  return String(p == null ? '' : p).replace(/\\/g, '/').replace(/^\/+/, '');
}

/* 仅开发/打包脚本，不打进 app.asar；其余 desktop 根目录运行时文件由 collectRequiredAsar 自动纳入。 */
const DEV_ONLY_DESKTOP = new Set([
  '.npmrc', 'package-lock.json', 'build.js', 'build2.js', 'diag-build.js', 'probe.js',
  'make-shortcut.js', 'locale-prune.js', 'tx-webp.js', 'pdf-lines.ps1', 'pdf-ocr.ps1', 'pdf-pages.ps1', 'tx-crop.ps1'
]);

function walkTree(dir, rel, prefix, out, skip) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  entries.forEach(function (de) {
    if (!de || de.name === '.DS_Store') return;
    const r = rel ? rel + '/' + de.name : de.name;
    if (skip && skip(r)) return;
    if (de.isDirectory()) walkTree(path.join(dir, de.name), r, prefix, out, skip);
    else if (de.isFile()) out.add(prefix + r);
  });
}

/* 按当前源码树生成校验清单：app 下全部文件 + desktop 根目录与资源/依赖目录运行时文件 + 静态关键资源。
   新增拆分模块/样式/标准包脚本时不再依赖手工补清单，避免 build-check 失去漏文件拦截作用。 */
function collectRequiredAsar(projectRoot) {
  const root = path.resolve(String(projectRoot || path.join(__dirname, '..')));
  const out = new Set(REQUIRED_ASAR);
  walkTree(path.join(root, 'app'), '', 'app/', out, null);
  const desktopDir = path.join(root, 'desktop');
  try {
    fs.readdirSync(desktopDir, { withFileTypes: true }).forEach(function (de) {
      if (!de || !de.isFile()) return;
      if (de.name.charAt(0) === '.' || DEV_ONLY_DESKTOP.has(de.name)) return;
      if (/\.(?:log|err|zip)$/i.test(de.name)) return;
      out.add(de.name);
    });
  } catch (e) { }
  /* 与 build.js 的 ignore 规则保持一致：word-extractor 仅剔除 lock/map/d.ts */
  const libSkip = function (r) {
    return /^word-extractor\/(?:package-lock\.json|node_modules\/\.package-lock\.json)$/.test(r) ||
      /^word-extractor\/.*\.(?:map|d\.ts)$/i.test(r);
  };
  walkTree(path.join(desktopDir, 'lib'), '', 'lib/', out, libSkip);
  walkTree(path.join(desktopDir, 'assets'), '', 'assets/', out, null);
  walkTree(path.join(desktopDir, 'licenses'), '', 'licenses/', out, null);
  return Array.from(out).sort();
}

function findMissingRequiredAsar(entries, requiredList) {
  const set = new Set((Array.isArray(entries) ? entries : []).map(normAsarEntry));
  const req = Array.isArray(requiredList) ? requiredList : REQUIRED_ASAR;
  return req.filter(function (p) { return !set.has(normAsarEntry(p)); });
}

function findMissingUnpackedFiles(resourcesDir) {
  const base = path.join(String(resourcesDir || ''), 'app.asar.unpacked');
  return REQUIRED_UNPACKED.filter(function (rel) {
    try {
      const st = fs.statSync(path.join(base, ...rel.split('/')));
      return !st.isFile() || st.size <= 0;
    } catch (e) {
      return true;
    }
  });
}

function findMissingLicenseFiles(appRoot) {
  if (!appRoot) return REQUIRED_LICENSES.slice();
  const dir = path.join(String(appRoot), 'licenses');
  return REQUIRED_LICENSES.filter(function (name) {
    try {
      const st = fs.statSync(path.join(dir, name));
      return !st.isFile() || st.size <= 0;
    } catch (e) { return true; }
  });
}

module.exports = {
  REQUIRED_ASAR,
  REQUIRED_UNPACKED,
  REQUIRED_LICENSES,
  normAsarEntry,
  collectRequiredAsar,
  findMissingRequiredAsar,
  findMissingUnpackedFiles,
  findMissingLicenseFiles
};