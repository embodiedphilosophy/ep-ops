// Program Design › Curriculum, one row per thing (Jacob, 17 Dec 2026): sections by kind, titles and descriptions saved, a row's kind changed moves
// it to that section, a Learning Pathway with its modules, add and remove, the Meditation Pass link in Wisdom School, phone width.
// Fresh mock with the 2027 plan: MOCK_PLAN_2027=1 bash scripts/ops-test/run.sh, then node scripts/ops-test/curriculum-rows.cjs. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
const saved = p => p.waitForFunction(() => /Saved/.test(document.querySelector('.cu .pf-saved')?.textContent || ''), null, { timeout: 8000 }).then(() => p.evaluate(() => { document.querySelector('.cu .pf-saved').textContent = ''; }));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const pass = await post(p, '/api/ops/program', { action: 'container', name: 'Meditation Pass' });
  const mk = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School: The Attention Project' });
  ok(pass.status === 200 && mk.status === 200, 'made Meditation Pass and Wisdom School', JSON.stringify([pass, mk]));
  await post(p, '/api/ops/planning', { action: 'seed' });
  const url = `${BASE}/ops/programs/${encodeURIComponent(mk.j.series || mk.j.key)}?step=2`;
  await p.goto(url, { waitUntil: 'networkidle' });
  const link = p.locator('.cu-pass a');
  ok(await link.count() === 1 && /Meditation Pass/.test(await link.innerText()), 'Wisdom School links to the Meditation Pass');
  ok(/meditation-pass/.test(await link.getAttribute('href') || ''), 'the link opens the Meditation Pass program', await link.getAttribute('href'));
  // Fill in from the plan: 12 lecture rows
  await p.getByRole('button', { name: 'Confirm and add' }).click(); await p.waitForTimeout(1500);
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-sec').count() === 1 && /Lectures · 12/.test(await p.locator('.cu-sec h3').innerText()), 'one Lectures section with 12 rows');
  // Edit a title and a description
  const first = p.locator('.cu-row').first();
  await first.locator('.cu-title').fill('The Scattered Mind (revised)'); await first.locator('.cu-desc').click(); await saved(p);
  await first.locator('.cu-desc').fill('A first draft description.'); await first.locator('.cu-title').click(); await saved(p);
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-title').first().inputValue() === 'The Scattered Mind (revised)' && await p.locator('.cu-desc').first().inputValue() === 'A first draft description.', 'a title and a description are kept after a reload');
  // Change the last lecture's kind to Learning Pathway: it moves to that section with 4 modules
  const opts = await p.locator('.cu-row').last().locator('select.cu-kind option').allInnerTexts();
  ok(opts.includes('Learning pathway') && !opts.some(o => /meditation/i.test(o)) && !opts.includes('Course'), 'kinds offered: Learning pathway, no Course or Meditation', opts.join(','));
  await p.locator('.cu-row').last().locator('select.cu-kind').selectOption('course'); await saved(p);
  const heads = await p.locator('.cu-sec h3').allInnerTexts();
  ok(heads.length === 2 && /Learning Pathways · 1/.test(heads[0]) && /Lectures · 11/.test(heads[1]), 'the row moved to a Learning Pathways section', heads.join(' | '));
  const lp = p.locator('.cu-sec').first().locator('.cu-row');
  ok(await lp.locator('.cu-mods li').count() === 4, 'the learning pathway has 4 modules');
  await lp.locator('.cu-mods li input').first().fill('Week one'); await lp.locator('.cu-title').click(); await saved(p);
  await lp.getByRole('button', { name: 'One module more' }).click(); await saved(p);
  ok(await lp.locator('.cu-mods li').count() === 5, 'a module can be added');
  await lp.getByRole('button', { name: 'One module fewer' }).click(); await saved(p);
  // Add a lecture, remove one, add a Workshops section
  await p.getByRole('button', { name: '+ Add a lecture' }).click(); await saved(p);
  await p.locator('.cu-sec').nth(1).locator('.cu-row').first().getByRole('button', { name: 'Remove' }).click(); await saved(p);
  await p.locator('.cu-start select').selectOption('workshop'); await p.locator('.cu-start').getByRole('button', { name: 'Add' }).click(); await saved(p);
  // Reload: everything kept
  await p.goto(url, { waitUntil: 'networkidle' });
  const h2 = await p.locator('.cu-sec h3').allInnerTexts();
  ok(/Learning Pathways · 1/.test(h2[0]) && /Lectures · 11/.test(h2[1]) && /Workshops · 1/.test(h2[2]), 'after a reload: 1 pathway, 11 lectures, 1 workshop', h2.join(' | '));
  ok(await p.locator('.cu-sec').first().locator('.cu-mods li input').first().inputValue() === 'Week one', 'the module title was kept');
  ok(await p.locator('.cu-sec').nth(1).locator('.cu-title').first().inputValue() === 'The Attention Economy', 'the removed lecture is gone and the next one leads');
  ok(/12 lectures|11 lectures/.test(await p.locator('.cu-sum').innerText()) && /learning pathway of 4 modules/.test(await p.locator('.cu-sum').innerText()), 'the summary counts rows', await p.locator('.cu-sum').innerText());
  await p.screenshot({ path: `${OUT}/curriculum-rows-1440.png`, fullPage: true });
  ok(!(await p.locator('.cu-sec h3').allInnerTexts()).some(h => /Meditations/.test(h)), 'no Meditations section in Wisdom School');
  // A program that is not Wisdom School: Courses and Meditations, no Meditation Pass link
  await p.goto(`${BASE}/ops/programs/${encodeURIComponent(pass.j.series || pass.j.key)}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-pass').count() === 0, 'the Meditation Pass itself has no link to itself');
  await p.getByRole('button', { name: 'A meditation' }).click(); await saved(p);
  ok(/Meditations · 1/.test(await p.locator('.cu-sec h3').innerText()), 'the Meditation Pass plans its meditations, one row each');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  await p.screenshot({ path: `${OUT}/curriculum-rows-390.png`, fullPage: true });
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
