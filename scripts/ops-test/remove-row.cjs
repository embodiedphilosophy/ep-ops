// Removing a row from a Settings / website table (SiteEditor's Remove, lib/ops/store.js removePlain), and the guard that stops a quick
// double click on Add from saving the row twice. Uses Settings › One-to-one mentors (the case that came up: two identical Mary rows).
// Fresh run.sh, `source env.sh`, then: node scripts/ops-test/remove-row.cjs
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/opt/node-tools/lib/node_modules'] }));
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const BASE = 'http://localhost:3100', OUT = path.join(__dirname, 'out');
const log = () => fs.readFileSync(path.join(OUT, 'mock.log'), 'utf8');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), ...(who ? [who] : [])]).toString();

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await c.addCookies([{ name: 'ep_ops', value: cookie(), url: BASE }]);   // the director
  const rows = () => c.request.get(`${BASE}/api/ops/site?tab=mmentors`).then(r => r.json()).then(j => j.rows || []);
  const named = (list, n) => list.filter(r => r.values.mentor === n);
  const p = await c.newPage();
  p.on('dialog', d => d.accept());
  await p.goto(`${BASE}/ops/settings?view=website&s=mmentors`);

  // A double click on Add saves one row, not two
  await p.click('button:has-text("Add a row")');
  await p.fill('#s-mentor', 'Twice Clicked');
  await p.fill('#s-booking_url', 'https://calendly.com/embodied-philosophy/twice');   // a link, so no Calendly page is made
  await p.dblclick('form.ops-edit button[type=submit]');
  await p.waitForTimeout(2500);
  ok(named(await rows(), 'Twice Clicked').length === 1, 'a double click on Add saves the row once');

  // Two identical rows (as happened with Mary): Remove one, the other stays
  const add = () => c.request.post(`${BASE}/api/ops/site`, { data: { tab: 'mmentors', changes: { mentor: 'Dupe Mentor', from: '2027-05-01', to: '2027-05-31', booking_url: 'https://calendly.com/embodied-philosophy/dupe', publish: 'TRUE' } } });
  await add(); await add();
  ok(named(await rows(), 'Dupe Mentor').length === 2, 'two identical rows to start with');
  await p.reload();
  await p.locator('.ops-site-row', { hasText: 'Dupe Mentor' }).last().click();
  ok(await p.locator('form.ops-edit button:has-text("Remove")').isVisible(), 'an open row has a Remove button');
  await p.click('form.ops-edit button:has-text("Remove")');
  await p.waitForSelector('.ops-note[role=status]', { timeout: 10000 }).catch(() => {});
  ok(/Removed “Dupe Mentor/.test(await p.locator('.ops-note[role=status]').innerText().catch(() => '')), 'a plain note says it was removed');
  ok(named(await rows(), 'Dupe Mentor').length === 1, 'one copy is left');
  ok(/\(row removed\)/.test(log()), 'the Change Log records the removal');
  ok(!/CALENDLY (EVENT TYPE|CANCEL)/.test(log().split('Dupe Mentor')[1] || ''), 'nothing outside the sheet changes (no Calendly call)');

  // A row someone else changed since you opened it is not removed
  const left = named(await rows(), 'Dupe Mentor')[0];
  await c.request.post(`${BASE}/api/ops/site`, { data: { tab: 'mmentors', row: left.row, changes: { note: 'edited meanwhile' }, before: left.values } });
  const stale = await c.request.post(`${BASE}/api/ops/site`, { data: { tab: 'mmentors', row: left.row, remove: true, before: left.values } });
  ok(stale.status() === 409 && named(await rows(), 'Dupe Mentor').length === 1, 'removing a row changed since it was opened is refused (409) and nothing is lost');

  // A new row after a removal goes under the last row and the list stays right
  const after = await c.request.post(`${BASE}/api/ops/site`, { data: { tab: 'mmentors', changes: { mentor: 'After Removal', booking_url: 'https://calendly.com/embodied-philosophy/after', publish: 'TRUE' } } }).then(r => r.json());
  ok(after.ok && named(await rows(), 'After Removal').length === 1 && named(await rows(), 'Dupe Mentor').length === 1, 'adding after a removal works and overwrites nothing');

  // A table you can't add rows to has no Remove; staff who can't edit get none either
  const team = await c.request.post(`${BASE}/api/ops/site`, { data: { tab: 'links', row: 2, remove: true, before: {} } });
  ok(team.status() === 400, 'a table that takes no new rows refuses Remove');
  const s = await b.newContext(); await s.addCookies([{ name: 'ep_ops', value: cookie('ichha' + '@embodiedphilosophy.com'), url: BASE }]);
  const r = await s.request.post(`${BASE}/api/ops/site`, { data: { tab: 'mmentors', row: left.row, remove: true, before: {} } });
  ok(r.status() === 403 || r.status() === 401, 'someone who can’t edit settings can’t remove');

  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator('.ops-site-row', { hasText: 'Dupe Mentor' }).first().click();
  ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the Remove button fits a phone');
  await p.screenshot({ path: path.join(OUT, 'remove-row.png') });
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
