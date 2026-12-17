const http = require('http');
const https = require('https');
const { URL } = require('url');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const DEFAULT_ORIGIN = 'https://nearby-forest.club';
const MINIAPP_TIMEOUT_MS = 15000;
const AI_TIMEOUT_MS = 55000;
const SAFE_XIAOYA_PATHS = new Set([
  '/',
  '/about',
  '/creators',
  '/meditations',
  '/shares',
  '/sky',
  '/phil-coach',
  '/launch',
  '/login',
]);

/**
 * 严格白名单校验：仅允许
 * - GET /api/miniapp/* （只读公开数据接口）
 * - POST /api/phil-coach （向内对话实时 AI 接口）
 * - POST /api/xiaoya/chat （AI 森林园丁「小芽」问答接口）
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
    return { method: 'GET', path: trimmed, timeoutMs: MINIAPP_TIMEOUT_MS, mode: 'json' };
  }

  if (rawMethod === 'POST' && trimmed === '/api/phil-coach') {
    return { method: 'POST', path: '/api/phil-coach', timeoutMs: AI_TIMEOUT_MS, mode: 'json' };
  }

  if (rawMethod === 'POST' && trimmed === '/api/xiaoya/chat') {
    return { method: 'POST', path: '/api/xiaoya/chat', timeoutMs: AI_TIMEOUT_MS, mode: 'xiaoya' };
  }

  return null;
}

function sanitizeChatMessages(rawMessages, maxCount) {
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  const messages = [];
  for (const item of list.slice(-maxCount)) {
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
  return messages;
}

function sanitizePhilCoachBody(rawBody) {
  const body = rawBody && typeof rawBody === 'object' ? rawBody : {};
  const pathId = typeof body.pathId === 'string' && body.pathId.trim()
    ? body.pathId.trim().slice(0, 32)
    : 'open';
  return {
    pathId,
    messages: sanitizeChatMessages(body.messages, 20),
  };
}

function sanitizeXiaoyaBody(rawBody) {
  const body = rawBody && typeof rawBody === 'object' ? rawBody : {};
  const ctx = body.pageContext && typeof body.pageContext === 'object' ? body.pageContext : {};
  const rawPathname = typeof ctx.pathname === 'string' ? ctx.pathname.trim() : '/';
  const pathname = SAFE_XIAOYA_PATHS.has(rawPathname) ? rawPathname : '/';
  const pageContext = {
    pathname,
    locale: 'zh',
  };
  if (typeof ctx.category === 'string' && /^[a-z0-9_-]{1,40}$/i.test(ctx.category.trim())) {
    pageContext.category = ctx.category.trim();
  }
  return {
    locale: 'zh',
    pageContext,
    messages: sanitizeChatMessages(body.messages, 12),
  };
}

function parseXiaoyaNdjson(rawText) {
  const lines = String(rawText || '').split('\n');
  let reply = '';
  let suggestions = [];
  let streamError = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const evt = JSON.parse(trimmed);
      if (!evt || typeof evt !== 'object') continue;
      if (evt.type === 'delta' && typeof evt.text === 'string') {
        reply += evt.text;
      } else if ((evt.type === 'meta' || evt.type === 'done') && Array.isArray(evt.suggestions)) {
        suggestions = evt.suggestions
          .filter(s => s && typeof s.label === 'string' && s.label.trim())
          .map(s => ({
            label: s.label.trim(),
            href: typeof s.href === 'string' ? s.href.trim() : '',
          }))
          .slice(0, 3);
      } else if (evt.type === 'error') {
        streamError = evt.code || evt.message || 'stream-failed';
      }
    } catch {
      // 忽略单行解析异常
    }
  }

  return {
    reply: reply.trim(),
    suggestions,
    streamError,
  };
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
    Accept: spec.mode === 'xiaoya' ? 'application/x-ndjson, application/json' : 'application/json',
    Cookie: 'nf_lang=zh',
    'User-Agent': 'NearbyForest-MiniApp-CloudProxy/1.0.4',
  };

  if (event && typeof event.token === 'string' && event.token.trim()) {
    headers.Authorization = `Bearer ${event.token.trim()}`;
  }

  let bodyString = null;
  if (spec.method === 'POST') {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    bodyString = JSON.stringify(
      spec.mode === 'xiaoya'
        ? sanitizeXiaoyaBody(event && event.body)
        : sanitizePhilCoachBody(event && event.body),
    );
  }

  try {
    const res = await sendHttpRequest({
      urlString: url.toString(),
      method: spec.method,
      headers,
      bodyString,
      timeoutMs: spec.timeoutMs,
    });

    if (spec.mode === 'xiaoya' && res.ok) {
      const parsed = parseXiaoyaNdjson(res.text);
      if (!parsed.reply) {
        return {
          ok: false,
          status: 502,
          error: parsed.streamError || 'empty-reply',
        };
      }
      return {
        ok: true,
        status: res.status,
        data: {
          reply: parsed.reply,
          suggestions: parsed.suggestions,
        },
      };
    }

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
