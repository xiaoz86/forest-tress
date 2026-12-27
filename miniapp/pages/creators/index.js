const {
  DEFAULT_THEME,
  FALLBACK_CREATORS,
  SHARE_IMAGE_URL,
  cleanPlaceholderText,
  openCreatorSpace,
  requestMiniapp,
} = require('../../utils/api.js');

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
  const nameLower = (card.name || '').trim().toLowerCase();
  const cityLower = (card.city || '').trim().toLowerCase();

  const collect = (allowSelfMeta) => {
    for (const raw of merged) {
      const t = cleanPlaceholderText(raw);
      if (!t) continue;
      const tLower = t.toLowerCase();
      if (!allowSelfMeta && ((nameLower && tLower === nameLower) || (cityLower && tLower === cityLower))) {
        continue;
      }
      if (!out.some(o => o === t || o.includes(t) || t.includes(o))) {
        out.push(t);
      }
      if (out.length >= 8) break;
    }
  };

  collect(false);
  if (out.length === 0) collect(true);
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
  const rawSummary = cleanPlaceholderText(card.summary);
  const summary = rawSummary || (tags.length > 0 ? `关注 ${tags.slice(0, 3).join('、')}` : '在附近森林种下一棵树');

  return {
    ...card,
    summary,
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
    visitText: '个人页 →',
  };
}

Page({
  data: {
    loading: true,
    errorNote: '',
    total: 0,
    cards: [],
    q: '',
  },

  onLoad() {
    this.fetchCreators();
  },

  onPullDownRefresh() {
    this.fetchCreators().finally(() => wx.stopPullDownRefresh());
  },

  filterFallback() {
    const q = (this.data.q || '').trim().toLowerCase();
    const filtered = FALLBACK_CREATORS.filter((c) => {
      if (!q) return true;
      const hay = [c.name, c.city, c.summary, ...(c.topics || []), ...(c.keywords || [])]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
    return filtered.map(decorateCreatorCard);
  },

  async fetchCreators() {
    try {
      const res = await requestMiniapp('/api/miniapp/creators', {
        q: this.data.q,
      });
      const d = res.data || {};
      const rawCards = d.cards || [];
      const cards = rawCards.map(decorateCreatorCard);
      this.setData({
        loading: false,
        errorNote: '',
        total: d.total || cards.length || 0,
        cards,
      });
    } catch {
      const fallbackFiltered = this.filterFallback();
      this.setData({
        loading: false,
        errorNote: '',
        total: FALLBACK_CREATORS.length,
        cards: fallbackFiltered,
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
    this.setData({ q: '' }, () => this.fetchCreators());
  },

  onOpenSpace(e) {
    const { id, slug } = e.currentTarget.dataset;
    openCreatorSpace(this.data.cards.find(card => card.id === id) || { id, slug });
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

  onShareAppMessage() {
    return {
      title: `附近森林 · 创造者森林（已有 ${this.data.total || ''} 位创造者）`,
      path: '/pages/creators/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 每一棵树，都是一位正在创造的人',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
