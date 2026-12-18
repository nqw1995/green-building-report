'use strict';
/* ZIP 安全解析：压缩包体积小不代表解压后小（ZIP 炸弹）。
   加载时先按中央目录声明的大小做总条目/单条/总解压体积预检，并把每个条目的
   async('string' / 'nodebuffer' 等) 换成带字节上限的流式读取，声明大小造假也会在
   超过上限时立刻中止，避免整份 XML/媒体文件读进内存把进程撑爆。 */
const JSZip = require('./lib/jszip.min.js');

const MB = 1024 * 1024;
const LIMITS = {
  TEMPLATE: { maxEntries: 6000, maxSingle: 80 * MB, maxTotal: 200 * MB },
  EXTRACT: { maxEntries: 8000, maxSingle: 100 * MB, maxTotal: 320 * MB },
  REPORT: { maxEntries: 8000, maxSingle: 100 * MB, maxTotal: 320 * MB }
};

function zipLimitError(msg) {
  const e = new Error(msg);
  e.code = 'EZIPLIMIT';
  return e;
}

function entrySize(entry) {
  try {
    const n = Number(entry && entry._data && entry._data.uncompressedSize);
    return isFinite(n) && n > 0 ? n : 0;
  } catch (e) { return 0; }
}

function readEntryLimited(entry, maxBytes, type) {
  const cap = Math.max(1, Number(maxBytes) || 1);
  return new Promise(function (resolve, reject) {
    let stream;
    try { stream = entry.internalStream('nodebuffer'); }
    catch (e) { reject(e); return; }
    if (!stream) { reject(new Error('无法读取压缩包条目')); return; }
    const chunks = [];
    let total = 0, done = false;
    function fail(err) {
      if (done) return;
      done = true;
      try { if (stream && stream.pause) stream.pause(); else if (stream && stream.destroy) stream.destroy(); } catch (e0) { }
      reject(err);
    }
    stream.on('data', function (chunk) {
      if (done) return;
      const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += b.length;
      if (total > cap) {
        fail(zipLimitError('压缩包内单个文件解压后超过安全上限（' + (cap / MB).toFixed(0) + 'MB），已拒绝解析'));
        return;
      }
      chunks.push(b);
    });
    stream.on('error', fail);
    stream.on('end', function () {
      if (done) return;
      done = true;
      const buf = Buffer.concat(chunks, total);
      if (type === 'nodebuffer') { resolve(buf); return; }
      if (type === 'uint8array') { resolve(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)); return; }
      if (type === 'arraybuffer') { resolve(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)); return; }
      if (!type || type === 'string' || type === 'text') { resolve(buf.toString('utf8').replace(/^\uFEFF/, '')); return; }
      resolve(buf);
    });
    /* JSZip 的 internalStream 返回 StreamHelper，不会因挂 data 监听自动启动，必须显式 resume */
    if (typeof stream.resume === 'function') stream.resume();
  });
}

function hardenEntry(entry, lim, state) {
  if (!entry || entry.dir || typeof entry.internalStream !== 'function') return;
  const origAsync = typeof entry.async === 'function' ? entry.async.bind(entry) : null;
  entry.async = async function (type, onUpdate) {
    if (type === 'nodebuffer' || type === 'uint8array' || type === 'arraybuffer' || type === 'string' || type === 'text' || !type) {
      /* 读取过程中再累计一次实际解压字节数，防止多个条目各自不超标但合计炸内存 */
      const before = state.read;
      const wrapped = entry.internalStream('nodebuffer');
      const data = await new Promise(function (resolve, reject) {
        const chunks = [];
        let total = 0, stopped = false;
        function fail(err) {
          if (stopped) return;
          stopped = true;
          try { if (wrapped && wrapped.pause) wrapped.pause(); else if (wrapped && wrapped.destroy) wrapped.destroy(); } catch (e0) { }
          reject(err);
        }
        wrapped.on('data', function (chunk) {
          if (stopped) return;
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += b.length;
          if (total > lim.maxSingle || state.read + total > lim.maxTotal) {
            fail(zipLimitError('压缩包解压后内容超过安全上限，已拒绝解析；请移除大图或精简文档后再试'));
            return;
          }
          chunks.push(b);
        });
        wrapped.on('error', fail);
        wrapped.on('end', function () {
          if (stopped) return;
          stopped = true;
          state.read += total;
          resolve(Buffer.concat(chunks, total));
        });
        if (typeof wrapped.resume === 'function') wrapped.resume();
      });
      void before;
      if (type === 'nodebuffer') return data;
      if (type === 'uint8array') return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      if (type === 'arraybuffer') return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      return data.toString('utf8').replace(/^\uFEFF/, '');
    }
    if (origAsync) return origAsync(type, onUpdate);
    throw new Error('不支持的读取类型：' + type);
  };
}

async function loadZipSafe(input, limits) {
  const lim = Object.assign({}, LIMITS.REPORT, limits || {});
  const zip = await JSZip.loadAsync(input);
  const names = Object.keys(zip.files || {});
  if (names.length > lim.maxEntries) {
    throw zipLimitError('压缩包内文件数量过多（' + names.length + ' 个，上限 ' + lim.maxEntries + ' 个），已拒绝解析');
  }
  let declared = 0;
  for (const n of names) {
    const f = zip.files[n];
    if (!f || f.dir) continue;
    const sz = entrySize(f);
    if (sz > lim.maxSingle) {
      throw zipLimitError('压缩包内单个文件解压后超过安全上限（' + Math.round(lim.maxSingle / MB) + 'MB），已拒绝解析');
    }
    declared += sz;
    if (declared > lim.maxTotal) {
      throw zipLimitError('压缩包解压后总体积超过安全上限（' + Math.round(lim.maxTotal / MB) + 'MB），已拒绝解析');
    }
  }
  const state = { read: 0 };
  for (const n of names) hardenEntry(zip.files[n], lim, state);
  return zip;
}

module.exports = { loadZipSafe, readEntryLimited, entrySize, LIMITS, zipLimitError };