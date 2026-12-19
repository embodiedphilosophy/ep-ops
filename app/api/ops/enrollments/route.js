import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isStaff } from '@/lib/ops/nav';
import { enrollmentsView } from '@/lib/ops/enrollments';

export const dynamic = 'force-dynamic';

// Programming › Enrollments (lib/ops/enrollments.js). Staff. READ ONLY: counts Kit tags and writes nothing anywhere.
// GET → the memberships and launching programs; ?fresh=1 skips the one-minute memory (at most every 15 seconds).
let lastFresh = 0;
export async function GET(req) {
  try {
    const user = await currentUser();
    if (!isStaff(user)) return NextResponse.json({ error: 'This is for the EP team' }, { status: 403 });
    let fresh = new URL(req.url).searchParams.get('fresh') === '1';
    if (fresh && Date.now() - lastFresh < 15000) fresh = false; else if (fresh) lastFresh = Date.now();
    return NextResponse.json(await enrollmentsView({ fresh }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { console.error('Enrollments failed', e?.status || e?.name || 'error'); return NextResponse.json({ error: 'Couldn’t count enrollments just now. Try again in a moment.' }, { status: 502 }); }
}
