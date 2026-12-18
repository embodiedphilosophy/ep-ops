// Social (Dec 16 2026): the painted feed. The page opens on the look (an example grid, guidelines and post types); Schedule View moves to
// the grid with the planned days in it and the next two weeks, stories and the mix beside it; each planned day opens the guided pop-up for its type, one question at a time. Mock only, fresh run.sh.
// The mock's Drive serves no real pictures, so the step that saves the finished pictures (render with export) is answered here in the
// browser; the post itself is saved through the real API into the mock sheet.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const O = __dirname + '/out';
const C = fs.readFileSync(O + '/cookie.txt', 'utf8').trim();
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
const BASE = 'http://localhost:3100';
(async () => {
  const b = await chromium.launch(), errs = [], sent = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.route('**/api/ops/social/render', async route => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (!body.export) return route.continue();
    const n = { shelf: 6, upadesa: 4, stotra: 4, course: 4 }[body.template] || 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, credit: 'Painting: test credit', exports: Array.from({ length: n }, (_, i) => ({ slide: i, image_id: `IMG-90${i}`, image_url: `https://lh3.googleusercontent.com/d/TESTDRIVEFILE${i}abcdefghijklmnop`, drive_file_id: `TESTDRIVEFILE${i}abcdefghijklmnop` })) }) });
  });
  p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/ops/social')) sent.push(JSON.parse(r.postData() || '{}')); });

  await p.goto(`${BASE}/ops/publish`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  t('the page opens on the look: an example grid to study', await p.locator('.soc-g3.look li img').count() === 12);
  t('beside it the guidelines, the post types in a row beneath', await p.locator('aside.fl h2').innerText() === 'Guidelines & Best Practices' && await p.locator('.fl-rules li').count() === 8 && await p.locator('.fl-check').count() === 1 && await p.locator('.fl-typerow .fl-types li').count() === 8);
  const [phone, gl] = await Promise.all([p.locator('.soc-phone').boundingBox(), p.locator('aside.fl').boundingBox()]);
  t('the guidelines end level with the example grid', Math.abs((gl.y + gl.height) - (phone.y + phone.height)) <= 80, `grid ${Math.round(phone.height)} · guidelines ${Math.round(gl.height)}`);
  const ys = await p.locator('.fl-types li').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
  t('...running across, not down', new Set(ys).size === 1, ys.join(','));
  const broken = await p.evaluate(() => [...document.querySelectorAll('.soc-g3.look img, .fl-types img')].filter(i => !i.complete || !i.naturalWidth).length);
  t('the example pictures load', broken === 0, String(broken));
  await p.screenshot({ path: `${O}/social-feed-look.png`, fullPage: true });
  // Post Types: each card opens its example post; a carousel steps through its slides; an example can be remade or reset
  t('Post Types, with the line to click', await p.locator('.fl-typerow .fl-typehead h2').innerText() === 'Post Types' && /Click to see an Example Post/.test(await p.locator('.fl-typerow .fl-typehead .sub').innerText()));
  // The link in bio: its card on the look, the public grid it reads, and the buttons editor
  t('the link in bio card shows the page address', /embodiedphilosophy\.com\/links/.test(await p.locator('section.lb').innerText()) && await p.locator('.lb-buttons li').count() >= 1);
  const bio = await p.evaluate(() => fetch('/api/links', { credentials: 'omit' }).then(r => r.json()));
  t('the public grid needs no sign-in and gives buttons and posts', Array.isArray(bio.buttons) && bio.buttons.length >= 1 && Array.isArray(bio.posts), JSON.stringify(bio).slice(0, 160));
  t('...each post with a link and its own picture address', bio.posts.every(x => /^https:\/\//.test(x.href) && /^\/api\/links\/image\//.test(x.img) && !('drive' in x)));
  const nope = await p.evaluate(() => fetch('/api/links/image/NOT-A-POST', { credentials: 'omit' }).then(r => r.status));
  t('...and no picture for anything not on the grid', nope === 404, String(nope));
  await p.locator('section.lb button:has-text("Change the buttons")').click();
  await p.locator('.lb-edit li').last().locator('input').nth(1).fill('not a link');
  await p.locator('section.lb button:has-text("Save the buttons")').click(); await p.waitForTimeout(400);
  t('a button without a full link is caught', /https:\/\//.test(await p.locator('.lb-err').innerText()));
  await p.locator('.lb-edit li').last().locator('input').nth(1).fill('https://embodiedphilosophy.com/podcast');
  await p.locator('section.lb button:has-text("+ Add a button")').click();
  await p.locator('.lb-edit li').last().locator('input').nth(0).fill('Tarka Journal');
  await p.locator('.lb-edit li').last().locator('input').nth(1).fill('https://embodiedphilosophy.com/tarka');
  await p.locator('section.lb button:has-text("Save the buttons")').click(); await p.waitForTimeout(2500);
  t('saved buttons show on the page preview', (await p.locator('.lb-buttons').innerText()).includes('Tarka Journal') && await p.locator('section.lb button:has-text("Change the buttons")').isVisible());
  const bio2 = await p.evaluate(() => fetch('/api/links?x=' + Date.now(), { credentials: 'omit' }).then(r => r.json()));
  t('...and on the public grid', bio2.buttons?.some(x => x.label === 'Tarka Journal'), JSON.stringify(bio2.buttons));
  await p.locator('.fl-open[aria-label="See an example Upadeśa post"]').click(); await p.waitForTimeout(600);
  t('a card opens its example post', await p.locator('.ex-pop').isVisible() && /Upadeśa/.test(await p.locator('.ex-pop h2').innerText()));
  t('...with its caption', (await p.locator('.ex-cap').innerText()).length > 20);
  await p.locator('.ex-arrow.r').click(); await p.waitForTimeout(300);
  t('a carousel steps through its slides', /2 \/ 4/.test(await p.locator('.ex-post .who').innerText()));
  t('the example picture loads', await p.locator('.ex-pic img').evaluate(i => i.complete && i.naturalWidth > 0));
  await p.screenshot({ path: `${O}/social-feed-example.png` });
  await p.locator('.ex-pop button:has-text("Close")').click();
  await p.locator('.fl-open[aria-label="See an example Darśana post"]').click(); await p.waitForTimeout(400);
  await p.locator('.ex-pop button:has-text("Edit this example")').click(); await p.waitForTimeout(800);
  t('Edit opens the guided pop-up for the example', /Example post/.test(await p.locator('.pm .eyebrow').innerText()));
  t('...without a day to pick', !(await p.locator('.pm-rail').innerText()).includes('When it goes out'));
  await p.locator('.ops-se-picker .grid li button').first().click(); await p.waitForTimeout(400);
  await p.locator('.pm-foot button:has-text("Next")').click();
  await p.locator('.pm-step textarea').fill('A test example caption.');
  await p.locator('.pm-foot button:has-text("Save as the example")').click(); await p.waitForTimeout(3000);
  const exSaved = sent.find(x => x.feedExample && !x.feedExample.reset);
  t('saving keeps the pictures and caption as the example', exSaved && exSaved.feedExample.type === 'darsana' && exSaved.feedExample.slides.length === 1 && /test example caption/.test(exSaved.feedExample.caption), JSON.stringify(exSaved?.feedExample || {}).slice(0, 160));
  t('...and says so', /example is saved/.test(await p.locator('.hint[role=status]').innerText().catch(() => '')));
  t('after saving, the new example shows', await p.locator('.ex-pop').isVisible() && /test example caption/.test(await p.locator('.ex-cap').innerText()));
  await p.locator('.ex-pop button:has-text("Reset to the original")').click();
  await p.locator('.ex-pop button:has-text("Yes, reset it")').click(); await p.waitForTimeout(2500);
  t('an example can go back to the original', sent.some(x => x.feedExample?.reset && x.feedExample.type === 'darsana'));
  if (await p.locator('.ex-pop').count()) await p.locator('.ex-pop button:has-text("Close")').click();
  // Renaming a type: from its example pop-up; the new name shows on its card
  await p.locator('.fl-open[aria-label^="See an example Ṛṣi"]').click(); await p.waitForTimeout(400);
  await p.locator('.ex-pop .ex-renamebtn').click();
  await p.locator('.ex-rename input').first().fill('Great Teachers');
  await p.locator('.ex-rename input').nth(1).fill('Sages, ancient and modern');
  await p.locator('.ex-rename button:has-text("Save the name")').click(); await p.waitForTimeout(2500);
  const ren = sent.find(x => x.feedName);
  t('renaming a type sends the new name', ren && ren.feedName.type === 'rsi' && ren.feedName.name === 'Great Teachers', JSON.stringify(ren?.feedName));
  t('...and the pop-up and card show it', /Great Teachers/.test(await p.locator('.ex-pop h2').innerText()) && /Great Teachers/.test(await p.locator('.fl-types').innerText()));
  await p.locator('.ex-pop .ex-renamebtn').click();
  await p.locator('.ex-rename button:has-text("Use the original name")').click(); await p.waitForTimeout(2500);
  t('the original name can come back', sent.some(x => x.feedName?.reset && x.feedName.type === 'rsi') && /Ṛṣi/.test(await p.locator('.ex-pop h2').innerText()));
  await p.locator('.ex-pop button:has-text("Close")').click();

  t('the look: Template View is the shaded one, and no Create Post', await p.locator('.sw-views button.on').innerText() === 'Template View' && await p.locator('a:has-text("Create Post")').count() === 0);
  await p.evaluate(() => window.scrollTo(0, 0)); const toggleAt = await p.locator('.sw-views').boundingBox();
  await p.locator('.sw-views button:has-text("Schedule View")').click(); await p.waitForTimeout(800);
  await p.evaluate(() => window.scrollTo(0, 0)); const toggleNow = await p.locator('.sw-views').boundingBox();
  t('the toggle stays where it is when the view changes', Math.abs(toggleAt.x - toggleNow.x) < 1 && Math.abs(toggleAt.y - toggleNow.y) < 1, `${Math.round(toggleAt.x)},${Math.round(toggleAt.y)} then ${Math.round(toggleNow.x)},${Math.round(toggleNow.y)}`);
  t('Schedule View moves to the grid, and is the shaded one now', await p.locator('.sw-views button.on').innerText() === 'Schedule View' && await p.locator('.soc-g3:not(.look)').count() === 1 && await p.locator('.ops-kinds button.on').innerText() === 'Grid');
  t('the views run Grid, Feed, Week, Month', (await p.locator('.sw-bar .ops-kinds button').allInnerTexts()).join('|') === 'Grid|Feed|Week|Month');
  await p.locator('.sw-bar .ops-kinds button:text-is("Month")').click(); await p.waitForTimeout(600);
  const thisMonth = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'America/New_York' });
  t('Month shows this month as a calendar, Monday first', (await p.locator('.sm h2').innerText()).startsWith(thisMonth) && await p.locator('.sm-day').count() >= 28 && (await p.locator('.sm-dow').first().textContent()) === 'Mon' && await p.locator('.sm-day.today').count() === 1, [await p.locator('.sm h2').innerText(), thisMonth, await p.locator('.sm-day').count(), await p.locator('.sm-dow').first().innerText(), await p.locator('.sm-day.today').count()].join(' / '));
  t('...with the days still to make and the days made', await p.locator('.sm-plan, .sm-post').count() > 0, String(await p.locator('.sm-plan, .sm-post').count()));
  await p.locator('.sw-bar button[aria-label="Later month"]').click(); await p.waitForTimeout(500);
  t('the arrow moves to the next month, its days all to make', !(await p.locator('.sm h2').innerText()).startsWith(thisMonth) && await p.locator('.sm-day:not(.out) a.sm-plan').count() >= 15 && await p.locator('.sm-day.today').count() === 0, String(await p.locator('.sm-day:not(.out) a.sm-plan').count()));
  t('...and a planned day opens its pop-up', /make=\w+&date=\d{4}-\d{2}-\d{2}/.test(await p.locator('.sm-day:not(.out) a.sm-plan').first().getAttribute('href')));
  await p.locator('.sw-bar button:has-text("This month")').click(); await p.waitForTimeout(300);
  t('This month comes back', (await p.locator('.sm h2').innerText()).startsWith(thisMonth));
  await p.locator('.sw-bar .ops-kinds button:text-is("Grid")').click(); await p.waitForTimeout(400);
  t('...without the guidelines and types', await p.locator('aside.fl').count() === 0 && await p.locator('.fl-typerow').count() === 0 && await p.locator('aside.fs').count() === 1);
  const days = await p.locator('.fs-days li').count();
  const want = await p.evaluate(() => { const t = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), d = new Date(t + 'T12:00:00Z'); return 14 - ((d.getUTCDay() + 6) % 7); });
  t('this week and next, by week', days === want && (await p.locator('.fs-card header h2').allInnerTexts()).slice(0, 2).join('|') === 'This week|Next week', `${days} of ${want}`);
  const nums = (await p.locator('.fs-days li .fs-date b').allInnerTexts()).map(Number);
  t('the days run in order, today first', nums.length > 1 && nums.every((n, k) => k === 0 || n === nums[k - 1] + 1 || (n === 1 && nums[k - 1] >= 28)), nums.join(','));
  t('stories for both weeks, each with Add a story', await p.locator('.fs-sweek').count() === 2 && await p.locator('.fs-stories li.add a:has-text("Add a story")').count() === 2);
  t('Add a story opens a story', /kind=story/.test(await p.locator('.fs-stories li.add a').first().getAttribute('href')));
  // Dec 17 2026: the list's arrows sit in the view bar, so This week's card starts level with the phone
  const [phoneBox, wk] = await Promise.all([p.locator('.soc-phone').boundingBox(), p.locator('.fs-card').first().boundingBox()]);
  t('the This week card starts level with the top of the phone', Math.abs(phoneBox.y - wk.y) <= 2, `phone ${Math.round(phoneBox.y)} · card ${Math.round(wk.y)}`);
  const [tgl, crt, crd] = await Promise.all([p.locator('.sw-views').boundingBox(), p.locator('.sw-bar a:has-text("Create Post")').boundingBox(), p.locator('.fs-card').first().boundingBox()]);
  t('the toggle and Create Post end where the This week card ends', Math.abs((tgl.x + tgl.width) - (crd.x + crd.width)) <= 2 && Math.abs((crt.x + crt.width) - (crd.x + crd.width)) <= 2, `toggle ${Math.round(tgl.x + tgl.width)} · Create Post ${Math.round(crt.x + crt.width)} · card ${Math.round(crd.x + crd.width)}`);
  t('Create Post sits at the right end of the bar, level with the week arrows', await (async () => { const [n, c, bar] = await Promise.all([p.locator('.sw-nav').boundingBox(), p.locator('.sw-bar a:has-text("Create Post")').boundingBox(), p.locator('.sw-bar').boundingBox()]); return Math.abs((c.y + c.height / 2) - (n.y + n.height / 2)) <= 2 && Math.abs((c.x + c.width) - (bar.x + bar.width)) <= 2; })());
  const [navBox, cardBox] = await Promise.all([p.locator('.sw-nav').boundingBox(), p.locator('.fs-card').first().boundingBox()]);
  t('the week arrows sit at the left top of the This week card', Math.abs(navBox.x - cardBox.x) <= 2 && navBox.y < cardBox.y, `arrows ${Math.round(navBox.x)} · card ${Math.round(cardBox.x)}`);
  // The grid: the days ahead above the newest posts on Instagram (the mock's Post History), the latest outlined
  t('the grid shows the newest posts on Instagram beneath the coming ones', await p.locator('.soc-g3 li.ig').count() >= 3 && await p.locator('.soc-g3 li.ig.latest').count() === 1, String(await p.locator('.soc-g3 li.ig').count()));
  const order = await p.locator('.soc-g3 li').evaluateAll(els => els.map(e => (e.classList.contains('ig') ? 'i' : 'u')).join(''));
  t('...every coming tile before every real one', /^u*i+$/.test(order), order);
  t('...the real ones open on Instagram', /^https:\/\/instagram\.com\//.test(await p.locator('.soc-g3 li.ig a').first().getAttribute('href')));
  const week = await p.locator('.soc-g3 li:not(.ig)').count();
  await p.locator('.sw-ahead button:has-text("3 days")').click(); await p.waitForTimeout(300);
  const three = await p.locator('.soc-g3 li:not(.ig)').count();
  const spanOf = async () => new Set((await p.locator('.soc-g3 li:not(.ig) > a > span:last-child').allInnerTexts()).map(x => x.trim())).size;
  const threeDays = await spanOf();
  t('the grid looks a week ahead by default, 3 days when asked', week > three && three >= 1 && threeDays <= 3, `${week} tiles then ${three} over ${threeDays} days`);
  await p.locator('.sw-ahead button:has-text("1 week")').click(); await p.waitForTimeout(300);
  await p.locator('.sw-nav button[aria-label^="A week later"]').click(); await p.waitForTimeout(500);
  t('the arrow moves on a week, to draft further ahead', (await p.locator('.fs-card header h2').allInnerTexts()).slice(0, 2).join('|') === 'Next week|Week of ' + (await p.evaluate(() => { const t = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 14); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); })) && await p.locator('.fs-days li').count() === 14);
  t('...while the grid stays on today, beside the real posts', await p.locator('.soc-g3 li:not(.ig)').count() === week, String(await p.locator('.soc-g3 li:not(.ig)').count()));
  await p.locator('.sw-nav button:has-text("Back to this week")').click(); await p.waitForTimeout(400);
  t('Back to this week returns', (await p.locator('.fs-card header h2').first().innerText()) === 'This week' && await p.locator('.sw-nav button[aria-label="A week earlier"]').isDisabled());
  t('planned days show in the grid', await p.locator('.soc-g3 li.plan').count() >= 1, String(await p.locator('.soc-g3 li.plan').count()));
  t('stories are listed beside the grid', await p.locator('.fs-stories li').count() >= 1);
  await p.screenshot({ path: `${O}/social-feed-grid.png`, fullPage: true });

  // Feed keeps the list of posts to schedule on the right
  await p.locator('.ops-kinds button:has-text("Feed")').click(); await p.waitForTimeout(500);
  t('the feed keeps the posts to schedule beside it', await p.locator('.soc-feed').count() === 1 && await p.locator('aside.fs .fs-days li').count() === days);
  t('the mix is no longer in the schedule list', await p.locator('aside.fs h2:has-text("The mix")').count() === 0);

  // The mix lives on the post type cards (the look): change it, save it (Rules tab)
  await p.locator('.sw-views button:has-text("Template View")').click(); await p.waitForTimeout(500);
  await p.locator('.fl-typehead button:has-text("Change the mix")').click();
  await p.locator('.fl-types button[aria-label="More Reel"]').click();
  await p.locator('.fl-typehead button:has-text("Save the mix")').click(); await p.waitForTimeout(2500);
  const w = sent.find(x => x.feedWeights);
  t('saving the mix sends the weights', w && w.feedWeights.reel === 1.5, JSON.stringify(w?.feedWeights));
  t('the Reel card shows the new number', /1\.5 times a week/.test(await p.locator('.fl-types li:has(b:text-is("Reel"))').innerText()));

  // A Śabda day: the guided pop-up, one step at a time
  const date = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 20); return d.toISOString().slice(0, 10); });
  await p.goto(`${BASE}/ops/publish?view=compose&make=sabda&date=${date}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  t('the pop-up opens for its type', await p.locator('.pm h2').innerText().then(s => s.startsWith('Śabda')).catch(() => false));
  t('it asks one thing first: the term', (await p.locator('.pm-step h3').innerText()) === 'Choose the term' && await p.locator('.pm-step input, .pm-step textarea').count() === 1);
  t('Next waits for an answer', await p.locator('.pm-foot button:has-text("Next")').isDisabled());
  await p.fill('.pm-search', 'vibration'); await p.waitForTimeout(800);
  await p.locator('.pm-list button').first().click(); await p.waitForTimeout(1500);
  t('the card is drawn as it fills in', await p.locator('.pm-preview img').count() === 1);
  await p.screenshot({ path: `${O}/social-feed-term.png` });
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(800);
  t('then the painting', (await p.locator('.pm-step h3').innerText()).startsWith('Choose the painting'));
  // A picture can be uploaded right there (saved to the Image Library); the save is answered here, as the mock Drive has no real pictures
  const ups = [];
  await p.route('**/api/ops/social/image', route => route.request().method() === 'POST' && ups.push(JSON.parse(route.request().postData() || '{}').kind) ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, image_id: 'IMG-0999', image_url: 'https://lh3.googleusercontent.com/d/TESTUPLOADabcdefghijklmnop' }) }) : route.continue());
  t('the painting step has an upload button', await p.locator('.pm-upload label:has-text("Upload a picture")').count() === 1);
  await p.setInputFiles('.pm-upload input[type=file]', __dirname + '/out/social-feed-look.png').catch(() => {});
  await p.waitForTimeout(1500);
  t('the uploaded picture shows by a short link, not its data', await p.locator('.pm-chosen img').getAttribute('src').then(x => /^\/api\/ops\/social\/thumb\?id=TESTUPLOAD/.test(x || '')).catch(() => false));
  t('an uploaded picture is chosen', /IMG-0999/.test(await p.locator('.pm-body').innerText()) && !(await p.locator('.pm-foot button:has-text("Next")').isDisabled()));
  await p.locator('.ops-se-picker .grid li button').first().click(); await p.waitForTimeout(500);
  await p.locator('.pm-foot button:has-text("Next")').click();
  t('then the ground', (await p.locator('.pm-step h3').innerText()) === 'Choose the ground');
  await p.locator('.pm-choices button:has(b:text-is("Ivory"))').click();
  await p.locator('.pm-foot button:has-text("Next")').click();
  t('then the words on the card, with its label filled in', (await p.locator('.pm-step h3').innerText()) === 'The words on the card' && await p.locator('.pm-step input').inputValue() === 'Śabda · Yoga concept');
  await p.locator('.pm-step input').fill('Śabda · Word of the week');
  await p.locator('.pm-foot button:has-text("Next")').click();
  t('the caption starts filled in from the library', (await p.locator('.pm-step textarea').inputValue()).length > 5);
  await p.locator('.pm-foot button:has-text("Next")').click();
  t('then where it leads from the link in bio', (await p.locator('.pm-step h3').innerText()) === 'Where it leads');
  await p.locator('.pm-step input').fill('embodiedphilosophy.com/podcast');
  t('...a link without https:// is caught', await p.locator('.pm-foot button:has-text("Next")').isDisabled());
  await p.locator('.pm-step input').fill('https://embodiedphilosophy.com/podcast');
  await p.locator('.pm-foot button:has-text("Next")').click();
  t('the day is the planned day', await p.locator('.pm-when input[type=date]').inputValue() === date);
  await p.screenshot({ path: `${O}/social-feed-when.png` });
  await p.locator('.pm-foot .primary').click(); await p.waitForTimeout(3000);
  const add = sent.find(x => x.add);
  t('scheduling saves the post, with its link', add && add.values.link === 'https://embodiedphilosophy.com/podcast' && add.values.template_id === 'sabda' && add.values.publish_date === date && add.values.colourway === 'Ivory' && add.values.media_kind === 'single', JSON.stringify(add?.values || {}).slice(0, 200));
  t('...with the credit at the end of the caption', /Painting: test credit$/.test(add?.values.caption || ''));
  t('...with no picture data in what is kept (only a short link)', !/data:/.test(add?.values.template_fields || '') && (add?.values.template_fields || '').length < 3000, String((add?.values.template_fields || '').length));
  t('...and its answers kept for editing, the label too', JSON.parse(add?.values.template_fields || '{}').concept_id?.length > 0 && JSON.parse(add?.values.template_fields || '{}').label === 'Śabda · Word of the week');
  t('the pop-up closes with a note', await p.locator('.pm').count() === 0 && /Scheduled for|Saved for/.test(await p.locator('.pm-done').innerText().catch(() => '')));

  // The book post: its own cover uploaded (kept as a book cover, not a painting), and every heading on its slides can be changed
  await p.goto(`${BASE}/ops/publish?view=compose&make=shelf&date=${date}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  await p.locator('.pm-step input').first().fill('A Test Book'); await p.locator('.pm-step input').nth(1).fill('A. Author');
  await p.locator('.pm-foot button:has-text("Next")').click();
  t('book: then the cover is uploaded, not drawn', (await p.locator('.pm-step h3').innerText()) === 'Upload the book cover' && await p.locator('.ops-se-picker').count() === 0 && await p.locator('.pm-foot button:has-text("Next")').isDisabled());
  await p.setInputFiles('.pm-upload input[type=file]', __dirname + '/out/social-feed-look.png').catch(() => {}); await p.waitForTimeout(1200);
  t('book: the cover is cropped first, to the book’s shape only', await p.locator('.pm-body .ops-crop .frame').isVisible() && await p.locator('.pm-body .ops-crop .shapes').count() === 0 && ups.at(-1) !== 'cover');
  const fr = await p.locator('.pm-body .ops-crop .frame').boundingBox();
  t('...a 2:3 frame', Math.abs(fr.width / fr.height - 2 / 3) < 0.02, `${Math.round(fr.width)}×${Math.round(fr.height)}`);
  await p.locator('.pm-body .ops-crop button:has-text("Use this crop")').click(); await p.waitForTimeout(1500);
  t('...and can be cropped again', await p.locator('.pm-upload button:has-text("Crop it again")').isVisible());
  t('book: the cover is saved as a book cover', ups.at(-1) === 'cover' && /thumb\?id=TESTUPLOAD/.test(await p.locator('.pm-chosen img').getAttribute('src').catch(() => '')) && !(await p.locator('.pm-foot button:has-text("Next")').isDisabled()), ups.join(','));
  // A slide at a time after the cover, each named only in the pop-up; no Quote Library step
  const names = await p.locator('.pm-rail li').evaluateAll(a => a.map(l => l.innerText.trim()));
  t('book: the slides are steps of their own, and the Quote Library is gone', ['The questions', 'About the book', 'The key idea', 'Who it’s for', 'Where to find it'].every(n => names.includes(n)) && !names.some(n => /line from the book/i.test(n)), names.join(' | '));
  await p.locator('.pm-foot button:has-text("Next")').click();
  for (const words of ['What is consciousness? How does it differ from the mind?', 'In a classic study, the author reads the tradition and its commentaries.', 'At its centre is the distinction between awareness and what we experience.', 'A more academic read, best approached slowly.']) {
    await p.locator('.pm-step textarea').fill(words); await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(300);
  }
  t('book: where to find it starts from the standard words', (await p.locator('.pm-step h3').innerText()) === 'Where to find it' && /Yoga Philosophy Reading List/.test(await p.locator('.pm-step textarea').inputValue()));
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(800);
  await p.locator('.ops-se-picker .grid li button').first().click(); await p.waitForTimeout(400);
  await p.locator('.pm-foot button:has-text("Next")').click();
  await p.locator('.pm-step input').first().fill('The Shelf');
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.locator('.pm-foot button:has-text("Next")').click(); await p.locator('.pm-foot button:has-text("Next")').click();
  sent.length = 0; await p.locator('.pm-foot .primary').click(); await p.waitForTimeout(2500);
  const bk = JSON.parse(sent.find(x => x.add)?.values.template_fields || '{}');
  t('book: saved with its cover and every slide’s words', bk.cover === 'IMG-0999' && bk.label === 'The Shelf' && /consciousness/.test(bk.questions) && /academic/.test(bk.forwhom) && !bk.quote_id && !bk.art, JSON.stringify(bk).slice(0, 240));

  // A carousel type at phone width: the steps and the preview stack
  const ph = await b.newContext({ viewport: { width: 390, height: 844 } }); await ph.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const q = await ph.newPage(); q.on('pageerror', e => errs.push(e.message));
  await q.goto(`${BASE}/ops/publish?view=compose&make=shelf&date=${date}`, { waitUntil: 'networkidle' }); await q.waitForTimeout(1500);
  t('phone: the pop-up opens', await q.locator('.pm h3').innerText() === 'The book');
  const over = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  t('phone: nothing runs off the side', over <= 2, String(over));
  await q.screenshot({ path: `${O}/social-feed-phone.png`, fullPage: false });
  await q.goto(`${BASE}/ops/publish`, { waitUntil: 'networkidle' }); await q.waitForTimeout(1500);
  t('phone: the look stacks', await q.locator('aside.fl').isVisible() && await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 2);
  await q.screenshot({ path: `${O}/social-feed-phone-look.png`, fullPage: true });
  await q.locator('.sw-views button:has-text("Schedule View")').click(); await q.waitForTimeout(800);
  t('phone: the grid and the weeks stack', await q.locator('aside.fs').isVisible() && await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 2);
  await q.locator('.sw-bar .ops-kinds button:text-is("Month")').click(); await q.waitForTimeout(500);
  t('phone: the month scrolls inside its box, not the page', await q.locator('.sm-cal').isVisible() && await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 2);
  await q.screenshot({ path: `${O}/social-feed-phone-grid.png`, fullPage: true });

  t('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
