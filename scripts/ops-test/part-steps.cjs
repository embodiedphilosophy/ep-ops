// Program Design › a program made of parts: Launch & plan, Teachers, Pages and Delivery & after can be opened from the rail.
// Each opens a short page that links to that step in every part; Launch & plan also holds the whole program's launch date.
// Fresh mock: bash scripts/ops-test/run.sh, then node scripts/ops-test/part-steps.cjs. Mock only; nothing real is written.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100', OUT = __dirname + '/out';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const mk = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School: The Attention Project' });
  ok(mk.status === 200, 'made the program', JSON.stringify(mk));
  const slug = mk.j.series || mk.j.key || 'wisdom-school-the-attention-project', base = `${BASE}/ops/programs/${encodeURIComponent(slug)}`;
  const part = await post(p, '/api/ops/program', { action: 'container', name: 'Monthly Lectures', parent: slug });
  ok(part.status === 200, 'made a part', JSON.stringify(part));
  const partSlug = part.j.series || part.j.key || 'monthly-lectures';
  await p.goto(`${base}?step=2`, { waitUntil: 'networkidle' });
  const rail = p.locator('nav.pd-rail');
  for (const name of ['Launch & plan', 'Teachers', 'Pages', 'Delivery & after']) ok(await rail.locator('a', { hasText: name }).count() === 1, `${name} is a link in the rail`);
  ok(await rail.locator('.pd-locked').count() === 0, 'no step is locked');
  await rail.locator('a', { hasText: 'Launch & plan' }).click(); await p.waitForLoadState('networkidle');
  ok(/step=0/.test(p.url()), 'Launch & plan opens step 0', p.url());
  ok(await p.locator('h2', { hasText: 'Launch & plan' }).count() === 1, 'step 0 has its heading');
  ok(await p.locator('#pc-launch').count() === 1, 'step 0 has the whole program’s launch date');
  ok(await p.locator(`a[href*="${encodeURIComponent(partSlug)}?step=0"]`).count() >= 1, 'step 0 links to the part’s Launch & plan');
  await p.screenshot({ path: `${OUT}/part-step0-1440.png`, fullPage: true });
  for (const n of [3, 6, 8]) {
    await p.goto(`${base}?step=${n}`, { waitUntil: 'networkidle' });
    ok(await p.locator(`a[href*="${encodeURIComponent(partSlug)}?step=${n}"]`).count() >= 1, `step ${n} links to the part`);
    ok(await p.locator('nav.pd-rail a[aria-current="page"]').count() === 1, `step ${n} is marked current in the rail`);
  }
  await p.goto(`${base}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu').count() === 1, 'Curriculum still opens');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${base}?step=0`, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  await p.screenshot({ path: `${OUT}/part-step0-390.png`, fullPage: true });
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
