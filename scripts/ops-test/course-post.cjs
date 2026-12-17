// New course post (Dec 17 2026): Social › Post types › New course › Edit this example; the colours step sets each part's ground and the
// words step retypes the Calendar's words for this post; the card preview asks for both. Desktop and phone.
// Run after run.sh: node scripts/ops-test/course-post.cjs. POSTs are answered in the test (the card preview by a stand-in picture), so nothing is saved.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const out = __dirname + '/out';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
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
      // the preview: the mock's library pictures can't be drawn, so a stand-in four-slide picture answers it
      if (q.url().includes('/api/ops/social/render') && q.method() === 'POST' && !body.includes('"export":true')) return r.fulfill({ status: 200, headers: { 'Content-Type': 'image/png', 'X-Slides': '4' }, body: PNG });
      return q.method() === 'GET' ? r.continue() : r.fulfill({ status: 200, body: '{}' });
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
    const on = async () => (await page.locator('.pm-dots button[aria-pressed="true"]').getAttribute('aria-label').catch(() => '')) || '';
    await page.waitForTimeout(900);
    ok(await on() === 'Slide 2', `${vw}: the one-line step shows the “What it is” slide (${await on()})`);
    await step('Choose the colours').click();
    for (const [part, c] of [['The cover band and the last slide', 'Terra'], ['The “With” slide', 'Sand']]) await page.getByRole('group', { name: part }).getByRole('button', { name: c }).click();
    ok(await on() === 'Slide 3', `${vw}: colouring the “With” slide shows it (${await on()})`);
    ok(await page.getByRole('group', { name: 'The cover band and the last slide' }).getByRole('button', { name: 'Terra' }).getAttribute('aria-pressed') === 'true', `${vw}: a colour is chosen for the band`);
    await page.waitForTimeout(900);
    ok(asked.some(x => x.includes('"band":"Terra"') && x.includes('"withGround":"Sand"')), `${vw}: the preview is drawn in the chosen colours`);
    await page.screenshot({ path: `${out}/course-colours-${vw}.png` });
    await step('The words on the card').click();
    const title = page.getByLabel('Title (cover)', { exact: true });
    ok(!!(await title.getAttribute('placeholder')), `${vw}: the title shows the Calendar's as its starting point`);
    await title.fill('A retyped title');
    await page.getByLabel('When (“What it is” slide)', { exact: true }).focus();
    ok(await on() === 'Slide 2', `${vw}: the When box shows its slide`);
    await page.getByLabel('Last slide, small', { exact: true }).focus();
    ok(await on() === 'Slide 4', `${vw}: the last slide's box shows the last slide`);
    await page.getByLabel('Heading (“With” slide)', { exact: true }).fill('Taught by');
    await page.waitForTimeout(900);
    ok(asked.some(x => x.includes('"t_title":"A retyped title"') && x.includes('"t_withHead":"Taught by"')), `${vw}: the preview uses the retyped words`);
    // several teachers: add two, then remove one; the preview asks for them one per line
    await page.getByRole('button', { name: '+ Add a teacher' }).click();
    await page.getByLabel('Teacher 1', { exact: true }).fill('Nataraj Chaitanya');
    await page.getByLabel('Teacher 2', { exact: true }).fill('Reggie Hubbard');
    await page.getByRole('button', { name: '+ Add a teacher' }).click();
    await page.getByLabel('Teacher 3', { exact: true }).fill('Tova Olsson');
    ok(await on() === 'Slide 3', `${vw}: the teachers' boxes show the “With” slide`);
    await page.getByRole('button', { name: 'Remove Reggie Hubbard' }).click();
    await page.waitForTimeout(900);
    ok(asked.some(x => x.includes('"t_teachers":"Nataraj Chaitanya\\nTova Olsson"')), `${vw}: the teachers go to the preview one per line`);
    await page.screenshot({ path: `${out}/course-teachers-${vw}.png` });
    await page.getByRole('button', { name: /^Back to/ }).first().click();
    ok(await title.inputValue() === '', `${vw}: Back to the Calendar empties the box`);
    await page.screenshot({ path: `${out}/course-words-${vw}.png` });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${vw}: no sideways scroll`);
    ok(!errs.length, `${vw}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  await b.close();
})();
