// Staff › a person › Change email in a browser: the Change button beside the email (directors and the GM only), Check shows what
// moves, Change email moves it and opens the record at the new address; phone width. Needs a fresh run.sh (it changes Ryan's address).
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const U = 'http://localhost:3100'; let bad = 0; const ck = (n, c) => { if (!c) { bad++; console.log('FAIL', n); } else console.log('ok  ', n); };
const cookie = who => execFileSync('node', [path.join(__dirname, 'cookie.mjs'), who]).toString().trim();
const OUT = path.join(__dirname, 'out');
(async () => {
  const b = await chromium.launch();
  const as = async (who, vp = { width: 1360, height: 900 }) => { const c = await b.newContext({ viewport: vp }); await c.addCookies([{ name: 'ep_ops', value: cookie(who), url: U }]); const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); return p; };
  const floss = await as('floss@example.com');
  await floss.goto(U + '/ops/staff/floss%40example.com'); await floss.waitForSelector('.ops-name');
  ck('Floss (project manager) gets no Change button on her own record', await floss.getByRole('button', { name: 'Change', exact: true }).count() === 0);

  for (const [label, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1360, height: 900 }]]) {
    const p = await as('jacob@embodiedphilosophy.com', vp);
    await p.goto(U + '/ops/staff/ryan%40example.com'); await p.waitForSelector('.ops-name');
    await p.getByRole('button', { name: 'Change', exact: true }).first().click();
    await p.fill('#ce-to', 'ryan'); await p.getByRole('button', { name: 'Check' }).click();
    if (label === 'phone') {
      await p.waitForTimeout(400);
      ck('phone: a bad address is stopped by the field', await p.locator('.hint.err').count() === 0 && await p.locator('#ce-to:invalid').count() === 1);
      await p.fill('#ce-to', 'ryan.phone@example.com'); await p.getByRole('button', { name: 'Check' }).click();
      await p.waitForSelector('text=Team tab (sign-in and roles)');
      ck('phone: what moves is listed, with the Gusto/Kit note', /Sessions in Programs/.test(await p.locator('main.ops').innerText()) && /Gusto and Kit keep the old address/.test(await p.locator('main.ops').innerText()));
      ck('phone: no sideways scroll', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await p.screenshot({ path: path.join(OUT, 'person-email-phone.png'), fullPage: false });
      await p.getByRole('button', { name: 'Cancel' }).click();
      ck('phone: Cancel puts the email back', await p.getByRole('button', { name: 'Change', exact: true }).count() >= 1);
    } else {
      await p.fill('#ce-to', 'ryan.l@example.com'); await p.getByRole('button', { name: 'Check' }).click();
      await p.waitForSelector('text=Team tab (sign-in and roles)');
      await p.screenshot({ path: path.join(OUT, 'person-email-desktop.png') });
      await p.getByRole('button', { name: 'Change email' }).click();
      await p.waitForURL(/ryan\.l%40example\.com/, { timeout: 20000 }); await p.waitForSelector('.ops-name');
      ck('desktop: Change email opens the record at the new address', (await p.locator('main.ops').innerText()).includes('ryan.l@example.com'));
    }
    ck(`${label}: no page errors`, p.errs.length === 0);
  }
  await b.close();
  console.log(bad ? `${bad} failed` : 'all ok'); process.exit(bad ? 1 : 0);
})();
