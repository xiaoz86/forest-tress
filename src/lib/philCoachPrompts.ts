// phil-coach 内省问题卡与微行动（Todo）解析辅助：前后端共用，零 Node/Supabase 依赖。
// 经典问句库承接小程序精心打磨的四条小径 × 5 张 = 20 张启发卡，并提供对应英文版。

export type PromptPathId = 'open' | 'heard' | 'untangle' | 'choice' | 'mirror';
export type ClassicPromptPathId = Exclude<PromptPathId, 'open'>;

export type PhilPromptCard = {
  id: string;
  pathId: PromptPathId;
  question: string;
  subHint: string;
  badge?: string;
};

export type ParsedMemoryTakeaway = {
  insight: string;
  todo: string;
  todoDone: boolean;
};

const MAX_INSIGHT_LEN = 80;
const MAX_TODO_LEN = 80;
const MAX_QUESTION_LEN = 120;
const MAX_HINT_LEN = 80;
const MAX_BADGE_LEN = 20;
const MAX_PERSONAL_CARDS = 3;

const VALID_PATH_IDS = new Set<PromptPathId>(['open', 'heard', 'untangle', 'choice', 'mirror']);
const TODO_LINE_RE = /^\[( |x|X)\]\s+(.*)$/;

function cleanSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * 解析 phil_coach_memories.takeaway：
 * - 第 1 行（及普通行）：核心觉察 insight
 * - `[ ] xxx` / `[x] xxx` 行：可选微行动 todo 及完成态
 * - 存量单行纯文本无缝解析为 { insight, todo: '', todoDone: false }
 */
export function parseMemoryTakeaway(raw: string | null | undefined): ParsedMemoryTakeaway {
  if (!raw || typeof raw !== 'string') {
    return { insight: '', todo: '', todoDone: false };
  }
  const lines = raw
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { insight: '', todo: '', todoDone: false };
  }

  const insightParts: string[] = [];
  let todo = '';
  let todoDone = false;

  for (const line of lines) {
    const match = TODO_LINE_RE.exec(line);
    if (match && !todo) {
      todoDone = match[1].toLowerCase() === 'x';
      todo = match[2].trim().slice(0, MAX_TODO_LEN);
    } else {
      insightParts.push(line);
    }
  }

  return {
    insight: insightParts.join(' ').trim().slice(0, MAX_INSIGHT_LEN),
    todo,
    todoDone,
  };
}

/** 将觉察与可选微行动序列化为人类可读的 Obsidian 风格双行文本（零 DDL 迁移） */
export function serializeMemoryTakeaway(input: {
  insight: string;
  todo?: string;
  todoDone?: boolean;
}): string {
  const insight = cleanSingleLine(input.insight, MAX_INSIGHT_LEN);
  const todo = cleanSingleLine(input.todo, MAX_TODO_LEN);
  if (!todo) return insight;
  const mark = input.todoDone ? 'x' : ' ';
  return insight ? `${insight}\n[${mark}] ${todo}` : `[${mark}] ${todo}`;
}

/** 校验并清洗模型生成的专属问题卡（过滤空问句、限长、最多 3 张） */
export function normalizeGeneratedPromptCards(raw: unknown): PhilPromptCard[] {
  if (!Array.isArray(raw)) return [];
  const cards: PhilPromptCard[] = [];
  for (let i = 0; i < raw.length && cards.length < MAX_PERSONAL_CARDS; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const question = cleanSingleLine(obj.question, MAX_QUESTION_LEN);
    if (!question || question.length < 6) continue;
    const subHint = cleanSingleLine(obj.subHint, MAX_HINT_LEN);
    const badge = cleanSingleLine(obj.badge, MAX_BADGE_LEN);
    const rawPath = typeof obj.pathId === 'string' ? obj.pathId.trim() : '';
    const pathId: PromptPathId = VALID_PATH_IDS.has(rawPath as PromptPathId)
      ? (rawPath as PromptPathId)
      : 'open';
    cards.push({
      id: `personal-${cards.length + 1}`,
      pathId,
      question,
      subHint,
      ...(badge ? { badge } : {}),
    });
  }
  return cards;
}

/** 生成前端 localStorage 缓存键：按会员、语言、日期、最新记忆与 Todo 勾选态失效 */
export function buildPromptCacheKey(params: {
  memberId: string;
  locale: 'zh' | 'en';
  day: string;
  memories: Array<{ id: string; takeaway: string; path_id: string }>;
}): string {
  const latestId = params.memories[0]?.id ?? 'none';
  const todoFingerprint = params.memories
    .slice(0, 8)
    .map(m => {
      const parsed = parseMemoryTakeaway(m.takeaway);
      if (!parsed.todo) return '';
      return `${m.id.slice(0, 6)}:${parsed.todoDone ? '1' : '0'}`;
    })
    .filter(Boolean)
    .join(',');
  return `nf_phil_prompts_v1:${params.memberId}:${params.locale}:${params.day}:${params.memories.length}:${latestId}:${todoFingerprint}`;
}

export const CLASSIC_PROMPT_DECKS: Record<
  'zh' | 'en',
  Record<ClassicPromptPathId, PhilPromptCard[]>
> = {
  zh: {
    heard: [
      {
        id: 'heard-1',
        pathId: 'heard',
        question: '如果用一两个词命名此刻心里的重量（比如委屈、憋闷、疲惫或发空），最贴近哪一种？',
        subHint: '不用急着解释原因，先如实描述你感到的那个味道就好。',
      },
      {
        id: 'heard-2',
        pathId: 'heard',
        question: '这件事里，有没有一句你其实很想说出声、却最后还是咽了回去的话？',
        subHint: '在这段只有此刻的对话里，没有人会评判你。',
      },
      {
        id: 'heard-3',
        pathId: 'heard',
        question: '如果一位最懂你、最不急着教训你的老朋友此刻坐在对面，你最希望她先接住你哪一点？',
        subHint: '试着借这位朋友温柔的眼光，写给自己两句。',
      },
      {
        id: 'heard-4',
        pathId: 'heard',
        question: '这次让你难受或波动的事，其实连着你心底最珍视什么？',
        subHint: '穿过表面上的生气或无力，看看里面那份在乎。',
      },
      {
        id: 'heard-5',
        pathId: 'heard',
        question: '不用现在就把事情解决完——此刻你最需要为自己腾出什么样的一小块休息空间？',
        subHint: '哪怕只是 10 分钟安静、不回消息，或好好喝一杯水。',
      },
    ],
    untangle: [
      {
        id: 'untangle-1',
        pathId: 'untangle',
        question: '如果把脑海里一直打转的事情全都摊在桌面上，最占内存的那一两件分别是什么？',
        subHint: '用大白话一条条写下来，不用讲究排版或先后。',
      },
      {
        id: 'untangle-2',
        pathId: 'untangle',
        question: '在让你心烦的这几件事里，哪部分是你真能左右的，哪部分其实超出你此刻的控制？',
        subHint: '试着把可控的动作和不可控的外界反应分开放。',
      },
      {
        id: 'untangle-3',
        pathId: 'untangle',
        question: '卡住整件事的，往往不是全部，而是某个没看清的小环节——此刻最卡你的是哪一点？',
        subHint: '比如缺少一条关键信息、不敢开启某次对话，还是怕不够完美？',
      },
      {
        id: 'untangle-4',
        pathId: 'untangle',
        question: '假设一周后的晚上你已经平稳度过了今天这关，回头看，今天真正重要的一件事是什么？',
        subHint: '把时间稍微往后拉七天，会看清什么是紧急杂音、什么是真问题。',
      },
      {
        id: 'untangle-5',
        pathId: 'untangle',
        question: '在未来 24 小时里，只属于你、无需等别人配合就能先做的小小一步是什么？',
        subHint: '说得越具体越好：几点、在哪、做一件多小的事。',
      },
    ],
    choice: [
      {
        id: 'choice-1',
        pathId: 'choice',
        question: '摆在面前的这两条路里，各自最吸引你的是什么，各自又最让你隐隐害怕失去什么？',
        subHint: '把两边的渴望和顾虑同时摆出来，不用急着二选一。',
      },
      {
        id: 'choice-2',
        pathId: 'choice',
        question: '如果选了这一边，你是在守护人生里的哪种原则；选另一边，你又是在成全哪一面的自己？',
        subHint: '艰难的选择常常不是对错之分，而是两种价值的排序。',
      },
      {
        id: 'choice-3',
        pathId: 'choice',
        question: '把目光放远到一年后，哪一个决定即使带着不确定和风险，也更让你觉得「没有辜负真实的自己」？',
        subHint: '试着感受一年后的夜晚，哪个决定让你更坦然。',
      },
      {
        id: 'choice-4',
        pathId: 'choice',
        question: '在这两个看似非此即彼的选项之外，有没有第三种先用低成本试试看、不必一步定终身的做法？',
        subHint: '比如先用两周做一次小范围试验，或找有经验的人聊 20 分钟。',
      },
      {
        id: 'choice-5',
        pathId: 'choice',
        question: '如果不考虑别人怎么评价「体面、稳妥或应该」，纯粹只听你自己的心，天平悄悄偏向了哪边？',
        subHint: '先把外界的声音调小一点，写下第一直觉。',
      },
    ],
    mirror: [
      {
        id: 'mirror-1',
        pathId: 'mirror',
        question: '回顾最近一周，哪一个时刻让你觉得心里最发亮、最有劲（哪怕只有短短十几分钟）？',
        subHint: '记下当时正在做什么、和谁在一起、周围是什么气氛。',
      },
      {
        id: 'mirror-2',
        pathId: 'mirror',
        question: '反过来，最近哪一种场景或相处方式，总是在事后一下子把你的电量彻底耗光？',
        subHint: '诚实写下让你觉得被迫营业或强撑的那个触发点。',
      },
      {
        id: 'mirror-3',
        pathId: 'mirror',
        question: '如果此刻的自己正走在人生的某一个节气里，你觉得现在更像哪一种季节？',
        subHint: '不必强求一年四季都在开花结果，蓄水期也允许慢一点。',
      },
      {
        id: 'mirror-4',
        pathId: 'mirror',
        question: '抛开所有社会角色与待办清单，此刻在你心底里偷偷攒着的一颗小「种子」（愿望或念头）是什么？',
        subHint: '哪怕它还很小、还没想好怎么落地，也值得被写下来。',
      },
      {
        id: 'mirror-5',
        pathId: 'mirror',
        question: '如果给这一阶段的自己写一句私人备忘录座右铭，你此刻会写下哪句话？',
        subHint: '不必工整押韵，只写给最近忙碌的自己听。',
      },
    ],
  },
  en: {
    heard: [
      {
        id: 'heard-1',
        pathId: 'heard',
        question: 'If you gave the weight in your chest one or two honest words right now, what feels closest?',
        subHint: 'No need to explain why yet—just name the texture as it is.',
      },
      {
        id: 'heard-2',
        pathId: 'heard',
        question: 'Is there a sentence you really wanted to say out loud in this situation, yet swallowed back?',
        subHint: 'Nothing here is judged—you can let the unfiltered sentence land.',
      },
      {
        id: 'heard-3',
        pathId: 'heard',
        question: 'If a close friend who never rushes to lecture you sat across from you, what would you most hope they understood first?',
        subHint: 'Try borrowing that gentle gaze for yourself for two lines.',
      },
      {
        id: 'heard-4',
        pathId: 'heard',
        question: 'Emotions often speak for something we care about—what value of yours is being touched underneath this feeling?',
        subHint: 'Look gently past the frustration or exhaustion to what matters.',
      },
      {
        id: 'heard-5',
        pathId: 'heard',
        question: 'Without solving everything today, what small pocket of rest do you most need to make room for right now?',
        subHint: 'Even ten quiet minutes, turning off replies, or a warm glass of water.',
      },
    ],
    untangle: [
      {
        id: 'untangle-1',
        pathId: 'untangle',
        question: 'If you laid every looping thought out on the table, which one or two things are taking up the most space?',
        subHint: 'Write them plainly—no need to polish or rank them yet.',
      },
      {
        id: 'untangle-2',
        pathId: 'untangle',
        question: 'Among the things weighing on you, which part is genuinely within your hands right now?',
        subHint: 'Try separating what you can act on from what lies outside your control.',
      },
      {
        id: 'untangle-3',
        pathId: 'untangle',
        question: 'What usually stalls a big task is one small unclear knot—where exactly do you feel stuck?',
        subHint: 'A missing piece of info, a hard conversation, or wanting it to be perfect.',
      },
      {
        id: 'untangle-4',
        pathId: 'untangle',
        question: 'Imagine it is a week from tonight and you have made it through—looking back, what actually mattered most today?',
        subHint: 'Zooming out seven days often separates urgent noise from the real thread.',
      },
      {
        id: 'untangle-5',
        pathId: 'untangle',
        question: 'In the next 24 hours, what is one tiny step you can take on your own without waiting on anyone else?',
        subHint: 'Make it concrete: when, where, and how small.',
      },
    ],
    choice: [
      {
        id: 'choice-1',
        pathId: 'choice',
        question: 'Between the paths in front of you, what draws you toward each—and what are you quietly afraid of losing?',
        subHint: 'Put both the longing and the fear side by side without forcing a pick.',
      },
      {
        id: 'choice-2',
        pathId: 'choice',
        question: 'When you imagine choosing either side, which personal values are you protecting in each?',
        subHint: 'Hard decisions are rarely right vs. wrong—more often two values competing.',
      },
      {
        id: 'choice-3',
        pathId: 'choice',
        question: 'A year from now, which choice—even with its uncertainty—feels truer to who you really are?',
        subHint: 'Notice which future evening feels steadier inside your body.',
      },
      {
        id: 'choice-4',
        pathId: 'choice',
        question: 'Outside these two either-or options, what third small, reversible experiment could let you test the waters first?',
        subHint: 'For example, a two-week trial or a 20-minute talk with someone who has walked it.',
      },
      {
        id: 'choice-5',
        pathId: 'choice',
        question: 'If you turned down the volume on what looks safe or respectable to others, which way does your own compass tilt?',
        subHint: 'Trust your first quiet instinct before talking yourself out of it.',
      },
    ],
    mirror: [
      {
        id: 'mirror-1',
        pathId: 'mirror',
        question: 'Looking back over the past week, when did you feel most alive or lit up—even for just fifteen minutes?',
        subHint: 'Recall what you were doing, who was around, and how the air felt.',
      },
      {
        id: 'mirror-2',
        pathId: 'mirror',
        question: 'On the flip side, what kind of moment or dynamic lately quietly drained your battery afterward?',
        subHint: 'Name the trigger honestly, without blaming yourself for running low.',
      },
      {
        id: 'mirror-3',
        pathId: 'mirror',
        question: 'If this chapter of your life were a season in nature, which season feels most like where you are right now?',
        subHint: 'You do not have to bloom all year—resting and gathering water count too.',
      },
      {
        id: 'mirror-4',
        pathId: 'mirror',
        question: 'Setting aside your roles and to-do lists, what small seed of a wish have you been quietly holding inside?',
        subHint: 'Even if it is tiny and unformed, naming it gives it a place to breathe.',
      },
      {
        id: 'mirror-5',
        pathId: 'mirror',
        question: 'If you wrote one short memo line to yourself for this exact season, what would you want it to say?',
        subHint: 'It does not need to sound wise—just true for who you are this month.',
      },
    ],
  },
};

export function getClassicPromptDeck(
  pathId: ClassicPromptPathId,
  locale: 'zh' | 'en',
): PhilPromptCard[] {
  return CLASSIC_PROMPT_DECKS[locale]?.[pathId] ?? CLASSIC_PROMPT_DECKS.zh[pathId];
}
