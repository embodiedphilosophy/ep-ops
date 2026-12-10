// Ads › Live, "Add an ad set" in a browser (run by ads-account.sh, phase b, after ads-rules.cjs: Meta key set, the mock's 'account' world, live changes off).
// The button on a campaign made outside Ops; the form reads the campaign (its ad sets with their ads, the budget, the place); search Meta's interests and pick one; a saved audience;
// the budget's ceiling is refused with the reason; Review asks first (Cancel makes nothing) and then records only; Rebecka (Ads role) can, Floss can't (API too); 390px; nothing written to Meta.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out'), META = 'http://localhost:4556';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const writes = async () => (await (await fetch(`${META}/__log`)).json()).requests.filter(r => r.write).length;

(async () => {
  fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });
  const w0 = await writes();
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.answer = true; p.dialogs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.dialogs.push(d.message()); p.answer ? d.accept() : d.dismiss(); }); return p; };
  const ready = async pg => { await pg.goto(U + '/ops/ads'); await pg.waitForSelector('section[aria-label="Running now"] article.live-camp'); };
  const camp = pg => pg.locator('article.live-camp[data-id="W_SETS"]');
  const form = pg => pg.locator('form.live-new');

  console.log('-- director, 1360px');
  const p = await as(DIRECTOR); await ready(p);
  ck('a campaign made outside Ops has an “Add an ad set” button', (await camp(p).getByRole('button', { name: 'Add an ad set' }).count()) === 1);
  ck('an ended campaign has no “Add an ad set”', (await p.locator('article.live-camp[data-id="W_ENDED"]').getByRole('button', { name: 'Add an ad set' }).count()) === 0);
  await camp(p).getByRole('button', { name: 'Add an ad set' }).click(); await p.waitForSelector('form.live-new h3');
  let t = await form(p).innerText();
  ck('the form names the campaign', /Add an ad set to “Quiet evergreen/.test(t), t.slice(0, 200));
  ck('it copies the ads from one of its ad sets, with how many', (await form(p).locator('select option').allInnerTexts()).some(x => /\(2 ads\)/.test(x)));
  ck('the place comes from that ad set (US and UK, 28 to 60)', (await form(p).getByLabel('United States').isChecked()) && (await form(p).getByLabel('United Kingdom').isChecked()) && !(await form(p).getByLabel('Canada').isChecked()) && (await form(p).getByLabel('From age').inputValue()) === '28');
  ck('the budget starts at the middle running ad set’s ($5)', (await form(p).getByLabel(/Daily budget/).inputValue()) === '5');
  await form(p).getByRole('button', { name: 'Review and add' }).click();
  ck('nothing picked: it says to pick who, and asks nothing', /Pick who the ad set is for/.test(await form(p).innerText()) && p.dialogs.length === 0);

  await form(p).getByRole('radio', { name: 'Search interests' }).click();
  await form(p).getByLabel('Search Meta’s interests').fill('medit'); await form(p).getByRole('button', { name: 'Search' }).click();
  await p.waitForSelector('form.live-new .new-pick li');
  await form(p).locator('.new-pick li', { hasText: 'Meditation' }).first().locator('input').check();
  ck('a picked interest shows as a chip', (await form(p).getByRole('button', { name: 'Remove Meditation' }).count()) === 1);
  await form(p).getByLabel(/Daily budget/).fill('80');
  await form(p).getByRole('button', { name: 'Review and add' }).click(); await p.waitForTimeout(500);
  ck('over the ceiling: refused with the reason, nothing made', /above the \$60 a day ceiling/.test(await form(p).innerText()), (await form(p).innerText()).slice(-300));
  await form(p).getByLabel(/Daily budget/).fill('15');
  await form(p).getByLabel('Canada').check();
  p.answer = false; const d0 = p.dialogs.length;
  await form(p).getByRole('button', { name: 'Review and add' }).click(); await p.waitForTimeout(400);
  ck('Review asks first, saying who, where, the ads and the budget, and that it is recorded only', p.dialogs.length === d0 + 1 && /Interests · Meditation/.test(p.dialogs.at(-1)) && /United States, United Kingdom, Canada/.test(p.dialogs.at(-1)) && /2 copied from/.test(p.dialogs.at(-1)) && /\$15 a day/.test(p.dialogs.at(-1)) && /only be recorded/.test(p.dialogs.at(-1)), p.dialogs.at(-1));
  ck('Cancel makes nothing (the form stays)', (await form(p).count()) === 1 && (await writes()) === w0);
  p.answer = true;
  await form(p).getByRole('button', { name: 'Review and add' }).click();
  await p.waitForSelector('section[aria-label="Running now"] p.hint[role=status]');
  t = await p.locator('section[aria-label="Running now"] p.hint[role=status]').innerText();
  ck('then: recorded only, saying what would be made; the form closes', /Recorded only/.test(t) && /Interests · Meditation/.test(t) && (await form(p).count()) === 0, t);
  ck('it is in Recent changes as Recorded only', /Recorded only[\s\S]*Interests · Meditation/.test(await p.locator('section[aria-label="Recent changes"]').innerText()));
  await camp(p).getByRole('button', { name: 'Add an ad set' }).click(); await p.waitForSelector('form.live-new h3');
  await form(p).getByRole('radio', { name: 'Saved audiences' }).click();
  ck('saved audiences are listed with their size', /Past buyers[\s\S]*about 4 thousand people/.test(await form(p).innerText()));
  await form(p).getByRole('button', { name: 'Cancel' }).click();
  ck('Cancel closes the form', (await form(p).count()) === 0);
  await p.screenshot({ path: path.join(OUT, 'ads', 'newset-1360.png'), fullPage: false });
  ck('no page errors', p.errs.length === 0, p.errs.join(' | '));

  console.log('-- other people');
  const rb = await as(cookie('rebecka@example.com')); await ready(rb);
  await camp(rb).getByRole('button', { name: 'Add an ad set' }).click(); await rb.waitForSelector('form.live-new h3');
  ck('Rebecka (Ads role) can open the form', (await form(rb).count()) === 1);
  const fl = cookie('floss@example.com');
  const g = await fetch(`${U}/api/ops/ads-live?new_for=W_SETS`, { headers: { Cookie: `ep_ops=${fl}` } });
  const po = await fetch(`${U}/api/ops/ads-live`, { method: 'POST', headers: { Cookie: `ep_ops=${fl}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add_adset', confirm: true, campaign: 'W_SETS' }) });
  ck('Floss gets 403 from the form’s read and from the press', g.status === 403 && po.status === 403);
  const nc = await fetch(`${U}/api/ops/ads-live`, { method: 'POST', headers: { Cookie: `ep_ops=${DIRECTOR}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add_adset', campaign: 'W_SETS' }) });
  ck('a press without confirm is refused', nc.status === 400);

  console.log('-- phone, 390px');
  const ph = await as(DIRECTOR, { width: 390, height: 844 }); await ready(ph);
  await camp(ph).getByRole('button', { name: 'Add an ad set' }).click(); await ph.waitForSelector('form.live-new h3');
  ck('no sideways scroll with the form open', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const small = await ph.$$eval('form.live-new button, form.live-new input:not([type=checkbox]):not([type=radio]), form.live-new select, form.live-new .new-countries label', els => els.filter(e => e.getBoundingClientRect().height < 32 || (e.tagName !== 'BUTTON' || !e.closest('.new-chips')) && e.getBoundingClientRect().height < 44).map(e => e.outerHTML.slice(0, 80)));
  ck('buttons, boxes and choices are at least 44px tall', small.length === 0, small.join(' | '));
  await ph.screenshot({ path: path.join(OUT, 'ads', 'newset-390.png'), fullPage: true });

  ck('nothing was written to Meta', (await writes()) === w0);
  await b.close();
  console.log(bad ? `${bad} failed` : 'ads add an ad set (browser): all checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
