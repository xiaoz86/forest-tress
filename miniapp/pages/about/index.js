const {
  FALLBACK_SQUARE,
  SHARE_IMAGE_URL,
  config,
  formatDateOnly,
  formatDateTime,
  openCreatorSpace,
  requestMiniapp,
  resolveEventAnchor,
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
      label: '同频伙伴相遇',
      text: '我们因为都关注社区营造而在记录里相遇。第一次线上聊了两个小时，发现彼此在做的事情竟然可以互补。后来一起做了一个城市空间改造小项目。',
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
  offlineDescription: '线上负责理解与发现，线下让信任落入现实。',
  offlineItems: [
    { title: '小桌子对话', description: '3-6人的深度对话，围绕一个议题，慢慢聊，认真听。像坐在一张真实的桌子旁。' },
    { title: '城市节点见面', description: '在你的城市，认识相近方向的伙伴。让“附近”真正发生。' },
    { title: '主题沙龙', description: '围绕共同关注的议题展开讨论与对谈，碰撞观点，生长理解。' },
    { title: '共读与共学', description: '一起读一本书，一起探索一个领域。在共同学习中，建立更深的连接。' },
    { title: '微型世界咖啡', description: '流动式对话，每轮换桌，让不同的人相遇，让想法在交叉中发酵。' },
    { title: '共创工作坊', description: '把想法变成行动，把个体的力量编织在一起，共同创造新的可能。' },
  ],
  netTitle: '让光继续传递',
  netLead: '附近森林不是一个人能做成的事。\n它是很多人一起在做的一件事。',
  netParagraphs: [
    '我能做的其实很少：把自己经历过的、学到的东西整理出来。如果刚好对谁有一点用，那就是最好的事了。',
    '慢慢地，让更多人找到彼此。也让这片森林，一点一点地长出来。',
  ],
  netQuote: '在一个容易让人各自待着的世界里，重新把一些人连在一起。',
  community: {
    title: '附近森林主创团队',
    paragraphs: [
      '附近森林是由一群关注个人成长、正念练习与生命教练的实践者共同打磨的内容与工具空间。',
      '我们希望这里既是大家走近彼此、阅读真实经历的地方，也是可以让心慢下来、静下心整理思绪的地方。',
      '如果你在使用林间探索声音或向内对话手记时有任何感受，随时欢迎留言给我们。',
    ],
    contactTitle: '与主创团队取得联系',
  },
};

function sanitizeCopy(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/AI\s*匹配相遇/g, '同频伙伴相遇')
    .replace(/被\s*AI\s*推荐认识/g, '因关注共同议题而相识')
    .replace(/AI\s*正在快速改变世界/g, '技术正在快速改变世界')
    .replace(/成员发起的活动，与每个人的\s*Aha Moment/g, '主创团队对谈纪实与近期活动');
}

function enrichShares(shares) {
  return (shares || []).map(item => {
    const blocks = Array.isArray(item.blocks) && item.blocks.length > 0
      ? item.blocks
      : (item.paragraphs || []).map(p => ({ type: 'paragraph', text: p }));
    const displayPosterUrl = item.posterUrl || item.coverImageUrl || null;
    const rawBadge = typeof item.badgeLabel === 'string' ? item.badgeLabel : '';
    const badgeLabel = rawBadge.replace(/首次分享/g, '首次对谈纪实').trim() || '共创纪实';
    return {
      ...item,
      badgeLabel,
      displayPosterUrl,
      blocks,
    };
  });
}

function sanitizeOriginSections(sections) {
  return (sections || []).map(sec => ({
    ...sec,
    paragraphs: (sec.paragraphs || []).map(sanitizeCopy),
  }));
}

function sanitizeVoicesItems(items) {
  return (items || []).map(it => ({
    ...it,
    label: sanitizeCopy(it.label),
    text: sanitizeCopy(it.text),
  }));
}

const INITIAL_SHARES = enrichShares(FALLBACK_SQUARE.square.shares);

Page({
  data: {
    section: 'square',
    squareTab: 'aha',
    loading: false,
    usingFallback: false,
    siteUrl: config.siteUrl,
    square: {
      ...FALLBACK_SQUARE.square,
      shares: INITIAL_SHARES,
    },
    about: {
      ...DEFAULT_ABOUT_EXTRA,
      ...FALLBACK_SQUARE.about,
    },
    expandedShareId: '',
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
    try {
      const res = await requestMiniapp('/api/miniapp/square');
      const d = res.data || FALLBACK_SQUARE;
      const square = d.square || FALLBACK_SQUARE.square;
      const events = (square.events || []).map(ev => {
        const isActivity = ev.kind === 'activity';
        const modeText = MODE_LABELS[ev.mode] || (isActivity ? '线上与线下' : '线下');
        const baseLoc = [modeText, ev.place].filter(Boolean).join(' · ');
        const metaLine = isActivity
          ? [ev.endsAt ? `截止 ${formatDateOnly(ev.endsAt)}` : '', baseLoc].filter(Boolean).join(' · ')
          : [formatDateTime(ev.startsAt), baseLoc].filter(Boolean).join(' · ');
        const statusBadge = isActivity
          ? (ev.endsAt ? '开放报名 · 可咨询' : '长期开放 · 可咨询')
          : (ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费');
        return {
          ...ev,
          summary: typeof ev.summary === 'string' ? ev.summary.trim() : '',
          titleGlyph: Array.from(ev.title || '活')[0] || '活',
          anchorId: resolveEventAnchor(ev),
          metaLine,
          statusBadge,
          ctaText: isActivity ? '查看活动 →' : '查看详情 →',
        };
      });
      const shares = enrichShares(square.shares);
      const rawShareMeta = square.shareMeta || FALLBACK_SQUARE.square.shareMeta;
      const shareMeta = {
        ...rawShareMeta,
        eyebrow: rawShareMeta.eyebrow === 'Aha Moment' ? '共创纪实' : (rawShareMeta.eyebrow || '共创纪实'),
      };

      const rawAbout = d.about || FALLBACK_SQUARE.about;
      const mergedAbout = {
        ...DEFAULT_ABOUT_EXTRA,
        ...rawAbout,
        originSections: sanitizeOriginSections(rawAbout.originSections),
        voicesItems: sanitizeVoicesItems(
          (rawAbout.voicesItems && rawAbout.voicesItems.length)
            ? rawAbout.voicesItems
            : DEFAULT_ABOUT_EXTRA.voicesItems,
        ),
        community: DEFAULT_ABOUT_EXTRA.community,
      };

      const defaultSquareTab = events.length > 0 ? 'events' : 'aha';
      this.setData({
        loading: false,
        usingFallback: false,
        siteUrl: d.siteUrl || config.siteUrl,
        squareTab: defaultSquareTab,
        square: { ...square, shareMeta, events, shares },
        about: mergedAbout,
      });
    } catch {
      this.setData({
        loading: false,
        usingFallback: true,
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
    const { id, eventid } = e.currentTarget.dataset;
    const event = (eventid && this.data.square.events.find(item => item.id === eventid))
      || (id && this.data.square.events.find(item => item.host && item.host.id === id));
    const host = (event && event.host) || (id ? { id } : null);
    if (host) {
      openCreatorSpace({ ...host, anchor: event ? event.anchorId : '' });
    }
  },

  onToggleArticle(e) {
    const { id } = e.currentTarget.dataset;
    this.setData({
      expandedShareId: this.data.expandedShareId === id ? '' : id,
    });
  },

  onPreviewImage(e) {
    const { src } = e.currentTarget.dataset;
    if (!src) return;
    wx.previewImage({
      current: src,
      urls: [src],
    });
  },

  onGoMeditations() {
    wx.switchTab({ url: '/pages/meditations/index' });
  },

  onOpenXiaoya() {
    const from = this.data.section === 'origin' ? '/about' : '/shares';
    wx.navigateTo({ url: `/pages/xiaoya/index?from=${encodeURIComponent(from)}` });
  },

  onShareAppMessage() {
    return {
      title: this.data.section === 'square'
        ? '附近森林纪事 · 近期活动与对谈纪实'
        : '附近森林来处 · 理念与初心',
      path: `/pages/about/index?section=${this.data.section}`,
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 重新创造桌子，让真正创造价值的人相遇',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
