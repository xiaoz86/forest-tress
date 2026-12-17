const {
  FALLBACK_HOME,
  config,
  copyLinkWithToast,
  formatDateTime,
  requestMiniapp,
} = require('../../utils/api.js');

Page({
  data: {
    loading: true,
    usingFallback: false,
    brand: FALLBACK_HOME.brand,
    paths: FALLBACK_HOME.paths,
    featuredCreators: [],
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
      this.setData({
        loading: false,
        usingFallback: false,
        brand: d.brand || FALLBACK_HOME.brand,
        paths: d.paths || FALLBACK_HOME.paths,
        featuredCreators: d.featuredCreators || [],
        featuredShare: d.featuredShare || FALLBACK_HOME.featuredShare,
        upcomingEvents,
      });
    } catch {
      this.setData({
        loading: false,
        usingFallback: true,
        brand: FALLBACK_HOME.brand,
        paths: FALLBACK_HOME.paths,
        featuredCreators: FALLBACK_HOME.featuredCreators,
        featuredShare: FALLBACK_HOME.featuredShare,
        upcomingEvents: [],
      });
    }
  },

  onTapPath(e) {
    const { id } = e.currentTarget.dataset;
    const app = getApp();
    if (id === 'creators') {
      wx.switchTab({ url: '/pages/creators/index' });
    } else if (id === 'meditations') {
      wx.switchTab({ url: '/pages/meditations/index' });
    } else if (id === 'square') {
      app.globalData.aboutSection = 'square';
      wx.switchTab({ url: '/pages/about/index' });
    } else {
      app.globalData.aboutSection = 'origin';
      wx.switchTab({ url: '/pages/about/index' });
    }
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

  onCopySite() {
    copyLinkWithToast(config.siteUrl, '已复制附近森林官网链接');
  },

  onShareAppMessage() {
    return {
      title: '附近森林 · 看见自身的光谱，连接有温度的超级创造者',
      path: '/pages/index/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 Nearby Forest · 连接万千有温度的超级创造者',
    };
  },
});
