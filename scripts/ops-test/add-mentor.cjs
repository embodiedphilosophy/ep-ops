// Add mentor on Mentorship › One-to-ones (app/ops/mentorship/AddMentor.js): the button sits on the "One-to-One Mentorship Windows"
// line, opens a pop-up, asks for a name, adds the row once (even on a double click), makes the Calendly page when there's no link and says
// so, and the new mentor shows in the windows list after Done. A guest mentor gets no button. Fresh run.sh, `source env.sh`, then:
//   node scripts/ops-test/add-mentor.cjs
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
  const p = await c.newPage();
  await p.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  const head = p.locator('.ops-o2o-rota-head');
  ok(/One-to-One Mentorship Windows/.test(await head.innerText()), 'the heading reads “One-to-One Mentorship Windows”');
  const btn = head.locator('button:has-text("Add mentor")');
  await btn.waitFor({ timeout: 10000 }).catch(() => {});
  ok(await btn.isVisible(), 'Add mentor sits on the same line as the heading');
  const box = await btn.boundingBox();
  ok(box && box.height >= 44, 'the button is big (at least 44px tall)');

  await btn.click();
  ok(await p.locator('dialog.pg-pop[open]').isVisible(), 'it opens a pop-up');
  await p.click('dialog button[type=submit]');
  ok(/Add their name/.test(await p.locator('dialog').innerText()), 'a name is needed');
  const before = (log().match(/CALENDLY EVENT TYPE CREATED/g) || []).length;
  await p.fill('#am-mentor', 'Popup Mentor');
  await p.fill('#am-email', 'popup-mentor' + '@example.com');
  await p.fill('#am-from', '2027-06-01'); await p.fill('#am-to', '2027-06-30');
  await p.dblclick('dialog button[type=submit]');
  await p.waitForSelector('dialog .ops-note[role=status]', { timeout: 15000 }).catch(() => {});
  ok(/Made Popup’s booking page in Calendly/.test(await p.locator('dialog').innerText()), 'the pop-up says the Calendly page was made');
  ok((log().match(/CALENDLY EVENT TYPE CREATED/g) || []).length === before + 1, 'one Calendly page, even on a double click');
  const rows = (await c.request.get(`${BASE}/api/ops/site?tab=mmentors`).then(r => r.json())).rows.filter(r => r.values.mentor === 'Popup Mentor');
  ok(rows.length === 1 && rows[0].values.publish === 'TRUE' && /sahrdaya-upaya-1-1-with-popup-mentor/.test(rows[0].values.booking_url), 'one row, shown, with the new page’s link');
  await p.click('dialog button:has-text("Done")');
  await p.waitForTimeout(2000);
  ok(!(await p.locator('dialog.pg-pop[open]').count()) && /Popup Mentor/.test(await p.locator('.ops-o2o-rota').first().innerText()), 'after Done the new mentor is in the windows list');

  await p.setViewportSize({ width: 390, height: 844 });
  await p.click('.ops-o2o-rota-head button:has-text("Add mentor")');
  ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the pop-up fits a phone');
  await p.screenshot({ path: path.join(OUT, 'add-mentor.png') });

  // The guest mentor (the mock's Mary row) gets no button
  const g = await b.newContext(); await g.addCookies([{ name: 'ep_ops', value: cookie('mary' + '@example.com'), url: BASE }]);
  const gp = await g.newPage(); await gp.goto(`${BASE}/ops/mentorship?view=one-to-ones`);
  ok(!/Add mentor/.test(await gp.textContent('body')), 'a guest mentor has no Add mentor button');
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
