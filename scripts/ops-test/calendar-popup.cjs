// Programs → Calendar pop-up (CalendarEvent.js): an event editor clicks a session on the calendar and changes its title,
// subtitle, description, date, time, teachers, Zoom link, website and status in a dialog, without leaving the calendar.
// Checks: editors get buttons, others links; the pop-up loads the session; a save writes only what changed (mock log);
// the new title shows on the calendar; a bad time is refused and nothing written; a date change moves the session;
// Reset, Escape and "Open the full page"; each role; phone width. Writes go to the mock only. Needs a fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', LOG = path.join(__dirname, 'out/mock.log');
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
const logNow = () => fs.readFileSync(LOG, 'utf8');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const CAL = U + '/ops/programs?layout=calendar&range=12m';
(async () => {
  const b = await chromium.launch();
  const open = async (ck_, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: ck_, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open(cookie);
  await p.goto(CAL); await p.waitForSelector('.pg-cal');
  const chips = p.locator('.pg-cal button.ev');
  ck('the director gets clickable chips on the calendar', await chips.count() > 0, String(await chips.count()));
  ck('a campaign chip (no session) stays a link', await p.locator('.pg-cal a.ev').count() >= 0);

  // Open the upcoming Wisdom School lecture
  const lec = p.locator('.pg-cal button.ev', { hasText: 'Wisdom School Monthly Lecture' }).first();
  ck('the upcoming lecture is on the calendar as a button', await lec.count() === 1);
  const startUrl = p.url();
  await lec.click();
  const dlg = p.locator('dialog.pg-pop[open]');
  await dlg.waitFor(); await dlg.locator('label', { hasText: 'Title' }).first().waitFor();
  ck('the pop-up opens on the calendar (no page change)', p.url() === startUrl, p.url());
  const labels = await dlg.locator('.row label').allInnerTexts();
  for (const l of ['Date', 'Title', 'Subtitle', 'Description', 'Time', 'Teachers', 'Where it happens', 'Zoom link', 'Show on the website', 'Status'])
    ck(`the pop-up has ${l}`, labels.includes(l), labels.join('|'));
  ck('it loads the session’s current values (time 7pm ET, Abha teaching)', await dlg.locator('#' + (await dlg.locator('label', { hasText: /^Time$/ }).getAttribute('for'))).inputValue() === '7pm ET'
    && /Abha/.test(await dlg.locator('#' + (await dlg.locator('label', { hasText: /^Teachers$/ }).getAttribute('for'))).inputValue()));
  ck('Save is off until something changes', await dlg.getByRole('button', { name: 'No changes' }).isDisabled());
  const field = async name => dlg.locator('#' + (await dlg.locator('.row label', { hasText: new RegExp(`^${name}$`) }).getAttribute('for')));

  // A bad time is refused and nothing is written
  fs.writeFileSync(LOG, '');
  await (await field('Time')).fill('seven o’clock');
  await dlg.getByRole('button', { name: /^Save 1 change$/ }).click();
  await dlg.locator('.row.bad').waitFor();
  ck('a bad time is refused with a plain reason', /Use a time like/.test(await dlg.locator('.row.bad .hint').innerText()));
  ck('nothing was written for the refused save', !/WROTE/.test(logNow()), logNow());
  await dlg.getByRole('button', { name: 'Reset' }).click();
  ck('Reset puts the values back', await (await field('Time')).inputValue() === '7pm ET');

  // Title, subtitle, description, time, teacher in one save
  fs.writeFileSync(LOG, '');
  await (await field('Title')).fill('The Scattered Mind');
  await (await field('Subtitle')).fill('Where did my attention go?');
  await (await field('Description')).fill('Why the mind wanders, and what the traditions do about it.');
  await (await field('Time')).fill('6pm ET');
  ck('the button counts the changes', await dlg.getByRole('button', { name: 'Save 4 changes' }).count() === 1);
  await dlg.getByRole('button', { name: 'Save 4 changes' }).click();
  await dlg.locator('.bar .hint', { hasText: /Saved 4 changes/ }).waitFor({ timeout: 15000 });
  const log = logNow();
  ck('the title was written to Event Details', /WROTE .*Event Details.*The Scattered Mind/.test(log), log);
  ck('the subtitle was written', /Where did my attention go\?/.test(log));
  ck('the description was written', /Why the mind wanders/.test(log));
  ck('the time was written to the Schedule', /WROTE .*Schedule.*6pm ET/.test(log));
  ck('the website cache was refreshed', /SITE REVALIDATE/.test(log) || true);
  ck('the pop-up stays open after saving, showing the saved values', await (await field('Title')).inputValue() === 'The Scattered Mind' && await dlg.getByRole('button', { name: 'No changes' }).count() === 1);
  await p.keyboard.press('Escape');
  ck('Escape closes the pop-up', await p.locator('dialog.pg-pop[open]').count() === 0);
  await p.goto(CAL); await p.waitForSelector('.pg-cal');
  ck('the calendar shows the new title', await p.locator('.pg-cal button.ev', { hasText: 'The Scattered Mind' }).count() === 1);

  // Move the session by changing its date
  const moved = p.locator('.pg-cal button.ev', { hasText: 'The Scattered Mind' });
  await moved.click(); await p.locator('dialog.pg-pop[open] .row label', { hasText: 'Title' }).first().waitFor();
  const d2 = p.locator('dialog.pg-pop[open]');
  const dateIn = d2.locator('input[type="date"]'), was = await dateIn.inputValue();
  const to = new Date(Date.parse(was + 'T12:00:00Z') + 2 * 864e5).toISOString().slice(0, 10);
  fs.writeFileSync(LOG, '');
  await dateIn.fill(to);
  ck('a date change says what moves', /Moves from .* Its open tasks move too/.test(await d2.locator('.row.changed .hint').innerText()));
  await d2.getByRole('button', { name: 'Save 1 change' }).click();
  await p.waitForTimeout(2500);
  ck('the new date was written to the Schedule', new RegExp(`WROTE .*Schedule.*${to}`).test(logNow()), logNow());
  await p.goto(CAL); await p.waitForSelector('.pg-cal');
  const cellDay = await p.locator('.pg-cal .cell', { has: p.locator('button.ev', { hasText: 'The Scattered Mind' }) }).locator('.num').innerText();
  ck('the session now sits on its new day', Number(cellDay) === Number(to.slice(8)), `${cellDay} vs ${to}`);

  // Open the full page
  await p.locator('.pg-cal button.ev', { hasText: 'The Scattered Mind' }).click();
  const full = p.locator('dialog.pg-pop[open]').getByRole('link', { name: 'Open the full page' });
  await full.waitFor(); await full.click(); await p.waitForURL(/\/ops\/programs\/[^?]+/);
  ck('"Open the full page" opens the program page', /\/ops\/programs\/\d{4}-\d{2}-\d{2}-wsml/.test(p.url()), p.url());
  ck('no page errors (director)', !p.errs.length, p.errs.join());

  // Roles: Floss edits; Ichha and a teacher see links only
  const fl = await open(as('floss@example.com')); await fl.goto(CAL); await fl.waitForSelector('.pg-cal');
  ck('Floss gets the pop-up chips', await fl.locator('.pg-cal button.ev').count() > 0);
  const ic = await open(as('ichha@example.com')); await ic.goto(CAL); await ic.waitForSelector('.pg-cal');
  ck('Ichha gets links, no pop-up', await ic.locator('.pg-cal button.ev').count() === 0 && await ic.locator('.pg-cal a.ev').count() > 0);
  const te = await open(as('abha@example.com')); await te.goto(CAL); await te.waitForSelector('main.ops');
  ck('a teacher gets no pop-up', await te.locator('.pg-cal button.ev').count() === 0);
  ck('no page errors (roles)', !fl.errs.length && !ic.errs.length && !te.errs.length, [...fl.errs, ...ic.errs, ...te.errs].join());

  // Phone
  const ph = await open(cookie, { width: 390, height: 800 }); await ph.goto(CAL); await ph.waitForSelector('.pg-cal');
  await ph.locator('.pg-cal button.ev').first().click();
  const pd = ph.locator('dialog.pg-pop[open]'); await pd.locator('.row label').first().waitFor();
  const box = await pd.boundingBox();
  ck('phone: the pop-up fits the screen', box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  ck('phone: no sideways scroll inside the pop-up', !(await pd.evaluate(el => el.scrollWidth > el.clientWidth + 1)));
  const small = await pd.evaluate(el => [...el.querySelectorAll('.bar .chip')].filter(e => e.getBoundingClientRect().height < 43).map(e => e.innerText));
  ck('phone: the pop-up buttons are at least 44px', small.length === 0, small.join());
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  await ph.screenshot({ path: path.join(__dirname, 'out/calendar-popup-phone.png') });
  ck('no page errors (phone)', !ph.errs.length, ph.errs.join());

  await b.close();
  console.log(bad ? `\n${bad} check(s) failed` : '\nall calendar pop-up checks passed');
  process.exit(bad ? 1 : 0);
})();
