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

function buildChannelModalData(ch) {
  const isSph = ch.platform === 'wechat_channels' && /^sph/i.test(ch.handle || '');
  const copyValue = (ch.handle && !isSph) ? ch.handle : ch.displayName || ch.name;
  const copyLabel = (ch.handle && !isSph)
    ? `复制账号：${ch.handle}`
    : `复制${ch.platformLabel}名称`;
  let linkLabel = `复制${ch.platformLabel}链接`;
  if (ch.isWechatArticle) linkLabel = ch.articleTitle || articleActionLabel();
  else if (ch.platform === 'xiaoyuzhou') linkLabel = '复制收听链接';
  else if (ch.platform === 'website') linkLabel = '复制网址';
  return {
    ...ch,
    copyValue,
    copyLabel,
    linkLabel,
  };
}

function canOpenVideoChannel(ch) {
  return ch.platform === 'wechat_channels' && ch.channelsFinderId && typeof wx.openChannelsUserProfile === 'function';
}

function articleActionLabel() {
  return typeof wx.openOfficialAccountArticle === 'function' ? '读代表文章' : '复制文章链接';
}

function miniappChannelAction(ch) {
  if (canOpenVideoChannel(ch)) return '看视频号';
  if (ch.qrUrl) return '查看二维码';
  if (!ch.url) return '查看名片';
  if (ch.isWechatArticle) return articleActionLabel();
  return ch.platform === 'xiaoyuzhou' ? '获取收听链接' : '获取链接';
}

function hydrateChannels(rawChannels) {
  return (Array.isArray(rawChannels) ? rawChannels : []).map((ch) => ({
    ...ch,
    actionLabel: miniappChannelAction(ch),
    appHint: !ch.qrUrl && (ch.platform === 'wechat_mp' || ch.platform === 'wechat_channels')
      ? `复制后，在微信「搜一搜」中查找${ch.platformLabel}。`
      : ch.appHint,
  }));
}

Page({
  data: {
    slugOrId: '',
    loading: true,
    notFound: false,
    space: null,
    themeStyle: themeVarsStyle(DEFAULT_THEME),
    expandedMap: {},
    showChannelDir: false,
    channelFromDir: false,
    activeChannel: null,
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

      const hydrated = {
        ...space,
        cover: { ...space.cover, channels: hydrateChannels(space.cover.channels) },
        chapters,
      };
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

  onNoop() {},

  copyWithGuide(value, title, modalTitle, content) {
    wx.setClipboardData({
      data: String(value),
      success() {
        wx.showModal({
          title: modalTitle || '已复制',
          content: content || `${title || ''}\n已复制到剪贴板。`,
          showCancel: false,
          confirmText: '知道了',
        });
      },
    });
  },

  openWechatArticle(url, title) {
    if (!url) return;
    if (typeof wx.openOfficialAccountArticle === 'function') {
      wx.openOfficialAccountArticle({
        url,
        fail: () => {
          this.copyWithGuide(
            url,
            title,
            '已复制公众号文章链接',
            '当前微信版本暂未直接拉起文章。已复制链接，可粘贴到任意微信聊天框打开阅读。',
          );
        },
      });
      return;
    }
    this.copyWithGuide(
      url,
      title,
      '已复制公众号文章链接',
      '当前微信版本暂不支持小程序内直开公众号文章。已复制链接，粘贴到微信聊天框即可打开。',
    );
  },

  onOpenAllChannels() {
    this.setData({ showChannelDir: true, activeChannel: null, channelFromDir: false });
  },

  onBackToChannelDir() {
    this.setData({ showChannelDir: true, activeChannel: null, channelFromDir: false });
  },

  onTapChannel(e) {
    const ds = e.currentTarget.dataset || {};
    const idx = Number(ds.index);
    const fromDir = ds.from === 'dir';
    const channels = (this.data.space && this.data.space.cover && this.data.space.cover.channels) || [];
    const ch = channels[idx];
    if (!ch) return;
    // 视频号双轨：同主体/关联号直接拉起原生主页，非同主体自动滑出二维码名片抽屉零报错兜底
    if (canOpenVideoChannel(ch)) {
      wx.openChannelsUserProfile({
        finderUserName: ch.channelsFinderId,
        fail: () => {
          this.setData({ activeChannel: buildChannelModalData(ch), showChannelDir: false, channelFromDir: fromDir });
        },
      });
      return;
    }
    // 标题始终直达文章，账号行则优先展示二维码。
    if ((ds.from === 'article' || !ch.qrUrl) && ch.isWechatArticle && ch.url) {
      this.openWechatArticle(ch.url, ch.articleTitle || ch.name);
      return;
    }
    this.setData({ activeChannel: buildChannelModalData(ch), showChannelDir: false, channelFromDir: fromDir });
  },

  onCloseChannelSheet() {
    this.setData({ showChannelDir: false, activeChannel: null, channelFromDir: false });
  },

  onOpenActiveChannelArticle() {
    const ch = this.data.activeChannel;
    if (!ch || !ch.url) return;
    this.openWechatArticle(ch.url, ch.articleTitle || ch.name);
  },

  onCopyActiveChannelHandle() {
    const ch = this.data.activeChannel;
    if (!ch || !ch.copyValue) return;
    wx.setClipboardData({
      data: String(ch.copyValue),
      success() {
        wx.showToast({ title: '已复制', icon: 'success' });
      },
    });
  },

  onCopyActiveChannelUrl() {
    const ch = this.data.activeChannel;
    if (!ch || !ch.url) return;
    this.copyWithGuide(ch.url, ch.name, `已复制${ch.platformLabel}链接`, ch.appHint || '请切到对应 App 或浏览器粘贴打开。');
  },

  onTapWork(e) {
    const ds = e.currentTarget.dataset || {};
    const url = String(ds.url || '').trim();
    const title = String(ds.title || '').trim();
    const img = String(ds.img || '').trim();
    const wechat = String(ds.wechat || '').trim();
    const isWxArticle = ds.wxarticle === '1';
    const platform = String(ds.platform || '').trim();

    if (isWxArticle && url) {
      this.openWechatArticle(url, title);
      return;
    }
    if (!url && wechat) {
      if (img) {
        this.setData({
          activeChannel: buildChannelModalData({
            id: `wx_${title}`,
            platform: 'wechat_mp',
            platformLabel: '公众号',
            displayName: wechat,
            name: wechat,
            handle: null,
            note: title,
            url: null,
            qrUrl: img,
            isWechatArticle: false,
            channelsFinderId: null,
            appHint: '长按上方海报二维码可直达公众号，或复制名称在微信顶部「搜一搜」关注。',
          }),
        });
        return;
      }
      this.copyWithGuide(wechat, title, '已复制公众号名称', `已复制「${wechat}」，回到微信顶部「搜一搜」粘贴即可关注。`);
      return;
    }
    if (url) {
      const hint = platform
        ? `微信内无法直接打开外部平台链接。已复制${platform}链接，请切到${platform} App 或手机浏览器打开。`
        : '微信内暂不支持直接打开外部网页。已为你复制链接，切到手机浏览器粘贴即可打开。';
      this.copyWithGuide(url, title, `已复制${platform || '作品'}链接`, `${title}\n${hint}`);
      return;
    }
    if (img) {
      wx.previewImage({ urls: [img], current: img });
    }
  },

  onConsultActivity(e) {
    const ds = e.currentTarget.dataset || {};
    const title = String(ds.title || '这项活动').trim();
    const anchor = String(ds.anchor || '').trim();
    const space = this.data.space;
    if (!space) return;
    const baseUrl = space.webFullUrl || `${config.siteUrl}/space/${encodeURIComponent(space.id || '')}`;
    const webUrl = anchor ? `${baseUrl}#${anchor}` : baseUrl;
    const wechat = space.ending && space.ending.contacts && space.ending.contacts.wechat;
    const itemList = [];
    const actions = [];
    if (wechat) {
      itemList.push(`复制主理人微信（${wechat}）`);
      actions.push('wechat');
    }
    itemList.push('复制网页报名/咨询直达链接');
    actions.push('web');
    itemList.push('查看页面底部联系方式');
    actions.push('connect');
    wx.showActionSheet({
      itemList,
      success: ({ tapIndex }) => {
        const act = actions[tapIndex];
        if (act === 'wechat' && wechat) {
          this.copyWithGuide(wechat, title, '已复制主理人微信号', `请打开微信添加「${wechat}」，备注「${title}」即可报名或咨询。`);
        } else if (act === 'web') {
          this.copyWithGuide(webUrl, title, '已复制报名直达链接', `请切到手机浏览器粘贴打开，即可在线提交「${title}」的报名或咨询表单。`);
        } else if (act === 'connect') {
          wx.pageScrollTo({ selector: '#connect', duration: 320 });
        }
      },
    });
  },

  onTapLearning(e) {
    const ds = e.currentTarget.dataset || {};
    const url = String(ds.url || '').trim();
    const title = String(ds.title || '').trim();
    const isWxArticle = ds.wxarticle === '1';
    if (!url) return;
    if (isWxArticle) {
      this.openWechatArticle(url, title);
      return;
    }
    this.copyWithGuide(url, title, '已复制推荐链接', `${title}\n已复制到剪贴板，可在浏览器或对应 App 中打开。`);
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
