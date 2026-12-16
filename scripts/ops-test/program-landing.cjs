// A program's landing page on its page in Ops: the website feed's page for the program (by series, else by its first day) shows under Links,
// its checkout stands in only for a missing registration link (this one has its own, which a new launch also starts with). Read only. Fresh run.sh.
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs'), cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim().replace(/^ep_ops=/, '');
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(), errs = [], posts = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('**/api/**', r => { if (r.request().method() === 'POST') { posts.push(r.request().url()); return r.abort(); } return r.continue(); });
    await p.goto(U + `/ops/programs/${new Date(Date.now() + 37 * 864e5).toISOString().slice(0, 10)}-event?view=checklist`); await p.waitForSelector('[aria-label="Links"]');
    const links = await p.locator('[aria-label="Links"]').innerText(); if (process.env.DEBUG) console.log(links);
    ck(`${name}: Links names the landing page`, /Landing page\s*\S*\/lp\/meditation-resolution/.test(links));
    ck(`${name}: the program's own registration link wins over the landing page's checkout`, links.includes('enroll.embodiedphilosophy.com/resolution') && !links.includes('the landing page’s checkout'));
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    await p.goto(U + `/ops/programs/${new Date(Date.now() + 37 * 864e5).toISOString().slice(0, 10)}-event?tab=launch`); await p.getByRole('button', { name: 'New launch' }).click();
    await p.getByRole('button', { name: 'Next: key dates' }).click();
    ck(`${name}: a new launch starts with a landing page link (the program's own sign-up link wins over the /lp/ page)`, (await p.locator('.em-f:has(.cap:has-text("Landing page link")) input').inputValue()) === 'https://enroll.embodiedphilosophy.com/resolution');
    await p.goto(U + `/ops/programs/${new Date(Date.now() + 37 * 864e5).toISOString().slice(0, 10)}-event?view=checklist`); await p.waitForSelector('[aria-label="Links"]');
    ck(`${name}: no page errors, nothing posted`, !errs.length && !posts.length); if (errs.length) console.log(errs);
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
