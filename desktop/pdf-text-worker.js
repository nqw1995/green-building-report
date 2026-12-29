/* PDF 文字层抽取工作线程：
   整份文件读取、pdfjs 解析、逐页内文/表格还原和字数限制都在这里执行，
   主进程只负责按页接结果、调用取消检查并回报进度，避免大 PDF 把主进程卡死或拖垮内存。
   输入：workerData = { file, maxPages, maxChars }
   输出：逐页 { type:'page', page, cap, text }（等主进程 ack 后处理下一页），最后 { type:'done', ... } 或 { type:'error', error } */
'use strict';
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;

let _pdf = null;
function pdfLib() {
  if (_pdf) return _pdf;
  const src = path.join(ROOT, 'lib', 'pdfjs', 'pdf.min.js');
  const _log = console.log, _warn = console.warn;
  console.log = function () { }; console.warn = function () { };   /* 屏蔽 canvas 缺失的无害告警 */
  try { _pdf = require(src); }
  finally { console.log = _log; console.warn = _warn; }
  _pdf.GlobalWorkerOptions.workerSrc = path.join(ROOT, 'lib', 'pdfjs', 'pdf.worker.min.js');
  return _pdf;
}

let ackResolve = null;
parentPort.on('message', function (m) {
  if (m && m.type === 'ack' && ackResolve) {
    const fn = ackResolve;
    ackResolve = null;
    fn();
  }
});
function waitAck() {
  return new Promise(function (resolve) { ackResolve = resolve; });
}

(async function () {
  let doc = null;
  try {
    const wd = workerData || {};
    const file = String(wd.file || '');
    const lib = pdfLib();
    const buf = await fs.promises.readFile(file);
    const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    doc = await lib.getDocument({
      data: data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0
    }).promise;
    const total = doc.numPages;
    const mp = parseInt(wd.maxPages, 10);
    const cap = (mp > 0) ? Math.min(total, mp) : total;
    const maxChars = Math.max(0, parseInt(wd.maxChars, 10) || 0);
    let outCount = 0, outChars = 0, truncatedByChars = false;

    function pdfLine(rItems) {
      rItems.sort(function (a, b) { return a.x - b.x; });
      let s = '';
      for (let j = 0; j < rItems.length; j++) {
        const cur = rItems[j];
        if (j > 0) {
          const prev = rItems[j - 1];
          const fs = cur.fs || prev.fs || 10;
          const estW = prev.w > 0 ? prev.w : (prev.s.length * fs * 0.55);
          const gap = cur.x - (prev.x + estW);
          const prevEndAscii = /[0-9A-Za-z.%％]$/.test(prev.s);
          const curStartAscii = /^[0-9A-Za-z+\-≤≥<>]/.test(cur.s);
          if (gap > fs * 1.8 && !/[\t]$/.test(s)) s += '\t';
          else if ((gap > fs * 0.35 || (prevEndAscii && curStartAscii && gap > fs * 0.08)) && !/\s$/.test(s) && !/^\s/.test(cur.s)) s += ' ';
        }
        s += cur.s;
      }
      return s.replace(/\u00a0/g, ' ').replace(/ +/g, ' ').replace(/ *\t */g, '\t').trim();
    }

    /* 双栏 PDF：正文行会分别从左边距和右栏边距开始；表格行一般从左边开始、跨到右边。
       只有右栏起始行够多、且没有大量跨中线的表格行时，才按左栏→右栏重排。 */
    function pdfColumnSplit(rowObjs, pageW) {
      if (rowObjs.length < 8 || !pageW) return 0;
      const mid = pageW * 0.5;
      const rightStarts = [], leftStarts = [];
      let spanRows = 0;
      rowObjs.forEach(function (o) {
        if (o.x0 > pageW * 0.45 && o.x1 < pageW * 0.99) rightStarts.push(o.x0);
        if (o.x0 < pageW * 0.25) leftStarts.push(o.x0);
        const crossing = o.items.some(function (i) {
          if (!String(i.s || '').trim()) return false;
          const w = i.w > 0 ? i.w : (i.s.length * (i.fs || 10) * 0.55);
          return i.x < mid && i.x + w > mid + 4;
        });
        if (crossing) spanRows++;
      });
      const tooManySpans = spanRows > Math.max(3, rowObjs.length * 0.35);
      if (!tooManySpans && rightStarts.length >= 4 && leftStarts.length >= 4) {
        rightStarts.sort(function (a, b) { return a - b; });
        const split = rightStarts[Math.floor(rightStarts.length / 2)] - 8;
        if (split >= pageW * 0.35 && split <= pageW * 0.65) return split;
      }
      /* 兜底：左右两栏每行都从固定 x 开始、y 完全对齐时，上面的“右栏起始行”会一个都数不到。
         这里找“每行恰好两组、两组都够长、左右各在一侧”的页；单栏两列表格通常左短右短，不会命中。 */
      const pairSplits = [];
      let badPairs = 0;
      rowObjs.forEach(function (o) {
        const groups = [];
        let cur = [];
        let prevEnd = -1e9;
        o.items.forEach(function (i) {
          const w = i.w > 0 ? i.w : (i.s.length * (i.fs || 10) * 0.55);
          if (cur.length && i.x - prevEnd > 12) { groups.push(cur); cur = []; }
          cur.push(i);
          prevEnd = i.x + w;
        });
        if (cur.length) groups.push(cur);
        if (groups.length !== 2) { if (groups.length > 2) badPairs++; return; }
        const t1 = pdfLine(groups[0]), t2 = pdfLine(groups[1]);
        const g1 = groups[0][0].x, g2 = groups[1][0].x;
        if (t1.length >= 6 && t2.length >= 6 && g1 < pageW * 0.30 && g2 > pageW * 0.40 && g2 < pageW * 0.80) {
          const e1 = groups[0][groups[0].length - 1];
          const e1x = e1.x + (e1.w > 0 ? e1.w : e1.s.length * (e1.fs || 10) * 0.55);
          pairSplits.push((e1x + g2) / 2);
        } else badPairs++;
      });
      if (pairSplits.length >= 8 && badPairs <= Math.max(2, pairSplits.length * 0.25) && !tooManySpans) {
        pairSplits.sort(function (a, b) { return a - b; });
        const split = pairSplits[Math.floor(pairSplits.length / 2)];
        if (split >= pageW * 0.35 && split <= pageW * 0.65) return split;
      }
      /* 再兜底：两栏正文每行左侧一段、右侧一段，但栏内因字距被拆成多个 item。
         改用“左右半页”分列，要求左右文字都够长、起点稳定、至少 8 行；单栏两列表格的短值不会命中。 */
      const sideRows = [];
      let sideBad = 0;
      rowObjs.forEach(function (o) {
        const li = [], ri = [];
        o.items.forEach(function (i) {
          const w = i.w > 0 ? i.w : (i.s.length * (i.fs || 10) * 0.55);
          if (i.x + w <= mid + 4) li.push(i);
          else if (i.x >= mid) ri.push(i);
        });
        if (!li.length || !ri.length) { sideBad++; return; }
        const lt = pdfLine(li), rt = pdfLine(ri);
        const lx = li[0].x, rx = ri[0].x;
        if (lt.length >= 8 && rt.length >= 8 && lx < pageW * 0.32 && rx > pageW * 0.38 && rx < pageW * 0.82) {
          let le = 0;
          li.forEach(function (i) { const w = i.w > 0 ? i.w : (i.s.length * (i.fs || 10) * 0.55); if (i.x + w > le) le = i.x + w; });
          sideRows.push({ split: (le + rx) / 2, lx: lx, rx: rx });
        } else sideBad++;
      });
      if (sideRows.length >= 8 && sideBad <= Math.max(2, sideRows.length * 0.25) && !tooManySpans) {
        const sx = sideRows.map(function (r) { return r.split; }).sort(function (a, b) { return a - b; });
        const lxs = sideRows.map(function (r) { return r.lx; }).sort(function (a, b) { return a - b; });
        const rxs = sideRows.map(function (r) { return r.rx; }).sort(function (a, b) { return a - b; });
        const split = sx[Math.floor(sx.length / 2)];
        const lMed = lxs[Math.floor(lxs.length / 2)], rMed = rxs[Math.floor(rxs.length / 2)];
        const stable = Math.abs(lMed - lxs[0]) < pageW * 0.08 && Math.abs(rMed - rxs[rxs.length - 1]) < pageW * 0.08;
        if (stable && split >= pageW * 0.35 && split <= pageW * 0.65) return split;
      }
      return 0;
    }

    /* 单栏页的表格还原：按列起点聚类，至少 3 列、3 行、且数字列稳定时才输出。
       只作为正文后面的【表格还原】补充，不替换正文，避免误判把普通段落拆坏。 */
    function pdfTableText(rowObjs) {
      if (!rowObjs || rowObjs.length < 4) return '';
      var clusters = [];
      rowObjs.forEach(function (o, ri) {
        o.items.forEach(function (it) {
          if (!/\S/.test(String(it.s || ''))) return;
          var x = it.x;
          var c = null;
          for (var k = 0; k < clusters.length; k++) {
            if (Math.abs(clusters[k].x - x) <= 6) { c = clusters[k]; break; }
          }
          if (!c) { c = { x: x, n: 0, rows: {} }; clusters.push(c); }
          c.x = (c.x * c.n + x) / (c.n + 1);
          c.n++;
          c.rows[ri] = 1;
        });
      });
      var minRows = Math.max(3, Math.ceil(rowObjs.length * 0.25));
      var anchors = clusters.filter(function (c) {
        return Object.keys(c.rows).length >= minRows;
      }).map(function (c) { return c.x; }).sort(function (a, b) { return a - b; });
      if (anchors.length < 3 || anchors.length > 12) return '';
      var rows = [];
      rowObjs.forEach(function (o) {
        var cells = new Array(anchors.length).fill('');
        o.items.forEach(function (it) {
          if (!/\S/.test(String(it.s || ''))) return;
          var idx = 0, bd = 1e9;
          for (var k = 0; k < anchors.length; k++) {
            var d = Math.abs(it.x - anchors[k]);
            if (d < bd) { bd = d; idx = k; }
          }
          var s = pdfLine([it]);
          if (!s) return;
          cells[idx] = cells[idx] ? (cells[idx] + ' ' + s) : s;
        });
        while (cells.length && !cells[cells.length - 1]) cells.pop();
        /* 暂留单列行供后续页码过滤与合并单元格续行拼接使用，拼接后再过滤孤立单列非表格行 */
        if (cells.filter(Boolean).length >= 1) rows.push(cells);
      });
      if (rows.length < 3) return '';
      /* 同一页里偶尔会重复表头；先去掉完全相同的表头行，避免表头被当成数据。 */
      var firstMulti = rows.find(function (r) { return r.filter(Boolean).length >= 2; });
      var headKey = firstMulti ? firstMulti.join('\t') : rows[0].join('\t');
      var cleaned = [];
      rows.forEach(function (r, ri) {
        /* 只去掉前几行里重复的表头，避免把表格中间合法的同值数据行删掉。 */
        if (ri > 0 && ri < 3 && r.join('\t') === headKey) return;
        var filled = r.filter(Boolean);
        /* 页码/页脚行不是表格数据；只保留真正的单元格内容。 */
        if (filled.length === 1) {
          var only = String(filled[0] || '').trim();
          if (/^(?:第\s*)?\d+\s*(?:页)?$/i.test(only) || /^(?:第\s*)?\d+\s*页\s*共\s*\d+\s*页$/i.test(only)) return;
        }
        cleaned.push(r);
      });
      rows = cleaned;
      if (rows.length < 3) return '';
      /* 合并单元格被 PDF 拆成两行时，续行通常只有一格文字、且没有数字；
         把它接回上一行的同一列，避免同一间房/同一个设备被拆成两条记录。 */
      var merged = [];
      rows.forEach(function (r) {
        var filled = [];
        r.forEach(function (c, i) { if (c) filled.push(i); });
        if (filled.length === 1 && merged.length) {
          var prev = merged[merged.length - 1];
          var txt = String(r[filled[0]] || '').trim();
          var prevNums = prev.filter(function (c) { return /\d/.test(String(c || '')); }).length;
          if (prevNums >= 2 && !/\d/.test(txt) && txt.length <= 80 && prev.filter(Boolean).length >= 2) {
            var pi = filled[0];
            prev[pi] = prev[pi] ? (prev[pi] + ' ' + txt) : txt;
            return;
          }
        }
        merged.push(r.slice());
      });
      rows = merged.filter(function (r) { return r.filter(Boolean).length >= 2; });
      if (rows.length < 3) return '';
      var headText = rows.slice(0, 3).map(function (r) { return r.join(' '); }).join(' ');
      if (/目\s*录/.test(headText)) return '';
      var dotRows = rows.filter(function (r) {
        return r.some(function (c) { return /\.{5,}|…{2,}/.test(String(c || '')); });
      }).length;
      if (dotRows >= Math.max(2, Math.ceil(rows.length * 0.4))) return '';
      var numeric = rows.filter(function (r) {
        return r.filter(function (c) { return /\d/.test(String(c || '')); }).length >= 2;
      }).length;
      if (numeric < 2) return '';
      return rows.map(function (r) { return r.join('\t'); }).join('\n');
    }

    for (let p = 1; p <= cap; p++) {
      const page = await doc.getPage(p);
      let pageText = '';
      try {
        const tc = await page.getTextContent();
        const rows = [];
        for (let i = 0; i < tc.items.length; i++) {
          const it = tc.items[i];
          if (!it.str) continue;
          const y = Math.round(it.transform[5]), x = it.transform[4];
          const fs = Math.hypot(it.transform[0] || 0, it.transform[1] || 0) || Math.abs(it.transform[3] || 0) || 10;
          const w = (it.width > 0) ? it.width : 0;
          let row = null;
          for (let j = 0; j < rows.length; j++) {
            if (Math.abs(rows[j].y - y) <= 2) { row = rows[j]; break; }
          }
          if (!row) { row = { y: y, items: [] }; rows.push(row); }
          row.items.push({ x: x, w: w, fs: fs, s: it.str });
        }
        rows.sort(function (a, b) { return b.y - a.y; });
        const rowObjs = rows.map(function (row) {
          const items = row.items.slice();
          items.sort(function (a, b) { return a.x - b.x; });
          const first = items[0] || { x: 0, fs: 10 };
          const last = items[items.length - 1] || first;
          const lastW = last.w > 0 ? last.w : (last.s.length * (last.fs || 10) * 0.55);
          return { y: row.y, items: items, text: pdfLine(items), x0: first.x, x1: last.x + lastW };
        });
        const pageW = (function () { try { return page.getViewport({ scale: 1 }).width; } catch (e) { return 0; } })();
        const split = pdfColumnSplit(rowObjs, pageW);
        if (!split) {
          pageText = rowObjs.map(function (o) { return o.text; }).filter(Boolean).join('\n');
          var tbl = pdfTableText(rowObjs);
          if (tbl) pageText += '\n【表格还原】\n' + tbl;
        } else {
          const span = [], left = [], right = [];
          rowObjs.forEach(function (o) {
            const li = [], ri = [], si = [];
            o.items.forEach(function (i) {
              const w = i.w > 0 ? i.w : (i.s.length * (i.fs || 10) * 0.55);
              if (i.x < split && i.x + w > split + 4 && String(i.s || '').trim()) si.push(i);
              else if (i.x >= split - 1) ri.push(i);
              else li.push(i);
            });
            if (si.length) { span.push(pdfLine(o.items)); return; }
            const lt = pdfLine(li), rt = pdfLine(ri);
            if (lt) left.push(lt);
            if (rt) right.push(rt);
          });
          pageText = span.concat(left, right).filter(Boolean).join('\n');
        }
      } finally {
        try { page.cleanup(); } catch (e) { }
      }
      if (maxChars > 0 && outChars + pageText.length > maxChars) {
        if (outCount === 0) {
          pageText = pageText.slice(0, maxChars);
        } else {
          truncatedByChars = true;
          break;
        }
      }
      parentPort.postMessage({ type: 'page', page: p, cap: cap, text: pageText });
      await waitAck();
      outCount++;
      outChars += pageText.length;
      if (maxChars > 0 && outChars >= maxChars && p < cap) {
        truncatedByChars = true;
        break;
      }
    }
    parentPort.postMessage({
      type: 'done', pages: total, read: outCount,
      truncatedPages: cap < total, truncatedByChars: truncatedByChars
    });
  } catch (e) {
    try { parentPort.postMessage({ type: 'error', error: String((e && e.message) || e || 'PDF 读取失败') }); } catch (_) { }
  } finally {
    try { if (doc && doc.destroy) await doc.destroy(); } catch (e) { }
    try { parentPort.close(); } catch (e) { }
  }
})();