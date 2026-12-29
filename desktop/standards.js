'use strict';
/* 标准包注册表：每个规范在 app/standards/<stdId>/manifest.json 登记显示名与加载脚本。
   当前内置 GB/T 50378-2019（2024 年版）与 GB/T 50878-2013 两个标准包，其余规范按同一格式扩展。 */

const fs = require('fs');
const path = require('path');

const DEFAULT_STD_ID = 'gb50378-2024';
const DEFAULT_STD = {
  id: DEFAULT_STD_ID,
  name: 'GB/T 50378-2019（2024年版）· 预评价',
  shortName: 'GB/T 50378',
  title: '绿色建筑评价标准',
  scripts: ['data.js', 'rules.js', 'report-io.js', 'sz-measures.js'],
  dataParts: ['data/meta.js', 'data/ch04.js', 'data/ch05.js', 'data/ch06.js', 'data/ch07.js', 'data/ch08.js', 'data/ch09.js'],
  ruleParts: ['rules/05-acoustics.js', 'rules/05-lighting.js', 'rules/05-hvac-thermal.js', 'rules/05-thermal-daylight.js', 'rules/05-indoor-air.js',
    'rules/05-envelope-window.js', 'rules/06-community-services.js', 'rules/08-site-822.js', 'rules/07-envelope-energy.js',
    'rules/07-hvac-system.js', 'rules/07-import-state.js', 'rules/07-equipment-726.js', 'rules/08-water-sponge.js',
    'rules/07-water-7210.js', 'rules/07-728.js', 'rules/09-renewable.js', 'rules/apply-import.js'],
  appParts: ['snippets-50378.js'],
  docSignatures: ['GB/T 50378-2019', 'GB/T 50378', '50378-2019', '绿色建筑评价标准']
};
/* 尚未安装标准包时也用于识别明显的跨规范 Word 报告，避免把 50878 报告按 50378 解析；
   已安装但老 manifest 未写 docSignatures 时也用它兜底。 */
const KNOWN_EXTRA = {
  'gb50878-2013': {
    id: 'gb50878-2013',
    name: 'GB/T 50878-2013（绿色工业建筑评价标准）',
    shortName: 'GB/T 50878',
    title: '绿色工业建筑评价标准',
    docSignatures: ['GB/T 50878-2013', 'GB/T 50878', '50878-2013', '绿色工业建筑评价标准']
  }
};

function safeStdId(id) {
  const s = String(id || '').trim();
  return /^[a-z0-9][a-z0-9_-]{2,60}$/i.test(s) ? s : '';
}

function safeScriptPath(rel) {
  const s = String(rel || '').trim().replace(/\\/g, '/');
  if (!s || s.startsWith('/') || s.includes('\0')) return '';
  const parts = s.split('/');
  if (parts.some(function (p) { return !p || p === '.' || p === '..'; })) return '';
  if (!/\.js$/i.test(s)) return '';
  return s;
}

function normalizeManifest(raw, fallbackId) {
  if (!raw || typeof raw !== 'object') return null;
  const id = safeStdId(raw.id || fallbackId);
  if (!id) return null;
  const scripts = [];
  (Array.isArray(raw.scripts) ? raw.scripts : []).forEach(function (x) {
    const s = safeScriptPath(x);
    if (s && scripts.indexOf(s) < 0) scripts.push(s);
  });
  if (!scripts.length) scripts.push.apply(scripts, DEFAULT_STD.scripts);
  if (id === DEFAULT_STD_ID) {
    /* 50378 首批脚本保持根路径，既有测试和审计路径不回归 */
    DEFAULT_STD.scripts.forEach(function (s) { if (scripts.indexOf(s) < 0) scripts.push(s); });
  }
  const main = raw.main && safeScriptPath(raw.main) ? safeScriptPath(raw.main) : '';
  const dataParts = [];
  (Array.isArray(raw.dataParts) ? raw.dataParts : []).forEach(function (x) {
    const s = safeScriptPath(x);
    if (s && dataParts.indexOf(s) < 0) dataParts.push(s);
  });
  if (!dataParts.length && id === DEFAULT_STD_ID) dataParts.push.apply(dataParts, DEFAULT_STD.dataParts);
  const ruleParts = [];
  (Array.isArray(raw.ruleParts) ? raw.ruleParts : []).forEach(function (x) {
    const s = safeScriptPath(x);
    if (s && ruleParts.indexOf(s) < 0) ruleParts.push(s);
  });
  if (!ruleParts.length && id === DEFAULT_STD_ID) ruleParts.push.apply(ruleParts, DEFAULT_STD.ruleParts);
  const appParts = [];
  (Array.isArray(raw.appParts) ? raw.appParts : []).forEach(function (x) {
    const s = safeScriptPath(x);
    if (s && appParts.indexOf(s) < 0) appParts.push(s);
  });
  if (!appParts.length && id === DEFAULT_STD_ID) appParts.push.apply(appParts, DEFAULT_STD.appParts);
  const industrialParts = [];
  (Array.isArray(raw.industrialParts) ? raw.industrialParts : []).forEach(function (x) {
    const s = safeScriptPath(x);
    if (s && industrialParts.indexOf(s) < 0) industrialParts.push(s);
  });
  const docSignatures = [];
  (Array.isArray(raw.docSignatures) ? raw.docSignatures : []).forEach(function (x) {
    const s = String(x || '').trim();
    if (s && docSignatures.indexOf(s) < 0) docSignatures.push(s);
  });
  /* 老 manifest 没写特征时，默认规范保留 50378 原有识别能力 */
  if (!docSignatures.length && id === DEFAULT_STD_ID) docSignatures.push.apply(docSignatures, DEFAULT_STD.docSignatures);
  return {
    id: id,
    name: String(raw.name || raw.title || id).trim(),
    shortName: String(raw.shortName || raw.name || id).trim(),
    title: String(raw.title || raw.name || '').trim(),
    scripts: scripts,
    dataParts: dataParts,
    ruleParts: ruleParts,
    appParts: appParts,
    industrialParts: industrialParts,
    main: main,
    docSignatures: docSignatures
  };
}

function standardsDir(appDir) {
  return path.join(appDir || '', 'standards');
}

let _cache = { dir: '', time: 0, map: new Map() };
function loadMap(appDir) {
  const dir = standardsDir(appDir);
  /* 开发模式下每个进程只服务一个 app 目录，简单缓存即可 */
  if (_cache.dir === dir && _cache.map.size) return _cache.map;
  const map = new Map();
  try {
    const names = fs.readdirSync(dir, { withFileTypes: true });
    names.forEach(function (de) {
      if (!de.isDirectory()) return;
      const id = safeStdId(de.name);
      if (!id) return;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(dir, de.name, 'manifest.json'), 'utf8'));
        const m = normalizeManifest(raw, id);
        if (m) map.set(m.id, m);
      } catch (e) { }
    });
  } catch (e) { }
  if (!map.has(DEFAULT_STD_ID)) map.set(DEFAULT_STD_ID, normalizeManifest(DEFAULT_STD, DEFAULT_STD_ID));
  _cache = { dir: dir, map: map };
  return map;
}

function list(appDir) {
  const map = loadMap(appDir);
  return Array.from(map.values()).sort(function (a, b) {
    if (a.id === DEFAULT_STD_ID) return -1;
    if (b.id === DEFAULT_STD_ID) return 1;
    return a.id.localeCompare(b.id);
  }).map(function (m) {
    return { id: m.id, name: m.name, shortName: m.shortName, title: m.title, scripts: m.scripts.slice(), dataParts: (m.dataParts || []).slice(), ruleParts: (m.ruleParts || []).slice(), appParts: (m.appParts || []).slice(), industrialParts: (m.industrialParts || []).slice(), main: m.main || '' };
  });
}

function get(appDir, stdId) {
  const id = safeStdId(stdId);
  if (!id) return null;
  return loadMap(appDir).get(id) || null;
}

function normalizeId(appDir, stdId) {
  return get(appDir, stdId) ? safeStdId(stdId) : DEFAULT_STD_ID;
}

/* 解析 .gbr 顶层 stdId：老文件缺省按 50378；明确写了未知规范时报错，不静默降级 */
function reportInfo(text, appDir) {
  let d;
  try { d = JSON.parse(String(text || '')); } catch (e) {
    return { ok: false, error: '不是有效的 .gbr 项目文件（JSON 解析失败）' };
  }
  if (!d || typeof d !== 'object' || d.app !== 'gbrpt') {
    return { ok: false, error: '不是本系统的项目文件（.gbr）' };
  }
  let sid = DEFAULT_STD_ID;
  if (typeof d.stdId === 'string' && d.stdId.trim()) {
    const raw = d.stdId.trim();
    if (!safeStdId(raw)) return { ok: false, error: '报告文件里的规范标识无效：' + raw.slice(0, 60) };
    if (!get(appDir, raw)) {
      return { ok: false, error: '这份报告属于尚未安装的规范：' + raw + '，当前版本无法打开' };
    }
    sid = raw;
  } else if (get(appDir, DEFAULT_STD_ID) === null) {
    return { ok: false, error: '缺少默认规范包' };
  }
  return { ok: true, stdId: sid, data: d };
}

/* 备份列表只读文件开头判断所属规范（老备份没有 stdId 默认 50378） */
function peekStdIdFromText(head) {
  const m = /"stdId"\s*:\s*"([^"]+)"/.exec(String(head || ''));
  if (m) {
    const id = safeStdId(m[1]);
    if (id) return id;
  }
  return DEFAULT_STD_ID;
}

/* 规范特征比较前折叠空白/斜杠、统一连字符与大小写，兼容“GB/T 50378”“GB／T 50378—2019”等写法 */
function foldSigText(s) {
  return String(s || '').toLowerCase()
    .replace(/[\s\u00a0]+/g, '')
    .replace(/[—–−]/g, '-')
    .replace(/[／/]/g, '');
}

/* 已安装规范优先用 manifest.docSignatures；老 manifest 缺字段时回退默认规范 / KNOWN_EXTRA。
   未安装的 KNOWN_EXTRA 也参与识别，用于拦截明显的跨规范报告。 */
function signatureCandidates(appDir) {
  const map = loadMap(appDir);
  const out = [];
  map.forEach(function (m) {
    let sigs = m.docSignatures && m.docSignatures.length ? m.docSignatures.slice() : [];
    if (!sigs.length && KNOWN_EXTRA[m.id] && KNOWN_EXTRA[m.id].docSignatures) sigs = KNOWN_EXTRA[m.id].docSignatures.slice();
    if (!sigs.length && m.id === DEFAULT_STD_ID) sigs = DEFAULT_STD.docSignatures.slice();
    if (!sigs.length) return;
    out.push({ stdId: m.id, name: m.name, known: true, installed: true, sigs: sigs });
  });
  Object.keys(KNOWN_EXTRA).forEach(function (id) {
    if (map.has(id)) return;
    const k = KNOWN_EXTRA[id];
    const sigs = (k.docSignatures || []).slice();
    if (!sigs.length) return;
    out.push({ stdId: k.id, name: k.name, known: true, installed: false, sigs: sigs });
  });
  /* 同一位置命中多个规范时优先具体标准包（非默认规范），默认规范最后，保持原有 50878 优先的兜底行为 */
  return out.sort(function (a, b) {
    const ad = a.stdId === DEFAULT_STD_ID ? 1 : 0;
    const bd = b.stdId === DEFAULT_STD_ID ? 1 : 0;
    return ad - bd || a.stdId.localeCompare(b.stdId);
  });
}

function earliestSignatureIndex(foldedText, sigs) {
  let best = -1;
  (sigs || []).forEach(function (sig) {
    const f = foldSigText(sig);
    if (!f) return;
    const i = foldedText.indexOf(f);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  });
  return best;
}

function detectedInfo(c) {
  return { stdId: c.stdId, name: c.name, known: true, installed: !!c.installed };
}

/* Word/PDF 报告的规范特征识别：按已安装规范的 docSignatures 动态匹配，返回 { stdId, name, known, installed } */
function detectDocStandard(text, appDir) {
  const s = String(text || '');
  if (!s) return { stdId: '', name: '', known: false };
  const cands = signatureCandidates(appDir);
  /* 编号优先于名称：先只在标准编号特征里按最早命中判定；没有编号命中时再按完整标准名称判定。
     避免“绿色工业建筑”这类正文描述词把 50378 报告误判成 50878。 */
  function pickIn(folded, numbersOnly) {
    let picked = null, pickedIdx = -1;
    cands.forEach(function (c) {
      const sigs = (c.sigs || []).filter(function (sig) { return numbersOnly ? /\d{4,}/.test(sig) : !/\d{4,}/.test(sig); });
      const idx = earliestSignatureIndex(folded, sigs);
      if (idx >= 0 && (picked === null || idx < pickedIdx)) { picked = c; pickedIdx = idx; }
    });
    return picked;
  }
  /* 先看标题/封面区域：编号命中优先，其次完整标准名称；多个编号同时出现以更靠前的为准 */
  const headFold = foldSigText(s.slice(0, 5000));
  const headPicked = pickIn(headFold, true) || pickIn(headFold, false);
  if (headPicked) return detectedInfo(headPicked);
  /* 正文里再兜底：只有唯一一个规范出现时才认，避免正文引用其它标准造成误判 */
  const fullFold = foldSigText(s);
  const hits = cands.filter(function (c) { return earliestSignatureIndex(fullFold, c.sigs) >= 0; });
  if (hits.length === 1) return detectedInfo(hits[0]);
  return { stdId: '', name: '', known: false };
}

/* 保存对话框默认文件名：按规范和项目名生成，清理 Windows 文件名非法字符与首尾点/空格 */
function defaultReportFileName(stdId, projectName) {
  const sid = safeStdId(stdId) || DEFAULT_STD_ID;
  const base = sid === 'gb50878-2013' ? '绿色工业建筑自评估' : '绿色建筑自评估';
  let name = String(projectName || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 80)
    .replace(/[. ]+$/g, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = '';
  return (name ? name + '-' : '') + base + '.gbr';
}

module.exports = {
  DEFAULT_STD_ID: DEFAULT_STD_ID,
  DEFAULT_STD: DEFAULT_STD,
  KNOWN_EXTRA: KNOWN_EXTRA,
  list: list,
  get: get,
  normalizeId: normalizeId,
  reportInfo: reportInfo,
  peekStdIdFromText: peekStdIdFromText,
  detectDocStandard: detectDocStandard,
  defaultReportFileName: defaultReportFileName
};