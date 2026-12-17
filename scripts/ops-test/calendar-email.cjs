// Master Schedule calendar (17 Dec 2026): a promo email opens the email editor in a pop-up (programs/EmailPop.js): the formatted
// preview beside the words, edit and Save in place (mock sheet only), Close with unsaved changes asks first, Move… is still there,
// the full page link, phone width. Makes a launch first (as calendar-move.cjs does). Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim().replace(/^ep_ops=/, '');
const BASE = 'http://localhost:3100';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let confirms = 0, answer = true; p.on('dialog', d => { if (d.type() === 'confirm' && /without saving/.test(d.message())) { confirms++; return answer ? d.accept() : d.dismiss(); } d.accept(); });
  await p.goto(`${BASE}/ops/campaigns?view=launches`, { waitUntil: 'networkidle' });
  await p.locator('[aria-label="Suggested launches"] li').first().getByRole('button', { name: 'Set up' }).click(); await p.waitForSelector('text=step 1 of 4');
  await p.getByRole('button', { name: 'Next: key dates' }).click(); await p.waitForSelector('text=step 2 of 4');
  await p.getByRole('button', { name: 'Next: audience' }).click(); await p.waitForSelector('text=step 3 of 4');
  await p.getByRole('button', { name: 'Next: review' }).click(); await p.waitForSelector('text=step 4 of 4'); await p.waitForSelector('[aria-label^="Date for"]');
  const dates = await p.locator('[aria-label^="Date for"]').evaluateAll(els => els.map(e => ({ label: e.getAttribute('aria-label'), v: e.value })).filter(x => x.v));
  const em = dates.find(d => /email|promo/i.test(d.label)) || dates[0];
  await p.getByRole('button', { name: 'Create the launch' }).click(); await p.waitForURL(/launches&id=L\d+/);
  const month = em.v.slice(0, 7), item = p.locator('.sc .ev', { hasText: 'Email:' }).first();
  for (let i = 0; i < 8; i++) { await p.goto(`${BASE}/ops/schedule?cal=month&d=${month}-01`, { waitUntil: 'networkidle' }); if (await item.count()) break; await p.waitForTimeout(8000); }
  ck('a promo email is on the calendar', await item.count() > 0, month);
  await item.click();
  const pop = p.locator('dialog.em-pop[open]'); await pop.waitFor({ timeout: 10000 });
  await pop.locator('label:has-text("Subject") input').waitFor({ timeout: 15000 });
  ck('the pop-up has the editor', await pop.locator('label:has-text("Subject") input').count() === 1);
  const frame = pop.frameLocator('iframe[title="Email preview"]');
  await p.waitForTimeout(1500);
  ck('the formatted email shows', (await frame.locator('body').innerText()).trim().length > 20);
  ck('Move… is there', await pop.getByRole('button', { name: 'Move…' }).count() === 1);
  ck('the full page link', /compose-email&id=/.test(await pop.getByRole('link', { name: 'Open the full page' }).getAttribute('href') || ''));
  const subj = 'Calendar pop-up test subject';
  await pop.locator('label:has-text("Subject") input').fill(subj);
  answer = false; await pop.getByRole('button', { name: 'Close', exact: true }).click();
  ck('closing with changes asks first', confirms === 1);
  ck('…and stays open when told no', await p.locator('dialog.em-pop[open]').count() === 1);
  await pop.getByRole('button', { name: 'Save', exact: true }).click();
  await pop.getByText('Saved in Ops.').waitFor({ timeout: 15000 });
  ck('Save works in place', true);
  const log = fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
  ck('the save reached the (mock) sheet', log.includes(subj));
  answer = true; await pop.getByRole('button', { name: 'Close', exact: true }).click();
  ck('closing after saving doesn’t ask', confirms === 1);
  ck('it closes', await p.locator('dialog.em-pop[open]').count() === 0);
  ck('no page errors', !errs.length, errs.join(' | '));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${BASE}/ops/schedule?cal=month&d=${month}-01`, { waitUntil: 'networkidle' });
  const it2 = p.locator('.sc .ev', { hasText: 'Email:' }).first();
  if (await it2.count()) {
    await it2.click(); await p.locator('dialog.em-pop[open] label:has-text("Subject") input').waitFor({ timeout: 15000 });
    ck('phone: the pop-up fits the width', await p.locator('dialog.em-pop[open]').evaluate(el => el.getBoundingClientRect().width <= innerWidth));
    await p.screenshot({ path: path.join(__dirname, 'out/calendar-email-phone.png') });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
