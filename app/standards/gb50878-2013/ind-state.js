/* GB/T 50878-2013 工业自评估：状态规范化、.gbr 序列化/解析与迁移说明（纯函数） */
(function (root) {
  'use strict';
  var SC = root.GBIndScore || (typeof require !== 'undefined' ? require('./ind-score.js') : null);
  if (!SC) throw new Error('GBIndState 需要先加载 ind-score.js');
  var STD_ID = 'gb50878-2013';
  var num = SC.num, canonicalLevel = SC.canonicalLevel;
  /* 手填自由文本单字段上限（与国标一致）：防误贴大段文本撑大 .gbr/自动存档；
     项目效果图 data URL 不属于手填文本，不在此截断。 */
  var FREE_TEXT_MAX = 50000;
  function clipFreeText(v) {
    var s = String(v == null ? '' : v);
    return s.length > FREE_TEXT_MAX ? s.slice(0, FREE_TEXT_MAX) : s;
  }
  function clauseMapOf(data) {
    var d = data || root.GB_DATA;
    if (!d || !Array.isArray(d.clauses)) return null;
    var map = {};
    d.clauses.forEach(function (c) { if (c && c.id) map[c.id] = c; });
    return map;
  }

  function copyAttExtras(src, dst) {
    if (!src || typeof src !== 'object') return;
    var cnt = parseInt(src.attCount, 10);
    if (cnt > 0) dst.attCount = Math.min(9999, cnt);
    if (Array.isArray(src.attNos) && src.attNos.length) {
      dst.attNos = src.attNos.slice(0, 9999).map(function (x) { return String(x == null ? '' : x).slice(0, 40); });
    }
  }
  /* 材料按行存储与自定义行数/序号数保持一致，避免新增空行后序列化丢行 */
  function padAttExtras(dst) {
    if (!dst || typeof dst !== 'object') return;
    var lines = String(dst.att == null ? '' : dst.att).replace(/\r/g, '').split('\n');
    var need = Math.max(parseInt(dst.attCount, 10) || 0, Array.isArray(dst.attNos) ? dst.attNos.length : 0);
    if (need > lines.length) {
      while (lines.length < need) lines.push('');
      dst.att = lines.join('\n');
    }
  }
  function emptyState() {
    return { project: { name: '', builder: '', partner: '', level: '', sceneImg: '' }, basic: { ev: '', att: '' }, c: {} };
  }
  function normalizeState(raw, data) {
    var s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    if (raw.state && typeof raw.state === 'object') raw = raw.state;
    var cmap = clauseMapOf(data);
    if (raw.project && typeof raw.project === 'object') {
      ['name', 'builder', 'partner', 'level', 'sceneImg'].forEach(function (k) {
        if (raw.project[k] != null) s.project[k] = String(raw.project[k]);
      });
      ['name', 'builder', 'partner', 'level'].forEach(function (k) { s.project[k] = clipFreeText(s.project[k]); });
      s.project.level = canonicalLevel(s.project.level);
    }
    if (raw.basic && typeof raw.basic === 'object') {
      s.basic.ev = clipFreeText(raw.basic.ev != null ? raw.basic.ev : '');
      s.basic.att = clipFreeText(raw.basic.att != null ? raw.basic.att : '');
      copyAttExtras(raw.basic, s.basic);
      padAttExtras(s.basic);
    }
    if (raw.c && typeof raw.c === 'object') {
      Object.keys(raw.c).forEach(function (id) {
        var x = raw.c[id] || {}, o = {};
        if (x.na) o.na = true;
        if (x.score != null && x.score !== '') o.score = num(x.score);
        if (x.ev != null) o.ev = clipFreeText(x.ev);
        if (x.att != null) o.att = clipFreeText(x.att);
        copyAttExtras(x, o);
        padAttExtras(o);
        if (x.src != null) o.src = clipFreeText(x.src);
        if (x.__autoEv) o.__autoEv = true;
        if (x.__autoScore) o.__autoScore = true;
        var cdef = cmap && cmap[id];
        if (cdef && cdef.type !== 'basic' && !cdef.preNo && o.score != null) {
          var sv = SC.scoreValue(cdef, o.score);
          if (!SC.scoreAllowed(cdef, sv)) {
            /* 旧档里的非档位值（如 6.1.1 的 1.2）不得计分/导出，清掉待人工重选 */
            delete o.score;
            delete o.__autoScore;
          }
        }
        s.c[id] = o;
      });
    }
    return s;
  }
  function csOf(state, id) {
    state = state || emptyState();
    if (!state.c[id] || typeof state.c[id] !== 'object') state.c[id] = {};
    return state.c[id];
  }
  function serializeState(state, data) {
    return JSON.stringify({ app: 'gbrpt', version: 2, stdId: STD_ID, savedAt: new Date().toISOString(), state: normalizeState(state, data) });
  }
  /* 旧工业 .gbr 打开时的轻量迁移说明：只提示真正改变字段含义/结构的项 */
  function migrationLines(raw, data) {
    var out = [];
    if (!raw || typeof raw !== 'object') return out;
    if (!raw.state || typeof raw.state !== 'object') {
      if (raw.project || raw.c) out.push('旧版顶层存档结构已展开为新版格式');
    }
    var p = raw.project || (raw.state && raw.state.project) || {};
    var lv = String(p.level == null ? '' : p.level).trim();
    if (lv && canonicalLevel(lv) !== lv) {
      out.push('项目自评等级“' + lv + '”已统一为“' + canonicalLevel(lv) + '”');
    }
    var cmap = clauseMapOf(data);
    var rc = (raw.state && raw.state.c) || raw.c || {};
    if (cmap) {
      Object.keys(cmap).forEach(function (id) {
        var c = cmap[id], x = rc[id];
        if (!c || c.type === 'basic' || c.preNo || !x || x.score == null || x.score === '') return;
        var sv = SC.scoreValue(c, x.score);
        if (!SC.scoreAllowed(c, sv)) {
          out.push('条文 ' + id + ' 自评得分“' + x.score + '”不在允许分值档位（' + (c.options || []).join('/') + '）内，已清空待人工核对');
        }
      });
    }
    return out;
  }
  function parseGbr(text, data) {
    var d;
    try { d = JSON.parse(String(text || '')); } catch (e) { return { ok: false, error: '不是有效的 .gbr 项目文件（JSON 解析失败）' }; }
    if (!d || typeof d !== 'object' || d.app !== 'gbrpt') return { ok: false, error: '不是本系统的项目文件（.gbr）' };
    /* 工业规范保存的 .gbr 必带 stdId；缺 stdId 的是旧版 50378 文件，不能当工业项目放行 */
    if (d.stdId !== STD_ID) {
      if (!d.stdId) return { ok: false, error: '这份 .gbr 报告缺少规范标识（可能是旧版其他规范文件），不能在工业规范窗口中打开' };
      return { ok: false, error: '这份报告属于其他规范（' + d.stdId + '），不能在工业规范窗口中打开' };
    }
    return { ok: true, state: normalizeState(d, data), migrations: migrationLines(d, data) };
  }

  var api = {
    STD_ID: STD_ID, FREE_TEXT_MAX: FREE_TEXT_MAX, clipFreeText: clipFreeText,
    emptyState: emptyState, normalizeState: normalizeState, csOf: csOf,
    serializeState: serializeState, parseGbr: parseGbr, migrationLines: migrationLines,
    copyAttExtras: copyAttExtras, padAttExtras: padAttExtras
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBIndState = api;
})(typeof window !== 'undefined' ? window : globalThis);