// "Cancel event" at the top of the program page (app/ops/events/EventActions.js CancelEvent, POST /api/ops/event cancel / cancelMany):
// a program with several sessions still to come cancels them all in one go (past sessions stay), a single event cancels that one, both
// land on Programs → Cancelled, and someone who doesn't edit events gets no button. Fresh run.sh, `source env.sh`, then:
//   node scripts/ops-test/cancel-event.cjs
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const path = require('path');
const U = 'http://localhost:3100';
const as = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), ...(who ? [who] : [])]).toString().trim();
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: as(), url: U }]);   // the director
  const p = await ctx.newPage();
  const said = []; let peek = false; p.on('dialog', d => { said.push(d.message()); peek ? d.dismiss() : d.accept(); });
  await p.goto(U + '/ops/programs?layout=list'); await p.waitForSelector('.pg-table');
  const links = [...new Set(await p.$$eval('.pg-table a[href^="/ops/programs/"]', as => as.map(a => a.getAttribute('href').split('?')[0])))];
  let multi = null, single = null;
  for (const l of links.slice(0, 40)) {
    if (multi && single) break;
    await p.goto(U + l);
    const btn = p.locator('.pg-head-row button:has-text("Cancel event")');
    if (!(await btn.count())) continue;
    said.length = 0; peek = true;
    await btn.click(); await p.waitForTimeout(300); peek = false;
    const m = said[0] || '';
    if (/All \d+ sessions still to come/.test(m) && !multi) multi = { l, n: Number(m.match(/All (\d+) sessions/)[1]) };
    else if (/^Cancel “.*”\? It comes off/.test(m) && !single) single = { l };
  }
  ck('a program with several sessions to come has Cancel event at the top', !!multi);
  ck('a single event has Cancel event at the top', !!single);

  const statusOf = async l => { await p.goto(U + l); return p.locator('.pg-head-row button:has-text("Cancel event")').count(); };
  const box = await (async () => { if (!multi) return null; await p.goto(U + multi.l); return p.locator('.pg-head-row button:has-text("Cancel event")').boundingBox(); })();
  ck('it sits in the top row of the page', box && box.y < 400, JSON.stringify(box));

  if (multi) {
    said.length = 0;
    await p.locator('.pg-head-row button:has-text("Cancel event")').click();
    await p.waitForURL(/show=cancelled/, { timeout: 20000 }).catch(() => {});
    ck('cancelling the program says how many went', said.some(s => new RegExp(`Cancelled ${multi.n} sessions`).test(s)), said.join(' / '));
    ck('then shows Programs → Cancelled', /show=cancelled/.test(p.url()));
    ck('the program has nothing left to cancel', (await statusOf(multi.l)) === 0);
  }
  if (single) {
    said.length = 0;
    await p.goto(U + single.l);
    await p.locator('.pg-head-row button:has-text("Cancel event")').click();
    await p.waitForURL(/show=cancelled/, { timeout: 20000 }).catch(() => {});
    ck('cancelling a single event says so', said.some(s => /^Cancelled\./.test(s)), said.join(' / '));
  }

  // Phone width: the button doesn't push the page sideways
  const ph = await b.newContext({ viewport: { width: 390, height: 844 } }); await ph.addCookies([{ name: 'ep_ops', value: as(), url: U }]);
  const pp = await ph.newPage(); await pp.goto(U + links[0]);
  ck('fits a phone', (await pp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);

  // A teacher sees no button
  const t = await b.newContext(); await t.addCookies([{ name: 'ep_ops', value: as('abha' + '@example.com'), url: U }]);
  const tp = await t.newPage(); await tp.goto(U + links[0]);
  ck('a teacher gets no Cancel event', (await tp.locator('button:has-text("Cancel event")').count()) === 0);
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
