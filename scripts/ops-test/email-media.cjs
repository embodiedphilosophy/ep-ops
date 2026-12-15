// Replays that didn't post, on Today (Dec 15 2026: no longer a Program Design tab): the old Media addresses land there, the late replay shows
// with its step and why, a bad link is refused, a pasted link takes it off the list; desktop and phone. Mock only. Needs a fresh run.sh.
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs'), cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim().replace(/^ep_ops=/, '');
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(U + '/ops/content?tab=media'); ck(`${name}: the old Content → Media link lands on the new page`, /\/ops\/?(#replays)?$/.test(new URL(p.url()).pathname + new URL(p.url()).hash));
    const box = '[aria-label="Replays that didn’t post"]';
    await p.waitForSelector(`${box} li`);
    ck(`${name}: each late replay says how far it got`, await p.locator(`${box} li .st.red`).count() >= 1);
    const li = p.locator(`${box} li`).first(), title = await li.locator('b').innerText(), before = await p.locator(`${box} li`).count();
    await li.locator('input').fill('not a link'); await li.getByRole('button', { name: 'Save link' }).click(); await p.waitForSelector('text=Paste the Circle link');
    ck(`${name}: a bad link is refused in plain words`, true);
    await li.locator('input').fill(`https://community.example.com/c/replays/${name}`); await li.getByRole('button', { name: 'Save link' }).click();
    await p.waitForFunction(([sel, n]) => document.querySelectorAll(`${sel} li`).length < n, [box, before], { timeout: 15000 }).catch(() => {});
    await p.waitForSelector(`text=${title}: replay link saved.`).catch(() => {});
    ck(`${name}: the replay left the list once its link was saved`, await p.locator(`${box} li`).count() === before - 1);
    ck(`${name}: no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    await p.screenshot({ path: `${__dirname}/out/email-media-${name}.png`, fullPage: true });
    ck(`${name}: no page errors`, !errs.length); if (errs.length) console.log(errs); await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
