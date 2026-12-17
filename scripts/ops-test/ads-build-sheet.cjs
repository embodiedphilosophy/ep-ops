// Ad Campaigns › Build dashboard on the Meta mock's 'build' world (a Meditation-Resolution-like campaign). Needs run.sh with MOCK_META=ready.
// Run: node scripts/ops-test/ads-build-sheet.cjs
const { chromium } = require('./pw.cjs');
const fs = require('fs'), cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  await fetch('http://localhost:4556/__world?name=build');
  const b = await chromium.launch();
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } }); await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(U + '/ops/campaigns?view=build', { waitUntil: 'networkidle' });
    const t = await p.locator('main.ops').innerText();
    ck(`${vw}: opens on Meditation Resolution`, await p.locator('select[name=c]').inputValue() === 'B_MR', await p.locator('select[name=c]').inputValue());
    ck(`${vw}: five targeting groups with their audiences and members left out`, /MR27 · Quiz takers/.test(t) && /Left out: All members/.test(t) && /Interests: Meditation, Yoga/.test(t));
    ck(`${vw}: 18 of 20 pictures (ad 5 has two placements), empty ones show their size`, (await p.locator('.mk-pics img').count()) === 18 && (await p.locator('.mk-pics .mk-slot-empty').count()) === 2);
    ck(`${vw}: five texts, five headlines, the description, the link, three of five buttons`, /Primary text 5/.test(t) && /Headline 5/.test(t) && /Jan 1–5/.test(t) && /example.test\/lp\/meditation-resolution/.test(t) && /Sign up/.test(t) && /Get offer/.test(t) && (await p.locator('.mk-slots li .mk-slot-empty').count()) === 2);
    if (vw === 'desktop') await p.screenshot({ path: `${__dirname}/out/build-sheet-desktop.png`, fullPage: true });
    await p.goto(U + '/ops/campaigns?view=build&c=template', { waitUntil: 'networkidle' });
    ck(`${vw}: the empty template shows every box to fill`, (await p.locator('.mk-group.empty').count()) === 5 && (await p.locator('.mk-pics .mk-slot-empty').count()) === 20);
    ck(`${vw}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    ck(`${vw}: no page errors`, !errs.length, errs.join(' | '));
    await c.close();
  }
  await fetch('http://localhost:4556/__world?name=');
  await b.close(); process.exit(bad ? 1 : 0);
})();
