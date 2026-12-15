// The Meditation Pass rules and morning jobs (lib/ops/adspass.js, adspassrun.js) and approving them (adsproposals.js), on the sheet mock and PGlite with fake Meta answers. Nothing real.
//   source scripts/ops-test/env.sh; MOCK_META=ready bash scripts/ops-test/run.sh --no-build; then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-pass.mjs
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (!process.env.CALENDAR_SHEET_ID) { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite'; process.env.META_ADS_TOKEN ||= 'mock-token';
const P = await import('../../lib/ops/adspass.js'), R = await import('../../lib/ops/adspassrun.js'), PR = await import('../../lib/ops/adsproposals.js'), C = await import('../../lib/ops/adscalendar.js'), S = await import('../../lib/ops/store.js');

console.log('-- judging');
const set = { target: 12, max: 20, min_spend: 75 };
const j = (spend, trials, purchases, s = set) => P.judgePass({ insights: { spend, trials, purchases }, settings: s });
ck('no targets set: not judged, and it says how', j(100, 5, 5, {}).state === 'unset' && /Set a target/.test(j(100, 5, 5, {}).why));
ck('under $75 is too early', j(50, 0, 0).state === 'learning');
ck('$100 for 10 results ($10) is good', j(100, 6, 4).state === 'good');
ck('$150 for 10 ($15) is between target and limit: watch', j(150, 5, 5).state === 'watch');
ck('$250 for 10 ($25) is over', j(250, 5, 5).state === 'over' && /over the \$20/.test(j(250, 5, 5).why));
ck('spend with no results at all is over', j(100, 0, 0).state === 'over');
ck('spend but no trial events counted is flagged (the website may not send StartTrial)', j(100, 0, 8).trialsMissing && !j(100, 3, 8).trialsMissing);
ck('the next Monday: from Wednesday on, Sunday counts, a Monday goes to the next', P.nextMonday('2027-01-06') === '2027-01-11' && P.nextMonday('2027-01-10') === '2027-01-11' && P.nextMonday('2027-01-11') === '2027-01-18');
ck('the ad is drafted Wednesday to Sunday only', P.mondayAdDue('2027-01-06') && P.mondayAdDue('2027-01-10') && !P.mondayAdDue('2027-01-11') && !P.mondayAdDue('2027-01-12'));
const ad = P.mondayAd({ date: '2027-01-11', teachers: 'Aaron Rivers, Guest', public_title: 'Meditation Monday · Breath and attention', time: '12pm ET' });
ck('the Monday ad names the teacher, the date, the price and the trial', ad.headline === 'This Monday with Aaron Rivers' && /January 11 at 12pm ET/.test(ad.text) && /\$9\.99/.test(ad.text) && /7-day free trial/.test(ad.text) && /Breath and attention/.test(ad.text));
ck('no teacher yet: a general headline and a warning, never a made-up name', !P.mondayAd({ date: '2027-01-11' }).teacher && /No teacher/.test(P.mondayAd({ date: '2027-01-11' }).warning));

console.log('-- settings');
ck('a max under the target is refused', /can’t be under the target/.test(await P.savePass({ target: 20, max: 10 }, { who: 'T' })));
ck('a template that isn’t a Meta number is refused', /number from Meta/.test(await P.savePass({ target: 12, max: 20, template_ad: 'a b c' }, { who: 'T' })));
const logged = [];
ck('a good save logs each change', (await P.savePass({ target: 12, max: 20, min_spend: '', template_ad: 'AD_T', adset: 'AS_1' }, { who: 'Rebecka', log: async (...a) => logged.push(a) })) === '' && logged.length === 4);
const got = await P.readPass();
ck('and reads back (spend before judging defaults to $75)', got.target === 12 && got.max === 20 && got.min_spend === 75 && got.adset === 'AS_1');

console.log('-- the morning jobs');
await S.createTab('Ads Schedule', C.AD_COLUMNS, [
  { campaign: 'Meditation Pass: cold', kind: 'pass', goal: 'Drop-ins and trials', starts: '2026-12-01', ends: '', meta_campaign_id: 'C_PASS', status: 'running' },
  { campaign: 'Pass (paused one)', kind: 'pass', goal: 'Drop-ins and trials', starts: '2026-12-01', ends: '', meta_campaign_id: 'C_OLD', status: 'stopped' },
], { who: 'test' });
const asks = []; let seen = { spend: 300, trials: 0, purchases: 10 };
const lookAt = async id => { asks.push(id); return seen; };
const events = [{ date: '2027-01-11', track: 'MM', teachers: 'Aaron Rivers', public_title: 'Breath', time: '12pm ET' }, { date: '2027-01-18', track: 'MM', teachers: '' }];
const wed = new Date('2027-01-06T13:30:00Z');
let r = await R.morningPass({ now: wed, preview: true, events, lookAt });
ck('a preview judges and drafts but records nothing', r.pass.length === 1 && r.pass[0].state === 'over' && r.monday.length === 1 && !r.pass[0].proposalId && !(await PR.readProposals()).length);
ck('only the running Pass campaign is looked at', asks.join() === 'C_PASS');
r = await R.morningPass({ now: wed, events, lookAt });
const pend = await PR.pendingProposals();
ck('over its limit: one proposal to pause; the Monday ad: one proposal', pend.length === 2 && pend.some(p => p.kind === 'pass-cost') && pend.some(p => p.kind === 'monday-ad' && p.campaign_row === '2027-01-11'));
ck('and the missing trial event is reported', r.pass[0].trialsMissing);
r = await R.morningPass({ now: new Date('2027-01-07T13:30:00Z'), events, lookAt });
ck('the next day neither is made again', (await PR.pendingProposals()).length === 2 && !r.monday.length && !r.pass[0].proposalId);
ck('no MM on the schedule for that Monday: no ad', !(await R.morningPass({ now: new Date('2027-01-27T13:30:00Z'), events, lookAt })).monday.length);

console.log('-- approving');
const paused = []; const cost = pend.find(p => p.kind === 'pass-cost'), mon = pend.find(p => p.kind === 'monday-ad');
const out1 = await PR.decide(cost.id, 'approve', { who: 'Irene', pause: async id => paused.push(id) });
const row = (await S.readPlain('Ads Schedule')).rows.find(x => x.values.meta_campaign_id === 'C_PASS').values;
ck('yes pauses that campaign through the same Pause and marks it stopped on the calendar', paused.join() === 'C_PASS' && row.status === 'stopped' && out1.paused === 'Meditation Pass: cold');
const copies = [];
const out2 = await PR.decide(mon.id, 'approve', { who: 'Irene', copy: async (ad, adset, name) => { copies.push([ad, adset, name]); return { ok: true, id: 'AD_NEW', dryRun: false }; } });
ck('yes on the Monday ad makes ONE paused copy of the template in the Pass ad set, named for the week', copies.length === 1 && copies[0][0] === 'AD_T' && copies[0][1] === 'AS_1' && /This Monday with Aaron Rivers \(January 11\)/.test(copies[0][2]) && out2.ad === copies[0][2]);
let threw = ''; try { await PR.decide(mon.id, 'approve', { who: 'x', copy: async () => ({ ok: true, id: 'X' }) }); } catch (e) { threw = e.message; }
ck('pressing it twice does nothing more', /already approved/.test(threw) && copies.length === 1);
await R.morningPass({ now: new Date('2027-01-13T13:30:00Z'), events: [{ date: '2027-01-18', track: 'MM', teachers: '', public_title: 'Stillness' }], lookAt });
const m2 = (await PR.pendingProposals()).find(p => p.kind === 'monday-ad');
let t2 = ''; try { await PR.decide(m2.id, 'approve', { who: 'x', copy: async () => ({ ok: false, error: 'Meta said no' }) }); } catch (e) { t2 = e.message; }
ck('a refused copy changes nothing and can be tried again', /Meta said no/.test(t2) && (await PR.pendingProposals()).some(p => p.id === m2.id));
await PR.decide(m2.id, 'dismiss', { who: 'Irene' });
ck('no on the Monday ad: dismissed, no copy', (await PR.readProposals()).find(p => p.id === m2.id).status === 'dismissed' && copies.length === 1);
console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
