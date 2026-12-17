// Every view of a program with sessions of its own, as an editor, and of one with no sessions of its own (Wisdom School): each step and each view
// opens with no error. The rule since hotfix 347: open every program view before each PR. Fresh mock: bash scripts/ops-test/run.sh. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs?new=1`, { waitUntil: 'networkidle' });
  await p.fill('#pg-name', 'Evening Lectures'); await p.selectOption('#pg-track', 'EVENT'); await p.fill('#pg-start', '2027-06-07'); await p.fill('#pg-count', '3');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add \d+ session/ }).click();
  await p.waitForURL(/\/ops\/programs\/(?!\?)/, { timeout: 60000 }); await p.waitForLoadState('networkidle');
  const series = p.url().split('?')[0];
  const wsr = await p.evaluate(() => fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'container', name: 'Wisdom School 2027' }) }).then(r => r.json()));
  const ws = `${BASE}/ops/programs/${wsr.series}`;
  const views = ['', '?view=tree', '?view=connections', '?view=timeline', '?view=checklist', ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => `?step=${n}`)];
  for (const [label, base] of [['a program with sessions', series], ['a program with no sessions of its own', ws]]) {
    const bad = [];
    for (const v of views) {
      const r = await p.goto(base + v, { waitUntil: 'networkidle' });
      const t = await p.locator('body').innerText();
      if (!r || r.status() >= 500 || /Application error|Something went wrong|This page couldn’t load|NEXT_HTTP_ERROR/i.test(t) || !(await p.locator('nav.pd-rail, .pd-tree, .pd-graph, main.ops').count())) bad.push(v || '(front)');
    }
    ok(!bad.length, `${label}: every view opens (${views.length})`, bad.join(', '));
  }
  await p.goto(series + '?step=0', { waitUntil: 'networkidle' }); const st = p.getByRole('button', { name: 'Save as a template' }); await st.waitFor({ timeout: 15000 }).catch(() => {});
  ok(await st.count() === 1, 'Save as a template is on a program with sessions', series);
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
