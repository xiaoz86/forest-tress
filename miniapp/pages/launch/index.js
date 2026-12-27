const { FALLBACK_LAUNCH, SHARE_IMAGE_URL, requestMiniapp } = require('../../utils/api.js');

Page({
  data: {
    loading: false,
    errorNote: '',
    title: FALLBACK_LAUNCH.title,
    description: FALLBACK_LAUNCH.description,
    metaLine: `${FALLBACK_LAUNCH.date} · ${FALLBACK_LAUNCH.audience}`,
    blocks: FALLBACK_LAUNCH.blocks,
    imageUrls: [],
  },

  onLoad() {
    this.loadArticle();
  },

  async loadArticle() {
    try {
      const res = await requestMiniapp('/api/miniapp/launch');
      const d = res.data || {};
      const blocks = d.blocks || [];
      if (!blocks.length) return;
      const imageUrls = blocks.filter(b => b.type === 'image' && b.url).map(b => b.url);
      const metaParts = [d.date, d.audience].filter(Boolean);
      this.setData({
        loading: false,
        errorNote: '',
        title: d.title || FALLBACK_LAUNCH.title,
        description: d.description || '',
        metaLine: metaParts.join(' · '),
        blocks,
        imageUrls,
      });
    } catch {
      this.setData({
        loading: false,
        errorNote: '',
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

  onGoCreators() {
    wx.switchTab({ url: '/pages/creators/index' });
  },

  onGoHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  onShareAppMessage() {
    return {
      title: this.data.title,
      path: '/pages/launch/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: this.data.title,
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
