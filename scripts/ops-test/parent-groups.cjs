// "What it falls under" (Parent Program) gets Living Room Lectures and Special Events (lib/ops/programs.js › PARENTS): both are
// offered in the program editor, the Programs page has a filter for each (LRL and EVENT tracks land there by default), and
// choosing one saves Parent Program and the website's Host Label on every session (mock sheet), unless a label was typed by hand.
// Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100', cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(U + '/ops/programs'); await p.waitForSelector('.pg-chips a');
  const chips = (await p.locator('.pg-chips a').allInnerTexts()).map(t => t.replace(/\s*\d+$/, '').trim());
  ck('filters for Living Room Lectures and Special Events', chips.includes('Living Room Lectures') && chips.includes('Special Events'), chips.join('|'));
  await p.goto(U + '/ops/programs?program=special&layout=list'); await p.waitForSelector('.pg-table');
  const special = await p.locator('.pg-name').allInnerTexts();
  ck('Special Events lists the special events (EVENT track)', special.some(t => /Meditation Resolution/.test(t)), special.join(' / '));
  // The editor offers both, and choosing one saves Parent Program + Host Label on every session
  await p.goto(U + '/ops/programs/P-ws-inner-pilgrimage'); await p.waitForSelector('#ps-Parent\\ Program, [id="ps-Parent Program"]', { timeout: 15000 });
  const opts = await p.evaluate(() => [...document.querySelectorAll('#ps-parents option')].map(o => o.value));
  ck('the editor offers both', opts.includes('Living Room Lectures') && opts.includes('Special Events'), opts.join('|'));
  await p.locator('[id="ps-Parent Program"]').fill('Special Events');
  await p.locator('#settings .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved for all/.test(document.querySelector('#settings .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  const g = await p.evaluate(async () => (await fetch('/api/ops/program?series=ws-inner-pilgrimage')).json());
  ck('every session falls under Special Events', g.sessions.every(s => s.values['Parent Program'] === 'Special Events'));
  ck('and the website label (Host Label) says Special Events', g.sessions.every(s => s.values['Host Label'] === 'Special Events'), g.sessions.map(s => s.values['Host Label']).join('|'));
  await p.goto(U + '/ops/programs?program=special&layout=list'); await p.waitForSelector('.pg-table');
  ck('it now shows under Special Events', (await p.locator('.pg-name').allInnerTexts()).some(t => /Inner Pilgrimage/.test(t)));
  // A label typed by hand is kept
  await p.goto(U + '/ops/programs/P-ws-inner-pilgrimage'); await p.waitForSelector('[id="ps-Host Label"]', { timeout: 15000 });
  await p.locator('[id="ps-Host Label"]').fill('A Winter Pilgrimage'); await p.locator('#settings .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved for all/.test(document.querySelector('#settings .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  await p.reload(); await p.waitForSelector('[id="ps-Parent Program"]', { timeout: 15000 });
  await p.locator('[id="ps-Parent Program"]').fill('Living Room Lectures'); await p.locator('#settings .bar .chip.primary').click();
  await p.waitForFunction(() => /Saved for all/.test(document.querySelector('#settings .bar .hint')?.innerText || ''), null, { timeout: 20000 });
  const g2 = await p.evaluate(async () => (await fetch('/api/ops/program?series=ws-inner-pilgrimage')).json());
  ck('a hand-typed label is kept when the program moves', g2.sessions.every(s => s.values['Parent Program'] === 'Living Room Lectures' && s.values['Host Label'] === 'A Winter Pilgrimage'), g2.sessions.map(s => `${s.values['Parent Program']}/${s.values['Host Label']}`).join('|'));
  await p.goto(U + '/ops/programs?program=lrl'); await p.waitForSelector('.pg-table');
  ck('Living Room Lectures lists it now, and the LRL-track lectures', (await p.locator('.pg-name').allInnerTexts()).some(t => /Inner Pilgrimage/.test(t)));
  ck('no page errors', !errs.length, errs.join());
  await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
