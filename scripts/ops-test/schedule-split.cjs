// Programming split (Dec 15 2026): Master Schedule (Calendar first, Programs, All Sessions; no Year), Program Design (Needs filling in,
// Student reminders, Retreat bookings; replays are a notice on Today), Teacher reminders under Teacher Outreach, and the Website group (Course Library, Landing
// Pages). Older addresses land in the new places. Fresh run.sh, `source env.sh`, then: node scripts/ops-test/schedule-split.cjs
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const path = require('path');
const U = 'http://localhost:3100';
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), ...(who ? [who] : [])]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: as(), url: U }]);   // the director
  const p = await ctx.newPage();
  const tabs = async () => (await p.locator('nav[aria-label$=" views"] a').allInnerTexts()).join('|');

  await p.goto(U + '/ops/schedule');
  const cats = await p.$$eval('.ops-nav-cat', ds => ds.map(d => `${d.querySelector('summary').textContent.trim()}: ${[...d.querySelectorAll('.ops-nav-cat-items a')].map(a => a.textContent.trim()).join(', ')}`));
  ck('sidebar: Programming has Calendar, Program Design, Teacher Outreach', cats.some(c => /^Programming: Calendar, Program Design, Teacher Outreach$/.test(c)), cats.join(' / '));
  ck('sidebar: Support has Customer Service, Tech Issues, Mentorship, Retreat Bookings', cats.some(c => /^Support: Customer Service, Tech Issues, Mentorship, Retreat Bookings$/.test(c)), cats.join(' / '));
  ck('sidebar: Website has Course Library and Landing Pages', cats.some(c => /^Website: Course Library, Landing Pages$/.test(c)), cats.join(' / '));
  ck('Master Schedule tabs: Calendar, Programs, All Sessions', (await tabs()) === 'Calendar|Programs|All Sessions', await tabs());
  ck('it opens on the month calendars', (await p.locator('.pg-month').count()) > 0 && (await p.locator('h1').innerText()) === 'Calendar');
  ck('no Year view anywhere on it', !/\bYear\b/.test(await p.locator('nav').allInnerTexts().then(x => x.join(' '))));
  await p.goto(U + '/ops/schedule?view=programs'); ck('Programs tab: every program', (await p.locator('.ol-item, .pg-table').count()) > 0);
  await p.goto(U + '/ops/schedule?view=sessions'); ck('All Sessions tab: session by session', (await p.locator('.ol-item, .pg-table').count()) > 0);

  await p.goto(U + '/ops/programs');
  ck('Program Design has no tab row (Dec 17 2026)', (await tabs()) === '', await tabs());
  ck('it opens on Needs filling in', (await p.locator('h1').innerText()) === 'Needs filling in');
  const rows = await p.locator('.pg-table tbody tr:not(.pg-group)').allInnerTexts();
  ck('every program listed is missing something', rows.length > 0 && rows.every(r => /Missing/.test(r)), `${rows.length} rows`);

  await p.goto(U + '/ops/teachers?view=reminders');
  ck('Teacher reminders is a Teacher Outreach tab', /Teacher reminders/.test(await tabs()) && (await p.locator('h1').innerText()) === 'Teacher reminders' && p.url().includes('/ops/teachers'));
  await p.goto(U + '/ops/course-library'); ck('Course Library opens', (await p.locator('nav.ops-nav a[aria-current=page]').innerText()).includes('Course Library'));
  await p.goto(U + '/ops/landing-pages'); ck('Landing Pages opens', (await p.locator('h1').innerText()) === 'Landing pages');

  // Older addresses
  for (const [from, to] of [['/ops/programs?layout=year', '/ops/schedule'], ['/ops/programs?layout=calendar&program=wisdom', '/ops/schedule?program=wisdom&view=calendar'], ['/ops/programs?layout=sessions', '/ops/schedule?view=sessions'],
    ['/ops/programs?view=library&tab=new', '/ops/course-library?tab=new&view=library'], ['/ops/programs?view=landing', '/ops/landing-pages?view=landing'], ['/ops/programs?view=teacher-reminders&problems=1', '/ops/teachers?problems=1&view=reminders'], ['/ops/library', '/ops/course-library']]) {
    await p.goto(U + from); await p.waitForURL(u => new URL(u).pathname === new URL(to, U).pathname, { timeout: 15000 }).catch(() => {});   // these land while the page loads
    const want = new URL(to, U), got = new URL(p.url());
    ck(`${from} goes to ${want.pathname}`, got.pathname === want.pathname && [...want.searchParams].every(([k, v]) => got.searchParams.get(k) === v), p.url());
  }

  // A teacher: only the Master Schedule, with their own sessions; Program Design sends them there
  const t = await b.newContext(); await t.addCookies([{ name: 'ep_ops', value: as('abha' + '@example.com'), url: U }]);
  const tp = await t.newPage(); await tp.goto(U + '/ops/programs'); await tp.waitForURL(/\/ops\/schedule/, { timeout: 15000 }).catch(() => {});
  ck('a teacher opening Program Design lands on the Master Schedule', tp.url().includes('/ops/schedule'), tp.url());
  ck('a teacher has no Program Design or Website in the sidebar', !/Program Design|Course Library|Landing Pages/.test(await tp.locator('.ops-nav').textContent()));

  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(U + '/ops/schedule');
  ck('Master Schedule fits a phone', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
