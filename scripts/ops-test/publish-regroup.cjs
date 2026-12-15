// Dec 2026, Publish regrouped: Social is social only (calendar, review, compose, This Week at EP, library, published); YouTube and The
// Scaffolding are their own places; Programs gains Launch emails (by launch, email calendar, the email editor) and Student reminders (a rule
// that is off or has no audience shows "Won't send" with a way to fix it); Teachers gains Reminders (each session's three teacher reminders,
// and sessions with no teacher email). The older addresses, roles, phone width. Nothing is saved or sent. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
(async () => {
  const b = await chromium.launch();
  const as = async (v, vp = { width: 1360, height: 900 }) => { const c = await b.newContext({ viewport: vp }); await c.addCookies([{ name: 'ep_ops', value: v, url: U }]); const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const tabs = async (p, place) => (await p.locator(`nav[aria-label="${place} views"] a`).allInnerTexts()).join('|');
  const side = async p => (await p.locator('.ops-nav a').allInnerTexts()).map(x => x.replace(/\s*\d+$/, '').trim());
  const p = await as(DIRECTOR);

  // Social
  await p.goto(U + '/ops/publish'); await p.waitForSelector('.soc-weekgrid');
  ck('the sidebar says Social, YouTube and Scaffolding, not Publish', (s => s.includes('Social') && s.includes('YouTube') && s.includes('Scaffolding') && !s.includes('Publish'))(await side(p)));
  ck('Social opens on Calendar; Compose is a popup, not a tab', (await tabs(p, 'publish')) === 'Calendar|Review and approve|This Week at EP|Library|Published|Settings');
  ck('the Social calendar is the full social calendar (five views, day categories, drafts tray)', await p.locator('.soc-seg button').count() === 5 && await p.locator('[aria-label="Day categories"]').count() === 1 && await p.locator('.soc-tray').count() === 1);
  await p.locator('a.soc-btn.primary', { hasText: 'New post' }).click(); await p.waitForSelector('[role=dialog] .cmp-cols');
  ck('New post opens the composer as a popup over the calendar', await p.locator('.soc-weekgrid').count() === 1 && /view=compose/.test(p.url()) && await p.locator('.pub-kinds').count() === 0);
  await p.locator('[role=dialog] button[aria-label=Close]').click(); await p.waitForTimeout(400);
  ck('closing it leaves the calendar where it was', await p.locator('[role=dialog]').count() === 0 && new URL(p.url()).search === '');
  await p.goto(U + '/ops/publish?view=compose'); await p.waitForSelector('[role=dialog] .cmp-cols');
  ck('the Compose address opens the popup over the calendar', await p.locator('.soc-weekgrid').count() === 1);
  await p.goto(U + '/ops/publish?view=compose&type=Practice&date=2026-12-09'); await p.waitForSelector('[role=dialog] .cmp-cols');
  ck('the composer’s own type= and date= still seed a new post', await p.locator('#c-pillar').inputValue() === 'Practice' && await p.locator('#c-publish_date').inputValue() === '2026-12-09');
  await p.goto(U + '/ops/publish?view=this-week'); ck('This Week at EP sits in Social', /This Week at EP/.test(await p.locator('main.ops').innerText()));
  for (const box of await p.locator('input[aria-label^="Include "]:checked').all()) await box.uncheck().catch(() => {});
  await p.waitForSelector('.tw-strip img', { timeout: 15000 }).catch(() => {});
  ck('This Week at EP shows the template even with no event ticked', await p.locator('.tw-strip img').count() >= 1);

  // YouTube and The Scaffolding
  await p.goto(U + '/ops/youtube'); await p.waitForSelector('nav[aria-label=YouTube]');
  ck('YouTube is its own place with its four lists', await p.locator('nav[aria-label=YouTube] a').count() === 4 && (await p.locator('nav[aria-label=YouTube] a').first().getAttribute('href')).startsWith('/ops/youtube?tab='));
  await p.goto(U + '/ops/publish?view=video&tab=review'); ck('the older Video address lands on YouTube, tab kept', new URL(p.url()).pathname === '/ops/youtube' && p.url().includes('tab=review'));
  await p.goto(U + '/ops/youtube?view=cut'); await p.waitForSelector('.pub-compose.k-video'); ck('a cut opens inside YouTube', /video cut/i.test(await p.locator('h1').innerText()));
  await p.goto(U + '/ops/scaffolding'); await p.waitForSelector('[aria-label=Issues]');
  ck('The Scaffolding is its own place, listing the issues', /Scaffolding/.test(await p.locator('h1').first().innerText()));
  const write = p.locator('[aria-label=Issues] a.soc-btn').first();
  if (await write.count()) { await write.click(); await p.waitForSelector('[aria-label="Free video"]');
    ck('an issue opens inside The Scaffolding', new URL(p.url()).pathname === '/ops/scaffolding' && p.url().includes('date='));
    ck('the free video points to YouTube › Published', await p.locator('[aria-label="Free video"] a[href="/ops/youtube?tab=published"]').count() === 1); }
  await p.goto(U + '/ops/publish?view=newsletter'); ck('the older Newsletter address lands on The Scaffolding', new URL(p.url()).pathname === '/ops/scaffolding');

  // Programs › Launch emails and Student reminders
  await p.goto(U + '/ops/programs?view=emails'); await p.waitForSelector('nav.ops-parts');
  const pt = await tabs(p, 'programs');
  ck('Programs shows Launches and Delivery checks, and no hidden view', pt.includes('Launches') && pt.includes('Delivery checks') && !/Kit|Email calendar|This week|Promo emails/.test(pt));
  ck('Launches: its parts are Launches, Promo emails and Email calendar', (await p.locator('nav.ops-parts a').allInnerTexts()).join('|') === 'Launches|Promo emails|Email calendar');
  ck('Launch emails lists the promo emails by launch', /Promo emails/.test(await p.locator('main.ops').innerText()) && !/The Weekly Scaffolding/.test(await p.locator('main.ops').innerText()));
  await p.goto(U + '/ops/publish?view=promo'); ck('the older Promo emails address lands on Launch emails', p.url().includes('/ops/programs') && p.url().includes('view=emails'));
  await p.goto(U + '/ops/programs?view=email-calendar'); await p.waitForSelector('.em-grid');
  ck('the email calendar (drag to move) is under Launch emails', await p.locator('nav.ops-parts a[aria-current=page]').innerText() === 'Email calendar');
  await p.goto(U + '/ops/publish?show=email'); await p.waitForSelector('.em-grid'); ck('the older Email calendar address lands there', p.url().includes('view=email-calendar'));
  await p.goto(U + '/ops/publish?view=compose&kind=email&date=2026-12-09'); await p.waitForSelector('.em-edit');
  ck('the email editor opens in Programs, ?date= kept', new URL(p.url()).pathname === '/ops/programs' && await p.locator('input[type=date]').first().inputValue() === '2026-12-09');
  ck('the email editor still saves only with a subject (Save disabled)', await p.getByRole('button', { name: 'Save', exact: true }).isDisabled());
  await p.goto(U + '/ops/programs?view=reminders'); await p.waitForSelector('[aria-label="Handled elsewhere"]');
  ck('Student reminders reads the sends and links to the rules', await p.locator('a[href="/ops/settings?view=templates&s=reminders"]').count() >= 1);
  const skipped = await p.locator('.gchip.bad', { hasText: 'Won’t send' }).count(), fixes = await p.locator('a.soc-btn', { hasText: 'Fix the rule' }).count();
  ck('a send that won’t go shows red with a Fix the rule button', skipped === fixes);
  ck('Teacher reminders link to Teachers › Reminders', await p.locator('a[href="/ops/teachers?view=reminders"]').count() === 1);

  // Teachers › Reminders
  await p.goto(U + '/ops/teachers?view=reminders'); await p.waitForSelector('.ops-tiles');
  ck('Teachers has a Reminders view', (await tabs(p, 'teachers')).includes('Reminders'));
  const txt = await p.locator('main.ops').innerText();
  ck('it shows the three reminders for each teacher of a session', /A week before:/.test(txt) && /The day before:/.test(txt) && /The day of:/.test(txt));
  ck('without the database it says it can show what is due but not what was sent', /can show what is due but not what was sent/.test(txt));
  await p.goto(U + '/ops/teachers?view=reminders&problems=1'); await p.waitForSelector('.ops-tiles'); ck('only-problems filter loads', true);

  // roles
  const fl = await as(cookie('floss@example.com')); await fl.goto(U + '/ops/publish'); await fl.waitForSelector('.soc-weekgrid');
  ck('Floss sees Social and Scaffolding but no YouTube', (s => s.includes('Social') && s.includes('Scaffolding') && !s.includes('YouTube'))(await side(fl)));
  const te = await as(cookie('abha@example.com')); await te.goto(U + '/ops/scaffolding'); ck('a teacher is sent away from The Scaffolding', !new URL(te.url()).pathname.startsWith('/ops/scaffolding'));

  // phone
  const ph = await as(DIRECTOR, { width: 390, height: 800 });
  for (const u of ['/ops/publish', '/ops/youtube', '/ops/scaffolding', '/ops/programs?view=emails', '/ops/programs?view=reminders', '/ops/teachers?view=reminders']) {
    await ph.goto(U + u); await ph.waitForTimeout(900);
    ck(`phone ${u}: no sideways page scroll`, !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  }
  await ph.goto(U + '/ops/teachers?view=reminders'); await ph.screenshot({ path: __dirname + '/out/teacher-reminders-phone.png', fullPage: true });
  ck('no page errors', [p, fl, ph].every(z => !z.errs.length));
  if (bad) [p, fl, ph].forEach(z => z.errs.forEach(e => console.log('  page error:', e)));
  await b.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
