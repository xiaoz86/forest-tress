import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createChatCompletion,
  createChatCompletionStream,
  getLLMConfig,
} from '../src/lib/llm.ts';

const ENV_KEYS = [
  'LLM_PROVIDER',
  'LLM_LIGHT_PROVIDER',
  'AI_GATEWAY_API_KEY',
  'AI_GATEWAY_BASE_URL',
  'AI_GATEWAY_MODEL',
  'AI_GATEWAY_REASONING_EFFORT',
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'DEEPSEEK_MODEL',
  'MOONSHOT_API_KEY',
] as const;

function snapshotEnv(): Record<string, string | undefined> {
  const saved: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  return saved;
}

function restoreEnv(saved: Record<string, string | undefined>) {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

test('配置 AI_GATEWAY_API_KEY 时默认选中 gateway 且传 reasoning_effort=low', async () => {
  const saved = snapshotEnv();
  const previousFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';

  let capturedUrl = '';
  let capturedBody: Record<string, unknown> = {};

  globalThis.fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '我在。' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const cfg = getLLMConfig();
    assert.equal(cfg?.provider, 'gateway');
    assert.equal(cfg?.model, 'google/gemini-3.8-flash');
    assert.equal(cfg?.reasoningEffort, 'low');

    const reply = await createChatCompletion({
      messages: [{ role: 'user', content: '你好' }],
      timeoutMs: 1000,
    });
    assert.equal(reply, '我在。');
    assert.equal(capturedUrl, 'https://ai-gateway.vercel.sh/v1/chat/completions');
    assert.equal(capturedBody.model, 'google/gemini-3.8-flash');
    assert.equal(capturedBody.reasoning_effort, 'low');
    assert.equal(capturedBody.thinking, undefined);
  } finally {
    globalThis.fetch = previousFetch;
    restoreEnv(saved);
  }
});

test('AI_GATEWAY_REASONING_EFFORT=off 时不发送 reasoning_effort 字段', async () => {
  const saved = snapshotEnv();
  const previousFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.AI_GATEWAY_REASONING_EFFORT = 'off';

  let capturedBody: Record<string, unknown> = {};
  globalThis.fetch = async (_input, init) => {
    capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '好' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    await createChatCompletion({
      messages: [{ role: 'user', content: '回一个字' }],
      timeoutMs: 1000,
    });
    assert.equal('reasoning_effort' in capturedBody, false);
  } finally {
    globalThis.fetch = previousFetch;
    restoreEnv(saved);
  }
});

test('同时配置 Gateway 和 DeepSeek 且 LLM_PROVIDER=deepseek 时优先选 deepseek', () => {
  const saved = snapshotEnv();
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.DEEPSEEK_API_KEY = 'ds-test-key';
  process.env.LLM_PROVIDER = 'deepseek';

  try {
    const cfg = getLLMConfig();
    assert.equal(cfg?.provider, 'deepseek');
    assert.equal(cfg?.model, 'deepseek-flash');
  } finally {
    restoreEnv(saved);
  }
});

test('Gateway 返回 403 customer_verification_required 时自动回退到 DeepSeek（非流式）', async () => {
  const saved = snapshotEnv();
  const previousFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.DEEPSEEK_API_KEY = 'ds-test-key';

  const calls: string[] = [];
  globalThis.fetch = async input => {
    const url = String(input);
    calls.push(url);
    if (url.includes('ai-gateway.vercel.sh')) {
      return new Response(
        JSON.stringify({
          error: {
            message: 'To use free AI Gateway credit, add a credit card...',
            type: 'customer_verification_required',
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '回退成功' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const reply = await createChatCompletion({
      messages: [{ role: 'user', content: '测试回退' }],
      timeoutMs: 1000,
    });
    assert.equal(reply, '回退成功');
    assert.equal(calls.length, 2);
    assert.match(calls[0], /ai-gateway\.vercel\.sh/);
    assert.match(calls[1], /api\.deepseek\.com/);
  } finally {
    globalThis.fetch = previousFetch;
    restoreEnv(saved);
  }
});

test('Gateway 返回 403 时流式请求自动回退到 DeepSeek 且 stream.provider 为 deepseek', async () => {
  const saved = snapshotEnv();
  const previousFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.DEEPSEEK_API_KEY = 'ds-test-key';

  const encoder = new TextEncoder();
  const calls: string[] = [];
  globalThis.fetch = async input => {
    const url = String(input);
    calls.push(url);
    if (url.includes('ai-gateway.vercel.sh')) {
      return new Response(
        JSON.stringify({ error: { type: 'customer_verification_required' } }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"流式"}}]}\n\n'));
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"回退"}}]}\n\n'));
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      }),
      { status: 200 },
    );
  };

  try {
    const stream = await createChatCompletionStream({
      messages: [{ role: 'user', content: '测试流式回退' }],
      timeoutMs: 1000,
    });
    assert.ok(stream);
    assert.equal(stream.provider, 'deepseek');
    const chunks: string[] = [];
    for await (const chunk of stream.chunks) chunks.push(chunk);
    assert.deepEqual(chunks, ['流式', '回退']);
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = previousFetch;
    restoreEnv(saved);
  }
});

test('auto 模式下 core 走 gateway，light 非流式与流式均优先走 deepseek', async () => {
  const saved = snapshotEnv();
  const previousFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.DEEPSEEK_API_KEY = 'ds-test-key';
  process.env.LLM_PROVIDER = 'auto';

  const calls: string[] = [];
  const encoder = new TextEncoder();
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    if (body.stream) {
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"小芽回答"}}]}\n\n'));
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
          },
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: url.includes('deepseek') ? 'ds-ok' : 'gw-ok' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    assert.equal(getLLMConfig()?.provider, 'gateway');
    assert.equal(getLLMConfig('core')?.provider, 'gateway');
    assert.equal(getLLMConfig('light')?.provider, 'deepseek');

    const coreReply = await createChatCompletion({
      messages: [{ role: 'user', content: '核心' }],
      timeoutMs: 1000,
    });
    const lightReply = await createChatCompletion({
      messages: [{ role: 'user', content: '轻量' }],
      tier: 'light',
      timeoutMs: 1000,
    });
    const lightStream = await createChatCompletionStream({
      messages: [{ role: 'user', content: '小芽' }],
      tier: 'light',
      timeoutMs: 1000,
    });

    assert.equal(coreReply, 'gw-ok');
    assert.equal(lightReply, 'ds-ok');
    assert.equal(lightStream?.provider, 'deepseek');
    const chunks: string[] = [];
    for await (const chunk of lightStream!.chunks) chunks.push(chunk);
    assert.deepEqual(chunks, ['小芽回答']);

    assert.equal(calls.length, 3);
    assert.match(calls[0], /ai-gateway\.vercel\.sh/);
    assert.match(calls[1], /api\.deepseek\.com/);
    assert.match(calls[2], /api\.deepseek\.com/);
  } finally {
    globalThis.fetch = previousFetch;
    restoreEnv(saved);
  }
});

test('light 档在 DeepSeek 返回 500 时自动回退到 Gateway', async () => {
  const saved = snapshotEnv();
  const previousFetch = globalThis.fetch;
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.DEEPSEEK_API_KEY = 'ds-test-key';

  const calls: string[] = [];
  globalThis.fetch = async input => {
    const url = String(input);
    calls.push(url);
    if (url.includes('api.deepseek.com')) {
      return new Response('upstream error', { status: 500 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: 'gateway-fallback' } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const reply = await createChatCompletion({
      messages: [{ role: 'user', content: '回退' }],
      tier: 'light',
      timeoutMs: 1000,
    });
    assert.equal(reply, 'gateway-fallback');
    assert.equal(calls.length, 2);
    assert.match(calls[0], /api\.deepseek\.com/);
    assert.match(calls[1], /ai-gateway\.vercel\.sh/);
  } finally {
    globalThis.fetch = previousFetch;
    restoreEnv(saved);
  }
});

test('显式设置 LLM_PROVIDER=gateway 时，light 档也服从全局覆盖走 gateway', () => {
  const saved = snapshotEnv();
  process.env.AI_GATEWAY_API_KEY = 'gw-test-key';
  process.env.DEEPSEEK_API_KEY = 'ds-test-key';
  process.env.LLM_PROVIDER = 'gateway';

  try {
    assert.equal(getLLMConfig('core')?.provider, 'gateway');
    assert.equal(getLLMConfig('light')?.provider, 'gateway');
  } finally {
    restoreEnv(saved);
  }
});
