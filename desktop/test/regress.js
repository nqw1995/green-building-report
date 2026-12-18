/* 兼容从 desktop 目录误用 `electron test\regress.js` 的旧跑法。
   真正的回归测试只有一份：项目根目录 test/regress.js。 */
require('../../test/regress.js');