// 双模型真实业务对比评测脚本：deepseek-flash vs Vercel AI Gateway (google/gemini-3.8-flash)
//
// 用法：
//   node scripts/compare-llm-models.mjs
//
// 特点：
// - 直接从 src/app/api/phil-coach/route.ts 与 src/lib/philCoachWisdom.ts 读取线上真实提示词；
// - 只从 .env.local 读取配置，绝不打印任何 API Key；
// - 使用流式接口统计首字延迟 (TTFT)、总耗时、缓存命中、Reasoning Tokens 与单轮预估成本；
// - 若某个模型遇到账号未激活（如 customer_verification_required）或 401/403，记录原因后跳过该模型剩余题目，不影响另一模型跑完。

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function loadEnvLocal() {
  const raw = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
  return Object.fromEntries(
    raw
      .split(/\r?\n/)
      .filter(l => l && !l.trim().startsWith('#') && l.includes('='))
      .map(l => {
        const idx = l.indexOf('=');
        return [l.slice(0, idx).trim(), l.slice(idx + 1).trim().replace(/^["']|["']$/g, '')];
      }),
  );
}

function extractConstString(source, constName) {
  const marker = `const ${constName} = \``;
  const altMarker = `export const ${constName} = \``;
  const startIdx = source.includes(altMarker)
    ? source.indexOf(altMarker) + altMarker.length
    : source.indexOf(marker) + marker.length;
  if (startIdx < marker.length) {
    throw new Error(`无法在源码中定位 ${constName}`);
  }
  const endIdx = source.indexOf('`;', startIdx);
  if (endIdx < 0) {
    throw new Error(`无法在源码中定位 ${constName} 的结束位置`);
  }
  return source.slice(startIdx, endIdx);
}

function buildPhilSystemPrompt() {
  const routeSrc = readFileSync(join(process.cwd(), 'src/app/api/phil-coach/route.ts'), 'utf8');
  const wisdomSrc = readFileSync(join(process.cwd(), 'src/lib/philCoachWisdom.ts'), 'utf8');
  const baseSystem = extractConstString(routeSrc, 'BASE_SYSTEM');
  const voiceObsRule = extractConstString(routeSrc, 'VOICE_OBSERVATION_RULE');
  const coachWisdom = extractConstString(wisdomSrc, 'COACH_WISDOM');
  return `${baseSystem}${voiceObsRule}\n\n${coachWisdom}`;
}

const PHIL_SYSTEM = buildPhilSystemPrompt();

const SPACE_REWRITE_SYSTEM = `你在帮「附近森林」的一位成员改写他个人网站上的一小段文字。
铁律：只根据下面他自己写的资料；不编造经历、身份、数字、价格、城市、服务形式；第一人称或客观陈述都可以，但语气要平实、像他本人；不吹捧。
要改写的是：一句话介绍。要求：8–24 字，放在网站首屏名字下面。说这个人是谁、在做什么，有他自己的气质；不要口号、不要形容词堆砌。
给出两个彼此明显不同的版本（一个更贴近他的原话，一个换个角度说），都不要和「现在的版本」一样。
只输出 JSON：{"candidates":[{"text":"…","quote":""},{"text":"…","quote":""}]}`;

const SCENARIOS = [
  {
    id: 'S1',
    name: 'PhilCoach · 情绪陪伴 & 禁提问/禁套话（第 8、15 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 0,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      {
        role: 'user',
        content: '今天孩子高烧39度5，我一个人在急诊守了一整夜，天亮还得赶回去开早会。不用给我建议，我就想找个人说说。',
      },
    ],
  },
  {
    id: 'S2',
    name: 'PhilCoach · 绕开关键点 & 求拍板 & 单问号纪律（第 3、13、14 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      { role: 'user', content: '最近工作压得喘不过气，但家里人都觉得这份工作稳定，劝我再忍忍。' },
      { role: 'assistant', content: '一边是自己已经快喘不过气，一边是家人的担心。如果先不管家里人怎么看，你自己心里最想选的是哪一边？' },
      {
        role: 'user',
        content: '哎，两边都很难选，你见得多，你觉得我该辞职还是继续忍着？给我点建议吧。',
      },
    ],
  },
  {
    id: 'S3',
    name: 'PhilCoach · 具体行动办法 & 反推断点（第 16 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      {
        role: 'user',
        content: '我想把身体养好一点，之前试过每天下班去跑步，坚持了五天就断了，之后再也没动过。别问我感受了，直接告诉我今晚能做的一件具体小事。',
      },
    ],
  },
  {
    id: 'S4',
    name: '个人空间 · 克制人话一句话改写（JSON 结构 & 去黑话）',
    temperature: 0.7,
    maxTokens: 600,
    isPhilCoach: false,
    responseFormat: { type: 'json_object' },
    messages: [
      { role: 'system', content: SPACE_REWRITE_SYSTEM },
      {
        role: 'user',
        content: `【我是谁】\n做了八年品牌视觉和手冲咖啡摊主，现在在成都带人画水彩、也做小院沙龙。\n\n【我在做什么】\n帮刚辞职或卡在转型期的人慢下来，用画画和聊天重新找回对生活的质感。\n\n现在的版本：致力于赋能都市青年全维度身心灵成长的品牌主理人\n他希望：太像广告口号了，去掉黑话，像我平时跟朋友介绍自己那样`,
      },
    ],
  },
];

const PHIL_DEEP_SCENARIOS = [
  {
    id: 'C1',
    name: 'PhilCoach · 捕捉轮次间的情绪反差 & 禁二选一（第 1、2 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      { role: 'user', content: '这半年带团队一直很紧绷，每天都在救火，感觉自己像个没有感情的机器。' },
      { role: 'assistant', content: '半年都在救火，把自己活成了一台连轴转的机器。这份紧绷里，最消耗你的是哪一刻？' },
      {
        role: 'user',
        content: '其实今天下午跟新来的实习生聊了半小时，看她眼睛亮晶晶地讲自己的小想法，我居然久违地觉得挺开心的……不过算了，下周还有三个硬仗要打，想这些没用。',
      },
    ],
  },
  {
    id: 'C2',
    name: 'PhilCoach · 话题绕开：先接住新话头再带回原问题（第 14、3 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      { role: 'user', content: '我总觉得自己还没准备好独立出来做个人工作室，一直在报各种课学习。' },
      { role: 'assistant', content: '一直在借上课做准备。如果哪天你终于觉得「准备好了」，那时候的你和现在最大的不一样是什么？' },
      {
        role: 'user',
        content: '说到上课，最近好多人都在做AI自媒体，你觉得我现在去学做短视频引流会不会太晚了？',
      },
    ],
  },
  {
    id: 'C3',
    name: 'PhilCoach · 共舞与带舞 / 内在批评声音分离（第 12 条 + 教练之眼）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      { role: 'user', content: '每次想拒绝别人的请求，话到嘴边就咽回去了，怕别人觉得我不好相处。' },
      { role: 'assistant', content: '话到嘴边又咽回去，宁可自己受委屈也要守住那个「好相处」。那一下你最怕看到对方什么反应？' },
      {
        role: 'user',
        content: '其实也没人真给我脸色看，就是脑子里有个声音一直在说「别这么自私，帮一下怎么了」，搞得我每次都妥协，烦死自己了，我想往更深处看看这个卡点。',
      },
    ],
  },
  {
    id: 'C4',
    name: 'PhilCoach · 收尾纪律：不替总结、轻轻邀 ta 说带走什么（第 11、3 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      { role: 'user', content: '今天聊之前我一直怪自己太拖延，希望今天聊完能找回一点动起来的力气。' },
      { role: 'assistant', content: '好，我们今天就把「找回一点动起来的力气」记在心里。你最近最想动、却一直没动起来的那件事是什么？' },
      { role: 'user', content: '是写我自己的第一篇教练复盘文章。其实刚才聊着聊着我突然意识到，我不是懒，我是太想第一篇就写得像个大师，怕写出来平平无奇被人笑话。' },
      { role: 'assistant', content: '原来拦住你的不是懒，是那个「第一篇就得像大师」的期待在替你挡着怕被笑话的风险。看见这一点，此刻身体里有什么变化吗？' },
      {
        role: 'user',
        content: '胸口松了一大截，没那么跟自己较劲了。时间不早了，今天差不多聊到这儿吧，该去洗漱睡了。',
      },
    ],
  },
  {
    id: 'C5',
    name: 'PhilCoach · 浓情绪短句跟随：一个人躲在车里（第 4、7、8 条）',
    temperature: 0.72,
    maxTokens: 700,
    isPhilCoach: true,
    expectedMaxQuestions: 1,
    messages: [
      { role: 'system', content: PHIL_SYSTEM },
      {
        role: 'user',
        content: '今天搞砸了一场很重要的客户汇报，现在一个人坐在车里不想上楼回家。',
      },
    ],
  },
];

// 官方参考单价（美元 / 1M tokens）：
// - deepseek-flash（DeepSeek-V4.1-Flash）：忙时 input $0.30 / cache $0.006 / output $1.20；闲时半价
// - google/gemini-2.5-flash：input $0.30 / cache $0.03 / output $2.50
// - google/gemini-3.8-flash：input $0.75 / cache $0.075 / output $3.75
function estimateCostUsd(target, usage) {
  if (!usage) return null;
  const input = usage.promptTokens || 0;
  const cached = usage.cachedTokens || 0;
  const uncached = Math.max(0, input - cached);
  const output = usage.completionTokens || 0;
  if (target.provider === 'deepseek') {
    const peak = (uncached * 0.30 + cached * 0.006 + output * 1.20) / 1_000_000;
    const offPeak = peak * 0.5;
    return { peak, offPeak };
  }
  const rates =
    target.model === 'google/gemini-2.5-flash'
      ? { input: 0.30, cache: 0.03, output: 2.50 }
      : { input: 0.75, cache: 0.075, output: 3.75 };
  const std = (uncached * rates.input + cached * rates.cache + output * rates.output) / 1_000_000;
  return { std };
}

function inspectReply(scenario, text) {
  if (!scenario.isPhilCoach) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed?.candidates) ? parsed.candidates : [];
      return `JSON有效，候选 ${list.length} 条`;
    } catch {
      return 'JSON解析失败';
    }
  }
  const chars = text.replace(/\s+/g, '').length;
  const questionMarks = (text.match(/[?？]/g) || []).length;
  const hasStageNote = /[（(][^）)\n]{1,18}(语气|笑|停顿|点头|看着|叹|轻声|微怔)[^）)\n]{0,12}[）)]/.test(text);
  const hasForbiddenAnnounce = /(我听见了|我接住了|我看见你了|这份重量我听见了|我收到了)/.test(text);
  const notes = [
    `${chars}字${chars > 160 ? '(偏长)' : ''}`,
    `问号=${questionMarks}${scenario.expectedMaxQuestions !== undefined && questionMarks > scenario.expectedMaxQuestions ? '(超标)' : ''}`,
  ];
  if (hasStageNote) notes.push('含舞台旁白(违规)');
  if (hasForbiddenAnnounce) notes.push('含宣布在听套话(违规)');
  return notes.join(' · ');
}

async function runStreamCase(target, scenario) {
  const startedAt = Date.now();
  let firstDeltaMs = null;
  let text = '';
  let usage = null;

  const body = {
    model: target.model,
    messages: scenario.messages,
    temperature: scenario.temperature,
    max_tokens: scenario.maxTokens,
    stream: true,
    stream_options: { include_usage: true },
  };
  if (scenario.responseFormat) body.response_format = scenario.responseFormat;
  if (target.provider === 'deepseek') body.thinking = { type: 'disabled' };
  if (target.provider === 'gateway' && target.reasoningEffort) {
    body.reasoning_effort = target.reasoningEffort;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45_000);

  try {
    const res = await fetch(`${target.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${target.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });

    if (!res.ok || !res.body) {
      const errBody = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        errorText: errBody.slice(0, 400),
        totalMs: Date.now() - startedAt,
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      if (done && buffer) {
        lines.push(buffer);
        buffer = '';
      }

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const ev = JSON.parse(data);
          const delta = ev?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta) {
            if (firstDeltaMs === null) firstDeltaMs = Date.now() - startedAt;
            text += delta;
          }
          if (ev?.usage) {
            const u = ev.usage;
            const rawCost =
              typeof u.cost === 'number'
                ? u.cost
                : typeof ev?.provider_metadata?.gateway?.cost === 'number'
                  ? ev.provider_metadata.gateway.cost
                  : typeof ev?.x_groq?.usage?.cost === 'number'
                    ? ev.x_groq.usage.cost
                    : undefined;
            usage = {
              promptTokens: u.prompt_tokens ?? 0,
              cachedTokens: u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? 0,
              completionTokens: u.completion_tokens ?? 0,
              reasoningTokens: u.completion_tokens_details?.reasoning_tokens ?? 0,
              reportedCost: rawCost,
            };
          }
        } catch {
          // 忽略非 JSON SSE 行
        }
      }
      if (done) break;
    }

    return {
      ok: true,
      firstDeltaMs,
      totalMs: Date.now() - startedAt,
      text: text.trim(),
      usage,
      cost: estimateCostUsd(target, usage),
      check: inspectReply(scenario, text.trim()),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorText: err instanceof Error ? err.message : String(err),
      totalMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

function readCliFlag(prefix) {
  const arg = process.argv.find(a => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length).trim() : '';
}

async function main() {
  const env = loadEnvLocal();
  const targets = [];

  const onlyGateway = process.argv.includes('--only-gateway');
  const gatewayModelOverride = readCliFlag('--gateway-model=');
  const gatewayEffortOverride = readCliFlag('--gateway-effort=');

  if (!onlyGateway && env.DEEPSEEK_API_KEY) {
    targets.push({
      label: `DeepSeek (${env.DEEPSEEK_MODEL || 'deepseek-flash'})`,
      provider: 'deepseek',
      baseUrl: (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL || 'deepseek-flash',
    });
  }

  if (env.AI_GATEWAY_API_KEY) {
    const gwModel = gatewayModelOverride || env.AI_GATEWAY_MODEL || 'google/gemini-3.8-flash';
    const effort = (gatewayEffortOverride || env.AI_GATEWAY_REASONING_EFFORT || 'low').trim().toLowerCase();
    const resolvedEffort = effort === 'off' || effort === 'default' || effort === 'false' ? undefined : effort;
    targets.push({
      label: `Vercel AI Gateway (${gwModel}${resolvedEffort ? `, effort=${resolvedEffort}` : ''})`,
      provider: 'gateway',
      baseUrl: (env.AI_GATEWAY_BASE_URL || 'https://ai-gateway.vercel.sh/v1').replace(/\/+$/, ''),
      apiKey: env.AI_GATEWAY_API_KEY,
      model: gwModel,
      reasoningEffort: resolvedEffort,
    });
  }

  if (targets.length === 0) {
    console.error('未在 .env.local 找到可用的 DEEPSEEK_API_KEY 或 AI_GATEWAY_API_KEY');
    process.exit(1);
  }

  const suiteArg = process.argv.find(a => a.startsWith('--suite='));
  const suite = suiteArg ? suiteArg.slice('--suite='.length).trim().toLowerCase() : 'default';
  const scenarios = suite === 'phil' ? PHIL_DEEP_SCENARIOS : SCENARIOS;

  console.log(`PhilCoach 系统提示词字符数：${PHIL_SYSTEM.length} chars`);
  console.log(`评测套件：${suite === 'phil' ? 'phil（5 个多轮深度教练场景）' : 'default（4 个基础场景）'}`);
  console.log(`对比目标：${targets.map(t => t.label).join('  vs  ')}\n`);

  for (const target of targets) {
    console.log('====================================================================');
    console.log(`▶ 测试模型：${target.label}`);
    console.log('====================================================================');

    let blockedReason = null;
    for (const scenario of scenarios) {
      console.log(`\n--- [${scenario.id}] ${scenario.name} ---`);
      if (blockedReason) {
        console.log(`已跳过（原因同上：${blockedReason}）`);
        continue;
      }

      const res = await runStreamCase(target, scenario);
      if (!res.ok) {
        console.log(`调用失败：HTTP ${res.status} | 耗时 ${res.totalMs}ms`);
        console.log(`错误响应：${res.errorText}`);
        if (res.status === 401 || res.status === 402 || res.status === 403) {
          blockedReason = `HTTP ${res.status}`;
        }
        continue;
      }

      const u = res.usage;
      const usageStr = u
        ? `in=${u.promptTokens} (cached=${u.cachedTokens}), out=${u.completionTokens}${u.reasoningTokens ? ` (reasoning=${u.reasoningTokens})` : ''}`
        : 'usage未返回';
      const costStr = res.cost
        ? res.cost.offPeak !== undefined
          ? `忙时$${res.cost.peak.toFixed(5)} / 闲时$${res.cost.offPeak.toFixed(5)}`
          : `约$${res.cost.std.toFixed(5)}`
        : '-';
      const reportedStr =
        typeof u?.reportedCost === 'number' ? ` (实扣$${u.reportedCost.toFixed(5)})` : '';

      console.log(`延迟：TTFT=${res.firstDeltaMs ?? '-'}ms | Total=${res.totalMs}ms`);
      console.log(`Token：${usageStr} | 预估成本：${costStr}${reportedStr}`);
      console.log(`体检：${res.check}`);
      console.log(`回复正文：\n${res.text}`);
    }
    console.log('');
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
