'use strict';
/* 测试域顺序与原来的 test/regress.js 保持一致；每个文件负责一个业务域，
   内部按原顺序执行，共享 test/harness.js 的主窗口与 mocks 测试桩。 */
module.exports = [
  require('./01-input-recognition.js'),
  require('./02-scoring-control-import.js'),
  require('./03-trace-export-templates.js'),
  require('./04-export-atomic-rules.js'),
  require('./05-roundtrip-security-theme.js'),
  require('./06-standards-50378-50878.js'),
  require('./07-autosave-recovery.js'),
  require('./08-snippets-library.js'),
  require('./09-word-roundtrip.js'),
  require('./10-security-release-audit.js'),
  require('./11-clause-fold.js'),
  require('./12-real-main-e2e.js')
];