// Email Promotions: Skip on a draft takes it off the list (put away in Ops; Kit unchanged); on a scheduled email it unschedules it in Kit (the mock) first; Undo brings either back. Mock only.
// Needs a fresh run.sh, then email-phase2.cjs (it schedules the test email). Run: node scripts/ops-test/email-skip.cjs
const { chromium } = require('./pw.cjs');
const fs = require('fs'), cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(U + '/ops/emails?show=unscheduled', { waitUntil: 'networkidle' });
  const rows = p.locator('tbody tr'), n = await rows.count(), first = rows.first(), subject = (await first.locator('th').innerText()).split('\n')[0];
  ck('every unscheduled draft has Skip beside Open in Kit', n > 0 && await p.locator('tbody button:text-is("Skip")').count() === n);
  ck('scheduled emails have Skip too, sent ones don’t', (await p.goto(U + '/ops/emails?show=scheduled', { waitUntil: 'networkidle' }), await p.locator('tbody button:text-is("Skip")').count() === await p.locator('tbody tr').count())
    && (await p.goto(U + '/ops/emails?show=sent', { waitUntil: 'networkidle' }), await p.locator('tbody button:text-is("Skip")').count() === 0));
  await p.goto(U + '/ops/emails?show=scheduled', { waitUntil: 'networkidle' });
  const dialogs = []; p.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  // the mock only lets Ops change emails made in this test run: email-phase2.cjs schedules "Meditation Resolution opens" (run it first)
  const mine = p.locator('tbody tr', { hasText: 'Meditation Resolution opens' }).first(), sch = 'Meditation Resolution opens';
  await mine.locator('button:text-is("Skip")').click(); await p.waitForSelector('text=/unscheduled in Kit/');
  ck('skipping a scheduled email asks first and unschedules it in Kit (the mock)', dialogs.some(m => /unschedules it there/.test(m)));
  await p.locator('.mk-toast button:text-is("Undo")').click(); await p.waitForSelector('.mk-toast', { state: 'detached' });
  await p.reload({ waitUntil: 'networkidle' });
  ck('Undo puts it back on the Scheduled list', (await p.locator('tbody th').allInnerTexts()).some(t => t.startsWith(sch)));
  ck('the table fits the page: the last column is in view', await p.evaluate(() => { const s = document.querySelector('.mk-scroll'); return s.scrollWidth <= s.clientWidth + 1; }));
  await p.goto(U + '/ops/emails?show=unscheduled', { waitUntil: 'networkidle' });
  await p.locator('tbody tr').first().locator('button:text-is("Skip")').click(); await p.waitForSelector('.mk-toast');
  ck('Skip removes the row at once', !(await p.locator('tbody tr:visible th').allInnerTexts()).some(t => t.startsWith(subject)));
  await p.reload({ waitUntil: 'networkidle' });
  ck('after Skip it is off the list', !(await p.locator('tbody th').allInnerTexts()).some(t => t.startsWith(subject)));
  const second = (await p.locator('tbody tr').first().locator('th').innerText()).split('\n')[0];
  await p.locator('tbody tr').first().locator('button:text-is("Skip")').click(); await p.waitForSelector('.mk-toast');
  await p.locator('.mk-toast button:text-is("Undo")').click(); await p.waitForTimeout(1500); await p.reload({ waitUntil: 'networkidle' });
  ck('Undo brings it back', (await p.locator('tbody th').allInnerTexts()).some(t => t.startsWith(second)));
  ck('no page errors', !errs.length);
  await b.close(); process.exit(bad ? 1 : 0);
})();
