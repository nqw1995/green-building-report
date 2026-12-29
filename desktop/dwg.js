/* DWG/DXF 文字抽取（离线，本机解析）
   - 用 @mlightcad/libredwg-web（libredwg 的 WASM 版）读实体，只取 TEXT / MTEXT / ATTDEF
   - 把「房间或场所 / 照度标准值 / 功率密度限值 / UGR / U0 / Ra」这类表按列坐标还原成
     一行一间房、Tab 分隔：房名 + 照度规范 + 照度设计 + LPD规范 + LPD设计 + UGR + U0 + Ra
   - 其余文字按行拼起来，供条文关键字检索
*/
const fs = require('fs');
const path = require('path');
const TEXT_ENCODING = require('./text-encoding.js');

let _lib = null;
let _libP = null;
function resetLib() { _lib = null; _libP = null; }
async function lib() {
  if (_lib) return _lib;
  /* 并发调用 create() 同一 WASM 模块会互相踩状态；缓存初始化 Promise，失败后清掉以便下次重试 */
  if (!_libP) {
    _libP = (async function () {
      const mod = await import('@mlightcad/libredwg-web');
      let wasmDir = path.join(__dirname, 'node_modules', '@mlightcad', 'libredwg-web', 'wasm') + path.sep;
      if (wasmDir.indexOf('app.asar' + path.sep) >= 0) {
        const unpacked = wasmDir.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
        if (fs.existsSync(unpacked)) wasmDir = unpacked;
      }
      const L = await mod.LibreDwg.create(wasmDir);
      _lib = L;
      return L;
    })().catch(function (e) { _lib = null; _libP = null; throw e; });
  }
  return _libP;
}

/* 去掉 CAD 的格式控制码：\P 换行、\C..; 颜色、\f..; 字体、\W..; 宽度、%%d 等。
   注意 \L/\l/\O/\o/\K/\k 是「无分号参数」的开关码，不能用 /\\[a-zA-Z][^;\\]*;/ 去吞——那样会把正文
   一直删到下一个分号。只移除已知的带参格式码，并还原 \U+XXXX 与 %%u/%%o。 */
function cleanText(s) {
  return String(s == null ? '' : s)
    .replace(/\\[uU]\+([0-9A-Fa-f]{4})/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/\\P/g, '\n')
    .replace(/\\[LlOoKk]/g, '')
    .replace(/\\S([^;\\]*);/g, function (m, body) {
      /* 堆叠文字：\S上^下;（上下标/公差）、\S分子/分母;、\S分子#分母; */
      const idx = body.search(/[\^/#]/);
      if (idx < 0) return body;
      const a = body.slice(0, idx).trim(), b = body.slice(idx + 1).trim();
      if (!b) return a;
      if (!a) return b;
      return a + '/' + b;
    })
    .replace(/\\[ACFHQTWpf][^;\\]*;/g, '')
    .replace(/\\~/g, ' ')
    .replace(/\\\{/g, '\uE000')
    .replace(/\\\}/g, '\uE001')
    .replace(/\\\\/g, '\\')
    .replace(/\{|\}/g, '')
    .replace(/\uE000/g, '{')
    .replace(/\uE001/g, '}')
    .replace(/%%[dDcCpPuUoO]/g, function (m) {
      const k = m.toLowerCase();
      return k === '%%d' ? '°' : k === '%%c' ? 'Ø' : k === '%%p' ? '±' : '';
    })
    .replace(/%%%/g, '%')
    .replace(/\u00a0/g, ' ')
    .split('\n').map(function (t) { return t.trim(); }).filter(Boolean).join('\n');
}

function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; }

/* 行聚类容差必须跟着图纸文字高度走：米制图纸字高常为 0.2～0.5，不能再用 1 个单位的下限，
   否则会把相邻行粘成一行。只有完全没有字高信息时才保留 1 作为兜底。 */
function rowTol(hs) {
  const mh = median((hs || []).filter(function (h) { return h > 0; }));
  return mh > 0 ? Math.max(mh * 1.6, 1e-6) : 1;
}

/* 文字实体 → {s, x, y} */
function collect(db) {
  const out = [];
  const seen = {};
  const ents = (db && db.entities) || [];
  function attrText(at) {
    const tx = at && at.text;
    if (tx == null) return '';
    if (typeof tx === 'string') return tx;
    return tx.text != null ? tx.text : (tx.textValue != null ? tx.textValue : '');
  }
  function pushText(raw, p, h) {
    const s = cleanText(raw);
    if (!s) return;
    const x = +p.x, y = +p.y;
    if (!isFinite(x) || !isFinite(y)) return;
    const lines = s.split('\n');
    /* 没有字高时不能再拿坐标量级估行距（大坐标图纸 y 动辄几十万，会把多行文字甩到天边），按 0 处理 */
    const step = h > 0 ? h : 0;
    for (let k = 0; k < lines.length; k++) {
      const yy = y - k * step;
      const key = lines[k] + '|' + Math.round(x * 100) + '|' + Math.round(yy * 100);
      if (seen[key]) continue;
      seen[key] = 1;
      out.push({ s: lines[k], x: x, y: yy, h: h });
    }
  }
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i];
    if (!e) continue;
    if (e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTDEF') {
      const raw = e.text != null ? e.text : (e.textValue != null ? e.textValue : '');
      const p = e.startPoint || e.insertionPoint || e.position || e.alignmentPoint || {};
      const h = +e.height || +e.textHeight || 0;
      pushText(raw, p, h);
      continue;
    }
    /* 有些动态块/外部参照的属性是独立 ATTRIB 实体，不在 INSERT.attribs 里；
       以前只读 INSERT，T-01 这类电气说明会丢几百条属性。 */
    if (e.type === 'ATTRIB') {
      const tx = e.text;
      const p = (tx && (tx.startPoint || tx.insertionPoint || tx.position)) || e.insertionPoint || {};
      const h = (tx && (+tx.textHeight || +tx.height)) || 0;
      pushText(attrText(e), p, h);
      continue;
    }
    /* 图块参照里的属性值：房间名、编号、设备参数常放在 ATTRIB 里，
       以前只读 TEXT/MTEXT，图块一多就会漏。 */
    if (e.type === 'INSERT') {
      let attrs = e.attribs || e.attributes;
      if (attrs && !Array.isArray(attrs)) attrs = Object.keys(attrs).map(function (k) { return attrs[k]; });
      if (Array.isArray(attrs)) {
        for (let a = 0; a < attrs.length; a++) {
          const at = attrs[a];
          const tx = at && at.text;
          const p = (tx && (tx.startPoint || tx.insertionPoint || tx.position)) || e.insertionPoint || {};
          const h = (tx && (+tx.textHeight || +tx.height)) || 0;
          pushText(attrText(at), p, h);
        }
      }
      continue;
    }
    /* CAD 表格实体：按行列还原成 Tab 分隔，模型可以直接按表头取值。 */
    if (e.type === 'ACAD_TABLE' && Array.isArray(e.cells)) {
      const cols = Math.max(1, +e.columnCount || 1);
      const rows = Math.max(1, +e.rowCount || Math.ceil(e.cells.length / cols));
      const p = e.startPoint || e.insertionPoint || {};
      const rowH = Array.isArray(e.rowHeightArr) ? e.rowHeightArr : [];
      const hs = [];
      for (let i = 0; i < e.cells.length; i++) {
        const th = e.cells[i] && +e.cells[i].textHeight;
        if (th > 0) hs.push(th);
      }
      const mh = median(hs);
      let acc = 0;
      for (let r = 0; r < rows; r++) {
        const vals = [];
        let rowTextH = 0;
        for (let c = 0; c < cols; c++) {
          const cell = e.cells[r * cols + c];
          const ct = cell && cell.text;
          const raw = ct == null ? '' : (typeof ct === 'string' ? ct : (ct.text != null ? ct.text : (ct.textValue != null ? ct.textValue : '')));
          vals.push(raw ? cleanText(raw).replace(/\n/g, ' ') : '');
          if (cell && +cell.textHeight > rowTextH) rowTextH = +cell.textHeight;
        }
        while (vals.length && !vals[vals.length - 1]) vals.pop();
        const line = vals.some(Boolean) ? vals.join('\t') : '';
        const rh = +rowH[r] > 0 ? +rowH[r] : (mh > 0 ? mh * 1.4 : 1);
        /* 按真实行高逐行下移；以前传 h=0 时用 0.05 * |y| 当行距，大坐标图纸上每一行会被甩开几万单位 */
        if (line) pushText(line, { x: p.x, y: (+p.y) - acc }, rowTextH || mh || 0);
        acc += rh;
      }
      continue;
    }
  }
  return out;
}

const LABELS = {
  name: /房间|场所|名称/,
  es: /照度/,
  lpd: /功率密度/,
  ugr: /眩光/,
  u0: /均匀度/,
  ra: /显色指数/,
  plane: /参考平面/
};

function isHeaderRow(items) {
  const t = items.map(function (i) { return i.s; }).join('');
  return LABELS.name.test(t) && LABELS.es.test(t) && (LABELS.ugr.test(t) || LABELS.ra.test(t));
}

/* 按 y 聚成行 */
function toRows(items, tol) {
  const arr = items.slice().sort(function (a, b) { return b.y - a.y; });
  const rows = [];
  for (let i = 0; i < arr.length; i++) {
    const it = arr[i];
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - it.y) <= tol) last.items.push(it);
    else rows.push({ y: it.y, items: [it] });
  }
  rows.forEach(function (r) { r.items.sort(function (a, b) { return a.x - b.x; }); });
  return rows;
}

/* 表头行 → 各列中心 x */
function anchors(headerRow, subRow) {
  const a = { name: null, es: null, e: null, lpdT: null, lpd: null, ugr: null, u0: null, ra: null, plane: null };
  function grab(rows, re, key, skip) {
    let n = 0;
    rows.forEach(function (it) {
      if (a[key] != null) return;
      if (re.test(it.s)) { if (n === (skip || 0)) a[key] = it.x; n++; }
    });
  }
  grab(headerRow.items, /房间或场所|房间或场所|场所名称|房间名称/, 'name');
  /* 表头只写「房间」「场所」「名称」时也要认，否则房名列会退化到照度列上 */
  if (a.name == null) grab(headerRow.items, /房间|场所|名称/, 'name');
  /* 表头可能写「照度标准值」（标准值列），也可能只写「照度（lx）」——
     后者这种是设计说明里的设计值列，落到设计值 e，标准值由规范查表补 */
  const stdLux = headerRow.items.filter(function (it) { return /照度标准值/.test(it.s); })[0];
  if (stdLux) a.es = stdLux.x;
  else {
    const anyLux = headerRow.items.filter(function (it) { return /照度/.test(it.s); })[0];
    if (anyLux) a.e = anyLux.x;
  }
  grab(headerRow.items, /功率密度/, 'lpdT');
  grab(headerRow.items, /眩光|UGR/i, 'ugr');
  grab(headerRow.items, /均匀度|U\s*[oO0]/i, 'u0');
  grab(headerRow.items, /显色指数/, 'ra');
  grab(headerRow.items, /参考平面/, 'plane');
  if (subRow) {
    /* 横向隔离：只采表头列宽范围内的子表头，避免同 y 并排表污染；并按「规范值/设计值」文字识别列序 */
    const hxs = [a.name, a.es, a.e, a.lpdT, a.lpd, a.ugr, a.u0, a.ra, a.plane].filter(function (v) { return v != null; });
    const hU = median(headerRow.items.map(function (it) { return it.h; }).filter(function (h) { return h > 0; })) || 100;
    const hPad = Math.max(hU * 6, hxs.length >= 2 ? (Math.max.apply(null, hxs) - Math.min.apply(null, hxs)) * 0.25 : hU * 6);
    const hL = hxs.length ? Math.min.apply(null, hxs) - hPad : -Infinity;
    const hR = hxs.length ? Math.max.apply(null, hxs) + hPad : Infinity;
    const vals = subRow.items.filter(function (i) { return /规范值|设计值/.test(i.s) && i.x >= hL && i.x <= hR; });
    function pickPair(p0, p1) {
      const s0 = String(p0.s || ''), s1 = String(p1.s || '');
      if (/设计值/.test(s0) && /规范值/.test(s1)) return { std: p1.x, des: p0.x };
      return { std: p0.x, des: p1.x };
    }
    if (vals.length >= 4) {
      const g1 = pickPair(vals[0], vals[1]), g2 = pickPair(vals[2], vals[3]);
      a.es = g1.std; a.e = g1.des; a.lpdT = g2.std; a.lpd = g2.des;
    } else if (vals.length === 2) {
      const g1 = pickPair(vals[0], vals[1]);
      a.es = g1.std; a.e = g1.des;
    }
  }
  /* 没有子表头时不要用「左边 + 1」伪造第二列：+1 与第一列几乎重合，
     列边界会把标准值全落到设计值列。缺哪列就留空，宁可少读也不串列。 */
  return a;
}

function buildTableRows(tableItems, a) {
  const useEsAsName = (a.name == null && a.es != null);
  const cols = ['es', 'e', 'lpdT', 'lpd', 'ugr', 'u0', 'ra', 'plane']
    .filter(function (k) { return !(useEsAsName && k === 'es'); })
    .map(function (k) { return { k: k, x: a[k] }; })
    .filter(function (c) { return c.x != null; });
  const nameX = a.name != null ? a.name : (useEsAsName ? a.es : null);
  if (nameX == null) return [];
  /* 列边界：相邻锚点中点（将 nameX 与其他列统一排序，避免列在 nameX 左侧时映射错位） */
  const allCols = [{ k: 'name', x: nameX }].concat(cols).sort(function (p, q) { return p.x - q.x; });
  const anchorsX = allCols.map(function (c) { return c.x; });
  const keys = allCols.map(function (c) { return c.k; });
  const bounds = [];
  for (let i = 0; i < anchorsX.length - 1; i++) bounds.push((anchorsX[i] + anchorsX[i + 1]) / 2);
  function colOf(x) {
    if (!bounds.length || x < bounds[0]) return keys[0];
    for (let i = 0; i < bounds.length; i++) {
      if (x >= bounds[i] && (i + 1 >= bounds.length || x < bounds[i + 1])) return keys[i + 1];
    }
    return null;
  }
  /* 行基线：房名那一列的文字（数字序号列不算房名） */
  const names = tableItems.filter(function (i) { return colOf(i.x) === 'name'; })
    .filter(function (i) { return !/^[0-9]+$/.test(String(i.s).trim()); })
    .sort(function (p, q) { return q.y - p.y; });
  if (!names.length) return [];
  /* 行距：相邻房名 y 差的常见值（按字高自适应阈值，兼容米制与毫米图纸） */
  const nameH = median(names.map(function (n) { return n.h; }).filter(function (h) { return h > 0; }));
  const minGap = nameH > 0 ? Math.max(1e-3, nameH * 0.2) : 1e-3;
  const gaps = [];
  for (let i = 1; i < names.length; i++) { const g = Math.abs(names[i - 1].y - names[i].y); if (g > minGap) gaps.push(g); }
  const pitch = median(gaps) || (nameH > 0 ? nameH * 3 : 1);
  const rows = names.map(function (n) { return { y: n.y, cell: { name: n.s } }; });
  tableItems.forEach(function (it) {
    const k = colOf(it.x);
    if (!k || k === 'name') return;
    let best = null, bd = 1e9;
    for (let i = 0; i < rows.length; i++) {
      const d = Math.abs(rows[i].y - it.y);
      if (d < bd) { bd = d; best = rows[i]; }
    }
    if (best && bd <= pitch * 0.55 && !best.cell[k]) best.cell[k] = it.s;
  });
  const out = [];
  const NAME_SKIP = /^(办公|商店|旅馆|医疗|教育|会展|金融|博览|交通|体育|工业|住宅|图书馆|宿舍|办公建筑|商店建筑|序号|房间名称|房间或场所|场所名称)$/;
  /* 图纸里的数值常带单位或符号：「300lx」「≤6.5」「_」→ 300 / 6.5 / 空 */
  function cleanCell(s) {
    let t = String(s == null ? '' : s).trim();
    if (!t) return '';
    if (/^_+$|^--$|^——$/.test(t)) return '';
    t = t.replace(/≤|≥|<|>/g, '').replace(/\s*lx$/i, '').trim();
    const m = t.match(/[0-9]+(?:\.[0-9]+)?/);
    return m ? m[0] : t;
  }
  rows.forEach(function (r) {
    const name = String(r.cell.name || '').replace(/\s+/g, '');
    if (!name || NAME_SKIP.test(name) || /^[0-9]+$/.test(name)) return;
    const vals = ['es', 'e', 'lpdT', 'lpd', 'ugr', 'u0', 'ra'].map(function (k) { return cleanCell(r.cell[k]); });
    if (!vals.some(function (v) { return /\d/.test(v); })) return;   /* 分类标题行（办公/商店…）不要 */
    out.push([name].concat(vals).join('\t'));
  });
  return out;
}

/* ===== 暖通说明里的「室内空调设计参数」表 =====
   表头通常两三层：房间类型 / 人员密度 / 温度(夏季空调·冬季采暖) / 相对湿度(同) / 新风量，
   下一层再分「设计值 / 标准值」。按列坐标把数据行还原成 Tab 文本，第一行是列名。 */
function isHvacHeader(items) {
  const t = items.map(function (i) { return i.s; }).join('|');
  return /房间/.test(t) && /温度/.test(t) && (/相对湿度|湿度/.test(t) || /新风量/.test(t));
}

function buildHvacRows(allRows, i) {
  const head = [allRows[i]];
  let j = i + 1;
  while (j < allRows.length && j <= i + 2) {
    const t = allRows[j].items.map(function (it) { return it.s; }).join('|');
    if (/设计值|标准值|夏季|冬季|采暖/.test(t)) { head.push(allRows[j]); j++; } else break;
  }
  const groups = [];
  head[0].items.forEach(function (it) {
    const s = String(it.s).trim();
    if (/房间/.test(s)) { if (!groups.some(function (g) { return g.k === 'name'; })) groups.push({ k: 'name', x: it.x, label: '房间类型' }); }
    else if (/人员密度|人数/.test(s)) groups.push({ k: 'density', x: it.x, label: '人员密度' });
    else if (/温度|相对湿度|湿度|新风量|新风/.test(s)) groups.push({ k: 'group', x: it.x, label: s });
  });
  const nameA = groups.find(function (g) { return g.k === 'name'; });
  if (!nameA) return [];

  let vals = [];
  const marks = [];
  head.forEach(function (row) {
    row.items.forEach(function (it) {
      const s = String(it.s).trim();
      if (s.length <= 12 && /夏季|冬季|采暖|夏天|冬天/.test(s)) marks.push({ x: it.x, w: /冬季|采暖|冬天/.test(s) ? 1 : 0 });
      if (!/^(设计值|标准值)$/.test(s)) return;
      vals.push({ x: it.x, std: /标准值/.test(s) });
    });
  });
  /* 大类按 x 区间归属：相邻两个大类标签的中点分界，避免冬季两列被算到湿度去 */
  const gs = groups.filter(function (g) { return g.k === 'group'; }).sort(function (a, b) { return a.x - b.x; });
  function groupAt(x) {
    if (!gs.length) return null;
    let pick = gs[0];
    for (let k = 0; k < gs.length; k++) {
      if (x >= (k === 0 ? -1e9 : (gs[k - 1].x + gs[k].x) / 2)) pick = gs[k];
    }
    return pick;
  }
  /* 夏季/冬季按子表头里的「夏季空调 / 冬季采暖」就近取；没有子表头就按先后成对 */
  function seasonAt(x) {
    if (!marks.length) return null;
    const ms = marks.slice().sort(function (a, b) { return a.x - b.x; });
    let pick = ms[0];
    for (let k = 0; k < ms.length; k++) {
      if (x >= (k === 0 ? -1e9 : (ms[k - 1].x + ms[k].x) / 2)) pick = ms[k];
    }
    return pick.w ? '冬季采暖' : '夏季空调';
  }
  vals = vals.filter(function (v, idx) { return vals.findIndex(function (w) { return Math.abs(w.x - v.x) < 1e-6; }) === idx; });
  vals.sort(function (a, b) { return a.x - b.x; });
  /* 没有「设计值/标准值」子表头，就把大类本身当一列 */
  if (!vals.length) {
    gs.forEach(function (g) { vals.push({ x: g.x, g: g, std: false }); });
  }
  vals.forEach(function (v) {
    v.g = v.g || groupAt(v.x);
    const base = v.g ? v.g.label : '参数';
    let sub = '';
    const groupVals = vals.filter(function (w) { return w.g === v.g; });
    const season = /温度|湿度/.test(base)
      ? (seasonAt(v.x) || (groupVals.indexOf(v) < 2 ? '夏季空调' : '冬季采暖'))
      : '';
    /* 同一个大类只有一列时也要保留季节前缀（表头里明确写了夏季/冬季的情况），
       不能只按“同组列数 > 1”判断，否则单列温度会丢季节。 */
    const withSeason = /温度|湿度/.test(base) && (marks.length > 0 || groupVals.length > 1);
    v.label = withSeason
      ? base + season + (v.std ? '标准值' : '设计值')
      : base + (v.std ? '标准值' : '设计值');
  });
  /* 最常见的排布是 12 列：温度 4（夏设计/夏标准/冬设计/冬标准）、湿度 4、新风 2，
     按 x 顺序就是固定列名；数量对上就直接用固定列名，避免大类边界算错 */
  if (vals.length === 10 && vals.every(function (v, i) { return (i % 2 === 0) ? !v.std : v.std; })) {
    const L = ['温度夏季空调设计值', '温度夏季空调标准值', '温度冬季采暖设计值', '温度冬季采暖标准值',
      '相对湿度夏季空调设计值', '相对湿度夏季空调标准值', '相对湿度冬季采暖设计值', '相对湿度冬季采暖标准值',
      '新风量设计值', '新风量标准值'];
    vals.forEach(function (v, i) { v.label = L[i]; });
  }

  const anchors = [];
  const dens = groups.find(function (g) { return g.k === 'density'; });
  if (dens) anchors.push({ x: dens.x, label: dens.label });
  vals.forEach(function (v) { anchors.push({ x: v.x, label: v.label }); });
  anchors.sort(function (a, b) { return a.x - b.x; });
  /* 房名表头不一定在最左边（人员密度等列可能排在它左边），
     表格左右边界要按所有列取最小/最大，不能拿 nameA.x 当左边界。 */
  const colXs = anchors.map(function (a) { return a.x; });
  const firstX = Math.min(nameA.x, Math.min.apply(null, colXs));
  const lastX = Math.max(nameA.x, Math.max.apply(null, colXs));
  const hvacH = median(allRows[i].items.map(function (it) { return it.h; }).filter(function (h) { return h > 0; }));
  const minGap = hvacH > 0 ? Math.max(hvacH * 0.2, 1e-6) : 1;
  const gap = anchors.length > 1 ? (lastX - firstX) / anchors.length : (hvacH > 0 ? hvacH * 4 : 1);
  if (!(gap > 0)) return [];

  /* 行距：数据行 y 差的常见值（同样按字高缩放，不能写死 1） */
  const gapsY = [];
  for (let k = Math.max(1, j - 3); k < Math.min(allRows.length, j + 30); k++) {
    const d = Math.abs(allRows[k - 1].y - allRows[k].y);
    if (d > minGap) gapsY.push(d);
  }
  const pitch = median(gapsY) || (hvacH > 0 ? hvacH * 3 : 1);

  const out = [];
  out.push(['房间类型'].concat(anchors.map(function (a) { return a.label; })).join('\t'));
  for (; j < allRows.length; j++) {
    const row = allRows[j];
    if (isHvacHeader(row.items)) break;
    if (row.items.every(function (it) { return /^(设计值|标准值)$/.test(it.s); })) continue;
    if (Math.abs(row.y - allRows[j - 1].y) > pitch * 2.5) break;
    const cells = new Array(anchors.length).fill('');
    let name = '';
    row.items.forEach(function (it) {
      if (it.x < firstX - gap * 0.45 || it.x > lastX + gap * 0.45) return;
      if (Math.abs(it.x - nameA.x) <= Math.max(gap * 0.45, hvacH > 0 ? hvacH * 0.14 : 1)) { if (!name) name = it.s; return; }
      let best = -1, bd = 1e9;
      for (let a = 0; a < anchors.length; a++) {
        const d = Math.abs(anchors[a].x - it.x);
        if (d < bd) { bd = d; best = a; }
      }
      if (best >= 0 && bd <= gap * 0.55 && !cells[best]) cells[best] = it.s;
    });
    name = String(name).replace(/\s+/g, '');
    if (!name || /^[0-9]+$/.test(name)) continue;
    if (!cells.some(function (v) { return /\d/.test(v); })) continue;
    out.push([name].concat(cells).join('\t'));
  }
  return out.length > 1 ? out : [];
}

/* 按“实体坐标”直接找暖通设计参数表：不先按整图 y 聚行（一张图里多张图纸并排时，
   y 相同的正文和表格会粘成一行，表结构就毁了）。 */
function hvacItemTable(items) {
  const hs = items.map(function (i) { return i.h; }).filter(function (h) { return h > 0; }).sort(function (a, b) { return a - b; });
  const mh = median(hs) || 300;
  /* 图纸可能以毫米或米为单位：所有距离阈值都按字高换算，不能写死 1500/3000/22000 */
  const U = mh;
  const tol = Math.max(mh * 1.6, U * 0.5, 1e-6);
  const heads = items.filter(function (i) { return /^(房间名称|房间类型|房间)$/.test(String(i.s).trim()); });
  const allOut = [];
  const seenLine = {};
  for (let hi = 0; hi < heads.length; hi++) {
    const head = heads[hi];
    const band = items.filter(function (i) {
      return Math.abs(i.y - head.y) <= U * 5 && i.x >= head.x - U * 10 && i.x <= head.x + U * 73;
    });
    const hasFresh = band.some(function (i) { return /新风/.test(i.s); });
    const hasSeason = band.some(function (i) { return /夏季|冬季|采暖/.test(i.s); });
    const hasTemp = band.some(function (i) { return /温度|t\s*\(|℃/.test(i.s); });
    if (!hasFresh && !hasSeason && !hasTemp) continue;

    const seasRe = /^(夏季|冬季|采暖|夏季空调|冬季采暖)$/;
    const seasons = band.filter(function (i) { return seasRe.test(String(i.s).trim()); })
      .map(function (i) { return { x: i.x, w: /冬|采暖/.test(i.s) ? 1 : 0 }; });
    /* 只认「夏季 + 冬季」两季并列的表；单季或没有季节标签的 12 列老表交给
       buildHvacRows（按整行 + 设计/标准交替）处理，避免列名错乱 */
    if (seasons.length < 2) continue;
    const subs = band.filter(function (i) {
      const s = String(i.s).trim();
      if (s.length > 12) return false;
      /* 只要「t(℃) / Ø(%)」这类季节子表头；「温度 / 相对湿度」是表头级列名，
         属于设计值+标准值交替的老表，交给 buildHvacRows */
      return /^t\s*\(\s*(℃|C)\s*\)$/i.test(s) || /^Ø\s*\(|^φ\s*\(|^Φ\s*\(/.test(s);
    });
    if (!subs.length) continue;
    const fresh = band.filter(function (i) { return /^新风量$|^新风$/.test(String(i.s).trim()); });
    const dens = band.filter(function (i) { return /^人员密度$|^人数$/.test(String(i.s).trim()); });
    if (!fresh.length && !dens.length && !subs.length) continue;

    function seasonOf(x) {
      if (!seasons.length) return null;
      const arr = seasons.slice().sort(function (a, b) { return a.x - b.x; });
      let pick = arr[0];
      for (let k = 0; k < arr.length; k++) {
        if (x >= (k === 0 ? -1e9 : (arr[k - 1].x + arr[k].x) / 2)) pick = arr[k];
      }
      return pick;
    }
    const anchors = [{ x: head.x, label: '房间类型' }];
    subs.forEach(function (it) {
      const s = String(it.s).trim();
      const type = /^t\s*\(|℃/.test(s) ? 'T' : 'H';
      const season = seasonOf(it.x);
      const w = season ? season.w : (type === 'H' ? 0 : 0);
      const base = type === 'T' ? '温度' : '相对湿度';
      const sub = (seasons.length ? (w ? '冬季采暖' : '夏季空调') : '') + '设计值';
      anchors.push({ x: it.x, label: base + sub });
    });
    fresh.forEach(function (it) { anchors.push({ x: it.x, label: '新风量设计值' }); });
    dens.forEach(function (it) { anchors.push({ x: it.x, label: '人员密度' }); });
    anchors.sort(function (a, b) { return a.x - b.x; });
    if (anchors.length < 2) continue;
    /* 表头“房间类型”不一定在最左：人员密度/新风量等列可能在它左边，
       左右边界按全部锚点取，否则左侧列会被裁掉。 */
    const firstX = Math.min.apply(null, anchors.map(function (a) { return a.x; }));
    const lastX = Math.max.apply(null, anchors.map(function (a) { return a.x; }));
    const gap = anchors.length > 1 ? (lastX - firstX) / (anchors.length - 1) : mh * 4;
    if (!(gap > 0)) continue;

    /* 数据行：只取表格横向范围、表头以下的文字 */
    const inside = items.filter(function (i) {
      return i.x >= firstX - gap * 0.5 && i.x <= lastX + gap * 0.5 && i.y < head.y - U * 2 && i.y > head.y - U * 200;
    });
    const clusters = toRows(inside, tol).filter(function (r) {
      return r.items.some(function (i) { return /\d/.test(i.s) || /--|——/.test(i.s); });
    });
    if (!clusters.length) continue;
    clusters.sort(function (a, b) { return b.y - a.y; });
    /* 房名列不一定在 anchors 的第 0 位：输出时永远把房名放第一列，
       其余参数列按原始 anchors 顺序取，不能盲目 cells.slice(1)。 */
    const nameIdx = anchors.findIndex(function (a) { return a.label === '房间类型'; });
    const paramAnchors = anchors.filter(function (a, i) { return i !== nameIdx; });
    const out = [['房间类型'].concat(paramAnchors.map(function (a) { return a.label; })).join('\t')];
    let prevY = null, pitch = 0, stop = false;
    for (let ci = 0; ci < clusters.length && !stop; ci++) {
      const row = clusters[ci];
      if (prevY != null) {
        const d = prevY - row.y;
        if (d > Math.max(pitch * 2.6, tol * 5)) break;
        if (d > 0 && !pitch) pitch = d;
      }
      prevY = row.y;
      const cells = new Array(anchors.length).fill('');
      let name = '';
      row.items.forEach(function (it) {
        if (it.x < firstX - gap * 0.5 || it.x > lastX + gap * 0.5) return;
        if (Math.abs(it.x - head.x) <= Math.max(gap * 0.45, U * 0.14)) { if (!name) name = String(it.s).trim(); return; }
        let best = -1, bd = 1e9;
        for (let a = 0; a < anchors.length; a++) {
          const dd = Math.abs(anchors[a].x - it.x);
          if (dd < bd) { bd = dd; best = a; }
        }
        if (best >= 0 && bd <= gap * 0.55 && !cells[best]) cells[best] = String(it.s).trim();
      });
      name = name.replace(/\s+/g, '');
      /* 只排除纯序号（1、2、3…），保留“1层大堂”“B1车库”“10kV配电室”这类含数字的房名 */
      if (!name || /^[0-9]+(?:\.[0-9]+)?$/.test(name) || name.length > 40) continue;
      if (!cells.some(function (v) { return /\d/.test(v); })) continue;
      const norm = paramAnchors.map(function (a) {
        const v = cells[anchors.indexOf(a)] || '';
        return /^——$/.test(v) ? '--' : v;
      });
      out.push([name].concat(norm).join('\t'));
    }
    if (out.length > 1) {
      out.forEach(function (ln, li) {
        if (li === 0 && allOut.length && allOut[0] === ln) return;
        if (li > 0 && seenLine[ln]) return;
        if (li > 0) seenLine[ln] = 1;
        allOut.push(ln);
      });
    }
  }
  return allOut;
}

/* ===== 暖通「设备表」按坐标还原（多联机空调系统设备表 / 冷水机组表 / 风机表）=====
   表头常见两行：上一行是大类列名（风量 / 冷量 / 热量 / 静压 / 噪声 / 电量 / 电压 / 数量），
   再下一行是 序号 / 编号 / 名称 / 设备型式 …，单位另占一行（m³/h、kW、台），不能当数据。
   一张图纸里并排好几张表，表头文字落在同一 y，按 x 的大间隔把它们拆开。 */
const EQUIP_LABEL = /^(?:序号|编号|设备编号|名称|设备名称|设备型式|型式|型号|规格型号|规格|类型|冷媒|制冷工质|冷量|制冷量|额定制冷量|热量|制热量|额定制热量|风量|风压|静压|全压|噪声|出口噪声|电量|功率|电压|供电要求|数量|台数|COP|COP值|IPLV|IPLV值|性能系数|服务范围|服务区域及功能|安装位置|位置|备注|重量|全压效率|Ws值|转速|能效)$/;
const EQUIP_CN = {
  '编号': '设备编号', '名称': '设备名称', '冷量': '额定制冷量(kW)', '热量': '额定制热量(kW)',
  '数量': '台数', '风量': '风量(m³/h)', '静压': '静压(Pa)', '噪声': '噪声dB(A)',
  '电量': '电量(kW)', '电压': '电压(V)', '重量': '重量(kg)', '型号': '规格型号',
  '服务区域及功能': '服务范围', '位置': '安装位置'
};

function equipLabel(s) {
  const t = String(s == null ? '' : s).replace(/\s+/g, '');
  if (!t) return '';
  /* 「风压（Pa）」「电量（kW）」「电压（V）」这类带单位的列名保留，单位去掉 */
  const bare = t.replace(/[（(][^）)]*[）)]$/, '');
  return EQUIP_LABEL.test(bare) ? bare : '';
}

function equipTables(items) {
  const hs = items.map(function (i) { return i.h; }).filter(function (h) { return h > 0; }).sort(function (a, b) { return a - b; });
  const mh = median(hs) || 300;
  const U = mh;
  const rows = toRows(items, Math.max(mh * 0.6, 1e-6));
  const norm = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ''); };
  const out = [], seen = {};
  const DBG = !!process.env.DBG_EQ;
  for (let i = 0; i < rows.length; i++) {
    const headTxt = rows[i].items.map(function (it) { return norm(it.s); }).join('|');
    if (!/编号|序号/.test(headTxt)) continue;
    /* 收集列名：本行 + 上面几行（大类列名 制冷量 / 冷量 / 台数 / 数量 …，冷水机组表表头能拆到
       4 行：大类行 → 参数行（含台数）→ 编号/单位行），单位行（m³/h、kW、台）跳过 */
    let labels = rows[i].items.map(function (it) { return { s: equipLabel(it.s), x: it.x }; })
      .filter(function (l) { return l.s; });
    for (let up = i - 1; up >= 0 && up >= i - 5; up--) {
      if (Math.abs(rows[up].y - rows[i].y) > U * 8) break;
      /* 常规只收上两行；两行里还没「名称 / 型式」时才继续往上收（冷水机组表能看到第 4 行） */
      const have0 = labels.map(function (l) { return l.s; }).join('|');
      if (up < i - 2 && /名称|型式/.test(have0)) break;
      const txt = rows[up].items.map(function (it) { return norm(it.s); }).join('|');
      const add = rows[up].items.map(function (it) { return { s: equipLabel(it.s), x: it.x }; })
        .filter(function (l) { return l.s; });
      /* 上面那一行必须是「一列一个词」的表头行，正文里碰巧含关键字的不算 */
      /* 大类列名（制冷量 / 台数）有时独占一行，只要这一行短、无标点，单个列名也收 */
      if (add.length < 1 || /[。；，,;]/.test(txt)) continue;
      if (add.length === 1 && rows[up].items.length > 8) continue;
      /* 表头行的字都短；正文句子哪怕没标点也会超长，靠这个挡掉 */
      if (rows[up].items.some(function (it) { return norm(it.s).length > 16; })) continue;
      add.forEach(function (a) { if (!labels.some(function (l) { return l.s === a.s && Math.abs(l.x - a.x) < U * 0.8; })) labels.push(a); });
    }
    const allTxt = labels.map(function (l) { return l.s; }).join('|');
    /* 必须是「设备表」：有编号、有名称或型式、有台数或冷量/风量，缺任何一个都不当设备表 */
    if (!/名称|型式/.test(allTxt)) continue;
    if (!/数量|台数|冷量|制冷量|风量/.test(allTxt)) continue;
    if (labels.length < 4) continue;
    if (DBG) console.error('[hdr] y=' + rows[i].y.toFixed(0) + ' labels=' + labels.map(function (l) { return l.s + '@' + l.x.toFixed(0); }).join(','));
    labels.sort(function (a, b) { return a.x - b.x; });
    /* 并排的表：相邻列名 x 差明显大于常见列距就断开 */
    const diffs = [];
    for (let k = 1; k < labels.length; k++) { const d = labels[k].x - labels[k - 1].x; if (d > U * 0.9) diffs.push(d); }
    const cut = (median(diffs) || U * 6) * 4;
    const groups = [];
    let cur = [labels[0]];
    for (let k = 1; k < labels.length; k++) {
      if (labels[k].x - labels[k - 1].x > cut) { groups.push(cur); cur = [labels[k]]; }
      else cur.push(labels[k]);
    }
    groups.push(cur);
    /* 再合回来：并排的两张表各自都有「序号/编号/名称」；一张表中间缺了几个列名（蒸发器/冷凝器
       那一片参数列不在白名单里）也会出现大间隔，不能当成分表 */
    const isKeyCol = function (g) { return g.some(function (l) { return /^(序号|编号|设备编号|名称|设备名称)$/.test(l.s); }); };
    const merged = [];
    groups.forEach(function (g) {
      if (merged.length && !isKeyCol(g)) { merged[merged.length - 1].push.apply(merged[merged.length - 1], g); return; }
      merged.push(g.slice());
    });
    groups.length = 0;
    merged.forEach(function (g) { groups.push(g); });
    if (DBG) console.error('[grp] cut=' + cut.toFixed(0) + ' groups=' + groups.map(function (g) { return g.length; }).join('/'));

    groups.forEach(function (grp) {
      if (grp.length < 4) return;
      const anchors = [];
      grp.forEach(function (l) {
        if (anchors.length && Math.abs(anchors[anchors.length - 1].x - l.x) < U * 0.8) return;
        anchors.push({ s: l.s, x: l.x });
      });
      if (anchors.length < 4) return;
      if (DBG) console.error('[anch] ' + anchors.map(function (a) { return a.s + '@' + a.x.toFixed(0); }).join(','));
      const firstX = anchors[0].x, lastX = anchors[anchors.length - 1].x;
      const step = (lastX - firstX) / (anchors.length - 1) || U * 4;
      /* 表名（图上方那行「多联机空调系统设备表」） */
      const title = items.filter(function (it) {
        return /设备表/.test(String(it.s)) && it.y > rows[i].y && it.y < rows[i].y + U * 14 && it.x > firstX - step && it.x < lastX + step;
      })[0];
      const inside = items.filter(function (it) {
        return it.y < rows[i].y - U * 0.35 && it.y > rows[i].y - U * 300 &&
          it.x > firstX - Math.max(step * 0.95, U * 2) && it.x < lastX + Math.max(step * 1.2, U * 4);
      });
      const clusters = toRows(inside, Math.max(U * 0.55, 1e-6));
      if (DBG) console.error('[grp2] firstX=' + firstX.toFixed(0) + ' lastX=' + lastX.toFixed(0) + ' anchors=' + anchors.length + ' inside=' + inside.length + ' clusters=' + clusters.length);
      if (!clusters.length) return;
      clusters.sort(function (a, b) { return b.y - a.y; });
      const lines = [];
      let prevY = null;
      /* 行距按这张表所有行簇的相邻 y 差取中位数：单位行 / 「全压」这类折行子表头
         间距很小，不能拿它当行距，否则第二行就被判成「表结束」 */
      const gy = [];
      for (let q = 1; q < clusters.length; q++) {
        const d0 = clusters[q - 1].y - clusters[q].y;
        if (d0 > Math.max(U * 0.1, 1e-6)) gy.push(d0);
      }
      const pitch = median(gy) || U * 2;
      const stopGap = Math.max(pitch * 1.8, U * 2.2);
      for (let ci = 0; ci < clusters.length && ci < 120; ci++) {
        const row = clusters[ci];
        if (prevY != null) {
          const d = prevY - row.y;
          if (d <= 0) continue;
          if (d > stopGap) break;                          /* 表格结束 */
        }
        prevY = row.y;
        /* 表头重复出现（分页续表）就停 */
        const rt = row.items.map(function (it) { return norm(it.s); }).join('|');
        if (/编号/.test(rt) && /名称|型式/.test(rt)) break;
        const cells = new Array(anchors.length).fill('');
        if (DBG && row.items.some(function(q){return /^VRF/.test(q.s);})) console.error('[raw] y=' + row.y.toFixed(0) + ' ' + row.items.map(function (it) { return it.s + '@' + it.x.toFixed(0); }).join(','));
        /* 文字在列里的对齐不一致（序号右对齐、编号左对齐、名称居中），
           只按插入点取最近列会把「VRF-WD-T-1～2」这类长编号挤到序号列。
           先把插入点当左端估一个宽度，依次试 左端 / 中心 / 右端，取第一个没占用的列 */
        function meas(s, hh) {
          let w = 0;
          for (let q = 0; q < s.length; q++) {
            const c = s.charCodeAt(q);
            w += (c > 0x2e80) ? 1 : 0.52;
          }
          return w * (hh || U);
        }
        row.items.forEach(function (it) {
          const s = String(it.s).trim();
          if (!s || /^[（(]\s*(?:m³\/h|m3\/h|kW|W|Pa|kPa|dB(?:\(A\))?|台|套|V|A|Hz|kg|rpm|%|℃|L\/s|m\/s|mm|m)\s*[）)]$/i.test(s)
            || /^(?:m³\/h|kW|Pa|dB|台|V|kg|rpm|%|m3\/h)$/.test(s)) return;   /* 仅过滤纯单位行，保留 (变频)/（一用一备）等正常备注 */
          const w = meas(s, it.h);
          const tries = [it.x, it.x + w / 2, it.x + w];
          for (let t = 0; t < tries.length; t++) {
            const px = tries[t];
            let best = -1, bd = 1e9;
            for (let a = 0; a < anchors.length; a++) {
              const dd = Math.abs(anchors[a].x - px);
              if (dd < bd) { bd = dd; best = a; }
            }
            const half = Math.min(best > 0 ? (anchors[best].x - anchors[best - 1].x) / 2 : step,
              best < anchors.length - 1 ? (anchors[best + 1].x - anchors[best].x) / 2 : step);
            if (best >= 0 && bd <= Math.max(half * 0.98, U * 0.6) && !cells[best]) { cells[best] = s; return; }
          }
          if (DBG && ci < 3) console.error('[drop] ' + s + '@' + it.x.toFixed(0) + ' w=' + w.toFixed(0));
        });
        if (cells.filter(function (c) { return c; }).length < 2) continue;
        if (DBG && row.items.some(function(q){return /^VRF/.test(q.s);})) console.error('[row] y=' + row.y.toFixed(0) + ' items=' + row.items.length + ' cells=' + cells.join('|'));
        const key = cells.join('|');
        if (seen[key]) continue;
        seen[key] = 1;
        lines.push(cells);
      }
      if (!lines.length) return;
      const header = anchors.map(function (a) { return EQUIP_CN[a.s] || a.s; }).join('\t');
      if (DBG) console.error('[out] firstX=' + firstX.toFixed(0) + ' rows=' + lines.length + ' title=' + (title ? title.s : '-'));
      out.push({ title: title ? String(title.s).replace(/\s+/g, '') : '设备表', header: header, rows: lines.map(function (c) { return c.join('\t'); }) });
    });
  }
  return out;
}

/* ===== 电梯选型表（7.1.6）=====
   总说明平面里常并排画着多段说明文字，按整图 y 聚行会把电梯表的表头和数据粘成
   一大段（表结构全毁）。这里按文字实体坐标单独认「编号 / 类别 / 型号 / 载重 / 速度 /
   数量 / 停站层」这张表，按列还原后按「类别 + 型号 + 载重 + 速度」合并同型号台数。 */
const ELEV_LABEL = [
  { k: 'code', re: /^(?:电梯)?编号$|^梯号$/ },
  { k: 'model', re: /^(?:型号|规格型号|设备型号)$/ },
  { k: 'kind', re: /^(?:类别|类型|设备类型|设备类型及型号|名称|设备名称)$/ },
  { k: 'people', re: /乘客|人数|载客人数/ },
  { k: 'load', re: /载重|额定载重|载重量/ },
  { k: 'speed', re: /速度|额定速度/ },
  { k: 'qty', re: /数量|台数/ },
  { k: 'stop', re: /停站层|停站|层站/ },
  { k: 'car', re: /轿箱|轿厢/ },
  { k: 'shaft', re: /井道/ },
  { k: 'lift', re: /提升高度/ },
  { k: 'door', re: /层门|门洞/ },
  { k: 'top', re: /顶层高度/ },
  { k: 'pit', re: /底坑/ },
  { k: 'note', re: /备注/ }
];

function elevTables(items) {
  const hs = items.map(function (i) { return i.h; }).filter(function (h) { return h > 0; }).sort(function (a, b) { return a - b; });
  const mh = median(hs) || 300;
  const U = mh;
  const out = [];
  /* 表头在总说明里可能被拆成两行（类别 / 编号低半行，载重 / 速度高半行），
     不能只认某一行；以「编号」为锚，按字高把上下两行表头一起圈进来。 */
  const codes = items.filter(function (it) { return /^(?:电梯)?编号$|^梯号$/.test(String(it.s).replace(/\s+/g, '')); });
  for (let ci = 0; ci < codes.length; ci++) {
    const code = codes[ci];
    const y0 = code.y;
    const band = items.filter(function (it) {
      return Math.abs(it.y - y0) <= U * 2.2 && it.x >= code.x - U * 4 && it.x <= code.x + U * 46;
    });
    const anchors = [];
    band.forEach(function (it) {
      const s = String(it.s).replace(/\s+/g, '');
      let k = '';
      for (let q = 0; q < ELEV_LABEL.length; q++) {
        if (ELEV_LABEL[q].re.test(s)) { k = ELEV_LABEL[q].k; break; }
      }
      if (!k) return;
      if (anchors.some(function (a) { return a.k === k && Math.abs(a.x - it.x) < U * 0.9; })) return;
      anchors.push({ k: k, x: it.x, y: it.y });
    });
    anchors.sort(function (a, b) { return a.x - b.x; });
    const has = {};
    anchors.forEach(function (a) { has[a.k] = 1; });
    if (!has.code || !has.kind || !has.qty || !has.load || !has.speed) continue;
    if (anchors.length < 4) continue;

    const firstX = anchors[0].x, lastX = anchors[anchors.length - 1].x;
    const lastY = Math.max.apply(null, anchors.map(function (a) { return a.y; }));
    const firstY = Math.min.apply(null, anchors.map(function (a) { return a.y; }));
    const diffs = [];
    for (let q = 1; q < anchors.length; q++) {
      const d = anchors[q].x - anchors[q - 1].x;
      if (d > U * 0.9) diffs.push(d);
    }
    const step = median(diffs) || U * 4;

    const below = items.filter(function (it) {
      return it.y < firstY - U * 0.4 && it.y > firstY - U * 400 &&
        it.x >= firstX - step * 0.6 && it.x <= lastX + step * 0.6;
    });
    const clusters = toRows(below, Math.max(U * 0.7, 1e-6)).sort(function (a, b) { return b.y - a.y; });
    if (!clusters.length) continue;
    const gy = [];
    for (let q = 1; q < clusters.length; q++) {
      const d = clusters[q - 1].y - clusters[q].y;
      if (d > U * 0.5) gy.push(d);
    }
    const pitch = median(gy) || U * 2;
    const stopGap = Math.max(pitch * 2.4, U * 3);
    const data = [];
    let prevY = null;
    for (let qi = 0; qi < clusters.length && qi < 80; qi++) {
      const row = clusters[qi];
      if (prevY != null && prevY - row.y > stopGap) break;
      prevY = row.y;
      const cell = {};
      row.items.forEach(function (it) {
        const s = String(it.s).trim();
        if (!s) return;
        /* 「消防电梯兼无障碍电梯兼担架电梯」这类长类型名会从类型列往左溢，
           按最近列会掉进编号列；含电梯/扶梯的长词直接认类型 */
        if (s.length >= 6 && /电梯|客梯|货梯|餐梯|扶梯/.test(s)) {
          if (!cell.kind) cell.kind = s;
          return;
        }
        let best = null, bd = 1e9;
        for (let a = 0; a < anchors.length; a++) {
          const d = Math.abs(anchors[a].x - it.x);
          if (d < bd) { bd = d; best = anchors[a]; }
        }
        if (best && bd <= step * 0.8 && !cell[best.k]) cell[best.k] = s;
      });
      if (!cell.code || !cell.kind) continue;
      if (!/电梯|客梯|货梯|扶梯|餐梯|消防梯|担架梯/.test(cell.kind)) continue;
      data.push(cell);
    }
    if (!data.length) continue;

    /* 同型号合并（类别 + 型号 + 载重 + 速度），台数相加；编号 / 停站层 / 备注保留清单 */
    const merged = [], map = {};
    data.forEach(function (c) {
      const key = [c.kind, c.model || '', c.load || '', c.speed || ''].join('|');
      let m = map[key];
      if (!m) {
        m = map[key] = { kind: c.kind, model: c.model || '', load: c.load || '', speed: c.speed || '', qty: 0, codes: [], stops: [], notes: [] };
        merged.push(m);
      }
      m.qty += parseInt(c.qty, 10) || 1;
      if (c.code && m.codes.indexOf(c.code) < 0) m.codes.push(c.code);
      if (c.stop && m.stops.indexOf(c.stop) < 0) m.stops.push(c.stop);
      if (c.note && m.notes.indexOf(c.note) < 0) m.notes.push(c.note);
    });
    const hasModel = merged.some(function (m) { return !!m.model; });
    const title = items.filter(function (it) {
      return /电梯.*(?:选型表|一览表|明细表|参数表)/.test(String(it.s)) && it.y > lastY && it.y < lastY + U * 30 &&
        it.x > firstX - U * 16 && it.x < lastX + U * 4;
    }).sort(function (a, b) { return a.y - b.y; })[0];
    out.push({
      title: title ? String(title.s).replace(/^[\d.\s、]+/, '').replace(/\s+/g, '') : '电梯选型表',
      header: '类别\t' + (hasModel ? '型号\t' : '') + '台数\t载重(kg)\t速度(m/s)\t停站层\t编号\t备注',
      rows: merged.map(function (m) {
        return [m.kind].concat(hasModel ? [m.model] : [])
          .concat([m.qty, m.load, m.speed, m.stops.join('、'), m.codes.join('、'), m.notes.join('、')]).join('\t');
      })
    });
  }
  return out;
}

/* GBK/GB18030 编码的 ASCII DXF：AutoCAD 中文版旧图纸常把中文写成 GBK 字节，
   而解析库按 UTF-8 读，中文会乱码或丢字。与文本抽取共用编码评分：
   短 GBK 恰好也是合法 UTF-8（如“水平”）时也能正确转成 UTF-8，而不是原样返回乱码。 */
function dxfBytesToUtf8(buf) {
  try { return TEXT_ENCODING.decodeToUtf8Buffer(buf); }
  catch (e) { return buf; }
}

/* libredwg-web 接受 ArrayBuffer 时会直接建 Uint8Array 视图；传 Uint8Array 则内部还会再复制一次。
   优先返回覆盖整段数据的 ArrayBuffer，避免大图纸多份整文件复制；只有 Buffer 来自共享池或带偏移时才切片。 */
function toArrayBufferExact(buf) {
  if (buf instanceof ArrayBuffer) return buf;
  if (buf && typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(buf)) {
    if (buf.byteOffset === 0 && buf.byteLength === buf.buffer.byteLength) return buf.buffer;
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  return buf;
}

async function loadDwg(file) {
  const runOnce = async function () {
    const L = await lib();
    const mod = (await import('@mlightcad/libredwg-web')).Dwg_File_Type;
    const ext = path.extname(file).toLowerCase();
    let buf = await fs.promises.readFile(file);
    if (ext === '.dxf') buf = dxfBytesToUtf8(buf);
    const dwg = L.dwg_read_data(toArrayBufferExact(buf), ext === '.dxf' ? mod.DXF : mod.DWG);
    if (!dwg) throw new Error('这个 DWG 读不出来（文件损坏或版本过旧，请另存为 2018 版后重试）');
    let db;
    try { db = L.convert(dwg); }
    finally { try { if (L.dwg_free) L.dwg_free(dwg); } catch (e) { } }
    const items = collect(db);
    if (!items.length) throw new Error('这个 DWG 里没有可读文字（可能全是图形或文字被炸开成线）');
    const hs = items.map(function (i) { return i.h; }).filter(function (h) { return h > 0; });
    const globalTol = rowTol(hs);
    const allRows = toRows(items, globalTol);
    const lines = allRows.map(function (r) { return r.items.map(function (i) { return i.s; }).join('  '); });
    return { db: db, items: items, allRows: allRows, lines: lines };
  };
  try {
    return await runOnce();
  } catch (e) {
    const msg = String((e && e.message) || e);
    /* WASM 崩溃一次后模块实例可能已损坏，后续所有 DWG 都会失败：丢弃旧实例重建再重试一次 */
    if (/wasm|RuntimeError|abort|unreachable|memory access|out of bounds|function signature|table index/i.test(msg)) {
      resetLib();
      try { return await runOnce(); } catch (e2) { resetLib(); throw e2; }
    }
    throw e;
  }
}

/* 找照明表：表头行 + 下一行（规范值/设计值）；独立成函数便于用合成米制数据回归 */
function lightingTables(allRows) {
  const tables = [];
  for (let i = 0; i < allRows.length; i++) {
    if (!isHeaderRow(allRows[i].items)) continue;
    const a = anchors(allRows[i], allRows[i + 1]);
    let end = allRows.length;
    for (let j = i + 2; j < allRows.length; j++) {
      if (isHeaderRow(allRows[j].items)) { end = j; break; }
    }
    if (end - (i + 1) < 2) continue;
    /* 表头行也算进来：有的图纸首行数据的基线和表头同 y，切开就丢第一个房间 */
    const sub = allRows.slice(i, end);
    /* 表头文字（列名/规范值/设计值…）不要当数据 */
    const LBL = /^(规范值|设计值|\(?UGR\)?|\(?Uo\)?|\(?U0\)?|\(?Ra\)?|序号|房间名称|房间或场所|场所名称|参考平面.*|照度.*|照明功率密度.*|显色指数.*)$/i;
    /* 横向范围：按表头所有锚点及字高自适应外扩，兼容米制图与大比例毫米图 */
    const xs = [a.name, a.es, a.e, a.lpdT, a.lpd, a.ugr, a.u0, a.ra, a.plane].filter(function (v) { return v != null; });
    const hU = median(allRows[i].items.map(function (it) { return it.h; }).filter(function (h) { return h > 0; })) || 100;
    const xPad = Math.max(hU * 6, xs.length >= 2 ? (Math.max.apply(null, xs) - Math.min.apply(null, xs)) * 0.25 : hU * 6);
    const left = xs.length ? Math.min.apply(null, xs) - xPad : null;
    const right = xs.length ? Math.max.apply(null, xs) + xPad : null;
    const inTable = sub.reduce(function (acc, r) { return acc.concat(r.items); }, []).filter(function (it) {
      if (LBL.test(it.s)) return false;
      return (left == null || it.x >= left) && (right == null || it.x <= right);
    });
    if (!inTable.length) continue;
    const rows = buildTableRows(inTable, a);
    if (rows.length) tables.push(rows);
  }
  return tables;
}

async function readDwg(file) {
  const ld = await loadDwg(file);
  const allRows = ld.allRows, lines = ld.lines;
  const tables = lightingTables(allRows);

  /* 同一张表在图纸里可能出现多次（不同视口/布局），按整行文字去重 */
  const rowsAll = [];
  const seen = {};
  tables.forEach(function (t) {
    t.forEach(function (line) {
      if (seen[line]) return;
      seen[line] = 1; rowsAll.push(line);
    });
  });

  /* 设计说明里常附一张「各建筑类型通用房间」的模板表（设计值写"二次装修"），
     不是本工程实际做法；只留照度设计值 / LPD 设计值有实数的房间 */
  const isNum = function (s) { return /^\s*\d+(?:\.\d+)?\s*$/.test(String(s == null ? '' : s)); };
  const realRows = rowsAll.filter(function (line) {
    const c = String(line).split('\t');
    return isNum(c[2]) || isNum(c[4]);
  });

  /* 暖通说明里的室内空调设计参数表（5.1.6 用）：先按实体坐标找，找不到再退回按整行找 */
  const hvacAll = (function () {
    const byItem = hvacItemTable(ld.items || []);
    if (byItem.length) return byItem;
    const out = [];
    for (let i = 0; i < allRows.length; i++) {
      if (!isHvacHeader(allRows[i].items)) continue;
      const h = buildHvacRows(allRows, i);
      if (!h.length) continue;
      h.forEach(function (line) { if (out.indexOf(line) < 0) out.push(line); });
    }
    return out;
  })();

  /* 暖通设备表（多联机 / 冷水机组 / 风机）：按坐标还原成 Tab 表，供 7.1.2 取设备编号、名称、数量、冷量、备注 */
  const eqTabs = equipTables(ld.items || []);
  const eqText = eqTabs.map(function (t) {
    return '【设备表】' + t.title + '\n' + t.header + '\n' + t.rows.join('\n');
  }).join('\n');

  /* 电梯选型表（7.1.6）：按实体坐标还原成 Tab 表，避免总说明里并排文字把表粘成一行 */
  const elevTabs = elevTables(ld.items || []);
  const elevText = elevTabs.map(function (t) {
    return '【电梯表】' + t.title + '\n' + t.header + '\n' + t.rows.join('\n');
  }).join('\n');
  /* 电梯 / 扶梯的节能做法常散落在说明文字里，且与别的栏文字同 y 被拼成长行；
     这里把「提到电梯/扶梯 + 带节能措施关键词」的短句单独拎出来，避免整行超长被丢 */
  const noteSeen = {};
  const elevNotes = (ld.items || []).map(function (it) { return String(it.s == null ? '' : it.s).trim(); })
    .filter(function (s) {
      if (!s || s.length > 120 || noteSeen[s]) return false;
      if (!/电梯|扶梯|客梯|货梯/.test(s)) return false;
      if (!/变频|群控|并联|再生|回馈|休眠|感应|自动关灯|节能/.test(s)) return false;
      noteSeen[s] = 1;
      return true;
    });
  const noteText = elevNotes.length ? '【电梯说明】\n' + elevNotes.join('\n') : '';

  /* 认出照明表就只交表格（整张图纸的文字会把无关的电缆/灯具表也带进来，污染识别）；
     认不出表才退回全文，避免什么都读不到 */
  const luxText = realRows.length
    ? '房间或场所\t照度标准值\t照度设计值\tLPD规范值\tLPD设计值\tUGR\tUo\tRa\n' + realRows.join('\n')
    : (rowsAll.length ? '房间或场所\t照度标准值\t照度设计值\tLPD规范值\tLPD设计值\tUGR\tUo\tRa\n' + rowsAll.join('\n') : lines.join('\n'));
  let text = hvacAll.length ? (luxText + '\n【暖通参数表】\n' + hvacAll.join('\n')) : luxText;
  /* 电气/给排水这类“设计说明 + 一张照明表”的图纸，以前只交照明表，
     T-01 里 5 万多字的工程概况、绿建星级、节能措施全被丢掉。
     表格仍然排在前面；全文明显更长时追加“图纸文字”，让模型既能读表也能读说明。
     设备材料表这种全文很短的文件不会触发，避免把无关电缆表塞进提示词。 */
  const fullText = lines.join('\n');
  /* 认出表格（即使表里全是“二次装修”等模板值、没有设计实数）时，图纸说明仍要带上；
     否则整份设计说明会被一张模板照明表顶掉。 */
  if ((realRows.length || rowsAll.length) && fullText.length > text.length * 2) {
    text += '\n【图纸文字】\n' + fullText;
  }
  if (eqText) text = text + '\n' + eqText;
  if (elevText) text = text + '\n' + elevText;
  if (noteText) text = text + '\n' + noteText;
  return { text: text, fullText: lines.join('\n'), kind: 'dwg', tables: tables.length, rows: realRows.length || rowsAll.length, hvac: hvacAll.length, equip: eqTabs.length, elev: elevTabs.length, elevNotes: elevNotes.length, entities: ((ld.db || {}).entities || []).length };
}

module.exports = { readDwg: readDwg, cleanText: cleanText, loadDwg: loadDwg, dxfBytesToUtf8: dxfBytesToUtf8, equipTables: equipTables, _collect: collect,
  _toArrayBufferExact: toArrayBufferExact, _rowTol: rowTol, _toRows: toRows, _lightingTables: lightingTables, _elevTables: elevTables, _hvacItemTable: hvacItemTable, _buildHvacRows: buildHvacRows };



