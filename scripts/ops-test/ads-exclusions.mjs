// Members excluded from every ad set Ops builds (lib/ops/adsexclude.js) and spend by kind on the safety net's spend card (lib/ops/adsbuckets.js, adswatch.js).
// Pure rules, the settings (PGlite), the real build against the Meta mock (:4556, writes switched on for this test only) and the net's card on a made-up snapshot. Nothing real.
//   source scripts/ops-test/env.sh; MOCK_META=ready bash scripts/ops-test/run.sh --no-build; then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-exclusions.mjs
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (process.env.META_ADS_BASE !== 'http://localhost:4556') { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
Object.assign(process.env, { META_ADS_TOKEN: 'mock-ads-token-for-the-exclusion-test', META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1' });
const X = await import('../../lib/ops/adsexclude.js'), B = await import('../../lib/ops/adsbuckets.js'), W = await import('../../lib/ops/adswatch.js'), M = await import('../../lib/ops/meta-ads.js');
const MT = 'http://localhost:4556';

console.log('-- the exclusion, pure');
ck('adds the audience as an exclusion', X.withExclusion({ age_min: 25 }, ['M1']).excluded_custom_audiences.map(a => a.id).join() === 'M1' && X.withExclusion({ age_min: 25 }, ['M1']).age_min === 25);
ck('never twice', X.withExclusion(X.withExclusion({}, ['M1']), ['M1']).excluded_custom_audiences.length === 1);
ck('keeps other exclusions', X.withExclusion({ excluded_custom_audiences: [{ id: 'OLD' }] }, ['M1']).excluded_custom_audiences.map(a => a.id).join() === 'OLD,M1');
ck('an ad set that INCLUDES that audience on purpose is left alone', !X.withExclusion({ custom_audiences: [{ id: 'M1' }] }, ['M1']).excluded_custom_audiences);
ck('nothing to exclude: the targeting is unchanged', JSON.stringify(X.withExclusion({ a: 1 }, [])) === '{"a":1}');
ck('the input is never changed', (() => { const t = { a: 1 }; X.withExclusion(t, ['M1']); return !t.excluded_custom_audiences; })());

console.log('-- the setting');
ck('off by default, nothing to exclude', (await X.exclusionIds()).length === 0);
ck('on with no audience is refused', /Choose the members audience/.test(await X.saveExclusion({ on: true, audience_id: '' }, { who: 'T' })));
ck('a link instead of the number is refused', /number from Meta/.test(await X.saveExclusion({ on: false, audience_id: 'https://x.y' }, { who: 'T' })));
const logged = [];
ck('a good save works and logs both changes', (await X.saveExclusion({ on: true, audience_id: 'MEMBERS1' }, { who: 'Rebecka', log: async (...a) => logged.push(a) })) === '' && logged.length === 2);
ck('and the audience is now excluded', (await X.exclusionIds()).join() === 'MEMBERS1');

console.log('-- a real build against the mock: every ad set carries it');
await fetch(`${MT}/__reset`);
process.env.META_ADS_LIVE = 'live';
const ids = await X.exclusionIds();
const aud = n => ({ name: `Audience ${n}`, targeting: X.withExclusion({ geo_locations: { countries: ['US'] }, age_min: 25, age_max: 65 }, ids), dailyBudgetCents: 1000 });
const ad = n => ({ name: `Ad ${n}`, images: { '1:1': `hash${n}` } });
const r = await M.buildCampaign({ name: 'Exclusion test', goal: 'Traffic', type: 'test', link: 'https://example.test', cta: 'LEARN_MORE', copySets: [1, 2, 3, 4, 5].map(n => ({ text: `t${n}`, headline: `h${n}` })), ads: [1, 2, 3, 4, 5].map(ad), audiences: [1, 2, 3, 4, 5].map(aud), budget: {} });
const log = await (await fetch(`${MT}/__log`)).json();
const sets = log.requests.filter(q => q.method === 'POST' && /adsets$/.test(q.path));
ck('the build worked', r.ok && sets.length === 5, JSON.stringify(r).slice(0, 200));
ck('all five ad sets sent the members audience as an exclusion', sets.length === 5 && sets.every(q => JSON.stringify(q.body).includes('excluded_custom_audiences') && JSON.stringify(q.body).includes('MEMBERS1')), JSON.stringify(sets[0]?.body).slice(0, 300));
await X.saveExclusion({ on: false, audience_id: 'MEMBERS1' }, { who: 'T' });
ck('switched off: no exclusions are added', (await X.exclusionIds()).length === 0);
const ex = await X.excludeInCampaign('C_COPY', []);
ck('off: a copied campaign is left alone (no reads, no writes)', ex.ok && ex.changed === 0);
delete process.env.META_ADS_LIVE;

console.log('-- spend by kind');
ck('buckets by name; Ops-made tests count as tests', B.bucketOf('Wisdom School: Mar 16 lecture') === 'wisdom' && B.bucketOf('Wisdom School: Mar 16 drop-in retargeting') === 'wisdom' && B.bucketOf('Meditation Pass: cold') === 'pass' && B.bucketOf('This Monday with X') === 'cold' && B.bucketOf('Creative test 3') === 'tests' && B.bucketOf('Spring launch', { structure: 'test' }) === 'tests' && B.bucketOf('PWYC 2: Embodied Anatomy') === 'cold');
const rows = [{ campaign_id: 'a', spend_cents: 10000 }, { campaign_id: 'b', spend_cents: 4000 }, { campaign_id: 'c', spend_cents: 2500 }, { campaign_id: 'a', spend_cents: 500 }];
const names = { a: 'PWYC 2: Embodied Anatomy', b: 'Meditation Pass', c: 'Wisdom School: Mar 16 lecture' };
const b = B.spendByBucket(rows, id => names[id]);
ck('adds up each bucket in cents', b.cold === 10500 && b.pass === 4000 && b.wisdom === 2500 && b.tests === 0);
ck('says it in plain words, leaving out empty kinds', B.bucketLine(b) === 'Last 7 days by kind: cold $105, Pass $40, Wisdom School $25.' && B.bucketLine({ cold: 0, pass: 0, wisdom: 0, tests: 0 }) === '');

console.log('-- the safety net’s spend card');
const NY = 'America/New_York', today = new Date().toLocaleDateString('en-CA', { timeZone: NY }), day = n => new Date(Date.parse(`${today}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const campRows = [-1, -2, -3].flatMap(n => [{ campaign_id: 'a', date: day(n), spend_cents: 3000 }, { campaign_id: 'b', date: day(n), spend_cents: 1000 }]).concat([{ campaign_id: 'a', date: today, spend_cents: 500 }, { campaign_id: 'a', date: day(-12), spend_cents: 99999 }]);
const snap = { tz: NY, today, account: { ok: true }, pixel: { ok: true, last_fired_time: new Date().toISOString() }, issues: { ok: true, data: [] }, adsets: { ok: true, data: [] },
  campaigns: { ok: true, data: [{ id: 'a', name: names.a, effective_status: 'ACTIVE', stop_time: new Date(Date.now() + 864e5).toISOString() }, { id: 'b', name: names.b, effective_status: 'ACTIVE', stop_time: new Date(Date.now() + 864e5).toISOString() }] },
  acct: { ok: true, rows: campRows.map(r => ({ ...r })) }, camp: { ok: true, rows: campRows }, ops: [], real: null, leads: null };
const cfg = { daily_ceiling_cents: 50000, monthly_ceiling_cents: 900000, target_roas: 1.5, floor_roas: 1.2, floor_min_cents: 5000, zero_days: 3, zero_min_cents: 5000, urgent_multiple: 3, spike_multiple: 2, spike_min_cents: 2000, heartbeat_hours: 3, repeat_gap_min: 60, max_repeats_day: 6, important_gap_hours: 24, worsen_pct: 25, quiet_start: '22:00', quiet_end: '07:00', default_tz: NY };
const ev = W.evaluate(snap, cfg, new Date());
const card = ev.board.find(c => c.id === 'spend');
ck('the spend card says what each kind spent over the last 7 full days (today and older are left out)', /Last 7 days by kind: cold \$90, Pass \$30\./.test(card.detail), card.detail);
ck('the saved numbers carry the buckets', ev.numbers.buckets_7d_cents?.cold === 9000 && ev.numbers.buckets_7d_cents?.pass === 3000);
const plain = W.evaluate({ ...snap, camp: { ok: true, rows: [] } }, cfg, new Date()).board.find(c => c.id === 'spend');
ck('no spend by campaign: the card is as it was, with no new line', !/by kind/.test(plain.detail));
const noCeil = W.evaluate(snap, { ...cfg, daily_ceiling_cents: 0 }, new Date()).board.find(c => c.id === 'spend');
ck('with a ceiling missing, its warning is kept and the line follows it', /No daily ceiling set\./.test(noCeil.detail) && /by kind/.test(noCeil.detail), noCeil.detail);
const broken = W.evaluate({ ...snap, camp: { ok: true, rows: [{ campaign_id: 'a', date: day(-1), spend_cents: 'x' }] } }, cfg, new Date());
ck('whatever the rows hold, the check still runs and still answers', Array.isArray(broken.alerts) && broken.board.some(c => c.id === 'spend'));
console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
