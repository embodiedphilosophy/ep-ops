// New course post (Dec 17 2026): Social › Post types › New course › Edit this example; the colours step sets each part's ground and the
// words step retypes the Calendar's words for this post; the card preview asks for both. Desktop and phone.
// Run after run.sh: node scripts/ops-test/course-post.cjs. POSTs other than the card preview are blocked, so nothing is saved.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const out = __dirname + '/out';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch());
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await ctx.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const page = await ctx.newPage(), errs = [], asked = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.route('**/api/**', r => {
      const q = r.request(), body = String(q.postData() || '');
      if (q.url().includes('/api/ops/social/render') && q.method() === 'POST') asked.push(body);
      return q.method() === 'GET' || q.url().includes('/api/ops/social/render') && !body.includes('"export":true') ? r.continue() : r.fulfill({ status: 200, body: '{}' });
    });
    await page.goto('http://localhost:3100/ops/publish', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /New course/ }).first().click();
    await page.getByRole('button', { name: 'Edit this example' }).click();
    await page.locator('.pm-body').waitFor({ timeout: 15000 });
    // the course: one with all its facts
    const step = name => page.getByRole('list', { name: 'Steps' }).getByRole('button', { name, exact: true });
    if (await step('Choose the course').isVisible()) await step('Choose the course').click();
    await page.locator('.pm-list button:not([disabled])').first().waitFor({ timeout: 15000 });
    await page.locator('.pm-list button:not([disabled])').first().click();
    await step('Choose the painting').click();
    await page.locator('.pm-body button img').first().waitFor({ timeout: 15000 });
    await page.locator('.pm-body button img').first().click();
    await step('What it is, in one line').click();
    await page.locator('.pm-body input').first().fill('A New Year symposium on samyama');
    await step('Choose the colours').click();
    for (const [part, c] of [['The cover band and the last slide', 'Terra'], ['The “With” slide', 'Sand']]) await page.getByRole('group', { name: part }).getByRole('button', { name: c }).click();
    ok(await page.getByRole('group', { name: 'The cover band and the last slide' }).getByRole('button', { name: 'Terra' }).getAttribute('aria-pressed') === 'true', `${vw}: a colour is chosen for the band`);
    await page.waitForTimeout(900);
    ok(asked.some(x => x.includes('"band":"Terra"') && x.includes('"withGround":"Sand"')), `${vw}: the preview is drawn in the chosen colours`);
    await page.screenshot({ path: `${out}/course-colours-${vw}.png` });
    await step('The words on the card').click();
    const title = page.getByLabel('Title (cover)', { exact: true });
    ok(!!(await title.getAttribute('placeholder')), `${vw}: the title shows the Calendar's as its starting point`);
    await title.fill('A retyped title');
    await page.getByLabel('Heading (“With” slide)', { exact: true }).fill('Taught by');
    await page.waitForTimeout(900);
    ok(asked.some(x => x.includes('"t_title":"A retyped title"') && x.includes('"t_withHead":"Taught by"')), `${vw}: the preview uses the retyped words`);
    await page.getByRole('button', { name: /^Back to/ }).first().click();
    ok(await title.inputValue() === '', `${vw}: Back to the Calendar empties the box`);
    await page.screenshot({ path: `${out}/course-words-${vw}.png` });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${vw}: no sideways scroll`);
    ok(!errs.length, `${vw}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  await b.close();
})();
