// Program Design › Mood board and Copy: "Who makes this?" on both kinds of program, kept after a reload, and Copy made in house takes the email
// blurbs out of the teacher's onboarding on Step 3. Fresh mock: bash scripts/ops-test/run.sh. Mock only.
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
  for (const [label, base] of [['a program with sessions', series], ['Wisdom School', ws]]) {
    for (const [n, word] of [[4, 'mood board'], [5, 'copy']]) {
      await p.goto(`${base}?step=${n}`, { waitUntil: 'networkidle' });
      const box = p.locator('.mb');
      ok(await box.count() === 1 && new RegExp(`Who makes the ${word}`).test(await box.innerText()), `${label}, step ${n}: “Who makes the ${word}?”`);
      ok(await box.getByLabel('The teacher, in their onboarding').isChecked(), 'the teacher, by default');
      await box.getByText('We do, in house').click();
      await p.waitForFunction(() => /Saved/.test(document.querySelector('.mb .pf-saved')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      await p.goto(`${base}?step=${n}`, { waitUntil: 'networkidle' });
      ok(await p.locator('.mb').getByLabel('We do, in house').isChecked() && /left out of their onboarding/.test(await p.locator('.mb').innerText()), 'in house is kept after a reload');
    }
  }
  // Copy in house: the blurbs leave the teacher's onboarding on Step 3 (set back to the teacher, they come back)
  await p.goto(`${series}?step=3`, { waitUntil: 'networkidle' });
  const t1 = await p.locator('main.ops').innerText();
  await p.goto(`${series}?step=5`, { waitUntil: 'networkidle' }); await p.locator('.mb').getByText('The teacher, in their onboarding').click(); await p.waitForTimeout(1500);
  await p.goto(`${series}?step=3`, { waitUntil: 'networkidle' });
  const t2 = await p.locator('main.ops').innerText();
  ok(!/Three short email blurbs/.test(t1) && /Three short email blurbs/.test(t2), 'Step 3: the blurbs leave the teacher’s onboarding when Copy is made in house, and come back');
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${ws}?step=4`, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
