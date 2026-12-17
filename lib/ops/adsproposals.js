// What Ops proposes for a person to approve, kept on the "Ads Proposals" tab of the programming calendar (so it shows who said yes, and when).
// Today: the day-8 fail-early rule for pay-what-you-can campaigns (rules in adsfail.js). Approving pauses the campaign and moves every later
// slot a week earlier, on the ads schedule AND on the site's pay-what-you-can windows, so the landing pages and checkouts follow the ads.
// Every Meta change goes through the one write gate (meta-ads.js `write`): a dry run unless META_ADS_LIVE=live.
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { toCampaign } from './adscalendar';
import { dayEightDue, judge, planShift, shiftMoment } from './adsfail';
import { copyAd, getInsights, listCampaignAdSets, getCampaignNow, listCampaignAdSetTimes, setCampaignStop, setAdSetSchedule, hasToken, isLive } from './meta-ads.js';
import { lookNow, actOnCampaign } from './adsmanual.js';
import { setRunning } from './adssend.js';
import { peekRows } from './adsstore.js';
import { readPass } from './adspass';
import { refreshSite } from './refresh';
import { sendEmail, layout, button, esc } from './email';
import { nyDate } from './adssync.js';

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
  const spend = ins.rows.reduce((a, r) => a + r.spend_cents, 0) / 100, value = ins.rows.reduce((a, r) => a + r.revenue_cents, 0) / 100;
  return { adsets: (sets.data || []).map(a => ({ status: a.effective_status || a.status })), insights: { spend, value } };
}

// The 8th-morning check for every running pay-what-you-can campaign that hasn't had one. A pass is recorded too (status "passed") so it isn't
// judged again tomorrow. Failing ones become a pending proposal. → [{ c, failed, why, spend, ret, proposalId? }]
// preview: judge and say, record nothing.
export async function runDayEight({ rows, today, who = 'Ads morning check', preview = false, lookAt = look }) {
  const due = rows.map(r => toCampaign(r.values, r.row)).filter(c => c.metaId && dayEightDue(c, today));
  if (!due.length || !hasToken()) return [];
  const have = await readProposals();
  const out = [];
  for (const c of due) {
    if (have.some(p => String(p.campaign_row) === String(c.row) && p.kind === 'fail-early')) continue;
    let seen;
    try { seen = await lookAt(c.metaId, today); } catch { continue; }   // Meta didn't answer: try again tomorrow
    const j = judge(seen), item = { c, ...j };
    if (!preview) {
      await ensureTab();
      item.proposalId = await addPlain(PROPOSALS_TAB, { created: when(), campaign: c.campaign, campaign_row: String(c.row), kind: 'fail-early', why: j.why, plan: '', status: j.failed ? 'pending' : 'passed' }, { who });
    }
    out.push(item);
  }
  if (out.length && !preview) refresh();
  return out;
}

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

// A person's yes or no on a proposal. Approving is safe to retry: the plan is saved first and each step checks where it got to.
export async function decide(id, decision, { who, today, pause = pauseIt, move = moveInMeta, copy = copyAd } = {}) {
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
  let plan;
  if (p.status === 'applying') plan = JSON.parse(p.plan);
  else {
    const rows = (await readPlain(SCHEDULE)).rows;
    let windowRows = [];
    try { windowRows = (await readPlain(WINDOWS)).rows; } catch (e) { if (!missing(e)) throw e; }   // no windows tab yet: only the schedule moves
    plan = planShift(rows, Number(p.campaign_row), today, windowRows);
    await updatePlain(PROPOSALS_TAB, p.id, { plan: JSON.stringify(plan), status: 'applying' }, { who });
  }

  // 1 Meta: pause the failed one, move the later ones that are already built there (dry runs unless META_ADS_LIVE=live)
  if (plan.failed.metaId) await pause(plan.failed.metaId, who);
  for (const s of plan.shifts) if (s.metaId) await move(s.metaId, -7);
  // 2 The ads schedule and the site's windows. A row is only written if it still holds the old dates, so a retry never shifts twice.
  const step = async (tab, row, from, to, extra = {}) => {
    const cur = (await readPlain(tab)).rows.find(r => r.row === row)?.values || {};
    const now = Object.fromEntries(Object.keys(to).map(k => [k, String(cur[k] || '').trim()]));
    if (Object.keys(to).every(k => now[k] === to[k])) return;                                  // already done
    if (Object.keys(from).some(k => now[k] !== String(from[k] || ''))) throw new Error(`${cur.campaign || cur.course || `Row ${row}`} was changed by someone else. Nothing more was moved; dismiss this proposal and look at the schedule.`);
    await updatePlain(tab, row, { ...to, ...extra }, { before: Object.fromEntries(Object.keys(to).map(k => [k, cur[k]])), who });
  };
  await step(SCHEDULE, plan.failed.row, { ends: plan.failed.from.ends }, { ends: plan.failed.to.ends }, { status: 'stopped' });
  for (const s of plan.shifts) await step(SCHEDULE, s.row, s.from, s.to);
  for (const w of plan.windows) await step(WINDOWS, w.row, w.from, w.to);
  await updatePlain(PROPOSALS_TAB, p.id, { status: 'approved', decided_by: who, decided_at: when() }, { who });
  refresh();
  return { status: 'approved', paused: plan.failed.campaign, moved: plan.shifts.length, windows: plan.windows.length, dry: !isLive() };
}

// The morning job's part: read the schedule, run the day-8 check. → { today, results } (never throws: a sheet that can't be read just means no check today)
export async function morningDayEight({ now = new Date(), preview = false, lookAt } = {}) {
  const today = nyDate(now), { rows } = await readPlain(SCHEDULE).catch(() => ({ rows: [] }));
  return { today, results: await runDayEight({ rows, today, preview, lookAt }) };
}
// One email to the Ads people when a campaign fails its check (a pass is recorded quietly; no email)
export async function sendDayEightEmail(run, { to, base }) {
  const failed = run.results.filter(r => r.failed && r.proposalId);
  if (!failed.length || !to?.length) return false;
  const html = layout('Ads: a campaign didn’t pass its day-8 check',
    failed.map(r => `<p><b>${esc(r.c.campaign)}</b><br>${esc(r.why)}<br>Pausing it moves every later pay-what-you-can course a week earlier. Nothing happens until you say yes.</p>`).join('')
    + button(`${base}/ops/campaigns?view=calendar`, 'Decide on the calendar'));
  for (const email of to) await sendEmail({ to: email, subject: `Ads ${run.today}: ${failed.length === 1 ? failed[0].c.campaign : `${failed.length} campaigns`} didn’t pass the day-8 check`, html });
  return true;
}
