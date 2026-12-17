const config = require('../config.js');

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
    desc: '从正念声音、身心放松与自我关怀开始，把注意力重新带回此刻。',
    cta: '进入「林间探索」',
    target: '/pages/meditations/index',
    isTab: true,
  },
  {
    id: 'phil-coach',
    title: '向内对话',
    desc: '一个会记得你的虚拟陪伴教练 phil-coach，支持你整理感受、看见选择，并找到下一步。',
    cta: '开始一次对话',
    target: '/pages/phil-coach/index',
    isTab: true,
  },
  {
    id: 'creators',
    title: '创造者平台',
    desc: '每位创造者都有一页自己的网站：TA 是谁、正在做什么、可以和你一起做点什么。',
    cta: '走进创造者平台',
    target: '/pages/creators/index',
    isTab: true,
  },
  {
    id: 'square',
    title: '社区广场',
    desc: '成员发起的活动，和每个人的 Aha Moment：报名一场，或者把你的也放进来。',
    cta: '去社区广场看看',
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
    creatorCount: 0,
    eventCount: 0,
    shareCount: 1,
    meditationCount: 0,
  },
  paths: HOME_ENTRANCES,
  featuredCreators: [],
  featuredShare: {
    id: 'founder-hope',
    title: '积极希望',
    kicker: '四位创始人团队的首次分享',
    badgeLabel: '四位创始人团队 · 首次分享',
    question: '最近，还有什么让你愿意再往前一点？',
    summary: '四个人围坐下来，从一个很小的问题开始。有人说，有人听，有人把刚刚亮起来的地方轻轻还给对方。',
    note: '被听见的不是概念，而是一个人正在发生的东西。',
    tags: ['希望', '聆听', '回应'],
    webUrl: `${config.siteUrl}/shares`,
  },
  upcomingEvents: [],
};

const FALLBACK_SQUARE = {
  siteUrl: config.siteUrl,
  square: {
    events: [],
    shareMeta: {
      eyebrow: 'Aha Moment',
      title: '积极希望，从一次围坐开始',
      intro: '四位创始人围坐下来，从一个很小的问题开始：最近还有什么，让你愿意再往前一点？',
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
          '这个时代，AI 正在快速改变世界。但越是在这样的时代，我越想回到一个更根本的问题：什么才是不会被替代的？',
        ],
      },
      {
        heading: '重新创造桌子',
        paragraphs: [
          '书店、社区空间、沙龙、一次认真组织的对话——它们都像一张张小桌子。我们想在一个越来越难对话的时代，重新创造一些桌子，让人们重新相遇、交谈、彼此支持。',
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
      { step: '3', title: '真实相遇', description: '线上被看见，线下小桌子与活动让信任真正落入现实。' },
    ],
  },
};

function buildQueryString(query) {
  if (!query || typeof query !== 'object') return '';
  const parts = [];
  for (const [k, v] of Object.entries(query)) {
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

function requestViaHttp({ baseUrl, method = 'GET', path, query, body, token, timeout = 12000 }) {
  const qs = method === 'GET' ? buildQueryString(query) : '';
  const url = `${baseUrl.replace(/\/+$/, '')}${path}${qs}`;
  const header = { Accept: 'application/json' };
  if (method === 'POST') {
    header['Content-Type'] = 'application/json';
  }
  if (token) header.Authorization = `Bearer ${token}`;

  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method,
      data: method === 'POST' ? (body || {}) : undefined,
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

function requestViaCloud({ method = 'GET', path, query, body, token, timeoutMs = 15000 }) {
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
        body: body || undefined,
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
 * 统一只读数据请求入口：
 * - 线上默认经微信云开发 forestProxy 代理（无需域名前端 ICP 备案）
 * - 本地开发未开云开发时，自动回退本地开发服务或直连域名
 */
async function requestMiniapp(path, query) {
  const token = wx.getStorageSync('nf_token') || '';
  if (config.mode === 'direct') {
    const base = getEnvVersion() === 'develop' ? config.localApiBaseUrl : config.apiBaseUrl;
    return requestViaHttp({ baseUrl: base, method: 'GET', path, query, token });
  }

  try {
    return await requestViaCloud({ method: 'GET', path, query, token, timeoutMs: 15000 });
  } catch (cloudErr) {
    if (getEnvVersion() === 'develop') {
      try {
        return await requestViaHttp({ baseUrl: config.localApiBaseUrl, method: 'GET', path, query, token });
      } catch {
        try {
          return await requestViaHttp({ baseUrl: config.apiBaseUrl, method: 'GET', path, query, token });
        } catch {
          throw cloudErr;
        }
      }
    }
    throw cloudErr;
  }
}

/**
 * 向内对话（phil-coach）实时对话接口：
 * 经由已配置 60 秒超时的云函数 forestProxy 转发至线上 POST /api/phil-coach。
 */
async function postPhilCoach({ pathId, messages }) {
  const token = wx.getStorageSync('nf_token') || '';
  const body = {
    pathId: pathId || 'open',
    messages: Array.isArray(messages) ? messages : [],
  };

  if (config.mode === 'direct') {
    const base = getEnvVersion() === 'develop' ? config.localApiBaseUrl : config.apiBaseUrl;
    return requestViaHttp({
      baseUrl: base,
      method: 'POST',
      path: '/api/phil-coach',
      body,
      token,
      timeout: 55000,
    });
  }

  try {
    return await requestViaCloud({
      method: 'POST',
      path: '/api/phil-coach',
      body,
      token,
      timeoutMs: 58000,
    });
  } catch (cloudErr) {
    // 业务闸门或免费体验云函数 3 秒超时：立即抛出由页面直接呈现温柔的浏览器打开引导，不做无效等待
    const apiErr = (cloudErr && (cloudErr.apiError || cloudErr.message)) || '';
    if (
      apiErr === 'cloud-timeout' ||
      apiErr === 'timeout' ||
      (cloudErr && cloudErr.status && cloudErr.status < 500 && cloudErr.status !== 404)
    ) {
      throw cloudErr;
    }
    if (getEnvVersion() === 'develop') {
      try {
        return await requestViaHttp({
          baseUrl: config.localApiBaseUrl,
          method: 'POST',
          path: '/api/phil-coach',
          body,
          token,
          timeout: 55000,
        });
      } catch {
        try {
          return await requestViaHttp({
            baseUrl: config.apiBaseUrl,
            method: 'POST',
            path: '/api/phil-coach',
            body,
            token,
            timeout: 55000,
          });
        } catch {
          throw cloudErr;
        }
      }
    }
    throw cloudErr;
  }
}

/**
 * AI 森林园丁「小芽」问答接口：
 * 经由云函数 forestProxy 转发至线上 POST /api/xiaoya/chat（云函数合并 NDJSON 流为标准 JSON）。
 */
async function postXiaoyaChat({ pathname, messages }) {
  const token = wx.getStorageSync('nf_token') || '';
  const body = {
    locale: 'zh',
    pageContext: {
      pathname: pathname || '/',
      locale: 'zh',
    },
    messages: Array.isArray(messages) ? messages : [],
  };

  if (config.mode === 'direct') {
    const base = getEnvVersion() === 'develop' ? config.localApiBaseUrl : config.apiBaseUrl;
    return requestViaHttp({
      baseUrl: base,
      method: 'POST',
      path: '/api/xiaoya/chat',
      body,
      token,
      timeout: 55000,
    });
  }

  try {
    return await requestViaCloud({
      method: 'POST',
      path: '/api/xiaoya/chat',
      body,
      token,
      timeoutMs: 58000,
    });
  } catch (cloudErr) {
    const apiErr = (cloudErr && (cloudErr.apiError || cloudErr.message)) || '';
    if (
      apiErr === 'cloud-timeout' ||
      apiErr === 'timeout' ||
      (cloudErr && cloudErr.status && cloudErr.status < 500 && cloudErr.status !== 404)
    ) {
      throw cloudErr;
    }
    throw cloudErr;
  }
}

function copyLinkWithToast(url, label) {
  const target = url || config.siteUrl;
  wx.setClipboardData({
    data: target,
    success() {
      wx.showModal({
        title: label || '链接已复制',
        content: `已将 ${target} 复制到剪贴板，打开手机浏览器粘贴即可前往完整版继续操作。`,
        showCancel: false,
        confirmText: '知道了',
      });
    },
  });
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
  DEFAULT_THEME,
  HOME_ENTRANCES,
  FALLBACK_HOME,
  FALLBACK_SQUARE,
  requestMiniapp,
  postPhilCoach,
  postXiaoyaChat,
  copyLinkWithToast,
  formatDateTime,
  themeVarsStyle,
};
