// Create Post (Dec 17 2026), mock only, fresh run.sh: the button beneath the Schedule View / Template View toggle, the chooser (the feed's types and Image, Video,
// Quote), each type's example and steps, Next into the guided steps and Back out to the example, a Quote made start to finish (words
// typed, a flat colour, sized and placed, the caption from the words), the day's suggestion kept beside it, and an Image post from an
// upload cropped to 4:5. The step that saves finished pictures (render with export) is answered here, as the mock's Drive has none.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const O = __dirname + '/out';
const C = fs.readFileSync(O + '/cookie.txt', 'utf8').trim();
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
const BASE = 'http://localhost:3100';
const plus = n => { const d = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function run(width) {
  const b = await chromium.launch(), errs = [], sent = [];
  const c = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 1000 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.route('**/api/ops/social/render', async route => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (!body.export) return route.continue();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, credit: '', exports: [{ slide: 0, image_id: 'IMG-9901', image_url: 'https://lh3.googleusercontent.com/d/TESTDRIVEFILE0abcdefghijklmnop', drive_file_id: 'TESTDRIVEFILE0abcdefghijklmnop' }] }) });
  });
  // Saving an upload or crop goes to Drive through Make: answered here too (the kind sent is kept)
  const ups = [];
  await p.route('**/api/ops/social/image', route => route.request().method() === 'POST' && ups.push(JSON.parse(route.request().postData() || '{}').kind) ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, image_id: 'IMG-0999', image_url: 'https://lh3.googleusercontent.com/d/TESTUPLOADabcdefghijklmnop' }) }) : route.continue());
  p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/ops/social')) sent.push(JSON.parse(r.postData() || '{}')); });
  await p.goto(`${BASE}/ops/publish`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  await p.locator('.sw-views button:has-text("Schedule View")').click(); await p.waitForTimeout(500);

  await p.locator('.soc-head a:has-text("Create Post")').click(); await p.waitForTimeout(600);
  t(`${width}: Create Post opens the chooser`, /What kind of post do you want to make/.test(await p.locator('.cp h2').innerText()) && /view=create/.test(p.url()));
  t(`${width}: ...the feed's eight types and Image, Video, Quote`, await p.locator('.cp-grid').first().locator('li').count() === 8 && (await p.locator('.cp-grid').nth(1).locator('li b').allInnerTexts()).join('|') === 'Image|Video|Quote');
  await p.waitForTimeout(1500);
  t(`${width}: every card has its picture (the Quote card drawn live)`, await p.evaluate(() => [...document.querySelectorAll('.cp-pic img')].filter(i => i.complete && i.naturalWidth).length) === 11);
  await p.screenshot({ path: `${O}/create-post-${width}-choose.png`, fullPage: true });

  // A feed type: its example and its steps; Next goes into the guided steps, whose Back returns to the example
  await p.locator('.cp-type:has-text("Śabda")').click(); await p.waitForTimeout(500);
  t(`${width}: choosing a type shows its example and its steps`, await p.locator('.cp-ex .ex-pic img').count() === 1 && await p.locator('.cp-steps li').count() >= 5 && /Choose the term/.test(await p.locator('.cp-steps').innerText()));
  await p.locator('.cp .pm-foot button:has-text("Next")').click(); await p.waitForTimeout(600);
  t(`${width}: Next opens the guided steps`, await p.locator('.ops-se-comp.pm h3').innerText() === 'Choose the term' && /make=sabda/.test(p.url()));
  await p.locator('.pm-foot button:has-text("Back")').click(); await p.waitForTimeout(500);
  t(`${width}: Back from the first step returns to the example`, await p.locator('.cp-ex').count() === 1 && await p.locator('.ops-se-comp.pm').count() === 0);
  await p.locator('.cp .pm-foot button:has-text("Back")').click(); await p.waitForTimeout(300);
  t(`${width}: and Back again to the chooser`, await p.locator('.cp-grid').count() === 2);

  // A Quote, start to finish
  await p.locator('.cp-type:has-text("Quote")').click(); await p.waitForTimeout(1200);
  t(`${width}: the Quote example is drawn from its template`, await p.evaluate(() => { const i = document.querySelector('.cp-ex .ex-pic img'); return !!(i && i.complete && i.naturalWidth); }));
  await p.locator('.cp .pm-foot button:has-text("Next")').click(); await p.waitForTimeout(500);
  t(`${width}: the words can come from the library`, await p.locator('.pm-body button:has-text("Choose from the library")').count() === 1);
  await p.locator('.pm-body textarea').fill('What is sought is already here.');
  await p.locator('.pm-body input').first().fill('Test author');
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(300);
  await p.locator('.pm-choices button:has-text("Flat colour")').click();
  await p.locator('.pm-swatch:has-text("Terra")').click(); await p.waitForTimeout(300);
  t(`${width}: with a flat colour there is no painting step`, !(await p.locator('.pm-rail').innerText()).includes('Choose the painting'));
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(300);
  t(`${width}: Make it fit edits the words with size and place`, await p.locator('.pm-step h3').innerText() === 'Make it fit' && await p.locator('button[aria-label="Larger words"]').count() === 1);
  await p.locator('.pm-body textarea').fill('What is sought\nis already here.');
  await p.locator('button[aria-label="Larger words"]').click();
  await p.locator('.pm-row button:has-text("Top")').click();
  await p.waitForTimeout(1500);
  t(`${width}: the card preview draws as the words change`, await p.evaluate(() => { const i = document.querySelector('.pm-preview img'); return !!(i && i.complete && i.naturalWidth); }));
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(300);
  t(`${width}: the caption starts from the words and can come from the library`, /What is sought/.test(await p.locator('.pm-body textarea').inputValue()) && await p.locator('.pm-body button:has-text("Add words from the library")').count() === 1);
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(200);
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(200);
  // The day: find one where the plan suggests another type, so the choice shows
  let picked = '';
  for (let n = 1; n <= 14 && !picked; n++) {
    await p.locator('.pm-when input[type="date"]').fill(plus(n)); await p.waitForTimeout(150);
    if (await p.locator('.pm-choices button:has-text("Post beside it")').count()) picked = plus(n);
  }
  t(`${width}: a day with another suggestion asks: beside it, or in its place`, !!picked && await p.locator('.pm-choices button.on:has-text("Post beside it")').count() === 1);
  await p.screenshot({ path: `${O}/create-post-${width}-when.png`, fullPage: true });
  await p.locator('.pm-foot button:has-text("Schedule it"), .pm-foot button:has-text("Save it")').click(); await p.waitForTimeout(1500);
  const add = sent.find(x => x.add && x.values?.template_id === 'quote');
  const tf = add ? JSON.parse(add.values.template_fields) : {};
  t(`${width}: the Quote is saved as a post on that day, beside the suggestion`, !!add && add.values.publish_date === picked && tf._general === 'quote' && tf._extra === true && tf.text === 'What is sought\nis already here.' && tf.size === 1 && tf.place === 'top' && tf.ground === 'Terra', JSON.stringify(add?.values || {}).slice(0, 220));

  // An Image: an upload, cropped to 4:5; its picture is the crop (nothing drawn)
  await p.goto(`${BASE}/ops/publish?view=create&type=image`, { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.locator('.cp .pm-foot button:has-text("Next")').click(); await p.waitForTimeout(400);
  await p.locator('.pm-upload input[type="file"]').setInputFiles(O + '/upload-test.png'); await p.waitForTimeout(800);
  t(`${width}: an upload opens the crop, in the feed's shapes`, await p.locator('.ops-crop').count() === 1 && (await p.locator('.ops-crop .shapes button').allInnerTexts()).join('|') === 'Feed (4:5)|Square');
  await p.locator('.ops-crop button:has-text("Use this crop")').click(); await p.waitForTimeout(2500);
  t(`${width}: the crop is saved (an upload, so it joins the Image Library) and becomes the picture`, ups.includes('upload') && await p.locator('.pm-chosen').count() === 1 && await p.evaluate(() => { const i = document.querySelector('.pm-preview img'); return !!(i && i.naturalWidth); }), await p.locator('.pm-body').innerText().catch(() => ''));
  await p.screenshot({ path: `${O}/create-post-${width}-image.png`, fullPage: true });
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(200);
  await p.locator('.pm-body textarea').fill('A picture, posted as it is.');
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(200);
  await p.locator('.pm-foot button:has-text("Next")').click(); await p.waitForTimeout(200);
  // In place of the suggestion this time
  if (await p.locator('.pm-choices button:has-text("Take its place")').count()) await p.locator('.pm-choices button:has-text("Take its place")').click();
  await p.locator('.pm-foot button:has-text("Schedule it"), .pm-foot button:has-text("Save it")').click(); await p.waitForTimeout(1500);
  const img = sent.find(x => x.add && /"_general":"image"/.test(x.values?.template_fields || ''));
  t(`${width}: the Image is saved with the crop as its picture, in the suggestion's place`, !!img && /^https:\/\/lh3\.googleusercontent\.com\//.test(img.values.image_url) && img.values.template_id === '' && img.values.media_kind === 'single' && !/_extra/.test(img.values.template_fields), JSON.stringify(img?.values || {}).slice(0, 220));

  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  t(`${width}: no sideways scroll`, !overflow);
  t(`${width}: no page errors`, errs.length === 0, errs.join(' | '));
  await b.close();
}
(async () => { await run(1440); await run(390); console.log(fails ? `${fails} failed` : 'all ok'); process.exit(fails ? 1 : 0); })();
