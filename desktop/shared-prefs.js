'use strict';
/* 跨窗口全局偏好（主题 / 智能识别配置 / 使用说明已读）：
   临时分区窗口的 localStorage 相互独立，因此统一落主进程 userData/shared-settings.json。
   这里只接受白名单字段并做类型/长度校验，绝不保存 API Key 明文。 */
const fs = require('fs');
const path = require('path');
const { writeFileAtomicSync } = require('./atomic-write.js');

function intRange(v, def, min, max) {
  const n = parseInt(v, 10);
  return Math.max(min, Math.min(max, n || def));
}

function sanitizeAiCfg(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const str = function (v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; };
  const maxTokensRaw = parseInt(raw.maxTokens, 10);
  return {
    engine: str(raw.engine, 40) || 'local',
    base: str(raw.base, 1000),
    model: str(raw.model, 200),
    saveKey: raw.saveKey !== false,
    vision: !!raw.vision,
    allPages: raw.allPages !== false,
    excelHidden: !!raw.excelHidden,
    excelAll: !!raw.excelAll,
    maxRows: intRange(raw.maxRows, 3000, 100, 20000),
    maxCols: intRange(raw.maxCols, 120, 20, 500),
    docImages: !!raw.docImages,
    maxTokens: maxTokensRaw > 0 ? Math.max(256, Math.min(65536, maxTokensRaw)) : '',
    jsonMode: !!raw.jsonMode
  };
}

function sanitizeState(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  if (raw.theme === 'dark' || raw.theme === 'light') out.theme = raw.theme;
  if (raw.helpSeen === true) out.helpSeen = true;
  const ai = sanitizeAiCfg(raw.aiCfg);
  if (ai) out.aiCfg = ai;
  return out;
}

function readState(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return sanitizeState(parsed);
  } catch (e) { return {}; }
}

function snapshotOf(st) {
  const out = {};
  if (st.theme === 'dark' || st.theme === 'light') out.theme = st.theme;
  if (st.helpSeen === true) out.helpSeen = true;
  const ai = sanitizeAiCfg(st.aiCfg);
  if (ai) out.aiCfg = ai;
  return out;
}

function snapshot(filePath) {
  return snapshotOf(readState(filePath));
}

function apply(filePath, payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const key = String(p.key || '');
  const st = readState(filePath);
  const patch = {};
  if (key === 'theme' && (p.value === 'dark' || p.value === 'light')) {
    st.theme = p.value;
    patch.theme = p.value;
  } else if (key === 'helpSeen' && (p.value === true || p.value === 1 || p.value === '1')) {
    st.helpSeen = true;
    patch.helpSeen = true;
  } else if (key === 'aiCfg') {
    const ai = sanitizeAiCfg(p.value);
    if (ai) {
      st.aiCfg = ai;
      patch.aiCfg = ai;
    }
  }
  if (!Object.keys(patch).length) return { ok: false, error: '无效的偏好设置' };
  try {
    try { fs.mkdirSync(path.dirname(filePath), { recursive: true }); } catch (eDir) { }
    writeFileAtomicSync(filePath, JSON.stringify(snapshotOf(st)), 'utf8');
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
  return { ok: true, patch: patch, prefs: snapshotOf(st) };
}

module.exports = { sanitizeAiCfg, snapshot, apply };