// Master Schedule calendar (17 Dec 2026): every item opens a pop-up, and an item that needs something carries a ! whose
// pop-up says what (the "N things on the Calendar look off" list is gone from the calendar). Checks: no list; no plain
// links left among the items; a ! item's pop-up lists what it needs; a task opens the task pop-up (Mark done goes to the
// mock); a meeting opens with the Google Calendar button; a launch date opens; Escape closes; phone width. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const CAL = U + '/ops/schedule?cal=month';
(async () => {
  const b = await chromium.launch();
  const open = async vp => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open({ width: 1360, height: 1000 });
  // this month, next month, and the months the practice meetings (mock: October 2026) and launch (Feb 2027) fall in
  const months = ['', '&d=' + new Date(Date.now() + 31 * 864e5).toISOString().slice(0, 10), '&d=2026-10-14', '&d=2027-02-01'];
  await p.goto(CAL); await p.waitForSelector('.sc-month');
  ck('the "look off" list is not on the calendar', await p.locator('.ops-sheetchecks').count() === 0);
  ck('no item is a plain link any more', await p.locator('.sc-month a.ev').count() === 0, String(await p.locator('.sc-month a.ev').count()));
  ck('items are buttons', await p.locator('.sc-month button.ev').count() > 0);
  const dlg = p.locator('dialog[open]');
  const tryOpen = async (sel, test, name) => {
    for (const m of months) {
      await p.goto(CAL + m); await p.waitForSelector('.sc-month');
      const it = p.locator(sel).first();
      if (!(await it.count())) continue;
      await it.click(); await dlg.waitFor({ timeout: 8000 });
      const ok = await test(); await p.keyboard.press('Escape');
      ck(name, ok); ck(`${name}: Escape closes it`, await dlg.count() === 0); return;
    }
    console.log('skip', name, '(none in the practice data)');
  };
  // A ! somewhere this month or next
  let bangs = 0; for (const m of months) { await p.goto(CAL + m); await p.waitForSelector('.sc-month'); bangs += await p.locator('.sc-month .sc-bang').count(); }
  ck('at least one item carries a !', bangs > 0, String(bangs));
  await tryOpen('.sc-month button.ev.warn', async () => (await dlg.locator('.sc-warn li').count()) > 0, 'a ! item’s pop-up says what it needs');
  await tryOpen('.sc-month button.ev.L-tasks', async () => (await dlg.getByRole('button', { name: 'Mark done' }).count()) === 1 && (await dlg.locator('.ops-act').count()) === 1, 'a task opens with Mark done and its actions');
  await tryOpen('.sc-month button.ev.L-meetings', async () => (await dlg.getByText('Change it in Google Calendar').count()) === 1, 'a meeting opens with the Google Calendar button');
  await tryOpen('.sc-month button.ev.L-launches', async () => (await dlg.locator('h3').count()) >= 1, 'a launch item opens');
  // Mark a task done (mock only)
  await p.goto(CAL); await p.waitForSelector('.sc-month');
  const task = p.locator('.sc-month button.ev.L-tasks').first();
  if (await task.count()) {
    await task.click(); await dlg.waitFor();
    const r = p.waitForResponse(x => x.url().includes('/api/ops/complete'));
    await dlg.getByRole('button', { name: 'Mark done' }).click();
    const res = await r; ck('Mark done saves the task', res.status() < 500, String(res.status()));
  }
  ck('no page errors', p.errs.length === 0, p.errs.join(' | '));
  // Phone
  const ph = await open({ width: 390, height: 844 });
  await ph.goto(CAL); await ph.waitForSelector('.sc-month');
  const over = await ph.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ck('phone: no sideways scroll on the page', !over);
  const any = ph.locator('.sc-month button.ev').first();
  if (await any.count()) { await any.click(); const d = ph.locator('dialog[open]'); await d.waitFor(); const w = await d.evaluate(e => e.getBoundingClientRect().width); ck('phone: the pop-up fits', w <= 390, String(w)); }
  await ph.screenshot({ path: path.join(__dirname, 'out/calendar-items-phone.png') });
  await p.goto(CAL); await p.waitForSelector('.sc-month'); await p.screenshot({ path: path.join(__dirname, 'out/calendar-items.png') });
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
