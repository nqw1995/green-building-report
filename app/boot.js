/* 启动加载器：从 preload 同步取得当前窗口的规范上下文，按 manifest.scripts 顺序加载标准包脚本，全部成功后再加载 app.js。
   脚本失败直接显示错误页，不回退到 50378，避免把别的规范数据当成本规范解析。 */
(function () {
  'use strict';
  var ctx = window.GBWindowContext;
  if (!ctx || typeof ctx !== 'object' || !ctx.stdId) {
    ctx = {
      stdId: 'gb50378-2024',
      wid: 0,
      persist: false,
      standard: {
        id: 'gb50378-2024',
        name: 'GB/T 50378-2019（2024年版）· 预评价',
        shortName: 'GB/T 50378',
        scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js']
      }
    };
  }
  var manifest = (ctx.standard && typeof ctx.standard === 'object') ? ctx.standard : {};
  var scripts = (manifest.scripts && manifest.scripts.length ? manifest.scripts : ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js']).slice();
  /* 老 manifest 或测试里的精简上下文未写拆分清单时，用内置默认清单在入口脚本前插入依赖脚本。 */
  function injectPartsBefore(list, target, defaultParts, configured, label) {
    var idx = list.indexOf(target);
    if (idx < 0) return list;
    var parts = (configured && configured.length) ? configured : defaultParts;
    var missing = [];
    for (var pi = 0; pi < parts.length; pi++) {
      var partSrc = String(parts[pi] || '');
      if (partSrc && list.indexOf(partSrc) < 0 && missing.indexOf(partSrc) < 0) missing.push(partSrc);
    }
    if (!missing.length) return list;
    return list.slice(0, idx).concat(missing, list.slice(idx));
  }
  /* GB/T 50378 源数据按章节拆到 app/data/*.js，在入口 data.js 之前按清单顺序插入。 */
  scripts = injectPartsBefore(scripts, 'data.js',
    ['data/meta.js', 'data/ch04.js', 'data/ch05.js', 'data/ch06.js', 'data/ch07.js', 'data/ch08.js', 'data/ch09.js'],
    manifest.dataParts, '数据');
  /* GB/T 50378 本地识别规则按业务域拆到 app/rules/*.js，在 rules.js 入口之前插入。 */
  scripts = injectPartsBefore(scripts, 'rules.js',
    ['rules/05-acoustics.js', 'rules/05-lighting.js', 'rules/05-hvac-thermal.js', 'rules/05-thermal-daylight.js', 'rules/05-indoor-air.js',
      'rules/05-envelope-window.js', 'rules/06-community-services.js', 'rules/08-site-822.js', 'rules/07-envelope-energy.js',
      'rules/07-hvac-system.js', 'rules/07-import-state.js', 'rules/07-equipment-726.js', 'rules/08-water-sponge.js',
      'rules/07-water-7210.js', 'rules/07-728.js', 'rules/09-renewable.js', 'rules/apply-import.js'],
    manifest.ruleParts, '识别规则');
  /* GB/T 50878 工业规范的计分/状态依赖脚本：老上下文或测试精简清单缺少时补在报告引擎之前。 */
  scripts = injectPartsBefore(scripts, 'standards/gb50878-2013/report-io-ind.js',
    ['standards/gb50878-2013/ind-score.js', 'standards/gb50878-2013/ind-state.js'],
    manifest.industrialParts, '工业计分/状态');
  /* GB/T 50378 前端功能模块在 app.js 之前加载（manifest.scripts 有 report-io.js 时生效）。 */
  if (scripts.indexOf('report-io.js') >= 0) {
    var defaultAppParts = ['scoring.js', 'pages.js', 'ai-direct.js', 'ai-tables.js', 'ai-protect.js', 'multifile.js', 'render-clause.js', 'events.js', 'export-import.js', 'sz-export.js', 'files-tabs.js', 'help-template.js', 'exit-ui.js', 'snippets-50378.js', 'search-tables.js', 'clause-tables.js', 'explanation.js', 'export-check.js', 'update-ui.js'];
    var appParts = (manifest.appParts && manifest.appParts.length) ? manifest.appParts : defaultAppParts;
    for (var ap = 0; ap < appParts.length; ap++) {
      var appSrc = String(appParts[ap] || '');
      if (appSrc && scripts.indexOf(appSrc) < 0) scripts.push(appSrc);
    }
  }
  if (scripts.indexOf('snippets-ui.js') < 0) scripts.unshift('snippets-ui.js');
  if (scripts.indexOf('text-clean.js') < 0) scripts.unshift('text-clean.js');
  if (scripts.indexOf('shared-checks.js') < 0) scripts.unshift('shared-checks.js');
  if (scripts.indexOf('migration-report.js') < 0) scripts.unshift('migration-report.js');
  if (scripts.indexOf('clause-fold.js') < 0) scripts.unshift('clause-fold.js');
  if (scripts.indexOf('backup-diff.js') < 0) scripts.unshift('backup-diff.js');
  if (scripts.indexOf('update-prompt.js') < 0) scripts.unshift('update-prompt.js');
  if (scripts.indexOf('file-stale-ui.js') < 0) scripts.unshift('file-stale-ui.js');
  if (scripts.indexOf('standards/gb50878-2013/report-io-ind.js') >= 0) {
    ['standards/gb50878-2013/ind-render.js', 'standards/gb50878-2013/ind-import.js', 'standards/gb50878-2013/ind-autosave.js',
      'standards/gb50878-2013/ind-check.js', 'standards/gb50878-2013/ind-materials.js'].forEach(function (src) {
      if (scripts.indexOf(src) < 0) scripts.unshift(src);
    });
  }
  window.GB_STD_ID = ctx.stdId;
  window.GB_STD_MANIFEST = manifest;
  try { document.documentElement.setAttribute('data-std', String(ctx.stdId)); } catch (eStd) { }

  /* 跨窗口全局偏好：主题 / 智能识别配置 / 使用说明已读。
     主进程共享文件经 preload 快照传进每个窗口（含独立临时分区窗口），这里先同步进 localStorage，
     旧版只存在 localStorage 的偏好也迁回共享文件；其他窗口修改后实时同步并派发 gb-prefs-changed。 */
  (function initSharedPrefs() {
    var api = (window.GBApi && window.GBApi.prefs) ? window.GBApi.prefs : null;
    function getPref(k) { try { return api && api.get ? api.get(k) : null; } catch (e) { return null; } }
    function setPref(k, v) {
      try {
        if (api && api.set) {
          var p = api.set(k, v);
          if (p && p.catch) p.catch(function () { });
        }
      } catch (e) { }
    }
    function localGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function localSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }

    var sharedTheme = getPref('theme');
    if (sharedTheme === 'dark' || sharedTheme === 'light') localSet('gbrpt_theme', sharedTheme);
    var sharedHelp = getPref('helpSeen');
    if (sharedHelp) localSet('gbrpt_help_seen_v1', '1');
    var sharedAi = getPref('aiCfg');
    var localHasLegacyKey = false;
    try {
      var rawLocalAi = localGet('gbrpt_ai_cfg_v1');
      if (rawLocalAi) {
        var parsedLocalAi = JSON.parse(rawLocalAi);
        if (parsedLocalAi && typeof parsedLocalAi.key === 'string' && parsedLocalAi.key.trim()) localHasLegacyKey = true;
      }
    } catch (eLegacyAi) { }
    if (sharedAi && typeof sharedAi === 'object' && !Array.isArray(sharedAi) && !localHasLegacyKey) {
      localSet('gbrpt_ai_cfg_v1', JSON.stringify(sharedAi));
    }

    /* 旧版只存在当前持久窗口 localStorage 的偏好：升级后迁入共享文件，供后续新窗口继承 */
    if (api && api.get) {
      if (sharedTheme !== 'dark' && sharedTheme !== 'light') {
        var legacyTheme = localGet('gbrpt_theme');
        if (legacyTheme === 'dark' || legacyTheme === 'light') setPref('theme', legacyTheme);
      }
      if (!sharedHelp && localGet('gbrpt_help_seen_v1') === '1') setPref('helpSeen', true);
      if (!sharedAi || typeof sharedAi !== 'object' || Array.isArray(sharedAi)) {
        try {
          var legacyAi = JSON.parse(localGet('gbrpt_ai_cfg_v1') || '{}');
          if (legacyAi && typeof legacyAi === 'object' && !Array.isArray(legacyAi) && Object.keys(legacyAi).length) {
            try { delete legacyAi.key; } catch (eDelKey) { }
            setPref('aiCfg', legacyAi);
          }
        } catch (eLegacyCfg) { }
      }
    }

    if (api && api.onChange) {
      api.onChange(function (patch) {
        if (!patch || typeof patch !== 'object') return;
        if (Object.prototype.hasOwnProperty.call(patch, 'theme') && (patch.theme === 'dark' || patch.theme === 'light')) {
          localSet('gbrpt_theme', patch.theme);
        }
        if (patch.helpSeen === true) localSet('gbrpt_help_seen_v1', '1');
        if (patch.aiCfg && typeof patch.aiCfg === 'object' && !Array.isArray(patch.aiCfg)) {
          localSet('gbrpt_ai_cfg_v1', JSON.stringify(patch.aiCfg));
        }
        try { window.dispatchEvent(new CustomEvent('gb-prefs-changed', { detail: patch })); } catch (eNotify) { }
      });
    }
    window.GBPrefs = {
      get: function (k) { return getPref(k); },
      set: function (k, v) { setPref(k, v); },
      isShared: !!api
    };
  })();

  var errorCloseBound = false;
  function bindErrorClose() {
    if (errorCloseBound) return;
    errorCloseBound = true;
    try {
      if (!window.GBApi || typeof window.GBApi.onAskClose !== 'function') return;
      window.GBApi.onAskClose(function () {
        /* 错误页没有用户数据：先回执取消主进程 4 秒强关定时器，再直接关窗，不走存档与确认弹层 */
        try { if (typeof window.GBApi.ackClose === 'function') window.GBApi.ackClose(); } catch (e1) { }
        try {
          if (typeof window.GBApi.closeApp === 'function') {
            var p = window.GBApi.closeApp({ remember: false });
            if (p && typeof p.catch === 'function') p.catch(function () { });
          }
        } catch (e2) { }
      });
    } catch (e) { }
  }

  function fail(msg) {
    bindErrorClose();
    try {
      var box = document.createElement('div');
      box.setAttribute('style', 'max-width:640px;margin:80px auto;padding:24px 28px;border:1px solid #e0b4a8;border-radius:12px;background:#fff7f5;color:#7a271a;font:14px/1.7 system-ui,-apple-system,"Microsoft YaHei",sans-serif');
      var h = document.createElement('h2');
      h.textContent = '规范包加载失败';
      h.setAttribute('style', 'margin:0 0 10px;font-size:18px');
      var p = document.createElement('p');
      p.textContent = msg;
      p.setAttribute('style', 'margin:0 0 8px');
      var tip = document.createElement('p');
      tip.textContent = '当前窗口未加载任何报告数据。请确认安装目录完整后重新启动软件；如果问题仍然存在，请重新安装或联系维护者。';
      tip.setAttribute('style', 'margin:0;color:#8a5a50');
      box.appendChild(h); box.appendChild(p); box.appendChild(tip);
      if (document.body) { document.body.innerHTML = ''; document.body.appendChild(box); }
    } catch (e) { }
  }

  function loadOne(src, done) {
    var s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = function () { done(null); };
    s.onerror = function () { done(new Error(src)); };
    document.head.appendChild(s);
  }

  var mainScript = (typeof manifest.main === 'string' && manifest.main) ? manifest.main : 'app.js';
  var i = 0;
  function loadMain() {
    loadOne(mainScript, function (err) {
      if (err) fail('无法加载主程序脚本：' + err.message);
    });
  }
  function next() {
    if (i >= scripts.length) {
      /* 键盘可操作增强模块：缺失时跳过，不阻断主程序启动 */
      loadOne('a11y.js', function () {
        loadMain();
      });
      return;
    }
    var src = String(scripts[i++] || '');
    if (!src) { next(); return; }
    loadOne(src, function (err) {
      /* text-clean.js / snippets-ui.js 为非致命辅助脚本，缺失时跳过继续启动主程序 */
      if (err && (src === 'text-clean.js' || src === 'snippets-ui.js')) { next(); return; }
      if (err) { fail('无法加载标准包「' + (manifest.name || ctx.stdId) + '」的脚本：' + err.message); return; }
      next();
    });
  }
  next();
})();