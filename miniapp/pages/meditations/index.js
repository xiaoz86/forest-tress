const { FALLBACK_MEDITATIONS, SHARE_IMAGE_URL, config, openExternalWeb, requestMiniapp } = require('../../utils/api.js');

const DEFAULT_TITLE = '走入正念，\n把注意力带回当下';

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
    note: '选一段引导，跟着声音慢慢练习。',
  },
  {
    kind: 'program',
    eyebrow: 'Sleep Calm',
    title: '睡眠系列',
    note: '从呼吸与放松开始，按自己的节奏安顿夜晚。',
  },
  {
    kind: 'ambient',
    eyebrow: 'Ambient',
    title: '自然声景',
    note: '手碟、颂钵、雨声，静静听就好。',
  },
  {
    kind: 'film',
    eyebrow: 'Seeing',
    title: '四时静观',
    note: '跟着二十四节气画幅与导语，观察身边四季。',
  },
];

// 清洗敏感虚拟交易字段，保留完整目录并以 isWebOnly 标识官网完整系列条目
function sanitizePayload(rawCategories, rawTracks) {
  const categories = (rawCategories || []).map((c) => {
    const heroTitle = typeof c.heroTitle === 'string' && c.heroTitle.includes('陪伴营')
      ? '睡前正念放松系列'
      : (c.heroTitle || c.label);
    const cleaned = {
      ...c,
      heroTitle,
    };
    delete cleaned.priceCents;
    delete cleaned.payQrUrl;
    return cleaned;
  });

  const tracks = (rawTracks || []).filter(Boolean).map((t) => {
    const item = {
      ...t,
      isWebOnly: !!t.locked,
    };
    delete item.locked;
    return item;
  });
  return { categories, tracks };
}

function buildGroveGroups(categories, tracks) {
  const counts = {};
  const playableCounts = {};
  for (const t of tracks) {
    if (!t || !t.categoryId) continue;
    counts[t.categoryId] = (counts[t.categoryId] || 0) + 1;
    if (t.hasAudio && !t.isWebOnly) {
      playableCounts[t.categoryId] = (playableCounts[t.categoryId] || 0) + 1;
    }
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
      const playableCount = playableCounts[cat.id] || 0;
      let countText = '整理中';
      if (count > 0) {
        if (isFilm) {
          countText = `${count} 篇节气静观`;
        } else if (playableCount > 0 && playableCount < count) {
          countText = `精选 ${playableCount} 段可听 · 共 ${count} 段`;
        } else {
          countText = `${count} 段声音`;
        }
      }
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

function getBreathPhaseLabel(elapsedSec) {
  const cycleSec = elapsedSec % 12;
  if (cycleSec < 4) return `缓慢吸气（${4 - cycleSec} 秒）`;
  if (cycleSec < 6) return `轻轻停驻（${6 - cycleSec} 秒）`;
  return `柔和呼气（${12 - cycleSec} 秒）`;
}

const FALLBACK_CLEANED = sanitizePayload(FALLBACK_MEDITATIONS.categories, FALLBACK_MEDITATIONS.tracks);
const FALLBACK_GROUPS = buildGroveGroups(FALLBACK_CLEANED.categories, FALLBACK_CLEANED.tracks);

Page({
  data: {
    loading: false,
    eyebrow: 'Sounds of the Forest',
    title: DEFAULT_TITLE,
    description: FALLBACK_MEDITATIONS.description,
    viewMode: 'grove',
    groveGroups: FALLBACK_GROUPS,
    categories: FALLBACK_CLEANED.categories,
    allTracks: FALLBACK_CLEANED.tracks,
    activeCategoryId: '',
    activeCategory: null,
    visibleTracks: [],
    playingTrack: null,
    playingInk: MOOD_INK.forest.text,
    isPlaying: false,
    audioLoading: false,
    isLoop: false,
    currentTime: 0,
    duration: 0,
    currentTimeText: '00:00',
    durationText: '00:00',
    progressPercent: 0,

    breathRunning: false,
    breathSecondsLeft: 60,
    breathPhaseText: '吸气 4 秒 · 停驻 2 秒 · 呼气 6 秒',
  },

  audioCtx: null,
  playSeq: 0,
  breathTimer: null,

  onLoad() {
    if (typeof wx.setInnerAudioOption === 'function') {
      try {
        wx.setInnerAudioOption({ obeyMuteSwitch: false });
      } catch {
        // 忽略低版本基础库不支持
      }
    }
    this.loadMeditations();
  },

  onUnload() {
    this.stopBreathTimer();
    this.destroyAudioCtx();
  },

  onPullDownRefresh() {
    this.loadMeditations().finally(() => wx.stopPullDownRefresh());
  },

  stopBreathTimer() {
    if (this.breathTimer) {
      clearInterval(this.breathTimer);
      this.breathTimer = null;
    }
  },

  onToggleBreath() {
    if (this.data.breathRunning) {
      this.stopBreathTimer();
      this.setData({
        breathRunning: false,
        breathSecondsLeft: 60,
      });
      return;
    }
    let elapsed = 0;
    this.setData({
      breathRunning: true,
      breathSecondsLeft: 60,
      breathPhaseText: getBreathPhaseLabel(0),
    });
    this.stopBreathTimer();
    this.breathTimer = setInterval(() => {
      elapsed += 1;
      const left = 60 - elapsed;
      if (left <= 0) {
        this.stopBreathTimer();
        this.setData({
          breathRunning: false,
          breathSecondsLeft: 60,
          breathPhaseText: '已完成 1 分钟呼吸引导',
        });
        wx.showToast({ title: '已完成 1 分钟正念呼吸', icon: 'none' });
        return;
      }
      this.setData({
        breathSecondsLeft: left,
        breathPhaseText: getBreathPhaseLabel(elapsed),
      });
    }, 1000);
  },

  destroyAudioCtx() {
    if (!this.audioCtx) return;
    try {
      this.audioCtx.stop();
    } catch {
      // 忽略状态异常
    }
    try {
      this.audioCtx.destroy();
    } catch {
      // 忽略销毁异常
    }
    this.audioCtx = null;
  },

  startTrackPlayback(track, url, isLoop, inkText, seq) {
    if (seq !== this.playSeq) return;
    this.destroyAudioCtx();

    const ctx = wx.createInnerAudioContext();
    ctx.obeyMuteSwitch = false;
    ctx.loop = isLoop;
    ctx.autoplay = true;

    ctx.onWaiting(() => {
      if (seq !== this.playSeq) return;
      this.setData({ audioLoading: true });
    });

    ctx.onCanplay(() => {
      if (seq !== this.playSeq) return;
      if (ctx.duration > 0) {
        this.setData({
          duration: ctx.duration,
          durationText: formatSeconds(ctx.duration),
        });
      }
      if (ctx.paused) {
        try {
          ctx.play();
        } catch {
          // 忽略重复调用
        }
      }
    });

    ctx.onPlay(() => {
      if (seq !== this.playSeq) return;
      this.setData({ isPlaying: true, audioLoading: false });
    });

    ctx.onPause(() => {
      if (seq !== this.playSeq) return;
      this.setData({ isPlaying: false });
    });

    ctx.onStop(() => {
      if (seq !== this.playSeq) return;
      this.setData({ isPlaying: false, audioLoading: false });
    });

    ctx.onEnded(() => {
      if (seq !== this.playSeq) return;
      if (this.data.isLoop && this.data.playingTrack) {
        ctx.seek(0);
        ctx.play();
      } else {
        this.setData({
          isPlaying: false,
          currentTime: 0,
          progressPercent: 0,
          currentTimeText: '00:00',
        });
      }
    });

    ctx.onTimeUpdate(() => {
      if (seq !== this.playSeq) return;
      const current = ctx.currentTime || 0;
      const total = ctx.duration || this.data.duration || 0;
      this.setData({
        audioLoading: false,
        currentTime: current,
        duration: total,
        currentTimeText: formatSeconds(current),
        durationText: formatSeconds(total),
        progressPercent: total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0,
      });
    });

    ctx.onError((err) => {
      if (seq !== this.playSeq) return;
      console.warn('[meditations] audio error', err);
      this.setData({ isPlaying: false, audioLoading: false });
      this.promptAudioFallback(track);
    });

    this.audioCtx = ctx;
    this.setData({
      playingTrack: track,
      playingInk: inkText,
      isLoop,
      isPlaying: false,
      audioLoading: true,
      currentTime: 0,
      duration: 0,
      currentTimeText: '00:00',
      durationText: '00:00',
      progressPercent: 0,
    });
    ctx.src = url;
    ctx.play();
  },

  promptAudioFallback(track) {
    wx.showModal({
      title: '音频加载暂时受阻',
      content: `「${(track && track.title) || '当前声音'}」在微信音频通道加载超时。你可以点击「去浏览器收听」复制官网正念页面地址，在手机默认浏览器中打开畅听。`,
      confirmText: '去浏览器收听',
      cancelText: '稍后再试',
      success: (res) => {
        if (res.confirm) {
          this.openWebMeditationSeries(track);
        }
      },
    });
  },

  async resolvePlayableAudioUrl(track) {
    const baseUrl = (config.cloudAudioBaseUrl || '').trim().replace(/\/+$/, '');
    const cloudIds = Array.isArray(config.cloudAudioTrackIds) ? config.cloudAudioTrackIds : [];
    if (baseUrl && cloudIds.includes(track.id)) {
      return `${baseUrl}/${track.id}.mp3`;
    }

    const res = await requestMiniapp('/api/miniapp/meditations', { track: track.id });
    return (res && res.data && res.data.signedUrl) || '';
  },

  openWebMeditationSeries(track) {
    openExternalWeb({
      url: `${config.siteUrl}/meditations`,
      modalTitle: '已复制完整正念网页地址',
      title: track && track.title
        ? `《${track.title}》· 附近森林网页完整版`
        : '睡前正念放松系列 · 完整 21 段',
      subtitle: '小程序随身版精选前 3 段免费收听，其余 18 段完整音频收录于附近森林网页版（nearby-forest.club/meditations）。请切到手机默认浏览器（如 Safari）地址栏粘贴即可前往收听。',
    });
  },

  onOpenWebSleepSeries() {
    this.openWebMeditationSeries(null);
  },

  async loadMeditations() {
    try {
      const res = await requestMiniapp('/api/miniapp/meditations');
      const d = res.data || {};
      const cleaned = sanitizePayload(d.categories, d.tracks);
      const groveGroups = buildGroveGroups(cleaned.categories, cleaned.tracks);
      if (!groveGroups.length || !cleaned.tracks.length) {
        return;
      }
      const currentCatId = this.data.activeCategoryId || (cleaned.categories[0] && cleaned.categories[0].id) || '';

      this.setData({
        loading: false,
        eyebrow: 'Sounds of the Forest',
        title: d.title || DEFAULT_TITLE,
        description: d.description || FALLBACK_MEDITATIONS.description,
        groveGroups,
        categories: cleaned.categories,
        allTracks: cleaned.tracks,
      }, () => {
        if (this.data.viewMode === 'detail' && currentCatId) {
          this.selectCategory(currentCatId, false);
        }
      });
    } catch {
      this.setData({ loading: false });
    }
  },

  selectCategory(catId, switchToDetail = true) {
    const { groveGroups, allTracks } = this.data;
    // 详情沿用总览卡片的字标、色彩、封面和可见数量。
    const categories = [].concat(...groveGroups.map(group => group.items));
    const cat = categories.find(c => c.id === catId) || categories[0] || null;
    const activeId = cat ? cat.id : '';
    const visibleTracks = allTracks.filter(t => t.categoryId === activeId).map(t => ({
      ...t,
      meta: [t.stage !== cat.label && t.stage, t.duration].filter(Boolean).join(' · '),
    }));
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

    if (track.isWebOnly) {
      this.openWebMeditationSeries(track);
      return;
    }

    if (!track.hasAudio) {
      wx.showToast({ title: '这段声音还在录制整理中', icon: 'none' });
      return;
    }

    if (this.data.playingTrack && this.data.playingTrack.id === track.id && this.audioCtx) {
      this.onTogglePlay();
      return;
    }

    const category = this.data.activeCategory;
    const seq = ++this.playSeq;
    wx.showLoading({ title: '准备声音...', mask: false });
    try {
      const audioUrl = await this.resolvePlayableAudioUrl(track);
      wx.hideLoading();
      if (seq !== this.playSeq) return;
      if (!audioUrl) {
        this.promptAudioFallback(track);
        return;
      }
      const isLoop = !!(category && category.kind === 'ambient') || !!track.loopable;
      const inkText = category ? category.inkText : MOOD_INK.forest.text;
      this.startTrackPlayback(track, audioUrl, isLoop, inkText, seq);
    } catch {
      wx.hideLoading();
      if (seq !== this.playSeq) return;
      this.promptAudioFallback(track);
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

  onPreviewPoster(e) {
    const { src } = e.currentTarget.dataset;
    if (!src) return;
    wx.previewImage({
      current: src,
      urls: [src],
    });
  },

  onOpenXiaoya() {
    wx.navigateTo({ url: '/pages/xiaoya/index?from=%2Fmeditations' });
  },

  onShareAppMessage() {
    return {
      title: '附近森林 · 林间正念声音与节气静观',
      path: '/pages/meditations/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 走入正念，把注意力带回当下',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
