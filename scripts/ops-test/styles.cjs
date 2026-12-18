// Content → Social: browsing the Image Library by style, and Remix (Dec 2026). After run.sh.
// The mock gives the pictures three style families (every 10th not sorted yet); every 5th has words on it.
const { chromium } = require('./pw.cjs');
const cookie = require('fs').readFileSync(__dirname + '/out/cookie.txt', 'utf8').trim();
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const U = 'http://localhost:3100';
(async () => {
  const b = await chromium.launch(); const errs = [];
  const c0 = await b.newContext(); await c0.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
  const get = async q => (await c0.request.get(`${U}/api/ops/social?${q}`)).json();

  // The API
  const all = await get('view=art&pick=1');
  const fams = all.facets?.styles || [];
  ok(fams.length === 4 && fams[fams.length - 1].name === 'Not sorted yet', 'picker: style families come with counts, "Not sorted yet" last: ' + fams.map(f => `${f.name} ${f.n}`).join(', '));
  ok(fams.reduce((n, f) => n + f.n, 0) === all.total, 'picker: the family counts add up to everything it can offer');
  const tia = await get('view=art&pick=1&family=' + encodeURIComponent('Traditional Indian Art'));
  ok(tia.total === fams.find(f => f.name === 'Traditional Indian Art').n && tia.rows.every(r => r.values.style_family === 'Traditional Indian Art'), `picker: a family shows only its pictures (${tia.total})`);
  const kal = await get('view=art&pick=1&family=' + encodeURIComponent('Traditional Indian Art') + '&style=' + encodeURIComponent('Indian Painting – Kalighat & Folk'));
  ok(kal.total > 0 && kal.total < tia.total && kal.rows.every(r => r.values.style === 'Indian Painting – Kalighat & Folk'), `picker: a style within it narrows further (${kal.total})`);
  const uns = await get('view=art&pick=1&family=' + encodeURIComponent('Not sorted yet'));
  ok(uns.total > 0 && uns.rows.every(r => !r.values.style_family), `picker: "Not sorted yet" finds the ones with no style (${uns.total})`);
  ok(!tia.rows.some(r => String(r.values.has_text).toUpperCase() === 'TRUE'), 'picker: still no pictures with words');
  const s1 = await get('view=art&pick=1&seed=abc'), s1b = await get('view=art&pick=1&seed=abc&offset=60'), s2 = await get('view=art&pick=1&seed=xyz');
  const ids = d => d.rows.map(r => r.values.image_id);
  ok(s1.total === all.total, 'remix: the same pictures, just reordered');
  ok(ids(s1).join() !== ids(all).join() && ids(s1).join() !== ids(s2).join(), 'remix: a different seed brings different pictures to the top');
  ok(ids(s1).join() === ids(await get('view=art&pick=1&seed=abc')).join(), 'remix: the same seed gives the same order');
  ok(!ids(s1b).some(i => ids(s1).includes(i)), 'remix: "show more" carries on without repeats');
  const lib = await get('view=art&f=reuse,nowords&family=Photography&seed=q1');
  ok(lib.facets?.styles?.length >= 3 && lib.rows.every(r => r.values.style_family === 'Photography'), `library: style filter and remix together (${lib.total})`);
  const search = await get('view=art&pick=1&q=' + encodeURIComponent('calendar art'));
  ok(search.total > 0 && search.rows.every(r => r.values.style === 'Calendar Art & Prints'), 'search finds pictures by their style');
  // Deities are found with or without diacritics (the mock's deities are Kālī, Gaṇeśa, Durgā, Śiva in turn)
  for (const [q, want] of [['Shiva', 'Śiva'], ['siva', 'Śiva'], ['Śiva', 'Śiva'], ['Ganesh', 'Gaṇeśa'], ['durga', 'Durgā'], ['Durgaa', 'Durgā']]) {
    const d = await get('view=art&pick=1&q=' + encodeURIComponent(q));
    ok(d.total > 0 && d.rows.every(r => r.values.deity === want), `search "${q}" finds ${want} (${d.total})`);
  }
  await c0.close();

  for (const [vw, w, h] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const c = await b.newContext({ viewport: { width: w, height: h } });
    await c.addCookies([{ name: 'ep_ops', value: cookie, domain: 'localhost', path: '/' }]);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.route(/lh3\.googleusercontent\.com|picsum\.photos/, r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#8a6d4a"/></svg>' }));
    p.on('request', r => { if (r.method() === 'POST' && /\/api\/ops\/social(\?|$)/.test(r.url())) errs.push('unexpected POST ' + r.url()); });

    // The Library page
    await p.goto(`${U}/ops/publish?view=library`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    const tabs = await p.locator('.ops-soc-tabs a').allInnerTexts();
    ok(!tabs.some(t => /Promo/.test(t)), `${vw} library: no Promo tab (${tabs.map(t => t.replace(/\s+\d+$/, '')).join(' | ')})`);
    const chips = p.locator('.lib .ops-se-styles:not(.sets) .row').first().locator('.chip');
    ok(await chips.count() === 6, `${vw} library: All styles + 4 families + Remix`);
    const before = await p.locator('.lib-grid li:not(.more) b').first().innerText();
    await p.locator('.lib .ops-se-styles .chip', { hasText: 'Traditional Indian Art' }).click(); await p.waitForTimeout(1200);
    ok(await p.locator('.lib .ops-se-styles .row.sub .chip').count() === 3, `${vw} library: the family opens its styles`);
    const smalls = await p.locator('.lib-grid li:not(.more) small').allInnerTexts();
    ok(smalls.length > 0 && smalls.every(t => /Kalighat|Calendar Art/.test(t)), `${vw} library: tiles show their style`);
    await p.locator('.lib .ops-se-styles .chip', { hasText: 'All styles' }).click(); await p.waitForTimeout(1000);
    await p.locator('.lib .ops-se-styles .chip.remix').click(); await p.waitForTimeout(1200);
    ok(await p.locator('.lib .ops-se-styles .chip.remix').innerText() === '⟳ Remix again' && (await p.locator('.lib-grid li:not(.more) b').first().innerText()) !== before, `${vw} library: Remix brings other pictures to the top`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${vw} library: no sideways scroll`);
    await p.screenshot({ path: `${__dirname}/out/styles-library-${vw}.png` });

    // The post editor's picker
    await p.goto(`${U}/ops/social/compose`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
    await p.locator('.ops-se-comp button:has-text("from the library")').click(); await p.waitForTimeout(1500);
    const pk = p.locator('.ops-se-picker');
    ok(await pk.locator('.ops-se-styles:not(.sets) .row').first().locator('.chip').count() === 6, `${vw} picker: style chips and Remix`);
    await pk.locator('.ops-se-styles .chip', { hasText: 'Photography' }).click(); await p.waitForTimeout(1500);
    const n = await pk.locator('ul.grid li:not(.morecell)').count();
    ok(n > 0 && n < 60, `${vw} picker: Photography shows ${n} pictures`);
    const first = await pk.locator('ul.grid li:not(.morecell) button').first().getAttribute('title');
    await pk.locator('.ops-se-styles .chip.remix').click(); await p.waitForTimeout(1500);
    ok((await pk.locator('ul.grid li:not(.morecell)').count()) === n && (await pk.locator('ul.grid li:not(.morecell) button').first().getAttribute('title')) !== first, `${vw} picker: Remix keeps the style and reshuffles`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${vw} picker: no sideways scroll`);
    await p.screenshot({ path: `${__dirname}/out/styles-picker-${vw}.png` });
    await c.close();
  }
  ok(!errs.length, 'page errors / writes: ' + (errs.join(' | ') || 'none')); await b.close();
})();
