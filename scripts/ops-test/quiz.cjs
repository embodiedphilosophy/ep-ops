// Quiz (its own place, /ops/quiz) in a browser, desktop (1360) and phone (390). Needs run.sh running (the mock stands in for the quiz site at /quiz).
// Who may open it, the numbers laid out from quiz-fixture.json, the source filter link, small cells hidden, the old Ads › Quiz address, the quiz site down. Mock only.
// Run: node scripts/ops-test/quiz.cjs   (the "not connected" note: restart run.sh with MOCK_NOQUIZ=1, then node scripts/ops-test/quiz.cjs nokey)
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', M = 'http://localhost:4555', OUT = path.join(__dirname, 'out'), CASE = process.argv[2] || 'full';
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const get = (u, c = DIRECTOR) => fetch(U + u, { redirect: 'manual', headers: { Cookie: `ep_ops=${c}` } });

(async () => {
  const b = await chromium.launch();
  const page = async (c, w = 1360) => { const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); await ctx.addCookies([{ name: 'ep_ops', value: c, url: U }]); return ctx.newPage(); };
  if (CASE === 'nokey') {
    const p = await page(DIRECTOR); await p.goto(U + '/ops/quiz');
    ck('no key: the page says the quiz isn’t connected and what to add', /The quiz isn’t connected yet[\s\S]*QUIZ_ADMIN_KEY/.test(await p.locator('main.ops').innerText()));
    await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
  }
  await fetch(M + '/__quiz?mode=ok');
  const p = await page(DIRECTOR); await p.goto(U + '/ops/quiz');
  const t = await p.locator('main.ops').innerText();
  ck('the sidebar has Practice Report (was Quiz), and it is the current place', (await p.locator('.ops-nav a[aria-current=page]').innerText()).trim() === 'Practice Report');
  ck('the six headline figures', ['Visitors', 'Started', 'Reached email', 'Leads', 'Saw an offer', 'Checkouts'].every(x => t.toUpperCase().includes(x.toUpperCase())) && /438/.test(t) && /196/.test(t));
  ck('checkouts as a share of those who saw an offer (5 of 196 → 3%)', /3% of those who saw an offer/.test(t));
  ck('where people stop: every screen, with the offers screen', (await p.locator('.qa-table').first().locator('tbody tr').count()) === 8 && /Offers \(before the report\)/.test(t));
  ck('the three biggest drops before the email are flagged', (await p.locator('tr.qa-hot').count()) === 3);
  ck('offers and checkouts in plain words', /Went to checkout\s+Meditation Pass, monthly \(free week\)\s+Before the report\s+4/.test(t) && /Skipped the offers/.test(t) && /Inside the report/.test(t));
  ck('who they are: lists with shares and counts', /Saṅkalpa chosen/.test(t) && /40 days/.test(t) && /61%/.test(t));
  ck('roles by familiarity: a group under 5 says so, never the number', /under 5/.test(t) && !/Yoga teacher\s+17\s+3/.test(t));
  const href = await p.locator('.qa-table a', { hasText: 'ad3-stalling' }).getAttribute('href');
  ck('an ad links to the same page narrowed to it', href === '/ops/quiz?source=meta&campaign=practice-quiz&content=ad3-stalling', href);
  await p.goto(U + href);
  ck('narrowed: the filter shows and can be cleared', (await p.locator('.qa-clear').count()) === 1 && (await p.locator('.qa-clear').getAttribute('href')) === '/ops/quiz');
  await p.goto(U + '/ops/quiz?days=7');
  ck('period chips', (await p.locator('.qa-bar a[aria-current=page]').innerText()).trim() === '7 days');
  await p.goto(U + '/ops/ads');
  ck('Ads has no Quiz tab any more', !(await p.locator('.ops-placetabs a', { hasText: /^Quiz$/ }).count()));
  const r = await get('/ops/ads?view=quiz');
  ck('the old Ads › Quiz address goes to /ops/quiz in one step', [307, 308].includes(r.status) && new URL(r.headers.get('location'), U).pathname === '/ops/quiz', `${r.status} ${r.headers.get('location')}`);
  await p.goto(U + '/ops/ads?view=insights');
  ck('Audience insights links to the new place', (await p.locator('a[href="/ops/quiz"]').count()) >= 1);
  // Phone
  const m = await page(DIRECTOR, 390); await m.goto(U + '/ops/quiz');
  ck('phone: nothing wider than the screen except the scrolling tables', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await m.screenshot({ path: path.join(OUT, 'quiz-phone.png'), fullPage: true }); await p.goto(U + '/ops/quiz'); await p.screenshot({ path: path.join(OUT, 'quiz.png'), fullPage: true });
  // Who may see it: directors and the Ads role (Rebecka); nobody else
  for (const [who, email, may] of [['Rebecka (Ads role)', 'rebecka@example.com', true], ['Floss', 'floss@example.com', false], ['Irene', 'irene@example.com', false], ['a teacher', 'abha@example.com', false]]) {
    const o = await page(cookie(email)); await o.goto(U + '/ops/quiz');
    const there = new URL(o.url()).pathname === '/ops/quiz' && (await o.locator('h1', { hasText: 'Practice Report' }).count()) > 0;
    ck(`${who} ${may ? 'sees' : 'is sent away from'} Quiz`, there === may, o.url());
    ck(`${who}: the sidebar ${may ? 'has' : 'has no'} Quiz`, ((await o.locator('.ops-nav a', { hasText: /^Practice Report$/ }).count()) > 0) === may);
  }
  // The quiz site down: plain words, the page still opens
  await fetch(M + '/__quiz?mode=down'); await p.goto(U + '/ops/quiz');
  ck('quiz site down: a plain message, no table', /couldn’t give its numbers/.test(await p.locator('main.ops').innerText()) && !(await p.locator('.qa-table').count()));
  await fetch(M + '/__quiz?mode=ok');
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
})();
