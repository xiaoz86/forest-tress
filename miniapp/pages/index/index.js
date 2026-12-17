const {
  FALLBACK_HOME,
  HOME_ENTRANCES,
  config,
  copyLinkWithToast,
  formatDateTime,
  requestMiniapp,
} = require('../../utils/api.js');

const VALUE_ITEMS = [
  {
    index: '01 · BE SEEN',
    title: '彼此看见',
    body: '我们所做的事，与真实的需要，构成了我们向世界传递的表达方式。',
  },
  {
    index: '02 · MEET NEARBY',
    title: '走向对方',
    body: '在匹配、交换、连接中构建起我们可持续的共创关系网。',
  },
  {
    index: '03 · GROW TOGETHER',
    title: '成长共创',
    body: '和喜欢的人一起，孕育非凡可能，共创美好。',
  },
];

const GROWTH_STEPS = [
  {
    n: '01',
    title: '种下节点',
    body: '写下你正在做的事、关心的议题、可以提供与正在寻找的内容。',
  },
  {
    n: '02',
    title: '被彼此看见',
    body: '森林根据议题、方向与互补能力，推荐值得认真认识的人。',
  },
  {
    n: '03',
    title: '开始对话',
    body: '从一个具体问题开始，不急着交换资源，也不需要表演自己。',
  },
  {
    n: '04',
    title: '长出事情',
    body: '一次支持、一场活动、一件作品，或一个可以共同推进的项目。',
  },
];

function buildShowcaseGroups(creators) {
  if (!Array.isArray(creators) || creators.length === 0) return [];
  const list = creators.map(c => ({
    ...c,
    cityLabel: c.city || '附近',
    topicsShort: (c.topics && c.topics.length ? c.topics : (c.keywords || [])).slice(0, 3),
    seekingText: (c.seeking || '').trim(),
  }));

  const rounds = Math.min(3, Math.max(1, Math.ceil(list.length / 3)));
  const groups = [];
  for (let r = 0; r < rounds; r++) {
    const base = r * 3;
    const featured = list[base % list.length];
    const sideCandidates = [
      list[(base + 1) % list.length],
      list[(base + 2) % list.length],
    ];
    const side = [];
    for (const candidate of sideCandidates) {
      if (candidate && candidate.id !== featured.id && !side.some(s => s.id === candidate.id)) {
        side.push(candidate);
      }
    }
    groups.push({
      index: r,
      featured,
      side,
    });
  }
  return groups;
}

Page({
  data: {
    loading: true,
    usingFallback: false,
    heroImageUrl: `${config.siteUrl}/hero-forest.jpg`,
    heroChips: ['呼吸', '看见', '同频', '相遇', '共创', '生长'],
    valueItems: VALUE_ITEMS,
    entrances: HOME_ENTRANCES,
    growthSteps: GROWTH_STEPS,
    stepsExpanded: true,

    brand: FALLBACK_HOME.brand,
    showcaseGroups: [],
    showcaseCursor: 0,
    activeGroup: null,
    featuredShare: FALLBACK_HOME.featuredShare,
    upcomingEvents: [],
  },

  onLoad() {
    this.loadHome();
  },

  onPullDownRefresh() {
    this.loadHome().finally(() => wx.stopPullDownRefresh());
  },

  async loadHome() {
    this.setData({ loading: true });
    try {
      const res = await requestMiniapp('/api/miniapp/home');
      const d = res.data || FALLBACK_HOME;
      const upcomingEvents = (d.upcomingEvents || []).map(ev => ({
        ...ev,
        timeText: formatDateTime(ev.startsAt),
        feeText: ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费参与',
      }));
      const showcaseGroups = buildShowcaseGroups(d.featuredCreators || []);
      const cursor = 0;
      this.setData({
        loading: false,
        usingFallback: false,
        brand: d.brand || FALLBACK_HOME.brand,
        entrances: HOME_ENTRANCES,
        showcaseGroups,
        showcaseCursor: cursor,
        activeGroup: showcaseGroups[cursor] || null,
        featuredShare: d.featuredShare || FALLBACK_HOME.featuredShare,
        upcomingEvents,
      });
    } catch {
      this.setData({
        loading: false,
        usingFallback: true,
        brand: FALLBACK_HOME.brand,
        entrances: HOME_ENTRANCES,
        showcaseGroups: [],
        showcaseCursor: 0,
        activeGroup: null,
        featuredShare: FALLBACK_HOME.featuredShare,
        upcomingEvents: [],
      });
    }
  },

  onEnterForest() {
    wx.pageScrollTo({
      selector: '#entrances',
      duration: 380,
    });
  },

  onTapEntrance(e) {
    const { id } = e.currentTarget.dataset;
    const app = getApp();
    if (id === 'meditations') {
      wx.switchTab({ url: '/pages/meditations/index' });
    } else if (id === 'phil-coach') {
      wx.navigateTo({ url: '/pages/phil-coach/index' });
    } else if (id === 'creators') {
      wx.switchTab({ url: '/pages/creators/index' });
    } else if (id === 'square') {
      app.globalData.aboutSection = 'square';
      wx.switchTab({ url: '/pages/about/index' });
    } else {
      app.globalData.aboutSection = 'origin';
      wx.switchTab({ url: '/pages/about/index' });
    }
  },

  onSwitchShowcase(e) {
    const idx = Number(e.currentTarget.dataset.index || 0);
    const { showcaseGroups } = this.data;
    if (!showcaseGroups[idx]) return;
    this.setData({
      showcaseCursor: idx,
      activeGroup: showcaseGroups[idx],
    });
  },

  onToggleSteps() {
    this.setData({ stepsExpanded: !this.data.stepsExpanded });
  },

  onTapCreator(e) {
    const { id, slug } = e.currentTarget.dataset;
    const param = slug ? `slug=${encodeURIComponent(slug)}` : `id=${encodeURIComponent(id)}`;
    wx.navigateTo({ url: `/pages/space/index?${param}` });
  },

  onTapEvent(e) {
    const { hostid } = e.currentTarget.dataset;
    if (hostid) {
      wx.navigateTo({ url: `/pages/space/index?id=${encodeURIComponent(hostid)}` });
    }
  },

  onTapShare() {
    const app = getApp();
    app.globalData.aboutSection = 'square';
    wx.switchTab({ url: '/pages/about/index' });
  },

  onTapOrigin() {
    const app = getApp();
    app.globalData.aboutSection = 'origin';
    wx.switchTab({ url: '/pages/about/index' });
  },

  onCopySite() {
    copyLinkWithToast(config.siteUrl, '已复制附近森林官网链接');
  },

  onShareAppMessage() {
    return {
      title: '附近森林 · 连接万千有温度的超级创造者',
      path: '/pages/index/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 Nearby Forest · 连接万千有温度的超级创造者',
    };
  },
});
