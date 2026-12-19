// Ad Campaigns › Ad creative end to end (start with `MOCK_ADS=dry bash run.sh`, then `source env.sh`): a director uploads a picture with a
// campaign and a note, it shows as New and on Check on the ads as a to-do, a campaign draft's picture step offers it and choosing it cuts it
// and marks it used in that campaign, Mark used / Set aside / Back to new / Remove, the Ads role (Rebecka) can use it and nobody else can,
// phone width. Mock only: files are kept inline (ADS_TEST_BLOB=inline), the ads database is PGlite, Meta is the mock and nothing is sent.
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const B = 'http://localhost:3100', here = __dirname;
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim().replace(/^ep_ops=/, '');
const call = async (method, url, c, body) => { const r = await fetch(B + url, { method, headers: { Cookie: `ep_ops=${c}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };

(async () => {
  const b = await chromium.launch(), errs = [];
  // 1. who may use it
  ck('Rebecka (Ads role) can read Ad creative', (await call('GET', '/api/ops/ads-uploads', cookie('rebecka@example.com'))).status === 200);
  ck('Floss can’t', (await call('GET', '/api/ops/ads-uploads', cookie('floss@example.com'))).status === 403);
  ck('Floss can’t add either', (await call('POST', '/api/ops/ads-uploads', cookie('floss@example.com'), { action: 'add' })).status === 403);
  ck('a file from anywhere else is refused', /didn’t arrive/.test((await call('POST', '/api/ops/ads-uploads', DIR, { action: 'add', kind: 'image', url: 'https://example.com/x.jpg' })).j.error || ''));

  // 2. upload in the browser
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([{ name: 'ep_ops', value: DIR, domain: 'localhost', path: '/' }]);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.type() === 'prompt' ? d.accept('Meditation Pass') : d.accept());
  // Ad creative opens inside Ad Campaigns (Dec 19 2026), with the menu still there; it is also a tab of the Library
  await p.goto(`${B}/ops/campaigns`, { waitUntil: 'networkidle' });
  ck('the Ad Campaigns menu links Ad creative inside Ad Campaigns', (await p.locator('.mk-side a', { hasText: 'Ad creative' }).getAttribute('href')) === '/ops/campaigns?view=uploads');
  await p.goto(`${B}/ops/campaigns?view=uploads`, { waitUntil: 'networkidle' });
  ck('it stays on Ad Campaigns with Ad creative lit in its menu', /\/ops\/campaigns\?view=uploads/.test(p.url()) && (await p.locator('.mk-side a[aria-current=page]').innerText()) === 'Ad creative', p.url());
  await p.waitForSelector('.mk-drop');
  ck('nothing uploaded yet says so', /Nothing uploaded yet/.test(await p.locator('.lib-ads').innerText()));
  // Nothing uploads until a category and a course are chosen (Dec 19 2026)
  ck('Upload Ad Images waits for a category and a course', await p.locator('.mk-drop button', { hasText: 'Upload Ad Images' }).isDisabled() && /Choose what they’re for first/.test(await p.locator('.mk-drop').innerText()));
  ck('the course list waits for a category', await p.locator('.mk-drop select').nth(1).isDisabled());
  const cats = await p.locator('.mk-drop select').first().locator('option').allInnerTexts();
  ck('the four categories, and a way to add one', ['Pay What You Can', 'Lead Campaign', 'Membership Drive', 'Flagship Launch', 'Special Event', '+ New category…'].every(c => cats.includes(c)), cats.join('|'));
  await p.locator('.mk-drop select').first().selectOption('Pay What You Can');
  const courses = await p.locator('.mk-drop select').nth(1).locator('option').allInnerTexts();
  ck('its courses to choose from, and a way to add one', courses.includes('Embodied Anatomy') && courses.includes('+ Add a new one…'), courses.join('|'));
  ck('still waiting for the course', await p.locator('.mk-drop button', { hasText: 'Upload Ad Images' }).isDisabled());
  const png0 = fs.readFileSync(path.join(here, 'out/upload-test.png')).toString('base64');
  ck('the API refuses an upload with neither', /Choose a category/.test((await call('POST', '/api/ops/ads-uploads', DIR, { action: 'add', kind: 'image', type: 'image/png', data: png0 })).j.error || ''));
  await p.locator('.mk-drop select').nth(1).selectOption('Embodied Anatomy');
  ck('then files can be chosen', await p.locator('.mk-drop button', { hasText: 'Upload Ad Images' }).isEnabled() && /For Embodied Anatomy/.test(await p.locator('.mk-drop').innerText()));
  await p.locator('.mk-drop textarea').fill('For the cold audiences');
  await p.locator('.mk-drop input[type=file]').setInputFiles(path.join(here, 'out/upload-test.png'));
  await p.waitForSelector('.mk-style', { timeout: 20000 });
  await p.locator('.mk-style .slot').first().click();   // its details open under the row
  const card = await p.locator('.mk-style').first().innerText();
  ck('the picture shows as New, from Jacob, with its size', /New/.test(card) && /Picture · \d+×\d+/.test(card) && /Jacob/.test(card), card.replace(/\n/g, ' | '));
  const G = (await call('GET', '/api/ops/ads-uploads', DIR)).j, got = G.uploads[0];
  // the plan's campaign name when the plan has one for the course, else the course itself
  const EA = G.campaigns.includes('PWYC 2: Embodied Anatomy') ? 'PWYC 2: Embodied Anatomy' : 'Embodied Anatomy';
  ck('its category, course, plan campaign and note came with it', got.category === 'Pay What You Can' && got.course === 'Embodied Anatomy' && got.for_campaign === EA && (await p.locator('.mk-style .one textarea').first().inputValue()) === 'For the cold audiences', JSON.stringify(got).slice(0, 300));
  ck('the menu now shows that course', /Pay What You Can: Embodied Anatomy/.test(await p.locator('.mk-camps').innerText()));
  // a new category, then a course in it
  await p.locator('.mk-drop select').first().selectOption({ label: '+ New category…' });
  await p.locator('.mk-add input').fill('Retreats'); await p.locator('.mk-add button', { hasText: 'Add' }).click();
  await p.waitForFunction(() => document.querySelector('.mk-drop select')?.value === 'Retreats');
  await p.locator('.mk-drop select').nth(1).selectOption({ label: '+ Add a new one…' });
  await p.locator('.mk-add input').fill('Way of the Waves'); await p.locator('.mk-add button', { hasText: 'Add' }).click();
  await p.waitForFunction(() => document.querySelectorAll('.mk-drop select')[1]?.value === 'Way of the Waves');
  ck('a new category and course can be added and are chosen', (await p.locator('.mk-camps').innerText()).includes('Retreats') && await p.locator('.mk-drop button', { hasText: 'Upload Ad Images' }).isEnabled());
  ck('the picture itself is shown', await p.locator('.mk-style .slot img').first().evaluate(i => i.complete && i.naturalWidth > 0));

  // 3. the check page asks for it
  await p.goto(`${B}/ops/campaigns`, { waitUntil: 'networkidle' });
  const todo = await p.locator('.mk-todo').innerText().catch(() => '');
  ck('Check on the ads has the to-do', /New ad creative: 1 picture from Jacob/.test(todo) && todo.includes(`For ${EA}`), todo.slice(0, 200));

  // 4. a campaign draft offers it, and choosing it cuts it and marks it used
  const L = await call('POST', '/api/ops/email/launches', DIR, { action: 'create', confirm: true, name: 'Creative test launch', kind: 'Enrollment', event_id: 'E034', playbook_id: 'PB-enrol',
    dates: { open: '2027-01-06', close: '2027-01-26', term: '2027-01-27' }, landing_url: 'http://localhost:4555/site/lp/kali', audience: { include: [], exclude: [] }, make_drafts: false,
    steps: [{ type: 'email', step: 'Doors open', date: '2027-01-06', time: '09:00' }] });
  const D = await call('POST', '/api/ops/ads', DIR, { action: 'saveSwitch', launch_id: L.j.id, on: true, goal: 'Purchase', structure: 'test', daily_cents: 10000 });
  const cid = D.j.campaign?.id;
  ck('a draft to try it in', !!cid, JSON.stringify(D.j).slice(0, 200));
  const t = (await call('GET', `/api/ops/ads?id=${cid}&art=1`, DIR)).j;
  const up = (t.uploads || [])[0];
  ck('the picture step offers the upload, marked new and with its campaign', up && up.status === 'new' && up.for_campaign === EA, JSON.stringify(t.uploads));
  const ch = await call('POST', '/api/ops/ads', DIR, { action: 'chooseArt', id: cid, creative_id: t.creatives[0].id, image_id: up.id });
  ck('choosing it works', ch.status === 200, JSON.stringify(ch.j));
  const t2 = (await call('GET', `/api/ops/ads?id=${cid}`, DIR)).j, cr = t2.creatives.find(x => x.id === t.creatives[0].id);
  ck('the ad now has the four sizes, from Ad creative', Object.keys(cr.images || {}).length === 4 && /^Ad creative · /.test(cr.source), cr.source);
  let list = (await call('GET', '/api/ops/ads-uploads', DIR)).j;
  ck('and the upload is marked used in that campaign', list.uploads[0].status === 'used' && list.uploads[0].used_in === t2.campaign.name, JSON.stringify(list.uploads[0]).slice(0, 200));
  await call('POST', '/api/ops/ads', DIR, { action: 'deleteDraft', id: cid });

  // 5. the buttons
  await p.goto(`${B}/ops/campaigns?view=uploads`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.mk-orders');
  ck('New is empty now and says why', /Nothing new/.test(await p.locator('.lib-ads').innerText()));
  await p.locator('.mk-orders a', { hasText: 'Used' }).click();
  ck('Used shows it with its campaign', /Used in Creative test launch|Used in /.test(await p.locator('.mk-style').first().innerText()));
  await p.locator('.mk-style button', { hasText: 'Back to new' }).click(); await p.waitForTimeout(800);
  await p.locator('.mk-orders a', { hasText: 'New' }).click();
  await p.locator('.mk-style button', { hasText: 'Mark used' }).click(); await p.waitForTimeout(800);   // the prompt answers "Meditation Pass"
  list = (await call('GET', '/api/ops/ads-uploads', DIR)).j;
  ck('Mark used asks where and keeps it', list.uploads[0].status === 'used' && list.uploads[0].used_in === 'Meditation Pass');
  await call('POST', '/api/ops/ads-uploads', DIR, { action: 'edit', id: list.uploads[0].id, status: 'new' });
  ck('Rebecka can’t remove Jacob’s upload', /Only the person/.test((await call('POST', '/api/ops/ads-uploads', cookie('rebecka@example.com'), { action: 'remove', id: list.uploads[0].id })).j.error || ''));

  // 5b. by campaign, one row per design (Dec 19 2026): three placements of one design sit on one row, with a gap for the missing one
  const png = fs.readFileSync(path.join(here, 'out/upload-test.png')).toString('base64');
  for (const [n, w, h] of [['T1_Ad01_Test-design_Story-9x16', 1080, 1920], ['T1_Ad01_Test-design_Feed-4x5', 1080, 1350], ['T1_Ad01_Test-design_Link-1.91x1', 1200, 628]]) {
    const r = await call('POST', '/api/ops/ads-uploads', DIR, { action: 'add', name: n, kind: 'image', type: 'image/png', data: png, width: w, height: h, size_bytes: 1000, category: 'Membership Drive', course: 'Meditation Pass' });
    ck(`added ${n}`, r.status === 200, JSON.stringify(r.j).slice(0, 120)); }
  await p.goto(`${B}/ops/campaigns?view=uploads`, { waitUntil: 'networkidle' }); await p.waitForSelector('.mk-cg');
  const chips = (await p.locator('.mk-camps > a, .mk-camps .mk-menu > a').allInnerTexts()).map(x => x.replace(/\s*▾$/, ''));
  ck('the menu: All creative, then a drop-down per category', chips.slice(0, 6).join('|') === 'All creative|Pay What You Can|Lead Campaigns|Membership Programs|Flagship Launch|Special Events', chips.join('|'));
  await p.locator('.mk-camps .mk-menu > a', { hasText: 'Lead Campaigns' }).click();
  ck('Lead Campaigns lists All and Practice Report', (await p.locator('.mk-menu .list').innerText()).includes('Practice Report'));
  await p.locator('.mk-camps .mk-menu > a', { hasText: 'Membership Programs' }).click();
  const items = await p.locator('.mk-menu .list button').allInnerTexts();
  ck('Membership Programs lists All and its course with how many designs', items[0].startsWith('All') && items.some(x => /^Meditation Pass\s*1$/.test(x.trim())), items.join('|'));
  await p.locator('.mk-menu .list button', { hasText: 'Meditation Pass' }).click();
  const sects = await p.locator('.mk-cg').count(), row = p.locator('.mk-style').first();
  ck('picking one shows only that course', sects === 1 && /Meditation Pass/.test(await p.locator('.mk-cg h3').innerText()));
  ck('the three placements are one row, named for the design', (await p.locator('.mk-style').count()) === 1 && /Ad 1 · Test design/.test(await row.locator('.head b').innerText()), await row.innerText());
  const labels = await row.locator('.slot > span').allInnerTexts();
  ck('in Meta’s order, with the missing 1:1 shown as a gap', labels.join('|') === 'Story · 9:16|Feed · 4:5|1:1|Link · 1.91:1' && (await row.locator('.slot.gap').count()) === 1, labels.join('|'));
  const hgt = await row.locator('.slot img').first().evaluate(i => i.getBoundingClientRect().height);
  ck('the pictures are small', hgt > 60 && hgt <= 110, String(hgt));
  await row.locator('.head select').selectOption('Pay What You Can\u0001Embodied Anatomy');
  await p.locator('.lib-ads [role=status]', { hasText: 'Moved to' }).waitFor({ timeout: 15000 }).catch(() => {});   // three saves, one after another
  list = (await call('GET', '/api/ops/ads-uploads', DIR)).j;
  ck('moving the row moves every placement', list.uploads.filter(u => /^T1_/.test(u.name)).every(u => u.course === 'Embodied Anatomy' && u.category === 'Pay What You Can' && u.for_campaign === EA),
    JSON.stringify(list.uploads.map(u => [u.name, u.for_campaign])) + ' | ' + (await p.locator('.lib-ads [role=status]').allInnerTexts()).join(' '));
  // a whole course in the wrong category moves in one go (Dec 19 2026)
  await p.locator('.mk-camps > a', { hasText: 'All creative' }).click();
  const sec = p.locator('.mk-cg', { hasText: 'Embodied Anatomy' });
  await sec.locator('.cg-move select').selectOption('Membership Drive');
  await p.locator('.lib-ads [role=status]', { hasText: 'Moved Embodied Anatomy' }).waitFor({ timeout: 15000 }).catch(() => {});
  list = (await call('GET', '/api/ops/ads-uploads', DIR)).j;
  ck('moving a course to another category moves all of it and keeps its name', list.uploads.filter(u => /^T1_/.test(u.name)).every(u => u.category === 'Membership Drive' && u.course === 'Embodied Anatomy'), JSON.stringify(list.uploads.map(u => [u.name, u.category, u.course])));
  ck('and the menu finds it there', list.sorting.find(c => c.name === 'Membership Drive').courses.includes('Embodied Anatomy'));
  for (const u of list.uploads.filter(x => /^T1_/.test(x.name))) await call('POST', '/api/ops/ads-uploads', DIR, { action: 'remove', id: u.id });

  // 6. phone width
  const ph = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ph.addCookies([{ name: 'ep_ops', value: DIR, domain: 'localhost', path: '/' }]);
  const q = await ph.newPage(); q.on('pageerror', e => errs.push(e.message));
  await q.goto(`${B}/ops/campaigns?view=uploads`, { waitUntil: 'networkidle' }); await q.waitForSelector('.mk-style');
  ck('phone: no sideways scrolling', !(await q.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
  await q.screenshot({ path: path.join(here, 'out/ads-uploads-phone.png'), fullPage: true });
  await p.screenshot({ path: path.join(here, 'out/ads-uploads-desktop.png'), fullPage: true });

  // 7. remove (the uploader)
  await p.goto(`${B}/ops/campaigns?view=uploads`, { waitUntil: 'networkidle' }); await p.waitForSelector('.mk-style');
  await p.locator('.mk-style .slot').first().click();
  await p.locator('.mk-style button', { hasText: 'Remove' }).click(); await p.waitForTimeout(800);
  ck('Remove takes it away', (await call('GET', '/api/ops/ads-uploads', DIR)).j.uploads.length === 0);
  ck('no page errors', errs.length === 0, errs.join('; '));
  await b.close();
  console.log(bad ? `\n${bad} failed` : '\nads uploads: ok');
  process.exit(bad ? 1 : 0);
})();
