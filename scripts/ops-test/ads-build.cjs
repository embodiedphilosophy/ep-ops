// Ads › Build in a browser (run by ads-account.sh, phase b, after ads-newset.cjs: Meta key set, the mock's 'account' world, live changes off).
// The tab is called Build; three ways in; New campaign asks (Cancel makes nothing) then records only; New ad set picks a campaign and opens the ad set form; New ad: an upload shows the
// four cuts, the word counts, refuses a link without https, asks then records only; the launch drafts are still below; Rebecka can, Floss can't (API too); 390px; nothing written to Meta.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out'), META = 'http://localhost:4556';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const writes = async () => (await (await fetch(`${META}/__log`)).json()).requests.filter(r => r.write).length;

(async () => {
  fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });
  const sharp = require('sharp');
  const picPath = path.join(OUT, 'ads', 'build-test-picture.jpg');
  fs.writeFileSync(picPath, await sharp({ create: { width: 1600, height: 1000, channels: 3, background: { r: 140, g: 80, b: 50 } } }).jpeg().toBuffer());
  const w0 = await writes();
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.answer = true; p.dialogs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.dialogs.push(d.message()); p.answer ? d.accept() : d.dismiss(); }); return p; };
  const ready = async pg => { await pg.goto(U + '/ops/ads?view=campaigns'); await pg.waitForSelector('section[aria-label="Make something new"] .build-doors'); };
  const sec = pg => pg.locator('section[aria-label="Make something new"]');
  const status = pg => sec(pg).locator('p.hint[role=status]');

  console.log('-- director, 1360px');
  const p = await as(DIRECTOR); await ready(p);
  ck('the tab is called Build, and it is current', (await p.locator('a[aria-current=page][href*="view=campaigns"]').innerText().catch(() => '')) === 'Build');
  ck('three ways in: New campaign, New ad set, New ad', (await sec(p).locator('.build-door b').allInnerTexts()).join('|') === 'New campaign|New ad set|New ad');
  await p.waitForTimeout(1500); ck('it says once, above, that nothing is sent to Meta', (await p.locator('.ads-mode').count()) === 1 && /nothing is sent to Meta/.test(await p.locator('.ads-mode').innerText()));
  ck('the launch drafts are still listed below', (await p.locator('section[aria-label="Campaigns"] h2').innerText()) === 'Built from launches');

  await sec(p).getByRole('button', { name: /^New campaign/ }).click();
  const fc = p.locator('form[aria-label="New campaign"]');
  await fc.getByLabel('Name').fill('Kali: winter enrollment');
  await fc.getByLabel(/One budget the campaign shares/).check();
  ck('a shared budget asks for the dollars, up to $300', /up to \$300/.test(await fc.innerText()));
  await fc.getByLabel(/Daily budget/).fill('50');
  await fc.getByLabel(/Ends on/).fill('2027-01-26');
  p.answer = false;
  await fc.getByRole('button', { name: 'Review and make' }).click(); await p.waitForTimeout(400);
  ck('it asks first, naming the campaign, the shared $50 and the end date; says recorded only', /“Kali: winter enrollment”, for sales/.test(p.dialogs.at(-1) || '') && /\$50 a day/.test(p.dialogs.at(-1)) && /2027-01-26/.test(p.dialogs.at(-1)) && /only be recorded/.test(p.dialogs.at(-1)), p.dialogs.at(-1));
  ck('Cancel makes nothing', (await fc.count()) === 1 && (await writes()) === w0);
  p.answer = true;
  await fc.getByRole('button', { name: 'Review and make' }).click();
  await status(p).waitFor();
  ck('then: recorded only, and the form closes', /Recorded only/.test(await status(p).innerText()) && (await fc.count()) === 0, await status(p).innerText());

  await sec(p).getByRole('button', { name: /^New ad set/ }).click();
  await sec(p).getByLabel('Campaign').selectOption('W_SETS');
  await p.waitForSelector('section[aria-label="Make something new"] form.live-new h3');
  ck('New ad set: pick a campaign, and the ad set form opens for it', /Add an ad set to “Quiet evergreen/.test(await sec(p).locator('form.live-new h3').innerText()));
  ck('it offers “None yet” beside copying', (await sec(p).locator('form.live-new select option').allInnerTexts()).some(t => /None yet/.test(t)));
  await sec(p).locator('form.live-new').getByRole('button', { name: 'Cancel' }).click();

  await sec(p).getByRole('button', { name: /^New ad$|^New ad A picture/ }).click();
  await sec(p).getByLabel('Campaign').selectOption('W_SETS');
  const fa = p.locator('form[aria-label^="New ad in"]'); await fa.waitFor();
  await fa.getByLabel(/Ad set of Quiet evergreen \(budget on its ad sets\) 1/).check();
  await fa.locator('input[type=file]').setInputFiles(picPath);
  await p.waitForSelector('form[aria-label^="New ad in"] .build-crops figure');
  ck('an upload shows the four cuts', (await fa.locator('.build-crops figure').count()) === 4 && /1600 × 1000/.test(await fa.innerText()));
  await fa.getByLabel(/^Headline/).fill('Meet the Goddess, ten evenings with Kali this winter');
  ck('the headline count turns red past 40', (await fa.locator('.count.over').count()) === 1);
  await fa.getByLabel(/^Main text/).fill('Ten evenings with Kali.');
  await fa.getByLabel(/^Link/).fill('http://embodiedphilosophy.com/lp/kali');
  await fa.getByRole('button', { name: 'Review and add' }).click(); await p.waitForTimeout(300);
  ck('a link without https is refused before asking', /starting https/.test(await fa.innerText()));
  await fa.getByLabel(/^Link/).fill('https://embodiedphilosophy.com/lp/kali');
  await fa.getByLabel('Button').selectOption('SIGN_UP');
  const before = p.dialogs.length;
  await fa.getByRole('button', { name: 'Review and add' }).click();
  await status(p).waitFor();
  ck('it asks, naming the ad set, headline, link and button', p.dialogs.length === before + 1 && /Into: “Ad set of Quiet evergreen/.test(p.dialogs.at(-1)) && /Button: Sign up/.test(p.dialogs.at(-1)) && /tracking tags/.test(p.dialogs.at(-1)), p.dialogs.at(-1));
  const t = await status(p).innerText();
  ck('then: recorded only, with the note that Meta may cut the headline', /Recorded only/.test(t) && /cut it after about 40/.test(t), t);
  await p.screenshot({ path: path.join(OUT, 'ads', 'build-1360.png'), fullPage: false });
  ck('no page errors', p.errs.length === 0, p.errs.join(' | '));

  console.log('-- other people');
  const rb = await as(cookie('rebecka@example.com')); await ready(rb);
  ck('Rebecka (Ads role) sees the three ways in', (await sec(rb).locator('.build-door').count()) === 3);
  const fl = cookie('floss@example.com');
  const g = await fetch(`${U}/api/ops/ads-build`, { headers: { Cookie: `ep_ops=${fl}` } });
  const po = await fetch(`${U}/api/ops/ads-build`, { method: 'POST', headers: { Cookie: `ep_ops=${fl}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'campaign', confirm: true, name: 'X', goal: 'sales', budget_on: 'adsets' }) });
  ck('Floss gets 403 from the read and from the press', g.status === 403 && po.status === 403);
  const nc = await fetch(`${U}/api/ops/ads-build`, { method: 'POST', headers: { Cookie: `ep_ops=${DIRECTOR}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'campaign', name: 'X', goal: 'sales', budget_on: 'adsets' }) });
  ck('a press without confirm is refused', nc.status === 400);

  console.log('-- phone, 390px');
  const ph = await as(DIRECTOR, { width: 390, height: 844 }); await ready(ph);
  await sec(ph).getByRole('button', { name: /^New ad$|^New ad A picture/ }).click();
  await sec(ph).getByLabel('Campaign').selectOption('W_SETS');
  const fp = ph.locator('form[aria-label^="New ad in"]'); await fp.waitFor();
  await fp.locator('input[type=file]').setInputFiles(picPath); await ph.waitForSelector('form[aria-label^="New ad in"] .build-crops figure');
  ck('no sideways scroll with the new ad form open', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const small = await ph.$$eval('.build-door, form.live-new button, form.live-new input:not([type=checkbox]):not([type=radio]):not([type=file]), form.live-new select, form.live-new textarea', els => els.filter(e => e.getBoundingClientRect().height < 44).map(e => e.outerHTML.slice(0, 80)));
  ck('the ways in, buttons and boxes are at least 44px tall', small.length === 0, small.join(' | '));
  await ph.screenshot({ path: path.join(OUT, 'ads', 'build-390.png'), fullPage: true });

  ck('nothing was written to Meta', (await writes()) === w0);
  await b.close();
  console.log(bad ? `${bad} failed` : 'ads build (browser): all checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
