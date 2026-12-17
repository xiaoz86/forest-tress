const { config, copyLinkWithToast, requestMiniapp } = require('../../utils/api.js');

const MOOD_INK = {
  forest: {
    text: '#33604a',
    rule: '#6b8f5e',
    wash: 'linear-gradient(152deg, rgba(122,166,112,0.30) 0%, rgba(168,201,160,0.13) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#1d3529 0%,#3f6350 52%,#93a98c 100%)',
  },
  daily: {
    text: '#2f5c70',
    rule: '#7ba7bc',
    wash: 'linear-gradient(152deg, rgba(118,171,196,0.30) 0%, rgba(180,212,224,0.13) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#1b2f3a 0%,#3d6070 52%,#9db8c4 100%)',
  },
  emotion: {
    text: '#3b5170',
    rule: '#738faa',
    wash: 'linear-gradient(152deg, rgba(112,142,178,0.28) 0%, rgba(178,196,218,0.12) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#20293a 0%,#465a72 52%,#a3b2c4 100%)',
  },
  care: {
    text: '#8a5334',
    rule: '#dcaf96',
    wash: 'linear-gradient(152deg, rgba(226,169,132,0.34) 0%, rgba(240,212,190,0.14) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#3a2418 0%,#8a5334 52%,#dcbba0 100%)',
  },
  healing: {
    text: '#41652f',
    rule: '#8fb573',
    wash: 'linear-gradient(152deg, rgba(150,190,116,0.30) 0%, rgba(196,220,172,0.13) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#1e3319 0%,#41652f 52%,#a8c295 100%)',
  },
  body: {
    text: '#3f5b53',
    rule: '#8aa09a',
    wash: 'linear-gradient(152deg, rgba(126,160,150,0.30) 0%, rgba(184,206,198,0.13) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#1e2b27 0%,#3f5b53 52%,#a0b3ab 100%)',
  },
  kindness: {
    text: '#8b4644',
    rule: '#cf9087',
    wash: 'linear-gradient(152deg, rgba(212,138,128,0.30) 0%, rgba(236,196,188,0.13) 40%, transparent 70%)',
    cover: 'linear-gradient(165deg,#3a1e1d 0%,#8b4644 52%,#d8aaa4 100%)',
  },
  sleep: {
    text: '#26485c',
    rule: '#4a6b7d',
    wash: 'linear-gradient(152deg, rgba(58,102,126,0.34) 0%, rgba(140,176,192,0.15) 40%, transparent 72%)',
    cover: 'linear-gradient(180deg,#04060a 0%,#04060a 52%,#0d1c24 58%,#1b333f 82%,#2a4b59 100%)',
  },
};

const GLYPH_MAP = {
  'walk-in': '入',
  'mindful-life': '常',
  emotion: '绪',
  'self-care': '柔',
  'inner-freedom': '松',
  sleep: '眠',
  ambient: '声',
  'solar-terms': '候',
};

const KIND_GROUPS = [
  {
    kind: 'guided',
    eyebrow: 'Guided',
    title: '引导冥想',
    note: '有人声带着走。随时挑一段，按自己的节奏听。',
  },
  {
    kind: 'program',
    eyebrow: 'Program',
    title: '睡眠-系列',
    note: '有次序的一整段旅程。一周一周走，不急着走完。',
  },
  {
    kind: 'ambient',
    eyebrow: 'Ambient',
    title: '声音',
    note: '没有引导。手碟、颂钵、雨声，放着就好。',
  },
  {
    kind: 'film',
    eyebrow: 'Seeing',
    title: '看见',
    note: '用影像看人和世界。人物、自然、练习、创作、节气、社区纪录。',
  },
];

function buildGroveGroups(categories, tracks) {
  const counts = {};
  for (const t of tracks) {
    if (!t || !t.categoryId) continue;
    counts[t.categoryId] = (counts[t.categoryId] || 0) + 1;
  }

  const groups = [];
  for (const group of KIND_GROUPS) {
    const rawItems = categories.filter(c => (c.kind || 'guided') === group.kind);
    if (rawItems.length === 0) continue;
    const wide = group.kind !== 'film' && rawItems.length === 1;
    const isFilm = group.kind === 'film';
    const items = rawItems.map(cat => {
      const moodKey = cat.mood && MOOD_INK[cat.mood] ? cat.mood : 'forest';
      const ink = MOOD_INK[moodKey];
      const count = counts[cat.id] || 0;
      const countText = count > 0
        ? (isFilm ? `${count} 支影片` : `${count} 段声音`)
        : (isFilm ? '影像开放中' : '声音开放中');
      return {
        ...cat,
        glyph: GLYPH_MAP[cat.id] || '声',
        inkText: ink.text,
        inkRule: ink.rule,
        inkWash: ink.wash,
        coverFallback: ink.cover,
        isSleepMood: moodKey === 'sleep',
        countText,
        wide,
      };
    });
    groups.push({
      ...group,
      wide,
      items,
    });
  }
  return groups;
}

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
    eyebrow: 'Sounds of the Forest',
    titleClean: '走入正念，把注意力带回当下',
    description: '从走入正念开始，让声音与影像带你回到此刻。',
    viewMode: 'grove',
    groveGroups: [],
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
      const groveGroups = buildGroveGroups(categories, allTracks);
      const rawTitle = d.title || '走入正念，把注意力带回当下';
      const titleClean = rawTitle.replace(/\n/g, '');
      const currentCatId = this.data.activeCategoryId || (categories[0] && categories[0].id) || '';

      this.setData({
        loading: false,
        siteUrl: d.siteUrl || `${config.siteUrl}/meditations`,
        eyebrow: 'Sounds of the Forest',
        titleClean,
        description: d.description || '从走入正念开始，让声音与影像带你回到此刻。',
        groveGroups,
        categories,
        allTracks,
      }, () => {
        if (this.data.viewMode === 'detail' && currentCatId) {
          this.selectCategory(currentCatId, false);
        }
      });
    } catch {
      this.setData({
        loading: false,
        errorNote: '暂未获取到林间正念内容，请确认云函数已部署或下拉重试。',
      });
    }
  },

  selectCategory(catId, switchToDetail = true) {
    const { categories, allTracks } = this.data;
    const cat = categories.find(c => c.id === catId) || categories[0] || null;
    const activeId = cat ? cat.id : '';
    const visibleTracks = allTracks.filter(t => t.categoryId === activeId);
    const nextData = {
      activeCategoryId: activeId,
      activeCategory: cat,
      visibleTracks,
    };
    if (switchToDetail) {
      nextData.viewMode = 'detail';
    }
    this.setData(nextData, () => {
      if (switchToDetail) {
        wx.pageScrollTo({ scrollTop: 0, duration: 220 });
      }
    });
  },

  onOpenCategory(e) {
    const id = e.currentTarget.dataset.id;
    if (id) this.selectCategory(id, true);
  },

  onSelectCategory(e) {
    const id = e.currentTarget.dataset.id;
    if (id) this.selectCategory(id, true);
  },

  onBackToGrove() {
    this.setData({ viewMode: 'grove' }, () => {
      wx.pageScrollTo({ scrollTop: 0, duration: 220 });
    });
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

  onOpenXiaoya() {
    wx.navigateTo({ url: '/pages/xiaoya/index?from=%2Fmeditations' });
  },

  onShareAppMessage() {
    return {
      title: '附近森林 · 声音林与二十四节气影像',
      path: '/pages/meditations/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 走入正念，把注意力带回当下',
    };
  },
});
