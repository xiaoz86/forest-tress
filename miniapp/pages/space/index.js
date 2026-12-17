const {
  DEFAULT_THEME,
  copyLinkWithToast,
  formatDateTime,
  requestMiniapp,
  themeVarsStyle,
} = require('../../utils/api.js');

const MODE_LABELS = {
  online: '线上',
  offline: '线下',
  both: '线上与线下',
};

Page({
  data: {
    slugOrId: '',
    loading: true,
    notFound: false,
    space: null,
    themeStyle: themeVarsStyle(DEFAULT_THEME),
    expandedMap: {},
  },

  onLoad(options) {
    const raw = (options && (options.slug || options.id)) || '';
    const slugOrId = decodeURIComponent(raw).trim();
    this.setData({ slugOrId }, () => this.loadSpace());
  },

  onPullDownRefresh() {
    this.loadSpace().finally(() => wx.stopPullDownRefresh());
  },

  async loadSpace() {
    if (!this.data.slugOrId) {
      this.setData({ loading: false, notFound: true });
      return;
    }
    this.setData({ loading: true, notFound: false });
    try {
      const res = await requestMiniapp(`/api/miniapp/space/${encodeURIComponent(this.data.slugOrId)}`);
      const space = res.data;
      if (!space || !space.cover) {
        this.setData({ loading: false, notFound: true });
        return;
      }

      const chapters = (space.chapters || []).map(ch => {
        if (ch.id === 'path') {
          return {
            ...ch,
            topicsLine: ch.topicsLine || (Array.isArray(ch.topics) ? ch.topics.join('、') : ''),
          };
        }
        if (ch.id !== 'offer') return ch;
        const events = (ch.events || []).map(ev => ({
          ...ev,
          timeText: formatDateTime(ev.startsAt),
          modeLabel: MODE_LABELS[ev.mode] || '线上',
          feeText: ev.feeCents > 0 ? `¥${(ev.feeCents / 100).toFixed(ev.feeCents % 100 === 0 ? 0 : 2)}` : '免费',
        }));
        return { ...ch, events };
      });

      const hydrated = { ...space, chapters };
      const theme = space.theme || DEFAULT_THEME;
      const rawNavBg = theme.cover === 'dark' ? theme.sheet : theme.bg;
      const navBg = /^#[0-9a-fA-F]{6}$/.test(rawNavBg || '') ? rawNavBg : '#f5f1e8';
      wx.setNavigationBarTitle({ title: `${space.cover.name} · 附近森林` });
      wx.setNavigationBarColor({
        frontColor: theme.cover === 'dark' && navBg !== '#f5f1e8' ? '#ffffff' : '#000000',
        backgroundColor: navBg,
      });

      this.setData({
        loading: false,
        notFound: false,
        space: hydrated,
        themeStyle: themeVarsStyle(theme),
      });
    } catch {
      this.setData({ loading: false, notFound: true });
    }
  },

  onToggleMore(e) {
    const { key } = e.currentTarget.dataset;
    if (!key) return;
    this.setData({
      [`expandedMap.${key}`]: !this.data.expandedMap[key],
    });
  },

  onCopyText(e) {
    const { value, label } = e.currentTarget.dataset;
    if (!value) return;
    wx.setClipboardData({
      data: String(value),
      success() {
        wx.showToast({ title: label || '已复制', icon: 'success' });
      },
    });
  },

  onCopyWebLink() {
    const share = this.data.space && this.data.space.share;
    if (!share) return;
    copyLinkWithToast(share.webUrl, '已复制个人网站链接');
  },

  onOpenWebInteract(e) {
    const share = this.data.space && this.data.space.share;
    if (!share) return;
    const { title } = e.currentTarget.dataset;
    copyLinkWithToast(
      share.webUrl,
      title ? `前往网页继续「${title}」` : '前往完整版个人网站继续操作',
    );
  },

  onPreviewImage(e) {
    const { src } = e.currentTarget.dataset;
    if (!src) return;
    wx.previewImage({ urls: [src], current: src });
  },

  onBackCreators() {
    wx.switchTab({ url: '/pages/creators/index' });
  },

  onShareAppMessage() {
    const space = this.data.space;
    if (!space) {
      return { title: '附近森林 · 个人网站空间', path: '/pages/creators/index' };
    }
    const param = space.share && space.share.slug
      ? `slug=${encodeURIComponent(space.share.slug)}`
      : `id=${encodeURIComponent(space.id)}`;
    return {
      title: `${space.cover.name} · 附近森林`,
      path: `/pages/space/index?${param}`,
    };
  },

  onShareTimeline() {
    const space = this.data.space;
    return {
      title: space ? `${space.cover.name} · ${space.cover.tagline || '在附近森林生长'}` : '附近森林',
    };
  },
});
