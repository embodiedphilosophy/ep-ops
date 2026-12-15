import { NextResponse } from 'next/server';
import { runFunnels } from '@/lib/ops/adsfunnels';
import { scrub } from '@/lib/ops/adscustomers';
import { jobsHere, SKIPPED } from '@/lib/crongate';

// Every day (vercel.json cron): reads Kit and Circle purchases and keeps only those of the course funnels (a pay-what-you-can course and the offer on its thank-you page) for Ads › Customer value › Course funnels.
// READ ONLY on Kit and Circle. No person is ever stored (lib/ops/adsfunnels.js). Keeps to its own 80-second budget inside the 120 below. By hand: /api/ops/ads-funnels-sync?key=CRON_SECRET (?dry=1 asks and keeps nothing).
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const preview = url.searchParams.get('dry') === '1' || url.searchParams.get('preview') === '1';
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  try { return NextResponse.json(await runFunnels({ preview })); }
  catch (e) { console.error('ads-funnels-sync', scrub(e)); return NextResponse.json({ error: `The course funnels could not be read just now (${scrub(e) || 'no reason given'})` }, { status: 500 }); }
}
