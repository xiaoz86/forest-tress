const { DEFAULT_THEME, config, copyLinkWithToast, requestMiniapp } = require('../../utils/api.js');

const CANVAS_W = 360;
const CANVAS_H = 340;
const CX = CANVAS_W / 2;
const CY = CANVAS_H / 2;
const CENTER_R = 54;
const CHIP_FONT = 11.5;
const CHIP_PAD_X = 9.5;
const CHIP_HALF_H = 11;

function hashIdx(key, mod) {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return h % mod;
}

function chipHalfWidth(text) {
  let w = 0;
  for (const ch of text) {
    if (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch)) {
      w += CHIP_FONT;
    } else if (/[A-Z]/.test(ch)) {
      w += CHIP_FONT * 0.68;
    } else if (/\s/.test(ch)) {
      w += CHIP_FONT * 0.3;
    } else {
      w += CHIP_FONT * 0.58;
    }
  }
  return w / 2 + CHIP_PAD_X + 1;
}

function boxesOverlap(a, b, gap = 5) {
  return Math.abs(a.x - b.x) < a.hw + b.hw + gap && Math.abs(a.y - b.y) < a.hh + b.hh + gap;
}

function frameDimensions(edge) {
  const d = CENTER_R * 2;
  switch (edge) {
    case 'arch':
      return { w: d * 0.86, h: d * 1.08, ring: false, frameClass: 'frame-arch' };
    case 'print':
      return { w: d * 0.92, h: d * 0.92, ring: false, frameClass: 'frame-print' };
    case 'rule':
      return { w: d * 0.90, h: d * 0.90, ring: false, frameClass: 'frame-rule' };
    case 'fog':
      return { w: d, h: d, ring: false, frameClass: 'frame-fog' };
    default:
      return { w: d, h: d, ring: true, frameClass: 'frame-feather' };
  }
}

function layoutOrbit(tags, frame) {
  if (!tags || tags.length === 0) return [];
  const n = tags.length;
  const clear = Math.max(frame.w, frame.h) / 2 + 16;
  const placed = [];

  for (let i = 0; i < n; i++) {
    const raw = tags[i];
    const baseAngle = (i / n) * Math.PI * 2 - Math.PI / 2;
    const jitter = ((hashIdx(raw, 1000) / 1000) - 0.5) * 0.18;
    const preferred = i % 2 === 0 ? 122 : 96;
    const chars = Array.from(raw);
    let done = false;

    for (let len = chars.length; len >= Math.min(4, chars.length) && !done; len--) {
      const kw = len === chars.length ? raw : `${chars.slice(0, len - 1).join('')}…`;
      const hw = chipHalfWidth(kw);

      for (const dA of [0, 0.14, -0.14, 0.28, -0.28]) {
        const a = baseAngle + jitter + dA;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const rMin = clear + hw * Math.abs(c) + CHIP_HALF_H * Math.abs(sn);
        const rMaxX = Math.abs(c) > 1e-3 ? (CX - hw - 4) / Math.abs(c) : Infinity;
        const rMaxY = Math.abs(sn) > 1e-3 ? (CY - CHIP_HALF_H - 4) / Math.abs(sn) : Infinity;
        const rMax = Math.min(rMaxX, rMaxY);

        for (let r = Math.max(preferred, rMin); r <= rMax; r += 6) {
          const box = { x: CX + c * r, y: CY + sn * r, hw, hh: CHIP_HALF_H };
          if (placed.some(p => boxesOverlap(p, box))) continue;
          placed.push({
            ...box,
            kw,
            leftPct: `${((box.x / CANVAS_W) * 100).toFixed(2)}%`,
            topPct: `${((box.y / CANVAS_H) * 100).toFixed(2)}%`,
            isSoft: placed.length % 2 === 0,
          });
          done = true;
          break;
        }
        if (done) break;
      }
    }
  }
  return placed;
}

function buildFallbackTags(card) {
  const out = [];
  const merged = [].concat(card.orbitTags || [], card.keywords || [], card.topics || []);
  for (const raw of merged) {
    const t = typeof raw === 'string' ? raw.trim() : '';
    if (!t) continue;
    if (!out.some(o => o === t || o.includes(t) || t.includes(o))) {
      out.push(t);
    }
    if (out.length >= 8) break;
  }
  return out;
}

function decorateCreatorCard(card) {
  const tk = { ...DEFAULT_THEME, ...(card.theme || {}) };
  const dark = tk.cover === 'dark';
  const centered = tk.coverAlign === 'center';
  const frame = frameDimensions(tk.edge);
  const tags = buildFallbackTags(card);
  const orbitNodes = layoutOrbit(tags, frame);
  const ringColor = dark ? tk.sheet : tk.accent;

  return {
    ...card,
    theme: tk,
    frameClass: frame.frameClass,
    hasRing: frame.ring,
    frameWPercent: `${((frame.w / CANVAS_W) * 100).toFixed(2)}%`,
    frameHPercent: `${((frame.h / CANVAS_H) * 100).toFixed(2)}%`,
    ringColor,
    orbitNodes,
    centered,
    sheetBg: tk.sheet,
    sheetInk: tk.sheetInk,
    sheetSoft: dark ? tk.sheetSoft : tk.inkSoft,
    sheetLink: dark ? tk.sheetInk : tk.accentText,
    sheetBorder: dark ? 'none' : `1rpx solid ${tk.line}`,
    visitText: card.spacePublished ? '去看 TA 的空间 →' : '走近看看 →',
  };
}

Page({
  data: {
    loading: true,
    errorNote: '',
    total: 0,
    cards: [],
    topics: [],
    q: '',
    activeTopic: '',
  },

  onLoad() {
    this.fetchCreators();
  },

  onPullDownRefresh() {
    this.fetchCreators().finally(() => wx.stopPullDownRefresh());
  },

  async fetchCreators() {
    this.setData({ loading: true, errorNote: '' });
    try {
      const res = await requestMiniapp('/api/miniapp/creators', {
        q: this.data.q,
        topic: this.data.activeTopic,
      });
      const d = res.data || {};
      const cards = (d.cards || []).map(decorateCreatorCard);
      this.setData({
        loading: false,
        total: d.total || cards.length || 0,
        cards,
        topics: d.topics || [],
      });
    } catch {
      this.setData({
        loading: false,
        errorNote: '暂未获取到创造者列表，请确认云函数 forestProxy 已上传或下拉重试。',
      });
    }
  },

  onSearchInput(e) {
    this.setData({ q: e.detail.value || '' });
  },

  onSearchSubmit() {
    this.fetchCreators();
  },

  onClearSearch() {
    this.setData({ q: '', activeTopic: '' }, () => this.fetchCreators());
  },

  onSelectTopic(e) {
    const topic = e.currentTarget.dataset.topic || '';
    const next = this.data.activeTopic === topic ? '' : topic;
    this.setData({ activeTopic: next }, () => this.fetchCreators());
  },

  onOpenSpace(e) {
    const { id, slug } = e.currentTarget.dataset;
    const param = slug ? `slug=${encodeURIComponent(slug)}` : `id=${encodeURIComponent(id)}`;
    wx.navigateTo({ url: `/pages/space/index?${param}` });
  },

  onOpenSky() {
    wx.navigateTo({ url: '/pages/sky/index' });
  },

  onOpenLaunch() {
    wx.navigateTo({ url: '/pages/launch/index' });
  },

  onOpenXiaoya() {
    wx.navigateTo({ url: '/pages/xiaoya/index?from=%2Fcreators' });
  },

  onCopyJoinLink() {
    copyLinkWithToast(`${config.siteUrl}/#join`, '已复制加入森林链接');
  },

  onShareAppMessage() {
    return {
      title: `附近森林创造者平台 · 已有 ${this.data.total || ''} 位创造者种下树`,
      path: '/pages/creators/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 每一棵树，都是一位正在创造的人',
    };
  },
});
