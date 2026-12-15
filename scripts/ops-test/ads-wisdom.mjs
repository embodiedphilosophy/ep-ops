// Wisdom School drafts (lib/ops/adsdrafts.js) on the sheet mock (:4555) and an in-process Postgres (PGlite), with a fake Meta copy. Nothing real.
//   source scripts/ops-test/env.sh; MOCK_META=ready bash scripts/ops-test/run.sh --no-build; then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-wisdom.mjs
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (!process.env.CALENDAR_SHEET_ID) { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
const D = await import('../../lib/ops/adsdrafts.js'), C = await import('../../lib/ops/adscalendar.js'), S = await import('../../lib/ops/store.js');

console.log('-- settings');
let s = await D.readDrafts();
ck('off by default, 14 days lead', !s.on && s.lead_days === 14 && !s.template);
ck('a template that isn’t a Meta number is refused', /number from Meta/.test(await D.saveDrafts({ on: true, lead_days: 14, template: 'https://x.y/z' }, { who: 'T' })));
ck('a bad skip date is refused', /isn’t a date/.test(await D.saveDrafts({ on: true, lead_days: 14, skip: '16 March' }, { who: 'T' })));
ck('lead time out of range is refused', /1 to 60/.test(await D.saveDrafts({ on: true, lead_days: 90 }, { who: 'T' })));
const logged = [];
ck('a good save works and logs each change', (await D.saveDrafts({ on: true, lead_days: 14, template: 'T_LECT', retarget_template: 'T_RE', skip: '2027-03-16' }, { who: 'Rebecka', log: async (...a) => logged.push(a) })) === '' && logged.length === 4);
s = await D.readDrafts();
ck('and reads back', s.on && s.template === 'T_LECT' && s.skip === '2027-03-16');

console.log('-- the plan');
const ev = d => ({ date: d, track: 'WSML', title: `Lecture ${d}` });
const events = [ev('2027-01-19'), ev('2027-02-16'), ev('2027-03-16'), { date: '2027-02-02', track: 'MM', title: 'x' }];
const plans = D.planWisdomDrafts({ events, rows: [], s, today: '2026-12-30' });
ck('a lecture inside the lead time is planned (campaign starts 14 days before, ends on the day)', plans.length === 1 && plans[0].main.starts === '2027-01-05' && plans[0].main.ends === '2027-01-19', JSON.stringify(plans.map(p => p.lecture)));
ck('retargeting starts the day after and lasts 7 days', plans[0].retarget.starts === '2027-01-20' && plans[0].retarget.ends === '2027-01-26' && plans[0].retarget.kind === 'retarget');
ck('drafts are always “planned”, never running', plans.every(p => p.main.status === 'planned' && p.retarget.status === 'planned'));
ck('too early: nothing; past lectures: nothing', !D.planWisdomDrafts({ events, rows: [], s, today: '2026-12-01' }).length && !D.planWisdomDrafts({ events: [ev('2026-12-01')], rows: [], s, today: '2026-12-30' }).length);
ck('a skipped lecture is left alone', !D.planWisdomDrafts({ events: [ev('2027-03-16')], rows: [], s, today: '2027-02-20' }).length);
ck('what is already on the schedule isn’t made twice', D.planWisdomDrafts({ events, rows: [{ values: { campaign: 'x', kind: 'wisdom', starts: '2027-01-05', ends: '2027-01-19' } }], s, today: '2026-12-30' })[0].main === null);

console.log('-- the morning run');
await S.createTab('Ads Schedule', C.AD_COLUMNS, [], { who: 'test' });
const copies = []; const copy = async (tpl, name) => { copies.push([tpl, name]); return { ok: true, id: `M${copies.length}`, dryRun: false }; };
const now = new Date('2026-12-30T13:30:00Z');
let r = await D.morningDrafts({ now, preview: true, events, copy });
ck('a preview makes nothing', r.made.length === 2 && !copies.length && r.made.every(m => m.row === 0));
r = await D.morningDrafts({ now, events, copy });
const rows = (await S.readPlain('Ads Schedule')).rows.map(x => x.values);
ck('the run copies each template once, paused by the gate, and adds the two rows', copies.length === 2 && copies[0][0] === 'T_LECT' && copies[1][0] === 'T_RE' && rows.length === 2);
ck('each row carries the Meta ID and says what to do next', rows[0].meta_campaign_id === 'M1' && rows[0].status === 'planned' && /set it to built/.test(rows[0].note));
r = await D.morningDrafts({ now, events, copy });
ck('the next morning it makes nothing more', r.made.length === 0 && copies.length === 2);
r = await D.morningDrafts({ now: new Date('2027-01-20T13:30:00Z'), events, copy: async () => ({ ok: false, error: 'Meta said no' }) });
ck('a copy Meta refuses still gets its row, with the reason (the next lecture is in range)', r.made.length === 2 && r.made.every(m => /Meta said no/.test(m.error)) && (await S.readPlain('Ads Schedule')).rows.length === 4);
await D.saveDrafts({ on: false, lead_days: 14, template: 'T_LECT', retarget_template: 'T_RE', skip: '' }, { who: 'T' });
r = await D.morningDrafts({ now: new Date('2027-02-20T13:30:00Z'), events, copy });
ck('switched off: nothing', !r.on && !r.made.length);
console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
