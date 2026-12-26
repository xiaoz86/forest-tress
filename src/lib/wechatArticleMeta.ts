import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { isWechatArticleUrl } from './space/channels.ts';

/**
 * 公众号文章与公开网页元数据解析 + 严格 SSRF 防护抓取器。
 *
 * - parseArticleHtml 为纯函数，供 Node 原生单元测试直接校验。
 * - fetchSafePublicUrl 仅允许公网 HTTPS/443，解析 DNS 后检查每个 IP，拒绝内网与重定向绕过。
 */

export type ParsedArticleMeta = {
  title: string;
  desc: string;
  rawCoverUrl: string | null;
  accountName: string | null;
  isWechatArticle: boolean;
  blocked: boolean;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
};

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

function normalizeText(raw: string, maxLen: number): string {
  const clean = decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\\x26amp;/g, '&')
    .replace(/\\x26lt;/g, '<')
    .replace(/\\x26gt;/g, '>')
    .replace(/\\x26quot;/g, '"')
    .replace(/\\x26#39;/g, "'")
    .replace(/\\x20/g, ' ')
    .replace(/\\x0a/gi, ' ')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...clean];
  return chars.length > maxLen ? chars.slice(0, maxLen).join('').trim() : clean;
}

function extractMetaContent(html: string, keys: string[]): string {
  const keySet = new Set(keys.map(k => k.toLowerCase()));
  const metaRe = /<meta\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRe.exec(html)) !== null) {
    const tag = m[0];
    const nameMatch = /\b(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(tag);
    if (!nameMatch) continue;
    const key = (nameMatch[1] || nameMatch[2] || nameMatch[3] || '').toLowerCase();
    if (!keySet.has(key)) continue;
    const contentMatch = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(tag);
    if (!contentMatch) continue;
    const val = contentMatch[1] ?? contentMatch[2] ?? contentMatch[3] ?? '';
    if (val.trim()) return val.trim();
  }
  return '';
}

function extractJsString(html: string, patterns: RegExp[]): string {
  for (const re of patterns) {
    const m = re.exec(html);
    if (m && m[1] && m[1].trim()) return m[1].trim();
  }
  return '';
}

function upgradeImageUrl(raw: string): string | null {
  const decoded = decodeHtmlEntities(raw.trim()).replace(/\\x26amp;/g, '&').replace(/\\\//g, '/');
  if (!decoded) return null;
  const candidate = decoded.startsWith('//')
    ? `https:${decoded}`
    : /^http:\/\/(?:mmbiz|mmecoa)\.qpic\.cn\//i.test(decoded) || /^http:\/\/mmbiz\.qlogo\.cn\//i.test(decoded)
      ? decoded.replace(/^http:\/\//i, 'https://')
      : decoded;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.toString();
  } catch {
    return null;
  }
}

function isWechatBlockedTitle(title: string): boolean {
  const t = title.trim();
  if (!t) return true;
  return /^(?:验证|环境异常|微信公众平台|访问过于频繁|请输入验证码|内容已删除|该内容已被发布者删除|此内容因违规无法查看)$/i.test(t)
    || /环境异常.*验证|请完成安全验证/.test(t);
}

/** 纯函数解析文章 HTML（支持公众号文章与普通网页 OpenGraph） */
export function parseArticleHtml(html: string, sourceUrl: string): ParsedArticleMeta {
  const isWechat = isWechatArticleUrl(sourceUrl);
  const ogTitle = extractMetaContent(html, ['og:title', 'twitter:title']);
  const jsTitle = extractJsString(html, [
    /\bvar\s+msg_title\s*=\s*['"]([^'"]+)['"]/,
    /\bmsg_title\s*:\s*['"]([^'"]+)['"]/,
    /id=["']activity-name["'][^>]*>([\s\S]*?)<\/h1>/i,
  ]);
  const tagTitle = extractJsString(html, [/<title[^>]*>([\s\S]*?)<\/title>/i]);
  const title = normalizeText(ogTitle || jsTitle || tagTitle, 80);

  const ogDesc = extractMetaContent(html, ['og:description', 'twitter:description', 'description']);
  const jsDesc = extractJsString(html, [
    /\bvar\s+msg_desc\s*=\s*(?:htmlDecode\()?['"]([^'"]+)['"]/,
    /\bmsg_desc\s*:\s*['"]([^'"]+)['"]/,
  ]);
  const desc = normalizeText(ogDesc || jsDesc, 200);

  const ogImg = extractMetaContent(html, ['og:image', 'twitter:image']);
  const jsImg = extractJsString(html, [
    /\bvar\s+msg_cdn_url\s*=\s*['"]([^'"]+)['"]/,
    /\bcdn_url_1_1\s*=\s*['"]([^'"]+)['"]/,
    /\bori_head_img_url\s*=\s*['"]([^'"]+)['"]/,
  ]);
  const rawCoverUrl = upgradeImageUrl(ogImg || jsImg);

  const metaAuthor = extractMetaContent(html, ['author']);
  const jsAccount = extractJsString(html, [
    /\bvar\s+nickname\s*=\s*(?:htmlDecode\()?['"]([^'"]+)['"]/,
    /\bnick_name\s*:\s*JsDecode\(['"]([^'"]+)['"]\)/,
    /class=["'][^"']*profile_nickname[^"']*["'][^>]*>([\s\S]*?)<\/strong>/i,
  ]);
  const accountName = normalizeText(metaAuthor || jsAccount, 40) || null;

  const blocked = !title || (isWechat && isWechatBlockedTitle(title));
  return {
    title: blocked ? '' : title,
    desc: blocked ? '' : desc,
    rawCoverUrl: blocked ? null : rawCoverUrl,
    accountName: blocked ? null : accountName,
    isWechatArticle: isWechat,
    blocked,
  };
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(n => parseInt(n, 10));
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

/** 按图片文件头魔数识别真实图片格式，防止伪造 Content-Type 或微信特殊响应头（如 image/wxpic） */
export function detectImageFormatFromBytes(
  buf: Uint8Array,
): { ext: 'jpg' | 'png' | 'webp' | 'gif'; mime: string } | null {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf.length >= 8
    && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buf.length >= 12
    && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
    && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  if (
    buf.length >= 6
    && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38
    && (buf[4] === 0x37 || buf[4] === 0x39) && buf[5] === 0x61
  ) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  return null;
}

function expandIpv6(ip: string): number[] | null {
  const cleaned = ip.toLowerCase();
  const hasV4Tail = cleaned.includes('.');
  let normalized = cleaned;
  if (hasV4Tail) {
    const lastColon = cleaned.lastIndexOf(':');
    if (lastColon < 0) return null;
    const v4Part = cleaned.slice(lastColon + 1).split('.').map(n => parseInt(n, 10));
    if (v4Part.length !== 4 || v4Part.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((v4Part[0] << 8) | v4Part[1]).toString(16);
    const lo = ((v4Part[2] << 8) | v4Part[3]).toString(16);
    normalized = `${cleaned.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if ((halves.length === 1 && missing !== 0) || missing < 0) return null;
  const parts = [...left, ...Array(missing).fill('0'), ...right];
  if (parts.length !== 8) return null;
  const nums = parts.map(p => parseInt(p, 16));
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

function groupsToIpv4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateIpv4(ip);
  if (ver === 6) {
    const g = expandIpv6(ip);
    if (!g) return true;
    const allZeroFirst5 = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
    // :: / ::1
    if (allZeroFirst5 && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true;
    // ::ffff:0:0/96（同时覆盖点分十进制与 WHATWG 十六进制格式）
    if (allZeroFirst5 && g[5] === 0xffff) {
      return isPrivateIpv4(groupsToIpv4(g[6], g[7]));
    }
    // 64:ff9b::/96（NAT64）
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) return true;
    // 100::/64（Discard-Only）
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;
    // 2001:db8::/32（文档保留）
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true;
    // 2002::/16（6to4，直接拦截或校验内嵌 IPv4）
    if (g[0] === 0x2002) {
      if (isPrivateIpv4(groupsToIpv4(g[1], g[2]))) return true;
      return true;
    }
    // fc00::/7（ULA）
    if ((g[0] & 0xfe00) === 0xfc00) return true;
    // fe80::/10（链路本地）
    if ((g[0] & 0xffc0) === 0xfe80) return true;
    // ff00::/8（组播）
    if ((g[0] & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

async function assertPublicHttpsUrl(rawUrl: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error('bad-url');
  }
  if (u.protocol !== 'https:') throw new Error('unsafe-protocol');
  if (u.username || u.password) throw new Error('unsafe-auth');
  if (u.port && u.port !== '443') throw new Error('unsafe-port');

  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('unsafe-host');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('private-ip');
    return u;
  }

  const addrs = await lookup(host, { all: true, verbatim: true });
  if (!addrs.length) throw new Error('dns-empty');
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error('private-ip');
  }
  return u;
}

async function readBodyLimited(res: Response, maxBytes: number): Promise<Buffer> {
  const contentLen = Number(res.headers.get('content-length') || 0);
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    throw new Error('body-too-large');
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        chunks.push(Buffer.from(value.subarray(0, Math.max(0, maxBytes - (total - value.byteLength)))));
        break;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks);
}

/** 严格 SSRF 防护的公网 HTTPS 请求（手动校验最多 2 次重定向） */
export async function fetchSafePublicUrl(
  rawUrl: string,
  opts: { headers?: Record<string, string>; maxBytes: number; timeoutMs?: number; requireFullBody?: boolean },
): Promise<{ finalUrl: string; contentType: string; buffer: Buffer }> {
  let current = rawUrl;
  const timeoutMs = opts.timeoutMs ?? 6500;
  const deadline = Date.now() + timeoutMs;

  for (let hop = 0; hop <= 2; hop++) {
    const parsed = await assertPublicHttpsUrl(current);
    const remaining = Math.max(800, deadline - Date.now());
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), remaining);
    let res: Response;
    try {
      res = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50 NetType/WIFI Language/zh_CN',
          'Accept-Language': 'zh-CN,zh;q=0.9',
          ...opts.headers,
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc || hop === 2) throw new Error('redirect-blocked');
      current = new URL(loc, parsed).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`http-${res.status}`);
    }

    const contentLen = Number(res.headers.get('content-length') || 0);
    if (opts.requireFullBody && Number.isFinite(contentLen) && contentLen > opts.maxBytes) {
      throw new Error('body-too-large');
    }

    const buffer = await readBodyLimited(res, opts.maxBytes);
    if (opts.requireFullBody && buffer.byteLength >= opts.maxBytes) {
      throw new Error('body-too-large');
    }

    return {
      finalUrl: parsed.toString(),
      contentType: (res.headers.get('content-type') || '').toLowerCase(),
      buffer,
    };
  }

  throw new Error('redirect-blocked');
}

export async function fetchArticleMetadata(rawUrl: string): Promise<ParsedArticleMeta> {
  const { finalUrl, contentType, buffer } = await fetchSafePublicUrl(rawUrl, {
    maxBytes: 256 * 1024,
    timeoutMs: 6500,
    headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1' },
  });
  if (contentType && !contentType.includes('html') && !contentType.includes('text/plain')) {
    throw new Error('not-html');
  }
  const html = buffer.toString('utf8');
  return parseArticleHtml(html, finalUrl);
}
