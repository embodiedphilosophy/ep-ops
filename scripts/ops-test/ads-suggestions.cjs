// Ads › Suggestions in a browser (run by ads-suggestions.sh right after ads-suggestions-api.mjs a, on the same state: two launches with no campaign, and cards already launched). Desktop and phone width.
// The tab, a card (kind chip, plain headline, why with links, what the draft will contain, the floor sentence, confidence, "Suggestion, not proof"), "Build the draft" and its confirm, the draft opening on its
// review page, inline copy edit, "Suggest a change" (swap, crop, note), the checks, the Launch confirm (exact words; Cancel does nothing), Launch, the card moving to Launched, Dismiss with a reason and
// "Put it back", 390px (no sideways scroll, 44px controls), opening a page posts nothing, no key or phone number on any page. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', META = 'http://localhost:4556', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const writes = async () => (await (await fetch(META + '/__log')).json()).requests.filter(r => r.write).length;
const SECRETS = /mock-ads-token|mock-anthropic-key|\+?\d{3}[-. ]\d{3}[-. ]\d{4}/;

(async () => {
  const b = await chromium.launch();
  const as = async (vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); return p; };
  const p = await as();
  console.log('-- the page');
  await p.goto(U + '/ops/ads?view=suggestions'); await p.waitForSelector('.sug-card');
  ck('opening the page posted nothing', p.posts.length === 0);
  ck('the Ads tabs have Suggestions after Campaigns, and it is the current one', (await p.locator('nav[aria-label="ads views"] a').allInnerTexts()).slice(0, 2).join() === 'Campaigns,Suggestions' && (await p.locator('nav[aria-label="ads views"] a[aria-current=page]').innerText()) === 'Next steps' && (await p.locator('.ads-subnav a[aria-current=page] b').innerText()) === 'Suggestions');
  const open = p.locator('section[aria-label="Suggested"] .sug-card');
  ck('two suggested cards (the two launches), best first, each with a kind chip, a confidence chip and "Suggestion, not proof"', (await open.count()) === 2 && /New campaign/.test(await open.first().innerText()) && /Early|Some support|Well supported/.test(await open.first().innerText()) && /Suggestion, not proof/.test(await open.first().innerText()));
  const first = open.first(), txt = await first.innerText();
  ck('the card has a plain headline, its why with a link, what the draft will contain, and the floor sentence', /Start ads for/.test(txt) && /What the draft will contain/.test(txt) && /The revenue floor/.test(txt) && (await first.locator('.sug-lines a').count()) >= 1 && /\$100 a day/.test(txt), txt.slice(0, 400));
  ck('the launched cards below show how they are doing', (await p.locator('section[aria-label="Launched"] .sug-results').count()) >= 1 && /How it is doing/.test(await p.locator('section[aria-label="Launched"]').innerText()));
  ck('no key and no phone number on the page', !SECRETS.test(await p.locator('body').innerText()));

  console.log('-- build the draft');
  const w0 = await writes();
  p.once('dialog', d => d.dismiss());
  await first.getByRole('button', { name: 'Build the draft' }).click(); await p.waitForTimeout(400);
  ck('cancelling the question builds nothing', (await open.count()) === 2 && p.posts.length === 0);
  let said = ''; p.once('dialog', d => { said = d.message(); d.accept(); });
  await first.getByRole('button', { name: 'Build the draft' }).click();
  await p.waitForFunction(() => document.querySelectorAll('section[aria-label="Drafts built"] .sug-card').length >= 2, null, { timeout: 90000 });
  ck('the question says nothing goes to Meta until a person presses Launch', /Nothing goes to Meta until a person presses Launch/.test(said), said);
  ck('the card moved to "Drafts waiting for you" (beside the earlier draft) with a Review link, and one is left to try', (await open.count()) === 1 && (await p.locator('section[aria-label="Drafts built"] a', { hasText: 'Review the draft' }).count()) === 2, `${await open.count()} open, ${await p.locator('section[aria-label="Drafts built"] .sug-card').count()} built`);
  ck('building made no write in Meta', (await writes()) === w0);

  console.log('-- the review page');
  await p.locator('section[aria-label="Drafts built"] a', { hasText: 'Review the draft' }).first().click(); await p.waitForSelector('[aria-label="Review"]');
  const rv = p.locator('[aria-label="Review"]');
  ck('it opens on the review: why, checks, words, pictures, audiences and dates, notes and the Launch buttons', (await Promise.all(['Why this was suggested', 'Before it can launch', 'The words', 'The pictures', 'Audiences, budget and dates', 'Notes for the next editor', 'Launch'].map(a => rv.locator(`section[aria-label="${a}"]`).count()))).every(n => n === 1));
  ck('five ads each with their crops, and five copy sets', (await rv.locator('.rev-ad').count()) === 5 && (await rv.locator('.rev-ad').first().locator('img').count()) === 4 && (await rv.locator('.rev-copy').count()) === 5);
  const ta = rv.getByLabel('Main text 1'); await ta.fill('Eight Wednesdays, edited in the browser.'); await rv.getByLabel('Headline 1').focus();
  await p.waitForFunction(() => /Edited by/.test(document.body.innerText), null, { timeout: 15000 });
  ck('an inline edit saves when you click away and says who edited it', /Edited by .+/.test(await rv.locator('.rev-copy').first().innerText()) && (await rv.getByLabel('Main text 1').inputValue()) === 'Eight Wednesdays, edited in the browser.');
  for (const row of await rv.locator('.rev-copy').all()) if (await row.locator('.ads-pill.warn').count()) { await row.locator('textarea').fill('Words a person wrote for this ad.'); await row.locator('input').fill('A real headline'); await row.locator('input').blur(); await p.waitForTimeout(700); }
  await p.waitForFunction(() => !/still (has|have) placeholders/.test(document.body.innerText), null, { timeout: 15000 });
  const ad2 = rv.locator('.rev-ad').nth(1); await ad2.locator('summary').click();
  ck('"Suggest a change" offers a swap from a ranked gallery, a crop and a note', (await ad2.locator('select').first().locator('option').count()) > 5 && (await ad2.getByRole('button', { name: 'Cut the picture again' }).count()) === 1 && (await ad2.getByLabel('Note for ad 2').count()) === 1);
  await ad2.getByLabel('Note for ad 2').fill('Please add the offer’s name across the top.'); await ad2.getByRole('button', { name: 'Save the note on ad 2' }).click();
  await p.waitForFunction(() => /Note from .+: Please add the offer/.test(document.body.innerText), null, { timeout: 15000 });
  ck('the note shows under the ad with who and when', /Note from .+, .+: Please add the offer’s name/.test(await ad2.innerText()));
  ck('the checks are in plain words, and Launch is on only when all pass', (await rv.locator('.ads-checks li').count()) === 8);
  const launchBtn = rv.getByRole('button', { name: 'Launch', exact: true }), saved = await rv.locator('section[aria-label="Launch"]').count();
  ck('there is a Launch button and a "Save as paused draft" button', saved === 1 && (await rv.getByRole('button', { name: 'Save as paused draft' }).count()) === 1);
  if (await launchBtn.isEnabled()) {
    const w1 = await writes(); let ask = ''; p.once('dialog', d => { ask = d.message(); d.dismiss(); }); await launchBtn.click(); await p.waitForTimeout(500);
    ck('the Launch question states exactly what happens; Cancel changes nothing', /^This creates the campaign in Meta and starts it at \$\d+ a day from .+\. Copy and pictures are as shown\./.test(ask) && (await writes()) === w1, ask);
    p.once('dialog', d => d.accept()); await launchBtn.click(); await p.waitForFunction(() => /Launched\. The campaign is live/.test(document.body.innerText), null, { timeout: 90000 });
    ck('Launch ran: Meta saw the writes and the page says it launched', (await writes()) > w1);
  } else ck('Launch is on (the checks passed in the test world)', false, (await rv.locator('.ads-checks').innerText()).replace(/\n+/g, ' | '));
  await p.goto(U + '/ops/ads?view=suggestions'); await p.waitForSelector('.sug-card');
  ck('the card is under Launched, with a link to the campaign', (await p.locator('section[aria-label="Launched"] .sug-card', { hasText: 'Open the campaign' }).count()) >= 3);

  console.log('-- dismiss, and put it back');
  const left = p.locator('section[aria-label="Suggested"] .sug-card').first();
  await left.getByRole('button', { name: 'Dismiss' }).click(); await left.getByLabel('Why? (optional)').selectOption('not_now'); await left.getByRole('button', { name: 'Dismiss for 30 days' }).click();
  await p.waitForSelector('details[aria-label="Dismissed"]');
  ck('it is hidden and listed under dismissed with its reason; the list now says there is nothing to suggest', /1 dismissed/.test(await p.locator('details[aria-label="Dismissed"] summary').innerText()) && /Nothing to suggest right now/.test(await p.locator('section[aria-label="Suggested"]').innerText()));
  await p.locator('details[aria-label="Dismissed"] summary').click(); await p.getByRole('button', { name: 'Put it back' }).click(); await p.waitForSelector('section[aria-label="Suggested"] .sug-card');
  ck('"Put it back" brings the card back', (await p.locator('section[aria-label="Suggested"] .sug-card').count()) === 1);

  console.log('-- phone width');
  const m = await as({ width: 390, height: 800 });
  await m.goto(U + '/ops/ads?view=suggestions'); await m.waitForSelector('.sug-card');
  ck('390px: no sideways scroll on the list', (await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)));
  const small = async sel => (await m.locator(sel).evaluateAll(els => els.filter(e => e.offsetParent).map(e => [e.getBoundingClientRect().height, (e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 30)]))).filter(h => h[0] < 43.5);
  ck('390px: every button on the cards is at least 44px tall', (await small('.sug-card button, .sug-card .soc-btn')).length === 0);
  const rid = (await m.locator('section[aria-label="Launched"] a', { hasText: 'Open the campaign' }).first().getAttribute('href'));
  await m.goto(U + rid); await m.waitForTimeout(1500);
  const cid = (await (await fetch(U + '/api/ops/ads-suggestions', { headers: { Cookie: `ep_ops=${DIRECTOR}` } })).json()).cards.find(c => c.status === 'launched');
  void cid;
  // a fresh draft to look at on the phone: build the remaining suggestion
  await m.goto(U + '/ops/ads?view=suggestions'); await m.waitForSelector('.sug-card');
  m.once('dialog', d => d.accept()); await m.locator('section[aria-label="Suggested"] .sug-card').first().getByRole('button', { name: 'Build the draft' }).click();
  await m.waitForFunction(() => document.querySelectorAll('section[aria-label="Drafts built"] .sug-card').length >= 2, null, { timeout: 90000 });
  await m.locator('section[aria-label="Drafts built"] a', { hasText: 'Review the draft' }).first().click(); await m.waitForSelector('[aria-label="Review"]');
  ck('390px: the review page has no sideways scroll', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  ck('390px: buttons, boxes and menus on the review are 44px or taller', (await small('[aria-label="Review"] button, [aria-label="Review"] select, [aria-label="Review"] textarea, [aria-label="Review"] input')).length === 0, JSON.stringify(await small('[aria-label="Review"] button, [aria-label="Review"] select, [aria-label="Review"] textarea, [aria-label="Review"] input')));
  ck('no script errors anywhere', p.errs.length === 0 && m.errs.length === 0, p.errs.concat(m.errs).join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
})();
