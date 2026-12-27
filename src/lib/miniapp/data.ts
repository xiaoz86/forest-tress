import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getContent } from '@/lib/content';
import { fetchMeditationContent, prepareClientContent } from '@/lib/meditations';
import { buildRelationGraph } from '@/lib/network';
import { fetchListedNodes, isListed } from '@/lib/nodeVisibility';
import { getSiteOrigin } from '@/lib/notify';
import { toPublicGraph } from '@/lib/publicNode';
import { fetchShareContent, getFeaturedShare, getPublishedShares, getShareBadgeLabel, type ShareEntry } from '@/lib/shares';
import { pickNearby, pickRising, toSkyStars } from '@/lib/sky';
import { resolveConstellations } from '@/lib/skyConstellations';
import { fetchMember } from '@/lib/space/access';
import { creatorLooks } from '@/lib/space/creatorLooks';
import { listPublicEvents } from '@/lib/space/events';
import { isDisplayableImage } from '@/lib/space/story';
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

export type MiniappRichBlock = {
  type: 'heading' | 'quote' | 'paragraph' | 'image';
  text?: string;
  url?: string;
  alt?: string;
};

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

function stripInlineMarkdown(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

function parseMarkdownBlocks(md: string | undefined, origin: string): MiniappRichBlock[] {
  if (!md) return [];
  const blocks: MiniappRichBlock[] = [];
  const lines = md.split('\n');
  let paragraphBuf: string[] = [];

  const flushParagraph = () => {
    if (!paragraphBuf.length) return;
    const text = stripInlineMarkdown(paragraphBuf.join(' ').replace(/\s+/g, ' '));
    if (text) blocks.push({ type: 'paragraph', text });
    paragraphBuf = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === '---') {
      flushParagraph();
      continue;
    }

    const imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.exec(line);
    if (imgMatch) {
      flushParagraph();
      const absUrl = toAbsoluteOriginUrl(imgMatch[2], origin);
      if (absUrl) {
        blocks.push({ type: 'image', url: absUrl, alt: imgMatch[1].trim() });
      }
      continue;
    }

    const hMatch = /^#{1,4}\s+(.+)$/.exec(line);
    if (hMatch) {
      flushParagraph();
      const text = stripInlineMarkdown(hMatch[1]);
      if (text) blocks.push({ type: 'heading', text });
      continue;
    }

    if (line.startsWith('>')) {
      flushParagraph();
      const text = stripInlineMarkdown(line.replace(/^>\s?/, ''));
      if (text) blocks.push({ type: 'quote', text });
      continue;
    }

    // 表格跳过，保留文字列表与正文
    if (/^\|.*\|$/.test(line)) {
      flushParagraph();
      continue;
    }

    const normalized = line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/^[-*]\s+/, '· ')
      .trim();
    if (normalized) {
      paragraphBuf.push(normalized);
    }
  }
  flushParagraph();
  return blocks;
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
    .filter(Boolean);
}

function serializeShareItem(share: ShareEntry, origin: string) {
  const mediaUrl = toAbsoluteOriginUrl(share.mediaUrl, origin);
  const posterUrl = toAbsoluteOriginUrl(share.posterUrl, origin);
  const coverImageUrl = posterUrl || (share.mediaKind !== 'video' ? mediaUrl : null);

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
    mediaUrl,
    posterUrl,
    coverImageUrl,
    webUrl: toAbsoluteOriginUrl(share.href, origin) || `${origin.replace(/\/+$/, '')}/shares/${encodeURIComponent(share.id)}`,
    hasLongArticle: Boolean(share.articleBody),
    paragraphs: markdownToParagraphs(share.articleBody),
    blocks: parseMarkdownBlocks(share.articleBody, origin),
  };
}

function parseListItems(content: string): Array<Record<string, string | string[]>> {
  const items: Array<Record<string, string | string[]>> = [];
  let current: Record<string, string | string[]> | null = null;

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
      if (current && Object.keys(current).length > 0) items.push(current);
      current = {};
    }
    if (!current) continue;

    if (val.startsWith('[') && val.endsWith(']')) {
      current[key] = val
        .slice(1, -1)
        .split(',')
        .map(s => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else {
      current[key] = val.replace(/^["']|["']$/g, '');
    }
  }
  if (current && Object.keys(current).length > 0) items.push(current);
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
  const [listed, creatorsRes, shareContent, events, meditationContent] = await Promise.all([
    fetchListedSafe(),
    getMiniappCreators(viewer),
    fetchShareContent().catch(() => null),
    listSquareEvents(viewer, 'soon'),
    fetchMeditationContent(),
  ]);

  const featuredShare = shareContent ? getFeaturedShare(shareContent) : null;
  const publishedShareCount = shareContent ? getPublishedShares(shareContent).length : 0;
  const safeMeditations = prepareClientContent(meditationContent, 'zh');

  // 与 src/app/page.tsx 保持一致：基于最新加入且可见的在册成员构建首页共振关系网
  const visiblePool = listed.filter(n => !n.name?.startsWith('___'));
  const centerNode = visiblePool[0] || null;
  const looks = centerNode ? await creatorLooks(visiblePool) : new Map();
  let relationGraph: {
    center: { id: string; name: string; city: string; avatarUrl: string | null; slug: string | null };
    neighbors: Array<{ id: string; name: string; city: string; avatarUrl: string | null; slug: string | null; strength: string }>;
  } | null = null;

  if (centerNode && centerNode.id && visiblePool.length > 1) {
    const rawGraph = buildRelationGraph(centerNode, visiblePool, Math.min(8, visiblePool.length - 1));
    const pub = toPublicGraph(rawGraph);
    const slugOf = (id?: string) => {
      const href = id ? looks.get(id)?.spaceHref : null;
      const m = href?.match(/^\/@([^/?#]+)/);
      return m ? m[1] : null;
    };
    relationGraph = {
      center: {
        id: pub.center.id || centerNode.id,
        name: pub.center.name || '新朋友',
        city: pub.center.city || '',
        avatarUrl: isDisplayableImage(pub.center.avatar_url) ? pub.center.avatar_url! : null,
        slug: slugOf(pub.center.id || centerNode.id),
      },
      neighbors: pub.neighbors
        .filter(n => !!n.id)
        .map(n => ({
          id: n.id!,
          name: n.name || '森林伙伴',
          city: n.city || '',
          avatarUrl: isDisplayableImage(n.avatar_url) ? n.avatar_url! : null,
          slug: slugOf(n.id),
          strength: n.strength,
        })),
    };
  }

  return {
    brand: {
      name: '附近森林',
      englishName: 'Nearby Forest',
      slogan: '看见自身的光谱，让光洒得再远一点',
      subtitle: '连接万千有温度的超级创造者——种下一棵树，让真正创造价值的人彼此看见、相遇、共创。',
      siteUrl: origin,
      displayDomain: origin.replace(/^https?:\/\//, ''),
      heroFilmUrl: `${origin}/hero-film.mp4`,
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
        isTab: true,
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
    relationGraph,
    featuredShare: featuredShare ? serializeShareItem(featuredShare, origin) : null,
    upcomingEvents: events.slice(0, 3).map(e => ({
      id: e.id,
      title: e.title,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      place: e.place,
      mode: e.mode,
      feeCents: e.feeCents,
      left: e.left,
      coverUrl: toAbsoluteOriginUrl(e.coverUrl, origin),
      hostName: e.host.name || '森林创造者',
      hostId: e.host.id,
      hostAvatarUrl: toAbsoluteOriginUrl(e.host.avatarUrl, origin),
      kind: e.kind ?? 'scheduled',
      summary: e.summary ?? '',
      anchorId: (e.href.split('#')[1] || '').trim(),
    })),
  };
}

export async function getMiniappSky(viewer: MiniappViewer) {
  const listed = await fetchListedSafe();
  if (!listed.length) {
    return {
      total: 0,
      stars: [],
      constellations: [],
      nearbyIds: [] as string[],
      nearbyMeta: { sharedTopics: [] as string[] },
      risingIds: [] as string[],
      slugMap: {} as Record<string, string>,
    };
  }

  const [visibleNodes, looks] = await Promise.all([
    applySpaceVisibilityMany(listed, viewer),
    creatorLooks(listed),
  ]);

  const ordered = [...visibleNodes].sort((a, b) =>
    String(a.created_at || '').localeCompare(String(b.created_at || '')),
  );
  const stars = toSkyStars(ordered);
  const me = stars.find(s => s.id === viewer.viewerId) || null;
  const constellations = await resolveConstellations(stars);
  const nearby = pickNearby(stars, me);
  const risingIds = pickRising(stars);

  const slugMap: Record<string, string> = {};
  for (const s of stars) {
    const href = looks.get(s.id)?.spaceHref;
    const m = href?.match(/^\/@([^/?#]+)/);
    if (m) slugMap[s.id] = m[1];
  }

  return {
    total: stars.length,
    stars,
    constellations,
    nearbyIds: nearby.ids,
    nearbyMeta: {
      sharedTopics: nearby.sharedTopics,
      complementary: nearby.complementary,
      sameCity: nearby.sameCity,
      personal: nearby.personal,
    },
    risingIds,
    slugMap,
  };
}

export async function getMiniappLaunch() {
  const origin = getSiteOrigin();
  const articlePath = path.join(process.cwd(), 'docs', 'launch-announcement.md');
  try {
    const raw = fs.readFileSync(articlePath, 'utf8');
    const normalized = raw.replace(/\.\.\/public\/launch-screenshots\//g, '/launch-screenshots/');
    const { data, content } = matter(normalized);
    return {
      title: typeof data.title === 'string' ? data.title : '附近森林 · 秋天这一版',
      description: typeof data.description === 'string' ? data.description : '',
      date: typeof data.date === 'string' ? data.date : '',
      audience: typeof data.audience === 'string' ? data.audience : '',
      blocks: parseMarkdownBlocks(content, origin),
      webUrl: `${origin}/launch`,
    };
  } catch {
    return {
      title: '附近森林 · 每一位创造者，都有了自己的网站',
      description: '六条小径：林间探索、向内对话、社区广场、创造者平台、附近星空、生态社区。',
      date: '2026-10-08',
      audience: '用户 / 创造者 / 主理人',
      blocks: [
        { type: 'heading' as const, text: '每一位创造者，都有了一个属于自己的网站' },
        {
          type: 'paragraph' as const,
          text: '网站分成三章——我这个人、走过的路、一起做点什么。你可以在官网打开电脑端编辑器，AI 先替你起好初稿，再调成自己的样子。',
        },
      ],
      webUrl: `${origin}/launch`,
    };
  }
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
      edits: rec.edits?.channels?.length ? { channels: rec.edits.channels } : undefined,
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
  const voicesMd = getContent('voices');
  const howItWorksMd = getContent('how-it-works');
  const offlineMd = getContent('offline');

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
        kind: e.kind ?? 'scheduled',
        summary: e.summary ?? '',
        anchorId: (e.href.split('#')[1] || '').trim(),
        host: {
          id: e.host.id,
          name: e.host.name || '森林创造者',
          avatarUrl: toAbsoluteOriginUrl(e.host.avatarUrl, origin),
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
      philosophyTitle: '每一棵树，都以自己的方式生长',
      philosophyDescription: String(philosophyMd.frontmatter.description || ''),
      philosophyItems: parseListItems(philosophyMd.content).map(it => ({
        title: String(it.title || ''),
        description: String(it.description || ''),
      })),
      voicesTitle: String(voicesMd.frontmatter.title || '在这片森林里，连接正在发生'),
      voicesDescription: String(voicesMd.frontmatter.description || ''),
      voicesItems: parseListItems(voicesMd.content).map(it => ({
        label: String(it.label || ''),
        text: String(it.text || ''),
        names: String(it.names || ''),
        tag: String(it.tag || ''),
      })),
      howItWorksTitle: String(howItWorksMd.frontmatter.title || '从一棵树，到一片森林'),
      howItWorksSteps: parseListItems(howItWorksMd.content).map(it => ({
        step: String(it.step || ''),
        title: String(it.title || ''),
        description: String(it.description || ''),
        tags: Array.isArray(it.tags) ? it.tags : [],
      })),
      offlineTitle: String(offlineMd.frontmatter.title || '让爱落到现实中'),
      offlineDescription: String(offlineMd.frontmatter.description || ''),
      offlineItems: parseListItems(offlineMd.content).map(it => ({
        title: String(it.title || ''),
        description: String(it.description || ''),
      })),
      netTitle: '让光继续传递',
      netLead: '附近森林不是一个人能做成的事。\n它是很多人一起在做的一件事。',
      netParagraphs: [
        '我能做的其实很少：把自己经历过的、学到的东西分享出来。如果刚好对谁有一点用，那就是最好的事了。',
        '慢慢地，让更多人找到彼此。也让这片森林，一点一点地长出来。',
      ],
      netQuote: '在一个容易让人各自待着的世界里，重新把一些人连在一起。',
      community: {
        title: '附近森林生态社区生长社群',
        paragraphs: [
          '附近森林生态社区生长社群，是给注册和使用附近森林、愿意陪伴社区最新作品一起成长的超级创造者们，一个相聚、走近彼此的附近社群。',
          '我们希望这里既是大家走近附近、交流联结的地方，也是可以自在共享想法的地方。',
          '也期待听到大家使用 phil-coach 等社区作品时，任何体验上的反馈。',
        ],
        contactTitle: '从一次真实的招呼开始',
        contactDesc: '想进一步了解、加入社群，或分享使用中的感受，可以添加两位创始人的微信（点击二维码放大后长按识别）。',
        founders: [
          {
            name: '小 Z',
            role: '附近森林发起人',
            qrUrl: `${origin}/community/founder-xiaoz-wechat.png`,
          },
          {
            name: 'Wendy',
            role: '附近森林联合发起人',
            qrUrl: `${origin}/community/founder-wendy-wechat.jpg`,
          },
        ],
      },
    },
  };
}
