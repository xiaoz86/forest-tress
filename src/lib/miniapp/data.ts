import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getContent } from '@/lib/content';
import { fetchMeditationContent, prepareClientContent } from '@/lib/meditations';
import { fetchListedNodes, isListed } from '@/lib/nodeVisibility';
import { getSiteOrigin } from '@/lib/notify';
import { fetchShareContent, getFeaturedShare, getPublishedShares, getShareBadgeLabel, type ShareEntry } from '@/lib/shares';
import { fetchMember } from '@/lib/space/access';
import { creatorLooks } from '@/lib/space/creatorLooks';
import { listPublicEvents } from '@/lib/space/events';
import { applySpaceVisibility, applySpaceVisibilityMany } from '@/lib/space/platformVisibility';
import { defaultSettings, findBySlugOrPrevious, getSettings, spaceMode } from '@/lib/space/settings';
import { themeOf } from '@/lib/space/share';
import { listSquareEvents } from '@/lib/space/square';
import { isMemberId, readSpace, type SpaceRecord } from '@/lib/space/store';
import { getTheme } from '@/lib/space/themes';
import { DEFAULT_VISIBILITY, SLUG_RE, type VisibilityKey } from '@/lib/space/types';
import { visibleFor, type Viewer } from '@/lib/space/viewer';
import type { NodeCard } from '@/lib/supabase';
import type { MiniappViewer } from './auth';
import {
  serializeCreatorCard,
  serializeSpaceView,
  type MiniappCreatorCard,
  type MiniappSpaceView,
} from './serialize';

async function fetchListedSafe(): Promise<NodeCard[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return [];
  try {
    return await fetchListedNodes(createClient(supabaseUrl, serviceKey));
  } catch (err) {
    console.error('[miniapp] fetchListedSafe failed', err);
    return [];
  }
}

function toAbsoluteOriginUrl(url: string | null | undefined, origin: string): string | null {
  const raw = (url || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/')) return `${origin.replace(/\/+$/, '')}${raw}`;
  return null;
}

function markdownToParagraphs(md: string | undefined): string[] {
  if (!md) return [];
  return md
    .split(/\n{2,}/)
    .map(block =>
      block
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^>\s?/gm, '')
        .replace(/[*_`~]/g, '')
        .replace(/\n+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .slice(0, 12);
}

function serializeShareItem(share: ShareEntry, origin: string) {
  return {
    id: share.id,
    title: share.title,
    kicker: share.kicker,
    badgeLabel: getShareBadgeLabel(share, 'zh'),
    question: share.question,
    summary: share.summary,
    note: share.note,
    tags: share.tags,
    mediaKind: share.mediaKind,
    posterUrl: toAbsoluteOriginUrl(share.posterUrl, origin),
    webUrl: toAbsoluteOriginUrl(share.href, origin) || `${origin.replace(/\/+$/, '')}/shares/${encodeURIComponent(share.id)}`,
    hasLongArticle: Boolean(share.articleBody),
    paragraphs: markdownToParagraphs(share.articleBody),
  };
}

function parseListItems(content: string): Array<{ title: string; description: string; step?: string; tags?: string[] }> {
  const items: Array<{ title: string; description: string; step?: string; tags?: string[] }> = [];
  let current: { title: string; description: string; step?: string; tags?: string[] } | null = null;

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const isNew = trimmed.startsWith('- ');
    const body = isNew ? trimmed.slice(2) : trimmed;
    const colon = body.indexOf(':');
    if (colon < 0) continue;
    const key = body.slice(0, colon).trim();
    const val = body.slice(colon + 1).trim();

    if (isNew) {
      if (current && current.title) items.push(current);
      current = { title: '', description: '' };
    }
    if (!current) continue;

    if (key === 'tags' && val.startsWith('[') && val.endsWith(']')) {
      current.tags = val
        .slice(1, -1)
        .split(',')
        .map(s => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else if (key === 'title' || key === 'description' || key === 'step') {
      current[key] = val.replace(/^["']|["']$/g, '');
    }
  }
  if (current && current.title) items.push(current);
  return items;
}

function parseOriginSections(content: string): Array<{ heading: string; paragraphs: string[] }> {
  const sections: Array<{ heading: string; paragraphs: string[] }> = [];
  let current: { heading: string; paragraphs: string[] } | null = null;
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('## ')) {
      current = { heading: trimmed.slice(3).trim(), paragraphs: [] };
      sections.push(current);
    } else if (current && trimmed) {
      current.paragraphs.push(trimmed.replace(/\*\*/g, ''));
    }
  }
  return sections;
}

export async function getMiniappCreators(
  viewer: MiniappViewer,
  query: { q?: string; topic?: string } = {},
): Promise<{
  total: number;
  cards: MiniappCreatorCard[];
  topics: string[];
}> {
  const listed = await fetchListedSafe();
  if (!listed.length) {
    return { total: 0, cards: [], topics: [] };
  }

  // 必须先基于完整节点算主题与空间发布态，保证卡片视觉与个人空间完全一致
  const looks = await creatorLooks(listed);
  const visibleNodes = await applySpaceVisibilityMany(listed, viewer);

  const ordered = [...visibleNodes].sort(
    (a, b) => Number(!!(b.id && looks.get(b.id)?.spaceHref)) - Number(!!(a.id && looks.get(a.id)?.spaceHref)),
  );

  const topicCount = new Map<string, number>();
  const allCards = ordered
    .filter(n => !!n.id)
    .map(node => {
      for (const tp of node.topics ?? []) {
        const clean = tp.trim();
        if (clean) topicCount.set(clean, (topicCount.get(clean) ?? 0) + 1);
      }
      return serializeCreatorCard(node, looks.get(node.id!));
    });

  const q = (query.q || '').trim().toLowerCase();
  const topic = (query.topic || '').trim();

  const cards = allCards.filter(card => {
    if (topic && !card.topics.includes(topic) && !card.keywords.includes(topic)) {
      return false;
    }
    if (!q) return true;
    const hay = [card.name, card.city, card.summary, ...card.keywords, ...card.topics].join(' ').toLowerCase();
    return hay.includes(q);
  });

  const topics = [...topicCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([label]) => label);

  return {
    total: allCards.length,
    cards,
    topics,
  };
}

export async function getMiniappHome(viewer: MiniappViewer) {
  const origin = getSiteOrigin();
  const [creatorsRes, shareContent, events, meditationContent] = await Promise.all([
    getMiniappCreators(viewer),
    fetchShareContent().catch(() => null),
    listSquareEvents(viewer, 'soon'),
    fetchMeditationContent(),
  ]);

  const featuredShare = shareContent ? getFeaturedShare(shareContent) : null;
  const publishedShareCount = shareContent ? getPublishedShares(shareContent).length : 0;
  const safeMeditations = prepareClientContent(meditationContent, 'zh');

  return {
    brand: {
      name: '附近森林',
      englishName: 'Nearby Forest',
      slogan: '看见自身的光谱，让光洒得再远一点',
      subtitle: '连接万千有温度的超级创造者——种下一棵树，让真正创造价值的人彼此看见、相遇、共创。',
      siteUrl: origin,
      displayDomain: origin.replace(/^https?:\/\//, ''),
      creatorCount: creatorsRes.total,
      eventCount: events.length,
      shareCount: publishedShareCount,
      meditationCount: safeMeditations.tracks.filter(t => t.hasAudio).length,
    },
    paths: [
      {
        id: 'meditations',
        title: '林间探索',
        desc: '从正念声音、身心放松与自我关怀开始，把注意力重新带回此刻。',
        cta: '进入「林间探索」',
        target: '/pages/meditations/index',
        isTab: true,
      },
      {
        id: 'phil-coach',
        title: '向内对话',
        desc: '一个会记得你的虚拟陪伴教练 phil-coach，支持你整理感受、看见选择，并找到下一步。',
        cta: '开始一次对话',
        target: '/pages/phil-coach/index',
        isTab: false,
      },
      {
        id: 'creators',
        title: '创造者平台',
        desc: '每位创造者都有一页自己的网站：TA 是谁、正在做什么、可以和你一起做点什么。',
        cta: '走进创造者平台',
        target: '/pages/creators/index',
        isTab: true,
      },
      {
        id: 'square',
        title: '社区广场',
        desc: '成员发起的活动，和每个人的 Aha Moment：报名一场，或者把你的也放进来。',
        cta: '去社区广场看看',
        target: '/pages/about/index?section=square',
        isTab: true,
      },
    ],
    featuredCreators: creatorsRes.cards.slice(0, 6),
    featuredShare: featuredShare ? serializeShareItem(featuredShare, origin) : null,
    upcomingEvents: events.slice(0, 3).map(e => ({
      id: e.id,
      title: e.title,
      startsAt: e.startsAt,
      place: e.place,
      mode: e.mode,
      feeCents: e.feeCents,
      left: e.left,
      coverUrl: toAbsoluteOriginUrl(e.coverUrl, origin),
      hostName: e.host.name || '森林创造者',
      hostId: e.host.id,
    })),
  };
}

export async function getMiniappSpace(
  rawSlugOrId: string,
  viewer: MiniappViewer,
): Promise<{ status: 'ok'; space: MiniappSpaceView } | { status: 'not_found' }> {
  const origin = getSiteOrigin();
  let decoded = rawSlugOrId;
  try {
    decoded = decodeURIComponent(rawSlugOrId);
  } catch {
    return { status: 'not_found' };
  }
  const clean = decoded.trim().replace(/^@+/, '').toLowerCase();
  if (!clean) return { status: 'not_found' };

  let memberId = '';
  let viaSlug = false;
  if (isMemberId(clean)) {
    memberId = clean;
  } else if (SLUG_RE.test(clean)) {
    const hit = await findBySlugOrPrevious(clean).catch(() => null);
    if (!hit) return { status: 'not_found' };
    memberId = hit.settings.id;
    viaSlug = true;
  } else {
    return { status: 'not_found' };
  }

  let node: NodeCard | null = null;
  try {
    node = await fetchMember(memberId);
  } catch {
    return { status: 'not_found' };
  }
  if (!node) return { status: 'not_found' };

  const [settings, rec] = await Promise.all([
    getSettings(memberId).catch(() => defaultSettings(memberId)),
    readSpace(memberId).catch((): SpaceRecord => ({})),
  ]);

  const isOwner = !!viewer.viewerId && viewer.viewerId === memberId;
  const host = isOwner || viewer.isAdmin;
  const mode = spaceMode(settings, node);

  if (mode === 'full' || host) {
    const theme = themeOf(node, rec);
    const spaceViewer: Viewer = {
      viewerId: viewer.viewerId,
      viewerName: viewer.viewerName,
      isOwner,
      isAdmin: viewer.isAdmin,
      isMember: viewer.isMember,
      hasCard: false,
    };
    const visible = visibleFor(settings, spaceViewer);
    const events = visible.offer ? await listPublicEvents(memberId).catch(() => []) : [];
    return {
      status: 'ok',
      space: serializeSpaceView({
        node,
        settings,
        result: rec.result ?? null,
        edits: rec.edits,
        themeId: theme.id,
        themeName: theme.name,
        tokens: theme.tokens,
        visible,
        events,
        siteOrigin: origin,
        kind: 'space',
      }),
    };
  }

  // 未发布个人空间的成员：短链返回 404（不暴露本人是否在做空间）；仅从 UUID 且在册时返回无 AI 草稿的基础公开资料卡
  if (viaSlug || !isListed(node)) {
    return { status: 'not_found' };
  }

  const safeNode = await applySpaceVisibility(node, {
    viewerId: viewer.viewerId,
    isMember: viewer.isMember,
    isOwner: false,
    isAdmin: false,
  });
  const forest = getTheme('forest')!;
  const profileVisible: Record<VisibilityKey, boolean> = {
    knowing: Boolean(safeNode.interests || safeNode.beauty || (safeNode.topics?.length ?? 0) > 0),
    path: Boolean(safeNode.doing || safeNode.experience || (safeNode.works?.length ?? 0) > 0),
    offer: Boolean(safeNode.offer || safeNode.product || safeNode.seeking),
    seed: Boolean(safeNode.seed),
    wechat: Boolean(safeNode.wechat && viewer.isMember),
    email: Boolean(safeNode.email && viewer.isMember),
  };

  return {
    status: 'ok',
    space: serializeSpaceView({
      node: safeNode,
      settings: { ...defaultSettings(memberId), visibility: { ...DEFAULT_VISIBILITY, ...settings.visibility } },
      result: null,
      edits: undefined,
      themeId: forest.id,
      themeName: forest.name,
      tokens: forest.tokens,
      visible: profileVisible,
      events: [],
      siteOrigin: origin,
      kind: 'profile',
    }),
  };
}

export async function getMiniappSquareAndAbout(viewer: MiniappViewer) {
  const origin = getSiteOrigin();
  const [events, shareContent] = await Promise.all([
    listSquareEvents(viewer, 'soon'),
    fetchShareContent(),
  ]);

  const originMd = getContent('origin');
  const philosophyMd = getContent('philosophy');
  const howItWorksMd = getContent('how-it-works');

  const publishedShares = getPublishedShares(shareContent).map(s => serializeShareItem(s, origin));

  return {
    siteUrl: origin,
    square: {
      events: events.map(e => ({
        id: e.id,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        place: e.place,
        mode: e.mode,
        feeCents: e.feeCents,
        capacity: e.capacity,
        taken: e.taken,
        left: e.left,
        coverUrl: toAbsoluteOriginUrl(e.coverUrl, origin),
        host: {
          id: e.host.id,
          name: e.host.name || '森林创造者',
          avatarUrl: e.host.avatarUrl,
        },
      })),
      shareMeta: {
        eyebrow: shareContent.eyebrow,
        title: shareContent.title,
        intro: shareContent.intro,
        noteTitle: shareContent.noteTitle,
        noteParagraphs: shareContent.noteParagraphs,
      },
      shares: publishedShares,
    },
    about: {
      title: String(originMd.frontmatter.title || '为什么要种这片森林'),
      originSections: parseOriginSections(originMd.content),
      philosophyTitle: String(philosophyMd.frontmatter.title || '核心理念'),
      philosophyDescription: String(philosophyMd.frontmatter.description || ''),
      philosophyItems: parseListItems(philosophyMd.content),
      howItWorksTitle: String(howItWorksMd.frontmatter.title || '从个体到节点，从节点到森林'),
      howItWorksSteps: parseListItems(howItWorksMd.content),
    },
  };
}
