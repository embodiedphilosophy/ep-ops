// Website › Course Library › Member Library (Dec 15 2026: the catalog is the Library's one source): the page, an item added only for
// the Library (its catalog row carries library = only and its topic), the topic order (the catalog_topics tab), the Library section
// on an entry's own page, the move off the old sheets (look first, then move), and who can't. Writes go to the mock only.
// Fresh run.sh, `source env.sh`, then: node scripts/ops-test/member-library.cjs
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
  const api = body => ctx.request.post(U + '/api/ops/library', { data: body }).then(async r => ({ status: r.status(), ...(await r.json().catch(() => ({}))) }));
  const p = await ctx.newPage(); p.on('dialog', d => d.accept());

  await p.goto(U + '/ops/course-library?view=circle-library');   // the old Member Library address lands on the one Course Library
  await p.waitForURL(u => !/circle-library/.test(String(u)), { timeout: 15000 }).catch(() => {});
  ck('the old Member Library address opens the one Course Library', (await p.locator('h1').innerText()) === 'Course Library' && (await p.locator('nav.ops-nav a[aria-current=page]').innerText()).includes('Course Library'));
  ck('the topics and Library-only items are folds under the list', await p.locator('details.ops-lib-more summary', { hasText: 'Topics in the member Library' }).count() === 1 && await p.locator('details.ops-lib-more summary', { hasText: 'only for the member Library' }).count() === 1);
  for (const d of await p.locator('details.ops-lib-more').all()) await d.evaluate(e => { e.open = true; });
  ck('before the move, the move panel shows (whichever old sheet holds the Library)', await p.locator('section[aria-label="Move the old Library sheets"]').count() === 1);

  // An item only for the Library, through the form
  await p.fill('#li-title', 'Tantra Learning Pathway');
  await p.fill('#li-library_topic', 'Tantra');
  await p.fill('#li-library_url', 'https://ss.example.org/c/tantra-pathway');
  await p.fill('#li-library_label', 'Learning pathway');
  await p.selectOption('#li-level', 'Deepening');
  await p.dblclick('form.ops-edit button[type=submit]');
  await p.waitForSelector('form.ops-edit .hint[role=status]', { timeout: 15000 }).catch(() => {});
  ck('adding says it shows in the member Library', /shows in the member Library/.test(await p.locator('form.ops-edit .hint[role=status]').innerText().catch(() => '')));
  await p.waitForTimeout(1500); await p.reload();
  ck('it is in the list, in the Library under its topic and not on the website', /Not on the website[\s\S]*Tantra/.test(await p.locator('.ops-course-row', { hasText: 'Tantra Learning Pathway' }).innerText().catch(() => '')));
  for (const d of await p.locator('details.ops-lib-more').all()) await d.evaluate(e => { e.open = true; });
  const dupe = await api({ action: 'library_add', title: 'Tantra Learning Pathway', library_topic: 'Tantra', library_url: 'https://ss.example.org/c/x' });
  ck('a double click (or the same title again) adds it once', dupe.status === 400 && /already in the Course Library/.test(dupe.error));
  const noLink = await api({ action: 'library_add', title: 'No Link Item', library_topic: 'Tantra' });
  ck('an item without a link for members is refused, in plain words', noLink.status === 400 && /Link for members/.test(noLink.error), noLink.error);

  // Topic order
  const saved = await api({ action: 'library_topics', topics: ['Tantra', 'Meditation', 'Tantra'] });
  ck('the topic order saves (each topic once)', saved.status === 200 && saved.topics.join('|') === 'Tantra|Meditation', JSON.stringify(saved));
  ck('and reads back', (await api({ action: 'get_topics' })).topics.join('|') === 'Tantra|Meditation');

  // The entry's own page: the Library section
  const id = (await api({ action: 'library_add', title: 'Season Space', library_topic: 'Seasons', library_url: 'https://ss.example.org/c/season' })).offering?.offering_id;
  await p.goto(U + `/ops/programs/library/${id}`);
  ck('an entry’s page has the In the member Library section', await p.locator('section[aria-labelledby="lib"]').count() === 1);
  ck('…a Library-only item says so above its title', /Member Library item/.test(await p.locator('main.ops').last().innerText()));
  const s = await api({ action: 'save', id, changes: { library_topic: 'Seasons & Festivals', library_level: 'Advanced', library_access: 'sadhana', library_url: 'javascript:alert(1)' } });
  ck('Library details save, and only an https link is kept', s.offering?.library_topic === 'Seasons & Festivals' && s.offering.library_level === 'Advanced' && s.offering.library_access === 'sadhana' && s.offering.library_url === '', JSON.stringify(s.offering && { u: s.offering.library_url }));

  // The move off the old sheets: look first (changes nothing), then move
  const look = await api({ action: 'library_move', apply: false });
  ck('“Show what would move” returns a plan and changes nothing', look.status === 200 && look.plan && !look.done, JSON.stringify(look).slice(0, 200));
  const before = (await api({ action: 'get_topics' })).topics.join('|');
  ck('…the topic order is untouched by looking', before === 'Tantra|Meditation');
  const moved = await api({ action: 'library_move', apply: true });
  ck('“Move them” moves the planned items and says so', moved.status === 200 && moved.done && /^Moved \d+ item/.test(moved.note), moved.note || moved.error);
  ck('…and keeps the topic order staff saved, adding new topics after it', (await api({ action: 'get_topics' })).topics.slice(0, 2).join('|') === 'Tantra|Meditation');

  // Someone who can't edit the site
  const ic = await b.newContext(); await ic.addCookies([{ name: 'ep_ops', value: as('ichha' + '@example.com'), url: U }]);
  const r = await ic.request.post(U + '/api/ops/library', { data: { action: 'library_add', title: 'X', library_topic: 'Y', library_url: 'https://ss.example.org/c/y' } });
  ck('someone who can’t edit the site can’t add', r.status() === 403);

  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(U + '/ops/course-library');
  ck('the page fits a phone', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
