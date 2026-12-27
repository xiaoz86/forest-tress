import type { NodeCard, Work } from '../supabase.ts';
import type { PortraitResult, WorkKind } from '../space/portrait.ts';
import type { ThemeTokens } from '../space/themes.ts';
import type { Audience, PublicEvent, SpaceSettings, VisibilityKey } from '../space/types.ts';
import { splitBeauty } from '../beauty.ts';
import {
  CHANNEL_PLATFORM_META,
  channelActionLabel,
  cleanChannelDisplayName,
  coverChannelIcons,
  detectPlatformFromUrl,
  isChannelsFinderId,
  isWechatArticleUrl,
  isWorkDuplicatedByChannels,
  sanitizeChannelList,
  summarizeChannelPlatforms,
  type ChannelItem,
  type ChannelPlatform,
} from '../space/channels.ts';
import {
  activityAnchor,
  activityDeadlineDateInput,
  chapterOrder,
  effectiveDraft,
  isActivityOpen,
  LEARNING_KIND_LABEL,
  serviceMeta,
  type ChapterKey,
  type SpaceEdits,
} from '../space/edits.ts';
import { HUMAN_FIELDS, type SourceField } from '../space/fields.ts';
import { coverTaglineLines, sameIntroduction } from '../space/presentation.ts';
import {
  bandSource,
  chapterNumber,
  coverLine,
  dedupeValues,
  fold,
  glyphOf,
  interestsSentence,
  isDisplayableImage,
  linkVerb,
  pickPathTitle,
  splitCredentials,
} from '../space/story.ts';

/**
 * 微信小程序端纯函数序列化与隐私裁剪。
 *
 * 与主站 `SpacePage` / `SpaceSite` / `creatorLooks` 共用同一套隐私、排序和文案提取口径，
 * 且不引入任何 `server-only` 或运行时 `@/` 别名依赖，便于 Node 原生测试直接运行。
 */

export type MiniappThemeColors = Pick<
  ThemeTokens,
  | 'bg'
  | 'surface'
  | 'ink'
  | 'inkSoft'
  | 'muted'
  | 'meta'
  | 'accent'
  | 'accentInk'
  | 'accentText'
  | 'accentSoft'
  | 'line'
  | 'cover'
  | 'sheet'
  | 'sheetInk'
  | 'sheetSoft'
  | 'coverBase'
  | 'band'
  | 'bandInk'
  | 'back'
  | 'backInk'
  | 'numerals'
  | 'edge'
  | 'coverAlign'
>;

export type MiniappCreatorLook = {
  themeId: string;
  tokens: ThemeTokens;
  focus: { x: number; y: number } | null;
  spaceHref: string | null;
};

export type MiniappCreatorCard = {
  id: string;
  name: string;
  glyph: string;
  city: string;
  summary: string;
  seeking: string;
  keywords: string[];
  topics: string[];
  orbitTags: string[];
  avatarUrl: string | null;
  focus: { x: number; y: number } | null;
  spacePublished: boolean;
  slug: string | null;
  spaceHref: string | null;
  themeId: string;
  theme: MiniappThemeColors;
};

export type MiniappServiceView = {
  id: string;
  title: string;
  desc: string;
  meta: string;
};

export type MiniappChannelView = {
  id: string;
  platform: ChannelPlatform;
  platformLabel: string;
  displayName: string;
  articleTitle?: string;
  name: string;
  handle: string | null;
  note: string;
  url: string | null;
  qrUrl: string | null;
  isWechatArticle: boolean;
  channelsFinderId: string | null;
  actionLabel: string;
  appHint: string;
};

export type MiniappWorkView = {
  id: string;
  title: string;
  desc: string;
  imageUrl: string | null;
  url: string | null;
  verb: string;
  wechatName: string | null;
  isWechatArticle: boolean;
  platformLabel: string | null;
  isOpenActivity?: boolean;
  statusLabel?: string;
  anchorId?: string;
};

export type MiniappLearningView = {
  id: string;
  kindLabel: string;
  title: string;
  note: string;
  url: string | null;
  isWechatArticle: boolean;
};

export type MiniappEventView = {
  id: string;
  title: string;
  desc: string;
  startsAt: string;
  endsAt: string | null;
  place: string;
  mode: PublicEvent['mode'];
  capacity: number | null;
  feeCents: number;
  left: number | null;
  started: boolean;
  coverUrl: string | null;
};

export type MiniappOfferChapter = {
  id: 'offer';
  num: string | null;
  title: string;
  intro: string;
  services: MiniappServiceView[];
  offerRaw: string[];
  events: MiniappEventView[];
  longTerm: MiniappWorkView[];
  activities: MiniappWorkView[];
  pastActivities?: MiniappWorkView[];
};

export type MiniappKnowingChapter = {
  id: 'knowing';
  num: string | null;
  title: string;
  pathTitle: string | null;
  credentials: string[];
  doingFold: { head: string; more: string | null } | null;
  pathBody: { head: string; more: string | null } | null;
  createBeauty: string | null;
  values: { text: string; quote: string | null }[];
};

export type MiniappPathChapter = {
  id: 'path';
  num: string | null;
  title: string;
  plates: MiniappWorkView[];
  elsewhere: MiniappWorkView[];
  interests: { pre: string; body: string } | null;
  topics: string[];
  topicsLine: string;
  band: { kind: 'moment' | 'create'; lead: string; text: string } | null;
  learning: MiniappLearningView[];
};

export type MiniappChapter = MiniappOfferChapter | MiniappKnowingChapter | MiniappPathChapter;

export type MiniappSpaceView = {
  id: string;
  kind: 'space' | 'profile';
  themeId: string;
  themeName: string;
  theme: MiniappThemeColors;
  cover: {
    name: string;
    glyph: string;
    city: string;
    avatarUrl: string | null;
    focus: { x: number; y: number } | null;
    tagline: string;
    taglineLines: string[];
    keywordsLine: string;
    roles: string[];
    nowLine: string;
    coverRecent: string | null;
    channelPlatformsLine: string;
    channelIcons: ChannelPlatform[];
    channels: MiniappChannelView[];
  };
  chapters: MiniappChapter[];
  ending: {
    seed: string | null;
    story: string | null;
    seeking: string | null;
    seekingHasPrefix: boolean;
    contacts: {
      wechat: string | null;
      email: string | null;
    };
    contactHint: string | null;
  };
  share: {
    slug: string | null;
    webUrl: string;
    displayUrl: string;
  };
};

const DEFAULT_THEME_COLORS: MiniappThemeColors = {
  bg: '#f5f1e8',
  surface: '#fbf9f4',
  ink: '#1e3528',
  inkSoft: '#46574b',
  muted: '#8a917f',
  meta: '#646b5b',
  accent: '#2f513d',
  accentInk: '#f5f1e8',
  accentText: '#2f513d',
  accentSoft: '#e4eadb',
  line: '#e1dccd',
  cover: 'dark',
  sheet: '#1e3528',
  sheetInk: '#f5f1e8',
  sheetSoft: '#c9d2c4',
  coverBase: '#2a4435',
  band: '#2f513d',
  bandInk: '#f5f1e8',
  back: '#1e3528',
  backInk: '#f5f1e8',
  numerals: 'latin',
  edge: 'feather',
  coverAlign: 'left',
};

const OTHER_FIELDS: SourceField[] = ['doing', 'experience', 'offer', 'product', 'seeking', 'works'];
const HUMAN_WEIGHT = 1.5;
const ENOUGH_SCORE = 100;
const THIN = 80;
const QUOTABLE: SourceField[] = [
  'doing', 'interests', 'moment', 'create', 'seed', 'experience',
  'offer', 'seeking', 'product', 'topics', 'works',
];
const SKIP = /[ \t　「」『』“”"'‘’]/;

const splitList = (s: string | undefined) =>
  (s || '').split(/[、，,；;。\n]+/).map(x => x.trim()).filter(Boolean);

export function pickThemeColors(tokens?: ThemeTokens | null): MiniappThemeColors {
  if (!tokens) return DEFAULT_THEME_COLORS;
  return {
    bg: tokens.bg,
    surface: tokens.surface,
    ink: tokens.ink,
    inkSoft: tokens.inkSoft,
    muted: tokens.muted,
    meta: tokens.meta,
    accent: tokens.accent,
    accentInk: tokens.accentInk,
    accentText: tokens.accentText,
    accentSoft: tokens.accentSoft,
    line: tokens.line,
    cover: tokens.cover,
    sheet: tokens.sheet,
    sheetInk: tokens.sheetInk,
    sheetSoft: tokens.sheetSoft,
    coverBase: tokens.coverBase,
    band: tokens.band,
    bandInk: tokens.bandInk,
    back: tokens.back,
    backInk: tokens.backInk,
    numerals: tokens.numerals,
    edge: tokens.edge,
    coverAlign: tokens.coverAlign,
  };
}

function sourceTexts(node: NodeCard): Record<SourceField, string> {
  const { moment, create } = splitBeauty(node.beauty);
  const works = (node.works || [])
    .map(w => [w.title, w.desc].filter(Boolean).join('：'))
    .join('\n');
  return {
    doing: (node.doing || '').trim(),
    topics: (node.topics || []).join('、'),
    keywords: (node.keywords || []).join('、'),
    experience: (node.experience || '').trim(),
    offer: (node.offer || '').trim(),
    seeking: (node.seeking || '').trim(),
    product: (node.product || '').trim(),
    interests: (node.interests || '').trim(),
    moment,
    create,
    seed: (node.seed || '').trim(),
    works,
  };
}

export function isNodeSparse(node: NodeCard): boolean {
  const t = sourceTexts(node);
  const len = (f: SourceField) => t[f].replace(/\s+/g, '').length;
  const humanChars = HUMAN_FIELDS.reduce((n, f) => n + len(f), 0);
  const otherChars = OTHER_FIELDS.reduce((n, f) => n + len(f), 0);
  return Math.round(humanChars * HUMAN_WEIGHT + otherChars) < ENOUGH_SCORE;
}

function normMap(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (!SKIP.test(s[i])) out += s[i];
  }
  return out;
}

/** 核对「我写过」的原话是否仍存在于已经按可见性裁剪过的字段里 */
export function isQuoteStillInVisibleNode(node: NodeCard, quoteText: string): boolean {
  const q = normMap(quoteText.trim());
  const len = [...q].length;
  if (len < 6 || len > 40) return false;
  const t = sourceTexts(node);
  for (const f of QUOTABLE) {
    const segs = f === 'works'
      ? (node.works || []).flatMap(w => [w.title, w.desc].filter((s): s is string => !!s))
      : t[f].split(/\n+/).map(s => s.trim()).filter(Boolean);
    for (const seg of segs) {
      if (normMap(seg).includes(q)) return true;
    }
  }
  return false;
}

function wechatName(title: string): string | null {
  const m = /^(?:微信)?公众号\s*[:：·\-—]?\s*(.+)$/.exec(title.trim());
  const name = m?.[1].trim().replace(/^[「『《“"]|[」』》”"]$/g, '').trim();
  return name || null;
}

function toAbsoluteUrl(url: string | null | undefined, siteOrigin: string): string | null {
  const raw = (url || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/')) return `${siteOrigin.replace(/\/+$/, '')}${raw}`;
  return null;
}

function serializeWork(w: Work): MiniappWorkView {
  const imageUrl = isDisplayableImage(w.image_url) ? w.image_url : null;
  const url = w.url?.trim() || null;
  const wxName = url ? null : wechatName(w.title);
  const wxArticle = isWechatArticleUrl(url);
  const detected = !wxArticle && url ? detectPlatformFromUrl(url) : null;
  const platformLabel = wxArticle
    ? '公众号文章'
    : wxName
      ? '公众号'
      : detected
        ? CHANNEL_PLATFORM_META[detected].shortLabel
        : null;
  return {
    id: w.id,
    title: w.title,
    desc: w.desc?.trim() || '',
    imageUrl,
    url,
    verb: wxArticle ? '阅读文章' : linkVerb(w.title),
    wechatName: wxName,
    isWechatArticle: wxArticle,
    platformLabel,
  };
}

function serializeChannels(rawChannels: ChannelItem[]): MiniappChannelView[] {
  return rawChannels.map(ch => {
    const meta = CHANNEL_PLATFORM_META[ch.platform];
    const url = ch.url || null;
    const qrUrl = isDisplayableImage(ch.qrUrl) ? ch.qrUrl : null;
    const channelsFinderId = ch.platform === 'wechat_channels' && isChannelsFinderId(ch.handle)
      ? ch.handle
      : null;
    return {
      id: ch.id,
      platform: ch.platform,
      platformLabel: meta.shortLabel,
      displayName: cleanChannelDisplayName(ch.platform, ch.name),
      articleTitle: ch.articleTitle,
      name: ch.name,
      handle: ch.handle || null,
      note: ch.note,
      url,
      qrUrl,
      isWechatArticle: isWechatArticleUrl(url),
      channelsFinderId,
      actionLabel: channelActionLabel(ch, Boolean(qrUrl)),
      appHint: meta.appHint,
    };
  });
}

const TAG_STRIP_PREFIX =
  /^(在?做|探索|希望|想要?|期待|关心|关注|提供|支持|包括|以及|链接|连接|寻找|要找|想找|认识|参与|相关的?|关于|多年|长期|资深|某种|一些|一名|一个|目前提供|目前|曾经|之前|现在|正在|融合|也是|也|并|更|又|且|从|对|向|为)/;
const TAG_MIN = 2;
const TAG_MAX = 8;

function extractOrbitTagsFromText(text: string | null | undefined, max = 8): string[] {
  if (!text) return [];
  const cleaned = text
    .replace(/[\d①-⑩]+\s*[年月天小时分钟周岁]/g, ' ')
    .replace(/[\d①-⑩．\.]+\s*/g, ' ')
    .replace(/[「」『』""''#]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ');
  const segments = cleaned.split(/[、，,；;。!?！？（）()【】\[\]/\\\-—]+/);
  const expanded = segments.flatMap(s => (s.length > TAG_MAX ? s.split(/[与和及或]/) : [s]));
  const out: string[] = [];
  for (let s of expanded) {
    s = s.trim().replace(TAG_STRIP_PREFIX, '').trim();
    if (!s) continue;
    s = s.replace(/(场域?|过程|状态)?(中|里|下)$/, '');
    s = s.replace(/的[一-鿿]{1,5}$/, '');
    s = s.replace(/的$/, '');
    s = s.trim();
    if (s.length < TAG_MIN || s.length > TAG_MAX) continue;
    if (/[的得地了吗呢吧啊呀]$/.test(s)) continue;
    if (/^(其他|等等|更|可|让|为|把|被|然|再|也|年|月|岁|天)/.test(s)) continue;
    if (out.includes(s)) continue;
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** 复刻 CreatorTree.tsx 的关键词轨道抽取逻辑，优先 AI keywords → topics → 文本提取 */
function buildOrbitTags(node: NodeCard, max = 8): string[] {
  const aiKeywords = (node.keywords || []).map(k => k.trim()).filter(Boolean);
  if (aiKeywords.length >= 3) {
    return aiKeywords.slice(0, max);
  }
  const isDup = (a: string, b: string) => a === b || a.includes(b) || b.includes(a);
  const out: string[] = [];
  const tryPush = (k: string) => {
    if (!k) return;
    if (out.some(o => isDup(o, k))) return;
    out.push(k);
  };
  for (const t of node.topics || []) {
    tryPush(t.trim());
    if (out.length >= max) return out;
  }
  const buckets = [node.doing, node.experience, node.offer, node.product]
    .map(src => extractOrbitTagsFromText(src, max * 2));
  let progressed = true;
  for (let i = 0; out.length < max && progressed; i++) {
    progressed = false;
    for (const b of buckets) {
      if (i < b.length) {
        progressed = true;
        tryPush(b[i]);
        if (out.length >= max) break;
      }
    }
  }
  return out;
}

/** 从已过可见性裁剪的 NodeCard 序列化创造者列表树卡 */
export function serializeCreatorCard(node: NodeCard, look?: MiniappCreatorLook): MiniappCreatorCard {
  const id = (node.id || '').trim();
  const name = (node.name || '').trim() || '一位森林成员';
  const rawSummary = (node.doing || '').trim() || (node.offer || '').trim();
  const summary = rawSummary ? coverLine(rawSummary, []).now : '';
  const seeking = (node.seeking || '').trim();
  const kw = (node.keywords ?? []).map(x => x.trim()).filter(Boolean);
  const topics = (node.topics ?? []).map(x => x.trim()).filter(Boolean);
  const spaceHref = look?.spaceHref ?? null;
  const slugMatch = spaceHref?.match(/^\/@([^/?#]+)/);

  return {
    id,
    name,
    glyph: glyphOf(name),
    city: (node.city || '').trim(),
    summary,
    seeking,
    keywords: (kw.length ? kw : topics).slice(0, 4),
    topics: topics.slice(0, 6),
    orbitTags: buildOrbitTags(node, 8),
    avatarUrl: isDisplayableImage(node.avatar_url) ? node.avatar_url : null,
    focus: look?.focus ?? null,
    spacePublished: !!spaceHref,
    slug: slugMatch ? slugMatch[1] : null,
    spaceHref,
    themeId: look?.themeId || 'forest',
    theme: pickThemeColors(look?.tokens),
  };
}

/** 联系方式没给看时，告诉访客怎样才能看到（与 SpacePage.tsx 保持一致） */
export function contactHintForVisitor(
  node: NodeCard,
  settings: SpaceSettings,
  visible: Record<VisibilityKey, boolean>,
): string | null {
  const hidden: Audience[] = [];
  if (node.wechat && !visible.wechat) hidden.push(settings.visibility.wechat);
  if (node.email && !visible.email) hidden.push(settings.visibility.email);
  if (!hidden.length) return null;
  if (hidden.every(a => a === 'self')) return null;
  if (hidden.some(a => a === 'card')) return '我的联系方式给附近森林的成员、和扫过我名片的人看。';
  return '我的联系方式只给附近森林的成员看。';
}

export function serializeSpaceView(input: {
  node: NodeCard;
  settings: SpaceSettings;
  result: PortraitResult | null;
  edits?: SpaceEdits;
  themeId: string;
  themeName: string;
  tokens: ThemeTokens;
  visible: Record<VisibilityKey, boolean>;
  events: PublicEvent[];
  siteOrigin: string;
  kind?: 'space' | 'profile';
}): MiniappSpaceView {
  const { node, settings, result, edits, themeId, themeName, tokens, visible, events, siteOrigin } = input;
  const kind = input.kind ?? 'space';
  const sparse = isNodeSparse(node);
  const eff = result || edits ? effectiveDraft(result?.draft ?? null, edits) : null;
  const draft = result?.draft ?? null;
  const name = (node.name || '').trim() || '一位森林成员';
  const { moment, create } = splitBeauty(node.beauty);
  const works = node.works || [];
  const kindOf = (w: Work): WorkKind => eff?.worksSplit[w.id] ?? 'work';
  const byKind = (k: WorkKind) => works.filter(w => kindOf(w) === k);
  const mark = (b: keyof NonNullable<typeof eff>['marks']) => eff?.marks[b] ?? 'none';

  // ── 封面 ──
  const tagline = eff?.tagline?.trim() || '';
  const kw = draft?.keywords?.length ? draft.keywords : (node.keywords ?? []);
  const keywordsLine = !tagline && mark('tagline') !== 'hidden' && kw.length ? kw.slice(0, 4).join(' · ') : '';
  const roles = (eff?.roles ?? []).map(r => r.trim()).filter(Boolean);
  const doing = visible.path ? (node.doing?.trim() || '') : '';
  const { now, expand: doingExpand } = coverLine(doing, roles);
  const showNow = visible.path && !tagline && mark('tagline') !== 'hidden' && !!now;

  // coverRecent 只有显式打开 visible 才能露出，绝不把私人草稿或未公开近况输出到封面
  const coverRecent = edits?.coverRecent?.visible && edits.coverRecent.text.trim()
    ? edits.coverRecent.text.trim()
    : null;

  // ── 关于我 / 在意的事 ──
  const interests = visible.knowing ? (node.interests?.trim() || '') : '';
  const interestLine = interests ? interestsSentence(interests) : null;
  const topics = visible.knowing ? (node.topics || []).flatMap(x => splitList(x)) : [];

  // 与 SpaceSite.tsx 一致：先把不可见字段置空，再校验 values 引文，防止隐私字段从 values.quote 泄露
  const quotableNode: NodeCard = {
    ...node,
    doing: visible.path ? node.doing : '',
    experience: visible.path ? node.experience : '',
    interests: visible.knowing ? node.interests : '',
    beauty: visible.knowing ? node.beauty : '',
    topics: visible.knowing ? node.topics : [],
    seed: visible.seed ? node.seed : '',
    offer: visible.offer ? node.offer : '',
    product: visible.offer ? node.product : '',
    works: works.filter(w => (['service', 'activity'].includes(kindOf(w)) ? visible.offer : visible.path)),
  };

  const valuesMark = mark('values');
  const liveValues = (eff?.values ?? [])
    .filter(v => valuesMark !== 'ai' || !v.quote || isQuoteStillInVisibleNode(quotableNode, v.quote))
    .map(v => ({
      text: v.text,
      quote: v.quote && isQuoteStillInVisibleNode(quotableNode, v.quote) ? { text: v.quote } : null,
    }));

  const safeMoment = visible.knowing ? moment : '';
  const safeCreate = visible.knowing ? create : '';
  const band = visible.knowing ? bandSource(safeMoment, '', sparse) : null;
  const showCreate = visible.knowing && !!safeCreate && band?.kind !== 'create';

  const visibleWorksText = quotableNode.works?.flatMap(w => [w.title, w.desc || '']) ?? [];
  const shownOnPage = [
    safeMoment,
    safeCreate,
    doing,
    interests,
    visible.path ? node.experience || '' : '',
    visible.seed ? node.seed || '' : '',
    visible.offer ? node.seeking || '' : '',
    visible.offer ? node.offer || '' : '',
    visible.offer ? node.product || '' : '',
    ...visibleWorksText,
  ];

  const values = !visible.knowing
    ? []
    : valuesMark === 'edited'
      ? liveValues.map(v => ({ text: v.text, quote: v.quote?.text ?? null }))
      : sparse && valuesMark === 'ai'
        ? []
        : dedupeValues(liveValues, tagline, shownOnPage);

  const learning = visible.knowing ? (edits?.learning ?? []) : [];

  // ── 经历与作品 ──
  const { creds, rest } = splitCredentials(visible.path ? node.experience || '' : '');
  const extraRoles = roles.slice(2);
  const picked = pickPathTitle(rest);
  const doingFold = doing && !sameIntroduction(doing, tagline) && (doingExpand || !showNow) ? fold(doing) : null;
  const rawChannels = sanitizeChannelList(edits?.channels);
  const plates = visible.path ? byKind('work').map(serializeWork) : [];
  const elsewhere = visible.path
    ? byKind('content')
      .filter(w => !isWorkDuplicatedByChannels(w, rawChannels))
      .map(serializeWork)
    : [];
  const pathChars = [...(doingFold ? doing : '')].length + [...picked.body].length;
  const thin = pathChars < THIN && plates.length === 0;
  const pathTitle = picked.title && !thin ? picked.title : null;
  const pathBodyText = [picked.title && !pathTitle ? picked.title : '', picked.body].filter(Boolean).join('\n');
  const pathBody = pathBodyText ? fold(pathBodyText) : null;

  // ── 如何支持到你 ──
  const offerRaw = visible.offer
    ? ([node.offer?.trim(), node.product?.trim()].filter(Boolean) as string[])
    : [];
  const rawServices = visible.offer
    ? mark('services') === 'ai'
      ? offerRaw.length
        ? eff?.services ?? []
        : []
      : eff?.services ?? []
    : [];
  const services: MiniappServiceView[] = rawServices.map(s => ({
    id: s.id,
    title: s.title,
    desc: s.desc,
    meta: serviceMeta(s),
  }));
  const longTerm = visible.offer ? byKind('service').map(serializeWork) : [];
  const rawActivities = visible.offer ? byKind('activity') : [];
  const activityMeta = edits?.activityMeta;
  const activities: MiniappWorkView[] = [];
  const pastActivities: MiniappWorkView[] = [];
  for (const w of rawActivities) {
    const meta = activityMeta?.[w.id];
    const base = serializeWork(w);
    if (isActivityOpen(meta)) {
      const deadline = activityDeadlineDateInput(meta?.deadline);
      activities.push({
        ...base,
        isOpenActivity: true,
        statusLabel: deadline ? `开放报名至 ${deadline} · 可咨询` : '长期开放报名 · 可咨询',
        anchorId: activityAnchor(w.id),
      });
    } else {
      pastActivities.push(base);
    }
  }
  const safeEvents: MiniappEventView[] = visible.offer
    ? events.map(e => ({
        id: e.id,
        title: e.title,
        desc: e.desc,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        place: e.place,
        mode: e.mode,
        capacity: e.capacity,
        feeCents: e.feeCents,
        left: e.left,
        started: e.started,
        coverUrl: toAbsoluteUrl(e.coverUrl, siteOrigin),
      }))
    : [];

  const hasOffer =
    visible.offer &&
    (services.length > 0 ||
      (offerRaw.length > 0 && mark('services') !== 'hidden') ||
      longTerm.length > 0 ||
      activities.length > 0 ||
      pastActivities.length > 0 ||
      safeEvents.length > 0);
  const experienceHas = visible.path && !!(pathTitle || pathBody || doingFold || creds.length || extraRoles.length);
  const valuesHas = visible.knowing && !!(showCreate || values.length);
  const worksHas = visible.path && !!(plates.length || elsewhere.length);
  const lifeHas = visible.knowing && !!(interestLine || topics.length || band || learning.length);
  const knowingHas = experienceHas || valuesHas;
  const pathHas = worksHas || lifeHas;

  const order = chapterOrder(edits);
  const activeOrder: ChapterKey[] = [];
  for (const k of order) {
    if (k === 'knowing' && knowingHas) activeOrder.push(k);
    else if (k === 'path' && pathHas) activeOrder.push(k);
    else if (k === 'offer' && hasOffer) activeOrder.push(k);
  }
  const numbered = !sparse && activeOrder.length >= 3;

  const chapters: MiniappChapter[] = activeOrder.map((k, idx) => {
    const num = numbered ? chapterNumber(idx, tokens.numerals) : null;
    if (k === 'offer') {
      return {
        id: 'offer',
        num,
        title: '如何支持到你',
        intro: edits?.offerIntro ?? '想和我一起做点什么？\n可以从这里开始。',
        services,
        offerRaw: mark('services') === 'hidden' ? [] : offerRaw,
        events: safeEvents,
        longTerm,
        activities,
        pastActivities,
      };
    }
    if (k === 'knowing') {
      return {
        id: 'knowing',
        num,
        title: '关于我',
        pathTitle: visible.path ? pathTitle : null,
        credentials: visible.path ? [...extraRoles, ...creds] : [],
        doingFold: visible.path ? doingFold : null,
        pathBody: visible.path ? pathBody : null,
        createBeauty: showCreate ? safeCreate : null,
        values,
      };
    }
    return {
      id: 'path',
      num,
      title: '作品与生活',
      plates,
      elsewhere,
      interests: interestLine,
      topics,
      topicsLine: topics.join('、'),
      band,
      learning: learning.map(it => {
        const cleanUrl = it.url?.trim() || null;
        return {
          id: it.id,
          kindLabel: LEARNING_KIND_LABEL[it.kind],
          title: it.title,
          note: it.note,
          url: cleanUrl,
          isWechatArticle: isWechatArticleUrl(cleanUrl),
        };
      }),
    };
  });

  // ── 尾声 ──
  const seed = visible.seed ? node.seed?.trim() || null : null;
  const story = visible.seed ? edits?.story?.trim() || null : null;
  const seeking = visible.offer ? node.seeking?.trim() || null : null;
  const seekingHasPrefix = seeking
    ? !/^(我)?(也)?(想|希望|正在|一直在|在)?(寻找|找|链接|联结|认识|结识|遇见)/.test(seeking)
    : false;
  const contacts = {
    wechat: visible.wechat ? node.wechat?.trim() || null : null,
    email: visible.email ? node.email?.trim() || null : null,
  };
  const cleanOrigin = siteOrigin.replace(/\/+$/, '');
  const webPath = settings.slug ? `/@${settings.slug}` : `/space/${encodeURIComponent(node.id || settings.id)}`;
  const webUrl = `${cleanOrigin}${webPath}`;

  return {
    id: node.id || settings.id,
    kind,
    themeId,
    themeName,
    theme: pickThemeColors(tokens),
    cover: {
      name,
      glyph: glyphOf(name),
      city: (node.city || '').trim(),
      avatarUrl: isDisplayableImage(node.avatar_url) ? node.avatar_url : null,
      focus: edits?.cover ?? null,
      tagline,
      taglineLines: tagline ? coverTaglineLines(tagline) : [],
      keywordsLine,
      roles: roles.slice(0, 2),
      nowLine: showNow ? now : '',
      coverRecent,
      channelPlatformsLine: summarizeChannelPlatforms(rawChannels),
      channelIcons: coverChannelIcons(rawChannels),
      channels: serializeChannels(rawChannels),
    },
    chapters,
    ending: {
      seed,
      story,
      seeking,
      seekingHasPrefix,
      contacts,
      contactHint: contactHintForVisitor(node, settings, visible),
    },
    share: {
      slug: settings.slug,
      webUrl,
      displayUrl: webUrl.replace(/^https?:\/\//, ''),
    },
  };
}
