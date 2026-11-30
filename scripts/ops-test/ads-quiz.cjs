// Ads › Quiz in a browser, desktop (1360) and phone (390). Run by ads-quiz.sh once per case: node ads-quiz.cjs <off|rich|basic|tiny|empty|broken>
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out'), CASE = process.argv[2] || 'rich';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, String(x).slice(0, 500)); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const X = JSON.parse(fs.readFileSync(path.join(__dirname, 'quiz-expected.json'), 'utf8'));
const PERSON = /Synthetic Person|synthetic\.person|synthetic-sid|ghost-sid|example\.invalid/i;

(async () => {
  const b = await chromium.launch();
  const as = async (c, vp = { width: 1360, height: 900 }) => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('request', r => { if (r.method() === 'POST') p.posts.push(r.url()); }); return p; };
  const open = async (p, f = '90') => { await p.goto(`${U}/ops/ads?view=quiz&f=${f}`); await p.waitForSelector('.qz section, .qz .ads-panel', { timeout: 15000 }); await p.waitForFunction(() => !/Reading the quiz answers/.test(document.querySelector('main')?.innerText || ''), null, { timeout: 15000 }); await p.waitForTimeout(300); };
  const text = async p => (await p.innerText('main')).replace(/\s+/g, ' ');
  const p = await as(DIRECTOR);
  await open(p);
  const t = await text(p);
  ck('the Ads tabs have Quiz after Audience insights, and it is the current one', (await p.locator('nav[aria-label="ads views"] a').allInnerTexts()).join() === 'Campaigns,Suggestions,Experiments,Creative results,Audience library,Safety net,Autonomy,Audience insights,Quiz,What we’ve learned,Customer value' && (await p.locator('nav[aria-label="ads views"] a[aria-current=page]').innerText()) === 'Quiz');
  ck('opening the page posts nothing and throws nothing', p.posts.length === 0 && p.errs.length === 0, p.errs.join(' | '));

  if (CASE === 'off') {
    ck('not connected: the page says so, plainly, with what to do', /The Practice Report isn’t connected yet/.test(t) && /REPORT_DATABASE_URL/.test(t) && (await p.locator('.qz-cards').count()) === 0);
  } else if (CASE === 'broken') {
    ck('cannot be reached: a plain sentence, no address, no password, no chips of numbers', /couldn’t be read just now|took too long/.test(t) && !/made-up-password|127\.0\.0\.1|postgresql/.test(await p.content()) && (await p.locator('.qz-cards').count()) === 0);
  } else if (CASE === 'empty') {
    ck('nobody has finished it: says so, offers a longer period, and breaks nothing', /Nobody finished the quiz in the last 90 days/.test(t) && /Try a longer period/.test(t) && /Not enough people yet to say much/.test(t) && (await p.locator('.qz-cards').count()) === 0);
    await open(p, 'all'); ck('all time, nobody: “Nobody has finished the quiz yet”', /Nobody has finished the quiz yet/.test(await text(p)));
  } else if (CASE === 'tiny') {
    ck('12 people: counts shown, “Early” on the results, the plain note instead of statements', /Early: fewer than 20 people/.test(t) && /Not enough people yet to say much: 12 people have finished/.test(t) && (await p.locator('.qz-says').count()) === 0 && (await p.locator('.qz-cards li').count()) === 4);
    await p.locator('.qz-cross-d summary').first().click();
    ck('and in a “how each result answered” table no cell shows a number from 1 to 4 (those say “fewer than 5”)', (await p.locator('.qz-cross tbody td').count()) > 0 && (await p.locator('.qz-cross tbody td:not(.qz-hid)').allInnerTexts()).every(x => { const m = x.replace(/\s+/g, ' ').trim().match(/^(\d+)/); return !m || Number(m[1]) === 0 || Number(m[1]) >= 5; }));
  } else {
    const E = X['90'];
    console.log('-- the page, at 1360px');
    ck('chips: Last 30 days, Last 90 days (current), Last year, All time', (await p.locator('nav[aria-label="Quiz period"] a').allInnerTexts()).join() === 'Last 30 days,Last 90 days,Last year,All time' && (await p.locator('nav[aria-label="Quiz period"] a[aria-current=page]').innerText()) === 'Last 90 days');
    const cards = await p.locator('.qz-cards li').allInnerTexts();
    ck('four headline cards: 200 finished (up 186% from 70), 300 started and 200 gave an email (67%), the top result, the source', cards.length === 4 && /200/.test(cards[0]) && /up 186% from 70 in the 90 days before/.test(cards[0]) && /300 → 200/.test(cards[1].replace(/\s+/g, ' ')) && /67% of those who started/.test(cards[1]) && /The Restless Mind/.test(cards[2]) && /25% \(50 of 200\)/.test(cards[2]) && /was 20% \(14 of 70\)/.test(cards[2]) && /4 sources level/.test(cards[3]), cards.join(' | '));
    const says = await p.locator('.qz-says li').allInnerTexts();
    ck('what stands out: six statements, the first about the Restless Mind', says.length === 6 && /^The Restless Mind is the most common result: 25% \(50 of 200\)/.test(says[0]), says.join(' | '));
    const rr = await p.locator('section[aria-label="The results"] .qz-row').allInnerTexts();
    ck('the results: eight rows ranked, each with a count, a percentage and last period', rr.length >= 8 && /^The Restless Mind\s+50 · 25%/.test(rr[0].replace(/\n+/g, ' ')) && /was 20% \(14\)/.test(rr[0].replace(/\n+/g, ' ')) && /The Guarded One[\s\S]*none in the 90 days before/.test(rr.join(' ')), rr[0]);
    ck('the pairs: listed from 5 people up', (await p.locator('.qz-pairs li').count()) === 10 && (await p.locator('.qz-pairs li').allInnerTexts()).every(x => { const m = x.replace(/\s+/g, ' ').match(/(\d+) · \d+%/); return m && Number(m[1]) >= 5; }));
    ck('every question is on the page (16), the first two open', (await p.locator('.qz-q').count()) === (CASE === 'rich' ? 16 : 6) && (await p.locator('.qz-q[open]').count()) === 2);
    if (CASE === 'rich') ck('with the optional step run there is no “can’t read yet” note', !/that this page can’t read yet/.test(t)); else ck('without the optional step the page names the ten questions it can’t read yet, and says where to switch them on', /The quiz asks 10 more questions \(what they practise now[\s\S]*the doorway they were given\) that this page can’t read yet/.test(t) && /optional step under “Practice Report: one-time setup”/.test(t));
    await p.locator('.qz-q', { hasText: 'Where they get stuck' }).locator('summary').first().click();
    const eq = p.locator('.qz-q', { hasText: 'Where they get stuck' });
    await eq.locator('.qz-cross-d summary').click();
    const cells = await eq.locator('.qz-cross tbody tr').first().locator('td').allInnerTexts();
    ck('“how each result answered”: the Restless Mind row, its base (50), and “70% (35)” for “Body or mind will not settle”', /The Restless Mind\s*\(50\)/.test((await eq.locator('.qz-cross tbody tr').first().locator('th').innerText()).replace(/\s+/g, ' ')) && cells.some(c => /70%\s*\(35\)/.test(c)), cells.join(' | '));
    ck('and a cell under 5 says “fewer than 5”, with no digit 1-4 standing for a count anywhere in the table', (await eq.locator('.qz-cross td.qz-hid').count()) > 0 && (await eq.locator('.qz-cross td.qz-hid').first().innerText()) === 'fewer than 5' && !(await eq.locator('.qz-cross tbody td').allInnerTexts()).some(c => /\((\d)\)/.test(c) && !/\(\d{2,}\)|\([5-9]\)/.test(c)));
    console.log('-- over time and where from');
    const svg = p.locator('svg.qz-chart');
    ck('the weekly chart is an image with a label that lists every week, 12 bars, and a table behind “See the numbers”', (await svg.getAttribute('role')) === 'img' && /last 12 weeks/.test(await svg.getAttribute('aria-label')) && (await svg.locator('rect').count()) === 12 && (await svg.getAttribute('aria-label')).split(';').length === 12);
    await p.locator('.qz-cross-d', { hasText: 'See the numbers' }).locator('summary').click();
    ck('its table has the 12 weeks', (await p.locator('.qz-narrow tbody tr').count()) === 12);
    ck('results by month: six months, small cells hidden', (await p.locator('section[aria-label="Over time"] .qz-cross tbody tr').count()) === 6 && (await p.locator('section[aria-label="Over time"] .qz-cross td.qz-hid').count()) > 0);
    const wf = await p.locator('section[aria-label="Where they come from"]').innerText();
    ck('where from: source, medium, campaign, referring site (when the optional step is run), country with names, device, results by source, the steps along the way', /Source/.test(wf) && /Campaign/.test(wf) && /No tag \(direct or unknown\)/.test(wf) && /United States/.test(wf) && /Phone/.test(wf) && /Which results come from which sources/.test(wf) && /Opened their report/.test(wf) && (CASE === 'rich' ? /Referring site[\s\S]*instagram\.com/.test(wf) : !/Referring site/.test(wf)));
    await open(p, '30'); ck('?f=30: 87 people finished, “up 43% from 61”', /87/.test((await p.locator('.qz-cards li').first().innerText())) && /up 43% from 61 in the 30 days before/.test(await p.locator('.qz-cards li').first().innerText()), await p.locator('.qz-cards li').first().innerText());
    ck('?f=30: the 30-day chip is current and the first statement is the shringara/vira tie', (await p.locator('nav[aria-label="Quiz period"] a[aria-current=page]').innerText()) === 'Last 30 days' && /level as the most common results, with 20 people each/.test(await p.locator('.qz-says li').first().innerText()));
    await open(p, 'all'); ck('all time: 300 people, no comparison said anywhere', /300/.test(await p.locator('.qz-cards li').first().innerText()) && !/\bfrom \d+ in\b|before/.test(await p.locator('.qz-cards').innerText()));
    await open(p, '365'); ck('last year: 300 people and the year before had nobody (“none in the year before” for a result)', /300/.test(await p.locator('.qz-cards li').first().innerText()) && /none in the year before/.test(await p.locator('section[aria-label="The results"]').innerText()));
    await p.goto(U + '/ops/ads?view=insights'); await p.waitForSelector('.ai');
    ck('the quiz section on Audience insights links to the Quiz tab (the section itself is kept: it feeds the weekly read)', await p.locator('section[aria-label="What the quiz tells us"] a[href="/ops/ads?view=quiz"]').count() === 1);
  }
  console.log('-- no personal data, and the roles');
  await open(p);
  ck('no name, email or visitor id anywhere in the page', !PERSON.test(await p.content()));
  const rb = await as(cookie('rebecka@example.com')); await open(rb);
  ck('Rebecka (Ads role) sees the Quiz tab and the page', /Who takes the quiz|isn’t connected|couldn’t be read/.test(await text(rb)) && (await rb.locator('nav[aria-label="ads views"] a', { hasText: 'Quiz' }).count()) === 1);
  for (const [who, email] of [['Floss', 'floss@example.com'], ['Irene', 'irene@example.com'], ['a teacher', 'abha@example.com']]) { const o = await as(cookie(email)); await o.goto(U + '/ops/ads?view=quiz'); ck(`${who} is sent away from the Quiz tab`, !new URL(o.url()).pathname.startsWith('/ops/ads') || !/>Quiz<\/a>/.test(await o.content()), o.url()); }

  console.log('-- phone width (390px)');
  const m = await as(DIRECTOR, { width: 390, height: 800 });
  await open(m);
  if (CASE !== 'off' && CASE !== 'broken' && CASE !== 'empty') {
    for (const q of ['Where they get stuck']) { await m.locator('.qz-q', { hasText: q }).locator('summary').first().click(); await m.locator('.qz-q', { hasText: q }).locator('.qz-cross-d summary').click(); }
  }
  const r = await m.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, small: [...document.querySelectorAll('.qz a, .qz summary, .qz button')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height < 43.5; }).map(e => e.textContent.slice(0, 30)) }));
  ck('phone: no sideways scroll on the page and every chip, link and summary is 44px tall', r.over <= 1 && r.small.length === 0, JSON.stringify(r));
  if (CASE !== 'off' && CASE !== 'broken' && CASE !== 'empty') {
    ck('phone: a wide table scrolls inside its panel, the page does not', await m.evaluate(() => { const w = document.querySelector('.qz-cross').closest('.ads-scroll'); return w.scrollWidth > w.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1; }));
    ck('phone: the weekly chart fits the screen', await m.evaluate(() => { const s = document.querySelector('svg.qz-chart'); return !!s && s.getBoundingClientRect().width <= innerWidth && s.getBoundingClientRect().height > 100; }));
  }
  await m.screenshot({ path: path.join(OUT, `ads-quiz-${CASE}-phone.png`), fullPage: true });
  await p.screenshot({ path: path.join(OUT, `ads-quiz-${CASE}.png`), fullPage: true });
  ck('no page error', p.errs.length === 0 && m.errs.length === 0 && rb.errs.length === 0, p.errs.concat(m.errs).join(' | '));
  await b.close();
  console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
})();
