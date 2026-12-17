// Program Design › Copy, "Fill in from what we already use": a preview of what would be added (the year's theme tagline, the page's
// questions when the website answers, the Email Plan's subject lines), nothing saved until Confirm, and only adding. Also the Promotion
// step finding emails filed under "Wisdom School 2027 · …" for a program titled "Wisdom School 2027: …". Fresh mock: bash scripts/ops-test/run.sh. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const post = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) }; }, [url, body]);
const get = (p, url) => p.evaluate(async u => { const r = await fetch(u); return { status: r.status, j: await r.json().catch(() => ({})) }; }, url);
const until = async (p, url, test, tries = 8) => { for (let i = 0; i < tries; i++) { await p.goto(url, { waitUntil: 'networkidle' }); if (await test()) return true; await p.waitForTimeout(8000); } return false; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}/ops/programs`, { waitUntil: 'networkidle' });
  // The 2027 theme, as Website copy › Annual themes holds it
  const th = await get(p, '/api/ops/site?tab=themes');
  if (!(th.j.rows || []).some(r => String(r.values.year) === '2027')) {
    const add = await post(p, '/api/ops/site', { tab: 'themes', changes: { year: '2027', title: 'The Attention Project', tagline: 'What you attend to, you become.' } });
    ok(add.status === 200, 'the 2027 theme is in the (mock) annual themes', JSON.stringify(add));
  }
  const ws = (await post(p, '/api/ops/program', { action: 'container', name: 'Wisdom School 2027: The Attention Project' })).j.series;
  const e1 = await post(p, '/api/ops/email/plan', { action: 'create', subject: 'Wisdom School has a new home', step: 'Wisdom School 2027 · Past students return', planned_date: '2027-01-07' });
  const e2 = await post(p, '/api/ops/email/plan', { action: 'create', subject: 'Not this program', step: 'Retreat Season · Early bird', planned_date: '2027-01-08' });
  ok(ws && e1.status === 200 && e2.status === 200, 'a Wisdom School 2027 program and two planned emails', JSON.stringify([ws, e1.status, e2.status]));
  const url = `${BASE}/ops/programs/${ws}?step=5`;
  ok(await until(p, url, async () => (await p.locator('.cf-more, .cu-fill').count()) > 0 && /Email subject lines: 1 from/.test(await p.locator('.pd-body').innerText())), 'Copy shows what it could fill in');
  let body = (await p.locator('.pd-body').innerText()).replace(/\s+/g, ' ');
  ok(/Fill in from what we already use/.test(body) && /Positioning: “What you attend to, you become\.”/.test(body), 'the positioning from the 2027 theme’s tagline');
  ok(/Email subject lines: 1 from the Email Plan/.test(body) && !/Not this program/.test(body), 'its email’s subject line, not another program’s', body.slice(0, 900));
  ok(await p.locator('textarea, input').evaluateAll(els => els.every(e => !/attend to, you become/.test(e.value))), 'nothing is saved before Confirm');
  await p.getByRole('button', { name: 'Confirm and add' }).click();
  ok(await until(p, url, async () => /Everything those can tell/.test(await p.locator('.pd-body').innerText()), 3), 'after Confirm, nothing is left to add');
  ok(await p.locator('textarea, input').evaluateAll(els => els.some(e => e.value === 'What you attend to, you become.')), 'the positioning is filled in');
  await p.getByRole('tab', { name: /Email subject lines · 1/ }).click();
  body = await p.locator('.pd-body').innerText();
  const vals = await p.locator('textarea, input').evaluateAll(els => els.map(e => e.value));
  ok(vals.includes('Wisdom School has a new home') || /Wisdom School has a new home/.test(body), 'the subject line is in the Email subject lines tab', vals.join(' | ').slice(0, 400));
  await p.goto(`${BASE}/ops/programs/${ws}?step=7`, { waitUntil: 'networkidle' });
  ok(/Emails · 1/.test(await p.locator('.pd-body').innerText()) && /Wisdom School has a new home/.test(await p.locator('.pd-body').innerText()), 'Promotion finds the email filed under “Wisdom School 2027 · …”, and only that one');
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(url, { waitUntil: 'networkidle' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 392), 'no sideways scroll at phone width');
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
})();
