import { NextResponse } from 'next/server';
import { runMorningRules } from '@/lib/ops/adsrules';
import { runResultsSync } from '@/lib/ops/adssync';
import { buildDigest, adsRecipients } from '@/lib/ops/adsdigest';
import { loadTeam } from '@/lib/calendar';
import { sendEmail } from '@/lib/ops/email';
import { jobsHere, SKIPPED } from '@/lib/crongate';
import { runHeartbeat } from '@/lib/ops/adswatch';
import { routineAlerts, routineHtml } from '@/lib/ops/alerts';
import { layout } from '@/lib/ops/email';
import { runOutage } from '@/lib/ops/adsoutage';
import { dbProbe } from '@/lib/ops/adsdb';
import { announce, evaluateTrackRecord } from '@/lib/ops/adsautonomy';
import { forecastFor } from '@/lib/ops/forecast';
import { loadOpportunities } from '@/lib/ops/forecastopps';
import { adsViewOf, floorAlert } from '@/lib/ops/floormath';
import { nyDate } from '@/lib/ops/adssync';
import { runAutoStart, sendStartEmail } from '@/lib/ops/adsautostart';
import { morningDayEight, sendDayEightEmail } from '@/lib/ops/adsproposals';
import { morningDrafts, sendDraftEmail } from '@/lib/ops/adsdrafts';
import { morningPass, sendPassEmail } from '@/lib/ops/adspassrun';

// Every morning (vercel.json cron): the automatic rules, then the daily ad digest. Judges each running campaign whose rules a person switched on, ad set by ad set, on
// the last 72 hours; records every decision; and changes Meta ONLY when all three locks are open (jobs live here, META_ADS_LIVE=live, and Make's Ad Agent OFF).
// With any lock closed it makes and records the same decisions as a dry run and changes nothing. See lib/ops/adsrules.js.
//   ?dry=1 (or ?preview=1)   decides and says what it would do and what the digest would say; records nothing, sends nothing, changes nothing.
//                            Works while the jobs are paused. &now=2026-12-01T13:00:00Z pretends it is that moment (preview only). &html=1 shows the email as a page.
// When the database can't be used it does not fail: it answers `db: false` with the plain reason and, from the real cron (or ?outage=send) only, emails the directors once
// that day (lib/ops/adsoutage.js: no saved settings, no phone numbers). The hourly watch does the same a few times a day.
// By hand: /api/ops/ads-rules?key=CRON_SECRET
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function floorNote({ now, preview, team, base }) {
  try {
    const today = nyDate(now), f = await forecastFor(today.slice(0, 7), { today });
    const view = f.ok ? adsViewOf(f.floor) : null;
    if (!view) return null;
    const widen = view.status === 'behind' ? (await loadOpportunities(now).catch(() => [])).slice(0, 3) : [];
    const a = floorAlert(view, widen, today), sent = a ? await announce([a], { now, preview, team, base }) : [];
    return { view, widen, alerted: sent.length > 0 };
  } catch (e) { console.error('ads-rules floor', String(e.message || e).slice(0, 120)); return null; }
}

export async function GET(req) {
  const url = new URL(req.url), secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.get('authorization') !== `Bearer ${secret}` && url.searchParams.get('key') !== secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const preview = url.searchParams.get('dry') === '1' || url.searchParams.get('preview') === '1';
  if (!preview && !jobsHere()) return NextResponse.json(SKIPPED);
  const asked = preview && url.searchParams.get('now') ? new Date(url.searchParams.get('now')) : null, now = asked && !isNaN(asked) ? asked : new Date();
  const base = process.env.OPS_URL || url.origin;
  try {
    const probe = await dbProbe();
    if (!probe.ok) {
      console.error('ads-rules: no database', probe.reason);
      const fromCron = req.headers.get('authorization') === `Bearer ${secret}`, team = await loadTeam({ fresh: true }).catch(() => []);
      return NextResponse.json(await runOutage({ now, reason: probe.reason, short: probe.short, team, base, preview, send: !preview && (fromCron || url.searchParams.get('outage') === 'send'), due: true }));
    }
    const sync = preview ? null : await runResultsSync({ now, adoptedMs: 40000 });   // fresh numbers first
    // Planned campaigns whose day has come: started only if every check passes (lib/ops/adsautostart.js); otherwise held, with the reasons in an email
    const start = await runAutoStart({ now, preview }).catch(e => (console.error('ads-rules autostart', String(e.message || e).slice(0, 120)), null));
    // Pay-what-you-can campaigns on their 8th morning: judged; one failing or doing well changes the plan by itself on Automatic (with an Undo), or waits for a person's yes on Ask first (lib/ops/adsproposals.js)
    const dayEight = await morningDayEight({ now, preview }).catch(e => (console.error('ads-rules day-8', String(e.message || e).slice(0, 120)), null));
    // Wisdom School lectures coming up: a paused draft campaign and a retargeting draft from the templates (lib/ops/adsdrafts.js); off until a person switches it on
    const drafts = await morningDrafts({ now, preview }).catch(e => (console.error('ads-rules drafts', String(e.message || e).slice(0, 120)), null));
    // The Meditation Pass: judged on cost per drop-in or trial (a proposal to pause when over), and the weekly Monday ad drafted for approval (lib/ops/adspassrun.js). Changes nothing in Meta by itself.
    const pass = await morningPass({ now, preview }).catch(e => (console.error('ads-rules pass', String(e.message || e).slice(0, 120)), null));
    const run = await runMorningRules({ now, preview });
    const team = await loadTeam({ fresh: true }).catch(() => []), to = adsRecipients(team);
    if (!preview && pass) await sendPassEmail(pass, { to, base }).catch(e => console.error('ads-rules pass email', String(e.message || e).slice(0, 120)));
    if (!preview && drafts) await sendDraftEmail(drafts, { to, base }).catch(e => console.error('ads-rules drafts email', String(e.message || e).slice(0, 120)));
    if (!preview && start?.results.length) await sendStartEmail(start, { to, base }).catch(e => console.error('ads-rules autostart email', String(e.message || e).slice(0, 120)));
    if (!preview && dayEight) await sendDayEightEmail(dayEight, { to, base }).catch(e => console.error('ads-rules day-8 email', String(e.message || e).slice(0, 120)));
    // Autonomy (lib/ops/adsautonomy.js): tell people about what the steps really did or held back, and look at what happened three days after earlier decisions (the track record)
    const auto = { alerts: (await announce(run.autonomy?.alerts || [], { now, preview, team, base }).catch(e => (console.error('ads-rules autonomy alerts', String(e.message || e).slice(0, 120)), []))).length,
      track: preview ? null : await evaluateTrackRecord({ now }).catch(e => (console.error('ads-rules track record', String(e.message || e).slice(0, 120)), null)) };
    // The revenue floor (lib/ops/floormath.js): where the month stands against what the ads must bring. Information only: it changes no rule and no budget. When the month is behind, the digest and one
    // Important alert a day (quiet hours respected) say so and list the strongest Room to widen offers.
    const floor = await floorNote({ now, preview, team, base });
    const d = run.note && floor?.view?.status !== 'behind' ? null : await buildDigest({ run, base, now, floor });
    // The ad safety net rides along: this daily job checks the hourly watchdog is alive (alerts if it has gone quiet) and puts any routine safety notes in the digest
    const heartbeat = await runHeartbeat({ now, preview, team, base }).catch(() => ({ error: 'The safety net check could not run' }));
    const routine = await routineAlerts().catch(() => []), extra = routineHtml(routine, base);
    if (d && extra) d.html += `<div style="max-width:560px;margin:0 auto;padding:0 28px 28px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#3a342b">${extra}</div>`;
    const note = !d && extra ? { subject: 'Ads: notes from the safety net', html: layout('Ads: notes from the safety net', extra), sections: [], made: 0, would: 0 } : null, mail = d || note;
    const digest = mail && { subject: mail.subject, to, made: mail.made, would: mail.would, sections: mail.sections, sent: false, routine: routine.length };
    if (preview && url.searchParams.get('html') === '1' && mail) return new NextResponse(`<!doctype html><meta charset="utf-8"><title>${mail.subject.replace(/</g, '')}</title>${mail.html}`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (!preview && mail && to.length) {
      try { for (const email of to) await sendEmail({ to: email, subject: mail.subject, html: mail.html }); digest.sent = true; }
      catch (e) { digest.error = 'The digest could not be sent just now'; console.error('ads digest', e.message); }
    }
    return NextResponse.json({ ...run, pass: pass && { campaigns: pass.pass.map(r => ({ row: r.c.row, campaign: r.c.campaign, state: r.state, trialsMissing: r.trialsMissing })), monday: pass.monday.map(r => ({ name: r.ad.name, proposed: !!r.proposalId })) }, drafts: drafts && { on: drafts.on, made: drafts.made.map(m => ({ campaign: m.campaign, row: m.row, dry: m.dry, error: m.error })) }, dayEight: dayEight && dayEight.results.map(r => ({ row: r.c.row, campaign: r.c.campaign, failed: r.failed, why: r.why })), start: start && { on: start.on, results: start.results.map(r => ({ row: r.c.row, campaign: r.c.campaign, action: r.action, reasons: r.reasons })) }, floor: floor && { status: floor.view.status, alerted: floor.alerted }, autonomy: { held: run.held || 0, tripped: !!run.autonomy?.tripped, ...auto }, sync: sync && { campaigns: sync.campaigns, rows: sync.rows, errors: sync.errors }, digest, safety: { heartbeat } });
  } catch (e) { console.error('ads-rules', e.message); return NextResponse.json({ error: 'The morning rules could not run just now' }, { status: 500 }); }
}
