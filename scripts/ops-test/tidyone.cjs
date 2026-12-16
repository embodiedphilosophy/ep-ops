// Program Design › Tidy up programs as the one place: a short description under a program's name, and the weekend workshops named there
// (the Saturday Open Session and Sunday Practicum). The weekend names go to the Master Schedule through the event editor's own save. Fresh run.sh.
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
  ok(await p.locator('.tu-jump a').count() >= 3, 'the page has links to each of its sections');
  const wk = p.locator('.wk');
  await wk.waitFor({ timeout: 30000 });
  ok(/Weekend workshops/.test(await wk.innerText()) && /Open Session/.test(await wk.innerText()) && /Practicum/.test(await wk.innerText()), 'the coming weekend workshops are on Tidy up, Open Session and Practicum side by side');
  const first = wk.locator('li').first();
  await first.locator('input[placeholder="Title of this session"]').first().fill('Tasting the Real');
  await first.getByRole('button', { name: /Save this weekend/ }).click(); await p.waitForTimeout(2500);
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(log.some(l => /Tasting the Real/.test(l)), 'the name was saved to the schedule rows through the editor’s save', log.slice(-3).join(' | '));
  // short description
  const sec = p.locator('.tu-sec', { hasText: 'Kind and short description of each program' });
  const row = sec.locator('.tu-row').filter({ has: p.getByRole('link', { name: /Test Symposium/ }) });
  await row.locator('input[aria-label="Short description"]').fill('Fall SS Term 2026');
  await row.getByRole('button', { name: 'Save', exact: true }).last().click(); await p.waitForTimeout(1800);
  await p.reload({ waitUntil: 'networkidle' });
  ok(await sec.locator('.tu-row').filter({ has: p.getByRole('link', { name: /Test Symposium/ }) }).locator('input[aria-label="Short description"]').inputValue() === 'Fall SS Term 2026', 'the description is kept');
  let txt = '';
  for (let i = 0; i < 8; i++) { await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' }); txt = (await p.locator('tr', { hasText: 'Test Symposium' }).first().innerText().catch(() => '')).replace(/\s+/g, ' '); if (/Fall SS Term 2026/.test(txt)) break; await p.waitForTimeout(8000); }
  ok(/Fall SS Term 2026/.test(txt), 'it shows under the name on Program Design', txt);
  const log2 = fs.readFileSync(__dirname + '/out/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l));
  ok(!log2.some(l => /Fall SS Term/.test(l)), 'the description was not written to the sheet');
  await p.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  await p.screenshot({ path: __dirname + '/out/pd/tidyone-ours.png', fullPage: true });
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/programs/consolidate`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
