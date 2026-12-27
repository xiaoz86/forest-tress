/**
 * 附近森林 · 小芽内置知识库与中文双字分词意图检索引擎
 * 完整移植主站 content/xiaoya/ 18 篇官方文档（30 个精编条目）与 knowledge.ts 检索权重算法，
 * 100% 纯内置静态知识与本地站内检索，零大模型调用。
 */

const { config } = require('./api.js');

const KNOWLEDGE_ENTRIES = [
  {
    id: 'mission-values',
    title: '附近森林的使命与价值观',
    pagePaths: ['/', '/about'],
    priority: 1,
    keywords: ['附近森林', '使命', '价值观', '初衷', '核心', '理念', '人先于工具', '关系先于效率', '科技', '是什么'],
    triggers: ['附近森林是什么', '为什么做附近森林', '核心价值观是什么'],
    answer: '「附近森林」想重新种下一片让人能够真实相遇、彼此支持与共同成长的关系土壤。\n\n我们把「人先于工具、关系先于效率」放在首位：这里不把一个人压缩成简历或流量标签，而是让每个人按照自己的节奏生长，从真实正在做的事和在乎的价值里，遇见合适的人。',
    followup: '想详细了解森林的缘起，可以去「森林来处」阅读七章完整初心，或直接去官网体验全功能。',
    suggestions: [
      { label: '阅读森林来处', href: '/about' },
      { label: '走进创造者森林', href: '/creators' },
    ],
  },
  {
    id: 'forest-metaphor',
    title: '为什么是森林、树、节点、根系与种子',
    pagePaths: ['/', '/about', '/creators'],
    priority: 1,
    keywords: ['森林', '树', '节点', '根系', '枝叶', '种子', '隐喻', '一棵树', '为什么叫'],
    triggers: ['每个人是一棵树是什么意思', '为什么叫附近森林', '树和根系代表什么'],
    answer: '「附近森林」借用了一组平等而不分高下的隐喻：\n• 树：一位完整而独特的人，按自己的节奏生长；\n• 节点：一个人在森林里留下的坐标，写着正在做的事与关心议题；\n• 根系：地下看不见却彼此相连的理解、互助与信任；\n• 枝叶：已经长出来的经验、作品与表达；\n• 种子：还没完成、却值得照料的愿望与念头。',
    followup: '树不需要长成同一种样子，种子也不比成品低一级。',
    suggestions: [
      { label: '去创造者森林看每棵树', href: '/creators' },
      { label: '阅读森林来处', href: '/about' },
    ],
  },
  {
    id: 'design-philosophy',
    title: '纸感、留白与「小桌子」的设计语言',
    pagePaths: ['/', '/about', '/launch'],
    priority: 2,
    keywords: ['设计', '纸感', '森林绿', '留白', '桌子', '小桌子', 'logo', '气质', '为什么这样设计'],
    triggers: ['什么是小桌子', '为什么是纸感界面', '设计理念是什么'],
    answer: '书店、沙龙、一次认真组织的深谈，都像摆下一张小桌子——让人之间既有舒适的距离，也能坐下来好好说话。\n\n全站选用温润纸张底色、深林绿与大面积留白，就是希望界面像一张可以「先坐一会儿」的安静桌面，不被红点和焦急推着走；而「树、两个人、根系与开放圆环」的标志，表达着独立而又相联的关系。',
    followup: '',
    suggestions: [
      { label: '阅读上线手记', href: '/launch' },
      { label: '前往森林来处', href: '/about' },
    ],
  },
  {
    id: 'community-principles',
    title: '附近森林生态社区的相处原则',
    pagePaths: ['/about', '/shares', '/creators'],
    priority: 1,
    keywords: ['相处原则', '原则', '真诚', '互助', '共创', '尊重', '边界', '规则', '氛围'],
    triggers: ['生态社区有哪些相处原则', '这里怎么相处'],
    answer: '附近森林不是追逐曝光或交换名片的群，这里鼓励这样的相处方式：\n1. 先把对方当成一个具体的人，认真听见，再谈建议或合作；\n2. 清楚表达自己能提供什么、在寻找什么，也允许暂没有答案；\n3. 分享经验与作品时尊重署名、授权与隐私；\n4. 允许不同节奏，不催促任何人公开、社交或立刻回应。',
    followup: '',
    suggestions: [
      { label: '阅读森林来处', href: '/about' },
      { label: '查看森林纪事', href: '/shares' },
    ],
  },
  {
    id: 'product-map',
    title: '附近森林的完整地图与各栏目分工',
    pagePaths: ['/', '/launch'],
    priority: 1,
    keywords: ['地图', '栏目', '功能', '首页', '入口', '开始', '怎么逛', '有什么', '怎么用'],
    triggers: ['我刚来到这里先从哪里开始', '小程序里可以做什么', '有哪些栏目'],
    answer: '在附近森林这片随身缩小版里，五个核心栏目各有各的节奏：\n• 首页：了解整体理念、看本周推荐创造者与关系共鸣；\n• 林间探索：用 1 分钟呼吸暂停与正念音频/自然声景让自己慢下来；\n• 向内对话：用启发问句翻卡写本机私密自省手记（也可以一键把当前手记作为话题，去手机浏览器打开网页完整版 phil-coach 深聊）；\n• 创造者森林 & 附近星空：了解专注于身心成长、正念练习与生命探索的创造者资料与星空位置；\n• 森林纪事 & 来处：阅读 11.21 对谈长文、森林缘起并通过微信客服联系主创。',
    followup: '',
    suggestions: [
      { label: '林间探索', href: '/meditations' },
      { label: '向内对话', href: '/phil-coach' },
      { label: '创造者森林', href: '/creators' },
    ],
  },
  {
    id: 'xiaoya-vs-philcoach',
    title: '小芽与向内对话（phil-coach）有什么区别',
    pagePaths: ['/', '/phil-coach'],
    priority: 1,
    keywords: ['区别', '不同', '小芽', 'philcoach', 'phil-coach', '向内对话', '职责', '边界', '分别'],
    triggers: ['小芽和向内对话有什么不同', 'philcoach 和小芽区别'],
    answer: '我和「向内对话」分工很清晰：\n• 小芽（我）负责「问路与站内导览」：帮你理解森林理念、各栏目做什么、查找正念声音与创造者个人页；\n• 向内对话（phil-coach）负责「向内整理与自我梳理」：当你想倾诉、理一理一团乱麻，或在选择前纠结时去那里——小程序内提供启发问句翻卡与本机手记，网页完整版则提供多轮深聊与语音陪伴。',
    followup: '',
    suggestions: [
      { label: '打开向内对话', href: '/phil-coach' },
      { label: '外部浏览器打开 phil-coach', href: 'web:/phil-coach' },
    ],
  },
  {
    id: 'phil-coach-intro',
    title: '向内对话（phil-coach）怎么使用与网页完整版',
    pagePaths: ['/phil-coach', '/'],
    priority: 1,
    keywords: ['向内对话', '自省', '翻卡', '手记', '备忘录', '四条小径', '倾听', '完整版', '对话', '语音'],
    triggers: ['四条自省小径分别适合什么', '向内对话怎么用', '怎么和philcoach语音聊天'],
    answer: '「向内对话」备有四条起点：我想被听见（接住情绪）、我有点乱想理理（分清可控点）、我在选择前纠结（看清价值天平）、我想认识此刻的自己（留意充能与耗电）。\n\n在小程序里可以翻看 20 张教练启发问句卡并把思考存成本机私密手记；如果需要多轮连续对话、语音回复或「留住这一段」长期记忆，点「在外部浏览器打开 phil-coach」复制到手机浏览器即可畅用完整版。',
    followup: '',
    suggestions: [
      { label: '前往向内对话', href: '/phil-coach' },
      { label: '外部浏览器打开 phil-coach', href: 'web:/phil-coach' },
    ],
  },
  {
    id: 'phil-coach-memory',
    title: '本机手记隐私与完整版「留住这一段」记忆机制',
    pagePaths: ['/phil-coach'],
    priority: 2,
    keywords: ['保存', '记忆', '留住这一段', '资料种子', '本地', '缓存', '丢失', '删除'],
    triggers: ['手记会保存在哪里', '如何留住重要对话片段'],
    answer: '在小程序的「向内对话」里，你写下的手记只保存在自己手机微信的本地缓存中，随时可展开复制或单条删除，不会上传服务器。\n\n如果你在浏览器打开网页完整版（nearby-forest.club/phil-coach）并完成邮箱登录后，还能主动点击「留住这一段」保存重要洞见片段或导入自己的节点资料种子，且只有你自己可见、随时可删。',
    followup: '',
    suggestions: [
      { label: '前往向内对话', href: '/phil-coach' },
      { label: '外部浏览器打开 phil-coach', href: 'web:/phil-coach' },
    ],
  },
  {
    id: 'meditation-sounds',
    title: '林间探索的四类声音与正念练习',
    pagePaths: ['/meditations', '/'],
    priority: 1,
    keywords: ['林间探索', '冥想', '引导冥想', '纯声音', '手碟', '颂钵', '雨声', '正念', '听什么', '音频'],
    triggers: ['我该从哪条声音小径开始', '引导冥想睡眠系列和纯声音有什么不同', '林间探索怎么听'],
    answer: '「林间探索」分为四组：\n1. 引导冥想：包含走入正念、正念生活、正念与情绪、自我关怀、内在整合等，有温柔人声带领练习，新手建议从「走入正念 · 暂停进入当下」开始；\n2. 睡眠系列：从觉察呼吸与身体扫描开始安顿夜晚；\n3. 自然声景：纯雨声、颂钵与手碟，可开启循环作为专注或助眠背景；\n4. 四时静观：结合二十四节气的观察随笔。',
    followup: '如果某段曲目显示「整理中」，表示主理人还在录制打磨，不是设备故障。',
    suggestions: [
      { label: '走进林间探索', href: '/meditations' },
    ],
  },
  {
    id: 'breath-timer',
    title: '一分钟 4-2-6 呼吸引导节奏器怎么用',
    pagePaths: ['/meditations'],
    priority: 1,
    keywords: ['呼吸', '4-2-6', '一分钟', '暂停', '焦虑', '紧张', '心跳', '喘口气', '节奏器'],
    triggers: ['林间呼吸练习怎么配合使用', '很焦虑怎么办', '一分钟呼吸是什么'],
    answer: '在「林间探索」顶部内置了一个 1 分钟 4-2-6 呼吸引导器：点「开始 1 分钟」后，跟着文字节拍缓慢吸气 4 秒、轻轻停驻 2 秒、再柔和呼气 6 秒——拉长呼气能温和地安定神经系统，帮你从纷乱思绪里先回到此刻的身体。',
    followup: '做完 1 分钟呼吸后，再顺手选一段正念音频或去向内对话写几行字，状态会很不同。',
    suggestions: [
      { label: '去试 1 分钟呼吸', href: '/meditations' },
    ],
  },
  {
    id: 'sleep-series',
    title: '睡眠系列（改善睡眠）与练习建议',
    pagePaths: ['/meditations'],
    priority: 1,
    keywords: ['睡眠', '失眠', '睡不着', '熬夜', '夜晚', '身体扫描', '睡前', '放松', 'Wendy'],
    triggers: ['睡不着听什么', '改善睡眠有什么内容'],
    answer: '「改善睡眠」由 GGSC 认证正念教师 Wendy 老师录制，从呼吸觉察、聆听身体到身体扫描，循序陪人把白天紧绷的思绪放下来。不鼓励一次赶着听完，建议每晚睡前听一段就好。\n\n小程序内已收录全部 21 段目录：前 3 段可直接在小程序里免费收听，其余 18 段完整音频可一键复制网址前往附近森林官网网页版继续聆听。若是长期严重失眠，也请同步咨询专业医疗或睡眠支持。',
    followup: '',
    suggestions: [
      { label: '去听睡眠系列', href: '/meditations' },
    ],
  },
  {
    id: 'self-care-kristin',
    title: '自我关怀小径的来源与练习重点',
    pagePaths: ['/meditations'],
    priority: 2,
    keywords: ['自我关怀', '自责', '善良', '慈心', '和解', '悦纳', 'Kristin', '困难时刻'],
    triggers: ['自我关怀小径是什么', '总是在心里苛责自己怎么办'],
    answer: '「自我关怀」参考了 Kristin Neff 等学者发展出的正念自我关怀取向：不急着改造或批判自己，而是练习在挫败与低落时刻，用对待珍重朋友般的理解与善意重新靠近自己（正念觉察 + 共同人性 + 自我友善）。',
    followup: '',
    suggestions: [
      { label: '前往林间探索', href: '/meditations' },
    ],
  },
  {
    id: 'solar-terms',
    title: '四时身心：二十四节气静观随笔',
    pagePaths: ['/meditations'],
    priority: 2,
    keywords: ['四时身心', '节气', '二十四节气', '处暑', '顺应时令', '四季', '收敛'],
    triggers: ['四时身心是什么', '二十四节气在哪里看'],
    answer: '「四时身心」是围绕一年二十四次节气转身而准备的静观专题。第一篇从「处暑｜慢下来，开始收藏能量」起步，提醒人在暑气渐收、由夏入秋时顺应天地节奏收敛储藏，其他节气随笔也会跟着时令逐一落进来。',
    followup: '',
    suggestions: [
      { label: '去林间探索看四时静观', href: '/meditations' },
    ],
  },
  {
    id: 'creator-directory',
    title: '创造者森林与拒绝热度排名的原则',
    pagePaths: ['/creators', '/'],
    priority: 1,
    keywords: ['创造者森林', '创造者', '名录', '搜索', '筛选', '排序', '热度', '推荐权重', '城市', '方向'],
    triggers: ['创造者森林里可以发现什么', '为什么这里不按热度排序', '怎么筛选找人'],
    answer: '「创造者森林」里聚集了专注于身心成长、正念练习与生命探索的创造者资料、实践方向与支持介绍。我们刻意不设点赞数、粉丝数、热度榜或付费置顶排序——每一棵树都平等地拥有自己的同心圆名片。\n\n你可以在顶部搜索框输入名字、城市（如「上海」「北京」）或关注方向关键词来找人，也可以点开每棵树阅读完整档案。',
    followup: '',
    suggestions: [
      { label: '走进创造者森林', href: '/creators' },
      { label: '抬头看附近星空', href: '/sky' },
    ],
  },
  {
    id: 'node-profile',
    title: '节点卡与个人档案不是简历',
    pagePaths: ['/creators', '/about'],
    priority: 2,
    keywords: ['节点卡', '资料', '档案', '正在做的事', '能提供', '寻找', '种子', '简历'],
    triggers: ['节点卡上面写着什么', '创造者个人页里能看到什么'],
    answer: '节点卡不是用来求职或标榜履历的简历，而是帮助人彼此认出的坐标：上面写着 TA 最近在做的事、一路走来的经历、一直看重的价值、能提供给他人的支持、正在寻找的连接，以及心里悄悄种下的一颗种子。',
    followup: '',
    suggestions: [
      { label: '打开创造者森林', href: '/creators' },
    ],
  },
  {
    id: 'personal-website-space',
    title: '个人网页空间（/@名字）怎么在外部浏览器打开',
    pagePaths: ['/creators', '/'],
    priority: 1,
    keywords: ['个人网站', '个人空间', '网页', '短链', '外部浏览器', '主题', '预约', '报名', '怎么打开'],
    triggers: ['怎么打开创造者的个人网站', '怎么去网页完整版看个人空间'],
    answer: '每位创作者都在附近森林拥有自己的专属个人页（已开通独立空间的访问地址为 nearby-forest.club/@名字）。\n\n你在小程序里点开任一位创造者的个人页即可阅读 TA 的故事与实践方向；如果想要在外部浏览器打开完整个人页进行活动报名或互动，拉到个人页最底部点击「在外部浏览器打开个人页 ↗」即可一键复制网址切到浏览器打开。',
    followup: '',
    suggestions: [
      { label: '去选一位创造者看看', href: '/creators' },
    ],
  },
  {
    id: 'works-shelf',
    title: '作品书架与「不必等足够完整才开始」',
    pagePaths: ['/creators'],
    priority: 2,
    keywords: ['作品', '作品书架', '播客', '长文', '项目', '未完成'],
    triggers: ['作品书架是什么', '什么算是作品'],
    answer: '作品书架收集着每棵树旁长出的播客、长文、产品、活动片段与持续中的实验。附近森林相信「创造不必等到足够完整才被看见」——哪怕是一个正在成形中的念头和练习记录，也能成为同频者走近你的第一缕线索。',
    followup: '',
    suggestions: [
      { label: '走进创造者森林', href: '/creators' },
    ],
  },
  {
    id: 'creator-sky-overview',
    title: '附近星空与创造者森林的两种视角',
    pagePaths: ['/sky', '/creators', '/'],
    priority: 1,
    keywords: ['附近星空', '星空', '星辰', '星光卡', '星座', '区别', '镜头'],
    triggers: ['附近星空和创造者森林有什么不同', '星空的三个镜头分别看什么'],
    answer: '「创造者森林」回答「每个人在做什么」，而「附近星空」换了一片夜空来回答「我能看见谁、谁在跟我相近的方向发光」。\n\n页面里的三个观星镜头分别看：\n• 今夜靠近的星：共聚在相近高频议题下的星辰集群；\n• 正在形成的星座：结合成员专注方向凝结出的共创星群；\n• 新升起的星：最近新收录进森林的伙伴。',
    followup: '',
    suggestions: [
      { label: '去附近星空看看', href: '/sky' },
      { label: '回到创造者森林', href: '/creators' },
    ],
  },
  {
    id: 'creator-sky-fairness',
    title: '为什么星辰大小明暗不表示任何排名',
    pagePaths: ['/sky'],
    priority: 1,
    keywords: ['星的大小', '排名', '亮', '暗', '为什么', '公平', '推荐', '权重', '微光'],
    triggers: ['为什么星的大小不代表排名', '怎样让自己的星更亮'],
    answer: '夜空里的星有大有小、有明有暗，只由创造者标识稳定算出来，用来模拟真实夜空里远近错落的微光感——它完全不表示人气、付费、等级或任何推荐权重。\n\n附近森林刻意拒绝排行榜和社交积分游戏：这里没有任何可以刷上去的「更亮」，唯一真实的只有「今夜有多少颗星正在各自发光」。',
    followup: '',
    suggestions: [
      { label: '抬头看附近星空', href: '/sky' },
    ],
  },
  {
    id: 'creator-sky-optout',
    title: '如何在官网选择不进入附近星空或调整公开范围',
    pagePaths: ['/sky', '/creators'],
    priority: 2,
    keywords: ['不进入星空', '隐藏', '取消', '出现在星空', '关闭', '隐私'],
    triggers: ['可以不出现在附近星空吗', '如何关闭星空展示'],
    answer: '可以单独关闭。只需在手机或电脑浏览器登录附近森林官网（nearby-forest.club）进入自己的个人资料编辑页，取消勾选「出现在「附近星空」里」即可。关闭后你的档案仍可留在创造者森林，但不会聚入星空夜幕。',
    followup: '',
    suggestions: [
      { label: '外部浏览器打开官网', href: 'web:/' },
    ],
  },
  {
    id: 'forest-chronicle',
    title: '森林纪事里的近期活动与共创纪实',
    pagePaths: ['/shares', '/about'],
    priority: 1,
    keywords: ['森林纪事', '近期活动', '活动日程', '共创纪实', '纪实', '分享', '活动', '11.21', '积极希望'],
    triggers: ['森林纪事里收录了哪些内容', '11.21积极希望围坐谈了什么'],
    answer: '「森林纪事」收集了两类内容：\n• 近期活动：正在开放或预告的主题聚会与线上线下共创；\n• 共创纪实：目前完整收录了 11.21 主创团队线上围坐共创《积极希望》的 113 段完整图文回顾——大家从一个小问题「最近还有什么让你愿意再往前一点」开始，先真实地听见彼此，再把微光还给对方。',
    followup: '',
    suggestions: [
      { label: '前往森林纪事阅读', href: '/shares' },
    ],
  },
  {
    id: 'offline-tables',
    title: '线下正在发生的六种相遇形式',
    pagePaths: ['/about', '/shares'],
    priority: 2,
    keywords: ['线下', '小桌子对话', '城市节点', '沙龙', '共读', '世界咖啡', '工作坊', '见面'],
    triggers: ['线下会有哪些活动形式', '小桌子对话是怎么聊的'],
    answer: '在「森林来处」里记录了六种让信任落入现实的线下形式：\n1. 小桌子对话（3–6 人围绕一个真议题慢聊深听）；\n2. 城市节点见面（认识同一城市的同行伙伴）；\n3. 主题沙龙；\n4. 共读与共学小组；\n5. 微型世界咖啡（每轮换桌交叉对话）；\n6. 共创工作坊（一起把小想法做成行动）。',
    followup: '',
    suggestions: [
      { label: '阅读森林来处', href: '/about' },
      { label: '查看近期活动', href: '/shares' },
    ],
  },
  {
    id: 'community-participation',
    title: '如何参与附近森林与联系两位发起人',
    pagePaths: ['/about', '/'],
    priority: 1,
    keywords: ['加入', '参与', '生态社区', '主创', '联系', '小z', 'wendy', '客服', '反馈', '怎么加入'],
    triggers: ['怎么加入附近森林', '怎么联系主创团队', '怎样参与生态社区'],
    answer: '有两种方式走近这片森林：\n1. 想跟进小程序体验、给森林团队留言或询问线下相聚：在「森林来处」页面最下方，直接点击「联系附近森林主创团队」官方微信客服按钮，就能直接给我们（发起人小 Z 与联合发起人 Wendy）发消息；\n2. 想在完整版官网注册并建立自己的个人节点网页：在「首页」最下方点击「成为森林里的一棵树 · 外部浏览器打开官网 ↗」即可。',
    followup: '',
    suggestions: [
      { label: '前往森林来处联系主创', href: '/about' },
      { label: '外部浏览器打开官网', href: 'web:/' },
    ],
  },
  {
    id: 'login-registration-web',
    title: '官网邮箱验证码登录与种下一棵树',
    pagePaths: ['/', '/about'],
    priority: 1,
    keywords: ['登录', '注册', '验证码', '邮箱', '建站', '种树', '种下一棵树', '建自己的树', '轻登记'],
    triggers: ['怎么在官网注册', '如何建立自己的个人网站', '怎么登录附近森林', '怎么建自己的树'],
    answer: '在外部手机或电脑浏览器打开官网（nearby-forest.club）后，只需用常用邮箱接收 6 位验证码即可安全登录（同一浏览器会话可持续约半年）：\n• 第一次用可选择「轻登记」（先填称呼开启完整版 phil-coach）或填写节点卡成为正式收录的创造者，再逐步生成和发布自己的个人网页空间。',
    followup: '',
    suggestions: [
      { label: '外部浏览器打开官网', href: 'web:/' },
    ],
  },
  {
    id: 'current-capabilities-boundaries',
    title: '附近森林当前的能力范围与克制边界',
    pagePaths: ['/', '/creators', '/shares'],
    priority: 2,
    keywords: ['边界', '做不到', '拉群', '交换微信', '代收', '合同', '能做到什么'],
    triggers: ['附近森林不会做什么', '小芽能帮我加别人微信吗'],
    answer: '为了守住真实、平等与不打扰的社区质感，附近森林也有刻意划清的边界：\n• 不自动拉群、不按曝光排名，也不会在未经同意的情况下透露或转发任何成员的私人微信号与邮箱；\n• 小程序端专注内容查阅、呼吸练习与本机自省手记，完整版网站（nearby-forest.club）则承载成员资料编辑、个人空间维护、活动报名与语音教练体验。',
    followup: '',
    suggestions: [
      { label: '前往森林来处', href: '/about' },
    ],
  },
  {
    id: 'privacy-principles',
    title: '数据安全与隐私保护原则',
    pagePaths: ['/phil-coach', '/creators', '/sky'],
    priority: 2,
    keywords: ['隐私', '安全', '联系方式', '微信', '邮箱', '泄露', '不公开', '谁能看'],
    triggers: ['私人联系方式安全吗', '在小程序里写的手记别人看得到吗'],
    answer: '附近森林严格把公开档案与私人资料分开：\n• 小程序里隐藏了一切个人微信号与私人邮箱，仅展示创造者主动对外公开的自我介绍与作品方向；\n• 你在「向内对话」里写下的每条自省手记，仅存放在你当前手机微信的本地缓存中，任何他人或服务器都无法读取。',
    followup: '',
    suggestions: [
      { label: '前往向内对话', href: '/phil-coach' },
    ],
  },
  {
    id: 'launch-note',
    title: '上线手记：秋天这一版带来了什么',
    pagePaths: ['/launch', '/creators'],
    priority: 2,
    keywords: ['上线手记', '发布说明', '秋天这一版', '更新', '版本', '开发初心'],
    triggers: ['上线手记讲了什么', '哪里可以看到设计理念全文'],
    answer: '在「上线手记」里完整记录了附近森林从最初构想到这一版的思考与截图：为什么放弃传统列表与流量指标、为什么为每棵树做专属纸感与主题版式、以及「树向下扎根，星向上发光」的星空结构。可以从「创造者森林」最底部进入全文阅读。',
    followup: '',
    suggestions: [
      { label: '翻开上线手记', href: '/launch' },
    ],
  },
  {
    id: 'crisis-safety',
    title: '深重低谷与紧急心理支持提醒',
    pagePaths: ['/', '/phil-coach', '/meditations'],
    priority: 1,
    keywords: ['痛苦', '抑郁', '绝望', '撑不住', '活不下去', '自伤', '危机', '失眠严重', '崩溃'],
    triggers: ['我很难受撑不住了', '需要专业心理帮助'],
    answer: '如果你正处在很深的低谷、痛苦已经持续严重影响睡眠与生活，甚至出现伤害自己的念头，请先知道：你不必一个人扛，也不该依赖任何工具独自面对。\n\n请第一时间联系身边可信的家人朋友、当地医院心理科／急诊支持，或拨打所在地区的 24 小时心理援助热线（如全国希望 24 热线 400-161-9995，或当地 120 急救）。',
    followup: '向内对话与林间正念只适合日常自我梳理，真正需要被接住的时刻，请走向现实世界里专业而结实的人类支持。',
    suggestions: [
      { label: '去听一点安静呼吸', href: '/meditations' },
    ],
  },
];

// 同义词与口语触发扩展映射，提升中文双字分词召回率
const SYNONYM_PAIRS = [
  [/失眠|睡不着|难入睡|半夜醒/, ' 睡眠 改善睡眠 呼吸 放松'],
  [/焦虑|紧张|心慌|压力大|烦躁|慌/, ' 呼吸 4-2-6 引导冥想 自我关怀'],
  [/入驻|种树|建站|开通|注册|建个人网站|加入森林/, ' 注册 登录 节点 个人网页 官网 参与'],
  [/联系|找你们|创始人|主理人|小z|wendy|加群|反馈/, ' 联系 主创 客服 参与'],
  [/区别|不同|对比|差异/, ' 区别 分工 边界'],
  [/为什么|初衷|由来|含义|名字/, ' 为什么 使命 隐喻 设计理念'],
  [/语音|长谈|多轮|记住|留住/, ' 完整版 外部浏览器 记忆 philcoach'],
  [/活动|沙龙|线下|聚会|桌子/, ' 森林纪事 线下 小桌子'],
];

function compact(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function normalizePathType(rawFrom) {
  if (!rawFrom) return '/';
  if (rawFrom.startsWith('/phil-coach')) return '/phil-coach';
  if (rawFrom.startsWith('/meditations')) return '/meditations';
  if (rawFrom.startsWith('/creators')) return '/creators';
  if (rawFrom.startsWith('/sky')) return '/sky';
  if (rawFrom.startsWith('/shares')) return '/shares';
  if (rawFrom.startsWith('/about')) return '/about';
  if (rawFrom.startsWith('/launch')) return '/launch';
  return '/';
}

/**
 * 移植自 src/lib/xiaoya/knowledge.ts：
 * 英文单词 + 中文连续短语 + 全部中文双字切片（2-gram）+ 口语同义词扩充
 */
function extractQueryTerms(query) {
  let enriched = String(query || '').slice(0, 300);
  for (const [re, extra] of SYNONYM_PAIRS) {
    if (re.test(enriched)) enriched += extra;
  }

  const normalized = enriched.toLowerCase();
  const terms = new Set();

  const latinMatches = normalized.match(/[a-z0-9][a-z0-9-]{1,30}/g) || [];
  for (const w of latinMatches) terms.add(w);

  const hanSeqs = normalized.match(/[\u4e00-\u9fff]{2,24}/g) || [];
  for (const seq of hanSeqs) {
    if (seq.length <= 12) terms.add(seq);
    for (let i = 0; i < seq.length - 1; i += 1) {
      terms.add(seq.slice(i, i + 2));
    }
  }

  return Array.from(terms).filter(t => t.length >= 2).slice(0, 90);
}

function scoreEntry(entry, rawQueryCompact, terms, pagePath) {
  const titleC = compact(entry.title);
  const answerC = compact(entry.answer);
  const keywordsC = (entry.keywords || []).map(compact);
  const triggersC = (entry.triggers || []).map(compact);

  let score = 0;
  let contentHits = 0;

  // 页面上下文贴合度先赋予基础偏置，但不压倒跨页精准词命中
  if ((entry.pagePaths || []).includes(pagePath)) {
    score += 10;
  }

  // 触发问句整句或高重叠命中
  for (const trig of triggersC) {
    if (!trig) continue;
    if (rawQueryCompact.includes(trig) || trig.includes(rawQueryCompact)) {
      score += 36;
      contentHits += 3;
    }
  }

  for (const term of terms) {
    const needle = compact(term);
    if (!needle) continue;
    if (keywordsC.some(kw => kw && (kw.includes(needle) || needle.includes(kw)))) {
      score += 14;
      contentHits += 2;
    }
    if (titleC.includes(needle)) {
      score += 9;
      contentHits += 1;
    }
    if (answerC.includes(needle)) {
      score += 2;
      contentHits += 1;
    }
  }

  // 优先度细微加权（仅在确实命中内容时生效）
  if (contentHits > 0) {
    score += Math.max(0, 5 - (entry.priority || 3));
  }

  return { entry, score, contentHits };
}

function searchXiaoyaBuiltIn({ query, fromPath, creators, tracks }) {
  const pagePath = normalizePathType(fromPath);
  const rawQuery = String(query || '').trim();
  const rawQueryCompact = compact(rawQuery);
  const terms = extractQueryTerms(rawQuery);

  // 1. 检索 18 篇官方知识卡片
  const ranked = KNOWLEDGE_ENTRIES
    .map(entry => scoreEntry(entry, rawQueryCompact, terms, pagePath))
    .filter(row => row.contentHits > 0)
    .sort((a, b) => b.score - a.score);

  // 2. 同时检索创造者森林档案（用全量分词匹配姓名、城市、议题、关键词、summary）
  const creatorScores = (creators || []).map((c) => {
    const hay = compact([c.name, c.city, c.summary, c.seeking, ...(c.topics || []), ...(c.keywords || [])].join(' '));
    let s = 0;
    if (c.name && rawQueryCompact.includes(compact(c.name))) s += 40;
    for (const t of terms) {
      const n = compact(t);
      if (n && hay.includes(n)) s += 5;
    }
    return { item: c, score: s };
  }).filter(r => r.score >= 10).sort((a, b) => b.score - a.score).slice(0, 3);

  // 3. 同时检索林间探索正念声音曲目
  const trackScores = (tracks || []).map((t) => {
    const hay = compact([t.title, t.intention, t.stage].join(' '));
    let s = 0;
    if (t.title && rawQueryCompact.includes(compact(t.title))) s += 40;
    for (const tm of terms) {
      const n = compact(tm);
      if (n && hay.includes(n)) s += 5;
    }
    return { item: t, score: s };
  }).filter(r => r.score >= 10).sort((a, b) => b.score - a.score).slice(0, 3);

  const topEntry = ranked[0];
  const secondEntry = ranked[1];

  // 如果知识卡片得分领先且明显命中主题
  if (topEntry && (topEntry.score >= 22 || (creatorScores.length === 0 && trackScores.length === 0 && topEntry.score >= 14))) {
    const parts = [topEntry.entry.answer];
    if (topEntry.entry.followup) parts.push(topEntry.entry.followup);

    // 若第二条互补主题得分也很高，追加一条简洁延伸提示
    if (secondEntry && secondEntry.score >= topEntry.score * 0.65 && secondEntry.score >= 24) {
      parts.push(`另外，如果你也关心「${secondEntry.entry.title}」：\n${secondEntry.entry.answer.split('\n')[0]}`);
    }

    // 若用户主要是在找某城市/某主题的创造者，优先呈现匹配到的创造者列表
    if (creatorScores.length > 0 && /有谁|哪些人|推荐|认识|上海|北京|杭州|成都|深圳|广州/.test(rawQuery)) {
      const names = creatorScores.map(r => `${r.item.name}${r.item.city ? `（${r.item.city}）` : ''}：${r.item.summary}`).join('\n• ');
      const sugs = creatorScores.slice(0, 2).map(r => ({ label: `看「${r.item.name}」的个人页`, href: '', spaceId: r.item.slug || r.item.id }));
      sugs.push({ label: '走进创造者森林', href: '/creators' });
      return {
        reply: `我在创造者森林里为你找到了这些同行者：\n\n• ${names}`,
        suggestions: sugs.slice(0, 3),
      };
    }

    if (creatorScores.length > 0 && (pagePath === '/creators' || pagePath === '/sky' || /教练|正念/.test(rawQuery))) {
      const names = creatorScores.map(r => `${r.item.name}${r.item.city ? `（${r.item.city}）` : ''}`).join('、');
      parts.push(`创造者森林里与你所问相关的伙伴还有：${names}。`);
    }

    const suggestions = (topEntry.entry.suggestions || []).slice();
    if (creatorScores.length > 0) {
      const firstC = creatorScores[0].item;
      suggestions.push({ label: `看「${firstC.name}」的个人页`, href: '', spaceId: firstC.slug || firstC.id });
    }

    return {
      reply: parts.join('\n\n'),
      suggestions: suggestions.slice(0, 3),
    };
  }

  // 若直接精准搜出了人名或具体声音曲目
  if (creatorScores.length > 0 || trackScores.length > 0) {
    const parts = [`我在附近森林为你找到了与「${rawQuery}」相关的内容线索：`];
    const suggestions = [];
    if (trackScores.length > 0) {
      parts.push(`• 林间探索声音：${trackScores.map(r => `《${r.item.title}》（${r.item.stage || '正念'}）`).join('、')}`);
      suggestions.push({ label: '去林间探索收听', href: '/meditations' });
    }
    if (creatorScores.length > 0) {
      parts.push(`• 创造者个人页：${creatorScores.map(r => `${r.item.name}${r.item.city ? `（${r.item.city}）` : ''}`).join('、')}`);
      const first = creatorScores[0].item;
      suggestions.push({ label: `进入「${first.name}」的个人页`, href: '', spaceId: first.slug || first.id });
      suggestions.push({ label: '走进创造者森林', href: '/creators' });
    }
    return {
      reply: parts.join('\n\n'),
      suggestions: suggestions.slice(0, 3),
    };
  }

  // 通用导览兜底（覆盖网页完整版正门 + 站内三大去处）
  return {
    reply: `关于「${rawQuery}」，我整理了几条最相关的森林去处给你参考：\n• 想静心听声音或试 1 分钟呼吸引导：去「林间探索」\n• 想顺着启发问句翻卡写本机自省手记，或把当前手记作为话题去手机浏览器与 phil-coach 多轮深聊：去「向内对话」\n• 想找城市、方向相近的同伴或阅读 11.21 对谈纪实：去「创造者森林」与「森林纪事」\n\n若你想知道附近森林的使命理念、小桌子隐喻或星空为什么不排名，也可以直接这样问我。`,
    suggestions: [
      { label: '林间探索', href: '/meditations' },
      { label: '向内对话', href: '/phil-coach' },
      { label: `外部浏览器打开官网 (${config.siteUrl.replace(/^https?:\/\//, '')})`, href: 'web:/' },
    ],
  };
}

module.exports = {
  KNOWLEDGE_ENTRIES,
  extractQueryTerms,
  searchXiaoyaBuiltIn,
};
