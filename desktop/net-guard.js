'use strict';
/* 网络地址安全校验：自动更新只允许 HTTPS；AI 接口禁止访问回环/内网/链路本地/云元数据地址，
   防止被恶意页面或篡改的数据借主进程发起 SSRF，或把本机保存的 API Key 带到任意地址。 */
const net = require('net');
const dns = require('dns');

function ipv4ToInt(ip) {
  const p = String(ip).split('.').map(function (x) { return parseInt(x, 10); });
  if (p.length !== 4 || p.some(function (x) { return !isFinite(x) || x < 0 || x > 255; })) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}
function isPrivateIPv4(ip) {
  const n = ipv4ToInt(ip);
  if (n == null) return true;
  const inRange = function (base, bits) {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    return ((n & mask) >>> 0) === ((ipv4ToInt(base) & mask) >>> 0);
  };
  return inRange('0.0.0.0', 8) || inRange('10.0.0.0', 8) || inRange('100.64.0.0', 10) ||
    inRange('127.0.0.0', 8) || inRange('169.254.0.0', 16) || inRange('172.16.0.0', 12) ||
    inRange('192.0.0.0', 24) || inRange('192.0.2.0', 24) || inRange('192.88.99.0', 24) ||
    inRange('192.168.0.0', 16) || inRange('198.18.0.0', 15) || inRange('198.51.100.0', 24) ||
    inRange('203.0.113.0', 24) || inRange('224.0.0.0', 4) || inRange('240.0.0.0', 4) ||
    ip === '255.255.255.255';
}
function isPrivateIPv6(ip) {
  let s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (!s) return true;
  if (s === '::' || s === '::1') return true;
  if (/^fe[89ab][0-9a-f]:/.test(s)) return true;             /* fe80::/10 链路本地 */
  if (/^f[cd][0-9a-f]{2}:/.test(s)) return true;             /* fc00::/7 唯一本地 */
  if (/^ff[0-9a-f]{2}:/.test(s)) return true;                /* 组播 */
  if (/^2001:db8:/.test(s)) return true;                     /* 文档地址 */
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (m) return isPrivateIPv4(m[1]);
  const m2 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(s);
  if (m2) {
    const hi = parseInt(m2[1], 16), lo = parseInt(m2[2], 16);
    return isPrivateIPv4([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  }
  return false;
}
function isPrivateIp(ip) {
  const s = String(ip || '').replace(/^\[|\]$/g, '');
  const fam = net.isIP(s);
  if (fam === 4) return isPrivateIPv4(s);
  if (fam === 6) return isPrivateIPv6(s);
  return true;
}
function isLocalHostname(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') ||
    h.endsWith('.lan') || h.endsWith('.home') || h.endsWith('.arpa')) return true;
  if (net.isIP(h.replace(/^\[|\]$/g, ''))) return false;
  if (h.indexOf('.') < 0) return true;             /* 单段主机名通常解析到内网 */
  return false;
}

function parseHttpsUrlSync(u) {
  let x;
  try { x = new URL(String(u || '')); } catch (e) { return null; }
  if (x.protocol !== 'https:') return null;
  if (!x.hostname) return null;
  const host = x.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(host) && isLocalHostname(host)) return null;
  if (net.isIP(host) && isPrivateIp(host)) return null;
  return x;
}

async function resolvePublicHost(hostname, label) {
  const tag = label ? String(label) : '接口';
  const host = String(hostname || '').replace(/^\[|\]$/g, '');
  const fam = net.isIP(host);
  if (fam) {
    if (isPrivateIp(host)) throw new Error('不允许访问本机、内网或保留地址：' + host);
    return { address: host, family: fam };
  }
  if (isLocalHostname(host)) throw new Error('不允许访问本机或内网主机名：' + host);
  let list = [];
  try { list = await dns.promises.lookup(host, { all: true, verbatim: true }); }
  catch (e) { throw new Error('无法解析' + tag + '域名：' + host); }
  if (!list || !list.length) throw new Error('无法解析' + tag + '域名：' + host);
  for (const item of list) {
    if (isPrivateIp(item.address)) throw new Error(tag + '域名解析到本机或内网地址，已拒绝访问：' + host);
  }
  return { address: list[0].address, family: list[0].family };
}

module.exports = { isPrivateIp, isLocalHostname, parseHttpsUrlSync, resolvePublicHost };