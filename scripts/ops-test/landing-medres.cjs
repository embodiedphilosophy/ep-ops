// Programs › Meditation Resolution › Landing page: the form takes the page's own layout (the symposium: days pairing a meditation
// and a lecture, session times, the sūtras, pay-what-you-can tiers, where next), opens filled in from the website, and saves to
// Site Landing Pages under the event (Meditation Resolution is one row, with no series), keeping the layout; the Kālī form keeps
// the season layout. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const logText = () => fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const open = async vp => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const p = await open({ width: 1360, height: 1000 });
  const key = `${new Date(Date.now() + 37 * 864e5).toISOString().slice(0, 10)}-event`;
  await p.goto(`${U}/ops/programs/${key}?tab=landing`); await p.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  const L = p.locator('#landing');
  const legends = await L.locator('legend').allInnerTexts();
  ck('a one-event program gets its Landing page section', legends.length > 5);
  ck('the form follows the page’s own layout', ['The days', 'The source texts', 'Pay what you can', 'After it ends'].every(t => legends.includes(t)) && !legends.includes('What’s included'), legends.join(' | '));
  ck('…filled in: the title, both days, the tiers', await L.locator('.lp-sec', { hasText: 'The top of the page' }).locator('label', { hasText: /^Title/ }).locator('input').inputValue() === 'Meditation Resolution 2027'
    && await L.locator('[aria-label="Days"] .lp-item').count() === 2 && await L.locator('[aria-label="Suggested amounts"] .lp-item').count() === 2);
  ck('…a day’s text colour and the suggested amount; titles, descriptions and times are left to the sessions', /come from the program’s sessions/.test(await L.locator('.lp-ed > p.hint').first().innerText())
    && await L.locator('[aria-label="Days"] .lp-item').first().locator('label', { hasText: 'Lecture: title' }).count() === 0
    && await L.locator('[aria-label="Days"] .lp-item').first().locator('select').inputValue() === 'dark'
    && await L.locator('[aria-label="Suggested amounts"] .lp-item').nth(1).locator('input[type=checkbox]').isChecked());
  ck('the checkout sits with the prices', await L.locator('.lp-sec', { hasText: 'Pay what you can' }).getByRole('textbox', { name: 'Checkout (where the buttons go)' }).inputValue() === 'https://kit.example.org/products/medres');
  // Edit: the meditation time, a day's lecture, a tier, a new "where next"
  await L.locator('label', { hasText: /^Subtitle/ }).locator('input').fill('A New Year Symposium on Attention');
  await L.locator('[aria-label="Days"] .lp-item').first().locator('label', { hasText: 'Lecture: tradition' }).locator('input').fill('Classical Yoga and Sāṃkhya');
  await L.locator('[aria-label="Suggested amounts"] .lp-item').first().locator('input[type=checkbox]').check();
  await L.locator('[aria-label="Where to go next"]').getByRole('button', { name: '+ Add' }).click();
  const nx = L.locator('[aria-label="Where to go next"] .lp-item').nth(1);
  await nx.locator('label', { hasText: 'Title' }).locator('input').fill('Wisdom School');
  await nx.locator('label', { hasText: 'Link' }).locator('input').fill('/wisdom-school');
  await L.getByRole('button', { name: 'Save the landing page' }).click();
  await p.waitForFunction(() => /Saved/.test(document.querySelector('#landing .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  ck('it saves to Site Landing Pages under the event', /Site Landing Pages.*meditation-resolution.*E\d+/.test(logText()), logText().split('\n').filter(l => /Landing Pages/.test(l)).slice(-2).join(' | ').slice(0, 300));
  await p.reload(); await p.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  ck('reopened: still the symposium layout, with the edits', (await L.locator('legend').allInnerTexts()).includes('The days')
    && await L.locator('label', { hasText: /^Subtitle/ }).locator('input').inputValue() === 'A New Year Symposium on Attention'
    && await L.locator('[aria-label="Days"] .lp-item').first().locator('label', { hasText: 'Lecture: tradition' }).locator('input').inputValue() === 'Classical Yoga and Sāṃkhya'
    && await L.locator('[aria-label="Suggested amounts"] .lp-item').first().locator('input[type=checkbox]').isChecked()
    && await L.locator('[aria-label="Where to go next"] .lp-item').count() === 2);
  ck('it stays live (the page has a folder of its own)', /Live/.test(await L.locator('.lp-top').innerText()));
  // …and right in the program's card in Programs
  await p.goto(U + '/ops/programs?program=special'); await p.waitForSelector('.ol-sec');
  const card = p.locator('.ol-item', { hasText: 'Meditation Resolution' }).first();
  await card.locator('summary').first().click(); await card.locator('.ol-lp').waitFor({ timeout: 15000 });
  ck('the card has a Landing page row with a real link to the page', /lp\/meditation-resolution/.test(await card.locator('.ol-lp a.ol-link').getAttribute('href')));
  await card.getByRole('button', { name: 'Edit the page' }).click(); await card.locator('.ol-lp .lp-ed').waitFor({ timeout: 20000 });
  ck('…which opens the same form, with the saved edits', (await card.locator('.ol-lp legend').allInnerTexts()).includes('The days') && await card.locator('.ol-lp label', { hasText: /^Subtitle/ }).locator('input').inputValue() === 'A New Year Symposium on Attention');
  // Kālī keeps its season form
  await p.goto(U + '/ops/programs/P-ss-winter-2027?tab=landing'); await p.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  const kl = await L.locator('legend').allInnerTexts();
  ck('the Kālī page keeps the season layout', kl.includes('What’s included') && !kl.includes('The days'), kl.join(' | '));
  // A program with a row standing for the whole of it: that row isn't one of its sessions; same-day sessions by time
  const g = await p.evaluate(async () => (await fetch('/api/ops/program?series=test-symposium')).json());
  ck('the whole-program row is marked, not listed as a session', g.sessions.filter(x => x.umbrella).length === 1 && g.sessions.filter(x => !x.umbrella).map(x => x.values.Time).join() === '9am ET,2pm ET', JSON.stringify(g.sessions.map(x => [x.event, x.umbrella])));
  await p.goto(U + '/ops/programs?layout=sessions'); await p.waitForSelector('.ol-sec');
  const ts = await p.locator('.ol-item', { hasText: 'Test Symposium' }).allInnerTexts();
  ck('By session shows its two sessions, morning first, not the whole-program row', ts.length === 2 && /9am/.test(ts[0]) && /2pm/.test(ts[1]), ts.join(' || '));
  // Phone
  const ph = await open({ width: 390, height: 800 }); await ph.goto(`${U}/ops/programs/${key}?tab=landing`); await ph.locator('#landing .lp-ed').waitFor({ timeout: 20000 });
  ck('phone width: no sideways scroll', await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('no page errors', [p, ph].every(x => !x.errs.length), [p, ph].flatMap(x => x.errs).join(' | '));
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
