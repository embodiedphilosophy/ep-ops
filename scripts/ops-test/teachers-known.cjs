// Program Design › Teachers: what is already known about each event's teacher. A lecture whose event has its teacher shows them and needs no
// choices ("Choose someone else" opens them); one with nobody keeps the three choices. Fresh mock: bash scripts/ops-test/run.sh. Mock only.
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
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const ws = (await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School 2027' })).j.series;
  const a = await post(p, '/api/ops/event', { action: 'add', date: '2027-01-12', track: 'EVENT', name: 'The Scattered Mind', teachers: 'Ana Ruiz' });
  const c = await post(p, '/api/ops/event', { action: 'add', date: '2027-02-02', track: 'EVENT', name: 'The Attention Economy' });
  ok(a.status === 200 && c.status === 200, 'two lecture events on the (mock) schedule', JSON.stringify([a, c]));
  for (const sid of [a.j.id, c.j.id]) await post(p, '/api/ops/program', { action: 'moment', sid, program: ws, kind: 'other', new_kind: 'Lecture' });
  await post(p, '/api/ops/program', { action: 'foundation', series: ws, changes: { curriculum: [
    { id: 'l1', type: 'lecture', title: 'The Scattered Mind', description: '', sid: a.j.id, modules: [] }, { id: 'l2', type: 'lecture', title: 'The Attention Economy', description: '', sid: c.j.id, modules: [] }] } });
  await p.goto(`${BASE}/ops/programs/${ws}?step=3`, { waitUntil: 'networkidle' });
  const r1 = p.locator('.tp-row', { hasText: 'The Scattered Mind' }), r2 = p.locator('.tp-row', { hasText: 'The Attention Economy' });
  ok(/On the event: Ana Ruiz/.test(await r1.innerText()) && /Nothing to choose/.test(await r1.innerText()), 'a lecture with its teacher on the event: shown, nothing to choose');
  ok(await r1.locator('.tp-pick').count() === 0, 'and no choices asked for');
  await r1.getByRole('button', { name: 'Choose someone else' }).click();
  ok(await r1.locator('.tp-pick').count() === 3, '“Choose someone else” opens the three choices');
  ok(await r2.locator('.tp-known').count() === 0 && await r2.locator('.tp-pick').count() === 3, 'a lecture with nobody keeps its three choices');
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${BASE}/ops/programs/${ws}?step=3`, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
