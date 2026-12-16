// The program page (/ops/programs/[id]) on one page (Dec 2026, no tabs): breadcrumb, name in Cormorant, jump links by role, count cards,
// the sessions editable straight away (title, description, faculty chips, host) with "For every session" under them, "Is it ready?" and
// Links beside them, tasks and who teaches, then Launch (the Launches wizard on this program), Circle, Recordings and Library folded
// underneath and loading only when opened; older ?tab= links open their fold; old addresses, a program not found, phone width. Mock only.
// Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const ID = 'P-ss-open-sessions', PG = `${U}/ops/programs/${ID}?view=checklist`;
let EV, PE, PT; // an upcoming single event (the Fall series is over in the mock) to launch, and a session Abha teaches: found on the index, as the mock's dates move with today
(async () => {
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const jumpOf = async p => (await p.locator('nav[aria-label="On this page"] a').allInnerTexts()).join('|');
  const p = await open(cookie);
  await p.goto(U + '/ops/programs?layout=list'); await p.waitForSelector('.pg-table');
  const hrefOf = async name => (await p.locator('.pg-name', { hasText: name }).first().getAttribute('href'));
  PE = U + await hrefOf('Practicum: sitting'); EV = decodeURIComponent(PE.split('/').pop()); PT = U + await hrefOf('Wisdom School Monthly Lecture');
  await p.goto(PG); await p.waitForSelector('.ops-tiles');
  ck('breadcrumb starts with Program Design', (await p.locator('.ops-crumb').innerText()).startsWith('Program Design'));
  ck('the name is the page title, in Cormorant', await p.locator('h1.ops-name').count() === 1 && /Cormorant/.test(await p.locator('h1.ops-name').evaluate(e => getComputedStyle(e).fontFamily)));
  ck('no tabs any more', await p.locator('nav[aria-label="Program tabs"]').count() === 0);
  ck('the director gets the Tree, Connections, Timeline and Checklist tabs and the step rail (no jump links)', await p.locator('.pd-seg a').count() === 4 && await p.locator('.pd-rail a').count() >= 6 && await p.locator('.pg-jump').count() === 0);
  ck('Program Design is the lit place in the sidebar', (await p.locator('.ops-nav a[aria-current=page]').innerText()).includes('Program Design'));
  ck('four count cards', await p.locator('.ops-tile').count() === 4);
  await p.waitForSelector('.ops-modules li', { timeout: 15000 });
  ck('the sessions are editable on arrival: a title box, a description and faculty chips per session', await p.locator('.ops-modules li input[aria-label$="module title"]').count() === 3 && await p.locator('.ops-modules li .fp').count() === 3);
  ck('"For every session" sits under the sessions, no click needed', await p.locator('section#settings #ps-Time').count() === 1);
  ck('"Is it ready?" and Links sit beside the sessions', await p.locator('.pg-side section[aria-label="Is it ready?"]').count() === 1 && await p.locator('.pg-side section[aria-label="Links"]').count() === 1);
  ck('tasks and who teaches are on the page', await p.locator('section#tasks').count() === 1 && await p.locator('section[aria-label="Faculty"]').count() === 1);
  ck('"Move, cancel or change everything about one session" is there for editors', await p.getByText('Move, cancel or change everything about one session').count() === 1);
  ck('Launch, Circle, Student emails, Landing page, Recordings and Library are folded and not loaded yet', await p.locator('details.pg-fold').count() === 6 && await p.locator('details.pg-fold[open]').count() === 0 && await p.locator('.pg-fold-body').count() === 0);

  // Edit a session right here: a faculty chip added and saved
  const li2 = p.locator('.ops-modules li').nth(1);
  await li2.locator('input[aria-label$="module title"]').fill('The breath as teacher');
  const fp = li2.locator('.fp input'); await fp.fill('Mary Reilly Nichols'); await fp.press('Enter');
  await p.locator('#modules .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('#modules .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  const g = await p.evaluate(async () => (await fetch('/api/ops/program?series=ss-open-sessions')).json());
  ck('the session saved from the page: title and faculty', g.sessions[1].values['Module Title'] === 'The breath as teacher' && g.sessions[1].values['Teachers & Hosts'] === 'Mary Reilly Nichols', JSON.stringify(g.sessions[1].values));

  // Folds open on click, and older ?tab= links open theirs
  await p.locator('details#circle > summary').click(); await p.waitForSelector('details#circle .pg-fold-body h3:has-text("Circle")', { timeout: 15000 });
  ck('Circle opens to the Circle panel', await p.locator('details#circle .pg-fold-body').count() === 1);
  await p.goto(PG + '&tab=recordings'); await p.waitForSelector('details#recordings[open] [aria-label="Replay problems"]', { timeout: 15000 });
  ck('?tab=recordings opens Recordings: only replays, not the podcast or Tarka lists', await p.locator('[aria-label="CHITHEADS"]').count() === 0 && await p.locator('[aria-label="Tarka"]').count() === 0 && await p.locator('[aria-label="Posted"]').count() === 1);
  await p.goto(PG + '&tab=library'); ck('?tab=library opens the Library listing', await p.locator('details#library[open] section[aria-label="Library listing"]').count() === 1);
  await p.goto(PG + '&tab=sessions'); ck('?tab=sessions is just the page', await p.locator('.ops-tiles').count() === 1);

  // Launch: the wizard on this program (made in the mock; nothing is scheduled or sent)
  await p.goto(PE + '?tab=launch'); await p.waitForSelector('details#launch[open] [aria-label="Launches"]', { timeout: 15000 });
  ck('Launch shows only this program (no "Coming up" list, no page header)', await p.locator('#coming-up').count() === 0 && await p.locator('.soc-head').count() === 0);
  await p.getByRole('button', { name: 'New launch' }).click(); await p.waitForSelector('text=step 1 of 4');
  const evSel = await p.locator('.em-f select').first().inputValue();
  ck('the new launch starts on one of this program\'s sessions', /^E\d+/.test(evSel), evSel);
  ck('the name is filled in with the program name', (await p.locator('.em-f input').first().inputValue()).length > 3);
  await p.getByRole('button', { name: 'Next: key dates' }).click(); await p.waitForSelector('text=step 2 of 4');
  const dates = await p.locator('input[type=date]').count(); for (let i = 0; i < dates; i++) await p.locator('input[type=date]').nth(i).fill(new Date(Date.now() + (10 + i) * 864e5).toISOString().slice(0, 10));
  await p.getByRole('button', { name: 'Next: audience' }).click(); await p.waitForSelector('text=step 3 of 4');
  await p.getByRole('button', { name: 'Next: review' }).click(); await p.waitForSelector('text=step 4 of 4');
  await p.locator('label.em-sw input').uncheck();
  await p.getByRole('button', { name: 'Create the launch' }).click(); await p.waitForURL(/tab=launch&id=L\d+/); await p.waitForSelector('details#launch [aria-label="Launch timeline"]', { timeout: 15000 });
  ck('creating the launch lands on its board inside the program', p.url().includes(`/ops/programs/${EV}`) && await p.locator('.em-tl-lane').count() >= 4);
  ck('"All launches" goes back to this program\'s Launch', (await p.locator('a', { hasText: 'All launches' }).getAttribute('href')).includes(`/ops/programs/${EV}?tab=launch`));
  await p.goto(PE); await p.waitForSelector('.pg-side section[aria-label="Launch timeline"] .em-tl', { timeout: 15000 });
  ck('the page now draws the launch timeline beside the sessions', await p.locator('.pg-side section[aria-label="Launch timeline"] .em-tl-lane').count() === 4);

  // old addresses
  await p.goto(U + `/ops/events?event=${ID}`); ck('/ops/events?event=… opens the program page', p.url().startsWith(PG));
  await p.goto(U + '/ops/programs/E002'); ck('a session ID opens its program', /\/ops\/programs\//.test(p.url()) && await p.locator('h1').count() === 1, p.url());
  await p.goto(U + '/ops/programs/nothing-here'); ck('an unknown program says so, kindly', /can’t find that program/.test(await p.locator('h1').innerText()));
  ck('no page errors (director)', !p.errs.length, p.errs.join());

  // roles
  const fl = await open(as('floss@example.com')); await fl.goto(PG); await fl.waitForSelector('.ops-tiles');
  ck('Floss (events staff) gets every part', (await jumpOf(fl)) === 'Sessions|For every session|Is it ready?|Tasks|Launch|Circle|Landing page|Recordings|Library', await jumpOf(fl));
  const ic = await open(as('ichha@example.com')); await ic.goto(PG); await ic.waitForSelector('.ops-tiles');
  ck('Ichha (support): sessions to read, Launch and Recordings; no Circle push, no Library', (await jumpOf(ic)) === 'Sessions|Is it ready?|Tasks|Launch|Recordings', await jumpOf(ic));
  ck('Ichha has no editors', await ic.getByText('Move, cancel or change').count() === 0 && await ic.locator('.ops-program').count() === 0);
  const te = await open(as('abha@example.com')); await te.goto(PT); await te.waitForSelector('.ops-tiles');
  ck('a teacher sees three cards and no folds', await te.locator('.ops-tile').count() === 3 && await te.locator('details.pg-fold').count() === 0, await jumpOf(te));
  ck('no page errors (roles)', !fl.errs.length && !ic.errs.length && !te.errs.length, [...fl.errs, ...ic.errs, ...te.errs].join());

  // phone
  const ph = await open(cookie, { width: 390, height: 800 });
  for (const tab of ['', '?tab=launch', '?tab=circle', '?tab=recordings', '?tab=library']) {
    await ph.goto(PG + tab); await ph.waitForSelector('h1.ops-name'); await ph.waitForTimeout(1200);
    ck(`phone ${tab || 'page'}: no sideways scroll`, !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  }
  await ph.goto(PG); await ph.waitForSelector('.ops-modules li', { timeout: 15000 });
  const small = await ph.evaluate(() => [...document.querySelectorAll('.pg-fold > summary, #modules .bar .chip')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 40).map(e => e.innerText));
  ck('phone: folds and save buttons are big enough to tap', small.length === 0, small.join());
  await ph.screenshot({ path: path.join(__dirname, 'out/program-page-phone.png'), fullPage: true });
  await p.goto(PG); await p.waitForSelector('.ops-modules li'); await p.screenshot({ path: path.join(__dirname, 'out/program-page.png'), fullPage: true });
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
