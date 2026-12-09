// Ads › Autonomy in a browser (run by ads-autonomy.sh after ads-autonomy-api.mjs a, on the same app: jobs live, Meta switch on at the mock, Make's Ad Agent OFF, every step at Recommend only).
// The tab, the three lamps, the kill switch, a card per step with Off | Recommend only | On, the confirm dialog (On needs it and says exactly what it will do and that the locks must be open),
// who and when, limits, the track record ("not enough decisions yet"); the Ads role reads but cannot change; Floss has no tab; 1360px and 390px (no sideways scroll, 44px taps). Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const state = async () => (await (await fetch(U + '/api/ops/ads-autonomy', { headers: { Cookie: `ep_ops=${DIRECTOR}` } })).json());
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(String(e))); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); return p; };
  const p = await as(DIRECTOR), main = pg => pg.locator('main').first().innerText();
  const step = (pg, name) => pg.locator(`section[aria-label="${name}"]`);
  const PAUSE = 'Pause ad sets that are not converting', SCALE = 'Raise the budget of ad sets that are winning';
  console.log('-- the page (director, 1360px)');
  await p.goto(U + '/ops/ads?view=autonomy&fresh=1'); await p.waitForSelector('[aria-label="The three locks"]'); await p.waitForSelector(`section[aria-label="${PAUSE}"]`);
  const tabs = await p.locator('nav[aria-label="ads views"] a').allInnerTexts();
  ck('the Ads place has five tabs and Settings › Detailed controls is current', tabs.join() === 'Live,Built in Ops,Next steps,What works,Settings' && (await p.locator('nav[aria-label="ads views"] a[aria-current=page]').innerText()) === 'Settings' && (await p.locator('.ads-subnav a[aria-current=page] b').innerText()) === 'Detailed controls', tabs.join());
  ck('opening the page posts nothing', p.posts.length === 0);
  ck('three lamps, each open or closed with what it means', (await p.locator('.ads-lamp').count()) === 3 && /Back-office jobs \(OPS_LIVE\): open/.test(await main(p)) && /Meta safety switch \(META_ADS_LIVE\): open/.test(await main(p)) && /Make’s Ad Agent mode: open/.test(await main(p)) && /Make’s Ad Agent is OFF/.test(await main(p)));
  ck('“All three open” is said', /All three open/.test(await main(p)));
  ck('the big kill switch is there, with its meaning, and is not paused', await p.getByRole('button', { name: 'Pause all automatic changes' }).count() === 1 && /Not paused/.test(await p.locator('[aria-label="Pause all automatic changes"]').first().innerText()));
  ck('five step cards (the two that change Meta, then the three of Build 3); the first two have the scope in words and all have today’s three counts', (await p.locator('.ads-step').count()) === 5 && /Ad sets in campaigns built in Ops/.test(await step(p, PAUSE).innerText()) && /Changes made today\s*0/.test(await step(p, PAUSE).innerText()) && /Would have done today/.test(await step(p, SCALE).innerText()) && /Held back by a limit today/.test(await step(p, SCALE).innerText()));
  ck('both start as Recommend only (the pressed button), and say who set them (or that it is the starting state)', await step(p, PAUSE).locator('[aria-label^="State of"] button[aria-pressed=true]').innerText() === 'Recommend only' && await step(p, SCALE).locator('[aria-label^="State of"] button[aria-pressed=true]').innerText() === 'Recommend only' && /starting state|Set by/.test(await step(p, PAUSE).innerText()));
  ck('the track record says “not enough decisions yet”', /Not enough decisions yet/.test(await step(p, PAUSE).locator('[aria-label^="Track record"]').innerText()));
  ck('the limits are there with their starting numbers', await step(p, PAUSE).locator('input[aria-label="Most ad sets or ads paused in a day"]').inputValue() === '5' && await step(p, SCALE).locator('input[aria-label^="Most the total daily budget"]').inputValue() === '20' && await step(p, PAUSE).locator('input[aria-label="Most automatic changes in an hour"]').inputValue() === '30');
  ck('no ceiling anywhere on the page', !/ceiling/i.test(await main(p).then(t => t.replace(/ad set’s own ceiling/g, ''))));

  console.log('-- turning On needs the confirm dialog');
  await step(p, PAUSE).getByRole('button', { name: 'On', exact: true }).click(); await p.waitForSelector('dialog[open]');
  const dtext = await p.locator('dialog[open]').innerText();
  ck('the dialog names the step, says exactly what it will do, and that the three locks must also be open', /Turn on “Pause ad sets that are not converting”\?/.test(dtext) && /turn OFF, in Meta, any ad set whose return/.test(dtext) && /1\.2×/.test(dtext) && /all three locks are open/.test(dtext) && /name and the time are recorded/.test(dtext));
  await p.getByRole('button', { name: 'Cancel' }).click(); await wait(300);
  ck('Cancel changes nothing', (await state()).steps[0].state === 'recommend' && p.posts.length === 0 && await p.locator('dialog[open]').count() === 0);
  await step(p, PAUSE).getByRole('button', { name: 'On', exact: true }).click(); await p.waitForSelector('dialog[open]');
  await p.getByRole('button', { name: 'Yes, turn it on' }).click(); await p.waitForFunction(() => document.querySelector('[aria-label="Pause ad sets that are not converting"] button[aria-pressed=true]')?.textContent === 'On');
  const st = await state();
  ck('now On, with who and when, on the page and in the history', st.steps[0].state === 'on' && /Set by .+, /.test(await step(p, PAUSE).innerText()) && /changed “Pause ad sets that are not converting” from Recommend only to On/.test(await main(p)));
  ck('the other step is untouched', await step(p, SCALE).locator('[aria-label^="State of"] button[aria-pressed=true]').innerText() === 'Recommend only');
  await step(p, PAUSE).getByRole('button', { name: 'Off', exact: true }).click(); await p.waitForFunction(() => document.querySelector('[aria-label="Pause ad sets that are not converting"] button[aria-pressed=true]')?.textContent === 'Off');
  ck('Off needs no dialog', (await state()).steps[0].state === 'off' && await p.locator('dialog[open]').count() === 0);
  await step(p, PAUSE).getByRole('button', { name: 'Recommend only' }).click(); await p.waitForFunction(() => document.querySelector('[aria-label="Pause ad sets that are not converting"] button[aria-pressed=true]')?.textContent === 'Recommend only');

  console.log('-- limits');
  const lim = step(p, PAUSE).locator('input[aria-label="Most ad sets or ads paused in a day"]');
  await lim.fill('3'); await step(p, PAUSE).getByRole('button', { name: 'Save limits' }).click(); await p.waitForSelector('text=Limits saved.');
  ck('saved: the limit is 3 now', (await state()).steps[0].limits.max_pauses_day === 3 && await lim.inputValue() === '3');
  await lim.fill('0'); await step(p, PAUSE).getByRole('button', { name: 'Save limits' }).click(); await p.waitForSelector('text=needs a whole number');
  ck('a silly number is refused in plain words and nothing changes', /whole number from 1 to 100/.test(await main(p)) && (await state()).steps[0].limits.max_pauses_day === 3);
  await lim.fill('5'); await step(p, PAUSE).getByRole('button', { name: 'Save limits' }).click(); await wait(500);

  console.log('-- the kill switch');
  await p.getByRole('button', { name: 'Pause all automatic changes' }).click(); await p.waitForSelector('text=Let automatic changes work again');
  ck('pressed: it says Paused, who and when, and the steps say they act as Recommend only if they are On', (await state()).kill.on === true && /Paused/.test(await p.locator('[aria-label="Pause all automatic changes"]').first().innerText()) && /Switched on by .+, /.test(await p.locator('[aria-label="Pause all automatic changes"]').first().innerText()));
  await step(p, SCALE).getByRole('button', { name: 'On', exact: true }).click(); await p.getByRole('button', { name: 'Yes, turn it on' }).click(); await p.waitForFunction(() => /acting as Recommend only/.test(document.querySelector('[aria-label="Raise the budget of ad sets that are winning"]')?.textContent || ''));
  ck('a step set On while paused says “On, acting as Recommend only”', /On, acting as Recommend only/.test(await step(p, SCALE).innerText()));
  await step(p, SCALE).getByRole('button', { name: 'Recommend only' }).click(); await wait(500);
  await p.getByRole('button', { name: 'Let automatic changes work again' }).click(); await p.waitForSelector('text=Not paused');
  ck('and it can be let go again', (await state()).kill.on === false);
  await p.screenshot({ path: path.join(OUT, 'ads/autonomy-1360.png'), fullPage: true });

  console.log('-- the Ads role reads, and cannot change');
  const rb = await as(cookie('rebecka@example.com'));
  await rb.goto(U + '/ops/ads?view=autonomy'); await rb.waitForSelector(`section[aria-label="${PAUSE}"]`);
  ck('the same page, with no state buttons, no kill button, no limit boxes and no Save', await rb.locator('.ads-seg button').count() === 0 && await rb.getByRole('button', { name: 'Pause all automatic changes' }).count() === 0 && await rb.locator('.ads-limits input').count() === 0 && await rb.getByRole('button', { name: 'Save limits' }).count() === 0);
  ck('it says only directors can change it, and shows the state', /Only directors can change this/.test(await main(rb)) && /Recommend only\./.test(await step(rb, PAUSE).innerText()));
  const fl = await as(cookie('floss@example.com')); const r = await fl.goto(U + '/ops/ads?view=autonomy', { waitUntil: 'domcontentloaded' });
  ck('Floss has no Autonomy page', !/Raise the budget of ad sets that are winning/.test(await fl.content()), fl.url());

  console.log('-- phone width (390px)');
  const ph = await as(DIRECTOR, { width: 390, height: 800 });
  await ph.goto(U + '/ops/ads?view=autonomy'); await ph.waitForSelector(`section[aria-label="${PAUSE}"]`);
  ck('the page does not scroll sideways', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ck('nothing is wider than the screen', await ph.evaluate(() => [...document.querySelectorAll('.ops-shell main *')].filter(e => !e.closest('.ads-scroll, .ops-table-wrap') && e.getBoundingClientRect().right > innerWidth + 1).length === 0));
  ck('the lamps stack in one column', await ph.evaluate(() => new Set([...document.querySelectorAll('.ads-lamp')].map(e => Math.round(e.getBoundingClientRect().left))).size === 1));
  ck('tap targets are at least 44px (state buttons, kill switch, Save limits, number boxes)', await ph.evaluate(() => [...document.querySelectorAll('.ads-autonomy button, .ads-autonomy input')].every(e => e.getBoundingClientRect().height >= 43)));
  await ph.getByRole('button', { name: 'On', exact: true }).first().click(); await ph.waitForSelector('dialog[open]');
  ck('the confirm dialog fits the phone and its buttons are big enough', await ph.evaluate(() => { const d = document.querySelector('dialog[open]').getBoundingClientRect(); return d.left >= 0 && d.right <= innerWidth + 1 && [...document.querySelectorAll('dialog[open] button')].every(e => e.getBoundingClientRect().height >= 43); }));
  await ph.screenshot({ path: path.join(OUT, 'ads/autonomy-390.png'), fullPage: true });
  await ph.getByRole('button', { name: 'Cancel' }).click();
  ck('no page errors', [p, rb, fl, ph].every(x => x.errs.length === 0), [p, rb, fl, ph].map(x => x.errs.join()).join());
  await b.close();
  console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', String(e).slice(0, 400)); process.exit(1); });
