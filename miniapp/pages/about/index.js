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

Page({
  data: {
    section: 'square',
    loading: true,
    usingFallback: false,
    siteUrl: config.siteUrl,
    square: FALLBACK_SQUARE.square,
    about: FALLBACK_SQUARE.about,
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
    this.setData({ loading: true });
    try {
      const res = await requestMiniapp('/api/miniapp/square');
      const d = res.data || FALLBACK_SQUARE;
      const square = d.square || FALLBACK_SQUARE.square;
      const events = (square.events || []).map(ev => ({
        ...ev,
        timeText: formatDateTime(ev.startsAt),
        modeLabel: MODE_LABELS[ev.mode] || '线上',
        feeText: ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费',
      }));
      this.setData({
        loading: false,
        usingFallback: false,
        siteUrl: d.siteUrl || config.siteUrl,
        square: { ...square, events },
        about: d.about || FALLBACK_SQUARE.about,
      });
    } catch {
      this.setData({
        loading: false,
        usingFallback: true,
        square: FALLBACK_SQUARE.square,
        about: FALLBACK_SQUARE.about,
      });
    }
  },

  onSwitchSection(e) {
    const { section } = e.currentTarget.dataset;
    if (section) this.setData({ section });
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

  onCopyShareUrl(e) {
    const { url } = e.currentTarget.dataset;
    copyLinkWithToast(url || `${this.data.siteUrl}/shares`, '已复制分享全文链接');
  },

  onCopySite() {
    copyLinkWithToast(this.data.siteUrl, '已复制附近森林官网链接');
  },

  onShareAppMessage() {
    return {
      title: this.data.section === 'square'
        ? '附近森林社区广场 · 发起吧与 Aha Moment'
        : '附近森林的来处 · 回到人，回到爱与连接',
      path: `/pages/about/index?section=${this.data.section}`,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 重新创造桌子，让真正创造价值的人相遇',
    };
  },
});
