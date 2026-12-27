const {
  FALLBACK_CREATORS,
  FALLBACK_MEDITATIONS,
  SHARE_IMAGE_URL,
  config,
  openExternalWeb,
  requestMiniapp,
} = require('../../utils/api.js');
const { searchXiaoyaBuiltIn } = require('../../utils/xiaoyaKnowledge.js');

const MAX_INPUT_LEN = 200;

const CONTEXT_SUGGESTIONS = {
  '/': ['附近森林是什么？', '我刚来到这里，先从哪里开始？', '小芽和向内对话有什么不同？'],
  '/about': ['为什么叫附近森林？', '什么是小桌子？', '怎么联系主创团队？'],
  '/creators': ['创造者森林里可以发现什么？', '为什么这里不按热度排序？', '怎么打开创造者的个人网页？'],
  '/sky': ['附近星空和创造者森林有什么不同？', '星空的三个镜头分别看什么？', '为什么星的大小不代表排名？'],
  '/meditations': ['我该从哪条声音小径开始？', '林间呼吸练习怎么配合使用？', '睡不着听什么内容？'],
  '/shares': ['森林纪事里收录了哪些内容？', '11.21 积极希望围坐谈了什么？', '线下会有哪些活动形式？'],
  '/phil-coach': ['向内对话适合写些什么？', '手记内容会保存在哪里？', '如何体验多轮深度对话与语音？'],
  '/launch': ['上线手记讲了什么？', '为什么拒绝排行榜和热点流？', '怎么在官网注册成为一棵树？'],
};

const QUICK_PATHS = [
  { label: '林间探索', href: '/meditations' },
  { label: '向内对话', href: '/phil-coach' },
  { label: '创造者森林', href: '/creators' },
  { label: '附近星空', href: '/sky' },
  { label: '森林纪事', href: '/shares' },
  { label: '森林来处', href: '/about' },
];

const CONTEXT_LABELS = {
  '/': '从首页走来',
  '/about': '正在看森林来处',
  '/creators': '正在逛创造者森林',
  '/sky': '正在仰望附近星空',
  '/meditations': '正在逛林间探索',
  '/shares': '正在读森林纪事',
  '/phil-coach': '刚从向内对话来',
  '/launch': '正在读上线手记',
};

function navigateInternalOrWeb(rawHref, spaceId) {
  if (spaceId) {
    wx.navigateTo({ url: `/pages/space/index?id=${encodeURIComponent(spaceId)}` });
    return;
  }
  const href = (rawHref || '').trim();
  if (!href) return;

  if (href.startsWith('web:')) {
    const sub = href.slice(4) || '/';
    const url = `${config.siteUrl}${sub === '/' ? '' : sub}`;
    openExternalWeb({
      url,
      title: sub.includes('phil-coach') ? 'phil-coach 网页完整版' : '附近森林网页完整版',
      subtitle: '微信内暂不支持直接拉起外部浏览器。已为你复制完整网址，切到手机浏览器粘贴即可打开。',
    });
    return;
  }

  const app = getApp();
  if (href === '/' || href === '/home') {
    wx.switchTab({ url: '/pages/index/index' });
    return;
  }
  if (href.startsWith('/meditations')) {
    wx.switchTab({ url: '/pages/meditations/index' });
    return;
  }
  if (href.startsWith('/phil-coach')) {
    wx.switchTab({ url: '/pages/phil-coach/index' });
    return;
  }
  if (href.startsWith('/creators')) {
    wx.switchTab({ url: '/pages/creators/index' });
    return;
  }
  if (href.startsWith('/shares')) {
    app.globalData.aboutSection = 'square';
    wx.switchTab({ url: '/pages/about/index' });
    return;
  }
  if (href.startsWith('/about')) {
    app.globalData.aboutSection = 'origin';
    wx.switchTab({ url: '/pages/about/index' });
    return;
  }
  if (href.startsWith('/sky')) {
    wx.navigateTo({ url: '/pages/sky/index' });
    return;
  }
  if (href.startsWith('/launch')) {
    wx.navigateTo({ url: '/pages/launch/index' });
  }
}

Page({
  data: {
    fromPath: '/',
    fromLabel: '从首页走来',
    promptChips: CONTEXT_SUGGESTIONS['/'],
    quickPaths: QUICK_PATHS,
    messages: [],
    draft: '',
    canSend: false,
  },

  cachedCreators: FALLBACK_CREATORS,
  cachedTracks: FALLBACK_MEDITATIONS.tracks.filter(t => !t.locked),

  onLoad(options) {
    const rawFrom = (options && options.from) ? decodeURIComponent(options.from) : '/';
    const fromPath = CONTEXT_SUGGESTIONS[rawFrom] ? rawFrom : '/';
    this.setData({
      fromPath,
      fromLabel: CONTEXT_LABELS[fromPath] || '正在森林里',
      promptChips: CONTEXT_SUGGESTIONS[fromPath],
    });
    this.preloadIndex();
  },

  preloadIndex() {
    requestMiniapp('/api/miniapp/creators')
      .then((res) => {
        const cards = res && res.data && res.data.cards;
        if (Array.isArray(cards) && cards.length > 0) {
          this.cachedCreators = cards;
        }
      })
      .catch(() => {});

    requestMiniapp('/api/miniapp/meditations')
      .then((res) => {
        const tracks = res && res.data && res.data.tracks;
        if (Array.isArray(tracks) && tracks.length > 0) {
          this.cachedTracks = tracks.filter(t => !t.locked);
        }
      })
      .catch(() => {});
  },

  onDraftInput(e) {
    const val = (e.detail.value || '').slice(0, MAX_INPUT_LEN);
    this.setData({
      draft: val,
      canSend: val.trim().length > 0,
    });
  },

  onTapPrompt(e) {
    const { text } = e.currentTarget.dataset;
    if (!text) return;
    this.submitQuery(text);
  },

  onSend() {
    const text = (this.data.draft || '').trim();
    if (!text) return;
    this.submitQuery(text);
  },

  submitQuery(text) {
    const result = searchXiaoyaBuiltIn({
      query: text,
      fromPath: this.data.fromPath,
      creators: this.cachedCreators,
      tracks: this.cachedTracks,
    });
    const updated = this.data.messages.concat([
      { role: 'user', content: text, suggestions: [] },
      { role: 'assistant', content: result.reply, suggestions: result.suggestions },
    ]);
    this.setData({
      messages: updated,
      draft: '',
      canSend: false,
    });
    this.scrollToBottom();
  },

  scrollToBottom() {
    wx.nextTick(() => {
      wx.pageScrollTo({
        selector: '#xy-composer',
        duration: 240,
      });
    });
  },

  onTapSuggestion(e) {
    const { href, spaceid } = e.currentTarget.dataset;
    navigateInternalOrWeb(href, spaceid);
  },

  onReset() {
    this.setData({
      messages: [],
      draft: '',
      canSend: false,
    });
  },

  onShareAppMessage() {
    return {
      title: '小芽 · 附近森林站内导览与指南',
      path: '/pages/xiaoya/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 森林导览向导小芽',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
