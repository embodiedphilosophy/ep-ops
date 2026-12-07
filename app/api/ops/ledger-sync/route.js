import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { sync, isLive } from '@/lib/ops/ledgersync';
import { setHealth } from '@/lib/ops/socialhealth';

// Every 15 minutes (vercel.json cron): new Stripe (EP and Circle) and PayPal payments → the revenue sheet's Transactions
// tab, and refunds onto their rows (lib/ops/ledgersync.js). Replaces Make's "Stripe → EP Ledger", "Circle Stripe → EP
// Ledger" and "PayPal Daily Sync → EP Ledger". A dry run until LEDGER_SYNC=live and OPS_LIVE=1.
// By hand: /api/ops/ledger-sync?key=CRON_SECRET  (&dry=1)
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // From the cron with the back-office jobs paused here (OPS_LIVE not 1): skipped. By hand (?key=): a dry run still works.
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  const dry = url.searchParams.get('dry') === '1' || !isLive();
  try {
    const r = await sync({ dry });
    console.log('Ledger sync run', JSON.stringify(r));   // amounts and categories only: no names, emails or customer ids
    const bad = Object.values(r.sources).some(v => /couldn’t/.test(v));
    await setHealth('job_ledger_sync', { ok: !bad, dry: r.dry, waiting: r.added + r.refunds, done: r.added + r.refunds, failed: bad ? 1 : 0, left: 0, note: Object.entries(r.sources).map(([k, v]) => `${k}: ${v}`).join(' · ') }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('Ledger sync run failed', e.message);
    await setHealth('job_ledger_sync', { ok: false, error: String(e.message).slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
