// Google's limit on sheet reads a minute (9 Dec 2026: Programs said "Couldn't load the program"): a few refused reads are waited
// out (lib/google.js retries 2, 4, 8 seconds) and the program opens; a longer spell gives a plain message and a Try again button
// that then works. Uses the mock's /__sheets429. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', M = 'http://localhost:4555', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(U + '/ops');
  await fetch(`${M}/__sheets429?n=2`);
  const t0 = Date.now(); const r1 = await p.evaluate(async () => { const r = await fetch('/api/ops/program?series=ss-winter-2027'); return { s: r.status, j: await r.json() }; });
  ck('a couple of refused reads are waited out', r1.s === 200 && r1.j.sessions?.length === 3, JSON.stringify(r1).slice(0, 200));
  ck('…after a few seconds', Date.now() - t0 >= 2000);
  await p.goto(U + '/ops/programs?program=sadhana'); await p.waitForSelector('.ol-sec');
  await fetch(`${M}/__sheets429?n=1000`);
  const r2 = await p.evaluate(async () => { const r = await fetch('/api/ops/program?series=ss-winter-2027'); return { s: r.status, j: await r.json() }; });
  ck('a long spell says so plainly', r2.s === 503 && /busy for a moment/.test(r2.j.error || ''), JSON.stringify(r2));
  // The editor: tries again by itself, then offers the button, which works once Google answers
  const season = p.locator('.ol-item', { hasText: 'Many Faces' }).first();
  await season.locator('summary').click();
  await season.getByRole('button', { name: 'Try again' }).waitFor({ timeout: 90000 });
  ck('the editor offers to try again, with the reason', /busy for a moment/.test(await season.locator('.ops-program').innerText()));
  await fetch(`${M}/__sheets429?n=0`);
  await season.getByRole('button', { name: 'Try again' }).click();
  await season.locator('.ops-modules li').first().waitFor({ timeout: 30000 });
  ck('Try again opens the program', await season.locator('.ops-modules li').count() === 3);
  ck('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
