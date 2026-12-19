// Workflows › a Teacher step's "Email the teacher" (ask ahead), in the browser on the mock: shown for Teacher steps only, a day after the due
// date refused, saved to the Workflows tab's column R (with its header), the step then says it emails the teacher, phone width.
// Fresh run.sh, then `node scripts/ops-test/teacher-asks.cjs`. Writes go to the mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', LOG = path.join(__dirname, 'out/mock.log');
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const logNow = () => fs.readFileSync(LOG, 'utf8');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const open = async vp => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const p = await open({ width: 1440, height: 1000 });
  await p.goto(U + '/ops/tasks?view=workflows&track=WSML', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: /Edit step: Members email #1/ }).click();
  ck('a step someone else does has no teacher emails', await p.getByLabel('Days before the session to ask').count() === 0);
  await p.getByRole('button', { name: 'Close' }).click();

  await p.getByRole('button', { name: /Edit step: Confirm lecture title and description/ }).click();
  const ask = p.getByLabel('Days before the session to ask');
  ck('a Teacher step offers Email the teacher', await ask.count() === 1);
  ck('blank by default, with what it does', /Leave blank for no emails/.test(await p.locator('form.wf-form').innerText()));
  await ask.fill('35');
  ck('the help says who gets them', /only the teacher named on that session/.test(await p.locator('form.wf-form').innerText()));
  await ask.fill('10');
  fs.writeFileSync(LOG, '');
  await p.getByRole('button', { name: 'Save step' }).click();
  await p.waitForTimeout(1200);
  ck('asking after it is due is refused, with a reason', /Ask earlier than it’s due/.test(await p.locator('form.wf-form').innerText()));
  ck('nothing was written', !/'Workflows'!R\d+/.test(logNow()), logNow().slice(0, 400));
  await ask.fill('35');
  await p.getByRole('button', { name: 'Save step' }).click();
  await p.waitForTimeout(2500);
  const log = logNow();
  ck('35 was written to column R', /'Workflows'!R\d+/.test(log) && /35/.test(log), log.slice(0, 600));
  ck('the column got its header', /'Workflows'!R4/.test(log) && /Ask teacher \(days before\)/.test(log));
  ck('nothing went to Task Templates', !/'Task Templates'!/.test(log));
  await p.goto(U + '/ops/tasks?view=workflows&track=WSML', { waitUntil: 'networkidle' });
  ck('the step now says it emails the teacher', /Emails the teacher 35 days before, and again on the due day/.test(await p.locator('.wf-step', { hasText: 'Confirm lecture title' }).innerText()));
  await p.screenshot({ path: path.join(__dirname, 'out/teacher-asks-desktop.png') });

  const m = await open({ width: 390, height: 844 });
  await m.goto(U + '/ops/tasks?view=workflows&track=WSML', { waitUntil: 'networkidle' });
  await m.getByRole('button', { name: /Edit step: Confirm lecture title and description/ }).click();
  const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ck('phone width: no sideways scroll', over <= 1, over);
  await m.screenshot({ path: path.join(__dirname, 'out/teacher-asks-phone.png'), fullPage: false });
  ck('no page errors', !p.errs.length && !m.errs.length, [...p.errs, ...m.errs].join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : '\nall passed');
  process.exit(bad ? 1 : 0);
})();
