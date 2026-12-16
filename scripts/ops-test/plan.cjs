// Program Design › Plan (boards 36, 37): Add a program with a Launch date and a planning window, the Plan step and Timeline tab, Change,
// moving the launch date, a refused date after the first session, phone width. Writes go to the mock (out/mock.log). Fresh run.sh.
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
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Add a program' }).click();
  await p.fill('#pg-name', 'Plan check: a close reading'); await p.selectOption('#pg-track', 'EVENT');
  await p.fill('#pg-start', '2027-04-12'); await p.fill('#pg-count', '4');
  ok(await p.inputValue('#pg-launch') === '2027-03-29', 'Launch date defaults to two weeks before the first session', await p.inputValue('#pg-launch'));
  await p.getByRole('button', { name: '3 months' }).click();
  const hint = await p.locator('.row', { hasText: 'Planning window' }).innerText();
  ok(/Work starts .*Dec 29.* · 13 weeks to launch/.test(hint), 'the window hint says when work starts and the weeks to launch', hint);
  await p.fill('#pg-launch', '2027-03-15');
  ok(/Work starts Tue, Dec 15 · 13 weeks/.test(await p.locator('.row', { hasText: 'Planning window' }).innerText()), 'the hint follows the launch date');
  await p.getByLabel('Set it up now, teachers later').check().catch(() => {});
  await p.getByRole('button', { name: /^Add 4 sessions/ }).click();
  await p.waitForURL(/\/ops\/programs\/P-/, { timeout: 60000 });
  const url = p.url().split('?')[0];
  await p.goto(url + '?step=0', { waitUntil: 'networkidle' });
  const set = await p.locator('.pd-plan-set').innerText();
  ok(/Start date.*Mon, Apr 12, 2027/.test(set) && /Launch date.*Mon, Mar 15, 2027/.test(set) && /3 months/.test(set), 'the Plan shows the start, launch and window just saved', set);
  ok(await p.locator('.pd-seg a', { hasText: 'Timeline' }).count() === 1, 'the Timeline tab is there');
  await p.goto(url + '?view=timeline', { waitUntil: 'networkidle' });
  ok(await p.locator('.pd-plan').count() === 1, 'the Timeline tab shows the Plan');
  await p.goto(url, { waitUntil: 'networkidle' });
  const tree = await p.locator('.pd-tree').innerText();
  ok(/Launch Mon, Mar 15/.test(tree) && /3-month plan/.test(tree) && !/Coming soon/.test(await p.locator('.pd-rail a').nth(1).innerText()), 'the tree’s step 0 shows the launch and the plan, no longer Coming soon', tree.slice(0, 200));
  // Change: a launch date after the first session is refused; a later one is saved
  await p.goto(url + '?step=0', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Change' }).click();
  await p.fill('.pd-plan-edit input[type=date]', '2027-03-22'); await p.getByRole('button', { name: 'Save' }).click();
  await p.waitForSelector('.pd-plan-set:not(:has(.pd-plan-edit))', { timeout: 30000 }).catch(() => {});
  await p.reload({ waitUntil: 'networkidle' });
  ok(/Mon, Mar 22, 2027|Mar 22/.test(await p.locator('.pd-plan-set').innerText()), 'Change saves a new launch date');
  const log = fs.readFileSync(__dirname + '/out/mock.log', 'utf8');
  ok(/Launch Date/.test(log) && /Plan Window/.test(log) && /Start Date/.test(log), 'the three columns were written on Event Details (in the mock)');
  // A launch's task step: moving the Launch date earlier lists the task that would land under 3 days away, and saves nothing until confirmed
  const post = (path, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [path, body]);
  const series = url.split('/P-')[1];
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const sess = await p.evaluate(async s => (await (await fetch('/api/ops/program?series=' + s)).json()).sessions.map(x => x.id), series);
  const made = await post('/api/ops/email/launches', { action: 'create', confirm: true, name: 'Plan check launch', event_id: sess[0], dates: { event: day(10) }, steps: [{ type: 'task', step: 'Collect the teacher’s promo blurbs', date: day(1), time: '09:00' }] });
  ok(made.status === 200, 'a launch with a task step is made (in the mock)', JSON.stringify(made).slice(0, 200));
  const bad = await post('/api/ops/program', { action: 'plan', series, launch_date: '2099-01-01' });
  ok(bad.status === 400, 'a Launch date after the first session is refused', JSON.stringify(bad));
  const ask = await post('/api/ops/program', { action: 'plan', series, launch_date: day(-6) });
  ok(ask.j.needsConfirm && ask.j.near?.some(n => /promo blurbs/.test(n.name)), 'moving the launch earlier lists the task left under 3 days away and saves nothing yet', JSON.stringify(ask.j).slice(0, 300));
  // phone
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(url + '?view=timeline', { waitUntil: 'networkidle' });
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways page scroll');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
