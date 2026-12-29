/* 规则出处审计：校验项目根 sources.json 与 app/rules.js、app/data.js、条文说明截图是否对得上。
   背景：rules.js 里的阈值/限值（30%、COP 限值、Ws 限值、LPD 目标值等）散落在代码注释里，
   标准换版或改条文时不知道要动哪里。sources.json 把每条规则的出处（标准 + 条款/表）、
   条文说明截图及其 sha256、data.js 条文文本指纹、复核日期登记下来，本脚本负责对账。

   跑法（项目根目录）：
     node test/audit-rules.js            审计：退出码 0 = 无错误（可带提示），1 = 有错误
     node test/audit-rules.js --map      按标准列出引用了它的规则条文（标准换版时定位要改哪几条）
     node test/audit-rules.js --rehash   人工复核完 sources.json 后，只重算 evidence[].sha256
                                         和 dataSha256 写回（不改日期、不改出处）

   校验项：
     1. schema / 日期格式 / 复核日期是否超期（默认 365 天，超期只提示不报错）
     2. standards 登记表：编号格式、名称、版本
     3. IMP_RULES 里每条条文都登记了出处，且没有多余条文；symbols 里的函数在 rules.js 里存在
     4. 每条规则的 sources[].std 都已登记，ref / note 不为空
     5. evidence 文件存在、路径在 app/ 下、sha256 与登记一致，且与 data.js 该条 txc 指向的截图一致
     6. dataSha256 与 data.js 该条 title + '\n' + ex 的 sha256 一致（条文文本被改过会报错）
     7. rules.js 代码里出现的标准编号都已在 standards 登记（含年份核对）
     8. standards 里登记了但没有规则引用的标准只提示
     9. referencedStandards（条文说明引用、无本地阈值的标准）：编号带年份、status/日期/clauses 合法，
        replacedBy 指向已登记标准，且不得与 standards 重复（可选字段，不写不报错） */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA = 'gb-rule-sources/1';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STD_KEY_RE = /^(?:GB\/T|GB|JGJ\/T|JGJ|DB\d*)\s?\d+(?:-\d{4})?$/;
const HEX64_RE = /^[0-9a-f]{64}$/;

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

/* data.js 该条条文文本指纹：title + '\n' + ex（UTF-8） */
function clauseHash(c) { return sha256(Buffer.from(String(c.title || '') + '\n' + (Array.isArray(c.ex) ? c.ex.join('\n') : String(c.ex || '')), 'utf8')); }

function loadData(root) {
  const data = require('./load-app-data.js').loadData(root);
  const byId = {};
  (data.clauses || []).forEach(function (c) { if (c && c.id) byId[c.id] = c; });
  return { raw: data, byId: byId };
}

function parseYMD(s) {
  if (!DATE_RE.test(String(s || ''))) return null;
  const p = String(s).split('-').map(Number);
  const t = Date.UTC(p[0], p[1] - 1, p[2]);
  const d = new Date(t);
  if (d.getUTCFullYear() !== p[0] || d.getUTCMonth() !== p[1] - 1 || d.getUTCDate() !== p[2]) return null;
  return t;
}
function localDate(d) {
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function daysFromTo(a, b) { return Math.round((parseYMD(b) - parseYMD(a)) / 86400000); }

/* rules.js 里写死的标准编号（去掉年份后按「GB 50189」这种基准编号归并） */
function scanStdInRules(rulesSrc) {
  const found = new Map();
  const re = /(GB\s*\/\s*T|GB|JGJ\s*\/\s*T|JGJ)\s*(\d{2,5})(?:\s*[-—–]\s*(\d{4}))?/g;
  let m;
  while ((m = re.exec(rulesSrc))) {
    const base = m[1].replace(/\s+/g, '') + ' ' + m[2];
    if (!found.has(base)) found.set(base, new Set());
    if (m[3]) found.get(base).add(m[3]);
  }
  return found;
}

function audit(opts) {
  opts = opts || {};
  const root = opts.root || path.join(__dirname, '..');
  const srcPath = opts.sourcesPath || path.join(root, 'sources.json');
  const now = opts.now instanceof Date ? opts.now : new Date();
  const today = localDate(now);
  const errors = [], warnings = [], stats = { coverage: '0/0', ruleCount: 0, evidence: 0, hashOk: 0, dataOk: 0,
    refStdCount: 0, refStdCurrent: 0, refStdReplaced: 0, refStdUpcoming: 0 };
  const E = function (m) { errors.push(m); };
  const W = function (m) { warnings.push(m); };

  let src = null;
  try { src = JSON.parse(fs.readFileSync(srcPath, 'utf8')); }
  catch (e) { return { errors: ['sources.json 读取/解析失败：' + (e && e.message || e)], warnings: warnings, stats: stats }; }

  if (src.schema !== SCHEMA) E('schema 应为 ' + SCHEMA + '，实际：' + src.schema);

  const maxAge = Number(src.reviewMaxAgeDays) > 0 ? Number(src.reviewMaxAgeDays) : 365;
  if (!parseYMD(src.reviewedAt)) E('顶层 reviewedAt 缺失或不是合法日期（YYYY-MM-DD）：' + src.reviewedAt);
  else {
    const age = daysFromTo(src.reviewedAt, today);
    if (age < 0) E('顶层 reviewedAt 晚于今天：' + src.reviewedAt);
    else if (age > maxAge) W('顶层复核日期 ' + src.reviewedAt + ' 已超过 ' + maxAge + ' 天，请复核各条出处是否仍为现行版本');
  }
  if (src.updatedAt != null && !parseYMD(src.updatedAt)) E('顶层 updatedAt 不是合法日期：' + src.updatedAt);

  /* ---- standards 登记表 ---- */
  const stds = src.standards && typeof src.standards === 'object' && !Array.isArray(src.standards) ? src.standards : {};
  const stdKeys = Object.keys(stds);
  if (!stdKeys.length) E('standards 缺失或为空');
  stdKeys.forEach(function (k) {
    const v = stds[k] || {};
    if (v.kind === 'internal') { if (!String(v.name || '').trim()) E('内部口径缺 name：' + k); return; }
    if (!STD_KEY_RE.test(k)) E('标准编号格式不合法：' + k);
    if (!String(v.name || '').trim()) E('标准缺 name：' + k);
    if (!String(v.edition || '').trim()) E('标准缺 edition（所用版本）：' + k);
  });

  /* ---- rules.js / data.js ---- */
  let rulesSrc = '';
  try {
    const rulesMain = fs.readFileSync(path.join(root, 'app', 'rules.js'), 'utf8');
    const rulesDir = path.join(root, 'app', 'rules');
    const parts = [];
    if (fs.existsSync(rulesDir)) {
      fs.readdirSync(rulesDir).filter(function (f) { return /\.js$/i.test(f); }).sort().forEach(function (f) {
        parts.push(fs.readFileSync(path.join(rulesDir, f), 'utf8'));
      });
    }
    rulesSrc = [rulesMain].concat(parts).join('\n');
  } catch (e) { E('读不到 app/rules.js：' + (e && e.message || e)); }
  let DATA = { byId: {} };
  try { DATA = loadData(root); }
  catch (e) { E('app/data.js 解析失败：' + (e && e.message || e)); }

  /* ---- referencedStandards：条文说明引用、无本地阈值的标准（只作出处与联网核查清单） ---- */
  const refStds = (src.referencedStandards == null) ? {} : src.referencedStandards;
  const refKeys = [];
  if (src.referencedStandards != null && (typeof refStds !== 'object' || Array.isArray(refStds))) {
    E('referencedStandards 应为对象');
  } else {
    Object.keys(refStds).forEach(function (k) {
      refKeys.push(k);
      const v = refStds[k] || {};
      const tag = '引用标准 ' + k + '：';
      if (!/-\d{4}$/.test(k) || !STD_KEY_RE.test(k)) E(tag + '标准编号格式不合法（应为 GB 25502-2024 这种带年份的编号）');
      if (Object.prototype.hasOwnProperty.call(stds, k)) E(tag + '同时登记在 standards 和 referencedStandards，二选一');
      if (!String(v.name || '').trim()) E(tag + '缺 name');
      if (['current', 'replaced', 'upcoming'].indexOf(v.status) < 0) E(tag + 'status 只能是 current / replaced / upcoming，实际：' + v.status);
      if (!Array.isArray(v.clauses) || !v.clauses.length) E(tag + '缺 clauses（引用的条文号）');
      else v.clauses.forEach(function (id) {
        if (!/^\d+\.\d+\.\d+$/.test(String(id))) E(tag + 'clauses 条文号不合法：' + id);
        else if (Object.keys(DATA.byId).length && !DATA.byId[id]) E(tag + 'clauses 里的条文在 app/data.js 中不存在：' + id);
      });
      if (!parseYMD(v.checkedAt)) E(tag + 'checkedAt 缺失或不是合法日期（YYYY-MM-DD）：' + v.checkedAt);
      else if (parseYMD(v.checkedAt) > parseYMD(today)) E(tag + 'checkedAt 晚于今天：' + v.checkedAt);
      if (v.effectiveDate != null && !parseYMD(v.effectiveDate)) E(tag + 'effectiveDate 不是合法日期：' + v.effectiveDate);
      ['replaces', 'replacedBy'].forEach(function (fld) {
        if (v[fld] == null) return;
        if (!Array.isArray(v[fld]) || !v[fld].length) { E(tag + fld + ' 应为非空数组'); return; }
        v[fld].forEach(function (x) {
          if (!STD_KEY_RE.test(String(x || ''))) E(tag + fld + ' 里的标准号不合法：' + x);
        });
      });
      if (v.status === 'replaced' && (!Array.isArray(v.replacedBy) || !v.replacedBy.length)) E(tag + 'status 为 replaced 时必须写 replacedBy');
      if (v.status === 'upcoming' && v.effectiveDate == null) E(tag + 'status 为 upcoming 时必须写 effectiveDate');
      if (v.note != null && typeof v.note !== 'string') E(tag + 'note 应为字符串');
    });
    refKeys.forEach(function (k) {
      ((refStds[k] || {}).replacedBy || []).forEach(function (t) {
        if (refKeys.indexOf(t) < 0 && !Object.prototype.hasOwnProperty.call(stds, t))
          E('引用标准 ' + k + ' 的 replacedBy 指向未登记的标准：' + t);
      });
    });
  }
  stats.refStdCount = refKeys.length;
  stats.refStdCurrent = refKeys.filter(function (k) { return refStds[k] && refStds[k].status === 'current'; }).length;
  stats.refStdReplaced = refKeys.filter(function (k) { return refStds[k] && refStds[k].status === 'replaced'; }).length;
  stats.refStdUpcoming = refKeys.filter(function (k) { return refStds[k] && refStds[k].status === 'upcoming'; }).length;

  const impM = rulesSrc.match(/var\s+IMP_RULES\s*=\s*\{([\s\S]*?)\}/);
  const impIds = impM ? Array.from(impM[1].matchAll(/'(\d+\.\d+\.\d+)'\s*:/g)).map(function (m) { return m[1]; }) : [];
  if (!impIds.length) E('未能从 app/rules.js 解析 IMP_RULES');

  const rules = Array.isArray(src.rules) ? src.rules : [];
  if (!rules.length) E('rules 缺失或为空');
  stats.ruleCount = rules.length;
  const seen = new Set();

  rules.forEach(function (r) {
    const id = r && r.clause;
    if (!/^\d+\.\d+\.\d+$/.test(String(id))) { E('规则条文号不合法：' + id); return; }
    if (seen.has(id)) E('规则重复登记：' + id);
    seen.add(id);
    const tag = id + '：';
    if (!String(r.title || '').trim()) E(tag + '缺 title');

    /* 日期 */
    if (!parseYMD(r.reviewedAt)) E(tag + 'reviewedAt 缺失或不是合法日期（YYYY-MM-DD）：' + r.reviewedAt);
    else {
      const age = daysFromTo(r.reviewedAt, today);
      if (age < 0) E(tag + 'reviewedAt 晚于今天：' + r.reviewedAt);
      else if (age > maxAge) W(id + ' 复核日期 ' + r.reviewedAt + ' 已超过 ' + maxAge + ' 天，请复核出处');
      if (parseYMD(src.updatedAt) && r.reviewedAt > src.updatedAt) E(tag + 'reviewedAt 晚于顶层 updatedAt（' + r.reviewedAt + ' > ' + src.updatedAt + '）');
    }

    /* symbols：对应 rules.js 的函数 */
    if (!Array.isArray(r.symbols) || !r.symbols.length) E(tag + '缺 symbols（对应 rules.js 的函数名）');
    else r.symbols.forEach(function (s) {
      if (!/^[A-Za-z_$][\w$]*$/.test(String(s))) { E(tag + '符号名不合法：' + s); return; }
      if (rulesSrc && !new RegExp('function\\s+' + s.replace(/\$/g, '\\$') + '\\s*\\(').test(rulesSrc)) E(tag + 'symbols 里的函数在 rules.js 里找不到定义：' + s);
    });

    /* sources：标准 + 条款/表 + 取用了什么 */
    if (!Array.isArray(r.sources) || !r.sources.length) E(tag + '缺 sources（标准 + 条款/表）');
    else r.sources.forEach(function (s, i) {
      if (!s || !String(s.std || '').trim()) { E(tag + 'sources[' + i + '] 缺 std'); return; }
      if (!Object.prototype.hasOwnProperty.call(stds, s.std)) E(tag + 'sources 引用了未登记的标准：' + s.std);
      if (!String(s.ref || '').trim()) E(tag + 'sources[' + i + '] 缺 ref（条款/表号）');
      if (!String(s.note || '').trim()) E(tag + 'sources[' + i + '] 缺 note（取用了什么数值/口径）');
    });

    /* evidence：条文说明截图 + sha256 */
    const c = DATA.byId[id];
    if (!c) E(tag + '在 app/data.js 的 clauses 里不存在');
    let evidenceList = Array.isArray(r.evidence) ? r.evidence : [];
    if (!evidenceList.length) E(tag + '缺 evidence（条文说明截图）');
    evidenceList.forEach(function (ev, i) {
      stats.evidence++;
      const rel = ev && ev.path;
      if (!rel || typeof rel !== 'string' || !/^app[\\/]/.test(rel) || rel.indexOf('..') >= 0) { E(tag + 'evidence[' + i + '] 路径不合法：' + rel); return; }
      const abs = path.join(root, rel);
      if (!fs.existsSync(abs)) { E(tag + '证据文件不存在：' + rel); return; }
      const got = sha256(fs.readFileSync(abs));
      if (!HEX64_RE.test(String(ev.sha256 || ''))) E(tag + 'evidence sha256 缺失或格式不对：' + rel);
      else if (ev.sha256 !== got) E(tag + '证据文件指纹不一致（文件变过？复核后跑 node test/audit-rules.js --rehash）：' + rel);
      else stats.hashOk++;
    });
    if (c && c.txc) {
      /* data.js 里 txc 是数组（如 ["c/9.2.10_1.webp"]）：逐张核对，不能 String() 后拿逗号拼起来的串去比 */
      const txcs = Array.isArray(c.txc) ? c.txc : [c.txc];
      txcs.forEach(function (t) {
        const want = 'app/tx/' + String(t).replace(/\\/g, '/');
        if (!evidenceList.some(function (ev) { return ev && String(ev.path || '').replace(/\\/g, '/') === want; }))
          E(tag + 'evidence 里没有 data.js 该条登记的条文说明截图：' + want);
      });
    }

    /* dataSha256：data.js 条文文本指纹 */
    if (c) {
      const wantH = clauseHash(c);
      if (!HEX64_RE.test(String(r.dataSha256 || ''))) E(tag + '缺 dataSha256');
      else if (r.dataSha256 !== wantH) E(tag + 'dataSha256 与 data.js 条文（title+tx）不一致：条文文本被改过，需复核出处后 --rehash');
      else stats.dataOk++;
    }
  });

  /* ---- 覆盖率：IMP_RULES 每条都要有出处 ---- */
  const missing = impIds.filter(function (id) { return !seen.has(id); });
  const extra = Array.from(seen).filter(function (id) { return impIds.indexOf(id) < 0; });
  if (impIds.length) stats.coverage = (impIds.length - missing.length) + '/' + impIds.length;
  if (impIds.length && missing.length) E('IMP_RULES 有 ' + missing.length + ' 条条文未登记出处：' + missing.join('、'));
  if (extra.length) E('sources.json 登记了 IMP_RULES 之外的条文：' + extra.join('、'));

  /* ---- rules.js 代码里引用的标准都要在 standards 登记 ---- */
  const found = scanStdInRules(rulesSrc);
  const regExt = stdKeys.filter(function (k) { return !(stds[k] && stds[k].kind === 'internal'); }).map(function (k) {
    const mm = k.match(/^(.*?)-(\d{4})$/);
    return { key: k, base: mm ? mm[1] : k, year: mm ? mm[2] : '' };
  });
  found.forEach(function (years, base) {
    const hit = regExt.filter(function (x) { return x.base === base; });
    if (!hit.length) { E('rules.js 引用了未登记的标准：' + base + (years.size ? '（' + Array.from(years).join('/') + '）' : '')); return; }
    years.forEach(function (y) {
      if (!hit.some(function (x) { return x.year === y; })) E('rules.js 引用了 ' + base + '-' + y + '，standards 只登记了：' + hit.map(function (x) { return x.key; }).join('、'));
    });
  });

  /* ---- 登记了但没有规则引用的标准（只提示） ---- */
  const used = new Set();
  rules.forEach(function (r) { (r.sources || []).forEach(function (s) { if (s && s.std) used.add(s.std); }); });
  stdKeys.forEach(function (k) {
    if (stds[k] && stds[k].kind === 'internal') return;
    if (!used.has(k)) W('standards 登记了但没有规则引用：' + k);
  });

  stats.stdCount = stdKeys.length;
  stats.stdInternal = stdKeys.filter(function (k) { return stds[k] && stds[k].kind === 'internal'; }).length;
  stats.reviewedAt = src.reviewedAt || '';
  stats.today = today;
  return { errors: errors, warnings: warnings, stats: stats };
}

/* 只重算指纹，不碰日期和出处 */
function rehash(root, srcPath) {
  root = root || path.join(__dirname, '..');
  srcPath = srcPath || path.join(root, 'sources.json');
  const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
  const DATA = loadData(root);
  const errs = [];
  let n = 0, m = 0;
  (src.rules || []).forEach(function (r) {
    (r.evidence || []).forEach(function (ev) {
      const abs = path.join(root, String(ev.path || ''));
      if (!ev.path || !fs.existsSync(abs)) { errs.push(r.clause + ' 证据文件不存在：' + ev.path); return; }
      ev.sha256 = sha256(fs.readFileSync(abs)); n++;
    });
    const c = DATA.byId[r.clause];
    if (!c) { errs.push(r.clause + ' 在 app/data.js 中不存在'); return; }
    r.dataSha256 = clauseHash(c); m++;
  });
  if (errs.length) return { ok: false, errors: errs, n: n, m: m };
  fs.writeFileSync(srcPath, JSON.stringify(src, null, 2) + '\n', 'utf8');
  return { ok: true, errors: [], n: n, m: m };
}

function main() {
  const args = process.argv.slice(2);
  if (args.indexOf('--map') >= 0) {
    const src = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sources.json'), 'utf8'));
    console.log('标准 → 规则条文（换版时按此定位要改的规则）');
    Object.keys(src.standards || {}).forEach(function (k) {
      const st = src.standards[k] || {};
      const ids = (src.rules || []).filter(function (r) { return (r.sources || []).some(function (s) { return s && s.std === k; }); }).map(function (r) { return r.clause; });
      console.log('  ' + k + '  [' + (st.name || '') + (st.edition ? '，' + st.edition : '') + '] → ' + (ids.length ? ids.join('、') : '（无规则引用）'));
    });
    const ref = src.referencedStandards || {};
    const rk = Object.keys(ref);
    if (rk.length) {
      console.log('\n条文说明引用的标准（无本地阈值判定，只登记换版核查）');
      const ST = { current: '现行', replaced: '已被代替', upcoming: '已发布未实施' };
      rk.forEach(function (k) {
        const v = ref[k] || {};
        console.log('  ' + k + '  [' + (v.name || '') + '，' + (ST[v.status] || v.status || '') +
          (v.effectiveDate ? '，实施 ' + v.effectiveDate : '') + '] → 条文说明：' + ((v.clauses || []).join('、') || '—'));
      });
    }
    return;
  }
  if (args.indexOf('--rehash') >= 0) {
    const r = rehash();
    if (!r.ok) { console.log('重算失败：\n  ' + r.errors.join('\n  ')); process.exit(1); }
    console.log('已重算并写回 sources.json：证据文件 ' + r.n + ' 个 sha256，条文指纹 ' + r.m + ' 条。');
    console.log('注意：--rehash 只更新指纹，不代表复核过；请确认 diff 后再提交。');
    return;
  }
  const r = audit();
  const s = r.stats;
  console.log('规则出处审计（sources.json）');
  console.log('  复核日期：' + (s.reviewedAt || '—') + '（今天 ' + s.today + '）');
  console.log('  规则：' + s.ruleCount + ' 条；IMP_RULES 覆盖 ' + s.coverage);
  console.log('  标准登记：' + s.stdCount + ' 项（其中内部口径 ' + s.stdInternal + ' 项）');
  console.log('  引用标准登记：' + s.refStdCount + ' 项（现行 ' + s.refStdCurrent + ' / 已代替 ' + s.refStdReplaced + ' / 未实施 ' + s.refStdUpcoming + '）');
  console.log('  证据文件：' + s.evidence + ' 个，sha256 一致 ' + s.hashOk);
  console.log('  data.js 条文指纹一致：' + s.dataOk + ' 条');
  r.warnings.forEach(function (w) { console.log('  WARN  ' + w); });
  r.errors.forEach(function (e) { console.log('  ERROR ' + e); });
  console.log(r.errors.length ? '\n结果：不通过（' + r.errors.length + ' 个错误）' : '\n结果：通过（' + r.warnings.length + ' 条提示）');
  process.exit(r.errors.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { audit: audit, rehash: rehash, clauseHash: clauseHash, sha256: sha256 };