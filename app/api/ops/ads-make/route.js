import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { dbProbe } from '@/lib/ops/adsdb';
import { makeComparison } from '@/lib/ops/adsmake';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Ads › Autonomy › "Make and Ops side by side": what Make's Ad Agent did (its Agent Log) against what Ops would have done. Directors and the Ads role can read; nothing here can change anything.
// GET (?fresh=1 reads the two sheet tabs again instead of the five-minute copy) → Make's mode and settings, whether the log could be read (a plain reason when not), the agreement rate, counts and the list of differences.
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return NextResponse.json({ error: 'Ads is for directors and the Ads role' }, { status: 403 });
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason });
    return NextResponse.json(await makeComparison({ fresh: new URL(req.url).searchParams.get('fresh') === '1' }));
  } catch (e) { console.error('Make comparison failed', String(e.message || e).slice(0, 200)); return NextResponse.json({ error: 'Couldn’t put Make and Ops side by side just now' }, { status: 502 }); }
}
