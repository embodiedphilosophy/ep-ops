// What Ops proposes for a person to approve, kept on the "Ads Proposals" tab of the programming calendar (so it shows who said yes, and when).
// The day-8 rules for pay-what-you-can campaigns (adsfail.js): a failing one is paused and every later slot moves a week earlier; one doing
// well runs a week longer and every later slot moves a week later. Both change the ads schedule AND the site's pay-what-you-can windows, so
// the landing pages and checkouts follow the ads. With the "pay-what-you-can plan" setting on Automatic (the default, Jake's choice of
// Dec 17 2026) the morning job applies them itself and emails an Undo; on Ask first they wait for a person's yes.
// Every Meta change goes through the one write gate (meta-ads.js `write`): a dry run unless META_ADS_LIVE=live.
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { toCampaign } from './adscalendar';
import { dayEightDue, judge, planShift, planExtend, reverseSteps, shiftMoment, EXTRA_DAYS } from './adsfail';
import { copyAd, getInsights, listCampaignAdSets, getCampaignNow, listCampaignAdSetTimes, setCampaignStop, setAdSetSchedule, hasToken, isLive } from './meta-ads.js';
import { lookNow, actOnCampaign } from './adsmanual.js';
import { setRunning } from './adssend.js';
import { peekRows } from './adsstore.js';
import { readPass } from './adspass';
import { refreshSite } from './refresh';
import { sendEmail, layout, button, esc } from './email';
import { nyDate } from './adssync.js';
import { readSettingValue, writeSetting } from './alerts.js';

export const PROPOSALS_TAB = 'Ads Proposals', WINDOWS = 'Site PWYC Windows', SCHEDULE = 'Ads Schedule';
export const PROPOSAL_COLUMNS = ['created', 'campaign', 'campaign_row', 'kind', 'why', 'plan', 'status', 'decided_by', 'decided_at'];
const when = () => new Date().toISOString();
const missing = e => /\(400\)|: 400|Unable to parse range|not found/i.test(String(e?.message || e));
const refresh = () => { try { refreshSite(); } catch { /* outside the web app (tests): nothing cached to expire */ } };

export async function readProposals({ light = false } = {}) {
  try { return (await readPlain(PROPOSALS_TAB, { light })).rows.map(r => ({ id: r.row, ...r.values })); }
  catch (e) { if (missing(e)) return []; throw e; }
}
export const pendingProposals = async opt => (await readProposals(opt)).filter(p => ['pending', 'applying'].includes(p.status));
export async function addProposal(values, who) { await ensureTab(); const id = await addPlain(PROPOSALS_TAB, { created: when(), plan: '', decided_by: '', decided_at: '', ...values }, { who }); refresh(); return id; }
async function ensureTab() { try { await readPlain(PROPOSALS_TAB); } catch (e) { if (missing(e)) await createTab(PROPOSALS_TAB, PROPOSAL_COLUMNS); else throw e; } }

// What Meta says about one campaign for the check: its ad sets' statuses and its last 7 whole days (yesterday back), in dollars
async function look(metaId, today) {
  const sets = await listCampaignAdSets(metaId);
  if (!sets.ok) throw new Error(sets.error || 'ad sets');
  const since = new Date(Date.parse(today + 'T00:00:00Z') - 7 * 864e5).toISOString().slice(0, 10), until = new Date(Date.parse(today + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  const ins = await getInsights({ level: 'campaign', since, until, campaignId: String(metaId) });
  if (!ins.ok) throw new Error(ins.error || 'insights');
  const spend = ins.rows.reduce((a, r) => a + r.spend_cents, 0) / 100, value = ins.rows.reduce((a, r) => a + r.revenue_cents, 0) / 100, purchases = ins.rows.reduce((a, r) => a + (Number(r.purchases) || 0), 0);
  return { adsets: (sets.data || []).map(a => ({ status: a.effective_status || a.status })), insights: { spend, value, purchases } };
}

// The 8th-morning check for every running pay-what-you-can campaign that hasn't had one. A pass is recorded too (status "passed") so it isn't
// judged again tomorrow. A failing one becomes a pending "fail-early" proposal, one doing well a pending "run-longer" one.
// → [{ c, failed, won, why, spend, ret, proposalId? }]   preview: judge and say, record nothing.
export const DAY8_KINDS = ['fail-early', 'run-longer'];
export async function runDayEight({ rows, today, who = 'Ads morning check', preview = false, lookAt = look }) {
  const due = rows.map(r => toCampaign(r.values, r.row)).filter(c => c.metaId && dayEightDue(c, today));
  if (!due.length || !hasToken()) return [];
  const have = await readProposals();
  const out = [];
  for (const c of due) {
    if (have.some(p => String(p.campaign_row) === String(c.row) && DAY8_KINDS.includes(p.kind))) continue;   // judged once, ever
    let seen;
    try { seen = await lookAt(c.metaId, today); } catch { continue; }   // Meta didn't answer: try again tomorrow
    const j = judge(seen), item = { c, ...j };
    if (!preview) {
      await ensureTab();
      item.proposalId = await addPlain(PROPOSALS_TAB, { created: when(), campaign: c.campaign, campaign_row: String(c.row), kind: j.won ? 'run-longer' : 'fail-early', why: j.why, plan: '', status: j.failed || j.won ? 'pending' : 'passed' }, { who });
    }
    out.push(item);
  }
  if (out.length && !preview) refresh();
  return out;
}

// The setting: Automatic (the morning job applies a day-8 change itself and emails an Undo) or Ask first (it waits for a yes).
// Unset means Automatic. If the setting can't be read (no database), Ask first: nothing changes without a person.
const PLAN_KEY = 'pwyc_plan';
export async function readPwycPlan() {
  try { const v = await readSettingValue(PLAN_KEY, null); return { auto: v ? v.auto !== false : true, by: v?.by || '', at: v?.at || '', read: true }; }
  catch { return { auto: false, by: '', at: '', read: false }; }
}
export async function setPwycPlan({ auto, who, log = async () => {} }) {
  const was = await readPwycPlan();
  await writeSetting(PLAN_KEY, { auto: auto === true, by: who, at: new Date().toISOString() }, who);
  await log(who, 'Ads settings', 'Pay-what-you-can plan', 'auto', was.auto ? 'Automatic' : 'Ask first', auto ? 'Automatic' : 'Ask first').catch(() => {});
  return readPwycPlan();
}
export const AUTO_WHO = 'Ops (automatic)';
// Changes Ops made by itself that can still be undone: approved by Ops, in the last 14 days
export const recentAutoChanges = async (opt, today = nyDate(new Date())) => (await readProposals(opt))
  .filter(p => p.status === 'approved' && p.decided_by === AUTO_WHO && DAY8_KINDS.includes(p.kind) && String(p.decided_at).slice(0, 10) >= new Date(Date.parse(today + 'T00:00:00Z') - 14 * 864e5).toISOString().slice(0, 10));

// Pause the failed campaign: through the same code as the Pause buttons (Ops-made from its own page, Meta-made via the hands-on Pause)
async function pauseIt(metaId, who) {
  const made = await peekRows('campaigns', { meta_campaign_id: String(metaId) }, { limit: 1 }).catch(() => []);
  if (made.length) {
    const r = await setRunning(made[0].id, false, who);
    if (!r.ok && !/Only a running/.test(r.error || '')) throw new Error(r.error);   // (not running = already paused)
    return r;
  }
  const now = await lookNow(metaId);
  if (!now.ok) throw new Error(now.error || 'Meta didn’t answer');
  if (now.status === 'PAUSED') return { ok: true, already: true };
  const r = await actOnCampaign({ id: metaId, what: 'pause', seen: { status: now.status }, who });
  if (!r.ok) throw new Error(r.error || 'Meta said no');
  return r;
}

// Move a campaign already built in Meta: its end, and every ad set's start and end, by the same days
async function moveInMeta(metaId, days) {
  const c = await getCampaignNow(metaId);
  if (!c.ok) throw new Error(c.error);
  const sets = await listCampaignAdSetTimes(metaId);
  if (!sets.ok) throw new Error(sets.error);
  if (c.stop_time) { const r = await setCampaignStop(metaId, shiftMoment(c.stop_time, days)); if (!r.ok) throw new Error(r.error); }
  for (const a of sets.data || []) {
    const r = await setAdSetSchedule(a.id, { startTime: a.start_time && shiftMoment(a.start_time, days), endTime: a.end_time && shiftMoment(a.end_time, days) });
    if (!r.ok) throw new Error(r.error);
  }
}

// Undoing a pause: the same code as the Resume buttons
async function resumeIt(metaId, who) {
  const made = await peekRows('campaigns', { meta_campaign_id: String(metaId) }, { limit: 1 }).catch(() => []);
  if (made.length) {
    const r = await setRunning(made[0].id, true, who);
    if (!r.ok && !/already running|Only a paused/i.test(r.error || '')) throw new Error(r.error);
    return r;
  }
  const now = await lookNow(metaId);
  if (!now.ok) throw new Error(now.error || 'Meta didn’t answer');
  if (now.status !== 'PAUSED') return { ok: true, already: true };
  const r = await actOnCampaign({ id: metaId, what: 'resume', seen: { status: now.status }, who });
  if (!r.ok) throw new Error(r.error || 'Meta said no');
  return r;
}
// A running campaign runs longer (or shorter, to undo): only its end and every ad set's end move. Its start stays, so it keeps running.
async function extendInMeta(metaId, days) {
  const c = await getCampaignNow(metaId);
  if (!c.ok) throw new Error(c.error);
  const sets = await listCampaignAdSetTimes(metaId);
  if (!sets.ok) throw new Error(sets.error);
  if (c.stop_time) { const r = await setCampaignStop(metaId, shiftMoment(c.stop_time, days)); if (!r.ok) throw new Error(r.error); }
  for (const a of sets.data || []) {
    if (!a.end_time) continue;
    const r = await setAdSetSchedule(a.id, { endTime: shiftMoment(a.end_time, days) });
    if (!r.ok) throw new Error(r.error);
  }
}

// Approving a Pass pause: pause the campaign in Meta (the same Pause as the buttons) and mark it stopped on the schedule
async function approvePassPause(p, who, pause) {
  const row = (await readPlain(SCHEDULE)).rows.find(r => r.row === Number(p.campaign_row));
  const c = row && toCampaign(row.values, row.row);
  if (!c) throw new Error('That campaign isn’t on the ads schedule any more.');
  if (c.metaId) await pause(c.metaId, who);
  if (c.status !== 'stopped') await updatePlain(SCHEDULE, c.row, { status: 'stopped' }, { before: { status: row.values.status }, who });
  await updatePlain(PROPOSALS_TAB, p.id, { status: 'approved', decided_by: who, decided_at: when() }, { who });
  refresh();
  return { status: 'approved', paused: c.campaign, kind: 'pass-cost', dry: !isLive() };
}
// Approving the weekly Monday ad: a PAUSED copy of the template ad goes into the Meditation Pass ad set, named for the week. It is never switched on here;
// its words are on the proposal for whoever opens it in Meta.
async function approveMondayAd(p, who, copy) {
  const ad = JSON.parse(p.plan || '{}'), s = await readPass();
  if (!s.template_ad || !s.adset) throw new Error('Set the template ad and the Meditation Pass ad set in Ad Campaigns › Rules & automation › Meditation Pass first, then approve again.');
  const r = await copy(s.template_ad, s.adset, ad.name);
  if (!r.ok) throw new Error(`Meta said no (${r.error}). Nothing was changed.`);
  await updatePlain(PROPOSALS_TAB, p.id, { status: 'approved', decided_by: who, decided_at: when(), plan: JSON.stringify({ ...ad, metaAdId: r.dryRun ? '' : r.id || '' }) }, { who });
  refresh();
  return { status: 'approved', ad: ad.name, kind: 'monday-ad', dry: !!r.dryRun };
}

// A sheet row moves from → to, only if it still holds the "from" values, so a retry never moves twice and someone else's edit stops it
async function step(tab, row, from, to, who, extra = {}) {
  const cur = (await readPlain(tab)).rows.find(r => r.row === row)?.values || {};
  const now = Object.fromEntries(Object.keys(to).map(k => [k, String(cur[k] || '').trim()]));
  if (Object.keys(to).every(k => now[k] === String(to[k] || ''))) return;                       // already done
  if (Object.keys(from).some(k => now[k] !== String(from[k] || ''))) throw new Error(`${cur.campaign || cur.course || `Row ${row}`} was changed by someone else. Nothing more was moved; look at the schedule.`);
  await updatePlain(tab, row, { ...to, ...extra }, { before: Object.fromEntries(Object.keys(to).map(k => [k, cur[k]])), who });
}
// The plan for a day-8 proposal, worked out once and saved on the proposal (so a retry and an Undo use the same rows)
async function planFor(p, today, who) {
  if (p.status === 'applying' || p.plan) return JSON.parse(p.plan);
  const rows = (await readPlain(SCHEDULE)).rows;
  let windowRows = [];
  try { windowRows = (await readPlain(WINDOWS)).rows; } catch (e) { if (!missing(e)) throw e; }   // no windows tab yet: only the schedule moves
  const plan = p.kind === 'run-longer' ? planExtend(rows, Number(p.campaign_row), windowRows) : planShift(rows, Number(p.campaign_row), today, windowRows);
  await updatePlain(PROPOSALS_TAB, p.id, { plan: JSON.stringify(plan), status: 'applying' }, { who });
  return plan;
}

// A person's yes or no on a proposal (or Ops's own yes, who = AUTO_WHO). Approving is safe to retry: the plan is saved first and each step
// checks where it got to.
export async function decide(id, decision, { who, today, pause = pauseIt, move = moveInMeta, extend = extendInMeta, copy = copyAd } = {}) {
  const p = (await readProposals()).find(x => x.id === Number(id));
  if (!p) throw new Error('That proposal isn’t on the list any more.');
  if (!['pending', 'applying'].includes(p.status)) throw new Error(`It was already ${p.status}.`);
  if (decision === 'dismiss') {
    await updatePlain(PROPOSALS_TAB, p.id, { status: 'dismissed', decided_by: who, decided_at: when() }, { who });
    refresh();
    return { status: 'dismissed' };
  }
  if (decision !== 'approve') throw new Error('Approve or dismiss.');

  if (p.kind === 'pass-cost') return approvePassPause(p, who, pause);
  if (p.kind === 'monday-ad') return approveMondayAd(p, who, copy);
  const plan = await planFor(p, today, who);
  if (p.kind === 'run-longer') {
    // 1 Meta: the winner's end a week later; later ones already built there move a week later (dry runs unless META_ADS_LIVE=live).
    // Later ones first, so the winner never runs into the next one's start.
    for (const s2 of [...plan.shifts].reverse()) if (s2.metaId) await move(s2.metaId, EXTRA_DAYS);
    if (plan.won.metaId) await extend(plan.won.metaId, EXTRA_DAYS);
    // 2 The ads schedule and the site's windows (last slot first, for the same reason)
    for (const s2 of [...plan.shifts].reverse()) await step(SCHEDULE, s2.row, s2.from, s2.to, who);
    await step(SCHEDULE, plan.won.row, plan.won.from, plan.won.to, who);
    for (const w of [...plan.windows].reverse()) await step(WINDOWS, w.row, w.from, w.to, who);
    await updatePlain(PROPOSALS_TAB, p.id, { status: 'approved', decided_by: who, decided_at: when() }, { who });
    refresh();
    return { status: 'approved', kind: 'run-longer', longer: plan.won.campaign, ends: plan.won.to.ends, moved: plan.shifts.length, windows: plan.windows.length, dry: !isLive() };
  }
  // fail-early. 1 Meta: pause the failed one, move the later ones that are already built there
  if (plan.failed.metaId) await pause(plan.failed.metaId, who);
  for (const s2 of plan.shifts) if (s2.metaId) await move(s2.metaId, -EXTRA_DAYS);
  // 2 The ads schedule and the site's windows
  await step(SCHEDULE, plan.failed.row, { ends: plan.failed.from.ends }, { ends: plan.failed.to.ends }, who, { status: 'stopped' });
  for (const s2 of plan.shifts) await step(SCHEDULE, s2.row, s2.from, s2.to, who);
  for (const w of plan.windows) await step(WINDOWS, w.row, w.from, w.to, who);
  await updatePlain(PROPOSALS_TAB, p.id, { status: 'approved', decided_by: who, decided_at: when() }, { who });
  refresh();
  return { status: 'approved', kind: 'fail-early', paused: plan.failed.campaign, moved: plan.shifts.length, windows: plan.windows.length, dry: !isLive() };
}

// Undo a day-8 change (Ops's own or a person's): everything back the other way, in Meta, on the schedule and on the site's windows.
// Stopped by anyone's later edit to one of the rows (nothing is overwritten), and not possible once a moved course has started
// (it is running on the schedule, or its new first day has passed).
export async function undo(id, { who, today, resume = resumeIt, move = moveInMeta, extend = extendInMeta } = {}) {
  const p = (await readProposals()).find(x => x.id === Number(id));
  if (!p) throw new Error('That change isn’t on the list any more.');
  if (!DAY8_KINDS.includes(p.kind) || !['approved', 'undoing'].includes(p.status) || !p.plan) throw new Error(p.status === 'undone' ? 'It was already undone.' : 'Only a day-8 change that was made can be undone.');
  const plan = JSON.parse(p.plan);
  const cur = (await readPlain(SCHEDULE)).rows, started = plan.shifts.find(s2 => /^(running|stopped|ended)$/i.test(String(cur.find(r => r.row === s2.row)?.values.status || '').trim()) || (s2.to.starts && s2.to.starts < today));
  if (started) throw new Error(`${started.campaign} has already started on its new dates, so this can’t be undone here. Change the schedule by hand.`);
  if (p.status === 'approved') await updatePlain(PROPOSALS_TAB, p.id, { status: 'undoing' }, { who });
  if (p.kind === 'run-longer') {
    if (plan.won.metaId) await extend(plan.won.metaId, -EXTRA_DAYS);
    for (const s2 of plan.shifts) if (s2.metaId) await move(s2.metaId, -EXTRA_DAYS);
    await step(SCHEDULE, plan.won.row, plan.won.to, plan.won.from, who);
    for (const s2 of reverseSteps(plan.shifts)) await step(SCHEDULE, s2.row, s2.from, s2.to, who);
  } else {
    for (const s2 of [...plan.shifts].reverse()) if (s2.metaId) await move(s2.metaId, EXTRA_DAYS);
    if (plan.failed.metaId) await resume(plan.failed.metaId, who);
    for (const s2 of reverseSteps([...plan.shifts].reverse())) await step(SCHEDULE, s2.row, s2.from, s2.to, who);
    await step(SCHEDULE, plan.failed.row, { ends: plan.failed.to.ends }, { ends: plan.failed.from.ends }, who, { status: 'running' });
  }
  for (const w of reverseSteps(p.kind === 'run-longer' ? plan.windows : [...plan.windows].reverse())) await step(WINDOWS, w.row, w.from, w.to, who);
  await updatePlain(PROPOSALS_TAB, p.id, { status: 'undone', decided_by: `${p.decided_by}; undone by ${who}`, decided_at: when() }, { who });
  refresh();
  return { status: 'undone', kind: p.kind, campaign: p.campaign, moved: plan.shifts.length, dry: !isLive() };
}

// The morning job's part: read the schedule, run the day-8 check, and on Automatic apply what it found. → { today, auto, results }
// (never throws: a sheet that can't be read just means no check today; a change that fails stays pending for a person, with the reason)
export async function morningDayEight({ now = new Date(), preview = false, lookAt, auto, deps = {} } = {}) {
  const today = nyDate(now), { rows } = await readPlain(SCHEDULE).catch(() => ({ rows: [] }));
  const on = auto ?? (await readPwycPlan()).auto;
  const results = await runDayEight({ rows, today, preview, lookAt });
  if (on && !preview) for (const r of results.filter(x => x.proposalId && (x.failed || x.won))) {
    try { r.applied = await decide(r.proposalId, 'approve', { who: AUTO_WHO, today, ...deps }); }
    catch (e) { r.applyError = String(e.message || e).slice(0, 200); }
  }
  return { today, auto: on, results };
}
// One email to the Ads people when a campaign fails or does well on its check (a plain pass is recorded quietly; no email)
export function dayEightEmail(run, base) {
  const hits = run.results.filter(r => (r.failed || r.won) && r.proposalId);
  if (!hits.length) return null;
  const said = r => {
    const what = r.failed ? 'Pausing it moves every later pay-what-you-can course a week earlier.' : 'Running it a week longer moves every later pay-what-you-can course a week later.';
    if (r.applied) return r.failed ? `Done: it’s paused and ${r.applied.moved} later ${r.applied.moved === 1 ? 'course moves' : 'courses move'} a week earlier (the ads, the schedule and the course pages’ dates).`
      : `Done: it now runs to ${r.applied.ends} and ${r.applied.moved} later ${r.applied.moved === 1 ? 'course moves' : 'courses move'} a week later (the ads, the schedule and the course pages’ dates).`;
    if (r.applyError) return `${what} Ops tried and couldn’t (${r.applyError}), so nothing more was changed. It is waiting for a yes.`;
    return `${what} Nothing happens until you say yes.`;
  };
  const anyDone = hits.some(r => r.applied), dry = hits.some(r => r.applied?.dry);
  const html = layout(anyDone ? 'Ads: the pay-what-you-can plan changed' : 'Ads: a pay-what-you-can course needs a decision',
    hits.map(r => `<p><b>${esc(r.c.campaign)} ${r.failed ? 'didn’t pass its day-8 check' : 'is doing well'}.</b><br>${esc(r.why)}<br>${esc(said(r))}</p>`).join('')
    + (dry ? '<p>Live changes are off, so Meta itself wasn’t changed; the schedule and the course pages were.</p>' : '')
    + button(`${base}/ops/campaigns`, anyDone ? 'See it, or Undo' : 'Decide'));
  const names = hits.length === 1 ? hits[0].c.campaign : `${hits.length} courses`;
  return { subject: `Ads ${run.today}: ${names} ${anyDone ? (hits.length === 1 ? (hits[0].failed ? 'paused, the rest move up' : 'runs a week longer') : 'changed the plan') : 'needs a decision'}`, html };
}
export async function sendDayEightEmail(run, { to, base }) {
  const m = dayEightEmail(run, base);
  if (!m || !to?.length) return false;
  for (const email of to) await sendEmail({ to: email, subject: m.subject, html: m.html });
  return true;
}
