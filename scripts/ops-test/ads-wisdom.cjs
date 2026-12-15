// Ads › Settings › Wisdom drafts as someone with only the Ads role: a bad template is refused in plain words, a good save sticks after a reload, phone width.
// Fresh run.sh (MOCK_META=ready), cookie-rebecka.txt minted with env.sh sourced. Run: node scripts/ops-test/ads-wisdom.cjs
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
    await p.goto('http://localhost:3100/ops/ads?view=settings&part=wisdom', { waitUntil: 'networkidle' });
    await p.waitForSelector('#w-template');
    assert.match(await p.locator('.ads-panel').innerText(), /Draft the Wisdom School campaigns ahead/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), vw + ': no sideways scroll');
    if (vw === 'desktop') {
      await p.fill('#w-template', 'not a number!'); await p.locator('button:text-is("Save")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.hint.err').innerText(), /number from Meta/);
      await p.fill('#w-template', 'T_LECT'); await p.fill('#w-retarget', 'T_RE'); await p.fill('#w-skip', '2027-03-16');
      await p.locator('button:text-is("Save")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.ads-panel').innerText(), /Saved\./);
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('#w-template');
      assert.equal(await p.inputValue('#w-template'), 'T_LECT'); assert.equal(await p.inputValue('#w-skip'), '2027-03-16');
    }
    await c.close();
  }
  await b.close(); assert.deepEqual(errs, []); console.log('ok');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
