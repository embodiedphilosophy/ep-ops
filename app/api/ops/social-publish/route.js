import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { runScheduled, isLive } from '@/lib/ops/socialpublish';
import { setHealth } from '@/lib/ops/socialhealth';
import { refreshSite } from '@/lib/ops/refresh';

// Every 10 minutes (vercel.json cron): approved posts go out at their time (lib/ops/socialpublish.js). Replaces the
// Make scenario "EP Social: Publish approved posts". A dry run until SOCIAL_AUTOPUBLISH=live, META_PUBLISH=live and
// OPS_LIVE=1.   By hand: /api/ops/social-publish?key=CRON_SECRET  (&dry=1)
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // From the cron with the back-office jobs paused here (OPS_LIVE not 1): skipped. By hand (?key=): a dry run still works.
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  const dry = url.searchParams.get('dry') === '1' || !isLive();
  try {
    const r = await runScheduled({ dry });
    if (r.due) console.log('Scheduled posts run', JSON.stringify({ dry: r.dry, due: r.due, posted: r.posted, failed: r.failed, sample: r.results.slice(0, 3) }));
    if (!dry && r.due) refreshSite();
    await setHealth('job_social_publish', { ok: !r.failed, dry: r.dry, waiting: r.due, done: r.dry ? r.due : r.posted, failed: r.failed, left: 0 }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('Scheduled posts run failed', e.message);
    await setHealth('job_social_publish', { ok: false, error: String(e.message).slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
