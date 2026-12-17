// Program Design › Teachers (Jacob, 17 Dec 2026): the address book, a 1st, 2nd and 3rd choice for each row, someone new with email and why,
// a choice for each module of a pathway, saved on the program in Ops only (no sheet write), kept after a reload, a wrong email refused,
// phone width. Fresh mock: bash scripts/ops-test/run.sh, then node scripts/ops-test/teacher-picks.cjs. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
const writes = () => fs.readFileSync(OUT + '/mock.log', 'utf8').split('\n').filter(l => /WROTE|APPENDED/.test(l) && /Schedule|Event Details/.test(l)).length;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const mk = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School: The Attention Project' });
  const slug = mk.j.series, url = `${BASE}/ops/programs/${encodeURIComponent(slug)}?step=3`;
  const cur = [{ id: 'l1', type: 'lecture', title: 'The Scattered Mind', description: '', modules: [] },
    { id: 'p1', type: 'course', title: 'Astrology', description: '', modules: [{ id: 'm1', title: 'Charts' }, { id: 'm2', title: 'Houses' }, { id: 'm3', title: '' }, { id: 'm4', title: '' }] }];
  const sv = await post(p, '/api/ops/program', { action: 'foundation', series: slug, changes: { curriculum: cur } });
  ok(sv.status === 200, 'a lecture and a learning pathway in the Curriculum', JSON.stringify(sv));
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.locator('.tp-row').count() === 2 && /Astrology · learning pathway/.test(await p.locator('.tp-row').nth(1).innerText()), 'a row for each thing in the Curriculum');
  ok(await p.locator('.tp-row').first().locator('.tp-pick').count() === 3, 'three choices per row');
  const n = await p.locator('#tp-book option').count();
  ok(n > 0, `the address book offers ${n} teachers`);
  await p.locator('.tp-book summary').click();
  ok(await p.locator('.tp-book li').count() === n, 'the address book can be opened and read');
  const first = await p.locator('#tp-book option').first().getAttribute('value');
  const lec = p.locator('.tp-row').first();
  await lec.locator('.tp-pick').nth(0).locator('input').fill(first); await lec.locator('.tp-pick').nth(1).locator('input').click();
  ok(!(await lec.locator('.tp-pick').nth(0).getAttribute('class')).includes('new'), 'a name from the book is not new', first);
  await lec.locator('.tp-pick').nth(1).locator('input').fill('Nadia Proposed'); await lec.locator('.tp-pick').nth(2).locator('input').click();
  const np = lec.locator('.tp-pick').nth(1);
  ok(await np.locator('.tp-tag').count() === 1, 'a name not in the book is someone new, asking for email and why');
  await np.locator('input[type=email]').fill('nadia@example.org'); await np.locator('[aria-label="Why Nadia Proposed"]').fill('Wrote the book on attention');
  await p.locator('.tp h2').click();
  // The pathway: one teacher for all modules, then a choice for each module
  const lp = p.locator('.tp-row').nth(1);
  ok(/The same teacher for all 4 modules/.test(await lp.innerText()), 'a pathway starts with one teacher for all its modules');
  await lp.getByRole('button', { name: 'Choose for each module' }).click();
  ok(await lp.locator('.tp-mods h4').count() === 4 && /Module 1 · Charts/.test(await lp.locator('.tp-mods').innerText()), 'then a choice for each module, with its title');
  await lp.locator('.tp-mods > div').nth(1).locator('.tp-pick').nth(0).locator('input').fill(first); await p.locator('.tp h2').click();
  const before = writes();
  await p.getByRole('button', { name: 'Save the choices' }).click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('.tp-save .pf-saved')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  ok(/Saved/.test(await p.locator('.tp-save .pf-saved').innerText()), 'Save the choices', await p.locator('.tp-save .pf-saved').innerText());
  ok(writes() === before, 'nothing was written to the schedule (only invitation drafts, in Teacher Outreach)');
  await p.screenshot({ path: `${OUT}/teacher-picks-1440.png`, fullPage: true });
  await p.goto(url, { waitUntil: 'networkidle' });
  const lec2 = p.locator('.tp-row').first();
  ok((await lec2.locator('.tp-pick').nth(0).locator('input').inputValue()) === first, 'after a reload: the 1st choice is kept');
  ok(/Nadia Proposed/.test(await lec2.locator('.tp-pick').nth(1).locator('label input').inputValue()) && await lec2.locator('input[type=email]').inputValue() === 'nadia@example.org', 'and the new person with their email');
  ok(await p.locator('.tp-row').nth(1).locator('.tp-mods h4').count() === 4, 'and the pathway still has a choice for each module');
  // A wrong email is refused
  const bad = await post(p, '/api/ops/program', { action: 'picks', series: slug, picks: { l1: [{ name: 'X', email: 'nope', new: true }] } });
  ok(bad.status === 400 && /email/.test(bad.j.error || ''), 'a wrong email is refused', JSON.stringify(bad));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  await p.screenshot({ path: `${OUT}/teacher-picks-390.png`, fullPage: true });
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
