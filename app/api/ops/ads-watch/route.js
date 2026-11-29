import { NextResponse } from 'next/server';
import { runWatch } from '@/lib/ops/adswatch';
import { runOutage, inOutageSlot } from '@/lib/ops/adsoutage';
import { dbProbe, dbReason, dbShort } from '@/lib/ops/adsdb';
import { loadTeam } from '@/lib/calendar';
import { jobsHere, SKIPPED } from '@/lib/crongate';

// Every hour (vercel.json cron): the ad safety net. It READS Meta across the whole ad account (never a write, never a pause), judges six checks, and tells people (email, text and
// WhatsApp, by level) when money is at risk, when an ad should be off, when tracking has broken, or when it cannot see the account at all. See lib/ops/adswatch.js and lib/ops/alerts.js.
//   ?dry=1 (or ?preview=1)   reads Meta and says what it would alert and to whom; records nothing, sends nothing, makes no table. Works while the jobs are paused.
//                            &now=2026-12-01T13:00:00Z pretends it is that moment (preview only).
// When the database can't be used (over its limit, paused, a changed password, no answer) it does not fail: it answers `db: false` with the plain reason, still reads Meta with the
// built-in thresholds, and emails the directors (lib/ops/adsoutage.js). Only the real cron (the Authorization header) or ?outage=send emails, and only at about 7, 13 and 19 o'clock
// New York time (nothing is remembered between runs without the database); a run by hand with ?key= sends nothing. In tests (ADS_TEST_DB=pglite) &now= is honoured for that clock.
// By hand: /api/ops/ads-watch?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const preview = url.searchParams.get('dry') === '1' || url.searchParams.get('preview') === '1';
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  const asked = (preview || process.env.ADS_TEST_DB === 'pglite') && url.searchParams.get('now') ? new Date(url.searchParams.get('now')) : null, now = asked && !isNaN(asked) ? asked : new Date();
  const base = process.env.OPS_URL || url.origin, fromCron = req.headers.get('authorization') === `Bearer ${secret}`, send = !preview && (fromCron || url.searchParams.get('outage') === 'send');
  // The database can't be used: say so, check what can be checked without it, and tell the directors (a few times a day at most)
  const outage = async (reason, short) => {
    const team = await loadTeam({ fresh: true }).catch(() => []);
    console.error('ads-watch: no database', reason);
    return NextResponse.json(await runOutage({ now, reason, short, team, base, preview, send, due: url.searchParams.get('outage') === 'send' || inOutageSlot(now) }));
  };
  try {
    const probe = await dbProbe();
    if (!probe.ok) return await outage(probe.reason, probe.short);
    const team = await loadTeam({ fresh: true }).catch(() => []);
    return NextResponse.json({ db: true, ...(await runWatch({ now, preview, team, base })) });
  } catch (e) {
    console.error('ads-watch', String(e.message || e).slice(0, 200));
    const again = await dbProbe();   // the database may have gone away part-way through
    if (!again.ok) return await outage(again.reason, again.short).catch(() => NextResponse.json({ db: false, reason: dbReason(e), short: dbShort(e) }, { status: 200 }));
    return NextResponse.json({ error: 'The ad safety net could not run just now' }, { status: 500 });
  }
}
