// Ads › Autonomy (Build 1), in node (`source scripts/ops-test/env.sh`, `bash scripts/ops-test/run.sh` first). The libraries run in this process against an in-process Postgres (PGlite),
// the Meta mock (:4556, the same week of results every time: five ad sets with return 2.4 / 1.8 / 1.2 / 0.8 / 0.4) and the mock Revenue & Metrics sheet (:4555, Make's Ad Agent Mode).
// Email goes to a recorder. Nothing real is contacted.
//   defaults : every step starts as Recommend only, scope ops_made, kill switch off, limits as documented
//   gates    : Recommend only (the default) = recorded as would-have, ZERO writes at Meta; Off = not recorded; On + locks open = acts; kill switch = Recommend only
//   limits   : daily pause limit, daily raise limit (a share of today's total budget), hourly limit; held decisions; the once-a-day alert; the hourly breach trips the kill switch (URGENT)
//   alerts   : every real change is an Important alert, the trip is URGENT; no phone number or key anywhere
//   track    : the three-days-later labels against an independent oracle (good / bad / too early; held up / faded), "not enough decisions yet" below 10
//   db down  : nothing automatic happens and nothing is changed
import crypto from 'node:crypto';
process.removeAllListeners('warning');

const META = 'http://localhost:4556', SHEETS = 'http://localhost:4555';
if (process.env.META_ADS_BASE !== META || process.env.ADS_TEST_DB !== 'pglite') { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
const out = [];
for (const m of ['log', 'warn', 'error', 'info']) { const o = console[m].bind(console); console[m] = (...a) => { out.push(a.map(String).join(' ')); if (m === 'log' && /^(ok|FAIL|--)/.test(String(a[0]))) o(...a); }; }
const say = (...a) => process.stdout.write(a.join(' ') + '\n');
let bad = 0;
const ck = (n, c, extra = '') => { if (c) say('ok  ', n); else { bad++; say('FAIL', n, extra); } };
const j = async p => (await fetch(META + p)).json();
const writes = async () => (await j('/__log')).requests.filter(r => r.write);
const mark = async () => (await writes()).length;
const setMake = m => fetch(`${SHEETS}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Ad Agent'!B1")}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[m]] }) });

await j('/__reset');
for (const k of ['META_ADS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PIXEL_ID', 'META_PAGE_ID', 'META_ADS_LIVE', 'DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
process.env.METRICS_SHEET_ID = 'mock-metrics';
const M = await import('../../lib/ops/meta-ads.js'), S = await import('../../lib/ops/adsstore.js'), SY = await import('../../lib/ops/adssync.js'), R = await import('../../lib/ops/adsrules.js'), V = await import('../../lib/ops/adsview.js'), DG = await import('../../lib/ops/adsdigest.js');
const TOKEN = 'ads-test-token-' + crypto.randomBytes(12).toString('hex');
const gate = on => { if (on) process.env.META_ADS_LIVE = 'live'; else delete process.env.META_ADS_LIVE; };
const cron = on => { process.env.OPS_LIVE = on ? '1' : '0'; };
const T = SY.nyDate(), at = k => new Date(`${SY.addDays(T, k)}T13:00:00Z`);   // 13:00 UTC, k days from today
const answers = [];
// Real sales (Kit mock): every test campaign carries its own campaign tag, and after each sync the mock Kit is given purchases that AGREE with what Meta reported for each day,
// so the rules in this file behave as before (a raise needs real sales to back Meta's number; ads-realsales.mjs tests the cases where they don't).
const tagOf = c => c.utm?.utm_campaign || '';
async function realAgrees() {
  await fetch('http://localhost:4555/__sales?reset=1');
  if (!(await S.adsTablesExist())) return;
  for (const c of await S.listRows('campaigns')) {
    if (!tagOf(c)) continue;
    const by = {}; for (const r of await S.listResults(c.id, '2000-01-01')) if (!r.ad_id) by[r.date] = (by[r.date] || 0) + r.revenue_cents;
    for (const [day, cents] of Object.entries(by)) if (cents > 0) await fetch(`http://localhost:4555/__sales?add=kit&utm=${encodeURIComponent(tagOf(c))}&count=1&cents=${cents}&day=${day}`);
  }
}
const sync = async (...a) => { const r = await SY.runResultsSync(...a); await realAgrees(); return r; };

Object.assign(process.env, { META_ADS_TOKEN: TOKEN, META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1', META_IG_USER_ID: 'IG1' });
cron(true); gate(false);
// ---- a campaign as Start leaves it: built and switched on at the mock, with its rows
let n = 0;
async function makeCampaign({ goal = 'Purchase', rule = {}, rulesOn = true, status = 'live', budget = 2000, adset = {} } = {}) {
  n++;
  const was = process.env.META_ADS_LIVE; gate(true);
  const names = ['Meditation', 'Yoga', 'Mindfulness', 'Buddhism', 'Philosophy'];
  const made = await M.buildCampaign({ name: `Rules test ${n}`, goal, type: 'test', link: 'https://example.test/lp?utm_source=meta', cta: 'LEARN_MORE', budget: { perAdSetDailyCents: budget }, spendCapCents: 150000,
    audiences: names.map((nm, i) => ({ name: nm, targeting: { geo_locations: { countries: ['US'] }, interests: [{ id: String(i), name: nm }] } })),
    ads: [1, 2, 3, 4, 5].map(i => ({ name: `Ad ${i}`, images: { '9:16': `h${i}a`, '4:5': `h${i}b`, '1:1': `h${i}c`, '1.91:1': `h${i}d` } })), copySets: [1, 2, 3, 4, 5].map(i => ({ text: `Main ${i}`, headline: `Head ${i}` })) });
  for (const id of [made.made.campaign, ...made.made.adsets, ...made.made.ads]) await M.setStatus(id, 'ACTIVE');
  if (was) gate(true); else gate(false);
  const c = await S.createRow('campaigns', { name: `Rules test ${n}`, goal, structure: 'test', status, utm: { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: `rules-test-${n}` }, meta_campaign_id: made.made.campaign, rules_on: rulesOn, budget_mode: 'per_adset', daily_budget_cents: budget * 5, spend_cap_cents: 150000, start_date: SY.addDays(T, -8) });
  const sets = [], ads = [], crs = [];
  for (let k = 0; k < 5; k++) crs.push(await S.createRow('creatives', { campaign_id: c.id, position: k + 1, name: `Ad ${k + 1}` }));
  for (let i = 0; i < 5; i++) {
    const s = await S.createRow('adsets', { campaign_id: c.id, position: i + 1, audience_name: `Interests · ${names[i]}`, daily_budget_cents: budget, meta_adset_id: made.made.adsets[i], status: 'live', ...(adset[i + 1] || {}) }); sets.push(s);
    for (let k = 0; k < 5; k++) ads.push(await S.createRow('ads', { campaign_id: c.id, adset_id: s.id, creative_id: crs[k].id, position: k + 1, name: `Ad ${k + 1}`, meta_ad_id: made.made.ads[i * 5 + k], status: 'live' }));
  }
  const lead = goal === 'Lead';
  const rules = goal === 'Traffic' ? null : await S.createRow('rules', { campaign_id: c.id, metric: lead ? 'cpl' : 'roas', raise_pct: 20, raise_every_hours: 48, raise_threshold: lead ? 1.75 : 1.5, ceiling_cents: 6000, off_threshold: lead ? 2.5 : 1.2, off_min_spend_cents: 4000, pause_weakest_after_days: 0, ...rule });
  return { c, sets, ads, rules };
}
const actionsOf = async c => (await S.listRows('actions', { campaign_id: c.id }, { limit: 1000 }));
const decisionsOf = (run, c) => run.campaigns.find(x => x.id === c.id)?.decisions || [];
const byPos = ds => Object.fromEntries(ds.filter(d => d.adset).map(d => [d.adset + (d.kind === 'pause_ad' ? 'a' : ''), d]));
const budgetOf = async s => (await S.getRow('adsets', s.id)).daily_budget_cents;
const metaOf = async id => (await j('/__state')).adsets.find(a => a.id === id);

const AU = await import('../../lib/ops/adsautonomy.js'), AL = await import('../../lib/ops/alerts.js');
const TWD = 'https://ops.example.test', PHONE = /\+\d[\d ()-]{8,}/, P1 = '+15555550142';
const team = [{ name: 'Jacob Test', email: 'director@example.test', director: true, roles: [] }, { name: 'Rebecka Test', email: 'ads@example.test', roles: ['Ads'], director: false }];
const mails = [], deps = { sendEmail: async m => { mails.push(m); return {}; }, emailReady: () => true };
const NOON = new Date(`${T}T16:00:00Z`);   // 12:00 in New York: outside quiet hours
const setSt = (step, state) => AU.setStepState({ step, state, who: 'Jacob Test', confirm: true });
const both = async state => { for (const s of AU.RULE_STEP_IDS) await setSt(s, state); };
const locks = async () => { cron(true); gate(true); await setMake('OFF'); };
const logOf = async () => (await AL.readSettingValue('autonomy_log', { entries: [] })).entries;
const resetLog = () => AL.writeSetting('autonomy_log', { entries: [] }, 'test');
const retire = async X => { await S.updateRow('campaigns', X.c.id, { rules_on: false }); for (const s of X.sets) await S.updateRow('adsets', s.id, { status: 'off' }); };
const mine = (entries, X) => entries.filter(e => e.subject?.campaign_id === X.c.id);
const run3 = (o = {}) => R.runMorningRules({ now: at(-3), ...o });
await resetLog();

say('-- defaults: every step starts as Recommend only, nothing has been changed');
{
  const a = await AU.readAutonomy();
  ck('five steps in the registry: the two that change Meta, then auto_relaunch, experiment_reading and suggestion_reading (Build 3: they never change Meta); the morning rules use the first two', AU.STEP_IDS.join() === 'pause_non_converters,scale_winners,auto_relaunch,experiment_reading,suggestion_reading' && AU.RULE_STEP_IDS.join() === 'pause_non_converters,scale_winners');
  ck('all start as Recommend only, with the scope ops_made, nobody set them', AU.STEP_IDS.every(id => a.steps[id].state === 'recommend' && a.steps[id].scope === 'ops_made' && a.steps[id].by === ''));
  ck('the kill switch is off and the history is empty', a.kill.on === false && a.history.length === 0);
  ck('limits: 5 pauses a day, 20% budget rise a day, 30 changes an hour', AU.limitsOf(a, 'pause_non_converters').max_pauses_day === 5 && AU.limitsOf(a, 'pause_non_converters').max_changes_hour === 30 && AU.limitsOf(a, 'scale_winners').max_raise_pct_day === 20 && AU.limitsOf(a, 'scale_winners').max_changes_hour === 30);
  let refused = '';
  try { await AU.setStepState({ step: 'scale_winners', state: 'on', who: 'Jacob Test' }); } catch (e) { refused = e.message; }
  ck('On is refused without the confirmation, and nothing changed', /needs your confirmation/.test(refused) && (await AU.readAutonomy()).steps.scale_winners.state === 'recommend');
  let bogus = ''; try { await AU.setStepState({ step: 'overspend_pause', state: 'on', who: 'x', confirm: true }); } catch (e) { bogus = e.message; }
  ck('there is no ceiling-based step: an unknown step is refused', /isn’t one of the steps/.test(bogus));
}

say('-- Recommend only (the default) with every lock open: recorded as would-have, ZERO writes at Meta');
const R1 = await makeCampaign({}); await sync(); await locks();
{
  const w0 = await mark(), run = await run3(), ds = decisionsOf(run, R1.c), b = byPos(ds);
  ck('the locks are open and the same five decisions are made as before: raise, raise, hold, turn off, turn off', run.locks.open === true && ['raise_budget', 'raise_budget', 'hold', 'turn_off', 'turn_off'].every((k, i) => b[i + 1]?.kind === k), JSON.stringify(ds.map(d => d.kind)));
  ck('none applied, four would-have, and the Meta mock saw ZERO writes', run.applied === 0 && run.would === 4 && (await mark()) === w0 && ds.every(d => !d.applied));
  const acts = await actionsOf(R1.c);
  ck('five rows in the action history, every change a dry run (no Reverse), budgets untouched', acts.length === 5 && acts.filter(a => a.kind !== 'hold').every(a => a.dry_run === true) && (await budgetOf(R1.sets[0])) === 2000 && (await metaOf(R1.sets[0].meta_adset_id)).daily_budget === '2000');
  const es = mine(await logOf(), R1);
  ck('four would-have decisions are in the decision log', es.length === 4 && es.every(e => e.outcome === 'would'), JSON.stringify(es.map(e => e.outcome)));
  const e1 = es.find(e => e.subject.id === R1.sets[0].id), e4 = es.find(e => e.subject.id === R1.sets[3].id), e5 = es.find(e => e.subject.id === R1.sets[4].id);
  ck('each carries the numbers it was based on: ad set 1 return 2.4× against the 1.5× line, raise $4 a day; ad sets 4 and 5 0.8× and 0.4× against the 1.2× line', e1.step === 'scale_winners' && e1.basis.metric === 'roas' && e1.basis.value === 2.4 && e1.basis.line === 1.5 && e1.amount_cents === 400 && e1.basis.from_cents === 2000 && e1.basis.to_cents === 2400
    && e4.step === 'pause_non_converters' && e4.basis.value === 0.8 && e4.basis.line === 1.2 && e5.basis.value === 0.4 && e5.basis.min_spend_cents === 4000, JSON.stringify([e1.basis, e4.basis]));
  const again = await run3();
  ck('the same morning again: nothing new is written or recorded', again.recorded === 0 && (await actionsOf(R1.c)).length === 5 && mine(await logOf(), R1).length === 4);
  const pv = await run3({ preview: true });
  ck("a preview decides and records nothing more", pv.recorded === 0 && (await actionsOf(R1.c)).length === 5);
  ck('and the state is untouched by all of it (still Recommend only everywhere)', (await AU.readAutonomy()).steps.pause_non_converters.state === 'recommend');
}
await retire(R1);

say('-- Off: not even recorded (one step Off, the other Recommend only)');
await resetLog(); await setSt('scale_winners', 'off');
{
  const X = await makeCampaign({}); await sync(); const w0 = await mark(), run = await run3(), b = byPos(decisionsOf(run, X.c)), acts = await actionsOf(X.c);
  ck('the Off step’s decisions (the two raises) are not recorded anywhere: no rows, no log entries', !acts.some(a => a.kind === 'raise_budget') && !b[1] && !b[2] && !mine(await logOf(), X).some(e => e.step === 'scale_winners'));
  ck('the other step still records its would-haves (two turn-offs) and the hold is recorded', acts.filter(a => a.kind === 'turn_off').length === 2 && b[3]?.kind === 'hold' && mine(await logOf(), X).filter(e => e.outcome === 'would').length === 2 && (await mark()) === w0);
  await retire(X); await resetLog();
  await setSt('pause_non_converters', 'off');
  const Y = await makeCampaign({}); await sync(); const w1 = await mark(), run2 = await run3(), acts2 = await actionsOf(Y.c);
  ck('both Off: nothing but the hold is written, and the log has nothing', acts2.length === 1 && acts2[0].kind === 'hold' && run2.recorded === 1 && mine(await logOf(), Y).length === 0 && (await mark()) === w1, JSON.stringify([acts2.map(a => a.kind), run2.recorded, mine(await logOf(), Y).length]));
  await retire(Y); await both('recommend');
}

say('-- On with every lock open: the rules act, and say so');
await resetLog(); await both('on'); mails.length = 0;
let ON;
{
  ON = await makeCampaign({}); await sync(); const w0 = await mark(), run = await run3(), ds = decisionsOf(run, ON.c);
  ck('two budgets raised and two ad sets paused: four real changes, four writes', run.applied === 4 && (await mark()) - w0 === 4 && (await metaOf(ON.sets[0].meta_adset_id)).daily_budget === '2400' && (await metaOf(ON.sets[3].meta_adset_id)).status === 'PAUSED' && ds.filter(d => d.applied).length === 4);
  const es = mine(await logOf(), ON), acts = await actionsOf(ON.c);
  ck('four applied entries in the log, each pointing at its action row (which can be reversed)', es.length === 4 && es.every(e => e.outcome === 'applied' && acts.some(a => a.id === e.action_id && !a.dry_run && a.reverse_to)), JSON.stringify(es.map(e => e.outcome)));
  ck('the run hands back two Important alerts, one per step', run.autonomy.alerts.length === 2 && run.autonomy.alerts.every(a => a.level === 'important') && run.autonomy.alerts.some(a => /Ops paused 2 ad sets automatically/.test(a.title)) && run.autonomy.alerts.some(a => /raised the budget of 2 ad sets automatically/.test(a.title)));
  const sent = await AU.announce(run.autonomy.alerts, { now: NOON, team, base: TWD, deps });
  ck('announcing them emails both people for each (four emails), saying how to undo', sent.length === 2 && mails.length === 4 && mails.every(m => /Reverse/.test(m.html)) && mails.some(m => /^Ads: Ops paused 2 ad sets automatically/.test(m.subject)), mails.map(m => m.subject).join(' | '));
  ck('they are notes, not open problems: none is left open to repeat', (await S.peekRows('alerts', { state: 'open' })).length === 0 && (await S.peekRows('alerts', {})).length === 2);
  ck('the email says what was changed, with the numbers, and carries no phone number', mails.some(m => /return on ad spend 0\.8×/.test(m.html)) && mails.every(m => !PHONE.test(m.html)));
  const rev = await R.reverseAction((await actionsOf(ON.c)).find(a => a.kind === 'turn_off').id, 'Jacob Test', ON.c.id);
  ck('Reverse still works on what the step did', rev.ok === true && /back on/.test(rev.message));
  await retire(ON);
}

say('-- the kill switch: every step behaves as Recommend only');
await resetLog();
{
  await both('on'); await AU.setKill({ on: true, who: 'Jacob Test' });
  const a = await AU.readAutonomy();
  ck('the switch is on with who and when, and each step still says On but acts as Recommend only', a.kill.on && a.kill.by === 'Jacob Test' && !!a.kill.at && AU.modeOf(a, 'scale_winners') === 'recommend' && a.steps.scale_winners.state === 'on');
  const X = await makeCampaign({}); await sync(); const w0 = await mark(), run = await run3();
  ck('with every lock open and both steps On, nothing is written to Meta; four would-haves are recorded', run.applied === 0 && run.would === 4 && (await mark()) === w0 && mine(await logOf(), X).filter(e => e.outcome === 'would').length === 4);
  const v = await AU.autonomyView({ now: NOON, locks: await R.lockState({ fresh: true }) });
  ck('the page view shows the switch and the step as “acting as Recommend only”', v.kill.on && v.steps.filter(s => AU.RULE_STEP_IDS.includes(s.id)).every(s => s.state === 'on' && s.effective === 'recommend'));
  await AU.setKill({ on: false, who: 'Rebecka Test' }); await retire(X);
  ck('switching it off again goes back to each step’s own state, and both changes are in the history', AU.modeOf(await AU.readAutonomy(), 'scale_winners') === 'on' && (await AU.readAutonomy()).history.slice(0, 2).map(h => h.by).join() === 'Rebecka Test,Jacob Test');
  const rows = (await S.peekRows('actions', { campaign_id: 'account' })).filter(r => r.kind === 'autonomy_state');
  ck('every state change is a row in the Ads action history, with who', rows.length >= 5 && rows.some(r => /Jacob Test switched on “Pause all automatic changes”/.test(r.detail)) && rows.some(r => /Rebecka Test switched “Pause all automatic changes” off/.test(r.detail)));
}

say('-- a lock closed: a step that is On still only recommends');
await resetLog();
{
  const X = await makeCampaign({}); await sync(); await setMake('AUTO'); const w0 = await mark(), run = await run3(), l = await R.lockState({ fresh: true });
  const v = await AU.autonomyView({ now: NOON, locks: l });
  ck('Make’s Ad Agent on AUTO: no write; and the lamp says "Make’s Ad Agent is on AUTO: Ops will not act"', run.applied === 0 && (await mark()) === w0 && v.lamps.find(x => x.id === 'make_agent').open === false && v.lamps.find(x => x.id === 'make_agent').text === 'Make’s Ad Agent is on AUTO: Ops will not act.');
  await setMake('RECOMMEND ONLY'); const v2 = await AU.autonomyView({ now: NOON, locks: await R.lockState({ fresh: true }) });
  ck('on RECOMMEND ONLY the lamp is open (Make only suggests)', v2.lamps.find(x => x.id === 'make_agent').open === true && v2.locks_open === true);
  cron(false); const v3 = await AU.autonomyView({ now: NOON, locks: await R.lockState({ fresh: true }) });
  ck('OPS_LIVE off: its lamp is closed with what that means', v3.lamps.find(x => x.id === 'ops_live').open === false && /paused here/.test(v3.lamps.find(x => x.id === 'ops_live').text) && v3.locks_open === false);
  cron(true); gate(false); const v4 = await AU.autonomyView({ now: NOON, locks: await R.lockState({ fresh: true }) });
  ck('the Meta safety switch off: its lamp is closed ("only recorded, never sent to Meta")', v4.lamps.find(x => x.id === 'meta_live').open === false && /only recorded/.test(v4.lamps.find(x => x.id === 'meta_live').text));
  await locks(); await retire(X);
}

say('-- limits: the daily pause limit holds the rest, with one alert a day');
await resetLog(); mails.length = 0;
{
  await AU.saveLimits({ step: 'pause_non_converters', values: { max_pauses_day: 1 }, who: 'Jacob Test' });
  const X = await makeCampaign({}); await sync(); const w0 = await mark(), run = await run3(), ds = decisionsOf(run, X.c), es = mine(await logOf(), X);
  ck('one pause is made (ad set 4), the other (ad set 5) is held, the two raises go ahead: three writes', (await mark()) - w0 === 3 && (await metaOf(X.sets[3].meta_adset_id)).status === 'PAUSED' && (await metaOf(X.sets[4].meta_adset_id)).status === 'ACTIVE' && run.applied === 3 && run.held === 1);
  ck('the held one is recorded as held by the daily limit (not applied), in the history and the log', ds.some(d => d.held && /Held by the daily limit: at most 1 pause a day/.test(d.detail)) && es.filter(e => e.outcome === 'held' && e.held_by === 'day').length === 1 && (await actionsOf(X.c)).some(a => a.kind === 'hold' && /daily limit/.test(a.detail)));
  const held = run.autonomy.alerts.find(a => /held back/.test(a.title));
  ck('one Important alert about it', !!held && held.level === 'important' && held.once === true);
  await AU.announce(run.autonomy.alerts, { now: NOON, team, base: TWD, deps }); const n1 = mails.length;
  const again = await AU.announce([held], { now: NOON, team, base: TWD, deps });
  ck('announced once: a second go the same day sends nothing more', n1 >= 2 && again.length === 0 && mails.length === n1);
  await AU.saveLimits({ step: 'pause_non_converters', values: { max_pauses_day: 5 }, who: 'Jacob Test' }); await retire(X);
}

say('-- limits: the daily raise limit is a share of today’s total daily budget');
await resetLog(); mails.length = 0;
{
  await AU.saveLimits({ step: 'scale_winners', values: { max_raise_pct_day: 5 }, who: 'Jacob Test' });
  const X = await makeCampaign({}); await sync(); const w0 = await mark();
  const total = (await S.listRows('adsets')).filter(s => s.status === 'live' && s.meta_adset_id).reduce((n, s) => n + s.daily_budget_cents, 0), cap = Math.floor(total * 5 / 100);
  const run = await run3(), es = mine(await logOf(), X);
  ck(`the total live daily budget is $100, so 5% is $5 (${cap} cents): the first raise ($4) goes through, the second would make $8 and is held`, total === 10000 && cap === 500 && es.filter(e => e.step === 'scale_winners' && e.outcome === 'applied').length === 1 && es.filter(e => e.step === 'scale_winners' && e.outcome === 'held').length === 1, JSON.stringify([total, es.map(e => [e.step, e.outcome])]));
  ck('so one budget moved at Meta (ad set 1 to $24, ad set 2 still $20), plus the two pauses: three writes', (await mark()) - w0 === 3 && (await metaOf(X.sets[0].meta_adset_id)).daily_budget === '2400' && (await metaOf(X.sets[1].meta_adset_id)).daily_budget === '2000');
  ck('the held raise says why in plain words', decisionsOf(run, X.c).some(d => d.held && /budgets may rise by at most 5% of the total daily budget/.test(d.detail)));
  await AU.saveLimits({ step: 'scale_winners', values: { max_raise_pct_day: 20 }, who: 'Jacob Test' }); await retire(X);
}

say('-- limits: too many changes in an hour trips the kill switch (URGENT)');
await resetLog(); mails.length = 0;
{
  await AU.saveLimits({ step: 'scale_winners', values: { max_changes_hour: 1 }, who: 'Jacob Test' });
  const X = await makeCampaign({}); await sync(); const w0 = await mark(), run = await run3(), es = mine(await logOf(), X), a = await AU.readAutonomy();
  ck('the first raise is made; the second is held by the hourly limit; that trips the kill switch; the rest only recommend', es.map(e => `${e.step}:${e.outcome}`).join() === 'scale_winners:applied,scale_winners:held,pause_non_converters:would,pause_non_converters:would' && (await mark()) - w0 === 1, es.map(e => `${e.step}:${e.outcome}`).join());
  ck('the kill switch is on, set by the automatic limit, with the reason', a.kill.on === true && a.kill.by === 'Automatic limit' && /inside one hour/.test(a.kill.why) && run.autonomy.tripped === true);
  const urgent = run.autonomy.alerts.find(a2 => a2.level === 'urgent');
  ck('an URGENT alert says “Automatic changes were paused because too many happened in an hour”', urgent?.title === 'Automatic changes were paused because too many happened in an hour', JSON.stringify(run.autonomy.alerts.map(x => x.title)));
  await AU.announce(run.autonomy.alerts, { now: NOON, team, base: TWD, deps });
  ck('and it is emailed to both people as [URGENT]', mails.filter(m => /^\[URGENT\] Ads: Automatic changes were paused because too many happened in an hour/.test(m.subject)).length === 2);
  const next = await makeCampaign({}); await sync(); const w1 = await mark(); await R.runMorningRules({ now: at(-3) });
  ck('afterwards a new campaign’s decisions are only recommended (no write) until a director switches the kill switch off', (await mark()) === w1);
  await AU.setKill({ on: false, who: 'Jacob Test' }); await AU.saveLimits({ step: 'scale_winners', values: { max_changes_hour: 30 }, who: 'Jacob Test' }); await retire(X); await retire(next);
}

say('-- the track record: labels against hand-computed outcomes (independent oracle)');
{
  // pipeline: the would-have decisions of the first campaign (Recommend only), looked at three days later in the synced results
  await resetLog(); await both('recommend');
  const X = await makeCampaign({}); await sync(); await run3();
  const before = mine(await logOf(), X), early = await AU.evaluateTrackRecord({ now: at(0) });
  ck('before four days have passed nothing is looked at', before.length === 4 && early.labelled === 0 && mine(await logOf(), X).every(e => !e.eval));
  const res = await AU.evaluateTrackRecord({ now: at(1) }), es = mine(await logOf(), X), rows = await S.listResults(X.c.id, '2000-01-01');
  const oracle = e => {   // from first principles: the three days after the decision day, summed from the raw rows
    const d0 = SY.nyDate(new Date(e.at)), lo = SY.addDays(d0, 1), hi = SY.addDays(d0, 3), r = rows.filter(x => x.date >= lo && x.date <= hi && x.adset_id === e.subject.id && !x.ad_id);
    const sp = r.reduce((n, x) => n + x.spend_cents, 0), rv = r.reduce((n, x) => n + x.revenue_cents, 0);
    if (sp < 2000) return 'too_early';
    return e.kind === 'pause' ? (rv >= e.basis.line * sp ? 'bad' : 'good') : (rv >= e.basis.line * sp ? 'held_up' : 'faded');
  };
  ck('four decisions labelled', res.labelled === 4 && es.every(e => e.eval), JSON.stringify(res));
  ck('every label equals the oracle’s', es.every(e => e.eval.label === oracle(e)), JSON.stringify(es.map(e => [e.eval.label, oracle(e)])));
  ck('hand-worked: the 0.8× and 0.4× pauses stayed below the 1.2× line ("good call"); the 2.4× and 1.8× raises held up', es.filter(e => e.step === 'pause_non_converters').every(e => e.eval.label === 'good') && es.filter(e => e.step === 'scale_winners').every(e => e.eval.label === 'held_up'), JSON.stringify(es.map(e => [e.step, e.eval.label, e.eval.value, e.eval.spend_cents])));
  await retire(X);

  // crafted: boundaries and every label, hand-computed
  const D = n => new Date(`${SY.addDays(T, -n)}T13:00:00Z`).toISOString(), win = n => [SY.addDays(T, -n + 1), SY.addDays(T, -n + 2), SY.addDays(T, -n + 3)];
  const mk = (id, over) => ({ id, outcome: 'would', step: 'pause_non_converters', kind: 'pause', at: D(10), subject: { type: 'adset', id: `set_${id}`, name: `Set ${id}`, campaign_id: 'cmp_craft', campaign_name: 'Craft' }, reason: 'x', basis: { metric: 'roas', value: 0.9, line: 1.2, spend_cents: 6000, window_days: 3 }, amount_cents: 0, eval: null, ...over });
  const give = (id, n, spend, rev, leads = 0) => S.upsertResults(win(n).map((date, i) => ({ date, campaign_id: 'cmp_craft', adset_id: `set_${id}`, ad_id: '', spend_cents: i === 0 ? spend : 0, impressions: 0, clicks: 0, purchases: 0, revenue_cents: i === 0 ? rev : 0, leads: i === 0 ? leads : 0 })));
  const E = [mk('a', {}), mk('b', {}), mk('c', {}), mk('d', {}), mk('e', { step: 'scale_winners', kind: 'raise', amount_cents: 400, basis: { metric: 'roas', value: 2, line: 1.5, spend_cents: 6000, window_days: 3 } }), mk('f', { step: 'scale_winners', kind: 'raise', amount_cents: 400, basis: { metric: 'roas', value: 2, line: 1.5, spend_cents: 6000, window_days: 3 } }),
    mk('g', { outcome: 'applied' }), mk('h', {}), mk('i', { basis: { metric: 'cpl', value: 5, line: 2.5, spend_cents: 6000, window_days: 3 } }), mk('j', { basis: { metric: 'cpl', value: null, line: 2.5, spend_cents: 6000, window_days: 3 } }), mk('k', {}), mk('l', {}), mk('m', {}), mk('nodata', {}), mk('notdue', { at: D(7) })];
  await give('a', 10, 5000, 3000); await give('b', 10, 4000, 6000); await give('c', 10, 1000, 0); await give('e', 10, 3000, 5100); await give('f', 10, 3000, 3000); await give('g', 10, 5000, 0); await give('h', 10, 5000, 6000);
  await give('i', 10, 5000, 0, 10); await give('j', 10, 5000, 0, 0); await give('k', 10, 5000, 1000); await give('l', 10, 5000, 2000); await give('m', 10, 5000, 500); await give('notdue', 7, 5000, 0);
  await AL.writeSetting('autonomy_log', { entries: E }, 'test');
  await AU.evaluateTrackRecord({ now: at(-5) });   // today is 5 days after the decision day: the entry with no rows must wait
  let L2 = Object.fromEntries((await logOf()).map(e => [e.id, e.eval?.label || null]));
  ck('after 5 days: a: 0.6× below 1.2× = good; b: 1.5× above = bad; c: only $10 spent = too early; e: 1.7× above 1.5× = held up; f: 1.0× below = faded; g: it was really paused = not judged; h: exactly 1.2× counts as at the line = bad',
    L2.a === 'good' && L2.b === 'bad' && L2.c === 'too_early' && L2.e === 'held_up' && L2.f === 'faded' && L2.g === 'not_judged' && L2.h === 'bad', JSON.stringify(L2));
  ck('cost per lead: $5 a lead against a $2.50 line = good; no leads at all on $50 = good; the entry with no results yet waits, and one not yet four days old is untouched', L2.i === 'good' && L2.j === 'good' && L2.nodata === null && L2.notdue === null, JSON.stringify(L2));
  ck('k, l, m are 0.2×, 0.4×, 0.1×: all good', L2.k === 'good' && L2.l === 'good' && L2.m === 'good');
  await AU.evaluateTrackRecord({ now: at(-1) });
  L2 = Object.fromEntries((await logOf()).map(e => [e.id, e.eval?.label || null]));
  ck('nine days on: the entries that never got any results are finally “too early”; the one that was only 3 days from its fourth day now has its results and is judged (0× = good)', L2.nodata === 'too_early' && L2.d === 'too_early' && L2.notdue === 'good', JSON.stringify(L2));
  const t = AU.trackRecord('pause_non_converters', await logOf());
  ck('pause step, counted by hand: 12 judged (g was really paused, so it is left out): 7 good (a, i, j, k, l, m, notdue), 2 bad (b, h), 3 too early (c, d, nodata)', t.n === 12 && t.counts.good === 7 && t.counts.bad === 2 && t.counts.too_early === 3 && t.rates.good === 58 && t.rates.bad === 17 && t.rates.too_early === 25 && t.enough === true, JSON.stringify([t.n, t.counts, t.rates]));
}

say('-- the track record panel: “not enough decisions yet” until 10');
{
  const all = await logOf(), pause = AU.trackRecord('pause_non_converters', all), raise = AU.trackRecord('scale_winners', all);
  const good = all.filter(e => e.step === 'pause_non_converters' && e.eval?.label === 'good').length, bad = all.filter(e => e.step === 'pause_non_converters' && e.eval?.label === 'bad').length, early = all.filter(e => e.step === 'pause_non_converters' && e.eval?.label === 'too_early').length, n = good + bad + early;
  ck('the pause step has enough judged decisions: n, and the rates are whole percentages of n', pause.enough === (n >= 10) && pause.n === n && pause.rates.good === Math.round(good / n * 100) && pause.rates.bad === Math.round(bad / n * 100) && pause.rates.too_early === Math.round(early / n * 100), JSON.stringify([n, pause.rates]));
  ck('the raise step has two judged decisions: not enough yet, and the panel would say so', raise.n === 2 && raise.enough === false);
  const last = AU.trackRecord('pause_non_converters', all).last;
  ck('the list shows at most the last 10, in plain words with the numbers, never claiming certainty', last.length === 10 && last.every(x => /rough guide, not a certainty|not looked at yet/.test(x.text)) && last.some(x => /a return of 0\.6×/.test(x.text) || /a return of/.test(x.text)));
  const v = await AU.autonomyView({ now: NOON, locks: await R.lockState({ fresh: true }) });
  ck('the page view carries today’s counts and the track record for each step', v.steps.length === 5 && v.steps.every(s => typeof s.today.made === 'number' && s.track && s.limit_defs.length >= (s.kind === 'read' ? 0 : 2)));
}

say('-- no phone number or key anywhere');
{
  await AL.saveRecipient('director@example.test', { phone: P1 }, 'Jacob Test', team);
  const blob = JSON.stringify([await logOf(), mails, await S.peekRows('alerts', {}), (await AU.readAutonomy()), await AU.autonomyView({ now: NOON, locks: await R.lockState({ fresh: true }) })]) + out.join('\n');
  ck('with a number saved for a director: it is in no autonomy log, alert, email, page view or console line', !blob.includes('5555550142') && !PHONE.test(blob) && !blob.includes(TOKEN));
}

say('-- the database is out: nothing automatic happens, nothing is changed');
{
  const w0 = await mark(); process.env.ADS_TEST_DB_FAIL = 'quota';
  const a = await AU.readAutonomy();
  ck('the controls fall back to their safe defaults: nothing is On', AU.STEP_IDS.every(id => AU.modeOf(a, id) === 'recommend'));
  let threw = false; try { await R.runMorningRules({ now: at(-3) }); } catch { threw = true; }
  let saved = ''; try { await AU.setStepState({ step: 'scale_winners', state: 'recommend', who: 'x' }); await AU.setStepState({ step: 'scale_winners', state: 'off', who: 'x' }); } catch (e) { saved = 'failed'; }
  delete process.env.ADS_TEST_DB_FAIL;
  ck('the morning rules cannot run (the route answers with the outage path instead), nothing reached Meta, and a change of state fails loudly instead of pretending', threw === true && (await mark()) === w0 && saved === 'failed' && (await AU.readAutonomy()).steps.scale_winners.state === 'recommend');
}

say(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);
