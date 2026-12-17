const { config, copyLinkWithToast, requestMiniapp } = require('../../utils/api.js');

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
      this.setData({
        loading: false,
        total: d.total || 0,
        cards: d.cards || [],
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
