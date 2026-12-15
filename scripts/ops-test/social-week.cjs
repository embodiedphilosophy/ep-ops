// Social as one page (Dec 15 2026): the preset week of seven posts, the failed line, popups for a post (with the library search) and for
// This Week at EP, no approval step, the older tabs' addresses landing on the week, phone width. Mock only. Start from a fresh run.sh.
const { chromium } = require('./pw.cjs');
const { execSync } = require('child_process');
const O = __dirname + '/out';
const secret = require('fs').readFileSync(O + '/ops_secret', 'utf8').trim();
const ck = e => execSync(`node ${__dirname}/cookie.mjs ${e}`, { env: { ...process.env, OPS_SECRET: secret } }).toString().trim();
const pic = r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#8a6d4a"/></svg>' });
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
  t('seven days', await p.locator('.sw-day').count() === 7);
  t('Monday is a yoga concept, Wednesday a course clip, Sunday This Week at EP', JSON.stringify(await p.locator('.sw-day .sl').allTextContents()).match(/Yoga concept.*Course clip.*This Week at EP/) !== null, (await p.locator('.sw-day .sl').allTextContents()).join(' | '));
  t('a line says how many are scheduled', /of 7 posts scheduled|All seven/.test(await p.locator('.soc-head p').innerText()));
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
  t('This Week at EP opens as a popup over the week', await p.locator('.tw-pop').count() === 1 && await p.locator('.sw-day').count() === 7);
  t('it schedules, it doesn’t wait for approval', await p.locator('.tw-pop button:has-text("Schedule for")').count() === 1 && await p.locator('.tw-pop >> text=/approve|proposed post/i').count() === 0);
  await p.screenshot({ path: O + '/social-week-thisweek.png' });

  // The older tabs land on the week
  for (const v of ['review', 'published', 'settings']) { await go(p, `publish?view=${v}`); t(`?view=${v} lands on the week`, await p.locator('.sw-day').count() === 7); }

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
