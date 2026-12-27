const {
  FALLBACK_SQUARE,
  config,
  copyLinkWithToast,
  formatDateTime,
  requestMiniapp,
} = require('../../utils/api.js');

const MODE_LABELS = {
  online: '线上',
  offline: '线下',
  both: '线上与线下',
};

const DEFAULT_ABOUT_EXTRA = {
  voicesTitle: '在这片森林里，连接正在发生',
  voicesDescription: '有些连接先从一句认真听见开始，然后慢慢长成合作、陪伴，或一段新的小路。',
  voicesItems: [
    {
      label: 'AI 匹配相遇',
      text: '我们因为都关注社区营造被 AI 推荐认识。第一次线上聊了两个小时，发现彼此在做的事情竟然可以互补。后来一起发起了一个城市空间改造项目。',
      names: '林小溪 × 张远山',
      tag: '共创伙伴',
    },
    {
      label: '小桌子对话',
      text: '在一次“此刻你在重新思考什么”的小桌子对话里，我说出了自己正在转型的迷茫。她没有给建议，只是认真地听完，然后说“我理解”。那三个字比任何方法论都温暖。',
      names: '陈思源 × 王晓晴',
      tag: '彼此支持',
    },
    {
      label: '共读小组',
      text: '我们在共读小组里一起读了一个月的书。读完那本书的时候，我发现自己不知不觉多了几个真正可以聊天的朋友。这就是附近吧。',
      names: '李明朗 × 赵一舟 等5人',
      tag: '共读共学',
    },
  ],
  offlineTitle: '让爱落到现实中',
  offlineDescription: '线上负责发现与连接，线下负责信任与生长。',
  offlineItems: [
    { title: '小桌子对话', description: '3-6人的深度对话，围绕一个议题，慢慢聊，认真听。像坐在一张真实的桌子旁。' },
    { title: '城市节点见面', description: '在你的城市，认识附近的节点。让“附近”真正发生。' },
    { title: '主题沙龙', description: '围绕共同关注的议题展开讨论与分享，碰撞观点，生长理解。' },
    { title: '共读与共学', description: '一起读一本书，一起探索一个领域。在共同学习中，建立更深的连接。' },
    { title: '微型世界咖啡', description: '流动式对话，每轮换桌，让不同的人相遇，让想法在交叉中发酵。' },
    { title: '共创工作坊', description: '把想法变成行动，把个体的力量编织在一起，共同创造新的可能。' },
  ],
  netTitle: '让光继续传递',
  netLead: '附近森林不是一个人能做成的事。\n它是很多人一起在做的一件事。',
  netParagraphs: [
    '我能做的其实很少：把自己经历过的、学到的东西分享出来。如果刚好对谁有一点用，那就是最好的事了。',
    '慢慢地，让更多人找到彼此。也让这片森林，一点一点地长出来。',
  ],
  netQuote: '在一个容易让人各自待着的世界里，重新把一些人连在一起。',
  community: {
    title: '附近森林生态社区生长社群',
    paragraphs: [
      '附近森林生态社区生长社群，是给注册和使用附近森林、愿意陪伴社区最新作品一起成长的超级创造者们，一个相聚、走近彼此的附近社群。',
      '我们希望这里既是大家走近附近、交流联结的地方，也是可以自在共享想法的地方。',
      '也期待听到大家使用 phil-coach 等社区作品时，任何体验上的反馈。',
    ],
    contactTitle: '从一次真实的招呼开始',
    contactDesc: '想进一步了解、加入社群，或分享使用中的感受，可以添加两位创始人的微信（点击二维码放大后长按识别）。',
    founders: [
      {
        name: '小 Z',
        role: '附近森林发起人',
        qrUrl: `${config.siteUrl}/community/founder-xiaoz-wechat.png`,
      },
      {
        name: 'Wendy',
        role: '附近森林联合发起人',
        qrUrl: `${config.siteUrl}/community/founder-wendy-wechat.jpg`,
      },
    ],
  },
};

function enrichShares(shares) {
  return (shares || []).map(item => {
    const blocks = Array.isArray(item.blocks) && item.blocks.length > 0
      ? item.blocks
      : (item.paragraphs || []).map(p => ({ type: 'paragraph', text: p }));
    return {
      ...item,
      coverImageUrl: item.coverImageUrl || item.posterUrl || null,
      isVideo: item.mediaKind === 'video' && !!item.mediaUrl,
      blocks,
    };
  });
}

Page({
  data: {
    section: 'square',
    squareTab: 'aha',
    loading: true,
    usingFallback: false,
    siteUrl: config.siteUrl,
    square: {
      ...FALLBACK_SQUARE.square,
      shares: enrichShares(FALLBACK_SQUARE.square.shares),
    },
    about: {
      ...DEFAULT_ABOUT_EXTRA,
      ...FALLBACK_SQUARE.about,
    },
    expandedShareId: '',
    loadedVideos: {},
  },

  onLoad(options) {
    const app = getApp();
    const initial = (options && options.section) || app.globalData.aboutSection || 'square';
    this.setData({ section: initial === 'origin' ? 'origin' : 'square' });
    this.loadData();
  },

  onShow() {
    const app = getApp();
    if (app.globalData && app.globalData.aboutSection) {
      const target = app.globalData.aboutSection === 'origin' ? 'origin' : 'square';
      app.globalData.aboutSection = '';
      if (target !== this.data.section) {
        this.setData({ section: target });
      }
    }
  },

  onPullDownRefresh() {
    this.loadData().finally(() => wx.stopPullDownRefresh());
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const res = await requestMiniapp('/api/miniapp/square');
      const d = res.data || FALLBACK_SQUARE;
      const square = d.square || FALLBACK_SQUARE.square;
      const events = (square.events || []).map(ev => {
        const feeText = ev.kind === 'activity'
          ? '开放报名 · 可咨询'
          : (ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费');
        return {
          ...ev,
          summary: typeof ev.summary === 'string' ? ev.summary.trim() : '',
          titleGlyph: Array.from(ev.title || '活')[0] || '活',
          statusBadge: feeText,
          timeText: formatDateTime(ev.startsAt) || (ev.endsAt ? `截止 ${formatDateTime(ev.endsAt)}` : '长期开放 · 可报名/咨询'),
          modeLabel: ev.kind === 'activity'
            ? `${MODE_LABELS[ev.mode] || '线上与线下'} · 常驻活动`
            : (MODE_LABELS[ev.mode] || '线上'),
          feeText,
        };
      });
      const shares = enrichShares(square.shares);
      const rawAbout = d.about || FALLBACK_SQUARE.about;
      const mergedAbout = {
        ...DEFAULT_ABOUT_EXTRA,
        ...rawAbout,
        community: {
          ...DEFAULT_ABOUT_EXTRA.community,
          ...(rawAbout.community || {}),
          founders: (rawAbout.community && rawAbout.community.founders && rawAbout.community.founders.length)
            ? rawAbout.community.founders
            : DEFAULT_ABOUT_EXTRA.community.founders,
        },
      };

      const defaultSquareTab = events.length > 0 ? 'events' : 'aha';
      this.setData({
        loading: false,
        usingFallback: false,
        siteUrl: d.siteUrl || config.siteUrl,
        squareTab: defaultSquareTab,
        square: { ...square, events, shares },
        about: mergedAbout,
      });
    } catch {
      this.setData({
        loading: false,
        usingFallback: true,
        squareTab: 'aha',
        square: {
          ...FALLBACK_SQUARE.square,
          shares: enrichShares(FALLBACK_SQUARE.square.shares),
        },
        about: {
          ...DEFAULT_ABOUT_EXTRA,
          ...FALLBACK_SQUARE.about,
        },
      });
    }
  },

  onSwitchSection(e) {
    const { section } = e.currentTarget.dataset;
    if (section) this.setData({ section });
  },

  onSwitchSquareTab(e) {
    const { tab } = e.currentTarget.dataset;
    if (tab) this.setData({ squareTab: tab });
  },

  onOpenHostSpace(e) {
    const { id } = e.currentTarget.dataset;
    if (id) {
      wx.navigateTo({ url: `/pages/space/index?id=${encodeURIComponent(id)}` });
    }
  },

  onToggleArticle(e) {
    const { id } = e.currentTarget.dataset;
    this.setData({
      expandedShareId: this.data.expandedShareId === id ? '' : id,
    });
  },

  onActivateShareVideo(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    this.setData({ [`loadedVideos.${id}`]: true });
  },

  onPreviewImage(e) {
    const { src } = e.currentTarget.dataset;
    if (!src) return;
    wx.previewImage({
      current: src,
      urls: [src],
    });
  },

  onPreviewFounderQr(e) {
    const { src } = e.currentTarget.dataset;
    if (!src) return;
    const urls = (this.data.about.community && this.data.about.community.founders || [])
      .map(f => f.qrUrl)
      .filter(Boolean);
    wx.previewImage({
      current: src,
      urls: urls.length ? urls : [src],
    });
  },

  onCopyShareUrl(e) {
    const { url } = e.currentTarget.dataset;
    copyLinkWithToast(url || `${this.data.siteUrl}/shares`, '已复制分享全文链接');
  },

  onCopyEventCreate() {
    copyLinkWithToast(`${this.data.siteUrl}/shares`, '已复制社区广场链接');
  },

  onCopySite() {
    copyLinkWithToast(`${this.data.siteUrl}/#join`, '已复制加入附近森林链接');
  },

  onOpenXiaoya() {
    const from = this.data.section === 'origin' ? '/about' : '/shares';
    wx.navigateTo({ url: `/pages/xiaoya/index?from=${encodeURIComponent(from)}` });
  },

  onShareAppMessage() {
    return {
      title: this.data.section === 'square'
        ? '附近森林社区广场 · 发起吧与 Aha Moment'
        : '附近森林生态社区 · 来处、理念与社群',
      path: `/pages/about/index?section=${this.data.section}`,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 重新创造桌子，让真正创造价值的人相遇',
    };
  },
});
