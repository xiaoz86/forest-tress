/**
 * 「附近森林致你的一封信」——注册后收到的那封长信。
 *
 * 中英两版都是创始人自己写的，不是互译。这里只做排版，不改她们的话。
 * 改文案请直接改下面 ZH / EN 两个对象里的字符串，不要绕道 AI 重写或互翻——
 * 这封信的价值就在于它是人写的，两种语言各有各的语气。
 *
 * 邮件客户端（尤其 Outlook 和 QQ 邮箱）对 CSS 支持很差：
 * 全部用内联样式，不用 flex / grid / 变量，宽度写死 600px。
 */
import { EMAIL_FONT, EMAIL_FONT_LINK, EMAIL_SERIF } from './emailTheme.ts';
import type { Locale } from './locale.ts';

const SITE = 'https://nearby-forest.club';

/**
 * 这封信走站上的「人文内容」那一栈（--font-serif），不走主字体：
 * 它和宣言、理念、创造者故事、冥想文案是同一类东西，不是界面。
 *
 * 字体必须写在每一个出文字的元素上，不能只写在 <body> 上等继承。
 * Outlook（Windows）用 Word 的排版引擎，凡是自己没声明 font-family 的元素
 * 一律重置成 Times New Roman；Gmail 也会剥掉一部分 body 级样式。
 * 所以下面每个样式常量都自带 F。
 */
const F = `font-family:${EMAIL_SERIF};`;

/**
 * 按钮上的字仍走主字体。站上把按钮划归 UI（--font-sans），不划归人文内容——
 * 一颗小圆角按钮里塞衬线字，字重一上去就糊。正文是信，按钮是界面。
 */
const F_UI = `font-family:${EMAIL_FONT};`;

type EmailImage = {
  /** public/ 下的静态资源路径，如 /email/onboarding-tree-space.jpg */
  src: string;
  alt: string;
};

type Section = {
  heading: string;
  /** 小节标题下方的无字插画（可选） */
  image?: EmailImage;
  /** 段落。字符串里可以带 <strong> / <br> / <a href="…">，其余一律纯文本 */
  paragraphs: string[];
  /** 段末那颗按钮（可选） */
  link?: { label: string; href: string };
  /**
   * 小节内部再分块，每块可以自己带一颗按钮与插画。
   *
   * 03「向内生长，也向外连接」一节里有三条路（冥想 / 21 天睡眠 / 创造者），
   * 各自要一颗按钮，单个 link 装不下。用 groups 就不必把它拆成三个编号小节，
   * 主理人写的是一节，读者看到的也该是一节。
   */
  groups?: {
    /** 紧跟分块小标题（paragraphs[0]）下方的插画 */
    image?: EmailImage;
    paragraphs: string[];
    /** 分块正文后、按钮前的第二幅插画（如向外一节：前有小芽引路，后有附近星空） */
    tailImage?: EmailImage;
    link?: { label: string; href: string };
  }[];
};

type Letter = {
  subject: string;
  /** 头图上的大标题和那行副题 */
  h1: string;
  tagline: string;
  greeting: (name: string) => string;
  intro: string[];
  /** 竖线引出来的那句 */
  quote: string;
  /** 登录区块：只有新注册的人才会看到 */
  loginCta: string;
  loginNote: string;
  sections: Section[];
  /** 「向内生长，也向外连接」那一段 */
  /**
   * 「向内生长，也向外连接」那一块。
   * 中文版主理人把它并进了编号小节（03），所以中文这里是空的；
   * 英文版仍是结尾的独立一块。两版各自成文，不强行对齐。
   */
  bothWays?: { heading: string; paragraphs: string[]; cta: { label: string; href: string } };
  /** 早期说明 + 邀请反馈 */
  earlyDays: string[];
  /** 「写在最后」那种小标题。中文版有，英文版仍是直接接段落，所以可选 */
  earlyDaysHeading?: string;
  /** 「也许是一次认识」那种换行列举 */
  maybes: string[];
  feedback: string[];
  /** 结尾四句英文口号，两版共用 */
  motto: string;
  farewell: string;
  signature: { brand: string; founderLabel: string; founder: string; coFounderLabel: string; coFounder: string; contactLabel: string };
  /** 纯文本版里的分隔线标题 */
  textBothWays: string;
  textLoginPrefix: (link: string) => string;
};

// ──────────────────────────────────────────────────────────────
// 中文（2026-12 改版：融入创始人最新社区定义，补齐个人网站空间双向价值、
// 社员可实现/参与/贡献内容，并同步 PhilCoach 语音、附近星空与微信小程序现况）
// ──────────────────────────────────────────────────────────────
const ZH: Letter = {
  subject: '附近森林致你的第一封信｜走进自我，分享创造，相遇同行人 🌳',
  h1: '欢迎来到附近森林 🌳',
  tagline: '走进自我，分享创造，相遇同行人',
  greeting: name => (name ? `嗨，${name}：` : '嗨，亲爱的伙伴：'),
  intro: [
    '欢迎来到「附近森林」。🌳',
    '<strong>附近森林是以推广身心健康发展创造者微光项目为出发点，连接身心健康与个人成长领域创造者和成长探索者的开放式共创社区服务线上平台。</strong>',
    '我们相信，每个人都有探索自己、成长和创造的潜能，并传递自身的微光。',
    '在这里，<strong>渴望成长的人</strong>可以探索自我、获得支持、找到志同道合的伙伴；<strong>致力于身心成长的创造者</strong>可以分享专业与热爱、展示自己的价值、连接同行者，让好的创造遇见更多需要的人。通过真实的连接、社群交流、成长体验与合作共创，让更多人既有机会获得支持，也有机会成为支持他人的力量。',
  ],
  quote: '<strong>希望这封信，能成为你走进这片森林、开始探索的第一张地图。</strong>',
  loginCta: '进入我的节点',
  loginNote: `链接 7 天内有效。过期了可以到 ${SITE}/login 重新获取。`,
  sections: [
    {
      heading: '🌱 01｜种下属于你的「一棵树」：个人网站空间与双向价值',
      image: {
        src: '/email/onboarding-tree-space.jpg',
        alt: '从纸页间生长出绿叶枝条的个人空间插画',
      },
      paragraphs: [
        '在附近森林，每位成员除了节点名片，都可以拥有一座<strong>独立的个人网站空间</strong>——支持自由定制视觉风格与章节顺序，也可以让 AI 基于你写下的真实资料辅助起稿、生成专属短链与分享名片。',
        '<strong>如果你是致力于身心成长的创造者</strong>（如教练、正念与疗愈践行者、内容创作者、活动主理人）：这里可以展示你的作品与微光项目，发布教练支持、陪伴服务、课程或线上/线下活动，直接开启报名预约并接收访客来信，让你的专业与热爱体面、有温度地被真正需要的人看见。',
        '<strong>如果你是渴望成长的个人探索者</strong>：<strong>它不需要一开始就很完整，也不必先有成熟的作品。</strong>你可以把它当作安放成长轨迹、关心议题与「心里那颗种子」的自留地；同时，透过森林里一个个真实鲜活的个人网站（而非冰冷的机构简历），你可以直接找到契合当下状态的对话支持、练习、活动与同路人。',
        '随着你不断变化，这棵树也会和你一起慢慢生长。',
      ],
    },
    {
      heading: '💬 02｜PhilCoach：随时陪你回到自己的生命教练伙伴',
      image: {
        src: '/email/onboarding-phil-coach.jpg',
        alt: '黄昏窗边轻声向内倾诉的插画',
      },
      paragraphs: [
        '我们也希望附近森林始终有一位生态「伙伴」能够陪伴每个人<strong>回到自己</strong>。',
        '已经上线的 <strong>PhilCoach</strong>，融合了<strong>知心伙伴 × 生命教练 × 顾问 × 导师</strong>四种能力，现在<strong>支持打字深聊与实时语音倾诉/温暖朗读</strong>，也可以在对话后为你留住属于自己的觉察记忆。',
        '当你面对一个暂时想不清楚的问题、一段情绪、职业与人生选择，或者只是某个晚上突然很想找个人聊聊时，都可以打开 PhilCoach。',
        '它不会急着给你一个标准答案，而是陪你梳理正在发生的事情，通过提问、回应与对话，帮助你慢慢看见：<strong>我真正关心的是什么？现在困住我的是什么？我有哪些还没有看见的可能性？下一步，我真正愿意做什么？</strong>',
        '有时候，我们需要的并不是更多答案，而是一个空间，让自己重新听见自己。<strong>因为凡流经你的，也终将留驻于你。</strong>',
      ],
      link: { label: '打开 PhilCoach', href: `${SITE}/phil-coach` },
    },
    {
      heading: '🧘 03｜向内安顿身心，向外遇见同频的人',
      paragraphs: ['你可以把附近森林理解为两个彼此滋养的方向：'],
      groups: [
        {
          image: {
            src: '/email/onboarding-mindfulness.jpg',
            alt: '林间水岸安静呼吸与白鹭掠水的正念插画',
          },
          paragraphs: [
            '<strong>🧘 向内——正念与冥想空间</strong>',
            '我们整理和设计了面向不同日常状态的正念与冥想练习，希望它不只是一个「音频库」，而是在你疲惫、焦虑、脑子停不下来，或者一天结束想重新回到身体时，陪你停下来几分钟。',
            '<strong>暂停、呼吸，重新感受自己。</strong>',
          ],
          link: { label: '去正念冥想空间', href: `${SITE}/meditations` },
        },
        {
          image: {
            src: '/email/onboarding-sleep.jpg',
            alt: '夜色窗前安心入睡与床尾橘猫的睡前陪伴插画',
          },
          paragraphs: [
            '<strong>🌙 21 天改善睡眠冥想陪伴</strong>',
            '睡眠，是我们每天都需要却常常被忽略的事。它不是要求你「完成打卡」的挑战，而是一段温和的睡前陪伴：通过呼吸、身体放松与正念觉察，慢慢回到休息的状态。',
            '我们希望这 21 天带来的不只是「更快睡着」，更重要的是：<strong>让身体慢慢知道——一天可以结束了，我可以暂时放下，安心休息。</strong>',
          ],
          link: { label: '走进 21 天睡眠陪伴', href: `${SITE}/meditations?category=sleep` },
        },
        {
          image: {
            src: '/email/onboarding-xiaoya.jpg',
            alt: '林间小径岔路口嫩芽与蝴蝶引路的导览插画',
          },
          paragraphs: [
            '<strong>✨ 向外——小芽导览、AI 同频连接与附近星空</strong>',
            '逛森林时，随时可以向右下角的 AI 森林园丁<strong>「小芽」</strong>问路。随着更多创造者与探索者加入，AI 会基于大家公开的资料、兴趣、作品与需求，持续为你寻找<strong>真正值得彼此认识的人</strong>。',
            '它不会只说「你们兴趣相似」，而会尝试回答：<strong>为什么推荐你们认识？彼此有什么共同点？可能带来什么支持或共创？</strong>你也可以走进<a href="https://nearby-forest.club/sky">附近星空</a>，在星群之间发现此刻与你共振的同行者。',
            '<strong>我们希望 AI 做的，不是替代人与人的连接，而是让原本可能擦肩而过的人，更容易看见彼此。</strong>',
          ],
          tailImage: {
            src: '/email/onboarding-sky.jpg',
            alt: '夜色山谷两岸提灯仰望同一片金色星群的连接插画',
          },
          link: { label: '去看看森林里的创造者', href: `${SITE}/creators` },
        },
      ],
    },
    {
      heading: '🤝 04｜作为森林社员：在这里可以实现什么、参与什么、贡献什么',
      paragraphs: [
        '附近森林不是单向浏览的网站，而是一处由每位社员共同滋养的开放式社区。在这里，你可以从三个维度打开它：',
        '<strong>· 在这里，你可以实现什么（收获与生长）</strong><br>在日常中借助 PhilCoach、正念与 21 天睡眠陪伴照料身心、探索自我；搭建专属个人网站空间，让你的微光项目、专业服务或成长种子被真正需要的人看见；通过 AI 同频引荐结识能同行、能共创的伙伴。',
        '<strong>· 在这里，你可以参与什么（体验与连接）</strong><br>走进「社区广场」报名参与伙伴发起的线上/线下沙龙、共学与成长活动，阅读成员的真实图文故事；通过网页或<strong>「附近森林」微信小程序</strong>随时漫步森林；加入「社区生态生长共创社群」深度交流与互相陪伴。',
        '<strong>· 在这里，你可以贡献什么（传递你的微光）</strong><br>在社区广场写下你的 Aha Moment、成长觉察或深度文章（支持图文与视频分享）；在个人空间发起一场活动、工作坊或提供支持服务（值得被更多人看见的微光项目与活动，也会在社区获得 <strong>Highlight</strong> 推荐）；向同行伙伴发出真诚连接，或留下你的使用反馈与共创点子——<strong>让你在获得支持的同时，也成为支持他人的力量。</strong>',
      ],
      link: { label: '走进社区广场', href: `${SITE}/shares` },
    },
    {
      heading: '🗺️ 从今天的一件小事开始',
      paragraphs: [
        '一个人可以是一棵完整的树。但当根系开始相遇，我们也许会发现：<strong>原来，我们身旁还有和我们一样的同路人，以及可以共创的同盟伙伴。</strong>',
        '· <strong>完善你的节点并看看你的个人网站空间</strong>，让别人知道你是谁、关心什么、正在探索或创造什么<br>· <strong>体验一次 PhilCoach（打字或语音）或正念/睡前冥想</strong>，给自己留一点向内的空间<br>· <strong>逛逛社区广场、其他创造者的个人网站，或在微信搜索「附近森林」小程序</strong>——也许某个人正在做的事，刚好与你产生交集',
      ],
    },
  ],
  earlyDaysHeading: '写在最后',
  earlyDays: [
    '附近森林仍然是一片年轻、正在生长的森林。如今，<strong>个人网站空间</strong>、PhilCoach 语音与文字陪伴、正念与 21 天睡眠冥想、社区广场图文共创以及<strong>「附近森林」微信小程序</strong>都已相继上线，我们还会继续围绕创造者微光项目与成员真实连接持续迭代。',
    '所以，完成注册并不是结束，而是刚刚推开这片森林的门。我们会在<a href="https://nearby-forest.club/about#contact">社区生态生长共创社群</a>里相聚连接，相信会继续生长出新的可能性。',
  ],
  maybes: [],
  feedback: [
    '我们也很希望听见你的声音。如果你在使用附近森林、个人网站空间、PhilCoach、正念与睡眠陪伴的过程中，有任何感受、想法、建议，甚至只是一个突然冒出来的 💡 Idea，都欢迎来找我们聊聊。',
    '<strong>这片森林并不是由我们设计完成之后，再交给大家使用。</strong>我们更希望，它是在每一个来到这里的人参与、反馈、连接与创造的过程中，<strong>一起慢慢长出来的。</strong>',
  ],
  motto: 'Grow your own way.<br>Be seen.<br>Find your people.<br>Create together.',
  farewell: '愿我们在森林里相遇。🌳',
  signature: {
    brand: '附近森林 · Nearby Forest',
    founderLabel: '创始人 / Founder',
    founder: '<strong style="color:#2a2a2a;">小 Z</strong>（曾华青）',
    coFounderLabel: '联合创始人 / Co-Founder',
    coFounder: '<strong style="color:#2a2a2a;">Wendy</strong> Wu',
    contactLabel: '关于 & 联系我们 & 加入森林社群：',
  },
  textBothWays: '向内生长，也向外连接',
  textLoginPrefix: link => `进入我的节点（7 天内有效）：${link}`,
};

// ──────────────────────────────────────────────────────────────
// English（2026-12 update aligned with current platform capabilities & mission）
// ──────────────────────────────────────────────────────────────
const EN: Letter = {
  subject: 'A Letter from Nearby Forest｜Look Within. Share What You Create. Meet Your People.',
  h1: 'A Letter from Nearby Forest 🌳',
  tagline: 'Look Within. Share What You Create. Meet Your People.',
  greeting: name => (name ? `Dear ${name},` : 'Dear Friend,'),
  intro: [
    'Welcome to <strong>Nearby Forest</strong>. 🌳',
    '<strong>Nearby Forest is an open, co-created online community platform created to uplift wellbeing creators’ “glimmer” projects — connecting creators in wellbeing and personal growth with people exploring their own growth.</strong>',
    'We believe everyone holds the potential to explore themselves, grow, create, and pass along their own quiet light.',
    'Here, <strong>growth explorers</strong> can look inward, receive support, and find kindred companions. <strong>Wellbeing &amp; growth creators</strong> can share their craft and passion, show the value of what they do, and connect with peers so meaningful creations reach the people who need them. Through genuine connection, community exchange, growth experiences, and co-creation, more of us can both receive support and become a source of support for others.',
  ],
  quote: '<strong>We hope this letter serves as your first map as you step into the forest.</strong>',
  loginCta: 'Enter my node',
  loginNote: `The link is valid for 7 days. If it expires, get a new one at ${SITE}/login.`,
  sections: [
    {
      heading: '🌱 01 | Plant Your Own Tree: Your Personal Website & Value for Both Sides',
      image: {
        src: '/email/onboarding-tree-space.jpg',
        alt: 'A living green branch growing from an open notebook',
      },
      paragraphs: [
        'Beyond a simple profile card, every member in Nearby Forest can have an <strong>independent personal website space</strong> — with customizable visual style and section order, AI-assisted drafting grounded in your own words, a custom short link, and a shareable card.',
        '<strong>For wellbeing &amp; personal growth creators</strong> (coaches, mindfulness and healing practitioners, writers, hosts): showcase your work and glimmer projects, publish coaching support, courses, or online/offline events, accept bookings and messages directly, and let your craft be seen warmly by the people who truly need it.',
        '<strong>For personal growth explorers:</strong> <strong>it doesn’t need to be complete, and you don’t need finished work to begin.</strong> Use it as a quiet corner for your growth journey, the questions you care about, and the “seed” in your heart — while discovering real, living personal sites (not cold institutional bios) for support, practices, events, and fellow travelers.',
        'As you change and grow, your tree grows with you.',
      ],
    },
    {
      heading: '💬 02 | PhilCoach — A Coaching Companion You Can Talk or Write To',
      image: {
        src: '/email/onboarding-phil-coach.jpg',
        alt: 'Quietly speaking by an open twilight window',
      },
      paragraphs: [
        'We also wanted Nearby Forest to always offer a calm companion that helps each of us <strong>return to ourselves</strong>.',
        '<strong>PhilCoach</strong> blends the qualities of a <strong>trusted companion × life coach × advisor × mentor</strong>. You can now <strong>type deeply or speak by voice with warm read-aloud replies</strong>, and save the awareness takeaways you want to keep.',
        'When you’re facing a question without an easy answer, moving through heavy emotions, weighing a career or life decision, or simply wanting a quiet space at night, PhilCoach is here.',
        'Rather than rushing to hand you a standard answer, it listens and helps you see: <strong>What truly matters to me? What is holding me back right now? What possibilities haven’t I noticed yet? What is one next step I genuinely want to take?</strong>',
        'Sometimes we don’t need another answer. <strong>We need a space where we can hear ourselves again.</strong>',
      ],
      link: { label: 'Open PhilCoach', href: `${SITE}/phil-coach` },
    },
    {
      heading: '🧘 03 | Grow Inward. Connect Outward.',
      paragraphs: ['Think of Nearby Forest as growing in two directions that nourish each other:'],
      groups: [
        {
          image: {
            src: '/email/onboarding-mindfulness.jpg',
            alt: 'Sitting quietly beside a sunlit forest pond as an egret glides over the water',
          },
          paragraphs: [
            '<strong>🧘 Inward — Mindfulness &amp; Meditation Space</strong>',
            'We are curating practices for real moments in daily life — so when you feel tired, anxious, or stuck in your head, you can take a few minutes to reconnect with your body.',
            '<strong>Pause. Breathe. Come back to yourself.</strong>',
          ],
          link: { label: 'Enter the meditation space', href: `${SITE}/meditations` },
        },
        {
          image: {
            src: '/email/onboarding-sleep.jpg',
            alt: 'Peaceful night sleep beside a warm lamp and a curled cat',
          },
          paragraphs: [
            '<strong>🌙 21 Days of Sleep Meditation &amp; Gentle Support</strong>',
            'Not a streak or performance challenge, but 21 evenings of gentle companionship through breathing, relaxation, and mindful awareness — helping your body recognize: <strong>The day is over. I can let go for now. I can rest.</strong>',
          ],
          link: { label: 'Begin the 21-day journey', href: `${SITE}/meditations?category=sleep` },
        },
        {
          image: {
            src: '/email/onboarding-xiaoya.jpg',
            alt: 'A young green sprout and butterfly at a sunlit forest path fork',
          },
          paragraphs: [
            '<strong>✨ Outward — Xiaoya Guide, AI Matching &amp; Nearby Sky</strong>',
            'Whenever you need directions, ask our AI forest gardener <strong>Xiaoya</strong> in the corner. As more members join, AI learns from the public profiles, interests, work, and needs people choose to share to surface <strong>people genuinely worth meeting</strong> — explaining why you might connect, what you share, and what you could explore or co-create.',
            'You can also wander through <a href="https://nearby-forest.club/sky">Nearby Sky</a> to discover constellations of kindred creators.',
            '<strong>We don’t want AI to replace human connection. We want it to help people who might otherwise pass each other by actually find one another.</strong>',
          ],
          tailImage: {
            src: '/email/onboarding-sky.jpg',
            alt: 'Two kindred travelers looking up at a golden constellation across a night valley',
          },
          link: { label: 'Explore creators in the forest', href: `${SITE}/creators` },
        },
      ],
    },
    {
      heading: '🤝 04 | As a Forest Member: What You Can Achieve, Join & Contribute',
      paragraphs: [
        'Nearby Forest is not a one-way browsing site — it is an open community nourished by everyone who steps inside:',
        '<strong>· What you can achieve (growth &amp; visibility)</strong><br>Care for your inner rhythm with PhilCoach, meditation, and the 21-day sleep journey; build your own personal website space so your glimmer project, services, or growing seed can be seen; and meet aligned peers through AI-assisted introductions.',
        '<strong>· What you can join (experiences &amp; connection)</strong><br>Visit the Community Square to join online and offline salons, learning circles, and member-hosted events, and read real stories; browse anytime on the web or via our <strong>WeChat Mini Program</strong>; and connect inside our co-creation community group.',
        '<strong>· What you can contribute (sharing your glimmer)</strong><br>Post an Aha Moment, reflection, or illustrated article (with images or video) in the Community Square; host an event, workshop, or support offering from your personal site (standout projects and events are also <strong>highlighted</strong> across the community); reach out genuinely to fellow members; or share feedback and ideas — <strong>so as you receive support, you also become support for others.</strong>',
      ],
      link: { label: 'Visit the Community Square', href: `${SITE}/shares` },
    },
    {
      heading: '🗺️ Start With One Small Step Today',
      paragraphs: [
        'A single tree can grow beautifully on its own. Yet when roots meet beneath the surface, we discover: <strong>we don’t have to grow or create everything alone.</strong>',
        '· <strong>Complete your node and open your personal website space</strong> so the forest knows who you are and what you care about<br>· <strong>Try a text or voice conversation with PhilCoach, or a short meditation</strong><br>· <strong>Browse the Community Square, other creators’ personal sites, or search “附近森林” on WeChat Mini Programs</strong>',
      ],
    },
  ],
  earlyDaysHeading: 'A Final Note',
  earlyDays: [
    'Nearby Forest is still young and actively growing. Today, <strong>personal website spaces</strong>, PhilCoach (text &amp; voice), mindfulness and 21-day sleep practices, Community Square articles and events, and our <strong>WeChat Mini Program</strong> are all live — and we keep refining them around real creators and real connections.',
    'Completing your signup isn’t the finish line; it’s just opening the gate to the forest. Come say hello inside our <a href="https://nearby-forest.club/about#contact">co-creation community</a> and see what grows from here.',
  ],
  maybes: [],
  feedback: [
    'We would love to hear from you. Any thoughts, feedback, suggestions, or a small 💡 idea while exploring Nearby Forest are always welcome.',
    '<strong>We don’t want to finish building this forest and then hand it over.</strong> We hope it grows through the participation, feedback, connections, and creations of everyone who enters it.',
  ],
  motto: 'Grow your own way.<br>Be seen.<br>Find your people.<br>Create together.',
  farewell: 'See you somewhere in the forest. 🌳',
  signature: {
    brand: 'Nearby Forest · 附近森林',
    founderLabel: 'Founder',
    founder: '<strong style="color:#2a2a2a;">Rowan</strong> (HuaQing Zeng)',
    coFounderLabel: 'Co-Founder',
    coFounder: '<strong style="color:#2a2a2a;">Wendy</strong>',
    contactLabel: 'About · Contact Us · Join the Forest Community:',
  },
  textBothWays: 'Grow Inward. Connect Outward.',
  textLoginPrefix: link => `Enter my node (valid for 7 days): ${link}`,
};

const LETTERS: Record<Locale, Letter> = { zh: ZH, en: EN };

export function onboardingSubject(locale: Locale): string {
  return LETTERS[locale].subject;
}

/** 兼容旧调用点：默认中文 */
export const ONBOARDING_SUBJECT = ZH.subject;

function escape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 段落里允许 <strong>、<br> 和 <a href="…">，其余尖括号转义。
 *
 * 这些字符串全是这个文件里写死的，不接任何外部输入，所以放行这几个标签
 * 不构成注入面。href 里的 & 已经被 escape 成 &amp;——那正是 HTML 属性里
 * 该有的写法，浏览器和邮件客户端都会解回原样。
 */
function richText(s: string): string {
  return escape(s)
    .replace(/&lt;strong&gt;/g, '<strong>')
    .replace(/&lt;\/strong&gt;/g, '</strong>')
    .replace(/&lt;br&gt;/g, '<br>')
    .replace(/&lt;strong style="color:#2a2a2a;"&gt;/g, '<strong style="color:#2a2a2a;">')
    .replace(/&lt;a href="([^"]+)"&gt;/g, `<a href="$1" style="color:#2d4a2d;font-weight:600;${F}">`)
    .replace(/&lt;\/a&gt;/g, '</a>');
}

const P = `margin:0 0 14px;font-size:16px;line-height:1.95;color:#2a2a2a;${F}`;
const MUTED = `margin:0 0 14px;font-size:16px;line-height:1.95;color:#4a4a4a;${F}`;
const BTN =
  `display:inline-block;padding:10px 22px;background:#2d4a2d;color:#fff;text-decoration:none;border-radius:999px;font-weight:600;font-size:14px;${F_UI}`;
/** 小节标题。字重 700，栈里 Manrope 只到 700，正好 */
const H2 = `margin:0 0 14px;font-size:18px;font-weight:700;color:#2d4a2d;line-height:1.5;${F}`;

const btnHtml = (l: { label: string; href: string }) =>
  `<p style="margin:16px 0 0;${F}"><a href="${l.href}" style="${BTN}">${escape(l.label)} →</a></p>`;

/**
 * 邮件插画：外层列宽固定 536px（600 - 左右 32px 内边距）。
 * Outlook 桌面版必须靠 HTML 属性 width="536" 约束尺寸，否则会按 @2x 原图 1072px 撑爆表格；
 * 手机端客户端则靠内联 width:100%;max-width:536px;height:auto 自适应缩放。
 */
const imgHtml = (img: EmailImage, assetOrigin: string) =>
  `<p style="margin:6px 0 18px;line-height:0;"><img src="${assetOrigin}${img.src}" width="536" alt="${escape(img.alt)}" style="display:block;width:100%;max-width:536px;height:auto;border:0;outline:none;text-decoration:none;border-radius:12px;"></p>`;

function sectionHtml(s: Section, assetOrigin: string): string {
  const leadImg = s.image ? imgHtml(s.image, assetOrigin) : '';
  const body = s.paragraphs.map(p => `<p style="${P}">${richText(p)}</p>`).join('\n      ');
  const link = s.link ? btnHtml(s.link) : '';
  // 小节内部的分块之间留一条淡分隔线，读者才看得出「这是同一节里的另一条路」
  const groups = (s.groups || [])
    .map(g => {
      const [firstPara, ...restParas] = g.paragraphs;
      const firstHtml = firstPara ? `<p style="${P}">${richText(firstPara)}</p>` : '';
      const groupLeadImg = g.image ? `\n        ${imgHtml(g.image, assetOrigin)}` : '';
      const restHtml = restParas.map(p => `<p style="${P}">${richText(p)}</p>`).join('\n        ');
      const groupTailImg = g.tailImage ? `\n        ${imgHtml(g.tailImage, assetOrigin)}` : '';
      return `
      <div style="margin-top:22px;padding-top:20px;border-top:1px solid rgba(45,74,45,0.10);">
        ${firstHtml}${groupLeadImg}
        ${restHtml}${groupTailImg}
        ${g.link ? btnHtml(g.link) : ''}
      </div>`;
    })
    .join('');
  return `
    <tr><td style="padding:26px 32px 0;">
      <h2 style="${H2}">${escape(s.heading)}</h2>
      ${leadImg}
      ${body}
      ${link}
      ${groups}
    </td></tr>`;
}

/**
 * @param name        成员自己填的称呼，用于抬头
 * @param locale      收信人的语言
 * @param magicLink   登录链接。**只给新注册的人带**——他们刚建号，需要一个回去的门。
 *                    群发已有成员时一律不传：他们早就能登录，再放一个按钮是多余的。
 * @param assetOrigin 插画资源根地址；线上发信默认 https://nearby-forest.club，本地 --preview 可传本地 public 目录直接看图。
 */
export function buildOnboardingHtml(
  name: string,
  locale: Locale,
  magicLink?: string,
  assetOrigin: string = SITE,
): string {
  const t = LETTERS[locale];
  const greeting = escape(t.greeting(name.trim()));

  const loginBlock = magicLink
    ? `
    <tr><td style="padding:22px 32px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
        <tr><td bgcolor="#ebe4d5" style="border:1px solid rgba(45,74,45,0.16);border-radius:14px;padding:18px 20px;background-color:#ebe4d5;">
          <a href="${magicLink}" style="${BTN}">${escape(t.loginCta)}</a>
          <p style="margin:10px 0 0;font-size:12.5px;color:#7a7568;${F}">${escape(t.loginNote)}</p>
        </td></tr>
      </table>
    </td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="${locale === 'en' ? 'en' : 'zh-CN'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(t.subject)}</title>
${EMAIL_FONT_LINK}</head>
<body bgcolor="#e8e0d2" style="margin:0;padding:24px 12px;background-color:#e8e0d2;font-family:${EMAIL_SERIF};">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="#f5f1e8" style="max-width:600px;margin:0 auto;background-color:#f5f1e8;border-radius:18px;overflow:hidden;box-shadow:0 4px 28px rgba(26,46,26,0.08);">

    <!--
      Logo 单独占一条米色带，不压在下面那片深绿上：这张 PNG 自带米色底，
      放在深绿渐变里会是一块突兀的米色方砖，而圆角在 Outlook 桌面版不生效，
      指望 border-radius 把它磨圆是靠不住的。带子的底色取的就是图自己的
      #f5f1e8——只有两边严丝合缝，那个方块的边才看不出来。

      用 PNG 不用站上那两个 SVG——Gmail、Outlook、QQ 邮箱都不渲染 SVG。
      /apple-icon.png 是 Next 的 metadata 路由，线上已经是可直接取的 200，
      不依赖这次部署。宽高写死：图没加载出来时，占位不会把版面撑塌。
      默认屏蔽图片的客户端会显示 alt——所以 logo 不承载任何必要信息。
    -->
    <tr><td bgcolor="#f5f1e8" style="padding:26px 32px;background-color:#f5f1e8;text-align:center;">
      <img src="${SITE}/apple-icon.png" width="64" height="64" alt="附近森林"
        style="display:inline-block;width:64px;height:64px;border:0;outline:none;text-decoration:none;">
    </td></tr>

    <!--
      白字压深绿底，所以背景色绝不能只写在 background 简写里：
      Outlook 不认 linear-gradient，整条声明被丢掉之后没有任何回退，
      白字就压在上面那条 #f5f1e8 米色带上，标题在收件箱里等于消失
      （QQ 邮箱、Apple Mail 都正常，所以很容易漏掉）。
      三重保险：bgcolor 属性（Outlook 只认这个）、background-color 实色打底、
      再叠 background-image 让支持的客户端看到渐变。

      opacity 在 Outlook 里同样被忽略，那两行小字会变成纯白、和标题一样重，
      层次全平。所以改用调好的实色，不靠透明度压。
    -->
    <tr><td bgcolor="#2d4a2d" style="padding:26px 32px 24px;background-color:#2d4a2d;background-image:linear-gradient(135deg,#2d4a2d,#4a7c4a);color:#ffffff;">
      <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#d7e5d2;margin-bottom:8px;${F}">附近森林 · Nearby Forest</div>
      <h1 style="margin:0;font-size:22px;font-weight:700;line-height:1.45;color:#ffffff;${F}">${escape(t.h1)}</h1>
      <p style="margin:10px 0 0;font-size:14px;line-height:1.8;color:#e3eede;${F}">${escape(t.tagline)}</p>
    </td></tr>

    <tr><td style="padding:28px 32px 0;">
      <p style="${P}">${greeting}</p>
      ${t.intro.map(p => `<p style="${P}">${richText(p)}</p>`).join('\n      ')}
      <p style="${MUTED}border-left:3px solid rgba(45,74,45,0.28);padding-left:16px;">${richText(t.quote)}</p>
    </td></tr>
${loginBlock}
${t.sections.map(s => sectionHtml(s, assetOrigin)).join('\n')}

    ${t.bothWays ? `<tr><td style="padding:30px 32px 0;">
      <hr style="border:none;border-top:1px solid rgba(45,74,45,0.12);margin:0 0 24px;">
      <h2 style="${H2}">${escape(t.bothWays.heading)}</h2>
      ${t.bothWays.paragraphs.map(p => `<p style="${P}">${richText(p)}</p>`).join('\n      ')}
      <p style="margin:18px 0 0;"><a href="${t.bothWays.cta.href}" style="${BTN}">${escape(t.bothWays.cta.label)} →</a></p>
    </td></tr>` : ''}

    <tr><td style="padding:26px 32px 0;">
      <hr style="border:none;border-top:1px solid rgba(45,74,45,0.12);margin:0 0 22px;">
      ${t.earlyDaysHeading ? `<h2 style="${H2}">${escape(t.earlyDaysHeading)}</h2>` : ''}
      ${t.earlyDays.map(p => `<p style="${P}">${richText(p)}</p>`).join('\n      ')}
      ${t.maybes.length ? `<p style="${MUTED}">${t.maybes.map(escape).join('<br>')}</p>` : ''}
      ${t.feedback.map(p => `<p style="${P}">${richText(p)}</p>`).join('\n      ')}
    </td></tr>

    <tr><td style="padding:26px 32px 0;text-align:center;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
        <tr><td bgcolor="#ebe4d5" style="border-radius:14px;background-color:#ebe4d5;padding:20px;text-align:center;">
          <p style="margin:0;font-size:16px;line-height:2;font-weight:600;color:#2d4a2d;${F}">
            ${t.motto}
          </p>
        </td></tr>
      </table>
      <p style="margin:18px 0 0;font-size:16px;color:#2a2a2a;${F}">${escape(t.farewell)}</p>
    </td></tr>

    <tr><td style="padding:26px 32px 30px;">
      <hr style="border:none;border-top:1px solid rgba(45,74,45,0.12);margin:0 0 20px;">
      <p style="margin:0 0 4px;font-size:14px;font-weight:700;color:#2d4a2d;${F}">${escape(t.signature.brand)}</p>
      <p style="margin:10px 0 0;font-size:13.5px;line-height:1.9;color:#6a6a6a;${F}">
        ${escape(t.signature.founderLabel)}<br>${t.signature.founder}
      </p>
      <p style="margin:8px 0 0;font-size:13.5px;line-height:1.9;color:#6a6a6a;${F}">
        ${escape(t.signature.coFounderLabel)}<br>${t.signature.coFounder}
      </p>
      <p style="margin:16px 0 0;font-size:13.5px;color:#6a6a6a;${F}">
        ${escape(t.signature.contactLabel)}<a href="${SITE}/about#contact" style="color:#2d4a2d;${F}">${SITE}/about#contact</a>
      </p>
    </td></tr>

  </table>
</body>
</html>`;
}

/** 纯文本版：去掉标签，但链接不能丢——把 href 摊在文字后面的括号里 */
const strip = (s: string) =>
  s
    .replace(/<a href="([^"]+)">([^<]*)<\/a>/g, '$2（$1）')
    .replace(/<\/?strong[^>]*>/g, '')
    .replace(/<br>/g, '\n');

/** 纯文本版：有些客户端不显示 HTML，也让反垃圾评分好看一些 */
export function buildOnboardingText(name: string, locale: Locale, magicLink?: string): string {
  const t = LETTERS[locale];
  const lines: string[] = [t.greeting(name.trim()), ''];
  for (const p of t.intro) lines.push(strip(p), '');
  lines.push(strip(t.quote));
  if (magicLink) lines.push('', t.textLoginPrefix(magicLink));

  for (const s of t.sections) {
    lines.push('', '─────────────────────', s.heading, '');
    for (const p of s.paragraphs) lines.push(strip(p), '');
    if (s.link) lines.push(`${s.link.label}: ${s.link.href}`);
    for (const g of s.groups || []) {
      lines.push('');
      for (const p of g.paragraphs) lines.push(strip(p), '');
      if (g.link) lines.push(`${g.link.label}: ${g.link.href}`);
    }
  }

  if (t.bothWays) {
    lines.push('', '─────────────────────', t.textBothWays, '');
    for (const p of t.bothWays.paragraphs) lines.push(strip(p), '');
    lines.push(`${t.bothWays.cta.label}: ${t.bothWays.cta.href}`, '');
  }
  lines.push('', '─────────────────────');
  if (t.earlyDaysHeading) lines.push(t.earlyDaysHeading, '');
  for (const p of t.earlyDays) lines.push(strip(p), '');
  if (t.maybes.length) lines.push(...t.maybes, '');
  for (const p of t.feedback) lines.push(strip(p), '');
  lines.push(
    '',
    strip(t.motto),
    t.farewell,
    '',
    t.signature.brand,
    `${t.signature.founderLabel} ${strip(t.signature.founder)}`,
    `${t.signature.coFounderLabel} ${strip(t.signature.coFounder)}`,
    `${t.signature.contactLabel}${SITE}/about#contact`,
  );
  return lines.join('\n');
}
