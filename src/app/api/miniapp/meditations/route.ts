import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import {
  canAccessTrack,
  fetchMeditationContent,
  fetchPaidPrograms,
  prepareClientContent,
  resolveAudioPath,
} from '@/lib/meditations';
import { resolveMiniappViewer } from '@/lib/miniapp/auth';
import { getSiteOrigin } from '@/lib/notify';

export const runtime = 'nodejs';

const BUCKET = 'meditations';
const SIGN_TTL_SECONDS = 60 * 60;

export async function GET(request: NextRequest) {
  try {
    const viewer = await resolveMiniappViewer(request);
    const content = await fetchMeditationContent();
    const paid = viewer.viewerId ? await fetchPaidPrograms(viewer.viewerId) : new Set<string>();
    const trackId = request.nextUrl.searchParams.get('track')?.trim();
    const siteUrl = getSiteOrigin();

    if (trackId) {
      const track = content.tracks.find(t => t.id === trackId);
      if (!track) {
        return NextResponse.json({ error: 'track-not-found' }, { status: 404 });
      }
      // 资格校验必须在检查 audioPath 之前：防止未购买用户探测后续曲目是否已有音频
      if (!viewer.isAdmin && !canAccessTrack(content, track, paid)) {
        return NextResponse.json(
          { error: 'locked', webUrl: `${siteUrl}/meditations` },
          { status: 403 },
        );
      }
      const path = resolveAudioPath(track);
      if (!path) {
        return NextResponse.json({ error: 'no-audio' }, { status: 404 });
      }
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!supabaseUrl || !serviceKey) {
        return NextResponse.json({ error: 'supabase-not-configured' }, { status: 503 });
      }
      const sb = createClient(supabaseUrl, serviceKey);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, SIGN_TTL_SECONDS);
      if (error || !data?.signedUrl) {
        console.error('[api/miniapp/meditations] sign failed', path, error?.message);
        return NextResponse.json({ error: 'sign-failed' }, { status: 502 });
      }
      return NextResponse.json(
        {
          ok: true,
          trackId: track.id,
          title: track.title,
          signedUrl: data.signedUrl,
          expiresIn: SIGN_TTL_SECONDS,
        },
        { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
      );
    }

    const safe = prepareClientContent(content, 'zh');
    const lockMap = new Map(
      content.tracks.map(t => [t.id, !viewer.isAdmin && !canAccessTrack(content, t, paid)]),
    );

    return NextResponse.json(
      {
        siteUrl: `${siteUrl}/meditations`,
        eyebrow: safe.eyebrow,
        title: safe.title,
        description: safe.description,
        note: safe.note,
        categories: safe.categories,
        tracks: safe.tracks.map(t => ({
          ...t,
          locked: lockMap.get(t.id) ?? false,
        })),
      },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
    );
  } catch (err) {
    console.error('[api/miniapp/meditations] failed', err);
    return NextResponse.json({ error: 'meditations-unavailable' }, { status: 500 });
  }
}
