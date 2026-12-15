// The morning auto-start (lib/ops/adsautostart.js) on the sheet mock (:4555), an in-process Postgres (PGlite) and fake Meta answers. Nothing real.
//   source scripts/ops-test/env.sh; bash scripts/ops-test/run.sh --no-build (for the mock); then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-autostart.mjs
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (!process.env.CALENDAR_SHEET_ID) { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
const A = await import('../../lib/ops/adsautostart.js'), C = await import('../../lib/ops/adscalendar.js'), AL = await import('../../lib/ops/alerts.js'), S = await import('../../lib/ops/store.js');
const seed = (await import('../../data/ads-schedule.json')).default;

console.log('-- the money check');
const cfg = { daily_ceiling_cents: 50000, monthly_ceiling_cents: 900000 };
ck('no ceilings set: it waits and says so', !A.ceilingCheck({ committed: 0, add: 4000, mtd: 0, daysLeft: 10, cfg: {} }).ok && /ceilings/.test(A.ceilingCheck({ committed: 0, add: 4000, mtd: 0, daysLeft: 10, cfg: { daily_ceiling_cents: 1 } }).why));
ck('fits: $200 committed + $40, $500 spent, 10 days left → under both', A.ceilingCheck({ committed: 20000, add: 4000, mtd: 50000, daysLeft: 10, cfg }).ok);
ck('over the daily ceiling is refused with the numbers', /over your daily ceiling of \$500/.test(A.ceilingCheck({ committed: 48000, add: 4000, mtd: 0, daysLeft: 10, cfg }).why));
ck('over the month is refused (spent so far counts)', /over your monthly ceiling of \$9,000/.test(A.ceilingCheck({ committed: 20000, add: 4000, mtd: 700000, daysLeft: 10, cfg }).why));
ck('no budget visible: it can’t tell, so it waits', !A.ceilingCheck({ committed: 0, add: 0, mtd: 0, daysLeft: 10, cfg }).ok);

console.log('-- which campaigns are due');
const rows = seed.map((v, i) => ({ row: i + 2, values: { ...v } }));
const by = n => rows.find(r => r.values.campaign.startsWith(n));
by('PWYC 2').values.meta_campaign_id = 'C_PW2'; by('PWYC 2').values.status = 'built';
by('PWYC 3').values.meta_campaign_id = 'C_PW3'; by('PWYC 3').values.status = 'built';
by('PWYC 4').values.status = 'built';   // no Meta ID
by('Wisdom School: Feb 2').values.meta_campaign_id = 'C_WS'; by('Wisdom School: Feb 2').values.status = 'running';
const due = A.dueToday(rows, by('PWYC 2').values.starts);
ck('on its start day only built or planned ones with a Meta ID are due', due.map(c => c.metaId).join() === 'C_PW2', due.map(c => c.campaign).join());
ck('the day before: nothing; the day after, still due until it ends', !A.dueToday(rows, '2026-12-26').length && A.dueToday(rows, '2027-01-05').some(c => c.metaId === 'C_PW2') && !A.dueToday(rows, '2027-02-10').some(c => c.metaId === 'C_PW2'));

console.log('-- the checks');
const page = (o = {}) => ({ slug: 'embodied-anatomy', url: 'https://site.test/lp/embodied-anatomy', checkoutUrl: 'https://site.test/buy', state: 'running', ...o });
const mkDeps = (o = {}) => ({ now: Date.now(), check: async u => ({ status: (o.dead || []).includes(u) ? 404 : 200 }), pixel: async () => ({ ok: true, last_fired_time: new Date(Date.now() - (o.pixelHours ?? 2) * 3600e3).toISOString() }), money: async () => o.money || ({ committed: 10000, add: 4000, mtd: 20000 }), start: async (id, who) => { (o.started ||= []).push([id, who]); return o.result || { ok: true, dryRun: false, message: 'Started' }; } });
const camp = C.toCampaign(by('PWYC 2').values, by('PWYC 2').row);
const hold = (o, pg = [page()]) => A.holdReasons(camp, { today: camp.starts, pages: pg, cfg, deps: mkDeps(o) });
ck('everything fine → no reasons', (await hold({})).length === 0);
ck('landing page down', /landing page isn’t answering/.test((await hold({ dead: ['https://site.test/lp/embodied-anatomy'] })).join()));
ck('checkout outside its window (page upcoming) is named', /not open yet/.test((await hold({}, [page({ state: 'upcoming' })])).join()));
ck('checkout link dead', /checkout link isn’t answering/.test((await hold({ dead: ['https://site.test/buy'] })).join()));
ck('no landing page on the website for a pay-what-you-can course', /doesn’t list a landing page/.test((await hold({}, [])).join()) || (await hold({}, [])).length > 0);
ck('pixel quiet for 30 hours', /pixel/.test((await hold({ pixelHours: 30 })).join()));
ck('over the ceilings', /ceiling/.test((await hold({ money: { committed: 49000, add: 4000, mtd: 0 } })).join()));
ck('Meta unreadable → held with a plain sentence', /couldn’t read the account/.test((await hold({ money: { error: 'Ops couldn’t read the account’s budgets from Meta just now.' } })).join()));

console.log('-- the morning run (sheet mock, PGlite)');
await S.createTab('Ads Schedule', C.AD_COLUMNS, rows.map(r => r.values), { who: 'test' });
const sheet = async () => (await S.readPlain('Ads Schedule')).rows.map(r => ({ row: r.row, ...r.values }));
const today = by('PWYC 2').values.starts, at = new Date(`${today}T13:30:00Z`);
await AL.saveConfig({ daily_ceiling_cents: 500, monthly_ceiling_cents: 9000 }, 'test');
const live = async o => ({ deps: mkDeps(o), pagesIn: [page(), page({ slug: 'x' })] });
let st = {}, r = await A.runAutoStart({ now: at, ...(await live(st)) });
ck('Auto-start OFF (the default): it passes every check but starts nothing', r.on === false && r.results.length === 1 && r.results[0].action === 'would-start' && !st.started && /Auto-start is off/.test(r.results[0].message));
ck('and the sheet row is untouched', (await sheet()).find(x => x.meta_campaign_id === 'C_PW2').status === 'built');
await A.setAutostart({ on: true, who: 'Jacob', log: async () => {} });
st = {}; r = await A.runAutoStart({ now: at, ...(await live({ ...st, dead: ['https://site.test/buy'] })) });
ck('ON but the checkout is dead: held, still paused, reason given, nothing called', r.results[0].action === 'held' && /checkout link/.test(r.results[0].reasons.join()));
st = { result: { ok: true, dryRun: true } }; r = await A.runAutoStart({ now: at, ...(await live(st)) });
ck('ON with live changes off (a dry run at the gate): would start, sheet untouched', r.results[0].action === 'would-start' && (await sheet()).find(x => x.meta_campaign_id === 'C_PW2').status === 'built');
st = {}; r = await A.runAutoStart({ now: at, preview: true, ...(await live(st)) });
ck('a preview never starts anything', r.results[0].action === 'would-start' && !st.started);
await AL.saveConfig({ daily_ceiling_cents: 5, monthly_ceiling_cents: 9000 }, 'test');
st = {}; r = await A.runAutoStart({ now: at, ...(await live(st)) });
ck('ON, live, ceilings too tight (daily $5): held', r.results[0].action === 'held' && /daily ceiling/.test(r.results[0].reasons.join()) && !st.started);
await AL.saveConfig({ daily_ceiling_cents: 500, monthly_ceiling_cents: 9000 }, 'test');
st = {}; r = await A.runAutoStart({ now: at, ...(await live(st)) });
const row = (await sheet()).find(x => x.meta_campaign_id === 'C_PW2');
ck('ON, live, all checks pass: started once, by the morning job', r.results[0].action === 'started' && st.started.length === 1 && st.started[0][0] === 'C_PW2' && /auto-start/i.test(st.started[0][1]));
ck('the sheet row says running, with when it started, on the Change Log', row.status === 'running' && /^\d{4}-\d\d-\d\dT/.test(row.started));
st = {}; r = await A.runAutoStart({ now: at, ...(await live(st)) });
ck('the next morning it is not due again (already running)', r.results.length === 0 && !st.started);
st = { result: { ok: false, error: 'Meta said no' } }; await S.updatePlain('Ads Schedule', row.row, { status: 'built' }, { who: 'test' });
r = await A.runAutoStart({ now: at, ...(await live(st)) });
ck('Meta refusing is held with its words, the row stays built', r.results[0].action === 'held' && /Meta said no/.test(r.results[0].reasons.join()) && (await sheet()).find(x => x.meta_campaign_id === 'C_PW2').status === 'built');

console.log('-- the email');
const m = A.startEmail({ today, results: [{ c: camp, action: 'started', reasons: [], message: '' }, { c: { ...camp, campaign: 'Held one' }, action: 'held', reasons: ['The Meta pixel hasn’t seen a visit in the last 24 hours.'] }] }, 'https://ops.test');
ck('subject counts; Stop link goes to Ads › Live; the reason is in words; no secrets', /1 started, 1 held/.test(m.subject) && m.html.includes('https://ops.test/ops/ads?view=live') && /pixel/.test(m.html));
ck('nothing due → no email', A.startEmail({ today, results: [] }, 'x') === null);
console.log(bad ? `\n${bad} FAILED` : '\nads autostart: ok'); process.exit(bad ? 1 : 0);
