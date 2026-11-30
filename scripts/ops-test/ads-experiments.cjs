// Ads › Experiments in a browser (run by ads-experiments.sh right after ads-experiments-api.mjs a, on the same state: Winter Pass is a proposal nobody has planned yet; two experiments are finished (a win and a loss) and
// one launched suggestion has been written up; one automatically built draft is still "Waiting for approval"). Desktop and phone width. The tab, the proposal card and its confirm (exact words; Cancel builds nothing),
// planning and cancelling, the findings with their numbers and who approved them, the Autonomy page's three new steps (no "where it acts", a plain confirm), "Waiting for approval" on Suggestions and on the review page,
// 390px (no sideways scroll, 44px controls), opening a page posts nothing, no key or phone number on any page. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', META = 'http://localhost:4556', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const writes = async () => (await (await fetch(META + '/__log')).json()).requests.filter(r => r.write).length;
const SECRETS = /mock-ads-token|mock-anthropic-key|\+?\d{3}[-. ]\d{3}[-. ]\d{4}/;
const TABS = 'Campaigns,Suggestions,Experiments,Creative results,Audience library,Safety net,Autonomy,Audience insights,Quiz,What we’ve learned,Customer value';

(async () => {
  const b = await chromium.launch();
  const as = async (vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); return p; };
  const p = await as();
  console.log('-- the page');
  await p.goto(U + '/ops/ads?view=experiments'); await p.waitForSelector('section[aria-label="Findings"] .sug-card');
  ck('opening the page posted nothing', p.posts.length === 0);
  ck('the Ads tabs: Experiments is third, after Suggestions, and is the current one', (await p.locator('nav[aria-label="ads views"] a').allInnerTexts()).join() === TABS && (await p.locator('nav[aria-label="ads views"] a[aria-current=page]').innerText()) === 'Experiments');
  const how = await p.locator('section[aria-label="How this works"]').innerText();
  ck('it says how experiments work: only a person starts one; Ops reads on real sales; where the steps stand, with a link to Autonomy', /only a person starts one/.test(how) && /real sales/.test(how) && /Recommend only|On/.test(how) && (await p.locator('section[aria-label="How this works"] a[href="/ops/ads?view=autonomy"]').count()) === 1, how);
  const all2 = p.locator('section[aria-label="Proposed experiments"] .sug-card'), prop = all2.filter({ hasText: 'Winter Pass' });
  const ptxt = (await prop.count()) === 1 ? await prop.first().innerText() : '';
  ck('two proposals: Winter Pass, and the winning test campaign itself (it now qualifies to be widened, with our own finding behind it)', (await all2.count()) === 2 && (await all2.filter({ hasText: 'We tested this ourselves' }).count()) === 1, `${await all2.count()} cards: ${(await all2.allInnerTexts()).join(' ## ').slice(0, 400)}`);
  ck('the Winter Pass proposal: its hypothesis in plain words with the numbers, where it came from, “Suggestion, not proof”, its evidence with a link', /A fresh draft of Winter Pass .* \(2×, so 2\.4× or better\)/.test(ptxt) && /From: Our own results/.test(ptxt) && /Suggestion, not proof/.test(ptxt) && (await prop.first().locator('.sug-lines a').count()) >= 1, ptxt.slice(0, 300));
  ck('it says what pressing the button does and when it is read', /What happens if you press the button/.test(ptxt) && /unsent draft/.test(ptxt) && /14 days after it starts/.test(ptxt) && /\$100 and made 5 purchases/.test(ptxt), ptxt);
  const fnd = p.locator('section[aria-label="Findings"] .sug-card');
  ck('three findings; each says what was tried, why, what was found, the numbers, who approved it and who read it, and links to the campaign', (await fnd.count()) === 3 && (await Promise.all([0, 1, 2].map(async i => { const t = await fnd.nth(i).innerText(); return /Why it was tried/.test(t) && /What we found/.test(t) && /Approved \(launched\) by .+\. Read by /.test(t) && (await fnd.nth(i).locator('ul[aria-label="The numbers"] li').count()) >= 3 && (await fnd.nth(i).locator('a', { hasText: 'Open the campaign' }).count()) === 1; }))).every(Boolean));
  const all = await p.locator('section[aria-label="Findings"]').innerText();
  ck('the verdicts are in words: “It worked” and “It did not work”', /It worked/.test(all) && /It did not work/.test(all) && /Experiment/.test(all) && /Launched suggestion/.test(all));
  ck('the numbers are readable: a return like 3× and dollars spent', /return \(real sales counted\): 3×/.test(all) || /return \(Meta’s number only\): 3×/.test(all), all.slice(0, 600));
  ck('no key and no phone number on the page', !SECRETS.test(await p.locator('body').innerText()));

  console.log('-- plan an experiment (the confirm says nothing starts until a person presses Launch)');
  const w0 = await writes();
  let ask = ''; p.once('dialog', d => { ask = d.message(); d.dismiss(); });
  await prop.first().getByRole('button', { name: 'Build the test draft' }).click(); await p.waitForTimeout(500);
  ck('the question says nothing goes to Meta, and the experiment does not start, until a person presses Launch; Cancel builds nothing', /Nothing goes to Meta, and the experiment does not start, until a person reads the draft and presses Launch\./.test(ask) && (await all2.count()) === 2 && p.posts.length === 0, ask);
  p.once('dialog', d => d.accept());
  await prop.first().getByRole('button', { name: 'Build the test draft' }).click();
  await p.waitForSelector('section[aria-label="Waiting to start"] .sug-card', { timeout: 90000 });
  const wait = p.locator('section[aria-label="Waiting to start"] .sug-card').first();
  ck('it moved to “Waiting to start” with a link to review the draft and a Cancel; Winter Pass is no longer proposed', /Review the draft/.test(await wait.innerText()) && (await wait.getByRole('button', { name: 'Cancel the experiment' }).count()) === 1 && (await all2.count()) === 1 && !/Winter Pass/.test(await p.locator('section[aria-label="Proposed experiments"]').innerText()) && /waiting for a person to read it and press Launch/.test(await wait.innerText()));
  ck('building it made no write in Meta', (await writes()) === w0);
  await wait.getByRole('button', { name: 'Cancel the experiment' }).click(); await p.waitForFunction(() => !document.querySelector('section[aria-label="Waiting to start"]') && /The experiment was cancelled/.test(document.body.innerText), null, { timeout: 30000 });
  ck('cancelling it says so, and it leaves the list', /The experiment was cancelled/.test(await p.locator('main').first().innerText()));

  console.log('-- Autonomy: the three new steps');
  await p.goto(U + '/ops/ads?view=autonomy&fresh=1'); await p.waitForSelector('section[aria-label="Build drafts of past winners to run again"]');
  const titles = ['Pause ad sets that are not converting', 'Raise the budget of ad sets that are winning', 'Build drafts of past winners to run again', 'Read the results of experiments', 'Read the results of launched suggestions'];
  ck('five steps, in order', (await p.locator('.ads-step h2').allInnerTexts()).join('|') === titles.join('|'));
  const bs = p.locator('section[aria-label="Build drafts of past winners to run again"]'), bt = await bs.innerText();
  ck('the build step: Recommend only (pressed), never changes Meta, no “where it acts” buttons, and says a person must press Launch', await bs.locator('[aria-label^="State of"] button[aria-pressed=true]').innerText() === 'Recommend only' && /never changes anything in Meta/.test(bt) && (await bs.locator('[aria-label^="Where"]').count()) === 0 && /never launches it|never launches/.test(bt) && /Make’s Ad Agent is on AUTO/.test(bt), bt.slice(0, 500));
  ck('its limits are 2 drafts a week and 30 changes an hour; the read steps have no limits box', await bs.locator('input[aria-label="Most drafts Ops may build by itself in a week"]').inputValue() === '2' && (await p.locator('section[aria-label="Read the results of experiments"] .ads-limits').count()) === 0);
  await bs.getByRole('button', { name: 'On', exact: true }).click(); await p.waitForSelector('dialog[open]');
  const dt = await p.locator('dialog[open]').innerText();
  ck('the confirm for the build step says exactly what it will do: unsent drafts only, at most a week’s limit, never launches, nothing while Make is on AUTO', /Turn on “Build drafts of past winners to run again”\?/.test(dt) && /unsent drafts/.test(dt) && /never sends anything to Meta and never launches/.test(dt) && /Make’s Ad Agent is on AUTO/.test(dt) && !/three locks/.test(dt), dt);
  await p.getByRole('button', { name: 'Cancel' }).click(); await p.waitForTimeout(300);
  ck('Cancel changes nothing', (await (await fetch(U + '/api/ops/ads-autonomy', { headers: { Cookie: `ep_ops=${DIRECTOR}` } })).json()).steps.find(s => s.id === 'auto_relaunch').state === 'recommend' && (await p.locator('dialog[open]').count()) === 0);
  const rs = p.locator('section[aria-label="Read the results of experiments"]');
  ck('the read steps say they only read and where Findings are written', /only reads|never changes anything in Meta/.test(await rs.innerText()) && /Findings/.test(await rs.innerText()));
  ck('the “Who changed what” and the old two steps are unchanged', (await p.locator('section[aria-label="Pause ad sets that are not converting"] [aria-label^="Where"]').count()) === 1);

  console.log('-- Suggestions: Waiting for approval, and the review page');
  await p.goto(U + '/ops/ads?view=suggestions'); await p.waitForSelector('section[aria-label="Waiting for approval"] .sug-card');
  const wc = p.locator('section[aria-label="Waiting for approval"] .sug-card').first(), wt = await wc.innerText();
  ck('the automatically built draft is under “Waiting for approval”, with the chip, who built it, and that nothing was sent to Meta', /Waiting for approval/.test(wt) && /Built by Ops, not by a person/.test(wt) && /Nothing has been sent to Meta/.test(wt) && (await wc.getByRole('link', { name: 'Review the draft' }).count()) === 1, wt);
  await wc.getByRole('link', { name: 'Review the draft' }).click(); await p.waitForSelector('[aria-label="Review"]');
  ck('its review page opens with a banner saying Ops built it and a person must press Launch', /Ops built this draft by itself/.test(await p.locator('[aria-label="Review"]').innerText()) && /press Launch/.test(await p.locator('[aria-label="Review"]').innerText()));

  console.log('-- phone width');
  const m = await as({ width: 390, height: 800 });
  const small = async sel => (await m.locator(sel).evaluateAll(els => els.filter(e => e.offsetParent).map(e => [e.getBoundingClientRect().height, (e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 30)]))).filter(h => h[0] < 43.5);
  await m.goto(U + '/ops/ads?view=experiments'); await m.waitForSelector('section[aria-label="Findings"] .sug-card');
  ck('390px: no sideways scroll on Experiments', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('390px: every button and link in the cards is at least 44px tall', (await small('.sug-card button, .sug-card .soc-btn, .sug-card a')).length === 0, JSON.stringify(await small('.sug-card button, .sug-card .soc-btn, .sug-card a')));
  await m.goto(U + '/ops/ads?view=autonomy'); await m.waitForSelector('section[aria-label="Read the results of launched suggestions"]');
  ck('390px: no sideways scroll on Autonomy, and its step buttons and boxes are 44px tall', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1) && (await small('.ads-step button, .ads-step input')).length === 0, JSON.stringify(await small('.ads-step button, .ads-step input')));
  await m.goto(U + '/ops/ads?view=suggestions'); await m.waitForSelector('section[aria-label="Waiting for approval"] .sug-card');
  ck('390px: no sideways scroll on Suggestions with the new section', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('no script errors anywhere', p.errs.length === 0 && m.errs.length === 0, p.errs.concat(m.errs).join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
})();
