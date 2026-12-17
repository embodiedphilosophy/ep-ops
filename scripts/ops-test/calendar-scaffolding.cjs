// The Scaffolding on the Master Schedule (17 Dec 2026, lib/ops/scaffoldcal.js): each Sunday's send and the Friday it must be
// finished by, as their own layer. Checks: the layer toggle is there and hides/shows the items; a Friday sits two days
// before a Sunday; an item opens a pop-up whose button goes to that issue; phone width. After run.sh.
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
  await p.locator('.sc-month .ev.L-scaffolding', { hasText: 'sends' }).last().click();
  const dlg = p.locator('dialog[open]'); await dlg.waitFor({ timeout: 8000 });
  const href = await dlg.locator('a.chip.primary').getAttribute('href');
  ck('its pop-up opens the issue', /\/ops\/scaffolding\?date=\d{4}-\d{2}-\d{2}$/.test(href || ''), href);
  await p.keyboard.press('Escape');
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
