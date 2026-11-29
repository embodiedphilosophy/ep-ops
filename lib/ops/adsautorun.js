// Ads › Autonomy, Build 3: what the hourly results job (:10) does after it has synced the results. It attaches to that job, so no new cron and no extra database wake-up.
//
//   Auto-relaunch (step `auto_relaunch`)         once a day (a couple of hours around 8 in the morning, New York), when a finished campaign qualifies as a "Run it again" suggestion, Ops builds the
//                                                 unsent draft with the existing "Build the draft" machinery. It NEVER launches: the draft waits under "Waiting for approval" until a person reads the copy and
//                                                 the pictures and presses Launch. Off: nothing. Recommend only: notes "would have built it". On: builds it (and tells the Ads people), but not while Make's Ad Agent is on
//                                                 AUTO, not past the weekly limit (2 by default), and never while "Pause all automatic changes" is on.
//   Reading experiments and launched suggestions  (steps `experiment_reading`, `suggestion_reading`) lib/ops/adsexperiments.js `runReads`: read only.
// Nothing here calls Meta's write gate. The only Meta contact is the interest search the existing draft builder already does (a read).
import { readAutonomy, modeOf, openRun, announce } from './adsautonomy.js';
import { adsTablesExist, listRows, resultTotals } from './adsstore.js';
import { readRealState } from './adsrealsales.js';
import { readSettingGroups, dbReason } from './adsrecords.js';
import { buildQueue, isEnded } from './adsqueuemath.js';
import { runReads } from './adsexperiments.js';
import { nyDate } from './adssync.js';

export const BUILD_HOURS = [8, 9, 14];   // New York hours at which the daily look for past winners may run (the hourly job comes by every hour; a later one covers an earlier failure)
const STEP = 'auto_relaunch';
const etHour = now => Number(new Date(now).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false })) % 24;
const within = (p, ms) => Promise.race([Promise.resolve(p), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

// The "Run it again" suggestions that stand right now. Light reads only (no quiz, no customers, no model): the rule that makes a card is the same one the Suggestions page uses.
export async function relaunchCandidates({ now = new Date() } = {}) {
  if (!(await adsTablesExist())) return [];
  const today = nyDate(now), campaigns = await listRows('campaigns', {}, { limit: 2000 });
  if (!campaigns.some(c => isEnded(c, today) && c.goal === 'Purchase' && c.launch_id)) return [];
  const [adsets, rules, totals, real, groups, launches] = await Promise.all([listRows('adsets', {}, { limit: 2000 }), listRows('rules', {}, { limit: 2000 }), resultTotals({}), readRealState(), readSettingGroups(), within(import('./launches.js').then(m => m.launchRows()), 12000).catch(() => [])]);
  const life = {}; for (const t of totals) { const l = life[t.campaign_id] ||= { spend_cents: 0, revenue_cents: 0, purchases: 0 }; l.spend_cents += t.spend_cents; l.revenue_cents += t.revenue_cents; l.purchases += t.purchases; }
  const inp = { today, campaigns, adsets, rules, results: [], life, real, audiences: [], audienceResults: [], launches, findings: null, records: groups.findings, creative: null, customers: null, retention: null, quiz: null, outside: [], states: groups.states, floor: null };
  return buildQueue(inp).cards.filter(c => c.kind === 'relaunch' && c.status === 'suggested');
}

// → what was done, for the cron's answer. loadTeam: a function (the sheet is read only when there is something to say).
export async function runAutonomyBuild3({ now = new Date(), preview = false, force = false, startedAt = Date.now(), budgetMs = 65000, loadTeam = async () => [], base = 'https://ops.embodiedphilosophy.com', deps } = {}) {
  try {
    const a = await readAutonomy(), ids = [STEP, 'experiment_reading', 'suggestion_reading'], modes = Object.fromEntries(ids.map(id => [id, modeOf(a, id)]));
    if (ids.every(id => modes[id] === 'off')) return { skipped: 'all three steps are Off' };
    let run = null; const getRun = async () => (run ||= await openRun({ now, preview }));
    const out = { modes, reads: await runReads({ now, preview, getRun, groups: await readSettingGroups(), modes }), relaunch: { looked: false, would: 0, built: 0, held: 0 } };
    if (modes[STEP] !== 'off' && (force || BUILD_HOURS.includes(etHour(now)))) {
      out.relaunch.looked = true;
      let locks = null;
      for (const card of await relaunchCandidates({ now })) {
        const A = await getRun(), own = card.own_life || {}, subject = { type: 'suggestion', id: card.id, name: card.contains?.offer || card.headline, campaign_id: card.source_campaign_id };
        const basis = { metric: 'roas', value: own.adjusted ?? null, line: null, spend_cents: own.spend_cents || 0, window_days: 0, purchases: own.purchases || 0 }, why = card.lines[0]?.text || card.headline;
        if (modes[STEP] !== 'on' || preview) {
          if (!preview && A.seen(STEP, card.id, 7)) continue;
          if (!A.record({ step: STEP, kind: 'build', subject, reason: `${card.headline}. ${why}`, basis, outcome: 'would' }).dup) out.relaunch.would++;
          continue;
        }
        if (Date.now() - startedAt > budgetMs) break;   // the hourly job has used its time: the next hour tries again
        locks ||= await (await import('./adsrules.js')).lockState({ fresh: true });
        const hold = text => { if (!A.record({ step: STEP, kind: 'build', subject, reason: text, basis, outcome: 'held', held_by: 'make' }).dup) out.relaunch.held++; };
        if (!locks.makeOpen) { hold(`Ops wanted to build a draft for “${subject.name}” but did not: ${locks.makeMode === 'AUTO' ? 'Make’s Ad Agent is on AUTO' : 'Ops can’t tell whether Make’s Ad Agent is still on'}. Nothing was built.`); continue; }
        const g = A.gate(STEP);
        if (!g.allow) { if (!A.record({ step: STEP, kind: 'build', subject, reason: `${g.text} (“${subject.name}”)`, basis, outcome: 'held', held_by: g.held_by }).dup) out.relaunch.held++; continue; }
        const { buildFromSuggestion } = await import('./adsqueuebuild.js');
        let built;
        try { built = await buildFromSuggestion(card.id, 'Ops (automatic)', { auto: true }); } catch (e) { A.record({ step: STEP, kind: 'build', subject, reason: `Ops tried to build a draft for “${subject.name}” but could not (${String(e.user ? e.message : 'something went wrong').slice(0, 120)}). Nothing was sent to Meta.`, basis, outcome: 'failed' }); continue; }
        A.record({ step: STEP, kind: 'build', subject: { ...subject, draft_id: built.id }, reason: `${card.headline}. ${why} It is waiting for a person to read it and press Launch.`, basis, outcome: 'applied' });
        out.relaunch.built++; break;   // one build an hour at most: the weekly limit does the rest
      }
    }
    if (run) {
      const res = await run.close();
      out.alerts = res.alerts.length ? (await announce(res.alerts, { now, preview, team: await loadTeam(), base, deps })).length : 0;
    }
    return out;
  } catch (e) { console.error('ads autonomy build 3', String(e.message || e).slice(0, 160)); return { error: `The automatic reading and building could not run just now (${dbReason(e)})` }; }
}
