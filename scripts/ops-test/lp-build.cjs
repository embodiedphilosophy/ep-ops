// "Build a landing page" from a program's card (app/ops/programs/BuildPage.js, lib/ops/lpbuild.js): the card says there's no page
// yet and offers to build one; the pop-up asks the kind (the kinds still to come are shown but can't be picked), the address, the
// pricing (a payment plan here), pictures from the Image Library and a description, and notes; Create drafts it from the program
// (the mock model gets the program's sessions, the price and the notes) and saves a draft, which opens as a document with a
// preview; the card says Draft; publishing makes it live; a second build and a taken address are refused. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(U + '/ops/programs?program=special'); await p.waitForSelector('.ol-sec');
  const card = p.locator('.ol-item', { hasText: 'Test Symposium' }).first();
  await card.locator('summary').first().click(); await card.locator('.ol-lp').waitFor({ timeout: 15000 });
  ck('the card says there’s no landing page yet, and offers to build one', /No landing page yet/.test(await card.locator('.ol-lp').innerText()) && await card.getByRole('button', { name: 'Build a landing page' }).count() === 1);
  await card.getByRole('button', { name: 'Build a landing page' }).click();
  const d = p.locator('form[aria-label="Build a landing page"]'); await d.waitFor();
  await p.waitForFunction(() => document.querySelector('input[aria-label="Page address"]')?.value.length > 3, null, { timeout: 15000 });
  ck('the address starts from the program’s name', /test-symposium/.test(await d.locator('input[aria-label="Page address"]').inputValue()));
  ck('the kinds still to come are shown but can’t be picked', await d.locator('.bp-type.soon').count() === 3 && await d.locator('.bp-type.soon input[disabled]').count() === 3);
  ck('Create waits for the choices', await d.getByRole('button', { name: 'Create landing page' }).isDisabled());
  await d.locator('.bp-type', { hasText: 'Course or learning pathway' }).click();
  await d.locator('.bp-prices label', { hasText: 'payment plan' }).click();
  await d.locator('label', { hasText: /^Price/ }).locator('input').fill('$300');
  await d.locator('label', { hasText: 'Each payment' }).locator('input').fill('$110');
  await d.locator('input[aria-label="Search the Image Library"]').fill(''); await d.getByRole('button', { name: 'Search', exact: true }).click();
  await p.waitForTimeout(1500);
  const libN = await d.locator('.bp-lib li').count();
  if (libN) await d.locator('.bp-lib button').first().click();
  ck('pictures can be picked from the Image Library', !libN || await d.locator('.bp-pics li').count() === 1, `${libN} in the library`);
  await d.locator('label', { hasText: 'describe what’s wanted' }).locator('textarea').fill('Warm ochre, old paintings');
  await d.locator('textarea[aria-label="Notes for the copy"]').fill('For practitioners new to the texts.');
  await d.getByRole('button', { name: 'Create landing page' }).click();
  await card.locator('.ol-lp .lp-ed').waitFor({ timeout: 60000 });
  const log = logText();
  ck('the draft is written from the program: its sessions, price and notes go to the model', /ANTHROPIC LANDING program=Test Symposium sessions=2 price=\$300, or 3 payments of \$110 notes=yes/.test(log), log.split('\n').filter(l => /LANDING/.test(l)).join(' | '));
  ck('…and saved as a draft', /Site Landing Pages.*test-symposium.*draft/.test(log));
  ck('the card now says Draft', /Draft: not live yet/.test(await card.locator('.ol-lp-row').innerText()));
  const L = card.locator('.ol-lp .lp-ed');
  ck('it opens as a document', await L.evaluate(e => e.classList.contains('lp-doc')));
  ck('…with the drafted words and the price', /Drafted for Test Symposium/.test(await L.locator('label', { hasText: 'Opening sentence' }).locator('textarea').inputValue())
    && /\$300, or 3 payments of \$110/.test(await L.locator('[aria-label="Ways to join"]').evaluate(e => [...e.querySelectorAll('input,textarea')].map(x => x.value).join(' '))));
  await L.getByRole('button', { name: 'Preview' }).click();
  ck('Preview shows the private draft', /\/lp\/test-symposium\?preview=[0-9a-f]{24}/.test(await L.locator('.lp-peek iframe').getAttribute('src')));
  await L.getByRole('button', { name: 'As a form' }).click();
  ck('it can be edited as a form too', !(await L.evaluate(e => e.classList.contains('lp-doc'))));
  await L.getByRole('button', { name: 'Publish' }).click();
  await p.waitForFunction(() => /Published/.test([...document.querySelectorAll('.ol-lp .lp-ed .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
  ck('publishing makes it live', /Live/.test(await L.locator('.lp-top').innerText()));
  const again = await p.evaluate(async () => { const r = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'build', series: 'test-symposium', slug: 'test-symposium-2', type: 'course', pricing: { kind: 'free' } }) }); return { s: r.status, ...(await r.json()) }; });
  ck('a program with a page can’t build a second', again.s === 400 && /already has a landing page/.test(again.error), JSON.stringify(again));
  const taken = await p.evaluate(async () => { const r = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'build', series: 'ws-inner-pilgrimage', slug: 'spanda-intensive', type: 'course', pricing: { kind: 'free' } }) }); return { s: r.status, ...(await r.json()) }; });
  ck('an address the website uses is refused', taken.s === 400 && /already has a page/.test(taken.error), JSON.stringify(taken));
  const soon = await p.evaluate(async () => { const r = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'build', series: 'ws-inner-pilgrimage', slug: 'free-guide', type: 'leadmagnet', pricing: { kind: 'free' } }) }); return { s: r.status, ...(await r.json()) }; });
  ck('a kind still to come can’t be built yet', soon.s === 400, JSON.stringify(soon));
  // Phone width: the pop-up fits
  const ph = await (async () => { const c = await b.newContext({ viewport: { width: 390, height: 800 } }); await c.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); return c.newPage(); })();
  await ph.goto(U + '/ops/programs?program=special'); await ph.waitForSelector('.ol-sec');
  const pc = ph.locator('.ol-item', { hasText: 'Meditation Resolution' }).first(); await pc.locator('summary').first().click(); await pc.locator('.ol-lp').waitFor({ timeout: 15000 });
  ck('phone width: no sideways scroll', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('no page errors', !errs.length, errs.join(' | '));
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
