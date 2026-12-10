// Ads › Build (lib/ops/adsbuild.js, and "no ads yet" in lib/ops/adsnewset.js) in node, on an in-process Postgres (PGlite) and the Meta mock (:4556, the 'account' world). `source env.sh`, run.sh running.
// Nothing real: Meta is the mock, the database is PGlite, the pictures are made here.
//   - by hand: the campaign plan (name, goal, budget on the campaign or the ad sets, the ceiling, the end date), the copy (limits, link, button), the tracking tags, cutting a picture to four sizes
//   - the choices: campaigns made outside Ops that can take something new (not Ops-built, archived or ended), with their ad sets
//   - live changes off: a new campaign and a new ad are recorded only, nothing sent
//   - live changes on (at the mock): a campaign made PAUSED for sales with an end date; it shows in Live at once; its first ad set with no ads (from the goal, Ops' pixel), kept paused;
//     a new ad: four pictures, one creative with the words and the tagged link, an ad in each picked ad set switched on; Reverse pauses them; refusals; Meta saying no part-way
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (process.env.META_ADS_BASE !== 'http://localhost:4556') { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
const MT = 'http://localhost:4556';
await fetch(`${MT}/__reset`);
const B = await import('../../lib/ops/adsbuild.js'), N = await import('../../lib/ops/adsnewset.js'), M = await import('../../lib/ops/adsmanual.js'), A = await import('../../lib/ops/adsaccount.js'), S = await import('../../lib/ops/adsstore.js'), MA = await import('../../lib/ops/meta-ads.js'), L = await import('../../lib/ops/adslive.js');
const sharp = (await import('sharp')).default;
const log = async () => (await (await fetch(`${MT}/__log`)).json()).requests;
const writes = async () => (await log()).filter(r => r.write);
const pic = async (w, h) => (await sharp({ create: { width: w, height: h, channels: 3, background: { r: 120, g: 90, b: 60 } } }).jpeg().toBuffer()).toString('base64');

// ---- By hand
const today = '2026-12-10';
let p = B.campaignPlan({ name: '  Kali:  winter enrollment ', goal: 'sales', budget_on: 'adsets', end_date: '2027-01-26' }, today);
ck('campaign plan: the name tidied, sales is Purchase, no campaign budget, the end of that day', p.name === 'Kali: winter enrollment' && p.goal === 'Purchase' && p.cents === 0 && /^2027-01-26T23:59/.test(p.stop));
ck('campaign plan: one shared budget, in dollars, up to $300', B.campaignPlan({ name: 'Abc', goal: 'leads', budget_on: 'campaign', dollars: '50' }, today).cents === 5000 && /\$300/.test(B.campaignPlan({ name: 'Abc', goal: 'leads', budget_on: 'campaign', dollars: '301' }, today).error || ''));
ck('campaign plan: refused without a name, a goal, a budget place, or with an end date that has passed', !!B.campaignPlan({ name: 'ab', goal: 'sales', budget_on: 'adsets' }, today).error && !!B.campaignPlan({ name: 'Abc', goal: 'fame', budget_on: 'adsets' }, today).error && !!B.campaignPlan({ name: 'Abc', goal: 'sales' }, today).error && !!B.campaignPlan({ name: 'Abc', goal: 'sales', budget_on: 'adsets', end_date: '2026-12-10' }, today).error && !!B.campaignPlan({ name: 'Abc', goal: 'sales', budget_on: 'campaign', dollars: 'lots' }, today).error);
let cp = B.copyPlan({ headline: 'Meet the Goddess', text: 'Line one\r\n\r\n\r\nLine two  ', link: 'https://embodiedphilosophy.com/lp/kali', cta: 'SIGN_UP' });
ck('copy: the main text keeps one blank line, the button and link are kept', cp.text === 'Line one\n\nLine two' && cp.cta === 'SIGN_UP' && cp.link.host === 'embodiedphilosophy.com' && cp.warn.length === 0);
ck('copy: long words are allowed but warned about', B.copyPlan({ headline: 'x'.repeat(50), text: 'y'.repeat(200), link: 'https://a.b/c' }).warn.length === 2);
ck('copy: refused with no headline, no text, a made-up button, http, or too long for Meta', !!B.copyPlan({ text: 't', link: 'https://a.b' }).error && !!B.copyPlan({ headline: 'h', link: 'https://a.b' }).error && !!B.copyPlan({ headline: 'h', text: 't', link: 'https://a.b', cta: 'BUY' }).error && !!B.copyPlan({ headline: 'h', text: 't', link: 'http://a.b' }).error && !!B.copyPlan({ headline: 'h'.repeat(256), text: 't', link: 'https://a.b' }).error);
const tl = new URL(B.taggedLink(new URL('https://embodiedphilosophy.com/lp/kali?utm_source=email&x=1'), 'Kali: Winter', 'Meet the Goddess')).searchParams;
ck('the link: tags added (medium, campaign, ad), a tag already there kept, other parts kept', tl.get('utm_source') === 'email' && tl.get('utm_medium') === 'paid_social' && tl.get('utm_campaign') === 'kali-winter' && tl.get('utm_content') === 'meet-the-goddess' && tl.get('x') === '1');
const four = await B.cutFour(Buffer.from(await pic(1600, 1000), 'base64'));
const dims = {}; for (const [r, b] of Object.entries(four.sizes || {})) { const m = await sharp(b).metadata(); dims[r] = `${m.width}x${m.height}`; }
ck('a picture is cut to the four sizes', dims['9:16'] === '1080x1920' && dims['4:5'] === '1080x1350' && dims['1:1'] === '1080x1080' && dims['1.91:1'] === '1200x628', JSON.stringify(dims));
ck('too small, or not a picture: refused, saying why', /at least 600/.test((await B.cutFour(Buffer.from(await pic(500, 800), 'base64'))).error || '') && /isn’t a picture/.test((await B.cutFour(Buffer.from('hello'))).error || ''));
ck('a sales ad set with no ads: from the goal, with the pixel', JSON.stringify(N.blankLike('OUTCOME_SALES', 'PIX9')) === JSON.stringify({ optimization_goal: 'OFFSITE_CONVERSIONS', billing_event: 'IMPRESSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', promoted_object: { pixel_id: 'PIX9', custom_event_type: 'PURCHASE' }, needs_pixel: true }) && N.blankLike('OUTCOME_ENGAGEMENT', 'P') === null && !N.blankLike('OUTCOME_TRAFFIC', '').needs_pixel);

// ---- The account world
Object.assign(process.env, { META_ADS_TOKEN: 'mock-ads-token-build-test', META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1' }); delete process.env.META_ADS_LIVE;
await fetch(`${MT}/__world?name=account`);
await S.ensureAdsTables();
await S.createRow('campaigns', { name: 'Ops built: Kali', meta_campaign_id: 'W_OPS1' }).catch(() => {});
A.forgetAccountCache();
const t0 = new Date();
await A.saveFromWatch({ account: { ok: true, timezone_name: 'America/New_York' }, campaigns: await MA.listAllCampaigns(), adsets: await MA.listAllAdSets(), tz: 'America/New_York', today: t0.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) }).catch(e => console.log('(save look)', e.message));
let ch = await B.buildChoices();
ck('choices: campaigns made outside Ops, each with its ad sets', ch.ok && ch.campaigns.some(c => c.id === 'W_SETS' && c.adsets.length === 2), JSON.stringify(ch.campaigns.map(c => c.id)));
ck('choices: no archived or ended campaign', !ch.campaigns.some(c => ['W_ARCH', 'W_PAST', 'W_ENDED'].includes(c.id)), ch.campaigns.map(c => `${c.id}:${c.status}:${c.status_word}`).join());
ck('choices: the goals, buttons and limits for the forms', ch.goals.sales && ch.ctas.LEARN_MORE === 'Learn more' && ch.limits.headline === 40 && ch.campaign_ceiling_cents === 30000);

// ---- Live changes off
await fetch(`${MT}/__log?reset=1`);
let r = await B.newCampaign({ name: 'Kali: winter enrollment', goal: 'sales', budget_on: 'adsets', end_date: '2027-01-26' }, 'Jacob Kyle');
ck('switch off: a new campaign is recorded only, saying what would be made', r.ok && r.dryRun && /Kali: winter enrollment/.test(r.message) && /ending 26 January 2027/.test(r.message), JSON.stringify(r));
const big = await pic(1600, 1000);
const adBody = (x = {}) => ({ campaign: 'W_SETS', adsets: ['as_W_SETS_1'], picture: { kind: 'upload', base64: `data:image/jpeg;base64,${big}` }, headline: 'Meet the Goddess', text: 'Ten evenings with Kali.', link: 'https://embodiedphilosophy.com/lp/kali', cta: 'SIGN_UP', ...x });
r = await B.newAd(adBody(), 'Jacob Kyle');
ck('switch off: a new ad is recorded only', r.ok && r.dryRun && /Meet the Goddess/.test(r.message), JSON.stringify(r));
ck('switch off: nothing written to Meta', (await writes()).length === 0);
const ch1 = await M.listChanges();
ck('switch off: both in the changes as Recorded only, with no Reverse', ch1.filter(a => ['meta_campaign_new', 'meta_ad_new'].includes(a.kind)).length === 2 && ch1.every(a => !['meta_campaign_new', 'meta_ad_new'].includes(a.kind) || (a.dry_run && !a.can_reverse)));

// ---- Refusals (before any write)
ck('an ad set from another campaign is refused', (await B.newAd(adBody({ adsets: ['as_W_OK1'] }), 'J')).status === 409);
ck('no ad set picked is refused', (await B.newAd(adBody({ adsets: [] }), 'J')).status === 400);
ck('no picture is refused', (await B.newAd(adBody({ picture: null }), 'J')).status === 400);
ck('a picture that is too small is refused', /at least 600/.test((await B.newAd(adBody({ picture: { kind: 'upload', base64: await pic(400, 400) } }), 'J')).error || ''));
ck('a broken upload is refused', (await B.newAd(adBody({ picture: { kind: 'upload', base64: 'not*base64' } }), 'J')).status === 400);
ck('an ended campaign is refused', /has ended/.test((await B.newAd(adBody({ campaign: 'W_PAST' }), 'J')).error || ''));
ck('still nothing written to Meta', (await writes()).length === 0);

// ---- Live changes on (at the mock)
process.env.META_ADS_LIVE = 'live';
await fetch(`${MT}/__log?reset=1`);
r = await B.newCampaign({ name: 'Kali: winter enrollment', goal: 'sales', budget_on: 'adsets', end_date: '2027-01-26' }, 'Jacob Kyle');
const cmk = (await writes()).find(x => /campaigns$/.test(x.path))?.body || {};
ck('switch on: the campaign is made PAUSED, for sales, with the end date and no budget of its own', r.ok && !r.dryRun && cmk.status === 'PAUSED' && cmk.objective === 'OUTCOME_SALES' && /^2027-01-26T23:59/.test(cmk.stop_time) && !cmk.daily_budget && cmk.is_adset_budget_sharing_enabled === false, JSON.stringify(cmk));
const newId = r.campaign_id;
const lv = await L.liveView({ now: new Date() });
ck('it shows in Live at once (paused, no spend yet), and in the Build choices', lv.campaigns.some(c => c.id === newId && c.status === 'PAUSED') && (await B.buildChoices()).campaigns.some(c => c.id === newId && c.adsets.length === 0));
const o = await N.newAdSetOptions(newId);
ck('its first ad set: nothing to copy, so it starts with no ads', o.ok && o.sources.length === 0 && o.blank === true && o.budget.start_cents === 2000, JSON.stringify(o).slice(0, 300));
await fetch(`${MT}/__log?reset=1`);
r = await N.addAdSet({ campaign: newId, source: 'none', audience: { kind: 'interests', items: [{ id: '6003107902433', name: 'Meditation' }] }, countries: ['US'], age_min: 30, age_max: 65, dollars: '20', name: 'Meditators', start: true, seen: o.seen }, 'Jacob Kyle');
const amk = (await writes()).find(x => /adsets$/.test(x.path))?.body || {};
ck('made with no ads: from the goal, Ops’ pixel, $20 a day, kept paused even though Start was ticked', r.ok && amk.optimization_goal === 'OFFSITE_CONVERSIONS' && amk.promoted_object?.pixel_id === 'PIX1' && amk.promoted_object?.custom_event_type === 'PURCHASE' && amk.daily_budget === '2000' && !(await writes()).some(x => x.body?.status === 'ACTIVE') && /no ads yet/.test(r.message), JSON.stringify(r));
const setId = r.adset_id;
ck('and it has no Reverse (nothing is running)', !(await M.listChanges()).find(a => a.kind === 'meta_adset_new' && /Meditators/.test(a.detail))?.can_reverse);

await fetch(`${MT}/__log?reset=1`);
const ch2 = await B.buildChoices();
ck('the new ad set is in the choices for a new ad', ch2.campaigns.find(c => c.id === newId)?.adsets.some(s => s.id === setId));
r = await B.newAd({ campaign: newId, adsets: [setId], picture: { kind: 'upload', base64: big }, headline: 'Meet the Goddess', text: 'Ten evenings with Kali.', description: 'Starts 6 Jan', link: 'https://embodiedphilosophy.com/lp/kali', cta: 'SIGN_UP', name: 'Kali portrait' }, 'Jacob Kyle');
const w = await writes();
const imgs = w.filter(x => /adimages$/.test(x.path)), crw = w.find(x => /adcreatives$/.test(x.path))?.body || {}, ads = w.filter(x => /\/ads$/.test(x.path));
ck('switch on: the four pictures uploaded', r.ok && imgs.length === 4 && imgs.every(x => x.body.bytes?.length > 1000), JSON.stringify(r));
const spec = crw.asset_feed_spec || {};
ck('one creative: the headline, text, description, button, four sized pictures, on the Page', spec.titles?.[0]?.text === 'Meet the Goddess' && spec.bodies?.[0]?.text === 'Ten evenings with Kali.' && spec.descriptions?.[0]?.text === 'Starts 6 Jan' && spec.call_to_action_types?.[0] === 'SIGN_UP' && spec.images?.length === 4 && crw.object_story_spec?.page_id === 'PAGE1');
const lu = new URL(spec.link_urls?.[0]?.website_url || 'https://x');
ck('the link carries the tags: meta, paid_social, the campaign, the ad', lu.pathname === '/lp/kali' && lu.searchParams.get('utm_source') === 'meta' && lu.searchParams.get('utm_campaign') === 'kali-winter-enrollment' && lu.searchParams.get('utm_content') === 'kali-portrait');
ck('the ad made PAUSED in the ad set, then switched on', ads.length === 1 && ads[0].body.adset_id === setId && ads[0].body.status === 'PAUSED' && w.some(x => x.path === r.ad_ids?.[0] && x.body.status === 'ACTIVE'));
ck('the message says its ad set is paused, so it runs once resumed', /runs once its ad set is resumed/.test(r.message));
const hist = (await M.listChanges()).find(a => a.kind === 'meta_ad_new' && !a.dry_run);
ck('in the changes, with a Reverse button', hist && hist.can_reverse);
await fetch(`${MT}/__log?reset=1`);
const rv = await M.reverseChange({ actionId: hist.id, who: 'Jacob Kyle' });
ck('Reverse pauses the ad', rv.ok && /paused/.test(rv.message) && (await writes()).some(x => x.path === r.ad_ids[0] && x.body.status === 'PAUSED'), JSON.stringify(rv));
ck('Reverse again: already done, nothing more', (await M.reverseChange({ actionId: hist.id, who: 'Jacob Kyle' })).already === true);

// a new ad into two ad sets of a campaign made outside Ops; Meta refusing the second
await fetch(`${MT}/__log?reset=1`);
r = await B.newAd(adBody({ adsets: ['as_W_SETS_1', 'as_W_SETS_2'], name: 'Two sets' }), 'Jacob Kyle');
ck('into two ad sets: one creative, two ads', r.ok && (await writes()).filter(x => /adcreatives$/.test(x.path)).length === 1 && (await writes()).filter(x => /\/ads$/.test(x.path)).length === 2, JSON.stringify(r));
await fetch(`${MT}/__mode?failActivate=1`);
r = await B.newAd(adBody({ adsets: ['as_W_SETS_1', 'as_W_SETS_2'], name: 'Half way' }), 'Jacob Kyle');
await fetch(`${MT}/__mode?failActivate=0`);
ck('Meta refusing part-way: told how far it got, in the changes as not gone through', !r.ok && r.status === 502 && /went into 1 of 2 ad sets|went into 0 of 2 ad sets/.test(r.error) && (await M.listChanges()).some(a => /Half way/.test(a.detail) && a.failed && !a.can_reverse), JSON.stringify(r));
delete process.env.META_ADS_LIVE;

console.log(bad ? `${bad} failed` : 'ads build: all checks passed'); process.exit(bad ? 1 : 0);
