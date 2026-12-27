const {
  FALLBACK_HOME,
  HOME_ENTRANCES,
  SHARE_IMAGE_URL,
  cleanPlaceholderText,
  config,
  formatDateOnly,
  formatDateTime,
  openCreatorSpace,
  openExternalWeb,
  requestMiniapp,
  resolveEventAnchor,
} = require('../../utils/api.js');

const VALUE_ITEMS = [
  {
    index: '01',
    title: '彼此看见',
    body: '了解身边正在发生的事，以及每个人真实守护的价值。',
  },
  {
    index: '02',
    title: '安静倾听',
    body: '顺着呼吸练习或自省手记，先听见自己此刻的感受。',
  },
  {
    index: '03',
    title: '一起生长',
    body: '从一次共读、一段对谈开始，把长期关注的事慢慢做深。',
  },
];

const GROWTH_STEPS = [
  {
    n: '01',
    title: '先安住当下',
    body: '听一段林间正念声音，或写下一段自省手记，把心绪理顺。',
  },
  {
    n: '02',
    title: '发现同频伙伴',
    body: '从创造者森林与附近星空中，找到兴趣相近或理念共鸣的实践者。',
  },
  {
    n: '03',
    title: '读懂背后故事',
    body: '浏览创造者个人页、森林纪事与来处手记，看见作品背后真实的人。',
  },
  {
    n: '04',
    title: '慢慢走近彼此',
    body: '从共同关注的议题和长期实践里，建立真诚克制的连接。',
  },
];

const FOREST_STORIES = [
  {
    type: 'RESONANCE · 共创伙伴',
    quote:
      '我们因为都关注社区营造而在记录里相遇。第一次认真聊了两个小时，发现彼此在做的事情刚好可以互补。后来一起做了一个城市空间观察小项目。这种不是刻意应酬、而是自然生长出来的合作，特别珍贵。',
    footer: '林小溪 × 张远山 · 从共同关心社区营造开始',
    isLead: true,
  },
  {
    type: 'SMALL TABLE · 彼此支持',
    quote:
      '在一次「此刻你在重新思考什么」的小桌子对话里，我说出了自己正在转型的迷茫。没想到对面的人也经历过类似的阶段。她没有急着给建议，只是认真地听完，然后说「我理解」。那三个字比任何方法论都温暖。',
    footer: '陈思源 × 王晓晴 · 一次关于转型的小桌子对话',
    isLead: false,
  },
  {
    type: 'READING GROUP · 共读共学',
    quote:
      '我们在共读小组里一起读了一个月的书。每周三晚上的讨论，从书里聊到生活，从观点聊到经历。读完那本书的时候，我发现自己不知不觉多了几个真正可以深谈的朋友。这就是附近吧。',
    footer: '李明朗 × 赵一舟 等 5 人 · 每周三晚上的共读',
    isLead: false,
  },
];

const MODE_LABELS = {
  online: '线上',
  offline: '线下',
  both: '线上与线下',
};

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
    summary: cleanPlaceholderText(c.summary),
    cityLabel: cleanPlaceholderText(c.city) || '附近',
    topicsShort: (c.topics && c.topics.length ? c.topics : (c.keywords || [])).slice(0, 3),
    seekingText: cleanPlaceholderText(c.seeking),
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

function sanitizeShareBadge(rawBadge) {
  const s = typeof rawBadge === 'string' ? rawBadge.trim() : '';
  return s ? s.replace(/首次分享/g, '首次对谈纪实') : '主创团队 · 首次对谈纪实';
}

Page({
  data: {
    loading: true,
    usingFallback: false,
    heroImageUrl: `${config.siteUrl}/hero-forest.jpg`,
    valueItems: VALUE_ITEMS,
    entrances: HOME_ENTRANCES,
    growthSteps: GROWTH_STEPS,
    forestStories: FOREST_STORIES,
    stepsExpanded: false,

    brand: FALLBACK_HOME.brand,
    showcaseGroups: buildShowcaseGroups(FALLBACK_HOME.featuredCreators),
    showcaseCursor: 0,
    activeGroup: buildShowcaseGroups(FALLBACK_HOME.featuredCreators)[0] || null,
    relationGraphView: layoutRelationGraph(FALLBACK_HOME.relationGraph),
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
        const isActivity = ev.kind === 'activity';
        const modeText = MODE_LABELS[ev.mode] || (isActivity ? '线上与线下' : '线下');
        const baseLoc = [modeText, ev.place].filter(Boolean).join(' · ');
        const metaLine = isActivity
          ? [ev.endsAt ? `截止 ${formatDateOnly(ev.endsAt)}` : '', baseLoc].filter(Boolean).join(' · ')
          : [formatDateTime(ev.startsAt), baseLoc].filter(Boolean).join(' · ');
        const statusBadge = isActivity
          ? (ev.endsAt ? '开放报名 · 可咨询' : '长期开放 · 可咨询')
          : (ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费参与');
        return {
          ...ev,
          summary: cleanPlaceholderText(ev.summary),
          titleGlyph: Array.from(ev.title || '活')[0] || '活',
          anchorId: resolveEventAnchor(ev),
          metaLine,
          statusBadge,
        };
      });
      const rawCreators = (d.featuredCreators && d.featuredCreators.length)
        ? d.featuredCreators
        : FALLBACK_HOME.featuredCreators;
      const showcaseGroups = buildShowcaseGroups(rawCreators);
      const relationGraphView = layoutRelationGraph(d.relationGraph || FALLBACK_HOME.relationGraph);
      const cursor = 0;
      const brand = d.brand || FALLBACK_HOME.brand;
      const rawShare = d.featuredShare || FALLBACK_HOME.featuredShare;
      const featuredShare = {
        ...rawShare,
        badgeLabel: sanitizeShareBadge(rawShare.badgeLabel),
      };

      this.setData({
        loading: false,
        usingFallback: false,
        brand,
        entrances: HOME_ENTRANCES,
        showcaseGroups,
        showcaseCursor: cursor,
        activeGroup: showcaseGroups[cursor] || null,
        relationGraphView,
        featuredShare,
        upcomingEvents,
      });
    } catch {
      const showcaseGroups = buildShowcaseGroups(FALLBACK_HOME.featuredCreators);
      this.setData({
        loading: false,
        usingFallback: true,
        brand: FALLBACK_HOME.brand,
        entrances: HOME_ENTRANCES,
        showcaseGroups,
        showcaseCursor: 0,
        activeGroup: showcaseGroups[0] || null,
        relationGraphView: layoutRelationGraph(FALLBACK_HOME.relationGraph),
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
    const { activeGroup, relationGraphView } = this.data;
    const creator = (activeGroup && [activeGroup.featured, ...activeGroup.side].find(c => c.id === id))
      || (relationGraphView && [relationGraphView.center, ...relationGraphView.neighbors].find(c => c.id === id));
    openCreatorSpace(creator || { id, slug });
  },

  onGoSky() {
    wx.navigateTo({ url: '/pages/sky/index' });
  },

  onOpenXiaoya() {
    wx.navigateTo({ url: '/pages/xiaoya/index?from=%2F' });
  },

  onPreviewHeroArt() {
    const url = this.data.heroImageUrl;
    if (!url) return;
    wx.previewImage({
      current: url,
      urls: [url],
    });
  },

  onTapEvent(e) {
    const { hostid, eventid } = e.currentTarget.dataset;
    const event = (eventid && this.data.upcomingEvents.find(item => item.id === eventid))
      || (hostid && this.data.upcomingEvents.find(item => item.hostId === hostid));
    const targetId = hostid || (event && event.hostId);
    if (targetId) {
      openCreatorSpace({
        id: targetId,
        name: event && event.hostName,
        avatarUrl: event && event.hostAvatarUrl,
        anchor: event && event.anchorId,
      });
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

  onOpenWebHome() {
    openExternalWeb({
      url: config.siteUrl,
      title: '附近森林网页完整版 · nearby-forest.club',
      subtitle: '微信内暂不支持直接拉起外部浏览器。已为你复制官网地址，切到手机浏览器地址栏粘贴即可注册建立个人空间、体验完整版功能。',
    });
  },

  onShareAppMessage() {
    return {
      title: '附近森林 · 连接万千有温度的超级创造者',
      path: '/pages/index/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 Nearby Forest · 连接万千有温度的超级创造者',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
