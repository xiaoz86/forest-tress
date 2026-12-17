import { NextRequest, NextResponse } from 'next/server';
import { resolveMiniappViewer } from '@/lib/miniapp/auth';
import { getMiniappSpace } from '@/lib/miniapp/data';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slugOrId: string }> },
) {
  try {
    const { slugOrId } = await context.params;
    const viewer = await resolveMiniappViewer(request);
    const result = await getMiniappSpace(slugOrId, viewer);
    if (result.status === 'not_found') {
      return NextResponse.json({ error: 'space-not-found' }, { status: 404 });
    }
    return NextResponse.json(result.space, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('[api/miniapp/space] failed', err);
    return NextResponse.json({ error: 'space-unavailable' }, { status: 500 });
  }
}
