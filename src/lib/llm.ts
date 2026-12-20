export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
};

export type LLMProvider = 'gateway' | 'deepseek' | 'moonshot';

export type LLMTier = 'core' | 'light';

export type LLMConfig = {
  provider: LLMProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  reasoningEffort?: string;
};

type ChatCompletionOptions = {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: { type: 'json_object' };
  timeoutMs?: number;
  tier?: LLMTier;
  config?: LLMConfig;
};

export type ChatCompletionStream = {
  provider: LLMConfig['provider'];
  model: string;
  chunks: AsyncIterable<string>;
  cancel: () => void;
};

function resolveReasoningEffort(raw: string | undefined): string | undefined {
  const val = raw?.trim().toLowerCase();
  if (!val) return 'low';
  if (val === 'off' || val === 'default' || val === 'false') return undefined;
  return val;
}

function isProviderName(value: string | undefined): value is LLMProvider {
  return value === 'gateway' || value === 'deepseek' || value === 'moonshot';
}

export function getLLMConfigs(
  env: NodeJS.ProcessEnv = process.env,
  tier: LLMTier = 'core',
): LLMConfig[] {
  const byProvider: Partial<Record<LLMProvider, LLMConfig>> = {};

  const gatewayKey = env.AI_GATEWAY_API_KEY?.trim();
  if (gatewayKey) {
    byProvider.gateway = {
      provider: 'gateway',
      apiKey: gatewayKey,
      baseUrl: (env.AI_GATEWAY_BASE_URL || 'https://ai-gateway.vercel.sh/v1').replace(/\/+$/, ''),
      model: env.AI_GATEWAY_MODEL?.trim() || 'google/gemini-3.8-flash',
      reasoningEffort: resolveReasoningEffort(env.AI_GATEWAY_REASONING_EFFORT),
    };
  }

  const deepseekKey = env.DEEPSEEK_API_KEY?.trim();
  if (deepseekKey) {
    byProvider.deepseek = {
      provider: 'deepseek',
      apiKey: deepseekKey,
      baseUrl: (env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, ''),
      model: env.DEEPSEEK_MODEL || 'deepseek-flash',
    };
  }

  const moonshotKey = env.MOONSHOT_API_KEY?.trim();
  if (moonshotKey) {
    byProvider.moonshot = {
      provider: 'moonshot',
      apiKey: moonshotKey,
      baseUrl: (env.KIMI_BASE_URL || 'https://api.moonshot.cn/v1').replace(/\/+$/, ''),
      model: env.KIMI_MODEL || 'kimi-k2-turbo-preview',
    };
  }

  const baseOrder: LLMProvider[] =
    tier === 'light' ? ['deepseek', 'gateway', 'moonshot'] : ['gateway', 'deepseek', 'moonshot'];
  const lightOverride = env.LLM_LIGHT_PROVIDER?.trim().toLowerCase();
  const globalOverride = env.LLM_PROVIDER?.trim().toLowerCase();
  const preferred =
    tier === 'light' && isProviderName(lightOverride)
      ? lightOverride
      : isProviderName(globalOverride)
        ? globalOverride
        : undefined;
  const order: LLMProvider[] = preferred
    ? [preferred, ...baseOrder.filter(p => p !== preferred)]
    : baseOrder;

  return order.map(p => byProvider[p]).filter((c): c is LLMConfig => Boolean(c));
}

export function getLLMConfig(tier: LLMTier = 'core'): LLMConfig | null {
  return getLLMConfigs(process.env, tier)[0] ?? null;
}

function supportsVision(config: LLMConfig): boolean {
  return config.provider === 'gateway';
}

export function hasVisionLLMConfig(
  env: NodeJS.ProcessEnv = process.env,
  tier: LLMTier = 'core',
): boolean {
  return getLLMConfigs(env, tier).some(supportsVision);
}

function messageHasImage(message: ChatMessage): boolean {
  return Array.isArray(message.content) && message.content.some(part => part.type === 'image_url');
}

function latestUserMessageHasImage(messages: ChatMessage[]): boolean {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') return messageHasImage(messages[i]);
  }
  return false;
}

function stripImagesForTextProvider(messages: ChatMessage[]): ChatMessage[] {
  return messages.map(msg => {
    if (!Array.isArray(msg.content)) return msg;
    const texts: string[] = [];
    let imageCount = 0;
    for (const part of msg.content) {
      if (part.type === 'text' && part.text.trim()) texts.push(part.text.trim());
      else if (part.type === 'image_url') imageCount += 1;
    }
    const prefix = imageCount > 0 ? `[此前分享了 ${imageCount} 张图片]` : '';
    const merged = [prefix, ...texts].filter(Boolean).join('\n');
    return { role: msg.role, content: merged };
  });
}

function selectConfigsForMessages(
  messages: ChatMessage[],
  tier: LLMTier,
  explicitConfig?: LLMConfig,
): LLMConfig[] {
  const candidates = explicitConfig ? [explicitConfig] : getLLMConfigs(process.env, tier);
  if (latestUserMessageHasImage(messages)) {
    return candidates.filter(supportsVision);
  }
  return candidates;
}

function buildRequestBody(
  config: LLMConfig,
  options: {
    messages: ChatMessage[];
    temperature: number;
    maxTokens?: number;
    responseFormat?: { type: 'json_object' };
    stream: boolean;
  },
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages: options.messages,
    temperature: options.temperature,
    stream: options.stream,
  };

  if (options.maxTokens) body.max_tokens = options.maxTokens;
  if (options.responseFormat) body.response_format = options.responseFormat;
  if (config.provider === 'deepseek') {
    body.thinking = { type: 'disabled' };
  } else if (config.provider === 'gateway' && config.reasoningEffort) {
    body.reasoning_effort = config.reasoningEffort;
  }

  return body;
}

export async function createChatCompletion({
  messages,
  temperature = 0.4,
  maxTokens,
  responseFormat,
  timeoutMs = 45000,
  tier = 'core',
  config: explicitConfig,
}: ChatCompletionOptions): Promise<string | null> {
  const configs = selectConfigsForMessages(messages, tier, explicitConfig);
  if (configs.length === 0) return null;

  for (const config of configs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const providerMessages = supportsVision(config) ? messages : stripImagesForTextProvider(messages);
    const body = buildRequestBody(config, {
      messages: providerMessages,
      temperature,
      maxTokens,
      responseFormat,
      stream: false,
    });

    try {
      const res = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.error('[llm] non-200', config.provider, res.status, text.slice(0, 300));
        continue;
      }

      const json = await res.json();
      const content: string | undefined = json?.choices?.[0]?.message?.content;
      const trimmed = content?.trim();
      if (trimmed) return trimmed;
    } catch (err) {
      console.error('[llm] failed', config.provider, err);
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

/**
 * Streaming sibling for OpenAI-compatible providers.
 *
 * Existing non-streaming callers keep their exact behavior. Consumers receive
 * only assistant text deltas; provider reasoning fields and raw SSE metadata
 * are deliberately ignored.
 */
export async function createChatCompletionStream({
  messages,
  temperature = 0.4,
  maxTokens,
  timeoutMs = 60000,
  tier = 'core',
  config: explicitConfig,
}: Omit<ChatCompletionOptions, 'responseFormat'>): Promise<ChatCompletionStream | null> {
  const configs = selectConfigsForMessages(messages, tier, explicitConfig);
  if (configs.length === 0) return null;

  for (const config of configs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const providerMessages = supportsVision(config) ? messages : stripImagesForTextProvider(messages);
    const body = buildRequestBody(config, {
      messages: providerMessages,
      temperature,
      maxTokens,
      stream: true,
    });

    let response: Response;
    try {
      response = await fetch(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch {
      clearTimeout(timer);
      console.error('[llm] stream_connect_failed', { provider: config.provider, errorCode: 'connect_failed' });
      continue;
    }

    if (!response.ok || !response.body) {
      clearTimeout(timer);
      console.error('[llm] stream_non_200', { provider: config.provider, status: response.status });
      await response.body?.cancel().catch(() => {});
      continue;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    async function* chunks(): AsyncGenerator<string> {
      let buffer = '';
      try {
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
            if (!data) continue;
            if (data === '[DONE]') return;
            try {
              const event = JSON.parse(data);
              const content: unknown = event?.choices?.[0]?.delta?.content;
              if (typeof content === 'string' && content) yield content;
            } catch {
              // A malformed provider event is skipped without exposing its body.
            }
          }
          if (done) return;
        }
      } finally {
        clearTimeout(timer);
        await reader.cancel().catch(() => {});
      }
    }

    return {
      provider: config.provider,
      model: config.model,
      chunks: chunks(),
      cancel: () => ctrl.abort(),
    };
  }

  return null;
}
