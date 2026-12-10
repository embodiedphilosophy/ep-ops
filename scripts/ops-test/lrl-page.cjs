// Living Room Lectures share one page (embodiedphilosophy.com/living-room-lectures; lib/ops/sharedpages.js): every lecture's
// card links to it with no Build or Connect, and edits its words in place, opened filled in with what the website shows; Save
// writes the Site Landing Pages row (slug living-room-lectures, always live), logs it and refreshes the website; the program
// page's Landing page section edits the same page; Build, Connect and Publish are refused for it; phone width. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const api = body => p.evaluate(async bd => { const r = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, ...(await r.json()) }; }, body);
    await p.goto(U + '/ops/programs?program=lrl'); await p.waitForSelector('.ol-item');
    const cards = p.locator('.ol-item');
    const n = await cards.count();
    for (let i = 0; i < n; i++) await cards.nth(i).locator('summary').first().click();
    await p.waitForFunction(n => document.querySelectorAll('.ol-lp a.ol-link').length >= n, n, { timeout: 20000 });
    const lps = p.locator('.ol-lp');
    const hrefs = await lps.locator('a.ol-link').evaluateAll(as => as.map(a => a.getAttribute('href')));
    ck(`${name}: every lecture's card links to the one page`, hrefs.length === n && hrefs.every(h => /\/living-room-lectures$/.test(h)), hrefs.join(' | '));
    ck(`${name}: …with no Build or Connect`, await lps.getByRole('button', { name: /Build a landing page|Connect an existing page/ }).count() === 0);
    ck(`${name}: …saying it's one page for every lecture`, /one page for every Living Room Lecture/.test(await lps.first().innerText()));
    // Edit its words in place
    const lp = lps.first();
    await lp.getByRole('button', { name: 'Edit the page' }).click();
    const ed = lp.locator('.lp-ed'); await ed.waitFor({ timeout: 20000 });
    const lede = ed.locator('.lp-sec', { hasText: 'The top of the page' }).locator('label', { hasText: 'Opening sentence' }).locator('textarea');
    ck(`${name}: the form opens with what the page says now (the website's words, then the saved ones)`, (await lede.inputValue()) === (name === 'desktop' ? 'A free monthly gathering.' : 'A free monthly gathering, desktop.'));
    ck(`${name}: …says it's live, at its own address`, /Live/.test(await ed.locator('.lp-top').innerText()) && /embodiedphilosophy\.com\/living-room-lectures/.test(await ed.locator('.lp-top').innerText()) && await ed.getByRole('button', { name: 'Publish' }).count() === 0);
    await lede.fill(`A free monthly gathering, ${name}.`);
    await ed.locator('.lp-sec', { hasText: 'The coming lectures' }).locator('label', { hasText: 'Heading' }).locator('input').fill('Come along');
    await ed.getByRole('button', { name: 'Save the landing page' }).click();
    await p.waitForFunction(() => /Saved/.test([...document.querySelectorAll('.lp-ed .bar .hint')].map(x => x.innerText).join(' ')), null, { timeout: 20000 });
    const log = logText();
    ck(`${name}: saved to Site Landing Pages as live, logged, and the website refreshed`, /WROTE 'Site Landing Pages'.*living-room-lectures/.test(log) && /APPENDED Change Log.*Site Landing Pages/.test(log) && /SITE REVALIDATE POST secret ok/.test(log));
    ck(`${name}: …the row is live`, /"live"|'live'|\["living-room-lectures","living-room-lectures","live"/.test(log.split('\n').filter(l => /living-room-lectures/.test(l)).join(' ')), log.split('\n').filter(l => /living-room-lectures/.test(l)).slice(-2).join(' | ').slice(0, 300));
    // The program page edits the same page
    const full = await p.locator('.ol-item.open .ol-more a').first().getAttribute('href');
    await p.goto(U + full + (full.includes('?') ? '&' : '?') + 'tab=landing'); await p.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
    const L = p.locator('#landing');
    ck(`${name}: the program page's Landing page shows the saved words`, (await L.locator('label', { hasText: 'Opening sentence' }).locator('textarea').inputValue()) === `A free monthly gathering, ${name}.`);
    ck(`${name}: …and the page's address`, /living-room-lectures/.test(await p.locator('#landing').evaluate(e => e.closest('details, section, div')?.innerText || '')));
    // Nothing can build over it, connect to it or unpublish it
    const tries = await Promise.all(['build', 'connect', 'unpublish'].map(action => api({ action, series: 'living-room-lectures', slug: 'living-room-lectures', link: 'https://example.com/x', pricing: { kind: 'free' } })));
    ck(`${name}: Build, Connect and Back to draft are refused for it`, tries.every(t => t.status === 400 && /one page for all/.test(t.error || '')), JSON.stringify(tries).slice(0, 300));
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    ck(`${name}: no page errors`, !errs.length, errs.join(' | '));
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
