// Social as one page (Dec 15 2026): two preset weeks of seven posts (this week and next), Grid and Feed views, the Sunday post opening
// This Week at EP, the translations search for yoga concept / storytelling / Sanskrit translation posts (needs a file in data/translations), the failed line, popups for a post (with the library search) and for
// This Week at EP, no approval step, the older tabs' addresses landing on the week, phone width. Mock only. Start from a fresh run.sh.
const { chromium } = require('./pw.cjs');
const { execSync } = require('child_process');
const O = __dirname + '/out';
const secret = require('fs').readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = e => execSync(`node ${__dirname}/cookie.mjs ${e}`, { env: { ...process.env, OPS_SECRET: secret } }).toString().trim();
const pic = r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#8a6d4a"/></svg>' });
// A passage file just for this run (the server reads data/translations on every search); removed at the end
const FIX = __dirname + '/../../data/translations/zz-test-only.json';
require('fs').writeFileSync(FIX, JSON.stringify({ work: 'Spandakārikā', author: 'Vasugupta', translator: 'Test', verses: [
  { ref: '1.1', devanagari: 'यस्योन्मेषनिमेषाभ्यां जगतः प्रलयोदयौ', iast: 'yasyonmeṣanimeṣābhyāṃ jagataḥ pralayodayau', translation: 'TEST TRANSLATION ONE, about the opening and closing of the eyes.', concepts: ['spanda', 'unmeṣa'] },
  { ref: '1.2', iast: 'test iast two', translation: 'TEST TRANSLATION TWO', concepts: ['śakti', 'spanda'] }] }));
process.on('exit', () => { try { require('fs').unlinkSync(FIX); } catch {} });
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  const mk = async (email, w = 1440, h = 900) => { const c = await b.newContext({ viewport: { width: w, height: h } }); await c.addCookies([{ name: 'ep_ops', value: ck(email), domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); await p.route('https://lh3.googleusercontent.com/**', pic); return p; };
  const go = async (p, path) => { await p.goto('http://localhost:3100/ops/' + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500); };
  const p = await mk('jacob@embodiedphilosophy.com');

  await go(p, 'publish');
  await p.screenshot({ path: O + '/social-week.png', fullPage: true });
  t('one page: no tab row', await p.locator('nav.ops-filters[aria-label="publish views"]').count() === 0);
  t('two weeks: fourteen days', await p.locator('.sw-day').count() === 14);
  t('two week headings', await p.locator('.sw-wk h2').count() === 2);
  t('Monday is a yoga concept, Wednesday a course clip, Sunday This Week at EP', JSON.stringify(await p.locator('.sw-day .sl').allTextContents()).match(/Yoga concept.*Course clip.*This Week at EP/) !== null, (await p.locator('.sw-day .sl').allTextContents()).join(' | '));
  t('a line says how many are scheduled each week', /This week: \d of 7 scheduled · Week of/.test(await p.locator('.soc-head p').innerText()), await p.locator('.soc-head p').innerText());
  t('none of the old cards, balance, rhythm or week ahead', await p.locator('text=/Pillar balance|Feed rhythm|A week ahead|to approve|short of promo|replay reached/').count() === 0);

  // A missing day opens the composer as a popup, with the library search inside it
  const create = p.locator('.sw-day.missing a:has-text("Create")').first();
  if (await create.count()) {
    await create.click(); await p.waitForTimeout(1200);
    t('Create opens the composer popup', await p.locator('.ops-se-modal [role="radiogroup"], .ops-se-modal .cmp').count() > 0);
    t('address is ?view=compose', p.url().includes('view=compose'));
    t('the new post schedules on save (no approval button)', await p.locator('.ops-se-modal button:has-text("Schedule")').count() > 0 && await p.locator('.ops-se-modal button:has-text("approve")').count() === 0);
    const lib = p.locator('.ops-se-modal button:has-text("library")').first();
    if (await lib.count()) { await lib.click(); await p.waitForTimeout(1200); t('the library search opens inside the popup', await p.locator('.ops-se-modal .ops-se-picker input').count() > 0); }
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  } else t('a missing day to create (mock data)', false, 'every day is filled in the mock');

  // This Week at EP is a popup too
  await go(p, 'publish?view=this-week');
  t('This Week at EP opens as a popup over the week', await p.locator('.tw-pop').count() === 1 && await p.locator('.sw-day').count() === 14);
  t('it schedules, it doesn’t wait for approval', await p.locator('.tw-pop button:has-text("Schedule for")').count() === 1 && await p.locator('.tw-pop >> text=/approve|proposed post/i').count() === 0);
  await p.screenshot({ path: O + '/social-week-thisweek.png' });

  // The older tabs land on the week
  for (const v of ['review', 'published', 'settings']) { await go(p, `publish?view=${v}`); t(`?view=${v} lands on the weeks`, await p.locator('.sw-day').count() === 14); }


  // Grid and Feed
  await go(p, 'publish');
  await p.click('.sw-bar button:has-text("Grid")'); await p.waitForTimeout(400);
  t('Grid shows the profile grid', await p.locator('.soc-g3 li').count() > 0 && await p.locator('.sw-day').count() === 0);
  await p.screenshot({ path: O + '/social-grid.png', fullPage: true });
  await p.click('.sw-bar button:has-text("Feed")'); await p.waitForTimeout(400);
  t('Feed shows the feed', await p.locator('.soc-feed article').count() > 0);
  await p.screenshot({ path: O + '/social-feed.png', fullPage: true });
  await p.click('.sw-bar button:has-text("Weeks")'); await p.waitForTimeout(400);
  t('back to the weeks', await p.locator('.sw-day').count() === 14);

  // A day can be switched for one week, presets included
  await p.click('button:has-text("Change what each day is for")'); await p.waitForTimeout(300);
  t('presets are fixed for every week', await p.locator('.soc-cats select:disabled').count() === 3);
  const wk = await p.locator('.sw-scope option').nth(1).getAttribute('value');
  await p.selectOption('.sw-scope select', wk); await p.waitForTimeout(200);
  t('one week: presets can be switched', await p.locator('.soc-cats select:disabled').count() === 0);
  await p.locator('.soc-cats select').first().selectOption('Quote on an image');
  await p.waitForFunction(() => /instead of/i.test(document.querySelector('.sw-wk .sw-day .sl')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
  t('Monday switched for that week only', /instead of yoga concept/i.test(await p.locator('.sw-wk').first().locator('.sw-day .sl').first().innerText()), (await p.locator('.sw p.hint').allTextContents()).join(' '));
  t('next week keeps its yoga concept', /^yoga concept$/i.test(await p.locator('.sw-wk').nth(1).locator('.sw-day .sl').first().innerText()));
  await p.locator('.soc-cats select').first().selectOption('');
  await p.waitForFunction(() => !/instead of/i.test(document.querySelector('.sw-wk .sw-day .sl')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
  t('switched back', /^yoga concept$/i.test(await p.locator('.sw-wk').first().locator('.sw-day .sl').first().innerText()));

  // The Sunday post opens This Week at EP, never the plain composer
  const plan = await p.evaluate(() => fetch('/api/ops/social?view=plan').then(r => r.json()));
  let tw = (plan.rows || []).find(r => (/this week at ep/i.test(r.values.pillar || '') || r.values.template_id === 'thisweek') && /feed/i.test(r.values.platforms || ''));
  if (!tw) {   // the mock has no Sunday post: make a later post one, as the weekly planner does
    const r = (plan.rows || []).find(x => x.values.publish_date >= new Date().toISOString().slice(0, 10) && !/Posted/.test(x.values.status) && /feed/i.test(x.values.platforms || ''));
    const ch = r && await p.evaluate(r => fetch('/api/ops/social', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ view: 'plan', row: r.row, changes: { pillar: 'This Week at EP' }, before: r.values }) }).then(x => x.json()), r);
    tw = r && { ...r, values: { ...r.values, pillar: 'This Week at EP' } };
    t('a planner-made Sunday post to test with', !!ch?.ok, JSON.stringify(ch || {}).slice(0, 200));
  }
  if (tw) {
    await go(p, 'publish'); await go(p, 'publish');   // the plan read is cached for a moment after a change
    const link = p.locator(`.sw-pic[href*="view=this-week&date=${tw.values.publish_date}"]`);
    t('the Sunday post links to This Week at EP', await link.count() > 0, JSON.stringify(await p.locator('.sw-pic').evaluateAll(a => a.map(x => x.getAttribute('href')))) + ' ' + JSON.stringify(tw.values).slice(0, 300));
    if (await link.count()) { await link.first().click(); await p.waitForTimeout(2500); t('clicking it opens This Week at EP', await p.locator('.tw-pop').count() === 1); t('it says it replaces the post in the plan', await p.locator('.tw-pop >> text=/replaces the Sunday post|already gone out/').count() === 1); }
    await go(p, `publish?view=compose&row=${tw.row}`);
    await p.waitForTimeout(1500);
    t('an old compose address for it opens This Week at EP', await p.locator('.tw-pop').count() === 1 && p.url().includes('view=this-week'), p.url());
  }

  // From the translations: search a concept, then a passage; the slides are drawn from the file word for word
  await go(p, 'publish?view=compose&type=Yoga%20concept');
  t('the translations stay closed until asked for', await p.locator('.tr-pan').count() === 0 && await p.locator('.tr-opt button:has-text("Use a passage from the translations")').count() === 1);
  await p.click('.tr-opt button'); await p.waitForTimeout(800);
  t('the button opens the translations search', await p.locator('.tr-pan').count() === 1);
  await p.fill('.tr-pan input[aria-label="Search yoga concepts"]', 'spanda'); await p.click('.tr-pan form >> text=Search'); await p.waitForTimeout(1200);
  t('concepts listed', await p.locator('.tr-pan .row .chip:has-text("spanda")').count() === 1);
  await p.click('.tr-pan .row .chip:has-text("Show me others")'); await p.waitForTimeout(1200);
  t('show me others: spanda not offered again', await p.locator('.tr-pan .row .chip:has-text("spanda")').count() === 0);
  await p.fill('.tr-pan input[aria-label="Search yoga concepts"]', 'spanda'); await p.click('.tr-pan form >> text=Search'); await p.waitForTimeout(1200);
  await p.click('.tr-pan .row .chip:has-text("spanda")'); await p.waitForTimeout(1500);
  t('passages for the concept (the test file and the Sanskrit library)', await p.locator('.tr-list li').count() >= 2);
  t('the Sanskrit library is searched too', /Spanda|Vasugupta|Kṣemarāja/.test(await p.locator('.tr-list').innerText()));
  await p.locator('.tr-list li button:has-text("Choose")').first().click(); await p.waitForTimeout(6000);
  t('preview in the post preview on the left: cover, Sanskrit, translation, closing', await p.locator('.cmp-phone .dots i').count() === 4 && /^blob:/.test(await p.locator('.cmp-phone .frame img').getAttribute('src') || ''), String(await p.locator('.cmp-phone .dots i').count()));
  await p.click('.cmp-phone button[aria-label="Next slide"]'); await p.waitForTimeout(300);
  t('the slides can be stepped through there', /2\/4/.test(await p.locator('.cmp-phone .who').innerText()));
  await p.screenshot({ path: O + '/social-translations.png', fullPage: true });
  // Saving the slides to Drive is answered here (in this sandbox the export's own outbound call fails for every template, so the
  // credit comes from what the server would send: the drawing itself is checked by the previews above)
  await p.route('**/api/ops/social/render', async r => { const b = JSON.parse(r.request().postData() || '{}'); if (!b.export) return r.continue();
    const ex = [0, 1, 2, 3].map(i => ({ size: '4:5', slide: i, image_id: `IMG-90${i}`, image_url: 'https://lh3.googleusercontent.com/d/x' + i, drive_file_id: `DRIVEFILE${i}abcdefghijklmnopq` }));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, exports: ex, credit: 'Spandakārikā 1.1, tr. Test', carousel: true, keyword: '' }) }); });
  await p.click('.tr-pan button:has-text("Use these")'); await p.waitForTimeout(3000);
  await p.unroute('**/api/ops/social/render');
  t('slides used on the post', await p.locator('.tr-pan').count() === 0 && await p.locator('.tr-opt button:has-text("Change the passage")').count() === 1);
  t('credit line in the caption', (await p.locator('#c-caption').inputValue()).includes('Spandakārikā 1.1'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await go(p, 'publish?view=compose&type=Sanskrit%20translation');
  await p.click('.tr-opt button'); await p.waitForTimeout(800);
  t('Sanskrit translation goes straight to the passage search', await p.locator('.tr-pan input[aria-label="Search the translations"]').count() === 1 && await p.locator('.tr-pan input[aria-label="Search yoga concepts"]').count() === 0);
  await p.fill('.tr-pan input[aria-label="Search the translations"]', 'unmesa'); await p.click('.tr-pan form >> text=Search'); await p.waitForTimeout(1200);
  t('search ignores diacritics', await p.locator('.tr-list li').count() >= 1);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  // Phone
  const ph = await mk('jacob@embodiedphilosophy.com', 390, 844);
  await go(ph, 'publish');
  await ph.screenshot({ path: O + '/social-week-phone.png', fullPage: true });
  t('phone: the page itself doesn’t scroll sideways', await ph.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));

  t('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
