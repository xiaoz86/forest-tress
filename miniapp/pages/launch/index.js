const { config, copyLinkWithToast, requestMiniapp } = require('../../utils/api.js');

Page({
  data: {
    loading: true,
    errorNote: '',
    title: '附近森林 · 每一位创造者，都有了自己的网站',
    description: '',
    metaLine: '',
    blocks: [],
    imageUrls: [],
    webUrl: `${config.siteUrl}/launch`,
  },

  onLoad() {
    this.loadArticle();
  },

  async loadArticle() {
    this.setData({ loading: true, errorNote: '' });
    try {
      const res = await requestMiniapp('/api/miniapp/launch');
      const d = res.data || {};
      const blocks = d.blocks || [];
      const imageUrls = blocks.filter(b => b.type === 'image' && b.url).map(b => b.url);
      const metaParts = [d.date, d.audience].filter(Boolean);
      this.setData({
        loading: false,
        title: d.title || '附近森林 · 每一位创造者，都有了自己的网站',
        description: d.description || '',
        metaLine: metaParts.join(' · '),
        blocks,
        imageUrls,
        webUrl: d.webUrl || `${config.siteUrl}/launch`,
      });
    } catch {
      this.setData({
        loading: false,
        errorNote: '暂未获取到上线手记全文，请稍后重试或复制网址阅读。',
      });
    }
  },

  onPreviewImage(e) {
    const { src } = e.currentTarget.dataset;
    if (!src) return;
    wx.previewImage({
      current: src,
      urls: this.data.imageUrls.length ? this.data.imageUrls : [src],
    });
  },

  onCopyJoin() {
    copyLinkWithToast(`${config.siteUrl}/#join`, '已复制加入附近森林链接');
  },

  onCopyWeb() {
    copyLinkWithToast(this.data.webUrl, '已复制上线手记网址');
  },

  onShareAppMessage() {
    return {
      title: this.data.title,
      path: '/pages/launch/index',
    };
  },

  onShareTimeline() {
    return {
      title: this.data.title,
    };
  },
});
