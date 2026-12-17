// The Scaffolding on the Master Schedule (17 Dec 2026, lib/ops/scaffoldcal.js): each Sunday's send and the Friday it must be
// finished by, as their own layer. Checks: the layer toggle is there and hides/shows the items; an item opens the issue's
// editor in a pop-up (formatted preview, Save to the mock sheet, unsaved-close asks), a Sunday not started yet offers
// Start this issue; phone width. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const open = async vp => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open({ width: 1360, height: 1000 });
  await p.goto(U + '/ops/schedule?cal=month'); await p.waitForSelector('.sc-month');
  const items = p.locator('.sc-month .ev.L-scaffolding');
  ck('the layer toggle is there', await p.locator('.sc-layer.L-scaffolding').count() === 1);
  ck('Scaffolding items show this month', await items.count() >= 4, String(await items.count()));
  ck('a "goes out" item', await p.locator('.sc-month .ev.L-scaffolding', { hasText: 'sends' }).count() > 0);
  ck('a Friday "due" item', await p.locator('.sc-month .ev.L-scaffolding', { hasText: 'due' }).count() > 0);
  let asked = 0, answer = false;
  p.on('dialog', d => { if (/without saving/.test(d.message())) { asked++; return answer ? d.accept() : d.dismiss(); } d.accept(); });
  const pop = p.locator('dialog.em-pop[open]');
  // the last Sunday shown is far enough ahead that it isn't started: it offers to start it
  await p.goto(U + '/ops/schedule?cal=month&d=' + new Date(Date.now() + 95 * 864e5).toISOString().slice(0, 10)); await p.waitForSelector('.sc-month');
  await p.locator('.sc-month .ev.L-scaffolding', { hasText: 'sends' }).last().click();
  await pop.waitFor({ timeout: 8000 });
  const start = pop.getByRole('button', { name: 'Start this issue' });
  await start.waitFor({ timeout: 15000 });
  ck('a Sunday not started offers Start this issue', await start.count() === 1);
  ck('the full page link goes to that issue', /\/ops\/scaffolding\?date=\d{4}-\d{2}-\d{2}$/.test(await pop.getByRole('link', { name: 'Open the full page' }).getAttribute('href') || ''));
  await start.click();
  const head = pop.locator('label:has-text("Headline") input'); await head.waitFor({ timeout: 20000 });
  ck('starting it opens the editor in place', true);
  ck('the formatted issue shows', (await pop.frameLocator('iframe[title="Newsletter preview"]').locator('body').innerText()).trim().length > 20);
  const words = 'Calendar pop-up reflection test';
  await head.fill(words);
  await pop.getByRole('button', { name: 'Close', exact: true }).click();
  ck('closing with changes asks first', asked === 1); ck('…and stays open when told no', await pop.count() === 1);
  await pop.getByRole('button', { name: 'Save', exact: true }).click(); await pop.getByText('Saved.', { exact: true }).waitFor({ timeout: 15000 });
  ck('the save reached the (mock) sheet', fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8').includes(words));
  answer = true; await pop.getByRole('button', { name: 'Close', exact: true }).click();
  ck('closing after saving doesn’t ask, and closes', asked === 1 && await pop.count() === 0);
  await p.goto(U + '/ops/schedule?cal=month'); await p.waitForSelector('.sc-month');
  await p.locator('.sc-layer.L-scaffolding').click();
  ck('hiding the layer hides the items', await items.count() === 0);
  await p.locator('.sc-layer.L-scaffolding').click();
  ck('no page errors', !p.errs.length, p.errs.join(' | '));
  const m = await open({ width: 390, height: 844 });
  await m.goto(U + '/ops/schedule?cal=week'); await m.waitForSelector('.sc');
  ck('phone: no sideways overflow on the page', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ck('phone: items show in the week', await m.locator('.ev.L-scaffolding').count() >= 1);
  await m.screenshot({ path: path.join(__dirname, 'out/calendar-scaffolding-phone.png') });
  await p.screenshot({ path: path.join(__dirname, 'out/calendar-scaffolding.png'), fullPage: true });
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
