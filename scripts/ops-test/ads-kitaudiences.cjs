// Ads › Settings › Kit audiences: the Ads role can read, switch the daily sync on and off and run the dry run, but can't approve the first real sync; a director can. Desktop and phone width.
// Fresh run.sh (MOCK_META=ready), cookies minted with env.sh sourced (cookie.txt = jacob, cookie-rebecka.txt). Run: node scripts/ops-test/ads-kitaudiences.cjs
const { chromium } = require('./pw.cjs');
const assert = require('assert/strict');
const fs = require('fs');
const read = f => fs.readFileSync(__dirname + '/out/' + f, 'utf8').trim();
const URL = 'http://localhost:3100/ops/ads?view=settings&part=kit';
(async () => {
  const b = await chromium.launch(); const errs = [];
  const open = async (cookie, w, h) => { const c = await b.newContext({ viewport: { width: w, height: h } }); await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(URL, { waitUntil: 'networkidle' }); await p.waitForSelector('[aria-label="Kit audiences"]'); return [c, p]; };
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const [c, p] = await open(read('cookie-rebecka.txt'), w, h);
    const t = await p.locator('[aria-label="Kit audiences"]').innerText();
    assert.match(t, /Not approved yet/); assert.match(t, /Nothing is sent to Meta/);
    assert.equal(await p.locator('button:text-is("Approve the first real sync")').count(), 0, vw + ': the Ads role can’t approve');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), vw + ': no sideways scroll');
    if (vw === 'desktop') {
      await p.locator('button:text-is("Check now (dry run)")').click(); await p.waitForSelector('text=/Dry run: nothing was sent|Ads Audiences tab/', { timeout: 60000 });
      await p.locator('button:text-is("Switch the daily sync on")').click(); await p.waitForSelector('text=The daily sync is on');
      await p.locator('button:text-is("Switch it off")').click(); await p.waitForSelector('text=The daily sync is off');
      const r = await c.request.post('http://localhost:3100/api/ops/ads-kit-audiences', { data: { action: 'approve' } }); assert.equal(r.status(), 403, 'the API refuses the Ads role');
    }
    await c.close();
  }
  const [c, p] = await open(read('cookie.txt'), 1366, 900);
  p.on('dialog', d => d.accept());
  await p.locator('button:text-is("Approve the first real sync")').click(); await p.waitForSelector('text=Approved.');
  assert.match(await p.locator('[aria-label="Kit audiences"]').innerText(), /approved the first real sync/);
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('text=Approved.');
  await p.locator('button:text-is("Withdraw approval")').click(); await p.waitForSelector('text=Not approved yet');
  await c.close(); await b.close();
  assert.deepEqual(errs, []); console.log('ok');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
