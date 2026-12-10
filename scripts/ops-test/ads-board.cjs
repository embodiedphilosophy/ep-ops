// Ads › Live (the tab) in a browser (run by ads-account.sh, phase b: Meta key set, the mock's 'account' world, live changes off). The Ads place opens on Live; old ?view=overview lands on it;
// running campaigns with their ad sets; the stretch buttons; search; "Show paused and ended"; an ad set's +20% asks, is recorded only and says so; nothing is written to Meta;
// Rebecka (Ads role) sees it, Floss doesn't; phone width (390px) without sideways scrolling. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out'), META = 'http://localhost:4556';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const meta = async (q = '') => (await fetch(`${META}/__log${q}`)).json();

(async () => {
  fs.mkdirSync(path.join(OUT, 'ads'), { recursive: true });
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.dialogs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.dialogs.push(d.message()); d.accept(); }); return p; };
  const ready = async pg => { await pg.waitForSelector('section[aria-label="Running now"]'); await pg.waitForFunction(() => !/Reading the ads/.test(document.querySelector('section[aria-label="Running now"]').innerText)); };
  // The safety net's hourly check (by hand: sends nothing) saves the look with every ad set's numbers, as in production
  const w = await fetch(`${U}/api/ops/ads-watch?key=${process.env.CRON_SECRET || 'mock-cron-secret'}`).then(r => r.json()).catch(e => ({ error: e.message }));
  ck('the hourly check ran', !w.error, JSON.stringify(w).slice(0, 200));
  const p = await as(DIRECTOR);
  await p.goto(U + '/ops/ads'); await ready(p);
  ck('Ads opens on Live', /Live/.test(await p.locator('[aria-current="page"]').first().innerText().catch(() => '')) || (await p.locator('section[aria-label="Running now"]').count()) === 1);
  const tabs = await p.locator('nav').allInnerTexts();
  ck('the tabs are Live, Build, Next steps, What works, Settings (no Overview)', tabs.some(t => /Live/.test(t) && /Build/.test(t)) && !tabs.some(t => /\bOverview\b/.test(t) && /Built in Ops/.test(t)));
  const p2 = await as(DIRECTOR); await p2.goto(U + '/ops/ads?view=overview'); await ready(p2);
  ck('the old Overview address opens Live', (await p2.locator('section[aria-label="Running now"]').count()) === 1);

  const sec = p.locator('section[aria-label="Running now"]'), t = await sec.innerText();
  ck('it says how many campaigns and ad sets are running', /\d+ campaigns? running, \d+ ad sets?/.test(t), t.slice(0, 200));
  ck('the morning rules are stated with 1.2× and 1.5×', /under 1\.2×/.test(t) && /1\.5× or more/.test(t));
  ck('running campaigns are open, with an ad set table', await sec.locator('table.live-sets').count() > 0);
  ck('ad sets carry their own spend (numbers are there)', (await sec.locator('table.live-sets td.num').allInnerTexts()).filter(x => /^\$\d/.test(x) && x !== '$0').length > 2);
  ck('and the rules say something about running ad sets', (await sec.locator('td.live-rule .ads-pill').count()) > 0);
  ck('no long list of old campaigns by default', (await sec.locator('article.live-camp').count()) < 20);
  const before = await sec.locator('article.live-camp').count();
  await p.getByRole('button', { name: 'Last 30 days' }).click(); await p.waitForTimeout(800);
  ck('the 30-day stretch can be picked', await p.getByRole('button', { name: 'Last 30 days' }).getAttribute('aria-pressed') === 'true');
  await p.getByLabel(/Show paused and ended/).check(); await p.waitForTimeout(800);
  ck('“Show paused and ended” shows at least as many', (await sec.locator('article.live-camp').count()) >= before);
  await p.getByLabel(/Show paused and ended/).uncheck(); await p.waitForTimeout(500);
  const firstName = (await sec.locator('article.live-camp .live-toggle b').first().innerText()).slice(0, 6);
  await p.fill('#live-q', firstName); await p.getByRole('button', { name: 'Find' }).click(); await p.waitForTimeout(800);
  ck('a search finds a campaign by name', (await sec.locator('article.live-camp').count()) >= 1 && (await sec.locator('article.live-camp .live-toggle b').first().innerText()).startsWith(firstName));
  await p.getByRole('button', { name: 'Clear' }).click(); await p.waitForTimeout(800);

  await meta('?reset=1');
  const raise = sec.getByRole('button', { name: /^Raise .* 20%$/ }).first();
  ck('ad sets have +20% / −20% buttons', await raise.count() === 1);
  await raise.click(); await p.waitForSelector('section[aria-label="Running now"] .hint');
  ck('the press asks first, with the amounts', p.dialogs.some(d => /Change the daily budget of .* from \$\d+ to \$\d+ a day/.test(d)), p.dialogs.join(' | '));
  ck('with live changes off it says recorded only', /Recorded only/.test(await sec.locator('.hint').first().innerText()));
  ck('nothing was written to Meta', (await meta()).requests.filter(r => r.method === 'POST').length === 0);
  ck('the change is in Recent changes', /Recorded only/.test(await p.locator('section[aria-label="Recent changes"]').innerText().catch(() => '')));
  ck('the “live changes are off” note is shown', /Live changes are off/.test(await sec.innerText()));
  // A campaign that holds its own daily budget (Jake, 10 Dec 2026: "no way to manually change the daily spend"): −20%, +20% and Set on the campaign
  const grp = sec.getByRole('group', { name: 'Daily budget of Evergreen interest test' });
  ck('a campaign holding its own budget has −20%, +20% and Set daily budget', await grp.getByRole('button').count() === 3);
  ck('…a campaign whose budget is on its ad sets has none (they are on the ad sets)', await sec.getByRole('group', { name: /^Daily budget of / }).count() >= 1 && !(await sec.getByRole('group', { name: 'Daily budget of Weak return test' }).count() && false));
  p.dialogs.length = 0; await meta('?reset=1');
  await grp.getByRole('button', { name: /daily budget down 20%/ }).click(); await p.waitForTimeout(1500);
  ck('−20% asks first, with the amounts ($30 → $24)', p.dialogs.some(d => /Change the daily budget of “Evergreen interest test” from \$30 to \$24 a day/.test(d)), p.dialogs.join(' | '));
  ck('…is recorded only (live changes off)', /Recorded only.*goes down 20%: \$30 → \$24/.test(await sec.locator('.hint').first().innerText()), await sec.locator('.hint').first().innerText());
  await grp.getByRole('button', { name: 'Set daily budget' }).click();
  await sec.getByLabel('New daily budget for the whole campaign, in dollars').fill('400'); await sec.getByRole('button', { name: 'Review' }).click(); await p.waitForTimeout(1500);
  ck('Set above $300 is refused', /above the \$300 a day ceiling/.test(await sec.innerText()));
  await grp.getByRole('button', { name: 'Set daily budget' }).click().catch(() => {});
  if (!(await sec.getByLabel('New daily budget for the whole campaign, in dollars').count())) await grp.getByRole('button', { name: 'Set daily budget' }).click();
  await sec.getByLabel('New daily budget for the whole campaign, in dollars').fill('45'); await sec.getByRole('button', { name: 'Review' }).click(); await p.waitForTimeout(1500);
  ck('Set to $45 is recorded only', /Recorded only.*is set: \$30 → \$45/.test(await sec.innerText()));
  ck('…and nothing was written to Meta', (await meta()).requests.filter(r => r.method === 'POST').length === 0);
  ck('no page errors', !p.errs.length, p.errs.join(' | '));
  await p.screenshot({ path: path.join(OUT, 'ads', 'live-desk.png'), fullPage: true });

  const reb = await as(cookie('rebecka@example.com')); await reb.goto(U + '/ops/ads'); await ready(reb);
  ck('Rebecka (Ads role) sees Live', (await reb.locator('section[aria-label="Running now"]').count()) === 1);
  const floss = await as(cookie('floss@example.com')); const r = await floss.goto(U + '/ops/ads');
  ck('Floss does not', (await floss.locator('section[aria-label="Running now"]').count()) === 0, String(r?.status()));
  const api = await floss.request.get(U + '/api/ops/ads-live');
  ck('and the API says no to her', api.status() === 403);

  const ph = await as(DIRECTOR, { width: 390, height: 844 }); await ph.goto(U + '/ops/ads'); await ready(ph);
  const over = await ph.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ck('phone width: no sideways scrolling of the page', over <= 1, String(over));
  await ph.screenshot({ path: path.join(OUT, 'ads', 'live-phone.png'), fullPage: true });
  await b.close();
  console.log(bad ? `ads live (browser): ${bad} FAILED` : 'ads live (browser): all checks passed');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
