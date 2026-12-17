// Master Schedule calendar: a program's Launch date (the day promotion begins, set in Program Design) shows on the calendar in the
// Launches & promotions layer, with a link back to the program. Read only. Fresh run.sh.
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
  await p.getByRole('link', { name: 'Start from Scratch' }).click();
  await p.fill('#pg-name', 'Lantern Evenings'); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', '2027-04-12'); await p.fill('#pg-count', '3');
  await p.fill('#pg-launch', '2027-02-01');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 3 sessions/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 });
  const prog = p.url().split('?')[0];
  let found = false;
  for (let i = 0; i < 8 && !found; i++) {
    await p.goto(`${BASE}/ops/schedule?cal=month&d=2027-02-01`, { waitUntil: 'networkidle' });
    found = (await p.locator('.sc .ev', { hasText: 'Launch: Lantern Evenings' }).count()) > 0;
    if (!found) await p.waitForTimeout(8000);
  }
  ok(found, 'the program’s launch date is on the calendar, as “Launch: Lantern Evenings”');
  const ev = p.locator('.sc .ev', { hasText: 'Launch: Lantern Evenings' }).first();
  ok(/L-launches/.test(await ev.getAttribute('class')), 'in the Launches & promotions layer');
  await p.screenshot({ path: __dirname + '/out/pd/calendar-launch-ours.png' });
  await p.locator('.sc-layer.L-launches').click();
  ok(await p.locator('.sc .ev', { hasText: 'Launch: Lantern Evenings' }).count() === 0, 'and turns off with that layer');
  await p.locator('.sc-layer.L-launches').click();
  // Every calendar item opens a pop-up (17 Dec 2026); the launch date's pop-up links to the program
  await p.locator('.sc .ev', { hasText: 'Launch: Lantern Evenings' }).first().click();
  const pop = p.locator('dialog[open]'); await pop.waitFor();
  const href = await pop.locator('a.chip.primary').getAttribute('href') || '';
  ok(href.includes(prog.split('/ops')[1] || 'x'), 'its pop-up links to the program', href + ' vs ' + prog);
  await p.keyboard.press('Escape');
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/schedule?cal=day&d=2027-02-01`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
