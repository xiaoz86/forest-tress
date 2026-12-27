/**
 * 个人空间的「编辑记录」：本人对 AI 起稿做了什么（确认、改写、隐藏），以及只属于网站的内容
 * （服务单的细节、章节顺序、首屏照片焦点、最近在读/在听/在学、一个生命故事）。
 *
 * 原则（v2 §7.2「最后一切可改；重新生成不覆盖手动修改过的部分」）：
 *   编辑记录优先。确认过、改过、隐藏过的块以编辑记录为准；没动过的块才显示 AI 起稿。
 *   所以重新生成画像时，只有「还没动过」的块会换成新的起稿。
 *
 * 前后端都能用，不引任何服务端依赖（类型从 portrait.ts 引入，编译后会被擦掉）。
 */
import type { ChannelItem } from './channels.ts';
import type { SpaceDraft, WorkKind } from './portrait';

export type DraftBlock = 'tagline' | 'roles' | 'values' | 'services' | 'works';

export const DRAFT_BLOCK_LABEL: Record<DraftBlock, string> = {
  tagline: '一句话介绍',
  roles: '身份标签',
  values: '我在意的',
  services: '服务单',
  works: '作品分组',
};

/** ai：AI 起稿、还没确认；confirmed：本人确认过（存了一份快照）；edited：本人改过；hidden：本人不要；none：没有这一块 */
export type BlockMark = 'ai' | 'confirmed' | 'edited' | 'hidden' | 'none';

type Kept<T> = { state: 'confirmed' | 'edited'; value: T } | { state: 'hidden' };

export type ServiceFormat = '线上' | '线下' | '线上线下' | '未说明';

export type ServiceItem = {
  id: string;
  title: string;
  desc: string;
  format: ServiceFormat;
  /** 时长，自由填写：「60 分钟」「一个下午」 */
  duration: string;
  /** 一般什么时候能约：「周末下午」「工作日晚上」 */
  availability: string;
  /** 价格，自由填写；默认不公开（v2 §7.4「价格可选，默认不显示」） */
  price: string;
  showPrice: boolean;
};

export type LearningKind = 'read' | 'listen' | 'watch' | 'learn';

export const LEARNING_KIND_LABEL: Record<LearningKind, string> = {
  read: '在读',
  listen: '在听',
  watch: '在看',
  learn: '在学',
};

export type LearningItem = { id: string; kind: LearningKind; title: string; note: string; url: string };

export type ValueEntry = { text: string; quote: string | null };

export type ChapterKey = 'knowing' | 'path' | 'offer';
export const DEFAULT_ORDER: ChapterKey[] = ['offer', 'knowing', 'path'];
export const CHAPTER_LABEL: Record<ChapterKey, string> = {
  knowing: '我这个人',
  path: '走过的路',
  offer: '一起做点什么',
};

export type ActivityMode = 'online' | 'offline' | 'both';

export type ActivityMeta = {
  /** 是否开放报名/咨询并同步到社区广场；未设置时默认为 true；设为 false 时仅在个人页作为往期活动回顾展示 */
  syncSquare?: boolean;
  /** 可选截止日期（YYYY-MM-DD 按北京时间当天 23:59:59.999 理解，或 ISO 时间戳；留空/null 表示长期开放） */
  deadline?: string | null;
  mode?: ActivityMode;
  place?: string;
};

export type SpaceEdits = {
  tagline?: Kept<string>;
  roles?: Kept<string[]>;
  values?: Kept<ValueEntry[]>;
  services?: Kept<ServiceItem[]>;
  works?: Kept<Record<string, WorkKind>>;
  /** 「我的活动」分组的报名/同步元数据：截止时间、是否同步到社区广场、形式与地点 */
  activityMeta?: Record<string, ActivityMeta>;
  /** 中间三章的顺序；种子（最后一页）和尾声永远在最后 */
  order?: ChapterKey[];
  /** 首屏照片的焦点（0–100 的百分比），手机和桌面的裁切都跟着它 */
  cover?: { x: number; y: number };
  /** 本人填写的首屏近况；关闭展示时仍保留私人草稿 */
  coverRecent?: { text: string; visible: boolean };
  learning?: LearningItem[];
  /** 支持区的开场文字，独立于 AI 起稿 */
  offerIntro?: string;
  /** 一个对我很重要的生命故事（放在种子层，可见性跟「心里的种子」一样） */
  story?: string;
  /** 本人公开的自媒体与渠道矩阵（公众号 / 视频号 / 小红书 / 小宇宙等），默认公开 */
  channels?: ChannelItem[];
  updatedAt?: string;
};

export const LIMITS_EDIT = {
  tagline: 40,
  coverRecent: 40,
  role: 16,
  roles: 6,
  value: 30,
  values: 6,
  serviceTitle: 20,
  serviceDesc: 120,
  serviceShort: 30,
  services: 12,
  learningTitle: 40,
  learningNote: 60,
  learning: 8,
  offerIntro: 120,
  story: 800,
} as const;

/** AI 服务单 → 可编辑的服务条目（没有的细节留空，本人补） */
export function servicesFromDraft(draft: SpaceDraft | null): ServiceItem[] {
  return (draft?.services ?? []).map((s, i) => ({
    id: `ai-${i}`,
    title: s.title,
    desc: s.desc,
    format: (['线上', '线下', '线上线下'].includes(s.format) ? s.format : '未说明') as ServiceFormat,
    duration: '',
    availability: '',
    price: '',
    showPrice: false,
  }));
}

export type Effective = {
  tagline: string;
  roles: string[];
  values: ValueEntry[];
  services: ServiceItem[];
  worksSplit: Record<string, WorkKind>;
  marks: Record<DraftBlock, BlockMark>;
  /** 还有 AI 起稿、本人还没确认 / 改过 / 隐藏的块 */
  pending: DraftBlock[];
};

function pick<T>(kept: Kept<T> | undefined, ai: T, hasAi: boolean, empty: T): { value: T; mark: BlockMark } {
  if (kept?.state === 'hidden') return { value: empty, mark: 'hidden' };
  if (kept) return { value: kept.value, mark: kept.state };
  return hasAi ? { value: ai, mark: 'ai' } : { value: empty, mark: 'none' };
}

/** 把 AI 起稿和本人的编辑合成一份「现在网站上显示的」 */
export function effectiveDraft(draft: SpaceDraft | null, edits: SpaceEdits | undefined): Effective {
  const e = edits ?? {};
  const aiValues: ValueEntry[] = (draft?.values ?? []).map(v => ({ text: v.text, quote: v.quote?.text ?? null }));
  const aiServices = servicesFromDraft(draft);
  const aiWorks = draft?.worksSplit ?? {};
  const tagline = pick(e.tagline, draft?.tagline?.trim() || '', !!draft?.tagline?.trim(), '');
  const roles = pick(e.roles, draft?.roles ?? [], !!draft?.roles?.length, []);
  const values = pick(e.values, aiValues, aiValues.length > 0, []);
  const services = pick(e.services, aiServices, aiServices.length > 0, []);
  const works = pick(e.works, aiWorks, Object.keys(aiWorks).length > 0, {});
  const marks: Record<DraftBlock, BlockMark> = {
    tagline: tagline.mark, roles: roles.mark, values: values.mark, services: services.mark, works: works.mark,
  };
  return {
    tagline: tagline.value,
    roles: roles.value,
    values: values.value,
    services: services.value,
    // 分组改过也只覆盖改过的那几件，其余还按 AI 的
    worksSplit: works.mark === 'hidden' ? {} : { ...aiWorks, ...(e.works && e.works.state !== 'hidden' ? e.works.value : {}) },
    marks,
    pending: (Object.keys(marks) as DraftBlock[]).filter(k => marks[k] === 'ai'),
  };
}

export function chapterOrder(edits: SpaceEdits | undefined): ChapterKey[] {
  const o = (edits?.order ?? []).filter((k): k is ChapterKey => DEFAULT_ORDER.includes(k as ChapterKey));
  const seen = new Set<ChapterKey>();
  const out: ChapterKey[] = [];
  for (const k of [...o, ...DEFAULT_ORDER]) if (!seen.has(k)) { seen.add(k); out.push(k); }
  return out;
}

/** 服务条目下面那一行小字：形式 · 时长 · 可约时间 · 价格（价格公开时） */
export function serviceMeta(s: ServiceItem): string {
  return [
    s.format !== '未说明' ? s.format : '',
    s.duration.trim(),
    s.availability.trim(),
    s.showPrice && s.price.trim() ? s.price.trim() : '',
  ].filter(Boolean).join(' · ');
}

const BEIJING_OFFSET_MS = 8 * 3600_000;
const ACTIVITY_MODES: ActivityMode[] = ['online', 'offline', 'both'];

/** 「我的活动」在个人空间页的锚点：保留完整清洗后的 work.id，避免同毫秒前缀撞车 */
export function activityAnchor(workId: string): string {
  return `act-${String(workId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;
}

/** 解析活动截止时间为毫秒时间戳；留空或非法则返回 null（表示长期开放） */
export function parseActivityDeadlineMs(deadline?: string | null): number | null {
  const raw = typeof deadline === 'string' ? deadline.trim() : '';
  if (!raw) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const m = Number(dateOnly[2]);
    const d = Number(dateOnly[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
      return null;
    }
    return Date.UTC(y, m - 1, d, 23, 59, 59, 999) - BEIJING_OFFSET_MS;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 将已存截止日期转为北京时间 YYYY-MM-DD（供 date 输入框与展示使用） */
export function activityDeadlineDateInput(deadline?: string | null): string {
  const ms = parseActivityDeadlineMs(deadline);
  if (ms === null) return '';
  const d = new Date(ms + BEIJING_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 判断「我的活动」当前是否开放报名/咨询（未关闭同步且未过截止时间） */
export function isActivityOpen(meta: ActivityMeta | undefined, nowMs: number = Date.now()): boolean {
  if (meta?.syncSquare === false) return false;
  const ms = parseActivityDeadlineMs(meta?.deadline);
  if (ms === null) return true;
  return ms > nowMs;
}

/** 仅当主理人确认或手动保存过作品分组时，其「我的活动」才同步至社区广场（过滤 AI 未确认草稿） */
export function isWorksConfirmedForSquare(mark: BlockMark): boolean {
  return mark === 'confirmed' || mark === 'edited';
}

/** 判断某条具体作品是否已由本人确认或手动保存为「我的活动」（防重生成或单条编辑后未确认的 AI 草稿混入广场） */
export function isActivityConfirmedForSquare(edits: SpaceEdits | undefined, workId: string): boolean {
  if (!edits?.works || edits.works.state === 'hidden') return false;
  return edits.works.value[workId] === 'activity';
}

export type BookingIntentKind = 'activity_signup' | 'activity_consult' | 'service';

export type BookingIntentInfo = {
  kind: BookingIntentKind;
  badgeLabel: '活动报名' | '活动咨询' | null;
  cleanPreferred: string;
};

/** 解析由 BookButton 写入 preferred 字段的 [活动报名] / [活动咨询] 前缀，还原干净的展示文案 */
export function parseBookingIntent(preferred?: string | null): BookingIntentInfo {
  const raw = typeof preferred === 'string' ? preferred.trim() : '';
  if (raw.startsWith('[活动报名]')) {
    return {
      kind: 'activity_signup',
      badgeLabel: '活动报名',
      cleanPreferred: raw.slice('[活动报名]'.length).trim(),
    };
  }
  if (raw.startsWith('[活动咨询]')) {
    return {
      kind: 'activity_consult',
      badgeLabel: '活动咨询',
      cleanPreferred: raw.slice('[活动咨询]'.length).trim(),
    };
  }
  return { kind: 'service', badgeLabel: null, cleanPreferred: raw };
}

/** 根据活动元信息或标题/简介推断活动形式 */
export function inferActivityMode(work: { title?: string; desc?: string }, meta?: ActivityMeta): ActivityMode {
  if (meta?.mode && ACTIVITY_MODES.includes(meta.mode)) return meta.mode;
  const text = `${work.title || ''}\n${work.desc || ''}`;
  const hasOnline = /线上|直播|腾讯会议|飞书会议|zoom/i.test(text);
  const hasOffline = /线下|静修|营|徒步|市集|工作坊/.test(text);
  if (hasOnline && hasOffline) return 'both';
  if (hasOnline) return 'online';
  if (hasOffline) return 'offline';
  return 'both';
}

/** 清洗前端提交的 activityMeta 映射，只保留合法存在的 workId */
export function sanitizeActivityMetaMap(raw: unknown, validWorkIds: Set<string>): Record<string, ActivityMeta> {
  const out: Record<string, ActivityMeta> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!validWorkIds.has(id) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const o = val as Record<string, unknown>;
    const syncSquare = typeof o.syncSquare === 'boolean' ? o.syncSquare : true;
    const rawDeadline = typeof o.deadline === 'string' ? o.deadline.trim() : '';
    const deadline = rawDeadline && parseActivityDeadlineMs(rawDeadline) !== null
      ? activityDeadlineDateInput(rawDeadline)
      : null;
    const mode = ACTIVITY_MODES.includes(o.mode as ActivityMode) ? (o.mode as ActivityMode) : undefined;
    const place = typeof o.place === 'string' ? o.place.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40) : '';
    const entry: ActivityMeta = { syncSquare, deadline };
    if (mode) entry.mode = mode;
    if (place) entry.place = place;
    out[id] = entry;
  }
  return out;
}
