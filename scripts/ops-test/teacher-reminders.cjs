// Teacher reminders as a pop-up over the Teacher Outreach inbox (18 Dec 2026): Scheduled (per confirmed teacher, when each of the three
// reminders goes out) and Recent (sent / didn't). The older ?view=reminders address opens it too. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(U + '/ops/teachers'); await p.waitForSelector('.ib-more');
  // The Sessions to fill card (18 Dec 2026): replaces the faculty-plan card and the row of stage boxes, and the small Sessions to fill link
  const card = p.locator('section.ib-fill');
  ck('one Sessions to fill card at the top', await card.count() === 1 && await card.locator('b', { hasText: 'Sessions to fill' }).count() === 1);
  ck('it counts confirmed, still uninvited and invited sessions', ['confirmed', 'still uninvited', 'invited, no answer yet'].every(w => true) && await card.locator('.ib-fill-n').innerText().then(t => /confirmed/.test(t) && /still uninvited/.test(t) && /invited, no answer yet/.test(t)));
  ck('and the conversations by stage', await card.locator('.ib-fill-stages a').count() === 6 && /waiting on them/.test(await card.locator('.ib-fill-stages').innerText()));
  ck('the row of stage boxes is gone', await p.locator('.ib-strip').count() === 0);
  ck('the small Sessions to fill link is gone', await p.locator('.ib-more').getByText('Sessions to fill').count() === 0);
  await card.locator('.ib-fill-stages a', { hasText: 'waiting on them' }).click(); await p.waitForURL(/folder=waiting/);
  ck('a stage number filters the conversations', /Waiting on them/.test(await p.locator('.ib').innerText()));
  await p.goto(U + '/ops/teachers'); await p.waitForSelector('section.ib-fill');
  await p.locator('section.ib-fill .ib-fill-n a', { hasText: 'still uninvited' }).click();
  await p.locator('dialog.ib-pop[open]').waitFor({ timeout: 20000 });
  ck('“still uninvited” opens Sessions to fill, open ones only', /go=1/.test(p.url()) && await p.locator('dialog.ib-pop[open]').count() === 1, p.url());
  await p.goto(U + '/ops/teachers'); await p.waitForSelector('.ib-more');
  await p.locator('.ib-more').getByText('Teacher reminders').click();
  const dlg = p.locator('dialog.ib-pop[open]'); await dlg.waitFor({ timeout: 20000 });
  ck('Teacher reminders opens as a pop-up over the inbox', new URL(p.url()).pathname === '/ops/teachers' && await dlg.locator('h2', { hasText: 'Teacher reminders' }).count() === 1, p.url());
  ck('it explains when reminders go out', /a week before, the day before and the day of, at 8:00 ET/.test(await dlg.innerText()));
  const sched = await dlg.locator('.rm-teacher').count(), none = await dlg.locator('.rm-warn').count();
  ck('Scheduled: teachers with their sessions, or sessions flagged with no teacher email', sched + none > 0, `${sched} teachers, ${none} warnings`);
  if (sched) ck('each teacher shows the three reminders', await dlg.locator('.rm-teacher').first().locator('.gchip').count() >= 3);
  await dlg.locator('.ops-filters a', { hasText: 'Recent' }).click(); await p.waitForURL(/rt=recent/);
  const d2 = p.locator('dialog.ib-pop[open]'); await d2.waitFor();
  ck('Recent: a list of what went or didn’t (or says there’s nothing / no record)', await d2.locator('.rm-recent').count() + await d2.locator('.ops-empty').count() > 0);
  await d2.locator('button.close').click(); await p.waitForTimeout(800);
  ck('closing goes back to the inbox', await p.locator('dialog.ib-pop[open]').count() === 0 && !/rem=1/.test(p.url()), p.url());
  await p.goto(U + '/ops/teachers?view=reminders'); await p.locator('dialog.ib-pop[open] h2', { hasText: 'Teacher reminders' }).waitFor({ timeout: 20000 }).catch(() => {});
  ck('the older address opens the pop-up too', await p.locator('dialog.ib-pop[open] h2', { hasText: 'Teacher reminders' }).count() === 1);
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400);
  ck('phone: no sideways scroll', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  ck('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
