// Ads › Live (lib/ops/adslive.js and the ad set buttons in lib/ops/adsmanual.js) in node, on an in-process Postgres (PGlite) and the Meta mock (:4556). `source env.sh`, run.sh running.
// Nothing real: Meta is the mock, the database is PGlite.
//   - the morning rules' verdicts by hand (pause under 1.2×, no sale after $75, too early under $40, raise at 1.5× with 3 sales, the ceiling, leads on cost per lead, only running ad sets)
//   - stretches of time (today, last 3 / 7 / 30 whole days) add up exactly
//   - what is shown: running or spent in 30 days by default; paused and ended with "all"; any campaign by name; the rest counted as hidden
//   - the page from the mock's 'account' world: campaigns with their ad sets, numbers per ad set, nothing asked of Meta when the saved look is recent
//   - ad set buttons: pause, resume, +20%, −20%, an exact budget, the ceiling, a stale page refused, a campaign made in Ops refused, recorded only with the switch off,
//     changed in the mock with it on, and Reverse puts it back (and refuses after a later change)
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (process.env.META_ADS_BASE !== 'http://localhost:4556') { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
const MT = 'http://localhost:4556';
await fetch(`${MT}/__reset`);
const L = await import('../../lib/ops/adslive.js'), M = await import('../../lib/ops/adsmanual.js'), A = await import('../../lib/ops/adsaccount.js'), S = await import('../../lib/ops/adsstore.js');

// ---- The rules by hand
const W = (spend, purchases = 0, revenue = 0, leads = 0) => ({ spend_cents: spend, purchases, revenue_cents: revenue, leads });
const j = (o) => L.judge({ kind: 'purchase', status: 'ACTIVE', dailyCents: 3000, life: W(10000), ...o });
ck('under 1.2× is a pause', j({ d3: W(6000, 2, 6600) }).verdict === 'pause');
ck('between 1.2× and 1.5× is keep', j({ d3: W(6000, 2, 8000) }).verdict === 'hold');
ck('1.5× with 3 sales is a raise to +20%', j({ d3: W(6000, 3, 9000) }).verdict === 'raise' && /\$36 a day/.test(j({ d3: W(6000, 3, 9000) }).text));
ck('1.5× with 2 sales is keep (needs 3)', j({ d3: W(6000, 2, 9000) }).verdict === 'hold');
ck('$75 and no sale is a pause, even early', j({ d3: W(7500), life: W(7500) }).verdict === 'pause');
ck('under $40 in all is too early', j({ d3: W(3000, 0), life: W(3000) }).verdict === 'early');
ck('at the $60 ceiling it says so', j({ dailyCents: 6000, d3: W(6000, 3, 12000) }).verdict === 'ceiling');
ck('a raise stops at the ceiling', /\$60 a day/.test(j({ dailyCents: 5500, d3: W(6000, 3, 12000) }).text));
ck('a paused ad set is not judged', L.judge({ kind: 'purchase', status: 'PAUSED', dailyCents: 3000, d3: W(9000), life: W(9000) }) === null);
ck('leads: over $2.50 a lead is a pause', L.judge({ kind: 'lead', status: 'ACTIVE', dailyCents: 2000, d3: W(3000, 0, 0, 10), life: W(5000) }).verdict === 'pause');
ck('leads: $1.50 or less a lead is a raise', L.judge({ kind: 'lead', status: 'ACTIVE', dailyCents: 2000, d3: W(3000, 0, 0, 25), life: W(5000) }).verdict === 'raise');
ck('traffic is not judged', L.judge({ kind: 'other', status: 'ACTIVE', dailyCents: 2000, d3: W(3000), life: W(5000) }).verdict === 'not_judged');

// ---- Stretches
const today = '2026-12-09', rows = [['2026-12-09', 100], ['2026-12-08', 200], ['2026-12-06', 400], ['2026-12-02', 800], ['2026-11-09', 1600], ['2026-11-08', 3200]].map(([date, s]) => ({ date, ...W(s) }));
ck('today so far', L.inWindow(rows, 'today', today).spend_cents === 100);
ck('last 3 whole days (not today)', L.inWindow(rows, '3', today).spend_cents === 600);
ck('last 7 whole days', L.inWindow(rows, '7', today).spend_cents === 1400);
ck('last 30 whole days', L.inWindow(rows, '30', today).spend_cents === 3000);

// ---- What is shown (pure)
const now = new Date('2026-12-09T15:00:00Z');
const snap = { at: now.getTime(), tz: 'America/New_York', today,
  campaigns: { ok: true, data: [{ id: 'C1', status: 'ACTIVE', effective_status: 'ACTIVE', objective: 'OUTCOME_SALES' }, { id: 'C2', status: 'PAUSED', effective_status: 'PAUSED', objective: 'OUTCOME_SALES' }, { id: 'C3', status: 'PAUSED', effective_status: 'PAUSED', objective: 'OUTCOME_SALES' }, { id: 'C4', status: 'PAUSED', effective_status: 'PAUSED' }] },
  adsets: { ok: true, data: [{ id: 'S1', campaign_id: 'C1', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '3000', name: 'Yoga teachers' }, { id: 'S2', campaign_id: 'C1', status: 'PAUSED', effective_status: 'PAUSED', daily_budget: '2000', name: 'Old test' }] }, adsetsOk: true,
  insights: { ok: true, rows: [{ date: '2026-12-08', campaign_id: 'C1', ...W(3000, 2, 6000) }, { date: '2026-12-01', campaign_id: 'C2', ...W(500) }] },
  adsetInsights: { ok: true, at: now.getTime(), rows: [{ date: '2026-12-08', campaign_id: 'C1', adset_id: 'S1', ...W(3000, 2, 6000) }] } };
const base = { needs: [], made_in_ops: false, ops_id: '', budget: null, manager_url: '', act: {}, no_end: false };
const crows = [{ id: 'C1', name: 'Winter course', objective: 'OUTCOME_SALES', start: '2026-12-01', end: '', ...base }, { id: 'C2', name: 'November test', objective: 'OUTCOME_SALES', start: '2026-11-20', end: '2026-12-02', ...base },
  { id: 'C3', name: 'Summer retreat', objective: 'OUTCOME_SALES', start: '2026-06-01', end: '2026-06-30', ...base }, { id: 'C4', name: 'Hellenism 2023', objective: 'OUTCOME_SALES', start: '2023-01-01', end: '2023-02-01', ...base }];
const v = L.buildLive({ snap, rows: crows, win: '7', now });
ck('default: running, and paused that spent in 30 days', v.campaigns.map(c => c.id).join() === 'C1,C2', v.campaigns.map(c => c.id).join());
ck('running first', v.campaigns[0].running === true && v.counts.running === 1);
ck('the rest of this year is counted as hidden; older is not', v.hidden === 1, v.hidden);
ck('ad set numbers for the stretch', v.campaigns[0].adsets.find(s => s.id === 'S1').w.spend_cents === 3000 && v.campaigns[0].adsets.find(s => s.id === 'S1').w.measure.value === 2);
ck('a paused ad set that spent nothing in 30 days is left out by default', !v.campaigns[0].adsets.some(s => s.id === 'S2'));
ck('totals for the stretch (C2 spent 8 days ago, outside it)', v.totals.spend_cents === 3000 && v.totals.purchases === 2);
const all = L.buildLive({ snap, rows: crows, win: '7', all: true, now });
ck('"all" adds paused and ended this year, not older', all.campaigns.map(c => c.id).sort().join() === 'C1,C2,C3', all.campaigns.map(c => c.id).join());
const q = L.buildLive({ snap, rows: crows, win: '7', q: 'hellen', now });
ck('a search finds any campaign by name, old ones too', q.campaigns.length === 1 && q.campaigns[0].id === 'C4');
ck('the buttons know what the page saw', v.campaigns[0].adsets[0].seen.cents === 3000 && v.campaigns[0].adsets[0].seen.status === 'ACTIVE');

// ---- The page from the mock's 'account' world
Object.assign(process.env, { META_ADS_TOKEN: 'mock-ads-token-live-test', META_AD_ACCOUNT_ID: 'act_MOCK1' }); delete process.env.META_ADS_LIVE;
await fetch(`${MT}/__world?name=account`);
await S.ensureAdsTables();
A.forgetAccountCache();
const t0 = new Date();
await A.saveFromWatch({ account: { ok: true, timezone_name: 'America/New_York' }, campaigns: await (await import('../../lib/ops/meta-ads.js')).listAllCampaigns(), adsets: await (await import('../../lib/ops/meta-ads.js')).listAllAdSets(), tz: 'America/New_York', today: t0.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) }, t0);
const saved = await A.savedLook({ now: t0 });
ck('the hourly look keeps every ad set’s numbers', saved?.adsetInsights?.ok && saved.adsetInsights.rows.length > 0 && saved.adsetInsights.rows.every(r => r.adset_id));
await fetch(`${MT}/__log?reset=1`);
const page = await L.liveView({ win: '7', now: t0 });
const asked = (await (await fetch(`${MT}/__log`)).json()).total;
ck('the page asked Meta nothing (saved look)', asked === 0, asked);
ck('the page has running campaigns with ad sets', page.campaigns.length > 0 && page.campaigns.some(c => c.running && c.adsets.length > 0));
ck('every ad set has the rules’ line or none', page.campaigns.every(c => c.adsets.every(s => s.rule === null || typeof s.rule.text === 'string')));
const camp = page.campaigns.find(c => c.running && !c.made_in_ops && c.adsets.some(s => s.can.pause && s.can.budget));
const set = camp?.adsets.find(s => s.can.pause && s.can.budget);
ck('there is a running ad set with its own budget to press on', !!set);

// ---- Ad set buttons, switch off: recorded only
const me = 'Jacob Kyle';
let r = await M.actOnAdSet({ id: set.id, what: 'raise', seen: set.seen, who: me });
ck('+20% with live changes off is recorded only', r.ok && r.dryRun, JSON.stringify(r));
const log1 = (await (await fetch(`${MT}/__log`)).json()).requests.filter(x => x.method === 'POST');
ck('nothing was written to Meta', log1.length === 0, JSON.stringify(log1));
r = await M.actOnAdSet({ id: set.id, what: 'raise', seen: { ...set.seen, cents: set.seen.cents + 1 }, who: me });
ck('a page that saw another budget is refused', !r.ok && r.status === 409 && /changed in Meta/.test(r.error));
r = await M.actOnAdSet({ id: set.id, what: 'set', dollars: '500', seen: set.seen, who: me });
ck('above the $60 ceiling is refused', !r.ok && /ceiling/.test(r.error));
r = await M.actOnAdSet({ id: set.id, what: 'set', dollars: 'lots', seen: set.seen, who: me });
ck('a budget that isn’t a number is refused', !r.ok && r.status === 400);
r = await M.actOnAdSet({ id: '../x', what: 'pause', seen: set.seen, who: me });
ck('something that isn’t an ad set id is refused', !r.ok && r.status === 400);

// ---- Switch on (the mock takes writes): change, then Reverse
process.env.META_ADS_LIVE = 'live';
r = await M.actOnAdSet({ id: set.id, what: 'lower', seen: set.seen, who: me });
const lowered = Math.round(set.daily_cents * 0.8);
const now1 = await (await import('../../lib/ops/meta-ads.js')).getAdSetNow(set.id);
ck('−20% changes the ad set in Meta', r.ok && !r.dryRun && Number(now1.daily_budget) === lowered, `${JSON.stringify(r)} ${now1.daily_budget}`);
const changes = await M.listChanges();
const mine = changes.find(c => c.id === r.action_id);
ck('the change is listed, with Reverse', mine && mine.can_reverse);
const back = await M.reverseChange({ actionId: r.action_id, who: me });
const now2 = await (await import('../../lib/ops/meta-ads.js')).getAdSetNow(set.id);
ck('Reverse puts the budget back', back.ok && Number(now2.daily_budget) === set.daily_cents, `${JSON.stringify(back)} ${now2.daily_budget}`);
const again = await M.reverseChange({ actionId: r.action_id, who: me });
ck('a second Reverse does nothing more', again.ok && again.already);
r = await M.actOnAdSet({ id: set.id, what: 'pause', seen: { status: 'ACTIVE', cents: set.daily_cents }, who: me });
const p1 = await (await import('../../lib/ops/meta-ads.js')).getAdSetNow(set.id);
ck('Pause pauses only that ad set', r.ok && p1.status === 'PAUSED', JSON.stringify(r));
await M.actOnAdSet({ id: set.id, what: 'resume', seen: { status: 'PAUSED', cents: set.daily_cents }, who: me });
const stale = await M.reverseChange({ actionId: r.action_id, who: me });
ck('Reverse of the pause refuses after it was resumed since', !stale.ok && stale.status === 409, JSON.stringify(stale));
delete process.env.META_ADS_LIVE;

// ---- The safety net's tracking check: a pixel that never fired is not "spending blind" when Meta is counting sales
const Wt = await import('../../lib/ops/adswatch.js'), cfg = (await import('../../lib/ops/alerts.js')).DEFAULT_CONFIG;
const tday = '2026-12-09', tnow = new Date('2026-12-09T17:00:00Z');
const tsnap = sales => ({ account: { ok: true, account_status: 1, funding_source_details: { id: 'x' } }, pixel: { ok: true, last_fired_time: '' }, issues: { ok: true, data: [] }, ops: [], tz: 'America/New_York', today: tday,
  campaigns: { ok: true, data: [{ id: 'C1', name: 'Winter', status: 'ACTIVE', effective_status: 'ACTIVE', objective: 'OUTCOME_SALES', stop_time: '2026-12-20T00:00:00Z' }] }, adsets: { ok: true, data: [] },
  acct: { ok: true, rows: [] }, camp: { ok: true, rows: [{ date: '2026-12-08', campaign_id: 'C1', ...W(3000, sales, sales * 4700) }] } });
let ev = Wt.evaluate(tsnap(3), cfg, tnow);
ck('pixel never fired but Meta counted 3 sales in two days: no urgent alert, the card says tracking works', !ev.alerts.some(a => a.key === 'pixel') && /tracking works/.test(ev.board.find(b => b.id === 'tracking').headline) && ev.board.filter(b => b.id === 'tracking').length === 1, JSON.stringify(ev.board.filter(b => b.id === 'tracking')));
ev = Wt.evaluate(tsnap(0), cfg, tnow);
ck('pixel never fired and nothing counted: still URGENT, spending blind', ev.alerts.some(a => a.key === 'pixel' && a.level === 'urgent') && ev.board.filter(b => b.id === 'tracking').length === 1);

console.log(bad ? `ads live: ${bad} FAILED` : 'ads live: all checks passed');
process.exit(bad ? 1 : 0);
