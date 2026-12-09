// Ads › Autonomy › "Campaigns under Ops' rules" and "Make and Ops side by side" in a browser (run by ads-adopt.sh after ads-adopt-api.mjs a, on the same app and the same state: eight campaigns made in Meta,
// four of them On, one Recommend only, the rest not adopted; jobs live, Meta switch on at the mock). A card per campaign with Not adopted | Recommend only | On, what Ops would do today in words, the tag field, the rule numbers,
// the confirm for On and for "adopt all"; the chip on Ads › Campaigns; the Ads role reads but cannot change; 1360px and 390px (no sideways scroll, 44px taps). Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const api = async (u = '/api/ops/ads-adoption', c = DIRECTOR) => (await (await fetch(U + u, { headers: { Cookie: `ep_ops=${c}` } })).json());
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.dialogs = []; p.on('pageerror', e => p.errs.push(String(e))); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); p.on('dialog', d => { p.dialogs.push(d.message()); d.accept(); }); return p; };
  const p = await as(DIRECTOR), main = pg => pg.locator('main').first().innerText();
  const card = (pg, id) => pg.locator(`li.ads-adopt-card[data-id="${id}"]`);
  const SEC = 'section[aria-label="Campaigns under Ops’ rules"]';
  console.log('-- the section (director, 1360px)');
  await p.goto(U + '/ops/ads?view=autonomy'); await p.waitForSelector(`${SEC} li.ads-adopt-card`);
  ck('the section is there with its heading and the three modes explained', /Campaigns under Ops’ rules/.test(await p.locator(SEC).innerText()) && /Recommend only/.test(await p.locator(SEC).first().innerText()) && await p.locator('#campaigns-under-ops').count() === 1);
  ck('every campaign in the account has a card (8)', (await p.locator(`${SEC} li.ads-adopt-card`).count()) === 8);
  ck('the summary counts: 4 On, 1 Recommend only, 3 not adopted', /8 campaigns in your account: 4 On, 1 Recommend only, 3 not adopted/.test(await p.locator(SEC).innerText()));
  ck('the steps say where they act, in words', /acts on: campaigns built in Ops, and adopted campaigns that are on/i.test(await p.locator(SEC).innerText()));
  const sales = card(p, 'OC_SALES');
  ck('a card shows its goal, 7-day spend, Meta’s return, and the real-sales sentence', /Sales \(judged on return\)/.test(await sales.innerText()) && /Last 7 days: \$\d/.test(await sales.innerText()) && /real sales say/.test(await sales.innerText()), await sales.innerText());
  ck('what Ops would do today is in words (“Would turn off …” / “Nothing to do”)', /Today: (Would turn off|Would raise|Nothing to do|.+ is paused)/.test(await card(p, 'OC_LEADS').innerText()) && /Today: .*(Meta’s number|Would turn off|Nothing to do)/.test(await card(p, 'OC_UNTAGGED').innerText()));
  ck('the untagged one says “Meta’s number only” and explains what that means for raises', /Meta’s number only/.test(await card(p, 'OC_UNTAGGED').innerText()) && /budgets are never raised/.test(await card(p, 'OC_UNTAGGED').innerText()));
  ck('the traffic and awareness campaigns say they can’t be adopted, and have no mode buttons', /Can’t be adopted/.test(await card(p, 'OC_TRAFFIC').innerText()) && await card(p, 'OC_TRAFFIC').locator('.ads-seg').count() === 0 && await card(p, 'OC_AWARE').locator('.ads-seg').count() === 0);
  ck('each adopted card has the three modes with the right one pressed', await sales.locator('button[aria-pressed=true]').innerText() === 'On' && await card(p, 'OC_UNTAGGED').locator('button[aria-pressed=true]').innerText() === 'Recommend only' && await card(p, 'OC_PAUSED').locator('button[aria-pressed=true]').innerText() === 'Not adopted');
  ck('opening the page posted nothing', p.posts.length === 0);
  await p.locator(`${SEC} .ads-seg[aria-label="Show"] button`, { hasText: 'Not adopted' }).click();
  ck('the filter “Not adopted” shows the three that are not adopted', (await p.locator(`${SEC} li.ads-adopt-card`).count()) === 3);
  await p.locator(`${SEC} .ads-seg[aria-label="Show"] button`, { hasText: 'All' }).click();

  console.log('-- changing a mode');
  await card(p, 'OC_PAUSED').getByRole('button', { name: 'Recommend only' }).click(); await p.waitForFunction(() => document.querySelector('li[data-id="OC_PAUSED"]')?.getAttribute('data-mode') === 'recommend');
  ck('adopting the paused campaign starts at Recommend only, with who and when', (await api()).rows.find(r => r.id === 'OC_PAUSED').mode === 'recommend' && /set by .+, /.test(await card(p, 'OC_PAUSED').innerText()) && p.dialogs.length === 0);
  await card(p, 'OC_UNTAGGED').getByRole('button', { name: 'On', exact: true }).click(); await p.waitForFunction(() => document.querySelector('li[data-id="OC_UNTAGGED"]')?.getAttribute('data-mode') === 'on');
  ck('On asks first, and says what it will do and that the locks must be open', p.dialogs.length === 1 && /Turn “Untagged sales campaign” On\?/.test(p.dialogs[0]) && /all three locks above are open/.test(p.dialogs[0]) && /Reverse button/.test(p.dialogs[0]));
  await card(p, 'OC_UNTAGGED').getByRole('button', { name: 'Recommend only' }).click(); await p.waitForFunction(() => document.querySelector('li[data-id="OC_UNTAGGED"]')?.getAttribute('data-mode') === 'recommend');
  await card(p, 'OC_PAUSED').getByRole('button', { name: 'Not adopted' }).click(); await p.waitForFunction(() => document.querySelector('li[data-id="OC_PAUSED"]')?.getAttribute('data-mode') === 'none');
  ck('stopping asks first and says nothing in Meta is changed; its history is kept', /Nothing in Meta is changed/.test(p.dialogs.at(-1)) && (await api()).rows.find(r => r.id === 'OC_PAUSED').history.length >= 2);

  console.log('-- the tag and the rule numbers');
  const tag = card(p, 'OC_UNTAGGED').locator('input[aria-label^="Campaign tag"]');
  await tag.fill('untagged-sale'); await card(p, 'OC_UNTAGGED').getByRole('button', { name: 'Save tag' }).click(); await p.waitForSelector('text=Campaign tag saved.');
  ck('the tag is saved (lower case) and the card now says real sales with this tag adjust its return', (await api()).rows.find(r => r.id === 'OC_UNTAGGED').tag === 'untagged-sale' && /Real sales with this tag adjust its return/.test(await card(p, 'OC_UNTAGGED').innerText()));
  await tag.fill('Not a tag!'); await card(p, 'OC_UNTAGGED').getByRole('button', { name: 'Save tag' }).click(); await p.waitForSelector('text=letters, numbers');
  ck('a bad tag is refused in plain words and nothing changes', (await api()).rows.find(r => r.id === 'OC_UNTAGGED').tag === 'untagged-sale');
  const leadRow = (await api()).rows.find(r => r.goal === 'Lead' && r.mode !== 'none');
  if (leadRow) ck('an adopted lead campaign has the tag box too (real quiz leads are matched by it)', await card(p, leadRow.id).locator('input[aria-label^="Campaign tag"]').count() === 1 && /Finished quizzes with this tag|Meta’s number only/.test(await card(p, leadRow.id).innerText()));
  else ck('the mock has an adopted lead campaign to check the tag box on', false);
  await card(p, 'OC_UNTAGGED').locator('summary', { hasText: 'Rule numbers' }).click();
  const pct = card(p, 'OC_UNTAGGED').locator('input[aria-label^="Raise by (%)"]');
  await pct.fill('25'); await card(p, 'OC_UNTAGGED').getByRole('button', { name: 'Save rule numbers' }).click(); await p.waitForSelector('text=Rule numbers saved.');
  ck('a changed rule number is saved, and in the history', (await api()).rows.find(r => r.id === 'OC_UNTAGGED').rule.raise_pct === 25 && (await api()).rows.find(r => r.id === 'OC_UNTAGGED').history.some(h => /Raise step/.test(h.what)));
  ck('no ceiling is offered anywhere (there isn’t one)', !/ceiling/i.test((await p.locator(`${SEC} li.ads-adopt-card`).first().innerText()).replace(/There is no spending ceiling\./, '')));

  console.log('-- Make and Ops side by side');
  await p.waitForSelector('section[aria-label="Make and Ops side by side"] .ads-kpis');
  const mk = await p.locator('section[aria-label="Make and Ops side by side"]').innerText();
  ck('Make’s mode and the next step are said in words; counts and the agreement rate are shown', /Make’s mode:/.test(mk) && /Agreement, last 14 days/.test(mk) && /Ops only/.test(mk) && /Make only/.test(mk) && /Different action/.test(mk));
  ck('it does not say which is right', !/\b(is right|is wrong|better than|worse than)\b/i.test(mk));
  await p.screenshot({ path: path.join(OUT, 'ads/adopt-1360.png'), fullPage: true });

  console.log('-- Ads › Campaigns carries the chip');
  const c1 = await as(DIRECTOR); await c1.goto(U + '/ops/ads?view=campaigns'); await c1.waitForSelector('.acct-table');
  const chips = await c1.locator('a.acct-rules').allInnerTexts();
  ck('every campaign made in Meta has its chip: Under Ops’ rules: On / Recommend only / Not adopted', chips.length === 8 && chips.filter(t => /: On$/.test(t)).length === 4 && chips.filter(t => /Recommend only$/.test(t)).length === 1 && chips.filter(t => /Not adopted$/.test(t)).length === 3, chips.join(' | '));
  ck('the chip links to the section on the Autonomy page', (await c1.locator('a.acct-rules').first().getAttribute('href')) === '/ops/ads?view=autonomy#campaigns-under-ops');

  console.log('-- adopt all');
  const bulk = await as(DIRECTOR); await bulk.goto(U + '/ops/ads?view=autonomy'); await bulk.waitForSelector(`${SEC} li.ads-adopt-card`);
  ck('with every running campaign already adopted there is no “adopt all” button', await bulk.getByRole('button', { name: /^Adopt all/ }).count() === 0);

  console.log('-- the Ads role reads, and cannot change');
  const rb = await as(cookie('rebecka@example.com'));
  await rb.goto(U + '/ops/ads?view=autonomy'); await rb.waitForSelector(`${SEC} li.ads-adopt-card`);
  ck('the same cards, with no mode buttons, no tag or rule inputs enabled, no Save, no adopt all', await rb.locator(`${SEC} .ads-adopt-card .ads-seg`).count() === 0 && await rb.getByRole('button', { name: /Save tag|Save rule numbers|^Adopt all/ }).count() === 0 && await rb.locator(`${SEC} .ads-adopt-card input:not([disabled])`).count() === 0);
  ck('it says only directors can change this, and shows each mode', /Only directors can change this/.test(await card(rb, 'OC_SALES').innerText()) && /On\./.test(await card(rb, 'OC_SALES').innerText()));
  const fl = await as(cookie('floss@example.com')); await fl.goto(U + '/ops/ads?view=autonomy', { waitUntil: 'domcontentloaded' });
  ck('Floss has no such page', !/Campaigns under Ops’ rules/.test(await fl.content()));

  console.log('-- phone width (390px)');
  const ph = await as(DIRECTOR, { width: 390, height: 800 });
  await ph.goto(U + '/ops/ads?view=autonomy'); await ph.waitForSelector(`${SEC} li.ads-adopt-card`);
  ck('the page does not scroll sideways', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ck('nothing in the new sections is wider than the screen', await ph.evaluate(() => [...document.querySelectorAll('.ads-adopt *, .ads-make *')].filter(e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > innerWidth + 1).length === 0));
  const small = await ph.evaluate(() => [...document.querySelectorAll('.ads-adopt button, .ads-adopt input, .ads-adopt summary')].filter(e => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 43).map(e => `${e.tagName}:${(e.textContent || e.getAttribute('aria-label') || '').slice(0, 30)}:${Math.round(e.getBoundingClientRect().height)}`));
  ck('tap targets are at least 44px (mode buttons, filters, tag box, Save)', small.length === 0, small.slice(0, 5).join(' | '));
  ck('a card’s three mode buttons are all on screen', await ph.evaluate(() => [...document.querySelectorAll('li[data-id="OC_SALES"] .ads-seg button')].every(e => e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth + 1)));
  await ph.screenshot({ path: path.join(OUT, 'ads/adopt-390.png'), fullPage: true });
  ck('no page errors', [p, c1, bulk, rb, fl, ph].every(x => x.errs.length === 0), [p, c1, bulk, rb, fl, ph].map(x => x.errs.join()).join());
  await b.close();
  console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', String(e).slice(0, 400)); process.exit(1); });
