// Wisdom School's Promotion step: the dates, its emails from the Email Plan (by event or by a section named for it), and each lecture's ad
// campaigns. Another program shows its emails but no Wisdom School ads. Fresh mock: bash scripts/ops-test/run.sh. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
const until = async (p, url, test, tries = 8) => { for (let i = 0; i < tries; i++) { await p.goto(url, { waitUntil: 'networkidle' }); if (await test()) return true; await p.waitForTimeout(8000); } return false; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  const ws = (await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School 2027' })).j.series;
  const other = (await post(p, '/api/ops/program', { action: 'container', name: 'Retreat Season' })).j.series;
  const a = await post(p, '/api/ops/event', { action: 'add', date: '2027-02-02', track: 'EVENT', name: 'The Attention Economy' });
  await post(p, '/api/ops/program', { action: 'moment', sid: a.j.id, program: ws, kind: 'other', new_kind: 'Lecture' });
  await post(p, '/api/ops/program', { action: 'launch-date', series: ws, start_date: '2027-01-12' });
  const e1 = await post(p, '/api/ops/email/plan', { action: 'create', subject: 'Who is harvesting your attention?', event_id: a.j.id, planned_date: '2027-01-26', note: 'CHECK: add teacher + time' });
  const e2 = await post(p, '/api/ops/email/plan', { action: 'create', subject: 'Wisdom School has a new home', step: 'Wisdom School 2027 · Past students return', planned_date: '2027-01-07' });
  const e3 = await post(p, '/api/ops/email/plan', { action: 'create', subject: 'Something for another program', planned_date: '2027-01-09' });
  ok([e1, e2, e3].every(x => x.status === 200), 'three planned emails in the (mock) Email Plan', JSON.stringify([e1, e2, e3]));
  const url = `${BASE}/ops/programs/${ws}?step=7`;
  ok(await until(p, url, async () => /Who is harvesting/.test(await p.locator('.pd-body').innerText())), 'Promotion lists the program’s emails');
  const body = (await p.locator('.pd-body').innerText()).replace(/\s+/g, ' ');
  ok(/starts Tue,? 12 Jan 2027/.test(body) && /newsletter tells people from/.test(body), 'with the dates from Program Details');
  ok(/Emails · 2/.test(body) && body.indexOf('Wisdom School has a new home') < body.indexOf('Who is harvesting') && !/another program/.test(body), 'both of its emails, by event and by section, in date order, and not another program’s', body.slice(0, 500));
  ok(/CHECK: add teacher \+ time/.test(body) && /Not in Kit yet/.test(body), 'each with its note and whether it’s in Kit');
  ok(/The Attention Economy/.test(body) && /Campaign Tue,? 19 Jan 2027 – Tue,? 2 Feb 2027 · not made yet/.test(body) && /Retargeting Wed,? 3 Feb 2027 – Tue,? 9 Feb 2027/.test(body), 'each lecture’s ad campaign and retargeting, with their dates');
  await p.goto(`${BASE}/ops/programs/${other}?step=7`, { waitUntil: 'networkidle' });
  const ob = await p.locator('.pd-body').innerText();
  ok(/Emails · 0/.test(ob) && !/Retargeting/.test(ob), 'another program: none of these emails, and no Wisdom School ads');
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
