// Programs → Calendar pop-up: "Cancel this session" (CalendarEvent.js). An editor cancels a session from the pop-up without opening
// the sheet: it asks first, writes Status Cancelled through /api/ops/event (Schedule, Change Log), the session leaves the calendar and
// shows under Program Design → Cancelled with Restore. Saying no to the question writes nothing. Phone width. Fresh run.sh; mock writes only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', LOG = path.join(__dirname, 'out/mock.log');
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const logNow = () => fs.readFileSync(LOG, 'utf8');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const month = k => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + k); return d.toISOString().slice(0, 7); };
const CALS = [0, 1, 2, 3].map(k => `${U}/ops/schedule?cal=month&d=${month(k)}-01`);
(async () => {
  const b = await chromium.launch();
  const open = async (vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open();
  const name = 'Wisdom School Monthly Lecture';
  const chip = () => p.locator('.sc button.ev', { hasText: name }).first();
  // the month that holds the lecture
  let CAL = '';
  for (const c of CALS) { await p.goto(c, { waitUntil: 'networkidle' }); if (await chip().count()) { CAL = c; break; } }
  ck('the lecture is on the calendar', !!CAL);
  await chip().click();
  const dlg = p.locator('dialog.pg-pop[open]');
  await dlg.locator('label', { hasText: 'Title' }).first().waitFor();
  const btn = dlg.getByRole('button', { name: 'Cancel this session' });
  ck('the pop-up has Cancel this session', await btn.count() === 1);

  // Saying no writes nothing
  fs.writeFileSync(LOG, '');
  p.once('dialog', d => d.dismiss());
  await btn.click(); await p.waitForTimeout(800);
  ck('saying no to the question writes nothing', !/WROTE/.test(logNow()), logNow());
  ck('the pop-up stays open after saying no', await p.locator('dialog.pg-pop[open]').count() === 1);

  // Saying yes cancels it
  fs.writeFileSync(LOG, '');
  let asked = '', told = '';
  p.on('dialog', d => { if (d.type() === 'confirm') { asked = d.message(); d.accept(); } else { told = d.message(); d.accept(); } });
  await btn.click();
  await p.waitForFunction(() => !document.querySelector('dialog.pg-pop[open]'), null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  const log = logNow();
  ck('the question says what happens and how to undo it', /comes off the calendar.*open tasks are closed.*Program Design → Cancelled/s.test(asked), asked);
  ck('Status Cancelled was written to the Schedule', /WROTE .*Schedule.*Cancelled/.test(log), log);
  ck('the change was logged to the Change Log', /Change Log/.test(log), log);
  ck('nothing was deleted from the sheet', !/DELETE|deleteDimension|CLEARED/i.test(log), log);
  ck('staff are told it was cancelled', /Cancelled/.test(told), told);
  await p.goto(CAL, { waitUntil: 'networkidle' });
  ck('it is off the calendar', await chip().count() === 0);
  await p.goto(U + '/ops/programs?show=cancelled'); await p.waitForLoadState('networkidle');
  ck('it shows under Cancelled with Restore', await p.getByText(new RegExp(name)).count() > 0 && await p.getByRole('button', { name: 'Restore' }).count() > 0);

  // Phone width: the button is there and fits
  const m = await open({ width: 390, height: 844 });
  // a session chip (tasks and emails open other pop-ups): the first whose pop-up has a Title field
  let bb = null;
  for (const c of CALS) {
    await m.goto(c, { waitUntil: 'networkidle' });
    const chips = m.locator('.sc button.ev'), n = Math.min(await chips.count(), 12);
    for (let i = 0; i < n && !bb; i++) {
      await chips.nth(i).click().catch(() => {});
      const d = m.locator('dialog.pg-pop[open]');
      if (await d.locator('label', { hasText: /^Title$/ }).first().waitFor({ timeout: 4000 }).then(() => true, () => false)) {
        bb = await d.getByRole('button', { name: 'Cancel this session' }).boundingBox({ timeout: 3000 }).catch(() => null);
      }
      await m.keyboard.press('Escape').catch(() => {});
    }
    if (bb) break;
  }
  ck('phone: Cancel this session fits on screen', bb && bb.x >= 0 && bb.x + bb.width <= 390, bb);
  ck('no page errors', !p.errs.length && !m.errs.length, [...p.errs, ...m.errs]);
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
