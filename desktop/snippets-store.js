'use strict';
/* 条文常用话术 / 历史范例库持久化存储（纯离线 JSON，按 stdId 分槽，原子落盘） */
const fs = require('fs');
const path = require('path');

const SCHEMA_VERSION = 1;
const MAX_TEXT_LEN = 30000;
const MAX_STRUCTURED_LEN = 1000000;   /* 50378 结构化评价要点/材料是 JSON，不能按普通文本 30000 字截断 */
const MAX_TITLE_LEN = 80;
const MAX_ITEMS_PER_BUCKET = 200;
const STRUCTURED_MARKS = ['@@GB50378_EV@@', '@@GB50378_ATT@@'];
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const CLAUSE_ID_RE = /^\d+(?:\.\d+){1,4}$/;

function isSafeKey(k) {
  return typeof k === 'string' && k.length > 0 && k.length <= 64 && !BAD_KEYS.has(k);
}
function isValidClauseId(k) {
  const s = String(k == null ? '' : k).trim();
  return s.length <= 32 && CLAUSE_ID_RE.test(s);
}
function isStructuredText(s) {
  const t = String(s == null ? '' : s).trim();
  return STRUCTURED_MARKS.some(function (m) { return t.indexOf(m) === 0; });
}
function corruptError(filePath) {
  let bak = '';
  try {
    /* 保留坏文件不覆盖；按文件大小 + mtime 去重，同一份坏文件只备份一次 */
    const st = fs.statSync(filePath);
    const sig = String(st.size) + '-' + String(Math.floor(st.mtimeMs || 0));
    bak = filePath + '.corrupt-' + sig + '.bak';
    if (!fs.existsSync(bak)) fs.copyFileSync(filePath, bak);
  } catch (eBak) { bak = ''; }
  const e = new Error('范例库文件 snippets.json 已损坏，无法解析' + (bak ? ('；原文件已备份为 ' + path.basename(bak)) : '') + '。为避免覆盖原数据，暂不允许保存，请修复或移除损坏文件后重试');
  e.code = 'SNIPPETS_CORRUPT';
  e.backupPath = bak;
  return e;
}

function normKind(k) {
  return k === 'att' ? 'att' : 'ev';
}

/* 工业模板把 3.1.1～3.1.6 六条基本规定合并共用同一组评价要点与实际提交材料；
   范例库界面统一按 3.1.1 读写，旧版 PDF 提取曾把合并内容误记到 3.1.6，读写时都归并回 3.1.1。 */
function normClauseIdForStd(stdId, clauseId) {
  const cid = String(clauseId == null ? '' : clauseId).trim();
  if (String(stdId || '').trim() === 'gb50878-2013' && /^3\.1\.[1-6]$/.test(cid)) return '3.1.1';
  return cid;
}

/* 建筑类型分类：r=住宅建筑，p=公共建筑，m=住宅+公建混合，''=未分类（旧数据/未限定） */
function normBt(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (s === 'r' || s === 'res' || s === '住宅' || s === '住宅建筑' || s === '居住建筑') return 'r';
  if (s === 'p' || s === 'pub' || s === '公建' || s === '公共建筑') return 'p';
  if (s === 'm' || s === 'mix' || s === '混合' || s.indexOf('混合') >= 0 || (s.indexOf('住宅') >= 0 && (s.indexOf('公共') >= 0 || s.indexOf('公建') >= 0))) return 'm';
  return '';
}

function normTextForDedup(s) {
  return String(s == null ? '' : s)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/\n+/g, '\n')
    .trim();
}

/* 实际提交材料规范化：去掉 PDF 抽取器追加的【表格还原】重复表格段（该段只是同一张表的
   另一种排版），正常材料行按原顺序保留，不再按内容合并同名行；
   兼容旧版曾把表格还原段一并存进范例库的数据，读取时自动剥离该技术重复段。 */
function canonAttText(s) {
  const lines = String(s == null ? '' : s).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/[ \t\u3000]+/g, ' ').trim();
    if (/^【表格还原】$/.test(l)) break;
    if (!l) continue;
    out.push(l);
  }
  return out.join('\n');
}

function cleanText(s, kind) {
  let raw = String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim();
  if (isStructuredText(raw)) {
    /* 结构化 JSON 过长时直接拒绝保存，绝不能截断成坏 JSON */
    return raw.length <= MAX_STRUCTURED_LEN ? raw : '';
  }
  let out = raw.slice(0, MAX_TEXT_LEN).trim();
  if (normKind(kind) === 'att') out = canonAttText(out).slice(0, MAX_TEXT_LEN).trim();
  return out;
}

function normalizeAttInDb(db) {
  const byStd = (db && db.byStd && typeof db.byStd === 'object') ? db.byStd : {};
  Object.keys(byStd).forEach(function (sid) {
    const b = byStd[sid];
    if (!b || typeof b !== 'object') return;
    ['ev', 'att'].forEach(function (kind) {
      if (!b[kind] || typeof b[kind] !== 'object') return;
      Object.keys(b[kind]).forEach(function (cid) {
        const arr = b[kind][cid];
        if (!Array.isArray(arr)) return;
        arr.forEach(function (x) {
          if (!x || typeof x !== 'object') return;
          x.bt = normBt(x.bt); /* 旧数据没有 bt 时补为空字符串，方便界面稳定展示与按类型筛选 */
          if (kind === 'att' && typeof x.text === 'string') {
            if (isStructuredText(x.text)) x.text = x.text.trim();
            else x.text = canonAttText(x.text).slice(0, MAX_TEXT_LEN).trim();
          }
        });
      });
    });
    if (String(sid) === 'gb50878-2013') {
      ['ev', 'att'].forEach(function (kind) {
        const mp = b[kind];
        if (!mp || typeof mp !== 'object') return;
        ['3.1.2', '3.1.3', '3.1.4', '3.1.5', '3.1.6'].forEach(function (legacyCid) {
          const arr = mp[legacyCid];
          if (!Array.isArray(arr) || !arr.length) return;
          if (!Array.isArray(mp['3.1.1'])) mp['3.1.1'] = [];
          const dst = mp['3.1.1'];
          arr.forEach(function (x) {
            if (!x || typeof x !== 'object') return;
            const key = normTextForDedup(x.text);
            if (!key) return;
            if (!dst.some(function (y) { return y && normTextForDedup(y.text) === key; })) dst.push(x);
          });
          delete mp[legacyCid];
        });
      });
    }
  });
}

function normTitleKey(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}

function cleanTitle(s, fallback) {
  const t = String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_TITLE_LEN);
  return t || String(fallback || '未命名范例').slice(0, MAX_TITLE_LEN);
}

function makeId() {
  return 'sn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function emptyDb() {
  return { version: SCHEMA_VERSION, byStd: {} };
}

function ensureStdBucket(db, stdId) {
  const sid = String(stdId || '').trim();
  if (!isSafeKey(sid)) throw new Error('规范编号无效');
  if (!db.byStd || typeof db.byStd !== 'object' || Array.isArray(db.byStd)) db.byStd = {};
  let b = db.byStd[sid];
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    b = { ev: {}, att: {} };
    db.byStd[sid] = b;
  }
  if (!b.ev || typeof b.ev !== 'object' || Array.isArray(b.ev)) b.ev = {};
  if (!b.att || typeof b.att !== 'object' || Array.isArray(b.att)) b.att = {};
  return b;
}

function load(filePath) {
  if (!fs.existsSync(filePath)) return emptyDb();
  let raw;
  try { raw = fs.readFileSync(filePath, 'utf8'); }
  catch (eRead) { throw new Error('无法读取范例库文件 snippets.json：' + String((eRead && eRead.message) || eRead)); }
  let obj;
  try { obj = JSON.parse(raw); }
  catch (eJson) { throw corruptError(filePath); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw corruptError(filePath);
  if (obj.byStd != null && (typeof obj.byStd !== 'object' || Array.isArray(obj.byStd))) throw corruptError(filePath);
  /* 读取时只复制安全键，避免异常文件中 __proto__ / constructor 等键污染原型 */
  const srcByStd = obj.byStd || {};
  const byStd = {};
  Object.keys(srcByStd).forEach(function (sid) {
    if (!isSafeKey(sid)) return;
    const sb = srcByStd[sid];
    if (!sb || typeof sb !== 'object' || Array.isArray(sb)) return;
    const b = { ev: {}, att: {} };
    ['ev', 'att'].forEach(function (kind) {
      const mp = sb[kind];
      if (!mp || typeof mp !== 'object' || Array.isArray(mp)) return;
      Object.keys(mp).forEach(function (cid) {
        if (!isSafeKey(cid)) return;
        if (Array.isArray(mp[cid])) b[kind][cid] = mp[cid];
      });
    });
    byStd[sid] = b;
  });
  const db = { version: SCHEMA_VERSION, byStd: byStd };
  normalizeAttInDb(db);
  return db;
}

/* 原子写入：先写临时文件再 rename，避免异常断电/崩溃写坏 snippets.json */
function save(filePath, db) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = filePath + '.tmp.' + process.pid + '.' + Date.now();
  const payload = JSON.stringify({ version: SCHEMA_VERSION, byStd: (db && db.byStd) || {} }, null, 2);
  fs.writeFileSync(tmp, payload, 'utf8');
  fs.renameSync(tmp, filePath);
}

function list(filePath, stdId) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  return { ev: b.ev, att: b.att };
}

/* 批量添加范例项：每项 { kind: 'ev'|'att', clauseId, title, text, bt }；
   按 (kind, clauseId, bt, normText) 去重；旧未分类条目遇到同文新分类时原地补齐分类，避免重复入库。 */
function addItems(filePath, stdId, items) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  let added = 0, skipped = 0, changed = 0, oversized = 0;
  const arr = Array.isArray(items) ? items : [];
  const now = Date.now();
  arr.forEach(function (it, idx) {
    if (!it || typeof it !== 'object') { skipped++; return; }
    const kind = normKind(it.kind);
    const cid = normClauseIdForStd(stdId, it.clauseId);
    const rawText = String(it.text == null ? '' : it.text).replace(/\r\n?/g, '\n').trim();
    const tooLarge = isStructuredText(rawText) && rawText.length > MAX_STRUCTURED_LEN;
    const text = cleanText(it.text, kind);
    if (!isValidClauseId(cid) || !text) { skipped++; if (tooLarge) oversized++; return; }
    const bt = normBt(it.bt);
    const bucket = b[kind];
    if (!Array.isArray(bucket[cid])) bucket[cid] = [];
    const listArr = bucket[cid];
    const key = normTextForDedup(text);
    const sameText = listArr.filter(function (x) { return x && normTextForDedup(x.text) === key; });
    if (sameText.length) {
      const exact = sameText.some(function (x) { return normBt(x.bt) === bt; });
      if (exact) { skipped++; return; }
      const legacy = sameText.find(function (x) { return !normBt(x.bt); });
      if (legacy && bt) {
        /* 旧范例未分类，重新导入同文已带类型时直接补上分类，既不重复又能自动迁移旧数据 */
        legacy.bt = bt;
        legacy.updatedAt = now + idx;
        changed++;
        skipped++;
        return;
      }
      if (!bt) { skipped++; return; } /* 已按类型归档的范例不被重新上传的未分类版本重复覆盖 */
    }
    if (listArr.length >= MAX_ITEMS_PER_BUCKET) { skipped++; return; }
    listArr.unshift({
      id: makeId(),
      title: cleanTitle(it.title, cid + ' 范例'),
      text: text,
      bt: bt,
      updatedAt: now + idx
    });
    added++;
  });
  if (added > 0 || changed > 0) save(filePath, db);
  return { added: added, skipped: skipped, oversized: oversized, data: { ev: b.ev, att: b.att } };
}

/* 按项目改名：该项目下跨条文、跨“评价要点/实际提交材料”的所有条目一起改标题，其余项目不动 */
function projectKeyOfTitle(title) {
  const k = String(title == null ? '' : title).replace(/\s+/g, ' ').trim();
  return k || '未命名';
}
function renameProject(filePath, stdId, oldTitle, newTitle) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  const data = { ev: b.ev, att: b.att };
  const fromKey = projectKeyOfTitle(oldTitle);
  const rawNext = String(newTitle == null ? '' : newTitle).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rawNext) return { ok: false, error: '项目名称不能为空', changed: 0, data: data };
  const nextTitle = cleanTitle(rawNext, fromKey);
  const toKey = projectKeyOfTitle(nextTitle);
  if (toKey !== fromKey) {
    let conflict = false;
    ['ev', 'att'].forEach(function (kind) {
      Object.keys(b[kind] || {}).forEach(function (cid) {
        const arr = b[kind][cid];
        if (!Array.isArray(arr)) return;
        if (arr.some(function (x) { return x && projectKeyOfTitle(x.title) === toKey; })) conflict = true;
      });
    });
    if (conflict) return { ok: false, error: '已存在同名项目', changed: 0, data: data };
  }
  let changed = 0;
  const now = Date.now();
  ['ev', 'att'].forEach(function (kind) {
    Object.keys(b[kind] || {}).forEach(function (cid) {
      const arr = b[kind][cid];
      if (!Array.isArray(arr)) return;
      arr.forEach(function (x) {
        if (x && projectKeyOfTitle(x.title) === fromKey) {
          x.title = nextTitle;
          x.updatedAt = now + changed;
          changed++;
        }
      });
    });
  });
  if (changed > 0) save(filePath, db);
  return { ok: true, changed: changed, title: nextTitle, data: data };
}

function setItemBt(filePath, stdId, kind, clauseId, id, bt) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  const k = normKind(kind);
  const cid = normClauseIdForStd(stdId, clauseId);
  if (!isSafeKey(cid)) return { ok: false, data: { ev: b.ev, att: b.att } };
  const listArr = b[k][cid];
  const nextBt = normBt(bt);
  let hit = false, changed = false;
  if (Array.isArray(listArr)) {
    for (let i = 0; i < listArr.length; i++) {
      if (listArr[i] && listArr[i].id === id) {
        hit = true;
        if (normBt(listArr[i].bt) !== nextBt) {
          listArr[i].bt = nextBt;
          listArr[i].updatedAt = Date.now();
          changed = true;
        }
        break;
      }
    }
  }
  if (changed) save(filePath, db);
  return { ok: hit, data: { ev: b.ev, att: b.att } };
}

/* 修改范例正文/标题：只改范例库本条内容，不动当前报告。
   50378 结构化范例（@@GB50378_EV@@ / @@GB50378_ATT@@）不允许改成普通文本，避免丢失表格字段结构。 */
function updateItem(filePath, stdId, kind, clauseId, id, patch) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  const k = normKind(kind);
  const cid = normClauseIdForStd(stdId, clauseId);
  const data = { ev: b.ev, att: b.att };
  if (!isSafeKey(cid)) return { ok: false, error: '条文编号无效', data: data };
  const listArr = b[k][cid];
  if (!Array.isArray(listArr)) return { ok: false, error: '未找到该范例', data: data };
  let idx = -1;
  for (let i = 0; i < listArr.length; i++) {
    if (listArr[i] && listArr[i].id === id) { idx = i; break; }
  }
  if (idx < 0) return { ok: false, error: '未找到该范例', data: data };
  const item = listArr[idx];
  let changed = false;
  const p = patch && typeof patch === 'object' ? patch : {};
  if (Object.prototype.hasOwnProperty.call(p, 'title') && p.title != null) {
    const nextTitle = cleanTitle(p.title, item.title);
    if (nextTitle !== item.title) { item.title = nextTitle; changed = true; }
  }
  if (Object.prototype.hasOwnProperty.call(p, 'text') && p.text != null) {
    const raw = String(p.text).replace(/\r\n?/g, '\n').trim();
    if (!raw) return { ok: false, error: '范例内容不能为空', data: data };
    const wasStructured = isStructuredText(item.text);
    const nextStructured = isStructuredText(raw);
    if (wasStructured && !nextStructured) return { ok: false, error: '结构化范例不能直接改成普通文本', data: data };
    if (!nextStructured && raw.length > MAX_TEXT_LEN) return { ok: false, error: '内容超过 ' + MAX_TEXT_LEN + ' 字上限', data: data };
    const text = cleanText(raw, k);
    if (!text) return { ok: false, error: '范例内容无效或超长', data: data };
    if (text !== item.text) {
      const key = normTextForDedup(text);
      const btc = normBt(item.bt);
      const dup = listArr.some(function (x, i) {
        return i !== idx && x && normTextForDedup(x.text) === key && normBt(x.bt) === btc;
      });
      if (dup) return { ok: false, error: '同条文下已有完全相同内容的范例', data: data };
      item.text = text;
      changed = true;
    }
  }
  if (Object.prototype.hasOwnProperty.call(p, 'bt') && p.bt != null) {
    const nextBt = normBt(p.bt);
    if (normBt(item.bt) !== nextBt) { item.bt = nextBt; changed = true; }
  }
  if (changed) {
    item.updatedAt = Date.now();
    save(filePath, db);
  }
  return { ok: true, changed: changed, data: data };
}

function deleteItem(filePath, stdId, kind, clauseId, id) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  const k = normKind(kind);
  const cid = normClauseIdForStd(stdId, clauseId);
  if (!isSafeKey(cid)) return { ok: false, data: { ev: b.ev, att: b.att } };
  const listArr = b[k][cid];
  let hit = false;
  if (Array.isArray(listArr)) {
    const next = listArr.filter(function (x) { return !x || x.id !== id; });
    if (next.length !== listArr.length) {
      hit = true;
      if (next.length) b[k][cid] = next;
      else delete b[k][cid];
    }
  }
  if (hit) save(filePath, db);
  return { ok: hit, data: { ev: b.ev, att: b.att } };
}

/* 按项目标题删除整组范例：只删除标题匹配的条目（跨条文/跨评价要点与实际提交材料），其他项目不动 */
function deleteProject(filePath, stdId, title) {
  const db = load(filePath);
  const b = ensureStdBucket(db, stdId);
  const target = normTitleKey(title);
  if (!target) return { ok: false, removed: 0, evRemoved: 0, attRemoved: 0, data: { ev: b.ev, att: b.att } };
  let removed = 0, evRemoved = 0, attRemoved = 0;
  ['ev', 'att'].forEach(function (kind) {
    const mp = b[kind];
    if (!mp || typeof mp !== 'object') return;
    Object.keys(mp).forEach(function (cid) {
      const arr = mp[cid];
      if (!Array.isArray(arr)) return;
      const next = arr.filter(function (x) {
        if (x && normTitleKey(x.title) === target) {
          removed++;
          if (kind === 'ev') evRemoved++; else attRemoved++;
          return false;
        }
        return true;
      });
      if (next.length !== arr.length) {
        if (next.length) mp[cid] = next;
        else delete mp[cid];
      }
    });
  });
  if (removed > 0) save(filePath, db);
  return { ok: true, removed: removed, evRemoved: evRemoved, attRemoved: attRemoved, data: { ev: b.ev, att: b.att } };
}

/* 清空某一规范的全部范例：一次读盘、一次写盘，替代前端逐条 delete IPC */
function clearStd(filePath, stdId) {
  const db = load(filePath);
  const sid = String(stdId || '').trim();
  if (!isSafeKey(sid)) throw new Error('规范编号无效');
  let removed = 0;
  const b = db.byStd && db.byStd[sid];
  if (b) {
    ['ev', 'att'].forEach(function (kind) {
      const mp = b[kind];
      if (!mp || typeof mp !== 'object') return;
      Object.keys(mp).forEach(function (cid) {
        if (Array.isArray(mp[cid])) removed += mp[cid].length;
      });
    });
    delete db.byStd[sid];
    if (removed > 0) save(filePath, db);
  }
  return { ok: true, removed: removed, data: { ev: {}, att: {} } };
}

function exportPack(filePath, stdId, stdName) {
  const data = list(filePath, stdId);
  return {
    format: 'gb-snippets-pack',
    version: SCHEMA_VERSION,
    stdId: String(stdId || ''),
    stdName: String(stdName || ''),
    exportedAt: new Date().toISOString(),
    ev: data.ev,
    att: data.att
  };
}

function importPack(filePath, stdId, rawJson, onlyClauseId) {
  const sid = String(stdId || '').trim();
  if (!isSafeKey(sid)) return { ok: false, error: '当前规范编号无效' };
  let obj;
  try {
    obj = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch (e) {
    return { ok: false, error: '范例包 JSON 格式无效' };
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, error: '范例包内容无效' };
  if (obj.version != null && Number(obj.version) > SCHEMA_VERSION) {
    return { ok: false, error: '范例包版本过高（v' + obj.version + '），请先升级软件' };
  }
  /* 支持单规范范例包（含 stdId + ev/att）以及完整 snippets.json（含 byStd） */
  let src = null;
  if (obj.byStd != null) {
    if (typeof obj.byStd !== 'object' || Array.isArray(obj.byStd)) return { ok: false, error: '范例包内容无效' };
    src = Object.prototype.hasOwnProperty.call(obj.byStd, sid) ? obj.byStd[sid] : null;
    if (!src) return { ok: false, error: '该范例包中没有当前规范（' + sid + '）的范例' };
  } else {
    if (obj.stdId && String(obj.stdId) !== String(sid)) {
      return { ok: false, error: '该范例包属于规范「' + (obj.stdName || obj.stdId) + '」，不能导入到当前规范' };
    }
    src = obj;
  }
  if (!src || typeof src !== 'object' || Array.isArray(src)) return { ok: false, error: '范例包内容无效' };
  let flat = [], invalidClauseN = 0, badItemN = 0;
  ['ev', 'att'].forEach(function (k) {
    const map = src[k];
    if (!map || typeof map !== 'object' || Array.isArray(map)) return;
    Object.keys(map).forEach(function (cid) {
      const arr = map[cid];
      if (!Array.isArray(arr)) return;
      if (!isValidClauseId(cid)) {
        /* __proto__ / constructor 等异常键直接丢弃，避免污染存储对象或让条目丢失 */
        invalidClauseN += arr.length;
        return;
      }
      arr.forEach(function (x) {
        if (!x || typeof x !== 'object' || Array.isArray(x)) { badItemN++; return; }
        flat.push({ kind: k, clauseId: cid, title: x.title, text: x.text, bt: normBt(x.bt) });
      });
    });
  });
  const onlyCid = String(onlyClauseId || '').trim();
  if (onlyCid) flat = flat.filter(function (x) { return String(x.clauseId || '').trim() === onlyCid; });
  if (!flat.length) {
    return { ok: false, error: onlyCid ? ('该范例包中没有条文 ' + onlyCid + ' 的范例') : '范例包中没有可导入的范例' };
  }
  const res = addItems(filePath, sid, flat);
  return { ok: true, added: res.added, skipped: res.skipped + invalidClauseN + badItemN, oversized: res.oversized || 0, data: res.data };
}

module.exports = {
  SCHEMA_VERSION,
  load,
  save,
  list,
  addItems,
  renameProject,
  updateItem,
  setItemBt,
  deleteItem,
  deleteProject,
  clearStd,
  exportPack,
  importPack
};
