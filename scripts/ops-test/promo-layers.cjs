// Layered promotion: a program made of parts has its own Promotion tab and Launch date; each part keeps its own. Both show on the calendar, and the
// program's date shows on the front page. Saved in Ops only (nothing written to the sheet for the program's date). Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Design a new program' }).click();
  await p.fill('#pg-name', 'Pilgrim Evenings'); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', '2027-04-12'); await p.fill('#pg-count', '3'); await p.fill('#pg-launch', '2027-02-01');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 3 sessions/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 });
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'New program made of parts' }).click();
  await p.fill('[aria-label="Name of the program"]', 'Wisdom School 2027'); await p.getByRole('button', { name: 'Make it' }).click();
  await p.waitForURL(/\/ops\/programs\/wisdom-school-2027/, { timeout: 30000 }); await p.waitForLoadState('networkidle');
  const home = p.url().split('?')[0];
  await p.selectOption('[aria-label="Add a program as a part"]', { label: 'Pilgrim Evenings' }); await p.getByRole('button', { name: 'Add', exact: true }).click(); await p.waitForTimeout(1500);
  await p.goto(home + '?step=7', { waitUntil: 'networkidle' });
  ok(await p.locator('.pc-tabs a', { hasText: 'Promotion' }).count() === 1 && await p.locator('.pc-promo h2', { hasText: 'Promotion' }).count() === 1, 'a program made of parts has a Promotion tab');
  ok(/Pilgrim Evenings/.test(await p.locator('.pc-promo .pc-part').innerText()) && /Launch 1 Feb/.test(await p.locator('.pc-promo .pc-part').innerText()), 'it lists each part with that part’s own launch date', await p.locator('.pc-promo').innerText());
  await p.fill('#pc-launch', '2027-03-01'); await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.waitForTimeout(1500);
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.inputValue('#pc-launch') === '2027-03-01', 'the program’s own launch date is kept');
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(!log.some(l => /2027-03-01/.test(l)), 'it was not written to the sheet');
  let row = '', cal1 = false, cal2 = false;
  for (let i = 0; i < 8; i++) {
    await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
    row = (await p.locator('tr', { hasText: 'Wisdom School 2027' }).first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    if (/1 Mar/.test(row)) break; await p.waitForTimeout(6000);
  }
  ok(/1 Mar/.test(row), 'the front page shows the program’s launch date', row);
  for (let i = 0; i < 8 && !(cal1 && cal2); i++) {
    await p.goto(`${BASE}/ops/schedule?cal=month&d=2027-03-01`, { waitUntil: 'networkidle' });
    cal1 = (await p.locator('.sc .ev', { hasText: 'Launch: Wisdom School 2027' }).count()) > 0;
    await p.goto(`${BASE}/ops/schedule?cal=month&d=2027-02-01`, { waitUntil: 'networkidle' });
    cal2 = (await p.locator('.sc .ev', { hasText: 'Launch: Pilgrim Evenings' }).count()) > 0;
    if (!(cal1 && cal2)) await p.waitForTimeout(8000);
  }
  ok(cal1 && cal2, 'the calendar shows both launches: the program’s in March and the part’s in February', `${cal1} ${cal2}`);
  await p.goto(home + '?step=7', { waitUntil: 'networkidle' });
  await p.screenshot({ path: __dirname + '/out/pd/promo-layers-ours.png', fullPage: true });
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(home + '?step=7', { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
