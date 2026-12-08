// The website's matched Kit sales as real sales (lib/ops/sitepurchasetags.js, lib/ops/adsrealsales.js), in node against the mock (:4555: Kit's
// purchases and the website's /api/ads/purchase-tags, set with /__sitetags). `source scripts/ops-test/env.sh`, mock running. Nothing real is contacted.
process.removeAllListeners('warning');
const M = 'http://localhost:4555';
if (process.env.SITE_URL !== `${M}/site`) { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
let bad = 0;
const ck = (n, c, extra = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, extra); } };
const T = await import('../../lib/ops/sitepurchasetags.js'), RS = await import('../../lib/ops/adsrealsales.js');
const day = d => new Date(Date.now() - d * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// pure
{
  const kit = [{ day: '2026-12-07', product: 'Śiva Sūtras', utm_campaign: '', count: 5, cents: 7200 }, { day: '2026-12-07', product: 'Other course', utm_campaign: '', count: 1, cents: 500 }];
  const site = [{ day: '2026-12-07', product: 'Śiva Sūtras', utm_campaign: 'shiva-dec', count: 2, cents: 1500 }];
  const o = T.overlayTags(kit, site), tot = o.reduce((n, r) => n + r.count, 0);
  ck('a matched sale moves from untagged to its tag: never counted twice', tot === 6 && o.find(r => r.utm_campaign === 'shiva-dec')?.count === 2 && o.find(r => r.product === 'Śiva Sūtras' && !r.utm_campaign)?.count === 3, JSON.stringify(o));
}

delete process.env.ADS_TAGS_KEY;
await fetch(`${M}/__sales?reset=1`); await fetch(`${M}/__sitetags?reset=1`);
await fetch(`${M}/__sales?add=kit&utm=&count=3&cents=1500&day=${day(1)}`);
let s = await RS.readRealSales({ now: new Date() });
ck('without ADS_TAGS_KEY: Kit is read as before, the website isn’t asked', s.kit.ok && s.kit.site?.connected === false && !s.kit.rows.some(r => r.utm_campaign === 'shiva-dec'));

process.env.ADS_TAGS_KEY = 'mock-ads-tags-key';
await fetch(`${M}/__sitetags?add=1&utm=shiva-dec&product=Meditation%20Pass&count=1&cents=500&day=${day(1)}`);
s = await RS.readRealSales({ now: new Date() });
ck('with the key: the website’s matched sales arrive as tagged Kit sales, and tagging counts as working', s.kit.site?.ok === true && s.kit.rows.some(r => r.utm_campaign === 'shiva-dec' && r.count === 1) && s.tagged === true, JSON.stringify(s.kit.rows.filter(r => r.utm_campaign)));
const tags = new Map([['shiva-dec', 1]]);
const r = RS.realFor({ sales: s, campaign: { utm: { utm_campaign: 'shiva-dec' } }, tags, from: day(3), to: day(1), meta: { spend_cents: 2000, revenue_cents: 1000, purchases: 2 } });
ck('a campaign with that tag is matched: one real sale of $5.00 beside Meta’s two', r.attributable && r.count === 1 && r.cents === 500 && r.factor === 0.5, JSON.stringify(r));

process.env.ADS_TAGS_KEY = 'wrong-key';
s = await RS.readRealSales({ now: new Date() });
ck('a wrong key: Kit still counts (untagged), with a plain note about the key', s.kit.ok && s.kit.site?.ok === false && /same in Ops and on the website/.test(s.kit.site.note));
process.env.ADS_TAGS_KEY = 'mock-ads-tags-key'; await fetch(`${M}/__sitetags?fail=1`);
s = await RS.readRealSales({ now: new Date() });
ck('the website down: Kit still counts (untagged), never a crash', s.kit.ok && s.kit.site?.ok === false && /couldn’t give/.test(s.kit.site.note));
ck('nothing about a buyer in what came back from the website', !/@|email/i.test(JSON.stringify(s.kit.rows.filter(r => r.utm_campaign))));
await fetch(`${M}/__sitetags?reset=1`); await fetch(`${M}/__sales?reset=1`);
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
