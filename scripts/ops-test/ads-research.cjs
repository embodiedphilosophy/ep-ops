// Ads outside research, in a browser (run by ads-research.sh). Modes (argv[2]):
//   empty      key set, nothing read yet (no table): the panel says what it is waiting for; opening posts nothing
//   nokey      no Anthropic key: "Not connected yet", Look now says so plainly
//   full       after the weekly job ran with a bad answer: three statements with their links, the left-out count, 1360 and 390 px, roles, Look now refused as too soon
//   look       fresh app, a good answer: Look now makes a look (message, the list appears), again at once is refused
//   lookempty  fresh app, an empty answer: "The last look on … found nothing new that could be checked against a source", and nothing is invented
//   stale      a good look and then one that found nothing (ads-research-api.mjs stale first): nothing is current, the earlier statements are collapsed under "From an earlier look", no suggestions
//   actions    after ads-research-api.mjs actions (one offer sent to Programs, one idea dismissed): the cards, Send to Programs, Dismiss in a browser, and the Programs strip
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const MODE = process.argv[2] || 'full';
const AT = '/ops/ads?view=insights';

(async () => {
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); return p; };
  const open = async (p) => { await p.goto(U + AT); await p.waitForSelector('#outside'); await p.waitForFunction(() => !/Reading the outside research/.test(document.querySelector('#outside').innerText)); };
  const panel = async p => (await p.innerText('#outside')).replace(/\s+/g, ' ');
  const noSideways = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const big = async (p, sel, n) => { const hs = await p.locator(sel).evaluateAll(els => els.map(e => e.getBoundingClientRect().height)); return hs.length > 0 && hs.every(h => h >= n - 0.5); };
  const p = await as(DIRECTOR);
  await open(p);
  const t = await panel(p);
  ck('the panel is there, labelled “This is outside information, not about our own ads”', /Outside research/.test(t) && /This is outside information, not about our own ads/.test(t));
  ck('it says it only informs and changes no rule and no ad', /It only informs: it changes no rule and no ad/.test(t));
  ck('and honestly what a look costs: one search run (up to 8 web searches and one write-up) and one short request for the suggestions, on our Anthropic account (no price is claimed)', /one search run \(up to 8 web searches and one write-up\) and then one short request that writes the suggestions, on our Anthropic account/.test(t) && !/\$\s?\d/.test(await p.locator('#outside > p.sub').allInnerTexts().then(a => a.join(' '))));
  ck('“What we ask” lists the six questions, and says what the suggestions step is (and is not) sent', (await p.locator('#outside details.ai-all li').count()) === 6 && /only the checked outside statements and our own totals and shares \(never a person, an email or an ad’s words\)/.test(await p.evaluate(() => document.querySelector('#outside details.ai-all').textContent)));
  ck('the Look now button is at least 44px tall', await big(p, '#outside button:has-text("Look now")', 44));
  ck('“Your numbers” is there, labelled “Ours, from your Meta results”, and says plainly that there are too few results so none are shown', /Your numbers/.test(t) && /Ours, from your Meta results/.test(t) && /Not enough results in the last 30 days to show our own numbers yet, so none are shown/.test(t) && (await p.locator('#outside .ar-figs li').count()) === 0);
  ck('opening the page posts nothing and throws nothing', p.posts.length === 0 && p.errs.length === 0, p.errs.join(' | '));
  const tabs = await p.locator('nav[aria-label="ads views"] a').allInnerTexts();
  ck('the Ads tabs are unchanged (the panel is a section of Audience insights)', tabs.join() === 'Campaigns,Suggestions,Experiments,Creative results,Audience library,Safety net,Autonomy,Audience insights,Quiz,What we’ve learned,Customer value');

  if (MODE === 'empty') {
    ck('it says nothing is here yet, and that the first look is on Monday morning', /Nothing here yet\. The first look is made on Monday morning/.test(t));
    ck('“Your numbers” says there is nothing to show yet', /Your numbers/.test(t) && /Not enough results/.test(t));
    ck('and it does not claim a source, a link or a statement', (await p.locator('#outside .ar-note').count()) === 0 && (await p.locator('#outside a').count()) === 0);
  }
  if (MODE === 'nokey') {
    ck('it says plainly that it is not connected, and that nothing is searched until the key is set', /Not connected yet\. The look needs the Anthropic key, which isn’t set up\. Nothing is searched until it is/.test(t));
    await p.locator('#outside button:has-text("Look now")').click(); await p.waitForSelector('#outside [role=alert]');
    ck('Look now says the key is missing and that nothing was searched', /needs the Anthropic key/.test(await panel(p)) && /Nothing was searched/.test(await panel(p)));
    ck('nothing was invented in its place', (await p.locator('#outside .ar-note').count()) === 0);
  }
  const openFacts = async pg => { await pg.locator('#outside details.ar-facts > summary').click(); await pg.waitForSelector('#outside .ar-note a', { state: 'visible' }); };
  const figs = { days: 30, figures: [{ key: 'cpm', label: 'Cost per 1,000 views (CPM)', per: 'per 1,000 views', value: '$18.00', basis: '20,000 views' }, { key: 'cpc', label: 'Cost per click (CPC)', per: 'per click', value: '$1.20', basis: '300 clicks' }] };
  const withFigs = async pg => pg.route('**/api/ops/ads-outside', async route => { if (route.request().method() !== 'GET') return route.continue(); const res = await route.fetch(), j = await res.json(); j.ours = figs; const n = j.notes.find(x => /cost per click/.test(x.statement)); if (n) n.compare = { label: 'Cost per click (CPC)', per: 'per click', ours: '$1.20', outside: '$1.72' }; await route.fulfill({ response: res, json: j }); });
  if (MODE === 'full') {
    const order = await p.evaluate(() => { const top = s => document.querySelector(s)?.getBoundingClientRect().top; return { sug: top('#outside .ar-sugs h3'), facts: top('#outside details.ar-facts'), ours: top('#outside .ar-ours') }; });
    ck('the page order: “What the outside research suggests” first, then the collapsed “outside facts behind these”, then “Ours, from your Meta results”', /What the outside research suggests/.test(await p.locator('#outside .ar-sugs h3').innerText()) && order.sug < order.facts && order.facts < order.ours, JSON.stringify(order));
    ck('the facts are collapsed by default, and say how many there are', (await p.locator('#outside details.ar-facts').evaluate(e => e.open)) === false && /The outside facts behind these \(8\)/.test(await p.locator('#outside details.ar-facts > summary').innerText()));
    ck('the suggestions are labelled “Suggestion, not proof”, and say nothing here changes a rule or an ad', /Suggestion, not proof/.test(t) && /This is what the outside sources and our own numbers point to\. Nothing here changes a rule or an ad\./.test(t));
    ck('four suggestion cards, each with a kind chip, a headline, a reason, “Based on”, “From our own numbers”, “Try it small” and a confidence with its one-line meaning', (await p.locator('#outside .ar-card').count()) === 4 && await p.locator('#outside .ar-card').evaluateAll(cs => cs.every(c => /Based on:/.test(c.innerText) && /From our own numbers:/.test(c.innerText) && /Try it small:/.test(c.innerText) && c.querySelector('h4')?.innerText.length > 10 && c.querySelectorAll('.ar-chips .ads-pill').length >= 2 && /^(Early|Some support|Well supported): /.test(c.querySelector('.ar-conf')?.innerText || ''))));
    ck('the kinds shown are plain words (Ad angle, Timing, Offer, Course idea), and the confidence chips read Well supported / Some support / Early', (await p.locator('#outside .ar-card .ar-chips .ads-pill:first-child').allInnerTexts()).sort().join() === 'Ad angle,Course idea,Offer,Timing' && (await p.locator('#outside .ar-card').evaluateAll(cs => cs.map(c => c.dataset.confidence))).every(x => ['early', 'some support', 'well supported'].includes(x)));
    ck('strongest first: the cards run from the best supported to the least', await p.locator('#outside .ar-card').evaluateAll(cs => { const r = { 'well supported': 0, 'some support': 1, early: 2 }; return cs.map(c => r[c.dataset.confidence]).every((x, i, a) => i === 0 || a[i - 1] <= x); }));
    const bl = await p.locator('#outside .ar-card .ar-src a').evaluateAll(as => as.map(a => ({ href: a.href, target: a.target, rel: a.rel })));
    ck('“Based on” links are https, open in a new tab with noopener noreferrer, and each has its site and date beside it', bl.length >= 7 && bl.every(l => /^https:\/\//.test(l.href) && l.target === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel)) && (await p.locator('#outside .ar-card .ar-src').allInnerTexts()).every(x => /\([a-z.]+, \d{1,2} \w{3,4} \d{4}\)/.test(x)));
    ck('“Send to Programs” is offered on the offer and the course idea only; every card has Dismiss', (await p.locator('#outside .ar-card:has(button:has-text("Send to Programs")) .ar-chips .ads-pill:first-child').allInnerTexts()).sort().join() === 'Course idea,Offer' && (await p.locator('#outside .ar-card button:has-text("Dismiss")').count()) === 4);
    ck('the buttons on the cards are at least 44px tall', await big(p, '#outside .ar-card button', 44) && await big(p, '#outside .ar-card .ar-src a', 44));
    ck('it says 7 suggestions were left out because they didn’t check', /7 suggestions were left out because they didn’t check against the sources and numbers they named/.test(t));
    ck('none of the bad suggestions is on the page', !/45%|73%|influencer|double|s999/.test(await p.locator('#outside .ar-sugs').innerText()));
    await openFacts(p);
    const f = await panel(p);
    ck('open, the facts are grouped under plain topic names (never the letters a to f)', ['Ad approaches that are working', 'Course topics and formats in demand', 'Pricing and offers', 'Ad costs this season', 'What Meta changed lately', 'New ad policy'].every(n => f.includes(n)) && (await p.locator('#outside .ar-topic h4').count()) === 6);
    ck('eight statements, each with a status', (await p.locator('#outside .ar-note').count()) === 8 && (await p.locator('#outside .ar-note .ads-pill').allInnerTexts()).every(x => x === 'New'));
    ck('the week and the day the pages were read are shown', /Week of \d+ \w+, pages read on \w+, \w+ \d+, \d{4}/.test(f) && (await p.locator('#outside .ar-note .ar-src').allInnerTexts()).every(x => /read on \w+, \w+ \d+, \d{4}/.test(x)));
    const links = await p.locator('#outside .ar-note a').evaluateAll(as => as.map(a => ({ href: a.href, target: a.target, rel: a.rel, text: a.textContent })));
    ck('every statement has a source link: https, opening in a new tab, rel noopener noreferrer, with the page’s title as its words', links.length >= 8 && links.every(l => /^https:\/\//.test(l.href) && l.target === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel) && l.text.length > 5), JSON.stringify(links));
    ck('the eight links are the ones the search returned', links.map(l => l.href).sort().join() === ['https://developers.facebook.com/blog/post/mock-attribution', 'https://kajabi.com/blog/mock-webinar-funnel', 'https://searchengineland.com/mock-black-friday-costs', 'https://www.facebook.com/business/help/mock-policy', 'https://www.podia.com/articles/mock-payment-plans', 'https://www.thinkific.com/blog/mock-free-class-funnel', 'https://www.wordstream.com/blog/mock-benchmarks', 'https://www.yogaalliance.org/mock-teacher-training-demand'].sort().join(), JSON.stringify(links.map(l => l.href)));
    ck('no link is a javascript:, data: or an address that was not returned', !links.some(l => /^(javascript|data):/i.test(l.href)) && !/never-returned|example-blog/.test(await p.content()));
    ck('“The words the statement rests on” are VISIBLE in the open facts (not hidden in a second fold), and carry the cited words', (await p.locator('#outside .ar-words blockquote').count()) === 8 && (await p.locator('#outside .ar-words blockquote').evaluateAll(es => es.every(e => e.getBoundingClientRect().height > 0 && /^“.+”$/.test(e.innerText.trim())))) && /the course provider’s name in the ad/.test(f) && (await p.locator('#outside .ar-note details').count()) === 0);
    ck('it says 15 statements were left out because their source, numbers or words didn’t check', /15 statements were left out because their source, numbers or words didn’t check/.test(f));
    ck('none of the bad statements is on the page (advice, a reason, a number the source lacks, a duplicate, an old page)', !/should add|because trust|\$4\.80|schedule reels|almost certainly|seven days|before-and-after|bundles raised/.test(f) && !/name,/.test(f) && ((f.match(/ads for online courses show the course provider’s name/g) || []).length === 1));
    ck('each source shows its own date in plain form (“published 12 Nov 2026”), and the old “the page says it dates from … days ago” line is gone', (await p.locator('#outside .ar-note .ar-src').allInnerTexts()).every(x => /published \d{1,2} \w{3,4} \d{4}/.test(x)) && !/the page says|dates from|days ago/.test(f));
    ck('every statement is a whole sentence (ends with a full stop) and none shows its question letter', (await p.locator('#outside .ar-note .ph p').allInnerTexts()).every(x => /[.!?]$/.test(x.trim()) && !/^\(/.test(x.trim())));
    ck('with no results synced there is no side-by-side line', (await p.locator('#outside .ar-cmp').count()) === 0);
    {   // with our numbers: the page’s own answer is passed through with figures added (the database in the test app has no synced results)
      const pd = await as(DIRECTOR); await withFigs(pd); await open(pd); await openFacts(pd);
      const pt = await panel(pd), cmp = (await pd.locator('#outside .ar-cmp').allInnerTexts()).join(' | ');
      ck('with figures: “Your numbers” shows ours, labelled, each with what it rests on', /Ours, from your Meta results/.test(pt) && /\$18\.00 per 1,000 views/.test(pt) && /\$1\.20 per click/.test(pt) && /from 300 clicks/.test(pt) && (await pd.locator('#outside .ar-figs li').count()) === 2 && !/Not enough results/.test(pt));
      ck('and beside the outside ad-cost statement: “Ours: $1.20 per click. Outside: $1.72 per click (the source, published …).”', /^Ours: \$1\.20 per click\. Outside: \$1\.72 per click \(Facebook ad benchmarks by industry, published \d{1,2} \w{3,4} \d{4}\)\.$/.test(cmp), cmp);
      ck('with no verdict words in either', !/higher|lower|better|worse|should|than/i.test(cmp + ' ' + await pd.locator('#outside .ar-ours').innerText()));
      const md = await as(DIRECTOR, { width: 390, height: 800 }); await withFigs(md); await open(md); await openFacts(md);
      ck('at 390px with figures: no sideways scroll, the panel and the comparison fit the screen', await noSideways(md) && await md.evaluate(() => [...document.querySelectorAll('#outside .ar-ours, #outside .ar-figs li, #outside .ar-cmp')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)));
      await md.screenshot({ path: path.join(OUT, 'ads-research-ours-390.png'), fullPage: true });
      await pd.context().close(); await md.context().close();
    }
    ck('the source links in the facts are at least 44px tall', await big(p, '#outside .ar-note .ar-src a', 44));
    await p.locator('#outside button:has-text("Look now")').click(); await p.waitForSelector('#outside [role=alert]');
    ck('Look now right after the Monday look is refused in plain words', /A look was only just made\. Give it a few minutes\./.test(await panel(p)) && (await p.locator('#outside .ar-note').count()) === 8 && (await p.locator('#outside .ar-card').count()) === 4);
    await p.screenshot({ path: path.join(OUT, 'ads-research-1360.png'), fullPage: true });
    const rb = await as(cookie('rebecka@example.com')); await open(rb);
    ck('Rebecka (Ads role) sees it too: the same suggestions and facts', (await rb.locator('#outside .ar-note').count()) === 8 && (await rb.locator('#outside .ar-card').count()) === 4 && /outside information/.test(await panel(rb)));
    for (const [who, email] of [['Floss', 'floss@example.com'], ['a teacher', 'abha@example.com']]) { const o = await as(cookie(email)); await o.goto(U + AT); ck(`${who} does not get the page`, !/Outside research/.test(await o.content())); await o.context().close(); }
  }
  if (MODE === 'look') {
    ck('before it: nothing here yet', /Nothing here yet/.test(t));
    await p.locator('#outside button:has-text("Look now")').click();
    await p.waitForSelector('#outside .ar-card', { timeout: 30000 });
    const u = await panel(p);
    ck('Look now made a look: it says 8 statements were kept and 4 suggestions made, and the cards are listed with links', /Done\. 8 statements with a source were kept\. 4 suggestions made from them\./.test(u) && (await p.locator('#outside .ar-card').count()) === 4 && (await p.locator('#outside .ar-card a').count()) >= 4 && (await p.locator('#outside .ar-note').count()) === 8);
    ck('nothing was left out in a good answer, so it says nothing about leaving out', !/(statements?|suggestions?) (was|were) left out/.test(u));
    await p.locator('#outside button:has-text("Look now")').click(); await p.waitForSelector('#outside [role=alert]');
    ck('pressing it again at once is refused (a few minutes apart)', /only just made/.test(await panel(p)) && (await p.locator('#outside .ar-note').count()) === 8);
  }
  if (MODE === 'lookempty') {
    await p.locator('#outside button:has-text("Look now")').click();
    await p.waitForFunction(() => /found nothing new that could be checked against a source/.test(document.querySelector('#outside').innerText), null, { timeout: 30000 });
    const u = await panel(p);
    ck('the page says plainly “The last look on <date> found nothing new that could be checked against a source.”', /The last look on \w+, \w+ \d+, \d{4} found nothing new that could be checked against a source\./.test(u) && (await p.locator('#outside .ar-note').count()) === 0 && (await p.locator('#outside .ar-card').count()) === 0 && (await p.locator('#outside a').count()) === 0);
    ck('and the button said so too, and no suggestion is invented: it says there is nothing current to base one on', /Done\. Nothing new we could back with a source\./.test(u) && /No suggestions this time, because there are no checked outside statements from a current look to base them on\./.test(u));
  }
  if (MODE === 'stale') {
    ck('the last look found nothing: it says so plainly, with its date', /The last look on \w+, \w+ \d+, \d{4} found nothing new that could be checked against a source\./.test(t) && /not shown as current/.test(t));
    ck('no suggestion cards and no current facts are shown; nothing is mixed in as current', (await p.locator('#outside .ar-card').count()) === 0 && (await p.locator('#outside details.ar-facts').count()) === 0 && /No suggestions this time, because there are no checked outside statements from a current look/.test(t));
    ck('the earlier statements are there, collapsed, under “From an earlier look (date)”', (await p.locator('#outside details.ar-earlier').evaluate(e => e.open)) === false && /From an earlier look \(\w+, \w+ \d+, \d{4}\)/.test(await p.locator('#outside details.ar-earlier > summary').innerText()) && (await p.locator('#outside details.ar-earlier .ar-note').count()) === 8);
    await p.locator('#outside details.ar-earlier > summary').click(); await p.waitForSelector('#outside details.ar-earlier .ar-note a', { state: 'visible' });
    ck('opened, they say they are not current, are grouped by topic and keep their links and words', /They are not current\./.test(await panel(p)) && (await p.locator('#outside details.ar-earlier .ar-topic h4').count()) === 6 && (await p.locator('#outside details.ar-earlier .ar-words blockquote').count()) === 8 && (await p.locator('#outside details.ar-earlier .ar-note a').count()) >= 8);
  }
  if (MODE === 'actions') {
    ck('three cards (the timing one was dismissed, and is not shown), saying one is hidden', (await p.locator('#outside .ar-card').count()) === 3 && /1 dismissed suggestion is hidden/.test(t) && !/watching ad costs closely/.test(await p.locator('#outside .ar-sugs').innerText()));
    ck('the offer was sent: its card shows “See it on Programs” (a link) and Dismiss, not Send', await p.locator('#outside .ar-card:has-text("Offer a payment plan") a:has-text("See it on Programs")').count() === 1 && await p.locator('#outside .ar-card:has-text("Offer a payment plan") button:has-text("Send to Programs")').count() === 0);
    ck('the course idea has Send to Programs and Dismiss; the ad angle only Dismiss', await p.locator('#outside .ar-card:has-text("meditation teacher training") button:has-text("Send to Programs")').count() === 1 && await p.locator('#outside .ar-card:has-text("free-class funnel") button:has-text("Send to Programs")').count() === 0);
    p.posts.length = 0;
    await p.locator('#outside .ar-card:has-text("meditation teacher training") button:has-text("Send to Programs")').click();
    await p.waitForSelector('#outside .ar-card:has-text("meditation teacher training") a:has-text("See it on Programs")');
    ck('Send to Programs works from the card: it says so, nothing is added to the calendar, and the card now links to Programs', /on the Programs page now as a draft idea/.test(await panel(p)) && p.posts.length === 1);
    await p.locator('#outside .ar-card:has-text("free-class funnel") button:has-text("Dismiss")').click();
    await p.waitForFunction(() => document.querySelectorAll('#outside .ar-card').length === 2);
    ck('Dismiss removes the card and counts it as hidden', /2 dismissed suggestions are hidden/.test(await panel(p)));
    await p.reload(); await p.waitForSelector('#outside .ar-card');
    ck('and it stays gone after reloading', (await p.locator('#outside .ar-card').count()) === 2);
    const pr = await as(DIRECTOR); await pr.goto(U + '/ops/programs'); const prt = await pr.innerText('body');
    ck('the Programs page’s “Ideas from Ads” strip shows both ideas that were sent', /Offer a payment plan on the next course/.test(prt) && /Consider a short meditation teacher training intensive/.test(prt));
    await pr.context().close();
  }

  console.log('-- phone width (390px)');
  const m = await as(DIRECTOR, { width: 390, height: 800 }); await open(m);
  ck('no sideways scroll', await noSideways(m));
  ck('the Look now button is 44px tall and inside the screen', await m.locator('#outside button:has-text("Look now")').evaluate(e => { const r = e.getBoundingClientRect(); return r.height >= 43.5 && r.right <= innerWidth && r.left >= 0; }));
  if (MODE === 'full') {
    ck('the suggestion cards, their chips, links and buttons fit the screen', await m.evaluate(() => [...document.querySelectorAll('#outside .ar-card, #outside .ar-card a, #outside .ar-card button, #outside .ar-chips .ads-pill, #outside .ar-label')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)));
    ck('every link and button on a card is at least 44px tall', await big(m, '#outside .ar-card .ar-src a', 44) && await big(m, '#outside .ar-card button', 44) && await big(m, '#outside details.ar-facts > summary', 44));
    ck('the label is visible without scrolling the panel’s header away', await m.locator('#outside .ar-label').first().isVisible());
    await openFacts(m);
    ck('open, the statements, their words and links fit the screen', await m.evaluate(() => [...document.querySelectorAll('#outside .ar-note, #outside .ar-note a, #outside .ar-words blockquote')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)) && await noSideways(m));
  }
  if (MODE === 'stale') ck('the earlier look fits the screen, and its summary is 44px tall', await noSideways(m) && await big(m, '#outside details.ar-earlier > summary', 44));
  if (MODE === 'actions') ck('the cards fit the screen and their buttons are 44px tall', await noSideways(m) && await big(m, '#outside .ar-card button', 44));
  await m.screenshot({ path: path.join(OUT, `ads-research-${MODE}-390.png`), fullPage: true });
  await b.close(); console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
