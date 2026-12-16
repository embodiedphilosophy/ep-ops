// The Reel maker's cover (Dec 16 2026): stills drawn from the clip itself, the clearest shown on the cover straight away, more on
// request, a painting still possible; and the cover words suggested from the clip's description. Fresh run.sh (mock only).
// The mock has no Upload Log or real Drive video, so the video library and the clip's bytes are answered here in the browser
// (a short test video made with ffmpeg, served in pieces like /api/ops/social/video does). Saving the still and the pictures is
// answered here too; the post itself is saved through the real API into the mock sheet.
const { chromium } = require('./pw.cjs');
const fs = require('fs');
const { execFileSync } = require('child_process');
const O = __dirname + '/out';
const C = fs.readFileSync(O + '/cookie.txt', 'utf8').trim();
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
const BASE = 'http://localhost:3100', VID = 'VIDTESTCLIPabcdefghijklmnop';
const MP4 = `${O}/reel-test.mp4`;
if (!fs.existsSync(MP4)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=540x960:rate=24:duration=12', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', MP4]);
const bytes = fs.readFileSync(MP4);
const CAPTION = '“Drown in the ocean of the bliss of Shiva. Obliterate your name and form. All actions are Shiva.”\n— Nataraj Chaitanya\n\nFrom Meditation Mondays.\nThe full session is at the link in our bio.';

(async () => {
  const b = await chromium.launch(), errs = [], renders = [], stillSaves = [], sent = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  await c.addInitScript(([id, cap]) => sessionStorage.setItem('ep-reel-seed', JSON.stringify({ video: { id, image_id: '', name: 'Meditation Mondays · Tantrik' }, _caption: cap })), [VID, CAPTION]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.route(/\/api\/ops\/social\?.*view=videos/, route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [{ row: 2, values: { drive_file_id: VID, kind: 'video', source: 'Reel clip', title: 'Meditation Mondays · Tantrik', teacher: 'Nataraj Chaitanya', caption: CAPTION, duration: 12, created_at: '2026-12-16' } }] }) }));
  // The clip, in pieces (as the real route answers: at most 4 MB, 206 with Content-Range)
  await p.route(/\/api\/ops\/social\/video\?/, route => {
    const m = String(route.request().headers().range || '').match(/bytes=(\d+)-(\d*)/), s = m ? +m[1] : 0, e = Math.min(m && m[2] ? +m[2] : bytes.length - 1, s + 4 * 1024 * 1024 - 1, bytes.length - 1);
    route.fulfill({ status: 206, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${s}-${e}/${bytes.length}`, 'Content-Length': String(e - s + 1) }, body: bytes.subarray(s, e + 1) });
  });
  await p.route('**/api/ops/social/image', async route => {
    const body = JSON.parse(route.request().postData() || '{}'); stillSaves.push({ kind: body.kind, jpeg: String(body.data || '').startsWith('/9j/') });
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, image_id: 'IMG-0999', image_url: 'https://lh3.googleusercontent.com/d/STILLTESTabcdefghijklmnop' }) });
  });
  await p.route('**/api/ops/social/render', async route => {
    const body = JSON.parse(route.request().postData() || '{}'); renders.push(body);
    if (!body.export) return route.continue();
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, credit: '', exports: [{ slide: 0, image_id: 'IMG-0998', image_url: 'https://lh3.googleusercontent.com/d/TESTDRIVEFILE0abcdefghijklmnop', drive_file_id: 'TESTDRIVEFILE0abcdefghijklmnop' }] }) });
  });
  p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/ops/social')) sent.push(JSON.parse(r.postData() || '{}')); });

  await p.goto(`${BASE}/ops/publish?view=compose&make=reel&seed=1`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.pm h2', { timeout: 15000 });
  t('the Reel maker opens with the clip in place', /is in Drive/.test(await p.locator('.pm-body').innerText()));
  // The cover straight away: a still from the clip, drawn on the card
  await p.waitForFunction(() => document.querySelector('.pm-preview img'), null, { timeout: 30000 });
  for (let i = 0; i < 60 && !renders.some(r => r.still); i++) await p.waitForTimeout(500);
  const withStill = renders.filter(r => !r.export && r.still);
  t('a still from the video goes to the cover without choosing anything', withStill.length > 0 && /^data:image\/jpeg;base64,/.test(withStill.at(-1).still));
  await p.waitForTimeout(1200);
  const prev = await p.locator('.pm-preview img').evaluate(async img => { await img.decode().catch(() => {}); const c = document.createElement('canvas'); c.width = 9; c.height = 16; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 9, 16); const d = x.getImageData(0, 0, 9, 16).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, y); hi = Math.max(hi, y); } return { w: img.naturalWidth, h: img.naturalHeight, range: hi - lo }; });
  t('...and the preview shows it (a 9:16 picture with something in it, not an empty panel)', prev.w * 16 === prev.h * 9 && prev.range > 60, JSON.stringify(prev));

  await p.locator('.pm-rail button:has-text("Choose the cover")').click();
  t('the cover step is called "Choose the cover"', (await p.locator('.pm-step h3').innerText()) === 'Choose the cover');
  await p.waitForFunction(() => document.querySelectorAll('.pm-stills button').length >= 6, null, { timeout: 30000 });
  t('six stills from the clip to choose from, one already chosen', await p.locator('.pm-stills button').count() === 6 && await p.locator('.pm-stills button.on').count() === 1);
  await p.screenshot({ path: `${O}/reel-cover-stills.png` });
  await p.locator('button:has-text("Show more stills")').click();
  await p.waitForFunction(() => document.querySelectorAll('.pm-stills button').length >= 10, null, { timeout: 30000 });
  const n = await p.locator('.pm-stills button').count();
  t('"Show more stills" adds stills from other moments', n >= 10, String(n));
  const before = renders.length;
  await p.locator('.pm-stills button').nth(2).click(); await p.waitForTimeout(1200);
  t('choosing another still marks it and redraws the cover', await p.locator('.pm-stills button').nth(2).getAttribute('aria-pressed') === 'true' && renders.slice(before).some(r => r.still));
  t('a painting is still on offer', await p.locator('details.pm-or summary').innerText() === 'Or use a painting');

  await p.locator('.pm-foot button:has-text("Next")').click();
  t('then the cover words', (await p.locator('.pm-step h3').innerText()) === 'Name it in three words');
  await p.waitForFunction(() => document.querySelectorAll('.pm-sugg .chip').length >= 2, null, { timeout: 30000 });
  const chips = await p.locator('.pm-sugg .chip').allInnerTexts();
  t('suggestions from the description, each four words at most', chips.length >= 2 && chips.every(x => x.trim().split(/\s+/).length <= 4), chips.join(' | '));
  t('...including the teacher’s own words', chips.some(x => /ocean of bliss|bliss of shiva|all actions are shiva/i.test(x)), chips.join(' | '));
  await p.locator('.pm-sugg .chip', { hasText: /ocean of bliss|bliss of Shiva/ }).first().click();
  const chosen = await p.locator('.pm-field input').inputValue();
  t('picking one fills the words, which stay editable', /ocean of bliss|bliss of shiva/i.test(chosen));
  await p.locator('.pm-field input').fill('The ocean within'); await p.waitForTimeout(900);
  t('typed words go on the cover', renders.at(-1).fields.title === 'The ocean within' && !!renders.at(-1).still);
  await p.locator('.pm-sugg button:has-text("More suggestions")').click(); await p.waitForTimeout(1500);
  t('"More suggestions" keeps the ones shown', (await p.locator('.pm-sugg .chip').count()) >= chips.length);

  // Phone width
  await p.setViewportSize({ width: 390, height: 844 }); await p.locator('.pm-rail button:has-text("Choose the cover")').click(); await p.waitForTimeout(600);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t('phone width: no sideways scroll', over <= 1, String(over));
  await p.screenshot({ path: `${O}/reel-cover-phone.png`, fullPage: true });
  await p.setViewportSize({ width: 1440, height: 1000 });

  // Through to scheduling: the chosen still is saved (as a still), then the pictures, then the post
  for (const s of ['Name it in three words', 'Write the caption', 'Where it leads', 'When it goes out']) { await p.locator(`.pm-rail button:has-text("${s}")`).click(); await p.waitForTimeout(200); }
  await p.locator('.pm-foot button.primary').click();
  for (let i = 0; i < 40 && !sent.some(x => x.add); i++) await p.waitForTimeout(250);
  t('the chosen still is saved to the Library as a still', stillSaves.length === 1 && stillSaves[0].kind === 'still' && stillSaves[0].jpeg, JSON.stringify(stillSaves));
  const ex = renders.find(r => r.export);
  t('...and the cover is made from it', ex?.fields?.art === 'IMG-0999' && !ex.still, JSON.stringify(ex?.fields));
  const add = sent.find(x => x.add)?.values || {};
  const tf = JSON.parse(add.template_fields || '{}');
  t('the post keeps the still as its art and the words, and no picture data', tf.art === 'IMG-0999' && tf.title === 'The ocean within' && !/data:image/.test(add.template_fields || ''), add.template_fields);
  t('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
