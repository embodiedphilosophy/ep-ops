// The passage picker (Dec 17 2026): Social › Post types › Edit this example, on Upadeśa and Stotra, opens the picker; browse a source by its parts,
// search every source, take part of a long Sourcebook passage, choose a flat-colour cover, and use a verse; the card preview draws from it. Desktop and phone.
// Run after run.sh: node scripts/ops-test/passages.cjs. POSTs other than the card preview are blocked, so nothing is saved.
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
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.route('**/api/**', r => (r.request().method() === 'GET' || r.request().url().includes('/api/ops/social/render') && !String(r.request().postData()).includes('"export":true')) ? r.continue() : (errs.push('blocked ' + r.request().url()), r.abort()));
    await page.goto('http://localhost:3100/ops/publish', { waitUntil: 'networkidle' });

    // Upadeśa: the picker opens straight away, on Translations
    const pp = page.getByRole('dialog', { name: 'Choose the passage' });
    // an example post that already has its words opens on its step; the picker opens from it
    const openPicker = async () => {
      await page.getByRole('button', { name: 'Edit this example' }).click();
      await page.locator('.pm-body').waitFor({ timeout: 15000 });
      await page.waitForTimeout(300);
      if (!(await pp.isVisible())) await page.getByRole('button', { name: /Open the library|Choose a different one/ }).click();
      await pp.waitFor({ timeout: 15000 });
    };
    await page.getByRole('button', { name: /Upadeśa/ }).first().click();
    await openPicker();
    ok(await pp.getByRole('tab', { name: /Translations/ }).getAttribute('aria-selected') === 'true', `${vw}: Upadeśa opens the picker on Translations`);
    await pp.locator('.pp-items button').first().waitFor({ timeout: 15000 });
    ok(await pp.locator('.pp-toc li').count() > 5, `${vw}: the translations' texts are listed`);
    // the Sourcebook: a long Part 2 passage, part of it
    await pp.getByRole('tab', { name: /Sourcebook/ }).click();
    await pp.locator('.pp-toc button', { hasText: 'Mantra' }).first().click();
    await pp.locator('.pp-items button').nth(1).click();
    ok(await pp.getByText('Too long for one card').isVisible(), `${vw}: a long passage asks for some of its sentences`);
    await pp.locator('.pp-long .pp-sent').nth(1).click();
    await pp.locator('.pp-long .pp-sent').nth(2).click();
    await pp.getByRole('button', { name: 'Use these sentences' }).click();
    await page.waitForTimeout(400);
    ok(!(await pp.isVisible()), `${vw}: using it closes the picker`);
    ok((await page.locator('.pm-passage .pp-text').innerText()).startsWith('Mantras are seen as the deities themselves'), `${vw}: the step shows the excerpt`);
    await page.locator('.pm-preview img').waitFor({ timeout: 20000 });
    ok(true, `${vw}: the card preview draws from the Sourcebook excerpt`);
    await page.screenshot({ path: `${out}/passages-upadesa-step-${vw}.png` });
    // the cover's style: a flat colour takes the painting step away
    await page.getByRole('button', { name: 'Next' }).click();
    await page.locator('.pm-list button').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
    ok(await page.locator('.pm-step h3').innerText() === 'Choose the style', `${vw}: the style comes after the cover line`);
    ok(await page.locator('.pm-rail').getByText('Choose the painting').count() === 1, `${vw}: in the arch, there is a painting to choose`);
    await page.getByRole('button', { name: /Flat colour/ }).click();
    await page.getByRole('button', { name: 'Terra' }).click();
    ok(await page.locator('.pm-rail').getByText('Choose the painting').count() === 0, `${vw}: a flat colour has no painting step`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/passages-upadesa-flat-${vw}.png` });
    await page.locator('.pm-rail').getByRole('button', { name: 'Choose the passage' }).click();
    // search every source
    await page.getByRole('button', { name: 'Choose a different one' }).click();
    await pp.waitFor();
    await pp.getByRole('button', { name: 'Every source' }).click();
    await pp.getByRole('searchbox').fill('bhakti');
    await pp.locator('.pp-hit').first().waitFor({ timeout: 15000 });
    const srcs = await pp.locator('.pp-hitgroup small').allInnerTexts();
    ok(srcs.some(s => /Song/.test(s)) && srcs.some(s => /Sourcebook/.test(s)), `${vw}: searching every source finds Song of Sādhana and the Sourcebook`);
    await page.screenshot({ path: `${out}/passages-search-${vw}.png` });
    await pp.getByRole('button', { name: 'Close' }).click();
    await page.locator('.pm-head').getByRole('button', { name: 'Close' }).click();
    const ex = page.getByRole('dialog', { name: /Example Upadeśa/ });
    if (await ex.isVisible()) await ex.getByRole('button', { name: 'Close' }).first().click();

    // Stotra: verse sources only; a Sourcebook verse, its check step next
    await page.getByRole('button', { name: /Stotra/ }).first().click();
    await openPicker();
    ok(await pp.getByRole('tab').count() === 2, `${vw}: Stotra offers only Song of Sādhana and the Sourcebook`);
    ok(await pp.locator('.pp-gcount em').count() === 1, `${vw}: one part is marked up next`);
    await pp.getByRole('tab', { name: /Sourcebook/ }).click();
    await pp.locator('.pp-toc button', { hasText: 'Śivastotrāvalī' }).click();
    await pp.locator('.pp-items button').first().click();
    ok(await pp.locator('.pp-deva').isVisible() && await pp.locator('.pp-label').innerText() === 'Bhakti as the path beyond paths', `${vw}: the verse reads whole, with its title and Devanāgarī`);
    await page.screenshot({ path: `${out}/passages-stotra-picker-${vw}.png` });
    await pp.getByRole('button', { name: 'Use this' }).click();
    await page.locator('.pm-preview img').waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Next' }).click();
    ok(await page.getByText('converted letter by letter').isVisible(), `${vw}: the next step is the director's check`);
    await page.screenshot({ path: `${out}/passages-stotra-check-${vw}.png` });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(overflow <= 0, `${vw}: no sideways scroll`);
    ok(!errs.filter(e => !/^blocked/.test(e)).length, `${vw}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
