// Ops → Ads › Calendar: the timeline and the schedule editor, as a director and as someone with only the Ads role.
// The "Ads Schedule" tab isn't in the mock sheet at first, so this covers "Create it" (fills the 21 campaigns).
// Writes go to the mock; check out/mock.log. Run: node scripts/ops-test/ads-calendar.cjs   (needs run.sh, and out/cookie.txt)
const { chromium } = require('./pw.cjs');
const assert = require('assert/strict');
const fs = require('fs');
const cookie = fs.readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const rebecka = fs.existsSync(__dirname + '/out/cookie-rebecka.txt') ? fs.readFileSync(__dirname + '/out/cookie-rebecka.txt', 'utf8').trim() : '';
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/ops/campaigns?view=calendar', { waitUntil: 'networkidle' });
    if (await p.locator('button:text-is("Create it")').count()) { await p.locator('button:text-is("Create it")').click();
      // the sheet read is cached for up to a minute after a tab is made: reload until the rows show
      for (let i = 0; i < 14 && !(await p.locator('.ops-site-row').count()); i++) { await p.waitForTimeout(10000); await p.reload({ waitUntil: 'networkidle' }); } }
    assert.ok(await p.locator('.ops-site-row').count() >= 21, vw + ': 21 campaigns (the mock keeps rows from earlier runs)');
    assert.match(await p.locator('.ops-site-row').first().innerText(), /Practice Report quiz/);
    if (vw === 'desktop') {
      assert.ok(await p.locator('.ops-ads-tl .bar').count() >= 21, 'bars on the timeline');
      assert.ok(await p.locator('.ops-ads-tl .lane').count() >= 4, 'lanes');
      // edit: a bad end date is refused in plain words, then a good one saves
      await p.locator('.ops-site-row', { hasText: 'PWYC 3' }).click();
      const ends = await p.inputValue('#s-ends');
      await p.fill('#s-ends', '2027-01-05');
      await p.locator('button:has-text("Save 1 change")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.ops-edit').innerText(), /end can’t be before the start/);
      await p.fill('#s-ends', ends);
      await p.selectOption('#s-status', 'built');
      await p.fill('#s-note', 'Built by Rebecka ' + Date.now());
      await p.locator('button:has-text("Save")').filter({ hasText: /change/ }).click(); await p.waitForTimeout(1200);
      assert.match(await p.locator('.ops-site-row', { hasText: 'PWYC 3' }).innerText(), new RegExp(ends + ' · feeds .* · built'));
      // add a campaign
      const before = await p.locator('.ops-site-row').count();
      await p.locator('button:text-is("Add a row")').click();
      await p.fill('#s-campaign', 'Test campaign'); await p.selectOption('#s-kind', 'other'); await p.fill('#s-starts', '2027-05-10');
      await p.locator('button:text-is("Add")').click(); await p.waitForTimeout(1200);
      assert.equal(await p.locator('.ops-site-row').count(), before + 1);
      await p.screenshot({ path: `${__dirname}/out/ads-calendar-desktop.png`, fullPage: true });
    } else {
      assert.ok(await p.locator('.ops-ads-list li').first().isVisible(), 'phone shows the list');
      await p.screenshot({ path: `${__dirname}/out/ads-calendar-phone.png` });
    }
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, vw + ': sideways scroll');
    await c.close();
  }
  if (rebecka) { // the Ads role (marketing, not a director) can open and edit
    const c = await b.newContext(); await c.addCookies([{ name: 'ep_ops', value: rebecka, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); await p.goto('http://localhost:3100/ops/campaigns?view=calendar', { waitUntil: 'networkidle' });
    await p.waitForSelector('.ops-site-row', { timeout: 30000 });
    assert.ok(await p.locator('button:text-is("Add a row")').count(), 'Ads role can add');
    await c.close();
  }
  { // someone without the role is sent away, and the API refuses
    const irene = fs.existsSync(__dirname + '/out/cookie-irene.txt') ? fs.readFileSync(__dirname + '/out/cookie-irene.txt', 'utf8').trim() : '';
    if (irene) { const c = await b.newContext(); await c.addCookies([{ name: 'ep_ops', value: irene, domain: 'localhost', path: '/' }]);
      const p = await c.newPage(); await p.goto('http://localhost:3100/ops/campaigns?view=calendar', { waitUntil: 'networkidle' });
      assert.ok(!p.url().includes('/ops/campaigns?view=calendar'), 'no role: sent back to Today');
      const r = await c.request.get('http://localhost:3100/api/ops/site?tab=ads'); assert.equal(r.status(), 401); await c.close(); }
  }
  await b.close();
  assert.deepEqual(errs, [], 'page errors');
  console.log('ads calendar: ok');
})().catch(e => { console.error(e); process.exit(1); });
