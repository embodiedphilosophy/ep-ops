// Email Promotions: Skip on an unscheduled draft takes it off the list (put away in Ops; Kit unchanged), and Undo brings it back. Mock only.
// Needs a fresh run.sh. Run: node scripts/ops-test/email-skip.cjs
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
  ck('scheduled emails have no Skip', (await p.goto(U + '/ops/emails?show=scheduled', { waitUntil: 'networkidle' }), await p.locator('tbody button:text-is("Skip")').count() === 0));
  await p.goto(U + '/ops/emails?show=unscheduled', { waitUntil: 'networkidle' });
  await p.locator('tbody tr').first().locator('button:text-is("Skip")').click(); await p.waitForSelector('text=Skipped.');
  await p.reload({ waitUntil: 'networkidle' });
  ck('after Skip it is off the list', !(await p.locator('tbody th').allInnerTexts()).some(t => t.startsWith(subject)));
  const second = (await p.locator('tbody tr').first().locator('th').innerText()).split('\n')[0];
  await p.locator('tbody tr').first().locator('button:text-is("Skip")').click(); await p.waitForSelector('text=Skipped.');
  await p.locator('button:text-is("Undo")').click(); await p.waitForTimeout(1500); await p.reload({ waitUntil: 'networkidle' });
  ck('Undo brings it back', (await p.locator('tbody th').allInnerTexts()).some(t => t.startsWith(second)));
  ck('no page errors', !errs.length);
  await b.close(); process.exit(bad ? 1 : 0);
})();
