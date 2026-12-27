const http = require('http');
const https = require('https');
const { URL } = require('url');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const DEFAULT_ORIGIN = 'https://nearby-forest.club';
const CLOUD_AUDIO_BASE_URL = 'https://neutral-stingray-d2elbq67797561d.storage.tcloudbase.com/meditations';
const CLOUD_UPLOADED_TRACKS = new Set([
  'track-mqiz53v75l3d',
  'sleep-d01',
  'sleep-d02',
  'sleep-d03',
]);
const MINIAPP_TIMEOUT_MS = 2500;
const FRESH_TTL_MS = 120 * 1000;
const TRACK_FRESH_TTL_MS = 600 * 1000;
const STALE_TTL_MS = 1800 * 1000;
const MAX_CACHE_ENTRIES = 64;

const responseCache = new Map();

/**
 * 严格白名单校验：仅允许只读公开数据接口 GET /api/miniapp/*，
 * 禁止任意 URL、非 GET 方法或大模型接口透传。
 */
function resolveSafeRequest(event) {
  const rawMethod = typeof (event && event.method) === 'string'
    ? event.method.trim().toUpperCase()
    : 'GET';
  const rawPath = event && event.path;
  if (typeof rawPath !== 'string') return null;

  const trimmed = rawPath.trim();
  if (trimmed.includes('..') || /[\r\n\s\\]/.test(trimmed)) return null;

  if (rawMethod === 'GET' && trimmed.startsWith('/api/miniapp/')) {
    return { method: 'GET', path: trimmed, timeoutMs: MINIAPP_TIMEOUT_MS };
  }

  return null;
}

function getFreshTtl(cacheKey) {
  return cacheKey.includes('track=') ? TRACK_FRESH_TTL_MS : FRESH_TTL_MS;
}

function setCacheEntry(cacheKey, payload) {
  if (responseCache.has(cacheKey)) {
    responseCache.delete(cacheKey);
  }
  while (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey === undefined) break;
    responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, {
    payload,
    updatedAt: Date.now(),
  });
}

const SUPABASE_AVATAR_RE = /^https:\/\/kchsopunenvetyfktsbs\.supabase\.co\/storage\/v1\/object\/public\/avatars\/[a-zA-Z0-9._/-]+$/;
const AVATAR_FRESH_TTL_MS = 30 * 60 * 1000;
const MAX_AVATAR_CACHE_BYTES = 250 * 1024;

function resolveSafeAvatarUrl(rawUrl, origin) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\r\n\s\\]/.test(trimmed) || trimmed.includes('..')) return null;
  if (SUPABASE_AVATAR_RE.test(trimmed)) return trimmed;
  if (origin && trimmed.startsWith(`${origin}/`)) return trimmed;
  return null;
}

/**
 * 使用 Node.js 原生 https/http 模块发起请求：
 * 兼容微信云开发默认 Nodejs16.13（无全局 fetch / AbortController），
 * 并用 Buffer.concat 拼接字节流，确保多字节中文与二进制图片均不损坏。
 */
function sendHttpRequest({ urlString, method, headers, timeoutMs, redirectsLeft = 2, asBuffer = false, maxBytes = 2500000 }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
      },
      (res) => {
        const statusCode = res.statusCode || 502;
        const location = res.headers && res.headers.location;
        if (
          redirectsLeft > 0 &&
          location &&
          (statusCode === 301 || statusCode === 302 || statusCode === 307 || statusCode === 308)
        ) {
          res.resume();
          const nextUrl = new URL(location, urlString).toString();
          sendHttpRequest({
            urlString: nextUrl,
            method: method === 'HEAD' ? 'HEAD' : 'GET',
            headers,
            timeoutMs,
            redirectsLeft: redirectsLeft - 1,
            asBuffer,
            maxBytes,
          }).then(resolve, reject);
          return;
        }

        const chunks = [];
        let totalBytes = 0;
        let aborted = false;
        res.on('data', (chunk) => {
          if (aborted) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.length;
          if (totalBytes > maxBytes) {
            aborted = true;
            req.destroy(new Error('response-too-large'));
            return;
          }
          chunks.push(buf);
        });
        res.on('end', () => {
          if (aborted) return;
          const fullBuf = Buffer.concat(chunks);
          if (asBuffer) {
            resolve({
              ok: statusCode >= 200 && statusCode < 300,
              status: statusCode,
              buffer: fullBuf,
              contentType: (res.headers && res.headers['content-type']) || '',
            });
            return;
          }
          resolve({
            ok: statusCode >= 200 && statusCode < 300,
            status: statusCode,
            text: fullBuf.toString('utf8'),
          });
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('request-timeout'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.end();
  });
}

function resolveCloudMeditationAudio(trackId) {
  if (!trackId || !CLOUD_UPLOADED_TRACKS.has(trackId)) return null;
  return {
    ok: true,
    trackId,
    signedUrl: `${CLOUD_AUDIO_BASE_URL}/${trackId}.mp3`,
    expiresIn: 86400,
  };
}

exports.main = async (event) => {
  const origin = (process.env.NEARBY_FOREST_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');

  if (event && event.action === 'avatar') {
    const safeAvatar = resolveSafeAvatarUrl(event.avatarUrl, origin);
    if (!safeAvatar) {
      return { ok: false, status: 400, error: 'invalid-avatar-url' };
    }
    const avatarCacheKey = `avatar:${safeAvatar}`;
    const avatarCached = responseCache.get(avatarCacheKey);
    const nowAvatar = Date.now();
    if (avatarCached && nowAvatar - avatarCached.updatedAt < AVATAR_FRESH_TTL_MS) {
      return { ok: true, status: 200, cached: true, data: avatarCached.payload };
    }

    const candidates = SUPABASE_AVATAR_RE.test(safeAvatar)
      ? [`${origin}/_next/image?url=${encodeURIComponent(safeAvatar)}&w=256&q=75`, safeAvatar]
      : [safeAvatar];
    const imgHeaders = {
      Accept: 'image/jpeg,image/png,*/*;q=0.5',
      'User-Agent': 'NearbyForest-MiniApp-CloudProxy/1.0.10',
    };

    for (const targetUrl of candidates) {
      try {
        const res = await sendHttpRequest({
          urlString: targetUrl,
          method: 'GET',
          headers: imgHeaders,
          timeoutMs: 5000,
          asBuffer: true,
        });
        if (res.ok && res.buffer && res.buffer.length > 100) {
          const isPng = res.buffer.length >= 4
            && res.buffer[0] === 0x89
            && res.buffer[1] === 0x50
            && res.buffer[2] === 0x4e
            && res.buffer[3] === 0x47;
          const payload = {
            base64: res.buffer.toString('base64'),
            ext: isPng ? 'png' : 'jpg',
          };
          if (res.buffer.length <= MAX_AVATAR_CACHE_BYTES) {
            setCacheEntry(avatarCacheKey, payload);
          }
          return { ok: true, status: 200, data: payload };
        }
      } catch {
        // 尝试下一个候选地址
      }
    }
    return { ok: false, status: 502, error: 'avatar-fetch-failed' };
  }

  const spec = resolveSafeRequest(event);
  if (!spec) {
    return { ok: false, status: 400, error: 'invalid-path' };
  }

  const url = new URL(`${origin}${spec.path}`);

  if (event && event.query && typeof event.query === 'object') {
    const entries = Object.entries(event.query).sort((a, b) => a[0].localeCompare(b[0]));
    for (const [key, value] of entries) {
      if (value !== undefined && value !== null && String(value) !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const token = event && typeof event.token === 'string' ? event.token.trim() : '';
  const cacheKey = `${url.pathname}${url.search}`;
  const canUseCache = !token;
  const cached = canUseCache ? responseCache.get(cacheKey) : null;
  const now = Date.now();

  if (cached && now - cached.updatedAt < getFreshTtl(cacheKey)) {
    return {
      ok: true,
      status: 200,
      cached: true,
      data: cached.payload,
    };
  }

  if (spec.path === '/api/miniapp/meditations') {
    const trackParam = url.searchParams.get('track');
    if (trackParam) {
      const cloudAudioPayload = resolveCloudMeditationAudio(trackParam.trim());
      if (cloudAudioPayload) {
        if (canUseCache) {
          setCacheEntry(cacheKey, cloudAudioPayload);
        }
        return {
          ok: true,
          status: 200,
          data: cloudAudioPayload,
        };
      }
    }
  }

  const headers = {
    Accept: 'application/json',
    Cookie: 'nf_lang=zh',
    'User-Agent': 'NearbyForest-MiniApp-CloudProxy/1.0.5',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await sendHttpRequest({
      urlString: url.toString(),
      method: spec.method,
      headers,
      timeoutMs: spec.timeoutMs,
    });

    let data = null;
    try {
      data = res.text ? JSON.parse(res.text) : null;
    } catch {
      data = { raw: res.text };
    }

    if (res.ok && data && canUseCache) {
      setCacheEntry(cacheKey, data);
    }

    if (!res.ok && cached && now - cached.updatedAt < STALE_TTL_MS) {
      return {
        ok: true,
        status: 200,
        stale: true,
        data: cached.payload,
      };
    }

    return {
      ok: res.ok,
      status: res.status,
      data,
    };
  } catch (err) {
    if (cached && now - cached.updatedAt < STALE_TTL_MS) {
      return {
        ok: true,
        status: 200,
        stale: true,
        data: cached.payload,
      };
    }
    return {
      ok: false,
      status: 502,
      error: 'upstream-unreachable',
      message: err && err.message ? err.message : '网络请求超时',
    };
  }
};
