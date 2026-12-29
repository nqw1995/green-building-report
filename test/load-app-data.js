'use strict';
/* GB/T 50378-2024 源数据加载辅助：真实项目数据拆在 app/data/*.js，由 app/data.js 组装成 window.GB_DATA。
   测试/审计需要直接取数据或写入 VM 时统一走这里；同时兼容旧式单文件 window.GB_DATA=...（测试临时目录用）。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PARTS = [
  'data/meta.js',
  'data/ch04.js',
  'data/ch05.js',
  'data/ch06.js',
  'data/ch07.js',
  'data/ch08.js',
  'data/ch09.js'
];

function dataScriptFiles(root) {
  const appDir = path.join(root || path.join(__dirname, '..'), 'app');
  const files = PARTS.map(p => path.join(appDir, p)).concat([path.join(appDir, 'data.js')]);
  return files;
}

function hasSplitParts(root) {
  const appDir = path.join(root || path.join(__dirname, '..'), 'app');
  return PARTS.every(p => fs.existsSync(path.join(appDir, p)));
}

function runIntoContext(root, context) {
  const files = dataScriptFiles(root);
  if (!hasSplitParts(root)) {
    const src = fs.readFileSync(path.join(root || path.join(__dirname, '..'), 'app', 'data.js'), 'utf8');
    vm.runInContext(src, context, { filename: 'app/data.js' });
    return context.GB_DATA;
  }
  for (const f of files) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), context, { filename: f });
  }
  return context.GB_DATA;
}

function loadData(root) {
  const realRoot = root || path.join(__dirname, '..');
  if (!hasSplitParts(realRoot)) {
    const src = fs.readFileSync(path.join(realRoot, 'app', 'data.js'), 'utf8');
    const eq = src.indexOf('=');
    if (eq < 0) throw new Error('app/data.js 不是 window.GB_DATA=... 形式');
    return JSON.parse(src.slice(eq + 1).trim().replace(/;\s*$/, ''));
  }
  const sandbox = { console: console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  runIntoContext(realRoot, sandbox);
  if (!sandbox.GB_DATA) throw new Error('拆分后的 app/data/*.js 未组装出 window.GB_DATA');
  return JSON.parse(JSON.stringify(sandbox.GB_DATA));
}

function dataScriptText(root) {
  const realRoot = root || path.join(__dirname, '..');
  return dataScriptFiles(realRoot).map(f => fs.readFileSync(f, 'utf8')).join('\n');
}

module.exports = { PARTS, dataScriptFiles, loadData, runIntoContext, dataScriptText };