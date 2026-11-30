// "Солонго News": SSRF-safe HTTP(S) text fetcher.
// Only http/https, only hosts of configured sources, no credentials, no private/loopback/link-local addresses.
// The address check happens inside the socket `lookup` (connect time), so DNS rebinding cannot swap in a private IP.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

export class UnsafeUrlError extends Error {
  constructor(message) { super(message); this.name = 'UnsafeUrlError'; }
}

export const MAX_FETCH_BYTES = 1_500_000;
export const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;
const USER_AGENT = 'Mozilla/5.0 (compatible; SolongoCapitalNewsBot/1.0; +https://www.scm.mn)';

const ipv4Private = (a, b) => (
  a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
  || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
);

const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
const SPECIAL_V6 = new net.BlockList();
for (const [prefix, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20], ['2620:4f:8000::', 48]]) SPECIAL_V6.addSubnet(prefix, bits, 'ipv6');

// true for loopback, private, link-local, CGNAT, multicast, reserved and unparsable addresses.
export function isPrivateIp(address) {
  const value = String(address || '').trim().replace(/^\[|\]$/g, '').split('%')[0];
  const family = net.isIP(value);
  if (family === 4) {
    const [a, b] = value.split('.').map(Number);
    return ipv4Private(a, b);
  }
  if (family === 6) {
    const lower = value.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16); const lo = parseInt(mappedHex[2], 16);
      return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    // Allow-list: only global unicast 2000::/3, minus special-purpose ranges. Everything else (::/96 IPv4-compatible, 64:ff9b::/96,
    // 100::/64, fc00::/7, fe80::/10, fec0::/10, ff00::/8, ...) is outside 2000::/3 and therefore blocked.
    return !GLOBAL_V6.check(lower, 'ipv6') || SPECIAL_V6.check(lower, 'ipv6');
  }
  return true;
}

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|localdomain|home|lan|corp)$/i;

// Hosts of a source list URL (+ the www/non-www twin) are the only ones articles may be fetched from.
export function allowedHostsOf(urls) {
  const hosts = new Set();
  for (const raw of urls) {
    try {
      const host = new URL(raw).hostname.toLowerCase();
      if (!host) continue;
      hosts.add(host);
      hosts.add(host.startsWith('www.') ? host.slice(4) : `www.${host}`);
    } catch { /* ignore invalid source URLs */ }
  }
  return hosts;
}

// Synchronous checks (no DNS). Returns the parsed URL or throws UnsafeUrlError.
export function assertSafeUrl(input, { allowedHosts } = {}) {
  let url;
  try { url = new URL(String(input)); } catch { throw new UnsafeUrlError('Хаяг буруу байна.'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new UnsafeUrlError('Зөвхөн http/https хаяг зөвшөөрнө.');
  if (url.username || url.password) throw new UnsafeUrlError('Нэвтрэх мэдээлэлтэй хаяг зөвшөөрөгдөхгүй.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOST.test(host)) throw new UnsafeUrlError('Дотоод хаяг зөвшөөрөгдөхгүй.');
  if (net.isIP(host) && isPrivateIp(host)) throw new UnsafeUrlError('Хувийн сүлжээний хаяг зөвшөөрөгдөхгүй.');
  if (url.port && !['80', '443'].includes(url.port)) throw new UnsafeUrlError('Порт зөвшөөрөгдөхгүй.');
  if (allowedHosts && !allowedHosts.has(host)) throw new UnsafeUrlError('Эх сурвалжийн жагсаалтад байхгүй домэйн байна.');
  return url;
}

// Connect-time resolver: rejects when ANY resolved address is non-public.
export function guardedLookup(lookupImpl = dns.lookup) {
  return (hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'function' ? {} : (options || {});
    lookupImpl(hostname, { ...opts, all: true }, (error, addresses) => {
      if (error) return cb(error);
      const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIP(addresses) }];
      if (!list.length || list.some(entry => isPrivateIp(entry.address))) return cb(new UnsafeUrlError('Хувийн сүлжээний хаяг зөвшөөрөгдөхгүй.'));
      if (opts.all) return cb(null, list);
      return cb(null, list[0].address, list[0].family);
    });
  };
}

const decoderFor = encoding => {
  const value = String(encoding || '').toLowerCase();
  if (value === 'gzip' || value === 'x-gzip') return zlib.createGunzip();
  if (value === 'deflate') return zlib.createInflate();
  if (value === 'br') return zlib.createBrotliDecompress();
  return null;
};

function requestOnce(url, { timeoutMs, maxBytes, lookup, transports }) {
  return new Promise((resolve, reject) => {
    const transport = (transports || { 'http:': http, 'https:': https })[url.protocol];
    let settled = false;
    const done = (fn, value) => { if (!settled) { settled = true; clearTimeout(timer); fn(value); } };
    const request = transport.request(url, {
      method: 'GET', lookup,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'mn,en;q=0.7', 'Accept-Encoding': 'gzip, deflate, br' },
    }, response => {
      const status = response.statusCode || 0;
      if (status >= 300 && status < 400 && response.headers.location) { response.resume(); return done(resolve, { redirect: response.headers.location }); }
      if (status < 200 || status >= 300) { response.resume(); return done(reject, new Error(`HTTP ${status}`)); }
      const type = String(response.headers['content-type'] || '').toLowerCase();
      if (type && !/(text\/|html|xml|json)/.test(type)) { response.resume(); return done(reject, new Error('Дэмжигдээгүй агуулгын төрөл.')); }
      const declared = Number(response.headers['content-length']);
      if (Number.isFinite(declared) && declared > maxBytes * 4) { response.resume(); return done(reject, new Error('Хариу хэт том байна.')); }
      let stream = response;
      const decoder = decoderFor(response.headers['content-encoding']);
      if (decoder) { response.pipe(decoder); decoder.on('error', error => { request.destroy(); done(reject, error); }); stream = decoder; }
      const chunks = []; let size = 0;
      stream.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { request.destroy(); response.destroy(); done(resolve, { text: Buffer.concat(chunks).toString('utf8'), truncated: true }); return; }
        chunks.push(chunk);
      });
      stream.on('end', () => done(resolve, { text: Buffer.concat(chunks).toString('utf8'), truncated: false }));
      stream.on('error', error => done(reject, error));
    });
    const timer = setTimeout(() => { request.destroy(new Error('Хугацаа хэтэрлээ.')); done(reject, new Error('Хугацаа хэтэрлээ.')); }, timeoutMs);
    request.on('error', error => done(reject, error));
    request.end();
  });
}

// -> { url, text, truncated }. Throws UnsafeUrlError for blocked targets (including blocked redirects).
export async function safeFetchText(input, { allowedHosts, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_FETCH_BYTES, lookup = guardedLookup(), transports } = {}) {
  let current = assertSafeUrl(input, { allowedHosts });
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const result = await requestOnce(current, { timeoutMs, maxBytes, lookup, transports });
    if (result.redirect) {
      current = assertSafeUrl(new URL(result.redirect, current).href, { allowedHosts });
      continue;
    }
    return { url: current.href, text: result.text, truncated: result.truncated };
  }
  throw new Error('Хэт олон дахин чиглүүллээ.');
}
