// Ads › Settings › Meditation Pass and the Monday-ad card on Ads › Calendar, as someone with only the Ads role; desktop and phone width.
// Fresh run.sh (MOCK_META=ready), cookie-rebecka.txt minted with env.sh sourced. Run: node scripts/ops-test/ads-pass.cjs
const { chromium } = require('./pw.cjs');
const assert = require('assert/strict');
const fs = require('fs');
const { execFileSync } = require('child_process');
const root = __dirname + '/../..';
const rebecka = fs.readFileSync(__dirname + '/out/cookie-rebecka.txt', 'utf8').trim();
execFileSync('node', ['--import', root + '/scripts/ce-test/register.mjs', '--input-type=module', '-e', `
process.env.META_ADS_TOKEN ||= 'mock';
const R = await import('${root}/lib/ops/adspassrun.js');
const out = await R.runMondayAd({ events: [{ date: '2027-01-11', track: 'MM', teachers: 'Aaron Rivers', public_title: 'Breath', time: '12pm ET' }], today: '2027-01-06' });
console.log('seeded', out.length);
`], { stdio: 'inherit', env: process.env });
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: rebecka, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/ops/ads?view=settings&part=pass', { waitUntil: 'networkidle' });
    await p.waitForSelector('#p-target');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), vw + ': settings, no sideways scroll');
    if (vw === 'desktop') {
      await p.fill('#p-target', '20'); await p.fill('#p-max', '10'); await p.locator('button:text-is("Save")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.hint.err').innerText(), /can’t be under the target/);
      await p.fill('#p-target', '12'); await p.fill('#p-max', '20'); await p.fill('#p-template', 'AD_T'); await p.fill('#p-adset', 'AS_1');
      await p.locator('button:text-is("Save")').click(); await p.waitForTimeout(800);
      assert.match(await p.locator('.ads-panel').innerText(), /Saved\./);
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('#p-target');
      assert.equal(await p.inputValue('#p-max'), '20'); assert.equal(await p.inputValue('#p-adset'), 'AS_1');
    }
    await p.goto('http://localhost:3100/ops/ads?view=calendar', { waitUntil: 'networkidle' });
    if (vw === 'desktop') {
      for (let i = 0; i < 14 && !(await p.locator('.ads-proposal').count()); i++) { await p.waitForTimeout(10000); await p.reload({ waitUntil: 'networkidle' }); }
      const t = await p.locator('.ads-proposals').innerText();
      assert.match(t, /This Monday with Aaron Rivers/); assert.match(t, /Make the draft ad/); assert.match(t, /\$9\.99/);
    }
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), vw + ': calendar, no sideways scroll');
    if (vw === 'desktop') { await p.locator('button:text-is("Skip this week")').click(); await p.waitForTimeout(1500); assert.match(await p.locator('.ads-proposals').innerText(), /Dismissed/); }
    await c.close();
  }
  await b.close(); assert.deepEqual(errs, []); console.log('ok');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
