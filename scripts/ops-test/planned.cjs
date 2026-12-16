// Program Design › Foundation "Who plans it" → the front page's "Planned by" column. Mock only. Fresh run.sh.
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
  await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Design a new program' }).click();
  await p.fill('#pg-name', 'Studio Sessions'); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', '2027-05-10'); await p.fill('#pg-count', '3');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 3 sessions/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-|\/ops\/programs\/[a-z0-9-]+\d/, { timeout: 60000 }); await p.waitForLoadState('networkidle');
  const url = p.url().split('?')[0];
  await p.goto(url + '?step=1', { waitUntil: 'networkidle' });
  ok(await p.getByRole('group', { name: 'Who plans it' }).locator('button').count() === 3, 'Foundation offers In house, Hybrid and Teacher');
  await p.getByRole('group', { name: 'Who plans it' }).getByRole('button', { name: 'Hybrid' }).click(); await p.waitForTimeout(1200);
  await p.reload({ waitUntil: 'networkidle' });
  ok(await p.getByRole('group', { name: 'Who plans it' }).getByRole('button', { name: 'Hybrid' }).getAttribute('aria-pressed') === 'true', 'the choice is kept after a reload');
  let row = '';
  for (let i = 0; i < 8; i++) { await p.goto(`${BASE}/ops/programs?open=all`, { waitUntil: 'networkidle' }); row = (await p.locator('tr', { hasText: 'Studio Sessions' }).first().innerText().catch(() => '')).replace(/\s+/g, ' '); if (/Hybrid/.test(row)) break; await p.waitForTimeout(10000); }
  ok(/Hybrid/.test(row), 'the front page shows it under Planned by', row);
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
