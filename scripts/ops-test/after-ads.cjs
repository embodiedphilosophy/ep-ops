// Business › Finance › After ad costs, in a browser (needs the app on :3100 and the sheet loaded by after-ads-api.mjs of the same phase, which after-ads.sh runs first):
//   node after-ads.cjs ok          the section on Finance at 1360 and 390 px: the strip, the chart (an image with a description, the aim as a band, a bar for each month), the table behind it, the year to date,
//                                  new customers, products as bars, the caveats and the "data as of" time; 44px targets; no sideways scroll; the section is not on the Ads tabs; a failing answer shows a plain message and Try again
//   node after-ads.cjs sheetdown   the sales tab is refused: Finance still opens, the section says why in plain words and shows the ad spend
//   node after-ads.cjs dbdown      the database is out: the sales numbers show, the customer part says why
// Mock only. Looking at the page writes nothing.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', PHASE = process.argv[2] || 'ok'; let bad = 0;
const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const DIRECTOR = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const writes = () => (fs.readFileSync(path.join(__dirname, 'out/mock.log'), 'utf8').match(/^.*(WROTE|APPENDED|ADDED TAB|ADDED ROWS).*$/gm) || []).length;
const NOW = new Date(), CUR = NOW.getMonth() + 1;
(async () => {
  const b = await chromium.launch(), errs = [], w0 = writes();
  const open = async vp => { const c = await b.newContext({ viewport: vp }); await c.addCookies([{ name: 'ep_ops', value: DIRECTOR, url: U }]); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return p; };
  const p = await open({ width: 1360, height: 900 });
  await p.goto(U + '/ops/business?view=finance'); await p.waitForSelector('#after-ad-costs');
  await p.waitForFunction(() => !document.querySelector('#after-ad-costs[aria-busy="true"]'), null, { timeout: 20000 });
  const sec = p.locator('#after-ad-costs'), text = () => sec.innerText();

  console.log(`-- ${PHASE}: Finance opens and the section is there`);
  ck('Finance still has its own six figures first, and the section is one more panel on it (not a new tab)', (await p.locator('.ops-kpis').first().locator('li').count()) === 6 && (await p.locator('nav[aria-label="business views"] a').allInnerTexts()).join('|') === 'Finance|Payroll' && (await p.locator('h1').innerText()) === 'Finance');
  ck('the heading says "After ad costs" and the time the data is as of', /After ad costs/.test(await sec.locator('h2').innerText()) && /Data as of [A-Z][a-z]+ \d+(,| at) \d+:\d\d/.test(await text()));

  if (PHASE === 'sheetdown') {
    const t = await text();
    ck('the sales couldn’t be read: it says so, why, and that nothing after ad costs can be worked out', /The sales couldn’t be read\./.test(t) && /isn’t shared with the dashboard/.test(t) && /nothing after ad costs can be worked out/.test(t), t.slice(0, 400));
    await sec.locator('details.ops-tableview summary').click();
    ck('the ad spend is still shown (in the table behind the chart)', (await sec.locator('.aac-table tbody tr').count()) === 13 && (await sec.locator('.aac-table tbody tr').nth(12).innerText()).includes('$'));
    ck('the chart describes every month as "not available" and draws no bar (a dash, never a zero)', ((await sec.locator('svg[role=img]').getAttribute('aria-label')).match(/not available/g) || []).length === 13 && (await sec.locator('.aac-bar').count()) === 0);
    ck('no products section and no figures invented', (await sec.locator('.aac-h3', { hasText: 'By product' }).count()) === 0);
    ck('no page errors; the rest of Finance still works', errs.length === 0 && (await p.locator('#to-pay').count()) === 1);
    await p.screenshot({ path: __dirname + '/out/after-ads-sheetdown.png', fullPage: true });
    await b.close(); process.exit(bad ? 1 : 0);
  }
  if (PHASE === 'dbdown') {
    const t = await text();
    ck('the customer figures couldn’t be read: it says the database is out, and why, in plain words', /The customer figures couldn’t be read\./.test(t) && /database host says a limit was reached/.test(t) && /sales and ad spend below don’t depend on it/.test(t), t.slice(0, 500));
    ck('the sales, the strip and the chart still show: thirteen bars (or dashes for months without ad spend)', /How the goal is going/.test(t) && (await sec.locator('.aac-bar').count()) === CUR && /By product/.test(t), String(await sec.locator('.aac-bar').count()));
    ck('new customers say "Not available", never a zero', /New customers this month\s+—/.test(t) || /Not available/.test(t));
    await p.screenshot({ path: __dirname + '/out/after-ads-dbdown.png', fullPage: true });
    ck('no page errors', errs.length === 0);
    await b.close(); process.exit(bad ? 1 : 0);
  }

  console.log('-- the strip: how the goal is going');
  const t = await text(), tiles = await sec.locator('.aac-kpis').first().locator('li').allInnerTexts();
  ck('four figures: this month so far, last month, the monthly average, and what comes back for every $1', tiles.length === 4 && /This month so far/.test(tiles[0]) && /Last month/.test(tiles[1]) && /Monthly average/.test(tiles[2]) && /Back for every \$1 of ad spend/.test(tiles[3]), tiles.join(' | '));
  ck('the return says "all sales, not only ad sales" and the $1.50 line', /all sales, not only ad sales/i.test(tiles[3]) && /\$1\.50/.test(tiles[3]));
  ck('the aim is stated as an aspiration and not a promise or a forecast', /\$50,000 to \$80,000 a month after ad costs/.test(t) && /not a promise, and not a forecast/.test(t) && !/will reach|on track|projected|forecast to/.test(t));

  console.log('-- the chart');
  const svg = sec.locator('svg[role=img]'), label = await svg.getAttribute('aria-label');
  ck('the chart is an image with a description of every month and the aim', /What was left after Meta ad costs each month/.test(label) && label.split('; ').length === 13 && /The shaded band is the aim of \$50,000 to \$80,000/.test(label), label.slice(0, 200));
  ck('the aim is a shaded band, with one bar for each month that has ad spend this year so far', (await sec.locator('.aac-band').count()) === 1 && (await sec.locator('.aac-bar').count()) === CUR, String(await sec.locator('.aac-bar').count()));
  ck('there is a legend, and a note saying a dash is a month without ad spend', /The aim: \$50,000 to \$80,000 a month \(a hope, not a forecast\)/.test(t) && /A dash means that month has no Meta ad spend in the sheet/.test(t));

  console.log('-- the table behind the chart');
  const det = sec.locator('details.ops-tableview');
  ck('the numbers are behind the chart in a table, closed to start with', (await det.count()) === 1 && !(await det.evaluate(e => e.open)));
  await det.locator('summary').click();
  const rows = sec.locator('.aac-table tbody tr'), heads = await sec.locator('.aac-table thead th').allInnerTexts();
  ck('eleven headed columns and thirteen months, this month last and marked "so far", a total row for this year', heads.length === 11 && (await rows.count()) === 13 && /\(so far\)/.test(await rows.nth(12).locator('th').innerText()) && /This year so far/.test(await sec.locator('.aac-table tfoot').innerText()), heads.join('|'));
    const cells = await rows.nth(12).locator('td').allInnerTexts();
  ck('this month’s row: sales $580, refunds a dash, fees −$20 (19.52 shown in whole dollars), net sales $560, six new customers', cells[0] === '$580' && cells[1] === '—' && cells[2] === '−$20' && cells[3] === '$560' && cells[7] === '6', cells.join(' | '));
  ck('a month with fewer than 5 new customers reads "fewer than 5" and no number', /fewer than 5/.test(await sec.locator('.aac-table tbody').innerText()));

  console.log('-- the rest of the section');
  const heading = await sec.locator(':scope > .aac-h3').allInnerTexts();
  ck('the sections in order: How the goal is going, This year so far, New customers, By product, What to keep in mind', heading.join('|') === 'How the goal is going|This year so far|New customers|By product|What to keep in mind', heading.join('|'));
  ck('products as bars: two lists (the last three months and this year), each with bars and shares', (await sec.locator('.ops-bullets').count()) === 2 && (await sec.locator('.ops-bullets li').first().locator('.bar .fill').count()) === 1 && /Other/.test(await sec.locator('.ops-bullets').first().innerText()));
  const keep = await sec.locator('.aac-notes').innerText();
  ck('what to keep in mind: Stripe and PayPal, backfill, Meta only, before payouts and taxes, what Finance does, and which months have no ad spend', /Stripe and PayPal/.test(keep) && /backfill/.test(keep) && /Meta only/.test(keep) && /before teacher payouts, taxes/.test(keep) && /Operating profit/.test(keep) && /not counted as \$0/.test(keep), keep.slice(0, 300));
  ck('new customers: this month 6, with a cost per new customer in dollars and the 90-day average', /New customers this month\s+6/.test(t) && /Ad spend per new customer\s+\$[\d,]+\.\d\d/.test(t) && /A new customer after 90 days\s+\$[\d,]+/.test(t), t.slice(t.indexOf('New customers'), t.indexOf('New customers') + 400));
  await p.goto(U + '/ops/ads?view=customers'); await p.waitForTimeout(500);
  ck('the Ads tabs have no After ad costs section (the Ads role does not see company revenue)', (await p.locator('#after-ad-costs').count()) === 0 && !/After ad costs/.test(await p.locator('main.ops').innerText()));

  console.log('-- a failing answer');
  const q = await open({ width: 1360, height: 900 });
  await q.route('**/api/ops/after-ad-costs', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'Couldn’t work out the after-ad-costs numbers just now (made-up reason). Try again in a moment.' }) }));
  await q.goto(U + '/ops/business?view=finance'); await q.waitForSelector('#after-ad-costs [role=alert]');
  ck('it says so in plain words and offers Try again, 44px tall; the rest of Finance is still there', /Couldn’t work out the after-ad-costs numbers just now/.test(await q.locator('#after-ad-costs').innerText()) && (await q.locator('#after-ad-costs button').boundingBox()).height >= 43.5 && (await q.locator('#to-pay').count()) === 1);
  await q.unroute('**/api/ops/after-ad-costs');
  await q.locator('#after-ad-costs button').click(); await q.waitForSelector('#after-ad-costs .aac-kpis');
  ck('Try again works once the answer is back', (await q.locator('#after-ad-costs .aac-kpis').count()) >= 1);

  console.log('-- phone width (390px)');
  const ph = await open({ width: 390, height: 800 });
  await ph.goto(U + '/ops/business?view=finance'); await ph.waitForSelector('#after-ad-costs .aac-kpis'); await ph.waitForTimeout(400);
  ck('no sideways scrolling of the page', !(await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
  ck('the figures stay inside the screen', await ph.evaluate(() => [...document.querySelectorAll('#after-ad-costs .aac-kpis li')].every(l => l.getBoundingClientRect().right <= innerWidth + 1)));
  ck('the chart scrolls inside its own box (a minimum width), which can be reached with the keyboard', await ph.evaluate(() => { const s = document.querySelector('#after-ad-costs .aac-scroll'); return s.scrollWidth > s.clientWidth && s.tabIndex === 0 && getComputedStyle(s).overflowX === 'auto'; }));
  ck('the "numbers month by month" control is 44px tall', (await ph.locator('#after-ad-costs details summary').boundingBox()).height >= 43.5);
  await ph.locator('#after-ad-costs details summary').click();
  ck('the table scrolls inside its panel, the page does not', await ph.evaluate(() => { const w = document.querySelector('#after-ad-costs .ops-table-wrap'); return getComputedStyle(w).overflowX === 'auto' && w.scrollWidth > w.clientWidth && document.documentElement.scrollWidth <= innerWidth + 1; }));
  await ph.screenshot({ path: __dirname + '/out/after-ads-phone.png', fullPage: true });
  await p.goto(U + '/ops/business?view=finance'); await p.waitForSelector('#after-ad-costs .aac-kpis'); await p.waitForTimeout(300);
  await p.screenshot({ path: __dirname + '/out/after-ads-desktop.png', fullPage: true });
  ck('viewing it wrote nothing', writes() === w0);
  ck('no page errors', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(bad ? 1 : 0);
})();
