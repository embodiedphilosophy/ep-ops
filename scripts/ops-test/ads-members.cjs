// Ads › Settings › Members as someone with only the Ads role: on with no audience is refused in plain words, a save sticks after a reload, phone width.
// Fresh run.sh (MOCK_META=ready), cookie-rebecka.txt minted with env.sh sourced. Run: node scripts/ops-test/ads-members.cjs
const { chromium } = require('./pw.cjs');
const assert = require('assert/strict');
const fs = require('fs');
const rebecka = fs.readFileSync(__dirname + '/out/cookie-rebecka.txt', 'utf8').trim();
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: rebecka, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/ops/ads?view=settings&part=members', { waitUntil: 'networkidle' });
    await p.waitForSelector('#m-audience');
    assert.match(await p.locator('.ads-panel').innerText(), /Keep members out of new ad sets/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), vw + ': no sideways scroll');
    if (vw === 'desktop') {
      await p.check('input[type=checkbox]'); await p.locator('button:text-is("Save")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.hint.err').innerText(), /Choose the members audience first/);
      await p.fill('#m-audience', 'MEMBERS1'); await p.locator('button:text-is("Save")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.ads-panel').innerText(), /Saved\./);
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('#m-audience');
      assert.equal(await p.inputValue('#m-audience'), 'MEMBERS1'); assert.ok(await p.isChecked('input[type=checkbox]'));
    }
    await c.close();
  }
  await b.close(); assert.deepEqual(errs, []); console.log('ok');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
