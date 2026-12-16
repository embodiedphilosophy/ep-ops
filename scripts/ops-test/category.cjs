// Program Design › categories (Special Events, or one you add): set on Tidy up and on the program's own page, saved in Ops only, shown under the title on
// the front page. No Master Schedule write. Fresh run.sh.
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
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  const sec = p.locator('.tu-sec', { hasText: 'Kind and short description of each program' });
  const row = sec.locator('.tu-row').filter({ has: p.getByRole('link', { name: /CHITHEADS Live with Mary Reilly Nichols/ }) });
  ok(await row.count() === 1, 'an event with no category is listed under "Kind and short description of each program"');
  await row.locator('select[aria-label="Category"]').selectOption({ label: '+ A new category…' });
  await row.locator('[aria-label="Name of the new category"]').fill('Interviews');
  await row.locator('.tu-pick', { has: p.locator('select[aria-label="Category"]') }).getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(1800);
  await p.reload({ waitUntil: 'networkidle' });
  ok(await sec.locator('.tu-row').filter({ has: p.getByRole('link', { name: /CHITHEADS Live with Mary Reilly Nichols/ }) }).locator('select[aria-label="Category"]').inputValue() !== '', 'once it has a category the list shows it, still changeable');
  const other = sec.locator('.tu-row').filter({ has: p.getByRole('link', { name: /Test Symposium/ }) });
  const opts = await other.locator('select[aria-label="Category"] option').allInnerTexts();
  ok(opts.includes('Interviews') && opts.includes('Special Events'), 'the new category is in the list beside Special Events', opts.join());
  await other.locator('select[aria-label="Category"]').selectOption({ label: 'Special Events' });
  await other.locator('.tu-pick', { has: p.locator('select[aria-label="Category"]') }).getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(1800);
  // the label under the title on the front page
  let txt = '';
  for (let i = 0; i < 8; i++) { await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' }); txt = (await p.locator('tr', { hasText: 'CHITHEADS Live with Mary Reilly Nichols' }).first().innerText().catch(() => '')).replace(/\s+/g, ' '); if (/Interviews/.test(txt)) break; await p.waitForTimeout(8000); }
  ok(/Interviews/.test(txt), 'the front page shows the category under the title', txt);
  void 0;
  // on the program's own page
  await p.getByRole('link', { name: /CHITHEADS Live with Mary Reilly Nichols/ }).first().click(); await p.waitForLoadState('networkidle');
  ok(await p.locator('select[aria-label="Category"]').inputValue() !== '', 'the program’s own page has the Category control, set');
  await p.screenshot({ path: __dirname + '/out/pd/category-ours.png', fullPage: false });
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(!log.some(l => /Parent Program|Interviews/.test(l)), 'nothing was written to the sheet');
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
