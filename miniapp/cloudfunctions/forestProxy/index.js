const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const DEFAULT_ORIGIN = 'https://nearby-forest.club';
const REQUEST_TIMEOUT_MS = 10000;

/**
 * 严格白名单校验：仅转发 /api/miniapp/* 只读公开数据接口，
 * 禁止任意 URL 透传，防止云函数被滥用为开放代理（SSRF）。
 */
function normalizeSafePath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/api/miniapp/')) return null;
  if (trimmed.includes('..') || /[\r\n\s\\]/.test(trimmed)) return null;
  return trimmed;
}

exports.main = async (event) => {
  const safePath = normalizeSafePath(event && event.path);
  if (!safePath) {
    return { ok: false, status: 400, error: 'invalid-path' };
  }

  const origin = (process.env.NEARBY_FOREST_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
  const url = new URL(`${origin}${safePath}`);

  if (event && event.query && typeof event.query === 'object') {
    for (const [key, value] of Object.entries(event.query)) {
      if (value !== undefined && value !== null && String(value) !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers = {
    Accept: 'application/json',
    'User-Agent': 'NearbyForest-MiniApp-CloudProxy/1.0',
  };

  if (event && typeof event.token === 'string' && event.token.trim()) {
    headers.Authorization = `Bearer ${event.token.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: 'upstream-unreachable',
      message: err && err.message ? err.message : '网络请求超时',
    };
  } finally {
    clearTimeout(timer);
  }
};
