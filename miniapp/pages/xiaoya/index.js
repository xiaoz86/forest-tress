const { config, postXiaoyaChat } = require('../../utils/api.js');

const MAX_INPUT_LEN = 1200;

const CONTEXT_SUGGESTIONS = {
  '/': ['附近森林是什么？', '我刚来到这里，先从哪里开始？', '四条小径分别适合什么？'],
  '/about': ['为什么叫附近森林？', '每个人是一棵树是什么意思？', '怎么参与生态社区？'],
  '/creators': ['这里可以发现什么？', '怎么找到值得认识的人？', '为什么不是按热度排序？'],
  '/sky': ['附近星空和创造者平台有什么不同？', '怎么找到与我靠近的星？', '如何让自己的星亮起来？'],
  '/meditations': ['我该从哪条声音小径开始？', '引导冥想、睡眠系列和声音有什么不同？', '这些声音怎么使用？'],
  '/shares': ['这里会分享哪些创造？', '作品、活动或服务如何出现在这里？', '为什么投稿需要审核？'],
  '/phil-coach': ['phil-coach 和小芽有什么不同？', '向内对话适合聊什么？', '如何留住重要对话片段？'],
  '/launch': ['这次发布了哪些功能？', '我可以先从哪里体验？', '如何完善并分享我的节点？'],
};

const QUICK_PATHS = [
  { label: '林间探索', href: '/meditations' },
  { label: '向内对话', href: '/phil-coach' },
  { label: '创造者平台', href: '/creators' },
  { label: '附近星空', href: '/sky' },
  { label: '社区广场', href: '/shares' },
  { label: '生态社区', href: '/about' },
];

const CONTEXT_LABELS = {
  '/': '从首页走来',
  '/about': '正在看生态社区',
  '/creators': '正在逛创造者平台',
  '/sky': '正在仰望附近星空',
  '/meditations': '正在逛林间探索',
  '/shares': '正在逛社区广场',
  '/phil-coach': '刚从向内对话来',
  '/launch': '正在读上线手记',
};

function navigateByWebHref(rawHref) {
  const href = (rawHref || '').trim();
  if (!href) return;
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
    return;
  }

  const fullUrl = href.startsWith('http') ? href : `${config.siteUrl}${href.startsWith('/') ? href : `/${href}`}`;
  wx.setClipboardData({
    data: fullUrl,
    success() {
      wx.showModal({
        title: '网页操作链接已复制',
        content: `该操作需前往完整版网站完成，已为你复制 ${fullUrl}，请在手机浏览器粘贴打开。`,
        showCancel: false,
        confirmText: '知道了',
      });
    },
  });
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
    loading: false,
    timeoutGate: false,
    errorText: '',
  },

  isSending: false,

  onLoad(options) {
    const rawFrom = (options && options.from) ? decodeURIComponent(options.from) : '/';
    const fromPath = CONTEXT_SUGGESTIONS[rawFrom] ? rawFrom : '/';
    this.setData({
      fromPath,
      fromLabel: CONTEXT_LABELS[fromPath] || '正在森林里',
      promptChips: CONTEXT_SUGGESTIONS[fromPath],
    });
  },

  onDraftInput(e) {
    const val = (e.detail.value || '').slice(0, MAX_INPUT_LEN);
    this.setData({
      draft: val,
      canSend: val.trim().length > 0 && !this.data.loading,
      errorText: '',
    });
  },

  onTapPrompt(e) {
    const { text } = e.currentTarget.dataset;
    if (!text || this.data.loading) return;
    this.submitQuestion(text);
  },

  onSend() {
    if (this.isSending || this.data.loading) return;
    const text = (this.data.draft || '').trim();
    if (!text) return;
    this.submitQuestion(text);
  },

  async submitQuestion(text) {
    if (this.isSending || this.data.loading) return;
    this.isSending = true;

    const prevMessages = this.data.messages.slice();
    const nextMessages = prevMessages.concat([{
      role: 'user',
      content: text,
      suggestions: [],
    }]);

    this.setData({
      messages: nextMessages,
      draft: '',
      canSend: false,
      loading: true,
      timeoutGate: false,
      errorText: '',
    });
    this.scrollToBottom();

    const apiMessages = nextMessages.map(m => ({
      role: m.role,
      content: m.content,
    }));

    try {
      const res = await postXiaoyaChat({
        pathname: this.data.fromPath,
        messages: apiMessages,
      });
      const d = (res && res.data) || {};
      const reply = typeof d.reply === 'string' ? d.reply.trim() : '';
      const suggestions = Array.isArray(d.suggestions) ? d.suggestions : [];
      if (!reply) {
        throw new Error('empty-reply');
      }

      const updated = nextMessages.concat([{
        role: 'assistant',
        content: reply,
        suggestions,
      }]);

      this.setData({
        messages: updated,
        loading: false,
        canSend: false,
      });
      this.scrollToBottom();
    } catch (err) {
      const apiErr = (err && (err.apiError || err.message)) || '';
      const rawMsg = String((err && (err.errMsg || err.message)) || '');
      const isTimeoutLike =
        apiErr === 'cloud-timeout' ||
        apiErr === 'timeout' ||
        apiErr === 'upstream-unreachable' ||
        apiErr === 'empty-reply' ||
        /TIME_LIMIT_EXCEEDED|-504003|504003|timed?\s*out|timeout/i.test(rawMsg);

      if (apiErr === 'rate_limited' || apiErr === 'rate-limited') {
        this.setData({
          messages: prevMessages,
          draft: text,
          loading: false,
          canSend: true,
          errorText: '小芽刚刚被问太多次了，休息一小会儿再问我吧。',
        });
      } else if (isTimeoutLike) {
        this.setData({
          messages: prevMessages,
          draft: text,
          loading: false,
          canSend: true,
          timeoutGate: true,
        });
      } else {
        this.setData({
          messages: prevMessages,
          draft: text,
          loading: false,
          canSend: true,
          timeoutGate: true,
        });
      }
    } finally {
      this.isSending = false;
    }
  },

  scrollToBottom() {
    wx.nextTick(() => {
      wx.pageScrollTo({
        selector: '#xy-composer',
        duration: 280,
      });
    });
  },

  onTapSuggestion(e) {
    const { href } = e.currentTarget.dataset;
    navigateByWebHref(href);
  },

  onRetrySend() {
    if (this.data.loading) return;
    this.setData({ timeoutGate: false, errorText: '' }, () => {
      this.onSend();
    });
  },

  onCopyQuestion() {
    const q = (this.data.draft || '').trim();
    if (!q) return;
    wx.setClipboardData({
      data: q,
      success() {
        wx.showToast({ title: '已复制刚才写的问题', icon: 'none' });
      },
    });
  },

  onCopyWeb() {
    const webUrl = `${config.siteUrl}${this.data.fromPath === '/' ? '' : this.data.fromPath}`;
    wx.setClipboardData({
      data: webUrl,
      success() {
        wx.showModal({
          title: '官网链接已复制',
          content: `已复制 ${webUrl}\n\n在手机浏览器打开后，点击右下角「问问小芽」即可不受等待时间限制连续问路。`,
          showCancel: false,
          confirmText: '知道了',
        });
      },
    });
  },

  onReset() {
    this.setData({
      messages: [],
      draft: '',
      canSend: false,
      loading: false,
      timeoutGate: false,
      errorText: '',
    });
  },

  onShareAppMessage() {
    return {
      title: '问问小芽 · 附近森林 AI 森林园丁',
      path: '/pages/xiaoya/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · AI 森林园丁小芽',
    };
  },
});
