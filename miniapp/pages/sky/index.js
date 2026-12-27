const { FALLBACK_SKY, SHARE_IMAGE_URL, cleanPlaceholderText, openCreatorSpace, requestMiniapp } = require('../../utils/api.js');

function decorateStars(stars, highlightSet, query, selectedId) {
  const q = (query || '').trim().toLowerCase();
  const hasHighlight = highlightSet && highlightSet.size > 0;

  return (stars || []).map((s, idx) => {
    const cleanDoing = cleanPlaceholderText(s.doing);
    const xNum = Number.isFinite(s.x) ? Math.max(8, Math.min(92, s.x)) : 50;
    const yNum = Number.isFinite(s.y) ? Math.max(0.08, Math.min(0.90, s.y)) : 0.5;
    const hay = [s.name, s.city, cleanDoing, ...(s.topics || []), ...(s.keywords || [])].join(' ').toLowerCase();
    const matchedQuery = !q || hay.includes(q);
    const inLens = !hasHighlight || highlightSet.has(s.id);
    const lit = matchedQuery && inLens;
    const isSelected = selectedId === s.id;
    const size = isSelected ? 22 : s.recent ? 16 : (idx % 3 === 0 ? 14 : 11);

    return {
      ...s,
      doing: cleanDoing,
      xPct: `${xNum.toFixed(1)}%`,
      yPct: `${(yNum * 100).toFixed(1)}%`,
      starSize: `${size}rpx`,
      lit,
      isSelected,
      topicsLine: (s.topics || []).join(' · '),
      keywordsLine: (s.keywords || []).join(' · '),
    };
  });
}

function hydrateSkyData(d) {
  const rawStars = d.stars || [];
  const constellations = (d.constellations || []).map(c => ({
    ...c,
    memberCount: (c.memberIds || []).length,
  }));
  const shared = (d.nearbyMeta && d.nearbyMeta.sharedTopics) || [];
  const nearbyTopicsText = shared.length
    ? `今夜这几颗星靠得最近，共同关注着「${shared.join(' · ')}」。`
    : '今夜这几颗星靠得最近，走在相近的方向上。';

  return {
    total: d.total || rawStars.length || 0,
    rawStars,
    constellations,
    nearbyIds: d.nearbyIds || [],
    nearbyTopicsText,
    risingIds: d.risingIds || [],
    slugMap: d.slugMap || {},
  };
}

const INITIAL_SKY = hydrateSkyData(FALLBACK_SKY);

Page({
  data: {
    loading: false,
    errorNote: '',
    ...INITIAL_SKY,
    stars: decorateStars(INITIAL_SKY.rawStars, null, '', ''),

    lens: 'all',
    activeConstellationId: '',
    query: '',
    selectedStar: null,
    selectedSlug: '',
    highlightedStars: [],
  },

  onLoad() {
    this.recomputeView();
    this.loadSky();
  },

  onPullDownRefresh() {
    this.loadSky().finally(() => wx.stopPullDownRefresh());
  },

  async loadSky() {
    try {
      const res = await requestMiniapp('/api/miniapp/sky');
      const d = res.data || {};
      if (!d.stars || !d.stars.length) return;
      const hydrated = hydrateSkyData(d);
      this.setData({
        loading: false,
        errorNote: '',
        ...hydrated,
      }, () => this.recomputeView());
    } catch {
      this.setData({ loading: false, errorNote: '' });
    }
  },

  recomputeView() {
    const {
      rawStars, lens, activeConstellationId, constellations, nearbyIds, risingIds, query, selectedStar,
    } = this.data;

    let highlightSet = null;
    if (lens === 'nearby') {
      highlightSet = new Set(nearbyIds);
    } else if (lens === 'rising') {
      highlightSet = new Set(risingIds);
    } else if (lens === 'constellation') {
      const activeC = constellations.find(c => c.id === activeConstellationId) || constellations[0];
      if (activeC) {
        highlightSet = new Set(activeC.memberIds || []);
      }
    }

    const selectedId = selectedStar ? selectedStar.id : '';
    const stars = decorateStars(rawStars, highlightSet, query, selectedId);
    const highlightedStars = stars.filter(s => s.lit);

    this.setData({ stars, highlightedStars });
  },

  onSelectLens(e) {
    const { lens } = e.currentTarget.dataset;
    const { constellations } = this.data;
    const nextConstId = lens === 'constellation' && constellations[0] ? constellations[0].id : '';
    this.setData({
      lens,
      activeConstellationId: nextConstId,
      selectedStar: null,
    }, () => this.recomputeView());
  },

  onSelectConstellation(e) {
    const { id } = e.currentTarget.dataset;
    this.setData({
      lens: 'constellation',
      activeConstellationId: id,
    }, () => this.recomputeView());
  },

  onSearchInput(e) {
    this.setData({ query: e.detail.value || '' }, () => this.recomputeView());
  },

  onResetSearch() {
    this.setData({ query: '', lens: 'all', selectedStar: null }, () => this.recomputeView());
  },

  onTapStar(e) {
    const { id } = e.currentTarget.dataset;
    const star = this.data.stars.find(s => s.id === id);
    if (!star) return;
    const slug = this.data.slugMap[id] || '';
    this.setData({
      selectedStar: star,
      selectedSlug: slug,
    }, () => this.recomputeView());
  },

  onClosePanel() {
    this.setData({ selectedStar: null, selectedSlug: '' }, () => this.recomputeView());
  },

  onOpenSpace() {
    const { selectedStar, selectedSlug } = this.data;
    if (!selectedStar) return;
    openCreatorSpace({ ...selectedStar, slug: selectedSlug });
  },

  onGoCreators() {
    wx.switchTab({ url: '/pages/creators/index' });
  },

  onGoMeditations() {
    wx.switchTab({ url: '/pages/meditations/index' });
  },

  onShareAppMessage() {
    return {
      title: `附近森林 · 创造者星空（今夜 ${this.data.total || ''} 颗星正在发光）`,
      path: '/pages/sky/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 创造者星空：树向下扎根，星向上发光',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
