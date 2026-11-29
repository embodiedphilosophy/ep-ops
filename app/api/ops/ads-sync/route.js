import { NextResponse } from 'next/server';
import { runResultsSync } from '@/lib/ops/adssync';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { runAutonomyBuild3 } from '@/lib/ops/adsautorun';
import { loadTeam } from '@/lib/calendar';

// Every hour (vercel.json cron): read each campaign's results from Meta and keep them, a day at a time, for the campaign page and the morning rules.
// It only READS Meta (it needs the ads access key and nothing else) and writes only to the dashboard's own database; the write gate is never involved.
//   ?dry=1     reads Meta and says what it would keep, writes nothing (works while the jobs are paused)
//   ?days=N    how far back to read (default 7, at most 60)
// Right after the sync, the same hourly run does the Autonomy Build 3 work (lib/ops/adsautorun.js): reads experiments and launched suggestions that are due, and, once a day, builds the unsent draft of a past winner
// when that step is On. It attaches here so no new cron and no extra database wake-up are needed; it never calls Meta's write gate and never launches anything. ?dry=1 only says what it would do.
// By hand: /api/ops/ads-sync?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const dry = url.searchParams.get('dry') === '1';
  if (!dry && !jobsHere()) return NextResponse.json(SKIPPED);
  const startedAt = Date.now(), test = process.env.ADS_TEST_DB === 'pglite', asked = test && url.searchParams.get('now') ? new Date(url.searchParams.get('now')) : null;   // &now= and &force=1 are honoured only by the test database
  try {
    const sync = await runResultsSync({ days: url.searchParams.get('days') || 7, dry });
    const auto = await runAutonomyBuild3({ now: asked && !isNaN(asked) ? asked : new Date(), preview: dry, force: test && url.searchParams.get('force') === '1', startedAt, loadTeam: () => loadTeam({ fresh: true }).catch(() => []), base: process.env.OPS_URL || url.origin });
    return NextResponse.json({ ...sync, autonomy: auto });
  } catch (e) { console.error('ads-sync', e.message); return NextResponse.json({ error: 'The results sync could not run just now' }, { status: 500 }); }
}
