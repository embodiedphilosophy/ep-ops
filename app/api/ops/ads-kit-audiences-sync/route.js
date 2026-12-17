import { NextResponse } from 'next/server';
import { runKitSync } from '@/lib/ops/adskitsync';
import { jobsHere, SKIPPED } from '@/lib/crongate';

// Every day (vercel.json cron): the Kit tags and segments listed on Ad Campaigns › Rules & automation › Kit audiences are sent to Meta as customer-list audiences (hashed emails; lib/ops/adskitsync.js).
// Does nothing unless a person switched the daily sync on. Until a DIRECTOR has approved the first real sync it only READS Kit and records nothing; after that Meta still changes only when
// META_ADS_LIVE=live. Only counts are returned or logged. ?dry=1 (or ?preview=1) reads Kit and says what it would do, changes nothing (works while the jobs are paused).
// By hand: /api/ops/ads-kit-audiences-sync?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const preview = url.searchParams.get('dry') === '1' || url.searchParams.get('preview') === '1';
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  try { return NextResponse.json(await runKitSync({ preview })); }
  catch (e) { console.error('ads-kit-audiences-sync', String(e.message || e).replace(/[^\s@()]+@[^\s@()]+/g, '(address)').slice(0, 120)); return NextResponse.json({ error: 'The Kit audiences could not be synced just now' }, { status: 500 }); }
}
