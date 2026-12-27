const config = require('../config.js');
const {
  FALLBACK_CREATORS,
  FALLBACK_LAUNCH,
  FALLBACK_MEDITATIONS,
  FALLBACK_SKY,
  FALLBACK_SPACE_MAP,
} = require('./fallbackData.js');

const DEFAULT_THEME = {
  bg: '#f5f1e8',
  surface: '#fbf9f4',
  ink: '#1e3528',
  inkSoft: '#46574b',
  muted: '#8a917f',
  meta: '#646b5b',
  accent: '#2f513d',
  accentInk: '#f5f1e8',
  accentText: '#2f513d',
  accentSoft: '#e4eadb',
  line: '#e1dccd',
  cover: 'dark',
  sheet: '#1e3528',
  sheetInk: '#f5f1e8',
  sheetSoft: '#c9d2c4',
  coverBase: '#2a4435',
  band: '#2f513d',
  bandInk: '#f5f1e8',
  back: '#1e3528',
  backInk: '#f5f1e8',
  numerals: 'latin',
  edge: 'feather',
  coverAlign: 'left',
};

const HOME_ENTRANCES = [
  {
    id: 'meditations',
    title: '林间探索',
    icon: 'meditations',
    desc: '听一段自然声，用呼吸节奏让自己慢下来。',
    target: '/pages/meditations/index',
    isTab: true,
  },
  {
    id: 'phil-coach',
    title: '向内对话',
    icon: 'coach',
    desc: '顺着教练启发提问，在本机私密记录此刻感受。',
    target: '/pages/phil-coach/index',
    isTab: true,
  },
  {
    id: 'creators',
    title: '创造者森林',
    icon: 'creators',
    desc: '了解专注于身心成长、正念练习与生命探索的创造者资料与支持介绍。',
    target: '/pages/creators/index',
    isTab: true,
  },
  {
    id: 'square',
    title: '森林纪事',
    icon: 'about',
    desc: '浏览近期活动与主创团队共创纪实。',
    target: '/pages/about/index?section=square',
    isTab: true,
  },
];

const FALLBACK_HOME = {
  brand: {
    name: '附近森林',
    englishName: 'Nearby Forest',
    slogan: '连接万千有温度的超级创造者',
    subtitle: '我们既发现自己的无限可能，也被看见；在相遇中共同创造与成长。',
    siteUrl: config.siteUrl,
    displayDomain: config.siteUrl.replace(/^https?:\/\//, ''),
    creatorCount: FALLBACK_CREATORS.length,
    eventCount: 0,
    shareCount: 1,
    meditationCount: FALLBACK_MEDITATIONS.tracks.length,
  },
  paths: HOME_ENTRANCES,
  featuredCreators: FALLBACK_CREATORS,
  relationGraph: {
    center: FALLBACK_CREATORS[1],
    neighbors: FALLBACK_CREATORS.filter((_, idx) => idx !== 1).map((c, idx) => ({
      ...c,
      strength: idx < 2 ? 'strong' : idx < 4 ? 'medium' : 'light',
    })),
  },
  featuredShare: {
    id: 'founder-hope',
    title: '积极希望',
    kicker: '四位主创团队的首次对谈纪实',
    badgeLabel: '主创团队 · 首次对谈纪实',
    question: '最近，还有什么让你愿意再往前一点？',
    summary: '四个人围坐下来，从一个很小的问题开始。有人说，有人听，有人把刚刚亮起来的地方轻轻还给对方。',
    note: '被听见的不是概念，而是一个人正在发生的东西。',
    tags: ['希望', '聆听', '回应'],
    webUrl: '',
  },
  upcomingEvents: [],
};

const FALLBACK_SQUARE = {
  siteUrl: config.siteUrl,
  square: {
    events: [],
    shareMeta: {
      eyebrow: '共创纪实',
      title: '积极希望，从一次围坐开始',
      intro: '四位主创团队围坐下来，从一个很小的问题开始：最近还有什么，让你愿意再往前一点？',
      noteTitle: '那个问题被放在中间',
      noteParagraphs: [
        '“最近，有没有什么让你觉得还有一点希望？”',
        '回应没有急着变成建议。它只是把对方身上已经亮起来的地方，轻轻还给他。',
      ],
    },
    shares: [FALLBACK_HOME.featuredShare],
  },
  about: {
    title: '为什么要种这片森林',
    originSections: [
      {
        heading: '引言',
        paragraphs: [
          '这个时代，技术正在快速改变世界。但越是在这样的时代，我越想回到一个更根本的问题：什么才是不会被替代的？',
        ],
      },
      {
        heading: '重新创造桌子',
        paragraphs: [
          '书店、公共空间、沙龙、一次认真组织的对话——它们都像一张张小桌子。我们想在一个越来越难对话的时代，重新创造一些桌子，让人们重新相遇、交谈、彼此支持。',
        ],
      },
    ],
    philosophyTitle: '在技术加速的时代，回到人，回到爱',
    philosophyDescription: '创造价值的背后，都是爱的一种表达。',
    philosophyItems: [
      { title: '爱的基础设施', description: '把爱、善意、支持、共创做成可以被承载、被组织、被传递的生态系统。' },
      { title: '消失的附近', description: '重新种下关系的土壤，让人与人之间长出理解、熟悉、信任与支持。' },
      { title: '森林生态', description: '每棵树独立生长，但地下根系彼此连接，养分在流动。' },
    ],
    howItWorksTitle: '从个体到节点，从节点到森林',
    howItWorksSteps: [
      { step: '1', title: '放下自己的线索', description: '写下正在做的事、关心的议题与愿意提供的支持。' },
      { step: '2', title: '看见共振的人', description: '把可能同频与相互支持的人带到彼此眼前，把决定留给人。' },
      { step: '3', title: '真实相遇', description: '从理解到走近，线上了解彼此，线下小桌子对话让信任落入现实。' },
    ],
  },
};

const STORAGE_CACHE_PREFIX = 'nf_cache_v106:';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SHARE_IMAGE_URL = '/assets/share-cover.png';

function cleanPlaceholderText(val) {
  if (typeof val !== 'string') return '';
  const s = val.trim();
  if (!s) return '';
  if (/^(none|null|undefined|n\/a|na|nil|无|暂无|没有|空|-+|\.+)$/i.test(s)) return '';
  return s;
}

function buildQueryString(query) {
  if (!query || typeof query !== 'object') return '';
  const parts = [];
  const keys = Object.keys(query).sort();
  for (const k of keys) {
    const v = query[k];
    if (v !== undefined && v !== null && String(v) !== '') {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

function getEnvVersion() {
  try {
    if (typeof wx.getAccountInfoSync === 'function') {
      const info = wx.getAccountInfoSync();
      return (info && info.miniProgram && info.miniProgram.envVersion) || 'release';
    }
  } catch {
    // 忽略
  }
  return 'develop';
}

function shouldPersistCache(path, query) {
  if (!path || !path.startsWith('/api/miniapp/')) return false;
  if (query && query.track) return false;
  return true;
}

function readPersistentCache(cacheKey) {
  try {
    const entry = wx.getStorageSync(`${STORAGE_CACHE_PREFIX}${cacheKey}`);
    if (entry && typeof entry === 'object' && entry.data && Number(entry.savedAt) > 0) {
      if (Date.now() - Number(entry.savedAt) < CACHE_TTL_MS) {
        return entry.data;
      }
    }
  } catch {
    // 忽略本地缓存读取异常
  }
  return null;
}

function writePersistentCache(cacheKey, data) {
  if (!data) return;
  try {
    wx.setStorageSync(`${STORAGE_CACHE_PREFIX}${cacheKey}`, {
      savedAt: Date.now(),
      data,
    });
  } catch {
    // 忽略本地缓存写入异常
  }
}

function requestViaHttp({ baseUrl, method = 'GET', path, query, token, timeout = 5000 }) {
  const qs = method === 'GET' ? buildQueryString(query) : '';
  const url = `${baseUrl.replace(/\/+$/, '')}${path}${qs}`;
  const header = { Accept: 'application/json' };
  if (token) header.Authorization = `Bearer ${token}`;

  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method,
      header,
      timeout,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ ok: true, status: res.statusCode, data: res.data });
        } else {
          const data = res.data;
          reject(Object.assign(new Error((data && data.error) || 'http-error'), {
            status: res.statusCode,
            apiError: (data && data.error) || '',
            data,
          }));
        }
      },
      fail(err) {
        reject(err || new Error('network-fail'));
      },
    });
  });
}

function requestViaCloud({ method = 'GET', path, query, token, timeoutMs = 8000 }) {
  return new Promise((resolve, reject) => {
    if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
      reject(new Error('cloud-not-initialized'));
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(Object.assign(new Error('cloud-timeout'), { status: 504, apiError: 'timeout' }));
    }, timeoutMs);

    wx.cloud.callFunction({
      name: config.cloudFunctionName || 'forestProxy',
      data: {
        method,
        path,
        query: query || {},
        token: token || '',
      },
      success(res) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const payload = res && res.result;
        if (payload && payload.ok) {
          resolve({ ok: true, status: payload.status || 200, data: payload.data });
        } else {
          const data = payload && payload.data;
          const apiError = (data && data.error) || (payload && payload.error) || 'cloud-error';
          reject(Object.assign(new Error(apiError), {
            status: (payload && payload.status) || 502,
            apiError,
            data,
          }));
        }
      },
      fail(err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const msg = String((err && (err.errMsg || err.message)) || '');
        const isTimeout = /TIME_LIMIT_EXCEEDED|-504003|504003|timed?\s*out|timeout/i.test(msg);
        if (isTimeout) {
          reject(Object.assign(new Error('cloud-timeout'), {
            status: 504,
            apiError: 'cloud-timeout',
            rawErr: err,
          }));
          return;
        }
        reject(err || new Error('cloud-call-failed'));
      },
    });
  });
}

/**
 * 统一只读数据请求入口（带本机 24 小时持久缓存兜底，确保真机弱网下零白屏）
 */
async function requestMiniapp(path, query) {
  const token = wx.getStorageSync('nf_token') || '';
  const qs = buildQueryString(query);
  const cacheKey = `${path}${qs}`;
  const persistable = !token && shouldPersistCache(path, query);

  const finalize = (res) => {
    if (persistable && res && res.ok && res.data) {
      writePersistentCache(cacheKey, res.data);
    }
    return res;
  };

  const unavailableSpace = err => path.startsWith('/api/miniapp/space/') && [401, 403, 404].includes(err.status);
  const fallbackFromCache = (err) => {
    if (unavailableSpace(err)) throw err;
    if (persistable) {
      const cached = readPersistentCache(cacheKey);
      if (cached) {
        return { ok: true, status: 200, fromCache: true, data: cached };
      }
    }
    throw err;
  };

  if (config.mode === 'direct') {
    try {
      const base = getEnvVersion() === 'develop' ? config.localApiBaseUrl : config.apiBaseUrl;
      return finalize(await requestViaHttp({ baseUrl: base, method: 'GET', path, query, token }));
    } catch (err) {
      return fallbackFromCache(err);
    }
  }

  try {
    return finalize(await requestViaCloud({ method: 'GET', path, query, token, timeoutMs: 8000 }));
  } catch (cloudErr) {
    const isCloudTimeout = cloudErr
      && (cloudErr.apiError === 'cloud-timeout' || cloudErr.apiError === 'timeout' || cloudErr.status === 504);
    if (isCloudTimeout) {
      try {
        return finalize(await requestViaCloud({ method: 'GET', path, query, token, timeoutMs: 8000 }));
      } catch (retryErr) {
        cloudErr = retryErr;
      }
    }
    if (getEnvVersion() === 'develop' && !unavailableSpace(cloudErr)) {
      try {
        return finalize(await requestViaHttp({ baseUrl: config.localApiBaseUrl, method: 'GET', path, query, token }));
      } catch {
        try {
          return finalize(await requestViaHttp({ baseUrl: config.apiBaseUrl, method: 'GET', path, query, token }));
        } catch (err) {
          return fallbackFromCache(unavailableSpace(err) ? err : cloudErr);
        }
      }
    }
    return fallbackFromCache(cloudErr);
  }
}

function openCreatorSpace({ id, slug, name, city, avatarUrl, focus, theme, anchor }) {
  const parts = [];
  if (id) parts.push(`id=${encodeURIComponent(id)}`);
  if (slug) parts.push(`slug=${encodeURIComponent(slug)}`);
  if (anchor) parts.push(`anchor=${encodeURIComponent(anchor)}`);
  const qs = parts.join('&');
  wx.navigateTo({
    url: `/pages/space/index?${qs}`,
    success({ eventChannel }) {
      if (!eventChannel || !name || (!avatarUrl && FALLBACK_SPACE_MAP[id])) return;
      eventChannel.emit('creatorCover', {
        cover: { name, city: city || '', avatarUrl: avatarUrl || null, focus: focus || null },
        theme: theme || DEFAULT_THEME,
      });
    },
  });
}

function openExternalWeb({ url, title, subtitle, copyText, displayUrl, modalTitle } = {}) {
  const target = url || config.siteUrl;
  const clipData = copyText || target;
  const resolvedTitle = modalTitle || (copyText ? '已复制手记与网页地址' : '已复制网页地址');
  const shownUrl = displayUrl || target;
  wx.setClipboardData({
    data: clipData,
    success() {
      wx.showModal({
        title: resolvedTitle,
        content: `${title || '附近森林网页完整版'}\n${shownUrl}\n\n${subtitle || '微信内暂不支持直接拉起外部浏览器，请切到手机浏览器（如 Safari）地址栏粘贴即可打开。'}`,
        showCancel: false,
        confirmText: '好，去打开',
      });
    },
  });
}

function formatDateOnly(iso) {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const OFFSET = 8 * 3600 * 1000;
  const d = new Date(ms + OFFSET);
  const nowYear = new Date(Date.now() + OFFSET).getUTCFullYear();
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${y !== nowYear ? `${y}年` : ''}${m}月${day}日`;
}

function resolveEventAnchor(ev) {
  if (!ev) return '';
  if (typeof ev.anchorId === 'string' && ev.anchorId.trim()) return ev.anchorId.trim();
  if (ev.kind === 'activity' && typeof ev.id === 'string' && ev.id.startsWith('act_')) {
    const workId = ev.id.replace(/^act_[^_]+_/, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    return workId ? `act-${workId}` : '';
  }
  return '';
}

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}月${day}日 ${hh}:${mm}`;
}

function shortHash(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

async function fetchShareAvatarPath(avatarUrl) {
  if (!avatarUrl || typeof avatarUrl !== 'string') return '';
  const cleanUrl = avatarUrl.trim();
  if (!cleanUrl) return '';
  const userDir = wx.env && wx.env.USER_DATA_PATH;
  const fs = wx.getFileSystemManager && wx.getFileSystemManager();
  if (!userDir || !fs) return '';

  const hash = shortHash(cleanUrl);
  for (const ext of ['jpg', 'png']) {
    const cachedPath = `${userDir}/nf_av1_${hash}.${ext}`;
    try {
      const stat = fs.statSync(cachedPath);
      if (stat && stat.size > 200) return cachedPath;
    } catch {
      // 未命中本机缓存
    }
  }

  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') return '';
  try {
    const payload = await new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(null);
      }, 6500);
      wx.cloud.callFunction({
        name: config.cloudFunctionName || 'forestProxy',
        data: { action: 'avatar', avatarUrl: cleanUrl },
        success(res) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(res && res.result ? res.result : null);
        },
        fail() {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(null);
        },
      });
    });

    if (!payload || !payload.ok || !payload.data || !payload.data.base64) {
      return '';
    }

    try {
      const entries = (fs.readdirSync(userDir) || []).filter(name => /^nf_av1_/.test(name));
      if (entries.length >= 24) {
        const overflow = entries.slice(0, entries.length - 20);
        for (const name of overflow) {
          try { fs.unlinkSync(`${userDir}/${name}`); } catch {}
        }
      }
    } catch {
      // 忽略目录清理异常
    }

    const ext = payload.data.ext === 'png' ? 'png' : 'jpg';
    const targetPath = `${userDir}/nf_av1_${hash}.${ext}`;
    fs.writeFileSync(targetPath, payload.data.base64, 'base64');
    return targetPath;
  } catch {
    return '';
  }
}

function themeVarsStyle(theme) {
  const t = theme || DEFAULT_THEME;
  return [
    `--bg:${t.bg}`,
    `--surface:${t.surface}`,
    `--ink:${t.ink}`,
    `--ink-soft:${t.inkSoft}`,
    `--muted:${t.muted}`,
    `--meta:${t.meta}`,
    `--accent:${t.accent}`,
    `--accent-ink:${t.accentInk}`,
    `--accent-text:${t.accentText}`,
    `--accent-soft:${t.accentSoft}`,
    `--line:${t.line}`,
    `--sheet:${t.sheet}`,
    `--sheet-ink:${t.sheetInk}`,
    `--sheet-soft:${t.sheetSoft}`,
    `--cover-base:${t.coverBase}`,
    `--band:${t.band}`,
    `--band-ink:${t.bandInk}`,
    `--back:${t.back}`,
    `--back-ink:${t.backInk}`,
  ].join(';');
}

module.exports = {
  config,
  SHARE_IMAGE_URL,
  DEFAULT_THEME,
  HOME_ENTRANCES,
  FALLBACK_HOME,
  FALLBACK_SQUARE,
  FALLBACK_MEDITATIONS,
  FALLBACK_CREATORS,
  FALLBACK_SPACE_MAP,
  FALLBACK_SKY,
  FALLBACK_LAUNCH,
  cleanPlaceholderText,
  fetchShareAvatarPath,
  openCreatorSpace,
  openExternalWeb,
  requestMiniapp,
  formatDateTime,
  formatDateOnly,
  resolveEventAnchor,
  themeVarsStyle,
};
