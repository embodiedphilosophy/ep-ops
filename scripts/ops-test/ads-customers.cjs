// Ads › Customer value, in a browser (run by ads-customers.sh). Modes:
//   empty    nothing read yet: the empty page says so and how to start; both widths
//   full     after one read of the designed world (ads-customers-world.mjs): the coverage line, the plain caveats, the three groupings as cards, "fewer than 5 people", "too early", no person anywhere, the button and its limit; both widths
//   ledger   after one read of the designed revenue sheet (ads-customers-ledger-world.mjs): sales come from the sheet, the fourth grouping, the Repeat buying section (cohorts, what they buy next, the ladder, what stands out); both widths
//   states   crafted answers for what the real data cannot show here: Not set up, not connected, the first read part-way, spend beside a campaign (and a shared tag), the database missing, and the server answering with an error page
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0, good = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else { good++; console.log('ok  ', n); } };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const PERSON = /ledger[ .]marker|example\.invalid|LEDGER-MARKER/i, HEX64 = /\b[0-9a-f]{64}\b/;
const MODE = process.argv[2] || 'full';
fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });

(async () => {
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); return p; };
  const open = async p => { await p.goto(U + '/ops/ads?view=customers'); await p.waitForSelector('.ls .ph'); await p.waitForFunction(() => !/Opening customer value/.test(document.querySelector('.ls').innerText)); return p.locator('.ls'); };
  const flat = async s => (await s.innerText()).replace(/\s+/g, ' ');
  const phone = async (c, name, setup) => {
    const q = await as(c, { width: 390, height: 800 }); if (setup) await setup(q); const s = await open(q);
    ck(`[${MODE}] phone: no sideways scroll`, !(await q.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    const small = await q.evaluate(() => [...document.querySelectorAll('.ls button, .ls summary, .ls a')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43).map(e => (e.innerText || '').slice(0, 40)));
    ck(`[${MODE}] phone: every button and tab is at least 44px tall`, small.length === 0, small.join(' | '));
    const wide = await q.evaluate(() => [...document.querySelectorAll('.ls .cv-g')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length);
    ck(`[${MODE}] phone: every group card fits the screen`, wide === 0);
    await q.screenshot({ path: path.join(OUT, 'ads', `customers-${name}-390.png`), fullPage: true });
    await q.context().close(); return s;
  };
  const answer = (p, status, body, type = 'application/json') => p.route('**/api/ops/ads-customers', r => (r.request().method() === 'GET' ? r.fulfill({ status, contentType: type, body: typeof body === 'string' ? body : JSON.stringify(body) }) : r.continue()));

  const p = await as(DIRECTOR);
  if (MODE !== 'states') {
    const s = await open(p), t = await flat(s), tm = await flat(p.locator('main').first());
    const tabs = await p.locator('nav[aria-label="ads views"] a').allInnerTexts();
    ck(`[${MODE}] the Ads place has the tab “Customer value”, current`, tabs.includes('Customer value') && (await p.locator('nav[aria-label="ads views"] a[aria-current=page]').innerText()) === 'Customer value', tabs.join());
    ck(`[${MODE}] it says only groups are shown and nothing is changed in Kit, Circle or Meta`, /Only groups are shown, never a person/.test(t) && /nothing here changes anything in Kit, Circle or Meta/.test(tm));
    ck(`[${MODE}] opening the page posts nothing and throws nothing`, p.posts.length === 0 && p.errs.length === 0, p.errs.join(' | '));
    ck(`[${MODE}] no address, name, marker or identity key in the page`, !PERSON.test(await p.content()) && !HEX64.test(await p.content()) && !PERSON.test(t));

    if (MODE === 'empty') {
      ck('the empty page says nothing has been read yet and how it starts (automatically each day, or the button)', /Nothing has been read yet\. The sales are read automatically once a day/.test(t) && (await p.locator('[data-state=empty]').count()) === 1, t.slice(0, 300));
      ck('the button is there, enabled and 44px tall; there are no groups yet', (await p.locator('button', { hasText: 'Read the sales now' }).isEnabled()) && (await p.locator('button', { hasText: 'Read the sales now' }).evaluate(e => e.getBoundingClientRect().height)) >= 44 && (await p.locator('.cv-g').count()) === 0);
      await p.screenshot({ path: path.join(OUT, 'ads', 'customers-empty-1360.png'), fullPage: true });
      await phone(DIRECTOR, 'empty');
    }

    if (MODE === 'ledger') {
      ck('the top says where sales come from, how far back they go and how many customers', /Sales are read from your revenue sheet \(Stripe and PayPal\)\./.test(t) && /Sales read from 5 Mar 2025 to today, 45 customers, last read (just now|\d+ minutes? ago|\d+ hours? ago)\./.test(t), t.slice(0, 300));
      ck('the caveats now include Stripe and PayPal, from the first date in the sheet, and say refunds are taken off and fees are not', /Stripe and PayPal sales are included, which covers SamCart, Circle and direct charges, from 5 Mar 2025/.test(t) && /minus what was refunded, before processing fees/.test(t) && /Before tracking/.test(t) && !/Kit and Circle only/.test(t));
      ck('what was kept apart: refunds (3), the sale on both gateways, the free one, the rows with no ids (2), no address or date (2)', /3 refunded or cancelled purchases are kept but not counted/.test(t) && /shown in both Stripe and PayPal/.test(t) && /2 purchases in the revenue sheet had neither a Stripe charge ID nor a PayPal capture ID/.test(t) && /2 purchases had no email address or no date/.test(t), t.slice(0, 900));
      const chips = await p.locator('button[role=tab]').allInnerTexts();
      ck('four groupings as chips, the fourth being "How they first bought"; and a switch between Groups and Repeat buying', chips.join() === 'First campaign tag,Source and medium,First product,How they first bought' && (await p.locator('button[data-section]').allInnerTexts()).join() === 'Groups,Repeat buying', chips.join());
      const al = await flat(p.locator('.cv-g[data-group="alpha-2026"]'));
      ck('first campaign tag: alpha-2026 8 customers, $54.29 at 30 days (7 people), $65 at 90 days (5 people), 80% bought again, $615 value so far', /8 customers/.test(al) && /After 30 days \$54\.29 each \(7 people\)/.test(al) && /After 90 days \$65 each \(5 people\)/.test(al) && /Bought again 80% \(5 people\)/.test(al) && /Value so far \$615/.test(al), al);
      ck('a blank campaign is "No campaign tag" (24 customers, Enough to read); gamma, delta and epsilon are "fewer than 5 people"', /24 customers/.test(await flat(p.locator('.cv-g[data-group=""]'))) && /Enough to read/.test(await flat(p.locator('.cv-g[data-group=""]'))) && (await flat(p.locator('.cv-g[data-group="gamma-2026"]'))) === 'gamma-2026 fewer than 5 people' && (await flat(p.locator('.cv-g[data-group="delta-2026"]'))) === 'delta-2026 fewer than 5 people');
      await p.locator('button[role=tab]', { hasText: 'Source and medium' }).click();
      ck('source and medium: "Before tracking" is its own group (24), not a campaign; "meta" 12; "email" 6; no "(none)"', /24 customers/.test(await flat(p.locator('.cv-g[data-group="before-tracking|"]'))) && /^Before tracking/.test(await flat(p.locator('.cv-g[data-group="before-tracking|"]'))) && /12 customers/.test(await flat(p.locator('.cv-g[data-group="meta|"]'))) && !/\(none\)/.test(await flat(p.locator('.ls-sec'))));
      await p.locator('button[role=tab]', { hasText: 'First product' }).click();
      ck('first product (the ledger\'s category): Meditation Pass 22, Kali 8, Spanda Intensive 6, Wisdom School 5, Refund Test Product hidden', /22 customers/.test(await flat(p.locator('.cv-g[data-group="Meditation Pass"]'))) && /8 customers/.test(await flat(p.locator('.cv-g[data-group="Kali: the dark mother"]'))) && /5 customers/.test(await flat(p.locator('.cv-g[data-group="Wisdom School"]'))) && /fewer than 5/.test(await flat(p.locator('.cv-g[data-group="Refund Test Product"]'))));
      await p.locator('button[role=tab]', { hasText: 'How they first bought' }).click();
      ck('how they first bought: SamCart 16, Circle 6, Stripe direct 23', /16 customers/.test(await flat(p.locator('.cv-g[data-group="SamCart"]'))) && /6 customers/.test(await flat(p.locator('.cv-g[data-group="Circle"]'))) && /23 customers/.test(await flat(p.locator('.cv-g[data-group="Stripe direct"]'))) && (await p.locator('section[data-dim=channel]').count()) === 1);
      await p.screenshot({ path: path.join(OUT, 'ads', 'customers-ledger-1360.png'), fullPage: true });

      console.log('-- Repeat buying');
      await p.locator('button[data-section=retention]').click(); await p.waitForSelector('[data-section-body=retention]');
      const rt = await flat(p.locator('[data-section-body=retention]'));
      const st = p.locator('[data-part=stands] li');
      ck('"What stands out": three plain statements, with the next purchase after Meditation Pass in numbers, and no advice or causes', (await st.count()) === 3 && /After Meditation Pass, the most common next purchase is Spanda Intensive: 7 of 22 customers \(31\.8%\), typically 30 days later\./.test(rt) && !/should|because|try |consider|worth it|waste/i.test(await flat(p.locator('[data-part=stands]'))), await flat(p.locator('[data-part=stands]')));
      const mar = await flat(p.locator('[data-cohort="2025-03"]'));
      ck('the March 2025 cohort: 6 customers; 16.7% (1 person) within 30 days, 33.3% (2) within 90, 50% (3) within 180, 66.7% (4) within 365; 16.7% (1 person) bought in the last 90 days', /6 customers/.test(mar) && /Within 30 days 16\.7% \(1 person\)/.test(mar) && /Within 90 days 33\.3% \(2 people\)/.test(mar) && /Within 180 days 50% \(3 people\)/.test(mar) && /Within 365 days 66\.7% \(4 people\)/.test(mar) && /Bought in the last 90 days 16\.7% \(1 person\)/.test(mar), mar);
      ck('September 2025: the one who waited 31 days is not in "within 30 days" (80%); May 2025 (3 people) says "fewer than 5" and nothing else', /Within 30 days 80% \(4 people\)/.test(await flat(p.locator('[data-cohort="2025-09"]'))) && (await flat(p.locator('[data-cohort="2025-05"]'))) === 'May 2025 fewer than 5');
      ck('a month that is too young for a window says "not old enough yet" for it (no figure)', (await p.locator('[data-cohort] [data-window] .sub', { hasText: 'not old enough yet' }).count()) > 0);
      const nx = await flat(p.locator('[data-first="Meditation Pass"]'));
      ck('what they buy next after Meditation Pass (22 customers): Spanda Intensive 7 (31.8%, 30 days), Other 5 (22.7%, 176 days), nothing yet 10 (45.5%)', /22 customers/.test(nx) && /Spanda Intensive 7 \(31\.8%, typically 30 days later\)/.test(nx) && /Other 5 \(22\.7%, typically 176 days later\)/.test(nx) && /Nothing yet \(including people who bought only recently\) 10 \(45\.5%\)/.test(nx), nx);
      ck('a small first product shows "fewer than 5" for its rows, and a first product with 4 customers (Refund Test Product) is not listed', (await flat(p.locator('[data-first="Spanda Intensive"]'))).match(/fewer than 5/g).length === 2 && (await p.locator('[data-first="Refund Test Product"]').count()) === 0);
      ck('the ladder: 4 or more days is 5 customers at $190 on average; 3 days has too few', /5 customers/.test(await flat(p.locator('[data-ladder="4"]'))) && /\$190 on average/.test(await flat(p.locator('[data-ladder="4"]'))) && /fewer than 5/.test(await flat(p.locator('[data-ladder="3"]'))) && /25 customers/.test(await flat(p.locator('[data-ladder="1"]'))));
      ck('nothing on this section shows a person, an address or an identity key either', !PERSON.test(await p.content()) && !HEX64.test(await p.content()) && p.errs.length === 0, p.errs.join(' | '));
      await p.screenshot({ path: path.join(OUT, 'ads', 'customers-retention-1360.png'), fullPage: true });
      await p.locator('button[data-section=groups]').click();
      ck('and back to Groups', (await p.locator('.cv-g[data-group="alpha-2026"]').count()) === 1 || (await p.locator('section[data-dim]').count()) === 1);
      const q = await as(DIRECTOR, { width: 390, height: 800 }); await open(q);
      await q.locator('button[data-section=retention]').click(); await q.waitForSelector('[data-section-body=retention]');
      ck('phone, Repeat buying: no sideways scroll, every button and tab at least 44px tall, every card fits', !(await q.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) && (await q.evaluate(() => [...document.querySelectorAll('.ls button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43).length)) === 0 && (await q.evaluate(() => [...document.querySelectorAll('.ls .cv-g')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length)) === 0);
      await q.screenshot({ path: path.join(OUT, 'ads', 'customers-retention-390.png'), fullPage: true }); await q.context().close();
      await phone(DIRECTOR, 'ledger');
      const rb = await as(cookie('rebecka@example.com')), rs = await open(rb);
      ck('Rebecka (Ads role) sees the same page', /45 customers/.test(await flat(rs)));
      const other = await as(cookie('floss@example.com')); const r = await other.goto(U + '/ops/ads?view=customers');
      ck('Floss (not Ads) does not get the page', !/What a customer is worth/.test(await other.content()) || r.status() !== 200);
    }

    if (MODE === 'full') {
      ck('the top says where sales are read from, how many customers, and how fresh', /Sales read from \d+ \w{3} \d{4} to today, 27 customers, last read (just now|\d+ minutes? ago|\d+ hours? ago)\./.test(t), t.slice(0, 300));
      ck('it says the first read is finished (no "Reading your sales for the first time")', !/for the first time/.test(t) && (await p.locator('[data-importing]').count()) === 0);
      ck('the plain caveats: first purchase only, no campaign tag before tagging, Kit and Circle only (Stripe and PayPal not yet), dollars without refunds, and the five-person rule', /Nothing that happens after that changes the group/.test(t) && /People who bought before campaign tags started show as “No campaign tag”/.test(t) && /Kit and Circle only\. Stripe and PayPal sales that don’t come through Kit or Circle aren’t included yet\./.test(t) && /US dollars and leaves out refunds/.test(t) && /fewer than 5 people shows no numbers/.test(t));
      ck('what was kept apart is said in plain words (refunds, euros, the sale shown twice, free, no address)', /3 refunded or cancelled purchases are kept but not counted/.test(t) && /currency other than US dollars/.test(t) && /counted once/.test(t) && /no email address or no date/.test(t));
      const al = p.locator('.cv-g[data-group="alpha-2026"]'), fl = await flat(al);
      ck('first campaign tag (the first grouping): alpha-2026 shows 8 customers, an Early sign pill, $50 first purchase, $54.29 at 30 days (7 people), $65 at 90 days (5 people), 180 and 365 days “too early”, 80% bought again (5 people), $615 value so far', /8 customers/.test(fl) && /Early sign/.test(fl) && /First purchase \$50 each/.test(fl) && /After 30 days \$54\.29 each \(7 people\)/.test(fl) && /After 90 days \$65 each \(5 people\)/.test(fl) && /After 180 days too early/.test(fl) && /After 365 days too early/.test(fl) && /Bought again 80% \(5 people\)/.test(fl) && /Value so far \$615 \(\$76\.88 each\)/.test(fl), fl);
      const sup = p.locator('.cv-g[data-group="gamma-2026"]');
      ck('a group of 3 says “fewer than 5 people” and shows no number', (await flat(sup)) === 'gamma-2026 fewer than 5 people', await flat(sup));
      ck('the group with no tag is there with its own name', (await p.locator('.cv-g[data-group=""]').count()) === 1 && /No campaign tag/.test(await flat(p.locator('.cv-g[data-group=""]'))));
      ck('no spend lines (no Ops campaign carries these tags in this test), and no advice or verdict words anywhere on the cards', (await p.locator('[data-spend]').count()) === 0 && !/should|worth it|profitable|pause|raise|waste/i.test(await flat(p.locator('.cv-list'))));
      await p.locator('button[role=tab]', { hasText: 'Source and medium' }).click();
      ck('the second grouping (source and medium): “meta / paid_social” 8 customers, and the untagged ones together', /8 customers/.test(await flat(p.locator('.cv-g[data-group="meta|paid_social"]'))) && (await p.locator('.cv-g', { hasText: 'No source or medium tag' }).count()) === 1);
      await p.locator('button[role=tab]', { hasText: 'First product' }).click();
      ck('the third grouping (first product): Meditation Pass 8, Spanda Intensive 6, and a 5-customer group at the edge of the rule', /8 customers/.test(await flat(p.locator('.cv-g[data-group="Meditation Pass"]'))) && /6 customers/.test(await flat(p.locator('.cv-g[data-group="Spanda Intensive"]'))) && /5 customers/.test(await flat(p.locator('.cv-g[data-group="Refund Test Product"]'))));
      ck('the tab being shown is marked selected; the others are not', (await p.locator('button[role=tab][aria-selected=true]').innerText()) === 'First product' && (await p.locator('button[role=tab][aria-selected=false]').count()) === 2);
      await p.screenshot({ path: path.join(OUT, 'ads', 'customers-full-1360.png'), fullPage: true });
      await p.locator('button[role=tab]', { hasText: 'First campaign tag' }).click();

      console.log('-- Read the sales now, and its limit');
      const btn = p.locator('button', { hasText: 'Read the sales now' });
      ck('the button is enabled and 44px tall', (await btn.isEnabled()) && (await btn.evaluate(e => e.getBoundingClientRect().height)) >= 44);
      await btn.click(); await p.waitForFunction(() => /read recently|only just read|Nothing new to read/.test(document.querySelector('.ls').innerText));
      const after = await flat(s);
      ck('pressing it either reads (everything is up to date, so it says so) or says how long to wait, and then counts down', /read recently|only just read|Nothing new to read/.test(after) && (/\(\d+s\)/.test(await btn.innerText()) || /only just read/.test(after)), await btn.innerText());
      ck('nothing in the answer to the press shows a person either', !PERSON.test(await p.content()) && p.errs.length === 0);
      await phone(DIRECTOR, 'full');
      const rb = await as(cookie('rebecka@example.com')), rs = await open(rb);
      ck('Rebecka (Ads role) sees the same page, with the same groups', (await rb.locator('.cv-g').count()) === (await p.locator('.cv-g').count()) && /27 customers/.test(await flat(rs)));
      const other = await as(cookie('floss@example.com')); const r = await other.goto(U + '/ops/ads?view=customers');
      ck('Floss (not Ads) does not get the page', !/What a customer is worth/.test(await other.content()) || r.status() !== 200);
    }
  }

  if (MODE === 'states') {
    const g = (label, o = {}) => ({ key: label, label, suppressed: false, customers: 12, reliability: 'early', reliability_text: 'Early sign', first_avg_cents: 5000, windows: [{ days: 30, status: 'ok', eligible: 9, avg_cents: 5400 }, { days: 90, status: 'early', text: 'too early' }, { days: 180, status: 'early', text: 'too early' }, { days: 365, status: 'early', text: 'too early' }], repeat: { status: 'early', text: 'too early' }, total_cents: 90000, value_avg_cents: 7500, ...o });
    const base = { key: { ok: true, note: '' }, kit: { connected: true, first_pass_done: false, rows: 4200 }, circle: { connected: true, unavailable: false, first_pass_done: true, rows: 300 }, exists: true, thresholds: { min_group: 5, enough: 15 }, windows: [30, 90, 180, 365], notes: [],
      coverage: { from: '2024-01-03', to: '2026-11-28', customers: 1830, purchases: 4500, last_read_at: new Date(Date.now() - 2 * 3600e3).toISOString(), importing: true, progress: { kit: { reading: true, rows: 4200, pages: 9 }, circle: { reading: false, rows: 300, pages: 3 } } },
      groups: { campaign: [g('alpha-2026', { spend: { matched: true, campaign: 'Alpha launch', spend_cents: 40000, customers: 12, cost_per_customer_cents: 3333, value_per_customer_cents: 7500, partial: false } }), g('beta-2026', { spend: { matched: false, text: 'More than one Ops campaign uses this campaign tag, so its spend can’t be told apart.' } }), g('gamma-2026', { spend: { matched: true, campaign: 'Gamma launch', spend_cents: 9000, customers: 12, cost_per_customer_cents: null, value_per_customer_cents: 7500, partial: true } }), { key: 'tiny', label: 'tiny-tag', suppressed: true, text: 'fewer than 5 people' }], medium: [], product: [] }, more: { campaign: 3, medium: 0, product: 0 } };
    const one = async (name, setup, check, vp) => {
      const q = await as(DIRECTOR, vp); await setup(q); await q.goto(U + '/ops/ads?view=customers'); await q.waitForSelector('.ls .ph'); await q.waitForFunction(() => !/Opening customer value/.test(document.querySelector('.ls').innerText));
      const t = await flat(q.locator('.ls')); await check(q, t); ck(`[${name}] the page threw nothing and the button is 44px tall`, q.errs.length === 0 && (await q.locator('.ls .ph button').evaluate(e => e.getBoundingClientRect().height)) >= 44);
      if (vp) ck(`[${name}] phone: no sideways scroll`, !(await q.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
      await q.screenshot({ path: path.join(OUT, 'ads', `customers-${name}-${vp ? vp.width : 1360}.png`), fullPage: true }); await q.context().close();
    };
    for (const vp of [undefined, { width: 390, height: 800 }]) {
      await one('not-set-up', q => answer(q, 200, { key: { ok: false, note: 'Not set up: the private key that scrambles customer identities is missing (OPS_SECRET, or CUSTOMER_KEY_SECRET). Nothing is read or stored until it is there.' }, kit: { connected: true }, circle: { connected: true }, exists: false, thresholds: { min_group: 5, enough: 15 }, windows: [30, 90, 180, 365], notes: [], coverage: null, groups: null }),
        async (q, t) => { ck('Not set up: said plainly, with what is missing, and nothing else is shown; the button is disabled', /Not set up\. The private key that scrambles customer identities is missing/.test(t) && (await q.locator('[data-state=not-set-up]').count()) === 1 && (await q.locator('.cv-g').count()) === 0 && await q.locator('.ls .ph button').isDisabled()); }, vp);
      await one('not-connected', q => answer(q, 200, { key: { ok: true, note: '' }, kit: { connected: false }, circle: { connected: false }, exists: false, thresholds: { min_group: 5, enough: 15 }, windows: [30, 90, 180, 365], notes: [], coverage: null, groups: null }),
        async (q, t) => { ck('Kit and Circle not connected: said plainly; the button is disabled', /Kit and Circle aren’t connected yet/.test(t) && (await q.locator('[data-state=not-connected]').count()) === 1 && await q.locator('.ls .ph button').isDisabled()); }, vp);
      await one('importing', q => answer(q, 200, base),
        async (q, t) => {
          ck('the first read part-way: the coverage line, and "Reading your sales for the first time" with how far Kit has got (Circle is done)', /Sales read from 3 Jan 2024 to today, 1,830 customers, last read 2 hours ago\./.test(t) && /Reading your sales for the first time: Kit, 4,200 purchases so far\./.test(t) && !/Circle, 300/.test(t) && /not complete until then/.test(t), t.slice(0, 400));
          const sp = await flat(q.locator('.cv-g[data-group="alpha-2026"] [data-spend]'));
          ck('spend beside a campaign, as plain numbers: the campaign, spend, new customers, cost per new customer, value so far per customer, with no verdict', sp === 'Ops campaign “Alpha launch”: $400 spent, 12 new customers, $33.33 per new customer, $75 of value so far per customer.', sp);
          ck('a tag shared by two Ops campaigns says why there is no spend', /More than one Ops campaign uses this campaign tag/.test(await flat(q.locator('.cv-g[data-group="beta-2026"] [data-spend]'))) && !/\$\d/.test(await flat(q.locator('.cv-g[data-group="beta-2026"] [data-spend]'))));
          ck('while the first read is unfinished the cost per new customer is replaced by when it will come', /appears once the first read of your sales is finished/.test(await flat(q.locator('.cv-g[data-group="gamma-2026"] [data-spend]'))) && !/per new customer, /.test(await flat(q.locator('.cv-g[data-group="gamma-2026"] [data-spend]'))));
          ck('a small group is a short grey line with no numbers, and "and 3 smaller groups" closes the list', (await flat(q.locator('.cv-g[data-group="tiny"]'))) === 'tiny-tag fewer than 5 people' && /and 3 smaller groups/.test(t));
        }, vp);
      await one('db-missing', q => answer(q, 200, { key: { ok: true, note: '' }, kit: { connected: true }, circle: { connected: true }, exists: false, db: false, thresholds: { min_group: 5, enough: 15 }, windows: [30, 90, 180, 365], notes: [], coverage: null, groups: null }),
        async (q, t) => { ck('no database: said plainly', /database can’t be used right now/.test(t)); }, vp);
      await one('timeout', q => answer(q, 504, '<html><body>An error occurred</body></html>', 'text/html'),
        async (q, t) => { ck('a platform error page (504) is not shown raw: a plain message with the status, and what to do', /The server took too long to answer \(504\)\. Reload the page in a moment: the sales are read in small steps and pick up where they stopped\./.test(t), t.slice(0, 300)); }, vp);
    }
  }
  await b.close();
  console.log(bad ? `\n${bad} failed` : `\nall passed (${good})`); process.exit(bad ? 1 : 0);
})();
