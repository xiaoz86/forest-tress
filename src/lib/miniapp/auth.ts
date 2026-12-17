import 'server-only';
import type { NextRequest } from 'next/server';
import { isAdminId } from '@/lib/admin';
import { verifyMemberSession } from '@/lib/auth';
import { canSeeContacts } from '@/lib/memberTrust';
import { getAuthenticatedMemberId } from '@/lib/session';
import { fetchMember } from '@/lib/space/access';

export type MiniappViewer = {
  viewerId: string;
  viewerName: string;
  isMember: boolean;
  isAdmin: boolean;
};

const ANON_VIEWER: MiniappViewer = {
  viewerId: '',
  viewerName: '',
  isMember: false,
  isAdmin: false,
};

/**
 * 识别当前小程序请求背后的附近森林成员身份。
 *
 * 优先读取 `Authorization: Bearer <nf_session>`（云函数转发场景），
 * 若未带请求头则回退浏览器 Cookie 会话。校验异常一律安全降级为陌生访客。
 */
export async function resolveMiniappViewer(request: NextRequest): Promise<MiniappViewer> {
  let viewerId = '';
  const authHeader = request.headers.get('authorization')?.trim() || '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (bearerMatch) {
    const verdict = verifyMemberSession(bearerMatch[1].trim());
    if (verdict.ok) viewerId = verdict.memberId;
  }

  if (!viewerId) {
    try {
      viewerId = await getAuthenticatedMemberId();
    } catch {
      viewerId = '';
    }
  }

  if (!viewerId) return ANON_VIEWER;

  let isMember = false;
  let viewerName = '';
  try {
    const me = await fetchMember(viewerId);
    isMember = canSeeContacts(me);
    viewerName = me?.name?.trim() || '';
  } catch {
    isMember = false;
  }

  return {
    viewerId,
    viewerName,
    isMember,
    isAdmin: isAdminId(viewerId),
  };
}
