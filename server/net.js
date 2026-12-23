// Outbound HTTP with SSRF protection: public addresses only, DNS pinned, size/time/redirect limits.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns/promises';
import net from 'node:net';
import zlib from 'node:zlib';

export function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  const l = ip.toLowerCase();
  const mapped = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivate(mapped[1]);
  return !/^[23]/.test(l); // only global unicast 2000::/3
}

export async function safeFetch(url, { method = 'GET', headers = {}, body, timeout = 15000, maxBytes = 3_000_000, redirects = 5 } = {}) {
  const u = new URL(url);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http/https URLs are allowed');
  if (u.username || u.password) throw new Error('Credentials in URLs are not allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address))) throw new Error('Blocked: private or reserved network address');
  const pin = addrs.find((a) => a.family === 4) || addrs[0];
  const res = await new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      method, headers: { 'user-agent': 'TitanX-Auditor/1.0', 'accept-encoding': 'gzip', ...headers },
      lookup: (_h, o, cb) => (o?.all ? cb(null, [pin]) : cb(null, pin.address, pin.family)),
    }, (r) => {
      const stream = r.headers['content-encoding'] === 'gzip' ? r.pipe(zlib.createGunzip()) : r;
      const chunks = []; let size = 0;
      stream.on('data', (d) => {
        size += d.length;
        if (size > maxBytes) { req.destroy(); resolve({ status: r.statusCode, headers: r.headers, buffer: Buffer.concat(chunks), truncated: true }); }
        else chunks.push(d);
      });
      stream.on('end', () => resolve({ status: r.statusCode, headers: r.headers, buffer: Buffer.concat(chunks) }));
      stream.on('error', reject);
    });
    const timer = setTimeout(() => req.destroy(new Error('Request timed out')), timeout);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
  if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location && method === 'GET') {
    if (redirects <= 0) throw new Error('Too many redirects');
    const next = new URL(res.headers.location, u);
    const h = next.origin === u.origin ? headers : { 'user-agent': headers['user-agent'] || 'TitanX-Auditor/1.0' };
    return safeFetch(next.href, { method, headers: h, timeout, maxBytes, redirects: redirects - 1 });
  }
  return { ...res, url: u.href, text: res.buffer.toString('utf8') };
}

export const htmlToText = (html) => html
  .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();
