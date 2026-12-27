import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { NodeCard } from '@/lib/supabase';
import { list } from './db';
import {
  activityAnchor, effectiveDraft, inferActivityMode, isActivityConfirmedForSquare, isActivityOpen,
  isWorksConfirmedForSquare, parseActivityDeadlineMs,
} from './edits';
import { isRegistrationOpen, seatsLeft, seatsTaken, coverUrlOf } from './events';
import { eventAnchor } from './eventTime';
import { spaceMode, withDefaults } from './settings';
import { readSpaces } from './store';
import { isDisplayableImage } from './story';
import type { EventMode, SpaceSettings } from './types';
import { canSee, cardCookieName, type Viewer } from './viewer';

/**
 * 社区广场「发起吧」：各个个人空间里正在报名的定时活动，以及已确认分组、开放中的「我的活动」。
 *
 * - 只收发起人已经发布了个人空间的（报名在 TA 的空间里进行；没发布的空间访客打不开）
 * - 照发起人在「谁能看到」里给「一起做点什么」设的范围：设成「仅森林成员」的，没登录的访客在广场上也看不到
 * - 定时活动只列还能报名的（开放中、还没开始）；不给报名人的任何信息，只给人数
 * - 个人页「我的活动」仅在主理人确认或手动保存过作品分组后同步（过滤 AI 未确认草稿），留空截止日期则长期开放报名与咨询
 *
 * 读不到（比如线上还没有空间存储）就返回空：广场照样打开，只是「发起吧」先空着。
 */

export type SquareEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  place: string;
  mode: EventMode;
  feeCents: number;
  capacity: number | null;
  /** 已经占了名额的人数（确认的 + 正在付款的） */
  taken: number;
  /** 剩余名额；不限时为 null */
  left: number | null;
  coverUrl: string | null;
  createdAt: string;
  /** 点进去：发起人空间里的这场活动 */
  href: string;
  /** name 为空：资料里没写名字（页面上按语言给一个称呼） */
  host: { id: string; name: string; avatarUrl: string | null; href: string };
  /** scheduled：独立排期的定时活动；activity：来自个人页「我的活动」 */
  kind?: 'scheduled' | 'activity';
  /** 活动简介（个人页「我的活动」会带上） */
  summary?: string;
};

type Who = { viewerId: string; isMember: boolean; isAdmin: boolean };
type HostRow = Pick<NodeCard, 'id' | 'name' | 'city' | 'avatar_url' | 'status' | 'works' | 'updated_at' | 'created_at'>;

async function hostsById(ids: string[]): Promise<Map<string, HostRow>> {
  const out = new Map<string, HostRow>();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !ids.length) return out;
  const { data, error } = await createClient(url, key)
    .from('node_cards').select('id, name, city, avatar_url, status, works, updated_at, created_at').in('id', ids)
    .abortSignal(AbortSignal.timeout(8000));
  if (error) throw error;
  for (const n of (data ?? []) as HostRow[]) if (n.id) out.set(n.id, n);
  return out;
}

export async function listSquareEvents(who: Who, sort: 'new' | 'soon'): Promise<SquareEvent[]> {
  try {
    const t = Date.now();
    // 存下来的设置行可能缺字段（旧数据、只存过一部分）：和空间页一样先补上默认值，不然「谁能看到」读不到就整场漏掉
    const settingsRows = new Map((await list('settings', r => r.published)).map(r => [r.id, withDefaults(r.id, r)] as const));
    if (!settingsRows.size) return [];
    const publishedIds = [...settingsRows.keys()];
    const [events, hosts, spaceRecords, jar] = await Promise.all([
      list('events', e => settingsRows.has(e.memberId) && isRegistrationOpen(e, t)),
      hostsById(publishedIds),
      readSpaces(publishedIds).catch(() => new Map()),
      cookies(),
    ]);
    const scheduledHostIds = [...new Set(events.map(e => e.memberId))];
    const regs = scheduledHostIds.length
      ? await list('registrations', r => scheduledHostIds.includes(r.memberId))
      : [];

    const canViewOffer = (memberId: string, settings: SpaceSettings) => {
      const card = jar.get(cardCookieName(memberId))?.value || '';
      const viewer: Viewer = {
        viewerId: who.viewerId, viewerName: '',
        isOwner: who.viewerId === memberId, isAdmin: who.isAdmin, isMember: who.isMember,
        hasCard: !!card && card === settings.cardToken,
      };
      return canSee(settings.visibility.offer, viewer);
    };

    const out: SquareEvent[] = [];
    const scheduledTitlesByMember = new Map<string, Set<string>>();

    for (const e of events) {
      const host = hosts.get(e.memberId);
      const settings: SpaceSettings | undefined = settingsRows.get(e.memberId);
      if (!host || !settings || spaceMode(settings, host) !== 'full') continue;
      if (!canViewOffer(e.memberId, settings)) continue;
      const hostHref = settings.slug ? `/@${settings.slug}` : `/space/${e.memberId}`;
      const normTitle = e.title.trim().toLowerCase();
      if (normTitle) {
        let set = scheduledTitlesByMember.get(e.memberId);
        if (!set) { set = new Set(); scheduledTitlesByMember.set(e.memberId, set); }
        set.add(normTitle);
      }
      out.push({
        id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, place: e.place, mode: e.mode,
        feeCents: e.feeCents, capacity: e.capacity,
        taken: seatsTaken(regs, e.id, undefined, t),
        left: seatsLeft(e, regs, undefined, t),
        coverUrl: coverUrlOf(e),
        createdAt: e.createdAt,
        href: `${hostHref}#${eventAnchor(e.id)}`,
        host: { id: e.memberId, name: (host.name || '').trim(), avatarUrl: host.avatar_url || null, href: hostHref },
        kind: 'scheduled',
        summary: (e.desc || '').trim(),
      });
    }

    for (const memberId of publishedIds) {
      const host = hosts.get(memberId);
      const settings: SpaceSettings | undefined = settingsRows.get(memberId);
      if (!host || !settings || spaceMode(settings, host) !== 'full') continue;
      if (!canViewOffer(memberId, settings)) continue;
      const rec = spaceRecords.get(memberId);
      if (!rec) continue;
      const eff = effectiveDraft(rec.result?.draft ?? null, rec.edits);
      if (!isWorksConfirmedForSquare(eff.marks.works)) continue;
      const activityMeta = rec.edits?.activityMeta;
      const hostHref = settings.slug ? `/@${settings.slug}` : `/space/${memberId}`;
      const dupTitles = scheduledTitlesByMember.get(memberId);
      for (const w of host.works ?? []) {
        if ((eff.worksSplit[w.id] ?? 'work') !== 'activity') continue;
        if (!isActivityConfirmedForSquare(rec.edits, w.id)) continue;
        const title = (w.title || '').trim();
        if (!title) continue;
        if (dupTitles?.has(title.toLowerCase())) continue;
        const meta = activityMeta?.[w.id];
        if (!isActivityOpen(meta, t)) continue;
        const deadlineMs = parseActivityDeadlineMs(meta?.deadline);
        const endsAt = deadlineMs !== null ? new Date(deadlineMs).toISOString() : null;
        const mode = inferActivityMode(w, meta);
        const place = meta?.place?.trim() || (mode === 'online' ? '' : (host.city || '').trim());
        const coverUrl = isDisplayableImage(w.image_url) ? w.image_url! : null;
        const anchor = activityAnchor(w.id);
        out.push({
          id: `act_${memberId.slice(0, 8)}_${w.id}`,
          title,
          startsAt: '',
          endsAt,
          place,
          mode,
          feeCents: 0,
          capacity: null,
          taken: 0,
          left: null,
          coverUrl,
          createdAt: w.created_at || rec.edits?.updatedAt || host.updated_at || host.created_at || '1970-01-01T00:00:00.000Z',
          href: `${hostHref}?act=${encodeURIComponent(w.id)}#${anchor}`,
          host: { id: memberId, name: (host.name || '').trim(), avatarUrl: host.avatar_url || null, href: hostHref },
          kind: 'activity',
          summary: (w.desc || '').trim(),
        });
      }
    }

    return out.sort((a, b) => {
      if (sort === 'soon') {
        const aTime = Date.parse(a.startsAt || a.endsAt || '');
        const bTime = Date.parse(b.startsAt || b.endsAt || '');
        const aHas = Number.isFinite(aTime);
        const bHas = Number.isFinite(bTime);
        if (aHas && bHas) return aTime - bTime;
        if (aHas !== bHas) return aHas ? -1 : 1;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      const aAct = a.kind === 'activity';
      const bAct = b.kind === 'activity';
      if (aAct !== bAct) return aAct ? 1 : -1;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  } catch (err) {
    console.error('[square] events unavailable', err);
    return [];
  }
}

/** 「报名截止倒计时：48天13小时」——报名在活动开始时关闭 */
export function countdown(startsAt: string, en = false, nowMs: number = Date.now()): string {
  const ms = Date.parse(startsAt) - nowMs;
  if (!(ms > 0)) return en ? 'closed' : '已截止';
  const mins = Math.floor(ms / 60000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return en ? `${d}d ${h}h` : `${d}天${h}小时`;
  if (h > 0) return en ? `${h}h ${m}m` : `${h}小时${m}分`;
  return en ? `${Math.max(m, 1)}m` : `${Math.max(m, 1)}分钟`;
}
