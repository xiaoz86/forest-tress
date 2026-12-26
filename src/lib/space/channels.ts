/**
 * 创造者自媒体与渠道矩阵的数据形状与纯函数。
 *
 * 前后端与 Node 原生单元测试共用：不引入 server-only 或 @/ 路径别名。
 */

export type ChannelPlatform =
  | 'wechat_mp'
  | 'wechat_channels'
  | 'xiaohongshu'
  | 'xiaoyuzhou'
  | 'bilibili'
  | 'douyin'
  | 'zsxq'
  | 'website';

export type ChannelItem = {
  id: string;
  platform: ChannelPlatform;
  /** 展示名称，如「山林笔记」 */
  name: string;
  /** 选填账号 ID / 搜索号（如小红书号、视频号 sph... finderUserName） */
  handle: string;
  /** 选填一句简介（48 字内） */
  note: string;
  /** 选填链接（公众号代表文章 mp.weixin.qq.com/s/... 或各平台主页链接） */
  url: string;
  /** 选填二维码图片公开 URL（存在 Supabase works 桶） */
  qrUrl: string;
};

export type ChannelPlatformMeta = {
  label: string;
  shortLabel: string;
  namePlaceholder: string;
  handleLabel: string;
  handlePlaceholder: string;
  urlLabel: string;
  urlPlaceholder: string;
  appHint: string;
  stripPrefixes: string[];
};

export const LIMITS_CHANNEL = {
  maxItems: 8,
  name: 32,
  handle: 48,
  note: 48,
  url: 500,
} as const;

export const CHANNEL_PLATFORM_ORDER: ChannelPlatform[] = [
  'wechat_mp',
  'wechat_channels',
  'xiaohongshu',
  'xiaoyuzhou',
  'bilibili',
  'douyin',
  'zsxq',
  'website',
];

export const CHANNEL_PLATFORM_META: Record<ChannelPlatform, ChannelPlatformMeta> = {
  wechat_mp: {
    label: '公众号',
    shortLabel: '公众号',
    namePlaceholder: '如：山林笔记',
    handleLabel: '公众号 ID / 微信号（选填）',
    handlePlaceholder: '如：shanlin_notes',
    urlLabel: '代表文章链接（选填，小程序内可一键直开）',
    urlPlaceholder: 'https://mp.weixin.qq.com/s/...',
    appHint: '可在微信顶部「搜一搜」查找公众号名称关注，或长按名片二维码直达。',
    stripPrefixes: ['微信公众号', '公众号'],
  },
  wechat_channels: {
    label: '视频号',
    shortLabel: '视频号',
    namePlaceholder: '如：林间有风',
    handleLabel: '视频号 ID（选填，填 sph... 同主体可直跳）',
    handlePlaceholder: '如：sphXXXXXXXXXX',
    urlLabel: '主页或代表内容链接（选填）',
    urlPlaceholder: 'https://channels.weixin.qq.com/...',
    appHint: '长按视频号二维码可直达主页；也可复制名称在微信「视频号」内搜索。',
    stripPrefixes: ['微信视频号', '视频号'],
  },
  xiaohongshu: {
    label: '小红书',
    shortLabel: '小红书',
    namePlaceholder: '如：Rowan 的慢生活',
    handleLabel: '小红书号（选填）',
    handlePlaceholder: '如：123456789',
    urlLabel: '主页链接（选填）',
    urlPlaceholder: 'https://www.xiaohongshu.com/user/profile/...',
    appHint: '复制小红书号或主页链接后，打开小红书 App 即可直达。',
    stripPrefixes: ['小红书'],
  },
  xiaoyuzhou: {
    label: '小宇宙',
    shortLabel: '小宇宙',
    namePlaceholder: '如：随机漫步的进化',
    handleLabel: '播客名 / 主播名（选填）',
    handlePlaceholder: '如：随机漫步的进化',
    urlLabel: '节目或单集链接（选填）',
    urlPlaceholder: 'https://www.xiaoyuzhoufm.com/podcast/...',
    appHint: '复制播客名称或节目链接后，打开小宇宙 App 即可收听。',
    stripPrefixes: ['小宇宙播客', '小宇宙', '播客'],
  },
  bilibili: {
    label: 'B站',
    shortLabel: 'B站',
    namePlaceholder: '如：山林里的观察者',
    handleLabel: 'UP 主名称 / UID（选填）',
    handlePlaceholder: '如：12345678',
    urlLabel: '空间主页链接（选填）',
    urlPlaceholder: 'https://space.bilibili.com/...',
    appHint: '复制名称或主页链接后，打开哔哩哔哩 App 搜索或访问。',
    stripPrefixes: ['bilibili', 'B站', 'b站', '哔哩哔哩'],
  },
  douyin: {
    label: '抖音',
    shortLabel: '抖音',
    namePlaceholder: '如：森林日记',
    handleLabel: '抖音号（选填）',
    handlePlaceholder: '如：forest_diary',
    urlLabel: '主页链接（选填）',
    urlPlaceholder: 'https://www.douyin.com/user/...',
    appHint: '复制抖音号或主页链接后，打开抖音 App 即可直达。',
    stripPrefixes: ['抖音'],
  },
  zsxq: {
    label: '知识星球',
    shortLabel: '星球',
    namePlaceholder: '如：正念实践营',
    handleLabel: '星球名称 / 编号（选填）',
    handlePlaceholder: '如：正念实践营',
    urlLabel: '星球分享链接（选填）',
    urlPlaceholder: 'https://t.zsxq.com/...',
    appHint: '长按二维码可识别进入，或复制链接在知识星球 / 微信内打开。',
    stripPrefixes: ['知识星球', '星球'],
  },
  website: {
    label: '独立站',
    shortLabel: '网站',
    namePlaceholder: '如：我的个人博客 / 播客站',
    handleLabel: '域名或简称（选填）',
    handlePlaceholder: '如：example.com',
    urlLabel: '网站链接（选填）',
    urlPlaceholder: 'https://...',
    appHint: '复制网址后，在手机浏览器地址栏粘贴即可访问。',
    stripPrefixes: ['个人网站', '独立站', '官网', '网站'],
  },
};

export function isChannelPlatform(value: unknown): value is ChannelPlatform {
  return typeof value === 'string' && CHANNEL_PLATFORM_ORDER.includes(value as ChannelPlatform);
}

/** 严格判断是否为微信公开文章链接（仅 https://mp.weixin.qq.com/s 或 /s/...） */
export function isWechatArticleUrl(url: string | null | undefined): boolean {
  const raw = (url || '').trim();
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:'
      && u.hostname.toLowerCase() === 'mp.weixin.qq.com'
      && (u.pathname.startsWith('/s/') || u.pathname === '/s')
    );
  } catch {
    return false;
  }
}

/** 判断是否为视频号 finderUserName（通常以 sph 开头） */
export function isChannelsFinderId(handle: string | null | undefined): boolean {
  return /^sph[A-Za-z0-9_-]{4,64}$/.test((handle || '').trim());
}

/** 根据域名识别平台类型 */
export function detectPlatformFromUrl(url: string | null | undefined): ChannelPlatform | null {
  const raw = (url || '').trim();
  if (!raw) return null;
  let host = '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    host = u.hostname.toLowerCase();
  } catch {
    return null;
  }
  const matches = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (matches('mp.weixin.qq.com')) return 'wechat_mp';
  if (matches('channels.weixin.qq.com')) return 'wechat_channels';
  if (matches('xiaohongshu.com') || matches('xhslink.com')) return 'xiaohongshu';
  if (matches('xiaoyuzhoufm.com')) return 'xiaoyuzhou';
  if (matches('bilibili.com') || matches('b23.tv')) return 'bilibili';
  if (matches('douyin.com')) return 'douyin';
  if (matches('zsxq.com')) return 'zsxq';
  return null;
}

/** 从微信混合分享文案中提取首个 URL，并将 http://mp.weixin.qq.com 自动升级为 https:// */
export function normalizePastedUrl(input: string | null | undefined): string {
  const raw = (input || '').trim();
  if (!raw) return '';
  const hit = /https?:\/\/[^\s"'<>，。；！）)】』”’]+/i.exec(raw);
  const candidate = (hit ? hit[0] : raw).trim();
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return candidate;
    if (u.protocol === 'http:' && u.hostname.toLowerCase() === 'mp.weixin.qq.com') {
      u.protocol = 'https:';
      return u.toString();
    }
    return candidate;
  } catch {
    return candidate;
  }
}

/** 去掉与平台标签重复的前缀，例如「公众号：山林笔记」→「山林笔记」、「播客 《百种蜕变》」→「百种蜕变」 */
export function cleanChannelDisplayName(platform: ChannelPlatform, name: string): string {
  const raw = name.trim();
  if (!raw) return CHANNEL_PLATFORM_META[platform].shortLabel;
  const prefixes = CHANNEL_PLATFORM_META[platform].stripPrefixes;
  const unwrapQuotes = (s: string) => {
    const t = s.trim();
    const pairs: [string, string][] = [['《', '》'], ['「', '」'], ['『', '』'], ['“', '”'], ['"', '"']];
    for (const [l, r] of pairs) {
      if (t.startsWith(l) && t.endsWith(r) && t.length > l.length + r.length) {
        return t.slice(l.length, t.length - r.length).trim() || t;
      }
    }
    return t;
  };
  for (const p of prefixes) {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const reSep = new RegExp(`^${escaped}(?:\\s*[:：·\\-—]\\s*|\\s+)(.+)$`, 'i');
    const mSep = reSep.exec(raw);
    if (mSep && mSep[1].trim()) {
      return unwrapQuotes(mSep[1]) || raw;
    }
    const reBracket = new RegExp(`^${escaped}\\s*([《「『“"].+[》」』”"])$`, 'i');
    const mBr = reBracket.exec(raw);
    if (mBr && mBr[1].trim()) {
      return unwrapQuotes(mBr[1]) || raw;
    }
  }
  return raw;
}

function cleanSingleLine(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  const s = v
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...s];
  return chars.length > max ? chars.slice(0, max).join('') : s;
}

function cleanHttpUrl(v: unknown, max: number = LIMITS_CHANNEL.url): string {
  const s = normalizePastedUrl(cleanSingleLine(v, max));
  if (!s) return '';
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(s)) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return s;
  } catch {
    return '';
  }
}

const makeChannelId = () => `ch_${Math.random().toString(36).slice(2, 10)}`;

/** 校验并清洗渠道数组：过滤空项、补默认名、剔除非 http(s) 链接、限制 8 条 */
export function sanitizeChannelList(raw: unknown): ChannelItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ChannelItem[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const o = entry as Record<string, unknown>;
    const platform: ChannelPlatform = isChannelPlatform(o.platform) ? o.platform : 'website';
    const rawName = cleanSingleLine(o.name, LIMITS_CHANNEL.name);
    const handle = cleanSingleLine(o.handle, LIMITS_CHANNEL.handle);
    const note = cleanSingleLine(o.note, LIMITS_CHANNEL.note);
    const url = cleanHttpUrl(o.url);
    const qrUrl = cleanHttpUrl(o.qrUrl, 1000);

    if (!rawName && !handle && !url && !qrUrl) continue;

    const name = rawName || handle || CHANNEL_PLATFORM_META[platform].label;
    let id = typeof o.id === 'string' && /^[\w-]{1,24}$/.test(o.id) ? o.id : makeChannelId();
    while (seenIds.has(id)) id = makeChannelId();
    seenIds.add(id);

    out.push({ id, platform, name, handle, note, url, qrUrl });
    if (out.length >= LIMITS_CHANNEL.maxItems) break;
  }

  return out;
}

/** 按出现顺序汇总去重后的平台名称（如「公众号 · 视频号 · 小红书 · 小宇宙」） */
export function summarizeChannelPlatforms(channels: ChannelItem[], maxPlatforms = 4): string {
  const seen = new Set<ChannelPlatform>();
  const labels: string[] = [];
  for (const ch of channels) {
    if (seen.has(ch.platform)) continue;
    seen.add(ch.platform);
    labels.push(CHANNEL_PLATFORM_META[ch.platform].label);
  }
  if (!labels.length) return '';
  if (labels.length > maxPlatforms) {
    return `${labels.slice(0, maxPlatforms).join(' · ')} 等`;
  }
  return labels.join(' · ');
}

/** 生成自然的右侧操作提示词（替代机械的「码 / ·」） */
export function channelActionLabel(
  ch: Pick<ChannelItem, 'platform' | 'url'>,
  hasDisplayableQr: boolean,
): string {
  if (hasDisplayableQr) {
    if (ch.platform === 'xiaoyuzhou') return '扫码收听';
    if (ch.platform === 'wechat_channels') return '扫码观看';
    if (ch.platform === 'zsxq') return '扫码加入';
    return '扫码关注';
  }
  if (isWechatArticleUrl(ch.url)) return '读代表文章 ↗';
  if (ch.url) {
    if (ch.platform === 'xiaoyuzhou') return '去收听 ↗';
    if (ch.platform === 'website') return '访问网站 ↗';
    return '去看看 ↗';
  }
  return '查看名片';
}

const ALL_PREFIXES = [
  '微信公众号', '公众号', '微信视频号', '视频号', '小红书',
  '小宇宙播客', '小宇宙', '播客', 'bilibili', 'B站', 'b站', '哔哩哔哩',
  '抖音', '知识星球', '星球', '个人网站', '独立站', '官网', '网站',
];

function normalizeWorkTitleForDedup(title: string): string {
  const raw = title.trim();
  const unwrap = (s: string) => {
    const t = s.trim();
    const pairs: [string, string][] = [['《', '》'], ['「', '」'], ['『', '』'], ['“', '”'], ['"', '"']];
    for (const [l, r] of pairs) {
      if (t.startsWith(l) && t.endsWith(r) && t.length > l.length + r.length) {
        return t.slice(l.length, t.length - r.length).trim() || t;
      }
    }
    return t;
  };
  for (const p of ALL_PREFIXES) {
    const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`^${escaped}(?:\\s*[:：·\\-—]\\s*|\\s+)(.+)$`, 'i').exec(raw)
      || new RegExp(`^${escaped}\\s*([《「『“"].+[》」』”"])$`, 'i').exec(raw);
    if (m && m[1].trim()) return unwrap(m[1]).toLowerCase();
  }
  return unwrap(raw).toLowerCase();
}

/**
 * 判断旧的「在别处」条目是否已经配置进自媒体渠道矩阵（避免同一页重复出现两次）。
 * 单篇公众号代表作文章（isWechatArticleUrl）永不去重隐藏。
 */
export function isWorkDuplicatedByChannels(
  work: { title: string; url?: string | null },
  channels: ChannelItem[],
): boolean {
  if (!channels || channels.length === 0) return false;
  if (isWechatArticleUrl(work.url)) return false;
  const workNorm = normalizeWorkTitleForDedup(work.title);
  if (!workNorm) return false;
  const workUrl = (work.url || '').trim();
  return channels.some(ch => {
    const chNorm = cleanChannelDisplayName(ch.platform, ch.name).toLowerCase();
    if (!chNorm || chNorm !== workNorm) return false;
    return !workUrl || workUrl === (ch.url || '').trim();
  });
}
