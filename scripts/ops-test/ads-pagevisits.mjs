// Page visits for the ads system (lib/ops/pagevisits.js; the campaign page, the adopted cards and the digest), in node on PGlite with the mock's
// Vercel Web Analytics (/__visits → /vercel/v1/query/web-analytics/...) and the Meta mock. `source scripts/ops-test/env.sh`, mocks running. Nothing real is contacted.
// Covers: visits, Enroll clicks and email-step continues per campaign tag and ad tag; a campaign found by its Meta campaign number; not connected and a refused key in plain
// words; the "few arrive" and "page isn't moving them" notes; the best and worst ad; links of new ads carry their own ad tag; the rules never read visits.
process.removeAllListeners('warning');
const M = 'http://localhost:4555';
if (process.env.VERCEL_API_BASE !== `${M}/vercel` || process.env.ADS_TEST_DB !== 'pglite') { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
let bad = 0;
const ck = (n, c, extra = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, extra); } };
const V = await import('../../lib/ops/pagevisits.js'), MA = await import('../../lib/ops/meta-ads.js');
const get = q => fetch(`${M}/__visits?${q}`);
const day = d => new Date(Date.now() - d * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const win = { from: day(7), to: day(1) };

await get('reset=1');
await get('add=visit&utm=shiva-sutras-oct2026&content=ad1&visitors=120');   // the campaign's 200 visitors are its two ads' (as Vercel counts them)
 await get('add=visit&utm=shiva-sutras-oct2026&content=ad2&visitors=80');
await get('add=event&name=checkout_click&utm=shiva-sutras-oct2026&content=ad1&visitors=24&count=30'); await get('add=event&name=checkout_click&utm=shiva-sutras-oct2026&content=ad2&visitors=2&count=2');
await get('add=event&name=checkout_email&utm=shiva-sutras-oct2026&visitors=15');
await get('add=visit&utm=52639815354960&visitors=150');

const pv = await V.readPageVisits(win);
ck('read: visitors, Enroll clicks and email-step continues per tag', pv.ok && pv.tags['shiva-sutras-oct2026'].visitors === 200 && pv.tags['shiva-sutras-oct2026'].click_visitors === 26 && pv.tags['shiva-sutras-oct2026'].emails === 15, JSON.stringify(pv.tags['shiva-sutras-oct2026']));
const v = V.visitsFor(pv, { tag: 'Shiva-Sutras-Oct2026', meta: { clicks: 600 } });
ck('found by its tag (any case): 13% clicked Enroll, a third of Meta’s clicks arrived', v.found && v.enroll_rate === 13 && v.arrive_rate === 33, JSON.stringify(v));
const lines = V.visitLines(v, '1 Dec to 7 Dec');
ck('the lines: visits, Enroll, the email step, Meta’s clicks in plain words', /^200 people reached the page from this campaign in 1 Dec to 7 Dec \(Meta counted 600 clicks of every kind, so 33% of them arrived\)\. 26 clicked Enroll \(13%\), and 15 went on past the email step to Kit\.$/.test(lines[0]), lines[0]);
ck('the “few of Meta’s clicks arrive” note at 33%', lines.some(l => /Fewer than 4 in 10/.test(l)));
ck('by ad: the ad whose visitors click Enroll most, and least, as a lead for the next test (never “spend more”)', lines.some(l => /“ad1” brings visitors who click Enroll most \(20% of 120\); “ad2” least \(3% of 80\)\. A lead for the next creative test, not a reason to spend more\./.test(l)), JSON.stringify(lines));
const byId = V.visitsFor(pv, { tag: '', metaId: '52639815354960', meta: { clicks: 160 } });
ck('a campaign whose links carry Meta’s campaign number is found with no tag set', byId.found && byId.visitors === 150);
const lazy = V.visitLines(V.visitsFor({ ok: true, tags: { t: { visitors: 300, click_visitors: 3, clicks: 3, emails: 0, ads: {} } } }, { tag: 't' }));
ck('many visitors, few Enroll clicks: “the page isn’t moving them”', lazy.some(l => /the page isn’t moving them/.test(l)));
ck('no visits with this tag: said plainly', /No page visits to show: no page visits arrived/.test(V.visitLines(V.visitsFor(pv, { tag: 'nothing-here' }))[0]));

const keep = process.env.VERCEL_ANALYTICS_TOKEN;
delete process.env.VERCEL_ANALYTICS_TOKEN;
let off = await V.readPageVisits(win);
ck('not connected: a plain note, never a crash', !off.ok && off.connected === false && /VERCEL_ANALYTICS_TOKEN/.test(off.note));
process.env.VERCEL_ANALYTICS_TOKEN = 'wrong';
off = await V.readPageVisits(win);
ck('a refused key: says to check the key', !off.ok && /didn’t accept the analytics key/.test(off.note));
process.env.VERCEL_ANALYTICS_TOKEN = keep;
await get('fail=402'); off = await V.readPageVisits(win); await get('fail=0');
ck('no Plus on the team: says Plus is needed', !off.ok && /Web Analytics Plus/.test(off.note), off.note);
const cache = new Map(); await V.readPageVisits({ ...win, cache }); await get('add=visit&utm=shiva-sutras-oct2026&visitors=999');
ck('one read per run with a cache', (await V.readPageVisits({ ...win, cache })).tags['shiva-sutras-oct2026'].visitors === 200);

ck('a new ad’s link gets its own ad tag; a link that has one keeps it', MA.linkForAd('https://www.embodiedphilosophy.com/lp/kali?utm_source=meta&utm_campaign=kali', 'Ad 3 · Saṅkalpa').endsWith('utm_campaign=kali&utm_content=ad-3-sankalpa') && MA.linkForAd('https://x.test/?utm_content=keep', 'Ad 1') === 'https://x.test/?utm_content=keep');

// the rules never read visits: their source has no reference to them
const fs = await import('node:fs');
const rulesSrc = ['adsrules.js', 'adswatch.js', 'adsautonomy.js'].map(f => fs.readFileSync(new URL(`../../lib/ops/${f}`, import.meta.url), 'utf8')).join('\n');
ck('the rules and the safety net never read page visits (visits never move a budget)', !/pagevisits/.test(rulesSrc));
await get('reset=1');
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
