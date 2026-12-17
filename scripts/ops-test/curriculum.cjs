// Program Design › Step 2 Curriculum: start from a shape, change counts, make a new type of session, reload keeps it, Program Details shows it.
// Mock only. Fresh run.sh (the entry is held in memory, never a real database).
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const url = `${BASE}/ops/programs/P-ss-winter-2027`;
  await p.goto(url + '?step=2', { waitUntil: 'networkidle' });
  ok(await p.locator('h1', { hasText: 'Step 2 · Curriculum' }).count() === 1, 'Curriculum has its own screen');
  await p.getByRole('button', { name: 'One course' }).click(); await p.waitForTimeout(800);
  ok(/1 course of 8 modules/.test(await p.locator('.cu-sum').innerText()), 'one course of 8 modules', await p.locator('.cu-sum').innerText().catch(() => ''));
  await p.getByRole('button', { name: /Add another kind of session/ }).click(); await p.waitForTimeout(500);
  await p.locator('.cu-row').nth(1).locator('select').selectOption('__new');
  await p.fill('[aria-label="Name of the new type"]', 'Retreat'); await p.getByRole('button', { name: 'Add type' }).click(); await p.waitForTimeout(800);
  await p.locator('.cu-row').nth(1).getByRole('button', { name: /One more retreat/ }).click(); await p.waitForTimeout(800);
  const sum = await p.locator('.cu-sum').innerText();
  ok(/1 course of 8 modules · 2 retreat/.test(sum) && /complex curriculum/.test(sum), 'a new type is added and the shape counts as a complex curriculum', sum);
  await p.goto(url + '?step=2', { waitUntil: 'networkidle' });
  ok(/2 retreat/.test(await p.locator('.cu-sum').innerText()), 'a reload keeps it');
  ok(await p.locator('.cu-row').nth(1).locator('select option', { hasText: 'Retreat' }).count() === 1, 'the new type is offered');
  await p.goto(url + '?step=1', { waitUntil: 'networkidle' });
  ok(/1 course of 8 modules/.test(await p.locator('.pf-form').innerText()), 'Program Details shows what it is made of');
  ok(await p.getByText('Genre', { exact: true }).count() === 0, 'the Genre question is gone');
  ok(errs.length === 0, 'no page errors', errs.join('|'));
  await b.close();
})();
