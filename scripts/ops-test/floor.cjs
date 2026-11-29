// The revenue floor in a browser (run by floor.sh after floor-api.mjs a, on the same app: jobs live, the Meta switch on at the mock, Meta's "outside" world, a forecast key). It sets its own small books on the mock
// (sales of $400 a day, a plan, a big payroll so the ads have something to bring, Subscriptions) and checks, at 1360 and 390 px: Business › Forecast opens with "The floor" card (needed, MRR, launches, ads must bring,
// brought so far, the pace, spend needed, the status chip, the sources and caveats, the bare minimum / target choice); Ads › Autonomy carries one compact read-only line for a director and for the Ads role, and the
// Ads role sees no cost, payroll or subscription figure; Room to widen shows the floor beside it; no sideways scroll, every tap at least 44 px, no errors in the console. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100', MOCK = 'http://localhost:4555', META = 'http://localhost:4556', OUT = path.join(__dirname, 'out');
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0, good = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else { good++; console.log('ok  ', n); } };
const T = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), M = T.slice(0, 7);
const addD = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addM = (m, n) => { const t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const usd = n => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const days = Array.from({ length: 41 }, (_, i) => addD(T, i - 40));
const PEOPLE = ['email', 'name', 'kind', 'rate', 'monthly', 'session_rate', 'sessions', 'recurring', 'only_month', 'pay_via', 'note'];
const tabs = {
  Transactions: [['t'], ['n'], ['Date', 'Gross', 'Fees', 'Refunds', 'Source', 'Campaign'], ...days.map(d => [d, usd(400), `(${usd(12)})`, '-', '', '']), [addD(T, -2), usd(1500), '-', '-', 'kit', 'cyber-week-2026']],
  'Ad Spend': [['a'], ['Date', 'Campaign', 'Spend'], ...days.map(d => [d, 'Evergreen', usd(50)])],
  Budget: [['b'], [], [], ['Line', 'Maps to', 'Type', M], ['Courses', '', 'Revenue', '$20,000'], ['Cyber Monday campaign', '', 'Revenue', '$10,000'], ['Payroll & Staff', '', 'Operating', '$6,000'], ['Meta / Advertising', '', 'Ad spend', '$3,000'], ['Software & Subscriptions', '', 'Operating', '$500']],
  Expenses: [['e'], ['Date', 'Description', 'Category', 'Amount'], [addD(T, -3), 'Zoom', 'Software & Subscriptions', '($150.00)']],
  Subscriptions: [['Subscriptions'], ['x'], [], ['Month', 'Wisdom School', 'Total sub rev', 'MoM change'], [addM(M, -2), '-', '$17,000.00', '-'], [addM(M, -1), '-', '$15,000.00', '-'], [M, '-', '$4,000.00', '-']],
  'Payroll People': [PEOPLE, ['sal.one.marker@example.invalid', 'Sal One Marker', 'salary', '', '25000', '', '', 'yes', '', 'gusto', '']],
};
(async () => {
  await fetch(`${META}/__reset`); await fetch(`${META}/__world?name=outside`);
  await fetch(`${MOCK}/__tabs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabs }) });
  await fetch(`${U}/api/ops/forecast?fresh=1`, { headers: { Cookie: `ep_ops=${DIRECTOR}` } });   // read the books again, so the floor is worked out from these
  const b = await chromium.launch(), writes0 = (await (await fetch(`${META}/__log`)).json()).requests.filter(r => r.write).length;
  for (const [name, vp] of [['1360', { width: 1360, height: 900 }], ['390', { width: 390, height: 800 }]]) {
    const open = async who => { const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: who, url: U }]); const p = await ctx.newPage(); p.errs = []; p.posts = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('request', r => { if (r.method() !== 'GET') p.posts.push(r.url()); }); return { ctx, p }; };
    const flat = async (p, sel) => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ');
    const small = (p, root) => p.evaluate(r => [...document.querySelectorAll(`${r} a, ${r} button`)].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43).map(e => (e.innerText || e.getAttribute('aria-label') || '').slice(0, 30)), root);

    console.log(`-- the director’s Forecast page (${name}px)`);
    let { ctx, p } = await open(DIRECTOR);
    await p.goto(U + '/ops/business?view=forecast&fresh=1'); await p.waitForSelector('#floor');
    const card = await flat(p, '#floor');
    ck(`[${name}] "The floor" is the first card after the band, with a status chip and a plain headline`, (await p.locator('main section').nth(1).getAttribute('id')) === 'floor' && /The floor\s+(Behind the floor|On pace|Ahead of the floor|Not enough to say)/.test(card) && /(Behind the floor by about \$[\d,]+|On pace:|Ahead of the floor|Not enough to say)/.test(card), card.slice(0, 200));
    ck(`[${name}] every line of the floor is there: needed, MRR, launches, ads must bring, brought so far, pace, spend needed`, ['Needed (bare minimum)', 'Covered by subscriptions (MRR)', 'Covered by launches', 'The ads must bring', 'Brought so far', 'Pace', 'Spend needed at today’s return'].every(t => card.includes(t)), card.slice(0, 300));
    ck(`[${name}] it says what MRR means (the last full month’s subscription income) and the launch rule (email sales so far, half the plan until ads start)`, /subscription income \(\$15,000\)/.test(card) && /email sales already in/.test(card) && /half its plan/.test(card), card.slice(0, 500));
    ck(`[${name}] it says where ad revenue comes from and the caveats are there`, /Meta’s number|real sales/.test(card) && /Subscribers who leave or join this month move it/.test(card) && /never changes the 1\.2× turn-off line or the 1\.5× raise line/.test(card));
    ck(`[${name}] the plain sentence “about $X still has to come from ad performance”`, /To cover the month, about \$[\d,]+ still has to come from ad performance/.test(card), card.slice(0, 400));
    ck(`[${name}] the bare minimum / target choice is there, the bare minimum pressed, and choosing the target posts once and says so`, (await p.locator('.fc-basis button[aria-pressed=true]').innerText()).startsWith('The bare minimum'), '');
    await p.getByRole('button', { name: 'The target (everything)' }).click(); await p.waitForSelector('.fc-basis [role=status]');
    ck(`[${name}] saving the target says it is saved and posts exactly once`, /Saved/.test(await flat(p, '.fc-basis')) && p.posts.length === 1, JSON.stringify(p.posts));
    await p.reload(); await p.waitForSelector('#floor');
    ck(`[${name}] after a reload the card asks for the target`, /Needed \(target\)/.test(await flat(p, '#floor')) && (await p.locator('.fc-basis button[aria-pressed=true]').innerText()).startsWith('The target'));
    await p.getByRole('button', { name: 'The bare minimum (running costs)' }).click(); await p.waitForSelector('.fc-basis [role=status]');
    ck(`[${name}] no sideways scroll, no error, taps at least 44px`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) && p.errs.length === 0 && (await small(p, '#floor')).length === 0, `${p.errs.join('|')} ${(await small(p, '#floor')).join('|')}`);
    await p.screenshot({ path: path.join(OUT, `floor-forecast-${name}.png`), fullPage: true });
    ck(`[${name}] the old “For the ads” line is gone from the band`, !/For the ads:/.test(await flat(p, '[aria-label="Where the month stands"]')));
    await ctx.close();

    console.log(`-- Ads › Autonomy (${name}px)`);
    for (const [who, c, isDir] of [['director', DIRECTOR, true], ['Ads role (Rebecka)', cookie('rebecka@example.com'), false]]) {
      ({ ctx, p } = await open(c));
      await p.goto(U + '/ops/ads?view=autonomy&fresh=1'); await p.waitForSelector('[aria-label="The three locks"]'); await p.waitForSelector('section[aria-label="The revenue floor"] .sub');
      const t = await flat(p, 'section[aria-label="The revenue floor"]');
      ck(`[${name}] ${who}: one compact floor line with the status, what the ads must bring, what they brought and what more spending takes`, /(Behind the floor|On pace|Ahead of the floor|Not enough to say)/.test(t) && /Ads must bring this month\s*\$[\d,]+/.test(t) && /Brought so far/.test(t) && /(More ad spend at today’s return|More spending)/.test(t), t.slice(0, 300));
      ck(`[${name}] ${who}: it is read only (no button) and says nothing changes by itself`, (await p.locator('section[aria-label="The revenue floor"] button').count()) === 0 && /nothing changes by itself, and the 1\.2× and 1\.5× rules are as they were/.test(t));
      ck(`[${name}] ${who}: ${isDir ? 'a director gets the link to the whole floor' : 'the Ads role gets no link to the forecast and no cost, payroll or subscription figure'}`, isDir ? (await p.locator('section[aria-label="The revenue floor"] a[href$="#floor"]').count()) === 1 : (await p.locator('section[aria-label="The revenue floor"] a').count()) === 0 && !/payroll|MRR|15,000|subscription|Needed|bare minimum/i.test(t), t.slice(0, 300));
      ck(`[${name}] ${who}: the page posted nothing, no sideways scroll, no errors, taps at least 44px`, p.posts.length === 0 && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) && p.errs.length === 0 && (await small(p, 'section[aria-label="The revenue floor"]')).length === 0, `${p.posts} ${p.errs.join('|')} ${(await small(p, 'section[aria-label="The revenue floor"]')).join('|')}`);
      if (isDir) await p.screenshot({ path: path.join(OUT, `floor-autonomy-${name}.png`), fullPage: true });
      await ctx.close();
    }

    console.log(`-- Room to widen carries the floor beside it (${name}px)`);
    ({ ctx, p } = await open(DIRECTOR));
    await p.goto(U + '/ops/business?view=forecast&fresh=1'); await p.waitForSelector('section[aria-label="Room to widen"] .ads-mode');
    ck(`[${name}] the Room to widen card opens with the floor line`, /The revenue floor:/.test(await flat(p, 'section[aria-label="Room to widen"]')));
    await ctx.close();
  }
  await fetch(`${MOCK}/__tabs?reset=1`); await fetch(`${U}/api/ops/forecast?fresh=1`, { headers: { Cookie: `ep_ops=${DIRECTOR}` } });
  ck('no browser step wrote anything to Meta', (await (await fetch(`${META}/__log`)).json()).requests.filter(r => r.write).length === writes0);
  await b.close();
  console.log(`floor.cjs: ${good} ok, ${bad} FAIL`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (threw)', e.message); process.exit(1); });
