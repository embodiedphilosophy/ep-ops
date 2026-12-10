// Business › Finance when the bank data is behind (the sheet's Expenses tab is filled from Relay by hand, the cash balance typed into Config).
// Run with the app on :3100 and the sheet mock started with MOCK_BANK_STOPS=<a month number before this one> (finance-bank.sh does both). Reads only.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const stops = Number(process.env.MOCK_BANK_STOPS), now = new Date(), cur = now.getMonth() + 1;
const name = m => new Date(Date.UTC(now.getFullYear(), m - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: fs.readFileSync(path.join(OUT, 'cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, ''), url: U }]);
  const p = await ctx.newPage();
  await p.goto(U + '/ops/business'); await p.waitForSelector('.ops-kpis');
  const tile = async l => (await p.locator('.ops-kpis li', { hasText: l }).first().innerText()).replace(/\s+/g, ' ');
  ck('this month: a note says the bank statement stops at that month, and to update the cash', new RegExp(`imported up to ${name(stops)}`).test(await p.locator('.ops-note').first().innerText()) && /update the cash balance/.test(await p.locator('.ops-note').first().innerText()));
  ck('Operating profit says since when there are no bank expenses', new RegExp(`— No bank expenses since ${name(stops)}`).test(await tile('Operating profit')), await tile('Operating profit'));
  ck('Cash is marked out of date, with how many days', /Out of date: last set .* days ago/.test(await tile('Cash')) && (await p.locator('.ops-kpis li.is-bad', { hasText: 'Cash' }).count()) === 1, await tile('Cash'));
  const mm = `${now.getFullYear()}-${String(stops).padStart(2, '0')}`;
  await p.goto(U + `/ops/business?view=finance&m=${mm}`); await p.waitForSelector('.ops-kpis');
  ck(`${name(stops)} itself: an operating profit, and no bank note`, /\$[\d,]+ After \$6,000 of expenses/.test(await tile('Operating profit')) && !(await p.locator('.ops-note', { hasText: 'bank statement' }).count()), await tile('Operating profit'));
  await p.screenshot({ path: path.join(OUT, 'finance-bank.png') });
  await b.close();
  console.log(bad ? `${bad} failed` : 'finance, bank behind: all checks passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
