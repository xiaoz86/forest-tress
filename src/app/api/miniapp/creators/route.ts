import { NextRequest, NextResponse } from 'next/server';
import { resolveMiniappViewer } from '@/lib/miniapp/auth';
import { getMiniappCreators } from '@/lib/miniapp/data';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const viewer = await resolveMiniappViewer(request);
    const q = request.nextUrl.searchParams.get('q') ?? undefined;
    const topic = request.nextUrl.searchParams.get('topic') ?? undefined;
    const data = await getMiniappCreators(viewer, { q, topic });
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('[api/miniapp/creators] failed', err);
    return NextResponse.json({ error: 'creators-unavailable' }, { status: 500 });
  }
}
