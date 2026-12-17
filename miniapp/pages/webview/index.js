const { config, copyLinkWithToast } = require('../../utils/api.js');

Page({
  data: {
    enabled: !!config.enableWebView,
    url: config.siteUrl,
  },

  onLoad(options) {
    const raw = options && options.url ? decodeURIComponent(options.url) : '';
    const url = /^https:\/\//i.test(raw) ? raw : config.siteUrl;
    this.setData({
      enabled: !!config.enableWebView,
      url,
    });
  },

  onCopyUrl() {
    copyLinkWithToast(this.data.url, '已复制网页地址');
  },

  onBackHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});
