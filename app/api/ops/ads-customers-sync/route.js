import { NextResponse } from 'next/server';
import { runCustomers, scrub } from '@/lib/ops/adscustomers';
import { jobsHere, SKIPPED } from '@/lib/crongate';

// Every day (vercel.json cron): reads the sales into the customer ledger for Ads › Customer value, a few at a time: from the revenue sheet's Transactions tab (Stripe and PayPal) when it can be read, else from Kit and Circle. The first backfill takes several runs: each run saves every page it
// finished and the next one carries on; once a pass is complete a new one starts about once a day (which also picks up refunds). READ ONLY on the sheet, Kit and Circle. Keeps to its own time budget (80 seconds, in
// lib/ops/adscustomers.js) inside the 120 below. No person is ever stored: see the top of that file. By hand: /api/ops/ads-customers-sync?key=CRON_SECRET
//   ?dry=1 (or ?preview=1)   asks nothing (no request to the sheet, Kit or Circle), keeps nothing and makes no table: says what a run would do. Works while the jobs are paused.
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const preview = url.searchParams.get('dry') === '1' || url.searchParams.get('preview') === '1';
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  try { return NextResponse.json(await runCustomers({ preview })); }
  catch (e) { console.error('ads-customers-sync', scrub(e)); return NextResponse.json({ error: `The sales could not be read just now (${scrub(e) || 'no reason given'})` }, { status: 500 }); }
}
