/*
 * 联网更新模块
 *  - 检查更新：GitHub / Gitee Release，或自定义 version.json 地址
 *  - 下载更新：整包 zip（强制 sha256 校验），带进度回调
 *  - 安装更新：退出程序后由批处理备份旧目录、替换文件并重启；替换失败自动回滚
 *  - 一键发布：打包 dist → 压缩 → 创建 Release → 上传附件（发布端用）
 * 所有函数不依赖 electron，路径与配置由调用方传入，便于单测。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Readable } = require('stream');
const netGuard = require('./net-guard.js');

/* 更新包内置验签公钥（Ed25519 SPKI DER base64）。私钥不再放在项目/仓库根目录：
   从环境变量、CI secret 或用户目录 ~/.green-building/update-signing-key.pem 读取，不随安装包分发；
   客户端只认这把公钥签出的清单/更新包签名。 */
const UPDATE_PUBLIC_KEY = 'MCowBQYDK2VwAyEA8cYmGbaaDabcIzzX10LlAKQHwAfSqHP19RaGu2eeGFY=';
function safeAssetNameForSig(meta, urlFallback) { return safeAssetName(meta && meta.assetName, urlFallback); }
function updateSignatureMessage(meta) {
  const version = String((meta && meta.version) || '').trim().replace(/^v/i, '');
  const assetName = safeAssetNameForSig(meta, '');
  const size = String(Number(meta && meta.size) || 0);
  const sha = sha256Text(meta && meta.sha256);
  return 'gbr-update-v1\n' + version + '\n' + assetName + '\n' + size + '\n' + sha;
}
function signUpdateMeta(meta, privateKeyPem) {
  const key = crypto.createPrivateKey(privateKeyPem);
  return crypto.sign(null, Buffer.from(updateSignatureMessage(meta), 'utf8'), key).toString('base64');
}
function verifyUpdateSignature(meta, publicKey) {
  const sigText = String((meta && (meta.sig || meta.signature)) || '').trim();
  if (!sigText) throw new Error('更新包缺少数字签名，已拒绝这次更新');
  if (!sha256Text(meta && meta.sha256)) throw new Error('更新包缺少 sha256 校验值，已拒绝这次更新');
  let ok = false;
  try {
    const pubText = publicKey ? String(publicKey) : UPDATE_PUBLIC_KEY;
    const pub = pubText.indexOf('BEGIN PUBLIC KEY') >= 0
      ? crypto.createPublicKey(pubText)
      : crypto.createPublicKey({ key: Buffer.from(pubText, 'base64'), format: 'der', type: 'spki' });
    ok = crypto.verify(null, Buffer.from(updateSignatureMessage(meta), 'utf8'), pub, Buffer.from(sigText, 'base64'));
  } catch (e) { ok = false; }
  if (!ok) throw new Error('更新包数字签名校验失败，安装包可能被篡改，已拒绝这次更新');
  return true;
}
function defaultSigningKeyPath() {
  return path.join(os.homedir(), '.green-building', 'update-signing-key.pem');
}
function signingKeyFromCfg(cfg) {
  if (cfg && cfg.signingKey) return String(cfg.signingKey);
  if (process.env.GBR_UPDATE_SIGNING_KEY) return String(process.env.GBR_UPDATE_SIGNING_KEY);
  const cands = [];
  if (process.env.GBR_UPDATE_SIGNING_KEY_FILE) cands.push(process.env.GBR_UPDATE_SIGNING_KEY_FILE);
  cands.push(defaultSigningKeyPath());
  for (const p of cands) {
    try { if (p && fs.existsSync(p)) return fs.readFileSync(p, 'utf8'); } catch (e) { }
  }
  throw new Error('缺少更新签名私钥：请通过 GBR_UPDATE_SIGNING_KEY(_FILE) 或放在 ' + defaultSigningKeyPath() + ' 后再发布更新');
}

const DEFAULT_CFG = {
  mode: 'github',            // github | gitee | url
  owner: '',
  repo: '',
  token: '',
  manifestUrl: '',           // mode=url 时使用
  assetPattern: 'win32-x64.*\\.zip$',
  channel: 'stable',
  lastCheck: 0
};

function loadConfig(file) {
  let cfg = { ...DEFAULT_CFG };
  // 随包内置的默认更新源：发布端填一次，所有人装完就能自动检查
  try {
    const bundled = path.join(__dirname, 'update-default.json');
    if (fs.existsSync(bundled)) cfg = { ...cfg, ...JSON.parse(fs.readFileSync(bundled, 'utf8')) };
  } catch (e) { /* ignore */ }
  try {
    if (fs.existsSync(file)) cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (e) { /* 配置损坏时退回默认值 */ }
  return cfg;
}

function saveConfig(file, patch) {
  const cfg = { ...loadConfig(file), ...patch };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

/* ---------- 版本号 ---------- */
function parseVer(v) {
  const s = String(v || '').trim().replace(/^v/i, '').split('+')[0];
  const idx = s.indexOf('-');
  const mainStr = idx >= 0 ? s.slice(0, idx) : s;
  const preStr = idx >= 0 ? s.slice(idx + 1) : '';
  const main = mainStr.split('.').map(n => parseInt(n, 10) || 0);
  const pre = preStr ? preStr.split('.').map(p => (/^\d+$/.test(p) ? Number(p) : p)) : [];
  return { main, pre };
}
function cmpVer(a, b) {
  const x = parseVer(a), y = parseVer(b);
  for (let i = 0; i < Math.max(x.main.length, y.main.length); i++) {
    const d = (x.main[i] || 0) - (y.main[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  /* 正式版（无预发布后缀）高于同主版本的预发布版 */
  if (!x.pre.length && !y.pre.length) return 0;
  if (!x.pre.length) return 1;
  if (!y.pre.length) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (i >= x.pre.length) return -1;
    if (i >= y.pre.length) return 1;
    const px = x.pre[i], py = y.pre[i];
    if (px === py) continue;
    if (typeof px === 'number' && typeof py === 'number') return px > py ? 1 : -1;
    if (typeof px === 'number') return -1;
    if (typeof py === 'number') return 1;
    return px > py ? 1 : -1;
  }
  return 0;
}

/* 所有联网请求都有超时：普通 JSON/文本 30 秒；上传整包/下载整包允许较长时间，
   下载另外按「60 秒无新数据」做空闲超时，避免进程挂死或无期限等待。 */
const FETCH_TIMEOUT = 30000;
const UPLOAD_TIMEOUT = 30 * 60 * 1000;
const DOWNLOAD_IDLE_TIMEOUT = 60000;
const DOWNLOAD_MAX_TIMEOUT = 30 * 60 * 1000;
const MAX_TEXT_RESPONSE_BYTES = 4 * 1024 * 1024;
function timeoutError(sec) {
  const e = new Error(`请求超时（${sec} 秒）`);
  e.code = 'ETIMEDOUT';
  return e;
}
async function assertPublicUpdateUrl(rawUrl) {
  const u = parseHttpUrl(rawUrl);
  if (!u) throw new Error('请求地址必须是公网 https 链接');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  await netGuard.resolvePublicHost(host, '更新');
  return u;
}
async function readResponseTextLimited(res, maxBytes) {
  const limit = Math.max(1, Number(maxBytes) || MAX_TEXT_RESPONSE_BYTES);
  const body = res && res.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const b = Buffer.isBuffer(value) ? value : Buffer.from(value);
      total += b.length;
      if (total > limit) {
        try { await reader.cancel(); } catch (eCancel) { }
        const err = new Error('更新响应内容过大（超过 ' + Math.round(limit / 1024) + ' KB），已中止');
        err.code = 'RESPONSE_TOO_LARGE';
        throw err;
      }
      chunks.push(b);
    }
    return Buffer.concat(chunks, total).toString('utf8');
  }
  const text = await res.text();
  if (Buffer.byteLength(String(text || ''), 'utf8') > limit) {
    const err = new Error('更新响应内容过大（超过 ' + Math.round(limit / 1024) + ' KB），已中止');
    err.code = 'RESPONSE_TOO_LARGE';
    throw err;
  }
  return text;
}
async function fetchTextWithTimeout(url, opts, timeoutMs) {
  const ms = timeoutMs || FETCH_TIMEOUT;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  const baseOpts = Object.assign({}, opts || {});
  const maxTextBytes = Number(baseOpts.maxTextBytes) > 0 ? Number(baseOpts.maxTextBytes) : MAX_TEXT_RESPONSE_BYTES;
  delete baseOpts.maxTextBytes;
  const hasBody = baseOpts.body != null;
  let cur = String(url), redirects = 0;
  try {
    while (true) {
      const u = await assertPublicUpdateUrl(cur);
      const curOpts = Object.assign({}, baseOpts);
      const res = await fetch(cur, Object.assign({}, curOpts, { redirect: 'manual', signal: ac.signal }));
      const st = (res && typeof res.status === 'number') ? res.status : 200;
      if (st >= 300 && st < 400) {
        let loc = '';
        try { loc = (res.headers && res.headers.get) ? (res.headers.get('location') || '') : ''; } catch (eL) { loc = ''; }
        if (!loc) { const text = await readResponseTextLimited(res, maxTextBytes); return { res, text, url: cur }; }
        if (hasBody) throw new Error('更新请求不允许携带请求体重定向，已拒绝');
        if (redirects++ >= 4) throw new Error('更新请求重定向次数过多，已中止');
        const nx = new URL(loc, cur);
        if (!parseHttpUrl(nx.href)) throw new Error('更新请求被重定向到非 HTTPS 或内网地址，已拒绝');
        if (nx.origin !== u.origin) {
          /* 跨域重定向时去掉 Authorization，绝不把 GitHub/Gitee 令牌带到未授权域名 */
          if (baseOpts.headers) {
            const hh = Object.assign({}, baseOpts.headers);
            delete hh.Authorization; delete hh.authorization;
            baseOpts.headers = hh;
          }
          const okHost = /(^|\.)githubusercontent\.com$/i.test(nx.hostname) || /(^|\.)github\.com$/i.test(nx.hostname);
          if (!okHost) throw new Error('更新请求被重定向到未授权域名（' + nx.hostname + '），已拒绝');
        }
        cur = nx.href;
        continue;
      }
      const text = await readResponseTextLimited(res, maxTextBytes);
      return { res, text, url: cur };
    }
  } catch (e) {
    if (e && e.name === 'AbortError') throw timeoutError(Math.round(ms / 1000));
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
function parseJsonSafe(text) {
  try { return JSON.parse(String(text || '')); }
  catch (e) { return { _raw: String(text || '').slice(0, 200) }; }
}

/* ---------- 网络 ---------- */
function parseHttpUrl(u) {
  /* 更新链路强制 HTTPS：明文 HTTP 可被中间人替换清单和安装包，sha256 无法防传输篡改 */
  return netGuard.parseHttpsUrlSync(u);
}
/* 只有真正发往 GitHub API / Gitee 的地址才附带令牌，避免被任意 URL 借道带走 */
function isGithubApi(url) {
  const u = parseHttpUrl(url);
  return !!u && u.protocol === 'https:' && (u.hostname === 'api.github.com' || u.hostname === 'uploads.github.com');
}
function isGiteeHost(url) {
  const u = parseHttpUrl(url);
  return !!u && u.protocol === 'https:' && (u.hostname === 'gitee.com' || /\.gitee\.com$/i.test(u.hostname));
}
function headers(cfg, extra, url) {
  const h = { 'User-Agent': 'GreenBuildingReport-Updater', 'Accept': 'application/json', ...(extra || {}) };
  if (cfg.mode === 'github' && cfg.token && (!url || isGithubApi(url))) h['Authorization'] = 'Bearer ' + cfg.token;
  /* Gitee 令牌改放请求头，不再拼到 URL 查询串里，避免出现在访问日志/代理/崩溃转储中 */
  if (cfg.mode === 'gitee' && cfg.token && (!url || isGiteeHost(url))) h['Authorization'] = 'Bearer ' + cfg.token;
  return h;
}

async function getJson(url, cfg) {
  if (!parseHttpUrl(url)) throw new Error('更新地址不是有效的 http/https 链接');
  const { res, text } = await fetchTextWithTimeout(url, { headers: headers(cfg, null, url) }, FETCH_TIMEOUT);
  if (!res.ok) throw new Error(`请求失败 ${res.status}：${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch (e) { throw new Error('返回内容不是 JSON：' + text.slice(0, 120)); }
}

function pickAsset(assets, pattern) {
  const list = (assets || []).filter(a => a && (a.browser_download_url || a.download_url || a.url));
  if (!list.length) return null;
  let re = null;
  try { re = new RegExp(pattern || '\\.zip$', 'i'); } catch (e) { re = /\.zip$/i; }
  /* 兜底只能是安装包类文件：退回 list[0] 会把发布端一起传的 .sha256 当安装包下载，解压必然失败 */
  return list.find(a => re.test(a.name || '')) || list.find(a => /\.(zip|exe|7z)$/i.test(a.name || '')) || null;
}

function sha256Text(v) {
  const m = String(v || '').match(/\b[a-f0-9]{64}\b/i);
  return m ? m[0].toLowerCase() : '';
}

function sha256FromSidecar(txt, assetName) {
  const s = String(txt || '');
  const want = path.basename(String(assetName || '')).toLowerCase();
  const lines = s.split(/\r?\n/);
  const hashes = [];
  for (const line of lines) {
    const m = /^\s*([a-f0-9]{64})(?:\s+\*?(.+?))?\s*$/i.exec(line);
    if (!m) continue;
    const h = m[1].toLowerCase();
    hashes.push(h);
    if (want && m[2]) {
      const fn = path.basename(m[2].trim()).toLowerCase();
      if (fn === want) return h;
    }
  }
  /* 单文件 .sha256（全文仅含 1 个哈希）直接采用；多文件 SHA256SUMS 找不到目标文件名则拒绝 */
  if (hashes.length === 1) return hashes[0];
  if (hashes.length === 0) return sha256Text(s);
  return '';
}

function safeAssetName(name, urlFallback) {
  let raw = String(name || '').trim();
  if (!raw && urlFallback) {
    try { raw = path.basename(decodeURIComponent(new URL(urlFallback).pathname || '')); }
    catch (e) { raw = path.basename(String(urlFallback).split(/[?#]/)[0]); }
  }
  raw = path.basename(raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')).trim();
  if (!raw || raw === '.' || raw === '..') return 'update.zip';
  return raw;
}

function assetUrl(cfg, asset) {
  if (!asset) return '';
  return (cfg.mode === 'github' && cfg.token && asset.url)
    ? asset.url
    : (asset.browser_download_url || asset.download_url || '');
}

function pickSidecar(assets, assetName) {
  const list = (assets || []).filter(a => a && a.name && (a.browser_download_url || a.download_url || a.url));
  const want = String(assetName || '').toLowerCase();
  const exact = list.find(a => {
    const n = String(a.name || '').toLowerCase();
    return want && (n === want + '.sha256' || n === want + '.sha256.txt' ||
      n === want + '.sha256sum' || n === want + '.sha256sum.txt' ||
      n === want + '.sha256sums' || n === want + '.sha256sums.txt');
  });
  if (exact) return exact;
  /* 兼容把所有哈希写在一个 SHA256SUMS / SHA256SUMS.txt 里的发布方式 */
  return list.find(a => /(^|[._-])sha256(?:sums?)?(?:\.txt)?$/i.test(a.name || '')) || null;
}

function pickSignature(assets, assetName) {
  const list = (assets || []).filter(a => a && a.name && (a.browser_download_url || a.download_url || a.url));
  const want = String(assetName || '').toLowerCase();
  if (!want) return null;
  return list.find(a => {
    const n = String(a.name || '').toLowerCase();
    return n === want + '.sig' || n === want + '.sig.txt' || n === want + '.signature';
  }) || null;
}

async function fetchText(url, cfg) {
  if (!parseHttpUrl(url)) throw new Error('校验文件地址不是有效的 https 公网链接');
  const h = { 'User-Agent': 'GreenBuildingReport-Updater' };
  if (cfg && cfg.token && cfg.mode === 'github' && isGithubApi(url)) {
    h['Authorization'] = 'Bearer ' + cfg.token;
    if (/api\.github\.com\/repos\/.*\/releases\/assets\//i.test(url)) h['Accept'] = 'application/octet-stream';
  }
  if (cfg && cfg.token && cfg.mode === 'gitee' && isGiteeHost(url)) {
    h['Authorization'] = 'Bearer ' + cfg.token;
  }
  const { res, text } = await fetchTextWithTimeout(url, { headers: h, redirect: 'manual' }, FETCH_TIMEOUT);
  if (!res.ok) throw new Error(`读取校验文件失败 ${res.status}`);
  return text;
}

async function checkUpdate(cfg, currentVersion, opts) {
  const verifyPub = opts && opts.publicKey ? String(opts.publicKey) : '';
  if (cfg.mode === 'url') {
    if (!cfg.manifestUrl) throw new Error('尚未配置更新地址');
    const m = await getJson(cfg.manifestUrl, cfg);
    if (!m || !m.version || !m.url) throw new Error('更新清单格式不正确（需包含 version 与 url）');
    if (!parseHttpUrl(m.url)) throw new Error('更新清单里的下载地址不是有效的 https 公网链接');
    const hasUpdate = cmpVer(m.version, currentVersion) > 0;
    const sha = sha256Text(m.sha256);
    const assetName = safeAssetName(m.assetName, m.url);
    const size = Number(m.size) || 0;
    const sig = String(m.sig || m.signature || '').trim();
    if (hasUpdate) {
      if (!sha) throw new Error('更新清单缺少 sha256 校验值，已拒绝这次更新');
      verifyUpdateSignature({ version: m.version, assetName: assetName, size: size, sha256: sha, sig: sig }, verifyPub);
    }
    return {
      hasUpdate,
      version: m.version, notes: m.notes || '', size: size,
      sha256: sha, sig: sig, url: m.url, assetName: assetName, source: cfg.manifestUrl
    };
  }
  if (!cfg.owner || !cfg.repo) throw new Error('尚未配置仓库（owner / repo）');
  const api = cfg.mode === 'gitee'
    ? `https://gitee.com/api/v5/repos/${cfg.owner}/${cfg.repo}/releases/latest`
    : `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/releases/latest`;
  const rel = await getJson(api, cfg);
  const ver = String(rel.tag_name || rel.name || '').replace(/^v/i, '');
  const asset = pickAsset(rel.assets || [], cfg.assetPattern);
  if (!ver) throw new Error('未能从 Release 读取版本号');
  const hasUpdate = cmpVer(ver, currentVersion) > 0;
  if (!asset) throw new Error('该版本没有可下载的安装包');
  /* 发布端会同时上传 <安装包>.sha256 和 <安装包>.sig；老版本没有签名文件时拒绝更新。 */
  let sha = sha256Text((cfg.sha256Map && cfg.sha256Map[ver]) || '');
  if (!sha && hasUpdate) {
    const sidecar = pickSidecar(rel.assets || [], asset.name);
    if (sidecar) {
      const txt = await fetchText(assetUrl(cfg, sidecar), cfg);
      sha = sha256FromSidecar(txt, asset.name);
      if (!sha) throw new Error('更新包的 sha256 文件内容无效或未匹配到目标安装包，已拒绝这次更新');
    }
  }
  if (hasUpdate && !sha) throw new Error('更新包缺少 sha256 校验值，已拒绝这次更新');
  let sig = '';
  if (hasUpdate) {
    const sigAsset = pickSignature(rel.assets || [], asset.name);
    if (!sigAsset) throw new Error('该版本缺少更新包数字签名（.sig），已拒绝这次更新');
    sig = String(await fetchText(assetUrl(cfg, sigAsset), cfg)).trim();
    verifyUpdateSignature({ version: ver, assetName: asset.name, size: Number(asset.size) || 0, sha256: sha, sig: sig }, verifyPub);
  }
  /* GitHub 私有仓库下载需通过资产 API URL + Accept: application/octet-stream */
  const dlUrl = assetUrl(cfg, asset);
  return {
    hasUpdate,
    version: ver,
    notes: rel.body || '',
    size: asset.size || 0,
    sha256: sha,
    sig: sig,
    url: dlUrl,
    assetName: asset.name,
    source: rel.html_url || api
  };
}

async function downloadUpdate(info, destDir, onProgress, cfg) {
  if (!info || !info.url) throw new Error('该版本没有可下载的安装包');
  if (!parseHttpUrl(info.url)) throw new Error('下载地址不是有效的 https 公网链接');
  await assertPublicUpdateUrl(info.url);
  const expectSha = sha256Text(info.sha256);
  const expectSize = Number(info.size || 0);
  if (!expectSha) throw new Error('更新包缺少 sha256 校验值，已拒绝下载');
  /* 下载前再次验签：即使渲染层或中间文件被篡改，也换不掉已签名的版本/摘要 */
  verifyUpdateSignature({ version: info.version, assetName: info.assetName, size: info.size, sha256: expectSha, sig: info.sig });
  fs.mkdirSync(destDir, { recursive: true });
  const safeName = safeAssetName(info.assetName, info.url);
  const file = path.join(destDir, safeName);
  const dlHeaders = { 'User-Agent': 'GreenBuildingReport-Updater' };
  let dlUrl = info.url;
  if (cfg && cfg.token) {
    if (cfg.mode === 'github') {
      if (isGithubApi(dlUrl)) {
        dlHeaders['Authorization'] = 'Bearer ' + cfg.token;
        if (/api\.github\.com\/repos\/.*\/releases\/assets\//i.test(dlUrl)) {
          dlHeaders['Accept'] = 'application/octet-stream';
        }
      }
    } else if (cfg.mode === 'gitee' && isGiteeHost(dlUrl)) {
      dlHeaders['Authorization'] = 'Bearer ' + cfg.token;
    }
  }
  const ac = new AbortController();
  let idleTimer = null;
  const totalTimer = setTimeout(() => ac.abort(), DOWNLOAD_MAX_TIMEOUT);
  const armIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ac.abort(), DOWNLOAD_IDLE_TIMEOUT);
  };
  let done = 0;
  let out = null;
  const closeAndUnlink = async () => {
    if (out) {
      const s = out; out = null;
      if (!s.closed) {
        await new Promise(resolve => {
          const t = setTimeout(resolve, 1000);
          s.once('close', () => { clearTimeout(t); resolve(); });
          try { s.destroy(); } catch (e) { clearTimeout(t); resolve(); }
        });
      }
    }
    try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (e) { }
  };
  try {
    armIdle();
    /* 手动跟随重定向：逐跳要求 https 公网地址、限定可跳转域名，跨域立即去掉令牌头 */
    let res = null, redirects = 0;
    while (true) {
      const curU = await assertPublicUpdateUrl(dlUrl);
      const curHeaders = Object.assign({}, dlHeaders);
      res = await fetch(dlUrl, { headers: curHeaders, redirect: 'manual', signal: ac.signal });
      const st = Number(res.status) || 0;
      if (st >= 300 && st < 400) {
        let loc = '';
        try { loc = (res.headers && res.headers.get) ? (res.headers.get('location') || '') : ''; } catch (eL) { loc = ''; }
        if (!loc) throw new Error('下载重定向缺少目标地址');
        if (++redirects > 5) throw new Error('下载重定向次数过多，已中止');
        const nx = new URL(loc, dlUrl);
        if (!parseHttpUrl(nx.href)) throw new Error('下载被重定向到非 HTTPS 或内网地址，已拒绝');
        if (nx.origin !== curU.origin) {
          const okHost = /(^|\.)githubusercontent\.com$/i.test(nx.hostname) || /(^|\.)github\.com$/i.test(nx.hostname) ||
            (isGiteeHost(dlUrl) && isGiteeHost(nx.href));
          if (!okHost) throw new Error('下载被重定向到未授权域名，已拒绝：' + nx.hostname);
          delete dlHeaders.Authorization; delete dlHeaders.authorization;
        }
        dlUrl = nx.href;
        continue;
      }
      break;
    }
    if (!res.ok) throw new Error(`下载失败 ${res.status}`);
    const rawLen = (res.headers && typeof res.headers.get === 'function') ? res.headers.get('content-length') : '';
    const headerLen = Number(rawLen || 0);
    if (expectSize > 0 && headerLen > expectSize) {
      throw new Error(`校验失败：下载响应声明大小超过已签名大小（期望 ${expectSize} 字节，声明 ${headerLen} 字节），已中止`);
    }
    const total = Number(rawLen || info.size || 0);
    const hash = crypto.createHash('sha256');
    const body = res.body;
    if (!body) throw new Error('下载响应为空');
    out = fs.createWriteStream(file);
    let writeErr = null;
    out.on('error', err => { writeErr = err; });
    for await (const chunk of Readable.fromWeb(body)) {
      armIdle();
      if (writeErr) throw writeErr;
      done += chunk.length;
      if (expectSize > 0 && done > expectSize) {
        throw new Error(`校验失败：下载内容超过已签名大小（期望 ${expectSize} 字节，已接收 ${done} 字节），已中止`);
      }
      hash.update(chunk);
      if (!out.write(chunk)) {
        await new Promise((resolve, reject) => {
          const onDrain = () => { out.off('error', onErr); resolve(); };
          const onErr = err => { out.off('drain', onDrain); reject(err); };
          out.once('drain', onDrain);
          out.once('error', onErr);
        });
      }
      if (onProgress) onProgress({ received: done, total, percent: total ? Math.floor(done * 100 / total) : 0 });
    }
    if (writeErr) throw writeErr;
    await new Promise((res2, rej) => out.end(err => err ? rej(err) : res2()));
    out = null;
    const digest = hash.digest('hex');
    if (expectSize && done !== expectSize) {
      try { fs.unlinkSync(file); } catch (e) { }
      throw new Error(`校验失败：文件大小不一致（期望 ${expectSize} 字节，实际 ${done} 字节）`);
    }
    if (digest.toLowerCase() !== expectSha) {
      try { fs.unlinkSync(file); } catch (e) { }
      throw new Error('校验失败：sha256 不一致，安装包可能不完整或被替换，请重试');
    }
    return { file, sha256: digest, size: done };
  } catch (err) {
    await closeAndUnlink();
    if (err && err.name === 'AbortError') throw new Error('下载超时（60 秒无数据或总时长超过 30 分钟），已中断');
    throw err;
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    clearTimeout(totalTimer);
  }
}

/* 安装：写一个纯 ASCII 的批处理，等程序退出后解压覆盖并重启。
   覆盖前先完整备份旧安装目录；覆盖失败自动回滚；并用 pending-update journal + 标记文件
   让应用下次启动时能识别中断的半更新并恢复旧版本，避免留下半安装。 */
const UPDATE_JOURNAL_NAME = 'pending-update.json';
function updateJournalPath(backupRoot) {
  return path.join(backupRoot || path.join(os.tmpdir(), 'gb-update-backups'), UPDATE_JOURNAL_NAME);
}
function updateMarkerPath(journalPath, name) { return String(journalPath) + '.' + name; }
function writeUpdateJournal(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function clearUpdateMarkers(journalPath) {
  for (const name of ['backup-complete', 'done', 'rolled-back']) {
    try { fs.unlinkSync(updateMarkerPath(journalPath, name)); } catch (e) { }
  }
}
function pruneBackups(root, keep) {
  try {
    const dirs = fs.readdirSync(root, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
      .sort();
    for (const name of dirs.slice(0, Math.max(0, dirs.length - (keep || 2)))) {
      fs.rmSync(path.join(root, name), { recursive: true, force: true });
    }
  } catch (e) { /* 备份清理失败不影响更新 */ }
}

function applyUpdate(zipPath, installDir, opts) {
  opts = (opts && typeof opts === 'object') ? opts : {};
  const stamp = new Date().toISOString().replace(/[-:T\.Z]/g, '').slice(0, 14);
  const backupRoot = opts.backupRoot || path.join(os.tmpdir(), 'gb-update-backups');
  const backup = path.join(backupRoot, stamp + '-' + path.basename(installDir));
  const tmp = path.join(os.tmpdir(), 'gb-update-' + Date.now());
  const journal = opts.journalPath || updateJournalPath(backupRoot);
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(backupRoot, { recursive: true });
  pruneBackups(backupRoot, 2);
  clearUpdateMarkers(journal);
  const bat = path.join(os.tmpdir(), 'gb-apply-' + Date.now() + '.bat');
  const log = path.join(os.tmpdir(), 'gb-update-error.log');
  const startLine = opts.noStart ? 'rem start disabled (test/quiet update)' : 'if defined APPEXE start "" "%APPEXE%"';
  const lines = [
    '@echo off',
    'setlocal',
    'set "ZIP=%~1"',
    'set "TMPD=%~2"',
    'set "DST=%~3"',
    'set "BAK=%~4"',
    'set "WAITPID=%~5"',
    'set "ORIGEXE=%~6"',
    'set "JOURNAL=%~7"',
    'set "LOG=%TEMP%\\gb-update-error.log"',
    /* detached + stdio:ignore 没有控制台输入，timeout /t 直接报错退出；改为轮询主进程 PID 是否退出（最多 30 秒） */
    'if defined WAITPID powershell -NoProfile -ExecutionPolicy Bypass -Command "$id=%WAITPID%; $sw=[System.Diagnostics.Stopwatch]::StartNew(); while($sw.ElapsedMilliseconds -lt 30000){ try{ $null=[System.Diagnostics.Process]::GetProcessById($id) } catch { break }; Start-Sleep -Milliseconds 250 }" >nul 2>&1',
    'ping -n 2 127.0.0.1 >nul',
    'if exist "%TMPD%" rd /s /q "%TMPD%"',
    'mkdir "%TMPD%"',
    /* Expand-Archive (.NET) 处理 UTF-8 中文文件名更可靠；失败再用 tar 兜底 */
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference=\'SilentlyContinue\'; Expand-Archive -LiteralPath $env:ZIP -DestinationPath $env:TMPD -Force" 2>nul',
    'if errorlevel 1 tar -xf "%ZIP%" -C "%TMPD%" 2>nul',
    'if errorlevel 1 goto :bad',
    'set "SRC=%TMPD%"',
    'if not exist "%TMPD%\\*.exe" (',
    '  for /d %%d in ("%TMPD%\\*") do (',
    '    if exist "%%~fd\\*.exe" set "SRC=%%~fd"',
    '  )',
    ')',
    'if not exist "%SRC%\\*.exe" goto :bad',
    'if not exist "%DST%\\*.exe" goto :bad',
    'if exist "%BAK%" rd /s /q "%BAK%"',
    'mkdir "%BAK%"',
    'if errorlevel 1 goto :bad',
    'robocopy "%DST%" "%BAK%" /E /R:3 /W:1 /NFL /NDL /NJH /NJS',
    'if errorlevel 8 goto :bad',
    'echo ok> "%JOURNAL%.backup-complete"',
    'robocopy "%SRC%" "%DST%" /E /R:8 /W:2 /NFL /NDL /NJH /NJS',
    'if errorlevel 8 goto :rollback',
    'echo ok> "%JOURNAL%.done"',
    'del /q "%JOURNAL%" 2>nul',
    'del /q "%ZIP%" 2>nul',
    'goto :restart',
    ':rollback',
    'echo [%date% %time%] update copy failed; restoring "%BAK%" > "%LOG%"',
    'robocopy "%BAK%" "%DST%" /MIR /R:8 /W:2 /NFL /NDL /NJH /NJS',
    'if errorlevel 8 echo [%date% %time%] rollback FAILED >> "%LOG%"',
    'if errorlevel 8 goto :cleanup',
    'echo ok> "%JOURNAL%.rolled-back"',
    'del /q "%JOURNAL%" 2>nul',
    'goto :restart',
    ':bad',
    'echo [%date% %time%] update aborted before replacing install dir > "%LOG%"',
    'del /q "%JOURNAL%" 2>nul',
    'goto :cleanup',
    ':restart',
    'set "APPEXE="',
    'if defined ORIGEXE if exist "%DST%\\%ORIGEXE%" set "APPEXE=%DST%\\%ORIGEXE%"',
    'for %%f in ("%DST%\\*.exe") do if not defined APPEXE set "APPEXE=%%~ff"',
    startLine,
    ':cleanup',
    'rd /s /q "%TMPD%" 2>nul',
    'del "%~f0"'
  ];
  fs.writeFileSync(bat, lines.join('\r\n') + '\r\n', 'latin1');
  if (opts.dryRun) return { bat, tmp, backup, journal, dryRun: true };
  writeUpdateJournal(journal, {
    version: 1, state: 'installing', installDir, backup, tmp, bat,
    zipPath, startedAt: Date.now()
  });
  const qArg = s => '"' + String(s == null ? '' : s).replace(/"/g, '') + '"';
  /* 第 7 个参数固定传 journal；exeName 仍放第 6 个，和批处理里的 %~6 / %~7 对齐 */
  const batArgs = [bat, zipPath, tmp, installDir, backup, opts.waitPid ? String(opts.waitPid) : '', opts.exeName ? path.basename(String(opts.exeName)) : '', journal];
  /* Windows cmd.exe /d /s /c 显式剥离最外层引号，避免路径含空格时多参数引号被错误剥离 */
  const cmdLine = '"' + batArgs.map(qArg).join(' ') + '"';
  let child;
  try {
    child = spawn('cmd.exe', ['/d', '/s', '/c', cmdLine], {
      detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true
    });
  } catch (e) {
    try { fs.unlinkSync(journal); } catch (e2) { }
    throw e;
  }
  child.unref();
  return { bat, tmp, backup, journal };
}

/* 启动恢复：上次更新在复制/回滚途中被打断（journal 仍在且备份完整、未标记 done/rolled-back），
   在创建窗口前拉起恢复批处理：等当前进程退出 → 用备份覆盖回安装目录 → 重启旧版本。 */
function recoverPendingUpdate(opts) {
  opts = (opts && typeof opts === 'object') ? opts : {};
  const backupRoot = opts.backupRoot || path.join(os.tmpdir(), 'gb-update-backups');
  const journal = opts.journalPath || updateJournalPath(backupRoot);
  if (!fs.existsSync(journal)) { clearUpdateMarkers(journal); return { found: false }; }
  let j = null;
  try { j = JSON.parse(fs.readFileSync(journal, 'utf8')); }
  catch (e) { return { found: true, error: '更新恢复日志损坏，无法自动恢复', journal }; }
  const backup = String((j && j.backup) || '');
  const installDir = String((j && j.installDir) || '');
  const done = fs.existsSync(updateMarkerPath(journal, 'done'));
  const rolled = fs.existsSync(updateMarkerPath(journal, 'rolled-back'));
  const backupComplete = fs.existsSync(updateMarkerPath(journal, 'backup-complete'));
  if (done || rolled || !backupComplete) {
    try { fs.unlinkSync(journal); } catch (e) { }
    clearUpdateMarkers(journal);
    pruneBackups(backupRoot, 2);
    return { found: true, recovered: false, state: done ? 'done' : (rolled ? 'rolled-back' : 'incomplete-backup'), backup };
  }
  if (!backup || !installDir || !fs.existsSync(backup) || !fs.existsSync(installDir)) {
    return { found: true, error: '更新备份或安装目录缺失，无法自动恢复', journal, backup, installDir };
  }
  const stamp = new Date().toISOString().replace(/[-:T\.Z]/g, '').slice(0, 14);
  const bat = path.join(os.tmpdir(), 'gb-recover-' + stamp + '-' + process.pid + '.bat');
  const log = path.join(os.tmpdir(), 'gb-update-recover.log');
  const startLine = opts.noStart ? 'rem start disabled (test/quiet recovery)' : 'if defined APPEXE start "" "%APPEXE%"';
  const lines = [
    '@echo off',
    'setlocal',
    'set "DST=%~1"',
    'set "BAK=%~2"',
    'set "JOURNAL=%~3"',
    'set "WAITPID=%~4"',
    'set "ORIGEXE=%~5"',
    'if defined WAITPID powershell -NoProfile -ExecutionPolicy Bypass -Command "$id=%WAITPID%; $sw=[System.Diagnostics.Stopwatch]::StartNew(); while($sw.ElapsedMilliseconds -lt 30000){ try{ $null=[System.Diagnostics.Process]::GetProcessById($id) } catch { break }; Start-Sleep -Milliseconds 250 }" >nul 2>&1',
    'ping -n 2 127.0.0.1 >nul',
    'robocopy "%BAK%" "%DST%" /MIR /R:8 /W:2 /NFL /NDL /NJH /NJS',
    'if errorlevel 8 (',
    '  echo [%date% %time%] startup recovery rollback FAILED > "' + log.replace(/"/g, '') + '"',
    '  goto :cleanup',
    ')',
    'echo ok> "%JOURNAL%.rolled-back"',
    'del /q "%JOURNAL%" 2>nul',
    'set "APPEXE="',
    'if defined ORIGEXE if exist "%DST%\\%ORIGEXE%" set "APPEXE=%DST%\\%ORIGEXE%"',
    'for %%f in ("%DST%\\*.exe") do if not defined APPEXE set "APPEXE=%%~ff"',
    startLine,
    ':cleanup',
    'del "%~f0"'
  ];
  fs.writeFileSync(bat, lines.join('\r\n') + '\r\n', 'latin1');
  if (opts.dryRun) return { found: true, recovered: true, dryRun: true, journal, backup, bat };
  const qArg = s => '"' + String(s == null ? '' : s).replace(/"/g, '') + '"';
  const batArgs = [bat, installDir, backup, journal, opts.waitPid ? String(opts.waitPid) : '', opts.exeName ? path.basename(String(opts.exeName)) : ''];
  const cmdLine = '"' + batArgs.map(qArg).join(' ') + '"';
  const child = spawn('cmd.exe', ['/d', '/s', '/c', cmdLine], {
    detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true
  });
  child.unref();
  return { found: true, recovered: true, journal, backup, bat };
}

/* ---------- 发布端 ---------- */
function runNode(script, cwd, onLog) {
  return new Promise((resolve, reject) => {
    /* 不能写死 node.exe：打包版机器上没有全局 Node，spawn 直接 ENOENT。
       Electron 自带 Node，用 ELECTRON_RUN_AS_NODE 让 process.execPath 以纯 Node 方式跑脚本。 */
    const env = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' });
    const p = spawn(process.execPath, [script], { cwd, env });
    const pipe = d => { const s = d.toString(); if (onLog) onLog(s); };
    p.stdout.on('data', pipe); p.stderr.on('data', pipe);
    p.on('error', reject);
    p.on('exit', code => code === 0 ? resolve() : reject(new Error('构建失败，退出码 ' + code)));
  });
}

function zipDir(srcDir, outZip) {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      'if (Test-Path -LiteralPath $env:GB_OUT_ZIP) { Remove-Item -LiteralPath $env:GB_OUT_ZIP -Force }; Get-ChildItem -LiteralPath $env:GB_SRC_DIR -Force | Compress-Archive -DestinationPath $env:GB_OUT_ZIP -CompressionLevel Optimal'],
      { env: Object.assign({}, process.env, { GB_SRC_DIR: srcDir, GB_OUT_ZIP: outZip }) });
    let err = '';
    ps.stderr.on('data', d => err += d.toString());
    ps.on('error', reject);
    ps.on('exit', c => c === 0 ? resolve(outZip) : reject(new Error('压缩失败：' + err.slice(0, 300))));
  });
}

async function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', chunk => h.update(chunk));
    s.on('error', reject);
    s.on('end', () => resolve(h.digest('hex')));
  });
}

/* 流式 multipart 上传：不再 fs.readFileSync 整包进内存；filename* 保留中文名，filename 给服务器一个 ASCII 兜底 */
function multipartFileStream(filePath, fieldName, fileName) {
  const boundary = '----GreenBuilding' + crypto.randomBytes(12).toString('hex');
  const asciiName = String(fileName || 'file').replace(/[^\x20-\x7e]/g, '_').replace(/["\\\r\n]/g, '_');
  const head = Buffer.from(
    '--' + boundary + '\r\n' +
    'Content-Disposition: form-data; name="' + fieldName + '"; filename="' + asciiName + '"; filename*=UTF-8\'\'' + encodeURIComponent(fileName || 'file') + '\r\n' +
    'Content-Type: application/octet-stream\r\n\r\n', 'utf8');
  const tail = Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8');
  const size = fs.statSync(filePath).size;
  const body = Readable.from((async function* () {
    yield head;
    for await (const chunk of fs.createReadStream(filePath)) yield chunk;
    yield tail;
  })());
  return { boundary, body, length: head.length + size + tail.length };
}

async function publishUpdate(cfg, opt, onLog) {
  const log = s => onLog && onLog(String(s).replace(/\s+$/, ''));
  let dir = opt.dir;
  /* 跳过打包时直接复用现有 dist 目录，不能等打包分支再赋值，否则必报“找不到打包目录：undefined” */
  if (opt.skipBuild && !dir) {
    dir = path.join(path.dirname(opt.desktopDir), 'dist', opt.distName || '绿色建筑自评估报告-win32-x64');
  }
  /* 打包前会把 package.json 的版本号改成本次发布版本；发布失败要还原，
     否则源码版本号被改成“发布失败的那个版本”，下次打包会带着错版本号出去。 */
  let pkgBackup = null;
  const restorePkg = () => {
    if (!pkgBackup) return;
    try {
      fs.writeFileSync(pkgBackup.file, pkgBackup.text, 'utf8');
      log('· 发布未完成，package.json 已还原到 ' + pkgBackup.version);
    } catch (e) { log('· package.json 还原失败：' + e.message); }
    pkgBackup = null;
  };
  if (!opt.skipBuild) {
    log('· 正在打包（node build.js）…');
    // 先写入随包默认更新源，确保当次打出的安装包内置最新更新源（GitHub / Gitee 均生效）
    saveBundledSource(cfg);
    // 把 package.json 的版本号对齐到本次发布版本，避免客户端升级后仍显示旧版本
    const pkgFile = path.join(opt.desktopDir, 'package.json');
    try {
      const raw = fs.readFileSync(pkgFile, 'utf8');
      const pkg = JSON.parse(raw);
      if (pkg.version !== opt.version) {
        pkgBackup = { file: pkgFile, text: raw, version: String(pkg.version || '') };
        pkg.version = opt.version;
        fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2), 'utf8');
        log('· 版本号已更新为 ' + opt.version);
      }
    } catch (e) { log('· 读取 package.json 失败：' + e.message); }
    try { await runNode(path.join(opt.desktopDir, 'build.js'), opt.desktopDir, log); }
    catch (e) { restorePkg(); throw e; }
    dir = path.join(path.dirname(opt.desktopDir), 'dist', opt.distName || '绿色建筑自评估报告-win32-x64');
  }
  if (!dir || !fs.existsSync(dir)) { restorePkg(); throw new Error('找不到打包目录：' + dir); }
  let zip = '', sidecar = '', sigPath = '', keepZip = false;
  try {
  zip = path.join(os.tmpdir(), `gbr-${opt.version}.zip`);
  log('· 正在压缩 ' + dir);
  await zipDir(dir, zip);
  const size = fs.statSync(zip).size;
  const sha = await sha256File(zip);
  log(`· 压缩完成：${(size / 1048576).toFixed(1)} MB，sha256 ${sha.slice(0, 16)}…`);
  /* GitHub 上传附件会把非 ASCII 文件名替换成 '-'，导致签名里的 assetName 与实际附件名不一致；统一用 ASCII 包名 */
  const assetName = `green-building-report-${opt.version}-win32-x64.zip`;
  /* 校验文件必须和安装包一起发布；客户端没有 sha256 就拒绝下载。 */
  sidecar = zip + '.sha256';
  fs.writeFileSync(sidecar, sha + '  ' + assetName + '\n', 'utf8');
  /* 数字签名：绑定版本、文件名、大小与 sha256；客户端用内置公钥验签，缺签名或签名不符直接拒绝 */
  const sig = signUpdateMeta({ version: opt.version, assetName: assetName, size: size, sha256: sha }, signingKeyFromCfg(cfg));
  sigPath = zip + '.sig';
  fs.writeFileSync(sigPath, sig + '\n', 'utf8');
  log('· 已生成更新签名（Ed25519）');

  if (cfg.mode === 'url') {
    keepZip = true;   /* 自定义地址模式需要用户手工上传，保留本地 zip 和校验文件 */
    log('· 当前为自定义地址模式：更新包已生成，请手工上传到你的服务器');
    log('  本地文件：' + zip);
    log('  校验文件：' + sidecar);
    log('  签名文件：' + sigPath);
    log('  清单内容：' + JSON.stringify({ version: opt.version, assetName: assetName, url: '<你的下载地址>/' + assetName, size, sha256: sha, sig: sig }, null, 2));
    return { file: zip, sha256: sha, sig: sig, size, uploaded: false };
  }
  if (!cfg.token) throw new Error('发布需要先在设置里填写访问令牌（token）');

  if (cfg.mode === 'gitee') {
    log('· 创建 Gitee Release…');
    const form = new URLSearchParams({
      tag_name: 'v' + opt.version, name: 'v' + opt.version,
      body: opt.notes || '', target_commitish: cfg.branch || 'master'
    });
    const relUrl = `https://gitee.com/api/v5/repos/${cfg.owner}/${cfg.repo}/releases`;
    const relResp = await fetchTextWithTimeout(relUrl, {
      method: 'POST', headers: headers(cfg, { 'Content-Type': 'application/x-www-form-urlencoded' }, relUrl), body: form
    }, FETCH_TIMEOUT);
    const rel = parseJsonSafe(relResp.text);
    if (!relResp.res.ok) throw new Error('创建 Release 失败：' + JSON.stringify(rel).slice(0, 200));
    const attachBase = `https://gitee.com/api/v5/repos/${cfg.owner}/${cfg.repo}/releases/${rel.id}/attach_files`;
    log('· 上传附件（' + (size / 1048576).toFixed(1) + ' MB，可能需要几分钟）…');
    const upbody = multipartFileStream(zip, 'file', assetName);
    const upResp = await fetchTextWithTimeout(attachBase, {
      method: 'POST',
      headers: headers(cfg, { 'Content-Type': 'multipart/form-data; boundary=' + upbody.boundary, 'Content-Length': String(upbody.length) }, attachBase),
      body: upbody.body,
      duplex: 'half'
    }, UPLOAD_TIMEOUT);
    const uj = parseJsonSafe(upResp.text);
    if (!upResp.res.ok) throw new Error('上传附件失败：' + JSON.stringify(uj).slice(0, 200));
    log('· 上传 sha256 校验文件…');
    const sbody = multipartFileStream(sidecar, 'file', assetName + '.sha256');
    const supResp = await fetchTextWithTimeout(attachBase, {
      method: 'POST',
      headers: headers(cfg, { 'Content-Type': 'multipart/form-data; boundary=' + sbody.boundary, 'Content-Length': String(sbody.length) }, attachBase),
      body: sbody.body,
      duplex: 'half'
    }, UPLOAD_TIMEOUT);
    const suj = parseJsonSafe(supResp.text);
    if (!supResp.res.ok) throw new Error('上传 sha256 校验文件失败：' + JSON.stringify(suj).slice(0, 200));
    log('· 上传数字签名文件…');
    const gbody = multipartFileStream(sigPath, 'file', assetName + '.sig');
    const gupResp = await fetchTextWithTimeout(attachBase, {
      method: 'POST',
      headers: headers(cfg, { 'Content-Type': 'multipart/form-data; boundary=' + gbody.boundary, 'Content-Length': String(gbody.length) }, attachBase),
      body: gbody.body,
      duplex: 'half'
    }, UPLOAD_TIMEOUT);
    const guj = parseJsonSafe(gupResp.text);
    if (!gupResp.res.ok) throw new Error('上传数字签名文件失败：' + JSON.stringify(guj).slice(0, 200));
    saveBundledSource(cfg);
    log('✓ 发布完成：' + (rel.html_url || rel.tag_name));
    return { file: '', sha256: sha, sig: sig, size, uploaded: true, url: rel.html_url };
  }

  // GitHub
  log('· 创建 GitHub Release…');
  const relResp = await fetchTextWithTimeout(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/releases`, {
    method: 'POST',
    headers: headers(cfg, { 'Content-Type': 'application/json', 'Accept': 'application/vnd.github+json' }),
    body: JSON.stringify({ tag_name: 'v' + opt.version, name: 'v' + opt.version, body: opt.notes || '', draft: false, prerelease: false })
  }, FETCH_TIMEOUT);
  const rel = parseJsonSafe(relResp.text);
  if (!relResp.res.ok) throw new Error('创建 Release 失败：' + JSON.stringify(rel).slice(0, 200));
  log('· 上传附件（' + (size / 1048576).toFixed(1) + ' MB，可能需要几分钟）…');
  const upResp = await fetchTextWithTimeout(`https://uploads.github.com/repos/${cfg.owner}/${cfg.repo}/releases/${rel.id}/assets?name=${encodeURIComponent(assetName)}`, {
    method: 'POST',
    headers: headers(cfg, { 'Content-Type': 'application/zip', 'Content-Length': String(size) }),
    body: fs.createReadStream(zip),
    duplex: 'half'
  }, UPLOAD_TIMEOUT);
  const uj = parseJsonSafe(upResp.text);
  if (!upResp.res.ok) throw new Error('上传附件失败：' + JSON.stringify(uj).slice(0, 200));
  log('· 上传 sha256 校验文件…');
  const sSize = fs.statSync(sidecar).size;
  const supResp = await fetchTextWithTimeout(`https://uploads.github.com/repos/${cfg.owner}/${cfg.repo}/releases/${rel.id}/assets?name=${encodeURIComponent(assetName + '.sha256')}`, {
    method: 'POST',
    headers: headers(cfg, { 'Content-Type': 'text/plain', 'Content-Length': String(sSize) }),
    body: fs.createReadStream(sidecar),
    duplex: 'half'
  }, UPLOAD_TIMEOUT);
  const suj = parseJsonSafe(supResp.text);
  if (!supResp.res.ok) throw new Error('上传 sha256 校验文件失败：' + JSON.stringify(suj).slice(0, 200));
  log('· 上传数字签名文件…');
  const gSize = fs.statSync(sigPath).size;
  const gupResp = await fetchTextWithTimeout(`https://uploads.github.com/repos/${cfg.owner}/${cfg.repo}/releases/${rel.id}/assets?name=${encodeURIComponent(assetName + '.sig')}`, {
    method: 'POST',
    headers: headers(cfg, { 'Content-Type': 'text/plain', 'Content-Length': String(gSize) }),
    body: fs.createReadStream(sigPath),
    duplex: 'half'
  }, UPLOAD_TIMEOUT);
  const guj = parseJsonSafe(gupResp.text);
  if (!gupResp.res.ok) throw new Error('上传数字签名文件失败：' + JSON.stringify(guj).slice(0, 200));
  saveBundledSource(cfg);
  log('✓ 发布完成：' + rel.html_url);
  return { file: '', sha256: sha, sig: sig, size, uploaded: true, url: rel.html_url };
  } catch (e) {
    restorePkg();
    throw e;
  } finally {
    /* 已上传成功的发布包不再留在 %TEMP%；自定义 url 模式保留给用户手工上传 */
    if (!keepZip) {
      try { if (zip) fs.unlinkSync(zip); } catch (e) { }
      try { if (sidecar) fs.unlinkSync(sidecar); } catch (e) { }
      try { if (sigPath) fs.unlinkSync(sigPath); } catch (e) { }
    }
  }
}

/* 把更新源写进随包默认配置：下次打包带出去，别人装完不用再填 */
function saveBundledSource(cfg) {
  try {
    if (cfg.mode === 'url') return;
    const f = path.join(__dirname, 'update-default.json');
    fs.writeFileSync(f, JSON.stringify({
      mode: cfg.mode, owner: cfg.owner, repo: cfg.repo, assetPattern: cfg.assetPattern || DEFAULT_CFG.assetPattern
    }, null, 2), 'utf8');
  } catch (e) { /* 不影响发布结果 */ }
}

module.exports = {
  DEFAULT_CFG, loadConfig, saveConfig, cmpVer, checkUpdate, downloadUpdate, applyUpdate, recoverPendingUpdate, publishUpdate, zipDir, sha256File,
  fetchTextWithTimeout, multipartFileStream, _pickAsset: pickAsset, _pickSidecar: pickSidecar,
  signUpdateMeta, verifyUpdateSignature, _signUpdateMeta: signUpdateMeta, _verifyUpdateSignature: verifyUpdateSignature,
  _parseHttpUrl: parseHttpUrl, _updateJournalPath: updateJournalPath, _updateMarkerPath: updateMarkerPath,
  _MAX_TEXT_RESPONSE_BYTES: MAX_TEXT_RESPONSE_BYTES, _defaultSigningKeyPath: defaultSigningKeyPath
};
