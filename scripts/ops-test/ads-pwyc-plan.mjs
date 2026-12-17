// The pay-what-you-can plan responds by itself (Dec 17 2026): the "doing well" rule, running a week longer, Automatic mode and Undo,
// on the sheet mock (:4555) with fake Meta answers. Nothing real.
//   source scripts/ops-test/env.sh; MOCK_META=ready bash scripts/ops-test/run.sh --no-build (for the mock); then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-pwyc-plan.mjs
process.removeAllListeners('warning');
process.env.META_ADS_TOKEN ||= 'mock-token';   // only so Meta counts as connected; the fake answers below mean nothing is ever asked
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (!process.env.CALENDAR_SHEET_ID) { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
const F = await import('../../lib/ops/adsfail.js'), P = await import('../../lib/ops/adsproposals.js'), C = await import('../../lib/ops/adscalendar.js'), S = await import('../../lib/ops/store.js');
const seed = (await import('../../data/ads-schedule.json')).default, wseed = (await import('../../data/pwyc-windows.json')).default;
const sets = s => s.map(status => ({ status }));

console.log('-- the rule');
const j = (spend, value, purchases) => F.judge({ adsets: sets(['ACTIVE']), insights: { spend, value, purchases } });
ck('1.5× or more after $75 with 3 sales is doing well, and says so', j(100, 150, 3).won && !j(100, 150, 3).failed && /1\.50× on \$100 in 7 days \(3 sales\)/.test(j(100, 150, 3).why));
ck('just under 1.5× runs as planned', !j(100, 149, 5).won && !j(100, 149, 5).failed);
ck('1.5× with only 2 sales runs as planned, and says why', !j(100, 200, 2).won && /only 2 sales/.test(j(100, 200, 2).why));
ck('under $75 is too early, however good', !j(60, 600, 9).won);
ck('a failing one is never doing well', j(80, 80, 1).failed && !j(80, 80, 1).won);

console.log('-- the plan');
const rows = seed.map((v, i) => ({ row: i + 2, values: { ...v } }));
const pw = rows.filter(r => r.values.kind === 'pwyc').sort((a, b) => a.values.starts.localeCompare(b.values.starts));
pw[0].values.status = 'running'; pw[0].values.meta_campaign_id = 'C_PW1';
pw.slice(1).forEach((r, i) => { r.values.status = i < 2 ? 'built' : 'planned'; if (i < 2) r.values.meta_campaign_id = `C_PW${i + 2}`; });
const wrows = wseed.map((v, i) => ({ row: i + 2, values: { ...v } }));
const plan = F.planExtend(rows, pw[0].row, wrows);
ck('the winner ends a week later', plan.won.to.ends === F.addDays(pw[0].values.ends, 7));
ck('every later pay-what-you-can course moves exactly 7 days later, same order', plan.shifts.length === pw.length - 1 && plan.shifts.every((s, i) => s.to.starts === F.addDays(pw[i + 1].values.starts, 7)));
ck('the winner’s window and the later windows follow', plan.windows.length >= 2 && plan.windows[0].to.ends === F.addDays(plan.windows[0].from.ends, 7));
ck('only pay-what-you-can campaigns are touched', plan.shifts.every(s => rows.find(r => r.row === s.row).values.kind === 'pwyc'));
const back = F.reverseSteps(plan.shifts);
ck('undo swaps every row back', back.every((b, i) => b.to.starts === plan.shifts[i].from.starts && b.from.starts === plan.shifts[i].to.starts));

console.log('-- automatic, on the sheet mock');
await S.createTab('Ads Schedule', C.AD_COLUMNS, rows.map(r => r.values), { who: 'test' });
await S.createTab('Site PWYC Windows', ['order', 'slug', 'course', 'starts', 'ends', 'regular_price', 'regular_checkout', 'note', 'publish'], wseed, { who: 'test' });
const sheet = async tab => (await S.readPlain(tab)).rows.map(r => ({ row: r.row, ...r.values }));
const before = await sheet('Ads Schedule'), wBefore = await sheet('Site PWYC Windows');
const today = F.addDays(pw[0].values.starts, 7);
const calls = { paused: [], resumed: [], moved: [], extended: [] };
const deps = { pause: async id => { calls.paused.push(id); }, move: async (id, d) => { calls.moved.push([id, d]); }, extend: async (id, d) => { calls.extended.push([id, d]); } };
let seen = { adsets: sets(['ACTIVE']), insights: { spend: 200, value: 400, purchases: 6 } };
const lookAt = async () => seen;
let r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: false });
ck('Ask first: doing well becomes a pending run-longer proposal, nothing moves', r.results[0]?.won && !r.results[0].applied && (await P.pendingProposals())[0]?.kind === 'run-longer' && (await sheet('Ads Schedule')).find(x => x.row === pw[1].row).starts === pw[1].values.starts);
const m1 = P.dayEightEmail(r, 'https://ops.test');
ck('the email asks for a decision', /needs a decision/.test(m1.subject) && /Nothing happens until you say yes/.test(m1.html));
r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: true, deps });
ck('a campaign is judged once, ever', r.results.length === 0);
await P.decide((await P.pendingProposals())[0].id, 'dismiss', { who: 'test' });

// a fresh campaign row, so the automatic path judges it
await S.updatePlain('Ads Schedule', pw[0].row, { campaign: pw[0].values.campaign + ' (again)' }, { who: 'test' });
const pr = await S.readPlain('Ads Proposals'); for (const x of pr.rows) await S.updatePlain('Ads Proposals', x.row, { campaign_row: 'x' + x.values.campaign_row }, { who: 'test' });
r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: true, deps });
const after = await sheet('Ads Schedule');
ck('Automatic: it is applied at once', r.auto && r.results[0]?.applied?.status === 'approved', JSON.stringify(r.results[0]?.applyError || r.results[0]?.applied));
ck('in Meta: the winner’s end moves +7, later built ones move +7, and nothing is paused', calls.extended.join() === 'C_PW1,7' && calls.moved.length === 2 && calls.moved.every(([, d]) => d === 7) && !calls.paused.length);
ck('on the schedule: the winner ends a week later and later courses start a week later', after.find(x => x.row === pw[0].row).ends === F.addDays(pw[0].values.ends, 7) && after.find(x => x.row === pw[1].row).starts === F.addDays(pw[1].values.starts, 7) && after.find(x => x.row === pw.at(-1).row).starts === F.addDays(pw.at(-1).values.starts, 7));
ck('the site’s windows follow', (await sheet('Site PWYC Windows')).some(w => w.slug === pw[1].values.slug && w.starts === F.addDays(pw[1].values.starts, 7)));
const ch = await P.recentAutoChanges();
ck('it shows as a change Ops made, ready to undo', ch.length === 1 && ch[0].decided_by === P.AUTO_WHO);
const m2 = P.dayEightEmail(r, 'https://ops.test');
ck('the email says what changed and offers Undo', /runs a week longer/.test(m2.subject) && /See it, or Undo/.test(m2.html) && /a week later/.test(m2.html));

console.log('-- undo');
const u = await P.undo(ch[0].id, { who: 'Rebecka', today, resume: async id => { calls.resumed.push(id); }, move: deps.move, extend: deps.extend });
const undone = await sheet('Ads Schedule'), wUndone = await sheet('Site PWYC Windows');
ck('everything is back: schedule rows', pw.every(p => { const x = undone.find(y => y.row === p.row), b = before.find(y => y.row === p.row); return x.starts === b.starts && x.ends === b.ends; }));
ck('everything is back: the site’s windows', wBefore.every(b => { const x = wUndone.find(y => y.row === b.row); return x.starts === b.starts && x.ends === b.ends; }));
ck('everything is back: Meta (winner −7, later −7)', calls.extended.at(-1).join() === 'C_PW1,-7' && calls.moved.slice(-2).every(([, d]) => d === -7));
ck('it says undone, and by whom', u.status === 'undone' && /undone by Rebecka/.test((await P.readProposals()).find(p => p.id === ch[0].id).decided_by) && !(await P.recentAutoChanges()).length);
let threw = ''; try { await P.undo(ch[0].id, { who: 'x', today }); } catch (e) { threw = e.message; }
ck('undoing twice does nothing more', /already undone/.test(threw));

console.log('-- failing, automatic, then undo');
seen = { adsets: sets(['ACTIVE']), insights: { spend: 120, value: 90, purchases: 1 } };
await S.updatePlain('Ads Schedule', pw[0].row, { campaign: pw[0].values.campaign + ' (third)' }, { who: 'test' });
const pr2 = await S.readPlain('Ads Proposals'); for (const x of pr2.rows) await S.updatePlain('Ads Proposals', x.row, { campaign_row: 'y' + x.values.campaign_row }, { who: 'test' });
r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: true, deps });
const f = await sheet('Ads Schedule');
ck('failing: paused, stopped, ends today, later ones a week earlier', r.results[0]?.applied?.kind === 'fail-early' && calls.paused.join() === 'C_PW1' && f.find(x => x.row === pw[0].row).status === 'stopped' && f.find(x => x.row === pw[1].row).starts === F.addDays(pw[1].values.starts, -7));
const id3 = (await P.recentAutoChanges())[0].id;
await P.undo(id3, { who: 'Jacob', today, resume: async id => { calls.resumed.push(id); }, move: deps.move, extend: deps.extend });
const g = await sheet('Ads Schedule');
ck('undo resumes it, it runs again to its old end, and the rest go back', calls.resumed.join() === 'C_PW1' && g.find(x => x.row === pw[0].row).status === 'running' && g.find(x => x.row === pw[0].row).ends === pw[0].values.ends && g.find(x => x.row === pw[1].row).starts === pw[1].values.starts);

console.log('-- a failure on the way stays for a person');
await S.updatePlain('Ads Schedule', pw[0].row, { campaign: pw[0].values.campaign + ' (fourth)' }, { who: 'test' });
const pr3 = await S.readPlain('Ads Proposals'); for (const x of pr3.rows) await S.updatePlain('Ads Proposals', x.row, { campaign_row: 'z' + x.values.campaign_row }, { who: 'test' });
seen = { adsets: sets(['ACTIVE']), insights: { spend: 200, value: 400, purchases: 6 } };
r = await P.morningDayEight({ now: new Date(`${today}T13:30:00Z`), lookAt, auto: true, deps: { ...deps, extend: async () => { throw new Error('Meta said no'); } } });
ck('Meta refuses: the reason is kept, and it waits for a yes (applying, retried by a person)', /Meta said no/.test(r.results[0]?.applyError || '') && (await P.pendingProposals()).some(p => p.status === 'applying'));
ck('the email says it couldn’t, and that it is waiting', /couldn’t \(Meta said no\)/.test(P.dayEightEmail(r, 'https://ops.test').html));

console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
