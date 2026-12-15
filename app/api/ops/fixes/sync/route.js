import { NextResponse } from 'next/server';
import { syncFeedback } from '@/lib/ops/fixsheet';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { refreshSite } from '@/lib/ops/refresh';
import { todayET } from '@/lib/events';

// Every hour (vercel.json cron): Errors & Fixes ↔ the team's feedback sheet (lib/ops/fixsheet.js). New sheet rows become fixes,
// a row ticked resolved closes its fix, and the sheet's Status / What was done / Done on columns follow Ops.
// By hand: /api/ops/fixes/sync?key=CRON_SECRET (add &dry=1 to see what it would do, writing nothing)
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const dry = url.searchParams.get('dry') === '1';
  if (!dry && !jobsHere()) return NextResponse.json(SKIPPED);
  try { const r = await syncFeedback({ today: todayET(), dry }); if (!dry) refreshSite(); return NextResponse.json(r); }
  catch (e) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
