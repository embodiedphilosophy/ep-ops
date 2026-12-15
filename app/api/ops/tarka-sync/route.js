import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { currentUser } from '@/lib/ops/auth';
import { canTarka } from '@/lib/ops/nav';
import { syncLive } from '@/lib/ops/tarkasync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// The daily Substack check (vercel.json): drafts that have gone live move to Republished. Read only on Substack.
// By hand: ?key=CRON_SECRET, or POST from In Substack › Check Substack now (the Tarka team).
export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  try { const r = await syncLive(); console.log('tarka sync', JSON.stringify({ checked: r.checked, moved: r.moved })); return NextResponse.json(r); }
  catch (e) { console.error('tarka sync failed', e.message); return NextResponse.json({ error: e.message }, { status: 500 }); }
}
export async function POST() {
  const user = await currentUser();
  if (!canTarka(user)) return NextResponse.json({ error: 'Tarka is for directors and the Tarka team.' }, { status: 403 });
  try { return NextResponse.json(await syncLive()); }
  catch (e) { return NextResponse.json({ error: `Couldn’t read Tarka’s posts on Substack: ${e.message}` }, { status: 502 }); }
}
