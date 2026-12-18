// Content → Social: "Add in bulk" (pictures, videos and quotes at once, kept together as a set in order). After run.sh.
// Pictures go to the mock Drive, then land in the Image Library together, right under its last row; the picker shows the set
// in order, the next one not used yet first. Quotes are parsed from pasted text and land in the Quote Library as Q-B ids.
const { chromium } = require('./pw.cjs');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const ok = (c, m, x = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : x); if (!c) process.exitCode = 1; };
const U = 'http://localhost:3100', SET = 'Meditation Resolution 2027';
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route(/lh3\.googleusercontent\.com|picsum\.photos/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#8a6d4a"/></svg>' }));
    const get = async q => (await c.request.get(`${U}/api/ops/social?${q}`)).json();
    const set = `${SET} ${vw}`;

    // Three real pictures, drawn in the page (the upload checks their size)
    await p.goto(`${U}/ops/publish?view=library`, { waitUntil: 'networkidle' });
    const pics = await p.evaluate(() => ['#a5432a', '#2f4a3a', '#b98a3e'].map((col, i) => { const cv = document.createElement('canvas'); cv.width = 800; cv.height = 1000; const g = cv.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 800, 1000); return cv.toDataURL('image/jpeg', .8).split(',')[1]; }));
    const files = pics.map((b64, i) => ({ name: `medres-${vw}-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') }));
    const before = await get('view=art');

    // Library → Add pictures, videos or quotes
    await p.getByRole('button', { name: 'Add pictures, videos or quotes' }).click();
    const dlg = p.getByRole('dialog', { name: 'Add in bulk' });
    ok(await dlg.isVisible(), `${vw}: the popup opens`);
    await dlg.locator('.ba-drop input[type=file]').setInputFiles(files);
    ok(await dlg.locator('.ba-list li').count() === 3, `${vw}: three files listed`);
    await dlg.getByRole('button', { name: `Move medres-${vw}-3.jpg up` }).click(); // order: 1, 3, 2
    const order = await dlg.locator('.ba-list .nm b').allInnerTexts();
    ok(order.join() === [1, 3, 2].map(i => `medres-${vw}-${i}.jpg`).join(), `${vw}: the arrows change the order`, order.join());
    await dlg.getByLabel(/Set name/).fill(set);
    await dlg.getByLabel(/Program/).fill('Meditation Resolution');
    await dlg.getByLabel(/Style/).selectOption({ label: 'Photography – Nature & Place' });
    await dlg.getByLabel(/Deity/).fill('Śiva');
    if (vw === 'phone') ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, 'phone: no sideways scroll in the popup');
    await p.screenshot({ path: `${__dirname}/out/bulk-files-${vw}.png` });
    await dlg.getByRole('button', { name: 'Add 3 to the library' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 30000 }).catch(() => {});
    ok(!(await dlg.isVisible().catch(() => false)), `${vw}: the popup closes when all three are in`);
    await p.waitForTimeout(1200);
    ok(await p.locator('.lib .ops-se-styles.sets .chip.on', { hasText: set }).count() === 1, `${vw}: the library opens on the new set`);

    // In the sheet: in order, right under the last row, with the shared details
    const s = await get(`view=art&pick=1&set=${encodeURIComponent(set)}`);
    const names = s.rows.map(r => r.values.file_name);
    ok(names.join() === [1, 3, 2].map(i => `medres-${vw}-${i}.jpg`).join(), `${vw}: the set comes back in its order`, names.join());
    ok(s.rows.every((r, i) => r.values.set_order === String(i + 1) && r.values.style === 'Photography – Nature & Place' && r.values.style_family === 'Photography' && r.values.deity === 'Śiva' && r.values.program === 'Meditation Resolution' && r.values.has_text === 'FALSE' && r.values.reuse_ok === 'TRUE'),
      `${vw}: each has its place in the set, the style, deity and program`, JSON.stringify(s.rows[0]?.values));
    const added = s.rows.map(r => r.row).sort((a, b) => a - b);
    ok(added[2] - added[0] === 2 && added[0] > Math.max(...before.rows.map(r => r.row)), `${vw}: they land together, after the pictures already there`, String(added));
    ok(s.facets?.sets?.some(x => x.name === set && x.n === 3), `${vw}: the picker lists the set with its count`);
    ok((await get(`view=art&q=${encodeURIComponent(set.split(' ')[0].toLowerCase())}`)).total >= 3, `${vw}: search finds the set by name`);

    // The picker in the post builder: Sets row, the set in order, "+ Add new" opens the same popup
    await p.goto(`${U}/ops/social/compose`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
    await p.locator('.ops-se-comp button:has-text("from the library")').click(); await p.waitForTimeout(1500);
    const pk = p.locator('.ops-se-picker');
    await pk.locator('.ops-se-styles.sets .chip', { hasText: set }).click(); await p.waitForTimeout(1500);
    const tiles = await pk.locator('ul.grid li:not(.morecell) button').evaluateAll(bs => bs.map(x => x.getAttribute('title')));
    ok(tiles.length === 3 && tiles[0].startsWith(`medres-${vw}-1`) && tiles[1].startsWith(`medres-${vw}-3`), `${vw}: the picker shows the set in order`, tiles.join(' | '));
    ok(await pk.locator('.ops-se-styles.sets .hint').count() === 1, `${vw}: and says the next one not used yet comes first`);
    const addBtn = pk.getByRole('button', { name: '+ Add new' });
    const box = await addBtn.boundingBox();
    ok(box && box.height < 60 && box.width < 200, `${vw}: "+ Add new" is an ordinary button, not a picture tile`, JSON.stringify(box));
    await addBtn.click();
    ok(await p.getByRole('dialog', { name: 'Add in bulk' }).isVisible(), `${vw}: "+ Add new" opens the popup`);
    await p.screenshot({ path: `${__dirname}/out/bulk-picker-${vw}.png` });

    // Quotes: pasted, parsed, saved in order, a second save skips what's there already
    const pop = p.getByRole('dialog', { name: 'Add in bulk' });
    await pop.getByRole('tab', { name: 'Quotes' }).click();
    await pop.getByLabel('Paste the quotes').fill(`“Attention is the beginning of devotion.” (${vw})\n— Mary Oliver, Upstream\n\nSaṃyama is the gathering of attention. (${vw})\n\nThe mind settles where it is loved. (${vw})\n-- Jacob Kyle`);
    ok(await pop.locator('.ba-quotes li').count() === 3, `${vw}: three quotes read from the paste`);
    ok(await pop.getByRole('button', { name: 'Add 3 quotes' }).isDisabled(), `${vw}: waits while one has no author`);
    await pop.getByLabel(/^Author/).fill('Embodied Philosophy');
    await pop.getByLabel(/Set name/).fill(set);
    const by = await pop.locator('.ba-quotes small').allInnerTexts();
    ok(by[0] === 'Mary Oliver, Upstream' && by[1] === 'Embodied Philosophy' && by[2] === 'Jacob Kyle', `${vw}: each keeps its own author, the others take the default`, by.join(' | '));
    await pop.getByRole('button', { name: 'Add 3 quotes' }).click(); await p.waitForTimeout(1500);
    ok(/Added 3 quotes/.test(await pop.locator('.ba-body > .hint[role=status]').innerText()), `${vw}: says they were added`);
    const qs = await get(`view=quotes&q=${encodeURIComponent(`(${vw})`)}`);
    const qv = qs.rows.map(r => r.values);
    ok(qv.length === 3 && qv.every(v => /^Q-B\d{3}$/.test(v.quote_id) && v.set_name === set && v.verified === 'FALSE'), `${vw}: Q-B ids, the set, not marked verified`, JSON.stringify(qv.map(v => [v.quote_id, v.set_name, v.verified])));
    ok(qv.find(v => v.author === 'Embodied Philosophy')?.work === set && qv.find(v => v.author === 'Mary Oliver')?.work === 'Upstream', `${vw}: a quote with no work is filed under the set's name`);
    ok(qv.find(v => v.author === 'Mary Oliver')?.quote === `Attention is the beginning of devotion.” (${vw})`.replace('”', '') || qv.some(v => v.quote.startsWith('Attention is the beginning of devotion.')), `${vw}: the curly quotes around a quote are taken off`);
    await pop.getByLabel('Paste the quotes').fill(`Saṃyama is the gathering of attention. (${vw})`);
    await pop.getByRole('button', { name: 'Add 1 quote' }).click(); await p.waitForTimeout(1200);
    ok(/Added 0 quotes.*1 was already in the library/.test(await pop.locator('.ba-body > .hint[role=status]').innerText()), `${vw}: a quote already there isn't added twice`);
    await c.close();
  }
  ok(!errs.length, 'page errors: ' + (errs.join(' | ') || 'none')); await b.close();
})();
