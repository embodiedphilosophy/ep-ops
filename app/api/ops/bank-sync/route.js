import { NextResponse } from 'next/server';
import { syncBank } from '@/lib/ops/bankfeed';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { refreshSite } from '@/lib/ops/refresh';

// Every hour (vercel.json cron): the bank feed (lib/ops/bankfeed.js). Reads balances and new payments from the connected bank
// through Plaid, writes the cash balance and new money out to the Revenue & Metrics sheet. ?dry=1 says what it would add, writes nothing.
// By hand: /api/ops/bank-sync?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const dry = url.searchParams.get('dry') === '1';
  if (!dry && !jobsHere()) return NextResponse.json(SKIPPED);
  try {
    const r = await syncBank({ dry });
    if (!dry && !r.skipped) refreshSite();
    return NextResponse.json({ ...r, rows: r.rows?.map(x => ({ date: x.date, category: x.category, amount: x.amount })) });
  } catch (e) { console.error('bank-sync', String(e.message).slice(0, 120)); return NextResponse.json({ error: 'The bank feed could not run just now' }, { status: 500 }); }
}
