const http = require('http');
const https = require('https');
const { URL } = require('url');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const DEFAULT_ORIGIN = 'https://nearby-forest.club';
const MINIAPP_TIMEOUT_MS = 15000;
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

/**
 * 使用 Node.js 原生 https/http 模块发起请求：
 * 兼容微信云开发默认 Nodejs16.13（无全局 fetch / AbortController）及更高版本，
 * 并用 Buffer.concat 拼接字节流，确保多字节中文分包绝不乱码。
 */
function sendHttpRequest({ urlString, method, headers, bodyString, timeoutMs, redirectsLeft = 2 }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlString);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;

    const reqHeaders = Object.assign({}, headers);
    let bodyBuf = null;
    if (bodyString) {
      bodyBuf = Buffer.from(bodyString, 'utf8');
      reqHeaders['Content-Length'] = String(bodyBuf.length);
    }

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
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
          const nextMethod = (statusCode === 301 || statusCode === 302) ? 'GET' : method;
          sendHttpRequest({
            urlString: nextUrl,
            method: nextMethod,
            headers,
            bodyString: nextMethod === 'GET' ? null : bodyString,
            timeoutMs,
            redirectsLeft: redirectsLeft - 1,
          }).then(resolve, reject);
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            ok: statusCode >= 200 && statusCode < 300,
            status: statusCode,
            text,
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

    if (bodyBuf) {
      req.write(bodyBuf);
    }
    req.end();
  });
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
    'User-Agent': 'NearbyForest-MiniApp-CloudProxy/1.0.2',
  };

  if (event && typeof event.token === 'string' && event.token.trim()) {
    headers.Authorization = `Bearer ${event.token.trim()}`;
  }

  let bodyString = null;
  if (spec.method === 'POST') {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    bodyString = JSON.stringify(sanitizePhilCoachBody(event && event.body));
  }

  try {
    const res = await sendHttpRequest({
      urlString: url.toString(),
      method: spec.method,
      headers,
      bodyString,
      timeoutMs: spec.timeoutMs,
    });
    let data = null;
    try {
      data = res.text ? JSON.parse(res.text) : null;
    } catch {
      data = { raw: res.text };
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
  }
};
