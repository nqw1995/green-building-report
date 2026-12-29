/* 智能识别配置与条文直填（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppAiDirect = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  var AI_STORE = 'gbrpt_ai_cfg_v1';
  var AI_PROMPT_VER = 'v3';             /* 改提示词时改这个版本号，旧缓存自动失效 */
  var aiModelCache = {};                /* 本次运行内缓存模型抽取结果，同一文件不重复调模型 */
  
  
  
  
  var AI_PRESETS = {
    local: {},
    deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    ark: { base: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-1-6-250615' },
    moonshot: { base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-32k' },
    glm: { base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    qwen: { base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    siliconflow: { base: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
    modelscope: { base: 'https://api-inference.modelscope.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
    openrouter: { base: 'https://openrouter.ai/api/v1', model: 'openrouter/free' },
    openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    ollama: { base: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
    custom: {}
  };
  var AI_NAMES = {
    local: '本地规则（离线，不调用模型）',
    deepseek: 'DeepSeek',
    ark: '豆包 · 火山方舟',
    moonshot: 'Kimi · 月之暗面',
    glm: '智谱 GLM-4-Flash（免费）',
    siliconflow: '硅基流动 Qwen2.5-7B（免费）',
    modelscope: '魔搭 ModelScope（免费额度）',
    openrouter: 'OpenRouter 免费路由（免费）',
    qwen: '通义千问 · 阿里百炼',
    openai: 'OpenAI',
    ollama: 'Ollama 本地（免费）',
    custom: '中转站 / 自定义（OpenAI 兼容）'
  };
  function aiCfgLoad() {
    var c = { engine: 'local', base: '', model: '', key: '', saveKey: true, vision: false, allPages: true, excelHidden: false, excelAll: false, maxRows: 3000, maxCols: 120, docImages: false, maxTokens: '', jsonMode: false };
    try {
      var rawCfg = localStorage.getItem(AI_STORE) || '';
      if (!rawCfg || rawCfg === '{}') {
        try {
          var sharedCfg = (window.GBPrefs && window.GBPrefs.get) ? window.GBPrefs.get('aiCfg') : null;
          if (sharedCfg && typeof sharedCfg === 'object') rawCfg = JSON.stringify(sharedCfg);
        } catch (eSharedCfg) { }
      }
      var r = JSON.parse(rawCfg || '{}');
      Object.keys(c).forEach(function (k) { if (k !== 'saveKey' && r[k] != null) c[k] = r[k]; });
      c.saveKey = (r.saveKey === false) ? false : true;
      /* 旧版本曾把 Key 明文写在 localStorage：桌面端读到就迁移到系统加密存储，成功后删掉明文 */
      var legacyKey = (r && typeof r.key === 'string') ? r.key.trim() : '';
      if (legacyKey && window.GBApi && window.GBApi.saveSecret) {
        try {
          window.GBApi.saveSecret({ value: legacyKey, base: c.base || '' }).then(function (res) {
            if (res && res.ok) {
              try {
                var clean = JSON.parse(localStorage.getItem(AI_STORE) || '{}');
                delete clean.key;
                localStorage.setItem(AI_STORE, JSON.stringify(clean));
              } catch (e2) { }
            }
          }).catch(function () { });
        } catch (e3) { }
        c.key = '';
      }
      if (!c.saveKey) c.key = '';                 /* 不保存时重开面板不回填 Key */
      if (r.maxRows == null && c.excelAll) c.maxRows = 20000;
      if (r.maxCols == null && c.excelAll) c.maxCols = 500;
    } catch (e) { }
    return c;
  }
  function aiCfgSave(c) {
    var c2 = c || {};
    var out = {
      engine: c2.engine || 'local',
      base: c2.base || '',
      model: c2.model || '',
      saveKey: c2.saveKey !== false,
      vision: !!c2.vision,
      allPages: c2.allPages !== false,
      excelHidden: !!c2.excelHidden,
      excelAll: !!c2.excelAll,
      maxRows: Math.max(100, Math.min(20000, parseInt(c2.maxRows, 10) || 3000)),
      maxCols: Math.max(20, Math.min(500, parseInt(c2.maxCols, 10) || 120)),
      docImages: !!c2.docImages,
      maxTokens: parseInt(c2.maxTokens, 10) > 0 ? Math.max(256, Math.min(65536, parseInt(c2.maxTokens, 10))) : '',
      jsonMode: !!c2.jsonMode
    };
    if (out.saveKey) out.key = c2.key || '';
    var secretPending = false;
    var refreshAfterSecret = function () { try { aiRefreshSecretHint(c2.base || ''); } catch (eR) { } };
    /* 桌面端：Key 交给主进程用系统安全存储加密，永不写 localStorage、也永不回传明文。 */
    if (window.GBApi && window.GBApi.saveSecret) {
      try {
        delete out.key;
        if (!out.saveKey) {
          secretPending = true;
          window.GBApi.clearSecret().catch(function () { }).then(refreshAfterSecret);
        } else if (c2.key) {
          secretPending = true;
          window.GBApi.saveSecret({ value: c2.key, base: c2.base || '' }).then(function (r) {
            if (r && !r.ok) aiLog('API Key 安全保存失败：' + (r.error || '未知错误'), 'err');
            refreshAfterSecret();
          }).catch(function (e) {
            aiLog('API Key 安全保存失败：' + ((e && e.message) || e), 'err');
            refreshAfterSecret();
          });
        }
      } catch (e) { }
    }
    try { localStorage.setItem(AI_STORE, JSON.stringify(out)); } catch (e) { }
    try {
      if (window.GBPrefs && window.GBPrefs.set) {
        var sharedOut = {};
        Object.keys(out).forEach(function (k) { if (k !== 'key') sharedOut[k] = out[k]; });
        window.GBPrefs.set('aiCfg', sharedOut);
      }
    } catch (eSharedSave) { }
    if (!secretPending) refreshAfterSecret();
  }
  var aiSecretHintSeq = 0;
  function aiSetSecretHint(placeholder, warnText) {
    var keyEl = document.getElementById('aiKey');
    var warnEl = document.getElementById('aiSecretWarn');
    if (keyEl && placeholder) keyEl.placeholder = placeholder;
    if (keyEl) {
      try {
        if (warnText) keyEl.setAttribute('data-secret-mismatch', '1');
        else keyEl.removeAttribute('data-secret-mismatch');
      } catch (eAttr) { }
    }
    if (warnEl) {
      if (warnText) {
        warnEl.textContent = warnText;
        warnEl.removeAttribute('hidden');
      } else {
        warnEl.textContent = '';
        warnEl.setAttribute('hidden', '');
      }
    }
  }
  function aiRefreshSecretHint(base) {
    var seq = ++aiSecretHintSeq;
    var defaultPh = 'sk-…（只存本机，不写进 .gbr；已保存的 Key 不回显，留空继续使用）';
    if (!(window.GBApi && window.GBApi.hasSecret)) {
      aiSetSecretHint(defaultPh, '');
      return Promise.resolve(null);
    }
    var b = base;
    if (b === undefined) {
      var be = document.getElementById('aiBase');
      b = be ? (be.value || '') : '';
    }
    return window.GBApi.hasSecret(String(b || '').trim()).then(function (r) {
      if (seq !== aiSecretHintSeq) return r;
      if (r && r.ok && r.has && r.match === false) {
        var msg = r.reason || '已保存的 API Key 绑定原接口地址，当前地址已变更，请重新输入 Key 并保存';
        aiSetSecretHint('已保存的 Key 绑定原接口地址，当前地址已变更，请重新输入 Key 并保存', msg);
      } else if (r && r.ok && r.has) {
        aiSetSecretHint('已保存在系统安全存储（不回显；留空即使用，重新输入可替换）', '');
      } else {
        aiSetSecretHint(defaultPh, '');
      }
      return r;
    }).catch(function () {
      if (seq === aiSecretHintSeq) aiSetSecretHint(defaultPh, '');
      return null;
    });
  }
function aiEnsureDom() {
    var host = document.getElementById('aiPane');
    if (!host || host.getAttribute('data-ai-ready') === '1') return;
    host.setAttribute('data-ai-ready', '1');
    host.innerHTML =
      '<div class="ai-embed">' +
      '<div class="ai-hd"><h3>智能识别（模型可配置）</h3>' +
      '<span class="sub">默认仅发送文字；开启视觉模式后图片会上传</span></div>' +
      '<div class="ai-safe">只读识别，可处理 ' + Object.keys(__app.IMP_RULES).length + ' 条条文（' + __app.aiClauseList() + '）。本机规则离线运行；模型仅提取文件内容并填入对应条文，不触碰本机其他文件。</div>' +
      '<div class="ai-grid">' +
      '<label>识别引擎<select id="aiEngine">' +
      Object.keys(AI_NAMES).map(function (k) { return '<option value="' + k + '">' + AI_NAMES[k] + '</option>'; }).join('') +
      '</select></label>' +
      '<label>API 地址<input id="aiBase" placeholder="https://…/v1（中转站填其 /v1 地址）" spellcheck="false"></label>' +
      '<label>模型名称<input id="aiModel" placeholder="如 deepseek-chat" spellcheck="false"></label>' +
      '<label>最大输出 tokens（可选）<input id="aiMaxTokens" type="number" min="256" max="65536" step="256" placeholder="留空用接口默认" style="width:140px"></label>' +
      '<label>API Key<input id="aiKey" type="password" placeholder="sk-…（仅存本机，不写入 .gbr）" spellcheck="false"></label>' +
      '</div>' +
      '<div class="ai-line err" id="aiSecretWarn" hidden></div>' +
      '<label class="ai-check"><input type="checkbox" id="aiSaveKey"> 保存 API Key（仅存本机）</label>' +
      '<label class="ai-check"><input type="checkbox" id="aiJsonMode"> JSON 模式（接口支持时启用，减少多余输出）</label>' +
      '<label class="ai-check"><input type="checkbox" id="aiVision"> 视觉模式：图片直接发给模型（图片会上传；PDF/Word 仍本地抽字）</label>' +
      '<label class="ai-check"><input type="checkbox" id="aiAllPages"> 扫描 PDF 读全部页（最多 200 页；默认仅前 40 页）</label>' +
      '<label class="ai-check"><input type="checkbox" id="aiExcelHidden"> Excel 含隐藏工作表、行和列（默认跳过）</label>' +
      '<label class="ai-check"><input type="checkbox" id="aiExcelAll"> Excel 读全表（最多 20000 行 × 500 列，大表较慢）</label>' +
      '<label class="ai-check">Excel 单表上限：<input id="aiMaxRows" type="number" min="100" max="20000" step="100" value="3000" style="width:82px"> 行 × <input id="aiMaxCols" type="number" min="20" max="500" step="10" value="120" style="width:64px"> 列</label>' +
      '<label class="ai-check"><input type="checkbox" id="aiDocImages"> 文档内图片交给视觉模型（需视觉模式，最多 8 张）</label>' +
      '<div class="ai-tip" id="aiTip"></div>' +
      '<div class="ai-btns">' +
      '<button class="btn sm primary" id="aiRun">选择文件并识别</button>' +
      '<button class="btn sm ghost" id="aiCancel" disabled>取消识别</button>' +
      '<button class="btn sm" id="aiTest">测试连接</button>' +
      '<button class="btn sm" id="aiSaveBtn">保存设置</button>' +
      '</div>' +
      '<div class="ai-log" id="aiLog"></div>' +
      '</div>';
    var cb = host.querySelector('#aiSaveKey');
    if (cb) cb.addEventListener('change', aiSaveKeyChanged);
    var bb = host.querySelector('#aiBase');
    if (bb) bb.addEventListener('change', function () { aiRefreshSecretHint(bb.value); });
  }
    function aiSaveKeyChanged(e) {
    if (!e || !e.target) return;
    if (e.target.checked) {
      aiLog('已开启 API Key 保存；点“保存设置”后写入本机。', 'muted');
      return;
    }
    var c = aiReadFields();
    aiCfgSave({ engine: c.engine, base: c.base, model: c.model, key: '', saveKey: false, vision: c.vision, allPages: c.allPages,
      excelHidden: c.excelHidden, excelAll: c.excelAll, maxRows: c.maxRows, maxCols: c.maxCols, docImages: c.docImages,
      maxTokens: c.maxTokens, jsonMode: c.jsonMode });
    aiLog('已关闭 API Key 保存；本机存档中的 Key 已清除，关闭/重启后需重新输入。', 'muted');
  }
  function aiLoadFields() {
    aiEnsureDom();
    var host = document.getElementById('aiPane');
    if (!host || host.getAttribute('data-ai-ready') !== '1') return;
    var c = aiCfgLoad();
    document.getElementById('aiEngine').value = c.engine || 'local';
    document.getElementById('aiBase').value = c.base || '';
    document.getElementById('aiModel').value = c.model || '';
    var mt = document.getElementById('aiMaxTokens');
    if (mt) mt.value = c.maxTokens ? String(c.maxTokens) : '';
    var jm = document.getElementById('aiJsonMode');
    if (jm) jm.checked = !!c.jsonMode;
    var keyEl = document.getElementById('aiKey');
    if (keyEl) {
      keyEl.value = '';                 /* 已保存的 Key 不回显，也不从主进程传回渲染层 */
      keyEl.placeholder = 'sk-…（只存本机，不写进 .gbr；已保存的 Key 不回显，留空继续使用）';
    }
    if (c.saveKey !== false) aiRefreshSecretHint(c.base || '');
    else aiSetSecretHint('sk-…（只存本机，不写进 .gbr；已保存的 Key 不回显，留空继续使用）', '');
    var sk = document.getElementById('aiSaveKey');
    if (sk) sk.checked = c.saveKey !== false;
    var vs = document.getElementById('aiVision');
    if (vs) vs.checked = !!c.vision;
    var ap = document.getElementById('aiAllPages');
    if (ap) ap.checked = c.allPages !== false;
    var eh = document.getElementById('aiExcelHidden');
    if (eh) eh.checked = !!c.excelHidden;
    var ea = document.getElementById('aiExcelAll');
    if (ea) ea.checked = !!c.excelAll;
    var mr = document.getElementById('aiMaxRows');
    if (mr) mr.value = String(c.maxRows || 3000);
    var mc = document.getElementById('aiMaxCols');
    if (mc) mc.value = String(c.maxCols || 120);
    var di = document.getElementById('aiDocImages');
    if (di) di.checked = !!c.docImages;
    var lg = document.getElementById('aiLog');
    if (lg) lg.innerHTML = '';
    aiSyncFields();
  }
  function aiOpenPane() {
    aiEnsureDom();
    if (!__app.aiPanelInited) {
      __app.aiPanelInited = true;
      aiLoadFields();
    }
  }
  function aiOpen() {
    __app.openTemplateManager('ai');
  }
  function aiReadFields() {
    var sk = document.getElementById('aiSaveKey');
    return {
      engine: document.getElementById('aiEngine').value || 'local',
      base: (document.getElementById('aiBase').value || '').trim(),
      model: (document.getElementById('aiModel').value || '').trim(),
      key: (document.getElementById('aiKey').value || '').trim(),
      saveKey: !!(sk && sk.checked),
      vision: !!(document.getElementById('aiVision') && document.getElementById('aiVision').checked),
      allPages: !!(document.getElementById('aiAllPages') && document.getElementById('aiAllPages').checked),
      excelHidden: !!(document.getElementById('aiExcelHidden') && document.getElementById('aiExcelHidden').checked),
      excelAll: !!(document.getElementById('aiExcelAll') && document.getElementById('aiExcelAll').checked),
      maxRows: parseInt((document.getElementById('aiMaxRows') || {}).value, 10) || 3000,
      maxCols: parseInt((document.getElementById('aiMaxCols') || {}).value, 10) || 120,
      docImages: !!(document.getElementById('aiDocImages') && document.getElementById('aiDocImages').checked),
      maxTokens: parseInt((document.getElementById('aiMaxTokens') || {}).value, 10) || '',
      jsonMode: !!(document.getElementById('aiJsonMode') && document.getElementById('aiJsonMode').checked)
    };
  }
  /* 另一窗口改了智能识别配置时，只有和本窗口面板里已有的非 Key 字段不一致才重载面板，
     避免自己的保存广播把自己的 API Key 输入清空；Key 永远不回填。 */
  function aiPanelCfgDiffers(next) {
    if (!document.getElementById('aiEngine')) return false;
    var c = aiReadFields(), n = next || {};
    function bi(v, def) { return (v === undefined || v === null) ? !!def : !!v; }
    return (c.engine || 'local') !== (n.engine || 'local') ||
      String(c.base || '') !== String(n.base || '') ||
      String(c.model || '') !== String(n.model || '') ||
      c.saveKey !== (n.saveKey !== false) ||
      c.vision !== bi(n.vision, false) ||
      c.allPages !== (n.allPages !== false) ||
      c.excelHidden !== bi(n.excelHidden, false) ||
      c.excelAll !== bi(n.excelAll, false) ||
      c.docImages !== bi(n.docImages, false) ||
      c.jsonMode !== bi(n.jsonMode, false) ||
      c.maxRows !== (Math.max(100, Math.min(20000, parseInt(n.maxRows, 10) || 3000))) ||
      c.maxCols !== (Math.max(20, Math.min(500, parseInt(n.maxCols, 10) || 120))) ||
      (parseInt(c.maxTokens, 10) || 0) !== (parseInt(n.maxTokens, 10) || 0);
  }
  function aiReadOpts(c) {
    c = c || {};
    return {
      ocrMax: c.allPages === false ? 40 : 200,
      excelHidden: !!c.excelHidden,
      maxRows: Math.max(100, Math.min(20000, parseInt(c.maxRows, 10) || (c.excelAll ? 20000 : 3000))),
      maxCols: Math.max(20, Math.min(500, parseInt(c.maxCols, 10) || (c.excelAll ? 500 : 120))),
      docImages: !!(c.docImages && c.vision)
    };
  }
  /* 单文件识别 / 识别面板 / 多文件拖入统一从这里取读取选项，避免面板和多文件退回默认 40 页 OCR */
  function curReadOpts() { return aiReadOpts(aiCfgLoad()); }
  function readDocsNow(paths, api) {
    api = api || window.GBApi || {};
    return api.readDocs(paths, curReadOpts());
  }
  function aiSyncFields() {
    var c = aiReadFields(), local = c.engine === 'local';
    ['aiBase', 'aiModel', 'aiKey', 'aiSaveKey', 'aiVision', 'aiMaxTokens', 'aiJsonMode'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) { el.disabled = local; el.style.opacity = local ? '.55' : '1'; }
    });
    var di = document.getElementById('aiDocImages');
    if (di) {
      var off = local || !c.vision;
      di.disabled = off;
      di.style.opacity = off ? '.55' : '1';
      if (off) di.checked = false;
    }
    var tip = document.getElementById('aiTip');
    if (tip) {
      tip.innerHTML = local
        ? '本地规则：按条文关键词 + 表结构识别，支持 PDF / Word(.doc/.docx/.docm/.wps/.rtf) / Excel(.xlsx/.xlsm/.xlsb/.xls/.et/.csv) / PPT(.pptx) / OFD / 网页(.html/.htm) / 图片 / DWG / DXF / 文本（UTF-8/GBK/Big5），完全离线。'
        : c.engine === 'custom'
          ? '中转站 / 自定义：API 地址填中转站给的 <b>https://域名/v1</b>（直接贴完整的 …/v1/chat/completions 也识别），模型名称按中转站支持的模型列表填；' +
            '协议必须是 OpenAI 兼容的 <code>/chat/completions</code>。填好 Key 后先点“测试连接”。'
          : ('调用 ' + AI_NAMES[c.engine] + '：把抽出的文字按模型上下文分段交给模型，模型直接返回结构化行，本机只做范围校验和落表；' +
            '识别不了或模型失败时才回退本地规则。免费额度可试：智谱 GLM-4-Flash、硅基流动 Qwen2.5-7B、魔搭 ModelScope、OpenRouter 免费路由、Ollama 本地；填好 Key 后先点“测试连接”。');
    }
  }
  function aiLog(s, cls) {
    var box = document.getElementById('aiLog');
    if (!box) return;
    var d = document.createElement('div');
    d.className = 'ai-line' + (cls ? ' ' + cls : '');
    d.textContent = String(s);
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }

  /* 模型只能往这几条表里填；输出做了长度和条数上限，模型不可能借识别去改程序/设置/文件 */
  var AI_ALLOWED = __app.IMP_RULES;   /* 与各条「从文件识别填入」共用一张表：登记了识别规则的条文，模型都可写 */
  /* 25 条可识别条文都要能落表；单段结果里可能夹重复项，留 30 个位置，
     避免第 13 条以后被静默截掉。 */
  var AI_LIMIT = { items: 30 };

  /* ===== 模型直接落表：模型返回结构化行，本机只校验范围、按条文表结构写入 =====
     不再把模型输出重新丢给正则解析；这样模型能按语义还原列顺序、处理合并表头和自然语言，
     同时仍然没有任何执行代码、读写文件、改设置的权限。 */
  function aiNum(v, min, max) {
    if (v == null || v === '') return null;
    var raw = String(v).replace(/[\s\u3000]/g, '');
    var m = raw.match(/-?\d[\d,]*(?:\.\d+)?/);
    if (!m) return null;
    var s = m[0];
    /* 千位分隔符：12,500 → 12500，1,234.56 → 1234.56；
       不是三位分组的逗号（如 12,5）才按小数逗号处理。 */
    if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
    var n = parseFloat(s);
    if (!isFinite(n) || n < min || n > max) return null;
    return n;
  }
  /* 比例值归一：只有和「达标面积 / 总面积」的实际比例对得上时，才把 0~1 的小数换成百分数。
     避免真实的 0.5% / 0.8% 被无条件放大成 50% / 80%。 */
  function aiPct(v, a1, a2) {
    if (v == null || !isFinite(v)) return v;
    if (v <= 1 && a1 != null && a2 != null && isFinite(a1) && isFinite(a2) && a2 > 0) {
      var expect = a1 / a2 * 100;
      if (Math.abs(v * 100 - expect) < Math.abs(v - expect)) return v * 100;
    }
    return v;
  }
  function aiName(v) {
    var s = String(v == null ? '' : v).replace(/[\s\u3000]/g, '').trim();
    if (s.length < 2 || s.length > 24) return '';
    if (/^(房间名称|房间类型|设计值|标准值|序号|名称|项目)$/.test(s)) return '';
    return s;
  }
  function aiDirect516(item) {
    var rooms = [], seen = {};
    (item.rooms || []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var name = aiName(r.name);
      if (!name || seen[name]) return;
      var v = {};
      var d = aiNum(r.density, 0.01, 10), st = aiNum(r.summerT, 5, 40), wt = aiNum(r.winterT, -10, 40);
      var sh = aiNum(r.summerRH, 5, 100), wh = aiNum(r.winterRH, 5, 100), fa = aiNum(r.freshAir, 0, 100);
      if (d != null) v[1] = d; if (st != null) v[2] = st; if (wt != null) v[4] = wt;
      if (sh != null) v[6] = sh; if (wh != null) v[8] = wh; if (fa != null) v[10] = fa;
      if (!Object.keys(v).length) return;
      seen[name] = 1;
      rooms.push({ name: name, v: v });
    });
    var a = __app.hvFill(rooms);
    return { n: a.n, done: a.done, miss: a.miss || [], noStd: a.noStd || [], rooms: rooms };
  }
  function aiDirect515(item) {
    var rooms = [], seen = {};
    (item.rooms || []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var name = aiName(r.name);
      if (!name || seen[name]) return;
      var o = { name: name };
      var E = aiNum(r.E, 1, 5000), Es = aiNum(r.Es, 1, 5000), LPD = aiNum(r.LPD, 0, 100);
      var LPDt = aiNum(r.LPDt, 0, 100), UGR = aiNum(r.UGR, 1, 50), U0 = aiNum(r.U0, 0, 1), Ra = aiNum(r.Ra, 1, 100);
      if (E != null) o.E = E; if (Es != null) o.Es = Es; if (LPD != null) o.LPD = LPD;
      if (LPDt != null) o.LPDt = LPDt; if (UGR != null) o.UGR = UGR; if (U0 != null) o.U0 = U0; if (Ra != null) o.Ra = Ra;
      if (o.E == null && o.Es == null && o.LPD == null) return;
      seen[name] = 1;
      rooms.push(o);
    });
    __app.LUX_FIX.length = 0;
    var a = __app.luxFill515(rooms), b = __app.luxFill727(rooms);
    return {
      n: a.n + b.n, done: a.done.concat(b.done), miss: [],
      rooms: rooms, fix: __app.LUX_FIX.slice(),
      q: rooms.some(function (r) { return r.UGR != null || r.U0 != null || r.Ra != null; })
    };
  }
  function aiDirect514(item) {
    var cp = { air: {}, imp: null, noGw: !!item.noGw };
    var air = Array.isArray(item.air) ? item.air : [];
    air.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var cat = __app.sndCatOf(String(c.name || ''));
      var v = aiNum(c.value, 10, 90), lim = aiNum(c.limit, 5, 90);
      if (!cat || v == null || lim == null || cp.air[cat]) return;
      cp.air[cat] = { n: String(c.name || cat), v: v, lim: lim };
    });
    if (item.impact && typeof item.impact === 'object') {
      var iv = aiNum(item.impact.value, 10, 90), il = aiNum(item.impact.limit, 5, 90);
      if (iv != null && il != null) cp.imp = { n: '楼板', v: iv, lim: il };
    }
    var a = __app.sndFill514(cp);
    var nz = item.noise && typeof item.noise === 'object' ? item.noise : {};
    var ns = { s1: aiNum(nz.exterior, 0, 4), s2: aiNum(nz.equipment, 0, 4) };
    var b = __app.sndFill526(ns);
    var d = __app.sndFill527(cp, /^[rp]$/.test(item.side) ? item.side : '');
    return { n: a.n + b.n + d.n, done: a.done.concat(b.done, d.done), miss: a.miss.concat(b.miss || [], d.miss || []), cp: cp };
  }
  function aiDirect511(item) {
    var rooms = [], seen = {};
    (item.rooms || []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var name = aiName(r.name);
      if (!name || seen[name]) return;
      var v = [null, null, null, null, null];
      var a = aiNum(r.ammonia, 0, 10), f = aiNum(r.formaldehyde, 0, 10), b = aiNum(r.benzene, 0, 10);
      var t = aiNum(r.tvoc, 0, 20), d = aiNum(r.radon, 0, 2000);
      if (a != null) v[0] = a; if (f != null) v[1] = f; if (b != null) v[2] = b;
      if (t != null) v[3] = t; if (d != null) v[4] = d;
      if (!v.some(function (x) { return x != null; })) return;
      seen[name] = 1;
      rooms.push({ room: name, v: v });
    });
    if (!rooms.length) return { n: 0, done: [], miss: ['模型没有给出房间污染物浓度'] };
    var cv = __app.iaCover(rooms), rec511 = [], rec521 = [];
    rooms.slice(0, 5).forEach(function (r) {
      var bad = __app.iaOver(r.v), cells = { '0_1': r.room }, c521 = { '0_1': r.room }, p;
      for (p = 0; p < 5; p++) {
        if (r.v[p] != null) {
          cells[(p + 1) + '_1'] = String(r.v[p]);
          c521[(1 + 2 * p) + '_1'] = String(r.v[p]);
          var t = __app.iaTier(r.v[p], p);
          if (t) c521[(2 + 2 * p) + '_1_' + (t === 20 ? 1 : 0)] = '√';
        } else if (cv.lack.indexOf(__app.IA_NAME[p]) >= 0) {
          cells[(p + 1) + '_1'] = __app.IA_MISS_FILL;
          c521[(1 + 2 * p) + '_1'] = __app.IA_MISS_FILL;
        }
      }
      cells['6_1'] = bad ? '超标' : '未超标';
      rec511.push({ cells: cells });
      rec521.push({ cells: c521 });
    });
    var w1 = __app.iaAppendRows('5.1.1', 2, rec511), w2 = __app.iaAppendRows('5.2.1', 2, rec521);
    var done = [];
    rooms.slice(0, 5).forEach(function (r) { done.push(r.room + '：' + __app.iaFmt(r.v) + (__app.iaOver(r.v) ? '（有超标项）' : '（未超标）')); });
    if (rooms.length > 5) done.push('报告共 ' + rooms.length + ' 个房间，本次先取前 5 个');
    return { n: w1.n + w2.n, done: done, miss: [], full: w1.full || w2.full };
  }
  function aiDirect517(item) {
    var list = [], seen = {};
    (item.rows || []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var pos = __app.thermPos(r.position || r.pos || r.name);
      if (!pos) return;
      var cond = __app.thermCond(r.condition || r.cond) || '自然通风房间';
      var max = aiNum(r.maxTemp != null ? r.maxTemp : r.max, -20, 80);
      var lim = aiNum(r.limit != null ? r.limit : r.lim, -20, 80);
      var pass = r.pass;
      if (pass === '符合' || pass === '是' || pass === '满足' || pass === true) pass = true;
      else if (pass === '不符合' || pass === '否' || pass === '不满足' || pass === false) pass = false;
      else pass = null;
      if (max == null && lim == null && pass == null) return;
      var key = pos + '|' + cond;
      if (seen[key]) return;
      seen[key] = 1;
      list.push({ position: pos, condition: cond, maxTemp: max, limit: lim, pass: pass });
    });
    var a = __app.thermFill(list);
    var pad = list.length ? __app.thermPadSlash() : 0;   /* 模型只识别到一种条件时，另一条件的空格也填 /，避免再次识别时合并 */
    return { n: a.n, done: a.done, miss: [], rows: list, pad: pad };
  }
  function aiDirect528(item) {
    var blocks = { res: [], inner: [], base: [], main: [] }, seen = {};
    function kindOf(k) {
      k = String(k || '').toLowerCase();
      if (/res|住宅/.test(k)) return 'res';
      if (/inner|内区/.test(k)) return 'inner';
      if (/base|地下/.test(k)) return 'base';
      if (/main|主要/.test(k)) return 'main';
      return '';
    }
    (item.blocks || []).forEach(function (b) {
      if (!b || typeof b !== 'object') return;
      var k = kindOf(b.kind || b.name);
      if (!k) return;
      var a1 = aiNum(b.area != null ? b.area : b.a1, 0, 10000000);
      var a2 = aiNum(b.total != null ? b.total : b.a2, 0, 10000000);
      var pct = aiNum(b.ratio != null ? b.ratio : b.pct, 0, 100);
      pct = aiPct(pct, a1, a2);
      if (a1 == null && a2 == null && pct == null) return;
      if (seen[k]) {   /* 多段结果合并：先到先得，缺的字段后面补 */
        var old = blocks[k][0];
        if (old.a1 == null && a1 != null) old.a1 = a1;
        if (old.a2 == null && a2 != null) old.a2 = a2;
        if (old.pct == null && pct != null) old.pct = pct;
        return;
      }
      seen[k] = 1;
      blocks[k].push({ a1: a1, a2: a2, pct: pct, total: true });  /* 模型给的是汇总值，写合计行 */
    });
    var a = __app.dayFillBlocks(blocks);
    return { n: a.n, done: a.done, miss: a.miss || [], blocks: blocks };
  }
  /* 第 3 款是“报告明确给出混合工况加权结论”才落分；模型给了 mixedScore 也要原文有依据才认。 */
  function hasMixedConclusion(text) {
    var s = String(text || '').replace(/\s+/g, '');
    if (!s) return false;
    if (/(?:无|没有|未|未采用|不采用|非|不考虑|不含|仅采用|只考虑|只做了)[^。；;，,]{0,24}(?:混合工况|混合通风|加权平均|加权计算|综合工况)/.test(s)) return false;
    return /(?:混合工况|混合通风|加权平均|加权计算|加权得分|综合工况|综合得分|整体加权)/.test(s);
  }
  function aiDirect529(item, name, rawText) {
    var t = (item && item.thermal && typeof item.thermal === 'object') ? item.thermal : (item || {});
    var p = { nat: null, art: null, mixed: null, hasMixed: false };
    var srcText = Array.isArray(item && item.texts) && item.texts.length
      ? item.texts.join('\n')
      : String((item && item.text) || rawText || '');
    var nat = t.natural || t.nat;
    if (nat && typeof nat === 'object') {
      var nt = aiNum(nat.total != null ? nat.total : nat.runtime, 1, 100000);
      var nh = aiNum(nat.hours, 0, 100000);
      var nr = aiNum(nat.ratio != null ? nat.ratio : nat.pct, 0, 100);
      nr = aiPct(nr, nh, nt);
      var ns = aiNum(nat.score, 0, 8);
      if (nt != null && nr != null) p.nat = { total: nt, ratio: nr, hours: nh != null ? nh : Math.round(nt * nr / 100), score: ns != null ? ns : __app.therm529NatScore(nr) };
    }
    var art = t.artificial || t.art;
    if (art && typeof art === 'object') {
      var area = aiNum(art.area != null ? art.area : art.total, 0, 10000000);
      var areaII = aiNum(art.areaII != null ? art.areaII : art.qualified, 0, 10000000);
      var ar = aiNum(art.ratio != null ? art.ratio : art.pct, 0, 100);
      ar = aiPct(ar, areaII, area);
      var as = aiNum(art.score, 0, 8);
      if (ar != null) p.art = { area: area, areaII: areaII != null ? areaII : (area != null ? Math.round(area * ar / 100 * 100) / 100 : null), ratio: ar, score: as != null ? as : __app.therm529ArtScore(ar), runtime: aiNum(art.runtime, 1, 100000) };
    }
    var mx = aiNum(t.mixedScore != null ? t.mixedScore : t.mixed, 0, 8);
    var mxTrusted = mx != null && hasMixedConclusion(srcText);
    p.hasMixed = mxTrusted;
    if (mxTrusted) p.mixed = mx;
    else if (p.nat && p.art) p.mixed = Math.round((p.nat.score * p.nat.total + p.art.score * (p.art.runtime || p.nat.total)) / (p.nat.total + (p.art.runtime || p.nat.total)));
    else p.mixed = null;
    var a = __app.therm529Fill(p, name);
    if (mx != null && !mxTrusted) a.miss.push('模型给了混合工况分，但原文没有混合工况结论，已不填第 3 款');
    return { n: a.n, done: a.done, miss: a.miss || [], thermal: p };
  }
  function aiDirectApplyRaw(id, item, name, rawText, fileKey) {
    if (id === '5.1.6' && item && Array.isArray(item.rooms)) return aiDirect516(item);
    if (id === '5.1.5' && item && Array.isArray(item.rooms)) return aiDirect515(item);
    if (id === '5.1.4' && item && (Array.isArray(item.air) || item.impact || item.noise || item.noGw)) return aiDirect514(item);
    if (id === '5.1.1' && item && Array.isArray(item.rooms)) return aiDirect511(item);
    if (id === '5.1.7' && item && Array.isArray(item.rows)) return aiDirect517(item);
    if (id === '5.2.8' && item && Array.isArray(item.blocks)) return aiDirect528(item);
    if (id === '5.2.9' && item && (item.thermal || item.natural || item.artificial)) return aiDirect529(item, name, rawText);
    if (id === '5.2.10' && item && Array.isArray(item.tables) && item.tables.length) return aiDirect5210(item);
    if (__app.AI_FORM_IDS.indexOf(id) >= 0 && item &&
      ((item.fields && Object.keys(item.fields).length) || (Array.isArray(item.tables) && item.tables.length))) return __app.aiDirectForm(id, item, name, rawText, fileKey);
    return null;
  }
  function aiDirectApply(id, item, name, rawText, fileKey, meta) {
    var ids = __app.recLinkIds(id), before = __app.recSnapBefore(ids);
    var r = aiDirectApplyRaw(id, item, name, rawText, fileKey);
    __app.recSnapAfter(ids, before);
    if (r && !(name === 'probe' && !rawText)) __app.recProvAdd(ids, before, {
      name: name || '模型',
      text: rawText || '',
      meta: meta || {},
      mode: 'model',
      done: r.done || [],
      fails: r.fails || [],
      note: r.note || '',
      count: r.n || 0
    });
    return r;
  }
  /* 5.2.10 按表头落表：模型输出的是「表头→值」的行，不依赖固定字段名。
     住宅表（ev[3]）和公建表（ev[8]）由模型自己判断 side，没写就看表头有没有“房间类型”。 */
  function aiDirect5210(item) {
    var st0 = __app.cs('5.2.10'), done = [], miss = [], n = 0;
    function nh(s) { return String(s == null ? '' : s).replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')').toLowerCase(); }
    function core(s) { return nh(s).replace(/\(.*?\)/g, ''); }
    var ALIAS = {
      '房间面积': ['房间面积', '面积'],
      '通风开口面积': ['通风开口面积', '开口面积'],
      '主要功能空间面积': ['主要功能空间面积', '功能空间面积', '空间面积', '面积'],
      '达标面积': ['达标面积', '达标空间面积'],
      '通风达标比例': ['通风达标比例', '达标比例', '比例'],
      '通风开口面积与房间地板面积比': ['开口面积比', '通风开口面积比', '面积比', '比例'],
      '是否符合要求': ['是否符合要求', '是否达标', '达标']
    };
    function pick(row, hdr) {
      var keys = Object.keys(row || {}), hn = nh(hdr), hc = core(hdr), hit = null;
      keys.forEach(function (k) {
        if (hit != null) return;
        if (nh(k) === hn || (hc && core(k) === hc)) hit = row[k];
      });
      if (hit == null) {
        var al = ALIAS[hc] || [];
        keys.forEach(function (k) { if (hit == null && al.indexOf(nh(k)) >= 0) hit = row[k]; });
      }
      return hit;
    }
    function writeTable(bi, rows, sideName) {
      var b = __app.BY['5.2.10'] && __app.BY['5.2.10'].ev && __app.BY['5.2.10'].ev[bi];
      if (!b || !b.h || !b.r) { miss.push(sideName + '表不存在'); return; }
      var ncol = b.h.length, ev0 = st0.ev || (st0.ev = {});
      function seq() { return __app.tbSeq(b, bi, st0, '5.2.10').filter(function (x) { return x.key !== 'H'; }); }
      function rid(x) { return x.base != null ? x.base : x.key; }
      rows.forEach(function (row) {
        if (!row || typeof row !== 'object') return;
        var data = [], has = false;
        for (var c = 0; c < ncol; c++) {
          var v = pick(row, b.h[c].v);
          v = (v == null) ? '' : String(v).trim();
          if (v !== '') has = true;
          data.push(v);
        }
        if (!has) return;
        var list = seq(), target = null, i, c2;
        for (i = 0; i < list.length; i++) {
          var r = rid(list[i]), free = true;
          for (c2 = 0; c2 < ncol; c2++) if (String(ev0['t' + bi + '_' + r + '_' + c2 + '_1'] || '').trim() !== '') { free = false; break; }
          if (free) { target = r; break; }
        }
        if (target == null) {
          var last = list.length ? list[list.length - 1] : null;
          if (!last) { miss.push(sideName + '表没有可写行'); return; }
          __app.addTbRow('5.2.10', bi, last.key);
          list = seq();
          var last2 = list.length ? list[list.length - 1] : null;
          if (!last2) { miss.push(sideName + '表加行失败'); return; }
          target = rid(last2);
        }
        data.forEach(function (v, c3) { if (v !== '') ev0['t' + bi + '_' + target + '_' + c3 + '_1'] = v; });
        n++;
        done.push(sideName + '：' + (data[0] || '') + (data[3] ? '，比例 ' + data[3] + '%' : ''));
      });
    }
    (item.tables || []).forEach(function (t) {
      if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
      var s = String(t.side || '').trim();
      var bi = /住宅|居住/.test(s) ? 3 : (/公建|公共/.test(s) ? 8 : 0);
      if (!bi) bi = t.rows.some(function (r) { return pick(r, '房间类型') != null; }) ? 3 : 8;
      writeTable(bi, t.rows, bi === 3 ? '住宅' : '公建');
    });
    return { n: n, done: done, miss: n ? [] : (miss.length ? miss : ['没有可写的行']) };
  }
    return {
      AI_STORE: AI_STORE, AI_PROMPT_VER: AI_PROMPT_VER, aiModelCache: aiModelCache, AI_PRESETS: AI_PRESETS, AI_NAMES: AI_NAMES, aiCfgLoad: aiCfgLoad,
      aiCfgSave: aiCfgSave, aiEnsureDom: aiEnsureDom, aiSaveKeyChanged: aiSaveKeyChanged, aiLoadFields: aiLoadFields, aiRefreshSecretHint: aiRefreshSecretHint, aiOpenPane: aiOpenPane, aiOpen: aiOpen,
      aiReadFields: aiReadFields, aiPanelCfgDiffers: aiPanelCfgDiffers, aiReadOpts: aiReadOpts, curReadOpts: curReadOpts, readDocsNow: readDocsNow, aiSyncFields: aiSyncFields,
      aiLog: aiLog, AI_ALLOWED: AI_ALLOWED, AI_LIMIT: AI_LIMIT, aiNum: aiNum, aiPct: aiPct, aiName: aiName,
      aiDirect516: aiDirect516, aiDirect515: aiDirect515, aiDirect514: aiDirect514, aiDirect511: aiDirect511, aiDirect517: aiDirect517, aiDirect528: aiDirect528,
      hasMixedConclusion: hasMixedConclusion, aiDirect529: aiDirect529, aiDirectApplyRaw: aiDirectApplyRaw, aiDirectApply: aiDirectApply, aiDirect5210: aiDirect5210
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
