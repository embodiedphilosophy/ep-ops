import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { run, isLive } from '@/lib/ops/ledgerkit';
import { setHealth } from '@/lib/ops/socialhealth';

// Every 15 minutes (vercel.json cron): new sales in the revenue sheet → Source/Campaign on the row, and the buyer's
// customer profile in Kit. Replaces the Make scenario "Ledger → Kit: purchase source + customer profile".
// A dry run (changes nothing) until LEDGER_KIT=live and OPS_LIVE=1. See lib/ops/ledgerkit.js.
// By hand: /api/ops/ledger-kit?key=CRON_SECRET  (&dry=1 shows what it would do)
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // From the cron with the back-office jobs paused here (OPS_LIVE not 1): skipped. By hand (?key=): a dry run still works.
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  const dry = url.searchParams.get('dry') === '1' || !isLive();
  try {
    const r = await run({ dry });
    // One line per run in the Vercel logs, so the dry run can be checked there before it's switched on
    console.log('Ledger → Kit run', JSON.stringify({ dry: r.dry, waiting: r.waiting, done: r.done, failed: r.failed, left: r.left, sample: r.results.slice(0, 3) }));
    // What Settings › Connections and jobs shows as the last run (counts only, never an email)
    await setHealth('job_ledger_kit', { ok: !r.failed, dry: r.dry, waiting: r.waiting, done: r.done, failed: r.failed, left: r.left }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('Ledger → Kit run failed', e.message);
    await setHealth('job_ledger_kit', { ok: false, error: String(e.message).slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
