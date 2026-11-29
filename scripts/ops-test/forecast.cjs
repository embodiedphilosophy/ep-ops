// Business › Forecast in a browser (run by forecast.sh): the page for a director at 1360 and 390 px. It sets its own small books on the mock (a sale of $400 a day, fees, an ad spend, a plan, a bank list)
// and checks: the band sentence, the picture (an SVG with a text alternative) and the tables, the freshness strip, the month switcher, no sideways scroll on a phone, every tap target at least 44 px tall, and no
// errors in the console. Mock only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', MOCK = 'http://localhost:4555', OUT = path.join(__dirname, 'out');
const DIRECTOR = fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0, good = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else { good++; console.log('ok  ', n); } };
const T = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), M = T.slice(0, 7);
const addD = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const usd = n => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const days = Array.from({ length: 41 }, (_, i) => addD(T, i - 40));
const tabs = {
  Transactions: [['t'], ['n'], ['Date', 'Gross', 'Fees', 'Refunds'], ...days.map(d => [d, usd(400), `(${usd(12)})`, '-'])],
  'Ad Spend': [['a'], ['Date', 'Campaign', 'Spend'], ...days.map(d => [d, 'Evergreen', usd(50)])],
  Budget: [['b'], [], [], ['Line', 'Maps to', 'Type', M], ['Courses', '', 'Revenue', '$20,000'], ['Cyber Monday campaign', '', 'Revenue', '$10,000'], ['Payroll & Staff', '', 'Operating', '$6,000'], ['Meta / Advertising', '', 'Ad spend', '$3,000'], ['Software & Subscriptions', '', 'Operating', '$500'], ['Taxes', '', 'Below the line', '$400']],
  Expenses: [['e'], ['Date', 'Description', 'Category', 'Amount'], [addD(T, -3), 'Zoom', 'Software & Subscriptions', '($150.00)']],
};
(async () => {
  await fetch(`${MOCK}/__tabs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabs }) });
  const b = await chromium.launch();
  for (const [name, vp] of [['1360', { width: 1360, height: 900 }], ['390', { width: 390, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp }); await ctx.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]);
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(U + '/ops/business?view=forecast'); await p.waitForSelector('[aria-label="Where the month stands"]');
    const flat = async sel => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' ');
    ck(`[${name}] Forecast is a Business tab and is the current one`, (await p.locator('nav[aria-label="business views"] a').allInnerTexts()).join('|').includes('Forecast') && (await p.locator('nav[aria-label="business views"] a[aria-current=page]').innerText()).trim() === 'Forecast');
    const band = await flat('[aria-label="Where the month stands"]');
    ck(`[${name}] a band word and one plain sentence with the numbers`, /(On track|Watch|Short|Not enough to say)/.test(band) && /so far: \$[\d,]+ in, expected to end around \$[\d,]+; costs are about \$[\d,]+/.test(band), band.slice(0, 200));
    ck(`[${name}] the picture is an SVG with a text alternative, and the same numbers are in tables`, (await p.locator('figure svg[role=img]').count()) === 1 && /Revenue so far and projected/.test(await p.locator('figure svg').getAttribute('aria-label')) && (await p.locator('table').count()) >= 2);
    const rev = await flat('[aria-label="Revenue"]');
    ck(`[${name}] the revenue table has every row`, ['Sales so far', 'Low projection', 'Expected (base)', 'The plan (high)', 'Needed: running costs', 'Needed: everything'].every(t => rev.includes(t)), rev.slice(0, 160));
    const cost = await flat('[aria-label="Costs"]');
    ck(`[${name}] the cost table has plan, so far and forecast per line, a source chip, and the two totals`, ['Payroll & Staff', 'Faculty', 'Software & subscriptions', 'Meta ads', 'Card and processor fees', 'Taxes', 'below the line', 'Running costs', 'Everything'].every(t => cost.includes(t)) && /Plan\s*So far\s*Forecast/.test(cost) && /Live|By hand|Plan|Daily/.test(cost), cost.slice(0, 200));
    const fr = await flat('[aria-label="Where the numbers come from"]');
    ck(`[${name}] the freshness strip names each source, live or by hand, with its date`, ['Sales (Transactions tab)', 'Ad spend (Ad Spend tab)', 'Bank list (Expenses tab)', 'Plan (Budget tab)'].every(t => fr.includes(t)) && /Live, as of/.test(fr) && /By hand, as of/.test(fr), fr.slice(0, 200));
    ck(`[${name}] the caveats are on the page`, /projections, not promises/i.test(await p.innerText('main')));
    ck(`[${name}] no sideways scroll`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    const small = await p.evaluate(() => [...document.querySelectorAll('nav[aria-label="Month"] a, main section a, main section button, main section summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43).map(e => (e.innerText || '').slice(0, 40)));
    ck(`[${name}] every link and button in the page is at least 44px tall`, small.length === 0, small.join(' | '));
    ck(`[${name}] no errors in the console`, errs.length === 0, errs.join(' | ').slice(0, 300));
    await p.screenshot({ path: path.join(OUT, `forecast-${name}.png`), fullPage: true });
    await p.getByRole('link', { name: 'Next month' }).click(); await p.waitForSelector('[aria-label="Where the month stands"]');
    ck(`[${name}] "Next month" opens next month (every day to come, no sales yet)`, /hasn’t started/.test(await flat('[aria-label="Where the month stands"]')) && /m=\d{4}-\d{2}/.test(p.url()));
    ck(`[${name}] the switcher marks the current choice`, (await p.locator('nav[aria-label="Month"] a[aria-current=page]').innerText()).trim() === 'Next month');
    await ctx.close();
  }
  await fetch(`${MOCK}/__tabs?reset=1`);
  await b.close();
  console.log(`forecast.cjs: ${good} ok, ${bad} FAIL`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL (threw)', e.message); process.exit(1); });
