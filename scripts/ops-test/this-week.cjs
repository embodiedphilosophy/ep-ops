// "This Week" (18 Dec 2026, was Today) holds the calendar, so Programming › Calendar left the sidebar. Old Calendar addresses land on
// This Week with the same month or day; the hidden Programs and All Sessions lists still open at /ops/schedule. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(U + '/ops'); await p.waitForSelector('nav');
  const side = await p.locator('nav').first().innerText();
  ck('the sidebar says This Week', /This Week/.test(side) && !/^\s*Today\s*$/m.test(side), side.slice(0, 200));
  ck('Programming has no Calendar', !/^\s*Calendar\s*$/m.test(side), side);
  await p.locator('nav').getByText('Programming', { exact: true }).first().click().catch(() => {}); await p.waitForTimeout(300);
  const open = await p.locator('nav').first().innerText();
  ck('Programming still has Program Design and Teacher Outreach', /Program Design/.test(open) && /Teacher Outreach/.test(open), open);
  ck('This Week shows the calendar', await p.locator('.sc-month, .sc-grid, .sc').count() > 0);
  // Old addresses
  // The Calendar page streams a loading screen first, so the move happens in the browser (as for the dashboard's other moved addresses)
  const lands = async u => { await p.goto(U + u); await p.waitForURL(x => new URL(x).pathname === '/ops', { timeout: 20000 }).catch(() => {}); return p.url(); };
  let at = await lands('/ops/schedule');
  ck('/ops/schedule lands on This Week', new URL(at).pathname === '/ops', at);
  at = await lands('/ops/schedule?cal=month&d=2027-02-10'); await p.waitForSelector('.sc-month', { timeout: 30000 }).catch(() => {});
  ck('…keeping the month it pointed at', new URL(at).pathname === '/ops' && new URL(at).search.includes('d=2027-02-10') && /February 2027/.test(await p.locator('.sc').first().innerText().catch(() => '')), at);
  at = await lands('/ops/programs?layout=calendar');
  ck('Program Design’s old calendar address lands there too', new URL(at).pathname === '/ops', at);
  const lists = await p.goto(U + '/ops/schedule?view=programs');
  ck('the hidden Programs list still opens', lists.status() === 200 && new URL(p.url()).pathname === '/ops/schedule', p.url());
  ck('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
