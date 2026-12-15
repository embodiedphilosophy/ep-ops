// The Course Library built from Ops (Dec 15 2026): a program made in Program Design gets its Course Library entry straight away; the
// program page shows it (course or space, explained; what's missing for the website, the member Library and Circle) and saves the
// choice; the entry's form has the title and course-or-space; a standalone event gets an entry, a Meditation Monday doesn't; an older
// program can make its entry from its page; the desk is Being built / Changed / Live / Off with no Circle check. Mock only.
// Fresh run.sh, `source env.sh`, then: node scripts/ops-test/course-entry.cjs
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const path = require('path');
const U = 'http://localhost:3100';
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), ...(who ? [who] : [])]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: as(), url: U }]);   // the director
  const post = (u, data) => ctx.request.post(U + u, { data }).then(async r => ({ status: r.status(), ...(await r.json().catch(() => ({}))) }));
  const p = await ctx.newPage();

  // A new program
  const made = await post('/api/ops/program', { action: 'create', name: 'Testing the Course Entry', track: 'EVENT', start: day(30), count: 3, every: 'weekly', teachers: '' });
  ck('making a program says its Course Library entry is made', made.ok && /Course Library entry is made/.test(made.message || ''), JSON.stringify(made).slice(0, 300));
  await p.goto(U + '/ops/course-library');
  const row = p.locator('.ops-course-row', { hasText: 'Testing the Course Entry' });
  ck('it is in the one Course Library list, being built first', await row.count() === 1 && (await p.locator('.ops-course-row').first().innerText()).includes('missing'));
  ck('the list can show All, Being built, Live, Changed, Off', (await p.locator('nav[aria-label="Show"] a').allInnerTexts()).map(t => t.replace(/\d+/g, '').trim()).join('|') === 'All|Being built|Live|Changed|Off');
  ck('no Check Circle button any more', await p.getByRole('button', { name: /Check Circle/ }).count() === 0);
  ck('each row says where it is (website, member Library, Circle) and how much is missing', /Website[\s\S]*Member Library[\s\S]*Circle/.test(await row.innerText()) && /missing|ready to publish/.test(await row.innerText()));
  ck('there is no separate Member Library page any more', await p.locator('nav.sf-chips a', { hasText: 'Member Library' }).count() === 0);

  // The program page
  await p.goto(U + `/ops/programs/${made.key}?tab=library`);
  const card = p.locator('section[aria-label="Library listing"]');
  await card.waitFor({ timeout: 15000 }).catch(() => {});
  ck('the program page has Course Library & Circle with the entry', /Course Library & Circle/.test(await card.innerText()) && /Being built/.test(await card.innerText()));
  ck('it explains a course and a space', /Lessons in order/.test(await card.innerText()) && /A place where members gather/.test(await card.innerText()));
  ck('it lists what’s missing for Website, Member Library and Circle', /Website/.test(await card.innerText()) && /Member Library/.test(await card.innerText()) && /Course or space/.test(await card.innerText()));
  await card.locator('input[value="course"]').check();
  await p.waitForSelector('section[aria-label="Library listing"] .hint[role=status]', { timeout: 10000 }).catch(() => {});
  const id = made.series;
  await p.goto(U + `/ops/programs/library/${id}`);
  ck('the choice is saved on the entry', await p.locator('input[name="circle_home"][value="course"]').isChecked());
  ck('the entry’s form has the title to edit', (await p.locator('section[aria-labelledby="basics"] input').first().inputValue()) === 'Testing the Course Entry');
  ck('the form shows what’s missing by area', /What’s missing[\s\S]*Website[\s\S]*Member Library[\s\S]*Circle/.test(await p.locator('main.ops').last().innerText()));
  const t = await post('/api/ops/library', { action: 'save', id, changes: { title: 'Testing the Course Entry, renamed', circle_home: 'nonsense' } });
  ck('the title saves here; a made-up course-or-space value is refused', t.offering?.title === 'Testing the Course Entry, renamed' && t.offering.circle_home === '', JSON.stringify(t.offering && { t: t.offering.title, h: t.offering.circle_home }));

  // A standalone event gets an entry; a Meditation Monday doesn't
  const ev = await post('/api/ops/event', { action: 'add', date: day(40), track: 'EVENT', name: 'A One-Day Workshop' });
  ck('a standalone event gets its entry', ev.ok && /Course Library entry is made/.test(ev.message || ''), JSON.stringify(ev).slice(0, 200));
  const mm = await post('/api/ops/event', { action: 'add', date: day(41), track: 'MM', name: 'A Monday sit' });
  ck('a single Meditation Monday doesn’t', mm.ok && !/Course Library/.test(mm.message || ''), JSON.stringify(mm).slice(0, 200));

  // An older program without an entry can make one from its page
  await p.goto(U + '/ops/schedule?view=programs&layout=list');
  const links = await p.$$eval('.pg-table a.pg-name', as => as.map(a => a.getAttribute('href')));
  let opened = false;
  for (const l of links.slice(0, 25)) {
    await p.goto(U + l + '?tab=library');
    const btn = p.getByRole('button', { name: 'Make its Course Library entry' });
    if (!(await btn.count())) continue;
    await btn.click(); await p.waitForTimeout(2500); await p.reload();
    opened = /Open the form/.test(await p.locator('section[aria-label="Library listing"]').innerText().catch(() => ''));
    break;
  }
  ck('an older program makes its entry from its page', opened);

  const gone = await ctx.request.get(U + '/api/ops/library-sync');
  ck('the hourly Circle check is gone', gone.status() === 404);
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(U + `/ops/programs/${made.key}?tab=library`);
  ck('the program page fits a phone', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
