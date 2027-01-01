/* 使用说明、备份恢复与模板管理（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppHelp = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  var HELP_SEEN_KEY = 'gbrpt_help_seen_v1';
  function helpSeenGet() {
    try { if (localStorage.getItem(HELP_SEEN_KEY)) return true; } catch (e) { }
    try { return !!(window.GBPrefs && window.GBPrefs.get && window.GBPrefs.get('helpSeen')); } catch (e2) { return false; }
  }
  function helpFmtTime(ts) {
    var d = new Date(+ts || 0);
    if (!+ts || isNaN(d.getTime())) return '';
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function helpFmtSize(n) {
    n = +n || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function bak503Att(rows) {
    var out = [];
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (!Array.isArray(r)) return;
      var parts = [0, 1, 2].map(function (i) { return String(r[i] == null ? '' : r[i]).replace(/\s+/g, ' ').trim(); });
      if (parts.some(Boolean)) out.push(parts.join(' | '));
    });
    return out;
  }
  function bak503Mt(c, stc) {
    var out = [], on = (stc && stc.mt && typeof stc.mt === 'object') ? stc.mt : {};
    (c && Array.isArray(c.mt) ? c.mt : []).forEach(function (m, i) {
      if (on[i]) out.push(String((m && m.n) || ('推荐材料' + (i + 1))).replace(/\s+/g, ' ').trim());
    });
    return out;
  }
  /* 把一份 50378 状态归一成可比较快照：不修改当前状态，按当前计分规则核算总分/星级 */
  function buildSnapshot50378(st) {
    var copy;
    try { copy = JSON.parse(JSON.stringify(st || {})); } catch (e) { copy = {}; }
    __app.sanitizeState(copy);
    var prev = __app.S, out = {}, T = null, gi = null;
    try {
      __app.S = copy;
      T = __app.totals();
      gi = __app.calcGradeInfo(T);
      __app.CS.forEach(function (c) {
        if (!c || !c.id) return;
        var id = c.id, stc = (copy.c && copy.c[id]) || {};
        var isScore = c.type !== 'control' && c.type !== 'note' && !c.preNo;
        out[id] = {
          title: c.title || c.name || id,
          type: c.type || 'score',
          score: isScore ? __app.clauseScore(id) : null,
          status: c.type === 'control' ? (__app.ctlVal(id) === 'y' ? '达标' : (__app.ctlVal(id) === 'n' ? '不达标' : '待确认')) : '',
          content: window.GBBackupDiff.canon({
            ev: stc.ev || {},
            ins: stc.ins || {},
            s: Array.isArray(stc.s) ? stc.s.map(function (x) { return x == null ? '' : String(x); }) : []
          }),
          materials: bak503Att(stc.att),
          checked: bak503Mt(c, stc)
        };
      });
    } finally {
      __app.S = prev;
    }
    return {
      total: T ? T.q : null,
      grade: (gi && gi.valid) ? gi.label : '暂不能评定',
      clauses: out
    };
  }
  function parseBackup50378(text) {
    var d;
    try { d = JSON.parse(String(text || '')); } catch (e) { throw new Error('备份内容不是有效的 .gbr（JSON 解析失败）'); }
    if (!d || d.app !== 'gbrpt') throw new Error('不是本系统的项目文件（.gbr）');
    var sid = (typeof d.stdId === 'string' && d.stdId.trim()) ? d.stdId.trim() : 'gb50378-2024';
    var cur = __app.STD_ID || 'gb50378-2024';
    if (sid !== cur) throw new Error('备份属于其他规范（' + sid + '），不能在当前规范窗口对比');
    return { project: d.project || {}, c: d.c || {}, tech: d.tech || {}, scene: d.scene || {} };
  }
  function compareBackup50378(id, btn) {
    if (!(window.GBApi && window.GBApi.readBackup)) { __app.toast('对比备份需在桌面版中使用'); return; }
    var cur = __app.S || {};
    var curFile = String(cur.file || '');
    if (!curFile) { __app.toast('当前报告尚未保存为 .gbr 文件，无法与上一份备份对比'); return; }
    var oldTxt = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '对比中…'; }
    window.GBApi.readBackup({ id: id }).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = oldTxt || '对比上一份'; }
      if (!r || !r.ok) { __app.toast('读取备份失败：' + ((r && r.error) || '未知错误')); return; }
      var it = r.item || {};
      if (it.origPath && !window.GBBackupDiff.samePath(curFile, it.origPath)) { __app.toast('当前打开的报告不是这份备份对应的文件'); return; }
      var oldSnap, curSnap;
      try {
        oldSnap = buildSnapshot50378(parseBackup50378(r.content));
        curSnap = buildSnapshot50378(cur);
      } catch (e) {
        __app.toast('对比失败：' + String((e && e.message) || e));
        return;
      }
      var diff = window.GBBackupDiff.diff(oldSnap, curSnap);
      window.GBBackupDiff.open(diff, {
        oldName: it.origName || __app.baseName(it.origPath || '') || '报告.gbr',
        oldTime: helpFmtTime(it.ts),
        curName: String((cur.project && cur.project.name) || '当前报告') + '（当前，含未保存修改）'
      });
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = oldTxt || '对比上一份'; }
      __app.toast('对比失败：' + String((e && e.message) || e));
    });
  }
  function loadHelpBackups() {
    var list = document.getElementById('helpBakList'), tip = document.getElementById('helpBakTip');
    if (!list) return;
    if (!(window.GBApi && window.GBApi.backupList)) {
      if (tip) tip.textContent = '仅桌面版支持';
      list.innerHTML = '<div class="help-empty">自动备份与恢复需要在桌面版中使用。</div>';
      return;
    }
    if (tip) tip.textContent = '读取中…';
    window.GBApi.backupList().then(function (r) {
      if (!r || !r.ok) {
        if (tip) tip.textContent = '读取失败';
        list.innerHTML = '<div class="help-empty">读取备份列表失败：' + __app.esc((r && r.error) || '未知错误') + '</div>';
        return;
      }
      var items = r.items || [];
      var seen = {}, latest = [];
      items.forEach(function (it) {
        var k = it.origPath || it.origName || it.id;
        if (seen[k]) return;
        seen[k] = 1;
        latest.push(it);
      });
      if (tip) tip.textContent = latest.length ? ('共 ' + latest.length + ' 个文件 · 每文件保留最近 3 份') : '暂无备份';
      if (!latest.length) {
        list.innerHTML = '<div class="help-empty">还没有自动备份。覆盖保存 .gbr 时会保留上一版。</div>';
        return;
      }
      var curFile = String((__app.S && __app.S.file) || '');
      var curStd = __app.STD_ID || 'gb50378-2024';
      list.innerHTML = latest.map(function (it) {
        var canDiff = !!(curFile && window.GBBackupDiff && window.GBBackupDiff.samePath(curFile, it.origPath || '') && (it.stdId || 'gb50378-2024') === curStd);
        return '<div class="hbak"><div class="hbak-main">' +
          '<div class="hbak-name" title="' + __app.esc(it.origPath || it.origName || '') + '">' + __app.esc(it.origName || '报告.gbr') + '</div>' +
          '<div class="hbak-meta">最近备份于 ' + __app.esc(helpFmtTime(it.ts)) + ' · ' + __app.esc(helpFmtSize(it.size)) + (it.stdName ? ' · 规范 ' + __app.esc(it.stdName) : '') + '</div>' +
          '</div>' +
          (canDiff ? '<button class="btn sm ghost" type="button" data-bak-diff="' + __app.esc(it.id) + '">对比上一份</button>' : '') +
          '<button class="btn sm ghost" data-bak-dir="' + __app.esc(it.id) + '">打开文件夹</button>' +
          '<button class="btn sm ghost" data-bak="' + __app.esc(it.id) + '">恢复为副本</button></div>';
      }).join('');
    }).catch(function (e) {
      if (tip) tip.textContent = '读取失败';
      list.innerHTML = '<div class="help-empty">读取备份列表失败：' + __app.esc(String((e && e.message) || e)) + '</div>';
    });
  }
  /* ================= 导出模板管理 ================= */
  var tplState = { kind: 'ai', data: null, loading: false, busy: false, busyId: '', error: '' };
  function tplAiConfigured(cfg) {
    try {
      var c = cfg || __app.aiCfgLoad();
      return !!(c && c.engine !== 'local' && c.base && c.model);
    } catch (e) { return false; }
  }
  function tplAiLine(t) {
    var ai = t && t.ai;
    if (!ai || !ai.status) {
      return '<br><span class="tpl-ai-off">模型补漏：未运行（可在配置模型后点“模型补漏”）</span>';
    }
    if (ai.status === 'ok') {
      if (!ai.fields && !ai.tables) {
        return '<br><span class="tpl-ai-ok">模型补漏：无新增映射（本地规则已覆盖，或模板没有可补位置）' +
          (ai.model ? ' · ' + __app.esc(ai.model) : '') + '</span>';
      }
      return '<br><span class="tpl-ai-ok">模型补漏：新增字段 ' + (ai.fields || 0) + ' 个、条文表 ' + (ai.tables || 0) + ' 张' +
        (ai.model ? ' · ' + __app.esc(ai.model) : '') + '</span>';
    }
    if (ai.status === 'error') {
      return '<br><span class="warn">模型补漏失败：' + __app.esc(ai.error || '未知错误') + '</span>';
    }
    return '<br><span class="tpl-ai-off">模型补漏：未调用（' + __app.esc(ai.reason || '未配置模型') + '）</span>';
  }
  function tplFmtTime(ms) {
    try { return new Date(+ms).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return ''; }
  }
  function tplFmtSize(n) {
    n = +n || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  function tplKindData(kind) {
    var ks = (tplState.data && tplState.data.kinds) || [];
    for (var i = 0; i < ks.length; i++) if (ks[i].key === kind) return ks[i];
    return null;
  }
  function tplErrMsg(e) { return String((e && e.message) || e || '未知错误'); }
  var TPL_AI_USE_KEY = 'gbrpt_tpl_ai_use_v1';
  function tplAiUseLoad() {
    try { return localStorage.getItem(TPL_AI_USE_KEY) === '1'; } catch (e) { return false; }
  }
  function tplAiUseSave(on) {
    try { localStorage.setItem(TPL_AI_USE_KEY, on ? '1' : '0'); } catch (e) { }
  }
  function renderExportTplNote() {
    var note = document.getElementById('exportTplNote');
    if (!note) return;
    var ks = (tplState.data && tplState.data.kinds) || [];
    if (!ks.length) { note.hidden = true; note.innerHTML = ''; return; }
    var short = { self: '自评估', shenzhen: '绿建专篇', review: '审查报告' };
    var bits = ks.map(function (k) {
      return __app.esc(k.label || short[k.key] || k.key) + '：' + (k.activeId === 'builtin' ? '内置模板' : __app.esc(k.activeName || '自定义模板'));
    });
    note.hidden = false;
    note.innerHTML = '<b>当前导出模板</b><br>' + bits.join('　·　');
  }
  function loadTplList(keepMessage) {
    var api = window.GBApi && window.GBApi.templates;
    if (!api || !api.list) { tplState.error = '模板管理需在桌面版中使用'; tplState.loading = false; renderTemplateManager(); return; }
    tplState.loading = true; tplState.error = keepMessage || '';
    renderTemplateManager();
    api.list().then(function (r) {
      tplState.loading = false;
      if (!r || !r.ok) { tplState.error = (r && r.error) || '读取模板列表失败'; }
      else tplState.data = r;
      renderTemplateManager();
      renderExportTplNote();
    }).catch(function (e) {
      tplState.loading = false; tplState.error = tplErrMsg(e);
      renderTemplateManager();
    });
  }
  function setTplKind(kind) {
    if (kind !== 'self' && kind !== 'shenzhen' && kind !== 'review' && kind !== 'ai') return;
    tplState.kind = kind;
    tplState.error = '';
    if (kind === 'ai') __app.aiOpenPane();
    renderTemplateManager();
  }
  function openTemplateManager(kind) {
    var root = document.getElementById('tplMg');
    if (!root) return;
    if (!(window.GBApi && window.GBApi.templates)) { __app.toast('识别与模板需在桌面版中使用'); return; }
    if (kind && (kind === 'self' || kind === 'shenzhen' || kind === 'review' || kind === 'ai')) tplState.kind = kind;
    root.hidden = false;
    if (tplState.kind === 'ai') __app.aiOpenPane();
    loadTplList();
  }
  function closeTemplateManager() {
    var root = document.getElementById('tplMg');
    if (root) root.hidden = true;
  }
  function renderTemplateManager() {
    var root = document.getElementById('tplMg');
    if (!root || root.hidden) return;
    var isAI = tplState.kind === 'ai';
    var tabs = root.querySelectorAll('.tpl-tab');
    Array.prototype.forEach.call(tabs, function (t) {
      t.classList.toggle('on', t.getAttribute('data-tpl-kind') === tplState.kind);
    });
    var sumEl = document.getElementById('tplSum');
    var body = document.getElementById('tplBody');
    var aiPane = document.getElementById('aiPane');
    if (body) body.hidden = isAI;
    if (aiPane) aiPane.hidden = !isAI;
    var tipEl = document.getElementById('tplTip');
    if (tipEl) tipEl.textContent = isAI
      ? '模型配置和识别选项保存在本机，API Key 使用系统安全存储。'
      : '上传 .docx 后自动扫描可填位置；启用的模板会用于导出报告。';
    if (isAI) {
      if (sumEl) sumEl.textContent = '模型配置与识别选项';
      return;
    }
    if (!body) return;
    var ks = (tplState.data && tplState.data.kinds) || [];
    if (sumEl) {
      var actNum = ks.filter(function (k) { return k.activeId !== 'builtin'; }).length;
      sumEl.textContent = ks.length ? ('已启用自定义模板 ' + actNum + ' / ' + ks.length + ' 类') : '按报告类型分别设置';
    }
    if (tplState.loading && !tplState.data) {
      body.innerHTML = '<div class="tpl-loading">正在读取模板列表…</div>';
      return;
    }
    if (tplState.error && !tplState.data) {
      body.innerHTML = '<div class="tpl-empty">读取模板列表失败：' + __app.esc(tplState.error) +
        ' <button class="btn sm ghost" type="button" data-tpl-act="reload">重试</button></div>';
      return;
    }
    var kd = tplKindData(tplState.kind);
    if (!kd) { body.innerHTML = '<div class="tpl-empty">没有模板信息</div>'; return; }
    var list = kd.templates || [];
    var active = list.filter(function (x) { return x.active; })[0] || list[0] || { id: 'builtin', name: '内置模板', builtin: true };
    var html = '';
    html += '<div class="tpl-cur"><div class="tpl-cur-main"><b>当前导出模板：' + __app.esc(active.name || '内置模板') + '</b>' +
      '<small>' + (active.builtin ? '使用软件内置模板和原有专用导出引擎，版式保持原样。' :
        ('自定义模板 · ' + (active.createdAt ? '上传于 ' + __app.esc(tplFmtTime(active.createdAt)) : '已上传') +
          (active.size ? ' · ' + __app.esc(tplFmtSize(active.size)) : '') + '。导出时按自动识别结果填表，固定文字和格式保持模板原样。')) +
      '</small></div>' +
      (active.builtin ? '' : '<button class="btn sm ghost" type="button" data-tpl-act="use-builtin">恢复内置</button>') +
      '</div>';
    var aiCfgNow = null;
    try { aiCfgNow = __app.aiCfgLoad(); } catch (e0) { aiCfgNow = null; }
    var aiReadyNow = tplAiConfigured(aiCfgNow);
    var aiUseNow = tplAiUseLoad();
    html += '<div class="tpl-upload-box">' +
      '<div class="tpl-upload-row">' +
      '<button class="btn sm primary" type="button" data-tpl-act="upload"' + (tplState.busy ? ' disabled' : '') + '>' +
      (tplState.busy ? '正在识别模板…' : '上传新模板（.docx）') + '</button>' +
      '<span class="tpl-upload-tip">' + __app.esc(kd.label) + '单独使用自己的模板；上传后自动扫描表单字段、条文表和占位符并设为当前使用。</span>' +
      '</div>' +
      '<div class="tpl-ai-toggle">' +
      '<label class="tpl-ai-switch"><input type="checkbox" id="tplAiUse"' +
      (aiReadyNow && aiUseNow ? ' checked' : '') + (aiReadyNow ? '' : ' disabled') + '>' +
      '<span>上传模板时使用大模型补漏</span></label>' +
      (aiReadyNow
        ? '<span class="tpl-ai-cur">当前模型：' + __app.esc((aiCfgNow && aiCfgNow.model) || '') + '</span>'
        : '<span class="tpl-ai-cur off">未配置模型</span><button class="btn sm ghost" type="button" data-tpl-act="open-ai">去配置</button>') +
      '</div>' +
      '<div class="tpl-ai-hint" id="tplAiHint"' + (aiReadyNow && aiUseNow ? '' : ' hidden') + '>' +
      '开启后，上传模板会把模板的<b>段落文字和表格结构</b>发送给当前模型做补漏；<b>不发送模板原文件和图片</b>。关闭时只使用本地规则；卡片上的“模型补漏”按钮仍需手动点击才会调用。' +
      '</div></div>';
    if (tplState.error) html += '<div class="tpl-empty">' + __app.esc(tplState.error) + '</div>';
    html += '<div class="tpl-list">';
    list.forEach(function (t) {
      var isCur = t.id === active.id;
      var a = t.analysis || {}, s = a.summary || {};
      html += '<div class="tpl-card' + (isCur ? ' on' : '') + '" data-tpl-id="' + __app.esc(t.id) + '">';
      html += '<div class="tpl-card-hd"><b>' + __app.esc(t.name || '模板') + '</b>' +
        (t.builtin ? '<span class="tpl-badge builtin">内置</span>' : '') +
        (isCur ? '<span class="tpl-badge cur">当前使用</span>' : '') + '</div>';
      if (t.builtin) {
        html += '<div class="tpl-card-meta">软件自带的原版报告模板，继续使用现有专用引擎填充，已通过全量回归。</div>';
      } else {
        var meta = [];
        if (t.createdAt) meta.push('上传 ' + tplFmtTime(t.createdAt));
        if (t.size) meta.push(tplFmtSize(t.size));
        if (t.originalName && t.originalName !== t.name + '.docx') meta.push('原文件：' + t.originalName);
        html += '<div class="tpl-card-meta">' + __app.esc(meta.join(' · ')) + '</div>';
        var sumLine = '<b>识别结果：</b>占位符 ' + (s.placeholders || 0) + ' 个（支持 ' + (s.supportedPlaceholders || 0) + '）' +
          ' · 常见字段 ' + (s.fields || 0) + ' 项 · 条文表 ' + (s.clauseTables || 0) + ' 张' +
          ((s.clauseRows || 0) ? '（' + s.clauseRows + ' 行）' : '');
        html += '<div class="tpl-analysis">' + sumLine + tplAiLine(t);
        if (a.unsupported && a.unsupported.length) {
          html += '<br><span class="warn">模板结构：含' + a.unsupported.map(__app.esc).join('、') + '，暂不能安全填充，导出前会拦截。</span>';
        }
        if (!a.usable && !(t.ai && t.ai.status === 'ok' && ((t.ai.fields || 0) + (t.ai.tables || 0) > 0))) {
          html += '<br><span class="warn">未识别到可自动填写的位置。可在模板里加入 {{项目名称}} 等占位符，或使用带「条文号 / 得分 / 结论」表头的条文表格，再重新上传。</span>';
        } else {
          if (a.placeholders && a.placeholders.length) {
            html += '<br>占位符：' + a.placeholders.map(function (p) {
              return '<code>' + __app.esc('{{' + p.token + '}}') + '</code>' + (p.supported ? '' : ' <span class="warn">未支持</span>');
            }).join(' ');
          }
          if (a.fields && a.fields.length) {
            html += '<br>识别字段：' + a.fields.slice(0, 12).map(function (f) { return __app.esc(f.label); }).join('、') +
              (a.fields.length > 12 ? ' 等' : '');
          }
        }
        html += '</div>';
      }
      html += '<div class="tpl-card-acts">';
      if (!isCur) html += '<button class="btn sm primary" type="button" data-tpl-act="activate" data-id="' + __app.esc(t.id) + '"' + (tplState.busy ? ' disabled' : '') + '>设为当前</button>';
      if (!t.builtin) {
        var aiOk = !!(t.ai && t.ai.status === 'ok');
        html += '<button class="btn sm ghost" type="button" data-tpl-act="remap" data-id="' + __app.esc(t.id) + '" title="调用模型补充识别模板填写位置（发送段落文字和表格结构，不发送原文件）"' + (tplState.busy ? ' disabled' : '') + '>' +
          (tplState.busy && tplState.busyId === t.id ? '正在补漏…' : (aiOk ? '重新补漏' : '模型补漏')) + '</button>';
        html += '<button class="btn sm ghost" type="button" data-tpl-act="remove" data-id="' + __app.esc(t.id) + '"' + (tplState.busy ? ' disabled' : '') + '>删除</button>';
      }
      html += '</div></div>';
    });
    html += '</div>';
    var help = (tplState.data && tplState.data.help) || {};
    html += '<div class="tpl-help"><h5>新模板支持填写的位置</h5>';
    if (help.placeholders && help.placeholders.length) {
      html += '<div>占位符写法（模板任意段落或单元格里写均可）：</div><ul>' + help.placeholders.map(function (p) {
        return '<li><code>' + __app.esc(p.token) + '</code> ' + __app.esc(p.desc || '') + '</li>';
      }).join('') + '</ul>';
    }
    if (help.autoRules && help.autoRules.length) {
      html += '<ul>' + help.autoRules.map(function (x) { return '<li>' + __app.esc(x) + '</li>'; }).join('') + '</ul>';
    }
    html += '<div style="margin-top:5px;color:var(--ink-3)">仅支持 .docx（.doc 请先在 Word 里另存为 .docx）；扫描件 / 图片模板不支持；暂不支持把自定义模板导出的报告反向导入为历史报告。</div></div>';
    body.innerHTML = html;
  }
  function handleTplAction(act, id) {
    var api = window.GBApi && window.GBApi.templates;
    if (!api) return;
    var kind = tplState.kind;
    if (act === 'reload') { loadTplList(); return; }
    if (act === 'upload') {
      if (tplState.busy) return;
      var upCfg = null;
      try { upCfg = __app.aiCfgLoad(); } catch (e1) { upCfg = null; }
      var doUpload = function (useAI) {
        tplState.busy = true; tplState.busyId = ''; tplState.error = ''; renderTemplateManager();
        api.upload(kind, upCfg, useAI ? 'model' : 'local').then(function (r) {
          if (!r || r.canceled) { tplState.busy = false; renderTemplateManager(); return; }
          if (!r.ok) { tplState.busy = false; tplState.error = '上传失败：' + ((r && r.error) || '未知错误'); renderTemplateManager(); return; }
          var t = r.template || {};
          return api.setActive(kind, t.id).then(function (ar) {
            tplState.busy = false;
            if (ar && ar.ok) {
              if (ar.templateList) {
                var kd = tplKindData(kind);
                if (kd) {
                  kd.templates = ar.templateList;
                  kd.activeId = (ar.active && ar.active.id) || t.id;
                  kd.activeName = (ar.active && ar.active.name) || t.name;
                }
              }
              var s = (t.analysis && t.analysis.summary) || {};
              var un = (t.analysis && t.analysis.unsupported) || [];
              var aiNote = '';
              if (r.ai && r.ai.status === 'ok') aiNote = '；模型补漏：字段 ' + (r.ai.fields || 0) + ' / 条文表 ' + (r.ai.tables || 0);
              else if (r.ai && r.ai.status === 'error') aiNote = '；模型补漏失败：' + String(r.ai.error || '').slice(0, 60);
              __app.toast((r.existed ? '模板已存在，已设为当前使用：' : '模板已上传并设为当前使用：') + (t.name || '') +
                '（占位符 ' + (s.placeholders || 0) + ' · 字段 ' + (s.fields || 0) + ' · 条文表 ' + (s.clauseTables || 0) + '）' +
                (un.length ? '；注意：模板含' + un.join('、') + '，暂不能安全填充' : '') + aiNote);
              loadTplList();
            } else {
              loadTplList('模板已上传，但设为当前失败：' + ((ar && ar.error) || '未知错误'));
            }
            renderExportTplNote();
          });
        }).catch(function (e) {
          tplState.busy = false; tplState.error = '上传失败：' + tplErrMsg(e); renderTemplateManager();
        });
      };
      var useAI = tplAiConfigured(upCfg) && tplAiUseLoad();
      doUpload(useAI);
      return;
    }
    if (act === 'open-ai') {
      setTplKind('ai');
      return;
    }
    if (act === 'remap') {
      if (tplState.busy) return;
      var mapCfg = null;
      try { mapCfg = __app.aiCfgLoad(); } catch (e2) { mapCfg = null; }
      if (!tplAiConfigured(mapCfg)) {
        __app.toast('请先在「智能识别」中配置模型并保存，再点“模型补漏”');
        setTplKind('ai');
        return;
      }
      tplState.busy = true; tplState.busyId = id; tplState.error = ''; renderTemplateManager();
      api.remap(kind, id, mapCfg, 'model').then(function (r) {
        tplState.busy = false; tplState.busyId = '';
        if (!r || !r.ok) {
          var msg = (r && r.error) || '模型补漏失败';
          tplState.error = msg;
          renderTemplateManager();
          __app.toast(msg);
          return;
        }
        if (r.templateList) {
          var kd = tplKindData(kind);
          if (kd) {
            kd.templates = r.templateList;
            var actItem = r.templateList.filter(function (x) { return x.active; })[0];
            if (actItem) { kd.activeId = actItem.id; kd.activeName = actItem.name; }
          }
        }
        var ai = r.ai || {};
        __app.toast('模型补漏完成：新增字段 ' + (ai.fields || 0) + ' 个、条文表 ' + (ai.tables || 0) + ' 张');
        loadTplList();
      }).catch(function (e) {
        tplState.busy = false; tplState.busyId = '';
        tplState.error = '模型补漏失败：' + tplErrMsg(e); renderTemplateManager();
        __app.toast(tplState.error);
      });
      return;
    }
    if (act === 'use-builtin') {
      api.setActive(kind, 'builtin').then(function (r) {
        if (!r || !r.ok) { __app.toast('操作失败：' + ((r && r.error) || '未知错误')); return; }
        __app.toast('已恢复使用内置模板');
        loadTplList();
      }).catch(function (e) { __app.toast('操作失败：' + tplErrMsg(e)); });
      return;
    }
    if (act === 'activate') {
      api.setActive(kind, id).then(function (r) {
        if (!r || !r.ok) { __app.toast('设置失败：' + ((r && r.error) || '未知错误')); return; }
        __app.toast('已设为当前导出模板：' + ((r.active && r.active.name) || ''));
        loadTplList();
      }).catch(function (e) { __app.toast('设置失败：' + tplErrMsg(e)); });
      return;
    }
    if (act === 'remove') {
      if (!confirm('删除这个自定义模板？删除后不可恢复，内置模板不受影响。')) return;
      api.remove(kind, id).then(function (r) {
        if (!r || !r.ok) { __app.toast('删除失败：' + ((r && r.error) || '未知错误')); return; }
        __app.toast(r.activeReset ? '模板已删除，已回退使用内置模板' : '模板已删除');
        loadTplList();
      }).catch(function (e) { __app.toast('删除失败：' + tplErrMsg(e)); });
    }
  }
  (function bindTemplateUI() {
    var root = document.getElementById('tplMg');
    if (!root) return;
    var btn = document.getElementById('btnTemplate');
    if (btn) btn.addEventListener('click', function () { openTemplateManager('ai'); });
    var x = document.getElementById('tplX'), ok = document.getElementById('tplOk');
    if (x) x.addEventListener('click', closeTemplateManager);
    if (ok) ok.addEventListener('click', closeTemplateManager);
    root.addEventListener('click', function (e) { if (e.target === root) closeTemplateManager(); });
    var tabs = document.getElementById('tplTabs');
    if (tabs) tabs.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-tpl-kind]');
      if (!t) return;
      setTplKind(t.getAttribute('data-tpl-kind'));
    });
    var body = document.getElementById('tplBody');
    if (body) body.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.id === 'tplAiUse') {
        tplAiUseSave(!!t.checked);
        var hint = document.getElementById('tplAiHint');
        if (hint) hint.hidden = !t.checked;
      }
    });
    if (body) body.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-tpl-act]');
      if (!b || b.disabled) return;
      handleTplAction(b.getAttribute('data-tpl-act'), b.getAttribute('data-id') || '');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!root.hidden) { e.preventDefault(); closeTemplateManager(); }
    });
    if (window.GBApi && window.GBApi.templates && window.GBApi.templates.list) {
      window.GBApi.templates.list().then(function (r) {
        if (r && r.ok) { tplState.data = r; renderExportTplNote(); }
      }).catch(function () { });
    }
  })();

  function openHelp() {
    var root = document.getElementById('help');
    if (!root) return;
    root.hidden = false;
    loadHelpBackups();
  }
  function closeHelp() {
    var root = document.getElementById('help');
    if (!root || root.hidden) return;
    root.hidden = true;
    try { localStorage.setItem(HELP_SEEN_KEY, '1'); } catch (e) { }
    try { if (window.GBPrefs && window.GBPrefs.set) window.GBPrefs.set('helpSeen', true); } catch (eS) { }
  }
  (function bindHelpUI() {
    var root = document.getElementById('help');
    if (!root) return;
    var btnHelp = document.getElementById('btnHelp');
    if (btnHelp) btnHelp.addEventListener('click', openHelp);
    var x = document.getElementById('helpX'), ok = document.getElementById('helpOk');
    if (x) x.addEventListener('click', closeHelp);
    if (ok) ok.addEventListener('click', closeHelp);
    root.addEventListener('click', function (e) { if (e.target === root) closeHelp(); });
    var rf = document.getElementById('helpBakRefresh');
    if (rf) rf.addEventListener('click', loadHelpBackups);
    var list = document.getElementById('helpBakList');
    if (list) list.addEventListener('click', function (e) {
      var dfBtn = e.target.closest && e.target.closest('[data-bak-diff]');
      if (dfBtn) {
        if (!dfBtn.disabled) compareBackup50378(dfBtn.getAttribute('data-bak-diff'), dfBtn);
        return;
      }
      var dirBtn = e.target.closest && e.target.closest('[data-bak-dir]');
      if (dirBtn) {
        if (!(window.GBApi && window.GBApi.openBackupDir)) { __app.toast('打开文件夹需在桌面版中使用'); return; }
        window.GBApi.openBackupDir(dirBtn.getAttribute('data-bak-dir')).then(function (r) {
          if (!r || !r.ok) __app.toast('打开文件夹失败：' + ((r && r.error) || '未知错误'));
        }).catch(function (err) {
          __app.toast('打开文件夹失败：' + String((err && err.message) || err));
        });
        return;
      }
      var btn = e.target.closest && e.target.closest('[data-bak]');
      if (!btn || btn.disabled) return;
      if (!(window.GBApi && window.GBApi.restoreBackup)) { __app.toast('恢复备份需在桌面版中使用'); return; }
      var id = btn.getAttribute('data-bak');
      var openPaths = [];
      __app.DOCS.forEach(function (d) { if (d && d.S && d.S.file) openPaths.push(d.S.file); });
      btn.disabled = true;
      var oldTxt = btn.textContent;
      btn.textContent = '恢复中…';
      window.GBApi.restoreBackup({ id: id, openPaths: openPaths }).then(function (r) {
        if (!r || !r.ok) {
          btn.disabled = false; btn.textContent = oldTxt;
          if (r && r.canceled) return;
          __app.toast('恢复备份失败：' + ((r && r.error) || '未知错误'));
          return;
        }
        if (r.routed) {
          closeHelp();
          __app.toast('备份属于其他规范，已恢复到对应规范窗口：' + __app.baseName(r.path || ''));
          return;
        }
        closeHelp();
        try { __app.openInto(r.content, r.path || '', __app.baseName(r.path || '') || ''); }
        catch (err) { __app.toast('恢复的副本已保存到 ' + (r.path || '') + '，但打开失败：' + String((err && err.message) || err)); }
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = oldTxt;
        __app.toast('恢复备份失败：' + String((err && err.message) || err));
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        if (window.GBBackupDiff && window.GBBackupDiff.isOpen && window.GBBackupDiff.isOpen()) return;
        e.preventDefault(); closeHelp();
      }
    });
  })();
  if (__app.GB_TEST_HOOKS && window.__gbTest) {
    window.__gbTest.openHelp = openHelp;
    window.__gbTest.closeHelp = closeHelp;
    window.__gbTest.loadHelpBackups = loadHelpBackups;
    window.__gbTest.compareBackup50378 = compareBackup50378;
    window.__gbTest.buildSnapshot50378 = buildSnapshot50378;
    window.__gbTest.openTemplateManager = openTemplateManager;
    window.__gbTest.closeTemplateManager = closeTemplateManager;
    window.__gbTest.tplState = tplState;
    window.__gbTest.selfSemantic = __app.selfSemanticData;
    window.__gbTest.szSemantic = function () { var d = __app.szBuildShenzhenData(); return __app.szSemanticData(d); };
    window.__gbTest.rvSemantic = __app.rvSemanticData;
    window.__gbTest.theme = __app.themeRead;
    window.__gbTest.toggleTheme = __app.themeToggle;
    window.__gbTest.aiCfgLoad = __app.aiCfgLoad;
    window.__gbTest.aiCfgSave = __app.aiCfgSave;
    window.__gbTest.helpSeen = helpSeenGet;
    window.__gbTest.openImportPreview = __app.openImportPreview;
  }

  function importPreviewVisible() {
    var root = document.getElementById('impPreview');
    return !!(root && !root.hidden);
  }
  if (window.GBApi && window.GBApi.onMenu) {
    window.GBApi.onMenu(function (k) {
      if (window.GBModal && window.GBModal.anyOpen()) {
        if ((k === 'new' || k === 'open' || k === 'importReport') && importPreviewVisible()) {
          __app.toast('请先确认或取消导入预览');
        }
        return;
      }
      if (k === 'new') __app.fileNew();
      else if (k === 'open') __app.fileOpen();
      else if (k === 'save') __app.fileSave(false);
      else if (k === 'saveAs') __app.fileSave(true);
      else if (k === 'importReport') __app.importReport();
      else if (k === 'report') __app.setExportMenu(true);
      else if (k === 'help') openHelp();
      else if (k === 'update' && window.__openUpdate) window.__openUpdate();
    });
  }

  try {
    var last = __app.SHARED_TEMP ? '' : localStorage.getItem(__app.LAST_KEY);
    /* 标签恢复过就不再按旧路径覆盖，避免把 A 的文件名扣到 B 上 */
    var hasDocs = false, hasLegacy = false;
    try { hasDocs = !__app.SHARED_TEMP && !!localStorage.getItem(__app.KEY_DOCS); } catch (e2) { }
    /* 只给旧版单文档存档补路径；临时空白窗口（?fresh=1）和已升级到 v2 存档的窗口都不能继承上次路径 */
    try { hasLegacy = !__app.SHARED_TEMP && !__app.FRESH && !!localStorage.getItem(__app.KEY); } catch (e3) { }
    if (last && !__app.FRESH && !hasDocs && !__app.S.file && hasLegacy) __app.S.file = last;
  } catch (e) { }
  __app.updateTitle();

  /* ================= 搜索：事件绑定 ================= */
  (function bindSearch() {
    var el = document.getElementById('srch');
    if (!el) return;
    var inp = document.getElementById('srchInput');
    var list = document.getElementById('srchList');
    var bOpen = document.getElementById('btnSearch');
    if (bOpen) bOpen.addEventListener('click', __app.openSearch);
    document.getElementById('srchClose').addEventListener('click', __app.closeSearch);
    el.addEventListener('mousedown', function (e) { if (e.target === el) __app.closeSearch(); });
    var t = null;
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(__app.runSearch, 90); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); __app.moveActive(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); __app.moveActive(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); __app.openHit(__app.SEARCH_STATE.active < 0 ? 0 : __app.SEARCH_STATE.active); }
      else if (e.key === 'Escape') { e.preventDefault(); __app.closeSearch(); }
    });
    list.addEventListener('click', function (e) {
      var a = e.target.closest('.sr-i');
      if (a) __app.openHit(+a.getAttribute('data-i'));
    });
    list.addEventListener('mousemove', function (e) {
      var a = e.target.closest('.sr-i');
      if (!a) return;
      var i = +a.getAttribute('data-i');
      if (i === __app.SEARCH_STATE.active) return;
      __app.SEARCH_STATE.active = i;
      [].slice.call(list.querySelectorAll('.sr-i')).forEach(function (x, k) { x.classList.toggle('on', k === i); });
    });
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'f') {
        var srch = document.getElementById('srch');
        if (srch && !srch.hidden) {
          e.preventDefault();
          var inp2 = document.getElementById('srchInput');
          if (inp2) { try { inp2.focus(); inp2.select(); } catch (eF) { } }
          return;
        }
        if (window.GBModal && window.GBModal.anyOpen()) { e.preventDefault(); return; }
        e.preventDefault(); __app.openSearch();
      }
    });
  })();

  /* ===== 顶栏高度 → 指标导航吸顶位置 ===== */
  /* 窄窗口时顶栏会换行变高，导航吸顶位置要跟着，否则会被顶栏盖住（看起来像没固定） */
  function syncNavTop() {
    var tb = document.querySelector('.topbar');
    if (!tb) return;
    var h = Math.round(tb.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--tb-h', h + 'px');
    var nav = document.querySelector('.nav');
    var nh = nav ? Math.round(nav.getBoundingClientRect().height) : 52;
    if (h > 0) document.documentElement.style.setProperty('--sticky-top', Math.max(0, h + nh - 2) + 'px');
  }
  function bindStickyHeader() {
    syncNavTop();
    var nv = document.getElementById('nav');
    var tb = document.querySelector('.topbar');
    var syncRaf = 0;
    function schedSync() {
      if (syncRaf) return;
      syncRaf = requestAnimationFrame(function () { syncRaf = 0; syncNavTop(); });
    }
    window.addEventListener('resize', schedSync);
    if (window.ResizeObserver && tb) {
      try { new ResizeObserver(schedSync).observe(tb); } catch (e) { }
    }
    var stickyRaf = 0;
    window.addEventListener('scroll', function () {
      if (!nv || !tb || stickyRaf) return;
      stickyRaf = requestAnimationFrame(function () {
        stickyRaf = 0;
        var tbTop = tb.getBoundingClientRect().bottom;
        nv.classList.toggle('stuck', nv.getBoundingClientRect().top <= tbTop + 1 && window.scrollY > 0);
      });
    }, { passive: true });
    setTimeout(syncNavTop, 60);
    setTimeout(syncNavTop, 400);
    setTimeout(syncNavTop, 1200);
  }
    return {
      HELP_SEEN_KEY: HELP_SEEN_KEY, helpSeenGet: helpSeenGet, helpFmtTime: helpFmtTime, helpFmtSize: helpFmtSize, loadHelpBackups: loadHelpBackups, tplState: tplState,
      tplAiConfigured: tplAiConfigured, tplAiLine: tplAiLine, tplFmtTime: tplFmtTime, tplFmtSize: tplFmtSize, tplKindData: tplKindData, tplErrMsg: tplErrMsg,
      TPL_AI_USE_KEY: TPL_AI_USE_KEY, tplAiUseLoad: tplAiUseLoad, tplAiUseSave: tplAiUseSave, renderExportTplNote: renderExportTplNote, loadTplList: loadTplList, setTplKind: setTplKind,
      openTemplateManager: openTemplateManager, closeTemplateManager: closeTemplateManager, renderTemplateManager: renderTemplateManager, handleTplAction: handleTplAction, openHelp: openHelp, closeHelp: closeHelp,
      importPreviewVisible: importPreviewVisible, last: last, hasDocs: hasDocs, hasLegacy: hasLegacy, syncNavTop: syncNavTop, bindStickyHeader: bindStickyHeader
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
