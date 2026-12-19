/* 绿色建筑自评估报告生成系统 v1.0
   GB/T 50378-2019（2024年版）· 预评价
   纯前端 · 本机自动存档（主进程 autosave.json / localStorage）· 四级页面 */
(function () {
  'use strict';

  var D = window.GB_DATA;
  var KEY = 'gbrpt_gb50378_2024_v1';
  /* 主进程再次启动时开的「全新窗口」：带 ?fresh=1。
     这类窗口一律不读、也不写本机存档（localStorage 是 file:// 共享的），
     关掉即丢弃，绝不会把已有窗口的数据顶掉。 */
  var FRESH = /[?&]fresh=1(&|$)/.test(location.search || '');
  /* 回归测试钩子只在测试入口（?__test=1）下暴露；生产页面不挂 window.__gb* 调试接口 */
  var GB_TEST_HOOKS = /[?&]__test=1(&|$)/.test(location.search || '');
  var CH = D.chapters, CS = D.clauses;
  var BY = {}, ORDER = [], CHMAP = {};
  CS.forEach(function (c) { BY[c.id] = c; ORDER.push(c.id); });
  CH.forEach(function (c) { CHMAP[c.code] = c; });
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
    try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }
  function themeApply(t, persist) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    if (persist) { try { localStorage.setItem(THEME_KEY, t); } catch (e) { } }
    var b = document.getElementById('btnTheme');
    if (b) {
      var dark = t === 'dark';
      b.textContent = dark ? '☀ 日间' : '🌙 夜间';
      b.title = dark ? '切换到日间模式' : '切换到夜间模式';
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
  })();

  /* ================= state ================= */
  /* 深圳绿色专篇（设计阶段）项目概况 / 基本规定补充字段，存 S.project.sz */
  var SZ_KEYS = ['addr', 'status', 'invest', 'greenTarget', 'landArea', 'areaTotal', 'areaAbove', 'areaBelow',
    'floorsAbove', 'floorsBelow', 'height', 'depth',
    'decoPub', 'decoRes', 'envelopeImprove', 'loadReduce', 'wallAir', 'slabAir', 'slabImpact',
    'pollutantReduce', 'airTight', 'carbon', 'greenMat', 'energyIdx', 'waterGrade', 'dailyWater'];
  var RV_KEYS = ['designUnit', 'consultUnit', 'reviewUnit', 'star'];
  var S = sanitizeState(load() || { project: {}, c: {} });

  /* ---- 单窗口多文档：每份报告一个标签，同一窗口内切换 ---- */
  var KEY_DOCS = 'gbrpt_docs_v1';
  /* 桌面主窗口：主进程按标签拆文件存档，不受 localStorage 5MB 配额限制（启动成功后置 enabled）
     localOnly：副窗口/临时窗口没有主进程存档，只用本窗口内存，关闭即丢（不再写 localStorage） */
  var AUTO = { enabled: false, clearedLocal: false, localOnly: false, saving: false, saveSeq: 0, saveErr: '', settled: [] };
  var docIdSeq = 0;
  function newDocId() {
    docIdSeq++;
    return 'd' + Date.now().toString(36) + '_' + docIdSeq.toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }
  /* 标签对象的统一构造：缓存当前正文 JSON 与内容签名，未改动标签不重复序列化 */
  function newDocEntry(st, sig, hash, scroll, id, body) {
    var d = {
      id: id || newDocId(), S: st, sig: sig || '',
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
      if (x.project[k] != null && typeof x.project[k] !== 'string') x.project[k] = String(x.project[k]);
    });
    if (!x.project.sz || typeof x.project.sz !== 'object' || Array.isArray(x.project.sz)) x.project.sz = {};
    SZ_KEYS.forEach(function (k) {
      if (x.project.sz[k] != null && typeof x.project.sz[k] !== 'string') x.project.sz[k] = String(x.project.sz[k]);
    });
    if (!x.project.rv || typeof x.project.rv !== 'object' || Array.isArray(x.project.rv)) x.project.rv = {};
    RV_KEYS.forEach(function (k) {
      if (x.project.rv[k] != null && typeof x.project.rv[k] !== 'string') x.project.rv[k] = String(x.project.rv[k]);
    });
    if (!x.tech) x.tech = {};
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
        else st.att = st.att.map(function (r) { return Array.isArray(r) ? r : []; });
      }
      ['q', 'ql', 'v'].forEach(function (k) {
        if (st[k] != null && typeof st[k] === 'object') st[k] = '';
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
    });
    return x;
  }

  function load() {
    if (FRESH) return null;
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
      if (hit) { try { w.done(); } catch (e) { } }
      else keep.push(w);
    });
    AUTO.settled = keep;
    if (seq !== AUTO.saveSeq) return;
    AUTO.saving = false;
    AUTO.saveErr = err ? saveErrText(err) : '';
    refreshSaveTag();
    if (!err) { try { pushWinLabel(); } catch (e) { } }
  }
  function flush() {
    clearTimeout(saveTimer);
    sanitizeState(S);      /* 落盘前再体检一次，坏结构绝不写进本机存档 */
    if (FRESH) {   /* 临时窗口不落本机存档，只提示 */
      AUTO.saving = false;
      refreshSaveTag();
      return Promise.resolve(true);
    }
    /* 副窗口（主进程返回 local）：这份报告只存在本窗口内存里，关窗即丢。
       再往 localStorage 写没有意义，而且带效果图时几 MB 就会超 5MB 配额，
       会把已经成功的 .gbr 保存伪装成「保存失败」。 */
    if (AUTO.localOnly) {
      AUTO.saving = false;
      AUTO.saveErr = '';
      refreshSaveTag();
      return Promise.resolve(true);
    }
    var seq = ++AUTO.saveSeq;
    AUTO.saving = true; AUTO.saveErr = '';
    refreshSaveTag();      /* 写盘结果回来前显示“正在保存”，不能提前显示“已存本机” */
    /* 关窗前要等这次写入真的落盘，所以这里给一个“落盘或超时”的承诺；
       普通编辑时的 flush() 不看返回值，行为不变。 */
    var settled = new Promise(function (resolve) {
      var waiter = null;
      var t = setTimeout(function () {
        if (waiter) { var qi = AUTO.settled.indexOf(waiter); if (qi >= 0) AUTO.settled.splice(qi, 1); }
        resolve(true);
      }, 3000);
      waiter = { seq: seq, done: function () { clearTimeout(t); resolve(true); } };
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
          scroll: (i === ACTIVE) ? (forgetView ? 0 : Math.round(window.scrollY || window.pageYOffset || 0)) : (d.scroll || 0)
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
    AUTO.saveErr = '';
    refreshSaveTag();
    refreshProvStatus();
    var d = DOCS[ACTIVE];
    if (d) { d._bodyDirty = true; d._curSig = null; d._sigDirty = true; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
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
  }
  function hasUnsaved() {
    var d = DOCS[ACTIVE];
    if (!d) return false;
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
    if (!st.att) st.att = [];
    return st;
  }

  /* ================= helpers ================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function r1(n) { return Math.round(n); }   /* 条文得分按整数计分；总分 Q 在 totals() 里保留一位小数 */
  function clearToastTimer() { clearTimeout(toastEl._h); toastEl._h = null; }
  function toast(msg) {
    clearToastTimer();
    toastAction._expire = null;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    toastEl._h = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }
  function toastAction(msg, btnText, onAct, ms, onExpire) {
    clearToastTimer();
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
  function snapshotClauses(ids) {
    var out = {};
    (ids || []).forEach(function (id) {
      var st = S && S.c && S.c[id];
      out[id] = st ? JSON.stringify(st) : '';
    });
    return out;
  }
  function undoSnapshotChanged(snap) {
    return Object.keys(snap || {}).some(function (id) {
      var st = S && S.c && S.c[id];
      return (st ? JSON.stringify(st) : '') !== snap[id];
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
    if (!force && !undoSnapshotChanged(snap)) return false;
    var seq = ++UNDO_SEQ;
    var docId = DOCS[ACTIVE] ? DOCS[ACTIVE].id : '';
    UNDO_LAST = { seq: seq, snap: snap, docId: docId };
    toastAction(msg, '撤销', function () {
      if (!UNDO_LAST || UNDO_LAST.seq !== seq) return;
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
        if (!window.confirm('这次撤销属于另一份报告，是否切回原报告并撤销？')) {
          UNDO_LAST = null;
          return;
        }
        switchDoc(idx);
      }
      if (!UNDO_LAST || UNDO_LAST.seq !== seq) return;
      var s = UNDO_LAST.snap;
      UNDO_LAST = null;
      restoreUndoSnapshot(s);
    }, 8000, function () {
      if (UNDO_LAST && UNDO_LAST.seq === seq) UNDO_LAST = null;
    });
    return true;
  }
  function spanSum(cells) { var n = 0; for (var i = 0; i < cells.length; i++) n += cells[i].s || 1; return n; }
  function dateStr() {
    var d = new Date();
    function p(n) { return n < 10 ? '0' + n : n; }
    return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }

  /* ================= scoring ================= */
  function rowMax(row) {
    if (!row || row.length < 2) return 0;
    var cell = row[row.length - 2];
    var v = String(cell && cell.v != null ? cell.v : '').replace(/[^\d.]/g, '');
    return v ? parseFloat(v) : 0;
  }
  function clauseCap(c) { return (c.st && c.st.t) ? c.st.t : (c.full || 0); }

  /* ---- 「款」的分组：模板里同一款的高标准档（如 5.2.7 撞击声 4 分档）用末列 hid 合并，
     这些行属于上一款，不单独存分、也不能和上一款相加 ---- */
  function rowHid(row) {
    var lc = row && row[row.length - 1];
    return !!(lc && lc.hid);
  }
  /* 每行所属款的款首行号；表头延续格返回 -1（没有可填位置） */
  function tblGroupHeads(rows) {
    var head = [], cur = -1;
    (rows || []).forEach(function (row, ri) {
      if (rowHid(row)) head[ri] = cur;
      else { cur = ri; head[ri] = ri; }
    });
    return head;
  }
  /* 某行所在款的最高档分值（该款各行「评价分值」的最大值） */
  function grpMaxAt(rows, head, ri) {
    var h = head[ri];
    if (h == null || h < 0) return 0;
    var m = rowMax(rows[h]);
    for (var k = h + 1; k < rows.length && head[k] === h; k++) m = Math.max(m, rowMax(rows[k]));
    return m;
  }
  /* 载入时按当前模板修正历史数据：
     ① 旧版本把「同一款的第二档」当成独立一行存了分（如 5.2.7 住宅撞击声 4 分档），
        现在这些行不参与计分，残留值要清掉（款首为空时先挪回去，保留用户当时的意图）；
     ② 模板分值被修正过（如 5.2.7 公建「楼板上下房间之间」4→2），遗留的越界值按该款满分收口。
     否则合计与「本条得分」会把同一款算两遍，住宅/公建取平均也跟着错。 */
  function normScores(st) {
    if (!st || !st.c) return;
    Object.keys(st.c).forEach(function (id) {
      var c = BY[id];
      if (!c || !c.st) return;
      if (id === '7.2.15') {
        if (st.c[id] && st.c[id].ev) t715Migrate(st.c[id].ev);
        return;
      }
      if (SPECIAL[id] && SPECIAL[id].mode === 'max') {
        /* 仅兼容旧的 max 口径；5.2.9 已改为 avg12，不再走这里 */
        var sm = st.c[id];
        if (!sm) return;
        if (!sm.s) sm.s = [];
        var best = -1, bestI = -1;
        sm.s.forEach(function (v, i) {
          if (v === '' || v == null) return;
          var n = num(v);
          if (!(n > 0)) { sm.s[i] = ''; return; }
          if (n > best) { best = n; bestI = i; }
        });
        sm.s.forEach(function (v, i) { if (i !== bestI) sm.s[i] = ''; });
        return;
      }
      if (SPECIAL[id] && SPECIAL[id].mode === 'avg12') {
        /* 旧文件的 5.2.9 表格列号是 1~4，渲染按 0~3 取；仅当检测到旧版独有的第 4 列时才左移，
           避免把新版 0~3 列中仅留空第 0 列的行误判成旧文件而反复左移覆盖 */
        var sm = st.c[id];
        if (!sm || !sm.ev) return;
        [3, 5].forEach(function (bi) {
          var b = BY[id] && BY[id].ev && BY[id].ev[bi];
          if (!b || !b.r) return;
          var hasCol4 = false, hasCol0 = false;
          for (var ri0 = 0; ri0 < b.r.length; ri0++) {
            var v0 = sm.ev['t' + bi + '_' + ri0 + '_0_1'];
            var v4 = sm.ev['t' + bi + '_' + ri0 + '_4_1'];
            if (v0 != null && v0 !== '') hasCol0 = true;
            if (v4 != null && v4 !== '') hasCol4 = true;
          }
          if (!hasCol4) return;
          for (var ri = 0; ri < b.r.length; ri++) {
            var k0 = 't' + bi + '_' + ri + '_0_1';
            var k4 = 't' + bi + '_' + ri + '_4_1';
            if (hasCol0 && (sm.ev[k4] == null || sm.ev[k4] === '')) continue;
            var olds = [1, 2, 3, 4].map(function (col) { return 't' + bi + '_' + ri + '_' + col + '_1'; });
            var hasOld = olds.some(function (k) { return sm.ev[k] != null && sm.ev[k] !== ''; });
            if (!hasOld) continue;
            if (sm.ev[k0] == null || sm.ev[k0] === '') {
              olds.forEach(function (k, j) {
                var nk = 't' + bi + '_' + ri + '_' + j + '_1';
                if (sm.ev[k] != null && (sm.ev[nk] == null || sm.ev[nk] === '')) sm.ev[nk] = sm.ev[k];
                delete sm.ev[k];
              });
            }
          }
        });
        return;
      }
      if (SPECIAL[id] || RANGE_ROWS[id]) return;    /* 特殊口径 / 线性内插的条文不动 */
      var s = st.c[id];
      if (!s) return;
      if (!s.s) s.s = [];
      var base = 0;
      stTables(c).forEach(function (tb) {
        var rows = tb.r || [], head = tblGroupHeads(rows);
        rows.forEach(function (row, ri) {
          var i = base + ri, v = num(s.s[i]), hm = head[ri];
          if (hm == null || hm < 0) { if (v) s.s[i] = ''; return; }
          var gmax = grpMaxAt(rows, head, ri);
          if (hm !== ri) {                            /* 高标准档行：由款首统一计分 */
            var hv = num(s.s[base + hm]);
            if (v && !hv && (!gmax || v <= gmax)) s.s[base + hm] = v;
            /* 只清掉确实存在的值；原来没有这一格就不要写 ''，否则会制造稀疏数组 */
            if (s.s[i] !== '' && s.s[i] != null) s.s[i] = '';
            return;
          }
          if (v && gmax && v > gmax) s.s[i] = gmax;   /* 分值修正后越界 → 按该款满分 */
        });
        base += rows.length;
      });
    });
    /* 历史文件兜底：旧手选值已经不在合法档位里（换了建筑类型 / 分值被修正过）→ 清掉，
       否则章节表会一直显示一个选不出来的分，还挂着「手选 X 分」的提示。
       临时切换全局 S 到参数 st，避免跨建筑类型打开或多标签恢复时误读旧文档的建筑类型 */
    var prevS = S;
    S = st;
    try {
      Object.keys(st.c || {}).forEach(function (id) {
        var cc = BY[id], ss = st.c[id];
        if (!cc || !ss || cc.type === 'control') return;
        if (ss.q != null && ss.q !== '' && qLegal(cc, ss.q) == null) { ss.q = ''; ss.ql = ''; }
      });
    } finally {
      S = prevS;
    }
  }

  /* 特殊计分口径（3.2.3 说明第 3、4 条）：
     mode:'min' — 同一指标涉及多个设备/部位，须全部满足，按"就低不就高"取最低档。
     7.2.5 冷热源机组能效：表格里没有"评价分值"列（分值写在"提高 8%"这类条件里），
     每款只有 5 分 / 10 分两档，且要所有涉及的机组都满足 —— 不能相加，也不能取平均。 */
  var SPECIAL = {
    '7.2.5': { mode: 'min', vals: [0, 5, 10] },
    /* 7.2.4 围护结构热工性能 / 供暖空调负荷两款都可以填；多栋楼分别按不同款评价时，各款内部先按全部楼栋取最低，两款都有分时再取较低分（就低不就高）。一般一栋楼只填对应的一款 */
    '7.2.4': { mode: 'min12', vals: [0, 5, 6, 7, 8, 9, 10] },
    /* 5.2.9 室内热湿环境：第 1、2、3 款都可以填，已填的款取平均后四舍五入 */
    '5.2.9': { mode: 'avg12' },
    /* 7.2.15 混凝土结构 / 钢结构两张表：各自评满 10 分，混合结构取平均值 */
    '7.2.15': { mode: 'avgTables' },
    /* 5.2.8 宿舍按公建立项、本条按住宅评价：住宅 12 分与公建 4+4+4 两条路径都保留；
       只填一张按该表计分，两张都填取平均值（不再取最大值） */
    '5.2.8': { mode: 'btAvg' },
    /* 9.2.7 降低建筑全寿命期碳排放强度：降低 10% 得 10 分，每再降低 1% 再得 1 分，最高 30 分
       → 下拉可选 0（未达 10%）或 10~30 的每个整数，不能填其他数字 */
    '9.2.7': { mode: 'range', vals: [0,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30] }
  };

  /* 按线性内插法计分的款（可填区间内的任意分，不是固定档位）
     7.2.9 第 2 款：可再生能源利用率不足 10% 时，得分 = 15 × 利用率/10%，落到 0~15 之间 */
  var RANGE_ROWS = {
    '7.2.9': { '1': [0, 15] }
  };

  /* 「得分自评」开头的前置条件勾选（原书里在表格上方，用于定位行，不直接计分） */
  var PRE_COND = {
    '7.2.1': [
      { k: 'climate', label: '建筑气候区划', opts: ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'] },
      { k: 'floor', label: '楼层数', opts: ['3 层及以下', '4~6 层', '7~12 层', '13~18 层', '19 层及以上'] }
    ]
  };

  function preCondHTML(c, id) {
    var st = cs(id), rows = PRE_COND[id] || [];
    if (!rows.length) return '';
    var h = '<div class="pre-cond no-print"><div class="pc-title">得分自评 · 评价条件（勾选后对照下表选对应档位）</div>';
    rows.forEach(function (r) {
      h += '<div class="pc-row"><span class="pc-lab">' + esc(r.label) + '：</span>';
      r.opts.forEach(function (o, i) {
        var key = 'pc_' + id + '_' + r.k + '_' + i;
        var on = !!(st.ev && st.ev[key]);
        h += '<span class="pc-opt' + (on ? ' on' : '') + '" data-pc="' + key + '" data-pcg="' + id + '_' + r.k + '">' +
          '<i>' + (on ? '√' : '□') + '</i>' + esc(o) + '</span>';
      });
      h += '</div>';
    });
    h += '</div>';
    return h;
  }

  /* 单张表内各「款」的可选分值。
     want 传 'r' / 'p' 时只统计该建筑类型的款（总览里选了「住宅建筑」就不能出现公建的档位）；
     不传则整表统计（住宅+公建混合时两边都要）。 */
  function groupValsOf(tb, want) {
    if (!tb || !tb.r || !tb.r.length) return [];
    var rows = tb.r, headOf = [], cur = -1, tbBt = tb.bt || '';
    rows.forEach(function (row, ri) {
      var lc = row[row.length - 1] || {};
      if (lc.hid && cur >= 0) headOf[ri] = cur;
      else if (lc.hid) headOf[ri] = -1;
      else { cur = ri; headOf[ri] = ri; }
    });
    var groups = {}, order = [];
    rows.forEach(function (row, ri) {
      var h = headOf[ri];
      if (h < 0) return;
      /* 同一款的高标准档行没有自己的建筑类型，跟着款首走 */
      var gb = (rows[h][0] && rows[h][0].bt) || tbBt || '';
      if (want && gb && gb !== want) return;
      if (!groups[h]) { groups[h] = { '0': 1 }; order.push(h); }
      var m = rowMax(row);
      if (m) groups[h][String(m)] = 1;
    });
    return order.map(function (h) {
      return Object.keys(groups[h]).map(Number).sort(function (a, b) { return a - b; });
    });
  }

  /* 本条各「款」的可选分值（多档款如 7.2.4 会给出 0/5/6/…/10） */
  function clauseGroupVals(c, want) {
    var tb = c.st;
    if (!tb || !tb.r || !tb.r.length) {
      var f = clauseCap(c);
      return f ? [[0, f]] : [];
    }
    return groupValsOf(tb, want);
  }

  /* 单张表所有可能得分：互斥款取并集，累加款取组合和 */
  function tabScoreSet(tb, cap, want) {
    var gs = groupValsOf(tb, want);
    var maxs = gs.map(function (a) { return a.length ? Math.max.apply(null, a) : 0; });
    var sum = maxs.reduce(function (n, v) { return n + v; }, 0);
    var pool = { '0': 1 };
    /* 互斥款（每款都能给满分，或递进档位取一）→ 各款档位并集，不能相加；
       累加款即使各款最大分之和超过满分（如 9.2.10 六项各 10 分、最多 40 分），
       仍要按组合求和并封顶，否则下拉里只剩 0 / 单款分，20/30/40 选不到。 */
    if (sum > cap + 0.01 && exclOfVals(gs, cap)) {
      gs.forEach(function (a) { a.forEach(function (v) { if (v > 0 && v <= cap) pool[String(v)] = 1; }); });
      return Object.keys(pool).map(Number).sort(function (x, y) { return x - y; });
    }
    var ok = new Array(cap + 1);
    for (var i = 0; i <= cap; i++) ok[i] = false;
    ok[0] = true;
    gs.forEach(function (arr) {
      var nx = ok.slice();
      for (var v = 0; v <= cap; v++) {
        if (!ok[v]) continue;
        for (var j = 0; j < arr.length; j++) {
          var t = v + arr[j];
          if (t <= cap) nx[t] = true;
        }
      }
      ok = nx;
    });
    var out = [];
    for (var k = 0; k <= cap; k++) if (ok[k]) out.push(k);
    return out;
  }

  /* 互斥判定：每款都是满分（任选其一），或各款分值严格递增且最高档=满分（递进档位）。 */
  function exclOfVals(gs, cap) {
    if (!cap || !gs || gs.length < 2) return false;
    var maxs = gs.map(function (a) { return a.length ? Math.max.apply(null, a) : 0; });
    var sum = maxs.reduce(function (n, v) { return n + v; }, 0);
    if (sum <= cap + 0.01) return false;                  /* 加得起来且不超满分 → 正常累加 */

    var allCap = maxs.every(function (v) { return Math.abs(v - cap) < 0.01; });
    if (allCap) return true;                              /* 5.2.9 / 7.2.4：每款都能给满分 */

    var incr = true;
    for (var i = 1; i < maxs.length; i++) if (!(maxs[i] > maxs[i - 1] + 0.01)) { incr = false; break; }
    return incr && Math.abs(maxs[maxs.length - 1] - cap) < 0.01;   /* 9.2.1：10/15/20/25/30 取一档 */
  }
  /* 累加但封顶型（如 9.2.10 每项 10 分、最多 40 分）：各项都满足是正常的，总分按满分封顶，
     不应提示"各款合计超过满分、已按满分计入" */
  function sumCapType(c) {
    if (!c || !c.st) return false;
    if (clauseExclusive(c)) return false;
    if (rowBtClause(c)) return false;
    var capS = clauseCap(c) || 0;
    if (!capS) return false;
    var gs = groupValsOf(c.st, tblWant(c.st, btWant()));
    var sumS = gs.map(function (a) { return a.length ? Math.max.apply(null, a) : 0; })
      .reduce(function (n, v) { return n + v; }, 0);
    return sumS > capS + 0.01;
  }
  /* 条文里是否按行标了建筑类型（住宅/公建两套行写在同一张表里） */
  function rowBtClause(c) {
    return stTables(c).some(function (t) {
      return (t.r || []).some(function (r) { return r[0] && r[0].bt; });
    });
  }
  /* 某一建筑类型的所有「款」档位（判互斥、算档位用） */
  function valsOfType(c, bt) {
    var out = [];
    stTables(c).forEach(function (tb) { out = out.concat(groupValsOf(tb, bt)); });
    return out;
  }
  /* 互斥型：每款都是满分（任选其一），或各款分值严格递增且最高档=满分（递进档位）。
     「住宅 8 / 公建 8」这类同一张表里的两条路径不是互斥（各自评价后取平均），
     只有各自内部都互斥才算本条互斥。 */
  function clauseExclusive(c) {
    var cap = clauseCap(c) || 0;
    if (!cap) return false;
    if (SPECIAL[c.id] && SPECIAL[c.id].mode) return SPECIAL[c.id].mode === 'max';   /* 特殊口径的条文不按互斥处理（5.2.9 任选一款除外） */
    if (rowBtClause(c)) {
      return exclOfVals(valsOfType(c, 'r'), cap) && exclOfVals(valsOfType(c, 'p'), cap);
    }
    return exclOfVals(clauseGroupVals(c), cap);
  }

  /* 表上的 bt 若表示「结构类型」（7.2.15 混凝土/钢结构），不跟着项目的建筑类型过滤 */
  function tblWant(t, want) {
    if (!want) return '';
    if (t && t.noBtFilter) return '';
    return want;
  }
  /* 一张表的档位：表内同时有住宅、公建两套行时，两种类型分别算再并起来
     （5.2.7 住宅 2+2+2+4、公建 2+2+2+4，不能把两套加在一起算 20 分的组合） */
  function scoreSetOfTable(tb, cap, want) {
    var w = tblWant(tb, want), rows = (tb && tb.r) || [];
    var hasR = rows.some(function (r) { return r[0] && r[0].bt === 'r'; });
    var hasP = rows.some(function (r) { return r[0] && r[0].bt === 'p'; });
    if (!w && hasR && hasP) {
      var pool = { '0': 1 };
      ['r', 'p'].forEach(function (k) {
        tabScoreSet(tb, cap, k).forEach(function (v) { if (v <= cap) pool[String(v)] = 1; });
      });
      return Object.keys(pool).map(Number).sort(function (a, b) { return a - b; });
    }
    return tabScoreSet(tb, cap, w);
  }

  /* 本条合计的所有可能取值：
     互斥型（如 5.2.11 的 3/5/7/9 四档取一）→ 各款档位并集，
     不能再相加（否则会出现 3+5=8 这种不存在的分数）；
     累加型 → 各款取值的组合和（5.2.8 公建 4+4+4=12、4.2.6 的 7+7+4=18）。 */
  function clauseScoreSet(c) {
    var cap = Math.round(clauseCap(c)) || 0;
    if (!cap) return [0];

    /* 按线性内插 / 连续分档计分的条文（7.2.9、9.2.7）：区间内任意整数都合法 */
    if (RANGE_ROWS[c.id]) {
      var rgs = [];
      for (var vr = 0; vr <= cap; vr++) rgs.push(vr);
      return rgs;
    }

    /* 7.2.15 混合结构按两部分取平均值，可能出现 0~10 的任意整数（如 8 和 6 得 7），
       不能只列混凝土/钢结构两张单表的原始档位并集（会漏掉 7 这类平均分） */
    if (c.id === '7.2.15') {
      var mixSet = [];
      for (var vm = 0; vm <= cap; vm++) mixSet.push(vm);
      return mixSet;
    }

    /* 就低不就高型：合计只能是配置的档位本身（0/5/10…） */
    if (SPECIAL[c.id] && SPECIAL[c.id].vals) {
      return SPECIAL[c.id].vals.filter(function (v) { return v <= cap; });
    }

    var tabs = stTables(c);
    /* 5.2.8 住宅表与公建表无论项目类型都显示并参与计分，下拉保留两套档位（0/4/8/12） */
    var want = c.id === '5.2.8' ? '' : btWant();
    /* 住宅表 / 公建表分开的条文（如 6.2.3）：单表值 + 两表平均值都可作为本条得分 */
    var btTabs = tabs.filter(function (t) { return !!t.bt || (t.r[0] && t.r[0].bt); });
    if (tabs.length > 1 && btTabs.length > 1) {
      /* 只列单表的档位（0/5/10…）；住宅+公建混合的平均分由明细自动算，不进下拉 */
      var pool2 = { '0': 1 };
      tabs.forEach(function (t) {
        var gb = t.bt || (t.r[0] && t.r[0].bt) || '';
        /* 选了住宅 / 公建就只列那一张表；按结构类型分表的（7.2.15，noBtFilter）两张都列 */
        if (want && gb && gb !== want && !t.noBtFilter) return;
        scoreSetOfTable(t, cap, want).forEach(function (v) { if (v <= cap) pool2[String(v)] = 1; });
      });
      return Object.keys(pool2).map(Number).sort(function (x, y) { return x - y; });
    }

    if (clauseExclusive(c)) {
      var pool = { '0': 1 };
      var gsx;
      if (rowBtClause(c)) {
        gsx = [];
        (want ? [want] : ['r', 'p']).forEach(function (k) { gsx = gsx.concat(valsOfType(c, k)); });
      } else {
        gsx = clauseGroupVals(c, tblWant(c.st, want));
      }
      gsx.forEach(function (a2) {
        a2.forEach(function (v) { if (v > 0 && v <= cap) pool[String(v)] = 1; });
      });
      return Object.keys(pool).map(Number).sort(function (x, y) { return x - y; });
    }

    return scoreSetOfTable(c.st, cap, want);
  }
  /* 合计输入框提示：取值少就全列出来，多则显示区间 */
  function scoreSetText(set) {
    if (!set.length) return '0';
    if (set.length <= 5) return set.join('/');
    return '0-' + set[set.length - 1];
  }

  /* 本条允许的分值：0 + 各档位分值（单档条文就只有 0 和满分） */
  function legalScores(c) {
    var set = { '0': 1 };
    var want = tblWant(c.st, btWant());
    if (c.st && c.st.r && c.st.r.length) {
      var heads = tblGroupHeads(c.st.r), tbBt = c.st.bt || '';
      c.st.r.forEach(function (r, ri) {
        var h = heads[ri];
        if (h < 0) return;
        var gb = (c.st.r[h][0] && c.st.r[h][0].bt) || tbBt || '';
        if (want && gb && gb !== want) return;      /* 选了住宅就只列住宅款的档位 */
        var m = rowMax(r); if (m) set[String(m)] = 1;
      });
    } else {
      var f = clauseCap(c);
      if (f) set[String(f)] = 1;
    }
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }
  /* 输入框提示：单档 → "0/10"；多档 → "0-10" */
  function scoreRangeText(c) {
    var a = legalScores(c);
    if (a.length <= 2) return a.join('/');
    return '0-' + a[a.length - 1];
  }

  /* 本条得分：住宅表 / 公建表分开统计，再按建筑类型合并
     （3.2.3：同时含住宅和公建的，两种功能分别评价后取平均值；
       只选住宅或只选公建的，只用对应那张表的得分，另一张不参与） */
  function clauseRaw(id) {
    var c = BY[id]; if (!c || c.type === 'control') return 0;
    var st = cs(id);

    /* 5.2.9 第 1、2、3 款都可以填；已填的款取平均后四舍五入 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'avg12') {
      var sa = st.s || [];
      function sv(i) {
        var x = sa[i];
        return (x == null || String(x).trim() === '') ? null : num(x);
      }
      var vals = [];
      [0, 7, 11].forEach(function (i) { var v = sv(i); if (v != null) vals.push(v); });
      if (!vals.length) return 0;
      var sum = 0;
      vals.forEach(function (v) { sum += v; });
      return Math.round(sum / vals.length);
    }

    /* 7.2.4 多栋楼综合取最低：第 1、2 款都可以填，各款内部已按全部楼栋取最低（第 1 款见 ai724Post 的 minH/minR，第 2 款见 t724RescoreLoad/ai724Post 的 Math.min(lrs)），两款都有分时再取两款中较低分。一般一栋楼只填一款 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'min12') {
      var s724 = st.s || [];
      var vals724 = [];
      [0, 6].forEach(function (i) {
        var x = s724[i];
        if (x !== '' && x != null) vals724.push(num(x));
      });
      return vals724.length ? r1(Math.min.apply(null, vals724)) : 0;
    }

    /* 就低不就高：取所有已填款的最低分（7.2.5 冷热源机组能效这类） */
    /* 兼容旧的 max 口径；5.2.9 已改为 avg12，在函数开头单独处理 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'max') {
      /* 款首行的「评价分值」只是该款最低档，不能当上限；按整款满分收口 */
      var gmx = [], bs = 0;
      stTables(c).forEach(function (tb) {
        var hd = tblGroupHeads(tb.r);
        tb.r.forEach(function (row, i) { gmx[bs + i] = grpMaxAt(tb.r, hd, i); });
        bs += tb.r.length;
      });
      var vmx = 0, hasMx = false;
      (st.s || []).forEach(function (v, ri) {
        if (v === '' || v == null || !(num(v) > 0)) return;
        var n = num(v), m = gmx[ri] || 0;
        if (m && n > m) n = m;
        if (n > vmx) { vmx = n; hasMx = true; }
      });
      return hasMx ? r1(vmx) : 0;
    }

    if (SPECIAL[id] && SPECIAL[id].mode === 'min') {
      /* 就低不就高：任一机组填 0（不满足）整条就只能是 0，不能因为「0 不算已填」被忽略 */
      var vals = [], anyMin = false;
      (st.s || []).forEach(function (v) {
        if (v === '' || v == null) return;            /* 未填的款不参与 */
        anyMin = true;
        vals.push(num(v));
      });
      return anyMin ? r1(Math.min.apply(null, vals)) : 0;
    }

    /* 互斥型（任选一款 / 不同工况）：只取已填的那一种，不能相加。
       同一张表里有住宅、公建两套行时，各自取各自的最大值，再按建筑类型合并（平均） */
    if (clauseExclusive(c)) {
      var mxR = 0, mxP = 0, mxN = 0, hasMxR = false, hasMxP = false;
      var bs = 0;
      stTables(c).forEach(function (tb) {
        var tbBt = tb.bt || '', heads = tblGroupHeads(tb.r);
        tb.r.forEach(function (row, i) {
          if (rowHid(row)) return;
          var cell = st.s[bs + i];
          if (cell === '' || cell == null) return;
          var v = num(cell);
          var gm = grpMaxAt(tb.r, heads, i);
          if (gm && v > gm) v = gm;
          var bb = (row[0] && row[0].bt) || tbBt;
          if (bb === 'r') { mxR = Math.max(mxR, v); hasMxR = true; }
          else if (bb === 'p') { mxP = Math.max(mxP, v); hasMxP = true; }
          else mxN = Math.max(mxN, v);
        });
        bs += tb.r.length;
      });
      if (hasMxR || hasMxP) {
        var wMx = btWant();
        if (wMx === 'r') return r1(mxR);
        if (wMx === 'p') return r1(mxP);
        return r1((mxR + mxP) / 2);
      }
      return r1(mxN);
    }

    var base = 0;
    var sumR = 0, sumP = 0, sumN = 0;
    var hasR = false, hasP = false, hasN = false;
    stTables(c).forEach(function (tb) {
      var tbBt = tb.bt || '';
      var heads = tblGroupHeads(tb.r);
      tb.r.forEach(function (row, i) {
        if (rowHid(row)) return;                       /* 同一款的高标准档行：并入款首，不重复计分 */
        var cell = st.s[base + i];
        if (cell === '' || cell == null) return;      /* 真·未填 */
        var v = num(cell);
        var gm = grpMaxAt(tb.r, heads, i);
        if (gm && v > gm) v = gm;                      /* 模板分值修正后遗留的越界值按该款满分收 */
        var b = (row[0] && row[0].bt) || tbBt;
        if (b === 'r') { sumR += v; hasR = true; }
        else if (b === 'p') { sumP += v; hasP = true; }
        else { sumN += v; hasN = true; }
      });
      base += tb.r.length;
    });
    /* 5.2.8：住宅一条 12 分与公建三条 4+4+4 分是两条评价路径，不能相加；
       只填一张按该表，两张都填取平均值 */
    if (SPECIAL[id] && SPECIAL[id].mode === 'btAvg' && (hasR || hasP)) {
      if (hasR && hasP) return Math.round((sumR + sumP) / 2);
      return r1(hasR ? sumR : sumP);
    }

    var want = btWant();
    if (SPECIAL[id] && SPECIAL[id].mode === 'avgTables') {
      /* 7.2.15：结构类型勾选决定哪些结构表参与计分/平均，见 t715Eval */
      return t715Eval(c, st).raw;
    }

    if (hasR || hasP) {
      if (want === 'r') return r1(sumR);
      if (want === 'p') return r1(sumP);
      /* 混合 / 未选：住宅与公建分别评价后取平均（未填的一边按 0 计） */
      return r1((sumR + sumP) / 2);
    }
    return r1(sumN);
  }
  /* 得分表里手动选的分数：必须是当前建筑类型允许的档位（或明细算出的平均分），
     否则换了建筑类型后留下的旧值会跟下拉里能选的东西对不上 */
  function qLegal(c, q) {
    if (q === '' || q == null) return null;
    var v = num(q), set = clauseScoreSet(c);
    for (var i = 0; i < set.length; i++) if (Math.abs(set[i] - v) < 0.01) return v;
    /* 明细算出来的值也要按满分封顶后再比（9.2.10 填满 60 只记 40） */
    var capQ = Math.round(clauseCap(c)) || 0;
    var rawQ = capQ ? Math.min(r1(clauseRaw(c.id)), capQ) : r1(clauseRaw(c.id));
    if (Math.abs(rawQ - v) < 0.01) return v;
    return null;
  }
  /* 本条得分取哪个来源：得分表手选（q）还是条文明细（raw）
     规则：哪个后改就按哪个——st.ql = 'q' 表示得分表后改、's' 表示明细后改；
     老文件没有标记时：明细有分按明细，明细空才用手选。 */
  /* 一次解析本条生效分值与来源，避免 clauseScore / scoreUseQ 重复调用 qLegal 与 clauseRaw */
  function scoreResolve(c, st) {
    var q = st ? qLegal(c, st.q) : null;
    if (q != null) {
      if (st.ql === 'q') return { useQ: true, val: q };
      if (st.ql === 's') return { useQ: false, val: clauseRaw(c.id) };
      var raw0 = clauseRaw(c.id);
      return (raw0 > 0) ? { useQ: false, val: raw0 } : { useQ: true, val: q };
    }
    return { useQ: false, val: clauseRaw(c.id) };
  }
  function scoreUseQ(c, st) {
    return scoreResolve(c, st).useQ;
  }
  function clauseScore(id) {
    var c = BY[id]; if (!c || c.type === 'control' || c.preNo) return 0;
    var cap = clauseCap(c), st = cs(id);
    /* 后改的为准：得分表后改按手选值，明细后改（或从没手选过）按明细自动算 */
    var v = scoreResolve(c, st).val;
    return Math.round(cap ? Math.min(v, cap) : v);   /* 一律整数（5.2.9 平均后也四舍五入） */
  }
  /* 「得分自评」自己的合计：只按明细算（封顶取整），不受得分表手选值影响。
     得分表改数字是呈报口径，和条文内的自评得分各算各的。 */
  function clauseAuto(id) {
    var c = BY[id]; if (!c || c.type === 'control' || c.preNo) return 0;
    var cap = clauseCap(c), raw = clauseRaw(id);
    return Math.round(cap ? Math.min(raw, cap) : raw);
  }
  /* 按勾选项数自动给分：表格里写明「满足 N 项」的条文（如 6.2.3）
     勾了几项 → 匹配最高档 → 写入该款自评得分。返回是否发生改动。 */
  function autoFillByChecks(c) {
    if (!c || !c.st) return false;
    var st = cs(c.id), base = 0, changed = false;
    stTables(c).forEach(function (tb) {
      var rows = tb.r, headOf = [], cur = -1;
      rows.forEach(function (row, ri) {
        var lc = row[row.length - 1] || {};
        if (lc.hid && cur >= 0) headOf[ri] = cur;
        else if (lc.hid) headOf[ri] = -1;
        else { cur = ri; headOf[ri] = ri; }
      });
      var groups = {};
      rows.forEach(function (row, ri) {
        var h = headOf[ri];
        if (h < 0) return;
        var g = groups[h] || (groups[h] = { locs: [], conds: [] });
        row.forEach(function (cell) {
          if (cell && cell.items && cell.items.length && cell.loc != null) g.locs.push(cell.loc);
        });
        var txt = row.map(function (x) { return (x && x.v) || ''; }).join(' ');
        var mm = txt.match(/满足\s*(\d+)\s*项/);
        var m = rowMax(row);
        if (mm && m) g.conds.push([parseInt(mm[1], 10), m]);
      });
      Object.keys(groups).forEach(function (h) {
        var g = groups[h], si = base + (+h);
        if (!g.conds.length || !g.locs.length) return;
        var cnt = 0;
        g.locs.forEach(function (loc) {
          Object.keys(st.ev || {}).forEach(function (k) {
            if (k.indexOf('s' + loc + '_') === 0 && st.ev[k]) cnt++;
          });
        });
        g.conds.sort(function (a, b) { return a[0] - b[0]; });
        var score = 0;
        g.conds.forEach(function (cd) { if (cnt >= cd[0]) score = cd[1]; });
        if (String(st.s[si] == null ? '' : st.s[si]) !== String(score)) {
          st.s[si] = score; changed = true;
        }
      });
      base += rows.length;
    });
    if (changed) { st.ql = 's'; st.q = ''; save(); }
    return changed;
  }

  /* 得分表里直填了分数，但「得分自评」明细（逐款自评得分）还没填 */
  function qNoSelf(c) {
    if (!c || c.type === 'control' || c.type === 'note' || c.preNo) return false;
    var st = cs(c.id);
    if (st.q === '' || st.q == null) return false;
    return !clauseHasActiveDetail(c, st);
  }
  /* 得分表格子要不要标黄：① 只填了分、明细没填；② 手选分和明细算出来的分不一样 */
  function qWarn(c) {
    if (!c || c.type === 'control' || c.type === 'note' || c.preNo) return false;
    var st = cs(c.id), q = qLegal(c, st.q);
    if (q == null) return false;
    var capW = Math.round(clauseCap(c)) || 0;
    var raw0 = capW ? Math.min(r1(clauseRaw(c.id)), capW) : r1(clauseRaw(c.id));
    var hasDetail = clauseHasActiveDetail(c, st);
    if (!(raw0 > 0) && !hasDetail) return true;   /* 明细确实没填（填了 0 分不算空） */
    return r1(q) !== r1(raw0);                    /* 两边不一致 */
  }
  /* 复用 rowSelState 的结果判断是否标黄，避免得分表渲染时把 clauseRaw 再算一遍 */
  function qWarnFromState(s) {
    if (!s || s.qv == null) return false;
    if (!(s.rawNow > 0) && !s.hasDetail) return true;
    return r1(s.qv) !== r1(s.rawNow);
  }
  /* 章节表「达标/得分」下拉的动态状态：渲染与切换后共用一份算法，
     保证改完下拉立刻能刷新悬停提示，不用等整页重渲染 */
  function rowSelState(c) {
    var stq = cs(c.id), setV = clauseScoreSet(c);
    var capA = Math.round(clauseCap(c)) || 0;
    var rawAll = r1(clauseRaw(c.id));
    var rawNow = capA ? Math.min(rawAll, capA) : rawAll;
    var hasDetail = clauseHasActiveDetail(c, stq);
    var autoV = hasDetail ? rawNow : null;
    var optSet = setV.slice();
    var autoNew = (autoV != null && optSet.indexOf(autoV) < 0);
    if (autoNew) { optSet.push(autoV); optSet.sort(function (a, b) { return a - b; }); }
    var qv = qLegal(c, stq.q);
    var useQ = (qv != null) && (stq.ql === 'q' || (stq.ql !== 's' && !(rawNow > 0)));
    var curSel = useQ ? String(r1(qv)) : (autoV != null ? String(autoV) : '');
    /* 只有「手选确实生效」才算两边打架；明细分改后 q 已清空，不会再拿旧手选值报警 */
    var diff = (qv != null && useQ && rawNow > 0 && r1(qv) !== r1(rawNow));
    return {
      setV: setV, hasDetail: hasDetail, autoV: autoV, autoNew: autoNew,
      rawNow: rawNow, qv: qv, useQ: useQ, curSel: curSel, diff: diff, optSet: optSet
    };
  }
  function rowSelTitle(c, state) {
    var s = state || rowSelState(c);
    if (s.diff) return '手选 ' + r1(s.qv) + ' 分，条文明细算出 ' + r1(s.rawNow) + ' 分（以最后改的为准）';
    if (s.useQ) return '当前取得分表手选的 ' + r1(s.qv) + ' 分' + (s.hasDetail ? '' : '（条文明细尚未填写）') + '；在明细里改分或重新选档即回到自动值';
    if (s.hasDetail && SPECIAL[c.id] && SPECIAL[c.id].mode === 'min12')
      return '多栋楼综合按最低一栋计分：第 1、2 款各自已按全部楼栋取最低，两款都有分时再取较低分' + (s.autoNew ? '（不在档位里，已单列）' : '') + '；也可手动改选覆盖';
    if (s.hasDetail) return '默认按条文内明细自动计算' + (s.autoNew ? '（平均分不在档位里，已单列）' : '') + '；也可手动改选覆盖';
    if (SPECIAL[c.id] && SPECIAL[c.id].mode === 'min12') return '第 1、2 款都可以填（一般一栋楼只填一款），多栋楼综合取最低分；可选：' + s.setV.join(' / ') + ' 分';
    return '本条合计只能是：' + s.setV.join(' / ') + ' 分（各款相加）';
  }
  /* 本章评分项是否已有任何填写（用于 30% 门槛判定，空表不报警） */
  function evHasInput(ev) {
    if (ev == null) return false;
    if (typeof ev !== 'object') return ev !== '' && ev !== false;
    if (Array.isArray(ev)) return ev.some(evHasInput);
    return Object.keys(ev).some(function (k) { return evHasInput(ev[k]); });
  }
  /* 当前建筑类型下，某个评分表行是否显示并参与本条计分。
     5.2.8 例外：住宅/公建两张表始终都显示、都参与计分。 */
  function rowVisibleForType(c, tb, row, want) {
    if (!want) return true;
    if (c && c.id === '5.2.8') return true;
    if (tb && tb.noBtFilter) return true;
    var rb = row && row[0] && row[0].bt;
    if (rb) return rb === want;
    if (tb && tb.bt) return tb.bt === want;
    return true;
  }
  /* 条文内是否有当前建筑类型下的已填明细（旧建筑类型留下的隐藏分数不算） */
  function clauseHasActiveDetail(c, st, want) {
    if (!c || !st) return false;
    var w = (want == null) ? btWant() : want;
    if (c.id === '5.2.8') w = '';
    var arr = st.s || [], hit = false, base = 0;
    stTables(c).forEach(function (tb) {
      (tb.r || []).forEach(function (row, i) {
        if (hit || rowHid(row)) return;
        if (!rowVisibleForType(c, tb, row, w)) return;
        var v = arr[base + i];
        if (v !== '' && v != null && String(v).trim() !== '') hit = true;
      });
      base += (tb.r || []).length;
    });
    return hit;
  }
  /* 前置条件勾选（pc_*）不是得分填写，不触发 30% 门槛 */
  function evHasScoreInput(ev) {
    if (ev == null) return false;
    if (typeof ev !== 'object') return ev !== '' && ev !== false;
    if (Array.isArray(ev)) return ev.some(evHasScoreInput);
    return Object.keys(ev).some(function (k) {
      return k.indexOf('pc_') !== 0 && evHasScoreInput(ev[k]);
    });
  }
  function chHasScore(list) {
    var any = false;
    list.forEach(function (c) {
      if (any) return;
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var st = S.c[c.id];
      if (!st) return;
      if (st.q !== '' && st.q != null && qLegal(c, st.q) != null) { any = true; return; }
      if (clauseHasActiveDetail(c, st)) { any = true; return; }
      /* 不少条文只写 ev（勾选/输入框，含 7.2.4/7.2.8 多表数据），不一定有 s/q；
         不再把表序 tb724/tb728 或自增号 g724/g728 当作已填分，避免删空表后仍误触发 30% 标红 */
      if (evHasScoreInput(st.ev)) any = true;
    });
    return any;
  }
  /* 30% 门槛统一口径：和 totals() 一样带 1e-9 容差，避免 85*0.3 这类浮点误差把达标误标红 */
  function below30(code, sc) {
    var ch = CHMAP[code];
    if (!ch) return false;
    return (Number(sc) || 0) + 1e-9 < ch.eff * 0.3;
  }
  /* 7.1.1：逐行判断三列参评值是否超过参照值（第 19、20 行为热阻，越大越好）。
     返回 failByCol（哪些列不满足，用于标红该格）与 needRef（缺参照值，标黄提示人工核对）。 */
  function t711RowEval(st, ri) {
    var ev = (st && st.ev) || {};
    var out = { needRef: false, anyFail: false, failByCol: {} };
    var satV = ev['t4_' + ri + '_9_1'];
    var satChecked = satV === '√' || satV === true || satV === 1 || satV === '1';
    var refRaw = ev['t4_' + ri + '_8_1'];
    var refTxt = String(refRaw == null ? '' : refRaw).trim();
    var ref = (refTxt && refTxt !== '/' && isFinite(parseFloat(refTxt))) ? parseFloat(refTxt) : null;
    var anyVal = false;
    for (var c = 5; c <= 7; c++) {
      var raw = ev['t4_' + ri + '_' + c + '_1'];
      var s = String(raw == null ? '' : raw).trim();
      if (!s || s === '/') continue;
      var a = parseFloat(s);
      if (!isFinite(a)) continue;
      anyVal = true;
      if (ref != null) {
        var ok = ri >= 19 ? a >= ref : a <= ref;
        if (!ok) {
          out.anyFail = true;
          out.failByCol[c] = { v: a, ref: ref, text: '实测 ' + a + (ri >= 19 ? ' 小于参照值 ' : ' 大于参照值 ') + ref };
        }
      }
    }
    if (!satChecked && anyVal && ref == null) out.needRef = true;
    return out;
  }
  function t711RowFailText(info) {
    var arr = [];
    for (var c = 5; c <= 7; c++) {
      if (info && info.failByCol && info.failByCol[c]) {
        arr.push('类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][c - 5] + '：' + info.failByCol[c].text);
      }
    }
    return arr.join('；');
  }
  var T711_ROW_LABELS = ['',
    '体型系数', '窗墙比（东）', '窗墙比（南）', '窗墙比（西）', '窗墙比（北）', '屋顶透明部分面积比例',
    '外墙传热系数 K', '架空或外挑楼板传热系数 K',
    '外窗传热系数 K（东）', '外窗传热系数 K（南）', '外窗传热系数 K（西）', '外窗传热系数 K（北）',
    '外窗遮阳系数 SC（东）', '外窗遮阳系数 SC（南）', '外窗遮阳系数 SC（西）', '外窗遮阳系数 SC（北）',
    '屋顶透明部分传热系数 K', '屋顶透明部分遮阳系数 SC', '地面热阻 R', '地下室外墙热阻 R'
  ];
  function t711RowLabel(ri) {
    return T711_ROW_LABELS[ri] || ('第 ' + ri + ' 行');
  }
  function t711FailItems(st) {
    var out = [];
    if (!st || !st.ev) return out;
    for (var ri = 1; ri <= 20; ri++) {
      var info = t711RowEval(st, ri);
      if (!info.anyFail) continue;
      for (var c = 5; c <= 7; c++) {
        var fi = info.failByCol[c];
        if (!fi) continue;
        out.push({
          ri: ri, col: c, key: 't4_' + ri + '_' + c + '_1',
          row: t711RowLabel(ri), type: '类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][c - 5],
          value: fi.v, ref: fi.ref, dir: ri >= 19 ? '小于' : '大于', text: fi.text
        });
      }
    }
    return out;
  }
  function t711FailSummary(st, limit) {
    var items = t711FailItems(st), cap = limit || 8;
    if (!items.length) return '';
    var parts = items.slice(0, cap).map(function (it) {
      return it.row + '（' + it.type + '，' + it.text + '）';
    });
    return '不满足 ' + items.length + ' 项：' + parts.join('；') +
      (items.length > cap ? '；另 ' + (items.length - cap) + ' 项…' : '');
  }
  function t711FailBannerInner(st) {
    var items = t711FailItems(st);
    if (!items.length) return '';
    return '<div class="ev-note t711-fail-sum no-print"><b>不满足 ' + items.length + ' 项</b>' +
      '<span>点击下方条目可定位到具体单元格：</span><div class="t711-fail-list">' +
      items.map(function (it) {
        return '<a class="t711-fail-jump" data-t711-key="' + esc(it.key) + '" title="点击定位">' +
          esc(it.row + '（' + it.type + '）：' + it.text) + '</a>';
      }).join('') + '</div></div>';
  }
  function t711RefreshFailBox(st) {
    var box = document.getElementById('t711FailBox');
    if (box) box.innerHTML = t711FailBannerInner(st);
  }
  function t711LocateCell(key) {
    var el = null;
    try {
      el = document.querySelector('#view [data-ek="' + key + '"]') || document.querySelector('[data-ek="' + key + '"]');
    } catch (e) { }
    if (!el) return false;
    var td = el.closest ? el.closest('td') : null;
    var tr = el.closest ? el.closest('tr') : null;
    if (td) {
      td.classList.remove('t711-flash-cell');
      void td.offsetWidth;
      td.classList.add('t711-flash-cell');
      setTimeout(function () { td.classList.remove('t711-flash-cell'); }, 2400);
    }
    if (tr) {
      tr.classList.remove('t711-flash-row');
      void tr.offsetWidth;
      tr.classList.add('t711-flash-row');
      setTimeout(function () { tr.classList.remove('t711-flash-row'); }, 2400);
    }
    try { (td || el).scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e2) { }
    try { el.focus({ preventScroll: true }); } catch (e3) { try { el.focus(); } catch (e4) { } }
    return true;
  }
  function locatePrecheckAnchor(anchor) {
    var tries = 0;
    function step() {
      tries++;
      if (anchor.indexOf('t711fail:') === 0 && t711LocateCell(anchor.slice(9))) return;
      if (tries < 15) setTimeout(step, 80);
    }
    setTimeout(step, 60);
  }
  function t711RowNeedRef(st, ri) {
    return t711RowEval(st, ri).needRef;
  }
  function t711MarkRow(tr, st, ri) {
    if (!tr) return;
    var info = t711RowEval(st, ri);
    tr.classList.toggle('t711-warn-row', !info.anyFail && !!info.needRef);
    tr.classList.toggle('t711-fail-row', !!info.anyFail);
    for (var c = 5; c <= 7; c++) {
      var inp = tr.querySelector('[data-ek="t4_' + ri + '_' + c + '_1"]');
      var td = inp && inp.closest ? inp.closest('td') : null;
      var fi = info.failByCol[c];
      if (!td) continue;
      td.classList.toggle('t711-fail-cell', !!fi);
      if (fi) td.setAttribute('title', fi.text + '，不满足');
      else td.removeAttribute('title');
    }
    var cbtd = tr.querySelector('td.td-cb');
    if (!cbtd) return;
    var fail = !!info.anyFail;
    cbtd.classList.toggle('t711-warn', !fail && !!info.needRef);
    cbtd.classList.toggle('t711-fail', fail);
    if (fail) cbtd.setAttribute('title', '不满足：' + t711RowFailText(info));
    else if (info.needRef) cbtd.setAttribute('title', '缺少参照值，无法判定，请人工核对');
    else cbtd.removeAttribute('title');
    var lab = cbtd.querySelector('.cell-warn');
    var want = fail ? '不满足' : (info.needRef ? '缺参照值' : '');
    if (want) {
      if (!lab) {
        lab = document.createElement('span');
        lab.className = 'cell-warn';
        cbtd.appendChild(lab);
      }
      lab.textContent = want;
      lab.classList.toggle('cell-fail', fail);
    } else if (lab) {
      lab.parentNode.removeChild(lab);
    }
    t711RefreshFailBox(st);
  }

  /* ============ 识别后数据/得分快照 ============
     识别填入时给涉及的条文存一份数据指纹和得分指纹。导出前如果发现
     「数据改了、得分/控制项判定还是识别完成时那一份」，就提醒回条文核对。 */
  function recLinkIds(id) {
    var LINK = {
      '5.1.1': ['5.1.1', '5.2.1'], '5.2.1': ['5.1.1', '5.2.1'],
      '5.1.4': ['5.1.4', '5.2.6', '5.2.7'], '5.2.6': ['5.1.4', '5.2.6', '5.2.7'],
      '5.2.7': ['5.1.4', '5.2.6', '5.2.7'],
      '5.1.5': ['5.1.5', '7.2.7'], '7.2.7': ['5.1.5', '7.2.7'],
      '6.1.2': ['6.1.2', '6.2.1'], '6.2.1': ['6.1.2', '6.2.1']
    };
    return LINK[id] || [id];
  }
  function recDataSig(id) {
    var st = S && S.c && S.c[id];
    if (!st) return '';
    return JSON.stringify({
      ev: st.ev || {},
      ins: st.ins || {},
      tb724: st.tb724 || [],
      tb728: st.tb728 || []
    });
  }
  function recScoreSig(id) {
    var st = S && S.c && S.c[id];
    if (!st) return '';
    return JSON.stringify({
      s: st.s || [],
      q: st.q == null ? '' : String(st.q),
      ql: st.ql || '',
      v: st.v || ''
    });
  }
  function recSnapBefore(ids) {
    var o = {};
    (ids || []).forEach(function (id) {
      cs(id);
      o[id] = { d: recDataSig(id), s: recScoreSig(id), f: recFieldSnapshot(id) };
    });
    return o;
  }
  function recCommit(id) {
    var st = S && S.c && S.c[id];
    if (!st) return;
    st.recSnap = { d: recDataSig(id), s: recScoreSig(id) };
  }
  function recSnapAfter(ids, before) {
    (ids || []).forEach(function (id) {
      if (!before || !before[id]) return;
      if (recDataSig(id) !== before[id].d || recScoreSig(id) !== before[id].s) recCommit(id);
    });
  }
  function recClearSnap(ids) {
    (ids || []).forEach(function (id) {
      var st = S && S.c && S.c[id];
      if (st) delete st.recSnap;
    });
  }

  /* ============ 识别来源追溯（条文级轻度记录） ============
     每次识别写入时记下来源文件、时间、方式、可定位页码、原文片段、自动计算依据，
     以及当时的数据/得分指纹；条文页据此提示“识别后是否已人工修改”。
     只写 .gbr 状态，不进 Word 导出，也不把大段原文无限复制进项目。 */
  var REC_PROV_MAX = 6;
  function recClip(s, max) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }
  function recProvPageAt(raw, meta, hit) {
    raw = String(raw || ''); meta = meta || {};
    var kind = meta.kind || '', starts = Array.isArray(meta.pageStarts) ? meta.pageStarts : null, page = 0;
    hit = Math.max(0, +hit || 0);
    if (starts && starts.length) {
      var lo = 0, hi = starts.length - 1, idx = 0;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (+starts[mid] <= hit) { idx = mid; lo = mid + 1; } else hi = mid - 1;
      }
      page = idx + 1;
    } else if (kind === 'pdf' || /第\s*\d+\s*页/.test(raw)) {
      var ms = raw.slice(0, hit).match(/第\s*(\d+)\s*页/g);
      if (ms && ms.length) page = parseInt(ms[ms.length - 1].replace(/\D/g, ''), 10) || 0;
    }
    return page;
  }
  function recProvExtract(text, meta, basis) {
    var raw = String(text || '');
    meta = meta || {};
    var kind = meta.kind || '';
    var pages = +meta.pages || 0;
    var starts = Array.isArray(meta.pageStarts) ? meta.pageStarts : null;
    var hit = -1;
    (basis || []).forEach(function (line) {
      if (hit >= 0) return;
      var parts = String(line || '').split(/[，,；;：:、\s()（）\[\]【】<>“”"']+/);
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim();
        if (p.length >= 4 && p.length <= 40) {
          var at = raw.indexOf(p);
          if (at >= 0) { hit = at; break; }
        }
      }
    });
    if (hit < 0) {
      /* 识别说明里的词不一定和原文逐字一致；退而找第一行带数字的正文（跳过“第 N 页”），
         这样至少能定位到数据所在页并截到相关原文。 */
      var lineRe = /[^\n]+/g, lm, fallbackAt = -1;
      while ((lm = lineRe.exec(raw))) {
        var ln = lm[0].trim();
        if (!ln || /^第\s*\d+\s*页$/.test(ln)) continue;
        if (/^第\s*\d+\s*页/.test(ln)) ln = ln.replace(/^第\s*\d+\s*页\s*/, '');
        if (/\d/.test(ln)) { fallbackAt = lm.index + Math.max(0, lm[0].indexOf(ln)); break; }
      }
      if (fallbackAt >= 0) hit = fallbackAt;
      else {
        var m0 = raw.match(/^\s*第\s*\d+\s*页[\s\n]*/);
        hit = m0 ? m0[0].length : 0;
      }
    }
    var st = Math.max(0, hit - 70), en = Math.min(raw.length, st + 300);
    var excerpt = recClip(raw.slice(st, en), 300);
    var page = recProvPageAt(raw, meta, hit);
    return { excerpt: excerpt, page: page, pages: pages, kind: kind };
  }
  /* 识别规则通过 env.recEvi(key, info) 提供精确的字段证据；无上下文时自动忽略（如冲突预检/人工编辑重算） */
  var REC_EVI_CTX = null;
  function recEviWrap(id, fn) {
    var prev = REC_EVI_CTX, ctx = { id: id || '', maps: {} };
    REC_EVI_CTX = ctx;
    try {
      var res = fn();
      return { res: res, evi: ctx.maps };
    } finally {
      REC_EVI_CTX = prev;
    }
  }
  function recEviEnv(key, info, cid) {
    if (!REC_EVI_CTX || key == null) return;
    var id = cid || REC_EVI_CTX.id || '';
    var m = REC_EVI_CTX.maps[id] || (REC_EVI_CTX.maps[id] = {});
    m[String(key)] = info || {};
  }
  /* ============ 字段级来源轻量记录 ============
     每次识别仍是一个来源批次（recProv.bid）；条文状态里的 recField 只存字段初值、
     来源类型和指向批次原文引用池的短指针。原文不按字段重复存，旧存档没有 recField 也能正常打开。 */
  function recValText(v) {
    if (v == null || v === false) return '';
    if (v === true) return '√';
    if (Array.isArray(v) || typeof v === 'object') return '';
    return String(v).trim();
  }
  function recFieldSnapshot(id) {
    var st = S && S.c && S.c[id], out = {};
    if (!st) return out;
    var ev = st.ev || {};
    Object.keys(ev).forEach(function (k) {
      var t = recValText(ev[k]);
      if (t !== '') out[k] = t;
    });
    var sc = Array.isArray(st.s) ? st.s : [];
    for (var i = 0; i < sc.length; i++) {
      var sv = recValText(sc[i]);
      if (sv !== '') out['s:' + i] = sv;
    }
    var qv = recValText(st.q);
    if (qv !== '') out.q = qv;
    if (st.v === 'y') out.v = '达标';
    else if (st.v === 'n') out.v = '不达标';
    return out;
  }
  function recFieldCurrentText(id, key) {
    var st = S && S.c && S.c[id], snap = recFieldSnapshot(id);
    return snap[key] == null ? '' : snap[key];
  }
  function recHeadColText(b, col) {
    if (!b || !Array.isArray(b.h)) return '';
    var pos = 0;
    for (var i = 0; i < b.h.length; i++) {
      var cell = b.h[i] || {}, sp = +cell.s || 1;
      if (col >= pos && col < pos + sp) return String(cell.v == null ? '' : cell.v).replace(/\s+/g, ' ').trim();
      pos += sp;
    }
    return '';
  }
  function recCellAtCol(cells, col) {
    var pos = 0;
    for (var i = 0; i < (cells || []).length; i++) {
      var cell = cells[i] || {}, sp = +cell.s || 1;
      if (col >= pos && col < pos + sp) return cell;
      pos += sp;
    }
    return null;
  }
  function recRowCells(b, rid, st, bi) {
    if (rid === 'H') return b.h || [];
    if (/^\d+$/.test(String(rid))) return (b.r && b.r[+rid]) || [];
    var ins = st && st.ins && st.ins[bi];
    if (Array.isArray(ins)) {
      for (var i = 0; i < ins.length; i++) if (ins[i] && String(ins[i].id) === String(rid)) return ins[i].cells || [];
    }
    return [];
  }
  function recRowLabel(cells) {
    var out = [];
    (cells || []).forEach(function (cell) {
      if (!cell || cell.hid) return;
      var tx = '';
      if (cell.v != null) tx = String(cell.v);
      else if (Array.isArray(cell.parts)) {
        tx = cell.parts.filter(function (p) { return p && p.v != null; }).map(function (p) { return String(p.v); }).join('');
      }
      tx = tx.replace(/\s+/g, ' ').trim();
      if (tx && out.indexOf(tx) < 0) out.push(tx);
    });
    return out.join(' / ').slice(0, 36);
  }
  function recMixLabel(b, fi) {
    if (!b || !Array.isArray(b.parts)) return '';
    var n = 0, last = '';
    for (var i = 0; i < b.parts.length; i++) {
      var p = b.parts[i] || {};
      if (p.v != null && String(p.v).trim()) last = String(p.v).replace(/\s+/g, ' ').trim();
      if (p.v == null && !p.cb && !p.br) {
        if (n === fi) return last.slice(-28);
        n++;
      }
    }
    return last.slice(-28);
  }
  function recMixCbLabel(b, idx) {
    if (!b || !Array.isArray(b.parts)) return '';
    var n = 0, last = '';
    for (var i = 0; i < b.parts.length; i++) {
      var p = b.parts[i] || {};
      if (p.v != null && String(p.v).trim()) last = String(p.v).replace(/\s+/g, ' ').trim();
      if (p.cb) { if (n === idx) return last.slice(-28); n++; }
    }
    return '';
  }
  function recFieldLabel(id, key) {
    key = String(key || '');
    var st = S && S.c && S.c[id], c = BY && BY[id];
    var sm = key.match(/^s:(\d+)$/);
    if (sm) return scoreSlotName(id, +sm[1]) + '得分';
    if (key === 'q') return '手选得分';
    if (key === 'v') return '控制项判定';
    if (key === 't2_name') return '楼栋';
    if (key === 'm0_0' && id === '7.2.8') return '气候分区';
    var gm = key.match(/^g724_(g\d+)_(.+)$/);
    if (gm) {
      if (gm[2] === 'name') return '新增负荷表（' + gm[1] + '）· 楼栋';
      return '新增负荷表（' + gm[1] + '）· ' + recFieldLabel(id, 't3_' + gm[2]);
    }
    gm = key.match(/^g728_(g\d+)_(.+)$/);
    if (gm) {
      if (gm[2] === 'name') return '新增能耗表（' + gm[1] + '）· 楼栋';
      if (gm[2] === 'pct') return '新增能耗表（' + gm[1] + '）· 建筑能耗降低幅度';
      return '新增能耗表（' + gm[1] + '）· ' + recFieldLabel(id, 't2_' + gm[2]);
    }
    var mt = key.match(/^t(\d+)_([^_]+)_(\d+)_(\d+)(?:_(.+))?$/);
    if (mt) {
      var bi = +mt[1], rid = mt[2], col = +mt[3], opt = mt[5] || '';
      var b = c && c.ev && c.ev[bi];
      if (b && b.t === 'tb') {
        var rcells = recRowCells(b, rid, st, bi);
        var cell = recCellAtCol(rcells, col);
        var rowLab = rid === 'H' ? '' : recRowLabel(rcells);
        var colLab = recHeadColText(b, col);
        var optLab = '';
        if (opt && cell) {
          if (cell.items && /^\d+$/.test(opt) && cell.items[+opt] != null) optLab = String(cell.items[+opt]);
          else if (/^x\d+$/.test(opt)) optLab = '填空项 ' + (+opt.slice(1) + 1);
        }
        var parts = [];
        if (rowLab) parts.push(rowLab);
        if (colLab && colLab !== rowLab) parts.push(colLab);
        if (optLab) parts.push(optLab);
        if (parts.length) return parts.join(' / ');
      }
    }
    var mo = key.match(/^o(\d+)_(\d+)(?:_t)?$/);
    if (mo && c && c.ev && c.ev[+mo[1]] && c.ev[+mo[1]].items) {
      var it = c.ev[+mo[1]].items[+mo[2]];
      return (/^o\d+_\d+_t$/.test(key) ? '其他填写：' : '选项：') + (it != null ? String(it) : mo[2]);
    }
    var mm = key.match(/^m(\d+)_(\d+)$/);
    if (mm && c && c.ev && c.ev[+mm[1]]) {
      var blk = c.ev[+mm[1]], lab = recMixLabel(blk, +mm[2]);
      if (lab) return '填写：' + lab;
    }
    var mc = key.match(/^mc(\d+)_(\d+)$/);
    if (mc && c && c.ev && c.ev[+mc[1]]) {
      var lab2 = recMixCbLabel(c.ev[+mc[1]], +mc[2]);
      if (lab2) return '勾选：' + lab2;
    }
    if (/^n\d+$/.test(key)) return '简要说明';
    if (mt) {
      var b0 = c && c.ev && c.ev[+mt[1]], lab0 = '表 ' + (+mt[1] + 1) + ' · 第 ' + (+mt[3] + 1) + ' 列';
      if (b0 && b0.t === 'tb') lab0 = '表 ' + (+mt[1] + 1) + ' · ' + recHeadColText(b0, +mt[3]) + ' / 行 ' + mt[2];
      return lab0;
    }
    return impFieldLabel(id, key, {});
  }
  function recFieldQuoteIdx(rec, raw, meta, quote) {
    var q = recClip(String(quote == null ? '' : quote).replace(/\s+/g, ' ').trim(), 160);
    if (!q) return -1;
    if (!Array.isArray(rec.quotes)) rec.quotes = [];
    for (var i = 0; i < rec.quotes.length; i++) if (rec.quotes[i] && rec.quotes[i].t === q) return i;
    if (rec.quotes.length >= 60) return -1;
    raw = String(raw || '');
    var p = 0, at = raw.indexOf(q);
    if (at >= 0) p = recProvPageAt(raw, meta, at);
    else {
      /* 原文换行/制表符和引用里的空格不一致时，按“原位置映射”再找一次，避免按比例估算把页码算偏 */
      var mapAt = function (dropAll) {
        var s = '', idx = [], last = '';
        for (var i = 0; i < raw.length; i++) {
          var ch = raw.charAt(i);
          if (/\s/.test(ch)) {
            if (dropAll) continue;
            while (i + 1 < raw.length && /\s/.test(raw.charAt(i + 1))) i++;
            ch = ' ';
            if (!s || last === ' ') continue;
          }
          s += ch; idx.push(i); last = ch;
        }
        return { s: s, idx: idx };
      };
      var q1 = q.replace(/\s+/g, ' ').trim();
      var m1 = mapAt(false), at1 = m1.s.indexOf(q1);
      if (at1 >= 0) p = recProvPageAt(raw, meta, m1.idx[at1] || 0);
      else {
        var sq = q.replace(/\s+/g, ''), m2 = mapAt(true), at2 = m2.s.indexOf(sq);
        if (at2 >= 0) p = recProvPageAt(raw, meta, m2.idx[at2] || 0);
        else p = 0;
      }
    }
    rec.quotes.push({ p: p, t: q });
    return rec.quotes.length - 1;
  }
  function recFieldRecord(id, st, rec, beforeF, raw, meta, eviMap, mode) {
    var afterF = recFieldSnapshot(id), keys = {}, changed = 0;
    Object.keys(beforeF || {}).forEach(function (k) { keys[k] = 1; });
    Object.keys(afterF).forEach(function (k) { keys[k] = 1; });
    var rf = (st.recField && typeof st.recField === 'object' && !Array.isArray(st.recField)) ? st.recField : (st.recField = {});
    Object.keys(keys).forEach(function (k) {
      var oldV = (beforeF && beforeF[k] != null) ? beforeF[k] : '';
      var newV = afterF[k] != null ? afterF[k] : '';
      if (newV === oldV || newV === '') return;
      var inf = eviMap && eviMap[k] ? eviMap[k] : null;
      var src = inf && inf.s ? String(inf.s) : '';
      if (['doc', 'calc', 'std', 'fill', 'rule', 'model'].indexOf(src) < 0) src = '';
      var by = inf && inf.by ? recClip(String(inf.by), 220) : '';
      var scoreM = k.match(/^s:(\d+)$/);
      if (!src) {
        if (k === 'v') { src = 'rule'; by = by || '按识别结果更新控制项判定'; }
        else if (k === 'q') { src = 'calc'; by = by || '手选得分按识别内容调整'; }
        else if (scoreM) { src = 'calc'; by = by || (scoreSlotName(id, +scoreM[1]) + '按识别内容自动计算/判定'); }
        else if (mode === 'model') src = 'model';
        else src = 'rule';
      }
      if (scoreM && !by) by = scoreSlotName(id, +scoreM[1]) + '按识别内容自动计算/判定';
      var qidx = -1;
      if (inf && inf.q) qidx = recFieldQuoteIdx(rec, raw, meta, inf.q);
      var dep = [];
      if (inf && inf.dep) {
        if (Array.isArray(inf.dep)) dep = inf.dep;
        else dep = [inf.dep];
        dep = dep.filter(function (x) { return x != null && String(x).trim(); }).slice(0, 8).map(function (x) { return String(x).trim(); });
      }
      var f = { b: rec.bid || '', v: newV, s: src, n: recClip(recFieldLabel(id, k), 100) };
      if (qidx >= 0) f.q = qidx;
      if (by) f.by = by;
      if (dep.length) f.dep = dep;
      rf[k] = f;
      changed++;
    });
    var fkeys = Object.keys(rf);
    while (fkeys.length > 400) { delete rf[fkeys.shift()]; }
    if (!fkeys.length) { try { delete st.recField; } catch (e) { } }
    return changed;
  }
  var REC_BID_SEQ = 0;
  function recProvAdd(ids, before, opts) {
    if (!S || !S.c) return 0;
    opts = opts || {};
    var basis = [];
    var pushBasis = function (arr) {
      (arr || []).forEach(function (x) {
        if (basis.length >= 8) return;
        var s = recClip(x, 180);
        if (s && basis.indexOf(s) < 0) basis.push(s);
      });
    };
    pushBasis(opts.done);
    pushBasis(opts.fails);
    var note = recClip(opts.note || '', 700);
    var src = recProvExtract(opts.text || '', opts.meta || {}, basis.length ? basis : [note]);
    var name = recClip(opts.name || '文件', 180).replace(/（模型）$/, '');
    var mode = (opts.mode === 'model' || /（模型）$/.test(String(opts.name || '')) || (opts.meta && opts.meta.kind === 'ai')) ? 'model' : 'local';
    var count = Math.max(0, parseInt(opts.count, 10) || 0);
    var now = Date.now();
    var bid = 'b' + now.toString(36) + (++REC_BID_SEQ).toString(36);
    var added = 0;
    (ids || []).forEach(function (id) {
      var st = S.c[id];
      if (!st || typeof st !== 'object') return;
      var d = recDataSig(id), s = recScoreSig(id);
      if (before && before[id] && d === before[id].d && s === before[id].s) return;
      var rec = {
        bid: bid, time: now, name: name, mode: mode, kind: src.kind,
        page: src.page, pages: src.pages,
        excerpt: src.excerpt, basis: basis.slice(), quotes: [], note: note, count: count,
        snapData: d, snapScore: s
      };
      recFieldRecord(id, st, rec, before && before[id] && before[id].f, opts.text || '', opts.meta || {},
        (opts.evi && opts.evi[id]) || null, mode);
      if (!Array.isArray(st.recProv)) st.recProv = [];
      st.recProv.unshift(rec);
      if (st.recProv.length > REC_PROV_MAX) st.recProv.length = REC_PROV_MAX;
      added++;
    });
    return added;
  }
  function recProvTime(ts) {
    var n = +ts || 0;
    if (!n) return '—';
    var d = new Date(n);
    function p2(v) { return (v < 10 ? '0' : '') + v; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function recProvPageLabel(rec) {
    if (!rec) return '—';
    if (+rec.page > 0) return '第 ' + rec.page + ' 页' + (+rec.pages > 0 ? '（共 ' + rec.pages + ' 页）' : '');
    if (rec.kind === 'ocr' || rec.kind === 'image') return '图片 OCR（无页码）';
    if (rec.kind === 'xlsx' || rec.kind === 'xls' || rec.kind === 'csv' || rec.kind === 'et') return '表格（无固定页码）';
    return '未定位页码';
  }
  var REC_SRC_LABEL = { doc: '原文识别', calc: '规则计算', std: '规范查表', fill: '自动补全', rule: '规则写入', model: '模型识别' };
  function recFieldValDisp(v, max) {
    var s = String(v == null ? '' : v);
    if (s === '') return '（空）';
    return recClip(s.replace(/\s+/g, ' '), max || 70);
  }
  function recFieldCurHTML(cur, init, max) {
    var ch = cur !== init; max = max || 70;
    var h = '<span class="prov-fcv">' + esc(recFieldValDisp(cur, max)) + '</span>';
    if (ch) h += '<div class="prov-finit">识别初值：' + esc(recFieldValDisp(init, max)) + '</div>';
    return h;
  }
  function recFieldSearchBatch(st, bid) {
    if (!bid || !st || !Array.isArray(st.recProv)) return null;
    for (var i = 0; i < st.recProv.length; i++) if (st.recProv[i] && st.recProv[i].bid === bid) return st.recProv[i];
    return null;
  }
  function recFieldTableHTML(id, st) {
    var rf = st && st.recField;
    if (!rf || typeof rf !== 'object') return '';
    var keys = Object.keys(rf);
    if (!keys.length) return '';
    var rows = [], modN = 0, shown = 0, snapNow = recFieldSnapshot(id);
    keys.forEach(function (k) {
      var f = rf[k];
      if (!f || typeof f !== 'object') return;
      var cur = snapNow[k] == null ? '' : snapNow[k], init = String(f.v == null ? '' : f.v);
      var ch = cur !== init;
      if (ch) modN++;
      if (shown >= 200) return;
      shown++;
      var rec = recFieldSearchBatch(st, f.b);
      var src = REC_SRC_LABEL[f.s] ? f.s : 'rule';
      var srcLab = REC_SRC_LABEL[src] || '规则写入';
      var batchTxt = rec ? (rec.name || '文件') : '来源批次已过期';
      var qe = null;
      if (f.q != null && rec && Array.isArray(rec.quotes) && rec.quotes[+f.q]) qe = rec.quotes[+f.q];
      var pageTxt = '';
      if (qe) pageTxt = (+qe.p > 0 ? '原文第 ' + qe.p + ' 页' : '原文页码未定位');
      else if (rec) pageTxt = '批次定位 ' + recProvPageLabel(rec);
      else pageTxt = '仅保留字段初值';
      var eviH = '';
      if (qe && qe.t) eviH += '<div class="prov-fquote">“' + esc(qe.t) + '”</div>';
      if (f.by) eviH += '<div class="prov-fbasis">依据：' + esc(f.by) + '</div>';
      if (Array.isArray(f.dep) && f.dep.length) {
        var depLabs = f.dep.slice(0, 6).map(function (dk) {
          var lab = '';
          try { lab = recFieldLabel(id, dk); } catch (e) { lab = ''; }
          return lab || dk;
        });
        eviH += '<div class="prov-fdep">依赖：' + esc(recClip(depLabs.join('、'), 100)) + '</div>';
      }
      if (!eviH) {
        eviH = '<div class="prov-fnone">' + (src === 'rule' || src === 'model'
          ? '本次识别写入，未定位到单字段原文；可查看下方批次片段'
          : '未定位到单字段原文；可查看下方批次片段') + '</div>';
      }
      var grp = src === 'doc' ? 'doc' : ((src === 'calc' || src === 'std') ? 'calcstd' : 'other');
      var lab = String(f.n == null ? k : f.n);
      rows.push('<tr class="prov-frow' + (ch ? ' prov-fchanged' : '') + '" data-prov-fk="' + esc(k) +
        '" data-prov-v="' + esc(init) + '" data-prov-fsrc="' + esc(src) +
        '" data-prov-fgrp="' + grp + '" data-prov-fmod="' + (ch ? '1' : '0') + '">' +
        '<td class="prov-flabel"><span>' + esc(lab) + '</span></td>' +
        '<td class="prov-fcur" data-prov-fcur>' + recFieldCurHTML(cur, init, 70) + '</td>' +
        '<td class="prov-fsrcCell"><span class="prov-fsrc s-' + esc(src) + '">' + esc(srcLab) + '</span>' +
        '<div class="prov-fbatch" title="' + esc(batchTxt + ' · ' + pageTxt) + '">' + esc(batchTxt) + ' · ' + esc(pageTxt) + '</div></td>' +
        '<td class="prov-fevi">' + eviH + '</td></tr>');
    });
    if (!rows.length) return '';
    var more = keys.length > shown ? '<div class="prov-fmore">另有 ' + (keys.length - shown) + ' 个字段未展开显示</div>' : '';
    return '<div class="prov-fields">' +
      '<div class="prov-fhead"><b>字段来源</b><span class="prov-fstat">共 ' + keys.length + ' 个字段' +
      (modN ? ' · <em>' + modN + ' 项识别后已修改</em>' : ' · 均与识别时一致') + '</span></div>' +
      '<div class="prov-ffilter">' +
      '<button type="button" class="prov-fbtn on" data-prov-filter="all">全部 ' + keys.length + '</button>' +
      '<button type="button" class="prov-fbtn" data-prov-filter="doc">原文</button>' +
      '<button type="button" class="prov-fbtn" data-prov-filter="calcstd">计算 / 规范</button>' +
      '<button type="button" class="prov-fbtn" data-prov-filter="mod">已修改 ' + modN + '</button>' +
      '</div>' +
      '<div class="prov-fwrap"><table class="prov-ftable"><thead><tr>' +
      '<th>字段</th><th>当前值</th><th>来源</th><th>原文 / 依据</th>' +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' + more + '</div>';
  }
  function recProvPanel(id, st) {
    if (!st || !Array.isArray(st.recProv) || !st.recProv.length) return '';
    var curD = recDataSig(id), curS = recScoreSig(id);
    var rows = st.recProv.map(function (rec, idx) {
      var modTxt = idx === 0
        ? (curD !== rec.snapData ? '数据识别后已人工修改' : '数据与识别时一致')
        : '历史记录';
      var modCls = idx === 0 && curD !== rec.snapData ? ' prov-mod changed' : ' prov-mod';
      var scoreTxt = idx === 0
        ? (curS !== rec.snapScore ? '得分/判定识别后已修改' : '得分/判定与识别时一致')
        : '';
      var basisHtml = '';
      if (rec.basis && rec.basis.length) {
        basisHtml = '<div class="prov-sub">自动计算依据</div><ul class="prov-basis">' +
          rec.basis.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
      }
      if (rec.note) basisHtml += '<div class="prov-note">' + esc(rec.note) + '</div>';
      return '<div class="prov-item">' +
        '<div class="prov-hd"><b>' + esc(rec.name || '文件') + '</b>' +
        '<span class="prov-kind ' + (rec.mode === 'model' ? 'model' : 'local') + '">' +
        (rec.mode === 'model' ? '模型识别' : '本地规则') + '</span>' +
        '<span class="prov-time">' + esc(recProvTime(rec.time)) + '</span></div>' +
        '<div class="prov-meta"><span>页码：' + esc(recProvPageLabel(rec)) + '</span>' +
        (rec.count ? '<span>写入 ' + rec.count + ' 项</span>' : '') +
        '<span class="' + modCls.trim() + '"' + (idx === 0 ? ' data-prov-d="1"' : '') + '>' + modTxt + '</span>' +
        (scoreTxt ? '<span class="' + (idx === 0 && curS !== rec.snapScore ? 'prov-mod changed' : 'prov-mod') + '"' + (idx === 0 ? ' data-prov-s="1"' : '') + '>' + scoreTxt + '</span>' : '') +
        '</div>' +
        (rec.excerpt ? '<div class="prov-sub">原文片段</div><div class="prov-ex">' + esc(rec.excerpt) + '</div>' : '') +
        basisHtml +
        '</div>';
    }).join('');
    var fieldHtml = recFieldTableHTML(id, st);
    var fieldN = fieldHtml ? Object.keys(st.recField || {}).length : 0;
    return '<details class="prov no-print" data-prov="' + esc(id) + '">' +
      '<summary>识别来源 <span class="prov-count">' + st.recProv.length + ' 条记录' +
      (fieldN ? ' · ' + fieldN + ' 个字段' : '') + '</span></summary>' +
      '<div class="prov-body">' + fieldHtml + rows + '</div></details>';
  }
  /* 用户改数据/得分后，不必重绘整页也能把“识别后是否已修改”更新过来 */
  function refreshProvStatus() {
    if (typeof CUR === 'undefined' || CUR.page !== 'clause' || !CUR.id) return;
    if (!S || !S.c) return;
    var box = document.querySelector('.prov[data-prov="' + CUR.id + '"]');
    var st = S.c[CUR.id];
    if (!box || !st || !Array.isArray(st.recProv) || !st.recProv.length) return;
    var rec = st.recProv[0];
    var dEl = box.querySelector('[data-prov-d]');
    if (dEl) {
      var dCh = recDataSig(CUR.id) !== rec.snapData;
      dEl.textContent = dCh ? '数据识别后已人工修改' : '数据与识别时一致';
      dEl.className = 'prov-mod' + (dCh ? ' changed' : '');
    }
    var sEl = box.querySelector('[data-prov-s]');
    if (sEl) {
      var sCh = recScoreSig(CUR.id) !== rec.snapScore;
      sEl.textContent = sCh ? '得分/判定识别后已修改' : '得分/判定与识别时一致';
      sEl.className = 'prov-mod' + (sCh ? ' changed' : '');
    }
    var rows = box.querySelectorAll('.prov-frow');
    var modN = 0, curSnap = recFieldSnapshot(CUR.id);
    var activeBtn = box.querySelector('.prov-fbtn.on');
    var flt = activeBtn ? activeBtn.getAttribute('data-prov-filter') : 'all';
    Array.prototype.forEach.call(rows, function (tr) {
      var fk = tr.getAttribute('data-prov-fk') || '';
      var init = tr.getAttribute('data-prov-v') || '';
      var cur = curSnap[fk] == null ? '' : curSnap[fk];
      var ch = cur !== init;
      if (ch) modN++;
      tr.classList.toggle('prov-fchanged', ch);
      tr.setAttribute('data-prov-fmod', ch ? '1' : '0');
      var cEl = tr.querySelector('[data-prov-fcur]');
      if (cEl) cEl.innerHTML = recFieldCurHTML(cur, init, 70);
      var grp = tr.getAttribute('data-prov-fgrp') || '';
      tr.hidden = !(flt === 'all' || (flt === 'doc' && grp === 'doc') || (flt === 'calcstd' && grp === 'calcstd') || (flt === 'mod' && ch));
    });
    var stat = box.querySelector('.prov-fstat');
    if (stat) stat.innerHTML = '共 ' + rows.length + ' 个字段' + (modN ? ' · <em>' + modN + ' 项识别后已修改</em>' : ' · 均与识别时一致');
    var modBtn = box.querySelector('.prov-fbtn[data-prov-filter="mod"]');
    if (modBtn) modBtn.textContent = '已修改 ' + modN;
  }
  function mtHasData(st) {
    var mt = st && st.mt;
    if (!mt || typeof mt !== 'object') return false;
    return Object.keys(mt).some(function (k) { return !!mt[k] && String(mt[k]).trim() !== ''; });
  }
  function attHasData(st) {
    var att = st && st.att;
    if (!Array.isArray(att)) return false;
    return att.some(function (row) {
      return Array.isArray(row) && row.some(function (v) { return String(v == null ? '' : v).trim() !== ''; });
    });
  }
  function t711Checked(v) {
    return v === true || v === 1 || v === '1' || String(v == null ? '' : v).trim() === '√';
  }
  /* 7.1.1 纯检查：参数值与表内「是否满足」/控制项状态是否矛盾（不修改状态） */
  function t711DataIssue(st) {
    if (!st || !st.ev) return '';
    var ev = st.ev, badChecked = 0, okUnchecked = 0, badCtl = 0, anyBadRow = false;
    for (var ri = 1; ri <= 20; ri++) {
      var origR = ri <= 6 ? ri : ri + 1;
      var refRaw = ev['t4_' + ri + '_8_1'];
      var ref = parseFloat(refRaw);
      var refOk = refRaw != null && String(refRaw).trim() !== '' && String(refRaw).trim() !== '/' && isFinite(ref);
      if (!refOk) continue;
      var any = false, allOk = true;
      for (var c = 5; c <= 7; c++) {
        var raw = ev['t4_' + ri + '_' + c + '_1'];
        if (raw == null || String(raw).trim() === '' || String(raw).trim() === '/') continue;
        var a = parseFloat(raw);
        if (!isFinite(a)) continue;
        any = true;
        var ok = origR >= 20 ? a >= ref : a <= ref;
        if (!ok) allOk = false;
      }
      if (!any) continue;
      var ck = t711Checked(ev['t4_' + ri + '_9_1']);
      if (!allOk) {
        anyBadRow = true;
        if (ck) badChecked++;
      } else if (!ck) {
        okUnchecked++;
      }
    }
    if (anyBadRow && st.v === 'y') badCtl = 1;
    var msg = [];
    if (badChecked) msg.push('有 ' + badChecked + ' 行参数不满足限值但「是否满足」仍勾选');
    else if (badCtl) msg.push('参数存在不满足限值的行，但控制项仍为「达标」');
    if (okUnchecked) msg.push('有 ' + okUnchecked + ' 行参数已满足限值但「是否满足」未勾选');
    return msg.join('；');
  }

  /* 控制项状态：'y' 达标 / 'n' 不达标 / 'u' 待确认（默认；旧 ok:false 兼容为不达标，
     旧 ok:true 只是历史自动默认值，不再当作已确认） */
  function ctlVal(id) {
    var st = cs(id);
    if (st.v === 'n' || st.v === 'y') return st.v;
    if (st.ok === false) return 'n';
    return 'u';
  }

  function chapterStat(code) {
    var ch = CHMAP[code], earned = 0, ctl = 0, ctlOK = 0, ctlN = 0, ctlPending = 0, filled = 0, cnt = 0;
    CS.forEach(function (c) {
      if (c.ch !== code) return;
      cnt++;
      if (c.type === 'control') {
        ctl++;
        var cv = ctlVal(c.id);
        if (cv === 'y') ctlOK++;
        else if (cv === 'n') ctlN++;
        else ctlPending++;
        if (cv === 'y' || cv === 'n') filled++;
      } else if (c.type === 'note' || c.preNo) { /* 一般规定/预评价不计分不参与填写进度 */ }
      else { var sc = clauseScore(c.id); earned += sc; if (sc > 0 || clauseRaw(c.id) > 0) filled++; }
    });
    if (code === '9') earned = Math.min(earned, 100);
    return { earned: r1(earned), full: ch.eff, ctl: ctl, ctlOK: ctlOK, ctlN: ctlN, ctlPending: ctlPending, filled: filled, cnt: cnt };
  }
  function totals() {
    var t = { 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 }, ctl = 0, ctlOK = 0, ctlN = 0, ctlPending = 0;
    CS.forEach(function (c) {
      if (c.type === 'control') {
        ctl++;
        var cv = ctlVal(c.id);
        if (cv === 'y') ctlOK++;
        else if (cv === 'n') ctlN++;
        else ctlPending++;
      } else t[c.ch] += clauseScore(c.id);
    });
    t[9] = Math.min(t[9], 100);
    var allCtl = ctlOK === ctl;
    /* 控制项没有全部达标时 Q0 不能按 400 计，否则 Q 会虚高；这与表 2 的 Q0 写法保持一致。 */
    var qRaw = ((allCtl ? 400 : 0) + t[4] + t[5] + t[6] + t[7] + t[8] + t[9]) / 10;
    /* 总分保留一位小数，星级和页面/导出表都按这个显示值判定，避免 59.5 显示成 60 却没有星。 */
    var q = Math.round(qRaw * 10) / 10;
    var fails = [];
    ['4', '5', '6', '7', '8'].forEach(function (k) {
      var need = CHMAP[k].eff * 0.3;
      if (t[k] + 1e-9 < need) fails.push(CHMAP[k].name + '需≥' + r1(need) + '（实得' + r1(t[k]) + '）');
    });
    var star = q >= 85 ? 3 : q >= 70 ? 2 : q >= 60 ? 1 : 0;
    return {
      t: t, q: q, star: star, finalStar: (allCtl && !fails.length) ? star : 0,
      ctl: ctl, ctlOK: ctlOK, ctlN: ctlN, ctlPending: ctlPending, allCtl: allCtl, fails: fails,
      scoreSum: r1(t[4] + t[5] + t[6] + t[7] + t[8] + t[9])
    };
  }
  function filledCount() {
    var n = 0;
    CS.forEach(function (c) {
      if (c.type === 'control') {
        var cv = ctlVal(c.id);
        if (cv === 'y' || cv === 'n') n++;
      }
      else if (c.preNo || c.type === 'note') { /* 不计入填写进度 */ }
      else if (clauseScore(c.id) > 0 || clauseRaw(c.id) > 0) n++;
    });
    return n;
  }
  function fillableCount() {
    return CS.filter(function (c) {
      return c.type === 'control' || (c.type !== 'note' && !c.preNo);
    }).length;
  }
  var STARNAME = ['', '一星级', '二星级', '三星级'];
  var GRADE_RANK = { '基本级': 0, '一星级': 1, '二星级': 2, '三星级': 3 };
  /* 按当前数据可评定的等级（单一来源，供需给首页提示和导出前检查共用）：
     控制项未全部确认或存在不达标时暂不能评定；全部达标后按星级计算结果，
     未达到星级分数/门槛时按基本级。 */
  function calcGradeInfo(T) {
    T = T || totals();
    var why = [];
    if (T.ctlPending > 0) why.push('还有 ' + T.ctlPending + ' 条控制项待确认');
    if (T.ctlN > 0) why.push('有 ' + T.ctlN + ' 条控制项不达标');
    if (why.length) return { valid: false, rank: null, label: '', reason: why.join('，') };
    var label = T.finalStar ? STARNAME[T.finalStar] : '基本级';
    var reason = '';
    if (!T.finalStar) {
      reason = (T.fails && T.fails.length)
        ? '控制项全部达标，但 30% 门槛未满足，仅达到基本级'
        : '控制项全部达标，当前得分未达到一星级门槛，仅达到基本级';
    }
    return { valid: true, rank: T.finalStar || 0, label: label, reason: reason };
  }
  function gradeHintHTML(T) {
    var gi = calcGradeInfo(T || totals());
    var lv = String((S.project && S.project.level) || '').trim();
    if (!gi.valid) {
      return '<span class="grade-hint-item warn">暂不能评定：' + esc(gi.reason) +
        (lv ? '（当前填写：' + esc(lv) + '）' : '') + '</span>';
    }
    if (lv === gi.label) {
      return '<span class="grade-hint-item ok">按当前数据：' + esc(gi.label) + '（与填写一致）</span>';
    }
    var lr = GRADE_RANK[lv];
    var up = lr != null && lr > gi.rank;
    var msg;
    if (!lv) msg = '按当前数据：' + gi.label + '（Q=' + T.q + '）';
    else if (up) msg = '填写等级高于按当前数据可达到的等级：' + gi.label + '（Q=' + T.q + '）';
    else msg = '按当前数据已达到：' + gi.label + '（Q=' + T.q + '）';
    return '<span class="grade-hint-item ' + (up ? 'bad' : 'warn') + '">' + esc(msg) + '</span>' +
      '<button type="button" class="btn sm accent grade-sync" data-sync-level="1">采用' + esc(gi.label) + '</button>';
  }
  function refreshGradeHint() {
    var box = document.getElementById('gradeHint');
    if (!box) return;
    var T = totals();
    box.innerHTML = gradeHintHTML(T);
  }
  function syncDeclaredLevel() {
    var gi = calcGradeInfo(totals());
    if (!gi.valid) { toast('当前数据暂不能评定等级：' + gi.reason); return false; }
    S.project = S.project || {};
    S.project.level = gi.label;
    save();
    var sel = document.querySelector('#view [data-p="level"]');
    if (sel) sel.value = gi.label;
    refreshGradeHint();
    toast('已采用计算等级：' + gi.label);
    return true;
  }

  /* ================= router ================= */
  var CUR = { page: 'home' };
  function parseHash() {
    var p = (location.hash || '#/').replace(/^#\/?/, '').split('/').filter(Boolean);
    if (p[0] === 'c' && p[1]) {
      if (p[2] === 'exp' && p[1]) return { page: 'exp', id: p[1] };      // #/c/4.1.1/exp
      if (p[3] === 'exp' && p[2]) return { page: 'exp', id: p[2] };      // #/c/4/4.1.1/exp
      if (p[2]) return { page: 'clause', id: p[2] };
      return { page: 'chapter', code: p[1] };
    }
    return { page: 'home' };
  }
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  /* 异步导入/模型识别完成后，只有用户当前仍停在这条条文页才重绘正文；
     否则会把手动切到的首页/其他条文 DOM 覆盖掉，而 CUR 还指着原页面（CUR 与 DOM 脱节）。 */
  function renderClauseIfCurrent(id) {
    if (CUR && CUR.page === 'clause' && CUR.id === id) {
      try { renderClause(id); return true; } catch (e) { try { console.error(e); } catch (e2) { } }
    }
    return false;
  }
  var FLASH_ID = null;   /* 跳到得分表后要高亮的条文 */
  function route() {
    CUR = parseHash();
    window.scrollTo(0, 0);
    try {
      if (CUR.page === 'home') renderHome();
      else if (CUR.page === 'chapter') renderChapter(CUR.code);
      else if (CUR.page === 'clause') renderClause(CUR.id);
      else if (CUR.page === 'exp') renderExp(CUR.id);
      renderTopMid();
      renderNav();
    } catch (e) {
      /* 渲染抛错时不留白屏：给一个能自救的错误页（清掉本机存档后重载） */
      try { console.error(e); } catch (e2) { }
      view.innerHTML = '<div class="card" style="max-width:620px;margin:48px auto"><div class="card-hd">' +
        '<h2>数据异常</h2></div><div class="card-bd" style="line-height:1.9">' +
        '<p>这份数据里有无法识别的内容，页面渲染中断了：</p>' +
        '<p style="color:var(--danger);font-size:12.5px">' + esc(String((e && e.message) || e)) + '</p>' +
        '<p>可以先尝试「重置本机存档」（不会删除你已经保存的 .gbr 文件），然后重新打开文件。</p>' +
        '<p style="margin-top:16px"><a class="btn sm accent" id="btnResetStore">重置本机存档并重载</a></p>' +
        '</div></div>';
    }
  }
  function renderTopMid() {
    var T = totals();
    var starTxt = T.finalStar ? STARNAME[T.finalStar]
      : (T.ctlN ? (T.q >= 60 ? '条件未满足' : '未达星级')
        : (T.ctlPending ? '星级待确认' : (T.q >= 60 ? '条件未满足' : '未达星级')));
    var starCls = T.finalStar ? 'gold' : (T.ctlN ? (T.q >= 60 ? 'red' : 'gray') : (T.ctlPending ? 'gold' : (T.q >= 60 ? 'red' : 'gray')));
    document.getElementById('topbarMid').innerHTML =
      '<span class="pill">总得分 <b style="font-size:13px">' + T.q + '</b> / 107</span>' +
      '<span class="pill ' + starCls + '">' + starTxt + '</span>' +
      (T.ctlPending ? '<span class="pill gold">控制项待确认 ' + T.ctlPending + ' 条</span>' : '') +
      (T.ctlN ? '<span class="pill red">控制项不达标 ' + T.ctlN + ' 条</span>' : '');
  }
  function refreshTopNav() {
    if (typeof renderTopMid === 'function') renderTopMid();
    if (typeof renderNav === 'function') renderNav();
  }

  /* ================= home ================= */
  function mfListRowsHTML(k) {
    var P = S.project || {};
    var lines = String(P[k] || '').split(/\r?\n/);
    if (!lines.length) lines = [''];
    var h = '';
    lines.forEach(function (ln, li) {
      var ph = k === 'partners' ? (li === 0 ? '点击填写（设计、咨询等单位）' : '再填一个') : (li === 0 ? '点击填写' : '再填一个');
      h += '<div class="mf-row"><input data-mf-k="' + k + '" data-mf-i="' + li + '" value="' + esc(ln) + '"' +
        ' placeholder="' + ph + '">' +
        '<b class="mf-btn" data-mf-add="' + k + '" title="在下面加一行">＋</b>' +
        /* 只有一行时 ✕ 隐藏但仍占位，保证各字段输入框宽度一致 */
        (lines.length > 1
          ? '<b class="mf-btn del" data-mf-del="' + k + '" data-mf-ri="' + li + '" title="删除这一行">✕</b>'
          : '<b class="mf-btn del" style="visibility:hidden">✕</b>') +
        '</div>';
    });
    return h;
  }

  function szZ() {
    if (!S.project) S.project = {};
    if (!S.project.sz || typeof S.project.sz !== 'object' || Array.isArray(S.project.sz)) S.project.sz = {};
    return S.project.sz;
  }
  function rvZ() {
    if (!S.project) S.project = {};
    if (!S.project.rv || typeof S.project.rv !== 'object' || Array.isArray(S.project.rv)) S.project.rv = {};
    return S.project.rv;
  }
  function rvCardHTML() { return ''; }

  function renderHome() {
    var P = S.project, T = totals(), f = filledCount(), fillTotal = fillableCount();
    var pct = Math.round(f / (fillTotal || 1) * 100);
    var h = '';

    h += '<div class="crumb"><span>首页</span><span class="sep">/</span><span>项目自评总述</span></div>';
    h += '<div class="hero">';

    h += '<div class="card" style="margin-bottom:0"><div class="card-hd"><h2>项目基本信息</h2>' +
      '<span class="sub">一、自评总述</span><span class="spacer"></span>' +
      '<a class="btn sm ghost no-print" id="btnImportReport" title="导入历史报告，预览后确认">⬆ 导入历史报告</a>' +
      '</div><div class="card-bd"><div class="form-grid">';
    /* 模板封面没有「编制单位 / 编制人」这一栏，填了也导不出去，干脆不显示 */
    var F = [['name', '项目名称（必填）'], ['builder', '建设单位名称'], ['partners', '参与单位名称'], ['reviewUnit', '审图单位名称'],
    ['type', '建筑类型'], ['level', '项目自评等级']];
    F.forEach(function (fd) {
      /* 项目名称、建设单位、参与单位、审图单位独占整行 */
      var k = fd[0], full = (k === 'name' || k === 'builder' || k === 'partners' || k === 'reviewUnit');
      h += '<div class="field' + (full ? ' full' : '') + '"><label>' + fd[1] + '</label>';
      if (k === 'type' || k === 'level') {
        var curVal = P[k] || '';
        var opts = k === 'type' ? ['', '住宅建筑', '公共建筑', '住宅+公建混合'] : ['', '基本级', '一星级', '二星级', '三星级'];
        h += '<select data-p="' + k + '">' + opts.map(function (o) {
          return '<option value="' + esc(o) + '"' + (curVal === o ? ' selected' : '') + '>' + (o || '— 请选择 —') + '</option>';
        }).join('') + '</select>';
        if (k === 'level') h += '<div class="grade-hint" id="gradeHint">' + gradeHintHTML(T) + '</div>';
      } else if (k === 'builder' || k === 'partners') {
        /* 建设单位 / 参与单位：一行一个，右下角「＋」自己加行、「✕」删掉多余行 */
        h += '<div class="mf-list" data-mf="' + k + '">' + mfListRowsHTML(k) + '</div>';
      } else {
        h += '<input data-p="' + k + '" value="' + esc(P[k] || '') + '"' + (k === 'reviewUnit' ? ' placeholder="如：施工图审查机构"' : '') + '>';
      }
      h += '</div>';
    });
    h += '</div></div></div>';

    h += '<div class="card" style="margin-bottom:0"><div class="card-hd"><h2>总得分 Q</h2>' +
      '<span class="sub">（Q0+Q1+…+Q5+QA）/10</span></div><div class="card-bd">' +
      '<div class="score-big"><div class="num" id="bigQ">' + T.q + '<small>/107</small></div>' +
      '<div class="cap">控制项 达标 ' + T.ctlOK + '/' + T.ctl + ' · 待确认 ' + T.ctlPending +
      (T.ctlN ? ' · 不达标 ' + T.ctlN : '') + ' · 评分项合计 ' + T.scoreSum + ' 分</div>' +
      '<div class="star-row">' + [1, 2, 3].map(function (i) {
        return '<span class="star' + (T.finalStar >= i ? ' on' : '') + '">★</span>';
      }).join('') + '</div>' +
      '<div style="margin-top:10px"><span class="pill ' + (T.finalStar ? 'gold' : (T.ctlPending && !T.ctlN ? 'gold' : 'gray')) + '">' +
      (T.finalStar ? STARNAME[T.finalStar] + '（自评）' : (T.ctlPending && !T.ctlN ? '控制项待确认' : '未达到星级要求')) + '</span></div></div>';
    h += '<div class="divider"></div><div class="kv"><dt>填写进度</dt><dd>' +
      '<div style="height:6px;background:var(--line-2);border-radius:99px;overflow:hidden">' +
      '<i class="prog" style="display:block;height:100%;width:' + pct + '%;background:linear-gradient(90deg,#1f7a4d,#2f9e68)"></i></div>' +
      '<span style="font-size:11.5px;color:var(--ink-3)">' + f + ' / ' + fillTotal + ' 条（' + pct + '%；不含 2 条一般规定、5 条预评价不计分）</span></dd></div>';
    var ctlHint = '';
    if (T.ctlN) ctlHint += '<b style="color:var(--danger)">存在 ' + T.ctlN + ' 条不达标控制项，不满足绿色建筑评价前提。</b>';
    if (T.ctlPending) ctlHint += (ctlHint ? '<br>' : '') +
      '<b style="color:var(--gold)">还有 ' + T.ctlPending + ' 条控制项待确认；全部确认达标前不判定星级，Q0 基础分暂不计入。</b>' +
      ' <button type="button" class="btn sm accent ctl-bulk" data-ctl-all="*">全部设为达标（' + T.ctlPending + '）</button>';
    if (!ctlHint) ctlHint = '控制项全部达标，满足评价前提。';
    h += '<div class="hint">' + ctlHint +
      (T.scoreSum > 0 && T.fails.length ? '<br><b style="color:var(--danger)">30% 门槛未满足：</b>' + T.fails.join('；') : '') +
      '<br>星级判定：Q≥60 一星、≥70 二星、≥85 三星，且每类指标评分项得分不低于该类满分的 30%。</div>';
    h += '</div></div></div>';

    /* 表1 · 自评总述 */
    h += '<div class="card"><div class="card-hd"><h2>表 1　绿色建筑技术要求自评</h2>' +
      '<span class="sub">3.2.8 条 · 一/二/三星级应满足的技术要求</span><span class="spacer"></span>' +
      '<a class="btn sm primary no-print" data-go="#/c/3.2.8/exp" title="查看 3.2.8 条文说明与技术细则">📖 条文说明</a>' +
      '<span class="pill ' + (T.finalStar ? 'gold' : 'gray') + '">当前自评 Q=' + T.q + '　' +
      (T.finalStar ? STARNAME[T.finalStar] : (T.ctlPending && !T.ctlN ? '控制项待确认' : '未达星级')) + '</span></div><div class="card-bd">' +
      '<div class="ev-p" style="line-height:1.95">' + esc(D.meta.summary || '') + '</div>' +
      techTableHTML() +
      '<div class="hint" style="margin-top:10px">' + (D.meta.notes || []).map(esc).join('<br>') + '</div>' +
      '</div></div>';

    /* 表2 */
    h += '<div class="card"><div class="card-hd"><h2>表 2　项目自评得分情况</h2>' +
      '<span class="sub">预评价阶段参评项总分 107 分</span><span class="spacer"></span>' +
      '<span class="pill">Q0 基础分 400</span></div><div class="card-bd tight"><div class="scroll-x">' +
      '<table class="tbl"><thead><tr><th style="width:132px">项目</th><th class="num">控制项<br>基础分值 Q0</th>' +
      CH.map(function (c) { return '<th class="num">' + c.name + '<br>' + (c.code === '9' ? 'QA' : 'Q' + (c.code - 3)) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      '<tr><td>满分</td><td class="num">400</td>' +
      CH.map(function (c) { return '<td class="num">' + c.eff + '</td>'; }).join('') + '</tr>' +
      '<tr><td>自评得分</td><td class="num"><b>' + (T.allCtl ? 400 : 0) + '</b>' +
      (T.ctlPending && !T.ctlN && !T.allCtl ? ' <span style="font-size:11px;color:var(--gold)">待确认</span>' : '') + '</td>' +
      CH.map(function (c) {
        var sc = T.t[c.code] || 0;
        var filled = c.code !== '9' && chHasScore(CS.filter(function (x) { return x.ch === c.code; }));
        var low = filled && below30(c.code, sc);
        return '<td class="num' + (low ? ' cell-low' : '') + '"><b style="color:' + (low ? 'var(--danger)' : 'var(--brand)') + ';font-size:15px">' + r1(sc) + '</b></td>';
      }).join('') + '</tr>' +
      '<tr><td>评分最低分<br><span class="th-note">各类满分×30%</span></td><td class="num" style="color:var(--ink-3)">—</td>' +
      CH.map(function (c) {
        if (c.code === '9') return '<td class="num" style="color:var(--ink-3)">—</td>';
        var sc = T.t[c.code] || 0, floor = c.eff * 0.3;
        var filled = chHasScore(CS.filter(function (x) { return x.ch === c.code; }));
        var low = filled && below30(c.code, sc);
        return '<td class="num' + (low ? ' cell-low' : '') + '"' + (low ? ' style="color:var(--danger)"' : (sc > 0 ? '' : ' style="color:var(--ink-3)"')) +
          ' title="' + c.name + '评分项满分 ' + c.eff + ' 分，不低于 30% 即 ' + r1(floor) + ' 分">' +
          (sc > 0 ? '≥' : '≥') + r1(floor) + '</td>';
      }).join('') + '</tr>' +
      '<tr class="total"><td>总得分 Q</td><td colspan="7" class="num" style="font-size:15px">' + T.q +
      '　　自评星级：' + (T.finalStar ? STARNAME[T.finalStar] : (T.ctlPending && !T.ctlN ? '控制项待确认' : '不满足')) + '</td></tr>' +
      '</tbody></table></div>' +
      '<div class="brief-box"><label>简要说明建筑功能、项目投资、用地面积、建筑面积、结构形式、建筑高度、建筑层数、单栋建筑个数等：</label>' +
      '<textarea data-p="brief" placeholder="如：本项目为研发办公，总投资 2.6 亿元，用地面积 1.8 万 m²，总建筑面积 3.2 万 m²，钢筋混凝土框架结构，地上 12 层、地下 2 层，建筑高度 49.5m，共 2 栋。">' +
      esc(P.brief || '') + '</textarea></div></div></div>';

    /* 深圳专篇补充资料：只放没有自动来源的少量字段，紧跟在表 2 之后 */
    var Z = szZ();
    var szF = [
      ['areaAbove', '地上建筑面积（㎡）', '如：30000'],
      ['areaBelow', '地下建筑面积（㎡）', '如：6000'],
      ['areaTotal', '总建筑面积（㎡）', '如：36000（不分地上地下时填）'],
      ['dailyWater', '平均日生活用水量（m3/㎡·a）', '如：0.65']
    ];
    h += '<div class="card" id="szCard"><div class="card-hd"><h2>深圳专篇补充资料</h2></div><div class="card-bd">' +
      '<div class="form-grid">';
    szF.forEach(function (fd) {
      h += '<div class="field"><label>' + fd[1] + '</label>' +
        '<input data-sz="' + fd[0] + '" inputmode="decimal" value="' + esc(Z[fd[0]] || '') + '" placeholder="' + fd[2] + '"></div>';
    });
    h += '</div></div></div>';

    /* 二、项目效果图 */
    var sc = S.scene || {};
    h += '<div class="card"><div class="card-hd"><h2>二、项目效果图</h2>' +
      '<span class="sub">需标示申报范围</span></div><div class="card-bd">' +
      '<div class="img-row" style="margin-top:0">' +
      imgBoxHTML(1, '1：项目效果图', '竣工；申报对象为部分时，应在整体中标示申报范围', sc.img1) +
      imgBoxHTML(2, '2：项目总平面图', '申报对象为部分时，应在整体中标示申报范围', sc.img2) +
      '</div></div></div>';

    view.innerHTML = h;
    autoSizeAll(view);
  }

  function techTableHTML() {
    var t = D.meta.tech;
    if (!t) return '';
    var st = S.tech || {};
    var o = '<div class="scroll-x" style="margin-top:4px"><table class="tbl tech-tbl">' +
      '<colgroup><col style="width:19%"><col style="width:10%"><col style="width:9%"><col style="width:9%">' +
      '<col style="width:20%"><col style="width:16.5%"><col style="width:16.5%"></colgroup><thead><tr>';
    t.head.forEach(function (c) {
      var v = c.v || '项目';
      o += '<th' + (c.s > 1 ? ' colspan="' + c.s + '"' : '') +
        (c.v ? '' : ' style="width:23%"') + '>' + esc(v) + '</th>';
    });
    o += '</tr></thead><tbody>';
    t.rows.forEach(function (row, ri) {
      o += '<tr>';
      row.forEach(function (c) {
        o += '<td' + (c.s > 1 ? ' colspan="' + c.s + '"' : '') +
          (c.s >= 4 ? ' style="font-size:12.5px;color:var(--ink-2)"' : '') + '>' + esc(c.v) + '</td>';
      });
      ['a', 'b'].forEach(function (k, ki) {
        var v = (st[ri] || {})[k] || '';
        var tl = (D.meta.loc.tech[ri] || [])[ki];
        /* 用多行框：内容长了自动换行、整个格都能看到，不再是单行 input 只显示一截 */
        o += '<td><textarea class="fill ta-fill" rows="1" data-tk="' + ri + '.' + k + '"' +
          (tl != null ? ' data-loc="' + esc(tl) + '"' : '') +
          ' placeholder="' + (k === 'a' ? '点击填写自评情况' : '点击填写证明路径') + '">' +
          esc(v) + '</textarea></td>';
      });
      o += '</tr>';
    });
    o += '</tbody></table></div>';
    return o;
  }

  function imgBoxHTML(idx, title, tip, img) {
    var safeSrc = (img && typeof img.data === 'string' &&
      /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(img.data))
      ? img.data : '';
    var has = !!safeSrc;
    return '<div class="img-box' + (has ? ' has' : '') + '" data-imgbox="' + idx + '">' +
      '<div class="img-hd"><b>' + title + '</b><span>' + tip + '</span></div>' +
      '<div class="img-body">' +
      (has ? '<img src="' + esc(safeSrc) + '" alt="">'
        : '<div class="img-empty" data-imgpick="' + idx + '">点击选择图片<small>JPG / PNG，自动压缩至 1400px</small></div>') +
      '</div><div class="img-ops">' +
      '<a class="btn sm" data-imgpick="' + idx + '">' + (has ? '更换图片' : '选择图片') + '</a>' +
      (has ? '<a class="btn sm ghost" data-imgdel="' + idx + '">删除</a>' : '') +
      '</div></div>';
  }

  function compressImage(file, cb) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var img = new Image();
      img.onload = function () {
        var maxW = 1400, w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height;
        if (w > maxW) { hh = Math.round(hh * maxW / w); w = maxW; }
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = hh;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, hh);
        ctx.drawImage(img, 0, 0, w, hh);
        cb(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { toast('图片读取失败'); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* 图片异步压缩完成后必须落回发起选择时的文档，不能写当前全局 S：
     用户在处理期间切到别的标签时，图片应仍写入原报告，避免串效果图。 */
  function applyPickedImage(myDoc, idx, dataUrl, name) {
    var d = myDoc && DOCS.indexOf(myDoc) >= 0 ? myDoc : null;
    if (!d) { toast('原报告标签已关闭，图片未写入'); return false; }
    var active = (d === DOCS[ACTIVE]) && (S === d.S);
    var target = active ? S : (d.S || (d.S = {}));
    target.scene = target.scene || {};
    target.scene['img' + idx] = { data: dataUrl, ext: 'jpeg', name: name };
    if (active) {
      save(); renderHome(); toast('已添加图片');
    } else {
      d._bodyDirty = true; d._curSig = null; d._sigDirty = true;
      persistDocs();
      renderTabs();
      toast('已添加图片到「' + docName(d) + '」');
    }
    return true;
  }

  function pickImage(idx) {
    var myDoc = DOCS[ACTIVE] || null;
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 12 * 1024 * 1024) { toast('图片过大（>12MB）'); return; }
      compressImage(f, function (dataUrl) {
        applyPickedImage(myDoc, idx, dataUrl, f.name);
      });
    };
    inp.click();
  }

  function renderNav() {
    var nav = document.getElementById('nav');
    if (!nav) return;
    var cur = CUR;
    var items = [{ c: '', n: '总览' }].concat(CH.map(function (c) {
      return { c: c.code, n: c.name };
    }));
    var curCh = cur.page === 'chapter' ? cur.code : (cur.page === 'clause' || cur.page === 'exp') && BY[cur.id] ? BY[cur.id].ch : null;
    var homeOn = cur.page === 'home' || (cur.page === 'exp' && cur.id === '3.2.8');
    nav.innerHTML = items.map(function (it) {
      var on = it.c === '' ? homeOn : curCh === it.c;
      return '<a class="' + (on ? 'on' : '') + '" data-go="' + (it.c ? '#/c/' + it.c : '#/') + '">' +
        (it.c ? '<i>' + it.c + '</i>' : '') + it.n + '</a>';
    }).join('');
  }

  /* ================= chapter ================= */
  function refreshChapterMeta() {
    if (CUR.page !== 'chapter') return;
    var ch = CHMAP[CUR.code], st = chapterStat(CUR.code);
    var el = document.querySelector('.ch-head .meta');
    if (el) {
      var ctlMeta = CUR.code === '9' ? ''
        : '<span>控制项 <b>' + st.ctlOK + '/' + st.ctl + '</b> 达标' +
          (st.ctlPending ? ' · 待确认 <b>' + st.ctlPending + '</b>' : '') +
          (st.ctlN ? ' · 不达标 <b>' + st.ctlN + '</b>' : '') + '</span>';
      el.innerHTML = (CUR.code === '9' ? '<span>加分项满分 <b>100</b></span>' : ctlMeta) +
        '<span>评分项 <b>' + r1(st.earned) + '</b> / ' + ch.eff + ' 分</span>' +
        '<span>条文 <b>' + st.cnt + '</b> 条</span>';
    }
    var pill = document.querySelector('.card-hd .pill');
    if (pill) pill.textContent = '合计 ' + r1(st.earned) + ' / ' + ch.eff;
    var bulk = document.querySelector('.ch-head [data-ctl-all]');
    if (bulk) {
      bulk.hidden = !st.ctlPending;
      bulk.textContent = '本章待确认 ' + st.ctlPending + ' 条设为达标';
    }
    /* 合计行低于满分 30% 时同步标红（第 9 章不参与 30% 门槛，但表尾合计数字照常刷新） */
    var tr = document.querySelector('.tbl.sub-tbl tr.total');
    if (tr) {
      if (CUR.code !== '9') {
        var low = chHasScore(CS.filter(function (c) { return c.ch === CUR.code; })) && below30(CUR.code, st.earned);
        tr.classList.toggle('tot-low', low);
        var tag = tr.querySelector('.low-tag');
        if (low && !tag) {
          var td = tr.firstElementChild;
          tag = document.createElement('span');
          tag.className = 'low-tag';
          tag.textContent = '低于满分 30%（' + r1(ch.eff * 0.3) + ' 分）';
          if (td) td.appendChild(tag);
        } else if (!low && tag) tag.parentNode.removeChild(tag);
      }
      var cells = tr.querySelectorAll('td');
      if (cells.length) cells[cells.length - 1].textContent = r1(st.earned);
    }
  }

  function renderChapter(code) {
    var ch = CHMAP[code];
    if (!ch) return go('#/');
    var list = CS.filter(function (c) { return c.ch === code; });
    var st = chapterStat(code);
    var h = '';

    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span><span>自评内容</span>' +
      '<span class="sep">/</span><span>' + ch.code + ' ' + ch.name + '</span></div>';
    h += '<div class="ch-head"><h2>' + ch.code + '　' + ch.name + '</h2><div class="meta">' +
      (code === '9' ? '<span>加分项满分 <b>100</b></span>'
        : '<span>控制项 <b>' + st.ctlOK + '/' + st.ctl + '</b> 达标' +
          (st.ctlPending ? ' · 待确认 <b>' + st.ctlPending + '</b>' : '') +
          (st.ctlN ? ' · 不达标 <b>' + st.ctlN + '</b>' : '') + '</span>') +
      '<span>评分项 <b>' + r1(st.earned) + '</b> / ' + ch.eff + ' 分</span>' +
      '<span>条文 <b>' + list.length + '</b> 条</span></div>' +
      '<div class="right no-print">' +
      (code !== '9' ? '<a class="btn sm accent ctl-bulk" data-ctl-all="' + code + '"' + (st.ctlPending ? '' : ' hidden') +
        '>本章待确认 ' + st.ctlPending + ' 条设为达标</a>' : '') +
      '<a class="btn sm" data-go="#/">← 返回总览</a></div></div>';

    h += '<div class="card"><div class="card-hd"><h2>' + (code === '9' ? '加分项得分表' : '得分表') + '</h2>' +
      '<span class="sub">点击条文查看详情；分值可直接填写</span>' +
      '<span class="spacer"></span><span class="pill">合计 ' + r1(st.earned) + ' / ' + ch.eff + '</span></div>' +
      '<div class="card-bd tight"><div class="scroll-x"><table class="tbl sub-tbl">' +
      '<colgroup><col style="width:96px"><col style="width:82px"><col><col style="width:64px"><col style="width:218px"></colgroup>' +
      '<thead><tr><th>子项</th><th>条文编号</th><th>条文</th>' +
      '<th class="num">满分</th><th class="num">' +
      (code === '9' ? '自评得分' : '达标 / 得分') + '</th></tr></thead><tbody>';

    /* 同一子项的连续条文合并成一格，视觉上按子项分组 */
    var groups = [];
    list.forEach(function (c) {
      var nm = c.type === 'control' ? '控制项' : (c.sub || c.secName || '评分项');
      if (!groups.length || groups[groups.length - 1].n !== nm) groups.push({ n: nm, start: 0, len: 0 });
      groups[groups.length - 1].len++;
    });
    var gIdx = [];
    groups.forEach(function (g, i) { for (var k = 0; k < g.len; k++) gIdx.push(i); });

    list.forEach(function (c, i) {
      var gi = gIdx[i], g = groups[gi], first = (i === 0 || gIdx[i - 1] !== gi);
      var s = cs(c.id);
      h += '<tr class="' + (first ? 'gstart ' : '') + (gi % 2 ? 'alt' : '') + '">';
      if (first) h += '<td class="subcell" rowspan="' + g.len + '">' + esc(g.n) + '</td>';
      h += '<td class="cl-link clno" data-clause-link="' + c.id + '">' + c.id + '</td>' +
        '<td class="cl-link cltt" data-clause-link="' + c.id + '">' + esc(c.title) +
        (c.preNo ? ' <span class="badge no">预评价不计分</span>' : '') + '</td>' +
        '<td class="num maxv">' + (c.type === 'control' || c.type === 'note' ? '/' : (c.full || 0)) + '</td>';
      if (c.type === 'control') {
        var cv = ctlVal(c.id);
        h += '<td class="num"><span class="seg" data-ctl="' + c.id + '">' +
          '<span class="seg-i' + (cv === 'u' ? ' on-u' : '') + '" data-v="u"><i>' + (cv === 'u' ? '√' : '□') + '</i>待确认</span>' +
          '<span class="seg-i' + (cv === 'y' ? ' on-y' : '') + '" data-v="y"><i>' + (cv === 'y' ? '√' : '□') + '</i>达标</span>' +
          '<span class="seg-i' + (cv === 'n' ? ' on-n' : '') + '" data-v="n"><i>' + (cv === 'n' ? '√' : '□') + '</i>不达标</span></span></td>';
      } else if (c.type === 'note') {
        h += '<td class="num"><span style="color:var(--ink-3)">一般规定</span></td>';
      } else if (c.preNo) {
        h += '<td class="num"><span style="color:var(--ink-3)">0</span></td>';
      } else {
        var RS = rowSelState(c);
        var noSelf = qWarnFromState(RS);
        var useQ = RS.useQ, curSel = RS.curSel, diff = RS.diff, optSet = RS.optSet;
        var autoV = RS.autoV, autoNew = RS.autoNew;
        var sopts = '<option value="">—</option>';
        optSet.forEach(function (v) {
          sopts += '<option value="' + v + '"' + (curSel === String(v) ? ' selected' : '') + '>' + v + ' 分' +
            (autoNew && v === autoV ? '（自动）' : '') + '</option>';
        });
        h += '<td class="num' + ((noSelf || diff) ? ' q-noself' : '') + '" data-qtd="' + c.id + '">' +
          '<span class="rowscore"><select class="row-sel' + ((!useQ && autoV != null) ? ' auto' : '') + '" data-cl="' + c.id + '" title="' +
          esc(rowSelTitle(c, RS)) +
          '">' + sopts + '</select></span></td>';
      }
      h += '</tr>';
    });
    var chLow = code !== '9' && chHasScore(list) && below30(code, st.earned);
    h += '<tr class="total' + (chLow ? ' tot-low' : '') + '"><td colspan="3">合计' +
      (chLow ? '<span class="low-tag">低于满分 30%（' + r1(ch.eff * 0.3) + ' 分）</span>' : '') +
      '</td><td class="num">' + ch.eff + '</td>' +
      '<td class="num totcell">' + r1(st.earned) + '</td></tr></tbody></table></div></div></div>';
    h += '<div class="hint no-print">说明：可直接在「达标 / 得分」列填分（不能超过满分）；' +
      '<span style="color:var(--gold)">只填了分数未填「得分自评」、或得分表与明细分数不一致的格子标黄</span>；' +
      '<span style="color:var(--danger)">本章合计低于满分 30% 时，合计得分格标红</span>；' +
      '点击<span style="color:var(--brand)">条文编号</span>或<span style="color:var(--brand)">条文内容</span>进入详情逐款填写；' +
      '标注「预评价不计分」的条文按 0 计。</div>';
    view.innerHTML = h;

    /* 从条文页「回到得分表」跳转后，滚动并高亮该条所在行 */
    if (FLASH_ID) {
      var fid = FLASH_ID; FLASH_ID = null;
      var cell = view.querySelector('[data-clause-link="' + fid + '"]');
      var tr = cell && cell.closest('tr');
      if (tr) {
        var ty2 = tr.getBoundingClientRect().top + window.scrollY - 130;
        window.scrollTo({ top: ty2 < 0 ? 0 : ty2, behavior: 'smooth' });
        tr.classList.remove('flash');
        void tr.offsetWidth;
        tr.classList.add('flash');
        setTimeout(function () { tr.classList.remove('flash'); }, 2600);
      }
    }
  }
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
    toast: toast, save: save, cs: cs, tbSeq: tbSeq, addTbRow: addTbRow, btWant: btWant,
    clauseAuto: clauseAuto, clauseCap: clauseCap,
    renderClause: renderClause, renderClauseIfCurrent: renderClauseIfCurrent,
    renderTopMid: renderTopMid, refreshTopNav: refreshTopNav,
    t728ScoreFromRate: t728ScoreFromRate, aiPct: aiPct,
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
    try { window.__gbApplyClauseImport = applyClauseImport; window.__gbApplyImport = applyClauseImport; window.__gbApplyGuarded = impApplyGuarded; } catch (e) { }

    try { window.__gbLoadOne = t724LoadOne; window.__gbClearIA = clearIATable; window.__gbDropMany = dropMany; } catch (e) { }
    try { window.__gbImportFile = importFile; window.__gbEv = function (id) { var st = cs(id); return st ? st.ev : null; }; window.__gbSt = function (id) { var st = cs(id); return st || null; }; window.__gbRaw = clauseRaw; window.__gbDayParse = dayParse; window.__gbDayKind = dayKind; window.__gbImpBanner = impBanner; } catch (e) { }
  }
  /* 回归测试出口：test/regress.js 用，只在页面里读写内存状态，不碰文件 */
  try {
    if (GB_TEST_HOOKS) window.__gbTest = {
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
      clauseScore: clauseScore,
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
      aiApplyProbe: function (items) {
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
        try { r = aiDirectApply(m.clause, m, 'probe', ''); } catch (x) { e = String(x); }
        return { clause: m.clause, tables: (m.tables || []).length, res: r, err: e };
      },
      clause: function (id) { var c = BY[id]; return c ? { id: c.id, type: c.type, cap: clauseCap(c), max: c.max } : null; },
      totals: totals,
      calcGradeInfo: calcGradeInfo,
      filledCount: filledCount,
      fillableCount: fillableCount,
      szData: szBuildShenzhenData,
      szNarrative: function (id) { return szClauseNarrative(BY[id], cs(id)); },
      szAutoBasic: szAutoBasic,
      szExtractDesc: szExtractDescLocal,
      szApplyDesc: szApplyDesc,
      szZ: szZ,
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
            sig: d.sig || '', dirty: docDirty(i), sigDirty: !!d._sigDirty,
            curSig: typeof d._curSig === 'string' ? d._curSig : null
          };
        });
      },
      stateTouched: stateTouched,
      docNew: fileNew,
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

  /* ============ 智能识别（模型可配置）============
     一个入口吃 PDF / Word(.doc/.docx/.wps) / Excel(.xlsx/.xls/.et/.csv) / 图片(OCR) / DWG·DXF / 文本：
     先在本机抽文字（文件不出本机），再按「本地规则」或「你配置的模型」分派到各条文。
     模型直接返回结构化字段，本机只做范围校验和按规范表补标准值；模型没有任何执行/文件权限。 */
  var AI_STORE = 'gbrpt_ai_cfg_v1';
  var AI_PROMPT_VER = 'v3';             /* 改提示词时改这个版本号，旧缓存自动失效 */
  var aiModelCache = {};                /* 本次运行内缓存模型抽取结果，同一文件不重复调模型 */
  var aiCancelRequested = false;
  var aiReadJob = '';
  var aiReadStage = '';
  var aiPanelInited = false;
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
      var r = JSON.parse(localStorage.getItem(AI_STORE) || '{}');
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
    /* 桌面端：Key 交给主进程用系统安全存储加密，永不写 localStorage、也永不回传明文。 */
    if (window.GBApi && window.GBApi.saveSecret) {
      try {
        delete out.key;
        if (!out.saveKey) {
          window.GBApi.clearSecret().catch(function () { });
        } else if (c2.key) {
          window.GBApi.saveSecret({ value: c2.key, base: c2.base || '' }).then(function (r) {
            if (r && !r.ok) aiLog('API Key 安全保存失败：' + (r.error || '未知错误'), 'err');
          }).catch(function (e) { aiLog('API Key 安全保存失败：' + ((e && e.message) || e), 'err'); });
        }
      } catch (e) { }
    }
    try { localStorage.setItem(AI_STORE, JSON.stringify(out)); } catch (e) { }
  }
function aiEnsureDom() {
    var host = document.getElementById('aiPane');
    if (!host || host.getAttribute('data-ai-ready') === '1') return;
    host.setAttribute('data-ai-ready', '1');
    host.innerHTML =
      '<div class="ai-embed">' +
      '<div class="ai-hd"><h3>智能识别（模型可配置）</h3>' +
      '<span class="sub">默认仅发送文字；开启视觉模式后图片会上传</span></div>' +
      '<div class="ai-safe">只读识别，可处理 ' + Object.keys(IMP_RULES).length + ' 条条文（' + aiClauseList() + '）。本机规则离线运行；模型仅提取文件内容并填入对应条文，不触碰本机其他文件。</div>' +
      '<div class="ai-grid">' +
      '<label>识别引擎<select id="aiEngine">' +
      Object.keys(AI_NAMES).map(function (k) { return '<option value="' + k + '">' + AI_NAMES[k] + '</option>'; }).join('') +
      '</select></label>' +
      '<label>API 地址<input id="aiBase" placeholder="https://…/v1（中转站填其 /v1 地址）" spellcheck="false"></label>' +
      '<label>模型名称<input id="aiModel" placeholder="如 deepseek-chat" spellcheck="false"></label>' +
      '<label>最大输出 tokens（可选）<input id="aiMaxTokens" type="number" min="256" max="65536" step="256" placeholder="留空用接口默认" style="width:140px"></label>' +
      '<label>API Key<input id="aiKey" type="password" placeholder="sk-…（仅存本机，不写入 .gbr）" spellcheck="false"></label>' +
      '</div>' +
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
    if (c.saveKey !== false && window.GBApi && window.GBApi.hasSecret) {
      window.GBApi.hasSecret().then(function (r) {
        var el = document.getElementById('aiKey');
        if (r && r.ok && r.has && el && !el.value) {
          el.placeholder = '已保存在系统安全存储（不回显；留空即使用，重新输入可替换）';
        }
      }).catch(function () { });
    }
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
    if (!aiPanelInited) {
      aiPanelInited = true;
      aiLoadFields();
    }
  }
  function aiOpen() {
    openTemplateManager('ai');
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
  var AI_ALLOWED = IMP_RULES;   /* 与各条「从文件识别填入」共用一张表：登记了识别规则的条文，模型都可写 */
  /* 25 条可识别条文都要能落表；单段结果里可能夹重复项，留 30 个位置，
     避免第 13 条以后被静默截掉。 */
  var AI_LIMIT = { items: 30, text: 300000 };
  function aiCleanText(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/\r/g, '')
      .slice(0, AI_LIMIT.text);
  }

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
    var a = hvFill(rooms);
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
    LUX_FIX.length = 0;
    var a = luxFill515(rooms), b = luxFill727(rooms);
    return {
      n: a.n + b.n, done: a.done.concat(b.done), miss: [],
      rooms: rooms, fix: LUX_FIX.slice(),
      q: rooms.some(function (r) { return r.UGR != null || r.U0 != null || r.Ra != null; })
    };
  }
  function aiDirect514(item) {
    var cp = { air: {}, imp: null, noGw: !!item.noGw };
    var air = Array.isArray(item.air) ? item.air : [];
    air.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var cat = sndCatOf(String(c.name || ''));
      var v = aiNum(c.value, 10, 90), lim = aiNum(c.limit, 5, 90);
      if (!cat || v == null || lim == null || cp.air[cat]) return;
      cp.air[cat] = { n: String(c.name || cat), v: v, lim: lim };
    });
    if (item.impact && typeof item.impact === 'object') {
      var iv = aiNum(item.impact.value, 10, 90), il = aiNum(item.impact.limit, 5, 90);
      if (iv != null && il != null) cp.imp = { n: '楼板', v: iv, lim: il };
    }
    var a = sndFill514(cp);
    var nz = item.noise && typeof item.noise === 'object' ? item.noise : {};
    var ns = { s1: aiNum(nz.exterior, 0, 4), s2: aiNum(nz.equipment, 0, 4) };
    var b = sndFill526(ns);
    var d = sndFill527(cp, /^[rp]$/.test(item.side) ? item.side : '');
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
    var cv = iaCover(rooms), rec511 = [], rec521 = [];
    rooms.slice(0, 5).forEach(function (r) {
      var bad = iaOver(r.v), cells = { '0_1': r.room }, c521 = { '0_1': r.room }, p;
      for (p = 0; p < 5; p++) {
        if (r.v[p] != null) {
          cells[(p + 1) + '_1'] = String(r.v[p]);
          c521[(1 + 2 * p) + '_1'] = String(r.v[p]);
          var t = iaTier(r.v[p], p);
          if (t) c521[(2 + 2 * p) + '_1_' + (t === 20 ? 1 : 0)] = '√';
        } else if (cv.lack.indexOf(IA_NAME[p]) >= 0) {
          cells[(p + 1) + '_1'] = IA_MISS_FILL;
          c521[(1 + 2 * p) + '_1'] = IA_MISS_FILL;
        }
      }
      cells['6_1'] = bad ? '超标' : '未超标';
      rec511.push({ cells: cells });
      rec521.push({ cells: c521 });
    });
    var w1 = iaAppendRows('5.1.1', 2, rec511), w2 = iaAppendRows('5.2.1', 2, rec521);
    var done = [];
    rooms.slice(0, 5).forEach(function (r) { done.push(r.room + '：' + iaFmt(r.v) + (iaOver(r.v) ? '（有超标项）' : '（未超标）')); });
    if (rooms.length > 5) done.push('报告共 ' + rooms.length + ' 个房间，本次先取前 5 个');
    return { n: w1.n + w2.n, done: done, miss: [], full: w1.full || w2.full };
  }
  function aiDirect517(item) {
    var list = [], seen = {};
    (item.rows || []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var pos = thermPos(r.position || r.pos || r.name);
      if (!pos) return;
      var cond = thermCond(r.condition || r.cond) || '自然通风房间';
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
    var a = thermFill(list);
    var pad = list.length ? thermPadSlash() : 0;   /* 模型只识别到一种条件时，另一条件的空格也填 /，避免再次识别时合并 */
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
    var a = dayFillBlocks(blocks);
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
      if (nt != null && nr != null) p.nat = { total: nt, ratio: nr, hours: nh != null ? nh : Math.round(nt * nr / 100), score: ns != null ? ns : therm529NatScore(nr) };
    }
    var art = t.artificial || t.art;
    if (art && typeof art === 'object') {
      var area = aiNum(art.area != null ? art.area : art.total, 0, 10000000);
      var areaII = aiNum(art.areaII != null ? art.areaII : art.qualified, 0, 10000000);
      var ar = aiNum(art.ratio != null ? art.ratio : art.pct, 0, 100);
      ar = aiPct(ar, areaII, area);
      var as = aiNum(art.score, 0, 8);
      if (ar != null) p.art = { area: area, areaII: areaII != null ? areaII : (area != null ? Math.round(area * ar / 100 * 100) / 100 : null), ratio: ar, score: as != null ? as : therm529ArtScore(ar), runtime: aiNum(art.runtime, 1, 100000) };
    }
    var mx = aiNum(t.mixedScore != null ? t.mixedScore : t.mixed, 0, 8);
    var mxTrusted = mx != null && hasMixedConclusion(srcText);
    p.hasMixed = mxTrusted;
    if (mxTrusted) p.mixed = mx;
    else if (p.nat && p.art) p.mixed = Math.round((p.nat.score * p.nat.total + p.art.score * (p.art.runtime || p.nat.total)) / (p.nat.total + (p.art.runtime || p.nat.total)));
    else p.mixed = null;
    var a = therm529Fill(p, name);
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
    if (AI_FORM_IDS.indexOf(id) >= 0 && item &&
      ((item.fields && Object.keys(item.fields).length) || (Array.isArray(item.tables) && item.tables.length))) return aiDirectForm(id, item, name, rawText, fileKey);
    return null;
  }
  function aiDirectApply(id, item, name, rawText, fileKey, meta) {
    var ids = recLinkIds(id), before = recSnapBefore(ids);
    var r = aiDirectApplyRaw(id, item, name, rawText, fileKey);
    recSnapAfter(ids, before);
    if (r && !(name === 'probe' && !rawText)) recProvAdd(ids, before, {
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
    var st0 = cs('5.2.10'), done = [], miss = [], n = 0;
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
      var b = BY['5.2.10'] && BY['5.2.10'].ev && BY['5.2.10'].ev[bi];
      if (!b || !b.h || !b.r) { miss.push(sideName + '表不存在'); return; }
      var ncol = b.h.length, ev0 = st0.ev || (st0.ev = {});
      function seq() { return tbSeq(b, bi, st0, '5.2.10').filter(function (x) { return x.key !== 'H'; }); }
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
          addTbRow('5.2.10', bi, last.key);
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
  /* ============ 表单类条文：按报告自己的标签填，不预设字段名 ============
     模型只输出 {报告标签: 值}，标签从 ev 里自动生成（题干/选项/表格表头），
     软件按标签对回具体输入框。6.1.2 / 6.1.3 / 6.1.4 / 6.2.3 用这套，后面扩条文不用再写字段映射。 */
  var AI_FORM_IDS = ['6.1.2', '6.1.3', '6.1.4', '6.2.3', '6.2.1', '6.2.4', '7.1.2', '7.2.6', '7.1.1', '7.2.4', '7.2.8', '7.2.10', '8.1.4', '8.2.5', '9.2.1'];
  var AI_FORM_CACHE = {};
  function aiFormClean(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ')
      .replace(/[（(]原因[：:]?$/g, '').replace(/[（(]$/g, '')
      .replace(/^[\s:：、，,；;]+|[\s:：、，,；;。]+$/g, '')
      .replace(/^(?:个|种|辆|㎡|m|%|人|kW|kW·h|kWh|℃|Pa|m3\/h|m³\/h)[，,、]\s*/i, '')
      .replace(/（\d+字以内）/g, '').replace(/\(\d+字以内\)/g, '').trim();
  }
  function aiFormNorm(s) {
    return String(s == null ? '' : s).replace(/\s+/g, '')
      .replace(/[（）()【】\[\]：:，,、；;。.．·\-—_]/g, '')
      .replace(/(?:㎡|m2|平方米|米|m|%|个|种|辆|人|小时|h)$/i, '')
      .replace(/体型/g, '体形')
      .replace(/充电桩车位|充电桩停车位|充电车位/g, '电动汽车停车位')
      .replace(/非机动车/g, '自行车').toLowerCase();
  }
  function aiFormTargets(id) {
    if (AI_FORM_CACHE[id]) return AI_FORM_CACHE[id];
    var c = BY[id], ev = (c && c.ev) || [];
    var out = { items: [], tables: [], groups: {} }, ctx = '';
    ev.forEach(function (b, bi) {
      if (!b || typeof b !== 'object') return;
      if (b.t === 'p') { ctx = aiFormClean(b.v); return; }
      if (b.t === 'tb') {
        var tid = { bi: bi };
        if (id === '7.1.1' || id === '7.2.4') {
          /* 热工表：首列跨 4 列合并（参数名），单位、参评 Ⅰ/Ⅱ/Ⅲ、参照、比例/满足 都挤在紧凑单元格里，
             列号不能按数组下标算，这里只把行名整理出来，写值由 aiWriteThermal 按固定语义列处理 */
          tid.thermal = 1;
          tid.headers = ['热工参数', '类型', '参评建筑', '参照建筑'];
          tid.rows = [];
          /* 行名直接用 7.2.4 的 T724 清单：7.1.1 少一行「屋面传热系数K」，r>=8 时行号 -1 */
          (tid.rowMap = {});
          T724.forEach(function (t) {
            var ri = id === '7.1.1' ? (t.r === 7 ? 0 : (t.r < 7 ? t.r : t.r - 1)) : t.r;
            if (!ri) return;
            tid.rowMap[ri] = { name: t.name, high: /热阻|热惰性/.test(t.name) };
            if (tid.rows.indexOf(t.name) < 0) tid.rows.push(t.name);
          });
        } else {
          tid.headers = (b.h || []).map(function (h) { return String(h.v || '').trim(); });
          if (id === '7.1.2') tid.headers = tid.headers.filter(function (h) { return !/部分负荷|性能系数/.test(h); });
          tid.rows = (b.r || []).map(function (r) { return String((r[0] && r[0].v) || '').trim(); });
        }
        out.tables.push(tid);
        ctx = ''; return;
      }
      if (b.t === 'opts') {
        var q = b.q ? aiFormClean(b.q) : ctx;
        var keys = [], items = [];
        (b.items || []).forEach(function (it, ii) { keys.push('o' + bi + '_' + ii); items.push(String(it)); });
        if (keys.length) {
          out.groups['o' + bi] = { keys: keys, items: items };
          out.items.push({ label: q || ('选项' + bi), kind: 'choice', group: 'o' + bi, key: keys[0] });
        }
        ctx = ''; return;
      }
      if (b.t === 'mix') {
        var parts = b.parts || [], seg = '', fi = 0, ci = 0, pair = -1, base0 = '', lastBase = '', skip = -1;
        for (var pi = 0; pi < parts.length; pi++) {
          var p = parts[pi];
          if (p.v != null) { if (pi !== skip) seg += String(p.v); continue; }
          if (p.br) { seg = ''; continue; }
          if (p.cb != null) {
            var base = aiFormClean(seg) || base0 || ctx;
            var nxt0 = '';
            for (var j0 = pi + 1; j0 < parts.length; j0++) {
              if (parts[j0].v != null) { nxt0 = aiFormClean(parts[j0].v); break; }
              if (parts[j0].cb != null || parts[j0].in != null) break;
            }
            if (!base) base = nxt0;
            /* 括号里换了一个新问题（题干有文字）就开新的一组，否则沿用上一组 */
            if (base && base !== lastBase && aiFormClean(seg)) { pair++; lastBase = base; base0 = base; }
            else if (base && !lastBase) { pair++; lastBase = base; base0 = base; }
            var gk = 'mc' + bi + '_' + pair;
            if (!out.groups[gk]) out.groups[gk] = { keys: [], items: [] };
            var ok = 'mc' + bi + '_' + ci; ci++;
            var nxt = '';
            for (var j = pi + 1; j < parts.length; j++) {
              if (parts[j].v != null) { nxt = aiFormClean(parts[j].v); skip = j; break; }
              if (parts[j].cb != null || parts[j].in != null) break;
            }
            out.groups[gk].keys.push(ok);
            out.groups[gk].items.push(nxt || ('选项' + ci));
            out.items.push({ label: base || ('选项' + bi), kind: 'choice', group: gk, key: out.groups[gk].keys[0] });
            seg = ''; continue;
          }
          if (p.in != null) {
            var label = aiFormClean(seg) || (lastBase ? lastBase + '原因' : (ctx || ('填写' + bi)));
            out.items.push({ label: label, kind: 'text', key: 'm' + bi + '_' + fi });
            fi++; seg = ''; continue;
          }
        }
        ctx = ''; return;
      }
      if (b.t === 'in') {
        out.items.push({ label: ctx || ('说明' + bi), kind: 'text', key: 'n' + bi });
        ctx = ''; return;
      }
    });
    /* 同一组选项只留一个目标（标签就是题干，值从 items 里选） */
    var seen = {};
    out.items = out.items.filter(function (it) {
      if (it.kind !== 'choice') return true;
      if (seen[it.group]) return false;
      seen[it.group] = 1; return true;
    });
    out.items.forEach(function (it) { if (it.kind === 'choice') it.items = out.groups[it.group].items; });
    /* 8.1.4 / 8.2.5 的简要说明 / 屋面道路衔接 / 地下室顶板说明不识别，只留数值和统计表；9.2.1 的简要说明也不识别 */
    if (id === '8.1.4' || id === '8.2.5' || id === '9.2.1') out.items = out.items.filter(function (it) { return !(it.kind === 'text' && /^n\d+$/.test(it.key)); });
    AI_FORM_CACHE[id] = out;
    return out;
  }
  /* 给提示词用的标签清单：题干（可选值）；表：行名 / 列名 */
  function aiFormSpecText(ids) {
    return (ids || AI_FORM_IDS).map(function (id) {
      var t = aiFormTargets(id);
      var labs = t.items.map(function (x) {
        return x.label + (x.kind === 'choice' && x.items && x.items.length ? '（' + x.items.join('/') + '）' : '');
      }).join('；');
      var tb = t.tables.map(function (x) {
        if (x.thermal) {
          return '热工表[行：' + x.rows.join('/') + '。每行按类型分三条，行对象写 {"热工参数":"行名","类型":"Ⅰ或Ⅱ或Ⅲ（报告没写就省略）","参评建筑":数值,"参照建筑":数值}，只写报告里有的]';
        }
        if (id === '9.2.1') {
          return '表[行：' + x.rows.join('/') + '；列：' + x.headers.join('/') +
            '。只取供暖空调部分（供暖、供冷、风机、总能耗），总能耗取“采暖空调电耗/供暖空调系统能耗”合计；' +
            '不要照明电耗、单位面积全年总能耗、7.2.4 围护/负荷数据。' +
            '原文两列若是“设计建筑 参照建筑 节能率”，设计建筑填“实际建筑”、参照建筑填“参照建筑（限值）”；' +
            '数值照抄原文不要自己乘面积，在表对象写 "源单位":"kWh" 或 "kWh/(㎡·a)"（每平米值就写后者）；' +
            '报告明确写了本次参评建筑面积时在表对象写 "参评面积":数值（㎡），没有就省略，不要拿总建筑面积；' +
            '“能耗降低幅度”行给 实际建筑=百分数（不带%），没写明就用总能耗按（参照-实际）/参照×100 算；没有的项省略]';
        }
        if (id === '7.2.8') {
          return '表[行：' + x.rows.join('/') + '；列：' + x.headers.join('/') + '。能耗降低幅度 =（约束值-实际值）/约束值×100，报告给了就直接抄；' +
            '一栋楼一张表，多栋楼就输出多个 tables，每张表可带 "building":"1栋" 这样的楼栋名]';
        }
        if (id === '7.2.10') {
          return '表[列：' + x.headers.join('/') + '。每行一件器具：用水器具名称照抄原表名称（如坐便器/蹲便器/小便器/水嘴/水龙头/淋浴器等）；' +
            '用水器具数量、节水器具数量写数字；节水器具参数及特点照抄原文；水效等级只写“1级”“2级”或“3级”；' +
            '同一器具不同水效等级分多行写，原文没有的列省略]';
        }
        if (id === '8.1.4' || id === '8.2.5') {
          if (id === '8.2.5' && x.bi === 14) {
            return '表[列：序号/透水铺装类型/面积（m2）。rows 每行 {"透水铺装类型":"透水地砖","面积（m2）":2214.84}；' +
              '只输出报告明确给出面积的透水铺装行；类型名只写 植草砖/透水沥青/透水混凝土/透水地砖/其他（透水砖归透水地砖）；不要输出序号、合计、硬质铺装总面积、比例行]';
          }
          return '表[列：序号/绿色雨水基础设施类型/面积（m2）。rows 每行 {"绿色雨水基础设施类型":"雨水花园","面积（m2）":652.10}；' +
            '只输出报告明确给出面积的设施行；类型名只写 雨水花园/下凹式绿地/植被浅沟/雨水截留设施/渗透设施/雨水塘/雨水湿地/景观水体/多功能调蓄设施/其他（植草沟归植被浅沟，下沉/下凹绿地归下凹式绿地）；不要输出序号、合计、场地绿地面积、占比行]';
        }
        return '表[行：' + x.rows.join('/') + '；列：' + x.headers.join('/') + ']';
      }).join('；');
      return id + '：' + labs + (tb ? '\n    ' + tb : '');
    }).join('\n');
  }
  function aiFormPick(id, key) {
    var t = aiFormTargets(id), kn = aiFormNorm(key), hit = null;
    if (!kn) return null;
    t.items.forEach(function (x) { if (hit == null && aiFormNorm(x.label) === kn) hit = x; });
    if (hit == null) {
      t.items.forEach(function (x) {
        if (hit != null) return;
        var ln = aiFormNorm(x.label);
        if (ln && (ln.indexOf(kn) >= 0 || kn.indexOf(ln) >= 0)) hit = x;
      });
    }
    return hit;
  }
  function aiFormNum(label, v) {
    var s = String(v == null ? '' : v).trim();
    var hint = /(距离|数量|条线路|线路数|种类|比例|负荷|台数|面积|温度|效率|性能系数|流量|扬程|风压|功率|温差|长度|容量|密度|压力|照度|浓度)/.test(String(label || ''));
    if (!hint) return s;
    var m = s.match(/-?\d+(?:\.\d+)?/);
    if (m && /^\s*[<>≤≥＜＞]?\s*[\d一二三四五六七八九十百]/.test(s)) return m[0];
    return s;
  }
  /* fields = {报告标签: 值}；是/否类按选项匹配，其余写进对应输入框 */
  function aiFillForm(id, fields) {
    var st = cs(id), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    var t = aiFormTargets(id);
    Object.keys(fields || {}).forEach(function (k) {
      var v = fields[k];
      if (v == null) return;
      /* 空值不参与匹配，更不能先把互斥选项清空；否则 aiFormNorm('') 会让 indexOf('') 命中所有项 */
      if (typeof v === 'string' && !v.trim()) { miss.push('字段值为空：' + k); return; }
      if (Array.isArray(v)) {
        v = v.filter(function (x) { return String(x == null ? '' : x).trim() !== ''; });
        if (!v.length) { miss.push('字段值为空：' + k); return; }
      }
      var tg = aiFormPick(id, k);
      if (!tg) { miss.push('未匹配字段：' + k); return; }
      if (tg.kind === 'text') {
        var tv = aiFormNum(tg.label, v);
        ev[tg.key] = tv;
        n++; done.push(tg.label + '=' + tv);
        return;
      }
      var g = t.groups[tg.group], vals = Array.isArray(v) ? v : [v];
      var matched = [], seen = {};
      vals.forEach(function (vv) {
        var vn = aiFormNorm(vv);
        if (!vn) return;
        if (/^(是|有|满足|√|true|yes)$/i.test(vn)) vn = '是';
        if (/^(否|无|不满足|×|false|no)$/i.test(vn)) vn = '否';
        g.items.forEach(function (it, ii) {
          var inn = aiFormNorm(it);
          if (!inn || seen[ii]) return;
          if (inn === vn || inn.indexOf(vn) >= 0 || vn.indexOf(inn) >= 0) {
            seen[ii] = 1;
            matched.push({ ii: ii, it: it });
          }
        });
      });
      if (!matched.length) {
        miss.push('选项对不上：' + tg.label + '（给了“' + vals.join('/') + '”）');
        return;
      }
      /* 确认匹配成功后再清空同组选项，避免空值/错值把原来的是否选择清掉 */
      g.keys.forEach(function (kk) { delete ev[kk]; });
      matched.forEach(function (m) {
        ev[g.keys[m.ii]] = '√';
        done.push(tg.label + '=' + m.it);
      });
      n++;
    });
    return { n: n, done: done, miss: miss };
  }
  /* 表头→行：优先按第一列名称找现有行，其次空行，最后加行；只补空格，不覆盖已填内容 */
  function aiWriteTableRows(id, bi, rows) {
    var b = BY[id] && BY[id].ev && BY[id].ev[bi];
    if (!b || !b.h || !b.r) return { n: 0, done: [], miss: ['表不存在'] };
    var st = cs(id), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    /* 双行表头：表头格跨行时，第二行（hid 行）里的「设计值 / 限值 / 降低幅度」才是真实列名 */
    var subRow = (b.r && b.r[0]) || [];
    function isSubRow(ri) {
      var r = (b.r || [])[ri];
      if (!r) return false;
      return r.some(function (x) { return x && (x.hid || /^(设计值|限值|规范值|标准值|降低幅度)$/.test(String(x.v || '').trim())); });
    }
    var cols = [], maxN = (b.h || []).length;
    (b.r || []).forEach(function (r) { if (r.length > maxN) maxN = r.length; });
    for (var ci0 = 0; ci0 < maxN; ci0++) {
      var hv = ci0 < b.h.length ? String(b.h[ci0].v || '').trim() : '';
      var sv = ci0 < subRow.length ? String(subRow[ci0].v || '').trim() : '';
      cols.push({ c: ci0, label: hv ? (sv ? hv + ' ' + sv : hv) : sv });
    }
    var ncol = (id === '7.1.2') ? Math.min(5, cols.length) : cols.length;
    function cellVal(row, h) {
      var hn = aiFormNorm(h), hit = null;
      Object.keys(row || {}).forEach(function (k) {
        if (hit != null) return;
        var kn = aiFormNorm(k);
        if (kn === hn) hit = row[k];
      });
      if (hit == null) {
        Object.keys(row || {}).forEach(function (k) {
          if (hit != null) return;
          var kn = aiFormNorm(k);
          if (kn && hn && (kn.indexOf(hn) >= 0 || hn.indexOf(kn) >= 0)) hit = row[k];
        });
      }
      return hit;
    }
    function ridOf(x) { return x.base != null ? x.base : x.key; }
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var vals = [], has = false;
      for (var c2 = 0; c2 < ncol; c2++) {
        var v = cellVal(row, cols[c2].label);
        v = (v == null ? '' : String(v)).trim();
        if (v !== '') v = aiFormNum(cols[c2].label, v);
        if (v !== '') has = true;
        vals.push(v);
      }
      if (!has) return;
      var seq = tbSeq(b, bi, st, id).filter(function (x) {
        return x.key !== 'H' && !(x.base != null && isSubRow(x.base));
      });
      var target = null, k0 = aiFormNorm(vals[0]);
      if (k0) {
        seq.forEach(function (x) {
          if (target != null) return;
          var r = ridOf(x), cur = aiFormNorm(ev['t' + bi + '_' + r + '_0_1']);
          var lab = aiFormNorm(b.r[r] && b.r[r][0] && b.r[r][0].v);
          if ((cur && (cur === k0 || cur.indexOf(k0) >= 0 || k0.indexOf(cur) >= 0)) ||
            (lab && (lab === k0 || lab.indexOf(k0) >= 0 || k0.indexOf(lab) >= 0))) target = r;
        });
      }
      if (target == null) {
        for (var si = 0; si < seq.length; si++) {
          var rr = ridOf(seq[si]), free = true;
          for (var c3 = 0; c3 < ncol; c3++) if (String(ev['t' + bi + '_' + rr + '_' + c3 + '_1'] || '').trim() !== '') { free = false; break; }
          if (free) { target = rr; break; }
        }
      }
      if (target == null) {
        var last = seq.length ? seq[seq.length - 1] : null;
        if (!last) { miss.push('表没有可写行'); return; }
        addTbRow(id, bi, last.key);
        seq = tbSeq(b, bi, st, id).filter(function (x) {
          return x.key !== 'H' && !(x.base != null && isSubRow(x.base));
        });
        target = seq.length ? ridOf(seq[seq.length - 1]) : null;
        if (target == null) { miss.push('表加行失败'); return; }
      }
      var cellDef = b.r[+target] || [];
      for (var c4 = 0; c4 < ncol; c4++) {
        if (vals[c4] === '') continue;
        var cd = cellDef[c4];
        var baseKey = 't' + bi + '_' + target + '_' + c4 + '_1';
        if (cd && cd.items && cd.items.length) {
          var idx = -1;
          cd.items.forEach(function (it, ii) { if (idx < 0 && aiFormNorm(it) === aiFormNorm(vals[c4])) idx = ii; });
          if (idx < 0) { miss.push(cols[c4].label + ' 选项对不上：' + vals[c4]); continue; }
          cd.items.forEach(function (_, ii) {
            var sk = baseKey + '_' + ii;
            if (ii === idx) ev[sk] = '√'; else delete ev[sk];
          });
        } else if (String(ev[baseKey] || '').trim() === '') {
          ev[baseKey] = vals[c4];
        }
      }
      n++; done.push((vals[0] || '第 ' + (n) + ' 行') + '：' + vals.filter(function (x) { return x; }).join(' / '));
    });
    return { n: n, done: done, miss: miss };
  }
  /* ===== 8.1.4 / 8.2.5：按第二列“类型名”写统计表，第一列是序号不能按首列对行 ===== */
  function aiHmNum(v) {
    if (v == null) return null;
    var s = String(v).replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); }).replace(/[,，\s]/g, '').replace(/[^\d.\-]/g, '');
    if (!s || s === '.' || s === '-') return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function aiHmTypeRow(name, isPave) {
    var s = String(name == null ? '' : name).replace(/\s+/g, '').replace(/^\d+[.、)）]?/, '').replace(/[:：]/g, '').replace(/面积$/, '');
    if (!s) return -1;
    if (isPave) {
      if (/^(?:其他|其它)$/.test(s)) return 4;
      if (/^植草砖/.test(s)) return 0;
      if (/^透水沥青/.test(s)) return 1;
      if (/^透水混凝土/.test(s)) return 2;
      if (/^(?:透水地砖|透水砖)/.test(s)) return 3;
      return -1;
    }
    if (/^(?:其他|其它)$/.test(s)) return 9;
    if (/^雨水花园/.test(s)) return 0;
    if (/^(?:下凹式绿地|下凹绿地|下沉式绿地|下沉绿地)/.test(s)) return 1;
    if (/^(?:植被浅沟|植草沟)/.test(s)) return 2;
    if (/^(?:雨水截留设施|截留设施)/.test(s)) return 3;
    if (/^渗透设施/.test(s)) return 4;
    if (/^雨水塘/.test(s)) return 5;
    if (/^雨水湿地/.test(s)) return 6;
    if (/^景观水体/.test(s)) return 7;
    if (/^多功能调蓄设施/.test(s)) return 8;
    return -1;
  }
  function aiWriteHmTable(id, bi, rows) {
    var st = cs(id), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    var isPave = (id === '8.2.5' && bi === 14);
    var names = isPave ? ['植草砖', '透水沥青', '透水混凝土', '透水地砖', '其他']
      : ['雨水花园', '下凹式绿地', '植被浅沟', '雨水截留设施', '渗透设施', '雨水塘', '雨水湿地', '景观水体', '多功能调蓄设施', '其他'];
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var type = '', area = null;
      Object.keys(row).forEach(function (k) {
        var v = row[k];
        if (v == null || String(v).trim() === '') return;
        var kn = aiFormNorm(k);
        if (/序号/.test(kn)) return;
        if (/面积|数量/.test(kn)) { if (area == null) area = aiHmNum(v); return; }
        if (/类型|名称|设施|项目|种类/.test(k)) {
          if (!type && aiHmNum(v) == null) type = String(v);
          return;
        }
        if (!type && typeof v === 'string' && aiHmNum(v) == null) { type = String(v); return; }
        if (area == null && aiHmNum(v) != null) area = aiHmNum(v);
      });
      if (!type) {
        Object.keys(row).forEach(function (k) {
          var kn = aiFormNorm(k);
          if (type || /序号|面积|数量/.test(kn)) return;
          if (aiHmNum(row[k]) == null) type = String(row[k] == null ? '' : row[k]).trim();
        });
      }
      if (area == null) {
        Object.keys(row).forEach(function (k) {
          if (area != null || /序号/.test(aiFormNorm(k))) return;
          var v = aiHmNum(row[k]);
          if (v != null) area = v;
        });
      }
      if (!type) { miss.push('表格行缺类型名'); return; }
      if (area == null) { miss.push(type + '缺面积'); return; }
      var r = aiHmTypeRow(type, isPave);
      if (r < 0) { miss.push((isPave ? '透水铺装类型' : '设施类型') + '对不上：' + type); return; }
      var key = 't' + bi + '_' + r + '_2_1';
      var val = String(Math.round(area * 100) / 100);
      var has = String(ev[key] == null ? '' : ev[key]).trim();
      if (has !== '') {
        if (has !== val) miss.push(names[r] + ' 已有内容未覆盖（原值 ' + has + '，新值 ' + val + '）');
        return;
      }
      ev[key] = val;
      n++; done.push(names[r] + ' ' + val + '㎡');
    });
    return { n: n, done: done, miss: miss };
  }
  /* 8.1.4 / 8.2.5 识别后的归一与补算：总面积、绿地面积、比例互推，汇总行同步，8.2.5 落第 1 / 4 款得分 */
  function aiHmPost(id) {
    var st = cs(id), ev = st.ev || (st.ev = {});
    function nval(k) {
      var s = String(ev[k] == null ? '' : ev[k]).replace(/[,，\s]/g, '').trim();
      if (!s) return null;
      var v = parseFloat(s.replace(/[^\d.\-]/g, ''));
      return isFinite(v) ? v : null;
    }
    function fill(k, v) {
      if (v == null || !isFinite(v)) return;
      if (String(ev[k] == null ? '' : ev[k]).trim() === '') ev[k] = String(Math.round(v * 100) / 100);
    }
    var isPave = (id === '8.2.5');
    var kt = isPave ? 'm1_0' : 'm5_0', kg = isPave ? 'm2_0' : 'm6_0', kr = isPave ? 'm3_0' : 'm7_0';
    var tb = isPave ? 5 : 9;
    var total = nval(kt), green = nval(kg), ratio = nval(kr);
    if (total == null) {
      var sum = 0, any = false;
      for (var r0 = 0; r0 < 10; r0++) {
        var tv = nval('t' + tb + '_' + r0 + '_2_1');
        if (tv != null) { sum += tv; any = true; }
      }
      if (any) { total = Math.round(sum * 100) / 100; fill(kt, total); }
    }
    if (ratio == null && total != null && green != null && green > 0) { ratio = Math.round(total / green * 10000) / 100; fill(kr, ratio); }
    if (green == null && total != null && ratio != null && ratio > 0) { green = Math.round(total / (ratio / 100) * 100) / 100; fill(kg, green); }
    if (total == null && green != null && ratio != null && ratio > 0) { total = Math.round(green * ratio / 100 * 100) / 100; fill(kt, total); }
    fill('t' + tb + '_10_2_1', total);
    fill('t' + tb + '_11_2_1', green);
    fill('t' + tb + '_12_2_1', ratio);
    var out = { total: total, green: green, ratio: ratio };
    if (isPave) {
      var pTotal = nval('m10_0'), hard = nval('m11_0'), pRatio = nval('m12_0');
      if (pTotal == null) {
        var ps = 0, pa = false;
        for (var r1 = 0; r1 < 5; r1++) {
          var pv = nval('t14_' + r1 + '_2_1');
          if (pv != null) { ps += pv; pa = true; }
        }
        if (pa) { pTotal = Math.round(ps * 100) / 100; fill('m10_0', pTotal); }
      }
      if (hard == null) { hard = nval('t14_7_2_1'); if (hard != null) fill('m11_0', hard); }
      if (pRatio == null) { pRatio = nval('t14_8_2_1'); if (pRatio != null) fill('m12_0', pRatio); }
      if (pRatio == null && pTotal != null && hard != null && hard > 0) { pRatio = Math.round(pTotal / hard * 10000) / 100; fill('m12_0', pRatio); }
      if (hard == null && pTotal != null && pRatio != null && pRatio > 0) { hard = Math.round(pTotal / (pRatio / 100) * 100) / 100; fill('m11_0', hard); }
      if (pTotal == null && hard != null && pRatio != null && pRatio > 0) { pTotal = Math.round(hard * pRatio / 100 * 100) / 100; fill('m10_0', pTotal); }
      fill('t14_7_2_1', hard);
      fill('t14_8_2_1', pRatio);
      var sc = (window.GBRules && __RULES && __RULES.hmScore825) ? __RULES.hmScore825(ratio, pRatio) : { s1: null, s4: null };
      if (sc.s1 != null || sc.s4 != null) {
        st.s = st.s || [];
        if (sc.s1 != null) st.s[0] = String(sc.s1);
        if (sc.s4 != null) st.s[3] = String(sc.s4);
        st.ql = 's'; st.q = '';
      }
      out.pTotal = pTotal; out.hard = hard; out.pRatio = pRatio; out.sc = sc;
    }
    return out;
  }
  /* 热工表（7.1.1 / 7.2.4）：首列跨 4 列合并，参评建筑固定是第 5/6/7 列（类型Ⅰ/Ⅱ/Ⅲ），
     参照建筑第 8 列，7.1.1 第 9 列是「是否满足」、7.2.4 第 9 列是「性能提高比例」。
     模型按 {热工参数, 类型, 参评建筑, 参照建筑} 出行，这里按行名 + 朝向对行。 */
  function aiWriteThermal(id, bi, rows, fileKey, tkey) {
    var b = BY[id] && BY[id].ev && BY[id].ev[bi];
    if (!b || !b.r) return { n: 0, done: [], miss: ['热工表不存在'] };
    var st = cs(id), ev = st.ev || (st.ev = {});
    var done = [], miss = [], n = 0, defTy = null;
    /* 报告没写建筑类型时：一个文件/一张表固定占一列，先空列后满列。
       同一文件重导时签名相同，仍落回原来那一列，不会重复也不会串列。 */
    function pickTy() {
      if (defTy != null) return defTy;
      var sig = String(fileKey || '') + '|' + bi + '|' + String(tkey || '');
      st.aiThermalType = st.aiThermalType || {};
      if (st.aiThermalType[sig] != null) return (defTy = +st.aiThermalType[sig]);
      var cnt = [0, 0, 0];
      for (var r = 1; r < b.r.length; r++) {
        for (var c = 0; c < 3; c++) {
          if (String(ev['t' + bi + '_' + r + '_' + (5 + c) + '_1'] || '').trim() !== '') cnt[c]++;
        }
      }
      var ty = 0, best = cnt[0];
      for (var c2 = 0; c2 < 3; c2++) {
        if (cnt[c2] === 0) { ty = c2; break; }
        if (cnt[c2] < best) { best = cnt[c2]; ty = c2; }
      }
      st.aiThermalType[sig] = ty;
      return (defTy = ty);
    }
    var tk = ['体形系数', '窗墙比', '屋顶透明部分面积比例', '屋面', '外墙', '架空', '外挑楼板', '外窗',
      '透明幕墙', '传热系数', '遮阳系数', '屋顶透明部分', '地面', '地下室外墙', '热阻'];
    function oriOf(s) { var m = String(s).match(/[东南西北]/); return m ? m[0] : ''; }
    function typeIdx(v) {
      var s = String(v == null ? '' : v).trim();
      if (/^(?:Ⅲ|III|3|三)/i.test(s)) return 2;
      if (/^(?:Ⅱ|II|2|二)/i.test(s)) return 1;
      return 0;
    }
    function matchRow(name) {
      var nn = aiFormNorm(name), no = oriOf(name), best = null, bs = 0;
      T724.forEach(function (t) {
        var ri = id === '7.1.1' ? (t.r === 7 ? 0 : (t.r < 7 ? t.r : t.r - 1)) : t.r;
        if (!ri) return;
        var ln = aiFormNorm(t.name), lo = oriOf(t.name), sc = 0;
        if (ln === nn) sc += 20;
        else if (ln && nn && (ln.indexOf(nn) >= 0 || nn.indexOf(ln) >= 0)) sc += 8;
        tk.forEach(function (x) { if (nn.indexOf(x) >= 0 && ln.indexOf(x) >= 0) sc += 3; });
        if (no || lo) { if (no === lo) sc += 2; else return; }
        if (sc > bs) { bs = sc; best = { ri: ri, high: /热阻|热惰性/.test(t.name) }; }
      });
      return bs >= 3 ? best : null;
    }
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var name = '';
      Object.keys(row).forEach(function (k) { if (!name && /热工参数|参数|名称/.test(k)) name = row[k]; });
      if (!name) {
        Object.keys(row).forEach(function (k) {
          if (!name && typeof row[k] === 'string' && /[\u4e00-\u9fa5]/.test(row[k]) && !/^[ⅠⅡⅢIV12三二一]+$/.test(row[k])) name = row[k];
        });
      }
      var ty = null, tor = '';
      Object.keys(row).forEach(function (k) {
        if (!/类型|型号/.test(k)) return;
        var s = String(row[k] == null ? '' : row[k]);
        if (/[东南西北]/.test(s)) tor = oriOf(s); else ty = typeIdx(s);
      });
      if (ty == null) ty = pickTy();
      var val = null, ref = null;
      Object.keys(row).forEach(function (k) {
        var v = row[k];
        if (v == null || /热工参数|参数|名称|类型|型号/.test(k)) return;
        if (/参照|限值|标准/.test(k)) { if (ref == null) ref = v; }
        else if (/参评|实际|设计/.test(k)) { if (val == null) val = v; }
      });
      if (val == null && ref == null) return;
      var hit = matchRow(name + (tor ? ' ' + tor : ''));
      if (!hit) { miss.push('行对不上：' + name); return; }
      var c0 = 5 + ty, pre = 't' + bi + '_' + hit.ri + '_';
      var wv = false;
      if (val != null && String(val).trim() !== '' && String(ev[pre + c0 + '_1'] || '').trim() === '') {
        ev[pre + c0 + '_1'] = aiFormNum('数值', val); wv = true;
      }
      if (ref != null && String(ref).trim() !== '' && String(ev[pre + '8_1'] || '').trim() === '') {
        ev[pre + '8_1'] = aiFormNum('数值', ref); wv = true;
      }
      if (!wv) {
        /* 值已经填过（同一文件重导或别的文件先填了）：不覆盖，但算这条已处理，避免本地规则再跑一遍串列 */
        n++;
        done.push(name + (ty ? '·类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][ty] : '') + '：已有值，保留原值');
        return;
      }
      if (id === '7.1.1' && String(ev[pre + '9_1'] || '').trim() === '') {
        var a9 = t726Num(ev[pre + c0 + '_1']), b9 = t726Num(ev[pre + '8_1']);
        if (a9 != null && b9 != null) ev[pre + '9_1'] = (hit.high ? a9 >= b9 : a9 <= b9) ? '√' : '';
      }
      n++;
      done.push(name + (ty ? '·类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][ty] : '') + '：' +
        [val != null ? val : '', ref != null ? '参照 ' + ref : ''].filter(function (x) { return x !== ''; }).join(' / '));
    });
    return { n: n, done: done, miss: miss };
  }
  /* 7.2.4 负荷表：4 列（项目 / 单位 / 参照限值 / 实际），第 4 行「降低幅度」是跨 2 列合并格。
     一个文件/一张表对应一栋楼：主表空了进主表，否则加 g724 表；同一文件重导按签名跳过。 */
  function aiWriteLoad724(rows, fileKey, tkey, bname) {
    var st = cs('7.2.4'), ev = st.ev || (st.ev = {}), done = [], miss = [], n = 0;
    var map = { 全年采暖负荷: 0, 采暖负荷: 0, 全年空调负荷: 1, 空调负荷: 1, 全年总负荷: 2, 总负荷: 2, 负荷降低幅度: 3, 负荷降低率: 3 };
    var sig = String(fileKey || '') + '|' + String(tkey || '');
    st.ai724Load = st.ai724Load || {};
    var oldGid = st.ai724Load[sig];
    if (oldGid && (oldGid === 'main' || (Array.isArray(st.tb724) && st.tb724.indexOf(oldGid) >= 0)) && t724TableHasData(st, oldGid)) {
      return { n: 1, done: ['这份负荷表已导入过，跳过'], miss: [], dup: true };
    }
    var data = {}, rate0 = null;
    (rows || []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var name = '', lim = null, act = null;
      Object.keys(row).forEach(function (k) {
        var v = row[k];
        if (/参照|限值/.test(k)) lim = v;
        else if (/实际|设计|参评/.test(k)) act = v;
        else if (/负荷|降低/.test(k)) {
          if (typeof v === 'string' && /负荷|降低/.test(v)) { if (!name) name = v; }
          else { if (!name) name = k; if (act == null) act = v; }
        }
        else if (typeof v === 'string' && /负荷|降低/.test(v)) name = v;
      });
      if (!name) {
        Object.keys(row).forEach(function (k) {
          if (!name && typeof row[k] === 'string' && /负荷|降低/.test(row[k])) name = row[k];
        });
      }
      var ri = null;
      Object.keys(map).forEach(function (k) { if (ri == null && name && name.indexOf(k) >= 0) ri = map[k]; });
      if (ri == null) { miss.push('负荷行对不上：' + (name || Object.keys(row).join('/'))); return; }
      if (ri === 3) {
        var rv = act != null ? act : (lim != null ? lim : row[name]);
        if (rv != null && String(rv).trim() !== '') rate0 = t726Num(aiFormNum('比例', rv));
        return;
      }
      if (lim != null || act != null) data[ri] = { lim: lim, act: act };
    });
    if (!Object.keys(data).length && rate0 == null) return { n: n, done: done, miss: miss };
    var gid = t724TakeTable(st), pre = t724LoadPrefix(gid);
    Object.keys(data).forEach(function (ri) {
      var d = data[ri], w = 0;
      if (d.lim != null && String(d.lim).trim() !== '' && String(ev[pre + ri + '_2_1'] || '').trim() === '') {
        ev[pre + ri + '_2_1'] = aiFormNum('负荷', d.lim); w = 1;
      }
      if (d.act != null && String(d.act).trim() !== '' && String(ev[pre + ri + '_3_1'] || '').trim() === '') {
        ev[pre + ri + '_3_1'] = aiFormNum('负荷', d.act); w = 1;
      }
      if (w) { n++; done.push((bname || '负荷表') + ' ' + ri + '：' + [d.lim, d.act].filter(function (x) { return x != null && x !== ''; }).join(' / ')); }
    });
    var rate = rate0;
    if (rate == null) rate = t726RateFromPair(ev, pre);
    if (rate != null && isFinite(rate)) {
      if (String(ev[pre + '3_2_2'] || '').trim() === '') ev[pre + '3_2_2'] = t726Fmt(rate, 1);
      done.push('负荷降低幅度 ' + t726Fmt(rate, 1) + '%');
      n++;
    }
    if (bname) t724SetName(st, gid, bname);
    st.ai724Load[sig] = gid;
    /* 第 2 款取所有负荷表里的最低降幅 */
    var all = [];
    t724Order(st).forEach(function (g) {
      var p = t724LoadPrefix(g), r = t726Num(ev[p + '3_2_2']);
      if (r == null) {
        var a = t726Num(ev[p + '2_2_1']), b2 = t726Num(ev[p + '2_3_1']);
        if (a != null && a > 0 && b2 != null) r = Math.round((1 - b2 / a) * 1000) / 10;
      }
      if (r != null) all.push(r);
    });
    st.s = st.s || [];
    if (all.length) {
      var sc724 = String(t724ScoreFromRate(Math.min.apply(null, all))), cur724 = String(st.s[6] || '').trim();
      var prev724_2 = st.ai724Score2 != null ? st.ai724Score2 : st.ai724Score;
      if (!cur724 || cur724 === String(prev724_2 || '')) { st.s[6] = sc724; st.ai724Score2 = sc724; st.ql = 's'; st.q = ''; }
    }
    return { n: n, done: done, miss: miss, rate: rate, gid: gid };
  }
  /* 7.2.8 多张能耗表：模型每返回一张表就占一张（主表空了进主表，否则自动加 gN 表），
     每张表各自算降低幅度；第 1 款取所有表里的最低降幅落分，和本地多文件识别口径一致。 */
  function aiWrite728(tables, fileKey) {
    var st = cs('7.2.8'), ev = st.ev || (st.ev = {});
    var done = [], miss = [], n = 0;
    st.ai728File = st.ai728File || {};
    function rowIdx(name) {
      if (/供暖空调|采暖空调|空调/.test(name)) return 0;
      if (/照明/.test(name)) return 1;
      if (/单位面积|总能耗/.test(name)) return 2;
      if (/降低/.test(name)) return 3;
      return null;
    }
    (tables || []).forEach(function (t, ti) {
      var rows = (t && Array.isArray(t.rows)) ? t.rows : [];
      if (!rows.length) return;
      var data = {}, rate = null, bname = String((t && (t.building || t['楼栋'] || t.name)) || '').trim();
      var sig = String(fileKey || '') + '|' + (bname || ('#' + ti));
      var old8 = st.ai728File[sig];
      if (old8 && (old8 === 'main' || (Array.isArray(st.tb728) && st.tb728.indexOf(old8) >= 0)) && t728TableHasData(st, old8)) {
        n++; done.push((bname || '本表') + '：同一文件已导入过，跳过');
        return;
      }
      rows.forEach(function (row) {
        if (!row || typeof row !== 'object') return;
        var name = '', lim = null, act = null;
        Object.keys(row).forEach(function (k) {
          var v = row[k];
          if (/约束|参照|限值/.test(k)) { if (lim == null) lim = v; return; }
          if (/实际|设计/.test(k)) { if (act == null) act = v; return; }
          if (/建筑分项能耗|分项|项目|名称/.test(k)) { if (!name) name = String(v == null ? '' : v); return; }
          if (!name && typeof v === 'string' && /能耗|降低/.test(v)) name = v;
        });
        var ri = rowIdx(name);
        if (ri == null) {
          /* 模型把行名当键、数值当值（{"供暖空调系统能耗": 28.5}）时按键名认行 */
          Object.keys(row).forEach(function (k) {
            if (ri != null) return;
            var rr = rowIdx(k);
            if (rr == null) return;
            ri = rr; if (act == null) act = row[k];
          });
        }
        if (ri == null) { miss.push('能耗行对不上：' + (name || Object.keys(row).join('/'))); return; }
        if (ri === 3) {
          var rv = act != null ? act : (lim != null ? lim : (name ? row[name] : null));
          if (rv != null) rate = t726Num(aiFormNum('比例', rv));
          return;
        }
        if (lim != null || act != null) data[ri] = { lim: lim, act: act };
      });
      if (!Object.keys(data).length && rate == null) return;
      var gid = t728TakeTable(st), pre = t728Prefix(gid);
      st.ai728File[sig] = gid;
      Object.keys(data).forEach(function (ri) {
        var d = data[ri], w = 0;
        if (d.lim != null && String(d.lim).trim() !== '' && String(ev[pre + ri + '_2_1'] || '').trim() === '') {
          ev[pre + ri + '_2_1'] = aiFormNum('负荷', d.lim); w = 1;
        }
        if (d.act != null && String(d.act).trim() !== '' && String(ev[pre + ri + '_3_1'] || '').trim() === '') {
          ev[pre + ri + '_3_1'] = aiFormNum('负荷', d.act); w = 1;
        }
        if (w) n++;
      });
      if (rate == null) {
        var pk0 = t726Num(ev[t728PctKey(gid)]);
        if (pk0 != null) rate = pk0;               /* 上方「建筑能耗降低幅度」已经填了就以它为准 */
      }
      if (rate == null) rate = t726RateFromPair(ev, pre);
      var bk = t728BldKey(gid);
      if (bname && String(ev[bk] || '').trim() === '') ev[bk] = bname.slice(0, 30);
      if (rate != null && isFinite(rate)) {
        var rw = 0;
        if (String(ev[pre + '3_3_1'] || '').trim() === '') { ev[pre + '3_3_1'] = t726Fmt(rate, 1); rw = 1; }
        if (String(ev[pre + '3_2_1'] || '').trim() === '') ev[pre + '3_2_1'] = '/';
        var pk = t728PctKey(gid);
        if (String(ev[pk] || '').trim() === '') { ev[pk] = t726Fmt(rate, 1); rw = 1; }
        if (rw) n++;
        done.push((gid === 'main' ? '主表' : (bname || gid)) + '：降低 ' + t726Fmt(rate, 1) + '%');
      }
    });
    /* 所有表（含以前导入的）取最低降幅落第 1 款 */
    var all = [];
    t728Order(st).forEach(function (gid) {
      var p = t728Prefix(gid), r = t726Num(ev[t728PctKey(gid)]);
      if (r == null) r = t726Num(ev[p + '3_3_1']);
      if (r == null) {
        var ca = t726Num(ev[p + '2_2_1']), cb = t726Num(ev[p + '2_3_1']);
        if (ca != null && ca > 0 && cb != null) r = Math.round((1 - cb / ca) * 1000) / 10;
      }
      if (r != null) all.push(r);
    });
    st.s = st.s || [];
    if (all.length) {
      var sc8m = String(t728ScoreFromRate(Math.min.apply(null, all))), cur8m = String(st.s[0] || '').trim();
      if (!cur8m || cur8m === String(st.ai728Score || '')) { st.s[0] = sc8m; st.ai728Score = sc8m; st.ql = 's'; st.q = ''; }
    }
    return { n: n, done: done, miss: miss };
  }
  /* 7.2.4 收尾：按参照值算提高比例、落第 1 款得分；负荷表算了降低幅度就落第 2 款 */
  function ai724Post(rawText) {
    var st = cs('7.2.4'), ev = st.ev || (st.ev = {});
    var hot = t724Climate(rawText || '') === 5;
    var ratios = [];
    function set724Score(v) {
      var cur = String(st.s && st.s[0] != null ? st.s[0] : '').trim();
      var prev1 = st.ai724Score1 != null ? st.ai724Score1 : st.ai724Score;
      if (cur && cur !== String(prev1 || '')) return;  /* 手填分不覆盖 */
      st.s = st.s || [];
      st.s[0] = String(v);
      st.ai724Score1 = String(v);
      st.ql = 's'; st.q = '';
    }
    if (hot) {
      /* 夏热冬暖：K 只判是否满足，仅 SHGC/SC 算提高比例；北向 SHGC 和其他项填「/」。 */
      var kFail = false;
      T724.forEach(function (t) {
        var ref = t726Num(ev['t1_' + t.r + '_8_1']);
        for (var c = 5; c <= 7; c++) {
          var a = t726Num(ev['t1_' + t.r + '_' + c + '_1']);
          if (!T724_SHGC_ROWS[t.r] || t.r === 17) {
            if (ref != null && a != null && T724_K_ROWS[t.r] && a > ref + 1e-9) kFail = true;
            if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = '/';
            continue;
          }
          if (ref == null || a == null) {
            if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = '/';
            continue;
          }
          var p = t724RatePct(t, a, ref);
          if (p == null) {
            if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = '/';
            continue;
          }
          if (String(ev['t1_' + t.r + '_9_1'] || '').trim() === '') ev['t1_' + t.r + '_9_1'] = String(p);
          ratios.push(p);
        }
      });
      if (kFail) set724Score(0);
      else if (ratios.length) {
        var minH = Math.min.apply(null, ratios);
        if (minH >= 5) set724Score(Math.min(10, 5 + Math.floor(minH - 5)));
        else set724Score(0);
      } else set724Score(0);
    } else {
      for (var ri = 1; ri <= 21; ri++) {
        var ref = t726Num(ev['t1_' + ri + '_8_1']);
        if (ref == null || !ref) continue;
        for (var c = 5; c <= 7; c++) {
          var a = t726Num(ev['t1_' + ri + '_' + c + '_1']);
          if (a == null) continue;
          var tdef = T724.filter(function (t) { return t.r === ri; })[0] || null;
          if (T724_RATE_SKIP[ri]) {
            if (String(ev['t1_' + ri + '_9_1'] || '').trim() === '') ev['t1_' + ri + '_9_1'] = '/';
            continue;
          }
          var p = t724RatePct(tdef, a, ref);
          if (p == null) continue;
          if (String(ev['t1_' + ri + '_9_1'] || '').trim() === '') ev['t1_' + ri + '_9_1'] = String(p);
          ratios.push(p);
        }
      }
      if (ratios.length) {
        var minR = Math.min.apply(null, ratios);
        if (minR >= 5) set724Score(Math.min(10, 5 + Math.floor(minR - 5)));
      }
    }
    var lrs = [];
    t724Order(st).forEach(function (g) {
      var p = t724LoadPrefix(g), r = t726Num(ev[p + '3_2_2']);
      if (r == null) {
        var ca2 = t726Num(ev[p + '2_2_1']), cb2 = t726Num(ev[p + '2_3_1']);
        if (ca2 != null && ca2 > 0 && cb2 != null) r = Math.round((1 - cb2 / ca2) * 1000) / 10;
      }
      if (r != null) lrs.push(r);
    });
    if (lrs.length) {
      var sc7 = String(t724ScoreFromRate(Math.min.apply(null, lrs))), cur7 = String(st.s[6] || '').trim();
      var prev2 = st.ai724Score2 != null ? st.ai724Score2 : st.ai724Score;
      if (!cur7 || cur7 === String(prev2 || '')) { st.s[6] = sc7; st.ai724Score2 = sc7; st.ql = 's'; st.q = ''; }
    }
  }
  /* 7.2.8 收尾：降低幅度取表里的约束值/实际值算，回填表格与「建筑能耗降低幅度」，再落第 1 款得分 */
  function ai728Post() {
    var st = cs('7.2.8'), ev = st.ev || (st.ev = {});
    var rate = t726Num(ev['m1_0']);
    if (rate == null) rate = t726Num(ev['t2_3_3_1']);
    if (rate == null) {
      var ca = t726Num(ev['t2_2_2_1']), cb = t726Num(ev['t2_2_3_1']);
      if (ca == null || !ca) { ca = t726Num(ev['t2_0_2_1']); cb = t726Num(ev['t2_0_3_1']); }
      if (ca != null && cb != null && ca > 0) rate = Math.round((1 - cb / ca) * 1000) / 10;
    }
    if (rate == null) return;
    if (String(ev['t2_3_3_1'] || '').trim() === '') ev['t2_3_3_1'] = t726Fmt(rate, 1);
    if (String(ev['t2_3_2_1'] || '').trim() === '') ev['t2_3_2_1'] = '/';
    if (String(ev['m1_0'] || '').trim() === '') ev['m1_0'] = t726Fmt(rate, 1);
    st.s = st.s || [];
    if (!String(st.s[0] || '').trim() || String(st.s[0]) === String(st.ai728Score || '')) { st.s[0] = String(t728ScoreFromRate(rate)); st.ai728Score = String(st.s[0]); st.ql = 's'; st.q = ''; }
  }
  /* 9.2.1 供暖空调能耗表：模型按 9.2.1 五行表输出，源值照抄 7.2.8/BESI 计算书；
     源单位是 kWh/(㎡·a) 且给了本次参评面积时乘面积折算年 kWh，没有面积只填降低幅度并判分。 */
  function aiWrite921(tables, item, rawText) {
    var st = cs('9.2.1'), ev = st.ev || (st.ev = {});
    var done = [], miss = [], n = 0, srcInfo = null;
    function rawInfo() {
      if (!srcInfo) srcInfo = (__RULES && __RULES.parse921) ? __RULES.parse921(rawText || '') : { area: null, perArea: false };
      return srcInfo;
    }
    function normUnit(s) { return String(s == null ? '' : s).replace(/\s+/g, '').replace(/／/g, '/').toLowerCase(); }
    function isAreaUnit(s) {
      var u = normUnit(s);
      return /kwh\/.*(?:㎡|m2|m²|平方米|m\^?2|m˙?2)|(?:㎡|m2|m²|平方米)\/kwh/.test(u);
    }
    var f = (item && item.fields) || {};
    var globalUnit = '', globalArea = null;
    Object.keys(f).forEach(function (k) {
      if (/(?:源单位|能耗单位)$/.test(k) && !globalUnit) globalUnit = String(f[k] == null ? '' : f[k]);
      if (/参评面积/.test(k) && globalArea == null) globalArea = aiHmNum(f[k]);
    });
    var names = ['供暖', '供冷', '风机', '总能耗'];
    function fillCell(k, val, label) {
      var sval = String(Math.round((+val) * 100) / 100);
      var cur = String(ev[k] == null ? '' : ev[k]).trim();
      if (cur !== '') {
        var cn = t726Num(cur), vn = t726Num(sval);
        if (cn != null && vn != null && Math.abs(cn - vn) < 0.005) return false;
        miss.push(label + ' 已有内容未覆盖（原值 ' + cur + '，新值 ' + sval + '）');
        return false;
      }
      ev[k] = sval;
      return true;
    }
    (tables || []).forEach(function (t, ti) {
      if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
      var tSrc = String(t['源单位'] || t['能耗单位'] || t['sourceUnit'] || '').trim();
      var tPlain = String(t['单位'] || '').trim();
      var area = aiHmNum(t['参评面积'] != null ? t['参评面积'] : (t['建筑面积'] != null ? t['建筑面积'] : globalArea));
      var areaFromTable = area != null;
      if (area == null && rawInfo().area != null) area = rawInfo().area;
      t.rows.forEach(function (row) {
        if (!row || typeof row !== 'object') return;
        var name = '', refV = null, actV = null, rateV = null, rowSrc = '', rowPlain = '';
        Object.keys(row).forEach(function (k) {
          var v = row[k];
          if (v == null || String(v).trim() === '') return;
          var ks = String(k).trim();
          if (/用能类别|分项|类别|项目|名称|行名/.test(ks)) {
            if (!name && aiHmNum(v) == null) name = String(v);
            return;
          }
          if (/参评面积|建筑面积/.test(ks)) {
            var av = aiHmNum(v);
            if (av != null && area == null) { area = av; areaFromTable = true; }
            return;
          }
          if (/源单位|能耗单位|sourceUnit/i.test(ks)) { if (!rowSrc) rowSrc = String(v); return; }
          if (/^单位$/.test(ks)) { if (!rowPlain) rowPlain = String(v); return; }
          if (/降低幅度|降幅|节能率|百分比|比例/.test(ks)) { var rv = aiHmNum(v); if (rv != null) rateV = rv; return; }
          if (/参照|限值|约束|基准/.test(ks)) { if (refV == null) refV = v; return; }
          if (/实际|设计|参评|本建筑/.test(ks)) { if (actV == null) actV = v; return; }
          if (!name && typeof v === 'string' && aiHmNum(v) == null && /供暖|供冷|风机|总能耗|降低/.test(v)) name = v;
        });
        var su = rowSrc || tSrc || (rowPlain && !/^kwh$/i.test(normUnit(rowPlain)) ? rowPlain : '') ||
          (tPlain && !/^kwh$/i.test(normUnit(tPlain)) ? tPlain : '') || globalUnit;
        var knownUnit = !!su;
        var perArea = knownUnit ? isAreaUnit(su) : !!rawInfo().perArea;
        var sLab = String(name || '').replace(/\s+/g, '');
        var kind = -1;
        if (/能耗降低幅度|降低幅度|降幅|节能率/.test(sLab)) kind = 4;
        else if (/总能耗|供暖空调|采暖空调|空调系统|暖通空调/.test(sLab)) kind = 3;
        else if (/供暖|采暖/.test(sLab) && !/空调/.test(sLab)) kind = 0;
        else if (/供冷|制冷/.test(sLab) && !/空调/.test(sLab)) kind = 1;
        else if (/风机|通风/.test(sLab)) kind = 2;
        if (kind < 0 && !sLab) {
          if (rateV != null) kind = 4;
          else if (actV != null || refV != null) {
            var jk = Object.keys(row).filter(function (k) { return /供暖|供冷|风机|总能耗|降低/.test(String(k)); })[0];
            if (jk) { sLab = jk.replace(/\s+/g, ''); if (/降低/.test(sLab)) kind = 4; else if (/总能耗|空调/.test(sLab)) kind = 3; else if (/供暖|采暖/.test(sLab)) kind = 0; else if (/供冷|制冷/.test(sLab)) kind = 1; else if (/风机/.test(sLab)) kind = 2; if (kind !== 4 && actV == null) actV = row[jk]; }
          }
        }
        if (kind < 0) { miss.push('能耗行对不上：' + (name || Object.keys(row).join('/'))); return; }
        if (kind === 4) {
          var rnum = rateV != null ? rateV : (actV != null ? aiHmNum(actV) : (refV != null ? aiHmNum(refV) : null));
          if (rnum == null || !isFinite(rnum)) { miss.push('能耗降低幅度缺数值'); return; }
          var w4 = 0;
          if (fillCell('t2_4_3_1', rnum, '能耗降低幅度')) w4++;
          if (String(ev['t2_4_2_1'] == null ? '' : ev['t2_4_2_1']).trim() === '') ev['t2_4_2_1'] = '/';
          if (w4) { n++; done.push('能耗降低幅度 ' + t726Fmt(rnum, 2) + '%'); }
          return;
        }
        var refN = refV != null ? aiHmNum(refV) : null;
        var actN = actV != null ? aiHmNum(actV) : null;
        if ((refN == null && actN == null) || (refN != null && !isFinite(refN)) || (actN != null && !isFinite(actN))) {
          miss.push(names[kind] + '缺数值'); return;
        }
        if (perArea) {
          if (area == null) {
            miss.push(names[kind] + ' 缺本次参评面积，未折算为 kWh');
            return;
          }
          if (refN != null) refN = refN * area;
          if (actN != null) actN = actN * area;
        }
        var wr = 0, rowParts = [];
        if (refN != null && fillCell('t2_' + kind + '_2_1', refN, names[kind] + ' 参照建筑')) { wr++; rowParts.push('参照 ' + t726Fmt(refN, 2)); }
        if (actN != null && fillCell('t2_' + kind + '_3_1', actN, names[kind] + ' 实际建筑')) { wr++; rowParts.push('实际 ' + t726Fmt(actN, 2)); }
        if (wr) {
          n++;
          done.push(names[kind] + (perArea ? '（按参评面积折算年 kWh）' : '') + '：' + rowParts.join(' / '));
        } else if (rowParts.length) {
          /* 已有两列内容一致时静默跳过；不一致已在 fillCell 记 miss */
        }
      });
    });
    return { n: n, done: done, miss: miss };
  }
  /* 9.2.1 收尾：缺总能耗时按三分项相加；按总能耗/表内降幅重算并落分（不覆盖已有人工分） */
  function ai921Post() {
    var st = cs('9.2.1'), ev = st.ev || (st.ev = {});
    function nv(k) { var v = t726Num(ev[k]); return v != null && isFinite(v) ? v : null; }
    function setIfEmpty(k, s) { if (String(ev[k] == null ? '' : ev[k]).trim() === '') ev[k] = s; }
    var tr = nv('t2_3_2_1'), ta = nv('t2_3_3_1');
    if (tr == null || ta == null) {
      var r0 = nv('t2_0_2_1'), a0 = nv('t2_0_3_1'), r1 = nv('t2_1_2_1'), a1 = nv('t2_1_3_1'), r2 = nv('t2_2_2_1'), a2 = nv('t2_2_3_1');
      if (tr == null && r0 != null && r1 != null && r2 != null) { tr = Math.round((r0 + r1 + r2) * 100) / 100; setIfEmpty('t2_3_2_1', t726Fmt(tr, 2)); }
      if (ta == null && a0 != null && a1 != null && a2 != null) { ta = Math.round((a0 + a1 + a2) * 100) / 100; setIfEmpty('t2_3_3_1', t726Fmt(ta, 2)); }
    }
    var rate = nv('t2_4_3_1');
    if (rate == null && tr != null && tr > 0 && ta != null) rate = Math.round((1 - ta / tr) * 10000) / 100;
    if (rate == null) return;
    setIfEmpty('t2_4_3_1', t726Fmt(rate, 2));
    setIfEmpty('t2_4_2_1', '/');
    var sc = (__RULES && __RULES.score921) ? __RULES.score921(rate) : 0;
    st.s = st.s || [];
    var cur = String(st.s[0] == null ? '' : st.s[0]).trim();
    if (!cur || cur === String(st.ai921Score == null ? '' : st.ai921Score)) {
      st.s[0] = String(sc);
      st.ai921Score = String(sc);
      st.ql = 's'; st.q = '';
    }
  }
  /* 6.1.3 停车位表：限值跟设计值走；充电桩车位低于总停车数 30% 时按 30% 填 */
  function ai613Post() {
    var st = cs('6.1.3'), ev = st.ev || {};
    var total = parseFloat(ev['t8_0_2_1'] || ev['t8_0_1_1']);
    for (var r = 0; r < 3; r++) {
      var d = parseFloat(ev['t8_' + r + '_2_1']);
      if (isFinite(d)) ev['t8_' + r + '_1_1'] = String(d);
    }
    var evN = parseFloat(ev['t8_1_2_1']);
    if (isFinite(total) && isFinite(evN)) {
      var need = Math.ceil(total * 0.3 - 0.000001);
      if (evN < need) { ev['t8_1_2_1'] = String(need); ev['t8_1_1_1'] = String(need); }
    }
  }
  /* 7.1.2 只补设备基础空格和 SCOP：设备表只识别基础参数，不写性能系数列；
     SCOP 设计值从原文补，限值按 GB 50189-2015 表 4.2.12 用冷热源设备类型 / 冷量 / 台数加权。 */
  function ai712Post(rawText) {
    var st = cs('7.1.2'), ev = st.ev || (st.ev = {});
    var ci = hv712ClimIdx(String(rawText || ''));
    [15, 17].forEach(function (bi) {
      for (var ri = 1; ri <= 5; ri++) {
        var pre = 't' + bi + '_' + ri + '_';
        var idv = String(ev[pre + '0_1'] || '').trim();
        var type = String(ev[pre + '1_1'] || '').trim();
        if (!idv && !type) continue;
        ['3', '4'].forEach(function (c) {
          if (String(ev[pre + c + '_1'] || '').trim() === '') ev[pre + c + '_1'] = '/';
        });
      }
    });
    var sp = hv712ScopPick(String(rawText || ''));
    if (sp && String(ev.m22_0 || '').trim() === '') ev.m22_0 = sp.v;
    if (String(ev.m22_1 || '').trim() === '') {
      var sw = 0, sl = 0;
      for (var si = 1; si <= 5; si++) {
        var st2 = String(ev['t15_' + si + '_1_1'] || '').trim();
        var sc = parseFloat(ev['t15_' + si + '_3_1']);
        var sq = parseFloat(ev['t15_' + si + '_2_1']) || 1;
        if (!st2 || !(sc > 0)) continue;
        var one = hv712ScopLimit(st2, sc, ci);
        if (!one) continue;
        sw += sc * sq; sl += sc * sq * parseFloat(one);
      }
      if (sw > 0) ev.m22_1 = String(Math.round(sl / sw * 100) / 100);
    }
  }
  /* 7.2.6 表：风机/水泵的限值、耗电输热（冷）比按公式补，降低比例与第 1、2 款得分重算 */
  function ai726Post() {
    var st = cs('7.2.6'), ev = st.ev || (st.ev = {});
    for (var ri = 1; ri <= 3; ri++) {
      var pre = 't8_' + ri + '_';
      if (!String(ev[pre + '0_1'] || '').trim() && !String(ev[pre + '1_1'] || '').trim()) continue;
      var p = t726Num(ev[pre + '3_1']), etaT = t726Num(ev[pre + '4_1']) || 0.855, etaF = t726Num(ev[pre + '5_1']);
      if (String(ev[pre + '6_1'] || '').trim() === '' && p != null && etaF) ev[pre + '6_1'] = t726Fmt(p / (3600 * etaT * etaF), 4);
      if (String(ev[pre + '7_1'] || '').trim() === '') {
        var fl = t726FanLimit(String(ev[pre + '2_1'] || ''), String(ev[pre + '1_1'] || ''));
        if (fl) ev[pre + '7_1'] = String(fl);
      }
    }
    function calcRatio(bi, rows) {
      for (var r = 1; r <= rows; r++) {
        var pre = 't' + bi + '_' + r + '_';
        if (!String(ev[pre + '0_1'] || '').trim() && !String(ev[pre + '6_1'] || '').trim()) continue;
        var dt = t726Num(ev[pre + '1_1']), A = t726Num(ev[pre + '2_1']), B = t726Num(ev[pre + '3_1']);
        var L = t726Num(ev[pre + '4_1']), al = t726Num(ev[pre + '5_1']);
        var des = t726Num(ev[pre + '6_1']), lim = t726Num(ev[pre + '7_1']);
        if (lim == null && A != null && B != null && al != null && L != null && dt) {
          lim = A * (B + al * L) / dt;
          ev[pre + '7_1'] = t726Fmt(lim, 5);
        }
        if (bi === 13 && t726Num(ev[pre + '8_1']) == null && des != null && lim) ev[pre + '8_1'] = t726Fmt((lim - des) / lim * 100, 1);
      }
    }
    calcRatio(6, 1); calcRatio(13, 2);
    var reds = [];
    for (var r2 = 1; r2 <= 3; r2++) {
      var p2 = 't8_' + r2 + '_', d = t726Num(ev[p2 + '6_1']), l2 = t726Num(ev[p2 + '7_1']);
      if (d != null && l2) reds.push((l2 - d) / l2 * 100);
    }
    if (reds.length) ev['m9_0'] = t726Fmt(Math.min.apply(null, reds), 1);
    t726Recalc(ev, false);
    t726Score(ev);
  }
  /* 7.2.10 收尾：水效等级归一成「1级/2级/3级」；1/2 级缺少节水器具数量时按同数量补；
     器具类型 / 采用节水器具未选时按表格补勾；按模板三档重算得分 */
  function ai7210Post() {
    var st = cs('7.2.10'), ev = st ? (st.ev || (st.ev = {})) : null;
    if (!st || !ev) return;
    var c = BY['7.2.10'], b = c && c.ev && c.ev[10];
    if (!b) return;
    var seq = tbSeq(b, 10, st, '7.2.10').filter(function (e) { return e.key !== 'H' && e.cells && e.cells.length >= 2; });
    var rows = [], types = {}, hasAny = false;
    function rid(x) { return x.base != null ? x.base : x.key; }
    function cell(k, ci) { var v = ev['t10_' + k + '_' + ci + '_1']; return v == null ? '' : String(v).trim(); }
    function num(v) {
      var s = String(v || '').replace(/[,，\s]/g, '').replace(/[（(）)]/g, '');
      if (!s || /级|水效|效率|等级/.test(s)) return null;
      s = s.replace(/(?:套|个|只|组|件|具|台|处)$/, '');
      var m = s.match(/^(\d+(?:\.\d+)?)/);
      if (!m) return null;
      var x = parseFloat(m[1]);
      return isFinite(x) && x > 0 ? x : null;
    }
    seq.forEach(function (e) {
      var k = rid(e), name = cell(k, 0), gs = cell(k, 4), tRaw = cell(k, 1), sRaw = cell(k, 3);
      var g = __RULES.m7210Grade(gs);
      if (g != null && gs !== (g + '级')) ev['t10_' + k + '_4_1'] = g + '级';
      var tq = num(tRaw), sq = num(sRaw);
      if (g != null && (g === 1 || g === 2) && sq == null && tq != null && sRaw === '') {
        ev['t10_' + k + '_3_1'] = String(tq); sq = tq;
      }
      if (!name && tq == null && sq == null && g == null && !tRaw && !sRaw) return;
      hasAny = true;
      if (name) {
        types[__RULES.m7210Type(name)] = 1;
        rows.push({ name: name, total: tq, sav: sq, grade: g });
      } else if (tq != null || g != null) {
        rows.push({ name: '未命名', total: tq, sav: sq, grade: g });
      }
    });
    if (!hasAny) return;
    var hasTypeSel = false;
    for (var j = 0; j < 5; j++) if (String(ev['o5_' + j] || '').trim() !== '') hasTypeSel = true;
    if (!hasTypeSel) Object.keys(types).forEach(function (ti) { ev['o5_' + ti] = '√'; });
    if (!String(ev.o8_0 || '').trim() && !String(ev.o8_1 || '').trim()) {
      if (rows.some(function (r) { return r.grade === 1 || r.grade === 2; })) ev.o8_0 = '√';
    }
    var sc = __RULES.m7210Score(rows);
    if (sc && sc.score != null) {
      st.s = st.s || [];
      st.s[0] = String(sc.score);
      st.ql = 's'; st.q = '';
    }
  }
  /* 6.2.3 按已填数据落分：住宅 6 项距离/商业（4 项 5 分、6 项 10 分），公建 5 项（3 项 5 分、5 项 10 分） */
  function ai623Score() {
    var st = cs('6.2.3'), ev = st.ev || (st.ev = {}), resN = 0, pubN = 0;
    P623_R.forEach(function (it) {
      var v = parseFloat(ev[it.m]);
      if (!isFinite(v) || v <= 0) return;
      if (v <= it.lim) { resN++; ev['s3826_' + it.tick] = '√'; } else delete ev['s3826_' + it.tick];
    });
    var shop = parseFloat(ev['m8_0']);
    if (isFinite(shop) && shop >= 3) { resN++; ev['s3826_6'] = '√'; }
    var kinds = parseFloat(ev['m10_0']);
    if (isFinite(kinds) && kinds >= 2) pubN++;
    if (ev['mc10_0']) pubN++;
    var pct = parseFloat(ev['m10_1']);
    if (isFinite(pct) && pct >= 10) pubN++;
    if (ev['mc11_0']) pubN++;
    if (ev['mc11_2']) pubN++;
    var pub = pubN > 0 || !!ev['m10_0'] || !!ev['mc10_0'] || !!ev['m10_1'] || !!ev['mc11_0'] || !!ev['mc11_2'];
    var sc = pub ? (pubN >= 5 ? 10 : (pubN >= 3 ? 5 : 0)) : (resN >= 6 ? 10 : (resN >= 4 ? 5 : 0));
    st.s = st.s || [];
    st.s[pub ? 2 : 0] = String(sc);
    st.ql = 's'; st.q = '';
    if (pub) { ev['mc9_0'] = '√'; delete ev['mc0_0']; }
    else { ev['mc0_0'] = '√'; delete ev['mc9_0']; }
    return { side: pub ? 'p' : 'r', sc: sc, resN: resN, pubN: pubN };
  }
  function aiDirectForm(id, item, name, rawText, fileKey) {
    var done = [], miss = [], n = 0;
    var fk = fileKey || textHash(normDocText(String(rawText || '')));
    var flds921 = item.fields || {};
    if (id === '9.2.1') {
      flds921 = Object.assign({}, flds921);
      Object.keys(flds921).forEach(function (k) { if (/参评面积|源单位|能耗单位/.test(k)) delete flds921[k]; });
    }
    var fr = aiFillForm(id, flds921);
    n += fr.n; done = done.concat(fr.done); miss = miss.concat(fr.miss);
    if (Array.isArray(item.tables) && item.tables.length) {
      if (id === '7.2.8') {
        /* 7.2.8 每张表是一栋楼：分别占表，不能把多栋楼的数据混进一张表 */
        var w8 = aiWrite728(item.tables, fk);
        n += w8.n; done = done.concat(w8.done); miss = miss.concat(w8.miss);
      } else if (id === '9.2.1') {
        var w9 = aiWrite921(item.tables, item, rawText);
        n += w9.n; done = done.concat(w9.done); miss = miss.concat(w9.miss);
      } else if (id === '8.1.4' || id === '8.2.5') {
        /* 8.1.4 / 8.2.5 的表首列是序号、第二列是类型名：按类型名定位行；8.2.5 区分绿色雨水设施表 t5 与透水铺装表 t14 */
        var hmGroups = {}, hmOrder = [];
        item.tables.forEach(function (t) {
          if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
          var tableTxt = JSON.stringify(t).slice(0, 1200);
          var tablePave = /透水铺装|植草砖|透水沥青|透水混凝土|透水地砖|透水砖/.test(tableTxt);
          t.rows.forEach(function (row) {
            if (!row || typeof row !== 'object') return;
            var bi = 9;
            if (id === '8.2.5') {
              var rowTxt = Object.keys(row).map(function (k) { return k + ' ' + String(row[k] == null ? '' : row[k]); }).join(' ');
              var isPave = /植草砖|透水沥青|透水混凝土|透水地砖|透水砖/.test(rowTxt) ||
                (/(?:其他|其它)/.test(rowTxt) && tablePave && !/雨水花园|下凹|下沉|植草沟|植被浅沟|雨水塘|雨水湿地|景观水体|多功能/.test(rowTxt));
              bi = isPave ? 14 : 5;
            }
            if (!hmGroups[bi]) { hmGroups[bi] = []; hmOrder.push(bi); }
            hmGroups[bi].push(row);
          });
        });
        hmOrder.forEach(function (bi) {
          var wr = aiWriteHmTable(id, bi, hmGroups[bi]);
          n += wr.n; done = done.concat(wr.done); miss = miss.concat(wr.miss);
        });
      } else {
      var tg = aiFormTargets(id);
      /* 一张 items 里可能混着两张表的数据（公交站/轨道站、共享/开放设施），按每一行的键名分表 */
      function scoreTable(x, row) {
        var sc0 = 0;
        Object.keys(row || {}).forEach(function (k) {
          var kn = aiFormNorm(k);
          x.headers.forEach(function (h) {
            var hn = aiFormNorm(h);
            if (kn && hn && (kn === hn || kn.indexOf(hn) >= 0 || hn.indexOf(kn) >= 0)) sc0++;
          });
        });
        return sc0;
      }
      function tableForRow(row) {
        var best = [], bestScore = 0;
        tg.tables.forEach(function (x) {
          var s0 = scoreTable(x, row);
          if (s0 > bestScore) { bestScore = s0; best = [x]; }
          else if (s0 === bestScore && s0 > 0) best.push(x);
        });
        if (!bestScore) return null;
        if (best.length === 1) return best[0];
        /* 7.1.2 两张设备表表头完全一样：多联机进电冷源表（bi17），其余进冷热源表（bi15） */
        if (id === '7.1.2') {
          var ty = '';
          Object.keys(row).forEach(function (k) { if (/设备类型/.test(k)) ty = String(row[k]); });
          var want = /多联机|VRF|VRV|变制冷剂|室外机/i.test(ty) ? 17 : 15;
          for (var i2 = 0; i2 < best.length; i2++) if (best[i2].bi === want) return best[i2];
        }
        return best[0];
      }
      item.tables.forEach(function (t, ti) {
        if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
        var tn = String((t && (t.building || t['楼栋'] || t.name)) || ('#' + ti));
        var groups = {}, order = [];
        t.rows.forEach(function (row) {
          if (!row || typeof row !== 'object') return;
          var bt = null;
          /* 7.2.4 负荷表的行名本身就是「全年采暖负荷」这类固定名称，先按行名认表；
             否则行里的「参照」会被热工表表头「参照建筑」误吸过去 */
          if (id === '7.2.4') {
            var rowTxt = Object.keys(row).map(function (k) { return k + ' ' + String(row[k] == null ? '' : row[k]); }).join(' ');
            if (/全年采暖负荷|采暖负荷|全年空调负荷|空调负荷|全年总负荷|总负荷|负荷降低幅度|负荷降低率/.test(rowTxt)) bt = { bi: 3 };
          }
          if (!bt) bt = tableForRow(row);
          if (!bt && id === '7.2.4' && /负荷|降低/.test(Object.keys(row).join(' '))) bt = { bi: 3 };
          if (!bt) { miss.push('表头对不上：' + Object.keys(row).join('/')); return; }
          if (!groups[bt.bi]) { groups[bt.bi] = { bi: bt.bi, rows: [] }; order.push(bt.bi); }
          groups[bt.bi].rows.push(row);
        });
        order.forEach(function (bi) {
          var wr;
          if ((id === '7.1.1' && bi === 4) || (id === '7.2.4' && bi === 1)) wr = aiWriteThermal(id, bi, groups[bi].rows, fk, tn);
          else if (id === '7.2.4' && bi === 3) wr = aiWriteLoad724(groups[bi].rows, fk, tn, t.building || t724NameFromFile(name, rawText));
          else wr = aiWriteTableRows(id, bi, groups[bi].rows);
          n += wr.n; done = done.concat(wr.done); miss = miss.concat(wr.miss);
        });
      });
      }
    }
    if (id === '6.1.3') ai613Post();
    if (id === '7.1.1') t711RecomputeSat(cs('7.1.1'));
    if (id === '7.1.2') ai712Post(rawText);
    if (id === '7.2.6') ai726Post();
    if (id === '7.2.10') ai7210Post();
    if (id === '7.2.4') ai724Post(rawText);
    if (id === '7.2.8' && !(Array.isArray(item.tables) && item.tables.length)) ai728Post();
    if (id === '9.2.1') ai921Post();
    if (id === '8.1.4' || id === '8.2.5') aiHmPost(id);
    if (id === '6.2.3') {
      var s6 = ai623Score();
      done.push('落分：' + (s6.side === 'p' ? '公建' : '住宅') + ' ' + s6.sc + ' 分（公建 ' + s6.pubN + ' 项 / 住宅 ' + s6.resN + ' 项）');
    }
    /* 6.2.1 和 6.1.2 是同一份材料：6.1.2 空着时按最近站点同步过去 */
    if (id === '6.2.1') {
      var s621 = cs('6.1.2'), e1 = s621.ev || (s621.ev = {});
      var e21 = cs('6.2.1').ev || {};
      if (!String(e1['m3_0'] || '').trim()) {
        var d1 = parseFloat(e21['m1_0']), d2 = parseFloat(e21['m2_0']), dd = null;
        if (isFinite(d2) && (!isFinite(d1) || d2 < d1)) dd = d2;
        else if (isFinite(d1)) dd = d1;
        if (dd != null) {
          var ok5 = dd <= 500;
          e1['m3_0'] = String(dd);
          e1['o2_0'] = ok5 ? '√' : null;
          e1['o2_1'] = ok5 ? null : '√';
          if (ok5) e1['o6_1'] = '√';
          done.push('同步 6.1.2：最近站点 ' + dd + ' m' + (ok5 ? '（≤500m）' : '（>500m）'));
        }
      }
    }
    return { n: n, done: done, miss: (n && id !== '9.2.1') ? [] : miss };
  }
  /* 多段模型结果合并：只补空字段，不覆盖前面已经识别到的值 */
  function aiMergeObj(dst, src) {
    if (!src || typeof src !== 'object') return dst;
    if (!dst || typeof dst !== 'object') dst = {};
    Object.keys(src).forEach(function (k) {
      if (src[k] == null) return;
      if (dst[k] == null) dst[k] = src[k];
      else if (typeof dst[k] === 'object' && typeof src[k] === 'object') aiMergeObj(dst[k], src[k]);
    });
    return dst;
  }
  function aiStableSig(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return '[' + v.map(aiStableSig).join(',') + ']';
    if (typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + aiStableSig(v[k]); }).join(',') + '}';
    }
    return JSON.stringify(v);
  }
  function aiMergeModelItems(items) {
    var out = [], map = {};
    (items || []).forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var id = String(it.clause || '').trim();
      if (!AI_ALLOWED[id]) return;
      if (!map[id]) { map[id] = { clause: id, rooms: [], rows: [], air: [], blocks: [], texts: [], thermal: null, tables: [], fields: {} }; out.push(map[id]); }
      var m = map[id];
      /* 表单类条文：模型给 {报告标签: 值}，标签对不上就退回本地规则 */
      if (it.fields && typeof it.fields === 'object') m.fields = aiMergeObj(m.fields || {}, it.fields);
      /* 表头直填的条文（目前 5.2.10）：模型给多少行就收多少行，不按固定字段名筛 */
      if (Array.isArray(it.tables)) {
        it.tables.forEach(function (t) {
          if (!t || !Array.isArray(t.rows) || !t.rows.length) return;
          /* 分段识别时同一张表可能被相邻两段各返回一次，按行内容去重，避免重复加表 */
          var sig = aiStableSig(t.rows) + '|' + String(t.building || t.name || '') + '|' + String(t.side || '');
          var dup = m.tables.some(function (x) { return (aiStableSig(x.rows) + '|' + String(x.building || x.name || '') + '|' + String(x.side || '')) === sig; });
          if (!dup) m.tables.push(t);
        });
      }
      if (Array.isArray(it.rooms)) {
        it.rooms.forEach(function (r) {
          if (!r || typeof r.name !== 'string') return;
          var nm = aiName(r.name);
          if (!nm) return;
          var old = null;
          m.rooms.forEach(function (x) { if (aiName(x.name) === nm) old = x; });
          if (old) { Object.keys(r).forEach(function (k) { if (old[k] == null && r[k] != null) old[k] = r[k]; }); }
          else m.rooms.push(r);
        });
      }
      if (Array.isArray(it.rows)) {
        it.rows.forEach(function (r) {
          if (!r || typeof r !== 'object') return;
          var pos = thermPos(r.position || r.pos || r.name);
          if (!pos) return;
          var cond = thermCond(r.condition || r.cond) || '自然通风房间';
          var key = pos + '|' + cond, old = null;
          m.rows.forEach(function (x) { if ((thermPos(x.position || x.pos || x.name)) + '|' + (thermCond(x.condition || x.cond) || '自然通风房间') === key) old = x; });
          if (old) { Object.keys(r).forEach(function (k) { if (old[k] == null && r[k] != null) old[k] = r[k]; }); }
          else m.rows.push(r);
        });
      }
      if (Array.isArray(it.air)) m.air = m.air.concat(it.air);
      if (Array.isArray(it.blocks)) {
        it.blocks.forEach(function (b) {
          if (!b || typeof b !== 'object') return;
          var k = String(b.kind || b.name || '').toLowerCase();
          var kk = /res|住宅/.test(k) ? 'res' : /inner|内区/.test(k) ? 'inner'
            : /base|地下/.test(k) ? 'base' : /main|主要/.test(k) ? 'main' : '';
          if (!kk) return;
          var old = null;
          m.blocks.forEach(function (x) { if (String(x.kind || '').toLowerCase() === kk) old = x; });
          if (old) {
            Object.keys(b).forEach(function (x) {
              if (x !== 'kind' && old[x] == null && b[x] != null) old[x] = b[x];
            });
          } else {
            /* 保留模型可能返回的 a1/a2/pct 别名，不能只剩 area/total/ratio */
            var o = { kind: kk };
            Object.keys(b).forEach(function (x) { if (x !== 'kind') o[x] = b[x]; });
            m.blocks.push(o);
          }
        });
      }
      if (it.impact) m.impact = aiMergeObj(m.impact || {}, it.impact);
      if (it.thermal && typeof it.thermal === 'object') m.thermal = aiMergeObj(m.thermal || {}, it.thermal);
      /* 模型有时把 5.2.9 的两工况平铺在顶层，不套 thermal 对象，不能丢 */
      if (id === '5.2.9') {
        var topT = {};
        if (it.natural && typeof it.natural === 'object') topT.natural = it.natural;
        if (it.artificial && typeof it.artificial === 'object') topT.artificial = it.artificial;
        if (it.mixedScore != null) topT.mixedScore = it.mixedScore;
        if (Object.keys(topT).length) m.thermal = aiMergeObj(m.thermal || {}, topT);
      }
      if (it.noGw) m.noGw = true;
      if (it.noise && typeof it.noise === 'object') m.noise = aiMergeObj(m.noise || {}, it.noise);
      if (/^[rp]$/.test(it.side)) m.side = it.side;
      if (Array.isArray(it.texts)) {
        it.texts.forEach(function (x) { if (typeof x === 'string' && x.trim() && m.texts.indexOf(x.trim()) < 0) m.texts.push(x.trim()); });
      }
      if (typeof it.text === 'string' && it.text.trim() && m.texts.indexOf(it.text.trim()) < 0) m.texts.push(it.text.trim());
    });
    out.forEach(function (m) {
      m.hasFields = !!(m.fields && Object.keys(m.fields).length);
      if (!m.rooms.length && !m.rows.length && !m.air.length && !m.impact && !m.blocks.length && !m.thermal && !m.noise && !m.noGw && !m.texts.length && !m.tables.length && !m.hasFields) m.empty = true;
    });
    return out.filter(function (m) { return !m.empty; });
  }
  function aiCommitDirect(id, res, name) {
    if (!res || !res.n) return 0;
    var note = id === '5.1.6'
      ? '模型直接识别并写入 5.1.6 温湿度 / 新风量；标准值按 GB 50736 自动补，设计值缺失处填“/”，请核对'
      : id === '5.1.5'
        ? '模型直接识别并写入 5.1.5 照度与 7.2.7 功率密度；标准值/目标值按 GB/T 50034-2024 复核'
        : id === '5.1.1'
          ? '模型直接识别并写入 5.1.1 室内污染物，并同步 5.2.1 的污染物设计值与降幅勾选'
          : id === '5.1.7'
            ? '模型直接识别并写入 5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度、标准限值与是否符合要求'
            : id === '5.2.9'
              ? '模型直接识别并写入 5.2.9 自然通风 / 人工冷热源汇总与结论得分，请核对'
              : id === '5.2.8'
                ? '模型直接识别并写入 5.2.8 采光达标面积 / 总面积 / 达标比例与得分，请核对'
                : id === '5.2.10'
                  ? '模型直接识别并写入 5.2.10 通风表（住宅按房间、公建按分析区域，按表头对列），请核对'
                  : id === '9.2.1'
                    ? '模型直接识别并写入 9.2.1 供暖空调能耗表；只取供暖空调分项，按本次参评面积折算年 kWh，按 20/30/40/50/60% 落 10/15/20/25/30 分，请核对'
                    : AI_FORM_IDS.indexOf(id) >= 0
                    ? '模型按报告标签直接填 ' + id + '（表单/表格按标签对位），请核对'
                    : '模型直接识别并写入 5.1.4 构件隔声量，并同步 5.2.6 / 5.2.7 得分';
    LASTIMP = {
      id: id, name: name || '文件（模型）', n: res.n, miss: res.miss || [], skipped: [], side: res.side || '',
      note: note, appendOnly: false, peek: '模型结构化识别 · 已按字段校验后直接落表'
    };
    save();
    renderClauseIfCurrent(id);
    refreshTopNav();
    toast('模型识别完成：' + id + ' 写入 ' + res.n + ' 项，请核对');
    return res.n;
  }
  /* ===== 智能识别覆盖保护：模型直填 / 模型摘录文字 / 纯本地引擎都先对比再写 ===== */
  function aiClauseManual(ids) {
    var m = false;
    (ids || []).forEach(function (sid) { if (clauseManuallyEdited(sid)) m = true; });
    return m;
  }
  async function aiDirectApplyGuarded(id, item, name, rawText, fileKey, meta, stillValid) {
    var ids = recLinkIds(id), oldSnaps = impSnapStates(ids);
    var res = null, diffs = [], postSnaps = null;
    try {
      res = aiDirectApplyRaw(id, item, name, rawText, fileKey);
      if (res) {
        diffs = impDiffStates(oldSnaps);
        if (diffs.length) postSnaps = impSnapStates(ids);
      }
    } finally {
      impRestoreStates(oldSnaps);
    }
    if (!res) return null;
    if (!diffs.length) return aiDirectApply(id, item, name, rawText, fileKey, meta);
    var choice = await impAskConflict({
      id: id, name: name || '模型结果', diffs: diffs, manual: aiClauseManual(ids), verb: '识别',
      stillValid: stillValid
    });
    if (choice === 'cancel') return { n: 0, done: [], miss: [], cancelled: true };
    if (choice === 'overwrite') return aiDirectApply(id, item, name, rawText, fileKey, meta);
    /* 只填空格：只补原来为空的字段、空表和空分项，已有及人工修改内容全部保留 */
    var keepSnaps = {};
    ids.forEach(function (sid) {
      keepSnaps[sid] = impKeepMergeState(oldSnaps[sid] || {}, postSnaps[sid] || {});
    });
    var added = impCountAdds(oldSnaps, keepSnaps);
    if (added > 0) {
      var pBefore = recSnapBefore(ids);
      impRestoreStates(keepSnaps);
      recSnapAfter(ids, pBefore);
      recProvAdd(ids, pBefore, {
        name: name || '模型', text: rawText || '', meta: meta || {}, mode: 'model',
        done: res.done || [], fails: res.fails || [],
        note: '已保留原值，只补充空格' + (res.note ? '；' + res.note : ''),
        count: added
      });
    }
    var out = impCopyCtx(res);
    out.n = added;
    out.done = added ? ['已保留原值，只补充 ' + added + ' 项空格'] : [];
    out.miss = added ? (res.miss || []) : (res.miss || []).concat(['已有内容全部保留，没有可补充的空格']);
    out.kept = true;
    return out;
  }
  async function aiApplyTextScopeGuarded(id, txt, name, meta, scope, stillValid) {
    var ctx = { quiet: true, scope: scope || '' };
    var diffs = impDryConflicts(id, txt, name, meta, ctx);
    if (!diffs.length) return applyClauseImport(id, txt, name, meta, ctx);
    var ids = recLinkIds(id);
    var choice = await impAskConflict({
      id: id, name: name, diffs: diffs, manual: aiClauseManual(ids), verb: '识别',
      stillValid: stillValid
    });
    if (choice === 'cancel') return { n: 0, done: [], miss: [], skipped: [], cancelled: true };
    var useCtx = impCopyCtx(ctx);
    if (choice === 'keep') { useCtx.replace = false; useCtx.fillEmpty = true; }
    var res = applyClauseImport(id, txt, name, meta, useCtx);
    if (choice === 'keep') toast('已保留原值，只填入空格，请核对');
    return res;
  }
  async function applyAiTextGuarded(id, txt, fileName, meta, stillValid) {
    var name = (fileName || '文件') + '（模型）';
    var mm = meta || { kind: 'ai' };
    var res = await aiApplyTextScopeGuarded(id, txt, name, mm, '', stillValid);
    if (id === '7.2.7' && /额定容量|空载损耗|短路阻抗|设备类型|设备名称/.test(txt)) {
      var ra = await aiApplyTextScopeGuarded(id, txt, name, mm, 'aux', stillValid);
      if (ra && ra.n) { if (res && res.n) res.n += ra.n; else res = ra; }
    }
    return res;
  }
  async function impApplyGuardedAsync(id, text, name, meta, ctx, stillValid) {
    var diffs = impDryConflicts(id, text, name, meta, ctx);
    if (!diffs.length) return applyClauseImport(id, text, name, meta, ctx);
    var ids = recLinkIds(id);
    var choice = await impAskConflict({
      id: id, name: name, diffs: diffs, manual: aiClauseManual(ids), verb: '识别',
      stillValid: stillValid
    });
    if (choice === 'cancel') return { n: 0, done: [], miss: [], skipped: [], cancelled: true };
    var useCtx = impCopyCtx(ctx);
    if (choice === 'keep') { useCtx.replace = false; useCtx.fillEmpty = true; }
    var res = applyClauseImport(id, text, name, meta, useCtx);
    if (choice === 'keep') toast('已保留原值，只填入空格，请核对');
    return res;
  }
  /* 智能识别里的纯本地引擎（含模型补空规则）同样先对比，避免直接覆盖人工填写内容 */
  async function aiAutoLocalGuarded(text, name, meta, stillValid) {
    var hits = [], missAll = [];
    var dayReport = /天然采光|采光模拟|PKPM-Daylight|室内天然采光/.test(text);
    for (var i = 0; i < AI_RULES.length; i++) {
      var r = AI_RULES[i];
      if (dayReport && (r.id === '5.1.5' || r.id === '7.2.7')) continue;
      if (!r.re.test(text)) continue;
      if (typeof stillValid === 'function' && !stillValid()) break;
      var res = await impApplyGuardedAsync(r.id, text, name, meta, { quiet: true }, stillValid);
      if (res && res.n) hits.push(r.id + ' ' + res.n + ' 项');
      if (res && res.miss && res.miss.length) missAll.push(r.id + '：' + res.miss.join('、'));
      if (r.id === '7.2.7' && /额定容量|空载损耗|短路阻抗|设备类型|设备名称/.test(text)) {
        if (typeof stillValid === 'function' && !stillValid()) break;
        var ra = await impApplyGuardedAsync(r.id, text, name, meta, { quiet: true, scope: 'aux' }, stillValid);
        if (ra && ra.n) hits.push('7.2.7 下段 ' + ra.n + ' 项');
        if (ra && ra.miss && ra.miss.length) missAll.push('7.2.7 下段：' + ra.miss.join('、'));
      }
    }
    return { hits: hits, miss: missAll };
  }
  async function aiApplyModelItems(items, fileName, rawText, fileKey, meta, guardOpts) {
    var hits = [], total = 0;
    var stillValid = guardOpts && guardOpts.stillValid;
    var merged = aiMergeModelItems(items);
    for (var mi = 0; mi < merged.length; mi++) {
      var it = merged[mi];
      if (typeof stillValid === 'function' && !stillValid()) break;
      var id = it.clause;
      var res = null;
      if (it.texts.length && !it.rooms.length && !it.rows.length && !it.air.length && !it.impact && !it.blocks.length && !it.thermal && !it.tables.length && !it.hasFields) {
        res = await applyAiTextGuarded(id, it.texts.join('\n'), fileName, meta, stillValid);
        if (res && res.n) { total += res.n; hits.push(id + ' ' + res.n + ' 项'); }
        continue;
      }
      res = await aiDirectApplyGuarded(id, it, fileName, rawText, fileKey, meta, stillValid);
      if (res && res.cancelled) {
        aiLog('  ' + id + '：已取消覆盖，保留原值', 'muted');
        continue;
      }
      if (!res && it.texts.length) {            /* 该条没有结构化落表接口：按文字摘录走本地规则 */
        res = await applyAiTextGuarded(id, it.texts.join('\n'), fileName, meta, stillValid);
        if (res && res.n) { total += res.n; hits.push(id + ' ' + res.n + ' 项'); }
        continue;
      }
      if (res && res.n) {
        var allSkipped = res.done && res.done.length && res.done.every(function (d) { return /跳过/.test(d); });
        if (allSkipped) {
          aiLog('  ' + id + '：' + res.done.slice(0, 6).join('；') + (res.done.length > 6 ? ' 等' : ''), 'muted');
          continue;
        }
        total += aiCommitDirect(id, res, fileName + '（模型）');
        hits.push(id + ' ' + res.n + ' 项');
        if (res.done && res.done.length) aiLog('  ' + id + '：' + res.done.slice(0, 6).join('；') + (res.done.length > 6 ? ' 等' : ''), 'muted');
        if (res.kept) aiLog('  ' + id + '：已保留原值，只补充空格', 'muted');
      } else if (res && res.miss && res.miss.length) {
        aiLog('  ' + id + ' 没写入：' + res.miss.slice(0, 3).join('、'), 'muted');
      } else if (res && res.done && res.done.length) {
        aiLog('  ' + id + '：' + res.done.slice(0, 6).join('；') + (res.done.length > 6 ? ' 等' : ''), 'muted');
      }
    }
    return { n: total, hits: hits };
  }
  /* 同一文件里视觉识别和文字识别可能都会写数据：hits 要合并（同条文累计项数），
     不能后一步覆盖前一步，否则日志漏报、aiSupplementTouched 也会误判该条没写过 */
  function aiHitsMerge(a, b) {
    var out = [], idx = {};
    (a || []).concat(b || []).forEach(function (h) {
      var s = String(h == null ? '' : h).trim();
      if (!s) return;
      var m = s.match(/^(.+?)\s+(\d+)\s+项$/);
      if (m) {
        var k = m[1];
        if (idx[k] != null) {
          var pm = out[idx[k]].match(/^(.+?)\s+(\d+)\s+项$/);
          out[idx[k]] = k + ' ' + ((pm ? +pm[2] : 0) + (+m[2])) + ' 项';
        } else { idx[k] = out.length; out.push(s); }
      } else if (out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  /* 模型上下文有限时按行切块，保留少量重叠，避免一张表被硬截断 */
  function aiChunkText(text, max) {
    var s = String(text || ''), lines = s.split(/\r?\n/), out = [], cur = '';
    var over = Math.min(900, Math.floor(max / 8));
    lines.forEach(function (l) {
      if (l.length > max) {
        if (cur) { out.push(cur); cur = ''; }
        for (var i = 0; i < l.length; i += max) out.push(l.slice(i, i + max));
        return;
      }
      if (cur && cur.length + l.length + 1 > max) {
        out.push(cur);
        cur = cur.slice(-over);
        var p = cur.indexOf('\n');
        if (p >= 0) cur = cur.slice(p + 1); else cur = '';
      }
      cur += l + '\n';
    });
    if (cur.trim()) out.push(cur);
    return out.length ? out : [''];
  }


  /* 本地规则：按关键词判断这份文件该给哪条，命中才写，避免乱填 */
  var AI_RULES = [
    { id: '5.1.1', re: /甲醛|苯|甲苯|TVOC|挥发性有机物|污染物浓度/ },
    { id: '5.2.1', re: /PM2\.5|PM10|颗粒物|空气污染物|污染物浓度/ },
    { id: '5.1.4', re: /隔声量|构件隔声|隔声性能|撞击声|背景噪声|DnT|LnT/i },
    { id: '5.2.6', re: /背景噪声|室内噪声级|外部噪声源|建筑设备噪声|噪声计算分析|室内声环境分析/ },
    { id: '5.2.7', re: /隔声量|构件隔声|隔声性能|撞击声|背景噪声|DnT|LnT/i },
    { id: '5.1.5', re: /照度|照明|眩光|均匀度|功率密度|LPD|UGR/ },
    { id: '7.2.7', re: /照明功率密度|LPD|照度标准值|灯具效率|变压器|照明/ },
    { id: '5.1.6', re: /新风量|室内设计参数|空调设计参数|暖通设计|相对湿度/ },
    { id: '5.1.7', re: /自然通风.{0,30}(屋顶|屋面|东外墙|西外墙)|内表面最高温度|隔热性能/ },
    { id: '5.2.8', re: /采光|天然光|采光系数|采光照度|内区采光|地下空间.{0,20}采光/ },
    { id: '5.2.9', re: /热舒适|热湿环境|PMV|PPD|适应性热舒适/ },
    { id: '5.2.10', re: /开窗面积|开启面积|可开启|开地比|通风开口|自然通风效果|通风达标比例|达标面积|主要功能空间面积|换气次数/ },
    { id: '5.2.11', re: /可调节遮阳|活动外遮阳|遮阳设施|遮阳系数|卷帘|百叶/ },
    { id: '6.1.2', re: /公共交通|公交|地铁|轨道交通|接驳/ },
    { id: '6.2.1', re: /公共交通|公交|地铁|轨道交通|接驳/ },
    { id: '6.1.3', re: /停车位|停车场|充电桩|电动汽车|无障碍车位|充电设施/ },
    { id: '6.1.4', re: /自行车停车|非机动车停车|自行车位/ },
    { id: '6.2.3', re: /公共服务|幼儿园|中小学校|医院|社区卫生|商业服务|文化体育|菜市场/ },
    { id: '6.2.4', re: /城市公园|城市广场|开敞空间|运动场地|公共绿地/ },
    { id: '7.1.1', re: /体形系数|窗墙面积比|窗墙比|建筑朝向|围护结构.{0,12}热工|热工性能指标/ },
    { id: '7.1.2', re: /冷水机组|多联机|冷热源|空气源热泵|SCOP|锅炉|能效等级/ },
    { id: '7.1.6', re: /电梯|自动扶梯|群控|变频调速|能量反馈/ },
    { id: '7.2.4', re: /传热系数|太阳得热系数|SHGC|热工性能|保温/ },
    { id: '7.2.6', re: /风机|水泵|输配|末端|全压效率|输送能效比|耗电输热比/ },
    { id: '7.2.8', re: /能耗计算书|建筑能耗|节能率|单位面积.{0,8}能耗/ },
    { id: '9.2.1', re: /供暖空调.{0,16}能耗|采暖空调电耗|空调照明系统节能率|用能类别.{0,20}参照建筑|9\.2\.1.{0,20}(?:能耗|节能率)/ },
    { id: '7.2.10', re: /卫生器具|用水器具|水效等级|用水效率等级|坐便器|蹲便器|大便器|小便器|小便斗|水嘴|水龙头|淋浴器|淋浴花洒|花洒|冲洗阀/ },
    { id: '8.2.2', re: /年径流总量控制率|雨水径流|海绵城市|设计控制雨量|调蓄/ },
    { id: '8.1.4', re: /海绵城市|绿色雨水基础设施|雨水花园|下凹式绿地|下沉式绿地|下沉绿地|雨水塘|雨水湿地|植被浅沟|植草沟/ },
    { id: '8.2.5', re: /海绵城市|绿色雨水基础设施|雨水花园|下凹式绿地|下沉式绿地|下沉绿地|透水铺装|透水砖|透水混凝土|植草砖/ }
  ];
  /* 智能识别面板里展示的条文清单：按章分组，跟着 IMP_RULES 自动变化 */
  function aiClauseList() {
    var byCh = {};
    Object.keys(IMP_RULES).forEach(function (id) {
      var ch = String(id).split('.')[0];
      (byCh[ch] = byCh[ch] || []).push(id);
    });
    return Object.keys(byCh).sort().map(function (ch) {
      return ch + ' 章 ' + byCh[ch].sort().join('、');
    }).join('；');
  }
  /* D 组「原文摘录」：这 6 条不在 AI_FORM_IDS 里（没有结构化落表字段），模型把相关原文摘录成 texts，
     软件再用本地规则解析落表。条号 + 条文要求（title）+ 需要识别什么，三者一起随提示词发给模型。
     注意：AI_FORM_IDS 里的条文不要写进这里，否则会被 prompt 过滤成死条目。 */
  var AI_SPEC = {
    '5.2.1': '各房间类型（卧室、起居室、办公室、会议室等）的氨、甲醛、苯、TVOC、氡浓度检测值及对应限值；室内 PM2.5、PM10 年均浓度与是否超标',
    '5.2.6': '室内背景噪声计算分析报告中的以下原文：建筑物外部噪声源、建筑物内部建筑设备噪声源传播至主要功能房间的室内噪声级（dB(A)）及对应 GB 55016-2021 限值；相对限值是否低 3 dB 及以上的判断结论；第 1 款（建筑物外部噪声源）和第 2 款（建筑物内部建筑设备噪声源）各得几分（0~4 分），请保留“第1款……得X分”“第2款……得X分”这类原句',
    '5.2.7': '建筑类别、构件或房间名称（外墙、外窗、楼板、分户墙等）、评价指标（空气声隔声、撞击声隔声等）、项目情况（设计或实测值、限值）',
    '5.2.11': '有阳光直射的外窗和幕墙透明部分总面积；其中有可控遮阳调节措施的面积与比例；按编号、朝向、尺寸、数量列出的各遮阳构件可控遮阳面积及比例',
    '7.1.6': '垂直电梯与自动扶梯的设备类型及型号、台数、节能性能、节能控制措施（群控、变频调速、能量反馈、变频感应启动）',
    '7.2.7': '是否采用节能型电气设备及节能控制措施；各房间或场所的设计照度值与照明功率密度；变压器额定容量、损耗、短路阻抗；水泵、风机等设备的设备类型、效率、依据标准名称编号、是否满足要求',
    '8.2.2': '项目雨水目标年径流总量控制率、对应的设计控制降雨量（日值）、汇水总面积、目标控制外排量；各汇水区域类型、面积、目标控制雨量、径流系数、可实现控制外排量；调蓄回用设施类型、规模、可实现控制外排量；总计可实现控制外排量，以及按可实现控制外排量反算的实际达到控制率（用于按 55%、70% 档打分）'
  };
  function aiSpecText(ids) {
    if (Array.isArray(ids) && !ids.length) return '';
    var list = (ids && ids.length) ? Object.keys(AI_SPEC).filter(function (id) { return ids.indexOf(id) >= 0; }) : [];
    if (!list.length && !(Array.isArray(ids))) list = Object.keys(AI_SPEC);
    return list.map(function (id) {
      var c = BY[id] || {};
      var t = String(c.title || "").replace(/\s+/g, " ").replace(/。$/, "");
      return id + " " + t + "：需识别 " + AI_SPEC[id];
    }).join("\n");
  }
  function aiGuess(text) {
    return AI_RULES.filter(function (r) { return r.re.test(text); }).map(function (r) { return r.id; });
  }
  function aiAutoLocal(text, name, meta, skip, opts) {
    var hits = [], missAll = [];
    var fillDone = !!(opts && opts.fillDone);
    var only = (opts && Array.isArray(opts.only)) ? opts.only : null;
    /* 这些条文模型填过以后不再让本地补：表格有 Ⅰ/Ⅱ/Ⅲ 列或多张表，本地规则按固定列/固定表写，容易串列或重复加表 */
    var noFill = { '6.1.2': 1, '6.2.1': 1, '7.1.1': 1, '7.2.4': 1, '7.2.8': 1, '5.2.10': 1, '5.2.11': 1 };
    var dayReport = /天然采光|采光模拟|PKPM-Daylight|室内天然采光/.test(text);
    /* 6.1.2 与 6.2.1 是同一份佐证材料，模型写了 6.2.1 时本地两条都别再跑，免得把模型填的值冲掉 */
    var skipPbPair = !!(skip && skip['6.2.1']);
    AI_RULES.forEach(function (r) {
      /* 模型模式只补模型已经碰过的条文；不再拿一份文件去套全部 25 条，
         否则节能计算书里的“房间/面积/传热”等词会把 5.1.5、6.2.3 等无关条文一起填脏。 */
      if (only && only.indexOf(r.id) < 0) return;
      var doneByModel = !!(skip && skip[r.id]);
      if (doneByModel && (!fillDone || noFill[r.id])) return;   /* 模型已经写过的条文，按需只补空格 */
      if (skipPbPair && (r.id === '6.1.2' || r.id === '6.2.1')) return;
      if (dayReport && (r.id === '5.1.5' || r.id === '7.2.7')) return;   /* 采光报告的“照度”不是照明功率密度表 */
      if (!r.re.test(text)) return;
      var res = applyClauseImport(r.id, text, name, meta, { quiet: true, fillEmpty: doneByModel });
      if (res && res.n) hits.push(r.id + ' ' + res.n + ' 项');
      if (res && res.miss && res.miss.length) missAll.push(r.id + '：' + res.miss.join('、'));
      /* 7.2.7 上段（照明）与下段（变压器/水泵风机）是两套规则：含设备表时再跑一遍 aux */
      if (r.id === '7.2.7' && /额定容量|空载损耗|短路阻抗|设备类型|设备名称/.test(text)) {
        var ra = applyClauseImport(r.id, text, name, meta, { quiet: true, scope: 'aux', fillEmpty: doneByModel });
        if (ra && ra.n) hits.push('7.2.7 下段 ' + ra.n + ' 项');
        if (ra && ra.miss && ra.miss.length) missAll.push('7.2.7 下段：' + ra.miss.join('、'));
      }
    });
    return { hits: hits, miss: missAll };
  }
  /* 模型写成功的条文清单；"7.2.7 下段" 不算写全，留本地把上段照明也跑一遍 */
  function aiDoneMap(hits) {
    var m = {};
    (hits || []).forEach(function (h) {
      var s = String(h || '');
      if (s.indexOf('下段') >= 0) return;
      var id = s.split(/\s+/)[0];
      if (id) m[id] = 1;
    });
    return m;
  }
  /* 模型只覆盖一部分时，只对模型已经碰过的条文用本地规则补空格；
   模型一条都没写时不跑全量本地规则，避免一份普通文件因为通用词误填到别的条文。 */
  function aiSupplementTouched(f, meta, hits) {
    var done = aiDoneMap(hits);
    var only = Object.keys(done);
    if (!only.length) return hits;
    var rest = aiAutoLocal(f.text, f.name, meta, done, { fillDone: true, only: only });
    if (rest.hits.length) {
      aiLog('  模型已碰条文里漏掉的字段用本地规则补：' + rest.hits.join('、'), 'muted');
      return aiHitsMerge(hits, rest.hits);
    }
    return hits;
  }

  /* 小模型上下文有限：按行切块并保留少量重叠，模型可以看完整表格，不再只喂关键词行 */
  /* 图片直读只对支持视觉的模型开放，按模型名粗判（deepseek-flash、*-vl、gpt-4o、glm-4v、gemini 等） */
  function aiVisionOK(model) {
    return /flash|vision|\bvl\b|4o|omni|glm-?4v|gemini|claude|qwen.*vl/i.test(String(model || ''));
  }
  function aiModelChars(model) {
    var m = String(model || '').toLowerCase();
    if (/8k|7b|8b|flash/.test(m)) return 1200;   /* 提示词固定约 6000 字，小上下文模型只给最小文本量 */
    if (/32k|30b/.test(m)) return 10000;
    return 24000;
  }
  function aiExcerpt(text, max) {
    var lines = String(text || '').split(/\r?\n/), out = [], used = 0;
    var kw = /隔声|构件|撞击声|噪声|DnT|LnT|照度|照明|眩光|均匀度|功率密度|LPD|UGR|新风量|室内设计参数|空调设计参数|相对湿度|人员密度|甲醛|苯|甲苯|TVOC|挥发性有机物|房间名称|房间类型|夏季|冬季|海绵城市|绿色雨水基础设施|雨水花园|下沉绿地|下凹式绿地|透水铺装|透水砖|绿地面积|雨水塘|供暖空调|采暖空调|供冷合计|供暖合计|风机合计|采暖空调电耗|设计建筑|参照建筑|耗冷量|耗热量|kWh\/|节能率/;
    var row = /^([\u4e00-\u9fa5A-Za-z·（）()]{2,12})\s{2,}\d{2,3}\s{2,}\d{2,3}\s{2,}\d/;
    for (var i = 0; i < lines.length && used < max; i++) {
      var l = lines[i];
      if (!kw.test(l) && !row.test(l)) continue;
      if (used + l.length + 1 > max) continue;
      out.push(l); used += l.length + 1;
    }
    if (out.length < 4 || used < max * 0.15) return String(text || '').slice(0, max);
    return out.join('\n').slice(0, max);
  }
  /* 提示词路由：先用本地关键词找出这段文字最可能涉及的条文，只把对应字段规格发过去。
     命中太少时退回全文清单，避免关键词漏检把整条识别挡掉。 */
  function aiPromptFocus(text, hint) {
    var ids = aiGuess(String(text || ''));
    if (ids.length < 2 && hint && hint.length) ids = hint.slice();
    ids = ids.filter(function (id, i) { return AI_ALLOWED[id] && ids.indexOf(id) === i; });
    return ids.length >= 2 ? ids : [];
  }
  /* PDF 正文带「第 N 页」标记；视觉选页和单页提示词都要按页取文字。 */
  function aiPdfPageTexts(text) {
    var map = {};
    var re = /(?:^|\n)第\s*(\d+)\s*页\s*\n/g;
    var m, last = null;
    while ((m = re.exec(String(text || '')))) {
      if (last) map[last.n] = String(text).slice(last.i, m.index);
      last = { n: +m[1], i: re.lastIndex };
    }
    if (last) map[last.n] = String(text).slice(last.i);
    return map;
  }
  /* 扫描页不只送前几页：按 OCR 文字里的表名/关键词和数字密度打分，取最相关的页。 */
  function aiPickVisionPages(f, max) {
    var pages = ((f && f.ocrPages) || []).slice();
    if (pages.length <= max) return pages;
    var map = aiPdfPageTexts(f && f.text);
    var kw = /室内设计参数|空调设计参数|照明|照度|功率密度|停车|充电桩|节能率|能耗|隔声|撞击声|采光|通风|新风|水质|绿地|人均|面积|比例|得分|标准限值|设计值|房间|构件|设备/i;
    var scored = pages.map(function (p) {
      var t = String(map[p] || '');
      var k = (t.match(kw) || []).length;
      var nums = (t.match(/\d+(?:\.\d+)?/g) || []).length;
      var score = k * 4 + Math.min(8, nums / 8);
      if (t.replace(/\s/g, '').length < 20) score -= 3;
      return { p: p, s: score };
    });
    scored.sort(function (a, b) { return b.s - a.s || a.p - b.p; });
    return scored.slice(0, max).map(function (x) { return x.p; }).sort(function (a, b) { return a - b; });
  }
  function aiPrompt(text, name, model, hint, part, focus) {
    var allIds = Object.keys(AI_ALLOWED);
    var focusIds = (focus && focus.length >= 2) ? focus.filter(function (id) { return !!AI_ALLOWED[id]; }) : [];
    focusIds = focusIds.filter(function (id, i) { return focusIds.indexOf(id) === i; });
    if (!focusIds.length || focusIds.length >= allIds.length) focusIds = allIds.slice();
    var hs = (hint && hint.length) ? hint.join('、') : '无';
    var partInfo = part && part.n ? ('本次是文件的第 ' + part.i + '/' + part.n + ' 段，只处理本段文字。\n') : '';
    var focused = focusIds.length < allIds.length;
    var specIds = Object.keys(AI_SPEC).filter(function (id) { return focusIds.indexOf(id) >= 0 && AI_FORM_IDS.indexOf(id) < 0; });
    var formIds = AI_FORM_IDS.filter(function (id) { return focusIds.indexOf(id) >= 0; });
    var focusLine = focused ? ('本次关键词命中的重点条文：' + focusIds.join('、') + '；优先按这些条文的字段整理，如果文字明显属于清单内其他条，可按原文摘录，但不要编造字段。\n') : '';
    return '【身份】你是“绿色建筑自评估报告”软件（GB/T 50378-2019 2024 年版，预评价）内置的识别接口，由软件自动调用；软件已经把用户上传文件的文字抽好交给你，你不需要也不应该索要文件、提问或要求补充信息。\n' +
      '【任务】读懂这段文字，判断它涉及下面 ' + allIds.length + ' 条中的哪些条文，把能填进报告的数据按报告自己的标签/表头整理，或把相关原文逐条摘录，最后只输出一个 JSON，软件会直接写进对应表格。\n' +
      '【只能识别这 ' + allIds.length + ' 条，条号照抄】' + allIds.join('、') + '；其他条号一律不输出。\n' +
      '【文字来源】软件从 Word/PDF/Excel/图片/DWG 抽出的纯文字，可能有 OCR 错字、表格错行，也可能只是原文的一段；按列名和语义归位，被截断的部分不要补全，看不到就省略。\n' +
      '【输出被程序直接解析】只允许一个 JSON 对象；多余解释、前后缀或第二个 JSON 都会让整份识别失败。没有可填数据时输出 {"items":[]}，这是正常结果。\n' +
      '文件名：' + (name || '未命名') + '；关键词初判：' + hs + '（只作提示，仍以文字实际内容为准）。' + partInfo + focusLine +
      '【输出格式】严格按这个形状输出，不要解释、不要 Markdown、不要代码块：\n' +
      '{"items":[{"clause":"5.1.6","rooms":[{"name":"教室","density":0.6,"summerT":26,"summerRH":60,"winterT":20,"winterRH":30,"freshAir":24}]}]}\n' +
      '通用规则：数值用数字，不要带单位；文件里确实没有的字段就省略，不要写“-”“--”“/”或猜测；不同表格列顺序不同时按列名/语义归位；' +
      '不要从设备表（风机型号、功率、风量 L=…）、图例、目录、审图意见里编造房间参数；宁缺勿编。\n' +
      '安全限制：只能输出 JSON 数据；禁止输出代码、脚本、命令、网址或任何操作指令，禁止要求修改程序、设置或文件，禁止访问网络。\n' +
      '【四种填法，按条文选一种】A 固定字段（7 条）；B 表头直填（5.2.10）；C 报告标签直填（' + formIds.length + ' 条）；D 原文摘录（' + specIds.length + ' 条）。同一段可以命中多条，每个 clause 最多一条：\n' +
      '1) 5.1.6 暖通：rooms[]，字段 name、density（人员密度）、summerT（夏季温度）、summerRH（夏季相对湿度）、winterT（冬季温度）、winterRH（冬季相对湿度）、freshAir（新风量）。' +
      '只取“室内空调设计参数/室内设计参数”表里的房间；风速、噪声不是 5.1.6 的列，不要输出。示例：' +
      '{"clause":"5.1.6","rooms":[{"name":"教室","density":0.6,"summerT":26,"summerRH":60,"winterT":20,"winterRH":30,"freshAir":24}]}\n' +
      '2) 5.1.5 照明：rooms[]，字段 name、E（照度设计值）、Es（照度标准值）、LPD（LPD 实际值）、LPDt（LPD 目标值）、UGR、U0（照度均匀度）、Ra（显色指数）。' +
      '只取“照明数量质量设计说明表/照度表”里的房间，不要灯具型号表。示例：' +
      '{"clause":"5.1.5","rooms":[{"name":"教室","E":300,"Es":300,"LPD":8.5,"LPDt":8.0,"UGR":19,"U0":0.6,"Ra":80}]}\n' +
      '3) 5.1.4 声环境：air[] 字段 name（只写外墙/隔墙/窗/门/楼板）、value（空气声隔声量）、limit（低限标准限值）；' +
      'impact 字段 value/limit（楼板撞击声）；noGw 布尔（报告写“隔墙未涉及/无需评价”时为 true）；noise 字段 exterior/equipment（5.2.6 两款得分，0~4 的整数）。示例：' +
      '{"clause":"5.1.4","air":[{"name":"外墙","value":46,"limit":45},{"name":"窗","value":28,"limit":25}],"impact":{"value":69,"limit":75},"noise":{"exterior":4,"equipment":4}}\n' +
      '4) 5.1.1 室内污染物：rooms[]，字段 name、ammonia（氨）、formaldehyde（甲醛）、benzene（苯）、tvoc（TVOC）、radon（氡）；没有的项省略。示例：' +
      '{"clause":"5.1.1","rooms":[{"name":"卧室1","ammonia":0.10,"formaldehyde":0.05,"benzene":0.01,"tvoc":0.30,"radon":80}]}\n' +
      '5) 5.1.7 自然通风屋顶/东西外墙内表面最高温度：rows[]，字段 position（只写屋顶/东外墙/西外墙）、condition（自然通风房间/空调房间）、maxTemp（内表面最高温度）、limit（标准限值）、pass（是否符合，true/false）。示例：' +
      '{"clause":"5.1.7","rows":[{"position":"屋顶","condition":"自然通风房间","maxTemp":35.8,"limit":36.0,"pass":true}]}\n' +
      '6) 5.2.8 天然光/采光统计：blocks[]，字段 kind（只写 residential、public_inner、public_basement、public_main）、area（达标面积，㎡）、total（该块总面积，㎡）、ratio（达标比例，%）。' +
      'residential 指住宅 300lx/8h 统计；public_inner 指公建内区采光系数满足面积；public_basement 指地下空间平均采光系数≥0.5% 面积；public_main 指公建主要功能空间采光要求≥4h/d 面积。' +
      '报告里没有的块就省略，不要猜。示例：' +
      '{"clause":"5.2.8","blocks":[{"kind":"residential","area":800,"total":1000,"ratio":80},{"kind":"public_basement","area":120,"total":800,"ratio":15}]}\n' +
      '7) 5.2.9 室内热湿环境：thermal 对象，字段 natural{total（自然通风总运行小时）、ratio（时间比例，%）、score（该款得分）}、' +
      'artificial{area（房间总面积，㎡）、areaII（达到Ⅱ级面积，㎡）、ratio（面积比例，%）、score（该款得分），runtime（供暖空调运行小时）}、mixedScore（报告明确给出“混合工况/加权平均”结论时，填该结论得分；报告没有混合工况结论就不要填，不要自己按两工况推算）。' +
      '两工况都有、但报告没有混合工况结论时，只填 natural 和 artificial，不要填 mixedScore；没有的字段省略。示例：' +
      '{"clause":"5.2.9","thermal":{"natural":{"total":2904,"ratio":75.47,"score":6},"artificial":{"area":685.25,"areaII":685.25,"ratio":100,"score":8}}}\n' +
      '8) 5.2.10 通风：直接按表头填行，不要只摘原文。两张表——' +
      '住宅：房间类型 | 房间面积（㎡） | 通风开口面积（㎡） | 通风开口面积与房间地板面积比 | 是否符合要求；' +
      '公建：分析区域 | 主要功能空间面积（㎡） | 达标面积（㎡） | 通风达标比例（%）。' +
      '用 tables 输出，side 写“住宅”或“公建”，rows 的键名照抄表头；文件里没有的列省略。' +
      '文字来自 OCR，明显错字按语义改（如“幼丿L园”写成“幼儿园”），但数字只能用文件里出现的，不许补。示例：' +
      '{"clause":"5.2.10","tables":[{"side":"公建","rows":[{"分析区域":"幼儿园","主要功能空间面积（㎡）":994.35,"达标面积（㎡）":994.35,"通风达标比例（%）":100}]}]}\n' +
      '9) C 报告标签直填：' + (formIds.length ? formIds.join('、') : '本段没有命中表单类条文') + '。' +
      '报告里长什么样就照什么样填：fields 写 {报告标签: 值}，tables 的 rows 键名照抄表头；标签和表头都照抄下面清单，不要换成你自己的叫法，也不要套固定字段。' +
      '是/否写“是”或“否”，数量只写数字；表里原有的行按第一列名称对上，只补空格，不要重复加行。' +
      '7.1.1 / 7.2.4 的热工表一行拆成三条：{"热工参数":"外窗（包括透明幕墙）传热系数K 东","类型":"Ⅰ","参评建筑":2.1,"参照建筑":2.3}；' +
      '“类型”只在报告明确写了建筑类型Ⅰ/Ⅱ/Ⅲ时照写；没写就省略“类型”，由软件按空列顺序放，不要把朝向填进类型；朝向写在“热工参数”里（东/南/西/北），文件没给的数值不要编，也不要输出“/”占位行。' +
      '7.1.1 / 7.2.4 的热工表如果文件里有多栋楼，也一栋楼一张表（tables 多个元素），每张表加 "building":"1栋"；同一张表里不要把两栋楼混在一起。' +
      '7.2.4 的负荷表也是一栋楼一张表：多栋楼就返回多个 tables，每张表加 "building":"1栋"；热工表和负荷表可以放在不同的 table 元素里。' +
      '7.2.8 报告里有几栋楼就必须返回几张表（tables 里多个元素，每张表 4 行），禁止把多栋楼并成一张；每张表加 "building":"1栋" 这样的楼栋名。' +
      '7.2.10 卫生器具统计表按表头列名输出 rows：用水器具名称、用水器具数量、节水器具参数及特点、节水器具数量、水效等级；水效等级只写“1级”“2级”或“3级”，数量写数字，同一器具不同等级分多行写；原文没写节水器具数量的可省略，由软件按等级补；没列器具的模板空行不要输出。' +
      '7.2.10 的选择题：土建工程与装修工程一体化设计项目（是/否）；主要器具类型有（数组，从 龙头/大便器/小便器/淋浴器/其他 中选）；采用节水器具（是/否）；对土建工程与装修工程非一体化设计项目是否有确保业主采用节水器具的措施、方案或约定（是/否），有则填写简要说明。' +
      '8.1.4 / 8.2.5 海绵城市：fields 按报告标签填，如“是否大于10hm²”（写“是”或“否”）、“有调蓄雨水功能的绿地和水体面积之和”“场地绿地面积”“比例（%）”“透水铺装面积之和”“硬质铺装地面面积”“比例（%）”，数值只写数字；tables 的 rows 每行 {"绿色雨水基础设施类型":"雨水花园","面积（m2）":652.10} 或 {"透水铺装类型":"透水地砖","面积（m2）":2214.84}，类型名只用清单里给的名字（植草沟归植被浅沟，下沉/下凹绿地归下凹式绿地，透水砖归透水地砖），按第二列类型名对行，不要输出序号、合计、场地绿地面积、硬质铺装总面积、占比行；有完整汇总表的优先填汇总表；不要把面源污染去除率表里的“汇水面积 / 调蓄容积 / 去除率”当设施面积；屋面 / 道路衔接说明、地下室顶板说明不用填，第 2、3 款不要猜分。' +
      '9.2.1 供暖空调能耗：只取供暖空调部分（供暖、供冷、风机、总能耗），不要把照明电耗、单位面积全年总能耗、7.2.4 的围护/负荷数据填进来；BESI 明细表“设计建筑 参照建筑 节能率”要把设计建筑填“实际建筑”、参照建筑填“参照建筑（限值）”，7.2.8 表“约束值 实际值”照列对应；数值照抄原文不要自己换算，表对象带 "源单位":"kWh" 或 "kWh/(㎡·a)"（每平米值就写后者）；报告明确写本次参评建筑面积才在表对象写 "参评面积":数值（㎡），不要拿总建筑面积；降幅没写明就按（参照-实际）/参照×100 算；没有的项省略。' +
      '别把 7.2.4 的负荷计算书当成 7.2.8：只出现“全年采暖负荷/全年空调负荷/全年总负荷/负荷降低幅度”的，归 7.2.4 负荷表；只有出现“供暖空调系统能耗/照明系统能耗/单位面积全年总能耗（kWh/(m2·a)）/节能率”的，才归 7.2.8。' +
      '表单标签清单：\n' + aiFormSpecText(formIds) + '\n' +
      '示例：{"clause":"6.2.3","fields":{"场地出入口到达幼儿园的步行距离":260,"场地周边500m范围内具有商业服务设施的种类":5},"tables":[{"rows":[{"功能或类型":"会议设施","数量":2,"作用":"共享会议","共享对象":"周边社区"}]}]}\n' +
      '10) D 原文摘录：以下 ' + specIds.length + ' 条没有固定字段，用 texts 数组摘录原文。先抄原文的小节标题或表格名称（原文没有的标题不要编），表格数据整行照抄、一行一条、不要拆行、不要自己加列名或重排列序，只留与条文相关的行；数字、单位、标点照抄，不要改写、不要总结、不要推断。\n' +
  aiSpecText(specIds) + '\n' +
  '同一段文字可以返回多个 items；与这 ' + allIds.length + ' 条都不沾边时输出 {"items":[]}（正常结果，不要勉强凑数）。\n' +
      '文件文字如下：\n<<<\n' + String(text || '') + '\n>>>';
  }
  function aiParseJson(s) {
    var t = String(s || '').replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '').trim();
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('模型返回的内容不是 JSON');
    return JSON.parse(t.slice(a, b + 1));
  }
  function aiCancelRead() {
    aiCancelRequested = true;
    var id = aiReadJob;
    if (aiReadStage !== 'read' || !(window.GBApi && window.GBApi.cancelReadDocs)) {
      aiLog('已取消：当前阶段结束后停止（模型请求无法中途打断，已发出的请求会等返回）', 'muted');
      return;
    }
    if (window.GBApi && window.GBApi.cancelReadDocs) {
      window.GBApi.cancelReadDocs(id || '').then(function (r) {
        aiLog(r && r.ok ? '已发送取消请求，当前文件处理完就停…' : ('取消失败：' + ((r && r.error) || '没有正在读取的任务')), r && r.ok ? 'muted' : 'err');
      }).catch(function (e) { aiLog('取消失败：' + ((e && e.message) || e), 'err'); });
    } else {
      aiLog('已取消：当前阶段结束后停止（模型请求无法中途打断，已发出的请求会等返回）', 'muted');
    }
  }
  async function aiRun() {
    var c = aiReadFields();
    if (c.engine !== 'local' && (!c.base || !c.model)) { toast('先填 API 地址和模型名称'); return; }
    if (c.vision && !aiVisionOK(c.model)) {
      toast('当前模型不支持读图，已按文字识别；要读图请把模型换成 deepseek-flash 这类视觉模型');
      aiLog('当前模型「' + c.model + '」不支持图片输入，本次仍按文字识别', 'err');
    }
    aiCfgSave(c);
    var files;
    try {
      if (window.GBApi && window.GBApi.pickDocs) {
        var p = await window.GBApi.pickDocs();
        if (!p || !p.ok || !p.paths || !p.paths.length) return;
        files = p.paths;
      } else { toast('请在桌面程序里使用'); return; }
    } catch (e) { toast('打开文件失败：' + (e.message || e)); return; }
    return aiProcessFiles(files, c);
  }
  /* 单段调用模型：输出被截断（JSON 不完整）时把这一段对半切开重试一次，
     仍失败只丢弃这一段，不把整份文件的识别结果一起废掉 */
  async function aiExtractChunk(c, text, name, hint, part, depth, chat) {
    var send = chat || window.GBApi.aiChat;
    var focus = aiPromptFocus(text, hint);
    var q = await send({
      cfg: c, timeoutMs: 180000,
      messages: [
        { role: 'system', content: '你是数据抽取器，可以把图纸和报告文字整理成 JSON 数据；禁止执行任何操作，禁止输出代码、脚本、命令，禁止修改程序、设置或文件。' },
        { role: 'user', content: aiPrompt(text, name, c.model, hint, part, focus) }
      ]
    });
    if (!q || !q.ok) throw new Error((q && q.error) || '调用失败');
    try {
      var obj = aiParseJson(q.content);
      return (obj && Array.isArray(obj.items)) ? obj.items : [];
    } catch (pe) {
      var outS = String(q.content || '');
      var truncated = !/\}\s*$/.test(outS);
      if ((depth || 0) < 1 && text.length > 600) {
        aiLog('  输出不完整（' + (truncated ? '疑似被截断' : '不是 JSON') + '），把本段对半切开重试一次', 'muted');
        var mid = Math.ceil(text.length / 2);
        var cut = text.lastIndexOf('\n', mid);
        if (cut < 200) cut = mid;
        var a1 = await aiExtractChunk(c, text.slice(0, cut), name, hint, part, 1, chat);
        var a2 = await aiExtractChunk(c, text.slice(cut), name, hint, part, 1, chat);
        return a1.concat(a2);
      }
      aiLog('  模型返回的不是 JSON：' + outS.slice(0, 180), 'err');
      throw pe;
    }
  }
  function aiSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /* 分段请求遇到 429/超时/网络抖动时退避重试；401/400 这类配置错误重试也没用，但最多两次就停 */
  async function aiExtractChunkRetry(c, text, name, hint, part, depth, chat) {
    var last = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      try { return await aiExtractChunk(c, text, name, hint, part, depth, chat); }
      catch (e) {
        last = e;
        var msg = String((e && e.message) || e);
        var retryable = /429|5\d\d|timeout|超时|ECONN|socket|network|fetch failed|aborted/i.test(msg);
        if (!retryable || attempt >= 2) break;
        aiLog('  本段失败（' + msg.slice(0, 80) + '），' + (attempt + 1) + '/2 次退避重试…', 'muted');
        await aiSleep(1200 * (attempt + 1) + Math.floor(Math.random() * 500));
      }
    }
    throw last;
  }
  /* 视觉模式：把原图直接给模型，跳过 OCR 文字。只发图片，不发本地路径或其他文件 */
  async function aiExtractVision(c, dataUrl, name, part, hint) {
    var h = hint || [];
    var focus = aiPromptFocus('', h);
    var q = await window.GBApi.aiChat({
      cfg: c, timeoutMs: 240000,
      messages: [
        { role: 'system', content: '你是数据抽取器，看图并输出 JSON；禁止执行任何操作，禁止输出代码、脚本、命令，禁止修改程序、设置或文件。' },
        {
          role: 'user', content: [
            { type: 'image_url', image_url: { url: dataUrl } },
            { type: 'text', text: aiPrompt('（本次没有抽取文字，数据全部来自附图，请直接读图；图里的表格按表头对位，看不清的字段省略）', name, c.model, h, part, focus) }
          ]
        }
      ]
    });
    if (!q || !q.ok) throw new Error((q && q.error) || '调用失败');
    var obj = aiParseJson(q.content);
    return (obj && Array.isArray(obj.items)) ? obj.items : [];
  }
  async function aiExtractVisionRetry(c, dataUrl, name, part, hint) {
    var last = null;
    for (var attempt = 0; attempt < 3; attempt++) {
      try { return await aiExtractVision(c, dataUrl, name, part, hint); }
      catch (e) {
        last = e;
        var msg = String((e && e.message) || e);
        var retryable = /429|5\d\d|timeout|超时|ECONN|socket|network|fetch failed|aborted/i.test(msg);
        if (!retryable || attempt >= 2) break;
        aiLog('  图片识别失败（' + msg.slice(0, 80) + '），' + (attempt + 1) + '/2 次退避重试…', 'muted');
        await aiSleep(1200 * (attempt + 1) + Math.floor(Math.random() * 500));
      }
    }
    throw last;
  }
  async function aiProcessFiles(files, c) {
    /* 异步识别期间可能切标签：记住开始时的文档对象，结果只写回它 */
    var myDoc = DOCS[ACTIVE] || null;
    var sameDoc = function () { return (DOCS[ACTIVE] || null) === myDoc; };
    var btn = document.getElementById('aiRun');
    var cancelBtn = document.getElementById('aiCancel');
    if (btn) btn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = false;
    aiCancelRequested = false;
    aiReadJob = '';
    aiReadStage = 'read';
    aiLog('开始读取 ' + files.length + ' 个文件…', 'muted');
    var progOff = null;
    try {
      if (window.GBApi && window.GBApi.onReadProgress) {
        progOff = window.GBApi.onReadProgress(function (p) {
          if (!p) return;
          if (p.id) aiReadJob = p.id;
          if (p.phase === 'start') aiLog('读取 ' + (p.index + 1) + '/' + p.total + '：' + p.name + (p.warning ? ' ⚠ ' + p.warning : '') + '…', p.warning ? 'err' : 'muted');
          else if (p.phase === 'pdf') aiLog('  PDF 已读 ' + p.page + '/' + p.total + ' 页…', 'muted');
          else if (p.phase === 'ocr') aiLog('  OCR 已处理 ' + p.done + '/' + p.total + ' 页…', 'muted');
          else if (p.phase === 'done' && p.cached) aiLog('  ↺ 本地抽取缓存命中，跳过重复解析', 'muted');
        });
      }
      var readOpts = aiReadOpts(c);
      var rd = await window.GBApi.readDocs(files, readOpts);
      aiReadJob = '';
      aiReadStage = 'model';
      if (progOff) { try { progOff(); } catch (e) { } progOff = null; }
      if (aiCancelRequested || (rd && rd.canceled)) {
        aiLog('已取消识别：已处理的文件保留，未处理的文件没有读取', 'err');
        toast('已取消识别');
        return;
      }
      if (!sameDoc()) { aiLog('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别', 'err'); toast('已切换标签，本次识别结果丢弃'); return; }
      var list = (rd && rd.files) || [];
      var total = 0, seenFiles = {};
      for (var i = 0; i < list.length; i++) {
        if (aiCancelRequested) { aiLog('已取消识别：已处理的文件保留，未处理的文件没有继续', 'err'); break; }
        var f = list[i];
        if (!f || !f.ok) { aiLog('× ' + ((f && f.name) || '文件') + '：' + ((f && f.error) || '读取失败'), 'err'); continue; }
        aiLog('· ' + f.name + '（' + (f.kind || f.ext || '') + '，' + String(f.text || '').length + ' 字）');
        if (f.cached) aiLog('  ↺ 本地抽取缓存命中，跳过重复解析', 'muted');
        if (f.warnings && f.warnings.length) f.warnings.forEach(function (w) { aiLog('  ⚠ ' + w, 'err'); });
        if (f.kind === 'pdf-ocr') aiLog('  扫描版 PDF：本机已渲染成图片并逐页 OCR，数字、小数点和小字请重点核对', 'muted');
        if (f.kind === 'pdf-mixed') {
          var pgs = f.ocrPages || [];
          aiLog('  混合 PDF：电子页用文字层，扫描页单独 OCR（' + pgs.slice(0, 20).join('、') + (pgs.length > 20 ? ' 等 ' + pgs.length + ' 页' : '') + '）', 'muted');
        }
        if (f.ocrCapped) {
          var needN = (f.ocrNeed && f.ocrNeed.length) || 0;
          var doneN = (f.ocrPages && f.ocrPages.length) || 0;
          aiLog('  ⚠ 需要 OCR 的扫描页共 ' + needN + ' 页，本次只识别前 ' + doneN + ' 页（上限 ' + (f.ocrMax || 40) + ' 页）；' +
            (c.allPages === false ? '勾选“扫描 PDF 读全部页”后重跑' : '单份文件最多 200 页，建议拆分后再识别'), 'err');
        }
        if (f.ocrFailed && f.ocrFailed.length) {
          var ofCnt = f.ocrFailed.reduce(function (n, x) {
            var a = +x.from || 0, b = +x.to || a;
            return n + (+x.count || Math.max(1, b - a + 1));
          }, 0);
          var ofTxt = f.ocrFailed.slice(0, 12).map(function (x) { return x.from === x.to ? String(x.from) : x.from + '-' + x.to; }).join('、') + (f.ocrFailed.length > 12 ? ' 等' : '');
          var ofWhy = f.ocrFailed[0].error ? ('（' + String(f.ocrFailed[0].error).slice(0, 80) + '）') : '';
          aiLog('  ⚠ 有 ' + ofCnt + ' 页扫描页未完成：第 ' + ofTxt + ' 页' + ofWhy + '；这些页按未识别处理，可改用视觉模型读图或人工核对原 PDF', 'err');
        }
        if (f.pages && f.read && f.read < f.pages) {
          aiLog('  ⚠ 这份 PDF 共 ' + f.pages + ' 页，本次只读了前 ' + f.read + ' 页，后面的内容没有参与识别', 'err');
        }
        var meta = { kind: f.kind, ext: f.ext, pages: f.pages, pageStarts: f.pageStarts || [] };
        var fileHints = aiGuess(f.text);
        var fileKey = textHash(normDocText(String(f.text || '')) + ((f.images && f.images.length) ? ('|img:' + f.name + ':' + f.images.length) : ''));
        if (seenFiles[fileKey]) { aiLog('  ↺ 与前面的文件内容相同，已跳过，避免重复调用模型', 'muted'); continue; }
        seenFiles[fileKey] = 1;
        var hits = [];
        var visionFailN = 0;
        if (c.engine === 'local') {
          var r0 = await aiAutoLocalGuarded(f.text, f.name, meta, sameDoc);
          hits = r0.hits;
          r0.miss.forEach(function (m) { aiLog('  ' + m, 'muted'); });
        } else {
          try {
            var visionDone = false;
            /* 文档内嵌图片：Word/Excel/PPT 里的照片、扫描图、图表，文字抽取拿不到，单独送视觉模型 */
            if (c.vision && c.docImages && aiVisionOK(c.model) && f.images && f.images.length) {
              var dimgs = f.images.slice(0, 8), ditems = [];
              aiLog('  文档内图片交给视觉模型（' + dimgs.length + ' 张）…', 'muted');
              for (var di = 0; di < dimgs.length; di++) {
                if (aiCancelRequested || !sameDoc()) break;
                try {
                  var dOne = await aiExtractVisionRetry(c, dimgs[di].dataUrl, f.name, { i: di + 1, n: dimgs.length }, fileHints);
                  if (dOne && dOne.length) ditems = ditems.concat(dOne);
                } catch (de) {
                  visionFailN++;
                  aiLog('  第 ' + (di + 1) + ' 张内嵌图片识别失败（' + ((de && de.message) || de) + '），跳过', 'err');
                }
              }
              if (!sameDoc()) { aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
              if (ditems.length) {
                var dvr = await aiApplyModelItems(ditems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
                if (dvr.n) { hits = aiHitsMerge(hits, dvr.hits); aiLog('  内嵌图片补充：' + dvr.hits.join('、'), 'ok'); }
              }
            }
            if (c.vision && aiVisionOK(c.model) && /\.(png|jpe?g|webp|gif)$/i.test(String(f.ext || ''))) {
              try {
                aiLog('  视觉模式：图片直接交给模型读…', 'muted');
                var im = await window.GBApi.readImage(f.path || '');
                if (!im || !im.ok) throw new Error((im && im.error) || '读取图片失败');
                var vitems = await aiExtractVisionRetry(c, im.dataUrl, f.name, { i: 1, n: 1 }, fileHints);
                if (!sameDoc()) { aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
                if (vitems.length > AI_LIMIT.items) vitems = vitems.slice(0, AI_LIMIT.items);
                if (vitems.length) {
                  var vr = await aiApplyModelItems(vitems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
                  if (vr.n) { hits = aiHitsMerge(hits, vr.hits); visionDone = true; hits = aiSupplementTouched(f, meta, hits); }
                }
                if (!visionDone) aiLog('  视觉模式没给出可填数据，回退文字识别', 'muted');
              } catch (ve) {
                visionFailN++;
                aiLog('  视觉识别失败（' + ((ve && ve.message) || ve) + '），回退文字识别', 'err');
              }
            }
            if (!visionDone) {
            /* 扫描页/混合 PDF：把缺文字的页渲染成图片直接给视觉模型，OCR 只做回退。
               默认送前 4 页；勾选“扫描 PDF 读全部页”后送前 8 页，避免 token 和时间打爆。 */
            if (c.vision && aiVisionOK(c.model) && (f.kind === 'pdf-ocr' || f.kind === 'pdf-mixed') &&
                f.ocrPages && f.ocrPages.length && window.GBApi.readPdfImages) {
              try {
                var vmax = c.allPages === false ? 4 : 8;
                var vsel = aiPickVisionPages(f, vmax);
                var pv = await window.GBApi.readPdfImages(f.path, vsel);
                if (pv && pv.ok && pv.images && pv.images.length) {
                  aiLog('  视觉模式：按内容选页 ' + vsel.join('、') + '（共 ' + pv.images.length + ' 页）…', 'muted');
                  var pageTexts = aiPdfPageTexts(f.text);
                  var pitems = [];
                  for (var pi = 0; pi < pv.images.length; pi++) {
                    if (aiCancelRequested || !sameDoc()) break;
                    try {
                      var pageNo = pv.images[pi].page;
                      var ph = aiGuess(pageTexts[pageNo] || '');
                      if (ph.length < 2) ph = fileHints;
                      var onePage = await aiExtractVisionRetry(c, pv.images[pi].dataUrl, f.name, { i: pi + 1, n: pv.images.length }, ph);
                      if (onePage && onePage.length) pitems = pitems.concat(onePage);
                    } catch (pve) {
                      visionFailN++;
                      aiLog('  第 ' + pv.images[pi].page + ' 页视觉识别失败（' + ((pve && pve.message) || pve) + '），该页用 OCR 文字', 'err');
                    }
                  }
                  if (!sameDoc()) { aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
                  if (pitems.length) {
                    var pvr = await aiApplyModelItems(pitems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
                    if (pvr.n) hits = aiHitsMerge(hits, pvr.hits);
                  }
                  if (f.kind === 'pdf-ocr' && pitems.length > 0 && !visionFailN) { visionDone = true; hits = aiSupplementTouched(f, meta, hits); }   /* 整份扫描页视觉均已成功，不必再跑一遍 OCR 文字 */
                }
              } catch (pve2) {
                aiLog('  扫描页视觉识别失败（' + ((pve2 && pve2.message) || pve2) + '），按 OCR 文字继续', 'err');
              }
            }
            }
            if (visionFailN) aiLog('  本文件视觉识别共失败 ' + visionFailN + ' 张/页，已用文字/OCR 回退', 'err');
            if (!visionDone) {
            var mkey = [AI_PROMPT_VER, c.engine, c.model, fileKey, f.key || '', String((f.images || []).length)].join('|');
            var allItems = [];
            var hasCached = Object.prototype.hasOwnProperty.call(aiModelCache, mkey);
            if (hasCached) {
              allItems = aiModelCache[mkey] || [];
              aiLog(allItems.length ? '  ↺ 命中模型识别缓存：同一文件不重复调用模型' : '  ↺ 命中模型空结果缓存：同一文件不重复调用模型', 'muted');
            } else {
            var cap = aiModelChars(c.model);
            var chunks = aiChunkText(f.text, cap);
            /* 不再固定 12 段：按总字数和模型单段上限算，最多 60 段；
               超过才截断并明确告诉用户还剩多少段。 */
            var MAX_CHUNKS = Math.max(12, Math.min(60, chunks.length));
            if (chunks.length > MAX_CHUNKS) {
              aiLog('  文件较长（' + String(f.text || '').length + ' 字），本次处理前 ' + MAX_CHUNKS + ' 段，' +
                '剩余 ' + (chunks.length - MAX_CHUNKS) + ' 段未处理；建议拆成小文件再识别', 'err');
              chunks = chunks.slice(0, MAX_CHUNKS);
            }
            aiLog('  模型读取全文，共 ' + chunks.length + ' 段（每段 ≤' + cap + ' 字，2 路并发）…', 'muted');
            var chunkItems = new Array(chunks.length);
            var nextChunk = 0, chunkFailures = 0;
            async function aiChunkWorker() {
              while (true) {
                var idx = nextChunk++;
                if (idx >= chunks.length || !sameDoc() || aiCancelRequested) return;
                aiLog('  第 ' + (idx + 1) + '/' + chunks.length + ' 段…', 'muted');
                try {
                  chunkItems[idx] = await aiExtractChunkRetry(c, chunks[idx], f.name, fileHints, { i: idx + 1, n: chunks.length }, 0);
                } catch (ce) {
                  chunkFailures++;
                  aiLog('  第 ' + (idx + 1) + ' 段识别失败（' + ((ce && ce.message) || ce) + '），跳过本段', 'err');
                  chunkItems[idx] = [];
                }
              }
            }
            await Promise.all([aiChunkWorker(), aiChunkWorker()]);
            if (aiCancelRequested) { aiLog('已取消识别：当前模型请求返回后停止，已写入的结果保留', 'err'); break; }
            if (!sameDoc()) { aiLog('识别期间已切换到其他标签，本份文件结果已丢弃', 'err'); break; }
            chunkItems.forEach(function (items) {
              if (items && items.length) allItems = allItems.concat(items.length > AI_LIMIT.items ? items.slice(0, AI_LIMIT.items) : items);
            });
            /* 有分段失败时不缓存，避免把“失败导致的空结果”固化成后续直接跳过。 */
            if (!chunkFailures) aiModelCache[mkey] = allItems;
            else aiLog('  本次有分段失败，不写模型缓存，下次可重试', 'muted');
            }
            if (allItems.length) {
              var ar = await aiApplyModelItems(allItems, f.name, f.text, fileKey, meta, { stillValid: sameDoc });
              if (ar.n) hits = aiHitsMerge(hits, ar.hits);
              else aiLog('  模型给了数据但没通过范围校验或表中已有内容；未自动跑全量本地规则', 'muted');
            } else {
              aiLog('  模型没给出结构化数据；未自动跑全量本地规则（纯本地识别请切换引擎）', 'muted');
            }
            hits = aiSupplementTouched(f, meta, hits);
            }
          } catch (err) {
            aiLog('  模型失败：' + (err.message || err) + '；未自动跑全量本地规则（可重试或切换本地引擎）', 'err');
            hits = aiSupplementTouched(f, meta, hits);
          }
        }
        if (hits.length) {
          total += 1;
          aiLog('  ✓ ' + hits.join('、'), 'ok');
        } else {
          aiLog('  （这份文件没匹配到可填的数据）', 'muted');
        }
      }
      aiLog(total ? ('完成：' + total + ' 个文件写入了数据。') : '完成：没有可填的新数据（可能与已有内容重复，或格式不认识）。', total ? 'ok' : 'muted');
      if (sameDoc()) { try { go('#/'); } catch (e) { } }   /* 只在仍是原报告标签时才回总览，别把新标签页导航走 */
      if (sameDoc()) toast(total ? ('智能识别完成：' + total + ' 个文件已填入，请到各条文核对') : '没有识别到可填的新数据');
    } catch (e) {
      aiLog('识别失败：' + (e.message || e), 'err');
      toast('识别失败：' + (e.message || e));
    } finally {
      if (progOff) { try { progOff(); } catch (e) { } }
      if (btn) btn.disabled = false;
      if (cancelBtn) cancelBtn.disabled = true;
      aiReadJob = '';
      aiCancelRequested = false;
      aiReadStage = '';
    }
  }
  try {
    if (GB_TEST_HOOKS) {
    window.__gbAutoLocal = aiAutoLocal; window.__gbAIOpen = aiOpen; window.__gbAIFiles = aiProcessFiles;
    window.__gbAIPrompt = aiPrompt; window.__gbAIExcerpt = aiExcerpt;
    window.__gbAIApplyItems = aiApplyModelItems; window.__gbAIDirect = aiDirectApply;
    window.__gbAIGuardedLocal = aiAutoLocalGuarded;
    window.__gbAIMerge = aiMergeModelItems; window.__gbAIChunks = aiChunkText;
    window.__gbAIPickVisionPages = aiPickVisionPages; window.__gbAIPageTexts = aiPdfPageTexts;
    window.__gbAIExtractVisionRetry = aiExtractVisionRetry;
    }
  } catch (e) { }

  /* ============ 识别覆盖保护：已有/人工修改数据先对比再写入 ============ */
  function impDeepClone(x) { return x == null ? null : JSON.parse(JSON.stringify(x)); }
  function impCopyCtx(ctx) {
    var o = {};
    ctx = ctx || {};
    Object.keys(ctx).forEach(function (k) { o[k] = ctx[k]; });
    return o;
  }
  function impSnapStates(ids) {
    var o = {};
    (ids || []).forEach(function (sid) { o[sid] = impDeepClone(cs(sid)); });
    return o;
  }
  function impRestoreStates(snaps) {
    Object.keys(snaps || {}).forEach(function (sid) {
      var cur = cs(sid), bak = snaps[sid] || {};
      Object.keys(cur).forEach(function (k) { delete cur[k]; });
      Object.keys(bak).forEach(function (k) { cur[k] = bak[k]; });
    });
  }
  function impBlankVal(v) {
    if (v == null || v === false) return true;
    if (Array.isArray(v)) return !v.length;
    return String(v).trim() === '';
  }
  function impFmtVal(v) {
    if (v == null || v === '') return '';
    if (v === false) return '否';
    if (Array.isArray(v)) {
      if (!v.length) return '';
      if (typeof v[0] === 'object') return '已增加/勾选 ' + v.length + ' 项';
      return v.join('、');
    }
    if (typeof v === 'object') {
      try { return JSON.stringify(v); } catch (e) { return String(v); }
    }
    var s = String(v).replace(/\s+/g, ' ').trim();
    return s.length > 90 ? s.slice(0, 89) + '…' : s;
  }
  /* 当前条文页输入框旁边通常有行名/表头，用它把 ev 键翻成看得懂的字段名 */
  function impFieldLabels(id) {
    var map = {};
    if (typeof document === 'undefined') return map;
    var root = document.getElementById('view');
    if (!root) return map;
    var els = root.querySelectorAll('[data-ek]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute('data-ek');
      if (!k || map[k]) continue;
      var lab = '';
      var tr = el.closest && el.closest('tr');
      if (tr) {
        var th = tr.querySelector('th');
        if (th) lab = (th.textContent || '').replace(/\s+/g, ' ').trim();
        if (!lab && tr.children[0]) lab = (tr.children[0].textContent || '').replace(/\s+/g, ' ').trim();
        if (lab.length > 32) lab = lab.slice(0, 31) + '…';
        var tbl = tr.closest && tr.closest('table');
        var td = el.closest && el.closest('td,th');
        if (tbl && td) {
          var ci = Array.prototype.indexOf.call(tr.children, td);
          var hs = tbl.querySelectorAll('thead th');
          var htxt = hs[ci] ? (hs[ci].textContent || '').replace(/\s+/g, ' ').trim() : '';
          if (htxt && htxt !== lab) lab += ' / ' + htxt;
        }
      }
      if (!lab) {
        var wrap = el.closest && el.closest('label,.f-row,.fl,.ev-row');
        if (wrap) lab = (wrap.textContent || '').replace(el.value || '', '').replace(/\s+/g, ' ').trim().slice(0, 40);
      }
      if (!lab) lab = el.getAttribute('placeholder') || '';
      if (lab.length > 52) lab = lab.slice(0, 51) + '…';
      map[k] = lab ? lab + '（' + k + '）' : k;
    }
    return map;
  }
  function impFieldLabel(id, key, labels) {
    if (labels && labels[key]) return labels[key];
    var mt = String(key).match(/^t(\d+)_([^_]+)_(\d+)_(\d+)(?:_(\d+))?$/);
    if (mt) {
      return '表 ' + (+mt[1] + 1) + ' · 行 ' + mt[2] + ' · 第 ' + (+mt[3] + 1) + ' 列' +
        (mt[5] != null ? ' 选项 ' + (+mt[5] + 1) : '') + '（' + key + '）';
    }
    var m = String(key).match(/^([a-zA-Z]+)(\d+)_/);
    if (m) {
      if (m[1] === 'm') return '填写项 m' + m[2] + '（' + key + '）';
      if (m[1] === 'o') return '选项 o' + m[2] + '（' + key + '）';
    }
    if (/^s\d+_/.test(key)) return '评价要点勾选（' + key + '）';
    return key;
  }
  function clauseManuallyEdited(id) {
    var st = S && S.c && S.c[id];
    if (!st) return false;
    if (st.recSnap && typeof st.recSnap === 'object') {
      if (typeof st.recSnap.d === 'string' && st.recSnap.d !== recDataSig(id)) return true;
      if (typeof st.recSnap.s === 'string' && st.recSnap.s !== recScoreSig(id)) return true;
    }
    if (Array.isArray(st.recProv) && st.recProv.length) {
      var rec = st.recProv[0];
      if (rec && rec.snapData && rec.snapData !== recDataSig(id)) return true;
      if (rec && rec.snapScore && rec.snapScore !== recScoreSig(id)) return true;
    }
    return false;
  }
  /* 识别前后得分快照：手填/原有得分与识别结果不一致时用于显式提醒 */
  function scoreSnapStates(ids) {
    var o = {};
    (ids || []).forEach(function (id) {
      var st = S && S.c && S.c[id];
      if (!st) return;
      o[id] = {
        s: (st.s || []).map(function (v) { return v == null ? '' : String(v).trim(); }),
        q: st.q == null ? '' : String(st.q).trim(),
        ql: st.ql || ''
      };
    });
    return o;
  }
  function scoreSlotName(id, i) {
    if (id === '7.2.4' && i === 6) return '第 2 款';
    if (id === '5.2.9') {
      if (i === 0) return '第 1 款';
      if (i === 7) return '第 2 款';
      if (i === 11) return '第 3 款';
    }
    return '第 ' + (i + 1) + ' 款';
  }
  function scoreAlertText(before, ids) {
    var parts = [];
    (ids || []).forEach(function (id) {
      var a = before && before[id], st = S && S.c && S.c[id];
      if (!a || !st) return;
      var sa = a.s || [], sb = (st.s || []).map(function (v) { return v == null ? '' : String(v).trim(); });
      var n = Math.max(sa.length, sb.length);
      for (var i = 0; i < n; i++) {
        var va = sa[i] == null ? '' : String(sa[i]).trim();
        var vb = sb[i] == null ? '' : String(sb[i]).trim();
        if (va !== '' && va !== vb) {
          parts.push(id + ' ' + scoreSlotName(id, i) + '原填 ' + va + ' 分、识别 ' + (vb ? vb + ' 分' : '空'));
        }
      }
      var oldQ = a.q || '';
      if (oldQ !== '' && (a.ql === 'q' || !sa.some(function (x) { return x !== ''; }))) {
        var newTotal = clauseAuto(id);
        if (String(newTotal) !== String(oldQ)) {
          parts.push(id + ' 手填得分 ' + oldQ + ' 分、按识别为 ' + newTotal + ' 分');
        }
      }
    });
    if (!parts.length) return '';
    var show = parts.slice(0, 4);
    return '手填/原得分与识别结果不一致：' + show.join('；') +
      (parts.length > show.length ? ' 等共 ' + parts.length + ' 项' : '') + '，已按识别结果更新得分';
  }
  /* 比较导入前后的条文状态：只收集“原来非空、导入后变了/被清空”的项，新增空格不算冲突 */
  function impDiffStates(snaps) {
    var out = [];
    Object.keys(snaps || {}).forEach(function (id) {
      var a = snaps[id] || {}, b = cs(id) || {}, labels = impFieldLabels(id);
      var ea = a.ev || {}, eb = b.ev || {}, ks = {};
      Object.keys(ea).forEach(function (k) { ks[k] = 1; });
      Object.keys(eb).forEach(function (k) { ks[k] = 1; });
      Object.keys(ks).forEach(function (k) {
        var va = ea[k], vb = eb[k];
        if (impBlankVal(va)) return;
        if (impFmtVal(va) === impFmtVal(vb)) return;
        out.push({
          id: id, field: impFieldLabel(id, k, labels),
          oldV: impFmtVal(va),
          newV: impBlankVal(vb) ? '（清空）' : (vb === false ? '（取消勾选）' : impFmtVal(vb))
        });
      });
      var ia = a.ins || {}, ib = b.ins || {}, iks = {};
      Object.keys(ia).forEach(function (k) { iks[k] = 1; });
      Object.keys(ib).forEach(function (k) { iks[k] = 1; });
      Object.keys(iks).forEach(function (k) {
        var va = ia[k], vb = ib[k];
        if (impBlankVal(va)) return;
        if (JSON.stringify(va) === JSON.stringify(vb)) return;
        out.push({
          id: id, field: '表格勾选 / 新增行（第 ' + (+k + 1) + ' 表）',
          oldV: impFmtVal(va),
          newV: impBlankVal(vb) ? '（清空）' : impFmtVal(vb)
        });
      });
      var sa = a.s || [], sb = b.s || [], nS = Math.max(sa.length, sb.length);
      for (var i = 0; i < nS; i++) {
        if (impBlankVal(sa[i])) continue;
        if (impFmtVal(sa[i]) === impFmtVal(sb[i])) continue;
        out.push({
          id: id, field: '第 ' + (i + 1) + ' 款得分',
          oldV: impFmtVal(sa[i]),
          newV: impBlankVal(sb[i]) ? '（清空）' : impFmtVal(sb[i])
        });
      }
      if (!impBlankVal(a.q) && impFmtVal(a.q) !== impFmtVal(b.q)) {
        out.push({ id: id, field: '手选得分', oldV: impFmtVal(a.q), newV: impBlankVal(b.q) ? '（清空）' : impFmtVal(b.q) });
      }
      if (a.v && a.v !== b.v) {
        var ctlTxt = function (x) { return x === 'y' ? '达标' : x === 'n' ? '不达标' : '待确认'; };
        out.push({ id: id, field: '控制项判定', oldV: ctlTxt(a.v), newV: ctlTxt(b.v) });
      }
      [['tb724', '已增加的负荷表'], ['tb728', '已增加的能耗表']].forEach(function (p) {
        var va = a[p[0]] || [], vb = b[p[0]] || [];
        if (!va.length) return;
        if (JSON.stringify(va) === JSON.stringify(vb)) return;
        out.push({ id: id, field: p[1], oldV: '共 ' + va.length + ' 张', newV: vb.length ? '共 ' + vb.length + ' 张' : '（清空）' });
      });
    });
    return out;
  }
  /* 预演一次导入并立即还原：返回真正会覆盖/清空已有值的地方 */
  function impDryConflicts(id, text, name, meta, ctx) {
    var ids = recLinkIds(id), snaps = impSnapStates(ids);
    var dry = impCopyCtx(ctx);
    dry.dryRun = true;
    dry.quiet = true;
    var diffs;
    try {
      applyClauseImportRaw(id, text, name, meta, dry);
      diffs = impDiffStates(snaps);
    } finally {
      impRestoreStates(snaps);
    }
    return diffs;
  }
  function impKeepMergeState(oldSt, postSt) {
    var out = impDeepClone(oldSt) || {};
    var a = oldSt || {}, b = postSt || {};
    out.ev = out.ev || {};
    var ea = out.ev, eb = b.ev || {};
    Object.keys(eb).forEach(function (k) {
      if (impBlankVal(eb[k])) return;
      if (impBlankVal(ea[k])) ea[k] = impDeepClone(eb[k]);
    });
    /* 表格行只在原来整张表为空时接收；已有表保留原行，避免把人工改过的行冲掉 */
    if (b.ins) {
      out.ins = out.ins || {};
      Object.keys(b.ins).forEach(function (k) {
        if (impBlankVal(out.ins[k]) && !impBlankVal(b.ins[k])) out.ins[k] = impDeepClone(b.ins[k]);
      });
    }
    if (b.s) {
      out.s = Array.isArray(out.s) ? out.s : [];
      for (var i = 0; i < b.s.length; i++) {
        if (impBlankVal(out.s[i]) && !impBlankVal(b.s[i])) out.s[i] = b.s[i];
      }
    }
    if (impBlankVal(a.q) && !impBlankVal(b.q)) out.q = b.q;
    if (impBlankVal(a.ql) && !impBlankVal(b.ql)) out.ql = b.ql;
    if (!a.v && b.v) out.v = b.v;
    ['tb724', 'tb728'].forEach(function (k) {
      if ((!a[k] || !a[k].length) && b[k] && b[k].length) out[k] = impDeepClone(b[k]);
    });
    return out;
  }
  function impCountAdds(oldSnaps, newSnaps) {
    var n = 0;
    Object.keys(newSnaps || {}).forEach(function (id) {
      var a = (oldSnaps && oldSnaps[id]) || {}, b = newSnaps[id] || {};
      var ea = a.ev || {}, eb = b.ev || {};
      Object.keys(eb).forEach(function (k) {
        if (impBlankVal(ea[k]) && !impBlankVal(eb[k])) n++;
      });
      var ia = a.ins || {}, ib = b.ins || {};
      Object.keys(ib).forEach(function (k) {
        if (impBlankVal(ia[k]) && !impBlankVal(ib[k])) n++;
      });
      var sa = a.s || [], sb = b.s || [];
      for (var i = 0; i < sb.length; i++) {
        if (impBlankVal(sa[i]) && !impBlankVal(sb[i])) n++;
      }
      if (impBlankVal(a.q) && !impBlankVal(b.q)) n++;
      if (impBlankVal(a.ql) && !impBlankVal(b.ql)) n++;
      if (!a.v && b.v) n++;
      ['tb724', 'tb728'].forEach(function (k) {
        if ((!a[k] || !a[k].length) && b[k] && b[k].length) n++;
      });
    });
    return n;
  }
  function impAskConflict(opts) {
    return new Promise(function (resolve) {
      var o = impCopyCtx(opts || {});
      var still = o.stillValid;
      delete o.stillValid;
      o.onChoice = function (mode) {
        if (mode !== 'cancel' && typeof still === 'function' && !still()) resolve('cancel');
        else resolve(mode);
      };
      showImpConflict(o);
    });
  }
  var IMP_CONFLICT = null;
  function showImpConflict(opts) {
    var root = document.getElementById('impConflict');
    var verb = (opts && opts.verb) || '导入';
    if (!root) {
      var yes = typeof window.confirm === 'function' && window.confirm('识别会覆盖已有内容，是否只填空格并保留原值？');
      if (opts && opts.onChoice) opts.onChoice(yes ? 'keep' : 'cancel');
      return;
    }
    IMP_CONFLICT = opts || {};
    var diffs = IMP_CONFLICT.diffs || [];
    var ids = recLinkIds(IMP_CONFLICT.id || '');
    document.getElementById('cfTitle').textContent = '识别会覆盖已有内容' + (IMP_CONFLICT.manual ? '（含人工修改）' : '');
    document.getElementById('cfSum').textContent = '《' + (IMP_CONFLICT.name || '文件') + '》 · ' + diffs.length + ' 项';
    var MAX = 30, rows = diffs.slice(0, MAX).map(function (d) {
      return '<tr><td class="cf-cl">' + esc(d.id) + '</td><td>' + esc(d.field) + '</td>' +
        '<td class="cf-old">' + esc(d.oldV || '（空）') + '</td><td class="cf-new">' + esc(d.newV || '（空）') + '</td></tr>';
    }).join('');
    if (diffs.length > MAX) {
      rows += '<tr><td colspan="4" class="cf-more">还有 ' + (diffs.length - MAX) + ' 项冲突未展开</td></tr>';
    }
    var lead = IMP_CONFLICT.manual
      ? '条文 <b>' + esc(ids.join('、')) + '</b> 在识别后被人工修改过，本次' + verb + '会改写或清空下面这些已有内容：'
      : '条文 <b>' + esc(ids.join('、')) + '</b> 已有填写内容，本次' + verb + '会改写或清空下面这些内容：';
    document.getElementById('cfBody').innerHTML =
      '<div class="cf-lead">' + lead + '</div>' +
      '<table class="tbl cf-tbl"><thead><tr><th>条文</th><th>字段</th><th>原值（已填/人工修改）</th><th>识别值</th></tr></thead><tbody>' +
      rows + '</tbody></table>' +
      '<div class="ipv-warn"><b>怎么选：</b>「只填空格」会保留原值，只补充当前为空的字段；「覆盖并' + verb + '」会用识别结果替换上表内容。取消则不改动报告。</div>';
    var overBtn = document.getElementById('cfOverwrite');
    if (overBtn) overBtn.textContent = '覆盖并' + verb;
    document.getElementById('cfTip').textContent = '默认建议保留原值；只有确认新识别结果更准确时才覆盖。';
    root.hidden = false;
    setTimeout(function () {
      var b = document.getElementById('cfKeep');
      if (b) { try { b.focus(); } catch (e) { } }
    }, 30);
  }
  function closeImpConflict(mode) {
    var cb = IMP_CONFLICT && IMP_CONFLICT.onChoice;
    IMP_CONFLICT = null;
    var root = document.getElementById('impConflict');
    if (root) root.hidden = true;
    if (cb) cb(mode);
  }
  function impApplyGuarded(id, text, name, meta, ctx, after, opts) {
    var diffs = impDryConflicts(id, text, name, meta, ctx);
    function finish(mode) {
      if (opts && opts.sameDoc && !opts.sameDoc()) {
        toast('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别');
        return;
      }
      if (mode === 'cancel') {
        toast('已取消识别导入，未修改报告');
        if (after) after(null, mode);
        return;
      }
      var useCtx = impCopyCtx(ctx);
      delete useCtx.dryRun;
      if (mode === 'keep') {
        useCtx.replace = false;
        useCtx.fillEmpty = true;
      }
      var res = applyClauseImport(id, text, name, meta, useCtx);
      if (mode === 'keep') toast('已保留原值，只填入空格，请核对');
      if (after) after(res, mode);
    }
    if (!diffs.length) { finish('overwrite'); return; }
    var manual = false;
    recLinkIds(id).forEach(function (sid) { if (clauseManuallyEdited(sid)) manual = true; });
    showImpConflict({ id: id, name: name || '文件', diffs: diffs, manual: manual, onChoice: finish });
  }

  function importFile(id, filePath, scope) {
    if (!(window.GBApi && (window.GBApi.readDoc || window.GBApi.pickDoc))) {
      toast('浏览器版不支持本地识别，请用桌面版'); return;
    }
    scope = scope || '';
    var myDoc = DOCS[ACTIVE] || null;
    var sameDoc = function () { return (DOCS[ACTIVE] || null) === myDoc; };
    toast('正在本机识别，请稍候…');
    var readOpts = curReadOpts();
    var pr = filePath ? window.GBApi.readDoc(filePath, readOpts) : window.GBApi.pickDoc(readOpts);
    pr.then(function (r) {
      if (!sameDoc()) { toast('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别'); return; }
      if (!r || !r.ok) { if (r && r.error) toast(r.error); return; }
      if (r.warnings && r.warnings.length) {
        try { console.warn('[识别提示] ' + r.warnings.join('；')); } catch (e) { }
        try { aiLog('⚠ ' + r.warnings.join('；'), 'err'); } catch (e) { }
      }
      /* 7.2.4 负荷表：每个文件对应一栋楼，自动找空表或新增表，不覆盖已有表。 */
      if (id === '7.2.4' && scope === 'load') {
        var beforeL = recSnapBefore(['7.2.4']), scLBefore = scoreSnapStates(['7.2.4']);
        var oneL = t724LoadOne(r.text || '', r.name || '');
        if (oneL.dup) {
          toast('《' + (r.name || '文件') + '》已经导入过' + (oneL.old && oneL.old.gid ? '（' + (oneL.old.gid === 'main' ? '主负荷表' : '新增负荷表') + '）' : '') + '，内容没变，已跳过');
          return;
        }
        if (!oneL.gid) {
          toast('《' + (r.name || '文件') + '》没识别到供暖空调全年计算负荷，未写入');
          return;
        }
        var stL = cs('7.2.4');
        var minLAll = t724RescoreLoad(stL);
        var scoreAlertL = scoreAlertText(scLBefore, ['7.2.4']);
        recProvAdd(['7.2.4'], beforeL, {
          name: r.name || '文件', text: r.text || '', meta: r, evi: oneL.evi || null,
          done: (oneL.res && oneL.res.done) || [], fails: (oneL.res && oneL.res.fails) || [], count: oneL.n || 0
        });
        LASTIMP = { id: id, name: r.name || '文件', n: oneL.n, miss: [], skipped: [], side: '', scoreAlert: scoreAlertL || '',
          note: '本次只写供暖空调全年计算负荷表（' + (oneL.gid === 'main' ? '主表' : '新增表') + '），已增加的表保留；围护结构热工表未动' +
            (minLAll != null ? '；综合全部负荷表最低降低幅度 ' + t726Fmt(minLAll, 1) + '%，对应第 2 款 ' + t724ScoreFromRate(minLAll) + ' 分' : ''),
          appendOnly: false };
        save(); renderClauseIfCurrent(id); refreshTopNav();
        toast('已把《' + (r.name || '文件') + '》写入' + (oneL.gid === 'main' ? '主负荷表' : '新增负荷表') + '，原有负荷表未覆盖，请核对' +
          (scoreAlertL ? '；得分提醒：' + scoreAlertL : ''));
        return;
      }
      /* 7.2.8 建筑能耗表：一份文件一张表，表满了自动加表，已有表不覆盖 */
      if (id === '7.2.8') {
        var before8 = recSnapBefore(['7.2.8']), sc8Before = scoreSnapStates(['7.2.8']);
        var one8 = t728One(r.text || '', r.name || '');
        if (one8.dup) {
          toast('《' + (r.name || '文件') + '》已经导入过' + (one8.old && one8.old.gid ? '（' + (one8.old.gid === 'main' ? '主表' : '新增表') + '）' : '') + '，内容没变，已跳过');
          return;
        }
        if (!one8.gid) {
          toast('《' + (r.name || '文件') + '》没识别到建筑能耗表（供暖空调 / 照明 / 单位面积全年总能耗），未写入');
          return;
        }
        var st8s = cs('7.2.8'), sc8s = '';
        var min8All = t728Rescore(st8s);
        var scoreAlert8 = scoreAlertText(sc8Before, ['7.2.8']);
        recProvAdd(['7.2.8'], before8, {
          name: r.name || '文件', text: r.text || '', meta: r, evi: one8.evi || null,
          done: (one8.res && one8.res.done) || [], fails: (one8.res && one8.res.fails) || [], count: one8.n || 0
        });
        if (min8All != null) {
          sc8s = '，综合全部能耗表最低降低幅度 ' + t726Fmt(min8All, 1) + '%（对应第 1 款 ' + t728ScoreFromRate(min8All) + ' 分）';
        }
        LASTIMP = { id: id, name: r.name || '文件', n: one8.n, miss: [], skipped: [], side: '', scoreAlert: scoreAlert8 || '',
          note: '本次只写建筑能耗表（' + (one8.gid === 'main' ? '主表' : '新增表') + '），一份文件一张表，已增加的表保留；以上各表互不覆盖' +
            (min8All != null ? '；综合全部能耗表最低降低幅度 ' + t726Fmt(min8All, 1) + '%' : ''),
          appendOnly: false };
        save(); renderClauseIfCurrent(id); refreshTopNav();
        toast('已把《' + (r.name || '文件') + '》写入' + (one8.gid === 'main' ? '主能耗表' : '新增能耗表') + sc8s + '，请核对' +
          (scoreAlert8 ? '；得分提醒：' + scoreAlert8 : ''));
        return;
      }
      var colImp = 5, hash = textHash(normDocText(r.text || ''));
      var colIds = [];
      if (id === '7.2.6') {
        var st726d = cs('7.2.6');
        if (st726d && st726d.imp726 && st726d.imp726[hash]) {
          toast('《' + (r.name || '文件') + '》已经导入过 7.2.6，内容没变，已跳过');
          return;
        }
      }
      /* 7.2.4 的供暖空调负荷表不分Ⅰ/Ⅱ/Ⅲ列，直接整表替换；
         围护结构热工表仍按文件顺序落列。7.1.1 只按自己的列标记，不再联动 7.2.4。 */
      var needCol = (IMP_COL[id] && !(id === '7.2.4' && scope === 'load')) || id === '7.1.1';
      if (needCol) {
        colIds = [id];
        /* 同一份文件（内容一样）已经进过某一列，就别再往后填一列 */
        var dcol = dupCol(id, hash);
        if (dcol) {
          toast('《' + (r.name || '文件') + '》已经导入过（类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][dcol - 5] + '），内容没变，已跳过');
          return;
        }
        colImp = nextImpCol(id);
        if (!colImp) { toast('类型Ⅰ/Ⅱ/Ⅲ 三列都已填满，请先在表格里清空一列再导入'); return; }
      }
      impApplyGuarded(id, r.text || '', r.name || '', r, { replace: true, col: colImp, scope: scope }, function (res, mode) {
        if (mode === 'cancel' || !res) return;
        if (colIds.length && mode !== 'keep') { markImpCol(colIds, colImp, r.name || '', hash); save(); }
      }, { sameDoc: sameDoc });
    }).catch(function (err) { toast('识别失败：' + ((err && err.message) || err)); });
  }

  /* ============ 多文件识别面板（7.2.4 / 5.2.10） ============ */
  var IMP = { id: '', scope: '', files: [], busy: false, snapshot: null, autoRun: false, ownerDoc: null };

  function impMode() {
    var r = document.querySelector('input[name="impMode"]:checked');
    return r ? r.value : 'col';
  }

  function impHintHTML() {
    if (IMP.id === '8.2.2') {
      return '识别 <b>年径流总量控制率计算书 / 海绵城市专项设计 / 场地雨水综合利用方案</b>：' +
        '填年径流总量控制率、目标控制降雨量（日值）、雨水汇水总面积、目标控制外排量，' +
        '以及「汇水区域径流系数及控制外排量计算表」「调蓄回用设施规模及控制外排量计算表」两张表和总计；' +
        '按<b>实际</b>年径流总量控制率自动落分（文件没写实际值时用目标控制率）：达到 <b>55%</b> 给 5 分、达到 <b>70%</b> 给 10 分。' +
        '各家名词写法不一样（控制率 / 径流控制率、设计雨量 / 控制雨量、外排量 / 排放量），按表头列名对位，没有表头按列顺序。' +
        '<b>可多文件</b>：逐行追加，表满了自动加行，同一行重复导入会跳过；<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '7.2.8') {
      return '识别 <b>建筑能耗计算书 / 节能率计算书</b> 里的四行数据：供暖空调系统能耗、照明系统能耗、单位面积全年总能耗、能耗降低幅度，' +
        '按「能耗约束值 / 实际能耗」两列填；文件没写降低幅度时按 (1 - 实际 / 约束) 自动算。' +
        '<b>一份文件一张表，表满了自动增加表格，已有表不覆盖</b>；同一份文件重复拖入会跳过。';
    }
    if (IMP.id === '7.2.4') {
      if (IMP.scope === 'load') {
        return '当前只识别 <b>供暖空调全年计算负荷</b>：填 7.2.4 下方的负荷表和第 2 款得分；每个文件自动占一张表，表满了自动加表，已有表不覆盖。' +
          '<b>不会改动上面的围护结构热工性能表</b>。支持多文件逐份写入；清空表格只清内容，已增加的表保留。';
      }
      return '当前只识别 <b>围护结构热工性能</b>：填 7.2.4 上方热工表的 K / 太阳得热系数 / 遮阳系数和性能提高比例，并给第 1 款打分，' +
        '<b>不会改动下方的供暖空调全年计算负荷表</b>。可多文件，按文件顺序落类型Ⅰ / Ⅱ / Ⅲ列；<b>只填空格</b>。';
    }
    if (sndIs(IMP.id)) {
      return '本条与 <b>5.1.4 / 5.2.6 / 5.2.7</b> 共用同一套声环境报告：' +
        '《构件隔声性能分析报告》填 5.1.4 的构件隔声表、5.2.7 的「项目情况」与得分；' +
        '《室内背景噪声计算分析报告》填 5.2.6 的两款得分。导入一次，三条一起填；' +
        '<b>只填空格</b>，不覆盖你已填的内容。';
    }
    if (IMP.id === '7.2.7' && IMP.scope === 'aux') {
      return '当前只识别 <b>电力变压器节能评价</b> 和 <b>水泵、风机及其他电气装置节能评价</b>：' +
        '读取设备表里的额定容量、空载 / 负载损耗、短路阻抗，以及水泵 / 风机效率、依据标准、是否满足；' +
        '<b>只填空格</b>，不会改动上面的照明功率设计值表。';
    }
    if (luxIs(IMP.id)) {
      return '本条与 <b>5.1.5 / 7.2.7</b> 共用同一份《照度计算书》或照明设计说明表：导入一次，' +
        '5.1.5 的表格填<b>设计值 + 标准值</b>（照度），7.2.7 的表格填<b>实际值 + 目标值</b>' +
        '（照度实际 / 标准、LPD 实际 / 目标），<b>目标值按 GB/T 50034-2024 表 6.3.x 的目标值取</b>，' +
        '并按 LPD 是否达到目标值给 7.2.7 第 1 款打分。' +
        '<b>只填空格</b>，不覆盖你已填的内容；若文件里没有 UGR / 照度均匀度 / 显色指数，这三组列需手填。';
    }
    if (hvIs(IMP.id)) {
      return '本条识别<b>暖通设计说明 / 暖通设计计算书</b>里的「室内空调设计参数」表：' +
        '本地规则按<b>列名</b>对位；用模型时模型直接返回房间、人员密度、夏冬季温湿度、新风量，按字段校验后写入（设计值 / 标准值）。' +
        '支持 PDF / Word / 图片 / <b>DWG 图纸</b>（参数一般写在暖通设计说明里）。' +
        '<b>只填空格</b>，不覆盖你已填的内容；设计值空缺处填“/”，标准值也随之为“/”。';
    }
    if (IA_TABLE[IMP.id]) {
      return '本条是<b>一行一间房</b>的表格，与 5.1.1 / 5.2.1 中的另一条<b>共用同一份检测报告</b>：' +
        '导入一次，两条的表格一起往后<b>追加</b>，不覆盖已填内容；完全重复的行跳过。' +
        '表格固定 5 行，写满后多出来的房间不再写入（不会自动加行），可删掉一行或先清空。';
    }
    if (therm529Is(IMP.id)) {
      return '识别《室内热舒适评价分析报告》/《室内热湿环境模拟分析报告》：填 <b>自然通风或复合通风</b> 与 <b>供暖、空调（人工冷热源）</b> 两张表的汇总行（房间填“汇总”），' +
        '并按报告结论填本条得分；自然通风看时间比例，人工冷热源看Ⅱ级面积比例；报告明确给出混合工况加权结论时才填第 3 款，没有混合工况不填，留空可手填。' +
        '<b>只填空格</b>；表内其余空行填“/”，不覆盖已填内容。';
    }
    if (IMP.id === '5.2.11') {
      return '识别《可调节遮阳设施面积占外窗透明部分比例计算书》/遮阳分析报告：' +
        '填<b>有阳光直射的外窗和幕墙透明部分面积</b>、<b>可控遮阳调节措施面积</b>、比例，' +
        '并把「外窗」「透明幕墙」两张统计表逐行填入；比例按<b>可控遮阳面积 ÷ 有阳光直射透明部分面积</b>复核，' +
        '再按 25% / 35% / 45% / 55% 四档自动落分。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '6.1.3') {
      return '识别<b>建筑总说明 / 总平面图</b>里的停车位内容：总停车数、无障碍停车位数量、架空车库 / 地下车库 / 机械式停车等停车方式；' +
        '停车方式只按图里明确写出的选项勾，<b>“架空车库”不自动归到“其他方式”</b>，需人工确认。' +
        '表格里的<b>当地规范限值直接按设计值同步</b>，不按规范反算下限。' +
        '电动汽车停车位和充电桩停车位按<b>同一项</b>识别，两种写法都会查；总说明没写数量时，按总停车数的 <b>30%</b> 折算并标注需核对。' +
        '连总停车数也没有时留空，不瞎填。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '6.1.4') {
      return '识别<b>建筑总说明 / 总平面图</b>里的自行车停车位：<b>“自行车停车位”和“非机动车停车位”按同一项查</b>，' +
        '支持“（地上/地下）139/0”这种图面写法；设计数量会填入“自行车停车位数量”和“设计数量”，' +
        '规划条件要求的数量图纸有写才填，没写留空。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '7.1.1') {
      return '识别<b>围护结构节能率计算书 / 建筑节能设计说明</b>：气候分区、体形系数、执行标准、建筑朝向，' +
        '以及围护结构热工参数表（体形系数、窗墙比、各部位 K 值 / SC / 热阻）与是否满足判定。' +
        '<b>只写 7.1.1，不会改动 7.2.4</b>；7.2.4 的热工表和负荷表请分别在 7.2.4 页内识别。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '7.1.2') {
      return '识别<b>暖通设计说明 / 空调设备能效计算书 / SCOP 计算书 / 设备材料表</b>：空调系统计算与设计冷热负荷、是否采用多联机 / 分体空调、' +
        '是否按朝向功能细分区域并可分区控制、冷热源设备基础参数（设备编号 / 类型 / 台数 / 制冷量 / 制热量）、变频调节说明、' +
        '电冷源综合制冷性能系数 <b>SCOP</b> 设计值。' +
        '设备表只填设备基础参数，不填各类性能系数列；<b>7.1.2 第 2 款只识别 SCOP</b>：SCOP 设计值从原文识别，' +
        '限值按 <b>GB 50189-2015 第 4.2.12 条及表 4.2.12</b> 按气候区 + 冷源类型 + 名义制冷量查表，多台 / 多类型机组限值按名义制冷量加权。' +
        '气候区优先取文件写的，文件没写气候区 / 城市时<b>默认按夏热冬暖地区</b>取值（识别说明里会标出来，可在表里直接改）。' +
        '量只按文件明确写出的数填；<b>是 / 否只在文件写了做法时才勾</b>，条文原文里的“应区分…”不算项目做法。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '7.1.6') {
      return '识别<b>电梯、自动扶梯统计表 / 建筑总说明 / 电梯样本</b>：按表里的<b>设备类型及型号、台数、节能性能、节能控制措施</b>逐行落表（模板固定 2 行电梯 + 2 行扶梯）。' +
        '勾选只认文件里明确写到的做法：垂直电梯的<b>变频调速拖动、能量再生回馈、群控 / 并联、轿厢无人自动关灯、驱动器休眠、楼宇智能群控</b>；' +
        '自动扶梯的<b>变频感应启动、感应启停、变频调速、驱动器休眠</b>。条文原文里的“应采取…”不算项目做法，不会勾。' +
        '「简要说明」只摘录文件写到的措施拼句，不超过 200 字。<b>只填空格</b>；型号 / 台数请按电梯样本核对。';
    }
    if (IMP.id === '7.2.6') {
      return '识别<b>暖通设计说明 / 设备表 / 风机单位风量耗功率计算书 / 耗电输热（冷）比计算书</b>：' +
        '按表头列名填<b>供暖与空调循环水泵性能参数、风机 Ws、集中供暖耗电输热比、空调耗电输冷（热）比</b>；' +
        '<b>水泵表只写冷冻 / 冷却 / 供暖循环泵，全能水处理器、过滤器、定压补水、冷却塔风机等非水泵设备不写入。</b>' +
        '文件只给风压和效率时，设计值按 <b>Ws=P/(3600·ηCD·ηF)</b> 算，风机限值按 <b>GB 50189-2015 表 4.3.22</b> 的系统形式补；' +
        '第 1 款每台风机设计值 ≤ 限值×0.8 给 2 分，第 2 款耗电输热（冷）比 ≤ 限值×0.8 给 3 分，多台全部满足才给分。' +
        '<b>耗电输热（冷）比只要填了负荷、温差、A、B、管长、α，限值和降低幅度就按 A(B+αΣL)/ΔT 和 (限值-设计值)/限值 自动算；设计值在空着时按 0.003096Σ(G·H/ηb)/ΣQ 从上面的水泵表自动补。</b>' +
        '<b>风机不写 P(Y)、S(Y)；K、X 开头优先填，没有 K/X 时再按原顺序填其他风机；风量只取大于 10000m³/h 的设备，风机表不自动增加行，超出模板 3 行不写入。</b>' +
        '<b>可多文件</b>：不同文件的风机、水泵、计算书会依次追加，模板行数不够自动加行；同一份内容重复导入会跳过。' +
        '<b>只填空行</b>，不清空你已填的内容；换文件请先点“清空表格”。';
    }
    if (IMP.id === '6.2.4') {
      return '识别<b>场地周边开敞空间 / 总平面说明 / 绿色专篇</b>：到城市公园绿地、居住区公园、广场的步行距离（≤300m 得 3 分），' +
        '到中型多功能运动场地的步行距离（≤500m 得 2 分），以及是否已建 / 规划。' +
        '得分按距离自动落到两款，可手动改。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '6.2.3') {
      return '识别<b>公共服务设施分析报告 / 配套公建说明</b>：住宅侧的幼儿园 / 小学 / 中学 / 医院 / 文化活动 / 老年人日间照料步行距离、500m 内商业设施种类；' +
        '公建侧的兼容公共服务功能种类、开放公共活动空间、充电桩车位占比、500m 社会公共停车场、场地是否封闭。' +
        '按满足项数自动落分（公建 3 项 5 分 / 5 项 10 分；住宅 4 项 5 分 / 6 项 10 分），可手动改。<b>只填空格</b>，请核对。';
    }
    if (IMP.id === '6.1.2' || IMP.id === '6.2.1') {
      return '识别<b>场地周边公共交通报告 / 交通分析</b>：公交站与轨道交通站的步行距离、线路名称、已建/规划，' +
        '800m 范围内线路数量，以及两张站点统计表。' +
        '<b>6.1.2 与 6.2.1 是同一份材料</b>，导一次两条一起填：6.1.2 按最近站点判 500m 内是否达标，6.2.1 填距离与线路数。' +
        '评分档位只给建议、不代填得分表。<b>只填空格</b>，请核对。';
    }
    if (!IMP_COL[IMP.id]) {
      return '本条没有「类型Ⅰ/Ⅱ/Ⅲ」分列：多个文件会依次识别、合并填入「评价要点」，' +
        '只填空格，同一项以后识别的文件为准。';
    }
    if (impMode() === 'merge') {
      return '所有文件按参数名合并后写入<b>「类型Ⅰ」</b>：只填空格，同一项以后识别的文件为准。';
    }
    return '按文件顺序占列：第 1 个→<b>类型Ⅰ</b>、第 2 个→<b>类型Ⅱ</b>、第 3 个→<b>类型Ⅲ</b>；' +
      '只写该列空格，不动你已填的内容；第 4 个起无处落位会被跳过。';
  }

  /* 识别面板卡片上提示读取警告、OCR 截断/失败页与 PDF 读取页数限制 */
  function impFileWarnList(f) {
    var ws = [], rawWarn = [];
    (f.warnings || []).forEach(function (w) { w = String(w == null ? '' : w).trim(); if (w) { ws.push(w); rawWarn.push(w); } });
    if (f.ocrCapped) {
      var needN = (f.ocrNeed && f.ocrNeed.length) || 0;
      var doneN = (f.ocrPages && f.ocrPages.length) || 0;
      ws.push('需要 OCR 的扫描页共 ' + needN + ' 页，本次只识别前 ' + doneN + ' 页（上限 ' + (f.ocrMax || 40) + ' 页）');
    }
    if (f.pages && f.read && f.read < f.pages) ws.push('这份 PDF 共 ' + f.pages + ' 页，本次只读了前 ' + f.read + ' 页');
    if (f.ocrFailed && f.ocrFailed.length && !/没识别出|未完成|识别失败|失败页|未能识别|OCR 失败/.test(rawWarn.join('；'))) {
      var failN = f.ocrFailed.reduce(function (n, x) {
        var a = +x.from || 0, b = +x.to || a;
        return n + (+x.count || Math.max(1, b - a + 1));
      }, 0);
      var ranges = f.ocrFailed.slice(0, 8).map(function (x) { return x.from === x.to ? String(x.from) : x.from + '-' + x.to; }).join('、');
      ws.push('扫描页有 ' + failN + ' 页未完成：第 ' + ranges + ' 页');
    }
    return ws;
  }

  function renderImpList() {
    var box = document.getElementById('impList');
    if (!box) return;
    if (!IMP.files.length) { box.innerHTML = ''; return; }
    box.innerHTML = IMP.files.map(function (f, i) {
      var cls = 'imp-i' + (f.status === 'ok' ? ' ok' : (f.status === 'err' ? ' err' : ''));
      var stTxt = f.status === 'ok' ? ('已识别 ' + f.hit + ' 项')
        : f.status === 'err' ? (f.err || '识别失败')
          : f.status === 'skip' ? (f.err || '跳过')
            : '待识别';
      var colTxt = IMP_COL[IMP.id] && IMP.scope !== 'load' && f.col >= 5 && f.col <= 7 ? ('类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][f.col - 5]) : '';
      var missTip = (f.miss && f.miss.length) ? ' title="未识别：' + esc(f.miss.join('、')) + '"' : '';
      var warns = impFileWarnList(f);
      return '<div class="' + cls + '">' +
        '<div class="imp-row">' +
        '<span class="no">' + (i + 1) + '</span>' +
        '<span class="nm" title="' + esc(f.path || f.name) + '">' + esc(f.name) + '</span>' +
        (colTxt ? '<span class="col">' + colTxt + '</span>' : '') +
        '<span class="st ' + (f.status === 'ok' ? 'ok' : f.status === 'err' ? 'err' : '') + '"' + missTip + '>' +
        esc(stTxt) + '</span>' +
        '<span class="rm" data-rm="' + i + '">移除</span></div>' +
        (warns.length ? '<div class="imp-warn">⚠ ' + esc(warns.join('；')) + '</div>' : '') +
        '</div>';
    }).join('');
  }

  function updateImpStat() {
    var el = document.getElementById('impStat');
    if (!el) return;
    if (IMP.busy) { el.innerHTML = '正在读取文件…'; return; }
    var ok = 0, miss = 0;
    IMP.files.forEach(function (f) { if (f.status === 'ok') ok++; miss += (f.miss ? f.miss.length : 0); });
    el.innerHTML = IMP.files.length
      ? ('共 <b>' + IMP.files.length + '</b> 个文件 · 成功 <b>' + ok + '</b>' +
        (miss ? ' · 未识别 <b>' + miss + '</b> 项' : ''))
      : '';
  }

  function openImp(id, scope) {
    var c = BY[id]; if (!c) return;
    scope = scope || '';
    IMP = { id: id, scope: scope, files: [], busy: false, snapshot: null, autoRun: false, ownerDoc: DOCS[ACTIVE] || null };
    var cur = document.getElementById('impCur');
    if (cur) {
      cur.textContent = c.id + '　' + String(c.title || '').slice(0, 26) +
        (id === '7.2.4' ? (scope === 'load' ? '　·　供暖空调全年计算负荷' : '　·　围护结构热工性能')
          : id === '7.2.7' ? (scope === 'aux' ? '　·　电力变压器 / 水泵、风机及其他电气装置节能评价' : '　·　照明功率设计值')
            : id === '7.2.8' ? '　·　建筑能耗表（供暖空调 / 照明 / 全年总能耗）'
            : '');
    }
    var hint = document.getElementById('impHint');
    if (hint) hint.innerHTML = impHintHTML();
    var modeRow = document.querySelector('#imp .imp-mode');
    if (modeRow) {
      var hideMode = !IMP_COL[id] || (id === '7.2.4' && scope === 'load');
      modeRow.hidden = hideMode;
      modeRow.style.display = hideMode ? 'none' : '';
    }
    var undo = document.getElementById('impUndo');
    if (undo) undo.disabled = true;
    document.getElementById('imp').hidden = false;
    renderImpList(); updateImpStat();
  }

  function closeImp() {
    var el = document.getElementById('imp');
    if (el) el.hidden = true;
  }

  function addImpPaths(paths, api) {
    api = api || window.GBApi || {};
    if (!api.readDocs) { toast('桌面版才支持本地识别'); return Promise.resolve(false); }
    var list = (paths || []).filter(Boolean);
    if (!list.length) return Promise.resolve(false);
    var myDoc = DOCS[ACTIVE] || null, myImp = IMP;
    IMP.busy = true; updateImpStat();
    return readDocsNow(list, api).then(function (r) {
      /* 读取大文件/OCR 期间可能切换报告或重新打开识别面板，结果只回原面板、原文档 */
      if ((DOCS[ACTIVE] || null) !== myDoc || IMP !== myImp) {
        myImp.busy = false; myImp.autoRun = false;
        return false;
      }
      (r && r.files ? r.files : []).forEach(function (f) {
        var hasText = !!(f.ok && f.text);
        /* 保留完整读取结果：kind/pages/pageStarts/warnings/ocrCapped/ocrFailed/key/images 等
           识别来源页码、警告提示和视觉读图都需要它们，不能只留 path/name/text */
        IMP.files.push(Object.assign({}, f, {
          path: f.path,
          name: f.name || String(f.path || '').split(/[\\/]/).pop(),
          text: f.text || '',
          status: hasText ? 'ready' : 'err',
          err: hasText ? '' : (f.error || (f.ok ? '文件里没读到文字（可能是扫描件，请换清晰版）' : '读取失败')),
          done: [], miss: [], col: 0, hit: 0
        }));
      });
      IMP.busy = false;
      renderImpList(); updateImpStat();
      /* 直接拖多个文件到卡片上：读完自动开始识别，不用再点一次 */
      if (IMP.autoRun) {
        IMP.autoRun = false;
        runImp();
      }
      return true;
    }).catch(function (err) {
      myImp.busy = false; myImp.autoRun = false;
      if ((DOCS[ACTIVE] || null) !== myDoc || IMP !== myImp) return false;
      renderImpList(); updateImpStat();
      toast('读取失败：' + ((err && err.message) || err));
      return false;
    });
  }

  function runImp() {
    if (!IMP.files.length) { toast('先把文件加进来'); return; }
    if (IMP.ownerDoc && IMP.ownerDoc !== (DOCS[ACTIVE] || null)) {
      toast('识别面板属于另一份报告标签，请切回原标签后再识别'); return;
    }
    var st = cs(IMP.id);
    /* 5.1.1 / 5.2.1 联动：撤销时要把两条的表格一起回滚；5.1.4 / 5.2.6 / 5.2.7 同理 */
    var cloneSnap = function (x) { return x ? JSON.parse(JSON.stringify(x)) : null; };
    /* 快照直接存整份条文状态（含表格、多表、防重哈希、得分与手选分），
       任何一种导入形态撤销后都能回到原样，避免逐项漏存 */
    var snapIds = sndIs(IMP.id) ? ['5.1.4', '5.2.6', '5.2.7']
      : luxIs(IMP.id) ? ['5.1.5', '7.2.7']
        : IA_TABLE[IMP.id] ? ['5.1.1', '5.2.1']
          : (IMP.id === '6.1.2' || IMP.id === '6.2.1') ? ['6.1.2', '6.2.1']
            : [IMP.id];
    var snaps = {};
    var provJobs = [];
    snapIds.forEach(function (sid) { snaps[sid] = cloneSnap(cs(sid)); });
    var impScoreBefore = scoreSnapStates(snapIds);
    IMP.snapshot = JSON.stringify({ full: 1, id: IMP.id, snaps: snaps });
    st.ev = st.ev || {};
    var mode = (IMP_COL[IMP.id] && !(IMP.id === '7.2.4' && IMP.scope === 'load')) ? impMode() : 'merge', ci = 0, total = 0, missN = 0, fullN = 0, dupN = 0, loadNewN = 0;
    var luxRes = null, luxFiles = 0, hvRes = null, thermRes = null, dayRes = null, r529Res = null, pbRes = null, loadRates = [], rates728 = [];
    var climDef712 = false;   /* 7.1.2 的 SCOP 限值是否因文件没说气候区而按夏热冬暖默认取 */
    IMP.files.forEach(function (f) {
      if (!f.text) return;
      var provBefore = recSnapBefore(snapIds);
      var eviPrev = REC_EVI_CTX;
      var eviCtx = { id: IMP.id, maps: {} };
      REC_EVI_CTX = eviCtx;
      var col = 5;
      if (mode === 'col') {
        if (ci > 2) { f.status = 'skip'; f.err = '超出 Ⅰ/Ⅱ/Ⅲ 三列，已跳过'; REC_EVI_CTX = eviPrev; return; }
        col = 5 + ci; ci++;
      }
      var set = {}, txt = normDocText(f.text), res, rowsN = 0, both = null;
      if (IMP.id === '5.2.10') res = rules5210(txt, set, true);
      else if (IMP.id === '7.2.8') {
        /* 一份文件一张表：表空了占空表，全满自动加表；不覆盖已有表 */
        var one8p = t728One(f.text, f.name);
        f._evi = one8p.evi || null;
        if (one8p.dup) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          f._dup = 0;
          res = one8p.res || { done: [], miss: ['建筑能耗表'], skipped: [], side: '' };
          rowsN = one8p.n || 0;
          if (one8p.rate != null) rates728.push(one8p.rate);
          set = {};      /* 已经按目标表写入，不能再合并回主表 */
        }
      }
      else if (IMP.id === '7.2.7' && IMP.scope === 'aux') {
        res = rules727aux(f.text, set);   /* 设备表按 Tab 列对位，必须用原文，规范化会把中文列名之间的 Tab 吃掉 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '8.2.2') {
        res = rules822(txt, set, true);      /* 年径流总量控制率 / 汇水区域表 / 调蓄回用设施表 */
        rowsN = res.hit || 0;
      }
      else if (sndIs(IMP.id)) {
        res = rulesSnd(txt, true);
        rowsN = res.n;
      }
      else if (luxIs(IMP.id)) {
        res = rulesLux(txt, true);
        rowsN = res.n;
        luxRes = res; luxFiles++;
      }
      else if (hvIs(IMP.id)) {
        res = rules516(f.text, true);
        rowsN = res.n;
        hvRes = res;
      }
      else if (thermIs(IMP.id)) {
        res = rules517(f.text);        /* 5.1.7 保留原文空格与 Tab */
        rowsN = res.n;
        thermRes = res;
      }
      else if (dayIs(IMP.id)) {
        res = rules528(f.text, true);        /* 5.2.8 采光/天然光统计表 */
        rowsN = res.n;
        dayRes = res;
      }
      else if (therm529Is(IMP.id)) {
        res = rules529(f.text, f.name, true);/* 5.2.9 自然通风 / 人工冷热源 */
        rowsN = res.n;
        r529Res = res;
      }
      else if (IMP.id === '5.2.11') {
        res = rules5211(txt, set, true);    /* 5.2.11 可调节遮阳面积比例与两张统计表 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '6.1.3') {
        res = rules613(txt, set);     /* 6.1.3 停车位 / 充电条件 / 无障碍停车位 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '6.1.4') {
        res = rules614(txt, set);     /* 6.1.4 自行车 / 非机动车停车位 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '6.1.2' || IMP.id === '6.2.1') {
        /* 同一份材料同时写 6.1.2 与 6.2.1（面板只填空格，不覆盖已填内容） */
        pbRes = pbApply(f.text, false, true);
        var pbC = (IMP.id === '6.1.2') ? pbRes.r1 : pbRes.r2;
        res = { done: pbC.done, miss: pbC.miss, skipped: [], side: '', hit: pbRes.n };
        rowsN = pbRes.n;
      }
      else if (IMP.id === '6.2.3') {
        res = rules623(txt, set, true);      /* 6.2.3 公共服务设施 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '6.2.4') {
        res = rules624(txt, set, true);      /* 6.2.4 开敞空间 / 运动场地 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '7.1.2') {
        res = rules712(f.text, set);   /* 7.1.2 供暖空调分区 / 冷热源设备表，按 Tab 列对位用原文 */
        rowsN = res.hit || 0;
        if (res.clim && res.clim.def) climDef712 = true;
      }
      else if (IMP.id === '7.1.6') {
        res = rules716(f.text, set, true);   /* 7.1.6 电梯 / 自动扶梯统计表，按 Tab 列对位用原文 */
        rowsN = res.hit || 0;
      }
      else if (IMP.id === '7.2.6') {
        res = rules726(f.text, set, true);   /* 7.2.6 风机 Ws / 水泵 / 耗电输热（冷）比 */
        rowsN = res.hit || 0;
      }
      else if (IA_TABLE[IMP.id]) {
        both = iaFillBoth(txt);
        res = (IMP.id === '5.1.1') ? both.r511 : both.r521;
        rowsN = (IMP.id === '5.1.1') ? both.n511 : both.n521;
        if (both.full) fullN++;
      }
      else if (IMP.id === '7.1.1') {
        /* 7.1.1 单独识别：只写自己的表，不再镜像 7.2.4；
           和单文件/拖拽一样先去重、再找空列，按文件顺序落类型Ⅰ/Ⅱ/Ⅲ */
        var h711 = textHash(normDocText(f.text || ''));
        var d711 = dupCol('7.1.1', h711);
        if (d711) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          var c711 = nextImpCol('7.1.1');
          if (!c711) { f.status = 'skip'; f.err = '类型Ⅰ/Ⅱ/Ⅲ三列都已填满，已跳过'; REC_EVI_CTX = eviPrev; return; }
          col = c711;
          res = rules711(txt, set, null, c711);
          rowsN = res.n;
          markImpCol(['7.1.1'], c711, f.name || '', h711);
        }
      }
      else if (IMP.id === '7.2.4' && IMP.scope === 'load') {
        /* 多文件负荷：每份文件写一张表，自动加表，不覆盖已有表；得分最后按最低降幅落 */
        var oneLoad = t724LoadOne(txt, f.name);
        f._evi = oneLoad.evi || null;
        if (oneLoad.dup) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          f._dup = 0;
          res = oneLoad.res || { done: [], miss: ['供暖空调全年计算负荷'], skipped: [], side: '' };
          rowsN = oneLoad.n || 0;
          if (oneLoad.gid) loadNewN++;
          if (oneLoad.rate != null) loadRates.push(oneLoad.rate);
          set = {};   /* 已经按目标表写入，不能再往主表 t3_ 覆盖 */
        }
      }
      else if (IMP.id === '7.2.4') {
        var h724 = textHash(normDocText(f.text || ''));
        var d724 = dupCol('7.2.4', h724);
        if (d724) {
          dupN++; f._dup = 1;
          res = { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '' };
          rowsN = 0; set = {};
        } else {
          var c724 = nextImpCol('7.2.4');
          if (!c724) { f.status = 'skip'; f.err = '类型Ⅰ/Ⅱ/Ⅲ三列都已填满，已跳过'; REC_EVI_CTX = eviPrev; return; }
          col = c724;
          res = rules724(txt, set, { col: c724, scope: IMP.scope, fillEmpty: true });
          if (res && (res.hit || (res.done && res.done.length))) markImpCol(['7.2.4'], c724, f.name || '', h724);
        }
      }
      else res = rules724(txt, set, { col: col, scope: IMP.scope, fillEmpty: true });
      /* 只填空格，不覆盖用户已填内容（与面板提示一致） */
      Object.keys(set).forEach(function (k) {
        var curV = st.ev[k];
        if (curV != null && String(curV).trim() !== '' && curV !== false) return;
        if (set[k] == null || set[k] === '') return;
        if (fillKeepRadioBlocked && fillKeepRadioBlocked(st, set, k)) return;
        st.ev[k] = set[k];
      });
      f.col = col;
      f.done = res.done || [];
      f.miss = res.miss || [];
      f.hit = (IA_TABLE[IMP.id] || sndIs(IMP.id) || luxIs(IMP.id) || hvIs(IMP.id) ||
        thermIs(IMP.id) || dayIs(IMP.id) || therm529Is(IMP.id) || IMP.id === '5.2.11' || IMP.id === '6.1.2' || IMP.id === '6.1.3' || IMP.id === '6.1.4' || IMP.id === '6.2.1' || IMP.id === '6.2.3' || IMP.id === '6.2.4' || IMP.id === '7.1.1' || IMP.id === '7.1.2' || IMP.id === '7.1.6' || IMP.id === '7.2.6' || IMP.id === '7.2.8') ? rowsN : ((res.hit != null) ? res.hit : f.done.length);
      f.status = f.hit ? 'ok' : 'err';
      if (!f.hit) f.err = IA_TABLE[IMP.id] ? '没有可追加的新行'
        : (sndIs(IMP.id) || luxIs(IMP.id) || hvIs(IMP.id) || thermIs(IMP.id) || dayIs(IMP.id) || therm529Is(IMP.id) || IMP.id === '5.2.11' || IMP.id === '6.1.2' || IMP.id === '6.1.3' || IMP.id === '6.1.4' || IMP.id === '6.2.1' || IMP.id === '6.2.3' || IMP.id === '6.2.4' || IMP.id === '7.1.1' || IMP.id === '7.1.2' || IMP.id === '7.1.6' || IMP.id === '7.2.6' || IMP.id === '7.2.8')
          ? '没有可填的新内容' : '没识别到本条参数';
      else f.err = '';
      if (f._dup) { f.status = 'skip'; f.err = '内容没变，已跳过'; }
      if (!f._evi) f._evi = eviCtx.maps;
      REC_EVI_CTX = eviPrev;
      total += (IA_TABLE[IMP.id] || sndIs(IMP.id) || luxIs(IMP.id) || hvIs(IMP.id) ||
        thermIs(IMP.id) || dayIs(IMP.id) || therm529Is(IMP.id) || IMP.id === '5.2.11' || IMP.id === '6.1.2' || IMP.id === '6.1.3' || IMP.id === '6.1.4' || IMP.id === '6.2.1' || IMP.id === '6.2.3' || IMP.id === '6.2.4' || IMP.id === '7.1.1' || IMP.id === '7.1.2' || IMP.id === '7.1.6' || IMP.id === '7.2.6' || IMP.id === '7.2.8') ? rowsN : f.done.length;
      missN += f.miss.length;
      if (f.status === 'ok' && f.hit) provJobs.push({ before: provBefore, f: f, res: res || {}, hit: f.hit, evi: f._evi || null });
    });
    REC_EVI_CTX = null;
    var postEvi711 = null;
    if (IMP.id === '7.1.1') {
      var evr711 = recEviWrap('7.1.1', function () { t711ApplyControl(st, total, true); });
      postEvi711 = evr711.evi;
    }
    if (IMP.id === '7.2.8' && total) {
      var minR8p = t728Rescore(st);
      LASTIMP = {
        id: IMP.id, name: IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件'),
        n: total, miss: [], skipped: [], side: '', appendOnly: false,
        note: '本次按文件逐份写入建筑能耗表，每个文件自动占一张表，已有表不覆盖；' +
          (minR8p != null ? '综合全部能耗表降低幅度最低 ' + t726Fmt(minR8p, 1) +
            '%，对应第 1 款 ' + t728ScoreFromRate(minR8p) + ' 分，' : '') + '请核对'
      };
    }
    if (IMP.id === '7.2.4' && IMP.scope === 'load' && total) {
      var minRateP = t724RescoreLoad(st);
    }
    var postEvi726 = null;
    if (IMP.id === '7.2.6' && total) {
      var evr726 = recEviWrap('7.2.6', function () { t726Recalc(st.ev, false, false); t726Score(st.ev, false); });
      postEvi726 = evr726.evi;
    }
    var impScoreAlert = scoreAlertText(impScoreBefore, snapIds);
    provJobs.forEach(function (j, ji) {
      var eviUse = j.evi || null;
      if (postEvi726 && ji === provJobs.length - 1) {
        var pm = postEvi726['7.2.6'] || {}, base = (eviUse && eviUse['7.2.6']) || {}, merged = {};
        Object.keys(base).forEach(function (k) { merged[k] = base[k]; });
        Object.keys(pm).forEach(function (k) { merged[k] = pm[k]; });
        eviUse = {};
        if (j.evi) Object.keys(j.evi).forEach(function (k) { if (k !== '7.2.6') eviUse[k] = j.evi[k]; });
        eviUse['7.2.6'] = merged;
      }
      if (postEvi711 && ji === provJobs.length - 1) {
        var p711 = postEvi711['7.1.1'] || {}, base711 = (eviUse && eviUse['7.1.1']) || {}, merged711 = {};
        Object.keys(base711).forEach(function (k) { merged711[k] = base711[k]; });
        Object.keys(p711).forEach(function (k) { merged711[k] = p711[k]; });
        var eviAll711 = {};
        if (eviUse) Object.keys(eviUse).forEach(function (k) { eviAll711[k] = eviUse[k]; });
        eviAll711['7.1.1'] = merged711;
        eviUse = eviAll711;
      }
      recProvAdd(snapIds, j.before, {
        name: j.f.name || '文件',
        text: j.f.text || '',
        meta: j.f,
        evi: eviUse,
        done: j.f.done || [],
        fails: j.res.fails || [],
        count: j.hit
      });
    });
    if (luxIs(IMP.id) && luxRes) {
      var nmLx = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var noteLx = '本次写入：5.1.5 照度（设计值/标准值）＋ 7.2.7 照度与 LPD（实际值 / 目标值，目标值按 GB/T 50034-2024 各表自动取值）';
      var handTx = [], refTx = [];
      (luxRes.rooms || []).forEach(function (r) {
        if (/楼梯间/.test(r.name)) return;
        var t = luxTarget(r.name);
        if (t == null && r.LPDt == null) handTx.push(r.name);
        else if (t != null && /活动室|寝室|睡眠区|多功能活动室|喂奶室/.test(r.name)) refTx.push(r.name + ' ' + t.toFixed(1));
      });
      if (refTx.length) noteLx += '；GB/T 50034-2024 表6.3.9未单列幼儿园这些房间，目标值按表6.3.3、6.3.9、6.3.15相近功能房间取：' + refTx.slice(0, 6).join('、') + (refTx.length > 6 ? ' 等' : '');
      if ((luxRes.rooms || []).some(function (r) { return /楼梯间/.test(r.name); })) noteLx += '；楼梯间 GB/T 50034-2024 表6.3.9、6.3.15 未单列，目标值留空不填；照度按表5.3.8教育建筑楼梯间 100 lx（UGR 22 / U0 0.40 / Ra 80）';
      if (handTx.length) noteLx += '；GB/T 50034-2024 目标值表没有这些房间，目标值需手填：' + handTx.slice(0, 6).join('、') + (handTx.length > 6 ? ' 等' : '');
      if ((luxRes.rooms || []).some(function (r) { return /喂奶室/.test(r.name); })) noteLx += '；喂奶室 GB/T 50034-2024 表5.3.8 未列，照度标准值按 JGJ 39-2016 表6.3.4 取 150 lx（UGR 19 / U0 0.6 / Ra 80）';
      if (luxRes.fix && luxRes.fix.length) {
        var fxL = luxRes.fix.map(function (f) { return f.room + ' ' + f.what + ' ' + f.from + '→' + f.to; });
        noteLx += '；识别值与规范值不同的 ' + fxL.length + ' 项已按 GB/T 50034-2024 改正：' + fxL.slice(0, 6).join('，') + (fxL.length > 6 ? ' 等' : '');
      }
      LASTIMP = { id: IMP.id, name: nmLx, n: total, miss: [], skipped: [], side: '', note: noteLx, appendOnly: false };
    }
    if (IMP.id === '7.2.7' && IMP.scope === 'aux') {
      var nmAux = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      LASTIMP = {
        id: IMP.id, name: nmAux, n: total, miss: [], skipped: [], side: '', appendOnly: false,
        note: '本次只写入下半段：电力变压器节能评价 + 水泵 / 风机及其他电气装置节能评价（只填空格），上面的照明功率设计值表未动，请核对'
      };
    }
    if (hvIs(IMP.id) && hvRes) {
      var nmHv = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var noteHv = '本次写入 5.1.6 房间温湿度 / 新风量（只填空格）';
      if (hvRes.noStd && hvRes.noStd.length) {
        noteHv += '；这些房间文件里只给了设计值，标准值需按 GB 50736-2012 表 3.0.2 手填：' +
          hvRes.noStd.slice(0, 6).join('、') + (hvRes.noStd.length > 6 ? ' 等' : '');
      }
      LASTIMP = { id: IMP.id, name: nmHv, n: total, miss: [], skipped: [], side: '', note: noteHv, appendOnly: false };
    }
    if (thermIs(IMP.id) && thermRes && total) {
      var nmT = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var noteT = '本次写入 5.1.7 屋顶 / 东外墙 / 西外墙内表面最高温度与限值（只填空格），请核对';
      if (thermRes.pad) noteT += '；报告没算到的格子已填“/”，不会再被另一份文件合并填入（换文件请先点“清空表格”）';
      LASTIMP = { id: IMP.id, name: nmT, n: total, miss: [], skipped: [], side: '', note: noteT, appendOnly: false };
    }
    if (dayIs(IMP.id) && dayRes && total) {
      var nmD = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var noteD = '本次写入 5.2.8 采光达标面积 / 总面积 / 达标比例，并按达标比例给出可判定的得分；只填空格，请核对';
      var no528 = [];
      var dayNames = { res: '住宅 300lx/8h', inner: '公建内区', base: '地下空间', main: '公建主要功能空间 4h/d' };
      ['res', 'inner', 'base', 'main'].forEach(function (k) { if (!(dayRes.blocks && dayRes.blocks[k] && dayRes.blocks[k].length)) no528.push(dayNames[k]); });
      if (no528.length) noteD += '；本文件没有包含的统计块：' + no528.join('、');
      var auto528 = (dayRes.done || []).filter(function (s) { return s.indexOf('自动加') >= 0 || s.indexOf('重算') >= 0 || s.indexOf('跳过') >= 0; });
      if (auto528.length) noteD += '；' + auto528.join('；');
      LASTIMP = { id: IMP.id, name: nmD, n: total, miss: [], skipped: [], side: dayRes.side || '', note: noteD, appendOnly: false };
    }
    if (therm529Is(IMP.id) && r529Res && total) {
      var nm29 = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var note29 = '本次写入 5.2.9 自然通风 / 人工冷热源汇总与结论得分；表格其余空行填“/”，避免两份报告合并，请核对';
      LASTIMP = { id: IMP.id, name: nm29, n: total, miss: [], skipped: [], side: r529Res.side || '', note: note29, appendOnly: false };
    }
    if (pbRes && total) {
      var nmPb = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var notePb = '本次同时写入 6.1.2（控制项，最近站点 ' + (pbRes.r1.dist == null ? '—' : pbRes.r1.dist + ' m') +
        '，判' + (pbRes.r1.ok ? '达标' : '不达标') + '）与 6.2.1（公交/轨道步行距离、800m 内线路数、站点表）；' +
        '6.2.1 得分表按距离 / 线路数自动填，可手动改，不影响明细';
      LASTIMP = { id: IMP.id, name: nmPb, n: total, miss: [], skipped: [], side: '', note: notePb, appendOnly: false };
    }
    if (IMP.id === '7.1.2' && total) {
      var nm712 = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var note712 = '本次读取 7.1.2 的冷 / 热负荷、空调形式（多联机 / 分体）、分区与分区控制、冷热源设备基础参数、变频说明、SCOP 设计值；' +
        '是 / 否只在文件写了做法时才勾；设备表只取设备编号 / 类型 / 台数 / 制冷量 / 制热量，不识别、不填性能系数列；' +
        '7.1.2 第 2 款只认 SCOP，限值按 GB 50189-2015 表 4.2.12 查（多台 / 多类型按冷量加权）；' +
        '冷热源机组表只放冷水机组 / 空气源热泵这类机组，多联机放电冷源设备表，两张表不混填；' +
        (climDef712 ? '文件没写建筑气候区，SCOP 限值已按夏热冬暖地区取（不在该气候区请改）；' : '') +
        '需按机组样本核对设计值';
      LASTIMP = { id: IMP.id, name: nm712, n: total, miss: [], skipped: [], side: '', note: note712, appendOnly: false };
    }
    if (IMP.id === '7.1.6' && total) {
      var nm716 = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var note716 = '本次读取 7.1.6 的电梯 / 自动扶梯设备型号、台数与节能性能、节能控制措施；' +
        '勾选只按文件里明确写到的措施（群控 / 并联、变频调速、能量回馈、感应启停、无人关灯、休眠、变频感应启动），' +
        '条文原文里的“应…”不算；简要说明只摘录文件写到的措施；台数与型号请按电梯样本核对';
      LASTIMP = { id: IMP.id, name: nm716, n: total, miss: [], skipped: [], side: '', note: note716, appendOnly: false };
    }
    if (IMP.id === '7.2.6' && total) {
      var nm726 = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : ((IMP.files[0] && IMP.files[0].name) || '文件');
      var note726 = '本次读取 7.2.6 的风机 Ws、供暖 / 空调循环水泵与耗电输热（冷）比；' +
        '第 1 款按每台风机设计值 ≤ 限值×0.8 给 2 分，第 2 款按耗电输热（冷）比 ≤ 限值×0.8 给 3 分，多台全部满足才给分；' +
        '耗电输热（冷）比的限值和降低幅度按前面的负荷 / 温差 / A / B / 管长 / α 自动算，设计值空着时按上面的水泵参数自动补；' +
        '风机限值按 GB 50189-2015 表 4.3.22 的系统形式补；除风机表外行数超出模板会自动加行；请核对';
      LASTIMP = { id: IMP.id, name: nm726, n: total, miss: [], skipped: [], side: '', note: note726, appendOnly: false };
    }
    if (IMP.id === '7.2.4' && IMP.scope === 'load' && (total || dupN)) {
      var nm724L = loadNewN ? (loadNewN + ' 个新文件') : (dupN + ' 个重复文件');
      var note724L = '本次按文件逐份写入供暖空调全年计算负荷表，每个文件自动占一张表，已有表不覆盖；已增加的表会保留';
      if (dupN) note724L += '；' + dupN + ' 个文件已经导入过，内容没变，已跳过';
      if (minRateP != null) note724L += '；综合全部负荷表按最低负荷降幅 ' + t726Fmt(minRateP, 1) + '% 计第 2 款得分';
      LASTIMP = { id: IMP.id, name: nm724L, n: total, miss: [], skipped: [], side: '', note: note724L, appendOnly: false };
    }
    if (LASTIMP && impScoreAlert) LASTIMP.scoreAlert = impScoreAlert;
    save();
    renderImpList(); updateImpStat();
    renderClauseIfCurrent(IMP.id);
    refreshTopNav();
    var undo = document.getElementById('impUndo');
    if (undo) undo.disabled = false;
    var impToast = function (msg) {
      toast(impScoreAlert ? ('得分提醒：' + impScoreAlert + '；' + msg) : msg);
    };
    if (sndIs(IMP.id)) {
      var nmS = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 ' + total + ' 项（5.1.4 / 5.2.6 / 5.2.7 同步' +
          (missN ? '，未识别 ' + missN + ' 项' : '') + '），请核对')
        : (nmS ? nmS + '没有可填的新内容（内容与表中已有的一致，或不是声环境报告）'
          : '没有可填的新内容（内容与表中已有的一致，或不是声环境报告）'));
      return;
    }
    if (luxIs(IMP.id)) {
      var nmL = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 ' + total + ' 项（5.1.5 / 7.2.7 同步' +
          (missN ? '，未识别 ' + missN + ' 项' : '') + '），请核对' +
          (luxRes && luxRes.q ? '；标准值已按 GB/T 50034-2024 核对，改动见上方识别备注' : '；5.1.5 的 UGR / 照度均匀度 / 显色指数文件里没有，需手填'))
        : (nmL ? nmL + '没有可填的新内容（内容与表中已有的一致，或不是照度计算书）'
          : '没有可填的新内容（内容与表中已有的一致，或不是照度计算书）'));
      return;
    }
    if (hvIs(IMP.id)) {
      var nmH5 = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 ' + total + ' 项（5.1.6 温湿度 / 新风量' + (missN ? '，未识别 ' + missN + ' 项' : '') + '），请核对' +
          (hvRes && hvRes.noStd && hvRes.noStd.length ? '；标准值文件里没给的需按 GB 50736-2012 手填' : ''))
        : (nmH5 ? nmH5 + '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明）'
          : '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明）'));
      return;
    }
    if (IA_TABLE[IMP.id]) {
      var oId = (IMP.id === '5.1.1') ? '5.2.1' : '5.1.1';
      var nm = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : '';
      var msg = total ? ('已追加：' + IMP.id + ' ' + total + ' 行，' + oId + ' 同步写入（原有内容保留）' +
        (missN ? '，未识别 ' + missN + ' 项' : '') + '，请核对')
        : (nm ? nm + '没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）'
          : '这些文件没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）');
      if (fullN) msg += '；有 ' + fullN + ' 个文件超出 5 行，多出来的房间没有写入（可删掉一行或清空后再导）';
      impToast(msg);
      return;
    }
    if (IMP.id === '7.2.6') {
      var nm726t = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : '';
      impToast(total
        ? ('已填入 7.2.6 的风机 / 水泵 / 耗电输热（冷）比 ' + total + ' 项' +
          (missN ? '，未识别 ' + missN + ' 项' : '') + '；两款得分已按 20% 降幅判定，请核对')
        : (nm726t ? nm726t + '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明 / 计算书）'
          : '没有可填的新内容（内容与表中已有的一致，或不是暖通设计说明 / 计算书）'));
      return;
    }
    if (IMP.id === '7.2.4') {
      var nm724 = IMP.files.length > 1 ? ('这 ' + IMP.files.length + ' 个文件') : '';
      if (IMP.scope === 'load') {
        impToast(total
          ? ('已把 ' + loadNewN + ' 个文件填入供暖空调全年计算负荷表（' + total + ' 项，自动增加表格，不覆盖已有表；已增加的表保留），热工表未动，请核对' +
            (dupN ? '；' + dupN + ' 个文件已经导入过，内容没变，已跳过' : ''))
          : (dupN ? ('这 ' + dupN + ' 个文件已经导入过，内容没变，已跳过')
            : (nm724 ? nm724 + '没有可填的新内容（内容与表中已有的一致，或不是负荷计算书）'
            : '没有可填的新内容（内容与表中已有的一致，或不是负荷计算书）')));
        return;
      }
      var part724 = '围护结构热工性能表';
      impToast(total
        ? ('已填入 ' + part724 + ' ' + total + ' 项' + (missN ? '，未识别 ' + missN + ' 项' : '') +
          '；另一张表未改动，请核对')
        : (nm724 ? nm724 + '没有可填的新内容（内容与表中已有的一致，或不是围护结构计算书）'
          : '没有可填的新内容（内容与表中已有的一致，或不是本条计算书）'));
      return;
    }
    if (IMP.id === '7.2.8' && total) {
      impToast('已按文件逐份写入建筑能耗表（' + total + ' 项，每个文件一张表），已增加的表保留，请核对' + (missN ? '；未识别 ' + missN + ' 项' : ''));
    } else {
      impToast(total ? ('已填入 ' + total + ' 项' + (missN ? '，未识别 ' + missN + ' 项' : '') + '，请核对') : '没有识别到可填内容');
    }
  }

  function undoImp() {
    if (!IMP.snapshot) return;
    if (IMP.ownerDoc && IMP.ownerDoc !== (DOCS[ACTIVE] || null)) {
      toast('这次导入发生在另一份报告标签，请切回原标签再撤销'); return;
    }
    var obj = null;
    try { obj = JSON.parse(IMP.snapshot); } catch (e) { return; }
    if (obj && obj.full) {
      /* 整份条文状态回滚：按快照把该条文（含联动条）的所有字段覆盖回去 */
      Object.keys(obj.snaps || {}).forEach(function (sid) {
        var cur = cs(sid), bak = obj.snaps[sid] || {};
        Object.keys(cur).forEach(function (k) { delete cur[k]; });
        Object.keys(bak).forEach(function (k) { cur[k] = bak[k]; });
      });
      save(); renderClauseIfCurrent(IMP.id); renderTopMid(); refreshTopNav();
    } else if (obj && obj.link) {
      cs('5.1.1').ev = obj.a;
      cs('5.2.1').ev = obj.b;
      save(); renderClauseIfCurrent(IMP.id);
    } else if (obj && obj.snd) {
      cs('5.1.4').ev = obj.a;
      cs('5.2.6').ev = obj.b.ev; cs('5.2.6').s = obj.b.s;
      cs('5.2.7').ev = obj.c.ev; cs('5.2.7').s = obj.c.s;
      save(); renderClauseIfCurrent(IMP.id);
    } else if (obj && obj.lux) {
      var c515 = cs('5.1.5'), c727 = cs('7.2.7');
      c515.ev = obj.a.ev || obj.a;
      if (obj.a.ins != null) c515.ins = obj.a.ins; else delete c515.ins;
      if (obj.a.luxIns != null) c515.luxIns = obj.a.luxIns; else delete c515.luxIns;
      c727.ev = obj.b.ev; c727.s = obj.b.s;
      if (obj.b.ins != null) c727.ins = obj.b.ins; else delete c727.ins;
      if (obj.b.luxIns != null) c727.luxIns = obj.b.luxIns; else delete c727.luxIns;
      save(); renderClauseIfCurrent(IMP.id); renderTopMid();
    } else if (obj && obj.single) {
      var cCur = cs(IMP.id);
      cCur.ev = obj.ev || {};
      if (obj.ins != null) cCur.ins = obj.ins; else delete cCur.ins;
      if (Object.prototype.hasOwnProperty.call(obj, 'tb724')) cCur.tb724 = obj.tb724; else delete cCur.tb724;
      if (Object.prototype.hasOwnProperty.call(obj, 'g724')) cCur.g724 = obj.g724; else delete cCur.g724;
      if (obj.luxIns != null) cCur.luxIns = obj.luxIns; else delete cCur.luxIns;
      if (Object.prototype.hasOwnProperty.call(obj, 's')) cCur.s = obj.s;
      if (Object.prototype.hasOwnProperty.call(obj, 'q')) cCur.q = obj.q;
      if (Object.prototype.hasOwnProperty.call(obj, 'ql')) cCur.ql = obj.ql;
      save(); renderClauseIfCurrent(IMP.id);
    } else {
      cs(IMP.id).ev = obj;
      save(); renderClauseIfCurrent(IMP.id);
    }
    IMP.snapshot = null;
    var undo = document.getElementById('impUndo');
    if (undo) undo.disabled = true;
    refreshTopNav();
    toast('已撤销本次导入');
  }

  function bindImp() {
    var el = document.getElementById('imp');
    if (!el) return;
    var on = function (id, fn) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', fn);
    };
    on('impClose', closeImp);
    on('impPick', function () {
      if (!(window.GBApi && window.GBApi.pickDocs)) { toast('桌面版才支持本地识别'); return; }
      window.GBApi.pickDocs().then(function (r) {
        if (r && r.ok && r.paths) addImpPaths(r.paths);
      });
    });
    on('impRun', runImp);
    on('impUndo', undoImp);
    on('impClear', function () {
      IMP.files = []; renderImpList(); updateImpStat();
      toast('列表已清空');
    });
    el.addEventListener('click', function (e) {
      var rm = e.target.closest && e.target.closest('[data-rm]');
      if (rm) { IMP.files.splice(+rm.getAttribute('data-rm'), 1); renderImpList(); updateImpStat(); return; }
      if (e.target.closest && e.target.closest('#impDrop')) {
        var pick = document.getElementById('impPick');
        if (pick) pick.click();
        return;
      }
      if (e.target === el) closeImp();          /* 点遮罩关闭 */
    });
    el.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'impMode') {
        var hint = document.getElementById('impHint');
        if (hint) hint.innerHTML = impHintHTML();
      }
    });
    el.addEventListener('dragover', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      var d = document.getElementById('impDrop');
      if (d) d.classList.add('on');
    });
    el.addEventListener('dragleave', function (e) {
      var d = document.getElementById('impDrop');
      if (d && !(e.relatedTarget && el.contains(e.relatedTarget))) d.classList.remove('on');
    });
    el.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation();
      var d = document.getElementById('impDrop');
      if (d) d.classList.remove('on');
      var fs = Array.prototype.slice.call(e.dataTransfer.files || []);
      var paths = fs.map(function (f) {
        try { return (window.GBApi && window.GBApi.pathOf) ? (window.GBApi.pathOf(f) || '') : (f.path || ''); }
        catch (err) { return ''; }
      }).filter(Boolean);
      if (!paths.length) { toast('读不到文件路径，请改用「选择文件」'); return; }
      addImpPaths(paths);
    });
  }

  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#evImport,.ev724-load-import,.ev727-aux-import') : null;
    if (!b) return;
    e.preventDefault();
    openImp(b.getAttribute('data-id'), b.getAttribute('data-scope') || '');
  });


  /* 「清空表格」：只清本条表格已填内容，不动表头与标准值；先确认，清空后 8 秒内可单步撤销 */
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#evClear,.ev724-clear-load,.ev727-aux-clear') : null;
    if (!b) return;
    e.preventDefault();
    var id = b.getAttribute('data-id') || '';
    var scope = b.getAttribute('data-scope') || '';
    var what = scope === 'load' ? ' 7.2.4 的供暖空调负荷表'
      : scope === 'aux' ? ' 7.2.7 的辅助表'
        : scope === 'thermal' ? ' 7.2.4 的围护结构热工性能表'
          : ' ' + id + ' 已填写的表格和识别内容';
    if (!window.confirm('确定清空' + what + '吗？\n清空后 8 秒内可点提示条上的「撤销」恢复。')) return;
    var undoMsg = '已清空' + (scope === 'load' ? ' 7.2.4 负荷表'
      : scope === 'aux' ? ' 7.2.7 辅助表'
        : scope === 'thermal' ? ' 7.2.4 热工表' : ' ' + id + ' 的表格内容');
    runUndoable(recLinkIds(id), function () { clearIATable(id, scope); }, undoMsg);
  });

  /* 拖拽：把文件拖到"评价要点"卡片（识别按钮所在卡片）上即可 */
  function hasFiles(e) {
    var dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
    return false;
  }
  function impZone(el) {
    if (!el || !el.closest) return null;
    var card = el.closest('.card');
    if (!card) return null;
    var impEl = card.querySelector('#evImport,.ev724-load-import');
    if (!impEl) return null;
    var sec = el.closest('[data-imp-scope]');
    var scope = sec ? (sec.getAttribute('data-imp-scope') || '') : (impEl.getAttribute('data-scope') || '');
    /* 7.2.4 两张表在卡片里上下排列：没落在具体表格上时，按落点上下判断，
       上半张归围护结构热工，下半张归供暖空调负荷，避免整张卡片都默认填热工。 */
    if (!sec && impEl.getAttribute('data-id') === '7.2.4') {
      var lh = card.querySelector('.ev-724-load-head');
      try {
        var er = el.getBoundingClientRect(), lr = lh ? lh.getBoundingClientRect() : null;
        if (lr && er && er.top >= lr.top) scope = 'load';
        else if (lr) scope = 'thermal';
      } catch (e2) { }
    }
    /* 7.2.7 也是上下两段：上半照明功率设计值，下半电力变压器 / 水泵风机 */
    if (!sec && impEl.getAttribute('data-id') === '7.2.7') {
      var ah = card.querySelector('.ev-727-aux-head');
      try {
        var er7 = el.getBoundingClientRect(), ar = ah ? ah.getBoundingClientRect() : null;
        scope = (ar && er7 && er7.top >= ar.top) ? 'aux' : 'lux';
      } catch (e3) { }
    }
    return { card: card, id: impEl.getAttribute('data-id'), scope: scope };
  }
  /* 拖动中途拿不到文件名，按 MIME 粗判是不是 .gbr 报告（与「拖入打开」的判断保持一致） */
  function looksReportDrag(e) {
    var it = e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0];
    if (!it) return false;
    var t = String(it.type || '');
    return !t || /json|text/i.test(t);
  }
  function clearDrag() {
    Array.prototype.forEach.call(document.querySelectorAll('.card.drag-on'), function (x) {
      x.classList.remove('drag-on');
    });
  }
  document.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    var z = impZone(e.target);
    if (z) { e.preventDefault(); z.card.classList.add('drag-on'); }
  });
  document.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    var z = impZone(e.target);
    /* .gbr 报告由「拖入打开」接管，这里不能再把 dropEffect 设成 none，否则系统会取消拖放 */
    if (!z && looksReportDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; clearDrag(); return; }
    e.preventDefault();
    if (z) { e.dataTransfer.dropEffect = 'copy'; z.card.classList.add('drag-on'); }
    else { e.dataTransfer.dropEffect = 'none'; clearDrag(); }
  });
  document.addEventListener('dragleave', function (e) {
    var z = impZone(e.target);
    if (!z) { clearDrag(); return; }
    if (!(e.relatedTarget && z.card.contains(e.relatedTarget))) z.card.classList.remove('drag-on');
  });
  document.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    var z = impZone(e.target);
    clearDrag();
    if (!z) { toast('请把文件拖到"评价要点"卡片上的识别按钮处'); return; }
    var id = z.id;
    /* 一次拖进来几个文件就识别几个：全部取路径，别再只拿第一个 */
    var fs = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
    var paths = fs.map(function (f) {
      try { return (window.GBApi && window.GBApi.pathOf) ? (window.GBApi.pathOf(f) || '') : (f.path || ''); }
      catch (err) { return ''; }
    }).filter(Boolean);
    if (!paths.length) { toast('读不到文件路径，请改用按钮选择文件'); return; }
    dropMany(id, paths, z.scope);
  });

  /* 拖进来的路径：直接识别，不弹面板。
     所有挂了「从文件识别填入」按钮的条文都按同一套走：一次拖多个 → 逐个读、逐份落位，
     最后只弹一条汇总提示；只有完全没有识别规则的条文才进面板。 */
  function dropMany(id, paths, scope, api) {
    if (!paths.length) return;
    scope = scope || '';
    api = api || window.GBApi || {};
    var myDoc = DOCS[ACTIVE] || null;
    var sameDoc = function () { return (DOCS[ACTIVE] || null) === myDoc; };
    if (paths.length === 1) { importFile(id, paths[0], scope); return; }
    if (!IMP_RULES[id] || !api.readDocs) {
      openImp(id, scope);
      IMP.autoRun = true;
      return addImpPaths(paths, api);
    }
    toast('正在读取 ' + paths.length + ' 个文件，请稍候…');
    return readDocsNow(paths, api).then(function (r) {
      if (!sameDoc()) { toast('识别期间已切换到其他标签，本次结果已丢弃；请回到原标签重新识别'); return; }
      var files = (r && r.files) || [], n = 0, oN = 0, okN = 0, fullN = 0, fails = [];
      /* 7.2.8 建筑能耗：一份文件一张表，表空了占空表，全满了自动加表 */
      if (id === '7.2.8') {
        var sc8Before = scoreSnapStates([id]);
        var ok8 = 0, n8 = 0, rates8 = [], names8 = [], dup8 = 0, jobs8 = [];
        files.forEach(function (f) {
          if (!f.ok || !f.text) {
            fails.push((f.name || String(f.path || '').split(/[\\/]/).pop() || '文件') + '：' + (f.error || '没读到文字'));
            return;
          }
          var beforeOne8 = recSnapBefore([id]);
          var one8 = t728One(f.text, f.name);
          if (one8.dup) { dup8++; return; }
          if (!one8.gid) { fails.push((f.name || '文件') + '：没识别到供暖空调 / 照明 / 全年总能耗数据'); return; }
          ok8++; n8 += one8.n || 0; names8.push(f.name || '文件');
          if (one8.rate != null) rates8.push(one8.rate);
          jobs8.push({ before: beforeOne8, f: f, one: one8 });
        });
        var st8 = cs(id), scMsg8 = '', minR8All = null, scoreAlert8 = '';
        if (ok8) {
          minR8All = t728Rescore(st8);
          jobs8.forEach(function (j) {
            recProvAdd([id], j.before, {
              name: j.f.name || '文件', text: j.f.text || '', meta: j.f, evi: j.one.evi || null,
              done: (j.one.res && j.one.res.done) || [], fails: (j.one.res && j.one.res.fails) || [], count: j.one.n || 0
            });
          });
          if (minR8All != null) {
            scMsg8 = '；综合全部能耗表最低降低幅度 ' + t726Fmt(minR8All, 1) + '%，对应第 1 款 ' + t728ScoreFromRate(minR8All) + ' 分';
          }
          scoreAlert8 = scoreAlertText(sc8Before, [id]);
        }
        if (!ok8 && !dup8 && !fails.length) fails.push('这批文件都没识别到建筑能耗数据');
        LASTIMP = { id: id, name: ok8 > 1 ? (ok8 + ' 个文件') : (names8[0] || '文件'), n: n8,
          miss: [], skipped: [], side: '', scoreAlert: scoreAlert8,
          note: '本次按文件逐份写入建筑能耗表，每个文件自动占一张表，已有表不覆盖；已增加的表会保留' +
            (minR8All != null ? '；综合全部能耗表最低降低幅度 ' + t726Fmt(minR8All, 1) + '% 控制第 1 款得分' : '') +
            (dup8 ? '；' + dup8 + ' 个重复文件已跳过' : ''),
          appendOnly: false };
        save(); renderClauseIfCurrent(id); refreshTopNav();
        var msg8;
        if (!ok8 && dup8) msg8 = '这 ' + dup8 + ' 个文件已经导入过，内容没变，已跳过';
        else if (!ok8) msg8 = '这 ' + paths.length + ' 个文件都没识别到建筑能耗' + (fails.length ? '（' + fails.join('；') + '）' : '');
        else msg8 = '已把 ' + ok8 + ' 个文件填入建筑能耗表（' + n8 + ' 项，每个文件自动占一张表，不覆盖已有表）' + scMsg8 + '，请核对';
        if (dup8 && ok8) msg8 += '；' + dup8 + ' 个重复文件已跳过';
        if (fails.length && ok8) msg8 += '；' + fails.length + ' 个文件没写入：' + fails.join('；');
        if (scoreAlert8) msg8 += '；得分提醒：' + scoreAlert8;
        toast(msg8);
        return;
      }
      /* 7.2.4 负荷表：多个文件每份自动占一张表，已有表不覆盖。 */
      if (id === '7.2.4' && scope === 'load') {
        var scLBefore = scoreSnapStates([id]);
        var okL = 0, nL = 0, ratesL = [], namesL = [], dupL = 0, jobsL = [];
        files.forEach(function (f) {
          if (!f.ok || !f.text) {
            fails.push((f.name || String(f.path || '').split(/[\\/]/).pop() || '文件') + '：' + (f.error || '没读到文字'));
            return;
          }
          var beforeOneL = recSnapBefore([id]);
          var oneL = t724LoadOne(f.text, f.name);
          if (oneL.dup) { dupL++; return; }
          if (!oneL.gid) {
            fails.push((f.name || '文件') + '：没识别到供暖空调负荷');
            return;
          }
          okL++; nL += oneL.n || 0; namesL.push(f.name || '文件');
          if (oneL.rate != null) ratesL.push(oneL.rate);
          jobsL.push({ before: beforeOneL, f: f, one: oneL });
        });
        var stL = cs(id), minRateLAll = null, scoreAlertL = '';
        if (okL) {
          minRateLAll = t724RescoreLoad(stL);
          jobsL.forEach(function (j) {
            recProvAdd([id], j.before, {
              name: j.f.name || '文件', text: j.f.text || '', meta: j.f, evi: j.one.evi || null,
              done: (j.one.res && j.one.res.done) || [], fails: (j.one.res && j.one.res.fails) || [], count: j.one.n || 0
            });
          });
          scoreAlertL = scoreAlertText(scLBefore, [id]);
        }
        LASTIMP = { id: id, name: okL > 1 ? (okL + ' 个文件') : (namesL[0] || '文件'), n: nL,
          miss: [], skipped: [], side: '', scoreAlert: scoreAlertL,
          note: '本次按文件逐份写入供暖空调全年计算负荷表，每个文件自动占一张表，已有表不覆盖；已增加的表会保留' +
            (minRateLAll != null ? '；综合全部负荷表最低负荷降幅 ' + t726Fmt(minRateLAll, 1) + '%（对应第 2 款 ' + t724ScoreFromRate(minRateLAll) + ' 分）' : '') +
            (dupL ? '；' + dupL + ' 个重复文件已跳过' : ''),
          appendOnly: false };
        save(); renderClauseIfCurrent(id); refreshTopNav();
        var msgL;
        if (!okL && dupL) msgL = '这 ' + dupL + ' 个文件已经导入过，内容没变，已跳过';
        else if (!okL) msgL = '这 ' + paths.length + ' 个文件都没识别到供暖空调负荷' + (fails.length ? '（' + fails.join('；') + '）' : '');
        else msgL = '已把 ' + okL + ' 个文件填入供暖空调全年计算负荷表（' + nL + ' 项，自动增加表格，不覆盖已有表），热工表未动，请核对';
        if (dupL && okL) msgL += '；' + dupL + ' 个文件已经导入过，内容没变，已跳过';
        if (fails.length && okL) msgL += '；' + fails.length + ' 个文件没写入：' + fails.join('；');
        if (scoreAlertL) msgL += '；得分提醒：' + scoreAlertL;
        toast(msgL);
        return;
      }
      var genIds = recLinkIds(id), scGenBefore = scoreSnapStates(genIds);
      var names = [], dups = [];
      var colRule = !!(IMP_COL[id] || id === '7.1.1') && !(id === '7.2.4' && scope === 'load');
      files.forEach(function (f) {
        if (!f.ok || !f.text) {
          fails.push((f.name || String(f.path || '').split(/[\\/]/).pop() || '文件') + '：' + (f.error || '没读到文字'));
          return;
        }
        var hash = textHash(normDocText(f.text || ''));
        /* 7.2.4 热工表 / 7.1.1 按类型Ⅰ/Ⅱ/Ⅲ分列：和单文件导入一样先去重、再找空列，不覆盖已有列 */
        /* 多文件拖入与面板保持一致：只填空格，已有/人工修改内容不覆盖 */
        var ctx = { replace: false, fillEmpty: true, quiet: true, scope: scope };
        if (colRule) {
          var dcol = dupCol(id, hash);
          if (dcol) {
            dups.push((f.name || '文件') + '（类型' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][dcol - 5] + ' 已导入过）');
            return;
          }
          var colX = nextImpCol(id);
          if (!colX) { fails.push((f.name || '文件') + '：类型Ⅰ/Ⅱ/Ⅲ三列都已填满，已跳过'); return; }
          ctx.col = colX;
        }
        var res = applyClauseImport(id, f.text, f.name, f, ctx);
        if (colRule) markImpCol([id], ctx.col, f.name || '', hash);
        okN++;
        names.push(f.name);
        if (res) { n += res.n || 0; oN += res.oN || 0; if (res.full) fullN++; }
      });
      /* 汇总成一条提示，别每个文件弹一次 */
      var scoreAlertGen = scoreAlertText(scGenBefore, genIds);
      if (LASTIMP && okN) {
        LASTIMP.name = okN > 1 ? (okN + ' 个文件') : (names[0] || '文件');
        LASTIMP.n = n;
        LASTIMP.note = (id === '7.2.7' && scope === 'aux')
          ? '本次只写入下半段：电力变压器节能评价 + 水泵、风机及其他电气装置节能评价（只填空格），上面的照明功率设计值表未动，请核对'
          : (okN > 1 ? ('共读取 ' + okN + ' 个文件，逐份写入') : '');
        if (scoreAlertGen) LASTIMP.scoreAlert = scoreAlertGen;
        save(); renderClauseIfCurrent(id); refreshTopNav();
      }
      var msg;
      if (!okN) {
        var why0 = [];
        if (dups.length) why0.push(dups.length + ' 个文件已经导入过，内容没变，已跳过' + (dups.length <= 3 ? '：' + dups.join('；') : ''));
        if (fails.length) why0.push(fails.join('；'));
        msg = '这 ' + paths.length + ' 个文件没有写入任何内容' + (why0.length ? '（' + why0.join('；') + '）' : '');
      }
      else if (sndIs(id)) msg = n
        ? ('已填入 ' + n + ' 项（5.1.4 / 5.2.6 / 5.2.7 同步，原有内容保留），请核对')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是声环境报告）');
      else if (id === '7.2.7' && scope === 'aux') msg = n
        ? ('已填入 ' + n + ' 项（电力变压器 / 水泵风机节能评价，原有内容保留），照明功率设计值表未动，请核对')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是电气设备表）');
      else if (luxIs(id)) msg = n
        ? ('已填入 ' + n + ' 项（5.1.5 / 7.2.7 同步，原有内容保留），请核对；标准值已按 GB/T 50034-2024 取值，改动见识别备注')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是照度计算书）');
      else if (therm529Is(id)) msg = n
        ? ('已填入 5.2.9：共读取 ' + okN + ' 份热舒适报告，逐份写行，请核对')
        : (okN + ' 份热舒适报告没有可填的新内容（内容与表中已有的一致，或不是热舒适报告）');
      else if (IA_TABLE[id]) msg = (n || oN) ? ('已追加：' + id + ' ' + n + ' 行' + ((id === '5.2.1') ? '（设计值 + PM 两张表）' : '') +
        '，' + ((id === '5.1.1') ? '5.2.1' : '5.1.1') + ' 同步 ' + oN + ' 行（原有内容保留），请核对') :
        (okN + ' 个文件都没有可追加的新行（内容与表中已有的一致，或没识别到房间数据）');
      else if (id === '7.2.4') msg = n
        ? (scope === 'load'
          ? ('已把 ' + okN + ' 个文件填入供暖空调全年计算负荷表（逐份写入主负荷表），围护结构热工表未动，请核对')
          : ('已按文件顺序填入 7.2.4 围护结构热工性能：类型Ⅰ/Ⅱ/Ⅲ 各占一列，负荷表未动，请核对'))
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或不是' +
          (scope === 'load' ? '负荷计算书' : '围护结构计算书') + '）');
      else msg = n
        ? ('已从 ' + okN + ' 个文件逐份填入 ' + n + ' 项，请核对')
        : (okN + ' 个文件没有可填的新内容（内容与表中已有的一致，或没识别到本条参数）');
      if (dups.length && okN) msg += '；' + dups.length + ' 个重复文件已跳过';
      if (fails.length && okN) msg += '；' + fails.length + ' 个文件没写入：' + fails.join('；');
      if (fullN) msg += '；表格已满 5 行，其余房间未写入';
      if (scoreAlertGen) msg += '；得分提醒：' + scoreAlertGen;
      toast(msg);
    }).catch(function (err) {
      if (!sameDoc()) return;
      toast('读取失败：' + ((err && err.message) || err));
    });
  }

  /* 5.2.11：可调节遮阳面积比例 = 可控遮阳调节措施面积 ÷ 有阳光直射的外窗和幕墙透明部分面积 × 100 */
  function t5211CalcPct(ev) {
    ev = ev || {};
    var aRaw = String(ev.m1_0 == null ? '' : ev.m1_0).replace(/,/g, '').trim();
    var bRaw = String(ev.m2_0 == null ? '' : ev.m2_0).replace(/,/g, '').trim();
    if (!aRaw || !bRaw) return '';
    var a = parseFloat(aRaw), b = parseFloat(bRaw);
    if (!isFinite(a) || !isFinite(b) || a <= 0 || b < 0) return '';
    var pct = Math.round(Math.max(0, Math.min(100, b / a * 100)) * 100) / 100;
    return String(pct);
  }

  function renderClause(id) {    var c = BY[id];
    if (!c) return go('#/');
    var s = cs(id), ch = CHMAP[c.ch], idx = ORDER.indexOf(id);
    if (id === '5.2.11' && s && s.ev) {
      var pct5211 = t5211CalcPct(s.ev);
      if (pct5211 !== '' && String(s.ev.m2_1 == null ? '' : s.ev.m2_1) !== pct5211) s.ev.m2_1 = pct5211;
    }
    var h = '';

    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      '<a data-go="#/c/' + c.ch + '">' + c.ch + ' ' + ch.name + '</a><span class="sep">/</span>' +
      '<span>' + c.id + '</span></div>';

    /* 条文 */
    h += '<div class="card clause-top"><div class="card-bd"><div class="clause-title">' +
      '<span class="no">' + c.id + '</span>' + esc(c.title) +
      '<span class="badge ' + (c.type === 'control' ? 'ctl' : c.type === 'bonus' ? 'bo' : c.type === 'note' ? 'no' : 'sc') + '">' +
      (c.type === 'control' ? '控制项' : c.type === 'bonus' ? '加分项' : c.type === 'note' ? '一般规定' : '评分项') + '</span>' +
      (c.full ? '<span class="badge sc">满分 ' + c.full + ' 分</span>' : '') +
      (c.preNo ? '<span class="badge no">预评价阶段不得分</span>' : '') + '</div>' +
      '<div class="row-flex" style="margin-top:14px">' +
      '<a class="btn sm primary" id="btnExp">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 ' + c.id + ' 条条文说明</span>' +
      '<div class="cf-mid" style="margin-left:auto">' +
      '<a class="btn sm ghost" id="btnPrev"' + (idx <= 0 ? ' style="opacity:.4;pointer-events:none"' : '') + '>← 上一条</a>' +
      '<a class="btn sm accent" id="btnBack" title="回到本章得分表并定位本条">↑ 回到得分表</a>' +
      '<a class="btn sm ghost" id="btnNext"' + (idx >= ORDER.length - 1 ? ' style="opacity:.4;pointer-events:none"' : '') + '>下一条 →</a>' +
      '</div>' +
      '</div></div></div>';

    /* 达标 / 得分自评 */
    h += '<div class="card" id="selfCard"><div class="card-hd"><h2>' +
      (c.type === 'control' ? '达标自评' : c.type === 'note' ? '一般规定' : '得分自评') + '</h2>' +
      '<span class="spacer"></span>';
    if (c.type !== 'control' && !c.preNo && c.type !== 'note') {
      h += '<span class="pill" id="clausePill">本条自评得分 ' + clauseAuto(id) + ' / ' + clauseCap(c) + '</span>';
    }
    h += '</div><div class="card-bd">';

    if (c.type === 'control') {
      var cv2 = ctlVal(id);
      h += '<div class="ctl-pick" data-ctl="' + id + '">' +
        '<span class="seg-i' + (cv2 === 'u' ? ' on-u' : '') + '" data-v="u"><i>' + (cv2 === 'u' ? '√' : '□') + '</i>待确认</span>' +
        '<span class="seg-i' + (cv2 === 'y' ? ' on-y' : '') + '" data-v="y"><i>' + (cv2 === 'y' ? '√' : '□') + '</i>达标</span>' +
        '<span class="seg-i' + (cv2 === 'n' ? ' on-n' : '') + '" data-v="n"><i>' + (cv2 === 'n' ? '√' : '□') + '</i>不达标</span>' +
        '<span class="ctl-tip">对照下方"评价要点"逐项确认后选择「达标」或「不达标」；未确认时保持「待确认」，不计入基础分。</span></div>';
    } else if (c.type === 'note') {
      h += '<div class="ev-note"><b>说明</b><span>本条为本章一般规定，不单独评分，亦不作达标判定。</span></div>';
    } else if (c.preNo) {
      h += '<div class="ev-note"><b>提示</b><span>本条在预评价阶段不计分，评价阶段方予评分。</span></div>';
    } else if (c.st && c.st.r.length) {
      h += scoreTableHTML(c, id);
      var filledN = 0, pickMax = 0;
      (s.s || []).forEach(function (v) {
        if (v !== '' && v != null && num(v) > 0) { filledN++; if (num(v) > pickMax) pickMax = num(v); }
      });
      if (clauseExclusive(c) && filledN > 1) {
        h += '<div class="ev-note no-print">' +
          '<b>提示</b><span>本条各款只能选其一，当前有 ' + filledN + ' 款填了分（已按合计 ' + clauseRaw(id) +
          ' 分计）。建议只保留最高的 ' + r1(pickMax) + ' 分。</span>' +
          '<a class="btn sm" id="fixExc" data-cl="' + id + '">仅保留最高分</a></div>';
      } else if (clauseRaw(id) > clauseCap(c) && !sumCapType(c)) {
        h += '<div class="ev-note err"><b>提示</b>' +
          '<span>各款合计 ' + clauseRaw(id) + ' 分，超过本条满分 ' + clauseCap(c) + ' 分，已按满分计入。</span></div>';
      }
      h += '<div class="hint">点击<b>分值标签</b>填入分值，再点取消；也可在「自评得分」直接输入。' +
        (SPECIAL[c.id] && SPECIAL[c.id].mode === 'range'
          ? '<b>连续分档：降低 10% 得 10 分，之后每降 1% 加 1 分，最高 30 分，可选 0 或 10~30。</b>'
          : RANGE_ROWS[c.id]
            ? '<b>连续分档，自评得分框可填区间内任意整数</b>（见格内提示）。'
            : '<b>每款只能填该款分值</b>（见格内提示）。') +
        (SPECIAL[c.id] && SPECIAL[c.id].mode === 'min'
          ? '<b style="color:var(--gold)">本条须所有涉及的冷热源机组都满足要求才给分；不同机组对应不同档位时，按"就低不就高"取最低档作为本条得分。</b>'
          : SPECIAL[c.id] && SPECIAL[c.id].mode === 'min12'
            ? '<b style="color:var(--gold)">多栋楼综合按最低一栋计分：第 1、2 款各自按全部楼栋取最低，两款都有分时再取较低分，不取平均。一般一栋楼只填对应的一款，只填一款时按该款计分。</b>'
          : SPECIAL[c.id] && SPECIAL[c.id].mode === 'btAvg'
            ? '<b style="color:var(--gold)">住宅表与公建表分别评价；只填一张就按该表计分，两张都填取两张表得分的平均值，不再取最大值。</b>'
          : SPECIAL[c.id] && SPECIAL[c.id].mode === 'avgTables'
            ? '<b style="color:var(--gold)">按结构类型分别评价：混凝土结构、钢结构、混合结构三张表任选相应的一张填写；混合结构按混凝土结构部分与钢结构部分取平均值。</b>'
          : SPECIAL[c.id] && SPECIAL[c.id].mode === 'max'
            ? '<b style="color:var(--gold)">各款对应不同工况，只能选其中一款填写；填了一款，其余款自动清零，本条得分即所选那一款的得分。</b>'
          : SPECIAL[c.id] && SPECIAL[c.id].mode === 'avg12'
            ? '<b style="color:var(--gold)">第 1、2、3 款都可以填写；已填的款取平均值后四舍五入，只填一款时按该款计分。第 3 款只在报告明确有混合工况时自动填入，没有混合工况留空，可手填。</b>'
          : clauseExclusive(c)
            ? '<b style="color:var(--gold)">本条各款为' + (c.id === '5.2.9' ? '不同工况，只能选其一' : '任选其一') + '，填一款会自动清空其他款。</b>'
            : '同一款的多个选项按"择一满足"填写。') + '</div>';
    } else {
      h += '<div style="font-size:13px;color:var(--ink-3)">本条无分项评价内容。</div>';
    }
    h += '</div></div>';

    /* 识别来源追溯：折叠面板，不参与 Word 导出 */
    h += recProvPanel(id, s);

    /* 评价要点 */
    if (c.ev && c.ev.length) {
      h += '<div class="card"><div class="card-hd"><h2>评价要点</h2>' +
        '<span class="sub">灰底处可填写，其余为固定要求</span><span class="spacer"></span>' +
        (IMP_RULES[c.id] ? '<a class="btn sm ghost no-print" id="evImport" data-id="' + c.id + '"' +
          (c.id === '7.2.4' ? ' data-scope="thermal"' : c.id === '7.2.7' ? ' data-scope="lux"' : '') + ' ' +
          'title="' + (c.id === '7.2.4'
            ? '只识别上方的围护结构热工性能表，不会改动供暖空调全年计算负荷表；可多文件按类型Ⅰ/Ⅱ/Ⅲ分列'
            : c.id === '7.2.7'
              ? '只识别上面的照明功率设计值表（照度 / 照明功率密度），不会改动下面的电力变压器、水泵风机节能评价表；可多文件'
              : c.id === '7.2.8'
                ? '识别建筑能耗计算书里的供暖空调系统能耗 / 照明系统能耗 / 单位面积全年总能耗 / 能耗降低幅度；一份文件一张表，多文件自动增加表格，已有表不覆盖'
                : c.id === '8.2.2'
                  ? '识别年径流总量控制率计算书 / 海绵城市专项设计：控制率、目标控制雨量、汇水总面积、目标控制外排量，以及汇水区域表和调蓄回用设施表；多文件逐行追加，表满了自动加行'
                  : '支持 Word(.docx/.doc/.wps)、文字版 PDF、Excel(.xlsx/.xls/.et/.csv)、图片、CAD 图纸(.dwg/.dxf)、文本；文件可直接拖到本张卡片上，本机离线识别后自动填入，可一次拖多个') + '">' +
          (c.id === '7.2.4' ? '识别围护结构热工性能（可多文件）' : c.id === '7.2.7' ? '识别照明功率设计值（可多文件）' : '从文件识别填入（可多文件）') + '</a>' +
          (impClearIs(c.id) ? '<a class="btn sm ghost no-print" id="evClear" data-id="' + c.id + '"' +
            (c.id === '7.2.4' ? ' data-scope="thermal"' : '') +
            ' title="' + (c.id === '7.2.4' ? '只清空上面的围护结构热工性能表，下面的供暖空调全年计算负荷表保留' : c.id === '7.2.7' ? '只清空上面的照明功率设计值表（照度 / 照明功率密度），下面的电力变压器、水泵风机表保留' : c.id === '6.1.4' ? '清空 6.1.4 的自行车/非机动车停车位识别内容' : (c.id === '6.2.1' || c.id === '6.1.2') ? '清空 6.1.2 / 6.2.1 的公共交通识别内容（两条一起清）' : c.id === '6.2.3' ? '清空 6.2.3 的公共服务设施识别内容与得分' : c.id === '6.2.4' ? '清空 6.2.4 的开敞空间识别内容与得分' : c.id === '7.1.1' ? '清空 7.1.1 的节能设计识别内容' : c.id === '7.1.2' ? '清空 7.1.2 的供暖空调分区与冷热源设备识别内容' : c.id === '8.2.2' ? '清空 8.2.2 的年径流总量控制率、两张雨水表与得分' : hvIs(c.id) ? '清空 5.1.6 表格内容（含识别新增的行和自动填的标准值），表头保留' : (thermIs(c.id) ? '清空 5.1.7 表格内容（内表面最高温度、标准限值和判定），表头保留' : '清空下方表格里已填的内容（识别时自动加出来的行一并收掉），表头与标准值不动')) + '">' + ((c.id === '6.1.4' || c.id === '6.2.1' || c.id === '6.1.2' || c.id === '6.2.3' || c.id === '6.2.4' || c.id === '7.1.1' || c.id === '7.1.2') ? '清空识别内容' : '清空表格') + '</a>' : '') : '') +
        '</div><div class="card-bd">' +
        impBanner(c.id) + (c.id === '7.1.1' ? '<div id="t711FailBox">' + t711FailBannerInner(s) + '</div>' : '') +
        evalHTML(c, s) + '</div></div>';
    }

    /* 证明材料 */
    h += '<div class="card"><div class="card-hd"><h2>证明材料</h2><span class="sub">' +
      esc(c.mtT || '建议提交材料及技术要求：') + '</span></div><div class="card-bd">';
    if (c.mt && c.mt.length) {
      /* 模板里同一「材料名称」占一个单元格、技术要求在该格里分多段（如 7.2.2 地下空间
         开发利用计算书 3 段、4.2.9 建筑设计说明 4 段）：解析时被拆成多行，后几行名称
         还会被截断（"地下空间开发利用计算"）。这里按模板并回去：名称与复选框都用
         rowspan 跨行，技术要求按段分行显示；名称相同但技术要求都为空的是模板里真正的
         两行（如 7.2.8 施工图设计说明 2 行），保持独立 */
      var mtCont = [], mtSpan = [];
      (function () {
        var i, k, q, hasTxt;
        for (i = 0; i < c.mt.length; i++) { mtCont[i] = false; mtSpan[i] = 1; }
        i = 0;
        while (i < c.mt.length) {
          var nm0 = String(c.mt[i].n || '').trim();
          k = i + 1;
          if (nm0) {
            while (k < c.mt.length) {
              var nm1 = String(c.mt[k].n || '').trim();
              if (nm1 && (nm1 === nm0 || nm0.indexOf(nm1) === 0)) k++;
              else break;
            }
          }
          hasTxt = false;
          for (q = i; q < k; q++) if (String(c.mt[q].r || '').trim()) { hasTxt = true; break; }
          if (k - i > 1 && hasTxt) {
            mtSpan[i] = k - i;
            for (q = i + 1; q < k; q++) mtCont[q] = true;
            i = k;
          } else i = i + 1;
        }
      })();
      h += '<p class="mat-tip">请核对技术要点，并在"是否提供"列勾选 √。</p>' +
        '<div class="scroll-x"><table class="tbl"><thead><tr>' +
        '<th style="width:32%">材料名称</th><th>技术要求</th><th class="num" style="width:92px">是否提供</th>' +
        '</tr></thead><tbody>';
      c.mt.forEach(function (m, i) {
        if (mtCont[i]) return;
        var span = mtSpan[i] || 1;
        var on = s.mt && s.mt[i];
        /* 模板里一个材料占几行就是几个技术要点单元格：名称格与「是否提供」格纵向合并，
           技术要点每行各自一格（8.2.6 环评报告两行、7.2.2 地下空间计算书三行） */
        var segs = [];
        for (var q = i; q < i + span; q++) {
          String(c.mt[q].r || '').split('\n').forEach(function (pg) {
            var t2 = String(pg).trim();
            if (t2) segs.push(t2);
          });
        }
        if (!segs.length) segs.push('');
        var rs = segs.length > 1 ? ' rowspan="' + segs.length + '"' : '';
        segs.forEach(function (pg, k) {
          h += '<tr>' +
            (k === 0 ? '<td' + rs + '>' + esc(m.n) + '</td>' : '') +
            '<td style="font-size:12.5px;color:var(--ink-2)">' + esc(pg) + '</td>' +
            (k === 0 ? '<td class="num"' + rs + '><span class="cbx' + (on ? ' on' : '') + '" data-k="mt" data-i="' + i + '"' +
              (segs.length > 1 ? ' data-span="' + span + '"' : '') +
              (m.loc != null ? ' data-loc="' + esc(m.loc) + '"' : '') + '></span></td>' : '') +
            '</tr>';
        });
      });
      h += '</tbody></table></div>';
    } else {
      h += '<div class="ev-note"><b>提示</b><span>本条无标准推荐材料清单，请在下方"实际提交材料"中按实际填写。</span></div>';
    }
    h += '</div></div>';

    /* 实际提交材料 */
    h += '<div class="card"><div class="card-hd"><h2>实际提交材料</h2>' +
      '<span class="sub">填写材料名称与查阅路径（图纸注明图名、图号）</span><span class="spacer"></span>' +
      '<a class="btn sm no-print" id="addRow">+ 增加一行</a></div><div class="card-bd tight"><div class="scroll-x">' +
      '<table class="tbl att-table"><thead><tr><th style="width:34%">路径</th><th style="width:44%">图名 / 文件名</th>' +
      '<th style="width:16%">图号</th><th class="no-print" style="width:54px"></th></tr></thead><tbody>';
    s.att.forEach(function (row, i) {
      h += '<tr>';
      ['路径（如：02 建筑设计/施工图）', '文件名（如：建筑设计总说明）', '图号（如 JS-A-01）'].forEach(function (ph, ci) {
        var al = (c.att[i] || [])[ci];
        h += '<td><input data-k="att" data-r="' + i + '" data-c="' + ci + '"' +
          (al != null ? ' data-loc="' + esc(al) + '"' : '') + ' value="' + esc(row[ci] || '') +
          '" placeholder="' + ph + '"></td>';
      });
      h += '<td class="no-print" style="text-align:center"><span class="del-row" data-r="' + i +
        '" style="cursor:pointer;color:var(--danger);font-size:12px">删除</span></td></tr>';
    });
    h += '</tbody></table></div></div></div>';

    /* 底部操作条：左=条文说明，中=上一条/回到得分表/下一条 */
    h += '<div class="clause-foot no-print">' +
      '<div class="cf-left">' +
      '<a class="btn sm primary" id="btnExp2">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 ' + c.id + ' 条条文说明</span>' +
      '</div>' +
      '<div class="cf-mid">' +
      '<a class="btn sm ghost" id="btnPrev2"' + (idx <= 0 ? ' style="opacity:.4;pointer-events:none"' : '') + '>← 上一条</a>' +
      '<a class="btn sm accent" id="btnBack2" title="回到本章得分表并定位本条">↑ 回到得分表</a>' +
      '<a class="btn sm ghost" id="btnNext2"' + (idx >= ORDER.length - 1 ? ' style="opacity:.4;pointer-events:none"' : '') + '>下一条 →</a>' +
      '</div>' +
      '<div class="cf-right"></div>' +
      '</div>';

    view.innerHTML = h;
    autoSizeAll(view);
    if (SEARCH_HIT && SEARCH_HIT.id === id) focusHit(SEARCH_HIT.kw);
  }

  /* 多行填空自适应高度：内容全部显示、无内滚动条 */
  function autoSize(el) {
    el.style.height = 'auto';
    el.style.height = Math.max(34, el.scrollHeight + 2) + 'px';
  }
  /* 说明框字数胶囊：正常灰、接近上限（≥90%）橙、超限红底白字带 ⚠ */
  function taPill(n, max) {
    var over = max > 0 && n > max;
    var near = !over && max > 0 && n >= Math.ceil(max * 0.9);
    var text;
    if (over) text = '⚠ ' + n + ' / ' + max + ' 字 · 超 ' + (n - max) + ' 字';
    else if (n === max && max > 0) text = n + ' / ' + max + ' 字 · 已满';
    else if (near) text = n + ' / ' + max + ' 字 · 还剩 ' + (max - n) + ' 字';
    else text = n + ' / ' + max + ' 字以内';
    return { over: over, near: near, text: text };
  }
  function taCount(ta) {
    var el = ta.nextElementSibling;
    if (!el || !el.classList || !el.classList.contains('ta-count')) return;
    var max = parseInt(el.getAttribute('data-max') || '0', 10) || 0;
    var n = String(ta.value || '').replace(/\r/g, '').length;
    var r = taPill(n, max);
    var pill = el.querySelector('.ta-pill');
    if (pill) pill.textContent = r.text;
    el.classList.toggle('over', r.over);
    el.classList.toggle('near', r.near);
    el.title = r.over ? ('已输入 ' + n + ' 字，超出要求 ' + (n - max) + ' 字')
      : ('已输入 ' + n + ' 字 / 要求 ' + max + ' 字以内');
  }
  function autoSizeAll(root) {
    (root || document).querySelectorAll('textarea.ta-fill, textarea.big').forEach(autoSize);
    (root || document).querySelectorAll('textarea.big').forEach(taCount);
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.tagName === 'TEXTAREA' && (t.classList.contains('ta-fill') || t.classList.contains('big'))) autoSize(t);
    if (t.tagName === 'TEXTAREA' && t.classList.contains('big')) taCount(t);
    if (t.classList.contains('fill-in')) t.size = Math.max(5, t.value.length + 2);
  });

  /* 中文输入框按字数撑宽（行内填空） */
  function sizeInline(root) {
    (root || document).querySelectorAll('input.fill-in').forEach(function (el) {
      el.size = Math.max(5, (el.value || '').length + 2);
    });
  }

  /* ================= 条文搜索（Ctrl+F） ================= */
  var SEARCH_IDX = null, SEARCH_HIT = null, SR_ACTIVE = -1, SR_ROWS = [];

  function buildIndex() {
    if (SEARCH_IDX) return SEARCH_IDX;
    function addTableText(tb, segs) {
      if (!tb) return;
      if (tb.t) segs.push({ k: 'ev', s: tb.t });
      if (tb.title) segs.push({ k: 'ev', s: tb.title });
      (tb.h || []).forEach(function (cell) {
        if (cell && cell.v) segs.push({ k: 'ev', s: cell.v });
        (cell && cell.items || []).forEach(function (it) { if (it) segs.push({ k: 'ev', s: it }); });
        (cell && cell.parts || []).forEach(function (pt) { if (pt && pt.v) segs.push({ k: 'ev', s: pt.v }); });
      });
      (tb.r || []).forEach(function (row) {
        (row || []).forEach(function (cell) {
          if (cell && cell.v) segs.push({ k: 'ev', s: cell.v });
          (cell && cell.items || []).forEach(function (it) { if (it) segs.push({ k: 'ev', s: it }); });
          (cell && cell.parts || []).forEach(function (pt) { if (pt && pt.v) segs.push({ k: 'ev', s: pt.v }); });
        });
      });
    }
    var out = [];
    CS.forEach(function (c) {
      var segs = [];
      segs.push({ k: 'title', s: c.title || '' });
      (c.ev || []).forEach(function (b) {
        if (b.t === 'p') segs.push({ k: 'ev', s: b.v || '' });
        else if (b.t === 'mix') segs.push({ k: 'ev', s: (b.parts || []).map(function (x) { return x.v || ''; }).join('') });
        else if (b.t === 'opts') {
          if (b.q) segs.push({ k: 'ev', s: b.q });
          (b.items || []).forEach(function (it) { segs.push({ k: 'ev', s: it }); });
        } else if (b.t === 'tb') {
          (b.h || []).forEach(function (x) { if (x && x.v) segs.push({ k: 'ev', s: x.v }); });
          (b.r || []).forEach(function (row) {
            (row || []).forEach(function (cl) { if (cl && cl.v) segs.push({ k: 'ev', s: cl.v }); });
          });
          (b.more || []).forEach(function (tb) { addTableText(tb, segs); });
        }
      });
      (c.mt || []).forEach(function (m) { segs.push({ k: 'mt', s: (m.n || '') + ' ' + (m.r || '') }); });
      var st = c.st || {};
      (st.h || []).forEach(function (x) { if (x && x.v) segs.push({ k: 'st', s: x.v }); });
      (st.r || []).forEach(function (row) {
        (row || []).forEach(function (cl) {
          if (cl && cl.v && String(cl.v).replace(/[\d.\s]/g, '')) segs.push({ k: 'st', s: cl.v });
        });
      });
      (st.more || []).forEach(function (tb) { addTableText(tb, segs); });
      (c.more || []).forEach(function (tb) { addTableText(tb, segs); });
      (c.ex || []).forEach(function (t) { if (t) segs.push({ k: 'ex', s: String(t).replace(/<[^>]+>/g, '') }); });
      (c.exFormulas || []).forEach(function (f) {
        if (f && f.html) segs.push({ k: 'ex', s: String(f.html).replace(/<[^>]+>/g, '') + (f.no ? ' ' + f.no : '') });
      });
      (c.exFigures || []).forEach(function (f) {
        if (f && f.caption) segs.push({ k: 'ex', s: f.caption });
      });
      (c.exTables || []).forEach(function (tb) {
        if (!tb) return;
        function addCell(x) {
          var v = (x && typeof x === 'object') ? x.v : x;
          if (v != null && v !== '') segs.push({ k: 'ex', s: String(v) });
        }
        if (tb.caption) segs.push({ k: 'ex', s: tb.caption });
        (tb.head || []).forEach(addCell);
        (tb.headRows || []).forEach(function (row) { (row || []).forEach(addCell); });
        (tb.rows || []).forEach(function (row) { (row || []).forEach(addCell); });
        (tb.notes || []).forEach(addCell);
      });
      segs.push({ k: 'id', s: c.id });
      out.push({
        id: c.id, ch: c.ch, name: (CHMAP[c.ch] || {}).name || '',
        title: c.title || '', segs: segs,
        all: segs.map(function (x) { return x.s; }).join(' ').toLowerCase()
      });
    });
    SEARCH_IDX = out;
    return out;
  }

  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function markSeg(txt, toks) {
    /* 在原文上切分命中段，再逐段 esc 拼接：先 esc 再替换会把 &lt; / &amp; 这类实体从中间切开，页面显示乱码 */
    var s = String(txt == null ? '' : txt);
    var list = (toks || []).filter(Boolean).map(function (t) { return String(t); })
      .sort(function (a, b) { return b.length - a.length; })
      .map(function (t) { return escRe(t); });
    if (!list.length) return esc(s);
    var re = new RegExp('(?:' + list.join('|') + ')', 'gi');
    var out = '', last = 0, m;
    while ((m = re.exec(s))) {
      if (!m[0]) { re.lastIndex++; continue; }
      out += esc(s.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }

  function snippetFor(rec, toks) {
    var hits = [];
    rec.segs.forEach(function (sg) {
      var low = sg.s.toLowerCase();
      for (var i = 0; i < toks.length; i++) {
        if (toks[i] && low.indexOf(toks[i]) >= 0) { hits.push(sg); return; }
      }
    });
    var order = { ev: 0, st: 1, mt: 2, ex: 3, title: 4 };
    hits.sort(function (a, b) { return (order[a.k] || 9) - (order[b.k] || 9); });
    var best = hits[0];
    if (!best) return { txt: rec.title.slice(0, 80), kind: 'title' };
    var s = best.s, p = -1;
    toks.forEach(function (tk) {
      if (!tk) return;
      var q = s.toLowerCase().indexOf(tk);
      if (q >= 0 && (p < 0 || q < p)) p = q;
    });
    if (s.length <= 84) return { txt: s, kind: best.k };
    var a = Math.max(0, p - 26), b = Math.min(s.length, p + 58);
    return { txt: (a > 0 ? '…' : '') + s.slice(a, b) + (b < s.length ? '…' : ''), kind: best.k };
  }

  function doSearch(q) {
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    var res = [];
    buildIndex().forEach(function (rec) {
      var ok = true;
      for (var i = 0; i < toks.length; i++) if (rec.all.indexOf(toks[i]) < 0) { ok = false; break; }
      if (!ok) return;
      var rank = rec.id.toLowerCase().indexOf(toks[0]) === 0 ? 0 : 1;
      res.push({ rec: rec, rank: rank, sn: snippetFor(rec, toks) });
    });
    res.sort(function (a, b) { return a.rank - b.rank; });
    return res;
  }

  function emptyHint() {
    return '<div class="srch-empty">输入关键词搜索全部规范条文<br>' +
      '<span>可搜：条文号（如 4.1.6）、条文原文、评价要点、勾选项、证明材料要求</span><br>' +
      '<span>多个词用空格分隔，结果需同时包含（如「隔声 楼板」）</span></div>';
  }

  function openSearch() {
    var el = document.getElementById('srch');
    if (!el) return;
    el.hidden = false;
    document.body.classList.add('srch-open');
    var inp = document.getElementById('srchInput');
    inp.focus();
    inp.select();
    if (!inp.value) {
      document.getElementById('srchList').innerHTML = emptyHint();
      document.getElementById('srchCount').textContent = '';
    } else runSearch();
  }

  function closeSearch() {
    var el = document.getElementById('srch');
    if (!el || el.hidden) return;
    el.hidden = true;
    document.body.classList.remove('srch-open');
    SR_ACTIVE = -1;
  }

  function runSearch() {
    var q = document.getElementById('srchInput').value.trim();
    var list = document.getElementById('srchList');
    var cnt = document.getElementById('srchCount');
    if (!q) {
      list.innerHTML = emptyHint();
      cnt.textContent = '';
      SR_ROWS = [];
      return;
    }
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    var res = doSearch(q);
    SR_ROWS = res.slice(0, 80);
    SR_ACTIVE = SR_ROWS.length ? 0 : -1;
    cnt.textContent = res.length ? res.length + ' 条结果' : '无结果';
    if (!res.length) {
      list.innerHTML = '<div class="srch-empty">未找到「' + esc(q) + '」<br><span>试试更短的关键词，或换用同义说法</span></div>';
      return;
    }
    var kindName = { title: '条文标题', ev: '评价要点', st: '得分评价内容', mt: '证明材料', ex: '条文说明' };
    list.innerHTML = SR_ROWS.map(function (r, i) {
      var rec = r.rec;
      return '<a class="sr-i' + (i === 0 ? ' on' : '') + '" data-i="' + i + '">' +
        '<span class="sr-no">' + esc(rec.id) + '</span>' +
        '<span class="sr-tx"><b>' + markSeg(rec.title, toks) + '</b>' +
        '<i>' + esc(rec.name) + ' · ' + (kindName[r.sn.kind] || '条文内容') + '</i>' +
        '<em>' + markSeg(r.sn.txt, toks) + '</em></span>' +
        '<span class="sr-go">↵</span></a>';
    }).join('') + (res.length > 80 ? '<div class="srch-empty">仅显示前 80 条，请输入更精确的关键词</div>' : '');
  }

  function moveActive(d) {
    var items = [].slice.call(document.querySelectorAll('#srchList .sr-i'));
    if (!items.length) return;
    SR_ACTIVE = (SR_ACTIVE + d + items.length) % items.length;
    items.forEach(function (el, i) { el.classList.toggle('on', i === SR_ACTIVE); });
    if (items[SR_ACTIVE]) items[SR_ACTIVE].scrollIntoView({ block: 'nearest' });
  }

  function openHit(i) {
    var row = SR_ROWS[i];
    if (!row) return;
    var q = document.getElementById('srchInput').value.trim();
    var kw = q.toLowerCase().split(/\s+/).filter(Boolean)[0] || '';
    SEARCH_HIT = { id: row.rec.id, kw: kw };
    closeSearch();
    go('#/c/' + row.rec.ch + '/' + row.rec.id);
  }

  /* 进入条文页后定位到命中句并高亮 */
  function focusHit(kw) {
    SEARCH_HIT = null;
    var cand = [].slice.call(view.querySelectorAll('.ev-p,.ev-h,.ev-sh,.opt-i,.tbl td'));
    var hit = null;
    for (var i = 0; i < cand.length; i++) {
      var t = (cand[i].textContent || '').toLowerCase();
      if (kw && t.indexOf(kw) >= 0) { hit = cand[i]; break; }
    }
    if (!hit) {
      var card = [].slice.call(view.querySelectorAll('.card')).filter(function (c) {
        var h = c.querySelector('h2');
        return h && /评价要点|得分自评/.test(h.textContent);
      })[0];
      if (card) window.scrollTo({ top: Math.max(0, card.getBoundingClientRect().top + window.scrollY - 90), behavior: 'smooth' });
      toast('「' + kw + '」在本条条文说明/得分表中，页面已定位到该条');
      return;
    }
    var y = hit.getBoundingClientRect().top + window.scrollY - 150;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    hit.classList.add('sr-hit');
    setTimeout(function () { hit.classList.remove('sr-hit'); }, 2600);
  }

  /* ---- 得分表：把被拆散的空格还原为纵向合并单元格 ---- */
  function mergeGrid(rows, ncol) {
    var out = [], open = {};
    rows.forEach(function (row, ri) {
      var pad = Math.max(0, ncol - spanSum(row)), list = [], c = 0, k;
      for (k = 0; k < pad; k++) list.push({ c0: c++, span: 1, v: '', raw: null });
      row.forEach(function (cell) {
        var sp = cell.s || 1;
        list.push({ c0: c, span: sp, v: cell.v == null ? '' : String(cell.v).trim(), raw: cell });
        c += sp;
      });
      var line = [], cont = false;
      list.forEach(function (cl) {
        var key = cl.c0 + ':' + cl.span;
        var isCalc = (cl.c0 + cl.span) > ncol - 2;        /* 末两列（分值 / 自评得分）不合并 */
        var anc = open[key];
        if (!isCalc && cl.v === '' && anc && anc.last === ri - 1) {
          anc.el.rowspan++; anc.last = ri;
          if (cl.c0 === 0) cont = true;
          return;
        }
        var el = { c0: cl.c0, span: cl.span, v: cl.v, rowspan: 1, ri: ri, raw: cl.raw };
        line.push(el);
        if (cl.v !== '') open[key] = { el: el, last: ri };
        else delete open[key];
      });
      out.push({ cells: line, cont: cont, ri: ri });
    });
    return out;
  }

  /* 按内容长度分配列宽，避免窄列被压成竖排文字 */
  function tblColgroup(h, rows, ncol) {
    var mx = [], i;
    for (i = 0; i < ncol; i++) mx[i] = 4;
    function scan(row) {
      var pad = Math.max(0, ncol - spanSum(row)), c = 0, k;
      for (k = 0; k < pad; k++) c++;
      row.forEach(function (cell) {
        var sp = cell.s || 1, len = String(cell.v == null ? '' : cell.v).length / sp;
        if (cell.items && cell.items.length) {          /* 含复选框的单元格按最长选项估宽 */
          len = Math.max.apply(null, cell.items.map(function (x) { return String(x).length; })) * 1.4;
        }
        for (var t = 0; t < sp; t++) mx[c + t] = Math.max(mx[c + t], len);
        c += sp;
      });
    }
    scan(h);
    rows.forEach(scan);
    var lab = ncol - 2;
    if (lab < 1) lab = 1;
    /* 按内容长度估算理想像素宽，再折算成百分比（末两列固定占 15%） */
    var w = [], total = 0, c2;
    for (c2 = 0; c2 < lab; c2++) {
      var px = Math.min(Math.max(mx[c2] * 12.5, 56), 460);
      if (c2 === 0 && mx[0] <= 4) px = 38;          /* 序号列：内容短就固定窄宽 */
      w.push(px); total += px;
    }
    var o = '<colgroup>';
    for (c2 = 0; c2 < lab; c2++) {
      o += '<col style="width:' + (w[c2] / total * 77).toFixed(2) + '%">';
    }
    o += '<col style="width:12%"><col style="width:11%"></colgroup>';
    return o;
  }


  /* 数据补丁：原书解析时个别表格缺少分表标记 / 档位合并标记 */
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
    /* 5.2.7：楼板撞击声的「高标准 4 分」是同一款的第 2 档，不是独立款；公建「楼板上下房间之间」应为 2 分 */
    var c3 = BY['5.2.7'];
    if (c3 && c3.st && c3.st.r) {
      [4, 9].forEach(function (ri) {
        var row = c3.st.r[ri];
        if (row && row.length) {
          var lc = row[row.length - 1];
          if (lc && lc.hid == null) lc.hid = 1;
        }
      });
      var p7 = c3.st.r[7];
      if (p7 && p7.length >= 2) {
        var vc = p7[p7.length - 2];
        if (vc && vc.v === '4') vc.v = '2';
      }
    }

    /* 7.2.4「供暖空调全年计算负荷」表：模板单位写成 kW，实测数据取自计算书的能耗指标 kWh/㎡ */
    var c724 = BY['7.2.4'];
    if (c724 && c724.ev && c724.ev[3] && c724.ev[3].r) {
      c724.ev[3].r.forEach(function (row) {
        if (row && row[1] && String(row[1].v || '').trim() === 'kW') row[1].v = 'kWh/㎡';
      });
    }

    var c2 = BY['8.2.9'];
    if (c2 && c2.st && c2.st.r && c2.st.r[1]) {
      var lastCell = c2.st.r[1][c2.st.r[1].length - 1];
      if (lastCell && lastCell.hid == null) lastCell.hid = 1;   /* 款1 的第 2 档（3 分）应并入款1 */
    }
  }

  /* 一条条文可能对应模板里的多张得分表：st 为主表，st.more 依次附加 */
  function stTables(c) {
    var a = [];
    if (c.st) a.push(c.st);
    if (c.st && c.st.more) c.st.more.forEach(function (t) { a.push(t); });
    return a;
  }
  function stRowCount(c) {
    var n = 0;
    stTables(c).forEach(function (t) { n += t.r.length; });
    return n;
  }
  /* 展平后的行序号 → 具体某一张表的某一行 */
  function stRowAt(c, fi) {
    var tabs = stTables(c), base = 0;
    for (var i = 0; i < tabs.length; i++) {
      if (fi < base + tabs[i].r.length) return tabs[i].r[fi - base];
      base += tabs[i].r.length;
    }
    return null;
  }

  /* 7.2.15 结构类型（混凝土 k0 / 钢 k1 / 混合 k2）与计分对齐：
     - 任一勾选：只按已勾选且已填写的结构表计分，多张表分别得分后取平均；
     - 全未勾选：兼容旧项目，按已填表计分（混合表优先；否则混凝土/钢均分），界面明确提示；
     - 已填写但未勾选的表不参与计分，并在表头提示，避免数据把平均分拉偏。 */
  var T715_NAMES = ['混凝土结构', '钢结构', '混合结构'];
  function t715Eval(c, st) {
    var ev = (st && st.ev) || {}, sv = (st && st.s) || [];
    var tabs = stTables(c), cap = clauseCap(c) || 10;
    var offs = [0], acc = 0;
    tabs.forEach(function (t) { offs.push(acc += t.r.length); });
    function sumTable(ti) {
      var tb = tabs[ti];
      if (!tb) return { sum: 0, filled: false };
      var sum = 0, filled = false, heads = tblGroupHeads(tb.r), base = offs[ti];
      tb.r.forEach(function (row, i) {
        if (rowHid(row)) return;
        var cell = sv[base + i];
        if (cell === '' || cell == null) return;
        var v = num(cell), gm = grpMaxAt(tb.r, heads, i);
        if (gm && v > gm) v = gm;
        if (v < 0) v = 0;
        sum += v; filled = true;
      });
      return { sum: r1(sum), filled: filled };
    }
    var rawTabs = [sumTable(0), sumTable(1)];
    /* 混合结构：合计列优先；只填了混凝土/钢两部分时取两行平均 */
    var mix = { sum: 0, filled: false };
    if (tabs.length > 2) {
      var b3 = offs[2], n3 = tabs[2].r.length;
      var lastCv = sv[b3 + n3 - 1], m1 = sv[b3], m2 = sv[b3 + 1];
      if (lastCv !== '' && lastCv != null) { mix = { sum: Math.min(num(lastCv), cap), filled: true }; }
      else if ((m1 !== '' && m1 != null) || (m2 !== '' && m2 != null)) {
        mix = { sum: Math.min(Math.round(((num(m1) || 0) + (num(m2) || 0)) / 2), cap), filled: true };
      }
    }
    rawTabs.push(mix);
    var checked = [0, 1, 2].map(function (k) { return t715On(ev, k); });
    var any = checked[0] || checked[1] || checked[2];
    var raw = 0, used = [], ignored = [], emptyChecked = [];
    if (any) {
      var vals = [];
      for (var k = 0; k < 3; k++) {
        if (!checked[k]) { if (rawTabs[k] && rawTabs[k].filled) ignored.push(k); continue; }
        if (rawTabs[k] && rawTabs[k].filled) { vals.push(rawTabs[k].sum); used.push(k); }
        else emptyChecked.push(k);
      }
      raw = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) : 0;
    } else {
      /* 旧数据兼容口径：混合表 > 混凝土/钢均分 > 单表 */
      if (mix.filled) { raw = mix.sum; used.push(2); }
      else if (rawTabs[0].filled && rawTabs[1].filled) { raw = Math.round((rawTabs[0].sum + rawTabs[1].sum) / 2); used.push(0, 1); }
      else if (rawTabs[0].filled) { raw = rawTabs[0].sum; used.push(0); }
      else if (rawTabs[1].filled) { raw = rawTabs[1].sum; used.push(1); }
    }
    raw = Math.max(0, Math.min(cap, Math.round(raw)));
    return { raw: raw, checked: checked, anyChecked: any, tabs: rawTabs, used: used, ignored: ignored, emptyChecked: emptyChecked, capped: cap };
  }
  function t715HintHTML(c, st) {
    var e = t715Eval(c, st);
    var names = function (arr) { return arr.map(function (k) { return T715_NAMES[k]; }).join('、'); };
    var body, tone = 'info';
    if (!e.anyChecked) {
      if (!e.used.length) {
        body = '请勾选本项目采用的结构类型（可多选）：混凝土结构、钢结构、混合结构。';
      } else {
        tone = 'warn';
        body = '尚未勾选结构类型：当前为兼容旧数据，暂按已填写的' + names(e.used) + '表计分（' + e.raw +
          ' 分）。请在上方勾选本项目实际采用的结构类型，未勾选的表将不参与计分。';
      }
    } else if (!e.used.length) {
      tone = 'warn';
      body = '已勾选' + names(e.emptyChecked) + '，但对应得分表尚未填写，本条暂计 0 分。';
    } else {
      var checkedNames = [];
      for (var k = 0; k < 3; k++) if (e.checked[k]) checkedNames.push(k);
      body = '按已勾选的' + names(checkedNames) + '计分' +
        (e.used.length > 1 ? '（' + e.used.length + ' 张表分别得分后取平均）' : '') + '：当前 ' + e.raw + ' 分。';
      if (e.ignored.length) {
        tone = 'warn';
        body += ' 未勾选的' + names(e.ignored) + '表已填写，但不参与计分。';
      }
      if (e.emptyChecked.length) {
        tone = 'warn';
        body += ' 已勾选的' + names(e.emptyChecked) + '表尚未填写。';
      }
    }
    return '<div class="hint no-print t715-hint ' + (tone === 'warn' ? 'hint-warn' : 'hint-info') + '">' +
      esc(body) + '</div>';
  }

  function scoreTableHTML(c, id) {
    var tabs = stTables(c), base = 0, out = [];
    /* 分住宅/公建两条路径的条文：说明当前按哪张表计分 */
    var hasBt = tabs.some(function (t) { return !!t.bt; }) || c.st.btsplit;
    if (hasBt && !btWant() && (tabs.length > 1 || c.st.btsplit)) {
      var tpNow = String((S.project && S.project.type) || '');
      var isMixTp = /住宅/.test(tpNow) && /公共|公建/.test(tpNow);
      out.push('<div class="hint no-print hint-warn">' +
        (isMixTp
          ? '当前建筑类型为「住宅+公建混合」：住宅建筑与公共建筑<b>分别评价后取平均值</b>（见 3.2.3 说明），下方两张表请各自填写。'
          : '尚未选择「建筑类型」，住宅建筑与公共建筑两张表都会显示。在首页「项目基本信息 → 建筑类型」选定后，只按对应那张表计分。') +
        '</div>');
    }
    /* 部分条文在「得分自评」开头有前置条件勾选（如 7.2.1 的气候区划、楼层数） */
    if (PRE_COND[id]) out.push(preCondHTML(c, id));
    if (c.id === '7.2.15') out.push(t715HintHTML(c, cs(id)));
    tabs.forEach(function (tb, k) {
      var allRows = tb.r, all = allRows.map(function (r, i) { return base + i; });
      function visOf(i) { return btOK(allRows[i - base][0], c.id); }
      var html;
      var hasRowBt = tb.r.some(function (r) { return r[0] && r[0].bt; });
      if (tb.btsplit || hasRowBt) {
        /* 模板把住宅/公建拆成两张表（如 5.2.8、5.2.10），这里照样分块输出 */
        var kr = all.filter(function (i) { return allRows[i - base][0] && allRows[i - base][0].bt === 'r' && visOf(i); });
        var kp = all.filter(function (i) { return allRows[i - base][0] && allRows[i - base][0].bt === 'p' && visOf(i); });
        if (kr.length && kp.length) {
          html = '<div class="score-part"><div class="sp-h">住宅建筑</div>' + scoreTableCore(c, id, kr, tb, base) + '</div>' +
            '<div class="score-part"><div class="sp-h">公共建筑</div>' + scoreTableCore(c, id, kp, tb, base) + '</div>';
        } else {
          html = '<div class="score-part">' + scoreTableCore(c, id, (kr.length ? kr : (kp.length ? kp : all)), tb, base) + '</div>';
        }
      } else {
        if (tb.bt && !tb.noBtFilter && !btOK({ bt: tb.bt }, c.id)) { base += allRows.length; return; }
        var keep0 = all.filter(visOf);
        if (!keep0.length) keep0 = all;
        var ttl = tb.btLabel || (tb.bt ? (tb.bt === 'r' ? '住宅建筑' : '公共建筑') : '');
        var sub = tb.title || ((typeof tb.t === 'string' && tb.t) ? tb.t : '');
        /* 7.2.15：模板的「结构类型」勾选框在得分自评、每张得分表标题前 */
        var ck715 = '';
        if (c.id === '7.2.15' && ttl) {
          var sv715 = cs(id).ev || {};
          ck715 = '<span class="cbx bt715' + (t715On(sv715, k) ? ' on' : '') + '" data-k="bt715" data-i="' + k +
            '" title="勾选本项目采用的结构类型"></span>';
        }
        html = (ttl || tabs.length > 1 ? '<div class="score-part">' : '') +
          (ttl ? '<div class="sp-h">' + ck715 + ttl + '</div>' : '') +
          (sub && !ttl ? '<div class="hint" style="margin:0 0 6px">' + esc(sub) + '</div>' : '') +
          scoreTableCore(c, id, keep0, tb, base) + (ttl || tabs.length > 1 ? '</div>' : '');
      }
      out.push(html);
      base += allRows.length;
    });
    return out.join('');
  }

  function scoreTableCore(c, id, keep, tb, base) {
    var s = cs(id), tb0 = tb || c.st, h = tb0.h, ncol = spanSum(h);
    var allRows = tb0.r;
    base = base || 0;
    var rows = keep.map(function (i) { return allRows[i - base]; });
    /* 自评得分列：模板里纵向合并的组，只留组首一个输入框 */
    var headOf = [], hidRow = [], curHead = -1;
    rows.forEach(function (row, ri) {
      var lc = row[row.length - 1] || {};
      if (lc.hid && curHead >= 0) { headOf[ri] = curHead; hidRow[ri] = 1; }
      else if (lc.hid) { headOf[ri] = -1; hidRow[ri] = 1; }   /* 表头延续格：没有可填位置 */
      else { curHead = ri; headOf[ri] = ri; hidRow[ri] = 0; }
    });
    var grid = mergeGrid(rows, ncol);
    var hasNo = h.length && String(h[0].v || '').indexOf('序号') > -1;
    var g = -1, prevNo = null, groups = [];
    rows.forEach(function (row) {
      if (!hasNo) { g++; groups.push(g); return; }
      /* 住宅/公建两部分虽然序号都从 1 起，也要分属不同「款」，避免互相扣分 */
      var no = (row[0] && row[0].v ? String(row[0].v).trim() : '') + '|' + ((row[0] && row[0].bt) || '');
      if (no !== '|') { if (no !== prevNo) g++; prevNo = no; }
      groups.push(g);
    });
    /* 首列若都是短标签（如"住宅建筑""Ⅰ、Ⅶ"），按分类列样式渲染 */
    var col0max = 0;
    rows.forEach(function (row) {
      if (!row[0] || !row[0].v) return;
      col0max = Math.max(col0max, String(row[0].v).trim().length);
    });
    var col0Group = col0max > 0 && col0max <= 12;

    /* 同一列统一对齐：列内文字都短则居中，有长文字则整列左对齐 */
    var colLen = [], ci;
    for (ci = 0; ci < ncol; ci++) colLen[ci] = 0;
    rows.forEach(function (row) {
      var c0 = Math.max(0, ncol - spanSum(row));
      row.forEach(function (cell) {
        var sp = cell.s || 1, len = String(cell.v == null ? '' : cell.v).length / sp;
        for (var t = 0; t < sp; t++) colLen[c0 + t] = Math.max(colLen[c0 + t], len);
        c0 += sp;
      });
    });

    var minW = Math.max(720, ncol * 108);
    /* 每一「款」（同一自评得分格）允许的分值 = 0 + 该款各档分值 */
    var grpVals = {}, grpTxt = {}, grpPar = {};
    rows.forEach(function (r, i) {
      var si = keep[headOf[i]];
      if (si == null || si < 0) return;
      grpVals[si] = grpVals[si] || { 0: 1 };
      grpTxt[si] = (grpTxt[si] || '') + r.map(function (x) { return (x && x.v) || ''; }).join(' ');
      var m = rowMax(r);
      if (m) grpVals[si][String(m)] = 1;
    });
    /* 无分值款，或「按第1、2款加权平均」这类综合款：可选值取其他款档位的并集
       （5.2.9 第 3 款：工况混合时按运行时间加权，结果落在 2~8 分之间） */
    var allVals = {};
    Object.keys(grpVals).forEach(function (k) {
      Object.keys(grpVals[k]).forEach(function (v) { if (+v > 0) allVals[String(v)] = 1; });
    });
    /* 同一款内多行、且分值都相同 → 属于并列措施（如 5.2.8 公建三项各 4 分），可同时填；
       分值不同（递增档位，如 7.2.4 的 5~10 分）→ 互斥 */
    (function () {
      var byGrp = {};
      rows.forEach(function (row, idx) {
        if (!row) return;
        var hh = headOf[idx];
        if (hh == null || hh < 0) return;
        var mm2 = rowMax(row);
        if (mm2 > 0) (byGrp[hh] = byGrp[hh] || []).push(mm2);
      });
      Object.keys(byGrp).forEach(function (hh) {
        var arr = byGrp[hh], uniq = {};
        arr.forEach(function (v) { uniq[v] = 1; });
        if (arr.length > 1 && Object.keys(uniq).length === 1) grpPar[hh] = 1;
      });
    })();

    var allKeys = Object.keys(allVals).sort(function (a, b) { return a - b; });
    if (SPECIAL[c.id] && SPECIAL[c.id].vals) {  /* 特殊条文：档位由配置给定 */
      var spv = SPECIAL[c.id].vals || [];
      Object.keys(grpVals).forEach(function (k) {
        grpVals[k] = { '0': 1 };
        spv.forEach(function (v) { if (v > 0) grpVals[k][String(v)] = 1; });
      });
    }
    /* 7.2.15 混合结构表：两个部分得分与合计都可能落在 0~10 的任意整数
       （计算按两部分取平均，如 8 分和 6 分得 7 分），下拉不能再只有 0/10 两档 */
    if (c.id === '7.2.15' && tb0 && /混合结构/.test(String(tb0.title || tb0.btLabel || ''))) {
      var cap715 = Math.round(clauseCap(c)) || 10;
      Object.keys(grpVals).forEach(function (k) {
        grpVals[k] = {};
        for (var v715 = 0; v715 <= cap715; v715++) grpVals[k][String(v715)] = 1;
      });
    }
    var capV = clauseCap(c) || 0;
    var MIX_RE = /加权|按第\s*[1-9一二三四五六七八九]|较低值|较高值|取低值/;
    if (allKeys.length) {
      Object.keys(grpVals).forEach(function (k) {
        var pos = Object.keys(grpVals[k]).filter(function (x) { return +x > 0; });
        var noVal = Object.keys(grpVals[k]).length <= 1;
        var isMix = pos.length === 1 && capV && Math.abs(+pos[0] - capV) < 0.01 && MIX_RE.test(grpTxt[k] || '');
        if (noVal || isMix) {
          allKeys.forEach(function (v) { grpVals[k][v] = 1; });
        }
      });
    }
    function grpLegal(si) {
      var o2 = grpVals[si] || { 0: 1 };
      return Object.keys(o2).map(Number).sort(function (a, b) { return a - b; });
    }
    var o = '<div class="scroll-x"><table class="tbl score-tbl" style="min-width:' + minW + 'px">';
    o += tblColgroup(h, rows, ncol);
    o += '<thead><tr>';
    h.forEach(function (cell) {
      o += '<th' + (cell.s > 1 ? ' colspan="' + cell.s + '"' : '') + '>' + (esc(cell.v || '') || '　') + '</th>';
    });
    o += '</tr></thead><tbody>';

    grid.forEach(function (line) {
      var ri = line.ri, row = rows[ri], mx = rowMax(row), oi = keep[ri];
      o += '<tr' + (line.cont ? '' : ' class="gstart"') + '>';
      line.cells.forEach(function (cl) {
        var span = (cl.span > 1 ? ' colspan="' + cl.span + '"' : '') +
          (cl.rowspan > 1 ? ' rowspan="' + cl.rowspan + '"' : '');
        if (cl.c0 === ncol - 1) {                     /* 自评得分（跨行合并的组只画一次） */
          if (hidRow[ri]) {
            /* 表头延续格：模板里这一格的合并从表头开始，没有可填位置 */
            if (headOf[ri] < 0) o += '<td class="scorec"' + span + '></td>';
            return;
          }
          var lastCell = row[row.length - 1] || {};
          var si2 = keep[headOf[ri]];
          var rsN = 1;
          for (var j2 = ri + 1; j2 < rows.length && hidRow[j2]; j2++) rsN++;
          var gv = grpLegal(si2), curV = (s.s[si2] == null ? '' : String(s.s[si2]));
          var rng = RANGE_ROWS[c.id] && RANGE_ROWS[c.id][String(headOf[ri])];
          if (rng) {
            o += '<td class="scorec"' + span + (rsN > 1 ? ' rowspan="' + rsN + '"' : '') + '>' +
              '<input class="score-num" type="text" inputmode="numeric"' +
              ' data-min="' + rng[0] + '" data-max="' + rng[1] + '"' + (rng[3] ? ' data-gap="' + rng[3] + '"' : '') +
              ' data-i="' + si2 + '" data-g="' + groups[headOf[ri]] + '"' +
              ' value="' + esc(curV) + '" placeholder="' + (rng[2] || (rng[0] + '~' + rng[1])) + '"' +
              ' title="' + (rng[2] ? ('可直接填 ' + rng[2] + ' 分：降低 10% 得 10 分，之后每再降低 1% 加 1 分，最高 30 分') : ('按线性内插法计算，可填 ' + rng[0] + '~' + rng[1] + ' 分（整数）')) + '">' +
              '</td>';
          } else {
            var gopts = '<option value="">—</option>';
            gv.forEach(function (v) {
              gopts += '<option value="' + v + '"' + (curV === String(v) ? ' selected' : '') + '>' + v + ' 分</option>';
            });
            o += '<td class="scorec"' + span + (rsN > 1 ? ' rowspan="' + rsN + '"' : '') +
              '><select class="score-sel" data-i="' + si2 +
              '" data-g="' + si2 + '"' +
              (lastCell.loc != null ? ' data-loc="' + esc(lastCell.loc) + '"' : '') +
              ' title="本款可填：' + gv.join(' / ') + ' 分">' + gopts + '</select></td>';
          }
        } else if (cl.c0 === ncol - 2) {               /* 评价分值 */
          var vcell = row[row.length - 2] || {};
          if (vcell.vm) return;                        /* 模板纵向合并的延续格：由最上面那格覆盖 */
          var vrs = (vcell.rs && vcell.rs > 1) ? vcell.rs : 1;
          var si3 = keep[headOf[ri] >= 0 ? headOf[ri] : ri];
          if (SPECIAL[c.id] && SPECIAL[c.id].mode === 'min') {   /* 分值写在条件里（如"提高8%"），只展示不可点 */
            o += '<td class="maxc cond"' + span + (vrs > 1 ? ' rowspan="' + vrs + '"' : '') + '>' +
              (cl.v ? esc(cl.v) : '<span class="emptyc">—</span>') + '</td>';
          } else {
            var on = mx && num(s.s[si3]) === mx;
            o += '<td class="maxc"' + span + (vrs > 1 ? ' rowspan="' + vrs + '"' : '') + '>' + (mx
              ? '<span class="opt-chip' + (on ? ' on' : '') + '" data-i="' + si3 +
                '" data-g="' + si3 + '" data-v="' + mx + '"' +
                (grpPar[headOf[ri]] ? ' data-par="1"' : '') + ' title="点击填入该分值">' +
                esc(cl.v || mx) + '</span>'
              : '<span class="emptyc">—</span>') + '</td>';
          }
        } else if (cl.c0 === 0 && col0Group) {          /* 分类 / 序号列 */
          o += '<td class="grp"' + span + '>' + (cl.v ? esc(cl.v) : '') + '</td>';
        } else if (cl.raw && cl.raw.items && cl.raw.items.length) {
          /* 单元格内多选框（8.2.9 的「居建达30% / 公建达10%」是两口径择一，按单选渲染） */
          var rk = 's' + (cl.raw.loc != null ? cl.raw.loc : ri + '_' + cl.c0);
          var cSgl = optsSingle(cl.raw.items), cExc = optsExclIdx(cl.raw.items);
          o += '<td class="td-opts lbl"' + span + '><div class="cell-opts"' +
            (cSgl ? ' data-single="1"' : '') + '>';
          cl.raw.items.forEach(function (it, k) {
            var okk = rk + '_' + k, onk = !!(s.ev && s.ev[okk]);
            o += '<span class="opt-i' + (onk ? ' on' : '') + '" data-opts="' + okk + '"' +
              (k === cExc ? ' data-excl="1"' : '') + '><i>' +
              (onk ? '√' : '□') + '</i>' + esc(it) + '</span>';
          });
          o += '</div></td>';
        } else if (cl.raw && cl.raw.cb1) {
          var ck = 's' + (cl.raw.loc != null ? cl.raw.loc : ri + '_' + cl.c0);
          var on4 = !!(s.ev && s.ev[ck]);
          o += '<td class="td-cb"' + span + '><span class="opt-i only' + (on4 ? ' on' : '') +
            '" data-opts="' + ck + '"><i>' + (on4 ? '√' : '□') + '</i></span></td>';
        } else if (cl.raw && cl.raw.parts && cl.raw.parts.length) {
          var pk2 = 's' + (cl.raw.loc != null ? cl.raw.loc : ri + '_' + cl.c0) + '_x', pi = 0;
          o += '<td class="td-mix lbl"' + span + '>';
          cl.raw.parts.forEach(function (pt) {
            if (pt.v != null) o += '<span>' + esc(pt.v) + '</span>';
            else {
              var xk2 = pk2 + (pi++), xv2 = (s.ev && s.ev[xk2]) || '';
              o += '<input class="fill-in" data-ek="' + xk2 + '" value="' + esc(xv2) +
                '" size="' + Math.max(5, xv2.length + 2) + '" placeholder="点击填写">';
            }
          });
          o += '</td>';
        } else {
          o += '<td class="lbl' + (colLen[cl.c0] <= 12 ? ' c' : '') + (cl.v === '' ? ' emptyc' : '') +
            '"' + span + '>' + (cl.v ? esc(cl.v) : '') + '</td>';
        }
      });
      o += '</tr>';
    });

    /* 与自评估报告一致：末行「合计」 */
    var hasTotal = !tb0.noTotal && String((h[h.length - 1] || {}).v || '').indexOf('得分') > -1 &&
      (!!SPECIAL[c.id] || String((h[h.length - 2] || {}).v || '').indexOf('分值') > -1);
    if (hasTotal) {
      var sum0 = 0;
      /* 只累款首行：同一款的高标准档行（hid）不能和本款再加一遍，越界的历史值按款满分收 */
      var anyFill0 = false;
      rows.forEach(function (row, i) {
        if (hidRow[i]) return;
        var cv0 = s.s[keep[i]];
        if (cv0 !== '' && cv0 != null) anyFill0 = true;   /* 填了 0 分也要显示 0，不能当没填 */
        var vv = num(cv0) || 0;
        if (vv) {
          var gm = rowMax(row);
          for (var k2 = i + 1; k2 < rows.length && hidRow[k2]; k2++) gm = Math.max(gm, rowMax(rows[k2]));
          if (gm && vv > gm) vv = gm;
        }
        sum0 += vv;
      });
      /* 单表条文：合计只按条文内明细算（clauseAuto），得分表手选的分不影响这里 */
      if (stTables(c).length === 1 && !rowBtClause(c)) sum0 = clauseAuto(id);
      var fullV = tb0.full != null ? tb0.full : (c.full || c.eff || 0);
      if (fullV && sum0 > fullV) sum0 = fullV;      /* 如 9.2.10：每项 10 分，最多 40 分 */
      var eff0 = fullV;
      /* 单条条文不按 30% 标红：30% 门槛只针对「每类指标」的整章合计（见章节页合计行） */
      o += '<tr class="total" data-full="' + eff0 + '" data-cl="' + id + '">' +
        '<td class="totalc"' + (ncol > 3 ? ' colspan="' + (ncol - 2) + '"' : '') +
        '>合计</td><td class="maxc">' + fullV + '</td><td class="scorec totcell">' +
        '<span class="tot-score">' + ((sum0 || anyFill0) ? r1(sum0) : '') + '</span></td></tr>';
    }
    o += '</tbody></table></div>';
    return o;
  }

  /* 表格「合计」行实时刷新 */
  function refreshTot() {
    view.querySelectorAll('.score-tbl').forEach(function (tb) {
      var tot = tb.querySelector('.tot-score');
      if (!tot) return;
      var sum = 0, anyV = false;
      tb.querySelectorAll('.score-sel').forEach(function (el) {
        if (el.value !== '') anyV = true;
        sum += num(el.value) || 0;
      });
      tb.querySelectorAll('.score-num').forEach(function (el) {
        if (el.value !== '') anyV = true;
        var vv = num(el.value); if (vv) sum += vv;
      });
      /* 单表条文合计取「本条得分」（特殊口径、手选覆盖都算在内）；多表条文各自合计 */
      var trc = tot.closest('tr');
      var clId = trc ? trc.getAttribute('data-cl') : '';
      if (clId) {
        var cc0 = BY[clId];
        if (cc0 && stTables(cc0).length === 1 && !rowBtClause(cc0)) sum = clauseAuto(clId);
      }
      var trf = tot.closest('tr');
      var fullCap = trf ? (parseInt(trf.getAttribute('data-full'), 10) || 0) : 0;
      if (fullCap && sum > fullCap) sum = fullCap;   /* 合计不超过满分 */
      tot.textContent = (sum || anyV) ? r1(sum) : '';
      var tr = tot.closest('tr');
      if (tr) tr.classList.remove('tot-low');   /* 单条条文不按 30% 标红：30% 只针对整章合计 */
    });
  }

  /* 明细输入自动改分后，把本条得分表、自评得分和顶部/导航总分同步到界面 */
  function syncClauseScoreUI(id) {
    var c = BY[id], st = cs(id);
    if (!c || !st) return;
    view.querySelectorAll('.score-sel[data-i], .score-num[data-i]').forEach(function (el) {
      var i = +el.dataset.i;
      el.value = (st.s && st.s[i] != null) ? st.s[i] : '';
    });
    var pl = document.getElementById('clausePill');
    if (pl) pl.textContent = '本条自评得分 ' + clauseAuto(id) + ' / ' + clauseCap(c);
    refreshTot();
    refreshTopNav();
  }

  /* 评价要点类表格：按静态文字长度分配列宽（填写列给固定份额） */
  function contentColgroup(h, rows, ncol) {
    var mx = [], i;
    for (i = 0; i < ncol; i++) mx[i] = 4;
    function scan(row) {
      var pad = Math.max(0, ncol - spanSum(row)), c = 0;
      for (var k = 0; k < pad; k++) c++;
      row.forEach(function (cell) {
        var sp = cell.s || 1;
        var len = cell.v ? String(cell.v).length / sp : 9;   /* 空单元格=待填写 */
        for (var t = 0; t < sp; t++) mx[c + t] = Math.max(mx[c + t], len);
        c += sp;
      });
    }
    scan(h);
    rows.forEach(scan);
    var w = [], total = 0, c2;
    for (c2 = 0; c2 < ncol; c2++) {
      var px = Math.min(Math.max(mx[c2] * 12.5, 76), 440);
      w.push(px); total += px;
    }
    var o = '<colgroup>';
    for (c2 = 0; c2 < ncol; c2++) o += '<col style="width:' + (w[c2] / total * 100).toFixed(2) + '%">';
    return o + '</colgroup>';
  }

  /* ================= 评价要点表格：行增删 ================= */

  /* 建筑类型筛选代号：住宅建筑→'r'；公共建筑→'p'；住宅+公建或未选→''（全显示） */
  function btWant() {
    var t = String((S.project && S.project.type) || '');
    if (!t) return '';
    var hasR = t.indexOf('住宅') >= 0, hasP = /公共|公建/.test(t);
    if (hasR && !hasP) return 'r';
    if (hasP && !hasR) return 'p';
    return '';
  }
  /* 5.2.8 宿舍按公建立项，但本条按住宅评价：不管项目建筑类型选哪个，两张表都显示。
     其他条文仍按项目建筑类型过滤。 */
  function btOK(cell, cid) {
    var want = btWant();
    if (!want) return true;
    cid = cid || (typeof CUR !== 'undefined' && CUR ? CUR.id : '');
    if (cid === '5.2.8') return true;
    return !cell || !cell.bt || cell.bt === want;
  }

  /* 行序列：表头 + 模板行（可删） + 用户新增行（挂在某行之后）
     cid 必须由调用方传入本条 id：5.2.8 的双表豁免不能依赖当前页面 CUR.id，
     否则从首页/其他条文页导入 5.2.8 时会按当前页建筑类型把另一张表过滤掉。 */
  function tbSeq(b, bi, st, cid) {
    var del = (st && st.del && st.del[bi]) || {};
    var ins = (st && st.ins && st.ins[bi]) || [];
    var byAnchor = {};
    ins.forEach(function (o) { (byAnchor[o.after] = byAnchor[o.after] || []).push(o); });
    var seq = [];
    function push(ent) {
      seq.push(ent);
      (byAnchor[ent.key] || []).forEach(function (o) {
        push({ cells: o.cells, key: o.id, gi: ent.gi, id: o.id, base: null, canAdd: true, canDel: true });
      });
    }
    if (!(b.h && b.h[0] && !btOK(b.h[0], cid))) push({ cells: b.h || [], key: 'H', gi: -1, base: null });
    (b.r || []).forEach(function (row, ri) {
      if (del[ri] || !btOK(row[0], cid)) return;
      var editable = row.some(function (x) { return x && !x.hid && !(x.rs > 1) && (!x.v || x.parts); });
      var leader = row.some(function (x) { return x && x.rs > 1; });
      push({ cells: row, key: 'b' + ri, gi: ri, base: ri, canAdd: editable, canDel: editable && !leader });
    });
    return seq;
  }

  /* 纵向合并格的有效跨行数：按行序列里还剩下多少行算（增删行后自动伸缩） */
  function tbSpan(seq, i, rs) {
    var g0 = seq[i].gi, g1 = g0 + rs - 1, n = 0;
    for (var k = i; k < seq.length; k++) {
      var g = seq[k].gi;
      if (g < g0 || g > g1) break;
      n++;
    }
    return Math.max(1, n);
  }

  /* 5.1.1 / 5.2.1 的"一行一间房"表按序联动：数据行（去掉表头、标准值行）的 key 列表 */
  function iaRowKeys(id, bi) {
    var c = BY[id], st = cs(id), b = c && c.ev && c.ev[bi];
    if (!b) return [];
    return tbSeq(b, bi, st, id)
      .filter(function (e) { return e.key !== 'H' && e.base !== 0; })
      .map(function (e) { return e.key; });
  }

  /* 7.2.4 供暖空调全年计算负荷：一栋楼一张表，可多张；表头第一格填楼栋。
     表序存在 st.tb724 中，'main' 是模板原表，其余是追加表的 gN 编号。 */
  function t724Order(st) {
    var raw = (st && Array.isArray(st.tb724)) ? st.tb724 : [], out = [], seen = {};
    raw.forEach(function (id) {
      if ((id === 'main' || /^g\d+$/.test(id)) && !seen[id]) { seen[id] = 1; out.push(id); }
    });
    if (!seen.main) out.unshift('main');
    return out;
  }

  function t724NextId(st) {
    var mx = +st.g724 || 0;
    t724Order(st).forEach(function (id) {
      if (/^g\d+$/.test(id)) mx = Math.max(mx, +id.slice(1) || 0);
    });
    st.g724 = mx + 1;
    return 'g' + st.g724;
  }

  function add724Table(pos) {
    var id = CUR.id, st = cs(id);
    st.tb724 = t724Order(st);
    var gid = t724NextId(st);
    if (pos === 'top') st.tb724.unshift(gid); else st.tb724.push(gid);
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function del724Table(gid) {
    var id = CUR.id, st = cs(id);
    st.tb724 = t724Order(st).filter(function (x) { return x !== gid; });
    Object.keys(st.ev || {}).forEach(function (k) {
      if (k.indexOf('g724_' + gid + '_') === 0) delete st.ev[k];
    });
    Object.keys(st.impL || {}).forEach(function (h) {
      if (st.impL[h] && st.impL[h].gid === gid) delete st.impL[h];
    });
    Object.keys(st.ai724Load || {}).forEach(function (k) {
      if (st.ai724Load[k] === gid) delete st.ai724Load[k];
    });
    t724RescoreLoad(st);         /* 删掉最低降幅那栋后按剩余分表重算第 2 款得分 */
    if (!st.s || st.s[6] === '' || st.s[6] == null) { delete st.ai724Score2; delete st.ai724Score; }
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function t724TableHTML(c, st, b, bi) {
    var ev = st.ev || (st.ev = {});
    var rows = b.r || [];
    function fill(key) {
      return '<textarea class="fill ta-fill" rows="1" data-ek="' + key +
        '" placeholder="点击填写">' + esc(ev[key] || '') + '</textarea>';
    }
    function one(gid) {
      var main = !gid, p = main ? 't3_' : ('g724_' + gid + '_');
      var nk = main ? 't3_H_0_1' : ('g724_' + gid + '_name');
      var h = '<div class="tb724-block">';
      if (!main) {
        h += '<div class="tb724-bar no-print"><a class="tb724-del" data-gid="' + gid +
          '" title="删除这张表">✕ 删除本表</a></div>';
      }
      h += '<div class="scroll-x"><table class="tbl ev-tbl tb724-tbl" data-bi="' + bi +
        '" style="width:100%;min-width:680px;table-layout:fixed">' +
        '<colgroup><col style="width:26%"><col style="width:12%"><col style="width:31%"><col style="width:31%"></colgroup>' +
        '<thead><tr><th class="tb724-name"><input class="fill-in bld-in" data-ek="' + nk +
        '" value="' + esc(ev[nk] || '') + '" maxlength="30" placeholder="输入楼栋" ' +
        'title="填写本表对应的楼栋，如 1栋、A栋"></th>' +
        '<th>单位</th><th>参照建筑（限值）</th><th>实际建筑</th></tr></thead><tbody>';
      for (var r = 0; r < 3; r++) {
        h += '<tr><td>' + esc((rows[r] && rows[r][0] && rows[r][0].v) || '') + '</td>' +
          '<td>' + esc((rows[r] && rows[r][1] && rows[r][1].v) || '') + '</td>' +
          '<td>' + fill(p + r + '_2_1') + '</td><td>' + fill(p + r + '_3_1') + '</td></tr>';
      }
      h += '<tr><td>' + esc((rows[3] && rows[3][0] && rows[3][0].v) || '负荷降低幅度') + '</td>' +
        '<td>' + esc((rows[3] && rows[3][1] && rows[3][1].v) || '％') + '</td>' +
        '<td colspan="2">' + fill(p + '3_2_2') + '</td></tr></tbody></table></div></div>';
      return h;
    }
    var out = '<div class="tb724-wrap" data-imp-scope="load">';
    t724Order(st).forEach(function (item) { out += one(item === 'main' ? '' : item); });
    out += '<div class="tbl-ops no-print"><a class="btn sm ghost tb724-add" data-pos="bottom" ' +
      'title="新增的表格放在最下面">＋ 增加一个表格</a></div></div>';
    return out;
  }

  /* 负荷表多文件：一个文件对应一栋楼，自动找空表或新增表，只写目标表，不覆盖已有表。 */
  function t724LoadPrefix(gid) { return gid === 'main' ? 't3_' : ('g724_' + gid + '_'); }
  function t724TableHasData(st, gid) {
    var pre = t724LoadPrefix(gid), ev = (st && st.ev) || {};
    var nameKey = gid === 'main' ? 't3_H_0_1' : (pre + 'name');
    return Object.keys(ev).some(function (k) {
      if (k === nameKey) return false;             /* 只填楼栋名不算表里有数据 */
      return k.indexOf(pre) === 0 && String(ev[k] == null ? '' : ev[k]).trim() !== '';
    });
  }
  function t724TakeTable(st) {
    var order = t724Order(st), i, gid;
    for (i = 0; i < order.length; i++) {
      gid = order[i];
      if (!t724TableHasData(st, gid)) return gid;
    }
    gid = t724NextId(st);
    st.tb724 = order.concat([gid]);
    return gid;
  }
  function t724SetName(st, gid, name) {
    if (!name) return;
    var nk = gid === 'main' ? 't3_H_0_1' : ('g724_' + gid + '_name');
    if (!String(st.ev[nk] || '').trim()) st.ev[nk] = name;
  }
  function t724MoveLoadKeys(st, set, gid) {
    var pre = t724LoadPrefix(gid);
    Object.keys(set || {}).forEach(function (k) {
      if (!/^t3_/.test(k)) return;
      var dst = pre + k.slice(3);
      if (String(st.ev[dst] == null ? '' : st.ev[dst]).trim() === '') st.ev[dst] = set[k];
    });
  }
  /* 从工程名称的括号里取楼栋：如「…建设工程（2#托育）」「…（1#幼儿园）」。 */
  function t724NameFromText(txt) {
    var lines = String(txt || '').replace(/\r/g, '').split('\n');
    var scan = [], i, l;
    for (i = 0; i < lines.length && i < 80; i++) {
      l = lines[i].trim();
      if (!l) continue;
      if (/工\s*程\s*名\s*称|项\s*目\s*名\s*称/.test(l)) {
        scan.push(l);
        if (lines[i + 1]) scan.push(lines[i + 1].trim());
        if (lines[i + 2]) scan.push(lines[i + 2].trim());
      }
    }
    if (!scan.length) {
      for (i = 0; i < lines.length && i < 40; i++) if (lines[i].trim()) scan.push(lines[i].trim());
    }
    var re = /[（(]([^（）()]{1,30})[）)]/g, m, last = '';
    var building = /(?:[0-9A-Za-z一二三四五六七八九十]+\s*[#＃号]|栋|楼|座|托育|幼儿园|学校|住宅|办公|商业|厂房|宿舍|食堂|车库|公寓|酒店)/;
    while ((m = re.exec(scan.join('\n'))) !== null) {
      var v = m[1].replace(/\s+/g, '').trim();
      if (v && building.test(v)) last = v;
    }
    if (last) return last;
    /* 括号里没有，就看工程名称行尾（如「…项目-活动中心 1 栋」→「活动中心1栋」） */
    var nmLine = null;
    scan.forEach(function (x) { if (!nmLine && /工\s*程\s*名\s*称|项\s*目\s*名\s*称/.test(x)) nmLine = x; });
    if (nmLine) {
      var tail = nmLine.replace(/\s+/g, '').replace(/^(?:工程|项目)名称(?:[：:]|\s)*/, '')
        .replace(/^[^：:]{0,10}[：:]/, '');
      var seg = tail.split(/[-－—–]/);
      var end = seg[seg.length - 1] || '';
      if (end && end.length <= 24 && building.test(end)) return end;
    }
    return '';
  }

  function t724NameFromFile(name, txt) {
    var fromTxt = t724NameFromText(txt);
    if (fromTxt) return fromTxt.slice(0, 30);
    var fn = String(name || '').replace(/\.[A-Za-z0-9]{1,8}$/, '');
    var re = /([0-9A-Za-z一二三四五六七八九十]{1,8}(?:栋|号楼|#楼))/;
    var m = fn.match(re) || String(txt || '').match(re);
    if (m) return m[1];
    var base = fn.replace(/^[0-9０-９.\-_\s]+/, '')
      .replace(/(?:围护结构|供暖空调|全年计算负荷|负荷计算书|节能率计算书|计算书).*$/, '').trim();
    return base ? base.slice(0, 30) : '';
  }
  function t724ScoreFromRate(rate) {
    return rate >= 3 ? Math.min(10, 5 + Math.floor(rate - 3)) : 0;
  }
  /* 7.2.4 负荷表多栋楼：综合全部已有分表取最低负荷降幅，计算第 2 款得分 */
  function t724LoadRateOf(st, gid) {
    var ev = (st && st.ev) || {}, p = t724LoadPrefix(gid);
    var r = t726Num(ev[p + '3_2_2']);
    if (r == null) {
      var ca = t726Num(ev[p + '2_2_1']), cb = t726Num(ev[p + '2_3_1']);
      if (ca != null && ca > 0 && cb != null) r = Math.round((1 - cb / ca) * 1000) / 10;
    }
    return r;
  }
  function t724AllLoadRates(st) {
    var out = [];
    t724Order(st).forEach(function (gid) {
      var r = t724LoadRateOf(st, gid);
      if (r != null) out.push(r);
    });
    return out;
  }
  function t724RescoreLoad(st, keep) {
    if (!st) return null;
    var __sc0 = recScoreSig('7.2.4');
    var rates = t724AllLoadRates(st);
    st.s = st.s || [];
    if (!rates.length) {
      if (!keep) {
        st.s[6] = '';
        /* 若第 1 款仍有分，保留 's' 标记语义；仅当两款皆空时才清空 st.ql */
        st.q = '';
        if (st.s[0] == null || String(st.s[0]).trim() === '') st.ql = '';
      }
      if (recScoreSig('7.2.4') !== __sc0) recCommit('7.2.4');
      return null;
    }
    var min = Math.min.apply(null, rates);
    if (!keep || !String(st.s[6] == null ? '' : st.s[6]).trim()) {
      st.s[6] = String(t724ScoreFromRate(min));
      if (!keep || (!String(st.q || '').trim() && !String(st.ql || '').trim())) { st.ql = 's'; st.q = ''; }
    }
    if (recScoreSig('7.2.4') !== __sc0) recCommit('7.2.4');
    return min;
  }
  /* 识别一份负荷计算书并写入一张表；返回 gid 为空表示没识别到负荷数据。 */
  /* 负荷表按文件内容去重：同一个文件已经填进某张表且表里还有数据，就不再重复加表。 */
  function t724LoadDup(hash) {
    var st = cs('7.2.4'), rec = ((st && st.impL) || {})[hash];
    if (!rec || !rec.gid) return null;
    if (rec.gid !== 'main' && !(Array.isArray(st.tb724) && st.tb724.indexOf(rec.gid) >= 0)) return null;
    return t724TableHasData(st, rec.gid) ? rec : null;
  }
  function t724MarkLoad(hash, name, gid) {
    var st = cs('7.2.4');
    st.impL = st.impL || {};
    st.impL[hash] = { n: name || '', gid: gid };
  }

  function t724LoadOne(text, name) {
    var st = cs('7.2.4'); st.ev = st.ev || {};
    var norm = normDocText(text), hash = textHash(norm);
    var old = t724LoadDup(hash);
    if (old) return { res: null, gid: '', n: 0, rate: null, dup: true, hash: hash, old: old, evi: null };
    var set = {};
    var evr = recEviWrap('7.2.4', function () {
      return rules724(norm, set, { col: 5, scope: 'load', quiet: true, noScore: true });
    });
    var res = evr.res;
    var has = Object.keys(set).some(function (k) { return /^t3_/.test(k); });
    if (!has) return { res: res, gid: '', n: 0, rate: null, dup: false, hash: hash, evi: null };
    var gid = t724TakeTable(st);
    t724MoveLoadKeys(st, set, gid);
    t724SetName(st, gid, t724NameFromFile(name, text));
    t724MarkLoad(hash, name, gid);
    var eviIn = evr.evi['7.2.4'] || {}, eviOut = {}, pre = t724LoadPrefix(gid);
    Object.keys(eviIn).forEach(function (k) {
      if (/^t3_/.test(k)) eviOut[pre + k.slice(3)] = eviIn[k];
      else eviOut[k] = eviIn[k];
    });
    var nmKey = gid === 'main' ? 't3_H_0_1' : (pre + 'name');
    if (!eviOut[nmKey]) eviOut[nmKey] = { s: 'doc', by: '从文件名/工程名称提取楼栋' };
    var rate = parseFloat(st.ev[t724LoadPrefix(gid) + '3_2_2']);
    var eviMaps = {}; eviMaps['7.2.4'] = eviOut;
    return { res: res, gid: gid, n: (res.hit || 0), rate: isFinite(rate) ? rate : null, dup: false, hash: hash, evi: eviMaps };
  }
  /* 把一张额外负荷表整理成 Word 表格行：表头只填楼栋，数据行只动单位/参照/实际，
     楼栋名与数值全部取 st.ev 里的 g724_ 键，导出时复制成独立表格。 */
  function t724ExportRows(st, gid) {
    var ev = st.ev || {}, b = BY['7.2.4'] && BY['7.2.4'].ev[3], pre = 'g724_' + gid + '_', rows = [];
    if (!b) return rows;
    rows.push({
      vals: [ev[pre + 'name'] || '', null, null, null],
      alls: [true, false, false, false]
    });
    for (var r = 0; r < 3; r++) {
      rows.push({
        vals: [null, (b.r[r] && b.r[r][1] && b.r[r][1].v) || '',
          ev[pre + r + '_2_1'] || '', ev[pre + r + '_3_1'] || ''],
        alls: [false, true, true, true]
      });
    }
    rows.push({
      vals: [null, (b.r[3] && b.r[3][1] && b.r[3][1].v) || '％', ev[pre + '3_2_2'] || ''],
      alls: [false, true, true]
    });
    return rows;
  }

  /* 7.2.8 建筑能耗表：每个建筑一张，可追加多张；主表上方用模板自带的
     「建筑能耗降低幅度：__ %」段落，追加表各自带一行同样的输入。
     表序存在 st.tb728 中，'main' 是模板原表，其余是追加表的 gN 编号。 */
  function t728Order(st) {
    var raw = (st && Array.isArray(st.tb728)) ? st.tb728 : [], out = [], seen = {};
    raw.forEach(function (id) {
      if ((id === 'main' || /^g\d+$/.test(id)) && !seen[id]) { seen[id] = 1; out.push(id); }
    });
    if (!seen.main) out.unshift('main');
    return out;
  }

  function t728NextId(st) {
    var mx = +st.g728 || 0;
    t728Order(st).forEach(function (id) {
      if (/^g\d+$/.test(id)) mx = Math.max(mx, +id.slice(1) || 0);
    });
    st.g728 = mx + 1;
    return 'g' + st.g728;
  }

  function add728Table() {
    var id = CUR.id, st = cs(id);
    st.tb728 = t728Order(st);
    var gid = t728NextId(st);
    st.tb728.push(gid);
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function del728Table(gid) {
    var id = CUR.id, st = cs(id);
    st.tb728 = t728Order(st).filter(function (x) { return x !== gid; });
    Object.keys(st.ev || {}).forEach(function (k) {
      if (k.indexOf('g728_' + gid + '_') === 0) delete st.ev[k];
    });
    Object.keys(st.imp728 || {}).forEach(function (h) {
      if (st.imp728[h] && st.imp728[h].gid === gid) delete st.imp728[h];
    });
    Object.keys(st.ai728File || {}).forEach(function (k) {
      if (st.ai728File[k] === gid) delete st.ai728File[k];
    });
    t728Rescore(st);             /* 删表后按剩余分表重算第 1 款得分 */
    if (!st.s || st.s[0] === '' || st.s[0] == null) delete st.ai728Score;
    save();
    var y = window.scrollY;
    renderClause(id);
    window.scrollTo(0, y);
  }

  function t728Prefix(gid) { return gid === 'main' ? 't2_' : ('g728_' + gid + '_'); }
  /* 主表的降低幅度用模板自带的「建筑能耗降低幅度：__ %」段落（m1_0）；
     追加表各有一行同样的输入，键单独存。楼栋写在「建筑能耗降低幅度」前的下划线上。 */
  function t728BldKey(gid) { return gid === 'main' ? 't2_name' : ('g728_' + gid + '_name'); }
  function t728PctKey(gid) { return gid === 'main' ? 'm1_0' : ('g728_' + gid + '_pct'); }

  function t728TableHTML(c, st, b, bi) {
    var ev = st.ev || (st.ev = {});
    var rows = b.r || [];
    function fill(key) {
      return '<textarea class="fill ta-fill" rows="1" data-ek="' + key +
        '" placeholder="点击填写">' + esc(ev[key] || '') + '</textarea>';
    }
    function one(gid) {
      var main = gid === 'main', p = t728Prefix(gid), pk = t728PctKey(gid), bk = t728BldKey(gid);
      var h = '<div class="tb724-block tb728-block">';
      /* 主表的百分比就是上方模板段落，不再重复一行；追加表各自带一行降低幅度。 */
      if (!main) {
        h += '<div class="tb728-bar no-print">' +
          '<input class="fill-in tb728-bld-in" data-ek="' + bk + '" value="' + esc(ev[bk] || '') +
          '" maxlength="30" title="' + esc(ev[bk] || '楼栋（可留空，写在降低幅度前面）') + '">' +
          '<span class="tb728-pct-lab">建筑能耗降低幅度：</span>' +
          '<input class="fill-in tb728-pct-in" data-ek="' + pk + '" value="' + esc(ev[pk] || '') +
          '" maxlength="12" placeholder="点击填写">' +
          '<span class="tb728-pct-unit">%</span>' +
          '<a class="tb728-del" data-gid="' + gid + '" title="删除这张表">✕ 删除本表</a>' +
          '</div>';
      }
      h += '<div class="scroll-x"><table class="tbl ev-tbl tb728-tbl" data-bi="' + bi +
        '" style="width:100%;min-width:680px;table-layout:fixed">' +
        '<colgroup><col style="width:34%"><col style="width:14%"><col style="width:26%"><col style="width:26%"></colgroup>' +
        '<thead><tr><th>建筑分项能耗</th><th>单位</th><th>能耗约束值</th><th>实际能耗</th></tr></thead><tbody>';
      for (var r = 0; r < rows.length; r++) {
        var label = r === 3 ? '建筑能耗降低幅度' : ((rows[r] && rows[r][0] && rows[r][0].v) || '');
        var unit = (rows[r] && rows[r][1] && rows[r][1].v) || '';
        h += '<tr><td>' + esc(label) + '</td><td>' + esc(unit) + '</td>' +
          '<td>' + fill(p + r + '_2_1') + '</td><td>' + fill(p + r + '_3_1') + '</td></tr>';
      }
      h += '</tbody></table></div></div>';
      return h;
    }
    var out = '<div class="tb724-wrap tb728-wrap">';
    t728Order(st).forEach(function (gid) { out += one(gid); });
    out += '<div class="tbl-ops no-print"><a class="btn sm ghost tb728-add" ' +
      'title="新增的表格放在最下面">＋ 增加一个表格</a></div></div>';
    return out;
  }

  /* 额外建筑能耗表整理成 Word 表格行：数据行带单位与数值，
     最后一行固定写「建筑能耗降低幅度」；表前另加一行降低幅度百分比。 */
  function t728ExportRows(st, gid) {
    var ev = st.ev || {}, b = BY['7.2.8'] && BY['7.2.8'].ev[2];
    if (!b) return [];
    var pre = t728Prefix(gid), rows = [];
    rows.push({
      vals: ['建筑分项能耗', null, null, null],
      alls: [true, false, false, false]
    });
    (b.r || []).forEach(function (row, r) {
      var label = r === 3 ? '建筑能耗降低幅度' : ((row[0] && row[0].v) || '');
      var unit = (row[1] && row[1].v) || '';
      rows.push({
        vals: [label, unit, ev[pre + r + '_2_1'] || '', ev[pre + r + '_3_1'] || ''],
        alls: [true, true, true, true]
      });
    });
    return rows;
  }


  /* 7.2.8 得分：第 1 款（设计能耗 vs GB 55015）降低 5%→6 分、10%→8 分、15%→10 分 */
  function t728ScoreFromRate(rate) {
    return rate >= 15 ? 10 : rate >= 10 ? 8 : rate >= 5 ? 6 : 0;
  }
  /* 7.2.8 多栋楼：综合全部已有分表取最低能耗降低幅度 */
  function t728RateOf(st, gid) {
    var ev = (st && st.ev) || {}, p = t728Prefix(gid);
    var r = t726Num(ev[t728PctKey(gid)]);
    if (r == null) r = t726Num(ev[p + '3_3_1']);
    if (r == null) {
      var ca = t726Num(ev[p + '2_2_1']), cb = t726Num(ev[p + '2_3_1']);
      if (ca != null && ca > 0 && cb != null) r = Math.round((1 - cb / ca) * 1000) / 10;
    }
    return r;
  }
  function t728AllRates(st) {
    var out = [];
    t728Order(st).forEach(function (gid) {
      var r = t728RateOf(st, gid);
      if (r != null) out.push(r);
    });
    return out;
  }
  function t728Rescore(st, keep) {
    if (!st) return null;
    var __sc0 = recScoreSig('7.2.8');
    var rates = t728AllRates(st);
    st.s = st.s || [];
    if (!rates.length) {
      if (!keep) { st.s[0] = ''; st.ql = ''; st.q = ''; }
      if (recScoreSig('7.2.8') !== __sc0) recCommit('7.2.8');
      return null;
    }
    var min = Math.min.apply(null, rates);
    if (!keep || !String(st.s[0] == null ? '' : st.s[0]).trim()) {
      st.s[0] = String(t728ScoreFromRate(min));
      if (!keep || (!String(st.q || '').trim() && !String(st.ql || '').trim())) { st.ql = 's'; st.q = ''; }
    }
    if (recScoreSig('7.2.8') !== __sc0) recCommit('7.2.8');
    return min;
  }

  function t728TableHasData(st, gid) {
    var pre = t728Prefix(gid), ev = (st && st.ev) || {}, nameKey = t728BldKey(gid);
    return Object.keys(ev).some(function (k) {
      if (k === nameKey) return false;             /* 只填楼栋名不算表里有数据 */
      return k.indexOf(pre) === 0 && String(ev[k] == null ? '' : ev[k]).trim() !== '';
    });
  }
  /* 找一张还没填的表；全填满了就在最下面加一张新表 */
  function t728TakeTable(st) {
    var order = t728Order(st), i, gid;
    for (i = 0; i < order.length; i++) { gid = order[i]; if (!t728TableHasData(st, gid)) return gid; }
    gid = t728NextId(st);
    st.tb728 = order.concat([gid]);
    return gid;
  }
  /* 本地文件导入：主表即使只填了上方「降低幅度」也算已占用，避免覆盖或张冠李戴 */
  function t728TakeTableForFile(st) {
    var order = t728Order(st), ev = (st && st.ev) || {}, i, gid;
    for (i = 0; i < order.length; i++) {
      gid = order[i];
      var pk = t728PctKey(gid);
      if (!t728TableHasData(st, gid) && String(ev[pk] == null ? '' : ev[pk]).trim() === '') return gid;
    }
    gid = t728NextId(st);
    st.tb728 = order.concat([gid]);
    return gid;
  }
  /* 同一个文件（内容一样）已经填进某张表且表里还有数据，就不再重复加表 */
  function t728Dup(hash) {
    var st = cs('7.2.8'), rec = ((st && st.imp728) || {})[hash];
    if (!rec || !rec.gid) return null;
    if (rec.gid !== 'main' && !(Array.isArray(st.tb728) && st.tb728.indexOf(rec.gid) >= 0)) return null;
    return t728TableHasData(st, rec.gid) ? rec : null;
  }
  function t728Mark(hash, name, gid) {
    var st = cs('7.2.8');
    st.imp728 = st.imp728 || {};
    st.imp728[hash] = { n: name || '', gid: gid };
  }
  /* 识别一份建筑能耗计算书，写入一张表：表空了就占那张，表都满了自动加表 */
  function t728One(text, name) {
    var st = cs('7.2.8'); st.ev = st.ev || {};
    var norm = normDocText(text), hash = textHash(norm);
    var old = t728Dup(hash);
    if (old) return { res: null, gid: '', n: 0, rate: null, dup: true, hash: hash, old: old, evi: null };
    var set = {};
    var evr = recEviWrap('7.2.8', function () { return rules728(norm, set); });
    var res = evr.res;
    var keys = Object.keys(set).filter(function (k) { return /^t2_/.test(k); });
    if (!keys.length) return { res: res, gid: '', n: 0, rate: null, dup: false, hash: hash, evi: null };
    var gid = t728TakeTableForFile(st);
    var eviIn = evr.evi['7.2.8'] || {}, eviOut = {};
    Object.keys(eviIn).forEach(function (k) {
      if (/^t2_/.test(k)) eviOut[(gid === 'main' ? 't2_' : ('g728_' + gid + '_')) + k.slice(3)] = eviIn[k];
      else if (k === 'm1_0') eviOut[t728PctKey(gid)] = eviIn[k];
      else if (k === 'm0_0') eviOut['m0_0'] = eviIn[k];
    });
    keys.forEach(function (k) {
      var rest = k.slice(3);                       /* 0_2_1 */
      var dst = (gid === 'main' ? 't2_' : ('g728_' + gid + '_')) + rest;
      if (String(st.ev[dst] == null ? '' : st.ev[dst]).trim() === '') st.ev[dst] = set[k];
    });
    var bld = t724NameFromFile(name, text);
    /* 气候分区是上方共用的那一格（m0_0），不跟表走：空着才写 */
    if (set['m0_0'] && !String(st.ev['m0_0'] || '').trim()) st.ev['m0_0'] = set['m0_0'];
    if (bld && !String(st.ev[t728BldKey(gid)] || '').trim()) {
      st.ev[t728BldKey(gid)] = bld;
      eviOut[t728BldKey(gid)] = { s: 'doc', by: '从文件名/工程名称提取楼栋' };
    }
    var pct = set['t2_3_3_1'], pk = t728PctKey(gid);
    if (pct != null && String(st.ev[pk] == null ? '' : st.ev[pk]).trim() === '') st.ev[pk] = pct;
    t728Mark(hash, name, gid);
    var rate = pct == null ? null : parseFloat(pct);
    var eviMaps = {}; eviMaps['7.2.8'] = eviOut;
    return { res: res, gid: gid, n: res.hit || 0, rate: isFinite(rate) ? rate : null, dup: false, hash: hash, evi: eviMaps };
  }

  /* 新增行的单元格结构：从宿主模板行克隆，保留勾选/多段/单位结构。
   导入历史报告时也要按同一规则重建，所以单独提出来给 report-io.js 共用。 */
  function cloneInsCells(cells) {
    var clonePart = function (p) {
      if (!p) return {};
      if (p.cb) return { cb: 1 };
      if (p.in) return { in: 1 };
      if (p.br) return { br: 1 };
      if (p.v != null) return { v: p.v };
      return {};
    };
    return (cells || []).map(function (cell) {
      if (!cell) return { v: '', s: 1, add: 1 };
      var sp = cell.s || 1;
      if (cell.hid || cell.rs > 1) return { hid: 1, s: sp };
      var o = { s: sp, add: 1 };
      if (cell.items) {
        o.items = cell.items.slice();
        /* 模板单元格的复选框文本保存在 parts 里，必须一起复制；
           否则新增行只能画出复选框，导出时拼不出 √/□ 文字。 */
        if (cell.parts) o.parts = cell.parts.map(clonePart);
      } else if (cell.parts) {
        o.parts = cell.parts.map(clonePart);
      } else if (cell.cb1) o.cb1 = 1;
      else o.v = '';
      if (cell.bt) o.bt = cell.bt;
      return o;
    });
  }

  function addTbRow(id, bi, afterKey) {
    var c = BY[id], st = cs(id), b = c.ev[bi];
    var seq = tbSeq(b, bi, st, id), anchor = null;
    if (afterKey === '__last') anchor = seq.length ? seq[seq.length - 1] : null;
    else seq.forEach(function (e) { if (e.key === afterKey) anchor = e; });
    if (!anchor) return;
    var cells = cloneInsCells(anchor.cells);
    st.ins = st.ins || {};
    var insList = (st.ins[bi] = st.ins[bi] || []);
    /* 表里可能已经有 a1、a2… 这样的行键（模板行/上次导入），id 撞了会被表格当成同一行丢掉 */
    var used = {};
    (seq || []).forEach(function (e) { used[e.key] = 1; });
    insList.forEach(function (e) { if (e && e.id) used[e.id] = 1; });
    var nid = '';
    do { st.ic = (st.ic || 0) + 1; nid = 'a' + st.ic; } while (used[nid]);
    insList.push({ id: nid, after: anchor.key, cells: cells });
    return nid;
  }

  function delTbRow(id, bi, key) {    var c = BY[id], st = cs(id), b = c.ev[bi];
    var seq = tbSeq(b, bi, st, id), idx = -1;
    seq.forEach(function (e, i) { if (e.key === key) idx = i; });
    if (idx < 0) return;
    if (seq[idx].cells.some(function (x) { return x && x.rs > 1; })) return toast('分组标题行不能删除');
    var prev = seq[idx - 1] ? seq[idx - 1].key : 'H';
    if (key.charAt(0) === 'a') {
      st.ins[bi] = (st.ins[bi] || []).filter(function (o) { return o.id !== key; });
    } else {
      st.del = st.del || {};
      (st.del[bi] = st.del[bi] || {})[+key.slice(1)] = 1;
    }
    (st.ins[bi] || []).forEach(function (o) { if (o.after === key) o.after = prev; });
  }

  /* ---- 评价要点里「选项」的互斥规则 ----
     1) 整组只能选一个（互斥/分类项）：是/否、所在地、建筑层数、结构类型、停车方式等；
     2) 「以上皆无 / 以上皆不是」这类排他项：勾上它要清掉同组其他勾选，勾其他项要清掉它。
     注：BIM 技术阶段（规划设计/施工建造/运行维护）按「应用了几个阶段」累计评分，
         三个阶段可同时勾选，不能放进互斥组。 */
  var SINGLE_ITEM_SETS = [
    '低层|多层|中高层|高层',
    '钢结构|木结构|混凝土结构|以上皆无',
    '机械式停车库|地下停车库|停车楼|其他方式',
    '托儿所|幼儿园|中小学校|以上皆不是'
  ];
  var REGION_RE = /^(华北|东北|西北|华中|华东|华南|西南)$/;
  function optsSingle(itemsIn) {
    var items = (itemsIn || []).map(function (x) { return String(x).trim(); });
    if (items.length < 2) return false;
    var hasY = false, hasN = false;
    items.forEach(function (x) { if (x === '是') hasY = true; else if (x === '否') hasN = true; });
    if (items.length === 2 && hasY && hasN) return true;                       /* 是 / 否 */
    if (items.every(function (x) { return REGION_RE.test(x); })) return true;  /* 项目所在地 */
    var joined = items.join('|');
    /* 同一格并列「居建达 30% / 公建达 10%」这类两种口径：本项目只适用其中一条 */
    if ((/居建|住宅/.test(joined)) && (/公建|公共建筑/.test(joined))) return true;
    var key = items.join('|');
    return SINGLE_ITEM_SETS.indexOf(key) >= 0;
  }
  function optsExclIdx(itemsIn) {
    var items = itemsIn || [];
    for (var i = 0; i < items.length; i++) {
      if (/^(以上皆[无不是]|皆无|均无|无上述情况)$/.test(String(items[i]).trim())) return i;
    }
    return -1;
  }

  /* 模板把单选方框拆在 mix 段落里，没有现成组标记。
     这里按模板块、以及同段内成对的「□是 □否」生成互斥组键，
     只影响点击，不改原有 ev 键和导入/导出格式。 */
  function mixSingleKeys(id, bi, b) {
    var cbs = [], labels = [], keys = [];
    (b.parts || []).forEach(function (pt, pi) {
      if (!pt.cb) return;
      cbs.push(pi);
      var s = '';
      for (var j = pi + 1; j < b.parts.length; j++) {
        var q = b.parts[j];
        if (q.cb || q.br) break;
        if (q.v != null) s += q.v;
        if (q.in) break;
      }
      labels.push(s.replace(/[\s\u3000]/g, ''));
    });
    if (!cbs.length) return keys;
    var all = function (k) { cbs.forEach(function (_, i) { keys[i] = k; }); return keys; };
    if (id === '5.2.10' && bi === 0) return all('sg_5210_climate');
    if (id === '7.2.1' && (bi === 1 || bi === 2)) return all('sg_721_' + bi);
    if (id === '7.1.8' && bi === 1) return all('sg_718_shape');
    if (id === '8.1.1' && bi === 3) return all('sg_811_city');
    if (id === '8.2.3' && bi === 15) return all('sg_823_green');
    /* 7.2.13 建筑类型、8.2.9 住宅/公共建筑、5.1.6 集中/非集中供暖、
       7.2.15 结构类型允许同时勾选，不做互斥。 */
    /* 同一段里成对出现「□是 □否」：每对单独互斥，不能把整段四框都并成一组 */
    for (var i = 0; i + 1 < labels.length; i++) {
      if (/^[（(]?是/.test(labels[i]) && /^[（(]?否/.test(labels[i + 1])) {
        var k2 = 'sg_' + id + '_' + bi + '_' + i;
        keys[i] = k2; keys[i + 1] = k2;
        i++;
      }
    }
    return keys;
  }

  function evalHTML(c, st) {
    var ev = st.ev || (st.ev = {}), out = '', lastNote = '';
    c.ev.forEach(function (b, bi) {
      if (b.bt && !btOK({ bt: b.bt }, c.id)) return;
      /* 7.2.15：模板的「结构类型」勾选框在得分自评，这三块（□混凝土结构/□钢结构/□混合结构）不再放评价要点 */
      if (c.id === '7.2.15' && (bi === 0 || bi === 8 || bi === 13)) return;
      if (c.id === '7.2.7' && bi === 5) out += '<div class="imp-zone ev-727-zone-lux" data-imp-scope="lux">';
      if (c.id === '7.2.7' && bi === 7) out += '</div><div class="imp-zone ev-727-zone-aux" data-imp-scope="aux">';
      if (b.t === 'p') {
        var v = b.v;
        var mm = v.match(/（(\d+)\s*字以内）|\((\d+)\s*字以内\)/);
        if (mm) lastNote = mm[1] || mm[2];
        var cls = /[：:]$/.test(v) ? 'ev-sh'
          : (!/[。；;，,]$/.test(v) && v.length <= 16 ? 'ev-h' : 'ev-p');
        if (b.b && cls !== 'ev-h') cls += ' b';
        if (c.id === '7.2.4' && /供暖空调全年计算负荷/.test(v)) {
          out += '<div class="' + cls + ' ev-724-load-head" data-imp-scope="load">' + esc(v) +
            '<a class="btn sm ghost no-print ev724-load-import" data-id="7.2.4" data-scope="load" ' +
            'title="只识别下方供暖空调全年计算负荷（可多文件），不会改动上面的围护结构热工性能表">识别供暖空调全年计算负荷（可多文件）</a>' +
            '<a class="btn sm ghost no-print ev724-clear-load" data-id="7.2.4" data-scope="load" ' +
            'title="只清空下面的供暖空调全年计算负荷表内容，保留已增加的表；上面的围护结构热工性能表保留">清空表格</a></div>';
        } else if (c.id === '7.2.7' && bi === 7) {
          out += '<div class="' + cls + ' ev-727-aux-head">' + esc(v) +
            '<a class="btn sm ghost no-print ev727-aux-import" data-id="7.2.7" data-scope="aux" ' +
            'title="只识别下方电力变压器和水泵、风机及其他电气装置两张表，不动上面的照明功率设计值表；可多文件">' +
            '识别电力变压器 / 水泵、风机及其他电气装置节能评价（可多文件）</a>' +
            '<a class="btn sm ghost no-print ev727-aux-clear" data-id="7.2.7" data-scope="aux" ' +
            'title="只清空下面的电力变压器表和水泵、风机等设备表内容（第 3 款得分一并清），上面的照明功率设计值表保留">清空表格</a></div>';
        } else {
          out += '<div class="' + cls + '">' + esc(v) + '</div>';
        }
      } else if (b.t === 'opts') {
        if (b.q) out += '<div class="ev-sh">' + esc(b.q) + '</div>';
        var bSingle = optsSingle(b.items), bExcl = optsExclIdx(b.items);
        out += '<div class="ev-opts"' + (bSingle ? ' data-single="1"' : '') +
          (bSingle ? ' title="本组只能选其一"' : '') + '>';
        b.items.forEach(function (it, ii) {
          var okey = 'o' + bi + '_' + ii;
          var on = !!ev[okey];
          out += '<span class="opt-i' + (on ? ' on' : '') + '" data-opts="' + okey + '"' +
            (ii === bExcl ? ' data-excl="1"' : '') + '><i>' +
            (on ? '√' : '□') + '</i>' + esc(it) + '</span>';
          /* 模板里「其他」后面跟一道填写横线 */
          if (/^其他/.test(String(it))) {
            var otk = okey + '_t', otv = ev[otk] || '';
            out += '<input class="fill-in opt-other" data-ek="' + otk + '" value="' + esc(otv) +
              '" size="' + Math.max(8, otv.length + 2) + '" placeholder="请填写">';
          }
        });
        out += '</div>';
      } else if (b.t === 'mix') {
        var mcls = b.h ? 'ev-h' : 'ev-p';
        var lasts = b.parts.filter(function (x) { return x.v != null; }).pop();
        if (!b.h && lasts && /[：:]$/.test(lasts.v.trim())) mcls = 'ev-sh';
        if (b.b && mcls !== 'ev-h') mcls += ' b';
        out += '<div class="' + mcls + ' ev-mix">';
        if (c.id === '7.2.8' && bi === 1) {
          var bldK = t728BldKey('main');
          out += '<input class="fill-in tb728-inline-bld" data-ek="' + bldK + '" value="' + esc(ev[bldK] || '') +
            '" maxlength="30" title="' + esc(ev[bldK] || '楼栋（可留空，写在降低幅度前面）') + '">';
        }
        var fi = 0, ci2 = 0, singleKeys = mixSingleKeys(c.id, bi, b);
        var partHTML = function (pt) {
          if (pt.br) return '<span class="brk"></span>';   /* 模板里同一段落内的换行 */
          if (pt.v != null) return '<span>' + esc(pt.v) + '</span>';
          if (pt.cb) {                            /* 段落内的方框（与模板一致） */
            var ck3 = 'mc' + bi + '_' + (ci2++);
            var on3 = !!ev[ck3];
            var sg3 = singleKeys[ci2 - 1] || '';
            return '<span class="opt-i only' + (on3 ? ' on' : '') + '" data-opts="' + ck3 + '"' +
              (sg3 ? ' data-sgl="' + sg3 + '" title="本组只能选其一"' : '') +
              '><i>' + (on3 ? '√' : '□') + '</i></span>';
          }
          var mk = 'm' + bi + '_' + (fi++);
          var mv = ev[mk] || '';
          var ro5211 = c.id === '5.2.11' && bi === 2 && mk === 'm2_1';
          return '<input class="fill-in' + (ro5211 ? ' ro-fill' : '') + '" data-ek="' + mk + '" value="' + esc(mv) +
            '"' + (ro5211 ? ' readonly title="按可控遮阳调节措施面积 ÷ 有阳光直射的外窗和幕墙透明部分面积自动计算"' : '') +
            ' size="' + Math.max(5, mv.length + 2) + '" placeholder="点击填写">';
        };
        /* 把「□是 □否」这类「方框 + 短选项」聚成不可断行的一组，
           免得窄屏下只有"否"被挤到下一行 */
        var pig = [];
        b.parts.forEach(function (pt) {
          var short = pt.v != null &&
            /^[\s\u3000]*[（(]?(是|否|有|无|能|不能|满足|不满足|免费|收费|合格|不合格)[）)]?[\s\u3000、，,；;]*$/.test(pt.v);
          var last = pig[pig.length - 1];
          if ((pt.cb || short) && last && last.nw) last.items.push(pt);
          else pig.push({ nw: !!(pt.cb || short), items: [pt] });
        });
        pig.forEach(function (g2) {
          var inner = g2.items.map(partHTML).join('');
          out += (g2.nw && g2.items.length > 1) ? '<span class="nw">' + inner + '</span>' : inner;
        });
        out += '</div>';
      } else if (b.t === 'in') {
        var key = 'n' + bi;
        out += '<textarea class="big" data-ek="' + key + '"' +
          (b.loc != null ? ' data-loc="' + esc(b.loc) + '"' : '') +
          ' placeholder="请在此填写简要说明…">' +
          esc(ev[key] || '') + '</textarea>' +
          (lastNote ? (function () {
            var n0 = String(ev[key] || '').replace(/\r/g, '').length;
            var r0 = taPill(n0, parseInt(lastNote, 10) || 0);
            return '<div class="hint ta-count' + (r0.over ? ' over' : '') + (r0.near ? ' near' : '') +
              '" data-max="' + lastNote + '"><span class="ta-pill">' + esc(r0.text) + '</span></div>';
          })() : '');
        lastNote = '';
            } else if (b.t === 'tb') {
        /* 7.2.4 的负荷表按“一栋一张表”渲染，可追加多张，表头可填楼栋 */
        if (c.id === '7.2.4' && bi === 3) {
          out += t724TableHTML(c, st, b, bi);
          return;
        }
        if (c.id === '7.2.8' && bi === 2) {
          out += t728TableHTML(c, st, b, bi);
          return;
        }
        var ncol = spanSum(b.h);
        /* 列数多的表（如 7.1.1 热工参数表）不强制等宽：等宽会把前面的固定文字列撑得过宽，
           把右侧「参照值」「点击填写」挤出可视区，改为按内容自适应 */
        var wide = ncol >= 8;
        var w = (100 / ncol).toFixed(3);
        var cg = '<colgroup>';
        if (!wide) for (var ci = 0; ci < ncol; ci++) cg += '<col style="width:' + w + '%">';
        cg += '</colgroup>';
        var perW = wide ? 84 : (ncol >= 7 ? 172 : 190);
        var seq = tbSeq(b, bi, st, c.id);
        var seqNo = 0;   /* 5.2.2 序号列自动编号，不再让用户填 */
        var impSec = (c.id === '7.2.4' && bi === 1) ? ' data-imp-scope="thermal"' : '';
        out += '<div class="tb-block" style="margin:10px 0"' + impSec + '><div class="scroll-x">' +
          '<table class="tbl ev-tbl' + (wide ? ' ev-tbl-auto' : '') + '" data-bi="' + bi + '" style="width:100%;min-width:' +
          Math.max(wide ? 620 : 680, ncol * perW) + 'px;table-layout:' + (wide ? 'auto' : 'fixed') + '">' + cg +
          /* 表头与表体同处一个 tbody：跨 thead/tbody 的 rowspan 会被浏览器截断，
             而模板里「房间类型」这类表头是纵向跨到下一行的 */
          '<tbody>';
        seq.forEach(function (ent, si) {
          var head = ent.key === 'H';
          var cells = ent.cells || [];
          if (!head) seqNo++;
          var row711 = c.id === '7.1.1' && !head && ent.base != null ? t711RowEval(st, ent.base) : null;
          var needRef711 = !!(row711 && row711.needRef);
          var tds = [];
          var pad = head ? 0 : Math.max(0, ncol - spanSum(cells));
          for (var k0 = 0; k0 < pad; k0++) tds.push('<td></td>');
          var pos = pad;
          cells.forEach(function (cell, cix) {
            var sp = cell.s || 1, col = pos;
            pos += sp;
            if (cell.hid) return;              /* 模板中纵向合并的延续格：不输出 */
            var fail711 = row711 && row711.failByCol ? row711.failByCol[col] : null;
            var colspan = sp > 1 ? ' colspan="' + sp + '"' : '';
            if (cell.rs > 1) {
              var rs2 = tbSpan(seq, si, cell.rs);
              if (rs2 > 1) colspan += ' rowspan="' + rs2 + '"';
            }
            var key = 't' + bi + '_' + (ent.base != null ? ent.base : ent.id) + '_' + col + '_' + sp;
            var keyAttr = esc(key);
            if (head) { tds.push('<th' + colspan + '>' + (esc(cell.v) || '　') + '</th>'); return; }
            if (c.id === '5.2.2' && col === 0) {
              tds.push('<td class="num"' + colspan + '>' + seqNo + '</td>');
              return;
            }
            if (cell.items && cell.items.length) {
              /* 单元格内多选框（模板里的方框，同步支持单选与「以上皆无」排他） */
              var tSgl = optsSingle(cell.items), tExc = optsExclIdx(cell.items);
              var oh = '<td' + colspan + ' class="td-opts"><div class="cell-opts"' +
                (tSgl ? ' data-single="1"' : '') + '>';
              cell.items.forEach(function (it, k) {
                var ok = key + '_' + k, on = !!ev[ok];
                oh += '<span class="opt-i' + (on ? ' on' : '') + '" data-opts="' + esc(ok) + '"' +
                  (k === tExc ? ' data-excl="1"' : '') + '><i>' +
                  (on ? '√' : '□') + '</i>' + esc(it) + '</span>';
              });
              tds.push(oh + '</div></td>');
            } else if (cell.cb1) {
              var on1 = !!ev[key];
              var cbFail = !!(row711 && row711.anyFail);
              var cbNeed = !cbFail && needRef711;
              var cbCls = 'td-cb' + (cbFail ? ' t711-fail' : (cbNeed ? ' t711-warn' : ''));
              var cbTitle = cbFail ? ('不满足：' + t711RowFailText(row711)) : (cbNeed ? '缺少参照值，无法判定，请人工核对' : '');
              tds.push('<td' + colspan + ' class="' + cbCls + '"' +
                (cbTitle ? ' title="' + esc(cbTitle) + '"' : '') +
                '><span class="opt-i only' + (on1 ? ' on' : '') +
                '" data-opts="' + keyAttr + '"><i>' + (on1 ? '√' : '□') + '</i></span>' +
                (cbFail ? '<span class="cell-warn cell-fail">不满足</span>' : (cbNeed ? '<span class="cell-warn">缺参照值</span>' : '')) + '</td>');
            } else if (cell.parts && cell.parts.length) {
              /* 文字 + 行内填空（如“…寿命：___ 年”） */
              var ph2 = '<td' + colspan + ' class="td-mix' + (fail711 ? ' t711-fail-cell' : '') + '"' +
                (fail711 ? ' title="' + esc(fail711.text + '，不满足') + '"' : '') + '>';
              var pk = 0;
              cell.parts.forEach(function (pt) {
                if (pt.v != null) ph2 += '<span>' + esc(pt.v) + '</span>';
                else {
                  var xk = key + '_x' + (pk++), xv = ev[xk] || '';
                  ph2 += '<input class="fill-in" data-ek="' + esc(xk) + '" value="' + esc(xv) +
                    '" size="' + Math.max(5, xv.length + 2) + '" placeholder="点击填写">';
                }
              });
              tds.push(ph2 + '</td>');
            } else if (/^选择一项[。.]?$/.test(String(cell.v || ''))) {
              /* 模板里的 Word 下拉内容控件（6.2.3「是否免费」列）：渲染成「是 / 否」下拉 */
              var selK = key, selV = ev[selK] || '';
              tds.push('<td' + colspan + ' class="td-sel"><select class="ev-sel" data-ek="' + esc(selK) + '">' +
                '<option value="">选择一项</option>' +
                '<option value="是"' + (selV === '是' ? ' selected' : '') + '>是</option>' +
                '<option value="否"' + (selV === '否' ? ' selected' : '') + '>否</option>' +
                '</select></td>');
            } else if (cell.v) tds.push('<td' + colspan + '>' + esc(cell.v) + '</td>');
            else {
              tds.push('<td' + colspan + (fail711 ? ' class="t711-fail-cell" title="' + esc(fail711.text + '，不满足') + '"' : '') +
                '><textarea class="fill ta-fill" rows="1" data-ek="' + keyAttr + '"' +
                (cell.loc != null ? ' data-loc="' + esc(cell.loc) + '"' : '') +
                ' placeholder="点击填写">' + esc(ev[key] || '') + '</textarea></td>');
            }
          });
          if (!head && ent.canAdd) {
            var ops = '<span class="row-ops no-print">' +
              '<b class="rc-add" data-bi="' + bi + '" data-rk="' + esc(ent.key) + '" title="在这一行下面插入一行">＋</b>' +
              (ent.canDel ? '<b class="rc-del" data-bi="' + bi + '" data-rk="' + esc(ent.key) + '" title="删除这一行">✕</b>' : '') +
              '</span>';
            var li = tds.length - 1;
            if (li >= 0) tds[li] = tds[li].replace(/<\/t[dh]>$/, ops + '</td>');
            else tds.push('<td class="rowops-td">' + ops + '</td>');
          }
          var trCls711 = row711 && row711.anyFail ? ' class="t711-fail-row"' : (needRef711 ? ' class="t711-warn-row"' : '');
          out += '<tr' + (head ? ' class="ev-head"'
            : ' data-rk="' + esc(ent.key) + '"' + trCls711) + '>' + tds.join('') + '</tr>';
        });
        out += '</tbody></table></div></div>';
      }
    });
    if (c.id === '7.2.7') out += '</div>';
    return out;
  }

  /* ================= explanation ================= */
  /* 条文说明页「规范更新」卡片（只标在条文说明页，不在条文页标；数据对应 sources.json 的 referencedStandards） */
  var STD_UPDATES = {
    '4.1.8': {
      sub: '《安全色和安全标志》GB 2894-2025，2026-03-01 实施',
      note: '本条条文说明按《安全标志及其使用导则》GB 2894-2008 说明安全标志分类。GB 2894-2008 已于 2026-03-01 废止，由 <b>GB 2894-2025《安全色和安全标志》</b>全部代替；新标准整合安全色、安全标志和工业管道标识，安全标志仍分禁止、警告、指令、提示四类，图形、名称及设置要求按新版核对。',
      extra: [
        '现行：GB 2894-2025《安全色和安全标志》（2025-05-30 发布，2026-03-01 实施）',
        '已废止：GB 2893-2008《安全色》、GB 2894-2008《安全标志及其使用导则》、GB 7231-2003《工业管道的基本识别色、识别符号和安全标识》'
      ]
    },
    '5.1.2': {
      sub: '《住宅项目规范》GB 55038-2025，2025-05-01 实施',
      note: '本条条文说明引用的《住宅建筑规范》GB 50368-2005 已自 2025-05-01 起废止，由 <b>GB 55038-2025《住宅项目规范》</b>代替。厨房、卫生间排气道设计不再引用 GB 50368-2005，按现行强制性规范及《住宅设计规范》GB 50096 等执行；本条评分口径不变。',
      extra: [
        '现行：GB 55038-2025《住宅项目规范》（2025-05-01 实施，代替 GB 50368-2005）',
        '已废止：GB 50368-2005《住宅建筑规范》'
      ]
    },
    '5.1.3': {
      sub: '《安全色和安全标志》GB 2894-2025，2026-03-01 实施',
      note: '本条条文说明第 4 款引用的《工业管道的基本识别色、识别符号和安全标识》GB 7231 已由 <b>GB 2894-2025《安全色和安全标志》</b>全部代替（GB 7231-2003 自 2026-03-01 废止）。非传统水源管道和设备的标识仍应明确、清晰、永久；颜色与识别符号可参照 GB 2894-2025 第 8 章执行。',
      extra: [
        '现行：GB 2894-2025《安全色和安全标志》第 8 章整合原 GB 7231 内容',
        '已废止：GB 7231-2003《工业管道的基本识别色、识别符号和安全标识》（2026-03-01 废止）'
      ]
    },
    '5.2.5': {
      sub: '《安全色和安全标志》GB 2894-2025、《建筑给水排水与节水通用规范》GB 55020-2021',
      note: '本条条文说明引用的 GB 7231 已由 <b>GB 2894-2025《安全色和安全标志》</b>全部代替（GB 7231-2003 自 2026-03-01 废止）。建筑给水排水管道及设备的标识仍按 <b>GB 55020-2021 第 8.1.9 条</b>和本条要求执行，颜色与识别符号可参照 GB 2894-2025 第 8 章。',
      extra: [
        '现行：GB 55020-2021《建筑给水排水与节水通用规范》（2022-04-01 实施）',
        '现行：GB 2894-2025《安全色和安全标志》（2026-03-01 实施），第 8 章整合原 GB 7231 内容'
      ]
    },
    '6.1.4': {
      sub: '《电动自行车安全技术规范》GB 17761-2024，2025-09-01 实施',
      note: '本条条文说明引用的 GB 17761-2018 已于 2025-09-01 废止，由 <b>GB 17761-2024《电动自行车安全技术规范》</b>全部代替。新版将电动自行车定义为以车载电池为能源、实现电驱动或/和电助力功能的两轮自行车，并调整整车质量、防火阻燃、北斗定位等要求；本条停车位配置与评价口径不变。',
      extra: [
        '现行：GB 17761-2024《电动自行车安全技术规范》（2024-12-31 发布，2025-09-01 实施）',
        '已废止：GB 17761-2018《电动自行车安全技术规范》'
      ]
    },
    '7.1.2': {
      sub: '《公共建筑节能设计标准》GB 50189-2015 第 4.2.12 条',
      note: '本条第 2 款只核对空调系统电冷源综合制冷性能系数 <b>SCOP</b>：限值取 <b>GB 50189-2015</b> 第 4.2.12 条及表 4.2.12，按气候区、冷水机组类型和名义制冷量查表；' +
        '多台冷水机组类型不同时，限值按名义制冷量加权确定。设备表只填设备基础参数，不识别、不填其他性能系数列。',
      imgs: [
        { src: 'assets/updates/gb50189-scop.png', alt: 'GB 50189-2015 第 4.2.12 条及表 4.2.12 空调系统电冷源综合制冷性能系数 SCOP' }
      ],
      extra: [
        '现行：GB 50189-2015《公共建筑节能设计标准》，第 4.2.12 条及表 4.2.12 给出空调系统电冷源综合制冷性能系数 SCOP 限值',
        '多台冷水机组、冷却水泵和冷却塔组成的冷水系统，按实际参与运行的所有设备的名义制冷量和耗电功率综合统计；机组类型不同时限值按名义制冷量加权'
      ]
    },
    '7.2.5': {
      sub: '《热泵和冷水机组能效限定值及能效等级》GB 19577-2024，2025-02-01 实施',
      note: '本条冷热源机组能效按 <b>GB 19577-2024</b> 执行（代替 GB 19577-2015、GB 29540-2013、GB 30721-2014、GB 37480-2019）；' +
        '蒸汽型溴化锂吸收式冷（温）水机组自 2025-02-01 起按 GB 19577-2024 评分，此前按 GB 29540-2013（已废止）。' +
        '房间空气调节器仍按 GB 21455-2019（现行）。',
      extra: [
        '现行：GB 19577-2024《热泵和冷水机组能效限定值及能效等级》（2025-02-01 实施）',
        '已废止：GB 29540-2013《溴化锂吸收式冷水机组能效限定值及能效等级》（2025-02-01 废止，并入 GB 19577-2024）',
        '现行：GB 21455-2019《房间空气调节器能效限定值及能效等级》'
      ]
    },
    '7.2.7': {
      sub: '《电力变压器能效限定值及能效等级》GB 20052-2024，2025-02-01 实施',
      note: '本条条文说明引用的 GB 20052 应执行 <b>GB 20052-2024</b>（GB 20052-2020 自 2025-02-01 废止，由 2024 版全部代替）。油浸式、干式配电变压器的空载损耗和负载损耗仍按能效等级 2 级限值核对。',
      extra: [
        '现行：GB 20052-2024《电力变压器能效限定值及能效等级》（2024-04-29 发布，2025-02-01 实施）',
        '已废止：GB 20052-2020《电力变压器能效限定值及能效等级》'
      ]
    },
    '7.2.10': {
      sub: '《坐便器水效限定值及水效等级》GB 25502-2024，2025-05-01 实施',
      note: '本条执行的卫生器具水效等级为 <b>GB 25502-2024</b>（2025-05-01 实施）；' +
        '坐便器水效等级分 3 级（1 级最高），幼儿型坐便器（坐圈离地高度＜370 mm）分 2 级，' +
        '按下图等级指标核对所选器具。',
      imgs: [
        { src: 'assets/updates/gb25502-p1.png', alt: '表 1 坐便器水效等级指标' },
        { src: 'assets/updates/gb25502-p2.png', alt: '幼儿型坐便器水效等级' }
      ],
      extra: [
        '现行（国标委 2026-12-09 复审公示继续有效）：GB 25501-2019 水嘴、GB 28377-2019 小便器、GB 28378-2019 淋浴器、GB 30717-2019 蹲便器',
        '现行：GB 28379-2022 便器冲洗阀（2023-07-01 实施，代替 GB 28379-2012）',
        '未实施：GB 38448-2025《智能坐便器能效水效限定值及等级》（2027-04-01 实施，代替 GB 38448-2019）'
      ]
    },
    '7.2.12': {
      sub: '《住宅项目规范》GB 55038-2025、《建筑给水排水与节水通用规范》GB 55020-2021',
      note: '本条条文说明引用的《住宅建筑规范》GB 50368-2005 第 4.4.3 条已随 GB 50368-2005 于 2025-05-01 废止，住宅项目执行 <b>GB 55038-2025《住宅项目规范》</b>。景观水体补水的现行强制依据见 <b>GB 55020-2021 第 3.4.3 条</b>：非亲水性的室外景观水体用水水源不得采用市政自来水和地下井水。本条仍按雨水补水量大于蒸发量 60% 的评价口径执行。',
      extra: [
        '现行：GB 55038-2025《住宅项目规范》（2025-05-01 实施，代替 GB 50368-2005）',
        '现行：GB 55020-2021《建筑给水排水与节水通用规范》第 3.4.3 条（2022-04-01 实施）',
        '已废止：GB 50368-2005《住宅建筑规范》第 4.4.3 条（2025-05-01 废止）'
      ]
    },
    '8.2.7': {
      sub: '《室外照明干扰光限制规范》GB/T 35626-2017（现行）',
      note: '经全国标准信息公共服务平台核对，本条条文说明引用的 <b>GB/T 35626-2017</b> 仍为现行标准，不存在 GB/T 35626-2023；其修订计划 20251813-T-469《室外照明光污染限制规范》正在批准。新版发布实施前，环境区域划分和本条评分仍按 GB/T 35626-2017 及表 5 执行。',
      extra: [
        '现行：GB/T 35626-2017《室外照明干扰光限制规范》（2018-07-01 实施，2025-07-01 复审结论为修订）',
        '在批：20251813-T-469《室外照明光污染限制规范》（正在批准，尚未发布）'
      ]
    }
  };

  function expInline(s) {
    return esc(String(s == null ? '' : s))
      .replace(/&lt;(\/?)(sub|sup|i|b)&gt;/g, '<$1$2>')
      .replace(/\n/g, '<br>');
  }

  function expFormulaHtml(f) {
    if (!f || !f.html) return '';
    return '<div class="exp-formula">' +
      '<span class="fml-body">' + f.html + '</span>' +
      (f.no ? '<span class="fml-no">' + esc(f.no) + '</span>' : '') +
      '</div>';
  }

  function expCellHtml(x, tag) {
    var o = (x && typeof x === 'object' && !Array.isArray(x)) ? x : { v: x };
    var attrs = '';
    if (o.rs > 1) attrs += ' rowspan="' + o.rs + '"';
    if (o.cs > 1) attrs += ' colspan="' + o.cs + '"';
    return '<' + tag + attrs + '>' + esc(o.v == null ? '' : String(o.v)) + '</' + tag + '>';
  }

  function expFigureHtml(f) {
    if (!f || !f.src) return '';
    return '<figure class="exp-figure">' +
      '<img src="' + esc(f.src) + '" alt="' + esc(f.caption || '条文说明插图') + '" loading="lazy">' +
      (f.caption ? '<figcaption>' + esc(f.caption) + '</figcaption>' : '') + '</figure>';
  }

  function expTableHtml(t) {
    if (!t) return '';
    var headRows = t.headRows || (t.head && t.head.length ? [t.head] : []);
    var head = headRows.length
      ? '<thead>' + headRows.map(function (row) {
        return '<tr>' + (row || []).map(function (x) { return expCellHtml(x, 'th'); }).join('') + '</tr>';
      }).join('') + '</thead>' : '';
    var rows = (t.rows || []).map(function (row) {
      return '<tr>' + (row || []).map(function (x) { return expCellHtml(x, 'td'); }).join('') + '</tr>';
    }).join('');
    var cols = t.widths && t.widths.length
      ? '<colgroup>' + t.widths.map(function (w) { return '<col style="width:' + esc(w) + '">'; }).join('') + '</colgroup>' : '';
    var notes = t.notes && t.notes.length
      ? '<div class="exp-table-notes">' + t.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + '</div>' : '';
    return '<div class="exp-table-wrap">' +
      (t.caption ? '<div class="exp-table-cap">' + esc(t.caption) + '</div>' : '') +
      '<table class="exp-table">' + cols + head + '<tbody>' + rows + '</tbody></table>' + notes + '</div>';
  }

  function expClause(id) {
    if (id === '3.2.8') return (D.meta && D.meta.c328) ? D.meta.c328 : null;
    return BY[id] || null;
  }

  function expHtml(id) {
    var is328 = id === '3.2.8';
    var c = expClause(id);
    if (!c) return '';
    var idx = is328 ? -1 : ORDER.indexOf(id);
    var chName = is328 ? '基本规定' : (CHMAP[c.ch] ? CHMAP[c.ch].name : '');
    var h = '';
    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      (is328
        ? '<a data-go="#/">3 基本规定</a><span class="sep">/</span><a data-go="#/">3.2.8</a><span class="sep">/</span><span>条文说明</span></div>'
        : '<a data-go="#/c/' + esc(c.ch) + '">' + esc(c.ch) + ' ' + esc(chName) + '</a><span class="sep">/</span>' +
          '<a data-go="#/c/' + esc(c.ch) + '/' + esc(id) + '">' + esc(id) + '</a><span class="sep">/</span><span>条文说明</span></div>');
    var prevId = idx > 0 ? ORDER[idx - 1] : null;
    var nextId = idx < ORDER.length - 1 ? ORDER[idx + 1] : null;
    h += '<div class="exp-wrap">' +
      '<div class="exp-head">' +
      '<div class="exp-title-row"><span class="exp-id">' + esc(id) + '</span><h2>条文说明</h2>' +
      '<span class="exp-sec">' + esc(c.ch) + ' ' + esc(chName) + (c.secName ? ' · ' + esc(c.secName) : '') + '</span></div>' +
      '<div class="exp-meta"><span class="tag">GB/T 50378-2019（2024年版）</span>' +
      (c.pg ? '<span class="tag">标准 PDF 第 ' + esc(c.pg) + ' 页</span>' : '') +
      '<span class="tag warn">仅供理解参考，不具备与标准正文同等法律效力</span></div>' +
      '</div>' +
      '<div class="exp-quote"><span class="q-lb">条文原文</span>' +
      '<b>' + esc(id) + '</b>　' + esc(c.title).replace(/\n/g, '<br>') + '</div>' +
      '<article class="exp-body">';
    if (c.ex && c.ex.length) {
      var exTables = c.exTables || [];
      var exFigures = c.exFigures || [];
      var exFormulas = c.exFormulas || [];
      c.ex.forEach(function (p, i) {
        h += '<p>' + expInline(p) + '</p>';
        exFigures.forEach(function (f) {
          if (f && (f.after == null ? c.ex.length - 1 : f.after) === i) h += expFigureHtml(f);
        });
        exFormulas.forEach(function (f) {
          if (f && (f.after == null ? c.ex.length - 1 : f.after) === i) h += expFormulaHtml(f);
        });
        exTables.forEach(function (t) {
          if (t && (t.after == null ? c.ex.length - 1 : t.after) === i) h += expTableHtml(t);
        });
      });
    } else h += '<p class="exp-none">本标准未单列本条条文说明。</p>';
    h += '</article>';

    /* 规范更新（只标在条文说明页，不标条文页）：数据对应 sources.json 的 referencedStandards，仅对已换版/废止或需澄清现行状态的引用标准出现 */
    var upd = STD_UPDATES[c.id];
    if (upd) {
      h += '<div class="up-card">' +
        '<div class="up-hd"><h3>规范更新</h3>' +
        '<span class="up-sub">' + esc(upd.sub) + '</span></div>' +
        '<div class="up-bd">' +
        '<div class="up-note">' + upd.note + '</div>' +
        (upd.imgs && upd.imgs.length ? '<div class="up-imgs">' + upd.imgs.map(function (im) {
          return '<figure><img src="' + esc(im.src) + '" alt="' + esc(im.alt) + '"></figure>';
        }).join('') + '</div>' : '') +
        (upd.extra && upd.extra.length ? '<ul class="up-list">' + upd.extra.map(function (t) {
          return '<li>' + esc(t) + '</li>';
        }).join('') + '</ul>' : '') +
        '</div></div>';
    }

    /* 技术细则：条文说明下面单独一栏（只保留原书截图，不再提供 OCR 文字版） */
    var crops = (c.txc && c.txc.length) ? c.txc : null;
    var hasImg = !!(crops || (c.txp && c.txp.length));
    h += '<article class="exp-body exp-rule" data-cid="' + esc(id) + '"><div class="exp-rule-h">' +
      '<span class="er-t">技术细则<em>《绿色建筑评价标准技术细则》（2024年版）</em></span>' +
      '</div>';

    h += '<div class="tx-pane" data-pane="img">';
    if (crops) {
      crops.forEach(function (f, fi) {
        h += '<figure class="tx-pg"><figcaption>技术细则原文' +
          (crops.length > 1 ? '（' + (fi + 1) + '/' + crops.length + '）' : '') +
          '<span class="tx-zoom">点击放大</span></figcaption>' +
          '<img src="tx/' + esc(f) + '" data-pg="' + esc(c.txp ? c.txp[0] : '') + '" loading="lazy" alt="技术细则原文"></figure>';
      });
      h += '<p class="tx-hint">已按本条截取原书相应段落，去掉页眉页脚和其他条文。</p>';
    } else if (hasImg) {
      for (var pp = c.txp[0]; pp <= c.txp[1]; pp++) {
        var pn = ('00' + pp).slice(-3);
        h += '<figure class="tx-pg"><figcaption>原书第 ' + esc(pp) + ' 页</figcaption>' +
          '<img src="tx/p' + esc(pn) + '.jpg" data-pg="' + esc(pp) + '" loading="lazy" alt="原书第 ' + esc(pp) + ' 页"></figure>';
      }
      h += '<p class="tx-hint">截图为扫描原件，点图片可放大。</p>';
    } else h += '<p class="exp-none">本条没定位到原书页，暂无截图。</p>';
    h += '</div>';
    h += '</article><div class="exp-foot no-print">';
    h += prevId
      ? '<a class="exp-nav" data-go="#/c/' + esc(BY[prevId].ch) + '/' + esc(prevId) + '/exp">' +
        '<i>← 上一条</i><b>' + esc(prevId) + '　' + esc(BY[prevId].title.slice(0, 10)) + '</b></a>'
      : '<span class="exp-nav off"><i>← 上一条</i><b>已是最前</b></span>';
    h += '<a class="exp-nav mid" data-go="' + (is328 ? '#/' : '#/c/' + esc(c.ch) + '/' + esc(id)) + '">' +
      (is328 ? '返回首页表 1' : '返回条文 ' + esc(id)) + '</a>';
    h += nextId
      ? '<a class="exp-nav next" data-go="#/c/' + esc(BY[nextId].ch) + '/' + esc(nextId) + '/exp">' +
        '<i>下一条 →</i><b>' + esc(nextId) + '　' + esc(BY[nextId].title.slice(0, 10)) + '</b></a>'
      : '<span class="exp-nav off next"><i>下一条 →</i><b>已是最后</b></span>';
    h += '</div></div>';
    return h;
  }
  function renderExp(id) {
    var c = expClause(id);
    if (!c) return go('#/');
    view.innerHTML = expHtml(id);
  }

  /* ================= events ================= */
  function openTxView(src, pg) {
    var d = document.createElement('div');
    d.className = 'tx-view';
    var bar = document.createElement('div');
    bar.className = 'tx-view-bar';
    bar.textContent = '原书第 ' + String(pg == null ? '' : pg) + ' 页 · 点击任意处关闭';
    var img = document.createElement('img');
    img.setAttribute('src', String(src || ''));
    img.setAttribute('alt', '原书第 ' + String(pg == null ? '' : pg) + ' 页');
    d.appendChild(bar);
    d.appendChild(img);
    document.body.appendChild(d);
  }
  document.addEventListener('click', function (e) {
    var t = e.target;

    /* 7.1.1 不满足汇总条：点击条目定位并闪烁对应单元格 */
    var jump711 = t.closest && t.closest('[data-t711-key]');
    if (jump711) {
      e.preventDefault();
      t711LocateCell(jump711.getAttribute('data-t711-key'));
      return;
    }

    /* 字段来源表筛选：全部 / 原文 / 计算·规范 / 已修改 */
    var provBtn = t.closest && t.closest('[data-prov-filter]');
    if (provBtn) {
      e.preventDefault();
      var pbox = provBtn.closest('.prov');
      var pflt = provBtn.getAttribute('data-prov-filter') || 'all';
      if (pbox) {
        Array.prototype.forEach.call(pbox.querySelectorAll('.prov-fbtn'), function (b) {
          b.classList.toggle('on', b === provBtn);
        });
        Array.prototype.forEach.call(pbox.querySelectorAll('.prov-frow'), function (tr) {
          var grp = tr.getAttribute('data-prov-fgrp') || '';
          var mod = tr.getAttribute('data-prov-fmod') === '1';
          tr.hidden = !(pflt === 'all' || (pflt === 'doc' && grp === 'doc') ||
            (pflt === 'calcstd' && grp === 'calcstd') || (pflt === 'mod' && mod));
        });
      }
      return;
    }

    /* 首页自评等级：手动采用按当前数据计算的等级，不自动覆盖用户选择 */
    var syncGradeBtn = t.closest && t.closest('[data-sync-level]');
    if (syncGradeBtn) {
      e.preventDefault();
      syncDeclaredLevel();
      return;
    }
    /* 深圳绿色专篇：上传建筑说明识别项目概况 / 导出绿色专篇 */
    if (t.closest && t.closest('#btnSzExport')) {
      e.preventDefault();
      exportShenzhen();
      return;
    }
    if (t.closest && t.closest('#btnReviewExport')) {
      e.preventDefault();
      exportReview();
      return;
    }
    var impReportBtn = t.closest && t.closest('#btnImportReport');
    if (impReportBtn) {
      e.preventDefault();
      importReport();
      return;
    }

    /* 建设单位 / 参与单位：加一行、删一行 */
    if (t.closest && (t.closest('[data-mf-add]') || t.closest('[data-mf-del]'))) {
      e.preventDefault();
      var addK = t.closest('[data-mf-add]') ? t.closest('[data-mf-add]').getAttribute('data-mf-add') : '';
      var delK = t.closest('[data-mf-del]') ? t.closest('[data-mf-del]').getAttribute('data-mf-del') : '';
      var key = addK || delK;
      var lines = String(S.project[key] || '').split(/\r?\n/);
      if (!lines.length) lines = [''];
      if (addK) {
        lines.push('');
      } else {
        var ri = parseInt(t.closest('[data-mf-del]').getAttribute('data-mf-ri'), 10) || 0;
        lines.splice(ri, 1);
        if (!lines.length) lines = [''];
      }
      S.project[key] = lines.join('\n');
      save();
      /* 只重绘这一组单位行，不再整页 renderHome（首页含全部统计和表格，开销大） */
      var mbox = document.querySelector('.mf-list[data-mf="' + key + '"]');
      if (mbox) mbox.innerHTML = mfListRowsHTML(key);
      else renderHome();
      /* 加行后把焦点放到新行 */
      if (addK) {
        var box = document.querySelector('.mf-list[data-mf="' + key + '"]');
        var ins = box ? box.querySelectorAll('input') : [];
        if (ins.length) ins[ins.length - 1].focus();
      }
      return;
    }

    /* 控制项批量确认：首页作用全部章节，章节页只作用本章；不改动已选「不达标」的 */
    var bulkBtn = t.closest && t.closest('[data-ctl-all]');
    if (bulkBtn) {
      e.preventDefault();
      var bulkScope = bulkBtn.getAttribute('data-ctl-all') || '*';
      var bulkIds = [];
      CS.forEach(function (c) {
        if (c.type !== 'control') return;
        if (bulkScope !== '*' && c.ch !== bulkScope) return;
        if (ctlVal(c.id) === 'u') bulkIds.push(c.id);
      });
      if (!bulkIds.length) { toast('当前没有待确认的控制项'); return; }
      if (!confirm('将把 ' + bulkIds.length + ' 条待确认控制项全部标记为「达标」。请确认已逐条核对评价结论，继续吗？')) return;
      bulkIds.forEach(function (id) {
        var s = cs(id);
        s.v = 'y';
        delete s.ok;
      });
      save();
      var bulkY = window.scrollY || 0;
      if (CUR.page === 'home') renderHome();
      else if (CUR.page === 'chapter') renderChapter(CUR.code);
      renderTopMid(); renderNav();
      if (bulkY) window.scrollTo(0, bulkY);
      toast('已把 ' + bulkIds.length + ' 条控制项设为达标');
      return;
    }

    /* 数据异常页：重置本机存档。
       主窗口的自动存档在主进程（autosave-v2），只清 localStorage 会在重载后又把同一份坏数据读回来，
       看起来就是点了没反应、反复回到这一页。两边一起清。 */
    if (t.closest && t.closest('#btnResetStore')) {
      e.preventDefault();
      var btnR = t.closest('#btnResetStore');
      var done = function () {
        try { localStorage.removeItem(KEY); localStorage.removeItem('gbrpt_docs_v1'); } catch (err) { }
        location.reload();
      };
      try { if (btnR) btnR.textContent = '正在重置…'; } catch (err2) { }
      var pc = (window.GBApi && window.GBApi.autosaveClear) ? window.GBApi.autosaveClear() : null;
      if (pc && pc.then) pc.then(done, done); else done();
      return;
    }

    /* 智能识别（模型可配置） */
    if (t.closest && t.closest('#btnAI')) {
      e.preventDefault();
      aiOpen();
      return;
    }
    if (t.closest && t.closest('#aiSaveBtn')) {
      e.preventDefault();
      var sc = aiReadFields();
      aiCfgSave(sc);
      toast(sc.saveKey ? '识别设置已保存到本机（含 API Key）' : '识别设置已保存到本机（未保存 API Key）');
      return;
    }
    if (t.closest && t.closest('#aiTest')) {
      e.preventDefault();
      var tc = aiReadFields();
      if (tc.engine === 'local') { aiLog('本地规则不需要联网测试。', 'muted'); return; }
      if (!tc.base || !tc.model) { aiLog('先填 API 地址和模型名称。', 'err'); return; }
      if (!(window.GBApi && window.GBApi.aiTest)) { aiLog('当前环境不支持测试连接（仅桌面端可用）。', 'err'); return; }
      aiLog('测试 ' + tc.base + ' …', 'muted');
      var tp = window.GBApi.aiTest(tc);
      if (!tp || !tp.then) { aiLog('× 测试连接调用失败', 'err'); return; }
      tp.then(function (r) {
        if (r && r.ok) aiLog('✓ 连接正常（' + r.ms + ' ms）：' + (r.reply || ''), 'ok');
        else aiLog('× ' + ((r && r.error) || '连接失败'), 'err');
      }).catch(function (e) {
        aiLog('× ' + String((e && e.message) || e || '连接失败'), 'err');
      });
      return;
    }
    if (t.closest && t.closest('#aiRun')) {
      e.preventDefault();
      aiRun();
      return;
    }
    if (t.closest && t.closest('#aiCancel')) {
      e.preventDefault();
      aiCancelRead();
      return;
    }

    /* 互斥型条文：一键只保留最高分那款 */
    var fixE = t.closest && t.closest('#fixExc');
    if (fixE) {
      e.preventDefault();
      var fid = fixE.getAttribute('data-cl'), fst = cs(fid), fcl = BY[fid];
      var bestV = 0, bestI = -1;
      (fst.s || []).forEach(function (v, i) {
        if (v !== '' && v != null && num(v) > bestV) { bestV = num(v); bestI = i; }
      });
      /* 保留下来的分若落在「同款高标准档」行（hid），要挪回款首行 —— 只有款首行参与计分 */
      var headMap = [], bsF = 0;
      if (fcl) {
        stTables(fcl).forEach(function (tb) {
          var hd = tblGroupHeads(tb.r);
          tb.r.forEach(function (row, i) { headMap[bsF + i] = bsF + (hd[i] >= 0 ? hd[i] : i); });
          bsF += tb.r.length;
        });
      }
      var tgtI = (headMap[bestI] != null ? headMap[bestI] : bestI);
      (fst.s || []).forEach(function (v, i) { if (i !== tgtI) fst.s[i] = ''; });
      if (bestI >= 0 && tgtI !== bestI) fst.s[tgtI] = bestV;
      fst.ql = 's'; fst.q = '';        /* 明细已改 → 作废旧的得分表手选值 */
      save(); renderClause(fid);
      toast('已只保留 ' + r1(bestV) + ' 分');
      return;
    }

    var goEl = t.closest('[data-go]');
    if (goEl) { e.preventDefault(); return go(goEl.getAttribute('data-go')); }

    /* 点截图放大 */
    var pgImg = t.closest('.tx-pg img');
    if (pgImg) { e.preventDefault(); return openTxView(pgImg.getAttribute('src'), pgImg.getAttribute('data-pg')); }
    if (t.closest('.tx-view')) {
      e.preventDefault();
      var vv = t.closest('.tx-view');
      vv.parentNode.removeChild(vv);
      return;
    }
    var pick = t.closest('[data-imgpick]');
    if (pick) { e.preventDefault(); return pickImage(+pick.getAttribute('data-imgpick')); }
    var delImg = t.closest('[data-imgdel]');
    if (delImg) {
      e.preventDefault();
      var di = delImg.getAttribute('data-imgdel');
      if (S.scene) delete S.scene['img' + di];
      save(); renderHome(); toast('已删除图片');
      return;
    }

    if (t.closest('#brand')) return go('#/');

    if (CUR.page === 'chapter') {
      var seg = t.closest('.seg-i');
      if (seg) {
        e.stopPropagation();
        var box = seg.closest('[data-ctl]');
        var st0 = cs(box.getAttribute('data-ctl'));
        var vv0 = seg.getAttribute('data-v');
        st0.v = vv0 === 'u' ? '' : vv0;
        var eff0 = (st0.v === 'y' || st0.v === 'n') ? st0.v : 'u';
        save();
        /* 只刷新这一格三态和章节/顶部合计，不再重绘整张条文表 */
        box.querySelectorAll('.seg-i').forEach(function (el) {
          var dv = el.getAttribute('data-v');
          var on = dv === eff0;
          el.className = 'seg-i' + (on ? (dv === 'y' ? ' on-y' : dv === 'n' ? ' on-n' : ' on-u') : '');
          var ii = el.querySelector('i');
          if (ii) ii.textContent = on ? '√' : '□';
        });
        renderTopMid(); refreshChapterMeta();
        return;
      }
      var cb = t.closest('.cbx');
      if (cb && cb.dataset.cl) {
        e.stopPropagation();
        var s = cs(cb.dataset.cl);
        s.ok = !s.ok; save(); return renderChapter(CUR.code);
      }
      var lk = t.closest('[data-clause-link]');
      if (lk) return go('#/c/' + CUR.code + '/' + lk.getAttribute('data-clause-link'));
      return;
    }

    if (CUR.page === 'clause') {
      var id = CUR.id, st = cs(id), c = BY[id];
      if (t.closest('#btnExp') || t.closest('#btnExp2')) return go('#/c/' + c.ch + '/' + id + '/exp');
      if (t.closest('#btnBack2') || t.closest('#btnBack')) {
        FLASH_ID = id;
        return go('#/c/' + c.ch);
      }
      if (t.closest('#btnPrev') || t.closest('#btnPrev2')) {
        var i = ORDER.indexOf(id); if (i > 0) go('#/c/' + BY[ORDER[i - 1]].ch + '/' + ORDER[i - 1]); return;
      }
      if (t.closest('#btnNext') || t.closest('#btnNext2')) {
        var j = ORDER.indexOf(id); if (j < ORDER.length - 1) go('#/c/' + BY[ORDER[j + 1]].ch + '/' + ORDER[j + 1]); return;
      }
      if (t.closest('#addRow')) { st.att.push(['', '', '']); save(); return renderClause(id); }
      if (t.classList.contains('del-row')) {
        if (st.att.length <= 1) return toast('至少保留一行');
        st.att.splice(+t.dataset.r, 1); save(); return renderClause(id);
      }
      var tb724Add = t.closest('.tb724-add');
      if (tb724Add) {
        add724Table(tb724Add.getAttribute('data-pos'));
        return;
      }
      var tb724Del = t.closest('.tb724-del');
      if (tb724Del) {
        if (!window.confirm('确定删除这张 ' + id + ' 楼栋表吗？\n表内已填内容和识别记录会一起删除，删除后 8 秒内可点提示条上的「撤销」恢复。')) return;
        var gid724 = tb724Del.getAttribute('data-gid');
        runUndoable([id], function () { del724Table(gid724); }, '已删除 ' + id + ' 楼栋表', true);
        return;
      }
      var tb728Add = t.closest('.tb728-add');
      if (tb728Add) {
        add728Table();
        return;
      }
      var tb728Del = t.closest('.tb728-del');
      if (tb728Del) {
        if (!window.confirm('确定删除这张 ' + id + ' 楼栋表吗？\n表内已填内容和识别记录会一起删除，删除后 8 秒内可点提示条上的「撤销」恢复。')) return;
        var gid728 = tb728Del.getAttribute('data-gid');
        runUndoable([id], function () { del728Table(gid728); }, '已删除 ' + id + ' 楼栋表', true);
        return;
      }
      var rcAdd = t.closest('.rc-add'), rcDel = t.closest('.rc-del'), tbAdd = t.closest('.tb-add');
      if (rcAdd || rcDel || tbAdd) {
        var y0 = window.scrollY;
        var bi0 = rcAdd ? +rcAdd.getAttribute('data-bi') : (rcDel ? +rcDel.getAttribute('data-bi') : +tbAdd.getAttribute('data-bi'));
        /* 5.1.1 与 5.2.1 共用同一批房间：加行 / 删行同步到另一条，两表行数不会脱节 */
        var linkId = (IA_TABLE[id] && bi0 === 2) ? ((id === '5.1.1') ? '5.2.1' : '5.1.1') : '';
        if (rcAdd) {
          var keyA = rcAdd.getAttribute('data-rk');
          var posA = linkId ? iaRowKeys(id, bi0).indexOf(keyA) : -1;
          var keysBA = linkId ? iaRowKeys(linkId, 2) : [];
          addTbRow(id, bi0, keyA);
          if (linkId) addTbRow(linkId, 2, (posA >= 0 && keysBA[posA]) ? keysBA[posA] : '__last');
        } else if (rcDel) {
          var key0 = rcDel.getAttribute('data-rk'), pos0 = iaRowKeys(id, bi0).indexOf(key0);
          var keysB = linkId ? iaRowKeys(linkId, 2) : [];
          delTbRow(id, bi0, key0);
          if (linkId && pos0 >= 0 && keysB[pos0]) delTbRow(linkId, 2, keysB[pos0]);
        } else {
          addTbRow(id, bi0, '__last');
          if (linkId) addTbRow(linkId, 2, '__last');
        }
        save(); renderClause(id); window.scrollTo(0, y0);
        return;
      }
      var chip = t.closest('.opt-chip');
      if (chip) {
        var ri = +chip.dataset.i, v = +chip.dataset.v, grp = chip.dataset.g;
        var cval = num(st.s[ri]);
        var setV = (cval === v) ? '' : v;
        // 同一"款"内互斥（档位才互斥；并列措施可同时勾选，如 5.2.8 公建三项）
        if (setV !== '' && chip.dataset.par !== '1') {
          if (clauseExclusive(c) && stTables(c).length === 1) {
            view.querySelectorAll('.score-sel, .score-num').forEach(function (el) {
              var oi = +el.dataset.i;
              if (oi !== ri) { el.value = ''; st.s[oi] = ''; }
            });
            view.querySelectorAll('.opt-chip[data-g]').forEach(function (el) {
              if (el !== chip) el.classList.remove('on');
            });
          } else {
            view.querySelectorAll('.score-sel[data-g="' + grp + '"]').forEach(function (el) {
              var oi = +el.dataset.i;
              if (oi !== ri) { el.value = ''; st.s[oi] = ''; }
            });
            view.querySelectorAll('.opt-chip[data-g="' + grp + '"]').forEach(function (el) {
              if (el !== chip) el.classList.remove('on');   /* 同一款内其它档位取消点亮 */
            });
          }
        }
        st.s[ri] = setV;
        st.ql = 's';                    /* 明细后改 → 以明细为准 */
        st.q = '';                      /* 清掉之前得分表手选的旧值，避免「手选 X 分」的过期提示 */
        var box = view.querySelector('.score-sel[data-i="' + ri + '"], .score-num[data-i="' + ri + '"]');
        if (box) box.value = (setV === '' ? '' : String(setV));
        chip.classList.toggle('on', setV !== '');
        save();
        refreshTot();
        var pl = document.getElementById('clausePill');
        if (pl) pl.textContent = '本条自评得分 ' + clauseAuto(id) + ' / ' + clauseCap(c);
        renderTopMid();
        return;
      }
      var pcEl = t.closest('.pc-opt');
      if (pcEl) {
        var pcKey = pcEl.getAttribute('data-pc'), pcGrp = pcEl.getAttribute('data-pcg');
        st.ev = st.ev || {};
        var wasOn = !!st.ev[pcKey];
        Object.keys(st.ev).forEach(function (kk) { if (kk.indexOf('pc_' + pcGrp + '_') === 0) delete st.ev[kk]; });
        if (!wasOn) st.ev[pcKey] = true;
        save();
        view.querySelectorAll('.pc-opt[data-pcg="' + pcGrp + '"]').forEach(function (el) {
          var onNow = !!st.ev[el.getAttribute('data-pc')];
          el.classList.toggle('on', onNow);
          var ii = el.querySelector('i'); if (ii) ii.textContent = onNow ? '√' : '□';
        });
        return;
      }
      var optEl = t.closest('.opt-i');
      if (optEl) {
        var ok2 = optEl.getAttribute('data-opts');
        st.ev = st.ev || {};
        var wasOn = !!st.ev[ok2];
        var grp2 = optEl.parentNode;
        var sg2 = optEl.getAttribute('data-sgl');
        var clearOne = function (el) {
          var k3 = el.getAttribute('data-opts');
          if (!k3 || !st.ev[k3]) return;
          delete st.ev[k3];
          el.classList.remove('on');
          var i3 = el.querySelector('i'); if (i3) i3.textContent = '□';
        };
        if (!wasOn) {
          if (sg2) {
            /* 显式互斥组：同一组键在整条条文视图内只能亮一个（可跨模板块） */
            view.querySelectorAll('.opt-i[data-sgl="' + sg2 + '"]').forEach(function (el) {
              if (el !== optEl) clearOne(el);
            });
          } else if (grp2 && grp2.querySelectorAll) {
            var isSingle = !!(grp2.getAttribute && grp2.getAttribute('data-single') === '1');
            var isExcl = optEl.getAttribute('data-excl') === '1';
            if (isSingle || isExcl) {
              /* 单选组（是/否、所在地…）或勾了排他项「以上皆无」：组内其他全部取消 */
              grp2.querySelectorAll('.opt-i').forEach(function (el) { if (el !== optEl) clearOne(el); });
            } else {
              /* 多选组勾普通项：把「以上皆无」取消 */
              grp2.querySelectorAll('.opt-i[data-excl="1"]').forEach(clearOne);
            }
          }
        }
        if (wasOn) delete st.ev[ok2]; else st.ev[ok2] = true;
        optEl.classList.toggle('on', !!st.ev[ok2]);
        var oi = optEl.querySelector('i');
        if (oi) oi.textContent = st.ev[ok2] ? '√' : '□';
        save();
        if (CUR.id === '7.1.1') {
          var trW = optEl.closest('tr'), mkW = ok2.match(/^t4_(\d+)_/);
          if (trW && mkW) t711MarkRow(trW, st, +mkW[1]);
        }
        /* 勾选后按「满足 N 项」规则自动给分，并刷新本条 */
        if (CUR.id && autoFillByChecks(BY[CUR.id])) {
          var sy0 = window.scrollY;
          renderClause(CUR.id);
          window.scrollTo(0, sy0);
        }
        return;
      }
      var seg2 = t.closest('.seg-i');
      if (seg2) {
        var box3 = seg2.closest('[data-ctl]');
        var vv3 = seg2.getAttribute('data-v');
        st.v = vv3 === 'u' ? '' : vv3;
        var eff3 = (st.v === 'y' || st.v === 'n') ? st.v : 'u';
        save();
        box3.querySelectorAll('.seg-i').forEach(function (el) {
          var dv = el.getAttribute('data-v');
          var on = dv === eff3;
          el.className = 'seg-i' + (on ? (dv === 'y' ? ' on-y' : dv === 'n' ? ' on-n' : ' on-u') : '');
          var ii = el.querySelector('i');
          if (ii) ii.textContent = on ? '√' : '□';
        });
        renderTopMid(); return;
      }
      var box2 = t.closest('.cbx');
      if (box2) {
        var k = box2.dataset.k;
        if (k === 'ok') {
          st.ok = !st.ok; box2.classList.toggle('on', st.ok); save(); renderTopMid(); return;
        }
        if (k === 'mt') {
          st.mt = st.mt || {};
          var mi = parseInt(box2.dataset.i, 10) || 0;
          var msp = parseInt(box2.dataset.span, 10) || 1;
          var mon = !st.mt[mi];
          /* 模板里这一行是一格（名称跨多行、只有一处复选框），勾选要整组同步 */
          for (var mq = 0; mq < msp; mq++) st.mt[mi + mq] = mon;
          box2.classList.toggle('on', mon);
          save(); return;
        }
        if (k === 'bt715') {
          st.ev = st.ev || {};
          var idx715 = +box2.dataset.i || 0;
          var key715 = 'bt715_' + idx715;
          var legacy715 = T715_LEGACY[idx715] || '';
          var next715 = !t715On(st.ev, idx715);
          if (legacy715) delete st.ev[legacy715];
          st.ev[key715] = next715;
          box2.classList.toggle('on', next715);
          /* 结构类型勾选属于得分明细的修改：作废旧的得分表手选值，并立即重绘本条让分值/提示同步 */
          st.ql = 's'; st.q = '';
          save();
          var sy715 = window.scrollY;
          if (renderClauseIfCurrent('7.2.15')) window.scrollTo(0, sy715);
          return;
        }
      }
      return;
    }

    if (CUR.page === 'exp') {
      var idx = ORDER.indexOf(CUR.id);
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;

    if (t.dataset && t.dataset.mfK) {
      /* 多行列表：把同一组的输入框按顺序收集成换行文本 */
      var bk = t.dataset.mfK;
      var box2 = document.querySelector('.mf-list[data-mf="' + bk + '"]');
      var vals = box2 ? [].map.call(box2.querySelectorAll('input'), function (x) { return x.value; }) : [t.value];
      S.project[bk] = vals.join('\n'); save();
      return;
    }
    if (t.dataset && t.dataset.sz) {
      szZ()[t.dataset.sz] = t.value; save();
      return;
    }
    if (t.dataset && t.dataset.rv) {
      rvZ()[t.dataset.rv] = t.value; save();
      return;
    }
    if (t.dataset && t.dataset.p !== undefined) {
      S.project[t.dataset.p] = t.value; save();
      if (t.dataset.p === 'level') refreshGradeHint();
      /* 建筑类型会影响住宅/公建条文的计分与显示，改完即时重算当前页并保持原滚动位置与焦点 */
      if (t.dataset.p === 'type') {
        var syType = window.scrollY || window.pageYOffset || 0;
        renderTopMid(); route();
        if (syType) window.scrollTo(0, syType);
        var selType = document.querySelector('[data-p="type"]');
        if (selType && selType.focus) { try { selType.focus({ preventScroll: true }); } catch (e2) { } }
      }
      return;
    }

    if (t.dataset && t.dataset.scene) {
      S.scene = S.scene || {};
      S.scene[t.dataset.scene] = t.value;
      save(); return;
    }

    if (t.dataset && t.dataset.tk) {
      var kp = t.dataset.tk.split('.');
      S.tech = S.tech || {};
      S.tech[kp[0]] = S.tech[kp[0]] || {};
      S.tech[kp[0]][kp[1]] = t.value;
      save(); return;
    }

    if (CUR.page !== 'clause') return;
    var id = CUR.id, st = cs(id), c = BY[id];

    if (t.classList && t.classList.contains('score-num')) {
      var cn = BY[CUR.id], sn = cn ? cs(CUR.id) : null;
      if (cn && sn) {
        var lo = parseFloat(t.dataset.min) || 0, hi = parseFloat(t.dataset.max) || 0;
        var rawv = t.value.replace(/[^\d.]/g, '');
        if (rawv !== t.value) t.value = rawv;
        var vn = rawv === '' ? '' : Math.min(Math.max(Math.round(num(rawv)), lo), hi);
        var gapN = parseFloat(t.dataset.gap) || 0;
        if (gapN && vn !== '' && vn > 0 && vn < gapN) vn = 0;   /* 未达起步档（如 9.2.7 不足 10%）按 0 分 */
        if (rawv !== '' && num(rawv) !== vn) t.value = vn;
        sn.s[+t.dataset.i] = vn;
        sn.ql = 's'; sn.q = '';
        /* 区间款也属互斥（7.2.9 达到 10% 或不足 10%，二选一） */
        if (vn !== '' && clauseExclusive(cn)) {
          view.querySelectorAll('.score-sel, .score-num').forEach(function (el) {
            if (+el.dataset.i !== +t.dataset.i) { el.value = ''; sn.s[+el.dataset.i] = ''; }
          });
          view.querySelectorAll('.opt-chip[data-g]').forEach(function (el) {
            if (+el.dataset.i !== +t.dataset.i) el.classList.remove('on');
          });
        }
        save(); refreshTot(); renderTopMid();
        var pln = document.getElementById('clausePill');
        if (pln) pln.textContent = '本条自评得分 ' + clauseAuto(CUR.id) + ' / ' + clauseCap(cn);
      }
      return;
    }
    if (t.classList.contains('fill') || t.classList.contains('fill-in') ||
      t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') {
      var key = t.dataset.ek;
      if (key) {
        st.ev = st.ev || {};
        st.ev[key] = t.value;
        if (id === '5.2.1') {
          var m521 = key.match(/^t2_([^_]+)_(\d+)_1$/);
          if (m521 && (+m521[2] % 2 === 1)) iaCheck521Row(m521[1]);
        }
        if (id === '7.2.6') {
          if (/^t(?:6|13)_[^_]+_6_1$/.test(key)) (st.auto726 = st.auto726 || {})[key] = 0;
          t726Recalc(st.ev, true); t726Score(st.ev); t726SyncScoreUI();
        }
        if (id === '7.2.4' && /^(?:t3_|g724_[A-Za-z0-9]+_)(?:3_2_2|2_[23]_1)$/.test(key)) {
          t724RescoreLoad(st);
          syncClauseScoreUI('7.2.4');
        }
        if (id === '7.2.8') {
          var m728k = key.match(/^(?:(m1_0|t2_3_3_1|t2_2_2_1|t2_2_3_1)|g728_([A-Za-z0-9]+)_(pct|3_3_1|2_2_1|2_3_1))$/);
          if (m728k) {
            var gid728 = m728k[2] || 'main';
            var k728 = m728k[1] || m728k[3];
            var isPct728 = (k728 === 'm1_0' || k728 === 'pct');
            var isRate728 = (k728 === 't2_3_3_1' || k728 === '3_3_1');
            if (isPct728 || isRate728) {
              /* 主表降低幅度同时存在于顶部模板段落 m1_0 和表内 t2_3_3_1，追加表同理；
                 两边同步保存，避免计分仍读旧字段或导出文字与表格不一致 */
              var twin728 = isPct728 ? (t728Prefix(gid728) + '3_3_1') : t728PctKey(gid728);
              st.ev[twin728] = t.value;
              var twinEl728 = view.querySelector('[data-ek="' + twin728 + '"]');
              if (twinEl728 && twinEl728 !== t) twinEl728.value = t.value;
            }
            t728Rescore(st);
            syncClauseScoreUI('7.2.8');
          }
        }
        if (id === '5.2.11') {
          if (key === 'm1_0' || key === 'm2_0') {
            var pct5211v = t5211CalcPct(st.ev);
            st.ev.m2_1 = pct5211v;
            var pctEl5211 = view.querySelector('[data-ek="m2_1"]');
            if (pctEl5211) pctEl5211.value = pct5211v;
          }
        }
        if (id === '7.1.1') {
          var m711w = key.match(/^t4_(\d+)_/);
          var tr711w = t.closest('tr');
          if (m711w && tr711w) t711MarkRow(tr711w, st, +m711w[1]);
        }
        save();
      }
      return;
    }
    if (t.dataset.k === 'att') {
      var r = +t.dataset.r, cc = +t.dataset.c;
      st.att[r] = st.att[r] || ['', '', ''];
      st.att[r][cc] = t.value;
      save();
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;

    /* 深圳绿色专篇补充字段（下拉选择）：change 事件不走 input 分支 */
    if (t.dataset && t.dataset.sz) {
      szZ()[t.dataset.sz] = t.value; save();
      return;
    }
    if (t.dataset && t.dataset.rv) {
      rvZ()[t.dataset.rv] = t.value; save();
      return;
    }

    /* 智能识别：切换引擎时带出预设地址/模型 */
    if (t && t.id === 'aiEngine') {
      var pr = AI_PRESETS[t.value] || {};
      var base = document.getElementById('aiBase'), model = document.getElementById('aiModel');
      if (pr.base && base) base.value = pr.base;
      if (pr.model && model) model.value = pr.model;
      aiSyncFields();
      return;
    }
    if (t && t.id === 'aiVision') { aiSyncFields(); return; }
    if (t && t.id === 'aiExcelAll') {
      var mr = document.getElementById('aiMaxRows'), mc = document.getElementById('aiMaxCols');
      if (mr) mr.value = t.checked ? '20000' : '3000';
      if (mc) mc.value = t.checked ? '500' : '120';
      return;
    }

    /* 款级得分（下拉选择）：写入 st.s */
    if (t.classList && t.classList.contains('score-sel')) {
      var cx = BY[CUR.id], sx = cx ? cs(CUR.id) : null;
      if (cx && sx && sx.s) {
        var curI = +t.dataset.i;
        sx.s[curI] = t.value === '' ? '' : num(t.value);
        sx.ql = 's';                   /* 明细后改 → 以明细为准 */
        sx.q = '';                     /* 清掉得分表手选旧值 */
        /* 同步当前款左侧分值芯片高亮状态 */
        var nvSel = sx.s[curI];
        view.querySelectorAll('.opt-chip[data-i="' + curI + '"]').forEach(function (el) {
          el.classList.toggle('on', nvSel !== '' && num(nvSel) === num(el.dataset.v));
        });
        /* 互斥型条文（如 5.2.11 四档取一）：填一款自动清掉其他款 */
        if (t.value !== '' && clauseExclusive(cx)) {
          view.querySelectorAll('.score-sel, .score-num').forEach(function (el) {
            var oi = +el.dataset.i;
            if (oi !== curI) { el.value = ''; sx.s[oi] = ''; }
          });
          view.querySelectorAll('.opt-chip[data-g]').forEach(function (el) {
            if (+el.dataset.i !== curI) el.classList.remove('on');
          });
        }
        save(); refreshTot(); renderTopMid();
        var pv = document.getElementById('clausePill');
        if (pv) pv.textContent = '本条自评得分 ' + clauseAuto(CUR.id) + ' / ' + clauseCap(cx);
      }
      return;
    }
    /* 章节得分表合计（下拉选择）：写入 st.q */
    if (t.classList && t.classList.contains('row-sel')) {
      var cid = t.dataset.cl, cy = BY[cid], sy = cy ? cs(cid) : null;
      if (sy) {
        sy.q = t.value === '' ? '' : num(t.value);
        sy.ql = sy.q === '' ? '' : 'q';       /* 得分表后改 → 以手选值为准；和明细不一致时这一格标黄 */
        save(); renderTopMid(); refreshChapterMeta();
        var qtd = document.querySelector('td[data-qtd="' + cid + '"]');
        if (qtd) {
          /* 立刻按新值刷新回显 / 标黄 / auto 底纹 / 悬停提示，不等整页重渲染 */
          var stSel = rowSelState(cy);
          if (stSel.curSel !== '' && !Array.prototype.some.call(t.options || [], function (o) { return o.value === stSel.curSel; })) {
            var opt = document.createElement('option');
            opt.value = stSel.curSel;
            opt.textContent = stSel.curSel;
            t.appendChild(opt);
          }
          t.value = stSel.curSel;
          qtd.classList.toggle('q-noself', qWarnFromState(stSel));
          t.classList.toggle('auto', (!stSel.useQ && stSel.autoV != null));
          t.setAttribute('title', rowSelTitle(cy, stSel));
        }
      }
      return;
    }
    });

  /* ================= export ================= */

  function download(name, content, mime) {
    if (window.GBApi && window.GBApi.saveFile) {
      window.GBApi.saveFile({ defaultName: name, content: content, mime: mime || '' }).then(function (r) {
        if (r && r.ok) toast('已保存：' + r.path);
        else if (r && r.error) toast('保存失败：' + r.error);
      });
      return;
    }
    var blob = new Blob([content], { type: mime || 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  /* ================= 导出：按原模板填充（实现见 report-io.js） ================= */
  function reportIOCtx() {
    return {
      S: S, D: D, CH: CH, CS: CS, BY: BY, SPECIAL: SPECIAL, STARNAME: STARNAME,
      totals: totals, r1: r1, chapterStat: chapterStat, cs: cs, ctlVal: ctlVal,
      clauseScore: clauseScore, stTables: stTables, btOK: btOK, num: num,
      clauseCap: clauseCap, clauseExclusive: clauseExclusive, spanSum: spanSum,
      t715On: t715On, rowHid: rowHid, t724Order: t724Order,
      t724TableHasData: t724TableHasData, t724ExportRows: t724ExportRows,
      t728Order: t728Order, t728TableHasData: t728TableHasData, t728BldKey: t728BldKey,
      t728PctKey: t728PctKey, t728ExportRows: t728ExportRows,
      cloneInsCells: cloneInsCells,
      normScores: normScores, sanitizeState: sanitizeState, save: save, route: route,
      renderTopMid: renderTopMid, toast: toast, updateTitle: updateTitle, renderTabs: renderTabs,
      refreshSaveTag: refreshSaveTag
    };
  }
  function ioMod() {
    if (!window.GBReportIO || typeof window.GBReportIO.buildFills !== 'function') {
      throw new Error('报告导出/导入模块未加载（report-io.js）');
    }
    return window.GBReportIO;
  }
  function buildFills() { return ioMod().buildFills(reportIOCtx()); }

  /* ================= 导入历史报告（.docx，解析/套用实现见 report-io.js） ================= */
  function parseDocxReport(xml, images) { return ioMod().parseDocxReport(xml, reportIOCtx(), images); }
  function parsePdfReport(text) { return ioMod().parsePdfReport(text, reportIOCtx()); }
  function applyImported(r, full, opts) { return ioMod().applyImported(r, full, opts, reportIOCtx()); }

  var PENDING_IMPORT = null;

  function importSummary(r, full) { return ioMod().importSummary(r, full, reportIOCtx()); }

  function openImportPreview(data, full, path) {
    var root = document.getElementById('impPreview');
    if (!root) return;
    PENDING_IMPORT = { data: data, full: full, path: path || '' };
    var sum = importSummary(data, full);
    var nm = baseName(path) || '（未命名报告）';
    var curP = String((S.project && S.project.name) || '').trim();
    var impP = String((data.project && data.project.name) || '').trim();
    var rows = [
      ['来源文件', nm],
      ['文件类型', full ? 'Word 完整报告' : 'PDF 文字版（部分合并）'],
      ['当前项目', curP || '（未命名）'],
      ['导入项目名称', impP || '（未识别）'],
      ['识别基本信息', sum.fields + ' 项'],
      ['识别条文', sum.clauses + ' 条'],
      ['控制项', '达标 ' + sum.ctlY + ' 条 / 不达标 ' + sum.ctlN + ' 条'],
      ['勾选项', sum.ev + ' 处']
    ];
    if (full) rows.push(['得分项', sum.score + ' 项'], ['证明材料', sum.mt + ' 项'], ['附件记录', sum.att + ' 条'], ['效果图', sum.scene ? ('还原 ' + sum.scene + ' 张') : '无（报告中未带有效效果图）'], ['多栋楼分表', '7.2.4 带回 ' + (sum.tb724 || 0) + ' 张 / 7.2.8 带回 ' + (sum.tb728 || 0) + ' 张'], ['界面新增行', (sum.ins || 0) + ' 行']);
    var th = '<div class="scroll-x"><table class="tbl ipv-tbl"><tbody>' + rows.map(function (row) {
      return '<tr><th>' + esc(row[0]) + '</th><td>' + esc(row[1]) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
    var warn = full
      ? '<div class="hint ipv-warn"><b>完整覆盖提醒：</b>Word 导入会替换当前报告的基本信息、全部条文勾选、得分、证明材料、附件与效果图（报告里带的有效效果图会还原，没带的会清空当前效果图）；原有的多栋楼分表和界面新增行也会一起被替换。' + '原报告里没有的内容不会保留，智能识别来源记录也会清掉。' +
        (sum.dupName ? '<br><b>有 ' + sum.dupName + ' 张同楼栋名但数据不同的分表，已全部保留，请核对。</b>' : '') +
        (sum.clauses ? '' : '<br><b>没有识别到本软件模板的条文内容，这份文件可能不是本软件导出的报告。</b>') + '</div>'
      : '<div class="hint ipv-warn"><b>部分合并提醒：</b>PDF 只能按文字层还原项目信息、控制项判定和段落勾选；当前报告的得分、证明材料与附件会保留，导入后请人工核对。</div>';
    var body = document.getElementById('ipvBody');
    if (body) body.innerHTML = th + warn;
    document.getElementById('ipvSum').textContent = full ? '完整覆盖 · 请确认' : '部分合并 · 请确认';
    var tip = document.getElementById('ipvTip');
    if (tip) tip.textContent = full
      ? '推荐先「导入到新标签」，不覆盖当前报告；选择覆盖前不会修改任何数据。'
      : '合并前不会修改当前报告；确认后只更新可还原的文字内容。';
    var btnNew = document.getElementById('ipvNew');
    var btnOk = document.getElementById('ipvOk');
    if (btnNew) {
      btnNew.className = 'btn ' + (full ? 'primary' : 'ghost');
      btnNew.textContent = full ? '导入到新标签（推荐）' : '导入到新标签';
    }
    if (btnOk) {
      btnOk.className = 'btn ' + (full ? 'danger' : 'primary');
      btnOk.textContent = full ? '覆盖当前报告并导入' : '合并到当前报告';
    }
    root.hidden = false;
  }

  function importIntoNewTab(data, full, path) {
    flush(); stashDoc();
    cancelSwitchScroll();
    var st = { project: {}, c: {}, tech: {}, scene: {}, file: '' };
    DOCS.push(newDocEntry(st, '', '#/', 0));
    ACTIVE = DOCS.length - 1;
    S = st; sigSaved = '';
    applyImported(data, full, { silent: true });
    markSaved();                 /* 以导入结果为基线：之后任何改动才算未保存 */
    updateTitle(); refreshSaveTag();
    if (typeof renderTabs === 'function') renderTabs();
    gotoHash('#/');
    toast('已导入到新标签：' + (baseName(path) || '历史报告') + '（原项目未改动）');
  }

  function importReport() {
    if (!(window.GBApi && window.GBApi.importReport)) { toast('导入报告需在桌面版中使用'); return; }
    toast('正在选择并解析报告…');
    window.GBApi.importReport().then(function (r) {
      if (!r || !r.ok) { if (r && !r.canceled) toast('导入失败：' + (r.error || '未知错误')); return; }
      var data;
      try {
        if (r.pdfText) data = parsePdfReport(r.pdfText);
        else data = parseDocxReport(r.xml, r.images);
      } catch (e) { toast('解析失败：' + (e && e.message || e)); return; }
      openImportPreview(data, !r.pdfText, r.path || '');
    }).catch(function (e) { toast('导入失败：' + (e && e.message || e)); });
  }
  if (GB_TEST_HOOKS) {
    window.__gbSanitize = sanitizeState;         // 调试钩子：数据体检
    window.__gbApplyFile = applyFile;             // 调试钩子：喂 .gbr 文本
    window.__gbImportReport = parseDocxReport;   // 调试钩子：直接喂 xml
    window.__gbApplyImported = applyImported;    // 调试钩子：直接套用解析结果
    window.__gbParsePdf = parsePdfReport;        // 调试钩子：直接喂 PDF 文本
    window.__gbFills = buildFills;   // 调试/测试钩子
  }

  /* ================= 导出前自动检查 ================= */
  function exportPrecheck(kind) {
    kind = kind || 'self';
    var full = kind === 'self' || kind === 'all';
    var items = [], P = S.project || {}, T = totals();
    function add(level, cat, id, title, detail, focus, action, actionLabel, anchor) {
      items.push({ level: level, cat: cat, id: id || '', title: title, detail: detail || '', focus: focus || '',
        action: action || '', actionLabel: actionLabel || '', anchor: anchor || '' });
    }
    var missBase = [];
    if (!String(P.name || '').trim()) {
      add('error', '基本信息', '', '项目名称未填写', '项目名称是必填项，会写入封面和导出文件名。', 'name');
    }
    var typeNow = String(P.type || '').trim();
    var typeKnown = /混合/.test(typeNow) || /公共|公建/.test(typeNow) || /住宅|居住|居建/.test(typeNow);
    if (!typeKnown) {
      add('warn', '基本信息', '', typeNow ? '建筑类型无法识别' : '未选择建筑类型',
        typeNow
          ? '当前建筑类型「' + typeNow + '」不是住宅建筑 / 公共建筑 / 住宅+公建混合，审查报告封面不会勾选建筑类型；请到首页重新选择。'
          : '建筑类型为空，审查报告封面不会勾选建筑类型，条文计分也会同时显示住宅和公共建筑两张表；请到首页选择。', 'type');
    }
    if (!full) {
      var Zc = szZ();
      function hasValC(v) { return String(v == null ? '' : v).trim() !== ''; }
      var areaOk = hasValC(Zc.areaAbove) || hasValC(Zc.areaBelow) || hasValC(Zc.areaTotal);
      if (!areaOk) {
        var extA = szExtractDescLocal(String(P.brief || ''));
        areaOk = !!(extA && (hasValC(extA.areaAbove) || hasValC(extA.areaBelow) || hasValC(extA.areaTotal)));
      }
      if (!areaOk) {
        add('warn', '基本信息', '', '建筑面积未填写',
          '地上建筑面积、地下建筑面积、总建筑面积均为空，导出后项目概况中的面积会留空。', 'sz:areaAbove');
      }
    }
    if (full) {
      if (!String(P.builder || '').trim()) missBase.push('建设单位名称');
      if (!String(P.partners || '').trim()) missBase.push('参与单位名称');
      if (!String(P.brief || '').trim()) missBase.push('简要说明');
      if (missBase.length) {
        var firstFocus = !String(P.builder || '').trim() ? 'builder'
          : (!String(P.partners || '').trim() ? 'partners' : 'brief');
        add('warn', '基本信息', '', '封面/概况信息未填完整',
          missBase.join('、') + '为空，导出后模板对应位置会留空。', firstFocus);
      }
    }
    var giLevel = full ? calcGradeInfo(T) : null;
    var level = String(P.level || '').trim();
    if (full) {
      if (!giLevel.valid) {
        add('warn', '申报星级', '', level ? '当前数据暂不能评定等级' : '未选择项目自评等级',
          (level ? '项目自评等级填的是「' + level + '」，但' : '项目自评等级为空，且') +
          giLevel.reason + '，暂不能与计算等级核对。', 'level');
      } else if (!level) {
        add('warn', '申报星级', '', '未选择项目自评等级',
          '项目自评等级为空，无法与按当前数据计算的「' + giLevel.label + '」核对（Q=' + T.q + '）。',
          'level', 'sync-level', '采用' + giLevel.label);
      } else if (GRADE_RANK[level] == null || GRADE_RANK[level] !== giLevel.rank) {
        var lrNow = GRADE_RANK[level];
        var higher = lrNow == null || lrNow > giLevel.rank;
        var detailGrade = higher
          ? '项目自评等级为「' + level + '」，高于按当前数据可达到的「' + giLevel.label + '」（Q=' + T.q +
            (giLevel.reason ? '；' + giLevel.reason : '') + '）。请补充得分或下调自评等级。'
          : '项目自评等级为「' + level + '」，按当前数据已达到「' + giLevel.label + '」（Q=' + T.q +
            '）。可以保留原填写等级，或采用计算等级。';
        add('warn', '申报星级', '', '申报星级与计算星级不一致', detailGrade,
          'level', 'sync-level', '采用' + giLevel.label);
      }
    }
    CS.forEach(function (c) {
      if (c.type === 'control') {
        var cv = ctlVal(c.id);
        if (cv === 'u') add('error', '控制项', c.id, c.id + ' 控制项待确认', c.title || '尚未确认达标/不达标。');
        else if (cv === 'n') {
          var stC = cs(c.id), detailC = c.title || '按不达标导出。', anchorC = '';
          if (c.id === '7.1.1') {
            var failsC = t711FailItems(stC), sumC = t711FailSummary(stC, 8);
            if (failsC.length) {
              detailC = sumC + '。';
              anchorC = 't711fail:' + failsC[0].key;
            }
          }
          add('warn', '控制项', c.id, c.id + ' 控制项不达标', detailC, '', '', '', anchorC);
        }
      }
    });
    if (!full) {
      return {
        items: items,
        errors: items.filter(function (x) { return x.level === 'error'; }),
        warns: items.filter(function (x) { return x.level === 'warn'; })
      };
    }
    CS.forEach(function (c) {
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var RS = rowSelState(c);
      if (!qWarnFromState(RS)) return;
      var detail;
      if (!RS.hasDetail && !(RS.rawNow > 0)) {
        detail = '得分表选了 ' + r1(RS.qv) + ' 分，但「得分自评」明细还没填。';
      } else {
        detail = '得分表手选 ' + r1(RS.qv) + ' 分，条文明细算出 ' + r1(RS.rawNow) +
          ' 分（当前按' + (RS.useQ ? '手选分' : '明细分') + '计入）。';
      }
      add('warn', '得分一致性', c.id, c.id + ' 手选得分与明细不一致', detail);
    });
    CS.forEach(function (c) {
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var sc = clauseScore(c.id);
      if (!(sc > 0)) return;
      var st = cs(c.id);
      var hasEv = evHasInput(st.ev) || evHasInput(st.ins);
      var hasProof = mtHasData(st) || attHasData(st);
      if (hasEv && hasProof) return;
      var miss = [];
      if (!hasEv) miss.push('评价要点');
      if (!hasProof) miss.push('证明材料');
      add('warn', '要点与材料', c.id, c.id + ' 已得分但缺少' + miss.join('、'),
        '本条自评得分 ' + sc + ' 分，但' + miss.join('、') + '还是空的，请补全后再导出。');
    });
    var staleDone = {};
    function addStale(id, title, detail) {
      if (staleDone[id]) return;
      staleDone[id] = 1;
      add('warn', '识别数据与得分', id, title, detail);
    }
    var st711 = S.c && S.c['7.1.1'];
    if (st711) {
      var msg711 = t711DataIssue(st711);
      if (msg711) {
        var fails711 = t711FailItems(st711), sum711 = t711FailSummary(st711, 8);
        var det711 = '当前参数数据与表内勾选/控制项状态不一致：' + msg711 + '；请核对并重新判定。' +
          (fails711.length ? sum711 + '。' : '');
        addStale('7.1.1', '7.1.1 参数数据与判定不一致', det711);
        if (fails711.length) items[items.length - 1].anchor = 't711fail:' + fails711[0].key;
      }
    }
    ['7.2.4', '7.2.8'].forEach(function (id) {
      var c = BY[id], st = S.c && S.c[id];
      if (!c || !st) return;
      if (String(st.q == null ? '' : st.q).trim() !== '' && qLegal(c, st.q) != null) return;
      if (id === '7.2.4') {
        var rates = t724AllLoadRates(st);
        if (!rates.length) return;
        var min = Math.min.apply(null, rates);
        var exp = String(t724ScoreFromRate(min));
        var cur = String(st.s && st.s[6] != null ? st.s[6] : '').trim();
        if (cur !== exp) addStale(id, '7.2.4 负荷表数据与得分不一致',
          '当前负荷表最低降低幅度 ' + t726Fmt(min, 1) + '%，按规则第 2 款应得 ' + exp +
          ' 分，明细当前为 ' + (cur || '空') + ' 分；请核对或重新识别。');
      } else {
        var rates8 = t728AllRates(st);
        if (!rates8.length) return;
        var min8 = Math.min.apply(null, rates8);
        var exp8 = String(t728ScoreFromRate(min8));
        var cur8 = String(st.s && st.s[0] != null ? st.s[0] : '').trim();
        if (cur8 !== exp8) addStale(id, '7.2.8 能耗表数据与得分不一致',
          '当前能耗表最低降低幅度 ' + t726Fmt(min8, 1) + '%，按规则第 1 款应得 ' + exp8 +
          ' 分，明细当前为 ' + (cur8 || '空') + ' 分；请核对或重新识别。');
      }
    });
    CS.forEach(function (c) {
      if (staleDone[c.id]) return;
      var st = S.c && S.c[c.id];
      if (!st || !st.recSnap || typeof st.recSnap.s !== 'string') return;
      if (st.recSnap.s !== recScoreSig(c.id) || st.recSnap.d === recDataSig(c.id)) return;
      if (c.type === 'control') {
        addStale(c.id, c.id + ' 识别后修改了数据，控制项判定未更新',
          '识别填入后条文数据又被修改，但控制项判定和识别完成时一致；请回条文核对后重新确认达标/不达标。');
      } else {
        addStale(c.id, c.id + ' 识别后修改了数据，得分未更新',
          '识别填入后条文数据又被修改，但得分和识别完成时一致；请回条文核对，必要时重新计算或保存得分。');
      }
    });
    return {
      items: items,
      errors: items.filter(function (x) { return x.level === 'error'; }),
      warns: items.filter(function (x) { return x.level === 'warn'; })
    };
  }

  function precheckHTML(chk, isCheck) {
    var order = ['基本信息', '申报星级', '控制项', '得分一致性', '要点与材料', '识别数据与得分'];
    var by = {};
    chk.items.forEach(function (it) { (by[it.cat] = by[it.cat] || []).push(it); });
    var h = '';
    order.forEach(function (cat) {
      var arr = by[cat];
      if (!arr || !arr.length) return;
      h += '<div class="pre-grp"><div class="pre-cat">' + esc(cat) + ' <span>' + arr.length + '</span></div>';
      arr.forEach(function (it) {
        var clickable = !!(it.id || it.focus);
        var mainTag = clickable ? 'button' : 'div';
        var mainAttr = ' class="pre-main"' + (clickable ? ' type="button" data-pre-focus="' + esc(it.focus) +
          '"' + (it.id ? ' data-pre-id="' + esc(it.id) + '"' : '') +
          (it.anchor ? ' data-pre-anchor="' + esc(it.anchor) + '"' : '') : '');
        h += '<div class="pre-item ' + it.level + '">' +
          '<' + mainTag + mainAttr + '><div class="pre-item-t"><span class="pre-lv ' +
          (it.level === 'error' ? 'err' : 'warn') + '">' + (it.level === 'error' ? (isCheck ? '需处理' : '阻断') : '提醒') +
          '</span><span>' + esc(it.title) + '</span>' +
          (clickable ? '<span class="pre-arrow">›</span>' : '') + '</div>' +
          '<div class="pre-detail">' + esc(it.detail) + '</div></' + mainTag + '>' +
          (it.action ? '<button type="button" class="btn sm accent pre-act" data-pre-action="' + esc(it.action) +
            '">' + esc(it.actionLabel || '处理') + '</button>' : '') +
          '</div>';
      });
      h += '</div>';
    });
    return h;
  }

  var preMode = 'export', preTarget = 'self', preChk = null;
  function showPrecheck(chk, mode) {
    preChk = chk || { items: [], errors: [], warns: [] };
    if (mode) preMode = mode === 'check' ? 'check' : 'export';
    chk = preChk;
    var isCheck = preMode === 'check';
    var root = document.getElementById('pre');
    if (!root) return;
    var nE = chk.errors.length, nW = chk.warns.length;
    if (isCheck) {
      document.getElementById('preTitle').textContent = nE
        ? '全报告体检：发现 ' + nE + ' 项需要处理'
        : (nW ? '全报告体检：发现 ' + nW + ' 项提醒' : '全报告体检：未发现问题');
      document.getElementById('preSum').textContent = '需处理 ' + nE + ' · 提醒 ' + nW;
      document.getElementById('preBody').innerHTML = chk.items.length
        ? precheckHTML(chk, true)
        : '<div class="pre-ok">没有发现漏填、控制项待确认、得分冲突或识别后未更新等问题。<br>体检只读取当前数据，不会修改报告。</div>';
    } else {
      document.getElementById('preTitle').textContent = nE
        ? '导出前检查：有 ' + nE + ' 项需要先处理'
        : '导出前检查：有 ' + nW + ' 项提醒';
      document.getElementById('preSum').textContent = '阻断 ' + nE + ' · 提醒 ' + nW;
      document.getElementById('preBody').innerHTML = precheckHTML(chk, false);
    }
    var goBtn = document.getElementById('preGo');
    goBtn.hidden = isCheck || nE > 0;
    goBtn.textContent = '忽略提醒，仍然导出';
    var backBtn = document.getElementById('preBack');
    if (backBtn) backBtn.textContent = isCheck ? '关闭' : '返回修改';
    document.getElementById('preTip').textContent = isCheck
      ? (chk.items.length ? '点击条目可跳转到对应位置查看。体检不会修改报告。' : '点击关闭返回编辑。')
      : (nE
        ? '阻断问题处理完之前不能导出；点击条目可跳转到对应位置。'
        : '提醒项不影响导出；点击条目可跳转查看，确认后可继续导出。');
    root.hidden = false;
    setTimeout(function () {
      var first = root.querySelector('.pre-item');
      if (first) { try { first.focus(); } catch (e) { } }
    }, 30);
  }
  function closePrecheck() {
    var root = document.getElementById('pre');
    if (root) root.hidden = true;
    preTarget = 'self';
    preChk = null;
  }
  function precheckStamp() {
    var d = new Date();
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function precheckModeText() { return preMode === 'check' ? '全报告体检' : '导出前检查'; }
  function precheckLevelText(it) {
    if (!it || it.level !== 'error') return '提醒';
    return preMode === 'check' ? '需处理' : '阻断';
  }
  function precheckReportText(chk) {
    chk = chk || { items: [], errors: [], warns: [] };
    var items = chk.items || [];
    var nE = (chk.errors || []).length, nW = (chk.warns || []).length;
    var projectName = String((S.project && S.project.name) || '').trim() || '未命名项目';
    var errLabel = preMode === 'check' ? '需处理' : '阻断';
    var lines = [];
    lines.push('绿色建筑自评估报告 · ' + precheckModeText() + '清单');
    lines.push('项目名称：' + projectName);
    lines.push('检查时间：' + precheckStamp());
    lines.push(items.length
      ? ('检查结果：共 ' + items.length + ' 项（' + errLabel + ' ' + nE + ' 项，提醒 ' + nW + ' 项）')
      : '检查结果：未发现问题');
    if (items.length) {
      lines.push('');
      items.forEach(function (it, i) {
        lines.push((i + 1) + '. [' + precheckLevelText(it) + '] ' +
          (it.cat || '') + (it.id ? ' ' + it.id : '') + ' ' + (it.title || ''));
        if (it.detail) lines.push('   说明：' + it.detail);
      });
    } else {
      lines.push('当前项目数据未发现漏填、控制项待确认、得分冲突或识别后未更新等问题。');
    }
    lines.push('');
    lines.push('说明：本清单由绿色建筑自评估报告软件根据当前项目数据生成，仅用于核对与分工修改，不替代正式审查。');
    return lines.join('\n');
  }
  function copyPrecheckList(chk) {
    var text = precheckReportText(chk);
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
      toast(ok ? '已复制体检清单' : '复制失败，请检查剪贴板权限');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('已复制体检清单'); }, fallback);
    } else fallback();
  }
  function exportPrecheckDocx(chk) {
    if (!chk) return;
    if (!(window.GBApi && window.GBApi.exportChecklist)) {
      toast('导出体检清单需在桌面版中使用');
      return;
    }
    var projectName = String((S.project && S.project.name) || '').trim() || '未命名项目';
    var base = projectName.replace(/[\\/:*?"<>|]/g, '').trim() || '未命名项目';
    var data = {
      projectName: projectName,
      generatedAt: precheckStamp(),
      mode: preMode === 'check' ? 'check' : 'export',
      items: (chk.items || []).map(function (it) {
        return { level: it.level, cat: it.cat || '', id: it.id || '', title: it.title || '', detail: it.detail || '' };
      })
    };
    var fileName = base + '-' + (preMode === 'check' ? '体检清单' : '导出前检查清单') + '.docx';
    window.GBApi.exportChecklist({ fileName: fileName, data: data }).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { toast('导出体检清单失败：' + ((r && r.error) || '未知错误')); return; }
      showExportDone([{ path: r.path }], r.dir || '', { note: '体检清单已生成。' });
    }).catch(function (e) {
      toast('导出体检清单失败：' + ((e && e.message) || e));
    });
  }
  /* 证明材料汇总：按条文号汇总 st.mt 已勾选的材料（合并模板里同一材料的跨行技术要求）与 st.att 非空附件行 */
  function collectMaterialsSummary() {
    var rows = [], matCount = 0, attCount = 0;
    (ORDER || []).forEach(function (id) {
      var c = BY[id], st = S && S.c && S.c[id];
      if (!c || !st) return;
      var mats = [];
      var mt = c.mt || [];
      var mtSel = st.mt || {};
      var i = 0;
      while (i < mt.length) {
        var nm0 = String(mt[i] && mt[i].n || '').trim();
        var k = i + 1;
        if (nm0) {
          while (k < mt.length) {
            var nm1 = String(mt[k] && mt[k].n || '').trim();
            if (nm1 && (nm1 === nm0 || nm0.indexOf(nm1) === 0)) k++; else break;
          }
        }
        var hasTxt = false;
        for (var q = i; q < k; q++) if (String(mt[q] && mt[q].r || '').trim()) { hasTxt = true; break; }
        var span = (k - i > 1 && hasTxt) ? (k - i) : 1;
        var checked = false;
        for (var q2 = i; q2 < i + span; q2++) if (mtSel[q2]) { checked = true; break; }
        if (checked) {
          var reqs = [];
          for (var q3 = i; q3 < i + span; q3++) {
            String(mt[q3] && mt[q3].r || '').split('\n').forEach(function (seg) {
              seg = String(seg || '').trim(); if (seg) reqs.push(seg);
            });
          }
          var line = '• ' + (nm0 || '未命名材料');
          if (reqs.length) line += '\n技术要求：' + reqs.join('\n');
          mats.push(line);
          matCount++;
        }
        i += span;
      }
      var atts = [];
      if (Array.isArray(st.att)) {
        st.att.forEach(function (row) {
          if (!Array.isArray(row)) return;
          var vals = row.map(function (v) { return String(v == null ? '' : v).trim(); });
          if (!vals.some(function (v) { return v !== ''; })) return;
          var segs = [];
          if (vals[0]) segs.push('路径：' + vals[0]);
          if (vals[1]) segs.push('文件名：' + vals[1]);
          if (vals[2]) segs.push('图号：' + vals[2]);
          atts.push('• ' + segs.join('；'));
          attCount++;
        });
      }
      if (mats.length || atts.length) {
        rows.push({ id: id, title: String(c.title || ''), materials: mats.join('\n'), attachments: atts.join('\n') });
      }
    });
    return { rows: rows, matCount: matCount, attCount: attCount };
  }
  function exportMaterialsSummary() {
    if (!(window.GBApi && window.GBApi.exportMaterials)) {
      toast('导出证明材料汇总表需在桌面版中使用');
      return;
    }
    var built = safeExportBuild('证明材料汇总表', collectMaterialsSummary);
    if (!built.ok) return;
    var sum = built.value || { rows: [], matCount: 0, attCount: 0 };
    if (!sum.rows.length) {
      toast('当前项目没有已勾选的证明材料或附件记录');
      return;
    }
    var projectName = String((S.project && S.project.name) || '').trim() || '未命名项目';
    var base = projectName.replace(/[\\/:*?"<>|]/g, '').trim() || '未命名项目';
    var data = {
      projectName: projectName,
      generatedAt: precheckStamp(),
      matCount: sum.matCount,
      attCount: sum.attCount,
      rows: sum.rows
    };
    var fileName = base + '-证明材料汇总表.docx';
    window.GBApi.exportMaterials({ fileName: fileName, data: data }).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { toast('导出证明材料汇总表失败：' + ((r && r.error) || '未知错误')); return; }
      showExportDone([{ path: r.path }], r.dir || '', { note: '证明材料汇总表已生成。' });
    }).catch(function (e) {
      toast('导出证明材料汇总表失败：' + ((e && e.message) || e));
    });
  }
  /* ===== 导出完成弹层：列出本次生成的文件，提供打开文件夹 / 直接打开文档 ===== */
  var expDoneState = { dir: '' };
  function exportBaseName(p) { return String(p || '').split(/[\\/]/).pop() || ''; }
  function closeExportDone() {
    var root = document.getElementById('expDone');
    if (root) root.hidden = true;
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
  function szClean(s) { return String(s == null ? '' : s).replace(/\r/g, '').replace(/[ \t\u00A0\u3000]+/g, ' ').trim(); }
  function szGradeNum(s) {
    var t = szClean(s);
    var m = /([1-9一二三四五六七八九])\s*级/.exec(t) || /^\s*([1-9])\s*$/.exec(t);
    if (!m) return 0;
    var mp = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    return mp[m[1]] || parseInt(m[1], 10) || 0;
  }
  function szNumStr(n) {
    if (!isFinite(n)) return '';
    return String(Math.round(n * 100) / 100).replace(/\.0+$/, '');
  }
  function szRound1(n) {
    var x = Math.round(n * 10) / 10;
    return isFinite(x) ? String(x) : '';
  }
  function szReadCell(cell, key, ev) {
    if (!cell || cell.hid) return '';
    var out = '';
    if (cell.items && cell.items.length) {
      var sel = [];
      cell.items.forEach(function (it, ii) {
        var v = ev[key + '_' + ii];
        if (v && v !== '0' && v !== 'false') sel.push(String(it));
      });
      out = sel.join('、');
    } else if (cell.parts && cell.parts.length) {
      var pk = 0, hasInput = false;
      cell.parts.forEach(function (pt) {
        if (!pt || pt.br) return;
        if (pt.v != null) { out += String(pt.v); return; }
        var vv = ev[key + '_x' + pk]; pk++;
        if (vv != null && String(vv).trim() !== '') { out += String(vv).trim(); hasInput = true; }
      });
      if (!hasInput) return '';
      out = out.trim();
    } else if (cell.cb1) {
      var cv = ev[key];
      if (cv && cv !== '0' && cv !== 'false') out = '√';
    } else if (cell.v == null || cell.v === '') {
      var v2 = ev[key];
      if (v2 != null) out = String(v2).trim();
    }
    return out.replace(/\s+/g, ' ').trim();
  }
  /* 技术措施说明：把评价要点里已填的内容整理成「技术措施说明」句式（参考已填专篇的写法：
     直接写技术做法、关键参数和指标，不照抄评价要点/表头/勾选框） */
  function szUnitTxt(v, u) {
    var s = szClean(v);
    if (!s) return '';
    if (!u) return s;
    if (/[a-zA-Z%]|dB|分贝|级/.test(s)) return s;
    return s + u;
  }
  function szSentence(s) {
    var v = szClean(s);
    if (!v) return '';
    v = v.replace(/^[，、；;：:]+|[，、；;：:]+$/g, '');
    if (!v) return '';
    if (!/[。！？]$/.test(v)) v += '。';
    return v;
  }
  function szMixText(b, bi, ev) {
    var parts = b.parts || [], out = '', has = false, fi = 0, ci = 0, i;
    for (i = 0; i < parts.length; i++) {
      var pt = parts[i];
      if (!pt || pt.br) { out += ' '; continue; }
      if (pt.v != null) { out += String(pt.v); continue; }
      if (pt.cb) {
        var ck = 'mc' + bi + '_' + (ci++), on = !!ev[ck];
        var nx = parts[i + 1];
        if (nx && nx.v != null) {
          i++;
          if (on) { has = true; out += String(nx.v).replace(/^[\s\u3000]+/, ''); }
        } else if (on) { has = true; out += '是'; }
        continue;
      }
      var mk = 'm' + bi + '_' + (fi++), mv = szClean(ev[mk]);
      if (mv) {
        has = true;
        if (/为\s*[：:]\s*$/.test(out)) out = out.replace(/\s*[：:]\s*$/, '');
        else out = out.replace(/[：:]\s*$/, '为');
        out += mv;
      }
    }
    if (!has) return '';
    var s = out.replace(/[√□]/g, '').replace(/[ \t\u3000]+/g, ' ')
      .replace(/（\s*）/g, '').replace(/\(\s*\)/g, '')
      .replace(/[；;，,、]\s*([。；;])/g, '$1')
      .replace(/_{2,}/g, '')
      .replace(/\s+）/g, '）').trim();
    s = s.replace(/^[，、；;：:]+|[，、；;：:]+$/g, '');
    return s;
  }
  /* 5.2.7 第 3 个表：按行内文字识别构件与建筑类别，不再依赖固定行号 */
  function sz527Values(c, st) {
    var out = {};
    try {
      var ev = (st && st.ev) || {}, curBt = '';
      var seq = tbSeq(c.ev[3], 3, st, c.id);
      seq.forEach(function (ent) {
        if (ent.key === 'H') return;
        var txt = '', val = '', pos = 0;
        ent.cells.forEach(function (cell) {
          if (cell && cell.bt) curBt = cell.bt;
          if (cell && cell.v) txt += szClean(cell.v) + ' ';
          var sp = (cell && cell.s) || 1;
          var vv = szReadCell(cell, 't3_' + ent.base + '_' + pos + '_' + sp, ev);
          if (vv && !val) val = vv;
          pos += sp;
        });
        if (/住宅建筑/.test(txt)) curBt = 'r';
        if (/公共建筑/.test(txt)) curBt = 'p';
        if (!val) return;
        if (curBt === 'r') {
          if (/撞击声/.test(txt)) out.slabImpact = val;
          else if (/隔墙两侧/.test(txt)) out.wallAir = val;
          else if (/楼板上下/.test(txt)) out.slabAir = val;
        } else if (curBt === 'p') {
          if (/外围护结构/.test(txt)) out.pubOuter = val;
          else if (/撞击声/.test(txt)) out.pubImpact = val;
          else if (/隔墙两侧/.test(txt)) out.pubWallAir = val;
          else if (/楼板上下/.test(txt)) out.pubSlabAir = val;
        }
      });
    } catch (e) { }
    return out;
  }
  /* 常见表格条文的专业句式；返回 null 表示用通用表格摘要 */
  function szTableSpecial(c, b, bi, st, ev) {
    if (c.id === '5.2.1') {
      if (bi === 2) {
        var w521 = sz521Worst();
        if (!w521) return [];
        var names521 = ['氨', '甲醛', '苯', 'TVOC', '氡'], units521 = ['mg/m³', 'mg/m³', 'mg/m³', 'mg/m³', 'Bq/m³'];
        var vs521 = [];
        for (var i521 = 0; i521 < 5; i521++) {
          var raw521 = w521.vals[i521];
          if (!raw521 || /^(\/|—|-|－|无|未检测|未提供)$/.test(raw521)) continue;
          if (w521.nums[i521] != null) vs521.push(names521[i521] + ' ' + szUnitTxt(raw521, units521[i521]));
          else vs521.push(names521[i521] + ' ' + raw521);
        }
        if (!vs521.length) return [];
        var room521 = w521.room ? '（' + w521.room + '）' : '';
        var tail521;
        if (w521.exceed.length) {
          tail521 = '其中' + w521.exceed.join('、') + '超过GB/T 18883规定限值，不满足标准5.2.1条第1款要求';
        } else if (w521.tier >= 20) {
          tail521 = '较GB/T 18883规定限值降低20%以上，满足标准5.2.1条第1款降低20%的要求';
        } else if (w521.tier >= 10) {
          tail521 = '较GB/T 18883规定限值降低10%以上，满足标准5.2.1条第1款降低10%的要求';
        } else {
          tail521 = '均未超过GB/T 18883规定限值，但未全部达到降低10%的要求';
        }
        return [szSentence('经室内空气质量预评估，最不利房间' + room521 + '主要空气污染物浓度为' + vs521.join('、') + '，' + tail521)];
      }
      if (bi === 3) {
        var w521b = sz521Worst();
        var pm521 = sz521PM(w521b ? w521b.room : '');
        if (!pm521 || (pm521.pm25Num == null && pm521.pm10Num == null)) return [];
        var pmParts521 = [], pmBad521 = [], has25_521 = false, has10_521 = false;
        if (pm521.pm25Num != null) {
          has25_521 = true;
          pmParts521.push('PM2.5年均浓度为' + szUnitTxt(pm521.pm25, 'μg/m³'));
          if (pm521.pm25Num > 25 + 1e-12) pmBad521.push('PM2.5');
        }
        if (pm521.pm10Num != null) {
          has10_521 = true;
          pmParts521.push('PM10年均浓度为' + szUnitTxt(pm521.pm10, 'μg/m³'));
          if (pm521.pm10Num > 50 + 1e-12) pmBad521.push('PM10');
        }
        var tail521pm;
        if (pmBad521.length) tail521pm = '其中' + pmBad521.join('、') + '超过标准限值，不满足标准5.2.1条第2款要求';
        else if (has25_521 && has10_521) tail521pm = '均满足标准5.2.1条第2款限值要求';
        else tail521pm = (has25_521 ? 'PM2.5' : 'PM10') + '满足限值要求，但' + (has25_521 ? 'PM10' : 'PM2.5') + '未填写，无法完整判断第2款';
        var room521b = pm521.room ? '（' + pm521.room + '）' : '';
        return [szSentence('经室内空气质量预评估，最不利房间' + room521b + pmParts521.join('、') + '，' + tail521pm)];
      }
    }
    if (c.id === '5.2.7' && bi === 3) {
      var want527 = btWant(), a3 = [], v527 = sz527Values(c, st);
      if (want527 !== 'p') {
        if (v527.wallAir) a3.push('卧室分户墙两侧房间之间的空气声隔声性能为' + szUnitTxt(v527.wallAir, 'dB'));
        if (v527.slabAir) a3.push('卧室分户楼板两侧房间之间的空气声隔声性能为' + szUnitTxt(v527.slabAir, 'dB'));
        if (v527.slabImpact) a3.push('卧室分户楼板的撞击声隔声性能为' + szUnitTxt(v527.slabImpact, 'dB'));
      }
      if (want527 === 'p' || want527 === '') {
        var pub527 = [
          ['pubOuter', '外围护结构空气声隔声性能为'],
          ['pubWallAir', '隔墙两侧房间之间空气声隔声性能为'],
          ['pubSlabAir', '楼板上下房间之间空气声隔声性能为'],
          ['pubImpact', '楼板撞击声隔声性能为']
        ];
        pub527.forEach(function (it) {
          if (v527[it[0]]) a3.push(it[1] + szUnitTxt(v527[it[0]], 'dB'));
        });
      }
      return a3.length ? [szSentence(a3.join('；'))] : [];
    }
    if (c.id === '7.2.4' && bi === 1) {
      var A724e = szAutoBasic();
      return A724e.envelopeImprove ? [szSentence('围护结构热工性能提高比例为' + A724e.envelopeImprove + '%')] : [];
    }
    if (c.id === '7.2.4' && bi === 3) {
      var res724 = [];
      t724Order(st).forEach(function (gid) {
        var r = t724LoadRateOf(st, gid);
        if (r == null) return;
        var nm = szClean(ev[gid === 'main' ? 't3_H_0_1' : (t724LoadPrefix(gid) + 'name')]);
        res724.push({ name: nm, rate: r });
      });
      if (!res724.length) return [];
      if (res724.length === 1 && !res724[0].name) return [szSentence('建筑供暖空调负荷降低比例为' + res724[0].rate + '%')];
      var parts724 = res724.map(function (x, i) {
        return (x.name || ('第' + (i + 1) + '栋')) + '建筑供暖空调负荷降低比例为' + x.rate + '%';
      });
      return [szSentence(parts724.join('；'))];
    }
    if (c.id === '7.2.8' && bi === 2) {
      var out728 = [];
      t728Order(st).forEach(function (gid) {
        var pre = t728Prefix(gid), parts = [];
        if (szClean(ev[pre + '0_3_1'])) parts.push('供暖空调系统能耗为' + szUnitTxt(ev[pre + '0_3_1'], 'kWh/(m2·a)'));
        if (szClean(ev[pre + '1_3_1'])) parts.push('照明系统能耗为' + szUnitTxt(ev[pre + '1_3_1'], 'kWh/(m2·a)'));
        if (szClean(ev[pre + '2_3_1'])) parts.push('单位面积全年总能耗为' + szUnitTxt(ev[pre + '2_3_1'], 'kWh/(m2·a)'));
        var rate728 = t728RateOf(st, gid);
        if (rate728 != null) parts.push('建筑能耗降低幅度为' + szUnitTxt(String(rate728), '%'));
        if (!parts.length) return;
        var nm728 = szClean(ev[t728BldKey(gid)]);
        out728.push(szSentence((nm728 || '') + parts.join('；')));
      });
      return out728;
    }
    if (c.id === '7.2.10' && bi === 10) {
      var names10 = [], groups10 = {}, gradeOrder10 = [], missingName10 = false;
      var seq10 = tbSeq(b, bi, st, c.id);
      seq10.forEach(function (ent) {
        if (ent.key === 'H') return;
        var base = (ent.base != null) ? ent.base : ent.key;
        var nm = szClean(ev['t10_' + base + '_0_1']), gv = szClean(ev['t10_' + base + '_4_1']);
        var g10 = szGradeNum(gv);
        if (!g10) return;
        if (!groups10[g10]) { groups10[g10] = []; gradeOrder10.push(g10); }
        if (nm) {
          if (names10.indexOf(nm) < 0) names10.push(nm);
          if (groups10[g10].indexOf(nm) < 0) groups10[g10].push(nm);
        } else {
          missingName10 = true;
        }
      });
      if (gradeOrder10.length) {
        var gs10 = gradeOrder10.slice().sort(function (a, b) { return a - b; });
        var s10;
        if (gs10.length === 1) {
          var g10s = gs10[0];
          s10 = names10.length ? ('采用' + names10.join('、') + '节水器具，用水效率等级达到' + g10s + '级')
            : ('卫生器具用水效率等级达到' + g10s + '级');
        } else {
          var parts10 = [], allNamed10 = !missingName10;
          gs10.forEach(function (g) {
            var nms = groups10[g] || [];
            if (!nms.length) allNamed10 = false;
            else parts10.push(nms.join('、') + '采用' + g + '级');
          });
          if (allNamed10 && names10.length) s10 = '采用' + names10.join('、') + '节水器具，其中' + parts10.join('，');
          else s10 = '卫生器具用水效率等级包含' + gs10.map(function (g) { return g + '级'; }).join('、');
        }
        return [szSentence(s10)];
      }
    }
    return null;
  }
  /* 通用表格摘要：只保留行标签与关键数值，跳过标准值/限值/分值列 */
  function szTableLines(c, b, bi, st) {
    var ev = (st && st.ev) || {};
    var special = szTableSpecial(c, b, bi, st, ev);
    if (special !== null) return special;
    var headers = [], hcol = 0;
    (b.h || []).forEach(function (h) {
      var sp = (h && h.s) || 1, label = szClean(h && h.v);
      for (var k = 0; k < sp; k++) headers[hcol + k] = label;
      hcol += sp;
    });
    var ncol = spanSum(b.h);
    var seq = tbSeq(b, bi, st, c.id);
    var lines = [];
    for (var si = 0; si < seq.length; si++) {
      var ent = seq[si];
      if (ent.key === 'H') continue;
      var base = (ent.base != null) ? ent.base : ent.key;
      var pad = Math.max(0, ncol - spanSum(ent.cells || []));
      var pos = pad, label = '', labelParts = [], pairs = [], any = false;
      var cells = ent.cells || [];
      for (var ci = 0; ci < cells.length; ci++) {
        var cell = cells[ci], sp = (cell && cell.s) || 1;
        var key = 't' + bi + '_' + base + '_' + pos + '_' + sp;
        var hd = headers[pos] || '';
        var skipCol = /标准|限值|规定|满分|分值|技术要求/.test(hd);
        var v = szReadCell(cell, key, ev);
        if (v && !skipCol) {
          any = true;
          if (!label && !pairs.length && /房间|名称|部位|类型|设备|器具|材料|区域/.test(hd)) {
            label = v;
          } else if (hd && !/项目情况|设计值|填写|数值|参数|实际|内容|数量|值/.test(hd) && hd.length <= 16) {
            pairs.push(hd.replace(/[（(].*?[）)]/g, '') + '：' + v);
          } else {
            pairs.push(v);
          }
        } else if (cell && cell.v && !cell.hid && !any && !skipCol) {
          var lv = szClean(cell.v);
          if (lv && lv.length <= 26 && !/^[≤≥<>＜＞]/.test(lv) && !/^\d+(\.\d+)?\s*$/.test(lv)) labelParts.push(lv);
        }
        pos += sp;
      }
      if (any) {
        if (!label && labelParts.length) label = labelParts.join(' ');
        var line = (label ? label + '：' : '') + pairs.join('，');
        if (line) { var sn = szSentence(line); if (lines.indexOf(sn) < 0) lines.push(sn); }
      }
    }
    return lines;
  }
  /* 按已填写的评价要点汇总「技术措施说明」草稿（特殊表格条文的旧版精细句式） */
  function szClauseNarrativeLegacy(c, st) {
    if (!c || !c.ev) return '';
    var ev = (st && st.ev) || {};
    var out = [], pending = '';
    function push(s) {
      var v = szSentence(s);
      if (v && out.indexOf(v) < 0) out.push(v);
    }
    c.ev.forEach(function (b, bi) {
      if (!b || !b.t) return;
      if (b.bt && !btOK({ bt: b.bt }, c.id)) return;
      if (b.t === 'p') {
        var t = szClean(b.v);
        if (!t) return;
        t = t.replace(/[（(]\s*\d+\s*字以内\s*[）)]/g, '').trim();
        if (!t) return;
        if (/^(注|以下|其中|请填写)/.test(t)) { pending = ''; return; }
        pending = t.length <= 30 ? t.replace(/[：:]$/, '') : '';
        return;
      }
      if (b.t === 'opts') {
        var sel = [];
        (b.items || []).forEach(function (it, ii) {
          var k = 'o' + bi + '_' + ii;
          var v = ev[k];
          if (v && v !== '0' && v !== 'false') {
            var lab = szClean(it);
            var other = szClean(ev[k + '_t']);
            if (lab && other) lab += '（' + other + '）';
            else if (!lab && other) lab = other;
            if (lab) sel.push(lab);
          }
        });
        if (sel.length) {
          var shortSel = sel.every(function (x) { return x.length <= 4; });
          push(shortSel && pending ? pending + '：' + sel.join('、') : sel.join('；'));
        }
        return;
      }
      if (b.t === 'in') {
        var v = String(ev['n' + bi] || '').trim();
        if (v) v.split(/\n+/).forEach(function (sg) { if (szClean(sg)) push(sg); });
        return;
      }
      if (b.t === 'mix') {
        if (c.id === '7.2.8' && bi === 1) return; /* 降低幅度已由第 2 个表的 7.2.8 句式统一生成，避免重复 */
        var s = szMixText(b, bi, ev);
        if (s) push(s);
        return;
      }
      if (b.t === 'tb') {
        var lines = szTableLines(c, b, bi, st);
        lines.forEach(push);
        return;
      }
    });
    return out.join('');
  }
  /* 深圳专篇技术措施说明：常用条文按项目数据生成工程化措辞（见 sz-measures.js）；
     5.2.1、5.2.7、7.2.4、7.2.8 继续沿用带专项计算的旧版精细句式。 */
  function szClauseNarrative(c, st) {
    if (!c || !c.ev) return '';
    if (c.id === '5.2.1' || c.id === '5.2.7' || c.id === '7.2.4' || c.id === '7.2.8') {
      return szClauseNarrativeLegacy(c, st);
    }
    if (window.GB_SZ_MEASURES && window.GB_SZ_MEASURES.build) {
      var built = null;
      try {
        built = window.GB_SZ_MEASURES.build(c, st || {}, {
          clean: szClean, sent: szSentence, mixText: szMixText, tableLines: szTableLines,
          tableSpecial: szTableSpecial, tbSeq: tbSeq, readCell: szReadCell,
          btWant: btWant, btOK: btOK
        });
      } catch (e) { built = null; }
      if (built != null) {
        var one = [], seen = {};
        (Array.isArray(built) ? built : [built]).forEach(function (s) {
          var v = szSentence(s);
          if (v && !seen[v]) { seen[v] = 1; one.push(v); }
        });
        return one.join('');
      }
    }
    return szClauseNarrativeLegacy(c, st);
  }
  function szClauseMaterials(c, st) {
    var out = [], seen = {}, attDraw = [];
    function add(v) {
      var s = szClean(v);
      if (!s) return;
      var k = s.replace(/\s+/g, '');
      if (seen[k]) return;
      seen[k] = 1; out.push(s);
    }
    if (c && c.mt && st && st.mt) {
      c.mt.forEach(function (m, i) {
        if (st.mt[i]) add(typeof m === 'string' ? m : (m && (m.n || m.name)));
      });
    }
    if (st && Array.isArray(st.att)) {
      st.att.forEach(function (row) {
        if (!Array.isArray(row)) return;
        var path = szClean(row[0]), file = szClean(row[1]), dwg = szClean(row[2]);
        var base = [file, dwg].filter(Boolean).join(' ') || path;
        if (!base) return;
        /* 归类要连路径一起看：很多附件文件名是 1.pdf，只有所在文件夹写了设计说明/平面图/详图 */
        var hay = [path, file, dwg].filter(Boolean).join(' ');
        if (/图纸|设计说明|设计总说明|总说明|大样|平面图|立面图|剖面图|门窗表|详图|总平面|设计图/.test(hay)) {
          if (attDraw.indexOf(base) < 0) attDraw.push(base);
        } else add(base);
      });
    }
    if (attDraw.length) add('设计图纸（' + attDraw.join('；') + '）');
    return out;
  }
  /* 5.2.1 污染物浓度：按 GB/T 18883-2022 限值判断超标与降低 10%/20% 档位 */
  function sz521Num(v) {
    var s = szClean(v);
    if (!s || /^(\/|—|-|－|无|未检测|未提供)$/.test(s)) return null;
    if (/^(未检出|未测出|ND|nd|<检出限)$/.test(s)) return 0;
    var m = /(\d+(?:\.\d+)?)/.exec(s);
    return m ? parseFloat(m[1]) : null;
  }
  function sz521Worst() {
    try {
      var st = cs('5.2.1'), ev = st.ev || {};
      var cols = [1, 3, 5, 7, 9], limits = [0.20, 0.08, 0.03, 0.60, 300];
      var names = ['氨', '甲醛', '苯', 'TVOC', '氡'];
      var seen = {};
      Object.keys(ev).forEach(function (k) {
        var m = /^t2_([^_]+)_(\d+)_1$/.exec(k);
        if (m && cols.indexOf(+m[2]) >= 0) seen[m[1]] = 1;
      });
      var rids = Object.keys(seen).sort(function (a, b) { return (parseFloat(a) || a) - (parseFloat(b) || b); });
      var best = null, bestScore = -1;
      rids.forEach(function (rid) {
        var room = szClean(ev['t2_' + rid + '_0_1']);
        var vals = cols.map(function (col) { return szClean(ev['t2_' + rid + '_' + col + '_1']); });
        var nums = vals.map(sz521Num);
        if (!nums.some(function (n) { return n != null; })) return;
        var sc = 0;
        nums.forEach(function (v, i) {
          if (v != null) sc = Math.max(sc, v / limits[i]);
        });
        if (sc > bestScore) {
          bestScore = sc;
          best = { rid: rid, room: room, vals: vals, nums: nums, limits: limits, names: names, cols: cols };
        }
      });
      if (!best) return null;
      var tiers = [], exceed = [];
      best.nums.forEach(function (v, i) {
        if (v == null) return;
        if (v > limits[i] + 1e-12) exceed.push(names[i]);
        var cut = (limits[i] - v) / limits[i];
        tiers.push(cut >= 0.2 - 1e-9 ? 20 : (cut >= 0.1 - 1e-9 ? 10 : 0));
      });
      best.exceed = exceed;
      best.tier = tiers.length ? Math.min.apply(null, tiers) : 0;
      return best;
    } catch (e) { return null; }
  }
  function sz521PM(roomName) {
    try {
      var st = cs('5.2.1'), ev = st.ev || {};
      var seen = {};
      Object.keys(ev).forEach(function (k) {
        var m = /^t3_([^_]+)_([012])_1$/.exec(k);
        if (m) seen[m[1]] = 1;
      });
      var rids = Object.keys(seen).sort(function (a, b) { return (parseFloat(a) || a) - (parseFloat(b) || b); });
      var worst = null, worstScore = -1, match = null;
      rids.forEach(function (rid) {
        var rm = szClean(ev['t3_' + rid + '_0_1']);
        var r25 = szClean(ev['t3_' + rid + '_1_1']), r10 = szClean(ev['t3_' + rid + '_2_1']);
        var v25 = sz521Num(r25), v10 = sz521Num(r10);
        if (v25 == null && v10 == null) return;
        var obj = { room: rm, pm25: r25, pm25Num: v25, pm10: r10, pm10Num: v10 };
        var sc25 = v25 != null ? v25 / 25 : 0, sc10 = v10 != null ? v10 / 50 : 0;
        var sc = Math.max(sc25, sc10);
        if (sc > worstScore) { worstScore = sc; worst = obj; }
        if (roomName && rm === roomName && !match) match = obj;
      });
      return match || worst || { room: '', pm25: '', pm25Num: null, pm10: '', pm10Num: null };
    } catch (e) { return null; }
  }
  /* 深圳专篇污染物表 PM2.5 模板单位是 mg/m³，软件内 5.2.1 录入单位是 μg/m³，导出前换算 */
  function szPm25Mg(v) {
    if (v == null || !isFinite(v)) return '';
    return String(Math.round((Number(v) / 1000) * 1e9) / 1e9);
  }
  function sz521Row() {
    var w = sz521Worst();
    if (!w) return [];
    var pm = sz521PM(w.room) || {};
    return [w.room || ''].concat(w.vals, [szPm25Mg(pm.pm25Num)]);
  }
  function szAutoBasic() {
    var out = {};
    try {
      var st724 = cs('7.2.4'), ev724 = st724.ev || {};
      var rates = t724AllLoadRates(st724);
      if (rates && rates.length) out.loadReduce = szRound1(Math.min.apply(null, rates));
      var envs = [];
      for (var ri = 1; ri <= 21; ri++) {
        var rv = ev724['t1_' + ri + '_9_1'];
        if (rv != null && String(rv).trim() !== '' && String(rv).trim() !== '/') {
          var rn = t726Num(rv);
          if (rn != null) envs.push(rn);
        }
      }
      if (envs.length) out.envelopeImprove = szRound1(Math.min.apply(null, envs));
    } catch (e) { }
    try {
      var st527 = cs('5.2.7'), c527 = BY['5.2.7'];
      var v527 = sz527Values(c527, st527);
      if (v527.wallAir) out.wallAir = v527.wallAir;
      if (v527.slabAir) out.slabAir = v527.slabAir;
      if (v527.slabImpact) out.slabImpact = v527.slabImpact;
    } catch (e) { }
    var v927 = szClean((cs('9.2.7').ev || {})['m4_0']);
    if (v927) out.carbon = v927;
    var v718 = szClean((cs('7.2.18').ev || {})['m5_0']);
    if (v718) out.greenMat = v718;
    var v728 = szClean((cs('7.2.8').ev || {})['t2_2_3_1']);
    if (v728) out.energyIdx = v728;
    try {
      var st7210 = cs('7.2.10'), ev7210 = st7210.ev || {}, c7210 = BY['7.2.10'];
      var grades = [];
      tbSeq(c7210.ev[10], 10, st7210, '7.2.10').forEach(function (ent) {
        if (ent.key === 'H') return;
        var base = (ent.base != null) ? ent.base : ent.key;
        var txt = szClean(ev7210['t10_' + base + '_4_1']);
        if (!txt) return;
        var g = szGradeNum(txt);
        if (g) grades.push(g);
      });
      if (grades.length) out.waterGrade = String(Math.max.apply(null, grades));
    } catch (e) { }
    /* 表 2（3.2.8 技术要求）自评情况填写的文字：全装修、污染物降低比例、外窗气密等级 */
    var techAllDeco = '';
    try {
      var t0 = szClean((S.tech && S.tech[0] && S.tech[0].a) || '');
      if (/全部|全装修/.test(t0)) techAllDeco = '全部装修';
      var t4 = szClean((S.tech && S.tech[4] && S.tech[4].a) || '');
      var pm = /(\d+(?:\.\d+)?)\s*%/.exec(t4);
      if (pm) out.pollutantReduce = pm[1];
      var t7 = szClean((S.tech && S.tech[7] && S.tech[7].a) || '');
      var gm = /([0-9]+)\s*级/.exec(t7) || /^([0-9]+)$/.exec(t7);
      if (gm) out.airTight = gm[1];
    } catch (e) { }
    /* 5.2.1 污染物实测/设计值能算档位时，以 5.2.1 为准（比表 2 手填文字更可靠） */
    try {
      var w521 = sz521Worst();
      if (w521) out.pollutantReduce = w521.tier ? String(w521.tier) : '';
    } catch (e) { }
    /* 7.2.14 装修区域：住宅看装修比例，公共建筑看部位勾选，表 2「全部装修」兜底 */
    try {
      var want714 = btWant();
      var ev714 = (cs('7.2.14') && cs('7.2.14').ev) || {};
      function pct714(pctKey, totKey, doneKey) {
        var s = String(ev714[pctKey] == null ? '' : ev714[pctKey]).replace(/[^\d.\-]/g, '');
        if (s !== '' && isFinite(parseFloat(s))) return parseFloat(s);
        var tot = parseFloat(ev714[totKey]), done = parseFloat(ev714[doneKey]);
        if (tot > 0 && isFinite(done)) return done / tot * 100;
        return NaN;
      }
      if (want714 !== 'p') {
        var rPct = pct714('m1_2', 'm1_0', 'm1_1');
        var rOn = !!ev714.mc0_0 || (isFinite(rPct) && rPct > 0) || szClean(ev714.m1_1) !== '';
        if (rOn) {
          if (isFinite(rPct) && rPct > 0 && rPct < 99.5) out.decoRes = '装修比例' + szNumStr(rPct) + '%';
          else if (techAllDeco) out.decoRes = techAllDeco;
          else if (isFinite(rPct) && rPct >= 99.5) out.decoRes = '全部装修';
        } else if (techAllDeco) out.decoRes = techAllDeco;
      }
      if (want714 !== 'r') {
        var pubPart = ev714.mc3_0 ? '所有部位' : (ev714.mc3_1 ? '公共部位' : (ev714.mc3_2 ? '其他部位' : ''));
        if (pubPart) out.decoPub = pubPart;
        else {
          var pPct = pct714('m4_2', 'm4_0', 'm4_1');
          if (isFinite(pPct) && pPct > 0 && pPct < 99.5) out.decoPub = '装修比例' + szNumStr(pPct) + '%';
          else if (techAllDeco) out.decoPub = techAllDeco;
          else if (isFinite(pPct) && pPct >= 99.5) out.decoPub = '全部装修';
        }
      }
    } catch (e) { }
    return out;
  }
  /* 专篇只填五（一）～（三）绿色建筑设计部分；首页项目概况 1～9 保持模板空白，不再自动填写 */
  function szBuildShenzhenData() {
    var Z = szZ(), T = totals(), A = szAutoBasic();
    function pick(k, auto) {
      var v = szClean(Z[k]);
      return v !== '' ? v : szClean(auto);
    }
    var project = {};
    var basic = {
      decoPub: pick('decoPub', A.decoPub), decoRes: pick('decoRes', A.decoRes),
      envelopeImprove: pick('envelopeImprove', A.envelopeImprove),
      loadReduce: pick('loadReduce', A.loadReduce),
      wallAir: pick('wallAir', A.wallAir), slabAir: pick('slabAir', A.slabAir), slabImpact: pick('slabImpact', A.slabImpact),
      pollutantReduce: pick('pollutantReduce', A.pollutantReduce), airTight: pick('airTight', A.airTight),
      carbon: pick('carbon', A.carbon), greenMat: pick('greenMat', A.greenMat),
      energyIdx: pick('energyIdx', A.energyIdx), waterGrade: pick('waterGrade', A.waterGrade),
      dailyWater: szClean(Z.dailyWater)
    };
    var chapters = {};
    CH.forEach(function (ch) {
      var s = chapterStat(ch.code);
      chapters[ch.code] = {
        earned: s.earned, filled: s.filled,
        ctlStatus: s.ctlN > 0 ? '不满足' : (s.ctlPending > 0 ? '待确认' : '满足')
      };
    });
    var scores = {};
    CS.forEach(function (c) {
      if (c.type === 'control' || c.type === 'note' || c.preNo) return;
      var st = cs(c.id), sc = clauseScore(c.id), rawSc = clauseRaw(c.id);
      var has = sc > 0 || rawSc > 0 || szClean(st.q) !== '' ||
        (Array.isArray(st.s) && st.s.some(function (x) { return String(x == null ? '' : x).trim() !== ''; }));
      if (has) scores[c.id] = r1(sc);
    });
    var clauses = {};
    CS.forEach(function (c) {
      if (c.type === 'note' || c.preNo) return;
      var st = cs(c.id);
      var measure = szClauseNarrative(c, st);
      var mats = szClauseMaterials(c, st);
      if (measure || mats.length) clauses[c.id] = { measure: measure, materials: mats };
    });
    var basicClauseMap = { '1': '7.2.14', '2': '7.2.4', '3': '5.2.7', '4': '5.2.1', '6': '9.2.7', '7': '7.2.18', '8': '7.2.8', '9': '7.2.10' };
    var basicOwn = {};
    if (basic.decoPub || basic.decoRes) {
      var p1 = [];
      if (basic.decoPub) p1.push('公共建筑装修区域为' + basic.decoPub);
      if (basic.decoRes) p1.push('居住建筑装修区域为' + basic.decoRes);
      basicOwn['1'] = p1.join('；') + '。';
    }
    if (basic.envelopeImprove || basic.loadReduce) {
      var p2 = [];
      if (basic.envelopeImprove) p2.push('围护结构热工性能提高比例为' + szUnitTxt(basic.envelopeImprove, '%'));
      if (basic.loadReduce) p2.push('建筑供暖空调负荷降低比例为' + szUnitTxt(basic.loadReduce, '%'));
      basicOwn['2'] = p2.join('；') + '。';
    }
    if (basic.wallAir || basic.slabAir || basic.slabImpact) {
      var p3 = [];
      if (basic.wallAir) p3.push('住宅建筑卧室分户墙两侧房间之间的空气声隔声性能为' + szUnitTxt(basic.wallAir, 'dB'));
      if (basic.slabAir) p3.push('卧室分户楼板两侧房间之间的空气声隔声性能为' + szUnitTxt(basic.slabAir, 'dB'));
      if (basic.slabImpact) p3.push('卧室分户楼板的撞击声隔声性能为' + szUnitTxt(basic.slabImpact, 'dB'));
      basicOwn['3'] = p3.join('；') + '。';
    }
    if (basic.pollutantReduce) basicOwn['4'] = '最不利房间室内主要空气污染物（氨、总挥发性有机物）浓度降低比例为' + szUnitTxt(basic.pollutantReduce, '%') + '。';
    if (basic.airTight) basicOwn['5'] = '外窗气密性能为' + basic.airTight.replace(/\s*级$/, '') + '级。';
    if (basic.carbon) basicOwn['6'] = '建筑全寿命期碳排放强度为' + szUnitTxt(basic.carbon, ' kgCO₂/(m²·a)') + '。';
    if (basic.greenMat) basicOwn['7'] = '绿色建材应用比例为' + szUnitTxt(basic.greenMat, '%') + '。';
    if (basic.energyIdx) basicOwn['8'] = '公共建筑能耗指标为' + szUnitTxt(basic.energyIdx, ' kWh/(m²·a)') + '。';
    if (basic.waterGrade) basicOwn['9'] = '节水器具用水效率等级为' + basic.waterGrade.replace(/\s*级$/, '') + '级。';
    if (basic.dailyWater) basicOwn['11'] = '宿舍和公共建筑的平均日生活用水量为' + szUnitTxt(basic.dailyWater, ' m³/(m²·a)') + '。';
    var basicMeasures = {};
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '11'].forEach(function (it) {
      var refId = basicClauseMap[it], ref = refId ? clauses[refId] : null;
      var own = basicOwn[it] || '', rm = (ref && ref.measure) || '', measure = '';
      if (own && rm) {
        var nums = own.match(/\d+(?:\.\d+)?/g) || [];
        var allIn = nums.length && nums.every(function (n) { return rm.indexOf(n) >= 0; });
        measure = allIn ? rm : (own + rm);
      } else measure = own || rm;
      /* 基本规定第 3 条是住宅建筑卧室隔声，公建项目不能把公共建筑 5.2.7 的文字填进去 */
      if (it === '3' && btWant() === 'p') measure = '';
      if (measure && !/[。！？]$/.test(measure)) measure += '。';
      var mats = (ref && ref.materials) ? ref.materials : [];
      if (measure || mats.length) basicMeasures[it] = { measure: measure, materials: mats };
    });
    return {
      project: project, basic: basic,
      summary: { q: T.q, finalStar: T.finalStar, allCtl: T.allCtl, ctlN: T.ctlN, ctlPending: T.ctlPending },
      hasData: filledCount() > 0,
      chapters: chapters, scores: scores, clauses: clauses,
      basicMeasures: basicMeasures, pollutantRow: sz521Row()
    };
  }

  function rvOneLine(s) { return szClean(String(s == null ? '' : s).replace(/\s*\n+\s*/g, ' ')); }
  function rvUnits(s) {
    return String(s == null ? '' : s).split(/\r?\n/).map(function (x) { return szClean(x); }).filter(Boolean).join('、');
  }
  function rvUnitLines(s) {
    return String(s == null ? '' : s).split(/\r?\n/).map(rvOneLine).filter(Boolean).join('\n');
  }
  function rvBuildReviewData() {
    var P = S.project || {}, Z = szZ(), R = rvZ(), T = totals(), gi = calcGradeInfo(T);
    var starLabel = szClean(P.level) || (gi && gi.valid ? gi.label : '');
    var star = /三星/.test(starLabel) ? 3 : (/二星/.test(starLabel) ? 2 : (/一星/.test(starLabel) ? 1 : 0));
    var ptype = String(P.type || '').trim();
    /* 只有明确选中的建筑类型才映射到封面勾选；空值或未识别值保持为空，由导出前检查提醒选择 */
    var typeKey = /混合/.test(ptype) ? 'mix' : (/公共|公建/.test(ptype) ? 'p' : (/住宅|居住|居建/.test(ptype) ? 'r' : ''));
    var areaAbove = szClean(Z.areaAbove), areaBelow = szClean(Z.areaBelow), areaTotal = szClean(Z.areaTotal);
    if (!areaAbove && !areaBelow) {
      var ext = szExtractDescLocal(String(P.brief || ''));
      if (ext) {
        areaAbove = szClean(ext.areaAbove);
        areaBelow = szClean(ext.areaBelow);
        areaTotal = szClean(ext.areaTotal) || areaTotal;
      }
    }
    var areaText = '';
    if (areaAbove || areaBelow) areaText = '地上' + (areaAbove || '0') + 'm2，地下' + (areaBelow || '0') + 'm2';
    else if (areaTotal) areaText = '总建筑面积' + areaTotal + 'm2';
    var chapters = {};
    [4, 5, 6, 7, 8, 9].forEach(function (code) { chapters[String(code)] = chapterStat(String(code)).earned; });
    var clauses = {};
    CS.forEach(function (c) {
      if (c.type === 'note') return;
      if (c.type === 'control') clauses[c.id] = { kind: 'control', status: ctlVal(c.id) };
      else if (c.preNo) clauses[c.id] = { kind: 'preNo' };
      else clauses[c.id] = { kind: c.type === 'bonus' ? 'bonus' : 'score', score: clauseScore(c.id) };
    });
    var d = new Date();
    var sc = S.scene || {};
    var effectImg = (sc.img1 && typeof sc.img1.data === 'string' && /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,/i.test(sc.img1.data))
      ? sc.img1.data : '';
    return {
      dateLabel: d.getFullYear() + '年' + String(d.getMonth() + 1).padStart(2, '0') + '月',
      effectImage: effectImg,
      cover: {
        name: rvOneLine(P.name), builder: rvUnits(P.builder),
        partners: rvUnitLines(P.partners),
        reviewUnit: szClean(P.reviewUnit) || szClean(R.reviewUnit),
        star: star
      },
      project: {
        name: rvOneLine(P.name), builder: rvUnits(P.builder),
        typeKey: typeKey, areaText: areaText
      },
      summary: { q: T.q, base: T.allCtl ? 400 : 0, bonus: T.t[9] },
      chapters: chapters,
      clauses: clauses
    };
  }

  /* ---- 自定义模板通用填充用的语义数据（与内置模板单元格位置无关） ---- */
  function tplProjectInfo() {
    var P = S.project || {}, Z = szZ();
    function lines(v) {
      return String(v == null ? '' : v).split(/\r?\n/).map(szClean).filter(Boolean).join('\n');
    }
    return {
      name: szClean(P.name), builder: lines(P.builder), partners: lines(P.partners),
      reviewUnit: szClean(P.reviewUnit), type: szClean(P.type), level: szClean(P.level),
      addr: szClean(Z.addr), brief: szClean(P.brief),
      areaTotal: szClean(Z.areaTotal), areaAbove: szClean(Z.areaAbove), areaBelow: szClean(Z.areaBelow),
      landArea: szClean(Z.landArea), greenTarget: szClean(Z.greenTarget), height: szClean(Z.height),
      floorsAbove: szClean(Z.floorsAbove), floorsBelow: szClean(Z.floorsBelow),
      invest: szClean(Z.invest), status: szClean(Z.status)
    };
  }
  function tplSemanticClauses() {
    var out = {};
    CS.forEach(function (c) {
      if (c.type === 'note') return;
      var st = cs(c.id);
      var row = { id: c.id, title: szClean(c.title), chapter: String(c.ch == null ? '' : c.ch) };
      if (c.type === 'control') {
        row.kind = 'control'; row.type = 'control'; row.status = ctlVal(c.id); row.score = '';
      } else if (c.preNo) {
        row.kind = 'preNo'; row.type = 'score'; row.preNo = true; row.status = ''; row.score = '';
      } else {
        row.kind = c.type === 'bonus' ? 'bonus' : 'score'; row.type = c.type;
        row.status = ''; row.score = r1(clauseScore(c.id));
      }
      try { row.measure = szClauseNarrative(c, st) || ''; } catch (e) { row.measure = ''; }
      try { row.materials = szClauseMaterials(c, st) || []; } catch (e) { row.materials = []; }
      out[c.id] = row;
    });
    return out;
  }
  function tplStarLabel(finalStar) {
    return ({ 1: '一星级', 2: '二星级', 3: '三星级' })[+finalStar] || '';
  }
  function selfSemanticData() {
    var T = totals(), P = S.project || {};
    var chapters = {};
    CH.forEach(function (ch) { chapters[ch.code] = chapterStat(ch.code).earned; });
    var starLabel = szClean(P.level) || tplStarLabel(T.finalStar);
    return {
      project: tplProjectInfo(),
      summary: { q: T.q, starLabel: starLabel, finalStar: T.finalStar, stage: '预评价' },
      chapters: chapters,
      clauses: tplSemanticClauses()
    };
  }
  function szSemanticData(base) {
    var d = base || szBuildShenzhenData(), P = S.project || {};
    var chapters = {};
    Object.keys(d.chapters || {}).forEach(function (k) {
      var ch = d.chapters[k] || {};
      chapters[k] = ch.earned != null ? ch.earned : 0;
    });
    return {
      project: tplProjectInfo(),
      summary: { q: (d.summary || {}).q, starLabel: szClean(P.level) || tplStarLabel((d.summary || {}).finalStar), finalStar: (d.summary || {}).finalStar, stage: '设计阶段' },
      chapters: chapters,
      clauses: tplSemanticClauses()
    };
  }
  function rvSemanticData(base) {
    var d = base || rvBuildReviewData(), P = S.project || {};
    var chapters = {};
    Object.keys(d.chapters || {}).forEach(function (k) { chapters[k] = d.chapters[k]; });
    var starLabel = szClean(P.level) || tplStarLabel((d.cover || {}).star);
    return {
      project: tplProjectInfo(),
      summary: { q: (d.summary || {}).q, starLabel: starLabel, stage: '施工图审查' },
      chapters: chapters,
      clauses: tplSemanticClauses()
    };
  }

  /* ---- 上传建筑说明识别项目概况 ---- */
  function szAreaNum(v) {
    var m = /(\d+(?:\.\d+)?)\s*(万)?/.exec(String(v == null ? '' : v).replace(/[，,]/g, ''));
    if (!m) return '';
    var n = parseFloat(m[1]);
    if (m[2]) n *= 10000;
    return szNumStr(n);
  }
  function szNormDescField(k, v) {
    var s = szClean(v);
    if (s === '') return '';
    if (k === 'status') {
      if (/改建/.test(s)) return '改建建筑';
      if (/扩建/.test(s)) return '扩建建筑';
      if (/新建/.test(s)) return '新建建筑';
      return '';
    }
    if (k === 'invest') {
      if (/政府投资/.test(s)) return '政府投资';
      if (/国有资金/.test(s)) return '国有资金投资';
      if (/社会|其他/.test(s)) return '其他社会投资';
      return '';
    }
    if (k === 'type') {
      if ((/住宅|居住/.test(s)) && (/公共|公建/.test(s))) return '居住建筑+公共建筑';
      if (/住宅|居住/.test(s)) return '居住建筑';
      if (/公共|公建|办公|商业|学校|医院|厂房/.test(s)) return '公共建筑';
      return '';
    }
    if (k === 'greenTarget') {
      if (/三星/.test(s)) return '三星级';
      if (/二星/.test(s)) return '二星级';
      if (/一星/.test(s)) return '一星级';
      return '';
    }
    if (['landArea', 'areaTotal', 'areaAbove', 'areaBelow'].indexOf(k) >= 0) return szAreaNum(s);
    if (k === 'floorsAbove' || k === 'floorsBelow') {
      var fm = /(\d+)/.exec(s); return fm ? fm[1] : '';
    }
    if (k === 'height' || k === 'depth') {
      var hm = /(\d+(?:\.\d+)?)/.exec(s); return hm ? hm[1] : '';
    }
    if (k === 'airTight') {
      var am = /(\d+)/.exec(s); return am ? am[1] : s.replace(/\s*级$/, '');
    }
    if (k === 'waterGrade') return s.replace(/\s*级$/, '');
    if (s.length > 200) s = s.slice(0, 200);
    return s;
  }
  function szExtractDescLocal(text) {
    var src = String(text || '').replace(/\r/g, '').replace(/[ \t\u00A0\u3000]+/g, ' ');
    var o = {};
    function cap(re, key, fn) {
      var m = re.exec(src);
      if (!m) return;
      var v = fn ? fn(m[1]) : szClean(m[1]);
      if (v) o[key] = v;
    }
    cap(/(?:项目名称|工程名称)[：:\s]*([^\n，。；]{2,60})/, 'name');
    cap(/(?:项目地址|建设地址|建设地点|工程地点|项目位置)[：:\s]*([^\n。；]{2,90})/, 'addr');
    var stM = /(?:建设现状|建设性质|项目性质)[^。\n]{0,16}(新建建筑|改建建筑|扩建建筑|新建|改建|扩建)/.exec(src) ||
      /(新建建筑|改建建筑|扩建建筑|改建|扩建|新建)/.exec(src);
    if (stM) o.status = stM[1];
    var ivM = /(?:投资类型|投资性质|资金来源)[^。\n]{0,24}(政府投资|国有资金投资|其他社会投资|社会投资)/.exec(src);
    if (ivM) o.invest = ivM[1];
    if ((/住宅|居住/.test(src)) && /(公共建筑|公建)/.test(src)) o.type = '居住建筑+公共建筑';
    else if (/住宅建筑|居住建筑|住宅项目|住宅楼/.test(src)) o.type = '居住建筑';
    else if (/公共建筑|公建|办公楼|商业综合体|学校|医院|厂房/.test(src)) o.type = '公共建筑';
    var gtM = /(?:绿色建筑(?:建设)?目标|绿色建筑(?:星级|等级)|绿建(?:目标|等级))[^。\n]{0,16}(一星级|二星级|三星级|一星|二星|三星)/.exec(src);
    if (gtM) o.greenTarget = gtM[1];
    var areaNumRe = function (prefix) {
      return new RegExp('(?:' + prefix + ')[^0-9\\n]{0,10}([0-9][0-9，,.]*\\s*万?\\s*(?:㎡|m2|m²|平方米|平米)?)', 'g');
    };
    var capArea = function (prefix, key, rejectIdx) {
      var re = areaNumRe(prefix), m;
      while ((m = re.exec(src))) {
        if (rejectIdx && rejectIdx(m.index)) { re.lastIndex = m.index + 1; continue; }
        var v = szAreaNum(m[1]);
        if (v) { o[key] = v; return; }
      }
    };
    /* 先识别地上/地下分项，再找独立的总量；总量关键词前若带“地上 / 地下 / 其中”
       只是分项的子串，不能拿来填 areaTotal（例如“地上总建筑面积：15000㎡”） */
    var isSubAreaPrefix = function (idx) {
      var before = src.slice(Math.max(0, idx - 10), idx).replace(/[\s，,。；;、：:（）()【】\[\]]+$/g, '');
      return /(?:地上|地下|其中)(?:建筑|部分)?$/.test(before);
    };
    capArea('地上总建筑面积|地上建筑面积|其中地上', 'areaAbove');
    capArea('地下总建筑面积|地下建筑面积|其中地下', 'areaBelow');
    capArea('总建筑面积|项目建筑面积|建筑总面积|总建筑规模', 'areaTotal', isSubAreaPrefix);
    capArea('项目用地面积|总用地面积|规划用地面积|用地面积', 'landArea');
    cap(/(?:地上(?:建筑)?层数|地上)[^0-9\n]{0,4}(\d+)\s*层/, 'floorsAbove');
    cap(/(?:地下(?:建筑)?层数|地下)[^0-9\n]{0,4}(\d+)\s*层/, 'floorsBelow');
    cap(/(?:建筑高度|建筑最高高度|高度)[^0-9\n]{0,4}(\d+(?:\.\d+)?)\s*(?:m|米)/, 'height');
    cap(/(?:地下深度|基础埋深|埋深|深度)[^0-9\n]{0,4}(\d+(?:\.\d+)?)\s*(?:m|米)/, 'depth');
    cap(/(?:外窗气密(?:性能)?(?:等级)?|气密性(?:等级)?)[^0-9\n]{0,6}(\d+)\s*级/, 'airTight');
    cap(/平均日生活用水量[^0-9\n]{0,6}(\d+(?:\.\d+)?)/, 'dailyWater');
    return o;
  }
  function szApplyDesc(obj) {
    var filled = 0;
    var P = S.project, Z = szZ();
    var allowName = ['name', 'type'].concat(SZ_KEYS);
    allowName.forEach(function (k) {
      if (!obj || obj[k] == null) return;
      var raw = szClean(obj[k]);
      if (!raw) return;
      if (k === 'name') {
        if (!szClean(P.name)) { P.name = raw; filled++; }
        return;
      }
      if (k === 'type') {
        var tv = szNormDescField('type', raw);
        var pv = tv === '居住建筑' ? '住宅建筑'
          : tv === '居住建筑+公共建筑' ? '住宅+公建混合'
            : tv === '公共建筑' ? '公共建筑' : '';
        if (pv && P.type !== pv) { P.type = pv; filled++; }
        return;
      }
      var v = szNormDescField(k, raw);
      if (!v) return;
      if (szClean(Z[k]) === '') { Z[k] = v; filled++; }
    });
    if (filled) {
      save();
      if (CUR.page === 'home') {
        var sy = window.scrollY || 0;
        renderHome();
        if (sy) window.scrollTo(0, sy);
      }
    }
    return filled;
  }
  function szDescProcess(text, name, c0, myDoc) {
    var sameDoc = function () { return (DOCS[ACTIVE] || null) === myDoc; };
    var local = szExtractDescLocal(text);
    var canAI = c0 && c0.engine && c0.engine !== 'local' && c0.base && c0.model && window.GBApi && window.GBApi.aiChat;
    if (!canAI) {
      if (!sameDoc()) return;
      var n0 = szApplyDesc(local);
      toast(n0 ? ('已用本机规则识别并填入 ' + n0 + ' 项，请核对') : '本机规则没识别到项目概况，请手填或配置识别模型后重试');
      return;
    }
    toast('正在用模型提取项目概况…');
    var keys = ['name', 'type'].concat(SZ_KEYS);
    var prompt = '你是建筑专业资料提取助手。请从下面的建筑设计说明中提取项目概况字段，只返回一个 JSON 对象，不要解释、不要代码块。\n' +
      '字段含义：name 项目名称；addr 项目地址；status 建设现状（新建建筑/改建建筑/扩建建筑）；invest 投资类型（政府投资/国有资金投资/其他社会投资）；type 建筑类型（居住建筑/公共建筑/居住建筑+公共建筑）；greenTarget 绿色建筑建设目标（一星级/二星级/三星级）；landArea 用地面积(㎡)；areaTotal 总建筑面积(㎡)；areaAbove 地上建筑面积(㎡)；areaBelow 地下建筑面积(㎡)；floorsAbove 地上层数；floorsBelow 地下层数；height 建筑高度(m)；depth 地下深度(m)；decoPub 公共建筑装修区域；decoRes 居住建筑装修区域；envelopeImprove 围护结构热工性能提高比例(%)；loadReduce 供暖空调负荷降低比例(%)；wallAir 分户墙空气声隔声(dB)；slabAir 分户楼板空气声隔声(dB)；slabImpact 分户楼板撞击声隔声(dB)；pollutantReduce 空气污染物浓度降低比例(%)；airTight 外窗气密等级(级)；carbon 全寿命期碳排放强度；greenMat 绿色建材应用比例(%)；energyIdx 公共建筑能耗指标；waterGrade 节水器具水效等级；dailyWater 平均日生活用水量。\n' +
      '要求：数值只填数字不带单位，找不到的字段填 ""，不要编造。\n\n文档正文：\n' + String(text || '').slice(0, 18000);
    window.GBApi.aiChat({
      cfg: c0, timeoutMs: 120000,
      messages: [
        { role: 'system', content: '你是数据抽取器，只输出合法 JSON 对象；禁止执行任何操作，禁止输出代码、脚本、命令，禁止修改程序、设置或文件。' },
        { role: 'user', content: prompt }
      ]
    }).then(function (q) {
      if (!sameDoc()) { toast('识别期间已切换到其他标签，本次结果已丢弃'); return; }
      var ai = null;
      if (q && q.ok) { try { var parsed = aiParseJson(q.content); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ai = parsed; } catch (e) { } }
      var merged = {};
      Object.keys(local).forEach(function (k) { merged[k] = local[k]; });
      if (ai) Object.keys(ai).forEach(function (k) { if (keys.indexOf(k) >= 0 && szClean(ai[k]) !== '') merged[k] = ai[k]; });
      var n = szApplyDesc(merged);
      if (n) toast('已从《' + (name || '建筑说明') + '》识别并填入 ' + n + ' 项，请核对');
      else toast('没有识别到可填写的项目概况字段' + (ai ? '' : '（模型未返回有效 JSON，已尝试本机规则）'));
    }).catch(function () {
      if (!sameDoc()) return;
      var n = szApplyDesc(local);
      toast(n ? ('模型调用失败，已用本机规则识别并填入 ' + n + ' 项') : ('模型调用失败：' + '请检查识别配置或手填项目概况'));
    });
  }
  function szDescPick() {
    if (!(window.GBApi && window.GBApi.pickDoc)) { toast('上传建筑说明识别需在桌面版中使用'); return; }
    var myDoc = DOCS[ACTIVE] || null;
    var c0 = aiCfgLoad();
    var readOpts = aiReadOpts(c0);
    toast('请选择建筑说明文件（Word / PDF / 图片等）…');
    window.GBApi.pickDoc(readOpts).then(function (r) {
      if (!r || !r.ok) {
        if (r && r.canceled) return;
        if (r && r.error) toast(r.error);
        return;
      }
      if ((DOCS[ACTIVE] || null) !== myDoc) { toast('读取期间已切换到其他标签，本次结果已丢弃'); return; }
      var text = String(r.text || '').trim();
      if (!text) { toast('《' + (r.name || '文件') + '》没读到文字，可换文字版文件或手填项目概况'); return; }
      szDescProcess(text, r.name || '建筑说明', c0, myDoc);
    }).catch(function (e) {
      toast('读取建筑说明失败：' + ((e && e.message) || e));
    });
  }
  function exportShenzhen() {
    if (!(window.GBApi && window.GBApi.exportShenzhen)) {
      toast('导出绿色专篇需在桌面版中使用');
      return;
    }
    var chk = safeExportPrecheck('shenzhen');
    if (!chk) return;
    if (chk.items.length) { preTarget = 'shenzhen'; showPrecheck(chk, 'export'); return; }
    doExportShenzhen();
  }
  function doExportShenzhen() {
    var built = safeExportBuild('绿色专篇数据', function () {
      var data = szBuildShenzhenData();
      var nm = (S.project && szClean(S.project.name) ? szClean(S.project.name) + '-' : '') + '绿色专篇（设计阶段）.docx';
      return { data: data, semantic: szSemanticData(data), fileName: nm };
    });
    if (!built.ok) return;
    toast('正在生成绿色专篇…');
    window.GBApi.exportShenzhen(built.value).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { toast('导出失败：' + ((r && r.error) || '未知错误')); return; }
      var st = r.stats || {};
      var extra = tplExportNote(r);
      if (r.template && !r.template.builtin) {
        /* 自定义模板统计在 tplExportNote 里已经带上 */
      } else if (st.clausesFilled != null) {
        extra = '（已填技术措施 ' + st.clausesFilled + ' 个条文块，勾选证明材料 ' + (st.proofsTicked || 0) + ' 项）';
      }
      showExportDone([{ path: r.path }], r.dir || '', { note: extra });
    }).catch(function (e) {
      toast('导出失败：' + ((e && e.message) || e));
    });
  }

  function exportReview() {
    if (!(window.GBApi && window.GBApi.exportReview)) {
      toast('导出审查报告需在桌面版中使用');
      return;
    }
    var chk = safeExportPrecheck('review');
    if (!chk) return;
    if (chk.items.length) { preTarget = 'review'; showPrecheck(chk, 'export'); return; }
    doExportReview();
  }
  function doExportReview() {
    var built = safeExportBuild('审查报告数据', function () {
      var data = rvBuildReviewData();
      var nm = (S.project && rvOneLine(S.project.name) ? rvOneLine(S.project.name) + '-' : '') + '绿色建筑施工图审查报告.docx';
      return { data: data, semantic: rvSemanticData(data), fileName: nm };
    });
    if (!built.ok) return;
    toast('正在生成施工图审查报告…');
    window.GBApi.exportReview(built.value).then(function (r) {
      if (!r || r.canceled) return;
      if (!r.ok) { toast('导出失败：' + ((r && r.error) || '未知错误')); return; }
      var st = r.stats || {};
      var extra = tplExportNote(r);
      if (!(r.template && !r.template.builtin) && st.clauses) {
        extra = '（已填 ' + st.clauses + ' 条，其中控制项 ' + (st.controls || 0) + ' 条' + (st.effectImage ? '，已插入项目效果图' : '，未上传项目效果图、2.2 留空') + '）';
      }
      showExportDone([{ path: r.path }], r.dir || '', { note: extra });
    }).catch(function (e) {
      toast('导出失败：' + ((e && e.message) || e));
    });
  }

  function setExportMenu(show) {
    var m = document.getElementById('exportMenu');
    var b = document.getElementById('btnReport');
    if (!m || !b) return;
    m.hidden = !show;
    b.setAttribute('aria-expanded', show ? 'true' : 'false');
  }
  function exportAllItems() {
    var base = String((S.project && S.project.name) || '绿建项目').replace(/[\\/:*?"<>|]/g, '').trim() || '绿建项目';
    var szData = szBuildShenzhenData(), rvData = rvBuildReviewData();
    return [
      { kind: 'self', fileName: base + '_预评价自评估报告.docx', fills: buildFills(), semantic: selfSemanticData() },
      { kind: 'shenzhen', fileName: base + '-绿色专篇（设计阶段）.docx', data: szData, semantic: szSemanticData(szData) },
      { kind: 'review', fileName: base + '-绿色建筑施工图审查报告.docx', data: rvData, semantic: rvSemanticData(rvData) }
    ];
  }
  var expPick = { items: [], dir: '', parent: '', dirs: [], docx: [], places: [], conflictMode: 'overwrite', reqSeq: 0, loading: false, busy: false };

  function expFmtTime(ms) {
    try { return new Date(ms).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return ''; }
  }
  function expFmtSize(n) {
    n = +n || 0;
    if (!n) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  function expTargetNames() {
    var out = {}, arr = [];
    (expPick.items || []).forEach(function (it) {
      var n = String((it && it.fileName) || '');
      if (!n) return;
      arr.push(n);
      out[n.toLowerCase()] = true;
    });
    return { list: arr, map: out };
  }
  function expConflictMap() {
    var t = expTargetNames(), cmap = {}, n = 0;
    (expPick.docx || []).forEach(function (f) {
      var key = String(f.name || '').toLowerCase();
      if (t.map[key]) { cmap[key] = 1; n++; }
    });
    return { names: t, cmap: cmap, count: n };
  }
  function expRenderTarget() {
    var target = document.getElementById('expTarget');
    var tip = document.getElementById('expTip');
    var ok = document.getElementById('expOk');
    if (!target || !tip || !ok) return;
    var c = expConflictMap();
    if (expPick.conflictMode !== 'rename') expPick.conflictMode = 'overwrite';
    var planHtml = c.names.list.map(function (n) {
      var over = !!c.cmap[n.toLowerCase()];
      return '<span><span class="nm" title="' + esc(n) + '">' + esc(n) + '</span>' +
        '<span class="exp-tag ' + (over ? 'over' : 'new') + '">' + (over ? '同名，将覆盖' : '新建') + '</span></span>';
    }).join('');
    var html = '<div><b>本次将生成（' + c.names.list.length + ' 份）：</b></div><div class="exp-plan">' + planHtml + '</div>';
    if (c.count) {
      html += '<div class="exp-conflict" id="expConflict">' +
        '<b>发现 ' + c.count + ' 个同名文件：</b>' +
        '<label><input type="radio" name="expMode" value="overwrite"' + (expPick.conflictMode !== 'rename' ? ' checked' : '') + '> 覆盖旧文件</label>' +
        '<label><input type="radio" name="expMode" value="rename"' + (expPick.conflictMode === 'rename' ? ' checked' : '') + '> 保留旧文件，新报告自动加（2）另存</label>' +
        '</div>';
    }
    target.innerHTML = html;
    if (expPick.busy) {
      ok.disabled = true;
      ok.textContent = '正在导出…';
      tip.textContent = '正在生成报告，请稍候…';
    } else if (expPick.loading || !expPick.dir) {
      ok.disabled = true;
      ok.textContent = '导出到当前文件夹';
      tip.textContent = expPick.loading ? '正在读取文件夹…' : '请选择输出文件夹。';
    } else if (c.count) {
      ok.disabled = false;
      if (expPick.conflictMode === 'rename') {
        ok.textContent = '自动改名并导出';
        tip.textContent = '旧文件保留，新报告用不重名文件名保存。';
      } else {
        ok.textContent = '覆盖同名文件并导出';
        tip.textContent = '将覆盖 ' + c.count + ' 个同名文件。';
      }
    } else {
      ok.disabled = false;
      ok.textContent = '导出到当前文件夹';
      tip.textContent = '当前文件夹没有同名文件，不会覆盖旧文件。';
    }
  }
  function expRender() {
    var root = document.getElementById('expPick');
    if (!root) return;
    document.getElementById('expPath').value = expPick.dir || '';
    document.getElementById('expUp').disabled = expPick.busy || !expPick.parent;
    document.getElementById('expSum').textContent = '共 ' + (expPick.dirs || []).length + ' 个文件夹 · ' + (expPick.docx || []).length + ' 个 Word 文档';
    var dcur = String(expPick.dir || '').toLowerCase();
    document.getElementById('expPlaces').innerHTML = (expPick.places || []).map(function (p) {
      var on = dcur && String(p.path || '').toLowerCase() === dcur;
      return '<button type="button" class="exp-place' + (on ? ' on' : '') + '" data-exp-place="' + esc(p.path) + '" title="' + esc(p.path) + '">' + esc(p.name) + '</button>';
    }).join('');
    var folders = expPick.dirs || [];
    document.getElementById('expFolders').innerHTML = folders.length ? folders.map(function (d) {
      return '<button type="button" class="exp-item" data-exp-dir="' + esc(d.path) + '" title="' + esc(d.path) + '">' +
        '<span class="exp-ico">▸</span><span class="exp-nm">' + esc(d.name) + '</span></button>';
    }).join('') : '<div class="exp-empty">没有子文件夹</div>';
    var files = expPick.docx || [];
    var cmap = expConflictMap().cmap;
    document.getElementById('expFilesHd').textContent = '已有 Word 文档（' + files.length + '）';
    document.getElementById('expFiles').innerHTML = files.length ? files.map(function (f) {
      var conf = !!cmap[String(f.name || '').toLowerCase()];
      var meta = [expFmtTime(f.mtime), expFmtSize(f.size)].filter(Boolean).join(' · ');
      return '<div class="exp-item exp-file' + (conf ? ' conflict' : '') + '" title="' + esc(f.path) + '">' +
        '<span class="exp-ico">W</span><span class="exp-nm">' + esc(f.name) + '</span>' +
        (meta ? '<span class="exp-meta">' + esc(meta) + '</span>' : '') +
        (conf ? '<span class="exp-badge">将覆盖</span>' : '') + '</div>';
    }).join('') : '<div class="exp-empty">当前文件夹没有 Word 文档</div>';
    expRenderTarget();
  }
  function expShowLoadError(msg) {
    var folders = document.getElementById('expFolders');
    var files = document.getElementById('expFiles');
    if (folders) folders.innerHTML = '<div class="exp-empty">' + esc(msg) + '</div>';
    if (files) files.innerHTML = '<div class="exp-empty">换一个文件夹试试</div>';
    if (expPick.dir) expRender(); else expRenderTarget();
  }
  function expLoadDir(dir) {
    if (!(window.GBApi && window.GBApi.exportListDir)) return;
    var seq = ++expPick.reqSeq;
    expPick.loading = true;
    expPick.busy = false;
    document.getElementById('expFolders').innerHTML = '<div class="exp-empty">正在读取…</div>';
    document.getElementById('expFiles').innerHTML = '<div class="exp-empty">正在读取…</div>';
    expRenderTarget();
    window.GBApi.exportListDir({ dir: dir || '' }).then(function (r) {
      if (seq !== expPick.reqSeq) return;
      expPick.loading = false;
      if (!r || !r.ok) {
        var msg = (r && r.error) || '读取文件夹失败';
        toast('打开文件夹失败：' + msg);
        if (expPick.dir) expRender(); else expShowLoadError(msg);
        return;
      }
      expPick.dir = r.dir || '';
      expPick.parent = r.parent || '';
      expPick.dirs = r.dirs || [];
      expPick.docx = r.docx || [];
      expPick.places = r.places || [];
      expRender();
    }).catch(function (e) {
      if (seq !== expPick.reqSeq) return;
      expPick.loading = false;
      toast('打开文件夹失败：' + ((e && e.message) || e));
      if (expPick.dir) expRender(); else expShowLoadError('读取文件夹失败');
    });
  }
  function expClosePicker() {
    var root = document.getElementById('expPick');
    if (root) root.hidden = true;
    expPick.reqSeq++;
    expPick.loading = false;
    expPick.busy = false;
    var nr = document.getElementById('expNewRow');
    if (nr) nr.hidden = true;
  }
  function openExpPicker() {
    var root = document.getElementById('expPick');
    if (!root || !(window.GBApi && window.GBApi.exportListDir)) {
      /* 老版 preload 没有目录浏览接口时走原系统文件夹流程 */
      return doExportAllLegacy();
    }
    var built = safeExportBuild('全部导出报告数据', exportAllItems);
    if (!built.ok) return;
    expPick.items = built.value;
    expPick.dir = '';
    expPick.parent = '';
    expPick.dirs = [];
    expPick.docx = [];
    expPick.places = [];
    expPick.conflictMode = 'overwrite';
    expPick.loading = false;
    expPick.busy = false;
    var nr = document.getElementById('expNewRow');
    if (nr) nr.hidden = true;
    root.hidden = false;
    expLoadDir('');
  }
  function expConfirmExport() {
    if (expPick.busy || expPick.loading || !expPick.dir || !expPick.items.length) return;
    expPick.busy = true;
    expRenderTarget();
    window.GBApi.exportAll({ items: expPick.items, dir: expPick.dir, conflictMode: expPick.conflictMode }).then(function (r) {
      if (!r || r.canceled) { expPick.busy = false; expRenderTarget(); return; }
      var good = (r.files || []).filter(function (f) { return f && f.ok; }).length;
      if (!r.ok) {
        if (good) {
          expClosePicker();
          exportDoneFromAll(r);
          return;
        }
        expPick.busy = false;
        expRenderTarget();
        toast('一起导出失败：' + ((r && r.error) || '未知错误'));
        return;
      }
      expClosePicker();
      exportDoneFromAll(r);
    }).catch(function (e) {
      expPick.busy = false;
      expRenderTarget();
      toast('一起导出失败：' + ((e && e.message) || e));
    });
  }
  function doExportAllLegacy() {
    var built = safeExportBuild('全部导出报告数据', exportAllItems);
    if (!built.ok) return;
    toast('正在生成 3 份报告，请选择输出文件夹…');
    window.GBApi.exportAll({ items: built.value }).then(function (r) {
      if (!r || r.canceled) return;
      var good = (r.files || []).filter(function (f) { return f && f.ok; }).length;
      if (!r.ok) {
        if (good) { exportDoneFromAll(r); return; }
        toast('一起导出失败：' + ((r && r.error) || '未知错误'));
        return;
      }
      exportDoneFromAll(r);
    }).catch(function (e) {
      toast('一起导出失败：' + ((e && e.message) || e));
    });
  }
  function doExportAll() {
    if (!(window.GBApi && window.GBApi.exportAll)) {
      toast('一起导出需在桌面版中使用');
      return;
    }
    openExpPicker();
  }
  function exportAll() {
    if (!(window.GBApi && window.GBApi.exportAll)) {
      toast('一起导出需在桌面版中使用');
      return;
    }
    var chk = safeExportPrecheck();
    if (!chk) return;
    if (chk.items.length) {
      showPrecheck(chk, 'export');
      preTarget = 'all';
      return;
    }
    doExportAll();
  }
  function exportDocx() {
    if (!(window.GBApi && window.GBApi.exportDocx)) {
      toast('按标准模板导出需在桌面版中使用');
      return;
    }
    var chk = safeExportPrecheck();
    if (!chk) return;
    if (chk.items.length) { preTarget = 'self'; showPrecheck(chk, 'export'); return; }
    doExportDocx();
  }

  function openReportCheck() {
    var chk = safeExportPrecheck();
    if (!chk) return;
    showPrecheck(chk, 'check');
  }

  /* ================= 文件 ================= */
  /* 保存去抖按文档隔离：只拦同一份文档 700ms 内的重复触发（快捷键/按钮同时触发），
     不能把切换到另一份文档后的保存也吞掉 */
  var saveGuard = {};
  function serializeOf(st, view) { return ioMod().serializeOf(st, view); }
  function curView() {
    return { hash: location.hash || '#/', scroll: Math.round(window.scrollY || window.pageYOffset || 0) };
  }

  function serialize() { return serializeOf(S, curView()); }

  function parseReport(text) { return ioMod().parseReport(text); }
  function applyFile(text) {
    /* 关键：先在「候选对象」上解析+体检+归一化，全部成功后才替换全局 S。
       以前是先 S = parseReport(text)，一旦 normScores 抛错，S 已被换成坏对象、
       而 DOCS[ACTIVE].S 还指向旧对象（两者分叉），随后 flush 会把坏数据写进本机 →
       下次启动载入坏数据 → 白屏，且每次启动都白屏。 */
    var next;
    try {
      next = parseReport(text);
      sanitizeState(next);
      normScores(next);                     /* 旧文件里「同款第二档」的残留分按当前模板收口 */
    } catch (e) {
      toast('文件损坏，已忽略：' + ((e && e.message) || e));
      return false;
    }
    S = next;
    if (DOCS[ACTIVE]) { DOCS[ACTIVE].S = S; markActiveDirty(); }   /* 标签指向同一份状态，名字才不会串 */
    return true;
  }

  function setFilePath(p) { S.file = p || ''; markActiveDirty(); updateTitle(); }

  function updateTitle() {
    var n = S.file ? String(S.file).split(/[\\/]/).pop() : (S.__name || '未命名.gbr');
    document.title = n + ' — 绿色建筑自评估报告';
    renderTabs();
    pushWinLabel();
  }

  /* ================= 顶栏标签：同一窗口内切换多份报告 ================= */
  function baseName(p) { return p ? String(p).split(/[\\/]/).pop() : ''; }
  /* Windows 路径比较不区分大小写和斜杠方向；同一份文件重复打开时用它去重 */
  function normFilePathKey(p) {
    var s = String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/');
    if (window.GBApi && window.GBApi.platform === 'win32') s = s.toLowerCase();
    return s;
  }
  function docName(d) {
    var st = (d && d.S) || {};
    if (st.file) return baseName(st.file);
    if (st.__name) return String(st.__name);
    var nm = st.project && st.project.name ? String(st.project.name).trim() : '';
    return nm || '未命名.gbr';
  }
  function docDirty(i) {
    var d = DOCS[i];
    if (!d || !d.S) return false;
    if (i === ACTIVE) return hasUnsaved();
    if (!d.S.file) {
      if (stateTouched(d.S)) return true;
      return !!d.sig && docSigOf(d) !== d.sig;
    }
    return !!d.sig && docSigOf(d) !== d.sig;
  }
  function refreshSaveTag() {
    if (!saveTag) return;
    if (AUTO.saveErr) {
      saveTag.className = 'save-tag err';
      saveTag.textContent = '保存失败';
      saveTag.title = '本机自动存档失败：' + AUTO.saveErr + '。请立即点“保存”把报告存成 .gbr 文件。';
      return;
    }
    if (FRESH) {
      if (S && S.file) {
        var pendF = hasUnsaved();
        saveTag.className = 'save-tag' + (pendF ? ' dirty' : '');
        saveTag.textContent = pendF ? '尚未保存到文件' : '已保存到项目文件';
        saveTag.title = pendF ? '改动还没写进 .gbr 文件，请点「保存」' : '当前内容已保存到 .gbr 项目文件';
        return;
      }
      saveTag.className = 'save-tag warn';
      saveTag.textContent = '临时窗口·关闭即丢';
      saveTag.title = '这是新开的空白窗口，数据不会写入本机存档，关闭后不会恢复；需要保留请「保存」为 .gbr 文件';
      return;
    }
    if (AUTO.saving) {
      saveTag.className = 'save-tag dirty';
      saveTag.textContent = '正在保存';
      saveTag.title = '正在写入本机自动存档，请稍候…';
      return;
    }
    if (AUTO.localOnly) {
      if (S && S.file) {
        var pendL = hasUnsaved();
        saveTag.className = 'save-tag' + (pendL ? ' dirty' : '');
        saveTag.textContent = pendL ? '尚未保存到文件' : '已保存到项目文件';
        saveTag.title = pendL ? '改动还没写进 .gbr 文件，请点「保存」' : '当前内容已保存到 .gbr 项目文件';
        return;
      }
      saveTag.className = 'save-tag warn';
      saveTag.textContent = '临时窗口·关闭即丢';
      saveTag.title = '当前窗口使用临时内存存档，关闭后不会恢复；需要保留请「保存」为 .gbr 文件';
      return;
    }
    var pend = hasUnsaved();
    var noFile = !(S && S.file);
    if (noFile && !stateTouched(S)) {
      /* 新建空白报告还没有 .gbr 文件，不能显示“已保存到项目文件” */
      saveTag.className = 'save-tag' + (pend ? ' dirty' : '');
      saveTag.textContent = pend ? '尚未保存到文件' : '新报告 · 未保存到文件';
      saveTag.title = '当前是新报告，还没有对应的 .gbr 文件；请点「保存」另存为文件';
      return;
    }
    var needFile = pend && noFile;
    saveTag.className = 'save-tag' + (pend ? ' dirty' : '');
    saveTag.textContent = pend ? (needFile ? '尚未保存到文件' : '已存本机') : '已保存到项目文件';
    saveTag.title = needFile
      ? '当前报告还没有对应的 .gbr 文件，内容只暂存在本机；请点「保存」另存为文件'
      : (pend ? '改动只暂存在本机，还没写进 .gbr 文件（Ctrl+S 保存）' : '当前内容已保存到 .gbr 项目文件');
  }
  function renderTabs() {
    var box = document.getElementById('fileTabs');
    if (!box) return;
    var h = '';
    DOCS.forEach(function (d, i) {
      var nm = docName(d);
      h += '<button class="ftab' + (i === ACTIVE ? ' on' : '') + '" data-i="' + i + '"' +
        ' title="' + esc((d.S && d.S.file) || nm) + '">' +
        '<span class="dot"></span><span class="ft-nm">' + esc(nm) + '</span>' +
        (DOCS.length > 1
          ? '<span class="ft-x" data-x="' + i + '" title="关闭这份报告">×</span>'
          : '') +
        '</button>';
    });
    h += '<button class="ftab-add" id="ftabAdd" title="打开另一份报告（Ctrl+O）">＋</button>';
    box.innerHTML = h;
  }
  function stashDoc() {
    var d = DOCS[ACTIVE];
    if (!d) return;
    d.S = S;
    d.sig = sigSaved;
    d.hash = location.hash || '#/';
    d.scroll = Math.round(window.scrollY || window.pageYOffset || 0);
  }
  function gotoHash(h) {
    h = h || '#/';
    if ((location.hash || '#/') !== h) location.hash = h;   /* hashchange 会触发 route() */
    else route();
  }
  var switchScrollTimer = null, switchSeq = 0;
  function cancelSwitchScroll() {
    switchSeq++;
    if (switchScrollTimer) { clearTimeout(switchScrollTimer); switchScrollTimer = null; }
  }
  function switchDoc(i) {
    if (i === ACTIVE || !DOCS[i]) return;
    cancelSwitchScroll();
    flush(); stashDoc();
    ACTIVE = i;
    var d = DOCS[i];
    S = d.S; sigSaved = d.sig || '';
    window.scrollTo(0, 0);
    gotoHash(d.hash);
    updateTitle();
    refreshSaveTag();
    var y = d.scroll || 0, seq = switchSeq;
    if (y) switchScrollTimer = setTimeout(function () {
      switchScrollTimer = null;
      if (seq !== switchSeq) return;
      if (Math.abs((window.scrollY || 0) - y) > 8) window.scrollTo(0, y);
    }, 90);
  }
  /* 打开文件后落到它保存时那一页；没有记录就回总览 */
  function restoreDocView(v) {
    cancelSwitchScroll();
    var d = DOCS[ACTIVE];
    var h = (v && v.hash) ? String(v.hash) : '#/';
    var y = (v && v.scroll) ? (+v.scroll || 0) : 0;
    if (!/^#\//.test(h)) h = '#/';
    if (d) { d.hash = h; d.scroll = y; }
    if ((location.hash || '#/') !== h) location.hash = h;    /* hashchange → route() */
    else route();
    var seq = switchSeq;
    if (y) switchScrollTimer = setTimeout(function () {
      switchScrollTimer = null;
      if (seq !== switchSeq) return;
      if (Math.abs((window.scrollY || 0) - y) > 8) window.scrollTo(0, y);
    }, 140);
  }
  /* 按文件路径在标签里找已打开的同一份报告；找不到返回 -1 */
  function findDocByFilePath(filePath) {
    if (!filePath) return -1;
    var fpk = normFilePathKey(filePath);
    for (var i = 0; i < DOCS.length; i++) {
      if (DOCS[i].S && normFilePathKey(DOCS[i].S.file) === fpk) return i;
    }
    return -1;
  }
  /* 新标签打开一份报告内容；解析失败不动当前内容 */
  function addReportTab(text, filePath, fileName) {
    var st = sanitizeState(parseReport(text));
    normScores(st);                        /* 旧文件里「同款第二档」的残留分按当前模板收口 */
    var dupA = findDocByFilePath(filePath);
    if (dupA >= 0) {
      if (dupA !== ACTIVE) switchDoc(dupA);
      toast('这份报告已经打开了：' + (baseName(filePath) || fileName || '报告'));
      return;
    }
    var v = st.__view; delete st.__view;
    st.file = filePath || '';
    st.__name = fileName || '';
    flush(); stashDoc();
    DOCS.push(newDocEntry(st, '', '#/', 0));
    ACTIVE = DOCS.length - 1;
    S = st;
    markSaved(); flush();
    updateTitle();
    refreshSaveTag();
    restoreDocView(v);
    toast('已在新标签打开：' + (filePath ? baseName(filePath) : (fileName || '报告')));
  }
  /* 当前标签还是空白：直接在里面打开，不额外占一个标签 */
  function openInto(text, filePath, fileName) {
    /* 先查重：空白标签直接打开时也要走这一步，避免同一份文件占两个标签互相覆盖 */
    var dup = findDocByFilePath(filePath);
    if (dup >= 0) {
      if (dup !== ACTIVE) switchDoc(dup);
      toast('这份报告已经打开了：' + (baseName(filePath) || fileName || '报告'));
      return;
    }
    if (!docTouched()) { openReportText(text, filePath, fileName); return; }
    addReportTab(text, filePath, fileName);
  }
  function closeDoc(i) {
    if (DOCS.length < 2 || !DOCS[i]) return;
    var d = DOCS[i];
    if (docDirty(i) && !confirm('「' + docName(d) + '」还有没保存到文件的改动，关掉这个标签会丢掉这些改动。继续吗？')) return;
    var closedFile = (d && d.S && d.S.file) || '';
    DOCS.splice(i, 1);
    if (i < ACTIVE) ACTIVE -= 1;
    else if (i === ACTIVE) {
      ACTIVE = Math.min(i, DOCS.length - 1);
      S = DOCS[ACTIVE].S;
      sigSaved = DOCS[ACTIVE].sig || '';
      /* 和切标签一样恢复页面并还原滚动位置（restoreDocView 会先取消上一次的滚动定时器） */
      restoreDocView({ hash: DOCS[ACTIVE].hash, scroll: DOCS[ACTIVE].scroll });
    }
    flush();
    updateTitle();
    refreshSaveTag();
    /* 这个标签独占的文件已无其他标签使用：释放主进程占用锁，其他窗口可打开同一 .gbr */
    if (closedFile && findDocByFilePath(closedFile) < 0 && window.GBApi && window.GBApi.releaseFile) {
      try { window.GBApi.releaseFile(closedFile).catch(function () { }); } catch (eRel) { }
    }
  }
  function bindTabs() {
    var box = document.getElementById('fileTabs');
    if (!box) return;
    box.addEventListener('click', function (e) {
      var x = e.target.closest('.ft-x');
      if (x) { e.stopPropagation(); closeDoc(+x.getAttribute('data-x')); return; }
      var t = e.target.closest('.ftab');
      if (t) { switchDoc(+t.getAttribute('data-i')); return; }
      if (e.target.closest('#ftabAdd')) fileOpen();
    });
    box.addEventListener('auxclick', function (e) {
      if (e.button !== 1) return;
      var t = e.target.closest('.ftab');
      if (!t) return;
      e.preventDefault();
      closeDoc(+t.getAttribute('data-i'));
    });
    renderTabs();
  }

  function bindDesktopPath(p) {
    S.file = p || '';
    markActiveDirty();
    try { localStorage.setItem('gbrpt_last', p || ''); } catch (e) { }
    updateTitle();
  }

  function fileNew() {
    flush(); stashDoc();
    var st = { project: {}, c: {}, tech: {}, file: '' };
    DOCS.push(newDocEntry(st, '', '#/', 0));
    ACTIVE = DOCS.length - 1;
    S = st;
    try { localStorage.removeItem('gbrpt_last'); } catch (e) { }
    markSaved();
    flush();
    gotoHash('#/');
    updateTitle(); refreshSaveTag();
    toast('已新建空白报告');
  }

  function fileOpen() {
    if (window.GBApi && window.GBApi.openProject) {
      window.GBApi.openProject().then(function (r) {
        if (!r || !r.ok) { if (r && r.error) toast('打开失败：' + r.error); return; }
        try { openInto(r.content, r.path || ''); }
        catch (e) { toast('打开失败：' + String(e.message || e)); }
      });
      return;
    }
    document.getElementById('fileImport').click();
  }

  function fileSave(as) {
    var myDoc = DOCS[ACTIVE] || null;
    var freezeKey = myDoc && myDoc.id ? myDoc.id : '_active';
    var freezeNow = Date.now();
    if (saveGuard[freezeKey] && freezeNow < saveGuard[freezeKey]) return;   /* 同一份文档的重复触发去重 */
    saveGuard[freezeKey] = freezeNow + 700;
    var openPaths = [];
    DOCS.forEach(function (d) {
      if (d !== myDoc && d.S && d.S.file) openPaths.push(d.S.file);
    });
    var content = serialize();
    /* 保存的是此刻的内容；对话框/写盘期间用户可能继续编辑，
       完成后只能把“已保存基准”记成这次写盘时的签名，不能拿当前最新状态去 markSaved() */
    var sigAtSave = myDoc ? dataSigOf(myDoc.S) : dataSig();
    if (window.GBApi && window.GBApi.saveProject) {
      var p = (as || !S.file) ? null : S.file;
      window.GBApi.saveProject({ path: p, content: content, openPaths: openPaths }).then(function (r) {
        if (r && r.conflict) {
          toast(r.error || '该文件已在另一个标签打开，请换一个文件名或先关闭那个标签');
          return;
        }
        if (r && r.ok) {
          /* 再兜一层：即使写盘端没拦截，也不能让两个标签绑定同一个文件路径 */
          var hitD = -1;
          for (var di = 0; di < DOCS.length; di++) {
            var dd = DOCS[di];
            if (dd !== myDoc && dd.S && dd.S.file &&
              normFilePathKey(dd.S.file) === normFilePathKey(r.path)) { hitD = di; break; }
          }
          if (hitD >= 0) {
            toast('该文件已在另一个标签打开：' + baseName(r.path) + '，请换一个文件名或先关闭那个标签');
            return;
          }
          if ((DOCS[ACTIVE] || null) !== myDoc) {
            if (myDoc && DOCS.indexOf(myDoc) >= 0) {
              myDoc.S.file = r.path || '';
              myDoc.sig = sigAtSave;
              myDoc._bodyDirty = true;
              /* 保存期间该标签可能又发生 A1→A2 修改：不能用 sigAtSave 覆盖签名缓存，
                 否则切回该标签时 dataSig() 会拿缓存的 A1 误判为“已保存” */
              myDoc._curSig = null; myDoc._sigDirty = true;
              persistDocs();
              renderTabs();
              toast('已保存到：' + r.path + '（原标签状态已更新）');
            } else {
              toast('已保存到：' + r.path);
            }
            return;
          }
          bindDesktopPath(r.path);
          sigSaved = sigAtSave;
          flush(); toast('已保存：' + r.path);
        }
        else if (r && r.error) toast('保存失败：' + r.error);
      }).catch(function (e) {
        toast('保存失败：' + String((e && e.message) || e || '未知错误'));
      });
      return;
    }
    download((S.project.name || '绿色建筑自评估') + '.gbr', content, 'application/json');
    markSaved(); flush();
    toast('已保存到浏览器下载目录');
  }

  /* 启动绑定 */
  document.getElementById('btnNew').addEventListener('click', fileNew);
  document.getElementById('btnOpen').addEventListener('click', fileOpen);
  document.getElementById('btnSave').addEventListener('click', function () { fileSave(false); });
  (function bindExportMenu() {
    var btn = document.getElementById('btnReport');
    var menu = document.getElementById('exportMenu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setExportMenu(menu.hidden);
    });
    menu.addEventListener('click', function (e) {
      var item = e.target.closest && e.target.closest('[data-export]');
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      var kind = item.getAttribute('data-export');
      setExportMenu(false);
      if (kind === 'self') exportDocx();
      else if (kind === 'shenzhen') exportShenzhen();
      else if (kind === 'review') exportReview();
      else if (kind === 'all') exportAll();
      else if (kind === 'materials') exportMaterialsSummary();
    });
    document.addEventListener('click', function (e) {
      if (!menu.hidden && !(e.target.closest && e.target.closest('.export-wrap'))) setExportMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) setExportMenu(false);
    });
  })();
  document.getElementById('btnCheck').addEventListener('click', openReportCheck);
  /* 导出前检查弹层：点条目跳条文/定位首页字段；有阻断项时隐藏“仍然导出” */
  (function bindExportPrecheckUI() {
    var root = document.getElementById('pre');
    if (!root) return;
    var btnX = document.getElementById('preX');
    var btnBack = document.getElementById('preBack');
    var btnGo = document.getElementById('preGo');
    var btnCopy = document.getElementById('preCopy');
    var btnExport = document.getElementById('preExport');
    function closeIt() { closePrecheck(); }
    if (btnX) btnX.addEventListener('click', closeIt);
    if (btnBack) btnBack.addEventListener('click', closeIt);
    if (btnCopy) btnCopy.addEventListener('click', function () { if (preChk) copyPrecheckList(preChk); });
    if (btnExport) btnExport.addEventListener('click', function () { if (preChk) exportPrecheckDocx(preChk); });
    if (btnGo) btnGo.addEventListener('click', function () {
      var target = preTarget;
      closePrecheck();
      if (target === 'all' && window.GBApi && window.GBApi.exportAll) doExportAll();
      else if (target === 'shenzhen' && window.GBApi && window.GBApi.exportShenzhen) doExportShenzhen();
      else if (target === 'review' && window.GBApi && window.GBApi.exportReview) doExportReview();
      else if (window.GBApi && window.GBApi.exportDocx) doExportDocx();
    });
    root.addEventListener('click', function (e) {
      if (e.target === root) { closeIt(); return; }
      var act = e.target.closest && e.target.closest('[data-pre-action]');
      if (act) {
        e.preventDefault();
        e.stopPropagation();
        var actName = act.getAttribute('data-pre-action');
        if (actName === 'sync-level') {
          if (syncDeclaredLevel()) {
            var nextChk = safeExportPrecheck();
            if (!nextChk) return;
            if (nextChk.items.length || preMode === 'check') showPrecheck(nextChk, preMode);
            else closeIt();
          }
        }
        return;
      }
      var item = e.target.closest && e.target.closest('[data-pre-id],[data-pre-focus]');
      if (!item) return;
      var pid = item.getAttribute('data-pre-id');
      var focus = item.getAttribute('data-pre-focus');
      var anchor = item.getAttribute('data-pre-anchor') || '';
      closeIt();
      if (pid && BY[pid]) {
        go('#/c/' + BY[pid].ch + '/' + pid);
        if (anchor) locatePrecheckAnchor(anchor);
        return;
      }
      go('#/');
      function focusField(key) {
        var el = document.querySelector('#view [data-p="' + key + '"]');
        if (!el) el = document.querySelector('#view [data-mf-k="' + key + '"]');
        if (!el && key.indexOf('sz:') === 0) el = document.querySelector('#view [data-sz="' + key.slice(3) + '"]');
        if (!el) return;
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e2) { }
        try { el.focus(); } catch (e3) { }
      }
      if (focus) setTimeout(function () { focusField(focus); }, 80);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault();
        e.stopPropagation();
        closeIt();
      }
    }, true);
  })();

  /* 全部一起导出：应用内导出位置弹层（目录浏览 + 已有 docx + 覆盖/改名选择） */
  (function bindExportPickerUI() {
    var root = document.getElementById('expPick');
    if (!root) return;
    var pathEl = document.getElementById('expPath');
    var newRow = document.getElementById('expNewRow');
    var newName = document.getElementById('expNewName');
    function closeIt() { if (expPick.busy) return; expClosePicker(); }
    function goPath(p) { if (expPick.busy) return; expLoadDir(String(p || '').trim()); }
    function createFolder() {
      var nm = String(newName && newName.value || '').trim();
      if (!nm) { if (newName) newName.focus(); return; }
      if (!(window.GBApi && window.GBApi.exportMkdir)) return;
      window.GBApi.exportMkdir({ dir: expPick.dir, name: nm }).then(function (r) {
        if (!r || !r.ok) { toast('新建文件夹失败：' + ((r && r.error) || '未知错误')); return; }
        if (newRow) newRow.hidden = true;
        if (newName) newName.value = '';
        expLoadDir(r.path || expPick.dir);
      }).catch(function (e) { toast('新建文件夹失败：' + ((e && e.message) || e)); });
    }
    var bx = document.getElementById('expX');
    var bc = document.getElementById('expCancel');
    var bok = document.getElementById('expOk');
    var bup = document.getElementById('expUp');
    var bgo = document.getElementById('expGo');
    var bnew = document.getElementById('expNew');
    var bnewOk = document.getElementById('expNewOk');
    var bnewCancel = document.getElementById('expNewCancel');
    if (bx) bx.addEventListener('click', closeIt);
    if (bc) bc.addEventListener('click', closeIt);
    if (bok) bok.addEventListener('click', expConfirmExport);
    if (bup) bup.addEventListener('click', function () { if (expPick.parent) goPath(expPick.parent); });
    if (bgo) bgo.addEventListener('click', function () { goPath(pathEl && pathEl.value); });
    if (pathEl) pathEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); goPath(pathEl.value); }
    });
    if (bnew) bnew.addEventListener('click', function () {
      if (expPick.busy) return;
      if (!newRow) return;
      newRow.hidden = false;
      if (newName) { newName.value = ''; try { newName.focus(); } catch (e) { } }
    });
    if (bnewCancel) bnewCancel.addEventListener('click', function () { if (newRow) newRow.hidden = true; });
    if (bnewOk) bnewOk.addEventListener('click', createFolder);
    if (newName) newName.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); createFolder(); }
      else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (newRow) newRow.hidden = true;
      }
    });
    root.addEventListener('click', function (e) {
      if (e.target === root) { closeIt(); return; }
      var pl = e.target.closest && e.target.closest('[data-exp-place]');
      if (pl) { goPath(pl.getAttribute('data-exp-place')); return; }
      var dr = e.target.closest && e.target.closest('[data-exp-dir]');
      if (dr) { goPath(dr.getAttribute('data-exp-dir')); return; }
    });
    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.name === 'expMode') {
        expPick.conflictMode = t.value === 'rename' ? 'rename' : 'overwrite';
        expRenderTarget();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || root.hidden) return;
      if (newRow && !newRow.hidden) {
        e.preventDefault(); e.stopPropagation();
        newRow.hidden = true;
        return;
      }
      e.preventDefault(); e.stopPropagation();
      closeIt();
    }, true);
  })();

  /* 导出完成弹层：打开文件夹 / 逐份打开文档 / 关闭 */
  (function bindExportDoneUI() {
    var root = document.getElementById('expDone');
    if (!root) return;
    var body = document.getElementById('expDoneBody');
    var bx = document.getElementById('expDoneX');
    var bc = document.getElementById('expDoneClose');
    var bd = document.getElementById('expDoneDir');
    if (bx) bx.addEventListener('click', closeExportDone);
    if (bc) bc.addEventListener('click', closeExportDone);
    if (bd) bd.addEventListener('click', openExportedDir);
    if (body) body.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-exp-open]');
      if (!btn) return;
      e.preventDefault();
      openExportedFile(btn.getAttribute('data-exp-open'));
    });
    root.addEventListener('click', function (e) { if (e.target === root) closeExportDone(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault(); e.stopPropagation();
        closeExportDone();
      }
    }, true);
  })();

  /* 导入历史报告预览弹层 */
  (function bindImportPreviewUI() {
    var root = document.getElementById('impPreview');
    if (!root) return;
    function closeIt() { PENDING_IMPORT = null; root.hidden = true; }
    function runAction(newTab) {
      var pj = PENDING_IMPORT;
      if (!pj) { closeIt(); return; }
      closeIt();
      if (newTab) importIntoNewTab(pj.data, pj.full, pj.path);
      else {
        applyImported(pj.data, pj.full, { silent: true });
        if (pj.full) toast('已按历史报告覆盖当前项目，请核对内容');
        else toast('PDF 文字内容已合并，请人工核对控制项与勾选');
      }
    }
    var x = document.getElementById('ipvX');
    var cancel = document.getElementById('ipvCancel');
    var btnNew = document.getElementById('ipvNew');
    var btnOk = document.getElementById('ipvOk');
    if (x) x.addEventListener('click', closeIt);
    if (cancel) cancel.addEventListener('click', closeIt);
    if (btnNew) btnNew.addEventListener('click', function () { runAction(true); });
    if (btnOk) btnOk.addEventListener('click', function () { runAction(false); });
    root.addEventListener('click', function (e) { if (e.target === root) closeIt(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault();
        e.stopPropagation();
        closeIt();
      }
    }, true);
  })();

  /* 识别覆盖确认弹层：只填空格 / 覆盖导入 / 取消 */
  (function bindImpConflictUI() {
    var root = document.getElementById('impConflict');
    if (!root) return;
    function cancelIt() { if (!root.hidden) closeImpConflict('cancel'); }
    var x = document.getElementById('cfX');
    var c = document.getElementById('cfCancel');
    var keep = document.getElementById('cfKeep');
    var over = document.getElementById('cfOverwrite');
    if (x) x.addEventListener('click', cancelIt);
    if (c) c.addEventListener('click', cancelIt);
    if (keep) keep.addEventListener('click', function () { closeImpConflict('keep'); });
    if (over) over.addEventListener('click', function () { closeImpConflict('overwrite'); });
    root.addEventListener('click', function (e) { if (e.target === root) cancelIt(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault();
        e.stopPropagation();
        cancelIt();
      }
    }, true);
  })();

  document.getElementById('fileImport').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try { openInto(rd.result, '', f.name); }
      catch (err) { toast(String(err.message || err)); }
    };
    rd.readAsText(f); e.target.value = '';
  });

  /* 开启键绑定（拖入 .gbr / 从命令行或新窗口带文件启动） */
  function openReportText(text, filePath, fileName) {
    var oldFile = (S && S.file) || '';
    if (!applyFile(text)) return;          /* 解析失败：保持当前内容不变 */
    S.__name = fileName || '';
    var v = S.__view; delete S.__view;
    bindDesktopPath(filePath || '');
    markSaved();
    flush();
    refreshSaveTag();
    restoreDocView(v);                     /* 回到这份文件保存时那一页 */
    var nm = filePath ? String(filePath).split(/[\\/]/).pop() : (fileName || '报告');
    toast('已打开：' + nm);
    if (oldFile && oldFile !== (filePath || '') && window.GBApi && window.GBApi.releaseFile) {
      var stillUsed = DOCS.some(function (d) { return d && d.S && d.S !== S && d.S.file === oldFile; });
      if (!stillUsed) { try { window.GBApi.releaseFile(oldFile).catch(function () { }); } catch (eRel) { } }
    }
  }
  function openReportPath(p, done) {
    if (!(window.GBApi && window.GBApi.readTextFile)) {
      toast('桌面版才支持直接打开文件');
      if (done) done(false);
      return;
    }
    window.GBApi.readTextFile(p).then(function (r) {
      if (!r || !r.ok) {
        toast('打开失败：' + ((r && r.error) || '读取不到文件'));
        if (done) done(false);
        return;
      }
      try { openInto(r.content, r.path || p); if (done) done(true); }
      catch (e) { toast('打开失败：' + String(e.message || e)); if (done) done(false); }
    }).catch(function () { if (done) done(false); });
  }

  /* 判断项目字段是否真的填过：数据体检会补 project.sz/rv = {} 这样的空容器，
     空对象/空数组不能当成“用户填过内容”，否则打开存档会把空白标签误当成已被占用 */
  function blankFieldVal(v) {
    if (v === '' || v == null) return true;
    if (Array.isArray(v)) return !v.some(function (x) { return !blankFieldVal(x); });
    if (typeof v === 'object') return !Object.keys(v).some(function (k) { return !blankFieldVal(v[k]); });
    return false;
  }
  /* ================= 打开文件：决定放哪个窗口 ================= */
  function stateTouched(st) {
    if (!st || typeof st !== 'object') return false;
    if (st.file) return true;
    var p = st.project || {};
    for (var k in p) {
      if (k === 'type') continue;      /* 首页会自动补默认建筑类型，空标签不算用户填过 */
      if (!blankFieldVal(p[k])) return true;
    }
    if (evHasInput(st.tech) || evHasInput(st.scene)) return true;
    var cm = st.c || {};
    for (var cid in cm) {
      var cst = cm[cid];
      if (!cst || typeof cst !== 'object') continue;
      if (cst.q !== '' && cst.q != null) return true;
      if (cst.v === 'y' || cst.v === 'n') return true;
      if (Array.isArray(cst.s) && cst.s.some(function (v) { return v !== '' && v != null; })) return true;
      if (evHasInput(cst.ev) || evHasInput(cst.att) || evHasInput(cst.mt)) return true;
    }
    return false;
  }
  function docTouched() {
    if (S.file) return true;
    if (hasUnsaved()) return true;
    return stateTouched(S);
  }

  (function bindDropOpen() {
    var mask = document.getElementById('dropMask');
    var depth = 0;
    function hasFiles(e) {
      return !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') > -1);
    }
    function isReport(f) { return /\.(gbr|json)$/i.test((f && f.name) || ''); }
    /* 识别面板已打开或拖向评价要点识别区时，让位给识别逻辑，避免把 .dwg/.dxf/.txt 误拦截 */
    function inImpTarget(e) {
      var impEl = document.getElementById('imp');
      if (impEl && !impEl.hidden) return true;
      var t = e.target;
      if (t && t.closest && (t.closest('#imp') || t.closest('#impDrop') || t.closest('.imp-drop') || t.closest('[data-imp-drop]'))) return true;
      if (CUR.page === 'clause' && IMP_RULES && IMP_RULES[CUR.id] && t && t.closest && t.closest('.card')) return true;
      return false;
    }
    function looksReport(e) {
      if (!hasFiles(e) || inImpTarget(e)) return false;
      var it = e.dataTransfer.items && e.dataTransfer.items[0];
      var t = it ? String(it.type || '') : '';
      return !t || /json/i.test(t);
    }
    function hideMask() { depth = 0; if (mask) mask.hidden = true; }

    document.addEventListener('dragenter', function (e) {
      if (!looksReport(e)) return;
      /* 抢在“评价要点识别”的拖拽处理之前接管，否则它会把 dropEffect 设成 none，系统直接取消这次拖放 */
      e.preventDefault(); e.stopPropagation();
      depth++;
      if (mask) mask.hidden = false;
    }, true);
    document.addEventListener('dragover', function (e) {
      if (!looksReport(e)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    }, true);
    document.addEventListener('dragleave', function (e) {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth && mask) mask.hidden = true;
    });

    /* 捕获阶段先判：是报告文件就直接打开，不再交给“评价要点识别” */
    document.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      hideMask();
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!isReport(f)) return;
      e.preventDefault(); e.stopPropagation();

      var p = '';
      try { p = (window.GBApi && window.GBApi.pathOf) ? (window.GBApi.pathOf(f) || '') : (f.path || ''); } catch (err) { p = ''; }
      /* 拖入即打开：当前标签是空白就放进来，已有内容就新开一个标签，两份同时开着 */
      function accept(text) {
        try { openInto(text, p, f.name); }
        catch (err) { toast('打开失败：' + String(err.message || err)); }
      }
      if (p && window.GBApi && window.GBApi.readTextFile) {
        window.GBApi.readTextFile(p).then(function (r) {
          if (r && r.ok) accept(r.content);
          else toast('打开失败：' + ((r && r.error) || '读取不到文件'));
        }).catch(function () { toast('打开失败：读取不到文件'); });
        return;
      }
      var rd = new FileReader();
      rd.onload = function () { accept(rd.result); };
      rd.onerror = function () { toast('读取文件失败'); };
      rd.readAsText(f);
    }, true);

    /* 拖拽离开窗口/取消时兜底收起提示 */
    window.addEventListener('blur', hideMask);
  })();

  /* ================= 顶栏标签：同一窗口切换多份报告 ================= */
  function pushWinLabel() {
    if (!(window.GBApi && window.GBApi.winLabel)) return;
    var nm = (S.project && S.project.name) ? String(S.project.name).trim() : '';
    var file = S.file ? String(S.file).split(/[\\/]/).pop() : '';
    window.GBApi.winLabel({ label: nm || file || '未命名报告', file: S.file || '' });
  }

  /* 启动绑定：Ctrl+S 保存、Ctrl+Shift+S 另存为、Ctrl+O 再开一份、Ctrl+W 关标签（只剩一个时走关窗确认） */
  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var k = String(e.key || '').toLowerCase();
    if (k === 's') { e.preventDefault(); e.stopPropagation(); fileSave(e.shiftKey); }
    else if (k === 'o' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); fileOpen(); }
    else if (k === 'w' && !e.shiftKey) {
      e.preventDefault(); e.stopPropagation();
      if (DOCS.length > 1) closeDoc(ACTIVE);
      else if (window.GBApi && window.GBApi.requestCloseWindow) window.GBApi.requestCloseWindow();
      else window.close();
    }
    /* 桌面版由菜单加速键触发 menu:update；这里补一条，菜单被隐藏或环境没有菜单时 Ctrl+U 也能打开更新面板 */
    else if (k === 'u' && !e.shiftKey && window.__openUpdate) { e.preventDefault(); e.stopPropagation(); window.__openUpdate('check'); }
  }, true);

  /* ================= 使用说明 / 免责声明 / 自动备份恢复 ================= */
  var HELP_SEEN_KEY = 'gbrpt_help_seen_v1';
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
        list.innerHTML = '<div class="help-empty">读取备份列表失败：' + esc((r && r.error) || '未知错误') + '</div>';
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
      list.innerHTML = latest.map(function (it) {
        return '<div class="hbak"><div class="hbak-main">' +
          '<div class="hbak-name" title="' + esc(it.origPath || it.origName || '') + '">' + esc(it.origName || '报告.gbr') + '</div>' +
          '<div class="hbak-meta">最近备份于 ' + esc(helpFmtTime(it.ts)) + ' · ' + esc(helpFmtSize(it.size)) + '</div>' +
          '</div><button class="btn sm ghost" data-bak-dir="' + esc(it.id) + '">打开文件夹</button>' +
          '<button class="btn sm ghost" data-bak="' + esc(it.id) + '">恢复为副本</button></div>';
      }).join('');
    }).catch(function (e) {
      if (tip) tip.textContent = '读取失败';
      list.innerHTML = '<div class="help-empty">读取备份列表失败：' + esc(String((e && e.message) || e)) + '</div>';
    });
  }
  /* ================= 导出模板管理 ================= */
  var tplState = { kind: 'ai', data: null, loading: false, busy: false, busyId: '', error: '' };
  function tplAiConfigured(cfg) {
    try {
      var c = cfg || aiCfgLoad();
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
          (ai.model ? ' · ' + esc(ai.model) : '') + '</span>';
      }
      return '<br><span class="tpl-ai-ok">模型补漏：新增字段 ' + (ai.fields || 0) + ' 个、条文表 ' + (ai.tables || 0) + ' 张' +
        (ai.model ? ' · ' + esc(ai.model) : '') + '</span>';
    }
    if (ai.status === 'error') {
      return '<br><span class="warn">模型补漏失败：' + esc(ai.error || '未知错误') + '</span>';
    }
    return '<br><span class="tpl-ai-off">模型补漏：未调用（' + esc(ai.reason || '未配置模型') + '）</span>';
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
      return esc(k.label || short[k.key] || k.key) + '：' + (k.activeId === 'builtin' ? '内置模板' : esc(k.activeName || '自定义模板'));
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
    if (kind === 'ai') aiOpenPane();
    renderTemplateManager();
  }
  function openTemplateManager(kind) {
    var root = document.getElementById('tplMg');
    if (!root) return;
    if (!(window.GBApi && window.GBApi.templates)) { toast('识别与模板需在桌面版中使用'); return; }
    if (kind && (kind === 'self' || kind === 'shenzhen' || kind === 'review' || kind === 'ai')) tplState.kind = kind;
    root.hidden = false;
    if (tplState.kind === 'ai') aiOpenPane();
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
      body.innerHTML = '<div class="tpl-empty">读取模板列表失败：' + esc(tplState.error) +
        ' <button class="btn sm ghost" type="button" data-tpl-act="reload">重试</button></div>';
      return;
    }
    var kd = tplKindData(tplState.kind);
    if (!kd) { body.innerHTML = '<div class="tpl-empty">没有模板信息</div>'; return; }
    var list = kd.templates || [];
    var active = list.filter(function (x) { return x.active; })[0] || list[0] || { id: 'builtin', name: '内置模板', builtin: true };
    var html = '';
    html += '<div class="tpl-cur"><div class="tpl-cur-main"><b>当前导出模板：' + esc(active.name || '内置模板') + '</b>' +
      '<small>' + (active.builtin ? '使用软件内置模板和原有专用导出引擎，版式保持原样。' :
        ('自定义模板 · ' + (active.createdAt ? '上传于 ' + esc(tplFmtTime(active.createdAt)) : '已上传') +
          (active.size ? ' · ' + esc(tplFmtSize(active.size)) : '') + '。导出时按自动识别结果填表，固定文字和格式保持模板原样。')) +
      '</small></div>' +
      (active.builtin ? '' : '<button class="btn sm ghost" type="button" data-tpl-act="use-builtin">恢复内置</button>') +
      '</div>';
    var aiCfgNow = null;
    try { aiCfgNow = aiCfgLoad(); } catch (e0) { aiCfgNow = null; }
    var aiReadyNow = tplAiConfigured(aiCfgNow);
    var aiUseNow = tplAiUseLoad();
    html += '<div class="tpl-upload-box">' +
      '<div class="tpl-upload-row">' +
      '<button class="btn sm primary" type="button" data-tpl-act="upload"' + (tplState.busy ? ' disabled' : '') + '>' +
      (tplState.busy ? '正在识别模板…' : '上传新模板（.docx）') + '</button>' +
      '<span class="tpl-upload-tip">' + esc(kd.label) + '单独使用自己的模板；上传后自动扫描表单字段、条文表和占位符并设为当前使用。</span>' +
      '</div>' +
      '<div class="tpl-ai-toggle">' +
      '<label class="tpl-ai-switch"><input type="checkbox" id="tplAiUse"' +
      (aiReadyNow && aiUseNow ? ' checked' : '') + (aiReadyNow ? '' : ' disabled') + '>' +
      '<span>上传模板时使用大模型补漏</span></label>' +
      (aiReadyNow
        ? '<span class="tpl-ai-cur">当前模型：' + esc((aiCfgNow && aiCfgNow.model) || '') + '</span>'
        : '<span class="tpl-ai-cur off">未配置模型</span><button class="btn sm ghost" type="button" data-tpl-act="open-ai">去配置</button>') +
      '</div>' +
      '<div class="tpl-ai-hint" id="tplAiHint"' + (aiReadyNow && aiUseNow ? '' : ' hidden') + '>' +
      '开启后，上传模板会把模板的<b>段落文字和表格结构</b>发送给当前模型做补漏；<b>不发送模板原文件和图片</b>。关闭时只使用本地规则；卡片上的“模型补漏”按钮仍需手动点击才会调用。' +
      '</div></div>';
    if (tplState.error) html += '<div class="tpl-empty">' + esc(tplState.error) + '</div>';
    html += '<div class="tpl-list">';
    list.forEach(function (t) {
      var isCur = t.id === active.id;
      var a = t.analysis || {}, s = a.summary || {};
      html += '<div class="tpl-card' + (isCur ? ' on' : '') + '" data-tpl-id="' + esc(t.id) + '">';
      html += '<div class="tpl-card-hd"><b>' + esc(t.name || '模板') + '</b>' +
        (t.builtin ? '<span class="tpl-badge builtin">内置</span>' : '') +
        (isCur ? '<span class="tpl-badge cur">当前使用</span>' : '') + '</div>';
      if (t.builtin) {
        html += '<div class="tpl-card-meta">软件自带的原版报告模板，继续使用现有专用引擎填充，已通过全量回归。</div>';
      } else {
        var meta = [];
        if (t.createdAt) meta.push('上传 ' + tplFmtTime(t.createdAt));
        if (t.size) meta.push(tplFmtSize(t.size));
        if (t.originalName && t.originalName !== t.name + '.docx') meta.push('原文件：' + t.originalName);
        html += '<div class="tpl-card-meta">' + esc(meta.join(' · ')) + '</div>';
        var sumLine = '<b>识别结果：</b>占位符 ' + (s.placeholders || 0) + ' 个（支持 ' + (s.supportedPlaceholders || 0) + '）' +
          ' · 常见字段 ' + (s.fields || 0) + ' 项 · 条文表 ' + (s.clauseTables || 0) + ' 张' +
          ((s.clauseRows || 0) ? '（' + s.clauseRows + ' 行）' : '');
        html += '<div class="tpl-analysis">' + sumLine + tplAiLine(t);
        if (a.unsupported && a.unsupported.length) {
          html += '<br><span class="warn">模板结构：含' + a.unsupported.map(esc).join('、') + '，暂不能安全填充，导出前会拦截。</span>';
        }
        if (!a.usable && !(t.ai && t.ai.status === 'ok' && ((t.ai.fields || 0) + (t.ai.tables || 0) > 0))) {
          html += '<br><span class="warn">未识别到可自动填写的位置。可在模板里加入 {{项目名称}} 等占位符，或使用带「条文号 / 得分 / 结论」表头的条文表格，再重新上传。</span>';
        } else {
          if (a.placeholders && a.placeholders.length) {
            html += '<br>占位符：' + a.placeholders.map(function (p) {
              return '<code>' + esc('{{' + p.token + '}}') + '</code>' + (p.supported ? '' : ' <span class="warn">未支持</span>');
            }).join(' ');
          }
          if (a.fields && a.fields.length) {
            html += '<br>识别字段：' + a.fields.slice(0, 12).map(function (f) { return esc(f.label); }).join('、') +
              (a.fields.length > 12 ? ' 等' : '');
          }
        }
        html += '</div>';
      }
      html += '<div class="tpl-card-acts">';
      if (!isCur) html += '<button class="btn sm primary" type="button" data-tpl-act="activate" data-id="' + esc(t.id) + '"' + (tplState.busy ? ' disabled' : '') + '>设为当前</button>';
      if (!t.builtin) {
        var aiOk = !!(t.ai && t.ai.status === 'ok');
        html += '<button class="btn sm ghost" type="button" data-tpl-act="remap" data-id="' + esc(t.id) + '" title="调用模型补充识别模板填写位置（发送段落文字和表格结构，不发送原文件）"' + (tplState.busy ? ' disabled' : '') + '>' +
          (tplState.busy && tplState.busyId === t.id ? '正在补漏…' : (aiOk ? '重新补漏' : '模型补漏')) + '</button>';
        html += '<button class="btn sm ghost" type="button" data-tpl-act="remove" data-id="' + esc(t.id) + '"' + (tplState.busy ? ' disabled' : '') + '>删除</button>';
      }
      html += '</div></div>';
    });
    html += '</div>';
    var help = (tplState.data && tplState.data.help) || {};
    html += '<div class="tpl-help"><h5>新模板支持填写的位置</h5>';
    if (help.placeholders && help.placeholders.length) {
      html += '<div>占位符写法（模板任意段落或单元格里写均可）：</div><ul>' + help.placeholders.map(function (p) {
        return '<li><code>' + esc(p.token) + '</code> ' + esc(p.desc || '') + '</li>';
      }).join('') + '</ul>';
    }
    if (help.autoRules && help.autoRules.length) {
      html += '<ul>' + help.autoRules.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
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
      try { upCfg = aiCfgLoad(); } catch (e1) { upCfg = null; }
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
              toast((r.existed ? '模板已存在，已设为当前使用：' : '模板已上传并设为当前使用：') + (t.name || '') +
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
      try { mapCfg = aiCfgLoad(); } catch (e2) { mapCfg = null; }
      if (!tplAiConfigured(mapCfg)) {
        toast('请先在「智能识别」中配置模型并保存，再点“模型补漏”');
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
          toast(msg);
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
        toast('模型补漏完成：新增字段 ' + (ai.fields || 0) + ' 个、条文表 ' + (ai.tables || 0) + ' 张');
        loadTplList();
      }).catch(function (e) {
        tplState.busy = false; tplState.busyId = '';
        tplState.error = '模型补漏失败：' + tplErrMsg(e); renderTemplateManager();
        toast(tplState.error);
      });
      return;
    }
    if (act === 'use-builtin') {
      api.setActive(kind, 'builtin').then(function (r) {
        if (!r || !r.ok) { toast('操作失败：' + ((r && r.error) || '未知错误')); return; }
        toast('已恢复使用内置模板');
        loadTplList();
      }).catch(function (e) { toast('操作失败：' + tplErrMsg(e)); });
      return;
    }
    if (act === 'activate') {
      api.setActive(kind, id).then(function (r) {
        if (!r || !r.ok) { toast('设置失败：' + ((r && r.error) || '未知错误')); return; }
        toast('已设为当前导出模板：' + ((r.active && r.active.name) || ''));
        loadTplList();
      }).catch(function (e) { toast('设置失败：' + tplErrMsg(e)); });
      return;
    }
    if (act === 'remove') {
      if (!confirm('删除这个自定义模板？删除后不可恢复，内置模板不受影响。')) return;
      api.remove(kind, id).then(function (r) {
        if (!r || !r.ok) { toast('删除失败：' + ((r && r.error) || '未知错误')); return; }
        toast(r.activeReset ? '模板已删除，已回退使用内置模板' : '模板已删除');
        loadTplList();
      }).catch(function (e) { toast('删除失败：' + tplErrMsg(e)); });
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
      var dirBtn = e.target.closest && e.target.closest('[data-bak-dir]');
      if (dirBtn) {
        if (!(window.GBApi && window.GBApi.openBackupDir)) { toast('打开文件夹需在桌面版中使用'); return; }
        window.GBApi.openBackupDir(dirBtn.getAttribute('data-bak-dir')).then(function (r) {
          if (!r || !r.ok) toast('打开文件夹失败：' + ((r && r.error) || '未知错误'));
        }).catch(function (err) {
          toast('打开文件夹失败：' + String((err && err.message) || err));
        });
        return;
      }
      var btn = e.target.closest && e.target.closest('[data-bak]');
      if (!btn || btn.disabled) return;
      if (!(window.GBApi && window.GBApi.restoreBackup)) { toast('恢复备份需在桌面版中使用'); return; }
      var id = btn.getAttribute('data-bak');
      var openPaths = [];
      DOCS.forEach(function (d) { if (d && d.S && d.S.file) openPaths.push(d.S.file); });
      btn.disabled = true;
      var oldTxt = btn.textContent;
      btn.textContent = '恢复中…';
      window.GBApi.restoreBackup({ id: id, openPaths: openPaths }).then(function (r) {
        if (!r || !r.ok) {
          btn.disabled = false; btn.textContent = oldTxt;
          if (r && r.canceled) return;
          toast('恢复备份失败：' + ((r && r.error) || '未知错误'));
          return;
        }
        closeHelp();
        try { openInto(r.content, r.path || '', baseName(r.path || '') || ''); }
        catch (err) { toast('恢复的副本已保存到 ' + (r.path || '') + '，但打开失败：' + String((err && err.message) || err)); }
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = oldTxt;
        toast('恢复备份失败：' + String((err && err.message) || err));
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) { e.preventDefault(); closeHelp(); }
    });
  })();
  if (GB_TEST_HOOKS && window.__gbTest) {
    window.__gbTest.openHelp = openHelp;
    window.__gbTest.closeHelp = closeHelp;
    window.__gbTest.loadHelpBackups = loadHelpBackups;
    window.__gbTest.openTemplateManager = openTemplateManager;
    window.__gbTest.closeTemplateManager = closeTemplateManager;
    window.__gbTest.tplState = tplState;
    window.__gbTest.selfSemantic = selfSemanticData;
    window.__gbTest.szSemantic = function () { var d = szBuildShenzhenData(); return szSemanticData(d); };
    window.__gbTest.rvSemantic = rvSemanticData;
    window.__gbTest.theme = themeRead;
    window.__gbTest.toggleTheme = themeToggle;
  }

  if (window.GBApi && window.GBApi.onMenu) {
    window.GBApi.onMenu(function (k) {
      if (k === 'new') fileNew();
      else if (k === 'open') fileOpen();
      else if (k === 'save') fileSave(false);
      else if (k === 'saveAs') fileSave(true);
      else if (k === 'importReport') importReport();
      else if (k === 'report') setExportMenu(true);
      else if (k === 'help') openHelp();
      else if (k === 'update' && window.__openUpdate) window.__openUpdate();
    });
  }

  try {
    var last = localStorage.getItem('gbrpt_last');
    /* 标签恢复过就不再按旧路径覆盖，避免把 A 的文件名扣到 B 上 */
    var hasDocs = false, hasLegacy = false;
    try { hasDocs = !!localStorage.getItem(KEY_DOCS); } catch (e2) { }
    /* 只给旧版单文档存档补路径；临时空白窗口（?fresh=1）和已升级到 v2 存档的窗口都不能继承上次路径 */
    try { hasLegacy = !FRESH && !!localStorage.getItem(KEY); } catch (e3) { }
    if (last && !FRESH && !hasDocs && !S.file && hasLegacy) S.file = last;
  } catch (e) { }
  updateTitle();

  /* ================= 搜索：事件绑定 ================= */
  (function bindSearch() {
    var el = document.getElementById('srch');
    if (!el) return;
    var inp = document.getElementById('srchInput');
    var list = document.getElementById('srchList');
    var bOpen = document.getElementById('btnSearch');
    if (bOpen) bOpen.addEventListener('click', openSearch);
    document.getElementById('srchClose').addEventListener('click', closeSearch);
    el.addEventListener('mousedown', function (e) { if (e.target === el) closeSearch(); });
    var t = null;
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(runSearch, 90); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); openHit(SR_ACTIVE < 0 ? 0 : SR_ACTIVE); }
      else if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
    });
    list.addEventListener('click', function (e) {
      var a = e.target.closest('.sr-i');
      if (a) openHit(+a.getAttribute('data-i'));
    });
    list.addEventListener('mousemove', function (e) {
      var a = e.target.closest('.sr-i');
      if (!a) return;
      var i = +a.getAttribute('data-i');
      if (i === SR_ACTIVE) return;
      SR_ACTIVE = i;
      [].slice.call(list.querySelectorAll('.sr-i')).forEach(function (x, k) { x.classList.toggle('on', k === i); });
    });
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'f') { e.preventDefault(); openSearch(); }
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

  /* ================= boot ================= */
  bindImp();
  bindStickyHeader();
  /* ================= 退出确认 + 界面记忆 ================= */
  function uiWhereText() {
    var p = parseHash(), c = BY[p.id];
    if (p.page === 'home') return '总览';
    if (p.page === 'exp') { c = expClause(p.id); return c ? (c.id + ' 条文说明') : '条文说明'; }
    if (p.page === 'clause') {
      var t = c ? String(c.title || '') : '';
      return c ? (c.id + (t ? '　' + t.slice(0, 14) : '')) : '条文';
    }
    if (p.page === 'chapter') return CHMAP[p.code] ? (p.code + ' ' + CHMAP[p.code].name + ' 得分表') : '指标得分表';
    return '总览';
  }

  function bindClosePrompt() {
    var mask = document.getElementById('cls');
    if (!mask || !(window.GBApi && window.GBApi.closeApp)) return;
    var btnSave = document.getElementById('clsSave');
    var btnNo = document.getElementById('clsNo');
    var btnCancel = document.getElementById('clsCancel');
    var where = document.getElementById('clsWhere');
    var title = document.getElementById('clsTitle');
    var desc = document.getElementById('clsDesc');
    var isPrimary = true;

    function snapshot() {
      return {
        hash: location.hash || '#/',
        scroll: Math.round(window.scrollY || window.pageYOffset || 0),
        file: S.file || ''
      };
    }
    function busy(on) {
      [btnSave, btnNo, btnCancel].forEach(function (b) { if (b) b.disabled = !!on; });
    }
    /* 已经没有未保存改动：先把本机存档写稳，再关窗。
       原来 flush() 只发起 IPC 就 destroy 窗口，存档可能被截断。 */
    function closeQuiet() {
      var snap = snapshot();
      /* 无改动关窗也先回执，让主进程的 4 秒强制关窗定时器及时撤掉；再等本机存档落稳后正常关窗 */
      try { if (window.GBApi.ackClose) window.GBApi.ackClose(); } catch (e) { }
      Promise.resolve(flush()).catch(function () { }).then(function () {
        try { window.GBApi.closeApp({ remember: true, state: snap }); } catch (e) { }
      });
    }
    function ask(info) {
      isPrimary = !info || info.primary !== false;
      var dirty = [];
      DOCS.forEach(function (d, i) { if (docDirty(i)) dirty.push(i); });
      if (!dirty.length) { closeQuiet(); return; }
      if (isPrimary) {
        if (title) title.textContent = '关掉前保存这次的改动？';
        if (desc) desc.textContent = dirty.length > 1
          ? ('有 ' + dirty.length + ' 个标签还有没写进文件的改动。「保存并退出」会写入项目文件；「不保存」会丢弃这些改动。')
          : '「保存并退出」会把改动写入项目文件；「不保存」会丢弃这次的改动，恢复到上次保存的内容。';
        if (where) where.textContent = uiWhereText();
      } else {
        if (title) title.textContent = '关掉前保存这份报告？';
        if (desc) desc.textContent = '「保存并退出」会把改动写入项目文件；「不保存」会丢弃还没写进文件的改动：';
        var nm = S.file ? String(S.file).split(/[\\/]/).pop() : '未命名.gbr（还没保存到文件）';
        if (where) { where.textContent = nm; where.title = S.file || ''; }
      }
      mask.hidden = false;
      busy(false);
      try { if (window.GBApi.ackClose) window.GBApi.ackClose(); } catch (e) { }
      setTimeout(function () { try { btnSave.focus(); } catch (e) { } }, 30);
    }
    function finish(payload) {
      busy(true);
      var p = window.GBApi.closeApp(payload);
      if (p && p.catch) p.catch(function () { forgetView = false; busy(false); });
    }
    /* 取消退出：关掉弹层，同时通知主进程清掉关闭等待标记 */
    function stayOpen() {
      mask.hidden = true;
      busy(false);
      try { if (window.GBApi.cancelClose) window.GBApi.cancelClose(); } catch (e) { }
    }

    /* 保存并退出：把所有改过的标签逐个写回 .gbr（没绑定文件的先让用户选存放位置） */
    function saveAllDirty() {
      var idx = 0;
      function next() {
        while (idx < DOCS.length && !docDirty(idx)) idx++;
        if (idx >= DOCS.length) { return Promise.resolve(flush()).catch(function () { }).then(function () { return true; }); }   /* 全部写完再刷一次本机缓存，非活跃标签的进度也落盘 */
        var i = idx, d = DOCS[idx], stt = d.S;
        idx++;
        var p = stt.file || null;
        var view = (i === ACTIVE) ? curView() : { hash: d.hash || '#/', scroll: d.scroll || 0 };
        var openPaths = [];
        DOCS.forEach(function (d0) { if (d0 && d0 !== d && d0.S && d0.S.file) openPaths.push(d0.S.file); });
        return window.GBApi.saveProject({ path: p, content: serializeOf(stt, view), openPaths: openPaths }).then(function (r) {
          if (r && r.ok) {
            stt.file = r.path || stt.file || '';
            d.sig = dataSigOf(stt);
            d.S = stt;
            d._bodyDirty = true;
            d._curSig = d.sig; d._sigDirty = false;
            d.hash = view.hash; d.scroll = view.scroll;
            if (i === ACTIVE) { S = stt; sigSaved = d.sig; flush(); }
            return next();
          }
          if (r && r.error) toast('保存失败：' + r.error);
          return false;                 /* 用户取消选路径，别把窗口直接关掉 */
        }).catch(function () { return false; });
      }
      return next();
    }
    btnSave.addEventListener('click', function () {
      flush();   /* 先刷新本机缓存；真正的落盘由 saveAllDirty 末尾那次 flush 负责，会等到写完才关窗 */
      if (!window.GBApi.saveProject) {
        /* 浏览器里没有 .gbr 保存通道：等本机缓存写完再关 */
        Promise.resolve(flush()).catch(function () { }).then(function () { finish({ save: true, state: snapshot() }); });
        return;
      }
      busy(true);
      saveAllDirty().then(function (ok) {
        /* 新命名保存后 S.file 才有值；快照必须在保存完成后再取，否则记住的是空路径 */
        if (ok) finish({ save: true, state: snapshot() });
        else {
          updateTitle(); renderTabs(); refreshSaveTag();
          stayOpen();
        }
      });
    });
    /* 不保存：真正丢弃未写进 .gbr 的改动。
       已绑定文件的标签从磁盘重新读回上次保存的内容；未保存过的新标签直接移除。
       不能只 flush 当前改动——本机自动存档会把它带回下次启动，用户看到的就是“没保存也还在”。 */
    function flushNow() {
      flush();
      return new Promise(function (resolve) {
        var t0 = Date.now();
        (function tick() {
          if (!AUTO.saving || Date.now() - t0 > 1500) return resolve();
          setTimeout(tick, 20);
        })();
      });
    }
    function discardUnsaved() {
      var drop = [], reads = [];
      DOCS.forEach(function (d, i) {
        if (!docDirty(i)) return;
        var f = d && d.S && d.S.file;
        if (!f) { drop.push(d); return; }
        if (!(window.GBApi && window.GBApi.readTextFile)) return reads.push({ d: d, f: f, err: '桌面版才支持读取项目文件' });
        reads.push({ d: d, f: f });
      });
      var firstErr = '';
      reads.forEach(function (x) { if (x.err && !firstErr) firstErr = x.err; });
      if (firstErr) return Promise.reject(new Error(firstErr));
      return Promise.all(reads.map(function (x) {
        return window.GBApi.readTextFile(x.f).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.error) || '读取原文件失败');
          var st = sanitizeState(parseReport(r.content));
          normScores(st);
          st.file = x.f;
          st.__name = (x.d.S && x.d.S.__name) || '';
          return { d: x.d, S: st };
        });
      })).then(function (loaded) {
        loaded.forEach(function (x) {
          var sg = dataSigOf(x.S);
          x.d.S = x.S;
          x.d.sig = sg;
          x.d._bodyDirty = true; x.d._curSig = sg; x.d._sigDirty = false;
        });
        if (drop.length) {
          var activeDoc = DOCS[ACTIVE];
          DOCS = DOCS.filter(function (d) { return drop.indexOf(d) < 0; });
          if (!DOCS.length) {
            var blank = sanitizeState({ project: {}, c: {} });
            normScores(blank);
            var bs = dataSigOf(blank);
            DOCS = [newDocEntry(blank, bs, '#/', 0)];
            ACTIVE = 0;
          } else {
            ACTIVE = DOCS.indexOf(activeDoc);
            if (ACTIVE < 0) ACTIVE = 0;
          }
        }
        S = DOCS[ACTIVE].S;
        sigSaved = DOCS[ACTIVE].sig || '';
        if (!sigSaved) { markSaved(); DOCS[ACTIVE].sig = sigSaved; }
        DOCS.forEach(function (d) { d._bodyDirty = true; });
      });
    }
    btnNo.addEventListener('click', function () {
      busy(true);
      discardUnsaved().then(function () {
        forgetView = true;              /* 明确“不保存”时，下次启动回总览 */
        return flushNow();
      }).then(function () {
        finish({ save: false, forget: true });
      }).catch(function (e) {
        busy(false);
        stayOpen();
        toast('无法丢弃改动：' + String((e && e.message) || e || '读取原文件失败'));
      });
    });
    btnCancel.addEventListener('click', stayOpen);

    /* 键盘：Enter = 保存并退出，Esc = 取消 */
    document.addEventListener('keydown', function (e) {
      if (mask.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); btnCancel.click(); }
      else if (e.key === 'Enter' && !btnSave.disabled) { e.preventDefault(); btnSave.click(); }
    });

    if (window.GBApi.onAskClose) window.GBApi.onAskClose(ask);
  }

  /* 启动时回到上次保存的界面 */
  function applyScrollTo(y) {
    if (!y || y < 0) return;
    var stop = false;
    function pin() { if (!stop) window.scrollTo(0, y); }
    setTimeout(pin, 140);
    setTimeout(pin, 460);
    setTimeout(function () {
      if (!stop && Math.abs((window.scrollY || 0) - y) > 40) window.scrollTo(0, y);
      /* 恢复滚动定位结束后主动移除监听，否则没人滚动时监听器会一直挂在 window 上 */
      cancel();
    }, 950);
    function cancel() {
      stop = true;
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchmove', cancel);
    }
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchmove', cancel, { passive: true });
  }

  bindTabs();
  bindClosePrompt();
  window.addEventListener('hashchange', route);

  /* 先恢复上次打开的一整组标签，再渲染。
     页面回到当前标签上次停留的页面；.gbr 文件里自带 view，打开文件时再按文件里的 view 跳。 */
  var docsRestored = false;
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
    if (!r || !Array.isArray(r.docs) || !r.docs.length) return false;
    try {
      var list = [];
      r.docs.forEach(function (x) {
        if (!x || typeof x.body !== 'string') return;
        try {
          var st = sanitizeState(JSON.parse(x.body));
          var h = (typeof x.hash === 'string' && /^#\//.test(x.hash)) ? x.hash : '#/';
          list.push(newDocEntry(st, x.sig || '', h, +x.scroll || 0, x.id, x.body));
        } catch (e) { }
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
    if (FRESH) return;      /* 空白窗口不继承已有窗口的标签 */
    var loaded = false;
    if (window.GBApi && window.GBApi.autosaveGet) {
      try {
        var r = await window.GBApi.autosaveGet();
        if (r && r.ok) AUTO.enabled = true;
        else if (r && r.local) AUTO.localOnly = true;   /* 副窗口：只有本窗口内存存档，关窗即丢 */
        if (r && r.ok && r.format === 2) loaded = applyDocsV2(r);
        else if (r && r.ok && r.content) loaded = applyDocsRaw(r.content);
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
    if (!sigSaved) markSaved();   /* 首次渲染会补默认值，渲染完再定“已保存”基准 */
    updateTitle();
    refreshSaveTag();

    /* 带文件启动（命令行 / 新窗口）：打开该报告；已有标签时另开一个标签 */
    var openArg = '';
    try { openArg = new URLSearchParams(location.search).get('open') || ''; } catch (e) { openArg = ''; }
    if (openArg) openReportPath(openArg);
    else if (window.GBApi && window.GBApi.bootstrap) {
      window.GBApi.bootstrap().then(function (r) {
        if (r && r.ok && r.content) { openInto(r.content, '', r.name || ''); }
      }).catch(function () { });
    }
    /* 首次使用自动打开说明与免责声明；测试环境和临时空白窗口不弹 */
    try {
      if (!GB_TEST_HOOKS && !FRESH && !localStorage.getItem(HELP_SEEN_KEY)) setTimeout(openHelp, 450);
    } catch (eHelp) { }
  })();
})();



/* ================= 联网更新 ================= */
(function () {
  var root = document.getElementById('upd');
  if (!root || !(window.GBApi && window.GBApi.update)) return;
  var api = window.GBApi.update;
  var $ = function (id) { return document.getElementById(id); };
  var cur = { version: '', packaged: false, cfg: null };
  var pending = null;

  function fmtSize(n) {
    if (!n) return '';
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function setState(text, cls) {
    var s = $('updStatus');
    s.textContent = text;
    s.className = 'upd-state' + (cls ? ' ' + cls : '');
  }
  function setBar(p) { $('updBar').style.width = Math.max(0, Math.min(100, p || 0)) + '%'; }

  function open(tab) {
    root.hidden = false;
    switchTab(tab || 'check');
    api.info().then(function (r) {
      if (!r || !r.ok) return;
      cur = r;
      /* 「发布更新」只在开发目录可用：打包版藏掉这个标签，停在发布页就切回检查页 */
      var pubTab = root.querySelector('.upd-tab[data-tab="publish"]');
      if (pubTab) pubTab.hidden = !!r.packaged;
      if (r.packaged) switchTab('check');
      $('updCur').textContent = '当前版本 v' + r.version;
      fillCfg(r.cfg || {});
      var v = String(r.version).split('.');
      $('pubVer').value = v.slice(0, 2).join('.') + '.' + ((parseInt(v[2] || '0', 10) || 0) + 1);
    });
  }
  function close() { root.hidden = true; }

  function switchTab(tab) {
    if (cur.packaged && tab === 'publish') tab = 'check';
    [['check', 'updPaneCheck'], ['publish', 'updPanePub']].forEach(function (p) {
      $(p[1]).hidden = p[0] !== tab;
    });
    Array.prototype.forEach.call(root.querySelectorAll('.upd-tab'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
  }

  function fillCfg(c) {
    $('cfgMode').value = c.mode || 'github';
    $('cfgOwner').value = c.owner || '';
    $('cfgRepo').value = c.repo || '';
    $('cfgUrl').value = c.manifestUrl || '';
    $('cfgToken').value = c.hasToken ? '******' : '';
  }

  function check() {
    $('updGoBtn').hidden = true;
    $('updNotes').textContent = '';
    setBar(0);
    setState('正在检查更新…');
    api.check().then(function (r) {
      if (!r || !r.ok) {
        setState('检查失败：' + ((r && r.error) || '网络不可用') + '\n可点“更新源设置”修改更新地址。', 'err');
        return;
      }
      var info = r.info || {};
      if (!info.hasUpdate) {
        setState('已是最新版本（v' + r.current + '）。', 'ok');
        return;
      }
      pending = info;
      setState('发现新版本 v' + info.version + '（当前 v' + r.current + '）' +
        (info.size ? '\n安装包 ' + fmtSize(info.size) : '') + '\n将下载整包并自动重启完成更新。', 'ok');
      $('updNotes').textContent = (info.notes || '').slice(0, 4000) || '（本版本没有填写更新说明）';
      $('updGoBtn').hidden = false;
    });
  }

  function go() {
    if (!pending) return;
    $('updGoBtn').disabled = true;
    setState('正在下载 v' + pending.version + ' … 0%');
    api.download(pending).then(function (r) {
      if (!r || !r.ok) {
        setState('下载失败：' + ((r && r.error) || '未知错误'), 'err');
        $('updGoBtn').disabled = false;
        return;
      }
      setBar(100);
      setState('下载完成，正在保存当前报告并安装…\n安装过程中窗口会消失几秒，随后自动重新打开。', 'ok');
      /* 安装会退出程序：先把未保存的报告落盘，避免更新把这几分钟的修改带走 */
      Promise.resolve().then(function () { return flush(); }).catch(function () { }).then(function () {
        api.apply({ zipPath: r.file }).then(function (ar) {
          if (ar && ar.ok) return;
          /* 安装没启动成功（校验失败/目录不可写/已有任务等）：把原因显示出来并恢复按钮 */
          setState('安装启动失败：' + ((ar && ar.error) || '未知错误') + '\n可重新点“检查更新”后再试。', 'err');
          $('updGoBtn').disabled = false;
        }).catch(function (e) {
          setState('安装启动失败：' + ((e && e.message) || e || '未知错误') + '\n可重新点“检查更新”后再试。', 'err');
          $('updGoBtn').disabled = false;
        });
      });
    }).catch(function (e) {
      setState('下载失败：' + ((e && e.message) || e || '未知错误'), 'err');
      $('updGoBtn').disabled = false;
    });
  }

  api.onProgress(function (p) {
    if (!p) return;
    setBar(p.percent);
    setState('正在下载 v' + (pending ? pending.version : '') + ' … ' + p.percent + '%  (' +
      fmtSize(p.received) + (p.total ? ' / ' + fmtSize(p.total) : '') + ')');
  });

  api.onLog(function (line) {
    var box = $('pubLog');
    box.textContent += (box.textContent ? '\n' : '') + line;
    box.scrollTop = box.scrollHeight;
  });

  function publish() {
    var ver = ($('pubVer').value || '').trim();
    if (!/^\d+\.\d+(\.\d+)?$/.test(ver)) { $('pubLog').textContent = '版本号格式不对，应形如 1.0.1'; return; }
    $('pubBtn').disabled = true;
    $('pubLog').textContent = '开始发布 v' + ver + ' …';
    api.publish({ version: ver, notes: $('pubNotes').value || '', skipBuild: $('pubSkipBuild').checked })
      .then(function (r) {
        $('pubBtn').disabled = false;
        if (!r || !r.ok) { $('pubLog').textContent += '\n✗ 发布失败：' + ((r && r.error) || '未知错误'); return; }
        $('pubLog').textContent += '\n✓ 已发布：' + (r.url || r.file);
      });
  }

  $('updClose').addEventListener('click', close);
  root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });
  Array.prototype.forEach.call(root.querySelectorAll('.upd-tab'), function (b) {
    b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
  });
  $('updCheckBtn').addEventListener('click', check);
  $('updGoBtn').addEventListener('click', go);
  $('updCfgBtn').addEventListener('click', function () { $('updCfg').hidden = !$('updCfg').hidden; });
  $('cfgSave').addEventListener('click', function () {
    api.config({
      mode: $('cfgMode').value, owner: $('cfgOwner').value.trim(), repo: $('cfgRepo').value.trim(),
      manifestUrl: $('cfgUrl').value.trim(), token: $('cfgToken').value.trim()
    }).then(function (r) {
      if (r && r.ok) { fillCfg(r.cfg); setState('更新源已保存，可以点“检查更新”了。', 'ok'); }
      else setState('更新源保存失败：' + ((r && r.error) || '未知错误'), 'err');
    });
  });
  $('pubBtn').addEventListener('click', publish);
  var bu = document.getElementById('btnUpdate');
  if (bu) bu.addEventListener('click', function () { open('check'); });
  window.__openUpdate = open;
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !root.hidden) close();
  });
})();

/* 启动时静默检查一次：有新版就在“更新”按钮上标出来 */
(function () {
  if (!(window.GBApi && window.GBApi.update)) return;
  var btn = document.getElementById('btnUpdate');
  if (!btn) return;
  setTimeout(function () {
    window.GBApi.update.info().then(function (info) {
      var vb = document.getElementById('verBadge');
      if (vb && info && info.version) {
        vb.textContent = '官方版 v' + info.version;
        vb.title = '官方发布版本标识；非官方修改版不代表作者';
        vb.hidden = false;
      }
      var c = (info && info.cfg) || {};
      var configured = (c.mode === 'url' && c.manifestUrl) || (c.mode !== 'url' && c.owner && c.repo);
      if (!configured) return;
      return window.GBApi.update.check().then(function (r) {
        if (r && r.ok && r.info && r.info.hasUpdate) {
          btn.textContent = '\u27f3 \u6709\u65b0\u7248';
          btn.classList.add('has-new');
          btn.title = '\u53d1\u73b0\u65b0\u7248\u672c v' + r.info.version + '\uff0c\u70b9\u51fb\u67e5\u770b';
        }
      });
    }).catch(function () { });
  }, 1500);
})();
