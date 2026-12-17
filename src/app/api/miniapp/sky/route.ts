import { NextRequest, NextResponse } from 'next/server';
import { resolveMiniappViewer } from '@/lib/miniapp/auth';
import { getMiniappSky } from '@/lib/miniapp/data';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const viewer = await resolveMiniappViewer(request);
    const payload = await getMiniappSky(viewer);
    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('[api/miniapp/sky] failed', err);
    return NextResponse.json({ error: 'sky-unavailable' }, { status: 500 });
  }
}
