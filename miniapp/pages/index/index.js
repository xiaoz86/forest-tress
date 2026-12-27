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

const FOREST_STORIES = [
  {
    type: 'AI MATCH · 共创伙伴',
    quote:
      '我们因为都关注社区营造被 AI 推荐认识。第一次线上聊了两个小时，发现彼此在做的事情竟然可以互补。后来一起发起了一个城市空间改造项目。这种不是刻意社交、而是自然生长出来的合作，特别珍贵。',
    footer: '林小溪 × 张远山 · 从共同关心社区营造开始',
    isLead: true,
  },
  {
    type: 'SMALL TABLE · 彼此支持',
    quote:
      '在一次「此刻你在重新思考什么」的小桌子对话里，我说出了自己正在转型的迷茫。没想到对面的人也经历过类似的阶段。她没有给建议，只是认真地听完，然后说「我理解」。那三个字比任何方法论都温暖。',
    footer: '陈思源 × 王晓晴 · 一次关于转型的小桌子对话',
    isLead: false,
  },
  {
    type: 'READING GROUP · 共读共学',
    quote:
      '我们在共读小组里一起读了一个月的书。每周三晚上的讨论，从书里聊到生活，从观点聊到经历。读完那本书的时候，我发现自己不知不觉多了几个真正可以聊天的朋友。这就是附近吧。',
    footer: '李明朗 × 赵一舟 等 5 人 · 每周三晚上的共读',
    isLead: false,
  },
];

function layoutRelationGraph(graph) {
  if (!graph || !graph.center || !Array.isArray(graph.neighbors) || graph.neighbors.length === 0) {
    return null;
  }
  const n = graph.neighbors.length;
  const neighbors = graph.neighbors.map((node, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    const radius = node.strength === 'strong' ? 31 : (node.strength === 'medium' ? 36 : 40);
    const left = 50 + Math.cos(angle) * radius;
    const top = 50 + Math.sin(angle) * radius;
    return {
      ...node,
      glyph: Array.from(node.name || '树')[0] || '树',
      leftPct: `${left.toFixed(1)}%`,
      topPct: `${top.toFixed(1)}%`,
    };
  });
  return {
    center: {
      ...graph.center,
      glyph: Array.from(graph.center.name || '树')[0] || '树',
    },
    neighbors,
    count: neighbors.length,
  };
}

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
    heroFilmUrl: `${config.siteUrl}/hero-film.mp4`,
    showFilmModal: false,
    heroChips: ['呼吸', '看见', '同频', '相遇', '共创', '生长'],
    valueItems: VALUE_ITEMS,
    entrances: HOME_ENTRANCES,
    growthSteps: GROWTH_STEPS,
    forestStories: FOREST_STORIES,
    stepsExpanded: true,

    brand: FALLBACK_HOME.brand,
    showcaseGroups: [],
    showcaseCursor: 0,
    activeGroup: null,
    relationGraphView: null,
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
      const upcomingEvents = (d.upcomingEvents || []).map(ev => {
        const feeText = ev.kind === 'activity'
          ? '开放报名 · 可咨询'
          : (ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费参与');
        return {
          ...ev,
          summary: typeof ev.summary === 'string' ? ev.summary.trim() : '',
          titleGlyph: Array.from(ev.title || '活')[0] || '活',
          statusBadge: feeText,
          timeText: formatDateTime(ev.startsAt) || (ev.endsAt ? `截止 ${formatDateTime(ev.endsAt)}` : '长期开放 · 可报名/咨询'),
          modeLabel: ev.kind === 'activity'
            ? `${ev.mode === 'online' ? '线上' : ev.mode === 'offline' ? '线下' : '线上与线下'} · 常驻活动`
            : (ev.mode === 'online' ? '线上' : ev.mode === 'offline' ? '线下' : '公开日程'),
          feeText,
        };
      });
      const showcaseGroups = buildShowcaseGroups(d.featuredCreators || []);
      const relationGraphView = layoutRelationGraph(d.relationGraph);
      const cursor = 0;
      const brand = d.brand || FALLBACK_HOME.brand;
      this.setData({
        loading: false,
        usingFallback: false,
        brand,
        heroFilmUrl: brand.heroFilmUrl || `${config.siteUrl}/hero-film.mp4`,
        entrances: HOME_ENTRANCES,
        showcaseGroups,
        showcaseCursor: cursor,
        activeGroup: showcaseGroups[cursor] || null,
        relationGraphView,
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
        relationGraphView: null,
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
      wx.switchTab({ url: '/pages/phil-coach/index' });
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

  onGoSky() {
    wx.navigateTo({ url: '/pages/sky/index' });
  },

  onOpenXiaoya() {
    wx.navigateTo({ url: '/pages/xiaoya/index?from=%2F' });
  },

  onOpenFilm() {
    this.setData({ showFilmModal: true });
  },

  onCloseFilm() {
    this.setData({ showFilmModal: false });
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

  onCopyJoin() {
    copyLinkWithToast(`${config.siteUrl}/#join`, '已复制「成为一棵树」注册网址');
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
