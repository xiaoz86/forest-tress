const {
  DEFAULT_THEME,
  FALLBACK_SPACE_MAP,
  SHARE_IMAGE_URL,
  cleanPlaceholderText,
  config,
  fetchShareAvatarPath,
  formatDateTime,
  openExternalWeb,
  requestMiniapp,
  themeVarsStyle,
} = require('../../utils/api.js');

const MODE_LABELS = {
  online: '线上',
  offline: '线下',
  both: '线上与线下',
};

function cleanFold(fold) {
  if (!fold || typeof fold !== 'object') return null;
  const head = cleanPlaceholderText(fold.head);
  const more = cleanPlaceholderText(fold.more);
  if (!head && !more) return null;
  return {
    head: head || more,
    more: head ? more : null,
  };
}

function cleanKeywordsLine(rawLine, name, city) {
  const s = cleanPlaceholderText(rawLine);
  if (!s) return '';
  const nameLower = (name || '').trim().toLowerCase();
  const cityLower = (city || '').trim().toLowerCase();
  const parts = s.split('·').map(p => cleanPlaceholderText(p)).filter(Boolean);
  const nonMeta = parts.filter((p) => {
    const low = p.toLowerCase();
    return (!nameLower || low !== nameLower) && (!cityLower || low !== cityLower);
  });
  const kept = nonMeta.length > 0 ? nonMeta : parts;
  return kept.join(' · ');
}

function sanitizeSpace(space) {
  if (!space || !space.cover) return null;
  const coverName = cleanPlaceholderText(space.cover.name) || '一位森林成员';
  const coverCity = cleanPlaceholderText(space.cover.city);
  const tagline = cleanPlaceholderText(space.cover.tagline);
  const taglineLines = (space.cover.taglineLines || []).map(cleanPlaceholderText).filter(Boolean);
  const nowLine = cleanPlaceholderText(space.cover.nowLine);
  const keywordsLine = cleanKeywordsLine(space.cover.keywordsLine, coverName, coverCity);
  const coverRecent = cleanPlaceholderText(space.cover.coverRecent) || null;
  const roles = (space.cover.roles || []).map(cleanPlaceholderText).filter(Boolean);

  const chapters = (space.chapters || []).map((ch) => {
    if (ch.id === 'path') {
      return {
        ...ch,
        topicsLine: ch.topicsLine || (Array.isArray(ch.topics) ? ch.topics.join('、') : ''),
      };
    }
    if (ch.id === 'knowing') {
      return {
        ...ch,
        pathTitle: cleanPlaceholderText(ch.pathTitle) || null,
        doingFold: cleanFold(ch.doingFold),
        pathBody: cleanFold(ch.pathBody),
        createBeauty: cleanPlaceholderText(ch.createBeauty) || null,
      };
    }
    if (ch.id !== 'offer') return ch;
    const events = (ch.events || []).map((ev) => ({
      ...ev,
      timeText: formatDateTime(ev.startsAt),
      modeLabel: MODE_LABELS[ev.mode] || '线上',
    }));
    const longTerm = (ch.longTerm || []).map(w => ({ ...w }));
    const offerRaw = (ch.offerRaw || []).map(cleanPlaceholderText).filter(Boolean);
    return { ...ch, offerRaw, events, longTerm };
  });

  const shareObj = space.share || {};
  const slug = shareObj.slug || '';
  const isProfileOnly = space.kind === 'profile' && !slug;
  const fallbackWebUrl = slug
    ? `${config.siteUrl}/@${encodeURIComponent(slug)}`
    : isProfileOnly
      ? `${config.siteUrl}/creators/${encodeURIComponent(space.id || '')}`
      : `${config.siteUrl}/space/${encodeURIComponent(space.id || '')}`;
  const webFullUrl = isProfileOnly ? fallbackWebUrl : (shareObj.webUrl || fallbackWebUrl);
  const webDisplayUrl = webFullUrl.replace(/^https?:\/\//, '');

  const rawEnding = space.ending || {};
  const ending = {
    ...rawEnding,
    seed: cleanPlaceholderText(rawEnding.seed) || null,
    story: cleanPlaceholderText(rawEnding.story) || null,
    seeking: cleanPlaceholderText(rawEnding.seeking) || null,
  };

  return {
    ...space,
    cover: {
      ...space.cover,
      name: coverName,
      city: coverCity,
      tagline,
      taglineLines,
      nowLine,
      keywordsLine,
      coverRecent,
      roles,
      roleLine: roles.join(' · '),
      channels: hydrateChannels(space.cover.channels),
    },
    ending,
    webFullUrl,
    webDisplayUrl,
    chapters,
  };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chars = Array.from(clean);
  const lines = [];
  let line = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      if (lines.length + 1 >= maxLines) {
        let trimmed = line;
        while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1);
        }
        lines.push(`${trimmed}…`);
        return lines;
      }
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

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
    idParam: '',
    slugParam: '',
    anchorParam: '',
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
    this.shareImageUrl = '';
    this._shareRenderSeq = 0;
    this._anchorScrolled = false;
    const idParam = decodeURIComponent((options && options.id) || '').trim();
    const slugParam = decodeURIComponent((options && options.slug) || '').trim();
    const anchorParam = decodeURIComponent((options && options.anchor) || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const slugOrId = idParam || slugParam;
    this.setData({ slugOrId, idParam, slugParam, anchorParam });
    const channel = this.getOpenerEventChannel && this.getOpenerEventChannel();
    if (channel && channel.once) {
      channel.once('creatorCover', ({ cover, theme }) => {
        if (!this.data.loading) return;
        this.updateNavigation(cover.name, theme.bg);
        this.setData({ space: { cover }, themeStyle: themeVarsStyle({ ...DEFAULT_THEME, ...theme }) });
      });
    }
    this.loadSpace();
  },

  onPullDownRefresh() {
    if (this.data.loading) return wx.stopPullDownRefresh();
    this.loadSpace().finally(() => wx.stopPullDownRefresh());
  },

  async loadSpace() {
    const { slugOrId: key, idParam, slugParam } = this.data;
    if (!key) {
      this.setData({ loading: false, notFound: true });
      return;
    }

    // 首屏只沿用刚点开的封面。简版个人页只在离线且没有远端数据时使用。
    let raw;
    try {
      const res = await requestMiniapp(`/api/miniapp/space/${encodeURIComponent(key)}`);
      raw = res.data;
    } catch (err) {
      if (![401, 403, 404].includes(err.status)) {
        if (this.data.space && !this.data.loading) return;
        raw = FALLBACK_SPACE_MAP[key] || FALLBACK_SPACE_MAP[slugParam] || FALLBACK_SPACE_MAP[idParam];
      }
    }

    const hydrated = sanitizeSpace(raw);
    if (!hydrated) {
      this.updateNavigation('', DEFAULT_THEME.bg);
      this.setData({ loading: false, notFound: true, space: null });
      return;
    }

    const theme = { ...DEFAULT_THEME, ...hydrated.theme };
    this.updateNavigation(hydrated.cover.name, theme.bg);
    const seq = ++this._shareRenderSeq;
    this.setData({
      loading: false,
      notFound: false,
      space: hydrated,
      themeStyle: themeVarsStyle(theme),
    }, () => {
      this.renderShareCard(hydrated, theme, '', seq);
      this.scrollToAnchorIfNeeded();
      if (hydrated.cover && hydrated.cover.avatarUrl) {
        fetchShareAvatarPath(hydrated.cover.avatarUrl).then((localAvatarPath) => {
          if (localAvatarPath && this._shareRenderSeq === seq) {
            this.renderShareCard(hydrated, theme, localAvatarPath, seq);
          }
        });
      }
    });
  },

  scrollToAnchorIfNeeded() {
    const anchor = this.data.anchorParam;
    if (!anchor || this._anchorScrolled) return;
    setTimeout(() => {
      if (this._anchorScrolled) return;
      const query = wx.createSelectorQuery().in(this);
      query.select(`#${anchor}`).boundingClientRect();
      query.selectViewport().scrollOffset();
      query.exec((res) => {
        const rect = res && res[0];
        const viewport = res && res[1];
        if (!rect || !viewport) return;
        this._anchorScrolled = true;
        wx.pageScrollTo({
          scrollTop: Math.max(0, rect.top + viewport.scrollTop - 24),
          duration: 320,
        });
      });
    }, 80);
  },

  renderShareCard(space, theme, avatarLocalPath = '', seq = 0) {
    if (!space || !space.cover) return;
    const tk = { ...DEFAULT_THEME, ...(theme || {}) };
    const query = wx.createSelectorQuery().in(this);
    query.select('#shareCardCanvas').fields({ node: true, size: true }).exec((res) => {
      const node = res && res[0] && res[0].node;
      if (!node) return;
      if (seq && this._shareRenderSeq !== seq) return;

      const drawCardWith = (loadedImg) => {
        if (seq && this._shareRenderSeq !== seq) return;
        try {
          const W = 300;
          const H = 240;
          const SCALE = 2;
          node.width = W * SCALE;
          node.height = H * SCALE;
          const ctx = node.getContext('2d');
          if (!ctx) return;
          ctx.save();
          ctx.scale(SCALE, SCALE);

          // 背景与顶部主题细线（去掉重复眉标行，顶部留白直入主题）
          ctx.fillStyle = tk.bg;
          ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = tk.accent;
          ctx.fillRect(0, 0, W, 3);

          // 右侧人物同心圆头像区
          const CX = 236;
          const CY = 78;
          const R = 36;

          ctx.save();
          ctx.strokeStyle = tk.line;
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(CX, CY, 58, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 0.78;
          ctx.beginPath();
          ctx.arc(CX, CY, 46, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = tk.accent;
          ctx.globalAlpha = 0.4;
          for (const ang of [-0.75, 2.45]) {
            ctx.beginPath();
            ctx.arc(CX + Math.cos(ang) * 46, CY + Math.sin(ang) * 46, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = tk.accentSoft;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(CX, CY, 40, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // 头像外框环
          ctx.fillStyle = tk.cover === 'dark' ? tk.sheet : tk.accent;
          ctx.beginPath();
          ctx.arc(CX, CY, 37.5, 0, Math.PI * 2);
          ctx.fill();

          const glyph = space.cover.glyph || Array.from(space.cover.name || '树')[0] || '树';
          if (loadedImg && loadedImg.width > 0 && loadedImg.height > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(CX, CY, R, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();

            const iw = loadedImg.width;
            const ih = loadedImg.height;
            const side = Math.min(iw, ih);
            const fx = (space.cover.focus && Number.isFinite(space.cover.focus.x) ? space.cover.focus.x : 50) / 100;
            const fy = (space.cover.focus && Number.isFinite(space.cover.focus.y) ? space.cover.focus.y : 38) / 100;
            const sx = Math.max(0, Math.min(iw - side, iw * fx - side / 2));
            const sy = Math.max(0, Math.min(ih - side, ih * fy - side / 2));
            ctx.drawImage(loadedImg, sx, sy, side, side, CX - R, CY - R, R * 2, R * 2);
            ctx.restore();

            ctx.strokeStyle = '#fffdf8';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(CX, CY, R, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = tk.accentSoft;
            ctx.beginPath();
            ctx.arc(CX, CY, R, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = tk.line;
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.fillStyle = tk.accentText || tk.accent;
            ctx.font = '600 25px "Songti SC", "PingFang SC", serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(glyph, CX, CY + 1);
          }

          // 左侧文字排版：姓名 + 城市（基线 y=48，严控 x: 22..182 不碰右侧圆环）
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = tk.ink;
          ctx.font = '600 24px "Songti SC", "PingFang SC", serif';
          const rawName = space.cover.name || '附近森林创造者';
          let nameText = rawName;
          const maxNameW = space.cover.city ? 124 : 158;
          if (ctx.measureText(nameText).width > maxNameW) {
            const chars = Array.from(rawName);
            let cut = chars.length - 1;
            while (cut > 1 && ctx.measureText(`${chars.slice(0, cut).join('')}…`).width > maxNameW) {
              cut -= 1;
            }
            nameText = `${chars.slice(0, cut).join('')}…`;
          }
          ctx.fillText(nameText, 22, 48);
          const drawnNameW = ctx.measureText(nameText).width;

          if (space.cover.city) {
            ctx.fillStyle = tk.meta;
            ctx.font = '400 11.5px -apple-system, "PingFang SC", sans-serif';
            ctx.fillText(space.cover.city, Math.min(22 + drawnNameW + 8, 152), 47);
          }

          // 简介语（最多 3 行，最大宽度 158px，不碰右侧头像区）
          const introRaw = (space.cover.taglineLines || []).join('')
            || space.cover.tagline
            || space.cover.nowLine
            || space.cover.keywordsLine
            || '在附近森林，看见作品背后真实的人。';
          ctx.fillStyle = tk.inkSoft;
          ctx.font = '400 12.5px -apple-system, "PingFang SC", sans-serif';
          ctx.textBaseline = 'top';
          const lines = wrapTextLines(ctx, introRaw, 158, 3);
          lines.forEach((ln, idx) => {
            ctx.fillText(ln, 22, 66 + idx * 18.5);
          });

          // 角色/关注标签胶囊（位于头像圆底下方）
          const chips = (space.cover.roles && space.cover.roles.length
            ? space.cover.roles
            : (space.cover.keywordsLine ? space.cover.keywordsLine.split('·').map(x => x.trim()).filter(Boolean) : []))
            .slice(0, 3);
          let chipX = 22;
          const chipY = 144;
          ctx.font = '500 10.5px -apple-system, "PingFang SC", sans-serif';
          for (const rawChip of chips) {
            const chipLabel = rawChip.length > 11 ? `${rawChip.slice(0, 10)}…` : rawChip;
            const tw = ctx.measureText(chipLabel).width;
            const pw = tw + 16;
            if (chipX + pw > 278) break;
            ctx.fillStyle = tk.accentSoft;
            drawRoundedRect(ctx, chipX, chipY, pw, 22, 11);
            ctx.fill();
            ctx.fillStyle = tk.accentText || tk.accent;
            ctx.textBaseline = 'middle';
            ctx.fillText(chipLabel, chipX + 8, chipY + 11);
            chipX += pw + 6;
          }

          // 底部专属纸幅
          ctx.fillStyle = tk.sheet;
          ctx.fillRect(0, 190, W, 50);
          ctx.fillStyle = tk.sheetSoft || tk.sheetInk;
          ctx.font = '400 11px -apple-system, "PingFang SC", sans-serif';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';
          ctx.fillText('附近森林 · 创造者森林', 22, 215);

          ctx.fillStyle = tk.sheetInk;
          ctx.font = '600 11.5px -apple-system, "PingFang SC", sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText('进入个人页 →', 278, 215);
          ctx.restore();

          wx.canvasToTempFilePath({
            canvas: node,
            destWidth: W * SCALE,
            destHeight: H * SCALE,
            fileType: 'png',
            success: (fileRes) => {
              if (seq && this._shareRenderSeq !== seq) return;
              if (fileRes && fileRes.tempFilePath) {
                this.shareImageUrl = fileRes.tempFilePath;
              }
            },
          });
        } catch (err) {
          console.warn('[NearbyForest] renderShareCard skipped', err);
        }
      };

      if (avatarLocalPath) {
        try {
          const img = node.createImage();
          img.onload = () => {
            if (seq && this._shareRenderSeq !== seq) return;
            drawCardWith(img);
          };
          img.onerror = () => {
            if (seq && this._shareRenderSeq !== seq) return;
            drawCardWith(null);
          };
          img.src = avatarLocalPath;
          return;
        } catch {
          // 回退首字圆章绘制
        }
      }
      drawCardWith(null);
    });
  },

  updateNavigation(name, bg) {
    // 返回后才到达的页面数据不能覆盖当前页面的导航栏。
    const pages = getCurrentPages();
    if (pages[pages.length - 1] !== this) return;
    wx.setNavigationBarTitle({ title: name ? `${name} · 个人页` : '个人页' });
    wx.setNavigationBarColor({
      frontColor: '#000000',
      backgroundColor: /^#[0-9a-f]{6}$/i.test(bg) ? bg : DEFAULT_THEME.bg,
    });
  },

  onToggleMore(e) {
    const { key } = e.currentTarget.dataset;
    if (!key) return;
    this.setData({
      [`expandedMap.${key}`]: !this.data.expandedMap[key],
    });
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
    if (canOpenVideoChannel(ch)) {
      wx.openChannelsUserProfile({
        finderUserName: ch.channelsFinderId,
        fail: () => {
          this.setData({ activeChannel: buildChannelModalData(ch), showChannelDir: false, channelFromDir: fromDir });
        },
      });
      return;
    }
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
    openExternalWeb({
      url: ch.url,
      title: ch.name,
      modalTitle: `已复制${ch.platformLabel}链接`,
      subtitle: ch.appHint || '请切到对应 App 或手机浏览器粘贴打开。',
    });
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
      openExternalWeb({
        url,
        title,
        modalTitle: `已复制${platform || '作品'}链接`,
        subtitle: platform
          ? `微信内无法直接打开外部平台链接。已复制${platform}链接，请切到${platform} App 或手机浏览器打开。`
          : '微信内暂不支持直接打开外部网页。已为你复制链接，切到手机浏览器粘贴即可打开。',
      });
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
          wx.setClipboardData({
            data: String(wechat),
            success() {
              wx.showModal({
                title: '已复制主理人微信号',
                content: `请打开微信添加「${wechat}」，备注「${title}」即可报名或咨询。`,
                showCancel: false,
                confirmText: '知道了',
              });
            },
          });
        } else if (act === 'web') {
          openExternalWeb({
            url: webUrl,
            title,
            modalTitle: '已复制报名直达链接',
            subtitle: `请切到手机浏览器粘贴打开，即可在线提交「${title}」的报名或咨询表单。`,
          });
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
    openExternalWeb({
      url,
      title,
      modalTitle: '已复制推荐链接',
      subtitle: '已复制到剪贴板，可在手机浏览器或对应 App 中打开。',
    });
  },

  onPhotoError(e) {
    if (this.data.space && e.currentTarget.dataset.src === this.data.space.cover.avatarUrl) {
      this.setData({ 'space.cover.avatarUrl': null });
    }
  },

  onOpenWebSpace() {
    const space = this.data.space;
    if (!space || !space.webFullUrl) return;
    openExternalWeb({
      url: space.webFullUrl,
      displayUrl: space.webDisplayUrl,
      title: `${space.cover.name} 的附近森林个人页`,
      subtitle: '微信内暂不支持直接拉起外部浏览器。已为你复制 TA 的个人页网址，切到手机浏览器粘贴即可打开完整版。',
    });
  },

  onBackCreators() {
    wx.switchTab({ url: '/pages/creators/index' });
  },

  onShareAppMessage() {
    const space = this.data.space;
    if (!space || !space.cover || this.data.loading) {
      return {
        title: '附近森林 · 创造者森林',
        path: '/pages/creators/index',
        imageUrl: SHARE_IMAGE_URL,
      };
    }
    const queryParts = [];
    if (space.id) queryParts.push(`id=${encodeURIComponent(space.id)}`);
    if (space.share && space.share.slug) {
      queryParts.push(`slug=${encodeURIComponent(space.share.slug)}`);
    }
    return {
      title: `${space.cover.name} · 个人页`,
      path: `/pages/space/index?${queryParts.join('&')}`,
      imageUrl: this.shareImageUrl || SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    const space = this.data.space;
    return {
      title: space && space.cover ? `${space.cover.name} · 个人页` : '附近森林',
      imageUrl: this.shareImageUrl || SHARE_IMAGE_URL,
    };
  },
});
