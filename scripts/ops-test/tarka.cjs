// Tarka › Republishing (design: the "Tarka Republishing desk" canvas), against the tarka mock (:4558) and the main mock's research model.
// Archive: import from the old site in the old theme's shape (cards in <main>, no <article>; listings incl. page 2, two categories, the -2 repost, podcast hidden by default), filters with counts,
// full-text search, the drawer, Not for reuse needs a reason. Queue: prep, the checklist gates Push, Push makes a private draft with the
// images uploaded (mock log). In Substack → Republished by the daily check. Posts from before Ops: matches offered, marked only on a yes.
// Discover: no scan before the vision is written, Scan now (a link no search returned is dropped), dismiss needs a reason, ask permission,
// a yes needs the written OK, queue (body fetched), Copy for Substack, "It's in Substack", matched live by title.
// Access: the Tarka role and directors only (Stephanie and Ichha, without it, are out). Phone width. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const { execSync } = require('child_process');
const fs = require('fs');
const O = __dirname + '/out', APP = 'http://localhost:3100', TM = 'http://localhost:4558';
const ck = e => execSync(`node ${__dirname}/cookie.mjs ${e || ''}`, { env: { ...process.env, OPS_SECRET: fs.readFileSync(O + '/ops_secret', 'utf8').trim() } }).toString().trim();
const tlog = () => fs.readFileSync(O + '/tarka-mock.log', 'utf8');
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
const DIRECTOR = '';   // cookie.mjs's default sign-in: the director
const ex = n => `${n.toLowerCase()}@example.com`;   // the mock Team tab's addresses

(async () => {
  const b = await chromium.launch(), errs = [];
  const mk = async (email, w = 1440, h = 1300) => {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP });
    await c.addCookies([{ name: 'ep_ops', value: ck(email), domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p;
  };
  const api = (p, body) => p.evaluate(b => fetch('/api/ops/tarka', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json()), body);
  const p = await mk(DIRECTOR);

  // ---------- Archive and the import
  await p.goto(`${APP}/ops/tarka`, { waitUntil: 'networkidle' });
  t('the Tarka place is in the sidebar and opens on Archive', /Tarka/.test(await p.locator('.ops-side').innerText()) && /Archive/.test(await p.locator('.ops-placetabs').innerText()));
  t('before the import: a plain note and the import button', /haven’t been imported yet/.test(await p.locator('.tk').innerText()) && await p.locator('button:text-is("Import from the old site")').count() === 1);
  await p.locator('button:text-is("Import from the old site")').click();
  await p.waitForSelector('text=/Done: \\d+ articles read/', { timeout: 30000 });
  const done = await p.locator('.tk-msg').first().innerText();
  t('import: 8 articles read, 1 possible repost', /Done: 8 articles read \(8 new\)/.test(done) && /1 possible repost/.test(done), done);
  await p.waitForTimeout(800);
  t('list hides the podcast post by default: 7 articles', /^7 articles/.test((await p.locator('.tk-bar .sub').nth(1).innerText()).trim()), await p.locator('.tk-bar .sub').nth(1).innerText());
  const cats = await p.locator('.tk-filters fieldset').nth(1).innerText();
  t('category counts (Yoga Philosophy 5, Dharma Studies 2: one article is in both)', /Yoga Philosophy\s*5/.test(cats) && /Dharma Studies\s*2/.test(cats) && /Podcast/.test(cats), cats.replace(/\n/g, ' '));
  t('the repost and the missing image are flagged', await p.locator('.tk-flag:text-is("Possible repost")').count() === 1 && await p.locator('.tk-flag:text-is("No image")').count() === 1);
  await p.locator('.tk-filters label.chk', { hasText: 'Podcast' }).locator('input').check(); await p.waitForTimeout(800);
  t('ticking Podcast shows it', await p.locator('.tk-rows button.r', { hasText: 'CHITHEADS Episode 42' }).count() === 1);
  await p.fill('.tk-filters input[type=search]', 'nyāya'); await p.waitForTimeout(900);
  t('full-text search runs on the server', await p.locator('.tk-rows button.r').count() === 1 && /Shape of Doubt/.test(await p.locator('.tk-rows').innerText()));
  await p.fill('.tk-filters input[type=search]', ''); await p.waitForTimeout(900);
  await p.locator('.tk-rows button.r', { hasText: 'The Heart of Recognition' }).click(); await p.waitForTimeout(800);
  const dr = await p.locator('.tk-side').innerText();
  t('drawer: author, date, tags, first lines, history', /Jacob Kyle/.test(dr) && /2019/.test(dr) && /Pratyabhijñā/.test(dr) && /The opening of/.test(dr) && /Imported from the archive/.test(dr));
  t('the old theme’s sidebar and related posts are left out; tags lose their #', !/Sidebar promo|Related:/.test(dr) && !/#Pratyabhijñā/.test(dr));
  await p.locator('.tk-side button:text-is("Not for reuse…")').click();
  await p.locator('.tk-side button:text-is("Mark not for reuse")').click(); await p.waitForTimeout(500);
  t('Not for reuse needs a reason', /Say why/.test(await p.locator('.tk-side').innerText()));
  await p.locator('.tk-side button:text-is("Cancel")').click();
  await p.locator('.tk-side button:text-is("Add to queue")').click(); await p.waitForTimeout(900);
  t('Add to queue: the article is Queued', /Queued/.test(await p.locator('.tk-side').innerText()) && /Prepare in the queue/.test(await p.locator('.tk-side').innerText()));
  await p.screenshot({ path: O + '/tarka-archive.png', fullPage: true });

  // ---------- Queue and Push
  await p.goto(`${APP}/ops/tarka?view=queue`, { waitUntil: 'networkidle' }); await p.waitForTimeout(900);
  t('the queued piece opens in the prep view with the credit line written', /This essay was first published by Embodied Philosophy in March 2019\./.test(await p.inputValue('.tk-prep label.fld:has-text("Republication note") input')));
  t('Push is off until the checklist is ticked', await p.locator('button:text-is("Push to Substack draft")').isDisabled());
  await p.fill('.tk-prep label.fld:has-text("Subtitle") input', 'On Kṣemarāja’s little book');
  await p.fill('.tk-prep label.fld:has-text("Author bio") textarea', 'Jacob Kyle is the founding director of Embodied Philosophy.');
  for (const l of ['Body cleaned', 'Images checked', 'Credit line in', 'Author told']) await p.locator('.tk-checks label', { hasText: l }).locator('input').check();
  t('no permission line for an archive article', await p.locator('.tk-checks label', { hasText: 'Permission on file' }).count() === 0);
  await p.locator('.tk-body').click(); await p.keyboard.press('End'); await p.keyboard.type(' An added sentence.');
  await p.locator('.tk-prep button:text-is("Save")').click(); await p.waitForTimeout(800);
  t('saved', /Saved\./.test(await p.locator('.tk-prep').innerText()));
  const popup = p.context().waitForEvent('page', { timeout: 8000 }).catch(() => null);
  await p.locator('button:text-is("Push to Substack draft")').click();
  const pop = await popup; await p.waitForTimeout(1200);
  const L = tlog();
  t('Push made a private draft at the Substack mock', /SUBSTACK DRAFT 9001 title=The Heart of Recognition audience=everyone cover=yes/.test(L), (L.match(/SUBSTACK DRAFT.*/) || [''])[0]);
  t('the draft has paragraphs, a picture, a quote; archive images were uploaded first', /nodes=.*paragraph/.test(L) && /captionedImage/.test(L) && /blockquote/.test(L) && /archiveImages=no/.test(L) && /SUBSTACK IMAGE png/.test(L));
  t('the draft opened in Substack in a new tab', !!pop && /\/publish\/post\/9001/.test(pop.url()), pop && pop.url());
  if (pop) await pop.close();
  const drafts = await (await fetch(`${TM}/__drafts`)).json();
  const doc = JSON.stringify(drafts[0]?.doc || {});
  t('draft: the republication note first, the bio last, the edit kept', /first published by Embodied Philosophy/.test(JSON.stringify(drafts[0].doc.content[0])) && /founding director/.test(JSON.stringify(drafts[0].doc.content.at(-1))) && /An added sentence/.test(doc));

  // ---------- In Substack → Republished
  await p.goto(`${APP}/ops/tarka?view=substack`, { waitUntil: 'networkidle' }); await p.waitForTimeout(700);
  t('In Substack lists the draft with Open in Substack', /The Heart of Recognition/.test(await p.locator('.tk-table').innerText()) && await p.locator('a:text-is("Open in Substack ↗")').count() === 1);
  await fetch(`${TM}/__publish?id=9001`, { method: 'POST' });
  await p.locator('button:text-is("Check Substack now")').click(); await p.waitForTimeout(1200);
  t('Check Substack now: the live draft moves to Republished', /1 went live/.test(await p.locator('.tk').innerText()));
  await p.goto(`${APP}/ops/tarka?view=republished`, { waitUntil: 'networkidle' }); await p.waitForTimeout(700);
  t('Republished: the record and the counts', /The Heart of Recognition/.test(await p.locator('.tk-table').last().innerText()) && /1\s*republished in all/.test(await p.locator('.ops-tiles').innerText()));
  // posts from before Ops: the check above also looked for them
  const past = p.locator('section[aria-label="Already on Substack"]');
  const pt = await past.innerText();
  t('before-Ops posts: exact and close titles offered, the unrelated post not', /Tantra & the Body/.test(pt) && /Breath and Attention: A Practice Note/.test(pt) && /Shape of Doubt/.test(pt) && !/Notes from the editor/.test(pt), pt.replace(/\n/g, ' ').slice(0, 300));
  t('nothing is marked before a person says yes', /1\s*republished in all/.test(await p.locator('.ops-tiles').innerText()));
  await past.locator('tr', { hasText: 'Tantra & the Body' }).locator('button:text-is("Yes, same piece")').click(); await p.waitForTimeout(1000);
  await past.locator('tr', { hasText: 'Shape of Doubt' }).locator('button:text-is("Not a match")').click(); await p.waitForTimeout(1000);
  t('a yes marks it republished with the post’s link', /Tantra & the Body/.test(await p.locator('.tk-table').last().innerText()) && /before Ops/.test(await p.locator('.tk-table').last().innerText()));
  await past.locator('button:text-is("Look for matches now")').click(); await p.waitForTimeout(1500);
  const pt2 = await past.innerText();
  t('looking again: the yes and the no stay decided, the close one still waits', !/Shape of Doubt/.test(pt2) && /Breath and Attention: A Practice Note/.test(pt2) && /Read 5 posts/.test(pt2), pt2.replace(/\n/g, ' ').slice(0, 300));
  const pieceT = (await p.evaluate(() => fetch('/api/ops/tarka?view=republished').then(r => r.json()))).rows.find(r => /Tantra/.test(r.title));
  t('…with the Substack link and date, and a line in its history', pieceT && /old-500/.test(pieceT.substack_url) && /^2025-03-01/.test(pieceT.published_at));
  await p.goto(`${APP}/ops/tarka`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  t('a republished article leaves Archive’s default list', await p.locator('.tk-rows button.r', { hasText: 'The Heart of Recognition' }).count() === 0);

  // ---------- Discover
  await p.goto(`${APP}/ops/tarka?view=discover`, { waitUntil: 'networkidle' }); await p.waitForTimeout(700);
  t('no vision yet: Scan now is off and says why', await p.locator('button:text-is("Scan now")').isDisabled() && /waits until that’s written/.test(await p.locator('.tk').innerText()));
  await p.goto(`${APP}/ops/tarka?view=setup`, { waitUntil: 'networkidle' });
  await p.fill('textarea[aria-label="Editorial vision"]', 'Tarka republishes close readings of Indian philosophical texts, written for practitioners.');
  await p.fill('textarea[aria-label="Sources to watch"]', 'The Contemplative Review\nOpen Dharma Notes');
  await p.locator('.tk-panel button:text-is("Save")').click(); await p.waitForTimeout(600);
  t('Setup saves the vision and sources', /Saved\./.test(await p.locator('.tk').innerText()));
  await p.locator('button:text-is("Check the connection")').click(); await p.waitForTimeout(800);
  t('the Substack connection checks out', /Signed in to localhost:4558/.test(await p.locator('.tk').innerText()));
  await p.goto(`${APP}/ops/tarka?view=discover`, { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.locator('button:text-is("Scan now")').click();
  await p.waitForSelector('text=/Scan done/', { timeout: 30000 }); await p.waitForTimeout(800);
  const sc = await p.locator('.tk').innerText();
  t('Scan now: two new candidates; the link no search returned is dropped', /Scan done: 2 new candidates \(1 already known/.test(sc) && !/Not a real result/.test(sc), (sc.match(/Scan done.*/) || [''])[0]);
  t('cards: fit score, why it fits, licence', /91/.test(sc) && /Why it fits/.test(sc) && /CC BY 4.0/.test(sc) && /No licence stated/.test(sc));
  t('the scan was given the vision and the search tool', /ANTHROPIC TARKA SCAN vision=yes dismissed=no search=yes/.test(tlog()));
  const card = name => p.locator('.tk-card', { hasText: name });
  // CC BY: can go straight to the queue
  t('a CC BY essay can be queued without asking', await card('Open Commons').locator('button:text-is("Add to queue")').count() === 1 && await card('Open Commons').locator('button:text-is("Ask permission")').count() === 0);
  await card('Open Commons').locator('button:text-is("Dismiss")').click();
  await p.waitForTimeout(300);
  t('Dismiss needs a reason (the button waits for one)', await card('Open Commons').locator('.foot button:text-is("Dismiss")').isDisabled());
  await card('Open Commons').locator('.tk-reasons button:text-is("Too light")').click();
  await card('Open Commons').locator('.foot button:text-is("Dismiss")').click(); await p.waitForTimeout(900);
  t('dismissed: gone from the default list', await card('Open Commons').count() === 0);
  // ask permission
  await card('Silence and Speech').locator('button:text-is("Shortlist")').click(); await p.waitForTimeout(700);
  await card('Silence and Speech').locator('button:text-is("Ask permission")').click(); await p.waitForTimeout(700);
  const body = await card('Silence and Speech').locator('textarea').inputValue();
  t('the permission email is written for this essay and keeps the author’s rights', /Dear Mira/.test(body) && /Silence and Speech in the Spanda Tradition/.test(body) && /You keep all rights/.test(body));
  t('Open in my email is a mailto link', /^mailto:/.test(await card('Silence and Speech').locator('a:text-is("Open in my email")').getAttribute('href')));
  await card('Silence and Speech').locator('button:text-is("I’ve sent it")').click(); await p.waitForTimeout(800);
  t('Permission asked', /Permission asked/.test(await card('Silence and Speech').innerText()));
  t('no queue before a yes', (await api(p, { action: 'queue', id: (await (await p.evaluate(() => fetch('/api/ops/tarka?view=discover').then(r => r.json()))).rows.find(r => /Silence/.test(r.title))).id })).error?.includes('once the author says yes'));
  await card('Silence and Speech').locator('button:text-is("Log the reply")').click();
  t('a yes needs the written OK', await card('Silence and Speech').locator('button:text-is("They said yes")').isDisabled());
  await card('Silence and Speech').locator('textarea').fill('Yes, happy for Tarka to republish it. Mira');
  await card('Silence and Speech').locator('button:text-is("They said yes")').click(); await p.waitForTimeout(800);
  t('Permission granted, written OK on file', /Permission granted/.test(await card('Silence and Speech').innerText()) && /Written OK on file/.test(await card('Silence and Speech').innerText()));
  await card('Silence and Speech').locator('button:text-is("Add to queue")').click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: O + '/tarka-discover.png', fullPage: true });

  // ---------- an outside piece through Copy for Substack
  await p.goto(`${APP}/ops/tarka?view=queue`, { waitUntil: 'networkidle' }); await p.waitForTimeout(900);
  await p.locator('.tk-queue button', { hasText: 'Silence and Speech' }).click(); await p.waitForTimeout(900);
  t('the essay’s text was fetched when it was queued', /Sentence 12 of the essay/.test(await p.locator('.tk-body').innerText()) && !/Subscribe!/.test(await p.locator('.tk-body').innerText()));
  t('credit line names the publication', /Republished with permission from The Contemplative Review/.test(await p.inputValue('.tk-prep label.fld:has-text("Republication note") input')));
  t('permission is ticked from the written OK', await p.locator('.tk-checks label', { hasText: 'Permission on file' }).locator('input').isChecked());
  await p.locator('button:text-is("Copy for Substack")').click(); await p.waitForTimeout(900);
  const clip = await p.evaluate(async () => { const items = await navigator.clipboard.read(); const blob = await items[0].getType('text/html'); return blob.text(); });
  t('Copy for Substack puts the title, note and body on the clipboard as formatted text', /<h1>Silence and Speech in the Spanda Tradition<\/h1>/.test(clip) && /<em>Republished with permission/.test(clip) && /Sentence 3/.test(clip));
  await p.locator('button:text-is("It’s in Substack")').click(); await p.waitForTimeout(900);
  await fetch(`${TM}/__publish?title=${encodeURIComponent('Silence and Speech in the Spanda Tradition')}`, { method: 'POST' });
  const sync = await p.evaluate(() => fetch('/api/ops/tarka-sync', { method: 'POST' }).then(r => r.json()));
  t('a piece pasted by hand is matched live by its title', sync.moved === 1, JSON.stringify(sync));

  // ---------- adding an essay that is already here
  const add = await api(p, { action: 'add', url: `${TM}/essays/silence-and-speech` });
  t('adding a known essay says so', add.existed === true);

  // ---------- a second archive article, by the API (an embed goes across as a link)
  const list = await p.evaluate(() => fetch('/api/ops/tarka?view=archive').then(r => r.json()));
  const next = list.rows.find(r => /Middle Way/.test(r.title));
  await api(p, { action: 'queue', id: next.id });
  await api(p, { action: 'prep', id: next.id, prep: { checks: { cleaned: true, images: true, credit: true, told: true } } });
  const bad = await p.evaluate(id => fetch('/api/ops/tarka', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'push', id }) }).then(r => r.json()), next.id);
  t('second push works too (embed kept as a link)', !bad.error && /Watch on YouTube/.test(JSON.stringify((await (await fetch(`${TM}/__drafts`)).json()).at(-1).doc)), bad.error || '');

  // ---------- access
  // the Tarka role opens it (the rule itself: the mock Team tab gives nobody the role, so Stephanie stands for everyone without it)
  const rule = execSync(`node --import ./scripts/ce-test/register.mjs -e "import('./lib/ops/nav.js').then(n => console.log(JSON.stringify([n.canTarka({ roles: ['Approver', 'Tarka'] }), n.canTarka({ roles: ['Approver'] }), n.canTarka({ director: true }), n.canTarka(null)])))"`, { cwd: __dirname + '/../..', stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').pop();
  t('canTarka: the Tarka role and directors, nobody else', rule === '[true,false,true,false]', rule);
  const s = await mk(ex('Stephanie'));
  await s.goto(`${APP}/ops/tarka`, { waitUntil: 'networkidle' });
  t('without the role (Stephanie in the mock), no Tarka', !/\/ops\/tarka/.test(s.url()) && !/Tarka/.test(await s.locator('.ops-side').innerText()));
  const i = await mk(ex('Ichha'));
  await i.goto(`${APP}/ops/tarka`, { waitUntil: 'networkidle' });
  t('Ichha has no Tarka and is sent to Today', !/\/ops\/tarka/.test(i.url()) && !/Tarka/.test(await i.locator('.ops-side').innerText()));
  t('…and the API refuses her', /Tarka team/.test((await i.evaluate(() => fetch('/api/ops/tarka?view=counts').then(r => r.json()))).error || ''));

  // ---------- phone width
  const ph = await mk(DIRECTOR, 390, 844);
  for (const v of ['', 'discover', 'queue', 'substack', 'republished', 'setup']) {
    await ph.goto(`${APP}/ops/tarka${v ? `?view=${v}` : ''}`, { waitUntil: 'networkidle' }); await ph.waitForTimeout(700);
    const over = await ph.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    t(`phone width, ${v || 'archive'}: nothing runs off the side`, over <= 1, String(over));
    await ph.screenshot({ path: `${O}/tarka-phone-${v || 'archive'}.png`, fullPage: true });
  }
  t('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
