import { NextResponse } from 'next/server';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { tagMembers, isLive } from '@/lib/ops/meditationmondays';
import { setHealth } from '@/lib/ops/socialhealth';

// Meditation Mondays Kit tags from the Circle drop-in and Meditation Pass groups. Mondays 14:30 UTC, before the 11am ET email.
// lib/ops/meditationmondays.js. A dry run until MM_JOBS=live and OPS_LIVE=1. By hand: ?key=CRON_SECRET (&dry=1)
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // From the cron with the back-office jobs paused here (OPS_LIVE not 1): skipped. By hand (?key=): a dry run still works.
  if (!jobsHere() && !url.searchParams.get('key')) return NextResponse.json(SKIPPED);
  const dry = url.searchParams.get('dry') === '1' || !isLive();
  try {
    const r = await tagMembers({ dry });
    console.log('mm-tags run', JSON.stringify(r));   // counts and dates only: no names or emails
    const bad = (r.failed || 0) > 0 || r.needsJacob;
    await setHealth('job_mm_tags', { ok: !bad, dry: r.dry, waiting: r.waiting ?? 1, done: r.done ?? (r.dry ? 0 : 1), failed: r.failed || 0, left: 0, note: r.note || '' }).catch(() => {});
    return NextResponse.json(r);
  } catch (e) {
    console.error('mm-tags run failed', e.message);
    await setHealth('job_mm_tags', { ok: false, error: String(e.message).replace(/\S+@\S+/g, '…').slice(0, 200) }).catch(() => {});
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
