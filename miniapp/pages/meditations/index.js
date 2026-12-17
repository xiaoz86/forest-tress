const { config, copyLinkWithToast, requestMiniapp } = require('../../utils/api.js');

function formatSeconds(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const total = Math.floor(sec);
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

Page({
  data: {
    loading: true,
    errorNote: '',
    siteUrl: `${config.siteUrl}/meditations`,
    eyebrow: '林间呼吸',
    title: '走入正念，把注意力带回当下',
    description: '从走入正念开始，让声音与影像带你回到此刻。',
    categories: [],
    allTracks: [],
    activeCategoryId: '',
    activeCategory: null,
    visibleTracks: [],
    playingTrack: null,
    isPlaying: false,
    isLoop: false,
    currentTime: 0,
    duration: 0,
    currentTimeText: '00:00',
    durationText: '00:00',
    progressPercent: 0,
    loadedFilms: {},
  },

  audioCtx: null,

  onLoad() {
    this.initAudio();
    this.loadMeditations();
  },

  onUnload() {
    if (this.audioCtx) {
      this.audioCtx.stop();
      this.audioCtx.destroy();
      this.audioCtx = null;
    }
  },

  onPullDownRefresh() {
    this.loadMeditations().finally(() => wx.stopPullDownRefresh());
  },

  initAudio() {
    const ctx = wx.createInnerAudioContext();
    ctx.obeyMuteSwitch = false;
    ctx.onPlay(() => this.setData({ isPlaying: true }));
    ctx.onPause(() => this.setData({ isPlaying: false }));
    ctx.onStop(() => this.setData({ isPlaying: false }));
    ctx.onEnded(() => {
      if (this.data.isLoop && this.data.playingTrack) {
        ctx.seek(0);
        ctx.play();
      } else {
        this.setData({ isPlaying: false, currentTime: 0, progressPercent: 0, currentTimeText: '00:00' });
      }
    });
    ctx.onTimeUpdate(() => {
      const current = ctx.currentTime || 0;
      const total = ctx.duration || 0;
      this.setData({
        currentTime: current,
        duration: total,
        currentTimeText: formatSeconds(current),
        durationText: formatSeconds(total),
        progressPercent: total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0,
      });
    });
    ctx.onError(() => {
      this.setData({ isPlaying: false });
      wx.showToast({ title: '音频加载失败，请稍后重试', icon: 'none' });
    });
    this.audioCtx = ctx;
  },

  async loadMeditations() {
    this.setData({ loading: true, errorNote: '' });
    try {
      const res = await requestMiniapp('/api/miniapp/meditations');
      const d = res.data || {};
      const categories = d.categories || [];
      const allTracks = d.tracks || [];
      const firstId = this.data.activeCategoryId || (categories[0] && categories[0].id) || '';
      this.setData({
        loading: false,
        siteUrl: d.siteUrl || `${config.siteUrl}/meditations`,
        eyebrow: d.eyebrow || '林间呼吸',
        title: d.title || '走入正念，把注意力带回当下',
        description: d.description || '',
        categories,
        allTracks,
      }, () => this.selectCategory(firstId));
    } catch {
      this.setData({
        loading: false,
        errorNote: '暂未获取到林间正念内容，请确认云函数已部署或下拉重试。',
      });
    }
  },

  selectCategory(catId) {
    const { categories, allTracks } = this.data;
    const cat = categories.find(c => c.id === catId) || categories[0] || null;
    const activeId = cat ? cat.id : '';
    const visibleTracks = allTracks.filter(t => t.categoryId === activeId);
    this.setData({
      activeCategoryId: activeId,
      activeCategory: cat,
      visibleTracks,
    });
  },

  onSelectCategory(e) {
    const id = e.currentTarget.dataset.id;
    if (id) this.selectCategory(id);
  },

  async onTapTrack(e) {
    const track = e.currentTarget.dataset.track;
    if (!track) return;

    if (track.locked) {
      copyLinkWithToast(this.data.siteUrl, '这段陪伴营内容需在网页解锁');
      return;
    }

    if (!track.hasAudio) {
      wx.showToast({ title: '这段声音还在录制整理中', icon: 'none' });
      return;
    }

    if (this.data.playingTrack && this.data.playingTrack.id === track.id) {
      this.onTogglePlay();
      return;
    }

    wx.showLoading({ title: '准备声音...', mask: false });
    try {
      const res = await requestMiniapp('/api/miniapp/meditations', { track: track.id });
      const signedUrl = res.data && res.data.signedUrl;
      wx.hideLoading();
      if (!signedUrl) {
        wx.showToast({ title: '暂未获取到音频地址', icon: 'none' });
        return;
      }
      const isLoop = !!(this.data.activeCategory && this.data.activeCategory.kind === 'ambient') || !!track.loopable;
      this.setData({
        playingTrack: track,
        isLoop,
        currentTime: 0,
        duration: 0,
        currentTimeText: '00:00',
        durationText: '00:00',
        progressPercent: 0,
      });
      this.audioCtx.stop();
      this.audioCtx.src = signedUrl;
      this.audioCtx.loop = isLoop;
      this.audioCtx.play();
    } catch (err) {
      wx.hideLoading();
      if (err && err.status === 403) {
        copyLinkWithToast(this.data.siteUrl, '这段内容需前往完整版解锁');
      } else {
        wx.showToast({ title: '暂时无法播放，请稍后重试', icon: 'none' });
      }
    }
  },

  onTogglePlay() {
    if (!this.audioCtx || !this.data.playingTrack) return;
    if (this.data.isPlaying) {
      this.audioCtx.pause();
    } else {
      this.audioCtx.play();
    }
  },

  onToggleLoop() {
    const next = !this.data.isLoop;
    this.setData({ isLoop: next });
    if (this.audioCtx) this.audioCtx.loop = next;
  },

  onSeekChange(e) {
    if (!this.audioCtx || !this.data.duration) return;
    const pct = Number(e.detail.value || 0);
    const sec = (pct / 100) * this.data.duration;
    this.audioCtx.seek(sec);
  },

  onActivateFilm(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    this.setData({ [`loadedFilms.${id}`]: true });
  },

  onCopyProgramWeb() {
    copyLinkWithToast(this.data.siteUrl, '已复制正念频道链接');
  },

  onShareAppMessage() {
    return {
      title: '附近森林 · 林间呼吸与二十四节气影像',
      path: '/pages/meditations/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 走入正念，把注意力带回当下',
    };
  },
});
