import { NextResponse } from 'next/server';
import { getMiniappLaunch } from '@/lib/miniapp/data';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const payload = await getMiniappLaunch();
    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    console.error('[api/miniapp/launch] failed', err);
    return NextResponse.json({ error: 'launch-unavailable' }, { status: 500 });
  }
}
