/* 绿色建筑自评估报告生成系统 v1.0
   GB/T 50378-2019（2024年版）· 预评价
   纯前端 · 本机自动存档（主进程 autosave.json / localStorage）· 四级页面 */
(function () {
  'use strict';

  var D = window.GB_DATA;
  var STD_ID = (window.GBWindowContext && window.GBWindowContext.stdId) || window.GB_STD_ID || 'gb50378-2024';
  var STD_MANIFEST = (window.GBWindowContext && window.GBWindowContext.standard) || window.GB_STD_MANIFEST || {};
  var STD_DEFAULT = STD_ID === 'gb50378-2024';
  var STD_SHORT = STD_MANIFEST.shortName || (STD_DEFAULT ? 'GB/T 50378' : STD_ID);
  /* 报告数据 localStorage 键按 stdId 隔离；50378 保留原键兼容老数据 */
  function stdKey(k) { return STD_DEFAULT ? k : (k + '__' + STD_ID); }
  var KEY = STD_DEFAULT ? 'gbrpt_gb50378_2024_v1' : ('gbrpt_legacy_v1__' + STD_ID);
  var LAST_KEY = stdKey('gbrpt_last');
  /* 主进程再次启动时开的「全新窗口」：带 ?fresh=1。
     这类窗口一律不读、也不写本机存档（localStorage 是 file:// 共享的），
     关掉即丢弃，绝不会把已有窗口的数据顶掉。 */
  var FRESH = /[?&]fresh=1(&|$)/.test(location.search || '');
  /* 从其他规范持久窗切到已有持久窗的规范：本窗仍在默认 session，但没有该规范存档归属。
     只用本窗口内存，绝不读写同规范共用的 localStorage，避免把别的窗口草稿顶掉。 */
  var SHARED_TEMP = !!(window.GBApi && window.GBWindowContext && window.GBWindowContext.persist === false && window.GBWindowContext.defaultSession === true);
  /* 回归测试钩子只在测试入口（?__test=1）下暴露；生产页面不挂 window.__gb* 调试接口 */
  var GB_TEST_HOOKS = /[?&]__test=1(&|$)/.test(location.search || '');
  var CH = D.chapters, CS = D.clauses;
  var BY = {}, ORDER = [], CHMAP = {};
  CS.forEach(function (c) { BY[c.id] = c; ORDER.push(c.id); });
  CH.forEach(function (c) { CHMAP[c.code] = c; });
  function patchData() {
    var c1 = BY['7.2.15'];
    if (c1 && c1.st && c1.st.more && c1.st.more[0]) {
      c1.st.bt = 'r'; c1.st.btLabel = '混凝土结构'; c1.st.noBtFilter = 1;
      c1.st.more[0].bt = 'p'; c1.st.more[0].btLabel = '钢结构'; c1.st.more[0].noBtFilter = 1;
      /* 模板第三张表「混合结构」：混凝土结构部分 / 钢结构部分 / 合计（取平均值），locs 7277~7290 */
      if (!c1.st.more[1]) {
        c1.st.more[1] = {
          title: '混合结构', btLabel: '混合结构', noBtFilter: 1, noTotal: 1, full: 10,
          h: [
            { v: '评价内容', s: 2, loc: 7277 },
            { v: '评价分值（分）', s: 1, loc: 7278 },
            { v: '自评得分（分）', s: 1, loc: 7279 }
          ],
          r: [
            [{ v: '1', s: 1, loc: 7280 }, { v: '混凝土结构部分', s: 1, loc: 7281 }, { v: '10', s: 1, loc: 7282 }, { v: '', s: 1, loc: 7283 }],
            [{ v: '2', s: 1, loc: 7284 }, { v: '钢结构部分', s: 1, loc: 7285 }, { v: '10', s: 1, loc: 7286 }, { v: '', s: 1, loc: 7287 }],
            [{ v: '合计（取平均值）', s: 2, loc: 7288 }, { v: '10', s: 1, loc: 7289 }, { v: '', s: 1, loc: 7290 }]
          ]
        };
      }
    }
    /* 7.2.4「供暖空调全年计算负荷」表：模板单位写成 kW，实测数据取自计算书的能耗指标 kWh/㎡ */
    var c724 = BY['7.2.4'];
    if (c724 && c724.ev && c724.ev[3] && c724.ev[3].r) {
      c724.ev[3].r.forEach(function (row) {
        if (row && row[1] && String(row[1].v || '').trim() === 'kW') row[1].v = 'kWh/㎡';
      });
    }
  }

  patchData();

  /* 7.2.15 结构类型勾选：新版存在 bt715_0/1/2；旧版模板的勾选框曾存在
     mc0_0 / mc8_0 / mc13_0，旧项目回显和导出必须与界面读同一份状态。 */
  var T715_LEGACY = ['mc0_0', 'mc8_0', 'mc13_0'];
  function t715On(ev, k) {
    var e = ev || {}, i = +k || 0;
    if (Object.prototype.hasOwnProperty.call(e, 'bt715_' + i)) return !!e['bt715_' + i];
    return !!e[T715_LEGACY[i]];
  }
  function t715Migrate(ev) {
    if (!ev) return;
    for (var k = 0; k < T715_LEGACY.length; k++) {
      var nk = 'bt715_' + k, ok = T715_LEGACY[k];
      if (!Object.prototype.hasOwnProperty.call(ev, nk) && Object.prototype.hasOwnProperty.call(ev, ok)) {
        ev[nk] = !!ev[ok];
      }
      delete ev[ok];
    }
  }

  var view = document.getElementById('view');
  var saveTag = document.getElementById('saveTag');
  var toastEl = document.getElementById('toast');

  /* ================= 夜间模式（仅界面主题，不写入 .gbr） ================= */
  var THEME_KEY = 'gbrpt_theme';
  function themeRead() {
    try {
      var tv = localStorage.getItem(THEME_KEY);
      if (tv === 'dark' || tv === 'light') return tv;
    } catch (e) { }
    try {
      var sv = (window.GBPrefs && window.GBPrefs.get) ? window.GBPrefs.get('theme') : null;
      if (sv === 'dark' || sv === 'light') return sv;
    } catch (e2) { }
    return 'light';
  }
  function themeApply(t, persist) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    if (persist) {
      try { localStorage.setItem(THEME_KEY, t); } catch (e) { }
      try { if (window.GBPrefs && window.GBPrefs.set) window.GBPrefs.set('theme', t); } catch (eS) { }
    }
    var b = document.getElementById('btnTheme');
    if (b) {
      var dark = t === 'dark';
      b.textContent = dark ? '☀' : '🌙';
      var tip = dark ? '切换到日间模式' : '切换到夜间模式';
      b.title = tip;
      b.setAttribute('aria-label', tip);
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }
    return t;
  }
  function themeToggle() {
    var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    return themeApply(cur === 'dark' ? 'light' : 'dark', true);
  }
  themeApply(themeRead(), false);
  (function bindTheme() {
    var b = document.getElementById('btnTheme');
    if (b) b.addEventListener('click', function () { themeToggle(); });
    /* 多规范持久窗口共享同一个 default 分区：另一个窗口切换夜间模式时同步当前窗口 */
    window.addEventListener('storage', function (e) {
      if (e && e.key === THEME_KEY && e.newValue !== e.oldValue) themeApply(themeRead(), false);
    });
    /* 独立临时分区窗口通过主进程共享偏好同步主题与已打开的智能识别面板 */
    window.addEventListener('gb-prefs-changed', function (e) {
      var d = (e && e.detail) || {};
      if (Object.prototype.hasOwnProperty.call(d, 'theme')) themeApply(themeRead(), false);
      if (Object.prototype.hasOwnProperty.call(d, 'aiCfg') && aiPanelInited) {
        try { if (aiPanelCfgDiffers(d.aiCfg)) aiLoadFields(); } catch (eAiSync) { }
      }
    });
  })();

  /* ================= state ================= */
  /* 深圳绿色专篇（设计阶段）项目概况 / 基本规定补充字段，存 S.project.sz */
  var SZ_KEYS = ['addr', 'status', 'invest', 'greenTarget', 'landArea', 'areaTotal', 'areaAbove', 'areaBelow',
    'floorsAbove', 'floorsBelow', 'height', 'depth',
    'decoPub', 'decoRes', 'envelopeImprove', 'loadReduce', 'wallAir', 'slabAir', 'slabImpact',
    'pollutantReduce', 'airTight', 'carbon', 'greenMat', 'energyIdx', 'waterGrade', 'dailyWater'];
  var RV_KEYS = ['designUnit', 'consultUnit', 'reviewUnit', 'star'];
  /* 手填自由文本单字段上限：比导入单元格的 4000 字宽松，正常条文/说明长文不受影响；
     仅防误贴大段文本把 .gbr 和自动存档撑爆，界面输入与落盘体检共用这个阈值。 */
  var FREE_TEXT_MAX = 50000;
  function clipFreeText(v) {
    var s = String(v == null ? '' : v);
    return s.length > FREE_TEXT_MAX ? s.slice(0, FREE_TEXT_MAX) : s;
  }
  var S = sanitizeState(load() || { project: {}, c: {} });

  /* ---- 单窗口多文档：每份报告一个标签，同一窗口内切换 ---- */
  var KEY_DOCS = stdKey('gbrpt_docs_v1');
  /* 桌面主窗口：主进程按标签拆文件存档，不受 localStorage 5MB 配额限制（启动成功后置 enabled）
     localOnly：副窗口/临时窗口没有主进程存档，只用本窗口内存，关闭即丢（不再写 localStorage） */
  var AUTO = { enabled: false, clearedLocal: false, localOnly: SHARED_TEMP, saving: false, retrying: false, saveSeq: 0, saveErr: '', settled: [] };
  /* 切换规范前检查未保存改动：由关闭确认弹层统一接管，切规范入口在 bindClosePrompt 之前绑定，运行时调用 */
  var beforeSwitchGuard = null;
  /* 启动恢复期间先接住主进程事件/关窗确认，等 restoreDocs 与首次渲染完成后再执行，避免恢复步骤把新标签或打开的文件覆盖掉 */
  var appBootReady = false, appBootQueue = [], pendingAskCloseInfo = null, flushAskCloseReady = null;
  function whenAppReady(fn) {
    if (appBootReady) { try { fn(); } catch (e) { } return; }
    appBootQueue.push(fn);
  }
  function flushAppBootQueue() {
    appBootReady = true;
    var q = appBootQueue.splice(0);
    for (var qi = 0; qi < q.length; qi++) { try { q[qi](); } catch (eq) { } }
    if (pendingAskCloseInfo !== null && flushAskCloseReady) flushAskCloseReady();
  }
  var docIdSeq = 0;
  function newDocId() {
    docIdSeq++;
    return 'd' + Date.now().toString(36) + '_' + docIdSeq.toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }
  /* 标签对象的统一构造：缓存当前正文 JSON 与内容签名，未改动标签不重复序列化 */
  function newDocEntry(st, sig, hash, scroll, id, body, forcedDirty) {
    var d = {
      id: id || newDocId(), S: st, sig: sig || '',
      /* 恢复自清单缺失/损坏的自动存档时，签名可能丢失但正文仍在：必须保留 forcedDirty，
         直到用户明确保存/重新载入/放弃，不能因为空签名被当成“已保存”而静默丢弃。
         正常新建/打开/保存过的文档该字段为 false。 */
      forcedDirty: !!forcedDirty,
      hash: (typeof hash === 'string' && /^#\//.test(hash)) ? hash : '#/',
      scroll: (+scroll || 0),
      _body: (typeof body === 'string') ? body : null,
      _syncedBody: (typeof body === 'string') ? body : null,
      _bodyDirty: (typeof body === 'string') ? false : true,
      _curSig: null, _sigDirty: true
    };
    return d;
  }
  var DOCS = [newDocEntry(S, '', '#/', 0)];
  var ACTIVE = 0;
  var forgetView = false;   /* 关窗选“不保存”时，下次启动回总览，不恢复当前页 */

  /* 数据体检：把结构不对的字段修正成可用形态。
     坏文件 / 老版本残留 / 手工改过的 .gbr 都可能让 S.c 变成数字、某个 st 变成字符串，
     一旦进到 cs() / normScores() 就会抛错，进而把坏数据写回本机、下次启动白屏。
     所以任何「从外部来」的状态（localStorage、.gbr、导入的 JSON）都先过这一道。 */
  function sanitizeState(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) x = {};
    ['project', 'tech', 'scene'].forEach(function (k) {
      if (x[k] != null && (typeof x[k] !== 'object' || Array.isArray(x[k]))) x[k] = {};
    });
    if (!x.project) x.project = {};
    /* 建筑类型不再自动补成“住宅建筑”：未选择时保持为空，
       首页下拉显示“— 请选择 —”，导出前检查会提醒用户明确选择。 */
    /* 项目字段在导出文件名、页面输入框里都按字符串用；旧文件/手改文件可能存成数字或对象，
       不先收口会在导出时抛 “replace is not a function”。 */
    ['name', 'builder', 'partners', 'reviewUnit', 'type', 'level', 'brief'].forEach(function (k) {
      if (x.project[k] != null) {
        if (typeof x.project[k] !== 'string') x.project[k] = String(x.project[k]);
        x.project[k] = clipFreeText(x.project[k]);
      }
    });
    if (!x.project.sz || typeof x.project.sz !== 'object' || Array.isArray(x.project.sz)) x.project.sz = {};
    SZ_KEYS.forEach(function (k) {
      if (x.project.sz[k] != null) {
        if (typeof x.project.sz[k] !== 'string') x.project.sz[k] = String(x.project.sz[k]);
        x.project.sz[k] = clipFreeText(x.project.sz[k]);
      }
    });
    if (!x.project.rv || typeof x.project.rv !== 'object' || Array.isArray(x.project.rv)) x.project.rv = {};
    RV_KEYS.forEach(function (k) {
      if (x.project.rv[k] != null) {
        if (typeof x.project.rv[k] !== 'string') x.project.rv[k] = String(x.project.rv[k]);
        x.project.rv[k] = clipFreeText(x.project.rv[k]);
      }
    });
    if (!x.tech) x.tech = {};
    if (typeof x.tech === 'object' && !Array.isArray(x.tech)) {
      Object.keys(x.tech).forEach(function (rk) {
        var row = x.tech[rk];
        if (typeof row === 'string') x.tech[rk] = clipFreeText(row);
        else if (row && typeof row === 'object' && !Array.isArray(row)) {
          Object.keys(row).forEach(function (ck) {
            if (typeof row[ck] === 'string') row[ck] = clipFreeText(row[ck]);
          });
        }
      });
    }
    if ('tx' in x) delete x.tx;   /* 旧版技术细则 OCR 校对状态，功能已移除 */
    if (!x.c || typeof x.c !== 'object' || Array.isArray(x.c)) x.c = {};
    Object.keys(x.c).forEach(function (id) {
      var st = x.c[id];
      if (!st || typeof st !== 'object' || Array.isArray(st)) st = x.c[id] = {};
      if (st.s != null) {
        if (!Array.isArray(st.s)) st.s = [];
        else {
          /* 用索引循环把稀疏数组补成紧凑数组：map 会保留空位，
             空位在签名里变成 undefined → JSON 后成 null，导致重启后误判“有未保存改动” */
          var sDense = [];
          for (var si0 = 0; si0 < st.s.length; si0++) {
            var sv0 = st.s[si0];
            sDense.push(sv0 == null || sv0 === '' ? '' : ((typeof sv0 === 'number' || typeof sv0 === 'string') ? sv0 : ''));
          }
          st.s = sDense;
        }
      }
      if (st.ev != null && (typeof st.ev !== 'object' || Array.isArray(st.ev))) st.ev = {};
      if (st.ev && typeof st.ev === 'object') {
        Object.keys(st.ev).forEach(function (ek) {
          if (typeof st.ev[ek] === 'string') st.ev[ek] = clipFreeText(st.ev[ek]);
        });
      }
      if (st.mt != null && (typeof st.mt !== 'object' || Array.isArray(st.mt))) st.mt = {};
      if (st.ins != null) {
        if (typeof st.ins !== 'object' || Array.isArray(st.ins)) st.ins = {};
        else {
          Object.keys(st.ins).forEach(function (bi) {
            var arr = st.ins[bi];
            if (!Array.isArray(arr)) { delete st.ins[bi]; return; }
            st.ins[bi] = arr.filter(function (o) { return o && typeof o === 'object' && !Array.isArray(o); }).map(function (o, idx) {
              var safeId = String(o.id == null ? ('a' + (idx + 1)) : o.id).replace(/[^A-Za-z0-9_-]/g, '');
              o.id = safeId || ('a' + (idx + 1));
              if (o.after != null) o.after = String(o.after).replace(/[^A-Za-z0-9_-]/g, '');
              if (Array.isArray(o.cells)) {
                /* 外部 .gbr 的新增行单元格也是不可信输入：只保留渲染/导出需要的白名单字段，
                   loc 仅允许纯数字定位，防止通过 data-loc 注入 HTML 属性伪造弹窗或控件 */
                o.cells = o.cells.map(function (c) {
                  if (!c || typeof c !== 'object' || Array.isArray(c)) return { v: '', s: 1, add: 1 };
                  var nc = {};
                  var sp = parseInt(c.s, 10); if (isFinite(sp) && sp >= 1 && sp <= 50) nc.s = sp;
                  var rs = parseInt(c.rs, 10); if (isFinite(rs) && rs >= 1 && rs <= 100) nc.rs = rs;
                  if (c.hid) nc.hid = 1; if (c.cb1) nc.cb1 = 1; if (c.add) nc.add = 1;
                  if (c.bt != null && (typeof c.bt === 'string' || typeof c.bt === 'number' || typeof c.bt === 'boolean')) nc.bt = String(c.bt).slice(0, 40);
                  if (c.loc != null && /^\d{1,7}$/.test(String(c.loc))) nc.loc = String(c.loc);
                  if (c.v != null) nc.v = (typeof c.v === 'string' || typeof c.v === 'number') ? String(c.v).slice(0, 4000) : '';
                  if (Array.isArray(c.items)) nc.items = c.items.slice(0, 100).map(function (it) { return String(it == null ? '' : it).slice(0, 300); });
                  if (Array.isArray(c.parts)) nc.parts = c.parts.slice(0, 100).map(function (p) {
                    if (!p || typeof p !== 'object' || Array.isArray(p)) return {};
                    var np = {}; if (p.cb) np.cb = 1; if (p.in) np.in = 1; if (p.br) np.br = 1;
                    if (p.v != null) np.v = String(p.v).slice(0, 1000);
                    return np;
                  });
                  return nc;
                });
              } else if (o.cells != null) o.cells = [];
              return o;
            });
          });
        }
      }
      if (st.att != null) {
        if (!Array.isArray(st.att)) st.att = [];
        else st.att = st.att.map(function (r) {
          return Array.isArray(r) ? r.map(function (c) { return typeof c === 'string' ? clipFreeText(c) : c; }) : [];
        });
      }
      ['q', 'ql', 'v'].forEach(function (k) {
        if (st[k] != null && typeof st[k] === 'object') st[k] = '';
        else if (typeof st[k] === 'string') st[k] = clipFreeText(st[k]);
      });
      /* 识别来源记录：保留最近 6 条，防止坏文件/大文件把 renderClause 撑爆 */
      if (st.recProv != null) {
        if (!Array.isArray(st.recProv)) delete st.recProv;
        else {
          var provArr = [];
          st.recProv.forEach(function (rec) {
            if (provArr.length >= 6 || !rec || typeof rec !== 'object' || Array.isArray(rec)) return;
            var basis = Array.isArray(rec.basis) ? rec.basis.filter(function (x) { return x != null && String(x).trim() !== ''; }).slice(0, 8).map(function (x) {
              return String(x).replace(/\s+/g, ' ').trim().slice(0, 180);
            }) : [];
            var quotes = [];
            if (Array.isArray(rec.quotes)) {
              rec.quotes.forEach(function (q) {
                if (quotes.length >= 60 || !q || typeof q !== 'object') return;
                var qt = String(q.t == null ? '' : q.t).replace(/\s+/g, ' ').trim().slice(0, 160);
                if (!qt) return;
                quotes.push({ p: Math.max(0, parseInt(q.p, 10) || 0), t: qt });
              });
            }
            provArr.push({
              bid: String(rec.bid || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
              time: +rec.time || 0,
              name: String(rec.name == null ? '文件' : rec.name).replace(/\s+/g, ' ').trim().slice(0, 180) || '文件',
              mode: rec.mode === 'model' ? 'model' : 'local',
              kind: String(rec.kind || '').slice(0, 20),
              page: Math.max(0, parseInt(rec.page, 10) || 0),
              pages: Math.max(0, parseInt(rec.pages, 10) || 0),
              excerpt: String(rec.excerpt == null ? '' : rec.excerpt).replace(/\s+/g, ' ').trim().slice(0, 300),
              basis: basis,
              quotes: quotes,
              note: String(rec.note == null ? '' : rec.note).replace(/\s+/g, ' ').trim().slice(0, 700),
              count: Math.max(0, parseInt(rec.count, 10) || 0),
              snapData: typeof rec.snapData === 'string' ? rec.snapData : '',
              snapScore: typeof rec.snapScore === 'string' ? rec.snapScore : ''
            });
          });
          if (provArr.length) st.recProv = provArr; else delete st.recProv;
        }
      }
      /* 字段级来源：按字段 key 保存批次指针、识别初值和轻量证据，长原文留在批次引用池里 */
      if (st.recField != null) {
        if (typeof st.recField !== 'object' || Array.isArray(st.recField)) delete st.recField;
        else {
          var rfOut = {}, rfKeys = Object.keys(st.recField).slice(0, 400);
          var okSrc = { doc: 1, calc: 1, std: 1, fill: 1, rule: 1, model: 1 };
          rfKeys.forEach(function (fk) {
            var f = st.recField[fk];
            if (!fk || !f || typeof f !== 'object' || Array.isArray(f)) return;
            var o = {
              b: String(f.b || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
              v: String(f.v == null ? '' : f.v).slice(0, 500),
              s: okSrc[f.s] ? f.s : 'rule',
              n: String(f.n == null ? fk : f.n).replace(/\s+/g, ' ').trim().slice(0, 100)
            };
            if (f.q != null && isFinite(+f.q) && +f.q >= 0) o.q = Math.floor(+f.q);
            if (f.by != null && String(f.by).trim()) o.by = String(f.by).replace(/\s+/g, ' ').trim().slice(0, 220);
            if (Array.isArray(f.dep)) {
              var deps = f.dep.filter(function (x) { return x != null && String(x).trim(); }).slice(0, 8).map(function (x) {
                return String(x).trim().slice(0, 80);
              });
              if (deps.length) o.dep = deps;
            }
            rfOut[fk] = o;
          });
          if (Object.keys(rfOut).length) st.recField = rfOut; else delete st.recField;
        }
      }
      /* 控制项三态：旧数据显式写过 v:'y'/'n' 的保留；只有旧程序自动补的
         ok:true 不能再当作用户确认，统一迁成待确认，ok:false 保留为不达标。 */
      if (BY[id] && BY[id].type === 'control') {
        if (st.v !== 'y' && st.v !== 'n') st.v = (st.ok === false) ? 'n' : '';
        delete st.ok;
      }
      /* 旧存档/自动存档里的 7.2.1 顶部评价条件 pc_* 与模板勾选键 mc* 可能互相冲突；
         载入时即统一，保证顶部显示、条文计分（读 pc_*）与 Word 导出（读 mc*）从一开始就一致 */
      if (id === '7.2.1' && typeof preCondSync === 'function') preCondSync(id, st);
    });
    return x;
  }

  function load() {
    if (FRESH || SHARED_TEMP) return null;
    try { var r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; }
    catch (e) { return null; }
  }

  var saveTimer = null;
  function saveErrText(e) { return String((e && e.message) || e || '空间不足或不可写'); }
  /* 本机自动存档失败时不能继续显示“已保存”：localStorage 配额满、磁盘/权限异常时
     用户会以为数据已经落盘，重启后却找不到。明确提示，至少让人及时另存 .gbr。 */
  function markLocalSaveError(e) {
    AUTO.saving = false;
    AUTO.saveErr = saveErrText(e);
    refreshSaveTag();
  }
  /* 异步写盘结果回来时只更新“最新一次保存”的状态；旧请求的完成/失败不能覆盖新状态。
     等待关窗的 Promise 按保存序号放行：成功时只放行序号不大于本次的等待，
     失败时只放行本次等待，避免旧请求回包提前放行新一次 flush，或失败后干等 3 秒超时。 */
  function settleSave(seq, err) {
    if (seq == null) { if (err) markLocalSaveError(err); return; }
    var keep = [];
    AUTO.settled.forEach(function (w) {
      if (!w) return;
      var hit = err ? (w.seq === seq) : (w.seq <= seq);
      if (hit) { try { w.done(err ? { ok: false, error: saveErrText(err) } : { ok: true }); } catch (e) { } }
      else keep.push(w);
    });
    AUTO.settled = keep;
    if (seq !== AUTO.saveSeq) return;
    AUTO.saving = false;
    AUTO.saveErr = err ? saveErrText(err) : '';
    refreshSaveTag();
    if (AUTO.retrying) {
      AUTO.retrying = false;
      refreshSaveTag();
      try { toast(AUTO.saveErr ? '自动存档仍失败，请立即手动保存' : '自动存档已恢复'); } catch (eToast) { }
    }
    if (!err) { try { pushWinLabel(); } catch (e) { } }
  }
  function flush() {
    clearTimeout(saveTimer);
    sanitizeState(S);      /* 落盘前再体检一次，坏结构绝不写进本机存档 */
    if (FRESH) {   /* 临时窗口不落本机存档，只提示 */
      AUTO.saving = false;
      refreshSaveTag();
      return Promise.resolve({ ok: true });
    }
    /* 副窗口（主进程返回 local）：这份报告只存在本窗口内存里，关窗即丢。
       再往 localStorage 写没有意义，而且带效果图时几 MB 就会超 5MB 配额，
       会把已经成功的 .gbr 保存伪装成「保存失败」。 */
    if (AUTO.localOnly) {
      AUTO.saving = false;
      AUTO.saveErr = '';
      refreshSaveTag();
      return Promise.resolve({ ok: true });
    }
    var seq = ++AUTO.saveSeq;
    AUTO.saving = true; AUTO.saveErr = '';
    refreshSaveTag();      /* 写盘结果回来前显示“正在保存”，不能提前显示“已存本机” */
    /* 关窗前要等这次写入真的落盘；超时只表示“还没确认”，必须返回失败，
       不能让关窗/切换规范/更新安装把未确认当成成功继续。普通编辑不看返回值。 */
    var settled = new Promise(function (resolve) {
      var waiter = null;
      var t = setTimeout(function () {
        if (waiter) { var qi = AUTO.settled.indexOf(waiter); if (qi >= 0) AUTO.settled.splice(qi, 1); }
        resolve({ ok: false, timeout: true, error: '自动存档写入超时' });
      }, 3000);
      waiter = { seq: seq, done: function (res) { clearTimeout(t); resolve(res || { ok: true }); } };
      AUTO.settled.push(waiter);
    });
    try {
      if (DOCS[ACTIVE]) { DOCS[ACTIVE].S = S; DOCS[ACTIVE].sig = sigSaved; }
      /* KEY_DOCS 是多标签的权威存档，含当前文档；先写它，成功后才清掉旧版 KEY。
         旧版 KEY 只在没有 KEY_DOCS 时作为一次性迁移兜底，避免同一份报告存两遍。 */
      if (!persistDocs(seq)) return settled;   /* 标签列表写入失败：persistDocs 已结算等待并提示，别覆盖成“已存本机” */
      try { localStorage.removeItem(KEY); } catch (e) { }
    } catch (e) { settleSave(seq, e); }
    return settled;
  }
  /* flush() 的返回值统一为 {ok, timeout?, error?}；调用方在关窗/切换/安装前必须检查 ok。 */
  function flushOk(r) { return r === true || !!(r && r.ok === true); }
  /* 本机自动存档失败后的手动重试：沿用 flush 的写盘流程，结果由 settleSave 统一落状态并提示。 */
  function retryAutosave() {
    if (FRESH || AUTO.localOnly || AUTO.retrying) return;
    AUTO.retrying = true;
    refreshSaveTag();
    try {
      var pr = flush();
      if (pr && pr.then) pr.then(function () {
        if (!AUTO.retrying) return;
        if (AUTO.saving) return;
        AUTO.retrying = false;
        refreshSaveTag();
        toast(AUTO.saveErr ? '自动存档仍失败，请立即手动保存' : '自动存档已恢复');
      }).catch(function (e) {
        if (!AUTO.retrying) return;
        AUTO.retrying = false;
        AUTO.saving = false;
        AUTO.saveErr = saveErrText(e);
        refreshSaveTag();
        toast('自动存档仍失败，请立即手动保存');
      });
    } catch (e2) {
      settleSave(AUTO.saveSeq, e2);
    }
  }
  /* 所有标签页状态存到本机：桌面主窗口走主进程按标签增量存档，其余走 localStorage。
     正文 JSON 与内容签名按标签缓存：没改动的标签不重复 JSON.stringify，主进程也只重写变化的正文文件。 */
  function ensureDocBody(d) {
    if (typeof d._body !== 'string' || d._bodyDirty) {
      d._body = JSON.stringify(d.S);
      d._bodyDirty = false;
    }
    return d._body;
  }
  function findDocById(id) {
    for (var i = 0; i < DOCS.length; i++) if (DOCS[i] && DOCS[i].id === id) return DOCS[i];
    return null;
  }
  function persistDocs(seq) {
    if (FRESH || AUTO.localOnly) { settleSave(seq, null); return true; }
    try {
      var activeDoc = DOCS[ACTIVE] || null;
      if (activeDoc) { activeDoc.S = S; activeDoc.sig = sigSaved; }
      DOCS.forEach(function (d, i) {
        if (!d.id) d.id = newDocId();
        if (i === ACTIVE) { d.S = S; d.sig = sigSaved; }
      });
      var order = [], meta = {}, bodies = [], changed = [];
      DOCS.forEach(function (d, i) {
        order.push(d.id);
        var m = {
          sig: (i === ACTIVE) ? sigSaved : (d.sig || ''),
          hash: (i === ACTIVE) ? (forgetView ? '#/' : (location.hash || '#/')) : (forgetView ? '#/' : (d.hash || '#/')),
          scroll: (i === ACTIVE) ? (forgetView ? 0 : Math.round(window.scrollY || window.pageYOffset || 0)) : (d.scroll || 0),
          /* 必须随自动存档带上当前 .gbr 路径：重启恢复后主进程凭它重新登记文件保存授权，
             否则恢复出来的草稿点「保存」会报「未授权的保存路径」 */
          file: (d.S && d.S.file) ? String(d.S.file) : '',
          /* 同步未保存状态：清单缺失后恢复出的 forcedDirty 标签，在下一次自动存档/重启后
             仍必须保持 dirty，直到用户明确保存或放弃 */
          dirty: !!docDirty(i)
        };
        meta[d.id] = m;
        var body = ensureDocBody(d);
        if (typeof body !== 'string') body = '{}';
        bodies.push(body);
        if (body !== d._syncedBody) changed.push({ id: d.id, body: body });
      });
      /* 桌面主窗口 v2 增量存档：changed 只含改动过的标签，manifest 只写小元数据 */
      if (AUTO.enabled && window.GBApi && window.GBApi.autosavePatch) {
        var patch = { active: ACTIVE, order: order, meta: meta, changed: changed };
        var pr = window.GBApi.autosavePatch(patch);
        if (pr && pr.then) pr.then(function (r) {
          if (r && r.local) {
            /* 主进程说这个窗口只能用内存存档：不再写 localStorage，直接按“临时窗口”提示；
               本窗口不会再有写盘结果，立即放行所有在等的关窗承诺，避免白等 3 秒超时 */
            AUTO.localOnly = true; AUTO.enabled = false;
            settleSave(AUTO.saveSeq, null);
            return;
          }
          if (!r || r.ok === false) {
            settleSave(seq, new Error((r && r.error) || '自动存档写入失败'));
            return;
          }
          changed.forEach(function (c) {
            var d = findDocById(c.id);
            if (d && d._body === c.body) d._syncedBody = c.body;
          });
          if (!AUTO.clearedLocal) {
            AUTO.clearedLocal = true;
            try { localStorage.removeItem(KEY_DOCS); } catch (e) { }
          }
          settleSave(seq, null);
        }).catch(function (e) { settleSave(seq, e); });
        return true;
      }
      /* 旧版整份协议 / 非桌面窗口：用缓存的正文拼整份 JSON（不再重复 stringify 未改动标签） */
      var parts = [];
      DOCS.forEach(function (d, i) {
        var m = meta[d.id], body = bodies[i];
        parts.push('{"S":' + body + ',"sig":' + JSON.stringify(m.sig || '') +
          ',"hash":' + JSON.stringify(m.hash || '#/') + ',"scroll":' + (+(m.scroll) || 0) + '}');
      });
      var raw = '{"active":' + ACTIVE + ',"docs":[' + parts.join(',') + ']}';
      if (AUTO.enabled && window.GBApi && window.GBApi.autosaveSet) {
        try {
          window.GBApi.autosaveSet(raw).then(function (r) {
            if (r && r.local) {
              AUTO.localOnly = true; AUTO.enabled = false;
              settleSave(seq, null);
              return;
            }
            if (r && r.ok === false) { settleSave(seq, new Error(r.error || '自动存档写入失败')); return; }
            DOCS.forEach(function (d) { if (typeof d._body === 'string') d._syncedBody = d._body; });
            settleSave(seq, null);
          }).catch(function (e) { settleSave(seq, e); });
          try { localStorage.setItem(KEY_DOCS, raw); } catch (e) { /* 超配额没关系：主进程存档已接管 */ }
          return true;
        } catch (e) { /* 掉到下面的 localStorage 分支 */ }
      }
      try {
        localStorage.setItem(KEY_DOCS, raw);
        DOCS.forEach(function (d) { if (typeof d._body === 'string') d._syncedBody = d._body; });
        settleSave(seq, null);
        return true;
      } catch (e) { settleSave(seq, e); return false; }
    } catch (e) { settleSave(seq, e); return false; }
  }
  function save() {
    AUTO.saveSeq++;         /* 新改动使更早的在途保存结果失效 */
    AUTO.saving = true;
    AUTO.retrying = false;
    AUTO.saveErr = '';
    refreshSaveTag();
    refreshProvStatus();
    var d = DOCS[ACTIVE];
    if (d) { d._bodyDirty = true; d._curSig = null; d._sigDirty = true; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
    /* 首次编辑/标脏就立即同步空窗标记：副窗口、AUTO.localOnly 或自动存档失败时
       flush 不会走到 settleSave，不能等落盘成功才告诉主进程这个窗口已不是空窗，
       否则跨规范打开 .gbr 时可能被主进程当纯空窗直接关闭或复用。 */
    try { pushWinLabel(); } catch (e) { }
  }

  /* ---- 内容签名：判断“相对上次保存到文件，是否真有改动” ---- */
  /* 只保留有意义的值：空串 / false / 空白数组都算未填写，浏览页面时自动生成的空记录也不计 */
  function nv(v, key) {
    if (v === '' || v === null || v === undefined) return null;
    if (typeof v === 'boolean') return (key === 'ok') ? (v ? null : false) : (v ? true : null);
    if (typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      /* 按下标读取并写成紧凑数组：稀疏数组的空位按空值处理，不能当成有效内容 */
      var a = [], anyA = false;
      for (var i = 0; i < v.length; i++) {
        var ax = nv(v[i], '');
        a.push(ax);
        if (ax !== null && ax !== false) anyA = true;
      }
      return anyA ? a : null;
    }
    var o = {}, any = false;
    Object.keys(v).forEach(function (k) {
      var x = nv(v[k], k);
      if (x !== null) { o[k] = x; any = true; }
    });
    return any ? o : null;
  }
  /* 图片只取「有没有、名称、类型、长度、首尾片段」做签名，避免每次输入都把
     一两 MB 的 base64 重新拼一遍；换图/删图仍能立即被识别为未保存。 */
  function sceneSigOf(st) {
    var sc = (st && st.scene) || {}, out = {};
    Object.keys(sc).forEach(function (k) {
      var im = sc[k];
      if (!im || !im.data) return;
      var d = String(im.data);
      out[k] = [im.name || '', im.ext || '', d.length, d.slice(0, 80), d.slice(-80)];
    });
    return out;
  }
  function dataSigOf(st) {
    var c = {};
    Object.keys((st && st.c) || {}).forEach(function (id) {
      var o = nv(st.c[id], '');
      if (o) c[id] = o;
    });
    return JSON.stringify([nv((st && st.project) || {}, ''), c, nv((st && st.tech) || {}, ''), {}, sceneSigOf(st)]);
  }
  /* 旧版签名里可能残留稀疏数组产生的 {"s":[null,null]} 条目；规范化后应与当前签名一致。
     只用于启动时核对“基线签名”，真正改过内容（比如 s 里有分值）不会匹配，仍保持未保存状态。 */
  function normLegacySig(sig) {
    if (typeof sig !== 'string' || !sig) return '';
    try {
      var a = JSON.parse(sig);
      if (!Array.isArray(a) || a.length !== 5) return '';
      var c = {};
      if (a[1] && typeof a[1] === 'object' && !Array.isArray(a[1])) {
        Object.keys(a[1]).forEach(function (k) {
          var o = nv(a[1][k], '');
          if (o) c[k] = o;
        });
      }
      var sc = (a[4] && typeof a[4] === 'object' && !Array.isArray(a[4])) ? a[4] : {};
      return JSON.stringify([nv(a[0] || {}, ''), c, nv(a[2], ''), {}, sc]);
    } catch (e) { return ''; }
  }
  function legacySigSame(oldSig, curSig) {
    if (!oldSig || !curSig) return false;
    if (oldSig === curSig) return true;
    return normLegacySig(oldSig) === curSig;
  }
  /* 内容签名：按标签缓存，只有 save()/导入/改路径等真正改动时失效 */
  function docSigOf(d) {
    if (!d) return '';
    if (!d._sigDirty && typeof d._curSig === 'string') return d._curSig;
    var v = dataSigOf(d.S);
    d._curSig = v; d._sigDirty = false;
    return v;
  }
  function dataSig() {
    var d = DOCS[ACTIVE];
    if (d) {
      if (d.S !== S) d.S = S;
      if (!d._sigDirty && typeof d._curSig === 'string') return d._curSig;
    }
    var v = dataSigOf(S);
    if (d) { d._curSig = v; d._sigDirty = false; }
    return v;
  }
  function markActiveDirty() {
    var d = DOCS[ACTIVE];
    if (d) { d._bodyDirty = true; d._curSig = null; d._sigDirty = true; }
  }
  var sigSaved = '';           /* 上次「保存到文件 / 打开文件」时的内容签名 */
  function markSaved() {
    markActiveDirty();
    sigSaved = dataSig();
    /* 真实保存/打开/重新载入后由调用方显式走 markSaved 才清除恢复强制未保存标记；
       启动时若标签仍 forcedDirty，不能自动调用它把内容记成已保存 */
    var d = DOCS[ACTIVE];
    if (d) d.forcedDirty = false;
  }
  function hasUnsaved() {
    var d = DOCS[ACTIVE];
    if (!d) return false;
    if (d.forcedDirty) return true;
    if (d.S !== S) d.S = S;
    var sigNow = dataSig();
    if (S && S.file) return sigSaved !== '' && sigNow !== sigSaved;
    /* 没有绑定 .gbr 文件的报告只要填过内容，就不能算“已保存到项目文件” */
    if (stateTouched(S)) return true;
    return sigSaved !== '' && sigNow !== sigSaved;
  }
  window.addEventListener('beforeunload', flush);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

  function cs(id) {
    /* 未知条文号（旧存档 / 手工改过的 .gbr / 外部导入）不允许在这里创建状态，
       否则下面访问 c.type 会抛 TypeError，把整次导入或渲染打断。 */
    var c = BY[id];
    if (!c) return { s: [], att: [] };
    if (!S.c || typeof S.c !== 'object' || Array.isArray(S.c)) S.c = {};
    var cur0 = S.c[id];
    if (cur0 != null && (typeof cur0 !== 'object' || Array.isArray(cur0))) S.c[id] = null;
    if (!S.c[id]) {
      var o = { s: [], att: [] };
      for (var i = 0; i < (c.mr || 6); i++) o.att.push(['', '', '']);
      S.c[id] = o;
    }
    var st = S.c[id];
    if (!st.s) st.s = [];
    if (!Array.isArray(st.att)) st.att = [];
    /* 实际提交材料表为空数组时（旧存档/回导缺失 att）按模板最小行数补空行，
       否则界面没有输入框也没有「＋」按钮，用户无法补填材料 */
    if (!st.att.length) {
      for (var ai = 0; ai < (c.mr || 6); ai++) st.att.push(['', '', '']);
    }
    return st;
  }

  /* ================= helpers ================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  /* 全角数字/小数点/负号统一转半角，再进入数值解析；评分输入框与 num() 共用同一口径 */
  function normNumText(v) {
    return String(v == null ? '' : v)
      .replace(/[\uFF10-\uFF19]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/\uFF0E/g, '.')
      .replace(/\uFF0D/g, '-');
  }
  function num(v) { var n = parseFloat(normNumText(v)); return isFinite(n) ? n : 0; }
  function r1(n) { return Math.round(n); }   /* 条文得分按整数计分；总分 Q 在 totals() 里保留一位小数 */
  var expProgHold = false;   /* 单份导出目录刷新时保持显示进度提示，导出结束后再收起 */
  function clearToastTimer() { clearTimeout(toastEl._h); toastEl._h = null; }
  function toast(msg) {
    expProgHold = false;
    clearToastTimer();
    toastAction._expire = null;
    toastEl.classList.remove('toast-info');
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    toastEl._h = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }
  function toastAction(msg, btnText, onAct, ms, onExpire) {
    expProgHold = false;
    clearToastTimer();
    toastEl.classList.remove('toast-info');
    toastEl.textContent = '';
    var txt = document.createElement('span');
    txt.textContent = msg;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-act';
    btn.textContent = btnText;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      clearToastTimer();
      toastAction._expire = null;
      try { if (onAct) onAct(); } catch (err) { }
    });
    toastEl.appendChild(txt);
    toastEl.appendChild(btn);
    toastEl.classList.add('show');
    toastAction._expire = onExpire || null;
    toastEl._h = setTimeout(function () {
      toastEl.classList.remove('show');
      var f = toastAction._expire;
      toastAction._expire = null;
      if (f) { try { f(); } catch (e) { } }
    }, ms || 8000);
  }
  var UNDO_LAST = null, UNDO_SEQ = 0;
  function snapshotClausesOf(st, ids) {
    var out = {};
    (ids || []).forEach(function (id) {
      var cst = st && st.c && st.c[id];
      out[id] = cst ? JSON.stringify(cst) : '';
    });
    return out;
  }
  function snapshotClauses(ids) { return snapshotClausesOf(S, ids); }
  function undoSnapshotChanged(snap, st) {
    var st0 = st || S;
    return Object.keys(snap || {}).some(function (id) {
      var cst = st0 && st0.c && st0.c[id];
      return (cst ? JSON.stringify(cst) : '') !== snap[id];
    });
  }
  function restoreUndoSnapshot(snap) {
    if (!snap || !S) return;
    if (!S.c) S.c = {};
    Object.keys(snap).forEach(function (id) {
      if (snap[id]) {
        try { S.c[id] = JSON.parse(snap[id]); } catch (e) { }
      } else delete S.c[id];
    });
    save();
    var y = 0; try { y = window.scrollY || 0; } catch (e) { }
    if (typeof refreshTopNav === 'function') refreshTopNav();
    if (CUR && CUR.page === 'clause' && CUR.id) renderClauseIfCurrent(CUR.id);
    else if (CUR && CUR.page === 'home' && typeof renderHome === 'function') renderHome();
    else if (CUR && CUR.page === 'chapter' && CUR.code && typeof renderChapter === 'function') renderChapter(CUR.code);
    try { window.scrollTo(0, y); } catch (e) { }
    toast('已撤销');
  }
  function runUndoable(ids, action, msg, force) {
    var snap = snapshotClauses(ids);
    action();
    var postSnap = snapshotClauses(ids);
    if (!force && !undoSnapshotChanged(snap)) return false;
    var seq = ++UNDO_SEQ;
    var docId = DOCS[ACTIVE] ? DOCS[ACTIVE].id : '';
    UNDO_LAST = { seq: seq, snap: snap, postSnap: postSnap, docId: docId };
    toastAction(msg, '撤销', function () {
      if (!UNDO_LAST || UNDO_LAST.seq !== seq) return;
      var staleMsg = '之后已有其他修改，无法撤销';
      var curId = DOCS[ACTIVE] ? DOCS[ACTIVE].id : '';
      if (curId !== docId) {
        var idx = -1;
        for (var di = 0; di < DOCS.length; di++) {
          if (DOCS[di] && DOCS[di].id === docId) { idx = di; break; }
        }
        if (idx < 0) {
          UNDO_LAST = null;
          toast('原报告标签已关闭，无法撤销');
          return;
        }
        if (UNDO_LAST.postSnap && undoSnapshotChanged(UNDO_LAST.postSnap, DOCS[idx].S)) {
          UNDO_LAST = null;
          toast(staleMsg);
          return;
        }
        if (!window.confirm('这次撤销属于另一份报告，是否切回原报告并撤销？')) {
          UNDO_LAST = null;
          return;
        }
        switchDoc(idx);
      }
      if (!UNDO_LAST || UNDO_LAST.seq !== seq) return;
      if (UNDO_LAST.postSnap && undoSnapshotChanged(UNDO_LAST.postSnap)) {
        UNDO_LAST = null;
        toast(staleMsg);
        return;
      }
      var s = UNDO_LAST.snap;
      UNDO_LAST = null;
      restoreUndoSnapshot(s);
    }, 8000, function () {
      if (UNDO_LAST && UNDO_LAST.seq === seq) UNDO_LAST = null;
    });
    return true;
  }
  function spanSum(cells) { var n = 0; for (var i = 0; i < cells.length; i++) n += cells[i].s || 1; return n; }

  /* ================= scoring ================= */
  var __GB_APP = (function () {
    var o = {};
    function g(n, gf, sf) { Object.defineProperty(o, n, { enumerable: true, get: gf, set: sf }); }
    g('ACTIVE',()=>ACTIVE,v=>ACTIVE=v);g('AI_ALLOWED',()=>AI_ALLOWED,v=>AI_ALLOWED=v);g('AI_FORM_IDS',()=>AI_FORM_IDS,v=>AI_FORM_IDS=v);g('AI_LIMIT',()=>AI_LIMIT,v=>AI_LIMIT=v);
    g('AI_PRESETS',()=>AI_PRESETS,v=>AI_PRESETS=v);g('AI_PROMPT_VER',()=>AI_PROMPT_VER,v=>AI_PROMPT_VER=v);g('AUTO',()=>AUTO,v=>AUTO=v);g('BY',()=>BY,v=>BY=v);
    g('CH',()=>CH,v=>CH=v);g('CHMAP',()=>CHMAP,v=>CHMAP=v);g('CS',()=>CS,v=>CS=v);g('CUR',()=>CUR,v=>CUR=v);
    g('D',()=>D,v=>D=v);g('DOCS',()=>DOCS,v=>DOCS=v);g('FLASH_ID',()=>FLASH_ID,v=>FLASH_ID=v);g('FRESH',()=>FRESH,v=>FRESH=v);
    g('GB_TEST_HOOKS',()=>GB_TEST_HOOKS,v=>GB_TEST_HOOKS=v);g('IA_MISS_FILL',()=>IA_MISS_FILL,v=>IA_MISS_FILL=v);g('IA_NAME',()=>IA_NAME,v=>IA_NAME=v);g('IA_TABLE',()=>IA_TABLE,v=>IA_TABLE=v);
    g('IMP',()=>IMP,v=>IMP=v);g('IMP_COL',()=>IMP_COL,v=>IMP_COL=v);g('IMP_RULES',()=>IMP_RULES,v=>IMP_RULES=v);g('KEY',()=>KEY,v=>KEY=v);
    g('KEY_DOCS',()=>KEY_DOCS,v=>KEY_DOCS=v);g('LASTIMP',()=>LASTIMP,v=>LASTIMP=v);g('LAST_KEY',()=>LAST_KEY,v=>LAST_KEY=v);g('LUX_FIX',()=>LUX_FIX,v=>LUX_FIX=v);
    g('ORDER',()=>ORDER,v=>ORDER=v);g('P623_R',()=>P623_R,v=>P623_R=v);g('PENDING_IMPORT',()=>PENDING_IMPORT,v=>PENDING_IMPORT=v);g('PRECHECK_STATE',()=>PRECHECK_STATE,v=>PRECHECK_STATE=v);
    g('RANGE_ROWS',()=>RANGE_ROWS,v=>RANGE_ROWS=v);g('REC_EVI_CTX',()=>REC_EVI_CTX,v=>REC_EVI_CTX=v);g('S',()=>S,v=>S=v);g('SEARCH_STATE',()=>SEARCH_STATE,v=>SEARCH_STATE=v);
    g('SHARED_TEMP',()=>SHARED_TEMP,v=>SHARED_TEMP=v);g('SPECIAL',()=>SPECIAL,v=>SPECIAL=v);g('STARNAME',()=>STARNAME,v=>STARNAME=v);g('STD_DEFAULT',()=>STD_DEFAULT,v=>STD_DEFAULT=v);
    g('STD_ID',()=>STD_ID,v=>STD_ID=v);g('STD_MANIFEST',()=>STD_MANIFEST,v=>STD_MANIFEST=v);g('STD_SHORT',()=>STD_SHORT,v=>STD_SHORT=v);g('SZ_KEYS',()=>SZ_KEYS,v=>SZ_KEYS=v);
    g('T715_LEGACY',()=>T715_LEGACY,v=>T715_LEGACY=v);g('T724',()=>T724,v=>T724=v);g('T724_K_ROWS',()=>T724_K_ROWS,v=>T724_K_ROWS=v);g('T724_RATE_SKIP',()=>T724_RATE_SKIP,v=>T724_RATE_SKIP=v);
    g('T724_SHGC_ROWS',()=>T724_SHGC_ROWS,v=>T724_SHGC_ROWS=v);g('__RULES',()=>__RULES,v=>__RULES=v);g('add724Table',()=>add724Table,v=>add724Table=v);g('add728Table',()=>add728Table,v=>add728Table=v);
    g('addTbRow',()=>addTbRow,v=>addTbRow=v);g('aiCancelRead',()=>aiCancelRead);g('aiCancelRequested',()=>aiCancelRequested,v=>aiCancelRequested=v);g('aiCfgLoad',()=>aiCfgLoad);
    g('aiCfgSave',()=>aiCfgSave);g('aiClauseList',()=>aiClauseList);g('aiCommitDirect',()=>aiCommitDirect);g('aiDirectApply',()=>aiDirectApply);
    g('aiDirectApplyRaw',()=>aiDirectApplyRaw);g('aiDirectForm',()=>aiDirectForm);g('aiFormSpecText',()=>aiFormSpecText);g('aiLog',()=>aiLog);
    g('aiMergeModelItems',()=>aiMergeModelItems);g('aiModelCache',()=>aiModelCache,v=>aiModelCache=v);g('aiName',()=>aiName);g('aiOpen',()=>aiOpen);
    g('aiOpenPane',()=>aiOpenPane);g('aiPanelInited',()=>aiPanelInited,v=>aiPanelInited=v);g('aiReadFields',()=>aiReadFields);g('aiReadJob',()=>aiReadJob,v=>aiReadJob=v);
    g('aiReadOpts',()=>aiReadOpts);g('aiReadStage',()=>aiReadStage,v=>aiReadStage=v);g('aiRefreshSecretHint',()=>aiRefreshSecretHint);g('aiRun',()=>aiRun);g('aiSyncFields',()=>aiSyncFields);
    g('appBootReady',()=>appBootReady,v=>appBootReady=v);g('applyClauseImport',()=>applyClauseImport,v=>applyClauseImport=v);g('applyClauseImportRaw',()=>applyClauseImportRaw,v=>applyClauseImportRaw=v);g('applyImported',()=>applyImported);
    g('autoFillByChecks',()=>autoFillByChecks);g('autoSizeAll',()=>autoSizeAll);g('baseName',()=>baseName);g('beforeSwitchGuard',()=>beforeSwitchGuard,v=>beforeSwitchGuard=v);
    g('below30',()=>below30);g('bt528On',()=>bt528On);g('bt528Pick',()=>bt528Pick);g('btOK',()=>btOK,v=>btOK=v);g('btWant',()=>btWant,v=>btWant=v);g('buildFills',()=>buildFills);
    g('calcGradeInfo',()=>calcGradeInfo);g('cancelSwitchScroll',()=>cancelSwitchScroll);g('chHasScore',()=>chHasScore);g('chapterStat',()=>chapterStat);
    g('clauseAuto',()=>clauseAuto);g('clauseCap',()=>clauseCap);g('clauseExclusive',()=>clauseExclusive);g('clauseExportScore',()=>clauseExportScore);g('clauseRaw',()=>clauseRaw);
    g('clauseScore',()=>clauseScore);g('clearIATable',()=>clearIATable,v=>clearIATable=v);g('clearToastTimer',()=>clearToastTimer);g('cloneInsCells',()=>cloneInsCells,v=>cloneInsCells=v);
    g('closeExportDone',()=>closeExportDone);g('closeImpConflict',()=>closeImpConflict);g('closePrecheck',()=>closePrecheck,v=>closePrecheck=v);g('closeSearch',()=>closeSearch,v=>closeSearch=v);
    g('copyExportedPaths',()=>copyExportedPaths);g('copyPrecheckList',()=>copyPrecheckList,v=>copyPrecheckList=v);g('cs',()=>cs);g('ctlVal',()=>ctlVal);
    g('curReadOpts',()=>curReadOpts);g('curView',()=>curView);g('dataSig',()=>dataSig);g('dataSigOf',()=>dataSigOf);
    g('dayFillBlocks',()=>dayFillBlocks,v=>dayFillBlocks=v);g('dayIs',()=>dayIs,v=>dayIs=v);g('del724Table',()=>del724Table,v=>del724Table=v);g('del728Table',()=>del728Table,v=>del728Table=v);
    g('delTbRow',()=>delTbRow,v=>delTbRow=v);g('doExportAll',()=>doExportAll);g('doExportDocx',()=>doExportDocx);g('doExportReview',()=>doExportReview);
    g('doExportShenzhen',()=>doExportShenzhen);g('docDirty',()=>docDirty);g('docName',()=>docName);g('docSigOf',()=>docSigOf);
    g('download',()=>download);g('dupCol',()=>dupCol,v=>dupCol=v);g('esc',()=>esc);g('evHasInput',()=>evHasInput);
    g('evalHTML',()=>evalHTML,v=>evalHTML=v);g('expClause',()=>expClause,v=>expClause=v);g('expClosePicker',()=>expClosePicker);g('expConfirmExport',()=>expConfirmExport);
    g('expLoadDir',()=>expLoadDir);g('expPick',()=>expPick,v=>expPick=v);g('expProgHold',()=>expProgHold,v=>expProgHold=v);g('expRenderTarget',()=>expRenderTarget);
    g('exportAll',()=>exportAll);g('exportDocx',()=>exportDocx);g('exportDoneFromAll',()=>exportDoneFromAll);g('exportMaterialsSummary',()=>exportMaterialsSummary,v=>exportMaterialsSummary=v);
    g('exportPrecheckDocx',()=>exportPrecheckDocx,v=>exportPrecheckDocx=v);g('exportReview',()=>exportReview);g('exportShenzhen',()=>exportShenzhen);g('fileNew',()=>fileNew);
    g('fileOpen',()=>fileOpen);g('fileSave',()=>fileSave);g('fillKeepRadioBlocked',()=>fillKeepRadioBlocked,v=>fillKeepRadioBlocked=v);g('fillableCount',()=>fillableCount);
    g('filledCount',()=>filledCount);g('flush',()=>flush);g('flushOk',()=>flushOk);g('flushAskCloseReady',()=>flushAskCloseReady,v=>flushAskCloseReady=v);g('focusHit',()=>focusHit,v=>focusHit=v);
    g('forgetView',()=>forgetView,v=>forgetView=v);g('go',()=>go);g('gotoHash',()=>gotoHash);g('gradeHintHTML',()=>gradeHintHTML);
    g('hasUnsaved',()=>hasUnsaved);g('hv712ClimIdx',()=>hv712ClimIdx,v=>hv712ClimIdx=v);g('hv712ScopLimit',()=>hv712ScopLimit,v=>hv712ScopLimit=v);g('hv712ScopPick',()=>hv712ScopPick,v=>hv712ScopPick=v);
    g('hvFill',()=>hvFill,v=>hvFill=v);g('hvIs',()=>hvIs,v=>hvIs=v);g('iaAppendRows',()=>iaAppendRows,v=>iaAppendRows=v);g('iaCheck521Row',()=>iaCheck521Row,v=>iaCheck521Row=v);
    g('iaCover',()=>iaCover,v=>iaCover=v);g('iaFillBoth',()=>iaFillBoth,v=>iaFillBoth=v);g('iaFmt',()=>iaFmt,v=>iaFmt=v);g('iaOver',()=>iaOver,v=>iaOver=v);
    g('iaRowKeys',()=>iaRowKeys,v=>iaRowKeys=v);g('iaTier',()=>iaTier,v=>iaTier=v);g('impBanner',()=>impBanner);g('impClearIs',()=>impClearIs,v=>impClearIs=v);
    g('impFieldLabel',()=>impFieldLabel);g('importFile',()=>importFile);g('importIntoNewTab',()=>importIntoNewTab);g('importReport',()=>importReport);
    g('ioMod',()=>ioMod);g('locatePrecheckAnchor',()=>locatePrecheckAnchor);g('luxFill515',()=>luxFill515,v=>luxFill515=v);g('luxFill727',()=>luxFill727,v=>luxFill727=v);
    g('luxIs',()=>luxIs,v=>luxIs=v);g('luxTarget',()=>luxTarget,v=>luxTarget=v);g('markActiveDirty',()=>markActiveDirty);g('markImpCol',()=>markImpCol,v=>markImpCol=v);
    g('markSaved',()=>markSaved);g('mfListRowsHTML',()=>mfListRowsHTML);g('moveActive',()=>moveActive,v=>moveActive=v);g('newDocEntry',()=>newDocEntry);
    g('nextImpCol',()=>nextImpCol,v=>nextImpCol=v);g('normDocText',()=>normDocText,v=>normDocText=v);g('normNumText',()=>normNumText);g('FREE_TEXT_MAX',()=>FREE_TEXT_MAX);g('clipFreeText',()=>clipFreeText);g('normScores',()=>normScores);g('num',()=>num);
    g('openExportedDir',()=>openExportedDir);g('openExportedFile',()=>openExportedFile);g('openHit',()=>openHit,v=>openHit=v);g('openImportPreview',()=>openImportPreview);
    g('openInto',()=>openInto);g('openReportCheck',()=>openReportCheck);g('openSearch',()=>openSearch,v=>openSearch=v);g('openTemplateManager',()=>openTemplateManager);
    g('parseHash',()=>parseHash);g('parseReport',()=>parseReport);g('pbApply',()=>pbApply,v=>pbApply=v);g('pendingAskCloseInfo',()=>pendingAskCloseInfo,v=>pendingAskCloseInfo=v);
    g('preCondSet',()=>preCondSet);g('preCondSync',()=>preCondSync);
    g('persistDocs',()=>persistDocs);g('pickImage',()=>pickImage);g('qWarnFromState',()=>qWarnFromState);g('r1',()=>r1);
    g('readDocsNow',()=>readDocsNow);g('progressStats',()=>progressStats);g('recDataSig',()=>recDataSig);g('recEviWrap',()=>recEviWrap);g('recLinkIds',()=>recLinkIds);
    g('recProvAdd',()=>recProvAdd);g('recProvPanel',()=>recProvPanel);g('recScoreSig',()=>recScoreSig);g('recSnapAfter',()=>recSnapAfter);
    g('recSnapBefore',()=>recSnapBefore);g('refreshChapterMeta',()=>refreshChapterMeta);g('refreshGradeHint',()=>refreshGradeHint);g('refreshSaveTag',()=>refreshSaveTag);g('retryAutosave',()=>retryAutosave);
    g('refreshTopNav',()=>refreshTopNav);g('refreshTot',()=>refreshTot,v=>refreshTot=v);g('renderChapter',()=>renderChapter);g('renderClause',()=>renderClause);
    g('renderClauseIfCurrent',()=>renderClauseIfCurrent);g('renderExp',()=>renderExp,v=>renderExp=v);g('renderHome',()=>renderHome);g('renderNav',()=>renderNav);
    g('renderTabs',()=>renderTabs);g('renderTopMid',()=>renderTopMid);g('route',()=>route);g('rowHid',()=>rowHid);
    g('rowSelState',()=>rowSelState);g('rowSelTitle',()=>rowSelTitle);g('rules516',()=>rules516,v=>rules516=v);g('rules517',()=>rules517,v=>rules517=v);
    g('rules5210',()=>rules5210,v=>rules5210=v);g('rules5211',()=>rules5211,v=>rules5211=v);g('rules528',()=>rules528,v=>rules528=v);g('rules529',()=>rules529,v=>rules529=v);
    g('rules613',()=>rules613,v=>rules613=v);g('rules614',()=>rules614,v=>rules614=v);g('rules623',()=>rules623,v=>rules623=v);g('rules624',()=>rules624,v=>rules624=v);
    g('rules711',()=>rules711,v=>rules711=v);g('rules712',()=>rules712,v=>rules712=v);g('rules716',()=>rules716,v=>rules716=v);g('rules724',()=>rules724,v=>rules724=v);
    g('rules726',()=>rules726,v=>rules726=v);g('rules727aux',()=>rules727aux,v=>rules727aux=v);g('rules822',()=>rules822,v=>rules822=v);g('rulesLux',()=>rulesLux,v=>rulesLux=v);
    g('rulesSnd',()=>rulesSnd,v=>rulesSnd=v);g('runSearch',()=>runSearch,v=>runSearch=v);g('runUndoable',()=>runUndoable);g('rvSemanticData',()=>rvSemanticData);
    g('rvZ',()=>rvZ);g('safeExportBuild',()=>safeExportBuild);g('safeExportPrecheck',()=>safeExportPrecheck);g('sanitizeState',()=>sanitizeState);
    g('save',()=>save);g('saveTag',()=>saveTag,v=>saveTag=v);g('scoreAlertText',()=>scoreAlertText);g('scoreSlotName',()=>scoreSlotName);
    g('scoreSnapStates',()=>scoreSnapStates);g('scoreTableHTML',()=>scoreTableHTML,v=>scoreTableHTML=v);g('selfSemanticData',()=>selfSemanticData);g('serializeOf',()=>serializeOf);
    g('setExportMenu',()=>setExportMenu);g('showExportDone',()=>showExportDone);g('showPrecheck',()=>showPrecheck,v=>showPrecheck=v);g('sigSaved',()=>sigSaved,v=>sigSaved=v);
    g('snapshotClauses',()=>snapshotClauses);g('sndCatOf',()=>sndCatOf,v=>sndCatOf=v);g('sndFill514',()=>sndFill514,v=>sndFill514=v);g('sndFill526',()=>sndFill526,v=>sndFill526=v);
    g('sndFill527',()=>sndFill527,v=>sndFill527=v);g('sndIs',()=>sndIs,v=>sndIs=v);g('spanSum',()=>spanSum);g('stTables',()=>stTables,v=>stTables=v);
    g('stashDoc',()=>stashDoc);g('sumCapType',()=>sumCapType);g('syncClauseScoreUI',()=>syncClauseScoreUI,v=>syncClauseScoreUI=v);g('syncDeclaredLevel',()=>syncDeclaredLevel);g('syncSzBasicFromAuto',()=>syncSzBasicFromAuto,v=>syncSzBasicFromAuto=v);
    g('szBuildShenzhenData',()=>szBuildShenzhenData);g('szSemanticData',()=>szSemanticData);g('szZ',()=>szZ);g('t5211CalcPct',()=>t5211CalcPct);
    g('t711ApplyControl',()=>t711ApplyControl,v=>t711ApplyControl=v);g('t711FailBannerInner',()=>t711FailBannerInner);g('t711LocateCell',()=>t711LocateCell);g('t711MarkRow',()=>t711MarkRow);
    g('t711RecomputeSat',()=>t711RecomputeSat,v=>t711RecomputeSat=v);g('t715Eval',()=>t715Eval,v=>t715Eval=v);g('t715HintHTML',()=>t715HintHTML);g('t715Migrate',()=>t715Migrate);g('t715On',()=>t715On);g('t715PartSums',()=>t715PartSums);g('t715SyncMix',()=>t715SyncMix,v=>t715SyncMix=v);
    g('t724AllLoadRates',()=>t724AllLoadRates,v=>t724AllLoadRates=v);g('t724Climate',()=>t724Climate,v=>t724Climate=v);g('t724ExportRows',()=>t724ExportRows,v=>t724ExportRows=v);g('t724LoadOne',()=>t724LoadOne,v=>t724LoadOne=v);
    g('t724LoadPrefix',()=>t724LoadPrefix,v=>t724LoadPrefix=v);g('t724LoadRateOf',()=>t724LoadRateOf,v=>t724LoadRateOf=v);g('t724NameFromFile',()=>t724NameFromFile,v=>t724NameFromFile=v);g('t724Order',()=>t724Order,v=>t724Order=v);
    g('t724RateFields',()=>t724RateFields);g('t724SetRateFromPair',()=>t724SetRateFromPair,v=>t724SetRateFromPair=v);g('t724RateConflict',()=>t724RateConflict,v=>t724RateConflict=v);g('t724RatePct',()=>t724RatePct,v=>t724RatePct=v);g('t724RescoreLoad',()=>t724RescoreLoad,v=>t724RescoreLoad=v);g('t724ScoreFromRate',()=>t724ScoreFromRate,v=>t724ScoreFromRate=v);g('t724SetName',()=>t724SetName,v=>t724SetName=v);
    g('t724TableHasData',()=>t724TableHasData,v=>t724TableHasData=v);g('bldControlHintHTML',()=>bldControlHintHTML,v=>bldControlHintHTML=v);g('t724TakeTable',()=>t724TakeTable,v=>t724TakeTable=v);g('t726FanLimit',()=>t726FanLimit,v=>t726FanLimit=v);g('t726Fmt',()=>t726Fmt,v=>t726Fmt=v);
    g('t726Num',()=>t726Num,v=>t726Num=v);g('t726RateFromPair',()=>t726RateFromPair,v=>t726RateFromPair=v);g('t726Recalc',()=>t726Recalc,v=>t726Recalc=v);g('t726Score',()=>t726Score,v=>t726Score=v);
    g('t726SyncScoreUI',()=>t726SyncScoreUI,v=>t726SyncScoreUI=v);g('t728BldKey',()=>t728BldKey,v=>t728BldKey=v);g('t728ExportRows',()=>t728ExportRows,v=>t728ExportRows=v);g('t728One',()=>t728One,v=>t728One=v);
    g('t728Order',()=>t728Order,v=>t728Order=v);g('t728PctKey',()=>t728PctKey,v=>t728PctKey=v);g('t728Prefix',()=>t728Prefix,v=>t728Prefix=v);g('t728RateOf',()=>t728RateOf,v=>t728RateOf=v);
    g('t728Rescore',()=>t728Rescore,v=>t728Rescore=v);g('t728ScoreFromRate',()=>t728ScoreFromRate,v=>t728ScoreFromRate=v);g('t728RateFields',()=>t728RateFields);g('t728SetRateFromPair',()=>t728SetRateFromPair);g('t728RateConflict',()=>t728RateConflict);g('t728TableHasData',()=>t728TableHasData,v=>t728TableHasData=v);g('t728TakeTable',()=>t728TakeTable,v=>t728TakeTable=v);
    g('tbSeq',()=>tbSeq,v=>tbSeq=v);g('tblGroupHeads',()=>tblGroupHeads);g('textHash',()=>textHash,v=>textHash=v);g('themeRead',()=>themeRead);
    g('themeToggle',()=>themeToggle);g('therm529ArtScore',()=>therm529ArtScore,v=>therm529ArtScore=v);g('therm529Fill',()=>therm529Fill,v=>therm529Fill=v);g('therm529Is',()=>therm529Is,v=>therm529Is=v);
    g('therm529NatScore',()=>therm529NatScore,v=>therm529NatScore=v);g('thermCond',()=>thermCond,v=>thermCond=v);g('thermFill',()=>thermFill,v=>thermFill=v);g('thermIs',()=>thermIs,v=>thermIs=v);
    g('thermPadSlash',()=>thermPadSlash,v=>thermPadSlash=v);g('thermPos',()=>thermPos,v=>thermPos=v);g('toast',()=>toast);g('toastAction',()=>toastAction);
    g('toastEl',()=>toastEl,v=>toastEl=v);g('totals',()=>totals);g('tplExportNote',()=>tplExportNote);g('undoSnapshotChanged',()=>undoSnapshotChanged);
    g('updateTitle',()=>updateTitle);g('view',()=>view,v=>view=v);g('whenAppReady',()=>whenAppReady);
    return o;
  })();

  /* 计分、判定、追溯与汇总（自 app.js 拆出） */
  var REC_EVI_CTX = null;
  var APP_SCORING = window.GBAppScoring({ app: __GB_APP });
  var rowMax = APP_SCORING.rowMax, clauseCap = APP_SCORING.clauseCap, bt528Pick = APP_SCORING.bt528Pick, bt528On = APP_SCORING.bt528On, rowHid = APP_SCORING.rowHid, tblGroupHeads = APP_SCORING.tblGroupHeads, grpMaxAt = APP_SCORING.grpMaxAt, normScores = APP_SCORING.normScores;
  var SPECIAL = APP_SCORING.SPECIAL, RANGE_ROWS = APP_SCORING.RANGE_ROWS, PRE_COND = APP_SCORING.PRE_COND, preCondHTML = APP_SCORING.preCondHTML, preCondSync = APP_SCORING.preCondSync, preCondSet = APP_SCORING.preCondSet, groupValsOf = APP_SCORING.groupValsOf, clauseGroupVals = APP_SCORING.clauseGroupVals;
  var tabScoreSet = APP_SCORING.tabScoreSet, exclOfVals = APP_SCORING.exclOfVals, sumCapType = APP_SCORING.sumCapType, rowBtClause = APP_SCORING.rowBtClause, valsOfType = APP_SCORING.valsOfType, clauseExclusive = APP_SCORING.clauseExclusive;
  var tblWant = APP_SCORING.tblWant, scoreSetOfTable = APP_SCORING.scoreSetOfTable, clauseScoreSet = APP_SCORING.clauseScoreSet, clauseRaw = APP_SCORING.clauseRaw, qLegal = APP_SCORING.qLegal, scoreResolve = APP_SCORING.scoreResolve;
  var scoreUseQ = APP_SCORING.scoreUseQ, clauseScore = APP_SCORING.clauseScore, clauseAuto = APP_SCORING.clauseAuto, clauseExportScore = APP_SCORING.clauseExportScore, autoFillByChecks = APP_SCORING.autoFillByChecks, qWarn = APP_SCORING.qWarn, qWarnFromState = APP_SCORING.qWarnFromState;
  var rowSelState = APP_SCORING.rowSelState, rowSelTitle = APP_SCORING.rowSelTitle, evHasInput = APP_SCORING.evHasInput, rowVisibleForType = APP_SCORING.rowVisibleForType, clauseHasActiveDetail = APP_SCORING.clauseHasActiveDetail, evHasScoreInput = APP_SCORING.evHasScoreInput;
  var chHasScore = APP_SCORING.chHasScore, below30 = APP_SCORING.below30, t711RowEval = APP_SCORING.t711RowEval, t711RowFailText = APP_SCORING.t711RowFailText, T711_ROW_LABELS = APP_SCORING.T711_ROW_LABELS, t711RowLabel = APP_SCORING.t711RowLabel;
  var t711FailItems = APP_SCORING.t711FailItems, t711FailSummary = APP_SCORING.t711FailSummary, t711FailBannerInner = APP_SCORING.t711FailBannerInner, t711RefreshFailBox = APP_SCORING.t711RefreshFailBox, t711LocateCell = APP_SCORING.t711LocateCell, locatePrecheckAnchor = APP_SCORING.locatePrecheckAnchor;
  var t711MarkRow = APP_SCORING.t711MarkRow, recLinkIds = APP_SCORING.recLinkIds, recDataSig = APP_SCORING.recDataSig, recScoreSig = APP_SCORING.recScoreSig, recSnapBefore = APP_SCORING.recSnapBefore, recCommit = APP_SCORING.recCommit;
  var recSnapAfter = APP_SCORING.recSnapAfter, recClearSnap = APP_SCORING.recClearSnap, REC_PROV_MAX = APP_SCORING.REC_PROV_MAX, recClip = APP_SCORING.recClip, recProvPageAt = APP_SCORING.recProvPageAt, recProvExtract = APP_SCORING.recProvExtract;
  var recEviWrap = APP_SCORING.recEviWrap, recEviEnv = APP_SCORING.recEviEnv, recValText = APP_SCORING.recValText, recFieldSnapshot = APP_SCORING.recFieldSnapshot, recHeadColText = APP_SCORING.recHeadColText, recCellAtCol = APP_SCORING.recCellAtCol;
  var recRowCells = APP_SCORING.recRowCells, recRowLabel = APP_SCORING.recRowLabel, recMixLabel = APP_SCORING.recMixLabel, recMixCbLabel = APP_SCORING.recMixCbLabel, recFieldLabel = APP_SCORING.recFieldLabel, recFieldQuoteIdx = APP_SCORING.recFieldQuoteIdx;
  var recFieldRecord = APP_SCORING.recFieldRecord, REC_BID_SEQ = APP_SCORING.REC_BID_SEQ, recProvAdd = APP_SCORING.recProvAdd, recProvTime = APP_SCORING.recProvTime, recProvPageLabel = APP_SCORING.recProvPageLabel, REC_SRC_LABEL = APP_SCORING.REC_SRC_LABEL;
  var recFieldValDisp = APP_SCORING.recFieldValDisp, recFieldCurHTML = APP_SCORING.recFieldCurHTML, recFieldSearchBatch = APP_SCORING.recFieldSearchBatch, recFieldTableHTML = APP_SCORING.recFieldTableHTML, recProvPanel = APP_SCORING.recProvPanel, refreshProvStatus = APP_SCORING.refreshProvStatus;
  var mtHasData = APP_SCORING.mtHasData, attHasData = APP_SCORING.attHasData, t711Checked = APP_SCORING.t711Checked, t711DataIssue = APP_SCORING.t711DataIssue, ctlVal = APP_SCORING.ctlVal, chapterStat = APP_SCORING.chapterStat;
  var totals = APP_SCORING.totals, filledCount = APP_SCORING.filledCount, fillableCount = APP_SCORING.fillableCount, progressStats = APP_SCORING.progressStats, STARNAME = APP_SCORING.STARNAME, GRADE_RANK = APP_SCORING.GRADE_RANK, calcGradeInfo = APP_SCORING.calcGradeInfo;
  var gradeHintHTML = APP_SCORING.gradeHintHTML, refreshGradeHint = APP_SCORING.refreshGradeHint, syncDeclaredLevel = APP_SCORING.syncDeclaredLevel;

  /* ================= router ================= */
  /* 路由、首页与章节页渲染（自 app.js 拆出） */
  var CUR = { page: 'home' };
  var FLASH_ID = null;
  var APP_PAGES = window.GBAppPages({ app: __GB_APP });
  var parseHash = APP_PAGES.parseHash, go = APP_PAGES.go, renderClauseIfCurrent = APP_PAGES.renderClauseIfCurrent, route = APP_PAGES.route, renderTopMid = APP_PAGES.renderTopMid, refreshTopNav = APP_PAGES.refreshTopNav;
  var mfListRowsHTML = APP_PAGES.mfListRowsHTML, szZ = APP_PAGES.szZ, rvZ = APP_PAGES.rvZ, renderHome = APP_PAGES.renderHome, techTableHTML = APP_PAGES.techTableHTML, imgBoxHTML = APP_PAGES.imgBoxHTML;
  var compressImage = APP_PAGES.compressImage, applyPickedImage = APP_PAGES.applyPickedImage, pickImage = APP_PAGES.pickImage, renderNav = APP_PAGES.renderNav, refreshChapterMeta = APP_PAGES.refreshChapterMeta, renderChapter = APP_PAGES.renderChapter;
  /* ================= 本地识别填入（离线：Word/文本直接解析，图片走系统 OCR） ================= */
  var LASTIMP = null;

  function impBanner(id) {
    if (!LASTIMP || LASTIMP.id !== id) return '';
    var sideTxt = LASTIMP.side === 'r' ? '判定：住宅建筑'
      : LASTIMP.side === 'p' ? '判定：公共建筑' : '';   /* 无住宅/公建之分（如 5.1.1、5.2.1）就不显示 */
    var miss = (LASTIMP.miss && LASTIMP.miss.length) ? '；未识别到：' + LASTIMP.miss.map(esc).join('、') : '';
    var skip = (LASTIMP.skipped && LASTIMP.skipped.length) ? '；按类型跳过：' + LASTIMP.skipped.map(esc).join('、') : '';
    var peek = LASTIMP.peek ? '<i class="imp-peek">' + esc(LASTIMP.peek) + '</i>' : '';
    var html = '<div class="ev-note no-print imp-note"><b>识别</b>' +
      (sideTxt ? '<i class="imp-side">' + esc(sideTxt) + '</i>' : '') +
      '<span>已从《' + esc(LASTIMP.name) + '》' + (LASTIMP.appendOnly ? '追加 ' : '填入 ') + LASTIMP.n +
      (LASTIMP.appendOnly ? ' 行' : ' 项') + miss + skip +
      (LASTIMP.note ? '。' + esc(LASTIMP.note) : '') + peek + '</span></div>';
    if (LASTIMP.scoreAlert) {
      html += '<div class="ev-note no-print imp-note imp-score-alert"><b>得分提醒</b><span>' +
        esc(LASTIMP.scoreAlert) + '</span></div>';
    }
    return html;
  }

  /* ================= 本地识别规则（独立维护在 rules.js） =================
     这里注入状态/渲染能力，并取回 app.js 其余逻辑和测试钩子要继续使用的函数与常量。 */
  var LUX_FIX = [];   /* 本次导入里被规范值纠正过的项；与 rules.js 共用同一个数组 */
  var __RULES = window.GBRules({
    BY: BY,
    toast: toast, save: save, cs: cs,
    /* 表格行/计分辅助在 app/clause-tables.js 中初始化，晚于 rules 安装：这里用延迟转发，避免 rules 捕获到 undefined */
    tbSeq: function () { return tbSeq.apply(null, arguments); },
    addTbRow: function () { return addTbRow.apply(null, arguments); },
    btWant: function () { return btWant.apply(null, arguments); },
    clauseAuto: clauseAuto, clauseCap: clauseCap,
    renderClause: function () { return renderClause.apply(null, arguments); }, renderClauseIfCurrent: renderClauseIfCurrent,
    renderTopMid: renderTopMid, refreshTopNav: refreshTopNav,
    t728ScoreFromRate: function () { return t728ScoreFromRate.apply(null, arguments); },
    aiPct: function () { return aiPct.apply(null, arguments); },
    LUX_FIX: LUX_FIX,
    recEvi: recEviEnv,
    setLastImp: function (v) { LASTIMP = v; }
  });
  var IA_MISS_FILL = __RULES.IA_MISS_FILL;
  var IA_NAME = __RULES.IA_NAME;
  var IA_TABLE = __RULES.IA_TABLE;
  var IMP_COL = __RULES.IMP_COL;
  var IMP_RULES = __RULES.IMP_RULES;
  var P623_R = __RULES.P623_R;
  var T724 = __RULES.T724;
  var T724_K_ROWS = __RULES.T724_K_ROWS;
  var T724_RATE_SKIP = __RULES.T724_RATE_SKIP;
  var T724_SHGC_ROWS = __RULES.T724_SHGC_ROWS;
  var applyClauseImportRaw = __RULES.applyClauseImport;
  var fillKeepRadioBlocked = __RULES.fillKeepRadioBlocked;
  var becsParse = __RULES.becsParse;
  var besiParse = __RULES.besiParse;
  var clearIATableRaw = __RULES.clearIATable;
  var dayFillBlocks = __RULES.dayFillBlocks;
  var dayIs = __RULES.dayIs;
  var dayKind = __RULES.dayKind;
  var dayParse = __RULES.dayParse;
  var dupCol = __RULES.dupCol;
  var hv712ClimIdx = __RULES.hv712ClimIdx;
  var hv712ScopLimit = __RULES.hv712ScopLimit;
  var hv712ScopPick = __RULES.hv712ScopPick;
  var hvFill = __RULES.hvFill;
  var hvIs = __RULES.hvIs;
  var iaAppendRows = __RULES.iaAppendRows;
  var iaCheck521Row = __RULES.iaCheck521Row;
  var iaCover = __RULES.iaCover;
  var iaFillBoth = __RULES.iaFillBoth;
  var iaFmt = __RULES.iaFmt;
  var iaOver = __RULES.iaOver;
  var iaTier = __RULES.iaTier;
  var impClearIs = __RULES.impClearIs;
  var luxFill515 = __RULES.luxFill515;
  var luxFill727 = __RULES.luxFill727;
  var luxIs = __RULES.luxIs;
  var luxTarget = __RULES.luxTarget;
  var markImpCol = __RULES.markImpCol;
  var nextImpCol = __RULES.nextImpCol;
  var normDocText = __RULES.normDocText;
  var pbApply = __RULES.pbApply;
  var rules516 = __RULES.rules516;
  var rules517 = __RULES.rules517;
  var rules5210 = __RULES.rules5210;
  var rules5211 = __RULES.rules5211;
  var rules528 = __RULES.rules528;
  var rules529 = __RULES.rules529;
  var rules613 = __RULES.rules613;
  var rules614 = __RULES.rules614;
  var rules623 = __RULES.rules623;
  var rules624 = __RULES.rules624;
  var rules711 = __RULES.rules711;
  var rules712 = __RULES.rules712;
  var rules716 = __RULES.rules716;
  var rules724 = __RULES.rules724;
  var rules726 = __RULES.rules726;
  var rules727aux = __RULES.rules727aux;
  var rules728 = __RULES.rules728;
  var rules822 = __RULES.rules822;
  var rulesLux = __RULES.rulesLux;
  var rulesSnd = __RULES.rulesSnd;
  var sndCatOf = __RULES.sndCatOf;
  var sndFill514 = __RULES.sndFill514;
  var sndFill526 = __RULES.sndFill526;
  var sndFill527 = __RULES.sndFill527;
  var sndIs = __RULES.sndIs;
  var t711RecomputeSat = __RULES.t711RecomputeSat;
  var t711ApplyControl = __RULES.t711ApplyControl;
  var t724Climate = __RULES.t724Climate;
  var t724RatePct = __RULES.t724RatePct;
  var t726FanLimit = __RULES.t726FanLimit;
  var t726Fmt = __RULES.t726Fmt;
  var t726Num = __RULES.t726Num;
  var t726RateFromPair = __RULES.t726RateFromPair;
  var t726Recalc = __RULES.t726Recalc;
  var t726Score = __RULES.t726Score;
  var t726SyncScoreUI = __RULES.t726SyncScoreUI;
  var textHash = __RULES.textHash;
  var therm529ArtScore = __RULES.therm529ArtScore;
  var therm529Fill = __RULES.therm529Fill;
  var therm529Is = __RULES.therm529Is;
  var therm529NatScore = __RULES.therm529NatScore;
  var thermCond = __RULES.thermCond;
  var thermFill = __RULES.thermFill;
  var thermIs = __RULES.thermIs;
  var thermPadSlash = __RULES.thermPadSlash;
  var thermPos = __RULES.thermPos;

  /* 本地规则导入/清空时自动维护识别快照与来源记录，避免每条调用点都手写一遍 */
  function applyClauseImportWrap(id) {
    var ids = recLinkIds(id), before = recSnapBefore(ids), scBefore = scoreSnapStates(ids);
    var args = Array.prototype.slice.call(arguments);
    var evr = recEviWrap(id, function () { return applyClauseImportRaw.apply(null, args); });
    var r = evr.res;
    recSnapAfter(ids, before);
    var scoreAlert = scoreAlertText(scBefore, ids);
    if (scoreAlert) {
      if (r && typeof r === 'object') r.scoreAlert = scoreAlert;
      if (LASTIMP && LASTIMP.id === id) LASTIMP.scoreAlert = scoreAlert;
    }
    var li = (LASTIMP && LASTIMP.id === id) ? LASTIMP : null;
    var added = recProvAdd(ids, before, {
      name: args[2] || (li && li.name) || '文件',
      text: args[1] || '',
      meta: args[3] || {},
      evi: evr.evi,
      done: (li && li.done) || (r && r.done) || [],
      fails: (li && li.fails) || (r && r.fails) || [],
      note: (li && li.note) || '',
      count: (li && li.n) || (r && (r.n || r.hit)) || 0
    });
    if (added || scoreAlert) {
      /* applyClauseImportRaw 内部已经 save/render 过一次，但当时来源记录/得分提醒还没挂上，补一次 */
      save();
      renderClauseIfCurrent(id);
    }
    if (scoreAlert && !(args[4] && args[4].quiet)) toast('得分提醒：' + scoreAlert);
    return r;
  }
  var applyClauseImport = applyClauseImportWrap;
  function recClearProv(ids) {
    (ids || []).forEach(function (id) {
      var st = S && S.c && S.c[id];
      if (st) { delete st.recProv; delete st.recField; }
    });
  }
  function clearIATableWrap(id) {
    var ids = recLinkIds(id);
    var hadProv = false;
    ids.forEach(function (sid) {
      var st = S && S.c && S.c[sid];
      if (st && ((Array.isArray(st.recProv) && st.recProv.length) || (st.recField && Object.keys(st.recField).length))) hadProv = true;
    });
    var r = clearIATableRaw.apply(null, arguments);
    recClearSnap(ids);
    recClearProv(ids);
    if (hadProv) { save(); renderClauseIfCurrent(id); }
    return r;
  }
  var clearIATable = clearIATableWrap;

  if (GB_TEST_HOOKS) {
    try { window.__gbApplyClauseImport = applyClauseImport; window.__gbApplyImport = applyClauseImport; window.__gbApplyGuarded = function () { return impApplyGuarded.apply(null, arguments); }; } catch (e) { }

    try { window.__gbLoadOne = function () { return t724LoadOne.apply(null, arguments); }; window.__gbClearIA = clearIATable; window.__gbDropMany = function () { return dropMany.apply(null, arguments); }; } catch (e) { }
    try { window.__gbImportFile = function () { return importFile.apply(null, arguments); }; window.__gbEv = function (id) { var st = cs(id); return st ? st.ev : null; }; window.__gbSt = function (id) { var st = cs(id); return st || null; }; window.__gbRaw = clauseRaw; window.__gbDayParse = dayParse; window.__gbDayKind = dayKind; window.__gbImpBanner = impBanner; } catch (e) { }
  }

  /* ============ 智能识别（模型可配置）============
     一个入口吃 PDF / Word(.doc/.docx/.wps) / Excel(.xlsx/.xls/.et/.csv) / 图片(OCR) / DWG·DXF / 文本：
     先在本机抽文字（文件不出本机），再按「本地规则」或「你配置的模型」分派到各条文。
     模型直接返回结构化字段，本机只做范围校验和按规范表补标准值；模型没有任何执行/文件权限。 */
  /* 智能识别配置与条文直填（自 app.js 拆出） */
  var aiCancelRequested = false;
  var aiReadJob = '';
  var aiReadStage = '';
  var aiPanelInited = false;
  var APP_AI_DIRECT = window.GBAppAiDirect({ app: __GB_APP });
  var AI_STORE = APP_AI_DIRECT.AI_STORE, AI_PROMPT_VER = APP_AI_DIRECT.AI_PROMPT_VER, aiModelCache = APP_AI_DIRECT.aiModelCache, AI_PRESETS = APP_AI_DIRECT.AI_PRESETS, AI_NAMES = APP_AI_DIRECT.AI_NAMES, aiCfgLoad = APP_AI_DIRECT.aiCfgLoad;
  var aiCfgSave = APP_AI_DIRECT.aiCfgSave, aiEnsureDom = APP_AI_DIRECT.aiEnsureDom, aiSaveKeyChanged = APP_AI_DIRECT.aiSaveKeyChanged, aiLoadFields = APP_AI_DIRECT.aiLoadFields, aiRefreshSecretHint = APP_AI_DIRECT.aiRefreshSecretHint, aiOpenPane = APP_AI_DIRECT.aiOpenPane, aiOpen = APP_AI_DIRECT.aiOpen;
  var aiReadFields = APP_AI_DIRECT.aiReadFields, aiPanelCfgDiffers = APP_AI_DIRECT.aiPanelCfgDiffers, aiReadOpts = APP_AI_DIRECT.aiReadOpts, curReadOpts = APP_AI_DIRECT.curReadOpts, readDocsNow = APP_AI_DIRECT.readDocsNow, aiSyncFields = APP_AI_DIRECT.aiSyncFields;
  var aiLog = APP_AI_DIRECT.aiLog, AI_ALLOWED = APP_AI_DIRECT.AI_ALLOWED, AI_LIMIT = APP_AI_DIRECT.AI_LIMIT, aiNum = APP_AI_DIRECT.aiNum, aiPct = APP_AI_DIRECT.aiPct, aiName = APP_AI_DIRECT.aiName;
  var aiDirect516 = APP_AI_DIRECT.aiDirect516, aiDirect515 = APP_AI_DIRECT.aiDirect515, aiDirect514 = APP_AI_DIRECT.aiDirect514, aiDirect511 = APP_AI_DIRECT.aiDirect511, aiDirect517 = APP_AI_DIRECT.aiDirect517, aiDirect528 = APP_AI_DIRECT.aiDirect528;
  var hasMixedConclusion = APP_AI_DIRECT.hasMixedConclusion, aiDirect529 = APP_AI_DIRECT.aiDirect529, aiDirectApplyRaw = APP_AI_DIRECT.aiDirectApplyRaw, aiDirectApply = APP_AI_DIRECT.aiDirectApply, aiDirect5210 = APP_AI_DIRECT.aiDirect5210;
  /* ============ 表单类条文：按报告自己的标签填，不预设字段名 ============
     模型只输出 {报告标签: 值}，标签从 ev 里自动生成（题干/选项/表格表头），
     软件按标签对回具体输入框。6.1.2 / 6.1.3 / 6.1.4 / 6.2.3 用这套，后面扩条文不用再写字段映射。 */
  /* 智能识别表格落位与模型条目合并（自 app.js 拆出） */
  var APP_AI_TABLES = window.GBAppAiTables({ app: __GB_APP });
  var AI_FORM_IDS = APP_AI_TABLES.AI_FORM_IDS, AI_FORM_CACHE = APP_AI_TABLES.AI_FORM_CACHE, aiFormClean = APP_AI_TABLES.aiFormClean, aiFormNorm = APP_AI_TABLES.aiFormNorm, aiFormTargets = APP_AI_TABLES.aiFormTargets, aiFormSpecText = APP_AI_TABLES.aiFormSpecText;
  var aiFormPick = APP_AI_TABLES.aiFormPick, aiFormNum = APP_AI_TABLES.aiFormNum, aiFillForm = APP_AI_TABLES.aiFillForm, aiWriteTableRows = APP_AI_TABLES.aiWriteTableRows, aiHmNum = APP_AI_TABLES.aiHmNum, aiHmTypeRow = APP_AI_TABLES.aiHmTypeRow;
  var aiWriteHmTable = APP_AI_TABLES.aiWriteHmTable, aiHmPost = APP_AI_TABLES.aiHmPost, aiWriteThermal = APP_AI_TABLES.aiWriteThermal, aiWriteLoad724 = APP_AI_TABLES.aiWriteLoad724, aiWrite728 = APP_AI_TABLES.aiWrite728, ai724Post = APP_AI_TABLES.ai724Post;
  var ai728Post = APP_AI_TABLES.ai728Post, aiWrite921 = APP_AI_TABLES.aiWrite921, ai921Post = APP_AI_TABLES.ai921Post, ai613Post = APP_AI_TABLES.ai613Post, ai712Post = APP_AI_TABLES.ai712Post, ai726Post = APP_AI_TABLES.ai726Post;
  var ai7210Post = APP_AI_TABLES.ai7210Post, ai623Score = APP_AI_TABLES.ai623Score, aiDirectForm = APP_AI_TABLES.aiDirectForm, aiMergeObj = APP_AI_TABLES.aiMergeObj, aiStableSig = APP_AI_TABLES.aiStableSig, aiMergeModelItems = APP_AI_TABLES.aiMergeModelItems;
  var aiCommitDirect = APP_AI_TABLES.aiCommitDirect;
  /* ===== 智能识别覆盖保护：模型直填 / 模型摘录文字 / 纯本地引擎都先对比再写 ===== */
  /* 智能识别覆盖保护与导入守卫（自 app.js 拆出） */
  var APP_AI_PROTECT = window.GBAppAiProtect({ app: __GB_APP });
  var aiClauseManual = APP_AI_PROTECT.aiClauseManual, aiDirectApplyGuarded = APP_AI_PROTECT.aiDirectApplyGuarded, aiApplyTextScopeGuarded = APP_AI_PROTECT.aiApplyTextScopeGuarded, applyAiTextGuarded = APP_AI_PROTECT.applyAiTextGuarded, impApplyGuardedAsync = APP_AI_PROTECT.impApplyGuardedAsync, aiAutoLocalGuarded = APP_AI_PROTECT.aiAutoLocalGuarded;
  var aiApplyModelItems = APP_AI_PROTECT.aiApplyModelItems, aiHitsMerge = APP_AI_PROTECT.aiHitsMerge, aiChunkText = APP_AI_PROTECT.aiChunkText, AI_RULES = APP_AI_PROTECT.AI_RULES, aiClauseList = APP_AI_PROTECT.aiClauseList, AI_SPEC = APP_AI_PROTECT.AI_SPEC;
  var aiSpecText = APP_AI_PROTECT.aiSpecText, aiGuess = APP_AI_PROTECT.aiGuess, aiAutoLocal = APP_AI_PROTECT.aiAutoLocal, aiDoneMap = APP_AI_PROTECT.aiDoneMap, aiSupplementTouched = APP_AI_PROTECT.aiSupplementTouched, aiVisionOK = APP_AI_PROTECT.aiVisionOK;
  var aiModelChars = APP_AI_PROTECT.aiModelChars, aiExcerpt = APP_AI_PROTECT.aiExcerpt, aiPromptFocus = APP_AI_PROTECT.aiPromptFocus, aiPdfPageTexts = APP_AI_PROTECT.aiPdfPageTexts, aiPickVisionPages = APP_AI_PROTECT.aiPickVisionPages, aiPrompt = APP_AI_PROTECT.aiPrompt;
  var aiParseJson = APP_AI_PROTECT.aiParseJson, aiCancelRead = APP_AI_PROTECT.aiCancelRead, aiRun = APP_AI_PROTECT.aiRun, aiExtractChunk = APP_AI_PROTECT.aiExtractChunk, aiSleep = APP_AI_PROTECT.aiSleep, aiExtractChunkRetry = APP_AI_PROTECT.aiExtractChunkRetry;
  var aiExtractVision = APP_AI_PROTECT.aiExtractVision, aiExtractVisionRetry = APP_AI_PROTECT.aiExtractVisionRetry, aiProcessFiles = APP_AI_PROTECT.aiProcessFiles, impDeepClone = APP_AI_PROTECT.impDeepClone, impCopyCtx = APP_AI_PROTECT.impCopyCtx, impSnapStates = APP_AI_PROTECT.impSnapStates;
  var impRestoreStates = APP_AI_PROTECT.impRestoreStates, impBlankVal = APP_AI_PROTECT.impBlankVal, impFmtVal = APP_AI_PROTECT.impFmtVal, impFieldLabels = APP_AI_PROTECT.impFieldLabels, impFieldLabel = APP_AI_PROTECT.impFieldLabel, clauseManuallyEdited = APP_AI_PROTECT.clauseManuallyEdited;
  var scoreSnapStates = APP_AI_PROTECT.scoreSnapStates, scoreSlotName = APP_AI_PROTECT.scoreSlotName, scoreAlertText = APP_AI_PROTECT.scoreAlertText, impDiffStates = APP_AI_PROTECT.impDiffStates, impDryConflicts = APP_AI_PROTECT.impDryConflicts, impKeepMergeState = APP_AI_PROTECT.impKeepMergeState;
  var impCountAdds = APP_AI_PROTECT.impCountAdds, impAskConflict = APP_AI_PROTECT.impAskConflict, IMP_CONFLICT = APP_AI_PROTECT.IMP_CONFLICT, showImpConflict = APP_AI_PROTECT.showImpConflict, closeImpConflict = APP_AI_PROTECT.closeImpConflict, impApplyGuarded = APP_AI_PROTECT.impApplyGuarded;
  var importFile = APP_AI_PROTECT.importFile;

  /* ============ 多文件识别面板（7.2.4 / 5.2.10） ============ */
  /* 多文件识别面板与拖拽导入（自 app.js 拆出） */
  var IMP = { id: '', scope: '', files: [], busy: false, snapshot: null, snapIds: null, postSnapshot: null, autoRun: false, ownerDoc: null };
  var APP_MULTIFILE = window.GBAppMultifile({ app: __GB_APP });
  var impMode = APP_MULTIFILE.impMode, impHintHTML = APP_MULTIFILE.impHintHTML, impFileWarnList = APP_MULTIFILE.impFileWarnList, renderImpList = APP_MULTIFILE.renderImpList, updateImpStat = APP_MULTIFILE.updateImpStat, openImp = APP_MULTIFILE.openImp;
  var closeImp = APP_MULTIFILE.closeImp, addImpPaths = APP_MULTIFILE.addImpPaths, runImp = APP_MULTIFILE.runImp, undoImp = APP_MULTIFILE.undoImp, bindImp = APP_MULTIFILE.bindImp, hasFiles = APP_MULTIFILE.hasFiles;
  var impZone = APP_MULTIFILE.impZone, looksReportDrag = APP_MULTIFILE.looksReportDrag, clearDrag = APP_MULTIFILE.clearDrag, dropMany = APP_MULTIFILE.dropMany;

  /* 5.2.11：可调节遮阳面积比例 = 可控遮阳调节措施面积 ÷ 有阳光直射的外窗和幕墙透明部分面积 × 100 */
  /* 条文详情渲染与输入联动（自 app.js 拆出） */
  var APP_RENDER = window.GBAppRender({ app: __GB_APP });
  var t5211CalcPct = APP_RENDER.t5211CalcPct, renderClause = APP_RENDER.renderClause, autoSize = APP_RENDER.autoSize, taPill = APP_RENDER.taPill, taCount = APP_RENDER.taCount, autoSizeAll = APP_RENDER.autoSizeAll;

  var SEARCH_STATE = { idx: null, hit: null, active: -1, rows: [] };
  var APP_SEARCH = window.GBAppSearchTables({
    state: SEARCH_STATE,
    getState: function () { return S; },
    BY: BY,
    CHMAP: CHMAP,
    CS: CS,
    btOK: function () { return btOK.apply(null, arguments); },
    btWant: function () { return btWant.apply(null, arguments); },
    bt528On: function () { return bt528On.apply(null, arguments); },
    clauseAuto: clauseAuto,
    clauseCap: clauseCap,
    cs: cs,
    esc: esc,
    go: go,
    grpMaxAt: grpMaxAt,
    num: num,
    optsExclIdx: function () { return optsExclIdx.apply(null, arguments); },
    optsSingle: function () { return optsSingle.apply(null, arguments); },
    preCondHTML: preCondHTML,
    PRE_COND: PRE_COND,
    SPECIAL: SPECIAL,
    RANGE_ROWS: RANGE_ROWS,
    r1: r1,
    refreshTopNav: refreshTopNav,
    rowBtClause: rowBtClause,
    rowHid: rowHid,
    rowMax: rowMax,
    spanSum: spanSum,
    t715On: t715On,
    tblGroupHeads: tblGroupHeads,
    toast: toast,
    view: view
  });
  var buildIndex = APP_SEARCH.buildIndex, escRe = APP_SEARCH.escRe, markSeg = APP_SEARCH.markSeg, snippetFor = APP_SEARCH.snippetFor, doSearch = APP_SEARCH.doSearch, emptyHint = APP_SEARCH.emptyHint, openSearch = APP_SEARCH.openSearch, closeSearch = APP_SEARCH.closeSearch, runSearch = APP_SEARCH.runSearch, moveActive = APP_SEARCH.moveActive, openHit = APP_SEARCH.openHit, focusHit = APP_SEARCH.focusHit, mergeGrid = APP_SEARCH.mergeGrid, tblColgroup = APP_SEARCH.tblColgroup, stTables = APP_SEARCH.stTables, t715Eval = APP_SEARCH.t715Eval, t715PartSums = APP_SEARCH.t715PartSums, t715SyncMix = APP_SEARCH.t715SyncMix, t715HintHTML = APP_SEARCH.t715HintHTML, scoreTableHTML = APP_SEARCH.scoreTableHTML, scoreTableCore = APP_SEARCH.scoreTableCore, refreshTot = APP_SEARCH.refreshTot, syncClauseScoreUI = APP_SEARCH.syncClauseScoreUI, T715_NAMES = APP_SEARCH.T715_NAMES;
  var APP_ROWOPS = window.GBAppClauseTables({
    getState: function () { return S; },
    getCur: function () { return CUR; },
    BY: BY,
    cs: cs,
    esc: esc,
    normDocText: normDocText,
    recCommit: recCommit,
    recEviWrap: recEviWrap,
    recScoreSig: recScoreSig,
    renderClause: renderClause,
    rules724: rules724,
    rules728: rules728,
    save: save,
    spanSum: spanSum,
    t711RowEval: t711RowEval,
    t711RowFailText: t711RowFailText,
    t726Num: t726Num,
    taPill: taPill,
    textHash: textHash,
    toast: toast
  });
  var btWant = APP_ROWOPS.btWant, btOK = APP_ROWOPS.btOK, tbSeq = APP_ROWOPS.tbSeq, tbSpan = APP_ROWOPS.tbSpan, iaRowKeys = APP_ROWOPS.iaRowKeys, t724Order = APP_ROWOPS.t724Order, t724NextId = APP_ROWOPS.t724NextId, add724Table = APP_ROWOPS.add724Table, del724Table = APP_ROWOPS.del724Table, t724TableHTML = APP_ROWOPS.t724TableHTML, t724LoadPrefix = APP_ROWOPS.t724LoadPrefix, t724TableHasData = APP_ROWOPS.t724TableHasData, t724TakeTable = APP_ROWOPS.t724TakeTable, t724SetName = APP_ROWOPS.t724SetName, t724MoveLoadKeys = APP_ROWOPS.t724MoveLoadKeys, t724NameFromText = APP_ROWOPS.t724NameFromText, t724NameFromFile = APP_ROWOPS.t724NameFromFile, t724ScoreFromRate = APP_ROWOPS.t724ScoreFromRate, t724LoadRateOf = APP_ROWOPS.t724LoadRateOf, t724AllLoadRates = APP_ROWOPS.t724AllLoadRates, t724RescoreLoad = APP_ROWOPS.t724RescoreLoad, t724LoadDup = APP_ROWOPS.t724LoadDup, t724MarkLoad = APP_ROWOPS.t724MarkLoad, t724LoadOne = APP_ROWOPS.t724LoadOne, t724ExportRows = APP_ROWOPS.t724ExportRows, t728Order = APP_ROWOPS.t728Order, t728NextId = APP_ROWOPS.t728NextId, add728Table = APP_ROWOPS.add728Table, del728Table = APP_ROWOPS.del728Table, t728Prefix = APP_ROWOPS.t728Prefix, t728BldKey = APP_ROWOPS.t728BldKey, t728PctKey = APP_ROWOPS.t728PctKey, t728TableHTML = APP_ROWOPS.t728TableHTML, t728ExportRows = APP_ROWOPS.t728ExportRows, t728ScoreFromRate = APP_ROWOPS.t728ScoreFromRate, t728RateOf = APP_ROWOPS.t728RateOf, t728AllRates = APP_ROWOPS.t728AllRates, t728Rescore = APP_ROWOPS.t728Rescore, t728TableHasData = APP_ROWOPS.t728TableHasData, t728TakeTable = APP_ROWOPS.t728TakeTable, t728TakeTableForFile = APP_ROWOPS.t728TakeTableForFile, t728Dup = APP_ROWOPS.t728Dup, t728Mark = APP_ROWOPS.t728Mark, t728One = APP_ROWOPS.t728One, cloneInsCells = APP_ROWOPS.cloneInsCells, addTbRow = APP_ROWOPS.addTbRow, delTbRow = APP_ROWOPS.delTbRow, optsSingle = APP_ROWOPS.optsSingle, optsExclIdx = APP_ROWOPS.optsExclIdx, mixSingleKeys = APP_ROWOPS.mixSingleKeys, evalHTML = APP_ROWOPS.evalHTML, SINGLE_ITEM_SETS = APP_ROWOPS.SINGLE_ITEM_SETS, REGION_RE = APP_ROWOPS.REGION_RE;
  var bldControlHintHTML = APP_ROWOPS.bldControlHintHTML, t724RateFields = APP_ROWOPS.t724RateFields, t724SetRateFromPair = APP_ROWOPS.t724SetRateFromPair, t724RateConflict = APP_ROWOPS.t724RateConflict, t728RateFields = APP_ROWOPS.t728RateFields, t728SetRateFromPair = APP_ROWOPS.t728SetRateFromPair, t728RateConflict = APP_ROWOPS.t728RateConflict;
  var APP_EXPLANATION = window.GBAppExplanation({
    BY: BY,
    CHMAP: CHMAP,
    D: D,
    ORDER: ORDER,
    cs: cs,
    esc: esc,
    go: go,
    view: view
  });
  var expInline = APP_EXPLANATION.expInline, expFormulaHtml = APP_EXPLANATION.expFormulaHtml, expCellHtml = APP_EXPLANATION.expCellHtml, expFigureHtml = APP_EXPLANATION.expFigureHtml, expTableHtml = APP_EXPLANATION.expTableHtml, expClause = APP_EXPLANATION.expClause, expHtml = APP_EXPLANATION.expHtml, renderExp = APP_EXPLANATION.renderExp, STD_UPDATES = APP_EXPLANATION.STD_UPDATES;
  /* ================= events ================= */
  /* 全局点击/输入/变更事件（自 app.js 拆出） */
  var APP_EVENTS = window.GBAppEvents({ app: __GB_APP });
  var openTxView = APP_EVENTS.openTxView;

  /* ================= export ================= */

  /* 导出/导入基础桥接（自 app.js 拆出） */
  var PENDING_IMPORT = null;
  var APP_EXPORT_IMPORT = window.GBAppExportImport({ app: __GB_APP });
  var download = APP_EXPORT_IMPORT.download, reportIOCtx = APP_EXPORT_IMPORT.reportIOCtx, ioMod = APP_EXPORT_IMPORT.ioMod, buildFills = APP_EXPORT_IMPORT.buildFills, parseDocxReport = APP_EXPORT_IMPORT.parseDocxReport, parsePdfReport = APP_EXPORT_IMPORT.parsePdfReport;
  var applyImported = APP_EXPORT_IMPORT.applyImported, importSummary = APP_EXPORT_IMPORT.importSummary, openImportPreview = APP_EXPORT_IMPORT.openImportPreview, importIntoNewTab = APP_EXPORT_IMPORT.importIntoNewTab, importReport = APP_EXPORT_IMPORT.importReport;
  if (GB_TEST_HOOKS) {
    window.__gbSanitize = sanitizeState;         // 调试钩子：数据体检
    window.__gbApplyFile = function () { return applyFile.apply(null, arguments); };             // 调试钩子：喂 .gbr 文本
    window.__gbImportReport = parseDocxReport;   // 调试钩子：直接喂 xml
    window.__gbApplyImported = applyImported;    // 调试钩子：直接套用解析结果
    window.__gbParsePdf = parsePdfReport;        // 调试钩子：直接喂 PDF 文本
    window.__gbFills = buildFills;   // 调试/测试钩子
  }

  var PRECHECK_STATE = { mode: 'export', target: 'self', chk: null };
  var APP_EXPORTCHECK = window.GBAppExportCheck({
    state: PRECHECK_STATE,
    getState: function () { return S; },
    save: function () { return save(); },
    BY: BY,
    CS: CS,
    ORDER: ORDER,
    attHasData: attHasData,
    calcGradeInfo: calcGradeInfo,
    clauseScore: clauseScore,
    clauseExportScore: clauseExportScore,
    cs: cs,
    ctlVal: ctlVal,
    esc: esc,
    GRADE_RANK: GRADE_RANK,
    evHasInput: evHasInput,
    mtHasData: mtHasData,
    qLegal: qLegal,
    qWarnFromState: qWarnFromState,
    r1: r1,
    recDataSig: recDataSig,
    recScoreSig: recScoreSig,
    rowSelState: rowSelState,
    safeExportBuild: safeExportBuild,
    showExportDone: showExportDone,
    szAreaInfo: function () { return szAreaInfo.apply(null, arguments); },
    szAreaNum: function () { return szAreaNum.apply(null, arguments); },
    szAutoBasic: function () { return szAutoBasic.apply(null, arguments); },
    szZ: szZ,
    t711DataIssue: t711DataIssue,
    t711FailItems: t711FailItems,
    t711FailSummary: t711FailSummary,
    t724AllLoadRates: t724AllLoadRates,
    t724RateConflict: t724RateConflict,
    t724ScoreFromRate: t724ScoreFromRate,
    t726Fmt: t726Fmt,
    t728AllRates: t728AllRates,
    t728RateConflict: t728RateConflict,
    t728ScoreFromRate: t728ScoreFromRate,
    toast: toast,
    totals: totals
  });
  var exportPrecheck = APP_EXPORTCHECK.exportPrecheck, precheckHTML = APP_EXPORTCHECK.precheckHTML, showPrecheck = APP_EXPORTCHECK.showPrecheck, closePrecheck = APP_EXPORTCHECK.closePrecheck, syncSzBasicFromAuto = APP_EXPORTCHECK.syncSzBasicFromAuto, precheckStamp = APP_EXPORTCHECK.precheckStamp, precheckModeText = APP_EXPORTCHECK.precheckModeText, precheckLevelText = APP_EXPORTCHECK.precheckLevelText, precheckReportText = APP_EXPORTCHECK.precheckReportText, copyPrecheckList = APP_EXPORTCHECK.copyPrecheckList, exportPrecheckDocx = APP_EXPORTCHECK.exportPrecheckDocx, collectMaterialsSummary = APP_EXPORTCHECK.collectMaterialsSummary, exportMaterialsSummary = APP_EXPORTCHECK.exportMaterialsSummary;

  /* 回归测试出口：test/regress.js 用，只在页面里读写内存状态，不碰文件 */
  /* ===== 导出完成弹层：列出本次生成的文件，提供打开文件夹 / 直接打开文档 ===== */
  var expDoneState = { dir: '', paths: [] };
  function exportBaseName(p) { return String(p || '').split(/[\\/]/).pop() || ''; }
  function closeExportDone() {
    var root = document.getElementById('expDone');
    if (root) root.hidden = true;
  }
  function copyExportedPaths() {
    var list = (expDoneState.paths || []).filter(Boolean);
    var text = list.length ? list.join('\n') : String(expDoneState.dir || '');
    if (!text) return;
    function done(ok) {
      toast(ok ? (list.length > 1 ? '已复制 ' + list.length + ' 个文件路径' : '已复制导出路径') : '复制失败，请检查剪贴板权限');
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { }
      document.body.removeChild(ta);
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else fallback();
  }
  function openExportedFile(p) {
    if (!(window.GBApi && window.GBApi.exportOpenFile)) { toast('打开文档需在桌面版中使用'); return; }
    window.GBApi.exportOpenFile({ path: p }).then(function (r) {
      if (!r || !r.ok) toast('打开文档失败：' + ((r && r.error) || '未知错误'));
    }).catch(function (e) { toast('打开文档失败：' + ((e && e.message) || e)); });
  }
  function openExportedDir() {
    if (!expDoneState.dir) return;
    if (!(window.GBApi && window.GBApi.exportOpenDir)) { toast('打开文件夹需在桌面版中使用'); return; }
    window.GBApi.exportOpenDir({ dir: expDoneState.dir }).then(function (r) {
      if (!r || !r.ok) toast('打开文件夹失败：' + ((r && r.error) || '未知错误'));
    }).catch(function (e) { toast('打开文件夹失败：' + ((e && e.message) || e)); });
  }
  function showExportDone(files, dir, opts) {
    expProgHideSticky();
    var o = opts || {};
    var list = (files || []).filter(function (f) { return f && f.ok !== false && f.path; });
    if (!list.length) return;
    var root = document.getElementById('expDone');
    var body = document.getElementById('expDoneBody');
    if (!root || !body) {
      toast('已导出 ' + list.length + ' 份到：' + (dir || ''));
      return;
    }
    if (!dir && list[0] && list[0].path) dir = String(list[0].path).replace(/[\\/][^\\/]+$/, '');
    expDoneState.dir = dir || '';
    expDoneState.paths = list.map(function (f) { return String(f.path || ''); }).filter(Boolean);
    var html = '';
    if (dir) html += '<div class="exp-done-dir">导出位置：' + esc(dir) + '</div>';
    html += '<div class="exp-done-list">' + list.map(function (f) {
      var p = String(f.path || ''), nm = exportBaseName(p);
      return '<div class="exp-done-item"><span class="exp-done-ico">DOCX</span>' +
        '<div class="exp-done-info"><b>' + esc(nm) + '</b><span>' + esc(p) + '</span></div>' +
        '<button class="btn sm ghost" type="button" data-exp-open="' + esc(p) + '">直接打开文档</button></div>';
    }).join('') + '</div>';
    if (o.note) html += '<div class="exp-done-note">' + esc(o.note) + '</div>';
    var failed = o.failed || [];
    if (failed.length) {
      html += '<div class="exp-done-warn">以下报告未导出：' +
        failed.map(function (f) { return esc(exportBaseName(f.path) || String(f.kind || '报告')) + '（' + esc(f.error || '未完成') + '）'; }).join('；') + '</div>';
    }
    body.innerHTML = html;
    var sum = document.getElementById('expDoneSum');
    if (sum) sum.textContent = '已导出 ' + list.length + ' 份';
    var tip = document.getElementById('expDoneTip');
    if (tip) tip.textContent = failed.length ? ('成功 ' + list.length + ' 份，其余未导出') : '文件已保存到本机';
    root.hidden = false;
  }
  function exportDoneFromAll(r) {
    var files = (r.files || []).filter(function (f) { return f && f.ok; });
    var failed = (r.files || []).filter(function (f) { return f && !f.ok; });
    var extra = '';
    if (r.overwritten && r.overwritten.length) extra = '已覆盖 ' + r.overwritten.length + ' 个旧文件。';
    else if (r.renamed && r.renamed.length) extra = '旧文件已保留，部分新文件已自动改名。';
    showExportDone(files, r.dir || '', { note: extra, failed: failed });
  }

  /* 导出数据构建统一兜底：老存档/异常结构抛错时给明确提示，不再点击后无反应 */
  function fmtExportError(e) { return String((e && e.message) || e || '未知错误'); }
  function logExportError(stage, e) {
    try {
      if (window.console && console.error) console.error('[导出] ' + stage + '失败：' + fmtExportError(e) + (e && e.stack ? '\n' + e.stack : ''));
    } catch (e2) { }
  }
  function safeExportBuild(stage, fn) {
    try { return { ok: true, value: fn() }; }
    catch (e) {
      logExportError(stage, e);
      toast('生成' + stage + '失败：' + fmtExportError(e) + '。请检查当前项目数据，或重新打开存档后再试');
      return { ok: false, error: fmtExportError(e) };
    }
  }
  function safeExportPrecheck(kind) {
    try { return exportPrecheck(kind); }
    catch (e) {
      logExportError('导出前检查', e);
      toast('导出前检查失败：' + fmtExportError(e) + '。请检查当前项目数据，或重新打开存档后再试');
      return null;
    }
  }

  function doExportDocx() {
    var built = safeExportBuild('自评估报告数据', function () {
      var fills = buildFills();
      var base = String((S.project && S.project.name) || '绿建项目').replace(/[\\/:*?"<>|]/g, '').trim() || '绿建项目';
      return { fills: fills, semantic: selfSemanticData(), fileName: base + '_预评价自评估报告.docx' };
    });
    if (!built.ok) return;
    toast('正在按模板生成报告…');
    window.GBApi.exportDocx(built.value)
      .then(function (r) {
        if (r && r.ok) {
          var extra = r.skipped ? ('有 ' + r.skipped + ' 处重叠或空内容未写入。') : '';
          extra += tplExportNote(r);
          showExportDone([{ path: r.path }], r.dir || '', { note: extra });
        } else if (r && !r.canceled && r.error) toast('导出失败：' + r.error);
      })
      .catch(function (e) {
        toast('导出失败：' + ((e && e.message) || e));
      });
  }

  function tplExportNote(r) {
    if (!r || !r.template || r.template.builtin) return '';
    var st = r.stats || {};
    var bits = [];
    if (st.fields) bits.push('识别字段 ' + st.fields + ' 项');
    if (st.placeholders) bits.push('占位符 ' + st.placeholders + ' 个');
    if (st.clauseRows) bits.push('条文 ' + st.clauseRows + ' 行');
    var out = '（模板：' + r.template.name + (bits.length ? '；' + bits.join('、') : '') + '）';
    if (st.leftover && st.leftover.length) {
      out += '；未识别占位符 ' + st.leftover.length + ' 个：' + st.leftover.slice(0, 4).join('、');
    }
    return out;
  }

  /* ================= 深圳绿色专篇（设计阶段）导出：项目概况 1~9 + 五（一）～（三） ================= */
  /* 深圳专篇导出、模板语义与建筑说明识别（自 app.js 拆出） */
  var APP_SZ = window.GBAppSz({ app: __GB_APP });
  var szClean = APP_SZ.szClean, szGradeNum = APP_SZ.szGradeNum, szNumStr = APP_SZ.szNumStr, szRound1 = APP_SZ.szRound1, szReadCell = APP_SZ.szReadCell, szUnitTxt = APP_SZ.szUnitTxt;
  var szSentence = APP_SZ.szSentence, szMixText = APP_SZ.szMixText, sz527Values = APP_SZ.sz527Values, szTableSpecial = APP_SZ.szTableSpecial, szTableLines = APP_SZ.szTableLines, szClauseNarrativeLegacy = APP_SZ.szClauseNarrativeLegacy;
  var szClauseNarrative = APP_SZ.szClauseNarrative, szClauseMaterials = APP_SZ.szClauseMaterials, sz521Num = APP_SZ.sz521Num, sz521Worst = APP_SZ.sz521Worst, sz521PM = APP_SZ.sz521PM, szPm25Mg = APP_SZ.szPm25Mg;
  var sz521Row = APP_SZ.sz521Row, szAutoBasic = APP_SZ.szAutoBasic, szBuildShenzhenData = APP_SZ.szBuildShenzhenData, rvOneLine = APP_SZ.rvOneLine, rvUnits = APP_SZ.rvUnits, rvUnitLines = APP_SZ.rvUnitLines;
  var rvBuildReviewData = APP_SZ.rvBuildReviewData, tplProjectInfo = APP_SZ.tplProjectInfo, tplSemanticClauses = APP_SZ.tplSemanticClauses, tplStarLabel = APP_SZ.tplStarLabel, selfSemanticData = APP_SZ.selfSemanticData, szSemanticData = APP_SZ.szSemanticData;
  var rvSemanticData = APP_SZ.rvSemanticData, szAreaInfo = APP_SZ.szAreaInfo, szAreaNum = APP_SZ.szAreaNum, szNormDescField = APP_SZ.szNormDescField, szExtractDescLocal = APP_SZ.szExtractDescLocal, szApplyDesc = APP_SZ.szApplyDesc, exportShenzhen = APP_SZ.exportShenzhen;
  var doExportShenzhen = APP_SZ.doExportShenzhen, exportReview = APP_SZ.exportReview, doExportReview = APP_SZ.doExportReview, setExportMenu = APP_SZ.setExportMenu, exportAllItems = APP_SZ.exportAllItems, expPick = APP_SZ.expPick;
  var expProgHideSticky = APP_SZ.expProgHideSticky, expProgShowSticky = APP_SZ.expProgShowSticky, expProgressText = APP_SZ.expProgressText, expProgressHandle = APP_SZ.expProgressHandle, expFmtTime = APP_SZ.expFmtTime, expFmtSize = APP_SZ.expFmtSize;
  var expTargetNames = APP_SZ.expTargetNames, expConflictMap = APP_SZ.expConflictMap, expRenderTarget = APP_SZ.expRenderTarget, expRender = APP_SZ.expRender, expShowLoadError = APP_SZ.expShowLoadError, expLoadDir = APP_SZ.expLoadDir;
  var expClosePicker = APP_SZ.expClosePicker, openExpPicker = APP_SZ.openExpPicker, expConfirmExport = APP_SZ.expConfirmExport, doExportAllLegacy = APP_SZ.doExportAllLegacy, doExportAll = APP_SZ.doExportAll, exportAll = APP_SZ.exportAll;
  var exportDocx = APP_SZ.exportDocx, openReportCheck = APP_SZ.openReportCheck;

  /* ================= 文件 ================= */
  /* 保存去抖按文档隔离：只拦同一份文档 700ms 内的重复触发（快捷键/按钮同时触发），
     不能把切换到另一份文档后的保存也吞掉 */
  /* 文件、多标签与规范入口（自 app.js 拆出） */
  var APP_FILES = window.GBAppFiles({ app: __GB_APP });
  var saveGuard = APP_FILES.saveGuard, serializeOf = APP_FILES.serializeOf, curView = APP_FILES.curView, serialize = APP_FILES.serialize, parseReport = APP_FILES.parseReport, applyFile = APP_FILES.applyFile;
  var updateTitle = APP_FILES.updateTitle, baseName = APP_FILES.baseName, normFilePathKey = APP_FILES.normFilePathKey, docName = APP_FILES.docName, docDirty = APP_FILES.docDirty, refreshSaveTag = APP_FILES.refreshSaveTag;
  var renderTabs = APP_FILES.renderTabs, stashDoc = APP_FILES.stashDoc, gotoHash = APP_FILES.gotoHash, switchScrollTimer = APP_FILES.switchScrollTimer, switchSeq = APP_FILES.switchSeq, cancelSwitchScroll = APP_FILES.cancelSwitchScroll;
  var switchDoc = APP_FILES.switchDoc, restoreDocView = APP_FILES.restoreDocView, findDocByFilePath = APP_FILES.findDocByFilePath, addReportTab = APP_FILES.addReportTab, openInto = APP_FILES.openInto, closeDoc = APP_FILES.closeDoc;
  var bindTabs = APP_FILES.bindTabs, bindDesktopPath = APP_FILES.bindDesktopPath, fileNew = APP_FILES.fileNew, fileOpen = APP_FILES.fileOpen, fileSave = APP_FILES.fileSave, openReportText = APP_FILES.openReportText;
  var openReportPath = APP_FILES.openReportPath, blankFieldVal = APP_FILES.blankFieldVal, stateTouched = APP_FILES.stateTouched, docTouched = APP_FILES.docTouched, isWindowBlank = APP_FILES.isWindowBlank, pushWinLabel = APP_FILES.pushWinLabel;

  /* ================= 使用说明 / 免责声明 / 自动备份恢复 ================= */
  try {
    if (GB_TEST_HOOKS) window.__gbTest = {
      t715PartSums: function (st) { return t715PartSums(BY['7.2.15'], st); },
      t715SyncMix: function (st, mode) { return t715SyncMix(BY['7.2.15'], st, mode); },
      markSeg: markSeg,
      /* 临时给某条填上评分明细/手选分再判黄，判完还原，不影响正在编辑的报告 */
      qWarn: function (id, scores, q) {
        var had = Object.prototype.hasOwnProperty.call(S.c, id), old = S.c[id];
        S.c[id] = { s: scores || [], q: (q == null ? '' : String(q)), ql: 's', att: [[]] };
        try { return qWarn(BY[id]); }
        finally { if (had) S.c[id] = old; else delete S.c[id]; }
      },
      normScores: function (obj) { normScores(obj); return obj; },
      /* 回归用：带 skip 的本地识别，验证“模型写过的条文不再重复跑” */
      autoLocal: function (text, skip) { return aiAutoLocal(text, 'test.png', {}, skip || null); },
      doneMap: function (hits) { return aiDoneMap(hits); },
      aiHitsMerge: aiHitsMerge,
      aiSupplementTouched: aiSupplementTouched,
      besiParse: besiParse,
      becsParse: becsParse,
      rules711: function (txt, set, src, col) { return rules711(txt, set || {}, src || null, col || 5); },
      rules724: function (txt, ctx) {
        var set = {};
        var res = rules724(txt, set, ctx || { replace: true, col: 5 });
        return { set: set, res: res };
      },
      rules728: function (txt) {
        var set = {};
        var res = rules728(txt, set);
        return { set: set, res: res };
      },
      clauseRaw: clauseRaw,
      num: num,
      normNumText: normNumText,
      FREE_TEXT_MAX: FREE_TEXT_MAX,
      clipFreeText: clipFreeText,
      clauseScore: clauseScore,
      clauseExportScore: clauseExportScore,
      clauseScoreSet: function (id) { var cc = BY[id]; return cc ? clauseScoreSet(cc) : null; },
      t711Sat: t711RecomputeSat,
      t724HasData: t724TableHasData,
      t724AllLoadRates: t724AllLoadRates,
      t724RescoreLoad: t724RescoreLoad,
      t728HasData: t728TableHasData,
      t728AllRates: t728AllRates,
      t728Rescore: t728Rescore,
      /* 回归用：按界面「增加一行」的规则克隆某条模板行的单元格结构 */
      insCells: function (id, bi, ri) {
        var c = BY[id], b = c && c.ev && c.ev[bi];
        return (b && b.r && b.r[ri]) ? cloneInsCells(b.r[ri]) : null;
      },
      /* 只测「截断后对半重试」这条分支：cfg 用假的，测试里会把 GBApi.aiChat 换成本地桩 */
      aiExtract: function (text, chat) {
        return aiExtractChunk({ model: 'test-stub', base: 'http://stub', key: '' }, text, 'test.txt', {}, { i: 1, n: 1 }, 0, chat);
      },
      /* 回归/排查用：把模型条目原样走一遍合并与落表，返回中间结果 */
      aiApplyProbe: function (items, _unused, rawText) {
        var list = Array.isArray(items) ? items : [items];
        var mm = aiMergeModelItems(list);
        var dbg = {
          len: list.length, id: list[0] && list[0].clause,
          allowed: !!(list[0] && AI_ALLOWED[String(list[0].clause || '').trim()]),
          tablesIn: (list[0] && Array.isArray(list[0].tables)) ? list[0].tables.length : -1,
          mergedCount: mm.length
        };
        var m = mm[0];
        if (!m) return { merged: 0, dbg: dbg };
        var r = null, e = '';
        try { r = aiDirectApply(m.clause, m, 'probe', rawText || ''); } catch (x) { e = String(x); }
        return { clause: m.clause, tables: (m.tables || []).length, res: r, err: e };
      },
      clause: function (id) { var c = BY[id]; return c ? { id: c.id, type: c.type, cap: clauseCap(c), max: c.max } : null; },
      totals: totals,
      calcGradeInfo: calcGradeInfo,
      filledCount: filledCount,
      fillableCount: fillableCount,
      progressStats: progressStats,
      recSnapBefore: recSnapBefore,
      recSnapAfter: recSnapAfter,
      szData: szBuildShenzhenData,
      szNarrative: function (id) { return szClauseNarrative(BY[id], cs(id)); },
      szAutoBasic: szAutoBasic,
      szExtractDesc: szExtractDescLocal,
      szApplyDesc: szApplyDesc,
      szZ: szZ,
      szAreaInfo: szAreaInfo,
      tplProjectInfo: tplProjectInfo,
      sz521: sz521Row,
      rvData: rvBuildReviewData,
      rvZ: rvZ,
      rvSetProj: function (o) {
        o = o || {};
        Object.keys(o).forEach(function (k) {
          if (k === 'rv') { var R = rvZ(); Object.keys(o.rv || {}).forEach(function (kk) { R[kk] = o.rv[kk]; }); }
          else S.project[k] = o[k];
        });
        return { project: S.project, rv: rvZ() };
      },
      ctlVal: ctlVal,
      sanitizeState: sanitizeState,
      exportPrecheck: exportPrecheck,
      t711DataIssue: t711DataIssue,
      below30: below30,
      evHasInput: evHasInput,
      chHas: function (code) { return chHasScore(CS.filter(function (c) { return c.ch === code; })); },
      chFloor: function (code) { var ch = CHMAP[code]; return ch ? ch.eff * 0.3 : 0; },
      evGet: function (id, key) { var st = cs(id); return st && st.ev ? st.ev[key] : undefined; },
      formSpec: function (id) { return aiFormTargets(id); },
      clauseCount: function () { return Object.keys(BY).length; },
      /* 多标签 / 保存 / 效果图竞态回归用 */
      docList: function () {
        return DOCS.map(function (d, i) {
          var st = d.S || {};
          return {
            i: i, active: i === ACTIVE, file: st.file || '', name: docName(d),
            sig: d.sig || '', dirty: docDirty(i), forcedDirty: !!d.forcedDirty, sigDirty: !!d._sigDirty,
            curSig: typeof d._curSig === 'string' ? d._curSig : null
          };
        });
      },
      hasUnsaved: function () { return hasUnsaved(); },
      docDirty: function (i) { return docDirty(i); },
      docClose: function (i) { closeDoc(i); },
      stateTouched: stateTouched,
      docNew: fileNew,
      openInto: openInto,
      docSwitch: switchDoc,
      docSave: function (as) { fileSave(!!as); },
      docSetFile: function (i, p) {
        if (DOCS[i] && DOCS[i].S) { DOCS[i].S.file = p || ''; DOCS[i]._bodyDirty = true; updateTitle(); }
      },
      docScene: function (i, idx) {
        var d = DOCS[i], im = d && d.S && d.S.scene && d.S.scene['img' + idx];
        return im ? { name: im.name || '', len: String(im.data || '').length } : null;
      },
      imageTo: function (i, idx, dataUrl, name) {
        return applyPickedImage(DOCS[i], idx, dataUrl, name);
      },
      pickImage: pickImage,
      touch: save,
      flush: flush,
      autoSnap: function () {
        return { saving: !!AUTO.saving, saveSeq: AUTO.saveSeq, waiting: AUTO.settled.length, localOnly: !!AUTO.localOnly };
      },
      lastImp: function () { return LASTIMP; },
      impOpen: openImp,
      impAdd: addImpPaths,
      impFiles: function () { return IMP.files; },
      expHtml: function (id) { return expHtml(id); },
      materialsData: collectMaterialsSummary,
      exportMaterials: exportMaterialsSummary
    };
  } catch (e) { }

  /* 使用说明、备份恢复与模板管理（自 app.js 拆出） */
  var APP_HELP = window.GBAppHelp({ app: __GB_APP });
  var HELP_SEEN_KEY = APP_HELP.HELP_SEEN_KEY, helpSeenGet = APP_HELP.helpSeenGet, helpFmtTime = APP_HELP.helpFmtTime, helpFmtSize = APP_HELP.helpFmtSize, loadHelpBackups = APP_HELP.loadHelpBackups, tplState = APP_HELP.tplState;
  var tplAiConfigured = APP_HELP.tplAiConfigured, tplAiLine = APP_HELP.tplAiLine, tplFmtTime = APP_HELP.tplFmtTime, tplFmtSize = APP_HELP.tplFmtSize, tplKindData = APP_HELP.tplKindData, tplErrMsg = APP_HELP.tplErrMsg;
  var TPL_AI_USE_KEY = APP_HELP.TPL_AI_USE_KEY, tplAiUseLoad = APP_HELP.tplAiUseLoad, tplAiUseSave = APP_HELP.tplAiUseSave, renderExportTplNote = APP_HELP.renderExportTplNote, loadTplList = APP_HELP.loadTplList, setTplKind = APP_HELP.setTplKind;
  var openTemplateManager = APP_HELP.openTemplateManager, closeTemplateManager = APP_HELP.closeTemplateManager, renderTemplateManager = APP_HELP.renderTemplateManager, handleTplAction = APP_HELP.handleTplAction, openHelp = APP_HELP.openHelp, closeHelp = APP_HELP.closeHelp;
  var importPreviewVisible = APP_HELP.importPreviewVisible, last = APP_HELP.last, hasDocs = APP_HELP.hasDocs, hasLegacy = APP_HELP.hasLegacy, syncNavTop = APP_HELP.syncNavTop, bindStickyHeader = APP_HELP.bindStickyHeader;

  /* ================= boot ================= */
  bindImp();
  bindStickyHeader();
  /* ================= 退出确认 + 界面记忆 ================= */
  /* 退出确认与界面记忆（自 app.js 拆出） */
  var APP_EXIT = window.GBAppExit({ app: __GB_APP });
  var uiWhereText = APP_EXIT.uiWhereText, bindClosePrompt = APP_EXIT.bindClosePrompt, applyScrollTo = APP_EXIT.applyScrollTo;

  /* ================= 条文范例库（GB/T 50378-2024）：结构化逻辑在 snippets-50378.js ================= */
  var SN503 = window.GBSnippets50378({
    BY: BY, ORDER: ORDER, CH: CH,
    getState: function () { return S; },
    getDocs: function () { return DOCS; },
    getActive: function () { return ACTIVE; },
    toast: toast, save: save, cs: cs, switchDoc: switchDoc, route: route, tbSeq: tbSeq,
    parseReport: parseReport, parseDocxReport: parseDocxReport, parsePdfReport: parsePdfReport
  });
  var sn503ProjectBtType = SN503.sn503ProjectBtType, snSerialize503Ev = SN503.snSerialize503Ev, snSerialize503Att = SN503.snSerialize503Att, sn503FormatEv = SN503.sn503FormatEv, sn503AttDisplay = SN503.sn503AttDisplay, sn503ApplyValue = SN503.sn503ApplyValue, sn503SnapForSnippet = SN503.sn503SnapForSnippet, sn503RestoreSnippet = SN503.sn503RestoreSnippet, sn503CleanSnippet = SN503.sn503CleanSnippet, sn503DisplayText = SN503.sn503DisplayText, sn503MapsFromState = SN503.sn503MapsFromState;
  function init503Snippets() {
    if (!window.GBSnippets || !window.GBSnippets.mount) return;
    window.GBSnippets.mount({
      toast: toast,
      getProjectName: function () { return String((S.project && S.project.name) || '').trim(); },
      getBuildingType: function () { return sn503ProjectBtType(S.project && S.project.type); },
      validClauseIds: function () { return new Set(ORDER); },
      chapterTitles: function () { return CH.map(function (ch) { return ch.name; }).filter(Boolean); },
      getValue: function (cid, kind) {
        if (BY[cid] && BY[cid].preNo) return '';
        var st0 = S.c && S.c[cid];
        if (!st0 || typeof st0 !== 'object') return '';
        if (kind === 'att') return snSerialize503Att(st0.att);
        return snSerialize503Ev(st0.ev, st0);
      },
      snapshot: function (cid, kind) {
        return sn503SnapForSnippet(cid, kind);
      },
      restore: function (snap, post) {
        return sn503RestoreSnippet(snap, post);
      },
      applyValue: function (cid, kind, text, mode, maxRows, opts) {
        return sn503ApplyValue(cid, kind, text, mode, maxRows, opts);
      },
      cleanSnippetText: function (kind, text) { return sn503CleanSnippet(kind, text); },
      displayText: function (kind, cid, text) { return sn503DisplayText(kind, cid, text); },
      extractCurrentReport: function () { return sn503MapsFromState(S); },
      parseGbrText: function (txt) {
        try {
          var pr = parseReport(txt);
          if (!pr) return { ok: false, projectName: '', ev: {}, att: {} };
          return Object.assign({ ok: true }, sn503MapsFromState(pr));
        } catch (e) {
          return { ok: false, error: String((e && e.message) || e), projectName: '', ev: {}, att: {} };
        }
      },
      parseDocxXml: function (xml) {
        try {
          var pr = parseDocxReport(xml);
          if (!pr || pr.valid === false) return { ok: false, error: (pr && pr.error) || '不是本软件导出的报告', projectName: '', ev: {}, att: {} };
          return Object.assign({ ok: true }, sn503MapsFromState(pr));
        } catch (e) {
          return { ok: false, error: String((e && e.message) || e), projectName: '', ev: {}, att: {} };
        }
      },
      parsePdfText: function (text) {
        try {
          var pr = parsePdfReport(text);
          if (!pr) return { ok: false, projectName: '', ev: {}, att: {} };
          var maps = sn503MapsFromState(pr);
          var cnt = Object.keys(maps.ev).length + Object.keys(maps.att).length;
          if (!cnt) return { ok: false, projectName: maps.projectName, ev: {}, att: {} };
          return Object.assign({ ok: true }, maps);
        } catch (e) {
          return { ok: false, error: String((e && e.message) || e), projectName: '', ev: {}, att: {} };
        }
      }
    });
    if (GB_TEST_HOOKS && window.__gbTest) {
      window.__gbTest.sn503 = {
        serializeEv: snSerialize503Ev,
        serializeAtt: snSerialize503Att,
        formatEv: sn503FormatEv,
        formatAtt: sn503AttDisplay,
        applyValue: sn503ApplyValue,
        snapshot: sn503SnapForSnippet,
        restore: sn503RestoreSnippet,
        getValue: function (cid, kind) {
          var st0 = S.c && S.c[cid];
          if (!st0) return '';
          return kind === 'att' ? snSerialize503Att(st0.att) : snSerialize503Ev(st0.ev, st0);
        },
        mapsFromState: sn503MapsFromState
      };
    }
  }
  init503Snippets();

  bindTabs();
  bindClosePrompt();
  if (window.GBTextClean && window.GBTextClean.bindTextareaAutoClean) {
    window.GBTextClean.bindTextareaAutoClean(document, function () {
      toast('已自动合并 PDF 断行（Ctrl+Shift+V 可原样粘贴）');
    }, function (changed) {
      toast(changed ? '已整理 PDF 断行' : '当前文本没有需要合并的断行');
    });
  }
  window.addEventListener('hashchange', route);

  /* 先恢复上次打开的一整组标签，再渲染。
     页面回到当前标签上次停留的页面；.gbr 文件里自带 view，打开文件时再按文件里的 view 跳。 */
  var docsRestored = false;
  var recoveryNotice = '', v2ParseFailedIds = [];
  function noteV2Recovery(r) {
    var mainFailed = (r && Array.isArray(r.failed)) ? r.failed.filter(function (x) { return x && x.id; }).map(function (x) { return String(x.id); }) : [];
    var parseFailed = v2ParseFailedIds.filter(function (id) { return !!id; });
    var parts = [];
    if (r && r.recoveryError) parts.push(String(r.recoveryError));
    if (parseFailed.length) parts.push('有 ' + parseFailed.length + ' 个自动存档标签内容无法解析，原文件已保留不会删除；可重启软件重试');
    else if (mainFailed.length && !(r && r.recoveryError)) parts.push('有 ' + mainFailed.length + ' 个自动存档标签恢复失败，原文件已保留不会删除；可重启软件重试');
    recoveryNotice = parts.join('；');
    if (parseFailed.length && window.GBApi && window.GBApi.autosaveProtect) {
      try {
        var p = window.GBApi.autosaveProtect(parseFailed.slice());
        if (p && p.catch) p.catch(function () { });
      } catch (eProt) { }
    }
  }
  function applyDocsRaw(raw) {
    if (!raw) return false;
    try {
      var d = JSON.parse(raw);
      if (!d || !d.docs || !d.docs.length) return false;
      var list = d.docs.filter(function (x) { return x && x.S && typeof x.S === 'object'; })
        .map(function (x) {
          var h = (typeof x.hash === 'string' && /^#\//.test(x.hash)) ? x.hash : '#/';
          return newDocEntry(sanitizeState(x.S), x.sig || '', h, +x.scroll || 0);
        });
      if (!list.length) return false;
      DOCS = list;
      ACTIVE = Math.max(0, Math.min(list.length - 1, d.active || 0));
      S = DOCS[ACTIVE].S;   /* sanitizeState 已补齐 c / project / tech / scene */
      sigSaved = DOCS[ACTIVE].sig || '';
      docsRestored = true;
      return true;
    } catch (e) { return false; }
  }
  /* 主进程 v2 按标签存档：每个标签带自己的正文 body 与元数据，未改动标签正文直接复用 */
  function applyDocsV2(r) {
    v2ParseFailedIds = [];
    if (!r || !Array.isArray(r.docs) || !r.docs.length) return false;
    try {
      var list = [];
      r.docs.forEach(function (x) {
        if (!x || typeof x.body !== 'string') { if (x && x.id) v2ParseFailedIds.push(String(x.id)); return; }
        try {
          var st = sanitizeState(JSON.parse(x.body));
          /* 兼容旧自动存档：正文里缺 file 时用主进程清单里的 file 补回绑定路径 */
          if (!st.file && x.file) st.file = String(x.file);
          var h = (typeof x.hash === 'string' && /^#\//.test(x.hash)) ? x.hash : '#/';
          /* 主进程在清单丢失/损坏或缺少该标签 meta 时会返回 sig:''、dirty:true；
             即使旧存档没带 dirty，只要缺失签名且正文已有内容/绑定路径，也按未保存恢复 */
          var sig0 = (typeof x.sig === 'string') ? x.sig : '';
          var force0 = x.dirty === true || (!sig0 && stateTouched(st));
          list.push(newDocEntry(st, sig0, h, +x.scroll || 0, x.id, x.body, force0));
        } catch (e) { if (x && x.id) v2ParseFailedIds.push(String(x.id)); }
      });
      if (!list.length) return false;
      DOCS = list;
      ACTIVE = Math.max(0, Math.min(list.length - 1, r.active || 0));
      S = DOCS[ACTIVE].S;
      sigSaved = DOCS[ACTIVE].sig || '';
      docsRestored = true;
      return true;
    } catch (e) { return false; }
  }
  /* 桌面主窗口先读主进程的自动存档（v2 按标签文件 / 旧版 autosave.json）；没有/读失败再退回 localStorage 旧存档 */
  async function restoreDocs() {
    if (FRESH || SHARED_TEMP) return;      /* 空白/共享分区临时窗口不继承已有窗口的标签 */
    var loaded = false;
    if (window.GBApi && window.GBApi.autosaveGet) {
      try {
        var r = await window.GBApi.autosaveGet();
        if (r && r.ok) AUTO.enabled = true;
        else if (r && r.local) AUTO.localOnly = true;   /* 副窗口：只有本窗口内存存档，关窗即丢 */
        else if (r && r.error) recoveryNotice = '本机自动存档读取失败：' + r.error + '；已尽量恢复可用内容，请尽快手动保存';
        if (r && r.ok && r.format === 2) {
          loaded = applyDocsV2(r);
          if (r.recoveryError || (Array.isArray(r.failed) && r.failed.length) || v2ParseFailedIds.length) noteV2Recovery(r);
        } else if (r && r.ok && r.content) loaded = applyDocsRaw(r.content);
      } catch (e) { }
    }
    if (!loaded) {
      try { loaded = applyDocsRaw(localStorage.getItem(KEY_DOCS)); } catch (e) { }
    }
  }
  (async function boot() {
    await restoreDocs();
    var bootHash = (DOCS[ACTIVE] && DOCS[ACTIVE].hash) || '#/';
    if (!/^#\//.test(bootHash)) bootHash = '#/';
    if ((location.hash || '#/') !== bootHash) {
      /* 用 replaceState 静默改 hash，避免修改 hash 触发 hashchange + 下方 route() 重复渲染两次 */
      try { history.replaceState(null, '', bootHash); }
      catch (e) { location.hash = bootHash; }
    }

    DOCS.forEach(function (d, i) {
      if (!d || !d.S) return;
      /* 旧数据按当前模板收口；原本「已保存」的基线跟着挪到新内容，已改未存的仍然算未保存 */
      var before = dataSigOf(d.S);
      normScores(d.S);
      var after = dataSigOf(d.S);
      var oldBase = (i === ACTIVE) ? sigSaved : (d.sig || '');
      var nextBase = oldBase;
      if (before !== after) {
        if (oldBase && (oldBase === before || oldBase === after || legacySigSame(oldBase, before))) nextBase = after;
      } else if (legacySigSame(oldBase, after)) {
        /* 旧版稀疏数组造成的签名差异：内容其实没变，基线跟到规范化后的签名，避免一打开就显示“已存本机”/关闭时总问保存 */
        nextBase = after;
      }
      if (i === ACTIVE) sigSaved = nextBase;
      else if (nextBase !== d.sig) d.sig = nextBase;
      if (before !== after || nextBase !== oldBase) d._bodyDirty = true;
      d._curSig = after; d._sigDirty = false;
    });
    route();
    var bootScroll = (DOCS[ACTIVE] && DOCS[ACTIVE].scroll) || 0;
    if (bootScroll) applyScrollTo(bootScroll);
    /* 首次渲染会补默认值，渲染完再定“已保存”基准；恢复出的 forcedDirty 标签不能在这里被记成已保存 */
    if (!sigSaved && !(DOCS[ACTIVE] && DOCS[ACTIVE].forcedDirty)) markSaved();
    updateTitle();
    refreshSaveTag();
    if (recoveryNotice) {
      try {
        if (GB_TEST_HOOKS) window.__gbRecoveryNotice = recoveryNotice;
        if (typeof toastAction === 'function') toastAction(recoveryNotice, '知道了', null, 12000);
        else toast(recoveryNotice);
      } catch (eRN) { }
    }

    /* 带文件启动（命令行 / 新窗口）：打开该报告；已有标签时另开一个标签 */
    var openArg = '';
    try { openArg = new URLSearchParams(location.search).get('open') || ''; } catch (e) { openArg = ''; }
    if (openArg) openReportPath(openArg, function () { flushAppBootQueue(); });
    else flushAppBootQueue();
    /* 首次使用自动打开说明与免责声明；测试环境和临时空白窗口不弹 */
    try {
      if (!GB_TEST_HOOKS && !FRESH && !helpSeenGet()) setTimeout(openHelp, 450);
    } catch (eHelp) { }
  })();



/* ================= 联网更新（模块 app/update-ui.js，共享 flush() 以便安装前可靠落盘） ================= */
  window.GBUpdateUI({ flush: flush });
})();

/* 启动时静默检查一次：有新版就在“更新”按钮上标出来 */
(function () {
  function setVerBadge(ver) {
    var vb = document.getElementById('verBadge');
    if (vb && ver) {
      vb.textContent = '官方版 v' + ver;
      vb.title = '官方发布版本标识；非官方修改版不代表作者';
      vb.hidden = false;
    }
  }
  /* 离线/未配置更新源也要显示官方版本号：主进程随窗口上下文同步带来本地版本，不依赖联网或 update:info 成功 */
  setVerBadge(window.GBWindowContext && window.GBWindowContext.appVersion);
  if (!(window.GBApi && window.GBApi.update)) return;
  var btn = document.getElementById('btnUpdate');
  if (!btn) return;
  setTimeout(function () {
    window.GBApi.update.info().then(function (info) {
      setVerBadge(info && info.version);
      var c = (info && info.cfg) || {};
      var configured = (c.mode === 'url' && c.manifestUrl) || (c.mode !== 'url' && c.owner && c.repo);
      if (!configured) return;
      return window.GBApi.update.check().then(function (r) {
        if (r && r.ok && r.info && r.info.hasUpdate) {
          btn.textContent = '\u27f3 \u6709\u65b0\u7248';
          btn.classList.add('has-new');
          btn.title = '\u53d1\u73b0\u65b0\u7248\u672c v' + r.info.version + '\uff0c\u70b9\u51fb\u67e5\u770b';
          if (window.GBUpdatePrompt) {
            window.GBUpdatePrompt.show(r.info, r.current, function (info, current) {
              if (window.__openUpdateFound) window.__openUpdateFound(info, current, true);
            });
          }
        }
      });
    }).catch(function () { });
  }, 1500);
})();
