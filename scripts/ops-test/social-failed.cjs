// Social (Dec 16 2026): the "posts failed" line has Reschedule, Edit and Dismiss on the right of each failed post.
// Mock only. Needs a fresh run.sh and a failed post in the mock Weekly Plan (the seeded P108, plus one set to Failed by hand).
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const O = __dirname + '/out';
const C = fs.readFileSync(O + '/cookie.txt', 'utf8').trim();
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [], posts = [];
  for (const [label, width] of [['phone', 390], ['desktop', 1440]]) {
    const c = await b.newContext({ viewport: { width, height: 900 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    p.on('request', r => { if (r.method() === 'POST' && r.url().includes('/api/ops/social')) posts.push(JSON.parse(r.postData() || '{}')); });
    await p.goto('http://localhost:3100/ops/publish', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    const rows = p.locator('.sw-failed .fr');
    t(`${label}: the failed line lists each failed post`, await rows.count() >= 1, String(await rows.count()));
    const first = rows.first();
    for (const n of ['Reschedule', 'Edit', 'Dismiss']) t(`${label}: ${n} is there`, await first.locator(`.fa :text-is("${n}")`).count() === 1);
    const box = await first.boundingBox(), btn = await first.locator('.fa').boundingBox();
    t(`${label}: the buttons sit on the right`, btn.x + btn.width > box.x + box.width - 4);
    t(`${label}: Edit opens the post`, /view=compose&row=\d+/.test(await first.locator('.fa a').getAttribute('href')));
    await p.screenshot({ path: `${O}/social-failed-${label}.png`, fullPage: false });
    if (label === 'desktop') {
      await first.locator('button:has-text("Reschedule")').click(); await p.waitForTimeout(300);
      t('Reschedule shows a date and time', await first.locator('input[type=date]').count() === 1 && await first.locator('input[type=time]').count() === 1);
      await first.locator('input[type=date]').fill('2026-12-30'); await first.locator('input[type=time]').fill('14:30');
      await p.screenshot({ path: `${O}/social-failed-reschedule.png` });
      await first.locator('button:has-text("Save")').click(); await p.waitForTimeout(2500);
      const r = posts.find(x => x.reschedule);
      t('Save sends the new slot', r && r.reschedule.publish_date === '2026-12-30' && r.reschedule.publish_time_ET === '14:30', JSON.stringify(r));
      t('it says it was rescheduled', /Rescheduled for/.test(await p.locator('.hint[role=status]').innerText().catch(() => '')), await p.locator('.hint[role=status]').innerText().catch(() => ''));
      const left = await p.locator('.sw-failed .fr').count();
      if (left) {
        await p.locator('.sw-failed .fr').first().locator('button:has-text("Dismiss")').click(); await p.waitForTimeout(2500);
        t('Dismiss sends a skip', posts.some(x => Array.isArray(x.skip)));
        t('...and the post leaves the line', await p.locator('.sw-failed .fr').count() === left - 1);
      }
    }
    await c.close();
  }
  t('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
