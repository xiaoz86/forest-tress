import { NextRequest, NextResponse } from 'next/server';
import { resolveMiniappViewer } from '@/lib/miniapp/auth';
import { getMiniappSquareAndAbout } from '@/lib/miniapp/data';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const viewer = await resolveMiniappViewer(request);
    const data = await getMiniappSquareAndAbout(viewer);
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('[api/miniapp/square] failed', err);
    return NextResponse.json({ error: 'square-unavailable' }, { status: 500 });
  }
}
