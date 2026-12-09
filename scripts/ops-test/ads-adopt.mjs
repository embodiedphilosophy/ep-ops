// Ads › Autonomy, Build 2 (adopting campaigns made outside Ops), in node (`source scripts/ops-test/env.sh`, `bash scripts/ops-test/run.sh` first). The libraries run in this process against an in-process
// Postgres (PGlite), the Meta mock's "outside" world (:4556: eight campaigns made in Meta; every ad set has the SAME numbers every day, so the expected decisions below are worked out by hand) and the mock
// Revenue & Metrics sheet (:4555: Make's Ad Agent tab and Agent Log). Nothing real is contacted.
// The world, per ad set (spend a day, return; the window is the last three full days, the minimum spend is $40 over what was read, lines 1.2 and 1.5):
//   OC_SALES (tagged cyber-week-test, budgets on its ad sets): LOSE $30 at 0.6 -> turn off; MID $20 at 1.35 -> stays; WIN $25 at 1.8, $50 a day -> raise to $60; LITTLE $1 at 0.2 -> too little spent ($31) -> stays; PAUSED -> left alone
//   OC_UNTAGGED (no tag): LOSE $40 at 0.5 -> turn off (on Meta's number); WIN $30 at 2.5 -> raise HELD (Meta's number only)
//   OC_SHARED (tag shared-test, one $60 campaign budget): ONE $20 at 2.0, TWO $20 at 1.0 -> TWO turned off; the whole campaign is 1.5 -> the shared budget goes to $72
//   OC_LIFE (tag life-test, lifetime budget): WIN $30 at 3.0 -> never raised; LOSE $20 at 0.5 -> turned off
//   OC_LEADS: CHEAP $20 a day, 20 leads ($1.00 a lead) -> raise 2500 to 3000; DEAR 5 leads ($4.00) -> turn off; MID 10 leads ($2.00) -> stays
//   OC_PAUSED (paused campaign): nothing.   OC_TRAFFIC, OC_AWARE: cannot be adopted.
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
const logOf = async () => (await j('/__log')).requests;
const writes = async () => (await logOf()).filter(r => r.write);
const setMake = m => fetch(`${SHEETS}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Ad Agent'!B1")}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[m]] }) });
const sales = (utm, cents, day) => fetch(`${SHEETS}/__sales?add=kit&utm=${encodeURIComponent(utm)}&count=1&cents=${cents}&day=${day}`);

await j('/__reset'); await j('/__world?name=outside');
for (const k of ['META_ADS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PIXEL_ID', 'META_PAGE_ID', 'META_ADS_LIVE', 'DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
process.env.METRICS_SHEET_ID = 'mock-metrics';
const S = await import('../../lib/ops/adsstore.js'), SY = await import('../../lib/ops/adssync.js'), R = await import('../../lib/ops/adsrules.js'), AD = await import('../../lib/ops/adsadopt.js'), ST = await import('../../lib/ops/adsadoptstore.js'),
  AV = await import('../../lib/ops/adsadoptview.js'), AU = await import('../../lib/ops/adsautonomy.js'), MK = await import('../../lib/ops/adsmake.js'), MAN = await import('../../lib/ops/adsmanual.js'), AA = await import('../../lib/ops/adsaccount.js');
const TOKEN = 'ads-test-token-' + crypto.randomBytes(12).toString('hex');
const gate = on => { if (on) process.env.META_ADS_LIVE = 'live'; else delete process.env.META_ADS_LIVE; };
const T = SY.nyDate(), NOW = new Date(), plus = h => new Date(NOW.getTime() + h * 3600e3);
const D0 = plus(-72), D1 = plus(-48), D2 = plus(-23);   // the On phase is played on three earlier mornings (24 and 49 hours apart), so the days after them have synced results
const answers = [];
const keep = r => { answers.push(JSON.stringify(r)); return r; };
const logged = [];
const lg = async (...a) => { logged.push(a.join('|')); };
const dec = (run, id) => (run.campaigns.find(c => c.id === id)?.decisions || []);
const names = ds => ds.filter(d => d.kind !== 'hold').map(d => `${d.kind}:${d.adset_name}`).sort();

say('-- objectives: what Ops can judge');
for (const [o, g] of [['OUTCOME_SALES', 'Purchase'], ['OUTCOME_LEADS', 'Lead'], ['OUTCOME_TRAFFIC', null], ['OUTCOME_AWARENESS', null], ['OUTCOME_ENGAGEMENT', null]]) ck(`${o} -> ${g || 'no automatic rules'}`, ST.inferGoal(o).goal === g && (g || /no automatic rules|only judge/.test(ST.inferGoal(o).why)));

Object.assign(process.env, { META_ADS_TOKEN: TOKEN, META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1', META_IG_USER_ID: 'IG1', OPS_LIVE: '1' });
gate(false);
await setMake('RECOMMEND ONLY');

say('-- before anything is adopted: nothing is read from Meta for rules');
{
  const s0 = await SY.syncAdopted({ now: NOW });
  ck('the adopted-campaign sync with nothing adopted asks Meta nothing', s0.campaigns === 0 && (await logOf()).length === 0);
  const v0 = await AU.autonomyView({ now: NOW });
  ck('with nothing adopted every step is limited to campaigns built in Ops (the starting scope)', v0.steps.every(s => s.scope === 'ops_made' && !s.scope_set) && v0.adopted === 0);
}

say('-- the list of the account, and the refusal for a traffic campaign');
let view = await AV.adoptionView({ now: NOW });
ck('every campaign in the account is listed (8), none adopted', view.rows.length === 8 && view.summary.none === 8 && view.rows.every(r => r.mode === 'none'), JSON.stringify(view.summary));
const row = id => view.rows.find(r => r.id === id);
ck('goals follow the objective; traffic and awareness cannot be adopted, with a plain reason', row('OC_SALES').goal === 'Purchase' && row('OC_LEADS').goal === 'Lead' && !row('OC_TRAFFIC').adoptable && /no automatic rules/.test(row('OC_TRAFFIC').why_not) && !row('OC_AWARE').adoptable);
let refused = ''; try { await AD.setMode({ campaign: row('OC_TRAFFIC'), mode: 'recommend', who: 'Jake', log: lg }); } catch (e) { refused = e.message; }
ck('adopting the traffic campaign is refused in plain words and saves nothing', /Nothing was adopted/.test(refused) && /no automatic rules/.test(refused) && Object.keys((await ST.readAdoption()).campaigns).length === 0, refused);
let r2 = ''; try { await AD.adoptAllActive({ campaigns: view.rows, who: 'Jake', log: lg }); } catch (e) { r2 = e.message; }
ck('adopting all running campaigns needs a confirmation', /needs your confirmation/.test(r2) && Object.keys((await ST.readAdoption()).campaigns).length === 0);
const all = await AD.adoptAllActive({ campaigns: view.rows, who: 'Jake', confirm: true, log: lg });
ck('adopt all: the five running campaigns Ops can judge are adopted, traffic and awareness are left out with reasons, the paused one waits', all.adopted.length === 5 && all.skipped.length === 2 && all.skipped.every(s => s.why) && !all.adopted.some(a => a.id === 'OC_PAUSED'), JSON.stringify(all));
let a = await ST.readAdoption();
ck('every adopted campaign starts at Recommend only, with the usual rule numbers (1.5 / 1.2, $40, 20%, 48 hours; leads 1.5 / 2.5)', Object.values(a.campaigns).every(c => c.mode === 'recommend' && c.by === 'Jake' && c.rule.raise_pct === 20 && c.rule.raise_every_hours === 48 && c.rule.off_min_spend_cents === 4000 && c.rule.ceiling_cents === 0)
  && a.campaigns.OC_SALES.rule.raise_threshold === 1.5 && a.campaigns.OC_SALES.rule.off_threshold === 1.2 && a.campaigns.OC_LEADS.rule.metric === 'cpl' && a.campaigns.OC_LEADS.rule.off_threshold === 2.5 && a.campaigns.OC_SALES.goal === 'Purchase');
await AD.setMode({ campaign: row('OC_PAUSED'), mode: 'recommend', who: 'Jake', log: lg });
ck('the paused campaign can be adopted by hand', (await ST.readAdoption()).campaigns.OC_PAUSED.mode === 'recommend');
let needOn = ''; try { await AD.setMode({ campaign: row('OC_SALES'), mode: 'on', who: 'Jake', log: lg }); } catch (e) { needOn = e.message; }
ck('On needs a confirmation', /needs your confirmation/.test(needOn) && (await ST.readAdoption()).campaigns.OC_SALES.mode === 'recommend');
ck('adoption is written to the Ads action history (keyed by the Meta id) and to the Change Log', (await S.peekMetaActions('2000-01-01T00:00:00Z', 100)).filter(x => x.kind === 'adopt_mode').length >= 6 && logged.some(l => /Ads: adoption/.test(l) && /Not adopted/.test(l) && /Recommend only/.test(l)));
ck('once something is adopted the steps reach adopted campaigns by themselves (scope follows)', (await AU.autonomyView({ now: NOW })).steps.every(s => s.scope === 'all_campaigns' && !s.scope_set));

say('-- the campaign tag');
let bt = ''; try { await AD.saveTag({ id: 'OC_SALES', tag: 'Not a tag!', who: 'Jake', log: lg }); } catch (e) { bt = e.message; }
ck('a tag with spaces or odd marks is refused', /letters, numbers/.test(bt));
await AD.saveTag({ id: 'OC_SALES', tag: ' Cyber-Week-Test ', who: 'Jake', log: lg }); await AD.saveTag({ id: 'OC_SHARED', tag: 'shared-test', who: 'Jake', log: lg }); await AD.saveTag({ id: 'OC_LIFE', tag: 'life-test', who: 'Jake', log: lg });
ck('tags are saved lower case, and logged', (await ST.readAdoption()).campaigns.OC_SALES.tag === 'cyber-week-test' && logged.some(l => /Campaign tag/.test(l)));
const dupe = await AD.saveTag({ id: 'OC_LEADS', tag: 'life-test', who: 'Jake', log: lg });
ck('a tag another campaign already uses is accepted but flagged as shared', dupe.shared === true); await AD.saveTag({ id: 'OC_LEADS', tag: '', who: 'Jake', log: lg }); await AD.saveTag({ id: 'OC_LEADS', tag: 'leads-test', who: 'Jake', log: lg });   // real leads (the quiz) back its cost per lead: a raise needs them
await AD.saveRule({ id: 'OC_SALES', values: { off_min_spend: 40 }, who: 'Jake', log: lg });
let br = ''; try { await AD.saveRule({ id: 'OC_SALES', values: { off_threshold: 2, raise_threshold: 1.5 }, who: 'Jake', log: lg }); } catch (e) { br = e.message; }
ck('a turn-off line above the raise line is refused; an unchanged number changes nothing', /can’t be higher/.test(br) && (await ST.readAdoption()).campaigns.OC_SALES.rule.off_threshold === 1.2);

say('-- the hourly sync reads ONLY adopted campaigns: 30 days the first time, ad sets, budgets');
await j('/__log?reset=1');
const s1 = keep(await SY.runResultsSync({ now: NOW }));
const reads = await logOf(), insights = reads.filter(r => /insights$/.test(r.path) && r.query.level === 'adset');
const filt = r => { try { return JSON.parse(r.query.filtering)[0].value; } catch { return ''; } };
ck('adopted: 6 campaigns read, no write, nothing asked about the traffic or awareness campaign', s1.adopted.campaigns === 6 && reads.every(r => !r.write) && !reads.some(r => /OC_TRAFFIC|OC_AWARE|OT_ONE|OA_ONE/.test(r.path + JSON.stringify(r.query))) && new Set(insights.map(filt)).size === 6, JSON.stringify(s1.adopted));
ck('the first read goes back 30 days (31 days of rows per ad set, keyed by the Meta ids, no ad level)', insights.every(r => JSON.parse(r.query.time_range).since === SY.addDays(T, -30)));
const rowsSales = await S.listResults('OC_SALES', SY.addDays(T, -40));
ck('results are saved under the Meta campaign id and Meta ad set ids (4 live ad sets + the paused one with nothing), 31 days each, no ad rows', rowsSales.filter(r => r.adset_id === 'OS_LOSE').length === 31 && rowsSales.every(r => r.ad_id === '' && r.campaign_id === 'OC_SALES') && rowsSales.find(r => r.adset_id === 'OS_LOSE').spend_cents === 3000 && rowsSales.find(r => r.adset_id === 'OS_WIN').revenue_cents === 4500);
let st = await ST.readAdoptState();
ck('the campaign and its ad sets were read: status, budgets, ad set budgets', st.campaigns.OC_SALES.ok && st.campaigns.OC_SALES.sets.length === 5 && st.campaigns.OC_SHARED.budget.daily === 6000 && st.campaigns.OC_LIFE.budget.lifetime === 100000 && st.campaigns.OC_SALES.sets.find(x => x.id === 'OS_WIN').daily_budget === 5000 && st.campaigns.OC_PAUSED.status === 'PAUSED');
await j('/__log?reset=1');
await SY.runResultsSync({ now: NOW });
ck('the next hourly read goes back only 7 days', (await logOf()).filter(r => /insights$/.test(r.path)).every(r => JSON.parse(r.query.time_range).since === SY.addDays(T, -7)));
ck('running it again changes no row (the same day is the same row)', (await S.listResults('OC_SALES', SY.addDays(T, -40))).length === rowsSales.length);
// resumable and deadline-aware
await j('/__log?reset=1');
const sd = await SY.syncAdopted({ now: NOW, deadline: Date.now() + 1000 });
ck('with the clock nearly out it reads nothing and says it stopped for time', sd.stopped === 'time' && sd.campaigns === 0 && (await logOf()).length === 0);
await j('/__mode?failInsights=1');
const sl = keep(await SY.syncAdopted({ now: NOW }));
ck('a rate limit stops the whole reading, in plain words, and still answers', sl.stopped === 'rate_limit' && /slow down/.test(sl.errors[0]?.error || '') && sl.errors.length >= 1);
ck('and the campaign says so, keeping what it knew', (await ST.readAdoptState()).campaigns[sl.errors[0].campaign].ok === false && (await ST.readAdoptState()).campaigns[sl.errors[0].campaign].sets.length >= 1);
await j('/__mode?failInsights=0'); await SY.runResultsSync({ now: NOW });
// real sales: Kit agrees with Meta's revenue for the tagged campaigns every day (a campaign tag is what matches them)
for (let d = 1; d <= 12; d++) for (const [tag, cents] of [['cyber-week-test', 9020], ['shared-test', 6000], ['life-test', 10000]]) await sales(tag, cents, SY.addDays(T, -d));
await fetch(`${SHEETS}/__leads?reset=1`); for (let d = 1; d <= 12; d++) await fetch(`${SHEETS}/__leads?add=1&utm=leads-test&count=1000&day=${SY.addDays(T, -d)}`);   // more quiz leads than Meta reports: they back Meta's number (real leads never lower a cost)
await SY.runResultsSync({ now: NOW });
st = await ST.readAdoptState();
ck('the page’s real-sales reading: tagged campaigns match, the untagged one is “Meta’s number only”', st.campaigns.OC_SALES.real7?.attributable === true && st.campaigns.OC_UNTAGGED.real7?.attributable === false && /no campaign tag/.test(st.campaigns.OC_UNTAGGED.real7.why) && st.campaigns.OC_SALES.real7.real_roas != null);

say('-- the track record now includes adopted campaigns (decisions made five days ago, judged from the synced results)');
const past = await R.runMorningRules({ now: plus(-5 * 24) });
ck('a run dated five days ago (before today’s) decides the same way from the same data: 8 would-haves', past.would === 8, `would ${past.would}`);
const ev = await AU.evaluateTrackRecord({ now: NOW });
const lg2 = (await ST.readAdoption(), (await S.peekRows('settings', { key: AU.LOG_KEY }, { limit: 1 }))[0].value.entries);
const mine = lg2.filter(e => nyOf(e.at) === SY.addDays(T, -5));
function nyOf(iso) { return SY.nyDate(new Date(iso)); }
ck('eight decisions were judged: five pauses are good calls, three raises held up (hand-worked)', mine.length === 8 && mine.filter(e => e.kind === 'pause' && e.eval?.label === 'good').length === 5 && mine.filter(e => e.kind === 'raise' && e.eval?.label === 'held_up').length === 3, JSON.stringify(mine.map(e => [e.subject.name, e.eval?.label])));
const tv = (await AU.autonomyView({ now: NOW })).steps;
ck('the track record cards count them (waiting + judged)', tv[0].track.n === 5 && tv[1].track.n === 3);

say('-- Recommend only: the same rules decide; Meta sees ZERO writes');
gate(true);   // the safety switch is ON at the mock, so only the modes can keep it quiet
await j('/__log?reset=1');
let run = keep(await R.runMorningRules({ now: NOW }));
ck('every adopted campaign was judged by the same function (the five judged ones; the paused one is noted)', run.campaigns.filter(c => c.adopted).length === 6 && /paused/.test(run.campaigns.find(c => c.id === 'OC_PAUSED').note), JSON.stringify(run.campaigns.map(c => [c.id, c.note])));
ck('Recommend only: zero writes at Meta', (await writes()).length === 0 && run.applied === 0);
ck('the steps are Recommend only too, so these are recorded as would-haves', run.would === 8 && run.recorded >= 8, `would ${run.would}`);
ck('OC_SALES: turn off the clearly losing set, raise the winner; the in-between and too-little ones stay', JSON.stringify(names(dec(run, 'OC_SALES'))) === JSON.stringify(['raise_budget:Winning', 'turn_off:Clearly losing']), JSON.stringify(names(dec(run, 'OC_SALES'))));
const lit = dec(run, 'OC_SALES').find(d => d.adset_name === 'Too little spend');
ck('too little spend: it stays on, and says how little it has spent', lit.kind === 'hold' && /only spent \$31/.test(lit.detail), lit.detail);
ck('the raise is 20%: $50 to $60 a day', dec(run, 'OC_SALES').find(d => d.kind === 'raise_budget').to.daily_budget_cents === 6000);
ck('untagged: turned off on Meta’s number, but its winner is NOT raised (“Meta’s number only”)', JSON.stringify(names(dec(run, 'OC_UNTAGGED'))) === JSON.stringify(['turn_off:Weak untagged']) && /Meta’s number only/.test(dec(run, 'OC_UNTAGGED').find(d => d.adset_name === 'Strong untagged').detail));
ck('shared budget: the weak ad set is turned off and the shared budget is raised once, for the whole campaign ($60 to $72)', JSON.stringify(names(dec(run, 'OC_SHARED'))) === JSON.stringify(['raise_budget:the whole campaign', 'turn_off:Shared two']) && dec(run, 'OC_SHARED').find(d => d.kind === 'raise_budget').to.daily_budget_cents === 7200, JSON.stringify(dec(run, 'OC_SHARED').map(d => [d.kind, d.adset_name])));
ck('lifetime budget: the winner is never raised (it says why), the loser is turned off', JSON.stringify(names(dec(run, 'OC_LIFE'))) === JSON.stringify(['turn_off:Lifetime loser']) && /lifetime budget/.test(dec(run, 'OC_LIFE').find(d => d.adset_name === 'Lifetime winner').detail));
ck('sign-ups: the cheap set is raised, the dear one turned off, the middling one stays (cost per lead)', JSON.stringify(names(dec(run, 'OC_LEADS'))) === JSON.stringify(['raise_budget:Cheap leads', 'turn_off:Dear leads']));
ck('an ad set that is already paused is left alone', !dec(run, 'OC_SALES').some(d => /Already paused/.test(d.adset_name)));
const log1 = (await S.listRows('actions', { campaign_id: 'OC_SALES' })).filter(x => x.by === 'rules');
ck('the history rows are keyed by the Meta ids and are dry runs with no Reverse', log1.length >= 2 && log1.every(x => x.dry_run && !x.reverse_to?.broken) && log1.some(x => x.adset_id === 'OS_LOSE' && x.kind === 'turn_off'));
const run1b = await R.runMorningRules({ now: NOW });
ck('the same morning again says nothing twice', run1b.recorded === 0 && run1b.would === 0, `recorded ${run1b.recorded} would ${run1b.would}`);

say('-- On: only campaigns that are On act; the locks, the kill switch, Make and the limits all apply');
const bumps = [];
for (const id of ['OC_SALES', 'OC_SHARED', 'OC_LIFE', 'OC_LEADS']) { await AD.setMode({ campaign: row(id), mode: 'on', who: 'Jake', confirm: true, log: lg }); bumps.push(id); }
for (const step of AU.STEP_IDS) await AU.setStepState({ step, state: 'on', who: 'Jake', confirm: true, log: lg });
await j('/__log?reset=1'); await setMake('AUTO');
let rn = await R.runMorningRules({ now: plus(-96) });
ck('Make on AUTO: Ops still decides (the 5 turn-offs; the raises wait on the pretend earlier days) but changes nothing (zero writes, all dry runs)', (await writes()).length === 0 && rn.applied === 0 && rn.would === 5 && !rn.locks.open && rn.campaigns.flatMap(c => c.decisions).filter(d => d.kind !== 'hold').every(d => d.dry_run), `applied ${rn.applied} would ${rn.would}`);
await setMake('RECOMMEND ONLY');
await AU.setKill({ on: true, who: 'Jake', log: lg });
rn = await R.runMorningRules({ now: D0 });
ck('the kill switch: On steps only recommend, zero writes', (await writes()).length === 0 && rn.applied === 0 && rn.would === 5);
await AU.setKill({ on: false, who: 'Jake', log: lg });
await AU.saveLimits({ step: 'pause_non_converters', values: { max_pauses_day: 2 }, who: 'Jake', log: lg });
rn = keep(await R.runMorningRules({ now: D0 }));
let w = await writes(), pausesDone = w.filter(x => x.body?.status === 'PAUSED'), raisesDone = w.filter(x => x.body?.daily_budget != null);
ck('the daily limit of 2 pauses applies to adopted campaigns: 2 pauses, the other 2 held; the raises go ahead', pausesDone.length === 2 && rn.held === 2 && raisesDone.length === 3, `pauses ${pausesDone.length} held ${rn.held} raises ${raisesDone.length}`);
await AU.saveLimits({ step: 'pause_non_converters', values: { max_pauses_day: 5 }, who: 'Jake', log: lg });
rn = keep(await R.runMorningRules({ now: D0 }));
w = await writes();
const target = x => x.path.replace(/^\//, ''), pauses = w.filter(x => x.body?.status === 'PAUSED').map(target).sort(), raises = w.filter(x => x.body?.daily_budget != null).map(x => `${target(x)}=${x.body.daily_budget}`).sort();
ck('exactly the expected ad sets were paused (the four in campaigns that are On), and the untagged campaign (Recommend only) was not touched', JSON.stringify(pauses) === JSON.stringify(['OD_DEAR', 'OH_TWO', 'OL_LOSE', 'OS_LOSE']), JSON.stringify(pauses));
ck('exactly the expected budgets were raised: the ad set $50 to $60, the shared campaign budget $60 to $72, the lead set $25 to $30', JSON.stringify(raises) === JSON.stringify(['OC_SHARED=7200', 'OD_CHEAP=3000', 'OS_WIN=6000']), JSON.stringify(raises));
ck('7 writes in all; none to the traffic, awareness, untagged or paused campaigns', w.length === 7 && !w.some(x => /OU_|OC_UNTAGGED|OC_TRAFFIC|OC_AWARE|OP_/.test(x.path)));
ck('the rest of the morning is quiet: nothing was repeated', (await R.runMorningRules({ now: D0 })).applied === 0 && (await writes()).length === 7);
const real = (await S.listRows('actions', { campaign_id: 'OC_SALES' })).filter(x => x.by === 'rules' && !x.dry_run);
ck('real changes are in the history keyed by the Meta id, with what Reverse puts back', real.length === 2 && real.every(x => x.reverse_to && x.adset_id) && real.find(x => x.kind === 'raise_budget').reverse_to.daily_budget_cents === 5000);
ck('the alerts about what really changed are plain (no number, no key)', rn.autonomy.alerts.every(al => !/\+\d{6,}/.test(al.body || '')), '');

say('-- Reverse and the human-reverse window');
const lm = await MAN.listChanges(D0);
const offAct = real.find(x => x.kind === 'turn_off'), raiseWin = real.find(x => x.kind === 'raise_budget');
ck('the changes made by the rules are listed with a Reverse button', lm.filter(x => x.can_reverse).length === 7 && lm.some(x => /adopt|Adopt/.test(x.detail)));
const rv = await MAN.reverseChange({ actionId: offAct.id, who: 'Jake' });
ck('Reverse puts the ad set back on, through the write gate', rv.ok && (await writes()).some(x => target(x) === 'OS_LOSE' && x.body.status === 'ACTIVE'), JSON.stringify(rv));
ck('Reverse twice does nothing more', (await MAN.reverseChange({ actionId: offAct.id, who: 'Jake' })).already === true);
await fetch(`${META}/__touch?id=OS_WIN&daily=7777`);
const rv2 = await MAN.reverseChange({ actionId: raiseWin.id, who: 'Jake' });
ck('Reverse is refused when the budget was changed again in Meta since', !rv2.ok && rv2.status === 409 && /changed again/.test(rv2.error), JSON.stringify(rv2));
await fetch(`${META}/__touch?id=OS_WIN&daily=6000`);
const cheap = (await S.listRows('actions', { campaign_id: 'OC_LEADS' })).find(x => x.kind === 'raise_budget' && !x.dry_run);
ck('Reverse puts a raised budget back ($30 to $25)', (await MAN.reverseChange({ actionId: cheap.id, who: 'Jake' })).ok && (await writes()).some(x => target(x) === 'OD_CHEAP' && Number(x.body.daily_budget) === 2500));

say('-- a day later: the 48-hour spacing and the “leave it alone after a person turns it back on” window');
const NOW1 = D1;
await SY.runResultsSync({ now: NOW1 });
const before = (await writes()).length;
const r24 = await R.runMorningRules({ now: NOW1 });
ck('+24 hours: nothing is written', (await writes()).length === before && r24.applied === 0, `applied ${r24.applied}`);
ck('the set a person turned back on is left alone for three days (and says so)', dec(r24, 'OC_SALES').some(d => d.adset_name === 'Clearly losing' && d.kind === 'hold' && /turned it back on/.test(d.detail)));
ck('the winner raised yesterday waits: “the rules wait 48 hours between steps”', dec(r24, 'OC_SALES').some(d => d.adset_name === 'Winning' && d.kind === 'hold' && /48 hours/.test(d.detail)), JSON.stringify(dec(r24, 'OC_SALES').map(d => d.detail)));
const NOW2 = D2;
await SY.runResultsSync({ now: NOW2 });
const b2 = (await writes()).length;
const r49 = keep(await R.runMorningRules({ now: NOW2 })), w2 = (await writes()).slice(b2);
ck('+49 hours: the winner is raised again ($60 to $72), the shared budget again ($72 to $86.40) and the lead set ($25 to $30); the reversed pause stays on hold', JSON.stringify(w2.filter(x => x.body?.daily_budget != null).map(x => `${target(x)}=${x.body.daily_budget}`).sort()) === JSON.stringify(['OC_SHARED=8640', 'OD_CHEAP=3000', 'OS_WIN=7200']) && !w2.some(x => x.body?.status), JSON.stringify(w2.map(x => [target(x), x.body])));

say('-- conflict refusal: Meta changed since Ops last looked');
await j('/__log?reset=1');
const man = await MAN.autoChange({ campaignId: 'OC_LEADS', targetId: 'OD_MID', what: 'raise', expectCents: 2500, toCents: 3000 });
await fetch(`${META}/__touch?id=OD_MID&daily=2800`);
const cf = await MAN.autoChange({ campaignId: 'OC_LEADS', targetId: 'OD_MID', what: 'raise', expectCents: 2500, toCents: 3000 });
ck('autoChange refuses when the budget in Meta is not what Ops last saw, and writes nothing', cf.state === 'hold' && /someone changed it in Meta/.test(cf.text) && (await writes()).filter(x => target(x) === 'OD_MID' && Number(x.body.daily_budget) === 3000).length === 1 && man.state === 'done', JSON.stringify(cf));
const wrong = await MAN.autoChange({ campaignId: 'OC_SALES', targetId: 'OD_MID', what: 'pause' });
ck('an ad set in a different campaign is refused', wrong.state === 'hold' && /no longer shows/.test(wrong.text));
gate(false);
const dry = await MAN.autoChange({ campaignId: 'OC_LEADS', targetId: 'OD_MID', what: 'pause' });
ck('with the safety switch off the write gate only records (dry)', dry.state === 'dry');
gate(true);

say('-- scope: the step may be limited to campaigns built in Ops');
await AU.setScope({ step: 'pause_non_converters', scope: 'ops_made', who: 'Jake', log: lg }); await AU.setScope({ step: 'scale_winners', scope: 'ops_made', who: 'Jake', log: lg });
const bs = (await writes()).length;
const rs = await R.runMorningRules({ now: plus(-20) });
ck('with both steps limited to campaigns built in Ops, adopted campaigns are not judged at all and nothing is written', rs.campaigns.length === 0 && (await writes()).length === bs);
ck('the choice is kept and shown (set by hand, so it no longer follows adoption)', (await AU.autonomyView({ now: NOW })).steps.every(s => s.scope === 'ops_made' && s.scope_set) && logged.some(l => /Where it acts/.test(l)));
await AU.setScope({ step: 'pause_non_converters', scope: 'all_campaigns', who: 'Jake', log: lg }); await AU.setScope({ step: 'scale_winners', scope: 'all_campaigns', who: 'Jake', log: lg });
let bsc = ''; try { await AU.setScope({ step: 'scale_winners', scope: 'nope', who: 'Jake', log: lg }); } catch (e) { bsc = e.message; }
ck('an unknown scope is refused', bsc.length > 0);

say('-- what the page shows for each campaign');
view = await AV.adoptionView({ now: NOW });
ck('each adopted campaign says what Ops would do today in words', row('OC_SALES') !== undefined && typeof view.rows.find(r => r.id === 'OC_SALES').would.text === 'string');
ck('the untagged campaign says “Meta’s number only”, the tagged one gives both numbers', /Meta’s number only/.test(view.rows.find(r => r.id === 'OC_UNTAGGED').adjusted.text) && /real sales say/.test(view.rows.find(r => r.id === 'OC_SALES').adjusted.text), JSON.stringify(view.rows.find(r => r.id === 'OC_SALES').adjusted));
ck('the account view marks each row: Under Ops’ rules', (await AA.accountView({ now: NOW })).rows.find(r => r.id === 'OC_SALES').under_ops === 'on' && (await AA.accountView({ now: NOW })).rows.find(r => r.id === 'OC_TRAFFIC').under_ops === 'none');

say('-- the Make comparison');
// the days Ops really ran are noted by the morning job; the Agent Log is made up for today, dated like Make writes it
const dayNow = SY.nyDate(NOW), ts = `${dayNow} 6:30`;
const header = ['Log ID', 'Timestamp', 'Ad Set ID', 'Ad Set', 'Campaign', 'Action', 'Status Before', 'Status After', 'Budget Before (cents)', 'Budget After (cents)', 'Reason', 'Reversed', 'Reversed At', 'Today’s changes (read by the daily digest — don’t edit)'];
const mrow = (n, id, name, act, reason, extra = {}) => [`L-${n}`, extra.ts || ts, id, name, extra.campaign || 'Some campaign', act, 'ACTIVE', act === 'PAUSE' ? 'PAUSED' : 'ACTIVE', '2500', act === 'PAUSE' ? '2500' : '3000', reason];
const rows = [header,
  mrow(1, 'OS_LOSE', 'Clearly losing', 'PAUSE', 'Auto: ROAS 0.60x on $90 spend, 4 sales, 0 leads, freq 1.2 (last 3 days)'),
  mrow(2, 'OU_LOSE', 'Weak untagged', 'PAUSE', 'Auto: ROAS 0.50x on $120 spend, 4 sales, 0 leads, freq 1.2 (last 3 days)'),
  mrow(3, 'OS_MID', 'In between', 'PAUSE', 'Auto: ROAS 1.35x on $60 spend, 4 sales, 0 leads, freq 1.2 (last 3 days)'),
  mrow(4, 'OU_WIN', 'Strong untagged', 'SCALE', 'Auto: ROAS 2.50x on $90 spend, 9 sales, 0 leads, freq 1.2 (last 3 days)'),
  mrow(5, 'OD_CHEAP', 'Cheap leads', 'PAUSE', 'Auto: ROAS 0.00x on $60 spend, 0 sales, 60 leads, freq 1.2 (last 3 days)'),
  mrow(6, '999000111', 'Somewhere else', 'PAUSE', 'Auto: ROAS 0.20x on $60 spend, 1 sales, 0 leads, freq 1.2 (last 3 days)'),
  mrow(7, 'OS_WIN', 'Winning', 'SCALE', 'Manual (Jake): ROAS 1.8x, 12 sales, 7 days'),
  mrow(8, 'OS_LOSE', 'Clearly losing', 'PAUSE', 'Auto: ROAS 0.60x on $90 spend', { ts: `${SY.addDays(dayNow, -3)} 6:30` }),
];
await fetch(`${SHEETS}/__setrows`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tab: 'Agent Log', rows }) });
const cmp = keep(await MK.makeComparison({ now: NOW, fresh: true }));
ck('Make’s mode and settings are read from the Ad Agent tab', cmp.mode === 'RECOMMEND ONLY' && cmp.settings.pause_below === 1.5 && cmp.settings.scale_at === 2 && cmp.settings.min_spend === 40 && cmp.settings.no_sale === 75 && cmp.settings.min_purchases === 3 && cmp.settings.days_between === 2, JSON.stringify(cmp.settings));
ck('the log is read by header name: 8 rows', cmp.log.ok && cmp.log.rows === 8);
const c = cmp.result;
// Hand-worked, for the morning of today: Ops decided: pause OS_LOSE, OU_LOSE (recommend), OH_TWO, OL_LOSE, OD_DEAR; raise OS_WIN, OC_SHARED, OD_CHEAP.   Make acted: pause OS_LOSE, OU_LOSE, OS_MID; scale OU_WIN; pause OD_CHEAP
ck('counts: 2 agree (both pause OS_LOSE and OU_LOSE), 2 Make only (OS_MID pause, OU_WIN scale), 1 different (OD_CHEAP: Make paused, Ops would raise), 5 Ops only', c.counts.agree === 2 && c.counts.make_only === 2 && c.counts.different === 1 && c.counts.ops_only === 5 && c.total === 10, JSON.stringify(c.counts));
ck('the agreement rate over the last 14 days is 20%', c.rate === 20 && c.window.days === 14);
ck('left out, with their counts: one ad set Ops does not look after and one day from before the campaign was adopted, and one change a person made by hand', c.not_compared.manual === 1 && c.not_compared.not_under_ops === 2, JSON.stringify(c.not_compared));
const df = id => c.differences.find(x => x.adset_id === id);
ck('Make only, in the gap between the lines: “Make pauses below 1.5×, Ops below 1.2×”', df('OS_MID').kind === 'make_only' && /Make pauses below 1\.5×, Ops below 1\.2×/.test(df('OS_MID').why) && /1\.35×/.test(df('OS_MID').why), df('OS_MID')?.why);
ck('Make only, a raise Ops held: names the real-sales reason, not a claim about who is right', df('OU_WIN').kind === 'make_only' && /Ops did not raise/.test(df('OU_WIN').why) && !/\b(wrong|correct|better|worse)\b/i.test(JSON.stringify(c.differences)));
ck('Ops only, a raise between the lines: “Ops raises from 1.5×, Make waits for 2×”', df('OS_WIN').kind === 'ops_only' && /Ops raises from 1\.5×, Make waits for 2×/.test(df('OS_WIN').why), df('OS_WIN')?.why);
ck('different action: both numbers are shown', df('OD_CHEAP').kind === 'different' && /Make paused it/.test(df('OD_CHEAP').make.text) && /raised it/.test(df('OD_CHEAP').ops.text));
ck('Ops only, a pause Make did not make: the minimum and the no-sale cutoff are named', /\$40/.test(df('OH_TWO').why) && /\$75/.test(df('OH_TWO').why));
ck('the next-step note for AUTO and for RECOMMEND ONLY', MK.modeNote('AUTO') === 'Make’s Ad Agent is on AUTO: Ops will not act. To hand over: set Make’s mode to RECOMMEND ONLY, then choose Ops in Settings › Morning rules.' && /RECOMMEND ONLY: it only suggests/.test(cmp.note));
await setMake('AUTO'); ck('Make on AUTO is said plainly with the hand-over note', (await MK.makeComparison({ now: NOW, fresh: true })).mode === 'AUTO' && /hand over/.test((await MK.makeComparison({ now: NOW, fresh: true })).note)); await setMake('RECOMMEND ONLY');
// the pure rules, with their own oracle (a day Ops did not run, a step that was Off, uncovered ad sets)
const settings = MK.parseSettings([['Pause below ROAS', '1.5'], ['Scale at ROAS', '2'], ['Min spend before judging ($)', '40'], ['No-sale cutoff spend ($)', '75'], ['Min purchases before scaling', '3'], ['Days between budget raises', '2'], ['Mode (AUTO or RECOMMEND ONLY)', 'AUTO']]);
const mk = (day, id, kind, roas) => ({ day, id, name: id, campaign: 'c', kind, action: kind, by: 'agent', roas, spend: 90, reason: '' });
const d0 = '2026-11-20', d1 = '2026-11-21', d2 = '2026-11-22', d3 = '2026-11-23';
const pure = MK.compare({ today: d3, make: [mk(d0, 'A', 'pause', 1.3), mk(d1, 'A', 'pause', 1.3), mk(d2, 'B', 'raise', 2.2), mk(d3, 'C', 'pause', 0.5)],
  ops: { entries: [{ at: `${d1}T17:00:00Z`, step: 'pause_non_converters', kind: 'pause', outcome: 'would', subject: { type: 'adset', meta_id: 'A', name: 'A' }, basis: { value: 1.3 } }, { at: `${d2}T17:00:00Z`, step: 'scale_winners', kind: 'raise', outcome: 'applied', subject: { type: 'adset', meta_id: 'B', name: 'B' }, basis: { value: 2.2 } }],
    runs: { [d1]: { modes: { pause_non_converters: 'recommend', scale_winners: 'recommend' } }, [d2]: { modes: { pause_non_converters: 'recommend', scale_winners: 'recommend' } }, [d3]: { modes: { pause_non_converters: 'off', scale_winners: 'on' } } },
    covered: new Map([['A', { from: d0, rule: {} }], ['B', { from: d0, rule: {} }], ['C', { from: d0, rule: {} }]]) }, settings });
ck('a day Ops did not run is not counted; a Make pause on a day the pause step was Off is not counted; the rest agree', pure.counts.agree === 2 && pure.total === 2 && pure.not_compared.ops_did_not_run === 1 && pure.not_compared.step_off === 1 && pure.rate === 100, JSON.stringify(pure));
// unreadable log
await fetch(`${SHEETS}/__tab?name=Agent%20Log&gone=1`);
const un = await MK.makeComparison({ now: NOW, fresh: true });
ck('the log can’t be read: it says so plainly and still shows Make’s mode and note', un.log.ok === false && /couldn’t read the Agent Log/.test(un.log.note) && un.result === null && un.mode === 'RECOMMEND ONLY' && un.note.length > 10, JSON.stringify(un.log));
await fetch(`${SHEETS}/__tab?name=Agent%20Log&gone=0`);
await fetch(`${SHEETS}/__setrows`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tab: 'Agent Log', rows: [['Foo', 'Bar'], ['1', '2']] }) });
ck('a log whose columns have changed is said plainly too', (await MK.makeComparison({ now: NOW, fresh: true })).log.note.includes('Ad Set ID'));

say('-- the mode cell is found on the real layout (label "Mode (AUTO or RECOMMEND ONLY)")');
ck('Make’s mode is read from a label that starts with “Mode”', (await R.makeAgentMode({ fresh: true })).mode === 'RECOMMEND ONLY');

say('-- nothing secret anywhere');
const blob = out.join('\n') + answers.join('\n') + JSON.stringify(await AU.autonomyView({ now: NOW })) + JSON.stringify(view) + JSON.stringify(cmp);
ck('no key and no phone number in anything printed, answered or shown', !blob.includes(TOKEN) && !/\+\d[\d ()-]{8,}/.test(blob));
const logS = JSON.stringify(logged);
ck('the Change Log lines carry no key or number', !logS.includes(TOKEN) && !/\+\d[\d ()-]{8,}/.test(logS));
console.log(bad ? `\n${bad} FAILED` : '\nall ok');
process.exit(bad ? 1 : 0);
