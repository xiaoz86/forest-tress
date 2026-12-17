const { config, copyLinkWithToast, postPhilCoach } = require('../../utils/api.js');

const STORAGE_KEY = 'nf_phil_session_v1';
const MAX_DRAFT_LEN = 1200;

const OPENINGS = [
  'Hi，今天想和我聊点什么？',
  '我在。此刻有什么想和我说说？',
  '不用想得太完整，你想从哪里开始聊起？',
  '见到你了。今天想把什么带到这里？',
];

const PHIL_PATHS = [
  { id: 'heard', label: '我想被听见', hint: '心里堵着点什么，先不急着解决' },
  { id: 'untangle', label: '我有点乱，想理理', hint: '很多事挤在一起，想看清方向' },
  { id: 'choice', label: '我在一个选择前纠结', hint: '两边都放不下，来回权衡' },
  { id: 'mirror', label: '我想认识此刻的自己', hint: '停下来，照见现在的自己' },
];

const PATH_LABEL_MAP = {
  heard: '我想被听见',
  untangle: '我有点乱，想理理',
  choice: '我在一个选择前纠结',
  mirror: '我想认识此刻的自己',
  open: '随心聊聊',
};

const PHIL_ROLES = [
  {
    id: 'companion',
    name: '知心大姐',
    body: '心里有情绪，或者只是想把一件开心、难过的事说给人听。先把你接住。陪你停一停，让委屈、疲惫、开心和柔软都可以在，不急着把它们变成道理。',
  },
  {
    id: 'coach',
    name: '生命教练',
    body: '有些事卡住了，绕来绕去，其实是在碰一个更深的自己。人生的质量，往往取决于你不断问自己的问题的质量。它陪你问出更好的问题，也陪你找到自己的答案：你真正想要什么，为什么重要，哪一步是你愿意亲手走的。',
  },
  {
    id: 'advisor',
    name: '顾问',
    body: '你已经想往前走，只是需要一点结构、信息、利弊和边界。把散开的线头摆清楚，给你几个看法和可能性；最后怎么选，仍然回到你手里。',
  },
  {
    id: 'mentor',
    name: '导师',
    body: '你想听一个走过的人怎么做，想看示范，或复盘一场真实对话。先听你的判断，再分享经验与练习方式。不是让你照抄，而是帮你长出自己的手感。',
  },
];

const FAQS = [
  {
    id: 'privacy',
    question: '我说的话，谁会看到？',
    paragraphs: [
      '对话不会出现在任何公开页面，也不会给其他森林用户看到。为了生成回应，你写下的内容会在那一刻经由附近森林的服务器，交给第三方 AI 模型处理——只为这一件事。',
    ],
  },
  {
    id: 'memory',
    question: '数据会留下吗？它下次还记得我吗？',
    paragraphs: [
      '对话内容不会写入附近森林的数据库；点「新对话」或关闭后就散了，下次来它不会记得聊过什么。（为了让切出小程序时内容不丢，当前这段对话仅临时留在你的手机本地缓存中。）但诚实地说：模型服务商可能按它们的规则短期留存数据，所以我们不承诺全链路「零留存」。请不要写身份证号、住址、财务或医疗资料这类敏感信息。',
      '如果想让它长久记住你亲手点选的片段，可以在完整版官网成为森林里的一棵树，使用「留住这一段」功能：明示同意才会保存，只有你自己能看、随时可删。',
    ],
  },
  {
    id: 'free',
    question: '免费能用多久？',
    paragraphs: [
      '小程序里无需登录，每段对话都可以直接免费聊约一条完整小径的长度（八轮左右）。如果你想延续更长对话、使用语音陪伴与长期记忆，欢迎在网页版登录或成为森林的一棵树；老朋友与新加入的成员都拥有相应的免费陪伴期，到期后也能继续申请续期。',
    ],
  },
  {
    id: 'therapy',
    question: '它和心理咨询有什么不同？',
    paragraphs: [
      '心理咨询与治疗，是由受过专业训练的人，在稳定的关系和专业伦理里，去理解和处理心理困扰。phil-coach 不做诊断、不做治疗、也不做危机干预，它只适合日常的自我梳理与探索。如果痛苦已经持续影响你的睡眠、工作和生活，或你有伤害自己的念头，请联系专业心理支持、当地急救，和身边可信任的人——那不是软弱，是对自己认真。',
    ],
  },
];

function findPathHint(pathId) {
  const hit = PHIL_PATHS.find(p => p.id === pathId);
  return hit ? hit.hint : '';
}

Page({
  data: {
    openingIndex: 0,
    openingText: OPENINGS[0],
    paths: PHIL_PATHS,
    roles: PHIL_ROLES,
    faqs: FAQS,

    selectedPathId: '',
    selectedPathHint: '',
    activePathLabel: '',

    sessionStarted: false,
    thread: [],
    draft: '',
    draftCountText: '',
    canSend: false,
    loading: false,
    errorText: '',
    gateType: '',
    copied: false,
    scrollTarget: '',

    openFolds: {
      intro: false,
      roles: false,
      privacy: false,
      memory: false,
      free: false,
      therapy: false,
    },
  },

  isSending: false,

  onLoad() {
    this.restoreSession();
  },

  restoreSession() {
    try {
      const saved = wx.getStorageSync(STORAGE_KEY);
      if (saved && typeof saved === 'object' && Array.isArray(saved.thread) && saved.thread.length > 0) {
        const idx = Number.isFinite(saved.openingIndex) ? saved.openingIndex % OPENINGS.length : 0;
        const selectedPathId = typeof saved.selectedPathId === 'string' ? saved.selectedPathId : '';
        const sessionPathId = saved.sessionPathId || selectedPathId || 'open';
        this.setData({
          openingIndex: idx,
          openingText: OPENINGS[idx],
          selectedPathId,
          selectedPathHint: findPathHint(selectedPathId),
          activePathLabel: PATH_LABEL_MAP[sessionPathId] || '',
          sessionStarted: true,
          thread: saved.thread,
        });
        return;
      }
    } catch {
      // 忽略本地缓存读取异常
    }
    const randomIdx = Math.floor(Math.random() * OPENINGS.length);
    this.setData({
      openingIndex: randomIdx,
      openingText: OPENINGS[randomIdx],
    });
  },

  saveSession(thread, selectedPathId, openingIndex) {
    try {
      wx.setStorageSync(STORAGE_KEY, {
        thread,
        selectedPathId,
        sessionPathId: selectedPathId || 'open',
        openingIndex,
        updatedAt: Date.now(),
      });
    } catch {
      // 忽略本地存储写入异常
    }
  },

  onSelectPath(e) {
    if (this.data.sessionStarted) return;
    const { id } = e.currentTarget.dataset;
    const nextId = this.data.selectedPathId === id ? '' : id;
    this.setData({
      selectedPathId: nextId,
      selectedPathHint: findPathHint(nextId),
    });
  },

  onDraftInput(e) {
    const val = (e.detail.value || '').slice(0, MAX_DRAFT_LEN);
    const len = val.length;
    let draftCountText = '';
    if (len >= MAX_DRAFT_LEN) {
      draftCountText = '已到 1200 字上限';
    } else if (len >= 1000) {
      draftCountText = `${len}/1200 字`;
    }
    this.setData({
      draft: val,
      draftCountText,
      canSend: val.trim().length > 0 && !this.data.loading,
      errorText: '',
    });
  },

  async onSend() {
    if (this.isSending || this.data.loading) return;
    const text = (this.data.draft || '').trim();
    if (!text) return;

    this.isSending = true;
    const activePathId = this.data.selectedPathId || 'open';
    const prevThread = this.data.thread.slice();
    const nextThread = prevThread.concat([{ kind: 'me', text }]);

    this.setData({
      sessionStarted: true,
      activePathLabel: PATH_LABEL_MAP[activePathId] || '',
      thread: nextThread,
      draft: '',
      draftCountText: '',
      canSend: false,
      loading: true,
      errorText: '',
      gateType: '',
      copied: false,
    });
    this.saveSession(nextThread, this.data.selectedPathId, this.data.openingIndex);
    this.scrollToBottom();

    const apiMessages = nextThread.map(item => ({
      role: item.kind === 'me' ? 'user' : 'assistant',
      content: item.text,
    }));

    try {
      const res = await postPhilCoach({
        pathId: activePathId,
        messages: apiMessages,
      });
      const reply = res && res.data && typeof res.data.reply === 'string'
        ? res.data.reply.trim()
        : '';
      if (!reply) {
        throw new Error('empty-reply');
      }
      const updatedThread = nextThread.concat([{ kind: 'coach', text: reply }]);
      this.setData({
        thread: updatedThread,
        loading: false,
        canSend: false,
      });
      this.saveSession(updatedThread, this.data.selectedPathId, this.data.openingIndex);
      this.scrollToBottom();
    } catch (err) {
      const apiErr = (err && (err.apiError || err.message)) || '';
      const rawMsg = String((err && (err.errMsg || err.message)) || '');
      const isTimeoutLike =
        apiErr === 'cloud-timeout' ||
        apiErr === 'timeout' ||
        apiErr === 'upstream-unreachable' ||
        apiErr === 'llm-failed' ||
        /TIME_LIMIT_EXCEEDED|-504003|504003|timed?\s*out|timeout/i.test(rawMsg);

      if (apiErr === 'member-required' || apiErr === 'trial-ended' || apiErr === 'profile-required') {
        // 触发温和续聊引导：把刚才没发出去的那句放回草稿，保留之前全部对话
        this.setData({
          thread: prevThread,
          sessionStarted: prevThread.length > 0,
          draft: text,
          loading: false,
          canSend: text.length > 0,
          gateType: apiErr,
        });
        this.saveSession(prevThread, this.data.selectedPathId, this.data.openingIndex);
      } else if (isTimeoutLike) {
        // 微信免费云通道 3 秒超时或上游长思考：原样保留输入与对话，引导复制去线上浏览器完整版继续
        this.setData({
          thread: prevThread,
          sessionStarted: prevThread.length > 0,
          draft: text,
          loading: false,
          canSend: text.length > 0,
          gateType: 'timeout',
        });
        this.saveSession(prevThread, this.data.selectedPathId, this.data.openingIndex);
      } else if (apiErr === 'rate-limited') {
        this.setData({
          thread: prevThread,
          sessionStarted: prevThread.length > 0,
          draft: text,
          loading: false,
          canSend: text.length > 0,
          errorText: '刚才说话太快啦，请稍等几分钟再继续发送，或先复制保留这一段。',
        });
      } else {
        this.setData({
          thread: prevThread,
          sessionStarted: prevThread.length > 0,
          draft: text,
          loading: false,
          canSend: text.length > 0,
          gateType: 'timeout',
        });
        this.saveSession(prevThread, this.data.selectedPathId, this.data.openingIndex);
      }
    } finally {
      this.isSending = false;
    }
  },

  scrollToBottom() {
    wx.nextTick(() => {
      wx.pageScrollTo({
        selector: '#pc-composer',
        duration: 280,
      });
    });
  },

  onRestart() {
    const startFresh = () => {
      try {
        wx.removeStorageSync(STORAGE_KEY);
      } catch {
        // 忽略
      }
      const nextIdx = (this.data.openingIndex + 1) % OPENINGS.length;
      this.setData({
        openingIndex: nextIdx,
        openingText: OPENINGS[nextIdx],
        selectedPathId: '',
        selectedPathHint: '',
        activePathLabel: '',
        sessionStarted: false,
        thread: [],
        draft: '',
        draftCountText: '',
        canSend: false,
        loading: false,
        errorText: '',
        gateType: '',
        copied: false,
      });
    };

    if (this.data.thread.length > 0) {
      wx.showModal({
        title: '开始新的对话？',
        content: '刚才这一段会散掉。想留着的话，可以先点「把这段留给自己」复制下来。',
        confirmText: '开始新对话',
        cancelText: '再留一会',
        success(res) {
          if (res.confirm) startFresh();
        },
      });
    } else {
      startFresh();
    }
  },

  onCopyThread() {
    const lines = [`phil-coach：${this.data.openingText}`];
    for (const item of this.data.thread) {
      const prefix = item.kind === 'me' ? '我：' : 'phil-coach：';
      lines.push(`${prefix}${item.text}`);
    }
    const content = lines.join('\n\n');
    wx.setClipboardData({
      data: content,
      success: () => {
        this.setData({ copied: true });
        wx.showToast({ title: '对话已复制到剪贴板', icon: 'none' });
      },
    });
  },

  onCopyDraftOrThread() {
    const draft = (this.data.draft || '').trim();
    const hasThread = this.data.thread.length > 0;
    let content = draft;
    if (hasThread) {
      const lines = [`phil-coach：${this.data.openingText}`];
      for (const item of this.data.thread) {
        const prefix = item.kind === 'me' ? '我：' : 'phil-coach：';
        lines.push(`${prefix}${item.text}`);
      }
      if (draft) lines.push(`我：${draft}`);
      content = lines.join('\n\n');
    }
    if (!content) return;
    wx.setClipboardData({
      data: content,
      success: () => {
        wx.showToast({
          title: hasThread ? '已复制整段对话与刚才写的话' : '已复制刚才写的话',
          icon: 'none',
        });
      },
    });
  },

  onCopyCoachWeb() {
    const target = `${config.siteUrl}/phil-coach`;
    wx.setClipboardData({
      data: target,
      success() {
        wx.showModal({
          title: '已复制向内对话网页链接',
          content: `已复制 ${target}\n\n请打开手机浏览器（如 Safari / 系统浏览器）粘贴访问，即可无超时与 phil-coach 深度对话，并支持语音陪伴与「留住这一段」长期记忆。`,
          showCancel: false,
          confirmText: '知道了',
        });
      },
    });
  },

  onRetrySend() {
    if (this.data.loading) return;
    this.setData({ gateType: '', errorText: '' }, () => {
      this.onSend();
    });
  },

  onCopyJoinWeb() {
    copyLinkWithToast(`${config.siteUrl}/#join`, '已复制加入附近森林链接');
  },

  onScrollToAbout() {
    wx.pageScrollTo({
      selector: '#pc-about',
      duration: 360,
    });
  },

  onToggleFold(e) {
    const { key } = e.currentTarget.dataset;
    if (!key) return;
    const current = !!this.data.openFolds[key];
    this.setData({
      [`openFolds.${key}`]: !current,
    });
  },

  onGoCreators() {
    wx.switchTab({ url: '/pages/creators/index' });
  },

  onGoMeditations() {
    wx.switchTab({ url: '/pages/meditations/index' });
  },

  onShareAppMessage() {
    return {
      title: '向内对话 · phil-coach 陪你把一团乱慢慢理清',
      path: '/pages/phil-coach/index',
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 向内对话（phil-coach）',
    };
  },
});
