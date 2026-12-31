// 不要加 as const：那会把每个值锁成字面量类型（'初次见面' 而不是 string），
// 英文字典就一个字都赋不进去。键的完整性由 typeof 检查，值要保持 string。
//
// /phil-coach（导航里的「向内对话」）这一页的全部文字：页头、对话界面（experience）、
// 下面「关于这段对话」里收起来的介绍 / 四重身份 / FAQ、反馈区。

/** 四重身份卡片上的三行字 */
export type PhilRoleCopy = { name: string; when: string; how: string };

export const philCoach = {
  metaTitle: '向内对话 · 附近森林',
  metaDescription:
    'phil-coach 是附近森林里一个会回应的树洞：当你想被听见、想把一团乱慢慢理清时，有一段温柔的对话陪你回到自己。',

  /**
   * 页头只剩一个竖排的书名和一句问话（问话就是开场白，见 experience.opening），
   * 输入框紧跟在下面：进来就能说，不用往下翻。介绍、FAQ、反馈都收进下面「关于这段对话」。
   */
  page: {
    title: '向内对话',
    /** 书名旁边那行竖排小字，像书封上的作者名 */
    byline: 'phil-coach',
    aboutTitle: '关于这段对话',
    feedbackSummary: '留下反馈 · 想咨询真人教练',
  },

  intro: {
    title: 'phil-coach 是什么？',
    origin:
      '它是附近森林种下的一位 virtual coach 陪伴者。名字里的「phil」，取自希腊语 Philia——朋友之间那种平等、不占有的爱。',
    /** 中间那截「先听你说完…」在页面上是加重的一行，所以拆成三段 */
    listenBefore:
      '你可以把它当作一个会回应的树洞：开心的、难过的、说不出口的，都可以放进来。它读过许多教练与心理学的书，但它最被认真教过的一件事，是',
    listenAccent: '先听你说完，而不是急着给答案',
    listenAfter: '。它不评判你，也不替你做决定——它相信答案在你身上，它只是陪你把答案找出来。',
    howBefore:
      '用它没有任何门槛：直接在上面的框里说，或先挑一条此刻最像你的小径，然后像对一个可信的人说话那样，想到什么说什么——不用组织语言，错别字也没关系。它一次只问一个问题；',
    howAccent: '不用急着答得「对」，答得真就好',
    howAfter: '。想停就随时停，这段对话不会被保存，说完就散。',
    disclaimer:
      '一件要说在前面的事：它不是心理咨询，也不是医疗服务。如果你正走在很深的低谷里，请同时找身边可信的人或专业支持——你值得被更结实地接住。',
  },

  roles: {
    title: '四种靠近你的方式',
    note: '你不用先想清楚自己需要哪一种。话说到哪儿，它就成为哪一面——而更多的时候，它只是在认真听。',
    /** 卡片上的 when / how 后面由页面补一个句号：中文是「。」，英文是「.」 */
    sentenceEnd: '。',
    /**
     * 四重身份的文字本身住在 src/lib/philCoach.ts 的 PHIL_ROLES 里，那个文件这轮不动，
     * 所以中文直接从 PHIL_ROLES 渲染，这里是空的；英文字典按 role.id 覆盖。
     * 好处是中文只有一处源，不会和 PHIL_ROLES 各说各话。
     */
    byId: {} as Record<string, PhilRoleCopy>,
    boundaryLabel: '与真人教练的分界：',
    boundaryBody:
      '教练的功夫里有「三层聆听」的说法——第一层，人一边听、一边想着自己要说什么；第二层，全部注意力都在对方身上；第三层，还能听见语言之外的一切：语调的颤、句子间的停顿、身体的姿态、现场流动的能量。phil-coach 在文字里能做到接近第二层的专注；第三层，以及用真实关系与生命经验和你共创，仍然属于真人。',
    inviteBefore: '当你想被一个真实的人完整地听见，这片森林里就有正在生长的同行者——去',
    inviteLink: '创造者平台',
    inviteAfter: '看看。',
  },

  faq: {
    privacy: {
      question: '我说的话，谁会看到？',
      answer:
        '对话不会出现在任何公开页面，也不会给其他森林用户看到。为了生成回应，你写下的文字、发出的图片或附上的文档文字会在那一刻经由附近森林的服务器，交给第三方 AI 模型处理——只为这一件事。',
    },

    memory: {
      question: '数据会留下吗？它下次还记得我吗？',
      p1: '对话内容（包括你发出的图片与附上的文档）不会写入附近森林的数据库；关掉这个标签页就散了，下次来它不会记得聊过什么。（为了不让你聊到一半去登录、回来发现内容没了，这段对话会临时存在你自己的浏览器里，关掉标签页即清除，不会上传给我们。）但诚实地说：模型服务商可能按它们的规则短期留存数据，所以我们不承诺全链路「零留存」。请不要写或上传身份证号、住址、财务或医疗资料这类敏感信息，也请照顾好别人的隐私。聊到想留住的话，用对话下面的「把这段留给自己」带走它；主动「留住这一段」也只保存对话文字记录，不保存原图与原文档文件。',
      /** 这一段里有两处加重，所以拆成五截 */
      p2Before:
        '另外说明白：聊过七八句之后，我们会请你用邮箱确认一次（已经注册过的直接登录，第一次来的可以只留一个称呼）——这只是为了认识你、开通免费使用，我们会记得',
      p2Keep: '你是谁与使用的时间',
      p2Middle: '，但',
      p2NotSaved: '对话内容仍然不保存',
      p2After: '（注册用户主动「留住」的除外）。',
      /** 中间夹着一个去注册的链接 */
      p3Before: '你也可以选择让它记得：',
      p3Link: '成为森林里的一棵树',
      p3After:
        '（注册）之后，对话里真正重要的那一段，你可以亲手点「留住这一段」——明示同意才会保存，存进你自己的节点页，只有你看得到、随时可以删；下次再来，phil-coach 会轻轻接上：「上次你说想试试早睡——后来呢？」没留住的，它每次见你，都是第一次。',
    },

    /** 规则住在 lib/philCoachAccess.ts，改日期时两边一起改 */
    free: {
      question: '免费能用多久？',
      answer:
        '11 月 15 日（含，北京时间）之前成为森林里的一棵树，可以免费使用 3 个月：10 月 15 日之前就在的老朋友，从 10 月 15 日算起；之后加入的，从加入那天算起。11 月 15 日之后加入的，免费试用 14 天。免费期结束后，对话页上会出现「申请继续使用」，点一下，我们看到后会再为你开 3 个月，通过后发邮件告诉你。',
    },

    therapy: {
      question: '它和心理咨询有什么不同？',
      answer:
        '心理咨询与治疗，是由受过专业训练的人，在稳定的关系和专业伦理里，去理解和处理心理困扰。phil-coach 不做诊断、不做治疗、也不做危机干预，它只适合日常的自我梳理与探索。如果痛苦已经持续影响你的睡眠、工作和生活，或你有伤害自己的念头，请联系专业心理支持、当地急救，和身边可信任的人——那不是软弱，是对自己认真。',
    },
  },

  experience: {
    // —— 还没开口时：问话 + 输入框 + 下面一排可选的小径 ——
    start: {
      pathsLabel: '也可以先选一条小径（不选也行）',
      trust: '不是心理咨询 · 对话默认不保存',
      trustMore: '开口之前想知道的',
      /** 身份还没确认完（刚打开页面那一两秒）：能打字，先不能发 */
      preparing: '正在准备…',
    },
    /**
     * 小径的文字。四条是可选的小径（输入框下面那排）；open 是没选、直接开口的那一种，
     * 不出现在那排里，只在「留住」的记忆列表上当标题用。
     * llmHint（给大模型的意图提示）留在 lib/philCoach.ts 里，那个不展示给人看，也不用翻。
     */
    paths: {
      heard: { label: '我想被听见', hint: '心里堵着点什么，先不急着解决' },
      untangle: { label: '我有点乱，想理理', hint: '很多事挤在一起，想看清方向' },
      choice: { label: '我在一个选择前纠结', hint: '两边都放不下，来回权衡' },
      mirror: { label: '我想认识此刻的自己', hint: '停下来，照见现在的自己' },
      open: { label: '随心聊聊', hint: '' },
    },

    /** 免费期浮层里的日期写法（规则见 lib/philCoachAccess.ts） */
    access: {
      /** 2027-01-15 → 2027 年 1 月 15 日 */
      formatDay: (day: string) => {
        const [y, m, d] = day.split('-').map(Number);
        return `${y} 年 ${m} 月 ${d} 日`;
      },
    },

    // 只有登录成员看得到：把注册资料导给 phil-coach 当记忆
    profile: {
      importing: 'phil-coach 正在读你的资料，好认识你…',
      known: 'phil-coach 已经认识了你的资料。',
      unknown: '让 phil-coach 先认识一下你的资料吧。',
      reimport: '重新导入',
      import: '导入我的资料',
    },

    /**
     * 开场白。轮换着用，登录并导入过资料的才带称呼。
     * 英文那边语序不一样，所以整句写成函数，不要在外面拼。
     */
    opening: {
      named: {
        v1: (name: string) => `Hi，${name}，今天想和我聊点什么？`,
        v2: (name: string) => `Hi，${name}。此刻有什么想和我说说？`,
        v3: (name: string) => `${name}，我在。你想从哪里开始聊起？`,
        v4: (name: string) => `见到你了，${name}。今天想把什么带到这里？`,
      },
      anon: {
        v1: 'Hi，今天想和我聊点什么？',
        v2: '我在。此刻有什么想和我说说？',
        v3: '不用想得太完整，你想从哪里开始聊起？',
        v4: '见到你了。今天想把什么带到这里？',
      },
    },

    // —— 进到对话里之后 ——
    ephemeral: '这一段只在此刻发生，不会被保存 · 说完就散',
    restart: '新对话',
    /** 对话进行中，输入框给读屏念的名字（页头那句问话这时已经是旧话了） */
    replyLabel: '你的回应',
    restartConfirm: '开始新的对话？刚才这一段会散掉。想留着的话，先点「把这段留给自己」复制下来。',
    /** 用户那一侧气泡的署名 */
    me: '我',
    transcribing: '正在把这段话变成文字…',
    thinking: '我在听，等我把你刚才说的放在心里看一看…',
    /** 复制整段对话时，给每一句加的前缀 */
    copyPrefix: { coach: 'phil-coach：', me: '我：' },

    send: '发送',
    sending: '正在回应',
    copy: '把这段留给自己',
    copied: '已复制',
    tidying: '正在顺一遍刚才的话…',
    /** 输入框右下角的字数。到顶时换成另一句，不显示数字 */
    draftLimit: '已到 1200 字上限',
    draftCount: (used: number) => `${used}/1200 字 · ⌘/Ctrl + Enter 发送`,

    // 把这一段存进记忆
    keep: {
      idle: '留住这一段',
      saving: '正在留住…',
      done: '已留住 · 下次它会记得',
      failed: '没留上，再试一次',
    },

    // 内省问题卡（A 方案：经典 20 卡 + 已登录社员专属 3 卡）
    prompts: {
      personalPill: '今日专属一问',
      personalHint: '结合你的资料与近期留住的觉察 / 小行动，为你准备的切入口',
      classicBadge: (pathLabel: string, index: number, total: number) =>
        `${pathLabel} · 第 ${index} / ${total} 问`,
      personalBadge: (badge: string, index: number, total: number) =>
        `${badge || '今日专属'} · ${index} / ${total}`,
      prev: '← 上一题',
      next: '换一题 ↻',
      refreshPersonal: '重新生成',
      refreshing: '正在结合你的近况准备专属问题…',
      useCard: '就聊这一题 ↑',
      usingCard: '已选为开场问题',
      resetOpening: '换回默认问候',
    },

    // 页内「我留住的觉察与小行动」记录区（方案 1）
    records: {
      title: (count: number) => `我留住的觉察与小行动（${count}）`,
      pendingTodos: (count: number) => `${count} 项待尝试`,
      todoLabel: '小行动',
      continueChat: '接着这句聊 →',
      continueOpening: (text: string) =>
        `上次你留住了一句：「${text}」——这几天下来，想从哪里接着聊聊？`,
      justKeptTitle: '刚为你留住的觉察',
    },

    /**
     * 对话走到自然收尾之后、道别之前的一句邀请。
     * 只对「卡片还薄」的成员出现，语气要轻到可以完全忽略——
     * 不弹窗、不拦人、不预勾选。刚聊完一场好对话的人，
     * 答应的意愿远高于在墙上被拦住的那一秒。
     */
    inviteAfterClose: '今天这段挺深的。要不要也让 PhilCoach 以后都认识你，并走近附近森林？',
    inviteAfterCloseCta: '填写完个人信息',
    join: '成为森林里的一棵树',

    error: {
      send: '刚才这段没有送出去。可以稍后再试，或先把它留给自己。',
      resend: '刚才这段没有送出去。可以稍后再试。',
      retryCta: '再试一次',
      /** 流式回复说到一半断了：已经出来的那部分留在对话里（模型下一轮看到的就是你读到的） */
      interrupted: '回复说到一半断了，前面的部分先留着。可以接着说，或稍后再试。',
    },

    // —— 附件入口（＋ 号菜单） ——
    attach: {
      buttonLabel: '添加图片或文档（图片最多 6 张，支持 Word .docx / MD / TXT）',
      menuImage: '添加图片',
      menuImageHint: '相册、拍照或粘贴截图 · 最多 6 张',
      menuDoc: '添加文档',
      menuDocHint: 'Word (.docx)、MD、TXT · 最多 3 份',
      dropHint: '松开即可添加图片或文档（.docx / .md / .txt）',
    },

    // —— 图片 ——
    image: {
      addLabel: '添加图片（可拍照、选图或粘贴截图，最多 6 张）',
      addShort: '图片',
      removeLabel: '移除这张图片',
      preparing: '正在处理图片…',
      limitReached: '一次最多添加 6 张图片。',
      unsupported: '这张图片格式暂不支持，试试 JPG、PNG 或 WebP。',
      tooLarge: '图片太大了，压缩后仍超出限制，换一张试试。',
      visionUnavailable: '当前环境暂时无法看图，先用文字或语音聊聊吧。',
      sentAlt: (index: number) => `已分享的图片 ${index}`,
      previewClose: '关闭预览',
      dropHint: '松开即可添加图片或文档',
    },

    // —— 文档（.docx / .md / .txt） ——
    doc: {
      preparing: '正在读取文档…',
      removeLabel: '移除这份文档',
      previewOpenLabel: (name: string) => `查看已提取的文档文字：${name}`,
      limitReached: '一次最多添加 3 份文档。',
      charBudgetReached: '文档合计字数已达 20,000 字上限，超出的部分已自动截断。',
      truncatedTag: '已截断',
      charCount: (count: number) => `${count.toLocaleString('zh-CN')} 字`,
      legacyDoc: '暂不支持旧版 .doc 格式，请先另存为 .docx、.md 或 .txt 后再试。',
      unsupported: '暂不支持该文件格式，请选择图片或 .docx、.md、.txt 文档。',
      tooLarge: '文档超过 10MB 上限，请精简后再试。',
      empty: '这份文档里没有读到文字内容（若是纯图片扫描件，可直接选「添加图片」）。',
      corrupt: '文档读取失败，请确认文件未加密或损坏，或另存为 .docx / .txt 后再试。',
      previewClose: '关闭文档预览',
      previewHint: '以下为浏览器本地提取的纯文字内容，仅随本次对话发送，不会上传保存原文件',
      previewTruncatedHint: (count: number) =>
        `原文较长，已截取前 ${count.toLocaleString('zh-CN')} 字参与本次对话`,
    },

    // —— 语音 ——
    voice: {
      /** 录音/听写把字塞进输入框时撞上 1200 字上限 */
      overflowAll: '输入框已到 1200 字，这段录音没有加入。',
      overflowPart: '输入框已到 1200 字，这段话只有前面一部分被加入。',

      autoplayBlocked: '浏览器挡住了自动播放',
      autoplayCta: '点一下就能听',

      opening: '正在打开麦克风…',
      /** 录音中的计时，形如「正在听 · 0:07」 */
      listening: (elapsed: string) => `正在听 · ${elapsed}`,
      converting: '正在把话变成字…',

      // 直接说给它听
      speakLabel: '说完直接发给它',
      speakShort: '直接发',
      speakTitle: '按一下开始说，说完直接发给它',
      speakHint: '再次点击，说完直接发给它',
      speakStop: '再次点击以完成录音',
      speakPreparing: '正在准备',
      cancelRecording: '取消这段录音',

      // 听写进输入框
      dictateLabel: '说话变文字',
      dictateShort: '转文字',
      dictateTitle: '说话变文字，先进输入框，可改再发',
      dictateCancel: '取消听写',
      dictateDone: '完成听写',
      dictateExit: '退出听写',
      dictatingPlaceholder: '说吧，字会出现在这里…',
      draftPlaceholder: '照此刻真实的样子说就好…',

      cancel: '取消',
      done: '完成',
      exit: '退出',

      // 朗读回复
      readOn: 'phil-coach 的回复会读出来 · 点一下关掉',
      readOff: '打开后，phil-coach 的回复会用语音回复',
      readPreparing: '准备中',
      readStateOn: '语音回复 · 开',
      readStateOff: '语音回复 · 关',
      switchVoice: '点一下换个嗓音',
      /** 按句朗读：主线路和备用线路都没念出来 */
      speechUnavailable: '声音暂时没有准备好，可以稍后再试。',
      /** 按句朗读：声音到了却放不出来 */
      speechPlayFailed: '这段声音没能播放，可以稍后再试。',
    },

    // —— 登录 / 登记浮层 ——
    gate: {
      close: '先关闭，回去看对话',

      // 第一步：先验证邮箱；验证码通过之前不判断是否已注册，保护成员隐私
      eyebrow: '继续之前',
      title: '先确认是你，再接着聊',
      body: '用邮箱确认一次。已经注册过，验证后会直接登录；第一次来，验证后再选择轻登记或完整注册。',
      namePlaceholder: '怎么称呼你',
      emailPlaceholder: '你的邮箱',
      cta: '发送验证码',
      sending: '正在发送…',
      privacy: '邮箱只用于确认身份和登录，不会公开展示。',

      // 第二步：填验证码（就地完成，不跳页——对话在这个标签页里）
      codeSentTo: (email: string) => `验证码已发到 ${email}`,
      codeHint: '10 分钟内有效。没收到就看看垃圾邮件夹。',
      codePlaceholder: '六位验证码',
      codeCta: '确认并继续',
      verifying: '正在确认…',
      resend: '重新发送',
      resendIn: (seconds: number) => `${seconds} 秒后可重新发送`,
      changeEmail: '改一下邮箱',

      // 第三步：只有验证过、且确实还不是成员的人才会看到
      newTitle: '第一次来，选择你的方式',
      /** 选了轻登记之后那一屏的返回口 */
      newBack: '换一种方式',
      /** 选完之后那一屏的标题 */
      nameTitle: '怎么称呼你',
      /**
       * 导语只剩一件事要做：告诉他邮箱已经过关、不会再来一次。
       * 「这两条路各是什么」交给下面两颗按钮各自那行说明，别在这儿抢着说一遍。
       */
      newBody: '邮箱已经确认。选哪一条，都不会再发一次验证码。',
      lightJoin: '轻登记，继续对话',
      /** 说的是这一屏之后的下一步，不是数据库里存了什么——那句归 newPrivacy */
      lightDesc: '只留一个称呼，回去接着把话说完。',
      fullJoin: '完整注册节点',
      /**
       * 这三个词就是导航栏上的三扇门：回到自己 / 个体创造 / 遇见附近。
       * 不是在夸产品，是一张目录——第一次来的人读完这一行就知道里面有什么。
       *
       * 前面本来还有「走进附近森林——」，去掉了：那件事按钮自己说得清，
       * 而在窄屏上那半句会把整行挤到第二行，「相遇同行人。」的「人。」孤零零
       * 甩在下一行。现在两行说明都是 16 字，左边对齐、右边也齐。
       */
      fullDesc: '走进自我，分享创造，相遇同行人。',
      joining: '正在种下节点…',
      /** 后悔药。两颗按钮共用：选轻登记的怕被困住，选完整注册的怕现在没时间填 */
      newPrivacy: '轻登记只保存称呼和已验证邮箱，节点卡什么时候补都行。',

      // ── 第二道闸：成员了，但卡片还是薄的（轻两步建的），聊到 40 轮 ──
      profile: {
        eyebrow: '还差一点',
        title: '把你这棵树，长出叶子来',
        body: '我们已经聊了很久了。再往下走之前，想请你把节点卡填完整——正在做什么、关心哪些议题、在找什么样的人。填完之后，森林才认得出该把谁介绍给你。',
        cta: '去把卡片填完',
        /** 引到本人节点页的编辑器，不是重新注册 */
        note: '在你自己的节点页上编辑，几分钟就好。填完回来接着聊。',
      },

      // ── 第三道闸：免费期到了（规则见 lib/philCoachAccess.ts） ──
      trial: {
        eyebrow: '免费期已结束',
        title: '想继续和 phil-coach 聊下去吗？',
        body: (date: string) =>
          `你的免费使用在 ${date}结束了。点下面的按钮申请继续使用，附近森林看到后会为你再开 3 个月，通过后我们发邮件告诉你。`,
        /** 日期一时读不到时用 */
        bodyNoDate: '你的免费使用已经结束了。点下面的按钮申请继续使用，附近森林看到后会为你再开 3 个月，通过后我们发邮件告诉你。',
        cta: '申请继续使用',
        sending: '正在申请…',
        sent: '申请已经发出。通过后我们会发邮件告诉你，到时回来就能接着聊。',
        pending: '你已经申请过了，正在等我们通过。通过后会发邮件告诉你。',
        failed: '没申请上，稍后再试一次。',
        /** 被拦下的那句话还在屏幕上：提醒 ta 想留的话先带走 */
        note: '刚才这段对话还在。想留着的话，关掉这里，点「把这段留给自己」复制下来。',
      },
      error: {
        /** 不区分「码错了」和「这个邮箱没注册过」 */
        code: '验证码不对，或者已经过期了。可以重新发送一个。',
        tooMany: '试得有点多了，等几分钟再来。',
        send: '没发出去，稍后再试一次。',
        network: '网络不太顺，稍后再试。',
        join: '这次登记没有完成，请稍后再试。',
        verificationExpired: '这次邮箱确认已过期，请重新发送一个验证码。',
      },
    },
  },

  // 「关于这段对话」最后那一条：反馈 / 咨询真人教练（标题是 page.feedbackSummary）
  feedback: {
    lede: '这条小径还很年轻。你用下来的感受、期待，或想被一个真实的人陪一程的心意，都可以留在这里。',

    kindFeedback: '给点反馈',
    kindCoach: '想咨询真人教练',

    placeholderFeedback: '哪里让你觉得好、哪里还不对味，都可以说…',
    placeholderCoach: '说说你想被怎样陪伴，或此刻在经历什么…',
    contactFeedback: '想要回音的话，留个联系方式（选填）',
    contactCoach: '留个联系方式，方便我们找到你（微信 / 邮箱）',

    send: '送出',
    sending: '正在送出',
    failed: '没送出去，稍后再试一次。',

    /** 送出之后。前半句两种情况共用，后半句按选的类型分岔 */
    doneLead: '收到了，谢谢你愿意说。',
    doneFeedback: '你的每一句反馈，都会让这条小径长得更像它该有的样子。',
    doneCoach: '如果你留了联系方式，我们会尽快联系你，聊聊真人教练陪伴。',
    doneAgain: '再说一点',
  },

  // 「phil-coach 记得的」——只在节点主人自己的节点页渲染
  memories: {
    title: 'phil-coach 记得的',
    lede: '这些是你在对话里亲手选择留住的片段。它们只有你自己能看到，随时可以删除。',
    /** 一条都还没留住时。中间「回到自己」是个指向 /phil-coach 的链接 */
    empty: { before: '还没有留住的对话。下次在', link: '向内对话', after: '聊到重要处，点一下「留住这一段」。' },
    /** 由注册资料导进去的那条，不属于任何一条小径 */
    fromProfile: '来自你的资料',
    todoLabel: '小行动',
    expand: '展开这段对话',
    remove: '删除',
    removing: '删除中…',
    /** 中文写「2026年8月8日」，英文那边语序不一样，所以整句写成函数 */
    date: (y: number, m: number, d: number) => `${y}年${m}月${d}日`,
  },

  // 页底一行字链
  outro: {
    ctaJoin: '成为森林里的一棵树',
    ctaListen: '也去听听林间的声音',
  },
};
