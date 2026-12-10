// Ads › Live, "Add an ad set" (lib/ops/adsnewset.js) in node, on an in-process Postgres (PGlite) and the Meta mock (:4556, the 'account' world). `source env.sh`, run.sh running.
// Nothing real: Meta is the mock, the database is PGlite.
//   - by hand: who (a library audience, interests, a saved audience; retired and empty refused), where and ages, the budget limits, a starting budget, placements copied
//   - the form's options for a campaign: its ad sets with their ads, the library, saved audiences, the budget on the campaign or not; a campaign made in Ops refused
//   - with live changes off: recorded only, nothing sent to Meta
//   - with them on (at the mock): the ad set made PAUSED like its source (goal, conversion event, placements) with the new people, its ads copied and switched on, then started;
//     the history row, shown at once in the saved look, Reverse pauses it; new interests land in the library as Not tested
//   - refused: a stale page, an ad set from another campaign, a budget over the ceiling, a budget under a campaign that holds it, a name already used, Meta saying no part-way
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (process.env.META_ADS_BASE !== 'http://localhost:4556') { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
const MT = 'http://localhost:4556';
await fetch(`${MT}/__reset`);
const N = await import('../../lib/ops/adsnewset.js'), M = await import('../../lib/ops/adsmanual.js'), A = await import('../../lib/ops/adsaccount.js'), S = await import('../../lib/ops/adsstore.js'), MA = await import('../../lib/ops/meta-ads.js');
const log = async () => (await (await fetch(`${MT}/__log`)).json()).requests;
const writes = async () => (await log()).filter(r => r.write);

// ---- By hand
const lib = { id: 'aud_1', name: 'Tantra readers', standing: 'Proven', meta_settings: { targeting: { geo_locations: { countries: ['US'] }, flexible_spec: [{ interests: [{ id: '6003000000009', name: 'Tantra' }] }] } } };
let w = N.whoOf({ kind: 'library', id: 'aud_1' }, { lib });
ck('a library audience brings its people, not its old place', w.targeting.flexible_spec?.[0].interests[0].name === 'Tantra' && !w.targeting.geo_locations && w.name === 'Tantra readers');
ck('a retired one is refused, saying why', /retired/.test(N.whoOf({ kind: 'library', id: 'x' }, { lib: { ...lib, standing: 'Retired' } }).error || ''));
ck('one with no Meta settings is refused', /no Meta settings/.test(N.whoOf({ kind: 'library' }, { lib: { ...lib, meta_settings: {} } }).error || ''));
w = N.whoOf({ kind: 'interests', items: [{ id: '6003107902433', name: 'Meditation' }, { id: '6003107902433', name: 'Meditation' }, { id: '6003012297772', name: 'Yoga' }] });
ck('interests: any of them, each once, named after them', w.targeting.flexible_spec[0].interests.length === 2 && w.name === 'Interests · Meditation, Yoga');
ck('interests: none, too many, or a made-up id are refused', !!N.whoOf({ kind: 'interests', items: [] }).error && !!N.whoOf({ kind: 'interests', items: Array.from({ length: 11 }, (_, i) => ({ id: String(6003000000000 + i), name: 'x' })) }).error && !!N.whoOf({ kind: 'interests', items: [{ id: '../act_1', name: 'x' }] }).error);
ck('a saved audience must be one Meta has', N.whoOf({ kind: 'saved', id: 'ca_1' }, { saved: [{ id: 'ca_1', name: 'Past buyers' }] }).targeting.custom_audiences[0].id === 'ca_1' && !!N.whoOf({ kind: 'saved', id: 'ca_2' }, { saved: [{ id: 'ca_1' }] }).error);
ck('nothing picked is refused', !!N.whoOf(null).error);
ck('place: countries from the list, ages 18–65 youngest first', N.placeOf({ countries: ['US', 'GB'], age_min: 30, age_max: 60 }).geo_locations.countries.join() === 'US,GB' && !!N.placeOf({ countries: [], age_min: 30, age_max: 60 }).error && !!N.placeOf({ countries: ['XX'], age_min: 30, age_max: 60 }).error && !!N.placeOf({ countries: ['US'], age_min: 60, age_max: 30 }).error && !!N.placeOf({ countries: ['US'], age_min: 16, age_max: 30 }).error);
const t = N.targetingOf(N.whoOf({ kind: 'saved', id: 'c' }, { saved: [{ id: 'c' }] }), N.placeOf({ countries: ['US'], age_min: 30, age_max: 60 }), { publisher_platforms: ['instagram'], flexible_spec: [{ interests: [{ id: 'old' }] }] });
ck('the targeting: the new people and place, the source’s placements, none of the source’s people', t.custom_audiences && t.publisher_platforms[0] === 'instagram' && !t.flexible_spec && t.age_min === 30);
ck('budget: dollars, at least $1, at most $60; none of its own under a campaign budget', N.budgetOf(false, '25').cents === 2500 && !!N.budgetOf(false, '61').error && !!N.budgetOf(false, '0.5').error && !!N.budgetOf(false, 'lots').error && N.budgetOf(true, '999').cents === 0);
ck('a starting budget: the middle running one, inside the limits; $20 with nothing to go by', N.startingBudget([{ status: 'ACTIVE', daily_budget: '1000' }, { status: 'ACTIVE', daily_budget: '3000' }, { status: 'PAUSED', daily_budget: '9000' }]) === 1000 && N.startingBudget([{ status: 'ACTIVE', daily_budget: '9000' }]) === 6000 && N.startingBudget([]) === 2000);

// ---- The account world
Object.assign(process.env, { META_ADS_TOKEN: 'mock-ads-token-newset-test', META_AD_ACCOUNT_ID: 'act_MOCK1' }); delete process.env.META_ADS_LIVE;
await fetch(`${MT}/__world?name=account`);
await S.ensureAdsTables();
await S.createRow('audiences', { name: 'Kali devotees', standing: 'Proven', tags: ['kali'], meta_settings: { targeting: { flexible_spec: [{ interests: [{ id: '6003000000042', name: 'Kali' }] }] } }, best_result: { roas: 2.8 } });
await S.createRow('audiences', { name: 'Old broad', standing: 'Retired', tags: ['kali'], meta_settings: { targeting: { flexible_spec: [{ interests: [{ id: '6003000000043', name: 'Broad' }] }] } } });
const kali = (await S.listRows('audiences')).find(a => a.name === 'Kali devotees');
A.forgetAccountCache();
const t0 = new Date();
await A.saveFromWatch({ account: { ok: true, timezone_name: 'America/New_York' }, campaigns: await MA.listAllCampaigns(), adsets: await MA.listAllAdSets(), tz: 'America/New_York', today: t0.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) }).catch(e => console.log('(save look)', e.message));

let o = await N.newAdSetOptions('W_SETS');
ck('the form: the campaign’s ad sets, each with its two ads', o.ok && o.sources.length === 2 && o.sources.every(s => s.ads === 2), JSON.stringify(o).slice(0, 300));
ck('the form: copies from a running one by default; place from it', o.source === 'as_W_SETS_1' && o.place.countries.join() === 'US,GB' && o.place.age_min === 28);
ck('the form: the library, Kali first, nothing retired', o.library[0]?.name === 'Kali devotees' && !o.library.some(a => a.name === 'Old broad'));
ck('the form: Meta’s saved audiences', o.saved.some(a => a.id === 'ca_buyers1') && o.saved.some(a => a.kind === 'LOOKALIKE'));
ck('the form: the budget on the ad sets, starting at the middle one', o.budget.on_campaign === false && o.budget.start_cents === 500 && o.budget.ceiling_cents === 6000);
ck('the form: the page remembers what it saw', o.seen.status === 'ACTIVE' && o.seen.adsets.join() === 'as_W_SETS_1,as_W_SETS_2');
const oc = await N.newAdSetOptions('W_OPEN');
ck('a campaign that holds the budget: the new ad set shares it', oc.ok && oc.budget.on_campaign === true && oc.budget.start_cents === 0);
ck('a campaign made in Ops is refused (it has its own page)', (await S.createRow('campaigns', { name: 'Ops built: Kali', meta_campaign_id: 'w_ops' }).then(() => N.newAdSetOptions('w_ops'))).status === 409);
ck('an archived campaign is refused', (await N.newAdSetOptions('W_ARCH')).status === 409);
ck('a campaign whose end date has passed is refused', /has ended/.test((await N.newAdSetOptions('W_PAST')).error || ''));
ck('a made-up id is refused', (await N.newAdSetOptions('../act_x')).status === 400);
const fi = await N.findInterests('medit');
ck('interest search: Meta’s answer, ids that are numbers', fi.ok && fi.interests[0].name === 'Meditation' && fi.interests.every(i => /^\d+$/.test(i.id)));
ck('interest search: one letter is refused', (await N.findInterests('m')).status === 400);

// ---- Live changes off: recorded only
const body = (x = {}) => ({ campaign: 'W_SETS', source: 'as_W_SETS_1', audience: { kind: 'library', id: kali.id }, countries: ['US', 'CA'], age_min: 30, age_max: 60, dollars: '15', name: '', start: true, seen: o.seen, ...x });
await fetch(`${MT}/__log?reset=1`);
let r = await N.addAdSet(body(), 'Jacob Kyle');
ck('switch off: recorded only, and says what would be made', r.ok && r.dryRun && /Kali devotees/.test(r.message) && /\$15 a day/.test(r.message) && /2 ads copied/.test(r.message), JSON.stringify(r));
ck('switch off: nothing written to Meta', (await writes()).length === 0);
let hist = (await M.listChanges()).find(a => a.kind === 'meta_adset_new');
ck('switch off: in the changes as Recorded only, no Reverse', hist && hist.dry_run && !hist.can_reverse);

// ---- Refusals (switch off: they stop before any write)
ck('a stale page is refused', (await N.addAdSet(body({ seen: { status: 'ACTIVE', adsets: ['as_W_SETS_1'] } }), 'J')).status === 409);
ck('an ad set from another campaign is refused', (await N.addAdSet(body({ source: 'as_W_OK1' }), 'J')).status === 400);
ck('over the $60 ceiling is refused', /ceiling/.test((await N.addAdSet(body({ dollars: '80' }), 'J')).error || ''));
ck('a name already used in the campaign is refused', (await N.addAdSet(body({ name: 'Ad set of Quiet evergreen (budget on its ad sets) 2' }), 'J')).status === 409);
ck('no countries is refused', (await N.addAdSet(body({ countries: [] }), 'J')).status === 400);
ck('still nothing written to Meta', (await writes()).length === 0);

// ---- Live changes on (at the mock)
process.env.META_ADS_LIVE = 'live';
await fetch(`${MT}/__log?reset=1`);
r = await N.addAdSet(body({ audience: { kind: 'interests', items: [{ id: '6003107902433', name: 'Meditation' }] }, name: 'Meditators 30–60' }), 'Jacob Kyle');
ck('switch on: made, and says it is running', r.ok && !r.dryRun && /Added: “Meditators 30–60”/.test(r.message) && /running/.test(r.message), JSON.stringify(r));
const w1 = await writes(), mk = w1.find(x => /adsets$/.test(x.path)), b = mk?.body || {};
ck('the ad set was made PAUSED, in this campaign, with its own $15 a day', mk && b.status === 'PAUSED' && b.campaign_id === 'W_SETS' && b.daily_budget === '1500');
ck('set up like its source: goal, conversion event, bidding', b.optimization_goal === 'OFFSITE_CONVERSIONS' && b.promoted_object?.custom_event_type === 'PURCHASE' && b.promoted_object?.pixel_id === 'PIX1' && b.bid_strategy === 'LOWEST_COST_WITHOUT_CAP');
ck('the new people and place, the source’s placements, not the source’s old interest', b.targeting?.flexible_spec?.[0]?.interests?.[0]?.name === 'Meditation' && b.targeting.geo_locations.countries.join() === 'US,CA' && b.targeting.age_min === 30 && b.targeting.instagram_positions?.join() === 'stream,story' && !JSON.stringify(b.targeting).includes('Old interest'));
const adsMade = w1.filter(x => /\/ads$/.test(x.path));
ck('both ads copied, made PAUSED with the source’s creatives', adsMade.length === 2 && adsMade.every(x => x.body.status === 'PAUSED' && x.body.adset_id === r.adset_id) && adsMade.map(x => x.body.creative.creative_id).sort().join() === 'cr_as_W_SETS_1_1,cr_as_W_SETS_1_2');
const ons = w1.filter(x => x.body?.status === 'ACTIVE' && !/\//.test(x.path));
ck('then the two ads and the ad set switched on, the ad set last', ons.length === 3 && ons[2].path === r.adset_id);
ck('the key only went to Meta as a header', (await log()).every(x => !x.tokenInUrl));
hist = (await M.listChanges()).find(a => a.kind === 'meta_adset_new' && !a.dry_run);
ck('in the changes, with a Reverse button', hist && hist.can_reverse && /Meditators 30–60/.test(hist.detail));
const look = await A.savedLook({ now: new Date() });
ck('the saved look shows it at once (numbers come with the next hourly check)', (look?.adsets?.data || []).some(x => x.id === r.adset_id && x.status === 'ACTIVE'));
ck('the new interest is in the library as Not tested', (await S.listRows('audiences')).some(a => a.name === 'Interests · Meditation' && a.standing === 'Not tested'));
const rv = await M.reverseChange({ actionId: hist.id, who: 'Jacob Kyle' });
ck('Reverse pauses the new ad set', rv.ok && /paused/.test(rv.message) && (await writes()).some(x => x.path === r.adset_id && x.body.status === 'PAUSED'), JSON.stringify(rv));

// a campaign that holds the budget: no budget or bid strategy on the ad set; left paused
await fetch(`${MT}/__log?reset=1`);
const oc2 = await N.newAdSetOptions('W_OPEN');
r = await N.addAdSet({ campaign: 'W_OPEN', source: oc2.source, audience: { kind: 'saved', id: 'ca_buyers1' }, countries: ['US'], age_min: 25, age_max: 65, dollars: '', start: false, seen: oc2.seen }, 'Jacob Kyle');
const b2 = (await writes()).find(x => /adsets$/.test(x.path))?.body || {};
ck('under a campaign budget: made with no budget or bid strategy of its own, saved audience as its people', r.ok && !b2.daily_budget && !b2.bid_strategy && b2.targeting?.custom_audiences?.[0]?.id === 'ca_buyers1', JSON.stringify(r));
ck('left paused when asked, and says how to start it', /paused: press Resume/.test(r.message) && !(await writes()).some(x => x.path === r.adset_id && x.body.status === 'ACTIVE'));
ck('a paused one has no Reverse (nothing is running)', !(await M.listChanges()).find(a => a.detail.includes('Past buyers'))?.can_reverse);

// Meta says no part-way: what was made stays paused and the person is told
const o3 = await N.newAdSetOptions('W_SETS');
await fetch(`${MT}/__mode?failActivate=1`);
r = await N.addAdSet(body({ seen: o3.seen, name: 'Half made', audience: { kind: 'library', id: kali.id } }), 'Jacob Kyle');
await fetch(`${MT}/__mode?failActivate=0`);
ck('Meta refusing to switch on: told exactly what is there, left paused', !r.ok && r.status === 502 && /“Half made” was made/.test(r.error) && /paused/.test(r.error), JSON.stringify(r));
ck('and it is in the changes as one that did not go through, with no Reverse', (await M.listChanges()).some(a => /Half made/.test(a.detail) && a.failed && !a.can_reverse));
delete process.env.META_ADS_LIVE;

console.log(bad ? `${bad} failed` : 'ads add an ad set: all checks passed'); process.exit(bad ? 1 : 0);
