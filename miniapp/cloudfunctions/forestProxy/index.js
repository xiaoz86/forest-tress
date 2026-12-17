const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const DEFAULT_ORIGIN = 'https://nearby-forest.club';
const MINIAPP_TIMEOUT_MS = 12000;
const PHIL_COACH_TIMEOUT_MS = 55000;

/**
 * 严格白名单校验：仅允许
 * - GET /api/miniapp/* （只读公开数据接口）
 * - POST /api/phil-coach （向内对话实时 AI 接口）
 * 禁止任意 URL 或方法透传，防止云函数被滥用为开放代理（SSRF）。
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

  if (rawMethod === 'POST' && trimmed === '/api/phil-coach') {
    return { method: 'POST', path: '/api/phil-coach', timeoutMs: PHIL_COACH_TIMEOUT_MS };
  }

  return null;
}

function sanitizePhilCoachBody(rawBody) {
  const body = rawBody && typeof rawBody === 'object' ? rawBody : {};
  const pathId = typeof body.pathId === 'string' && body.pathId.trim()
    ? body.pathId.trim().slice(0, 32)
    : 'open';

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages = [];
  for (const item of rawMessages.slice(-20)) {
    if (!item || typeof item !== 'object') continue;
    const role = item.role;
    const content = typeof item.content === 'string' ? item.content.trim() : '';
    if ((role === 'user' || role === 'assistant') && content) {
      messages.push({
        role,
        content: content.slice(0, 1800),
      });
    }
  }

  return { pathId, messages };
}

exports.main = async (event) => {
  const spec = resolveSafeRequest(event);
  if (!spec) {
    return { ok: false, status: 400, error: 'invalid-path' };
  }

  const origin = (process.env.NEARBY_FOREST_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
  const url = new URL(`${origin}${spec.path}`);

  if (spec.method === 'GET' && event && event.query && typeof event.query === 'object') {
    for (const [key, value] of Object.entries(event.query)) {
      if (value !== undefined && value !== null && String(value) !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers = {
    Accept: 'application/json',
    Cookie: 'nf_lang=zh',
    'User-Agent': 'NearbyForest-MiniApp-CloudProxy/1.0.1',
  };

  if (event && typeof event.token === 'string' && event.token.trim()) {
    headers.Authorization = `Bearer ${event.token.trim()}`;
  }

  const fetchOptions = {
    method: spec.method,
    headers,
  };

  if (spec.method === 'POST') {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(sanitizePhilCoachBody(event && event.body));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), spec.timeoutMs);
  fetchOptions.signal = controller.signal;

  try {
    const res = await fetch(url.toString(), fetchOptions);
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
