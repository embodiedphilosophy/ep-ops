// The Safety net page and its settings section with the database out of use (run by ads-outage.sh after ads-outage-api.mjs q, on the same app): the plain reason, no empty board, no
// horizontal scroll at phone width, no phone number, no page error. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  for (const [label, vp] of [['desktop', { width: 1360, height: 900 }], ['phone', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]);
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto(U + '/ops/ads?view=safety'); await p.waitForSelector('.ads-mode');
    const t = await p.locator('main').first().innerText();
    ck(`${label}: the Safety net page says the database can’t be used right now, with the reason and where to look`, /database can’t be used right now/.test(t) && /Reason: the database host says a limit was reached/.test(t) && /Check Neon/.test(t), t.slice(0, 300));
    ck(`${label}: it does not show an empty board or "nothing is wrong"`, !/The seven checks/.test(t) && !/Nothing is wrong/.test(t));
    ck(`${label}: no phone number on it`, !/\+\d[\d ()-]{8,}/.test(t));
    ck(`${label}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.goto(U + '/ops/settings?view=connections&s=ads-safety'); await p.waitForTimeout(1500);
    const s = await p.locator('main').first().innerText();
    ck(`${label}: the Settings section says the same instead of a blank form`, /database can’t be used right now/.test(s) && /limit was reached/.test(s), s.slice(0, 300));
    ck(`${label}: no page error`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
