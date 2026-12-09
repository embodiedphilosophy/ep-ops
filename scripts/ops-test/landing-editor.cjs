// Programs › a program › Landing page (app/ops/programs/LandingEditor.js, lib/ops/landing.js, /api/ops/landing): the season
// page's words, pictures, prices and links open filled in with what the website shows now (the mock's /api/landing-content),
// save to the "Site Landing Pages" tab and ping the website's refresh; a stale save is refused; a program without a page
// starts one from its own name, dates and teachers, saved as a draft with a preview link, then published; an address the
// website already uses is refused; Ichha can't; phone width. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const open = async (c, vp = { width: 1360, height: 1000 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const api = (p, url, body) => p.evaluate(async ([u, b]) => { const r = await fetch(u, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : undefined); return { status: r.status, ...(await r.json()) }; }, [url, body]);
  const p = await open(cookie);

  // The Kālī season: its page opens filled in with what the website shows
  await p.goto(U + '/ops/programs/P-ss-winter-2027?tab=landing'); await p.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  const L = p.locator('#landing');
  const title = L.locator('.lp-sec', { hasText: 'The top of the page' }).locator('label', { hasText: /^Title/ }).locator('input');
  ck('the form opens with the page’s title', await title.inputValue() === 'The Many Faces of Kālī');
  ck('…its teachers, ways to join and questions', await L.locator('[aria-label="Teachers"] .lp-item').count() === 2 && await L.locator('[aria-label="Ways to join"] .lp-item').count() === 2 && await L.locator('[aria-label="Questions and answers"] .lp-item').count() === 1);
  ck('…the prices and the checkout', /\$1,497/.test(await L.locator('[aria-label="Ways to join"]').evaluate(e => [...e.querySelectorAll('input,textarea')].map(x => x.value).join(' '))) && /sadhana-school-winter/.test(await L.getByRole('textbox', { name: 'Checkout (where the buttons go)' }).inputValue()));
  ck('it says the page is live, with a link to it', /Live/.test(await L.locator('.lp-top').innerText()) && await L.getByRole('link', { name: 'View the page →' }).count() === 1);
  ck('nothing to save until something changes', await L.getByRole('button', { name: 'No changes' }).count() === 1);

  // Edit it and save
  await title.fill('The Many Faces of Kālī: Winter');
  await L.locator('[aria-label="Questions and answers"]').getByRole('button', { name: '+ Add' }).click();
  const q2 = L.locator('[aria-label="Questions and answers"] .lp-item').nth(1);
  await q2.locator('label', { hasText: 'Question' }).locator('input').fill('Is there a payment plan?');
  await q2.locator('label', { hasText: 'Answer' }).locator('textarea').fill('Yes: write to us.');
  await L.getByRole('button', { name: 'Save the landing page' }).click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('#landing .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  const log = logText();
  ck('the save goes to the Site Landing Pages tab', /(WROTE|APPENDED) 'Site Landing Pages'.*many-faces-of-kali/.test(log) || /APPENDED Site Landing Pages|WROTE 'Site Landing Pages'/.test(log), log.split('\n').filter(l => /Landing Pages/.test(l)).join(' | ').slice(0, 400));
  ck('…logged in the Change Log', /APPENDED Change Log.*Site Landing Pages/.test(log));
  ck('…and the website is told to refresh', /SITE REVALIDATE POST secret ok/.test(log));
  await p.reload(); await p.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  ck('reopened, it shows what was saved', await L.locator('.lp-sec', { hasText: 'The top of the page' }).locator('label', { hasText: /^Title/ }).locator('input').inputValue() === 'The Many Faces of Kālī: Winter'
    && await L.locator('[aria-label="Questions and answers"] .lp-item').count() === 2);
  ck('…and who saved it', /Last saved by Jacob Kyle/.test(await L.locator('.lp-top').innerText()));

  // A save from a form opened before someone else's save is refused
  const now = await api(p, '/api/ops/landing?series=ss-winter-2027');
  const stale = await api(p, '/api/ops/landing', { action: 'save', series: 'ss-winter-2027', slug: 'many-faces-of-kali', content: now.page.content, before: '{"old":true}' });
  ck('a save from an out-of-date form is refused', stale.status === 409, JSON.stringify(stale));
  const noTitle = await api(p, '/api/ops/landing', { action: 'save', series: 'ss-winter-2027', slug: 'many-faces-of-kali', content: { ...now.page.content, hero: { ...now.page.content.hero, title: '' } }, before: now.page.before });
  ck('a page needs a title', noTitle.status === 400 && /title/.test(noTitle.error));

  // A program without a page builds one (the builder: app/ops/programs/BuildPage.js; more in lp-build.cjs)
  await p.goto(U + '/ops/programs/P-ws-inner-pilgrimage?tab=landing'); await p.locator('#landing .lp-start').waitFor({ timeout: 20000 });
  ck('a program without a page offers to build one', /no landing page yet/.test(await L.innerText()) && await L.getByRole('button', { name: 'Build a landing page' }).count() === 1);
  const build = async addr => {
    await L.getByRole('button', { name: 'Build a landing page' }).click();
    const d = p.locator('form[aria-label="Build a landing page"]'); await d.waitFor();
    await p.waitForFunction(() => document.querySelector('input[aria-label="Page address"]')?.value.length > 3, null, { timeout: 15000 });
    await d.locator('input[aria-label="Page address"]').fill(addr);
    await d.locator('.bp-type', { hasText: 'Course or learning pathway' }).click();
    await d.locator('.bp-prices label', { hasText: 'Free' }).click();
    await d.getByRole('button', { name: 'Create landing page' }).click();
    return d;
  };
  const d1 = await build('spanda-intensive');
  await p.waitForFunction(() => /already has a page/.test(document.querySelector('form[aria-label="Build a landing page"] .pg-zoom-msg')?.innerText || ''), null, { timeout: 30000 });
  ck('an address the website already uses is refused', true);
  await d1.getByRole('button', { name: 'Cancel' }).click();
  await build('inner-pilgrimage');
  await L.locator('.lp-ed').waitFor({ timeout: 60000 });
  ck('it starts from the program’s own name', (await L.locator('.lp-sec', { hasText: 'The top of the page' }).locator('label', { hasText: /^Title/ }).locator('input').inputValue()).length > 3);
  ck('a new page saves as a draft', /Draft/.test(await L.locator('.lp-top').innerText()) && /Site Landing Pages.*inner-pilgrimage.*draft/.test(logText()), await L.locator('.lp-top').innerText());
  const prev = await L.getByRole('link', { name: 'Preview the draft →' }).getAttribute('href');
  ck('…with a private preview link', /\/lp\/inner-pilgrimage\?preview=[0-9a-f]{24}$/.test(prev), prev);
  await L.getByRole('button', { name: 'Publish' }).click();
  await p.waitForFunction(() => /Published/.test(document.querySelector('#landing .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  ck('publishing makes it live', /Live/.test(await L.locator('.lp-top').innerText()) && /Site Landing Pages.*"live"/.test(logText()), (await L.locator('.lp-top').innerText()) + ' || ' + logText().split('\n').filter(l => /Landing Pages/.test(l)).slice(-2).join(' | ').slice(0, 300));
  const moved = await api(p, '/api/ops/landing', { action: 'save', series: 'ws-inner-pilgrimage', slug: 'something-else', content: (await api(p, '/api/ops/landing?series=ws-inner-pilgrimage')).page.content, before: '' });
  ck('a page’s address can’t be changed afterwards', moved.status === 400 && /address/.test(moved.error), JSON.stringify(moved));

  // Who can
  const ic = await open(as('ichha@example.com'));
  await ic.goto(U + '/ops');
  ck('Ichha can’t read or save landing pages', (await api(ic, '/api/ops/landing?series=ss-winter-2027')).status === 403 && (await api(ic, '/api/ops/landing', { action: 'save', series: 'x', slug: 'x', content: {} })).status === 403);

  // Phone width
  const ph = await open(cookie, { width: 390, height: 800 }); await ph.goto(U + '/ops/programs/P-ss-winter-2027?tab=landing'); await ph.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  ck('phone width: no sideways scroll', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('no page errors', [p, ic, ph].every(x => !x.errs.length), [p, ic, ph].flatMap(x => x.errs).join(' | '));
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
