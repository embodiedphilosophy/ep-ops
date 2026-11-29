// Launch results (lib/ops/launchresults.js, lib/ops/utmtag.js), in node against the mock sheet on :4555: `source scripts/ops-test/env.sh`, run.sh running. Nothing real is contacted.
// The designed world (launch-results-world.mjs) goes into the mock's Transactions tab, is read back through readLaunchSales, and buildResults is checked three ways: the hand-added figures (literals below), an
// independent oracle written from the rules alone (it sees only each row's intended bucket), and the invariants (every sale once; emails + ads + other = all revenue). Also: privacy (no address, name, customer id or note),
// the layout the real tab has TODAY (no Medium or Content column), a tab that can't be read, the "so far" labelling, and the email-link tagging (off changes nothing, on adds the tags once).
process.removeAllListeners('warning');
const MOCK = 'http://localhost:4555';
if (process.env.KIT_BASE !== `${MOCK}/kit/v4`) { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const post = (path, body) => fetch(`${MOCK}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
const LR = await import('../../lib/ops/launchresults.js'), W = await import('./launch-results-world.mjs'), U = await import('../../lib/ops/utmtag.js');
const { buildResults, readLaunchSales, bucketOf } = LR;
const TODAY = new Date().toISOString().slice(0, 10), ago = n => new Date(Date.parse(TODAY + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const E = ['EM011', 'EM012', 'EM013', 'EM014', 'EM015', 'EM016'], KIT_X = 7006, KIT = [7001, 7002, 7003, 7004, 7005];
const window = { from: ago(8), to: ago(3) };
const STATS = [[2000, 800, 100], [1000, 500, 100], [4000, 1000, 100], [500, 300, 100], [1000, 300, 40]];
const emails = [...E.map((id, i) => ({ id, name: `Email ${i}`, day: ago(8 - i), state: i < 5 ? 'sent' : 'planned', kit_id: i < 5 ? String(KIT[i]) : '', stats: i < 5 ? { recipients: STATS[i][0], opens: STATS[i][1], clicks: STATS[i][2] } : null })),
  { id: `K${KIT_X}`, name: 'Kit-only email', day: ago(5), state: 'sent', kit_id: String(KIT_X), stats: { recipients: 800, opens: 400, clicks: 40 } }];
const camps = [['LW_1', 'EP — Cyber Week 2026 — The Open Library (CM26)'], ['LW_2', 'EP — Cyber Week 2026 — Open Library retargeting (CM26R)']].map(([k, name]) => ({ key: `meta:${k}`, name, made_in_ops: false, tags: W.AD_TAGS[k], spend_cents: W.META[k].spend, impressions: W.META[k].impressions, clicks: W.META[k].clicks, purchases: W.META[k].purchases, revenue_cents: W.META[k].revenue,
  daily: Array.from({ length: 6 }, (_, i) => ({ day: ago(8 - i), spend_cents: W.META[k].spend / 6 })), adsets: k === 'LW_1' ? [{ name: 'Set A', spend_cents: 20000, impressions: 3000, clicks: 70, purchases: 7, revenue_cents: 40000 }, { name: 'Set B', spend_cents: 16000, impressions: 3000, clicks: 50, purchases: 5, revenue_cents: 32000 }] : [] }));
const list = W.sales(E, KIT_X);
await post('/__txns', { values: W.sheet(list, TODAY) });
const led = await readLaunchSales({ ...window, now: new Date(), fresh: true });
const launch = { id: 'L001', name: W.LAUNCH_NAME };
const R = buildResults({ launch, window, today: TODAY, emails, ads: { campaigns: camps }, ledger: led, tags: [W.LAUNCH_TAG] });

// ---- the reading
ck('the sheet is read: ok, six columns of tags found', led.ok && led.columns.source && led.columns.campaign && led.columns.medium && led.columns.content, JSON.stringify(led.columns));
ck('rows left out are counted: 1 with no charge id, 1 unreadable date, 1 repeated charge, 2 outside the window', JSON.stringify(led.skipped) === JSON.stringify({ no_id: 1, no_date: 1, duplicate: 1, outside: 2 }), JSON.stringify(led.skipped));
ck('55 rows in the window are kept (53 sales, one refunded in full, one free)', led.sales.length === 55, String(led.sales.length));
ck('a sale is what the customer kept: the $40 sale with $15 refunded is $25', led.sales.some(s => s.gross === 4000 && s.cents === 2500));
ck('the PayPal row is read as PayPal', led.sales.filter(s => s.gateway === 'paypal').length === 1);
ck('only day, amounts, gateway and four tags are kept of a row', led.sales.every(s => Object.keys(s).sort().join() === 'campaign,cents,content,day,gateway,gross,medium,refunds,source'));
// ---- hand-added figures
const t = R.emails.rows, by = i => t.find(r => r.id === E[i]);
ck('E0: 3 purchases, $130, per 1,000 sent $65', by(0).purchases === 3 && by(0).cents === 13000 && by(0).per_1000_cents === 6500, JSON.stringify(by(0)));
ck('E1: 3 purchases $65 (one found by Kit’s own number for it), per 1,000 $65', by(1).purchases === 3 && by(1).cents === 6500 && by(1).per_1000_cents === 6500);
ck('E2: 1 purchase $97, per 1,000 $24.25', by(2).purchases === 1 && by(2).cents === 9700 && by(2).per_1000_cents === 2425);
ck('E3: a sent email nobody bought from: 0 and $0', by(3).purchases === 0 && by(3).cents === 0 && by(3).per_1000_cents === 0);
ck('E4: 3 purchases $45 (the part-refunded sale counts $25)', by(4).purchases === 3 && by(4).cents === 4500 && by(4).per_1000_cents === 4500);
ck('E5 (not sent): no numbers from Kit, dashes not zeros', by(5).recipients === null && by(5).per_1000_cents === null && by(5).purchases === 0);
ck('the extra Kit email: 1 purchase $60, per 1,000 $75', t.find(r => r.id === `K${KIT_X}`).cents === 6000 && t.find(r => r.id === `K${KIT_X}`).per_1000_cents === 7500);
ck('"Email, not tied to one email": 5 purchases $92', R.emails.general.purchases === 5 && R.emails.general.cents === 9200, JSON.stringify(R.emails.general));
ck('TOTAL EMAILS: 16 purchases $489; sent to 9,300, opened 3,300, clicked 480', R.emails.total.purchases === 16 && R.emails.total.cents === 48900 && R.emails.total.recipients === 9300 && R.emails.total.opens === 3300 && R.emails.total.clicks === 480, JSON.stringify(R.emails.total));
const ad = k => R.ads.rows.find(r => r.key === `meta:${k}`);
ck('ad LW_1: real sales 5, $350; Meta says $360 spent, 12 purchases, $720', ad('LW_1').real.purchases === 5 && ad('LW_1').real.cents === 35000 && ad('LW_1').meta.spend_cents === 36000 && ad('LW_1').meta.purchases === 12 && ad('LW_1').meta.revenue_cents === 72000);
ck('ad LW_2: real sales 2, $90', ad('LW_2').real.purchases === 2 && ad('LW_2').real.cents === 9000);
ck('the launch’s own tag no campaign owns: pooled, 2 sales $110', R.ads.general.purchases === 2 && R.ads.general.cents === 11000);
ck('returns per ad: LW_1 Meta 2, real 0.97; LW_2 Meta 1, real 0.5', ad('LW_1').return_meta === 2 && ad('LW_1').return_real === 0.97 && ad('LW_2').return_meta === 1 && ad('LW_2').return_real === 0.5, `${ad('LW_1').return_real} ${ad('LW_2').return_real}`);
ck('ad sets are listed with Meta’s numbers only', ad('LW_1').adsets.length === 2 && ad('LW_1').adsets[0].return_meta === 2);
ck('TOTAL ADS: spend $540, 12,000 shown, 240 clicks, Meta 18 purchases $900; real 9 sales $550', R.ads.total.spend_cents === 54000 && R.ads.total.impressions === 12000 && R.ads.total.clicks === 240 && R.ads.total.purchases === 18 && R.ads.total.revenue_cents === 90000 && R.ads.total.real.purchases === 9 && R.ads.total.real.cents === 55000);
ck('OTHER: 28 purchases $472 (no tag 23 $335, a tag for something else 2 $64, another campaign’s ad tag 1 $18, another launch’s email tag 1 $22, this launch’s tag with no channel 1 $33)',
  R.other.purchases === 28 && R.other.cents === 47200 && R.other.parts.no_tag.cents === 33500 && R.other.parts.no_tag.purchases === 23 && R.other.parts.tag_other.cents === 6400 && R.other.parts.ad_other.cents === 1800 && R.other.parts.email_other.cents === 2200 && R.other.parts.mine_unknown.cents === 3300, JSON.stringify(R.other));
ck('GRAND TOTAL: 53 purchases $1,511 = emails 489 + ads 550 + other 472', R.grand.purchases === 53 && R.grand.cents === 151100 && R.emails.total.cents + R.ads.total.real.cents + R.other.cents === R.grand.cents);
ck('ad cost $540; after ad costs $971; back per $1: all revenue 2.8, ad-tagged only 1.02', R.spend_cents === 54000 && R.after_cost_cents === 97100 && R.return_all === 2.8 && R.return_ads_only === 1.02 && R.target_return === 1.5, `${R.after_cost_cents} ${R.return_all} ${R.return_ads_only}`);
ck('tag coverage: 25 of 53 followed to an email or an ad, 30 carry some tag, 23 none', R.coverage.sales === 53 && R.coverage.followed === 25 && R.coverage.tagged === 30 && R.coverage.untagged === 23 && R.coverage.other_tag === 5, JSON.stringify(R.coverage));
ck('refunds: $1,606 gross in the window, $95 refunded (the part refund and the full one)', R.refunds.gross_cents === 160600 && R.refunds.refunded_cents === 9500, JSON.stringify(R.refunds));
ck('a window that has ended is not "so far"', R.so_far === false);
// ---- the chart
ck('the chart has six days, and each day’s buckets add up to that day’s sales', R.chart.length === 6 && R.chart.reduce((n, d) => n + d.email_cents + d.ads_cents + d.other_cents, 0) === 151100, String(R.chart.length));
ck('the chart’s ad spend adds up to the ad cost', R.chart.reduce((n, d) => n + d.spend_cents, 0) === 54000);
// ---- the oracle: only each row's intended bucket, none of the app's code
const kept = list.filter(x => x.want !== 'none'), sumBy = f => kept.filter(f).reduce((s, x) => ({ n: s.n + 1, c: s.c + Math.round(x.gross * 100) - Math.round((x.refunds || 0) * 100) }), { n: 0, c: 0 });
const o = { email: sumBy(x => x.want.startsWith('email:') || x.want === 'email_any'), ad: sumBy(x => x.want.startsWith('ad')), other: sumBy(x => x.want.startsWith('other')) };
ck('oracle: emails, ads and other match the app', R.emails.total.purchases === o.email.n && R.emails.total.cents === o.email.c && R.ads.total.real.purchases === o.ad.n && R.ads.total.real.cents === o.ad.c && R.other.purchases === o.other.n && R.other.cents === o.other.c, JSON.stringify(o));
for (const [i, id] of E.entries()) { const m = sumBy(x => x.want === `email:${i}`); ck(`oracle: email ${i} purchases and revenue`, by(i).purchases === m.n && by(i).cents === m.c); }
for (const k of ['LW_1', 'LW_2']) { const m = sumBy(x => x.want === `ad:${k}`); ck(`oracle: ${k} real sales`, ad(k).real.purchases === m.n && ad(k).real.cents === m.c); }
ck('oracle: pooled ads', (m => R.ads.general.purchases === m.n && R.ads.general.cents === m.c)(sumBy(x => x.want === 'ad_any')));
// ---- each sale once
const ctx = { emailBy: new Map(E.flatMap((id, i) => [[id.toLowerCase(), id], ...(i < 5 ? [[String(KIT[i]), id]] : [])]).concat([[String(KIT_X), `K${KIT_X}`]])), launchTags: new Set([W.LAUNCH_TAG, ...camps.flatMap(c => c.tags)]), adOwner: new Map(camps.flatMap(c => c.tags.map(g => [g, [c.key]]))) };
const kinds = led.sales.filter(s => s.cents > 0).map(s => bucketOf(s, ctx).kind);
ck('every counted sale lands in exactly one bucket (53 of 53)', kinds.length === 53 && kinds.every(k => ['email', 'email_any', 'ad', 'ad_any', 'other'].includes(k)));
ck('two ad campaigns sharing one tag do not claim its sales: they go to the pooled line', (r => r.kind === 'ad_any')(bucketOf({ source: 'meta', campaign: 'shared', medium: '', content: '' }, { ...ctx, launchTags: new Set(['shared']), adOwner: new Map([['shared', ['a', 'b']]]) })));
ck('an email id wins over an ad tag on the same sale', bucketOf({ source: 'meta', medium: 'paid_social', campaign: 'cm26', content: E[0].toLowerCase() }, ctx).kind === 'email');
// ---- privacy
const all = JSON.stringify({ R, led });
ck('no address, name, customer id or note anywhere in the answer', !/marker|example\.invalid|cus_|@|ch_MARKER|PPC_/i.test(all));
// ---- the layout the real tab has today
await post('/__txns', { values: W.sheet(list, TODAY, W.HEAD.filter(h => h !== 'Medium' && h !== 'Content')) });
const today = await readLaunchSales({ ...window, now: new Date(), fresh: true });
const R2 = buildResults({ launch, window, today: TODAY, emails, ads: { campaigns: camps }, ledger: today, tags: [W.LAUNCH_TAG] });
ck('today’s tab (no Medium or Content column): readable, and says so', today.ok && !today.columns.medium && !today.columns.content);
ck('…no sale can be tied to ONE email: every per-email row is empty and the total is unchanged', R2.emails.rows.every(r => r.purchases === 0) && R2.grand.cents === R.grand.cents);
ck('…sales that name the launch and Kit still show as email, not tied to one email; Meta-tagged ones as ads (by source and campaign)', R2.emails.general.purchases >= 4 && R2.ads.rows.some(r => r.real && r.real.purchases > 0));
ck('…and the sum is still the whole: emails + ads + other = grand', R2.emails.total.cents + R2.ads.total.real.cents + R2.other.cents === R2.grand.cents);
// ---- failure and empty states
await fetch(`${MOCK}/__txns?reset=1`);
const none = await readLaunchSales({ ...window, now: new Date(), fresh: true });
ck('no Transactions tab: not ok, a plain reason, no throw', !none.ok && /revenue sheet/i.test(none.reason) && !/https?:|[A-Za-z0-9_-]{30,}/.test(none.reason), none.reason);
const R3 = buildResults({ launch, window, today: TODAY, emails, ads: { campaigns: camps }, ledger: none, tags: [] });
ck('with no sales the totals are zero and the ad cost is still there', R3.grand.cents === 0 && R3.spend_cents === 54000 && R3.after_cost_cents === -54000 && R3.return_all === 0);
await post('/__txns', { values: [['Transactions'], [''], ['Date', 'Gross']] });
const miss = await readLaunchSales({ ...window, now: new Date(), fresh: true });
ck('a tab missing a needed heading says which', !miss.ok && /Refunds/.test(miss.reason), miss.reason);
await post('/__txns', { values: W.sheet([], TODAY) });
const empty = await readLaunchSales({ ...window, now: new Date(), fresh: true });
ck('a tab with no sales yet is ok with nothing in it', empty.ok && empty.sales.length === 0);
const R4 = buildResults({ launch, window: { from: ago(0), to: ago(-5) }, today: TODAY, emails: [], ads: { campaigns: [] }, ledger: empty, tags: [] });
ck('a launch that is running is "so far", and with no ads the return is a dash, not a zero', R4.so_far === true && R4.return_all === null && R4.chart.length === 1, JSON.stringify([R4.so_far, R4.return_all, R4.chart.length]));
const R5 = buildResults({ launch, window: { from: ago(-3), to: ago(-9) }, today: TODAY, emails: [], ads: { campaigns: [] }, ledger: empty, tags: [] });
ck('a launch that has not started yet has an empty chart and zeros', R5.chart.length === 0 && R5.grand.cents === 0 && R5.so_far === true);
await fetch(`${MOCK}/__txns?reset=1`);
// ---- email link tags
const utm = U.emailUtm({ name: W.LAUNCH_NAME }, 'EM012');
ck('the email tags: kit, email, the launch’s tag, the email’s id in lower case', JSON.stringify(utm) === JSON.stringify({ utm_source: 'kit', utm_medium: 'email', utm_campaign: W.LAUNCH_TAG, utm_content: 'em012' }), JSON.stringify(utm));
const html = '<a href="https://embodiedphilosophy.com/x">a</a><a href="https://go.embodiedphilosophy.com/p?ref=1&amp;z=2" target="_blank">b</a><a href="https://us02web.zoom.us/j/123">zoom</a><a href="https://embodiedphilosophy.com/y?utm_source=hand">c</a><a href="mailto:a@b.c">m</a><a href="https://embodiedphilosophy.com.evil.example/q">d</a>';
ck('off (no tags given): the email is exactly as it was', U.tagHtml(html, null) === html);
const on = U.tagHtml(html, utm);
ck('on: EP links get all four tags, once', (on.match(/utm_content=em012/g) || []).length === 2 && (on.match(/utm_source=kit/g) || []).length === 2 && (on.match(/utm_campaign=cyber-week-the-open-library/g) || []).length === 2);
ck('on: a link that already has a utm tag is left exactly as it was', on.includes('<a href="https://embodiedphilosophy.com/y?utm_source=hand">c</a>'));
ck('on: a Zoom link, a mailto and a look-alike address are never touched', on.includes('href="https://us02web.zoom.us/j/123"') && on.includes('href="mailto:a@b.c"') && on.includes('href="https://embodiedphilosophy.com.evil.example/q"'));
ck('on: the link’s own parameters are kept and “&” stays escaped', on.includes('ref=1&amp;z=2&amp;utm_source=kit') || /ref=1&amp;z=2&amp;utm_/.test(on));
ck('on, a second time: nothing is tagged twice', U.tagHtml(on, utm) === on);
ck('the ad tag is the same one the ad drafts use', U.utmFor({ name: W.LAUNCH_NAME }).utm_campaign === W.LAUNCH_TAG && U.utmFor({ name: W.LAUNCH_NAME }).utm_medium === 'paid_social');
console.log(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
