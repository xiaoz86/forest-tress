const { SHARE_IMAGE_URL, config, openExternalWeb } = require('../../utils/api.js');

const NOTES_KEY = 'nf_phil_notes_v1';
const MAX_DRAFT_LEN = 1200;
const MAX_NOTES = 30;
const GREETING_RE = /^(hi|hello|hey|你好|您好|在吗|哈喽|嗨|早安|晚安|test|测试|1+1)[!！。.?？\s]*$/i;

const OPENINGS = [
  '今天，想在这里写下一点什么？',
  '先停一停呼吸。此刻最占心头的是哪件事？',
  '挑一张此刻贴近你的问句卡，顺着心意写下几句吧。',
  '给自己几分钟安静的桌面，先听见心里真正的声音。',
];

const PHIL_PATHS = [
  { id: 'heard', label: '我想被听见', hint: '心里堵着点什么，先把真实的感受放上纸面' },
  { id: 'untangle', label: '我有点乱，想理理', hint: '很多事挤在一起，一件事一件事分清轮廓' },
  { id: 'choice', label: '我在一个选择前纠结', hint: '两边都放不下，写下真正卡住的那一格' },
  { id: 'mirror', label: '我想认识此刻的自己', hint: '停下来，照见现在的需要与方向' },
];

const PATH_LABEL_MAP = {
  heard: '我想被听见',
  untangle: '我有点乱，想理理',
  choice: '我在一个选择前纠结',
  mirror: '我想认识此刻的自己',
};

const LABEL_TO_PATH_ID = {
  '我想被听见': 'heard',
  '我有点乱，想理理': 'untangle',
  '我在一个选择前纠结': 'choice',
  '我在选择前纠结': 'choice',
  '我想认识此刻的自己': 'mirror',
};

function buildSeededCoachUrl({ pathId, question, userText } = {}) {
  const base = `${config.siteUrl}/phil-coach`;
  const text = (userText || '').trim().slice(0, MAX_DRAFT_LEN);
  if (!text) return base;
  const validPath = PATH_LABEL_MAP[pathId] ? pathId : 'open';
  const parts = [
    `path=${encodeURIComponent(validPath)}`,
    `seed=${encodeURIComponent(text)}`,
  ];
  const q = (question || '').trim().slice(0, 400);
  if (q) {
    parts.splice(1, 0, `q=${encodeURIComponent(q)}`);
  }
  return `${base}#${parts.join('&')}`;
}

// 四条小径各 5 张精心打磨的教练启发问句卡（共 20 张）
const DECKS = {
  heard: [
    {
      question: '如果用一两个词命名此刻心里的重量（比如委屈、憋闷、疲惫或发空），最贴近哪一种？',
      subHint: '不用急着解释原因，先如实描述你感到的那个味道就好。',
      echo: '带着这份被命名的感受停一会儿——如果是它自己会说话，它最希望今天有谁能懂它的哪一句话？',
    },
    {
      question: '这件事里，有没有一句你其实很想说出声、却最后还是咽了回去的话？',
      subHint: '在这张私密的本机纸页上，没有人会评判你。',
      echo: '谢谢你的诚实。把那句原本咽回去的话留在这里以后，你觉得胸口有没有松开哪怕一点点？',
    },
    {
      question: '如果一位最懂你、最不急着教训你的老朋友此刻坐在对面，你最希望她先接住你哪一点？',
      subHint: '试着借这位朋友温柔的眼光，写给自己两句。',
      echo: '你能想象出的那份理解，其实早就长在你自己心里了。今天剩下的时间，你想怎样温和地照顾自己？',
    },
    {
      question: '情绪往往在替你在乎的东西发声。这次让你难受或波动的事，其实连着你心底最珍视什么？',
      subHint: '穿过表面上的生气或无力，看看里面那份在乎。',
      echo: '看见自己在乎什么，疲惫就不只是消耗，而成了提醒你守住重要边界的路标。',
    },
    {
      question: '不用现在就把事情解决完——此刻你最需要为自己腾出什么样的一小块休息空间？',
      subHint: '哪怕只是 10 分钟安静、不回消息，或好好喝一杯水。',
      echo: '这个温柔的需要非常合理。允许自己先把这一小块安顿兑现，剩下的明天再说。',
    },
  ],
  untangle: [
    {
      question: '如果把脑海里一直打转的事情全都摊在桌面上，最占内存的那一两件分别是什么？',
      subHint: '用大白话一条条写下来，不用讲究排版或先后。',
      echo: '把杂音一样的事落到纸上，它们就不再只在脑子里转圈了。看着它们——哪一件是今天最值得先动一格的？',
    },
    {
      question: '在让你心烦的这几件事里，哪部分是你真能左右的，哪部分其实超出你此刻的控制？',
      subHint: '试着把可控的动作和不可控的外界反应分开放。',
      echo: '把力气收回到自己手能碰到的那一半上，心里往往立刻就会轻上一大截。接下来想先握住哪一点？',
    },
    {
      question: '哪一件事卡住你了？卡住它的通常不是整件事，而是某个没看清的小环节——那个卡点是什么？',
      subHint: '比如缺少一条关键信息、不敢开启某次对话，还是怕不够完美？',
      echo: '很多时候一件事卡住，只差一个 10 分钟的低成本微动作去撬开它。你今天愿意先试试哪一小步？',
    },
    {
      question: '假设一周后的晚上你已经平稳度过了今天这关，回头看，今天真正重要的一件事是什么？',
      subHint: '把时间稍微往后拉七天，会看清什么是紧急杂音、什么是真问题。',
      echo: '拉远时间后，事情的轻重是不是更清楚了？留住这个重点，其余的先放缓节奏。',
    },
    {
      question: '写到这里，在未来 24 小时里，只属于你、无需等别人配合就能先做的小小一步是什么？',
      subHint: '说得越具体越好：几点、在哪、做一件多小的事。',
      echo: '哪怕只走出一小步，掌控感也会慢慢回到自己身上。如果还想细拆，可随时去网页版继续深聊。',
    },
  ],
  choice: [
    {
      question: '摆在面前的这两个选项（A 和 B），各自最吸引你的是什么？各自又最让你隐隐害怕失去什么？',
      subHint: '把两边的渴望和顾虑同时摆出来，不用急着二选一。',
      echo: '站在路口反复权衡，说明两条路都连着你生命里重视的部分。看清两边的「得与怕」之后，哪边让你更踏实？',
    },
    {
      question: '如果选了 A，你是在守护人生里的哪种原则；如果选了 B，你又是在成全哪一面的自己？',
      subHint: '艰难的选择常常不是对错之分，而是两种价值的排序。',
      echo: '把选择放回价值排序来看，往往就不再只是计算利弊得失。此刻哪一种价值在你心里分量更重一点？',
    },
    {
      question: '把目光放远到一年后：哪一个决定即使带着不确定和风险，也更让你觉得「没有辜负真实的自己」？',
      subHint: '试着感受选完以后一年后的夜晚，哪个决定让你更坦然。',
      echo: '你心里其实已经出现了一丝倾向对吗？留意那个方向里微微亮起来的感觉。',
    },
    {
      question: '在这两个看似非此即彼的选项之外，有没有第三种先用低成本试试看、不必一步定终身的做法？',
      subHint: '比如先用两周做一次小范围试验、找有经验的人聊 20 分钟。',
      echo: '从「一锤定音」换成「先做一个可逆的小实验」，恐惧感就会小很多。下一步你想收集什么一手信息？',
    },
    {
      question: '如果不考虑别人怎么评价「体面、稳妥或应该」，纯粹只听你自己的心，天平悄悄偏向了哪边？',
      subHint: '先把外界的声音调小一点，写下第一直觉。',
      echo: '把这段思考保留下来。如果还想从教练或顾问视角进一步盘清楚，可以带着它去完整版继续对谈。',
    },
  ],
  mirror: [
    {
      question: '回顾最近一周，哪一个时刻让你觉得心里最发亮、最有劲（哪怕只有短短十几分钟）？',
      subHint: '记下当时正在做什么、和谁在一起、周围是什么气氛。',
      echo: '能让你发亮的瞬间，就像森林里的光斑，指明了你真正被什么滋养着。最近可以多给自己留一点这样的时刻吗？',
    },
    {
      question: '反过来，最近哪一种场景或相处方式，总是在事后一下子把你的电量彻底耗光？',
      subHint: '诚实写下让你觉得被迫营业或强撑的那个触发点。',
      echo: '认出耗电的开关，不是要苛责自己脆弱，而是开始懂得给自己的精力设一道柔和的围栏。',
    },
    {
      question: '如果此刻的自己正走在人生的某一个节气里——你觉得现在是发芽、生长、需要修剪，还是在安静蓄水？',
      subHint: '不必强求自己一年四季都在开花结果。',
      echo: '顺应自己真实的季节很重要：蓄水期允许慢一点，发芽期允许稚嫩。你愿意给自己此刻的季节多一分耐心吗？',
    },
    {
      question: '抛开所有社会角色与待办清单，此刻在你心底里偷偷攒着的一颗小「种子」（愿望或念头）是什么？',
      subHint: '哪怕它还很小、还没想好怎么落地，也值得被写下来。',
      echo: '这颗种子一旦被认真写下来，就已经有了第一次真实的轮廓。偶尔回来翻看，陪它慢慢长大。',
    },
    {
      question: '如果给这一阶段的自己写一句私人备忘录座右铭，你此刻会写下哪句话？',
      subHint: '不必工整押韵，只写给最近忙碌的自己听。',
      echo: '把这句话存进本机手记吧——每当生活重新喧嚣起来，翻开它就能把自己拉回此刻。',
    },
  ],
};

function buildContextAck(text) {
  if (/累|疲惫|困|喘|撑|扛|耗竭|压力/.test(text)) {
    return '先把肩膀松下来一点，你已经撑着走了很久。写下来本身就是一次卸重。';
  }
  if (/选择|决定|辞职|换|选|犹豫|纠结|放弃|继续/.test(text)) {
    return '站在这个路口反复权衡，说明两条路背后都连着你真正看重的东西。';
  }
  if (/关系|朋友|家人|伴侣|同事|孤独|误解|委屈/.test(text)) {
    return '牵涉到在乎的人，心里往往既有温度又带着拉扯，把这份真实放出来很重要。';
  }
  if (/工作|项目|方向|卡住|迷茫|乱|不知道/.test(text)) {
    return '把像一团杂音的事落到文字里，你的秩序感就已经在慢慢回来了。';
  }
  if (/开心|喜欢|希望|光|感谢|平静/.test(text)) {
    return '真好，留意到了心里微微亮起来的地方——这些时刻尤其值得留下笔记。';
  }
  return '谢谢你愿意照此刻真实的样子写下这段话。';
}

const PHIL_ROLES = [
  { id: 'heard', name: '我想被听见', body: '心里有情绪或堵着的话，先把感受接住，不急着分析或下道理。' },
  { id: 'untangle', name: '我有点乱，想理理', body: '当很多事堆在一起，把能控制的与不可控的分开放，找到最小可走的一步。' },
  { id: 'choice', name: '我在选择前纠结', body: '看见选项背后的渴望、恐惧与核心价值，回到自己的天平。' },
  { id: 'mirror', name: '认识此刻的自己', body: '留意近几天给你充能与耗电的瞬间，照见属于你自己的生命季节。' },
];

const FAQS = [
  {
    id: 'privacy',
    question: '我写下的手记会上传到服务器吗？',
    paragraphs: [
      '不会。小程序里的翻卡书写与「我的本机自省手记」全部保存在你的手机微信本地缓存中，不上传任何服务器，也不会出现在任何公开页面。',
    ],
  },
  {
    id: 'webdiff',
    question: '想和网页端 phil-coach 连续语音/文字对话怎么办？',
    paragraphs: [
      '你可以在小程序里挑一张问句卡写下此刻想法，再直接点击「以此手记为话题，去浏览器 phil-coach 深聊 ↗」，链接会自动把你的这条手记与对应问句带进手机浏览器（nearby-forest.club/phil-coach），粘贴并前往即可接着深聊，还能体验语音陪伴与「留住这一段」长期记忆。',
    ],
  },
];

function formatNoteDate(ts) {
  const d = new Date(ts || Date.now());
  if (Number.isNaN(d.getTime())) return '今天';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function normalizeNotes(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((n) => {
    if (!n || typeof n !== 'object') return null;
    const resolvedPathId = n.pathId && PATH_LABEL_MAP[n.pathId]
      ? n.pathId
      : (LABEL_TO_PATH_ID[n.pathLabel] || 'open');
    if (typeof n.userText === 'string') {
      return n.pathId ? n : { ...n, pathId: resolvedPathId };
    }
    // 兼容 1.0.5 旧结构 entries -> userText
    const meParts = Array.isArray(n.entries)
      ? n.entries.filter(e => e.kind === 'me').map(e => e.text).join('\n')
      : '';
    return {
      ...n,
      pathId: resolvedPathId,
      userText: meParts || n.summary || '',
      promptQuestion: '',
      echoText: '',
    };
  }).filter(Boolean);
}

Page({
  data: {
    openingText: OPENINGS[0],
    paths: PHIL_PATHS,
    roles: PHIL_ROLES,
    faqs: FAQS,

    selectedPathId: 'heard',
    selectedPathHint: PHIL_PATHS[0].hint,
    activePathLabel: PHIL_PATHS[0].label,
    currentDeck: DECKS.heard,
    cardIndex: 0,
    currentCard: DECKS.heard[0],

    draft: '',
    draftCountText: '',
    canSend: false,
    greetingHint: '',
    lastEcho: null,
    lastSavedPathId: 'heard',
    lastSavedQuestion: '',
    lastSavedUserText: '',

    savedNotes: [],
    expandedNoteId: '',

    openFolds: {
      intro: false,
      roles: false,
      privacy: false,
      webdiff: false,
    },
  },

  onLoad() {
    const idx = Math.floor(Math.random() * OPENINGS.length);
    this.setData({ openingText: OPENINGS[idx] });
    this.loadSavedNotes();
  },

  loadSavedNotes() {
    try {
      const raw = wx.getStorageSync(NOTES_KEY);
      this.setData({ savedNotes: normalizeNotes(raw) });
    } catch {
      // 忽略缓存读取异常
    }
  },

  onSelectPath(e) {
    const { id } = e.currentTarget.dataset;
    const pathObj = PHIL_PATHS.find(p => p.id === id) || PHIL_PATHS[0];
    const deck = DECKS[pathObj.id] || DECKS.heard;
    this.setData({
      selectedPathId: pathObj.id,
      selectedPathHint: pathObj.hint,
      activePathLabel: pathObj.label,
      currentDeck: deck,
      cardIndex: 0,
      currentCard: deck[0],
      greetingHint: '',
    });
  },

  onNextPrompt() {
    const deck = this.data.currentDeck || DECKS.heard;
    const nextIndex = (this.data.cardIndex + 1) % deck.length;
    this.setData({
      cardIndex: nextIndex,
      currentCard: deck[nextIndex],
    });
  },

  onPrevPrompt() {
    const deck = this.data.currentDeck || DECKS.heard;
    const prevIndex = (this.data.cardIndex - 1 + deck.length) % deck.length;
    this.setData({
      cardIndex: prevIndex,
      currentCard: deck[prevIndex],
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
      canSend: val.trim().length > 0,
      greetingHint: '',
    });
  },

  onSaveNoteAndEcho() {
    const text = (this.data.draft || '').trim();
    if (!text) return;

    // 防止用户把翻卡手记误当作聊天框发送单句寒暄
    if (GREETING_RE.test(text) || text.length < 4) {
      this.setData({
        greetingHint: '这里是本机自省手记纸页，先写下一句此刻真正在意的事吧；如果想和 phil-coach 实时多轮对话，请直接点下方「在外部浏览器打开 phil-coach」。',
      });
      return;
    }

    const card = this.data.currentCard;
    const ack = buildContextAck(text);
    const nextQuestion = card.echo;
    const now = Date.now();
    const summary = text.length > 68 ? `${text.slice(0, 68)}…` : text;

    const note = {
      id: `note_${now}`,
      pathId: this.data.selectedPathId,
      pathLabel: this.data.activePathLabel,
      dateText: formatNoteDate(now),
      summary,
      promptQuestion: card.question,
      userText: text,
      echoText: `${ack}\n\n${nextQuestion}`,
      createdAt: now,
    };

    const nextNotes = [note].concat(this.data.savedNotes).slice(0, MAX_NOTES);
    try {
      wx.setStorageSync(NOTES_KEY, nextNotes);
    } catch {
      // 忽略写入异常
    }

    this.setData({
      savedNotes: nextNotes,
      expandedNoteId: note.id,
      draft: '',
      draftCountText: '',
      canSend: false,
      greetingHint: '',
      lastSavedPathId: this.data.selectedPathId,
      lastSavedQuestion: card.question,
      lastSavedUserText: text,
      lastEcho: { ack, nextQuestion },
    });
    wx.showToast({ title: '已存入本机自省手记', icon: 'success' });
  },

  launchSeededWebCoach({ pathId, question, userText } = {}) {
    const cleanText = (userText || '').trim();
    if (cleanText) {
      const targetUrl = buildSeededCoachUrl({ pathId, question, userText: cleanText });
      openExternalWeb({
        url: targetUrl,
        displayUrl: `${config.siteUrl}/phil-coach（已附带本篇手记话题）`,
        modalTitle: '已复制带手记话题的深聊链接',
        title: 'phil-coach · 接着这篇手记在浏览器深聊',
        subtitle: '受微信规则限制，小程序无法直接拉起外部手机浏览器。请切到你的手机默认浏览器（如 Safari）地址栏「粘贴并前往」，phil-coach 会自动以这篇手记为启始话题开启多轮深聊。',
      });
      return;
    }
    openExternalWeb({
      url: `${config.siteUrl}/phil-coach`,
      title: 'phil-coach · 网页完整版（支持多轮对话与语音陪伴）',
      subtitle: '受微信规则限制，小程序无法直接拉起外部手机浏览器。已为你复制完整网址，切到手机默认浏览器（如 Safari）地址栏粘贴即可打开深聊。',
    });
  },

  onCopyLastDraft() {
    const text = this.data.lastSavedUserText || (this.data.draft || '').trim();
    if (!text) return;
    wx.setClipboardData({
      data: text,
      success() {
        wx.showToast({ title: '已复制刚才写下的文字', icon: 'none' });
      },
    });
  },

  onOpenWebCoachWithEcho() {
    this.launchSeededWebCoach({
      pathId: this.data.lastSavedPathId || this.data.selectedPathId,
      question: this.data.lastSavedQuestion || (this.data.currentCard && this.data.currentCard.question),
      userText: this.data.lastSavedUserText,
    });
  },

  onStartCoachFromNote(e) {
    const { id } = e.currentTarget.dataset;
    const note = this.data.savedNotes.find(n => n.id === id);
    if (!note) return;
    this.launchSeededWebCoach({
      pathId: note.pathId || LABEL_TO_PATH_ID[note.pathLabel] || 'open',
      question: note.promptQuestion || '',
      userText: note.userText || '',
    });
  },

  onOpenWebCoach() {
    const rawDraft = (this.data.draft || '').trim();
    if (rawDraft && !GREETING_RE.test(rawDraft) && rawDraft.length >= 2) {
      this.launchSeededWebCoach({
        pathId: this.data.selectedPathId,
        question: (this.data.currentCard && this.data.currentCard.question) || '',
        userText: rawDraft,
      });
      return;
    }
    this.launchSeededWebCoach({});
  },

  onToggleNote(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    this.setData({
      expandedNoteId: this.data.expandedNoteId === id ? '' : id,
    });
  },

  onCopySavedNote(e) {
    const { id } = e.currentTarget.dataset;
    const note = this.data.savedNotes.find(n => n.id === id);
    if (!note) return;
    const lines = [`【${note.pathLabel} · ${note.dateText}】`];
    if (note.promptQuestion) lines.push(`问句：${note.promptQuestion}`);
    lines.push(`我的书写：${note.userText}`);
    if (note.echoText) lines.push(`林间回声：${note.echoText}`);
    wx.setClipboardData({
      data: lines.join('\n\n'),
      success() {
        wx.showToast({ title: '已复制该篇手记', icon: 'none' });
      },
    });
  },

  onDeleteNote(e) {
    const { id } = e.currentTarget.dataset;
    if (!id) return;
    wx.showModal({
      title: '删除这篇手记？',
      content: '删除后仅从本机移除，无法恢复。',
      confirmText: '删除',
      cancelText: '保留',
      success: (res) => {
        if (!res.confirm) return;
        const nextNotes = this.data.savedNotes.filter(n => n.id !== id);
        try {
          wx.setStorageSync(NOTES_KEY, nextNotes);
        } catch {
          // 忽略
        }
        this.setData({
          savedNotes: nextNotes,
          expandedNoteId: this.data.expandedNoteId === id ? '' : this.data.expandedNoteId,
        });
      },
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
      title: '向内对话 · 启发问句翻卡与本机自省手记',
      path: '/pages/phil-coach/index',
      imageUrl: SHARE_IMAGE_URL,
    };
  },

  onShareTimeline() {
    return {
      title: '附近森林 · 向内对话（本机自省手记）',
      imageUrl: SHARE_IMAGE_URL,
    };
  },
});
