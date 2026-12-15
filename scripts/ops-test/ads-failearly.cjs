// Ops → Ads › Calendar: "Waiting for your yes" (the day-8 fail-early proposal) as someone with only the Ads role, desktop and phone, and the API for someone with no role.
// Needs a fresh run.sh (MOCK_META=ready), then cookies minted with env.sh sourced:  node scripts/ops-test/cookie.mjs rebecka@example.com > out/cookie-rebecka.txt (see ads-calendar.cjs)
// Run: node scripts/ops-test/ads-failearly.cjs
const { chromium } = require('./pw.cjs');
const assert = require('assert/strict');
const fs = require('fs');
const { execFileSync } = require('child_process');
const root = __dirname + '/../..';
const rebecka = fs.readFileSync(__dirname + '/out/cookie-rebecka.txt', 'utf8').trim(), irene = fs.existsSync(__dirname + '/out/cookie-irene.txt') ? fs.readFileSync(__dirname + '/out/cookie-irene.txt', 'utf8').trim() : '';
// A pay-what-you-can campaign on its 8th morning that failed: put it on the schedule (mock sheet) and let the morning check record the proposal
execFileSync('node', ['--import', root + '/scripts/ce-test/register.mjs', '--input-type=module', '-e', `
process.env.META_ADS_TOKEN ||= 'mock';
const S = await import('${root}/lib/ops/store.js'), C = await import('${root}/lib/ops/adscalendar.js'), P = await import('${root}/lib/ops/adsproposals.js');
const seed = (await import('${root}/data/ads-schedule.json')).default;
let t = await S.readPlain('Ads Schedule').catch(() => null);
if (!t) { await S.createTab('Ads Schedule', C.AD_COLUMNS, seed, { who: 'test' }); t = await S.readPlain('Ads Schedule'); }
const r = t.rows.find(x => x.values.campaign.startsWith('PWYC 1'));
await S.updatePlain('Ads Schedule', r.row, { status: 'running', meta_campaign_id: 'C_PW1' }, { who: 'test' });
const rows = (await S.readPlain('Ads Schedule')).rows;
const out = await P.runDayEight({ rows, today: '2026-12-20', lookAt: async () => ({ adsets: [{ status: 'ACTIVE' }], insights: { spend: 120, value: 90 } }) });
console.log('seeded', out.length);
`], { stdio: 'inherit', env: process.env });
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: rebecka, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:3100/ops/ads?view=calendar', { waitUntil: 'networkidle' });
    for (let i = 0; i < 14 && !(await p.locator('.ads-proposal').count()); i++) { await p.waitForTimeout(10000); await p.reload({ waitUntil: 'networkidle' }); }
    if (vw === 'desktop') {
      assert.equal(await p.locator('.ads-proposal').count(), 1, 'one proposal waiting');
      const t = await p.locator('.ads-proposals').innerText();
      assert.match(t, /PWYC 1/); assert.match(t, /0\.75×/); assert.match(t, /Pause it and move the rest up/);
    }
    const sw = await p.evaluate(() => document.documentElement.scrollWidth), cw = await p.evaluate(() => document.documentElement.clientWidth);
    assert.ok(sw <= cw + 1, vw + ': no sideways scroll (' + sw + ' > ' + cw + ')');
    if (vw === 'desktop') {
      await p.locator('button:text-is("Let it run")').click(); await p.waitForTimeout(1500);
      assert.match(await p.locator('.ads-proposals').innerText(), /Dismissed/);
      await p.reload({ waitUntil: 'networkidle' });
      assert.equal(await p.locator('.ads-proposal').count(), 0, 'gone after a reload');
    }
    await c.close();
  }
  if (irene) {
    const c = await b.newContext(); await c.addCookies([{ name: 'ep_ops', value: irene, domain: 'localhost', path: '/' }]);
    const r = await c.request.get('http://localhost:3100/api/ops/ads-proposals'); assert.equal(r.status(), 403, 'no Ads role: refused');
    const r2 = await c.request.post('http://localhost:3100/api/ops/ads-proposals', { data: { id: 2, decision: 'approve' } }); assert.equal(r2.status(), 403);
  }
  await b.close();
  assert.deepEqual(errs, [], 'page errors');
  console.log('ok');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
