// Ads › Customer value › Course funnels (lib/ops/adsfunnels.js), in node on PGlite. `source scripts/ops-test/env.sh` first (no mock needed: nothing outside is asked).
// Covers: a course buyer who takes the offer inside 14 days (and at the new-student price), one who takes it too late, one who bought the offer BEFORE the course, buyers from before the funnel's start day,
// a refunded offer, the split by the course purchase's campaign tag, fewer-than-5 suppression, and that no answer holds an identity key.
process.removeAllListeners('warning');
if (process.env.ADS_TEST_DB !== 'pglite') { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
for (const k of ['DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };
const C = await import('../../lib/ops/adscustomers.js'), F = await import('../../lib/ops/adsfunnels.js'), { adsQuery: sql } = await import('../../lib/ops/adsdb.js'), S = await import('../../lib/ops/adsstore.js');
await S.ensureAdsTables();
await sql('DELETE FROM ads_funnel_purchases');
let n = 0;
const row = (who, at, cents, product, extra = {}) => ({ source: 'kit', txn_key: `t${++n}`, identity_key: `id-${who}`, at, day: at.slice(0, 10), cents, currency: 'USD', product, utm_campaign: '', utm_source: '', utm_medium: '', utm_content: '', refunded: false, ...extra });
const rows = [];
// Embodied Anatomy: 6 buyers from "ea-ads", 2 untagged. Of the ads buyers: 3 take the Toolkit at the new-student price within a day, 1 takes it at the usual price 10 days later, 1 takes it 20 days later (too late).
for (let i = 0; i < 6; i++) rows.push(row(`a${i}`, `2026-12-16T15:0${i}:00Z`, 2500, 'Embodied Anatomy', { utm_campaign: 'ea-ads' }));
for (let i = 0; i < 2; i++) rows.push(row(`b${i}`, `2026-12-17T10:00:00Z`, 7900, 'Embodied Anatomy'));
for (let i = 0; i < 3; i++) rows.push(row(`a${i}`, `2026-12-16T16:00:00Z`, 14700, 'NEW STUDENT · The Yoga Teacher’s Toolkit · $147 (secret)', { source: 'circle' }));
rows.push(row('a3', '2026-12-26T16:00:00Z', 49700, 'The Yoga Teacher’s Toolkit · $497', { source: 'circle' }));
rows.push(row('a4', '2027-01-05T16:00:00Z', 49700, 'The Yoga Teacher’s Toolkit · $497', { source: 'circle' }));
// A refunded offer does not count
rows.push(row('b0', '2026-12-17T11:00:00Z', 14700, 'The Yoga Teacher’s Toolkit · New-Student Price', { source: 'circle', refunded: true }));
// Before the funnel started: not a funnel buyer, even though they bought both
rows.push(row('old', '2026-11-01T10:00:00Z', 7900, 'Embodied Anatomy'), row('old', '2026-11-01T11:00:00Z', 49700, 'The Yoga Teacher’s Toolkit'));
// Dream Yoga: 3 buyers only → fewer than 5. One bought the BP certificate the month before: not "took the offer".
for (let i = 0; i < 3; i++) rows.push(row(`d${i}`, `2026-12-18T10:00:00Z`, 7900, 'Dream Yoga'));
rows.push(row('d0', '2026-11-18T10:00:00Z', 29700, 'Buddhist Psychology Certificate', { source: 'circle' }));
// Sāṁkhya with the accented name in Kit
for (let i = 0; i < 5; i++) rows.push(row(`s${i}`, `2026-12-20T10:00:00Z`, 4700, 'Sāṁkhyakārikā & the Yoga Sūtras'));
rows.push(row('s0', '2026-12-20T12:00:00Z', 12700, 'Yoga Philosophy Certificate · New-Student Price', { source: 'circle' }));
await F.saveFunnelPurchases(rows);
await F.saveFunnelPurchases(rows);   // a second read changes nothing
ck('saving the same purchases twice keeps one row each', Number((await sql('SELECT COUNT(*)::int AS n FROM ads_funnel_purchases'))[0].n) === rows.length);
ck('the main ledger is untouched', Number((await sql('SELECT COUNT(*)::int AS n FROM ads_purchases'))[0].n) === 0);

const v = await F.funnelsView();
const by = k => v.funnels.find(f => f.key === k);
const ea = by('embodied-anatomy');
ck('the view exists and lists every funnel', v.exists && v.funnels.length === F.FUNNELS.length);
ck('Embodied Anatomy: 8 buyers since the start day (the November buyer left out)', ea.buyers === 8, JSON.stringify(ea));
ck('4 took the Toolkit within 14 days (the one at 20 days and the refund do not count)', ea.took === 4 && ea.rate === 50, `${ea.took} ${ea.rate}`);
ck('3 at the new-student price', ea.at_new === 3, ea.at_new);
ck('offer revenue = 3 × $147 + $497', ea.offer_cents === 3 * 14700 + 49700, ea.offer_cents);
ck('value per buyer = (course + offer) / buyers', ea.value_avg_cents === Math.round((6 * 2500 + 2 * 7900 + 3 * 14700 + 49700) / 8), ea.value_avg_cents);
const ads = ea.campaigns.find(c => c.key === 'ea-ads'), none = ea.campaigns.find(c => c.key === '');
ck('split by campaign: the ads campaign has numbers', ads && !ads.suppressed && ads.buyers === 6 && ads.took === 4, JSON.stringify(ads));
ck('split by campaign: 2 untagged buyers show no numbers', none && none.suppressed && none.label === 'No campaign tag' && none.buyers === undefined, JSON.stringify(none));
ck('Dream Yoga: 3 buyers → fewer than 5, no numbers', by('dream-yoga').suppressed && by('dream-yoga').buyers === undefined);
const sk = by('samkhya-karika-yoga-sutras');
ck('Sāṁkhya: the accented Kit name matches; 1 of 5 took the certificate', sk.buyers === 5 && sk.took === 1 && sk.at_new === 1, JSON.stringify(sk));
ck('a funnel with no buyers yet says so', by('breath-mechanics').empty === true);
ck('no identity key in the answer', !/id-[a-z0-9]/.test(JSON.stringify(v)));
// Which names belong to a funnel (what the reader keeps)
ck('inFunnel keeps the courses and offers', ['Embodied Anatomy', 'The Inner Saboteur', 'NEW STUDENT · The Esoteric Bundle · $147 (secret)', 'Śiva Sūtras', 'Shiva Sutras', '30-Day Chakra Sādhanā', 'Introduction to Sanskrit', 'Buddhist Psychology Certificate'].every(F.inFunnel));
ck('inFunnel drops everything else', !['Wisdom School', 'Meditation Pass', 'SLO', 'Healing Stress', ''].some(F.inFunnel));
const pv = await F.runFunnels({ preview: true });
ck('a preview asks and keeps nothing', pv.preview === true && /course funnels/.test(pv.note));
// The website's own Stripe checkouts, merged in by campaign tag (only this funnel's, only since its start day)
const ea0 = F.FUNNELS.find(x => x.key === 'embodied-anatomy');
const merged = F.mergeCheckouts(ea0, [{ g: 'ea-ads', n: 6, course_cents: 15000, took: 4, at_new: 3, offer_cents: 93800 }], [
  { day: '2027-01-10', course: 'embodied-anatomy', course_cents: 7900, bump: true, bump_cents: 14700, utm_campaign: 'ea-ads' },
  { day: '2027-01-10', course: 'embodied-anatomy', course_cents: 2700, bump: false, bump_cents: 0, utm_campaign: 'ea-ads' },
  { day: '2027-01-11', course: 'embodied-anatomy', course_cents: 4700, bump: true, bump_cents: 14700, utm_campaign: 'ea-stripe' },
  { day: '2026-11-01', course: 'embodied-anatomy', course_cents: 9900, bump: true, bump_cents: 14700, utm_campaign: 'ea-ads' },
  { day: '2027-01-10', course: 'dream-yoga', course_cents: 7900, bump: true, bump_cents: 12700, utm_campaign: 'ea-ads' }]);
const mAds = merged.find(r => r.g === 'ea-ads'), mNew = merged.find(r => r.g === 'ea-stripe');
ck('site checkouts add to the same campaign (2 more buyers, 1 more took the bump)', mAds.n === 8 && mAds.took === 5 && mAds.at_new === 4 && mAds.offer_cents === 93800 + 14700 && mAds.course_cents === 15000 + 7900 + 2700);
ck('a new campaign from the site gets its own row; other courses and older days are left out', mNew && mNew.n === 1 && mNew.took === 1 && merged.length === 2);
// The shaping alone
const sh = F.shapeFunnel(F.FUNNELS[0], [{ g: 'x', n: 20, course_cents: 2000, took: 5, at_new: 5, offer_cents: 39500 }]);
ck('shapeFunnel: 20 buyers is "Enough to read", 25%', sh.reliability === 'enough' && sh.rate === 25 && sh.value_avg_cents === Math.round(41500 / 20));
await sql('DELETE FROM ads_funnel_purchases');
console.log(bad ? `FAIL ${bad} of ${good + bad}` : `ok all ${good}`);
process.exit(bad ? 1 : 0);
