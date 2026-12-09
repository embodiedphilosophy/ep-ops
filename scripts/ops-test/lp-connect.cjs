// "Connect an existing page" on a program's card and its page (app/ops/programs/ConnectPage.js, connectLanding in
// lib/ops/landing.js): a program with no page can take the link of one made elsewhere; a link that isn't https is refused; the
// card then shows the link (and no Build button); the link can be changed and taken off, after which Build and Connect come back;
// the program page's Landing page section offers the same; building a page while a link is connected is refused; phone width.
// Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
const HOR = 'https://www.embodiedphilosophy.com/heart-of-recognition';
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    const api = body => p.evaluate(async bd => { const r = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, ...(await r.json()) }; }, body);
    const openCard = async () => {
      await p.goto(U + '/ops/programs?program=special'); await p.waitForSelector('.ol-sec');
      const card = p.locator('.ol-item', { hasText: 'Test Symposium' }).first();
      await card.locator('summary').first().click(); await card.locator('.ol-lp').waitFor({ timeout: 15000 });
      return card.locator('.ol-lp');
    };
    let lp = await openCard();
    ck(`${name}: no page yet, so Build and Connect are both offered`, await lp.getByRole('button', { name: 'Build a landing page' }).count() === 1 && await lp.getByRole('button', { name: 'Connect an existing page' }).count() === 1);
    await lp.getByRole('button', { name: 'Connect an existing page' }).click();
    const input = lp.locator('.lp-connect input');
    await input.fill('www.example.com/page');
    await lp.getByRole('button', { name: 'Connect', exact: true }).click();
    // The browser's own url check stops a bare address; the server refuses http too
    const refused = await api({ action: 'connect', series: 'test-symposium', link: 'http://example.com/x' });
    ck(`${name}: a link that isn't https is refused`, refused.status === 400 && /https/.test(refused.error || ''), JSON.stringify(refused));
    await input.fill(HOR);
    await lp.getByRole('button', { name: 'Connect', exact: true }).click();
    await lp.locator('a.ol-link').waitFor({ timeout: 20000 });
    ck(`${name}: the card shows the connected link`, (await lp.locator('a.ol-link').getAttribute('href')) === HOR && /made outside Ops/.test(await lp.innerText()));
    ck(`${name}: …and no Build button`, await lp.getByRole('button', { name: 'Build a landing page' }).count() === 0);
    ck(`${name}: saved to the Site Landing Pages tab and logged`, /Site Landing Pages/.test(logText()) && /APPENDED Change Log.*Site Landing Pages/.test(logText()));
    lp = await openCard();
    ck(`${name}: reopened, the card still links to it`, (await lp.locator('a.ol-link').getAttribute('href')) === HOR);
    const build = await api({ action: 'build', series: 'test-symposium', slug: 'test-symp-x', kind: 'pwyc' });
    ck(`${name}: building a page while one is connected is refused`, build.status >= 400 && /connected/.test(build.error || ''), JSON.stringify(build).slice(0, 200));
    // Change the link
    await lp.getByRole('button', { name: 'Change the link' }).click();
    await lp.locator('.lp-connect input').fill(HOR + '-2027');
    await lp.getByRole('button', { name: 'Save the new link' }).click();
    await p.waitForFunction(h => document.querySelector('.ol-item.open .ol-lp a.ol-link')?.getAttribute('href') === h, HOR + '-2027', { timeout: 20000 });
    ck(`${name}: the link can be changed`, true);
    // The program page shows the same, and takes it off
    const full = await p.locator('.ol-item.open .ol-more a').first().getAttribute('href');
    await p.goto(U + full + (full.includes('?') ? '&' : '?') + 'tab=landing'); await p.locator('#landing .lp-start').waitFor({ timeout: 20000 });
    const L = p.locator('#landing');
    ck(`${name}: the program page says the page was made outside Ops, with its link`, /made outside Ops/.test(await L.innerText()) && (await L.locator('a.ol-link').getAttribute('href')) === HOR + '-2027');
    await L.getByRole('button', { name: 'Take the link off' }).click();
    await L.getByRole('button', { name: 'Build a landing page' }).waitFor({ timeout: 20000 });
    ck(`${name}: taken off, Build and Connect come back`, await L.getByRole('button', { name: 'Connect an existing page' }).count() === 1);
    lp = await openCard();
    ck(`${name}: …and the card says there's no page again`, /No landing page yet/.test(await lp.innerText()) && await lp.locator('a.ol-link').count() === 0);
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    ck(`${name}: no page errors`, !errs.length, errs.join(' | '));
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
