// Master Schedule calendar: a launch's social posts and other steps (not only its emails) show on the calendar, in Launches & promotions,
// linking to the launch. Read only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const BASE = 'http://localhost:3100';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/campaigns?view=launches`, { waitUntil: 'networkidle' });
  await p.locator('[aria-label="Suggested launches"] li').first().getByRole('button', { name: 'Set up' }).click(); await p.waitForSelector('text=step 1 of 4');
  await p.getByRole('button', { name: 'Next: key dates' }).click(); await p.waitForSelector('text=step 2 of 4');
  await p.getByRole('button', { name: 'Next: audience' }).click(); await p.waitForSelector('text=step 3 of 4');
  await p.getByRole('button', { name: 'Next: review' }).click(); await p.waitForSelector('text=step 4 of 4'); await p.waitForSelector('[aria-label^="Date for"]');
  const dates = await p.locator('[aria-label^="Date for"]').evaluateAll(els => els.map(e => ({ label: e.getAttribute('aria-label'), v: e.value })));
  const social = dates.find(d => /post/i.test(d.label) && d.v);
  await p.getByRole('button', { name: 'Create the launch' }).click(); await p.waitForURL(/launches&id=L\d+/);
  ok(!!social, 'the launch has a dated social post', JSON.stringify(dates.slice(0, 4)));
  let found = false;
  const month = (social?.v || '').slice(0, 7);
  for (let i = 0; i < 8 && !found; i++) {
    await p.goto(`${BASE}/ops/schedule?cal=month&d=${month}-01`, { waitUntil: 'networkidle' });
    found = (await p.locator('.sc .ev', { hasText: /^Post:|Post: /i }).count()) > 0;
    if (!found) await p.waitForTimeout(8000);
  }
  ok(found, 'its social post is on the calendar', month);
  const ev = p.locator('.sc .ev', { hasText: 'Post:' }).first();
  ok(/L-launches/.test(await ev.getAttribute('class') || ''), 'in the Launches & promotions layer');
  await p.screenshot({ path: __dirname + '/out/pd/calendar-steps-ours.png' });
  const pm = await b.newContext({ viewport: { width: 390, height: 844 } }); await pm.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const m = await pm.newPage(); await m.goto(`${BASE}/ops/schedule?cal=day&d=${social?.v || ''}`, { waitUntil: 'networkidle' });
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'phone width: no sideways scroll');
  ok(errs.length === 0, 'no page errors', errs.join(' | '));
  await b.close();
})();
