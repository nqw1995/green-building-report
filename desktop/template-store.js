'use strict';
/* 导出模板库：三类报告（自评估 / 绿色专篇 / 审查报告）各自维护内置模板 + 用户上传模板。
   文件保存在 userData/docx-templates/<kind>/<templateId>/template.docx 与 meta.json。
   内置模板永远保留，自定义模板可设为当前使用，删除当前模板自动回退内置模板。 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ENGINE = require('./template-engine.js');

const KIND_DEFS = {
  self: { label: '自评估报告', builtinName: '内置自评估模板' },
  shenzhen: { label: '绿色专篇（设计阶段）', builtinName: '内置绿色专篇模板' },
  review: { label: '施工图审查报告', builtinName: '内置审查报告模板' }
};

function baseDir(userData) {
  return path.join(userData || '', 'docx-templates');
}
function kindDir(userData, kind) {
  if (!KIND_DEFS[kind]) throw new Error('未知的模板类型：' + String(kind || ''));
  return path.join(baseDir(userData), kind);
}
function activePath(userData) {
  return path.join(baseDir(userData), 'active.json');
}
function readActive(userData) {
  try {
    const j = JSON.parse(fs.readFileSync(activePath(userData), 'utf8'));
    return (j && typeof j === 'object') ? j : {};
  } catch (e) { return {}; }
}
function writeActive(userData, obj) {
  const p = activePath(userData);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj || {}, null, 2), 'utf8');
  fs.renameSync(tmp, p);
}
function safeName(raw, fallback) {
  let n = path.basename(String(raw || '')).replace(/\.docx$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
  if (!n) n = fallback || '自定义模板';
  return n.slice(0, 80);
}
function validId(id) {
  return typeof id === 'string' && /^[a-z0-9_]{4,60}$/i.test(id) && id !== 'builtin';
}
function metaPath(userData, kind, id) {
  return path.join(kindDir(userData, kind), id, 'meta.json');
}
function templatePath(userData, kind, id) {
  return path.join(kindDir(userData, kind), id, 'template.docx');
}
function readMeta(userData, kind, id) {
  try {
    const m = JSON.parse(fs.readFileSync(metaPath(userData, kind, id), 'utf8'));
    if (!m || typeof m !== 'object') return null;
    m.id = id;
    return m;
  } catch (e) { return null; }
}
function publicInfo(m, activeId) {
  const a = m.analysis || {};
  const sum = a.summary || {};
  const ai = (m.ai && typeof m.ai === 'object') ? {
    status: m.ai.status || '',
    model: m.ai.model || '',
    fields: m.ai.fields || 0,
    tables: m.ai.tables || 0,
    reason: m.ai.reason || '',
    error: m.ai.error || '',
    updatedAt: m.ai.updatedAt || 0
  } : null;
  return {
    id: m.id,
    name: m.name || '自定义模板',
    builtin: false,
    active: activeId === m.id,
    createdAt: m.createdAt || 0,
    size: m.size || 0,
    originalName: m.originalName || '',
    ai: ai,
    analysis: {
      summary: {
        placeholders: sum.placeholders || 0,
        supportedPlaceholders: sum.supportedPlaceholders || 0,
        fields: sum.fields || 0,
        clauseTables: sum.clauseTables || 0,
        clauseRows: sum.clauseRows || 0
      },
      placeholders: (a.placeholders || []).slice(0, 12),
      fields: (a.fields || []).slice(0, 20),
      clauseTables: a.clauseTables || 0,
      usable: !!a.usable
    }
  };
}
function listTemplates(userData, kind) {
  const def = KIND_DEFS[kind];
  if (!def) throw new Error('未知的模板类型：' + String(kind || ''));
  const activeId = readActive(userData)[kind] || 'builtin';
  const list = [{
    id: 'builtin',
    name: def.builtinName,
    builtin: true,
    active: activeId === 'builtin',
    analysis: { builtin: true, summary: {}, placeholders: [], fields: [], usable: true }
  }];
  let dirs = [];
  try { dirs = fs.readdirSync(kindDir(userData, kind), { withFileTypes: true }); } catch (e) { dirs = []; }
  const custom = [];
  dirs.forEach(function (de) {
    if (!de.isDirectory() || !validId(de.name)) return;
    if (!fs.existsSync(templatePath(userData, kind, de.name))) return;
    const m = readMeta(userData, kind, de.name);
    if (!m) return;
    custom.push(publicInfo(m, activeId));
  });
  custom.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  const existsActive = activeId === 'builtin' || custom.some(function (x) { return x.id === activeId; });
  if (!existsActive) {
    list[0].active = true;
    custom.forEach(function (x) { x.active = false; });
  }
  return list.concat(custom);
}
function activeIdOf(userData, kind) {
  const id = readActive(userData)[kind] || 'builtin';
  if (id === 'builtin') return 'builtin';
  if (validId(id) && fs.existsSync(templatePath(userData, kind, id)) && readMeta(userData, kind, id)) return id;
  return 'builtin';
}
function getActiveTemplate(userData, kind) {
  const def = KIND_DEFS[kind];
  if (!def) throw new Error('未知的模板类型：' + String(kind || ''));
  const id = activeIdOf(userData, kind);
  if (id === 'builtin') return { id: 'builtin', name: def.builtinName, builtin: true };
  const m = readMeta(userData, kind, id);
  return {
    id: id,
    name: (m && m.name) || '自定义模板',
    builtin: false,
    path: templatePath(userData, kind, id),
    analysis: (m && m.analysis) || null,
    aiMap: (m && m.aiMap) || null,
    ai: (m && m.ai) || null
  };
}
function listAll(userData) {
  const out = { ok: true, kinds: [], help: ENGINE.helpDocs() };
  Object.keys(KIND_DEFS).forEach(function (key) {
    const list = listTemplates(userData, key);
    const active = list.find(function (x) { return x.active; }) || list[0];
    out.kinds.push({
      key: key,
      label: KIND_DEFS[key].label,
      activeId: active.id,
      activeName: active.name,
      templates: list
    });
  });
  return out;
}
async function addTemplate(userData, kind, srcPath, displayName) {
  if (!KIND_DEFS[kind]) throw new Error('未知的模板类型：' + String(kind || ''));
  if (!srcPath || typeof srcPath !== 'string') throw new Error('没有选择模板文件');
  const src = path.resolve(srcPath);
  let st;
  try { st = fs.statSync(src); } catch (e) { throw new Error('模板文件不存在或无法读取'); }
  if (!st.isFile()) throw new Error('只能上传 .docx 文件');
  if (!/\.docx$/i.test(src)) throw new Error('仅支持 .docx 模板；.doc 请先在 Word 中另存为 .docx');
  if (st.size > 30 * 1024 * 1024) throw new Error('模板文件超过 30MB，请精简后再上传');
  if (st.size < 100) throw new Error('模板文件为空或已损坏');
  const buf = fs.readFileSync(src);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const kd = kindDir(userData, kind);
  fs.mkdirSync(kd, { recursive: true });
  /* 同一类报告下重复上传同一文件：直接复用已有模板，避免列表里堆重复项 */
  let existing = null;
  try {
    fs.readdirSync(kd, { withFileTypes: true }).forEach(function (de) {
      if (existing || !de.isDirectory() || !validId(de.name)) return;
      const m = readMeta(userData, kind, de.name);
      if (m && m.sha256 === sha256 && fs.existsSync(templatePath(userData, kind, de.name))) existing = m;
    });
  } catch (e) { }
  if (existing) {
    const info = publicInfo(existing, activeIdOf(userData, kind));
    return { ok: true, existed: true, template: info };
  }
  const analysis = await ENGINE.analyzeBuffer(buf);
  const id = 'tpl_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex');
  const dir = path.join(kd, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'template.docx'), buf);
  const meta = {
    id: id,
    name: safeName(displayName || path.basename(src), '自定义模板'),
    originalName: path.basename(src),
    createdAt: Date.now(),
    sha256: sha256,
    size: st.size,
    analysis: analysis,
    aiMap: null,
    ai: null
  };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  const info = publicInfo(meta, activeIdOf(userData, kind));
  return { ok: true, existed: false, template: info };
}
function setActive(userData, kind, id) {
  if (!KIND_DEFS[kind]) throw new Error('未知的模板类型：' + String(kind || ''));
  const want = (!id || id === 'builtin') ? 'builtin' : String(id);
  if (want !== 'builtin') {
    if (!validId(want) || !fs.existsSync(templatePath(userData, kind, want))) {
      throw new Error('模板不存在或已被删除');
    }
  }
  const map = readActive(userData);
  map[kind] = want;
  writeActive(userData, map);
  return { ok: true, active: getActiveTemplate(userData, kind) };
}
function removeTemplate(userData, kind, id) {
  if (!KIND_DEFS[kind]) throw new Error('未知的模板类型：' + String(kind || ''));
  if (!id || id === 'builtin') throw new Error('内置模板不能删除');
  if (!validId(id)) throw new Error('模板标识无效');
  const dir = path.join(kindDir(userData, kind), id);
  if (!fs.existsSync(dir)) throw new Error('模板不存在或已被删除');
  fs.rmSync(dir, { recursive: true, force: true });
  const map = readActive(userData);
  let reset = false;
  if (map[kind] === id) { map[kind] = 'builtin'; writeActive(userData, map); reset = true; }
  return { ok: true, activeReset: reset, active: getActiveTemplate(userData, kind) };
}
function buildTemplatePath(userData, kind, id) {
  if (!KIND_DEFS[kind] || !id || id === 'builtin' || !validId(id)) return '';
  const p = templatePath(userData, kind, id);
  return fs.existsSync(p) ? p : '';
}
function getTemplateMeta(userData, kind, id) {
  if (!KIND_DEFS[kind]) throw new Error('未知的模板类型：' + String(kind || ''));
  if (!id || id === 'builtin' || !validId(id)) return null;
  if (!fs.existsSync(templatePath(userData, kind, id))) return null;
  return readMeta(userData, kind, id);
}
function updateTemplateAi(userData, kind, id, aiInfo, aiMap) {
  if (!KIND_DEFS[kind]) throw new Error('未知的模板类型：' + String(kind || ''));
  if (!id || id === 'builtin' || !validId(id)) throw new Error('模板标识无效');
  const mp = metaPath(userData, kind, id);
  if (!fs.existsSync(mp)) throw new Error('模板不存在或已被删除');
  const m = readMeta(userData, kind, id);
  if (!m) throw new Error('模板信息损坏或无法读取');
  if (aiMap !== undefined) m.aiMap = aiMap || null;
  m.ai = aiInfo || null;
  const tmp = mp + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(m, null, 2), 'utf8');
  fs.renameSync(tmp, mp);
  return { ok: true, template: publicInfo(m, activeIdOf(userData, kind)) };
}

module.exports = {
  KIND_DEFS: KIND_DEFS,
  listTemplates: listTemplates,
  listAll: listAll,
  addTemplate: addTemplate,
  setActive: setActive,
  removeTemplate: removeTemplate,
  getActiveTemplate: getActiveTemplate,
  buildTemplatePath: buildTemplatePath,
  getTemplateMeta: getTemplateMeta,
  updateTemplateAi: updateTemplateAi
};