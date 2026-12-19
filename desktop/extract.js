/* 本地文字抽取（完全离线：不联网、不调用云端模型、文件不出本机）
   .docx  → 解压读 word/document.xml（含表格，零误差）
   .doc   → 纯 JS 读 OLE 复合文档的 WordDocument 流（内置 word-extractor，不依赖本机 Word）
   .wps   → 先试 zip/docx，再用 WPS/Word COM 转 .docx
   .xlsx/.xlsm → 解压读单元格
   .xls/.et   → 先试 zip/xlsx，再用 Excel/WPS 表格 COM 转 .xlsx
   .pdf   → 读文字层（Word / 设计软件导出的电子版）
   .txt/.md/.csv → 直读
   图片   → Windows 自带 OCR（Windows.Media.Ocr）
   扫描版 PDF 没有文字层 → Windows.Data.Pdf 渲染成图片后逐页 OCR（默认 40 页，最多 200 页）。
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = __dirname;
const PS_EXE = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const IMG_EXT = ['.png', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff', '.gif', '.webp'];
const TXT_EXT = ['.txt', '.md'];

/* 统一的 PowerShell 调用：可被取消。
   execFile 的 timeout 只管“最长跑多久”，用户点“取消识别”时子进程照样跑完
   （pdf2png 最长 300 秒、OCR 120 秒、Office 转换 180 秒），所以这里每 200ms
   查一次取消标记，命中立刻杀子进程并 reject('已取消')。 */
function runPs(args, opts, cancelCheck) {
  return new Promise(function (resolve, reject) {
    let child = null, watch = null, hard = null, settled = false, cancelled = false;
    const settle = function (fn, v) {
      if (settled) return;
      settled = true;
      if (watch) { clearInterval(watch); watch = null; }
      if (hard) { clearTimeout(hard); hard = null; }
      fn(v);
    };
    const finish = function (err, stdout, stderr) {
      if (cancelled) return settle(reject, new Error('已取消'));
      settle(resolve, { err: err, stdout: stdout, stderr: stderr });
    };
    child = execFile(PS_EXE, args, opts || {}, finish);
    /* execFile 的 timeout 杀了进程也要等 close；管道被卡死的 Office 继承时永远等不到。
       这里加一道硬截止（timeout + 3 秒），到点直接判超时。 */
    const ms = opts && +opts.timeout;
    if (ms > 0) {
      hard = setTimeout(function () {
        if (settled) return;
        if (cancelCheck) { try { if (cancelCheck()) cancelled = true; } catch (e) { } }
        if (cancelled) return settle(reject, new Error('已取消'));
        try { child.kill(); } catch (e) { }
        setTimeout(function () {
          settle(reject, Object.assign(new Error('处理超时'), { code: 'ETIMEDOUT' }));
        }, 1500);
      }, ms + 3000);
    }
    if (!cancelCheck) return;
    watch = setInterval(function () {
      let c = false;
      try { c = !!cancelCheck(); } catch (e) { c = false; }
      if (!c) return;
      cancelled = true;
      if (watch) { clearInterval(watch); watch = null; }
      try { child.kill(); } catch (e) { }
      /* 子进程若把管道句柄继承给卡死的 Office，close 不会来：1.5 秒后强制收尾 */
      setTimeout(function () {
        settle(reject, new Error('已取消'));
      }, 1500);
    }, 200);
  });
}

/* 中文 txt/csv 很多是 GBK/GB18030；先按 BOM/UTF-8 严格解码，失败再退 GB18030。
   直接 readFileSync('utf8') 会把“绿色建筑”读成乱码，模型也跟着学错。 */
function decodeTextBuffer(buf) {
  if (!buf || !buf.length) return '';
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3).toString('utf8');
  if (buf[0] === 0xFF && buf[1] === 0xFE) return buf.slice(2).toString('utf16le');
  if (buf[0] === 0xFE && buf[1] === 0xFF) {
    var be = Buffer.from(buf.slice(2));
    for (var i = 0; i + 1 < be.length; i += 2) { var t = be[i]; be[i] = be[i + 1]; be[i + 1] = t; }
    return be.toString('utf16le');
  }
  var TD = require('util').TextDecoder;
  try { return new TD('utf-8', { fatal: true }).decode(buf); }
  catch (e) {
    var gbText = '';
    try { gbText = new TD('gb18030').decode(buf); }
    catch (e2) { return buf.toString('utf8'); }
    /* GB18030 能把任意字节解成汉字，Big5 文件会被解成一片生僻字。
       用常用字命中率做一个保守判断：只有 Big5 明显更像正常中文时才换。 */
    try {
      var big5Text = new TD('big5', { fatal: true }).decode(buf);
      var cjkB = (big5Text.match(/[\u4e00-\u9fff]/g) || []).length;
      if (cjkB >= 2) {
        var common = '的一是在不了有和人這中大為上個國我以要他時來用們生到作地於出就分對成會可主發年動同工也能下過子說產種面而方後多定行學法所民得經十三之進著等部度家電力裡如水化高自二理起小物現實加量都兩體制機當使點從業本去把性好應開它合還因由其些然前外天政四日那社義事平形相全表間樣與關各重新線內數正心反你明看原又麼利比或但質氣第向道命此變條只沒結解問意建月公無系軍很情者最立代想已通並提直題黨程展五果料象員革位入常文總次品式活設及管特件長求老頭基資邊流路級少圖山統接知較將組見計別她手角期根論運農指幾九區強放決西被做必戰先回則任取據處隊南給色光門即保治北造百規熱領七海口東導器壓志世金增爭濟階油思術極交受聯什認六共權收證改清己美再採轉更單風切打白教速花帶安場身車例真務具萬每目至達走積示議聲報完類八離華名確才科張信馬節話米整空元況今集溫傳土許步群廣石記需段研界拉林律叫且究觀越織裝影算低持音眾書布復容兒須際商非驗連斷深難近礦千周委素技備半辦青省列習響約支般史感勞便團往酸歷市克何除消構府稱太準精值號率族維劃選標寫存候毛親快效斯院查江型眼王按格養易置派層片始卻專狀育廠京識適屬圓包火住調滿縣局照參紅細引聽該鐵價嚴龍飛';
        var set = {}; for (var ci = 0; ci < common.length; ci++) set[common[ci]] = 1;
        var scoreB = 0, scoreG = 0;
        for (var bi = 0; bi < big5Text.length; bi++) if (set[big5Text[bi]]) scoreB++;
        for (var gi = 0; gi < gbText.length; gi++) if (set[gbText[gi]]) scoreG++;
        if (scoreB >= 6 && scoreB > scoreG * 2) return big5Text;
      }
    } catch (e3) { }
    return gbText;
  }
}

/* CSV：按引号规则解析，统一转成制表符分隔，避免“含逗号的单元格”把列冲散 */
function csvToTsv(text) {
  var s = String(text || '').replace(/\r\n?/g, '\n');
  var first = s.split('\n').slice(0, 5).join('\n');
  var counts = { ',': 0, '\t': 0, ';': 0 };
  var q = false;
  for (var i = 0; i < first.length; i++) {
    var ch = first[i];
    /* 字段中间的引号（如 4"管、DN20"）是普通字符，不是引号字段的起点 */
    if (ch === '"') {
      if (q) {
        if (first[i + 1] === '"') { i++; continue; }
        q = false;
      } else if (i === 0 || /[\n,;\t]/.test(first[i - 1])) {
        q = true;
      }
      continue;
    }
    if (!q && counts[ch] != null) counts[ch]++;
  }
  var d = '\t';
  if (counts[','] >= counts['\t'] && counts[','] >= counts[';']) d = ',';
  else if (counts[';'] > counts['\t']) d = ';';
  var rows = [], row = [], cell = '', inQ = false;
  for (var j = 0; j < s.length; j++) {
    var c = s[j];
    if (inQ) {
      if (c === '"') {
        if (s[j + 1] === '"') { cell += '"'; j++; }
        else inQ = false;
      } else cell += c;
    } else if (c === '"' && cell === '') inQ = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(function (r) {
    while (r.length && r[r.length - 1] === '') r.pop();
    return r.join('\t');
  }).filter(function (l) { return l.trim(); }).join('\n');
}

function xmlToText(xml) {
  var s = String(xml);
  /* 修订稿：删除的旧文字（w:delText）和移动走的旧内容不能读进来，
     否则会和新插入的文字同时出现，模型容易把旧值当成当前值。 */
  s = s.replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/gi, '');
  s = s.replace(/<w:moveFrom\b[^>]*>[\s\S]*?<\/w:moveFrom>/gi, '');
  /* 域代码（PAGE / HYPERLINK 等）不是正文，去掉，避免污染识别。 */
  s = s.replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/gi, '');
  /* 隐藏文字：整段 run 带有效 w:vanish（排除 w:val="0"/"false"/"off"）时不参与识别。 */
  s = s.replace(/<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:vanish\b(?![^>]*\bw:val="(?:0|false|off)")[^>]*\/>(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/gi, '');
  return s
    .replace(/<w:tab\b[^>]*\/?>/g, '\t')
    .replace(/<w:br\b[^>]*\/?>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/a:tc>/g, '\t')
    .replace(/<\/w:tr>|<\/w:p>|<\/a:tr>|<\/a:p>|<\/p:sp>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { var n = parseInt(h, 16); return (n >= 0 && n <= 0x10FFFF) ? String.fromCodePoint(n) : ''; })
    .replace(/&#(\d+);/g, function (m, d) { var n = +d; return (n >= 0 && n <= 0x10FFFF) ? String.fromCodePoint(n) : ''; })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

/* 页眉/页脚/备注等文件名按数字自然排序：header2 在 header10 前，不能按字典序 */
function naturalPathSort(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

async function loadZipFile(file, preZip) {
  if (preZip) return preZip;
  const zipSafe = require(path.join(__dirname, 'zip-safe.js'));
  return zipSafe.loadZipSafe(fs.readFileSync(file), zipSafe.LIMITS.EXTRACT);
}
/* 大文件阈值：200MB 硬上限；PDF/Office/zip 类超过 80MB 给出明确提示，便于用户决定是否拆分 */
const EXTRACT_MAX_BYTES = 200 * 1024 * 1024;
const EXTRACT_WARN_BYTES = 80 * 1024 * 1024;
const HEAVY_MEM_EXTS = /^\.(pdf|docx|docm|doc|wps|rtf|xlsx|xlsm|xlsb|xls|et|pptx|ofd)$/i;
function bigFileWarning(file, size) {
  if (!(size > EXTRACT_WARN_BYTES) || !HEAVY_MEM_EXTS.test(path.extname(file).toLowerCase())) return '';
  return '文件较大（' + (size / 1048576).toFixed(1) + 'MB），整份解析会占用较多内存、可能较慢；建议必要时拆分或压缩后再识别';
}

async function readDocxText(file, preZip) {
  const zip = await loadZipFile(file, preZip);
  const main = zip.file('word/document.xml');
  if (!main) throw new Error('不是有效的 .docx 文件');
  const out = [];
  const addXml = async function (name, label) {
    const z = zip.file(name);
    if (!z) return;
    const t = xmlToText(await z.async('string')).trim();
    if (t) out.push(label + t);
  };
  out.push(xmlToText(await main.async('string')));
  /* 页眉/页脚/脚注/尾注/批注：项目名、楼栋号、补充说明常藏在这些地方 */
  const names = Object.keys(zip.files);
  const heads = names.filter(function (n) { return /^word\/header\d*\.xml$/i.test(n); }).sort(naturalPathSort);
  const foots = names.filter(function (n) { return /^word\/footer\d*\.xml$/i.test(n); }).sort(naturalPathSort);
  for (const n of heads) await addXml(n, '【页眉】');
  for (const n of foots) await addXml(n, '【页脚】');
  await addXml('word/footnotes.xml', '【脚注】');
  await addXml('word/endnotes.xml', '【尾注】');
  await addXml('word/comments.xml', '【批注】');
  return out.filter(Boolean).join('\n\n');
}

/* ---- 文档内嵌图片：只在用户勾选“文档内图片交视觉模型”时读取，默认不碰 ---- */
const MEDIA_EXT = /\.(png|jpe?g|gif|webp)$/i;
const MEDIA_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
async function readZipImages(file, prefixes, preZip) {
  const zip = await loadZipFile(file, preZip);
  const names = Object.keys(zip.files).filter(function (n) {
    if (!MEDIA_EXT.test(n)) return false;
    for (var i = 0; i < prefixes.length; i++) if (n.indexOf(prefixes[i]) === 0) return true;
    return false;
  }).sort(naturalPathSort);
  const zipSafe = require(path.join(__dirname, 'zip-safe.js'));
  const out = [];
  let total = 0;
  for (let i = 0; i < names.length && out.length < 8; i++) {
    const n = names[i];
    const entry = zip.file(n);
    if (!entry || zipSafe.entrySize(entry) > 6 * 1024 * 1024) continue;   /* 先看声明大小，不把超大图读进内存再判断 */
    let buf;
    try { buf = await zipSafe.readEntryLimited(entry, 6 * 1024 * 1024, 'nodebuffer'); } catch (eImg) { continue; }
    if (!buf || !buf.length || buf.length > 6 * 1024 * 1024) continue;
    if (total + buf.length > 12 * 1024 * 1024) break;
    total += buf.length;
    const ext = (MEDIA_EXT.exec(n) || ['.png'])[0].toLowerCase();
    out.push({ name: path.basename(n), dataUrl: 'data:' + (MEDIA_MIME[ext] || 'image/png') + ';base64,' + buf.toString('base64') });
  }
  return out;
}
async function readDocxImages(file, preZip) { return readZipImages(file, ['word/media/'], preZip); }
async function readXlsxImages(file, preZip) { return readZipImages(file, ['xl/media/'], preZip); }
async function readPptxImages(file, preZip) { return readZipImages(file, ['ppt/media/'], preZip); }

/* ---- 旧版 Word（.doc，Word 97-2003）：纯 JS 读 OLE 复合文档里的 WordDocument 流
   （lib/word-extractor 已随程序内置，不依赖本机装 Word、不联网）。
   个别异常文件（加密、WPS 特殊结构）再退回本机 Word 转 docx。 ---- */
let _wordExtractor = null;
function wordExtractorLib() {
  if (!_wordExtractor) _wordExtractor = require(path.join(ROOT, 'lib', 'word-extractor'));
  return _wordExtractor;
}

async function readDocNative(file) {
  const WordExtractor = wordExtractorLib();
  const doc = await new WordExtractor().extract(file);
  const body = doc.getBody();
  if (!String(body || '').trim()) throw new Error('这个 .doc 里没读到正文（可能是加密文档或只有图片）');
  return String(body);
}

/* 加密的 Office 文档是 OLE 容器，目录里会有 EncryptionInfo / EncryptedPackage；
   二进制 .doc 则要看 WordDocument 流 FIB 的 fEncrypted 位（bit 8）。
   先自己判断，能直接提示用户取消密码，不必把加密文件丢给 Word 去弹密码框。 */
function readOleStream(stream) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    stream.on('data', function (c) { chunks.push(Buffer.from(c)); });
    stream.on('end', function () { resolve(Buffer.concat(chunks)); });
    stream.on('error', reject);
  });
}

const OLE_ENC_INFO = Buffer.from('EncryptionInfo', 'utf16le');
const OLE_ENC_PKG = Buffer.from('EncryptedPackage', 'utf16le');

/* 分块扫描 OLE 头部与尾部各 4MB，检测加密流标记，避免把 100~200MB 大文件整份 readFileSync 读入内存 */
function fileHasOleEncMarker(file) {
  let fd = null;
  try {
    const st = fs.statSync(file);
    const size = st.size || 0;
    if (size < 512) return false;
    fd = fs.openSync(file, 'r');
    const CHUNK = 256 * 1024, OVERLAP = 64, WINDOW = 4 * 1024 * 1024;
    const scanRange = function (start, end) {
      let pos = start;
      let prevTail = Buffer.alloc(0);
      const buf = Buffer.alloc(Math.min(CHUNK, Math.max(1, end - start)));
      while (pos < end) {
        const toRead = Math.min(buf.length, end - pos);
        const got = fs.readSync(fd, buf, 0, toRead, pos);
        if (got <= 0) break;
        const view = prevTail.length ? Buffer.concat([prevTail, buf.subarray(0, got)]) : buf.subarray(0, got);
        if (view.indexOf(OLE_ENC_INFO) >= 0 || view.indexOf(OLE_ENC_PKG) >= 0) return true;
        prevTail = Buffer.from(view.subarray(Math.max(0, view.length - OVERLAP)));
        pos += got;
      }
      return false;
    };
    const headEnd = Math.min(size, WINDOW);
    if (scanRange(0, headEnd)) return true;
    if (size > headEnd) {
      const tailStart = Math.max(headEnd - OVERLAP, size - WINDOW);
      if (scanRange(tailStart, size)) return true;
    }
    return false;
  } catch (e) { return false; }
  finally { if (fd != null) { try { fs.closeSync(fd); } catch (e2) { } } }
}

async function looksEncryptedDoc(file) {
  try {
    const head = readHead(file, 8);
    const isOle = head.length === 8 && head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0 &&
      head[4] === 0xA1 && head[5] === 0xB1 && head[6] === 0x1A && head[7] === 0xE1;
    if (!isOle) return false;
    if (fileHasOleEncMarker(file)) return true;
    /* 老式 .doc：读 OLE 目录树里的 WordDocument 流，只看 FIB 头 12 字节 */
    const FileReader = require(path.join(ROOT, 'lib', 'word-extractor', 'lib', 'file-reader'));
    const OleCompoundDoc = require(path.join(ROOT, 'lib', 'word-extractor', 'lib', 'ole-compound-doc'));
    let reader = null;
    try {
      reader = new FileReader(file);
      await reader.open();
      const doc = new OleCompoundDoc(reader);
      await doc.read();
      const fib = await readOleStream(doc.stream('WordDocument'));
      if (fib.length < 12) return false;
      return !!(fib.readUInt16LE(10) & 0x0100);
    } finally {
      if (reader) { try { await reader.close(); } catch (e) { } }
    }
  } catch (e) { return false; }
}

/* 打包后 lib/doc2docx.ps1 在 app.asar 里，PowerShell 无法直接执行，先落到临时目录再跑 */
let _docTmp = '';
let _docCleanupBound = false;
function docConvertScript() {
  const src = path.join(ROOT, 'lib', 'doc2docx.ps1');
  /* build.js 已把它解包到 app.asar.unpacked，能直接跑就直接用，不必再拷到临时目录 */
  const un = src.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (un !== src && fs.existsSync(un)) return un;
  if (src.indexOf('.asar') < 0) return src;
  if (_docTmp && fs.existsSync(_docTmp)) return _docTmp;
  _docTmp = path.join(os.tmpdir(), 'gb-doc2docx-' + process.pid + '.ps1');
  fs.writeFileSync(_docTmp, fs.readFileSync(src));
  if (!_docCleanupBound) {
    _docCleanupBound = true;
    process.once('exit', function () {
      try { if (_docTmp && fs.existsSync(_docTmp)) fs.unlinkSync(_docTmp); } catch (e) { }
    });
  }
  return _docTmp;
}

function dropTmpFile(file) {
  try { if (file && fs.existsSync(file)) fs.unlinkSync(file); } catch (e) { }
}

/* Office 脚本拉起 Excel/Word 后会把 PID 写进 <out>.pid。主进程超时把 PowerShell 杀掉时脚本里的 finally 不会执行，
   这里靠 pid 文件回收那个 Office 进程，避免留下僵尸进程。 */
function killPidFile(pidFile) {
  if (!pidFile) return;
  try {
    if (fs.existsSync(pidFile)) {
      const n = parseInt(String(fs.readFileSync(pidFile, 'utf8')).trim(), 10);
      if (n > 0) { try { process.kill(n); } catch (e) { } }
    }
  } catch (e) { }
  dropTmpFile(pidFile);
}

let _comQueue = Promise.resolve();

function convertDocToDocxOnce(file, cancelCheck) {
  return new Promise(function (resolve, reject) {
    const out = path.join(os.tmpdir(), 'gb_doc2docx_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.docx');
    const pidFile = out + '.pid';
    const script = docConvertScript();
    if (!fs.existsSync(script)) {
      return reject(new Error('缺少 .doc 转换脚本，请重新安装或把文件另存为 .docx / PDF 再识别'));
    }
    /* 转换在临时副本上做：脚本里的 Unblock-File 会抹掉“来自 Internet”标记，
       直接在用户原文件上跑等于悄悄改了他的文件。副本失败时退回原文件并禁止解标记。 */
    let srcCopy = '';
    try {
      srcCopy = path.join(os.tmpdir(), 'gb_doc_src_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.doc');
      fs.copyFileSync(file, srcCopy);
    } catch (e) { dropTmpFile(srcCopy); srcCopy = ''; }
    const dropOut = function () { dropTmpFile(out); dropTmpFile(srcCopy); };
    const { spawn } = require('child_process');
    const runArgs = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Path', srcCopy || file, '-Out', out];
    if (!srcCopy) runArgs.push('-NoUnblock');
    const child = spawn(PS_EXE, runArgs, { windowsHide: true });
    let stdout = '', stderr = '', wordPid = 0, timedOut = false, settled = false, forceTimer = null, cancelWatch = null;
    const killWordIfOwned = function () {
      if (wordPid > 0) {
        try { process.kill(wordPid); } catch (e) { }
      }
      killPidFile(pidFile);
    };
    const clearTimers = function () {
      clearTimeout(timer);
      if (forceTimer) { clearTimeout(forceTimer); forceTimer = null; }
      if (cancelWatch) { clearInterval(cancelWatch); cancelWatch = null; }
    };
    const timer = setTimeout(function () {
      timedOut = true;
      try { child.kill(); } catch (e) { }
      killWordIfOwned();
      try { if (child.stdout) child.stdout.destroy(); if (child.stderr) child.stderr.destroy(); } catch (e) { }
      /* 若子进程将管道句柄继承给卡死的 Word 导致 close 迟迟不触发，兜底强行 reject 防止 COM 队列永久死锁 */
      forceTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        dropOut();
        killWordIfOwned();
        reject(new Error('转换 .doc 超时（Word 未响应，可能文档已加密或文件损坏），请另存为 .docx / PDF 再识别'));
      }, 1500);
    }, 120000);
    /* 取消识别：不等 120 秒超时，立刻杀掉 PowerShell 和它拉起的 Word */
    if (cancelCheck) {
      cancelWatch = setInterval(function () {
        let c = false;
        try { c = !!cancelCheck(); } catch (e) { }
        if (!c || settled) return;
        settled = true;
        clearTimers();
        try { child.kill(); } catch (e) { }
        killWordIfOwned();
        try { if (child.stdout) child.stdout.destroy(); if (child.stderr) child.stderr.destroy(); } catch (e) { }
        dropOut();
        reject(new Error('已取消'));
      }, 200);
    }
    child.stdout.on('data', function (d) {
      stdout += d.toString('utf8');
      const pm = /__PID__(\d+)/.exec(stdout);
      if (pm) wordPid = parseInt(pm[1], 10) || 0;
    });
    child.stderr.on('data', function (d) { stderr += d.toString('utf8'); });
    child.on('error', function (err) {
      if (settled) return;
      settled = true; clearTimers(); dropOut(); killWordIfOwned();
      reject(new Error(String((err && err.message) || err || '转换 .doc 失败').slice(0, 160)));
    });
    child.on('close', function (code) {
      if (settled) return;
      settled = true; clearTimers();
      const t = String(stdout || '');
      if (t.indexOf('__NOWORD__') >= 0) {
        dropOut(); killPidFile(pidFile);
        return reject(new Error('本机没装 Microsoft Word，读不了旧版 .doc：请用 WPS/Word 把文件另存为 .docx 或 PDF 再识别'));
      }
      if (t.indexOf('__LOCKED__') >= 0) {
        dropOut(); killPidFile(pidFile);
        return reject(new Error('这个 .doc 有密码保护，无法自动读取：请先在 Word/WPS 里取消密码，或另存为 .docx / PDF 再识别'));
      }
      if (t.indexOf('__ERR__') >= 0) {
        dropOut(); killPidFile(pidFile);
        return reject(new Error('Word 打不开这个 .doc（' + t.split('__ERR__')[1].trim().slice(0, 120) + '），请另存为 .docx 或 PDF 再识别'));
      }
      if (timedOut) {
        dropOut();
        killWordIfOwned();
        return reject(new Error('转换 .doc 超时（Word 未响应，可能文档已加密或文件损坏），请另存为 .docx / PDF 再识别'));
      }
      if (code !== 0 || t.indexOf('__OK__') < 0) {
        dropOut(); killPidFile(pidFile);
        return reject(new Error(String(stderr || '转换 .doc 失败').slice(0, 160)));
      }
      if (!fs.existsSync(out) || !fs.statSync(out).size) {
        dropOut(); killPidFile(pidFile);
        return reject(new Error('Word 转换后没有生成有效的 .docx，请另存为 .docx / PDF 再识别'));
      }
      killPidFile(pidFile);
      dropTmpFile(srcCopy);
      resolve(out);
    });
  });
}

/* 所有走 Office COM 的转换（.doc 的 Word、.wps/.rtf 的 Writer、.xls/.et 的 Excel）共用同一条队列：
   两个脚本都靠“本次启动后出现的第一个 Office 进程”认自己的实例，两套队列并行时会互相认错、
   收尾时把对方正在用的 Word/Excel 强杀。串行后同一时刻只有一次转换，PID 不会串。 */
function convertDocToDocx(file, cancelCheck) {
  const job = _comQueue.then(function () { return convertDocToDocxOnce(file, cancelCheck); });
  _comQueue = job.then(function () { }, function () { });
  return job;
}

function readHead(file, n) {
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(n || 8);
    const got = fs.readSync(fd, b, 0, b.length, 0);
    return got > 0 ? b.slice(0, got) : Buffer.alloc(0);
  } catch (e) { return Buffer.alloc(0); }
  finally { if (fd != null) { try { fs.closeSync(fd); } catch (e) { } } }
}

async function readDocText(file, cancelCheck) {
  const buf = readHead(file, 4);
  if (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4B) return readDocxText(file);  /* 扩展名是 .doc、实际是 docx 的 */
  if (await looksEncryptedDoc(file)) throw new Error('这个 .doc 有密码保护，无法自动读取：请先在 Word/WPS 里取消密码，或另存为 .docx / PDF 再识别');
  try { return await readDocNative(file); }
  catch (e0) {
    if (cancelCheck && cancelCheck()) throw new Error('已取消');
    const tmp = await convertDocToDocx(file, cancelCheck).catch(function (e1) {
      throw new Error('读不了这个 .doc：' + String((e0 && e0.message) || e0) + '；再用 Word 转换也失败（' + String((e1 && e1.message) || e1) + '）');
    });
    try { return await readDocxText(tmp); }
    finally { try { fs.unlinkSync(tmp); } catch (e) { } }
  }
}

/* ---- 旧版 .xls / WPS .et / .wps：先看是不是伪装成 OOXML 的 zip，不是就用 Excel/WPS COM 转一次 ---- */
function isZipFile(file) {
  const b = readHead(file, 4);
  return b.length === 4 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 3 || b[2] === 5 || b[2] === 7);
}

function looksEncryptedOffice(file) {
  try {
    /* 加密的 OOXML 是 OLE 复合文档；正常 xlsx/docx 是 zip，先看前 8 字节就直接排除，
       再用分块扫描代替整文件 readFileSync，降低大文件内存峰值。 */
    const head = readHead(file, 8);
    const isOle = head.length === 8 && head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0 &&
      head[4] === 0xA1 && head[5] === 0xB1 && head[6] === 0x1A && head[7] === 0xE1;
    if (!isOle) return false;
    return fileHasOleEncMarker(file);
  } catch (e) { return false; }
}

let _officeTmp = '';
let _officeCleanupBound = false;
function officeConvertScript() {
  const src = path.join(ROOT, 'lib', 'office2ooxml.ps1');
  const un = src.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (un !== src && fs.existsSync(un)) return un;
  if (src.indexOf('.asar') < 0) return src;
  if (_officeTmp && fs.existsSync(_officeTmp)) return _officeTmp;
  _officeTmp = path.join(os.tmpdir(), 'gb-office2ooxml-' + process.pid + '.ps1');
  fs.writeFileSync(_officeTmp, fs.readFileSync(src));
  if (!_officeCleanupBound) {
    _officeCleanupBound = true;
    process.once('exit', function () {
      try { if (_officeTmp && fs.existsSync(_officeTmp)) fs.unlinkSync(_officeTmp); } catch (e) { }
    });
  }
  return _officeTmp;
}

function convertOfficeToOoxmlOnce(file, kind, cancelCheck) {
  const ext = kind === 'Sheet' ? '.xlsx' : '.docx';
  const out = path.join(os.tmpdir(), 'gb_office_' + Date.now() + '_' + Math.random().toString(36).slice(2) + ext);
  const pidFile = out + '.pid';
  const script = officeConvertScript();
  const wipe = function () {
    killPidFile(pidFile);
    try { if (fs.existsSync(out)) fs.unlinkSync(out); } catch (e) { }
  };
  if (!fs.existsSync(script)) {
    return Promise.reject(new Error('缺少 Office 转换脚本，请重新安装或把文件另存为 .xlsx / .docx / PDF 再识别'));
  }
  return runPs(['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-Path', file, '-OutPath', out, '-Kind', kind],
    { maxBuffer: 4 * 1024 * 1024, timeout: 180000, windowsHide: true }, cancelCheck)
    .then(function (r) {
      const t = String(r.stdout || '');
      if (/__OK__/.test(t) && fs.existsSync(out)) { killPidFile(pidFile); return out; }
      /* 超时被杀时脚本里的 finally 来不及跑：按 pid 文件回收它拉起的 Excel/WPS 进程 */
      wipe();
      const m = /__ERR__(.+)/.exec(t);
      let msg = m ? m[1] : String(r.stderr || (r.err && r.err.message) || r.err || '转换失败');
      if (r.err && r.err.killed && !m) msg = '转换超时（Excel/WPS 未响应，可能文档已加密或文件损坏）';
      throw new Error(String(msg).trim().slice(0, 240) || '转换失败');
    }, function (e) {
      wipe();
      if (e && e.code === 'ETIMEDOUT') throw new Error('转换超时（Excel/WPS 未响应，可能文档已加密或文件损坏）');
      throw e;
    });
}

/* 旧实现的独立 office 队列已并入 _comQueue：同一时刻只允许一次 Office COM 转换 */
function convertOfficeToOoxml(file, kind, cancelCheck) {
  const job = _comQueue.then(function () { return convertOfficeToOoxmlOnce(file, kind, cancelCheck); });
  _comQueue = job.then(function () { }, function () { });
  return job;
}

async function readXlsText(file, opts, preZip) {
  if (preZip || isZipFile(file)) {
    try { return await readXlsxText(file, opts, preZip); } catch (e) { /* 不是标准 xlsx 的 zip，继续走 Excel/WPS 转换 */ }
  }
  if (looksEncryptedOffice(file)) throw new Error('这个表格有密码保护，无法自动读取：请先在 Excel/WPS 里取消密码，或另存为 .xlsx / CSV 再识别');
  const tmp = await convertOfficeToOoxml(file, 'Sheet', opts && opts.cancelCheck).catch(function (e) {
    var m = String((e && e.message) || e);
    if (/no usable Excel\/WPS/i.test(m)) m = '本机没有可用的 Excel/WPS';
    throw new Error('读不了这个表格：' + m + '；请确认本机装了 Excel 或 WPS，或把文件另存为 .xlsx / CSV');
  });
  try { return await readXlsxText(tmp, opts); }
  finally { dropTmpFile(tmp); }
}

async function readWpsText(file, preZip, cancelCheck) {
  if (preZip || isZipFile(file)) {
    try { return await readDocxText(file, preZip); } catch (e) { /* 不是 docx 结构的 zip，继续走 WPS 转换 */ }
  }
  if (looksEncryptedOffice(file)) throw new Error('这个文档有密码保护，无法自动读取：请先在 WPS/Word 里取消密码，或另存为 .docx / PDF 再识别');
  const tmp = await convertOfficeToOoxml(file, 'Writer', cancelCheck).catch(function (e) {
    var m = String((e && e.message) || e);
    if (/no usable Excel\/WPS/i.test(m)) m = '本机没有可用的 WPS/Word';
    throw new Error('读不了这个 .wps：' + m + '；请确认本机装了 WPS 或 Word，或把文件另存为 .docx / PDF');
  });
  try { return await readDocxText(tmp); }
  finally { dropTmpFile(tmp); }
}

/* 网页/富文本：先去掉脚本样式，再把块级标签换成换行、单元格换成制表符 */
function htmlToText(s) {
  s = String(s || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|li|tr|h[1-6]|section|article)\s*>/gi, '\n')
    .replace(/<\s*\/\s*(td|th)\s*>/gi, '\t')
    .replace(/<[^>]+>/g, ' ');
  s = s.replace(/&nbsp;/gi, ' ').replace(/&middot;/gi, '·');
  s = unesc(s);
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function readPptxText(file, preZip) {
  const zip = await loadZipFile(file, preZip);
  const slides = Object.keys(zip.files).filter(function (n) { return /^ppt\/slides\/slide\d+\.xml$/i.test(n); })
    .sort(function (a, b) { return (+/(\d+)\.xml$/i.exec(a)[1]) - (+/(\d+)\.xml$/i.exec(b)[1]); });
  if (!slides.length) throw new Error('这个 .pptx 里没有找到幻灯片');
  const out = [];
  for (let i = 0; i < slides.length; i++) {
    const t = xmlToText(await zip.file(slides[i]).async('string')).trim();
    if (t) out.push('【第 ' + (i + 1) + ' 页】\n' + t);
  }
  const notes = Object.keys(zip.files).filter(function (n) { return /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(n); }).sort(naturalPathSort);
  for (let i = 0; i < notes.length; i++) {
    const t = xmlToText(await zip.file(notes[i]).async('string')).trim();
    if (t) out.push('【备注 ' + (i + 1) + '】\n' + t);
  }
  return out.join('\n\n');
}

/* OFD：本质是 zip，正文文字在 Pages 下的 Content.xml（TextObject/TextCode），
   只做文字抽取；版面、印章和图片不处理。 */
async function readOfdText(file) {
  const zip = await loadZipFile(file);
  const names = Object.keys(zip.files).filter(function (n) { return /(?:^|\/)Pages\/.*\/Content\.xml$/i.test(n); })
    .sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
  if (!names.length) {
    names.push.apply(names, Object.keys(zip.files)
      .filter(function (n) { return /\.xml$/i.test(n) && /Content|Document|Page/i.test(n); })
      .sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }));
  }
  if (!names.length) throw new Error('这个 .ofd 里没有找到正文 XML');
  const out = [];
  for (let i = 0; i < names.length; i++) {
    const t = xmlToText(await zip.file(names[i]).async('string')).trim();
    if (t) out.push(t);
  }
  if (!out.length) throw new Error('OFD 里没抽到文字（可能是纯图片版，请导出 PDF 后再识别）');
  return out.join('\n\n');
}

async function readRtfText(file, cancelCheck) {
  if (looksEncryptedOffice(file)) throw new Error('这个文档有密码保护，无法自动读取：请先取消密码，或另存为 .docx / PDF 再识别');
  const tmp = await convertOfficeToOoxml(file, 'Writer', cancelCheck).catch(function (e) {
    var m = String((e && e.message) || e);
    if (/no usable Excel\/WPS/i.test(m)) m = '本机没有可用的 WPS/Word';
    throw new Error('读不了这个 .rtf：' + m + '；请确认本机装了 WPS 或 Word，或把文件另存为 .docx / PDF');
  });
  try { return await readDocxText(tmp); }
  finally { dropTmpFile(tmp); }
}

/* ---- PDF 文字层（pdfjs 内置在 lib/pdfjs，打包时随程序走，不联网） ---- */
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

async function readPdfText(file, maxPages, cancelCheck, onPage) {
  const lib = pdfLib();
  /* 直接复用 readFileSync 返回的 Buffer 底层内存，避免先复制出整份 Buffer 再复制成 Uint8Array 的双份峰值 */
  const buf = fs.readFileSync(file);
  const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const doc = await lib.getDocument({
    data: data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0
  }).promise;
  const total = doc.numPages;
  /* 以前默认只读前 200 页，234 页的自评估报告第 201 页以后整段丢失。
     现在默认读全本；只有明确传 maxPages 时才截断（扫描 OCR 另有自己的上限）。 */
  const cap = Math.min(total, Math.max(1, parseInt(maxPages, 10) || 1000));
  const out = [];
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
        const w = i.w > 0 ? i.w : i.s.length * (i.fs || 10) * 0.55;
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
        const w = i.w > 0 ? i.w : i.s.length * (i.fs || 10) * 0.55;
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
        const w = i.w > 0 ? i.w : i.s.length * (i.fs || 10) * 0.55;
        if (i.x + w <= mid + 4) li.push(i);
        else if (i.x >= mid) ri.push(i);
      });
      if (!li.length || !ri.length) { sideBad++; return; }
      const lt = pdfLine(li), rt = pdfLine(ri);
      const lx = li[0].x, rx = ri[0].x;
      if (lt.length >= 8 && rt.length >= 8 && lx < pageW * 0.32 && rx > pageW * 0.38 && rx < pageW * 0.82) {
        let le = 0;
        li.forEach(function (i) { const w = i.w > 0 ? i.w : i.s.length * (i.fs || 10) * 0.55; if (i.x + w > le) le = i.x + w; });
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
  try {
    for (let p = 1; p <= cap; p++) {
      if (cancelCheck && cancelCheck()) throw new Error('已取消');
      const page = await doc.getPage(p);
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
          var pageText = rowObjs.map(function (o) { return o.text; }).filter(Boolean).join('\n');
          var tbl = pdfTableText(rowObjs);
          if (tbl) pageText += '\n【表格还原】\n' + tbl;
          out.push(pageText);
        } else {
          const span = [], left = [], right = [];
          rowObjs.forEach(function (o) {
            const li = [], ri = [], si = [];
            o.items.forEach(function (i) {
              const w = i.w > 0 ? i.w : i.s.length * (i.fs || 10) * 0.55;
              if (i.x < split && i.x + w > split + 4 && String(i.s || '').trim()) si.push(i);
              else if (i.x >= split - 1) ri.push(i);
              else li.push(i);
            });
            if (si.length) { span.push(pdfLine(o.items)); return; }
            const lt = pdfLine(li), rt = pdfLine(ri);
            if (lt) left.push(lt);
            if (rt) right.push(rt);
          });
          out.push(span.concat(left, right).filter(Boolean).join('\n'));
        }
      } finally {
        try { page.cleanup(); } catch (e) { }
      }
      if (onPage) { try { onPage(p, cap); } catch (e) { } }
    }
  } finally {
    try { await doc.destroy(); } catch (e) { }
  }
  return { text: out.join('\n\n'), pages: total, read: cap, pageTexts: out };
}

/* ---- 图片 OCR：调 Windows 自带 OCR（ocr.ps1） ---- */
/* 打包后 ocr.ps1 在 app.asar 里，PowerShell 无法直接执行，先落到临时目录再跑 */
let _ocrTmp = '';
let _ocrCleanupBound = false;
function ocrScript() {
  const src = path.join(ROOT, 'ocr.ps1');
  const un = src.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (un !== src && fs.existsSync(un)) return un;
  if (src.indexOf('.asar') < 0) return src;
  if (_ocrTmp && fs.existsSync(_ocrTmp)) return _ocrTmp;
  _ocrTmp = path.join(require('os').tmpdir(), 'gb-ocr-' + process.pid + '.ps1');
  fs.writeFileSync(_ocrTmp, fs.readFileSync(src));
  if (!_ocrCleanupBound) {
    _ocrCleanupBound = true;
    process.once('exit', function () {
      try { if (_ocrTmp && fs.existsSync(_ocrTmp)) fs.unlinkSync(_ocrTmp); } catch (e) { }
    });
  }
  return _ocrTmp;
}

/* Windows 自带 OCR 的两个通病：每个汉字之间插空格、把小数点吞成空格。
   这里做保守清理，只处理证据明确的形态，不乱猜数字 */
function normalizeOcr(t) {
  let s = String(t || '').replace(/\r\n?/g, '\n');
  /* 只处理行内空白（空格/制表/全角空格/不间断空格），不能用 \s —— \s 含 \n，会把相邻两行粘成一行 */
  const SP = '[ \\t\\u00a0\\u3000]';
  /* 汉字/中文标点之间的空格全部去掉（连在一起的多轮处理，一次替换会漏中间那个） */
  for (let i = 0; i < 3; i++) {
    s = s.replace(new RegExp('([\\u3400-\\u9fa5\\uff00-\\uffef])' + SP + '+(?=[\\u3400-\\u9fa5\\uff00-\\uffef])', 'g'), '$1');
  }
  /* 条号被吞点：5 2 10 条 → 5.2.10 条 */
  s = s.replace(new RegExp('(\\d{1,2})' + SP + '+(\\d{1,2})' + SP + '+(\\d{1,2})(?=' + SP + '*条)', 'g'), '$1.$2.$3');
  /* 数字/单位之间的斜杠两侧空格去掉：2 次 / h → 2次/h */
  s = s.replace(new RegExp(SP + '*\\/' + SP + '*', 'g'), '/');
  s = s.replace(/％/g, '%');
  /* 整行只有「数字 + 空格 + 两位数字」时，判定为被吞掉的小数点，例如 994 35 → 994.35 */
  s = s.split('\n').map(function (line) {
    const m = String(line).trim().match(/^(\d{2,6})\s+(\d{2})$/);
    return m ? m[1] + '.' + m[2] : line;
  }).join('\n');
  /* 行内百分比被吞点：面积比例为 100 00 % → 100.00 % */
  s = s.replace(new RegExp('(\\d{1,6})' + SP + '+(\\d{2})(?=' + SP + '*%)', 'g'), '$1.$2');
  /* OCR 把小数点读成间隔号：28 · 5 → 28.5；1 0 · 0 → 10.0 */
  s = s.replace(new RegExp('(\\d)' + SP + '*[·•]' + SP + '*(\\d)', 'g'), '$1.$2');
  s = s.replace(new RegExp('(\\d)' + SP + '+(\\d)(?=' + SP + '*\\.)', 'g'), '$1$2');
  s = s.replace(new RegExp('\\.' + SP + '+(\\d)', 'g'), '.$1');
  /* 汉字与后面的数字/英文之间留一个空格，避免「面积994.35」这种粘死影响取数 */
  s = s.replace(/([\u3400-\u9fa5])(?=[A-Za-z0-9(（])/g, '$1 ');
  return s;
}

function runOcr(file, cancelCheck) {
  return runPs(['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ocrScript(), '-Path', file],
    { maxBuffer: 16 * 1024 * 1024, timeout: 120000, windowsHide: true }, cancelCheck)
    .then(function (r) {
      const t = String(r.stdout || '');
      if (t.indexOf('__NOENGINE__') >= 0) throw new Error('本机未安装中文 OCR 语言包');
      if (r.err) throw new Error(String(r.stderr || r.err.message || r.err).slice(0, 200));
      return normalizeOcr(t);
    }, function (e) {
      if (e && e.code === 'ETIMEDOUT') throw new Error('OCR 超时（120 秒未完成，图片可能过大或系统 OCR 无响应）');
      throw e;
    });
}

/* ---- 扫描版 PDF：先用 Windows.Data.Pdf 渲染成 PNG，再逐页 OCR ---- */
let _pdf2pngTmp = '';
let _pdf2pngCleanupBound = false;
function pdf2pngScript() {
  const src = path.join(ROOT, 'pdf2png.ps1');
  const un = src.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (un !== src && fs.existsSync(un)) return un;
  if (src.indexOf('.asar') < 0) return src;
  if (_pdf2pngTmp && fs.existsSync(_pdf2pngTmp)) return _pdf2pngTmp;
  _pdf2pngTmp = path.join(require('os').tmpdir(), 'gb-pdf2png-' + process.pid + '.ps1');
  fs.writeFileSync(_pdf2pngTmp, fs.readFileSync(src));
  if (!_pdf2pngCleanupBound) {
    _pdf2pngCleanupBound = true;
    process.once('exit', function () {
      try { if (_pdf2pngTmp && fs.existsSync(_pdf2pngTmp)) fs.unlinkSync(_pdf2pngTmp); } catch (e) { }
    });
  }
  return _pdf2pngTmp;
}

function pdfPageNoOfFile(fp) {
  const m = /(?:page-|p)(\d+)\./i.exec(path.basename(fp || ''));
  return m ? +m[1] : 0;
}
function pngHasData(fp) {
  try { const st = fs.statSync(fp); return !!(st.isFile() && st.size > 0); } catch (e) { return false; }
}
/* 只回收 temp 输出目录里真实写成功的 page-NNN.png：进程被超时强杀时 stdout 可能只输出了一半，
   直接扫描目录能保住已经渲染好的页，不必整批重来。 */
function scanRenderedPngs(dir) {
  const rows = [];
  try {
    fs.readdirSync(dir).forEach(function (nm) {
      const m = /^page-(\d+)\.png$/i.exec(nm);
      if (!m) return;
      const fp = path.join(dir, nm);
      if (pngHasData(fp)) rows.push({ n: +m[1], fp: fp });
    });
  } catch (e) { }
  rows.sort(function (a, b) { return a.n - b.n; });
  return rows.map(function (x) { return x.fp; });
}
function missingPdfPages(pages, files) {
  if (!pages || !pages.length) return [];
  const got = {};
  (files || []).forEach(function (fp) { const pn = pdfPageNoOfFile(fp); if (pn) got[pn] = 1; });
  const seen = {}, out = [];
  pages.forEach(function (p) {
    p = +p;
    if (!p || seen[p]) return;
    seen[p] = 1;
    if (!got[p]) out.push(p);
  });
  return out;
}
function parsePdf2PngResult(stdout, outDir, pages, timedOut) {
  const t = String(stdout || '');
  const total = (t.match(/__PAGES__(\d+)/) || [])[1];
  const read = (t.match(/__READ__(\d+)/) || [])[1];
  const failed = [], seenFail = {};
  const re = /__PFAIL__(\d+)\s*(.*)/g;
  let m;
  while ((m = re.exec(t))) {
    const pn = +m[1];
    seenFail[pn] = 1;
    failed.push({ page: pn, error: String(m[2] || '').slice(0, 160) });
  }
  const map = {};
  t.split(/\r?\n/).map(function (s) { return s.trim(); }).forEach(function (s) {
    if (!/\.png$/i.test(s) || !fs.existsSync(s) || !pngHasData(s)) return;
    const pn = pdfPageNoOfFile(s);
    if (pn) map[pn] = s;
  });
  scanRenderedPngs(outDir).forEach(function (s) {
    const pn = pdfPageNoOfFile(s);
    if (pn && !map[pn]) map[pn] = s;
  });
  const files = Object.keys(map).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return map[k]; });
  if (timedOut) {
    missingPdfPages(pages, files).forEach(function (pn) {
      if (!seenFail[pn]) failed.push({ page: pn, error: 'PDF 渲染超时，未生成图片' });
    });
  }
  return { files: files, pages: +total || files.length, read: +read || files.length, failed: failed, timedOut: !!timedOut };
}

function runPdf2Png(file, outDir, maxPages, pages, scale, cancelCheck) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', pdf2pngScript(),
    '-Path', file, '-OutDir', outDir, '-Scale', String(scale || 2.0), '-MaxPages', String(maxPages || 40)];
  if (pages && pages.length) args.push('-Pages', pages.join(','));
  return runPs(args, { maxBuffer: 16 * 1024 * 1024, timeout: 300000, windowsHide: true }, cancelCheck)
    .then(function (r) {
      if (r.err) {
        const isTimeout = !!(r.err.code === 'ETIMEDOUT' || r.err.killed || r.err.signal);
        if (!isTimeout) throw new Error(String(r.stderr || r.err.message || r.err).slice(0, 200));
        const parsed = parsePdf2PngResult(r.stdout, outDir, pages, true);
        if (!parsed.files.length) throw new Error('PDF 转图片超时（300 秒未完成，请减少页数或换 PDF 再试）');
        return parsed;
      }
      return parsePdf2PngResult(r.stdout, outDir, pages, false);
    }, function (e) {
      const isTimeout = !!(e && (e.code === 'ETIMEDOUT' || /超时/.test(String(e.message || e))));
      if (!isTimeout) throw e;
      const parsed = parsePdf2PngResult('', outDir, pages, true);
      if (parsed.files.length) return parsed;
      throw new Error('PDF 转图片超时（300 秒未完成，请减少页数或换 PDF 再试）');
    });
}

async function readPdfOcr(file, maxPages, pages, opts) {
  const oo = opts || {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-pdf-ocr-'));
  try {
    const r = await runPdf2Png(file, dir, maxPages || 40, pages, 2.0, oo.cancelCheck);
    if (!r.files.length) {
      const why = (r.failed && r.failed.length) ? ('（' + r.failed.slice(0, 2).map(function (x) { return '第 ' + x.page + ' 页：' + x.error; }).join('；') + '）') : '';
      throw new Error('扫描版 PDF 没有渲染出页面' + why);
    }
    const out = [], map = {}, failed = [];
    (r.failed || []).forEach(function (x) { failed.push({ page: x.page, error: '渲染失败：' + x.error }); });
    for (let i = 0; i < r.files.length; i++) {
      if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
      let t = '';
      const pn0 = +(/(?:page-|p)(\d+)\./i.exec(path.basename(r.files[i])) || [])[1] || (i + 1);
      try { t = await runOcr(r.files[i], oo.cancelCheck); }
      catch (e) {
        /* 不能静默吞掉：缺中文 OCR 语言包、图片解码失败等都要把原因带回去 */
        failed.push({ page: pn0, error: String((e && e.message) || e).slice(0, 200) });
        continue;
      }
      if (!t || !t.trim()) continue;
      const pn = pn0;
      const body = t.trim().replace(/^第\s*\d+\s*页\s*/, '');
      map[pn] = body;
      out.push('第 ' + pn + ' 页\n' + body);
    }
    if (!out.length && failed.length) {
      throw new Error('本机 OCR 失败（' + failed[0].error + '）' + (failed.length > 1 ? '，共 ' + failed.length + ' 页失败' : ''));
    }
    return { text: out.join('\n\n'), pages: r.pages, read: r.read, map: map, failed: failed };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  }
}

/* 扫描页按原页码渲染成 PNG，供视觉模型直接读；只返回指定页，避免整本 PDF 都转图 */
async function readPdfPageImages(file, pages, maxPages) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-pdf-img-'));
  try {
    const r = await runPdf2Png(file, dir, maxPages || 8, pages, 1.5);
    const images = [];
    let total = 0;
    for (let i = 0; i < r.files.length; i++) {
      const p = r.files[i];
      const pn = +(/(?:page-|p)(\d+)\./i.exec(path.basename(p)) || [])[1] || (i + 1);
      const buf = fs.readFileSync(p);
      total += buf.length;
      if (total > 24 * 1024 * 1024) break;
      images.push({ page: pn, dataUrl: 'data:image/png;base64,' + buf.toString('base64') });
    }
    return { pages: r.pages, images: images };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  }
}

/* ---- Excel（.xlsx / .xlsm）：解压读单元格，按行拼成"标签\t值" ---- */
function unesc(s) {
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { var n = parseInt(h, 16); return (n >= 0 && n <= 0x10FFFF) ? String.fromCodePoint(n) : ''; })
    .replace(/&#(\d+);/g, function (m, d) { var n = +d; return (n >= 0 && n <= 0x10FFFF) ? String.fromCodePoint(n) : ''; })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function colIndex(ref) {
  var m = /^([A-Z]+)/.exec(ref || '');
  if (!m) return 0;
  var n = 0;
  for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
  return n;
}

/* Excel 的批注、文本框/图形文字不在单元格里。按工作表的关系文件找到 comments/drawing，
   单独附在表尾，避免把批注混进数值单元格。 */
async function readXlsxSheetExtras(zip, sheetPath) {
  var out = [];
  var relPath = path.posix.join(path.posix.dirname(sheetPath), '_rels', path.posix.basename(sheetPath) + '.rels');
  var rf = zip.file(relPath);
  if (!rf) return out;
  var rx = await rf.async('string');
  var rels = rx.match(/<Relationship\b[^>]*>/g) || [];
  for (var i = 0; i < rels.length; i++) {
    var r = rels[i];
    var type = (/\bType="([^"]+)"/.exec(r) || [])[1] || '';
    var target = (/\bTarget="([^"]+)"/.exec(r) || [])[1] || '';
    if (!target) continue;
    target = target.replace(/^\/+/, '');
    var full = target.indexOf('xl/') === 0 ? target : path.posix.normalize(path.posix.join(path.posix.dirname(sheetPath), target));
    var z = zip.file(full);
    if (!z) continue;
    if (/\/comments$/i.test(type)) {
      var cx = await z.async('string');
      var cs = cx.match(/<comment\b[\s\S]*?<\/comment>/g) || [];
      cs.forEach(function (c) {
        var ref = (/\bref="([^"]+)"/.exec(c) || [])[1] || '';
        var ts = c.match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || [];
        var txt = ts.map(function (t) { return unesc(t.replace(/<[^>]+>/g, '')); }).join('').trim();
        if (txt) out.push('【批注】' + (ref ? ref + '：' : '') + txt);
      });
    } else if (/\/drawing$/i.test(type)) {
      var dx = await z.async('string');
      var ds = dx.match(/<a:t\b[^>]*>[\s\S]*?<\/a:t>/g) || [];
      var dt = ds.map(function (t) { return unesc(t.replace(/<[^>]+>/g, '')); }).join('').trim();
      if (dt) out.push('【图形文字】' + dt);
    }
  }
  return out;
}

async function readXlsxText(file, opts, preZip) {
  const oo = opts || {};
  const MAX_ROWS = Math.max(1, Math.min(20000, parseInt(oo.maxRows, 10) || 3000));
  const MAX_COLS = Math.max(1, Math.min(500, parseInt(oo.maxCols, 10) || 120));
  const showHidden = !!(oo.hidden || oo.excelHidden);
  const zip = await loadZipFile(file, preZip);
  var shared = [];
  var ss = zip.file('xl/sharedStrings.xml');
  if (ss) {
    var sx = await ss.async('string');
    var sis = sx.match(/<si\b[^>]*\/>|<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
    sis.forEach(function (si) {
      /* <rPh> 是拼音注音（日文假名/生僻字读音），不属于单元格正文，不能拼进文字 */
      var siBody = si.replace(/<rPh\b[\s\S]*?<\/rPh>/gi, '');
      var ts = siBody.match(/<t[^>]*>[\s\S]*?<\/t>/g) || [];
      var buf = '';
      ts.forEach(function (t) { buf += unesc(t.replace(/<[^>]+>/g, '')); });
      shared.push(buf);
    });
  }
  /* 样式里的数字格式：用来把 Excel 日期序列号还原成 2024-03-15，而不是 45366 */
  var xfFmt = [], customFmt = {};
  var stF = zip.file('xl/styles.xml');
  if (stF) {
    var stx = await stF.async('string');
    var nfs = stx.match(/<numFmt\b[^>]*>/g) || [];
    nfs.forEach(function (n) {
      var id = /\bnumFmtId="(\d+)"/.exec(n), cd = /\bformatCode="([^"]*)"/.exec(n);
      if (id && cd) customFmt[id[1]] = unesc(cd[1]);
    });
    var xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stx);
    if (xfs) {
      (xfs[1].match(/<xf\b[^>]*>/g) || []).forEach(function (x) {
        var id = /\bnumFmtId="(\d+)"/.exec(x);
        xfFmt.push(id ? +id[1] : 0);
      });
    }
  }
  function isDateFmt(id, code) {
    if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true;
    if (!code) return false;
    /* 去掉引号文本、颜色/条件段、转义字符（0.00\m 的 \m 是字面 m，不是月份）、
       占位符后缀 _x / *x 以及 AM/PM，避免把普通数值误判成日期 */
    var c = String(code)
      .replace(/"[^"]*"/g, '')
      .replace(/\\./g, '')
      .replace(/_.?/g, '')
      .replace(/\*.?/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\b(?:AM\/PM|A\/P|General)\b/gi, '');
    return /[ymdhs]/i.test(c) && !/^[0#.,%]+$/.test(c);
  }
  function excelDate(n, date1904) {
    var base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    var d = new Date(base + Math.round(n * 86400000));
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    var s = d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
    if (Math.abs(n - Math.floor(n)) > 1e-6) s += ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
    return s;
  }
  var relMap = {};
  var relsF = zip.file('xl/_rels/workbook.xml.rels');
  if (relsF) {
    var rx = await relsF.async('string');
    var rms = rx.match(/<Relationship\b[^>]*>/g) || [];
    rms.forEach(function (r) {
      var id = /\bId="([^"]+)"/.exec(r);
      var tg = /\bTarget="([^"]+)"/.exec(r);
      if (id && tg) {
        var rawT = tg[1].replace(/\\/g, '/');
        var t = rawT.startsWith('/') ? path.posix.normalize(rawT).replace(/^\/+/, '') : path.posix.normalize('xl/' + rawT).replace(/^\/+/, '');
        relMap[id[1]] = t;
      }
    });
  }
  var date1904 = false;
  var sheetEntries = [];
  var wb = zip.file('xl/workbook.xml');
  if (wb) {
    var wx = await wb.async('string');
    if (/<workbookPr\b[^>]*\bdate1904="(1|true)"/i.test(wx)) date1904 = true;
    var ms = wx.match(/<sheet\b[^>]*>/g) || [];
    ms.forEach(function (s) {
      var n = /\bname="([^"]*)"/.exec(s);
      var rid = /\br:id="([^"]+)"/.exec(s);
      var hidden = /\bstate="(hidden|veryHidden)"/i.test(s);
      var target = rid && relMap[rid[1]];
      if (target && zip.file(target)) {
        sheetEntries.push({ path: target, name: n ? unesc(n[1]) : '', hidden: hidden });
      }
    });
  }
  if (!sheetEntries.length) {
    var sheets = Object.keys(zip.files).filter(function (f) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(f); })
      .sort(function (a, b) { return (+/(\d+)\.xml/.exec(a)[1]) - (+/(\d+)\.xml/.exec(b)[1]); });
    sheets.forEach(function (p, idx) { sheetEntries.push({ path: p, name: 'Sheet' + (idx + 1), hidden: false }); });
  }
  if (!sheetEntries.length) throw new Error('这个 Excel 里没有找到工作表');
  /* 有可见表时跳过隐藏表；全是隐藏表就照读，避免“文件里没数据”的误判。
     勾选“读取隐藏内容”时，隐藏表和隐藏行都读。 */
  if (!showHidden && sheetEntries.some(function (s) { return !s.hidden; })) {
    sheetEntries = sheetEntries.filter(function (s) { return !s.hidden; });
  }
  var out = [];
  for (var si2 = 0; si2 < sheetEntries.length; si2++) {
    var xml = await zip.file(sheetEntries[si2].path).async('string');
    out.push('【工作表：' + (sheetEntries[si2].name || ('Sheet' + (si2 + 1))) + '】');
    var grid = {}, maxR = 0, maxC = 0, truncated = false;
    var hiddenCols = [];
    if (!showHidden) {
      var colsBlock = /<cols\b[^>]*>([\s\S]*?)<\/cols>/i.exec(xml);
      if (colsBlock) {
        (colsBlock[1].match(/<col\b[^>]*>/g) || []).forEach(function (c) {
          if (!/\bhidden="(1|true)"/i.test(c)) return;
          var mn = +((/\bmin="(\d+)"/.exec(c) || [])[1] || 0);
          var mx = +((/\bmax="(\d+)"/.exec(c) || [])[1] || mn);
          if (mn > 0) hiddenCols.push({ min: mn, max: Math.max(mn, mx) });
        });
      }
    }
    var colIsHidden = function (ci) {
      for (var h = 0; h < hiddenCols.length; h++) if (ci >= hiddenCols[h].min && ci <= hiddenCols[h].max) return true;
      return false;
    };
    /* 自闭合空行 <row r="5"/> 没有 </row>，旧正则 /<row\b[\s\S]*?<\/row>/ 会把它一路吞到下一行的 </row>，
       下一行数据要么被一起丢弃（空行带 hidden="1" 时），要么行号错位。这里把自闭合行单独作为一支匹配。 */
    var hiddenRows = {};
    var rows = xml.match(/<row\b[^>]*\/>|<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
    for (var ri = 0; ri < rows.length; ri++) {
      var rowTag = (/^<row\b[^>]*>/.exec(rows[ri]) || [''])[0];
      var rn = +(/\br="(\d+)"/.exec(rowTag) || [])[1] || (ri + 1);
      if (!showHidden && /\bhidden="(1|true)"/i.test(rowTag)) { hiddenRows[rn] = true; continue; }
      if (rn > MAX_ROWS) { truncated = true; continue; }
      var cells = rows[ri].match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || [];
      var last = 0;
      for (var ci = 0; ci < cells.length; ci++) {
        var c = cells[ci];
        var head = (/^<c\b[^>]*>/.exec(c) || [''])[0];
        var ref = (/\br="([A-Z]+)\d+"/.exec(head) || [])[1] || '';
        var ciNum = colIndex(ref);
        if (ciNum && colIsHidden(ciNum)) continue;
        var tp = (/\bt="([^"]+)"/.exec(head) || [])[1] || '';
        var sid = +((/\bs="(\d+)"/.exec(head) || [])[1] || -1);
        var formula = (/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/.exec(c) || [])[1] || '';
        var v = '';
        if (tp === 'inlineStr') {
          var mts = c.replace(/<rPh\b[\s\S]*?<\/rPh>/gi, '').match(/<t[^>]*>[\s\S]*?<\/t>/g) || [];
          mts.forEach(function (t) { v += unesc(t.replace(/<[^>]+>/g, '')); });
        } else {
          var mv = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c);
          v = mv ? mv[1] : '';
          if (tp === 's') v = (v !== '' && shared[+v] != null ? shared[+v] : '');
          else if (tp === 'b') v = (v === '1' ? 'TRUE' : 'FALSE');
          else {
            v = unesc(v);
            if ((tp === '' || tp === 'n') && v !== '' && /^-?\d+(\.\d+)?$/.test(v)) {
              var fid = sid >= 0 ? xfFmt[sid] : 0;
              if (isDateFmt(fid, customFmt[fid]) && Math.abs(+v) > 0) v = excelDate(+v, date1904);
            }
          }
        }
        /* 公式没有缓存值时不要留空：保留公式文本让模型知道这里需要人工核对，
           有缓存值的正常单元格不受影响。 */
        if (v === '' && formula) v = '=' + unesc(formula.replace(/<[^>]+>/g, '')).trim();
        v = String(v).replace(/[\r\n]+/g, ' ').trim();
        var at = ref ? colIndex(ref) : (last + 1);
        if (at > MAX_COLS) { truncated = true; continue; }
        if (!grid[rn]) grid[rn] = {};
        grid[rn][at - 1] = v;
        if (rn > maxR) maxR = rn;
        if (at > maxC) maxC = at;
        last = at;
      }
    }
    /* 合并单元格：把左上角的值补到整个合并区域，避免表头/楼栋名只出现一次 */
    var merges = xml.match(/<mergeCell\b[^>]*ref="([^"]+)"/g) || [];
    merges.forEach(function (m) {
      var ref = /ref="([^"]+)"/.exec(m);
      if (!ref) return;
      var mm = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref[1].toUpperCase());
      if (!mm) return;
      var c1 = colIndex(mm[1]), r1 = +mm[2], c2 = colIndex(mm[3]), r2 = +mm[4];
      var top = grid[r1] && grid[r1][c1 - 1];
      if (top == null || top === '') return;
      for (var rr = r1; rr <= Math.min(r2, MAX_ROWS); rr++) {
        if (!showHidden && hiddenRows[rr]) continue;
        if (!grid[rr]) grid[rr] = {};
        for (var cc = c1; cc <= Math.min(c2, MAX_COLS); cc++) {
          if (!showHidden && colIsHidden(cc)) continue;
          if (grid[rr][cc - 1] == null || grid[rr][cc - 1] === '') grid[rr][cc - 1] = top;
        }
      }
      if (r2 > maxR) maxR = Math.min(r2, MAX_ROWS);
      if (c2 > maxC) maxC = Math.min(c2, MAX_COLS);
    });
    for (var rr2 = 1; rr2 <= maxR; rr2++) {
      var vals = [];
      for (var cc2 = 0; cc2 < maxC; cc2++) vals.push((grid[rr2] && grid[rr2][cc2] != null) ? grid[rr2][cc2] : '');
      while (vals.length && !vals[vals.length - 1]) vals.pop();
      /* 保留行首占位制表符，避免首列为空的行左移串列 */
      if (vals.some(Boolean)) out.push(vals.join('\t'));
    }
    if (truncated) out.push('【本表超过 ' + MAX_ROWS + ' 行或 ' + MAX_COLS + ' 列，只读了前一部分】');
    try {
      var extras = await readXlsxSheetExtras(zip, sheetEntries[si2].path);
      if (extras.length) out.push('【本表补充】' + extras.join('\n'));
    } catch (e) { /* 批注/图形读不到不影响单元格数据 */ }
    out.push('');
  }
  return out.join('\n');
}

/* ---- DWG/DXF 移到 worker_threads：解析和 WASM 崩溃不会冻结主进程 UI/事件循环；
   同时支持取消（主线程轮询 cancelCheck）与超时保护（90 秒自动 terminate 防死循环）。 ---- */
function readDwgInWorker(file, cancelCheck, timeoutMs) {
  return new Promise(function (resolve, reject) {
    const { Worker } = require('worker_threads');
    const worker = new Worker(path.join(__dirname, 'dwg-worker.js'), {
      workerData: { file: file, dwgPath: path.join(__dirname, 'dwg.js') }
    });
    const maxMs = Math.max(5000, parseInt(timeoutMs, 10) || 90000);
    let settled = false, timer = null, toTimer = null;
    const finish = function (ok, val) {
      if (settled) return;
      settled = true;
      if (timer) { clearInterval(timer); timer = null; }
      if (toTimer) { clearTimeout(toTimer); toTimer = null; }
      try { Promise.resolve(worker.terminate()).catch(function () { }); } catch (e) { }
      if (ok) resolve(val); else reject(val);
    };
    toTimer = setTimeout(function () {
      finish(false, new Error('DWG 解析超时（超过 ' + Math.round(maxMs / 1000) + ' 秒，可能图纸过大或已损坏）'));
    }, maxMs);
    worker.on('message', function (m) {
      if (m && m.ok) finish(true, m.result);
      else finish(false, new Error((m && m.error) || 'DWG 解析失败'));
    });
    worker.on('error', function (err) {
      finish(false, new Error(String((err && err.message) || err || 'DWG 解析失败')));
    });
    worker.on('exit', function (code) {
      if (!settled) finish(false, new Error('DWG 解析线程异常退出（' + code + '）'));
    });
    if (cancelCheck) {
      timer = setInterval(function () {
        if (cancelCheck()) finish(false, new Error('已取消'));
      }, 100);
    }
  });
}

/* OCR 文本拼接：每页都记录起始偏移（空页/失败页也占一个页码），
   recProvPageAt 用数组下标 +1 当页码时，后面的来源页码才不会前移 */
function buildOcrPageText(pageTexts) {
  const parts = [], starts = [];
  let off = 0;
  (pageTexts || []).forEach(function (t, i) {
    t = String(t || '').trim();
    starts.push(off);
    if (!t) return;
    const seg = '第 ' + (i + 1) + ' 页\n' + t;
    parts.push(seg);
    off += seg.length + 2;
  });
  return { text: parts.join('\n\n'), pageStarts: starts };
}
/* 失败页数按实际页数汇总：整批失败记录带 count（=batch.length），单页失败 count=1；
   兼容旧记录没有 count 时按 to-from+1 估算 */
function ocrFailedPageCount(list) {
  return (list || []).reduce(function (n, x) {
    if (!x) return n;
    const a = +x.from || 0, b = +x.to || a;
    return n + (+x.count || Math.max(1, b - a + 1));
  }, 0);
}

async function extractText(file, opts) {
  const oo = opts || {};
  const ext = path.extname(file).toLowerCase();
  /* 超大文件先挡掉，避免 OCR/解压把内存和界面拖死 */
  let st = null;
  try { st = fs.statSync(file); } catch (e) { throw new Error('文件不存在或已被移动'); }
  if (st.size > EXTRACT_MAX_BYTES) throw new Error('文件超过 200MB，暂不自动识别；请拆分或压缩后再试');
  const warnings = [];
  const bigWarn = bigFileWarning(file, st.size);
  if (bigWarn) warnings.push(bigWarn);
  if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
  let text = '', kind = '', pages = 0, readPages = 0, ocrPages = [], ocrCapped = false;
  let pageStarts = [];
  let ocrNeed = [], ocrMax = 40, ocrFailed = [];
  let images = [];
  /* 勾选“文档内图片”时文件会被读两遍（正文 + 内嵌图片）：zip 类文件只解压/加载一次，两边共用 */
  let preZip = null;
  if (oo.docImages && /\.(docx|docm|xlsx|xlsm|xlsb|pptx)$/.test(ext)) {
    try { preZip = await loadZipFile(file); } catch (e) { preZip = null; }
  } else if (oo.docImages && /\.(wps|et|xls)$/.test(ext) && isZipFile(file)) {
    try { preZip = await loadZipFile(file); } catch (e) { preZip = null; }
  }
  if (ext === '.docx' || ext === '.docm') {
    if (looksEncryptedOffice(file)) throw new Error('这个文档有密码保护，无法自动读取：请先取消密码，或另存为无密码的 .docx / PDF 再识别');
    text = await readDocxText(file, preZip); kind = 'docx';
  }
  else if (ext === '.pdf') {
    const r = await readPdfText(file, undefined, oo.cancelCheck, function (p, total) {
      if (oo.progress && (p === total || p % 10 === 0)) { try { oo.progress({ phase: 'pdf', page: p, total: total, name: path.basename(file) }); } catch (e) { } }
    });
    pages = r.pages; readPages = r.read || pages;
    const pageTexts = (r.pageTexts || []).slice();
    /* 逐页判断：电子页保留文字层，只有文字太少的页才 OCR。
       以前整份 PDF 文字够 20 字就完全不 OCR，夹在中间的扫描页会整页丢掉。 */
    const need = [];
    for (let i = 0; i < pageTexts.length; i++) {
      if (String(pageTexts[i] || '').replace(/\s+/g, '').length < 20) need.push(i + 1);
    }
    ocrNeed = need.slice();
    ocrMax = Math.max(1, Math.min(200, parseInt(oo.ocrMax, 10) || 40));
    if (need.length) {
      /* 最多 200 页；每 40 页一批，避免一次渲染太多页把内存撑爆。 */
      const ocrList = need.slice(0, ocrMax);
      const maps = {};
      for (let b = 0; b < ocrList.length; b += 40) {
        if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
        const batch = ocrList.slice(b, b + 40);
        let o;
        try { o = await readPdfOcr(file, batch.length, batch, oo); }
        catch (e) {
          if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
          ocrFailed.push({ from: batch[0], to: batch[batch.length - 1], count: batch.length, error: String((e && e.message) || e).slice(0, 160) });
          continue;
        }
        (o.failed || []).forEach(function (x) { ocrFailed.push({ from: x.page, to: x.page, count: 1, error: String(x.error || '').slice(0, 160) }); });
        Object.keys(o.map || {}).forEach(function (p) { maps[p] = o.map[p]; });
        if (oo.progress) { try { oo.progress({ phase: 'ocr', done: Math.min(b + 40, ocrList.length), total: ocrList.length, name: path.basename(file) }); } catch (e) { } }
      }
      ocrList.forEach(function (p) { if (maps[p]) pageTexts[p - 1] = maps[p]; });
      const oa = buildOcrPageText(pageTexts);
      text = oa.text;
      pageStarts = oa.pageStarts;
      kind = (need.length >= pageTexts.length ? 'pdf-ocr' : 'pdf-mixed');
      ocrPages = ocrList;
      ocrCapped = need.length > ocrList.length;
      if (ocrFailed.length) {
        const failN = ocrFailedPageCount(ocrFailed);
        const pgTxt = ocrFailed.slice(0, 12).map(function (x) { return x.from === x.to ? String(x.from) : x.from + '-' + x.to; }).join('、') + (ocrFailed.length > 12 ? ' 等' : '');
        const why = ocrFailed[0].error ? ('（' + String(ocrFailed[0].error).slice(0, 80) + '）') : '';
        warnings.push('扫描页有 ' + failN + ' 页未完成：第 ' + pgTxt + ' 页' + why + '；这些页按未识别处理，可改用视觉模型读图或人工核对原 PDF');
      }
      if (String(text).replace(/\s+/g, '').length < 10) {
        const fe = ocrFailed.length ? ('；OCR 失败页：' + ocrFailed.map(function (x) { return x.from + '-' + x.to; }).join('、') + (ocrFailed[0].error ? '（' + ocrFailed[0].error + '）' : '')) : '';
        throw new Error('这份 PDF 是扫描件，本机 OCR 也没读出文字' + fe + '；请确认扫描清晰度，或把需要的页面导出成图片后再识别');
      }
    } else {
      text = r.text; kind = 'pdf';
      var poff = 0;
      pageTexts.forEach(function (t) { pageStarts.push(poff); poff += String(t || '').length + 2; });
    }
  }
  else if (TXT_EXT.indexOf(ext) >= 0) { text = decodeTextBuffer(fs.readFileSync(file)); kind = 'text'; }
  else if (ext === '.html' || ext === '.htm') { text = htmlToText(decodeTextBuffer(fs.readFileSync(file))); kind = 'html'; }
  else if (ext === '.csv') { text = csvToTsv(decodeTextBuffer(fs.readFileSync(file))); kind = 'csv'; }
  else if (ext === '.dwg' || ext === '.dxf') {
    const r = await readDwgInWorker(file, oo.cancelCheck);
    text = r.text; kind = 'dwg';
  }
  else if (ext === '.xlsx' || ext === '.xlsm') {
    if (looksEncryptedOffice(file)) throw new Error('这个表格有密码保护，无法自动读取：请先取消密码，或另存为 .xlsx / CSV 再识别');
    text = await readXlsxText(file, oo, preZip); kind = 'xlsx';
  }
  else if (ext === '.xls' || ext === '.xlsb' || ext === '.et') { text = await readXlsText(file, oo, preZip); kind = 'xlsx'; }
  else if (ext === '.wps') { text = await readWpsText(file, preZip, oo.cancelCheck); kind = 'docx'; }
  else if (ext === '.rtf') { text = await readRtfText(file, oo.cancelCheck); kind = 'docx'; }
  else if (ext === '.pptx') { text = await readPptxText(file, preZip); kind = 'pptx'; }
  else if (ext === '.ofd') { text = await readOfdText(file); kind = 'ofd'; }
  else if (IMG_EXT.indexOf(ext) >= 0) { text = await runOcr(file, oo.cancelCheck); kind = 'ocr'; }
  else if (ext === '.doc') { text = await readDocText(file, oo.cancelCheck); kind = 'doc'; }
  else throw new Error('暂不支持该格式：' + ext);
  if (oo.cancelCheck && oo.cancelCheck()) throw new Error('已取消');
  if (oo.docImages) {
    try {
      if (ext === '.docx' || ext === '.docm' || (ext === '.wps' && (preZip || isZipFile(file)))) images = await readDocxImages(file, preZip);
      else if (ext === '.xlsx' || ext === '.xlsm' || ext === '.xlsb' || ((ext === '.et' || ext === '.xls') && (preZip || isZipFile(file)))) images = await readXlsxImages(file, preZip);
      else if (ext === '.pptx') images = await readPptxImages(file, preZip);
    } catch (e) { images = []; }
  }
  if (!String(text).trim() && !(images && images.length)) throw new Error('文件里没读到文字');
  return { text: String(text), kind: kind, pages: pages, read: readPages, ocrPages: ocrPages, ocrCapped: ocrCapped,
    pageStarts: pageStarts,
    ocrNeed: ocrNeed, ocrMax: ocrMax, ocrFailed: ocrFailed, images: images, warnings: warnings, name: path.basename(file), ext: ext };
}

module.exports = { extractText: extractText, bigFileWarning: bigFileWarning, readPdfText: readPdfText, readPdfOcr: readPdfOcr, readPdfPageImages: readPdfPageImages, readDocxText: readDocxText, readDocText: readDocText, readXlsText: readXlsText, readWpsText: readWpsText, runOcr: runOcr, normalizeOcr: normalizeOcr, xmlToText: xmlToText, readXlsxText: readXlsxText, _runPs: runPs, _parsePdf2PngResult: parsePdf2PngResult, _scanRenderedPngs: scanRenderedPngs, _missingPdfPages: missingPdfPages, _buildOcrPageText: buildOcrPageText, _ocrFailedPageCount: ocrFailedPageCount };
