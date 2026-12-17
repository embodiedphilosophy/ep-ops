// People › Bios to review (17 Dec 2026): "Dismiss for now" takes a bio off the list and out of Today, "Bring back" returns it;
// a course page that isn't real can be deleted (its row leaves the mock Course Pages tab; a live page has no Delete). Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const log = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const open = async vp => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const p = await open({ width: 1360, height: 1000 });
  await p.goto(U + '/ops/teachers?view=review'); await p.waitForSelector('[aria-label="Bios waiting"] .em-row, [aria-label="Bios waiting"] .ops-empty');
  const bio = name => p.locator('[aria-label="Bios waiting"] > .em-list > li', { hasText: name });
  ck('Abha’s bio is waiting', await bio('Abha Rajbhandari').count() === 1);
  const onToday = async q => { await q.goto(U + '/ops'); await q.waitForLoadState('networkidle'); return q.locator('li', { has: q.locator('b', { hasText: 'Abha Rajbhandari' }) }).filter({ hasText: 'Teacher bio' }).count(); };
  ck('Today lists Abha’s bio before dismissing', await onToday(await open({ width: 1360, height: 1000 })) === 1);
  await bio('Abha Rajbhandari').getByRole('button', { name: 'Dismiss for now' }).click();
  await p.getByText('dismissed for now').first().waitFor({ timeout: 15000 });
  ck('dismissing takes it off the list', await bio('Abha Rajbhandari').count() === 0);
  ck('it shows under Dismissed for now', await p.locator('details', { hasText: 'Dismissed for now' }).count() === 1);
  ck('the dismissal was written to the (mock) Teachers tab', /review_dismissed/.test(log()));
  // Today reads the Teachers tab lightly (cached about a minute), so give it time to see the change
  const today = await open({ width: 1360, height: 1000 }); let listed = true;
  for (let i = 0; i < 8 && listed; i++) { await today.goto(U + '/ops'); await today.waitForLoadState('networkidle'); listed = await today.locator('li', { has: today.locator('b', { hasText: 'Abha Rajbhandari' }) }).filter({ hasText: 'Teacher bio' }).count() > 0; if (listed) await today.waitForTimeout(10000); }
  ck('Today no longer lists Abha’s bio', !listed);
  await p.locator('details summary', { hasText: 'Dismissed for now' }).click();
  await p.locator('details', { hasText: 'Dismissed for now' }).getByRole('button', { name: 'Bring back' }).click();
  await p.getByText('is back in the list').waitFor({ timeout: 15000 });
  ck('Bring back puts it back', await bio('Abha Rajbhandari').count() === 1);
  // course pages
  const pages = p.locator('[aria-label="Course pages"] > .em-list > li');
  await pages.first().waitFor();
  const n0 = await pages.count(), title = 'Meditation Mondays: November';
  ck('waiting course pages have Delete', await pages.first().getByRole('button', { name: 'Delete' }).count() === 1);
  await pages.filter({ hasText: title }).getByRole('button', { name: 'Delete' }).click();
  await p.getByText('is deleted').waitFor({ timeout: 15000 });
  ck('the page leaves the list', await pages.filter({ hasText: title }).count() === 0 && await pages.count() === n0 - 1);
  ck('its row was removed on the (mock) Course Pages tab', /Course Pages/.test(log()) && /mm-nov-2026/.test(log()));
  await p.locator('details summary', { hasText: 'Live course pages' }).click();
  ck('a live page has no Delete', await p.locator('details', { hasText: 'Live course pages' }).getByRole('button', { name: 'Delete' }).count() === 0);
  const r = await p.evaluate(() => fetch('/api/ops/email/teachers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'deletePage', row: 3, before: { status: 'published' }, confirm: true }) }).then(r => r.status));
  ck('the API refuses to delete a live page', r === 400, String(r));
  ck('no page errors', !p.errs.length, p.errs.join(' | '));
  const m = await open({ width: 390, height: 844 });
  await m.goto(U + '/ops/teachers?view=review'); await m.waitForSelector('[aria-label="Course pages"]');
  ck('phone: no sideways overflow', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await m.screenshot({ path: path.join(__dirname, 'out/review-dismiss-phone.png'), fullPage: true });
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
