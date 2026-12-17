// The day-8 fail-early rule: the pure rules (lib/ops/adsfail.js) and the check + approval (lib/ops/adsproposals.js) on the sheet mock (:4555) with fake Meta answers. Nothing real.
//   source scripts/ops-test/env.sh; MOCK_META=ready bash scripts/ops-test/run.sh --no-build (for the mock); then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-failearly.mjs
process.removeAllListeners('warning');
process.env.META_ADS_TOKEN ||= 'mock-token';   // only so Meta counts as connected; the fake answers below mean nothing is ever asked
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (!process.env.CALENDAR_SHEET_ID) { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
const F = await import('../../lib/ops/adsfail.js'), P = await import('../../lib/ops/adsproposals.js'), C = await import('../../lib/ops/adscalendar.js'), S = await import('../../lib/ops/store.js');
const seed = (await import('../../data/ads-schedule.json')).default, wseed = (await import('../../data/pwyc-windows.json')).default;

console.log('-- the rules');
const run = (c, today) => F.dayEightDue(C.toCampaign({ kind: 'pwyc', status: 'running', ...c }, 2), today);
ck('due from the 8th morning (start + 7), not before', !run({ starts: '2026-12-27', ends: '2027-01-09' }, '2027-01-02') && run({ starts: '2026-12-27', ends: '2027-01-09' }, '2027-01-03'));
ck('not after it ended, not when paused, not for other kinds', !run({ starts: '2026-12-27', ends: '2027-01-09' }, '2027-01-12') && !run({ starts: '2026-12-27', status: 'planned' }, '2027-01-05') && !F.dayEightDue(C.toCampaign({ kind: 'wisdom', status: 'running', starts: '2026-12-27' }, 2), '2027-01-05'));
const sets = s => s.map(status => ({ status }));
ck('every ad set paused fails it', F.judge({ adsets: sets(['PAUSED', 'CAMPAIGN_PAUSED']), insights: { spend: 10, value: 50 } }).failed);
ck('$80 spent, 1.1× fails it, and says so', /1\.10× on \$80/.test(F.judge({ adsets: sets(['ACTIVE']), insights: { spend: 80, value: 88 } }).why) && F.judge({ adsets: sets(['ACTIVE']), insights: { spend: 80, value: 88 } }).failed);
ck('$80 spent, 1.2× passes (the line is under 1.2×)', !F.judge({ adsets: sets(['ACTIVE']), insights: { spend: 80, value: 96 } }).failed);
ck('under $75 spent is too early to judge, whatever the return', !F.judge({ adsets: sets(['ACTIVE']), insights: { spend: 60, value: 0 } }).failed);
ck('a moment keeps its New York clock time across the March change', F.shiftMoment('2027-03-16T00:00:00-0400', -7) === '2027-03-09T05:00:00.000Z' && F.shiftMoment('2027-03-10T00:00:00-0500', -7) === '2027-03-03T05:00:00.000Z');

console.log('-- the plan');
const rows = seed.map((v, i) => ({ row: i + 2, values: { ...v } }));
const pw = rows.filter(r => r.values.kind === 'pwyc').sort((a, b) => a.values.starts.localeCompare(b.values.starts));
pw[0].values.status = 'running'; pw[0].values.meta_campaign_id = 'C_PW1';
pw.slice(1).forEach((r, i) => { r.values.status = 'built'; r.values.meta_campaign_id = `C_PW${i + 2}`; });
const wrows = wseed.map((v, i) => ({ row: i + 2, values: { ...v } }));
const day8 = F.addDays(pw[0].values.starts, 7), plan = F.planShift(rows, pw[0].row, day8, wrows);
ck('every later pay-what-you-can campaign moves exactly 7 days earlier, same order', plan.shifts.length === pw.length - 1 && plan.shifts.every((s, i) => s.to.starts === F.addDays(pw[i + 1].values.starts, -7)));
ck('the failed one ends today', plan.failed.to.ends === day8);
ck('their windows on the site follow', plan.windows.length >= 1 && plan.windows.every(w => w.to.ends));
ck('only pay-what-you-can campaigns are touched', plan.shifts.every(s => rows.find(r => r.row === s.row).values.kind === 'pwyc'));
let threw = ''; try { F.planShift(rows, rows.find(r => r.values.kind === 'wisdom').row, day8, wrows); } catch (e) { threw = e.message; }
ck('a Wisdom School campaign can’t be failed this way', /pay-what-you-can/.test(threw));

console.log('-- the morning check and the approval (sheet mock)');
await S.createTab('Ads Schedule', C.AD_COLUMNS, rows.map(r => r.values), { who: 'test' });
await S.createTab('Site PWYC Windows', ['order', 'slug', 'course', 'starts', 'ends', 'regular_price', 'regular_checkout', 'note', 'publish'], wseed, { who: 'test' });
const sheet = async tab => (await S.readPlain(tab)).rows.map(r => ({ row: r.row, ...r.values }));
const today = F.addDays(pw[0].values.starts, 7);
let seen = { adsets: sets(['ACTIVE']), insights: { spend: 120, value: 90 } }, asked = [];
const lookAt = async id => { asked.push(id); return seen; };
let r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), preview: true, lookAt, auto: false });
ck('a preview says it failed and records nothing', r.results.length === 1 && r.results[0].failed && !r.results[0].proposalId && !(await P.readProposals()).length);
r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: false });
const pend = await P.pendingProposals();
ck('the real run records one pending proposal with the reason', r.results[0].failed && pend.length === 1 && pend[0].kind === 'fail-early' && /0\.75×/.test(pend[0].why), JSON.stringify(pend));
r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: false });
ck('the next morning it isn’t judged twice', r.results.length === 0 && (await P.readProposals()).length === 1);
let threw2 = ''; try { await P.decide(pend[0].id, 'approve', { who: 'x', today, pause: async () => { throw new Error('Meta said no'); }, move: async () => {} }); } catch (e) { threw2 = e.message; }
ck('if Meta says no on approval, nothing is moved and it can be tried again', /Meta said no/.test(threw2) && (await P.readProposals())[0].status === 'applying' && (await sheet('Ads Schedule')).find(x => x.row === pw[1].row).starts === pw[1].values.starts);
const calls = { paused: [], moved: [] };
const ok = { who: 'Rebecka', today, pause: async id => { calls.paused.push(id); }, move: async (id, d) => { calls.moved.push([id, d]); } };
const out = await P.decide(pend[0].id, 'approve', ok);
const after = await sheet('Ads Schedule');
ck('approving pauses the failed campaign in Meta and moves each later one by -7 days', calls.paused.join() === 'C_PW1' && calls.moved.length === pw.length - 1 && calls.moved.every(([, d]) => d === -7));
ck('the schedule rows moved a week earlier, the failed one is stopped and ends today', after.find(x => x.row === pw[1].row).starts === F.addDays(pw[1].values.starts, -7) && after.find(x => x.row === pw[0].row).status === 'stopped' && after.find(x => x.row === pw[0].row).ends === today);
ck('the site’s windows moved too', (await sheet('Site PWYC Windows')).some(w => w.slug === pw[1].values.slug && w.starts === F.addDays(pw[1].values.starts, -7)));
ck('it says who and when, and the answer says what happened', (await P.readProposals())[0].status === 'approved' && (await P.readProposals())[0].decided_by === 'Rebecka' && out.moved === pw.length - 1);
let threw3 = ''; try { await P.decide(pend[0].id, 'approve', ok); } catch (e) { threw3 = e.message; }
ck('pressing it twice does nothing more', /already approved/.test(threw3) && calls.moved.length === pw.length - 1);

console.log('-- dismissing');
seen = { adsets: sets(['PAUSED']), insights: { spend: 0, value: 0 } };
const second = pw[1], t2 = F.addDays((await sheet('Ads Schedule')).find(x => x.row === second.row).starts, 7);
await S.updatePlain('Ads Schedule', second.row, { status: 'running' }, { who: 'test' });
r = await P.morningDayEight({ now: new Date(`${t2}T13:30:00Z`), lookAt, auto: false });
const p2 = (await P.pendingProposals())[0];
ck('every ad set paused → a proposal', r.results.length === 1 && r.results[0].failed && !!p2);
await P.decide(p2.id, 'dismiss', { who: 'Irene' });
ck('dismissed: nothing moved, nobody asked again', (await P.readProposals()).find(p => p.id === p2.id).status === 'dismissed' && !(await P.pendingProposals()).length && (await P.morningDayEight({ now: new Date(`${t2}T13:30:00Z`), lookAt, auto: false })).results.length === 0);

console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
