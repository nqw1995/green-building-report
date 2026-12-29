'use strict';
/* 目录页码刷新工作线程：
   整份 docx 读取、document.xml 扫描、PAGEREF 页码回写、settings.xml 兜底和重新压缩都在这里执行，
   主进程只负责与 WPS/Word COM 交互读取分页并协调进度，避免导出后刷新目录时主进程卡死。
   输入：workerData = { file, pages?, op?, timeoutMs? }
   消息：主线程 ← { type:'toc-start', total } / { type:'need-pages', names }
        主线程 → { type:'pages-result', result }
        工作线程结束 → { type:'done', result }
*/
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const zipSafe = require('./zip-safe.js');
const { writeFileAtomicSync } = require('./atomic-write.js');
const tocXml = require('./toc-xml.js');

let pendingPages = null;
function waitPages() {
  return new Promise(function (resolve) { pendingPages = resolve; });
}
parentPort.on('message', function (m) {
  if (m && m.type === 'pages-result' && pendingPages) {
    const fn = pendingPages;
    pendingPages = null;
    fn(m.result || null);
  }
});

function done(result) {
  try { parentPort.postMessage({ type: 'done', result: result }); } catch (e) { }
  try { parentPort.close(); } catch (e2) { }
}

async function updateFieldsInZip(zip) {
  const ent = zip.file('word/settings.xml');
  if (!ent) return { ok: false, changed: false };
  const sx = await ent.async('string');
  let nx = sx;
  if (/<w:updateFields\b[^>]*\/>/.test(sx)) nx = sx.replace(/<w:updateFields\b[^>]*\/>/, '<w:updateFields w:val="true"/>');
  else if (/<\/w:settings>/.test(sx)) nx = sx.replace(/<\/w:settings>/, '<w:updateFields w:val="true"/></w:settings>');
  if (nx === sx) return { ok: true, changed: false };
  zip.file('word/settings.xml', nx);
  return { ok: true, changed: true };
}

async function writeZipAtomic(file, zip) {
  const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 1 } });
  try { fs.chmodSync(file, 0o666); } catch (e) { }
  writeFileAtomicSync(file, out);
}

async function loadZip(file) {
  return zipSafe.loadZipSafe(fs.readFileSync(file), zipSafe.LIMITS.REPORT);
}

(async function () {
  const wd = workerData || {};
  const file = String(wd.file || '');
  try {
    if (wd.op === 'markUpdateFields') {
      try {
        const zip = await loadZip(file);
        const f = await updateFieldsInZip(zip);
        if (!f.ok) { done({ ok: false, changed: false }); return; }
        if (f.changed) await writeZipAtomic(file, zip);
        done({ ok: true, changed: f.changed });
      } catch (e) {
        done({ ok: false, changed: false, error: String((e && e.message) || e) });
      }
      return;
    }

    let zip;
    try {
      zip = await loadZip(file);
    } catch (eLoad) {
      done({ ok: false, error: String((eLoad && eLoad.message) || eLoad) });
      return;
    }
    const ent = zip.file('word/document.xml');
    if (!ent) { done({ ok: false, error: '缺少 word/document.xml' }); return; }
    /* 目录 PAGEREF 书签若跨段（模板里有从上一段正文/空段开始的情况），先收紧到标题段落并落盘，
       这样随后 WPS/Word 按实际分页读取的起始页，与用户打开/更新目录时 PAGEREF 的解释一致。 */
    let xml = await ent.async('string');
    const normBm = tocXml.normalizeTocBookmarksXml(xml);
    if (normBm.moved > 0) {
      xml = normBm.xml;
      zip.file('word/document.xml', xml);
      await writeZipAtomic(file, zip);
    }
    const names = tocXml.collectTocBookmarks(xml);
    if (!names.length) {
      done({ ok: true, skipped: true, updated: 0, total: 0 });
      return;
    }
    async function fallbackUpdateFields() {
      try {
        const f = await updateFieldsInZip(zip);
        if (!f.ok) return false;
        if (f.changed) await writeZipAtomic(file, zip);
        return true;
      } catch (eFb) { return false; }
    }

    let pages = wd.pages || null;
    let reused = false;
    /* 覆盖导出时如果目标文件正文/版式与本次完全相同（只差目录缓存页码），直接复用上次
       成功写入的页码，跳过耗时的 WPS/Word 启动和逐书签读取。目标上次刷新失败（带
       updateFields 兜底标记）或版式有变化时不复用，仍走 Office 实际分页。 */
    if (!pages && wd.reuseFrom) {
      try {
        const rp = String(wd.reuseFrom || '');
        if (rp && fs.existsSync(rp) && path.resolve(rp) !== path.resolve(file)) {
          const rzip = await loadZip(rp);
          const rsxEnt = rzip.file('word/settings.xml');
          const rsx = rsxEnt ? await rsxEnt.async('string') : '';
          const rdEnt = rzip.file('word/document.xml');
          if (rdEnt && !/<w:updateFields\b/i.test(rsx)) {
            const rxml = await rdEnt.async('string');
            if (tocXml.tocLayoutSignature(rxml) === tocXml.tocLayoutSignature(xml)) {
              const cand = tocXml.extractTocPagesXml(rxml);
              if (names.every(function (n) { return /^\d+$/.test(String(cand[n] || '')); })) {
                pages = cand;
                reused = true;
              }
            }
          }
        }
      } catch (eReuse) { pages = null; reused = false; }
    }
    if (!pages) {
      /* 只有确实存在目录 PAGEREF 域时才通知“正在刷新目录页码”，无目录域的文档仍直接跳过 */
      try { parentPort.postMessage({ type: 'toc-start', total: names.length }); } catch (eStart) { }
      let r = null;
      try {
        const wait = waitPages();
        parentPort.postMessage({ type: 'need-pages', names: names });
        r = await wait;
      } catch (ePage) {
        r = { ok: false, pages: {}, error: String((ePage && ePage.message) || ePage) };
      }
      if (!r || !r.ok) {
        const fb = await fallbackUpdateFields();
        done({
          ok: false,
          error: (r && r.error) || '未读到目录页码',
          fallbackUpdateFields: fb,
          total: names.length
        });
        return;
      }
      pages = r.pages || {};
    } else if (!reused) {
      /* 调用方直接传入页码（不经过 Office 分页）：保留进度通知语义 */
      try { parentPort.postMessage({ type: 'toc-start', total: names.length }); } catch (eStart2) { }
    }

    const applied = tocXml.applyTocPagesXml(xml, pages);
    if (!applied.updated) {
      const fb = await fallbackUpdateFields();
      done({
        ok: false,
        error: '未匹配到目录页码域',
        missing: applied.missing,
        fallbackUpdateFields: fb,
        total: names.length
      });
      return;
    }
    zip.file('word/document.xml', applied.xml);
    await writeZipAtomic(file, zip);
    let fb = false;
    if (applied.missing.length) fb = await fallbackUpdateFields();
    done({
      ok: applied.missing.length === 0,
      updated: applied.updated,
      total: names.length,
      missing: applied.missing,
      fallbackUpdateFields: fb,
      reused: reused
    });
  } catch (e) {
    done({ ok: false, error: String((e && e.message) || e) });
  }
})();