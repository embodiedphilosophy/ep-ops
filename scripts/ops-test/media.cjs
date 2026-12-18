// Media (Dec 18 2026): the Media button left of Create Post on the Schedule View opens the Library as a popup; Close, Escape and Back
// close it; ?view=media opens the page with it open; Add in bulk opens over it. Desktop and phone. Fresh run.sh.
const { chromium } = require('playwright');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const B = 'http://localhost:3100', ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 } });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage();
    await p.goto(B + '/ops/publish');
    await p.getByRole('button', { name: 'Schedule View' }).click();
    const media = p.locator('.sw-bar a.sw-media'), create = p.locator('.sw-bar a.sw-create.primary');
    await media.waitFor();
    const [m, cr] = [await media.boundingBox(), await create.boundingBox()];
    ok(m && cr && (m.y + 4 < cr.y || m.x + m.width <= cr.x + 1), `${w}: Media sits left of Create Post`);
    await media.click();
    const pop = p.getByRole('dialog', { name: 'Media' });
    await pop.waitFor();
    ok(p.url().endsWith('/ops/publish?view=media'), `${w}: the popup has its own address`);
    await pop.locator('h1', { hasText: 'Library' }).waitFor();
    await pop.locator('.ops-se-styles .row').first().waitFor({ timeout: 20000 }).catch(() => {});
    await p.screenshot({ path: `/tmp/media-${w}.png` });
    await pop.getByRole('button', { name: 'Add pictures, videos or quotes' }).click();
    await p.locator('.ba').waitFor();
    await p.screenshot({ path: `/tmp/media-bulk-${w}.png` });
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok(await pop.isVisible(), `${w}: Escape in Add in bulk leaves the library open`);
    if (await p.locator('.ba').isVisible()) await p.locator('.ba').getByRole('button', { name: /close|cancel/i }).first().click();
    await pop.getByRole('button', { name: 'Close the library' }).click();
    ok(!(await pop.isVisible()) && p.url().endsWith('/ops/publish'), `${w}: Close closes it`);
    await media.click(); await pop.waitFor(); await p.goBack(); await p.waitForTimeout(300);
    ok(!(await pop.isVisible()), `${w}: Back closes it`);
    await p.goto(B + '/ops/publish?view=media');
    ok(await p.getByRole('dialog', { name: 'Media' }).waitFor({ timeout: 15000 }).then(() => true, () => false), `${w}: ?view=media opens with it open`);
    await p.waitForTimeout(800); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok(!(await p.getByRole('dialog', { name: 'Media' }).isVisible()), `${w}: Escape closes it`);
    await c.close();
  }
  await b.close();
})();
