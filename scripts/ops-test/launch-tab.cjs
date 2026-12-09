// The program page's Launch tab: the "What is a launch?" explainer, and "New launch" filled in from the program (dates, tag,
// a "Filled in from this program" list, "Skip to review" straight to the dated steps). Desktop and phone. Mock only; nothing is created. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  for (const [label, vp] of [['desktop', { width: 1360, height: 1000 }], ['phone', { width: 390, height: 844 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(U + '/ops/programs?layout=list'); await p.waitForSelector('.pg-table');
    const href = await p.locator('.pg-name', { hasText: /^Sādhana School — / }).first().getAttribute('href');
    await p.goto(U + href.split('?')[0] + '?tab=launch');
    try { await p.waitForSelector('section[aria-label="What a launch is"]:visible', { timeout: 60000 }); } catch (e) { console.log(p.url(), (await p.locator('main.ops').innerText()).slice(0, 600)); throw e; }
    const about = await p.locator('section[aria-label="What a launch is"]:visible').innerText();
    ck(`${label}: the explainer says what a launch is and names the other tabs`, /getting people to sign up/.test(about) && /Sessions/.test(about) && /Faculty/.test(about) && /Circle/.test(about), about.slice(0, 120));
    ck(`${label}: it lists emails, the timeline milestones and Meta ads`, /Emails/.test(about) && /landing page/i.test(about) && /Meta ads/.test(about));
    await p.getByRole('button', { name: 'New launch' }).click(); await p.waitForSelector('section[aria-label="New launch"]:visible');
    ck(`${label}: the name is filled in`, (await p.locator('section[aria-label="New launch"]:visible input').first().inputValue()).length > 0);
    const filled = await p.locator('.em-filled:visible').innerText().catch(() => '');
    ck(`${label}: "Filled in from this program" lists the dates`, /Filled in from this program/.test(filled) && /(Term starts|First session|First day|The lecture|The interview)/.test(filled), filled);
    await p.getByRole('button', { name: 'Skip to review' }).click(); await p.waitForSelector('text=Check each step');
    ck(`${label}: Skip to review lands on the dated steps`, await p.locator('section[aria-label="New launch"]:visible .em-row').count() > 0);
    ck(`${label}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    ck(`${label}: no page errors`, !errs.length, errs.join(' | '));
    if (label === 'desktop') await p.screenshot({ path: path.join(__dirname, 'out/launch-tab-review.png'), fullPage: true });
    await ctx.close();
  }
  await b.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
