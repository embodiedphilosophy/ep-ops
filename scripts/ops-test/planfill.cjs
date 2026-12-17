// Program Design › Curriculum › "Fill in from the faculty plan": a preview first, nothing saved until Confirm, only adds, a second look says it is all here.
// Needs the 2027 sessions in the mock: MOCK_PLAN_2027=1 bash scripts/ops-test/run.sh. Mock only; nothing is emailed or written to a real system.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const mk = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School: The Attention Project' });
  ok(mk.status === 200, 'a program made of parts called Wisdom School', JSON.stringify(mk));
  const slug = mk.j.series || mk.j.key || 'wisdom-school-the-attention-project', url = `${BASE}/ops/programs/${encodeURIComponent(slug)}?step=2`;
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-fill').count() === 0, 'no preview while there is no faculty plan');
  await post(p, '/api/ops/planning', { action: 'seed' });
  const gen = await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School' });
  await p.goto(`${BASE}/ops/programs/${encodeURIComponent(gen.j.series || gen.j.key || 'wisdom-school')}?step=2`, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-fill').count() === 0, 'the general Wisdom School program does not get the card');
  await p.goto(url, { waitUntil: 'networkidle' });
  const t = await p.locator('.cu-fill').innerText().catch(() => '');
  ok(/12 lectures/.test(t) && !/meditation/i.test(t) && /The Scattered Mind/.test(t), 'the preview lists the 12 lectures titled with the themes, and no meditations (they belong to the Meditation Pass)', t.slice(0, 300));
  await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.locator('.cu-row').count() === 0, 'nothing is saved before Confirm');
  await p.getByRole('button', { name: 'Confirm and add' }).click(); await p.waitForTimeout(1500);
  await p.goto(url, { waitUntil: 'networkidle' });
  const sum = await p.locator('.cu-sum').innerText();
  ok(/12 lectures/.test(sum) && !/meditation/.test(sum), 'the Curriculum has the 12 lectures and no meditations', sum);
  ok(await p.locator('.cu-row').count() === 12 && await p.locator('.cu-title').first().inputValue() === 'The Scattered Mind', 'one row per lecture, titled with its theme');
  ok(/already here/.test(await p.locator('.cu-fill').innerText()), 'a second look says everything is already here');
  await p.goto(url.replace('step=2', 'step=1'), { waitUntil: 'networkidle' });
  ok(/Attention Project|attention/i.test(await p.locator('#pf-sum').inputValue()), 'the longer summary was filled in');
  ok(errs.length === 0, 'no page errors', errs.join('|'));
  await b.close();
})();
