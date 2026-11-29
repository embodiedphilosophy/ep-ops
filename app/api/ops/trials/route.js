import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { trialsView } from '@/lib/ops/trials';

export const dynamic = 'force-dynamic';

// Business › Finance › Free trials (lib/ops/trials.js). Directors only, like the rest of Finance. READ ONLY: it reads Stripe and writes nothing anywhere.
// GET → counts per product (no person); ?fresh=1 skips the ten-minute memory. A source that can't be read comes back as { ok: false, note } with status 200, so the card can say why.
export async function GET(req) {
  try {
    const user = await currentUser();
    if (!user?.director) return NextResponse.json({ error: 'This is for directors' }, { status: 403 });
    return NextResponse.json(await trialsView({ fresh: new URL(req.url).searchParams.get('fresh') === '1' }));
  } catch (e) { console.error('Free trials failed', e?.status || e?.name || 'error'); return NextResponse.json({ error: 'Couldn’t count the free trials just now. Try again in a moment.' }, { status: 502 }); }
}
