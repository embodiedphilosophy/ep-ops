// Program Design front page (board PDHome): programs being built with their 8 stages and next need, the buttons, ideas, "how it fits",
// the older-list links kept, phone width. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  ok(await p.locator('.ph-top h1', { hasText: 'Program Design' }).count() === 1, 'the front page is titled Program Design');
  ok(await p.getByRole('button', { name: 'Design a new program' }).count() === 1, '"Design a new program" is there');
  const head = await p.locator('.ph-th h2').innerText();
  ok(/^Needs filling in · \d+$/.test(head), 'the table says how many need filling in', head);
  const n = await p.locator('.ph-table tbody tr').count();
  ok(n > 0 && await p.locator('.ph-table .st').count() === n, 'each program has its 8-stage bar', String(n));
  ok(await p.locator('.ph-table .st').first().locator('i').count() === 8, 'a bar has 8 stages');
  const th = (await p.locator('.ph-table thead').innerText()).replace(/\s+/g, ' ');
  ok(/Program Shape Progress through the 8 stages Next thing it needs Planned by Launch/.test(th), 'the columns are the board’s', th);
  ok(await p.locator('.ph-fits', { hasText: 'How Program Design fits' }).count() === 1, '"How Program Design fits" is there');
  ok(await p.locator('.ph-ideas h2', { hasText: 'Ideas waiting to become programs' }).count() === 1, 'the ideas panel is there');
  for (const t of ['Retreat bookings', 'Recently done', 'Past events']) ok(await p.getByRole('link', { name: t }).count() > 0, `the "${t}" link is kept`);
  ok(await p.locator('.ops-sheetchecks').count() === 0, 'the Master Schedule checks are no longer on this page');
  await p.getByRole('link', { name: n ? await p.locator('.ph-table tbody tr a').first().innerText() : '' }).first().click().catch(() => {});
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await p.screenshot({ path: __dirname + '/out/pd/home-ours.png', fullPage: true });
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways page scroll');
  await m.screenshot({ path: __dirname + '/out/pd/home-phone.png', fullPage: true });
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
